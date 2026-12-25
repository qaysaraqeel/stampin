import { useState } from 'react'
import { FormDialog } from '../../components/Dialog'
import { useIntro } from '../../components/intro'
import { useAdmin } from '../../lib/admin'
import { number } from '../../lib/format'
import { LogList } from './Ringkasan'

export default function Pengaturan() {
  const { signup_open: open, max_businesses: most, businesses, log, act, toast } = useAdmin(), intro = useIntro()
  const [asking, setAsking] = useState<'signup' | 'samples' | null>(null), close = () => setAsking(null)
  const taken = businesses.filter(shop => !shop.sample).length
  return (
    <main className={intro}>
      <div className="hero"><div><h1>Pengaturan</h1><p>Atur pendaftaran dan bisnis contoh.</p></div></div>
      <section className="panel admin-settings">
        <div><div><h2>Pendaftaran bisnis <span className={open ? 'staff-status active' : 'staff-status pending'}>{open ? 'Dibuka' : 'Ditutup'}</span></h2>
          <small>{number(taken)} dari {number(most)} tempat terpakai. Bisnis contoh tidak dihitung.</small></div>
          <button type="button" className="btn primary" onClick={() => setAsking('signup')}>{open ? 'Tutup pendaftaran' : 'Buka pendaftaran'}</button></div>
        <div><div><h2>Bisnis contoh</h2><small>Tanggalnya dihitung dari saat terakhir disegarkan. Segarkan sebelum presentasi supaya angkanya terbaru.</small></div>
          <button type="button" className="btn" onClick={() => setAsking('samples')}>Segarkan</button></div>
      </section>
      <section className="panel"><div className="panel-head"><div><h2>Catatan tindakan</h2><small>50 tindakan Super Admin terakhir</small></div></div><LogList log={log} /></section>
      {asking === 'signup' && (
        <FormDialog title={open ? 'Tutup pendaftaran?' : 'Buka pendaftaran?'} submit={open ? 'Tutup' : 'Buka'} onClose={close} onSubmit={async () => { await act('signup', { open: !open }); toast(open ? 'Pendaftaran ditutup.' : 'Pendaftaran dibuka.') }}>
          <p className="modal-note">{open ? 'Bisnis baru tidak bisa mendaftar. Bisnis yang sudah ada tidak terpengaruh.' : 'Siapa pun yang membuka halaman daftar bisa membuat bisnis baru.'}</p>
        </FormDialog>
      )}
      {asking === 'samples' && (
        <FormDialog title="Segarkan bisnis contoh?" submit="Segarkan" onClose={close} onSubmit={async () => { await act('samples'); toast('Bisnis contoh disegarkan.') }}>
          <p className="modal-note">Lima bisnis contoh dibuat ulang seperti semula, termasuk yang sudah kamu ubah atau hapus. Akun login pemiliknya tetap tersambung. Bisnis asli dan Cumi Hitam Pak Kris tidak tersentuh.</p>
        </FormDialog>
      )}
    </main>
  )
}
