-- ================================================================
-- 20261209140000_moderation_filtre.sql
-- Modération, brique 2 : le filtre à l'entrée des photos.
--
-- 1. Chaque photo garde le chemin de son fichier en quarantaine.
-- 2. Toute photo ajoutée à un objet avec le statut « non vérifiée » est
--    envoyée à la fonction moderate-image (pg_net, asynchrone). Les photos
--    d'une fiche IA arrivent déjà vérifiées par chat-turn : elles ne
--    partent pas.
-- 3. confirm_draft refuse un brouillon dont une photo est bloquée, et
--    recopie le verdict des photos du brouillon sur celles de l'objet.
--
-- L'adresse de la fonction et le secret partagé sont lus dans le coffre
-- de la base (vault), pas écrits ici : le dépôt est public, et la même
-- migration sert à la pré-prod et à la prod. Tant que les deux secrets
-- manquent, le déclencheur ne fait rien et les photos restent « non
-- vérifiées » (privées, ni partageables ni vendables).
--
--   select vault.create_secret('https://<projet>.supabase.co/functions/v1/moderate-image', 'moderation_webhook_url');
--   select vault.create_secret('<secret long et aléatoire>', 'moderation_webhook_secret');
--   (même secret dans les secrets des Edge Functions : MODERATION_WEBHOOK_SECRET)
--
-- Additive : une colonne, une fonction, un déclencheur, et une nouvelle
-- version de confirm_draft (même signature, même comportement hors
-- modération). Rejouable.
-- ================================================================


-- ---------------------------------------------------------------
-- 1. Chemin du fichier en quarantaine
-- ---------------------------------------------------------------

ALTER TABLE public.object_images   ADD COLUMN IF NOT EXISTS moderation_quarantine_path text NULL;
ALTER TABLE public.ai_draft_images ADD COLUMN IF NOT EXISTS moderation_quarantine_path text NULL;

-- Le verrou de 20261209120000 couvre aussi cette colonne : un compte ne
-- l'écrit pas et ne la change pas.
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
    NEW.moderation_status          := 'unverified';
    NEW.moderation_categories      := '{}';
    NEW.moderation_checked_at      := NULL;
    NEW.moderation_contested_at    := NULL;
    NEW.moderation_quarantine_path := NULL;
  ELSE
    NEW.moderation_status          := OLD.moderation_status;
    NEW.moderation_categories      := OLD.moderation_categories;
    NEW.moderation_checked_at      := OLD.moderation_checked_at;
    NEW.moderation_contested_at    := OLD.moderation_contested_at;
    NEW.moderation_quarantine_path := OLD.moderation_quarantine_path;
  END IF;
  RETURN NEW;
END;
$$;


-- ---------------------------------------------------------------
-- 2. Une photo « non vérifiée » part au filtre
-- ---------------------------------------------------------------
-- Jamais bloquant : une panne d'envoi laisse la photo « non vérifiée »,
-- elle n'empêche pas l'ajout.

CREATE OR REPLACE FUNCTION public.moderation_request_check()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_url    text;
  v_secret text;
BEGIN
  IF to_regnamespace('net') IS NULL OR to_regclass('vault.decrypted_secrets') IS NULL THEN
    RETURN NEW;
  END IF;
  SELECT decrypted_secret INTO v_url    FROM vault.decrypted_secrets WHERE name = 'moderation_webhook_url';
  SELECT decrypted_secret INTO v_secret FROM vault.decrypted_secrets WHERE name = 'moderation_webhook_secret';
  IF v_url IS NULL OR v_secret IS NULL THEN
    RETURN NEW;
  END IF;
  PERFORM net.http_post(
    url     := v_url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-moderation-secret', v_secret),
    body    := jsonb_build_object('table', TG_TABLE_NAME, 'id', NEW.id),
    timeout_milliseconds := 30000
  );
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'moderation_request_check : %', SQLERRM;
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.moderation_request_check() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS object_images_moderation_webhook ON public.object_images;
CREATE TRIGGER object_images_moderation_webhook
  AFTER INSERT ON public.object_images
  FOR EACH ROW
  WHEN (NEW.moderation_status = 'unverified')
  EXECUTE FUNCTION public.moderation_request_check();


-- ---------------------------------------------------------------
-- 3. confirm_draft : pas d'objet avec une photo bloquée
-- ---------------------------------------------------------------
-- Reprise exacte de la version en production (20261103120000, zoom_path),
-- avec deux ajouts marqués « Modération ».

CREATE OR REPLACE FUNCTION public.confirm_draft(p_draft_id uuid, p_collection_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
DECLARE
  v_draft       public.ai_drafts%ROWTYPE;
  v_data        JSONB;
  v_obj_id      UUID;
  v_min_pos     INTEGER;
  v_plan        TEXT;
  v_objects_max INTEGER;
  v_photos_max  INTEGER;
  v_objects_now INTEGER;
  v_images_now  INTEGER;
BEGIN
  SELECT * INTO v_draft
  FROM public.ai_drafts
  WHERE id = p_draft_id
    AND user_id = auth.uid()
    AND status = 'pending'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION
      'Draft introuvable, non traité par l''IA, ou déjà finalisé (id: %)',
      p_draft_id;
  END IF;

  IF v_draft.expires_at < now() THEN
    UPDATE public.ai_drafts
    SET status = 'expired', updated_at = now()
    WHERE id = p_draft_id;
    RAISE EXCEPTION 'Ce draft a expiré (id: %)', p_draft_id;
  END IF;

  -- Modération : une photo bloquée, contestée ou sous scellé n'entre pas
  -- dans le tiroir, même par un appel direct à cette fonction.
  IF EXISTS (
    SELECT 1 FROM public.ai_draft_images
     WHERE draft_id = p_draft_id
       AND moderation_status NOT IN ('ok', 'unverified')
  ) THEN
    RAISE EXCEPTION 'CONTENT_BLOCKED: une photo de ce brouillon ne peut pas être ajoutée à Tiroir';
  END IF;

  IF p_collection_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.collections
      WHERE id = p_collection_id AND user_id = auth.uid()
    ) THEN
      RAISE EXCEPTION
        'Collection introuvable ou accès refusé (id: %)', p_collection_id;
    END IF;
  END IF;

  -- Quotas plan gratuit (objets max, photos/objet)
  SELECT public.effective_plan(plan, pro_expires_at) INTO v_plan
    FROM public.profiles WHERE id = auth.uid();

  IF NOT public.is_paid_plan(v_plan) THEN
    SELECT free_objects_max, free_photos_per_object
      INTO v_objects_max, v_photos_max
      FROM public.app_settings WHERE id = 1;

    SELECT count(*) INTO v_objects_now
      FROM public.objects WHERE user_id = auth.uid();

    IF v_objects_now >= v_objects_max THEN
      RAISE EXCEPTION 'OBJECT_QUOTA_EXCEEDED: limite de % objets atteinte', v_objects_max;
    END IF;

    SELECT count(*) INTO v_images_now
      FROM public.ai_draft_images WHERE draft_id = p_draft_id;

    IF v_images_now > v_photos_max THEN
      RAISE EXCEPTION 'PHOTO_QUOTA_EXCEEDED: % photos max par objet en gratuit', v_photos_max;
    END IF;
  END IF;

  v_data := v_draft.proposed_data;

  IF NOT public.is_flat_json_object(COALESCE(v_data->'attributes', '{}'::jsonb)) THEN
    RAISE EXCEPTION
      'Les attributs proposés doivent être un objet JSON plat '
      '(pas d''objets ni de tableaux imbriqués)';
  END IF;

  INSERT INTO public.objects (
    user_id, collection_id, title, description,
    status, location_note, attributes
  )
  VALUES (
    auth.uid(),
    p_collection_id,
    v_data->>'title',
    v_data->>'description',
    COALESCE(NULLIF(v_data->>'status', ''), 'owned'),
    v_data->>'location_note',
    COALESCE(v_data->'attributes', '{}'::jsonb)
  )
  RETURNING id INTO v_obj_id;

  SELECT MIN(position) INTO v_min_pos
  FROM public.ai_draft_images
  WHERE draft_id = p_draft_id;

  IF v_min_pos IS NOT NULL THEN
    -- Modération : le verdict des photos du brouillon les suit. Une photo
    -- « non vérifiée » (filtre indisponible pendant l'analyse) repart au
    -- filtre par le déclencheur object_images_moderation_webhook.
    INSERT INTO public.object_images
      (object_id, user_id, storage_path, zoom_path, mime_type, size_bytes, position, is_cover,
       moderation_status, moderation_categories, moderation_checked_at)
    SELECT
      v_obj_id,
      auth.uid(),
      adi.storage_path,
      adi.zoom_path,
      adi.mime_type,
      adi.size_bytes,
      adi.position,
      (adi.position = v_min_pos),
      adi.moderation_status,
      adi.moderation_categories,
      adi.moderation_checked_at
    FROM public.ai_draft_images adi
    WHERE adi.draft_id = p_draft_id
    ORDER BY adi.position;

    DELETE FROM public.ai_draft_images
    WHERE draft_id = p_draft_id;
  END IF;

  UPDATE public.ai_drafts
  SET
    status              = 'confirmed',
    confirmed_object_id = v_obj_id,
    confirmed_at        = now(),
    updated_at          = now()
  WHERE id = p_draft_id;

  INSERT INTO public.activity_log (user_id, object_id, action, payload)
  VALUES (
    auth.uid(),
    v_obj_id,
    'draft.confirmed',
    jsonb_build_object('draft_id', p_draft_id)
  );

  RETURN v_obj_id;
END;
$function$;
