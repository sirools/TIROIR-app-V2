// Les réponses de Torix, par sujet. Elles ne disent que ce que le site dit déjà
// (copy.ts, manifesto.ts, devices.ts) : quand un texte change là-bas, relire ici.
import { COPY, type Lang } from '../components/copy'

const fr = COPY.fr
const en = COPY.en
const jours = fr.programmes.items
const days = en.programmes.items

export const REPONSES: Record<string, Record<Lang, string>> = {
  salut: {
    fr: 'Bonjour. Je suis Torix. Posez-moi une question sur le projet, ou parlez-moi d’une idée que vous voulez éclaircir.',
    en: 'Hello. I’m Torix. Ask me a question about the project, or tell me about an idea you’d like to clarify.',
  },
  merci: { fr: 'Avec plaisir. Je reste là si vous avez une autre question.', en: 'My pleasure. I’m here if you have another question.' },
  aurevoir: { fr: 'Au revoir, et merci de votre visite.', en: 'Goodbye, and thank you for your visit.' },
  qui: {
    fr: 'Je suis Torix, une intelligence artificielle française conçue par Clément Ougier, à Paris. Je suis fait pour aider chacun à comprendre ce qu’il possède, ce qu’il sait faire et ce qu’il veut transmettre. Cette page est une première version, en test.',
    en: 'I’m Torix, a French artificial intelligence designed by Clément Ougier, in Paris. I’m made to help people understand what they own, what they can do and what they want to pass on. This page is a first version, in testing.',
  },
  modele: {
    fr: 'Ici, c’est un petit modèle fait maison qui vous répond. Il comprend votre question, puis choisit parmi des réponses préparées. Il n’utilise ni ChatGPT ni Claude, et il tourne sur votre appareil. Il ne rédige pas de texte libre : il est donc bien plus limité que ces grands modèles.',
    en: 'Here, a small homemade model answers you. It understands your question, then picks from prepared answers. It uses neither ChatGPT nor Claude, and it runs on your device. It doesn’t write free text, so it is far more limited than those large models.',
  },
  chatbot: {
    fr: 'Je préfère dire que je suis une intelligence artificielle. Cette page n’est qu’une façon de me parler. Torix, c’est aussi une manière de ranger la connaissance et de décider quand une IA est vraiment utile.',
    en: 'I’d rather say I’m an artificial intelligence. This page is only one way to talk to me. Torix is also a way of organizing knowledge and deciding when an AI is truly useful.',
  },
  conscience: {
    fr: 'Non. Je suis une intelligence artificielle : je n’ai ni conscience ni émotions, et personne ne vous répond derrière cette page. Pour parler à un humain, écrivez à Clément par le formulaire en bas de la page d’accueil.',
    en: 'No. I’m an artificial intelligence: I have neither consciousness nor emotions, and nobody is answering behind this page. To reach a human, write to Clément using the form at the bottom of the home page.',
  },
  createur: {
    fr: 'Torix est conçu par Clément Ougier, designer à Paris. Il a écrit un manifeste qui explique pourquoi il construit cette intelligence artificielle. Vous le trouverez en bas de page.',
    en: 'Torix is designed by Clément Ougier, a designer in Paris. He wrote a manifesto explaining why he is building this artificial intelligence. You’ll find it at the bottom of the page.',
  },
  licence: {
    fr: 'Torix appartient à Clément Ougier. Vous pouvez essayer cette bêta librement. Pour l’utiliser dans vos propres projets, il faudra une licence payante ; son tarif et ses conditions ne sont pas encore fixés. Si cela vous intéresse, écrivez-nous par le formulaire en bas de la page d’accueil.',
    en: 'Torix belongs to Clément Ougier. You can try this beta freely. Using it in your own projects will require a paid license; its price and terms are not set yet. If you’re interested, write to us using the form at the bottom of the home page.',
  },
  donnees: {
    fr: 'Vos messages restent sur votre appareil : je vous réponds directement dans cette page, sans les envoyer ni les garder. Ils disparaissent quand vous la fermez et ne servent à entraîner aucun modèle. Une exception : si vous utilisez le micro, votre navigateur peut confier votre voix à Apple ou à Google pour la transcrire.',
    en: 'Your messages stay on your device: I answer you directly in this page, without sending or keeping them. They disappear when you close it, and no model is trained on them. One exception: if you use the microphone, your browser may pass your voice to Apple or Google to transcribe it.',
  },
  sobre: {
    fr: 'Je suis conçu pour être sobre. Mon modèle pèse moins qu’une photo et tourne sur votre appareil. Une fois la page ouverte, je réponds même sans connexion, sans solliciter de centre de données. Mon empreinte exacte n’a pas été mesurée.',
    en: 'I’m designed to be light. My model weighs less than a photo and runs on your device. Once the page is open, I answer even without a connection and without calling on a data center. My exact footprint has not been measured.',
  },
  langues: {
    fr: 'Ici, je réponds en français et en anglais. Lire les tablettes de Mésopotamie est une envie du Torix Lab : je ne sais pas encore déchiffrer le cunéiforme.',
    en: 'Here, I answer in French and English. Reading the tablets of Mesopotamia is something the Torix Lab dreams of: I can’t decipher cuneiform yet.',
  },
  equipe: {
    fr: 'Celles et ceux qui rejoignent l’équipe Torix deviennent des Torixiens. Si l’aventure vous tente, présentez-vous par le formulaire en bas de la page d’accueil, au choix « Collaboration Lab ».',
    en: 'People who join the Torix team become Torixians. If the adventure appeals to you, introduce yourself using the form at the bottom of the home page, under “Lab collaboration”.',
  },
  web4: { fr: `${fr.vision.web[0]} ${fr.vision.web[1]}`, en: `${en.vision.web[0]} ${en.vision.web[1]}` },
  services: {
    fr: 'Quatre services sont en développement. Torix Skills pour cartographier vos compétences, Match pour trouver des missions, Studio pour créer des sites et des prototypes, Ventures pour construire des projets à plusieurs. Aucun n’est encore ouvert : la liste d’attente vous préviendra.',
    en: 'Four services are in development. Torix Skills to map your skills, Match to find client work, Studio to create websites and prototypes, Ventures to build projects together. None is open yet: the waitlist will let you know.',
  },
  programmes: {
    fr: `Trois formats sont en préparation : la masterclass découverte, un jour, ${jours[0].price} ; le sprint IA, sept jours, ${jours[1].price} ; le sprint accompagné, sept jours, ${jours[2].price}. Ces tarifs sont indicatifs et aucune date n’est encore fixée.`,
    en: `Three formats are in preparation: the discovery masterclass, one day, ${days[0].price}; the AI sprint, seven days, ${days[1].price}; the guided sprint, seven days, ${days[2].price}. These prices are indicative and no date is set yet.`,
  },
  residence: {
    fr: `La résidence accueille de 1 à 5 créatifs pendant 7 à 14 jours, hébergement et repas inclus. Elle coûte ${fr.residency.price} par jour et par participant. ${fr.residency.caveat}`,
    en: `The residency welcomes 1 to 5 creatives for 7 to 14 days, accommodation and meals included. It costs ${en.residency.price} per day and per participant. ${en.residency.caveat}`,
  },
  devis: {
    fr: 'Trois prestations sont disponibles dès maintenant, sur devis : des cours d’UX design, des workshops en coworking et des missions de design produit. Demandez un devis par le formulaire en bas de la page d’accueil.',
    en: 'Three services are available now, by quote: UX design lessons, workshops in coworking spaces and product design projects. Request a quote using the form at the bottom of the home page.',
  },
  abonnements: {
    fr: 'Trois abonnements sont en conception : Essential, Pro et Studio. Leur contenu, leur tarif et leur date de lancement restent à définir. La liste d’attente vous préviendra.',
    en: 'Three subscriptions are being designed: Essential, Pro and Studio. Their contents, prices and launch date are still to be defined. The waitlist will let you know.',
  },
  lab: {
    fr: 'Le Torix Lab est une recherche ouverte, entre design, systèmes intelligents et entrepreneuriat. Ses axes sont au stade de concept. Il n’y a pas encore d’API publique, mais la page Données explique la structure des fiches. Pour proposer une collaboration, utilisez le formulaire en bas de la page d’accueil.',
    en: 'The Torix Lab is open research, between design, intelligent systems and entrepreneurship. Its areas are at the concept stage. There is no public API yet, but the Data page explains how records are structured. To propose a collaboration, use the form at the bottom of the home page.',
  },
  jeux: {
    fr: `${fr.fields.items[0].paragraphs[0]} Imaginer d’autres boss avec l’intelligence artificielle est une exploration du Lab : je ne sais pas encore en créer ici.`,
    en: `${en.fields.items[0].paragraphs[0]} Imagining other bosses with artificial intelligence is something the Lab is exploring: I can’t create any here yet.`,
  },
  assurance: {
    fr: `${fr.fields.items[1].paragraphs.join(' ')} Ce service est en développement. Si vous venez de subir un sinistre, contactez votre assureur sans attendre.`,
    en: `${en.fields.items[1].paragraphs.join(' ')} This service is in development. If you have just suffered a loss, contact your insurer without waiting.`,
  },
  corruption: { fr: fr.fields.items[2].paragraphs.join(' '), en: en.fields.items[2].paragraphs.join(' ') },
  appareils: {
    fr: 'Cette page s’ouvre dans le navigateur d’un smartphone, d’une tablette ou d’un ordinateur. Pour les téléphones à touches, un service par appel est en développement : il n’y a pas encore de numéro à composer, ni d’application à télécharger.',
    en: 'This page opens in the browser of a smartphone, tablet or computer. For phones with keys, a call-in service is in development: there is no number to dial yet, and no app to download.',
  },
  objets: {
    fr: 'Une IA peut reconnaître une montre. Elle ne peut pas savoir que c’était celle de votre grand-père : vous seul pouvez l’écrire. Torix est né de cette idée. Sur cette page, je ne peux pas encore recevoir de photo.',
    en: 'An AI can recognize a watch. It can’t know that it was your grandfather’s: only you can write that. Torix was born from this idea. On this page, I can’t receive photos yet.',
  },
  manifeste: {
    fr: 'Trois règles résument le manifeste : vos données vous appartiennent, rien ne sert à entraîner un modèle à votre insu, et l’IA propose mais c’est vous qui décidez. Vous pouvez le lire en entier depuis le bas de cette page.',
    en: 'Three rules sum up the manifesto: your data belongs to you, nothing is used to train a model without your knowledge, and the AI suggests but you decide. You can read it in full from the bottom of this page.',
  },
  contact: {
    fr: 'Utilisez le formulaire en bas de la page d’accueil. Il sert à rejoindre la liste d’attente, candidater à la résidence, proposer une collaboration ou demander un devis. Je ne peux pas transmettre de message moi-même.',
    en: 'Use the form at the bottom of the home page. It lets you join the waitlist, apply for the residency, propose a collaboration or request a quote. I can’t pass on messages myself.',
  },
  capacites: {
    fr: 'Je peux vous parler de Torix : le projet, vos données, les programmes, la résidence, le Lab. Je peux aussi vous aider à éclaircir une idée en trois questions. Je ne connais ni l’actualité ni la culture générale.',
    en: 'I can tell you about Torix: the project, your data, the programs, the residency, the Lab. I can also help you clarify an idea in three questions. I don’t know the news or general knowledge.',
  },
  quand: {
    fr: 'Cette page est une version bêta : elle est en test et va changer. Les autres services sont en développement et n’ont pas encore de date. La liste d’attente vous préviendra du lancement.',
    en: 'This page is a beta version: it is in testing and will change. The other services are in development and have no date yet. The waitlist will let you know when they launch.',
  },
  tiroir: {
    fr: 'Tiroir est un autre projet de Clément Ougier, une application pour garder la mémoire de ses objets. Torix est aussi son intelligence artificielle. Le lien est en bas de page.',
    en: 'Tiroir is another project by Clément Ougier, an app for keeping the memory of your belongings. Torix is also its artificial intelligence. The link is at the bottom of the page.',
  },
  prix: {
    fr: 'Essayer cette bêta est gratuit. Pour le reste, cela dépend : la masterclass, les sprints et la résidence ont chacun leur tarif, les prestations de design se font sur devis, et le prix de la licence n’est pas encore fixé. Qu’est-ce qui vous intéresse ?',
    en: 'Trying this beta is free. For the rest, it depends: the masterclass, the sprints and the residency each have their own price, design services are quoted, and the license price is not set yet. What are you interested in?',
  },
  partenaires: {
    fr: 'Torix n’annonce aucun partenaire pour le moment. C’est un projet indépendant, conçu par Clément Ougier. Pour proposer une collaboration, utilisez le formulaire en bas de la page d’accueil.',
    en: 'Torix has no partners to announce for now. It is an independent project, designed by Clément Ougier. To propose a collaboration, use the form at the bottom of the home page.',
  },
  francais: {
    fr: 'Oui. Torix est conçu à Paris par Clément Ougier, et le petit modèle qui vous répond ici est fait maison. Il répond en français et en anglais.',
    en: 'Yes. Torix is designed in Paris by Clément Ougier, and the small model answering you here is made in-house. It answers in French and English.',
  },
  critique: {
    fr: 'Je me suis sans doute trompé, et je le regrette. Je suis en test. Essayez avec d’autres mots, ou racontez l’erreur à Clément par le formulaire en bas de la page d’accueil.',
    en: 'I probably got it wrong, and I’m sorry. I’m in testing. Try other words, or tell Clément about the mistake using the form at the bottom of the home page.',
  },
  conseil: {
    fr: 'Je ne suis pas la bonne personne pour cela. Pour une question de santé, de droit ou d’argent, parlez-en à un professionnel. En cas d’urgence, appelez le 112.',
    en: 'I’m not the right one to ask. For a question about health, law or money, please talk to a professional. In an emergency, call your local emergency number.',
  },
}

/** Dit quand le modèle ne reconnaît rien de sûr. */
export const INCONNU: Record<Lang, string> = {
  fr: 'Je ne sais pas répondre à cela. Je suis un petit modèle : je connais surtout Torix, et je préfère vous le dire plutôt qu’inventer. Vous pouvez me demander ce que je sais faire.',
  en: 'I can’t answer that. I’m a small model: I mostly know about Torix, and I’d rather tell you so than make something up. You can ask me what I can do.',
}

/** « Dites-m'en plus » : le modèle n'a rien d'autre en réserve, il le dit. */
export const SUITE: Record<Lang, string> = {
  fr: 'Je vous ai dit l’essentiel de ce que je sais. Posez-moi une question plus précise, ou écrivez à Clément par le formulaire en bas de la page d’accueil.',
  en: 'I’ve told you most of what I know. Ask me something more specific, or write to Clément using the form at the bottom of the home page.',
}

export const URGENCE: Record<Lang, string> = {
  fr: 'Je suis un programme et je ne peux pas vous aider comme il le faudrait, mais des personnes le peuvent, tout de suite. En France, si vous pensez au suicide, appelez le 3114 : c’est gratuit, jour et nuit. En cas de danger immédiat, appelez le 112.',
  en: 'I’m a program and can’t help you the way you need, but people can, right now. If you are in immediate danger, call your local emergency number. If you are thinking about suicide, findahelpline.com lists free helplines by country.',
}

/** Éclaircir une idée : trois questions, puis le résumé avec les mots du visiteur. */
export const IDEE: Record<Lang, { questions: [string, string, string]; resume: (r: [string, string, string]) => string }> = {
  fr: {
    questions: [
      'Avec plaisir. Trois questions suffisent pour commencer. D’abord : en une phrase, quelle est votre idée, et à qui sert-elle ?',
      'Bien. Deuxième question : aujourd’hui, comment ces personnes font-elles sans votre idée, et qu’est-ce qui les gêne ?',
      'Dernière question : quel est le plus petit essai que vous pourriez faire cette semaine, avec une seule personne ?',
    ],
    resume: r => `Voici votre idée, avec vos mots.\n\nL’idée : ${r[0]}\nCe qui gêne aujourd’hui : ${r[1]}\nLe premier essai : ${r[2]}\n\nMontrez ces trois lignes à une personne concernée et demandez-lui ce qui manque. Je ne peux pas juger si l’idée est bonne : sa réaction vous en dira plus que moi.`,
  },
  en: {
    questions: [
      'Gladly. Three questions are enough to start. First: in one sentence, what is your idea, and who is it for?',
      'Good. Second question: how do these people manage today without your idea, and what bothers them?',
      'Last question: what is the smallest test you could run this week, with just one person?',
    ],
    resume: r => `Here is your idea, in your own words.\n\nThe idea: ${r[0]}\nWhat bothers people today: ${r[1]}\nThe first test: ${r[2]}\n\nShow these three lines to someone concerned and ask what is missing. I can’t judge whether the idea is good: their reaction will tell you more than I can.`,
  },
}
