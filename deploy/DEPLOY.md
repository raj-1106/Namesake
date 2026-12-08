# Deploying Namesake on Fly.io

You run these. Nothing here has been deployed or built yet. Run from the repo root in WSL.

Two apps: `namesake-api` (one Machine plus a 1 GB volume) and `namesake-web`.

## Cost (fly.io/docs, read 8 Dec 2026)
- Without a card: $1 of credit, expiring after 7 days. Add a card before launch.
- shared-cpu-1x 512 MB in `iad`: $3.69/month each, so about $7.38 for both, plus volume ($0.15/GB) and outbound traffic.
- That is over the Free plan's $5. Going over moves the organization to Pay As You Go and bills the whole month.

## 1. Before the first deploy
1. Pick two free app names and a region. Edit `app`, `primary_region` and every URL in `deploy/fly.backend.toml` and `deploy/fly.web.toml`.
2. Check locally: `npm run typecheck && npm test && (cd web && npm ci && npm run ci && npm audit)`
3. Commit, so that each release maps to a commit.
4. Install flyctl and sign up:

```sh
curl -L https://fly.io/install.sh | sh   # then add it to PATH as the installer says
fly auth signup                          # or: fly auth login
```

Add a card in the dashboard and set a spend alert on the Billing page.

## 2. Backend

```sh
API=namesake-api     # your names
WEB=namesake-web
REGION=iad              # same as primary_region

fly apps create $API
fly apps create $WEB
fly volumes create namesake_data -a $API -r $REGION -s 1 --snapshot-retention 30

# Secrets go from .env to Fly without being printed.
grep -E '^(COINGECKO_API_KEY|SOLANA_RPC_URL)=.' .env | fly secrets import -a $API --stage
fly secrets list -a $API      # names and digests only

fly deploy . --config deploy/fly.backend.toml --dockerfile "$PWD/deploy/Dockerfile.backend" \
  --ignorefile "$PWD/deploy/backend.dockerignore" --ha=false
```

`SOLANA_RPC_URL` in `.env` must belong to the cluster being deployed. If it does not, set the right one with `fly secrets set` or leave it out.

Keep exactly one backend Machine (`--ha=false` every time): a second one would have its own database and listener.

The first start creates an empty database. Local `namesake.db` is not uploaded.

## 3. Web

```sh
fly deploy web --config ../deploy/fly.web.toml --dockerfile "$PWD/deploy/Dockerfile.web" \
  --ignorefile "$PWD/deploy/web.dockerignore" --ha=false
```

## 4. Verify

```sh
curl -fsS https://$API.fly.dev/api/health          # {"cluster":"devnet"}
curl -sSI http://$API.fly.dev/api/health           # redirect to https
curl -sSI -H "Origin: https://$WEB.fly.dev" https://$API.fly.dev/api/health | grep -i access-control-allow-origin
curl -sSI https://$WEB.fly.dev/                    # 200, HSTS, X-Frame-Options
curl -sS  https://$WEB.fly.dev/actions.json
curl -sSi https://$WEB.fly.dev/api/actions/mint/So11111111111111111111111111111111111111112
#   check x-blockchain-ids, and that "icon" starts with your web URL
fly status -a $API && fly checks list -a $API
fly logs -a $API          # "Listening on port 8787 (...)", then "N events seen" with N rising
```

`/api/health` does not show whether the CoinGecko stream is alive; only the logs do.

### Proxy hop count (do not skip)
Each request below sends a different forged address. These are invalid writes and store nothing.

```sh
for i in $(seq 1 12); do
  curl -s -o /dev/null -w '%{http_code}\n' -X PUT -H "X-Forwarded-For: 203.0.113.$i" \
    https://$API.fly.dev/api/creators/x
done
```

- Expected: ten `400`, then `429`.
- Never `429`: forged addresses are trusted. `TRUST_PROXY_HOPS` is too high.
- Then at once send one such request from another network (phone data). It must return `400`. A `429` means all users share one bucket: `TRUST_PROXY_HOPS` is too low.

### Browser smoke test
Connect wallet, register a creator, sign a disown, open `/check` and `/mint/<address>`, reload each page, disconnect.

Then restart the backend (`fly apps restart $API`) and confirm the creator is still there.

## 5. Mainnet launch (11 Dec)

Do not reuse the devnet database: creator profiles, including verified flags, are not separated by cluster.
Create new production apps (new names, new volume) with their own copies of the two toml files, and keep devnet apart or stop it.

- [ ] `SOLANA_CLUSTER` and `NEXT_PUBLIC_SOLANA_CLUSTER` are both `mainnet-beta`.
- [ ] `/api/health` returns `mainnet-beta`.
- [ ] `x-blockchain-ids` on the action route is `solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp` (it follows the web build's cluster).
- [ ] `WEB_ORIGIN` equals the web origin exactly, no trailing slash. It is also part of the signed profile message.
- [ ] `NEXT_PUBLIC_SITE_URL` is that same origin; `NEXT_PUBLIC_API_BASE_URL` is the production API.
- [ ] `NEXT_PUBLIC_SOLANA_RPC_URL` is a provider endpoint. Solana says public RPC is not for production, and it may refuse browser traffic. The value is visible to everyone: use a key restricted to your domain. The websocket URL is derived by replacing `http` with `ws`; check your provider serves both.
- [ ] Backend `SOLANA_RPC_URL` is a mainnet endpoint, set as a secret if it has a key.
- [ ] `TRUST_PROXY_HOPS=2` and the hop test above passes. With a CDN or other proxy in front, recount.
- [ ] The API is reached only through Fly Proxy: `fly.backend.toml` has only `[http_service]`, and `fly ips list -a <api>` shows nothing you did not expect. Apps on your Fly private network can reach port 8787 directly, so put nothing untrusted there.
- [ ] Exactly one backend Machine and one volume (`fly status`, `fly volumes list`).
- [ ] CoinGecko plan includes the WebSocket and has enough quota.
- [ ] A backup was taken, downloaded and opened.
- [ ] An uptime check watches `/api/health` and the web root, and someone watches the logs.
- [ ] Custom domain, if any: `fly certs add <domain> -a <web>`, set the DNS records it prints, then update all URLs and redeploy both.
- [ ] Blink: test the production link in a Blink inspector. Unfurling on X may need registration with the Blink registry (not verified).

## 6. Backups
Fly takes daily volume snapshots (kept 30 days here). Fly says not to rely on them alone.

Manual copy, before every backend deploy and daily during launch:

```sh
fly ssh console -a $API -C "node /app/backup.mjs"     # prints /data/namesake-backup-<time>.db
fly ssh sftp get /data/namesake-backup-<time>.db ./namesake-backup-<time>.db -a $API
```

`*.db` is git-ignored. Copies stay on the volume until you remove them.

Snapshot on demand: `fly volumes list -a $API`, then `fly volumes snapshots create <volume id>`.

## 7. Rollback

Before each deploy, note the running image: `fly releases -a <app> --image`.

```sh
# Backend
fly deploy --image <previous image ref> --config deploy/fly.backend.toml --ha=false
# Web (the old image keeps its old NEXT_PUBLIC_* values)
fly deploy --image <previous image ref> --config deploy/fly.web.toml --ha=false
```

- Rollback does not undo `fly.toml` env or secrets. Restore those from git first.
- Old images can be pruned from Fly's registry. The fallback is to check out the previous commit and deploy again.
- Rollback does not touch data. To restore data: `fly volumes snapshots list <volume id>`, then
  `fly volumes create namesake_data --snapshot-id <snapshot id> -s 1 -r <region> -a <api>`.
  The backend must then be moved to that volume (stop and destroy the old Machine, deploy again). This is destructive: keep the old volume, and check which volume got attached before removing anything.
- A deploy of the single backend Machine causes a short outage; tokens launched during it are missed.

## Verifying a creator in production

```sh
fly ssh console -a $API
cd /data && node /app/src/verify-handle.ts <wallet> <handle> <name>
```
