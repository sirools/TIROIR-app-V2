-- Tests de espace_etudiant.sql. Dernière ligne : nombre d'échecs (0 attendu).
CREATE TEMP TABLE r (n serial, name text, ok bool);
GRANT ALL ON r TO authenticated, service_role, anon; GRANT ALL ON SEQUENCE r_n_seq TO authenticated, service_role, anon;
CREATE TEMP TABLE s (k int, j jsonb);
GRANT ALL ON s TO authenticated, service_role, anon;

-- Promotions : DIJON ouverte (2 analyses, 1 estimation par étudiant, 2 places),
-- FERMEE désactivée, PASSEE terminée.
INSERT INTO public.student_cohorts (id, name, code, active, ends_at, analyses_per_student, estimates_per_student, budget_cents, max_students) VALUES
  ('11111111-0000-0000-0000-000000000000', 'Dijon', 'DIJON-2026', true, now() + interval '30 days', 2, 1, 20000, 2),
  ('22222222-0000-0000-0000-000000000000', 'Fermée', 'FERMEE', false, now() + interval '30 days', 2, 1, 20000, 10),
  ('33333333-0000-0000-0000-000000000000', 'Passée', 'PASSEE', true, now() + interval '30 days', 2, 1, 20000, 10);

-- ── Interrupteur général : fermé par défaut ──────────────────────
INSERT INTO r(name, ok) SELECT 'interrupteur faux par défaut', NOT student_space_enabled FROM public.app_settings WHERE id = 1;
INSERT INTO r(name, ok) SELECT 'interrupteur fermé : code refusé', public.check_student_signup('DIJON-2026', 'a@etu.fr') = 'ferme';
DO $$ BEGIN
  INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES ('dddddddd-0000-0000-0000-000000000001', 'a@etu.fr', '{"student_cohort_code":"DIJON-2026"}');
  INSERT INTO r(name, ok) VALUES ('interrupteur fermé : compte non créé', false);
EXCEPTION WHEN insufficient_privilege THEN INSERT INTO r(name, ok) VALUES ('interrupteur fermé : compte non créé', true); END $$;
UPDATE public.app_settings SET student_space_enabled = true WHERE id = 1;

-- ── Code de promotion ────────────────────────────────────────────
INSERT INTO r(name, ok) SELECT 'code valable', public.check_student_signup(' dijon-2026 ', 'a@etu.fr') = 'ok';
INSERT INTO r(name, ok) SELECT 'code inconnu', public.check_student_signup('NIMPORTE', 'a@etu.fr') = 'code';
INSERT INTO r(name, ok) SELECT 'code désactivé refusé', public.check_student_signup('FERMEE', 'a@etu.fr') = 'code';
UPDATE public.student_cohorts SET ends_at = now() - interval '1 minute' WHERE code = 'PASSEE';
INSERT INTO r(name, ok) SELECT 'promotion terminée', public.check_student_signup('PASSEE', 'a@etu.fr') = 'ferme';
INSERT INTO r(name, ok) SELECT 'adresse d''un compte existant', public.check_student_signup('DIJON-2026', 'deja@tiroir.app') = 'ok';
UPDATE auth.users SET email = 'deja@tiroir.app' WHERE id = 'bbbbbbbb-0000-0000-0000-000000000000';
INSERT INTO r(name, ok) SELECT 'adresse déjà cliente refusée', public.check_student_signup('DIJON-2026', 'DEJA@tiroir.app') = 'compte';

DO $$ BEGIN
  INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES ('dddddddd-0000-0000-0000-000000000009', 'x@etu.fr', '{"student_cohort_code":"FERMEE"}');
  INSERT INTO r(name, ok) VALUES ('code désactivé : compte non créé', false);
EXCEPTION WHEN insufficient_privilege THEN INSERT INTO r(name, ok) VALUES ('code désactivé : compte non créé', true); END $$;
INSERT INTO r(name, ok) SELECT 'code désactivé : aucune trace', NOT EXISTS (SELECT 1 FROM auth.users WHERE email = 'x@etu.fr');

-- Deux étudiants s'inscrivent ; le troisième trouve la promotion pleine.
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('dddddddd-0000-0000-0000-000000000001', 'a@etu.fr', '{"student_cohort_code":"dijon-2026"}'),
  ('dddddddd-0000-0000-0000-000000000002', 'b@etu.fr', '{"student_cohort_code":"DIJON-2026"}');
INSERT INTO r(name, ok) SELECT 'comptes rattachés à la promotion', (SELECT count(*) FROM public.profiles WHERE student_cohort_id = '11111111-0000-0000-0000-000000000000') = 2;
INSERT INTO r(name, ok) SELECT 'étudiant désinscrit des e-mails', (SELECT unsubscribed_at IS NOT NULL FROM public.email_preferences WHERE user_id = 'dddddddd-0000-0000-0000-000000000001');
INSERT INTO r(name, ok) SELECT 'reconnexion reconnue', public.check_student_signup('DIJON-2026', 'a@etu.fr') = 'deja';
INSERT INTO r(name, ok) SELECT 'promotion pleine', public.check_student_signup('DIJON-2026', 'c@etu.fr') = 'complet';
DO $$ BEGIN
  INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES ('dddddddd-0000-0000-0000-000000000003', 'c@etu.fr', '{"student_cohort_code":"DIJON-2026"}');
  INSERT INTO r(name, ok) VALUES ('promotion pleine : compte non créé', false);
EXCEPTION WHEN insufficient_privilege THEN INSERT INTO r(name, ok) VALUES ('promotion pleine : compte non créé', true); END $$;
-- Un compte ordinaire n'est pas touché.
INSERT INTO auth.users (id, email) VALUES ('99999999-0000-0000-0000-000000000000', 'normal@tiroir.app');
INSERT INTO r(name, ok) SELECT 'compte ordinaire non marqué', (SELECT student_cohort_id IS NULL FROM public.profiles WHERE id = '99999999-0000-0000-0000-000000000000');

-- ── Le compte ne peut pas se démarquer ───────────────────────────
SET ROLE authenticated; SET request.jwt.claim.sub = 'dddddddd-0000-0000-0000-000000000001';
DO $$ BEGIN
  UPDATE public.profiles SET student_cohort_id = NULL WHERE id = auth.uid();
  INSERT INTO r(name, ok) VALUES ('marquage non modifiable par le compte', false);
EXCEPTION WHEN insufficient_privilege THEN INSERT INTO r(name, ok) VALUES ('marquage non modifiable par le compte', true); END $$;
DO $$ BEGIN
  PERFORM 1 FROM public.student_cohorts;
  INSERT INTO r(name, ok) VALUES ('codes illisibles par un compte', false);
EXCEPTION WHEN insufficient_privilege THEN INSERT INTO r(name, ok) VALUES ('codes illisibles par un compte', true); END $$;
DO $$ BEGIN
  PERFORM public.check_student_signup('DIJON-2026', 'z@etu.fr');
  INSERT INTO r(name, ok) VALUES ('vérification de code réservée au serveur', false);
EXCEPTION WHEN insufficient_privilege THEN INSERT INTO r(name, ok) VALUES ('vérification de code réservée au serveur', true); END $$;

-- ── Quota ────────────────────────────────────────────────────────
SET ROLE service_role;
SELECT public.grant_ai_credits('dddddddd-0000-0000-0000-000000000001', 50, 'gift', 'etudiant-test');
RESET ROLE;
SET ROLE authenticated; SET request.jwt.claim.sub = 'dddddddd-0000-0000-0000-000000000001';
INSERT INTO s SELECT 1, public.spend_ai('chat_turn');
INSERT INTO s SELECT 2, public.spend_ai('describe_object');
INSERT INTO r(name, ok) SELECT 'analyses : compteur de la promotion', (SELECT bool_and(j->>'source' = 'student' AND (j->>'ok')::bool) FROM s WHERE k IN (1, 2));
INSERT INTO s SELECT 3, public.spend_ai('chat_turn');
INSERT INTO r(name, ok) SELECT 'analyses : quota atteint, refus', (SELECT (j->>'ok')::bool = false AND j->>'reason' = 'STUDENT_QUOTA' AND (j->>'quota')::int = 2 FROM s WHERE k = 3);
INSERT INTO r(name, ok) SELECT 'quota atteint : aucun crédit débité', public.get_my_ai_credits() = 50;
INSERT INTO r(name, ok) SELECT 'quota du plan intact', (SELECT ai_analyses_used = 0 AND value_estimate_used = 0 FROM public.profiles WHERE id = auth.uid());
INSERT INTO s SELECT 4, public.spend_ai('estimate_value');
INSERT INTO s SELECT 5, public.spend_ai('estimate_value');
INSERT INTO r(name, ok) SELECT 'estimation : une, puis refus', (SELECT (j->>'ok')::bool FROM s WHERE k = 4) AND (SELECT j->>'reason' = 'STUDENT_QUOTA' FROM s WHERE k = 5);
INSERT INTO s SELECT 6, public.spend_ai('enhance_photo');
INSERT INTO r(name, ok) SELECT 'retouche photo hors du TP', (SELECT j->>'reason' = 'STUDENT_NOT_INCLUDED' FROM s WHERE k = 6);
INSERT INTO r(name, ok) SELECT 'jamais de crédit dépensé', public.get_my_ai_credits() = 50 AND NOT EXISTS (SELECT 1 FROM public.ai_spends WHERE user_id = auth.uid() AND source <> 'student');
INSERT INTO r(name, ok) SELECT 'état de l''étudiant', (SELECT (x->>'analyses_used')::int = 2 AND (x->>'estimates_used')::int = 1 AND (x->>'open')::bool AND NOT (x ? 'code') FROM (SELECT public.get_my_student_status() x) t);
RESET ROLE;

-- Un échec de l'IA rend la dépense : l'étudiant retrouve son analyse.
SET ROLE service_role;
INSERT INTO r(name, ok) SELECT 'remboursement d''une dépense étudiante', public.refund_ai_spend((SELECT (j->>'spend_id')::uuid FROM s WHERE k = 2));
RESET ROLE;
SET ROLE authenticated; SET request.jwt.claim.sub = 'dddddddd-0000-0000-0000-000000000001';
INSERT INTO s SELECT 7, public.spend_ai('chat_turn');
INSERT INTO r(name, ok) SELECT 'analyse rendue, de nouveau possible', (SELECT (j->>'ok')::bool FROM s WHERE k = 7);
INSERT INTO r(name, ok) SELECT 'crédits toujours intacts', public.get_my_ai_credits() = 50;
RESET ROLE;

-- Plafond global : 12 c pour toute la promotion. B a 2 analyses (2 c) et
-- une estimation (10 c) en théorie, mais A a déjà dépensé 2 + 10 c.
UPDATE public.student_cohorts SET budget_cents = 13 WHERE code = 'DIJON-2026';
SET ROLE authenticated; SET request.jwt.claim.sub = 'dddddddd-0000-0000-0000-000000000002';
INSERT INTO s SELECT 8, public.spend_ai('chat_turn');
INSERT INTO s SELECT 9, public.spend_ai('chat_turn');
INSERT INTO r(name, ok) SELECT 'plafond global : la promotion s''arrête', (SELECT (j->>'ok')::bool FROM s WHERE k = 8) AND (SELECT j->>'reason' = 'STUDENT_BUDGET' FROM s WHERE k = 9);
RESET ROLE;
UPDATE public.student_cohorts SET budget_cents = 20000 WHERE code = 'DIJON-2026';

-- Code désactivé en cours de route : plus d'IA.
UPDATE public.student_cohorts SET active = false WHERE code = 'DIJON-2026';
SET ROLE authenticated; SET request.jwt.claim.sub = 'dddddddd-0000-0000-0000-000000000002';
INSERT INTO s SELECT 10, public.spend_ai('chat_turn');
INSERT INTO r(name, ok) SELECT 'promotion désactivée : IA fermée', (SELECT j->>'reason' = 'STUDENT_CLOSED' FROM s WHERE k = 10);
RESET ROLE;
UPDATE public.student_cohorts SET active = true WHERE code = 'DIJON-2026';
-- Interrupteur général coupé : idem.
UPDATE public.app_settings SET student_space_enabled = false WHERE id = 1;
SET ROLE authenticated; SET request.jwt.claim.sub = 'dddddddd-0000-0000-0000-000000000002';
INSERT INTO s SELECT 11, public.spend_ai('chat_turn');
INSERT INTO r(name, ok) SELECT 'interrupteur coupé : IA fermée', (SELECT j->>'reason' = 'STUDENT_CLOSED' FROM s WHERE k = 11);
RESET ROLE;
UPDATE public.app_settings SET student_space_enabled = true WHERE id = 1;

-- Un compte ordinaire garde exactement le parcours d'avant.
SET ROLE authenticated; SET request.jwt.claim.sub = '99999999-0000-0000-0000-000000000000';
INSERT INTO s SELECT 12, public.spend_ai('chat_turn');
INSERT INTO r(name, ok) SELECT 'compte ordinaire : quota du plan', (SELECT j->>'source' = 'quota' FROM s WHERE k = 12);
INSERT INTO r(name, ok) SELECT 'compte ordinaire : pas d''état étudiant', public.get_my_student_status() IS NULL;
RESET ROLE;

-- ── Isolement ────────────────────────────────────────────────────
INSERT INTO public.objects (id, user_id, title) VALUES
  ('0b000000-0000-0000-0000-00000000000a', 'dddddddd-0000-0000-0000-000000000001', 'Tasse de A'),
  ('0b000000-0000-0000-0000-000000000009', '99999999-0000-0000-0000-000000000000', 'Montre privée');
SET ROLE authenticated; SET request.jwt.claim.sub = 'dddddddd-0000-0000-0000-000000000001';
INSERT INTO r(name, ok) SELECT 'un étudiant ne voit que ses objets', (SELECT array_agg(title) FROM public.objects) = ARRAY['Tasse de A'];
INSERT INTO r(name, ok) SELECT 'ni les dépenses des autres', NOT EXISTS (SELECT 1 FROM public.ai_spends WHERE user_id <> auth.uid());
DO $$ BEGIN
  UPDATE public.objects SET listed_at = now() WHERE title = 'Tasse de A';
  INSERT INTO r(name, ok) VALUES ('mise en vente refusée', false);
EXCEPTION WHEN insufficient_privilege THEN INSERT INTO r(name, ok) VALUES ('mise en vente refusée', true); END $$;
DO $$ BEGIN
  INSERT INTO public.share_links (user_id, object_ids) VALUES (auth.uid(), ARRAY['0b000000-0000-0000-0000-00000000000a'::uuid]);
  INSERT INTO r(name, ok) VALUES ('partage refusé', false);
EXCEPTION WHEN insufficient_privilege THEN INSERT INTO r(name, ok) VALUES ('partage refusé', true); END $$;
RESET ROLE;
-- Même par le serveur (clé service), qui crée partages et enchères.
SET ROLE service_role;
DO $$ BEGIN
  INSERT INTO public.auctions (user_id, title) VALUES ('dddddddd-0000-0000-0000-000000000001', 'Lot');
  INSERT INTO r(name, ok) VALUES ('enchère refusée, même par le serveur', false);
EXCEPTION WHEN insufficient_privilege THEN INSERT INTO r(name, ok) VALUES ('enchère refusée, même par le serveur', true); END $$;
DO $$ BEGIN
  INSERT INTO public.thread_participants (user_id) VALUES ('dddddddd-0000-0000-0000-000000000001');
  INSERT INTO r(name, ok) VALUES ('messagerie refusée', false);
EXCEPTION WHEN insufficient_privilege THEN INSERT INTO r(name, ok) VALUES ('messagerie refusée', true); END $$;
INSERT INTO public.auctions (user_id, title) VALUES ('99999999-0000-0000-0000-000000000000', 'Lot ordinaire');
INSERT INTO public.thread_participants (user_id, guest_email) VALUES (NULL, 'invite@x.fr');
INSERT INTO r(name, ok) SELECT 'compte ordinaire et invités : inchangés', (SELECT count(*) FROM public.auctions) = 1 AND (SELECT count(*) FROM public.thread_participants) = 1;
UPDATE public.objects SET listed_at = now() WHERE title = 'Montre privée';
INSERT INTO r(name, ok) SELECT 'compte ordinaire : vente possible', (SELECT listed_at IS NOT NULL FROM public.objects WHERE title = 'Montre privée');
RESET ROLE;

-- ── Retours ──────────────────────────────────────────────────────
SET ROLE authenticated; SET request.jwt.claim.sub = 'dddddddd-0000-0000-0000-000000000001';
INSERT INTO r(name, ok) SELECT 'retour enregistré', public.submit_student_feedback(4::smallint, 3::smallint, 'peut-etre', '  Rapide, mais se trompe sur les objets rares. ');
INSERT INTO r(name, ok) SELECT 'retour modifiable, un seul par compte', public.submit_student_feedback(5::smallint, 3::smallint, 'oui', 'Rapide.');
DO $$ BEGIN
  PERFORM 1 FROM public.student_feedback;
  INSERT INTO r(name, ok) VALUES ('retours illisibles par les comptes', false);
EXCEPTION WHEN insufficient_privilege THEN INSERT INTO r(name, ok) VALUES ('retours illisibles par les comptes', true); END $$;
RESET ROLE;
SET ROLE authenticated; SET request.jwt.claim.sub = '99999999-0000-0000-0000-000000000000';
INSERT INTO r(name, ok) SELECT 'compte ordinaire : pas de retour', NOT public.submit_student_feedback(5::smallint, 5::smallint, 'oui', NULL);
RESET ROLE;
INSERT INTO r(name, ok) SELECT 'un retour, nettoyé', (SELECT count(*) = 1 AND min(comment) = 'Rapide.' FROM public.student_feedback);

-- ── Tableau de bord ──────────────────────────────────────────────
SET ROLE service_role;
INSERT INTO r(name, ok) SELECT 'tableau de bord', (
  SELECT (c->'stats'->>'students')::int = 2 AND (c->'stats'->>'analyses')::int = 3
     AND (c->'stats'->>'estimates')::int = 1 AND (c->'stats'->>'spent_cents')::int = 13
     AND (c->'stats'->>'feedback')::int = 1 AND (c->'feedback_avg'->>'oui')::int = 1
    FROM jsonb_array_elements(public.get_student_dashboard()->'cohorts') c WHERE c->>'code' = 'DIJON-2026');
RESET ROLE;
DO $$ BEGIN
  SET LOCAL ROLE authenticated;
  PERFORM public.get_student_dashboard();
  INSERT INTO r(name, ok) VALUES ('tableau de bord réservé au serveur', false);
EXCEPTION WHEN insufficient_privilege THEN INSERT INTO r(name, ok) VALUES ('tableau de bord réservé au serveur', true); END $$;

-- ── Date de fin : accès fermé à l'instant, puis purge ────────────
UPDATE public.student_cohorts SET ends_at = now() - interval '1 second' WHERE code = 'DIJON-2026';
SET ROLE authenticated; SET request.jwt.claim.sub = 'dddddddd-0000-0000-0000-000000000001';
INSERT INTO s SELECT 13, public.spend_ai('chat_turn');
INSERT INTO r(name, ok) SELECT 'date de fin passée : IA fermée', (SELECT j->>'reason' = 'STUDENT_CLOSED' FROM s WHERE k = 13);
INSERT INTO r(name, ok) SELECT 'date de fin passée : plus de retour', NOT public.submit_student_feedback(1::smallint, 1::smallint, 'non', NULL);
RESET ROLE;
SET ROLE service_role;
INSERT INTO r(name, ok) SELECT 'promotion à purger, avec ses comptes', (SELECT array_length(user_ids, 1) = 2 FROM public.student_cohorts_to_purge() WHERE cohort_id = '11111111-0000-0000-0000-000000000000');
INSERT INTO r(name, ok) SELECT 'pas de purge tant qu''il reste des comptes', NOT public.mark_student_cohort_purged('11111111-0000-0000-0000-000000000000');
SELECT public.freeze_student_cohort_stats('11111111-0000-0000-0000-000000000000');
RESET ROLE;
-- Ce que fait le serveur : supprimer les comptes (tout suit en cascade).
DELETE FROM auth.users WHERE id IN ('dddddddd-0000-0000-0000-000000000001', 'dddddddd-0000-0000-0000-000000000002');
SET ROLE service_role;
INSERT INTO r(name, ok) SELECT 'purge marquée', public.mark_student_cohort_purged('11111111-0000-0000-0000-000000000000');
INSERT INTO r(name, ok) SELECT 'chiffres gardés après la purge', (
  SELECT (c->'stats'->>'students')::int = 2 AND (c->'stats'->>'feedback')::int = 1 AND (c->>'active')::bool = false
    FROM jsonb_array_elements(public.get_student_dashboard()->'cohorts') c WHERE c->>'code' = 'DIJON-2026');
RESET ROLE;
INSERT INTO r(name, ok) SELECT 'objets et dépenses des étudiants supprimés',
  NOT EXISTS (SELECT 1 FROM public.objects WHERE title = 'Tasse de A')
  AND NOT EXISTS (SELECT 1 FROM public.ai_spends WHERE source = 'student');
INSERT INTO r(name, ok) SELECT 'retour gardé, sans lien avec le compte', (SELECT count(*) = 1 AND bool_and(user_id IS NULL) FROM public.student_feedback);
INSERT INTO r(name, ok) SELECT 'données des autres intactes', EXISTS (SELECT 1 FROM public.objects WHERE title = 'Montre privée');

SELECT n, name, ok FROM r ORDER BY n;
SELECT count(*) FILTER (WHERE NOT ok OR ok IS NULL) FROM r;
