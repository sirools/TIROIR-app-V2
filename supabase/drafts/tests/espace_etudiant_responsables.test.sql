-- Tests de espace_etudiant_responsables.sql, sur une base où
-- espace_etudiant.sql et ses tests viennent de passer (la promotion
-- DIJON-2026 y est purgée). Dernière ligne : nombre d'échecs (0 attendu).
CREATE TEMP TABLE r2 (n serial, name text, ok bool);
GRANT ALL ON r2 TO authenticated, service_role, anon; GRANT ALL ON SEQUENCE r2_n_seq TO authenticated, service_role, anon;
CREATE TEMP TABLE s2 (k int, j jsonb);
GRANT ALL ON s2 TO authenticated, service_role, anon;

UPDATE public.app_settings SET student_space_enabled = true WHERE id = 1;
INSERT INTO public.student_cohorts (id, name, code, active, ends_at, analyses_per_student, estimates_per_student, budget_cents, max_students) VALUES
  ('44444444-0000-0000-0000-000000000000', 'Dijon déc.', 'DIJON-DEC', true, now() + interval '30 days', 3, 1, 20000, 10),
  ('55555555-0000-0000-0000-000000000000', 'Autre école', 'AUTRE', true, now() + interval '30 days', 3, 1, 20000, 10);

-- ── Groupes ──────────────────────────────────────────────────────
INSERT INTO public.student_groups (id, cohort_id, name, code) VALUES
  ('a1000000-0000-0000-0000-000000000001', '44444444-0000-0000-0000-000000000000', 'TD1', 'DIJON-TD1'),
  ('a1000000-0000-0000-0000-000000000002', '44444444-0000-0000-0000-000000000000', 'TD2', 'DIJON-TD2');
DO $$ BEGIN
  INSERT INTO public.student_groups (cohort_id, name, code) VALUES ('44444444-0000-0000-0000-000000000000', 'TD3', 'AUTRE');
  INSERT INTO r2(name, ok) VALUES ('code de groupe = code de promotion : refusé', false);
EXCEPTION WHEN unique_violation THEN INSERT INTO r2(name, ok) VALUES ('code de groupe = code de promotion : refusé', true); END $$;
DO $$ BEGIN
  INSERT INTO public.student_cohorts (name, code, ends_at) VALUES ('X', 'DIJON-TD1', now() + interval '1 day');
  INSERT INTO r2(name, ok) VALUES ('code de promotion = code de groupe : refusé', false);
EXCEPTION WHEN unique_violation THEN INSERT INTO r2(name, ok) VALUES ('code de promotion = code de groupe : refusé', true); END $$;

INSERT INTO r2(name, ok) SELECT 'code de groupe valable', public.check_student_signup('dijon-td1', 'g1@etu.fr') = 'ok';
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('f0000000-0000-0000-0000-000000000001', 'g1@etu.fr', '{"student_cohort_code":"DIJON-TD1"}'),
  ('f0000000-0000-0000-0000-000000000002', 'g2@etu.fr', '{"student_cohort_code":"DIJON-TD2"}'),
  ('f0000000-0000-0000-0000-000000000003', 'g3@etu.fr', '{"student_cohort_code":"DIJON-DEC"}');
INSERT INTO r2(name, ok) SELECT 'rattaché à la promotion et au groupe',
  (SELECT student_cohort_id = '44444444-0000-0000-0000-000000000000' AND student_group_id = 'a1000000-0000-0000-0000-000000000001'
     FROM public.profiles WHERE id = 'f0000000-0000-0000-0000-000000000001');
INSERT INTO r2(name, ok) SELECT 'code de promotion : sans groupe',
  (SELECT student_cohort_id IS NOT NULL AND student_group_id IS NULL FROM public.profiles WHERE id = 'f0000000-0000-0000-0000-000000000003');
INSERT INTO r2(name, ok) SELECT 'reconnexion par le code de groupe', public.check_student_signup('DIJON-TD1', 'g1@etu.fr') = 'deja';

-- Quota de la promotion, partagé par les groupes.
SET ROLE authenticated; SET request.jwt.claim.sub = 'f0000000-0000-0000-0000-000000000001';
INSERT INTO s2 SELECT 1, public.spend_ai('chat_turn');
INSERT INTO s2 SELECT 2, public.spend_ai('estimate_value');
INSERT INTO r2(name, ok) SELECT 'groupe : quota de la promotion', (SELECT bool_and((j->>'ok')::bool AND j->>'source' = 'student') FROM s2 WHERE k IN (1, 2));
RESET ROLE;
SET ROLE authenticated; SET request.jwt.claim.sub = 'f0000000-0000-0000-0000-000000000002';
INSERT INTO s2 SELECT 3, public.spend_ai('chat_turn');
INSERT INTO r2(name, ok) SELECT 'TD2 : son propre quota', (SELECT (j->>'ok')::bool FROM s2 WHERE k = 3);
RESET ROLE;

-- ── Groupe désactivé : entrée et IA fermées pour lui seul ────────
UPDATE public.student_groups SET active = false WHERE code = 'DIJON-TD1';
INSERT INTO r2(name, ok) SELECT 'groupe désactivé : entrée refusée', public.check_student_signup('DIJON-TD1', 'nouveau@etu.fr') = 'code';
DO $$ BEGIN
  INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES ('f0000000-0000-0000-0000-000000000009', 'nouveau@etu.fr', '{"student_cohort_code":"DIJON-TD1"}');
  INSERT INTO r2(name, ok) VALUES ('groupe désactivé : compte non créé', false);
EXCEPTION WHEN insufficient_privilege THEN INSERT INTO r2(name, ok) VALUES ('groupe désactivé : compte non créé', true); END $$;
SET ROLE authenticated; SET request.jwt.claim.sub = 'f0000000-0000-0000-0000-000000000001';
INSERT INTO s2 SELECT 4, public.spend_ai('chat_turn');
INSERT INTO r2(name, ok) SELECT 'groupe désactivé : IA fermée', (SELECT j->>'reason' = 'STUDENT_CLOSED' FROM s2 WHERE k = 4);
INSERT INTO r2(name, ok) SELECT 'groupe désactivé : état fermé', NOT (public.get_my_student_status()->>'open')::bool;
INSERT INTO r2(name, ok) SELECT 'groupe désactivé : pas de retour', NOT public.submit_student_feedback(4::smallint, 4::smallint, 'oui', NULL);
RESET ROLE;
SET ROLE authenticated; SET request.jwt.claim.sub = 'f0000000-0000-0000-0000-000000000002';
INSERT INTO s2 SELECT 5, public.spend_ai('chat_turn');
INSERT INTO r2(name, ok) SELECT 'les autres groupes continuent', (SELECT (j->>'ok')::bool FROM s2 WHERE k = 5);
INSERT INTO r2(name, ok) SELECT 'retour rangé dans son groupe', public.submit_student_feedback(5::smallint, 4::smallint, 'oui', 'Bien pour le TD2.');
RESET ROLE;
INSERT INTO r2(name, ok) SELECT 'retour : groupe gardé', (SELECT group_id = 'a1000000-0000-0000-0000-000000000002' FROM public.student_feedback WHERE comment = 'Bien pour le TD2.');
-- Code de promotion désactivé : ses groupes ferment aussi.
UPDATE public.student_cohorts SET active = false WHERE code = 'DIJON-DEC';
INSERT INTO r2(name, ok) SELECT 'promotion désactivée : ses codes de groupe aussi', public.check_student_signup('DIJON-TD2', 'x2@etu.fr') = 'code';
UPDATE public.student_cohorts SET active = true WHERE code = 'DIJON-DEC';

-- ── Responsables ─────────────────────────────────────────────────
INSERT INTO public.student_cohort_managers (cohort_id, email) VALUES ('44444444-0000-0000-0000-000000000000', 'antoine@iut.fr');
DO $$ BEGIN
  INSERT INTO public.student_cohort_managers (cohort_id, email) VALUES ('44444444-0000-0000-0000-000000000000', 'Antoine@IUT.fr ');
  INSERT INTO r2(name, ok) VALUES ('adresse de responsable normalisée exigée', false);
EXCEPTION WHEN check_violation THEN INSERT INTO r2(name, ok) VALUES ('adresse de responsable normalisée exigée', true); END $$;
SET ROLE authenticated; SET request.jwt.claim.sub = 'f0000000-0000-0000-0000-000000000002';
DO $$ BEGIN
  PERFORM 1 FROM public.student_cohort_managers;
  INSERT INTO r2(name, ok) VALUES ('responsables illisibles par les comptes', false);
EXCEPTION WHEN insufficient_privilege THEN INSERT INTO r2(name, ok) VALUES ('responsables illisibles par les comptes', true); END $$;
DO $$ BEGIN
  PERFORM 1 FROM public.student_groups;
  INSERT INTO r2(name, ok) VALUES ('codes de groupe illisibles par les comptes', false);
EXCEPTION WHEN insufficient_privilege THEN INSERT INTO r2(name, ok) VALUES ('codes de groupe illisibles par les comptes', true); END $$;
RESET ROLE;

-- ── Tableau de bord filtré, sans nom ─────────────────────────────
SET ROLE service_role;
INSERT INTO r2(name, ok) SELECT 'responsable : seulement ses promotions', (
  SELECT jsonb_array_length(d->'cohorts') = 1 AND d->'cohorts'->0->>'code' = 'DIJON-DEC'
    FROM (SELECT public.get_student_dashboard(ARRAY['44444444-0000-0000-0000-000000000000'::uuid]) d) t);
INSERT INTO r2(name, ok) SELECT 'admin : toutes les promotions', (
  SELECT jsonb_array_length(public.get_student_dashboard()->'cohorts') >= 3);
INSERT INTO r2(name, ok) SELECT 'chiffres par groupe', (
  SELECT (g->'stats'->>'students')::int = 1 AND (g->'stats'->>'analyses')::int = 2 AND (g->'stats'->>'feedback')::int = 1
    FROM jsonb_array_elements(public.get_student_dashboard(ARRAY['44444444-0000-0000-0000-000000000000'::uuid])->'cohorts'->0->'groups') g
   WHERE g->>'name' = 'TD2');
INSERT INTO r2(name, ok) SELECT 'commentaire avec son groupe', (
  SELECT public.get_student_dashboard(ARRAY['44444444-0000-0000-0000-000000000000'::uuid])->'cohorts'->0->'comments'->0->>'group' = 'TD2');
INSERT INTO r2(name, ok) SELECT 'aucune adresse d''étudiant dans le tableau de bord', (
  SELECT position('etu.fr' IN public.get_student_dashboard()::text) = 0);
INSERT INTO r2(name, ok) SELECT 'responsables listés pour l''admin', (
  SELECT public.get_student_dashboard(ARRAY['44444444-0000-0000-0000-000000000000'::uuid])->'cohorts'->0->'managers' = '["antoine@iut.fr"]'::jsonb);
RESET ROLE;
DO $$ BEGIN
  SET LOCAL ROLE authenticated;
  PERFORM public.get_student_dashboard(NULL);
  INSERT INTO r2(name, ok) VALUES ('tableau de bord toujours réservé au serveur', false);
EXCEPTION WHEN insufficient_privilege THEN INSERT INTO r2(name, ok) VALUES ('tableau de bord toujours réservé au serveur', true); END $$;

-- ── Purge : les groupes et leurs retours anonymes restent ────────
UPDATE public.student_cohorts SET ends_at = now() - interval '1 second' WHERE code = 'DIJON-DEC';
SET ROLE service_role;
SELECT public.freeze_student_cohort_stats('44444444-0000-0000-0000-000000000000');
RESET ROLE;
DELETE FROM auth.users WHERE id IN ('f0000000-0000-0000-0000-000000000001', 'f0000000-0000-0000-0000-000000000002', 'f0000000-0000-0000-0000-000000000003');
SET ROLE service_role;
INSERT INTO r2(name, ok) SELECT 'purge malgré les groupes', public.mark_student_cohort_purged('44444444-0000-0000-0000-000000000000');
INSERT INTO r2(name, ok) SELECT 'retours par groupe gardés', (
  SELECT (g->'stats'->>'feedback')::int = 1
    FROM jsonb_array_elements(public.get_student_dashboard(ARRAY['44444444-0000-0000-0000-000000000000'::uuid])->'cohorts'->0->'groups') g
   WHERE g->>'name' = 'TD2');
RESET ROLE;

SELECT n, name, ok FROM r2 ORDER BY n;
SELECT count(*) FILTER (WHERE NOT ok OR ok IS NULL) FROM r2;
