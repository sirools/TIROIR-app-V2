-- Conseils de Torix sur une vente (fonction sale-advice) : une réponse par
-- objet, demandée par le vendeur, gardée ici pour que les acheteurs la
-- lisent sans nouvel appel IA.
--   seller : où vendre (groupes trouvés par la recherche web), à qui, comment
--   buyer  : quoi vérifier, quelles questions poser, le prix au regard du marché
-- Écrite par la fonction (clé service) ; le vendeur lit la sienne ; les
-- acheteurs passent par les pages du site (clé service, partie buyer seule).
CREATE TABLE IF NOT EXISTS public.sale_advice (
  object_id  uuid PRIMARY KEY REFERENCES public.objects(id) ON DELETE CASCADE,
  user_id    uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  locale     text NOT NULL DEFAULT 'fr',
  seller     jsonb NOT NULL DEFAULT '{}'::jsonb,
  buyer      jsonb NOT NULL DEFAULT '{}'::jsonb,
  model      text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS sale_advice_user_id_idx ON public.sale_advice (user_id);

ALTER TABLE public.sale_advice ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "sale_advice: select own" ON public.sale_advice;
CREATE POLICY "sale_advice: select own" ON public.sale_advice
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id);
-- Aucune écriture par les comptes : seule la fonction (clé service) écrit.
