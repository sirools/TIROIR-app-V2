-- ================================================================
-- espace_etudiant_quotas_reduits.sql — BROUILLON (01/12/2026), APRÈS
-- espace_etudiant.sql. Rejouable, aucune donnée modifiée.
--
-- Quotas par défaut d'une nouvelle promotion réduits de 3/4, faute de
-- budget : 8 analyses et 3 estimations par étudiant (au lieu de 30 et 12),
-- soit 0,38 € au plus par étudiant en coût estimé, et plafond par défaut
-- de la promotion à 60 € au lieu de 200 €. Décisions de Clément du 01/12/2026.
--
-- Ne change que la valeur par défaut des colonnes : les promotions déjà
-- créées gardent leurs quotas (ils se changent dans le tableau de bord).
-- Le tableau de bord envoie toujours ses propres valeurs
-- (web/lib/students.ts, STUDENT_DEFAULTS, mêmes chiffres, testé) : ce
-- SQL garde seulement la base d'accord avec lui.
-- ================================================================
ALTER TABLE public.student_cohorts ALTER COLUMN analyses_per_student SET DEFAULT 8;
ALTER TABLE public.student_cohorts ALTER COLUMN estimates_per_student SET DEFAULT 3;
-- Plafond par défaut de la promotion : 60 € (au lieu de 200 €), de quoi
-- couvrir ~150 étudiants à 0,38 € au plus chacun.
ALTER TABLE public.student_cohorts ALTER COLUMN budget_cents SET DEFAULT 6000;
