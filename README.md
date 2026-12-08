<div align="center">

<img src="web/public/logo.svg" alt="Namesake logo" width="120">

# Namesake

**Say my name. Then disown the fake.**

Someone just launched a token using your name. Namesake tells you, and lets you
say publicly, onchain, that it isn't yours.

[![Live app](https://img.shields.io/badge/app-live-d97706.svg)](https://whosknocking.vercel.app)
[![License: MIT](https://img.shields.io/badge/license-MIT-d97706.svg)](LICENSE)
[![Solana](https://img.shields.io/badge/Solana-devnet-1c1917.svg)](#how-solana-is-used)
[![Node](https://img.shields.io/badge/Node-24%2B-1c1917.svg)](https://nodejs.org)
[![Next.js](https://img.shields.io/badge/Next.js-16-1c1917.svg)](https://nextjs.org)

[Live app](https://whosknocking.vercel.app) · [Try it](#try-it-in-60-seconds) · [How it works](#how-it-works) · [Setup](#setup)

</div>

---

## Try it in 60 seconds

**As a fan (no wallet):** open [this coin's page](https://whosknocking.vercel.app/mint/C2K27731JhWeypJ8UgiKaf5D7jFn8mHdoVtcvuvJpump), or paste any Solana coin address on the [home page](https://whosknocking.vercel.app).

**As a creator:** open [For creators](https://whosknocking.vercel.app/creator) with a wallet set to **devnet**, and sign the registration (free). Only tokens launched after you register are matched, so a common word gets results sooner. Disowning is a transaction and needs devnet SOL from [faucet.solana.com](https://faucet.solana.com).

**Blink data:** [the action for the same coin](https://whosknocking.vercel.app/api/actions/mint/C2K27731JhWeypJ8UgiKaf5D7jFn8mHdoVtcvuvJpump).

## What Namesake is

Anyone can launch a coin with your name on it in minutes. The person being impersonated often finds out late, and a fan about to buy has no simple way to ask "is this really theirs?"

Namesake watches new Solana tokens for the names a creator cares about. When one appears, the creator can sign a public statement that it is not theirs. A fan pastes the coin address and reads that statement before buying.

- **Creator:** registers a name, tickers and X handle, sees matching coins, and disowns them.
- **Fan:** checks a coin address. No wallet needed.

**Namesake does not tell you whether a coin is safe.**

## How it works

**CoinGecko finds the coins.** A long-running service subscribes to the `OnchainNewToken` WebSocket for Solana and matches every event against watched names, tickers and handles, ignoring case, spacing, accents, `$` and common lookalike characters.

**Solana carries the denial.** The creator signs a Memo transaction reading `namesake:disown:<mint>`. The server reads it back from the chain and checks the signer before showing it.

**Trust is stated, not assumed.** A signature proves a wallet, not a person. Every disown shows as **Unverified** until the team has checked by hand that the creator's X account posted that wallet address.

## Screenshots

All screenshots show **sample data**: the names, coins and transactions are made up.

![Landing page with a box to paste a coin address](docs/screenshots/landing.png)

![Public coin page showing an unverified disown](docs/screenshots/coin-unverified.png)

<div align="center">
<img src="docs/screenshots/coin-verified-phone.png" alt="Coin page with a verified disown, on a phone" width="280">
&nbsp;&nbsp;
<img src="docs/screenshots/disown-confirm-phone.png" alt="Creator matches with the disown confirmation, on a phone" width="280">
</div>

## What is live today

Checked on 8 December 2026.

| Piece | Evidence |
|---|---|
| Web app | [whosknocking.vercel.app](https://whosknocking.vercel.app) |
| Backend (AWS EC2, HTTPS) | [`/api/health`](https://52-64-81-219.sslip.io/api/health) answers `{"cluster":"devnet"}` |
| CoinGecko token stream | In the server logs the deployed service is subscribed to Solana; `/api/health` does not show this |
| CoinGecko REST data | Token info, pools and wallet trades were read from live responses by this code's parsers |
| Wallet and profile | A real wallet connected, signed the registration message, and the server stored the profile |
| Disown | A [devnet transaction](https://explorer.solana.com/tx/E1H8uZhaQ7oiCkMPM5ZyZcgSbeUFJtzNv1EifDZkkAg6js6Rn8m3iaLGoRJDFA44JPXyZ2UyzkfKM584jqT3wip?cluster=devnet) from a real wallet was verified by the server and shows as Unverified on [the coin's page](https://whosknocking.vercel.app/mint/5yF7LoDz6sz96J7d24VWzGhabLqhgPR5z3Hnp3Unpump) |
| Blink | The deployed action route returns a coin's disown status from the live backend |

**Not done yet:**

- No creator handle has been verified.
- The Blink has not been tried in a Blink client.
- Disowns run on devnet, while the coins being watched are mainnet coins. A devnet record is a test, not a public denial on the network where the coin trades.

## Web app pages

| Page | Purpose |
|---|---|
| `/` | Paste a coin address, or start as a creator |
| `/check` | Check a coin |
| `/creator` | Register what to watch, signed with a wallet |
| `/creator/matches` | Matching coins, coin facts and the **Disown this mint** button |
| `/mint/[mint]` | Public page: who disowned the coin, the transaction link and coin facts |

## How Coingecko API is used

| Source | Used for |
|---|---|
| WebSocket `OnchainNewToken`, filtered to Solana | New launchpad tokens, graduations and new DEX pools |
| `/onchain/networks/solana/tokens/{mint}/info` | Name, symbol, developer wallet, developer holding, X handle, launchpad |
| `/onchain/networks/solana/tokens/{mint}/pools` | Liquidity (summed over returned pools); buyers, buys and sells in 24h (first pool) |
| `/onchain/networks/solana/wallets/{developer}/trades?token={mint}` | The developer wallet's sales of that coin over the default window (documented as 7 days) |

- Events are matched locally; REST is called only for matches and for coins a visitor checks.
- Results are cached in SQLite: 15 minutes for success, 10 for not found, 2 for errors and for coins with no liquidity figure yet.
- The listener and public lookups have separate rate budgets, so visitors cannot starve the listener.
- Past launches by a developer are not shown; we know of no documented field that gives them.
- "Data provided by CoinGecko" appears beside coin data.

The REST client is adapted from Pre-sign Guard (see [Built during the hackathon](#built-during-the-hackathon)).

## How Solana is used

| Part | Use |
|---|---|
| Disown | A version 0 transaction with one Memo (`Memo4c2pN8afCj432Lb7RMVKi9PbQnnW7ewFFaV3oAH`): `namesake:disown:<mint>` |
| Verification | `getTransaction`: it must have succeeded, include a memo of the form `namesake:disown:<mint>`, and the fee payer must be a signer |
| Identity | The wallet is the account. Registration is a signed message naming the site, network, profile, nonce and time |
| Sharing | A read-only Blink at `/api/actions/mint/{mint}`, mapped by `/actions.json` |
| Network | Devnet by default. The Disown button stays off unless web and server report the same network |

There is no custom onchain program, and the server holds no private key.

## Trust and limitations

What you are trusting:

- **The Namesake team** to check X posts correctly and to run the server and database that decide what is shown.
- **CoinGecko** for new-token events and coin data. The "developer wallet" is the one CoinGecko lists.
- **The Solana RPC** the server queries.

Anyone can send a disown memo, so a coin's page and Blink show a disown only when its wallet has a profile whose name, ticker or X handle fits that coin. This stops random flags, not an impostor who registers someone else's name; that is why disowns stay **Unverified** until checked.

Known limits:

- Figures for a brand-new coin can be empty or out of date for several minutes, including "no developer sales found". Matched coins are checked again after about 5 minutes, and the page shows when figures were checked.
- A coin that copies only a creator's X handle, not the name or ticker, is not found.
- Short terms (under 6 characters) must match a whole word.
- Tokens launched while the service or its stream is down are missed.
- No alerts are sent; creators check the matches page.
- Creator profiles are not separated by network. Do not reuse a devnet database for mainnet.
- "Not disowned" never means safe, and a disown says nothing about any other coin.

## Under the hood

- **One Node service, no runtime dependencies:** WebSocket, SQLite and TypeScript execution come with Node 24.
- **Recovers by itself:** reconnects with backoff, replaces a silent stream after 90 seconds, and restarts under systemd.
- **Replay-resistant registration:** each signed message has a single-use nonce and expires after 5 minutes.
- **Sample mode:** with no API address set, the web app shows labelled made-up data and never asks a wallet to sign.

## Setup

Requires Node 24 or later. The token stream needs a CoinGecko Analyst plan or above.

### Backend

```sh
npm install
cp .env.example .env     # set COINGECKO_API_KEY
npm start -- [term...]
```

The API listens on port 8787 and stores data in `namesake.db`. Other settings are described in [.env.example](.env.example). Never commit the key.

### Web

```sh
cd web
npm ci
cp .env.example .env.local
npm run dev
```

- Leave `NEXT_PUBLIC_API_BASE_URL` empty for sample mode, or set it to `http://localhost:8787` for live data.
- The backend's `WEB_ORIGIN` must equal the web app's origin.
- `SOLANA_CLUSTER` and `NEXT_PUBLIC_SOLANA_CLUSTER` must match.

### Checks

```sh
npm test && npm run typecheck                      # repo root
cd web && npx tsc --noEmit && npm run lint && npm test && npm run build
```

### Verify a creator

After seeing the wallet address posted from their X account, run on the backend:

```sh
npm run verify-handle -- <wallet> <handle> <name...>
```

A verified profile is locked against further changes.

## Built during the hackathon

Namesake was started on 7 December 2026 for the Long Tail hackathon, Consumer track.

- **Built for it:** the token listener, matcher, storage, API, wallet-signed registration, disown verification, the web app's screens, the Blink and the deployment.
- **Reused:** the CoinGecko REST client in [src/coingecko.ts](src/coingecko.ts) is adapted from the client and response normalisers of Pre-sign Guard, an earlier project, without its in-memory cache, and then extended here.
- **Starting points:** the web app began from the `create-solana-dapp` Solana Kit Next.js template, with shadcn/ui components.

## Team

Solo developer: [@LathigraRaj](https://x.com/LathigraRaj) on X.

## Documentation

- [Deployment guide](deploy/DEPLOY.md): EC2 with systemd and Caddy, plus Vercel
- [Backend environment variables](.env.example)
- [Web environment variables](web/.env.example)

## License

[MIT](LICENSE)
