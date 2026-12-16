// Cadre commun des pages de Tiroir Market : en-tête du site, navigation du
// Market, styles partagés (classes préfixées mk-). Les pages ne sont
// rendues qu'après la garde serveur du drapeau (lib/market/access.ts).
import Head from 'next/head'
import Link from 'next/link'
import type { ReactNode } from 'react'
import HeaderApp from '../layout/HeaderApp'
import FooterTiroirWeb from '../layout/FooterTiroirWeb'
import { formatEur, intlLocale, useCopy } from '../../locales'

export function useMarket() {
  const { t, locale } = useCopy()
  const money = (cents: number) => formatEur(cents / 100, locale)
  const date = (iso: string) => new Date(iso).toLocaleString(intlLocale(locale), { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })
  return { t: t.market, locale, money, date }
}

/** « 2 j 3 h », « 4 min 10 s »… à partir d'un écart en millisecondes. */
export function useDuration() {
  const { t } = useMarket()
  return (ms: number) => {
    const s = Math.max(0, Math.floor(ms / 1000))
    const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60
    const f = (k: keyof typeof t.time, n: number) => t.time[k].replace('{n}', String(n))
    if (d > 0) return `${f('days', d)} ${f('hours', h)}`
    if (h > 0) return `${f('hours', h)} ${f('minutes', m)}`
    return `${f('minutes', m)} ${f('seconds', sec)}`
  }
}

export async function postJson<T = Record<string, unknown>>(url: string, body: Record<string, unknown>): Promise<{ ok: boolean; status: number; data: T & { error?: string; field?: string } }> {
  try {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    return { ok: res.ok, status: res.status, data: await res.json().catch(() => ({})) }
  } catch {
    return { ok: false, status: 0, data: {} as T & { error?: string } }
  }
}

/** Dépose une photo dans le stockage privé du Market (adresse signée), renvoie son chemin. */
export async function uploadPhoto(orderId: string, kind: 'label' | 'dispute', file: File): Promise<string | null> {
  const ext = (file.name.split('.').pop() || 'jpg').toLowerCase()
  const slot = await postJson<{ path: string; url: string }>(`/api/market/orders/${orderId}`, { action: 'upload', kind, ext })
  if (!slot.ok || !slot.data.url) return null
  const put = await fetch(slot.data.url, { method: 'PUT', headers: { 'Content-Type': file.type || 'image/jpeg' }, body: file }).catch(() => null)
  return put?.ok ? slot.data.path : null
}

export default function MarketShell({ title, testMode, children, wide }: { title: string; testMode?: boolean; children: ReactNode; wide?: boolean }) {
  const { t } = useMarket()
  return (
    <>
      <Head>
        <title>{`${title} — Tiroir Market`}</title>
        <meta name="robots" content="noindex,nofollow" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </Head>
      <div className="mk-root">
        <HeaderApp />
        <main className={`mk-main ${wide ? 'mk-wide' : ''}`}>
          <nav className="mk-nav" aria-label={t.title}>
            <Link href="/market" legacyBehavior passHref><a className="mk-brand">{t.title}</a></Link>
            <Link href="/market/commandes" legacyBehavior passHref><a>{t.nav.orders}</a></Link>
            <Link href="/market/vendeur" legacyBehavior passHref><a>{t.nav.seller}</a></Link>
          </nav>
          {testMode && <p className="mk-test" role="note">{t.testMode}</p>}
          {children}
        </main>
        <FooterTiroirWeb />
      </div>
      <style jsx global>{`
        .mk-root { min-height: 100vh; background: var(--beige-2); font-family: var(--font-body); color: var(--ink); display: flex; flex-direction: column; }
        .mk-root * { box-sizing: border-box; }
        .mk-main { flex: 1; width: 100%; max-width: 720px; margin: 0 auto; padding: 24px 16px 64px; }
        .mk-main.mk-wide { max-width: 1040px; }
        .mk-nav { display: flex; flex-wrap: wrap; gap: 6px 18px; align-items: baseline; margin: 0 0 20px; font-size: 14px; font-weight: 600; }
        .mk-nav a { color: var(--muted); text-decoration: none; }
        .mk-nav .mk-brand { color: var(--ink); font-weight: 800; font-size: 16px; margin-right: 6px; }
        .mk-test { margin: 0 0 16px; padding: 8px 12px; border-radius: 10px; background: var(--beige); font-size: 13px; font-weight: 600; }
        .mk-title { font-size: 28px; font-weight: 800; letter-spacing: -0.5px; line-height: 1.2; margin: 0 0 8px; }
        .mk-h2 { font-size: 18px; font-weight: 800; margin: 28px 0 12px; }
        .mk-intro { font-size: 15px; line-height: 1.5; color: var(--muted); margin: 0 0 20px; max-width: 62ch; }
        .mk-card { background: var(--white); border: 1px solid var(--border-light); border-radius: var(--radius); padding: 20px; margin: 0 0 16px; }
        .mk-field { margin: 0 0 16px; padding: 0; border: 0; min-width: 0; }
        .mk-field > label, .mk-field > legend, .mk-label { display: block; font-size: 13px; font-weight: 700; margin-bottom: 6px; padding: 0; }
        .mk-root input[type='text'], .mk-root input[type='datetime-local'], .mk-root select, .mk-root textarea {
          width: 100%; min-height: 44px; padding: 8px 12px; border-radius: 10px; border: 1.5px solid var(--border); background: var(--white); color: var(--ink); font: inherit; font-size: 16px;
        }
        .mk-root textarea { min-height: 120px; resize: vertical; }
        .mk-pair { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
        .mk-hint { margin: 6px 0 0; font-size: 13px; line-height: 1.45; color: var(--muted); }
        .mk-alert { margin: 0 0 14px; padding: 10px 14px; border-radius: 10px; border: 1.5px solid var(--orange); font-size: 14px; }
        .mk-ok { margin: 0 0 14px; padding: 10px 14px; border-radius: 10px; background: var(--beige); font-size: 14px; }
        .mk-primary, .mk-ghost { display: inline-flex; align-items: center; justify-content: center; min-height: 46px; padding: 0 20px; border-radius: 12px; font: inherit; font-size: 15px; font-weight: 700; cursor: pointer; text-decoration: none; }
        .mk-primary { border: 0; background: var(--orange); color: var(--white); }
        .mk-ghost { border: 1.5px solid var(--border); background: var(--white); color: var(--ink); }
        .mk-root button:disabled { opacity: 0.5; cursor: default; }
        .mk-actions { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
        .mk-segmented { display: inline-flex; flex-wrap: wrap; border: 1.5px solid var(--border); border-radius: 10px; overflow: hidden; }
        .mk-segmented button { min-height: 42px; padding: 0 14px; border: 0; background: var(--white); font: inherit; font-size: 14px; font-weight: 600; color: var(--muted); cursor: pointer; }
        .mk-segmented button[aria-pressed='true'] { background: var(--beige); color: var(--ink); }
        .mk-check { display: flex; gap: 8px; align-items: flex-start; font-size: 15px; margin: 0 0 8px; }
        .mk-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 14px; }
        .mk-tile { display: block; background: var(--white); border: 1px solid var(--border-light); border-radius: var(--radius); overflow: hidden; color: inherit; text-decoration: none; }
        .mk-tile .mk-img { aspect-ratio: 4 / 3; background: var(--beige); display: flex; align-items: center; justify-content: center; font-size: 32px; }
        .mk-tile .mk-img img { width: 100%; height: 100%; object-fit: cover; display: block; }
        .mk-tile .mk-body { padding: 12px 14px; }
        .mk-tile .mk-name { font-weight: 700; margin: 0 0 4px; }
        .mk-meta { font-size: 13px; color: var(--muted); margin: 0; }
        .mk-badge { display: inline-block; padding: 2px 8px; border-radius: 999px; background: var(--beige); font-size: 12px; font-weight: 700; margin: 0 6px 6px 0; }
        .mk-amount { font-size: 28px; font-weight: 800; margin: 0; }
        .mk-table { width: 100%; border-collapse: collapse; font-size: 14px; }
        .mk-table td, .mk-table th { padding: 6px 0; text-align: left; border-bottom: 1px solid var(--border-light); }
        .mk-table td:last-child, .mk-table th:last-child { text-align: right; }
        .mk-table tr.mk-total td { font-weight: 800; border-bottom: 0; }
        .mk-photos { display: flex; gap: 8px; flex-wrap: wrap; }
        .mk-photos img { width: 96px; height: 96px; object-fit: cover; border-radius: 10px; display: block; }
        .mk-root input:focus-visible, .mk-root button:focus-visible, .mk-root a:focus-visible, .mk-root textarea:focus-visible, .mk-root select:focus-visible { outline: 2px solid var(--orange); outline-offset: 2px; }
        @media (max-width: 560px) { .mk-pair { grid-template-columns: 1fr; gap: 0; } .mk-primary { width: 100%; } }
      `}</style>
    </>
  )
}
