-- Tables minimales pour moderation_modele.test.sql, avec les règles RLS de
-- la prod (20260622214843_performance_rls.sql). Après stub.sql et
-- 20260625173437_create_share_links.sql. Base jetable.
CREATE TABLE IF NOT EXISTS public.profiles (id uuid PRIMARY KEY);
INSERT INTO public.profiles (id) VALUES ('aaaaaaaa-0000-0000-0000-000000000000'), ('bbbbbbbb-0000-0000-0000-000000000000') ON CONFLICT DO NOTHING;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS display_name text;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "profiles: select own" ON public.profiles;
CREATE POLICY "profiles: select own" ON public.profiles FOR SELECT USING ((SELECT auth.uid()) = id);
DROP POLICY IF EXISTS "profiles: update own" ON public.profiles;
CREATE POLICY "profiles: update own" ON public.profiles FOR UPDATE USING ((SELECT auth.uid()) = id) WITH CHECK ((SELECT auth.uid()) = id);
REVOKE UPDATE ON public.profiles FROM anon, authenticated;
GRANT SELECT ON public.profiles TO authenticated;
GRANT UPDATE (display_name) ON public.profiles TO authenticated;

CREATE TABLE public.objects (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL);
CREATE TABLE public.object_images (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), object_id uuid NOT NULL REFERENCES public.objects ON DELETE CASCADE,
  user_id uuid NOT NULL, storage_path text NOT NULL, position int NOT NULL DEFAULT 0, is_cover bool NOT NULL DEFAULT false
);
ALTER TABLE public.object_images ENABLE ROW LEVEL SECURITY;
CREATE POLICY "object_images: select own" ON public.object_images FOR SELECT USING ((SELECT auth.uid()) = user_id);
CREATE POLICY "object_images: insert own" ON public.object_images FOR INSERT WITH CHECK ((SELECT auth.uid()) = user_id
  AND EXISTS (SELECT 1 FROM public.objects WHERE objects.id = object_images.object_id AND objects.user_id = (SELECT auth.uid())));
CREATE POLICY "object_images: update own" ON public.object_images FOR UPDATE USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY "object_images: delete own" ON public.object_images FOR DELETE USING ((SELECT auth.uid()) = user_id);

CREATE TABLE public.ai_drafts (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, status text NOT NULL DEFAULT 'uploading');
CREATE TABLE public.ai_draft_images (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), draft_id uuid NOT NULL REFERENCES public.ai_drafts ON DELETE CASCADE,
  user_id uuid NOT NULL, storage_path text NOT NULL
);
ALTER TABLE public.ai_draft_images ENABLE ROW LEVEL SECURITY;
CREATE POLICY "ai_draft_images: select own" ON public.ai_draft_images FOR SELECT USING ((SELECT auth.uid()) = user_id);
CREATE POLICY "ai_draft_images: insert own" ON public.ai_draft_images FOR INSERT WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE TABLE public.auctions (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, token text NOT NULL UNIQUE);
ALTER TABLE public.auctions ENABLE ROW LEVEL SECURITY;
