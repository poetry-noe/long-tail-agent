// Backtest — the falsifiable track record (relay critique #1).
// Each entry is a HISTORICAL snapshot (metric values as of snapshotDate) plus
// the ACTUAL outcome observed later. The same scoreToken() logic scores the
// snapshot, so the table shows whether the score would have warned in time.
//
// HONESTY RULE: snapshot values and outcomes must come from verifiable public
// sources (CoinGecko historical pool data, public post-mortems). Entries
// marked "todo" are placeholders — fill them with verified data before
// submitting, or delete the row. Never invent an outcome.
import { scoreToken } from "./score.js";

/** Score every backtest entry from its snapshot; return table + accuracy. */
export function runBacktest(backtestDoc) {
  const rows = backtestDoc.entries.map((e) => {
    const evidence = {
      token: {
        indexed: e.snapshot.indexed,
        mint: e.mint,
        fdvUsd: e.snapshot.fdvUsd,
        marketCapUsd: e.snapshot.marketCapUsd,
        liquidityUsd: e.snapshot.liquidityUsd,
        volume24hUsd: e.snapshot.volume24hUsd,
        // 30-day top-pool volume (current-state, 11 Dec 2026) for rows
        // that have a pool; rug rows have none — the dead-volume check
        // stays "unknown" for them and the concentration cap catches them.
        volume30dUsd: e.snapshot.volume30dUsd,
        volume30dSource: e.snapshot.volume30dSource,
        pools: e.snapshot.pools ?? [],
        source: e.snapshot.source,
        fetchedAt: e.snapshot.snapshotDate,
      },
      // Labelled holder breakdown when the snapshot carries one
      // (survivors + dead rows, current-state 11 Dec 2026); rug rows
      // keep the Bubblemaps cluster share as their scalar top10Share
      // and no breakdown — the cluster wallets are unlabelled insiders.
      holders: e.snapshot.topHolders
        ? { available: true, holders: e.snapshot.topHolders, source: "CoinGecko top_holders, 11 Dec 2026 (labelled breakdown, current-state)", fetchedAt: e.snapshot.snapshotDate }
        : { available: false, reason: "historical holder data not in snapshot" },
      coin: { indexed: e.snapshot.indexed, mint: e.mint },
      onchain: {
        mintInfo: { available: true, program: e.snapshot.program, mintAuthority: e.snapshot.mintAuthority, freezeAuthority: e.snapshot.freezeAuthority, fetchedAt: e.snapshot.snapshotDate },
        extensions: { available: true, isToken2022: e.snapshot.program === "Token-2022", extensions: e.snapshot.extensions ?? {}, fetchedAt: e.snapshot.snapshotDate },
        metadata: { available: true, updateAuthority: e.snapshot.metadataUpdateAuthority ?? null, fetchedAt: e.snapshot.snapshotDate },
        holders: { available: e.snapshot.top10Share !== undefined, top10Share: e.snapshot.top10Share, fetchedAt: e.snapshot.snapshotDate },
      },
    };
    const result = scoreToken(evidence, backtestDoc.cohort);
    const warned = result.band === "HIGH" || result.band === "EXTREME";
    const correct =
      (e.outcome === "rugged" || e.outcome === "dead") ? warned : !warned;
    return {
      name: e.name,
      symbol: e.symbol,
      snapshotDate: e.snapshot.snapshotDate,
      outcome: e.outcome,
      outcomeDate: e.outcomeDate,
      outcomeSource: e.outcomeSource,
      // "timely" = the snapshot is from the launch window, so a warning
      // then would have been in time; "no" = post-dump / current-state
      // snapshot (recognition, not a timely warning); "n/a" = survivor.
      timelyWarning: e.timelyWarning ?? "n/a",
      // Per-row verification links (CoinGecko coin page + Solscan token
      // page, plus the post-mortem/history URL cited in outcomeSource).
      sources: e.sources ?? [],
      verified: e.verified === true,
      score: result.score,
      renormalizedScore: result.renormalizedScore,
      inconclusive: result.inconclusive,
      band: result.band,
      caps: result.caps,
      warned,
      correct,
    };
  });
  const verifiedRows = rows.filter((r) => r.verified);
  const correct = verifiedRows.filter((r) => r.correct).length;
  return {
    rows,
    summary: {
      total: rows.length,
      verified: verifiedRows.length,
      correct,
      accuracy: verifiedRows.length ? Math.round((correct / verifiedRows.length) * 100) : null,
      note: "Accuracy counts verified rows only. Unverified rows are shown for structure, not as evidence. In-sample: the scoring-v2 rules were fitted on these same rows; no holdout set yet.",
    },
  };
}
