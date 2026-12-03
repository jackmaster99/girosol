import test from "node:test";
import assert from "node:assert/strict";
import { finalize, summarizeLifecycle, survivalFrom, lifeDone, AGES } from "../netlify/lib/lifecycle.mjs";
import { reasons, ohlcvStats, relatedMatch } from "../netlify/lib/brief.mjs";
import { shortPostText, postText } from "../public/post.js";
import { lifeLines } from "../public/life.js";

// A fake finished census: Pump.fun only, `traded` share falling with age.
const cohort = (age, n, traded, grad, alive = 0) => {
  const tokens = Array.from({ length: n }, (_, i) => `T${age}_${i}`);
  const info = Object.fromEntries(tokens.map((a, i) => [a, [i < alive ? 50000 : 100, i < traded ? 5000 : 0, i < grad ? 1 : 0, i < alive ? "LIVE" : null, null]]));
  return { age, status: "done", from: "2026-11-26T19:00:00Z", to: "2026-11-26T20:00:00Z", ...finalize({ tokens: { "pump-fun": tokens }, info, incomplete: [] }) };
};
const life = (date, shares) => ({ date, cohorts: Object.fromEntries(AGES.map((a, i) => [a, cohort(a, 1000, shares[i], 15, a === 1 ? 2 : 0)])) });
const SHARES = [940, 950, 480, 120, 25, 20, 15, 10, 7];

test("census finalize counts traded, graduated and alive; survivors carry names", () => {
  const c = cohort(165, 200, 10, 4, 1);
  assert.equal(c.n, 200); assert.equal(c.traded, 10); assert.equal(c.graduated, 4); assert.equal(c.alive, 1);
  assert.equal(c.survivors[0].symbol, "LIVE");
  assert.equal(c.tradedPct, 5);
});
test("lifecycle summary: curve, half-life, survival block and launch-day trend", () => {
  const l = life("2026-12-03", SHARES);
  assert.ok(lifeDone(l));
  const s = summarizeLifecycle(l);
  assert.equal(s.curve.length, AGES.length);
  assert.equal(s.halfLifeHours, 24); // 48% at 1 day
  assert.equal(s.launchTrend.gradDir, "flat");
  assert.equal(s.dayTrend, null); // no earlier census yet
  assert.equal(survivalFrom(l).n, 1000);
});
test("day-over-day trend appears once there is an earlier census", () => {
  const prev = life("2026-12-02", SHARES.map((x, i) => (i === 4 ? 60 : x)));
  const s = summarizeLifecycle(life("2026-12-03", SHARES), [{ date: prev.date, curve: summarizeLifecycle(prev).curve }]);
  assert.equal(s.dayTrend.dir, "down"); // 6% -> 2.5% of 3-day-old tokens still trade
  const L = lifeLines(s, "pt");
  assert.match(L.headline, /piorando/);
});
test("posts carry the lifecycle and the short one still fits 280 characters", () => {
  const lc = summarizeLifecycle(life("2026-12-03", SHARES));
  const b = { date: "2026-12-03", sol: { price: 68.66, ch24: -4.7 }, survival: { n: 2280, alive: 0, traded: 16, dexes: [] }, lifecycle: lc };
  for (const l of ["pt", "en"]) {
    const t = shortPostText(b, l);
    assert.ok([...t].length <= 280, `${l} ${[...t].length}`);
    assert.match(postText(b, l), l === "pt" ? /Metade dos tokens/ : /Half of the tokens/);
  }
});
test("OHLCV signals: volume vs the prior 7 days and 7-day breakout", () => {
  const day = (h, l, c, v) => [0, c, h, l, c, v];
  const list = [day(2, 1, 1.9, 9e6), ...Array.from({ length: 7 }, () => day(1.5, 1, 1.2, 1e6))];
  const p = { pool: "P", symbol: "XYZ", priceUsd: 1.9, ageHours: 400, ch: { h1: 1, h6: 5, h24: 40 }, vol: { h1: 1, h6: 1, h24: 6e6 }, reserve: 2e6, buyers: 10, sellers: 10 };
  const st = ohlcvStats(list, p);
  assert.equal(st.volX, 6); assert.equal(st.aboveHigh, true);
  const codes = reasons(p, { sol24: 0, insightFor: () => null, newsFor: () => null, ohlcvFor: () => st }).map((r) => r.code);
  assert.deepEqual(codes.slice(0, 2), ["volSpike", "high7"]);
});
test("news matches bridged tokens to their main coin", () => {
  assert.equal(relatedMatch(["zcash"], "omnibridge-bridged-zcash-solana"), true);
  assert.equal(relatedMatch(["zcash"], "zcash-meme-xyz"), false);
});
