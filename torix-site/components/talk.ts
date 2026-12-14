// Textes et formats de la page « Parler à Torix », partagés avec /api/torix.
import type { Lang } from './copy'

export const TALK_PATHS: Record<Lang, string> = { fr: '/parler', en: '/en/talk' }
export const MAX_QUESTION = 1000

export type Turn = { role: 'user' | 'assistant'; text: string }
/** Une ligne de la réponse : un morceau de texte, ou la fin. */
export type TorixEvent = { text: string } | { end: 'done' | 'cut' | 'refused' | 'failed' }
export type Problem = 'failed' | 'busy' | 'closed' | 'refused' | 'denied' | 'silence' | 'micFailed'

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
  cut: string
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
    cut: 'Réponse écourtée. Demandez la suite si vous le souhaitez.',
    problems: {
      failed: 'La réponse n’est pas arrivée. Votre question est toujours là, vous pouvez réessayer.',
      busy: 'Torix reçoit beaucoup de questions. Réessayez dans quelques minutes.',
      closed: 'Torix ne répond pas pour le moment. Revenez un peu plus tard.',
      refused: 'Torix ne peut pas répondre à cette question. Essayez de la poser autrement.',
      denied: 'Le micro est bloqué. Autorisez-le dans votre navigateur, ou écrivez votre question.',
      silence: 'Torix n’a rien entendu. Touchez « Parler » et réessayez.',
      micFailed: 'Le micro n’a pas fonctionné. Vous pouvez écrire votre question.',
    },
    note: 'Version bêta, en test. Torix est une intelligence artificielle et peut se tromper. Pour répondre, il s’appuie sur le modèle Claude d’Anthropic, qui reçoit vos messages. Ce site n’en garde aucune copie. Si vous utilisez le micro, votre navigateur peut confier votre voix à Apple ou à Google pour la transcrire. N’écrivez rien de confidentiel.',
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
    cut: 'Answer cut short. Ask for the rest if you like.',
    problems: {
      failed: 'The answer didn’t arrive. Your question is still here, you can try again.',
      busy: 'Torix is getting a lot of questions. Try again in a few minutes.',
      closed: 'Torix isn’t answering right now. Please come back a little later.',
      refused: 'Torix can’t answer this question. Try asking it another way.',
      denied: 'The microphone is blocked. Allow it in your browser, or type your question.',
      silence: 'Torix didn’t hear anything. Tap “Speak” and try again.',
      micFailed: 'The microphone didn’t work. You can type your question.',
    },
    note: 'Beta version, in testing. Torix is an artificial intelligence and can be wrong. To answer, it relies on Anthropic’s Claude model, which receives your messages. This site keeps no copy of them. If you use the microphone, your browser may pass your voice to Apple or Google to transcribe it. Don’t write anything confidential.',
  },
}
