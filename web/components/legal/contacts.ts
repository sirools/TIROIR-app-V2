// Adresses de contact citées dans les pages juridiques (identiques dans
// toutes les langues).
export const CONTACT_EMAIL = 'hello@tiroir.app'
export const SUPPORT_EMAIL = 'support@tiroir.app'
export const PRIVACY_EMAIL = 'privacy@tiroir.app'

/**
 * Médiateur de la consommation (Code de la consommation, L612-1) : à
 * désigner avant l'ouverture des paiements en ligne en production. Tant
 * qu'il est vide, les conditions des ventes ne le nomment pas.
 */
export const MEDIATOR: { name: string; url: string } | null = null
