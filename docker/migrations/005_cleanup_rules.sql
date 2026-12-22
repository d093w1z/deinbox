-- Saved searches paired with one safe action (archive or mark as read).
-- Rules only run when the user presses "Run now".
CREATE TABLE cleanup_rules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    action TEXT NOT NULL CHECK (action IN ('archive', 'markRead')),
    conditions JSONB NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_cleanup_rules_user ON cleanup_rules(user_id, created_at);
