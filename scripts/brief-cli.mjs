// Build one brief locally and save it to snapshots/<date>.json.
// Market part is fetched now; survival + lifecycle come from snapshots/life-<date>.json
// (run `npm run lifecycle` first; earlier life-*.json files feed the day-over-day trend).
// Usage: COINGECKO_API_KEY=... npm run brief   (or put the key in .env)
import { readFileSync, mkdirSync, writeFileSync, existsSync, readdirSync } from "node:fs";
import { buildMarket, utcDate } from "../netlify/lib/brief.mjs";
import { summarizeLifecycle, survivalFrom, lifeDone, lifeHistoryEntry } from "../netlify/lib/lifecycle.mjs";

for (const f of [".env", ".env.local"]) {
  if (!existsSync(f)) continue;
  for (const line of readFileSync(f, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, "");
  }
}
const t = Date.now();
const date = utcDate();
mkdirSync("snapshots", { recursive: true });
const lives = readdirSync("snapshots").filter((f) => /^life-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort().reverse()
  .map((f) => JSON.parse(readFileSync(`snapshots/${f}`, "utf8"))).filter(lifeDone);
const current = lives[0] || null;
const market = await buildMarket(process.env);
const lifecycle = current ? summarizeLifecycle(current, lives.slice(1).map(lifeHistoryEntry).filter(Boolean)) : null;
const brief = {
  app: "GiroSOL", version: 2, date, generatedAt: new Date().toISOString(),
  ...market,
  survival: survivalFrom(current), lifecycle: lifecycle && { ...lifecycle, date: current.date },
  attribution: "Data by CoinGecko API",
};
if (!current) brief.errors.survival = "no lifecycle census yet: run `npm run lifecycle`";
const file = `snapshots/${brief.date}.json`;
writeFileSync(file, JSON.stringify(brief, null, 2));
console.log(`Saved ${file} in ${Date.now() - t} ms with ${brief.calls.length} CoinGecko calls (market).`);
console.log("Errors:", Object.keys(brief.errors).length ? brief.errors : "none");
if (brief.survival) console.log(`~7-day survival: ${brief.survival.alive}/${brief.survival.n} alive`, brief.survival.dexes.map((d) => `${d.name} ${d.alive}/${d.n}`).join(" · "));
