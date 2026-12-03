import test from "node:test";
import assert from "node:assert/strict";
import { clean, suspicious, usable, reasons, isStableLike } from "../netlify/lib/brief.mjs";
import { mergeFailed } from "../netlify/lib/store.mjs";
import { postText, shortPostText } from "../public/post.js";
import { pct } from "../public/format.js";

const pool = (o = {}) => ({ symbol: "ABC", tokenName: "Abc", token: "T1", coingeckoId: null, priceUsd: 0.01, ageHours: 200,
  ch: { h1: 0, h6: 0, h24: 10 }, vol: { h1: 1000, h6: 5000, h24: 30000 }, reserve: 200000, buyers: 100, sellers: 90, ...o });
const ctx = { sol24: -5, insightFor: () => null };
const codes = (p) => reasons(p, ctx).map((r) => r.code);

test("clean strips bidi controls and slurs", () => {
  assert.equal(clean("\u202EPACM"), "PACM");
  assert.equal(clean("nigga"), null);
});
test("lookalike letters, spoofed names and fake mega-liquidity are not usable", () => {
  assert.equal(suspicious(pool({ symbol: "ՍЅᎠТ" })), true);
  assert.equal(suspicious(pool({ spoofed: true })), true);
  assert.equal(usable(pool({ reserve: 8e9 })), false);
  assert.equal(usable(pool({ token: "So11111111111111111111111111111111111111112" })), false);
  assert.equal(usable(pool()), true);
});
test("'thin liquidity' only for small pools with huge turnover", () => {
  assert.ok(codes(pool({ reserve: 100000, vol: { h1: 1, h6: 1, h24: 2000000 } })).includes("thin"));
  assert.ok(!codes(pool({ reserve: 17e6, vol: { h1: 1, h6: 1, h24: 163e6 } })).includes("thin"));
});
test("buyers/sellers needs enough wallets", () => {
  assert.ok(!codes(pool({ buyers: 7, sellers: 5 })).includes("buyers"));
  assert.ok(codes(pool({ buyers: 700, sellers: 400 })).includes("buyers"));
});
test("'moved with SOL' never applies to BTC/ETH-linked assets; stablecoin off-peg is flagged", () => {
  assert.ok(!codes(pool({ symbol: "cbBTC", ch: { h1: 0, h6: 0, h24: -9 } })).includes("solBeta"));
  assert.ok(codes(pool({ ch: { h1: 0, h6: 0, h24: -6 } })).includes("solBeta"));
  const stable = pool({ symbol: "SLUSD", priceUsd: 0.93, ch: { h1: 0, h6: 0, h24: -8.6 } });
  assert.equal(isStableLike(stable), true);
  assert.deepEqual(codes(stable), ["depeg"]);
});
test("a failed section keeps the earlier value; errors are noted", () => {
  const m = mergeFailed({ errors: { gainers: "boom" }, movers: { gainers: null, losers: [1] } }, { movers: { gainers: [9] } });
  assert.deepEqual(m.movers.gainers, [9]);
  assert.match(m.errors.gainers, /earlier value/);
});
test("percent formatting never prints a signed zero", () => {
  assert.equal(pct(-0.04, "pt"), "0,0%");
  assert.equal(pct(-4.68, "pt"), "−4,7%");
});
test("short post fits 280 characters in both languages", () => {
  const b = { date: "2026-12-03", sol: { price: 68.66, ch24: -4.7 }, survival: { n: 1158, alive: 0, dexes: [], traded: 32 } };
  for (const l of ["pt", "en"]) {
    const t = shortPostText(b, l);
    assert.ok([...t].length <= 280, `${l} ${[...t].length}`);
    assert.match(t, /Data by CoinGecko API/);
    assert.match(t, /@jackmaster273/);
  }
  assert.match(postText(b, "pt"), /nenhum dos 1\.158/);
});
