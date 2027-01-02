-- Tests de verrou_vente.sql, sur une base jetable (run_verrou.sh).
\set ON_ERROR_STOP 1
CREATE TEMP TABLE r (name text, ok boolean);
CREATE OR REPLACE FUNCTION pg_temp.refused(q text, pat text) RETURNS boolean LANGUAGE plpgsql AS $$
BEGIN EXECUTE q; RETURN false; EXCEPTION WHEN OTHERS THEN RETURN SQLERRM LIKE pat; END $$;
CREATE OR REPLACE FUNCTION pg_temp.passes(q text) RETURNS boolean LANGUAGE plpgsql AS $$
BEGIN EXECUTE q; RETURN true; EXCEPTION WHEN OTHERS THEN RAISE WARNING '% : %', q, SQLERRM; RETURN false; END $$;
CREATE OR REPLACE FUNCTION pg_temp.obj(n int, st text DEFAULT 'for_sale', pf text DEFAULT NULL) RETURNS uuid LANGUAGE sql AS $$
  INSERT INTO objects (id, user_id, status, listing_platform) VALUES (('00000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, 'aaaaaaaa-0000-0000-0000-000000000000', st, pf) RETURNING id $$;
CREATE OR REPLACE FUNCTION pg_temp.ord(o uuid, src text DEFAULT 'fixed', auc uuid DEFAULT NULL) RETURNS text LANGUAGE sql AS $$
  SELECT format('INSERT INTO market_orders (source, object_id, auction_id, title, buyer_id, seller_id, stripe_mode, hand_delivery, fee_snapshot, price_cents, pay_by) VALUES (%L,%L,%L,''t'',''bbbbbbbb-0000-0000-0000-000000000000'',''aaaaaaaa-0000-0000-0000-000000000000'',''test'',true,''{}'',1000,now()+interval ''1 day'')', src, o, auc) $$;
CREATE OR REPLACE FUNCTION pg_temp.list(o uuid, pf text) RETURNS text LANGUAGE sql AS $$
  SELECT format('UPDATE objects SET status=''for_sale'', listing_platform=%L WHERE id=%L', pf, o) $$;

-- 1. Objet libre : tout est permis
SELECT pg_temp.obj(1) AS o \gset
INSERT INTO r SELECT 'libre : Vinted accepté', pg_temp.passes(pg_temp.list(:'o', 'vinted'));
INSERT INTO r SELECT 'en vente sur Vinted : commande refusée', pg_temp.refused(pg_temp.ord(:'o'), 'SALE_LOCKED elsewhere');
INSERT INTO sale_offers (object_id, status) VALUES (:'o', 'open');
INSERT INTO r SELECT 'en vente sur Vinted : offre non acceptable', pg_temp.refused(format('UPDATE sale_offers SET status=''accepted'' WHERE object_id=%L', :'o'), 'SALE_LOCKED elsewhere');
INSERT INTO r SELECT 'en vente sur Vinted : enchère refusée', pg_temp.refused(format('INSERT INTO auctions (object_ids, ends_at) VALUES (ARRAY[%L::uuid], now()+interval ''1 day'')', :'o'), 'SALE_LOCKED elsewhere');
INSERT INTO r SELECT 'Vinted : vendu accepté', pg_temp.passes(format('UPDATE objects SET status=''sold'' WHERE id=%L', :'o'));
INSERT INTO r SELECT 'vendu : commande refusée', pg_temp.refused(pg_temp.ord(:'o'), 'SALE_LOCKED gone');

-- 2. Offre acceptée
SELECT pg_temp.obj(2) AS o \gset
INSERT INTO sale_offers (object_id, status) VALUES (:'o', 'open');
INSERT INTO r SELECT 'offre : acceptée', pg_temp.passes(format('UPDATE sale_offers SET status=''accepted'' WHERE object_id=%L', :'o'));
INSERT INTO r SELECT 'réservé : Vinted refusé', pg_temp.refused(pg_temp.list(:'o', 'vinted'), 'SALE_LOCKED offer');
INSERT INTO r SELECT 'réservé : Leboncoin refusé', pg_temp.refused(pg_temp.list(:'o', 'leboncoin'), 'SALE_LOCKED offer');
INSERT INTO r SELECT 'réservé : prix affiché refusé', pg_temp.refused(pg_temp.ord(:'o'), 'SALE_LOCKED offer');
INSERT INTO r SELECT 'réservé : la commande de l''offre passe', pg_temp.passes(pg_temp.ord(:'o', 'offer'));
INSERT INTO r SELECT 'en cours de paiement : eBay refusé', pg_temp.refused(pg_temp.list(:'o', 'ebay'), 'SALE_LOCKED order');
-- 3. Vendu au téléphone : la commande tombe
INSERT INTO r SELECT 'vendu à la main : accepté', pg_temp.passes(format('UPDATE objects SET status=''sold'' WHERE id=%L', :'o'));
INSERT INTO r SELECT 'vendu à la main : commande tombée', (SELECT status = 'expire' FROM market_orders WHERE object_id = :'o');
INSERT INTO r SELECT 'paiement tardif : refusé par la garde', pg_temp.refused(format('UPDATE market_orders SET status=''paye'' WHERE object_id=%L', :'o'), 'MARKET_BAD_TRANSITION%');

-- 4. Payée : la vente se conclut sans toucher à la commande
SELECT pg_temp.obj(3) AS o \gset
SELECT pg_temp.ord(:'o') AS q \gset
:q;
UPDATE market_orders SET status = 'paye' WHERE object_id = :'o';
INSERT INTO r SELECT 'payé : objet vendu', pg_temp.passes(format('UPDATE objects SET status=''sold'', listing_platform=''tiroir'' WHERE id=%L', :'o'));
INSERT INTO r SELECT 'payé : commande intacte', (SELECT status = 'paye' FROM market_orders WHERE object_id = :'o');
-- Remboursé : l'objet revient, puis peut repartir ailleurs
UPDATE market_orders SET status = 'rembourse' WHERE object_id = :'o';
INSERT INTO r SELECT 'remboursé : remis en vente', pg_temp.passes(pg_temp.list(:'o', 'tiroir'));
INSERT INTO r SELECT 'remboursé : Vinted possible', pg_temp.passes(pg_temp.list(:'o', 'vinted'));

-- 5. Enchères (lot de deux)
SELECT pg_temp.obj(4) AS o \gset
SELECT pg_temp.obj(5) AS o2 \gset
INSERT INTO auctions (id, object_ids, ends_at, reserve_price) VALUES ('99999999-0000-4000-8000-000000000001', ARRAY[:'o', :'o2']::uuid[], now() + interval '1 day', 50);
INSERT INTO r SELECT 'enchère : statut « en vente »', pg_temp.passes(pg_temp.list(:'o', 'tiroir_encheres'));
INSERT INTO r SELECT 'aux enchères : Vinted refusé (2e du lot)', pg_temp.refused(pg_temp.list(:'o2', 'vinted'), 'SALE_LOCKED auction');
INSERT INTO r SELECT 'aux enchères : Leboncoin en vitrine', pg_temp.passes(pg_temp.list(:'o', 'leboncoin'));
INSERT INTO r SELECT 'deuxième enchère refusée', pg_temp.refused(format('INSERT INTO auctions (object_ids, ends_at) VALUES (ARRAY[%L::uuid], now()+interval ''1 day'')', :'o2'), 'SALE_LOCKED auction');
INSERT INTO r SELECT 'mise acceptée', pg_temp.passes('INSERT INTO auction_bids (auction_id, amount) VALUES (''99999999-0000-4000-8000-000000000001'', 40)');
UPDATE auctions SET ends_at = now() - interval '1 hour';
INSERT INTO r SELECT 'finie sous la réserve : libre', sale_engagement(:'o2') IS NULL;
UPDATE auction_bids SET amount = 60;
INSERT INTO r SELECT 'adjugée : toujours promise', sale_engagement(:'o2') = 'auction';
INSERT INTO r SELECT 'adjugée : commande du gagnant', pg_temp.passes(pg_temp.ord(:'o', 'auction', '99999999-0000-4000-8000-000000000001'));
INSERT INTO r SELECT '2e du lot vendu : accepté', pg_temp.passes(format('UPDATE objects SET status=''sold'' WHERE id=%L', :'o2'));
INSERT INTO r SELECT '2e du lot vendu : commande tombée', (SELECT status = 'expire' FROM market_orders WHERE auction_id = '99999999-0000-4000-8000-000000000001');
INSERT INTO r SELECT 'mise sur un objet vendu : refusée', pg_temp.refused('INSERT INTO auction_bids (auction_id, amount) VALUES (''99999999-0000-4000-8000-000000000001'', 90)', 'AUCTION_CLOSED');

-- 6. Le reste ne change pas
SELECT pg_temp.obj(6, 'owned') AS o \gset
INSERT INTO r SELECT 'prêté, rangé, perdu : libre', pg_temp.passes(format('UPDATE objects SET status=''loaned'' WHERE id=%L', :'o')) AND pg_temp.passes(format('UPDATE objects SET status=''lost'' WHERE id=%L', :'o'));
INSERT INTO r SELECT 'droits : authenticated ne lit pas l''engagement', NOT has_function_privilege('authenticated', 'sale_engagement(uuid)', 'EXECUTE');
SELECT name AS "ÉCHEC" FROM r WHERE NOT COALESCE(ok, false);
SELECT count(*) AS total FROM r;
SELECT count(*) AS echecs FROM r WHERE NOT COALESCE(ok, false);
