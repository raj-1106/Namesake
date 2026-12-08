# Namesake web app

The Next.js front end of [Namesake](../README.md): the coin check, creator registration, matches with the disown button, the public coin page and a read-only Blink.

Requires Node 24 or later.

```sh
npm ci
cp .env.example .env.local
npm run dev
```

Leave `NEXT_PUBLIC_API_BASE_URL` empty for sample mode, or point it at the backend for live data. All variables are described in [.env.example](.env.example).

Started from the `create-solana-dapp` Solana Kit Next.js template, with shadcn/ui components.
