import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from 'vitest'
import { clean, prompt } from '../supabase/functions/draft-message/prompt'
import { CASHIER, openDb, OWNER, type Db } from './db'

let db: Db
const start = (extra = {}) => db.call<any>('ai_draft_start', { p_operator: OWNER, p_segment: 'loyal', ...extra })
const finish = (id: number, ok: boolean) => db.call('ai_finish', { p_id: id, p_ok: ok, p_tokens: 300 }, 'service_role')
const credits = async () => (await db.call<any>('load_dashboard')).ai
async function refuse(work: () => Promise<unknown>, message: RegExp) {
  await db.pg.exec('savepoint s')
  let text = 'tidak ditolak'
  try { await work() } catch (error) { text = (error as Error).message; await db.pg.exec('rollback to s; reset role') }
  expect(text).toMatch(message)
}
beforeAll(async () => { db = await openDb() }, 60_000)
afterAll(() => db.pg.close())
beforeEach(async () => { await db.pg.exec('begin'); await db.pg.exec('update business set ai_enabled = true, balance = 15000 where id = 1') })
afterEach(async () => { await db.pg.exec('rollback'); await db.pg.exec('reset role') })
const spend = (n: number, bought = false, age = '2 days') => db.rows(`insert into private.ai_usage (business_id, kind, bought, status, created_at)
  select 1, 'draft', $2, 'done', greatest(now() - $3::interval, date_trunc('month', now() at time zone 'Asia/Jakarta') at time zone 'Asia/Jakarta') from generate_series(1, $1::int)`, [n, bought, age])
const allowMany = () => db.rows('update private.platform_settings set ai_daily_limit = 100000')

it('satu draft memakai satu kredit, dan draft gagal tidak memotong', async () => {
  const facts = await start()
  expect(Object.keys(facts).sort()).toEqual(['business', 'category', 'goal', 'id', 'reward']) // nothing about members
  expect(await credits()).toEqual({ quota: 100, used: 1, bought: 0 })
  await finish(facts.id, false)
  expect(await credits()).toEqual({ quota: 100, used: 0, bought: 0 })
  await finish(facts.id, true) // a finished request cannot be changed
  expect((await credits()).used).toBe(0)
  await finish((await start()).id, true)
  expect((await credits()).used).toBe(1)
  await start()
  await db.rows("update private.ai_usage set created_at = created_at - interval '6 minutes' where status = 'pending'")
  expect((await credits()).used).toBe(1) // abandoned
})

it('kredit tambahan dibayar dari saldo, dipakai setelah jatah, dan tidak hangus', async () => {
  await allowMany()
  await db.call('buy_ai_credits', { p_operator: OWNER })
  expect((await db.one('select balance from business where id = 1')).balance).toBe(5000)
  await refuse(() => db.call('buy_ai_credits', { p_operator: OWNER }), /Saldo tidak cukup/)
  await db.rows("insert into private.ai_usage (business_id, kind, bought, status, created_at) select 1, 'draft', false, 'done', date_trunc('month', now() at time zone 'Asia/Jakarta') at time zone 'Asia/Jakarta' - interval '1 hour' from generate_series(1, 100)")
  expect(await credits()).toEqual({ quota: 100, used: 0, bought: 50 }) // last month's use is gone
  await db.rows('update private.ai_usage set created_at = now() - interval \'40 days\'')
  await db.rows("insert into private.ai_usage (business_id, kind, bought, status, created_at) select 1, 'draft', false, 'done', now() + interval '1 second' * i from generate_series(1, 100) i")
  await refuse(start, /Batas AI hari ini/)
  await db.rows('update private.ai_usage set business_id = null where not bought')
  await finish((await start()).id, true)
  expect(await credits()).toEqual({ quota: 100, used: 1, bought: 50 })
  await db.rows("update private.ai_usage set bought = true where business_id = 1")
  expect(await credits()).toEqual({ quota: 100, used: 0, bought: 49 })
})

it('menolak kasir, izin mati, kredit habis, dan batas harian', async () => {
  await refuse(() => start({ p_operator: CASHIER }), /Hanya owner/)
  await refuse(() => db.call('ai_permission', { p_operator: CASHIER, p_enabled: true }), /Hanya owner/)
  await refuse(() => start({ p_segment: 'x' }), /target penerima/)
  await refuse(() => start({ p_level: 99 }), /Level ini/)
  await refuse(() => db.call('ai_finish', { p_id: 1, p_ok: false, p_tokens: 0 }), /permission denied/)
  await refuse(() => db.call('ai_draft_start', { p_operator: OWNER, p_segment: 'all' }, 'anon'), /permission denied/)
  await db.rows('update private.platform_settings set ai_daily_limit = 1')
  await start()
  await refuse(start, /AI sedang penuh/)
  await db.rows('delete from private.ai_usage')
  await db.call('ai_permission', { p_operator: OWNER, p_enabled: false })
  await refuse(start, /Aktifkan dulu/)
  await db.call('ai_permission', { p_operator: OWNER, p_enabled: true })
  await allowMany()
  await spend(100)
  await refuse(start, /Kredit AI habis/)
  await db.rows("update business set plan = 'perkenalan' where id = 1")
  await refuse(start, /paket Tumbuh/)
})

it('pesan AI yang mengarang ditolak', () => {
  const facts = { business: 'Cumi Hitam', category: 'Restaurant', goal: 10, reward: 'Gratis 1 porsi' }
  const ok = (text: string, topic = 'Promo') => clean(text, facts, topic)
  expect(ok('"Halo {nama}! Penuhi 10 stamp, dapat Gratis 1 porsi."')).toMatch(/^Halo \{nama\}! Penuhi 10 stamp, dapat Gratis 1 porsi\.\n\nJika tidak ingin/)
  expect(ok('Halo {nama}! Diskon 20% hari ini.')).toBeNull()
  expect(ok('Halo {nama}! Diskon 20% hari ini.', 'Diskon 20%')).not.toBeNull()
  for (const bad of ['Halo Kak!', 'Halo {nama} di [alamat]', 'Halo {nama} {promo}', 'Halo {nama} https://x.id', `{nama} ${'a'.repeat(800)}`, '']) expect(ok(bad)).toBeNull()
  expect(JSON.stringify(prompt(facts, 'loyal', 'santai', 'Promo'))).toContain('Gratis 1 porsi')
})
