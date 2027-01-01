-- Tests de premium_a_vie.sql (après stripe_end_keeps_store.sql). Dernière ligne : nombre d'échecs (0 attendu).
-- v1 : gratuit, reçoit le cadeau ; v2 : abonné du site ; v3 : abonné des stores ;
-- v4 : Pro sur facture ; v5 : Premium posé à la main ; v6 : offert, prend ensuite un abonnement Apple ;
-- ad : l'admin qui offre.
CREATE TEMP TABLE r (n serial, name text, ok bool);
GRANT ALL ON r TO authenticated, service_role, anon; GRANT ALL ON SEQUENCE r_n_seq TO authenticated, service_role, anon;
INSERT INTO auth.users (id, email) VALUES
  ('b1000000-0000-0000-0000-000000000000', 'v1@test.tiroir'), ('b2000000-0000-0000-0000-000000000000', 'v2@test.tiroir'),
  ('b3000000-0000-0000-0000-000000000000', 'v3@test.tiroir'), ('b4000000-0000-0000-0000-000000000000', 'v4@test.tiroir'),
  ('b5000000-0000-0000-0000-000000000000', 'v5@test.tiroir'), ('b6000000-0000-0000-0000-000000000000', 'v6@test.tiroir'),
  ('ad000000-0000-0000-0000-000000000000', 'admin@test.tiroir');
INSERT INTO public.profiles (id) SELECT id FROM auth.users WHERE email LIKE '%@test.tiroir';
UPDATE public.profiles SET plan = 'pro', pro_since = CURRENT_DATE - 10, pro_invoice_ref = 'FAC-1' WHERE id = 'b4000000-0000-0000-0000-000000000000';
UPDATE public.profiles SET plan = 'premium' WHERE id = 'b5000000-0000-0000-0000-000000000000';

SET ROLE service_role;
SELECT public.apply_stripe_subscription('b2000000-0000-0000-0000-000000000000', 'cus_V2', 'sub_v2', 'premium', 'active', now() + interval '30 days', false, false, 'monthly');
SELECT public.upsert_store_subscription('b3000000-0000-0000-0000-000000000000', 'apple', 'tx_v3', 'premium', 'monthly', 'active', now() + interval '20 days', false);
UPDATE public.profiles SET plan = 'premium', plan_source = 'app' WHERE id = 'b3000000-0000-0000-0000-000000000000';

-- Offrir
INSERT INTO r(name, ok) SELECT 'gratuit : offert', public.admin_grant_lifetime_premium('b1000000-0000-0000-0000-000000000000', 'ad000000-0000-0000-0000-000000000000', '  proche ') = 'OK';
INSERT INTO r(name, ok) SELECT 'palier premium, origine offert', (SELECT plan = 'premium' AND plan_source = 'gift' AND stripe_customer_id IS NULL AND stripe_subscription_id IS NULL FROM public.profiles WHERE id = 'b1000000-0000-0000-0000-000000000000');
INSERT INTO r(name, ok) SELECT 'trace : qui, quand, note, palier d''avant', (SELECT granted_by = 'ad000000-0000-0000-0000-000000000000' AND granted_at IS NOT NULL AND note = 'proche' AND previous_plan = 'free' FROM public.premium_gifts WHERE user_id = 'b1000000-0000-0000-0000-000000000000');
INSERT INTO r(name, ok) SELECT 'aucun abonnement créé', NOT EXISTS (SELECT 1 FROM public.subscriptions WHERE user_id = 'b1000000-0000-0000-0000-000000000000');
INSERT INTO r(name, ok) SELECT 'deux fois : refusé', public.admin_grant_lifetime_premium('b1000000-0000-0000-0000-000000000000', 'ad000000-0000-0000-0000-000000000000') = 'ALREADY';
INSERT INTO r(name, ok) SELECT 'compte inconnu : refusé', public.admin_grant_lifetime_premium('99999999-0000-0000-0000-000000000000', 'ad000000-0000-0000-0000-000000000000') = 'UNKNOWN';
INSERT INTO r(name, ok) SELECT 'compte inconnu : aucun compte créé', NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = '99999999-0000-0000-0000-000000000000');
INSERT INTO r(name, ok) SELECT 'abonné du site : refusé', public.admin_grant_lifetime_premium('b2000000-0000-0000-0000-000000000000', 'ad000000-0000-0000-0000-000000000000') = 'PAYING_WEB';
INSERT INTO r(name, ok) SELECT 'abonné du site : intact', (SELECT plan = 'premium' AND plan_source = 'web' AND subscription_status = 'active' FROM public.profiles WHERE id = 'b2000000-0000-0000-0000-000000000000');
INSERT INTO r(name, ok) SELECT 'abonné des stores : refusé', public.admin_grant_lifetime_premium('b3000000-0000-0000-0000-000000000000', 'ad000000-0000-0000-0000-000000000000') = 'PAYING_STORE';
INSERT INTO r(name, ok) SELECT 'abonné des stores : intact', (SELECT plan_source = 'app' FROM public.profiles WHERE id = 'b3000000-0000-0000-0000-000000000000');
INSERT INTO r(name, ok) SELECT 'Pro sur facture : refusé', public.admin_grant_lifetime_premium('b4000000-0000-0000-0000-000000000000', 'ad000000-0000-0000-0000-000000000000') = 'PRO';
INSERT INTO r(name, ok) SELECT 'refus : aucun cadeau noté', (SELECT count(*) = 1 FROM public.premium_gifts);

-- Stripe ne l'écrase pas (abonnement arrivé malgré tout, puis annulé)
INSERT INTO r(name, ok) SELECT 'Stripe actif : Premium offert gardé', public.apply_stripe_subscription('b1000000-0000-0000-0000-000000000000', 'cus_V1', 'sub_v1', 'pro', 'active', now() + interval '30 days', false, false) LIKE '%Premium offert gardé';
INSERT INTO r(name, ok) SELECT 'Stripe annulé : Premium offert gardé', public.apply_stripe_subscription('b1000000-0000-0000-0000-000000000000', 'cus_V1', 'sub_v1', 'pro', 'canceled', now(), false, false) LIKE '%Premium offert gardé';
INSERT INTO r(name, ok) SELECT 'toujours premium offert', (SELECT plan = 'premium' AND plan_source = 'gift' FROM public.profiles WHERE id = 'b1000000-0000-0000-0000-000000000000');

-- Liste
INSERT INTO r(name, ok) SELECT 'liste : 1 accès à vie, avec l''e-mail', (SELECT count(*) = 1 AND bool_and(email = 'v1@test.tiroir' AND granted_by_email = 'admin@test.tiroir') FROM public.admin_list_lifetime_premium());

-- Retirer
INSERT INTO r(name, ok) SELECT 'retrait : redevient gratuit', public.admin_revoke_lifetime_premium('b1000000-0000-0000-0000-000000000000', 'ad000000-0000-0000-0000-000000000000') = 'free';
INSERT INTO r(name, ok) SELECT 'gratuit, origine effacée', (SELECT plan = 'free' AND plan_source IS NULL FROM public.profiles WHERE id = 'b1000000-0000-0000-0000-000000000000');
INSERT INTO r(name, ok) SELECT 'retrait tracé', (SELECT revoked_at IS NOT NULL AND revoked_by = 'ad000000-0000-0000-0000-000000000000' AND restored_plan = 'free' FROM public.premium_gifts WHERE user_id = 'b1000000-0000-0000-0000-000000000000');
INSERT INTO r(name, ok) SELECT 'retrait deux fois : refusé', public.admin_revoke_lifetime_premium('b1000000-0000-0000-0000-000000000000', 'ad000000-0000-0000-0000-000000000000') = 'NOT_GIFT';
INSERT INTO r(name, ok) SELECT 'liste vide', NOT EXISTS (SELECT 1 FROM public.admin_list_lifetime_premium());
INSERT INTO r(name, ok) SELECT 'offrir à nouveau après retrait', public.admin_grant_lifetime_premium('b1000000-0000-0000-0000-000000000000', 'ad000000-0000-0000-0000-000000000000') = 'OK';
SELECT public.admin_revoke_lifetime_premium('b1000000-0000-0000-0000-000000000000', 'ad000000-0000-0000-0000-000000000000');

INSERT INTO r(name, ok) SELECT 'Premium à la main : offert', public.admin_grant_lifetime_premium('b5000000-0000-0000-0000-000000000000', 'ad000000-0000-0000-0000-000000000000') = 'OK';
INSERT INTO r(name, ok) SELECT 'Premium à la main : rendu tel quel', public.admin_revoke_lifetime_premium('b5000000-0000-0000-0000-000000000000', 'ad000000-0000-0000-0000-000000000000') = 'premium';
INSERT INTO r(name, ok) SELECT 'Premium à la main : origine vide', (SELECT plan = 'premium' AND plan_source IS NULL FROM public.profiles WHERE id = 'b5000000-0000-0000-0000-000000000000');

SELECT public.admin_grant_lifetime_premium('b6000000-0000-0000-0000-000000000000', 'ad000000-0000-0000-0000-000000000000');
SELECT public.upsert_store_subscription('b6000000-0000-0000-0000-000000000000', 'apple', 'tx_v6', 'pro', 'yearly', 'active', now() + interval '300 days', false);
INSERT INTO r(name, ok) SELECT 'retrait : l''abonnement Apple pris entre-temps reprend la main', public.admin_revoke_lifetime_premium('b6000000-0000-0000-0000-000000000000', 'ad000000-0000-0000-0000-000000000000') = 'pro';
INSERT INTO r(name, ok) SELECT 'Pro de l''app, origine app', (SELECT plan = 'pro' AND plan_source = 'app' FROM public.profiles WHERE id = 'b6000000-0000-0000-0000-000000000000');
RESET ROLE;

-- Un compte normal ne peut ni s'offrir le Premium, ni lire le journal
SET ROLE authenticated;
SET request.jwt.claim.sub = 'b1000000-0000-0000-0000-000000000000';
DO $$ BEGIN
  PERFORM public.admin_grant_lifetime_premium('b1000000-0000-0000-0000-000000000000', 'b1000000-0000-0000-0000-000000000000');
  INSERT INTO r(name, ok) VALUES ('compte normal : offrir refusé', false);
EXCEPTION WHEN insufficient_privilege THEN INSERT INTO r(name, ok) VALUES ('compte normal : offrir refusé', true);
END $$;
DO $$ BEGIN
  PERFORM public.admin_revoke_lifetime_premium('b1000000-0000-0000-0000-000000000000', NULL);
  INSERT INTO r(name, ok) VALUES ('compte normal : retirer refusé', false);
EXCEPTION WHEN insufficient_privilege THEN INSERT INTO r(name, ok) VALUES ('compte normal : retirer refusé', true);
END $$;
DO $$ BEGIN
  PERFORM 1 FROM public.premium_gifts;
  INSERT INTO r(name, ok) VALUES ('compte normal : journal illisible', false);
EXCEPTION WHEN insufficient_privilege THEN INSERT INTO r(name, ok) VALUES ('compte normal : journal illisible', true);
END $$;
DO $$ BEGIN
  PERFORM 1 FROM public.admin_list_lifetime_premium();
  INSERT INTO r(name, ok) VALUES ('compte normal : liste refusée', false);
EXCEPTION WHEN insufficient_privilege THEN INSERT INTO r(name, ok) VALUES ('compte normal : liste refusée', true);
END $$;
RESET ROLE;
RESET request.jwt.claim.sub;
INSERT INTO r(name, ok) SELECT 'compte normal : toujours gratuit', (SELECT plan = 'free' AND plan_source IS NULL FROM public.profiles WHERE id = 'b1000000-0000-0000-0000-000000000000');

SELECT n, name, ok FROM r ORDER BY n;
SELECT count(*) FILTER (WHERE NOT ok) AS echecs FROM r;
