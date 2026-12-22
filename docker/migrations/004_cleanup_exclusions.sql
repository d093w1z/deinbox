-- Senders the user never wants suggested or cleaned up in bulk.
CREATE TABLE cleanup_exclusions (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    sender_email VARCHAR(255) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, sender_email)
);
