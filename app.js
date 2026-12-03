import { T } from "./i18n.js";
import { esc, usd, pct, num, cls, dateLabel, timeBR, linkFor, fmtReason, SECTOR_MIN_MCAP, spanLabel, pp } from "./format.js";
import { lifeLines, curveSVG } from "./life.js";
import { postText, shortPostText } from "./post.js";
import { CARDS, CARD_W, CARD_H } from "./cards.js";

const $ = (s) => document.querySelector(s);
const params = new URLSearchParams(location.search);
let lang = params.get("lang") || localStorage.getItem("girosol-lang") || "pt";
if (!T[lang]) lang = "pt";
let shareLang = lang;
let shareLen = "long";
let brief = null, days = [], prev = null;

const ATTR = `<p class="attr-line"><a href="https://www.coingecko.com/en/api" target="_blank" rel="noopener">Data by CoinGecko API</a></p>`;

function setLang(l) {
  lang = l; shareLang = l;
  localStorage.setItem("girosol-lang", l);
  document.documentElement.lang = l === "pt" ? "pt-BR" : "en";
  document.querySelectorAll(".lang button").forEach((b) => b.classList.toggle("on", b.dataset.lang === l));
  document.querySelectorAll("[data-i18n]").forEach((el) => { const v = T[l][el.dataset.i18n]; if (typeof v === "string") el.textContent = v; });
  if (brief) render();
}

const reasonList = (p) => `<ul class="why">${(p.reasons || []).map((r) => `<li>${esc(T[lang].r[r.code]?.(fmtReason(r, lang)) ?? "")}</li>`).join("")}</ul>`;

function poolItem(p, { showAge = false, extra = "" } = {}) {
  const t = T[lang];
  return `<li><div class="row"><span class="sym"><a href="${linkFor(p)}" target="_blank" rel="noopener">$${esc(p.symbol)}</a>${p.tokenName ? ` <span class="meta">${esc(p.tokenName)}</span>` : ""}</span>
  <span class="pct ${cls(p.ch.h24)}">${pct(p.ch.h24, lang)}</span></div>
  <div class="meta">${usd(p.priceUsd, lang)} · ${t.liq} ${usd(p.reserve, lang, { compact: true })} · ${t.vol24} ${usd(p.vol.h24, lang, { compact: true })}${showAge && p.ageHours !== null ? ` · ${t.age(p.ageHours)}` : ""}${extra}</div>
  ${reasonList(p)}</li>`;
}

const listOr = (arr, fn) => (arr && arr.length ? `<ul class="list">${arr.map(fn).join("")}</ul>` : `<p class="meta">${T[lang].none}</p>`);
const failed = (name) => brief.errors?.[name] ? `<p class="meta">${T[lang].sectionError}</p>` : null;

function renderSurvival() {
  const t = T[lang], s = brief.survival, el = $("#survival");
  if (!s?.n) { el.innerHTML = `<h2>${t.survTitle}</h2><p class="meta">${t.sectionError}</p>`; return; }
  const traded = s.traded ?? s.dexes.reduce((a, d) => a + (d.traded || 0), 0);
  const tp = (traded / s.n) * 100;
  const tradedPct = num(tp, lang, tp < 10 ? 1 : 0);
  const fmt = (iso) => iso.slice(0, 16).replace("T", " ");
  const pctStr = String(s.alivePct).replace(".", lang === "pt" ? "," : ".");
  const rows = s.dexes.map((d) => `
    <div class="bar-row"><span>${esc(d.name)} <span class="meta">n=${num(d.n, lang)}${d.smallSample ? ` · ${t.small}` : ""}</span></span>
      <div><div class="bar silver" title="${t.traded}"><i style="width:${d.n ? (d.traded / d.n) * 100 : 0}%"></i></div>
      <div class="bar" style="margin-top:5px" title="${t.graduated}"><i style="width:${d.graduatedPct || 0}%"></i></div></div>
      <span class="meta">${pp(d.n ? (d.traded / d.n) * 100 : 0, lang, d.n && (d.traded / d.n) < 0.1 ? 1 : 0)} · ${pp(d.graduatedPct || 0, lang, (d.graduatedPct || 0) < 10 ? 1 : 0)}<br><b class="${d.alive ? "up" : "down"}">${d.alive}/${num(d.n, lang)} ${lang === "pt" ? "vivos" : "alive"}</b></span></div>`).join("");
  const best = s.dexes.map((d) => d.best).filter(Boolean).sort((a, z) => z.reserve - a.reserve)[0];
  const tokUrl = (a) => `https://www.geckoterminal.com/solana/tokens/${encodeURIComponent(a)}`;
  const survivors = (s.survivors || []).length
    ? `<h3 style="margin:14px 0 6px;font-size:15px;color:var(--gold2)">${t.survivors}</h3><ul class="list">${s.survivors.map((x) => `<li><div class="row"><span class="sym"><a href="${tokUrl(x.token)}" target="_blank" rel="noopener">$${esc(x.symbol)}</a> <span class="meta">${esc(x.dex)}</span></span><span class="meta">${t.liq} ${usd(x.reserve, lang, { compact: true })} · ${t.vol24} ${usd(x.vol24, lang, { compact: true })}</span></div></li>`).join("")}</ul>`
    : "";
  el.innerHTML = `<p class="kicker">${lang === "pt" ? "O número do dia" : "Number of the day"}</p>
    <h2>${t.survTitle}</h2><p class="sub">${t.survSub}</p>
    <div class="bignum">${t.survBig(s.alive, num(s.n, lang))}</div>
    <p>${t.survLine(s.alive, num(s.n, lang), pctStr)} ${t.tradedLine(tradedPct)}</p>
    ${s.complete === false ? `<p class="meta">⚠ ${t.incompleteNote}</p>` : ""}
    ${s.date && s.date !== brief.date ? `<p class="meta">${lang === "pt" ? "Censo de" : "Census from"} ${dateLabel(s.date, lang)}${lang === "pt" ? " (o de hoje ainda está sendo contado)" : " (today's is still being counted)"}</p>` : ""}
    <div class="legend"><span class="s">${t.traded}</span><span>${t.graduated}</span></div>
    <div class="bars">${rows}</div>${survivors}
    ${best && !(s.survivors || []).length ? `<p class="meta">${t.best}: $${esc(best.symbol)} · ${t.liq} ${usd(best.reserve, lang, { compact: true })} · ${t.vol24} ${usd(best.vol24, lang, { compact: true })}</p>` : ""}
    <details class="method"><summary>${t.method}</summary>${t.methodBody({
      from: fmt(s.cohort.from), to: fmt(s.cohort.to), n: num(s.n, lang), reserve: num(s.rule.reserveUsd, lang), vol: num(s.rule.volume24hUsd, lang),
      dexes: s.dexes.map((d) => `${d.name} (${num(d.n, lang)})`).join(", "),
    }).map((p) => `<p>${esc(p)}</p>`).join("")}<p class="meta">${lang === "pt" ? "Calculado em" : "Computed at"} ${timeBR(s.computedAt, lang)} (BRT)</p></details>${ATTR}`;
}

function renderSol() {
  const t = T[lang], s = brief.sol, n = brief.solana, g = brief.global, el = $("#sol");
  if (!s) { el.innerHTML = `<h2>${t.solTitle}</h2><p class="meta">${t.sectionError}</p>`; return; }
  el.innerHTML = `<h2>${t.solTitle}</h2><p class="sub">${t.solSub}</p>
    <div class="row"><span class="price">${usd(s.price, lang)}</span><span class="pct ${cls(s.ch24)}" style="font-size:22px">${pct(s.ch24, lang)} 24h</span></div>
    <div class="kv">
      <div><span>${t.range}</span><b>${usd(s.low24, lang)} – ${usd(s.high24, lang)}</b></div>
      <div><span>${t.d7}</span><b class="${cls(s.ch7d)}">${pct(s.ch7d, lang)}</b></div>
      <div><span>${t.mcap}</span><b>${usd(s.mcap, lang, { compact: true })}</b></div>
      <div><span>${t.dom}</span><b>${g?.solDominance ? pct(g.solDominance, lang).replace("+", "") : "—"}</b></div>
      <div><span>${t.tps}</span><b>${n?.tps ? num(n.tps, lang) : "—"}</b></div>
      <div><span>${t.epoch}</span><b>${n?.epoch ?? "—"}${n?.epochProgress != null ? ` <small class="meta">${num(n.epochProgress, lang, 1)}%</small>` : ""}</b></div>
    </div>
    ${s.insight ? `<div class="insight"><b>${t.solInsight}:</b> “${esc(s.insight.title)}”<br><span class="meta">${esc(s.insight.description)}</span></div>` : ""}
    <p class="tiny">${lang === "pt" ? "Transações/s e época lidas direto da rede Solana (RPC)." : "Transactions/s and epoch read straight from the Solana network (RPC)."}</p>${ATTR}`;
}

function renderSectors() {
  const t = T[lang], el = $("#sectors");
  const list = (brief.sectors || []).filter((s) => typeof s.ch24 === "number").sort((a, z) => z.ch24 - a.ch24);
  if (!list.length) { el.innerHTML = `<h2>${t.secTitle}</h2><p class="meta">${t.sectionError}</p>`; return; }
  const max = Math.max(5, ...list.map((s) => Math.abs(s.ch24)));
  const prevMap = new Map((prev?.sectors || []).map((s) => [s.id, s]));
  const row = (s) => {
    const w = (Math.abs(s.ch24) / max) * 50;
    const p = prevMap.get(s.id);
    const dd = p?.mcap ? ((s.mcap - p.mcap) / p.mcap) * 100 : null;
    return `<div class="sector"><div><div class="lbl"><span>${esc(s.name)}${s.mcap < SECTOR_MIN_MCAP ? ` <span class="chip" title="&lt; $20M">${t.micro}</span>` : ""}</span><span class="meta">${usd(s.mcap, lang, { compact: true })}${dd !== null ? ` · ${prev.date.slice(5)}: ${pct(dd, lang)}` : ""}</span></div>
      <div class="dbar"><i style="left:${s.ch24 >= 0 ? 50 : 50 - w}%;width:${Math.max(0.6, w)}%;background:${s.ch24 >= 0 ? "var(--up)" : "var(--down)"}"></i></div></div>
      <span class="pct ${cls(s.ch24)}" style="text-align:right">${pct(s.ch24, lang)}</span></div>`;
  };
  const sol = list.filter((s) => s.scope === "solana"), glob = list.filter((s) => s.scope !== "solana");
  el.innerHTML = `<h2>${t.secTitle}</h2><p class="sub">${t.secSub}</p><div class="grid2 inner">
    <div><h3 class="h3 gold"><span class="chip sol">Solana</span> ${t.secSol}</h3>${sol.map(row).join("") || `<p class="meta">${t.none}</p>`}</div>
    <div><h3 class="h3"><span class="chip">global</span> ${t.secGlobal}</h3>${glob.map(row).join("") || `<p class="meta">${t.none}</p>`}</div></div>
    <p class="tiny">${prev ? t.secPrev(dateLabel(prev.date, lang)) : t.secPrevNone}</p>${ATTR}`;
}

function renderLifecycle() {
  const t = T[lang], el = $("#lifecycle"), lc = brief.lifecycle;
  if (!lc?.curve?.length) { el.innerHTML = `<h2>${t.lifeTitle}</h2><p class="meta">${t.sectionError}</p>`; return; }
  const L = lifeLines(lc, lang);
  const dirCls = L.dir === "up" ? "up" : L.dir === "down" ? "down" : "";
  const days = (lc.days || []).filter((d) => d.pump);
  const table = days.length ? `<h3 class="h3">${t.launchDays} · Pump.fun</h3><table class="tbl"><thead><tr><th>${t.ldDay}</th><th>${t.ldN}</th><th>${t.ldTraded}</th><th>${t.ldGrad}</th></tr></thead><tbody>${days.map((d) =>
    `<tr><td>${t.ageLbl(d.age)}</td><td>${num(d.pump.n, lang)}</td><td>${pp(d.pump.tradedPct, lang)}</td><td>${pp(d.pump.graduatedPct, lang)}</td></tr>`).join("")}</tbody></table>` : "";
  const series = (lc.series || []).length > 1 ? `<h3 class="h3">${lang === "pt" ? "Censo a censo" : "Census by census"}</h3><table class="tbl"><thead><tr><th>${lang === "pt" ? "Censo" : "Census"}</th><th>${lang === "pt" ? "negociam com 1 dia" : "trading at 1 day"}</th><th>${lang === "pt" ? "com 3 dias" : "at 3 days"}</th><th>${lang === "pt" ? "vivos com ~7 dias" : "alive at ~7 days"}</th></tr></thead><tbody>${lc.series.slice().reverse().map((r) =>
    `<tr><td>${dateLabel(r.date, lang)}</td><td>${pp(r.traded1, lang)}</td><td>${pp(r.traded3, lang)}</td><td>${r.alive7 ?? "—"}/${num(r.n7, lang)}</td></tr>`).join("")}</tbody></table>` : "";
  el.innerHTML = `<p class="kicker">${lang === "pt" ? "Censo diário das plataformas de lançamento" : "Daily launchpad census"}</p>
    <h2>${t.lifeTitle}</h2><p class="sub">${t.lifeSub}</p>
    ${L.half ? `<p class="headline">${esc(L.half)}</p>` : ""}
    ${L.curve ? `<p>${esc(L.curve)}</p>` : ""}
    ${L.headline ? `<p class="trend ${dirCls}">${L.dir === "down" ? "▼" : L.dir === "up" ? "▲" : "■"} ${esc(L.headline)}</p>` : ""}
    <div class="legend"><span class="s">${t.lifeTraded}</span><span>${t.lifeAlive}</span></div>
    ${curveSVG(lc, lang)}
    ${L.launches ? `<p class="meta">${esc(L.launches)}</p>` : ""}
    <div class="grid2 inner"><div>${table}</div><div>${series || (L.series ? `<p class="meta" style="margin-top:14px">${esc(L.series)}</p>` : "")}</div></div>
    <details class="method"><summary>${t.method}</summary><p>${esc(t.lifeMethod)}</p><p class="meta">${lang === "pt" ? "Censo de" : "Census of"} ${dateLabel(lc.date, lang)} · ${lc.curve.map((p) => `${t.ageLbl(p.age)}: n=${num(p.n, lang)}`).join(" · ")}</p></details>${ATTR}`;
}

function renderPrograms() {
  const t = T[lang], el = $("#programs"), pr = brief.programs, lh = brief.lifecycle?.lastHour;
  if (!pr?.programs?.length) { el.innerHTML = `<h2>${t.progTitle}</h2><p class="meta">${t.sectionError}</p>`; return; }
  const launches = new Map((lh?.dexes || []).map((d) => [d.id, d]));
  const ago = (iso) => spanLabel((Date.parse(pr.measuredAt) - Date.parse(iso)) / 1000, lang);
  el.innerHTML = `<h2>${t.progTitle}</h2><p class="sub">${t.progSub}</p><ul class="list">${pr.programs.map((p) => {
    if (p.error || !p.sampled) return `<li><div class="row"><span class="sym">${esc(p.name)}</span><span class="meta">—</span></div></li>`;
    const quiet = p.spanSeconds > 3600;
    const l = launches.get(p.id);
    return `<li><div class="row"><span class="sym">${esc(p.name)}</span><span class="${quiet ? "meta" : "pct"}">${quiet ? esc(t.progQuiet(spanLabel(p.spanSeconds, lang))) : `~${num(p.txPerSec, lang)} ${lang === "pt" ? "tx/s" : "tx/s"}`}</span></div>
      <div class="meta"><b class="${p.failedPct >= 50 ? "down" : ""}">${p.failedPct}% ${t.progFail}</b>${quiet && p.lastTxAt ? ` · ${t.progLast}: ${ago(p.lastTxAt)}` : ""}${l ? ` · ${num(l.n, lang)} ${t.progLaunches}` : ""}</div></li>`;
  }).join("")}</ul><p class="tiny">${t.progNote}</p><p class="tiny">${lang === "pt" ? "Medido em" : "Measured at"} ${timeBR(pr.measuredAt, lang)} (BRT) · Solana JSON-RPC getSignaturesForAddress${lh ? ` · ${lang === "pt" ? "lançamentos: censo CoinGecko" : "launches: CoinGecko census"}` : ""}</p>`;
}

function renderLists() {
  const t = T[lang];
  $("#gainers").innerHTML = `<h2>${t.gainTitle}</h2><p class="sub">${t.gainSub}</p>${failed("gainers") ?? listOr(brief.movers?.gainers, (p) => poolItem(p))}${ATTR}`;
  $("#losers").innerHTML = `<h2>${t.loseTitle}</h2><p class="sub">${t.loseSub}</p>${failed("losers") ?? listOr(brief.movers?.losers, (p) => poolItem(p))}${ATTR}`;
  const v = brief.volume;
  $("#volume").innerHTML = `<h2>${t.volTitle}</h2><p class="sub">${t.volSub}</p>${failed("volume") ?? `
    <h3 style="margin:8px 0;font-size:15px;color:var(--gold2)">🔥 ${t.heating}</h3>${listOr(v?.heating, (p) => poolItem(p, { extra: ` · <b>${esc(t.paceLabel(num(p.pace, lang, 1)))}</b>` }))}
    <h3 style="margin:14px 0 8px;font-size:15px;color:var(--silver)">🧊 ${t.cooling}</h3>${listOr(v?.cooling, (p) => poolItem(p, { extra: ` · <b>${esc(t.paceLabel(num(p.pace, lang, 2)))}</b>` }))}`}${ATTR}`;
  $("#newpools").innerHTML = `<h2>${t.newTitle}</h2><p class="sub">${t.newSub}</p>${failed("newNotable") ?? listOr(brief.newNotable, (p) => poolItem(p, { showAge: true }))}${ATTR}`;
  $("#trending").innerHTML = `<h2>${t.trendTitle}</h2><p class="sub">${t.trendSub}</p>${failed("trending") ?? listOr(brief.trending, (p) => poolItem(p, { showAge: true }))}${ATTR}`;
}

function renderShare() {
  const t = T[shareLang], el = $("#share");
  const text = shareLen === "short" ? shortPostText(brief, shareLang) : postText(brief, shareLang);
  el.innerHTML = `<h2>${T[lang].shareTitle}</h2><p class="sub">${T[lang].shareSub}</p>
    <div class="tabs"><button type="button" data-sl="pt" class="${shareLang === "pt" ? "on" : ""}">Post PT</button><button type="button" data-sl="en" class="${shareLang === "en" ? "on" : ""}">Post EN</button></div>
    <div class="tabs"><button type="button" data-sn="long" class="${shareLen === "long" ? "on" : ""}">${T[lang].lenLong}</button><button type="button" data-sn="short" class="${shareLen === "short" ? "on" : ""}">${T[lang].lenShort}</button></div>
    <textarea id="postText" readonly>${esc(text)}</textarea>
    <div class="row"><span class="meta">${t.chars([...text].length)}</span><button type="button" class="btn" id="copyBtn">${t.copy}</button></div>
    <div class="cards">${CARDS.map((c) => `<figure><canvas width="${CARD_W}" height="${CARD_H}" data-card="${c.key}"></canvas>
      <figcaption><span>${t["card" + c.key[0].toUpperCase() + c.key.slice(1)]}</span><button type="button" class="btn ghost" data-dl="${c.key}">${t.download}</button></figcaption></figure>`).join("")}</div>${ATTR}`;
  CARDS.forEach((c) => c.draw(el.querySelector(`canvas[data-card="${c.key}"]`), brief, shareLang));
  el.querySelectorAll("[data-sl]").forEach((b) => b.onclick = () => { shareLang = b.dataset.sl; renderShare(); });
  el.querySelectorAll("[data-sn]").forEach((b) => b.onclick = () => { shareLen = b.dataset.sn; renderShare(); });
  $("#copyBtn").onclick = async () => {
    try { await navigator.clipboard.writeText(text); } catch { $("#postText").select(); document.execCommand("copy"); }
    $("#copyBtn").textContent = t.copied; setTimeout(() => ($("#copyBtn").textContent = t.copy), 1600);
  };
  el.querySelectorAll("[data-dl]").forEach((b) => b.onclick = () => {
    const cv = el.querySelector(`canvas[data-card="${b.dataset.dl}"]`);
    const a = document.createElement("a");
    a.download = `girosol-${brief.date}-${b.dataset.dl}-${shareLang}.png`;
    a.href = cv.toDataURL("image/png"); a.click();
  });
}

function renderArchive() {
  const t = T[lang];
  $("#archive").innerHTML = `<h2>${t.archTitle}</h2><p class="sub">${t.archSub}</p><div class="days">${days.map((d, i) =>
    `<a href="?day=${d}" class="${d === brief.date ? "on" : ""}">${dateLabel(d, lang)}${i === 0 ? ` · ${t.today}` : ""}</a>`).join("") || `<span class="meta">—</span>`}</div>`;
  const sel = $("#day");
  sel.innerHTML = (days.length ? days : [brief.date]).map((d, i) => `<option value="${d}" ${d === brief.date ? "selected" : ""}>${dateLabel(d, lang)}${i === 0 ? ` (${t.today})` : ""}</option>`).join("");
}

function render() {
  const t = T[lang];
  $("#stamp").textContent = `${dateLabel(brief.date, lang)} · ${lang === "pt" ? "atualizado" : "updated"} ${timeBR(brief.generatedAt, lang)} (BRT)`;
  renderSurvival(); renderLifecycle(); renderSol(); renderPrograms(); renderSectors(); renderLists(); renderShare(); renderArchive();
  const calls = [...(brief.calls || []), { endpoint: "/onchain/pools/megafilter (launch cohort)", docs: "https://docs.coingecko.com/reference/pools-megafilter" }, { endpoint: "/onchain/networks/solana/tokens/multi/{addresses}", docs: "https://docs.coingecko.com/reference/tokens-data-contract-addresses" }];
  const uniq = [...new Map(calls.map((c) => [c.endpoint, c])).values()];
  $("#sourcesList").innerHTML = uniq.map((c) => `<li><a href="${c.docs}" target="_blank" rel="noopener">GET ${esc(c.endpoint)}</a></li>`).join("") +
    `<li>Solana JSON-RPC: getRecentPerformanceSamples, getEpochInfo, getSignaturesForAddress</li>`;
  document.querySelectorAll("[data-i18n]").forEach((el) => { const v = t[el.dataset.i18n]; if (typeof v === "string") el.textContent = v; });
}

const API_BASE = "https://girosol.netlify.app";
async function getJSON(u) { const r = await fetch(u); if (!r.ok) throw new Error(r.status); return r.json(); }

async function load() {
  const st = $("#status");
  st.textContent = T[lang].loading;
  const day = params.get("day");
  try {
    const [b, a] = await Promise.all([getJSON(day ? `${API_BASE}/api/brief?date=${encodeURIComponent(day)}` : `${API_BASE}/api/brief`), getJSON(`${API_BASE}/api/archive`).catch(() => ({ days: [] }))]);
    brief = b; days = a.days || [];
    const older = days.filter((d) => d < brief.date)[0];
    if (older) prev = await getJSON(`${API_BASE}/api/brief?date=${older}`).catch(() => null);
    st.textContent = ""; $("#content").hidden = false;
    render();
  } catch (e) {
    st.textContent = T[lang].failed; st.classList.add("err");
  }
}

document.querySelectorAll(".lang button").forEach((b) => (b.onclick = () => setLang(b.dataset.lang)));
$("#day").onchange = (e) => { location.search = `?day=${e.target.value}`; };
setLang(lang);
load();
