# Screenshots

Live-mode screenshots, captured 2026-12-11 from the running server at
`http://localhost:3000` (health: `mode: live`, CoinGecko Pro key).
No MOCK badge appears in any shot — the badge is only shown in mock mode
(a CSS bug that forced it visible in live mode too was fixed in
`public/style.css` with a `[hidden] { display: none !important; }` rule).

**Known limitation (honest, do not hide):** on 2026-12-11 the three
Solana-RPC on-chain checks (mint & freeze authority, Token-2022
extensions, metadata update authority) return `unknown` in live mode —
the VM egress policy denies `POST https://api.mainnet-beta.solana.com`
(`policy_denied`), so the server itself cannot reach the public Solana
RPC. The reports therefore show "30/100 points are unknown" and the band
is computed from the renormalised score over the checks that had data.
CoinGecko live data (liquidity, volume, holders, cohort medians) is fully
populated. A 0-unknown live shot requires an allow-listed Solana RPC.
The old `full-bonk.png` was deleted: it was a mock-mode shot, not live.

1. `01-report-bonk-live.png` (1280×2400, 388 KB) — Live BONK verdict:
   54/100 raw, 77/100 renormalised, MEDIUM RISK, no red flags; evidence
   table with live CoinGecko sources + timestamps. (3 on-chain rows read
   "unknown — TypeError: fetch failed", see limitation above.)
2. `02-backtest.png` (1280×1250, 165 KB) — Backtest table, 13 verified
   rows, accuracy 12/13 (92%); RAY is the single miss.
3. `03-report-hawk-live.png` (1280×2400, 398 KB) — Live HAWK (rugged)
   verdict for contrast: 23/100 raw, 33/100 renormalised, HIGH RISK,
   3 red flags (volume/liquidity, dead 30d volume, top-10 concentration),
   band floor HIGH applied. Same 3 on-chain rows unknown as in #1.

Notes:
- The evidence table's Source column is slightly clipped at the right
  edge (the table is wider than the 960 px container) — check/status/value
  are fully legible; full source URLs are in the `/api/report` JSON.
- `top-crop.png` in this folder was not created by this screenshot run;
  it is unrelated to the shots above.

Then reference them from README.md. Capture in live mode if possible; if a
shot is from mock mode, say so in its caption — never present mock shots as live.
