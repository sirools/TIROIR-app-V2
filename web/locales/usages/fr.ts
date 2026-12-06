// Généré par design/generate.mjs depuis design/i18n/site/fr.json — ne pas modifier à la main.
//
// Pages d’entrée par cible, tiroir.app/pour/<cible> (web/pages/pour/[cible].tsx) : une par flyer de la série de décembre 2026, pour les campagnes Instagram. Français : textes des flyers mot pour mot (marketing/flyers/personas.json). Flyers 1 et 2 validés, 3 à 11 à valider. Autres langues : traductions à relire. Jamais « IA », « intelligence artificielle » ni « Torix » ; ne promettre que ce que l’app fait (marketing/flyers/VERIFICATIONS.md). Grand public : tutoiement.
const usagesFr = {
  // Communs à toutes les cibles. « photo » remplace, sur ces pages, les textes du bloc « Une photo, c’est tout » de la page d’accueil qui nomment Torix ou l’IA.
  commun: {
    cta: 'Créer mon compte gratuit',
    free: 'Gratuit, sans carte bancaire.',
    pictosTitle: 'Ce que Tiroir fait pour toi',
    photo: {
      sub: 'Tiroir reconnaît ton objet et remplit sa fiche. Toi, tu choisis juste le tiroir.',
      steps: [
        {
          title: 'Tu prends la photo',
          text: 'Un objet, une photo. Aucun formulaire à remplir.',
        },
        {
          title: 'Tiroir remplit la fiche',
          text: 'Nom, catégorie, état : tout s’écrit tout seul. Tu corriges si tu veux.',
        },
        {
          title: 'C’est rangé',
          text: 'Tu choisis le tiroir pendant l’analyse. Ensuite, tu retrouves tout en un instant.',
        },
      ],
      reassure: 'Gratuit, sans carte bancaire. {n} analyses par mois incluses.',
    },
  },
  // Page tiroir.app/pour : la liste des cibles (lien de la bio Instagram).
  liste: {
    meta: {
      title: 'Tiroir, pour ton métier',
      description: 'Brocanteur, mécano, costumière, crèche… Choisis ton métier et découvre ce que Tiroir fait pour toi. Gratuit, sans carte bancaire.',
    },
    titre: 'Tiroir, pour ton métier',
    sub: 'Choisis le tien.',
  },
  // Une entrée par cible, dans l’ordre des flyers. La clé est l’adresse (/pour/<clé>) et le nom de l’image (web/public/usages/<clé>.jpg). meta.description = texte + « Gratuit, sans carte bancaire. ».
  cibles: {
    brocanteur: {
      nom: 'Brocanteur',
      pour: 'Pour les brocanteurs',
      meta: {
        title: 'Tiroir pour les brocanteurs — Perdu dans ton stock ?',
        description: 'Prends tes objets en photo. Je les range, je les retrouve pour toi, et je te dis ce qu’ils valent. Gratuit, sans carte bancaire.',
      },
      titre: 'Perdu dans ton stock ?',
      texte: 'Prends tes objets en photo. Je les range, je les retrouve pour toi, et je te dis ce qu’ils valent.',
      alt: 'Un brocanteur photographie une pendule en laiton avec son téléphone, derrière son étal de marché aux puces.',
      pictos: [
        {
          verbe: 'Inventorier',
          ligne: 'une photo, et c’est rangé',
        },
        {
          verbe: 'Retrouver',
          ligne: 'tu sais où est chaque objet',
        },
        {
          verbe: 'Vendre',
          ligne: 'tu connais son prix avant de l’afficher',
        },
      ],
    },
    reparateur: {
      nom: 'Réparateur',
      pour: 'Pour les réparateurs',
      meta: {
        title: 'Tiroir pour les réparateurs — Perdu dans ton stock ?',
        description: 'Prends en photo ce que tu dois réparer. Je le range, je le retrouve pour toi, et je te dis ce que ça vaut. Gratuit, sans carte bancaire.',
      },
      titre: 'Perdu dans ton stock ?',
      texte: 'Prends en photo ce que tu dois réparer. Je le range, je le retrouve pour toi, et je te dis ce que ça vaut.',
      alt: 'Un réparateur photographie un amplificateur ouvert sur son établi, dans son atelier.',
      pictos: [
        {
          verbe: 'Inventorier',
          ligne: 'une photo, et c’est rangé',
        },
        {
          verbe: 'Réparer',
          ligne: 'tu retrouves la pièce, tu t’y mets',
        },
        {
          verbe: 'Vendre',
          ligne: 'tu connais son prix avant de l’afficher',
        },
      ],
    },
    costumiere: {
      nom: 'Costumière',
      pour: 'Pour les costumières',
      meta: {
        title: 'Tiroir pour les costumières — Qui a encore ce costume ?',
        description: 'Prends tes costumes en photo. Je les range, je les retrouve pour toi, et je garde la trace de qui les a empruntés. Gratuit, sans carte bancaire.',
      },
      titre: 'Qui a encore ce costume ?',
      texte: 'Prends tes costumes en photo. Je les range, je les retrouve pour toi, et je garde la trace de qui les a empruntés.',
      alt: 'Une costumière photographie une redingote en velours, entre deux portants de costumes.',
      pictos: [
        {
          verbe: 'Inventorier',
          ligne: 'une photo, et c’est rangé',
        },
        {
          verbe: 'Retrouver',
          ligne: 'tu sais sur quel portant il est',
        },
        {
          verbe: 'Habiller',
          ligne: 'tu sais qui l’a, et quand il revient',
        },
      ],
    },
    videaste: {
      nom: 'Vidéaste',
      pour: 'Pour les vidéastes',
      meta: {
        title: 'Tiroir pour les vidéastes — Il manque quoi dans le sac ?',
        description: 'Prends ton matériel en photo. Je le range, je le retrouve pour toi, et je garde la trace de ce que tu prêtes. Gratuit, sans carte bancaire.',
      },
      titre: 'Il manque quoi dans le sac ?',
      texte: 'Prends ton matériel en photo. Je le range, je le retrouve pour toi, et je garde la trace de ce que tu prêtes.',
      alt: 'Une vidéaste photographie ses objectifs dans une valise ouverte, son matériel aligné devant elle.',
      pictos: [
        {
          verbe: 'Inventorier',
          ligne: 'une photo, et c’est rangé',
        },
        {
          verbe: 'Retrouver',
          ligne: 'tu sais dans quelle valise est chaque câble',
        },
        {
          verbe: 'Tourner',
          ligne: 'tu sais ce qui est prêté, et à qui',
        },
      ],
    },
    mecano: {
      nom: 'Mécano',
      pour: 'Pour les mécanos',
      meta: {
        title: 'Tiroir pour les mécanos — Elle est où, cette pièce ?',
        description: 'Prends tes pièces en photo. Je les range, je les retrouve pour toi, et je te dis ce qu’elles valent. Gratuit, sans carte bancaire.',
      },
      titre: 'Elle est où, cette pièce ?',
      texte: 'Prends tes pièces en photo. Je les range, je les retrouve pour toi, et je te dis ce qu’elles valent.',
      alt: 'Un mécanicien photographie un alternateur dans son garage, devant des étagères de pièces.',
      pictos: [
        {
          verbe: 'Inventorier',
          ligne: 'une photo, et c’est rangé',
        },
        {
          verbe: 'Retrouver',
          ligne: 'tu sais sur quelle étagère est chaque pièce',
        },
        {
          verbe: 'Réparer',
          ligne: 'la bonne pièce en main, tu t’y mets',
        },
      ],
    },
    cuisinier: {
      nom: 'Cuisinier',
      pour: 'Pour les cuisiniers',
      meta: {
        title: 'Tiroir pour les cuisiniers — Tu cherches encore ce moule ?',
        description: 'Prends ton matériel en photo. Je le range, je le retrouve pour toi, et je te dis ce qu’il vaut. Gratuit, sans carte bancaire.',
      },
      titre: 'Tu cherches encore ce moule ?',
      texte: 'Prends ton matériel en photo. Je le range, je le retrouve pour toi, et je te dis ce qu’il vaut.',
      alt: 'Un cuisinier photographie un moule à tarte dans la cuisine de son restaurant.',
      pictos: [
        {
          verbe: 'Inventorier',
          ligne: 'une photo, et c’est rangé',
        },
        {
          verbe: 'Retrouver',
          ligne: 'tu sais dans quel placard est chaque ustensile',
        },
        {
          verbe: 'Cuisiner',
          ligne: 'moins à chercher, plus aux fourneaux',
        },
      ],
    },
    famille: {
      nom: 'Famille',
      pour: 'Pour les familles',
      meta: {
        title: 'Tiroir pour les familles — Les objets d’une vie, rangés en famille.',
        description: 'Prends en photo les objets de la famille. Je les range, je garde leur histoire, et toute la famille voit la même liste. Gratuit, sans carte bancaire.',
      },
      titre: 'Les objets d’une vie, rangés en famille.',
      texte: 'Prends en photo les objets de la famille. Je les range, je garde leur histoire, et toute la famille voit la même liste.',
      alt: 'Une grand-mère tend une montre ancienne que sa fille photographie, son petit-fils à leurs côtés.',
      pictos: [
        {
          verbe: 'Inventorier',
          ligne: 'une photo, et c’est rangé',
        },
        {
          verbe: 'Partager',
          ligne: 'un lien privé, protégé par mot de passe',
        },
        {
          verbe: 'Transmettre',
          ligne: 'chacun sait d’où vient chaque objet',
        },
      ],
    },
    musicien: {
      nom: 'Musicien',
      pour: 'Pour les musiciens',
      meta: {
        title: 'Tiroir pour les musiciens — Tu sais ce que vaut ton matos ?',
        description: 'Prends tes instruments en photo. Je les range, je garde leurs factures, et je te dis ce qu’ils valent. Gratuit, sans carte bancaire.',
      },
      titre: 'Tu sais ce que vaut ton matos ?',
      texte: 'Prends tes instruments en photo. Je les range, je garde leurs factures, et je te dis ce qu’ils valent.',
      alt: 'Un musicien photographie sa guitare électrique dans son local de répétition.',
      pictos: [
        {
          verbe: 'Inventorier',
          ligne: 'une photo, et c’est rangé',
        },
        {
          verbe: 'Assurer',
          ligne: 'photos et factures, prêtes pour l’assureur',
        },
        {
          verbe: 'Revendre',
          ligne: 'tu connais son prix avant de l’afficher',
        },
      ],
    },
    decoratrice: {
      nom: 'Décoratrice',
      pour: 'Pour les décoratrices',
      meta: {
        title: 'Tiroir pour les décoratrices — Il est dans quel carton, ce lustre ?',
        description: 'Prends tes accessoires en photo. Je les range, je les retrouve pour toi, et je garde la trace de ce que tu prêtes. Gratuit, sans carte bancaire.',
      },
      titre: 'Il est dans quel carton, ce lustre ?',
      texte: 'Prends tes accessoires en photo. Je les range, je les retrouve pour toi, et je garde la trace de ce que tu prêtes.',
      alt: 'Une décoratrice photographie un petit lustre en cristal dans un entrepôt d’accessoires.',
      pictos: [
        {
          verbe: 'Inventorier',
          ligne: 'une photo, et c’est rangé',
        },
        {
          verbe: 'Retrouver',
          ligne: 'tu sais dans quel carton est chaque pièce',
        },
        {
          verbe: 'Décorer',
          ligne: 'tu choisis tes pièces sans tout déballer',
        },
      ],
    },
    agriculteur: {
      nom: 'Agriculteur',
      pour: 'Pour les agriculteurs',
      meta: {
        title: 'Tiroir pour les agriculteurs — Combien de bêtes, et dans quel pré ?',
        description: 'Prends tes bêtes en photo. Je les répertorie, je garde leurs papiers, et tu sais dans quel pré est chacune. Gratuit, sans carte bancaire.',
      },
      titre: 'Combien de bêtes, et dans quel pré ?',
      texte: 'Prends tes bêtes en photo. Je les répertorie, je garde leurs papiers, et tu sais dans quel pré est chacune.',
      alt: 'Une agricultrice photographie une poule sur une botte de foin, à l’entrée de sa grange.',
      pictos: [
        {
          verbe: 'Inventorier',
          ligne: 'une photo, et la bête a sa fiche',
        },
        {
          verbe: 'Compter',
          ligne: 'tes poules en lot, sur une seule fiche',
        },
        {
          verbe: 'Suivre',
          ligne: 'papiers et factures du véto, avec chaque bête',
        },
      ],
    },
    ecole: {
      nom: 'École et crèche',
      pour: 'Pour les écoles et les crèches',
      meta: {
        title: 'Tiroir pour les écoles et les crèches — Il reste combien de feutres ?',
        description: 'Prends les jouets et le matériel en photo. Je les range, je les compte, et tu sais dans quelle armoire est chacun. Gratuit, sans carte bancaire.',
      },
      titre: 'Il reste combien de feutres ?',
      texte: 'Prends les jouets et le matériel en photo. Je les range, je les compte, et tu sais dans quelle armoire est chacun.',
      alt: 'Une maîtresse photographie une caisse de jeux de construction dans une salle de jeux vide.',
      pictos: [
        {
          verbe: 'Inventorier',
          ligne: 'une photo, et c’est rangé',
        },
        {
          verbe: 'Compter',
          ligne: 'tu vois ce qu’il reste avant de commander',
        },
        {
          verbe: 'Prêter',
          ligne: 'tu sais quel jeu est parti, et chez qui',
        },
      ],
    },
    designeuse: {
      nom: 'Designeuse',
      pour: 'Pour les designers et les créatrices',
      meta: {
        title: 'Tiroir pour les designers — Tu as quoi en stock, déjà ?',
        description: 'Prends tes créations en photo. Je les range, je les compte, et je garde en mémoire tout ce que tu as en stock. Gratuit, sans carte bancaire.',
      },
      titre: 'Tu as quoi en stock, déjà ?',
      texte: 'Prends tes créations en photo. Je les range, je les compte, et je garde en mémoire tout ce que tu as en stock.',
      alt: 'Une designeuse photographie un vase imprimé en 3D sur le comptoir de sa boutique-atelier.',
      pictos: [
        {
          verbe: 'Inventorier',
          ligne: 'une photo, et c’est rangé',
        },
        {
          verbe: 'Retrouver',
          ligne: 'tu sais ce qui est en boutique ou à l’atelier',
        },
        {
          verbe: 'Vendre',
          ligne: 'tu notes ce qui est parti, et à quel prix',
        },
      ],
    },
  },
}

export type UsagesCopy = typeof usagesFr
export default usagesFr
