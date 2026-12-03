// Scheduled function: builds the day's launchpad lifecycle census in short steps
// (each step stays far below the function time limit and the API rate limit).
// Runs every 3 minutes; once the day's census is complete each run is a single Blobs read.
import { runLifecycleWorker } from "../lib/store.mjs";

export default async () => {
  const r = await runLifecycleWorker();
  console.log("GiroSOL lifecycle:", JSON.stringify(r));
};

export const config = { schedule: "*/3 * * * *" };
