// Cadre des pages de l'espace étudiant : en-tête au logo de Tiroir, contenu
// centré, couleurs des jetons de design seulement (design/tokens.json).
import Head from 'next/head'
import type { ReactNode } from 'react'

export default function StudentShell({ title, eyebrow, aside, children }: {
  title: string
  eyebrow?: string
  aside?: ReactNode
  children: ReactNode
}) {
  return (
    <>
      <Head>
        <title>{title}</title>
        <meta name="robots" content="noindex, nofollow" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </Head>
      <div className="page">
        <header className="top">
          <a href="/etudiants" className="brand" aria-label="Tiroir — espace étudiant">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo-tiroir.svg" alt="" width={34} height={34} />
            <span className="name">Tiroir</span>
            {eyebrow && <span className="eyebrow">{eyebrow}</span>}
          </a>
          {aside && <div className="aside">{aside}</div>}
        </header>
        <main className="main">{children}</main>
      </div>
      <style jsx>{`
        .page { min-height: 100vh; background: var(--beige); color: var(--ink); font-family: var(--font-body); }
        .top { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 14px 16px; max-width: 760px; margin: 0 auto; }
        .brand { display: flex; align-items: center; gap: 10px; text-decoration: none; color: var(--ink); min-width: 0; }
        .brand img { border-radius: 9px; flex-shrink: 0; }
        .name { font-weight: 800; font-size: 19px; }
        .eyebrow { font-size: 13px; font-weight: 700; color: var(--orange-700); background: var(--white); border: 1px solid var(--border); border-radius: 999px; padding: 3px 10px; white-space: nowrap; }
        .aside { font-size: 14px; }
        .main { max-width: 760px; margin: 0 auto; padding: 8px 16px 64px; }
      `}</style>
      <style jsx global>{`
        .st-card { background: var(--white); border-radius: var(--radius); box-shadow: var(--shadow); padding: 24px 20px; margin-bottom: 18px; }
        .st-card h1 { font-size: 24px; line-height: 1.25; margin: 0 0 10px; font-weight: 800; }
        .st-card h2 { font-size: 19px; margin: 0 0 10px; font-weight: 800; }
        .st-card p { line-height: 1.55; margin: 0 0 12px; color: var(--ink); }
        .st-muted { color: var(--muted) !important; font-size: 14px; }
        .st-label { display: block; font-weight: 700; font-size: 14px; margin: 14px 0 6px; }
        .st-input { width: 100%; box-sizing: border-box; font-size: 16px; padding: 12px 14px; border: 1px solid var(--border); border-radius: 12px; background: var(--white); color: var(--ink); }
        .st-input:focus { outline: 2px solid var(--orange); outline-offset: 1px; }
        textarea.st-input { min-height: 90px; resize: vertical; }
        .st-btn { display: inline-flex; align-items: center; justify-content: center; gap: 8px; width: 100%; padding: 13px 16px; margin-top: 16px; border: none; border-radius: 12px; background: var(--orange); color: var(--white); font-weight: 700; font-size: 16px; cursor: pointer; text-decoration: none; }
        .st-btn:disabled { opacity: 0.55; cursor: default; }
        .st-btn.secondary { background: var(--white); color: var(--ink); border: 1px solid var(--border); }
        .st-link { background: none; border: none; padding: 0; color: var(--orange-700); font-weight: 700; font-size: 14px; cursor: pointer; text-decoration: underline; }
        .st-error { background: var(--error-light); color: var(--error); border-radius: 12px; padding: 10px 14px; margin-top: 14px; font-size: 14px; line-height: 1.5; }
        .st-ok { background: var(--surface-subtle); color: var(--success); border: 1px solid var(--sage); border-radius: 12px; padding: 10px 14px; margin-top: 14px; font-size: 14px; line-height: 1.5; }
        .st-check { display: flex; gap: 10px; align-items: flex-start; margin-top: 16px; font-size: 14px; line-height: 1.45; }
        .st-check { cursor: pointer; }
        .st-check input { -webkit-appearance: auto; appearance: auto; position: static; opacity: 1; display: inline-block; margin: 2px 0 0; width: 18px; height: 18px; flex-shrink: 0; accent-color: var(--orange); }
        .st-code { text-transform: uppercase; letter-spacing: 0.04em; }
        .st-code::placeholder { text-transform: none; letter-spacing: normal; }
      `}</style>
    </>
  )
}
