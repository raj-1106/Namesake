// Usage: npm start -- [term...]
import { createServer, trimOrigin } from './api.ts';
import { fetchTokenInfo, fetchTokenPools, fetchWalletTrades } from './coingecko.ts';
import { openDb } from './db.ts';
import { rpcUrlFor, verifyDisown } from './disown.ts';
import { createEnricher } from './enrich.ts';
import { listen } from './listener.ts';
import { matches } from './match.ts';
import { createWatchList } from './watch.ts';

const apiKey = process.env.COINGECKO_API_KEY;
if (!apiKey) {
  console.error('Set COINGECKO_API_KEY in .env, then run: npm start -- [term...]');
  process.exit(1);
}

const cluster = process.env.SOLANA_CLUSTER || 'devnet';
if (cluster !== 'devnet' && cluster !== 'mainnet-beta') {
  console.error('SOLANA_CLUSTER must be devnet or mainnet-beta');
  process.exit(1);
}

const trustProxyHops = Number(process.env.TRUST_PROXY_HOPS || 0);
if (!Number.isInteger(trustProxyHops) || trustProxyHops < 0) {
  console.error('TRUST_PROXY_HOPS must be an integer of 0 or more');
  process.exit(1);
}

const port = Number(process.env.PORT || 8787);
const rpcUrl = rpcUrlFor(cluster, process.env.SOLANA_RPC_URL);
const now = () => Math.floor(Date.now() / 1000);

// A coin is checked again after this long, since CoinGecko may not have figures for it yet at launch.
const RECHECK_MS = 5 * 60_000;

const db = openDb('namesake.db');
// Separate budgets, so public mint lookups cannot starve the listener.
const enrichment = {
  db,
  fetchInfo: (mint: string) => fetchTokenInfo(mint, { apiKey }),
  fetchPools: (mint: string) => fetchTokenPools(mint, { apiKey }),
  fetchTrades: (developer: string, mint: string) => fetchWalletTrades(developer, mint, { apiKey }),
  now,
  inFlight: new Map(),
};
const enricher = createEnricher({ ...enrichment, callsPerMin: Number(process.env.COINGECKO_CALLS_PER_MIN || 30) });
const publicEnricher = createEnricher({
  ...enrichment,
  callsPerMin: Number(process.env.COINGECKO_PUBLIC_CALLS_PER_MIN || 15),
});
const watch = createWatchList(process.argv.slice(2));
for (const creator of db.listCreators()) watch.setCreator(creator);
let seen = 0;

const stream = listen(apiKey, (event) => {
  seen++;
  for (const term of watch.terms()) {
    if (matches(term, event.name, event.symbol) && db.saveMatch(term, event)) {
      console.log(`Match "${term}": ${event.name} ($${event.symbol}) ${event.mint}`);
      const check = (maxAge?: number) =>
        enricher
          .get(event.mint, maxAge)
          .then((info) => {
            if (!info?.twitterHandle) return;
            for (const handle of watch.handleMatches(info.twitterHandle)) {
              if (db.saveMatch(handle, event)) console.log(`Handle match "@${handle}": ${event.mint}`);
            }
          })
          .catch((e) => console.error('Enrichment failed:', e));
      void check();
      setTimeout(() => void check(60), RECHECK_MS).unref();
    }
  }
});

const server = createServer({
  db,
  enricher: publicEnricher,
  verifyDisown: (signature) => verifyDisown(signature, { rpcUrl }),
  cluster,
  webOrigin: trimOrigin(process.env.WEB_ORIGIN || 'http://localhost:3000'),
  onCreatorChange: (creator) => watch.setCreator(creator),
  now,
  rpcCallsPerMin: Number(process.env.RPC_CALLS_PER_MIN || 60),
  trustProxyHops,
});
server.listen(port, () => console.log(`Listening on port ${port} (${cluster})`));

let stopping = false;
const shutdown = () => {
  if (stopping) return; // npm forwards a Ctrl-C the process already received
  stopping = true;
  setTimeout(() => process.exit(1), 10_000).unref();
  stream.stop();
  server.close(() => {
    db.close();
    process.exit(0);
  });
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

setInterval(() => console.log(`${seen} events seen`), 60_000);
console.log(`Watching for: ${watch.terms().join(', ')}`);
