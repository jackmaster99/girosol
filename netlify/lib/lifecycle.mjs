// Launchpad lifecycle census: for launch cohorts of different ages (1 hour of launches each),
// how many tokens still trade, still hold real liquidity, or left the launch curve.
// Every pool in each window is counted (a census, not a sample). The work is resumable so a
// scheduled function can run it in short steps without hitting function time or rate limits.
import { makeClient, pool } from "./cg.mjs";
import { QUOTES, SPOOF, LOOKALIKE, clean, num, tokId } from "./brief.mjs";

export const LAUNCHPADS = [
  { id: "pump-fun", name: "Pump.fun" },
  { id: "raydium-launchlab", name: "Raydium LaunchLab" },
  { id: "meteora-dbc", name: "Meteora DBC" },
  { id: "bags-fm", name: "Bags" },
  { id: "moonshot", name: "Moonshot" },
];
// Cohort ages in hours (each cohort = pools created in [age, age+1) hours ago).
// 165 h is the "~7 days" headline: GeckoTerminal's pool index thins out from ~168 h, so 165 h is
// the oldest window that is still fully indexed (checked on 3 Dec 2026: ~1.8-2.2k Pump.fun pools/h
// up to 167 h, 658 at 168 h, under 100 from 9 days on).
export const AGES = [1, 6, 24, 48, 72, 96, 120, 144, 165];
export const SURVIVAL_AGE = 165;
export const ALIVE_RESERVE_USD = 10000;
export const ALIVE_VOLUME_USD = 1000;
const MAX_PAGES = 160;      // 160 x 20 = 3,200 pools per launchpad-hour (Pump.fun peaks ~2.2k)
const PAGE_BATCH = 20;      // megafilter pages fetched in parallel
const MULTI_CONC = 12;      // tokens/multi requests in parallel (30 tokens each)
const STEP_CALL_CAP = 240;  // stay well under the 500 calls/minute plan limit per step

export const newLifeState = (date) => ({ date, version: 2, startedAt: new Date().toISOString(), cohorts: {} });
export const lifeDone = (life) => AGES.every((a) => life?.cohorts?.[a]?.status === "done");

function addBases(set, rows) {
  for (const p of rows) {
    let base = tokId(p.relationships?.base_token), quote = tokId(p.relationships?.quote_token);
    if (QUOTES.has(base) && !QUOTES.has(quote)) [base, quote] = [quote, base];
    if (base && !QUOTES.has(base)) set.add(base);
  }
}

/** Do as much census work as fits before `deadline` (ms timestamp). Mutates `life`. */
export async function lifecycleStep(env, life, { deadline = Date.now() + 22000, ages = AGES } = {}) {
  const { get, calls } = makeClient(env);
  const budgetLeft = () => Date.now() < deadline && calls.length < STEP_CALL_CAP;
  for (const age of ages) {
    if (!budgetLeft()) break;
    let c = life.cohorts[age];
    if (c?.status === "done") continue;
    if (!c) c = life.cohorts[age] = { age, status: "pages", tokens: {}, info: {}, pagesDone: [], incomplete: [] };

    if (c.status === "pages") {
      // Each launchpad's paging must finish in one go: the window is relative to "now".
      for (const lp of LAUNCHPADS) {
        if (c.pagesDone.includes(lp.id)) continue;
        if (!budgetLeft()) break;
        const startedAt = Date.now();
        const set = new Set();
        let page = 1, done = false, failed = false, outOfTime = false;
        while (!done && page <= MAX_PAGES) {
          if (Date.now() > deadline + 4000) { outOfTime = true; break; }
          const batch = Array.from({ length: PAGE_BATCH }, (_, i) => page + i).filter((x) => x <= MAX_PAGES);
          const got = await Promise.all(batch.map((x) => get(
            `/onchain/pools/megafilter?networks=solana&dexes=${lp.id}&pool_created_hour_min=${age}&pool_created_hour_max=${age + 1}&sort=pool_created_at_desc&page=${x}`,
            { label: "/onchain/pools/megafilter (launch cohort)", doc: "pools-megafilter" }).then((j) => j, () => null)));
          for (const j of got) {
            if (!j) { failed = true; done = true; continue; }
            const rows = j.data || [];
            addBases(set, rows);
            if (rows.length < 20) done = true;
          }
          page += PAGE_BATCH;
        }
        if (outOfTime) break; // retry this launchpad from scratch next step
        if (!done || failed) c.incomplete.push(lp.id);
        c.tokens[lp.id] = [...set];
        c.pagesDone.push(lp.id);
        if (!c.from) {
          c.from = new Date(startedAt - (age + 1) * 36e5).toISOString();
          c.to = new Date(startedAt - age * 36e5).toISOString();
        }
      }
      if (c.pagesDone.length === LAUNCHPADS.length) c.status = "multi";
    }

    if (c.status === "multi") {
      const pending = () => [...new Set(Object.values(c.tokens).flat())].filter((a) => !(a in c.info));
      const all = pending();
      const batches = [];
      for (let i = 0; i < all.length; i += 30) batches.push(all.slice(i, i + 30));
      const todo = batches.slice(0, Math.max(0, STEP_CALL_CAP - calls.length));
      const res = await pool(todo, MULTI_CONC, (b) => (Date.now() > deadline + 4000 ? Promise.reject(new Error("deadline"))
        : get(`/onchain/networks/solana/tokens/multi/${b.join(",")}`, { label: "/onchain/networks/solana/tokens/multi/{addresses}", doc: "tokens-data-contract-addresses" })));
      res.forEach((r, i) => {
        if (!r.ok) { if (r.error !== "deadline") c.lookupFailures = (c.lookupFailures || 0) + 1; return; }
        const seen = new Set();
        for (const t of r.value?.data || []) {
          const a = t.attributes || {};
          seen.add(a.address);
          const reserve = num(a.total_reserve_in_usd) || 0, vol = num(a.volume_usd?.h24) || 0;
          const okName = !SPOOF.test(String(a.symbol || "") + String(a.name || "")) && !LOOKALIKE.test(String(a.symbol || ""));
          const show = reserve >= ALIVE_RESERVE_USD && okName;
          c.info[a.address] = [Math.round(reserve), Math.round(vol), a.launchpad_details?.completed ? 1 : 0, show ? clean(a.symbol) : null, show ? clean(a.name) : null];
        }
        // tokens the API returned nothing for count as "no data" (never as alive)
        for (const addr of todo[i]) if (!seen.has(addr)) c.info[addr] = null;
      });
      if ((c.lookupFailures || 0) > 20) { Object.assign(c, finalize(c), { status: "done", error: "too many token lookups failed" }); continue; }
      if (!pending().length) Object.assign(c, finalize(c), { status: "done" });
    }
  }
  life.calls = (life.calls || 0) + calls.length;
  life.updatedAt = new Date().toISOString();
  return { life, calls };
}

/** Turn the raw token lists into per-launchpad numbers and drop the raw data. */
export function finalize(c) {
  const dexes = [];
  const survivors = [];
  for (const lp of LAUNCHPADS) {
    const toks = (c.tokens[lp.id] || []).filter((a) => c.info[a]);
    let alive = 0, traded = 0, graduated = 0;
    const reserves = [];
    let best = null;
    for (const a of toks) {
      const [res, vol, grad, sym, name] = c.info[a];
      reserves.push(res);
      if (vol > 0) traded++;
      if (grad) graduated++;
      if (res >= ALIVE_RESERVE_USD && vol >= ALIVE_VOLUME_USD) {
        alive++;
        if (sym) survivors.push({ symbol: sym, name, token: a, dex: lp.name, reserve: res, vol24: vol });
      }
      if (sym && (!best || res > best.reserve)) best = { symbol: sym, token: a, reserve: res, vol24: vol };
    }
    reserves.sort((x, y) => x - y);
    const n = toks.length;
    const r1 = (x) => (n ? +((x / n) * 100).toFixed(1) : null);
    dexes.push({
      id: lp.id, name: lp.name, n, alive, traded, graduated, dead: n - traded,
      alivePct: r1(alive), tradedPct: r1(traded), graduatedPct: r1(graduated),
      medianReserve: n ? reserves[Math.floor(n / 2)] : null,
      smallSample: n < 20, incomplete: c.incomplete.includes(lp.id) || toks.length < (c.tokens[lp.id] || []).length,
      best: best && best.reserve >= ALIVE_RESERVE_USD ? best : null,
    });
  }
  const n = dexes.reduce((a, d) => a + d.n, 0);
  const sum = (k) => dexes.reduce((a, d) => a + d[k], 0);
  const pctOf = (x, d = 1) => (n ? +((x / n) * 100).toFixed(d) : null);
  return {
    tokens: undefined, info: undefined, pagesDone: undefined,
    n, alive: sum("alive"), traded: sum("traded"), graduated: sum("graduated"), dead: n - sum("traded"),
    alivePct: pctOf(sum("alive"), 2), tradedPct: pctOf(sum("traded")), graduatedPct: pctOf(sum("graduated"), 2),
    complete: !c.incomplete.length && !(c.lookupFailures > 0),
    dexes: dexes.filter((d) => d.n > 0),
    survivors: survivors.sort((a, z) => z.reserve - a.reserve).slice(0, 5),
    computedAt: new Date().toISOString(),
  };
}

/** Headline "~7-day survival" block in the shape the page and post expect. */
export function survivalFrom(life) {
  const c = life?.cohorts?.[SURVIVAL_AGE];
  if (!c || c.status !== "done" || !c.n) return null;
  return {
    mode: "census", date: life.date, n: c.n, alive: c.alive, alivePct: c.alivePct, dead: c.dead, traded: c.traded,
    graduated: c.graduated, complete: c.complete, dexes: c.dexes, survivors: c.survivors,
    cohort: { from: c.from, to: c.to, windowHoursAgo: [SURVIVAL_AGE, SURVIVAL_AGE + 1] },
    rule: { reserveUsd: ALIVE_RESERVE_USD, volume24hUsd: ALIVE_VOLUME_USD },
    computedAt: c.computedAt,
  };
}

const pick = (d) => (d ? { n: d.n, traded: d.traded, graduated: d.graduated, tradedPct: d.tradedPct, graduatedPct: d.graduatedPct, alive: d.alive } : null);

/** Direction of a change between two shares, only when a two-proportion z-test says it is not noise (|z| >= 2). */
export function shareDir(x1, n1, x2, n2) {
  if (!n1 || !n2) return "flat";
  const p = (x1 + x2) / (n1 + n2);
  const se = Math.sqrt(p * (1 - p) * (1 / n1 + 1 / n2));
  if (!se) return "flat";
  const z = (x1 / n1 - x2 / n2) / se;
  return Math.abs(z) < 2 ? "flat" : z > 0 ? "up" : "down";
}
const point = (c) => ({ age: c.age, n: c.n, tradedPct: c.tradedPct, alivePct: c.alivePct, graduatedPct: c.graduatedPct, alive: c.alive, from: c.from, to: c.to,
  pump: pick(c.dexes?.find((d) => d.id === "pump-fun")) });

/**
 * Lifecycle summary for the brief: the time-to-death curve (today's cohorts by age), the
 * launch-day comparison (same hour of day, 1 to 7 days ago), and the day-over-day trend
 * from earlier days' census (archive).
 */
export function summarizeLifecycle(life, history = []) {
  const cohorts = AGES.map((a) => life?.cohorts?.[a]).filter((c) => c?.status === "done" && c.n);
  if (!cohorts.length) return null;
  const curve = cohorts.map(point);
  const at = (age) => curve.find((p) => p.age === age) || null;
  const days = curve.filter((p) => p.age >= 24).map((p) => ({ ...p, daysAgo: Math.round(p.age / 24) }));
  // Launch days at whole-day offsets were launched at the same hour of day, so launch counts and
  // graduation rates compare like for like. Recent launch days (2-4 days ago; day 1 is left out because a few tokens still graduate after it) are pooled against
  // older ones (5 to ~7 days ago) so one odd hour does not make a trend. Compared on Pump.fun alone:
  // it is ~95% of launches, and launchpads have very different graduation rules (Meteora DBC reports
  // most pools as completed), so mixing them would turn mix shifts into fake trends.
  const poolPump = (ages) => ages.map((a) => at(a)?.pump).filter((x) => x?.n).reduce((acc, x) => ({ n: acc.n + x.n, g: acc.g + (x.graduated ?? Math.round((x.graduatedPct / 100) * x.n)), k: acc.k + 1 }), { n: 0, g: 0, k: 0 });
  const recent = poolPump([48, 72, 96]), older = poolPump([120, 144, SURVIVAL_AGE]);
  let launchTrend = null;
  if (recent.k === 3 && older.k === 3) {
    const gNow = +((recent.g / recent.n) * 100).toFixed(1), gOld = +((older.g / older.n) * 100).toFixed(1);
    const perHourNow = Math.round(recent.n / 3), perHourOld = Math.round(older.n / 3);
    launchTrend = {
      launchpad: "Pump.fun", gradNow: gNow, gradWeekAgo: gOld, gradDiff: +(gNow - gOld).toFixed(1),
      gradDir: shareDir(recent.g, recent.n, older.g, older.n),
      launchesNow: perHourNow, launchesWeekAgo: perHourOld, launchesDiffPct: Math.round(((perHourNow - perHourOld) / perHourOld) * 100),
      recentAges: [48, 72, 96], olderAges: [120, 144, SURVIVAL_AGE],
    };
  }
  // Day-over-day: today's census vs earlier days' (stored daily).
  const series = [...history.filter((h) => h && h.date !== life.date), { date: life.date, curve }]
    .map((h) => {
      const f = (age) => h.curve.find((p) => p.age === age);
      const c7 = f(SURVIVAL_AGE), c3 = f(72), c1 = f(24);
      return { date: h.date, n7: c7?.n ?? null, alive7: c7?.alive ?? null, traded7: c7?.tradedPct ?? null, n3: c3?.n ?? null, traded3: c3?.tradedPct ?? null, traded1: c1?.tradedPct ?? null, grad1: c1?.pump?.graduatedPct ?? null };
    })
    .sort((a, z) => a.date.localeCompare(z.date)).slice(-14);
  let dayTrend = null;
  const today = series[series.length - 1], prev = series[series.length - 2];
  if (today && prev && today.traded3 != null && prev.traded3 != null) {
    const d = +(today.traded3 - prev.traded3).toFixed(1);
    const cnt = (r) => Math.round((r.traded3 / 100) * (r.n3 || 0));
    dayTrend = { metric: "traded3", today: today.traded3, prev: prev.traded3, prevDate: prev.date, diff: d, dir: shareDir(cnt(today), today.n3, cnt(prev), prev.n3), alive7: today.alive7, prevAlive7: prev.alive7 };
  }
  // Half-life: the first age at which fewer than half of the cohort still trades.
  const half = curve.find((p) => p.tradedPct !== null && p.tradedPct < 50);
  const c1 = life.cohorts[1];
  const lastHour = c1?.status === "done" ? { from: c1.from, to: c1.to, dexes: (c1.dexes || []).map((d) => ({ id: d.id, name: d.name, n: d.n, graduatedPct: d.graduatedPct, tradedPct: d.tradedPct })) } : null;
  return {
    curve, days, launchTrend, dayTrend, series, lastHour,
    halfLifeHours: half ? half.age : null,
    complete: cohorts.length === AGES.length,
    rule: { reserveUsd: ALIVE_RESERVE_USD, volume24hUsd: ALIVE_VOLUME_USD },
  };
}

/** Compact copy of a finished day, used to build the day-over-day series. */
export const lifeHistoryEntry = (life) => {
  const s = summarizeLifecycle(life);
  return s ? { date: life.date, curve: s.curve } : null;
};
