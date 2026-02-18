-- ─────────────────────────────────────────────────────────────────
-- Migration: Atomic document number sequences
--
-- Problem: the previous COUNT(*)+1 approach is NOT atomic.
-- Two concurrent inserts both read the same count and produce the
-- same document number, violating the UNIQUE constraint or —
-- worse — silently generating duplicate numbers if the constraint
-- is absent.
--
-- Solution: one PostgreSQL SEQUENCE per (document-type × year).
-- nextval() is transactional, atomic, and never returns the same
-- value twice, even under full concurrency.
--
-- Per-year sequences mean numbers reset to 00001 each January.
-- Sequences are created lazily at runtime by the helper function
-- below, so no migration is needed when a new year starts.
-- ─────────────────────────────────────────────────────────────────

-- Helper: atomically allocate the next number for a given prefix+year.
-- Creates the sequence the first time it is called for that combination.
CREATE OR REPLACE FUNCTION next_doc_number(prefix TEXT, yr INT)
RETURNS TEXT
LANGUAGE plpgsql
AS $$
DECLARE
  seq_name TEXT;
  seq_val  BIGINT;
BEGIN
  -- Sequence name is deterministic and safe (only alpha + underscores)
  seq_name := lower(prefix) || '_seq_' || yr::TEXT;

  -- Create the sequence if it does not exist yet (idempotent)
  IF NOT EXISTS (
    SELECT 1 FROM pg_sequences WHERE sequencename = seq_name
  ) THEN
    EXECUTE format(
      'CREATE SEQUENCE IF NOT EXISTS %I START 1 INCREMENT 1 NO CYCLE',
      seq_name
    );
  END IF;

  EXECUTE format('SELECT nextval(%L)', seq_name) INTO seq_val;

  -- Return formatted document number, e.g. INV-2026-00042
  RETURN prefix || '-' || yr::TEXT || '-' || lpad(seq_val::TEXT, 5, '0');
END;
$$;

-- Seed current-year sequences so they exist from the start
SELECT next_doc_number('INV', EXTRACT(YEAR FROM NOW())::INT);
SELECT next_doc_number('PO',  EXTRACT(YEAR FROM NOW())::INT);

-- Undo the seed values so real documents start at 00001
DO $$
DECLARE
  yr INT := EXTRACT(YEAR FROM NOW())::INT;
BEGIN
  -- Reset by setting the sequence back before its next value
  PERFORM setval('inv_seq_' || yr::TEXT, 1, false);
  PERFORM setval('po_seq_'  || yr::TEXT, 1, false);
END;
$$;
