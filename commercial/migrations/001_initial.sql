BEGIN;
CREATE SCHEMA commercial;
CREATE TABLE commercial.users (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE commercial.plans (
 id text PRIMARY KEY,
 price_cents integer NOT NULL CHECK (price_cents >= 0),
 currency text NOT NULL CHECK (currency = 'USD')
);
INSERT INTO commercial.plans VALUES ('free',0,'USD'),('pro',999,'USD'),('business',4900,'USD');
CREATE TABLE commercial.subscriptions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL REFERENCES commercial.users(id),
 plan_id text NOT NULL REFERENCES commercial.plans(id),
 status text NOT NULL CHECK (status IN ('pending','active','cancelled','expired')),
 starts_at timestamptz NOT NULL,
 ends_at timestamptz NOT NULL CHECK (ends_at > starts_at)
);
CREATE UNIQUE INDEX one_active_subscription ON commercial.subscriptions(user_id) WHERE status = 'active';
CREATE TABLE commercial.invoices (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL REFERENCES commercial.users(id),
 plan_id text NOT NULL REFERENCES commercial.plans(id),
 amount_cents integer NOT NULL CHECK (amount_cents >= 0),
 currency text NOT NULL CHECK (currency = 'USD'),
 status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid','expired','cancelled')),
 created_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL CHECK (expires_at > created_at)
);
COMMIT;
