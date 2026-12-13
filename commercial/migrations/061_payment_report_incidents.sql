BEGIN;
-- Sandbox incident transitions only. No ledger, payment or entitlement privileges.
CREATE ROLE payment_incident_worker NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE TABLE commercial.payment_report_incidents(
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 observed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 codes text[] NOT NULL,
 CHECK(cardinality(codes)<=14)
);
REVOKE ALL ON commercial.payment_report_incidents FROM PUBLIC;
CREATE FUNCTION commercial.record_payment_report_incident(p_codes text[])
RETURNS TABLE(action text,incident_id bigint)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,commercial AS $fn$
DECLARE normalized text[]; prior text[]; previous_id bigint; new_id bigint;
BEGIN
 IF p_codes IS NULL OR cardinality(p_codes)>14 OR EXISTS(
 SELECT 1 FROM unnest(p_codes) AS c(code) WHERE c.code IS NULL OR c.code NOT IN (
 'report_unavailable','report_invalid','report_attention','stripe_ledger_mismatches','stripe_unactivated_receipts','stripe_recovery_pending','stripe_recovery_review','stripe_cancel_pending','stripe_cancel_review','paynet_pending','paynet_expired','paynet_invalid','paynet_review_open','paynet_review_unchecked')
 ) THEN RAISE EXCEPTION 'invalid incident codes'; END IF;
 SELECT coalesce(array_agg(DISTINCT c.code ORDER BY c.code),ARRAY[]::text[]) INTO normalized FROM unnest(p_codes) AS c(code);
 PERFORM pg_advisory_xact_lock(58061,1);
 SELECT i.codes,i.id INTO prior,previous_id FROM commercial.payment_report_incidents i ORDER BY i.id DESC LIMIT 1;
 IF prior IS NULL AND cardinality(normalized)=0 THEN RETURN QUERY SELECT 'unchanged'::text,NULL::bigint; RETURN; END IF;
 IF prior=normalized THEN RETURN QUERY SELECT 'unchanged'::text,previous_id; RETURN; END IF;
 INSERT INTO commercial.payment_report_incidents(codes) VALUES(normalized) RETURNING id INTO new_id;
 RETURN QUERY SELECT CASE WHEN cardinality(normalized)=0 THEN 'recovered' ELSE 'alert' END,new_id;
END $fn$;
CREATE FUNCTION commercial.read_payment_report_incident()
RETURNS TABLE(incident_id bigint,codes text[],observed_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,commercial AS $fn$
 SELECT i.id,i.codes,i.observed_at FROM commercial.payment_report_incidents i ORDER BY i.id DESC LIMIT 1
$fn$;
REVOKE ALL ON FUNCTION commercial.record_payment_report_incident(text[]),commercial.read_payment_report_incident() FROM PUBLIC;
GRANT USAGE ON SCHEMA commercial TO payment_incident_worker;
GRANT EXECUTE ON FUNCTION commercial.record_payment_report_incident(text[]),commercial.read_payment_report_incident() TO payment_incident_worker;
COMMIT;
