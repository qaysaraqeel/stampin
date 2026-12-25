import { useEffect, useRef, useState, type PointerEvent } from 'react'
import Icon from '../../components/Icon'
import { still } from '../../components/intro'
import SapainFace from './SapainFace'
import { recommendOrder, segments, type SegmentKey } from '../../lib/campaigns'

/** With `sapain` the button asks Sapain. `waiting` is the segment of a proposal that still needs an answer. */
type Props = { counts: Record<SegmentKey, number>; sapain: boolean; waiting?: SegmentKey; onUse: (segment: SegmentKey) => void }
type Shown = { key: SegmentKey; leaving?: SegmentKey; motion?: 'next' | 'prev' }

/** A stack of suggestions: swipe it, use the arrow keys, or wait for the next one. */
export default function Recommendation({ counts, sapain, waiting, onUse }: Props) {
  const keys = waiting ? [waiting] : recommendOrder.filter(key => counts[key] > 0), size = keys.length
  const [shown, setShown] = useState<Shown>({ key: keys[0] ?? 'all' })
  const current = keys.includes(shown.key) ? shown.key : keys[0] ?? 'all'
  const stack = useRef<HTMLDivElement>(null), drag = useRef<{ id: number; x: number; y: number; dx: number; sideways: boolean } | null>(null)

  function step(by: 1 | -1) {
    if (size < 2) return
    setShown({ key: keys[(keys.indexOf(current) + by + size) % size]!, leaving: still() ? undefined : current, motion: by > 0 ? 'next' : 'prev' })
  }
  const latest = useRef(step)
  useEffect(() => { latest.current = step })
  useEffect(() => {
    if (size < 2 || still()) return
    const timer = setInterval(() => {
      const busy = drag.current || document.hidden || stack.current!.matches(':hover, :focus-within') || document.querySelector('dialog[open]')
      if (!busy) latest.current(1)
    }, 6000)
    return () => clearInterval(timer)
  }, [current, size])

  const slide = (x: number) => stack.current!.querySelector<HTMLElement>('.campaign-folder-card:not(.campaign-outgoing)')!.style.setProperty('--slide-x', `${x}px`)
  function onDown(e: PointerEvent) {
    if (size < 2 || e.button !== 0 || (e.target as Element).closest('button')) return
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, sideways: false }
    stack.current!.setPointerCapture(e.pointerId)
  }
  function onMove(e: PointerEvent) {
    const d = drag.current
    if (d?.id !== e.pointerId) return
    const dx = e.clientX - d.x, dy = e.clientY - d.y
    if (!d.sideways && Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) return finish(false) // the person is scrolling the page
    if (Math.abs(dx) > 7 && Math.abs(dx) > Math.abs(dy)) d.sideways = true
    if (!d.sideways) return
    d.dx = dx
    stack.current!.classList.add('dragging')
    slide(Math.max(-75, Math.min(75, dx * .65)))
  }
  function finish(done: boolean) {
    const d = drag.current
    if (!d) return
    drag.current = null
    stack.current!.classList.remove('dragging')
    slide(0)
    if (done && d.sideways && Math.abs(d.dx) > 42) step(d.dx < 0 ? 1 : -1)
  }

  const cover = (key: SegmentKey) => {
    const n = counts[key], at = keys.indexOf(key)
    return <>
      <div className="campaign-folder-cover"><div className="campaign-folder-tab">{sapain ? 'Rekomendasi Sapain' : 'Rekomendasi'}</div>
        {size > 1 && <div className="campaign-stack-controls"><div className="campaign-stack-dots" role="group" aria-label={`Rekomendasi ${at + 1} dari ${size}`}>{keys.map(k => <span key={k} aria-hidden="true" aria-current={k === key} />)}</div></div>}</div>
      <div className={`campaign-folder-body ${sapain ? 'sapain-body' : ''}`}><div><h3>{n ? segments[key].short[0] : 'Belum ada penerima.'}</h3><p>{n ? segments[key].short[1] : 'Belum ada member dengan izin promo.'}</p></div>
        {sapain && <span className="campaign-post-stamp sapain-stamp" aria-hidden="true"><span><SapainFace state={waiting ? 'tunggu' : 'siap'} /></span></span>}
        <div className="campaign-potential"><div><strong>{n}</strong><small>Target pelanggan</small></div>
          <button type="button" className="btn primary" disabled={!n && !waiting} onClick={() => onUse(key)}>{waiting ? 'Lihat usulan' : sapain ? 'Minta Sapain' : 'Gunakan rekomendasi'} <span className="campaign-action-arrow"><Icon name="arrow" /></span></button></div></div>
    </>
  }
  return (
    <section className="campaign-recommend" aria-label="Rekomendasi campaign">
      <div className="campaign-stack" ref={stack} data-tone={current} data-size={size} tabIndex={0} role="group" aria-label="Kartu rekomendasi. Geser atau gunakan tombol arah keyboard untuk melihat rekomendasi lain."
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={() => finish(true)} onPointerCancel={() => finish(false)} onLostPointerCapture={() => finish(false)}
        onKeyDown={e => { if (e.target === e.currentTarget && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { e.preventDefault(); step(e.key === 'ArrowRight' ? 1 : -1) } }}>
        <article key={current} className="campaign-folder-card" data-tone={current} data-motion={shown.key === current ? shown.motion : undefined}>{cover(current)}</article>
        {shown.leaving && shown.leaving !== current && (
          <article key="leaving" className="campaign-folder-card campaign-outgoing" data-tone={shown.leaving} data-exit={shown.motion} aria-hidden="true" inert
            onAnimationEnd={e => { if (e.target === e.currentTarget) setShown({ key: current }) }}>{cover(shown.leaving)}</article>
        )}
      </div>
    </section>
  )
}
