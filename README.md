# Snap Glint

Snap Glint (`snapglint.com`) is a following-first photo, carousel, short-video, and Stories app for Pakistan and everyone else. English and Urdu are both first-class, including right-to-left layout. Sponsored placements come from Axe Ads when the env vars below are set. With those vars empty, the API emits no `ad_slot` and the apps render no ad.

The product name lives in one file:

```ts
// packages/shared/src/brand.ts
export const brand = { name: "Snap Glint", domain: "snapglint.com", ... }
```

Web metadata, the API, and the Expo app name all read that module. `apps/mobile/app.config.ts` imports it, so the home-screen name changes with the same edit.

Built for Gauhar Nadeem, Axe's Era Enterprises, as a working MVP that can be clicked through in a browser.

## What works

- Sign up, log in, log out (JWT, revocable), edit profile, set a username, avatar, export, delete account
- Sign in or connect Google, Meta, X, and Microsoft. Without client keys the buttons use a local dev sign-in so the username step can be tried; set the provider env vars for the real OAuth redirect
- Chronological Home feed of people you follow: photos, carousels (up to 10), short video
- 24-hour Stories with a ring bar and a viewer. Expired stories drop off
- Explore grid and search by username, caption, hashtag, including a small Roman Urdu fold (`chaae` matches `chai`) and Urdu script
- Like, comment, save, follow / follow requests for private accounts, share links (`/u/:handle`, `/p/:id`)
- 1:1 messages, including photos, plus message requests when you do not follow each other
- Notifications for follows, likes, comments, and DMs
- Report, block, mute, hidden words, and an admin moderation queue
- Redis feed fan-out, cache, and rate limits, with an in-memory fallback if Redis is down
- Storage interface: local files in dev, S3-compatible (MinIO or Cloudflare R2), and Bunny Stream for video when configured
- Axe Ads, when configured: a Sponsored card every N home posts, a story interstitial between stories, a reel interstitial between videos, and a profile banner. The post or profile author is `creator_id`. Impressions count only once the ad is at least half visible. Web clicks open the signed `click_url`. The mobile app records the click with POST, then opens `destination_url`. Creators see their 70% in Settings and on their own profile. Missing env vars leave this off

## Layout

```
apps/web      Next.js app — the full MVP in the browser
apps/mobile   Expo app — Home, Explore, Create, Messages, Profile
apps/api      Fastify API, Postgres migrations, seed
packages/shared  brand, ad placement rules, types, i18n, API client
packages/axe-ads-sdk  vendored Axe Ads client (not on npm)
```

## Run it

Requirements: Node 22, pnpm 10, and Postgres 16. Redis is optional. Docker Compose is included for Postgres and Redis when you have Docker.

```bash
cp .env.example .env
docker compose up -d          # or use a local Postgres on port 5432
pnpm install
pnpm migrate
pnpm seed
pnpm dev
```

- Web: http://localhost:3000
- API: http://127.0.0.1:4000/health

Without Docker, create the databases and start Redis yourself:

```bash
# as a Postgres superuser
createuser snapglint --pwprompt   # password: snapglint
createdb -O snapglint snapglint
createdb -O snapglint snapglint_test
redis-server --daemonize yes --port 6379
```

The API defaults match `.env.example` (`postgres://snapglint:snapglint@127.0.0.1:5432/snapglint`). If `REDIS_URL` is empty or Redis refuses the connection, rate limits and feed lists stay in process memory. Posts remain in Postgres either way.

### Demo accounts

Password for every seeded account: `demo1234`

| Email | Who |
| --- | --- |
| aisha.khan@snapglint.local | Photographer, fullest feed |
| saira.nazm@snapglint.local | Urdu captions and messages |
| karachi.streets@snapglint.local | Urdu street posts |
| leila.eats@snapglint.local | Chai photo and a short video |
| snapglint@snapglint.local | Snap Glint studio, moderation queue |
| amina.private@snapglint.local | Private account and a message request |

Language and theme: use **اردو** in the header. The document switches to `dir="rtl"`. Dark is the default; light is the warm paper theme. Navy `#0f172a` and gold `#d4af37` are the accents in both.

## Checks

```bash
pnpm test
pnpm typecheck
pnpm lint
pnpm build
```

API tests use `TEST_DATABASE_URL` or `postgres://snapglint:snapglint@127.0.0.1:5432/snapglint_test`, and Redis prefix `snapglint-test`.

## Storage providers

`STORAGE_PROVIDER=local` writes to `apps/api/uploads` and serves signed URLs from the API.

`STORAGE_PROVIDER=s3` (also `r2` or `minio`) uses `@aws-sdk/client-s3`. Point `S3_ENDPOINT` at MinIO or at `https://<account>.r2.cloudflarestorage.com`, and set `S3_PUBLIC_BASE_URL` for the CDN hostname.

`STORAGE_PROVIDER=bunny` sends video to Bunny Stream and images to S3/R2 when those credentials exist, otherwise images stay local. Playback is the Bunny HLS playlist URL.

## Axe Ads

Snap Glint does not share a database with Axe Ads. The secret key stays on the API. The browser and the Expo app only receive the public key. A public key that is actually a secret (`axe_sk_…`) is ignored.

Set the same placement ids on the server and on the client. Demo values, after the Axe Ads seed, are `app_demo_snap_glint`, `axe_sk_test_demo_snap_glint_secret`, `axe_pk_test_demo_snap_glint_public`, and placements `plc_demo_snap_feed`, `plc_demo_snap_story`, `plc_demo_snap_banner`.

| Variable | Where |
| --- | --- |
| `AXE_ADS_API_BASE` | API. Axe Ads origin, no trailing slash |
| `AXE_ADS_APP_ID` | API |
| `AXE_ADS_SECRET_KEY` | API only. Earnings and server calls |
| `AXE_ADS_WEBHOOK_SECRET` | API only. Verifies `X-Axe-Signature` |
| `AXE_ADS_PLACEMENT_FEED` | API. Home feed |
| `AXE_ADS_PLACEMENT_STORY` | API. Stories and reels |
| `AXE_ADS_PLACEMENT_BANNER` | API. Profiles |
| `NEXT_PUBLIC_AXE_ADS_API_BASE` | Web |
| `NEXT_PUBLIC_AXE_ADS_APP_ID` | Web |
| `NEXT_PUBLIC_AXE_ADS_PUBLIC_KEY` | Web. Public key only |
| `NEXT_PUBLIC_AXE_ADS_PLACEMENT_FEED` | Web |
| `NEXT_PUBLIC_AXE_ADS_PLACEMENT_STORY` | Web |
| `NEXT_PUBLIC_AXE_ADS_PLACEMENT_BANNER` | Web |
| `EXPO_PUBLIC_AXE_ADS_API_BASE` | Expo |
| `EXPO_PUBLIC_AXE_ADS_APP_ID` | Expo |
| `EXPO_PUBLIC_AXE_ADS_PUBLIC_KEY` | Expo. Public key only |
| `EXPO_PUBLIC_AXE_ADS_PLACEMENT_FEED` | Expo |
| `EXPO_PUBLIC_AXE_ADS_PLACEMENT_STORY` | Expo |
| `EXPO_PUBLIC_AXE_ADS_PLACEMENT_BANNER` | Expo |

Webhook URL to register on the Snap Glint app in Axe Ads: `POST {PUBLIC_BASE_URL}/webhooks/axe`. The handler checks `X-Axe-Signature` over the raw body and stores one row per `impression_id` and event type. Delivery is best-effort, so Settings also calls `GET /api/v1/earnings` with the secret key. `earnings_micros` is already the creator's 70%. Snap Glint does not split it again.

A no-fill, a rejected token, or a missing public key removes the ad and leaves the post, story, or profile in place.

## Tradeoffs

- Home reads a Redis list of post ids (fan-out on write, rebuilt from Postgres when the list was never warmed or was invalidated). Accounts are not yet split into “celebrity” fan-out-on-read. Postgres is the source of truth.
- Explore ranks a recent window in the API process (recency, likes, comments, saves, language match, report penalty) instead of a learned ranker.
- Realtime DMs are pull-based. Every message is stored in Postgres first. WebSockets can sit on top later.
- Push tokens have a `device_tokens` table and no sender yet. Notifications are in-app.
- Image variants are the original file. The storage interface is where a libvips worker would write 320 / 640 / 1080 WebP later. Video in dev is the uploaded file, not an HLS ladder, unless Bunny is configured.
- Automated moderation is a small spam-phrase hold plus the human queue. It is not a child-safety hash match or a hosted vision API.
- Private media uses signed API URLs (six hours). A production bucket should use its own expiring URLs.
- The mobile app shares the API client and the five tabs, including photo post via the library. It is the starting point for Expo, not a second full UI. Story interstitials are in the web viewer. The phone shows feed cards, reel cards, the profile banner, and earnings.
- Axe Ads webhooks are not retried by the network. The earnings screen falls back to the stored events when the earnings call fails, and prefers the live report when it succeeds.
