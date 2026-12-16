-- Base jetable, pour espace_etudiant.sql : ce que la prod a déjà et que
-- les autres stubs ne posent pas. Après stub.sql, stub_spend.sql,
-- ai_credits_spend.sql et share_links_private.sql (voir run.sh).
ALTER TABLE auth.users
  ADD COLUMN IF NOT EXISTS email TEXT,
  ADD COLUMN IF NOT EXISTS email_confirmed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS raw_user_meta_data JSONB NOT NULL DEFAULT '{}'::jsonb;

-- handle_new_user, réduit au profil (on_auth_user_created, comme en prod).
CREATE OR REPLACE FUNCTION public.handle_new_user() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  INSERT INTO public.profiles (id) VALUES (NEW.id) ON CONFLICT DO NOTHING;
  RETURN NEW;
END; $$;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

CREATE TABLE IF NOT EXISTS public.app_settings (id int PRIMARY KEY);
INSERT INTO public.app_settings (id) VALUES (1) ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS public.email_preferences (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  unsubscribed_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.objects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text, listed_at timestamptz
);
ALTER TABLE public.objects ENABLE ROW LEVEL SECURITY;
CREATE POLICY "objects: select own" ON public.objects FOR SELECT USING ((SELECT auth.uid()) = user_id);
CREATE POLICY "objects: write own" ON public.objects FOR ALL USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.objects TO authenticated;

CREATE TABLE IF NOT EXISTS public.auctions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL
);
CREATE TABLE IF NOT EXISTS public.thread_participants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  guest_email text
);

-- Droits de colonne de la prod (20260926140000_profiles_update_columns.sql).
REVOKE UPDATE ON public.profiles FROM anon, authenticated;

-- Comme en prod : le profil suit le compte (foundations, ON DELETE CASCADE).
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;
