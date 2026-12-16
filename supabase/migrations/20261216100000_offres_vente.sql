-- ================================================================
-- 20261216100000_offres_vente.sql
-- « Faire une offre » depuis la fiche de vente d'un objet partagé
-- (/s/<jeton>/<objet>/vente) : l'offre part dans la messagerie privée,
-- comme « Contacter le vendeur » d'une enchère.
--
--   threads.object_id    un fil 'annonce' peut désormais être lié à un
--                        objet (fiche de vente) au lieu d'une enchère ;
--   threads.share_token  le partage par lequel l'acheteur est arrivé : le
--                        rappel en tête du fil y ramène ;
--   sale_offers          les montants proposés dans un fil, avec leur
--                        suite (ouverte, acceptée, refusée, contre-offre,
--                        close). Le texte libre reste dans thread_messages,
--                        chiffré ; ici seulement le montant.
--
-- Unicité : un seul fil par couple objet + acheteur
-- ('offre:<objet>:u:<compte>' ou 'offre:<objet>:h:<empreinte>').
--
-- Accès : aucune politique RLS, comme la messagerie. Tout passe par les
-- routes du site (web/lib/offerServer.ts) avec la clé service.
--
-- Additive : une colonne nulle et une contrainte élargie sur threads (les
-- fils existants la respectent), une table neuve. Le code déjà déployé
-- n'en voit rien.
-- ================================================================

ALTER TABLE public.threads
  ADD COLUMN IF NOT EXISTS object_id   UUID NULL REFERENCES public.objects(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS share_token TEXT NULL;

ALTER TABLE public.threads DROP CONSTRAINT IF EXISTS threads_kind_auction;
ALTER TABLE public.threads
  ADD CONSTRAINT threads_kind_auction CHECK (
    (kind = 'annonce' AND (auction_id IS NOT NULL OR object_id IS NOT NULL))
    OR (kind = 'direct' AND auction_id IS NULL AND object_id IS NULL)
  );

CREATE INDEX IF NOT EXISTS threads_object_idx ON public.threads (object_id) WHERE object_id IS NOT NULL;

COMMENT ON COLUMN public.threads.object_id IS
  'Objet de la fiche de vente (offre hors enchere). Nul pour un fil d enchere ou direct.';
COMMENT ON COLUMN public.threads.share_token IS
  'Partage par lequel l acheteur est arrive : lien de retour vers la fiche de vente.';

CREATE TABLE IF NOT EXISTS public.sale_offers (
  id                 UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id          UUID          NOT NULL REFERENCES public.threads(id) ON DELETE CASCADE,
  object_id          UUID          NOT NULL REFERENCES public.objects(id) ON DELETE CASCADE,
  -- Qui propose : l'acheteur (offre) ou le vendeur (contre-proposition).
  author_role        TEXT          NOT NULL CHECK (author_role IN ('buyer', 'seller')),
  amount             NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  currency           TEXT          NOT NULL DEFAULT 'EUR' CHECK (currency ~ '^[A-Z]{3}$'),
  status             TEXT          NOT NULL DEFAULT 'open'
                     CHECK (status IN ('open', 'accepted', 'declined', 'countered', 'closed')),
  -- Nul tant que l'invité n'a pas confirmé son adresse (comme son message).
  delivered_at       TIMESTAMPTZ   NULL,
  -- Nul si l'e-mail au destinataire n'est pas parti (quota Resend…) :
  -- signalé dans le fil, la conversation reste à jour dans Tiroir.
  notified_at        TIMESTAMPTZ   NULL,
  answered_at        TIMESTAMPTZ   NULL,
  created_at         TIMESTAMPTZ   NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS sale_offers_thread_idx ON public.sale_offers (thread_id, created_at DESC);
CREATE INDEX IF NOT EXISTS sale_offers_object_idx ON public.sale_offers (object_id, status);

ALTER TABLE public.sale_offers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sale_offers FROM anon, authenticated;

COMMENT ON TABLE public.sale_offers IS
  'Offres de prix dans un fil de la messagerie (fiche de vente). Sans politique RLS : routes du site seulement (cle service).';
