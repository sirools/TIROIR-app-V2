// Généré par design/generate.mjs depuis design/i18n/site/fr.json — ne pas modifier à la main.
//
// Page de remerciement de Noël (/merci-noel), où Clément envoie chaque
// contributeur de la cagnotte Ulule. Hors navigation, noindex. Français
// seulement (section optionnelle, web/locales/noel/index.ts). Grand public :
// tutoiement. Adresse et date de fin de la cagnotte : lib/crowdfunding.ts.
const noelFr = {
  meta: {
    title: 'Merci, de la part de Tiroir',
    description: 'Cette année, chaque sapin compte. Chaque soutien aussi.',
    imageAlt: 'Une pépinière de sapins sous la neige, illuminée par une traînée de lumière dorée.',
  },
  // Sur-titre tant que la cagnotte est ouverte ; eyebrowEnded à partir du 22 décembre.
  eyebrowLive: 'Campagne Ulule · jusqu’au 21 décembre',
  eyebrowEnded: 'Campagne Ulule · décembre 2026',
  // Avec le prénom du lien (?prenom=), nettoyé : lib/merciNoel.ts.
  titleNamed: 'Merci, {prenom}.',
  title: 'Merci.',
  subtitle: 'Cette année, chaque sapin compte. Chaque soutien aussi.',
  message: 'Tu viens de contribuer à la cagnotte de Tiroir. Merci de me faire confiance. Grâce à toi, Tiroir grandit : une photo, et chacun sait ce qu’il possède, du sapin dans le champ à l’objet au fond du tiroir.',
  // À valider par Clément avant la mise en ligne.
  reward: 'Si tu as choisi une contrepartie, elle arrive par e-mail en décembre.',
  share: {
    title: 'Allume un sapin de plus',
    text: 'La cagnotte reste ouverte jusqu’au 21 décembre. Envoie-la à une personne qui aime les belles idées.',
    copy: 'Copier le lien de la cagnotte',
    copied: 'Lien copié',
    open: 'Voir la cagnotte',
    openLabel: 'Voir la cagnotte (nouvel onglet)',
  },
  // Remplace le bloc partage à partir du 22 décembre 2026.
  ended: 'La campagne est terminée. Merci à toutes celles et ceux qui l’ont portée.',
  replay: 'Rejouer',
  replayLabel: 'Rejouer l’animation',
  signature: 'Clément, fondateur de Tiroir',
  // Pied de page ; {email} devient un lien mailto.
  question: 'Une question ? {email}',
  home: 'Tiroir, page d’accueil',
  // Description textuelle de la scène animée, lue par les lecteurs d’écran.
  scene: 'Une pépinière de sapins sous la neige, à l’heure bleue. Une main tient un téléphone dont l’écran s’allume : une traînée de lumière dorée en sort et file de sapin en sapin, du plus proche au plus lointain. Chaque sapin touché s’illumine et porte un petit chiffre lumineux, comme si la magie les comptait un à un.',
}

export type NoelCopy = typeof noelFr
export default noelFr
