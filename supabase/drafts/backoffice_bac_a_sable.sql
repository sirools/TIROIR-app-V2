-- ================================================================
-- backoffice_bac_a_sable.sql — BROUILLON (19/12/2026), PRÉ-PROD SEULEMENT.
-- APRÈS espace_etudiant.sql ET espace_etudiant_responsables.sql.
--
-- Back-office « bac à sable » des étudiants (atelier Gobelins,
-- strategie/backoffice-bac-a-sable.md) :
--   - une case par promotion, `backoffice_sandbox`, fausse par défaut ;
--   - la copie des réglages de chaque étudiant (`sandbox_settings`) : il
--     règle SES quotas, jamais `app_settings` ;
--   - le journal des e-mails qu'il « envoie » (`sandbox_email_log`) :
--     ce qui serait parti, adresse masquée, et la décision du bac à sable ;
--   - qui entre : `sandbox_backoffice_access(p_uid)`.
--
-- Rien n'est lisible ni modifiable par les comptes (anon, authenticated) :
-- seul le serveur, avec la clé service, lit et écrit, ligne du compte
-- seulement (web/pages/api/sandbox/*). Le serveur, lui, refuse tout hors
-- de la pré-prod (web/lib/sandboxBackoffice.ts) : ce SQL en prod ne
-- servirait à rien, mais il n'y a pas de raison de l'y jouer.
--
-- Supprimer un compte (purge de la promotion, script de l'atelier) efface
-- ses réglages et son journal (ON DELETE CASCADE).
--
-- Additif, rejouable. Retour arrière : DROP des deux tables, de la
-- fonction et de la colonne.
-- ================================================================

ALTER TABLE public.student_cohorts
  ADD COLUMN IF NOT EXISTS backoffice_sandbox BOOLEAN NOT NULL DEFAULT false;
COMMENT ON COLUMN public.student_cohorts.backoffice_sandbox IS
  'Les comptes de la promotion entrent dans le back-office bac à sable (pré-prod seulement, backoffice_bac_a_sable.sql).';

CREATE TABLE IF NOT EXISTS public.sandbox_settings (
  user_id    UUID        PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  -- Seulement les réglages qu'un étudiant peut changer, validés par
  -- web/lib/sandboxBackoffice.ts (sandboxSettingsPatch).
  settings   JSONB       NOT NULL DEFAULT '{}'::jsonb
               CHECK (jsonb_typeof(settings) = 'object' AND pg_column_size(settings) < 8192),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.sandbox_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sandbox_settings FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS public.sandbox_email_log (
  id               BIGSERIAL   PRIMARY KEY,
  user_id          UUID        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  template         TEXT        NOT NULL CHECK (char_length(template) BETWEEN 1 AND 40),
  subject          TEXT        NOT NULL CHECK (char_length(subject) <= 300),
  recipient_masked TEXT        NOT NULL CHECK (char_length(recipient_masked) <= 120),
  decision         TEXT        NOT NULL CHECK (decision IN ('drop', 'send', 'redirect')),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sandbox_email_log_user_idx ON public.sandbox_email_log (user_id, created_at DESC);
ALTER TABLE public.sandbox_email_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sandbox_email_log FROM PUBLIC, anon, authenticated;
REVOKE ALL ON SEQUENCE public.sandbox_email_log_id_seq FROM PUBLIC, anon, authenticated;

-- Le compte entre-t-il dans le bac à sable ? Compte étudiant, promotion
-- cochée, accès ouvert (promotion ouverte, code de groupe actif).
CREATE OR REPLACE FUNCTION public.sandbox_backoffice_access(p_uid UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT COALESCE((
    SELECT c.backoffice_sandbox AND public.student_access_open(p_uid)
      FROM public.profiles p
      JOIN public.student_cohorts c ON c.id = p.student_cohort_id
     WHERE p.id = p_uid
  ), false);
$$;
REVOKE EXECUTE ON FUNCTION public.sandbox_backoffice_access(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sandbox_backoffice_access(UUID) TO service_role;
