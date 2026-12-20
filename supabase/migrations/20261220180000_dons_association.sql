-- Don de l'acheteur à une association (idée du 20/12/2026, lib/charity.ts).
-- Le don s'ajoute au total payé, reste sur le solde Stripe de Tiroir (il
-- n'entre pas dans le transfert au vendeur) et se reverse à l'association.
-- Désactivé tant que CHARITY.liveForBuyers est faux : ces colonnes restent à 0.
ALTER TABLE public.market_orders
  ADD COLUMN IF NOT EXISTS donation_cents   INTEGER  NOT NULL DEFAULT 0 CHECK (donation_cents >= 0),
  ADD COLUMN IF NOT EXISTS donation_percent SMALLINT NULL CHECK (donation_percent IS NULL OR donation_percent BETWEEN 1 AND 50),
  ADD COLUMN IF NOT EXISTS donation_charity TEXT     NULL CHECK (donation_charity IS NULL OR char_length(donation_charity) BETWEEN 1 AND 80);

-- Un don sans association, ou une association sans don, n'a pas de sens.
ALTER TABLE public.market_orders
  DROP CONSTRAINT IF EXISTS market_orders_donation_coherent;
ALTER TABLE public.market_orders
  ADD CONSTRAINT market_orders_donation_coherent
  CHECK ((donation_cents = 0 AND donation_percent IS NULL AND donation_charity IS NULL)
      OR (donation_cents > 0 AND donation_percent IS NOT NULL AND donation_charity IS NOT NULL));
