-- Livraison à l'international : un port par zone, fixé par le vendeur, objet
-- par objet. shipping_cents (déjà là) reste le port pour la France ; deux
-- colonnes s'ajoutent pour l'Europe et le reste du monde. Absent = le vendeur
-- n'envoie pas dans cette zone. La commande garde la zone choisie par
-- l'acheteur : la page de paiement Stripe n'accepte que les pays de cette zone.
-- Additive : rien n'est supprimé ni réécrit.

ALTER TABLE public.market_sale_settings
  ADD COLUMN IF NOT EXISTS shipping_eu_cents    INTEGER NULL
    CHECK (shipping_eu_cents IS NULL OR shipping_eu_cents BETWEEN 0 AND 100000),
  ADD COLUMN IF NOT EXISTS shipping_world_cents INTEGER NULL
    CHECK (shipping_world_cents IS NULL OR shipping_world_cents BETWEEN 0 AND 100000);

-- Null pour une remise en main propre, et pour les commandes d'avant (France).
ALTER TABLE public.market_orders
  ADD COLUMN IF NOT EXISTS shipping_zone TEXT NULL
    CHECK (shipping_zone IS NULL OR shipping_zone IN ('fr', 'eu', 'world'));
