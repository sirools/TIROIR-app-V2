-- Ce dont confirm_draft a besoin, en minimal, pour moderation_filtre.test.sql.
-- Après stub_moderation.sql et 20261209120000_moderation_modele.sql. Base jetable.
ALTER TABLE public.ai_drafts ADD COLUMN IF NOT EXISTS expires_at timestamptz NOT NULL DEFAULT now() + interval '1 day',
  ADD COLUMN IF NOT EXISTS proposed_data jsonb, ADD COLUMN IF NOT EXISTS confirmed_object_id uuid,
  ADD COLUMN IF NOT EXISTS confirmed_at timestamptz, ADD COLUMN IF NOT EXISTS updated_at timestamptz;
ALTER TABLE public.ai_draft_images ADD COLUMN IF NOT EXISTS zoom_path text, ADD COLUMN IF NOT EXISTS mime_type text,
  ADD COLUMN IF NOT EXISTS size_bytes int, ADD COLUMN IF NOT EXISTS position int NOT NULL DEFAULT 0;
ALTER TABLE public.objects ADD COLUMN IF NOT EXISTS collection_id uuid, ADD COLUMN IF NOT EXISTS title text,
  ADD COLUMN IF NOT EXISTS description text, ADD COLUMN IF NOT EXISTS status text, ADD COLUMN IF NOT EXISTS location_note text,
  ADD COLUMN IF NOT EXISTS attributes jsonb;
ALTER TABLE public.object_images ADD COLUMN IF NOT EXISTS zoom_path text, ADD COLUMN IF NOT EXISTS mime_type text,
  ADD COLUMN IF NOT EXISTS size_bytes int;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS plan text DEFAULT 'premium', ADD COLUMN IF NOT EXISTS pro_expires_at timestamptz;
CREATE TABLE IF NOT EXISTS public.collections (id uuid PRIMARY KEY, user_id uuid);
CREATE TABLE IF NOT EXISTS public.app_settings (id int PRIMARY KEY, free_objects_max int, free_photos_per_object int);
CREATE TABLE IF NOT EXISTS public.activity_log (user_id uuid, object_id uuid, action text, payload jsonb);
CREATE OR REPLACE FUNCTION public.effective_plan(p text, e timestamptz) RETURNS text LANGUAGE sql AS $$ SELECT p $$;
CREATE OR REPLACE FUNCTION public.is_paid_plan(p text) RETURNS boolean LANGUAGE sql AS $$ SELECT p <> 'free' $$;
CREATE OR REPLACE FUNCTION public.is_flat_json_object(j jsonb) RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;
GRANT SELECT, INSERT, UPDATE ON public.ai_drafts TO authenticated;
