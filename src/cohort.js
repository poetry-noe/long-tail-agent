// Live cohort medians for peer-relative scoring.
//
// The hardcoded medians (liquidity $85k, volume $12k, top-10 0.30) are now
// only a FALLBACK. The live values come from the cohort of ALL tokens in
// the CoinGecko "solana-ecosystem" category:
//
//   medianVolume24hUsd  — median of total_volume across every coin in the
//                          category's TOP 2,500 by market cap, from GET
//                          /coins/markets (10 pages x 250). The category
//                          holds more than 2,500 coins; the deep tail is
//                          dominated by dead/zero-liquidity tokens that
//                          would drag the medians toward zero and make the
//                          peer bar meaningless, so the cohort is the top
//                          2,500 — flagged as `capped: true` in the result.
//   medianLiquidityUsd  — median of total_reserve_in_usd over a
//                          deterministic spread sample (up to 60 mints,
//                          every k-th coin by market-cap rank, so the
//                          sample spans whales down to micro-caps) fetched
//                          in ONE call via /onchain/.../tokens/multi.
//                          Mint addresses come from /coins/list.
//   medianTop10Share    — median top-10 holder share over the first 20
//                          mints of the same sample, via /top_holders.
//                          (Sample sizes raised 30→60 / 10→20 on 11 Dec
//                          2026 after the relay pre-final critique: the
//                          n≈28/n=10 samples jittered the medians enough
//                          to move BONK 77→79→81 across runs. Larger
//                          samples narrow, but do not eliminate, the
//                          jitter — see docs/STRATEGY.md §12.)
//
// Why this cohort: peer-relative scoring should compare a token against
// other Solana tokens, not against fixed thresholds — and the median is
// robust to the huge outliers at the top (SOL, USDT, USDC volumes in the
// billions do not move the middle value). No exclusions are applied:
// stables/wrapped tokens are a handful of rows among ~1,000+ and the
// median ignores them by construction.
//
// Why NOT /coins/categories: that endpoint returns CATEGORY-LEVEL
// aggregates only (market_cap, volume_24h per category) — no per-token
// rows, so no median can be computed from it.
//
// Caching: medians are cached 1 hour (the cohort moves slowly; the
// refresh costs ~15-20 upstream calls). The /coins/list id->mint map is
// cached 24 hours (essentially static data, ~4 MB per fetch).
// Fallback: each median falls back independently to its hardcoded value
// when its live source fails. A fallback liquidity median is flagged in
// the report, and score.js marks the liquidity check "unknown" — a peer
// comparison against a stale hardcoded number is not a peer comparison.

import { fetchCoinMarketsAll, fetchCoinListPlatforms, fetchTokensMulti, fetchTopHolders } from "./coingecko.js";

export const COHORT_ID = "solana-ecosystem";

// Hardcoded fallback medians (pre-live values). Used ONLY when the live
// source for that median fails — and flagged as fallback in the report.
export const FALLBACK_COHORT = {
  medianLiquidityUsd: 85000,
  medianVolume24hUsd: 12000,
  medianTop10Share: 0.3,
};

const MEDIAN_TTL_MS = 60 * 60 * 1000; // 1 hour
const LIST_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const SAMPLE_SIZE = 60; // mints sampled for the liquidity median
const TOP_HOLDERS_SAMPLE = 20; // mints sampled for the top-10 median
const MAX_MARKET_PAGES = 10; // 250/page -> up to 2,500 coins
const MIN_LIQUIDITY_SAMPLE = 5; // need at least this many reserves
const MIN_TOP10_SAMPLE = 3; // need at least this many holder shares

let cohortCache = null; // { at, value }
let listCache = null; // { at, map: Map<coinId, solanaMint> }

function median(values) {
  const xs = [...values].sort((a, b) => a - b);
  const n = xs.length;
  if (!n) return null;
  return n % 2 ? xs[(n - 1) / 2] : (xs[n / 2 - 1] + xs[n / 2]) / 2;
}

async function getPlatformMap() {
  const now = Date.now();
  if (listCache && now - listCache.at < LIST_TTL_MS) return listCache.map;
  const list = await fetchCoinListPlatforms();
  const map = new Map();
  for (const c of list) {
    const mint = c?.platforms?.solana;
    if (typeof mint === "string" && mint) map.set(c.id, mint);
  }
  listCache = { at: now, map };
  return map;
}

// Spread sample: every k-th coin by market-cap rank, so the sample spans
// the whole size range instead of clustering at the top. Tops up from the
// head of the list if the spread pass came up short (coins without a
// Solana mint are skipped).
function spreadSample(coins, platformMap, size) {
  const n = coins.length;
  const step = Math.max(1, Math.floor(n / size));
  const out = [];
  for (let i = 0; i < n && out.length < size; i += step) {
    const mint = platformMap.get(coins[i].id);
    if (mint) out.push(mint);
  }
  for (let i = 0; i < n && out.length < size; i++) {
    const mint = platformMap.get(coins[i].id);
    if (mint && !out.includes(mint)) out.push(mint);
  }
  return out;
}

/**
 * Live cohort medians (cached 1h). Never throws: on any failure the
 * affected medians fall back to FALLBACK_COHORT and are flagged
 * "fallback" per-field. Returns:
 *   { cohortId, fetchedAt, medianLiquidityUsd, medianVolume24hUsd,
 *     medianTop10Share, medianLiquiditySource, medianVolumeSource,
 *     medianTop10Source, source ("live"|"partial"|"fallback"),
 *     coinCount, sampleSize, topHoldersSampled, fetchError? }
 */
export async function fetchCohortMedians() {
  const now = Date.now();
  if (cohortCache && now - cohortCache.at < MEDIAN_TTL_MS) return cohortCache.value;
  const fetchedAt = new Date().toISOString();
  const result = {
    cohortId: COHORT_ID,
    fetchedAt,
    medianLiquidityUsd: FALLBACK_COHORT.medianLiquidityUsd,
    medianVolume24hUsd: FALLBACK_COHORT.medianVolume24hUsd,
    medianTop10Share: FALLBACK_COHORT.medianTop10Share,
    medianLiquiditySource: "fallback",
    medianVolumeSource: "fallback",
    medianTop10Source: "fallback",
    source: "fallback",
    coinCount: null,
    capped: false,
    sampleSize: 0,
    topHoldersSampled: 0,
  };
  try {
    const { coins, capped } = await fetchCoinMarketsAll(COHORT_ID, MAX_MARKET_PAGES);
    if (!coins.length) throw new Error("empty markets list for cohort");
    result.coinCount = coins.length;
    result.capped = capped;
    const volumes = coins.map((c) => Number(c.total_volume)).filter(Number.isFinite);
    if (volumes.length) {
      result.medianVolume24hUsd = median(volumes);
      result.medianVolumeSource = "live";
    }
    const platformMap = await getPlatformMap();
    const sample = spreadSample(coins, platformMap, SAMPLE_SIZE);
    if (sample.length >= MIN_LIQUIDITY_SAMPLE) {
      const rows = await fetchTokensMulti(sample);
      const reserves = rows.map((r) => r.reserveUsd).filter(Number.isFinite);
      if (reserves.length >= MIN_LIQUIDITY_SAMPLE) {
        result.medianLiquidityUsd = median(reserves);
        result.medianLiquiditySource = "live";
        result.sampleSize = reserves.length;
      }
      const holderSample = sample.slice(0, TOP_HOLDERS_SAMPLE);
      const settled = await Promise.allSettled(holderSample.map((m) => fetchTopHolders(m)));
      const shares = settled
        .filter((r) => r.status === "fulfilled" && r.value.available && Array.isArray(r.value.holders) && r.value.holders.length)
        .map((r) => r.value.holders.slice(0, 10).reduce((s, h) => s + (Number.isFinite(h.percentage) ? h.percentage : 0), 0) / 100)
        .filter(Number.isFinite);
      if (shares.length >= MIN_TOP10_SAMPLE) {
        result.medianTop10Share = median(shares);
        result.medianTop10Source = "live";
        result.topHoldersSampled = shares.length;
      }
    }
  } catch (err) {
    result.fetchError = String(err?.message ?? err);
  }
  const liveCount = ["medianLiquiditySource", "medianVolumeSource", "medianTop10Source"]
    .filter((k) => result[k] === "live").length;
  result.source = liveCount === 3 ? "live" : liveCount > 0 ? "partial" : "fallback";
  cohortCache = { at: now, value: result };
  return result;
}
