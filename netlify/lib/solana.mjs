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
