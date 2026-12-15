-- ================================================================
-- 20261215120000_channel_selling.sql  (version provisoire : renommer le
-- fichier avec la version que la base lui donnera, cf. README.md)
--
-- Vendre ailleurs : diffusion d'un objet sur des plateformes externes
-- (eBay d'abord, Nextdoor en partage). Derrière MULTI_CHANNEL_SELLING.
-- Migration ADDITIVE : deux tables nouvelles, rien de l'existant modifié.
--
-- Droits : RLS activée SANS politique — ni anon ni authenticated n'y
-- touchent. Tout passe par les routes du site (session vérifiée, puis clé
-- service, bornée au compte) : web/lib/channels/server.ts. Les jetons eBay
-- sont chiffrés par le site (AES-256-GCM, web/lib/channels/tokenCrypto.ts)
-- avant d'arriver ici ; la ligne est effacée à la déconnexion.
-- ================================================================

CREATE TABLE IF NOT EXISTS public.channel_accounts (
  id                      UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                 UUID        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  channel                 TEXT        NOT NULL CHECK (channel IN ('ebay')),
  -- mock : faux eBay (mode test) ; sandbox ; production.
  environment             TEXT        NOT NULL CHECK (environment IN ('mock', 'sandbox', 'production')),
  access_token            TEXT        NOT NULL,  -- chiffré (v1.…)
  refresh_token           TEXT        NOT NULL,  -- chiffré (v1.…)
  expires_at              TIMESTAMPTZ NOT NULL,
  refresh_expires_at      TIMESTAMPTZ NULL,
  marketplace_id          TEXT        NOT NULL DEFAULT 'EBAY_FR',
  fulfillment_policy_id   TEXT        NULL,
  payment_policy_id       TEXT        NULL,
  return_policy_id        TEXT        NULL,
  merchant_location_key   TEXT        NULL,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, channel)
);

-- Une ligne par objet et par plateforme : la dernière diffusion.
CREATE TABLE IF NOT EXISTS public.channel_listings (
  id                      UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  object_id               UUID        NOT NULL REFERENCES public.objects(id) ON DELETE CASCADE,
  user_id                 UUID        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  channel                 TEXT        NOT NULL CHECK (channel IN ('ebay', 'nextdoor')),
  environment             TEXT        NOT NULL DEFAULT 'production' CHECK (environment IN ('mock', 'sandbox', 'production')),
  format                  TEXT        NOT NULL CHECK (format IN ('AUCTION', 'FIXED_PRICE', 'SHARE')),
  sku                     TEXT        NULL,
  offer_id                TEXT        NULL,
  external_listing_id     TEXT        NULL,
  url                     TEXT        NULL,
  start_price             NUMERIC(12,2) NULL CHECK (start_price IS NULL OR start_price > 0),
  reserve_price           NUMERIC(12,2) NULL CHECK (reserve_price IS NULL OR reserve_price > 0),
  buy_now_price           NUMERIC(12,2) NULL CHECK (buy_now_price IS NULL OR buy_now_price > 0),
  currency                TEXT        NOT NULL DEFAULT 'EUR',
  duration                TEXT        NULL,   -- DAYS_3 … DAYS_10, GTC
  status                  TEXT        NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'error', 'ended')),
  last_error              TEXT        NULL,
  published_at            TIMESTAMPTZ NULL,
  ended_at                TIMESTAMPTZ NULL,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (object_id, channel)
);
CREATE INDEX IF NOT EXISTS channel_listings_user_idx ON public.channel_listings (user_id);

ALTER TABLE public.channel_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.channel_listings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.channel_accounts FROM anon, authenticated;
REVOKE ALL ON public.channel_listings FROM anon, authenticated;
