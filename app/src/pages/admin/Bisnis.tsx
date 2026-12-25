import { useState } from 'react'
import { Dialog, FormDialog } from '../../components/Dialog'
import Icon from '../../components/Icon'
import { useIntro } from '../../components/intro'
import Pagination from '../../components/Pagination'
import { isDemo, planOf, useAdmin, type Shop } from '../../lib/admin'
import { ago, date, initial, number, rupiah } from '../../lib/format'
import { choices, planName, price } from '../../lib/plan'
import { ShopCell, Status, Tag } from './parts'

const pageSize = 20
export default function Bisnis() {
  const { businesses } = useAdmin(), intro = useIntro()
  const [query, setQuery] = useState(''), [plan, setPlan] = useState('all'), [status, setStatus] = useState('all'), [wanted, setPage] = useState(1)
  const [openId, setOpenId] = useState<number | null>(null)
  const text = query.trim().toLowerCase()
  const list = businesses.filter(shop => (plan === 'all' || shop.plan === plan) && (status === 'all' || (status === 'sample' ? shop.sample : shop.status === status))
    && `${shop.name} ${shop.owner ?? ''} ${shop.email ?? ''}`.toLowerCase().includes(text))
  const pages = Math.max(1, Math.ceil(list.length / pageSize)), page = Math.min(wanted, pages), visible = list.slice((page - 1) * pageSize, page * pageSize)
  const opened = businesses.find(shop => shop.id === openId)
  const change = (set: (value: string) => void) => (event: { target: { value: string } }) => { set(event.target.value); setPage(1) }
  return (
    <main className={intro}>
      <div className="hero"><div><h1>Bisnis</h1><p>Kelola bisnis yang memakai Stampin. Data pelanggan mereka tidak ditampilkan di sini.</p></div></div>
      <section className="panel members-panel">
        <div className="members-toolbar">
          <h2>Daftar bisnis <span className="member-count">{number(businesses.length)}</span></h2>
          <div className="member-filters">
            <label className="member-search"><Icon name="search" size={16} /><input type="search" placeholder="Cari bisnis atau pemilik" aria-label="Cari bisnis" value={query} onChange={change(setQuery)} /></label>
            <select className="select" aria-label="Filter paket" value={plan} onChange={change(setPlan)}><option value="all">Semua paket</option><option value="perkenalan">Perkenalan</option><option value="tumbuh">Tumbuh</option></select>
            <select className="select" aria-label="Filter status" value={status} onChange={change(setStatus)}><option value="all">Semua status</option><option value="active">Aktif</option><option value="suspended">Ditangguhkan</option><option value="sample">Contoh</option></select>
          </div>
        </div>
        <div className="table-wrap"><table className="members-table">
          <thead><tr><th>Bisnis</th><th>Paket</th><th>Member</th><th>Stamp 30 hari</th><th>Status</th><th aria-label="Detail" /></tr></thead>
          <tbody>{visible.map(shop => (
            <tr key={shop.id} onClick={() => setOpenId(shop.id)}>
              <td><ShopCell shop={shop} note={shop.email ?? ''} /></td>
              <td className="member-tier"><strong>{planName(planOf(shop))}</strong><small>sejak {date(shop.created_at)}</small></td>
              <td><div className="member-progress"><span>{number(shop.members)}/{number(shop.member_limit)} member</span><div className="progress-track"><i style={{ width: `${Math.min(100, shop.members / shop.member_limit * 100)}%` }} /></div></div></td>
              <td>{number(shop.stamps)} stamp</td><td><Status shop={shop} /></td>
              <td><button type="button" className="row-open" aria-label={`Lihat detail ${shop.name}`}><Icon name="right" size={16} /></button></td>
            </tr>
          ))}</tbody>
        </table>{!list.length && <div className="member-empty">Tidak ada bisnis yang cocok.</div>}</div>
        <div className="log-footer"><span>{number(list.length)} bisnis</span><Pagination page={page} pages={pages} onChange={setPage} /></div>
      </section>
      {opened && <Detail key={opened.id} shop={opened} onClose={() => setOpenId(null)} />}
    </main>
  )
}

function Detail({ shop, onClose }: { shop: Shop; onClose: () => void }) {
  const { payments, act, toast } = useAdmin()
  const [asking, setAsking] = useState<'plan' | 'suspend' | 'delete' | null>(null), [busy, setBusy] = useState(false)
  const paid = payments.filter(payment => payment.business_id === shop.id).reduce((sum, payment) => sum + payment.amount, 0), close = () => setAsking(null)
  async function activate() {
    setBusy(true)
    try { await act('activate', { id: shop.id }); toast(`${shop.name} aktif lagi.`) } catch (error) { toast((error as Error).message) }
    setBusy(false)
  }
  return <>
    <Dialog drawer title="Detail bisnis" onClose={onClose}>
      <div className="drawer-body">
        <div className="drawer-profile"><span className="member-avatar">{initial(shop.name)}</span><div><h3>{shop.name} <Tag shop={shop} /></h3><p>{shop.owner} · {shop.email}</p><Status shop={shop} /></div></div>
        <dl className="admin-rows">
          <div><dt>Jenis bisnis</dt><dd>{shop.category || 'Belum diisi'}</dd></div>
          <div><dt>Paket</dt><dd>{planName(planOf(shop))}, {number(shop.member_limit)} member</dd></div>
          <div><dt>Bergabung</dt><dd>{date(shop.created_at)}</dd></div>
          <div><dt>{shop.plan === 'perkenalan' ? 'Berlaku sampai' : 'Diperpanjang'}</dt><dd>{date(shop.plan_renews)}</dd></div>
          <div><dt>Member</dt><dd>{number(shop.members)}</dd></div>
          <div><dt>Stamp 30 hari</dt><dd>{number(shop.stamps)}</dd></div>
          <div><dt>Aktivitas terakhir</dt><dd>{shop.last_active ? ago(shop.last_active) : 'Belum ada'}</dd></div>
          <div><dt>Pembayaran simulasi</dt><dd>{rupiah(paid)}</dd></div>
        </dl>
        {isDemo(shop) ? <p className="modal-note">Akun demo dilindungi, jadi tidak bisa diubah, ditangguhkan, atau dihapus.</p> : <div className="admin-actions">
          <button type="button" className="btn primary" onClick={() => setAsking('plan')}>Ubah paket</button>
          {shop.status === 'active' ? <button type="button" className="btn" onClick={() => setAsking('suspend')}>Tangguhkan</button>
            : <button type="button" className="btn" disabled={busy} onClick={() => void activate()}>Aktifkan lagi</button>}
          <button type="button" className="btn danger-text" onClick={() => setAsking('delete')}>Hapus permanen</button>
        </div>}
      </div>
    </Dialog>
    {asking === 'plan' && (
      <FormDialog title="Ubah paket" submit="Simpan paket" onClose={close} onSubmit={async form => { await act('plan', { id: shop.id, ...choices[Number(form.get('choice'))]! }); toast('Paket diperbarui.') }}>
        <label className="field">Paket {shop.name}<select className="select" name="choice" defaultValue={choices.findIndex(c => c.plan === shop.plan && c.members === shop.member_limit)}>
          {choices.map((choice, i) => <option key={i} value={i}>{planName(choice)}, {number(choice.members)} member, {rupiah(price(choice))}</option>)}</select></label>
        <p className="modal-note">Batas member langsung berubah. Riwayat pembayaran tidak bertambah.</p>
      </FormDialog>
    )}
    {asking === 'suspend' && (
      <FormDialog title={`Tangguhkan ${shop.name}?`} submit="Tangguhkan" danger onClose={close} onSubmit={async () => { await act('suspend', { id: shop.id }); toast(`${shop.name} ditangguhkan.`) }}>
        <p className="modal-note">Pemiliknya tidak bisa memakai dashboard sampai kamu mengaktifkannya lagi. Kartu pelanggannya tetap bisa dibuka.</p>
      </FormDialog>
    )}
    {asking === 'delete' && (
      <FormDialog title={`Hapus ${shop.name}?`} submit="Hapus permanen" danger onClose={close} onSubmit={async form => { await act('delete', { id: shop.id, name: form.get('name') }); toast(`${shop.name} dihapus.`) }}>
        <p className="modal-note">Semua member, kartu, stamp, dan pembayaran bisnis ini akan hilang dan tidak bisa dikembalikan. Link kartu pelanggannya juga berhenti berfungsi. Akun login pemiliknya tidak ikut terhapus.</p>
        <label className="field">Ketik nama bisnis untuk konfirmasi<input name="name" autoComplete="off" required placeholder={shop.name} /></label>
      </FormDialog>
    )}
  </>
}
