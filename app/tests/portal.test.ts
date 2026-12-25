import { afterAll, beforeAll, expect, it } from 'vitest'
import { joinMembers } from '../src/lib/members'
import { customerMessage, previewMessage, type PortalData } from '../src/lib/portal'
import type { DashboardData } from '../src/lib/types'
import { openDb, type Db } from './db'

let db: Db
beforeAll(async () => { db = await openDb() })
afterAll(() => db.pg.close())

it('halaman pelanggan dan pratinjau dashboard menampilkan data yang sama', async () => {
  const data = await db.call<DashboardData>('load_dashboard'), rani = joinMembers(data).find(m => m.name === 'Rani')!
  const open = customerMessage(await db.call<PortalData>('portal_open', { p_token: rani.portal_token }, 'anon'))!
  expect(open.active).toMatchObject({ earned: 9, done: false })
  expect(open.history.at(-1)).toMatchObject({ earned: 10, redeemed: false, expired: false })
  expect({ ...open, seenLevel: 0, notes: [] }).toEqual({ ...previewMessage(rani, data.levels), seenLevel: 0 })
})
it('pelanggan memilih wajah setelah verifikasi, dan dashboard ikut melihatnya', async () => {
  const { token } = await db.join('Pemilih Wajah', '081299990002')
  const pick = (p_face: number | null, p_token = token) => db.call<boolean>('portal_set_face', { p_token, p_face }, 'anon')
  const saved = async () => customerMessage(await db.call<PortalData>('portal_open', { p_token: token }, 'anon'))?.member.face
  expect(await pick(4)).toBe(false)
  await db.call('portal_verify', { p_token: token, p_code: '246810' }, 'anon')
  expect(await saved()).toBeNull()
  expect(await pick(4)).toBe(true)
  for (const wrong of [0, 10, null]) expect(await pick(wrong)).toBe(false)
  expect(await pick(4, 'salah')).toBe(false)
  expect(await saved()).toBe(4)
  const { members } = await db.call<DashboardData>('load_dashboard')
  expect(members.filter(m => m.face !== null).map(m => [m.name, m.face])).toEqual([['Pemilih Wajah', 4]])
})
it('sebelum OTP tidak ada data kartu', async () => {
  const { token } = await db.join('Baru Sekali', '081299990001')
  const locked = await db.call<PortalData>('portal_open', { p_token: token }, 'anon')
  expect(Object.keys(locked).sort()).toEqual(['business', 'phone_hint', 'verified'])
  expect(customerMessage(locked)).toBeNull()
  await db.call('portal_verify', { p_token: token, p_code: '246810' }, 'anon')
  expect(customerMessage(await db.call<PortalData>('portal_open', { p_token: token }, 'anon'))?.member.phone).toBe('+62 812 9999 0001')
})
type Story = { address: string; top: number | null; visits: number[][] }
it('cerita kunjungan hanya menghitung stamp sendiri yang sah dalam setahun', async () => {
  const story = (p_token: string) => db.call<Story | null>('portal_story', { p_token }, 'anon')
  const { member_id, token } = await db.join('Si Paling Jumat', '081299990003')
  expect(await story(token)).toBeNull()
  expect(await story('salah')).toBeNull()
  await db.call('portal_verify', { p_token: token, p_code: '246810' }, 'anon')
  expect(await story(token)).toMatchObject({ top: null, visits: Array(7).fill([0, 0, 0, 0]) })
  // The last Friday before today, Jakarta time; 23:30 there is still Friday although the UTC day differs from other hours.
  const visit = (time: string, weeks: number, type = 'stamp') => db.rows(`insert into activities (business_id, type, member_id, name, operator, created_at)
    values (1, $1, $2, 'x', 'x', ((date_trunc('week', now() at time zone 'Asia/Jakarta') - interval '3 days' - make_interval(weeks => $3)) + $4::interval) at time zone 'Asia/Jakarta')`, [type, member_id, weeks, time])
  await visit('00:30', 0); await visit('12:00', 1); await visit('14:59', 2); await visit('17:00', 3); await visit('23:30', 4)
  await visit('12:00', 5, 'void'); await visit('12:00', 60)
  const own = (await story(token))!
  expect(own.visits).toEqual([0, 1, 2, 3, 4, 5, 6].map(d => d === 4 ? [1, 2, 1, 1] : [0, 0, 0, 0]))
  expect(own.address).toBe('Malang, Jawa Timur')
  for (let i = 0; i < 60; i++) await visit('12:00', i % 40)
  expect((await story(token))!.top).toBe(5)
  const members = (await db.call<DashboardData>('load_dashboard')).members, shown = []
  for (const m of members.filter(m => m.verified).slice(0, 60)) shown.push((await story(m.portal_token))!.top)
  expect(shown.every(top => top === null || (top % 5 === 0 && top > 0 && top <= 25))).toBe(true)
  expect(shown).toContain(null)
})
