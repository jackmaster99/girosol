// Builds GiroSOL's daily brief from CoinGecko API (+ Solana RPC) data.
// Every section is computed independently so one failing endpoint never blanks the page.
import { makeClient, pool } from "./cg.mjs";
import { solanaPulse, programActivity } from "./solana.mjs";

const SOL_MINT = "So11111111111111111111111111111111111111112";
export const QUOTES = new Set([
  SOL_MINT,
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", // USDC
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", // USDT
]);

// Sectors for the rotation panel: Solana-native ones first, then global narratives.
const SECTORS = [
  ["solana-meme-coins", "solana"], ["pump-fun", "solana"], ["letsbonk-fun-ecosystem", "solana"],
  ["bagsapp-ecosystem", "solana"], ["believe-app-ecosystem", "solana"], ["moonshot-ecosystem", "solana"],
  ["ai-agents", "global"], ["depin", "global"], ["real-world-assets-rwa", "global"],
  ["decentralized-finance-defi", "global"], ["liquid-staking", "global"], ["payment-solutions", "global"],
  ["gaming", "global"], ["meme-token", "global"],
];

// Strip bidi/invisible control characters that scam tokens use to spoof names.
const CTRL = /[\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g;
const SLUR = /n[i1!]gg|f[a@]gg|r[e3]tard|k[i1]ke|ch[i1]nk/i;
export const SPOOF = /[\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/;
export const clean = (v) => {
  if (v === null || v === undefined) return v;
  const s = String(v).replace(CTRL, "").trim().slice(0, 40);
  return SLUR.test(s) ? null : s;
};
export const num = (v) => (v === null || v === undefined || v === "" ? null : Number(v));
export const tokId = (rel) => (rel?.data?.id || "").replace(/^solana_/, "");
export const utcDate = (d = new Date()) => d.toISOString().slice(0, 10);

export function normPool(p, inc) {
  const a = p.attributes || {};
  const r = p.relationships || {};
  let base = tokId(r.base_token), quote = tokId(r.quote_token);
  if (QUOTES.has(base) && !QUOTES.has(quote)) [base, quote] = [quote, base];
  const t = inc.get("solana_" + base)?.attributes || {};
  const tx = a.transactions?.h24 || {};
  const created = a.pool_created_at ? Date.parse(a.pool_created_at) : null;
  return {
    pool: a.address,
    name: a.name,
    symbol: clean(t.symbol || (a.name || "").split(" / ")[0]) || "?",
    tokenName: clean(t.name) || null,
    spoofed: SPOOF.test(String(t.symbol || "") + String(t.name || "")),
    token: base,
    coingeckoId: t.coingecko_coin_id || null,
    dex: r.dex?.data?.id || null,
    createdAt: a.pool_created_at || null,
    ageHours: created ? Math.round((Date.now() - created) / 36e5) : null,
    priceUsd: num(a.base_token_price_usd),
    ch: { h1: num(a.price_change_percentage?.h1), h6: num(a.price_change_percentage?.h6), h24: num(a.price_change_percentage?.h24) },
    vol: { h1: num(a.volume_usd?.h1), h6: num(a.volume_usd?.h6), h24: num(a.volume_usd?.h24) },
    reserve: num(a.reserve_in_usd),
    fdv: num(a.fdv_usd),
    buyers: tx.buyers ?? null, sellers: tx.sellers ?? null, buys: tx.buys ?? null, sells: tx.sells ?? null,
  };
}

export function includedMap(json) {
  const m = new Map();
  for (const i of json?.included || []) m.set(i.id, i);
  return m;
}

function poolsFrom(json) {
  const inc = includedMap(json);
  return (json?.data || []).map((p) => normPool(p, inc));
}

const MAJORS = new Set(["BTC","WBTC","ETH","WETH","SOL","WSOL","USDC","USDT","ZEC","XRP","BNB","DOGE","TRX","ADA","SUI","LINK"]);
export const LOOKALIKE = /[\u0370-\u03FF\u0400-\u04FF\u0530-\u058F\u13A0-\u13FF\u202A-\u202E\u2066-\u2069]/;
/** Drop likely copycats (lookalike letters, or a major ticker with no CoinGecko listing). */
export function suspicious(p) {
  if (p.spoofed) return true;
  const sym = String(p.symbol || "");
  if (LOOKALIKE.test(sym) || LOOKALIKE.test(String(p.tokenName || ""))) return true;
  if (MAJORS.has(sym.toUpperCase()) && !p.coingeckoId) return true;
  return false;
}
const BRIDGED = new Set(["BTC","WBTC","CBBTC","TBTC","ETH","WETH","ZEC","XRP","HYPE","BNB","DOGE","TRX","ADA","SUI","LINK","XMR","LTC","AVAX"]);
const STABLE_RE = /USD|EUR|DAI/i;
export const isStableLike = (p) => STABLE_RE.test(String(p.symbol || "")) && p.priceUsd > 0.7 && p.priceUsd < 1.3;
/** Pools that make sense to rank as "tokens": no SOL/USDC/USDT as the subject, no fake mega-liquidity, no spoofed names. */
export const usable = (p) => !suspicious(p) && !QUOTES.has(p.token) && !(p.reserve > 1e9);
const isStable = (p) => /USD|EUR|BRL/i.test(String(p.symbol || "")) && Math.abs(p.ch.h24 ?? 0) < 2;

function dedupeByToken(list) {
  const seen = new Set();
  return list.filter((p) => (seen.has(p.token) ? false : (seen.add(p.token), true)));
}

/** Daily OHLCV of a pool -> how today compares with the 7 days before it. */
export function ohlcvStats(list, p) {
  // list: [[ts, o, h, l, c, v], ...] newest first; list[0] is today's (partial) UTC day
  if (!Array.isArray(list) || list.length < 4) return null;
  const prior = list.slice(1, 8);
  const avgVol = prior.reduce((a, r) => a + (r[5] || 0), 0) / prior.length;
  const high = Math.max(...prior.map((r) => r[2])), low = Math.min(...prior.map((r) => r[3]));
  const weekAgo = prior[prior.length - 1]?.[4];
  const price = p.priceUsd;
  return {
    days: prior.length,
    avgVol: avgVol || null,
    volX: avgVol > 0 && p.vol.h24 ? +(p.vol.h24 / avgVol).toFixed(1) : null,
    high7: high, low7: low,
    weekCh: weekAgo && price ? +(((price - weekAgo) / weekAgo) * 100).toFixed(1) : null,
    aboveHigh: price != null && prior.length >= 5 && price > high,
    belowLow: price != null && prior.length >= 5 && price < low,
  };
}

/** Plain-language reason codes, strongest evidence first; the browser turns them into PT or EN sentences. */
export function reasons(p, ctx) {
  const out = [];
  const news = ctx.newsFor?.(p.coingeckoId);
  if (news) out.push({ code: "news", title: news.title, source: news.source || null, url: news.url || null });
  const ins = ctx.insightFor(p.coingeckoId);
  if (ins) out.push({ code: "insight", title: ins.title, postedAt: ins.posted_at });
  // A stablecoin away from $1 is the only story that matters for it.
  if (isStableLike(p)) {
    if (Math.abs(p.ch.h24 ?? 0) >= 2 || Math.abs(1 - p.priceUsd) >= 0.03) out.push({ code: "depeg", price: p.priceUsd });
    return out.length ? out.slice(0, 3) : [{ code: "noClearCause" }];
  }
  const o = ctx.ohlcvFor?.(p.pool);
  if (o?.volX != null && o.avgVol >= 5000) {
    if (o.volX >= 3) out.push({ code: "volSpike", x: o.volX, avg: o.avgVol });
    else if (o.volX <= 0.5 && Math.abs(p.ch.h24 ?? 0) >= 10) out.push({ code: "volLow", x: o.volX, avg: o.avgVol });
  }
  if (o?.aboveHigh && (p.ch.h24 ?? 0) > 0) out.push({ code: "high7", level: o.high7 });
  else if (o?.belowLow && (p.ch.h24 ?? 0) < 0) out.push({ code: "low7", level: o.low7 });
  // Buyer/seller balance needs enough wallets to mean anything.
  if (p.buyers && p.sellers && p.buyers + p.sellers >= 60) {
    const r = p.buyers / p.sellers;
    if (r >= 1.3) out.push({ code: "buyers", x: +r.toFixed(2), buyers: p.buyers, sellers: p.sellers });
    else if (r <= 0.77) out.push({ code: "sellers", x: +r.toFixed(2), buyers: p.buyers, sellers: p.sellers });
  }
  if (p.vol.h24 && p.vol.h1 !== null && p.vol.h24 > 50000) {
    const pace = (p.vol.h1 * 24) / p.vol.h24;
    if (pace >= 2) out.push({ code: "heating", x: +pace.toFixed(1) });
    else if (pace <= 0.25) out.push({ code: "cooling", x: +pace.toFixed(2) });
  }
  // Only flag thin liquidity where it is really thin: small pool AND volume far above its size.
  if (p.reserve && p.reserve < 500000 && p.vol.h24 && p.vol.h24 / p.reserve >= 10) out.push({ code: "thin", x: +(p.vol.h24 / p.reserve).toFixed(1), reserve: p.reserve });
  if (p.ageHours !== null && p.ageHours < 72) out.push({ code: "new", hours: p.ageHours });
  // "Moved with SOL" only for SOL-native tokens, never for BTC/ETH-linked or bridged assets.
  const s = ctx.sol24;
  if (!BRIDGED.has(String(p.symbol).toUpperCase()) && !/xstock|tokenized/i.test(String(p.tokenName || "")) && s !== null && Math.abs(s) >= 4 && p.ch.h24 !== null && Math.sign(s) === Math.sign(p.ch.h24) && Math.abs(p.ch.h24) <= Math.abs(s) * 3)
    out.push({ code: "solBeta", sol: +s.toFixed(1) });
  // Week context goes last: it frames the move but is not a cause.
  if (o?.weekCh != null && Math.abs(o.weekCh) >= 15 && o.days >= 6) out.push({ code: "week", ch: o.weekCh });
  if (!out.length) out.push({ code: "noClearCause" });
  return out.slice(0, 3);
}

/** Match CoinGecko news/insights to a token, also for bridged versions (e.g. bridged ZEC on Solana -> zcash). */
export function relatedMatch(related, id) {
  if (!id) return false;
  return (related || []).some((r) => r === id || (r && /bridged|wrapped|wormhole/.test(id) && id.split("-").includes(r)));
}

async function section(errors, name, fn) {
  try { return await fn(); } catch (e) { errors[name] = String(e.message || e); return null; }
}

/** Market part of the brief: ~11 CoinGecko calls + up to 16 OHLCV calls for the movers + Solana RPC. */
export async function buildMarket(env = process.env) {
  const { get, calls } = makeClient(env);
  const errors = {};
  const mf = (q, label) => get(`/onchain/pools/megafilter?networks=solana&include=base_token,quote_token,dex&${q}`, { label, doc: "pools-megafilter" });

  const [solM, glob, trendJ, gainJ, loseJ, volJ, newJ, cats, insights, pulse, newsJ, programs] = await Promise.all([
    section(errors, "sol", () => get("/coins/markets?vs_currency=usd&ids=solana&price_change_percentage=24h,7d", { label: "/coins/markets", doc: "coins-markets" })),
    section(errors, "global", () => get("/global", { label: "/global", doc: "crypto-global" })),
    section(errors, "trending", () => get("/onchain/networks/solana/trending_pools?include=base_token,quote_token,dex&duration=24h", { label: "/onchain/networks/solana/trending_pools", doc: "trending-pools-network" })),
    section(errors, "gainers", () => mf("sort=h24_price_change_percentage_desc&reserve_in_usd_min=150000&h24_volume_usd_min=150000&pool_created_hour_min=72&checks=on_coingecko", "/onchain/pools/megafilter (gainers)")),
    section(errors, "losers", () => mf("sort=h24_price_change_percentage_asc&reserve_in_usd_min=150000&h24_volume_usd_min=150000&pool_created_hour_min=72&checks=on_coingecko", "/onchain/pools/megafilter (losers)")),
    section(errors, "volume", () => mf("sort=h24_volume_usd_desc&reserve_in_usd_min=250000", "/onchain/pools/megafilter (volume)")),
    section(errors, "newNotable", () => mf("sort=h24_volume_usd_desc&pool_created_hour_max=24&reserve_in_usd_min=20000", "/onchain/pools/megafilter (new pools)")),
    section(errors, "sectors", () => get("/coins/categories", { label: "/coins/categories", doc: "coins-categories" })),
    section(errors, "insights", () => get("/insights?per_page=20", { label: "/insights", doc: "insights" })),
    section(errors, "solana", () => solanaPulse(env)),
    section(errors, "news", () => get("/news?per_page=20", { label: "/news", doc: "news" })),
    section(errors, "programs", () => programActivity(env)),
  ]);

  const s = Array.isArray(solM) ? solM[0] : null;
  const sol = s ? {
    price: s.current_price, ch24: s.price_change_percentage_24h_in_currency ?? s.price_change_percentage_24h,
    ch7d: s.price_change_percentage_7d_in_currency ?? null, mcap: s.market_cap, vol24: s.total_volume,
    high24: s.high_24h, low24: s.low_24h, rank: s.market_cap_rank,
  } : null;
  const g = glob?.data;
  const global = g ? {
    mcap: g.total_market_cap?.usd, mcapCh24: g.market_cap_change_percentage_24h_usd,
    vol: g.total_volume?.usd, solDominance: g.market_cap_percentage?.sol ?? null,
  } : null;

  const insightList = Array.isArray(insights) ? insights : [];
  const newsList = Array.isArray(newsJ) ? newsJ : Array.isArray(newsJ?.data) ? newsJ.data : [];
  const used = new Map();
  const ohlcv = new Map();
  const ctx = {
    sol24: sol?.ch24 ?? null,
    insightFor(id) {
      const hit = id ? insightList.find((i) => relatedMatch(i.related_coin_ids, id)) : null;
      if (hit) used.set(hit.title, hit);
      return hit || null;
    },
    newsFor(id) {
      // Prefer stories where this coin is the main subject (listed first), then the most recent.
      const hits = id ? newsList.filter((i) => relatedMatch(i.related_coin_ids, id)) : [];
      const rank = (i) => (i.related_coin_ids || []).findIndex((r) => relatedMatch([r], id));
      const hit = hits.sort((a, z) => rank(a) - rank(z))[0] || null;
      const title = String(hit?.title || "").replace(CTRL, "").trim().slice(0, 160);
      return hit && title && !SLUR.test(title) ? { title, source: hit.news_site || hit.source_name || hit.author || null, url: hit.url || null } : null;
    },
    ohlcvFor: (pool) => ohlcv.get(pool) || null,
  };
  const pick = (list, n) => dedupeByToken(list.filter(usable)).slice(0, n);
  const lists = {
    gainers: gainJ ? pick(poolsFrom(gainJ), 5) : null,
    losers: loseJ ? pick(poolsFrom(loseJ), 5) : null,
    trending: trendJ ? pick(poolsFrom(trendJ), 6) : null,
    newNotable: newJ ? pick(poolsFrom(newJ), 5) : null,
  };
  // Daily candles for the movers (pools older than 3 days): volume vs the 7 days before, 7-day high/low.
  const forOhlcv = [...new Set([...(lists.gainers || []), ...(lists.losers || []), ...(lists.trending || [])].filter((p) => (p.ageHours ?? 0) >= 72).map((p) => p.pool))].slice(0, 16);
  const byPool = new Map([...(lists.gainers || []), ...(lists.losers || []), ...(lists.trending || [])].map((p) => [p.pool, p]));
  const oh = await pool(forOhlcv, 8, (addr) => get(`/onchain/networks/solana/pools/${addr}/ohlcv/day?limit=8&currency=usd`, { label: "/onchain/networks/solana/pools/{pool}/ohlcv/day", doc: "pool-ohlcv-contract-address" }));
  oh.forEach((r, i) => { if (r.ok) { const st = ohlcvStats(r.value?.data?.attributes?.ohlcv_list, byPool.get(forOhlcv[i])); if (st) ohlcv.set(forOhlcv[i], st); } });
  const withReasons = (list) => (list ? list.map((p) => ({ ...p, week: ohlcv.get(p.pool)?.weekCh ?? null, reasons: reasons(p, ctx) })) : null);

  const volPools = poolsFrom(volJ);
  const paced = dedupeByToken(volPools.filter((p) => usable(p) && !isStable(p)))
    .filter((p) => p.vol.h24 > 0 && p.vol.h1 !== null)
    .map((p) => ({ ...p, pace: +((p.vol.h1 * 24) / p.vol.h24).toFixed(2) }));
  const volume = volJ ? {
    top20VolumeUsd: volPools.reduce((a, p) => a + (p.vol.h24 || 0), 0),
    heating: withReasons(paced.filter((p) => p.pace >= 1.5).sort((a, b) => b.pace - a.pace).slice(0, 3)),
    cooling: withReasons(paced.filter((p) => p.pace <= 0.5).sort((a, b) => a.pace - b.pace).slice(0, 3)),
    leaders: paced.slice(0, 5),
  } : null;

  const byId = new Map((Array.isArray(cats) ? cats : []).map((c) => [c.id, c]));
  const sectors = Array.isArray(cats) ? SECTORS.map(([id, scope]) => {
    const c = byId.get(id);
    if (!c || !c.market_cap) return null;
    return { id, scope, name: c.name, mcap: c.market_cap, ch24: c.market_cap_change_24h, vol24: c.volume_24h, top3: c.top_3_coins_id || [] };
  }).filter(Boolean) : null;

  if (sol && insightList.length) {
    const solIns = insightList.find((i) => (i.related_coin_ids || []).some((x) => x === "solana" || x === "wrapped-solana"));
    if (solIns) { sol.insight = { title: solIns.title, description: solIns.description, postedAt: solIns.posted_at }; used.set(solIns.title, solIns); }
  }

  return {
    sol, global, solana: pulse,
    programs,
    movers: { gainers: withReasons(lists.gainers), losers: withReasons(lists.losers) },
    trending: withReasons(lists.trending),
    newNotable: withReasons(lists.newNotable),
    volume, sectors,
    insightsUsed: [...used.values()].map((i) => ({ title: i.title, related: i.related_coin_ids, postedAt: i.posted_at })),
    calls, errors,
  };
}
