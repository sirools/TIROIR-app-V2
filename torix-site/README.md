# Site public de Torix

Vitrine de Torix, **https://torixai.app** : Next.js (Pages Router), comme
`web/`, hébergée sur Vercel. Le domaine reste chez IONOS (1&1) : IONOS ne sert qu'à faire
pointer le nom vers Vercel, il n'héberge rien.

**Rien du savoir de Torix ici.** Les fiches (`knowledge.ts`,
`directions.ts`, `memory.ts`, `ownership.ts`, `savoir.md`) restent côté
serveur sur tiroir.app. Ce site ne reprend que l'orbe (`components/`,
copie de `web/components/torix/TorixOrb.tsx`, `palette.ts`, `heading.ts`).

## Langues

Français sur `/`, anglais sur `/en`. Tous les textes sont dans
`components/copy.ts` ; la page est la même (`components/Vitrine.tsx`).

## La page

Refaite le 13/12/2026 d'après la maquette Framer du fondateur, dans le même
ordre : promesse, vision, écosystème, programmes, résidence, abonnements,
Lab, invitation, formulaire.

- `components/Sphere.tsx` : la sphère de l'accueil, en WebGL, sans bibliothèque.
- `components/Logo.tsx` : le logo Torix de 2023, lettres claires pour le fond
  sombre ; la flamme seule sert d'icône d'onglet (`public/favicon.svg`).
- `pages/parler.tsx` et `pages/en/talk.tsx` : « Parler à Torix », à l'écrit ou à
  la voix. Le modèle (`moteur/`) est fait maison et tourne dans le navigateur :
  ni serveur, ni clé, ni fournisseur d'IA. Il reconnaît le sujet de la question
  (`exemples.mjs`) et donne la réponse préparée (`reponses.ts`). Après un
  changement d'exemples : `node moteur/entrainer.mjs`, qui affiche aussi le
  score sur des questions jamais vues. Dossier hors licence MIT, voir
  `moteur/LICENCE.md`.
- `pages/donnees.tsx` et `pages/en/data.tsx` : les données, pour les
  développeurs. Textes et exemple de fiche dans `data.ts` ; les noms de champs
  suivent la table `objects`.
- `pages/manifeste.tsx` et `pages/en/manifesto.tsx` : le manifeste. Texte validé
  par le fondateur, dans `manifesto.ts` : ne pas le modifier sans lui.
- `pages/appareils.tsx` et `pages/en/devices.tsx` : pour quels téléphones Torix est
  conçu, avec une démonstration (`Phones.tsx`, textes dans `devices.ts`). Ne pas
  écrire « disponible » tant que Torix n'est pas ouvert au public.
- `components/Header.tsx` : en-tête toujours visible, resserré au défilement ;
  l'entrée de la partie en cours passe en bleu.
- `components/JoinForm.tsx` : un seul formulaire pour quatre demandes, envoyé par
  `pages/api/contact.ts` au moyen de Resend. Le site ne stocke rien. Variable
  Vercel nécessaire : `RESEND_API_KEY` (clé propre à Torix, envoi seulement).
- Police Geist (licence OFL), servie par le site. Couleurs dans `pages/_app.tsx`.

## En local

```bash
cd torix-site
npm install
npm run dev
```

Puis http://localhost:3100.

## Sur Vercel

Projet `torix-site` (équipe « Clément Ougier's projects »), créé le
10/12/2026, avec `torixai.app` et `www.torixai.app`. Adresse Vercel :
https://torix-site-tawny.vercel.app. `vercel.json` force le framework
Next.js (sans lui, le projet créé en ligne de commande servait des 404).

Le projet n'est pas relié à GitHub : il se déploie depuis ce dossier.

```bash
cd torix-site
npx vercel deploy --prod
```

Pour des déploiements automatiques à chaque fusion : Vercel → projet →
**Settings → Git** → relier `sirools/TIROIR-app-V2`, avec **Root
Directory** `torix-site`.

Le domaine en `.app` n'ouvre qu'en HTTPS (règle imposée à tout le `.app`) :
le site ne répond qu'une fois le certificat de Vercel posé.

## Brancher le domaine chez IONOS

Dans IONOS → **Domaines & SSL** → `torixai.app` → **DNS** :

1. Supprimer l'enregistrement **A** `217.160.0.125` et l'enregistrement
   **AAAA** `2001:8d8:100f:f000::200` sur `@` (la page de parking IONOS),
   sinon ils entrent en conflit.
2. Ajouter un **A** sur `@` → `76.76.21.21`.
3. Ajouter un **A** sur `www` → `76.76.21.21`.
4. Attendre que Vercel passe le domaine en « Valid Configuration »
   (quelques minutes à quelques heures). Le certificat HTTPS est fait par
   Vercel, gratuitement.

Valeurs données par Vercel le 10/12/2026 (`vercel domains inspect
torixai.app` pour les revoir).
