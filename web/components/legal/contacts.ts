// Adresses de contact citées dans les pages juridiques (identiques dans
// toutes les langues).
export const CONTACT_EMAIL = 'hello@tiroir.app'
export const SUPPORT_EMAIL = 'support@tiroir.app'
export const PRIVACY_EMAIL = 'privacy@tiroir.app'

/**
 * Démarches Business et Pro (devis, souscription, facturation) : l'adresse
 * du fondateur, décision du 2026-11-08. Seule source : la landing, la page
 * Tarifs et les CGU la lisent ici. Jamais d'adresse postale affichée.
 */
export const BUSINESS_EMAIL = 'clement.ougier@gmail.com'
export const BUSINESS_SUBJECT = 'Tiroir Business'
export const BUSINESS_MAILTO = `mailto:${BUSINESS_EMAIL}?subject=${encodeURIComponent(BUSINESS_SUBJECT)}`

/**
 * Médiateur de la consommation (Code de la consommation, L612-1) : à
 * désigner avant l'ouverture des paiements en ligne en production. Tant
 * qu'il est vide, les conditions des ventes ne le nomment pas.
 */
export const MEDIATOR: { name: string; url: string } | null = null
