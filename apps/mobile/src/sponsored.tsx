import { axeMobileConfig } from "./axe";
import { axeCreatorId, clickMayOpen, defaultAdCountry, formatMicros, shouldRecordImpression, t, type AxePlacement, type CreatorEarnings, type Lang } from "@snapglint/shared";
import { AxeAdsClient, type ServedAd } from "axe-ads-sdk";
import { useEffect, useRef, useState } from "react";
import { Image, Linking, Pressable, Text, View } from "react-native";

const gold = "#d4af37";
const navy = "#0f172a";

export function SponsoredNative({
  placement,
  placementId,
  creatorId,
  context,
  viewerId,
  visible,
  lang,
  layout = "feed",
}: {
  placement: AxePlacement;
  placementId?: string;
  creatorId?: string | null;
  context?: { country?: string; language?: string; contentCategory?: string };
  viewerId?: string | null;
  visible: boolean;
  lang: Lang;
  layout?: "feed" | "reel" | "banner";
}) {
  const config = axeMobileConfig();
  const resolvedPlacement = placementId || config?.placements[placement] || "";
  const creator = creatorId ? axeCreatorId(creatorId) : null;
  const [ad, setAd] = useState<ServedAd | null>(null);
  const [ready, setReady] = useState(false);
  const recorded = useRef(false);
  const baseUrl = config?.baseUrl ?? "";
  const publicKey = config?.publicKey ?? "";
  const appId = config?.appId ?? "";
  const contextKey = JSON.stringify(context ?? {});

  useEffect(() => {
    if (!baseUrl || !publicKey || !appId || !resolvedPlacement || (creatorId && !creator)) return;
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
        if (!cancelled) setAd(fill.ad?.token ? fill.ad : null);
      })
      .catch(() => {
        if (!cancelled) setAd(null);
      });
    return () => {
      cancelled = true;
    };
  }, [appId, baseUrl, contextKey, creator, creatorId, placement, publicKey, resolvedPlacement, viewerId]);

  useEffect(() => {
    if (!ad || !baseUrl || !publicKey || recorded.current) return;
    if (!shouldRecordImpression(visible ? 1 : 0, recorded.current)) return;
    recorded.current = true;
    const client = new AxeAdsClient({ baseUrl, apiKey: publicKey });
    client
      .recordImpression(ad.token)
      .then((result) => {
        if (clickMayOpen(result.status)) setReady(true);
      })
      .catch(() => undefined);
  }, [ad, baseUrl, publicKey, visible]);

  async function open() {
    if (!baseUrl || !publicKey || !ad) return;
    const client = new AxeAdsClient({ baseUrl, apiKey: publicKey });
    if (!ready) {
      const impression = await client.recordImpression(ad.token);
      if (!clickMayOpen(impression.status)) return;
      recorded.current = true;
      setReady(true);
    }
    const click = await client.recordClick(ad.token);
    const destination = click.destinationUrl || ad.destinationUrl;
    if (clickMayOpen(click.status) && destination) await Linking.openURL(destination);
  }
  if (!ad) return null;
  const banner = layout === "banner";
  return (
    <View style={{ marginHorizontal: 16, marginVertical: 8, borderWidth: 1, borderColor: "#334155", borderRadius: 24, overflow: "hidden", backgroundColor: "#111827" }}>
      {ad.mediaType === "image" && ad.mediaUrl ? (
        <Image source={{ uri: ad.mediaUrl }} accessibilityLabel="" style={{ width: "100%", height: banner ? 72 : layout === "reel" ? 360 : 220 }} />
      ) : null}
      <View style={{ padding: 12, gap: 6 }}>
        <Text style={{ color: gold, fontSize: 12, letterSpacing: 1 }}>{t(lang, "sponsored")}</Text>
        <Text style={{ color: "#f8fafc", fontWeight: "700" }}>{ad.headline}</Text>
        {banner ? null : <Text style={{ color: "#94a3b8" }}>{ad.body}</Text>}
        <Pressable accessibilityRole="link" onPress={() => open().catch(() => undefined)} style={{ marginTop: 4, backgroundColor: ready ? gold : "#8a7340", borderRadius: 999, paddingVertical: 8, paddingHorizontal: 12, alignSelf: "flex-start" }}>
          <Text style={{ color: navy, fontWeight: "700" }}>{ad.cta}</Text>
        </Pressable>
      </View>
    </View>
  );
}

export function EarningsNative({ lang, load }: { lang: Lang; load: () => Promise<CreatorEarnings> }) {
  const [row, setRow] = useState<CreatorEarnings | null>(null);
  useEffect(() => {
    load().then(setRow).catch(() => setRow(null));
  }, [load]);
  if (!row) return null;
  return (
    <View style={{ borderWidth: 1, borderColor: "#334155", borderRadius: 24, padding: 16, gap: 6 }}>
      <Text style={{ color: gold }}>{t(lang, "earnings")}</Text>
      {row.enabled ? (
        <>
          <Text style={{ color: "#f8fafc", fontSize: 28 }}>{formatMicros(row.earningsMicros, row.currency)}</Text>
          <Text style={{ color: "#94a3b8" }}>{t(lang, "earningsHint")}</Text>
          <Text style={{ color: "#f8fafc" }}>
            {t(lang, "impressions")} {row.impressions}
          </Text>
          <Text style={{ color: "#f8fafc" }}>
            {t(lang, "clicks")} {row.clicks}
          </Text>
        </>
      ) : (
        <Text style={{ color: "#94a3b8" }}>{t(lang, "adsOff")}</Text>
      )}
    </View>
  );
}
