BEGIN;
CREATE TABLE commercial.launch_catalog (
 plan_id text PRIMARY KEY CHECK (plan_id IN ('free','basic','pro','business','enterprise')),
 price_cents integer,
 minimum_cents integer,
 currency text NOT NULL DEFAULT 'USD' CHECK (currency='USD'),
 checkout_enabled boolean NOT NULL DEFAULT false CHECK (NOT checkout_enabled),
 CHECK ((plan_id='enterprise' AND price_cents IS NULL AND minimum_cents IS NOT NULL AND minimum_cents=29900)
 OR (plan_id<>'enterprise' AND price_cents IS NOT NULL AND minimum_cents IS NULL AND price_cents=CASE plan_id WHEN 'free' THEN 0 WHEN 'basic' THEN 900 WHEN 'pro' THEN 2900 WHEN 'business' THEN 9900 END))
);
INSERT INTO commercial.launch_catalog(plan_id,price_cents,minimum_cents) VALUES
 ('free',0,NULL),('basic',900,NULL),('pro',2900,NULL),('business',9900,NULL),('enterprise',NULL,29900);
REVOKE ALL ON commercial.launch_catalog FROM PUBLIC;
COMMIT;
