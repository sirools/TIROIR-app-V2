-- « J'aime » sur les objets d'un partage (vente de vêtements, 20/12/2026).
--
-- Tout le monde peut aimer, même sans compte. Un visiteur est reconnu par
-- `visitor_key` : « u:<compte> » s'il est connecté, « a:<empreinte> » sinon
-- (empreinte SHA-256 d'un identifiant tiré au hasard et gardé dans un
-- cookie de son navigateur). Un « j'aime » par visiteur et par objet.
--
-- `user_id` n'est rempli que pour un compte connecté : c'est ce qui permet
-- au vendeur de voir QUI aime la pièce. Le visiteur en est prévenu sous le
-- cœur. `ip_hash` (empreinte, jamais l'adresse) sert seulement à limiter les
-- clics en rafale.
--
-- Lecture et écriture par le serveur seulement (clé de service) : RLS
-- activée, aucune règle, donc rien n'est lisible avec la clé publique.
-- Additive : rien n'est supprimé ni réécrit.

CREATE TABLE IF NOT EXISTS public.object_likes (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  object_id   UUID        NOT NULL REFERENCES public.objects(id) ON DELETE CASCADE,
  seller_id   UUID        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  share_token TEXT        NOT NULL,
  visitor_key TEXT        NOT NULL CHECK (char_length(visitor_key) BETWEEN 3 AND 80),
  user_id     UUID        NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  ip_hash     TEXT        NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (object_id, visitor_key)
);

CREATE INDEX IF NOT EXISTS object_likes_seller_idx ON public.object_likes (seller_id, object_id);
CREATE INDEX IF NOT EXISTS object_likes_ip_idx ON public.object_likes (ip_hash, created_at);

ALTER TABLE public.object_likes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.object_likes FROM anon, authenticated;
