"use client";

import { api } from "@/lib/api";
import { formatMicros, sharePercent, type CreatorEarnings } from "@snapglint/shared";
import { useEffect, useState } from "react";
import { useT } from "./ui";

export function EarningsPanel() {
  const tr = useT();
  const [row, setRow] = useState<CreatorEarnings | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    api
      .earnings()
      .then(setRow)
      .catch(() => setFailed(true));
  }, []);

  return (
    <section className="rounded-3xl border border-line p-4">
      <h2 className="text-sm text-gold">{tr("earnings")}</h2>
      {failed ? <p className="mt-3 text-sm text-muted">{tr("adsOff")}</p> : null}
      {row && !row.enabled ? <p className="mt-3 text-sm leading-8 text-muted">{tr("adsOff")}</p> : null}
      {row?.enabled ? (
        <div className="mt-3 grid gap-2 text-sm">
          <p className="leading-8 text-muted">{tr("earningsHint")}</p>
          <p className="font-display text-3xl">{formatMicros(row.earningsMicros, row.currency)}</p>
          {row.publisherShareBps !== 7000 ? <p className="text-muted">{sharePercent(row.publisherShareBps)}</p> : null}
          <p>
            {tr("impressions")} <strong>{row.impressions}</strong>
          </p>
          <p>
            {tr("clicks")} <strong>{row.clicks}</strong>
          </p>
          {row.impressions === 0 && row.clicks === 0 ? <p className="text-muted">{tr("noEarningsYet")}</p> : null}
        </div>
      ) : null}
    </section>
  );
}
