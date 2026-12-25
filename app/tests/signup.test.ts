import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from 'vitest'
import { choices, price } from '../src/lib/plan'
import { openDb, type Db } from './db'

const A = '00000000-0000-4000-8000-00000000000a', B = '00000000-0000-4000-8000-00000000000b'
const order = { p_plan: 'tumbuh', p_members: 1000, p_method: 'qris', p_owner: 'Dina', p_name: 'Kopi Dina', p_phone: '0812 3456 7890', p_theme: 'forest' }
let db: Db
beforeAll(async () => { db = await openDb(); await db.pg.exec(`insert into auth.users values ('${A}', 'a@contoh.id'), ('${B}', 'b@contoh.id')`) }, 60_000)
afterAll(() => db.pg.close())
beforeEach(async () => { await db.pg.exec('begin') })
afterEach(async () => { await db.pg.exec('rollback'); await db.pg.exec('reset role') })
const pay = (user: string, changes = {}) => db.as(user, () => db.call<any>('open_business', { ...order, ...changes }))
const state = (user: string) => db.as(user, () => db.call<any>('signup_state'))
async function refuse(work: () => Promise<unknown>, message: RegExp) {
  await db.pg.exec('savepoint s')
  let text = 'tidak ditolak'
  try { await work() } catch (error) { text = (error as Error).message; await db.pg.exec('rollback to s; reset role') }
  expect(text).toMatch(message)
}

it('bisnis baru terbuka setelah membayar, kosong, dengan warna pilihan', async () => {
  expect(await state(A)).toEqual({ open: true, has_business: false, admin: false, suspended: false })
  expect(await pay(A)).toMatchObject({ plan: 'tumbuh', members: 1000, amount: 498_000, method: 'qris', business: 'Kopi Dina' })
  expect(await state(A)).toMatchObject({ open: true, has_business: true })
  const data = await db.as(A, () => db.call<any>('load_dashboard'))
  expect(data).toMatchObject({ business: { name: 'Kopi Dina', slug: 'kopi-dina', phone: '6281234567890', plan: 'tumbuh', member_limit: 1000, balance: 0 },
    program: { goal: 10, theme: 'forest' }, staff: [{ name: 'Dina', email: 'a@contoh.id', role: 'owner' }], members: [], cards: [], activities: [], campaigns: [], messages: [] })
  expect(data.levels).toHaveLength(5)
  const joined = await db.as(A, () => db.call<any>('register_member', { p_operator: data.staff[0].id, p_name: 'Rani', p_phone: '081234567891', p_consent: true }))
  expect(await db.call<any>('portal_open', { p_token: joined.token }, 'anon')).toMatchObject({ business: 'Kopi Dina' })
})

it('harga di halaman sama dengan harga database', async () => {
  for (const choice of choices) expect((await db.one('select private.price($1, $2) as v', [choice.plan, choice.members])).v).toBe(price(choice))
  await refuse(() => pay(A, { p_members: 700 }), /tidak tersedia/)
  await refuse(() => pay(A, { p_plan: 'perkenalan', p_members: 2000 }), /tidak tersedia/)
  await refuse(() => pay(A, { p_plan: null }), /tidak tersedia/)
})

it('membayar dua kali tetap satu bisnis dan satu pembayaran', async () => {
  const first = await pay(A)
  expect(await pay(A, { p_plan: 'perkenalan', p_members: 100, p_name: 'Lain' })).toEqual(first)
  expect((await db.one('select count(*)::int as n from private.payments')).n).toBe(1)
  expect(await db.call<any>('open_business', order)).toBeNull() // the demo account already has its business
  expect((await db.one('select count(*)::int as n from business')).n).toBe(2)
})

it('nama yang sama mendapat alamat berbeda', async () => {
  await pay(A, { p_name: 'Cumi Hitam Pak Kris' }); await pay(B, { p_name: '☕' })
  expect((await db.rows('select slug from business order by id')).map(b => b.slug)).toEqual(['cumi-hitam-pak-kris', 'cumi-hitam-pak-kris-2', 'bisnis'])
})

it('isian yang salah dan pengunjung tanpa akun ditolak', async () => {
  await refuse(() => pay(A, { p_name: ' ' }), /nama bisnis/)
  await refuse(() => pay(A, { p_owner: '' }), /nama pemilik/)
  await refuse(() => pay(A, { p_phone: '021 555' }), /nomor WhatsApp/)
  await refuse(() => pay(A, { p_method: null }), /cara bayar/)
  await refuse(() => db.call('open_business', order, 'anon'), /permission denied/)
  await refuse(() => db.as('00000000-0000-4000-8000-0000000000ff', () => db.call('open_business', order)), /Masuk dulu/)
  for (const table of ['payments', 'platform_settings', 'accounts'])
    await refuse(async () => { await db.pg.exec('set role authenticated'); await db.rows(`select * from private.${table}`) }, /permission denied/)
})

it('pendaftaran bisa ditutup dan jumlah bisnis dibatasi', async () => {
  await db.pg.exec('update private.platform_settings set max_businesses = 2')
  await pay(A)
  await refuse(() => pay(B), /ditutup/)
  await db.pg.exec('update private.platform_settings set max_businesses = 100, signup_open = false')
  expect((await db.call<any>('signup_state', {}, 'anon')).open).toBe(false)
  await refuse(() => pay(B), /ditutup/)
  expect(await pay(A)).toMatchObject({ business: 'Kopi Dina' })
})

it('batas member mengikuti paket', async () => {
  await pay(A, { p_plan: 'perkenalan', p_members: 100 })
  const owner = (await db.one("select id from staff where email = 'a@contoh.id'")).id
  const add = (n: number) => db.as(A, () => db.call('register_member', { p_operator: owner, p_name: 'X', p_phone: `0812000${10000 + n}`, p_consent: true }))
  for (let n = 0; n < 100; n++) await add(n)
  await refuse(() => add(100), /Batas 100 member/)
})
