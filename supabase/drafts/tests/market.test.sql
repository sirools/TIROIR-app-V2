-- Tests de market.sql (après stub.sql et stub_market.sql). Dernière ligne : nombre d'échecs (0 attendu).
-- A = vendeur, B et C = enchérisseurs avec carte, D = membre sans carte.
CREATE TEMP TABLE r (n serial, name text, ok bool);

-- Attendre une erreur précise d'une instruction.
CREATE OR REPLACE FUNCTION pg_temp.raises(p_sql text, p_msg text) RETURNS boolean LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  RETURN false;
EXCEPTION WHEN OTHERS THEN
  RETURN SQLERRM LIKE p_msg || '%';
END $$;

\set A '''aaaaaaaa-0000-0000-0000-000000000000'''
\set B '''bbbbbbbb-0000-0000-0000-000000000000'''
\set C '''cccccccc-0000-0000-0000-000000000000'''
\set D '''dddddddd-0000-0000-0000-000000000000'''

INSERT INTO public.market_customers (user_id, stripe_mode, stripe_customer_id, payment_method_id, payment_method_ready_at) VALUES
  (:B, 'test', 'cus_B', 'pm_B', now()),
  (:C, 'test', 'cus_C', 'pm_C', now()),
  (:D, 'test', 'cus_D', NULL, NULL),
  (:B, 'live', 'cus_Blive', NULL, NULL);

INSERT INTO public.objects (id, user_id, title) VALUES
  ('00000000-0000-0000-0000-00000000000a', :A, 'Lampe'),
  ('00000000-0000-0000-0000-00000000000b', :A, 'Radio'),
  ('00000000-0000-0000-0000-00000000000c', :A, 'Vase'),
  ('00000000-0000-0000-0000-00000000000d', :A, 'Chaise'),
  ('00000000-0000-0000-0000-00000000000e', :A, 'Table');

-- Annonce ouverte, 3 jours, départ 10 €, réserve 30 €.
INSERT INTO public.market_listings (id, seller_id, object_id, stripe_mode, mode, invite_token, title, start_cents, reserve_cents, shipping_cents, fee_snapshot, ends_at, original_ends_at)
VALUES ('10000000-0000-0000-0000-000000000001', :A, '00000000-0000-0000-0000-00000000000a', 'test', 'open', 'tokenopen0000000001', 'Lampe', 1000, 3000, 600, '{}', now() + interval '3 days', now() + interval '3 days');

-- ── Droits ──────────────────────────────────────────────────────────
INSERT INTO r(name, ok) SELECT 'anon : aucun droit sur market_orders', NOT has_table_privilege('anon', 'public.market_orders', 'SELECT,INSERT,UPDATE,DELETE');
INSERT INTO r(name, ok) SELECT 'authenticated : aucun droit sur market_bids', NOT has_table_privilege('authenticated', 'public.market_bids', 'SELECT,INSERT,UPDATE,DELETE');
INSERT INTO r(name, ok) SELECT 'authenticated : ne peut pas enchérir directement', NOT has_function_privilege('authenticated', 'public.market_place_bid(uuid, uuid, integer, integer, integer)', 'EXECUTE');
INSERT INTO r(name, ok) SELECT 'service_role : peut enchérir', has_function_privilege('service_role', 'public.market_place_bid(uuid, uuid, integer, integer, integer)', 'EXECUTE');
INSERT INTO r(name, ok) SELECT 'RLS active sur toutes les tables market_', (SELECT bool_and(relrowsecurity) FROM pg_class WHERE relname LIKE 'market\_%' AND relkind = 'r');

-- ── Règles d'enchère ────────────────────────────────────────────────
INSERT INTO r(name, ok) SELECT 'le vendeur ne peut pas enchérir', pg_temp.raises($$SELECT public.market_place_bid('10000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000000', 2000)$$, 'OWN_LISTING');
INSERT INTO r(name, ok) SELECT 'sans moyen de paiement : refusé', pg_temp.raises($$SELECT public.market_place_bid('10000000-0000-0000-0000-000000000001', 'dddddddd-0000-0000-0000-000000000000', 2000)$$, 'NO_PAYMENT_METHOD');
INSERT INTO r(name, ok) SELECT 'sous le prix de départ : refusé', pg_temp.raises($$SELECT public.market_place_bid('10000000-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000000', 999)$$, 'BID_TOO_LOW');
INSERT INTO r(name, ok) SELECT 'annonce inconnue', pg_temp.raises($$SELECT public.market_place_bid('10000000-0000-0000-0000-0000000000ff', 'bbbbbbbb-0000-0000-0000-000000000000', 2000)$$, 'LISTING_NOT_FOUND');
INSERT INTO r(name, ok) SELECT 'première enchère au prix de départ acceptée, pas de prolongation',
  (SELECT (j->>'amount_cents')::int = 1000 AND NOT (j->>'extended')::bool AND j->>'outbid_user' IS NULL
     FROM (SELECT public.market_place_bid('10000000-0000-0000-0000-000000000001', :B, 1000) j) s);
INSERT INTO r(name, ok) SELECT 'le meilleur enchérisseur ne surenchérit pas sur lui-même', pg_temp.raises($$SELECT public.market_place_bid('10000000-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000000', 5000)$$, 'ALREADY_LEADING');
INSERT INTO r(name, ok) SELECT 'pas minimal (1 €) exigé', pg_temp.raises($$SELECT public.market_place_bid('10000000-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-000000000000', 1050)$$, 'BID_TOO_LOW');
INSERT INTO r(name, ok) SELECT 'pas configurable (5 €)', pg_temp.raises($$SELECT public.market_place_bid('10000000-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-000000000000', 1400, 500)$$, 'BID_TOO_LOW');
INSERT INTO r(name, ok) SELECT 'surenchère : renvoie l’enchérisseur dépassé',
  (SELECT j->>'outbid_user' = 'bbbbbbbb-0000-0000-0000-000000000000'
     FROM (SELECT public.market_place_bid('10000000-0000-0000-0000-000000000001', :C, 1100) j) s);
INSERT INTO r(name, ok) SELECT 'mode test : un client réel ne compte pas',
  (SELECT payment_method_ready_at IS NULL FROM public.market_customers WHERE user_id = :B AND stripe_mode = 'live');

-- Mode invitation.
INSERT INTO public.market_listings (id, seller_id, object_id, stripe_mode, mode, invite_token, title, start_cents, fee_snapshot, ends_at, original_ends_at)
VALUES ('10000000-0000-0000-0000-000000000002', :A, '00000000-0000-0000-0000-00000000000b', 'test', 'invite', 'tokeninvite00000002', 'Radio', 500, '{}', now() + interval '1 day', now() + interval '1 day');
INSERT INTO r(name, ok) SELECT 'invitation : un non-invité est refusé', pg_temp.raises($$SELECT public.market_place_bid('10000000-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-000000000000', 500)$$, 'NOT_INVITED');
INSERT INTO public.market_invites (listing_id, user_id, via) VALUES ('10000000-0000-0000-0000-000000000002', :B, 'link');
INSERT INTO r(name, ok) SELECT 'invitation : un invité enchérit', (SELECT public.market_place_bid('10000000-0000-0000-0000-000000000002', :B, 500) ? 'bid_id');

-- ── Anti-sniping ────────────────────────────────────────────────────
INSERT INTO public.market_listings (id, seller_id, object_id, stripe_mode, mode, invite_token, title, start_cents, fee_snapshot, starts_at, ends_at, original_ends_at)
VALUES ('10000000-0000-0000-0000-000000000003', :A, '00000000-0000-0000-0000-00000000000c', 'test', 'open', 'tokensnipe000000003', 'Vase', 500, '{}', now() - interval '1 day', now() + interval '60 seconds', now() + interval '60 seconds');
CREATE TEMP TABLE before_end AS SELECT ends_at FROM public.market_listings WHERE id = '10000000-0000-0000-0000-000000000003';
INSERT INTO r(name, ok) SELECT 'enchère dans les 2 dernières minutes : prolongée',
  (SELECT (j->>'extended')::bool FROM (SELECT public.market_place_bid('10000000-0000-0000-0000-000000000003', :B, 500) j) s);
INSERT INTO r(name, ok) SELECT 'prolongation de 2 minutes exactement',
  (SELECT l.ends_at - b.ends_at = interval '120 seconds' FROM public.market_listings l, before_end b WHERE l.id = '10000000-0000-0000-0000-000000000003');
INSERT INTO r(name, ok) SELECT 'prolongation cumulative (fin à 3 min : plus de prolongation)',
  (SELECT NOT (j->>'extended')::bool FROM (SELECT public.market_place_bid('10000000-0000-0000-0000-000000000003', :C, 600) j) s);
UPDATE public.market_listings SET ends_at = now() + interval '30 seconds' WHERE id = '10000000-0000-0000-0000-000000000003';
INSERT INTO r(name, ok) SELECT 'nouvelle enchère à 30 s de la fin : reprolongée',
  (SELECT (j->>'extended')::bool AND (j->>'ends_at')::timestamptz > now() + interval '140 seconds'
     FROM (SELECT public.market_place_bid('10000000-0000-0000-0000-000000000003', :B, 700) j) s);
INSERT INTO r(name, ok) SELECT 'la fin d’origine est gardée', (SELECT original_ends_at < ends_at FROM public.market_listings WHERE id = '10000000-0000-0000-0000-000000000003');

-- Une enchère après la fin est refusée, même avant la clôture.
UPDATE public.market_listings SET ends_at = now() - interval '1 second' WHERE id = '10000000-0000-0000-0000-000000000003';
INSERT INTO r(name, ok) SELECT 'après la fin : refusé (horloge de la base)', pg_temp.raises($$SELECT public.market_place_bid('10000000-0000-0000-0000-000000000003', 'cccccccc-0000-0000-0000-000000000000', 5000)$$, 'LISTING_CLOSED');

-- ── Clôture ─────────────────────────────────────────────────────────
-- Annonce 1 : meilleure offre 11 € < réserve 30 € → sans gagnant.
UPDATE public.market_listings SET starts_at = now() - interval '2 days', ends_at = now() - interval '1 second' WHERE id = '10000000-0000-0000-0000-000000000001';
-- Annonce 4 : sans aucune enchère.
INSERT INTO public.market_listings (id, seller_id, object_id, stripe_mode, mode, invite_token, title, start_cents, fee_snapshot, starts_at, ends_at, original_ends_at)
VALUES ('10000000-0000-0000-0000-000000000004', :A, '00000000-0000-0000-0000-00000000000d', 'test', 'open', 'tokennobid000000004', 'Chaise', 500, '{}', now() - interval '2 days', now() - interval '1 minute', now() - interval '1 minute');

CREATE TEMP TABLE closed AS SELECT * FROM public.market_close_due(48);
INSERT INTO r(name, ok) SELECT 'réserve non atteinte : close sans gagnant',
  (SELECT outcome = 'unsold' AND order_id IS NULL FROM closed WHERE listing_id = '10000000-0000-0000-0000-000000000001')
  AND (SELECT status = 'ended_unsold' FROM public.market_listings WHERE id = '10000000-0000-0000-0000-000000000001');
INSERT INTO r(name, ok) SELECT 'sans enchère : close sans gagnant',
  (SELECT outcome = 'unsold' FROM closed WHERE listing_id = '10000000-0000-0000-0000-000000000004');
INSERT INTO r(name, ok) SELECT 'sans réserve : le meilleur gagne (7 €, B)',
  (SELECT o.buyer_id = :B AND o.price_cents = 700 AND o.rank = 1 AND o.status = 'en_attente_paiement'
          AND o.pay_by BETWEEN now() + interval '47 hours' AND now() + interval '49 hours'
     FROM closed c JOIN public.market_orders o ON o.id = c.order_id WHERE c.listing_id = '10000000-0000-0000-0000-000000000003');
INSERT INTO r(name, ok) SELECT 'annonce gagnée : en attente de paiement',
  (SELECT status = 'awaiting_payment' FROM public.market_listings WHERE id = '10000000-0000-0000-0000-000000000003');
INSERT INTO r(name, ok) SELECT 'clôture idempotente : rien de plus au second passage',
  (SELECT count(*) = 0 FROM public.market_close_due(48));
INSERT INTO r(name, ok) SELECT 'une annonce ouverte n’est pas close',
  (SELECT status = 'live' FROM public.market_listings WHERE id = '10000000-0000-0000-0000-000000000002');

-- Réserve atteinte exactement.
INSERT INTO public.market_listings (id, seller_id, object_id, stripe_mode, mode, invite_token, title, start_cents, reserve_cents, fee_snapshot, starts_at, ends_at, original_ends_at)
VALUES ('10000000-0000-0000-0000-000000000005', :A, '00000000-0000-0000-0000-00000000000e', 'test', 'open', 'tokenreserve0000005', 'Table', 1000, 2000, '{}', now() - interval '2 days', now() + interval '1 day', now() + interval '1 day');
SELECT public.market_place_bid('10000000-0000-0000-0000-000000000005', :B, 1500) \g /dev/null
SELECT public.market_place_bid('10000000-0000-0000-0000-000000000005', :C, 2000) \g /dev/null
UPDATE public.market_listings SET ends_at = now() - interval '1 second' WHERE id = '10000000-0000-0000-0000-000000000005';
INSERT INTO r(name, ok) SELECT 'réserve atteinte : le meilleur (C, 20 €) gagne',
  (SELECT o.buyer_id = :C AND o.price_cents = 2000 FROM public.market_close_due(48, '10000000-0000-0000-0000-000000000005') c JOIN public.market_orders o ON o.id = c.order_id);

-- ── Paiement non reçu : proposé au second ───────────────────────────
-- Annonce 3 : B 7 €, C 6 € ; B ne paie pas.
UPDATE public.market_orders SET pay_by = now() - interval '1 second' WHERE listing_id = '10000000-0000-0000-0000-000000000003';
INSERT INTO r(name, ok) SELECT 'avant l’échéance : rien n’expire',
  (SELECT NOT (public.market_expire_order(id) ->> 'expired')::bool FROM public.market_orders WHERE listing_id = '10000000-0000-0000-0000-000000000005');
CREATE TEMP TABLE exp AS SELECT public.market_expire_order(id) j FROM public.market_orders WHERE listing_id = '10000000-0000-0000-0000-000000000003';
INSERT INTO r(name, ok) SELECT 'échéance passée : la commande expire et le second (C, 6 €) est sollicité',
  (SELECT (j->>'expired')::bool AND o.buyer_id = :C AND o.price_cents = 600 AND o.rank = 2
     FROM exp JOIN public.market_orders o ON o.id = (exp.j->>'next_order')::uuid);
UPDATE public.market_orders SET pay_by = now() - interval '1 second' WHERE listing_id = '10000000-0000-0000-0000-000000000003' AND status = 'en_attente_paiement';
INSERT INTO r(name, ok) SELECT 'le second ne paie pas non plus : plus personne',
  (SELECT (public.market_expire_order(id) ->> 'next_order') IS NULL FROM public.market_orders WHERE listing_id = '10000000-0000-0000-0000-000000000003' AND status = 'en_attente_paiement');
INSERT INTO r(name, ok) SELECT 'annonce close sans vente (le vendeur peut relancer)',
  (SELECT status = 'ended_unsold' FROM public.market_listings WHERE id = '10000000-0000-0000-0000-000000000003');

-- ── Transitions et journal ──────────────────────────────────────────
CREATE TEMP TABLE o5 AS SELECT id FROM public.market_orders WHERE listing_id = '10000000-0000-0000-0000-000000000005';
INSERT INTO r(name, ok) SELECT 'transition interdite : en attente → fonds versés',
  pg_temp.raises(format($$UPDATE public.market_orders SET status = 'fonds_verses' WHERE id = %L$$, (SELECT id FROM o5)), 'MARKET_BAD_TRANSITION');
UPDATE public.market_orders SET status = 'paye', last_actor = 'stripe' WHERE id = (SELECT id FROM o5);
UPDATE public.market_orders SET status = 'expedie', last_actor = 'seller' WHERE id = (SELECT id FROM o5);
UPDATE public.market_orders SET status = 'litige', last_actor = 'buyer' WHERE id = (SELECT id FROM o5);
INSERT INTO r(name, ok) SELECT 'transition interdite : litige → reçu',
  pg_temp.raises(format($$UPDATE public.market_orders SET status = 'recu' WHERE id = %L$$, (SELECT id FROM o5)), 'MARKET_BAD_TRANSITION');
UPDATE public.market_orders SET status = 'rembourse', last_actor = 'admin', last_note = 'colis perdu' WHERE id = (SELECT id FROM o5);
INSERT INTO r(name, ok) SELECT 'journal : chaque statut, avec son acteur',
  (SELECT array_agg(to_status || ':' || actor ORDER BY id) = ARRAY['en_attente_paiement:cron', 'paye:stripe', 'expedie:seller', 'litige:buyer', 'rembourse:admin']
     FROM public.market_order_events WHERE order_id = (SELECT id FROM o5));
INSERT INTO r(name, ok) SELECT 'une commande ne naît pas payée',
  pg_temp.raises($$INSERT INTO public.market_orders (listing_id, buyer_id, seller_id, stripe_mode, fee_snapshot, price_cents, pay_by, status) VALUES ('10000000-0000-0000-0000-000000000005', 'bbbbbbbb-0000-0000-0000-000000000000', 'aaaaaaaa-0000-0000-0000-000000000000', 'test', '{}', 100, now(), 'paye')$$, 'MARKET_BAD_TRANSITION');
INSERT INTO r(name, ok) SELECT 'acheteur et vendeur distincts',
  pg_temp.raises($$INSERT INTO public.market_orders (listing_id, buyer_id, seller_id, stripe_mode, fee_snapshot, price_cents, pay_by) VALUES ('10000000-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000000', 'aaaaaaaa-0000-0000-0000-000000000000', 'test', '{}', 100, now())$$, 'new row');
INSERT INTO r(name, ok) SELECT 'un objet dans une seule annonce active',
  pg_temp.raises($$INSERT INTO public.market_listings (seller_id, object_id, stripe_mode, mode, invite_token, title, start_cents, fee_snapshot, ends_at, original_ends_at) VALUES ('aaaaaaaa-0000-0000-0000-000000000000', '00000000-0000-0000-0000-00000000000b', 'test', 'open', 'tokendouble00000006', 'Radio', 500, '{}', now() + interval '1 day', now() + interval '1 day')$$, 'duplicate key');

SELECT n, name, ok FROM r WHERE NOT ok;
SELECT count(*) FROM r WHERE NOT ok;
