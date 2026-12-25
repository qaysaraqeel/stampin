import { useMemo, useState, type CSSProperties } from 'react'
import { Link, useNavigate } from 'react-router'
import ActivityBadge from '../../components/ActivityBadge'
import CardFrame from '../../components/CardFrame'
import Icon from '../../components/Icon'
import { CountUp, useIntro } from '../../components/intro'
import { useOutline } from '../../components/outline'
import ScanDialog from '../../components/ScanDialog'
import { useDashboard } from '../../lib/dashboard'
import { ago, greeting, initial, number } from '../../lib/format'
import { activityTypes } from '../../lib/members'
import { overviewNumbers, stampSeries } from '../../lib/stats'
import UtilityBar from '../dashboard/UtilityBar'
import { stampIcons } from '../program/choices'
import SapainFace from '../campaigns/SapainFace'
import Start from './Start'

const faceUp = { side: 'front', count: 0 } as const

export default function Overview() {
  const { business, program, levels, members, activities, operator, proposals } = useDashboard()
  const navigate = useNavigate(), page = useIntro()
  const [scanning, setScanning] = useState(false)
  const [type, setType] = useState('all')
  const n = useMemo(() => overviewNumbers(members, activities), [members, activities])
  const waiting = operator.role === 'owner' && business.sapain_enabled && proposals.find(p => p.status === 'waiting')
  const list = type === 'all' ? activities : activities.filter(a => (a.was ?? a.type) === type), shown = list.slice(0, 5)

  return (
    <main className={page} id="overview">
      <div className="hero member-hero" id="overview-hero">
        <div><h1>{greeting()}, {operator.role === 'owner' ? 'Owner' : operator.name}.</h1><p>Ringkasan aktivitas loyalitas {business.name}.</p></div>
        <div className="actions"><button className="btn primary" onClick={() => setScanning(true)}><Icon name="scan" size={18} /> Scan kartu</button></div>
        <UtilityBar />
      </div>
      <Start onScan={() => setScanning(true)} />
      {waiting && (
        <section className="panel sapain-row" aria-label="Usulan Sapain"><SapainFace state="tunggu" />
          <div><strong>Sapain menunggu keputusanmu</strong><small>{number(waiting.customers)} pelanggan bisa diajak kembali.</small></div><Link className="btn" to="/dashboard/campaigns" state={{ sapain: true }}>Lihat usulan</Link></section>
      )}
      <section className="metrics" aria-label="Ringkasan loyalty">
        <article className="metric"><div className="metric-top"><span>Total member</span><Icon name="members" size={19} /></div>
          <strong><CountUp text={number(n.members)} /></strong><small>{number(n.joined)} member baru dalam 30 hari</small></article>
        <article className="metric"><Pocket /><div className="metric-top"><span>Member aktif</span><Icon name="memberActive" size={19} /></div>
          <strong><CountUp text={number(n.active)} /></strong><small>{n.activeShare}% member · 30 hari terakhir</small></article>
        <article className="metric"><div className="metric-top"><span>Stamp diberikan</span><Icon name="stamp" size={19} /></div>
          <strong><CountUp text={number(n.stamps)} /></strong><small>30 hari terakhir</small></article>
        <article className="metric"><div className="metric-top"><span>Reward tersedia</span><Icon name="gift" size={19} /></div>
          <strong><CountUp text={number(n.rewards)} /></strong><small>Belum ditukar <Icon name="right" size={11} /></small>
          <button type="button" className="metric-link" aria-label="Lihat member dengan reward siap ditukar" onClick={() => void navigate('/dashboard/members', { state: { reward: 'ready' } })} /></article>
      </section>
      <div className="mid-grid">
        <StampChart />
        <section className="panel program-panel" id="program">
          <div className="panel-head"><h2>Loyalty Program</h2><span className={program.status === 'paused' ? 'status paused' : 'status'}>{program.status === 'paused' ? 'Dijeda' : 'Aktif'}</span></div>
          <CardFrame size="overview" className="overview-card-frame" turn={faceUp} card={{
            business: business.name, bio: business.bio, reward: program.reward, goal: program.goal, theme: program.theme, finish: program.finish, icon: program.icon,
            id: '000000000000', cycle: 1, earned: 2, level: levels[0]!.name, level_no: 1,
          }} />
          {operator.role === 'owner' && <Link className="program-link" to="/dashboard/program">Kelola program <span><Icon name="right" size={15} /></span></Link>}
        </section>
      </div>
      <section className="panel activity-panel" id="activity">
        <div className="panel-head"><div><h2>Aktivitas terbaru</h2><small>Riwayat aktivitas member dan reward</small></div>
          <label className="select-wrap"><select className="select" aria-label="Filter aktivitas" value={type} onChange={e => setType(e.target.value)}>
            <option value="all">Semua aktivitas</option>{activityTypes.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select><Icon name="down" size={13} /></label></div>
        <div className="table-wrap"><table>
          <thead><tr><th>Member</th><th>Aktivitas</th><th>Detail</th><th>Operator</th><th>Waktu</th></tr></thead>
          <tbody id="activity-rows">{shown.map(a => (
            <tr key={a.id}><td><div className="member-cell"><span className="member-avatar">{initial(a.name)}</span>{a.name}</div></td><td><ActivityBadge activity={a} /></td>
              <td>{a.detail}</td><td>{a.operator}</td><td>{ago(a.created_at)}</td></tr>
          ))}</tbody>
        </table>{!shown.length && <div className="member-empty">{activities.length ? 'Belum ada aktivitas jenis ini.' : 'Belum ada aktivitas. Stamp dan reward akan muncul di sini.'}</div>}</div>
        <div className="activity-footer"><span>{shown.length} dari {number(list.length)} aktivitas</span><Link className="link-btn" to="/dashboard/activity" state={{ type }}>Lihat aktivitas</Link></div>
      </section>
      {scanning && <ScanDialog onClose={() => setScanning(false)} />}
    </main>
  )
}

/** The bars are stacks of stamp coins with the shop's own stamp icon on top. */
function StampChart() {
  const { activities, program } = useDashboard()
  const [days, setDays] = useState(7)
  const series = useMemo(() => stampSeries(activities, days), [activities, days])
  const values = series.map(bar => bar.stamps), highest = Math.max(...values), top = Math.max(40, Math.ceil(highest / 40) * 40)
  return (
    <section className="panel" id="analytics" style={{ '--n': series.length } as CSSProperties}>
      <div className="panel-head"><div><h2>Aktivitas loyalitas</h2><small>Jumlah stamp yang diberikan</small></div>
        <label className="select-wrap"><select className="select" id="period" aria-label="Periode grafik" value={days} onChange={e => setDays(Number(e.target.value))}>
          <option value={7}>7 hari terakhir</option><option value={30}>30 hari terakhir</option></select><Icon name="down" size={13} /></label></div>
      <div className="chart-summary"><strong id="chart-total">{number(values.reduce((a, b) => a + b, 0))}</strong><span>stamp</span></div>
      <div className="chart" role="group" aria-label="Grafik jumlah stamp">
        <div className="axis" id="axis">{[1, .75, .5, .25, 0].map(share => <span key={share}>{number(top * share)}</span>)}</div>
        <div className="plot">
          <div className="bars" id="bars">{series.map(({ label, stamps }, i) => (
            <div key={i} className="bar-item"><div className={`bar${stamps <= 0 ? ' empty' : stamps === highest ? ' peak' : ''}`} tabIndex={0} role="img" aria-label={`${label}: ${stamps} stamp`} data-value={`${number(stamps)} stamp`}
              style={{ '--height': `${Math.max(0, stamps) / top * 100}%`, '--i': i } as CSSProperties}>
              {stamps > 0 && <><i className="coin-stack" /><i className="coin-top"><b>{stampIcons.find(icon => icon.value === program.icon)?.art}</b></i></>}
            </div></div>
          ))}</div>
          <div className="xlabels" id="xlabels">{series.map(({ label }, i) => <span key={i}>{label}</span>)}</div>
        </div>
      </div>
    </section>
  )
}

const pocket = (W: number, H: number): [number, number, number][] => {
  const x = Math.max(W * .45, Math.min(98, W * .68)), run = Math.min(W * .17, (W - x) * .42)
  return [[0, 0, 24], [x, 0, 30], [x + run, H * .43, 34], [W, H * .55, 24], [W, H, 24], [0, H, 24]]
}
/** The dark pocket with cards behind "Member aktif". */
export function Pocket() {
  const { box, shape } = useOutline(pocket)
  return <div className="pocket" aria-hidden="true" ref={box}><i /><i /><i /><span><b ref={shape} /></span></div>
}
