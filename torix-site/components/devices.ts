// Textes de la page Appareils. Torix s'ouvre en bêta, sur la page Parler seulement : la
// page dit pour quels téléphones il est conçu, jamais qu'il y est disponible.
import type { Lang } from './copy'

export const DEVICE_PATHS: Record<Lang, string> = { fr: '/appareils', en: '/en/devices' }

type Device = { title: string; models: string; facts: { label: string; text: string }[] }

export type DevicesCopy = {
  title: string
  description: string
  nav: string
  label: string
  heading: string
  lead: string
  status: string
  demo: {
    hint: string; note: string; ready: string; back: string; wrong: string; call: string; end: string
    flip: string; smart: string
    items: { short: string; question: string; answer: string }[]
  }
  devices: { heading: string; items: [Device, Device] }
  how: { heading: string; paragraphs: string[] }
  promise: { text: string; cta: string; note: string }
}

export const DEVICES: Record<Lang, DevicesCopy> = {
  fr: {
    title: 'Appareils — Torix, du smartphone au téléphone à clapet',
    description: 'Torix est conçu pour les smartphones récents comme pour les téléphones à clapet, avec de vraies touches. En développement.',
    nav: 'Appareils',
    label: 'Appareils / En développement',
    heading: 'Une vraie touche suffit.',
    lead: 'Torix est conçu pour le téléphone que vous avez déjà : le dernier smartphone, ou le téléphone à clapet de votre grand-mère.',
    status: 'Torix s’ouvre en version bêta sur ce site. Cette page montre ce que nous préparons.',
    demo: {
      hint: 'Appuyez sur 1, 2 ou 3.',
      note: 'Démonstration : les réponses sont écrites à l’avance.',
      ready: 'Bonjour', back: '0 Retour', wrong: 'Touche 1, 2 ou 3', call: 'Décrocher', end: 'Raccrocher',
      flip: 'Téléphone à clapet', smart: 'Smartphone',
      items: [
        { short: 'Mes lunettes', question: 'Où sont mes lunettes ?', answer: 'Dans l’entrée, sur la petite table. Vous me l’avez dit ce matin.' },
        { short: 'Dimanche', question: 'Qui vient dimanche ?', answer: 'Léa et les enfants, à midi. Vous pensiez faire une tarte.' },
        { short: 'Ce soir', question: 'Que dois-je faire ce soir ?', answer: 'Rappeler votre sœur, après le dîner.' },
      ],
    },
    devices: {
      heading: 'Deux téléphones, le même Torix.',
      items: [
        {
          title: 'Téléphone à touches',
          models: 'À clapet ou classique, avec de vraies touches.',
          facts: [
            { label: 'Pour demander', text: 'Passer un appel et parler.' },
            { label: 'Pour répondre', text: 'La voix, ou une touche.' },
            { label: 'À installer', text: 'Rien. Ni application, ni Internet.' },
          ],
        },
        {
          title: 'Smartphone',
          models: 'iPhone de dernière génération et Android récents.',
          facts: [
            { label: 'Pour demander', text: 'Parler, écrire ou montrer une photo.' },
            { label: 'Pour répondre', text: 'La voix, l’écran, ou les deux.' },
            { label: 'À installer', text: 'Une application, en développement.' },
          ],
        },
      ],
    },
    how: {
      heading: 'Le téléphone reste simple. C’est Torix qui fait l’effort.',
      paragraphs: [
        'Un téléphone à clapet n’est pas assez puissant pour faire tourner une intelligence artificielle. Il n’en a pas besoin : il sait déjà passer un appel.',
        'Torix répondra à l’autre bout du fil. Il écoute, parle lentement si on le lui demande, et accepte une touche à la place d’un mot.',
      ],
    },
    promise: {
      text: 'Si une grand-mère ne peut pas s’en servir sans aide, c’est à Torix de changer, pas à elle.',
      cta: 'Rejoindre la liste d’attente',
      note: 'Dites-nous quel téléphone vous utilisez, ou celui d’un proche.',
    },
  },
  en: {
    title: 'Devices — Torix, from smartphone to flip phone',
    description: 'Torix is designed for recent smartphones as well as flip phones with real keys. In development.',
    nav: 'Devices',
    label: 'Devices / In development',
    heading: 'One real key is enough.',
    lead: 'Torix is designed for the phone you already have: the latest smartphone, or your grandmother’s flip phone.',
    status: 'Torix is opening as a beta on this site. This page shows what we are preparing.',
    demo: {
      hint: 'Press 1, 2 or 3.',
      note: 'Demonstration: the answers are written in advance.',
      ready: 'Hello', back: '0 Back', wrong: 'Press 1, 2 or 3', call: 'Answer', end: 'Hang up',
      flip: 'Flip phone', smart: 'Smartphone',
      items: [
        { short: 'My glasses', question: 'Where are my glasses?', answer: 'In the hallway, on the small table. You told me this morning.' },
        { short: 'Sunday', question: 'Who is coming on Sunday?', answer: 'Lea and the children, at noon. You were thinking of baking a pie.' },
        { short: 'Tonight', question: 'What should I do tonight?', answer: 'Call your sister back, after dinner.' },
      ],
    },
    devices: {
      heading: 'Two phones, the same Torix.',
      items: [
        {
          title: 'Phone with keys',
          models: 'Flip or classic, with real keys.',
          facts: [
            { label: 'To ask', text: 'Make a call and speak.' },
            { label: 'To reply', text: 'Your voice, or a key.' },
            { label: 'To install', text: 'Nothing. No app, no internet.' },
          ],
        },
        {
          title: 'Smartphone',
          models: 'Latest-generation iPhone and recent Android phones.',
          facts: [
            { label: 'To ask', text: 'Speak, type or show a photo.' },
            { label: 'To reply', text: 'Your voice, the screen, or both.' },
            { label: 'To install', text: 'An app, in development.' },
          ],
        },
      ],
    },
    how: {
      heading: 'The phone stays simple. Torix makes the effort.',
      paragraphs: [
        'A flip phone is not powerful enough to run artificial intelligence. It does not need to be: it already knows how to make a call.',
        'Torix will answer at the other end of the line. It listens, speaks slowly when asked, and accepts a key in place of a word.',
      ],
    },
    promise: {
      text: 'If a grandmother cannot use it without help, it is up to Torix to change, not her.',
      cta: 'Join the waitlist',
      note: 'Tell us which phone you use, or which one someone close to you uses.',
    },
  },
}
