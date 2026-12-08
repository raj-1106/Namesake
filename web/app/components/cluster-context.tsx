"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { ClusterMoniker } from "../lib/solana-client";
import { CLUSTERS } from "../lib/solana-client";
import { getExplorerUrl } from "../lib/explorer";
import { cluster as envCluster } from "../lib/cluster";

type ClusterContextValue = {
  cluster: ClusterMoniker;
  setCluster: (cluster: ClusterMoniker) => void;
  getExplorerUrl: (path: string) => string;
};

const ClusterContext = createContext<ClusterContextValue | null>(null);

// Pinned by NEXT_PUBLIC_SOLANA_CLUSTER so wallet RPC, links and backend agree.
const CLUSTER: ClusterMoniker =
  envCluster === "mainnet-beta" ? "mainnet" : "devnet";

const VALUE: ClusterContextValue = {
  cluster: CLUSTER,
  setCluster: () => {},
  getExplorerUrl: (path) => getExplorerUrl(path, CLUSTER),
};

export { CLUSTERS };

export function ClusterProvider({ children }: { children: ReactNode }) {
  return (
    <ClusterContext.Provider value={VALUE}>{children}</ClusterContext.Provider>
  );
}

export function useCluster() {
  const ctx = useContext(ClusterContext);
  if (!ctx) throw new Error("useCluster must be used within ClusterProvider");
  return ctx;
}
