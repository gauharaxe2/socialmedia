import { brand } from "@snapglint/shared";
import type { ExpoConfig } from "expo/config";

const config: ExpoConfig = {
  name: brand.name,
  slug: brand.slug,
  scheme: brand.slug,
  version: "0.1.0",
  orientation: "portrait",
  userInterfaceStyle: "automatic",
  newArchEnabled: false,
  ios: {
    supportsTablet: true,
    bundleIdentifier: "enterprises.axesera.snapglint",
  },
  android: {
    package: "enterprises.axesera.snapglint",
    adaptiveIcon: { backgroundColor: brand.colors.navy },
  },
  extra: {
    apiUrl: process.env.EXPO_PUBLIC_API_URL || "http://127.0.0.1:4000",
  },
};

export default config;
