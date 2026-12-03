// Build one brief locally and save it to snapshots/<date>.json.
// Usage: COINGECKO_API_KEY=... npm run brief   (or put the key in .env)
import { readFileSync, mkdirSync, writeFileSync, existsSync } from "node:fs";
import { buildBrief } from "../netlify/lib/brief.mjs";

for (const f of [".env", ".env.local"]) {
  if (!existsSync(f)) continue;
  for (const line of readFileSync(f, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, "");
  }
}
const t = Date.now();
const brief = await buildBrief(process.env);
mkdirSync("snapshots", { recursive: true });
const file = `snapshots/${brief.date}.json`;
writeFileSync(file, JSON.stringify(brief, null, 2));
const calls = brief.calls.length + (brief.survival?.calls?.length || 0);
console.log(`Saved ${file} in ${Date.now() - t} ms with ${calls} CoinGecko calls.`);
console.log("Errors:", Object.keys(brief.errors).length ? brief.errors : "none");
if (brief.survival) console.log(`Survival: ${brief.survival.alive}/${brief.survival.n} alive (${brief.survival.alivePct}%)`,
  brief.survival.dexes.map((d) => `${d.name} ${d.alive}/${d.n}`).join(" · "));
