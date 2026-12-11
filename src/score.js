// Scoring — evidence-linked and peer-relative, not arbitrary point sums.
// Every check returns { id, label, status, points, maxPoints, value, source,
// fetchedAt, detail }. A check whose data source is unavailable is "unknown"
// (0 points, flagged) — never silently counted as safe or risky.
// Peer-relative: liquidity / volume / holder metrics are scored against
// cohort medians (CoinGecko categories or the fixture cohort), not fixed
// thresholds, so a $12k-liquidity memecoin is judged against its peers.
//
// Two scores are reported (11 Dec 2026 fix — see docs/STRATEGY.md §7):
//   score             — raw points, unknowns count as 0. Never read alone:
//                       a low raw score can mean "risky" OR "no data".
//   renormalizedScore — score rescaled over available checks only
//                       (raw / availableMax * 100), so a token is judged on
//                       the evidence that actually exists.
//   band              — "INCONCLUSIVE" when unknown points are >= 50% of the
//                       total: missing data is never presented as a risk
//                       verdict. Otherwise the risk band of the renormalised
//                       score (LOW / MEDIUM / HIGH / EXTREME, same cut-offs).
// Weights are NOT re-weighted when data is missing — the missing points stay
// visible in `unknowns[]` / `unknownPoints` instead of being silently dropped.
//
// Trust score: 0-100, higher = safer. Risk bands (on the renormalised score):
//   80-100 LOW  |  50-79 MEDIUM  |  25-49 HIGH  |  0-24 EXTREME

export const RISK_BANDS = [
  { min: 80, label: "LOW" },
  { min: 50, label: "MEDIUM" },
  { min: 25, label: "HIGH" },
  { min: 0, label: "EXTREME" },
];

export function riskBand(score) {
  return RISK_BANDS.find((b) => score >= b.min).label;
}

// Band floors (11 Dec 2026, STRATEGY.md §11): a hard cap on how safe a
// token can rate, applied as a MINIMUM risk severity — never as a way to
// manufacture a verdict from missing data (INCONCLUSIVE still wins).
//   concentration: adjusted top-10 >= 0.85 -> EXTREME; >= 0.70 -> HIGH.
//   dead volume:  dead (see the dead-volume check below) -> HIGH.
// A token can score well on the points and still be capped: a revoked
// authority + big liquidity cannot outweigh one wallet cluster holding
// 82% of the supply, or a pool nobody has traded in a month.
const BAND_SEVERITY = { LOW: 0, MEDIUM: 1, HIGH: 2, EXTREME: 3 };

/** Exclusion rules for the holder-concentration check (STRATEGY.md §11).
 * A top-10 row is NOT counted as an ordinary holder when:
 *   - its CoinGecko label is "LP": the row is a liquidity-pool account
 *     (pool reserves), not a wallet that can dump; or
 *   - its address currently holds one of the token's protocol
 *     authorities (mint / freeze / metadata update): definitionally a
 *     team/operator wallet — it holds powers no ordinary holder has.
 * Everything else counts, including opaque labels ("Wallet 3") and
 * unlabelled whales: an ambiguous label is not evidence of a treasury.
 * The raw sum is always reported next to the adjusted sum, so nothing
 * is hidden; the adjusted sum is a lower bound (only the 10 returned
 * rows are visible, so replacement holders at ranks 11+ are not
 * counted — bounded by the smallest included row per excluded row). */
function adjustedTop10(rows, authorityAddrs) {
  if (!Array.isArray(rows) || !rows.length) return null;
  let rawSum = 0, adjSum = 0;
  const excluded = [];
  for (const h of rows.slice(0, 10)) {
    // CoinGecko returns percentages as STRINGS ("10.62"); coerce before
    // the finite check — Number.isFinite("10.62") is false, and skipping
    // every row would silently score 0% concentration (found 11 Dec).
    let pct = NaN;
    if (h.percentage !== undefined && h.percentage !== null) pct = Number(h.percentage);
    else if (Number.isFinite(h.share)) pct = Number(h.share) * 100;
    if (!Number.isFinite(pct)) continue;
    rawSum += pct;
    const reason = (h.label ?? "") === "LP" ? "LP (pool reserves)"
      : authorityAddrs.has(h.address) ? "holds a protocol authority (mint/freeze/metadata)"
      : null;
    if (reason) excluded.push({ address: h.address, percentage: pct, reason });
    else adjSum += pct;
  }
  return { raw: rawSum / 100, adjusted: adjSum / 100, excluded };
}

/** Scale 0..max by log-ratio to the cohort median; capped, no cliff edges. */
function peerScore(value, median, maxPoints) {
  if (!Number.isFinite(value) || !Number.isFinite(median) || median <= 0 || value <= 0) return null;
  const ratio = Math.log10(value / median); // -1 => 10x below median, +1 => 10x above
  const scaled = Math.max(0, Math.min(1, 0.5 + ratio / 2));
  return Math.round(scaled * maxPoints);
}

function check(id, label, status, points, maxPoints, value, source, fetchedAt, detail) {
  return { id, label, status, points, maxPoints, value, source, fetchedAt, detail };
}

/**
 * Score one token from already-fetched evidence.
 * Inputs are the plain objects returned by coingecko.fetchAll() /
 * solana.fetchAllOnChain(), or the same shapes from data/fixtures.
 * `cohort` = { medianLiquidityUsd, medianVolume24hUsd, medianTop10Share }.
 */
export function scoreToken(evidence, cohort) {
  const checks = [];
  const { token, holders, coin, onchain } = evidence;

  // 1. Liquidity depth vs cohort median (20 pts)
  // The peer comparison needs a LIVE median. When the live median fetch
  // failed, the cohort carries the hardcoded fallback — and scoring a
  // token against a stale hardcoded number is not a peer comparison, so
  // the check is "unknown" (its 20 points stay visible in unknownPoints).
  // Fixture cohorts (mock/backtest) carry source "fixture" and are trusted.
  if (token?.indexed === true && Number.isFinite(token.liquidityUsd)) {
    const medianSource = cohort.medianLiquiditySource ?? "live";
    if (medianSource === "fallback") {
      checks.push(check("liquidity", "Liquidity depth vs peers", "unknown", 0, 20, `$${token.liquidityUsd.toLocaleString()}`, token.source, token.fetchedAt,
        `Live cohort median unavailable — peer comparison not scored. Hardcoded fallback median $${cohort.medianLiquidityUsd.toLocaleString()} shown for reference only.`));
    } else {
      const pts = peerScore(token.liquidityUsd, cohort.medianLiquidityUsd, 20);
      const medianNote = `Cohort median $${cohort.medianLiquidityUsd.toLocaleString()} (${medianSource}${cohort.coinCount ? `, ${cohort.coinCount} tokens` : ""}${cohort.sampleSize ? `, liquidity sample n=${cohort.sampleSize}` : ""}).`;
      checks.push(check("liquidity", "Liquidity depth vs peers", pts === null ? "unknown" : pts >= 14 ? "pass" : pts >= 7 ? "warn" : "fail",
        pts ?? 0, 20, `$${token.liquidityUsd.toLocaleString()}`, token.source, token.fetchedAt,
        medianNote));
    }
  } else if (token?.indexed === false) {
    checks.push(check("liquidity", "Liquidity depth vs peers", "fail", 0, 20, "not indexed by CoinGecko",
      "onchain fallback", new Date().toISOString(),
      "No CoinGecko pool data — the Long Tail case. On-chain pool data is the fallback; see pool checks."));
  } else {
    checks.push(check("liquidity", "Liquidity depth vs peers", "unknown", 0, 20, "unavailable", token?.source ?? "coingecko", token?.fetchedAt,
      token?.reason ?? "Token data unavailable."));
  }

  // 2. Volume / liquidity turnover, 24h (10 pts — was 15; 5 pts moved
  // to the new dead-volume check #9, so the total stays 100)
  if (token?.indexed === true && Number.isFinite(token.volume24hUsd) && Number.isFinite(token.liquidityUsd) && token.liquidityUsd > 0) {
    const turnover = token.volume24hUsd / token.liquidityUsd;
    const pts = turnover >= 0.5 ? 10 : turnover >= 0.1 ? 7 : turnover >= 0.02 ? 3 : 0;
    checks.push(check("turnover", "24h volume / liquidity", pts >= 7 ? "pass" : pts >= 3 ? "warn" : "fail",
      pts, 10, `${(turnover * 100).toFixed(1)}%`, token.source, token.fetchedAt,
      `24h volume $${token.volume24hUsd.toLocaleString()} on $${token.liquidityUsd.toLocaleString()} liquidity. Very low turnover can mean a dead pool.`));
  } else {
    checks.push(check("turnover", "24h volume / liquidity", "unknown", 0, 10, "unavailable", token?.source ?? "coingecko", token?.fetchedAt, "Needs indexed pool data."));
  }

  // Dead volume: 30-day trading activity vs liquidity (5 pts).
  // A token nobody trades for a month is dead even if its pool still
  // holds reserves (BODEN/ANALOS: 24h turnover 2-3%, 30d turnover
  // 0.89x/0.07x). Thresholds calibrated on the 13-row backtest
  // (11 Dec 2026, STRATEGY.md §11): survivors' 30d turnover ≥ 2.28x,
  // dead/rug rows ≤ 0.89x. "Dead" requires BOTH a quiet month
  // (30d volume < liquidity) AND a quiet day (24h turnover < 5%) —
  // one quiet day alone is not death, and a quiet month with trading
  // today is not either.
  const turnover24h = (token?.indexed === true && Number.isFinite(token.volume24hUsd) && Number.isFinite(token.liquidityUsd) && token.liquidityUsd > 0)
    ? token.volume24hUsd / token.liquidityUsd : NaN;
  let deadVolume = false;
  if (token?.indexed === true && Number.isFinite(token.volume30dUsd) && Number.isFinite(token.liquidityUsd) && token.liquidityUsd > 0) {
    const ratio30 = token.volume30dUsd / token.liquidityUsd;
    if (ratio30 >= 2) {
      checks.push(check("deadvolume", "30-day trading activity (dead volume)", "pass", 5, 5,
        `30d volume ${ratio30.toFixed(2)}x liquidity`, token.volume30dSource ?? token.source, token.volume30dFetchedAt ?? token.fetchedAt,
        `Top-pool 30d volume $${token.volume30dUsd.toLocaleString()} vs $${token.liquidityUsd.toLocaleString()} total liquidity. The pool turns over more than twice a month.`));
    } else if (ratio30 >= 1) {
      checks.push(check("deadvolume", "30-day trading activity (dead volume)", "warn", 3, 5,
        `30d volume ${ratio30.toFixed(2)}x liquidity`, token.volume30dSource ?? token.source, token.volume30dFetchedAt ?? token.fetchedAt,
        `Top-pool 30d volume $${token.volume30dUsd.toLocaleString()} vs $${token.liquidityUsd.toLocaleString()} total liquidity. Between one and two full pool turnovers a month.`));
    } else if (Number.isFinite(turnover24h) && turnover24h < 0.05) {
      deadVolume = true;
      checks.push(check("deadvolume", "30-day trading activity (dead volume)", "fail", 0, 5,
        `30d volume ${ratio30.toFixed(2)}x liquidity, 24h turnover ${(turnover24h * 100).toFixed(1)}%`, token.volume30dSource ?? token.source, token.volume30dFetchedAt ?? token.fetchedAt,
        `Top-pool 30d volume $${token.volume30dUsd.toLocaleString()} is less than the $${token.liquidityUsd.toLocaleString()} pool, and 24h turnover is ${(turnover24h * 100).toFixed(1)}% — nobody is trading this token any more.`));
    } else {
      checks.push(check("deadvolume", "30-day trading activity (dead volume)", "warn", 3, 5,
        `30d volume ${ratio30.toFixed(2)}x liquidity`, token.volume30dSource ?? token.source, token.volume30dFetchedAt ?? token.fetchedAt,
        `Quiet month (30d volume below liquidity) but trading today — not dead, just slow.`));
    }
  } else {
    checks.push(check("deadvolume", "30-day trading activity (dead volume)", "unknown", 0, 5, "unavailable",
      token?.volume30dSource ?? token?.source ?? "coingecko", token?.volume30dFetchedAt ?? token?.fetchedAt,
      "Needs the top pool's 30-day OHLCV volume (indexed token with a pool)."));
  }

  // 3. Holder concentration, top-10 adjusted (20 pts) — a labelled
  // breakdown (CoinGecko top_holders rows, or the backtest snapshot's
  // topHolders) is preferred, because it supports the LP / authority
  // exclusions; otherwise the on-chain scalar (pool vaults already
  // excluded there); otherwise the raw CoinGecko top-10 sum.
  const authorityAddrs = new Set(
    [onchain?.mintInfo?.mintAuthority, onchain?.mintInfo?.freezeAuthority, onchain?.metadata?.updateAuthority].filter(Boolean));
  const breakdown = adjustedTop10(holders?.holders, authorityAddrs);
  const onchainShare = onchain?.holders?.available && Number.isFinite(onchain.holders.top10Share)
    ? onchain.holders.top10Share : null;
  const holderShare = breakdown ? breakdown.adjusted : onchainShare;
  const holderSource = breakdown
    ? { source: holders?.source ?? "coingecko top_holders (labelled breakdown)", at: holders?.fetchedAt }
    : { source: "solana getTokenLargestAccounts (pool vaults excluded)", at: onchain.holders.fetchedAt };
  if (holderShare !== null && Number.isFinite(holderShare)) {
    const pts = holderShare <= 0.2 ? 20 : holderShare <= 0.35 ? 14 : holderShare <= 0.5 ? 7 : 0;
    const value = breakdown && breakdown.excluded.length
      ? `${(holderShare * 100).toFixed(1)}% adjusted (raw ${(breakdown.raw * 100).toFixed(1)}%)`
      : `${(holderShare * 100).toFixed(1)}%`;
    const detail = breakdown && breakdown.excluded.length
      ? `Excluded from the raw top-10: ${breakdown.excluded.map((e) => `${e.address.slice(0, 8)}… ${e.percentage.toFixed(1)}% — ${e.reason}`).join("; ")}. Adjusted sum is a lower bound (only the 10 returned rows are visible; ranks 11+ not counted).`
      : "Share of supply held by the 10 largest non-vault holders. High concentration = single-wallet dump risk.";
    checks.push(check("holders", "Top-10 holder concentration", pts >= 14 ? "pass" : pts >= 7 ? "warn" : "fail",
      pts, 20, value, holderSource.source, holderSource.at, detail));
  } else {
    checks.push(check("holders", "Top-10 holder concentration", "unknown", 0, 20, "unavailable",
      holders?.reason ?? "no holder data", holders?.fetchedAt,
      "Neither on-chain largest accounts nor the CoinGecko holders endpoint returned data."));
  }

  // 4. Mint + freeze authority renounced (15 pts)
  if (onchain?.mintInfo?.available) {
    const mintRenounced = onchain.mintInfo.mintAuthority === null;
    const freezeRenounced = onchain.mintInfo.freezeAuthority === null;
    const pts = mintRenounced && freezeRenounced ? 15 : mintRenounced ? 8 : 0;
    checks.push(check("authorities", "Mint & freeze authority renounced", pts === 15 ? "pass" : pts === 8 ? "warn" : "fail",
      pts, 15,
      `mint: ${onchain.mintInfo.mintAuthority ?? "renounced"}, freeze: ${onchain.mintInfo.freezeAuthority ?? "renounced"}`,
      `solana ${onchain.mintInfo.program}`, onchain.mintInfo.fetchedAt,
      "Live mint authority = supply can be inflated. Live freeze authority = balances can be frozen."));
  } else {
    checks.push(check("authorities", "Mint & freeze authority renounced", "unknown", 0, 15, "unavailable", "solana rpc", onchain?.mintInfo?.fetchedAt, onchain?.mintInfo?.reason ?? ""));
  }

  // 5. Token-2022 risky extensions absent (10 pts)
  if (onchain?.extensions?.available) {
    if (!onchain.extensions.isToken2022) {
      checks.push(check("token2022", "Token-2022 risky extensions", "pass", 10, 10, "plain SPL Token — no extensions possible", "solana", onchain.extensions.fetchedAt, ""));
    } else {
      const e = onchain.extensions.extensions;
      const risky = [];
      if (e.transferFee?.present) risky.push(`transfer fee ${e.transferFee.basisPoints}bps`);
      if (e.permanentDelegate?.present) risky.push("permanent delegate");
      if (e.transferHook?.present) risky.push("transfer hook");
      if (e.nonTransferable?.present) risky.push("non-transferable");
      const pts = risky.length === 0 ? 10 : risky.length === 1 ? 4 : 0;
      checks.push(check("token2022", "Token-2022 risky extensions", risky.length === 0 ? "pass" : "fail",
        pts, 10, risky.length ? risky.join("; ") : "none", "solana Token-2022", onchain.extensions.fetchedAt,
        "Transfer fees, permanent delegates and transfer hooks let an issuer tax, seize or gate transfers."));
    }
  } else {
    checks.push(check("token2022", "Token-2022 risky extensions", "unknown", 0, 10, "unavailable", "solana rpc", onchain?.extensions?.fetchedAt, onchain?.extensions?.reason ?? ""));
  }

  // 6. Metadata update authority (5 pts)
  if (onchain?.metadata?.available) {
    const live = !!onchain.metadata.updateAuthority;
    checks.push(check("metadata", "Metadata update authority", live ? "warn" : "pass", live ? 2 : 5, 5,
      live ? `live: ${onchain.metadata.updateAuthority}` : "none / renounced", "solana metadata PDA", onchain.metadata.fetchedAt,
      "Live update authority means name/symbol/image can be changed after launch (impostor swap risk)."));
  } else {
    checks.push(check("metadata", "Metadata update authority", "unknown", 0, 5, "unavailable", "solana rpc", onchain?.metadata?.fetchedAt, onchain?.metadata?.reason ?? ""));
  }

  // 7. Token age + FDV/market-cap divergence (10 pts)
  if (token?.indexed === true) {
    const fdv = token.fdvUsd, mcap = token.marketCapUsd;
    const divergence = Number.isFinite(fdv) && Number.isFinite(mcap) && mcap > 0 ? fdv / mcap : NaN;
    const pts = Number.isFinite(divergence) ? (divergence <= 1.5 ? 10 : divergence <= 3 ? 6 : divergence <= 10 ? 3 : 0) : 5;
    checks.push(check("fdv", "FDV vs market cap", pts >= 6 ? "pass" : pts >= 3 ? "warn" : "fail",
      pts, 10, Number.isFinite(divergence) ? `FDV/mcap ${divergence.toFixed(2)}x` : "no FDV data", token.source, token.fetchedAt,
      "FDV far above market cap = large locked/unreleased supply waiting to dilute holders. Token age uses CoinGecko genesis/coingecko listing data when available."));
  } else {
    checks.push(check("fdv", "FDV vs market cap", "unknown", 0, 10, "unavailable", token?.source ?? "coingecko", token?.fetchedAt, "Needs indexed token data."));
  }

  // 8. Pool health: buy/sell balance on the top pool (5 pts)
  const topPool = token?.pools?.[0];
  if (topPool?.txns24h && (topPool.txns24h.buys !== undefined || topPool.txns24h.sells !== undefined)) {
    const buys = Number(topPool.txns24h.buys ?? 0), sells = Number(topPool.txns24h.sells ?? 0);
    const total = buys + sells;
    const buyShare = total > 0 ? buys / total : NaN;
    const pts = Number.isFinite(buyShare) ? (buyShare >= 0.45 ? 5 : buyShare >= 0.35 ? 3 : 0) : 0;
    // CoinGecko's included pool objects carry no dex name (null) — never
    // render a bare "?" (relay pre-final critique: it reads as a bug).
    // Show the pool address and say the DEX is not reported instead.
    const poolLabel = topPool.dex
      ? `Top pool: ${topPool.dex} — ${topPool.address ?? ""}`
      : `Top pool: ${topPool.address ?? ""} (DEX not reported by CoinGecko for this pool)`;
    checks.push(check("pool", "Top pool buy/sell balance (24h)", pts >= 5 ? "pass" : pts >= 3 ? "warn" : "fail",
      pts, 5, `${buys} buys / ${sells} sells`, token.source, token.fetchedAt,
      `${poolLabel}. One-sided selling can precede a dump.`));
  } else {
    checks.push(check("pool", "Top pool buy/sell balance (24h)", "unknown", 0, 5, "unavailable", token?.source ?? "coingecko", token?.fetchedAt, "Needs indexed pool data."));
  }

  // Raw score: unknowns count as 0 — it understates safety when data is
  // missing, so it is never the verdict on its own (see §7).
  const score = checks.reduce((s, c) => s + c.points, 0);
  const maxScore = checks.reduce((s, c) => s + c.maxPoints, 0);
  const unknownPoints = checks
    .filter((c) => c.status === "unknown")
    .reduce((s, c) => s + c.maxPoints, 0);
  const availableMax = maxScore - unknownPoints;
  // Renormalised score: judged on the evidence that exists. Null when no
  // check has data at all (nothing to renormalise over).
  const renormalizedScore = availableMax > 0 ? Math.round((score / availableMax) * 100) : null;
  // INCONCLUSIVE when at least half the points are missing — a verdict on
  // the remaining minority would be guesswork, not diligence.
  const inconclusive = unknownPoints * 2 >= maxScore;
  const renormalizedBand = renormalizedScore !== null ? riskBand(renormalizedScore) : null;
  const baseBand = inconclusive ? "INCONCLUSIVE" : renormalizedBand;
  // Band floors: the score's band can only get worse from here, never
  // better. Skipped entirely when inconclusive — a floor is a verdict,
  // and a verdict needs at least half the evidence present.
  const caps = [];
  if (!inconclusive && holderShare !== null && Number.isFinite(holderShare)) {
    if (holderShare >= 0.85) {
      caps.push({ rule: "holder-concentration", share: holderShare, threshold: 0.85, cap: "EXTREME",
        detail: `Adjusted top-10 share ${(holderShare * 100).toFixed(1)}% >= 85% — a single cluster holds nearly the whole supply.` });
    } else if (holderShare >= 0.7) {
      caps.push({ rule: "holder-concentration", share: holderShare, threshold: 0.7, cap: "HIGH",
        detail: `Adjusted top-10 share ${(holderShare * 100).toFixed(1)}% >= 70% — concentration alone caps the verdict at HIGH.` });
    }
  }
  if (!inconclusive && deadVolume) {
    caps.push({ rule: "dead-volume", cap: "HIGH",
      detail: "No meaningful trading in 30 days (30d volume below liquidity) and 24h turnover under 5% — the token is dead even if its pool still holds reserves." });
  }
  let band = baseBand;
  for (const c of caps) {
    if (BAND_SEVERITY[c.cap] > BAND_SEVERITY[band]) band = c.cap;
  }
  const redFlags = checks.filter((c) => c.status === "fail").map((c) => c.label);
  return {
    score,
    maxScore,
    renormalizedScore,
    availableMax,
    unknownPoints,
    inconclusive,
    band,
    // Which floors applied (empty when none). The UI shows these next to
    // the band so a capped verdict is never unexplained.
    caps,
    // Informational only: what the band would be if the missing data were
    // available. NEVER presented as the verdict when inconclusive is true.
    renormalizedBand,
    checks,
    redFlags,
    unknowns: checks.filter((c) => c.status === "unknown").map((c) => c.label),
    scoredAt: new Date().toISOString(),
  };
}
