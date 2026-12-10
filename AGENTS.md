# AGENTS.md

Operating notes for AI coding agents (Claude Code, Codex, Cursor, Copilot and others) working in this repository. Everything here is derived from the files actually in the tree, so trust it over guesses, and update it when the facts change.

## What this repository is

`hood-traders` (GitHub repo `robinhood-chain-traders`, npm package `hood-traders`) is a TypeScript framework and runnable fleet of three autonomous agents for Robinhood Chain (EVM, chain ID 4663, testnet 46630): `launch-sniper`, `momentum` and `premium-watch`. Each tick an agent observes, decides, simulates with a real `eth_call`, passes a risk engine, executes (paper fill or signed swap) and journals the result to SQLite. Paper mode is the default.

- Homepage: https://nirholas.github.io/robinhood-chain-traders/
- Source: https://github.com/nirholas/robinhood-chain-traders
- npm: https://www.npmjs.com/package/hood-traders (bin `hood-traders`)
- Language: TypeScript, ESM, Node 22.20+ or 24.5+
- License: proprietary, all rights reserved (see the LICENSE file)

## Repository layout

- `src/framework/`: `agent.ts` (tick loop), `fleet.ts` (agents, summary, kill), `risk.ts` (RiskEngine), `kill.ts` (KillSwitch), `journal.ts` (SQLite), `market.ts` (the only adapter to the `hoodchain` SDK), `config.ts` (`loadFleetConfig`), `load-env.ts` (`.env` loader), `banner.ts`, `strategy.ts` and `types.ts` (interfaces)
- `src/strategies/`: `launch-sniper.ts`, `momentum.ts`, `premium-watch.ts`
- `src/server/dashboard.ts`: HTTP API and static server for `dashboard/` (port 4670)
- `src/main.ts`: CLI entry (builds the fleet, starts the dashboard); `src/index.ts`: library exports
- `tests/unit/`: offline tests (strategies run against recorded snapshots in `tests/snapshots/`); `tests/e2e/`: live-network suite
- `docs/`: static site on GitHub Pages (`main:/docs`), edit the HTML by hand
- `plugins/hood-traders/`: Claude Code plugin with a run-and-inspect skill
- `scripts/`: snapshot and session capture helpers, `testnet-trade.ts`
- `Dockerfile`, `docker-compose.yml`: self-contained build from the repository root

## Setup

```bash
npm install
```

`better-sqlite3` is a native addon. If you install with `--ignore-scripts`, run `npm rebuild better-sqlite3` before `npm test`, or the journal tests fail to load the binding.

## Commands

| Task | Command |
|---|---|
| run the fleet (tsx, paper mode) | `npm run fleet` |
| dev with reload | `npm run dev` |
| build | `npm run build` |
| run the built bin | `npm start` |
| unit tests | `npm test` |
| live-network tests | `npm run test:e2e` |
| typecheck | `npm run typecheck` |
| refresh market snapshots | `npm run snapshot` |
| run with Docker | `docker compose up --build` |

There is no lint script. Run `npm test` and `npm run typecheck` before you consider a change finished. If a command fails on code you did not touch, say so in your report instead of silently skipping it.

## Money safety rules

- Never run `npm run testnet-trade`, set `HOOD_TRADERS_LIVE=1`, or provide `ROBINHOOD_CHAIN_PRIVATE_KEY` on your own. Live mode signs and broadcasts real transactions. Paper mode needs no key and is what to use for testing.
- Live mode needs both `HOOD_TRADERS_LIVE=1` and a valid `0x` plus 64 hex key. Keep it that way: never add a path that enables live mode from one flag, and never let a strategy bypass `RiskEngine.check`.
- The risk engine fails closed. A change that makes it approve more orders needs a test in `tests/unit/risk.test.ts`.
- Provide keys only through the environment, never in a file, a prompt or a command line, and never commit `.env`.
- Existing Stock Token eligibility text and checks (`HOOD_STOCK_TOKEN_ELIGIBLE`, `premium-watch` alerts-only default) are deliberate; do not extend, relax or remove them.

## Conventions

- TypeScript runs in strict mode; do not loosen `tsconfig.json` to make an error go away.
- `.env` is read from the working directory by `src/main.ts`; variables already in the environment win. Configuration is read through `loadFleetConfig(env)`.
- The dashboard kill route is `POST /api/kill`. Keep docs and the startup warning in sync with the real routes in `src/server/dashboard.ts`.
- Read the surrounding code before adding to it, and match its naming, file organisation and error-handling style.
- Keep `README.md` accurate: if a change alters behaviour, commands or configuration, update the docs in the same commit.
- Do not leave TODO comments, stub functions, placeholder data or commented-out code behind. Finish what you start or leave it out.
- Small, focused commits with a subject line that describes the change, not the act of committing.

## Where to raise things

- Bugs and feature requests: https://github.com/nirholas/robinhood-chain-traders/issues
- Questions and ideas: https://github.com/nirholas/robinhood-chain-traders/discussions
- Security issues: report privately at https://github.com/nirholas/robinhood-chain-traders/security/advisories/new, never in a public issue.
