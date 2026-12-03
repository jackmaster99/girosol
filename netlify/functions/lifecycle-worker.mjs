// Scheduled function: builds the day's launchpad lifecycle census in short steps
// (each step stays far below the function time limit and the API rate limit).
// Runs every 10 minutes from 00:00 to 02:59 UTC only (18 runs a day, ~10 needed), to keep invocations lean;
// once the day's census is complete each run is a single Blobs read.
import { runLifecycleWorker } from "../lib/store.mjs";

export default async () => {
  const r = await runLifecycleWorker();
  console.log("GiroSOL lifecycle:", JSON.stringify(r));
};

export const config = { schedule: "*/10 0-2 * * *" };
