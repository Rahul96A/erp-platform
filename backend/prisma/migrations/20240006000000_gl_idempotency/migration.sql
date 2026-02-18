-- ─────────────────────────────────────────────────────────────────
-- Migration: GL idempotency key
--
-- Problem: updateStatus() creates GL entries inside a DB transaction.
-- If the client times out and retries (the DB committed but the HTTP
-- response was lost), GL entries are written a second time.
-- The GL is append-only so they cannot be removed — silent corruption.
--
-- Solution: add an idempotency_key column (UNIQUE) to
-- general_ledger_entries. Each journal posting is keyed on
-- "<invoiceId|poId>:<toStatus>:<accountCode>" so a retry that tries
-- to insert the same entry just hits the UNIQUE constraint and is
-- safely ignored with ON CONFLICT DO NOTHING.
-- ─────────────────────────────────────────────────────────────────

ALTER TABLE general_ledger_entries
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT;

-- Partial unique index: only enforced on rows that have a key set.
-- Existing rows (null key) are unaffected.
CREATE UNIQUE INDEX IF NOT EXISTS uq_gl_idempotency_key
  ON general_ledger_entries (idempotency_key)
  WHERE idempotency_key IS NOT NULL;
