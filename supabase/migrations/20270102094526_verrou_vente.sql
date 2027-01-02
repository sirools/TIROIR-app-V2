-- ================================================================
-- 20270102094526_verrou_vente.sql — appliquée en production le 02/01/2027
--
-- Un objet ne se promet qu'une fois. Jusqu'ici chaque chemin de vente
-- (offre, enchère, paiement, Vinted, Leboncoin, téléphone) faisait ses
-- propres contrôles, et il en manquait (audit du 02/01/2027). Ici la base
-- tranche pour tous, app mobile comprise :
--
--   1. mettre en vente AILLEURS un objet réservé, aux enchères ou en cours
--      de paiement : refusé (SALE_LOCKED) ;
--   2. accepter une offre, ouvrir une enchère ou une commande sur un objet
--      parti, en vente ailleurs ou déjà promis : refusé (SALE_LOCKED) ;
--   3. objet vendu, donné ou perdu : ses commandes non payées tombent. Un
--      paiement arrivé après est remboursé par le moteur (engine.ts,
--      markPaid : « paiement reçu au statut expire ») ; plus d'enchère
--      possible dessus.
--
-- Chaque contrôle prend d'abord le verrou de la ligne de l'objet : deux
-- gestes simultanés passent l'un après l'autre.
--
-- Leboncoin est une vitrine, pas un autre circuit : l'annonce peut renvoyer
-- vers Tiroir, où l'on continue d'acheter. On refuse seulement d'y mettre un
-- objet déjà réservé ou en cours de paiement.
--
-- Additive : aucune donnée modifiée, rejouable. Retour arrière :
-- supabase/drafts/rollback/verrou_vente.rollback.sql.
-- ================================================================

-- La vente se passe-t-elle sur une autre plateforme, qui encaisse elle-même ?
CREATE OR REPLACE FUNCTION public.sale_is_elsewhere(p_status TEXT, p_platform TEXT)
RETURNS BOOLEAN LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, public AS $$
  SELECT COALESCE(p_status = 'for_sale' AND p_platform IN ('vinted', 'vestiaire_collective', 'selency', 'reverb', 'ebay'), false)
$$;

-- Ce qui promet déjà l'objet : 'offer', 'order', 'auction', ou null.
CREATE OR REPLACE FUNCTION public.sale_engagement(p_object UUID)
RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT CASE
    WHEN EXISTS (SELECT 1 FROM public.market_orders o
                  LEFT JOIN public.auctions a ON a.id = o.auction_id
                  LEFT JOIN public.market_listings l ON l.id = o.listing_id
                  WHERE o.status IN ('en_attente_paiement', 'paye', 'expedie', 'recu', 'litige')
                    AND (o.object_id = p_object OR p_object = ANY (a.object_ids) OR l.object_id = p_object))
      THEN 'order'
    WHEN EXISTS (SELECT 1 FROM public.sale_offers s WHERE s.object_id = p_object AND s.status = 'accepted')
      THEN 'offer'
    WHEN EXISTS (SELECT 1 FROM public.market_listings l WHERE l.object_id = p_object AND l.status IN ('live', 'awaiting_payment'))
      OR EXISTS (SELECT 1 FROM public.auctions a
                  WHERE p_object = ANY (a.object_ids) AND a.cancelled_at IS NULL AND a.handed_over_at IS NULL
                    AND (a.ends_at > now()
                         OR (SELECT max(b.amount) FROM public.auction_bids b WHERE b.auction_id = a.id) >= COALESCE(a.reserve_price, 0)))
      THEN 'auction'
  END
$$;

-- ── L'objet change de statut ou de plateforme ──────────────────────
CREATE OR REPLACE FUNCTION public.objects_sale_guard()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_by TEXT;
BEGIN
  IF public.sale_is_elsewhere(NEW.status, NEW.listing_platform)
     AND NOT public.sale_is_elsewhere(OLD.status, OLD.listing_platform) THEN
    v_by := public.sale_engagement(NEW.id);
  ELSIF NEW.status = 'for_sale' AND NEW.listing_platform = 'leboncoin'
     AND (OLD.status IS DISTINCT FROM NEW.status OR OLD.listing_platform IS DISTINCT FROM NEW.listing_platform) THEN
    v_by := NULLIF(public.sale_engagement(NEW.id), 'auction');
  END IF;
  IF v_by IS NOT NULL THEN
    RAISE EXCEPTION 'SALE_LOCKED %', v_by USING ERRCODE = '23505';
  END IF;

  IF NEW.status IN ('sold', 'given', 'lost') AND OLD.status NOT IN ('sold', 'given', 'lost') THEN
    UPDATE public.market_orders o
       SET status = 'expire', last_actor = 'system', last_note = 'objet vendu ou retiré'
     WHERE o.status = 'en_attente_paiement' AND o.source <> 'market'
       AND (o.object_id = NEW.id
            OR o.auction_id IN (SELECT a.id FROM public.auctions a WHERE NEW.id = ANY (a.object_ids)));
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS objects_sale_guard ON public.objects;
CREATE TRIGGER objects_sale_guard BEFORE UPDATE OF status, listing_platform ON public.objects
  FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status OR OLD.listing_platform IS DISTINCT FROM NEW.listing_platform)
  EXECUTE FUNCTION public.objects_sale_guard();

-- Verrouille les objets et refuse s'il en est un parti ou en vente ailleurs.
CREATE OR REPLACE FUNCTION public.sale_lock_objects(p_objects UUID[])
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE r RECORD;
BEGIN
  FOR r IN SELECT status, listing_platform FROM public.objects WHERE id = ANY (p_objects) ORDER BY id FOR UPDATE LOOP
    IF r.status IN ('sold', 'given', 'lost') THEN RAISE EXCEPTION 'SALE_LOCKED gone' USING ERRCODE = '23505'; END IF;
    IF public.sale_is_elsewhere(r.status, r.listing_platform) THEN RAISE EXCEPTION 'SALE_LOCKED elsewhere' USING ERRCODE = '23505'; END IF;
  END LOOP;
END;
$$;

-- ── Une commande s'ouvre ───────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.market_orders_sale_guard()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_ids UUID[] := ARRAY[NEW.object_id];
BEGIN
  IF NEW.source = 'market' THEN RETURN NEW; END IF;
  IF NEW.auction_id IS NOT NULL THEN
    SELECT object_ids INTO v_ids FROM public.auctions WHERE id = NEW.auction_id;
  END IF;
  PERFORM public.sale_lock_objects(v_ids);
  -- Prix affiché : l'objet ne doit être promis à personne (offre acceptée, enchère).
  IF NEW.source = 'fixed' AND public.sale_engagement(NEW.object_id) IS NOT NULL THEN
    RAISE EXCEPTION 'SALE_LOCKED %', public.sale_engagement(NEW.object_id) USING ERRCODE = '23505';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS market_orders_sale_guard ON public.market_orders;
CREATE TRIGGER market_orders_sale_guard BEFORE INSERT ON public.market_orders
  FOR EACH ROW EXECUTE FUNCTION public.market_orders_sale_guard();

-- ── Une offre est acceptée ─────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.sale_offers_sale_guard()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_by TEXT;
BEGIN
  PERFORM public.sale_lock_objects(ARRAY[NEW.object_id]);
  v_by := public.sale_engagement(NEW.object_id);
  IF v_by IS NOT NULL THEN RAISE EXCEPTION 'SALE_LOCKED %', v_by USING ERRCODE = '23505'; END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS sale_offers_sale_guard ON public.sale_offers;
CREATE TRIGGER sale_offers_sale_guard BEFORE UPDATE OF status ON public.sale_offers
  FOR EACH ROW WHEN (NEW.status = 'accepted' AND OLD.status IS DISTINCT FROM 'accepted')
  EXECUTE FUNCTION public.sale_offers_sale_guard();

-- ── Une enchère s'ouvre, une mise arrive ───────────────────────────
CREATE OR REPLACE FUNCTION public.auctions_sale_guard()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_id UUID; v_by TEXT;
BEGIN
  PERFORM public.sale_lock_objects(NEW.object_ids);
  FOREACH v_id IN ARRAY NEW.object_ids LOOP
    v_by := public.sale_engagement(v_id);
    IF v_by IS NOT NULL THEN RAISE EXCEPTION 'SALE_LOCKED %', v_by USING ERRCODE = '23505'; END IF;
  END LOOP;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS auctions_sale_guard ON public.auctions;
CREATE TRIGGER auctions_sale_guard BEFORE INSERT ON public.auctions
  FOR EACH ROW EXECUTE FUNCTION public.auctions_sale_guard();

CREATE OR REPLACE FUNCTION public.auction_bids_sale_guard()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.auctions a JOIN public.objects o ON o.id = ANY (a.object_ids)
              WHERE a.id = NEW.auction_id
                AND (o.status IN ('sold', 'given', 'lost') OR public.sale_is_elsewhere(o.status, o.listing_platform))) THEN
    RAISE EXCEPTION 'AUCTION_CLOSED';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS auction_bids_sale_guard ON public.auction_bids;
CREATE TRIGGER auction_bids_sale_guard BEFORE INSERT ON public.auction_bids
  FOR EACH ROW EXECUTE FUNCTION public.auction_bids_sale_guard();

-- Personne n'appelle ces fonctions à la main ; le site (clé service) peut lire l'engagement.
REVOKE ALL ON FUNCTION public.sale_engagement(UUID), public.sale_lock_objects(UUID[]), public.sale_is_elsewhere(TEXT, TEXT),
  public.objects_sale_guard(), public.market_orders_sale_guard(), public.sale_offers_sale_guard(),
  public.auctions_sale_guard(), public.auction_bids_sale_guard() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sale_engagement(UUID) TO service_role;
