// Le manifeste de Torix, texte validé par Clément le 14/12/2026. Ne pas le
// modifier sans lui. Il dit ce que Torix n'est pas encore : garder cette franchise.
import type { Lang } from './copy'

export const MANIFESTO_PATHS: Record<Lang, string> = { fr: '/manifeste', en: '/en/manifesto' }

type Entry = { term: string; text: string }
export type Manifesto = {
  title: string
  description: string
  nav: string
  read: string
  heading: string
  byline: string
  intro: string[]
  sections: { heading: string; blocks: (string | Entry[])[] }[]
  cta: string
  signature: string
}

export const MANIFESTO: Record<Lang, Manifesto> = {
  "fr": {
    "title": "Manifeste — Ce que vos objets savent de vous | Torix",
    "description": "Ce qu’est Torix, les données qu’il fait naître, pourquoi elles sont sensibles et à quel inconnu il essaie de répondre. Par Clément Ougier.",
    "nav": "Manifeste",
    "read": "Lire le manifeste",
    "heading": "Ce que vos objets savent de vous",
    "byline": "Manifeste de Torix, par Clément Ougier",
    "intro": [
      "Regardez autour de vous. Une montre arrêtée, un chargeur, la facture d’un vélo, une photo sans date. Pour n’importe qui, ce sont des choses. Pour vous, c’est une histoire, et vous êtes parfois la dernière personne à la connaître.",
      "Torix est né de là."
    ],
    "sections": [
      {
        "heading": "Ce qu’est Torix",
        "blocks": [
          "Torix est l’intelligence artificielle que je construis pour aider chacun à comprendre ce qu’il possède, ce qu’il sait faire et ce qu’il veut transmettre.",
          "Je préfère dire les choses comme elles sont. Aujourd’hui, Torix n’est pas un modèle de langage que j’aurais entraîné. Pour reconnaître une image ou rédiger un texte, il existe déjà de très bons modèles, conçus par d’autres. Torix est ce que je construis autour : un caractère, des règles de conduite, une façon de ranger la connaissance et de décider quand une IA est vraiment utile. Un premier petit modèle, fait maison, répond déjà sur ce site. Il doit encore faire ses preuves."
        ]
      },
      {
        "heading": "Les données dont on parle",
        "blocks": [
          "Prenez un exemple simple. Vous photographiez un objet et une IA propose une fiche : un nom, une description, une marque, parfois une estimation. Vous corrigez, puis vous ajoutez ce que la photo ne montre pas : l’endroit où il est rangé, son numéro de série, la personne qui vous l’a donné.",
          "Deux sortes de données se rencontrent alors. Celles de la machine, rapides et parfois fausses. Les vôtres, plus lentes, que personne d’autre ne peut écrire.",
          "C’est cette rencontre qui a de la valeur. Une IA reconnaît une montre. Elle ne peut pas savoir que c’était celle de votre grand-père."
        ]
      },
      {
        "heading": "À quoi sert un modèle de données",
        "blocks": [
          "Un modèle de données, c’est le plan du meuble. Il décide de ce qui a sa place, de ce qui va avec quoi, et de ce qui n’a pas de case.",
          "Ce plan n’est jamais neutre. Si un objet se résume à une marque et à un prix, votre maison devient un stock. Si l’on prévoit aussi son histoire, sa place et les gens qu’il relie, elle devient une mémoire. Les mêmes objets, deux mondes différents.",
          "Les modèles d’IA changeront encore souvent. Un bon plan leur survit : vos fiches doivent rester lisibles quel que soit celui qui les a aidées à naître."
        ]
      },
      {
        "heading": "Pourquoi ces données sont sensibles",
        "blocks": [
          "Une liste d’objets paraît anodine. Regardez-la de plus près. Elle dit ce que vous possédez, ce que cela vaut et dans quelle pièce c’est rangé. Elle laisse deviner vos moyens, votre métier, vos enfants, une maladie, un deuil, une séparation.",
          "Réunies, ces informations en disent plus qu’un mot de passe, et elles ne se changent pas comme lui.",
          "Elles parlent aussi d’autres que vous. La personne qui vous a légué un objet n’a rien signé.",
          "Voici donc les règles que je me fixe :",
          [
            {
              "term": "Vos données vous appartiennent.",
              "text": "Torix s’en sert pour vous aider, jamais pour les revendre."
            },
            {
              "term": "Rien ne sert à entraîner un modèle à votre insu.",
              "text": "Si Torix doit un jour apprendre de vos corrections, il vous le demandera. Vous pourrez refuser sans rien perdre."
            },
            {
              "term": "Une IA propose, vous décidez.",
              "text": "Une fiche n’est vraie que lorsque vous l’avez validée."
            },
            {
              "term": "Demander peu.",
              "text": "Une donnée sans utilité pour vous n’a pas à être collectée."
            }
          ]
        ]
      },
      {
        "heading": "L’ADN de Torix",
        "blocks": [
          [
            {
              "term": "Dire vrai.",
              "text": "Torix distingue un fait, un ressenti et une image. Une estimation reste une estimation. Quand il ne sait pas, il le dit."
            },
            {
              "term": "Être pour tout le monde.",
              "text": "Les grands-mères aussi. Si l’une d’elles ne peut pas s’en servir sans aide, c’est à Torix de changer, pas à elle."
            },
            {
              "term": "Ne pas se faire idole.",
              "text": "Torix n’est ni un oracle ni une conscience. Il ne demande pas qu’on le croie sur parole."
            },
            {
              "term": "Ne pas pousser à acheter.",
              "text": "Il vous aide à mieux connaître ce que vous avez déjà."
            },
            {
              "term": "Savoir se taire.",
              "text": "Torix a des heures de repos, la nuit. Un outil qui vous respecte n’a pas besoin de vous retenir."
            },
            {
              "term": "Rester à sa place.",
              "text": "Torix accompagne. Il ne remplace ni une voix, ni une présence, ni un souvenir raconté à table."
            }
          ]
        ]
      },
      {
        "heading": "L’autre inconnu",
        "blocks": [
          "On parle beaucoup d’un inconnu : jusqu’où iront les machines ? Je n’ai pas la réponse, et je me méfie de ceux qui l’ont.",
          "Un autre me préoccupe davantage. Que restera-t-il de nous, quand tout sera enregistré et que presque rien ne sera raconté ? Nous gardons des milliers de photos et nous oublions les noms. Nous léguons des objets et nous perdons leur histoire en une génération.",
          "Pour certains, cet oubli n’a rien d’une image. Quand la mémoire se fragilise, avec l’âge ou avec une maladie comme Alzheimer, retrouver un objet, un nom ou une habitude devient l’effort de chaque jour.",
          "Pour eux, un projet existe déjà : un aide-mémoire. C’est un assistant simple, qui rappelle ce qu’on lui a confié. Il ne soigne pas. Il ne remplace ni un médecin, ni un proche. Il aide à garder le fil. Et parce que ces confidences touchent à la santé, l’accord de la personne y passe avant tout le reste.",
          "Torix essaie de répondre à cet inconnu-là. Il ne prédit pas l’avenir. Il aide à y emporter ce qui compte.",
          "Aujourd’hui, Torix s’ouvre en version bêta. Un jour, il sera ouvert à tous : c’est le but. Je ne donne pas de date, car je préfère l’ouvrir quand il sera digne de confiance.",
          "Le reste se construira avec vous : designers, développeurs, indépendants, familles. Si cette question vous parle aussi :"
        ]
      }
    ],
    "cta": "Écrivez-moi",
    "signature": "Clément Ougier, créateur de Torix"
  },
  "en": {
    "title": "Manifesto — What your objects know about you | Torix",
    "description": "What Torix is, the data it brings into being, why that data is sensitive, and which unknown it tries to answer. By Clément Ougier.",
    "nav": "Manifesto",
    "read": "Read the manifesto",
    "heading": "What your objects know about you",
    "byline": "The Torix manifesto, by Clément Ougier",
    "intro": [
      "Look around you. A watch that has stopped, a charger, the receipt for a bicycle, an undated photograph. To anyone else, these are things. To you, they are a story, and sometimes you are the last person who knows it.",
      "That is where Torix began."
    ],
    "sections": [
      {
        "heading": "What Torix is",
        "blocks": [
          "Torix is the artificial intelligence I am building to help people understand what they own, what they can do and what they want to pass on.",
          "I would rather say things as they are. Today, Torix is not a language model that I trained. To recognize a picture or write a text, very good models already exist, designed by others. Torix is what I am building around them: a character, rules of conduct, a way of organizing knowledge and of deciding when AI is truly useful. A first small model, made in-house, already answers on this site. It still has to prove itself."
        ]
      },
      {
        "heading": "The data we are talking about",
        "blocks": [
          "Take a simple example. You photograph an object and an AI suggests a record: a name, a description, a brand, sometimes an estimate. You correct it, then add what the photo does not show: where it is kept, its serial number, the person who gave it to you.",
          "Two kinds of data meet at that point. The machine’s, fast and sometimes wrong. Yours, slower, which no one else can write.",
          "The value lies in that meeting. An AI recognizes a watch. It cannot know that it was your grandfather’s."
        ]
      },
      {
        "heading": "What a data model is for",
        "blocks": [
          "A data model is the plan of the cabinet. It decides what has a place, what goes with what, and what has no compartment at all.",
          "That plan is never neutral. If an object comes down to a brand and a price, your home becomes a stockroom. If there is also room for its story, its place and the people it connects, your home becomes a memory. The same objects, two different worlds.",
          "AI models will keep changing. A good plan outlives them: your records must remain readable whichever model helped create them."
        ]
      },
      {
        "heading": "Why this data is sensitive",
        "blocks": [
          "A list of objects looks harmless. Look at it more closely. It says what you own, what it is worth and which room it is in. It hints at your means, your work, your children, an illness, a loss, a separation.",
          "Taken together, this information says more than a password, and it cannot be changed like one.",
          "It also speaks of people other than you. The person who left you an object never signed anything.",
          "So these are the rules I set for myself:",
          [
            {
              "term": "Your data belongs to you.",
              "text": "Torix uses it to help you, never to sell it."
            },
            {
              "term": "Nothing is used to train a model without your knowledge.",
              "text": "If Torix is ever to learn from your corrections, it will ask you. You will be able to refuse and lose nothing."
            },
            {
              "term": "AI suggests, you decide.",
              "text": "A record is only true once you have approved it."
            },
            {
              "term": "Ask for little.",
              "text": "Data that is of no use to you does not need to be collected."
            }
          ]
        ]
      },
      {
        "heading": "The DNA of Torix",
        "blocks": [
          [
            {
              "term": "Tell the truth.",
              "text": "Torix distinguishes a fact, a feeling and an image. An estimate remains an estimate. When it does not know, it says so."
            },
            {
              "term": "Be for everyone.",
              "text": "Grandmothers included. If one of them cannot use it without help, it is up to Torix to change, not her."
            },
            {
              "term": "Never become an idol.",
              "text": "Torix is neither an oracle nor a consciousness. It does not ask to be taken at its word."
            },
            {
              "term": "Never push you to buy.",
              "text": "It helps you know better what you already have."
            },
            {
              "term": "Know when to be quiet.",
              "text": "Torix has hours of rest, at night. A tool that respects you has no need to hold on to you."
            },
            {
              "term": "Know its place.",
              "text": "Torix accompanies. It replaces neither a voice, nor a presence, nor a memory told around the table."
            }
          ]
        ]
      },
      {
        "heading": "The other unknown",
        "blocks": [
          "People talk a lot about one unknown: how far will machines go? I do not have the answer, and I am wary of those who do.",
          "Another one concerns me more. What will remain of us, when everything is recorded and almost nothing is told? We keep thousands of photos and forget the names. We pass on objects and lose their story within a generation.",
          "For some, this forgetting is not a figure of speech. When memory grows fragile, with age or with a disease such as Alzheimer’s, finding an object, a name or a habit again becomes the effort of every day.",
          "For them, a project already exists: a memory aid. It is a simple assistant that recalls what it has been told. It does not treat anyone. It replaces neither a doctor nor a loved one. It helps keep the thread. And because these confidences touch on health, the person’s consent comes before everything else.",
          "Torix tries to answer that unknown. It does not predict the future. It helps carry into it what matters.",
          "Today, Torix is opening as a beta. One day it will be open to everyone: that is the goal. I am not giving a date, because I would rather open it when it deserves your trust.",
          "The rest will be built with you: designers, developers, independents, families. If this question speaks to you too:"
        ]
      }
    ],
    "cta": "Write to me",
    "signature": "Clément Ougier, creator of Torix"
  }
}
