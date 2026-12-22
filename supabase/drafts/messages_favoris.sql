-- messages_favoris.sql — les contacts favoris de la messagerie : « je
-- garde cette personne en tête de mes messages ». Privé : la personne
-- mise en favori n'en sait rien.
--
-- Comme le reste de la messagerie, aucune politique RLS : tout passe par le
-- site (web/lib/contacts.ts), avec la clé service. Additif, rejouable.
BEGIN;
CREATE TABLE IF NOT EXISTS public.message_favorites (
  user_id    UUID        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  contact_id UUID        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, contact_id),
  CONSTRAINT message_favorites_not_self CHECK (user_id <> contact_id)
);
ALTER TABLE public.message_favorites ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.message_favorites FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.message_favorites TO service_role;
COMMIT;
