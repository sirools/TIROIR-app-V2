# Site public de Torix

Vitrine de Torix, **https://torixai.app** : Next.js (Pages Router), comme
`web/`, hébergée sur Vercel. Le domaine reste chez IONOS (1&1) : IONOS ne sert qu'à faire
pointer le nom vers Vercel, il n'héberge rien.

**Rien du savoir de Torix ici.** Les fiches (`knowledge.ts`,
`directions.ts`, `memory.ts`, `ownership.ts`, `savoir.md`) restent côté
serveur sur tiroir.app. Ce site ne reprend que l'orbe (`components/`,
copie de `web/components/torix/TorixOrb.tsx`, `palette.ts`, `heading.ts`).

## En local

```bash
cd torix-site
npm install
npm run dev
```

Puis http://localhost:3100.

## Mise en ligne sur Vercel

1. Vercel → **Add New… → Project** → importer le dépôt `sirools/TIROIR-app-V2`.
2. **Root Directory** : `torix-site`. Framework : Next.js (détecté seul).
   Aucune variable d'environnement.
3. **Deploy**. Le site répond d'abord sur une adresse en `.vercel.app`.
4. Dans le projet → **Settings → Domains** → ajouter `torixai.app` et
   `www.torixai.app` (rediriger `www` vers `torixai.app`). Vercel affiche
   les enregistrements DNS à créer.

Le domaine en `.app` n'ouvre qu'en HTTPS (règle imposée à tout le `.app`) :
le site ne répond qu'une fois le certificat de Vercel posé.

## Brancher le domaine chez IONOS

Dans IONOS → **Domaines & SSL** → `torixai.app` → **DNS** :

1. Supprimer les enregistrements **A** et **AAAA** existants sur `@`
   (la page de parking IONOS), sinon ils entrent en conflit.
2. Ajouter l'enregistrement **A** sur `@` avec l'adresse IP donnée par
   Vercel.
3. Ajouter un **CNAME** sur `www` avec la cible donnée par Vercel.
4. Attendre que Vercel passe le domaine en « Valid Configuration »
   (quelques minutes à quelques heures). Le certificat HTTPS est fait par
   Vercel, gratuitement.

Recopier les valeurs exactes affichées par Vercel plutôt que des valeurs
trouvées ailleurs : elles peuvent changer d'un projet à l'autre.
