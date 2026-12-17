import { AxeAdsClient } from "axe-ads-sdk";
import { earningsWindow, type CreatorEarnings } from "@snapglint/shared";
import { readAxeServerConfig, type AxeEvent } from "./axe-config";
import { one } from "./db";

export async function storeAxeEvent(event: AxeEvent): Promise<"stored" | "duplicate"> {
  const inserted = await one<{ impression_id: string }>(
    `INSERT INTO axe_ad_events (
       event_id, type, impression_id, creator_id, app_id, placement_id, placement,
       campaign_id, creative_id, currency, billed_micros, publisher_share_micros,
       platform_share_micros, occurred_at
     ) VALUES (
       $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::bigint, $12::bigint, $13::bigint, COALESCE($14::timestamptz, now())
     )
     ON CONFLICT (impression_id, type) DO NOTHING
     RETURNING impression_id`,
    [
      event.eventId,
      event.type,
      event.impressionId,
      event.creatorId,
      event.appId,
      event.placementId,
      event.placement,
      event.campaignId,
      event.creativeId,
      event.currency,
      event.billedMicros,
      event.publisherShareMicros,
      event.platformShareMicros,
      event.occurredAt,
    ],
  );
  return inserted ? "stored" : "duplicate";
}

async function ledgerEarnings(creatorId: string, from: string, to: string): Promise<Pick<CreatorEarnings, "currency" | "impressions" | "clicks" | "earningsMicros">> {
  const row = await one<{ impressions: number; clicks: number; earnings_micros: string; currency: string }>(
    `SELECT
       count(*) FILTER (WHERE type = 'ad.impression')::int AS impressions,
       count(*) FILTER (WHERE type = 'ad.click')::int AS clicks,
       coalesce(sum(publisher_share_micros), 0)::text AS earnings_micros,
       coalesce(max(currency), 'USD') AS currency
     FROM axe_ad_events
     WHERE creator_id = $1
       AND (occurred_at AT TIME ZONE 'Asia/Karachi')::date BETWEEN $2::date AND $3::date`,
    [creatorId, from, to],
  );
  return {
    currency: row?.currency === "PKR" ? "PKR" : "USD",
    impressions: row?.impressions ?? 0,
    clicks: row?.clicks ?? 0,
    earningsMicros: row?.earnings_micros ?? "0",
  };
}

export async function creatorEarnings(creatorId: string, from?: string, to?: string): Promise<CreatorEarnings> {
  const axe = readAxeServerConfig();
  const range = earningsWindow(from, to);
  if (!axe.credentials) {
    return {
      enabled: false,
      currency: "USD",
      impressions: 0,
      clicks: 0,
      earningsMicros: "0",
      publisherShareBps: 7000,
      from: range.from,
      to: range.to,
      source: "off",
    };
  }
  try {
    const client = new AxeAdsClient({ baseUrl: axe.baseUrl, apiKey: axe.secretKey });
    const report = await client.getEarnings({ appId: axe.appId, creatorId, from: range.from, to: range.to });
    const mine = report.apps.flatMap((app) =>
      app.creators
        .filter((creator) => creator.creatorId === creatorId)
        .map((creator) => ({ ...creator, currency: app.currency })),
    );
    const earningsMicros = mine.reduce((sum, row) => sum + BigInt(row.earningsMicros || "0"), 0n).toString();
    return {
      enabled: true,
      currency: mine[0]?.currency ?? "USD",
      impressions: mine.reduce((sum, row) => sum + row.impressions, 0),
      clicks: mine.reduce((sum, row) => sum + row.clicks, 0),
      earningsMicros,
      publisherShareBps: report.publisherShareBps || 7000,
      from: range.from,
      to: range.to,
      source: "axe",
    };
  } catch {
    const local = await ledgerEarnings(creatorId, range.from, range.to);
    return {
      enabled: true,
      ...local,
      publisherShareBps: 7000,
      from: range.from,
      to: range.to,
      source: "ledger",
    };
  }
}
