import { axePublicConfig } from "@snapglint/shared";

export function axeMobileConfig() {
  return axePublicConfig({
    baseUrl: process.env.EXPO_PUBLIC_AXE_ADS_API_BASE,
    appId: process.env.EXPO_PUBLIC_AXE_ADS_APP_ID,
    publicKey: process.env.EXPO_PUBLIC_AXE_ADS_PUBLIC_KEY,
    feed: process.env.EXPO_PUBLIC_AXE_ADS_PLACEMENT_FEED,
    story: process.env.EXPO_PUBLIC_AXE_ADS_PLACEMENT_STORY,
    banner: process.env.EXPO_PUBLIC_AXE_ADS_PLACEMENT_BANNER,
  });
}
