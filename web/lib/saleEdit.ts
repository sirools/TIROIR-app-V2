// lib/saleEdit.ts — la fiche de vente se modifie en direct, sur l'objet
// lui-même (titre, prix, description, état) : pas de brouillon, la même
// ligne de `objects` que l'app mobile. Module pur, testable ; l'écriture est
// dans pages/api/objects/sale-edit.ts.
//
// Pendant une enchère (en cours ou adjugée) ou une offre acceptée, le prix
// et l'état sont figés : on ne change pas les règles en cours de route.
// Une pièce vendue, donnée ou perdue ne se modifie plus d'ici.

export const SALE_EDIT_FIELDS = ['title', 'description', 'price', 'condition'] as const
export type SaleEditField = (typeof SALE_EDIT_FIELDS)[number]

export const TITLE_MAX = 200
export const DESCRIPTION_MAX = 5000
export const CONDITION_MAX = 200
export const PRICE_MAX = 1_000_000

/** Clés d'attribut lues comme « état » (même règle que lib/saleSheet.ts). */
export const CONDITION_KEY = /^(etat|état|condition|usure|usage|utilisation)|^tat$/i
const GONE = ['sold', 'given', 'lost']

export type SaleEdit = { field: SaleEditField; value: string | number | null }
export type SaleEditError = 'INVALID_INPUT' | 'INVALID_PRICE' | 'TOO_LONG' | 'EMPTY_TITLE'

/** Une seule modification par appel : un champ et sa nouvelle valeur. */
export function parseSaleEdit(body: Record<string, unknown>): SaleEdit | SaleEditError {
  const field = body.field
  if (typeof field !== 'string' || !(SALE_EDIT_FIELDS as readonly string[]).includes(field)) return 'INVALID_INPUT'
  const raw = body.value
  if (raw !== null && typeof raw !== 'string' && typeof raw !== 'number') return 'INVALID_INPUT'
  if (field === 'price') {
    if (raw === null || (typeof raw === 'string' && !raw.trim())) return { field, value: null }
    const n = typeof raw === 'number' ? raw : Number(raw.replace(/\s/g, '').replace(',', '.'))
    if (!Number.isFinite(n) || n <= 0 || n > PRICE_MAX) return 'INVALID_PRICE'
    return { field, value: Math.round(n * 100) / 100 }
  }
  const text = typeof raw === 'string' ? raw.trim() : raw === null ? '' : String(raw)
  const max = field === 'title' ? TITLE_MAX : field === 'description' ? DESCRIPTION_MAX : CONDITION_MAX
  if (text.length > max) return 'TOO_LONG'
  if (field === 'title' && !text) return 'EMPTY_TITLE'
  return { field: field as SaleEditField, value: text || null }
}

export type SaleEditState = { status: string | null; inAuction: boolean; reserved: boolean }

/** Les champs qu'on peut modifier, selon l'état de vente. */
export function editableFields(s: SaleEditState): SaleEditField[] {
  if (GONE.includes(s.status ?? '')) return []
  if (s.inAuction || s.reserved) return ['title', 'description']
  return [...SALE_EDIT_FIELDS]
}

export type SaleEditRow = { quantity: number | null; attributes: Record<string, unknown> | null }

/** La mise à jour de `objects` pour une modification. */
export function saleEditPatch(row: SaleEditRow, edit: SaleEdit): Record<string, unknown> {
  switch (edit.field) {
    case 'title': return { title: edit.value }
    case 'description': return { description: edit.value }
    case 'price': {
      // Le prix affiché est celui de toute la pièce (ou du lot entier).
      const v = edit.value as number | null
      const qty = row.quantity && row.quantity > 1 ? row.quantity : 1
      if (v === null) return { sale_price: null, sale_price_lot: null }
      return qty > 1
        ? { sale_price_lot: v, sale_price: Math.round((v / qty) * 100) / 100 }
        : { sale_price: v, sale_price_lot: null }
    }
    case 'condition': {
      const attrs = { ...(row.attributes ?? {}) }
      const key = Object.keys(attrs).find(k => CONDITION_KEY.test(k)) ?? 'État'
      if (edit.value === null) delete attrs[key]
      else attrs[key] = edit.value
      return { attributes: attrs }
    }
  }
}
