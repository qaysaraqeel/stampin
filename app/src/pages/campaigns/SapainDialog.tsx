import { useState } from 'react'
import { Dialog } from '../../components/Dialog'
import Icon from '../../components/Icon'
import { cardDays, personalize, segments, type SegmentKey } from '../../lib/campaigns'
import { useDashboard } from '../../lib/dashboard'
import { number } from '../../lib/format'
import type { Proposal } from '../../lib/types'
import Postcard from './Postcard'
import SapainFace from './SapainFace'

const stepNames: Record<string, string> = {
  baca_ringkasan: 'Membaca ringkasan bisnis', hitung_segmen: 'Menghitung pelanggan', baca_hari_ramai: 'Membaca hari ramai', baca_hasil_lalu: 'Membaca hasil sebelumnya', simpan_usulan: 'Menulis pesan',
}
/** `tools` are the steps Sapain has taken so far. */
export type Work = { running: boolean; tools: string[]; error: string }

/** Sapain at work, and then its proposal. Nothing reaches a customer before the owner approves. */
export default function SapainDialog({ work, onRetry, onWrite, onClose }: { work: Work; onRetry: () => void; onWrite: () => void; onClose: () => void }) {
  const { proposals } = useDashboard(), waiting = proposals.find(p => p.status === 'waiting')
  if (waiting && !work.running) return <Waiting key={waiting.id} proposal={waiting} onClose={onClose} />
  return (
    <Dialog id="sapain-dialog" className="sapain-dialog" title="Sapain" onClose={onClose}>
      <div className="sapain-work"><span className="campaign-post-stamp sapain-stamp"><span><SapainFace state={!work.running ? 'siap' : work.tools.length > 1 ? 'susun' : 'cari'} /></span></span>
        <div aria-live="polite">{work.running ? <><strong>Sedang menyiapkan pesan</strong><p>{stepNames[work.tools.at(-1) ?? ''] ?? 'Membaca data kunjungan'}…</p></> : <><strong>Belum ada pesan</strong><p>{work.error || proposals[0]?.note || 'Sapain belum menemukan pesan yang cocok.'}</p></>}</div></div>
      {!work.running && <div className="modal-actions"><button type="button" className="btn" onClick={onWrite}>Tulis sendiri</button><button type="button" className="btn primary" onClick={onRetry}>Coba lagi</button></div>}
    </Dialog>
  )
}

function Waiting({ proposal: p, onClose }: { proposal: Proposal; onClose: () => void }) {
  const { business, members, levels, act, toast } = useDashboard()
  const [message, setMessage] = useState(p.message!), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const people = p.recipients.flatMap(({ id }) => members.find(m => m.id === id) ?? []), first = people[0]
  async function decide(approve: boolean) {
    setBusy(true)
    setError('')
    try {
      // The database approves exactly the text it has stored, so a changed text is stored first.
      if (approve && message.trim() !== p.message) await act('sapain_edit', { p_id: p.id, p_message: message.trim() })
      await act('sapain_decide', { p_id: p.id, p_approve: approve, p_message: approve ? message.trim() : p.message })
      toast(approve ? `Pesan tampil di kartu ${number(p.customers)} pelanggan.` : 'Usulan ditolak.')
      onClose()
    } catch (reason) {
      setError((reason as Error).message)
      setBusy(false)
    }
  }
  return (
    <Dialog id="sapain-dialog" className="campaign-dialog" title="Usulan Sapain" onClose={onClose}>
      <div className="campaign-builder">
        <div className="campaign-editor">
          <div className="sapain-reason"><SapainFace state="tunggu" /><p>{p.reason}</p></div>
          <details className="campaign-audience"><summary><Icon name="members" size={16} /><strong>{number(p.customers)} penerima · {segments[p.segment as SegmentKey].label}</strong><Icon name="down" size={14} /><span>Gratis</span></summary>
            <p>{people.map(m => m.name).join(', ')}</p></details>
          <div className="campaign-field-head"><label htmlFor="sapain-message">Pesan</label></div>
          <div className="campaign-composer"><textarea id="sapain-message" maxLength={600} disabled={busy} value={message} onChange={e => setMessage(e.target.value)} /></div>
        </div>
        <aside className="campaign-preview-column" aria-label="Pratinjau pesan">
          <div className="campaign-preview-header"><h3>Pratinjau</h3>{first && <span className="campaign-preview-recipient">Untuk {first.name}</span>}</div>
          <Postcard from={business.name} to={first}>{personalize(message, levels, first)}</Postcard>
          <p className="campaign-wa-note">Tampil di lonceng pelanggan paling lama {cardDays} hari, setelah kamu setujui.</p>
        </aside>
      </div>
      <div className="campaign-footer">{error && <p className="form-error" role="alert">{error}</p>}
        <div className="modal-actions"><button type="button" className="btn" disabled={busy} onClick={() => void decide(false)}>Tolak</button>
          <button type="button" className="btn primary" disabled={busy || !message.trim()} onClick={() => void decide(true)}>Setujui dan tampilkan</button></div></div>
    </Dialog>
  )
}
