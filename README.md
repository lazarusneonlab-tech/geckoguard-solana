# GeckoGuard — Solana Pre-Swap Token Safety Companion

**Plain-English pre-swap token safety check for everyday Solana users.**  
Live Demo: [https://lazarusneonlab-tech.github.io/geckoguard-solana/](https://lazarusneonlab-tech.github.io/geckoguard-solana/)  
Demo Video (1:07): [https://youtu.be/1hJI7-nnI90](https://youtu.be/1hJI7-nnI90)

GeckoGuard combines **live Solana Mainnet on-chain account inspection** with **Coingecko API & GeckoTerminal market depth** to translate risky token contract flags into a simple 0–100 traffic-light verdict (`SAFE TO EXPLORE` / `PROCEED WITH CAUTION` / `HIGH RISK — BE CAREFUL`) before a user swaps.

---

## Key Features
- **Instant Mint & Symbol Search:** Paste any Solana SPL or Token-2022 mint address, search by ticker (`JUP`, `BONK`, `WIF`), or test live tokens with 1-click presets — including **"Pick a Brand-New Pool (Risky)"**.
- **6 Plain-English Safety Checks** (each with an expandable *"What does this mean?"* beginner tooltip):
  1. **Supply Lock (Mint Authority)** — Can anyone print unlimited new tokens?
  2. **Wallet Freeze & Token-2022 Rules** — Can anyone lock your wallet or seize tokens (`permanentDelegate`, `transferFeeConfig`, etc.)?
  3. **Exit Liquidity** — Is there enough money in the pool to sell?
  4. **Buy vs. Sell Activity** — Are traders mostly buying or dumping?
  5. **Pool Age & Track Record** — Has this pool survived the high-risk launch window?
  6. **Coingecko Verification & GT Score** — Is the token verified beyond a fresh DEX pool?
- **Before You Swap Simulator:** Enter your planned USD swap size (`$25`, `$100`, `$500`, `$2,000`, or custom) to see estimated price impact against the top pool's real reserve depth — plus an explicit **Safety Gate** checkbox before opening Jupiter on `HIGH RISK` tokens.
- **Interactive 72-Hour Price & Volume Chart:** Hoverable SVG chart with OHLC price & hourly volume bars.
- **Live Solana Pool Radar:** Browse **Trending Pools** and **Brand-New Pools (Danger Radar)** and inspect any token in one click.
- **Wallet Connect & Local Watchlist:** Connect Phantom/Solflare (or load any address in read-only mode) to see live SOL balance, save tokens to your browser watchlist, and copy a plain-English warning card for Telegram/Discord/X.

---

## How Coingecko API is used

GeckoGuard uses both **Coingecko Onchain (GeckoTerminal) Solana endpoints** and the **Coingecko REST API** as core inputs to its safety engine:

1. **Token Onchain Market & Top Pools**  
   `GET https://api.geckoterminal.com/api/v2/networks/solana/tokens/{mint}?include=top_pools`  
   Fetches live USD price, FDV, market cap, 24h volume, total reserve USD, `coingecko_coin_id`, and top Solana DEX pools (liquidity USD, pool creation timestamp, 24h buys vs. sells transactions, 24h price change).
2. **Token Metadata & GT Score**  
   `GET https://api.geckoterminal.com/api/v2/networks/solana/tokens/{mint}/info`  
   Fetches token icon, description, social links, `gt_score`, and `gt_score_details`.
3. **72-Hour Historical OHLCV**  
   `GET https://api.geckoterminal.com/api/v2/networks/solana/pools/{pool}/ohlcv/hour?aggregate=1&limit=72`  
   Powers the interactive 72-hour price and volume chart.
4. **Live Discovery & Search**  
   - `GET /networks/solana/trending_pools?page=1`  
   - `GET /networks/solana/new_pools?page=1`  
   - `GET /search/pools?query={q}&network=solana`  
   Powers ticker search and the Live Solana Pool Radar ("Pick a Brand-New Pool").
5. **Coingecko Coin Directory Verification**  
   `GET https://api.coingecko.com/api/v3/coins/{coingecko_coin_id}` (or `https://pro-api.coingecko.com/api/v3/...` when an Analyst/Pro key is provided in `.env` or Settings)  
   Fetches market cap rank, All-Time High (ATH), and verification status.

All responses use a 60-second in-memory TTL cache with rate-limit retry handling, and every chart/radar/footer visibly attributes **Coingecko API** and **GeckoTerminal**.

---

## How Solana is used

1. **Direct Mainnet Mint Inspection (`getAccountInfo` with `jsonParsed`)**  
   Queries Solana Mainnet RPC (`https://solana-rpc.publicnode.com` by default, configurable in Settings or `.env`) on the token's mint account to inspect:
   - Program ownership: **SPL Token** (`TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA`) vs. **Token-2022** (`TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb`)
   - `mintAuthority` (revoked `null` vs. active pubkey)
   - `freezeAuthority` (revoked `null` vs. active pubkey)
   - Dangerous Token-2022 extensions (`permanentDelegate`, `transferFeeConfig`, `nonTransferable`, `defaultAccountState`)
   - Live slot number, decimals, and raw token supply
2. **Solana Wallet Integration & Live SOL Balance**  
   Supports **Phantom** and **Solflare** browser extensions (plus a read-only address mode) and queries `getBalance` via Solana Mainnet RPC.
3. **Solscan & Guarded Jupiter Swap Handoff**  
   Links directly to `solscan.io/token/{mint}` and opens `jup.ag/swap/SOL-{mint}` only after passing (or explicitly acknowledging) GeckoGuard's Safety Gate.

---

## Quick Start

```bash
git clone https://github.com/lazarusneonlab-tech/geckoguard-solana.git
cd geckoguard-solana
npm install
cp .env.example .env   # optional: add VITE_COINGECKO_API_KEY or VITE_SOLANA_RPC_URL
npm test               # run safety scoring & swap impact unit tests
npm run dev            # start local Vite dev server
npm run build          # production TypeScript + Vite build
```

---

## Screenshots

### 1. JUP — 100/100 Safe Verdict & 6 Plain-English Checks
![GeckoGuard JUP Safe Verdict](docs/screenshots/geckoguard-jup-safe.png)

### 2. 72-Hour Price Chart & Before-You-Swap Simulator
![GeckoGuard Chart and Swap Simulator](docs/screenshots/geckoguard-chart-simulator.png)

### 3. Brand-New Pool Caution Report & Live Danger Radar
![GeckoGuard Live Safety Report & Danger Radar](docs/screenshots/geckoguard-caution-radar.png)
