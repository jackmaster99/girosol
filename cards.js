// 1200×675 share cards drawn on <canvas>: dark background, gold and silver accents.
// Card text is always in the same language as the post it goes with.
import { T } from "./i18n.js";
import { usd, pct, num, dateLabel, SECTOR_MIN_MCAP } from "./format.js";
import { sectorExtremes } from "./post.js";
import { lifeLines } from "./life.js";

const W = 1200, H = 675;
const C = { bg: "#0a0a0e", gold: "#d4af37", gold2: "#f0d77b", silver: "#c9ccd6", muted: "#8d8fa0", line: "#2a2a36", up: "#4fd18b", down: "#ff6b6b", track: "#1d1d27" };
const F = (w, s) => `${w} ${s}px system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif`;

function base(ctx, title, b, lang) {
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, "#14120a"); g.addColorStop(0.45, C.bg); g.addColorStop(1, "#0d0d14");
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  const rg = ctx.createRadialGradient(1050, -40, 10, 1050, -40, 520);
  rg.addColorStop(0, "rgba(212,175,55,0.22)"); rg.addColorStop(1, "rgba(212,175,55,0)");
  ctx.fillStyle = rg; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = C.gold; ctx.lineWidth = 2; ctx.strokeRect(18, 18, W - 36, H - 36);
  // brand
  ctx.fillStyle = C.gold; ctx.font = F(700, 30); ctx.fillText("◎", 56, 82);
  ctx.fillStyle = C.silver; ctx.font = F(600, 30); ctx.fillText("Giro", 92, 82);
  const gw = ctx.measureText("Giro").width;
  ctx.fillStyle = C.gold; ctx.font = F(800, 30); ctx.fillText("SOL", 92 + gw, 82);
  ctx.fillStyle = C.muted; ctx.font = F(500, 22); ctx.textAlign = "right";
  ctx.fillText(dateLabel(b.date, lang), W - 56, 80); ctx.textAlign = "left";
  ctx.fillStyle = C.gold2; ctx.font = F(600, 22); ctx.fillText(title.toUpperCase(), 56, 128);
  // footer
  ctx.strokeStyle = C.line; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(56, H - 82); ctx.lineTo(W - 56, H - 82); ctx.stroke();
  ctx.fillStyle = C.silver; ctx.font = F(600, 21); ctx.fillText("@jackmaster273 · girosol.netlify.app", 56, H - 46);
  ctx.textAlign = "right"; ctx.fillStyle = C.gold2; ctx.fillText("Data by CoinGecko API", W - 56, H - 46); ctx.textAlign = "left";
}

function wrap(ctx, text, x, y, maxW, lh, maxLines = 3) {
  const words = text.split(" "); let line = ""; let n = 0;
  for (const w of words) {
    const t = line ? line + " " + w : w;
    if (ctx.measureText(t).width > maxW && line) {
      ctx.fillText(line, x, y); y += lh; line = w; n++;
      if (n >= maxLines - 1) { /* last line gets the rest */ }
    } else line = t;
  }
  if (line) ctx.fillText(line, x, y);
  return y + lh;
}

function bar(ctx, x, y, w, h, frac, color) {
  ctx.fillStyle = C.track; round(ctx, x, y, w, h, h / 2); ctx.fill();
  if (frac > 0) { ctx.fillStyle = color; round(ctx, x, y, Math.max(h, w * Math.min(1, frac)), h, h / 2); ctx.fill(); }
}
function round(ctx, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
const clip = (s, n) => (String(s).length > n ? String(s).slice(0, n - 1) + "…" : String(s));

export function drawSurvival(cv, b, lang) {
  const t = T[lang], ctx = cv.getContext("2d"), s = b.survival;
  base(ctx, t.cardSurvival, b, lang);
  if (!s?.n) { ctx.fillStyle = C.muted; ctx.font = F(500, 30); ctx.fillText(t.sectionError, 56, 300); return; }
  ctx.fillStyle = C.gold; ctx.font = F(800, 120); ctx.fillText(String(s.alive), 56, 268);
  const aw = ctx.measureText(String(s.alive)).width;
  ctx.fillStyle = C.silver; ctx.font = F(600, 44); ctx.fillText(lang === "pt" ? `de ${num(s.n, lang)}` : `of ${num(s.n, lang)}`, 56 + aw + 18, 268);
  ctx.fillStyle = "#e9e9f0"; ctx.font = F(500, 26);
  wrap(ctx, lang === "pt" ? "tokens lançados numa mesma hora, há ~7 dias, ainda têm liquidez real (≥ US$ 10 mil e negociação em 24h)" : "tokens launched in a single hour ~7 days ago still have real liquidity (≥ $10k and trading in 24h)", 56, 318, 520, 36);
  // per-launchpad bars on the right
  const x0 = 640, bw = 360; let y = 190;
  ctx.font = F(500, 18); ctx.fillStyle = C.muted;
  ctx.fillText(lang === "pt" ? "■ negociou em 24h" : "■ traded in 24h", x0, y - 24);
  ctx.fillStyle = C.gold2; ctx.fillText(lang === "pt" ? "■ saiu da curva" : "■ left the curve", x0 + 200, y - 24);
  for (const d of s.dexes.slice(0, 5)) {
    ctx.fillStyle = C.silver; ctx.font = F(600, 22); ctx.fillText(d.name, x0, y + 4);
    ctx.fillStyle = C.muted; ctx.font = F(500, 18); ctx.textAlign = "right";
    ctx.fillText(`n=${num(d.n, lang)}${d.smallSample ? "*" : ""}`, x0 + 500, y + 4); ctx.textAlign = "left";
    bar(ctx, x0, y + 14, bw, 10, d.n ? d.traded / d.n : 0, C.silver);
    bar(ctx, x0, y + 30, bw, 10, (d.graduatedPct || 0) / 100, C.gold);
    ctx.fillStyle = C.muted; ctx.font = F(500, 16);
    const tp = d.n ? (d.traded / d.n) * 100 : 0, gp = d.graduatedPct || 0;
    ctx.fillText(`${num(tp, lang, tp < 10 ? 1 : 0)}%`, x0 + bw + 12, y + 24);
    ctx.fillText(`${num(gp, lang, gp < 10 ? 1 : 0)}%`, x0 + bw + 12, y + 41);
    y += 76;
  }
  ctx.fillStyle = C.muted; ctx.font = F(500, 17);
  ctx.fillText(lang === "pt" ? "Censo de 1 hora de lançamentos (165–166 h atrás), via CoinGecko API · * poucos tokens" : "Census of 1 hour of launches (165–166 h ago), via CoinGecko API · * few tokens", 56, H - 104);
}

export function drawMovers(cv, b, lang) {
  const t = T[lang], ctx = cv.getContext("2d");
  base(ctx, t.cardMovers, b, lang);
  if (b.sol) {
    ctx.fillStyle = C.silver; ctx.font = F(600, 30); ctx.fillText("SOL", 56, 196);
    ctx.fillStyle = "#fff"; ctx.font = F(800, 64); ctx.fillText(usd(b.sol.price, lang), 56, 262);
    const pw = ctx.measureText(usd(b.sol.price, lang)).width;
    ctx.fillStyle = b.sol.ch24 >= 0 ? C.up : C.down; ctx.font = F(700, 34); ctx.fillText(pct(b.sol.ch24, lang) + " 24h", 56 + pw + 20, 258);
  }
  const col = (title, list, x, color) => {
    ctx.fillStyle = C.gold2; ctx.font = F(700, 24); ctx.fillText(title, x, 330);
    let y = 378;
    for (const p of (list || []).slice(0, 3)) {
      ctx.fillStyle = "#f1f1f6"; ctx.font = F(700, 30); ctx.fillText("$" + clip(p.symbol, 12), x, y);
      ctx.fillStyle = color; ctx.textAlign = "right"; ctx.fillText(pct(p.ch.h24, lang, 0), x + 500, y); ctx.textAlign = "left";
      ctx.fillStyle = C.muted; ctx.font = F(500, 18); ctx.fillText(`${t.liq} ${usd(p.reserve, lang, { compact: true })} · ${t.vol24} ${usd(p.vol.h24, lang, { compact: true })}`, x, y + 26);
      y += 70;
    }
  };
  col(lang === "pt" ? "Maiores altas" : "Top gainers", b.movers?.gainers, 56, C.up);
  col(lang === "pt" ? "Maiores quedas" : "Top losers", b.movers?.losers, 644, C.down);
}

export function drawSectors(cv, b, lang) {
  const t = T[lang], ctx = cv.getContext("2d");
  base(ctx, t.cardSectors, b, lang);
  const all = (b.sectors || []).filter((s) => typeof s.ch24 === "number" && s.mcap >= SECTOR_MIN_MCAP).sort((a, z) => z.ch24 - a.ch24);
  const list = all.length > 8 ? [...all.slice(0, 4), ...all.slice(-4)] : all;
  const max = Math.max(5, ...list.map((s) => Math.abs(s.ch24)));
  const cx = 700, half = 380; let y = 178;
  ctx.strokeStyle = C.line; ctx.beginPath(); ctx.moveTo(cx, 160); ctx.lineTo(cx, 160 + list.length * 46); ctx.stroke();
  for (const s of list) {
    ctx.fillStyle = s.scope === "solana" ? C.gold2 : C.silver; ctx.font = F(600, 22);
    ctx.fillText(clip(s.name, 26), 56, y + 16);
    const w = (Math.abs(s.ch24) / max) * half;
    ctx.fillStyle = s.ch24 >= 0 ? C.up : C.down;
    round(ctx, s.ch24 >= 0 ? cx : cx - w, y, Math.max(4, w), 20, 6); ctx.fill();
    ctx.fillStyle = "#eee"; ctx.font = F(700, 20);
    if (s.ch24 >= 0) ctx.fillText(pct(s.ch24, lang), cx + w + 10, y + 16);
    else { ctx.textAlign = "right"; ctx.fillText(pct(s.ch24, lang), cx - w - 10, y + 16); ctx.textAlign = "left"; }
    y += 46;
  }
  ctx.fillStyle = C.muted; ctx.font = F(500, 17);
  ctx.fillText(lang === "pt" ? "Variação do valor de mercado em 24h · dourado = setores da Solana · só setores ≥ US$ 20 mi" : "24h market cap change · gold = Solana sectors · sectors ≥ $20M only", 56, H - 104);
}

export function drawLifecycle(cv, b, lang) {
  const t = T[lang], ctx = cv.getContext("2d"), lc = b.lifecycle;
  base(ctx, t.cardLifecycle, b, lang);
  const lf = lifeLines(lc, lang);
  if (!lf || !lc.curve?.length) { ctx.fillStyle = C.muted; ctx.font = F(500, 30); ctx.fillText(t.sectionError, 56, 300); return; }
  ctx.fillStyle = "#f1f1f6"; ctx.font = F(700, 34);
  let y = wrap(ctx, lf.half || t.lifeTitle, 56, 180, W - 112, 42);
  // chart
  const pts = lc.curve, ax = 96, x0 = 136, x1 = W - 80, y0 = y + 14, y1 = H - 178;
  const X = (i) => x0 + (i * (x1 - x0)) / Math.max(1, pts.length - 1);
  const Y = (v) => y0 + (1 - (v || 0) / 100) * (y1 - y0);
  ctx.strokeStyle = C.line; ctx.lineWidth = 1;
  ctx.font = F(500, 15); ctx.fillStyle = C.muted; ctx.textAlign = "right";
  for (const v of [0, 50, 100]) { ctx.beginPath(); ctx.moveTo(ax, Y(v)); ctx.lineTo(x1 + 30, Y(v)); ctx.stroke(); ctx.fillText(v + "%", ax - 10, Y(v) + 5); }
  ctx.textAlign = "center";
  const plot = (k, color) => {
    ctx.strokeStyle = color; ctx.lineWidth = 4; ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(X(i), Y(p[k])) : ctx.moveTo(X(i), Y(p[k])))); ctx.stroke();
    ctx.fillStyle = color; pts.forEach((p, i) => { ctx.beginPath(); ctx.arc(X(i), Y(p[k]), 5, 0, Math.PI * 2); ctx.fill(); });
  };
  plot("alivePct", C.gold); plot("tradedPct", C.silver);
  pts.forEach((p, i) => {
    ctx.fillStyle = "#e9e9f0"; ctx.font = F(700, 17); ctx.fillText(`${num(p.tradedPct, lang, p.tradedPct < 10 ? 1 : 0)}%`, X(i), Y(p.tradedPct) - 14);
    ctx.fillStyle = C.silver; ctx.font = F(600, 17); ctx.fillText(t.ageLbl(p.age), X(i), y1 + 28);
  });
  ctx.textAlign = "left"; ctx.font = F(500, 17);
  ctx.fillStyle = C.silver; ctx.fillText("■ " + t.lifeTraded, 56, H - 104);
  const lw = ctx.measureText("■ " + t.lifeTraded).width;
  ctx.fillStyle = C.gold2; ctx.fillText("■ " + t.lifeAlive, 56 + lw + 28, H - 104);
}

export const CARDS = [
  { key: "survival", draw: drawSurvival },
  { key: "lifecycle", draw: drawLifecycle },
  { key: "movers", draw: drawMovers },
  { key: "sectors", draw: drawSectors },
];
export { W as CARD_W, H as CARD_H, sectorExtremes };
