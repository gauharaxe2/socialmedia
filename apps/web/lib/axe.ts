import { axePublicConfig } from "@snapglint/shared";

export function axeWebConfig() {
  return axePublicConfig({
    baseUrl: process.env.NEXT_PUBLIC_AXE_ADS_API_BASE,
    appId: process.env.NEXT_PUBLIC_AXE_ADS_APP_ID,
    publicKey: process.env.NEXT_PUBLIC_AXE_ADS_PUBLIC_KEY,
    feed: process.env.NEXT_PUBLIC_AXE_ADS_PLACEMENT_FEED,
    story: process.env.NEXT_PUBLIC_AXE_ADS_PLACEMENT_STORY,
    banner: process.env.NEXT_PUBLIC_AXE_ADS_PLACEMENT_BANNER,
  });
}
