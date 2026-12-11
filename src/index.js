// Long Tail Agent — HTTP server.
//   GET /                UI (paste a Solana mint -> due-diligence verdict)
//   GET /api/report?mint=...   JSON verdict (live or mock)
//   GET /api/backtest    JSON backtest table
//   GET /api/health      mode + key presence (never leaks the key)
//
// MOCK RULE: mock fixtures are served ONLY when MOCK_MODE=true. In live mode
// a failed upstream fetch returns an error — never a fixture.
import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { config, assertRunnable } from "./config.js";
import { fetchAll, fetchPoolOhlcv } from "./coingecko.js";
import { fetchCohortMedians } from "./cohort.js";
import { fetchAllOnChain } from "./solana.js";
import { scoreToken } from "./score.js";
import { mockEvidence, mockBacktest } from "./mock.js";
import { runBacktest } from "./backtest.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.use(express.static(path.join(__dirname, "..", "public")));
app.use(express.json());

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

function isValidMint(mint) {
  return typeof mint === "string" && BASE58.test(mint);
}

app.get("/api/health", (req, res) => {
  res.json({
    ok: true,
    mode: config.mockMode ? "mock" : "live",
    hasCoingeckoKey: Boolean(config.coingecko.apiKey),
    coingeckoKeyType: config.coingecko.keyType,
    solanaRpc: config.solana.rpcUrl,
  });
});

app.get("/api/report", async (req, res) => {
  const mint = (req.query.mint || "").trim();
  if (!isValidMint(mint)) {
    return res.status(400).json({ error: "Invalid Solana mint address (expected base58, 32-44 chars)." });
  }
  try {
    if (config.mockMode) {
      const ev = mockEvidence(mint);
      const result = scoreToken(ev, ev.cohort);
      return res.json({ mode: "mock", mint, token: ev.token, cohort: ev.cohort, result });
    }
    // Live: CoinGecko + cohort medians in parallel (the cohort fetch is
    // cached 1h, so it costs ~0 on warm requests), then on-chain, then score.
    const [cg, cohort] = await Promise.all([fetchAll(mint), fetchCohortMedians()]);
    const poolVaults = (cg.token?.pools ?? []).map((p) => p.address).filter(Boolean);
    const onchain = await fetchAllOnChain(mint, poolVaults);
    // 30-day top-pool volume for the dead-volume check (§11). Best-effort:
    // a missing/failed OHLCV fetch leaves that check "unknown" — it never
    // fails the whole report.
    let volume30dUsd, volume30dSource, volume30dFetchedAt;
    try {
      const topPoolAddr = cg.token?.pools?.[0]?.address;
      if (cg.token?.indexed === true && topPoolAddr) {
        const oh = await fetchPoolOhlcv(topPoolAddr, "day", 30);
        if (oh.available && Array.isArray(oh.ohlcv) && oh.ohlcv.length) {
          volume30dUsd = oh.ohlcv.reduce((s, r) => s + (Number(r.volume) || 0), 0);
          volume30dSource = oh.source;
          volume30dFetchedAt = oh.fetchedAt;
        }
      }
    } catch { /* dead-volume check stays "unknown" */ }
    const token = { ...cg.token, volume30dUsd, volume30dSource, volume30dFetchedAt };
    const result = scoreToken({ token, holders: cg.holders, coin: cg.coin, onchain }, cohort);
    return res.json({ mode: "live", mint, token, coin: cg.coin, cohort, result });
  } catch (err) {
    console.error(err);
    return res.status(502).json({ error: `Upstream fetch failed: ${err.message}. No fixture data is substituted in live mode.` });
  }
});

app.get("/api/backtest", async (req, res) => {
  try {
    const doc = await mockBacktest();
    res.json({ mode: config.mockMode ? "mock" : "live", ...runBacktest(doc) });
  } catch (err) {
    res.status(500).json({ error: String(err.message) });
  }
});

export { app, assertRunnable };

// Only listen when this file is the entry point (npm start). When imported
// (e.g. Vercel's api/index.js wrapper), the host serves the app instead,
// so listening here would crash the function.
const isMain =
  process.argv[1] &&
  fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isMain) {
  try {
    assertRunnable();
  } catch (err) {
    console.error(`[long-tail-agent] ${err.message}`);
    process.exit(1);
  }

  app.listen(config.port, () => {
    console.log(`[long-tail-agent] listening on http://localhost:${config.port} (mode: ${config.mockMode ? "mock" : "live"})`);
  });
}
