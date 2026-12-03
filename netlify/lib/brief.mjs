// Builds GiroSOL's daily brief from CoinGecko API (+ Solana RPC) data.
// Every section is computed independently so one failing endpoint never blanks the page.
import { makeClient, pool } from "./cg.mjs";
import { solanaPulse } from "./solana.mjs";

const SOL_MINT = "So11111111111111111111111111111111111111112";
const QUOTES = new Set([
  SOL_MINT,
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", // USDC
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", // USDT
]);

// Launchpads sampled for the 7-day survival rate (GeckoTerminal DEX ids on Solana).
export const LAUNCHPADS = [
  { id: "pump-fun", name: "Pump.fun" },
  { id: "raydium-launchlab", name: "Raydium LaunchLab" },
  { id: "meteora-dbc", name: "Meteora DBC" },
  { id: "bags-fm", name: "Bags" },
  { id: "moonshot", name: "Moonshot" },
];
// Four 2-hour windows spread across the day that ended 7 days ago.
const WINDOWS = [[168, 170], [174, 176], [180, 182], [186, 188]];
export const ALIVE_RESERVE_USD = 10000;
export const ALIVE_VOLUME_USD = 1000;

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
export const clean = (v) => {
  if (v === null || v === undefined) return v;
  const s = String(v).replace(CTRL, "").trim().slice(0, 40);
  return SLUR.test(s) ? null : s;
};
const num = (v) => (v === null || v === undefined || v === "" ? null : Number(v));
const tokId = (rel) => (rel?.data?.id || "").replace(/^solana_/, "");
export const utcDate = (d = new Date()) => d.toISOString().slice(0, 10);

function normPool(p, inc) {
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
    spoofed: /[\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/.test(String(t.symbol || "") + String(t.name || "")),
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

function includedMap(json) {
  const m = new Map();
  for (const i of json?.included || []) m.set(i.id, i);
  return m;
}

function poolsFrom(json) {
  const inc = includedMap(json);
  return (json?.data || []).map((p) => normPool(p, inc));
}

const MAJORS = new Set(["BTC","WBTC","ETH","WETH","SOL","WSOL","USDC","USDT","ZEC","XRP","BNB","DOGE","TRX","ADA","SUI","LINK"]);
const LOOKALIKE = /[\u0370-\u03FF\u0400-\u04FF\u0530-\u058F\u13A0-\u13FF\u202A-\u202E\u2066-\u2069]/;
/** Drop likely copycats (lookalike letters, or a major ticker with no CoinGecko listing). */
export function suspicious(p) {
  if (p.spoofed) return true;
  const sym = String(p.symbol || "");
  if (LOOKALIKE.test(sym) || LOOKALIKE.test(String(p.tokenName || ""))) return true;
  if (MAJORS.has(sym.toUpperCase()) && !p.coingeckoId) return true;
  return false;
}
const isStable = (p) => /USD|EUR|BRL/i.test(String(p.symbol || "")) && Math.abs(p.ch.h24 ?? 0) < 2;

function dedupeByToken(list) {
  const seen = new Set();
  return list.filter((p) => (seen.has(p.token) ? false : (seen.add(p.token), true)));
}

/** Plain-language reason codes; the browser turns them into PT or EN sentences. */
function reasons(p, ctx) {
  const out = [];
  const ins = ctx.insightFor(p.coingeckoId);
  if (ins) out.push({ code: "insight", title: ins.title, postedAt: ins.posted_at });
  if (p.ageHours !== null && p.ageHours < 72) out.push({ code: "new", hours: p.ageHours });
  if (p.vol.h24 && p.vol.h1 !== null && p.vol.h24 > 50000) {
    const pace = (p.vol.h1 * 24) / p.vol.h24;
    if (pace >= 2) out.push({ code: "heating", x: +pace.toFixed(1) });
    else if (pace <= 0.25) out.push({ code: "cooling", x: +pace.toFixed(2) });
  }
  if (p.reserve && p.vol.h24 && p.vol.h24 / p.reserve >= 3) out.push({ code: "thin", x: +(p.vol.h24 / p.reserve).toFixed(1) });
  if (p.buyers && p.sellers) {
    const r = p.buyers / p.sellers;
    if (r >= 1.3) out.push({ code: "buyers", x: +r.toFixed(2), buyers: p.buyers, sellers: p.sellers });
    else if (r <= 0.77) out.push({ code: "sellers", x: +r.toFixed(2), buyers: p.buyers, sellers: p.sellers });
  }
  const s = ctx.sol24;
  if (s !== null && Math.abs(s) >= 4 && p.ch.h24 !== null && Math.sign(s) === Math.sign(p.ch.h24) && Math.abs(p.ch.h24) <= Math.abs(s) * 3)
    out.push({ code: "solBeta", sol: +s.toFixed(1) });
  if (!out.length) out.push({ code: "noClearCause" });
  return out.slice(0, 3);
}

async function section(errors, name, fn) {
  try { return await fn(); } catch (e) { errors[name] = String(e.message || e); return null; }
}

/** Market part of the brief: ~9 CoinGecko calls + 2 Solana RPC calls. */
export async function buildMarket(env = process.env) {
  const { get, calls } = makeClient(env);
  const errors = {};
  const mf = (q, label) => get(`/onchain/pools/megafilter?networks=solana&include=base_token,quote_token,dex&${q}`, { label, doc: "pools-megafilter" });

  const [solM, glob, trendJ, gainJ, loseJ, volJ, newJ, cats, insights, pulse] = await Promise.all([
    section(errors, "sol", () => get("/coins/markets?vs_currency=usd&ids=solana&price_change_percentage=24h,7d", { label: "/coins/markets", doc: "coins-markets" })),
    section(errors, "global", () => get("/global", { label: "/global", doc: "crypto-global" })),
    section(errors, "trending", () => get("/onchain/networks/solana/trending_pools?include=base_token,quote_token,dex&duration=24h", { label: "/onchain/networks/solana/trending_pools", doc: "trending-pools-network" })),
    section(errors, "gainers", () => mf("sort=h24_price_change_percentage_desc&reserve_in_usd_min=100000&h24_volume_usd_min=100000&pool_created_hour_min=72", "/onchain/pools/megafilter (gainers)")),
    section(errors, "losers", () => mf("sort=h24_price_change_percentage_asc&reserve_in_usd_min=100000&h24_volume_usd_min=100000&pool_created_hour_min=72", "/onchain/pools/megafilter (losers)")),
    section(errors, "volume", () => mf("sort=h24_volume_usd_desc&reserve_in_usd_min=250000", "/onchain/pools/megafilter (volume)")),
    section(errors, "newNotable", () => mf("sort=h24_volume_usd_desc&pool_created_hour_max=24&reserve_in_usd_min=20000", "/onchain/pools/megafilter (new pools)")),
    section(errors, "sectors", () => get("/coins/categories", { label: "/coins/categories", doc: "coins-categories" })),
    section(errors, "insights", () => get("/insights?per_page=20", { label: "/insights", doc: "insights" })),
    section(errors, "solana", () => solanaPulse(env)),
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
  const used = new Map();
  const ctx = {
    sol24: sol?.ch24 ?? null,
    insightFor(id) {
      if (!id) return null;
      const hit = insightList.find((i) => (i.related_coin_ids || []).includes(id));
      if (hit) used.set(hit.title, hit);
      return hit || null;
    },
  };
  const withReasons = (list, n) => dedupeByToken(list.filter((p) => !suspicious(p))).slice(0, n).map((p) => ({ ...p, reasons: reasons(p, ctx) }));

  const volPools = poolsFrom(volJ);
  const paced = dedupeByToken(volPools.filter((p) => !suspicious(p) && !isStable(p)))
    .filter((p) => p.vol.h24 > 0 && p.vol.h1 !== null)
    .map((p) => ({ ...p, pace: +((p.vol.h1 * 24) / p.vol.h24).toFixed(2) }));
  const volume = volJ ? {
    top20VolumeUsd: volPools.reduce((a, p) => a + (p.vol.h24 || 0), 0),
    heating: paced.filter((p) => p.pace >= 1.5).sort((a, b) => b.pace - a.pace).slice(0, 3).map((p) => ({ ...p, reasons: reasons(p, ctx) })),
    cooling: paced.filter((p) => p.pace <= 0.5).sort((a, b) => a.pace - b.pace).slice(0, 3).map((p) => ({ ...p, reasons: reasons(p, ctx) })),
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
    movers: { gainers: gainJ ? withReasons(poolsFrom(gainJ), 5) : null, losers: loseJ ? withReasons(poolsFrom(loseJ), 5) : null },
    trending: trendJ ? withReasons(poolsFrom(trendJ), 6) : null,
    newNotable: newJ ? withReasons(poolsFrom(newJ), 5) : null,
    volume, sectors,
    insightsUsed: [...used.values()].map((i) => ({ title: i.title, related: i.related_coin_ids, postedAt: i.posted_at })),
    calls, errors,
  };
}

/** 7-day launchpad survival: ~20 megafilter calls + ~10 token batch calls. Run once a day. */
export async function buildSurvival(env = process.env) {
  const { get, calls } = makeClient(env);
  const jobs = [];
  for (const lp of LAUNCHPADS) for (const [min, max] of WINDOWS) jobs.push({ lp, min, max });
  const cohort = (lp, min, max, page) =>
    get(`/onchain/pools/megafilter?networks=solana&dexes=${lp.id}&pool_created_hour_min=${min}&pool_created_hour_max=${max}&sort=pool_created_at_desc&page=${page}`,
      { label: "/onchain/pools/megafilter (launch cohort)", doc: "pools-megafilter" });
  // Page 2 only when page 1 is full, so busy launchpads get a bigger sample.
  const res = await pool(jobs, 6, async ({ lp, min, max }) => {
    const p1 = await cohort(lp, min, max, 1);
    if ((p1?.data || []).length < 20) return p1;
    const p2 = await cohort(lp, min, max, 2).catch(() => null);
    return { data: [...(p1.data || []), ...(p2?.data || [])] };
  });

  const perDex = new Map(LAUNCHPADS.map((l) => [l.id, new Map()]));
  let failed = 0;
  res.forEach((r, i) => {
    if (!r.ok) { failed++; return; }
    for (const p of r.value?.data || []) {
      let base = tokId(p.relationships?.base_token), quote = tokId(p.relationships?.quote_token);
      if (QUOTES.has(base) && !QUOTES.has(quote)) [base, quote] = [quote, base];
      if (!base || QUOTES.has(base)) continue;
      perDex.get(jobs[i].lp.id).set(base, p.attributes?.pool_created_at || null);
    }
  });
  if (failed === jobs.length) throw new Error("survival: all cohort calls failed");

  const all = [...new Set([...perDex.values()].flatMap((m) => [...m.keys()]))];
  const batches = [];
  for (let i = 0; i < all.length; i += 30) batches.push(all.slice(i, i + 30));
  const tokRes = await pool(batches, 5, (b) =>
    get(`/onchain/networks/solana/tokens/multi/${b.join(",")}`, { label: "/onchain/networks/solana/tokens/multi/{addresses}", doc: "tokens-data-contract-addresses" }));
  const info = new Map();
  for (const r of tokRes) if (r.ok) for (const t of r.value?.data || []) info.set(t.attributes?.address, t.attributes);

  const dexes = LAUNCHPADS.map((lp) => {
    const toks = [...perDex.get(lp.id).keys()].filter((a) => info.has(a));
    let alive = 0, graduated = 0, dead = 0, traded = 0;
    const reserves = [];
    let best = null;
    for (const a of toks) {
      const t = info.get(a);
      const res = num(t.total_reserve_in_usd) || 0;
      const vol = num(t.volume_usd?.h24) || 0;
      reserves.push(res);
      if (res >= ALIVE_RESERVE_USD && vol >= ALIVE_VOLUME_USD) alive++;
      if (t.launchpad_details?.completed) graduated++;
      if (vol === 0) dead++; else traded++;
      const spoof = /[\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/.test(String(t.symbol || "") + String(t.name || "")) || LOOKALIKE.test(String(t.symbol || ""));
      if (!spoof && clean(t.symbol) && (!best || res > best.reserve)) best = { symbol: clean(t.symbol), token: a, reserve: res, vol24: vol };
    }
    reserves.sort((x, y) => x - y);
    const n = toks.length;
    return {
      id: lp.id, name: lp.name, n, alive, graduated, dead,
      alivePct: n ? +((alive / n) * 100).toFixed(1) : null,
      graduatedPct: n ? +((graduated / n) * 100).toFixed(1) : null,
      deadPct: n ? +((dead / n) * 100).toFixed(1) : null,
      traded, smallSample: n < 20,
      medianReserve: n ? reserves[Math.floor(n / 2)] : null,
      best: best && best.reserve >= ALIVE_RESERVE_USD ? best : null,
    };
  });
  const n = dexes.reduce((a, d) => a + d.n, 0);
  const alive = dexes.reduce((a, d) => a + d.alive, 0);
  const now = Date.now();
  return {
    n, alive, alivePct: n ? +((alive / n) * 100).toFixed(1) : null,
    dead: dexes.reduce((a, d) => a + d.dead, 0),
    dexes: dexes.filter((d) => d.n > 0),
    cohort: { from: new Date(now - 192 * 36e5).toISOString(), to: new Date(now - 168 * 36e5).toISOString(), windowsHoursAgo: WINDOWS },
    rule: { reserveUsd: ALIVE_RESERVE_USD, volume24hUsd: ALIVE_VOLUME_USD },
    computedAt: new Date().toISOString(),
    calls,
  };
}

export async function buildBrief(env = process.env, { survival } = {}) {
  const market = await buildMarket(env);
  let surv = survival || null;
  if (!surv) {
    try { surv = await buildSurvival(env); } catch (e) { market.errors.survival = String(e.message || e); }
  }
  return {
    app: "GiroSOL", version: 1,
    date: utcDate(), generatedAt: new Date().toISOString(),
    ...market,
    survival: surv,
    attribution: "Data by CoinGecko API",
  };
}
