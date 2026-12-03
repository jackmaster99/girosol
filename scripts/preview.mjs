// Zero-dependency local preview: serves public/ and answers /api/brief and /api/archive
// from snapshots/*.json (create one with `npm run brief`). No Netlify account needed.
import { createServer } from "node:http";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { extname, join, normalize } from "node:path";

const PORT = Number(process.env.PORT || 8888);
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json" };
const days = () => (existsSync("snapshots") ? readdirSync("snapshots").filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).map((f) => f.slice(0, 10)).sort().reverse() : []);

createServer((req, res) => {
  const url = new URL(req.url, "http://x");
  const send = (code, body, type = "application/json") => { res.writeHead(code, { "content-type": type }); res.end(body); };
  if (url.pathname === "/api/archive") return send(200, JSON.stringify({ days: days() }));
  if (url.pathname === "/api/brief") {
    const d = url.searchParams.get("date") || days()[0];
    if (!d || !/^\d{4}-\d{2}-\d{2}$/.test(d) || !existsSync(`snapshots/${d}.json`)) return send(404, JSON.stringify({ error: "run `npm run brief` first" }));
    return send(200, readFileSync(`snapshots/${d}.json`));
  }
  const p = normalize(join("public", url.pathname === "/" ? "index.html" : url.pathname));
  if (!p.startsWith("public") || !existsSync(p)) return send(404, "not found", "text/plain");
  send(200, readFileSync(p), TYPES[extname(p)] || "application/octet-stream");
}).listen(PORT, () => console.log(`GiroSOL preview on http://localhost:${PORT}`));
