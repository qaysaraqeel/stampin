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
  expect({ ...open, seenLevel: 0 }).toEqual({ ...previewMessage(rani, data.levels), seenLevel: 0 })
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
