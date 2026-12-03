import { listDays } from "../lib/store.mjs";

export default async () => {
  try {
    const days = await listDays();
    return new Response(JSON.stringify({ days }), {
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=60, s-maxage=1800" },
    });
  } catch (e) {
    return new Response(JSON.stringify({ days: [], error: String(e.message || e).slice(0, 200) }), { status: 503, headers: { "content-type": "application/json" } });
  }
};

export const config = { path: "/api/archive" };
