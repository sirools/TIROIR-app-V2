-- ================================================================
-- espace_etudiant_responsables.sql — BROUILLON (01/12/2026), APRÈS
-- espace_etudiant.sql. Additif et rejouable. À n'appliquer qu'avec
-- l'accord de Clément.
--
-- Un enseignant (premier : Antoine Pernet, Dijon) gère ses promotions
-- depuis le back-office, sans être admin de Tiroir :
--   1. responsables de promotion (student_cohort_managers) : une adresse
--      e-mail par ligne, ajoutée par un admin. Le site compare l'adresse
--      CONFIRMÉE du compte connecté (web/lib/studentsAccess.ts) ;
--   2. groupes (student_groups) : un code d'entrée par groupe de TD, dans
--      une promotion. Les groupes partagent le quota et le plafond de la
--      promotion ; leurs chiffres sont séparés. Un responsable crée ses
--      groupes ; il ne touche ni aux quotas, ni au plafond, ni à
--      l'interrupteur général ;
--   3. un code de groupe désactivé ferme l'entrée ET l'IA de ce groupe ;
--   4. aucun nom ni adresse d'étudiant n'est rendu au tableau de bord.
--
-- Remplace (CREATE OR REPLACE) des fonctions de espace_etudiant.sql :
-- check_student_signup, attach_student_cohort, spend_ai_student,
-- submit_student_feedback, get_my_student_status, get_student_dashboard.
-- Leur contrat ne change pas ; elles reconnaissent en plus les codes de
-- groupe et l'état du groupe.
-- Tests : tests/espace_etudiant_responsables.test.sql (tests/run.sh).
-- ================================================================

-- ── 1. Responsables ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.student_cohort_managers (
  cohort_id  UUID        NOT NULL REFERENCES public.student_cohorts(id) ON DELETE CASCADE,
  email      TEXT        NOT NULL CHECK (email = lower(btrim(email)) AND email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (cohort_id, email)
);
CREATE INDEX IF NOT EXISTS student_cohort_managers_email_idx ON public.student_cohort_managers (email);
ALTER TABLE public.student_cohort_managers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.student_cohort_managers FROM PUBLIC, anon, authenticated;
COMMENT ON TABLE public.student_cohort_managers IS
  'Enseignants responsables d''une promotion de l''espace étudiant (adresse confirmée du compte). Lus par le serveur seulement.';

-- ── 2. Groupes ───────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.student_groups (
  id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  cohort_id  UUID        NOT NULL REFERENCES public.student_cohorts(id) ON DELETE CASCADE,
  name       TEXT        NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
  code       TEXT        NOT NULL UNIQUE CHECK (code ~ '^[A-Z0-9-]{4,32}$'),
  active     BOOLEAN     NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (cohort_id, name)
);
ALTER TABLE public.student_groups ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.student_groups FROM PUBLIC, anon, authenticated;
COMMENT ON TABLE public.student_groups IS
  'Groupes (TD) d''une promotion de l''espace étudiant : un code d''entrée chacun, quota et plafond partagés.';

-- Un code n'ouvre qu'une seule porte : jamais le même pour une promotion
-- et un groupe.
CREATE OR REPLACE FUNCTION public.refuse_student_code_collision()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF TG_TABLE_NAME = 'student_groups'
     AND EXISTS (SELECT 1 FROM public.student_cohorts WHERE code = NEW.code) THEN
    RAISE EXCEPTION 'STUDENT_CODE_TAKEN' USING ERRCODE = '23505';
  END IF;
  IF TG_TABLE_NAME = 'student_cohorts'
     AND EXISTS (SELECT 1 FROM public.student_groups WHERE code = NEW.code) THEN
    RAISE EXCEPTION 'STUDENT_CODE_TAKEN' USING ERRCODE = '23505';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.refuse_student_code_collision() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS student_code_unique ON public.student_groups;
CREATE TRIGGER student_code_unique BEFORE INSERT OR UPDATE OF code ON public.student_groups
  FOR EACH ROW EXECUTE FUNCTION public.refuse_student_code_collision();
DROP TRIGGER IF EXISTS student_code_unique ON public.student_cohorts;
CREATE TRIGGER student_code_unique BEFORE INSERT OR UPDATE OF code ON public.student_cohorts
  FOR EACH ROW EXECUTE FUNCTION public.refuse_student_code_collision();

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS student_group_id UUID NULL REFERENCES public.student_groups(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS profiles_student_group_idx
  ON public.profiles (student_group_id) WHERE student_group_id IS NOT NULL;

-- ── 3. Ouverture : promotion ouverte ET groupe actif ──────────────
CREATE OR REPLACE FUNCTION public.student_access_open(p_uid UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT p.student_cohort_id IS NOT NULL
     AND public.student_cohort_open(p.student_cohort_id)
     AND (p.student_group_id IS NULL
          OR EXISTS (SELECT 1 FROM public.student_groups g WHERE g.id = p.student_group_id AND g.active))
    FROM public.profiles p WHERE p.id = p_uid;
$$;
REVOKE EXECUTE ON FUNCTION public.student_access_open(UUID) FROM PUBLIC, anon, authenticated;

-- Un code → sa promotion, son groupe (NULL pour le code de promotion),
-- et s'il est actif.
CREATE OR REPLACE FUNCTION public.resolve_student_code(p_code TEXT)
RETURNS TABLE (cohort_id UUID, group_id UUID, active BOOLEAN)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT c.id, NULL::UUID, c.active FROM public.student_cohorts c
   WHERE c.code = upper(btrim(COALESCE(p_code, '')))
  UNION ALL
  SELECT g.cohort_id, g.id, g.active AND c.active
    FROM public.student_groups g JOIN public.student_cohorts c ON c.id = g.cohort_id
   WHERE g.code = upper(btrim(COALESCE(p_code, '')))
  LIMIT 1;
$$;
REVOKE EXECUTE ON FUNCTION public.resolve_student_code(TEXT) FROM PUBLIC, anon, authenticated;

-- ── Inscription (contrat inchangé) ───────────────────────────────
CREATE OR REPLACE FUNCTION public.check_student_signup(p_code TEXT, p_email TEXT)
RETURNS TEXT
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  r      RECORD;
  c      public.student_cohorts%ROWTYPE;
  v_user UUID;
  v_of   UUID;
BEGIN
  SELECT * INTO r FROM public.resolve_student_code(p_code);
  IF r.cohort_id IS NULL OR NOT r.active THEN RETURN 'code'; END IF;
  SELECT * INTO c FROM public.student_cohorts WHERE id = r.cohort_id;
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

CREATE OR REPLACE FUNCTION public.attach_student_cohort()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_code TEXT := upper(btrim(COALESCE(NEW.raw_user_meta_data->>'student_cohort_code', '')));
  r      RECORD;
  c      public.student_cohorts%ROWTYPE;
BEGIN
  IF v_code = '' THEN RETURN NEW; END IF;

  SELECT * INTO r FROM public.resolve_student_code(v_code);
  -- Verrou sur la promotion : deux inscriptions simultanées ne dépassent
  -- pas max_students.
  SELECT * INTO c FROM public.student_cohorts WHERE id = r.cohort_id FOR UPDATE;
  IF c.id IS NULL OR NOT r.active OR NOT public.student_cohort_open(c.id) THEN
    RAISE EXCEPTION 'STUDENT_CODE_REFUSED' USING ERRCODE = '42501';
  END IF;
  IF (SELECT count(*) FROM public.profiles WHERE student_cohort_id = c.id) >= c.max_students THEN
    RAISE EXCEPTION 'STUDENT_COHORT_FULL' USING ERRCODE = '42501';
  END IF;

  UPDATE public.profiles SET student_cohort_id = c.id, student_group_id = r.group_id WHERE id = NEW.id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'STUDENT_PROFILE_MISSING';
  END IF;

  INSERT INTO public.email_preferences (user_id, unsubscribed_at)
  VALUES (NEW.id, now())
  ON CONFLICT (user_id) DO UPDATE
    SET unsubscribed_at = COALESCE(public.email_preferences.unsubscribed_at, now());
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.attach_student_cohort() FROM PUBLIC, anon, authenticated;

-- ── Dépense IA : le groupe doit être actif ───────────────────────
-- espace_etudiant.sql, reprise mot pour mot ; seule la condition
-- d'ouverture passe de la promotion au compte (promotion + groupe).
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
  PERFORM pg_advisory_xact_lock(hashtext('student_cohort:' || p_cohort::TEXT));

  IF NOT public.student_access_open(p_uid) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'STUDENT_CLOSED');
  END IF;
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

-- ── Retours et état : même condition ─────────────────────────────
-- Le retour garde son groupe : les chiffres par groupe survivent à la purge.
ALTER TABLE public.student_feedback
  ADD COLUMN IF NOT EXISTS group_id UUID NULL REFERENCES public.student_groups(id) ON DELETE SET NULL;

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
  v_group  UUID;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentification requise'; END IF;
  SELECT student_cohort_id, student_group_id INTO v_cohort, v_group FROM public.profiles WHERE id = v_uid;
  IF v_cohort IS NULL OR NOT public.student_access_open(v_uid) THEN RETURN FALSE; END IF;
  INSERT INTO public.student_feedback (cohort_id, group_id, user_id, ease, accuracy, would_use, comment)
  VALUES (v_cohort, v_group, v_uid, p_ease, p_accuracy, p_would_use, NULLIF(left(btrim(COALESCE(p_comment, '')), 2000), ''))
  ON CONFLICT (user_id) DO UPDATE
    SET ease = EXCLUDED.ease, accuracy = EXCLUDED.accuracy,
        would_use = EXCLUDED.would_use, comment = EXCLUDED.comment, created_at = now();
  RETURN TRUE;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.submit_student_feedback(SMALLINT, SMALLINT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_student_feedback(SMALLINT, SMALLINT, TEXT, TEXT) TO authenticated;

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
    'open', public.student_access_open(v_uid),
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

-- ── 4. Tableau de bord, groupes et responsables ──────────────────
-- Chiffres d'un groupe : des nombres, jamais un nom ni une adresse.
CREATE OR REPLACE FUNCTION public.student_group_stats(p_group UUID)
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT jsonb_build_object(
    'students',  (SELECT count(*) FROM public.profiles WHERE student_group_id = p_group),
    'active',    (SELECT count(DISTINCT s.user_id) FROM public.ai_spends s JOIN public.profiles p ON p.id = s.user_id
                   WHERE p.student_group_id = p_group AND s.source = 'student' AND s.refunded_at IS NULL),
    'analyses',  (SELECT COALESCE(sum(s.units), 0) FROM public.ai_spends s JOIN public.profiles p ON p.id = s.user_id
                   WHERE p.student_group_id = p_group AND s.source = 'student' AND s.kind = 'analysis' AND s.refunded_at IS NULL),
    'estimates', (SELECT count(*) FROM public.ai_spends s JOIN public.profiles p ON p.id = s.user_id
                   WHERE p.student_group_id = p_group AND s.source = 'student' AND s.kind = 'estimate' AND s.refunded_at IS NULL),
    'feedback',  (SELECT count(*) FROM public.student_feedback WHERE group_id = p_group)
  );
$$;
REVOKE EXECUTE ON FUNCTION public.student_group_stats(UUID) FROM PUBLIC, anon, authenticated;

-- p_cohorts NULL : toutes les promotions (admin) ; sinon celles du
-- responsable. Le serveur choisit la liste (web/lib/studentsAccess.ts).
DROP FUNCTION IF EXISTS public.get_student_dashboard();
CREATE OR REPLACE FUNCTION public.get_student_dashboard(p_cohorts UUID[] DEFAULT NULL)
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
                                SELECT jsonb_build_object('at', f.created_at, 'text', f.comment,
                                                          'group', (SELECT g.name FROM public.student_groups g WHERE g.id = f.group_id)) AS x
                                  FROM public.student_feedback f
                                 WHERE f.cohort_id = c.id AND f.comment IS NOT NULL
                                 ORDER BY f.created_at DESC LIMIT 50) t), '[]'::jsonb),
               'groups', COALESCE((SELECT jsonb_agg(jsonb_build_object(
                                   'id', g.id, 'name', g.name, 'code', g.code, 'active', g.active,
                                   'stats', CASE WHEN c.purged_at IS NULL THEN public.student_group_stats(g.id)
                                                 ELSE jsonb_build_object('feedback', (SELECT count(*) FROM public.student_feedback f WHERE f.group_id = g.id))
                                            END) ORDER BY g.name)
                                  FROM public.student_groups g WHERE g.cohort_id = c.id), '[]'::jsonb),
               'managers', COALESCE((SELECT jsonb_agg(m.email ORDER BY m.email)
                                    FROM public.student_cohort_managers m WHERE m.cohort_id = c.id), '[]'::jsonb)
             ) ORDER BY c.created_at DESC)
        FROM public.student_cohorts c
       WHERE p_cohorts IS NULL OR c.id = ANY (p_cohorts)
    ), '[]'::jsonb)
  );
$$;
REVOKE EXECUTE ON FUNCTION public.get_student_dashboard(UUID[]) FROM PUBLIC, anon, authenticated;
