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

`/etc/namesake/secret.env`, owned by root with mode 600, holds one line: `COINGECKO_API_KEY=...`. Type it on the server. Never commit it.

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

These are built into the app, so redeploy after changing one. The CoinGecko key does not belong on Vercel.

## 5. Check it

```sh
curl -fsS https://HOST/api/health                  # {"cluster":"devnet"}
curl -sSI http://HOST/api/health                   # redirects to https
curl -sSI -H "Origin: https://your-app.vercel.app" https://HOST/api/health | grep -i access-control-allow-origin
curl -m 6 http://HOST:8787/api/health              # must fail: port closed
$S "sudo journalctl -u namesake -n 20 --no-pager"  # "Subscription successful", then "N events seen" rising
```

`/api/health` does not show whether the token stream is alive; only the logs do.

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

Back up first, then point `current` at an earlier release:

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
