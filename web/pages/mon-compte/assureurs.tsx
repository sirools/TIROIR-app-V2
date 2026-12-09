// Partage avec un assureur, côté assuré (docs/PLAN-API-ASSUREURS.md, § 5).
//
// L'assuré choisit un assureur partenaire, les collections partagées (une
// par une), donne son accord explicite, puis voit chaque accès de
// l'assureur et les rapports de sinistre créés. Il coupe l'accès quand il
// veut : l'API relit le consentement à chaque requête. Tutoiement.
import Head from 'next/head'
import Link from 'next/link'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import type { GetServerSideProps } from 'next'
import HeaderApp from '../../components/layout/HeaderApp'
import FooterTiroirWeb from '../../components/layout/FooterTiroirWeb'
import { serverSupabase } from '../../lib/supabase'
import { asLocale, localePrefix } from '../../lib/localeRouting'
import { fill, intlLocale } from '../../locales'
import { useAssureursCompteCopy, type AssureursCompteCopy } from '../../locales/assureursCompte'
import type { AccountConsent, AccountLog, AccountView } from '../../lib/insurersAccount'
import s from '../../components/insurers/account.module.css'

type Editing = { mode: 'new' } | { mode: 'edit'; consent: AccountConsent } | null
type ErrorKey = keyof AssureursCompteCopy['erreurs']

export default function MesAssureurs() {
  const { t, locale } = useAssureursCompteCopy()
  const [view, setView] = useState<AccountView | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [editing, setEditing] = useState<Editing>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/mon-compte/assureurs')
      if (!res.ok) throw new Error(String(res.status))
      setView(await res.json())
      setLoadError(false)
    } catch {
      setLoadError(true)
    }
  }, [])
  useEffect(() => { load() }, [load])

  const date = (iso: string) => new Date(iso).toLocaleDateString(intlLocale(locale), { day: 'numeric', month: 'long', year: 'numeric' })

  return (
    <>
      <Head><title>{t.meta.title}</title><meta name="robots" content="noindex" /></Head>
      <HeaderApp />
      <main className={`section ${s.page}`}>
        <div className={s.wrap}>
          <Link href="/mon-compte" className={s.back}>← {t.retour}</Link>
          <h1 className={s.title}>{t.titre}</h1>
          <p className={s.intro}>{t.intro}</p>

          {notice && <p className={s.notice} role="status">{notice}</p>}
          {loadError && <p className={s.error} role="alert">{t.erreurs.generique}</p>}
          {!view && !loadError && <p className={s.muted}>…</p>}

          {view && !editing && (
            <>
              {view.consents.length === 0 && <p className={s.empty}>{t.vide}</p>}
              {view.consents.map(c => (
                <ConsentCard
                  key={c.id}
                  consent={c}
                  view={view}
                  date={date}
                  onEdit={() => { setNotice(null); setEditing({ mode: 'edit', consent: c }) }}
                  onRevoked={name => { setNotice(fill(t.couper.fait, { insurer: name })); load() }}
                />
              ))}
              {view.partners.some(p => !view.consents.some(c => c.insurer_id === p.id)) ? (
                <button type="button" className={s.primary} onClick={() => { setNotice(null); setEditing({ mode: 'new' }) }}>
                  {t.ajouter}
                </button>
              ) : view.partners.length === 0 && <p className={s.muted}>{t.aucunPartenaire}</p>}
            </>
          )}

          {view && editing && (
            <ConsentForm
              view={view}
              editing={editing}
              onCancel={() => setEditing(null)}
              onDone={() => { setEditing(null); load() }}
            />
          )}
        </div>
      </main>
      <FooterTiroirWeb />
    </>
  )
}

function ConsentCard({ consent, view, date, onEdit, onRevoked }: {
  consent: AccountConsent
  view: AccountView
  date: (iso: string) => string
  onEdit: () => void
  onRevoked: (insurer: string) => void
}) {
  const { t, locale } = useAssureursCompteCopy()
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const [log, setLog] = useState<AccountLog[]>(consent.log)
  const [more, setMore] = useState(consent.log.length >= 20)
  const names = consent.collection_ids
    .map(id => view.collections.find(c => c.id === id)?.name)
    .filter((n): n is string => !!n)
  const time = (iso: string) => new Date(iso).toLocaleString(intlLocale(locale), {
    day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
  })

  async function revoke() {
    setBusy(true); setError(false)
    const res = await fetch(`/api/mon-compte/assureurs/${consent.id}/revoke`, { method: 'POST' }).catch(() => null)
    setBusy(false)
    if (res?.ok) onRevoked(consent.insurer_name)
    else setError(true)
  }

  async function loadMore() {
    const last = log[log.length - 1]
    if (!last) return
    const res = await fetch(`/api/mon-compte/assureurs/${consent.id}/log?before=${encodeURIComponent(last.created_at)}`).catch(() => null)
    const body = res?.ok ? await res.json() : null
    if (!body) return setError(true)
    setLog(l => [...l, ...body.log])
    setMore(body.log.length >= 20)
  }

  const logLabel = (entry: AccountLog) => {
    const text = fill(t.journal[entry.action], { n: entry.object_count ?? 0 })
    return entry.status_code === 403 ? `${text} (${t.journal.refuse})` : text
  }

  return (
    <section className={s.card} aria-labelledby={`assureur-${consent.id}`}>
      <div className={s.cardHead}>
        <div>
          <h2 id={`assureur-${consent.id}`} className={s.cardTitle}>{consent.insurer_name}</h2>
          <p className={s.muted}>
            {fill(t.carte.depuis, { date: date(consent.granted_at) })}
            {consent.policy_ref && <> · {fill(t.carte.contrat, { ref: consent.policy_ref })}</>}
          </p>
        </div>
        <div className={s.actions}>
          <button type="button" className={s.ghost} onClick={onEdit}>{t.carte.modifier}</button>
          <button type="button" className={s.danger} onClick={() => setConfirming(true)}>{t.carte.couper}</button>
        </div>
      </div>

      {confirming && (
        <div className={s.confirm} role="alertdialog" aria-labelledby={`couper-${consent.id}`}>
          <p id={`couper-${consent.id}`}>{fill(t.couper.question, { insurer: consent.insurer_name })}</p>
          <div className={s.actions}>
            <button type="button" className={s.dangerSolid} disabled={busy} onClick={revoke}>{busy ? '…' : t.couper.oui}</button>
            <button type="button" className={s.ghost} onClick={() => setConfirming(false)}>{t.form.annuler}</button>
          </div>
        </div>
      )}
      {error && <p className={s.error} role="alert">{t.erreurs.generique}</p>}

      <h3 className={s.sub}>{t.carte.collections}</h3>
      <ul className={s.tags}>
        {names.map(n => <li key={n}>{n}</li>)}
        {consent.include_unfiled && <li>{t.carte.sansCollection}</li>}
        {!names.length && !consent.include_unfiled && <li className={s.muted}>{t.carte.aucuneCollection}</li>}
      </ul>
      {consent.share_purchase_prices && <p className={s.muted}>✓ {t.carte.prixAchat}</p>}

      <h3 className={s.sub}>{t.carte.rapports}</h3>
      {consent.claims.length === 0 ? <p className={s.muted}>{t.rapports.vide}</p> : (
        <ul className={s.list}>
          {consent.claims.map(c => (
            <li key={c.id}>
              <span>{fill(t.rapports.ligne, { type: t.rapports.types[c.loss_type], date: date(c.loss_date), n: c.object_count })}</span>
              <a href={`/api/mon-compte/assureurs/claims/${c.id}`} className={s.link}>{t.rapports.pdf}</a>
            </li>
          ))}
        </ul>
      )}

      <h3 className={s.sub}>{t.carte.journal}</h3>
      {log.length === 0 ? <p className={s.muted}>{t.journal.vide}</p> : (
        <ul className={s.list}>
          {log.map(entry => (
            <li key={entry.id}>
              <span><time dateTime={entry.created_at} className={s.time}>{time(entry.created_at)}</time> {consent.insurer_name} {logLabel(entry)}</span>
            </li>
          ))}
        </ul>
      )}
      {more && <button type="button" className={s.linkButton} onClick={loadMore}>{t.journal.plus}</button>}
    </section>
  )
}

function ConsentForm({ view, editing, onCancel, onDone }: {
  view: AccountView
  editing: NonNullable<Editing>
  onCancel: () => void
  onDone: () => void
}) {
  const { t } = useAssureursCompteCopy()
  const current = editing.mode === 'edit' ? editing.consent : null
  const available = view.partners.filter(p => current ? p.id === current.insurer_id : !view.consents.some(c => c.insurer_id === p.id))
  const [insurerId, setInsurerId] = useState(current?.insurer_id ?? (available.length === 1 ? available[0].id : ''))
  const [name, setName] = useState(current?.display_name ?? view.defaultName)
  const [ref, setRef] = useState(current?.policy_ref ?? '')
  const [ids, setIds] = useState<string[]>(current?.collection_ids ?? [])
  const [unfiled, setUnfiled] = useState(current?.include_unfiled ?? false)
  const [prices, setPrices] = useState(current?.share_purchase_prices ?? false)
  const [accepted, setAccepted] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<ErrorKey | null>(null)

  const insurerName = (current?.insurer_name ?? available.find(p => p.id === insurerId)?.name) || '…'
  const widening = !current
    || ids.some(id => !current.collection_ids.includes(id))
    || (unfiled && !current.include_unfiled)
    || (prices && !current.share_purchase_prices)
  const toggle = (id: string) => setIds(list => (list.includes(id) ? list.filter(x => x !== id) : [...list, id]))

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (!current && !insurerId) return setError('assureurRequis')
    if (!name.trim()) return setError('nomRequis')
    if (!ids.length && !unfiled) return setError('collectionsRequises')
    if (widening && !accepted) return setError('accordRequis')
    setBusy(true)
    const res = await fetch(current ? `/api/mon-compte/assureurs/${current.id}` : '/api/mon-compte/assureurs', {
      method: current ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        insurer_id: insurerId, display_name: name, policy_ref: ref, collection_ids: ids,
        include_unfiled: unfiled, share_purchase_prices: prices, accepted: widening ? accepted : false,
      }),
    }).catch(() => null)
    setBusy(false)
    if (res?.ok) return onDone()
    const body = await res?.json().catch(() => null)
    setError(body?.error && body.error in t.erreurs ? body.error : 'generique')
  }

  return (
    <form className={s.card} onSubmit={submit} noValidate>
      <h2 className={s.cardTitle}>{current ? fill(t.form.titreModifier, { insurer: current.insurer_name }) : t.form.titreNouveau}</h2>

      {!current && (
        <div className={s.field}>
          <label htmlFor="assureur">{t.form.assureur}</label>
          <select id="assureur" value={insurerId} onChange={e => setInsurerId(e.target.value)}>
            <option value="" disabled>{t.form.choisir}</option>
            {available.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
      )}

      <div className={s.field}>
        <label htmlFor="nom">{t.form.nom}</label>
        <input id="nom" type="text" value={name} maxLength={120} onChange={e => setName(e.target.value)} aria-describedby="nom-aide" />
        <span id="nom-aide" className={s.help}>{t.form.nomAide}</span>
      </div>

      <div className={s.field}>
        <label htmlFor="contrat">{t.form.contrat} <span className={s.muted}>({t.form.facultatif})</span></label>
        <input id="contrat" type="text" value={ref} maxLength={80} onChange={e => setRef(e.target.value)} />
      </div>

      <fieldset className={s.fieldset}>
        <legend>{t.form.collections}</legend>
        <p className={s.help}>{t.form.collectionsAide}</p>
        {view.collections.length === 0 && !view.hasUnfiled && <p className={s.muted}>{t.form.aucuneCollection}</p>}
        {view.collections.map(c => (
          <label key={c.id} className={s.check}>
            <input type="checkbox" checked={ids.includes(c.id)} onChange={() => toggle(c.id)} />
            {c.name}
          </label>
        ))}
        {(view.hasUnfiled || unfiled) && (
          <label className={s.check}>
            <input type="checkbox" checked={unfiled} onChange={e => setUnfiled(e.target.checked)} />
            {t.form.sansCollection}
          </label>
        )}
        <label className={`${s.check} ${s.option}`}>
          <input type="checkbox" checked={prices} onChange={e => setPrices(e.target.checked)} />
          {t.form.prixAchat}
        </label>
      </fieldset>

      {widening && (
        <div className={s.recap}>
          <h3 className={s.sub}>{fill(t.form.recapTitre, { insurer: insurerName })}</h3>
          {current && <p>{t.form.elargissement}</p>}
          <ul>{t.form.recap.map(line => <li key={line}>{fill(line, { insurer: insurerName })}</li>)}</ul>
          <label className={s.check}>
            <input type="checkbox" checked={accepted} onChange={e => setAccepted(e.target.checked)} />
            <strong>{fill(t.form.accord, { insurer: insurerName })}</strong>
          </label>
        </div>
      )}

      {error && <p className={s.error} role="alert">{t.erreurs[error]}</p>}

      <div className={s.actions}>
        <button type="submit" className={s.primary} disabled={busy}>{busy ? '…' : current ? t.form.enregistrer : t.form.valider}</button>
        <button type="button" className={s.ghost} onClick={onCancel}>{t.form.annuler}</button>
      </div>
    </form>
  )
}

export const getServerSideProps: GetServerSideProps = async (ctx) => {
  ctx.res.setHeader('Cache-Control', 'private, no-store')
  const { data: { user } } = await serverSupabase(ctx).auth.getUser()
  if (!user) {
    const prefix = localePrefix(asLocale(ctx.locale))
    return { redirect: { destination: `${prefix}/login?next=${encodeURIComponent('/mon-compte/assureurs')}`, permanent: false } }
  }
  return { props: {} }
}
