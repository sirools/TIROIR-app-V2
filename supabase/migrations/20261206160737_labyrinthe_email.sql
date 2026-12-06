-- E-mail « Un labyrinthe t'attend » (décembre 2026) : l'invitation des
-- inscrits de Tiroir au labyrinthe Torix 360°, chacun avec son lien
-- personnel (web/lib/labyrintheJoueur.ts). Envoyé depuis le back-office
-- (Ulule), une seule fois par adresse, journalisé dans ulule_emails.
--
-- À qui : les comptes dont l'adresse est confirmée, SAUF
--   - les désinscrits (email_preferences, ou ambassadeur désinscrit) ;
--   - les adresses relais d'Apple (@privaterelay.appleid.com) : elles
--     rebondissent tant que l'expéditeur n'est pas déclaré chez Apple ;
--   - les adresses qui ont déjà rebondi ou signalé un message comme spam ;
--   - les comptes qui ont reçu un message de Tiroir depuis moins de 30 jours
--     (promesse du pied des e-mails : « au plus un message par mois ») ;
--   - les contributeurs Ulule : ils ont déjà leur accès (clé partagée).
-- Additive : aucune donnée existante n'est modifiée.

ALTER TABLE public.ulule_emails DROP CONSTRAINT IF EXISTS ulule_emails_kind_check;
ALTER TABLE public.ulule_emails ADD CONSTRAINT ulule_emails_kind_check
  CHECK (kind IN ('prelaunch', 'launch', 'reminder', 'last48h', 'recap', 'thanks', 'labyrinthe'));

-- ── Les comptes joignables, avec la raison de chaque mise à l'écart ──
CREATE FUNCTION public.labyrinthe_email_comptes()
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
           WHEN EXISTS (SELECT 1 FROM public.email_sends es
                         WHERE es.user_id = u.id AND es.status = 'sent'
                           AND es.sent_at > now() - INTERVAL '30 days') THEN 'message_recent'
         END
    FROM auth.users u
    JOIN public.profiles p ON p.id = u.id
    LEFT JOIN public.email_preferences ep ON ep.user_id = u.id
   WHERE u.email IS NOT NULL
     AND u.email_confirmed_at IS NOT NULL
     AND u.banned_until IS NULL
     AND COALESCE(u.is_anonymous, FALSE) = FALSE;
$fn$;
REVOKE EXECUTE ON FUNCTION public.labyrinthe_email_comptes() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.labyrinthe_email_comptes() TO service_role;

-- ── Qui reste à servir ────────────────────────────────────────────
-- Garantit d'abord un jeton de désinscription à chacun (instruction
-- séparée, comme claim_lifecycle_recipients), puis rend le lot.
CREATE FUNCTION public.labyrinthe_email_recipients(p_limit INTEGER)
RETURNS TABLE (user_id UUID, email TEXT, name TEXT, unsubscribe_token UUID)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'auth'
AS $fn$
#variable_conflict use_column
BEGIN
  -- Garde-fou légal : pas d'envoi sans l'identification de l'expéditeur.
  IF COALESCE((SELECT btrim(email_postal_address) FROM public.app_settings WHERE id = 1), '') = '' THEN
    RAISE EXCEPTION 'EMAIL_POSTAL_ADDRESS_MISSING: renseigner app_settings.email_postal_address avant tout envoi';
  END IF;

  INSERT INTO public.email_preferences (user_id)
  SELECT c.user_id FROM public.labyrinthe_email_comptes() c WHERE c.ecart IS NULL
  ON CONFLICT (user_id) DO NOTHING;

  RETURN QUERY
  SELECT c.user_id, c.email, c.name, ep.unsubscribe_token
    FROM public.labyrinthe_email_comptes() c
    JOIN public.email_preferences ep ON ep.user_id = c.user_id
   WHERE c.ecart IS NULL
   ORDER BY c.email
   LIMIT p_limit;
END;
$fn$;
REVOKE EXECUTE ON FUNCTION public.labyrinthe_email_recipients(INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.labyrinthe_email_recipients(INTEGER) TO service_role;

-- ── Compteurs du back-office (des nombres, aucune adresse) ────────
CREATE FUNCTION public.labyrinthe_email_counts()
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $fn$
  SELECT jsonb_build_object(
    'sent',   (SELECT count(*) FROM public.ulule_emails e WHERE e.kind = 'labyrinthe' AND e.status = 'sent'),
    'failed', (SELECT count(*) FROM public.ulule_emails e WHERE e.kind = 'labyrinthe' AND e.status = 'failed'),
    'to_send', count(*) FILTER (WHERE c.ecart IS NULL),
    'ecartes', jsonb_build_object(
      'desinscrit',     count(*) FILTER (WHERE c.ecart = 'desinscrit'),
      'relais_apple',   count(*) FILTER (WHERE c.ecart = 'relais_apple'),
      'rebond',         count(*) FILTER (WHERE c.ecart = 'rebond'),
      'contributeur',   count(*) FILTER (WHERE c.ecart = 'contributeur'),
      'message_recent', count(*) FILTER (WHERE c.ecart = 'message_recent')
    )
  )
  FROM public.labyrinthe_email_comptes() c;
$fn$;
REVOKE EXECUTE ON FUNCTION public.labyrinthe_email_counts() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.labyrinthe_email_counts() TO service_role;
