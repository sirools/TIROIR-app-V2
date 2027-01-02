// lib/sharePrivacy.ts — ce qu'un lien de partage montre à un visiteur.
//
// Anti-vol : où un objet est rangé et ce qu'il y a dans son assurance sont
// privés. Ils ne sortent que si le propriétaire les a cochés ET que le lien
// est protégé par un mot de passe ; un lien ouvert peut circuler n'importe
// où. Une vente ne les montre jamais, même avec un mot de passe. Le
// propriétaire connecté, lui, voit tout.
//
// La règle est appliquée par le serveur, sur les pages comme dans les
// exports : un vieux lien, créé quand l'app cochait tout d'office, est
// protégé sans rien faire.
import { buyerFields, isSaleShare } from './shareSale'

export type ShareFields = {
  values: boolean
  location: boolean
  attributes: boolean
  description: boolean
  insurance: boolean
}

type Options = { fields?: Partial<ShareFields> | null; password_protected?: boolean | null; sale_mode?: unknown; public_sale?: unknown } | null | undefined

/** Les réglages du lien. Un réglage absent vaut oui, sauf pour ce qui est privé. */
export const sharedFields = (options: Options): ShareFields => ({
  values: true, attributes: true, description: true, location: false, insurance: false, ...(options?.fields ?? {}),
})

/** Ce que ce visiteur peut voir. `isOwner` : le propriétaire connecté, dans sa vue de gestion. */
export function visibleFields(options: Options, isOwner: boolean): ShareFields {
  const fields = sharedFields(options)
  if (isOwner) return { ...fields, location: true, insurance: true }
  if (isSaleShare(options as Parameters<typeof isSaleShare>[0])) return buyerFields(fields)
  return options?.password_protected ? fields : { ...fields, location: false, insurance: false }
}
