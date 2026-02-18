-- ─────────────────────────────────────────────────────────────────
-- Migration: ERP Workflows
--   1. Extend InvoiceStatus enum with PENDING_APPROVAL / APPROVED
--   2. Add approval columns to invoices
--   3. Create purchase_orders + purchase_order_line_items tables
--   4. Create general_ledger_entries table
--   5. Add PurchaseOrderStatus enum
--   6. Add GlEntryType enum
--   7. Apply RLS to new tables
-- ─────────────────────────────────────────────────────────────────

-- 1. Extend InvoiceStatus enum
--    PostgreSQL requires renaming old → new, creating replacement, then migrating.
ALTER TYPE "InvoiceStatus" ADD VALUE IF NOT EXISTS 'PENDING_APPROVAL' BEFORE 'SENT';
ALTER TYPE "InvoiceStatus" ADD VALUE IF NOT EXISTS 'APPROVED' BEFORE 'SENT';

-- 2. Approval columns on invoices
ALTER TABLE invoices
  ADD COLUMN IF NOT EXISTS "approvedAt"      TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS "approvedBy"      TEXT,
  ADD COLUMN IF NOT EXISTS "rejectionReason" TEXT;

-- 3. PurchaseOrderStatus enum
DO $$ BEGIN
  CREATE TYPE "PurchaseOrderStatus" AS ENUM (
    'DRAFT',
    'PENDING_APPROVAL',
    'APPROVED',
    'ORDERED',
    'PARTIALLY_RECEIVED',
    'RECEIVED',
    'CANCELED'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 4. GlEntryType enum
DO $$ BEGIN
  CREATE TYPE "GlEntryType" AS ENUM ('DEBIT', 'CREDIT');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 5. purchase_orders
CREATE TABLE IF NOT EXISTS purchase_orders (
  id                UUID                  PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenantId"        UUID                  NOT NULL REFERENCES tenants(id),
  number            TEXT                  NOT NULL,
  status            "PurchaseOrderStatus" NOT NULL DEFAULT 'DRAFT',
  "supplierName"    TEXT                  NOT NULL,
  "supplierEmail"   TEXT,
  "expectedDate"    TIMESTAMPTZ,
  subtotal          BIGINT                NOT NULL DEFAULT 0,
  "taxRate"         NUMERIC(5,2)          NOT NULL DEFAULT 0,
  "taxAmount"       BIGINT                NOT NULL DEFAULT 0,
  total             BIGINT                NOT NULL DEFAULT 0,
  notes             TEXT,
  "approvedAt"      TIMESTAMPTZ,
  "approvedBy"      TEXT,
  "rejectionReason" TEXT,
  "orderedAt"       TIMESTAMPTZ,
  "receivedAt"      TIMESTAMPTZ,
  "createdAt"       TIMESTAMPTZ           NOT NULL DEFAULT NOW(),
  "updatedAt"       TIMESTAMPTZ           NOT NULL DEFAULT NOW(),
  "deletedAt"       TIMESTAMPTZ,

  CONSTRAINT uq_po_tenant_number UNIQUE ("tenantId", number)
);

CREATE INDEX IF NOT EXISTS idx_po_tenant     ON purchase_orders ("tenantId");
CREATE INDEX IF NOT EXISTS idx_po_tenant_status ON purchase_orders ("tenantId", status);

-- 6. purchase_order_line_items
CREATE TABLE IF NOT EXISTS purchase_order_line_items (
  id                  UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  "purchaseOrderId"   UUID         NOT NULL REFERENCES purchase_orders(id) ON DELETE CASCADE,
  description         TEXT         NOT NULL,
  quantity            NUMERIC(10,2) NOT NULL,
  "unitPrice"         BIGINT       NOT NULL,
  amount              BIGINT       NOT NULL,
  "receivedQty"       NUMERIC(10,2) NOT NULL DEFAULT 0,
  "productId"         UUID,
  "createdAt"         TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  "updatedAt"         TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_poli_po ON purchase_order_line_items ("purchaseOrderId");

-- 7. general_ledger_entries (append-only double-entry journal)
CREATE TABLE IF NOT EXISTS general_ledger_entries (
  id                UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenantId"        UUID         NOT NULL REFERENCES tenants(id),
  "accountCode"     TEXT         NOT NULL,
  "accountName"     TEXT         NOT NULL,
  type              "GlEntryType" NOT NULL,
  "amountCents"     BIGINT       NOT NULL CHECK ("amountCents" >= 0),
  description       TEXT         NOT NULL,
  "invoiceId"       UUID         REFERENCES invoices(id),
  "purchaseOrderId" UUID         REFERENCES purchase_orders(id),
  "entryDate"       TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  "createdAt"       TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- Prevent modifications — GL is immutable by design
CREATE RULE no_update_gl AS ON UPDATE TO general_ledger_entries DO INSTEAD NOTHING;
CREATE RULE no_delete_gl AS ON DELETE TO general_ledger_entries DO INSTEAD NOTHING;

CREATE INDEX IF NOT EXISTS idx_gl_tenant_date ON general_ledger_entries ("tenantId", "entryDate" DESC);
CREATE INDEX IF NOT EXISTS idx_gl_account     ON general_ledger_entries ("tenantId", "accountCode");
CREATE INDEX IF NOT EXISTS idx_gl_invoice     ON general_ledger_entries ("invoiceId");
CREATE INDEX IF NOT EXISTS idx_gl_po          ON general_ledger_entries ("purchaseOrderId");

-- 8. Row Level Security
ALTER TABLE purchase_orders         ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_orders         FORCE ROW LEVEL SECURITY;
ALTER TABLE purchase_order_line_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_order_line_items FORCE ROW LEVEL SECURITY;
ALTER TABLE general_ledger_entries  ENABLE ROW LEVEL SECURITY;
ALTER TABLE general_ledger_entries  FORCE ROW LEVEL SECURITY;

-- purchase_orders: tenant_id column
CREATE POLICY tenant_isolation ON purchase_orders
  USING ("tenantId" = current_tenant_id());

-- purchase_order_line_items: join through parent
CREATE POLICY tenant_isolation ON purchase_order_line_items
  USING (
    EXISTS (
      SELECT 1 FROM purchase_orders po
      WHERE po.id = "purchaseOrderId"
        AND po."tenantId" = current_tenant_id()
    )
  );

-- general_ledger_entries: tenant_id column
CREATE POLICY tenant_isolation ON general_ledger_entries
  USING ("tenantId" = current_tenant_id());
