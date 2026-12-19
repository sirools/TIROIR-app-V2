# Back-office « bac à sable » pour les étudiants — conception

> 19/12/2026, pour l'atelier Gobelins (`strategie/atelier-gobelins.md`).
> **Codé le 19/12/2026** (même branche que l'atelier), sauf le script de
> remplissage (§ 4) et le vidage des tables du bac à sable (§ 5, point 3).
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

`web/scripts/preprod-atelier-remplir.ts` (même famille que
`preprod-ventes.ts`) :

- **refuse de tourner** si la réf. de la base n'est pas celle de la
  pré-prod, et retire `RESEND_API_KEY` de son environnement ;
- crée un lot étiqueté `seed_batch = 'atelier-gobelins'` (dans
  `user_metadata`) : ~40 comptes inventés en `@atelier.tiroir.invalid`
  (domaine réservé, aucun e-mail ne peut y arriver), répartis gratuit /
  Premium / Pro, avec abonnements fictifs (journal `subscriptions`, source
  `stripe`, mode test), objets et collections avec photos de démonstration
  (banque d'images libre de droits, déposée dans le seau de pré-prod), dépenses
  IA inventées pour nourrir les tableaux ;
- les comptes étudiants de la promotion, eux, existent déjà :
  `scripts/preprod-atelier-comptes.ts` (codé le 19/12/2026, voie A retenue),
  `etudiant01@atelier.tiroir.invalid`…, cartes imprimées, aucun e-mail. Le
  script de remplissage reprend son étiquette de lot et ses verrous.

## 5. Remise à zéro après l'atelier

`web/scripts/preprod-atelier-vider.ts`, mêmes verrous :

1. supprime les comptes du lot `atelier-gobelins` (et leurs objets, photos,
   abonnements, dépenses) — pour les comptes étudiants, c'est déjà
   `preprod-atelier-comptes.ts vider` ;
2. purge la promotion de l'atelier par la purge existante
   (`purgeEndedCohorts`, après avoir avancé la date de fin) — les retours au
   questionnaire restent, sans lien avec une adresse ;
3. vide `sandbox_settings` et `sandbox_email_log` ;
4. remet `app_settings` dans l'état sauvegardé la veille (copie JSON prise
   par le script de remplissage) ;
5. affiche un compte rendu : combien de comptes, objets, photos supprimés,
   ce qui reste.

Filet : la sauvegarde de la pré-prod faite la veille
(`strategie/atelier-gobelins.md`, liste de la veille).

## Ce qui est codé, ce qui reste

Codé : verrous et gardes (`lib/sandboxBackoffice.ts`,
`lib/sandboxAccessServer.ts`), brouillon SQL et ses 15 tests, page
`/admin/bac-a-sable`, API `/api/sandbox/settings` et `/api/sandbox/emails`,
section du header, renvoi depuis `/admin`, tests
`web/__tests__/sandboxBackoffice.test.ts` (23).

Reste : le script de remplissage (§ 4) — sans lui, le bac à sable marche
(il ne lit que `app_settings`), seules les pages réelles de la pré-prod
restent maigres ; et, au § 5, vider les deux tables, en attendant :

```sql
TRUNCATE public.sandbox_settings, public.sandbox_email_log;
```

(Les lignes partent aussi seules quand les comptes sont supprimés :
`ON DELETE CASCADE`.)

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
