// Live cohort test — scores one mint twice with the SAME live evidence:
// once with live cohort medians, once with the old hardcoded medians.
// Usage: node --env-file=.env scripts/test-cohort-live.mjs <mint>
import { fetchAll } from "../src/coingecko.js";
import { fetchAllOnChain } from "../src/solana.js";
import { fetchCohortMedians, FALLBACK_COHORT } from "../src/cohort.js";
import { scoreToken } from "../src/score.js";

const mint = process.argv[2];
if (!mint) {
  console.error("usage: node --env-file=.env scripts/test-cohort-live.mjs <mint>");
  process.exit(2);
}

const [cg, cohort] = await Promise.all([fetchAll(mint), fetchCohortMedians()]);
const poolVaults = (cg.token?.pools ?? []).map((p) => p.address).filter(Boolean);
const onchain = await fetchAllOnChain(mint, poolVaults);
const evidence = { token: cg.token, holders: cg.holders, coin: cg.coin, onchain };

const live = scoreToken(evidence, cohort);
// "Before": the old code always trusted the hardcoded medians.
const hardcoded = scoreToken(evidence, {
  ...FALLBACK_COHORT,
  medianLiquiditySource: "live",
  medianVolumeSource: "live",
  medianTop10Source: "live",
});

const pick = (r) => ({
  score: r.score,
  renormalizedScore: r.renormalizedScore,
  band: r.band,
  unknownPoints: r.unknownPoints,
  liquidity: r.checks.find((c) => c.id === "liquidity"),
});

console.log(JSON.stringify({
  mint,
  token: cg.token?.name ?? null,
  tokenLiquidityUsd: cg.token?.liquidityUsd ?? null,
  tokenVolume24hUsd: cg.token?.volume24hUsd ?? null,
  cohort,
  live: pick(live),
  hardcoded: pick(hardcoded),
}, null, 2));
