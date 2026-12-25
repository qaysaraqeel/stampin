import { useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import { themeGradients } from '../../components/CardFrame'
import { Dialog } from '../../components/Dialog'
import Icon from '../../components/Icon'
import { CountUp, useIntro } from '../../components/intro'
import { useOutline } from '../../components/outline'
import { analyticsCsv, analyticsReport, kpiChange, kpis, kpiText, makeRange, segmentInfo, type Kpi, type Report, type Row, type SegmentKey } from '../../lib/analytics'
import { downloadCsv } from '../../lib/csv'
import { useDashboard } from '../../lib/dashboard'
import { date, initial, number } from '../../lib/format'
import { addDays, dayOf } from '../../lib/stats'
import type { Member } from '../../lib/types'
import UtilityBar from '../dashboard/UtilityBar'
import { DeleteMembers } from '../members/MemberDialogs'
import MemberDrawer from '../members/MemberDrawer'
import { BusyDays, busiest, CardPiles, Retention, RewardRing } from './charts'

type List = { title: string; description: string; rows: Row[]; limit: number }

export default function Analytics() {
  const data = useDashboard(), { members, levels, activities, toast } = data, page = useIntro()
  const [period, setPeriod] = useState('30'), [dates, setDates] = useState({ from: '', to: '' })
  const [list, setList] = useState<List | null>(null), [openId, setOpenId] = useState<number | null>(null), [deleting, setDeleting] = useState<Member | null>(null)
  const today = dayOf(Date.now()), custom = period === 'custom'
  const from = custom ? dates.from : addDays(today, 1 - Number(period)), to = custom ? dates.to : today
  const report = useMemo(() => {
    const range = makeRange(from, to, today)
    return range && analyticsReport({ members, levels, activities }, range)
  }, [from, to, today, members, levels, activities])
  const source = data.business.id === 1 ? 'Data demo' : data.business.name // only Cumi Hitam Pak Kris has made-up numbers
  const levelName = (member: Member) => levels.find(level => level.id === member.level)?.name ?? ''
  const opened = members.find(member => member.id === openId)

  function choose(next: string) {
    if (next === 'custom' && !dates.from) setDates({ from: addDays(today, -29), to: today })
    setPeriod(next)
  }
  const openSegment = (key: SegmentKey) => setList({ ...segmentInfo[key], rows: report!.segments[key].map(({ member, value }) => ({ member, value: `${levelName(member)} · ${value}` })), limit: key === 'loyal' ? 10 : Infinity })

  return (
    <main className={page} id="analytics-page">
      <div className="hero" id="analytics-hero"><div><h1>Analytics</h1><p>Pahami retensi pelanggan dan performa program loyalty.</p></div><UtilityBar /></div>
      <div className="analytics-toolbar">
        <div className="analytics-range"><strong>{report ? `${date(report.range.from)} – ${date(report.range.to)}` : 'Rentang tanggal belum valid'}</strong>
          <small>{report ? `${source} · ${number(members.length)} member · ${number(report.stats.visits.length)} kunjungan tercatat` : 'Perbaiki tanggal untuk menampilkan laporan.'}</small></div>
        <div className="analytics-actions">
          <select id="an-period" className="select" aria-label="Periode analytics" value={period} onChange={e => choose(e.target.value)}>
            <option value="7">7 hari terakhir</option><option value="30">30 hari terakhir</option><option value="90">90 hari terakhir</option><option value="custom">Rentang khusus</option></select>
          <button className="btn" type="button" id="an-export" disabled={!report} onClick={() => { downloadCsv('analytics', analyticsCsv(report!, source), report!.range.to); toast('Laporan analytics diekspor.') }}><Icon name="download" size={19} /> Export CSV</button>
        </div>
      </div>
      {custom && (
        <div className="custom-dates analytics-dates" id="an-custom">
          <label>Dari <input type="date" value={dates.from} max={today} onChange={e => setDates({ ...dates, from: e.target.value })} /></label>
          <label>Sampai <input type="date" value={dates.to} max={today} onChange={e => setDates({ ...dates, to: e.target.value })} /></label>
          {!report && <p className="form-error" role="alert">Pilih rentang tanggal yang valid (maksimal 366 hari, hingga hari ini).</p>}
        </div>
      )}
      {report && <>
        <Kpis report={report} />
        <section className="analytics-grid" aria-label="Grafik analytics">
          <Panel title="Retensi pelanggan" note="Member baru dan member yang kembali berkunjung">
            <div className="analytics-line-legend"><span><i className="legend-return" /> Member kembali</span><span><i className="legend-new" /> Member baru</span></div><Retention trend={report.trend} /></Panel>
          <Panel title="Progres kartu" note="Distribusi progres seluruh kartu aktif" label="Saat ini"><CardPiles progress={report.progress} /></Panel>
          <Panel title="Status reward" note="Status reward yang terbuka dalam periode"><RewardRing rewards={report.stats.rewards} /></Panel>
          <Panel title="Hari paling ramai" note="Kunjungan tercatat berdasarkan hari" label={busiest(report.peak)}><BusyDays peak={report.peak} /></Panel>
        </section>
        <Levels report={report} total={members.length} onOpen={setList} />
        <Highlights report={report} levelName={levelName} onSegment={openSegment} onMember={setOpenId} levelNo={member => levels.find(level => level.id === member.level)?.no ?? 1} />
      </>}
      {list && <MemberList {...list} onClose={() => setList(null)} onMember={id => { setList(null); setOpenId(id) }} />}
      {opened && <MemberDrawer key={opened.id} member={opened} onClose={() => setOpenId(null)} onDelete={() => setDeleting(opened)} />}
      {deleting && <DeleteMembers members={[deleting]} onClose={() => setDeleting(null)} onDone={() => setOpenId(null)} />}
    </main>
  )
}

function Panel({ title, note, label, children }: { title: string; note: string; label?: string; children: ReactNode }) {
  return <article className="panel analytics-panel"><div className="panel-head"><div><h2>{title}</h2><small>{note}</small></div>{label && <span className="snapshot-label">{label}</span>}</div>{children}</article>
}

const kpiCards: { key: Exclude<Kpi, 'repeat'>; icon: 'gift' | 'members' | 'cardDone'; note: string }[] = [
  { key: 'redeem', icon: 'gift', note: 'Reward terbuka yang ditukarkan' },
  { key: 'visits', icon: 'members', note: 'Kunjungan per member yang berkunjung' },
  { key: 'completion', icon: 'cardDone', note: 'Kartu selesai / kartu tercatat dalam periode' },
]
function Kpis({ report: { stats, previous } }: { report: Report }) {
  const change = (key: Kpi) => {
    const { text, trend } = kpiChange(key, stats.counts[key], previous.counts[key])
    return <span className={`metric-delta ${trend}`} title="vs periode sebelumnya">{text}</span>
  }
  const [back, all] = stats.counts.repeat
  return (
    <section className="metrics analytics-metrics" aria-label="Ringkasan performa">
      <article className="metric insight-metric"><ReportFolder /><div className="metric-top"><span>Kunjungan ulang</span></div>
        <div className="visit-line"><strong id="an-repeat"><CountUp text={kpiText('repeat', stats.counts.repeat)} /></strong>{change('repeat')}</div>
        <small className="insight-description">{all ? `${number(back)} dari ${number(all)} member datang lagi` : 'Belum ada kunjungan'}</small></article>
      {kpiCards.map(({ key, icon, note }) => (
        <article key={key} className="metric insight-metric"><div className="metric-top"><span>{kpis.find(kpi => kpi.key === key)!.title}</span><Icon name={icon} size={19} /></div>
          <strong id={`an-${key}`} title={stats.counts[key].join(' / ')}><CountUp text={kpiText(key, stats.counts[key])} /></strong>
          <div className="metric-comparison">{change(key)}<small>vs periode sebelumnya</small></div><small className="insight-description">{note}</small></article>
      ))}
    </section>
  )
}

const folder = (W: number, H: number): [number, number, number][] => [[0, 0, 20], [W * .36, 0, 14], [W * .36 + 20, 15, 14], [W, 15, 20], [W, H, 20], [0, H, 20]]
function ReportFolder() {
  const { box, shape } = useOutline(folder)
  return <div className="report-folder" aria-hidden="true" ref={box}><b ref={shape} /><i /><i><u /><u /><u /><u /></i><span /></div>
}

function Levels({ report: { levels, stats }, total, onOpen }: { report: Report; total: number; onOpen: (list: List) => void }) {
  const most = Math.max(1, ...levels.map(level => level.count))
  return (
    <section className="panel level-panel" aria-labelledby="an-level-title">
      <div className="panel-head"><div><h2 id="an-level-title">Level pelanggan</h2><small>Jumlah member di tiap level saat ini</small></div><span className="snapshot-label">{number(stats.levelUps)} naik level dalam periode</span></div>
      <div id="an-levels" className="level-chart">{levels.map((level, i) => {
        const share = `${Math.round(level.count / Math.max(1, total) * 100)}%`
        return (
          <button key={level.id} type="button" className="level-col" disabled={!level.count} aria-label={`Level ${level.no}, ${level.name}: ${level.count} member, ${share}`} onClick={() => onOpen({
            title: `Level ${level.no} · ${level.name}`, description: `${level.count} member di level ini${level.away ? `, ${level.away} di antaranya tidak datang 30 hari atau lebih.` : '.'}`, rows: level.rows, limit: 20 })}>
            <span className="level-plot"><b>{number(level.count)}</b><i className={level.count ? 'level-bar' : 'level-bar empty'} style={{ '--h': level.count / most, '--i': i, background: themeGradients[level.theme] } as CSSProperties} /></span>
            <strong>{level.name}</strong><small>Level {level.no} · {share}</small>
          </button>
        )
      })}</div>
    </section>
  )
}

const followUps: { key: SegmentKey; title: string }[] = [{ key: 'almost', title: 'Hampir dapat reward' }, { key: 'unclaimed', title: 'Reward belum ditukar' }, { key: 'inactive', title: 'Tidak datang ≥30 hari' }]
type HighlightsProps = { report: Report; levelName: (member: Member) => string; levelNo: (member: Member) => number; onSegment: (key: SegmentKey) => void; onMember: (id: number) => void }
function Highlights({ report: { segments }, levelName, levelNo, onSegment, onMember }: HighlightsProps) {
  const [best, ...others] = segments.loyal.slice(0, 5), count = (row: Row) => row.value.split(' ')[0]
  return (
    <div className="member-highlights">
      <section className="panel"><div className="panel-head"><h2>Member paling loyal</h2><button type="button" className="text-btn insight-more" disabled={!best} onClick={() => onSegment('loyal')}>Lihat semua</button></div>
        <div className="loyal-board">{best ? <>
          <button type="button" className="loyal-card" aria-label={`Lihat detail ${best.member.name}, ${best.value}`} onClick={() => onMember(best.member.id)}>
            <strong>{best.member.name}</strong><small>Level {levelNo(best.member)}, {levelName(best.member)}</small><span className="loyal-face"><b>{count(best)}</b><span>kunjungan</span></span></button>
          <div className="loyal-rest">{others.map((row, i) => (
            <button key={row.member.id} type="button" className="loyal-row" aria-label={`Lihat detail ${row.member.name}, ${row.value}`} onClick={() => onMember(row.member.id)}><span>{i + 2}</span><strong>{row.member.name}</strong><span>{levelName(row.member)}</span><b>{count(row)}</b></button>
          ))}</div>
        </> : <p className="insight-empty">Belum ada kunjungan pada periode ini.</p>}</div></section>
      <section className="panel follow-panel"><div className="panel-head"><h2>Perlu tindak lanjut</h2></div>
        <div className="follow-grid">{followUps.map(({ key, title }) => {
          const rows = segments[key]
          return (
            <button key={key} type="button" className="follow-tile" disabled={!rows.length} onClick={() => onSegment(key)}><b>{rows.length}</b><strong>{title}</strong><span className="follow-go" aria-hidden="true"><Icon name="right" size={16} /></span>
              <span className="follow-people" aria-hidden="true">{rows.slice(0, 3).map(({ member }) => <i key={member.id}>{initial(member.name)}</i>)}{rows.length > 3 && <span>+{rows.length - 3}</span>}</span></button>
          )
        })}</div></section>
    </div>
  )
}

function MemberList({ title, description, rows, limit, onClose, onMember }: List & { onClose: () => void; onMember: (id: number) => void }) {
  const [all, setAll] = useState(false)
  return (
    <Dialog drawer id="analytics-detail" title={title} onClose={onClose}>
      <div className="drawer-body"><p className="segment-detail-description">{description}</p>
        <div className="segment-members">{(all ? rows : rows.slice(0, limit)).map(({ member, value }) => (
          <button key={member.id} type="button" className="segment-member" onClick={() => onMember(member.id)}><span className="member-avatar">{initial(member.name)}</span>
            <div className="segment-member-label"><strong>{member.name}</strong><small>{value}</small></div><span className="segment-chevron"><Icon name="right" size={16} /></span></button>
        ))}</div>
        {rows.length > limit && <button type="button" className="btn segment-more" onClick={() => setAll(!all)}>{all ? `Tampilkan ${limit} saja` : `Tampilkan ${rows.length} member`}</button>}
      </div>
    </Dialog>
  )
}
