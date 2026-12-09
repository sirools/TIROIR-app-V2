// Page « Tiroir pour les assureurs » (/assureurs) : l'exemple de rapport de
// sinistre et le formulaire « Demander une démo ». Module sans dépendance
// (ni Next ni Supabase), partagé par la page, ses routes d'API et les tests.
//
// Les textes vivent dans design/i18n/site/<langue>.json (section
// « assureurs ») ; ici, seulement les données et les règles.

/** Adresse de la page. Le même chemin dans toutes les langues du site. */
export const INSURERS_PATH = '/assureurs'

/** Adresse de l'exemple de rapport en PDF (pages/api/assureurs/exemple.pdf.ts). */
export const SAMPLE_PDF_PATH = '/api/assureurs/exemple.pdf'

/** Destinataire des demandes de démo. */
export const DEMO_TO = 'hello@tiroir.app'

// ── Exemple de rapport ──────────────────────────────────────────────

/**
 * Machines de l'exemple reconstitué : FICTIVES, noms, valeurs et dates
 * compris (aucune ne vient de l'atelier réel). Enregistrées avant
 * l'incendie de 2017, comme l'aurait fait l'assuré au fil de l'eau. La clé
 * renvoie aux textes (assureurs.rapport.machines.<clé>).
 */
export const SAMPLE_MACHINES = [
  { key: 'scieFormat', value: 4800, recordedOn: '2015-03-12' },
  { key: 'raboteuse', value: 3200, recordedOn: '2015-03-12' },
  { key: 'toupie', value: 2600, recordedOn: '2015-09-04' },
  { key: 'scieRuban', value: 1900, recordedOn: '2016-02-21' },
  { key: 'mortaiseuse', value: 1400, recordedOn: '2016-06-30' },
  { key: 'aspiration', value: 900, recordedOn: '2016-11-08' },
] as const

export type SampleMachineKey = (typeof SAMPLE_MACHINES)[number]['key']

export const sampleTotal = () => SAMPLE_MACHINES.reduce((sum, m) => sum + m.value, 0)

// ── Formulaire « Demander une démo » ────────────────────────────────

/** Tranches proposées pour le nombre d'assurés (clés des textes demo.tranches). */
export const INSURED_RANGES = ['moins10k', 'de10kA100k', 'de100kA1m', 'plus1m'] as const
export type InsuredRange = (typeof INSURED_RANGES)[number]

/** Libellés français des tranches, pour l'e-mail reçu par l'équipe. */
export const INSURED_RANGE_LABEL_FR: Record<InsuredRange, string> = {
  moins10k: 'Moins de 10 000',
  de10kA100k: '10 000 à 100 000',
  de100kA1m: '100 000 à 1 million',
  plus1m: 'Plus d’1 million',
}

/** Les seuls champs collectés, et leur longueur maximale. */
export const DEMO_FIELDS = {
  nom: 120,
  societe: 160,
  fonction: 120,
  email: 254,
  assures: 20,
  message: 3000,
} as const

export type DemoField = keyof typeof DEMO_FIELDS
export type DemoRequest = Record<DemoField, string> & { assures: InsuredRange }
export type DemoErrors = Partial<Record<DemoField, 'requis' | 'emailInvalide'>>

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Le message est facultatif ; tout le reste est obligatoire. */
const OPTIONAL: readonly DemoField[] = ['message']

/**
 * Lit et vérifie une demande de démo. Ne garde que les champs listés
 * (rien d'autre n'est collecté), coupés à leur longueur maximale.
 */
export function parseDemoRequest(body: unknown):
  | { ok: true; data: DemoRequest }
  | { ok: false; errors: DemoErrors } {
  const raw = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>
  const data = {} as Record<DemoField, string>
  const errors: DemoErrors = {}
  for (const [field, max] of Object.entries(DEMO_FIELDS) as [DemoField, number][]) {
    const v = typeof raw[field] === 'string' ? (raw[field] as string).trim().slice(0, max) : ''
    data[field] = v
    if (!v && !OPTIONAL.includes(field)) errors[field] = 'requis'
  }
  if (data.email && !EMAIL.test(data.email)) errors.email = 'emailInvalide'
  if (data.assures && !(INSURED_RANGES as readonly string[]).includes(data.assures)) errors.assures = 'requis'
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, data: data as DemoRequest }
}

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Une ligne d'objet d'e-mail : sans retour à la ligne. */
const oneLine = (s: string) => s.replace(/[\r\n]+/g, ' ').trim()

/** L'e-mail reçu par l'équipe (en français), une demande par message. */
export function renderDemoEmail(d: DemoRequest, locale: string): { subject: string; html: string; text: string } {
  const rows: [string, string][] = [
    ['Nom', d.nom],
    ['Société', d.societe],
    ['Fonction', d.fonction],
    ['E-mail', d.email],
    ['Nombre d’assurés', INSURED_RANGE_LABEL_FR[d.assures]],
    ['Langue de la page', locale],
  ]
  const subject = oneLine(`Demande de démo assureurs — ${d.societe} (${d.nom})`)
  const text = [
    'Nouvelle demande de démo depuis tiroir.app/assureurs.',
    '',
    ...rows.map(([k, v]) => `${k} : ${v}`),
    '',
    'Message :',
    d.message || '(aucun)',
    '',
    'Répondre à ce message écrit directement à la personne.',
  ].join('\n')
  const html = [
    '<p>Nouvelle demande de démo depuis <strong>tiroir.app/assureurs</strong>.</p>',
    '<table cellpadding="4" style="border-collapse:collapse">',
    ...rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td><strong>${esc(v)}</strong></td></tr>`),
    '</table>',
    '<p>Message :</p>',
    `<p style="white-space:pre-wrap">${d.message ? esc(d.message) : '<em>(aucun)</em>'}</p>`,
    '<p><small>Répondre à ce message écrit directement à la personne.</small></p>',
  ].join('\n')
  return { subject, html, text }
}
