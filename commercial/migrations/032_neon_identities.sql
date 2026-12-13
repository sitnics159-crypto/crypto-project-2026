BEGIN;
CREATE TABLE commercial.neon_identities (
 issuer text NOT NULL CHECK (length(issuer) BETWEEN 1 AND 512),
 subject text NOT NULL CHECK (length(subject) BETWEEN 1 AND 255),
 user_id uuid NOT NULL REFERENCES commercial.users(id),
 PRIMARY KEY (issuer, subject),
 UNIQUE (issuer, user_id)
);
REVOKE ALL ON commercial.neon_identities FROM PUBLIC;
COMMIT;
