-- Vente entre professionnels (décision du 20/12/2026) : dans une vente
-- Tiroir, le vendeur et l'acheteur sont des entreprises. Le vendeur l'est
-- par sa fiche de facturation (market_seller_billing) ; l'acheteur par sa
-- fiche « acheteur professionnel », ici, reprise sur la facture.
--
-- Seul le serveur lit et écrit (clé de service) : RLS activée, aucun accès
-- pour anon ni authenticated, comme market_seller_billing.
CREATE TABLE IF NOT EXISTS public.market_pro_buyers (
  user_id     UUID        PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  legal_name  TEXT        NOT NULL CHECK (char_length(legal_name) BETWEEN 1 AND 120),
  country     TEXT        NOT NULL DEFAULT 'FR' CHECK (country ~ '^[A-Z]{2}$'),
  -- France : SIREN (9 chiffres) ou SIRET (14) ; ailleurs, le numéro d'immatriculation de l'entreprise.
  company_id  TEXT        NOT NULL CHECK (company_id ~ '^[A-Z0-9]{4,30}$'),
  CONSTRAINT market_pro_buyers_fr CHECK (country <> 'FR' OR company_id ~ '^([0-9]{9}|[0-9]{14})$'),
  vat_number  TEXT        NULL     CHECK (vat_number IS NULL OR vat_number ~ '^[A-Z]{2}[A-Z0-9]{2,13}$'),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.market_pro_buyers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.market_pro_buyers FROM anon, authenticated;
