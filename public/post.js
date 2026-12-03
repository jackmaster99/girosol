// Builds the single X post (no thread) in PT or EN from the brief.
import { T } from "./i18n.js";
import { usd, pct, num, fmtReason, SECTOR_MIN_MCAP } from "./format.js";
import { lifeLines } from "./life.js";

export function sectorExtremes(b) {
  const s = (b.sectors || []).filter((x) => typeof x.ch24 === "number" && x.mcap >= SECTOR_MIN_MCAP);
  if (!s.length) return {};
  const sorted = [...s].sort((a, z) => z.ch24 - a.ch24);
  return { best: sorted[0], worst: sorted[sorted.length - 1] };
}

const firstReason = (p, lang) => {
  const r = (p.reasons || []).find((x) => x.code !== "insight" && x.code !== "noClearCause");
  return r ? T[lang].r[r.code](fmtReason(r, lang)) : "";
};

export function postText(b, lang) {
  const L = lang === "pt";
  const [y, m, d] = b.date.split("-");
  const lines = [];
  lines.push(L ? `☀️ Giro da Solana · ${d}/${m}` : `☀️ Solana daily roundup · ${m}/${d}`);
  lines.push("");
  if (b.sol) lines.push(`SOL: ${usd(b.sol.price, lang)} (${pct(b.sol.ch24, lang)} ${L ? "em 24h" : "in 24h"})`);
  if (b.solana?.tps) lines.push(L ? `Rede: ~${b.solana.tps.toLocaleString("pt-BR")} transações por segundo` : `Network: ~${b.solana.tps.toLocaleString("en-US")} transactions per second`);
  const s = b.survival;
  if (s?.n) {
    const tp = (s.traded / s.n) * 100;
    const TP = num(tp, lang, tp < 10 ? 1 : 0);
    lines.push("");
    const N = num(s.n, lang);
    lines.push(L
      ? `🪦 Sobrevivência de ~7 dias: ${s.alive === 0 ? `nenhum dos ${N}` : `só ${s.alive} dos ${N}`} tokens lançados na Solana numa mesma hora, há quase uma semana, ${s.alive > 1 ? "têm" : "tem"} liquidez real hoje (≥ US$ 10 mil). Só ${TP}% negociaram nas últimas 24h.`
      : `🪦 ~7-day survival: ${s.alive === 0 ? `none of the ${N}` : `only ${s.alive} of the ${N}`} tokens launched on Solana in a single hour almost a week ago ${s.alive > 1 ? "have" : "has"} real liquidity today (≥ $10k). Just ${TP}% traded in the last 24h.`);
  }
  const lf = lifeLines(b.lifecycle, lang);
  if (lf) {
    const parts = [lf.half, lf.curve].filter(Boolean).join(" ");
    if (parts) lines.push(`⏳ ${parts}`);
    if (lf.headline) lines.push(`${lf.dir === "down" ? "📉" : lf.dir === "up" ? "📈" : "➖"} ${lf.headline}`);
  }
  const pf = b.programs?.programs?.find((p) => p.id === "pump-fun" && p.sampled);
  if (pf) lines.push(L ? `⚙️ Na rede, agora: ${pf.failedPct}% das transações que chamam o programa da Pump.fun falham.` : `⚙️ On the network right now: ${pf.failedPct}% of transactions calling the Pump.fun program fail.`);
  const g = b.movers?.gainers?.[0], l = b.movers?.losers?.[0], h = b.volume?.heating?.[0];
  if (g || l || h) lines.push("");
  if (g) lines.push(`🚀 ${L ? "Maior alta" : "Top gainer"}: $${g.symbol} ${pct(g.ch.h24, lang)}. ${firstReason(g, lang)}`.trim());
  if (l) lines.push(`📉 ${L ? "Maior queda" : "Top loser"}: $${l.symbol} ${pct(l.ch.h24, lang)}. ${firstReason(l, lang)}`.trim());
  if (h) lines.push(`🔥 ${L ? "Volume esquentando" : "Volume heating up"}: $${h.symbol}, ${T[lang].paceLabel(num(h.pace, lang, 1))}.`);
  const { best, worst } = sectorExtremes(b);
  if (best && worst) lines.push(`🧭 ${L ? "Setores" : "Sectors"}: ${best.name} ${pct(best.ch24, lang)} · ${worst.name} ${pct(worst.ch24, lang)}`);
  lines.push("");
  lines.push(L ? "Resumo completo, grátis: girosol.netlify.app" : "Full brief, free: girosol.netlify.app");
  lines.push("Data by CoinGecko API · by @jackmaster273");
  lines.push(L ? "Não é recomendação de investimento." : "Not financial advice.");
  return lines.join("\n");
}

/** Short variant that fits X's 280-character limit (no Premium needed). */
export function shortPostText(b, lang) {
  const L = lang === "pt";
  const s = b.survival;
  const lines = [];
  if (s?.n) {
    const N = num(s.n, lang);
    lines.push(L
      ? `🪦 Dos ${N} tokens lançados na Solana numa mesma hora há ~7 dias, ${s.alive === 0 ? "nenhum" : "só " + s.alive} ${s.alive > 1 ? "têm" : "tem"} liquidez real hoje.`
      : `🪦 Of ${N} tokens launched on Solana in a single hour ~7 days ago, ${s.alive === 0 ? "none" : "only " + s.alive} ${s.alive > 1 ? "have" : "has"} real liquidity today.`);
  }
  const lf = lifeLines(b.lifecycle, lang);
  if (lf?.half) lines.push(`⏳ ${lf.half}`);
  if (b.sol) lines.push(`SOL ${usd(b.sol.price, lang)} (${pct(b.sol.ch24, lang)})`);
  lines.push(L ? "Giro diário grátis: girosol.netlify.app" : "Free daily brief: girosol.netlify.app");
  lines.push("Data by CoinGecko API · @jackmaster273");
  let text = lines.join("\n");
  if ([...text].length > 280 && lf?.half) text = lines.filter((l) => !l.startsWith("⏳")).join("\n");
  return text;
}
