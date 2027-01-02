// Changer d'abonnement dans un store (Premium → Pro), sans jamais en payer
// deux. Module pur, testé côté site (web/__tests__/storeChange.test.ts).
//
// Apple remplace l'ancien abonnement tout seul : Premium et Pro sont dans
// le même groupe. Google, lui, ne remplace rien si on ne lui nomme pas
// l'ancien produit : il en ouvrirait un second à côté. Et un abonnement
// pris dans l'autre store ne peut pas être remplacé d'ici.

export type ActiveSubscription = { productIdentifier: string; store: string }

export type StoreChange =
  | { kind: 'buy' }                       // Apple, ou rien à remplacer
  | { kind: 'replace'; oldProductId: string } // Google : produit à remplacer
  | { kind: 'other_store' }               // abonné dans l'autre store

const isApple = (store: string) => store === 'APP_STORE' || store === 'MAC_APP_STORE'

export function storeChange(platform: string, active: ActiveSubscription[]): StoreChange {
  const inStores = active.filter(s => isApple(s.store) || s.store === 'PLAY_STORE')
  const here = (s: ActiveSubscription) => (platform === 'android' ? s.store === 'PLAY_STORE' : isApple(s.store))
  if (inStores.some(s => !here(s))) return { kind: 'other_store' }
  if (platform !== 'android' || inStores.length === 0) return { kind: 'buy' }
  // « premiummensuel:premiummensuel » : Google attend l'abonnement, sans sa formule.
  return { kind: 'replace', oldProductId: inStores[0].productIdentifier.split(':')[0] }
}
