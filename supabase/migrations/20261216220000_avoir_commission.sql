-- Avoir sur la facture de commission quand une vente déjà versée (donc déjà
-- facturée) est remboursée (PR « avoir-remboursement », 16/12/2026).
-- Tiroir rend sa commission : la facture est annulée par un avoir Stripe
-- (credit note), du même montant, compté en négatif dans l'export de TVA.
--
-- Migration ADDITIVE : quatre colonnes nulles sur market_invoices.
ALTER TABLE public.market_invoices
  ADD COLUMN IF NOT EXISTS credit_note_id     TEXT        NULL UNIQUE,
  ADD COLUMN IF NOT EXISTS credit_note_number TEXT        NULL,
  ADD COLUMN IF NOT EXISTS credit_note_pdf    TEXT        NULL,
  ADD COLUMN IF NOT EXISTS credited_at        TIMESTAMPTZ NULL;
