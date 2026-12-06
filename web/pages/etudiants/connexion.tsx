// /etudiants/connexion — arrivée du lien de connexion de l'espace étudiant.
//
// Le lien porte un ?code= (PKCE) ou un fragment #access_token : seul le
// navigateur peut le transformer en session (même schéma que
// nouveau-mot-de-passe.tsx). Une fois la session posée en cookie, on charge
// l'atelier par une vraie navigation, pour que le serveur la voie.
import { useEffect, useState } from 'react'
import { useRouter } from 'next/router'
import StudentShell from '../../components/students/StudentShell'
import { supabase } from '../../lib/supabase'
import { useStudentsCopy } from '../../locales/students'

export default function StudentConnect() {
  const { t } = useStudentsCopy()
  const router = useRouter()
  const [invalid, setInvalid] = useState(false)

  useEffect(() => {
    if (!router.isReady) return
    let done = false
    const go = () => {
      if (done) return
      done = true
      window.location.replace('/etudiants/atelier')
    }

    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''))
    if (hash.get('error') || router.query.error) { setInvalid(true); return }

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session) go()
    })
    ;(async () => {
      const { data } = await supabase.auth.getSession()
      if (data.session) return go()
      const code = typeof router.query.code === 'string' ? router.query.code : null
      if (code) {
        const { error } = await supabase.auth.exchangeCodeForSession(code)
        if (!error) return go()
      }
      // Laisse au client le temps de poser une session venue du fragment.
      setTimeout(async () => {
        const { data: again } = await supabase.auth.getSession()
        if (again.session) go()
        else setInvalid(true)
      }, 1500)
    })()
    return () => subscription.unsubscribe()
  }, [router.isReady, router.query.code, router.query.error])

  return (
    <StudentShell title={t.metaTitle} eyebrow={t.entry.eyebrow}>
      <section className="st-card" aria-live="polite">
        {invalid ? (
          <>
            <p>{t.connect.invalid}</p>
            <a className="st-btn" href="/etudiants">{t.connect.back}</a>
          </>
        ) : (
          <p>{t.connect.opening}</p>
        )}
      </section>
    </StudentShell>
  )
}
