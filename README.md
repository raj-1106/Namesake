<img src="web/public/logo.svg" alt="Namesake logo" width="120">

# Namesake

“Say my name.”

Someone just launched a token using yours. Namesake lets you prove it isn't you, onchain.

"Prove" has a limit: a signature proves control of a wallet, not who a person is. See [Trust](#trust-rule-and-trusted-parts).

Screenshots: to add, captured in sample mode and labelled as sample data.

## What it is

Namesake watches new Solana tokens for names a creator cares about, and records the creator's onchain statement that a coin is not theirs.

- **Creator:** registers a name, tickers and X handle, sees matching coins, and disowns them.
- **Fan:** checks a coin address before buying. Namesake does not say whether a coin is safe.

| Screen | Purpose |
|---|---|
| `/` | Choose "Check a coin" or "I'm a creator" |
| `/check` | Paste a coin address |
| `/creator` | Register what to watch (signed with a wallet) |
| `/creator/matches` | Matching coins, coin facts, **Disown** button |
| `/mint/[mint]` | Public page: who disowned the coin, transaction link, coin facts |

**Blink (read-only).** `GET /api/actions/mint/{mint}` returns a disabled action describing the disown status. It has no POST and nothing to sign. `/actions.json` maps `/mint/*` to it. Both are served by the web app. It has not been tested in any Blink client. dial.to may be unavailable, and unfurling on X may need approval in Dialect's Blink registry (neither was checked). The `X-Action-Version` value (2.4) has not been checked against an authoritative spec.

### Matching

The backend watches the terms given on the command line plus each creator's name, tickers and X handle (a handle needs at least 2 letters or digits). Matching ignores case, spacing, accents, a leading `$` and common lookalike characters. Terms shorter than 6 characters (after this normalising) must match whole words in a name, or the whole symbol.

When a newly matched token is enriched and its listed X handle equals a creator's handle, that is saved as a match too. Tokens that match no name or ticker term are not looked up for their X handle.

## Setup

Requires Node 24 or later.

### Backend

```sh
npm install
cp .env.example .env     # then set COINGECKO_API_KEY
npm start -- [term...]
```

The `OnchainNewToken` WebSocket needs a CoinGecko Analyst plan or above. Never commit the key. The other settings are described in `.env.example`. The API listens on port 8787 by default and stores data in `namesake.db` (SQLite).

### Web

```sh
cd web
npm ci
cp .env.example .env.local
npm run dev
```

- With `NEXT_PUBLIC_API_BASE_URL` empty, the app runs in [sample mode](#sample-mode).
- For live mode, set it to the backend URL (locally `http://localhost:8787`).
- The backend's `WEB_ORIGIN` (default `http://localhost:3000`) must equal the web app's origin. It is used for CORS and is part of the signed profile message.
- `SOLANA_CLUSTER` (backend) and `NEXT_PUBLIC_SOLANA_CLUSTER` (web) must match.

### Checks

```sh
# repo root
npm test
npm run typecheck

# in web/
npx tsc --noEmit
npm run lint
npm run build
```

`npm test` in `web/` also runs `tests/app.test.tsx`, which starts a local Surfpool that reads from a mainnet RPC (`SOLANA_TEST_REMOTE_RPC_URL`, or the public endpoint), so it needs network access.

## How CoinGecko API is used

| Source | Used for |
|---|---|
| WebSocket `OnchainNewToken`, filtered to Solana | New launchpad tokens, graduations and new DEX pools |
| REST `/onchain/networks/solana/tokens/{mint}/info` | Name, symbol, developer wallet, developer holding, X handle, launchpad |
| REST `/onchain/networks/solana/tokens/{mint}/pools` | Liquidity (summed over the returned pools); buyers, buys and sells in 24h (first pool only) |
| REST `/onchain/networks/solana/wallets/{developer}/trades?token={mint}` | Developer wallet sales of that mint, over the endpoint's default window (documented as 7 days) |

- **Calls:** one enrichment makes up to three REST calls (info, pools, trades). Pools are requested only if info succeeds, and trades only if a developer wallet is listed.
- **Cache (SQLite):** 15 minutes for a successful info lookup, 10 minutes for not found, 2 minutes for an error. If pools or trades fail while info succeeds, the result is still cached for 15 minutes, keeping earlier figures where it can.
- **Rate budgets:** the listener (`COINGECKO_CALLS_PER_MIN`, default 30) and public lookups (`COINGECKO_PUBLIC_CALLS_PER_MIN`, default 15) have separate budgets, so public traffic cannot use up the listener's. Each HTTP call counts.
- **On-demand lookups:** `GET /api/mints/{mint}` enriches a mint the listener never saw, within the public budget.
- **Only the first page of developer trades is read.** If there are more, the UI treats the figures as partial.
- **Past launches by a developer are not shown.** We know of no documented field that gives them.
- **Attribution:** "Data provided by CoinGecko" appears with the coin facts. A live Blink that shows a coin name or symbol says "Data from CoinGecko."

How far the response handling is backed:

| Response | Evidence |
|---|---|
| Token info | Tests use a recorded fixture in `tests/fixtures/`. `PLAN.md` records a live 200 on 7 Dec 2026. |
| Token pools | Tests use a recorded fixture. Not confirmed live through the running app. |
| Wallet trades | Built from the documentation. Tests use synthetic data. **Unconfirmed live.** |
| WebSocket | `PLAN.md` records live Solana events on 7 Dec 2026. The automated tests do not connect to CoinGecko. |

The REST client is adapted from Pre-sign Guard.

## How Solana is used

### Disown (SPL Memo)

The creator signs a transaction with one memo:

```
namesake:disown:<mint>
```

The web app sends a version 0 transaction using Memo v4 (`Memo4c2pN8afCj432Lb7RMVKi9PbQnnW7ewFFaV3oAH`). The server also accepts the v3 and v1 memo programs.

The server then reads the transaction with `getTransaction` (`jsonParsed`, `confirmed`) and accepts it only if:

- the transaction succeeded,
- a top-level memo is exactly the prefix followed by a valid address, and
- the fee payer is a signer. That wallet is recorded as the disowner.

The first disown per mint, wallet and cluster is kept. A wallet does not need a registered profile to disown; such a record has no name and shows as unverified.

### Profile registration (signed message)

Registering or editing a profile needs a message signature, not a transaction. The message includes the site origin, cluster, wallet, name, tickers, X handle, a nonce and the issue time. The server checks the ed25519 signature, rejects messages more than 300 seconds from its clock, and rejects a reused nonce. The wallet must support `solana:signMessage`.

### Cluster

Devnet is the default. For mainnet, set both `SOLANA_CLUSTER` and `NEXT_PUBLIC_SOLANA_CLUSTER` to `mainnet-beta`. In live mode the Disown button stays off unless `/api/health` reports the same cluster as the web app.

Coin data from CoinGecko is always mainnet, so on devnet a disown is a test record about a mainnet coin.

### Blink

The read-only action described above. Its `X-Blockchain-Ids` header follows the web app's cluster.

## Trust rule and trusted parts

**A signature proves a wallet, not a person.** Anyone can sign with any wallet and type any name.

A profile and its disowns show as **Unverified** until the team has checked by hand that the X account posted the wallet address. Only after that check, from the repo root on the backend:

```sh
npm run verify-handle -- <wallet> <handle> <name...>
```

The handle and name must match the stored profile. A verified profile is locked: further changes get HTTP 409.

What you are trusting:

- **The Namesake team:** to do the X check correctly, and to run the server and database that decide what is shown.
- **CoinGecko:** for new-token events and coin data. The "developer wallet" is the one CoinGecko lists; sales from other wallets do not show.
- **The Solana RPC the server queries:** to report transactions correctly.

**"Not disowned" never means safe,** and a disown does not make any other coin safe or endorsed.

## Sample mode

When `NEXT_PUBLIC_API_BASE_URL` is empty, the web app uses built-in data. Names, handles, addresses and signatures are fictional, and a "Sample data" banner is shown. Disown signing is simulated and nothing is sent. Registration is not saved, though the creator form still asks you to connect a wallet.

## Known limits and not verified live

- Signing with a real wallet, end to end, has not been verified.
- The wallet-trades and pools response shapes are not confirmed live (see the table above).
- The Blink has not been tested in any client.
- `TRUST_PROXY_HOPS` must equal the real number of proxy hops, and the API port must be reachable only through the proxy. Otherwise the per-IP limit on profile changes can be bypassed or shared by all users. See the hop test in `deploy/DEPLOY.md`.
- Public mainnet RPC may refuse browser traffic. Set `NEXT_PUBLIC_SOLANA_RPC_URL` to a provider endpoint; the value is visible to everyone.
- The Blink's `X-Blockchain-Ids` follows the web app's cluster, so production should use `mainnet-beta`.
- Tokens launched while the backend or its stream is down are missed. `/api/health` does not show whether the stream is alive.
- No alerts are sent; creators check the matches page.
- Creator profiles, including verified flags, are not separated by cluster. Do not reuse a devnet database for mainnet.

## Deploy

See [`deploy/DEPLOY.md`](deploy/DEPLOY.md). It is prepared, not deployed.
