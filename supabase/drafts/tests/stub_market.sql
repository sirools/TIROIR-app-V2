-- Base de test jetable pour market.sql : la table des objets (forme
-- réduite), un troisième et un quatrième compte. Après stub.sql.
CREATE TABLE IF NOT EXISTS public.objects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id),
  title text NOT NULL DEFAULT 'objet',
  status text NOT NULL DEFAULT 'owned',
  listing_platform text NULL,
  listed_at timestamptz NULL
);
INSERT INTO auth.users VALUES ('cccccccc-0000-0000-0000-000000000000'), ('dddddddd-0000-0000-0000-000000000000') ON CONFLICT DO NOTHING;
