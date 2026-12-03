// Direct Solana mainnet reads over JSON-RPC: live network pulse for the brief.
export async function solanaPulse(env = process.env) {
  const url = env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com";
  const rpc = async (method, params = []) => {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 6000);
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
        signal: ctrl.signal,
      });
      const j = await res.json();
      if (j.error) throw new Error(j.error.message);
      return j.result;
    } finally { clearTimeout(t); }
  };
  const [samples, epoch] = await Promise.all([
    rpc("getRecentPerformanceSamples", [10]),
    rpc("getEpochInfo"),
  ]);
  let tx = 0, nonVote = 0, secs = 0;
  for (const s of samples || []) {
    tx += s.numTransactions || 0;
    nonVote += s.numNonVoteTransactions || 0;
    secs += s.samplePeriodSecs || 0;
  }
  return {
    tps: secs ? Math.round(tx / secs) : null,
    userTps: secs && nonVote ? Math.round(nonVote / secs) : null,
    epoch: epoch?.epoch ?? null,
    epochProgress: epoch ? Math.round((epoch.slotIndex / epoch.slotsInEpoch) * 1000) / 10 : null,
    slot: epoch?.absoluteSlot ?? null,
    windowMinutes: Math.round(secs / 60),
    source: "Solana JSON-RPC: getRecentPerformanceSamples, getEpochInfo",
  };
}

// Launchpad programs on Solana mainnet (program ids).
export const PROGRAMS = [
  { id: "pump-fun", name: "Pump.fun", program: "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P" },
  { id: "pumpswap", name: "PumpSwap", program: "pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA" },
  { id: "raydium-launchlab", name: "Raydium LaunchLab", program: "LanMV9sAd7wArD4vJFi2qDdfnVhFxYSUg6eADduJ3uj" },
  { id: "meteora-dbc", name: "Meteora DBC", program: "dbcij3LWUppWqq96dh6gJWwBifmcGfLSB5D4DuSMaqN" },
  { id: "moonshot", name: "Moonshot", program: "MoonCVVNZFSYkqNXP6bxHLPL6QQJiMagDL3qcqUQTrG" },
];

/**
 * Live activity on each launchpad's onchain program, read straight from Solana:
 * the latest 1,000 transactions that touched the program (getSignaturesForAddress),
 * how fast they arrived (slot span x average slot time) and the share that failed onchain.
 */
export async function programActivity(env = process.env) {
  const url = env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com";
  const rpc = async (method, params = []) => {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 7000);
    try {
      const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: ctrl.signal });
      const j = await res.json();
      if (j.error) throw new Error(j.error.message);
      return j.result;
    } finally { clearTimeout(t); }
  };
  const samples = await rpc("getRecentPerformanceSamples", [10]);
  let slots = 0, secs = 0;
  for (const s of samples || []) { slots += s.numSlots || 0; secs += s.samplePeriodSecs || 0; }
  const slotSec = slots ? secs / slots : 0.4;
  const out = [];
  for (const p of PROGRAMS) {
    try {
      const sigs = await rpc("getSignaturesForAddress", [p.program, { limit: 1000 }]);
      if (!sigs?.length) { out.push({ id: p.id, name: p.name, program: p.program, sampled: 0 }); continue; }
      const sl = sigs.map((s) => s.slot);
      const span = Math.max(...sl) - Math.min(...sl) + 1;
      const failed = sigs.filter((s) => s.err).length;
      const lastTs = Math.max(...sigs.map((s) => s.blockTime || 0));
      out.push({
        id: p.id, name: p.name, program: p.program, sampled: sigs.length,
        txPerSec: +(sigs.length / (span * slotSec)).toFixed(sigs.length / (span * slotSec) < 1 ? 3 : 0),
        failedPct: Math.round((failed / sigs.length) * 100),
        spanSeconds: Math.round(span * slotSec),
        lastTxAt: lastTs ? new Date(lastTs * 1000).toISOString() : null,
      });
    } catch (e) {
      out.push({ id: p.id, name: p.name, program: p.program, error: String(e.message || e).slice(0, 120) });
    }
  }
  if (!out.some((x) => x.sampled)) throw new Error("program activity unavailable");
  return { programs: out, slotSeconds: +slotSec.toFixed(3), measuredAt: new Date().toISOString(), source: "Solana JSON-RPC: getSignaturesForAddress, getRecentPerformanceSamples" };
}
