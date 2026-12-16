-- Paiement en ligne des ventes de Tiroir (PR « paiement-vente », 16/12/2026).
--
-- Les commandes du Market (market_orders) ne venaient que d'une annonce du
-- Market (market_listings). Elles peuvent désormais venir :
--   · d'une offre acceptée          (source 'offer',   sale_offer_id) ;
--   · d'une enchère gagnée          (source 'auction', auction_id) ;
--   · d'un achat au prix affiché    (source 'fixed',   object_id).
-- Le moteur (web/lib/market/engine.ts) est le même : paiement, versement
-- retenu, remboursement, journal des statuts.
--
-- Migration ADDITIVE : une colonne rendue facultative (listing_id, que
-- seules les commandes 'market' exigent désormais), des colonnes nulles,
-- une table, un index. Aucune donnée réécrite (market_orders est vide en prod).

ALTER TABLE public.market_orders ALTER COLUMN listing_id DROP NOT NULL;

ALTER TABLE public.market_orders
  ADD COLUMN IF NOT EXISTS source        TEXT NOT NULL DEFAULT 'market',
  ADD COLUMN IF NOT EXISTS object_id     UUID NULL REFERENCES public.objects(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS sale_offer_id UUID NULL REFERENCES public.sale_offers(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS auction_id    UUID NULL REFERENCES public.auctions(id) ON DELETE SET NULL,
  -- Titre gardé sur la commande : l'objet peut être renommé ou supprimé.
  ADD COLUMN IF NOT EXISTS title         TEXT NULL,
  -- Session Checkout en cours (une seule à la fois, rouverte si expirée).
  ADD COLUMN IF NOT EXISTS checkout_url        TEXT NULL,
  ADD COLUMN IF NOT EXISTS checkout_expires_at TIMESTAMPTZ NULL;

ALTER TABLE public.market_orders DROP CONSTRAINT IF EXISTS market_orders_source_check;
ALTER TABLE public.market_orders ADD CONSTRAINT market_orders_source_check
  CHECK (source IN ('market', 'offer', 'auction', 'fixed'));
ALTER TABLE public.market_orders DROP CONSTRAINT IF EXISTS market_orders_market_listing;
ALTER TABLE public.market_orders ADD CONSTRAINT market_orders_market_listing
  CHECK (source <> 'market' OR listing_id IS NOT NULL);
ALTER TABLE public.market_orders DROP CONSTRAINT IF EXISTS market_orders_title_len;
ALTER TABLE public.market_orders ADD CONSTRAINT market_orders_title_len
  CHECK (title IS NULL OR char_length(title) <= 120);

-- Une seule commande vivante par vente : deux acheteurs ne paient jamais le même objet.
CREATE UNIQUE INDEX IF NOT EXISTS market_orders_one_live_sale
  ON public.market_orders ((COALESCE(auction_id, object_id)))
  WHERE source <> 'market'
    AND status IN ('en_attente_paiement', 'paye', 'expedie', 'recu', 'litige');

CREATE INDEX IF NOT EXISTS market_orders_buyer_idx  ON public.market_orders (buyer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS market_orders_seller_idx ON public.market_orders (seller_id, created_at DESC);
CREATE INDEX IF NOT EXISTS market_orders_offer_idx  ON public.market_orders (sale_offer_id) WHERE sale_offer_id IS NOT NULL;

-- Envoi par la poste : le prix du port, fixé par le vendeur, objet par objet.
-- Absent ou nul = remise en main propre seulement. Pour une enchère à
-- plusieurs objets, c'est le premier objet du lot qui compte.
CREATE TABLE IF NOT EXISTS public.market_sale_settings (
  object_id      UUID        PRIMARY KEY REFERENCES public.objects(id) ON DELETE CASCADE,
  seller_id      UUID        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  shipping_cents INTEGER     NULL CHECK (shipping_cents IS NULL OR shipping_cents BETWEEN 0 AND 100000),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.market_sale_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.market_sale_settings FROM anon, authenticated;

-- Le cron des enchères (toutes les 5 min) fait aussi les échéances des
-- paiements et la file d'e-mails du Market : il s'appelle dès qu'il y a
-- quelque chose à faire (/api/cron/encheres).
SELECT cron.unschedule('encheres-cloture')
 WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'encheres-cloture');
SELECT cron.schedule(
  'encheres-cloture',
  '*/5 * * * *',
  $cron$
  SELECT net.http_post(
    url     := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'encheres_cron_url'),
    headers := jsonb_build_object(
                 'Content-Type', 'application/json',
                 'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'encheres_cron')
               ),
    body    := '{}'::jsonb,
    timeout_milliseconds := 60000
  )
  WHERE EXISTS (
    SELECT 1 FROM public.auctions
     WHERE closed_at IS NULL AND cancelled_at IS NULL AND ends_at <= now()
  ) OR EXISTS (
    SELECT 1 FROM public.market_orders
     WHERE (status = 'en_attente_paiement' AND pay_by <= now())
        OR (status = 'paye' AND ship_by <= now())
        OR (status = 'expedie' AND release_at <= now())
  ) OR EXISTS (
    SELECT 1 FROM public.market_notifications WHERE sent_at IS NULL AND attempts < 5
  );
  $cron$
);
