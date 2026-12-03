-- Sandbox inbox only. No subscription activation or ledger mutation.
CREATE TABLE commercial.sandbox_webhook_inbox (
 event_id text PRIMARY KEY CHECK (event_id ~ '^[A-Za-z0-9_-]{1,128}$'),
 body_sha256 bytea NOT NULL CHECK (octet_length(body_sha256)=32),
 received_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
REVOKE ALL ON commercial.sandbox_webhook_inbox FROM PUBLIC;
