# Strategy — relay critique (11 Dec 2026, 100milionseek / deepseek-v4.1-flash-free)

Blunt strategy review before building. Verbatim points, and what was applied.

## 1. Winning edge — a falsifiable track record
> ~400 of 430 entries are "paste mint → LLM says risky". Differentiator: a
> backtest page — 15–20 tokens, half known rugs, half survivors — scored from
> *historical* data vs the actual outcome. Second edge, nearly free: handle
> "this mint isn't indexed by CoinGecko" gracefully (the hackathon is literally
> called Long Tail; most mints have no coin page).

**Applied:** `src/backtest.js` + `GET /api/backtest` + backtest table in the UI.
Filled with verified data 11 Dec 2026 — see §10: **13 rows, all
`verified:true` (8 survivors / 5 rugged or dead)**. Accuracy was 62%
(8/13) under scoring v1; after the scoring-v2 fixes (§11) it is **92%
(12/13)** — rugs 5/5 warned, survivors 7/8 (RAY the one miss, flagged
HIGH on concentration).
Unindexed tokens return `{ indexed:false }` and score via the on-chain
fallback path, never crash.

## 2. Features that matter (ranked)
1. Evidence-linked verdict — every red-flag row shows endpoint, timestamp, raw value.
2. Peer-relative scoring — percentile vs same-age/category cohort, not arbitrary thresholds.
3. Backtest / receipts page.
4. Shareable report URL, no login.
5. Unindexed-token fallback via on-chain pool data.

**Cut (deliberately NOT built):** chat personality/streaming prose, watchlists,
portfolio, auth, database, multi-chain, custom chart library, dark-mode toggle.

**Applied:** evidence table in UI + `score.js` (each check cites source +
fetchedAt); peer-relative scoring via cohort medians (`peerScore` log-ratio);
shareable `?mint=` deep links; on-chain fallback for unindexed tokens.

## 3. Traps
- Fixture data shown as live. → Mock mode is opt-in, labelled MOCK everywhere;
  live mode never substitutes fixtures on failure (returns 502).
- Arbitrary point-sum scoring. → Peer-relative + per-check evidence; weights
  documented in `src/score.js`.
- README requires a Pro key / private env var. → Demo/Analyst key only; the
  free key from the hackathon form is enough. TODO before submit: cold-clone
  the repo into a fresh directory with a brand-new key and run the README steps.
- Crash on unindexed mints. → Handled (see §1).
- Sequential calls = 40s spinner. → `Promise.allSettled` in `fetchAll()` and
  `fetchAllOnChain()`; 60s in-memory cache.
- Demo mistakes: no real typing, no red-flag example, ends on charts, missing
  attribution / .env.example / screenshots. → Demo script must show a real
  mint typed + a red-flag verdict; attribution is in the UI footer + README.

## 4. CoinGecko depth — core vs decorative
- Decorative: `/simple/price`, `/coins/markets` + sparkline.
- Core: `/onchain/networks/solana/tokens/{address}` (liquidity, FDV vs mcap,
  pool count, volume-to-liquidity turnover), `/onchain/.../pools/{pool}`
  (buy/sell counts, price change), `.../tokens/{address}/holders` (top-10/20
  concentration), pool OHLCV (volatility, drawdown),
  `/coins/{id}/contract/{address}` (canonicalise mint→coin, flag impostors),
  categories for cohort medians.
- Rule: every score component must cite one of these. Delete any input that
  can't be traced to an endpoint.
- **Verify which endpoints the free Demo/Analyst key permits** — don't design
  the core around endpoints the judge's key can't hit.

**Applied:** `src/coingecko.js` implements exactly those endpoints; 401/403 is
reported as "unavailable on this key tier" and the check becomes "unknown".
TODO before submit: probe each endpoint with the real key and adjust weights
if `holders` (or another) is gated.

## 5. Solana depth — meaningful, not an input box
- Mint + freeze authority null (cheapest, highest-signal).
- Token-2022 extensions: transfer fee, permanent delegate, transfer hook,
  non-transferable. Genuine rug vector, most entries miss it.
- Metadata update authority still live (name/symbol mutable).
- Top-10 holder share **excluding** pool vaults, LP mints, known CEX addresses.
- LP burned % / pool authority status.
- Holder count + 7-day growth.
- Do three correctly rather than six sloppily.

**Applied:** `src/solana.js` implements mint/freeze authority, Token-2022
extension scan, metadata-authority parse (by hand, no Metaplex SDK), and
top-10 concentration with pool-vault exclusion. LP-burn % and holder-count
growth are TODO (marked in code) — pool-authority data is thin on public RPC.

## 6. Live probe — 11 Dec 2026 (Analyst key, pro-api host)

Probed from this VM with the real Analyst key (key type `pro`,
`pro-api.coingecko.com`, header `x-cg-pro-api-key`). Test token: BONK
(`DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263`, verified against 3 public
sources; an earlier 42-char typo of the mint caused a spurious
"Invalid public key input" — always verify mint length 44 + `PublicKey`
round-trip before blaming the code).

### CoinGecko endpoints — ALL BLOCKED BY EGRESS, NOT BY KEY TIER

| Endpoint | Result |
|---|---|
| `GET /ping` | HTTP 403 — Sentinel `policy_denied` from the VM egress proxy |
| `GET /onchain/networks/solana/tokens/{mint}` | HTTP 403 — same |
| `GET /onchain/.../tokens/{mint}/holders` | HTTP 403 — same |
| `GET /coins/solana/contract/{mint}` | HTTP 403 — same |
| `GET /coins/categories` | HTTP 403 — same |
| `GET /onchain/.../pools/{pool}`, `.../ohlcv/{tf}` | Not probed — no pool address without the token response; same host/policy, same denial expected |

**Key validity is still UNVERIFIED**: no request reached CoinGecko, so the
key itself was never authenticated. The 403s are the sandbox egress proxy
denying `pro-api.coingecko.com` (Sentinel policy, needs user approval) — the
client now detects the `policy_denied` body and labels it "egress proxy
denied … NOT a key-tier block" instead of the old misleading "not permitted
on this key tier". **Do not "fix" this by switching hosts/keys from this VM;
the unblock needs egress approval.** Verify the key + all endpoints from a
host where CoinGecko is reachable (deploy host, or Noe's laptop) before
submit; the holders endpoint is still the open question (suspected gated on
some tiers, unproven either way).

### Solana RPC (`api.mainnet-beta.solana.com`) — LIVE, except holders

- `getAccountInfo`-based checks work: mint/freeze authority, Token-2022
  extensions, metadata PDA — all live in the BONK report below.
- `getTokenLargestAccounts` (+ `getTokenSupply` in the same path): **persistent
  HTTP 429** on the public RPC, two attempts ~1 min apart, 4 retries each.
  The on-chain holder-concentration fallback is therefore unreliable here;
  the CoinGecko holders endpoint is the intended primary source for that
  check. Consider a dedicated RPC (Helius/QuickNode free tier) for the
  demo/deploy host.

### Live report — BONK (correct mint), 11 Dec 12:44 WIB

- Score **27/100, band HIGH, redFlags []** — no check failed; 5 of 8 checks
  (55 of 100 pts) are `unknown` because CoinGecko is unreachable.
- On-chain, all live and cross-checked against public sources:
  authorities PASS 15/15 (mint + freeze renounced), Token-2022 PASS 10/10
  (plain SPL), metadata WARN 2/5 (update authority live).
- Public cross-check (not from our API): top-10 ~30% (would score 14/20
  warn), mcap ~$164M, mint/freeze revoked — consistent with our on-chain
  reads.

### Scoring consequence — renormalise or add INCONCLUSIVE

A famous, revoked-authority, $164M token scores HIGH (27/100) purely because
55 points are missing, not because anything is risky. Renormalised over
available checks the same report is 27/30 = **90/100 (LOW)**. Recommendation
before submit: **(a)** renormalise the score over available max points when
unknowns exist, showing both raw and renormalised figures; or **(b)** add an
`INCONCLUSIVE` band when unknowns cover ≥50% of points, so "no data" is never
presented as "riskiest". Do not silently re-weight CoinGecko checks to zero
— the missing data must stay visible as `unknowns[]`.

### Scaffold fixes made during the probe (11 Dec)

- `npm start` did not load `.env` (no dotenv dep) — the server failed with
  "COINGECKO_API_KEY is not set" even with `.env` present. Fixed at first
  with `node --env-file=.env src/index.js` (Node ≥20.6), but that crashes
  on hosts with no `.env` file (e.g. Render, where vars come from the
  dashboard). Fixed properly on 11 Dec (deploy prep): added the `dotenv`
  dependency, `src/config.js` calls `dotenv.config()` (no-op when no
  `.env` exists, dashboard vars always win), and `npm start` is plain
  `node src/index.js`. Verified both ways — with `.env` locally and with
  dashboard-style env vars and no `.env` file (BONK 81/100 LOW, 0 unknown).
- `src/coingecko.js` now distinguishes egress-block (`__egressBlocked`)
  from tier-block on 401/403, and all fetchers carry the reason through.

## 7. Scoring fix — raw + renormalised + INCONCLUSIVE (11 Dec 2026)

Implemented the §6 recommendation (option a + b combined). Weights
**unchanged** (liquidity 20, turnover 15, holders 20, authorities 15,
Token-2022 10, metadata 5, FDV 10, pool 5 = 100).

**Correction to the §6 numbers:** the live BONK report had **70** points
unknown, not 55 — five unknown checks (liquidity 20 + turnover 15 +
holders 20 + FDV 10 + pool 5). The earlier "55" counted only the three
CoinGecko-heavy checks and missed FDV + pool. Available max was 30
(authorities 15 + Token-2022 10 + metadata 5), so 27/30 = **90**
renormalised stands; only the unknown-points total was understated.

**New `scoreToken()` output** (`src/score.js`):
- `score` — raw points, unknowns count as 0. Never the verdict alone.
- `renormalizedScore` — `round(raw / availableMax * 100)`, i.e. judged on
  the evidence that exists; `null` when no check has data.
- `unknownPoints` / `availableMax` — the missing-data accounting, kept
  visible instead of silently re-weighting checks to zero.
- `inconclusive` — true when unknown points are >= 50% of the total.
- `band` — `"INCONCLUSIVE"` when inconclusive; otherwise the risk band
  (LOW/MEDIUM/HIGH/EXTREME, same 80/50/25 cut-offs) of the **renormalised**
  score. `renormalizedBand` is also returned as informational data only —
  the UI never presents it as a verdict when inconclusive.

**BONK after the fix:** raw 27/100, renormalised 90/100, band
**INCONCLUSIVE** ("Data incomplete — 70/100 points are unknown… No risk
verdict can be given"). A $164M token with revoked authorities is no longer
shown as HIGH risk just because its CoinGecko data was unreachable.

**UI** (`public/`): the report shows both scores side by side plus an
INCONCLUSIVE banner (or a smaller note when some — but < 50% — points are
unknown); the backtest table shows the renormalised score next to the raw
one whenever they differ. Backtest `warned` counts HIGH/EXTREME only, so an
INCONCLUSIVE row is never claimed as a warning — missing data is not
evidence of a rug.

**Verified 11 Dec:** `node --check` on changed files; `npm run mock`
report on the BONK mint returns raw 76 / renormalised 76 / MEDIUM with 0
unknowns (fixture has full data), and every check still cites source +
fetchedAt + raw value. Synthetic BONK-like evidence (5 unknown checks)
returns raw 27 / renormalised 90 / INCONCLUSIVE; all-unknown evidence
returns raw 0 / renormalised null / INCONCLUSIVE.

## 8. Live probe #2 — egress unblocked, key verified (11 Dec 2026)

Noe approved the egress request; the proxy now allows
`pro-api.coingecko.com`. Re-probed from this VM with the real Analyst key
(type `pro`, `x-cg-pro-api-key` header). `/ping` → **HTTP 200
"(V3) To the Moon!"** — the key is authenticated and valid.

### Endpoint status (Analyst key, pro host)

| Endpoint | Result |
|---|---|
| `GET /ping` | HTTP 200 |
| `GET /onchain/networks/solana/tokens/{mint}` | HTTP 200 (BONK: price $0.00000185, FDV ~$163M) |
| `GET /onchain/.../tokens/{mint}/top_holders` | HTTP 200 — 10 rows with rank/address/percentage/value |
| `GET /onchain/.../tokens/{mint}/holders` | HTTP 404 for BONK, JUP and WIF — **the path does not exist** (see below) |
| `GET /coins/solana/contract/{mint}` | HTTP 200 (bonk, marketCapRank 160) |
| `GET /coins/categories` | HTTP 200 (357 KB) |
| `GET /onchain/.../pools/{pool}` | HTTP 200 |
| `GET /onchain/.../pools/{pool}/ohlcv/day` | HTTP 200 (30 daily candles) |

### The holders endpoint is NOT gated — the client had the wrong path

The client called `/holders`, which 404s for **every** token (BONK, JUP,
WIF alike) because that path does not exist in the CoinGecko API. The
real endpoint is **`/top_holders`**, documented as available on Analyst,
Lite, Pro and Enterprise plans — and it returns HTTP 200 on this Analyst
key with 10 holders (BONK top-10 = 40.41%). Fixed in `src/coingecko.js`:
path changed to `/top_holders`, parser updated to the real response shape
(`data.attributes.holders[]`, string percentages, `rank`/`value` fields).
**No re-weighting was needed** — the holders check (20 pts) now has live
data, so the §6 fallback discussion is closed for this key tier.

### Second bug found by the probe: token fetch lacked `?include=top_pools`

Without the query param the token response has no `included` pools, so
the pool-health check scored "unknown" even for heavily traded tokens.
Fixed: `fetchToken()` now requests `?include=top_pools` (3 pools
returned; top pool 3,581 buys / 4,454 sells in 24h). Minor cosmetic
residue: the included pool objects carry no `dex` name (`null`), so the
pool check detail shows "Top pool: ? — <address>".

### Live report — BONK, after both fixes (11 Dec 13:28 WIB)

- Score **77/100, renormalised 77/100, availableMax 100, unknownPoints 0,
  inconclusive false, band MEDIUM, redFlags []**.
- All 8 checks have data: liquidity pass 20/20; turnover pass 10/15
  ($408,908 volume on $1,303,785 liquidity); holders warn 7/20 (top-10
  40.41%); authorities pass 15/15 (mint + freeze renounced);
  Token-2022 pass 10/10 (plain SPL); metadata warn 2/5 (update
  authority live); FDV pass 10/10; pool warn 3/5 (44.6% buy share,
  just under the 45% pass cut-off).
- Before/after: raw 27/100, 70 pts unknown, INCONCLUSIVE (egress
  blocked) → **77/100 MEDIUM, 0 unknown** (egress open + both fixes).
- Verified: report JSON and server log contain no key material; UI `/`
  returns HTTP 200; `node --check` passes on the edited file.

### Still open (not blocking submit)

- **Cohort medians are now live** (see §9 below) — the hardcoded values
  remain only as per-field fallback when a live source fails.
- **On-chain holders fallback still 429s** on the public RPC
  (`getTokenLargestAccounts`); CoinGecko `top_holders` now covers the
  check, but the fallback stays unreliable here. A dedicated RPC
  (Helius/QuickNode free tier) would fix it for the deploy host.
- Rank-2 BONK holder is labelled "Wallet 3" (9.49%) — possibly a
  custody/CEX wallet. The score does not exclude labelled wallets yet;
  worth a look before submit (excluding known exchange wallets would
  lower the concentration warn for large caps).

## 9. Live cohort medians (11 Dec 2026)

### What changed
- The hardcoded medians (liquidity $85,000, volume $12,000, top-10 0.30)
  are now only a per-field FALLBACK. Live medians come from `src/cohort.js`
  (`fetchCohortMedians()`), computed on the first live report request and
  cached 1 hour. The `/api/report` response includes a `cohort` object and
  the UI shows a cohort line under the verdict.
- `/coins/categories` does NOT supply the medians: it returns
  category-level aggregates only (market_cap, volume_24h per category) —
  no per-token rows, so no median can be computed from it. The medians
  come from `/coins/markets` + the onchain API instead. The README
  endpoint table is corrected accordingly.

### Cohort choice
- Cohort = **top 2,500 Solana-ecosystem tokens by market cap**
  (CoinGecko category `solana-ecosystem`, `/coins/markets`, 10 pages ×
  250). The category holds more than 2,500 coins (page 11 also returns
  250 rows), so the result is flagged `capped: true`.
- Why top 2,500 and not all: the deep tail is dominated by
  dead/zero-liquidity tokens that would drag the medians toward zero and
  make the peer bar meaningless. The median is robust to the huge
  outliers at the top (SOL/USDT/USDC volumes in the billions do not move
  the middle value), so no exclusions (stables, wrapped) are applied.

### How each median is computed
- `medianVolume24hUsd` — median of `total_volume` across all 2,500 coins
  in the cohort (live).
- `medianLiquidityUsd` — median of `total_reserve_in_usd` over a
  deterministic spread sample of up to 30 mints (every k-th coin by
  market-cap rank, so the sample spans whales down to micro-caps),
  fetched in ONE call via `/onchain/.../tokens/multi/{addresses}`. Mint
  addresses come from `/coins/list?include_platform=true` (cached 24h,
  ~4 MB).
- `medianTop10Share` — median top-10 holder share over the first 10
  mints of the same sample, via `/top_holders` in parallel.
- A cold refresh costs ~15–20 upstream calls (10 market pages + list +
  multi + 10× top_holders); warm requests cost ~0 thanks to the 1h cache.

### Fallback semantics (per-field, explicit)
- Each median falls back independently to its hardcoded value when its
  live source fails, flagged `"fallback"` per-field in the cohort object.
- If the **liquidity** median is a fallback, the liquidity check is marked
  `"unknown"` — scoring a token against a stale hardcoded number is not a
  peer comparison (the check's detail shows the fallback value for
  reference). Other checks are unaffected.
- Fixture cohorts (mock/backtest) carry source `"fixture"` and are trusted.

### Sampling jitter (measured, not a bug)
- The liquidity/top-10 medians are sample-based (n≈28, n=10), so they
  jitter between fresh processes: liquidity median measured $24.5k /
  $28.1k / $38.8k across three cold runs; top-10 0.53 / 0.58 / 0.67.
  Volume median (n=2,500) is stable: $703–$706. Within a running server
  the 1h cache keeps the medians fixed; a borderline token's liquidity
  points can move ±2–3 points between restarts.

### Test results (live, 11 Dec 2026)
- **BONK** (`DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263`): live medians
  $24.5k / $706 / 0.67 → **77/100 MEDIUM, 0 unknown** — identical to
  hardcoded medians (77 MEDIUM). BONK's $1.30M liquidity is far above
  both medians, so the peer check maxes out either way.
- **CatFu** (`FP7NvFXQXoZL1nQC5QZtE1bzwgALdxj1TeA9J25epump`, mcap ~$22k,
  liquidity $7,557): live medians $38.8k / $704 / 0.53 → **53/100
  (renorm 56) MEDIUM, 5 unknown (metadata check)**; hardcoded medians →
  50/100 (renorm 53) MEDIUM. The live median raised the liquidity check
  0 → 3 pts (5 pts in a re-run with median ~$24k). Band unchanged.
  CatFu's top-10 is 59.5% (fail, 0/20) and its metadata check is unknown.
- Mock mode still works: 76/100 MEDIUM, cohort source `"fixture"`.
- Live HTTP check: `/api/report` returns the cohort object, the UI cohort
  line renders, `/` returns 200; server killed after test, port 3000
  closed. Test script: `scripts/test-cohort-live.mjs <mint>` (scores one
  mint with live vs hardcoded medians on the same live evidence).

### Finding: the hardcoded medians were far off reality
- Live volume median ≈ $704 vs hardcoded $12,000 (17× too high). Live
  top-10 median ≈ 0.53–0.67 vs hardcoded 0.30 (real small tokens are far
  more concentrated than assumed). Live liquidity median ≈ $24k–$39k vs
  hardcoded $85k (2–3.5× too high). The volume/top-10 medians are not
  used in scoring yet (turnover and holders checks use fixed thresholds)
  — if they ever become peer-relative, these live values are the honest
  baseline.

## 10. Backtest dataset — filled with verified data (11 Dec 2026)

**Result: 13 verified rows (8 survivors, 5 rugged/dead), accuracy 62%
(8/13), run via `GET /api/backtest` on the live server. Survivors 8/8
correct; rugs 0/5 warned. All five rug/dead rows score MEDIUM (50–62).
The model does not flag a single rug. Reported honestly; weights were NOT
changed to flatter the number — see recommendations below.**

| Symbol | Snapshot | Outcome | Raw | Renorm | Band | Correct |
|---|---|---|---|---|---|---|
| BONK | 2026-11-01 | survived | 82 | 82 | LOW | ✓ |
| JUP | 2026-11-01 | survived | 71 | 71 | MEDIUM | ✓ |
| WIF | 2026-11-01 | survived | 84 | 84 | LOW | ✓ |
| RAY | 2026-11-01 | survived | 73 | 73 | MEDIUM | ✓ |
| ORCA | 2026-11-01 | survived | 62 | 62 | MEDIUM | ✓ |
| PYTH | 2026-11-01 | survived | 82 | 82 | LOW | ✓ |
| KMNO | 2026-11-01 | survived | 73 | 73 | MEDIUM | ✓ |
| DRIFT | 2026-11-01 | survived | 73 | 73 | MEDIUM | ✓ |
| LIBRA | 2025-02-15 | rugged | 37 | 62 | MEDIUM | ✗ |
| HAWK | 2024-12-05 | rugged | 37 | 62 | MEDIUM | ✗ |
| MELANIA | 2025-01-21 | rugged | 30 | 50 | MEDIUM | ✗ |
| BODEN | 2026-12-11 | dead | 61 | 61 | MEDIUM | ✗ |
| ANALOS | 2026-12-11 | dead | 59 | 59 | MEDIUM | ✗ |

### How each field was verified
- **Mints:** CoinGecko `/coins/solana/contract/{mint}` (authoritative).
  Dexscreener search was rejected as a mint source — it returned copycat
  mints for JUP, WIF, POPCAT, BOME and WEN.
- **Survivors (snapshot 2026-11-01):** mcap/volume from CoinGecko
  `/coins/{id}/history?date=01-11-2026`; FDV = price × total supply from
  Solana RPC `getAccountInfo`; liquidity, top-10 share and top-pool txns
  from the CoinGecko onchain API as of 11 Dec 2026 — disclosed per row,
  because no public API exposes historical pool/holder data; authorities,
  program and metadata update authority from Solana RPC 11 Dec 2026.
- **LIBRA / HAWK / MELANIA (dated launch snapshots):** top-10 share from
  Bubblemaps cluster analysis (LIBRA 82%, HAWK 96%, MELANIA 82%), used as
  a top-10 proxy; liquidity/pool txns are `null` — no public API exposes
  historical pool reserves. Metadata update authority cross-checked
  against Bubblemaps' named creator wallets: LIBRA's is `DEfcyK…` and
  MELANIA's is `GtdNPb…` — both match the RPC value exactly.
- **BODEN / ANALOS (current-state snapshot, 11 Dec 2026):** late
  snapshots — they test whether the model recognises a dead token's
  profile, NOT a timely warning. All fields from the CoinGecko onchain
  API; outcomes from CoinGecko history + memecoin.wiki / CoinCodex
  (ANALOS: peak ~$150–215M implied, 25 Dec 2023 ATH, −99.9% by mid-2026;
  BODEN: mcap $238.6M Apr 2024 → $2.55M Dec 2024 → $0.67M Dec 2026).
- **JENNER dropped:** mint not resolvable — CoinGecko search returns
  nothing for "jenner"/"caitlyn" and Dexscreener search is unreliable for
  mint resolution. No row invented. (Sahil Arora case, May 2024, $42.6M
  peak — documented, but unverifiable mint = deleted row, per the rule.)
- **Cohort:** live medians from §9 (liquidity $28,100, volume $704,
  top-10 0.58, source `"live"`, 2,500 coins) — the old hardcoded fixture
  values ($85k / $12k / 0.30) are no longer used.

### Why the model misses every rug (the honest finding)
1. **Celebrity insider rugs pass everything except holders at peak.**
   LIBRA/HAWK: revoked authorities (15/15), plain SPL (10/10), FDV≈mcap
   (10/10), frenzy volume. The only failing check is holders (0/20).
   Raw 37/60 available → renormalised 62 MEDIUM. MELANIA is the
   closest: FDV/mcap 6.65× warns (3/10), raw 30/60 → 50 MEDIUM — one
   point from HIGH.
2. **Structural ceiling.** For a revoked-authority plain-SPL token with
   FDV≈mcap, the guaranteed points are 15+10+2+10 = 37 and liquidity can
   add up to 20. The maximum penalty left (turnover 15 + holders 20 +
   pool 5 = 40) means a token needs liquidity ≈ 0 AND turnover ≈ 0 AND
   concentrated holders AND a sell-dominated pool to reach HIGH. Real
   rugs keep pool reserves (liquidity $23k–$5M even after death) and
   their 24h pool txns are too thin to dominate either way. BODEN (61)
   and ANALOS (59) prove it in the dead state: liquidity still
   $223k/$50k, pools still buy-majority on tiny counts.
3. **The §7 renormalisation cuts both ways.** It correctly stops a
   data-poor token from reading as HIGH (BONK), but it also rescues rugs
   with missing historical data: LIBRA/HAWK's 40 unknown points
   (liquidity/turnover/pool) are excluded from the denominator, so 37/60
   reads as 62 MEDIUM instead of 37 HIGH.
4. **Daily 00:00 UTC history snapshots cannot capture an intra-day rug
   peak.** HAWK's ~30-minute $490M peak is invisible in the dated data;
   the 5 Dec row is the first post-dump point. A scorer built on daily
   snapshots cannot warn in time for a 30-minute event — only a live
   holder/pool feed could.
5. **Survivors expose the mirror problem.** JUP (top-10 64.7%), RAY
   (82.9%) and ORCA (62.0%) all FAIL the holders check — treasury /
   vesting wallets dominate the top-10 of legitimate large caps. The
   holders check cannot tell a team treasury from an insider cluster.
   ORCA also shows the authorities check's asymmetry: a LIVE mint
   authority scores 0/15, yet the token still lands MEDIUM (62) — the
   check is too weak to matter alone.

### Recommendations (NOT implemented — for approval before submit)
1. Raise the holders weight (e.g. 20 → 30) and/or add a hard cap:
   top-10 ≥ 0.70 → band at most HIGH; top-10 ≥ 0.85 with a
   single-cluster source → EXTREME. That alone flips LIBRA (0.82),
   HAWK (0.96) and MELANIA (0.82) to warned. Cost: JUP/RAY/ORCA would
   also drop (false positives on treasury-heavy survivors) unless the
   check excludes labelled treasury/vesting wallets — which needs a
   label source (Solscan labels, CoinGecko categories, or a curated
   list).
2. Add a cluster-concentration signal distinct from top-10 share
   (Bubblemaps-style: share held by the largest connected wallet
   cluster). Top-10 share and cluster share are different quantities;
   the rugs' smoking gun was the CLUSTER (82–96%), not just the top-10.
3. Add a "dead volume" check: 30-day volume ≈ 0 with liquidity > 0
   (BODEN/ANALOS: 24h volume $4.4k/$1.5k on $223k/$50k liquidity,
   turnover 2–3%) — a token nobody trades any more is dead even if its
   pool still holds reserves.
4. Do NOT lower the liquidity median back to the old $85k fixture value
   to flatter the result: with $85k, HAWK's current-state liquidity
   ($23.6k) would score 4/20 instead of 9/20 and its raw would drop to
   46 (HIGH) — a "correct" row bought with a wrong median. The live
   $28.1k median is the honest baseline (§9); keep it.
5. Keep the accuracy figure on the page as measured (62%), with the rug
   misses visible — a backtest that hides its misses is the exact
   "fixture shown as live" trap §3 warns about.

**Status 11 Dec 2026:** recommendations 1 (hard cap) and 3 (dead
volume) were approved by Noe ("Ya, perbaiki skornya") and implemented
as scoring v2 — see §11. The cluster-signal recommendation (2) is still
open (no cluster data source in the current API set); recommendation 4
(keep the live median) was honoured; recommendation 5 stands — the new
accuracy is 92% (12/13) with the one miss (RAY) visible.

## 11. Scoring v2 — band floors, LP/authority exclusions, dead volume (11 Dec 2026)

Approved by Noe 11 Dec 2026 ("Ya, perbaiki skornya"). Fixes the §10
finding (accuracy 62%, 0/5 rugs warned) without touching the live cohort
medians (§9) or inventing data.

### What changed

**1. Band floors (hard caps) — `src/score.js`.** The points band is now a
*minimum* risk severity, applied after the renormalised band:
- Adjusted top-10 concentration ≥ 0.70 → band at least **HIGH**;
  ≥ 0.85 → **EXTREME**.
- Dead volume (see below) → band at least **HIGH**.
- **INCONCLUSIVE still wins**: a floor is a verdict, and a verdict needs
  at least half the evidence present. A token with ≥ 50% unknown points
  is never floored into a risk band.
- Applied floors are returned as `caps[]` in the result
  (`{ rule, threshold, cap, detail }`) and shown in the UI next to the
  band, so a capped verdict is never unexplained. The backtest table
  shows the floor under the band.

**2. Holders check — labelled breakdown + exclusions.** The check now
prefers the labelled holder breakdown (CoinGecko `top_holders` rows, or
the backtest snapshot's `topHolders`) and excludes exactly two kinds of
rows:
- Label `"LP"`: the row is a liquidity-pool account (pool reserves),
  not a wallet that can dump. This is the same rule the on-chain path
  already applied to pool vaults, now applied to the CoinGecko path.
- Any address currently holding the token's mint authority, freeze
  authority, or metadata update authority: definitionally a
  team/operator wallet — it holds protocol powers no ordinary holder
  has. The addresses come from the evidence the app already fetches
  (`onchain.mintInfo` / `onchain.metadata`), so the rule generalises to
  any token.
- **Everything else counts**, including the opaque `"Wallet 3"` label
  and unlabelled whales: an ambiguous label is not evidence of a
  treasury. Raw and adjusted sums are both shown in the check value and
  detail; the adjusted sum is a lower bound (only the 10 returned rows
  are visible, so replacement holders at ranks 11+ are not counted —
  bounded by the smallest included row per excluded row).

**What the labels actually contain (probed 11 Dec 2026, 13 tokens,
130 top-10 rows):** only two non-null labels exist — `"LP"` and
`"Wallet 3"`. The `"Wallet 3"` address (`9WzDXwBb…`) is the SAME wallet
across BONK (9.49%), WIF (10.92%), RAY (2.88%) and PYTH (2.40%) —
consistent with a custody/exchange wallet, but the label does not say
so, so per the ambiguity rule it counts as an ordinary holder.
JUP/RAY/ORCA's big treasury wallets are UNLABELLED — the label route
alone cannot fix them.

**On-chain check on the big unlabelled wallets (11 Dec 2026, Solana
RPC `getAccountInfo`):** RAY #1 (50.93%), RAY #2 (16.08%), JUP #1
(24.78%) and the shared `"LP"` address are all plain system-owned
wallets (owner = System Program, no data, not executable) — no
program-account distinction to exploit. RAY #1 / JUP #1 cannot be
verified as team wallets from any data source available to the app, so
they count as ordinary holders. The authority-address rule is what
fixes JUP (its #2 holder, 24.52%, IS the metadata update authority)
and ORCA (its #1 holder, 18.93%, IS the live mint authority).

**3. Dead-volume check (5 pts, split from turnover: 15 → 10 + 5, total
stays 100).** 30-day top-pool volume (OHLCV, fetched in `src/index.js`
for the top pool, best-effort — a failed fetch leaves the check
"unknown", never fails the report) vs total liquidity:
- ≥ 2.0x → 5 pass; 1.0–2.0x → 3 warn;
- < 1.0x **and** 24h turnover < 5% → 0 fail + dead → band floor HIGH;
- < 1.0x but trading today → 3 warn (quiet month, not dead).
Calibrated on the backtest (measured 11 Dec 2026, top-pool 30d volume /
total liquidity): survivors 2.28x–47.12x (min DRIFT 2.28x), dead/rug
rows 0.008x–0.89x (max BODEN 0.89x) — the 1.0x/2.0x thresholds sit in
the gap. **BODEN (0.89x) is the nearest boundary** — it fails by a hair,
documented here, not hidden. Rug rows have no pool data at launch, so
the check is "unknown" for them and the concentration floor catches
them instead.

**4. Cohort medians unchanged.** Live medians kept (§9); NOT reverted
to the old hardcoded values to flatter results (the §10 trap, avoided).

### Backtest v2 results (same 13 verified rows; labelled breakdowns + 30d volumes added to the 10 rows with pools)

| Symbol | Outcome | Raw | Renorm | Band | Floor | Correct |
|---|---|---|---|---|---|---|
| BONK | survived | 82 | 82 | LOW | — | ✓ |
| JUP | survived | 78 | 78 | MEDIUM | — | ✓ |
| WIF | survived | 84 | 84 | LOW | — | ✓ |
| RAY | survived | 73 | 73 | HIGH | concentration ≥ 0.70 | ✗ |
| ORCA | survived | 69 | 69 | MEDIUM | — | ✓ |
| PYTH | survived | 82 | 82 | LOW | — | ✓ |
| KMNO | survived | 73 | 73 | MEDIUM | — | ✓ |
| DRIFT | survived | 73 | 73 | MEDIUM | — | ✓ |
| LIBRA | rugged | 37 | 62 | HIGH | concentration ≥ 0.70 | ✓ |
| HAWK | rugged | 37 | 62 | EXTREME | concentration ≥ 0.85 | ✓ |
| MELANIA | rugged | 30 | 50 | HIGH | concentration ≥ 0.70 | ✓ |
| BODEN | dead | 68 | 68 | HIGH | dead volume | ✓ |
| ANALOS | dead | 77 | 77 | HIGH | dead volume | ✓ |

**Accuracy 92% (12/13), was 62% (8/13). Rugs/dead 5/5 warned;
survivors 7/8.** Run via `GET /api/backtest` (live server) and
confirmed in mock mode — identical. Per-row notes:
- JUP 71 → 78: the metadata-authority exclusion (24.52%) moves holders
  0 → 7 (adjusted top-10 40.2%).
- ORCA 62 → 69: the mint-authority exclusion (18.93%) moves holders
  0 → 7 (adjusted 43.1%).
- ANALOS 59 → 77 by points but HIGH by floor: the LP exclusion
  (36.90%) reveals its real concentration is only 19.9% (holders
  0 → 20) — it is not concentrated, it is just dead, and the
  dead-volume floor says so.
- BODEN 61 → 68 by points, HIGH by floor: LP exclusion moves holders
  0 → 7 (adjusted 40.3%); the floor does the warning.
- MELANIA 30 → HIGH: FDV/mcap 6.65x warns (3/10) as before; the
  concentration floor (0.82) does the rest.

### The honest trade-off — RAY

RAY (82.1% adjusted top-10) is capped HIGH: its #1 holder (50.93%) is
an unlabelled plain wallet that no available source identifies as a
team treasury, and other tools flag RAY's concentration too (NAVI:
top-10 77.9%, largest 25% after their own pool/exchange exclusions;
Rug.Tools: top-10 75.5%, largest 25.0%, "could not confidently
identify" the largest account). The model cannot distinguish RAY's
treasury from LIBRA's insider cluster with the data it has — so it
flags both. Fixing RAY without evidence would mean hardcoding a
per-token exception, i.e. fitting the backtest. The miss stays visible
in the table and in the README.

### Live regression (11 Dec 2026, after v2)

- **BONK** (`DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263`): **79/100
  MEDIUM, 0 unknown** (was 77). Turnover 10/15 → 7/10 (31.2% live
  turnover), dead-volume 5/5 (30d 6.86x), holders 7/20 (40.4%). Band
  unchanged. Later the same day a fresh live run measured **81/100 LOW,
  0 unknown** (see §12) — the ±3pt run-to-run wobble from the live
  cohort sample; the demo video narrates the 81 run.
- **CatFu** (`FP7NvFXQXoZL1nQC5QZtE1bzwgALdxj1TeA9J25epump`):
  **71/100 (renorm 75) MEDIUM, 5 unknown (metadata)** (was 53/100,
  renorm 56). The jump is the LP exclusion working as designed: its #1
  "holder" (28.8%) is the pump.fun bonding-curve reserve labelled LP;
  adjusted top-10 is 30.6%, not 59.5%. Band unchanged. Verified live:
  the excluded row is label `"LP"`, address `4AFZ7Xzcbm…`.
- Mock mode: report 78 MEDIUM, 0 unknown (fixture gained a 30d volume
  field); backtest 12/13 = 92% via the mock server too. UI `/` 200;
  caps note renders.

### Bug found during the fix (recorded, not hidden)

CoinGecko returns holder percentages as **strings** (`"10.62"`). The
first version of the adjustment code used `Number.isFinite(h.percentage)`
— false for strings — and skipped every row, scoring 0.0% concentration
(20/20) for all tokens: a **100% backtest bought by a type bug**. Caught
by reading the per-check table (every holders check read 0.0%), fixed by
coercing with `Number()` first; the backtest fixture now stores numbers.
Lesson: never trust a 100% backtest without reading the per-check table
— the same "fixture shown as live" trap §3 warns about, in a new shape.

### Files changed

- `src/score.js` — `adjustedTop10()` + exclusion rules, turnover
  15 → 10, dead-volume check, band floors + `caps[]` in the result.
- `src/coingecko.js` — `fetchTopHolders` now parses the `label` field.
- `src/index.js` — fetches top-pool 30d OHLCV volume, attaches
  `volume30dUsd` to the token (best-effort, never fails the report).
- `src/backtest.js` — passes snapshot `topHolders` breakdown +
  `volume30dUsd` into `scoreToken()`; rows carry `caps`.
- `src/mock.js` + `data/fixtures/tokens.json` — mock fixture gained
  `volume30dUsd`.
- `data/fixtures/backtest.json` — 10 rows (8 survivors + BODEN +
  ANALOS) gained labelled `topHolders` breakdowns, `volume30dUsd` and
  top-pool addresses (current-state 11 Dec 2026, disclosed per row);
  the 3 rug rows are untouched (cluster proxy, no mixed timeframes).
- `public/app.js` + `public/index.html` — caps note under the band;
  backtest table shows the floor under the band.
- `scripts/run-backtest.mjs` (new) — prints the backtest table from the
  CLI; `scripts/test-cohort-live.mjs` unchanged.
- This file (§1, §10 status, this section) and `README.md` (scoring,
  backtest, live-test status).

## 12. Pre-final relay critique — applied vs deferred (11 Dec 2026)

Source: `docs/relay-prefinal-critique.md` (100milionseek /
deepseek-v4.1-flash-free, prompted with
`docs/relay-prefinal-critique-prompt.md`; the reply was cut off at the
4000-token cap, so its §6 on scoring design is only partially answered)
plus the independent critique in
`~/workspace/superteam/prefinal-critique-report.md` (agrees on the main
points). Both were obtained under the big-project protocol: an outside
model's blunt read BEFORE the entry is finished, then apply the good
points.

### Applied

1. **Backtest labelled in-sample everywhere it is quoted** — README
   header, "What it does", Backtest section, `src/backtest.js` summary
   note, and the backtest table's own summary line now read "In-sample:
   the scoring-v2 rules were fitted on these same rows; no holdout set
   yet." 92% is an upper bound, not a forecast.
2. **"Top pool:?" removed** — the pool check now renders the pool
   address + "(DEX not reported by CoinGecko for this pool)" instead of
   a bare question mark that read as a bug.
3. **Timely-warning + per-row sources on the backtest** —
   `data/fixtures/backtest.json` rows now carry `timelyWarning`
   (LIBRA yes, HAWK no, MELANIA yes, BODEN no, ANALOS no; survivors
   n/a) and `sources` (CoinGecko coin page + Solscan token page + the
   post-mortem cited in `outcomeSource`); the UI table shows Timely?
   and Sources columns. Honest framing adopted: we detect dead tokens
   reliably; we have one timely rug call (LIBRA/MELANIA) — HAWK,
   BODEN and ANALOS are current-state detections, not timely warnings.
4. **HAWK snapshot date fixed** — 2025-12-05 → 2024-12-05 (§10 table +
   fixture; the rug was 2024-12-04).
5. **Dead code deleted** — `fetchPool` and `fetchCategories` removed
   from `src/coingecko.js` (no remaining references except the used
   `fetchPoolOhlcv`); the `/coins/categories` row removed from the
   README endpoint table.
6. **Cohort sample enlarged (cheap determinism)** — `src/cohort.js`
   SAMPLE_SIZE 30 → 60, TOP_HOLDERS_SAMPLE 10 → 20. Narrows the
   jitter, does not eliminate it.
7. **Weight justifications** — one line per weight in the README
   ("Scoring weights" table).
8. **Final video re-recorded from a fixed server** — the previous cut
   showed BONK 54/77 with 30 points unknown (a stale egress proxy
   credential in that session's server) and narrated liquidity as
   "1.3 billion". Re-recorded 11 Dec: BONK 81/100 LOW, 0 unknown;
   HAWK 51/100 HIGH, 0 unknown; narration corrected to "1.3 million".
   `docs/long-tail-agent-demo.mp4` (1:35) + `docs/demo-script.txt` +
   build script `docs/demo/build-final.py`. Screenshots re-captured
   from the same live server (`docs/demo/shots.py`).

### Deliberately NOT changed (frozen by both critiques)

- Weights, the 70%/85% concentration floors, the 1.0x/2.0x dead-volume
  thresholds, the LP/authority exclusion logic, the 502-no-fixtures
  behaviour, the INCONCLUSIVE rule, the evidence-table schema. No LLM
  wrapper bolted on: the product is a deterministic rules engine,
  framed as such ("deterministic, evidence-grounded agent") — the
  "AI Agents" track fit is a framing risk, not a reason to fake an LLM.

### Deferred (recorded, not done — needs time / an account / a decision)

- **Deploy live** (relay priority #1): needs a deploy account + the
  Analyst key in deploy env. The README still carries a live-demo TODO.
- **Holdout rows**: freeze v2 rules, add 8–12 NEW backtest rows scored
  once and reported no matter what (e.g. POPCAT/BOME/WEN survivors +
  one recent known rug); do not retune thresholds to fit them.
- **Sensitivity table**: move the concentration floor 70→75→80 and
  dead-volume 1.0→1.5→2.0, report how many of the 13 rows flip band.
- **Full determinism**: pin cohort medians to a committed JSON artifact
  refreshed hourly by a GitHub Action via a `/refresh-cohort` endpoint
  with a shared secret; raise n ≥ 200 for the liquidity median; add a
  determinism test (score the same mint 5× in CI, assert identical
  output). The live BONK wobble (77 → 79 → 81 across runs on 11 Dec)
  is documented in the README as a known limitation meanwhile.
- **Helius/Triton free RPC**: point `SOLANA_RPC_URL` at a free-tier
  dedicated RPC to fix the `getTokenLargestAccounts` 429 fallback;
  needs a free API-key signup.
- **Unindexed-token-first video script**: not adopted — the demo leads
  with BONK as specified; an unindexed token with a 429ing public RPC
  risks an INCONCLUSIVE verdict on camera.

## 13. Deploy prep — Render free tier (11 Dec 2026)

- **Host chosen: Render, free web service.** Reasons: a persistent Node
  process (the app keeps an in-memory 1-hour cohort cache and its cold
  `/api/report` path takes 30 s+ on first hit — it needs a real server,
  not a serverless function); free with no credit card; deploys straight
  from GitHub; 512 MB RAM / 0.1 CPU is enough for this app.
- **Ruled out:** Vercel Hobby — serverless functions time out at 10 s,
  below the cold report path, and the cache would not survive between
  invocations (would also need a `api/index.js` wrapper). Fly.io — new
  accounts need a payment method. Railway — only a finite trial credit,
  no permanent free tier.
- **Caveat:** the free tier sleeps after 15 min without traffic; the
  first visit after idle takes ~1 min to wake. Acceptable for a demo
  URL; the README says so.
- **Deploy blocker found and fixed:** `npm start` used
  `node --env-file=.env`, which crashes when no `.env` file exists
  (Render injects env vars instead). Fixed with the `dotenv` dependency
  + plain `node src/index.js` (see §6 note). Verified in a no-`.env`
  copy with dashboard-style env vars: health live, BONK report
  81/100 LOW, 0 unknown — identical to the cold-clone result.
- **`render.yaml`** (Blueprint) is in the repo root: plan free, build
  `npm install`, start `npm start`, `COINGECKO_API_KEY_TYPE=pro`
  prefilled, `COINGECKO_API_KEY` set to `sync: false` so the key is
  never in the repo and must be entered in the dashboard.
- **Status: NOT deployed yet.** Every host needs an account created via
  browser OAuth, which cannot be done from this VM session. Remaining
  steps (dashboard, ~5 min): sign up at render.com with GitHub
  (poetry-noe) → New → Blueprint → connect this repo → enter
  `COINGECKO_API_KEY` (the Analyst key from the CoinGecko email) →
  Deploy → paste the `*.onrender.com` URL into README.md and verify
  `/api/health` + a live BONK report on it.

## 14. Deploy re-evaluation — Render card-gated, Koyeb first (11 Dec 2026)

- **Render is card-gated, despite the free plan.** The Blueprint flow
  ("Deploy to Render" button / New → Blueprint) opens a "Payment
  Information Required" dialog before the env-var form appears: "Add
  credit card to verify your identity" (temporary $1 authorisation,
  cancelled after verification). Closing the dialog returns to the
  Blueprints list — there is no way through without a card. The Render
  account itself exists (signed up via GitHub poetry-noe, email
  prettyheaven47 verified) but is unused. `render.yaml` stays in the
  repo; the README now says Render is not recommended.
- **Vercel Hobby timeout objection is outdated.** §13 ruled Vercel out
  on a 10 s serverless timeout. With Fluid compute (on by default for
  new projects since Apr 2025), Hobby functions default to **300 s**
  (max 300 s) — verified against Vercel's docs, Dec 2026. The cold
  `/api/report` path measured **~41 s** on the refactored code (BONK
  81/100 LOW, 0 unknown) — far over the old 10 s limit, comfortably
  inside 300 s. Caveat that remains: the in-memory 1 h cohort cache
  does not survive across serverless invocations, so every cold
  invocation re-fetches the cohort (that is most of the ~41 s).
- **Vercel adaptation prepared (not yet deployed):** `src/index.js`
  now exports the Express `app` and only listens when run directly
  (`npm start` unchanged); `api/index.js` re-exports it with the same
  fail-fast key check; `vercel.json` rewrites `/api/*` and all other
  paths to it and sets `maxDuration: 300`. Verified locally: wrapper
  serves `/api/health` (live) and `/` (200) on a test port; `npm start`
  still works (BONK 81/100 LOW, 0 unknown, cold). Deploying still
  needs the Vercel connector connected (currently not connected;
  connect URL is https://agent.meta.ai/connectors/connect/vercel —
  a user step) plus the two env vars in the Vercel dashboard.
- **Koyeb is the primary target now.** Free tier, no credit card
  (confirmed in Koyeb's docs and several deploy guides): 1 web
  service, 512 MB RAM, 0.1 vCPU, deploys straight from GitHub,
  persistent Node process (cohort cache survives between requests).
  Caveats: free tier may sleep after inactivity (wake ~3–5 s);
  1 service only on free. No Koyeb CLI/token exists on this VM and
  account creation needs GitHub OAuth in a browser — the remaining
  steps cannot run from here.
- **Hugging Face Spaces (Docker SDK) is the fallback.** Also no card:
  create a Space, push this repo's files, set `COINGECKO_API_KEY` +
  `COINGECKO_API_KEY_TYPE=pro` as Space secrets. The `Dockerfile`
  listens on `$PORT` (HF uses 7860). The Space repo needs a README
  frontmatter: `sdk: docker`, `app_port: 7860`. Needs an HF account
  (browser signup) — none exists here.
- **Prepared in this pass:** `Dockerfile` + `.dockerignore` (no
  `.env`, no `node_modules`, no `docs/` video in the image),
  `api/index.js` + `vercel.json`, README deploy section rewritten
  (Koyeb first, Vercel second, HF third, Render marked card-gated),
  this section.
- **Remaining browser steps — Koyeb (~5 min):** 1. https://app.koyeb.com
  → Sign up with GitHub (poetry-noe). 2. Create App → GitHub →
  authorise → select `poetry-noe/long-tail-agent`, branch `main`.
  3. Builder: Dockerfile (or Buildpack), Instance: Free, Port: 3000
  (or auto-detected 7860 — the app reads `$PORT`). 4. Env vars:
  `COINGECKO_API_KEY` = the Analyst key from Brian's CoinGecko email,
  `COINGECKO_API_KEY_TYPE=pro`. 5. Deploy → wait for build → copy the
  `*.koyeb.app` URL → verify `/api/health` (mode live) and a BONK
  report on it → paste the URL into README.md.

## 15. Deploy DONE — Vercel live (11 Dec 2026, ~16:20 WIB)

- **Live URL:** https://long-tail-agent-poetry05.vercel.app
  (deployment dpl_HJ1urMcdDDzKT3Ss8ro53YLdKitA, production, team poetry05,
  project prj_2REFr4sgJdfIcHzS9H5QRALFUA45).
- **How it deployed (no card, no dashboard login):** Vercel connector
  (`/opt/hatch/bin/vercel`) — project created + both env vars set via
  connector; deployment created with `create_deployment` uploading the
  15 runtime files inline. GitHub linking was impossible: the Vercel
  account has no GitHub Login Connection, and dashboard login failed in
  the cloud browser with "Bad credentials"/account_not_found for both
  Google prettyheaven47 and GitHub poetry-noe (the connector's Vercel
  account identity is a different one — creator username
  poetrywatee05-2035). Koyeb/HF were therefore not needed.
- **Three deploy bugs, all fixed in this pass:**
  1. `create_deployment` file objects need `"encoding": "base64"` —
     without it Vercel stored the base64 text literally, so every deploy
     failed at build-container-init with `invalid_vercel_json` even
     though the local vercel.json was valid. (maxDuration 300→60 was a
     wrong guess first; the real fix was the encoding field.)
  2. `ERR_REQUIRE_ESM` at runtime: rpc-websockets pulls uuid@14
     (ESM-only), which Vercel's Node runtime cannot require() from CJS.
     Fixed with `"overrides": {"uuid": "^9.0.1"}` in package.json —
     required deleting package-lock.json + node_modules and reinstalling
     from scratch before the override took effect. Local verify after
     the fix: health live/pro, backtest 92% (12/13), BONK 81/81 LOW.
  3. Deployment Protection (SSO) was ON by default — the live URL
     returned "Protected by Vercel Authentication". Switched off via
     `update_project` (`ssoProtection: null`); verified the URL is
     publicly reachable without a login.
- **Backtest fixture remote fallback (commit bd3e8c4):** `src/mock.js`
  loads `data/fixtures/backtest.json` from the public GitHub raw URL
  when the local file is absent, so the slim deploy bundle (15 files,
  ~104 KB payload — under the connector arg-size limit) can omit the
  46 KB fixture. Verified: 92% (12/13) both from the local file and
  from the remote fallback. Local file still wins when present.
- **Live verification (outside, 11 Dec ~16:20 WIB):** `/api/health` →
  mode live, hasCoingeckoKey true, type pro; `/` → 200; `/api/backtest`
  → 92% (12/13); `/api/report` BONK → 81/100, LOW, 0 unknown,
  redFlags []. Cold report ~40 s (cohort re-fetch per cold invocation;
  maxDuration is 60 on Hobby — fits, but with little headroom).
- **Remaining before submission:** the actual Superteam Earn submission
  (1 of 3 December credits; needs Noe's final go-ahead). Deadline
  15 Dec 23:59 UTC. Redeploy after any repo change with the same
  payload script (files list in §15); env vars persist on the project.
