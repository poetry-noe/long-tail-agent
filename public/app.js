const form = document.getElementById("form");
const mintInput = document.getElementById("mint");
const errorEl = document.getElementById("error");
const reportEl = document.getElementById("report");
const mockBadge = document.getElementById("mockBadge");

async function loadHealth() {
  try {
    const h = await fetch("/api/health").then((r) => r.json());
    if (h.mode === "mock") mockBadge.hidden = false;
  } catch { /* health is best-effort */ }
}

async function loadBacktest() {
  const tbody = document.getElementById("backtest");
  try {
    const d = await fetch("/api/backtest").then((r) => r.json());
    const labelFor = (u) => {
      try {
        const h = new URL(u).hostname.replace(/^www\./, "");
        return { "coingecko.com": "CoinGecko", "solscan.io": "Solscan", "blog.bubblemaps.io": "Bubblemaps", "chainlabs.ai": "Chainlabs", "memecoin.wiki": "memecoin.wiki", "coincodex.com": "CoinCodex", "decrypt.co": "Decrypt", "cointelegraph.com": "Cointelegraph" }[h] ?? h;
      } catch { return "source"; }
    };
    tbody.innerHTML = d.rows.map((r) => `<tr>
      <td>${r.name} (${r.symbol})${r.verified ? "" : " <em>unverified</em>"}</td>
      <td>${r.snapshotDate}</td><td>${r.score}${r.renormalizedScore !== null && r.renormalizedScore !== r.score ? ` (renorm ${r.renormalizedScore})` : ""}</td><td><span class="band band-${r.band.toLowerCase()}">${r.band}</span>${r.caps && r.caps.length ? `<br><small>floor: ${r.caps.map((c) => c.cap).join(", ")}</small>` : ""}</td>
      <td>${r.outcome} (${r.outcomeDate})</td>
      <td>${r.timelyWarning ?? "n/a"}</td>
      <td>${(r.sources ?? []).map((u) => `<a href="${u}" target="_blank" rel="noopener">${labelFor(u)}</a>`).join(" · ")}</td>
      <td>${r.correct ? "✓ correct" : "✗ missed"}</td></tr>`).join("");
    document.getElementById("backtestSummary").textContent =
      d.summary.verified ? `Accuracy on verified rows: ${d.summary.correct}/${d.summary.verified} (${d.summary.accuracy}%). ${d.summary.note}`
      : d.summary.note;
  } catch {
    tbody.innerHTML = "<tr><td colspan=8>Backtest failed to load.</td></tr>";
  }
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const mint = mintInput.value.trim();
  errorEl.hidden = true;
  reportEl.hidden = true;
  if (!mint) return;
  let data;
  try {
    const res = await fetch(`/api/report?mint=${encodeURIComponent(mint)}`);
    data = await res.json();
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  } catch (err) {
    errorEl.textContent = err.message;
    errorEl.hidden = false;
    return;
  }
  const t = data.token, r = data.result;
  document.getElementById("tokenName").textContent = t.name ? `${t.name}` : "Unindexed token";
  document.getElementById("tokenSymbol").textContent = t.symbol ? `$${t.symbol}` : "";
  document.getElementById("tokenMint").textContent = data.mint;
  document.getElementById("score").textContent = r.score;
  document.getElementById("renormScore").textContent = r.renormalizedScore === null ? "—" : r.renormalizedScore;
  const band = document.getElementById("band");
  band.textContent = r.band === "INCONCLUSIVE" ? "INCONCLUSIVE" : `${r.band} RISK`;
  band.className = `band band-${r.band.toLowerCase()}`;
  const note = document.getElementById("inconclusiveNote");
  if (r.inconclusive) {
    note.textContent = `Data incomplete — ${r.unknownPoints}/${r.maxScore} points are unknown (${r.unknowns.join(", ")}). No risk verdict can be given: the renormalised score is shown for reference only.`;
    note.hidden = false;
  } else if (r.unknownPoints > 0) {
    note.textContent = `Note: ${r.unknownPoints}/${r.maxScore} points are unknown (${r.unknowns.join(", ")}). The band above is based on the renormalised score over the checks that had data.`;
    note.hidden = false;
  } else {
    note.hidden = true;
  }
  // Band floors (§11): a capped verdict is shown with its reason, so a
  // HIGH/EXTREME band is never unexplained.
  const capsNote = document.getElementById("capsNote");
  if (r.caps && r.caps.length && !r.inconclusive) {
    capsNote.textContent = `Band floor applied: ${r.caps.map((c) => `${c.cap} — ${c.detail}`).join(" ")}`;
    capsNote.hidden = false;
  } else {
    capsNote.hidden = true;
  }
  // Cohort medians behind the peer-relative checks — live or fallback,
  // so the reader can see what the token was judged against.
  const cohortLine = document.getElementById("cohortLine");
  if (data.cohort) {
    const c = data.cohort;
    const fmtUsd = (n) => `$${Math.round(n).toLocaleString()}`;
    cohortLine.textContent = `Peer cohort: ${c.cohortId ?? "solana-ecosystem"} — median liquidity ${fmtUsd(c.medianLiquidityUsd)} (${c.medianLiquiditySource ?? "live"}), median 24h volume ${fmtUsd(c.medianVolume24hUsd)} (${c.medianVolumeSource ?? "live"}), median top-10 share ${(c.medianTop10Share * 100).toFixed(0)}% (${c.medianTop10Source ?? "live"})${c.coinCount ? ` · ${c.coinCount} tokens${c.capped ? " (top 2,500 by market cap)" : ""}` : ""}${c.fetchError ? ` · median fetch error: ${c.fetchError}` : ""}.`;
    cohortLine.hidden = false;
  } else {
    cohortLine.hidden = true;
  }
  document.getElementById("shareLink").href = `${location.pathname}?mint=${encodeURIComponent(data.mint)}`;
  document.getElementById("shareLink").textContent = `${location.origin}${location.pathname}?mint=${encodeURIComponent(data.mint)}`;
  document.getElementById("redFlags").innerHTML = r.redFlags.length
    ? r.redFlags.map((f) => `<li>${f}</li>`).join("")
    : "<li>None — no failing checks.</li>";
  document.getElementById("checks").innerHTML = r.checks.map((c) => `<tr>
    <td>${c.label}<br><small>${c.detail || ""}</small></td>
    <td>${c.status}</td><td>${c.value}</td>
    <td><small>${c.source || ""}<br>${c.fetchedAt || ""}</small></td>
    <td>${c.points}/${c.maxPoints}</td></tr>`).join("");
  if (data.mode === "mock") mockBadge.hidden = false;
  reportEl.hidden = false;
  history.replaceState(null, "", `?mint=${encodeURIComponent(data.mint)}`);
});

// Deep link: ?mint=... runs the report on load.
const params = new URLSearchParams(location.search);
if (params.get("mint")) {
  mintInput.value = params.get("mint");
  form.dispatchEvent(new Event("submit"));
}

loadHealth();
loadBacktest();
