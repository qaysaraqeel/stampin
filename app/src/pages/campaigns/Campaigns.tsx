import { useEffect, useMemo, useState } from 'react'
import { useLocation } from 'react-router'
import { Dialog } from '../../components/Dialog'
import Icon from '../../components/Icon'
import { CountUp, useIntro } from '../../components/intro'
import { useOutline } from '../../components/outline'
import { audienceFinder, campaignStatus, returned, sapainCampaign, segmentKeys, segments, targetText, type SegmentKey } from '../../lib/campaigns'
import { useDashboard } from '../../lib/dashboard'
import { dateTime, number, rupiah } from '../../lib/format'
import { aiLeft } from '../../lib/plan'
import { supabase } from '../../lib/supabase'
import type { Campaign } from '../../lib/types'
import UtilityBar from '../dashboard/UtilityBar'
import CampaignDialog from './CampaignDialog'
import Recommendation from './Recommendation'
import SapainDialog, { type Work } from './SapainDialog'

export default function Campaigns() {
  const intro = useDashboard().business.plan === 'perkenalan', page = useIntro()
  if (!intro) return <Full />
  return (
    <main className={page} id="campaigns-page">
      <div className="hero" id="campaigns-hero"><div><h1>Campaigns</h1><p>Sapa pelanggan lewat kartu mereka.</p></div><UtilityBar /></div>
      <section className="panel"><div className="member-empty">Campaign tersedia di paket Tumbuh. Paketmu sekarang Perkenalan.</div></section>
    </main>
  )
}

function Full() {
  const { business, ai, operator, campaigns: written, proposals, levels, members, activities, act, reload, toast } = useDashboard(), page = useIntro()
  const [status, setStatus] = useState('all')
  const [writing, setWriting] = useState<{ segment: SegmentKey; draft?: Campaign } | null>(null), [detail, setDetail] = useState<Campaign | null>(null), [busy, setBusy] = useState(false)
  const waiting = proposals.find(p => p.status === 'waiting'), sapain = business.ai_enabled && business.sapain_enabled && (Boolean(waiting) || aiLeft(ai) > 0)
  const [asked, setAsked] = useState<SegmentKey | null>(null), [asking, setAsking] = useState(Boolean(useLocation().state?.sapain && waiting)), [work, setWork] = useState<Work>({ running: false, tools: [], error: '' })
  const campaigns = useMemo(() => [...written, ...proposals.filter(p => p.status === 'approved' || p.status === 'withdrawn').map(p => sapainCampaign(p, members))]
    .toSorted((a, b) => b.updated_at.localeCompare(a.updated_at)), [written, proposals, members])
  useEffect(() => {
    if (!work.running) return
    const timer = setInterval(() => void supabase.rpc('sapain_progress').then(({ data }) => { if (data?.length) setWork(now => ({ ...now, tools: data })) }), 900)
    return () => clearInterval(timer)
  }, [work.running])
  /** Opens the proposal that waits, or lets Sapain make one. */
  async function ask(segment: SegmentKey) {
    setAsking(true)
    if (waiting || work.running) return
    setAsked(segment)
    setWork({ running: true, tools: [], error: '' })
    const { data, error } = await supabase.functions.invoke('sapain', { body: { operator: operator.id, request: `Siapkan pesan untuk segmen ${segments[segment].label}.` } })
    await reload()
    setWork({ running: false, tools: [], error: error ? 'Sapain belum bisa dihubungi. Coba lagi.' : data?.error ?? '' })
  }
  async function withdraw({ id, sapain: made }: Campaign) {
    setBusy(true)
    try { await (made ? act('sapain_withdraw', { p_id: id }) : act('withdraw_campaign', { p_campaign: id })); toast('Pesan ditarik dari kartu pelanggan.'); setDetail(null) } catch (reason) { toast((reason as Error).message) } finally { setBusy(false) }
  }
  const audience = useMemo(() => audienceFinder(members, activities), [members, activities])
  const counts = useMemo(() => Object.fromEntries(segmentKeys.map(key => [key, audience(key).length])) as Record<SegmentKey, number>, [audience])
  const sent = campaigns.filter(c => c.status === 'sent'), visible = campaigns.filter(c => status === 'all' || c.status === status)

  return (
    <main className={page} id="campaigns-page">
      <div className="hero" id="campaigns-hero"><div><h1>Campaigns</h1><p>Sapa pelanggan lewat kartu mereka.</p></div><UtilityBar /></div>
      <div className="campaign-toolbar">
        <p className="campaign-channel"><Icon name="bell" size={17} />Pesan tampil di lonceng kartu pelanggan. Gratis.</p>
        <button type="button" className="btn primary" onClick={() => setWriting({ segment: 'all' })}><Icon name="plus" size={18} />Buat campaign</button>
      </div>
      <section className="metrics" aria-label="Ringkasan kampanye">
        <article className="metric"><div className="metric-top">Member dengan izin promo</div><strong><CountUp text={number(counts.all)} /></strong><small>Bisa menerima campaign</small></article>
        <article className="metric"><Archive /><div className="metric-top">Campaign dikirim</div><strong><CountUp text={number(sent.length)} /></strong><small>Termasuk pesan Sapain</small></article>
        <article className="metric"><div className="metric-top">Penerima unik</div><strong><CountUp text={number(new Set(sent.flatMap(c => c.recipients.map(person => person.id))).size)} /></strong><small>Dari seluruh campaign</small></article>
        <article className="metric"><div className="metric-top">Kembali berkunjung</div><strong><CountUp text={number(new Set(sent.flatMap(c => returned(c, activities))).size)} /></strong><small>Sejak pengiriman, bukan atribusi</small></article>
      </section>
      <div className="campaign-grid">
        <Recommendation counts={counts} sapain={sapain} waiting={sapain ? waiting?.segment as SegmentKey | undefined : undefined} onUse={segment => sapain ? void ask(segment) : setWriting({ segment })} />
        <section className="panel"><div className="panel-head"><div><h2>Segmen pelanggan</h2><small>Hanya pelanggan dengan persetujuan promo</small></div></div>
          <div className="campaign-segments">{segmentKeys.map(key => (
            <button key={key} type="button" className="campaign-segment" onClick={() => setWriting({ segment: key })}><div><strong>{segments[key].label}</strong><small>{segments[key].hint}</small></div><span className="segment-count">{number(counts[key])}</span><Icon name="right" size={16} /></button>
          ))}</div></section>
      </div>
      <section className="panel campaign-history">
        <div className="panel-head"><h2>Riwayat campaign</h2><select className="select" aria-label="Filter status campaign" value={status} onChange={e => setStatus(e.target.value)}><option value="all">Semua status</option><option value="draft">Draft</option><option value="sent">Dikirim</option></select></div>
        <div className="table-wrap"><table>
          <thead><tr><th>Campaign</th><th>Penerima</th><th>Jangkauan</th><th>Kembali berkunjung</th><th>Status</th><th aria-label="Aksi" /></tr></thead>
          <tbody>{visible.map(c => {
            const done = c.status === 'sent', { text, live } = campaignStatus(c)
            return (
              <tr key={`${c.sapain}${c.id}`}><td><strong className="campaign-name">{c.name}</strong><small>{c.sapain && 'Disusun Sapain · '}{c.channel === 'card' ? 'Kartu pelanggan' : 'WhatsApp'} · {dateTime(c.sent_at ?? c.updated_at)}</small></td><td>{targetText(c, levels)}</td>
                <td>{done ? number(c.recipients.length) : c.level_missing ? '—' : `${number(audience(c.segment as SegmentKey, c.level).length)} target`}</td><td>{done ? number(returned(c, activities).length) : '—'}</td>
                <td><span className={`staff-status ${live || (done && c.channel !== 'card') ? 'active' : 'pending'}`}>{text}</span></td>
                <td><button type="button" className="text-btn" aria-label={`${done ? 'Detail' : 'Edit'} ${c.name}`} onClick={() => done ? setDetail(c) : setWriting({ segment: c.segment as SegmentKey, draft: c })}>{done ? 'Detail' : 'Edit'}</button></td></tr>
            )
          })}</tbody>
        </table>{!visible.length && <div className="member-empty">Belum ada campaign.</div>}</div>
      </section>
      {writing && <CampaignDialog {...writing} onClose={() => setWriting(null)} />}
      {asking && <SapainDialog work={work} onRetry={() => void ask(asked ?? 'inactive')} onWrite={() => { setAsking(false); setWriting({ segment: asked ?? 'inactive' }) }} onClose={() => setAsking(false)} />}
      {detail && (
        <Dialog id="campaign-detail-dialog" title={detail.name} onClose={() => setDetail(null)}>
          <p className="campaign-detail-list">Target: {targetText(detail, levels)}. {detail.channel === 'card' ? `Tampil di kartu ${number(detail.recipients.length)} pelanggan` : `${number(detail.recipients.length)} penerima simulasi · Biaya ${rupiah(detail.cost)}`} · {number(returned(detail, activities).length)} pelanggan mencatat kunjungan setelah pengiriman. Status dibaca belum tersedia.</p>
          <div className="campaign-detail-message">{detail.message}</div>
          <p className="campaign-detail-list">Penerima: {detail.recipients.map(person => person.name).join(', ')}</p>
          <div className="modal-actions">{campaignStatus(detail).live && <button type="button" className="btn" disabled={busy} onClick={() => void withdraw(detail)}>Tarik pesan</button>}
            <button type="button" className="btn" onClick={() => setDetail(null)}>Tutup</button></div>
        </Dialog>
      )}
    </main>
  )
}

const archive = (W: number, H: number): [number, number, number][] => [[0, 6, 18], [W * .3, 6, 10], [W * .3 + 11, 0, 10], [W * .7 - 11, 0, 10], [W * .7, 6, 10], [W, 6, 18], [W, H, 20], [0, H, 20]]
function Archive() {
  const { box, shape } = useOutline<HTMLSpanElement>(archive)
  return <div className="archive" aria-hidden="true"><i /><i /><i /><span ref={box}><b ref={shape} /></span></div>
}
