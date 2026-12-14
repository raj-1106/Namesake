<div align="center">

<img src="web/public/logo.svg" alt="Namesake logo" width="120">

# Namesake

**Say my name. Then disown the fake.**

Someone just launched a token using your name. Namesake tells you, and lets you
say publicly, onchain, that it isn't yours.

[![Live app](https://img.shields.io/badge/app-live-d97706.svg)](https://whosknocking.vercel.app)
[![License: MIT](https://img.shields.io/badge/license-MIT-d97706.svg)](LICENSE)
[![Solana](https://img.shields.io/badge/Solana-mainnet-1c1917.svg)](#how-solana-is-used)
[![Node](https://img.shields.io/badge/Node-24%2B-1c1917.svg)](https://nodejs.org)
[![Next.js](https://img.shields.io/badge/Next.js-16-1c1917.svg)](https://nextjs.org)

[Live app](https://whosknocking.vercel.app) · [Demo video](https://youtu.be/E0mQBqD0pOg) · [Try it](#try-it-in-60-seconds) · [How it works](#how-it-works) · [Setup](#setup)

</div>

---

## Try it in 60 seconds

**As a fan (no wallet):** open [this coin's page](https://whosknocking.vercel.app/mint/76htLDkYf8psiHh8M115AyR43V8BpCrc6MiWxrvMpump) (a demo coin the developer launched under their own name, then disowned), or paste any Solana coin address on the [home page](https://whosknocking.vercel.app).

**As a creator:** open [For creators](https://whosknocking.vercel.app/creator) with a wallet set to **mainnet**, and sign the registration (free). Only tokens launched after you register are matched, so a common word gets results sooner. An older coin can be disowned by pasting its address. Disowning is a real transaction that costs a network fee (about 0.000005 SOL for the developer's own disown) and the record cannot be deleted.

**Blink data:** [the action for the same coin](https://whosknocking.vercel.app/api/actions/mint/76htLDkYf8psiHh8M115AyR43V8BpCrc6MiWxrvMpump).

## What Namesake is

Anyone can launch a coin with your name on it in minutes. The person being impersonated often finds out late, and a fan about to buy has no simple way to ask "is this really theirs?"

Namesake watches new Solana tokens for the names a creator cares about. When one appears, the creator can sign a public statement that it is not theirs. A fan pastes the coin address and reads that statement before buying.

- **Creator:** registers a name, tickers and X handle, sees matching coins, and disowns them.
- **Fan:** checks a coin address. No wallet needed.

**Namesake does not tell you whether a coin is safe.**

## How it works

This describes the code in this repository. Parts of it are not on the live site yet; see [What is live today](#what-is-live-today).

**CoinGecko finds the coins.** A long-running service subscribes to the `OnchainNewToken` WebSocket for Solana and matches every event against watched names, tickers and handles, ignoring case, spacing, accents, `$` and common lookalike characters.

**Solana carries the denial.** The creator signs a Memo transaction reading `namesake:disown:<mint>`. The server reads it back from the chain and checks the signer before showing it. Before the web app or the Blink offers a signature, it asks the server whether fans would see that disown, and blocks signing if not.

**Trust is stated, not assumed.** A signature proves a wallet, not a person. Every disown shows as **Unverified** until the creator proves the wallet is theirs: they post the wallet address from their X account and paste the link to that post on their matches page. The server reads the post through X's public oEmbed endpoint and requires that the post's author is the profile's X handle and that its text contains the wallet address as a whole token. One wallet can be verified per handle. On a coin's page, only a verified disown is the headline. With unverified ones only, it says **Someone says this coin isn't theirs. We haven't confirmed who.** and keeps them in a closed "unverified claim" note.

## Screenshots

Taken from the live site on 9 December 2026. The coin page is a **real mainnet coin**: a demo coin the developer launched under their own name, then disowned. The landing and check pages show no coin data. The "What you will see" cards on the check page are made up and labelled as such.

![Landing page with a box to paste a coin address](docs/screenshots/mainnet-landing.png)

![Coin page: Raj Lathigra says this coin is not theirs, signed by a wallet and confirmed on X by the team, with CoinGecko coin facts](docs/screenshots/mainnet-coin-verified.png)

![Check page with a box to paste a coin address and made-up examples of what you will see](docs/screenshots/mainnet-check.png)

## What is live today

Checked on 10 December 2026. The table describes the deployed version.

| Piece | Evidence |
|---|---|
| Web app | [whosknocking.vercel.app](https://whosknocking.vercel.app) |
| Backend (AWS EC2, HTTPS) | [`/api/health`](https://52-64-81-219.sslip.io/api/health) reports the network (mainnet-beta) and whether the token stream is live |
| CoinGecko token stream | The deployed service is subscribed to Solana; `/api/health` showed the stream as live |
| CoinGecko REST data | Token info, pools and wallet trades were read from live responses by this code's parsers |
| Wallet and profile | A real wallet connected, signed the registration message, and the server stored the profile |
| Disown | A [mainnet transaction](https://solscan.io/tx/SQc4i9UigXZo1oC5KTZMbhFATwF7ZWwSsYMX4xT1mnzYJmZnrJ5yyND6XjRzsnsgaSYZqH4mZ4EDK9U2wmCcWrr) signed by a real wallet disowns a demo coin the developer launched on pump.fun under their own name. The server verified it, and the developer's [X post of the wallet address](https://x.com/LathigraRaj/status/2130628860802965708) was checked by hand to mark @LathigraRaj verified. On 14 December a second [mainnet transaction](https://solscan.io/tx/xVW51Nqmg19fqhhnubSDoTN5Y6xag8Af9apjnvZzvPyGXuSgwRBpVo918ph5fTEoeqreLFaVdM5ncpF6duuxs1Z) from the developer's second verified wallet (@rlathigra11) disowned the same coin from the web button, with one signature. [The coin's page](https://whosknocking.vercel.app/mint/76htLDkYf8psiHh8M115AyR43V8BpCrc6MiWxrvMpump) therefore lists two verified disowns, both from accounts the developer owns, and is headed by the newest one. An earlier test disown ran on devnet |
| Blink | The deployed action route returns a coin's disown status from the live backend. Its `actions.json` and GET response showed as Valid in an Actions inspector on 8 December, before the disown button was added |
| Name search | `GET /api/search?q=<name>` on the backend returns Solana coins already using a name, read from CoinGecko's Search Pools. On 10 December the `/check` page's "Search by name" box returned real coins for "bonk", with liquidity, buyers and pool age. Results are listed as coins that use the name, never as fakes |
| Telegram alerts | On `/creator/matches`, a creator signs a free message, opens a one-time link and presses Start in Telegram. On 10 December the bot answered "Linked." and, after `/stop`, "Alerts off." with the live backend. The same day a throwaway test profile watching the ticker `pepe` was linked, and the bot sent a message for a real new coin that matched it, in the same minute the server logged the match |
| Handle verification | On 10 December a second profile, `@rlathigra11`, was verified through the live site with no manual step: the developer posted that wallet's address from the account, pasted the link on the matches page, and the server read the post through X's oEmbed endpoint and marked the profile verified. Both verified accounts belong to the developer |
| Chain sync | On 14 December a [Memo transaction](https://solscan.io/tx/2Eio2HSuFg96JTjiJte2eMgV1Qzb9Qun2rwH68d91kceNCFtfGBThTF4qs49K377YjVLWDgN8Tv9Uu5bM9dyR6M7) was signed in MetaMask from a small local page, with no Namesake site involved. On its first pass after the server was restarted with the fix, the backend's sync found it in the creator wallet's transaction list, verified it and stored it, and [the coin's API report](https://52-64-81-219.sslip.io/api/mints/3JJsSJGFaXMHizs1esVst9bcdwL7sTNCQwnskRyzpump) lists it. The first live run found nothing, because the server's RPC provider returned an empty list for that call; listing now uses Solana's public endpoint. The wallet belongs to the developer's throwaway "Stipend" profile (unverified), and the coin is a stranger's coin that matched its test term |

**Not done yet:**

- Name search shows only coins that CoinGecko lists with a pool. A coin with no pool is invisible, and a name search is not a safety check.
- Two profiles are verified, and both belong to the developer (one for a demo coin they launched themselves). No outside creator has used Namesake yet, and it has not handled a fake launched by someone else.
- The Blink, including its disown button, has not been tried in a Blink client. We have not confirmed that dial.to is currently available, or what X needs to unfurl it (possibly registration with Dialect).

## Web app pages

| Page | Purpose |
|---|---|
| `/` | **Watch my name** (to `/creator`) as the main action, a made-up example, and a secondary box to check a coin address |
| `/check` | Check a coin by address, **Search by name** for coins already using a name, and a link to one real disowned coin |
| `/creator` | Connect a wallet, enter your name, tickers and X handle, then **Save and see my matches** (signed with the wallet) |
| `/creator/matches` | Matching coins, coin facts and the **Disown this coin** button. Below the list, **Disown an older coin by address** for coins that are not listed, such as ones launched before you registered. Optional **Telegram alerts** box, shown only when the server has a bot configured |
| `/mint/[mint]` | Public page: the verdict, who disowned the coin with transaction links, and coin facts. Unverified claims sit in a closed note |

## How Coingecko API is used

| Source | Used for |
|---|---|
| WebSocket `OnchainNewToken`, filtered to Solana | New launchpad tokens, graduations and new DEX pools |
| `/onchain/networks/solana/tokens/{mint}/info` | Name, symbol, developer wallet, developer holding, X handle, launchpad |
| `/onchain/networks/solana/tokens/{mint}/pools` | Liquidity (summed over returned pools); buyers, buys and sells in 24h (first pool) |
| `/onchain/networks/solana/wallets/{developer}/trades?token={mint}` | The developer wallet's sales of that coin over the default window (documented as 7 days) |
| `/onchain/search/pools?query=...&network=solana&include=base_token` | Name search: coins already using a name. Merged to one result per coin, filtered to name or ticker matches, cached for 60 seconds, limited per visitor and overall |

- Events are matched locally; REST is called only for matches, and for coins a visitor checks or a creator is about to disown.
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
| Chain sync | Every 5 minutes the backend lists each registered creator wallet's recent transactions (`getSignaturesForAddress`), keeps those with a `namesake:disown:` memo, verifies them the same way as above, and stores them. A disown signed in any wallet app counts without the site. The listing runs against its own RPC endpoint (`CHAIN_SYNC_RPC_URL`), within a cap of 30 calls a pass |
| Check it yourself | Each disown on the coin page has a "Check this yourself" section: the rule in one line and a copyable `curl` that calls `getTransaction` on Solana's public RPC for that disown's signature. On 14 December the command for the second disown's transaction returned no error, the memo `namesake:disown:<mint>`, and the expected wallet as first signer. It is not an in-browser check |
| Identity | The wallet is the account. Registration is a signed message naming the site, network, profile, nonce and time |
| Check before signing | `GET /api/mints/{mint}/disown-check?wallet=...` says whether fans would see the disown. Signing is blocked if the wallet has no profile, the coin does not match it, the check is unavailable or rate limited, or it is already disowned |
| Sharing | A Blink at `/api/actions/mint/{mint}`, mapped by `/actions.json`. Its label and title never mention unverified claims; the description gives their count |
| Blink disown | **Creators: disown this coin** (off in sample mode). After the same check, and a network comparison (see Network below), the route returns an unsigned version 0 Memo transaction for the posted account. The follow-up call to `/api/actions/mint/{mint}/recorded` records the signature through `POST /api/disowns`. Not tried in a Blink client |
| Network | The live deployment runs on mainnet-beta; a local run defaults to devnet. The web app's Disown button stays off unless web and server report the same network. The Blink's POST likewise returns no transaction if they differ, or if the server's network cannot be read |

There is no custom onchain program, and the server holds no private key.

## Trust and limitations

What you are trusting:

- **The Namesake team** to check X posts correctly and to run the server and database that decide what is shown.
- **CoinGecko** for new-token events and coin data. The "developer wallet" is the one CoinGecko lists.
- **The Solana RPC** the server queries.

Anyone can send a disown memo, so a coin's page and Blink show a disown only when its wallet has a profile whose name, ticker or X handle fits that coin. This stops random flags, not an impostor who registers someone else's name; that is why disowns stay **Unverified** until checked. The check before signing only says whether a disown would be shown, not who the signer is.

Known limits:

- Figures for a brand-new coin can be empty or out of date for several minutes, including "no developer sales found". Matched coins are checked again after about 5 minutes, and the page shows when figures were checked.
- The creator's X handle (2 or more characters) is watched as a term in coin names and tickers, like the name and tickers. A coin's linked X account (the CoinGecko `twitter_handle`) is compared with creators' handles only after the coin has already matched some watched term. So a coin that only links to the creator's X account, with none of the watched words in its name or ticker, is not found.
- Short terms (under 6 characters) must match a whole word.
- Tokens launched while the service or its stream is down are missed.
- Coin lookups that are not cached are limited per visitor address (2 a minute by default). Over the limit, the lookup fails until later. Blink clients that fetch through their own servers may share one limit between their users. Cached coins do not count against it; a matched coin is normally cached for a while after it is found.
- The web app passes the backend the visitor address it reads from `X-Forwarded-For`. That can be trusted only on Vercel, which [overwrites the header](https://vercel.com/docs/headers/request-headers); on another host a visitor might choose the value and avoid the limit.
- Telegram alerts need a bot token on the server. Without it the box is hidden and creators check the matches page. An alert message gives the coin's name and a link and never says whether the coin is fake or safe.
- Creator profiles are not separated by network. Do not reuse a devnet database for mainnet.
- "Not disowned" never means safe, and a disown says nothing about any other coin.

## Under the hood

- **One Node service, no runtime dependencies:** WebSocket, SQLite and TypeScript execution come with Node 24.
- **Recovers by itself:** reconnects with backoff, replaces a silent stream after 90 seconds, and restarts under systemd.
- **Stream status:** `/api/health` returns only `cluster` and `stream: { live, lastMessageAt }`. `live` means the socket is subscribed and received a frame, pings included, in the last 120 seconds.
- **Replay-resistant registration:** each signed message has a single-use nonce and expires after 5 minutes.
- **Sample mode:** with no API address set, the web app shows labelled made-up data and never asks a wallet to sign.

## Setup

Requires Node 24 or later. The backend needs a paid CoinGecko key: it exits without one, its REST calls use the Pro API, and the token stream needs the Analyst plan or above.

### Without a paid plan

- Use the [live app](https://whosknocking.vercel.app). It runs the deployed version.
- Or run only [the web app](#web) in sample mode, with `NEXT_PUBLIC_API_BASE_URL` unset. The data is made up and nothing is signed.
- A local web app pointed at `https://52-64-81-219.sslip.io` can show coin pages and the Blink's GET response, which are fetched server-side. Creator registration, matches and disowning do not work from it: the backend's CORS allows only the deployed web origin, and the signed profile message names the site.

### Backend

```sh
npm install
cp .env.example .env     # set COINGECKO_API_KEY
npm start -- [term...]
```

The API listens on port 8787 and stores data in `namesake.db`. Telegram alerts are optional: set `TELEGRAM_BOT_TOKEN` and `TELEGRAM_BOT_USERNAME` (see `.env.example`); keep the token out of git. Other settings are described in [.env.example](.env.example). Never commit the key.

### Web

```sh
cd web
npm ci
cp .env.example .env.local
npm run dev
```

- Leave `NEXT_PUBLIC_API_BASE_URL` empty for sample mode, or set it to `http://localhost:8787` for live data.
- The backend's `WEB_ORIGIN` must equal the web app's origin.
- Set `NAMESAKE_PROXY_KEY` to the same secret value on the backend and the web server. It is server-only; never give it a `NEXT_PUBLIC_` name. Without it, all lookups made by the web server share one per-address limit. The backend's limit is `PUBLIC_LOOKUPS_PER_IP_PER_MIN`.
- `SOLANA_CLUSTER` and `NEXT_PUBLIC_SOLANA_CLUSTER` must match.

### Checks

```sh
npm test && npm run typecheck                      # repo root
cd web && npx tsc --noEmit && npm run lint && npm test && npm run build
```

### Verify a creator

Creators verify themselves on their matches page (`POST /api/creators/:wallet/verify-handle` with the link to the post). The server fetches the post through X's oEmbed endpoint, trusts only the author the response reports, and requires the wallet address in the post text.

A team member can still verify by hand. After seeing the wallet address posted from their X account, run on the backend:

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
