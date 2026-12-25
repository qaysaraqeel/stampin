import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from 'vitest'
import { cleanTip, plainTip, prompt, report } from '../supabase/functions/telegram/report'
import { CASHIER, openDb, OWNER, type Db } from './db'

let db: Db
const server = <T = any>(name: string, args = {}) => db.call<T>(name, args, 'service_role')
const state = async () => (await db.call<any>('load_dashboard')).telegram
const link = () => db.call<string>('telegram_link', { p_operator: OWNER })
const join = (code: string, chat = 77) => server('telegram_connect', { p_code: code, p_chat: chat, p_name: '@kris' })
/** Connects and picks the hour it is now, so the report is due. */
async function ready(shift = 0) {
  await join(await link())
  const { hour } = await db.one("select extract(hour from now() at time zone 'Asia/Jakarta')::int as hour")
  await db.rows('update private.telegram set hour = $1', [Math.max(0, hour - shift)])
  return hour as number
}
async function refuse(work: () => Promise<unknown>, message: RegExp) {
  await db.pg.exec('savepoint s')
  let text = 'tidak ditolak'
  try { await work() } catch (error) { text = (error as Error).message; await db.pg.exec('rollback to s; reset role') }
  expect(text).toMatch(message)
}
beforeAll(async () => { db = await openDb() }, 60_000)
afterAll(() => db.pg.close())
beforeEach(async () => { await db.pg.exec('begin') })
afterEach(async () => { await db.pg.exec('rollback'); await db.pg.exec('reset role') })

it('tautan hanya bisa dipakai sekali dan cepat kedaluwarsa', async () => {
  expect(await state()).toEqual({ connected: false, name: null, report: true, hour: 20 })
  const code = await link()
  expect(code).toMatch(/^[\w-]{20,64}$/)
  expect(await join('salah')).toBeNull()
  expect(await join(code)).toBeTruthy()
  expect(await state()).toEqual({ connected: true, name: '@kris', report: true, hour: 20 })
  expect(await join(code, 99)).toBeNull()
  const old = await link()
  await db.rows("update private.telegram set code_expires = now() - interval '1 second'")
  expect(await join(old, 99)).toBeNull()
  expect((await db.one('select chat_id from private.telegram')).chat_id).toBe(77)
  await db.call('telegram_unlink', { p_operator: OWNER })
  expect((await state()).connected).toBe(false)
})

it('laporan terkirim sekali sehari dengan angka yang benar, dan tidak memotong kredit', async () => {
  const hour = await ready()
  await db.rows('update business set ai_enabled = true where id = 1')
  // Everything recorded so far moves away, then one stamp lands inside the day the report is about.
  await db.rows("update activities set created_at = created_at - interval '3 days'")
  const card = await db.one('select * from cards where completed_at is null and goal - earned > 3 limit 1')
  await db.stamp(card.id)
  if (hour < 12) await db.rows("update activities set created_at = created_at - interval '1 day' where created_at > now() - interval '1 hour'")
  const [due, ...more] = await server<any[]>('telegram_due')
  expect(more).toEqual([])
  const almost = (await db.one('select count(*)::int as n from cards where completed_at is null and earned > 0 and goal - earned in (1, 2)')).n
  expect(due).toMatchObject({ id: 1, chat: 77, stamps: 1, joined: 0, rewards: 0, almost, day: hour < 12 ? 'kemarin' : 'hari ini' })
  expect(due.usage).toBeTruthy()
  expect((await db.call<any>('load_dashboard')).ai.used).toBe(0)
  expect(await server('telegram_due')).toEqual([]) // taken
  await db.rows("update private.telegram set claimed_at = now() - interval '11 minutes'")
  expect(await server('telegram_due')).toHaveLength(1) // the first attempt failed
  await server('telegram_done', { p_business: 1, p_chat: 77, p_result: 'sent' })
  await db.rows("update private.telegram set claimed_at = now() - interval '11 minutes'")
  expect(await server('telegram_due')).toEqual([])
})

it('tidak mengirim saat laporan mati, bisnis nonaktif, atau bot diblokir', async () => {
  await ready()
  const waiting = async () => (await db.rows('select private.telegram_ready()')).length
  expect(await waiting()).toBe(1)
  await db.rows('update private.telegram set report = false')
  expect(await waiting()).toBe(0)
  await db.rows('update private.telegram set report = true')
  await db.rows("update business set status = 'suspended'")
  expect(await waiting()).toBe(0)
  await db.rows("update business set status = 'active'")
  await server('telegram_done', { p_business: 1, p_chat: 77, p_result: 'gone' })
  expect(await waiting()).toBe(0)
  expect((await state()).connected).toBe(false)
})

it('hanya owner yang mengatur, dan hanya server yang membaca laporan', async () => {
  await refuse(() => db.call('telegram_link', { p_operator: CASHIER }), /Hanya owner/)
  await refuse(() => db.call('telegram_save', { p_operator: CASHIER, p_report: true, p_hour: 9 }), /Hanya owner/)
  await refuse(() => db.call('telegram_unlink', { p_operator: CASHIER }), /Hanya owner/)
  await refuse(() => db.call('telegram_save', { p_operator: OWNER, p_report: true, p_hour: 24 }), /Pilih jam/)
  await refuse(() => db.call('telegram_due'), /permission denied/)
  await refuse(() => db.call('telegram_connect', { p_code: 'x', p_chat: 1, p_name: 'x' }), /permission denied/)
  await refuse(() => db.call('telegram_done', { p_business: 1, p_chat: 1, p_result: 'gone' }), /permission denied/)
  await db.call('telegram_save', { p_operator: OWNER, p_report: false, p_hour: 9 })
  expect(await state()).toMatchObject({ report: false, hour: 9 })
})

it('isi laporan dan saran AI', () => {
  const facts = { business: 'Cumi Hitam', category: 'Restaurant', day: 'hari ini', stamps: 34, joined: 3, rewards: 2, almost: 12 }
  expect(report(facts, plainTip(facts))).toBe('Cumi Hitam, hari ini\n34 stamp, 3 member baru, 2 reward ditukar\n12 member tinggal 1–2 stamp lagi.\n\nSaran: Ingatkan member yang hampir dapat reward untuk mampir lagi.')
  expect(report({ ...facts, stamps: 0, joined: 0, rewards: 0, almost: 0 }, 'x')).toBe('Cumi Hitam, hari ini\nBelum ada aktivitas yang tercatat.\n\nSaran: x')
  expect(cleanTip('"Saran: Ajak pembeli mendaftar."')).toBe('Ajak pembeli mendaftar.')
  for (const bad of ['', 'Beri diskon 20%.', 'Lihat https://x.id', 'a\nb', 'a'.repeat(300)]) expect(cleanTip(bad)).toBeNull()
  expect(JSON.stringify(prompt(facts))).not.toContain('Cumi Hitam')
})
