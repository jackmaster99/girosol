// Plain-language lines about the launchpad lifecycle, shared by the page, the post and the card.
import { T } from "./i18n.js";
import { num, pct, dateLabel } from "./format.js";

const fmtP = (v, lang) => (v === null || v === undefined ? "—" : num(v, lang, v < 10 ? 1 : 0));

export function lifeLines(lc, lang) {
  if (!lc?.curve?.length) return null;
  const t = T[lang];
  const at = (age) => lc.curve.find((p) => p.age === age);
  const out = { headline: null, dir: null, half: null, curve: null, launches: null, series: null };
  if (lc.dayTrend) {
    const d = lc.dayTrend;
    out.dir = d.dir;
    out.headline = t.dayTrend({ dirWord: t.dirWord[d.dir], today: fmtP(d.today, lang), prev: fmtP(d.prev, lang), prevDate: dateLabel(d.prevDate, lang) });
  } else if (lc.launchTrend) {
    const d = lc.launchTrend;
    out.dir = d.gradDir;
    out.headline = t.launchTrend({ dirWord: t.dirWord[d.gradDir], gradNow: fmtP(d.gradNow, lang), gradWeekAgo: fmtP(d.gradWeekAgo, lang) });
  }
  if (lc.launchTrend) {
    const d = lc.launchTrend;
    out.launches = t.launchVolume({ now: num(d.launchesNow, lang), weekAgo: num(d.launchesWeekAgo, lang), diff: pct(d.launchesDiffPct, lang, 0) });
  }
  if (lc.halfLifeHours) out.half = t.halfLife(lc.halfLifeHours);
  const p1 = at(24), p3 = at(72), p7 = at(165);
  if (p1 && p3 && p7) out.curve = t.lifeCurveLine(fmtP(p1.tradedPct, lang), fmtP(p3.tradedPct, lang), fmtP(p7.tradedPct, lang));
  if (!lc.dayTrend && lc.series?.length) out.series = t.seriesNote(dateLabel(lc.series[0].date, lang));
  return out;
}

/** SVG line chart of the curve: % still trading (silver) and % with real liquidity (gold) by cohort age. */
export function curveSVG(lc, lang) {
  const t = T[lang];
  const pts = lc.curve;
  const W = 720, H = 280, L = 48, R = 20, TOP = 34, B = 40;
  const x = (i) => L + 34 + (i * (W - L - R - 54)) / Math.max(1, pts.length - 1);
  const y = (v) => TOP + (1 - (v || 0) / 100) * (H - TOP - B);
  const line = (k, color, dash = "") => `<polyline fill="none" stroke="${color}" stroke-width="3" ${dash ? `stroke-dasharray="${dash}"` : ""} points="${pts.map((p, i) => `${x(i)},${y(p[k])}`).join(" ")}"/>` +
    pts.map((p, i) => `<circle cx="${x(i)}" cy="${y(p[k])}" r="4" fill="${color}"/>`).join("");
  const grid = [0, 25, 50, 75, 100].map((v) => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="#2a2a36"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end" fill="#8d8fa0" font-size="12">${v}%</text>`).join("");
  const labels = pts.map((p, i) => `<text x="${x(i)}" y="${H - 14}" text-anchor="middle" fill="#c9ccd6" font-size="13">${t.ageLbl(p.age)}</text>` +
    `<text x="${x(i)}" y="${y(p.tradedPct) - 10}" text-anchor="middle" fill="#e9e9f0" font-size="12">${num(p.tradedPct, lang, p.tradedPct < 10 ? 1 : 0)}%</text>`).join("");
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${t.lifeTitle}">${grid}${line("tradedPct", "#c9ccd6")}${line("alivePct", "#d4af37")}${labels}</svg>`;
}
