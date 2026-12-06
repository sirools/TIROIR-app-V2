-- Parcours des joueurs du labyrinthe Torix 360° (accès personnels,
-- web/lib/labyrintheJoueur.ts) : qui est entré, qui a trouvé la sortie, qui
-- a abandonné, et de quoi couper un lien qui circule trop (revoque_at).
--
-- Le strict nécessaire : l'identifiant du parcours (u:<compte> pour un
-- inscrit, i:<compte du parrain>:<n> pour un invité), le compte, et des
-- dates. Ni adresse, ni prénom, ni adresse IP. Supprimé avec le compte.
--
-- Serveur seulement (clé de service) : RLS activée, aucune politique.
CREATE TABLE public.labyrinthe_parcours (
  sujet      TEXT PRIMARY KEY CHECK (sujet ~ '^(u|i):[0-9a-f-]{36}(:[1-3])?$'),
  compte     UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  entre_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  sorti_at   TIMESTAMPTZ,
  abandon_at TIMESTAMPTZ,
  revoque_at TIMESTAMPTZ
);
CREATE INDEX labyrinthe_parcours_compte_idx ON public.labyrinthe_parcours (compte);

ALTER TABLE public.labyrinthe_parcours ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.labyrinthe_parcours FROM PUBLIC, anon, authenticated;
