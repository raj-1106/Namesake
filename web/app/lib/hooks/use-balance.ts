"use client";

import useSWR from "swr";
import { type Address } from "@solana/kit";
import { useCluster } from "../../components/cluster-context";
import { useAppClient } from "../client-provider";

// Refreshed over HTTP, so it does not depend on a WebSocket connection.
export function useBalance(address?: Address) {
  const { cluster } = useCluster();
  const client = useAppClient();

  const { data, error } = useSWR(
    address ? (["balance", cluster, address] as const) : null,
    async ([, , owner]) =>
      (await client.rpc.getBalance(owner, { commitment: "confirmed" }).send())
        .value,
    { refreshInterval: 15_000, shouldRetryOnError: false }
  );

  return {
    lamports: data ?? null,
    isLoading: address != null && data === undefined && error === undefined,
    // A failed refresh keeps showing the last balance, without an error.
    error: data === undefined ? error : undefined,
  };
}
