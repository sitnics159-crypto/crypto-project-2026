BEGIN;
ALTER TABLE commercial.subscriptions
 ADD CONSTRAINT subscriptions_launch_plan_id_fkey
 FOREIGN KEY (plan_id) REFERENCES commercial.launch_catalog(plan_id);
ALTER TABLE commercial.subscriptions
 DROP CONSTRAINT subscriptions_plan_id_fkey;
COMMIT;
