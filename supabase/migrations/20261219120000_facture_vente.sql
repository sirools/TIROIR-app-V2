-- Facture de vente du vendeur à l'acheteur (PR « facture-vente », 19/12/2026).
--
-- Jusqu'ici, une vente payée en ligne ne produisait que les factures de
-- commission de Tiroir (market_invoices, émises par Stripe). Le vendeur
-- professionnel doit aussi facturer l'acheteur : c'est lui qui vend l'objet.
--
--   · market_seller_billing : la fiche de facturation du vendeur (raison
--     sociale, adresse, SIREN/SIRET, n° de TVA, régime de TVA, préfixe de la
--     série). Sans fiche, pas de facture : un particulier n'en émet pas.
--   · market_sale_invoices : factures et avoirs émis, figés (le contenu est
--     un instantané : une facture émise ne change plus).
--   · market_sale_invoice_counters : numérotation continue, par vendeur,
--     par série et par année (CGI art. 242 nonies A : numéro unique, suite
--     chronologique et continue). Factures et avoirs partagent la série.
--   · market_issue_sale_invoice() : émission atomique et idempotente (une
--     facture et au plus un avoir par commande ; un numéro n'est jamais
--     consommé sans facture).
--
-- Migration ADDITIVE : trois tables neuves, une fonction. Aucune donnée
-- existante touchée. Tables sans politique RLS (comme market_*) : seule la
-- clé service du site les lit et les écrit.

CREATE TABLE IF NOT EXISTS public.market_seller_billing (
  user_id       UUID        PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  legal_name    TEXT        NOT NULL CHECK (char_length(legal_name) BETWEEN 1 AND 120),
  address_line1 TEXT        NOT NULL CHECK (char_length(address_line1) BETWEEN 1 AND 120),
  address_line2 TEXT        NULL     CHECK (address_line2 IS NULL OR char_length(address_line2) <= 120),
  postal_code   TEXT        NOT NULL CHECK (char_length(postal_code) BETWEEN 1 AND 20),
  city          TEXT        NOT NULL CHECK (char_length(city) BETWEEN 1 AND 80),
  country       TEXT        NOT NULL DEFAULT 'FR' CHECK (country ~ '^[A-Z]{2}$'),
  siret         TEXT        NOT NULL CHECK (siret ~ '^([0-9]{9}|[0-9]{14})$'),
  vat_number    TEXT        NULL     CHECK (vat_number IS NULL OR vat_number ~ '^[A-Z]{2}[A-Z0-9]{2,13}$'),
  -- franchise : TVA non applicable (art. 293 B du CGI) ;
  -- tva       : prix TTC, TVA à 20 % détaillée ;
  -- marge     : régime de la marge, biens d'occasion (art. 297 A du CGI).
  vat_regime    TEXT        NOT NULL CHECK (vat_regime IN ('franchise', 'tva', 'marge')),
  prefix        TEXT        NOT NULL DEFAULT 'TIROIR' CHECK (prefix ~ '^[A-Z0-9]{1,12}$'),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT market_seller_billing_vat CHECK (vat_regime <> 'tva' OR vat_number IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS public.market_sale_invoices (
  id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id   UUID        NOT NULL REFERENCES public.market_orders(id) ON DELETE RESTRICT,
  kind       TEXT        NOT NULL CHECK (kind IN ('facture', 'avoir')),
  seller_id  UUID        NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  buyer_id   UUID        NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  number     TEXT        NOT NULL,
  prefix     TEXT        NOT NULL,
  year       INTEGER     NOT NULL,
  seq        INTEGER     NOT NULL CHECK (seq >= 1),
  total_cents INTEGER    NOT NULL,
  content    JSONB       NOT NULL,
  credits    UUID        NULL REFERENCES public.market_sale_invoices(id) ON DELETE RESTRICT,
  issued_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT market_sale_invoices_one_per_kind UNIQUE (order_id, kind),
  CONSTRAINT market_sale_invoices_number UNIQUE (seller_id, number),
  CONSTRAINT market_sale_invoices_credit CHECK ((kind = 'avoir') = (credits IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS market_sale_invoices_seller_idx ON public.market_sale_invoices (seller_id, issued_at DESC);
CREATE INDEX IF NOT EXISTS market_sale_invoices_buyer_idx  ON public.market_sale_invoices (buyer_id, issued_at DESC);

CREATE TABLE IF NOT EXISTS public.market_sale_invoice_counters (
  seller_id UUID    NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  prefix    TEXT    NOT NULL,
  year      INTEGER NOT NULL,
  last      INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (seller_id, prefix, year)
);

ALTER TABLE public.market_seller_billing        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_sale_invoices         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_sale_invoice_counters ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.market_seller_billing, public.market_sale_invoices, public.market_sale_invoice_counters FROM anon, authenticated;

-- Émet la facture (ou l'avoir) d'une commande, une seule fois. La ligne de
-- la commande est verrouillée d'abord : deux appels simultanés (webhook
-- rejoué) attendent l'un l'autre, et le second retrouve la facture du
-- premier sans consommer de numéro.
CREATE OR REPLACE FUNCTION public.market_issue_sale_invoice(
  p_order_id UUID, p_kind TEXT, p_prefix TEXT, p_year INTEGER,
  p_total_cents INTEGER, p_content JSONB, p_credits UUID DEFAULT NULL
) RETURNS TABLE (id UUID, number TEXT, created BOOLEAN)
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_seller UUID;
  v_buyer  UUID;
  v_seq    INTEGER;
  v_number TEXT;
  v_id     UUID;
BEGIN
  SELECT o.seller_id, o.buyer_id INTO v_seller, v_buyer
    FROM public.market_orders o WHERE o.id = p_order_id FOR UPDATE;
  IF v_seller IS NULL THEN RAISE EXCEPTION 'ORDER_NOT_FOUND'; END IF;

  SELECT i.id, i.number INTO v_id, v_number
    FROM public.market_sale_invoices i WHERE i.order_id = p_order_id AND i.kind = p_kind;
  IF v_id IS NOT NULL THEN
    RETURN QUERY SELECT v_id, v_number, false;
    RETURN;
  END IF;

  INSERT INTO public.market_sale_invoice_counters AS c (seller_id, prefix, year, last)
    VALUES (v_seller, p_prefix, p_year, 1)
    ON CONFLICT (seller_id, prefix, year) DO UPDATE SET last = c.last + 1
    RETURNING c.last INTO v_seq;
  v_number := p_prefix || '-' || p_year::TEXT || '-' || lpad(v_seq::TEXT, 4, '0');

  INSERT INTO public.market_sale_invoices (order_id, kind, seller_id, buyer_id, number, prefix, year, seq, total_cents, content, credits)
    VALUES (p_order_id, p_kind, v_seller, v_buyer, v_number, p_prefix, p_year, v_seq, p_total_cents,
            p_content || jsonb_build_object('number', v_number), p_credits)
    RETURNING market_sale_invoices.id INTO v_id;
  RETURN QUERY SELECT v_id, v_number, true;
END;
$$;
REVOKE ALL ON FUNCTION public.market_issue_sale_invoice(UUID, TEXT, TEXT, INTEGER, INTEGER, JSONB, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.market_issue_sale_invoice(UUID, TEXT, TEXT, INTEGER, INTEGER, JSONB, UUID) TO service_role;
