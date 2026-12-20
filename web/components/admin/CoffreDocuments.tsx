// Section « Documents » de la page Financement : les pièces du dossier de
// crédit, chiffrées dans le navigateur avant l'envoi (lib/coffre.ts). La clé
// reste en mémoire le temps de la page ; fermer ou recharger la page referme
// le coffre. Aucune donnée personnelle dans ce code.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { coffreSlots, createCoffre, decryptFile, encryptFile, openCoffre, type CoffreHeader } from '../../lib/coffre'

type Doc = { id: string; slot: string; size: number; created_at: string }
type State = { installe: boolean; coffre: CoffreHeader | null; documents: Doc[] }

const mo = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} Ko` : `${(n / 1024 / 1024).toFixed(1)} Mo`)
const day = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })

async function api<T>(body?: Record<string, unknown>): Promise<T> {
  const r = await fetch('/api/admin/coffre', body
    ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
    : undefined)
  const data = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error((data as { error?: string }).error ?? String(r.status))
  return data as T
}

function save(name: string, type: string, bytes: Uint8Array) {
  const url = URL.createObjectURL(new Blob([bytes as unknown as BlobPart], { type: type || 'application/octet-stream' }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

export default function CoffreDocuments() {
  const [st, setSt] = useState<State | null>(null)
  const [key, setKey] = useState<CryptoKey | null>(null)
  const [phrase, setPhrase] = useState('')
  const [phrase2, setPhrase2] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const slots = useMemo(() => coffreSlots(), [])

  const load = useCallback(() => {
    api<State>().then(setSt).catch(() => setSt({ installe: false, coffre: null, documents: [] }))
  }, [])
  useEffect(load, [load])

  async function unlock(e: React.FormEvent) {
    e.preventDefault()
    if (!st) return
    setMsg(null)
    setBusy('ouverture')
    try {
      if (!st.coffre) {
        if (phrase.length < 12) { setMsg('Choisissez une phrase d’au moins 12 caractères.'); return }
        if (phrase !== phrase2) { setMsg('Les deux phrases ne sont pas identiques.'); return }
        const { header, key: k } = await createCoffre(phrase)
        await api({ action: 'creer', ...header })
        setKey(k)
        load()
      } else {
        const k = await openCoffre(phrase, st.coffre)
        if (!k) { setMsg('Phrase incorrecte.'); return }
        setKey(k)
      }
      setPhrase(''); setPhrase2('')
    } catch (err) {
      setMsg(`Échec : ${(err as Error).message}`)
    } finally {
      setBusy(null)
    }
  }

  async function upload(slot: string, files: FileList | null) {
    if (!key || !files?.length) return
    setMsg(null)
    for (const f of Array.from(files)) {
      setBusy(`Chiffrement de ${f.name}…`)
      try {
        const blob = await encryptFile(key, { name: f.name, type: f.type, bytes: new Uint8Array(await f.arrayBuffer()) })
        const { path, signedUrl } = await api<{ path: string; signedUrl: string }>({ action: 'depot', slot, size: blob.length })
        setBusy(`Envoi de ${f.name}…`)
        const put = await fetch(signedUrl, { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream', 'x-upsert': 'false' }, body: blob as unknown as BodyInit })
        if (!put.ok) throw new Error(`envoi ${put.status}`)
        await api({ action: 'enregistrer', slot, path, size: blob.length })
      } catch (err) {
        setMsg(`${f.name} : échec (${(err as Error).message})`)
      }
    }
    setBusy(null)
    load()
  }

  async function open(d: Doc) {
    if (!key) return
    setBusy('Déchiffrement…')
    try {
      const { url } = await api<{ url: string }>({ action: 'lien', id: d.id })
      const r = await fetch(url)
      if (!r.ok) throw new Error(`lecture ${r.status}`)
      const f = await decryptFile(key, new Uint8Array(await r.arrayBuffer()))
      save(f.name, f.type, f.bytes)
    } catch (err) {
      setMsg(`Impossible d’ouvrir ce document (${(err as Error).message}).`)
    } finally {
      setBusy(null)
    }
  }

  async function remove(d: Doc) {
    if (!window.confirm('Supprimer définitivement ce document ?')) return
    await api({ action: 'supprimer', id: d.id }).catch(() => setMsg('Suppression impossible.'))
    load()
  }

  async function all() {
    if (!st) return
    for (const d of st.documents) await open(d)
  }

  if (!st) return <section className="card"><h2>Documents</h2><p className="meta">Chargement…</p><style jsx>{css}</style></section>

  if (!st.installe) {
    return (
      <section className="card">
        <h2>Documents</h2>
        <p className="meta">Le coffre n’est pas encore installé dans la base : appliquer <code>supabase/drafts/coffre_fondateur.sql</code>.</p>
        <style jsx>{css}</style>
      </section>
    )
  }

  const bySlot = (id: string) => st.documents.filter(d => d.slot === id)
  const done = slots.filter(s => bySlot(s.id).length > 0).length
  const groups = [...new Set(slots.map(s => s.group))]

  return (
    <section className="card">
      <h2>Documents du dossier</h2>
      <p className="meta">
        Pièces justificatives pour le courtier et la banque. Chaque fichier est chiffré dans ce navigateur avant
        l’envoi : Tiroir ne stocke que des fichiers illisibles. Phrase secrète oubliée = documents perdus, sans
        aucun moyen de les récupérer.
      </p>

      {!key ? (
        <form onSubmit={unlock} className="unlock">
          <label>{st.coffre ? 'Phrase secrète' : 'Choisissez une phrase secrète (12 caractères au moins)'}
            <input id="coffre-phrase" type="password" autoComplete={st.coffre ? 'current-password' : 'new-password'} value={phrase} onChange={e => setPhrase(e.target.value)} />
          </label>
          {!st.coffre && (
            <label>Une seconde fois
              <input id="coffre-phrase-2" type="password" autoComplete="new-password" value={phrase2} onChange={e => setPhrase2(e.target.value)} />
            </label>
          )}
          <button type="submit" disabled={!!busy || !phrase}>{st.coffre ? 'Ouvrir le coffre' : 'Créer le coffre'}</button>
          {!st.coffre && <p className="meta">Enregistrez-la dans votre gestionnaire de mots de passe avant de continuer.</p>}
        </form>
      ) : (
        <>
          <div className="bar">
            <b>{done} / {slots.length} pièces déposées</b>
            <button type="button" className="ghost" disabled={!!busy || !st.documents.length} onClick={all}>Tout télécharger</button>
            <button type="button" className="ghost" onClick={() => setKey(null)}>Fermer le coffre</button>
          </div>
          {groups.map(g => (
            <div key={g}>
              <h3>{g}</h3>
              {slots.filter(s => s.group === g).map(s => {
                const docs = bySlot(s.id)
                return (
                  <div className={`slot ${docs.length ? 'ok' : ''}`} key={s.id}>
                    <div className="head">
                      <span>{docs.length ? '✓' : '○'} {s.label}{s.hint && <span className="meta"> · {s.hint}</span>}</span>
                      <label className="add">Ajouter
                        <input type="file" multiple hidden disabled={!!busy} onChange={e => { upload(s.id, e.target.files); e.target.value = '' }} />
                      </label>
                    </div>
                    {docs.map((d, i) => (
                      <div className="doc" key={d.id}>
                        <span className="meta">Pièce {docs.length - i} · {mo(d.size)} · {day(d.created_at)}</span>
                        <button type="button" className="link" disabled={!!busy} onClick={() => open(d)}>Télécharger</button>
                        <button type="button" className="link" disabled={!!busy} onClick={() => remove(d)}>Supprimer</button>
                      </div>
                    ))}
                  </div>
                )
              })}
            </div>
          ))}
        </>
      )}
      {busy && <p className="meta">{busy}</p>}
      {msg && <p className="alert">{msg}</p>}
      <style jsx>{css}</style>
    </section>
  )
}

const css = `
  .card { background: var(--white); border: 1px solid var(--border-light); border-radius: 12px; padding: 14px 16px; margin: 4px 0 12px; }
  h2 { font-size: 16px; margin: 0 0 6px; }
  h3 { font-size: 14px; margin: 16px 0 6px; }
  .meta { color: var(--muted); font-size: 13px; }
  .unlock { display: grid; gap: 8px; max-width: 420px; margin-top: 8px; }
  label { display: block; font-size: 13px; color: var(--muted); }
  input[type=password] { width: 100%; margin-top: 4px; min-height: 44px; padding: 8px 10px; border: 1.5px solid var(--border); border-radius: 8px; font: inherit; font-size: 16px; box-sizing: border-box; }
  button { min-height: 44px; padding: 0 16px; border-radius: 8px; border: 1.5px solid var(--ink); background: var(--ink); color: var(--white); font: inherit; font-weight: 700; cursor: pointer; }
  button.ghost { background: var(--white); color: var(--ink); border-color: var(--border); }
  button.link { min-height: 32px; padding: 0 8px; background: none; border: 0; color: var(--ink); text-decoration: underline; font-weight: 600; }
  button:disabled { opacity: .5; cursor: default; }
  .bar { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin: 10px 0; }
  .slot { border-top: 1px solid var(--border-light); padding: 8px 0; }
  .slot.ok .head > span:first-child { font-weight: 700; }
  .head { display: flex; justify-content: space-between; gap: 8px; align-items: center; flex-wrap: wrap; font-size: 14px; }
  .add { display: inline-flex; align-items: center; min-height: 36px; padding: 0 12px; border: 1.5px solid var(--border); border-radius: 8px; color: var(--ink); font-weight: 700; cursor: pointer; }
  .doc { display: flex; gap: 4px; align-items: center; flex-wrap: wrap; padding-left: 18px; }
  .alert { border-left: 3px solid var(--orange); padding-left: 8px; font-size: 14px; }
`
