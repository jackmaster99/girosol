// Daily snapshots live in Netlify Blobs: one JSON per UTC day (the archive),
// plus the day's survival study (computed once a day, it is the expensive part).
import { getStore } from "@netlify/blobs";
import { buildMarket, buildSurvival, utcDate } from "./brief.mjs";

const STALE_MS = 30 * 60 * 1000;
const store = () => getStore({ name: "girosol", consistency: "strong" });

export async function getDay(date) {
  return store().get(`day/${date}`, { type: "json" });
}

export async function listDays() {
  const { blobs } = await store().list({ prefix: "day/" });
  return blobs.map((b) => b.key.slice(4)).sort().reverse();
}

/** Return today's brief, refreshing the market part if older than 30 minutes. */
export async function getOrRefreshToday({ force = false } = {}) {
  const s = store();
  const date = utcDate();
  const cached = await s.get(`day/${date}`, { type: "json" });
  if (!force && cached && Date.now() - Date.parse(cached.generatedAt) < STALE_MS) return { brief: cached, cache: "hit" };

  let survival = await s.get(`survival/${date}`, { type: "json" });
  let survivalErr = null;
  if (!survival) {
    try {
      survival = await buildSurvival();
      await s.setJSON(`survival/${date}`, survival);
    } catch (e) {
      survivalErr = String(e.message || e);
      survival = cached?.survival || null; // keep yesterday-style fallback if any
    }
  }
  try {
    const market = await buildMarket();
    if (survivalErr) market.errors.survival = survivalErr;
    const brief = {
      app: "GiroSOL", version: 1, date, generatedAt: new Date().toISOString(),
      ...market, survival, attribution: "Data by CoinGecko API",
    };
    await s.setJSON(`day/${date}`, brief);
    return { brief, cache: "miss" };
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
