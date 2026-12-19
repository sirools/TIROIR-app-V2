// La pré-prod se reconnaît à sa base, pas à une variable : une variable se
// recopie par erreur d'un environnement Vercel à l'autre, l'adresse de la
// base Supabase, elle, dit à quoi le serveur est branché.
//
// Module sans dépendance (middleware, scripts, tests).

export const PREPROD_REF = 'qjcwunmfhgkflebguoxo'
export const PROD_REF = 'jsduaelevpwflvwhhhvx'

function hostOf(url: string | null | undefined): string {
  try { return new URL(url ?? '').hostname } catch { return '' }
}

/** Vrai seulement pour https://<réf. de la pré-prod>.supabase.co. */
export function isPreprodSupabaseUrl(url: string | null | undefined): boolean {
  return hostOf(url) === `${PREPROD_REF}.supabase.co`
}

/** Lève une erreur si l'adresse Supabase n'est pas celle de la pré-prod. */
export function assertPreprod(supabaseUrl: string): void {
  if (hostOf(supabaseUrl).includes(PROD_REF)) throw new Error('Base de PROD : refusé.')
  if (!isPreprodSupabaseUrl(supabaseUrl)) throw new Error(`Pré-prod seulement (${PREPROD_REF}.supabase.co).`)
}
