# Snap Glint

Snap Glint (`snapglint.com`) is a following-first photo, carousel, short-video, and Stories app for Pakistan and everyone else. English and Urdu are both first-class, including right-to-left layout. **Axe Ads is off.** The feed contract reserves an `ad_slot` item and an `ad_placements` table, and the API never emits a sponsored item while the switch in `packages/shared/src/ads.ts` is `false`.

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

## Layout

```
apps/web      Next.js app — the full MVP in the browser
apps/mobile   Expo app — Home, Explore, Create, Messages, Profile
apps/api      Fastify API, Postgres migrations, seed
packages/shared  brand, ads switch, types, i18n, API client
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

The landing page has one-tap login for these accounts. Set `NEXT_PUBLIC_SHOW_DEMOS=false` before a public deploy and remove the buttons if you no longer want them on `/` (they are always shown in this MVP so the app can be reviewed immediately).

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

## Tradeoffs

- Home reads a Redis list of post ids (fan-out on write, rebuilt from Postgres when the list was never warmed or was invalidated). Accounts are not yet split into “celebrity” fan-out-on-read. Postgres is the source of truth.
- Explore ranks a recent window in the API process (recency, likes, comments, saves, language match, report penalty) instead of a learned ranker.
- Realtime DMs are pull-based. Every message is stored in Postgres first. WebSockets can sit on top later.
- Push tokens have a `device_tokens` table and no sender yet. Notifications are in-app.
- Image variants are the original file. The storage interface is where a libvips worker would write 320 / 640 / 1080 WebP later. Video in dev is the uploaded file, not an HLS ladder, unless Bunny is configured.
- Automated moderation is a small spam-phrase hold plus the human queue. It is not a child-safety hash match or a hosted vision API.
- Private media uses signed API URLs (six hours). A production bucket should use its own expiring URLs.
- The mobile app shares the API client and the five tabs, including photo post via the library. It is the starting point for Expo, not a second full UI.
