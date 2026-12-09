// Généré par design/generate.mjs depuis design/i18n/site/es.json — ne pas modifier à la main.
import type { AssureursCopy } from './fr'

const assureursEs: AssureursCopy = {
  meta: {
    title: 'Tiroir para aseguradoras: el inventario existe antes del siniestro',
    description: 'Con Tiroir, el inventario de sus asegurados ya existe antes del siniestro: fotos, valor estimado, fecha de registro. El expediente se resuelve más rápido. Solicite una demo.',
  },
  hero: {
    badge: 'Tiroir para aseguradoras',
    titre: 'Cuando todo ha ardido, queda el cajón.',
    sub: 'El inventario de sus asegurados ya existe antes del siniestro: cada objeto fotografiado, su valor estimado, su fecha de registro. El expediente se resuelve más rápido.',
    cta: 'Solicitar una demo',
    secondaire: 'Ver un ejemplo de informe',
  },
  histoire: {
    eyebrow: 'Una historia real',
    titre: 'Un taller, un incendio, una lista por rehacer',
    paragraphes: [
      'En 2017, un incendio destruye un taller. Todas las máquinas de carpintería se fundieron.',
      'Fueron indemnizadas. Pero hizo falta tiempo para reconstruir la lista de los bienes perdidos: qué había en el taller, en qué estado, con qué valor.',
      'Ese tiempo, el asegurado y el tramitador del expediente lo pasan buscando lo que ya no existe.',
    ],
    chute: 'Con Tiroir, la lista habría existido antes del incendio.',
  },
  rapport: {
    eyebrow: 'El informe de siniestro',
    titre: 'El informe que Tiroir habría generado para este taller',
    sub: 'El asegurado fotografía sus bienes poco a poco. El día del siniestro, declara los objetos perdidos: el informe se elabora a partir de su inventario, con las fotos tomadas antes.',
    avertissement: 'Ejemplo reconstruido: las máquinas, los valores y las fechas de abajo son ficticios.',
    titreDoc: 'Informe de siniestro',
    exemple: 'Ejemplo',
    assure: 'Asegurado',
    assureValeur: 'Taller de carpintería (ficticio)',
    sinistre: 'Siniestro',
    sinistreValeur: 'Incendio, 2017',
    objets: 'Objetos declarados perdidos',
    colonnes: {
      photo: 'Foto',
      objet: 'Objeto',
      etat: 'Estado',
      valeur: 'Valor estimado',
      enregistre: 'Registrado el',
    },
    photo: 'Foto tomada por el asegurado',
    total: 'Valor total estimado',
    mention: 'Los valores estimados son un orden de magnitud, no una peritación.',
    genere: 'Generado por Tiroir a partir del inventario del asegurado.',
    pdf: 'Descargar el ejemplo en PDF',
    machines: {
      scieFormat: {
        nom: 'Escuadradora',
        categorie: 'Máquina de carpintería',
        etat: 'Buen estado',
      },
      raboteuse: {
        nom: 'Cepilladora-regruesadora',
        categorie: 'Máquina de carpintería',
        etat: 'Buen estado',
      },
      toupie: {
        nom: 'Tupí',
        categorie: 'Máquina de carpintería',
        etat: 'Estado aceptable',
      },
      scieRuban: {
        nom: 'Sierra de cinta',
        categorie: 'Máquina de carpintería',
        etat: 'Muy buen estado',
      },
      mortaiseuse: {
        nom: 'Escopleadora',
        categorie: 'Máquina de carpintería',
        etat: 'Estado aceptable',
      },
      aspiration: {
        nom: 'Aspirador de virutas',
        categorie: 'Equipo de taller',
        etat: 'Buen estado',
      },
    },
    points: [
      {
        titre: 'Fotos de antes',
        texte: 'El asegurado fotografía cada objeto al registrarlo, mucho antes del siniestro.',
      },
      {
        titre: 'Una fecha que da fe',
        texte: 'Tiroir conserva la fecha de registro de cada objeto.',
      },
      {
        titre: 'Un documento listo para enviar',
        texte: 'El informe se exporta en PDF, objeto por objeto, con el valor estimado de cada uno.',
      },
    ],
  },
  api: {
    eyebrow: 'La API para aseguradoras',
    badge: 'Próximamente',
    titre: 'El inventario del asegurado, directamente en sus herramientas',
    sub: 'La API para aseguradoras está en preparación. Con el consentimiento del asegurado, le permitirá acceder a su inventario y a su informe de siniestro.',
    points: [
      {
        titre: 'El inventario compartido',
        texte: 'Los objetos que el asegurado ha decidido compartir: fotos, categoría, estado, valor estimado, fecha de registro.',
      },
      {
        titre: 'El informe de siniestro',
        texte: 'Los objetos declarados perdidos, en JSON para sus herramientas o en PDF para el expediente.',
      },
      {
        titre: 'Solo lectura',
        texte: 'Usted consulta; el inventario sigue siendo del asegurado, el único que puede modificarlo.',
      },
    ],
    consentement: {
      titre: 'Nada se comparte sin el consentimiento del asegurado',
      points: [
        'El asegurado activa el uso compartido con su aseguradora desde su cuenta y elige las colecciones compartidas, una por una.',
        'Puede retirar el acceso en cualquier momento, con efecto inmediato.',
        'Cada consulta de la aseguradora queda registrada y el asegurado la ve en su cuenta.',
        'Ningún dato sale sin un consentimiento activo, conforme al RGPD.',
      ],
    },
  },
  tarif: {
    eyebrow: 'Precio',
    titre: 'Bajo presupuesto, después de la demo',
    texte: 'El precio depende del número de sus asegurados que usan Tiroir y del tiempo ganado en la gestión de sus siniestros, que evaluaremos juntos.',
  },
  demo: {
    eyebrow: 'Solicitar una demo',
    titre: 'Veamos juntos lo que Tiroir cambia en sus expedientes',
    sub: 'Déjenos sus datos: le contactaremos para organizar una demostración.',
    champs: {
      nom: 'Nombre',
      societe: 'Empresa',
      fonction: 'Cargo',
      email: 'Correo profesional',
      assures: 'Número de asegurados',
      message: 'Mensaje',
    },
    facultatif: 'opcional',
    choisir: 'Elegir…',
    tranches: {
      moins10k: 'Menos de 10 000',
      de10kA100k: 'De 10 000 a 100 000',
      de100kA1m: 'De 100 000 a 1 millón',
      plus1m: 'Más de 1 millón',
    },
    envoyer: 'Solicitar una demo',
    envoi: 'Enviando…',
    succesTitre: 'Gracias, su solicitud se ha enviado.',
    succes: 'Le contactaremos muy pronto en la dirección indicada.',
    erreur: 'No se pudo enviar. Inténtelo de nuevo o escríbanos directamente a {email}.',
    invalide: 'Revise los campos señalados.',
    requis: 'Campo obligatorio',
    emailInvalide: 'Correo electrónico no válido',
    mention: 'La información introducida solo sirve para responder a su solicitud de demo. Se envía por correo electrónico al equipo de Tiroir ({email}), no se guarda en nuestra base de datos y se conserva como máximo tres años después de nuestro último intercambio. Puede solicitar su rectificación o supresión en cualquier momento en {privacy}.',
    confidentialite: 'Política de privacidad',
  },
}

export default assureursEs
