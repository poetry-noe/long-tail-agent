// Mock mode — clearly-labelled fixture data so the app runs and demos
// WITHOUT an API key. Rule: mock data is NEVER served as live data.
// API responses in mock mode carry mode:"mock" and every UI surface shows a
// MOCK DATA badge. In live mode a failed fetch returns an error, never fixtures.
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const dir = path.dirname(fileURLToPath(import.meta.url));
const fixturesDir = path.join(dir, "..", "data", "fixtures");

// Public repo raw URL for fixtures. Used ONLY as a fallback when the local
// fixture file is absent (e.g. slim serverless bundles that omit the 46 KB
// backtest.json to stay under deploy-payload limits). The data is public
// and versioned in the repo; the local file always wins when present.
const FIXTURES_RAW_BASE =
  "https://raw.githubusercontent.com/poetry-noe/long-tail-agent/main/data/fixtures";

const remoteCache = new Map();

function load(name) {
  return JSON.parse(readFileSync(path.join(fixturesDir, name), "utf8"));
}

async function loadFixture(name) {
  const local = path.join(fixturesDir, name);
  if (existsSync(local)) return load(name);
  if (remoteCache.has(name)) return remoteCache.get(name);
  const res = await fetch(`${FIXTURES_RAW_BASE}/${name}`);
  if (!res.ok) throw new Error(`fixture ${name} unavailable (HTTP ${res.status})`);
  const doc = await res.json();
  remoteCache.set(name, doc);
  return doc;
}

export function mockEvidence(mint) {
  const f = load("tokens.json");
  const t = f.exampleToken;
  const now = new Date().toISOString();
  return {
    mode: "mock",
    mint,
    token: {
      indexed: true,
      mint,
      name: t.name,
      symbol: t.symbol,
      decimals: t.decimals,
      totalSupply: t.totalSupply,
      fdvUsd: t.fdvUsd,
      marketCapUsd: t.marketCapUsd,
      priceUsd: t.priceUsd,
      liquidityUsd: t.liquidityUsd,
      volume24hUsd: t.volume24hUsd,
      volume30dUsd: t.volume30dUsd,
      priceChange24hPct: t.priceChange24hPct,
      pools: t.pools,
      source: "MOCK FIXTURE data/fixtures/tokens.json",
      fetchedAt: now,
    },
    holders: {
      available: true,
      holders: t.topHolders,
      source: "MOCK FIXTURE data/fixtures/tokens.json",
      fetchedAt: now,
    },
    coin: {
      indexed: true,
      coinId: t.coinId,
      name: t.name,
      symbol: t.symbol,
      marketCapRank: null,
      categories: t.categories,
      genesisDate: t.genesisDate,
      source: "MOCK FIXTURE data/fixtures/tokens.json",
      fetchedAt: now,
    },
    onchain: {
      mintInfo: { available: true, program: t.program, decimals: t.decimals, supply: String(t.totalSupply), mintAuthority: t.mintAuthority, freezeAuthority: t.freezeAuthority, fetchedAt: now },
      extensions: { available: true, isToken2022: t.program === "Token-2022", extensions: t.extensions, fetchedAt: now },
      metadata: { available: true, updateAuthority: t.metadataUpdateAuthority, fetchedAt: now },
      holders: { available: true, top10Share: t.top10Share, top10: t.topHolders.slice(0, 10), excludedCount: t.excludedVaults, fetchedAt: now },
    },
    cohort: f.cohort,
  };
}

export async function mockBacktest() {
  return loadFixture("backtest.json");
}
