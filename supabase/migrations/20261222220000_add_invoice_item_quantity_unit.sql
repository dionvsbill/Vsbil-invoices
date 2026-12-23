-- Preserve quantity units separately from numeric quantity so invoice totals
-- remain numeric while the displayed quantity can read "7 Lengths", "3 doubles", etc.
ALTER TABLE public.invoice_items
  ADD COLUMN IF NOT EXISTS qty_unit text NOT NULL DEFAULT '';
