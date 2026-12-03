// Run the launchpad lifecycle census locally, step by step (the same code the scheduled function runs).
// Usage: npm run lifecycle [-- 24,165]   -> writes snapshots/life-<date>.json
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { lifecycleStep, newLifeState, lifeDone, summarizeLifecycle, AGES } from "../netlify/lib/lifecycle.mjs";
import { utcDate } from "../netlify/lib/brief.mjs";

for (const f of [".env", ".env.local"]) {
  if (!existsSync(f)) continue;
  for (const line of readFileSync(f, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, "");
  }
}
const ages = process.argv[2] ? process.argv[2].split(",").map(Number) : AGES;
mkdirSync("snapshots", { recursive: true });
const date = utcDate();
const file = `snapshots/life-${date}.json`;
const life = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : newLifeState(date);
let step = 0;
const allDone = () => ages.every((a) => life.cohorts[a]?.status === "done");
while (!allDone()) {
  const t = Date.now();
  const { calls } = await lifecycleStep(process.env, life, { ages });
  writeFileSync(file, JSON.stringify(life));
  const st = ages.map((a) => `${a}h:${life.cohorts[a]?.status || "-"}${life.cohorts[a]?.n != null ? "(" + life.cohorts[a].n + ")" : ""}`).join(" ");
  console.log(`step ${++step}: ${Date.now() - t} ms, ${calls.length} calls · ${st}`);
  if (!allDone()) await new Promise((r) => setTimeout(r, Number(process.env.STEP_PAUSE_MS || 35000)));
}
const s = summarizeLifecycle(life);
console.log(JSON.stringify({ curve: s.curve.map(({ age, n, tradedPct, alivePct, graduatedPct, pump }) => ({ age, n, tradedPct, alivePct, graduatedPct, pump })), launchTrend: s.launchTrend, halfLife: s.halfLifeHours, done: lifeDone(life) }));
