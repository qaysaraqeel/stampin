import { describe, expect, it } from 'vitest'
import { activityCsv, activityId, filterActivities, invalidRange, noLogFilter, undoPlan } from '../src/lib/activity'
import { csvCell } from '../src/lib/csv'
import { joinMembers } from '../src/lib/members'
import type { Activity, DashboardData } from '../src/lib/types'
import { openDb, OWNER } from './db'

const act = (id: number, over: Partial<Activity> = {}) => ({ id, type: 'stamp', member_id: 1, name: 'Rani', card_id: '132400000001', operator: 'Dina', detail: '', created_at: '2026-12-22T04:00:00Z', ...over }) as Activity
const now = Date.parse('2026-12-22T05:00:00Z')

describe('filter Activity', () => {
  const list = [act(4), act(3, { type: 'void', was: 'stamp', name: 'Bima', card_id: '132400000099' }), act(2, { type: 'reward', operator: 'Admin Kris', created_at: '2026-12-15T17:00:00Z' }), act(1, { type: 'new', created_at: '2026-12-15T16:59:59Z' })]
  const ids = (over: object) => filterActivities(list, { ...noLogFilter, ...over }, now).map(a => a.id)
  it('mencari nama, nomor kartu, dan Activity ID', () => {
    expect([ids({ query: ' bim ' }), ids({ query: '1324 0000 0099' }), ids({ query: 'act-000002' }), ids({ query: 'zz' })]).toEqual([[3], [3], [2], []])
  })
  it('yang dibatalkan tetap ada di jenis asalnya', () => {
    expect([ids({ type: 'stamp' }), ids({ type: 'reward' }), ids({ operator: 'Admin Kris' })]).toEqual([[4, 3], [2], [2]])
  })
  it('tanggal mengikuti WIB, kedua ujung ikut dihitung', () => {
    expect([ids({ period: 'today' }), ids({ period: '7' }), ids({ period: '30' })]).toEqual([[4, 3], [4, 3, 2], [4, 3, 2, 1]])
    expect(ids({ period: 'custom', from: '2026-12-15', to: '2026-12-16' })).toEqual([2, 1])
    expect(ids({ period: 'custom', to: '2026-12-15' })).toEqual([1])
    expect(ids({ period: 'custom' })).toHaveLength(4)
    expect(invalidRange({ ...noLogFilter, period: 'custom', from: '2026-12-16', to: '2026-12-15' })).toBe(true)
    expect(ids({ period: 'custom', from: '2026-12-16', to: '2026-12-15' })).toEqual([])
  })
})

it('CSV aman dari rumus, tanda kutip, dan baris baru', () => {
  expect(['=1+1', ' +62', '-3', '@a', 'a "b"', null, 0].map(csvCell)).toEqual([`"'=1+1"`, `"' +62"`, `"'-3"`, `"'@a"`, '"a ""b"""', '""', '"0"'])
  const lines = activityCsv([act(7, { before: 0, after: 1, goal: 10 })]).split('\r\n')
  expect(lines).toHaveLength(2)
  expect(lines[0]!.startsWith('\uFEFF"Activity ID"')).toBe(true)
  expect(lines[1]).toBe('"ACT-000007","Rani","1324 0000 0001","","Stamp diberikan","","Dina","22 Des 2026 · 11.00.00 WIB","0","1","10","","",""')
  expect(activityId(act(1234567))).toBe('ACT-1234567')
})

it('tawaran pembatalan sama dengan keputusan database', async () => {
  const db = await openDb()
  // Also a full card whose next card is empty, one that was redeemed, and a corrected card.
  await db.stamp((await db.active((await db.member('Rani')).id)).id)
  const fahri = await db.member('Fahri')
  await db.call('correct_stamp', { p_operator: OWNER, p_member: fahri.id, p_count: 1, p_reason: 'x' })
  const data = await db.call<DashboardData>('load_dashboard'), members = joinMembers(data)
  const some = data.activities.filter((a, i) => i < 400 || a.type === 'reward'), offered = { yes: 0, block: 0 }
  for (const a of some) {
    const plan = undoPlan(a, members.find(m => m.id === a.member_id), data.activities)
    await db.pg.exec('begin')
    const error = await db.call('undo_activity', { p_operator: OWNER, p_activity: a.id, p_reason: 'x' }).then(() => null, (e: Error) => e.message)
    await db.pg.exec('rollback')
    expect(error === null, `${a.type} ${a.id}: ${error}`).toBe(Boolean(plan && 'note' in plan))
    if (plan && 'block' in plan) { expect(error).toBe(plan.block); offered.block++ } else if (plan) offered.yes++
  }
  expect(offered.yes).toBeGreaterThan(100)
  expect(offered.block).toBeGreaterThan(20)
  await db.pg.close()
}, 30_000)
