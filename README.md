# Long Tail Agent — Solana Token Due Diligence

> Paste a Solana token mint address. Get a risk verdict backed by evidence:
> a trust score, red flags, and every check traced to the CoinGecko endpoint
> and on-chain account it came from — plus a backtest showing whether the
> score would have warned in time.

Built for the **CoinGecko × Solana Long Tail Hackathon** (AI Agents track) on
Superteam Earn. Solo entry. AI-assisted building is explicitly allowed by the
hackathon rules; the entry owner is a human (Noe poetry).

- **Live demo:** not deployed yet. Deploy options (all free, no card):
  - **Koyeb (recommended — persistent server):** sign up at
    https://app.koyeb.com with GitHub, Create App → GitHub → select
    `poetry-noe/long-tail-agent`, Builder Dockerfile (uses the `Dockerfile`
    in the repo root), Instance Free, Port 3000, env vars
    `COINGECKO_API_KEY` (the Analyst key from the hackathon form) and
    `COINGECKO_API_KEY_TYPE=pro`. URL will be `*.koyeb.app`. Free tier may
    sleep after inactivity (wake ~3–5 s).
  - **Vercel (serverless, needs the Vercel connector):** `api/index.js` +
    `vercel.json` are ready; set the same two env vars in the dashboard.
    Hobby functions now run up to 300 s (Fluid compute), so the ~40 s cold
    report path fits — the old "10 s timeout" objection is outdated.
  - **Hugging Face Spaces (Docker SDK, fallback):** create a Space, push
    this repo's files, set the same env vars as Space secrets; the
    `Dockerfile` listens on `$PORT` (HF uses 7860).
  - **Render (NOT recommended):** the `render.yaml` Blueprint is kept in
    the repo, but Render now demands a credit/debit card for identity
    verification before a Blueprint can even start (temporary $1 auth),
    so it is card-gated despite the free plan.
  After deploy, paste the live URL here and verify `/api/health` (mode
  live) + a BONK report. See `docs/STRATEGY.md` §13–§14.
- **Demo video (max 3 min):** [docs/long-tail-agent-demo.mp4](docs/long-tail-agent-demo.mp4)
  — 1:35, English narration + live screen recording. BONK **81/100, LOW
  risk, 0 points unknown**; HAWK (rugged) **51/100, HIGH risk, 3 red
  flags**; backtest 12/13 (92%). Recorded 11 Dec 2026 from the live
  server; build script `docs/demo/build-final.py`, narration
  `docs/demo-script.txt`.
- **Superteam Earn profile:** https://superteam.fun/earn/t/poetrynoe
- **Live-test status (11 Dec 2026):** egress unblocked and the Analyst
  key verified live (`/ping` → HTTP 200). Full live report on BONK:
  **81/100, band LOW, 0 points unknown** (see `docs/STRATEGY.md` §8
  and §11 — 77/100 before the scoring-v2 fixes; 79/100 right after v2).
  **Live scores wobble a few points between runs** (BONK measured
  77 → 79 → 81 across runs on 11 Dec): the peer medians come from a live
  sample, so a borderline token can flip bands — the report always shows
  the medians and sample size behind the score, and the demo video shows
  the run it narrates.
  Two client bugs found by the probe are fixed: the holders endpoint is
  `/top_holders` (not `/holders`, which 404s for every token) and the
  token fetch now uses `?include=top_pools` so the pool check has data.
  Solana on-chain checks verified live; `getTokenLargestAccounts` still
  429s on the public RPC, so the on-chain holders fallback stays
  unreliable here (CoinGecko `top_holders` covers the check instead).

## What it does

1. You paste a Solana mint address.
2. The agent fetches CoinGecko on-chain data (price, market cap, FDV,
   liquidity, 24h volume, pool buys/sells, top holders) **and** Solana
   on-chain data (mint/freeze authority, Token-2022 extensions, metadata
   update authority, holder concentration) — in parallel.
3. It returns a **trust score (0–100)**, a risk band (LOW / MEDIUM / HIGH /
   EXTREME), red flags, and an evidence table where each check cites its
   source endpoint, raw value and fetch time. Two scores are shown: the
   **raw** score (missing data counts as 0) and the **renormalised** score
   (rescaled over the checks that actually had data). When at least half
   the points are missing, the band is **INCONCLUSIVE** — "data incomplete,
   no verdict" — instead of a risk label that missing data would fake.
   Weights are never silently re-weighted; the missing points stay visible.
   Liquidity is judged against **live cohort medians** (top 2,500 Solana
   tokens by market cap, refreshed hourly — see "How CoinGecko API is used"),
   and the report shows the medians and whether each one is live or a
   fallback.
4. A **backtest page** scores historical snapshots of 13 verified tokens
   (8 survivors, 5 rugged/dead) with the same logic and compares the score
   against the actual outcome (survived / rugged / dead) — the falsifiable
   track record. Measured accuracy **92% (12/13)** after the scoring-v2
   fixes (was 62% under v1); the one miss (RAY, flagged HIGH on
   concentration) is shown, not hidden — see "Backtest" below. **In-sample
   caveat:** the v2 rules were fitted on these same 13 rows; there is no
   holdout set yet, so 92% is an upper bound, not a forecast — the table
   says so in its own summary line.
5. Every report has a **shareable link** (`?mint=...`), no login.

Unindexed tokens — the normal Long Tail case, most mints have no CoinGecko
coin page — do **not** crash the app: the verdict falls back to on-chain pool
data and says so explicitly.

## Screenshots

Live-mode screenshots, captured 11 Dec 2026 from the running server
(`http://localhost:3000`, mode live, CoinGecko Pro key). No MOCK badge in
any shot.

1. BONK live verdict — 81/100, LOW risk, no red flags; evidence table
   with live CoinGecko sources + timestamps.

   ![BONK live report](docs/screenshots/01-report-bonk-live.png)

2. Backtest table — 13 verified rows, accuracy 12/13 (92%); RAY is the
   single miss, shown not hidden. Columns added 11 Dec: Timely? (was the
   warning timely, not just eventually right) and Sources (per-row links).

   ![Backtest table](docs/screenshots/02-backtest.png)

3. HAWK (rugged) live verdict for contrast — 51/100, HIGH risk, 3 red
   flags, dead-volume band floor applied.

   ![HAWK live report](docs/screenshots/03-report-hawk-live.png)

Capture script: `docs/demo/shots.py` (re-captures all three from the live
server). The previous shots (BONK 54/77, HAWK 23/33, 30 points unknown)
were taken while the server's Solana RPC was unreachable and were replaced
11 Dec — see `docs/screenshots/README.md`.

## Setup

Prerequisites: **Node.js 20.6+** (tested on Node 24) and npm. No build step,
no database, no auth. (Node 20.6 is the minimum per `engines` in package.json.)

```bash
git clone https://github.com/poetry-noe/long-tail-agent.git
cd long-tail-agent
npm install
cp .env.example .env
# edit .env and set COINGECKO_API_KEY (free Analyst key from the hackathon form)
# IMPORTANT: the hackathon form issues a key for pro-api.coingecko.com, so
# leave COINGECKO_API_KEY_TYPE=pro (the .env.example default). Only switch
# it to `demo` if you are using a free Demo key from the CoinGecko dashboard.
npm start
# open http://localhost:3000
```

Without a key the server refuses to start (fail-fast) — it will never serve
fixture data as if it were live. To run with no key at all, use mock mode
below.

### Mock mode (no key needed)

```bash
npm run mock
# open http://localhost:3000
```

Mock mode serves clearly-labelled **fixture data** so the app runs and demos
without a key. The UI shows a `MOCK DATA` badge and API responses carry
`"mode": "mock"`. In live mode a failed upstream fetch returns an error —
fixture data is **never** substituted silently.

### Environment variables

See `.env.example` (also the source of truth):

| Variable | Required | Description |
|---|---|---|
| `COINGECKO_API_KEY` | live mode | Free Analyst key from the CoinGecko × Superteam form (or a Pro key). Empty = mock mode only. |
| `COINGECKO_API_KEY_TYPE` | no | `pro` (default — the hackathon Analyst key) or `demo` (dashboard Demo key only). Picks the base URL + header automatically. |
| `COINGECKO_API_BASE` | no | Override the API base URL. |
| `SOLANA_RPC_URL` | no | Solana JSON-RPC endpoint (default: mainnet-beta public RPC). |
| `PORT` | no | Default `3000`. |
| `MOCK_MODE` | no | `true` = serve labelled fixtures, no live calls. |

## API

| Endpoint | Description |
|---|---|
| `GET /` | Web UI. |
| `GET /api/report?mint=<address>` | JSON verdict: `{ mode, mint, token, cohort, result }`. `result` holds `score` (raw), `renormalizedScore`, `availableMax`, `unknownPoints`, `inconclusive`, `band` (LOW / MEDIUM / HIGH / EXTREME / INCONCLUSIVE), `checks[]` (each with `source` + `fetchedAt`), `redFlags`, `unknowns`. `cohort` holds the live medians behind the peer-relative checks, each with its source (`live` / `fallback` / `fixture`) — see §9. |
| `GET /api/backtest` | JSON backtest table + accuracy on verified rows. |
| `GET /api/health` | `{ mode, hasCoingeckoKey, coingeckoKeyType }` — never leaks the key. |

## How CoinGecko API is used

CoinGecko is the **core data source** — every scored component traces to one
of these endpoints. Decorative price display alone would not count; the score
is computed from these numbers.

| Endpoint | Used for |
|---|---|
| `GET /onchain/networks/solana/tokens/{address}` | Price, market cap, FDV, total liquidity, 24h volume, pool list (liquidity depth, turnover, FDV/mcap divergence, pool health). |
| `GET /onchain/networks/solana/tokens/{address}/top_holders` | Top-10 holder concentration (Analyst plan and above; path is `top_holders`, not `/holders`). |
| `GET /onchain/networks/solana/pools/{address}` | Pool detail: reserve, 24h buy/sell counts, price change. |
| `GET /onchain/networks/solana/pools/{address}/ohlcv/{timeframe}` | Realised volatility / drawdown from pool candles. |
| `GET /coins/{id}/contract/{address}` | Canonicalise mint → CoinGecko coin; flags impostor tokens sharing a symbol. |
| `GET /coins/markets?category=solana-ecosystem` | Live cohort medians: median 24h volume across the top 2,500 Solana-ecosystem tokens (all pages, 250/page). |
| `GET /onchain/networks/solana/tokens/multi/{addresses}` | Live cohort medians: median liquidity over a 30-mint spread sample of the cohort, in one call. |
| `GET /coins/list?include_platform=true` | Mint addresses for the cohort sample (id → Solana mint), cached 24h. |

Scoring is **peer-relative**: liquidity is scored by log-ratio to the live
cohort median (top 2,500 Solana-ecosystem tokens), not by arbitrary cut-offs.
Implementation: `src/score.js` (peer score), `src/cohort.js` (live medians:
1h cache; per-field fallback to the old hardcoded values, flagged in the
report — and when the liquidity median is a fallback, the liquidity check is
marked "unknown" rather than scored against a stale number). Client:
`src/coingecko.js` (parallel fetch via `Promise.allSettled`, 60s in-memory
cache, 404 = unindexed token, 401/403 = "unavailable on this key tier").

Scoring v2 (11 Dec 2026, `docs/STRATEGY.md` §11) adds **band floors** on
top of the points: adjusted top-10 concentration ≥ 0.70 caps the band at
HIGH (≥ 0.85 → EXTREME), and a dead token (30-day top-pool volume below
liquidity AND 24h turnover under 5%) caps at HIGH — INCONCLUSIVE still
wins over any floor. The holders check uses the labelled `top_holders`
breakdown and excludes exactly two kinds of rows: label `"LP"` (pool
reserves) and addresses holding a protocol authority (mint / freeze /
metadata update — definitionally team/operator wallets); opaque labels
(`"Wallet 3"`) and unlabelled whales still count. Turnover was split
15 → 10 points plus a new 5-point dead-volume check, so the total stays
100.

### Scoring weights — why each check is worth what it is

| Check | Weight | Why (one line) |
|---|---|---|
| Liquidity depth vs peers | 20 | The best proxy for "can I exit": no depth traps every buyer. |
| 24h volume / liquidity (turnover) | 10 | Shows whether the pool is actually traded or just parked. |
| 30-day trading activity (dead volume) | 5 | Catches pools that went quiet after launch — the dead-token tell. |
| Top-10 holder concentration | 20 | The direct dump-risk number: insiders holding most of the supply is how rugs cash out. |
| Mint & freeze authority renounced | 15 | Live mint authority = supply can be inflated; live freeze authority = balances can be frozen. |
| Token-2022 risky extensions | 10 | Transfer-fee / permanent-delegate extensions let an issuer tax, seize or gate transfers. |
| Metadata update authority | 5 | A live update authority lets the team swap name/symbol/image after launch (impostor swap). |
| FDV vs market cap | 10 | FDV far above market cap means locked supply waiting to dilute holders. |
| Pool health (buys/sells, pool data) | 5 | Confirms the market is two-sided, not a one-way exit. |

Weights were set once from first principles (exit risk > cosmetic checks)
and have **not** been tuned to fit the backtest — see `docs/STRATEGY.md`
§12 for the pre-final critique that explicitly froze them.

> Key-tier check (11 Dec 2026 — VERIFIED, see `docs/STRATEGY.md` §8):
> egress unblocked after approval; `/ping` returns HTTP 200, so the
> Analyst key is authenticated. Every core endpoint returns HTTP 200 on
> this key, including `top_holders` (Analyst+). Two path bugs were found
> and fixed by the probe: the holders endpoint is `/top_holders`, not
> `/holders` (404s for every token), and the token fetch needs
> `?include=top_pools` for the pool check to have data. Live BONK report
> after the fixes: 81/100, band LOW, 0 points unknown (77/100 at first
> probe, 79/100 right after scoring v2 — the ±3pt run-to-run wobble is
> the live cohort sample, see the header note). If an endpoint is ever
> gated, the affected check stays "unknown" — and the score handles it
> honestly: raw + renormalised scores side by side, band INCONCLUSIVE
> when >= 50% of points are unknown (implemented 11 Dec,
> see STRATEGY.md §7).

## How Solana is used

Solana is not just the input box. The agent reads the chain directly via
JSON-RPC (`src/solana.js`, `@solana/web3.js` + `@solana/spl-token`):

| Check | Why it matters |
|---|---|
| Mint authority + freeze authority renounced | Live mint authority = supply can be inflated; live freeze authority = balances can be frozen. |
| Token-2022 extensions (transfer fee, permanent delegate, transfer hook, non-transferable) | A genuine rug vector most entries miss; lets an issuer tax, seize or gate transfers. |
| Metadata update authority (Metaplex metadata PDA, parsed by hand) | Live authority means name/symbol/image can be changed after launch (impostor swap). |
| Top-10 holder concentration via `getTokenLargestAccounts`, excluding known pool-vault token accounts — and via CoinGecko `top_holders`, excluding `"LP"`-labelled rows and protocol-authority wallets | Single-wallet dump risk, adjusted so pool reserves don't inflate the number. |
| Pool fallback for unindexed tokens | When CoinGecko has no page for a mint, on-chain pool data still yields a verdict. |

TODO: LP-burn % and holder-count growth (thin data on public RPC; use the
CoinGecko holders endpoint when the key tier permits it).

## Backtest

`GET /api/backtest` scores 13 verified historical snapshots (8 survivors,
5 rugged/dead) with the same `scoreToken()` logic and compares each score's
warning against the actual outcome. Accuracy counts **verified rows only**.

**Measured 11 Dec 2026 (scoring v2): accuracy 92% (12/13) — in-sample.**
The v2 rules were fitted on these same 13 rows, so there is no holdout
set yet and 92% is an upper bound, not a forecast. The honest next step
(frozen rules + 8–12 new rows scored once, reported no matter what) is
recorded in `docs/STRATEGY.md` §12. Survivors
7/8 correct (BONK 82 LOW, JUP 78 MEDIUM, WIF 84 LOW, ORCA 69 MEDIUM,
PYTH 82 LOW, KMNO 73 MEDIUM, DRIFT 73 MEDIUM); rugs/dead 5/5 warned —
LIBRA 37→HIGH and MELANIA 30→HIGH (concentration floor ≥ 0.70), HAWK
37→EXTREME (≥ 0.85), BODEN 68→HIGH and ANALOS 77→HIGH (dead-volume
floor). The one miss is **RAY** (73, capped HIGH on 82.1% adjusted
top-10): its largest holder (50.9%) is an unlabelled plain wallet no
available source identifies as a team treasury, so the model flags it —
the same concentration other tools flag for RAY. Fixing RAY without
evidence would mean hardcoding a per-token exception, i.e. fitting the
backtest; the miss stays visible in the table. Under v1 the accuracy was
62% (8/13) with 0/5 rugs warned — see `docs/STRATEGY.md` §10 for the
v1 numbers and §11 for the v2 rules, calibration and trade-offs.

All rows are `verified:true` with real data: mints resolved via CoinGecko
contract lookup, mcap/volume from CoinGecko history, FDV = price × supply
from Solana RPC, authorities/metadata from Solana RPC, rug concentration
from Bubblemaps post-mortems. JENNER was dropped — its mint is not
resolvable from a trusted source. See `data/fixtures/backtest.json`.

### Running the backtest

No key needed — it runs on the verified fixture snapshots:

```bash
node scripts/run-backtest.mjs
# SYM | OUTCOME | RAW | RENORM | BAND | CAPS | CORRECT
# ... one line per token, then SUMMARY: 12/13 = 92%
```

Or with the server running: `GET /api/backtest` returns the same table as
JSON (plus the accuracy summary).

## Project structure

```text
long-tail-agent/
├── src/
│   ├── index.js      Express server + routes (/api/report, /api/backtest, /api/health)
│   ├── config.js     Env config + fail-fast when neither key nor mock mode is set
│   ├── coingecko.js  CoinGecko client (onchain token/pools/holders/OHLCV/contract)
│   ├── cohort.js     Live cohort medians (top 2,500 Solana-ecosystem tokens, 1h cache, per-field fallback)
│   ├── solana.js     On-chain checks (authorities, Token-2022, metadata, holders)
│   ├── score.js      Evidence-linked, peer-relative scoring (raw + renormalised 0-100, risk band / INCONCLUSIVE)
│   ├── backtest.js   Backtest runner (same scoring logic on historical snapshots)
│   └── mock.js       Labelled fixture loader (mock mode only)
├── api/index.js      Vercel serverless entry (re-exports the Express app)
├── vercel.json       Vercel rewrites + 300 s maxDuration for api/index.js
├── Dockerfile        Container image (Koyeb / HF Spaces); key via host env vars
├── render.yaml       Render Blueprint (kept, but Render is card-gated — see above)
├── public/           Single-page UI (report, evidence table, backtest, share links)
├── data/fixtures/    tokens.json (mock token) + backtest.json (13 verified snapshots)
├── docs/             STRATEGY.md (relay critique) + screenshots/
├── .env.example
└── package.json
```

## Attribution

Market and on-chain token data by [CoinGecko](https://www.coingecko.com/).
This project uses the CoinGecko API under the CoinGecko × Solana Long Tail
Hackathon (Analyst access). CoinGecko is not affiliated with this entry.

## License

MIT — see `LICENSE`.
