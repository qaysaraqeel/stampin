import { useEffect, useRef, useState } from 'react'
import type { Card } from '../lib/types'

export type CardFace = Pick<Card, 'business' | 'bio' | 'reward' | 'goal' | 'theme' | 'finish' | 'icon' | 'id' | 'cycle' | 'earned' | 'level' | 'level_no'> & { /** The customer's own face; without it the card shows the Stampin mark. */ face?: number | null }
/** Turns the card to one side when `count` changes. Without it every new card starts at the front. */
export type Turn = { side: 'front' | 'back'; count: number }

/** The 3D card from the prototype. It runs in its own page and gets its data by message. */
export default function CardFrame({ card, turn, className = 'card-frame', size }: { card: CardFace; turn?: Turn; className?: string; size?: 'wide' | 'overview' | 'login' }) {
  const ref = useRef<HTMLIFrameElement>(null), turned = useRef(-1)
  const [ready, setReady] = useState(false)
  const { business, bio, reward, goal, theme, finish, icon, id, cycle, earned, level, level_no: levelNo, face: chosen } = card
  const face = JSON.stringify({ business, bio, reward, goal, theme, finish, icon, id, cycle, earned, level, levelNo, face: chosen })
  useEffect(() => {
    if (!ready) return
    const side = turn && (turn.count === turned.current ? 'keep' : turn.side)
    turned.current = turn?.count ?? -1
    ref.current!.contentWindow!.postMessage({ type: 'stampin-preview', card: JSON.parse(face), side }, location.origin)
  }, [face, ready, turn])
  return <iframe ref={ref} className={className} src={size ? `/card.html?${size}` : '/card.html'} title="Kartu loyalitas 3D, geser atau ketuk untuk memutar" onLoad={() => setReady(true)} />
}

export const themeGradients: Record<string, string> = {
  aurora: 'radial-gradient(ellipse at 79% 37%,#e89059 0%,transparent 52%),radial-gradient(ellipse at 8% 8%,#af6fd4 0%,transparent 59%),linear-gradient(135deg,#2f49ac,#30337f 48%,#9c466e)',
  forest: 'linear-gradient(130deg,#17382e,#527b56,#b6b57e)',
  berry: 'linear-gradient(130deg,#561d49,#bc597a,#e1a5b9)',
  ocean: 'linear-gradient(130deg,#102858,#175789,#339fbd)',
  amber: 'linear-gradient(130deg,#713a32,#b16a31,#d09a54)',
  graphite: 'linear-gradient(130deg,#12131a,#44474d,#777c86)',
}
