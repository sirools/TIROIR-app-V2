-- liens_annonces.sql — garder le lien d'une annonce déposée à la main
-- (Vestiaire Collective, Vinted, Selency, Reverb, Leboncoin).
--
-- La table des diffusions (20261215114928_channel_selling.sql) n'acceptait
-- qu'eBay et Nextdoor. On élargit la liste : aucune donnée modifiée, droits
-- inchangés (service_role seul), rejouable. Code : web/lib/listingLinks.ts.
BEGIN;
ALTER TABLE public.channel_listings DROP CONSTRAINT IF EXISTS channel_listings_channel_check;
ALTER TABLE public.channel_listings ADD CONSTRAINT channel_listings_channel_check
  CHECK (channel IN ('ebay', 'nextdoor', 'vinted', 'vestiaire_collective', 'selency', 'reverb', 'leboncoin'));
COMMIT;
