# hood-traders: autonomous trading agents for Robinhood Chain

<!-- three.ws:badges -->
[![GitHub stars](https://img.shields.io/github/stars/nirholas/robinhood-chain-traders?style=flat&logo=github)](https://github.com/nirholas/robinhood-chain-traders/stargazers) [![Last commit](https://img.shields.io/github/last-commit/nirholas/robinhood-chain-traders?style=flat)](https://github.com/nirholas/robinhood-chain-traders/commits) [![PRs welcome](https://img.shields.io/badge/PRs-welcome-brightgreen?style=flat)](https://github.com/nirholas/robinhood-chain-traders/pulls) [![AI agent friendly](https://img.shields.io/badge/AI%20agents-AGENTS.md%20%2B%20llms.txt-6d5dfc?style=flat)](https://github.com/nirholas/robinhood-chain-traders/blob/HEAD/AGENTS.md)
<!-- /three.ws:badges -->


**hood-traders** (GitHub repo `robinhood-chain-traders`, npm package `hood-traders`) is a TypeScript
framework and runnable fleet of three autonomous agents for **Robinhood Chain** (EVM, chain ID 4663,
testnet 46630). They trade memecoins launched on NOXA and The Odyssey, watch Stock Token premium and
discount against Chainlink, enforce hard risk caps before every order, and journal every decision to
SQLite behind a live dashboard. It runs in paper mode by default and moves no funds until you opt in.

> ## ⚠ Risk disclaimer
> This software can autonomously sign and broadcast **real transactions with real funds** when
> run in live mode. Trading is risky. Strategies here are honestly documented, not guaranteed —
> **most new memecoin launches go to zero**, thin Stock Token pools can move against you, and
> software has bugs. Read the [strategy failure modes](#strategies) before funding a wallet.
> **Paper mode is the default and does not touch real funds.** Live mode requires you to set
> `HOOD_TRADERS_LIVE=1` **and** provide a funded private key — never enabled by accident. There
> are no guarantees, no warranty, and no recovery for funds lost to a bug, a bad market, or a
> misconfigured risk cap. Start in paper mode. Use a wallet you can afford to lose. You are
> responsible for every transaction this software signs on your behalf.

Built on [`hoodchain`](https://github.com/nirholas/robinhood-chain-sdk), the Robinhood Chain (chain ID 4663)
TypeScript SDK for Stock Tokens, Chainlink quotes, Uniswap v3 swaps, USDG, and launchpad watchers.
`hood-traders` talks to `hoodchain` directly through one adapter, `src/framework/market.ts`; it does
not use `hoodkit` or `hood-js`.

## What it does

- **Framework** (`src/framework/`): agent = strategy + wallet + risk budget + journal. Every tick
  runs observe → decide → simulate (a real Uniswap v3 `eth_call`) → risk-check (fail-closed) →
  execute → journal.
- **Three strategies** (`src/strategies/`): `launch-sniper`, `momentum`, `premium-watch` — each
  with an honestly documented edge hypothesis and failure modes (see [Strategies](#strategies)).
- **Live dashboard** (`dashboard/`): fleet overview, per-agent equity curve, open positions, the
  full decision journal (why each trade fired — or didn't), and a kill button.
- **Risk layer** (`src/framework/risk.ts`): per-agent position cap, daily spend cap, fleet-wide
  daily spend cap, slippage bound, and cooldown — every one enforced *before* execution, not
  advisory.
- **Kill switch** (`src/framework/kill.ts`): SIGINT/SIGTERM, a `KILL` file, or `POST /api/kill` —
  any of the three halts new orders across the whole fleet immediately. It never force-sells; it
  only stops taking on new risk.

## Quickstart — paper mode in 5 minutes

Paper mode simulates fills against **live** market data (real Chainlink prices, real Uniswap v3
quotes). It is a real simulation, not fake data. No wallet, no key, no config needed. Requires
Node.js 22.20+ or 24.5+.

Run the published package:

```bash
npx -y hood-traders
```

Or from a clone:

```bash
git clone https://github.com/nirholas/robinhood-chain-traders.git
cd robinhood-chain-traders
npm install
npm run build
npm run fleet
```

Open **http://localhost:4670** — the dashboard is live: fleet equity, per-agent P&L, open
positions, and the decision journal.

Or with Docker (same result, zero local Node/npm needed):

```bash
docker compose up --build   # from the repository root
```

### About `hoodchain`

`hood-traders` depends on [`hoodchain`](https://www.npmjs.com/package/hoodchain), the Robinhood
Chain TypeScript SDK, as a normal published npm dependency (`^0.1.1`) — `npm install` resolves it
from the registry like any other package. If you're developing the SDK and this fleet together,
clone [`robinhood-chain-sdk`](https://github.com/nirholas/robinhood-chain-sdk) as a sibling and
point `package.json` at `file:../robinhood-chain-sdk` for local iteration; revert to the published
semver before shipping.

## Going live

Live mode signs and broadcasts real transactions. It requires **both**:

```bash
cp .env.example .env
# edit .env:
HOOD_TRADERS_LIVE=1
ROBINHOOD_CHAIN_PRIVATE_KEY=0x...   # env var only — never hardcode a key
```

Missing either one keeps the fleet in paper mode — there is no accidental-live path. Every risk
cap in `.env.example` applies identically in live mode; they are not paper-mode-only guardrails.

The fleet reads `.env` from the working directory it is started in; a variable already set in the
shell wins over the file. The published npm release `hood-traders@0.2.1` predates that loader, so
with `npx hood-traders` export the variables in your shell instead of using `.env`.

**Stock Token trading** additionally requires `HOOD_STOCK_TOKEN_ELIGIBLE=true` — an explicit
affirmation that you are not a US/Canada/UK/Switzerland person, per the legal restriction on
these tokenized debt securities (issuer: Robinhood Assets (Jersey) Ltd). Without it,
`premium-watch` stays alerts-only and any Stock Token swap attempt throws
`StockTokenEligibilityError`. Memecoin trading (`launch-sniper`, `momentum`) is never gated.

## Architecture

See [`docs/architecture.html`](docs/architecture.html) for the full observe → decide → simulate →
risk-check → execute → journal diagram, and how the three strategies plug into it. Short version:

```
Market (hoodchain SDK, live RPC)
   │
   ▼
Strategy.tick(ctx) ──► Decision { intents[], alerts[] }
   │
   ▼
Agent: for each intent
   1. simulate  — real QuoterV2 eth_call, no state change
   2. price     — USD notional from the simulated fill
   3. risk gate — RiskEngine.check(...) — fails CLOSED
   4. execute   — paper: record the simulated fill
                  live:  buildSwapTx → approve → sendTransaction → wait for receipt
   5. journal   — every trade AND every refusal, into SQLite
```

A strategy can never bypass the risk gate — it proposes intents, the agent enforces every cap
before anything executes, paper or live.

## Strategies

Full docs with live examples: [`docs/strategies.html`](docs/strategies.html). Summary:

| Strategy | Edge hypothesis (short) | Primary failure mode |
|---|---|---|
| `launch-sniper` | Opening-minutes volatility on new launches is real; discipline (round-trip + deployer-concentration filters, mechanical exits) harvests a slice of it. | Most new launches go to zero — the stop loss fires often; this is negative-carry unless winners cover losers. |
| `momentum` | Tokens that survive to graduation and then break out on price reflect real demand, not launch-day noise. | Breakouts on thin pools are trivially fakeable by one wallet; price-only signal has no depth check. |
| `premium-watch` | Stock Token pools are thin and drift from the Chainlink oracle; buying the discount captures reversion. **Alerts-only by default** — trading requires explicit eligibility + opt-in. | A premium/discount can be *correct* (DEX reacting to news the ≤24h Chainlink heartbeat hasn't caught yet); fading it loses on purpose. No shorting primitive exists. |

Every strategy exposes its `meta.edge` / `meta.failureModes` at runtime (`strategy.meta`) — the
dashboard and docs pull the live values, not a stale copy.

## Configuration

All of `.env.example` is optional for paper mode. Key knobs:

| Var | Default | Meaning |
|---|---|---|
| `HOOD_NETWORK` | `mainnet` | `mainnet` (4663) or `testnet` (46630) |
| `HOOD_RPC_URL` | *(viem's public RPC)* | Optional paid RPC (Alchemy recommended for live trading) |
| `HOOD_TRADERS_LIVE` | `0` | Must be `1` (+ a valid key) to trade real funds |
| `HOOD_STOCK_TOKEN_ELIGIBLE` | `false` | Non-US-person affirmation gating Stock Token acquisition |
| `FLEET_MAX_DAILY_SPEND_USDG` | `250` | Hard ceiling across the whole fleet, USD/day |
| `AGENT_MAX_POSITION_USDG` | `50` | Per-agent, per-token position cap |
| `AGENT_MAX_DAILY_SPEND_USDG` | `100` | Per-agent daily spend cap |
| `AGENT_MAX_SLIPPAGE_BPS` | `100` | Per-agent slippage bound (1%) |
| `AGENT_COOLDOWN_SECONDS` | `60` | Minimum gap between an agent's trades |
| `KILL_FILE` | `./KILL` | Drop a file here to halt the fleet immediately |
| `DASHBOARD_PORT` | `4670` | Dashboard + API port |

## Kill switch

Three independent triggers, all wired the same way — any one halts new orders across every agent:

```bash
# 1. Ctrl-C the process (SIGINT), or `docker compose stop` (SIGTERM)

# 2. Drop the kill file
touch KILL          # local
touch data/KILL      # docker (mounted volume)

# 3. HTTP
curl -X POST http://localhost:4670/api/kill
```

The kill switch **never force-sells** — it stops new risk, it doesn't unwind existing positions.
Deciding whether to exit into whatever caused the panic is an explicit operator call.

## Development

```bash
npm run typecheck     # tsc --noEmit
npm test               # unit tests: risk, kill switch, journal, strategies, agent, config, dashboard
npm run test:e2e       # live-network E2E — see below
npm run snapshot        # capture a fresh live market snapshot into tests/snapshots/
npm run dev              # tsx watch — fleet + dashboard with hot reload
```

Unit tests never hit the network: strategy logic is tested against **real recorded market
snapshots** (`tests/snapshots/`, captured with `npm run snapshot`) fed through a scriptable fake
market, and risk/kill/journal tests are pure logic. `npm run test:e2e` is the one suite that talks
to live RPCs.

## Deploy

### Docker / Google Cloud Run (preferred)

```bash
docker build -t hood-traders .
docker run -p 4670:4670 -v hood-traders-data:/app/data hood-traders

# Cloud Run
gcloud run deploy hood-traders \
  --source . \
  --region us-central1 \
  --port 4670 \
  --set-env-vars HOOD_NETWORK=mainnet,FLEET_MAX_DAILY_SPEND_USDG=250 \
  --min-instances 1 --max-instances 1   # single instance — the journal is a local SQLite file
```

For live trading on Cloud Run, set `HOOD_TRADERS_LIVE` and `ROBINHOOD_CHAIN_PRIVATE_KEY` via
`--set-secrets` (Secret Manager), never `--set-env-vars`, and mount a persistent volume (Cloud Run
+ a GCS FUSE mount, or migrate the journal to Cloud SQL) so the decision journal survives restarts.

### Vercel

Vercel's serverless functions are not a fit for a long-running tick loop + stateful SQLite
journal — this is a **long-running process**, deploy it to Cloud Run, Fly.io, Railway, or any
always-on container host instead.

## What it does not do

- It does not short. Only long positions exist, so a Stock Token premium (DEX price above the oracle) is alert-only.
- It does not sell when the kill switch trips. The switch stops new orders and leaves open positions alone.
- It does not share a journal between processes. State is one local SQLite file, so run a single instance per database.
- It does not create or fund a wallet. Live mode uses the key you provide in `ROBINHOOD_CHAIN_PRIVATE_KEY`.

## FAQ

### What is hood-traders?

A TypeScript framework and a ready-to-run fleet of three agents for Robinhood Chain: `launch-sniper` (new NOXA launches and graduated pools), `momentum` (breakouts on graduated tokens) and `premium-watch` (Chainlink versus Uniswap v3 spread on Stock Tokens). Each agent is a strategy plus a risk budget plus a journal, and the framework runs observe, decide, simulate, risk-check, execute and journal on every tick.

### Does it spend real money by default?

No. Paper mode is the default and simulates fills against live Chainlink prices and Uniswap v3 quotes. Live mode needs both `HOOD_TRADERS_LIVE=1` and a `ROBINHOOD_CHAIN_PRIVATE_KEY` of the form `0x` plus 64 hex characters. If either is missing or malformed the fleet starts in paper mode, and the startup banner prints which mode is active.

### How do I run it without a wallet?

`npx -y hood-traders`, or clone the repository and run `npm install && npm run build && npm run fleet`, or `docker compose up --build`. Then open `http://localhost:4670` (set `DASHBOARD_PORT` to change it). No key and no configuration are needed for paper mode.

### Which strategies run, and how often?

`sniper-1` ticks every 4 seconds, `momentum-1` every 15 seconds and `premium-1` every 30 seconds. Defaults in code: `launch-sniper` enters with 0.01 WETH, takes profit at +60%, stops at -35% and exits after 30 minutes; `momentum` enters with 10 USDG on a 15% breakout over 6 samples with a 20% trailing stop and a 1 hour limit; `premium-watch` alerts at 50 bps between DEX and oracle price and never trades unless it is constructed with `enableTrading: true`. Edit `src/main.ts` to change them.

### What risk limits are enforced?

The risk engine runs before every order, paper or live, and refuses when it cannot approve: kill switch tripped, zero notional, cooldown (`AGENT_COOLDOWN_SECONDS`, 60 by default), slippage above `AGENT_MAX_SLIPPAGE_BPS` (100), position above `AGENT_MAX_POSITION_USDG` (50), agent daily spend above `AGENT_MAX_DAILY_SPEND_USDG` (100), and fleet daily spend above `FLEET_MAX_DAILY_SPEND_USDG` (250). Sells are exempt from the position and spend caps so a cap can never trap an agent in a losing position, but they still honor the kill switch, cooldown and slippage bound.

### How do I stop it?

Press Ctrl-C (or send SIGTERM), create the file named by `KILL_FILE` (default `./KILL`), or `curl -X POST http://localhost:4670/api/kill`. Each halts new orders across every agent. See [Kill switch](#kill-switch).

### Where are decisions stored, and how do I read them?

In SQLite at `./data/hood-traders.db` (override with `HOOD_TRADERS_DB`), in the `trades`, `decisions` and `equity` tables. The dashboard API serves them: `/api/summary`, `/api/agents`, `/api/agents/<id>/journal`, `/api/agents/<id>/trades`, `/api/agents/<id>/equity`, `/api/trades` and `/api/health`. Agent ids are `sniper-1`, `momentum-1` and `premium-1`. Refusals are journaled with the reason, not only fills.

### Can I add my own strategy?

Yes. Implement the `Strategy` interface (`id`, `title`, `quote`, `meta`, `tick`) and register it with `fleet.addAgents` in `src/main.ts`, or import `Fleet`, `loadFleetConfig` and the strategy classes from the `hood-traders` package. A strategy only proposes intents; the agent runs the simulation, the risk gate and the journal around it, so a strategy cannot bypass a cap.

### Does it work on testnet?

Set `HOOD_NETWORK=testnet` to point the fleet at Robinhood Chain testnet (chain ID 46630). The network and the address set come from `hoodchain`; strategies can only act on what exists on that chain.

## License

All rights reserved. See [LICENSE](LICENSE).

## Star History

[![Star History Chart](https://api.star-history.com/svg?repos=nirholas/robinhood-chain-traders&type=Date)](https://www.star-history.com/#nirholas/robinhood-chain-traders&Date)

<!-- three.ws:growth -->
## Support the project

If robinhood-chain-traders saves you time, **[star it on GitHub](https://github.com/nirholas/robinhood-chain-traders)**. Stars are how other developers and AI agents find the repositories worth trusting, and they cost you one click.

Know someone who would use it? [Post on X](https://twitter.com/intent/tweet?text=robinhood-chain-traders%3A%20A%20framework%20and%20runnable%20fleet%20of%20autonomous%20agents%20that%20trade%20Robinhood%20Chain%20memecoins%20and%20watch&url=https%3A%2F%2Fgithub.com%2Fnirholas%2Frobinhood-chain-traders) · [Share on Bluesky](https://bsky.app/intent/compose?text=robinhood-chain-traders%3A%20A%20framework%20and%20runnable%20fleet%20of%20autonomous%20agents%20that%20trade%20Robinhood%20Chain%20memecoins%20and%20watch%20https%3A%2F%2Fgithub.com%2Fnirholas%2Frobinhood-chain-traders) · [Share on LinkedIn](https://www.linkedin.com/sharing/share-offsite/?url=https%3A%2F%2Fgithub.com%2Fnirholas%2Frobinhood-chain-traders) · [Submit to Hacker News](https://news.ycombinator.com/submitlink?u=https%3A%2F%2Fgithub.com%2Fnirholas%2Frobinhood-chain-traders&t=robinhood-chain-traders%3A%20A%20framework%20and%20runnable%20fleet%20of%20autonomous%20agents%20that%20trade%20Robinhood%20Chain%20memecoins%20and%20watch) · [Share on Reddit](https://www.reddit.com/submit?url=https%3A%2F%2Fgithub.com%2Fnirholas%2Frobinhood-chain-traders&title=robinhood-chain-traders%3A%20A%20framework%20and%20runnable%20fleet%20of%20autonomous%20agents%20that%20trade%20Robinhood%20Chain%20memecoins%20and%20watch)

## Built for AI agents too

Coding agents and LLM tooling can read this repo directly: [AGENTS.md](./AGENTS.md), [llms.txt](./llms.txt), [llms-full.txt](./llms-full.txt). Point an agent at `https://github.com/nirholas/robinhood-chain-traders` and it has the context it needs.

## More from the same author

- [All repositories by nirholas](https://github.com/nirholas/nirholas#readme): the full catalog, grouped by topic
- [three.ws](https://three.ws): the platform for 3D AI agents with Solana wallets, a skill marketplace and x402 payments
- Questions or ideas: [open an issue](https://github.com/nirholas/robinhood-chain-traders/issues) or [start a discussion](https://github.com/nirholas/robinhood-chain-traders/discussions)

## Contributors

[![Contributors](https://contrib.rocks/image?repo=nirholas/robinhood-chain-traders)](https://github.com/nirholas/robinhood-chain-traders/graphs/contributors)

<!-- /three.ws:growth -->

<!-- nirholas:watermark -->

---

<p align="center">
  Built by <a href="https://github.com/nirholas"><b>nirholas</b></a> · <a href="https://x.com/nichxbt">@nichxbt</a> · <a href="https://github.com/nirholas">github.com/nirholas</a>
</p>

<!-- /nirholas:watermark -->
