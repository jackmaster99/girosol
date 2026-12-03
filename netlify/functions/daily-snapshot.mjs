// Scheduled function: saves the day's brief to the archive even if nobody opens the site.
// 21:00 UTC = 18:00 in Brasília.
import { getOrRefreshToday } from "../lib/store.mjs";

export default async () => {
  const { brief } = await getOrRefreshToday({ force: true });
  console.log(`GiroSOL snapshot saved for ${brief.date}`);
};

export const config = { schedule: "0 21 * * *" };
