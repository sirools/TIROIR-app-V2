-- Colonnes de la prod utilisées par premium_a_vie.sql et absentes des
-- stubs précédents (e-mail du compte, nom affiché, date de mise à jour).
-- Base jetable.
ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS email text;
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS display_name text,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz;
