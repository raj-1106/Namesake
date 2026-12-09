# Deploying Namesake

The live setup: the backend on one AWS EC2 instance (Amazon Linux 2023, x86_64) and the web app on Vercel.

| Part | Where |
|---|---|
| Web app | Vercel, root directory `web`: https://whosknocking.vercel.app |
| Backend | `https://52-64-81-219.sslip.io`: Caddy (HTTPS) in front of a Node 24 service |
| Database | SQLite in `/var/lib/namesake` |

The backend must be one long-running process with a disk. It keeps a WebSocket open, so serverless hosting does not work.

Sections 1 and 2 describe how the live server is set up. They have not been re-run from scratch on a second machine. In the commands, `HOST` is the server's public name and `KEY` is your SSH key file.

## 1. AWS

- An Elastic IP, so the address survives a stop and start.
- Security group: inbound 80 and 443 from anywhere, 22 from your own IP only.
- Port 8787 must stay closed. The app listens on all interfaces, so the security group is what keeps it private.
- Without your own domain, a name such as `52-64-81-219.sslip.io` (a third-party DNS service) resolves to the IP and lets Caddy get a certificate.

## 2. Server setup

### Node and Caddy

- Node 24: unpack the official Linux x64 archive from https://nodejs.org/dist/ into `/opt`, check it against `SHASUMS256.txt`, and link it as `/opt/node`.
- Caddy: install the official binary from https://github.com/caddyserver/caddy/releases as `/usr/bin/caddy`, check its checksum, and run it under systemd as a `caddy` user.

`/etc/caddy/Caddyfile`:

```
HOST {
	header {
		Strict-Transport-Security "max-age=31536000"
		X-Content-Type-Options "nosniff"
	}
	reverse_proxy 127.0.0.1:8787
}
```

### Settings

Create the service user (`sudo useradd --system namesake`) and `/etc/namesake`.

`/etc/namesake/namesake.env`:

```
SOLANA_CLUSTER=devnet
PORT=8787
TRUST_PROXY_HOPS=1
WEB_ORIGIN=https://your-app.vercel.app
```

Optional limits for `namesake.env`. `.env.example` describes each one. Unset or empty takes the default; any other value outside the rule stops the service at startup.

| Variable | Default | Rule |
|---|---|---|
| `PUBLIC_LOOKUPS_PER_IP_PER_MIN` | 2 | integer, 1 or more |
| `COINGECKO_CALLS_PER_MIN` | 30 | integer, 1 or more |
| `COINGECKO_PUBLIC_CALLS_PER_MIN` | 15 | integer, 1 or more |
| `RPC_CALLS_PER_MIN` | 60 | integer, 1 or more |
| `TRUST_PROXY_HOPS` | 0 (set to 1 above, for Caddy) | integer, 0 or more |

`/etc/namesake/secret.env`, owned by root with mode 600, holds two lines. Type them on the server. Never commit them.

```
COINGECKO_API_KEY=...
NAMESAKE_PROXY_KEY=...
```

`NAMESAKE_PROXY_KEY` is a random string you choose (for example from `openssl rand -hex 32`). Set the same value on Vercel (section 4). With it, a lookup the web server makes counts against the visitor's address. Without it, or if the two differ, nothing reports an error and all visitors' mint pages share the web server's per-address limit.

`WEB_ORIGIN` must equal the web app's origin exactly, with no trailing slash. It is used for CORS and is part of the signed profile message.

### Service

`/etc/systemd/system/namesake.service`:

```ini
[Unit]
Description=Namesake backend
After=network-online.target
Wants=network-online.target
StartLimitIntervalSec=0

[Service]
User=namesake
Group=namesake
# The app opens ./namesake.db, so the working directory is the data directory.
WorkingDirectory=/var/lib/namesake
StateDirectory=namesake
StateDirectoryMode=0750
EnvironmentFile=/etc/namesake/namesake.env
EnvironmentFile=/etc/namesake/secret.env
ExecStart=/opt/node/bin/node /opt/namesake/current/src/main.ts
Restart=always
RestartSec=10
TimeoutStopSec=15
UMask=0077
NoNewPrivileges=true
CapabilityBoundingSet=
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true
PrivateDevices=true
ProtectKernelTunables=true
ProtectKernelModules=true
ProtectControlGroups=true
RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX AF_NETLINK
RestrictSUIDSGID=true
LockPersonality=true
IPAddressDeny=169.254.169.254

[Install]
WantedBy=multi-user.target
```

Deploy a release (section 3), then `sudo systemctl enable --now namesake caddy`. The running service uses CoinGecko credits continuously.

## 3. Deploy or update the backend

Deploy the backend before the web app. The web app calls `GET /api/mints/:mint/disown-check`; against a backend without it, disown signing is blocked. If Vercel deploys on push, commit, deploy and check the backend from your local commit, and only then push. A new `secret.env` line takes effect at the restart.

From the repo on your machine (Git Bash or any POSIX shell). Only committed files are sent.

```sh
S="ssh -i KEY ec2-user@HOST"
SHA=$(git rev-parse --short HEAD)
D=/opt/namesake/releases/$SHA

git -c core.autocrlf=false archive HEAD | $S "sudo install -d -o ec2-user $D && tar -x -C $D"
$S "cd $D && export PATH=/opt/node/bin:\$PATH && npm ci && npm run typecheck && npm test \
  && sudo chown -R root:root $D && sudo ln -sfn $D /opt/namesake/current && sudo systemctl restart namesake"
```

The service switches to the new release only if the typecheck and tests pass. A restart causes a short gap; tokens launched during it are missed.

## 4. Web app on Vercel

Import the repository with **Root Directory** `web`, then set:

| Variable | Value |
|---|---|
| `NEXT_PUBLIC_API_BASE_URL` | `https://HOST` |
| `NEXT_PUBLIC_SOLANA_CLUSTER` | `devnet`, the same as the backend |
| `NEXT_PUBLIC_SITE_URL` | the web app's origin, the same as `WEB_ORIGIN` |
| `NEXT_PUBLIC_SOLANA_RPC_URL` | optional; the value is visible to everyone |
| `NEXT_PUBLIC_SOLANA_WS_URL` | optional WebSocket address for balance updates and confirming a disown; empty uses the public one. Not derived from the RPC URL, because a provider's WebSocket address can differ |
| `NAMESAKE_PROXY_KEY` | the same value as the backend's; server-only, so never give it a `NEXT_PUBLIC_` prefix |

A changed variable applies only to new deployments, so redeploy after changing one. The `NEXT_PUBLIC_` values are built into the app and visible to everyone. The CoinGecko key does not belong on Vercel.

## 5. Check it

```sh
curl -fsS https://HOST/api/health                  # {"cluster":"devnet","stream":{"live":true,"lastMessageAt":"<recent UTC time>"}}
curl -sSI http://HOST/api/health                   # redirects to https
curl -sSI -H "Origin: https://your-app.vercel.app" https://HOST/api/health | grep -i access-control-allow-origin
curl -m 6 http://HOST:8787/api/health              # must fail: port closed
$S "sudo journalctl -u namesake -n 20 --no-pager"  # "Subscription successful", then "N events seen" rising
```

`stream.live` is true when the token stream is subscribed and sent a frame in the last 120 seconds. Right after a restart it can be false for a short time; if it stays false, read the logs. The health route answers 200 either way, so a monitor must read the field.

After the web app is deployed too (`WEB` is its host name, `MINT` a real coin address):

```sh
# no_profile answers before any CoinGecko lookup: {"shown":false,"reason":"no_profile","disowned":false}
curl -fsS "https://HOST/api/mints/11111111111111111111111111111111/disown-check?wallet=11111111111111111111111111111111"
curl -fsS https://WEB/actions.json
curl -sS -D - https://WEB/api/actions/mint/MINT    # X-Blockchain-Ids: solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1 (devnet), links.actions present
curl -sS -o /dev/null -w '%{http_code}\n' https://WEB/mint/MINT   # 200; open it in a browser and check the result shows
```

The last two make the backend look the coin up, which can use CoinGecko credits.

Proxy hop check. These are invalid writes and store nothing:

```sh
for i in $(seq 1 12); do
  curl -s -o /dev/null -w '%{http_code}\n' -X PUT -H "X-Forwarded-For: 203.0.113.$i" https://HOST/api/creators/x
done
```

Expect ten `400`, then `429`. If `429` never appears, forged addresses are trusted and `TRUST_PROXY_HOPS` is too high.

## 6. Operations

Run these on the server.

| Task | Command |
|---|---|
| Logs | `sudo journalctl -u namesake -f` and `sudo journalctl -u caddy -f` |
| Restart | `sudo systemctl restart namesake` |
| Stop the backend and CoinGecko usage | `sudo systemctl disable --now namesake` |
| Back up the database | `sudo -u namesake /opt/node/bin/node /opt/namesake/current/deploy/backup.mjs /var/lib/namesake/namesake.db` |

The backup is written next to the database. Copy it off the server; there is no automatic backup or uptime alert.

### Roll back

Web app: in the Vercel dashboard, use Instant Rollback to the previous production deployment. It keeps that deployment's old build and variables, and it turns off automatic production assignment: later pushes do not go live until you promote a deployment (https://vercel.com/docs/instant-rollback).

If both parts must go back, roll back the web app first. Rolling back only the backend to a release without `disown-check` leaves a newer web app unable to sign disowns (on the site and in the Blink).

Backend: back up first, then point `current` at an earlier release:

```sh
ls /opt/namesake/releases
sudo ln -sfn /opt/namesake/releases/<old> /opt/namesake/current && sudo systemctl restart namesake
```

This does not undo database changes.

### Verify a creator

Only after seeing their wallet address posted from their X account:

```sh
sudo -u namesake sh -c 'cd /var/lib/namesake && /opt/node/bin/node /opt/namesake/current/src/verify-handle.ts <wallet> <handle> <name>'
```

## 7. Moving to mainnet

- Start with an empty database. Creator profiles, including verified flags, are not separated by network.
- Set `SOLANA_CLUSTER` and `NEXT_PUBLIC_SOLANA_CLUSTER` to `mainnet-beta`.
- Set `SOLANA_RPC_URL` (backend) and `NEXT_PUBLIC_SOLANA_RPC_URL` (web) to a mainnet RPC provider. Public mainnet RPC is not meant for production.
- Redeploy both and repeat section 5. `/api/health` must report `mainnet-beta`.
