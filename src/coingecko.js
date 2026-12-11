// CoinGecko client — the data core of this agent.
// Every function returns data tagged with its source endpoint and fetch time,
// so the verdict can cite its evidence. Nothing here is cached across
// restarts; the in-memory cache below only dedupes parallel calls (60s TTL).
//
// Endpoints used (all under /onchain unless noted):
//   GET /onchain/networks/solana/tokens/{address}          token + pools overview
//   GET /onchain/networks/solana/tokens/{address}/top_holders  top holders (Analyst+; path is top_holders, NOT /holders)
//   GET /onchain/networks/solana/pools/{address}            pool detail (buys/sells)
//   GET /onchain/networks/solana/pools/{address}/ohlcv/{tf} pool OHLCV (volatility)
//   GET /coins/{id}/contract/{address}                     canonicalise mint -> coin
//   GET /coins/categories                                  cohort medians
//
// IMPORTANT (relay critique): verify which of these the free Demo/Analyst key
// actually permits BEFORE finalising the scoring weights. A 401/403 on an
// endpoint is reported as "unavailable on this key tier" and the affected
// check is marked "unknown" — never silently treated as safe or risky.

import { config } from "./config.js";

const CACHE_TTL_MS = 60_000;
const cache = new Map();

function headers() {
  const h = { accept: "application/json" };
  if (config.coingecko.apiKey) {
    h[config.coingecko.keyType === "pro" ? "x-cg-pro-api-key" : "x-cg-demo-api-key"] =
      config.coingecko.apiKey;
  }
  return h;
}

async function get(path) {
  const url = `${config.coingecko.baseUrl}${path}`;
  const now = Date.now();
  const hit = cache.get(url);
  if (hit && now - hit.at < CACHE_TTL_MS) return hit.data;
  const res = await fetch(url, { headers: headers() });
  const fetchedAt = new Date().toISOString();
  if (res.status === 404) {
    // Unindexed token — the normal Long Tail case. Not an error.
    return { __notFound: true, __endpoint: path, __fetchedAt: fetchedAt };
  }
  if (res.status === 401 || res.status === 403) {
    // Distinguish a real CoinGecko tier block from an egress-proxy denial:
    // the sandbox egress answers 403 with a Sentinel policy_denied body for
    // blocked hosts. Misreading that as "key tier too low" would be wrong —
    // no request reached CoinGecko at all.
    let bodyText = "";
    try {
      bodyText = await res.text();
    } catch {
      /* ignore */
    }
    const egressBlocked = /policy_denied|sentinel-policy/i.test(bodyText);
    return {
      __tierBlocked: !egressBlocked,
      __egressBlocked: egressBlocked,
      __status: res.status,
      __endpoint: path,
      __fetchedAt: fetchedAt,
      ...(egressBlocked ? { __egressDetail: bodyText.slice(0, 200) } : {}),
    };
  }
  if (!res.ok) {
    throw new Error(`CoinGecko ${res.status} on ${path}`);
  }
  const data = await res.json();
  data.__endpoint = path;
  data.__fetchedAt = fetchedAt;
  cache.set(url, { at: now, data });
  return data;
}

/** Token overview + pools. Returns { indexed, token, pools } or { indexed:false }. */
export async function fetchToken(mint) {
  // ?include=top_pools is required: without it the response has no
  // `included` pools at all, and the pool-health check scores "unknown"
  // even for heavily traded tokens (found in the 11 Dec live probe).
  const d = await get(`/onchain/networks/solana/tokens/${mint}?include=top_pools`);
  if (d.__notFound) return { indexed: false, mint };
  if (d.__egressBlocked)
    return { indexed: "unknown", mint, reason: `HTTP ${d.__status} — egress proxy denied CoinGecko API (Sentinel policy_denied); no request reached CoinGecko, NOT a key-tier block` };
  if (d.__tierBlocked) return { indexed: "unknown", mint, reason: `HTTP ${d.__status} on token endpoint` };
  const attr = d.data?.attributes ?? {};
  return {
    indexed: true,
    mint,
    name: attr.name,
    symbol: attr.symbol,
    decimals: attr.decimals,
    totalSupply: attr.total_supply,
    fdvUsd: Number(attr.fdv_usd ?? NaN),
    marketCapUsd: Number(attr.market_cap_usd ?? NaN),
    priceUsd: Number(attr.price_usd ?? NaN),
    liquidityUsd: Number(attr.total_reserve_in_usd ?? NaN),
    volume24hUsd: Number(attr.volume_usd?.h24 ?? NaN),
    priceChange24hPct: Number(attr.price_change_percentage?.h24 ?? NaN),
    pools: (d.included ?? []).filter((x) => x.type === "pool").map((p) => ({
      id: p.id,
      address: p.attributes?.address,
      dex: p.attributes?.dex,
      baseTokenPriceUsd: Number(p.attributes?.base_token_price_usd ?? NaN),
      reserveUsd: Number(p.attributes?.reserve_in_usd ?? NaN),
      volume24hUsd: Number(p.attributes?.volume_usd?.h24 ?? NaN),
      txns24h: p.attributes?.transactions?.h24 ?? {},
      priceChange24hPct: Number(p.attributes?.price_change_percentage?.h24 ?? NaN),
    })),
    source: d.__endpoint,
    fetchedAt: d.__fetchedAt,
  };
}

/** Top holders (Analyst plan and above, per CoinGecko docs).
 * NOTE (11 Dec live probe): the path is /top_holders, NOT /holders —
 * /holders 404s for every token (it does not exist in the API). The
 * response shape is data.attributes.holders[] with string percentages.
 * May be plan-gated: returns { available:false, reason } then. */
export async function fetchTopHolders(mint) {
  const d = await get(`/onchain/networks/solana/tokens/${mint}/top_holders`);
  if (d.__notFound) return { available: false, reason: "token not indexed" };
  if (d.__egressBlocked) {
    return { available: false, reason: `egress proxy denied CoinGecko API (Sentinel policy_denied, HTTP ${d.__status}); NOT a key-tier block` };
  }
  if (d.__tierBlocked) {
    return { available: false, reason: `holders endpoint not permitted on this key tier (HTTP ${d.__status})` };
  }
  const rows = (d.data?.attributes?.holders ?? []).map((h) => ({
    rank: h.rank,
    address: h.address,
    label: h.label ?? null, // "LP" = pool account, "Wallet 3" = opaque; see score.js exclusions (§11)
    percentage: Number(h.percentage ?? NaN),
    amount: h.amount,
    valueUsd: Number(h.value ?? NaN),
  }));
  return { available: true, holders: rows, source: d.__endpoint, fetchedAt: d.__fetchedAt };
}

/** Pool detail (buys/sells, reserve). */
export async function fetchPool(poolAddress) {
  const d = await get(`/onchain/networks/solana/pools/${poolAddress}`);
  if (d.__notFound) return { available: false, reason: "pool not indexed" };
  if (d.__egressBlocked) return { available: false, reason: `egress proxy denied CoinGecko API (Sentinel policy_denied, HTTP ${d.__status}); NOT a key-tier block` };
  if (d.__tierBlocked) return { available: false, reason: `pool endpoint not permitted on this key tier (HTTP ${d.__status})` };
  const a = d.data?.attributes ?? {};
  return {
    available: true,
    reserveUsd: Number(a.reserve_in_usd ?? NaN),
    volume24hUsd: Number(a.volume_usd?.h24 ?? NaN),
    txns24h: a.transactions?.h24 ?? {},
    priceChange24hPct: Number(a.price_change_percentage?.h24 ?? NaN),
    source: d.__endpoint,
    fetchedAt: d.__fetchedAt,
  };
}

/** Daily OHLCV for realised volatility / drawdown. */
export async function fetchPoolOhlcv(poolAddress, timeframe = "day", limit = 30) {
  const d = await get(
    `/onchain/networks/solana/pools/${poolAddress}/ohlcv/${timeframe}?limit=${limit}`
  );
  if (d.__notFound) return { available: false, reason: "pool not indexed" };
  if (d.__egressBlocked) return { available: false, reason: `egress proxy denied CoinGecko API (Sentinel policy_denied, HTTP ${d.__status}); NOT a key-tier block` };
  if (d.__tierBlocked) return { available: false, reason: `OHLCV endpoint not permitted on this key tier (HTTP ${d.__status})` };
  const ohlcv = (d.data?.attributes?.ohlcv_list ?? []).map((row) => ({
    time: row[0],
    open: row[1],
    high: row[2],
    low: row[3],
    close: row[4],
    volume: row[5],
  }));
  return { available: true, ohlcv, source: d.__endpoint, fetchedAt: d.__fetchedAt };
}

/** Canonicalise a mint to a CoinGecko coin id (flags impostor tokens). */
export async function fetchCoinByContract(mint) {
  // The {id} here is the network id for the contract endpoint: "solana".
  const d = await get(`/coins/solana/contract/${mint}`);
  if (d.__notFound) return { indexed: false, mint };
  if (d.__egressBlocked)
    return { indexed: "unknown", mint, reason: `egress proxy denied CoinGecko API (Sentinel policy_denied, HTTP ${d.__status}); NOT a key-tier block` };
  if (d.__tierBlocked) return { indexed: "unknown", mint };
  return {
    indexed: true,
    coinId: d.id,
    name: d.name,
    symbol: d.symbol,
    marketCapRank: d.market_cap_rank,
    categories: d.categories ?? [],
    genesisDate: d.genesis_date,
    source: d.__endpoint,
    fetchedAt: d.__fetchedAt,
  };
}

/** Category medians for peer-relative scoring (cached by get()).
 * NOTE: /coins/categories returns CATEGORY-LEVEL aggregates only
 * (market_cap, volume_24h per category) — no per-token data, so it
 * cannot produce medians. The live medians live in src/cohort.js and
 * come from /coins/markets (per-token volume) + the onchain API
 * (per-token liquidity / top holders over a sample). */
export async function fetchCategories() {
  const d = await get("/coins/categories?order=market_cap_desc");
  if (d.__egressBlocked) return { available: false, reason: `egress proxy denied CoinGecko API (Sentinel policy_denied, HTTP ${d.__status}); NOT a key-tier block` };
  if (d.__tierBlocked || !Array.isArray(d)) return { available: false, reason: "categories endpoint not permitted on this key tier" };
  return { available: true, categories: d, source: d.__endpoint, fetchedAt: d.__fetchedAt };
}

/** All coins in a category, paginated (250/page). Returns
 * { coins, capped } — capped is true when the page cap was hit, i.e. the
 * category holds more coins than fetched. The per-token rows
 * /coins/markets gives (market_cap, total_volume) are the raw material
 * for the live volume median. Stops early on a short page. */
export async function fetchCoinMarketsAll(category, maxPages = 10, perPage = 250) {
  const all = [];
  let capped = false;
  for (let page = 1; page <= maxPages; page++) {
    const d = await get(`/coins/markets?vs_currency=usd&category=${encodeURIComponent(category)}&order=market_cap_desc&per_page=${perPage}&page=${page}`);
    if (!Array.isArray(d)) {
      if (d?.__egressBlocked) throw new Error(`egress proxy denied CoinGecko API (HTTP ${d.__status}); NOT a key-tier block`);
      if (d?.__tierBlocked) throw new Error(`markets endpoint not permitted on this key tier (HTTP ${d.__status})`);
      throw new Error("unexpected markets response shape");
    }
    all.push(...d);
    if (d.length < perPage) break;
    if (page === maxPages) capped = true;
  }
  return { coins: all, capped };
}

/** Full coin list with platform contract addresses (one call, ~4 MB).
 * Callers cache the derived id->mint map themselves — this endpoint is
 * essentially static, so re-fetching it every median refresh would be
 * wasteful. */
export async function fetchCoinListPlatforms() {
  const d = await get("/coins/list?include_platform=true");
  if (d?.__egressBlocked) throw new Error(`egress proxy denied CoinGecko API (HTTP ${d.__status}); NOT a key-tier block`);
  if (d?.__tierBlocked) throw new Error(`coins/list endpoint not permitted on this key tier (HTTP ${d.__status})`);
  if (!Array.isArray(d)) throw new Error("unexpected coins/list response shape");
  return d;
}

/** Onchain token overview for up to 30 mints in one call. Returns parsed
 * rows { address, name, symbol, reserveUsd, volume24hUsd, marketCapUsd }.
 * A token missing from the response (unindexed) is simply absent. */
export async function fetchTokensMulti(addresses) {
  const batch = addresses.slice(0, 30);
  if (!batch.length) return [];
  const d = await get(`/onchain/networks/solana/tokens/multi/${batch.join(",")}`);
  if (d.__notFound) return [];
  if (d.__egressBlocked) throw new Error(`egress proxy denied CoinGecko API (HTTP ${d.__status}); NOT a key-tier block`);
  if (d.__tierBlocked) throw new Error(`tokens/multi endpoint not permitted on this key tier (HTTP ${d.__status})`);
  return (Array.isArray(d.data) ? d.data : []).map((item) => {
    const a = item?.attributes ?? {};
    return {
      address: a.address,
      name: a.name,
      symbol: a.symbol,
      reserveUsd: Number(a.total_reserve_in_usd ?? NaN),
      volume24hUsd: Number(a.volume_usd?.h24 ?? NaN),
      marketCapUsd: Number(a.market_cap_usd ?? NaN),
    };
  });
}

/** Fetch everything for one mint in parallel — never sequentially. */
export async function fetchAll(mint) {
  const [token, holders, coin] = await Promise.allSettled([
    fetchToken(mint),
    fetchTopHolders(mint),
    fetchCoinByContract(mint),
  ]);
  return {
    token: token.status === "fulfilled" ? token.value : { indexed: "unknown", mint, reason: String(token.reason) },
    holders: holders.status === "fulfilled" ? holders.value : { available: false, reason: String(holders.reason) },
    coin: coin.status === "fulfilled" ? coin.value : { indexed: "unknown", mint },
  };
}
