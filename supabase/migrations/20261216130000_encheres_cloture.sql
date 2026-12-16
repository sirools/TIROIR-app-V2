-- ================================================================
-- 20261216130000_encheres_cloture.sql
-- Fin des ventes aux enchères, sans intervention : à l'heure de fin, le
-- gagnant et le vendeur sont prévenus par e-mail et mis en relation
-- (web/lib/auctionClose.ts, route /api/cron/encheres).
--
--   auctions.closed_at     la fin a été traitée (e-mails partis). Posé une
--                          seule fois, par une mise à jour conditionnelle :
--                          le cron et la première visite après la fin ne
--                          peuvent pas envoyer deux fois ;
--   auctions.ends_custom   la date de fin a été choisie librement (ex. le
--                          21/12 à 20 h) plutôt qu'une durée en jours ;
--   pg_cron                toutes les 5 minutes, appelle la route du site
--                          (le cron de Vercel, offre Hobby, ne passe qu'une
--                          fois par jour). Secret partagé dans Vault
--                          (« encheres_cron »), vérifié par la route via
--                          encheres_cron_secret_matches() ; adresse dans
--                          Vault (« encheres_cron_url »), à changer pour une
--                          préprod. Même modèle que 20260807140000.
--
-- Additive : deux colonnes nulles ou avec défaut, une fonction, une tâche.
-- ================================================================

ALTER TABLE public.auctions
  ADD COLUMN IF NOT EXISTS closed_at   TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS ends_custom BOOLEAN     NOT NULL DEFAULT false;

-- Les ventes déjà terminées avant cette migration (une seule en prod au
-- 16/12/2026) sont considérées comme traitées : pas d'e-mail de fin, des
-- jours après, pour une vente oubliée.
UPDATE public.auctions SET closed_at = ends_at WHERE closed_at IS NULL AND ends_at <= now();

CREATE INDEX IF NOT EXISTS auctions_to_close_idx ON public.auctions (ends_at) WHERE closed_at IS NULL AND cancelled_at IS NULL;

COMMENT ON COLUMN public.auctions.closed_at IS
  'Fin de vente traitee (gagnant designe, e-mails envoyes). Pose une seule fois.';
COMMENT ON COLUMN public.auctions.ends_custom IS
  'Date de fin choisie librement par le vendeur (et non une duree en jours).';

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'encheres_cron') THEN
    PERFORM vault.create_secret(
      encode(extensions.gen_random_bytes(32), 'hex'),
      'encheres_cron',
      'Secret partage pg_cron <-> /api/cron/encheres'
    );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'encheres_cron_url') THEN
    PERFORM vault.create_secret(
      'https://www.tiroir.app/api/cron/encheres',
      'encheres_cron_url',
      'Adresse de la route de cloture des encheres (a changer pour une preprod)'
    );
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.encheres_cron_secret_matches(p_secret TEXT)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'vault'
AS $fn$
  SELECT EXISTS (
    SELECT 1 FROM vault.decrypted_secrets
     WHERE name = 'encheres_cron'
       AND decrypted_secret = p_secret
       AND length(coalesce(p_secret, '')) > 0
  );
$fn$;

REVOKE EXECUTE ON FUNCTION public.encheres_cron_secret_matches(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.encheres_cron_secret_matches(TEXT) TO service_role;

-- Rejouable : la tâche est remplacée si elle existe.
SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = 'encheres-cloture';
SELECT cron.schedule(
  'encheres-cloture',
  '*/5 * * * *',
  $cron$
  SELECT net.http_post(
    url     := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'encheres_cron_url'),
    headers := jsonb_build_object(
                 'Content-Type', 'application/json',
                 'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'encheres_cron')
               ),
    body    := '{}'::jsonb,
    timeout_milliseconds := 60000
  )
  -- Rien à faire tant qu'aucune vente n'attend sa clôture : pas d'appel inutile.
  WHERE EXISTS (
    SELECT 1 FROM public.auctions
     WHERE closed_at IS NULL AND cancelled_at IS NULL AND ends_at <= now()
  );
  $cron$
);
