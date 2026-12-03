const BIDI = /[\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g;
export const esc = (s) => String(s ?? "").replace(BIDI, "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const loc = (lang) => (lang === "pt" ? "pt-BR" : "en-US");
export function usd(v, lang, { compact = false } = {}) {
  if (v === null || v === undefined || Number.isNaN(v)) return "—";
  const o = { style: "currency", currency: "USD" };
  if (compact) Object.assign(o, { notation: "compact", maximumFractionDigits: 1 });
  else if (Math.abs(v) < 1) Object.assign(o, { maximumSignificantDigits: 4 });
  else Object.assign(o, { maximumFractionDigits: 2 });
  return new Intl.NumberFormat(loc(lang), o).format(v);
}
export function pct(v, lang, digits = 1) {
  if (v === null || v === undefined || Number.isNaN(v)) return "—";
  const abs = Math.abs(v);
  const d = abs >= 1000 ? 0 : digits;
  const s = new Intl.NumberFormat(loc(lang), { maximumFractionDigits: d, minimumFractionDigits: d }).format(abs);
  const isZero = Number(abs.toFixed(d)) === 0; // "−0,0%" is noise: show a plain 0,0%
  return (isZero ? "" : v > 0 ? "+" : "−") + s + "%";
}
export const num = (v, lang, d = 0) => (v === null || v === undefined ? "—" : new Intl.NumberFormat(loc(lang), { maximumFractionDigits: d }).format(v));
export const cls = (v) => (v > 0 ? "up" : v < 0 ? "down" : "");
export function dateLabel(iso, lang) {
  const [y, m, d] = iso.split("-");
  return lang === "pt" ? `${d}/${m}/${y}` : new Date(Date.UTC(+y, +m - 1, +d)).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}
export function timeBR(iso, lang) {
  return new Date(iso).toLocaleString(loc(lang), { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}
export const linkFor = (p) => (p.coingeckoId ? `https://www.coingecko.com/en/coins/${encodeURIComponent(p.coingeckoId)}` : `https://www.geckoterminal.com/solana/pools/${encodeURIComponent(p.pool)}`);

/** Format a reason's numbers for the reader's locale before it goes into a sentence. */
export function fmtReason(r, lang) {
  const o = { ...r };
  if (typeof r.x === "number") o.x = num(r.x, lang, r.x < 1 ? 2 : 1);
  if (typeof r.sol === "number") o.sol = (r.sol > 0 ? "+" : "") + num(r.sol, lang, 1);
  if (typeof r.price === "number") o.priceFmt = usd(r.price, lang);
  if (typeof r.reserve === "number") o.reserveFmt = usd(r.reserve, lang, { compact: true });
  if (typeof r.buyers === "number") o.buyers = num(r.buyers, lang);
  if (typeof r.sellers === "number") o.sellers = num(r.sellers, lang);
  if (typeof r.avg === "number") o.avgFmt = usd(r.avg, lang, { compact: true });
  if (typeof r.level === "number") o.levelFmt = usd(r.level, lang);
  if (typeof r.ch === "number") o.chFmt = pct(r.ch, lang);
  o.raw = r;
  return o;
}

export const SECTOR_MIN_MCAP = 20e6; // below this a category is too small to rank in posts and cards

/** "3 dias", "5 h", "12 min" for a span in seconds. */
export function spanLabel(sec, lang) {
  const pt = lang === "pt";
  if (sec >= 2 * 86400) return `${Math.round(sec / 86400)} ${pt ? "dias" : "days"}`;
  if (sec >= 2 * 3600) return `${Math.round(sec / 3600)} h`;
  if (sec >= 120) return `${Math.round(sec / 60)} min`;
  return `${Math.max(1, Math.round(sec))} s`;
}
/** Locale percent without sign, e.g. 48,2% */
export const pp = (v, lang, d = 1) => (v === null || v === undefined ? "—" : num(v, lang, d) + "%");
