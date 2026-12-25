import { useMemo, useState } from 'react'
import { Dialog } from '../../components/Dialog'
import Icon from '../../components/Icon'
import { audienceFinder, messageCost, messageTemplate, personalize, segmentKeys, segments, type SegmentKey } from '../../lib/campaigns'
import { useDashboard } from '../../lib/dashboard'
import { initial, number, rupiah } from '../../lib/format'
import { aiLeft } from '../../lib/plan'
import { supabase } from '../../lib/supabase'
import type { Campaign } from '../../lib/types'

const clock = new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Jakarta' })

/** Writes a new campaign for `segment`, or edits `draft`. Sending asks for a second click that shows the cost. */
export default function CampaignDialog({ segment: wanted, draft, onClose }: { segment: SegmentKey; draft?: Campaign; onClose: () => void }) {
  const { business, ai, operator, levels, members, activities, act, reload, toast } = useDashboard()
  const [id, setId] = useState(draft?.id)
  const [name, setName] = useState(draft?.name ?? segments[wanted].name)
  const [segment, setSegment] = useState(draft ? draft.segment as SegmentKey : wanted)
  // '' means the draft's level no longer exists and has to be chosen again.
  const [level, setLevel] = useState(draft?.level_missing ? '' : String(draft?.level ?? 'all'))
  const [message, setMessage] = useState(draft?.message ?? messageTemplate(wanted, business.name))
  const [reviewed, setReviewed] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false), [deleting, setDeleting] = useState(false)

  const [tone, setTone] = useState('santai'), [drafting, setDrafting] = useState(false), [drafted, setDrafted] = useState('')
  const credits = aiLeft(ai), useAi = business.ai_enabled && credits > 0

  const levelId = level === 'all' || level === '' ? null : Number(level)
  const people = useMemo(() => level === '' ? [] : audienceFinder(members, activities)(segment, levelId), [members, activities, segment, level])
  const cost = people.length * messageCost, first = people[0]
  // Changes as soon as the text or a recipient changes, so a confirmation never covers something the owner has not seen.
  const signature = JSON.stringify([name, segment, level, message, people.map(member => member.id)]), ready = reviewed === signature

  function problem() {
    if (!name.trim() || !message.trim()) return 'Isi nama, target penerima, dan pesan campaign.'
    return level === '' ? 'Level untuk draft ini sudah tidak ada. Pilih level lagi.' : ''
  }
  async function run(work: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await work()
      onClose()
    } catch (reason) {
      setError((reason as Error).message)
      setBusy(false)
    }
  }
  async function save() {
    const saved = await act<number>('save_campaign', { p: { ...(id && { id }), name, segment, level: levelId, message } })
    setId(saved) // if sending fails after this, trying again changes this draft instead of adding another
    return saved
  }
  async function draftMessage() {
    setError('')
    if (!useAi) {
      setMessage(messageTemplate(segment, business.name))
      return setDrafted('Pesan diisi dari template.')
    }
    setDrafting(true)
    setDrafted('')
    const { data, error: failed } = await supabase.functions.invoke('draft-message', { body: { operator: operator.id, segment, level: levelId, tone, topic: name } })
    if (data?.message) {
      setMessage(data.message)
      setDrafted('Draft AI siap. Periksa dulu sebelum dikirim.')
    } else setError(failed || !data?.error ? 'AI belum bisa dihubungi. Pesanmu tidak berubah.' : data.error)
    setDrafting(false)
    void reload()
  }
  function send() {
    const stop = problem() || (!business.wa_connected ? 'Hubungkan WhatsApp demo lewat Settings sebelum simulasi pengiriman.'
      : !people.length ? 'Tidak ada pelanggan dengan persetujuan promo di target ini.'
        : cost > business.balance ? `Saldo campaign kurang ${rupiah(cost - business.balance)}. Isi saldo di Settings, bagian Paket & Penggunaan.` : '')
    if (stop) return setError(stop)
    setError('')
    if (!ready) return setReviewed(signature)
    void run(async () => {
      const count = await act<number>('send_campaign', { p_campaign: await save() })
      toast(`Campaign disimulasikan ke ${number(count)} pelanggan.`)
    })
  }

  return (
    <Dialog id="campaign-dialog" className="campaign-dialog" title={draft ? 'Edit campaign' : 'Buat campaign'} onClose={onClose}>
      <div className="campaign-builder">
        <div className="campaign-editor">
          <label className="field">Nama campaign<input maxLength={70} placeholder="Nama campaign" value={name} onChange={e => setName(e.target.value)} /></label>
          <div className="campaign-target">
            <label className="field">Target penerima<select className="select" value={segment} disabled={drafting} onChange={e => setSegment(e.target.value as SegmentKey)}>{segmentKeys.map(key => <option key={key} value={key}>{segments[key].label}</option>)}</select></label>
            <label className="field">Level<select className="select" value={level} disabled={drafting} onChange={e => setLevel(e.target.value)}>{level === '' && <option value="">Pilih level</option>}<option value="all">Semua level</option>
              {levels.map(l => <option key={l.id} value={l.id}>Level {l.no} · {l.name}</option>)}</select></label>
          </div>
          <div className="campaign-audience"><div className="campaign-audience-top"><Icon name="members" /><strong>{number(people.length)} penerima dengan izin promo</strong></div>
            <details><summary>Lihat penerima</summary><p>{people.map(member => member.name).join(', ') || 'Tidak ada penerima yang memenuhi syarat.'}</p></details></div>
          <p className="campaign-cost" aria-live="polite">Biaya {number(people.length)} × {rupiah(messageCost)} = {rupiah(cost)} · Saldo {rupiah(business.balance)}</p>
          <div className="campaign-field-head"><label htmlFor="campaign-message">Pesan WhatsApp</label>
            <div className="campaign-draft">{useAi && <select className="select" aria-label="Gaya pesan AI" value={tone} disabled={drafting} onChange={e => setTone(e.target.value)}><option value="santai">Santai</option><option value="sopan">Sopan</option><option value="singkat">Singkat</option></select>}
              <button type="button" className="text-btn" disabled={drafting || busy} onClick={() => void draftMessage()}><Icon name="sparkle" />{drafting ? 'Menulis…' : useAi ? 'Buat draft AI' : 'Pakai template'}</button></div></div>
          <textarea id="campaign-message" maxLength={900} aria-describedby="campaign-message-hint" placeholder="Tulis pesan..." readOnly={drafting} value={message} onChange={e => setMessage(e.target.value)} />
          <div className="campaign-editor-meta"><small id="campaign-message-hint">Gunakan {'{nama}'} dan {'{level}'} untuk personalisasi, atau {'{naik_level}'} untuk ajakan naik level.</small><span>{message.length}/900</span></div>
          <p className="campaign-draft-note" role="status">{drafted || (useAi ? `Draft AI memakai 1 kredit, tersisa ${number(credits)}.` : business.ai_enabled ? 'Kredit AI habis. Tambah di Settings, bagian Telegram & AI.' : 'Ingin dibuatkan AI? Aktifkan di Settings, bagian Telegram & AI.')}</p>
        </div>
        <aside className="campaign-preview-column" aria-label="Pratinjau pesan WhatsApp">
          <div className="campaign-preview-header"><h3>Pratinjau</h3><span className="campaign-preview-recipient">{first ? `Untuk ${first.name}` : 'Contoh penerima'}</span></div>
          <div className="campaign-wa-preview">
            <div className="campaign-wa-head"><div className="campaign-wa-avatar" aria-hidden="true">{initial(business.name)}</div><div className="campaign-wa-business"><strong>{business.name}</strong><small>Akun bisnis</small></div><span className="campaign-wa-mark" aria-hidden="true"><Icon name="whatsapp" /></span></div>
            <div className="campaign-wa-chat"><span className="campaign-wa-day">Hari ini</span><div className="campaign-wa-bubble"><div className="campaign-wa-message">{personalize(message.trim() || 'Pesan kampanye kamu akan muncul di sini.', levels, first, levelId)}</div><time className="campaign-wa-time">{clock.format(new Date())}</time></div></div>
          </div>
          <p className="campaign-wa-note">Simulasi tampilan pesan pada perangkat pelanggan.</p>
        </aside>
      </div>
      {ready && <p className="campaign-review" role="status">Periksa: simulasi pengiriman kepada {number(people.length)} pelanggan dengan izin promo. Biaya {rupiah(cost)}, sisa saldo {rupiah(business.balance - cost)}. Tidak ada pesan WhatsApp nyata yang dikirim.</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      {deleting ? (
        <div className="campaign-delete-confirm" role="group" aria-label="Konfirmasi hapus draft"><div><strong>Hapus draft ini?</strong><small>Draft yang dihapus tidak dapat dikembalikan.</small></div>
          <div className="campaign-delete-confirm-actions"><button type="button" className="btn" autoFocus onClick={() => setDeleting(false)}>Batal</button>
            <button type="button" className="btn danger-btn" disabled={busy} onClick={() => void run(async () => { await act('delete_campaign', { p_campaign: id }); toast('Draft campaign dihapus.') })}>Hapus draft</button></div></div>
      ) : (
        <div className="modal-actions">
          {id && <button type="button" className="btn campaign-delete" disabled={busy} onClick={() => setDeleting(true)}><Icon name="trash" size={16} />Hapus draft</button>}
          <button type="button" className="btn campaign-cancel" onClick={onClose}>Batal</button>
          <button type="button" className="btn" disabled={busy || drafting} onClick={() => { const stop = problem(); if (stop) setError(stop); else void run(async () => { await save(); toast('Draft campaign disimpan.') }) }}>Simpan draft</button>
          <button type="button" className="btn primary" disabled={busy || drafting} onClick={send}>{busy ? 'Menyimpan…' : ready ? 'Konfirmasi simulasi' : 'Periksa pengiriman'}</button>
        </div>
      )}
    </Dialog>
  )
}
