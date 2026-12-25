import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router'
import Loading from '../../components/Loading'
import { dateTime, normalizePhone, number, rupiah } from '../../lib/format'
import { choices, period, planName, price, type Choice } from '../../lib/plan'
import { useSession } from '../../lib/session'
import { supabase } from '../../lib/supabase'
import { savedInk } from '../masuk/inks'
import Password from '../masuk/Password'
import Shell from '../masuk/Shell'

type Method = 'qris' | 'transfer'
type Receipt = { id: number; plan: Choice['plan']; members: number; amount: number; method: Method; created_at: string; business: string }
type Details = { owner: string; business: string; phone: string }
const methods: Record<Method, string> = { qris: 'QRIS', transfer: 'Transfer bank' }
const offline = 'Belum tersambung. Periksa koneksi internet, lalu coba lagi.'

function explain(error: { code?: string; status?: number }) {
  if (error.code === 'user_already_exists' || error.code === 'email_exists') return 'Email ini sudah terdaftar. Masuk saja dengan akun itu.'
  if (error.code === 'weak_password') return 'Password ini terlalu mudah ditebak. Pakai yang lebih panjang.'
  if (error.code === 'email_address_invalid' || error.code === 'validation_failed') return 'Email ini tidak bisa dipakai. Coba email lain.'
  if (error.code === 'signup_disabled' || error.code === 'email_provider_disabled') return 'Pendaftaran sedang ditutup.'
  if (error.status === 429) return 'Terlalu banyak percobaan. Tunggu beberapa menit, lalu coba lagi.'
  return offline
}
const validPhone = (value: string) => /^628\d{8,12}$/.test(normalizePhone(value))
/** What was filled in before paying is kept with the account, so it survives a refresh. The database checks it again. */
function readDetails(saved: Record<string, unknown> = {}): Details {
  const text = (key: string) => typeof saved[key] === 'string' ? saved[key] : ''
  return { owner: text('owner'), business: text('business'), phone: text('phone') }
}
const complete = ({ owner, business, phone }: Details) => owner.trim() !== '' && business.trim() !== '' && business.trim().length <= 28 && validPhone(phone)

/** Sign-up in three steps: the account, a simulated payment, the receipt. The business exists only after the payment. */
export default function Daftar() {
  const session = useSession(), user = session?.user.id, [query, setQuery] = useSearchParams()
  const [state, setState] = useState<{ open: boolean; has_business: boolean; admin: boolean }>()
  const [theme, setTheme] = useState(savedInk), [typed, setTyped] = useState<string>()
  const [method, setMethod] = useState<Method>('qris'), [editing, setEditing] = useState(false)
  const [receipt, setReceipt] = useState<Receipt>()
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [valid, setValid] = useState(false)

  const load = useCallback(async () => {
    setError('')
    const result = await supabase.rpc('signup_state')
    if (result.error) setError(offline)
    else setState(result.data)
  }, [])
  // Asked again when someone signs in or out: the answer depends on the account.
  useEffect(() => { if (session !== undefined) { setState(undefined); void load() } }, [user, session === undefined, load])

  const choice = choices.find(c => c.plan === query.get('paket') && (c.plan === 'perkenalan' || c.members === Number(query.get('member')))) ?? choices[1]!
  const details = readDetails(session?.user.user_metadata), paying = Boolean(session) && complete(details) && !editing
  const shell = { long: true, theme, onTheme: setTheme, touched: true, business: receipt?.business ?? typed ?? details.business }

  if (receipt) return (
    <Shell {...shell} title="Pembayaran berhasil" earned={3}>
      <div className="masuk-stack">
        <dl className="masuk-rows" role="status">
          <div><dt>Nomor pembayaran</dt><dd>{receipt.id}</dd></div>
          <div><dt>Bisnis</dt><dd>{receipt.business}</dd></div>
          <div><dt>Paket</dt><dd>{planName(receipt)}, {number(receipt.members)} member</dd></div>
          <div><dt>Cara bayar</dt><dd>{methods[receipt.method]}</dd></div>
          <div><dt>Waktu</dt><dd>{dateTime(receipt.created_at)}</dd></div>
          <div className="total"><dt>Total</dt><dd>{rupiah(receipt.amount)}</dd></div>
        </dl>
        <p className="masuk-simulated">Simulasi, tidak ada uang yang ditagih.</p>
        <Link className="btn primary" to="/dashboard">Buka dashboard</Link>
      </div>
    </Shell>
  )
  if (session && state?.admin) return <Navigate to="/admin" replace />
  if (session && state?.has_business) return <Navigate to="/dashboard" replace />
  if (!state) return (
    <Shell {...shell} title="Buat akun bisnis" earned={0}>
      <div className="masuk-stack">{error ? <><p className="masuk-note" role="status">{error}</p><button className="btn primary" onClick={() => void load()}>Coba lagi</button></> : <Loading inside />}</div>
    </Shell>
  )
  if (!state.open) return (
    <Shell {...shell} title="Pendaftaran ditutup" earned={0}>
      <div className="masuk-stack"><p className="masuk-note">Saat ini Stampin belum menerima bisnis baru. Kalau sudah punya akun, kamu tetap bisa masuk.</p>
        {session ? <button className="btn primary" onClick={() => void supabase.auth.signOut({ scope: 'local' })}>Pakai akun lain</button> : <Link className="btn primary" to="/masuk">Ke halaman masuk</Link>}</div>
    </Shell>
  )

  async function saveAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const form = new FormData(event.currentTarget), text = (name: string) => String(form.get(name)).trim()
    const data: Details = { owner: text('owner'), business: text('business'), phone: normalizePhone(text('phone')) }
    if (!data.owner || !data.business) return setError('Isi nama kamu dan nama bisnis.')
    if (!validPhone(data.phone)) return setError('Masukkan nomor WhatsApp Indonesia yang valid.')
    setBusy(true)
    setError('')
    if (session) {
      const result = await supabase.auth.updateUser({ data })
      if (result.error) setError(explain(result.error))
      else setEditing(false)
    } else {
      const result = await supabase.auth.signUp({ email: text('email'), password: String(form.get('password')), options: { data } })
      if (result.error) setError(explain(result.error))
      // Only when email confirmation is still on in Supabase.
      else if (!result.data.session) setError('Akun belum bisa langsung dipakai. Hubungi tim Stampin.')
    }
    setBusy(false)
  }
  async function pay(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    // Paying again after a lost answer is safe: the database returns the first receipt.
    const result = await supabase.rpc('open_business', { p_plan: choice.plan, p_members: choice.members, p_method: method,
      p_owner: details.owner, p_name: details.business, p_phone: details.phone, p_theme: theme })
    // P0001 is raised by private.fail, so its text is written for people.
    if (result.error) setError(result.error.code === 'P0001' ? result.error.message : offline)
    else if (result.data) setReceipt(result.data)
    else void load() // the account already has a business without a payment, such as the demo account
    setBusy(false)
  }

  if (paying) return (
    <Shell {...shell} title="Selesaikan pembayaran" earned={2} onBack={() => { if (!busy) { setError(''); setEditing(true) } }}>
      <form key="pay" onSubmit={pay}>
        <label className="field">Paket
          <select value={choices.indexOf(choice)} disabled={busy} onChange={e => {
            const next = choices[Number(e.target.value)]!
            setQuery({ paket: next.plan, member: String(next.members) }, { replace: true })
          }}>{choices.map((c, i) => <option key={i} value={i}>{planName(c)}, {number(c.members)} member</option>)}</select></label>
        <fieldset className="masuk-ways" disabled={busy}><legend>Cara bayar</legend>
          {(Object.keys(methods) as Method[]).map(way => <label key={way}><input type="radio" name="method" checked={method === way} onChange={() => setMethod(way)} />{methods[way]}</label>)}</fieldset>
        <dl className="masuk-rows">
          <div><dt>Bisnis</dt><dd>{details.business}</dd></div>
          <div className="total"><dt>Total {period(choice)}</dt><dd>{rupiah(price(choice))}</dd></div>
        </dl>
        <p className="masuk-error" role="alert">{error}</p>
        <button className="btn primary" disabled={busy}>{busy ? 'Memproses…' : 'Bayar (simulasi)'}</button>
      </form>
    </Shell>
  )
  return (
    <Shell {...shell} title={session ? 'Data bisnismu' : 'Buat akun bisnis'} earned={valid ? 1 : 0}>
      <form key={session ? 'details' : 'account'} onSubmit={saveAccount} onInput={e => setValid(e.currentTarget.checkValidity())}>
        <div className="masuk-pair">
          <label className="field">Nama kamu<input name="owner" autoComplete="name" required maxLength={60} defaultValue={details.owner} /></label>
          <label className="field">Nama bisnis<input name="business" autoComplete="organization" required maxLength={28} defaultValue={details.business} onChange={e => setTyped(e.target.value)} /></label>
        </div>
        <label className="field">Nomor WhatsApp bisnis<input name="phone" type="tel" inputMode="tel" autoComplete="tel" required placeholder="0812 3456 7890" defaultValue={details.phone} /></label>
        {!session && <>
          <label className="field">Email<input name="email" type="email" autoComplete="username" required placeholder="nama@bisnis.com" /></label>
          <Password autoComplete="new-password" minLength={8} invalid={false} />
          <p className="masuk-note">Password minimal 8 karakter. Ini demo lomba, jadi jangan pakai password yang kamu gunakan di tempat lain.</p>
        </>}
        <p className="masuk-error" role="alert">{error}</p>
        <button className="btn primary" disabled={busy}>{busy ? 'Memproses…' : 'Lanjut ke pembayaran'}</button>
        {!session && <p className="masuk-other">Sudah punya akun? <Link className="masuk-link" to="/masuk">Masuk</Link></p>}
        {session && <p className="masuk-other">Bukan akunmu? <button className="masuk-link" type="button" disabled={busy}
          onClick={() => { setError(''); setTyped(undefined); setEditing(false); void supabase.auth.signOut({ scope: 'local' }) }}>Keluar</button></p>}
      </form>
    </Shell>
  )
}
