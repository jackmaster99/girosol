# GiroSOL ◎ how long a Solana launchpad token lives, plus the daily market brief

**Live:** https://girosol.netlify.app · **Track:** Long Tail, Analytics, Data & Media with CoinGecko Data · by [@jackmaster273](https://x.com/jackmaster273)

Every day thousands of tokens launch on Solana's launchpads. GiroSOL counts **all of them** (a census, not a sample) and answers the question nobody shows with data: **how long does a launchpad token actually live?** Around it sits a plain-language daily brief of the Solana market, in Brazilian Portuguese (default) or English, with a ready-to-post X text and share cards.

**On 3 Dec 2026:**
- **0 of 2,299** tokens launched on Pump.fun, Raydium LaunchLab, Meteora DBC and Bags in one hour ~7 days earlier still had real liquidity (≥ $10k and trading).
- **Half of the tokens stop trading before they are 1 day old.** Share still trading: 92% at 6 hours → 27–39% at 1 day → 2.4% at 3 days → 0.5% at ~7 days.
- Only ~2% of Pump.fun launches ever leave the bonding curve.
- On the network, 29–82% of the latest transactions that call the Pump.fun program **fail** (it swings minute to minute), read straight from Solana RPC.

![Survival and lifecycle, PT](docs/screenshots/01-survival-lifecycle-pt.png)

## What you get

| Panel | What it says |
|---|---|
| **~7-day survival** (headline) | Census of every token created in one hour, 165–166 hours ago, on Pump.fun, Raydium LaunchLab, Meteora DBC, Bags and Moonshot: how many still have real liquidity, how many traded in 24h, how many left the launch curve, and who survived. Method, n per launchpad and the exact window are on the page. |
| **How long a token lives** (new) | The time-to-death curve: nine cohorts (1 hour of launches each, aged 1h, 6h, 1–6 days and ~7 days), each fully counted. Share still trading and share with real liquidity, per age. Plus a launch-day table (same hour of day, 1 to ~7 days ago) and an automatic headline: *improving / worsening / steady*, only when a two-proportion z-test says the change is not noise. A census-by-census series grows every day in the archive. |
| **Launchpad pulse on the network** (new) | Solana RPC `getSignaturesForAddress` on each launchpad program (Pump.fun, PumpSwap, Raydium LaunchLab, Meteora DBC, Moonshot): transactions per second right now and the share that failed onchain, next to how many tokens the census saw being created per hour. |
| **SOL now** | Price, 24h/7d change, range, market cap, dominance, network transactions/s and epoch (RPC). A CoinGecko Coin Insight appears only when one is about SOL. |
| **Sector rotation** | Split in two: **Solana sectors** (Solana memes, Pump.fun, LetsBonk, Bags, Believe, Moonshot ecosystems) and **global narratives** (AI agents, DePIN, RWA, DeFi…, all chains). Categories under $20M are tagged "micro" and kept out of posts and cards. |
| **Top onchain gainers / losers** | Tokens **listed on CoinGecko** (`checks=on_coingecko`), pools older than 3 days with ≥ $150k liquidity and volume. Each mover gets data-backed signals: 24h volume vs its own 7-day daily average and 7-day high/low breaks (daily OHLCV), buyer vs seller wallets (≥ 60 wallets), last-hour pace, thin liquidity, CoinGecko **news** or **Coin Insights** tagged to the token, moving with SOL (SOL-native only), stablecoin off-peg, and the week's change as context. Tokens with no qualifying signal are labelled "No clear cause in today's data" instead of getting an invented reason. |
| **Volume changing pace · New pools · Trending** | Last hour vs 24h pace on the most traded pools; pools under 24h with ≥ $20k liquidity; GeckoTerminal trending. |
| **Ready to post** | One single X post (no thread) in PT or EN, long or short (≤ 280 characters), plus four **1200×675 PNG cards**: survival, lifecycle curve, daily movers, sectors. Card text matches the post language; every card carries "Data by CoinGecko API" and @jackmaster273. |
| **Archive** | One saved brief per UTC day. |

![Launchpad pulse and SOL](docs/screenshots/02-pulse-sol-pt.png)
![Movers with data-backed signals](docs/screenshots/03-movers-pt.png)
![Ready to post, EN, with the four cards](docs/screenshots/04-share-en.png)

## How CoinGecko API is used

CoinGecko API is the data layer. All calls run **server-side** (Netlify Functions); the key never reaches the browser. Results live in Netlify Blobs.

| Endpoint | Used for |
|---|---|
| `GET /onchain/pools/megafilter` (Analyst) | **Launch census**: `dexes=<launchpad>` + `pool_created_hour_min/max` paged to the last page, for nine 1-hour windows a day. Movers: `sort=h24_price_change_percentage_*` with `reserve_in_usd_min`, `h24_volume_usd_min`, `pool_created_hour_min=72`, `checks=on_coingecko`. Volume pace and new pools. |
| `GET /onchain/networks/solana/tokens/multi/{addresses}` | Census lookups, 30 tokens per call: total liquidity across all pools, 24h volume and `launchpad_details` (graduated / migrated) |
| `GET /onchain/networks/solana/pools/{pool}/ohlcv/day` | Daily candles for the movers: volume vs the previous 7 days, 7-day high/low, week change |
| `GET /onchain/networks/solana/trending_pools` | Trending panel |
| `GET /news` | News tagged to a token (`related_coin_ids`), shown as a signal with its source |
| `GET /insights` (Analyst) | AI Coin Insights, shown only when `related_coin_ids` matches a token on screen |
| `GET /coins/markets?ids=solana` · `GET /global` · `GET /coins/categories` | SOL, dominance, sector rotation |

**Census method.** For each cohort age and launchpad we page through megafilter (sorted by creation time, 20 pages in parallel) until the last page, so every pool created in that hour is counted. Each base token is then looked up with `tokens/multi`. **Alive** = liquidity summed across all the token's pools ≥ $10,000 **and** 24h volume ≥ $1,000 (this follows tokens that graduated and migrated to another DEX). **Still trading** = any volume in the last 24h. The headline uses hour 165, not 168: GeckoTerminal's pool index starts dropping pools close to 7 days old (on 3 Dec: ~2,000 Pump.fun pools per hour up to hour 167, 658 at hour 168, under 100 from 9 days on), and 165 keeps the count whole.

**Call budget.** A full day's census is ~2,100 calls (nine cohorts of ~1,700–2,300 tokens), built by a scheduled function in ~10 steps of ≤ 250 calls, 10 minutes apart, so it never comes near the 500 calls/minute limit or the function time limit. The market part is ~25 calls and refreshes at most hourly. Together that is ~85k calls a month, well under the Analyst plan's 500k.

Attribution: "Data by CoinGecko API" appears under every data panel, in the footer and on every share card; the footer lists every endpoint behind the brief.

## How Solana is used

- **The subject is Solana's launch economy.** Every pool, launchpad and token comes from Solana DEXes. The census follows SPL tokens from their launch pool to wherever their liquidity lives up to 7 days later.
- **Direct Solana RPC reads.** `getSignaturesForAddress` on each launchpad's onchain program (1,000–3,000 latest transactions) gives live program activity and the failed-transaction share; `getRecentPerformanceSamples` gives slot time and network transactions/s; `getEpochInfo` gives the epoch. Set `SOLANA_RPC_URL` to use your own RPC.

## Run it yourself

Requirements: Node 20+ and a CoinGecko API key with Analyst access (megafilter and insights are Analyst+).

```bash
git clone https://github.com/jackmaster99/girosol && cd girosol
npm install
cp .env.example .env          # paste your COINGECKO_API_KEY into .env

# Option A: no Netlify account needed
npm run lifecycle             # today's launch census -> snapshots/life-<date>.json (~5 min, ~2,100 calls, paced)
npm run brief                 # market brief + census -> snapshots/<date>.json (~25 calls)
npm run preview               # http://localhost:8888, serves the UI + snapshot
npm test                      # 14 unit tests: census math, trend test, signals, filters, posts, cache merge

# Option B: full stack with Netlify Functions + Blobs
npx netlify-cli dev
npx netlify-cli functions:invoke lifecycle-worker   # one census step (repeat until "done")
npx netlify-cli functions:invoke daily-snapshot     # the 08:00 Brasília snapshot
```

Deploy: `npx netlify-cli deploy --prod`, then set `COINGECKO_API_KEY` as a secret environment variable for Functions. Two scheduled functions run in production: `lifecycle-worker` (every 10 minutes from 00:00 to 02:59 UTC only, 18 runs a day; builds the day's census in ~10 steps and is a single Blobs read once the day is done) and `daily-snapshot` (11:00 UTC = 08:00 in Brasília; saves the day's brief to the archive even if nobody visits).

### Project layout

```
netlify/lib/lifecycle.mjs    launch census: resumable steps, survival, time-to-death curve, trend test
netlify/lib/brief.mjs        market brief: movers, OHLCV/news signals, filters, sectors
netlify/lib/cg.mjs           server-side CoinGecko client (key from env, retries, call log)
netlify/lib/solana.mjs       Solana JSON-RPC: network pulse + launchpad program activity
netlify/lib/store.mjs        Netlify Blobs: daily archive, census state, history, worker
netlify/functions/           /api/brief, /api/archive, scheduled lifecycle-worker and daily-snapshot
public/                      static UI (no framework): i18n, charts, X post builder, canvas cards
scripts/                     local census + brief builders, zero-dependency preview server
tests/                       node:test unit tests
```

## Built during the hackathon

GiroSOL was built from scratch for the Long Tail hackathon, starting 3 Dec 2026. It is a separate project from the author's Consumer Apps entry and shares no code with it.

## Known limits

- Each cohort is one hour of launches; the share still trading at 1 day moved between 27% and 39% in two censuses an hour apart on 3 Dec, so read single points as ± several points. The ~7-day headline (0 alive) has been the same in every census so far.
- The day-over-day trend needs at least two daily censuses; the series started on 3 Dec 2026. Earlier days cannot be rebuilt honestly because the API has no history of a token's liquidity.
- Launch-day graduation is compared on Pump.fun only (each launchpad has its own graduation rule; Meteora DBC reports most pools as completed).
- Program activity is a snapshot of the latest 1,000–3,000 transactions, so tx/s and failure share move a lot from minute to minute.
- Signals in "why it moved" are evidence from the data, not proven causes. News and insights are in English.
- The day boundary is UTC.

---

Data by [CoinGecko API](https://www.coingecko.com/en/api). For information only, not financial advice. MIT license.
