// Alertes au fondateur (litiges, contestations bancaires, remboursements
// faits hors de Tiroir) : un e-mail à l'adresse du propriétaire de Torix
// (lib/torixOwner.ts, lue côté serveur), avec le lien du back-office.
// Ni adresse ni message des membres : l'identifiant de la commande suffit.
import { sendEmail } from '../ululeServer'
import { torixOwnerEmail } from '../torixOwner'
import { MARKET_FROM } from './emails'

export const BACKOFFICE_MARKET = 'https://backoffice.tiroir.app/admin/market'

export async function alertFounder(subject: string, lines: string[]): Promise<boolean> {
  const to = torixOwnerEmail()
  if (!to) { console.error('[market] alerte sans destinataire', subject); return false }
  const all = [...lines, '', `Back-office : ${BACKOFFICE_MARKET}`]
  const result = await sendEmail({
    to, from: MARKET_FROM,
    email: { subject: `[Tiroir ventes] ${subject}`, text: all.join('\n'), html: `<p>${all.map(l => l.replace(/[<>&]/g, '')).join('<br>')}</p>` },
  })
  if (!result.ok) console.error('[market] alerte non envoyée', subject, result.error)
  return result.ok
}
