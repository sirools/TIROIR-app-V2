// Textes et formats de la page « Parler à Torix », partagés avec le modèle (moteur/).
import type { Lang } from './copy'

export const TALK_PATHS: Record<Lang, string> = { fr: '/parler', en: '/en/talk' }
export const MAX_QUESTION = 1000

export type Turn = { role: 'user' | 'assistant'; text: string }
export type Problem = 'failed' | 'denied' | 'silence' | 'micFailed'

type TalkCopy = {
  title: string
  description: string
  nav: string
  heading: string
  beta: string
  lead: string
  starters: string[]
  placeholder: string
  send: string
  stop: string
  speak: string
  listening: string
  thinking: string
  quiet: string
  restart: string
  you: string
  retry: string
  problems: Record<Problem, string>
  note: string
}

export const TALK: Record<Lang, TalkCopy> = {
  fr: {
    title: 'Parler à Torix (bêta) | Torix',
    description: 'Posez votre question à Torix, à l’écrit ou à voix haute. Une intelligence artificielle qui dit ce qu’elle sait, et ce qu’elle ne sait pas.',
    nav: 'Parler à Torix (bêta)',
    heading: 'Parlez à Torix',
    beta: 'Bêta',
    lead: 'À l’écrit, ou à voix haute. Cette page est en test.',
    starters: ['Qui êtes-vous ?', 'Aidez-moi à éclaircir une idée', 'Que faites-vous de mes données ?'],
    placeholder: 'Écrivez à Torix',
    send: 'Envoyer',
    stop: 'Arrêter',
    speak: 'Parler',
    listening: 'Torix vous écoute',
    thinking: 'Torix réfléchit',
    quiet: 'Couper la voix',
    restart: 'Nouvelle conversation',
    you: 'Vous',
    retry: 'Réessayer',
    problems: {
      failed: 'Le modèle de Torix ne s’est pas chargé. Vérifiez votre connexion, puis réessayez.',
      denied: 'Le micro est bloqué. Autorisez-le dans votre navigateur, ou écrivez votre question.',
      silence: 'Torix n’a rien entendu. Touchez « Parler » et réessayez.',
      micFailed: 'Le micro n’a pas fonctionné. Vous pouvez écrire votre question.',
    },
    note: 'Version bêta, en test. Torix est une intelligence artificielle et peut se tromper. Son modèle est fait maison et répond sur votre appareil : vos messages ne sont ni envoyés ni gardés. Si vous utilisez le micro, votre navigateur peut confier votre voix à Apple ou à Google pour la transcrire. © Clément Ougier, tous droits réservés.',
  },
  en: {
    title: 'Talk to Torix (beta) | Torix',
    description: 'Ask Torix your question, in writing or out loud. An artificial intelligence that says what it knows, and what it doesn’t.',
    nav: 'Talk to Torix (beta)',
    heading: 'Talk to Torix',
    beta: 'Beta',
    lead: 'In writing, or out loud. This page is in testing.',
    starters: ['Who are you?', 'Help me clarify an idea', 'What do you do with my data?'],
    placeholder: 'Write to Torix',
    send: 'Send',
    stop: 'Stop',
    speak: 'Speak',
    listening: 'Torix is listening',
    thinking: 'Torix is thinking',
    quiet: 'Mute the voice',
    restart: 'New conversation',
    you: 'You',
    retry: 'Try again',
    problems: {
      failed: 'Torix’s model didn’t load. Check your connection, then try again.',
      denied: 'The microphone is blocked. Allow it in your browser, or type your question.',
      silence: 'Torix didn’t hear anything. Tap “Speak” and try again.',
      micFailed: 'The microphone didn’t work. You can type your question.',
    },
    note: 'Beta version, in testing. Torix is an artificial intelligence and can be wrong. Its model is homemade and answers on your device: your messages are neither sent nor kept. If you use the microphone, your browser may pass your voice to Apple or Google to transcribe it. © Clément Ougier, all rights reserved.',
  },
}
