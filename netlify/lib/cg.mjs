// Server-side CoinGecko client. The API key is read from the environment and
// never leaves the server: browsers only ever see the computed brief JSON.

const DOCS = "https://docs.coingecko.com/reference/";

export function cgConfig(env = process.env) {
  const key = (env.COINGECKO_API_KEY || "").trim();
  if (!key) throw new Error("COINGECKO_API_KEY is not set (see .env.example)");
  const base = (env.COINGECKO_BASE_URL || "https://pro-api.coingecko.com/api/v3").replace(/\/+$/, "");
  return { key, base };
}

/** Create a getter that records every call (endpoint template + docs link) for attribution. */
export function makeClient(env = process.env) {
  const { key, base } = cgConfig(env);
  const calls = [];
  async function get(path, { label, doc } = {}) {
    const started = Date.now();
    let lastErr;
    for (let attempt = 0; attempt < 3; attempt++) {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 9000);
      try {
        const res = await fetch(base + path, {
          headers: { "x-cg-pro-api-key": key, accept: "application/json" },
          signal: ctrl.signal,
        });
        clearTimeout(t);
        if (res.status === 429 || res.status >= 500) {
          lastErr = new Error(`CoinGecko API ${res.status}`);
          await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
          continue;
        }
        if (!res.ok) throw new Error(`CoinGecko API ${res.status} on ${label || path.split("?")[0]}`);
        const json = await res.json();
        calls.push({ endpoint: label || path.split("?")[0], docs: DOCS + (doc || "endpoint-overview"), ms: Date.now() - started });
        return json;
      } catch (e) {
        clearTimeout(t);
        lastErr = e;
        if (e.name !== "AbortError") break;
      }
    }
    throw new Error(String(lastErr?.message || lastErr).replaceAll(key, "***"));
  }
  return { get, calls };
}

/** Run async tasks with a small concurrency limit. */
export async function pool(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) {
      const idx = i++;
      try { out[idx] = { ok: true, value: await fn(items[idx], idx) }; }
      catch (e) { out[idx] = { ok: false, error: String(e.message || e) }; }
    }
  });
  await Promise.all(workers);
  return out;
}
