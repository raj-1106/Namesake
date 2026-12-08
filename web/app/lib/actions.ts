import { cluster } from "./cluster";

// Solana Actions headers, sent on every response of the action routes.
export const ACTION_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,PUT,OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Authorization, Content-Encoding, Accept-Encoding, X-Accept-Action-Version, X-Accept-Blockchain-Ids",
  "Access-Control-Expose-Headers": "X-Action-Version, X-Blockchain-Ids",
  // The version comes from an excerpt of the Dialect docs, which are not
  // authoritative. Check it against the spec before relying on it.
  "X-Action-Version": "2.4",
  "X-Blockchain-Ids":
    cluster === "mainnet-beta"
      ? "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp"
      : "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1",
};
