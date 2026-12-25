import type { CSSProperties } from 'react'
import { Link } from 'react-router'
import Icon from '../../components/Icon'
import { CountUp, useIntro } from '../../components/intro'
import { planOf, useAdmin } from '../../lib/admin'
import { ago, date, greeting, number, rupiah } from '../../lib/format'
import { planName } from '../../lib/plan'
import { Pocket } from '../overview/Overview'
import { ShopCell, Status, Tag } from './parts'

const month = 30 * 86_400_000
export default function Ringkasan() {
  const { businesses, payments, log } = useAdmin(), page = useIntro()
  const total = (of: (shop: typeof businesses[number]) => number) => businesses.reduce((sum, shop) => sum + of(shop), 0)
  const samples = total(shop => Number(shop.sample)), joined = total(shop => Number(Date.now() - Date.parse(shop.created_at) < month))
  const busy = businesses.filter(shop => shop.stamps > 0).sort((a, b) => b.stamps - a.stamps).slice(0, 5)
  return (
    <main className={page} id="overview">
      <div className="hero"><div><h1>{greeting()}, Super Admin.</h1><p>Ringkasan semua bisnis yang memakai Stampin{samples > 0 && `, termasuk ${samples} bisnis contoh`}.</p></div></div>
      <section className="metrics" aria-label="Ringkasan platform">
        <article className="metric"><div className="metric-top"><span>Bisnis aktif</span><Icon name="shop" size={19} /></div>
          <strong><CountUp text={number(total(shop => Number(shop.status === 'active')))} /></strong><small>{number(joined)} bisnis baru dalam 30 hari</small></article>
        <article className="metric"><Pocket /><div className="metric-top"><span>Total member</span></div>
          <strong><CountUp text={number(total(shop => shop.members))} /></strong><small>Di semua bisnis</small></article>
        <article className="metric"><div className="metric-top"><span>Stamp diberikan</span><Icon name="stamp" size={19} /></div>
          <strong><CountUp text={number(total(shop => shop.stamps))} /></strong><small>30 hari terakhir</small></article>
        <article className="metric"><div className="metric-top"><span>Pendapatan simulasi</span><Icon name="program" size={19} /></div>
          <strong className="admin-money">{rupiah(payments.reduce((sum, payment) => sum + payment.amount, 0))}</strong><small>{number(payments.length)} pembayaran, tanpa uang sungguhan</small></article>
      </section>
      <div className="mid-grid">
        <section className="panel"><div className="panel-head"><div><h2>Bisnis paling aktif</h2><small>Stamp dalam 30 hari terakhir</small></div></div>
          <ol className="admin-busy">{busy.map(shop => (
            <li key={shop.id}><span>{shop.name} <Tag shop={shop} /></span><b>{number(shop.stamps)}</b><i style={{ '--share': shop.stamps / busy[0]!.stamps } as CSSProperties} /></li>
          ))}</ol>{!busy.length && <div className="member-empty">Belum ada stamp dalam 30 hari terakhir.</div>}</section>
        <section className="panel"><div className="panel-head"><div><h2>Tindakan terakhir</h2><small>Catatan Super Admin</small></div></div>
          <LogList log={log.slice(0, 5)} /></section>
      </div>
      <section className="panel activity-panel">
        <div className="panel-head"><div><h2>Bisnis terbaru</h2><small>Menurut tanggal bergabung</small></div></div>
        <div className="table-wrap"><table>
          <thead><tr><th>Bisnis</th><th>Paket</th><th>Member</th><th>Status</th><th>Bergabung</th></tr></thead>
          <tbody>{businesses.slice(0, 5).map(shop => (
            <tr key={shop.id}><td><ShopCell shop={shop} /></td><td>{planName(planOf(shop))}</td><td>{number(shop.members)} member</td><td><Status shop={shop} /></td><td>{date(shop.created_at)}</td></tr>
          ))}</tbody>
        </table></div>
        <div className="activity-footer"><span>{Math.min(5, businesses.length)} dari {number(businesses.length)} bisnis</span><Link className="link-btn" to="/admin/bisnis">Lihat semua</Link></div>
      </section>
    </main>
  )
}

export function LogList({ log }: { log: ReturnType<typeof useAdmin>['log'] }) {
  if (!log.length) return <div className="member-empty">Belum ada tindakan.</div>
  return <ul className="admin-log">{log.map(entry => <li key={entry.id}><span>{entry.action}{entry.business && <> <strong>{entry.business}</strong></>}</span><time dateTime={entry.created_at}>{ago(entry.created_at)}</time></li>)}</ul>
}
