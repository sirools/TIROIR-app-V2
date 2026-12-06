# Espace étudiant — mise en route

> Construit le 01/12/2026 pour le TP du DUT informatique de Dijon (~150
> étudiants, encadré par Antoine Pernet). Rien n'est en production : le SQL
> est un brouillon, l'interrupteur est coupé par défaut.

## Ce que c'est

- **Entrée** : `https://tiroir.app/etudiants`. Code de promotion + adresse
  e-mail → lien de connexion (sans mot de passe). Mention d'information
  affichée avant l'envoi : données collectées, finalité, suppression.
- **Atelier** : `https://tiroir.app/etudiants/atelier`. Une photo par objet (le gratuit n'en accepte qu'une, `free_photos_per_object`) →
  fiche proposée par l'IA (chat-turn, Haiku) → correction → estimation de
  valeur (estimate-value) → liste de ses objets → questionnaire (trois
  questions et un champ libre) → lien Ulule si la promotion l'affiche.
- **Tableau de bord** : `https://backoffice.tiroir.app/admin/etudiants`
  (admins). Interrupteur général, promotions, inscrits, IA consommée, coût
  estimé, retours et commentaires.

## Garanties (testées)

| Exigence | Où | Test |
| --- | --- | --- |
| Code désactivé, inconnu ou promotion terminée : entrée refusée | `check_student_signup`, déclencheur `on_auth_user_created_student` (le compte n'est même pas créé) | `supabase/drafts/tests/espace_etudiant.test.sql` |
| Quota par étudiant et plafond par promotion ; au-delà, l'IA ne répond plus | `spend_ai` → `spend_ai_student` | idem |
| Rien n'est facturé : ni crédits, ni quota du plan, ni écran de paiement | `spend_ai_student` (aucun appel aux crédits), pages `/etudiants` | idem, `web/__tests__/students.test.ts` |
| Un compte étudiant ne voit aucune donnée d'un autre | règles de lecture existantes (propriétaire seul) ; codes, retours et tableau de bord illisibles par les comptes | idem |
| Données de test isolées | `profiles.student_cohort_id` (non modifiable par le compte) ; ni partage, ni vente, ni enchère, ni messagerie, ni e-mail de relance | idem |
| Fermeture et suppression à la date de fin | accès fermé à la seconde (`student_cohort_open`) ; purge chaque nuit à 3 h 17 UTC (`/api/cron/etudiants`) ou à la main | idem |
| Interrupteur, coupé par défaut | `app_settings.student_space_enabled` ; coupé, `/etudiants` répond 404 et l'IA étudiante s'arrête | idem |

Abonnements, prix et Stripe : rien n'a changé.

## Valeurs par défaut d'une promotion

8 analyses et 3 estimations par étudiant (réduits de 3/4 le 01/12/2026,
faute de budget ; 30 et 12 auparavant — `supabase/drafts/espace_etudiant_quotas_reduits.sql`),
plafond de 60 € (200 € auparavant) de **coût estimé** (1 c par unité d'analyse, 10 c par estimation : volontairement
au-dessus des coûts mesurés ou estimés de `torix-et-tiroir.md`, section 3),
200 étudiants au plus. Tout se change par promotion dans le tableau de bord.

Avec ces quotas : 0,38 € au plus par étudiant en coût estimé (17 à 32 c
au coût réel attendu), 7,60 € au plus pour un groupe de 20, 57 € pour 150
étudiants : le plafond par défaut de 60 € couvre une promotion d'environ
150 étudiants. Au-delà de 157 étudiants (le maximum par défaut est 200),
c'est le plafond qui arrête l'IA le premier : le relever en créant la
promotion (nombre d'étudiants × 0,38 €). Le protocole des
fiches de TP (Dijon, Montbéliard) est recalé pour tenir dans 8 analyses et
3 estimations. Le poste qui décide est l'estimation de valeur, jamais mesurée.

## Mise en route, dans l'ordre

1. **Relire et appliquer le SQL** `supabase/drafts/espace_etudiant.sql`
   (additif, rejouable ; tests : `supabase/drafts/tests/run.sh`). Puis le
   déplacer dans `supabase/migrations/` sous sa version (voir leur README).
2. **Redéployer les fonctions IA** pour que le message de refus parle aux
   étudiants (sinon le refus a lieu quand même, avec le message générique) :
   ```bash
   supabase functions deploy detect-scene describe-object chat-turn enhance-object-photo scene-thumbnail estimate-value
   ```
3. **Supabase → Authentication → URL Configuration** : ajouter
   `https://tiroir.app/etudiants/connexion` aux adresses de redirection
   autorisées.
4. **Supabase → Authentication → Emails → Magic Link** : vérifier que le
   gabarit est en français, et y ajouter le code `{{ .Token }}` — un
   étudiant qui demande le lien sur l'ordinateur et ouvre l'e-mail sur son
   téléphone peut alors saisir le code. **Vérifier aussi l'envoi** : sans
   serveur SMTP personnalisé, Supabase n'envoie que quelques e-mails par
   heure, et 150 inscriptions en une minute échoueraient. Avec Resend
   (déjà utilisé pour les e-mails de Tiroir), relever la limite d'envoi
   dans Authentication → Rate Limits.
5. **Vercel** : ajouter la variable `CRON_SECRET` (une longue chaîne
   aléatoire). Sans elle, la purge nocturne ne tourne pas — la purge à la
   main reste possible depuis le tableau de bord.
6. **Tableau de bord** : créer la promotion (code proposé, date de fin),
   puis, le jour du TP, **ouvrir l'espace** et **activer le code**.
7. **Tester avant la séance** avec une adresse à soi : inscription,
   une photo, une estimation, le questionnaire, puis désactiver le code et
   vérifier que l'entrée est refusée.

## Responsables de promotion et groupes (Antoine)

Décidé le 01/12/2026 : l'enseignant crée ses groupes ; aucun nom d'étudiant.

- **Ajouter Antoine** : dans `/admin/etudiants`, sous la promotion,
  « Responsables » → son adresse. Il se connecte (ou crée son compte, puis
  confirme son adresse) et ouvre `https://backoffice.tiroir.app/admin/etudiants`.
  Il n'est pas admin : il ne voit que cet onglet et que ses promotions.
- **Ce qu'il fait** : créer un groupe par TD (nom + code d'entrée),
  activer ou désactiver le code d'un groupe ou de la promotion, avancer la
  date de fin.
- **Ce qui reste à Tiroir (admins)** : créer la promotion, quotas,
  plafond, date de fin plus tardive, interrupteur général, purge,
  responsables.
- **Groupes** : chaque groupe a son code ; tous partagent le quota par
  étudiant et le plafond de la promotion. Un code de groupe désactivé
  ferme l'entrée et l'IA de ce groupe seulement. Chiffres par groupe :
  inscrits, utilisateurs de l'IA, analyses, estimations, retours ; les
  commentaires portent le nom du groupe, jamais celui de l'étudiant.
- **Ce qu'il ne voit pas** : aucune adresse, aucun nom, aucune photo, aucun
  objet d'étudiant. Les étudiants en sont prévenus dans la mention
  d'information.
- **SQL** : `supabase/drafts/espace_etudiant_responsables.sql`, après
  `espace_etudiant.sql`.

## Décisions laissées ouvertes

- Durée d'ouverture : la date de fin se choisit par promotion.
- Lien Ulule en fin de parcours : case à cocher par promotion (non par
  défaut). Il n'apparaît qu'après l'envoi du questionnaire.

## Ce qui n'est pas fait

- Pas de mesure du temps réel de chaque appel IA côté tableau de bord :
  l'atelier affiche à l'étudiant le temps entre l'envoi et la fiche.
- Un compte étudiant est un compte gratuit : 30 objets au plus
  (`free_objects_max`), une photo par objet. Assez pour le TP (25 objets).
- Les statistiques générales du back-office (comptes, activation) comptent
  aussi les comptes étudiants tant qu'ils existent : filtrer sur
  `profiles.student_cohort_id IS NULL` si besoin.
- Les pages de l'espace sont en français seulement (décision du
  01/12/2026) ; en anglais, allemand ou espagnol, elles restent en français.
