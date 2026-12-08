import { createClient } from "@solana/kit";
import { walletSigner } from "@solana/kit-plugin-wallet";
import { solanaRpc } from "@solana/kit-plugin-rpc";
import { memoProgram } from "@solana-program/memo";

export type ClusterMoniker = "devnet" | "mainnet";

export const CLUSTER_URLS: Record<ClusterMoniker, string> = {
  devnet: "https://api.devnet.solana.com",
  mainnet: "https://api.mainnet-beta.solana.com",
};

const WS_URLS: Record<ClusterMoniker, string> = {
  devnet: "wss://api.devnet.solana.com",
  mainnet: "wss://api.mainnet-beta.solana.com",
};

const WALLET_CHAINS: Record<ClusterMoniker, `solana:${string}`> = {
  devnet: "solana:devnet",
  mainnet: "solana:mainnet",
};

// Optional replacement for the public RPC; the websocket URL follows it.
const ENV_RPC_URL = process.env.NEXT_PUBLIC_SOLANA_RPC_URL;
const ENV_WS_URL = ENV_RPC_URL?.replace(/^http/, "ws");

export function createAppClient(cluster: ClusterMoniker) {
  return createClient()
    .use(walletSigner({ chain: WALLET_CHAINS[cluster] }))
    .use(
      solanaRpc({
        rpcUrl: ENV_RPC_URL || CLUSTER_URLS[cluster],
        rpcSubscriptionsUrl: ENV_WS_URL || WS_URLS[cluster],
        transactionConfig: { version: 0 },
      })
    )
    .use(memoProgram());
}

export type AppClient = ReturnType<typeof createAppClient>;
