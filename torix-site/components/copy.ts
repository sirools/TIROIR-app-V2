// Textes de la vitrine, en français et en anglais. Les offres sont des
// prestations professionnelles : vouvoiement en français.

export const SITE_URL = 'https://torixai.app'

export type Lang = 'fr' | 'en'
export const PATHS: Record<Lang, string> = { fr: '/', en: '/en' }

export const COPY = {
  fr: {
    title: 'Torix — cours et workshops d’UX design',
    description: "Cours d'UX design, workshops en espaces de coworking et missions de design produit, par Clément Ougier, fondateur de Tiroir.",
    lead: 'L’intelligence artificielle de Tiroir.',
    soon: 'En préparation',
    intro: 'En attendant, Torix porte aussi mes offres d’UX design : des cours, des workshops et des missions, pour les entreprises, les indépendants et les espaces de coworking.',
    seeOffers: 'Voir les offres',
    offersId: 'offres',
    offersTitle: 'Les offres',
    offers: [
      {
        title: 'Cours d’UX design',
        text: "Les fondamentaux et la pratique de l'UX : comprendre les utilisateurs, structurer un parcours, prototyper, tester.",
        format: 'En individuel ou en petit groupe · sur place ou à distance',
      },
      {
        title: 'Workshops en coworking',
        text: "Des ateliers organisés dans votre espace de coworking, pour vos membres : recherche utilisateur, prototypage, tests d'usage.",
        format: 'Demi-journée ou journée · tarif de groupe',
      },
      {
        title: 'Missions de design produit',
        text: "Conception d'interfaces et de produits, en particulier autour de l'IA, de l'idée jusqu'à la mise en production.",
        format: 'Au forfait ou à la journée',
      },
    ],
    stepsTitle: 'Comment ça se passe',
    steps: [
      { title: 'Échange', text: 'Vous décrivez votre besoin, nous fixons ensemble le format.' },
      { title: 'Devis', text: 'Vous recevez un devis détaillé, sans engagement.' },
      { title: 'Facture', text: 'Après la prestation, une facture en bonne et due forme.' },
    ],
    contactTitle: 'Parlons de votre projet',
    contactText: 'Toutes les prestations sont sur devis, puis facturées.',
    contactCta: 'Demander un devis',
    mailSubject: 'Demande de devis',
    founder: 'fondateur de',
    tiroirUrl: 'https://tiroir.app',
    otherLang: { lang: 'en', label: 'English' },
  },
  en: {
    title: 'Torix — UX design courses and workshops',
    description: 'UX design courses, workshops in coworking spaces and product design projects, by Clément Ougier, founder of Tiroir.',
    lead: 'The artificial intelligence behind Tiroir.',
    soon: 'In the making',
    intro: 'In the meantime, Torix is also home to my UX design services: courses, workshops and client projects, for companies, freelancers and coworking spaces.',
    seeOffers: 'See the services',
    offersId: 'services',
    offersTitle: 'Services',
    offers: [
      {
        title: 'UX design courses',
        text: 'UX fundamentals and hands-on practice: understanding users, structuring a journey, prototyping, testing.',
        format: 'One-to-one or small groups · in person or remote',
      },
      {
        title: 'Coworking workshops',
        text: 'Workshops held in your coworking space, for your members: user research, prototyping, usability testing.',
        format: 'Half day or full day · group rate',
      },
      {
        title: 'Product design projects',
        text: 'Interface and product design, with a focus on AI, from the first idea to production.',
        format: 'Fixed price or day rate',
      },
    ],
    stepsTitle: 'How it works',
    steps: [
      { title: 'Conversation', text: 'You describe what you need, and we agree on the format together.' },
      { title: 'Quote', text: 'You receive a detailed quote, with no obligation.' },
      { title: 'Invoice', text: 'Once the work is done, you receive a proper invoice.' },
    ],
    contactTitle: 'Let’s talk about your project',
    contactText: 'Every service is quoted first, then invoiced.',
    contactCta: 'Request a quote',
    mailSubject: 'Quote request',
    founder: 'founder of',
    tiroirUrl: 'https://tiroir.app/en',
    otherLang: { lang: 'fr', label: 'Français' },
  },
} as const
