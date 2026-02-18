-- ============================================================
-- Audit Log table — immutable record of every create/update/delete
-- across all business entities.
-- ============================================================

CREATE TABLE audit_logs (
  id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID        NOT NULL,
  actor_id      UUID,                                   -- NULL for system actions
  actor_email   TEXT,
  action        TEXT        NOT NULL,                   -- CREATE | UPDATE | DELETE
  resource      TEXT        NOT NULL,                   -- table name, e.g. 'invoices'
  resource_id   TEXT        NOT NULL,                   -- PK of the changed row
  before        JSONB,                                  -- snapshot before change (UPDATE/DELETE)
  after         JSONB,                                  -- snapshot after change (CREATE/UPDATE)
  ip_address    TEXT,
  user_agent    TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Audit logs are append-only; prevent modification
CREATE RULE no_update_audit AS ON UPDATE TO audit_logs DO INSTEAD NOTHING;
CREATE RULE no_delete_audit AS ON DELETE TO audit_logs DO INSTEAD NOTHING;

-- Indexes for the most common query patterns
CREATE INDEX idx_audit_tenant        ON audit_logs (tenant_id, created_at DESC);
CREATE INDEX idx_audit_resource      ON audit_logs (tenant_id, resource, resource_id);
CREATE INDEX idx_audit_actor         ON audit_logs (tenant_id, actor_id);

-- RLS
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON audit_logs
  USING (tenant_id = current_tenant_id());

COMMENT ON TABLE audit_logs IS 'Append-only audit trail for all business entity changes.';
