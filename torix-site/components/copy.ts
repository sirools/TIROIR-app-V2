// Textes de torixai.app, en français et en anglais. Prestations
// professionnelles : vouvoiement en français.
//
// Règle : ce qui n'existe pas encore est annoncé comme tel (« en
// développement », « en préparation »). Aucun paiement sur ce site.

export const SITE_URL = 'https://torixai.app'
// Adresse qui reçoit les demandes du formulaire (pages/api/contact.ts).
export const CONTACT_EMAIL = 'clement.ougier@gmail.com'

export type Lang = 'fr' | 'en'
export type PathId = 'attente' | 'residence' | 'lab' | 'devis'
export const PATHS: Record<Lang, string> = { fr: '/', en: '/en' }

/** Jours d'un programme : `sure` certains, jusqu'à `max` possibles, sur 14. */
type Programme = { days: string; sure: number; max: number; title: string; text: string; price: string }
type Card = { label: string; title: string; text: string }

export type Copy = {
  title: string
  description: string
  skip: string
  nav: { vision: string; programmes: string; lab: string; waitlist: string }
  hero: { kicker: string; title: [string, string]; text: string; cta: string; more: string; left: string; right: string }
  vision: { label: string; title: string; claim: string; text: string }
  ecosystem: { label: string; title: string; text: string; status: string; cta: string; items: Card[] }
  programmes: {
    label: string; title: string; text: string; items: Programme[]; note: string
    nowTitle: string; nowText: string; nowItems: Card[]; nowCta: string
  }
  residency: {
    label: string; title: string; paragraphs: string[]; included: string; caveat: string
    priceLabel: string; price: string; session: string; detail: string; small: string; cta: string
  }
  plans: { label: string; title: string; text: string; status: string; items: { title: string; text: string }[]; cta: string }
  lab: { label: string; title: string; text: string; status: string; concept: string; items: string[]; cta: string }
  closing: { label: string; title: string; text: string; note: string }
  join: {
    label: string; title: string; text: string; legend: string
    name: string; email: string; emailHint: string
    paths: Record<PathId, { tab: string; field: string; cta: string; subject: string }>
    about: string; privacy: string; sending: string; sent: string; failed: string; failedLink: string
  }
  footer: { torix: string; by: string; tiroirUrl: string }
  other: { lang: Lang; label: string }
}

export const COPY: Record<Lang, Copy> = {
  fr: {
    title: 'Torix — l’IA au service des indépendants',
    description: 'Torix accompagne les designers, développeurs et entrepreneurs indépendants : compétences, missions, programmes et nouveaux produits. Par Clément Ougier, fondateur de Tiroir.',
    skip: 'Aller au contenu',
    nav: { vision: 'La vision', programmes: 'Programmes', lab: 'Le Lab', waitlist: 'Liste d’attente' },
    hero: {
      kicker: 'L’IA au service des indépendants.',
      title: ['Create. Connect.', 'Build tomorrow.'],
      text: 'Créer, structurer ses compétences, trouver des missions et développer de nouveaux produits. Torix accompagne les indépendants qui construisent demain.',
      cta: 'Rejoindre la liste d’attente',
      more: 'Découvrir la vision',
      left: 'Pour les esprits curieux. Et ceux qui font.',
      right: 'Designers / Développeurs / Indépendants',
    },
    vision: {
      label: '01 / L’intelligence collective',
      title: 'Le futur ne se prédit pas. Il se construit ensemble.',
      claim: 'L’IA ouvre des possibles. La créativité leur donne un sens.',
      text: 'Torix accompagne les designers, développeurs et entrepreneurs indépendants. Un écosystème en construction pour relier vos compétences, vos opportunités et vos idées de produits.',
    },
    ecosystem: {
      label: 'L’écosystème Torix',
      title: 'Vos ambitions. Quatre façons d’avancer.',
      text: 'Quatre services en développement. Dites-nous lequel vous attendez.',
      status: 'En développement',
      cta: 'Manifester mon intérêt',
      items: [
        { label: '01 / Comprendre son potentiel', title: 'Torix Skills', text: 'Cartographier ses compétences, identifier ses forces et développer son potentiel professionnel.' },
        { label: '02 / Relier les talents', title: 'Torix Match', text: 'Identifier des opportunités professionnelles pertinentes et accélérer sa recherche de missions.' },
        { label: '03 / Passer à la création', title: 'Torix Studio', text: 'Créer des sites internet, des prototypes et des produits numériques grâce à l’intelligence artificielle.' },
        { label: '04 / Construire ensemble', title: 'Torix Ventures', text: 'Explorer de nouvelles idées entrepreneuriales et construire des projets collectifs.' },
      ],
    },
    programmes: {
      label: '02 / Les programmes',
      title: 'Moins de théorie. Plus de possibles.',
      text: 'Des formats d’apprentissage en préparation, du premier essai au projet accompagné.',
      items: [
        { days: '1 jour', sure: 1, max: 1, title: 'Masterclass découverte', text: 'Comprendre les fondamentaux et créer vos premiers essais avec l’IA.', price: '150 €' },
        { days: '7 jours', sure: 7, max: 7, title: 'Sprint IA', text: 'Explorer les outils et transformer une idée en premier prototype.', price: '750 €' },
        { days: '7 jours', sure: 7, max: 7, title: 'Sprint accompagné', text: 'Avancer sur votre projet avec un accompagnement personnalisé.', price: '1 000 €' },
        { days: '7 à 14 jours', sure: 7, max: 14, title: 'Torix Creative Residency', text: 'Programme immersif, hébergement et repas inclus. 600 € HT par jour et par participant.', price: '4 200 € HT / 7 jours' },
      ],
      note: 'Masterclass et sprints : tarifs indicatifs à confirmer. Aucune date n’est encore fixée.',
      nowTitle: 'Disponible dès maintenant',
      nowText: 'Trois prestations d’UX design, sur devis.',
      nowItems: [
        { label: 'Individuel ou petit groupe', title: 'Cours d’UX design', text: 'Comprendre les utilisateurs, structurer un parcours, prototyper, tester.' },
        { label: 'Demi-journée ou journée', title: 'Workshops en coworking', text: 'Des ateliers dans votre espace, pour vos membres.' },
        { label: 'Au forfait ou à la journée', title: 'Missions de design produit', text: 'Interfaces et produits, en particulier autour de l’IA, jusqu’à la mise en production.' },
      ],
      nowCta: 'Demander un devis',
    },
    residency: {
      label: 'Torix Creative Residency / En préparation',
      title: 'Du temps pour créer. Un cadre pour aller plus loin.',
      paragraphs: [
        '7 à 14 jours, de 1 à 5 participants. Une immersion pour designers, développeurs et créatifs indépendants.',
        'Stratégie UX, Product Design et IA. Création de sites avec Framer, accès aux équipements technologiques et collaboration autour du développement de Torix.',
      ],
      included: 'Hébergement et repas inclus.',
      caveat: 'Le lieu, les dates et les disponibilités ne sont pas encore confirmés. Une candidature n’est ni une réservation ni un engagement de paiement.',
      priceLabel: 'Par jour et par participant',
      price: '600 € HT',
      session: 'Session de 7 jours : 4 200 € HT',
      detail: '14 jours : 8 400 € HT par participant. TVA applicable et total TTC précisés dans le devis avant tout engagement.',
      small: 'Candidature sans paiement. Conditions définitives à confirmer avant réservation.',
      cta: 'Candidater à la résidence',
    },
    plans: {
      label: 'Torix AI / Abonnements en conception',
      title: 'Prolonger l’expérience, au quotidien.',
      text: 'Après la résidence, un environnement pour continuer à créer et développer votre activité. Périmètres, tarifs et date de lancement restent à définir.',
      status: 'En conception · Tarif à venir',
      items: [
        { title: 'Essential', text: 'Un assistant IA personnel.' },
        { title: 'Pro', text: 'Création, organisation et recherche de missions.' },
        { title: 'Studio', text: 'Collaboration et ressources technologiques avancées.' },
      ],
      cta: 'Rejoindre la liste d’attente',
    },
    lab: {
      label: '03 / Torix Lab',
      title: 'L’inconnu est un terrain de jeu.',
      text: 'Une recherche ouverte, à la croisée du design, des systèmes intelligents et de l’entrepreneuriat. Les six axes sont au stade de concept ; aucun prototype ni service n’est encore disponible.',
      status: 'Concept / Explorations à initier',
      concept: 'Concept',
      items: ['Intelligence artificielle spécialisée', 'Product Design', 'Internet des objets', 'Optimisation énergétique', 'Anticipation et planification', 'Prototypage de nouvelles entreprises'],
      cta: 'Proposer une collaboration',
    },
    closing: {
      label: 'Le prochain chapitre s’écrit à plusieurs.',
      title: 'Et si demain commençait avec vous ?',
      text: 'Une liste d’attente, une candidature ou une idée de collaboration : choisissez votre prochaine étape.',
      note: 'Préouverture · aucun paiement ni réservation à ce stade.',
    },
    join: {
      label: 'Prendre part à Torix',
      title: 'Choisissez votre chemin.',
      text: 'Un seul formulaire, quatre demandes possibles. Clément vous répond par e-mail.',
      legend: 'Votre demande',
      name: 'Nom',
      email: 'E-mail',
      emailHint: 'vous@exemple.fr',
      paths: {
        attente: { tab: 'Liste d’attente', field: 'Votre activité', cta: 'Rejoindre la liste d’attente', subject: 'Liste d’attente Torix' },
        residence: { tab: 'Résidence', field: 'Votre projet et vos attentes', cta: 'Candidater à la résidence', subject: 'Candidature à la résidence Torix' },
        lab: { tab: 'Collaboration Lab', field: 'Votre idée de collaboration', cta: 'Proposer une collaboration', subject: 'Collaboration Torix Lab' },
        devis: { tab: 'Devis UX', field: 'Votre besoin', cta: 'Demander un devis', subject: 'Demande de devis' },
      },
      about: 'À propos de',
      privacy: 'Votre message est transmis par e-mail à Clément Ougier, grâce au service d’envoi Resend. Il sert uniquement à vous répondre ; pour la liste d’attente, à vous prévenir du lancement. Vous pouvez demander sa suppression quand vous voulez.',
      sending: 'Envoi en cours…',
      sent: 'Merci, votre demande est bien partie. Clément vous répondra par e-mail.',
      failed: 'L’envoi n’a pas fonctionné. Votre message est toujours là : réessayez, ou',
      failedLink: 'envoyez-le depuis votre messagerie',
    },
    footer: { torix: 'Torix est aussi l’intelligence artificielle de', by: 'Par Clément Ougier, à Paris.', tiroirUrl: 'https://tiroir.app' },
    other: { lang: 'en', label: 'English' },
  },

  en: {
    title: 'Torix — AI for independents',
    description: 'Torix supports independent designers, developers and entrepreneurs: skills, client work, programs and new products. By Clément Ougier, founder of Tiroir.',
    skip: 'Skip to content',
    nav: { vision: 'Vision', programmes: 'Programs', lab: 'The Lab', waitlist: 'Waitlist' },
    hero: {
      kicker: 'AI for independents.',
      title: ['Create. Connect.', 'Build tomorrow.'],
      text: 'Create, map your skills, find client work and develop new products. Torix supports the independents who are building tomorrow.',
      cta: 'Join the waitlist',
      more: 'Discover the vision',
      left: 'For curious minds. And those who make.',
      right: 'Designers / Developers / Independents',
    },
    vision: {
      label: '01 / Collective intelligence',
      title: 'The future can’t be predicted. We build it together.',
      claim: 'AI opens up possibilities. Creativity gives them meaning.',
      text: 'Torix supports independent designers, developers and entrepreneurs. An ecosystem in the making, to connect your skills, your opportunities and your product ideas.',
    },
    ecosystem: {
      label: 'The Torix ecosystem',
      title: 'Your ambitions. Four ways forward.',
      text: 'Four services in development. Tell us which one you are waiting for.',
      status: 'In development',
      cta: 'I’m interested',
      items: [
        { label: '01 / Know your potential', title: 'Torix Skills', text: 'Map your skills, identify your strengths and grow your professional potential.' },
        { label: '02 / Connect talent', title: 'Torix Match', text: 'Spot relevant professional opportunities and speed up your search for client work.' },
        { label: '03 / Start creating', title: 'Torix Studio', text: 'Create websites, prototypes and digital products with artificial intelligence.' },
        { label: '04 / Build together', title: 'Torix Ventures', text: 'Explore new business ideas and build projects as a group.' },
      ],
    },
    programmes: {
      label: '02 / Programs',
      title: 'Less theory. More possibilities.',
      text: 'Learning formats in preparation, from a first try to a guided project.',
      items: [
        { days: '1 day', sure: 1, max: 1, title: 'Discovery masterclass', text: 'Understand the fundamentals and make your first experiments with AI.', price: '€150' },
        { days: '7 days', sure: 7, max: 7, title: 'AI sprint', text: 'Explore the tools and turn an idea into a first prototype.', price: '€750' },
        { days: '7 days', sure: 7, max: 7, title: 'Guided sprint', text: 'Move your project forward with personal guidance.', price: '€1,000' },
        { days: '7 to 14 days', sure: 7, max: 14, title: 'Torix Creative Residency', text: 'An immersive program, accommodation and meals included. €600 per day and per participant, excl. VAT.', price: '€4,200 excl. VAT / 7 days' },
      ],
      note: 'Masterclass and sprints: indicative prices, to be confirmed. No dates have been set yet.',
      nowTitle: 'Available now',
      nowText: 'Three UX design services, on quote.',
      nowItems: [
        { label: 'One-to-one or small group', title: 'UX design courses', text: 'Understanding users, structuring a journey, prototyping, testing.' },
        { label: 'Half day or full day', title: 'Coworking workshops', text: 'Workshops held in your space, for your members.' },
        { label: 'Fixed price or day rate', title: 'Product design projects', text: 'Interfaces and products, with a focus on AI, all the way to production.' },
      ],
      nowCta: 'Request a quote',
    },
    residency: {
      label: 'Torix Creative Residency / In preparation',
      title: 'Time to create. A setting to go further.',
      paragraphs: [
        '7 to 14 days, 1 to 5 participants. An immersion for independent designers, developers and creatives.',
        'UX strategy, product design and AI. Building websites with Framer, access to technical equipment and collaboration around the development of Torix.',
      ],
      included: 'Accommodation and meals included.',
      caveat: 'The location, dates and availability are not confirmed yet. Applying is neither a booking nor a commitment to pay.',
      priceLabel: 'Per day and per participant',
      price: '€600 excl. VAT',
      session: '7-day session: €4,200 excl. VAT',
      detail: '14 days: €8,400 excl. VAT per participant. Applicable VAT and the total price are stated in the quote before any commitment.',
      small: 'No payment to apply. Final terms to be confirmed before booking.',
      cta: 'Apply for the residency',
    },
    plans: {
      label: 'Torix AI / Subscriptions in design',
      title: 'Keep the experience going, every day.',
      text: 'After the residency, a place to keep creating and growing your business. Scope, prices and launch date are still to be defined.',
      status: 'In design · Price to come',
      items: [
        { title: 'Essential', text: 'A personal AI assistant.' },
        { title: 'Pro', text: 'Creation, organization and the search for client work.' },
        { title: 'Studio', text: 'Collaboration and advanced technical resources.' },
      ],
      cta: 'Join the waitlist',
    },
    lab: {
      label: '03 / Torix Lab',
      title: 'The unknown is a playground.',
      text: 'Open research at the crossroads of design, intelligent systems and entrepreneurship. The six themes are at concept stage; no prototype or service is available yet.',
      status: 'Concept / Explorations to begin',
      concept: 'Concept',
      items: ['Specialized artificial intelligence', 'Product design', 'Internet of Things', 'Energy optimization', 'Anticipation and planning', 'Prototyping new companies'],
      cta: 'Suggest a collaboration',
    },
    closing: {
      label: 'The next chapter takes more than one author.',
      title: 'What if tomorrow started with you?',
      text: 'A waitlist, an application or an idea to work on together: choose your next step.',
      note: 'Pre-opening · no payment or booking at this stage.',
    },
    join: {
      label: 'Take part in Torix',
      title: 'Choose your path.',
      text: 'One form, four possible requests. Clément replies by email.',
      legend: 'Your request',
      name: 'Name',
      email: 'Email',
      emailHint: 'you@example.com',
      paths: {
        attente: { tab: 'Waitlist', field: 'What you do', cta: 'Join the waitlist', subject: 'Torix waitlist' },
        residence: { tab: 'Residency', field: 'Your project and expectations', cta: 'Apply for the residency', subject: 'Torix residency application' },
        lab: { tab: 'Lab collaboration', field: 'Your collaboration idea', cta: 'Suggest a collaboration', subject: 'Torix Lab collaboration' },
        devis: { tab: 'UX quote', field: 'What you need', cta: 'Request a quote', subject: 'Quote request' },
      },
      about: 'About',
      privacy: 'Your message is sent to Clément Ougier by email, through the Resend delivery service. It is only used to reply to you and, for the waitlist, to tell you about the launch. You can ask for it to be deleted at any time.',
      sending: 'Sending…',
      sent: 'Thank you, your request has been sent. Clément will reply by email.',
      failed: 'Sending did not work. Your message is still here: try again, or',
      failedLink: 'send it from your own email app',
    },
    footer: { torix: 'Torix is also the artificial intelligence behind', by: 'By Clément Ougier, in Paris.', tiroirUrl: 'https://tiroir.app/en' },
    other: { lang: 'fr', label: 'Français' },
  },
}
