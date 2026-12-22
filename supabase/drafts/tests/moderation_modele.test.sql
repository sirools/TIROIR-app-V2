-- Tests de 20261209120000_moderation_modele.sql (après stub_moderation.sql). Dernière ligne : nombre d'échecs (0 attendu).
-- Un compte ne voit plus ses photos bloquées, ne peut pas changer sa propre modération,
-- et ne lit ni la file ni le journal.
CREATE TEMP TABLE r (n serial, name text, ok bool);
GRANT ALL ON r TO authenticated, service_role, anon; GRANT ALL ON SEQUENCE r_n_seq TO authenticated, service_role, anon;

-- Le compte A a un objet avec quatre photos ; le serveur en bloque une, en met une sous scellé, en valide une.
INSERT INTO public.objects (id, user_id) VALUES ('0b000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000000');
INSERT INTO public.object_images (id, object_id, user_id, storage_path) VALUES
  ('1a000000-0000-0000-0000-000000000001', '0b000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000000', 'a/1.jpg'),
  ('1a000000-0000-0000-0000-000000000002', '0b000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000000', 'a/2.jpg'),
  ('1a000000-0000-0000-0000-000000000003', '0b000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000000', 'a/3.jpg'),
  ('1a000000-0000-0000-0000-000000000004', '0b000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000000', 'a/4.jpg');

INSERT INTO r(name, ok) SELECT 'les photos existantes prennent le statut « non vérifiée »',
  (SELECT bool_and(moderation_status = 'unverified' AND moderation_categories = '{}') FROM public.object_images);

SET ROLE service_role;
UPDATE public.object_images SET moderation_status = 'blocked', moderation_categories = '{weapons}', moderation_checked_at = now() WHERE id = '1a000000-0000-0000-0000-000000000002';
UPDATE public.object_images SET moderation_status = 'legal_hold', moderation_categories = '{child_safety}' WHERE id = '1a000000-0000-0000-0000-000000000003';
UPDATE public.object_images SET moderation_status = 'ok', moderation_checked_at = now() WHERE id = '1a000000-0000-0000-0000-000000000004';
RESET ROLE;
INSERT INTO r(name, ok) SELECT 'le serveur (clé service) écrit la décision du filtre',
  (SELECT moderation_status FROM public.object_images WHERE id = '1a000000-0000-0000-0000-000000000002') = 'blocked';

-- Statuts et catégories inconnus refusés.
DO $$ BEGIN
  UPDATE public.object_images SET moderation_status = 'peut-etre' WHERE id = '1a000000-0000-0000-0000-000000000001';
  INSERT INTO r(name, ok) VALUES ('statut inconnu refusé', false);
EXCEPTION WHEN check_violation THEN INSERT INTO r(name, ok) VALUES ('statut inconnu refusé', true); END $$;
DO $$ BEGIN
  UPDATE public.object_images SET moderation_categories = '{tabac}' WHERE id = '1a000000-0000-0000-0000-000000000001';
  INSERT INTO r(name, ok) VALUES ('catégorie inconnue refusée', false);
EXCEPTION WHEN check_violation THEN INSERT INTO r(name, ok) VALUES ('catégorie inconnue refusée', true); END $$;

-- Le compte A ne voit plus ses photos bloquées ou sous scellé.
SET ROLE authenticated; SET request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000000';
INSERT INTO r(name, ok) SELECT 'A voit ses photos « ok » et « non vérifiées »',
  (SELECT array_agg(storage_path ORDER BY storage_path) FROM public.object_images) = '{a/1.jpg,a/4.jpg}';
INSERT INTO r(name, ok) SELECT 'A ne voit pas sa photo bloquée', NOT EXISTS (SELECT 1 FROM public.object_images WHERE id = '1a000000-0000-0000-0000-000000000002');
INSERT INTO r(name, ok) SELECT 'A ne voit pas sa photo sous scellé', NOT EXISTS (SELECT 1 FROM public.object_images WHERE id = '1a000000-0000-0000-0000-000000000003');

-- A ne peut pas se valider lui-même.
UPDATE public.object_images SET moderation_status = 'ok', moderation_categories = '{}' WHERE id = '1a000000-0000-0000-0000-000000000002';
UPDATE public.object_images SET moderation_status = 'ok', position = 7 WHERE id = '1a000000-0000-0000-0000-000000000001';
RESET ROLE;
INSERT INTO r(name, ok) SELECT 'A ne débloque pas sa photo bloquée',
  (SELECT moderation_status FROM public.object_images WHERE id = '1a000000-0000-0000-0000-000000000002') = 'blocked';
INSERT INTO r(name, ok) SELECT 'A ne valide pas sa photo non vérifiée, mais garde ses autres modifications',
  (SELECT moderation_status = 'unverified' AND position = 7 FROM public.object_images WHERE id = '1a000000-0000-0000-0000-000000000001');

-- À l'insertion, les champs de modération reprennent leurs valeurs par défaut.
SET ROLE authenticated; SET request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000000';
INSERT INTO public.object_images (id, object_id, user_id, storage_path, moderation_status, moderation_checked_at)
  VALUES ('1a000000-0000-0000-0000-000000000005', '0b000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000000', 'a/5.jpg', 'ok', now());
INSERT INTO public.ai_drafts (id, user_id) VALUES ('d0000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000000');
INSERT INTO public.ai_draft_images (id, draft_id, user_id, storage_path, moderation_status)
  VALUES ('da000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000000', 'a/drafts/1.jpg', 'ok');
RESET ROLE;
INSERT INTO r(name, ok) SELECT 'une photo ajoutée par le compte arrive « non vérifiée », même s’il écrit « ok »',
  (SELECT moderation_status = 'unverified' AND moderation_checked_at IS NULL FROM public.object_images WHERE id = '1a000000-0000-0000-0000-000000000005');
INSERT INTO r(name, ok) SELECT 'idem pour une photo de brouillon IA',
  (SELECT moderation_status FROM public.ai_draft_images WHERE id = 'da000000-0000-0000-0000-000000000001') = 'unverified';

-- Brouillon bloqué : invisible pour A aussi.
UPDATE public.ai_draft_images SET moderation_status = 'blocked' WHERE id = 'da000000-0000-0000-0000-000000000001';
SET ROLE authenticated; SET request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000000';
INSERT INTO r(name, ok) SELECT 'A ne voit pas sa photo de brouillon bloquée', NOT EXISTS (SELECT 1 FROM public.ai_draft_images);
RESET ROLE;

-- Profil : A ne lève ni son gel ni sa suspension.
UPDATE public.profiles SET moderation_frozen_at = now(), moderation_suspended_at = now() WHERE id = 'aaaaaaaa-0000-0000-0000-000000000000';
SET ROLE authenticated; SET request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000000';
DO $$ BEGIN
  UPDATE public.profiles SET moderation_frozen_at = NULL WHERE id = 'aaaaaaaa-0000-0000-0000-000000000000';
  INSERT INTO r(name, ok) VALUES ('A ne lève pas le gel de son compte', false);
EXCEPTION WHEN insufficient_privilege THEN INSERT INTO r(name, ok) VALUES ('A ne lève pas le gel de son compte', true); END $$;
DO $$ BEGIN
  UPDATE public.profiles SET moderation_suspended_at = NULL WHERE id = 'aaaaaaaa-0000-0000-0000-000000000000';
  INSERT INTO r(name, ok) VALUES ('A ne lève pas sa suspension', false);
EXCEPTION WHEN insufficient_privilege THEN INSERT INTO r(name, ok) VALUES ('A ne lève pas sa suspension', true); END $$;
RESET ROLE;

-- Lien désactivé par un admin : le propriétaire ne le rouvre pas.
INSERT INTO public.share_links (id, user_id, token, object_ids) VALUES
  ('5a000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000000', 'tokmodaa', '{}');
UPDATE public.share_links SET disabled_at = now(), disabled_by = 'bbbbbbbb-0000-0000-0000-000000000000' WHERE token = 'tokmodaa';
SET ROLE authenticated; SET request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000000';
UPDATE public.share_links SET disabled_at = NULL, disabled_by = NULL, title = 'rouvert ?' WHERE token = 'tokmodaa';
INSERT INTO public.share_links (user_id, token, object_ids, disabled_at) VALUES ('aaaaaaaa-0000-0000-0000-000000000000', 'tokmod02', '{}', now());
RESET ROLE;
INSERT INTO r(name, ok) SELECT 'un lien désactivé par un admin le reste, même si le propriétaire le modifie',
  (SELECT disabled_at IS NOT NULL AND title = 'rouvert ?' FROM public.share_links WHERE token = 'tokmodaa');
INSERT INTO r(name, ok) SELECT 'le propriétaire ne crée pas de lien déjà « désactivé »',
  (SELECT disabled_at IS NULL FROM public.share_links WHERE token = 'tokmod02');

-- File et journal : serveur seulement.
INSERT INTO r(name, ok) SELECT 'anon : aucun droit sur la file', NOT has_table_privilege('anon', 'public.moderation_cases', 'SELECT,INSERT,UPDATE,DELETE');
INSERT INTO r(name, ok) SELECT 'authenticated : aucun droit sur la file', NOT has_table_privilege('authenticated', 'public.moderation_cases', 'SELECT,INSERT,UPDATE,DELETE');
INSERT INTO r(name, ok) SELECT 'anon : aucun droit sur le journal', NOT has_table_privilege('anon', 'public.moderation_events', 'SELECT,INSERT,UPDATE,DELETE');
INSERT INTO r(name, ok) SELECT 'authenticated : aucun droit sur le journal', NOT has_table_privilege('authenticated', 'public.moderation_events', 'SELECT,INSERT,UPDATE,DELETE');
INSERT INTO r(name, ok) SELECT 'RLS activée sur la file et le journal',
  (SELECT bool_and(relrowsecurity) FROM pg_class WHERE oid IN ('public.moderation_cases'::regclass, 'public.moderation_events'::regclass));

SET ROLE service_role;
INSERT INTO public.moderation_cases (id, kind, user_id, object_image_id, category)
  VALUES ('ca000000-0000-0000-0000-000000000001', 'contestation', 'aaaaaaaa-0000-0000-0000-000000000000', '1a000000-0000-0000-0000-000000000002', 'weapons');
INSERT INTO public.moderation_events (user_id, source, target_type, target_id, case_id, category, decision)
  VALUES ('aaaaaaaa-0000-0000-0000-000000000000', 'contestation', 'object_image', '1a000000-0000-0000-0000-000000000002', 'ca000000-0000-0000-0000-000000000001', 'weapons', 'contest_requested');
RESET ROLE;
INSERT INTO r(name, ok) SELECT 'le serveur ouvre un dossier et l’inscrit au journal', (SELECT count(*) FROM public.moderation_events) = 1;

DO $$ BEGIN
  INSERT INTO public.moderation_cases (kind, user_id, object_image_id) VALUES ('contestation', 'aaaaaaaa-0000-0000-0000-000000000000', '1a000000-0000-0000-0000-000000000002');
  INSERT INTO r(name, ok) VALUES ('une seule contestation par photo', false);
EXCEPTION WHEN unique_violation THEN INSERT INTO r(name, ok) VALUES ('une seule contestation par photo', true); END $$;

DO $$ BEGIN
  INSERT INTO public.moderation_cases (kind) VALUES ('signalement');
  INSERT INTO r(name, ok) VALUES ('un signalement a toujours un motif', false);
EXCEPTION WHEN check_violation THEN INSERT INTO r(name, ok) VALUES ('un signalement a toujours un motif', true); END $$;

DO $$ BEGIN
  INSERT INTO public.moderation_cases (kind, report_reason, report_description) VALUES ('signalement', 'other', repeat('x', 2001));
  INSERT INTO r(name, ok) VALUES ('description de signalement limitée à 2 000 caractères', false);
EXCEPTION WHEN check_violation THEN INSERT INTO r(name, ok) VALUES ('description de signalement limitée à 2 000 caractères', true); END $$;

DO $$ BEGIN
  INSERT INTO public.moderation_cases (kind, status) VALUES ('child_safety', 'closed');
  INSERT INTO r(name, ok) VALUES ('un dossier « contenu pédocriminel » ne se clôt pas sans décision écrite', false);
EXCEPTION WHEN check_violation THEN INSERT INTO r(name, ok) VALUES ('un dossier « contenu pédocriminel » ne se clôt pas sans décision écrite', true); END $$;

DO $$ BEGIN
  INSERT INTO public.moderation_events (source, target_type, decision) VALUES ('auto', 'object_image', 'efface tout');
  INSERT INTO r(name, ok) VALUES ('décision inconnue refusée au journal', false);
EXCEPTION WHEN check_violation THEN INSERT INTO r(name, ok) VALUES ('décision inconnue refusée au journal', true); END $$;

-- Le dossier survit à la suppression de l'objet (aucune clé étrangère vers la photo).
DELETE FROM public.objects WHERE id = '0b000000-0000-0000-0000-00000000000a';
INSERT INTO r(name, ok) SELECT 'le dossier survit à la suppression de l’objet',
  EXISTS (SELECT 1 FROM public.moderation_cases WHERE id = 'ca000000-0000-0000-0000-000000000001');

-- Rejouable : un second passage ne change rien et ne lève pas d'erreur.
\i :modfile
INSERT INTO r(name, ok) SELECT 'rejeu : la file est toujours là', (SELECT count(*) FROM public.moderation_cases) = 1;
INSERT INTO r(name, ok) SELECT 'rejeu : toujours fermé aux comptes', NOT has_table_privilege('authenticated', 'public.moderation_events', 'SELECT');

SELECT n, name, ok FROM r ORDER BY n;
SELECT count(*) FILTER (WHERE NOT ok) FROM r;
