-- Déclaration fiscale des vendeurs (DAC7, CGI art. 1649 ter A), PR « dac7 »,
-- 16/12/2026. Migration ADDITIVE : deux tables neuves, rien de réécrit.
--
-- market_tax_profiles : informations fiscales d'un vendeur (nom, date de
-- naissance, adresse, numéro fiscal, IBAN), CHIFFRÉES par le site
-- (AES-256-GCM, web/lib/market/dac7Server.ts) avant d'être écrites, et les
-- étapes de la demande : demandée, relancée (deux fois), versements
-- retenus, complète. Conservées 10 ans après l'année déclarée (LPF L102 AG) :
-- pas de suppression en cascade.
CREATE TABLE IF NOT EXISTS public.market_tax_profiles (
  user_id          UUID        PRIMARY KEY REFERENCES auth.users(id) ON DELETE RESTRICT,
  sealed           TEXT        NULL,
  kind             TEXT        NULL CHECK (kind IN ('individual', 'entity')),
  requested_at     TIMESTAMPTZ NULL,
  reminders        SMALLINT    NOT NULL DEFAULT 0 CHECK (reminders >= 0),
  last_reminder_at TIMESTAMPTZ NULL,
  held_at          TIMESTAMPTZ NULL,
  completed_at     TIMESTAMPTZ NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT market_tax_profiles_complete CHECK (completed_at IS NULL OR (sealed IS NOT NULL AND kind IS NOT NULL))
);

-- market_tax_years : une ligne par année et mode Stripe, pour ne faire
-- qu'une fois les envois de janvier (récapitulatifs aux vendeurs, alerte au
-- fondateur) et noter le dépôt de la déclaration.
CREATE TABLE IF NOT EXISTS public.market_tax_years (
  year           INTEGER     NOT NULL CHECK (year BETWEEN 2026 AND 2100),
  stripe_mode    TEXT        NOT NULL CHECK (stripe_mode IN ('test', 'live')),
  recaps_at      TIMESTAMPTZ NULL,
  declared_at    TIMESTAMPTZ NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (year, stripe_mode)
);

-- Rien par la clé publique : seul le serveur (clé service) lit et écrit.
ALTER TABLE public.market_tax_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_tax_years    ENABLE ROW LEVEL SECURITY;
