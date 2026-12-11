# Pre-final critique — relay (100milionseek / deepseek-v4.1-flash-free)

Received 11 Dec 2026 via a long-timeout streaming call (the standard helper's
60s timeout was too short for the reply; `models` returned HTTP 200). Prompt:
`docs/relay-prefinal-critique-prompt.md` (cleaned of its preparation header).
The reply below is verbatim relay output, saved raw. Note: it ends mid-sentence
("Weights with no justification. One line each") — the 4000 max_tokens cap cut
it off; the truncated tail was question 6 (scoring design), partially answered
in §1–§5. No API key, wallet, or personal data was sent to the relay.

---

## 1. Top 3 weaknesses, ranked

**#1 — There is no deployed URL and no final video.** The judging criteria include "end-to-end execution from README" and a 3-min demo. Right now you have a repo and a 59s cut with 30 unknown points. If Render/Railway deploy eats two days (it will: CoinGecko demo-key rate limits, Node version, cold starts), you show up with a link that 502s and a video that shows a different score than the live app. That loses on execution alone, regardless of model quality.

**#2 — The peer-relative core rests on n≈28 and n=10.** Your headline check (`liquidity vs live cohort median`, 20 points) is computed from a 28-token sample. A median from n=28 has a standard error big enough to move a 0–100 score by several points, which is exactly why BONK reads 77, 79, and 81 on the same code. You are selling "relative to a live cohort of 2,500 tokens" and delivering "relative to whatever 28 tokens the first cold request happened to fetch." A judge who reads the code will catch this in five minutes because you disclosed it in the entry text.

**#3 — The 92% is in-sample and 4 rows wide.** 12/13 vs 11/13 vs 10/13 = 92%/85%/77%. One row flip moves your headline by 8 points. And your v1 score of 62% is *literally the majority-class baseline* (8/13 survivors = 62%) — your "before" number was a constant "everything is fine" classifier, so the improvement story is "we went from zero information to four rules that fire on the five rugs we picked." That's defensible but it is not 92%.

## 2. Backtest: thin, and yes, it's overfit — but fixably

13 rows is thin. Calibrating the band floors, the LP/authority exclusions, and the 1.0x/2.0x dead-volume thresholds *on the same 13 rows you then report* is in-sample fitting by definition. Don't argue it; label it. Three concrete fixes in the time left:

- **Relabel everywhere:** "in-sample, no holdout, rules fitted on these rows." Put it in the README heading for the backtest table, not a footnote. Judges reward the disclosure more than the number.
- **Freeze the rules today, then add 8–12 new rows scored once, reported no matter what.** Snapshot them from DEXScreener/CoinGecko historical now, before you know the answer. If accuracy drops to 78%, publish 78% with the holdout label. A 78% out-of-sample beats a 92% in-sample in front of any judge who has seen a confusion matrix. Do not touch thresholds after.
- **Add a sensitivity table:** move the concentration floor 70→75→80 and dead-volume 1.0→1.5→2.0, report how many of the 13 rows flip band. Two hours of work, kills the "you tuned until it fit" objection.

One more: 5/5 rugs "warned," but three are HIGH not EXTREME, and LIBRA at 37 → HIGH means your band floor is doing all the work while the score itself says "middling." BODEN/ANALOS you already admit are current-state, not timely warnings. Say plainly: "we detect dead tokens reliably; we have one timely rug call." Overclaiming here is the fastest way to lose credibility with the one judge who actually read the rows.

## 3. The 77→81 wobble

The 4 points don't matter. The band flip does: 81 reads LOW in your own cold-clone note, 77–79 MEDIUM. Same token, same code, different process temperature, different label. That's the defect.

Cheapest fix, ~half a day:
1. **Pin cohort medians to a committed JSON artifact**, refreshed hourly by a GitHub Action hitting your own `/refresh-cohort` endpoint with a shared secret. Requests read the artifact; no request ever computes a median from a cold sample. Deterministic by construction.
2. **Raise n** on the one-time refresh: page through to n≥200 for liquidity. You already have the endpoint; you just need pages.
3. **Stamp the report** with `cohort_median`, `n`, `fetched_at`, and `source: live|fallback`.
4. **Add a determinism test**: score the same mint 5× in CI, assert identical output. Put the badge in the README.

This also makes your demo video reproducible, which matters more than the 4 points.

## 4. Priority order for 4 days

1. **Deploy today.** Both modes. `/healthz`. Preset buttons for BONK + one unindexed $22k token + one rug. Fix the CoinGecko key situation for the deployed env (demo key will 429 on stage).
2. **Determinism (above).** Ship the `n`/`fetched_at` stamp and the repeat-run test.
3. **Re-record the 3-min video.** Script: unindexed Long Tail token first (that's the theme and you're burying it), evidence table with `0 unknown`, one rug, one backtest row including the RAY miss. Show the source endpoint column visibly.
4. **README hardening:** limitations section, one screenshot per state (LOW/MEDIUM/EXTREME/INCONCLUSIVE), sample `curl`, licence, `.env.example`, no committed keys.
5. **Holdout rows**, only if 1–4 are done.

**Do not touch:** the weights, the 70/85% floors, the 1.0x/2.0x thresholds, the LP/authority exclusion logic, the 502-no-fixtures behaviour (that's a genuine integrity point — keep it and say so in the video), the INCONCLUSIVE rule, the evidence-table schema. Any retune now invalidates the backtest narrative and you don't have runway to re-verify.

## 5. Red flags a judge will spot

- **"Top pool: ?"** — reads as a bug, not an unknown. Render pool address + mint pair + `dex: unknown (DEXScreener)` instead of a question mark.
- **Mixed timeframes** in one table with no per-row date/timeframe column. Add `snapshot_date` and `timely_warning: yes/no` columns. Right now BODEN (11 Dec 2026) sits next to LIBRA next to a 1 Nov survivor and it looks like you're hiding it.
- **The 429 fallback** undercuts your Solana story: your one Solana-native holder check never succeeds, so a judge concludes the Solana integration is decorative. Fix by (a) trying a Helius/Triton free RPC once, (b) leading the demo with the on-chain checks that *do* work — mint/freeze authority, Token-2022 extensions, metadata update authority — those are real Solana-specific value. Don't let CoinGecko be the only thing that visibly runs.
- **"13 verified snapshots"** — verified by whom? Link the source per row.
- **Weights with no justification.** One line each