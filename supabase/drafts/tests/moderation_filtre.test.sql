-- Tests de 20261209140000_moderation_filtre.sql. Dernière ligne : nombre d'échecs (0 attendu).
-- Un brouillon dont une photo est bloquée ne devient pas un objet ; sinon le verdict suit les photos.
CREATE TEMP TABLE r (n serial, name text, ok bool);
GRANT ALL ON r TO authenticated, service_role, anon; GRANT ALL ON SEQUENCE r_n_seq TO authenticated, service_role, anon;

-- Deux brouillons du compte A, déjà analysés : l'un a une photo « ok » et une « non vérifiée », l'autre une photo bloquée.
INSERT INTO public.ai_drafts (id, user_id, status, proposed_data) VALUES
  ('d1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000000', 'pending', '{"title":"Lampe"}'),
  ('d1000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000000', 'pending', '{"title":"Pistolet"}');
INSERT INTO public.ai_draft_images (id, draft_id, user_id, storage_path, position, moderation_status, moderation_categories, moderation_checked_at) VALUES
  ('d1a00000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000000', 'a/drafts/1.jpg', 0, 'ok', '{}', now()),
  ('d1a00000-0000-0000-0000-000000000002', 'd1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000000', 'a/drafts/2.jpg', 1, 'unverified', '{}', NULL),
  ('d1a00000-0000-0000-0000-000000000003', 'd1000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000000', 'a/drafts/3.jpg', 0, 'blocked', '{weapons}', now());

SET ROLE authenticated; SET request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000000';
DO $$ BEGIN
  PERFORM public.confirm_draft('d1000000-0000-0000-0000-000000000002');
  INSERT INTO r(name, ok) VALUES ('un brouillon avec une photo bloquée ne devient pas un objet', false);
EXCEPTION WHEN raise_exception THEN
  INSERT INTO r(name, ok) VALUES ('un brouillon avec une photo bloquée ne devient pas un objet', SQLERRM LIKE 'CONTENT_BLOCKED%');
END $$;
SELECT public.confirm_draft('d1000000-0000-0000-0000-000000000001') AS obj \gset
RESET ROLE;

INSERT INTO r(name, ok) SELECT 'aucun objet « Pistolet » créé', NOT EXISTS (SELECT 1 FROM public.objects WHERE title = 'Pistolet');
INSERT INTO r(name, ok) SELECT 'la photo bloquée reste dans le brouillon (pour la contestation)',
  EXISTS (SELECT 1 FROM public.ai_draft_images WHERE id = 'd1a00000-0000-0000-0000-000000000003' AND moderation_status = 'blocked');
INSERT INTO r(name, ok) SELECT 'la photo vérifiée « ok » le reste dans l’objet',
  (SELECT moderation_status = 'ok' AND moderation_checked_at IS NOT NULL FROM public.object_images WHERE object_id = :'obj' AND storage_path = 'a/drafts/1.jpg');
INSERT INTO r(name, ok) SELECT 'la photo « non vérifiée » le reste (elle repartira au filtre)',
  (SELECT moderation_status = 'unverified' AND moderation_checked_at IS NULL FROM public.object_images WHERE object_id = :'obj' AND storage_path = 'a/drafts/2.jpg');

-- Verrou : le chemin en quarantaine ne s'écrit pas depuis le compte.
SET ROLE authenticated; SET request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000000';
UPDATE public.object_images SET moderation_quarantine_path = 'triche' WHERE object_id = :'obj';
INSERT INTO public.object_images (object_id, user_id, storage_path, moderation_quarantine_path)
  VALUES (:'obj', 'aaaaaaaa-0000-0000-0000-000000000000', 'a/3.jpg', 'triche');
RESET ROLE;
INSERT INTO r(name, ok) SELECT 'le compte n’écrit pas le chemin en quarantaine',
  NOT EXISTS (SELECT 1 FROM public.object_images WHERE moderation_quarantine_path = 'triche');

-- Sans coffre ni pg_net (base de test), le déclencheur ne bloque jamais l'ajout.
INSERT INTO r(name, ok) SELECT 'une photo ajoutée par le compte est enregistrée même si le filtre est injoignable',
  EXISTS (SELECT 1 FROM public.object_images WHERE storage_path = 'a/3.jpg' AND moderation_status = 'unverified');
INSERT INTO r(name, ok) SELECT 'le déclencheur ne part que pour une photo « non vérifiée »',
  (SELECT pg_get_triggerdef(oid) LIKE '%WHEN ((new.moderation_status = ''unverified''::text))%' FROM pg_trigger WHERE tgname = 'object_images_moderation_webhook');
INSERT INTO r(name, ok) SELECT 'les comptes ne peuvent pas appeler la fonction d’envoi au filtre',
  NOT has_function_privilege('authenticated', 'public.moderation_request_check()', 'EXECUTE');

-- Rejouable.
\i :filtrefile
INSERT INTO r(name, ok) SELECT 'rejeu : un seul déclencheur d’envoi', (SELECT count(*) = 1 FROM pg_trigger WHERE tgname = 'object_images_moderation_webhook');

SELECT n, name, ok FROM r ORDER BY n;
SELECT count(*) FILTER (WHERE NOT ok) FROM r;
