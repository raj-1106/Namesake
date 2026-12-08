import { getExplorerUrl } from "./explorer";
import type { Cluster } from "./namesake";

export const cluster: Cluster =
  process.env.NEXT_PUBLIC_SOLANA_CLUSTER === "mainnet-beta"
    ? "mainnet-beta"
    : "devnet";

export function txUrl(sig: string): string {
  return getExplorerUrl(
    `/tx/${sig}`,
    cluster === "devnet" ? "devnet" : "mainnet"
  );
}

// CoinGecko trades are mainnet too.
export function mainnetTxUrl(sig: string): string {
  return getExplorerUrl(`/tx/${sig}`, "mainnet");
}

// Mints come from mainnet CoinGecko data, whatever cluster the app signs on.
export function mintUrl(mint: string): string {
  return getExplorerUrl(`/address/${mint}`, "mainnet");
}

export const sampleMode = !process.env.NEXT_PUBLIC_API_BASE_URL;
