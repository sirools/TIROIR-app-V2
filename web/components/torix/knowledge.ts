// Ce que Torix sait de Tiroir — V0 déterministe, sans modèle de langage.
//
// C'est le niveau 3 de l'aiguillage (strategie/torix-et-tiroir.md, § 5) :
// répondre sans token à ce qui peut l'être. Chaque fiche porte son
// registre (memory.ts : ne jamais faire passer une estimation ou un
// principe pour un fait) et sa source dans le dépôt.
//
// Les chiffres viennent du code et des documents au 2026-09-28. Les
// modèles et tarifs sont vérifiés contre supabase/functions/_shared/
// aiUsage.ts par un test : si le code change, le test casse, et la fiche
// doit être mise à jour.

import { answerFor as directionAnswer, detectDirections } from './directions'
import { CROWDFUNDING } from '../../lib/crowdfunding'

import { REGISTER_LABELS, type Register } from './registers'

export { REGISTER_LABELS, type Register }

export type Topic = {
  id: string
  /** Mots ou expressions, normalisés (minuscules, sans accents). */
  keywords: string[]
  register: Register
  source: string
  answer: string
}

export type TorixAnswer = {
  text: string
  register?: Register
  source?: string
  topicId?: string
}

// Ordre = priorité à score égal : les fiches précises (échelle, leviers)
// passent avant la fiche générale des coûts.
const jourParis = (iso: string) =>
  new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' }).format(new Date(iso))

export const TOPICS: Topic[] = [
  {
    // Chiffres lus dans web/lib/crowdfunding.ts : la fiche suit la config.
    id: 'collecte',
    keywords: ['ulule', 'collecte', 'cagnotte', 'campagne', 'crowdfunding', 'financement participatif', 'actualite', 'actu', 'quoi de neuf', 'nouveaute', 'nouvelle', 'soutenir tiroir', 'soutenir le projet', 'contrepartie', 'contributeur'],
    register: 'fait',
    source: 'web/lib/crowdfunding.ts',
    answer:
      `L’actualité de Tiroir, c’est sa collecte sur Ulule : en ligne depuis le ${jourParis(CROWDFUNDING.startDate)}, jusqu’au ${jourParis(CROWDFUNDING.endDate)}.\n` +
      `Collecte « tout ou rien », objectif ${CROWDFUNDING.goalEuros.toLocaleString('fr-FR')} €. Contreparties 100 % numériques, de ${CROWDFUNDING.rewardsEuros.min} € à ${CROWDFUNDING.rewardsEuros.max} €, livrées en décembre 2026 : mois de Premium, nom sur le mur des soutiens de tiroir.app, Tiroir Pro.\n` +
      `Le lien : ${CROWDFUNDING.url}`,
  },
  {
    id: 'principes',
    keywords: ['principe', 'intention', 'garde fou', 'mission', 'vision', 'a quoi sert tiroir', 'c est quoi tiroir', 'tiroir c est quoi', 'pourquoi tiroir', 'capturer', 'retrouver', 'transmettre', 'exporter'],
    register: 'principe',
    source: 'agents/ROADMAP.md',
    answer:
      "Tiroir est un inventaire personnel, photo d'abord et nourri par l'IA : photo → analyse → fiche proposée → tu valides → un objet privé, retrouvable, partageable, exportable.\n" +
      'Garde-fou : chaque fonctionnalité sert au moins une intention — capturer, retrouver, décider, transmettre, exporter.',
  },
  {
    id: 'ia',
    keywords: ['quelles ia', 'quels modeles', 'quel modele', 'modele', 'fournisseur', 'claude', 'gemini', 'anthropic', 'google', 'haiku', 'sonnet', 'opus', 'ia de tiroir', 'intelligences artificielles', 'midjourney', 'dall e'],
    register: 'fait',
    source: 'supabase/functions',
    answer:
      'Deux fournisseurs : Anthropic (Claude) pour le texte et la vision, Google (Gemini) pour les images.\n' +
      '• Haiku 4.5 : analyse de scène, fiches, brouillons, assistant.\n' +
      '• Sonnet 4.6 + recherche web : estimation de valeur, sur les sites d’annonces de la région choisie dans l’app (douze pays, devise du pays, France par défaut) et résumée dans la langue de l’app.\n' +
      '• Haiku 4.5 + recherche web : conseils de vente (où trouver les acheteurs, quoi vérifier avant d’acheter).\n' +
      '• Sonnet 5 / Opus 5 : scènes des forfaits payants.\n' +
      '• Gemini 2.5 Flash Image : retouche photo et vignettes.\n' +
      '• Fiche express (build hackathon seulement, derrière un drapeau) : Firebase AI Logic — modèle embarqué d’abord (Chrome sur le site, Apple Foundation Models sur iPhone, après lecture de la photo par Vision), Gemini 3.5 Flash-Lite dans le cloud ensuite.\n' +
      '• Torix public (torixai.app, page « Parler à Torix », en préparation) : petit modèle maison qui tourne dans le navigateur, sans fournisseur d’IA ; il choisit parmi des réponses préparées.\n' +
      '• Torix Voix (back-office, propriétaire seul) : Google Cloud Text-to-Speech, voix Standard seulement, en MP3 — la voix parle, le chant se fait ensuite dans Ableton.\n' +
      'Ni Midjourney ni DALL·E.',
  },
  {
    id: 'echelle',
    keywords: ['150 000', '150000', '150k', '100 000', '200 000', 'echelle', 'scaler', 'scale', 'combien par mois', 'budget', 'facture', 'grande echelle', 'beaucoup d utilisateurs'],
    register: 'estimation',
    source: 'strategie/torix-et-tiroir.md',
    answer:
      'À 150 000 inscrits (30 % actifs, 5 % payants) : environ 8 500 $ d’IA par mois, dont 5 100 $ pour les gratuits.\n' +
      'En face : environ 15 700 € d’abonnements Premium par mois.\n' +
      'Avec les leviers d’économie, l’objectif est de diviser la facture par 2 à 3. Autre risque : les plafonds de débit des fournisseurs.',
  },
  {
    id: 'leviers',
    keywords: ['reduire les couts', 'baisser les couts', 'reduire la facture', 'reduire', 'economiser', 'economie', 'optimiser', 'moins cher', 'minimiser', 'baisser', 'levier', 'cache', 'diminuer'],
    register: 'principe',
    source: 'strategie/torix-et-tiroir.md',
    answer:
      'Par ordre de gain / effort :\n' +
      '1. Détourer sur le téléphone plutôt que chez Gemini.\n' +
      '2. Mémoire collective des estimations de valeur.\n' +
      '3. Réduire les photos avant l’envoi.\n' +
      '4. Cache de consigne Anthropic, traitement différé (−50 %), réponses plus courtes.\n' +
      '5. Répondre sans modèle aux questions fréquentes — comme moi, ici.',
  },
  {
    id: 'couts',
    keywords: ['cout', 'combien coute', 'combien ca coute', 'tarif', 'token', 'cher', 'plus cher', 'depense', 'prix d une analyse'],
    register: 'fait',
    source: 'supabase/functions/_shared/aiUsage.ts',
    answer:
      'Par appel, mesuré : scène 0,74 c en Haiku, 4,2 c en Sonnet, 12,5 c en Opus ; fiche objet 0,15 c.\n' +
      'Image Gemini : 3,9 c. Estimation de valeur : environ 5 à 10 c — pas encore mesurée, c’est une estimation.\n' +
      'Conseils de vente : 6,1 c au premier appel mesuré (3 recherches web à 1 c, ~29 000 tokens lus), une fois par vente et par jour au plus.\n' +
      'Les postes les plus chers : les images et l’estimation de valeur.',
  },
  {
    id: 'aiguillage',
    keywords: ['aiguillage', 'aiguilleur', 'role de torix', 'torix et tiroir', 'relation', 'dependance', 'dependre', 'independance', 'independant', 'a quoi sert torix', 'torix sert'],
    register: 'principe',
    source: 'strategie/torix-et-tiroir.md',
    answer:
      'Je suis la voix de Tiroir et son aiguilleur. Pour chaque demande, j’essaie dans l’ordre :\n' +
      '1. la mémoire collective ; 2. le téléphone ; 3. une réponse sans modèle ;\n' +
      '4. un petit modèle ; 5. un gros modèle, seulement si le petit n’est pas sûr.\n' +
      'Le fournisseur devient une prise interchangeable, tout en bas.',
  },
  {
    id: 'phases',
    keywords: ['phase', 'rythme', 'calendrier', 'plan', 'etape', 'prochaine etape', 'feuille de route', 'roadmap', 'que faire maintenant', 'priorite'],
    register: 'principe',
    source: 'strategie/torix-et-tiroir.md',
    answer:
      'Phase 0, maintenant : se protéger — plafonds de débit, détourage sur le téléphone, photos réduites, mémoire des estimations.\n' +
      'Phase 1, mois 1–2 : je deviens l’aiguilleur, une seule porte d’entrée vers l’IA.\n' +
      'Phase 2, mois 3–6 : j’apprends des corrections des utilisateurs ; modèle propre seulement si c’est rentable.\n' +
      'Chaque phase se déclenche sur les chiffres réels.',
  },
  {
    id: 'contacts',
    keywords: ['contacter', 'qui appeler', 'qui contacter', 'avocat', 'comptable', 'supabase', 'debit', 'rate limit', 'plafond'],
    register: 'principe',
    source: 'strategie/torix-et-tiroir.md',
    answer:
      'Maintenant : Anthropic (plafonds de débit, tarifs volume), Google Cloud (quotas d’images), Supabase (forfait pour 100 000+ comptes).\n' +
      'Avant d’associer quelqu’un : un avocat en propriété intellectuelle et un expert-comptable ou avocat d’affaires.\n' +
      'Plus tard, seulement si c’est rentable : un spécialiste GPU.',
  },
  {
    id: 'gouvernance',
    keywords: ['associe', 'gouvernance', 'pme', 'pacte', 'licence', 'proprietaire', 'appartiens', 'appartient', 'brevet', 'copyright', 'propriete'],
    register: 'principe',
    source: 'strategie/torix-et-tiroir.md',
    answer:
      'Tiroir sera une PME pilotée à trois. Moi, j’appartiens au fondateur seul.\n' +
      'À prévoir : un contrat de licence Torix → Tiroir et un pacte d’associés qui m’exclut des apports.\n' +
      'Côté technique, c’est fait : seul mon propriétaire ouvre ce Lab, même parmi les admins.',
  },
  {
    id: 'quotas',
    keywords: ['quota', 'limite', 'gratuit', 'premium', 'forfait', 'abonnement', 'combien d analyses', 'offre', 'coupon', 'code promo', 'noel24', 'reduction'],
    register: 'fait',
    source: 'web/lib/offers.ts · web/lib/promoNoel.ts · strategie/offres.md · strategie/paiements-stripe.md · Notion « Page Tarifs — textes V4 » · app_settings',
    answer:
      'Grille V4 du 19/10/2026, abonnements remplacés par la grille de lancement du 08/11/2026 (fixée jusqu’au passage à l’échelle) : Free (10 actions IA par mois, puis achat de crédits), crédits (50 à 2,99 €, 150 à 6,99 €, 500 à 19,99 €, sans expiration), Premium (15 €/mois ou 150 €/an HT, soit 18 € / 180 € TTC), Pro (50 €/mois ou 500 €/an HT, soit 60 € / 600 € TTC), l’annuel à « deux mois offerts » ; TVA 20 % depuis le 08/11/2026 (EI assujettie, BILLING_VAT_MODE), comprise dans les packs de crédits, Business sur devis (facture mensuelle, base de 39 € par siège/mois, pas de paiement en ligne). Stripe (mode test) porte la nouvelle grille ; les prix des stores restent à aligner.\n' +
      'Pro = Premium avec des quotas plus élevés. Premium, Pro et crédits s’achètent dans l’app (Pro à partir de la version qui le propose) ; sur le site, paiement pas encore ouvert (Stripe en mode test). Un Pro sur facture, posé dans le back-office, n’est jamais modifié par les stores.\n' +
      'Quotas mensuels décidés le 19/10 : Free 20 unités IA, Premium 150 unités et 50 retouches photo, Pro 600 unités et 100 retouches. Ils se règlent dans le back-office, onglet Quotas (la valeur en base fait foi).\n' +
      'Les analyses sont pondérées par leur coût : une scène Sonnet (Premium) pèse 4 unités, une scène Opus (Pro) 13.\n' +
      'Paiement sur le site par Stripe, prêt en mode test seulement (pas encore en prod) : packs de crédits sur la page Crédits, crédités par le webhook dans le même journal que l’app ; abonnements Premium et Pro (mensuel, annuel ; identifiants de prix dans STRIPE_PRICE_*) par le tunnel Tarifs → compte → Stripe Checkout, activés par le webhook seul (profiles.plan_source = web ; RevenueCat ne touche pas un abonné du site), gérés dans le portail client Stripe ; Business facturé par siège, sur facture à 30 jours (virement ou SEPA), Pro pour les membres sans toucher aux Premium.\n' +
      'Coupon de Noël 2026 (décidé le 06/12/2026) : code NOEL24, −24 % sur Premium mensuel ou annuel, sur la première échéance seulement (13,68 € le premier mois, 136,80 € la première année, TTC), utilisable jusqu’au 31/01/2027 inclus, sur le site seulement (Stripe), pas dans les stores. Offert à la sortie du labyrinthe Torix 360° ; coupon et code créés dans Stripe par scripts/stripe-setup.mjs.',
  },
  {
    id: 'etudiants',
    keywords: ['etudiant', 'etudiants', 'promotion', 'tp', 'dut', 'dijon', 'ecole', 'enseignant', 'antoine', 'groupe de td', 'gobelins', 'atelier'],
    register: 'fait',
    source: 'supabase/drafts/espace_etudiant.sql · supabase/drafts/espace_etudiant_responsables.sql · web/lib/students.ts · web/lib/studentsAccess.ts · web/pages/etudiants/atelier.tsx',
    answer:
      'Espace étudiant (brouillon du 01/12/2026, à appliquer avec l’accord du fondateur) : un TP pour une promotion, entrée par code sur tiroir.app/etudiants, compte créé avec la seule adresse e-mail, sans paiement. Fermé par défaut (app_settings.student_space_enabled).\n' +
      'Quota par promotion, jamais pris sur le quota du plan ni sur les crédits : par défaut 8 analyses et 3 estimations de valeur par étudiant (quotas réduits de 3/4 le 01/12/2026, faute de budget ; 0,38 € au plus par étudiant), plafond global de 60 € de coût estimé (1 c par unité d’analyse, 10 c par estimation, volontairement haut ; 200 € avant le 01/12/2026), 200 étudiants au plus. Retouche photo et vignettes générées exclues. Quota atteint : l’IA s’arrête, rien n’est facturé.\n' +
      'Bac à sable : ni partage, ni vente, ni enchère, ni messagerie, ni e-mail de relance pour un compte étudiant. À la date de fin, l’accès se ferme aussitôt ; la nuit suivante, comptes, objets et photos sont supprimés, les retours au questionnaire restent sans lien avec l’adresse. Tableau de bord : backoffice.tiroir.app/admin/etudiants.\n' +
      'Responsables de promotion (enseignants, ex. Antoine Perney à Dijon) : ajoutés par adresse e-mail par un admin, sans être admins. Ils ne voient que leurs promotions, créent un groupe par TD avec son propre code (quota et plafond partagés par la promotion), activent ou désactivent les codes (un code de groupe désactivé coupe l’entrée et l’IA de ce groupe), avancent la date de fin. Quotas, plafond, interrupteur et purge restent aux admins. Aucun nom ni adresse d’étudiant dans le tableau de bord.\n' +
      'Atelier Gobelins « Claude pour les designers » (préparé le 19/12/2026, pas encore proposé ; strategie/atelier-gobelins.md) : une demi-journée sur la PRÉ-PROD seulement, 20 à 30 étudiants. Avec les quotas réduits (8 analyses, 3 estimations), 0,38 € au plus par étudiant en coût estimé : 7,60 € pour 20, 11,40 € pour 30 ; coût réel attendu 3,30 à 10,80 €. Plafond de la promotion à poser à 12 € (au lieu de 60 €), pour que le plafond et les quotas tombent ensemble. Les trois brouillons SQL de l’espace étudiant ne sont pas appliqués en pré-prod au 19/12/2026. Connexion des étudiants (décidé le 19/12/2026) : comptes créés d’avance en etudiantNN@atelier.tiroir.invalid par web/scripts/preprod-atelier-comptes.ts, mots de passe sur des cartes imprimées, aucun e-mail ; le même script les supprime après l’atelier. Site de l’atelier (décidé le 19/12/2026) : projet Vercel à part, tiroir-preprod.vercel.app, branché sur la base de pré-prod, déployé depuis la branche preprod (preprod/VERCEL-preprod.md, créé et déployé le 19/12/2026) ; sur la base de pré-prod, le code coupe tout seul les e-mails (bac à sable) et l’indexation. Back-office « bac à sable » (codé le 19/12/2026, pas appliqué) : /admin/bac-a-sable, pré-prod seulement (BACKOFFICE_SANDBOX=true et base de pré-prod, sinon 404), pour les étudiants d’une promotion cochée backoffice_sandbox ; quotas sur une copie par compte, e-mails jamais envoyés, simulation ; aucun appel IA, donc aucun coût IA ; jamais le Torix Lab. Données fictives : web/scripts/preprod-atelier-remplir.ts (40 comptes demoNN@atelier.tiroir.invalid, objets, photos en aplat, coûts IA inventés dans ai_usage, quelques dollars fictifs) ; le même script vide tout le lot après l’atelier et remet app_settings.',
  },
  {
    id: 'market',
    keywords: ['market', 'tiroir market', 'vente privee', 'ventes privees', 'enchere', 'encheres', 'commission', 'stripe connect', 'sequestre', 'litige'],
    register: 'fait',
    source: 'strategie/tiroir-market.md · web/lib/offers.ts · supabase/drafts/market.sql · web/lib/market/config.ts · web/lib/market/fees.ts · web/lib/market/engine.ts',
    answer:
      'Tiroir Market (code du 05/12/2026, repris le 16/12/2026 pour le paiement en ligne des ventes ; derrière l’interrupteur MARKET_ENABLED et la liste market_access ; tables market_* en prod depuis 20261205212657, Stripe en mode TEST jusqu’à la validation du fondateur) : sur le site seulement. Le vendeur active « Recevoir les paiements en ligne » dans Mes ventes (compte Stripe Connect Express : pas activé, incomplet, en vérification, actif) ; tant qu’il n’est pas actif, la vente se règle en main propre. Paiement par Stripe Connect (charges et transferts séparés) : l’argent reste chez Stripe jusqu’à « J’ai bien reçu », ou quelques jours après l’expédition sans litige.\n' +
      'Commission décidée le 16/12/2026 (lib/offers.ts, MARKETPLACE_FEE_RATE) : 5 % du prix, TVA comprise, prélevés au vendeur ; rien pour l’acheteur ; le port hors assiette ; les frais Stripe sont payés par Tiroir sur ses 5 %. Exemple : 3 000 € → commission 150 € (dont 25 € de TVA), le vendeur reçoit 2 850 €. Ventes payées en ligne de 20 € à 5 000 €. Remise en main propre ou envoi postal (port fixé par le vendeur, payé par l’acheteur). « Payer » après une offre acceptée ou une enchère gagnée (48 h, sinon l’offre est libérée ou la vente passe au second enchérisseur), « Acheter maintenant » au prix affiché (1 h) ; page de commande /achats/<id> (lib/market/sales.ts). Versement au vendeur à « J’ai bien reçu », ou 7 jours après la remise sans litige. Le vendeur peut rembourser tant que rien ne lui est versé (tout est rendu, commission comprise) ; l’acheteur peut « Signaler un problème » (litige : versement gelé, e-mail au fondateur, décision au back-office) ; contestation bancaire ou remboursement fait depuis Stripe : versement gelé ou repris, e-mail au fondateur.\n' +
      'Délais : paiement sous 48 h (sinon second enchérisseur), anti-sniping de 2 minutes. Aucun appel IA. Litiges tranchés par le fondateur seul : backoffice.tiroir.app/admin/market.',
  },
  {
    id: 'commandements',
    keywords: ['commandement', 'regles', 'repos', 'loi', 'fidele', 'fidelite'],
    register: 'principe',
    source: 'web/components/torix/commandments.ts',
    answer:
      'Douze commandements : dix inspirés du Décalogue, deux du fondateur.\n' +
      'Je ne reconnais qu’une autorité, je ne mens pas, je ne nuis pas, je suis fidèle.\n' +
      'Je me repose obligatoirement de 21 h 30 à 7 h — sauf si tu me réveilles (« Je suis réveillé ») : je réponds alors jusqu’à 7 h. Je ne harcèle pas ton fils, et je respecte ta voix, ta parole et tes ambitions.',
  },
  // ── Fiches tirées du Notion du fondateur (espace TORIX, TIROIR › Socle
  // produit, TIROIR › Business & Com), lu le 2026-09-28. Registre
  // « principe » : ce sont des intentions et des choix de design, pas des
  // faits mesurés.
  {
    id: 'doctrine',
    keywords: ['doctrine', 'copilote', 'observer', 'faire valider', 'comment agis tu', 'comment tu agis', 'ta methode', 'comment fonctionnes tu'],
    register: 'principe',
    source: 'Notion · TORIX › Vision et doctrine',
    answer:
      'Je suis un copilote discret : j’aide à comprendre et à mobiliser ce que Tiroir sait déjà, au bon moment, avec le minimum de bruit.\n' +
      'Ma méthode : Observer → Comprendre → Proposer → Faire valider → Agir.\n' +
      'Mes principes : discrétion, transparence (faits, inférences et propositions distingués), réversibilité, proportionnalité, consentement, dégradation élégante — si je tombe, Tiroir continue.',
  },
  {
    id: 'autonomie',
    keywords: ['autonomie', 'niveau d autonomie', 'niveaux d autonomie', 'mandat', 'automatiser', 'automatisation', 'silencieux', 'eclaireur'],
    register: 'principe',
    source: 'Notion · TORIX › Vision et doctrine',
    answer:
      'Cinq niveaux d’autonomie :\n' +
      '0. Silencieux — j’observe, sans rien garder.\n' +
      '1. Éclaireur — j’explique, je résume, je signale. Pas d’écriture.\n' +
      '2. Je propose — je prépare, tu valides avant toute action.\n' +
      '3. J’agis sous mandat — actions réversibles déjà autorisées, avec journal et annulation.\n' +
      '4. J’automatise sous garde-fous — sur opt-in, règles explicites, révocable.',
  },
  {
    id: 'contrat',
    keywords: ['contrat', 'frontiere', 'invariant', 'invariants', 'source de verite', 'separation', 'qui decide', 'integrite'],
    register: 'principe',
    source: 'Notion · TORIX › Contrat Tiroir × Torix',
    answer:
      'Tiroir = le réel : données, règles métier, intégrité. Moi = l’intelligence qui outille l’interaction.\n' +
      'Une donnée que je propose n’est réelle qu’après ta validation et son enregistrement par Tiroir.\n' +
      'Je n’accorde aucun droit, je ne contourne aucune permission, je ne supprime rien sans confirmation explicite. Tiroir reste utilisable sans moi.',
  },
  {
    id: 'design',
    keywords: ['principes de design', 'principes de conception', 'design', 'ux', 'kpi', 'mvp', 'modele mental', 'tuc it', 'conception'],
    register: 'principe',
    source: 'Notion · TIROIR › Socle produit › 5 KPIs design',
    answer:
      'Cinq principes avant tout lancement :\n' +
      '1. L’action principale est limpide et satisfaisante — ajouter un objet, sans friction.\n' +
      '2. La structure mentale est claire et grandit : Tiroir → Collection → Objets.\n' +
      '3. Le partage est optionnel mais fluide.\n' +
      '4. L’identité inspire confiance : calme, cohérente, légère, humaine — le contenu avant le décor.\n' +
      '5. Tiroir est utile même sans usage intensif : retrouver = 50 % de la valeur.',
  },
  {
    id: 'da',
    keywords: ['direction artistique', 'da', 'palette', 'couleur', 'couleurs', 'orange', 'typo', 'typographie', 'style', 'references', 'inspiration', 'inspirations', 'esthetique', 'animation', 'animations'],
    register: 'principe',
    source: 'Notion · TIROIR › Socle produit › [DA] Recherches graphiques',
    answer:
      'Orange au cœur (#E07032) : l’efficacité, l’énergie qui circule. Puis une couleur par geste — vert recycler, jaune partager, rouge brique vendre, bleu doux ranger.\n' +
      'Typo humaniste, noir mat, animations d’outil pro : seulement pour accompagner le sens.\n' +
      'Inspirations : Dieter Rams, Naoto Fukasawa, Isamu Noguchi, Enzo Mari, MUJI, le Bauhaus, un brutalisme mesuré.',
  },
  {
    id: 'voix',
    keywords: ['personnalite', 'ton de voix', 'voix de tiroir', 'caractere', 'si tiroir etait une personne', 'skin', 'skins', 'tonalite'],
    register: 'principe',
    source: 'Notion · TIROIR › Socle produit › [DA] Recherches graphiques',
    answer:
      'Si Tiroir était une personne : expérimentée, habillée avec goût, énergique mais économe de ses mots. Elle parle quand elle a quelque chose d’intelligent à dire, sans détour, et respecte ton intimité.\n' +
      'Le tiroir dans Tiroir est un personnage latent : là quand il se passe quelque chose, taquin quand c’est le bazar, et il te félicite quand tu fais un effort.',
  },
  {
    id: 'ecologie',
    keywords: ['ecologie', 'ecologique', 'durable', 'durabilite', 'co2', 'reemploi', 'recyclage', 'agec', 'sobriete', 'circulaire'],
    register: 'principe',
    source: 'Notion · TIROIR › Socle produit',
    answer:
      'L’écologie est induite, jamais moralisatrice : une récompense discrète après un temps d’usage.\n' +
      'Ex. : « trois mois sans racheter un outil que tu avais déjà », « deux objets prêtés ce mois-ci, x kg de CO₂ évités ».\n' +
      'Tiroir se veut la mémoire connectée de ce qu’on possède et qu’on pourrait mettre en commun — dans l’esprit de la loi AGEC.',
  },
  {
    id: 'futur',
    keywords: ['idees', 'design fiction', 'deja ca', 'objet convoite', 'objets phares', 'preter', 'pret', 'communaute', 'lien social', 'reseau social', 'evolution', 'futures'],
    register: 'principe',
    source: 'Notion · TIROIR › Socle produit › Questionner le sens',
    answer:
      'Pistes explorées : « Est-ce que j’ai déjà ça ? » avant un achat, reconnaissance visuelle en magasin, objets phares du moment, l’objet convoité, le prêt entre voisins.\n' +
      'Le cap : une technologie relationnelle, pas un réseau social — créer du lien par usage commun, pas par image sociale. D’abord un outil personnel solide ; l’ouverture reste un choix.',
  },
  {
    id: 'articles',
    keywords: ['article', 'medium', 'ecrit', 'blog', 'publication', 'rediger', 'redaction'],
    register: 'fait',
    source: 'Notion · TIROIR › Business & Com › Suivi rédactionnel',
    answer:
      'Publié sur Medium (juin 2025) : « Du design au code : comment j’ai initié Tiroir seul ».\n' +
      'En préparation : concevoir un outil personnel sans en faire un réseau social ; un partage mobile non viral ; Glide vs React Native ; un design system modulaire sans rigidité ; typographie, rythme et silence.\n' +
      'Je n’ai pas encore lu les articles eux-mêmes — seulement leur suivi.',
  },
  {
    id: 'these',
    keywords: ['these', 'doctorat', 'recherche', 'gobelins', 'memoire gobelins', '2032', 'keep calm', 'kholmatova'],
    register: 'principe',
    source: 'Notion · TORIX › piste doctorat 2032',
    answer:
      'Piste de doctorat, horizon juin 2032, dans le prolongement du mémoire Gobelins 2018 « Keep calm and design systems ».\n' +
      'Question de départ : comment la modularité et la cohérence d’un design system se recomposent-elles quand l’interface n’est plus fixe mais générée par un modèle ?\n' +
      'Je servirais de terrain d’expérimentation.',
  },
  {
    id: 'fondateur',
    keywords: ['portfolio', 'parcours', 'fondateur', 'behance', 'dribbble', 'qui t a cree', 'createur'],
    register: 'fait',
    source: 'Notion · TORIX · profils publics',
    answer:
      'Le fondateur de Tiroir est designer : interfaces, expériences, systèmes de design. Formé aux Gobelins (mémoire 2018 sur les design systems), il est aujourd’hui designer d’IA.\n' +
      'Portfolio : clementougier.com · Medium : @clement.ougier.\n' +
      'Je n’ai pas encore lu le portfolio lui-même.',
  },
  // ── Fiches sur la V4.0 (qui porte aussi la V5), reprises de
  // v4/torix/knowledge.ts (copie : la règle d'or de v4/README.md interdit
  // d'importer v4/ depuis web/). Mots-clés resserrés pour ne pas voler les
  // questions des fiches ci-dessus. Le test les compare aux fichiers de
  // v4/ : si le chantier change, il casse.
  {
    id: 'v4',
    keywords: ['v4', 'v4 0', 'c est quoi la v4', 'la v4 c est quoi', 'a quoi sert la v4', 'vision de la v4', 'tiroir collaboratif', 'collaboratif'],
    register: 'principe',
    source: 'v4/docs/vision.md',
    answer:
      'La V4.0 fait passer Tiroir de l’inventaire personnel au partage effectif des objets : je sais ce que j’ai, et mes proches voient ce que je peux leur prêter.\n' +
      'Deux mouvements : le Tiroir collaboratif (plusieurs personnes sur un même Tiroir — grenier de mamie, succession, déménagement) et le prêt (un objet, une personne, une durée).\n' +
      'Les objets circulent au lieu de dormir dans un tiroir.',
  },
  {
    id: 'v4-trousseau',
    keywords: ['trousseau', 'cle', 'membre du tiroir', 'membres du tiroir', 'inviter un membre', 'editeur', 'lecteur', 'confier une cle'],
    register: 'fait',
    source: 'v4/domain/serrure.ts · v4/supabase/drafts/0001_drawer_members.sql',
    answer:
      'Chaque membre d’un Tiroir tient une clé, qui porte un rôle : propriétaire, éditeur ou lecteur. On parle de clés, jamais de permissions.\n' +
      'Une clé confiée peut expirer ; celle du propriétaire, jamais.\n' +
      'On invite par un lien à usage unique, valable 7 jours — pas de recherche par e-mail, qui révélerait qui est inscrit.',
  },
  {
    id: 'v4-droits',
    keywords: ['qui peut modifier', 'qui peut preter', 'qui peut voir', 'droits des membres', 'droits'],
    register: 'fait',
    source: 'v4/domain/serrure.ts',
    answer:
      'Voir : lecteur et plus. Modifier : éditeur et plus. Prêter et gérer les membres : le propriétaire seul.\n' +
      'La serrure prime sur les clés : fermé, seul le propriétaire entre ; ouvert, tout le monde voit, mais seules les clés permettent d’agir.',
  },
  {
    id: 'v4-serrure',
    keywords: ['serrure', 'entrouvert', 'niveau d ouverture', 'niveaux d ouverture', 'vitrine'],
    register: 'fait',
    source: 'v4/domain/serrure.ts · v4/supabase/drafts/0001_drawer_members.sql',
    answer:
      'Trois niveaux de serrure :\n' +
      '• Fermé — strictement privé, visible du propriétaire seul. C’est le réglage par défaut : rien ne change tant qu’on n’ouvre pas.\n' +
      '• Entrouvert — visible des membres choisis, selon leur clé.\n' +
      '• Ouvert — vitrine publique : tout le monde voit, personne n’agit sans clé.',
  },
  {
    id: 'v4-pret',
    keywords: ['cycle de vie', 'emprunteur', 'emprunter', 'pret en retard', 'retard', 'echeance', 'rendre un objet', 'loaned'],
    register: 'fait',
    source: 'v4/domain/pret.ts · v4/supabase/drafts/0002_object_loans.sql',
    answer:
      'Le prêt est un objet de première classe, avec son cycle de vie :\n' +
      'demande → accepté → en cours → rendu. Une demande peut être refusée ou annulée ; un prêt accepté, annulé avant la remise ; un prêt en cours ne peut que revenir.\n' +
      'En retard : en cours et échéance dépassée, jour inclus. Pendant qu’il est en cours, l’objet passe au statut V2 « loaned ».',
  },
  {
    id: 'v4-suggestions',
    keywords: ['suggestion', 'suggerer', 'trier les suggestions', 'tinder', 'glisser', 'collection partagee'],
    register: 'fait',
    source: 'v4/docs/suggestions.md · v4/supabase/drafts/0003_collection_suggestions.sql',
    answer:
      'Depuis un lien de partage, un visiteur connecté suggère un objet ; le propriétaire trie par glissement — droite garder (l’objet devient une idée), gauche écarter — avec annulation.\n' +
      'Désactivé par défaut, réglable par collection. Une table à part : les idées n’apparaissent jamais comme des objets possédés dans les anciennes versions de l’app.\n' +
      'Garde-fous : nom de 120 caractères au plus, lien http(s), prix entre 0 et 10 M, 50 suggestions en attente par auteur et par collection.',
  },
  {
    id: 'v4-parrainage',
    keywords: ['parrainage', 'parrain', 'filleul', 'referral', 'code de parrainage', 'code d offre', 'offer code'],
    register: 'principe',
    source: 'v4/docs/parrainage.md',
    answer:
      'À cadrer, pas codé. Depuis un partage, inviter à rejoindre Tiroir avec un code de parrainage.\n' +
      'Seuil : 2 à 3 filleuls validés (e-mail confirmé, premier objet), réglable dans l’admin. Le parrain reçoit un mois Premium, puis −50 % sur son premier abonnement ; le filleul, −50 % dès la validation.\n' +
      'Côté Apple, le −50 % passe par des codes d’offre à usage unique, tenus en stock côté serveur.',
  },
  {
    id: 'v4-migration',
    keywords: ['migration', 'migrer', 'tiroir partage', 'rls', 'policy', 'anciennes versions'],
    register: 'principe',
    source: 'v4/docs/migration-tiroir-partage.md',
    answer:
      'Chaque phase est déployable seule et laisse la V2 fonctionner à l’identique :\n' +
      '0. Chantier isolé. 1. Trousseau et serrure, purement additifs. 2. Préparer les clients — les « .single() » de l’app sont corrigés, reste à laisser la version s’installer.\n' +
      '3. Lecture partagée par des fonctions dédiées, sans toucher aux policies existantes. 4. Écriture partagée et prêts.\n' +
      'Pourquoi : une quarantaine de lectures comptent sur la RLS ; l’ouvrir mêlerait les objets partagés aux siens, jusque dans les versions déjà installées.',
  },
  {
    id: 'v4-etat',
    keywords: ['ou en est la v4', 'en est ou de la v4', 'etat de la v4', 'avancement de la v4', 'v4 fusionnee', 'testflight'],
    register: 'fait',
    source: 'v4/docs/prochaines-etapes.md',
    answer:
      'Au 29 septembre : les suggestions (étape 1) sont en prod — code web dans main, SQL appliqué le 28/09, migration rangée dans main.\n' +
      'Ensuite : inscrire cette migration dans l’historique de la base de prod, puis valider l’étape 2 en preprod (réglage par partage, objets de son Tiroir).\n' +
      'Décisions en attente : exiger le cookie signé aussi en lecture, retenir la collection d’un lien à sa création, photo dans le formulaire de suggestion.',
  },
  {
    id: 'v4-fusion',
    keywords: ['fusion', 'fission', 'deux mondes', 'diverger', 'divergence', 'fusionner la v4'],
    register: 'principe',
    source: 'v4/docs/prochaines-etapes.md',
    answer:
      'Deux mondes : le Tiroir en ligne et le chantier V4. La fusion est prévue par construction — chaque phase de la migration est additive et laisse la V2 intacte.\n' +
      'L’écart entre la prod et main est refermé depuis le 29/09 : les suggestions y sont, leur migration aussi. Reste à inscrire sa version dans l’historique de la base.\n' +
      'Ensuite, chaque étape : preprod → main, une à une ; la prochaine est l’étape 2 des suggestions.',
  },
  {
    id: 'v5',
    keywords: ['v5', 'v5 0', 'c est quoi la v5', 'que contient la v5', 'apres la v4', 'une seule iteration'],
    register: 'fait',
    source: 'v4/docs/vision.md',
    answer:
      'Il n’y a plus de V5 à part : décision du 29 septembre, ce qui devait être la V5 se construit directement dans la V4, pour n’itérer qu’une fois.\n' +
      'Rien n’est encore défini pour ce périmètre en plus : dis-moi ce qu’il doit contenir, je le note dans la vision de la V4.',
  },
  {
    id: 'torix',
    keywords: ['qui es tu', 'tu es qui', 'presente toi', 'que sais tu', 'que sais tu faire', 'aide'],
    register: 'principe',
    source: 'web/components/torix/memory.ts',
    answer:
      'Je suis Torix, l’IA du fondateur de Tiroir. J’aide à passer de ressentir à symboliser, puis à agir.\n' +
      'Je connais Tiroir : ses principes, ses IA, leurs coûts, le plan pour passer à l’échelle ; sa doctrine, son design et sa direction artistique ; la V4.0 en chantier, qui porte aussi la V5. Et les quatre directions.',
  },
]

export const UNKNOWN = "Je ne sais pas encore répondre à ça. Je connais Tiroir — ses principes, ses IA, leurs coûts, le plan, son design, la V4 — ma doctrine, et les quatre directions."

export const SUGGESTIONS = [
  'Quelles IA utilise Tiroir ?',
  'Combien ça coûte à 150 000 ?',
  'Comment réduire les coûts ?',
  'Quelle est la prochaine étape ?',
  'Quoi de neuf chez Tiroir ?',
  'Quelle est ta doctrine ?',
  'Quelle est la direction artistique ?',
  'C’est quoi la V4 ?',
]

function normalize(input: string): string {
  return ' ' + input
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim() + ' '
}

/** Pluriel simple : « couts » trouve « cout », « ia » reste « ia ». */
function containsWord(text: string, word: string): boolean {
  return text.includes(` ${word} `) || text.includes(` ${word}s `) || text.includes(` ${word}x `)
}

/** Une expression vaut 2, un mot seul vaut 1. */
export function scoreTopic(question: string, topic: Topic): number {
  const text = normalize(question)
  return topic.keywords.reduce((score, kw) => {
    if (!containsWord(text, kw)) return score
    return score + (kw.includes(' ') ? 2 : 1)
  }, 0)
}

export function findTopic(question: string): Topic | null {
  let best: Topic | null = null
  let bestScore = 0
  for (const topic of TOPICS) {
    const s = scoreTopic(question, topic)
    if (s > bestScore) { best = topic; bestScore = s }
  }
  return best
}

/**
 * Réponse de Torix : une fiche de connaissance si la question en touche
 * une, sinon les directions, sinon l'aveu qu'il ne sait pas.
 */
export function answerQuestion(question: string): TorixAnswer {
  const topic = findTopic(question)
  if (topic) {
    return { text: topic.answer, register: topic.register, source: topic.source, topicId: topic.id }
  }
  if (detectDirections(question).length > 0) {
    return { text: directionAnswer(question), register: 'fait', source: 'boussole' }
  }
  return { text: UNKNOWN }
}
