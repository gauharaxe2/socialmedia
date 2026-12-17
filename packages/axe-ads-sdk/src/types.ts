export type PlacementFormat = "feed" | "story" | "banner";

export type AdContext = {
  country?: string;
  city?: string;
  age?: number;
  gender?: "male" | "female";
  interests?: string[];
  language?: string;
  contentCategory?: string;
  creatorId?: string;
  userId?: string;
};

export type AdRequest = {
  placement?: PlacementFormat | string;
  placementId?: string;
  appId?: string;
  context?: AdContext;
};

export type ServedAd = {
  impressionId: string;
  headline: string;
  body: string;
  cta: string;
  mediaUrl: string;
  mediaType: "image" | "video";
  destinationUrl: string;
  clickUrl: string;
  impressionUrl: string;
  token: string;
  format: PlacementFormat;
  creativeId: string;
  campaignId: string;
  appId: string | null;
  placementId: string | null;
  creatorId: string | null;
};

export type AdFill = {
  requestId: string | null;
  ad: ServedAd | null;
  reason: string | null;
};

export type TrackResult = {
  status: "recorded" | "duplicate" | "rejected";
  reason: string | null;
  billedMicros: string;
  publisherShareMicros: string;
  currency: "USD" | "PKR" | null;
  appId: string | null;
  creatorId: string | null;
  destinationUrl?: string | null;
};

export type CreatorEarning = {
  creatorId: string | null;
  impressions: number;
  clicks: number;
  earningsMicros: string;
};

export type AppEarning = {
  appId: string | null;
  appName: string | null;
  currency: "USD" | "PKR";
  impressions: number;
  clicks: number;
  earningsMicros: string;
  creators: CreatorEarning[];
};

export type EarningsReport = {
  publisherShareBps: number;
  from: string;
  to: string;
  apps: AppEarning[];
};

export type EarningsQuery = {
  appId?: string;
  creatorId?: string;
  from?: string;
  to?: string;
};
