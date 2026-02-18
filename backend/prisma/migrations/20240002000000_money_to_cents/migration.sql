-- ============================================================
-- Migration: Convert all monetary columns from DECIMAL to
-- INTEGER CENTS (BIGINT) to eliminate floating-point errors.
--
-- Strategy:
--   1. Add new _cents columns
--   2. Backfill: multiply existing decimal × 100, round
--   3. Drop old columns
--   4. Rename _cents → original name
-- ============================================================

-- ── invoices ─────────────────────────────────────────────────

ALTER TABLE invoices
  ADD COLUMN subtotal_cents BIGINT,
  ADD COLUMN tax_amount_cents BIGINT,
  ADD COLUMN total_cents BIGINT;

UPDATE invoices
  SET subtotal_cents   = ROUND(subtotal   * 100)::BIGINT,
      tax_amount_cents = ROUND(tax_amount * 100)::BIGINT,
      total_cents      = ROUND(total      * 100)::BIGINT;

ALTER TABLE invoices
  ALTER COLUMN subtotal_cents   SET NOT NULL,
  ALTER COLUMN tax_amount_cents SET NOT NULL,
  ALTER COLUMN total_cents      SET NOT NULL;

ALTER TABLE invoices
  DROP COLUMN subtotal,
  DROP COLUMN tax_amount,
  DROP COLUMN total;

ALTER TABLE invoices
  RENAME COLUMN subtotal_cents   TO subtotal;
ALTER TABLE invoices
  RENAME COLUMN tax_amount_cents TO tax_amount;
ALTER TABLE invoices
  RENAME COLUMN total_cents      TO total;

-- tax_rate stays as DECIMAL(5,2) — it's a percentage, not a money value

-- ── invoice_line_items ───────────────────────────────────────

ALTER TABLE invoice_line_items
  ADD COLUMN unit_price_cents BIGINT,
  ADD COLUMN amount_cents     BIGINT;

UPDATE invoice_line_items
  SET unit_price_cents = ROUND(unit_price * 100)::BIGINT,
      amount_cents     = ROUND(amount     * 100)::BIGINT;

ALTER TABLE invoice_line_items
  ALTER COLUMN unit_price_cents SET NOT NULL,
  ALTER COLUMN amount_cents     SET NOT NULL;

ALTER TABLE invoice_line_items
  DROP COLUMN unit_price,
  DROP COLUMN amount;

ALTER TABLE invoice_line_items
  RENAME COLUMN unit_price_cents TO unit_price;
ALTER TABLE invoice_line_items
  RENAME COLUMN amount_cents     TO amount;

-- ── products ─────────────────────────────────────────────────

ALTER TABLE products
  ADD COLUMN unit_price_cents BIGINT;

UPDATE products
  SET unit_price_cents = ROUND(unit_price * 100)::BIGINT;

ALTER TABLE products
  ALTER COLUMN unit_price_cents SET NOT NULL;

ALTER TABLE products
  DROP COLUMN unit_price;

ALTER TABLE products
  RENAME COLUMN unit_price_cents TO unit_price;

-- ── employees (salary) ───────────────────────────────────────

ALTER TABLE employees
  ADD COLUMN salary_cents BIGINT;

UPDATE employees
  SET salary_cents = ROUND(salary * 100)::BIGINT
  WHERE salary IS NOT NULL;

ALTER TABLE employees
  DROP COLUMN salary;

ALTER TABLE employees
  RENAME COLUMN salary_cents TO salary;

-- ── Comments for future devs ─────────────────────────────────
COMMENT ON COLUMN invoices.subtotal   IS 'Amount in cents (integer). Divide by 100 for display.';
COMMENT ON COLUMN invoices.tax_amount IS 'Amount in cents (integer). Divide by 100 for display.';
COMMENT ON COLUMN invoices.total      IS 'Amount in cents (integer). Divide by 100 for display.';
COMMENT ON COLUMN products.unit_price IS 'Price in cents (integer). Divide by 100 for display.';
COMMENT ON COLUMN employees.salary    IS 'Annual salary in cents (integer). Divide by 100 for display.';
