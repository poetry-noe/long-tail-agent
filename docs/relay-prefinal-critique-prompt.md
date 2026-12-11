# Pre-final critique prompt — prepared for the 100milionseek relay

Status: **NOT SENT.** The relay chat call was blocked in the proactivity
subagent session (see note at the bottom). Run this prompt from the main
agent session with:

```bash
python3 ~/workspace/custom-connectors/custom.100milionseek/bin/seek100m.py chat deepseek-v4.1-flash-free "$(cat docs/relay-prefinal-critique-prompt.md)" --max-tokens 4000
```

(or paste the prompt text below into the helper call). Save the relay's raw
reply to `docs/relay-prefinal-critique.md`.

---

You are a blunt, adversarial hackathon judge and senior security-minded engineer. Critique the project below PRE-FINAL. Do not praise what is not earned. Find the weaknesses that would make it lose, and say plainly what to fix in the remaining ~4 days before the deadline (15 Dec 23:59 UTC) and what NOT to touch.

PROJECT: "Long Tail Agent" — Solana token due-diligence web app for the CoinGecko x Solana Long Tail Hackathon, AI Agents track (Superteam Earn). Solo entry. Node/Express, no DB, no auth. User pastes a Solana mint address; the app fetches CoinGecko on-chain data (price, mcap, FDV, liquidity, 24h volume, pool buys/sells, top_holders, OHLCV) AND Solana on-chain data (mint/freeze authority, Token-2022 extensions, metadata update authority, holder concentration) in parallel, and returns a trust score 0-100, risk band (LOW/MEDIUM/HIGH/EXTREME/INCONCLUSIVE), red flags, and an evidence table where every check cites its source endpoint, raw value and fetch time. Shareable link (?mint=...), no login. Mock mode serves clearly-labelled fixtures; live mode never substitutes fixtures on failure (returns 502). Unindexed tokens (no CoinGecko page — the normal Long Tail case) fall back to on-chain pool data and say so explicitly.

SCORING (weights total 100): liquidity vs live cohort median 20, 24h turnover 10, dead-volume check (30d top-pool volume vs liquidity) 5, top-10 holder concentration 20, mint+freeze authorities 15, Token-2022 extensions 10, metadata update authority 5, FDV/mcap divergence 10, pool buy/sell balance 5. Two scores shown: raw (missing data = 0) and renormalised (rescaled over checks with data). If >=50% of points are unknown, band is INCONCLUSIVE instead of a risk label. Liquidity is peer-relative: scored by log-ratio to the LIVE cohort median of the top 2,500 Solana-ecosystem tokens by mcap (median liquidity ~$24k-39k, median 24h volume ~$704, median top-10 ~0.53-0.67; refreshed hourly, 1h cache; per-field fallback to hardcoded values, flagged in the report; if the liquidity median is a fallback, that check goes "unknown"). Band floors (hard caps): adjusted top-10 concentration >=70% caps band at HIGH, >=85% at EXTREME; dead volume caps at HIGH. INCONCLUSIVE always wins over floors. Holders check excludes exactly two row types: label "LP" (pool reserves) and addresses holding a protocol authority (mint/freeze/metadata update) — definitionally team wallets. Opaque labels ("Wallet 3") and unlabelled whales still count. Raw and adjusted sums are both shown.

BACKTEST: 13 verified historical snapshots (8 survivors, 5 rugged/dead) scored with the SAME scoring code and compared to actual outcomes. Accuracy 92% (12/13) after scoring v2 (was 62% v1, 0/5 rugs warned). Rugs/dead 5/5 warned (LIBRA 37->HIGH, HAWK 37->EXTREME, MELANIA 30->HIGH via concentration floor; BODEN 68->HIGH, ANALOS 77->HIGH via dead-volume floor). Survivors 7/8. The ONE miss is shown, not hidden: RAY (73, capped HIGH on 82.1% adjusted top-10) — its #1 holder (50.93%) is an unlabelled plain wallet no available source identifies as a team treasury; other tools flag RAY's concentration too, so the model flags it rather than hardcoding a per-token exception. Backtest rows are honest about mixed timeframes: rug rows use Bubblemaps cluster share as top-10 proxy and have no pool data (check "unknown"); BODEN/ANALOS are current-state (11 Dec 2026) snapshots testing dead-token recognition, NOT timely warning; survivor snapshots are 2026-11-01 with some current-state fields disclosed per row. Cohort medians in backtest are live values.

LIVE RESULTS: BONK scored 77/100 MEDIUM on first live run, then 79/100 MEDIUM after scoring v2, then 81/100 in a fresh clone test — the score wobbles 77-81 between runs because the sample-based cohort medians (liquidity n~28, top-10 n=10) jitter between cold processes; within a running server the 1h cache keeps medians fixed. CatFu (mcap ~$22k) scored 53 then 71 after the LP exclusion. On-chain holders fallback (getTokenLargestAccounts) persistently 429s on the public Solana RPC, so CoinGecko top_holders is the primary source for that check.

SUBMISSION STATUS: public GitHub repo exists. STILL TODO before deadline: deploy live (Render/Railway/Fly.io), record demo video <=3 min, take 2-4 screenshots, cold-clone test of README steps. Judging criteria (known): usefulness, CoinGecko as core data (not decorative), end-to-end execution from README, Solana integration, 3-minute demo.

QUESTIONS — answer each directly and bluntly:
1. What is the single biggest weakness that could make this lose? Rank the top 3 weaknesses.
2. Is a 13-token backtest convincing to a judge, or does it look thin/overfitted? The v2 rules (band floors, LP/authority exclusions, dead-volume thresholds at 1.0x/2.0x) were calibrated ON these same 13 rows — is that overfitting, and how should the entry defend or fix it in the time left?
3. Is the BONK score wobbling 77->81 across runs a real problem for the demo/judging, and what is the cheapest fix?
4. What is the most valuable thing to fix/build in the remaining ~4 days, in priority order? What should NOT be changed (things that risk breaking a working entry)?
5. Any red flags a judge would spot in the README/demo that we have not noticed (e.g. mixed-timeframe backtest rows, the RAY miss, the 429 fallback, the pool check showing "Top pool: ?" because included pools carry no dex name)?
6. Anything about the scoring design itself that is indefensible (weights, thresholds, the renormalisation rescuing rugs with missing data, the INCONCLUSIVE rule)?

Be specific, cite the numbers above, and keep it under ~1200 words.

---

## Blocker note (11 Dec 2026, ~14:50 WIB)

The prompt was prepared and the relay was verified reachable (`models`
returned HTTP 200, 2 models), but the chat call itself was denied in this
proactivity subagent session:

- Attempt 1 & 2: `RemoteDisconnected` on `POST /v1/chat/completions`.
- Attempt 3 (short "OK" probe): HTTP 403
  `{"detail":"proactivity_read_only_preparation","error":"policy_denied",
  "policy":"hitl_domain_allow_100milionseek_top_44559958",
  "rule":"POST /v1/chat/completions"}`.

The session is read-only for egress POSTs. The call must be made from the
main agent session (user chat), where the same helper previously worked
(verified 19 Nov 2026). No relay reply was obtained; no project files were
modified.
