BEGIN;
-- Explicit production identity binding only. No payment or subscription grants.
CREATE ROLE production_identity_worker NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE FUNCTION commercial.bind_verified_production_identity(p_issuer text,p_subject text)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog','commercial'
AS $function$
DECLARE v_subject uuid; v_user uuid;
BEGIN
 IF p_issuer IS DISTINCT FROM 'https://ep-ancient-fog-bg5vp81z.neonauth.c-9.eu-central-1.aws.neon.tech/neondb/auth'
    OR p_subject IS NULL OR p_subject !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
  RAISE EXCEPTION 'Invalid production identity';
 END IF;
 v_subject:=p_subject::uuid;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_issuer||':'||p_subject,0));
 IF NOT EXISTS(SELECT 1 FROM neon_auth."user" u WHERE u.id=v_subject AND u."emailVerified" IS TRUE AND NOT coalesce(u.banned,false)) THEN
  RAISE EXCEPTION 'Unverified production identity';
 END IF;
 SELECT i.user_id INTO v_user FROM commercial.neon_identities i WHERE i.issuer=p_issuer AND i.subject=p_subject;
 IF FOUND THEN RETURN v_user; END IF;
 INSERT INTO commercial.users DEFAULT VALUES RETURNING id INTO v_user;
 INSERT INTO commercial.neon_identities(issuer,subject,user_id) VALUES(p_issuer,p_subject,v_user);
 RETURN v_user;
END $function$;
REVOKE ALL ON FUNCTION commercial.bind_verified_production_identity(text,text) FROM PUBLIC;
GRANT USAGE ON SCHEMA commercial TO production_identity_worker;
GRANT EXECUTE ON FUNCTION commercial.bind_verified_production_identity(text,text) TO production_identity_worker;
COMMIT;
