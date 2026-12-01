-- ================================================================
-- espace_etudiant.sql — BROUILLON (01/12/2026), à n'appliquer qu'avec
-- l'accord de Clément. Additif et rejouable : aucune donnée existante
-- modifiée, aucun prix, abonnement ni paiement touché.
--
-- Un espace de test pour une promotion d'étudiants (première visée :
-- DUT informatique de Dijon, ~150 étudiants), entré par un code, sans
-- paiement, avec un usage de l'IA plafonné. Page : tiroir.app/etudiants ;
-- tableau de bord : backoffice.tiroir.app/admin/etudiants.
--
-- Ce que ça pose :
--   1. un interrupteur général, app_settings.student_space_enabled, FAUX par
--      défaut : tant qu'il est faux, aucune inscription, aucune dépense IA
--      étudiante ;
--   2. les promotions (student_cohorts) : code, actif ou non, date de fin,
--      quota par étudiant, plafond global en centimes ;
--   3. le marquage des comptes : profiles.student_cohort_id. Un compte
--      marqué est un compte de test ; tout ce qu'il crée l'est aussi.
--      Le compte ne peut pas l'effacer (droits de colonne du 26/09/2026) ;
--   4. la dépense IA : spend_ai garde son contrat ; un compte étudiant
--      passe par le compteur de sa promotion, JAMAIS par le quota du plan ni
--      par les crédits. Quota atteint : refus, rien n'est débité ;
--   5. l'isolement : un compte étudiant ne peut ni partager, ni vendre, ni
--      mettre aux enchères, ni écrire dans la messagerie, ni recevoir les
--      e-mails de relance. La lecture était déjà réservée au propriétaire ;
--   6. le retour en fin de parcours (student_feedback), gardé sans lien
--      avec l'adresse une fois la promotion purgée ;
--   7. la fermeture : passée la date de fin, l'accès est fermé à l'instant
--      même ; la purge (comptes, objets, photos) est faite chaque nuit par
--      /api/cron/etudiants, ou à la main depuis le tableau de bord.
--
-- Après application : redéployer les fonctions IA pour que leur message de
-- refus parle aux étudiants (supabase/functions/_shared/aiSpend.ts). Sans
-- redéploiement, le refus a lieu quand même, avec le message générique.
-- Tests : tests/espace_etudiant.test.sql (tests/run.sh).
-- ================================================================

-- ── 1. Interrupteur général ──────────────────────────────────────
ALTER TABLE public.app_settings
  ADD COLUMN IF NOT EXISTS student_space_enabled BOOLEAN NOT NULL DEFAULT false;
COMMENT ON COLUMN public.app_settings.student_space_enabled IS
  'Espace étudiant ouvert (inscriptions et IA des comptes étudiants). Faux par défaut.';

-- ── 2. Promotions ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.student_cohorts (
  id                    UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  name                  TEXT        NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  -- Majuscules, chiffres et tirets : se dicte en amphi, se tape sur un téléphone.
  code                  TEXT        NOT NULL UNIQUE CHECK (code ~ '^[A-Z0-9-]{4,32}$'),
  active                BOOLEAN     NOT NULL DEFAULT false,
  ends_at               TIMESTAMPTZ NOT NULL,
  analyses_per_student  INTEGER     NOT NULL DEFAULT 30 CHECK (analyses_per_student BETWEEN 1 AND 500),
  estimates_per_student INTEGER     NOT NULL DEFAULT 12 CHECK (estimates_per_student BETWEEN 0 AND 200),
  -- Plafond global de la promotion, en centimes d'euro (estimation
  -- prudente du coût réel, voir student_spend_cents).
  budget_cents          INTEGER     NOT NULL DEFAULT 20000 CHECK (budget_cents BETWEEN 1 AND 1000000),
  max_students          INTEGER     NOT NULL DEFAULT 200 CHECK (max_students BETWEEN 1 AND 2000),
  -- Lien de la campagne Ulule en fin de parcours : non par défaut.
  show_ulule            BOOLEAN     NOT NULL DEFAULT false,
  purged_at             TIMESTAMPTZ NULL,
  -- Chiffres figés au moment de la purge : le tableau de bord les garde
  -- quand les comptes, et donc leurs dépenses, ont disparu.
  final_stats           JSONB       NULL,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.student_cohorts ENABLE ROW LEVEL SECURITY;
-- Aucune règle : seuls le serveur (clé service) et les fonctions
-- SECURITY DEFINER ci-dessous la lisent. Un étudiant ne voit jamais un code.
REVOKE ALL ON public.student_cohorts FROM PUBLIC, anon, authenticated;
COMMENT ON TABLE public.student_cohorts IS
  'Promotions de l''espace étudiant : code d''entrée, date de fin, quotas IA (supabase/drafts/espace_etudiant.sql).';

-- ── 3. Marquage des comptes ──────────────────────────────────────
-- RESTRICT : supprimer une promotion qui a encore des comptes rendrait ces
-- comptes ordinaires, avec le quota du gratuit. On purge d'abord.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS student_cohort_id UUID NULL REFERENCES public.student_cohorts(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS profiles_student_cohort_idx
  ON public.profiles (student_cohort_id) WHERE student_cohort_id IS NOT NULL;
COMMENT ON COLUMN public.profiles.student_cohort_id IS
  'Compte de l''espace étudiant (données de test, supprimées à la fin de la promotion). Non modifiable par le compte.';

CREATE OR REPLACE FUNCTION public.student_cohort_of(p_uid UUID)
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT student_cohort_id FROM public.profiles WHERE id = p_uid;
$$;
REVOKE EXECUTE ON FUNCTION public.student_cohort_of(UUID) FROM PUBLIC, anon, authenticated;

-- La promotion est-elle ouverte à cet instant ? Interrupteur général,
-- promotion active, date de fin pas atteinte, pas purgée.
CREATE OR REPLACE FUNCTION public.student_cohort_open(p_cohort UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT COALESCE((SELECT student_space_enabled FROM public.app_settings WHERE id = 1), false)
     AND EXISTS (
       SELECT 1 FROM public.student_cohorts c
        WHERE c.id = p_cohort AND c.active AND c.ends_at > now() AND c.purged_at IS NULL
     );
$$;
REVOKE EXECUTE ON FUNCTION public.student_cohort_open(UUID) FROM PUBLIC, anon, authenticated;

-- ── Inscription : vérifier un code avant d'envoyer l'e-mail ──────
-- Appelée par /api/etudiants/verifier (clé service). Renvoie :
--   'ok'      code valable, adresse libre ;
--   'deja'    adresse déjà inscrite dans cette promotion (reconnexion) ;
--   'code'    code inconnu ou désactivé (on ne dit pas lequel) ;
--   'ferme'   espace fermé ou promotion terminée ;
--   'complet' promotion pleine ;
--   'compte'  l'adresse a déjà un compte Tiroir hors de cette promotion.
CREATE OR REPLACE FUNCTION public.check_student_signup(p_code TEXT, p_email TEXT)
RETURNS TEXT
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  c      public.student_cohorts%ROWTYPE;
  v_user UUID;
  v_of   UUID;
BEGIN
  SELECT * INTO c FROM public.student_cohorts WHERE code = upper(btrim(COALESCE(p_code, '')));
  IF c.id IS NULL OR NOT c.active THEN RETURN 'code'; END IF;
  IF NOT public.student_cohort_open(c.id) THEN RETURN 'ferme'; END IF;

  SELECT u.id INTO v_user FROM auth.users u WHERE lower(u.email) = lower(btrim(COALESCE(p_email, '')));
  IF v_user IS NOT NULL THEN
    v_of := public.student_cohort_of(v_user);
    RETURN CASE WHEN v_of = c.id THEN 'deja' ELSE 'compte' END;
  END IF;

  IF (SELECT count(*) FROM public.profiles WHERE student_cohort_id = c.id) >= c.max_students THEN
    RETURN 'complet';
  END IF;
  RETURN 'ok';
END;
$$;
REVOKE EXECUTE ON FUNCTION public.check_student_signup(TEXT, TEXT) FROM PUBLIC, anon, authenticated;

-- ── Inscription : rattacher le compte à sa promotion ─────────────
-- Le site crée le compte (lien de connexion par e-mail) avec le code dans
-- user_metadata.student_cohort_code. Le code est revérifié ICI, au moment
-- où le compte naît : c'est la seule vérification qui compte. Code refusé :
-- le compte n'est pas créé du tout.
-- Le déclencheur s'appelle on_auth_user_created_student : Postgres déclenche
-- par ordre alphabétique, il passe donc après on_auth_user_created
-- (handle_new_user), qui a créé le profil.
CREATE OR REPLACE FUNCTION public.attach_student_cohort()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_code TEXT := upper(btrim(COALESCE(NEW.raw_user_meta_data->>'student_cohort_code', '')));
  c      public.student_cohorts%ROWTYPE;
BEGIN
  IF v_code = '' THEN RETURN NEW; END IF;

  -- Verrou sur la promotion : deux inscriptions simultanées ne dépassent
  -- pas max_students.
  SELECT * INTO c FROM public.student_cohorts WHERE code = v_code FOR UPDATE;
  IF c.id IS NULL OR NOT public.student_cohort_open(c.id) THEN
    RAISE EXCEPTION 'STUDENT_CODE_REFUSED' USING ERRCODE = '42501';
  END IF;
  IF (SELECT count(*) FROM public.profiles WHERE student_cohort_id = c.id) >= c.max_students THEN
    RAISE EXCEPTION 'STUDENT_COHORT_FULL' USING ERRCODE = '42501';
  END IF;

  UPDATE public.profiles SET student_cohort_id = c.id WHERE id = NEW.id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'STUDENT_PROFILE_MISSING';
  END IF;

  -- Pas d'e-mail de relance ni de marketing : l'adresse n'a été donnée que
  -- pour l'espace étudiant.
  INSERT INTO public.email_preferences (user_id, unsubscribed_at)
  VALUES (NEW.id, now())
  ON CONFLICT (user_id) DO UPDATE
    SET unsubscribed_at = COALESCE(public.email_preferences.unsubscribed_at, now());
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.attach_student_cohort() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS on_auth_user_created_student ON auth.users;
CREATE TRIGGER on_auth_user_created_student
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.attach_student_cohort();

-- ── 4. Dépense IA ────────────────────────────────────────────────
ALTER TABLE public.ai_spends
  ADD COLUMN IF NOT EXISTS cohort_id  UUID    NULL REFERENCES public.student_cohorts(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS cost_cents INTEGER NULL CHECK (cost_cents IS NULL OR cost_cents >= 0);
CREATE INDEX IF NOT EXISTS ai_spends_cohort_idx ON public.ai_spends (cohort_id) WHERE cohort_id IS NOT NULL;

-- source accepte 'student'. La contrainte d'origine n'a pas de nom choisi :
-- on la retrouve par sa définition, puis on la remplace.
DO $$
DECLARE v_name TEXT;
BEGIN
  SELECT conname INTO v_name FROM pg_constraint
   WHERE conrelid = 'public.ai_spends'::regclass AND contype = 'c'
     AND pg_get_constraintdef(oid) LIKE '%source%' AND pg_get_constraintdef(oid) NOT LIKE '%student%';
  IF v_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.ai_spends DROP CONSTRAINT %I', v_name);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.ai_spends'::regclass AND conname = 'ai_spends_source_valid') THEN
    ALTER TABLE public.ai_spends
      ADD CONSTRAINT ai_spends_source_valid CHECK (source IN ('quota', 'credits', 'student'));
  END IF;
END $$;

-- Coût estimé d'une dépense étudiante, en centimes, volontairement haut
-- (strategie/torix-et-tiroir.md, section 3) : une unité d'analyse 1 c
-- (Haiku : 0,15 à 0,74 c mesurés), une estimation avec recherche web 10 c
-- (5 à 10 c estimés, jamais mesurés). Le plafond global se dépasse donc
-- plus tard en réalité que sur le papier, jamais l'inverse.
CREATE OR REPLACE FUNCTION public.student_spend_cents(p_kind TEXT, p_units INTEGER)
RETURNS INTEGER
LANGUAGE sql
IMMUTABLE
SET search_path = pg_catalog
AS $$
  SELECT CASE p_kind WHEN 'analysis' THEN GREATEST(1, p_units) WHEN 'estimate' THEN 10 END;
$$;

-- Dépense d'un compte étudiant. Interne : appelée par spend_ai seulement.
-- Ne touche ni au quota du plan, ni aux crédits.
CREATE OR REPLACE FUNCTION public.spend_ai_student(
  p_uid UUID, p_cohort UUID, p_feature TEXT, p_kind TEXT, p_units INTEGER
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  c        public.student_cohorts%ROWTYPE;
  v_used   INTEGER;
  v_quota  INTEGER;
  v_spent  INTEGER;
  v_cents  INTEGER;
  v_id     UUID;
BEGIN
  -- Toute la promotion en file : le plafond global ne se dépasse pas à
  -- deux. 150 comptes, quelques appels par minute : sans effet sensible.
  PERFORM pg_advisory_xact_lock(hashtext('student_cohort:' || p_cohort::TEXT));

  IF NOT public.student_cohort_open(p_cohort) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'STUDENT_CLOSED');
  END IF;
  -- Retouche et vignettes générées : hors du TP, et les plus chères.
  IF p_kind NOT IN ('analysis', 'estimate') THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'STUDENT_NOT_INCLUDED');
  END IF;

  SELECT * INTO c FROM public.student_cohorts WHERE id = p_cohort;
  v_quota := CASE p_kind WHEN 'analysis' THEN c.analyses_per_student ELSE c.estimates_per_student END;
  SELECT COALESCE(sum(units), 0) INTO v_used FROM public.ai_spends
   WHERE user_id = p_uid AND source = 'student' AND kind = p_kind AND refunded_at IS NULL;
  IF v_used + p_units > v_quota THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'STUDENT_QUOTA', 'kind', p_kind, 'used', v_used, 'quota', v_quota);
  END IF;

  v_cents := public.student_spend_cents(p_kind, p_units);
  SELECT COALESCE(sum(cost_cents), 0) INTO v_spent FROM public.ai_spends
   WHERE cohort_id = p_cohort AND source = 'student' AND refunded_at IS NULL;
  IF v_spent + v_cents > c.budget_cents THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'STUDENT_BUDGET');
  END IF;

  INSERT INTO public.ai_spends (user_id, feature, kind, source, units, cohort_id, cost_cents)
  VALUES (p_uid, p_feature, p_kind, 'student', p_units, p_cohort, v_cents)
  RETURNING id INTO v_id;
  RETURN jsonb_build_object('ok', true, 'source', 'student', 'spend_id', v_id, 'kind', p_kind, 'units', p_units);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.spend_ai_student(UUID, UUID, TEXT, TEXT, INTEGER) FROM PUBLIC, anon, authenticated;

-- spend_ai : version du 08/11/2026 (20261108143238_ai_credits_spend.sql),
-- reprise mot pour mot, avec la seule branche étudiante en tête.
CREATE OR REPLACE FUNCTION public.spend_ai(p_feature TEXT, p_units INTEGER DEFAULT 1)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, extensions
AS $$
DECLARE
  v_uid    UUID := auth.uid();
  v_kind   TEXT := public.ai_feature_kind(p_feature);
  v_units  INTEGER;
  v_quota  TEXT;
  v_ok     BOOLEAN;
  v_cost   INTEGER;
  v_ledger UUID;
  v_id     UUID;
  v_cohort UUID;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentification requise'; END IF;
  IF v_kind IS NULL THEN RAISE EXCEPTION 'Fonction IA inconnue : %', p_feature; END IF;
  v_units := CASE WHEN v_kind = 'analysis' THEN GREATEST(1, LEAST(100, COALESCE(p_units, 1))) ELSE 1 END;

  -- 0. Compte étudiant : le compteur de sa promotion, et rien d'autre.
  v_cohort := public.student_cohort_of(v_uid);
  IF v_cohort IS NOT NULL THEN
    RETURN public.spend_ai_student(v_uid, v_cohort, p_feature, v_kind, v_units);
  END IF;

  -- 1. Le quota du mois.
  IF v_kind = 'analysis' THEN
    v_ok := public.consume_ai_quota(v_units);
    v_quota := CASE WHEN v_ok THEN 'OK' ELSE 'QUOTA_EXCEEDED' END;
  ELSIF v_kind = 'photo' THEN
    v_quota := public.check_and_increment_photo_enhance_quota();
  ELSE
    v_quota := public.check_and_increment_value_estimate_quota();
  END IF;

  IF v_quota = 'OK' THEN
    INSERT INTO public.ai_spends (user_id, feature, kind, source, units)
    VALUES (v_uid, p_feature, v_kind, 'quota', v_units) RETURNING id INTO v_id;
    RETURN jsonb_build_object('ok', true, 'source', 'quota', 'spend_id', v_id, 'kind', v_kind, 'units', v_units);
  END IF;

  -- 2. Les crédits achetés (y compris pour un compte gratuit, à qui la
  --    retouche photo était jusqu'ici fermée).
  v_cost := public.ai_credit_cost(v_kind, v_units);
  v_ledger := public.consume_ai_credits(v_cost, p_feature);
  IF v_ledger IS NOT NULL THEN
    INSERT INTO public.ai_spends (user_id, feature, kind, source, units, ledger_id)
    VALUES (v_uid, p_feature, v_kind, 'credits', v_cost, v_ledger) RETURNING id INTO v_id;
    RETURN jsonb_build_object('ok', true, 'source', 'credits', 'spend_id', v_id, 'kind', v_kind, 'units', v_cost);
  END IF;

  -- 3. Refus.
  RETURN jsonb_build_object(
    'ok', false,
    'reason', CASE WHEN v_quota = 'NOT_PREMIUM' THEN 'NOT_PREMIUM' ELSE 'QUOTA_EXCEEDED' END,
    'credits', public.ai_credit_balance(v_uid),
    'cost', v_cost
  );
END;
$$;
REVOKE EXECUTE ON FUNCTION public.spend_ai(TEXT, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.spend_ai(TEXT, INTEGER) TO authenticated;

-- refund_ai_spend : version du 08/11/2026, reprise mot pour mot ; une
-- dépense étudiante se rend en la marquant, sans toucher aux compteurs du
-- plan (elle ne les avait pas touchés).
CREATE OR REPLACE FUNCTION public.refund_ai_spend(p_spend_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, extensions
AS $$
DECLARE
  v_row public.ai_spends%ROWTYPE;
BEGIN
  UPDATE public.ai_spends SET refunded_at = now()
   WHERE id = p_spend_id AND refunded_at IS NULL
  RETURNING * INTO v_row;
  IF v_row.id IS NULL THEN RETURN FALSE; END IF;

  IF v_row.source = 'student' THEN
    NULL;
  ELSIF v_row.source = 'credits' THEN
    INSERT INTO public.ai_credit_ledger (user_id, delta, reason, ref)
    VALUES (v_row.user_id, v_row.units, 'refund', v_row.ledger_id::TEXT)
    ON CONFLICT DO NOTHING;
  ELSIF v_row.kind = 'analysis' THEN
    UPDATE public.profiles SET ai_analyses_used = GREATEST(0, ai_analyses_used - v_row.units) WHERE id = v_row.user_id;
  ELSIF v_row.kind = 'photo' THEN
    UPDATE public.profiles SET photo_enhance_used = GREATEST(0, photo_enhance_used - 1) WHERE id = v_row.user_id;
  ELSE
    UPDATE public.profiles SET value_estimate_used = GREATEST(0, value_estimate_used - 1) WHERE id = v_row.user_id;
  END IF;
  RETURN TRUE;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.refund_ai_spend(UUID) FROM PUBLIC, anon, authenticated;

-- ── 5. Isolement ─────────────────────────────────────────────────
-- Un compte étudiant ne fait rien sortir de son bac à sable. Déclencheurs
-- plutôt que règles de lecture : ils valent aussi pour le serveur (clé
-- service), qui crée les partages et les enchères.
CREATE OR REPLACE FUNCTION public.refuse_student_sandbox_exit()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NEW.user_id IS NOT NULL AND public.student_cohort_of(NEW.user_id) IS NOT NULL THEN
    RAISE EXCEPTION 'STUDENT_SANDBOX: un compte de l''espace étudiant ne partage ni ne vend rien'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.refuse_student_sandbox_exit() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS student_sandbox ON public.share_links;
CREATE TRIGGER student_sandbox BEFORE INSERT ON public.share_links
  FOR EACH ROW EXECUTE FUNCTION public.refuse_student_sandbox_exit();
DROP TRIGGER IF EXISTS student_sandbox ON public.auctions;
CREATE TRIGGER student_sandbox BEFORE INSERT ON public.auctions
  FOR EACH ROW EXECUTE FUNCTION public.refuse_student_sandbox_exit();
DROP TRIGGER IF EXISTS student_sandbox ON public.thread_participants;
CREATE TRIGGER student_sandbox BEFORE INSERT ON public.thread_participants
  FOR EACH ROW EXECUTE FUNCTION public.refuse_student_sandbox_exit();
-- Mise en vente : listed_at posé.
DROP TRIGGER IF EXISTS student_sandbox ON public.objects;
CREATE TRIGGER student_sandbox BEFORE INSERT OR UPDATE OF listed_at ON public.objects
  FOR EACH ROW WHEN (NEW.listed_at IS NOT NULL)
  EXECUTE FUNCTION public.refuse_student_sandbox_exit();

-- ── 6. Retours ───────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.student_feedback (
  id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  cohort_id  UUID        NOT NULL REFERENCES public.student_cohorts(id) ON DELETE CASCADE,
  -- SET NULL : à la purge, le retour reste, sans lien avec l'adresse.
  user_id    UUID        NULL UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
  ease       SMALLINT    NOT NULL CHECK (ease BETWEEN 1 AND 5),
  accuracy   SMALLINT    NOT NULL CHECK (accuracy BETWEEN 1 AND 5),
  would_use  TEXT        NOT NULL CHECK (would_use IN ('oui', 'peut-etre', 'non')),
  comment    TEXT        NULL CHECK (comment IS NULL OR char_length(comment) <= 2000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS student_feedback_cohort_idx ON public.student_feedback (cohort_id, created_at DESC);
ALTER TABLE public.student_feedback ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.student_feedback FROM PUBLIC, anon, authenticated;

-- Un retour par compte, tant que la promotion est ouverte. Renvoie faux
-- si le compte n'est pas étudiant ou si la promotion est fermée.
CREATE OR REPLACE FUNCTION public.submit_student_feedback(
  p_ease SMALLINT, p_accuracy SMALLINT, p_would_use TEXT, p_comment TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_uid    UUID := auth.uid();
  v_cohort UUID;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentification requise'; END IF;
  v_cohort := public.student_cohort_of(v_uid);
  IF v_cohort IS NULL OR NOT public.student_cohort_open(v_cohort) THEN RETURN FALSE; END IF;
  INSERT INTO public.student_feedback (cohort_id, user_id, ease, accuracy, would_use, comment)
  VALUES (v_cohort, v_uid, p_ease, p_accuracy, p_would_use, NULLIF(left(btrim(COALESCE(p_comment, '')), 2000), ''))
  ON CONFLICT (user_id) DO UPDATE
    SET ease = EXCLUDED.ease, accuracy = EXCLUDED.accuracy,
        would_use = EXCLUDED.would_use, comment = EXCLUDED.comment, created_at = now();
  RETURN TRUE;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.submit_student_feedback(SMALLINT, SMALLINT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_student_feedback(SMALLINT, SMALLINT, TEXT, TEXT) TO authenticated;

-- ── État de l'étudiant connecté (page /etudiants/atelier) ────────
-- NULL si le compte n'est pas étudiant. Jamais le code de la promotion.
CREATE OR REPLACE FUNCTION public.get_my_student_status()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  c     public.student_cohorts%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentification requise'; END IF;
  SELECT * INTO c FROM public.student_cohorts WHERE id = public.student_cohort_of(v_uid);
  IF c.id IS NULL THEN RETURN NULL; END IF;
  RETURN jsonb_build_object(
    'cohort', c.name,
    'ends_at', c.ends_at,
    'open', public.student_cohort_open(c.id),
    'analyses_used', (SELECT COALESCE(sum(units), 0) FROM public.ai_spends
                       WHERE user_id = v_uid AND source = 'student' AND kind = 'analysis' AND refunded_at IS NULL),
    'analyses_quota', c.analyses_per_student,
    'estimates_used', (SELECT COALESCE(sum(units), 0) FROM public.ai_spends
                        WHERE user_id = v_uid AND source = 'student' AND kind = 'estimate' AND refunded_at IS NULL),
    'estimates_quota', c.estimates_per_student,
    'budget_left', c.budget_cents > (SELECT COALESCE(sum(cost_cents), 0) FROM public.ai_spends
                                      WHERE cohort_id = c.id AND source = 'student' AND refunded_at IS NULL),
    'feedback_done', EXISTS (SELECT 1 FROM public.student_feedback WHERE user_id = v_uid),
    'show_ulule', c.show_ulule
  );
END;
$$;
REVOKE EXECUTE ON FUNCTION public.get_my_student_status() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_student_status() TO authenticated;

-- ── Tableau de bord (clé service seulement) ──────────────────────
CREATE OR REPLACE FUNCTION public.student_cohort_stats(p_cohort UUID)
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT jsonb_build_object(
    'students',   (SELECT count(*) FROM public.profiles WHERE student_cohort_id = p_cohort),
    'confirmed',  (SELECT count(*) FROM public.profiles p JOIN auth.users u ON u.id = p.id
                    WHERE p.student_cohort_id = p_cohort AND u.email_confirmed_at IS NOT NULL),
    'active',     (SELECT count(DISTINCT user_id) FROM public.ai_spends
                    WHERE cohort_id = p_cohort AND source = 'student' AND refunded_at IS NULL),
    'analyses',   (SELECT COALESCE(sum(units), 0) FROM public.ai_spends
                    WHERE cohort_id = p_cohort AND source = 'student' AND kind = 'analysis' AND refunded_at IS NULL),
    'estimates',  (SELECT count(*) FROM public.ai_spends
                    WHERE cohort_id = p_cohort AND source = 'student' AND kind = 'estimate' AND refunded_at IS NULL),
    'spent_cents',(SELECT COALESCE(sum(cost_cents), 0) FROM public.ai_spends
                    WHERE cohort_id = p_cohort AND source = 'student' AND refunded_at IS NULL),
    'objects',    (SELECT count(*) FROM public.objects o JOIN public.profiles p ON p.id = o.user_id
                    WHERE p.student_cohort_id = p_cohort),
    'feedback',   (SELECT count(*) FROM public.student_feedback WHERE cohort_id = p_cohort)
  );
$$;
REVOKE EXECUTE ON FUNCTION public.student_cohort_stats(UUID) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_student_dashboard()
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT jsonb_build_object(
    'enabled', COALESCE((SELECT student_space_enabled FROM public.app_settings WHERE id = 1), false),
    'cohorts', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
               'id', c.id, 'name', c.name, 'code', c.code, 'active', c.active,
               'ends_at', c.ends_at, 'purged_at', c.purged_at,
               'open', public.student_cohort_open(c.id),
               'analyses_per_student', c.analyses_per_student,
               'estimates_per_student', c.estimates_per_student,
               'budget_cents', c.budget_cents, 'max_students', c.max_students,
               'show_ulule', c.show_ulule,
               -- Après la purge, les comptes n'existent plus : chiffres figés,
               -- retours (anonymes) recomptés.
               'stats', CASE WHEN c.purged_at IS NULL THEN public.student_cohort_stats(c.id)
                             ELSE COALESCE(c.final_stats, '{}'::jsonb)
                                  || jsonb_build_object('feedback', (SELECT count(*) FROM public.student_feedback f WHERE f.cohort_id = c.id))
                        END,
               'feedback_avg', (SELECT jsonb_build_object(
                                   'ease', round(avg(ease)::numeric, 1),
                                   'accuracy', round(avg(accuracy)::numeric, 1),
                                   'oui', count(*) FILTER (WHERE would_use = 'oui'),
                                   'peut-etre', count(*) FILTER (WHERE would_use = 'peut-etre'),
                                   'non', count(*) FILTER (WHERE would_use = 'non'))
                                  FROM public.student_feedback f WHERE f.cohort_id = c.id),
               'comments', COALESCE((SELECT jsonb_agg(x ORDER BY x->>'at' DESC) FROM (
                                SELECT jsonb_build_object('at', f.created_at, 'text', f.comment) AS x
                                  FROM public.student_feedback f
                                 WHERE f.cohort_id = c.id AND f.comment IS NOT NULL
                                 ORDER BY f.created_at DESC LIMIT 50) t), '[]'::jsonb)
             ) ORDER BY c.created_at DESC)
        FROM public.student_cohorts c
    ), '[]'::jsonb)
  );
$$;
REVOKE EXECUTE ON FUNCTION public.get_student_dashboard() FROM PUBLIC, anon, authenticated;

-- ── 7. Fermeture et purge ────────────────────────────────────────
-- Promotions terminées et pas encore purgées, avec leurs comptes. Le
-- serveur (lib/studentsServer.ts) supprime les photos du stockage puis les
-- comptes (tout le reste suit par ON DELETE CASCADE), et appelle
-- mark_student_cohort_purged.
CREATE OR REPLACE FUNCTION public.student_cohorts_to_purge()
RETURNS TABLE (cohort_id UUID, user_ids UUID[])
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT c.id, COALESCE(array_agg(p.id) FILTER (WHERE p.id IS NOT NULL), '{}')
    FROM public.student_cohorts c
    LEFT JOIN public.profiles p ON p.student_cohort_id = c.id
   WHERE c.purged_at IS NULL AND c.ends_at <= now()
   GROUP BY c.id;
$$;
REVOKE EXECUTE ON FUNCTION public.student_cohorts_to_purge() FROM PUBLIC, anon, authenticated;

-- Fige les chiffres AVANT la suppression des comptes (à appeler d'abord),
-- puis marque la promotion purgée quand plus aucun compte n'y reste.
CREATE OR REPLACE FUNCTION public.freeze_student_cohort_stats(p_cohort UUID)
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  UPDATE public.student_cohorts SET final_stats = public.student_cohort_stats(p_cohort)
   WHERE id = p_cohort AND purged_at IS NULL AND final_stats IS NULL;
$$;
REVOKE EXECUTE ON FUNCTION public.freeze_student_cohort_stats(UUID) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.mark_student_cohort_purged(p_cohort UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.profiles WHERE student_cohort_id = p_cohort) THEN RETURN FALSE; END IF;
  UPDATE public.student_cohorts SET purged_at = now(), active = false
   WHERE id = p_cohort AND purged_at IS NULL AND ends_at <= now();
  RETURN FOUND;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.mark_student_cohort_purged(UUID) FROM PUBLIC, anon, authenticated;
