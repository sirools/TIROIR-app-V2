-- Retour arrière de verrou_vente.sql : déclencheurs et fonctions seulement,
-- aucune donnée. Les contrôles du site (web/lib/saleLock.ts) restent.
DROP TRIGGER IF EXISTS objects_sale_guard ON public.objects;
DROP TRIGGER IF EXISTS market_orders_sale_guard ON public.market_orders;
DROP TRIGGER IF EXISTS sale_offers_sale_guard ON public.sale_offers;
DROP TRIGGER IF EXISTS auctions_sale_guard ON public.auctions;
DROP TRIGGER IF EXISTS auction_bids_sale_guard ON public.auction_bids;
DROP FUNCTION IF EXISTS public.objects_sale_guard(), public.market_orders_sale_guard(), public.sale_offers_sale_guard(),
  public.auctions_sale_guard(), public.auction_bids_sale_guard(), public.sale_lock_objects(UUID[]),
  public.sale_engagement(UUID), public.sale_is_elsewhere(TEXT, TEXT);
