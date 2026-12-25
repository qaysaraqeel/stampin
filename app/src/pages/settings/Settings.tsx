import { useState, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { FormDialog, useSubmit } from '../../components/Dialog'
import Icon, { type IconName } from '../../components/Icon'
import { useDashboard } from '../../lib/dashboard'
import { date, initial, number, phone, rupiah } from '../../lib/format'
import { aiLeft, aiPack, messagesUsed, plan, planName, price, type Choice } from '../../lib/plan'
import { portalLink } from '../../lib/portal'
import { supabase } from '../../lib/supabase'
import type { Business as BusinessData } from '../../lib/types'
import UtilityBar from '../dashboard/UtilityBar'

const tabs = {
  business: ['Profil Bisnis', 'shop', Business], team: ['Kelola Tim', 'members', Team], whatsapp: ['WhatsApp & Notifikasi', 'whatsapp', WhatsApp],
  ai: ['Telegram & AI', 'telegram', Ai], account: ['Akun & Keamanan', 'shield', Account], plan: ['Paket & Penggunaan', 'program', Plan],
} satisfies Record<string, [string, IconName, () => ReactNode]>
type Tab = keyof typeof tabs

export default function Settings() {
  // The open tab lives in the page address state, so other pages can link straight to one.
  const wanted = (useLocation().state as { tab?: Tab } | null)?.tab, navigate = useNavigate()
  const tab = wanted && Object.hasOwn(tabs, wanted) ? wanted : 'business', Panel = tabs[tab][2]
  return (
    <main className="main" id="settings-page">
      <div className="hero"><div><h1>Settings</h1><p>Kelola bisnis, staf, notifikasi, dan akun.</p></div><UtilityBar /></div>
      <div className="settings-layout">
        <nav className="panel settings-nav" aria-label="Pengaturan bisnis">{(Object.keys(tabs) as Tab[]).map(key => (
          <button key={key} type="button" className="settings-tab" aria-pressed={key === tab} onClick={() => void navigate('/dashboard/settings', { state: { tab: key }, replace: true })}>
            <Icon name={tabs[key][1]} /><span>{tabs[key][0]}</span><Icon name="right" /></button>
        ))}</nav>
        <div className="settings-content"><section key={tab} className="panel settings-panel"><Panel /></section></div>
      </div>
    </main>
  )
}

function Form({ submit, onSubmit, children }: { submit: string; onSubmit: (form: FormData) => Promise<void>; children: ReactNode }) {
  const { busy, error, save } = useSubmit(onSubmit)
  return (
    <form onSubmit={save}>{children}
      <p className="form-error" role="alert" hidden={!error}>{error}</p>
      <div className="settings-actions"><button className="btn primary" type="submit" disabled={busy}>{busy ? 'Menyimpan…' : submit}</button></div>
    </form>
  )
}

const categories = ['Coffee shop', 'Restaurant', 'Bakery', 'Beverage shop', 'Other F&B']
function Business() {
  const { business, act, toast } = useDashboard()
  const [slug, setSlug] = useState(business.slug)
  return <>
    <div className="settings-heading"><h2>Profil Bisnis</h2></div>
    <Form submit="Simpan perubahan" onSubmit={async form => { await act('save_business', { p: Object.fromEntries(form) }); toast('Profil bisnis disimpan.') }}>
      <div className="settings-fields">
        <label className="field">Nama bisnis<input name="name" maxLength={28} required pattern=".*\S.*" defaultValue={business.name} /></label>
        <label className="field">Jenis bisnis<select name="category" className="select" defaultValue={business.category} required>{!business.category && <option value="">Pilih jenis bisnis</option>}{categories.map(name => <option key={name}>{name}</option>)}</select></label>
      </div>
      <label className="field">Alamat bisnis<textarea name="address" maxLength={200} rows={2} placeholder="Alamat bisnis" defaultValue={business.address} /></label>
      <label className="field">Nomor WhatsApp bisnis<input name="phone" type="tel" required placeholder="+62 812 0000 0000" defaultValue={phone(business.phone)} /></label>
      <label className="field">Nama di link pelanggan<input name="slug" pattern="[a-z0-9]+(-[a-z0-9]+)*" maxLength={40} required title="Huruf kecil, angka, dan tanda hubung" value={slug} onChange={e => setSlug(e.target.value)} /></label>
      <div className="portal-preview"><span>{portalLink(slug, '…').replace(/^https?:\/\//, '')}</span></div>
      <p className="settings-note">Contoh bentuk link. Setiap member punya link sendiri di Detail member. Link dan QR lama tetap berfungsi.</p>
    </Form>
  </>
}

const permissions: [feature: string, cashier: boolean][] = [
  ['Overview', true], ['Members', true], ['Scan kartu', true], ['Edit nama member', true], ['Ganti nomor, koreksi, pembatalan, hapus member', false],
  ['Loyalty Program', false], ['Activity', true], ['Export CSV', false], ['Analytics', false], ['Campaigns', false], ['Settings', false],
]
const staffStatus: Record<string, string> = { active: 'Aktif', pending: 'Undangan demo', disabled: 'Nonaktif' }
function Team() {
  const { staff, act, toast, switchOperator } = useDashboard(), navigate = useNavigate()
  const [inviting, setInviting] = useState(false), [busy, setBusy] = useState(false)
  async function toggle(id: number, status: string) {
    setBusy(true)
    try { await act('save_staff', { p: { id, status } }); toast('Status kasir diperbarui.') } catch (error) { toast((error as Error).message) }
    setBusy(false)
  }
  const yes = <span className="permission-yes" role="img" aria-label="Ya">✓</span>, no = <span className="permission-no" role="img" aria-label="Tidak">—</span>
  return <>
    <div className="settings-heading"><h2>Kelola Tim</h2><button className="btn primary" type="button" onClick={() => setInviting(true)}><Icon name="add" size={19} /> Tambah kasir</button></div>
    <div className="staff-list">{staff.map(person => (
      <div key={person.id} className="staff-row"><span className="member-avatar">{initial(person.name)}</span>
        <div className="staff-identity"><strong>{person.name}</strong><small>{person.email}</small></div>
        <span className="staff-role">{person.role === 'owner' ? 'Owner' : 'Kasir'}</span><span className={`staff-status ${person.status}`}>{staffStatus[person.status]}</span>
        <div className="staff-actions">{person.role === 'cashier' && <>
          <button type="button" className="text-btn" aria-label={`${person.status === 'active' ? 'Nonaktifkan' : 'Aktifkan'} ${person.name}`} disabled={busy} onClick={() => void toggle(person.id, person.status === 'active' ? 'disabled' : 'active')}>
            {person.status === 'active' ? 'Nonaktifkan' : person.status === 'pending' ? 'Aktifkan demo' : 'Aktifkan'}</button>
          {person.status === 'active' && <button type="button" className="btn staff-preview" aria-label={`Mode kasir sebagai ${person.name}`} onClick={() => { switchOperator(person); void navigate('/dashboard/overview') }}>Mode kasir</button>}
        </>}</div></div>
    ))}</div>
    <div className="settings-divider" /><h3 className="settings-subtitle">Hak akses</h3>
    <div className="permission-table"><table><thead><tr><th>Fitur</th><th>Owner</th><th>Kasir</th></tr></thead>
      <tbody>{permissions.map(([feature, cashier]) => <tr key={feature}><td>{feature}</td><td>{yes}</td><td>{cashier ? yes : no}</td></tr>)}</tbody></table></div>
    <p className="settings-note">Mode kasir memakai akun demo yang sama, belum login terpisah. Undangan disimulasikan dan email tidak dikirim.</p>
    {inviting && (
      <FormDialog title="Tambah kasir" submit="Undang kasir" onClose={() => setInviting(false)}
        onSubmit={async form => { await act('save_staff', { p: Object.fromEntries(form) }); toast('Undangan kasir dibuat (simulasi).') }}>
        <label className="field">Nama kasir<input name="name" required maxLength={40} autoComplete="off" /></label>
        <label className="field">Email kasir<input name="email" type="email" required maxLength={80} autoComplete="off" /></label>
        <p className="modal-note">Undangan disimulasikan; email tidak dikirim.</p>
      </FormDialog>
    )}
  </>
}

const alerts: [keyof BusinessData['notify'], string][] = [['new', 'Pendaftaran member'], ['stamp', 'Stamp berhasil ditambahkan'], ['unlock', 'Reward tercapai dan naik level'], ['reward', 'Reward berhasil ditukar']]
function WhatsApp() {
  const { business, messages, act, toast } = useDashboard()
  const [busy, setBusy] = useState(false), on = business.wa_connected
  async function connect() {
    setBusy(true)
    try { await act('save_business', { p: { wa_connected: !on } }); toast(on ? 'Koneksi demo diputuskan.' : 'Koneksi WhatsApp disimulasikan.') } catch (error) { toast((error as Error).message) }
    setBusy(false)
  }
  return <>
    <div className="settings-heading"><h2>WhatsApp &amp; Notifikasi</h2></div>
    <div className="wa-connection"><div className="wa-symbol"><Icon name="whatsapp" size={19} /></div>
      <div className="wa-info"><strong>WhatsApp Business</strong><small>{phone(business.phone)}</small><span className={on ? 'status' : 'status paused'}>{on ? 'Terhubung (demo)' : 'Belum terhubung'}</span></div>
      <button type="button" className="btn" disabled={busy} onClick={() => void connect()}>{on ? 'Putuskan demo' : 'Hubungkan demo'}</button></div>
    <p className="settings-note">Integrasi ini hanya simulasi. Tidak ada koneksi atau pesan WhatsApp nyata. Setiap notifikasi memakai 1 pesan dari kuota paket.</p>
    <div className="settings-divider" /><h3 className="settings-subtitle">Notifikasi pelanggan</h3>
    <Form submit="Simpan preferensi" onSubmit={async form => { await act('save_business', { p: { notify: Object.fromEntries(alerts.map(([key]) => [key, form.has(key)])) } }); toast('Preferensi notifikasi disimpan.') }}>
      {alerts.map(([key, label]) => <label key={key} className="setting-toggle-row"><span>{label}</span><input className="setting-switch" type="checkbox" name={key} defaultChecked={business.notify[key]} /><span className="switch-track" aria-hidden="true" /></label>)}
    </Form>
    <div className="settings-divider" /><h3 className="settings-subtitle">Aktivitas notifikasi demo</h3>
    <div className="wa-outbox">{messages.slice(0, 5).map(message => <div key={message.id} className="wa-log-row"><div><strong>{message.name}</strong><small>{message.type}</small></div><span className="staff-status active">Simulasi</span></div>)}</div>
    {!messages.length && <p className="settings-note">Belum ada notifikasi yang disimulasikan.</p>}
  </>
}

function Ai() {
  const { business, ai, telegram, operator, act, toast } = useDashboard()
  const [busy, setBusy] = useState(false), [link, setLink] = useState(''), on = business.ai_enabled
  async function run(name: string, args: Record<string, unknown>, done: string) {
    setBusy(true)
    try { await act(name, args); toast(done) } catch (error) { toast((error as Error).message) }
    setBusy(false)
  }
  async function connect() {
    setBusy(true)
    const { data, error } = await supabase.functions.invoke('telegram', { body: { action: 'link', operator: operator.id } })
    if (data?.url) setLink(data.url)
    else toast(error || !data?.error ? 'Telegram belum bisa dihubungi. Coba lagi.' : data.error)
    setBusy(false)
  }
  const save = (report: boolean, hour: number) => run('telegram_save', { p_report: report, p_hour: hour }, 'Laporan harian disimpan.')
  return <>
    <div className="settings-heading"><h2>Telegram &amp; AI</h2></div>
    <div className="wa-connection"><div className="wa-symbol"><Icon name="telegram" size={19} /></div>
      <div className="wa-info"><strong>Telegram</strong>{telegram.name && <small>{telegram.name}</small>}<span className={telegram.connected ? 'status' : 'status paused'}>{telegram.connected ? 'Terhubung' : 'Belum terhubung'}</span></div>
      {telegram.connected ? <button type="button" className="btn" disabled={busy} onClick={() => { setLink(''); void run('telegram_unlink', {}, 'Telegram diputuskan.') }}>Putuskan</button>
        : link ? <a className="btn primary" href={link} target="_blank" rel="noreferrer">Buka Telegram</a>
        : <button type="button" className="btn" disabled={busy} onClick={() => void connect()}>{busy ? 'Menyiapkan…' : 'Hubungkan'}</button>}</div>
    {!telegram.connected && link && <p className="settings-note">Tekan <strong>Start</strong> di Telegram, lalu kembali ke sini. Tautan berlaku 10 menit dan hanya sekali pakai. <button type="button" className="text-btn" disabled={busy} onClick={() => void connect()}>Buat tautan baru</button></p>}
    <div className="settings-divider" /><h3 className="settings-subtitle">Laporan harian</h3>
    <label className="setting-toggle-row"><span>Kirim laporan ke Telegram</span><input className="setting-switch" type="checkbox" checked={telegram.report} disabled={busy}
      onChange={() => void save(!telegram.report, telegram.hour)} /><span className="switch-track" aria-hidden="true" /></label>
    <label className="setting-toggle-row"><span>Jam laporan (WIB)</span><select className="select" value={telegram.hour} disabled={busy || !telegram.report} onChange={e => void save(true, Number(e.target.value))}>
      {Array.from({ length: 18 }, (_, i) => i + 6).map(hour => <option key={hour} value={hour}>{String(hour).padStart(2, '0')}.00</option>)}</select></label>
    <p className="settings-note">Gratis, sekali sehari. Laporan sebelum jam 12.00 berisi data kemarin.</p>
    <div className="settings-divider" /><h3 className="settings-subtitle">Izin AI</h3>
    <label className="setting-toggle-row"><span>Izinkan AI untuk draft pesan, saran laporan, dan pertanyaan di Telegram</span><input className="setting-switch" type="checkbox" checked={on} disabled={busy}
      onChange={() => void run('ai_permission', { p_enabled: !on }, on ? 'Fitur AI dimatikan.' : 'Fitur AI aktif.')} /><span className="switch-track" aria-hidden="true" /></label>
    <p className="settings-note">Yang dikirim ke Groq hanya nama dan jenis bisnis, isi campaign (nama, target, reward), angka ringkasan harian, dan pertanyaan yang kamu ketik di bot. Nama dan nomor pelanggan dari Stampin tidak ikut.</p>
    <div className="settings-divider" /><h3 className="settings-subtitle">Kredit AI</h3>
    <div className="plan-usage"><Usage label="Kredit bulan ini" used={ai.used} limit={ai.quota} note="1 draft atau 1 pertanyaan bebas di Telegram memakai 1 kredit. Laporan harian dan tombol bot gratis. Jatah diperbarui setiap tanggal 1." /></div>
    {business.plan === 'tumbuh' && <><div className="settings-divider" />
    <div className="plan-balance"><div><strong>{number(aiLeft(ai))} kredit</strong><small>Total tersisa, termasuk {number(ai.bought)} kredit tambahan yang tidak hangus.</small></div>
      <button type="button" className="btn" disabled={busy} onClick={() => void run('buy_ai_credits', {}, `${aiPack.credits} kredit AI ditambahkan dari saldo demo.`)}>Tambah {aiPack.credits} kredit · {rupiah(aiPack.price)}</button></div>
    <p className="settings-note">Dibayar dari saldo campaign, sekarang {rupiah(business.balance)}. Pembayaran di demo ini simulasi.</p></>}
  </>
}

function Account() {
  const { operator, act, toast } = useDashboard()
  const [changing, setChanging] = useState(false), [other, setOther] = useState(true)
  return <>
    <div className="settings-heading"><h2>Akun &amp; Keamanan</h2></div>
    <Form submit="Simpan profil" onSubmit={async form => { await act('save_staff', { p: { id: operator.id, name: form.get('name') } }); toast('Nama owner disimpan.') }}>
      <div className="settings-fields">
        <label className="field">Nama owner<input name="name" maxLength={40} required pattern=".*\S.*" autoComplete="off" defaultValue={operator.name} /></label>
        <label className="field">Email owner<input type="email" value={operator.email} readOnly aria-describedby="email-note" /></label>
      </div>
      <p className="settings-note" id="email-note">Email tidak bisa diubah di akun demo.</p>
    </Form>
    <div className="settings-divider" />
    <div className="settings-heading compact"><h3 className="settings-subtitle">Password</h3><button type="button" className="btn" onClick={() => setChanging(true)}>Ubah password</button></div>
    <small className="settings-note">Hanya simulasi. Password akun demo tidak berubah.</small>
    <div className="settings-divider" /><h3 className="settings-subtitle">Sesi login</h3>
    <div className="staff-list">
      <div className="staff-row"><span className="session-symbol"><Icon name="system" size={18} /></span><div className="staff-identity"><strong>Browser ini</strong><small>Sesi saat ini</small></div><span className="staff-status active">Aktif</span></div>
      {other && <div className="staff-row"><span className="session-symbol"><Icon name="system" size={18} /></span><div className="staff-identity"><strong>Perangkat lain</strong><small>Sesi contoh</small></div>
        <button type="button" className="text-btn" onClick={() => { setOther(false); toast('Sesi contoh diakhiri.') }}>Akhiri sesi demo</button></div>}
    </div>
    <p className="settings-note">Daftar sesi ilustrasi, bukan akses perangkat nyata.</p>
    {changing && (
      <FormDialog title="Ubah password" submit="Simpan simulasi" onClose={() => setChanging(false)}
        onSubmit={async form => {
          if (form.get('password') !== form.get('confirm')) throw new Error('Password contoh dan konfirmasinya harus sama.')
          toast('Simulasi berhasil; password tidak disimpan.')
        }}>
        <p className="modal-note">Gunakan password contoh, bukan password akun asli. Hanya validasi form demo; tidak disimpan.</p>
        <label className="field">Password contoh baru<input name="password" type="password" minLength={8} maxLength={80} autoComplete="off" required /></label>
        <label className="field">Konfirmasi password contoh<input name="confirm" type="password" minLength={8} maxLength={80} autoComplete="off" required /></label>
      </FormDialog>
    )}
  </>
}

function Usage({ label, used, limit, note }: { label: string; used: number; limit: number; note: string }) {
  return <div><div className="an-row-label"><span>{label}</span><strong>{number(used)} dari {number(limit)}</strong></div><div className="progress-track"><i style={{ width: `${Math.min(100, used / limit * 100)}%` }} /></div><small>{note}</small></div>
}
function Plan() {
  const { business, members, activities, messages, act, toast } = useDashboard()
  const used = messagesUsed(members, activities, messages, business.plan_start), over = used - plan.messages
  const choice: Choice = { plan: business.plan, members: business.member_limit }, intro = business.plan === 'perkenalan'
  return <>
    <div className="settings-heading"><h2>Paket &amp; Penggunaan</h2></div>
    <div className="wa-connection"><div className="wa-info"><strong>Paket {planName(choice)}</strong><small>{rupiah(price(choice))} {intro ? 'sekali bayar · berlaku sampai' : 'per bulan · diperpanjang'} {date(business.plan_renews)}</small></div><span className="status">Aktif</span></div>
    <p className="settings-note">Harga rencana. Tagihan dan pembayaran di halaman ini hanya simulasi.</p>
    <div className="settings-divider" /><h3 className="settings-subtitle">Penggunaan periode ini</h3>
    <div className="plan-usage">
      <Usage label="Member" used={members.length} limit={business.member_limit} note={intro ? 'Member baru ditolak setelah batas ini tercapai.' : `Tambahan ${plan.memberStep} member ${rupiah(plan.memberStepPrice)} per bulan.`} />
      {intro ? <small>Pesan OTP untuk verifikasi member sudah termasuk. Campaign tersedia di paket Tumbuh.</small> : <Usage label="Pesan WhatsApp untuk OTP dan notifikasi" used={used} limit={plan.messages} note={over > 0 ? `${number(over)} pesan di luar kuota, biaya tambahan ${rupiah(over * plan.messageCost)}.` : `Di luar kuota ${rupiah(plan.messageCost)} per pesan. Campaign tidak memakai kuota ini.`} />}
    </div>
    {!intro && <><div className="settings-divider" /><h3 className="settings-subtitle">Saldo campaign</h3>
    <div className="plan-balance"><div><strong>{rupiah(business.balance)}</strong><small>Cukup untuk {number(Math.floor(business.balance / plan.messageCost))} pesan, {rupiah(plan.messageCost)} per pesan.</small></div>
      <Form submit="Isi saldo demo" onSubmit={async form => {
        const amount = Number(form.get('amount'))
        await act('top_up_demo', { p_amount: amount })
        toast(`Saldo contoh bertambah ${rupiah(amount)}. Tidak ada pembayaran nyata.`)
      }}><select className="select" name="amount" aria-label="Nominal isi saldo">{[100_000, 250_000, 500_000].map(n => <option key={n} value={n}>{rupiah(n)}</option>)}</select></Form></div></>}
  </>
}
