-- ================================================================
-- 20261216170000_offres_une_reservation.sql
-- Audit des ventes (v4/docs/audit-ventes-2026-12.md, point 3) : une seule
-- offre acceptée par objet. Testé en préprod le 16/12/2026 : deux
-- acceptations simultanées (deux fils, deux onglets) réservaient deux fois
-- le même objet. L'index unique tranche en base ; la seconde reçoit une
-- erreur 23505 que le site traduit en « déjà réservé ».
--
-- Additive. En prod au 16/12/2026 : aucune offre, donc aucun doublon.
-- ================================================================

CREATE UNIQUE INDEX IF NOT EXISTS sale_offers_one_accepted
  ON public.sale_offers (object_id) WHERE status = 'accepted';
