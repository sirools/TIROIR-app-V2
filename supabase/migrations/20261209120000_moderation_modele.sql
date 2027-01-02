-- ================================================================
-- 20261209120000_moderation_modele.sql
-- Modération des contenus, brique 1 : le modèle de données.
--
-- Rien ici ne bloque encore une photo : le filtre (moderate-image), les
-- règles de partage et la file admin viennent dans les PR suivantes. Cette
-- migration pose seulement les cases où ranger les décisions, et les
-- verrous qui empêchent un compte de les modifier lui-même.
--
-- Additive : des colonnes avec valeur par défaut, deux tables neuves, un
-- bucket privé, des déclencheurs de garde. Les règles de lecture des
-- photos sont resserrées (une photo bloquée disparaît pour son
-- propriétaire), mais aucune photo existante n'est bloquée : toutes
-- prennent le statut « unverified » (jamais vérifiée).
--
-- Statuts d'une photo (moderation_status) :
--   unverified  pas encore vérifiée (photos d'avant le filtre, ou service
--               de modération indisponible) : visible en privé, ni
--               partageable ni vendable une fois la brique 3 en place ;
--   ok          vérifiée, rien à signaler ;
--   blocked     bloquée par le filtre ou par un admin : invisible ;
--   in_review   bloquée, puis contestée : invisible jusqu'à la décision ;
--   legal_hold  soupçon de contenu pédocriminel : invisible, conservée
--               hors d'accès, en attente de décision légale. Jamais
--               supprimée automatiquement, jamais contestable.
--
-- Catégories (moderation_categories) : nudity, weapons, drugs,
-- violent_extremism, child_safety. Les seuils de détection ne sont pas ici
-- (dépôt public) : ils restent dans les variables d'environnement du filtre.
--
-- Rejouable : IF NOT EXISTS, DROP … IF EXISTS avant chaque CREATE.
-- ================================================================


-- ---------------------------------------------------------------
-- 1. Statut de modération sur les photos (objets et brouillons IA)
-- ---------------------------------------------------------------

ALTER TABLE public.object_images
  ADD COLUMN IF NOT EXISTS moderation_status      text        NOT NULL DEFAULT 'unverified',
  ADD COLUMN IF NOT EXISTS moderation_categories  text[]      NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS moderation_checked_at  timestamptz NULL,
  ADD COLUMN IF NOT EXISTS moderation_contested_at timestamptz NULL;

ALTER TABLE public.ai_draft_images
  ADD COLUMN IF NOT EXISTS moderation_status      text        NOT NULL DEFAULT 'unverified',
  ADD COLUMN IF NOT EXISTS moderation_categories  text[]      NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS moderation_checked_at  timestamptz NULL,
  ADD COLUMN IF NOT EXISTS moderation_contested_at timestamptz NULL;

ALTER TABLE public.object_images   DROP CONSTRAINT IF EXISTS object_images_moderation_status_check;
ALTER TABLE public.object_images   ADD  CONSTRAINT object_images_moderation_status_check
  CHECK (moderation_status IN ('unverified', 'ok', 'blocked', 'in_review', 'legal_hold'));
ALTER TABLE public.object_images   DROP CONSTRAINT IF EXISTS object_images_moderation_categories_check;
ALTER TABLE public.object_images   ADD  CONSTRAINT object_images_moderation_categories_check
  CHECK (moderation_categories <@ ARRAY['nudity', 'weapons', 'drugs', 'violent_extremism', 'child_safety']::text[]);

ALTER TABLE public.ai_draft_images DROP CONSTRAINT IF EXISTS ai_draft_images_moderation_status_check;
ALTER TABLE public.ai_draft_images ADD  CONSTRAINT ai_draft_images_moderation_status_check
  CHECK (moderation_status IN ('unverified', 'ok', 'blocked', 'in_review', 'legal_hold'));
ALTER TABLE public.ai_draft_images DROP CONSTRAINT IF EXISTS ai_draft_images_moderation_categories_check;
ALTER TABLE public.ai_draft_images ADD  CONSTRAINT ai_draft_images_moderation_categories_check
  CHECK (moderation_categories <@ ARRAY['nudity', 'weapons', 'drugs', 'violent_extremism', 'child_safety']::text[]);

-- La file admin cherche les photos contestées ; la purge, les photos bloquées.
CREATE INDEX IF NOT EXISTS object_images_moderation_idx
  ON public.object_images (moderation_status, moderation_checked_at)
  WHERE moderation_status <> 'ok';
CREATE INDEX IF NOT EXISTS ai_draft_images_moderation_idx
  ON public.ai_draft_images (moderation_status, moderation_checked_at)
  WHERE moderation_status <> 'ok';


-- ---------------------------------------------------------------
-- 2. Une photo bloquée disparaît pour son propriétaire
-- ---------------------------------------------------------------
-- Il ne voit plus que ses photos « ok » et « unverified ». Le message de
-- blocage et le bouton de contestation passeront par le serveur (brique 2),
-- qui lit avec la clé service et ne renvoie jamais le fichier.

DROP POLICY IF EXISTS "object_images: select own" ON public.object_images;
CREATE POLICY "object_images: select own" ON public.object_images
  FOR SELECT USING (
    (SELECT auth.uid()) = user_id
    AND moderation_status IN ('unverified', 'ok')
  );

DROP POLICY IF EXISTS "ai_draft_images: select own" ON public.ai_draft_images;
CREATE POLICY "ai_draft_images: select own" ON public.ai_draft_images
  FOR SELECT USING (
    (SELECT auth.uid()) = user_id
    AND moderation_status IN ('unverified', 'ok')
  );


-- ---------------------------------------------------------------
-- 3. Un compte ne décide pas lui-même de sa modération
-- ---------------------------------------------------------------
-- Les règles « update own » et « insert own » bornent les lignes, pas les
-- colonnes : sans ce verrou, un compte pourrait écrire moderation_status =
-- 'ok' sur sa propre photo depuis l'app ou la console du navigateur.
--
-- Pour les rôles du client (anon, authenticated) : à l'insertion, les
-- champs de modération reprennent leurs valeurs par défaut ; à la mise à
-- jour, ils gardent leur valeur d'avant. La clé service et les fonctions
-- SECURITY DEFINER (current_user = leur propriétaire) passent.

CREATE OR REPLACE FUNCTION public.moderation_guard_image()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF current_user NOT IN ('anon', 'authenticated') THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.moderation_status       := 'unverified';
    NEW.moderation_categories   := '{}';
    NEW.moderation_checked_at   := NULL;
    NEW.moderation_contested_at := NULL;
  ELSE
    NEW.moderation_status       := OLD.moderation_status;
    NEW.moderation_categories   := OLD.moderation_categories;
    NEW.moderation_checked_at   := OLD.moderation_checked_at;
    NEW.moderation_contested_at := OLD.moderation_contested_at;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS object_images_moderation_guard ON public.object_images;
CREATE TRIGGER object_images_moderation_guard
  BEFORE INSERT OR UPDATE ON public.object_images
  FOR EACH ROW EXECUTE FUNCTION public.moderation_guard_image();

DROP TRIGGER IF EXISTS ai_draft_images_moderation_guard ON public.ai_draft_images;
CREATE TRIGGER ai_draft_images_moderation_guard
  BEFORE INSERT OR UPDATE ON public.ai_draft_images
  FOR EACH ROW EXECUTE FUNCTION public.moderation_guard_image();


-- ---------------------------------------------------------------
-- 4. Comptes : gel (soupçon grave) et suspension (décision manuelle)
-- ---------------------------------------------------------------
-- Le gel est posé par le filtre en cas de soupçon de contenu
-- pédocriminel ; la suspension, seulement par un admin. Le compte lit ces
-- dates (règle « select own ») mais ne peut pas les écrire : depuis
-- 20260926140000, authenticated n'a le droit d'UPDATE que sur
-- display_name, avatar_path et updated_at.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS moderation_frozen_at    timestamptz NULL,
  ADD COLUMN IF NOT EXISTS moderation_suspended_at timestamptz NULL;


-- ---------------------------------------------------------------
-- 5. Liens de partage et ventes : désactivation par un admin
-- ---------------------------------------------------------------
-- Distincte de l'archivage par le propriétaire (is_archived) : un lien
-- désactivé par un admin ne peut pas être rouvert par son propriétaire.

ALTER TABLE public.share_links
  ADD COLUMN IF NOT EXISTS disabled_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS disabled_by uuid        NULL;

ALTER TABLE public.auctions
  ADD COLUMN IF NOT EXISTS disabled_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS disabled_by uuid        NULL;

-- share_links : la règle « owner can manage » (FOR ALL) laisse le
-- propriétaire écrire toutes les colonnes. Même verrou que pour les photos.
-- (auctions n'a aucune règle RLS : seul le serveur y écrit.)
CREATE OR REPLACE FUNCTION public.moderation_guard_share_link()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF current_user NOT IN ('anon', 'authenticated') THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.disabled_at := NULL;
    NEW.disabled_by := NULL;
  ELSE
    NEW.disabled_at := OLD.disabled_at;
    NEW.disabled_by := OLD.disabled_by;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS share_links_moderation_guard ON public.share_links;
CREATE TRIGGER share_links_moderation_guard
  BEFORE INSERT OR UPDATE ON public.share_links
  FOR EACH ROW EXECUTE FUNCTION public.moderation_guard_share_link();


-- ---------------------------------------------------------------
-- 6. File de modération : ce qu'un humain doit regarder
-- ---------------------------------------------------------------
-- Une ligne par contestation, signalement ou alerte. L'admin ne voit que
-- ces lignes, jamais le contenu complet d'un tiroir.
--
-- Les références aux photos et aux liens ne sont pas des clés étrangères :
-- un dossier doit survivre à la suppression de l'objet ou du lien (un
-- élément en attente de décision légale ne disparaît pas parce que le
-- compte a supprimé son objet). Le fichier lui-même est déplacé dans le
-- bucket moderation-quarantine (quarantine_path).

CREATE TABLE IF NOT EXISTS public.moderation_cases (
  id                 uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at         timestamptz NOT NULL DEFAULT now(),
  kind               text        NOT NULL CHECK (kind IN (
                       'contestation',   -- l'utilisateur demande une vérification
                       'signalement',    -- un visiteur signale une page partagée
                       'alerte',         -- violence extrême, refus du modèle…
                       'recidive',       -- troisième blocage sur un compte
                       'child_safety'    -- soupçon de contenu pédocriminel
                     )),
  status             text        NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed', 'legal_pending')),
  user_id            uuid        NULL,   -- compte dont le contenu est concerné
  object_image_id    uuid        NULL,
  draft_image_id     uuid        NULL,
  share_link_id      uuid        NULL,
  auction_id         uuid        NULL,
  category           text        NULL CHECK (category IS NULL OR category IN (
                       'nudity', 'weapons', 'drugs', 'violent_extremism', 'child_safety')),
  quarantine_path    text        NULL,
  -- Signalement (visiteur, éventuellement sans compte)
  report_reason      text        NULL CHECK (report_reason IS NULL OR report_reason IN (
                       'nudity', 'weapons', 'drugs', 'violent_extremism', 'child_safety', 'scam', 'other')),
  report_description text        NULL CHECK (report_description IS NULL OR char_length(report_description) <= 2000),
  reporter_email     text        NULL CHECK (reporter_email IS NULL OR char_length(reporter_email) <= 254),
  ip_hash            text        NULL,
  -- Décision
  closed_at          timestamptz NULL,
  closed_by          uuid        NULL,
  decision           text        NULL CHECK (decision IS NULL OR char_length(decision) <= 64),
  CHECK (kind <> 'signalement' OR report_reason IS NOT NULL),
  CHECK (kind <> 'child_safety' OR status <> 'closed' OR decision IS NOT NULL)
);

-- Une seule contestation par photo.
CREATE UNIQUE INDEX IF NOT EXISTS moderation_cases_one_contest_object_image
  ON public.moderation_cases (object_image_id) WHERE kind = 'contestation' AND object_image_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS moderation_cases_one_contest_draft_image
  ON public.moderation_cases (draft_image_id) WHERE kind = 'contestation' AND draft_image_id IS NOT NULL;
-- La file : du plus récent au plus ancien, les dossiers ouverts d'abord.
CREATE INDEX IF NOT EXISTS moderation_cases_queue_idx
  ON public.moderation_cases (status, created_at DESC);
CREATE INDEX IF NOT EXISTS moderation_cases_user_idx
  ON public.moderation_cases (user_id, created_at DESC);
-- Limitation de débit des signalements (par IP, par lien).
CREATE INDEX IF NOT EXISTS moderation_cases_reports_ip_idx
  ON public.moderation_cases (ip_hash, created_at DESC) WHERE kind = 'signalement';
CREATE INDEX IF NOT EXISTS moderation_cases_reports_link_idx
  ON public.moderation_cases (share_link_id, created_at DESC) WHERE kind = 'signalement';


-- ---------------------------------------------------------------
-- 7. Journal des décisions
-- ---------------------------------------------------------------
-- Chaque décision, automatique ou humaine, avec son auteur et sa date.
-- actor_id NULL = le filtre automatique. Durée de conservation : réglée
-- par MODERATION_EVENTS_RETENTION_DAYS (purge dans une PR suivante), sauf
-- pour les lignes liées à un dossier en attente de décision légale.

CREATE TABLE IF NOT EXISTS public.moderation_events (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at  timestamptz NOT NULL DEFAULT now(),
  user_id     uuid        NULL,   -- compte dont le contenu est concerné
  actor_id    uuid        NULL,   -- admin auteur de la décision ; NULL = automatique
  source      text        NOT NULL CHECK (source IN ('auto', 'contestation', 'signalement', 'admin', 'retroactif')),
  target_type text        NOT NULL CHECK (target_type IN ('object_image', 'draft_image', 'share_link', 'auction', 'account', 'case')),
  target_id   uuid        NULL,
  case_id     uuid        NULL REFERENCES public.moderation_cases (id) ON DELETE SET NULL,
  category    text        NULL CHECK (category IS NULL OR category IN (
                'nudity', 'weapons', 'drugs', 'violent_extremism', 'child_safety')),
  decision    text        NOT NULL CHECK (decision IN (
                'ok', 'blocked', 'unverified', 'legal_hold',
                'contest_requested', 'contest_accepted', 'block_confirmed',
                'content_removed', 'link_disabled', 'link_enabled',
                'account_frozen', 'account_suspended', 'account_unsuspended',
                'alert', 'report_received', 'report_dismissed', 'case_closed')),
  note        text        NULL CHECK (note IS NULL OR char_length(note) <= 1000)
);

CREATE INDEX IF NOT EXISTS moderation_events_user_idx   ON public.moderation_events (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS moderation_events_target_idx ON public.moderation_events (target_type, target_id);
CREATE INDEX IF NOT EXISTS moderation_events_case_idx   ON public.moderation_events (case_id);
CREATE INDEX IF NOT EXISTS moderation_events_created_idx ON public.moderation_events (created_at);


-- ---------------------------------------------------------------
-- 8. Ces deux tables ne sont lues et écrites que par le serveur
-- ---------------------------------------------------------------
-- RLS activée sans aucune règle, et aucun droit pour les rôles du client :
-- ni un compte ni un visiteur ne lit la file ou le journal. Le site les
-- atteint avec la clé service, derrière requireAdminApi.

ALTER TABLE public.moderation_cases  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.moderation_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.moderation_cases  FROM anon, authenticated;
REVOKE ALL ON public.moderation_events FROM anon, authenticated;
GRANT ALL ON public.moderation_cases  TO service_role;
GRANT ALL ON public.moderation_events TO service_role;

COMMENT ON TABLE public.moderation_cases IS
  'File de modération : contestations, signalements, alertes. Serveur seulement (clé service). Voir docs/moderation-conformite.md.';
COMMENT ON TABLE public.moderation_events IS
  'Journal des décisions de modération (auto ou admin), avec auteur et date. Serveur seulement (clé service).';


-- ---------------------------------------------------------------
-- 9. Quarantaine : les fichiers bloqués, hors d'accès
-- ---------------------------------------------------------------
-- Bucket privé sans aucune règle : seuls le serveur (clé service) et
-- l'admin, à travers le serveur, y accèdent. Une photo bloquée y est
-- déplacée depuis object-images le temps d'une contestation, puis
-- supprimée (MODERATION_BLOCKED_RETENTION_DAYS) — sauf en attente de
-- décision légale.

DO $$
BEGIN
  IF to_regclass('storage.buckets') IS NOT NULL THEN
    INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    VALUES ('moderation-quarantine', 'moderation-quarantine', false, 10485760,
            ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/heic'])
    ON CONFLICT (id) DO NOTHING;
  END IF;
END $$;
