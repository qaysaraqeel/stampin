import { useEffect, useState, type FormEvent } from 'react'
import { Link, Navigate } from 'react-router'
import { still } from '../../components/intro'
import { useSession } from '../../lib/session'
import { supabase } from '../../lib/supabase'
import { savedInk } from './inks'
import Password from './Password'
import Shell from './Shell'

function explain(error: { code?: string; status?: number }) {
  if (error.code === 'invalid_credentials') return 'Email atau password salah.'
  if (error.status === 429) return 'Terlalu banyak percobaan. Tunggu sebentar, lalu coba lagi.'
  return 'Belum bisa masuk. Periksa koneksi internet, lalu coba lagi.'
}

/** Signing in works like a visit: the card gets a stamp for the email, one for the password, and a gold one when the dashboard opens. */
export default function Masuk() {
  const session = useSession()
  const [theme, setTheme] = useState(savedInk)
  const [valid, setValid] = useState({ email: false, password: false }), [email, setEmail] = useState('')
  const [mode, setMode] = useState<'login' | 'forgot' | 'sent' | 'back'>('login') // back: the login form again, after 'forgot'
  const [stage, setStage] = useState<'idle' | 'sending' | 'open' | 'done'>('idle')
  const [touched, setTouched] = useState(false)
  const [error, setError] = useState('')
  const busy = stage !== 'idle'

  useEffect(() => {
    if (stage !== 'open') return
    const timer = setTimeout(() => setStage('done'), still() ? 0 : 1000)
    return () => clearTimeout(timer)
  }, [stage])

  // Someone who is already signed in goes straight on; after signing in here, the last stamp is shown first.
  if (session && (stage === 'idle' || stage === 'done')) return <Navigate to="/dashboard" replace />

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const form = new FormData(event.currentTarget)
    setStage('sending')
    setError('')
    void import('../dashboard/Dashboard') // ready by the time the card is full
    const result = await supabase.auth.signInWithPassword({ email: String(form.get('email')).trim(), password: String(form.get('password')) })
    if (result.error) setError(explain(result.error))
    setStage(result.error ? 'idle' : 'open')
  }
  function change(event: FormEvent<HTMLFormElement>) {
    const input = event.target as HTMLInputElement
    setValid(old => ({ ...old, [input.name]: input.value !== '' && input.validity.valid }))
    if (input.name === 'email') setEmail(input.value)
  }
  function turnTo(next: typeof mode) {
    setMode(next)
    setError('')
    setValid(old => ({ ...old, password: false })) // the password field starts empty again
  }
  const opened = stage === 'open' || stage === 'done', forgot = mode === 'forgot' || mode === 'sent'
  const earned = opened ? 3 : Number(valid.email) + Number(valid.password)

  return (
    <Shell torn={opened} title={forgot ? 'Lupa password?' : 'Masuk ke dashboard'} theme={theme} onTheme={setTheme} earned={earned} touched={touched}>
        {forgot
          ? <form key="forgot" onSubmit={e => { e.preventDefault(); setMode('sent') }} onFocus={() => setTouched(true)} onInput={change}>
              <label className="field">Email<input name="email" type="email" autoComplete="username" required autoFocus placeholder="nama@bisnis.com" defaultValue={email} readOnly={mode === 'sent'} /></label>
              <p className="masuk-sent" role="status">{mode === 'sent' && 'Ini simulasi, jadi email tidak dikirim. Untuk masuk ke demo ini, minta password ke tim Stampin.'}</p>
              {mode === 'forgot' && <button className="btn primary">Kirim link reset</button>}
              <button className="masuk-link" type="button" onClick={() => turnTo('back')}>Kembali ke login</button>
            </form>
          : <form key="login" onSubmit={submit} onFocus={() => setTouched(true)} onInput={change}>
              <label className="field">Email<input name="email" type="email" autoComplete="username" required autoFocus={mode === 'back'} placeholder="nama@bisnis.com" defaultValue={email} aria-invalid={error !== ''} /></label>
              <Password autoComplete="current-password" invalid={error !== ''} />
              <button className="masuk-link masuk-forgot" type="button" disabled={busy} onClick={() => turnTo('forgot')}>Lupa password?</button>
              <p className="masuk-error" role="alert">{error}</p>
              <button className="btn primary" disabled={busy}>{stage === 'sending' ? 'Memproses…' : 'Masuk'}</button>
              <p className="masuk-other">Belum punya akun? <Link className="masuk-link" to="/daftar">Daftar</Link></p>
            </form>}
    </Shell>
  )
}
