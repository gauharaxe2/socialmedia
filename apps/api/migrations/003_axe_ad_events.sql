CREATE TABLE axe_ad_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id text,
  type text NOT NULL CHECK (type IN ('ad.impression', 'ad.click')),
  impression_id text NOT NULL,
  creator_id text,
  app_id text,
  placement_id text,
  placement text,
  campaign_id text,
  creative_id text,
  currency text NOT NULL DEFAULT 'USD',
  billed_micros bigint NOT NULL DEFAULT 0,
  publisher_share_micros bigint NOT NULL DEFAULT 0,
  platform_share_micros bigint NOT NULL DEFAULT 0,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (impression_id, type)
);

CREATE INDEX axe_ad_events_creator ON axe_ad_events (creator_id, occurred_at);
