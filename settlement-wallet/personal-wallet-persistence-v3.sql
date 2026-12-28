BEGIN;

CREATE TABLE personal_wallet.eth_operations (
    operation_id uuid PRIMARY KEY,
    owner_id text NOT NULL
        CHECK (length(owner_id) BETWEEN 1 AND 256),
    chain_id integer NOT NULL DEFAULT 1
        CHECK (chain_id = 1),
    sender_address text NOT NULL
        CHECK (sender_address ~ '^0x[0-9a-f]{40}$'),
    recipient_address text NOT NULL
        CHECK (recipient_address ~ '^0x[0-9a-f]{40}$'),
    amount_wei numeric(78,0) NOT NULL
        CHECK (amount_wei > 0),
    estimated_fee_wei numeric(78,0) NOT NULL
        CHECK (estimated_fee_wei >= 0),
    actual_fee_wei numeric(78,0)
        CHECK (actual_fee_wei >= 0),
    tx_hash text UNIQUE
        CHECK (tx_hash ~ '^0x[0-9a-f]{64}$'),
    status text NOT NULL DEFAULT 'prepared'
        CHECK (status IN (
            'prepared',
            'awaiting_confirmation',
            'submission_unknown',
            'submitted',
            'confirmed',
            'failed',
            'cancelled'
        )),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK (
        status NOT IN ('submitted', 'confirmed')
        OR tx_hash IS NOT NULL
    )
);

CREATE INDEX eth_operations_owner_idx
    ON personal_wallet.eth_operations
    (owner_id, created_at DESC);

CREATE UNIQUE INDEX eth_operations_active_owner_idx
    ON personal_wallet.eth_operations (owner_id)
    WHERE status IN (
        'prepared',
        'awaiting_confirmation',
        'submission_unknown',
        'submitted'
    );

COMMIT;
