// Daily snapshots live in Netlify Blobs: one JSON per UTC day (the archive),
// plus the day's survival study (computed once a day, it is the expensive part).
import { getStore } from "@netlify/blobs";
import { buildMarket, buildSurvival, utcDate } from "./brief.mjs";

const STALE_MS = 30 * 60 * 1000;
const store = () => getStore({ name: "girosol", consistency: "strong" });

// brief field each market section feeds, used to keep the last good value when one call fails
const SECTION_FIELDS = { sol: ["sol"], global: ["global"], trending: ["trending"], gainers: ["movers", "gainers"], losers: ["movers", "losers"], volume: ["volume"], newNotable: ["newNotable"], sectors: ["sectors"], solana: ["solana"] };
const MAX_SECTION_ERRORS = 4; // more than this = the API is down or the key is wrong: never replace a good snapshot

export async function getDay(date) {
  return store().get(`day/${date}`, { type: "json" });
}

export async function listDays() {
  const { blobs } = await store().list({ prefix: "day/" });
  return blobs.map((b) => b.key.slice(4)).sort().reverse();
}

/** Fill sections that failed this time with the last good value from today's earlier snapshot. */
export function mergeFailed(market, cached) {
  if (!cached) return market;
  for (const name of Object.keys(market.errors || {})) {
    const path = SECTION_FIELDS[name];
    if (!path) continue;
    const prev = path.length === 1 ? cached[path[0]] : cached[path[0]]?.[path[1]];
    if (prev == null) continue;
    if (path.length === 1) market[path[0]] = prev;
    else market[path[0]] = { ...(market[path[0]] || {}), [path[1]]: prev };
    market.errors[name] += " (showing earlier value from today)";
  }
  return market;
}

/** Return today's brief, refreshing the market part if older than 30 minutes. */
export async function getOrRefreshToday({ force = false } = {}) {
  const s = store();
  const date = utcDate();
  const cached = await s.get(`day/${date}`, { type: "json" });
  if (!force && cached && Date.now() - Date.parse(cached.generatedAt) < STALE_MS) return { brief: cached, cache: "hit" };

  const T0 = Date.now(); const timing = {};
  const survivalCached = await s.get(`survival/${date}`, { type: "json" });
  timing.blobsRead = Date.now() - T0;
  let survivalErr = null;
  // Market and survival are independent: run them together so a cold start stays fast.
  const timed = async (name, fn) => { const t = Date.now(); try { return await fn(); } finally { timing[name] = Date.now() - t; } };
  const [marketRes, survRes] = await Promise.allSettled([
    timed("market", () => buildMarket()),
    survivalCached ? Promise.resolve(survivalCached) : timed("survival", () => buildSurvival()),
  ]);

  let survival = survivalCached;
  if (!survivalCached) {
    if (survRes.status === "fulfilled") {
      survival = survRes.value;
      await s.setJSON(`survival/${date}`, survival);
    } else {
      survivalErr = String(survRes.reason?.message || survRes.reason);
      survival = cached?.survival || null;
    }
  }

  try {
    if (marketRes.status === "rejected") throw marketRes.reason;
    const market = mergeFailed(marketRes.value, cached);
    const failedNow = Object.keys(marketRes.value.errors || {}).length;
    if (failedNow > MAX_SECTION_ERRORS) throw new Error(`CoinGecko API unavailable (${failedNow} sections failed)`);
    if (survivalErr) market.errors.survival = survivalErr;
    const brief = {
      app: "GiroSOL", version: 1, date, generatedAt: new Date().toISOString(),
      ...market, survival, attribution: "Data by CoinGecko API",
    };
    const tw = Date.now();
    await s.setJSON(`day/${date}`, brief);
    timing.blobsWrite = Date.now() - tw; timing.total = Date.now() - T0;
    return { brief, cache: "miss", timing };
  } catch (e) {
    if (cached) return { brief: cached, cache: "stale", error: String(e.message || e) };
    // Fall back to the most recent archived day so the page is never empty.
    const days = await listDays();
    for (const d of days) {
      const b = await s.get(`day/${d}`, { type: "json" });
      if (b) return { brief: b, cache: "fallback", error: String(e.message || e) };
    }
    throw e;
  }
}
