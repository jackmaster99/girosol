// Scheduled function: saves the day's brief to the archive even if nobody opens the site.
// 11:00 UTC = 08:00 in Brasília. The launchpad census for the day is built separately
// (lifecycle-worker, from 00:00 UTC) and is already complete by then.
import { getOrRefreshToday } from "../lib/store.mjs";

export default async () => {
  const { brief, cache, error } = await getOrRefreshToday({ force: true });
  console.log(`GiroSOL snapshot ${brief.date}: ${cache}${error ? " (" + error + ")" : ""}; survival from ${brief.survival?.date || "n/a"}`);
};

export const config = { schedule: "0 11 * * *" };
