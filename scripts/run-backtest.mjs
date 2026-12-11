import { runBacktest } from "../src/backtest.js";
import { mockBacktest } from "../src/mock.js";
const r = runBacktest(mockBacktest());
console.log("SYM | OUTCOME | RAW | RENORM | BAND | CAPS | CORRECT");
for (const row of r.rows) {
  console.log(`${row.symbol} | ${row.outcome} | ${row.score} | ${row.renormalizedScore} | ${row.band} | ${(row.caps||[]).map(c=>c.rule+":"+c.cap).join(",")||"-"} | ${row.correct?"OK":"MISS"}`);
}
console.log(`SUMMARY: ${r.summary.correct}/${r.summary.verified} = ${r.summary.accuracy}%`);
