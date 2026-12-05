-- ================================================================
-- market.rollback.sql — retour arrière de market.sql (Tiroir Market).
-- Supprime SEULEMENT ce que market.sql a créé. Aucune table existante
-- n'est touchée (market.sql n'en modifie aucune).
--
-- ATTENTION : efface les annonces, enchères et commandes du Market.
-- À ne jouer qu'après avoir vérifié qu'aucune commande n'est payée et
-- non soldée (fonds encore conservés chez Stripe) :
--   SELECT status, count(*) FROM public.market_orders GROUP BY 1;
-- Les objets restés « en vente » par le Market reviennent « possédés ».
-- ================================================================
BEGIN;

UPDATE public.objects SET status = 'owned', listing_platform = NULL, listed_at = NULL
 WHERE listing_platform = 'tiroir_market' AND status = 'for_sale';

DROP FUNCTION IF EXISTS public.market_expire_order(UUID, INTEGER);
DROP FUNCTION IF EXISTS public.market_close_due(INTEGER, UUID);
DROP FUNCTION IF EXISTS public.market_open_order_for_next(public.market_listings, INTEGER, TEXT);
DROP FUNCTION IF EXISTS public.market_place_bid(UUID, UUID, INTEGER, INTEGER, INTEGER);

DROP TABLE IF EXISTS public.market_notifications;
DROP TABLE IF EXISTS public.market_stripe_events;
DROP TABLE IF EXISTS public.market_invoices;
DROP TABLE IF EXISTS public.market_order_events;
DROP TABLE IF EXISTS public.market_disputes;
DROP TABLE IF EXISTS public.market_shipments;
DROP TABLE IF EXISTS public.market_orders;
DROP TABLE IF EXISTS public.market_bids;
DROP TABLE IF EXISTS public.market_invites;
DROP TABLE IF EXISTS public.market_listings;
DROP TABLE IF EXISTS public.market_customers;
DROP TABLE IF EXISTS public.market_sellers;
DROP TABLE IF EXISTS public.market_access;

DROP FUNCTION IF EXISTS public.market_orders_journal();
DROP FUNCTION IF EXISTS public.market_orders_guard();
DROP FUNCTION IF EXISTS public.market_transition_allowed(TEXT, TEXT);

-- Le bucket « market » n'est pas supprimé ici (il peut contenir des
-- pièces de litige à conserver) : à vider puis supprimer à la main.
COMMIT;
