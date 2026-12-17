"use client";

import { useEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { AxeAdsClient } from "./client";
import type { AdContext, PlacementFormat, ServedAd, TrackResult } from "./types";

export type AxeAdProps = {
  baseUrl: string;
  publicKey: string;
  placement?: PlacementFormat;
  placementId?: string;
  appId?: string;
  creatorId?: string;
  context?: Omit<AdContext, "creatorId">;
  className?: string;
  fallback?: ReactNode;
  onImpression?: (result: TrackResult) => void;
};

export function AxeAd({
  baseUrl,
  publicKey,
  placement = "feed",
  placementId,
  appId,
  creatorId,
  context,
  className,
  fallback = null,
  onImpression,
}: AxeAdProps) {
  const [ad, setAd] = useState<ServedAd | null>(null);
  const [ready, setReady] = useState(false);
  const onImpressionRef = useRef(onImpression);
  onImpressionRef.current = onImpression;
  const contextKey = JSON.stringify(context ?? {});

  useEffect(() => {
    const client = new AxeAdsClient({ baseUrl, apiKey: publicKey });
    const parsed = JSON.parse(contextKey) as Omit<AdContext, "creatorId">;
    let cancelled = false;
    client
      .requestAd({
        placement,
        placementId,
        appId,
        context: { ...parsed, creatorId },
      })
      .then(async (fill) => {
        if (cancelled || !fill.ad?.token) return;
        setAd(fill.ad);
        const result = await client.recordImpression(fill.ad.token);
        if (cancelled) return;
        if (result.status === "recorded" || result.status === "duplicate") setReady(true);
        onImpressionRef.current?.(result);
      })
      .catch(() => {
        if (!cancelled) setAd(null);
      });
    return () => {
      cancelled = true;
    };
  }, [appId, baseUrl, contextKey, creatorId, placement, placementId, publicKey]);

  if (!ad) return <>{fallback}</>;
  const story = ad.format === "story";
  const banner = ad.format === "banner";
  const frame: CSSProperties = {
    border: "1px solid #e3d9c8",
    borderRadius: 16,
    overflow: "hidden",
    background: "#fffdf8",
    color: "#1c1915",
    fontFamily: "sans-serif",
    maxWidth: banner ? "100%" : story ? 280 : 360,
    minHeight: story ? 420 : undefined,
    display: banner ? "flex" : "block",
    alignItems: "center",
  };
  return (
    <article className={className} style={frame} data-axe-placement={ad.format}>
      {ad.mediaType === "video" ? (
        <video src={ad.mediaUrl} controls muted playsInline style={{ width: banner ? 120 : "100%", display: "block" }} />
      ) : (
        <img src={ad.mediaUrl} alt="" style={{ width: banner ? 120 : "100%", display: "block", objectFit: "cover" }} />
      )}
      <div style={{ padding: 12, display: "grid", gap: 6 }}>
        <div style={{ fontSize: 12, letterSpacing: "0.08em", textTransform: "uppercase", color: "#5e564c" }}>Sponsored</div>
        <strong>{ad.headline}</strong>
        {banner ? null : <p style={{ margin: 0, color: "#5e564c" }}>{ad.body}</p>}
        <a
          href={ready ? ad.clickUrl : undefined}
          aria-disabled={ready ? undefined : true}
          style={{
            display: "inline-block",
            marginTop: 4,
            background: "#0f5c4c",
            color: "#fff",
            textDecoration: "none",
            borderRadius: 999,
            padding: "8px 12px",
            pointerEvents: ready ? "auto" : "none",
          }}
        >
          {ready ? ad.cta : "Sponsored"}
        </a>
      </div>
    </article>
  );
}
