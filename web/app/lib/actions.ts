import { cluster } from "./cluster";

// Solana Actions headers, sent on every response of the action routes.
export const ACTION_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,PUT,OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Authorization, Content-Encoding, Accept-Encoding, X-Accept-Action-Version, X-Accept-Blockchain-Ids",
  "Access-Control-Expose-Headers": "X-Action-Version, X-Blockchain-Ids",
  // The spec typings this follows are @solana/actions-spec 2.4.2.
  "X-Action-Version": "2.4",
  "X-Blockchain-Ids":
    cluster === "mainnet-beta"
      ? "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp"
      : "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1",
};

export function actionReply(body: object, status = 200) {
  return Response.json(body, { status, headers: ACTION_HEADERS });
}

export function actionIcon(request: Request): string {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, "");
  return new URL("/blink-icon.svg", siteUrl || request.url).toString();
}
