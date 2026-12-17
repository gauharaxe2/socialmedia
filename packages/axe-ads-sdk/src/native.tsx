import { useEffect, useState } from "react";
import { Image, Linking, Pressable, Text, View } from "react-native";
import { AxeAdsClient } from "./client";
import type { AdContext, PlacementFormat, ServedAd } from "./types";

export type AxeAdNativeProps = {
  baseUrl: string;
  publicKey: string;
  placement?: PlacementFormat;
  placementId?: string;
  appId?: string;
  creatorId?: string;
  context?: Omit<AdContext, "creatorId">;
};

export function AxeAdNative({
  baseUrl,
  publicKey,
  placement = "feed",
  placementId,
  appId,
  creatorId,
  context,
}: AxeAdNativeProps) {
  const [ad, setAd] = useState<ServedAd | null>(null);
  const contextKey = JSON.stringify(context ?? {});

  useEffect(() => {
    const client = new AxeAdsClient({ baseUrl, apiKey: publicKey });
    const parsed = JSON.parse(contextKey) as Omit<AdContext, "creatorId">;
    let cancelled = false;
    client
      .requestAd({ placement, placementId, appId, context: { ...parsed, creatorId } })
      .then(async (fill) => {
        if (cancelled || !fill.ad?.token) return;
        setAd(fill.ad);
        await client.recordImpression(fill.ad.token);
      })
      .catch(() => {
        if (!cancelled) setAd(null);
      });
    return () => {
      cancelled = true;
    };
  }, [appId, baseUrl, contextKey, creatorId, placement, placementId, publicKey]);

  if (!ad) return null;
  const open = async () => {
    const client = new AxeAdsClient({ baseUrl, apiKey: publicKey });
    const click = await client.recordClick(ad.token);
    const destination = click.destinationUrl || ad.destinationUrl;
    if (click.status !== "rejected" && destination) await Linking.openURL(destination);
  };
  return (
    <View style={{ borderWidth: 1, borderColor: "#e3d9c8", borderRadius: 16, overflow: "hidden", backgroundColor: "#fffdf8" }}>
      {ad.mediaType === "image" ? <Image source={{ uri: ad.mediaUrl }} accessibilityLabel="" style={{ width: "100%", height: ad.format === "banner" ? 72 : 180 }} /> : null}
      <View style={{ padding: 12 }}>
        <Text style={{ fontSize: 12, letterSpacing: 1, color: "#5e564c" }}>Sponsored</Text>
        <Text style={{ fontWeight: "700" }}>{ad.headline}</Text>
        {ad.format === "banner" ? null : <Text style={{ color: "#5e564c" }}>{ad.body}</Text>}
        <Pressable accessibilityRole="link" onPress={open} style={{ marginTop: 8, backgroundColor: "#0f5c4c", borderRadius: 999, paddingVertical: 8, paddingHorizontal: 12, alignSelf: "flex-start" }}>
          <Text style={{ color: "#ffffff" }}>{ad.cta}</Text>
        </Pressable>
      </View>
    </View>
  );
}
