import { getDay, getOrRefreshToday } from "../lib/store.mjs";

const json = (body, status = 200, maxAge = 300) => new Response(JSON.stringify(body), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": `public, max-age=60, s-maxage=${maxAge}` },
});

export default async (req) => {
  const date = new URL(req.url).searchParams.get("date");
  try {
    if (date) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return json({ error: "bad date" }, 400);
      const b = await getDay(date);
      return b ? json(b, 200, 86400) : json({ error: "not found" }, 404);
    }
    const { brief, cache, timing } = await getOrRefreshToday();
    return new Response(JSON.stringify(brief), {
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=300, s-maxage=1800", "x-girosol-cache": cache, ...(timing ? { "server-timing": Object.entries(timing).map(([k, v]) => `${k};dur=${v}`).join(", ") } : {}) },
    });
  } catch (e) {
    return json({ error: "brief unavailable", detail: String(e.message || e).slice(0, 200) }, 503, 30);
  }
};

export const config = { path: "/api/brief" };
