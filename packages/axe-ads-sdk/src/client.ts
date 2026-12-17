import type { AdFill, AdRequest, EarningsQuery, EarningsReport, ServedAd, TrackResult } from "./types";

export class AxeAdsError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "AxeAdsError";
    this.status = status;
    this.code = code;
  }
}

export type AxeAdsClientOptions = {
  baseUrl: string;
  apiKey: string;
  fetch?: typeof fetch;
};

type JsonRecord = Record<string, unknown>;

function asRecord(value: unknown): JsonRecord {
  return value && typeof value === "object" ? (value as JsonRecord) : {};
}

export function toAdRequestBody(input: AdRequest): JsonRecord {
  const context = input.context;
  return {
    placement: input.placement,
    placement_id: input.placementId,
    app_id: input.appId,
    context: context
      ? {
          country: context.country,
          city: context.city,
          age: context.age,
          gender: context.gender,
          interests: context.interests,
          language: context.language,
          content_category: context.contentCategory,
          creator_id: context.creatorId,
          user_id: context.userId,
        }
      : undefined,
  };
}

function servedAd(raw: JsonRecord): ServedAd {
  const format = raw.format === "story" || raw.format === "banner" ? raw.format : "feed";
  return {
    impressionId: String(raw.impression_id ?? ""),
    headline: String(raw.headline ?? ""),
    body: String(raw.body ?? ""),
    cta: String(raw.cta ?? ""),
    mediaUrl: String(raw.media_url ?? ""),
    mediaType: raw.media_type === "video" ? "video" : "image",
    destinationUrl: String(raw.destination_url ?? ""),
    clickUrl: String(raw.click_url ?? ""),
    impressionUrl: String(raw.impression_url ?? ""),
    token: String(raw.token ?? ""),
    format,
    creativeId: String(raw.creative_id ?? ""),
    campaignId: String(raw.campaign_id ?? ""),
    appId: raw.app_id ? String(raw.app_id) : null,
    placementId: raw.placement_id ? String(raw.placement_id) : null,
    creatorId: raw.creator_id ? String(raw.creator_id) : null,
  };
}

function trackResult(raw: JsonRecord): TrackResult {
  const status = raw.status === "recorded" || raw.status === "duplicate" ? raw.status : "rejected";
  const currency = raw.currency === "USD" || raw.currency === "PKR" ? raw.currency : null;
  return {
    status,
    reason: raw.reason ? String(raw.reason) : null,
    billedMicros: String(raw.billed_micros ?? "0"),
    publisherShareMicros: String(raw.publisher_share_micros ?? "0"),
    currency,
    appId: raw.app_id ? String(raw.app_id) : null,
    creatorId: raw.creator_id ? String(raw.creator_id) : null,
    destinationUrl: raw.destination_url ? String(raw.destination_url) : null,
  };
}

export class AxeAdsClient {
  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly fetchImpl: typeof fetch;

  constructor(options: AxeAdsClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/$/, "");
    this.apiKey = options.apiKey;
    // Call fetch as a free function. Storing the global and invoking it as a
    // method throws Illegal invocation in the browser, and the ad would vanish.
    this.fetchImpl = options.fetch ?? ((input, init) => fetch(input, init));
  }

  async requestAd(input: AdRequest = {}): Promise<AdFill> {
    const payload = await this.post("/api/v1/ads/request", toAdRequestBody(input));
    const ad = payload.ad && typeof payload.ad === "object" ? servedAd(asRecord(payload.ad)) : null;
    return {
      requestId: payload.request_id ? String(payload.request_id) : null,
      ad,
      reason: payload.reason ? String(payload.reason) : null,
    };
  }

  async recordImpression(token: string): Promise<TrackResult> {
    return trackResult(await this.post("/api/v1/ads/impression", { token }));
  }

  async recordClick(token: string): Promise<TrackResult> {
    return trackResult(await this.post("/api/v1/ads/click", { token }));
  }

  async getEarnings(query: EarningsQuery = {}): Promise<EarningsReport> {
    const params = new URLSearchParams();
    if (query.appId) params.set("app_id", query.appId);
    if (query.creatorId) params.set("creator_id", query.creatorId);
    if (query.from) params.set("from", query.from);
    if (query.to) params.set("to", query.to);
    const queryString = params.toString();
    const path = queryString ? `/api/v1/earnings?${queryString}` : "/api/v1/earnings";
    const payload = await this.send(path, { method: "GET" });
    const apps = Array.isArray(payload.apps) ? payload.apps : [];
    return {
      publisherShareBps: Number(payload.publisher_share_bps ?? 0),
      from: String(payload.from ?? ""),
      to: String(payload.to ?? ""),
      apps: apps.map((row) => {
        const app = asRecord(row);
        const creators = Array.isArray(app.creators) ? app.creators : [];
        return {
          appId: app.app_id ? String(app.app_id) : null,
          appName: app.app_name ? String(app.app_name) : null,
          currency: app.currency === "PKR" ? "PKR" : "USD",
          impressions: Number(app.impressions ?? 0),
          clicks: Number(app.clicks ?? 0),
          earningsMicros: String(app.earnings_micros ?? "0"),
          creators: creators.map((creator) => {
            const item = asRecord(creator);
            return {
              creatorId: item.creator_id ? String(item.creator_id) : null,
              impressions: Number(item.impressions ?? 0),
              clicks: Number(item.clicks ?? 0),
              earningsMicros: String(item.earnings_micros ?? "0"),
            };
          }),
        };
      }),
    };
  }

  private post(path: string, body: JsonRecord): Promise<JsonRecord> {
    return this.send(path, { method: "POST", body: JSON.stringify(body) });
  }

  private async send(path: string, init: RequestInit): Promise<JsonRecord> {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.apiKey}`,
      Accept: "application/json",
      "X-Axe-Client": "axe-ads-sdk",
    };
    if (init.body) headers["Content-Type"] = "application/json";
    const response = await this.fetchImpl(`${this.baseUrl}${path}`, { ...init, headers });
    const text = await response.text();
    let payload: JsonRecord = {};
    if (text) {
      try {
        payload = asRecord(JSON.parse(text));
      } catch {
        payload = {};
      }
    }
    if (!response.ok) {
      throw new AxeAdsError(response.status, String(payload.error ?? "request_failed"), String(payload.message ?? response.statusText));
    }
    return payload;
  }
}
