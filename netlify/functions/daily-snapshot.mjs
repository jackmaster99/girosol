// Scheduled function: saves the day's brief to the archive even if nobody opens the site.
// 11:00 UTC = 08:00 in Brasília: the day's brief (and the 7-day survival census) is ready before the morning.
import { getOrRefreshToday } from "../lib/store.mjs";

export default async () => {
  const { brief } = await getOrRefreshToday({ force: true });
  console.log(`GiroSOL snapshot saved for ${brief.date}`);
};

export const config = { schedule: "0 11 * * *" };
