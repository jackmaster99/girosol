// Netlify Blobs layout:
//   day/YYYY-MM-DD   the day's brief (the public archive)
//   life/YYYY-MM-DD  the day's launchpad lifecycle census (built in steps by a scheduled function)
import { getStore } from "@netlify/blobs";
import { buildMarket, utcDate } from "./brief.mjs";
import { lifecycleStep, newLifeState, lifeDone, summarizeLifecycle, survivalFrom, lifeHistoryEntry } from "./lifecycle.mjs";

const STALE_MS = 60 * 60 * 1000; // market part refreshes at most once an hour
const store = () => getStore({ name: "girosol", consistency: "strong" });

// brief field each market section feeds, used to keep the last good value when one call fails
const SECTION_FIELDS = { sol: ["sol"], global: ["global"], trending: ["trending"], gainers: ["movers", "gainers"], losers: ["movers", "losers"], volume: ["volume"], newNotable: ["newNotable"], sectors: ["sectors"], solana: ["solana"], programs: ["programs"] };
const MAX_SECTION_ERRORS = 5; // more than this = the API is down or the key is wrong: never replace a good snapshot

export async function getDay(date) {
  return store().get(`day/${date}`, { type: "json" });
}

export async function listDays() {
  const { blobs } = await store().list({ prefix: "day/" });
  return blobs.map((b) => b.key.slice(4)).sort().reverse();
}

const dayShift = (date, n) => new Date(Date.parse(date + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);

/** Today's census if complete, else the most recent complete one (looks back 3 days), plus up to 14 days of history. */
export async function loadLifecycle(date = utcDate()) {
  const s = store();
  const dates = Array.from({ length: 15 }, (_, i) => dayShift(date, -i));
  const lives = await Promise.all(dates.map((d) => s.get(`life/${d}`, { type: "json" }).catch(() => null)));
  const done = lives.filter((l) => l && lifeDone(l));
  const current = done.find((l) => dates.indexOf(l.date) <= 3) || null;
  if (!current) return { survival: null, lifecycle: null };
  const history = done.filter((l) => l.date < current.date).map(lifeHistoryEntry).filter(Boolean);
  const lifecycle = summarizeLifecycle(current, history);
  return { survival: survivalFrom(current), lifecycle: lifecycle && { ...lifecycle, date: current.date } };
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

/** Return today's brief, refreshing the market part if older than an hour. Never runs the census inline. */
export async function getOrRefreshToday({ force = false } = {}) {
  const s = store();
  const date = utcDate();
  const cached = await s.get(`day/${date}`, { type: "json" });
  if (!force && cached && Date.now() - Date.parse(cached.generatedAt) < STALE_MS) return { brief: cached, cache: "hit" };

  const T0 = Date.now(); const timing = {};
  const timed = async (name, fn) => { const t = Date.now(); try { return await fn(); } finally { timing[name] = Date.now() - t; } };
  const [marketRes, lifeRes] = await Promise.allSettled([timed("market", () => buildMarket()), timed("lifecycle", () => loadLifecycle(date))]);
  const life = lifeRes.status === "fulfilled" ? lifeRes.value : { survival: null, lifecycle: null };

  try {
    if (marketRes.status === "rejected") throw marketRes.reason;
    const market = mergeFailed(marketRes.value, cached);
    const failedNow = Object.keys(marketRes.value.errors || {}).length;
    if (failedNow > MAX_SECTION_ERRORS) throw new Error(`CoinGecko API unavailable (${failedNow} sections failed)`);
    if (!life.survival) market.errors.survival = "census not ready yet";
    const brief = {
      app: "GiroSOL", version: 2, date, generatedAt: new Date().toISOString(),
      ...market,
      survival: life.survival || cached?.survival || null,
      lifecycle: life.lifecycle || cached?.lifecycle || null,
      attribution: "Data by CoinGecko API",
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

/**
 * One step of today's lifecycle census (called by a scheduled function every few minutes).
 * When the census completes, the day's brief is rebuilt so the page shows it at once.
 */
export async function runLifecycleWorker({ budgetMs = 20000 } = {}) {
  const s = store();
  const date = utcDate();
  const life = (await s.get(`life/${date}`, { type: "json" })) || newLifeState(date);
  if (lifeDone(life)) return { date, status: "done", calls: 0 };
  const { calls } = await lifecycleStep(process.env, life, { deadline: Date.now() + budgetMs });
  await s.setJSON(`life/${date}`, life);
  const finished = lifeDone(life);
  if (finished) await getOrRefreshToday({ force: true });
  const status = Object.fromEntries(Object.entries(life.cohorts).map(([a, c]) => [a, c.status]));
  return { date, status: finished ? "done" : "in progress", cohorts: status, calls: calls.length };
}
