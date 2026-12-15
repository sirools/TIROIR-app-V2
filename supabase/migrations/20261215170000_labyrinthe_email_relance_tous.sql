-- Relance de tous les inscrits au labyrinthe Torix 360° (décision de
-- Clément, 15/12/2026) : le labyrinthe se referme à la fin de la collecte
-- Ulule, le 21/12, et la règle « au plus un message par mois » aurait
-- laissé 7 comptes sur 95. Elle est levée pour CET e-mail seulement :
-- l'écart 'message_recent' disparaît de labyrinthe_email_comptes().
--
-- Restent écartés, comme avant : les désinscrits, les adresses relais
-- d'Apple, les rebonds et signalements de spam, les contributeurs Ulule,
-- et qui a déjà reçu cette invitation (une seule fois par adresse).
-- Les autres e-mails (cycle de vie, campagne) gardent leur règle.
-- Même signature : les droits (service_role seulement) sont conservés.

CREATE OR REPLACE FUNCTION public.labyrinthe_email_comptes()
RETURNS TABLE (user_id UUID, email TEXT, name TEXT, ecart TEXT)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'auth'
AS $fn$
  SELECT u.id, lower(u.email::text), COALESCE(p.display_name, '')::text,
         CASE
           WHEN EXISTS (SELECT 1 FROM public.ulule_emails e
                         WHERE e.kind = 'labyrinthe' AND e.recipient_email = lower(u.email::text)) THEN 'deja_servi'
           WHEN ep.unsubscribed_at IS NOT NULL
             OR EXISTS (SELECT 1 FROM public.ambassadors a
                         WHERE a.email = lower(u.email::text) AND a.unsubscribed_at IS NOT NULL) THEN 'desinscrit'
           WHEN lower(u.email::text) LIKE '%@privaterelay.appleid.com' THEN 'relais_apple'
           WHEN EXISTS (SELECT 1 FROM public.email_sends es
                         WHERE es.user_id = u.id AND (es.bounced_at IS NOT NULL OR es.complained_at IS NOT NULL))
             OR EXISTS (SELECT 1 FROM public.ulule_emails e
                         WHERE e.recipient_email = lower(u.email::text)
                           AND (e.bounced_at IS NOT NULL OR e.complained_at IS NOT NULL)) THEN 'rebond'
           WHEN EXISTS (SELECT 1 FROM public.contributions c
                         WHERE c.is_paid AND c.contributor_email = lower(u.email::text)) THEN 'contributeur'
         END
    FROM auth.users u
    JOIN public.profiles p ON p.id = u.id
    LEFT JOIN public.email_preferences ep ON ep.user_id = u.id
   WHERE u.email IS NOT NULL
     AND u.email_confirmed_at IS NOT NULL
     AND u.banned_until IS NULL
     AND COALESCE(u.is_anonymous, FALSE) = FALSE;
$fn$;
