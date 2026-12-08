import { mainnetTxUrl } from "../../lib/cluster";
import { formatUsd, relativeTime, utcTime } from "../../lib/format";
import type { Enrichment } from "../../lib/namesake";
import { TxLink } from "./tx-link";

function DevSales({ enrichment }: { enrichment: Enrichment }) {
  const {
    devSells7d,
    devSoldUsd7d,
    devLastSellTx,
    devLastSellAt,
    devSellsAtLeast,
  } = enrichment;
  if (devSells7d == null) return "not available";
  if (devSells7d === 0 && devSellsAtLeast) {
    return (
      <>
        Not fully checked
        <span className="block text-xs font-normal text-muted-foreground">
          There were too many trades to check them all.
        </span>
      </>
    );
  }
  if (devSells7d === 0) {
    return (
      <>
        None found
        <span className="block text-xs font-normal text-muted-foreground">
          From the developer wallet listed by CoinGecko only. Sales from other
          wallets would not show here.
        </span>
      </>
    );
  }
  return (
    <>
      {devSells7d}
      {devSellsAtLeast && "+"}{" "}
      {devSells7d === 1 && !devSellsAtLeast ? "sale" : "sales"}
      {devSoldUsd7d != null &&
        ` · ${devSellsAtLeast ? "at least" : "about"} ${formatUsd(devSoldUsd7d)}`}
      {/* In a partial check the newest sale may be on an unread page. */}
      {!devSellsAtLeast && (
        <span className="block text-xs font-normal text-muted-foreground">
          {devLastSellAt != null && `Latest: ${relativeTime(devLastSellAt)} `}
          {devLastSellTx != null && (
            <TxLink signature={devLastSellTx} url={mainnetTxUrl} />
          )}
        </span>
      )}
      <span className="block text-xs font-normal text-muted-foreground">
        From the developer wallet listed by CoinGecko only. Sales from other
        wallets would not show here.
      </span>
    </>
  );
}

function CoinGeckoAttribution() {
  return (
    <p className="text-xs text-muted-foreground">
      Data provided by{" "}
      <a href="https://www.coingecko.com/en/api" className="underline">
        CoinGecko
      </a>
    </p>
  );
}

export function EnrichmentFacts({
  enrichment,
}: {
  enrichment: Enrichment | null;
}) {
  // The coin's name and symbol still come from CoinGecko without these facts.
  if (!enrichment) {
    return (
      <div className="space-y-2">
        <p>Coin facts are not available right now.</p>
        <CoinGeckoAttribution />
      </div>
    );
  }
  const { liquidityUsd, buyers24h, developerHoldingPct, buys24h, sells24h } =
    enrichment;
  const rows = [
    ["Liquidity", liquidityUsd === null ? null : formatUsd(liquidityUsd)],
    ["Buyers (24h)", buyers24h],
    [
      "Developer holding",
      developerHoldingPct === null ? null : `${developerHoldingPct}%`,
    ],
    [
      "Trades (24h, main pool)",
      buys24h == null || sells24h == null
        ? null
        : `${buys24h} buys · ${sells24h} sells`,
    ],
    [
      "Developer wallet sales (7 days)",
      <DevSales key="dev" enrichment={enrichment} />,
    ],
  ] as const;
  return (
    <div className="space-y-2">
      <dl className="space-y-1">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="min-w-0 break-words text-right font-medium">
              {value ?? "not available"}
            </dd>
          </div>
        ))}
      </dl>
      <p className="text-xs text-muted-foreground">
        Checked {utcTime(enrichment.fetchedAt)}. New coins can take a few
        minutes to show figures.
      </p>
      <CoinGeckoAttribution />
    </div>
  );
}
