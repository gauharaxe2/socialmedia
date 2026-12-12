/**
 * Single source of truth for the product name.
 * Rename the app here — web, API, and mobile all import this module.
 * The Expo home-screen name is read from this file via apps/mobile/app.config.ts.
 * The public site is snapglint.com. The slug is used for the Expo scheme and bundle id.
 */
export const brand = {
  name: "Snap Glint",
  slug: "snapglint",
  domain: "snapglint.com",
  tagline: {
    en: "A chronological home for the people you follow.",
    ur: "جنہیں آپ فالو کرتے ہیں، ان کی تازہ ترین کہانیاں۔",
  },
  supportEmail: "safety@snapglint.com",
  colors: {
    navy: "#0f172a",
    gold: "#d4af37",
    goldSoft: "#e6c86e",
  },
} as const;

export type BrandLang = keyof typeof brand.tagline;
