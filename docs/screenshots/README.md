# Screenshots

Live-mode screenshots, captured 2026-12-11 from the running server at
`http://localhost:3000` (health: `mode: live`, CoinGecko Pro key).
No MOCK badge appears in any shot — the badge is only shown in mock mode.

Re-captured 11 Dec 2026 (capture script `docs/demo/shots.py`) after the
server's Solana RPC access was fixed: the previous shots were taken while
the server carried a stale egress proxy credential, so the three on-chain
checks (mint & freeze authority, Token-2022 extensions, metadata update
authority) returned `unknown` and the reports read "30/100 points are
unknown" (BONK 54/77 MEDIUM, HAWK 23/33 HIGH). The new shots show
0 unknown — the same numbers as the final demo video.

1. `01-report-bonk-live.png` (1280×937) — Live BONK verdict: 81/100 raw,
   81/100 renormalised, LOW RISK, no red flags; evidence table with live
   CoinGecko sources + timestamps.
2. `02-backtest.png` (1280×937) — Backtest table, 13 verified rows,
   accuracy 12/13 (92%); RAY is the single miss. Columns Timely? and
   Sources added 11 Dec.
3. `03-report-hawk-live.png` (1280×937) — Live HAWK (rugged) verdict for
   contrast: 51/100 raw, 51/100 renormalised, HIGH RISK, 3 red flags
   (volume/liquidity, dead 30d volume, top-10 concentration), band floor
   HIGH applied.

Notes:
- The evidence table's Source column is slightly clipped at the right
  edge (the table is wider than the 960 px container) — check/status/value
  are fully legible; full source URLs are in the `/api/report` JSON.
- Shots are viewport-height (the browser window), not full-page: the
  evidence table continues below the fold. The demo video scrolls through
  the full table.
- `top-crop.png` in this folder was not created by this screenshot run;
  it is unrelated to the shots above.

Then reference them from README.md. Capture in live mode if possible; if a
shot is from mock mode, say so in its caption — never present mock shots as live.
