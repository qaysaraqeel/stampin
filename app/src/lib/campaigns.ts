import type { Activity, Campaign, Level, Member, Proposal } from './types'

/** How long a message stays on the customer's card, the same as in private.card_notes. */
export const cardDays = 14
const dayMs = 86_400_000

export type SegmentKey = 'new' | 'loyal' | 'almost' | 'atRisk' | 'inactive' | 'all'
type Segment = { label: string; hint: string; name: string; short: [title: string, reason: string]; message: string }
export const segments: Record<SegmentKey, Segment> = {
  new: { label: 'Member baru', hint: 'Terdaftar ≤ 7 hari', name: 'Selamat bergabung', short: ['Sambut member baru.', 'Member baru dalam 7 hari terakhir.'],
    message: 'Halo {nama}! Selamat bergabung di program loyalty {bisnis}. Yuk, kumpulkan stamp di kunjungan berikutnya dan nikmati reward.' },
  loyal: { label: 'Member loyal', hint: '≥ 4 kunjungan dalam 30 hari', name: 'Terima kasih, pelanggan setia', short: ['Apresiasi pelanggan setia.', 'Minimal 4 kunjungan dalam 30 hari.'],
    message: 'Halo {nama}! Terima kasih sudah rutin mampir ke {bisnis} dan jadi {level} kami. Kami tunggu kunjungan berikutnya, ya!' },
  almost: { label: 'Hampir reward', hint: 'Progres kartu ≥ 75%', name: 'Sedikit lagi dapat reward', short: ['Sedikit lagi reward.', 'Progres kartu ≥75%. Ingatkan reward mereka.'],
    message: 'Halo {nama}! Reward kamu di {bisnis} sudah semakin dekat. Yuk mampir lagi dan lanjutkan koleksi stamp kamu! {naik_level}' },
  atRisk: { label: 'Mulai jarang datang', hint: '14–29 hari sejak kunjungan terakhir', name: 'Kami kangen kamu', short: ['Ajak mereka kembali.', 'Pelanggan rutin mulai jarang berkunjung.'],
    message: 'Halo {nama}! Sudah lama kita tidak bertemu. Kami kangen nih di {bisnis}. Mampir lagi dan lanjutkan perjalanan loyalty kamu, ya!' },
  inactive: { label: 'Tidak aktif', hint: 'Tidak berkunjung ≥ 30 hari', name: 'Yuk mampir lagi', short: ['Sapa mereka lagi.', 'Tidak berkunjung selama 30 hari atau lebih.'],
    message: 'Halo {nama}! Apa kabar? Kartu loyalty kamu di {bisnis} masih bisa diakses. Yuk mampir lagi kalau ada waktu!' },
  all: { label: 'Semua member', hint: 'Semua yang menyetujui promo', name: 'Kabar terbaru', short: ['Tetap terhubung.', 'Bagikan kabar terbaru kepada member.'],
    message: 'Halo {nama}! Ada kabar dari {bisnis} untuk pelanggan setia kami. Kami tunggu kunjungan kamu berikutnya!' },
}
export const segmentKeys = Object.keys(segments) as SegmentKey[]
/** Which recommendation comes first when several have someone to write to. */
export const recommendOrder: SegmentKey[] = ['inactive', 'atRisk', 'almost', 'new', 'loyal', 'all']

/** Finds who would receive a campaign, with the rules of private.audience. The database decides again when sending. */
export function audienceFinder(members: Member[], activities: Activity[], now = Date.now()) {
  const history = new Map<number, { visits: number; recent: number; joined: number; last: number }>()
  for (const a of activities) {
    if (a.type !== 'new' && a.type !== 'stamp') continue
    const time = Date.parse(a.created_at), h = history.get(a.member_id) ?? { visits: 0, recent: 0, joined: Infinity, last: 0 }
    if (a.type === 'new') h.joined = Math.min(h.joined, time)
    else { h.visits++; if (now - time <= 30 * dayMs) h.recent++ }
    h.last = Math.max(h.last, time)
    history.set(a.member_id, h)
  }
  const allowed = members.filter(m => m.marketing_consent && m.consent).toSorted((a, b) => a.id - b.id)
  return (segment: SegmentKey, level: number | null = null) => allowed.filter(m => {
    if (level !== null && m.level !== level) return false
    if (segment === 'all') return true
    if (segment === 'almost') return m.active.earned >= m.active.goal * .75 && m.active.earned < m.active.goal
    const h = history.get(m.id)
    if (!h) return false
    const away = (now - h.last) / dayMs
    return segment === 'new' ? now - h.joined <= 7 * dayMs : segment === 'loyal' ? h.recent >= 4
      : segment === 'atRisk' ? h.visits >= 2 && away >= 14 && away < 30 : away >= 30
  })
}

/** An approved proposal of Sapain as a row in the campaign history. */
export const sapainCampaign = (p: Proposal, members: Member[]): Campaign => ({
  id: p.id, name: segments[p.segment as SegmentKey].name, channel: 'card', segment: p.segment!, level: null, level_missing: false, level_name: null, message: p.message!, status: 'sent', cost: 0,
  recipients: p.recipients.map(({ id }) => ({ id, name: members.find(m => m.id === id)?.name ?? 'Member dihapus' })), sent_at: p.decided_at, withdrawn_at: p.status === 'withdrawn' ? p.decided_at : null, updated_at: p.decided_at!, sapain: true,
})

/** Ids of recipients who visited after the campaign was sent. Not proof that the message brought them back. */
export function returned(campaign: Campaign, activities: Activity[]) {
  if (!campaign.sent_at) return []
  const sent = Date.parse(campaign.sent_at), came = new Set(activities.filter(a => a.type === 'stamp' && Date.parse(a.created_at) > sent).map(a => a.member_id))
  return campaign.recipients.map(person => person.id).filter(id => came.has(id))
}

export const messageTemplate = (segment: SegmentKey, business: string) => segments[segment].message.replaceAll('{bisnis}', () => business)

/** `live` means customers can see it on their card now. */
export function campaignStatus(c: Campaign, now = Date.now()): { text: string; live?: boolean } {
  if (c.status === 'draft') return { text: 'Draft' }
  if (c.channel !== 'card') return { text: 'Dikirim · demo' }
  if (c.withdrawn_at) return { text: 'Ditarik' }
  return now - Date.parse(c.sent_at!) < cardDays * dayMs ? { text: 'Tampil di kartu', live: true } : { text: 'Selesai' }
}

/** The message as one member would read it. The top level has no next level, so {naik_level} disappears there. */
export function personalize(message: string, levels: Level[], member?: Member, level?: number | null) {
  const at = Math.max(0, levels.findIndex(l => l.id === (member?.level ?? level))), next = levels[at + 1]
  return message.replaceAll('{nama}', () => member?.name ?? 'Pelanggan').replaceAll('{level}', () => levels[at]!.name)
    .replace(/ ?\{naik_level\}/g, () => next ? ` Begitu kartu penuh, kamu naik ke level ${next.name}.` : '').trim()
}

export function targetText(campaign: Campaign, levels: Level[]) {
  const level = campaign.level_missing ? 'pilih level lagi' : campaign.level === null ? '' : campaign.status === 'sent' ? campaign.level_name : levels.find(l => l.id === campaign.level)?.name
  return segments[campaign.segment as SegmentKey].label + (level ? ` · ${level}` : '')
}
