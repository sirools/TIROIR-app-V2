// Généré par design/generate.mjs depuis design/i18n/site/fr.json — ne pas modifier à la main.
//
// Page « Tiroir pour les assureurs », tiroir.app/assureurs (web/pages/assureurs.tsx). Public : assureurs, gestionnaires de sinistres. Vouvoiement. Règles : aucun chiffre de gain de temps (rien n’est mesuré) ; l’API n’existe pas encore, toujours « bientôt disponible » ; le rapport est un exemple reconstitué, machines et valeurs fictives ; l’histoire de 2017 reste anonyme (aucun nom, aucun lieu) ; aucun prix affiché. Autres langues : traductions à relire.
const assureursFr = {
  meta: {
    title: 'Tiroir pour les assureurs — l’inventaire existe avant le sinistre',
    description: 'Avec Tiroir, l’inventaire de vos assurés existe déjà avant le sinistre : photos, valeur estimée, date d’enregistrement. Le dossier se règle plus vite. Demandez une démo.',
  },
  hero: {
    badge: 'Tiroir pour les assureurs',
    titre: 'Quand tout a brûlé, il reste le tiroir.',
    sub: 'L’inventaire de vos assurés existe déjà avant le sinistre : chaque objet photographié, sa valeur estimée, sa date d’enregistrement. Le dossier se règle plus vite.',
    cta: 'Demander une démo',
    secondaire: 'Voir un exemple de rapport',
  },
  histoire: {
    eyebrow: 'Une histoire vraie',
    titre: 'Un atelier, un incendie, une liste à refaire',
    paragraphes: [
      'En 2017, un incendie détruit un atelier. Toutes les machines à bois ont fondu.',
      'Elles ont été remboursées. Mais il a fallu du temps pour reconstituer la liste des biens perdus : ce qui se trouvait dans l’atelier, dans quel état, pour quelle valeur.',
      'Ce temps-là, l’assuré et le gestionnaire du dossier le passent à chercher ce qui n’existe plus.',
    ],
    chute: 'Avec Tiroir, la liste aurait existé avant l’incendie.',
  },
  rapport: {
    eyebrow: 'Le rapport de sinistre',
    titre: 'Le rapport que Tiroir aurait produit pour cet atelier',
    sub: 'L’assuré photographie ses biens au fil de l’eau. Le jour du sinistre, il déclare les objets perdus : le rapport se constitue à partir de son inventaire, avec les photos prises avant.',
    avertissement: 'Exemple reconstitué : les machines, les valeurs et les dates ci-dessous sont fictives.',
    titreDoc: 'Rapport de sinistre',
    exemple: 'Exemple',
    assure: 'Assuré',
    assureValeur: 'Atelier de menuiserie (fictif)',
    sinistre: 'Sinistre',
    sinistreValeur: 'Incendie, 2017',
    objets: 'Objets déclarés perdus',
    colonnes: {
      photo: 'Photo',
      objet: 'Objet',
      etat: 'État',
      valeur: 'Valeur estimée',
      enregistre: 'Enregistré le',
    },
    photo: 'Photo prise par l’assuré',
    total: 'Valeur totale estimée',
    mention: 'Les valeurs estimées sont un ordre de grandeur, pas une expertise.',
    genere: 'Généré par Tiroir à partir de l’inventaire de l’assuré.',
    pdf: 'Télécharger l’exemple en PDF',
    machines: {
      scieFormat: {
        nom: 'Scie à format',
        categorie: 'Machine à bois',
        etat: 'Bon état',
      },
      raboteuse: {
        nom: 'Dégauchisseuse-raboteuse',
        categorie: 'Machine à bois',
        etat: 'Bon état',
      },
      toupie: {
        nom: 'Toupie',
        categorie: 'Machine à bois',
        etat: 'État correct',
      },
      scieRuban: {
        nom: 'Scie à ruban',
        categorie: 'Machine à bois',
        etat: 'Très bon état',
      },
      mortaiseuse: {
        nom: 'Mortaiseuse à mèche',
        categorie: 'Machine à bois',
        etat: 'État correct',
      },
      aspiration: {
        nom: 'Aspiration à copeaux',
        categorie: 'Équipement d’atelier',
        etat: 'Bon état',
      },
    },
    points: [
      {
        titre: 'Des photos d’avant',
        texte: 'Chaque objet est photographié par l’assuré au moment où il l’enregistre, bien avant le sinistre.',
      },
      {
        titre: 'Une date qui fait foi',
        texte: 'La date d’enregistrement dans Tiroir est conservée pour chaque objet.',
      },
      {
        titre: 'Un document prêt à transmettre',
        texte: 'Le rapport s’exporte en PDF, objet par objet, avec la valeur estimée de chacun.',
      },
    ],
  },
  api: {
    eyebrow: 'L’API assureurs',
    badge: 'Bientôt disponible',
    titre: 'L’inventaire de l’assuré, directement dans vos outils',
    sub: 'L’API assureurs est en préparation. Elle vous permettra, avec l’accord de l’assuré, d’accéder à son inventaire et à son rapport de sinistre.',
    points: [
      {
        titre: 'L’inventaire partagé',
        texte: 'Les objets que l’assuré a choisi de partager : photos, catégorie, état, valeur estimée, date d’enregistrement.',
      },
      {
        titre: 'Le rapport de sinistre',
        texte: 'Les objets déclarés perdus, en JSON pour vos outils ou en PDF pour le dossier.',
      },
      {
        titre: 'En lecture seule',
        texte: 'Vous consultez ; l’inventaire reste celui de l’assuré, qui seul peut le modifier.',
      },
    ],
    consentement: {
      titre: 'Rien n’est partagé sans l’accord de l’assuré',
      points: [
        'L’assuré active le partage avec son assureur depuis son compte, et choisit les collections partagées, une par une.',
        'Il peut couper l’accès à tout moment, avec effet immédiat.',
        'Chaque consultation de l’assureur est journalisée, et l’assuré la voit dans son compte.',
        'Aucune donnée ne sort sans consentement actif, conformément au RGPD.',
      ],
    },
  },
  tarif: {
    eyebrow: 'Tarif',
    titre: 'Sur devis, après la démo',
    texte: 'Le tarif dépend du nombre de vos assurés qui utilisent Tiroir et du temps gagné sur la gestion de vos sinistres, que nous évaluerons ensemble.',
  },
  demo: {
    eyebrow: 'Demander une démo',
    titre: 'Voyons ensemble ce que Tiroir change pour vos dossiers',
    sub: 'Laissez-nous vos coordonnées : nous vous recontactons pour organiser une démonstration.',
    champs: {
      nom: 'Nom',
      societe: 'Société',
      fonction: 'Fonction',
      email: 'E-mail professionnel',
      assures: 'Nombre d’assurés',
      message: 'Message',
    },
    facultatif: 'facultatif',
    choisir: 'Choisir…',
    tranches: {
      moins10k: 'Moins de 10 000',
      de10kA100k: '10 000 à 100 000',
      de100kA1m: '100 000 à 1 million',
      plus1m: 'Plus d’1 million',
    },
    envoyer: 'Demander une démo',
    envoi: 'Envoi…',
    succesTitre: 'Merci, votre demande est bien partie.',
    succes: 'Nous vous recontactons très vite à l’adresse indiquée.',
    erreur: 'L’envoi n’a pas abouti. Réessayez, ou écrivez-nous directement à {email}.',
    invalide: 'Vérifiez les champs signalés.',
    requis: 'Champ obligatoire',
    emailInvalide: 'Adresse e-mail invalide',
    mention: 'Les informations saisies servent uniquement à répondre à votre demande de démo. Elles sont transmises par e-mail à l’équipe Tiroir ({email}), ne sont pas enregistrées dans notre base de données et sont conservées au plus trois ans après notre dernier échange. Vous pouvez demander leur rectification ou leur effacement à tout moment à {privacy}.',
    confidentialite: 'Politique de confidentialité',
  },
}

export type AssureursCopy = typeof assureursFr
export default assureursFr
