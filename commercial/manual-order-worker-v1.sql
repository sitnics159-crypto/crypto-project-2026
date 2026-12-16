-- Apply only after explicit production migration approval.
-- Requires commercial/manual-order-request-v1.sql. No password belongs in Git.
BEGIN;
CREATE ROLE production_manual_order_worker NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
GRANT USAGE ON SCHEMA commercial TO production_manual_order_worker;
GRANT EXECUTE ON FUNCTION commercial.request_manual_order(text,text,text) TO production_manual_order_worker;
COMMIT;
-- Enable LOGIN and set a strong credential through the approved secret mechanism only.
-- Never grant table access, the identity binder or settlement functions to this role.
