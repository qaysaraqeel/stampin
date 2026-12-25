import { useMemo, useRef, useState } from 'react'
import { Dialog } from '../../components/Dialog'
import Icon from '../../components/Icon'
import { audienceFinder, cardDays, messageTemplate, personalize, segmentKeys, segments, type SegmentKey } from '../../lib/campaigns'
import { useDashboard } from '../../lib/dashboard'
import { number } from '../../lib/format'
import { aiLeft } from '../../lib/plan'
import { supabase } from '../../lib/supabase'
import type { Campaign } from '../../lib/types'
import Postcard from './Postcard'

const inserts = [['Nama', '{nama}'], ['Level', '{level}'], ['Ajakan naik level', '{naik_level}']] as const

/** Writes a new campaign for `segment`, or edits `draft`. Sending asks for a second click that shows how many customers get it. */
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
  const first = people[0]
  // Changes as soon as the text or a recipient changes, so a confirmation never covers something the owner has not seen.
  const signature = JSON.stringify([name, segment, level, message, people.map(member => member.id)]), ready = reviewed === signature

  const box = useRef<HTMLTextAreaElement>(null)
  /** Puts a placeholder where the cursor is. */
  function insert(value: string) {
    const field = box.current!
    if (message.length + value.length > 900) return
    field.setRangeText(value, field.selectionStart, field.selectionEnd, 'end')
    setMessage(field.value)
    field.focus()
  }
  const text = personalize(message.trim() || 'Pesan kampanye kamu akan muncul di sini.', levels, first, levelId)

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
    const stop = problem() || (!people.length ? 'Tidak ada pelanggan dengan persetujuan promo di target ini.' : '')
    if (stop) return setError(stop)
    setError('')
    if (!ready) return setReviewed(signature)
    void run(async () => {
      const count = await act<number>('send_campaign', { p_campaign: await save() })
      toast(`Pesan tampil di kartu ${number(count)} pelanggan.`)
    })
  }

  return (
    <Dialog id="campaign-dialog" className="campaign-dialog" title={draft ? 'Edit campaign' : 'Buat campaign'} onClose={onClose}>
      <div className="campaign-builder">
        <div className="campaign-editor">
          <label className="field">Nama campaign<input maxLength={70} placeholder="Nama campaign" value={name} onChange={e => setName(e.target.value)} /></label>
          <div className="campaign-target">
            <label className="field">Target penerima<span className="select-wrap"><select className="select" value={segment} disabled={drafting} onChange={e => setSegment(e.target.value as SegmentKey)}>{segmentKeys.map(key => <option key={key} value={key}>{segments[key].label}</option>)}</select><Icon name="down" size={15} /></span></label>
            <label className="field">Level<span className="select-wrap"><select className="select" value={level} disabled={drafting} onChange={e => setLevel(e.target.value)}>{level === '' && <option value="">Pilih level</option>}<option value="all">Semua level</option>
              {levels.map(l => <option key={l.id} value={l.id}>Level {l.no} · {l.name}</option>)}</select><Icon name="down" size={15} /></span></label>
          </div>
          <details className="campaign-audience"><summary><Icon name="members" size={16} /><strong>{number(people.length)} penerima</strong><Icon name="down" size={14} />
            <span>Gratis</span></summary>
            <p>{people.map(member => member.name).join(', ') || 'Tidak ada pelanggan dengan izin promo di target ini.'}</p></details>
          <div className="campaign-field-head"><label htmlFor="campaign-message">Pesan</label>
            <div className="campaign-draft">{useAi && <span className="select-wrap"><select className="select" aria-label="Gaya pesan AI" value={tone} disabled={drafting} onChange={e => setTone(e.target.value)}><option value="santai">Santai</option><option value="sopan">Sopan</option><option value="singkat">Singkat</option></select><Icon name="down" size={13} /></span>}
              <button type="button" className="text-btn" disabled={drafting || busy} onClick={() => void draftMessage()}><Icon name="sparkle" />{drafting ? 'Menulis…' : useAi ? 'Buat draft AI' : 'Pakai template'}</button></div></div>
          <div className="campaign-composer">
            <textarea id="campaign-message" ref={box} maxLength={900} placeholder="Tulis pesan..." readOnly={drafting} value={message} onChange={e => setMessage(e.target.value)} />
            <div className="campaign-composer-foot" role="group" aria-label="Sisipkan ke pesan">{inserts.map(([label, value]) => <button key={value} type="button" disabled={drafting} title={`Sisipkan ${value}`} onClick={() => insert(value)}><Icon name="plus" size={12} />{label}</button>)}
              <span>{message.length}/900</span></div>
          </div>
          <p className="campaign-draft-note" role="status">{drafted || (useAi ? `Draft AI memakai 1 kredit, tersisa ${number(credits)}.` : business.ai_enabled ? 'Kredit AI habis. Tambah di Settings, bagian Telegram & AI.' : 'Ingin dibuatkan AI? Aktifkan di Settings, bagian Telegram & AI.')}</p>
        </div>
        <aside className="campaign-preview-column" aria-label="Pratinjau pesan">
          <div className="campaign-preview-header"><h3>Pratinjau</h3><span className="campaign-preview-recipient">{first ? `Untuk ${first.name}` : 'Contoh penerima'}</span></div>
          <Postcard from={business.name} to={first}>{text}</Postcard>
          <p className="campaign-preview-note">Tampil di lonceng pelanggan paling lama {cardDays} hari{segment === 'all' || segment === 'loyal' ? '' : ', atau sampai mereka datang lagi'}.</p>
        </aside>
      </div>
      <div className="campaign-footer">
      {ready && <p className="campaign-review" role="status">Periksa: pesan ini akan benar-benar tampil di kartu {number(people.length)} pelanggan. Gratis, dan bisa kamu tarik kapan saja.</p>}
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
          <button type="button" className="btn primary" disabled={busy || drafting} onClick={send}>{busy ? 'Menyimpan…' : ready ? 'Tampilkan di kartu' : 'Periksa pengiriman'}</button>
        </div>
      )}
      </div>
    </Dialog>
  )
}
