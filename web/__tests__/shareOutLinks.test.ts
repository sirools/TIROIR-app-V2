import { describe, expect, test } from 'vitest'
import { emailShareUrl, smsShareUrl, whatsappShareUrl } from '../components/share/partners'

const URL_ = 'https://www.tiroir.app/s/281p2n6r'

describe('partager une vente par SMS et e-mail', () => {
  test('SMS : le texte puis le lien, encodés', () => {
    expect(smsShareUrl('Ma vente sur Tiroir : Vestes & blousons', URL_))
      .toBe(`sms:?&body=${encodeURIComponent(`Ma vente sur Tiroir : Vestes & blousons\n${URL_}`)}`)
  })
  test('e-mail : objet et corps, sans destinataire', () => {
    const href = emailShareUrl('Ma vente', 'Ma vente', URL_)
    expect(href.startsWith('mailto:?subject=')).toBe(true)
    expect(decodeURIComponent(href.split('&body=')[1])).toBe(`Ma vente\n\n${URL_}`)
  })
  test('jamais de clé ni de paramètre ajouté au lien', () => {
    for (const href of [smsShareUrl('x', URL_), emailShareUrl('x', 'x', URL_), whatsappShareUrl('x', URL_)]) {
      expect(decodeURIComponent(href)).toContain(URL_)
      expect(decodeURIComponent(href)).not.toMatch(/281p2n6r[?&]/)
    }
  })
})

describe('fiche d’un objet partagé : bouton Partager', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '../pages/s/[token]/[objectId].tsx'), 'utf8') as string
  test('le panneau partage l’adresse de la fiche, variante « piece »', () => {
    expect(src).toContain('<ShareOut url={`/s/${token}/${object.id}`} title={object.title} variant="piece" />')
  })
  test('sur téléphone, la feuille de partage du système (AirDrop, SMS) avec la même adresse', () => {
    expect(src).toContain("const url = `${window.location.origin}/s/${token}/${object.id}`")
    expect(src).toContain('navigator.share({ title: object.title')
  })
})
