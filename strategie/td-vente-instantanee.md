# TD — La vente privée instantanée

> 19/12/2026. Sujet de TD pour les Gobelins (atelier « Claude pour les
> designers », `strategie/atelier-gobelins.md`). Écrit à partir de l'état des
> lieux du code fait le même jour. **Rien de ce TD ne touche la prod.** Pas
> encore proposé à l'école.

## Le sujet, en une phrase

Tiroir sait déjà vendre un objet en privé : offre, enchère ou prix affiché,
paiement retenu jusqu'à la remise. **Comment rendre cette vente aussi
immédiate qu'une story Instagram**, sans perdre la confiance qu'exige un
paiement entre particuliers ?

Les étudiants conçoivent la boutique, le moment de la vente et ce qui se
passe autour : qui est prévenu, quand, comment la vente circule.

## Ce qui existe déjà (à montrer en ouverture)

| Brique | Où | État |
| --- | --- | --- |
| Fiche de vente d'un objet, ouverte par un lien privé | `/s/<jeton>/<objet>/vente` | en prod |
| Offre (avec ou sans compte), contre-proposition, objet réservé | fiche de vente, messagerie `/messages` | en prod |
| Enchère avec lien privé, second enchérisseur si le gagnant ne paie pas | `/ventes`, `/ventes/<jeton>` | en prod, derrière le drapeau `AUCTIONS` |
| Prix affiché, « Acheter maintenant » | fiche de vente | codé |
| Paiement en ligne, 5 % de commission, main propre ou envoi postal, argent retenu jusqu'à la remise, remboursements, litiges | `web/lib/market/`, `/conditions-ventes` | codé, **fermé en prod** (Stripe en mode test) |
| Ventes sur invitation par pseudo | `/market` | codé, derrière `MARKET_ENABLED` |
| Aperçu du lien partagé (image Open Graph) | `/api/og/vente` | en prod |
| Conseils de Torix sur une vente (où trouver les acheteurs) | fiche de vente | en prod |

Références : `strategie/tiroir-market.md` (§ 12 et 13),
`v4/docs/audit-ventes-2026-12.md`.

## Ce qui manque : les cinq chantiers du TD

Chaque binôme en prend un. Pour chacun : le constat dans le code, puis les
questions de design.

### 1. Le direct

*Constat.* Aucune page ne vit en direct. Les enchères se rechargent toutes
les 20 secondes, le compteur de messages toutes les 60.

*Questions.* Que voit-on à la seconde où quelqu'un enchérit, fait une offre
ou réserve l'objet ? Comment montrer « 3 personnes regardent » sans mentir
ni mettre la pression ? Que voit celui qui vient de perdre l'objet ?

### 2. Les alertes

*Constat.* Seuls des e-mails partent, en file d'attente toutes les
5 minutes. Pas de notification du navigateur, pas de centre de
notifications ; l'app mobile est figée.

*Questions.* Quels événements méritent d'interrompre quelqu'un (surenchère,
offre reçue, objet réservé, fin dans 10 minutes) ? Par quel canal, avec quel
texte ? Où l'utilisateur règle-t-il ce qu'il reçoit ?

### 3. Le drop : la vente à heure fixe

*Constat.* La base sait stocker une heure d'ouverture (`starts_at` sur les
ventes du Market), aucun écran ne s'en sert.

*Questions.* À quoi ressemble une vente annoncée avant d'ouvrir : compte à
rebours, bouton « Préviens-moi », liste d'invités ? Que se passe-t-il à
l'ouverture si dix personnes veulent le même objet au même instant ? (Le
code garantit déjà qu'un seul l'emporte : c'est l'écran qu'il faut
inventer.)

### 4. La vitrine du vendeur

*Constat.* Chaque objet a sa fiche, mais aucune page ne réunit les ventes
d'un vendeur.

*Questions.* Que montre une boutique d'un particulier : objets en vente,
vendus, à venir, son histoire, sa réputation ? Comment la rendre privée
(lien, invitation, abonnés) et la mettre en « lien en bio » ? Qu'est-ce qui
donne confiance à quelqu'un qui ne connaît pas le vendeur ?

### 5. La vente qui circule sur Instagram

*Constat.* Le lien partagé affiche un aperçu pensé pour Facebook. Pas
d'image verticale pour une story, pas de partage direct, et après une
enchère l'acheteur a 48 heures pour payer.

*Questions.* À quoi ressemble la story d'un objet en vente (format 9:16,
prix, fin, appel à l'action) ? Que voit-on en touchant le lien depuis
Instagram, sans compte Tiroir ? Peut-on payer en moins d'une minute, en
réservant l'objet quelques minutes le temps du paiement, sans perdre les
garanties (argent retenu, remboursement) ?

## Les contraintes à donner aux étudiants

- **La confiance avant la vitesse.** L'argent reste retenu jusqu'à la remise
  de l'objet ; aucun écran ne doit le faire oublier.
- **Le design system fait foi** : `design/tokens.json` (couleurs, polices),
  motifs de vente déjà communs (`ec2ec27`).
- **Le ton** : tutoiement pour le grand public ; vouvoiement pour Premium,
  Pro et Business.
- **Pas de faux signaux** : pas de faux « dernière chance », pas de compteur
  inventé. La pression doit venir de faits réels (une vraie heure de fin, une
  vraie enchère).
- **Le droit** : ventes entre particuliers, commission de 5 % au vendeur,
  pas de mot « séquestre » (dire « paiement conservé jusqu'à réception »).

## Déroulé (2 h)

| Temps | Durée | Contenu |
| --- | --- | --- |
| 0:00 | 15 min | Démonstration projetée (depuis le compte du fondateur) : mettre un objet en vente, partager le lien, faire une offre depuis un second appareil, l'accepter, voir l'objet réservé. Puis une enchère. |
| 0:15 | 10 min | Le sujet, les cinq chantiers, tirage par binôme. |
| 0:25 | 60 min | Travail en binôme avec Claude : comprendre l'existant (Claude lit le code et l'explique), puis concevoir. Livrable ci-dessous. |
| 1:25 | 30 min | Restitution : 5 minutes par chantier. |
| 1:55 | 5 min | Ce que le fondateur garde pour la suite. |

Variante courte : le même sujet remplace l'atelier 3 (35 min) de la
demi-journée, deux chantiers seulement (le drop, la story).

## Livrable par binôme

1. **Le parcours** en 5 à 8 écrans (maquettes, papier ou Figma), du point de
   vue de l'acheteur **et** du vendeur.
2. **Les textes** : titres, boutons, alertes, en français, au tutoiement.
3. **Une liste de cas limites** : deux acheteurs en même temps, paiement
   refusé, vendeur absent, objet déjà vendu ailleurs.
4. **Une demande à Claude Code**, écrite comme on l'écrirait pour lancer la
   construction (une demande, une branche, une demande de fusion), sans la
   lancer.

## Ce que les étudiants peuvent toucher, et ce qu'ils ne peuvent pas

- Les comptes étudiants **ne peuvent ni vendre, ni enchérir, ni écrire** :
  c'est la règle de l'espace étudiant (`strategie/espace-etudiant.md`). Le
  TD est un TD de conception : ils voient le parcours par la démonstration
  et par le code, pas en le jouant eux-mêmes.
- Sur la pré-prod (`https://tiroir-preprod.vercel.app`), le paiement affiche
  « Bientôt disponible » (aucune clé Stripe), `/market` répond 404 (Market
  éteint) et `/ventes` demande une connexion. Les comptes de démonstration
  (`demoNN@atelier.tiroir.invalid`) n'ont pas de mot de passe.
- Pour la démonstration : deux comptes du fondateur en pré-prod (vendeur et
  acheteur), à préparer la veille. Pour montrer les enchères, `AUCTIONS`
  doit être allumé sur le projet Vercel de pré-prod (pas fait au 19/12).

## Ce que Tiroir en retire

Les maquettes et les demandes de construction sont des pistes, pas des
engagements. Avant d'en construire une, il faut de toute façon ouvrir le
paiement en prod : médiateur, avis juridique, déclaration fiscale des ventes
(DAC7), Stripe en réel (`strategie/tiroir-market.md`, § 13).
