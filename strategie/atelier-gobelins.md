# Atelier Gobelins — « Claude pour les designers »

> Préparé le 19/12/2026. Atelier pas encore proposé ni daté. Une demi-journée,
> 20 à 30 étudiants, **sur la pré-prod seulement** (projet Supabase
> `tiroir-preprod`, réf. `qjcwunmfhgkflebguoxo`), jamais sur la prod.
>
> À lire avec : `preprod/EMAILS-preprod.md` (e-mails),
> `strategie/backoffice-bac-a-sable.md` (accès étudiant au back-office),
> `strategie/espace-etudiant.md` (l'espace étudiant lui-même).

## 0. Trois points bloquants, à trancher avant de proposer une date

1. **Les étudiants ne peuvent pas joindre la pré-prod.** Le site de pré-prod
   tourne sur le NAS (`http://192.168.1.23:8151`), joignable seulement depuis
   le réseau de la maison, et c'est voulu (aucun port ouvert vers Internet).
   **Décidé le 19/12/2026 : un projet Vercel à part**, `tiroir-preprod`
   (`https://tiroir-preprod.vercel.app`), branché sur la base de pré-prod,
   déployé depuis une branche `preprod`. Procédure : `preprod/VERCEL-preprod.md`
   (rien de créé). Sur la base de pré-prod, le code coupe tout seul les
   e-mails et l'indexation.
2. **Le lien de connexion des étudiants est un e-mail de l'Auth Supabase**,
   que `EMAIL_SANDBOX` ne couvre pas. Sans SMTP personnalisé sur le projet de
   pré-prod, Supabase n'écrit qu'aux membres de l'équipe du projet : les
   étudiants ne recevraient rien.
   **Décidé le 19/12/2026 : comptes créés d'avance (voie A)**, sans aucun
   e-mail. `web/scripts/preprod-atelier-comptes.ts` crée
   `etudiant01@atelier.tiroir.invalid`… rattachés à la promotion (même
   déclencheur que l'inscription par code), mots de passe imprimés sur des
   cartes. Zéro e-mail, zéro adresse personnelle collectée, pas de SMTP à
   brancher. (Voie écartée : SMTP Resend sur la pré-prod, chaque étudiant
   recevant son lien à sa propre adresse.)
3. **L'espace étudiant n'est pas en pré-prod** : aucun des trois brouillons
   SQL n'y est appliqué (vérifié le 19/12/2026 : ni `student_cohorts`, ni
   `spend_ai_student`, ni `student_groups`).

Le back-office « bac à sable » est codé (`strategie/backoffice-bac-a-sable.md`),
pas appliqué : un quatrième brouillon SQL, et `BACKOFFICE_SANDBOX=true` sur
Vercel. Sans lui, la partie back-office se fait en démonstration projetée
par toi, depuis ton compte admin de pré-prod.

## 1. L'espace étudiant en pré-prod

### Ordre d'application

1. `supabase/drafts/espace_etudiant.sql`
2. `supabase/drafts/espace_etudiant_responsables.sql` (après 1 : réécrit six
   fonctions de 1)
3. `supabase/drafts/espace_etudiant_quotas_reduits.sql` (après 1 : change
   les valeurs par défaut de `student_cohorts`)
4. `supabase/drafts/backoffice_bac_a_sable.sql` (après 1 : colonne
   `student_cohorts.backoffice_sandbox`, deux tables, une fonction ; rien
   pour la prod)

Tous additifs et rejouables. Puis redéployer les fonctions IA pour le message
de refus.

### Commandes (à lancer par toi, aucune n'a été lancée)

Avant tout, sur une base **jetable** (jamais la prod ni la pré-prod) :

```bash
./supabase/drafts/tests/run.sh "postgresql://postgres@localhost:5432/tiroir_drafts_test"
```

Vérifier que `spend_ai` de la pré-prod est bien celle du 08/11/2026 (le
brouillon la remplace) — dans l'éditeur SQL du projet **tiroir-preprod**,
comparer avec `supabase/migrations/20261108143238_ai_credits_spend.sql` :

```sql
SELECT pg_get_functiondef('public.spend_ai(text,integer)'::regprocedure);
```

Appliquer : dashboard Supabase → projet **tiroir-preprod** (vérifier le nom
en haut à gauche) → SQL Editor → coller chaque fichier, dans l'ordre, et
exécuter. C'est la voie déjà suivie pour les brouillons en prod, et elle
n'inscrit rien dans `schema_migrations` (la version définitive sera celle de
la prod). En ligne de commande, si le mot de passe de la base de pré-prod est
retrouvé :

```bash
psql "<chaîne de connexion de tiroir-preprod>" -v ON_ERROR_STOP=1 -f supabase/drafts/espace_etudiant.sql
```

```bash
psql "<chaîne de connexion de tiroir-preprod>" -v ON_ERROR_STOP=1 -f supabase/drafts/espace_etudiant_responsables.sql
```

```bash
psql "<chaîne de connexion de tiroir-preprod>" -v ON_ERROR_STOP=1 -f supabase/drafts/espace_etudiant_quotas_reduits.sql
```

Redéployer les fonctions IA sur la pré-prod, depuis `main` à jour :

```bash
supabase functions deploy detect-scene describe-object chat-turn estimate-value --project-ref qjcwunmfhgkflebguoxo
```

Et, en même temps, le bac à sable des e-mails (`preprod/EMAILS-preprod.md`, § 4) :

```bash
supabase secrets set --project-ref qjcwunmfhgkflebguoxo EMAIL_SANDBOX=true EMAIL_SANDBOX_ALLOW=<ton adresse>
```

```bash
supabase functions deploy create-share-link send-lifecycle-emails --project-ref qjcwunmfhgkflebguoxo
```

Enfin, Authentication → URL Configuration du projet de pré-prod : ajouter
`https://tiroir-preprod.vercel.app/etudiants/connexion`.

### Créer la promotion « Gobelins — atelier »

Dans `/admin/etudiants` **du site de pré-prod** (pas
`backoffice.tiroir.app`, qui est la prod) :

1. « Ouvrir l'espace » (interrupteur général) — seulement le jour J.
2. « Nouvelle promotion » :

| Champ | Valeur |
| --- | --- |
| Nom | Gobelins — atelier |
| Code | `GOBELINS-ATELIER` (majuscules, chiffres, tirets, 4 à 32) |
| Fin | le jour J à 23 h 59 — l'accès se ferme à la seconde, les données sont purgées la nuit suivante |
| Analyses par étudiant | 8 |
| Estimations de valeur par étudiant | 3 |
| Plafond de la promotion | **12 €** (et non les 60 € par défaut) |
| Étudiants au plus | 30 |
| Lien Ulule | non coché |

3. Cocher le bac à sable (SQL, pas de case dans le formulaire) :

   ```sql
   UPDATE public.student_cohorts SET backoffice_sandbox = true WHERE code = 'GOBELINS-ATELIER';
   ```

4. Le jour J, au début de l'atelier : « Activer le code ». À la fin :
   « Désactiver le code ».

### Coût IA maximal

Quotas réduits : 8 analyses (1 c chacune en coût estimé) et 3 estimations
(10 c chacune) par étudiant, soit **0,38 € au plus par étudiant** en coût
estimé, volontairement au-dessus du réel.

| Étudiants | Plafond estimé (quotas pleins) | Coût réel attendu |
| --- | --- | --- |
| 20 | 7,60 € | 3,30 à 7,20 € |
| 30 | **11,40 €** | 5,00 à 10,80 € |

Réel : analyse Haiku 0,2 à 0,74 c, estimation Sonnet + recherche web 5 à
10 c (jamais mesurée) — `strategie/torix-et-tiroir.md`, § 3. Le poste qui
décide est l'estimation (≈ 80 % du total). Un plafond de promotion à 12 €
fait tomber plafond et quotas ensemble : même si l'estimation coûtait le
double de ce qu'on croit, l'IA s'arrête à 12 € de coût estimé. Retouche
photo et vignettes Gemini exclues de l'espace étudiant (et `GEMINI_API_KEY`
n'est pas posée en pré-prod). Le back-office bac à sable n'appelle pas l'IA.
À noter : la dépense part sur la clé Anthropic de la pré-prod
(`ANTHROPIC_API_KEY` des secrets de `tiroir-preprod`) — vérifier sur quel
compte elle est facturée. Fiche de Torix mise à jour (`knowledge.ts`,
fiche `etudiants`).

### Créer les comptes et les cartes (voie A)

La promotion doit exister, son **code être actif et l'espace ouvert** au
moment de la création : le déclencheur `attach_student_cohort` refuse
sinon. Le script refuse toute base autre que la pré-prod et écrit les cartes
**hors du dépôt** (les mots de passe n'existent que là).

```bash
cd web && PREPROD_URL=https://qjcwunmfhgkflebguoxo.supabase.co PREPROD_SERVICE_KEY=<clé service de la pré-prod> SITE=https://tiroir-preprod.vercel.app CODE=GOBELINS-ATELIER COMPTES=30 CARTES=$HOME/Desktop/cartes-atelier.html npx vite-node scripts/preprod-atelier-comptes.ts creer
```

Clé service de la pré-prod : `supabase projects api-keys --project-ref
qjcwunmfhgkflebguoxo`. Prévoir quelques comptes de plus que d'inscrits
(30 pour 25). Imprimer `cartes-atelier.html` (8 cartes par page A4), puis
le supprimer. Si les comptes sont créés la veille, on peut ensuite
désactiver le code jusqu'au jour J : les comptes restent rattachés, l'IA
attend la réactivation.

## 2. Déroulé de la demi-journée (3 h 30)

| Heure | Durée | Quoi |
| --- | --- | --- |
| 0:00 | 20 min | Accueil. Tiroir en deux mots, pourquoi un designer pilote un SaaS avec des outils internes. Règle du jour : tout est faux (pré-prod), rien ne part. |
| 0:20 | 25 min | Démonstration : comment Tiroir est construit avec Claude (une demande, une branche, une demande de fusion ; le design system `design/tokens.json` ; Claude Code qui lit le dépôt). |
| 0:45 | 45 min | **Atelier 1 — l'app côté utilisateur** (étapes ci-dessous). |
| 1:30 | 15 min | Pause. |
| 1:45 | 50 min | **Atelier 2 — le back-office** : quotas, e-mails, simulation, dans le bac à sable (s'il n'est pas appliqué : démonstration et travail en binôme sur la simulation). |
| 2:35 | 35 min | **Atelier 3 — Claude pour les designers** : chaque binôme propose, avec Claude, une amélioration d'un écran vu dans la journée (fiche objet, e-mail, tableau de quotas) : maquette ou texte, pas de code en prod. |

TD de suite possible (2 h, ou à la place de l'atelier 3 en version courte) :
la vente privée instantanée, `strategie/td-vente-instantanee.md`.
| 3:10 | 20 min | Restitution, questionnaire de l'espace étudiant, fin. Désactiver le code. |

## 3. Ce que font les étudiants, étape par étape

**Atelier 1 — l'app**
1. Prendre une carte. Ouvrir l'adresse écrite dessus
   (`https://tiroir-preprod.vercel.app/login?next=/etudiants/atelier`).
2. Se connecter avec l'adresse et le mot de passe de la carte : on arrive
   dans l'atelier. Aucune adresse personnelle à donner.
3. Dans l'atelier, photographier un objet à soi (une photo par objet).
4. Lire la fiche proposée par l'IA : titre, catégorie, description, état.
   Noter ce qui est juste, ce qui est faux, ce qui manque.
5. Corriger la fiche.
6. Demander une estimation de valeur (3 au plus : choisir les objets).
7. Recommencer avec 2 ou 3 objets (8 analyses au plus).
8. Question à garder pour la restitution : où l'IA se trompe-t-elle, et
   comment l'interface devrait-elle le montrer ?

**Atelier 2 — le back-office** (avec le bac à sable)
1. Ouvrir `/admin/bac-a-sable` avec le même compte.
2. Quotas : changer les quotas du plan gratuit, voir l'effet sur le coût.
3. E-mails : choisir « Enchère dépassée », la lire en HTML et en texte,
   l'« envoyer » à soi, constater dans le journal qu'elle n'est pas partie.
4. Simulation : 10 000 inscrits, 5 % de conversion — le modèle tient-il ?
   Que se passe-t-il si l'estimation coûte deux fois plus ?

**Fin**
- Remplir le questionnaire de l'espace étudiant (trois questions et un champ
  libre).

## 4. La veille : liste de vérification

- [ ] **Site de pré-prod public** en ligne sur `https://tiroir-preprod.vercel.app`,
      branche `preprod` à jour, vérifications de `preprod/VERCEL-preprod.md`
      (§ 4) faites : `noindex`, adresse Supabase de la pré-prod, `/admin`.
      Ne plus pousser sur `preprod` jusqu'à la fin de l'atelier.
- [ ] **E-mails coupés** : `EMAIL_SANDBOX=true` et `EMAIL_SANDBOX_ALLOW=<ton
      adresse>` sur le site **et** dans les secrets des Edge Functions ;
      `create-share-link` et `send-lifecycle-emails` redéployées. Test :
      depuis un compte de test, déclencher un e-mail vers une adresse non
      autorisée → rien reçu, une ligne `[email-sandbox]` dans les journaux.
- [x] **Crons de la pré-prod** (fait le 19/12/2026) : la relance
      `lifecycle-presentation` désactivée, `encheres_cron_url` pointe sur la
      pré-prod (`preprod/EMAILS-preprod.md`, § 3).
- [x] **Notifications Market** (fait le 19/12/2026) : les 30 en attente,
      toutes du 16/12 (essais de paiement), supprimées ; table vide.
- [ ] **Comptes et cartes** : `preprod-atelier-comptes.ts creer` lancé,
      cartes imprimées, fichier des cartes supprimé ; une carte testée sur un
      téléphone (connexion, arrivée dans l'atelier).
- [ ] **Promotion active** : interrupteur ouvert, code activé, date de fin le
      jour J, 8 / 3, plafond 12 €, 30 étudiants, `backoffice_sandbox` coché.
- [ ] **Bac à sable** : `BACKOFFICE_SANDBOX=true` sur Vercel et redéployé ;
      une carte ouvre `/admin` → renvoyée vers `/admin/bac-a-sable`, header
      réduit à « Bac à sable » ; un « envoi » d'e-mail → « Pas parti ».
- [ ] **Parcours testé** de bout en bout avec une carte : connexion, une
      photo, une fiche, une estimation, le questionnaire ; puis code
      désactivé → entrée refusée ; puis réactivé.
- [ ] **Quotas** : le tableau de bord de la promotion affiche 0 dépense.
- [ ] **Sauvegarde de la pré-prod** : depuis le dashboard (Database →
      Backups, si le plan du projet en fait), ou un export du schéma et des
      données de la pré-prod (`supabase db dump --linked`, qui demande Docker,
      depuis un dossier de travail relié à la pré-prod — jamais le dépôt,
      relié à la prod).
- [ ] **Données fictives** : `remplir` lancé (il relève aussi `app_settings`
      dans `SAUVEGARDE`, à garder jusqu'au lendemain) :
      ```bash
      cd web && PREPROD_URL=https://qjcwunmfhgkflebguoxo.supabase.co PREPROD_SERVICE_KEY=<clé service de la pré-prod> SAUVEGARDE=$HOME/Desktop/app-settings-preprod.json npx vite-node scripts/preprod-atelier-remplir.ts remplir
      ```
      `/admin` de la pré-prod montre ~40 comptes, des objets et des coûts IA.
- [ ] Le Torix Lab reste fermé à tous sauf toi : `TORIX_OWNER_EMAIL` posé
      sur le site de pré-prod, aucun étudiant admin.

## 5. Après l'atelier : remise à zéro

1. Désactiver le code, fermer l'interrupteur de l'espace.
2. Purger la promotion : avancer la date de fin à maintenant, puis « Purger »
   dans `/admin/etudiants` (ou attendre la purge de la nuit si `CRON_SECRET`
   est posé). Les réponses au questionnaire restent, sans lien avec une
   adresse.
3. Ramasser tout le lot `atelier-gobelins` (comptes de démonstration et
   comptes étudiants, photos), vider les tables du bac à sable et remettre
   `app_settings` comme la veille :
   ```bash
   cd web && PREPROD_URL=https://qjcwunmfhgkflebguoxo.supabase.co PREPROD_SERVICE_KEY=<clé service de la pré-prod> SAUVEGARDE=$HOME/Desktop/app-settings-preprod.json npx vite-node scripts/preprod-atelier-remplir.ts vider
   ```
   Il ne touche qu'aux comptes qui portent l'étiquette du lot **et** une
   adresse `demoNN@` ou `etudiantNN@atelier.tiroir.invalid`.
4. Supprimer le fichier `SAUVEGARDE`.
5. Vérifier : 4 comptes en pré-prod comme avant l'atelier (ou le compte
   attendu), dépense de la promotion figée dans le tableau de bord.
