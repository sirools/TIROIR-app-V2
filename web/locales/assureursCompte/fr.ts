// Généré par design/generate.mjs depuis design/i18n/site/fr.json — ne pas modifier à la main.
//
// Partage avec un assureur, côté assuré : page tiroir.app/mon-compte/assureurs (web/pages/mon-compte/assureurs.tsx) et e-mails envoyés à l’assuré. Tutoiement : la page s’adresse à tous les comptes, offre gratuite comprise. {insurer} = nom de l’assureur. Autres langues : traductions à relire.
const assureursCompteFr = {
  lienCompte: {
    titre: 'Partage avec ton assureur',
    texte: 'Choisis ce que ton assureur peut voir de ton inventaire, et vois chacun de ses accès.',
    cta: 'Gérer',
  },
  meta: {
    title: 'Partage avec ton assureur — Tiroir',
  },
  titre: 'Partage avec ton assureur',
  intro: 'Partage ton inventaire avec ton assureur pour qu’un sinistre se règle plus vite. Tu choisis ce que tu partages, et tu coupes l’accès quand tu veux.',
  retour: 'Mon compte',
  vide: 'Tu ne partages rien avec un assureur pour l’instant.',
  ajouter: 'Partager avec un assureur',
  aucunPartenaire: 'Aucun assureur partenaire pour l’instant.',
  carte: {
    depuis: 'Partagé depuis le {date}',
    contrat: 'Contrat n° {ref}',
    collections: 'Collections partagées',
    sansCollection: 'Objets sans collection',
    prixAchat: 'Prix d’achat partagés',
    aucuneCollection: 'Aucune collection partagée',
    modifier: 'Modifier',
    couper: 'Couper l’accès',
    journal: 'Journal des accès',
    rapports: 'Rapports de sinistre',
  },
  form: {
    titreNouveau: 'Partager avec un assureur',
    titreModifier: 'Modifier le partage avec {insurer}',
    assureur: 'Assureur',
    choisir: 'Choisir…',
    contrat: 'N° de contrat',
    facultatif: 'facultatif',
    nom: 'Nom transmis à l’assureur',
    nomAide: 'Celui qui figure sur ton contrat, pour que ton assureur te reconnaisse.',
    collections: 'Ce que tu partages',
    collectionsAide: 'Coche les collections, une par une.',
    sansCollection: 'Objets sans collection',
    prixAchat: 'Partager aussi les prix d’achat',
    aucuneCollection: 'Tu n’as encore aucune collection.',
    recapTitre: 'Ce que {insurer} verra',
    recap: [
      'Pour chaque objet partagé : son nom, sa catégorie, son état, sa valeur estimée, ses photos, ses pièces jointes et sa date d’enregistrement dans Tiroir ; et son prix d’achat, seulement si tu as coché la case.',
      'Le nom et le n° de contrat saisis ci-dessus.',
      '{insurer} pourra créer un rapport de sinistre à partir de ces objets, sans jamais modifier ton inventaire.',
      'Chaque consultation est notée dans ton journal, sur cette page.',
      'Tu peux couper l’accès à tout moment, avec effet immédiat.',
    ],
    accord: 'J’accepte de partager ces données avec {insurer}.',
    valider: 'Partager',
    enregistrer: 'Enregistrer',
    annuler: 'Annuler',
    elargissement: 'Tu partages davantage qu’avant : ton accord est demandé à nouveau.',
  },
  couper: {
    question: '{insurer} ne pourra plus rien lire, y compris les rapports de sinistre déjà créés. Couper l’accès ?',
    oui: 'Couper l’accès',
    fait: 'Accès coupé. {insurer} ne voit plus rien.',
  },
  journal: {
    vide: 'Aucun accès pour l’instant.',
    list_policyholders: 't’a vu dans sa liste d’assurés',
    read_inventory: 'a consulté ton inventaire ({n} objets)',
    create_claim: 'a créé un rapport de sinistre ({n} objets)',
    read_claim: 'a consulté un rapport de sinistre',
    read_claim_pdf: 'a téléchargé un rapport de sinistre',
    refuse: 'refusé, l’accès était coupé',
    plus: 'Voir plus',
  },
  rapports: {
    vide: 'Aucun rapport de sinistre.',
    ligne: '{type} du {date} · {n} objets',
    pdf: 'PDF',
    types: {
      fire: 'Incendie',
      water: 'Dégât des eaux',
      theft: 'Vol',
      other: 'Sinistre',
    },
  },
  erreurs: {
    generique: 'Ça n’a pas marché. Réessaie dans un instant.',
    assureurRequis: 'Choisis un assureur.',
    nomRequis: 'Indique le nom transmis à l’assureur.',
    collectionsRequises: 'Choisis au moins une collection.',
    accordRequis: 'Coche la case pour donner ton accord.',
    dejaPartage: 'Tu partages déjà avec cet assureur : modifie le partage existant.',
  },
  emails: {
    rapport: {
      subject: '{insurer} a créé un rapport de sinistre',
      lines: [
        '{insurer} a créé un rapport de sinistre à partir de ton inventaire Tiroir : {type} du {date}, {n} objets.',
        'Tu le retrouves, avec son PDF, dans ton compte.',
        'Ce n’est pas toi ? Tu peux couper l’accès de {insurer} à tout moment, depuis la même page.',
      ],
      cta: 'Voir le rapport',
    },
    coupure: {
      subject: 'Tu as coupé l’accès de {insurer}',
      lines: [
        '{insurer} ne voit plus rien de ton inventaire, ni les rapports de sinistre déjà créés.',
        'Ce qu’il a pu télécharger avant reste chez lui, soumis à sa propre politique de confidentialité.',
      ],
      cta: 'Voir mes partages',
    },
    signature: 'L’équipe Tiroir',
  },
}

export type AssureursCompteCopy = typeof assureursCompteFr
export default assureursCompteFr
