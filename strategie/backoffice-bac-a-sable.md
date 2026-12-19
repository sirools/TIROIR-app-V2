# Back-office « bac à sable » pour les étudiants — conception

> 19/12/2026, pour l'atelier Gobelins (`strategie/atelier-gobelins.md`).
> **Codé le 19/12/2026** (même branche que l'atelier), script de
> remplissage et de remise à zéro compris (§ 4 et 5).
> Rien n'est appliqué ni déployé : brouillon SQL
> `supabase/drafts/backoffice_bac_a_sable.sql`, à passer sur la pré-prod
> après les trois brouillons de l'espace étudiant.
>
> Ce qui a changé en route : le troisième verrou est la règle des e-mails
> (`sandboxActive`), toujours vraie sur la base de pré-prod ; la case
> « bac à sable » de la promotion se coche en SQL, pas dans le formulaire
> (§ 2).

## Ce qu'on veut

Un étudiant de l'atelier entre dans un back-office qui ressemble au vrai :
il règle des quotas, regarde ce que deviendraient les e-mails, joue avec la
simulation économique. Il ne touche jamais au vrai pilotage, ni au Torix Lab,
ni à une donnée réelle. Et rien de tout cela ne peut s'allumer en prod.

## 1. Impossible à activer en prod : trois verrous côté serveur

Une fonction unique, `sandboxBackofficeEnabled()` (`web/lib/sandboxBackoffice.ts`),
vraie **seulement si les trois conditions sont réunies** :

1. `BACKOFFICE_SANDBOX=true` dans l'environnement du serveur ;
2. l'URL Supabase (`NEXT_PUBLIC_SUPABASE_URL`) porte la réf. de la pré-prod
   (`qjcwunmfhgkflebguoxo`, liste blanche écrite dans le code) **et pas**
   celle de la prod (`jsduaelevpwflvwhhhvx`, liste noire écrite dans le code) ;
3. le bac à sable des e-mails est actif (`sandboxActive`,
   `lib/emailSandbox.ts`) — toujours vrai sur la base de pré-prod, même sans
   `EMAIL_SANDBOX`.

Pourquoi pas la seule variable : une variable se copie par erreur d'un
environnement à l'autre (Vercel Preview → Production). La réf. de la base,
elle, ne ment pas : un serveur branché sur la base de prod refuse, quelle que
soit la variable.

Tests (`web/__tests__/sandboxBackoffice.test.ts`) :
- base de prod + `BACKOFFICE_SANDBOX=true` + `EMAIL_SANDBOX=true` → **refusé** ;
- base inconnue ou adresse trompeuse (réf. de pré-prod en sous-domaine ou
  en paramètre) → refusé ; pré-prod sans `BACKOFFICE_SANDBOX` → refusé ;
- pré-prod + `BACKOFFICE_SANDBOX=true` → accepté ;
- toute route `/api/sandbox/*` et page `/admin/bac-a-sable/*` appelle la garde
  (test qui parcourt les fichiers, comme `torixPrive.test.ts`).

## 2. Qui entre : les comptes de la promotion de l'atelier

- Nouvelle colonne (brouillon SQL à part, pré-prod seulement) :
  `student_cohorts.backoffice_sandbox BOOLEAN NOT NULL DEFAULT false`.
  **Se coche en SQL** sur la pré-prod, pas dans `/admin/etudiants` : la
  colonne n'existe pas en prod, et le formulaire y planterait.

  ```sql
  UPDATE public.student_cohorts SET backoffice_sandbox = true WHERE code = 'GOBELINS-ATELIER';
  ```

  La décision est prise par `sandbox_backoffice_access(uid)` (service_role
  seulement) : promotion cochée **et** `student_access_open`.
- Un admin de la pré-prod entre aussi (pour préparer et montrer), sur sa
  propre copie.
- Garde `requireSandboxPage` / `requireSandboxApi` : verrous du § 1, compte
  connecté, compte étudiant (`profiles.student_cohort_id`), promotion ouverte
  (`student_access_open`) et cochée `backoffice_sandbox`.
- **Aucune garde existante n'est élargie.** `requireAdminPage`,
  `requireTorixOwnerPage`, `requireTorixOwnerApi`, `requireStudentsPage`
  restent intactes ; un étudiant n'est jamais admin (`profiles.is_admin`
  reste faux). Test : `adminAuth.ts`, `studentsAccessServer.ts` et
  `torixOwner.ts` ne mentionnent pas le bac à sable ; la page vérifie la
  pré-prod avant même de lire la session (404 sinon).

## 3. Ce qu'il voit

Une section de plus dans `lib/adminNav.ts` (`visible: a => a.isSandbox`),
sous `/admin/bac-a-sable`, avec trois onglets — et rien d'autre dans le
header :

| Onglet | Ce qu'il fait | Où il écrit |
| --- | --- | --- |
| **Quotas** | Les quotas de `/admin` (gratuit, Premium, Pro, assistant, coûts estimés), 14 réglages bornés (`SANDBOX_SETTINGS`), avec le coût IA maximal d'un compte de chaque plan. | Dans **sa copie** des réglages : `sandbox_settings(user_id, settings jsonb)`, seulement ce qui diffère de `app_settings`. Jamais `app_settings` : 25 étudiants qui règlent la même ligne en même temps, ce serait le chaos, et ce serait les réglages de la pré-prod entière. |
| **E-mails** | Quatre vrais gabarits du site remplis de données inventées (nouveau message, enchère dépassée, enchère gagnée, merci de campagne — `lib/sandboxEmails.ts`), rendus HTML et texte, l'« envoyer ». | L'« envoi » n'appelle **ni** `sendEmail **ni** Resend : il applique la règle de `sendEmail` (`sandboxDecision`) à l'adresse du compte et écrit la décision dans `sandbox_email_log`, 200 lignes au plus par compte (destinataire masqué, sujet, gabarit, décision du bac à sable). L'étudiant voit sa propre liste « ce qui serait parti ». |
| **Simulation** | La simulation économique de `/admin` (code déplacé tel quel dans `lib/adminSimulation.ts`, partagé), alimentée par **ses** quotas et coûts. | Rien côté serveur (navigateur seulement, comme aujourd'hui). |

Jamais : Accueil (revenus réels), Facturation, Marketing, Pro (liste de
comptes et d'adresses), Étudiants, Ulule, Market, Torix Lab, Torix Voix. Le
`/admin` lui-même renvoie un compte bac à sable vers `/admin/bac-a-sable`
(comme un responsable de promotion est renvoyé vers `/admin/etudiants`).

API dédiées `/api/sandbox/settings` et `/api/sandbox/emails`, chacune derrière
`requireSandboxApi` ; elles ne lisent et n'écrivent que les lignes du compte
(`user_id = auth.uid()`). Les API d'admin ne sont pas réutilisées avec une
garde élargie.

## 4. Données fictives seulement : le script de remplissage

`web/scripts/preprod-atelier-remplir.ts remplir` (codé le 19/12/2026 ;
logique pure dans `lib/atelierSeed.ts`, 14 tests dans
`__tests__/atelierSeed.test.ts`) :

- **refuse de tourner** si la réf. de la base n'est pas celle de la
  pré-prod (vérifié : lancé contre la prod, « Base de PROD : refusé. »), et
  retire `RESEND_API_KEY` de son environnement ;
- sauvegarde d'abord `app_settings` dans `SAUVEGARDE` (fichier hors du
  dépôt, exigé ; jamais écrasé s'il existe déjà : c'est l'état d'avant) ;
- crée `COMPTES` comptes (40 par défaut, 60 au plus)
  `demoNN@atelier.tiroir.invalid`, étiquetés `seed_batch = 'atelier-gobelins'`
  et `seed_role = 'demo'`, **sans code de promotion** (ce ne sont pas des
  étudiants) et sans mot de passe (personne ne s'y connecte) ;
- sur 40 : 28 gratuits, 9 Premium, 3 Pro ; abonnements inventés dans le
  journal `subscriptions` (source `stripe`, `sub_demo_atelier-gobelins_NN`,
  jamais un vrai identifiant Stripe) ;
- 1 à 4 collections par compte, des objets tirés d'un petit catalogue
  (salon, vinyles, photo, garde-robe, atelier, jeux), statuts variés,
  valeur estimée ; **une photo par objet, un aplat de couleur fabriqué par
  le script** (PNG, aucune image téléchargée) ;
- appels IA inventés dans `ai_usage` (analyse, estimation, retouche photo
  pour les abonnés), étalés sur deux mois, quelques dollars en tout : ils
  nourrissent le tableau des coûts IA de `/admin` ;
- déterministe (graine fixe) : deux remplissages donnent la même base ;
- refuse de tourner si des comptes de démonstration existent déjà.

Les comptes étudiants, eux, viennent de `scripts/preprod-atelier-comptes.ts`
(voie A, cartes imprimées).

## 5. Remise à zéro après l'atelier

`web/scripts/preprod-atelier-remplir.ts vider`, mêmes verrous :

1. supprime les comptes de démonstration **et** les comptes étudiants du lot
   (étiquette et adresse exigées ensemble), avec leurs photos ; objets,
   collections, abonnements et dépenses partent avec le compte
   (`ON DELETE CASCADE`) ;
2. la purge de la promotion reste à faire par `/admin/etudiants` (date de fin
   avancée, puis « Purger ») — les retours au questionnaire restent, sans
   lien avec une adresse ;
3. vide `sandbox_settings` et `sandbox_email_log` (et le dit s'ils
   n'existent pas) ;
4. remet `app_settings` depuis `SAUVEGARDE` si elle est donnée ;
5. affiche un compte rendu : comptes supprimés, échecs, fichiers, lignes.

Filet : la sauvegarde de la pré-prod faite la veille
(`strategie/atelier-gobelins.md`, liste de la veille).

## Ce qui est codé, ce qui reste

Codé : verrous et gardes (`lib/sandboxBackoffice.ts`,
`lib/sandboxAccessServer.ts`), brouillon SQL et ses 15 tests, page
`/admin/bac-a-sable`, API `/api/sandbox/settings` et `/api/sandbox/emails`,
section du header, renvoi depuis `/admin`, tests
`web/__tests__/sandboxBackoffice.test.ts` (23).

Puis le script de remplissage et de remise à zéro
(`scripts/preprod-atelier-remplir.ts`, `lib/atelierSeed.ts`, 14 tests).
Jamais lancé sur la pré-prod : les colonnes, tables et le seau qu'il écrit
ont été vérifiés en lecture seule le 19/12/2026.

Estimation d'origine :

| Morceau | Taille |
| --- | --- |
| `sandboxBackoffice.ts` + gardes + tests des verrous | petit |
| Brouillon SQL : colonne `backoffice_sandbox`, tables `sandbox_settings`, `sandbox_email_log`, règles « propriétaire seul » | petit, pré-prod seulement |
| Pages `/admin/bac-a-sable` (reprise des panneaux Quotas et Simulation de `admin.tsx`, à extraire en composants) | moyen — le plus gros morceau |
| Onglet E-mails (rendu des gabarits existants + journal) | moyen |
| Scripts remplir / vider | moyen |

Ordre conseillé : verrous et tests d'abord, puis scripts (utiles même sans
back-office), puis pages.
