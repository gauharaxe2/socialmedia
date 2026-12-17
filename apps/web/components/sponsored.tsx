"use client";

import { axeWebConfig } from "@/lib/axe";
import { axeCreatorId, clickMayOpen, defaultAdCountry, shouldRecordImpression, type AxePlacement } from "@snapglint/shared";
import { AxeAdsClient, type ServedAd } from "axe-ads-sdk";
import { useEffect, useRef, useState } from "react";
import { useT } from "./ui";

type Layout = "feed" | "reel" | "story" | "banner";

export function SponsoredCard({
  placement,
  placementId,
  creatorId,
  context,
  viewerId,
  layout = "feed",
  onEmpty,
}: {
  placement: AxePlacement;
  placementId?: string;
  creatorId?: string | null;
  context?: { country?: string; language?: string; contentCategory?: string };
  viewerId?: string | null;
  layout?: Layout;
  onEmpty?: () => void;
}) {
  const tr = useT();
  const config = axeWebConfig();
  const baseUrl = config?.baseUrl ?? "";
  const publicKey = config?.publicKey ?? "";
  const appId = config?.appId ?? "";
  const resolvedPlacement = placementId || config?.placements[placement] || "";
  const creator = creatorId ? axeCreatorId(creatorId) : null;
  const [ad, setAd] = useState<ServedAd | null>(null);
  const [ready, setReady] = useState(false);
  const [mediaOk, setMediaOk] = useState(true);
  const frame = useRef<HTMLElement | null>(null);
  const recorded = useRef(false);
  const reported = useRef(false);
  const onEmptyRef = useRef(onEmpty);
  onEmptyRef.current = onEmpty;
  const contextKey = JSON.stringify(context ?? {});

  function reportEmpty() {
    if (reported.current) return;
    reported.current = true;
    onEmptyRef.current?.();
  }

  useEffect(() => {
    if (!baseUrl || !publicKey || !appId || !resolvedPlacement || (creatorId && !creator)) {
      reportEmpty();
      return;
    }
    const client = new AxeAdsClient({ baseUrl, apiKey: publicKey });
    const parsed = JSON.parse(contextKey) as { country?: string; language?: string; contentCategory?: string };
    let cancelled = false;
    client
      .requestAd({
        placement,
        placementId: resolvedPlacement,
        appId,
        context: {
          country: parsed.country || defaultAdCountry,
          language: parsed.language,
          contentCategory: parsed.contentCategory,
          creatorId: creator || undefined,
          userId: viewerId || undefined,
        },
      })
      .then((fill) => {
        if (cancelled) return;
        if (!fill.ad?.token) {
          reportEmpty();
          return;
        }
        setAd(fill.ad);
      })
      .catch(() => {
        if (!cancelled) reportEmpty();
      });
    return () => {
      cancelled = true;
    };
  }, [appId, baseUrl, contextKey, creator, creatorId, placement, publicKey, resolvedPlacement, viewerId]);

  useEffect(() => {
    const node = frame.current;
    if (!ad || !node || !baseUrl || !publicKey) return;
    const client = new AxeAdsClient({ baseUrl, apiKey: publicKey });
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.some((entry) => entry.isIntersecting && shouldRecordImpression(entry.intersectionRatio, recorded.current));
        if (!visible || recorded.current) return;
        recorded.current = true;
        client
          .recordImpression(ad.token)
          .then((result) => {
            if (clickMayOpen(result.status)) setReady(true);
          })
          .catch(() => undefined);
      },
      { threshold: 0.5 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [ad, baseUrl, publicKey]);

  if (!ad) return null;
  const banner = layout === "banner";
  const frameClass = banner
    ? "flex items-center gap-3 overflow-hidden rounded-3xl border border-line bg-card p-3 shadow-card"
    : "overflow-hidden rounded-3xl border border-line bg-card shadow-card";
  const mediaClass = banner
    ? "h-24 w-24 shrink-0 rounded-2xl object-cover"
    : layout === "reel"
      ? "max-h-[70vh] min-h-[60vh] w-full object-cover"
      : layout === "story"
        ? "max-h-[60vh] w-full bg-black object-contain"
        : "aspect-[4/5] w-full object-cover";
  return (
    <article ref={frame} className={frameClass} data-sponsored={placement} aria-label={tr("sponsored")}>
      {mediaOk && ad.mediaUrl ? (
        ad.mediaType === "video" ? (
          <video src={ad.mediaUrl} controls muted playsInline className={mediaClass} onError={() => setMediaOk(false)} />
        ) : (
          <img src={ad.mediaUrl} alt="" className={mediaClass} onError={() => setMediaOk(false)} />
        )
      ) : null}
      <div className={banner ? "min-w-0" : "grid gap-2 p-4"}>
        <p className="text-xs tracking-[0.18em] text-gold">{tr("sponsored")}</p>
        <strong dir="auto" className="block font-medium">
          {ad.headline}
        </strong>
        {banner ? null : (
          <p dir="auto" className="text-sm text-muted">
            {ad.body}
          </p>
        )}
        {ready ? (
          <a
            href={ad.clickUrl}
            target="_blank"
            rel="sponsored noopener noreferrer"
            className="mt-1 inline-block w-fit rounded-full bg-gold px-4 py-2 text-sm text-navy"
          >
            {ad.cta}
          </a>
        ) : (
          <span className="mt-1 inline-block w-fit rounded-full bg-gold/40 px-4 py-2 text-sm text-navy">{ad.cta}</span>
        )}
      </div>
    </article>
  );
}
