-- ============================================================
-- Row-Level Security: enforce tenant isolation at DB layer
-- Every business table gets RLS enabled + a policy that
-- compares tenant_id to the session variable app.current_tenant_id
-- ============================================================

-- Helper function: read current tenant from session var
CREATE OR REPLACE FUNCTION current_tenant_id() RETURNS uuid
  LANGUAGE sql STABLE
  AS $$
    SELECT NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
  $$;

-- ── tenants ──────────────────────────────────────────────────
ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenants FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON tenants
  USING (id = current_tenant_id());

-- ── subscriptions ────────────────────────────────────────────
ALTER TABLE subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscriptions FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON subscriptions
  USING (tenant_id = current_tenant_id());

-- ── users ────────────────────────────────────────────────────
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE users FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON users
  USING (tenant_id = current_tenant_id());

-- ── leads ────────────────────────────────────────────────────
ALTER TABLE leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE leads FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON leads
  USING (tenant_id = current_tenant_id());

-- ── customers ────────────────────────────────────────────────
ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE customers FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON customers
  USING (tenant_id = current_tenant_id());

-- ── invoices ─────────────────────────────────────────────────
ALTER TABLE invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoices FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON invoices
  USING (tenant_id = current_tenant_id());

-- invoice_line_items: join-through, scoped via invoices FK
ALTER TABLE invoice_line_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoice_line_items FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON invoice_line_items
  USING (
    EXISTS (
      SELECT 1 FROM invoices i
      WHERE i.id = invoice_line_items.invoice_id
        AND i.tenant_id = current_tenant_id()
    )
  );

-- ── products ─────────────────────────────────────────────────
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE products FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON products
  USING (tenant_id = current_tenant_id());

-- ── stock_movements ──────────────────────────────────────────
ALTER TABLE stock_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_movements FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON stock_movements
  USING (tenant_id = current_tenant_id());

-- ── employees ────────────────────────────────────────────────
ALTER TABLE employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE employees FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON employees
  USING (tenant_id = current_tenant_id());

-- ── audit_logs ───────────────────────────────────────────────
-- (created in a later migration; RLS applied there)

-- ── purchase_orders ──────────────────────────────────────────
-- (created in ERP-workflow migration; RLS applied there)

-- ── gl_entries ───────────────────────────────────────────────
-- (created in ERP-workflow migration; RLS applied there)

-- Grant the application role bypass on system tables only;
-- all business tables stay behind RLS.
-- In production: create a dedicated role "erp_app" and grant it here.
-- GRANT ALL ON ALL TABLES IN SCHEMA public TO erp_app;
-- ALTER ROLE erp_app SET app.current_tenant_id = '';
