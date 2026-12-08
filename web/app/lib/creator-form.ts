// Both return null when the input breaks the API rules.

export function parseHandle(raw: string): string | null {
  const handle = raw.trim().replace(/^@/, "");
  return /^[A-Za-z0-9_]{1,15}$/.test(handle) ? handle : null;
}

export function parseTickers(raw: string): string[] | null {
  const tickers = raw
    .split(",")
    .map((t) => t.trim().replace(/^\$/, "").trim())
    .filter(Boolean);
  return tickers.length <= 10 && tickers.every((t) => t.length <= 16)
    ? tickers
    : null;
}
