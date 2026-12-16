import { describe, expect, test } from 'vitest'
import { acquisitionFrom, campaignFromPath, campaignRows, parseAcquisition, signupsBySource, sourceFromReferrer } from '../lib/attribution'
import { isMarketingMember, marketingEmails } from '../lib/marketingAccess'

describe('source d’une visite', () => {
  test('le lien de campagne passe avant le site d’origine', () => {
    expect(acquisitionFrom('?utm_source=Instagram&utm_medium=bio&utm_campaign=Rentree', 'https://www.google.com/'))
      .toEqual({ source: 'instagram', medium: 'bio', campaign: 'rentree' })
  })

  test('sans campagne : le site d’origine, ou « direct »', () => {
    expect(acquisitionFrom('', 'https://www.linkedin.com/feed/').source).toBe('linkedin')
    expect(acquisitionFrom('', 'https://l.instagram.com/?u=x').source).toBe('instagram')
    expect(acquisitionFrom('', null).source).toBe('direct')
    expect(sourceFromReferrer('https://tiroir.app/pricing', 'tiroir.app')).toBe('direct')
    expect(sourceFromReferrer('https://t.co/abc')).toBe('x')
    expect(sourceFromReferrer('pas une url')).toBe('unknown')
  })

  test('une source stockée mal formée est ignorée', () => {
    expect(parseAcquisition('{"source":"LinkedIn","landing":"/"}')).toMatchObject({ source: 'linkedin', landing: '/' })
    expect(parseAcquisition('pas du json')).toBeNull()
    expect(parseAcquisition({ source: '' })).toBeNull()
    expect(parseAcquisition(null)).toBeNull()
  })
})

describe('inscriptions par source', () => {
  test('compte, activés et taux ; les comptes sans source à part', () => {
    const rows = signupsBySource(
      [
        { id: 'a', acq: { source: 'instagram' } },
        { id: 'b', acq: { source: 'instagram' } },
        { id: 'c', acq: { source: 'linkedin' } },
        { id: 'd', acq: null },
      ],
      new Set(['a', 'c']),
    )
    expect(rows).toEqual([
      { source: 'instagram', comptes: 2, actives: 1, taux: 50 },
      { source: 'app ou inconnue', comptes: 1, actives: 0, taux: 0 },
      { source: 'linkedin', comptes: 1, actives: 1, taux: 100 },
    ])
  })
})

describe('accès à la page Marketing', () => {
  const raw = ' Adrien@Example.com, pas-une-adresse ,autre@example.com'
  test('liste propre, en minuscules', () => {
    expect(marketingEmails(raw)).toEqual(['adrien@example.com', 'autre@example.com'])
    expect(marketingEmails(undefined)).toEqual([])
  })

  test('adresse listée ET confirmée', () => {
    expect(isMarketingMember({ email: 'adrien@example.com', email_confirmed_at: '2026-10-01' }, raw)).toBe(true)
    expect(isMarketingMember({ email: 'adrien@example.com', email_confirmed_at: null }, raw)).toBe(false)
    expect(isMarketingMember({ email: 'intrus@example.com', email_confirmed_at: '2026-10-01' }, raw)).toBe(false)
    expect(isMarketingMember(null, raw)).toBe(false)
  })
})

describe('campagnes', () => {
  test('la campagne se lit dans l’adresse de la page vue', () => {
    expect(campaignFromPath('/pour/mecano?utm_source=instagram&utm_campaign=Usage-Mecano')).toBe('usage-mecano')
    expect(campaignFromPath('/pour/mecano?utm_campaign=usage-mecano#prix')).toBe('usage-mecano')
    expect(campaignFromPath('/pour/mecano')).toBeNull()
    expect(campaignFromPath(null)).toBeNull()
  })

  test('une ligne par campagne : visites et inscriptions', () => {
    // Visite de /pour/mecano par un lien Instagram, puis inscription.
    const views = [
      { path: '/pour/mecano?utm_source=instagram&utm_medium=paid-social&utm_campaign=usage-mecano', visitor_id: 'v1' },
      { path: '/pour/mecano?utm_source=instagram&utm_medium=paid-social&utm_campaign=usage-mecano', visitor_id: 'v1' },
      { path: '/pour/brocanteur?utm_source=instagram&utm_campaign=usage-brocanteur', visitor_id: 'v2' },
      { path: '/inscription?persona=mecano', visitor_id: 'v1' },
    ]
    const acq = parseAcquisition({ source: 'instagram', medium: 'paid-social', campaign: 'usage-mecano', landing: '/pour/mecano' })
    expect(acq?.campaign).toBe('usage-mecano')
    const rows = campaignRows(views, [{ id: 'u1', acq }, { id: 'u2', acq: { source: 'direct' } }], new Set(['u1']))
    expect(rows).toEqual([
      { campaign: 'usage-mecano', visiteurs: 1, visites: 2, comptes: 1, actives: 1, taux: 100 },
      { campaign: 'usage-brocanteur', visiteurs: 1, visites: 1, comptes: 0, actives: 0, taux: 0 },
    ])
  })
})
