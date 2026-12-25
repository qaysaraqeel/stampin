import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useDashboard } from '../lib/dashboard'
import { cardId, number } from '../lib/format'
import MemberAvatar from './MemberAvatar'
import { readyRewards, rewardAvailable, rewardState } from '../lib/members'
import { afterFull, findCard, needsAmount, normalizeScanId, recentStamp, stampCount } from '../lib/scan'
import Camera from './Camera'
import { Dialog } from './Dialog'
import Icon from './Icon'
import './scan.css'

type StampResult = { full: boolean; level_up: string | null }
const hint = 'Pindai QR dari layar pelanggan, atau ketik Card ID.'

export default function ScanDialog({ onClose }: { onClose: () => void }) {
  const { act, activities, levels, members, program, reload, toast } = useDashboard()
  const [input, setInput] = useState('')
  const [id, setId] = useState<string | null>(null)
  // The active card to return to after a reward that was opened from it.
  const [back, setBack] = useState<string | null>(null)
  const [amount, setAmount] = useState('')
  const [repeat, setRepeat] = useState(false)
  const [busy, setBusy] = useState(false)
  const [camera, setCamera] = useState(false)
  const [note, setNote] = useState({ text: hint, error: false })
  const confirm = useRef<HTMLButtonElement>(null), lookup = useRef(0)

  const found = findCard(members, id)

  async function verify(raw: string, from: string | null = null) {
    const turn = ++lookup.current, wanted = normalizeScanId(raw)
    setId(null)
    setBack(from)
    setAmount('')
    setRepeat(false)
    if (!wanted) return setNote({ text: 'Masukkan Card ID 12 digit yang valid.', error: true })
    if (!findCard(members, wanted)) {
      // The card may have been issued on another device a moment ago.
      setNote({ text: 'Mencari kartu…', error: false })
      const fresh = await reload()
      if (turn !== lookup.current) return
      if (!fresh) return setNote({ text: 'Data belum bisa dimuat. Periksa koneksi, lalu coba lagi.', error: true })
      if (!findCard(fresh, wanted)) return setNote({ text: 'Kartu tidak ditemukan dalam data bisnis ini.', error: true })
    }
    setInput(cardId(wanted))
    setId(wanted)
    setNote({ text: 'Periksa kartu sebelum konfirmasi.', error: false })
  }

  // USB and Bluetooth scanners type into the field, so a complete ID is looked up without pressing Enter.
  useEffect(() => {
    if (id || !normalizeScanId(input)) return
    const timer = setTimeout(() => void verify(input), 180)
    return () => clearTimeout(timer)
    // Only typing starts a lookup, so nothing else belongs in the list below.
  }, [input])

  function type(value: string) {
    lookup.current++
    setInput(value)
    setId(null)
    setBack(null)
    setNote({ text: hint, error: false })
  }
  function submit(event: FormEvent) {
    event.preventDefault()
    void verify(input)
  }

  const isStamp = found?.kind === 'stamp', withAmount = isStamp && needsAmount(found.card)
  const paused = isStamp && program.status === 'paused'
  const adds = isStamp && !paused ? stampCount(found.card, Number(amount)) : 0
  const recent = adds > 0 ? recentStamp(activities, found!.member.id) : undefined
  const allowed = isStamp ? adds > 0 && (!recent || repeat) : Boolean(found && rewardAvailable(found.card))

  async function save() {
    if (!found || !allowed || busy) return
    setBusy(true)
    try {
      if (isStamp) {
        const result = await act<StampResult>('give_stamp', { p_card: found.card.id, p_amount: withAmount ? Number(amount) : null, p_repeat: repeat })
        toast(result.level_up ? `Kartu penuh! Reward tersedia & naik ke level ${result.level_up}.` : result.full ? 'Kartu penuh! Reward tersedia & kartu baru diterbitkan.' : 'Stamp ditambahkan.')
        return onClose()
      }
      await act('redeem_reward', { p_card: found.card.id })
      toast('Reward ditukar.')
      if (!back) return onClose()
      await verify(back)
      setNote({ text: 'Reward ditukar. Lanjut beri stamp, atau tutup kalau sudah selesai.', error: false })
    } catch (error) {
      setNote({ text: (error as Error).message, error: true })
    }
    setBusy(false)
  }

  function result() {
    if (!found) return ''
    const { card, member } = found
    if (!isStamp) return card.redeemed ? 'Reward sudah ditukar.' : allowed ? 'Konfirmasi setelah hadiah diberikan kepada pelanggan.' : 'Reward sudah kedaluwarsa.'
    if (paused) return 'Program sedang dijeda.'
    const full = adds > 0 && adds === card.goal - card.earned
    const text = adds > 0 ? `+${adds} stamp akan ditambahkan.${full ? ` Kartu penuh, ${afterFull(member, levels)}.` : ''}` : 'Masukkan nominal yang memenuhi aturan.'
    const rule = [card.method === 'spend' && `Rp${number(card.spend)} / stamp.`, card.minimum > 0 && `Minimum Rp${number(card.minimum)}.`].filter(Boolean).join(' ')
    return withAmount ? `${text} ${rule}` : text
  }

  const rewards = isStamp ? found.member.history.filter(card => rewardAvailable(card)) : []
  const sample = members.find(member => member.name === 'Rani') ?? members.find(member => readyRewards(member) > 0) ?? members[0]
  const sampleReward = sample?.history.find(card => rewardAvailable(card))
  const minutes = recent ? Math.floor((Date.now() - Date.parse(recent.created_at)) / 60_000) : 0
  const status = note.error ? 'error' : found ? 'verified' : ''

  return (
    <Dialog id="scan-dialog" className="scan-dialog" title="Scan kartu" onClose={onClose}>
      <div className="scan-ready">
        <span className="scan-ready-icon"><Icon name="scan" size={22} /></span>
        <div><strong>{found ? 'Kartu terverifikasi' : note.error ? 'Kartu belum terverifikasi' : 'Siap memindai'}</strong><small>Kamera, scanner USB, atau ketik Card ID</small></div>
        <span className={`scan-indicator ${status}`} aria-hidden="true" />
      </div>
      {camera
        ? <Camera onClose={() => setCamera(false)} onError={text => { setCamera(false); setNote({ text, error: true }) }}
            onRead={text => {
              if (!normalizeScanId(text)) return setNote({ text: 'QR ini bukan kartu Stampin.', error: true })
              setCamera(false)
              void verify(text)
            }} />
        : <button type="button" className="btn scan-camera-open" onClick={() => { type(''); setCamera(true) }}><Icon name="scan" size={17} /> Buka kamera</button>}
      <form onSubmit={submit}>
        <label className="field scan-field">Card ID
          <div className="scan-input-row">
            <input type="text" id="scan-card-id" inputMode="numeric" autoComplete="off" spellCheck={false} maxLength={24} autoFocus required
              placeholder="Pindai QR atau masukkan 12 digit" aria-label="Card ID" aria-invalid={note.error} value={input}
              onChange={e => type(e.target.value)} onFocus={e => e.target.select()} />
            <button type="submit" className="btn">Verifikasi</button>
          </div>
        </label>
      </form>
      <p className={note.error ? 'scan-feedback error' : 'scan-feedback'} role="status" aria-live="polite">{note.text}</p>
      {found && (
        <div className="scan-preview">
          <div className="scan-member">
            <MemberAvatar member={found.member} />
            <div className="scan-identity"><strong>{found.member.name}</strong><small>{cardId(found.card.id)} · Level {found.card.level_no} {found.card.level}</small></div>
            <span className={isStamp || allowed ? 'status' : 'status paused'}>{isStamp ? 'Aktif' : rewardState(found.card)}</span>
          </div>
          <div className="scan-progress">
            <div><small>Progres kartu</small><strong>{found.card.earned}/{found.card.goal} Stamp</strong></div>
            <div className="progress-track"><i style={{ width: `${found.card.earned / found.card.goal * 100}%` }} /></div>
          </div>
          {!isStamp && <div className="scan-reward"><small>Reward</small><strong>{found.card.reward}</strong>{found.card.terms && <small>{found.card.terms}</small>}</div>}
          {withAmount && <label className="field">Nominal pembelian (Rp)
            <input type="number" id="scan-amount" inputMode="numeric" min={0} max={100_000_000} step={1} placeholder="0" value={amount} onChange={e => setAmount(e.target.value)} /></label>}
          <div className="scanner-result">{result()}</div>
          {recent && <label className="consent scan-repeat"><input type="checkbox" checked={repeat} onChange={e => setRepeat(e.target.checked)} />
            <span>{found.member.name} baru dapat stamp {minutes ? `${minutes} menit` : 'kurang dari 1 menit'} lalu. Centang kalau ini pembelian baru.</span></label>}
          {(rewards.length > 0 || back) && (
            <div className="scan-rewards">
              {rewards.length > 0 && <strong>{rewards.length} reward siap ditukar</strong>}
              {rewards.map(card => (
                <div key={card.id} className="scan-reward-item">
                  <div><span>{card.reward}</span><small>Level {card.level_no}, {card.level}</small></div>
                  <button type="button" className="btn" disabled={busy} aria-label={`Tukar ${card.reward}, Level ${card.level_no}, ${card.level}`}
                    onClick={() => { void verify(card.id, found.card.id); confirm.current!.focus() }}>Tukar</button>
                </div>
              ))}
              {back && <button type="button" className="text-btn" disabled={busy} onClick={() => void verify(back)}>Kembali ke kartu aktif</button>}
            </div>
          )}
        </div>
      )}
      {sample && !found && (
        <details className="scan-examples"><summary>Coba tanpa kamera</summary>
          <div className="scan-examples-list">
            {[{ card: sample.active, label: 'Kartu aktif' }, ...(sampleReward ? [{ card: sampleReward, label: 'Reward tersedia' }] : [])].map(({ card, label }) => (
              <button key={card.id} type="button" className="scan-example" onClick={() => void verify(card.id)}>
                <div><strong>{sample.name} · {label}</strong><small>{cardId(card.id)}</small></div><span className="scan-example-arrow">↗</span>
              </button>
            ))}
          </div>
        </details>
      )}
      <div className="modal-actions">
        <button className="btn" type="button" onClick={onClose}>Batal</button>
        <button ref={confirm} className="btn primary" type="button" id="confirm-scan" disabled={busy || !allowed} onClick={() => void save()}>
          {busy ? 'Menyimpan…' : !found ? 'Konfirmasi' : isStamp ? 'Konfirmasi stamp' : 'Tukar reward'}</button>
      </div>
    </Dialog>
  )
}
