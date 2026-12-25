import { toCsv } from './csv'
import { readyRewards } from './members'
import { addDays, dayLabel, dayOf, weekdayOf, weekdays } from './stats'
import type { Activity, Level, Member } from './types'

const dayMs = 86_400_000
export type Range = { from: string; to: string; days: number }
export type Row = { member: Member; value: string }
type Count = [part: number, whole: number]

/** Both days included. Null when a day is missing, in the wrong order, in the future, or more than 366 days apart. */
export function makeRange(from: string, to: string, today = dayOf(Date.now())): Range | null {
  if (!from || !to || from > to || to > today) return null
  const days = Math.round((Date.parse(to) - Date.parse(from)) / dayMs) + 1
  return days > 366 ? null : { from, to, days }
}

/** Everything that is counted within one period. One "stamp" activity is one visit, however many stamps it gave. */
export function periodStats(activities: Activity[], range: Pick<Range, 'from' | 'to'>, now = Date.now()) {
  const end = Date.parse(`${range.to}T23:59:59.999+07:00`)
  const visits: Activity[] = [], unlocked: Activity[] = [], joined = new Set<number>(), visitors = new Set<number>(), returning = new Set<number>()
  const seen = new Set<number>(), redeemed = new Set<string>(), touched = new Set<string>(), rewards = { redeemed: 0, ready: 0, expired: 0 }
  let levelUps = 0
  for (const a of activities.toReversed()) { // oldest first
    if (Date.parse(a.created_at) > end) break
    const inside = dayOf(a.created_at) >= range.from
    if (a.type === 'reward') redeemed.add(a.card_id!)
    if (inside && ['new', 'stamp', 'unlock'].includes(a.type)) touched.add(a.card_id!)
    if (a.type === 'stamp') {
      if (inside) {
        visits.push(a)
        visitors.add(a.member_id)
        if (seen.has(a.member_id)) returning.add(a.member_id)
      }
      seen.add(a.member_id)
    }
    if (!inside) continue
    if (a.type === 'new') joined.add(a.member_id)
    if (a.type === 'level') levelUps++
    if (a.type === 'unlock') { unlocked.push(a); if (a.next_card_id) touched.add(a.next_card_id) }
  }
  for (const a of unlocked) rewards[redeemed.has(a.card_id!) ? 'redeemed' : a.expires_at && Date.parse(a.expires_at) <= Math.min(now, end) ? 'expired' : 'ready']++
  const counts: Record<Kpi, Count> = {
    repeat: [returning.size, visitors.size], redeem: [rewards.redeemed, unlocked.length],
    visits: [visits.length, visitors.size], completion: [unlocked.length, touched.size],
  }
  return { counts, rewards, visits, levelUps, joined: joined.size, returning: returning.size }
}
export type PeriodStats = ReturnType<typeof periodStats>

export type Kpi = 'repeat' | 'redeem' | 'visits' | 'completion'
export const kpis: { key: Kpi; title: string }[] = [
  { key: 'repeat', title: 'Kunjungan ulang' }, { key: 'redeem', title: 'Reward ditukar' }, { key: 'visits', title: 'Rata-rata kunjungan' }, { key: 'completion', title: 'Kartu selesai' },
]
const kpiValue = (key: Kpi, [part, whole]: Count) => whole ? part / whole * (key === 'visits' ? 1 : 100) : null
const decimals = (digits: number) => new Intl.NumberFormat('id-ID', { maximumFractionDigits: digits })
export function kpiText(key: Kpi, count: Count) {
  const value = kpiValue(key, count)
  return value == null ? '—' : key === 'visits' ? decimals(1).format(value) : `${decimals(0).format(value)}%`
}
export function kpiChange(key: Kpi, now: Count, before: Count) {
  const a = kpiValue(key, now), b = kpiValue(key, before)
  if (a == null || b == null) return { text: '—', trend: '' }
  const text = decimals(1).format(a - b), change = text === '-0' ? '0' : text
  return { text: `${a > b && change !== '0' ? '+' : ''}${change}${key === 'visits' ? '' : ' poin'}`, trend: change === '0' ? '' : a > b ? 'positive' : 'negative' }
}

/** At most seven intervals of equal length; the last one may be shorter. */
export function visitTrend(activities: Activity[], range: Range, now?: number) {
  const size = Math.ceil(range.days / Math.min(7, range.days))
  return Array.from({ length: Math.ceil(range.days / size) }, (_, i) => {
    const from = addDays(range.from, i * size), last = addDays(from, size - 1), to = last < range.to ? last : range.to
    const { joined, returning } = periodStats(activities, { from, to }, now)
    return { label: dayLabel(from), from, to, joined, returning }
  })
}
export function busyDays(visits: Activity[]) {
  const days = weekdays.map(label => ({ label, visits: 0 }))
  for (const a of visits) days[weekdayOf(dayOf(a.created_at))]!.visits++
  return days
}
export function cardProgress(members: Member[]) {
  const groups = ['0–25%', '26–50%', '51–75%', '76–99%'].map(label => ({ label, cards: 0 }))
  for (const { active } of members) {
    const share = active.earned / active.goal
    groups[share <= .25 ? 0 : share <= .5 ? 1 : share <= .75 ? 2 : 3]!.cards++
  }
  return groups
}

/** Whole days since each member's last visit, or since joining when there was none yet. */
export function daysAway(activities: Activity[], now = Date.now()) {
  const last = new Map<number, number>()
  for (const a of activities) if (a.type === 'new' || a.type === 'stamp') last.set(a.member_id, Math.max(last.get(a.member_id) ?? 0, Date.parse(a.created_at)))
  return (id: number) => last.has(id) ? Math.floor((now - last.get(id)!) / dayMs) : 0
}

export type SegmentKey = 'loyal' | 'almost' | 'unclaimed' | 'inactive'
export const segmentInfo: Record<SegmentKey, { title: string; description: string }> = {
  loyal: { title: 'Member paling loyal', description: 'Member dengan kunjungan loyalty terbanyak pada periode yang dipilih.' },
  almost: { title: 'Hampir dapat reward', description: 'Member dengan progres kartu aktif minimal 75% dan belum mencapai target.' },
  unclaimed: { title: 'Reward belum ditukar', description: 'Member dengan reward yang masih tersedia saat ini.' },
  inactive: { title: 'Member tidak aktif', description: 'Member yang telah terdaftar minimal 30 hari dan tidak mencatat kunjungan dalam 30 hari terakhir.' },
}
export function memberSegments(members: Member[], activities: Activity[], visits: Activity[], now = Date.now()): Record<SegmentKey, Row[]> {
  const away = daysAway(activities, now), count = new Map<number, number>()
  for (const a of visits) count.set(a.member_id, (count.get(a.member_id) ?? 0) + 1)
  const pick = (score: (member: Member) => number, value: (member: Member, score: number) => string) => members
    .map(member => ({ member, score: score(member) })).filter(row => row.score > 0).sort((a, b) => b.score - a.score)
    .map(({ member, score }) => ({ member, value: value(member, score) }))
  const progress = (m: Member) => m.active.earned / m.active.goal
  return {
    loyal: pick(m => count.get(m.id) ?? 0, (_, n) => `${n} kunjungan`).slice(0, 20),
    almost: pick(m => progress(m) >= .75 ? progress(m) : 0, m => `${m.active.earned}/${m.active.goal} stamp`),
    unclaimed: pick(m => readyRewards(m, now), (_, n) => `${n} reward`),
    inactive: pick(m => away(m.id) >= 30 ? away(m.id) : 0, (_, days) => `${days} hari`),
  }
}
/** Members per level right now. In a level's list, whoever has been away longest comes first. */
export function levelGroups(levels: Level[], members: Member[], activities: Activity[], now = Date.now()) {
  const away = daysAway(activities, now), gone = (m: Member) => away(m.id) >= 30 ? away(m.id) : 0
  return levels.map(level => {
    const list = members.filter(m => m.level === level.id).sort((a, b) => gone(b) - gone(a))
    return { ...level, count: list.length, away: list.filter(gone).length,
      rows: list.map((member): Row => ({ member, value: `${member.active.earned}/${member.active.goal} stamp${gone(member) ? ` · ${gone(member)} hari tidak datang` : ''}` })) }
  })
}

export function analyticsReport({ levels, members, activities }: { levels: Level[]; members: Member[]; activities: Activity[] }, range: Range, now = Date.now()) {
  const stats = periodStats(activities, range, now)
  return {
    range, stats, previous: periodStats(activities, { from: addDays(range.from, -range.days), to: addDays(range.from, -1) }, now),
    trend: visitTrend(activities, range, now), progress: cardProgress(members), peak: busyDays(stats.visits),
    segments: memberSegments(members, activities, stats.visits, now), levels: levelGroups(levels, members, activities, now),
  }
}
export type Report = ReturnType<typeof analyticsReport>

export const rewardLabels = { redeemed: 'Ditukar', ready: 'Siap ditukar', expired: 'Kedaluwarsa' }
export function analyticsCsv({ range, stats, previous, trend, progress, peak, segments, levels }: Report, source: string) {
  return toCsv([
    ['Stampin Analytics', source], ['Periode', range.from, range.to],
    ['Ringkasan', 'Periode ini', 'Periode sebelumnya', 'Pembilang', 'Penyebut'], ...kpis.map(({ key, title }) => [title, kpiText(key, stats.counts[key]), kpiText(key, previous.counts[key]), ...stats.counts[key]]), [],
    ['Interval mulai', 'Interval akhir', 'Member baru', 'Member kembali'], ...trend.map(x => [x.from, x.to, x.joined, x.returning]), [],
    ['Progres kartu aktif', 'Jumlah kartu'], ...progress.map(x => [x.label, x.cards]), [],
    ['Status reward', 'Jumlah'], ...Object.entries(rewardLabels).map(([key, label]) => [label, stats.rewards[key as keyof typeof rewardLabels]]), [],
    ['Hari', 'Kunjungan'], ...peak.map(x => [x.label, x.visits]), [],
    ['Level', 'Nama level', 'Jumlah member', 'Tidak datang 30 hari atau lebih'], ...levels.map(l => [l.no, l.name, l.count, l.away]), ['Naik level dalam periode', stats.levelUps], [],
    ['Segmen member', 'Jumlah'], ...Object.entries(segments).map(([key, rows]) => [segmentInfo[key as SegmentKey].title, rows.length]),
  ])
}
