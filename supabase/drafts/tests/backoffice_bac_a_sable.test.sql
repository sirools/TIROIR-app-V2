-- Tests de backoffice_bac_a_sable.sql, après espace_etudiant*.sql et leurs
-- tests. Dernière ligne : nombre d'échecs (0 attendu).
CREATE TEMP TABLE r3 (n serial, name text, ok bool);
GRANT ALL ON r3 TO authenticated, service_role, anon; GRANT ALL ON SEQUENCE r3_n_seq TO authenticated, service_role, anon;

UPDATE public.app_settings SET student_space_enabled = true WHERE id = 1;
INSERT INTO public.student_cohorts (id, name, code, active, ends_at, backoffice_sandbox) VALUES
  ('66666666-0000-0000-0000-000000000000', 'Gobelins — atelier', 'GOBELINS-ATELIER', true, now() + interval '1 day', true),
  ('77777777-0000-0000-0000-000000000000', 'Sans bac à sable', 'SANS-BAC', true, now() + interval '1 day', false);

INSERT INTO r3(name, ok) SELECT 'case fausse par défaut',
  (SELECT backoffice_sandbox = false FROM public.student_cohorts WHERE code = 'DIJON-DEC');

INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('b0000000-0000-0000-0000-000000000001', 'etudiant01@atelier.tiroir.invalid', '{"student_cohort_code":"GOBELINS-ATELIER"}'),
  ('b0000000-0000-0000-0000-000000000002', 'x@etu.fr', '{"student_cohort_code":"SANS-BAC"}'),
  ('b0000000-0000-0000-0000-000000000003', 'ordinaire@exemple.fr', '{}');

INSERT INTO r3(name, ok) SELECT 'étudiant d''une promotion cochée : entre',
  public.sandbox_backoffice_access('b0000000-0000-0000-0000-000000000001');
INSERT INTO r3(name, ok) SELECT 'étudiant d''une promotion non cochée : refusé',
  NOT public.sandbox_backoffice_access('b0000000-0000-0000-0000-000000000002');
INSERT INTO r3(name, ok) SELECT 'compte ordinaire : refusé',
  NOT public.sandbox_backoffice_access('b0000000-0000-0000-0000-000000000003');
INSERT INTO r3(name, ok) SELECT 'compte inconnu : refusé',
  NOT public.sandbox_backoffice_access('b0000000-0000-0000-0000-0000000000ff');

UPDATE public.student_cohorts SET active = false WHERE code = 'GOBELINS-ATELIER';
INSERT INTO r3(name, ok) SELECT 'code désactivé : refusé',
  NOT public.sandbox_backoffice_access('b0000000-0000-0000-0000-000000000001');
UPDATE public.student_cohorts SET active = true WHERE code = 'GOBELINS-ATELIER';
UPDATE public.app_settings SET student_space_enabled = false WHERE id = 1;
INSERT INTO r3(name, ok) SELECT 'espace fermé : refusé',
  NOT public.sandbox_backoffice_access('b0000000-0000-0000-0000-000000000001');
UPDATE public.app_settings SET student_space_enabled = true WHERE id = 1;
UPDATE public.student_cohorts SET ends_at = now() - interval '1 second' WHERE code = 'GOBELINS-ATELIER';
INSERT INTO r3(name, ok) SELECT 'promotion terminée : refusé',
  NOT public.sandbox_backoffice_access('b0000000-0000-0000-0000-000000000001');
UPDATE public.student_cohorts SET ends_at = now() + interval '1 day' WHERE code = 'GOBELINS-ATELIER';

-- Données du serveur seulement.
INSERT INTO public.sandbox_settings (user_id, settings) VALUES ('b0000000-0000-0000-0000-000000000001', '{"free_ai_quota_monthly": 12}');
INSERT INTO public.sandbox_email_log (user_id, template, subject, recipient_masked, decision)
  VALUES ('b0000000-0000-0000-0000-000000000001', 'enchere-depassee', 'Sujet', 'e***@atelier.tiroir.invalid', 'drop');

SET ROLE authenticated; SET request.jwt.claim.sub = 'b0000000-0000-0000-0000-000000000001';
DO $$ BEGIN
  PERFORM 1 FROM public.sandbox_settings;
  INSERT INTO r3(name, ok) VALUES ('réglages illisibles par le compte lui-même', false);
EXCEPTION WHEN insufficient_privilege THEN INSERT INTO r3(name, ok) VALUES ('réglages illisibles par le compte lui-même', true); END $$;
DO $$ BEGIN
  PERFORM 1 FROM public.sandbox_email_log;
  INSERT INTO r3(name, ok) VALUES ('journal illisible par le compte lui-même', false);
EXCEPTION WHEN insufficient_privilege THEN INSERT INTO r3(name, ok) VALUES ('journal illisible par le compte lui-même', true); END $$;
DO $$ BEGIN
  PERFORM public.sandbox_backoffice_access('b0000000-0000-0000-0000-000000000001');
  INSERT INTO r3(name, ok) VALUES ('fonction d''accès réservée au serveur', false);
EXCEPTION WHEN insufficient_privilege THEN INSERT INTO r3(name, ok) VALUES ('fonction d''accès réservée au serveur', true); END $$;
DO $$ BEGIN
  UPDATE public.student_cohorts SET backoffice_sandbox = true;
  INSERT INTO r3(name, ok) VALUES ('case non modifiable par un compte', false);
EXCEPTION WHEN insufficient_privilege THEN INSERT INTO r3(name, ok) VALUES ('case non modifiable par un compte', true); END $$;
RESET ROLE;

DO $$ BEGIN
  INSERT INTO public.sandbox_email_log (user_id, template, subject, recipient_masked, decision)
    VALUES ('b0000000-0000-0000-0000-000000000001', 'x', 's', 'm', 'parti');
  INSERT INTO r3(name, ok) VALUES ('décision inconnue refusée', false);
EXCEPTION WHEN check_violation THEN INSERT INTO r3(name, ok) VALUES ('décision inconnue refusée', true); END $$;
DO $$ BEGIN
  INSERT INTO public.sandbox_settings (user_id, settings) VALUES ('b0000000-0000-0000-0000-000000000003', '[1]');
  INSERT INTO r3(name, ok) VALUES ('réglages : un objet JSON seulement', false);
EXCEPTION WHEN check_violation THEN INSERT INTO r3(name, ok) VALUES ('réglages : un objet JSON seulement', true); END $$;

-- Supprimer le compte efface ses réglages et son journal.
DELETE FROM auth.users WHERE id = 'b0000000-0000-0000-0000-000000000001';
INSERT INTO r3(name, ok) SELECT 'compte supprimé : réglages et journal effacés',
  NOT EXISTS (SELECT 1 FROM public.sandbox_settings WHERE user_id = 'b0000000-0000-0000-0000-000000000001')
  AND NOT EXISTS (SELECT 1 FROM public.sandbox_email_log WHERE user_id = 'b0000000-0000-0000-0000-000000000001');

SELECT n, name, ok FROM r3 ORDER BY n;
SELECT count(*) FILTER (WHERE NOT ok OR ok IS NULL) FROM r3;
