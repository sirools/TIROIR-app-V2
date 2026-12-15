-- Cadeau du labyrinthe Torix 360° : un an de Premium offert à qui franchit
-- la porte dorée (décision de Clément, 15/12/2026 ; web/lib/labyrintheCadeau.ts).
--
-- Un code personnel par compte (clé primaire : le compte) : le même compte
-- retrouve toujours le même code, jamais un second. Le code est un code
-- promotionnel Stripe utilisable une fois, rattaché au coupon −100 % du
-- labyrinthe (variable STRIPE_COUPON_LABYRINTHE). Supprimé avec le compte.
--
-- Serveur seulement (clé de service) : RLS activée, aucune politique.
--
-- Version à réaligner sur celle que la base enregistre à l'application
-- (supabase/migrations/README.md).
CREATE TABLE public.labyrinthe_cadeaux (
  compte            UUID PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  code              TEXT NOT NULL UNIQUE CHECK (code ~ '^PORTE[A-HJ-NP-Z2-9]{8}$'),
  promotion_code_id TEXT NOT NULL UNIQUE,
  livemode          BOOLEAN NOT NULL,
  cree_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.labyrinthe_cadeaux ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.labyrinthe_cadeaux FROM PUBLIC, anon, authenticated;
