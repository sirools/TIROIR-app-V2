import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// <style jsx>{styles}</style> avec une simple chaîne prend la portée partagée
// « jsx-undefined » : deux composants qui le font s'écrasent, et la page perd
// sa mise en page (fiche de vente, 20/12/2026). Écrire {`${styles}`}.
function files(dir: string): string[] {
  return readdirSync(dir).flatMap(f => {
    const p = join(dir, f)
    return statSync(p).isDirectory() ? files(p) : /\.tsx$/.test(f) ? [p] : []
  })
}

describe('styled-jsx : chaque feuille a sa propre portée', () => {
  it('aucune feuille passée telle quelle à <style jsx>', () => {
    const bad = [...files(join(__dirname, '../pages')), ...files(join(__dirname, '../components'))]
      .filter(f => /<style jsx>\{[A-Za-z_$][\w$]*\}<\/style>/.test(readFileSync(f, 'utf8')))
    expect(bad).toEqual([])
  })
})
