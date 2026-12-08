const UNITS = [
  ["day", 86_400],
  ["hour", 3_600],
  ["minute", 60],
  ["second", 1],
] as const;

const relative = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
const utc = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});
const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});

export function relativeTime(unixSeconds: number, nowMs = Date.now()): string {
  const diff = unixSeconds - Math.floor(nowMs / 1000);
  const [unit, size] =
    UNITS.find(([, size]) => Math.abs(diff) >= size) ?? UNITS[3];
  return relative.format(Math.trunc(diff / size), unit);
}

export function utcTime(unixSeconds: number): string {
  return `${utc.format(unixSeconds * 1000)} UTC`;
}

export function formatUsd(value: number): string {
  return usd.format(value);
}
