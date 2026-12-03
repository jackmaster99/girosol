# GiroSOL ◎ the daily Solana roundup, in Portuguese and English

**Live:** https://girosol.netlify.app · **Track:** Long Tail, Analytics, Data & Media with CoinGecko Data · by [@jackmaster273](https://x.com/jackmaster273)

GiroSOL turns each day's Solana market data into a plain-language brief that beginners can read and creators can post. It shows what moved and **why**, in Brazilian Portuguese (default) or English. Its headline is a number nobody else shows: **how many tokens launched on Solana's launchpads 7 days ago still have real liquidity today.**

On 3 Dec 2026 the answer was **0 of 1,304** tokens: every token the main launchpads created in one full 2-hour window, 7 days earlier (not a sample). Only 30 of them had traded at all in the previous 24 hours.

![7-day survival, PT](docs/screenshots/01-survival-pt.png)

## What you get

| Panel | What it says |
|---|---|
| **7-day survival** (headline) | A **census** (every pool, no sampling) of the tokens created in one 2-hour window that ended 7 days ago on Pump.fun, Raydium LaunchLab, Meteora DBC, Bags and Moonshot: how many still have real liquidity, how many traded in 24h, how many left the launch curve, and who the survivors are. The method, n per launchpad and the exact window are shown on the page. |
| **SOL now** | Price, 24h/7d change, range, market cap and dominance, plus live network transactions/s and epoch read straight from Solana RPC. A CoinGecko Coin Insight is added only when one is about SOL. |
| **Top onchain gainers / losers** | Solana pools older than 3 days with ≥ $100k liquidity and volume. Each one gets plain-language *signals* computed from the data (volume pace, volume vs a small pool's liquidity, buyer/seller balance with enough wallets, moving with SOL for SOL-native tokens, stablecoin off-peg, a matching Coin Insight). They are signals, not confirmed causes, and the page says so. Suspected copycats, spoofed names and impossible liquidity figures are filtered out. |
| **Volume changing pace** | The most traded pools where the last hour runs far above or below the 24h average. |
| **New pools worth a look** | Pools under 24h old with ≥ $20k liquidity, ranked by volume. |
| **Trending** | Solana pools trending on GeckoTerminal. |
| **Sector rotation** | 24h market cap change for Solana sectors (memes, Pump.fun, LetsBonk, Bags, Believe, Moonshot) next to global narratives (AI agents, DePIN, RWA, DeFi…). Categories under $20M market cap are tagged "micro" and kept out of the post and cards. A day-over-day comparison appears once the archive has more than one day. |
| **Ready to post** | One single X post (no thread) in PT or EN, in a long version and a short one that fits X's 280 characters, plus three downloadable **1200×675 PNG cards** (survival, daily movers, sectors). Card text matches the post language, and every card carries "Data by CoinGecko API" and @jackmaster273. |
| **Archive** | One saved brief per UTC day, browsable from the date picker. |

![SOL, sectors and movers](docs/screenshots/02-sol-sectors-movers-pt.png)
![Ready to post, EN](docs/screenshots/03-share-en.png)
![Card: survival, PT](docs/screenshots/04-card-survival-pt.png)

## How CoinGecko API is used

CoinGecko API is the whole data layer. All calls run **server-side** in Netlify Functions, so the key never reaches the browser. Results are cached in Netlify Blobs: the market part refreshes at most every 30 minutes (~9 calls), and the survival census runs once a day (~130–170 calls, about 3 seconds). That is a small share of the Analyst plan's 500k monthly calls.

| Endpoint | Used for |
|---|---|
| `GET /onchain/pools/megafilter` (Analyst) | Gainers/losers (`sort=h24_price_change_percentage_*`, `reserve_in_usd_min`, `h24_volume_usd_min`, `pool_created_hour_min`), volume pace (`sort=h24_volume_usd_desc`), notable new pools (`pool_created_hour_max=24`) and the **survival cohort** (`dexes=<launchpad>` + `pool_created_hour_min/max` for four 2-hour windows ~7 days ago) |
| `GET /onchain/networks/solana/tokens/multi/{addresses}` | Token-level total liquidity across all pools, 24h volume and `launchpad_details` (graduated / migrated) for each sampled token |
| `GET /onchain/networks/solana/trending_pools` | Trending panel |
| `GET /coins/markets?ids=solana` | SOL price, change, range, market cap |
| `GET /global` | Total market and SOL dominance |
| `GET /coins/categories` | Sector rotation |
| `GET /insights` (Analyst) | AI Coin Insights, shown only when `related_coin_ids` matches a token on the page |

**Survival method.** For each launchpad DEX we page through megafilter (`pool_created_hour_min=168`, `pool_created_hour_max=170`, sorted by creation time) until the last page: every pool created in the 2-hour window that ended 7 days ago. We then look up each base token with `tokens/multi`. A token counts as **alive** if its liquidity summed across all its pools is ≥ $10,000 **and** its 24h volume is ≥ $1,000. That also counts tokens that graduated and migrated to another DEX. Limits: it is one 2-hour window, so it can differ at another time of day; Bags and Moonshot launch few tokens, so the page flags small n; "alive" thresholds are our definition, shown on the page.

Attribution: "Data by CoinGecko API" appears under every data panel, in the footer and on every share card. The footer also lists every endpoint behind the brief.

## How Solana is used

- **Solana onchain data is the subject.** Every pool, launchpad and token comes from Solana DEXes (network `solana`): Pump.fun, Raydium LaunchLab, Meteora DBC, Bags, Moonshot, PumpSwap, Raydium, Meteora and more. The survival rate follows SPL tokens from their launch pool to wherever their liquidity lives 7 days later.
- **Direct Solana RPC reads.** The brief calls Solana mainnet JSON-RPC (`getRecentPerformanceSamples`, `getEpochInfo`) to show live network transactions per second and epoch progress next to SOL's price.

## Run it yourself

Requirements: Node 20+ and a CoinGecko API key with Analyst access (megafilter, top movers and insights are Analyst+).

```bash
git clone https://github.com/jackmaster99/girosol && cd girosol
npm install
cp .env.example .env          # paste your COINGECKO_API_KEY into .env

# Option A: no Netlify account needed
npm run brief                 # builds today's brief into snapshots/<date>.json (~170 API calls)
npm run preview               # http://localhost:8888, serves the UI + snapshot
npm test                      # unit tests for the reasons, filters, post builder and cache merge

# Option B: full stack with Netlify Functions + Blobs
npx netlify-cli dev           # http://localhost:8888, /api/brief computes and caches live
```

Deploy: `npx netlify-cli deploy --prod`, then set `COINGECKO_API_KEY` as a secret environment variable for the Functions scope in Netlify. A scheduled function (`daily-snapshot`, 11:00 UTC = 08:00 in Brasília) builds the morning brief and saves the day to the archive even if nobody visits.

### Project layout

```
netlify/lib/brief.mjs        data pipeline: market brief, reasons, survival study
netlify/lib/cg.mjs           server-side CoinGecko client (key from env, retries, call log)
netlify/lib/solana.mjs       Solana JSON-RPC network pulse
netlify/lib/store.mjs        Netlify Blobs cache + daily archive
netlify/functions/           /api/brief, /api/archive, scheduled daily-snapshot
public/                      static UI (no framework): i18n, X post builder, canvas cards
scripts/                     local brief builder + zero-dependency preview server
```

## Built during the hackathon

GiroSOL was built from scratch for the Long Tail hackathon, starting 3 Dec 2026, and audited and hardened the same day (census survival, reason filters, failure handling, tests). It is a separate project from the author's Consumer Apps entry and shares no code with it.

## Known limits

- The survival number is for one 2-hour launch window per day, not the whole day.
- "Why it moved" lists are data signals, not proven causes; many long-tail movers honestly show "no clear cause".
- CoinGecko Coin Insights only appear when one mentions the token on screen (rare for long-tail tokens) and are in English.
- Transactions/s is the 10-minute average of all transactions reported by the RPC node.
- The day boundary is UTC.

---

Data by [CoinGecko API](https://www.coingecko.com/en/api). For information only, not financial advice. MIT license.
