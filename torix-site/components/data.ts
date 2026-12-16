// Page Données, pour les développeurs. Les champs de la fiche sont ceux de la
// vraie structure (table `objects`, attributs plats). Ne rien annoncer ici qui
// n'existe pas : ni API publique, ni jeu de données, ni modèle entraîné.
import type { Lang } from './copy'

export const DATA_PATHS: Record<Lang, string> = { fr: '/donnees', en: '/en/data' }

/** Qui a écrit la valeur : l'IA, la personne, ou personne encore. */
export type Origin = 'ai' | 'person' | 'empty'
export type Field = { key: string; nested?: boolean; proposed: string | number | null; approved: string | number; by: 'ai' | 'person' }

type DataCopy = {
  title: string; description: string; nav: string; link: string; label: string; heading: string; lead: string; status: string
  record: { heading: string; text: string; before: string; after: string; file: string; origins: Record<Origin, string>; note: string; fields: Field[] }
  kinds: { heading: string; text: string; cols: [string, string, string]; items: { title: string; format: string; author: string; use: string }[] }
  limits: { heading: string; items: { term: string; text: string }[] }
  build: { heading: string; rules: { term: string; text: string }[]; openTitle: string; open: string; cta: string }
}

export const DATA: Record<Lang, DataCopy> = {
  fr: {
    title: 'Données — De quoi Torix se nourrit | Torix',
    description: 'Pour les développeurs : la structure d’une fiche, qui écrit chaque champ, et ce que Torix ne fait pas de vos données.',
    nav: 'Données',
    link: 'Développeurs : voir les données',
    label: 'Pour les développeurs',
    heading: 'De quoi Torix se nourrit',
    lead: 'Des fiches écrites à deux : l’IA propose, la personne corrige. Voici leur structure, et qui écrit chaque champ.',
    status: 'Torix lit ces données pour aider. Il n’entraîne aucun modèle avec elles.',
    record: {
      heading: 'Une fiche, deux auteurs',
      text: 'Une photo de montre suffit pour une première proposition. Le plus important manque encore : seule la personne peut l’écrire.',
      before: 'Proposée par l’IA',
      after: 'Validée par la personne',
      file: 'fiche.json',
      origins: { ai: 'Écrit par l’IA', person: 'Écrit par la personne', empty: 'Pas encore connu' },
      note: 'Exemple inventé, avec les noms de champs réels.',
      fields: [
        { key: 'title', proposed: 'Montre mécanique', approved: 'La montre de mon grand-père', by: 'person' },
        { key: 'description', proposed: 'Montre à remontage manuel, cadran crème.', approved: 'Offerte pour mes 18 ans. Elle retarde.', by: 'person' },
        { key: 'location_note', proposed: null, approved: 'Commode de la chambre', by: 'person' },
        { key: 'category', nested: true, proposed: 'Montre', approved: 'Montre', by: 'ai' },
        { key: 'material', nested: true, proposed: 'Acier', approved: 'Acier', by: 'ai' },
        { key: 'color', nested: true, proposed: 'Crème', approved: 'Crème', by: 'ai' },
        { key: 'serial_number', nested: true, proposed: null, approved: 'A-1042', by: 'person' },
      ],
    },
    kinds: {
      heading: 'Quatre sortes de données',
      text: 'Chacune a un auteur et une utilité. Sans utilité, elle n’a pas à être demandée.',
      cols: ['Format', 'Auteur', 'Utilité'],
      items: [
        { title: 'La photo', format: 'Image', author: 'La personne', use: 'Reconnaître l’objet' },
        { title: 'La proposition', format: 'Champs JSON', author: 'L’IA', use: 'Éviter la page blanche' },
        { title: 'La correction', format: 'Champs JSON et texte libre', author: 'La personne', use: 'Rendre la fiche vraie' },
        { title: 'La question', format: 'Texte, ou voix transcrite', author: 'La personne', use: 'Retrouver, comprendre, décider' },
      ],
    },
    limits: {
      heading: 'Ce que Torix ne fait pas',
      items: [
        { term: 'Entraîner un modèle à votre insu.', text: 'Si Torix doit un jour apprendre des corrections, il le demandera. Refuser n’enlèvera rien.' },
        { term: 'Revendre les données.', text: 'Elles servent à aider la personne qui les confie.' },
        { term: 'Cacher d’où vient l’intelligence.', text: 'Les modèles qui reconnaissent une image ou rédigent un texte sont conçus par d’autres, avec leurs propres données d’entraînement. Torix ne les a pas choisies et ne peut pas en répondre.' },
      ],
    },
    build: {
      heading: 'Les règles de la structure',
      rules: [
        { term: 'Le vide plutôt que l’invention.', text: 'Un champ inconnu reste à null. Une valeur plausible mais fausse coûte plus cher qu’un trou.' },
        { term: 'Des attributs à plat.', text: 'Textes, nombres, vrai ou faux, null. Pas d’objets imbriqués dans attributes : la fiche reste lisible sans Torix.' },
        { term: 'La personne a le dernier mot.', text: 'Une correction remplace toujours la proposition de l’IA.' },
        { term: 'Indépendante du modèle.', text: 'La structure ne dépend d’aucun fournisseur. On peut changer de modèle sans réécrire les fiches.' },
      ],
      openTitle: 'Ce qui reste à construire',
      open: 'Il n’y a pas encore d’API publique, de kit de développement ni de jeu de données à télécharger. L’origine de chaque champ, montrée plus haut en couleur, n’est pas encore enregistrée dans la fiche. Si l’un de ces chantiers vous intéresse, parlons-en.',
      cta: 'Proposer une collaboration',
    },
  },
  en: {
    title: 'Data — What Torix feeds on | Torix',
    description: 'For developers: the structure of a record, who writes each field, and what Torix does not do with your data.',
    nav: 'Data',
    link: 'Developers: see the data',
    label: 'For developers',
    heading: 'What Torix feeds on',
    lead: 'Records written by two: the AI suggests, the person corrects. Here is their structure, and who writes each field.',
    status: 'Torix reads this data to help. It trains no model on it.',
    record: {
      heading: 'One record, two authors',
      text: 'A photo of a watch is enough for a first suggestion. What matters most is still missing: only the person can write it.',
      before: 'Suggested by the AI',
      after: 'Approved by the person',
      file: 'record.json',
      origins: { ai: 'Written by the AI', person: 'Written by the person', empty: 'Not known yet' },
      note: 'Invented example, with the real field names.',
      fields: [
        { key: 'title', proposed: 'Mechanical watch', approved: 'My grandfather’s watch', by: 'person' },
        { key: 'description', proposed: 'Hand-wound watch, cream dial.', approved: 'Given to me when I turned 18. It runs slow.', by: 'person' },
        { key: 'location_note', proposed: null, approved: 'Bedroom dresser', by: 'person' },
        { key: 'category', nested: true, proposed: 'Watch', approved: 'Watch', by: 'ai' },
        { key: 'material', nested: true, proposed: 'Steel', approved: 'Steel', by: 'ai' },
        { key: 'color', nested: true, proposed: 'Cream', approved: 'Cream', by: 'ai' },
        { key: 'serial_number', nested: true, proposed: null, approved: 'A-1042', by: 'person' },
      ],
    },
    kinds: {
      heading: 'Four kinds of data',
      text: 'Each has an author and a purpose. Without a purpose, it should not be asked for.',
      cols: ['Format', 'Author', 'Purpose'],
      items: [
        { title: 'The photo', format: 'Image', author: 'The person', use: 'Recognize the object' },
        { title: 'The suggestion', format: 'JSON fields', author: 'The AI', use: 'Avoid the blank page' },
        { title: 'The correction', format: 'JSON fields and free text', author: 'The person', use: 'Make the record true' },
        { title: 'The question', format: 'Text, or transcribed voice', author: 'The person', use: 'Find, understand, decide' },
      ],
    },
    limits: {
      heading: 'What Torix does not do',
      items: [
        { term: 'Train a model without your knowledge.', text: 'If Torix is ever to learn from corrections, it will ask. Refusing will take nothing away.' },
        { term: 'Sell the data.', text: 'It is there to help the person who shares it.' },
        { term: 'Hide where the intelligence comes from.', text: 'The models that recognize an image or write a text are designed by others, with their own training data. Torix did not choose that data and cannot answer for it.' },
      ],
    },
    build: {
      heading: 'The rules of the structure',
      rules: [
        { term: 'Empty rather than invented.', text: 'An unknown field stays null. A plausible but false value costs more than a gap.' },
        { term: 'Flat attributes.', text: 'Strings, numbers, true or false, null. No nested objects inside attributes: the record stays readable without Torix.' },
        { term: 'The person has the last word.', text: 'A correction always replaces the AI’s suggestion.' },
        { term: 'Independent of the model.', text: 'The structure depends on no provider. The model can change without rewriting the records.' },
      ],
      openTitle: 'What remains to be built',
      open: 'There is no public API, development kit or downloadable dataset yet. The origin of each field, shown in color above, is not yet stored in the record. If one of these projects interests you, let’s talk.',
      cta: 'Propose a collaboration',
    },
  },
}
