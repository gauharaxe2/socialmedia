import { verifyWebhookSignature } from "axe-ads-sdk";

export type AxeServerConfig = {
  baseUrl: string;
  appId: string;
  secretKey: string;
  webhookSecret: string;
  placements: { feed: string; story: string; banner: string };
  credentials: boolean;
  feed: boolean;
  story: boolean;
  banner: boolean;
  webhook: boolean;
  enabled: boolean;
};

export type AxeEvent = {
  eventId: string | null;
  type: "ad.impression" | "ad.click";
  impressionId: string;
  creatorId: string | null;
  appId: string | null;
  placementId: string | null;
  placement: string | null;
  campaignId: string | null;
  creativeId: string | null;
  currency: "USD" | "PKR";
  billedMicros: string;
  publisherShareMicros: string;
  platformShareMicros: string;
  occurredAt: string | null;
};

const EVENT_TYPES = new Set(["ad.impression", "ad.click"]);

export function readAxeServerConfig(env: NodeJS.ProcessEnv = process.env): AxeServerConfig {
  const baseUrl = (env.AXE_ADS_API_BASE || "").trim().replace(/\/$/, "");
  const appId = (env.AXE_ADS_APP_ID || "").trim();
  const secretKey = (env.AXE_ADS_SECRET_KEY || "").trim();
  const webhookSecret = (env.AXE_ADS_WEBHOOK_SECRET || "").trim();
  const placements = {
    feed: (env.AXE_ADS_PLACEMENT_FEED || "").trim(),
    story: (env.AXE_ADS_PLACEMENT_STORY || "").trim(),
    banner: (env.AXE_ADS_PLACEMENT_BANNER || "").trim(),
  };
  const secretOk = secretKey.startsWith("axe_sk_");
  const credentials = Boolean(baseUrl && appId && secretOk);
  return {
    baseUrl,
    appId,
    secretKey: secretOk ? secretKey : "",
    webhookSecret,
    placements,
    credentials,
    feed: credentials && Boolean(placements.feed),
    story: credentials && Boolean(placements.story),
    banner: credentials && Boolean(placements.banner),
    webhook: webhookSecret.length > 0,
    enabled: credentials,
  };
}

function micros(value: unknown): string | null {
  if (value === undefined || value === null || value === "") return "0";
  const text = typeof value === "number" ? String(value) : typeof value === "string" ? value.trim() : "";
  if (!/^\d+$/.test(text)) return null;
  return text;
}

function textOrNull(value: unknown, max = 200): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, max);
}

export function parseAxeEvent(body: unknown): AxeEvent | null {
  if (!body || typeof body !== "object") return null;
  const row = body as Record<string, unknown>;
  if (typeof row.type !== "string" || !EVENT_TYPES.has(row.type)) return null;
  if (typeof row.impression_id !== "string" || !row.impression_id.trim()) return null;
  const billedMicros = micros(row.billed_micros);
  const publisherShareMicros = micros(row.publisher_share_micros);
  const platformShareMicros = micros(row.platform_share_micros);
  if (billedMicros === null || publisherShareMicros === null || platformShareMicros === null) return null;
  const occurredAt = typeof row.created_at === "string" && !Number.isNaN(Date.parse(row.created_at)) ? row.created_at : null;
  return {
    eventId: textOrNull(row.id),
    type: row.type as AxeEvent["type"],
    impressionId: row.impression_id.trim().slice(0, 200),
    creatorId: textOrNull(row.creator_id, 128),
    appId: textOrNull(row.app_id),
    placementId: textOrNull(row.placement_id),
    placement: textOrNull(row.placement, 32),
    campaignId: textOrNull(row.campaign_id),
    creativeId: textOrNull(row.creative_id),
    currency: row.currency === "PKR" ? "PKR" : "USD",
    billedMicros,
    publisherShareMicros,
    platformShareMicros,
    occurredAt,
  };
}

export async function reviewWebhook(options: {
  secret: string;
  raw: string;
  signature: string | undefined;
  body: unknown;
}): Promise<{ status: 404 | 401 | 400 | 200; event?: AxeEvent }> {
  if (!options.secret) return { status: 404 };
  const ok = await verifyWebhookSignature(options.secret, options.raw, options.signature ?? null);
  if (!ok) return { status: 401 };
  const event = parseAxeEvent(options.body);
  if (!event) return { status: 400 };
  return { status: 200, event };
}
