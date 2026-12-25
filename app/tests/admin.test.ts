import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from 'vitest'
import { openDb, OWNER, type Db } from './db'

const ADMIN = '00000000-0000-4000-8000-0000000000ad', A = '00000000-0000-4000-8000-00000000000a', B = '00000000-0000-4000-8000-00000000000b'
let db: Db, id: number, boss: number, card: string, token: string
const order = { p_plan: 'tumbuh', p_members: 500, p_method: 'qris', p_owner: 'Dina', p_name: 'Kopi Dina', p_phone: '081234567890', p_theme: 'forest' }
const load = () => db.as(ADMIN, () => db.call<any>('admin_load'))
const run = (p_action: string, p: object = { id }) => db.as(ADMIN, () => db.call('admin_do', { p_action, p }))
const state = () => db.as(A, () => db.call<any>('signup_state'))
const mine = async () => (await load()).businesses.find((b: any) => b.id === id)
async function refuse(work: () => Promise<unknown>, message: RegExp) {
  await db.pg.exec('savepoint s')
  let text = 'tidak ditolak'
  try { await work() } catch (error) { text = (error as Error).message; await db.pg.exec('rollback to s; reset role') }
  expect(text).toMatch(message)
}

beforeAll(async () => {
  db = await openDb()
  await db.pg.exec(`insert into auth.users values ('${ADMIN}', 'admin@contoh.id'), ('${A}', 'a@contoh.id'), ('${B}', 'b@contoh.id'); insert into private.platform_admins values ('${ADMIN}')`)
  await db.as(A, async () => {
    await db.call('open_business', order)
    const data = await db.call<any>('load_dashboard')
    id = data.business.id; boss = data.staff[0].id
    const joined = await db.call<any>('register_member', { p_operator: boss, p_name: 'Pelanggan Rahasia', p_phone: '081298765432', p_consent: true, p_marketing: true })
    card = joined.card_id; token = joined.token
    await db.call('give_stamp', { p_operator: boss, p_card: card })
  })
}, 60_000)
afterAll(() => db.pg.close())
beforeEach(async () => { await db.pg.exec('begin') })
afterEach(async () => { await db.pg.exec('rollback'); await db.pg.exec('reset role') })

it('hanya Super Admin yang bisa membaca dan bertindak', async () => {
  for (const user of [A, B]) {
    await refuse(() => db.as(user, () => db.call('admin_load')), /khusus Super Admin/)
    for (const action of ['suspend', 'activate', 'plan', 'delete', 'signup', 'samples', 'x'])
      await refuse(() => db.as(user, () => db.call('admin_do', { p_action: action, p: { id, open: false, plan: 'tumbuh', members: 500, name: 'Kopi Dina' } })), /khusus Super Admin/)
  }
  await refuse(() => db.call('admin_load', {}, 'anon'), /permission denied/)
  await refuse(() => db.call('admin_do', { p_action: 'samples', p: {} }, 'anon'), /permission denied/)
  for (const table of ['platform_admins', 'admin_log'])
    await refuse(async () => { await db.pg.exec('set role authenticated'); await db.rows(`select * from private.${table}`) }, /permission denied/)
  expect(await db.as(ADMIN, () => db.call<any>('signup_state'))).toMatchObject({ admin: true, has_business: false })
  expect((await db.as(ADMIN, () => db.call<any>('load_dashboard'))).business).toBeNull()
})

it('jawaban admin hanya berisi jumlah, tanpa nama atau nomor pelanggan', async () => {
  const data = await load(), text = JSON.stringify(data)
  expect(await mine()).toMatchObject({ name: 'Kopi Dina', owner: 'Dina', email: 'a@contoh.id', plan: 'tumbuh', member_limit: 500, members: 1, stamps: 1, status: 'active', sample: false })
  expect(data.businesses.find((b: any) => b.id === 1)).toMatchObject({ name: 'Cumi Hitam Pak Kris', members: 248 })
  expect(data.payments).toMatchObject([{ business_id: id, amount: 349_000, method: 'qris' }])
  // Checked by the shape of the answer: a customer can have the same name as an owner.
  expect(Object.keys(data.businesses[0]).sort()).toEqual(['category', 'created_at', 'email', 'id', 'last_active', 'member_limit', 'members', 'name', 'owner', 'plan', 'plan_renews', 'sample', 'stamps', 'status'])
  for (const secret of ['Pelanggan Rahasia', '6281298765432', token, card, ...(await db.rows('select phone, portal_token from members')).flatMap(m => [m.phone, m.portal_token])]) expect(text).not.toContain(secret)
})

it('bisnis yang ditangguhkan kehilangan dashboard, kartunya tetap terbuka', async () => {
  await run('suspend')
  expect((await db.as(A, () => db.call<any>('load_dashboard'))).business).toBeNull()
  await refuse(() => db.as(A, () => db.call('give_stamp', { p_operator: boss, p_card: card, p_repeat: true })), /tidak aktif/)
  expect(await state()).toMatchObject({ has_business: true, suspended: true })
  await db.as(A, () => db.call('open_business', order)) // paying again opens nothing new
  expect((await load()).businesses).toHaveLength(2)
  expect(await db.call<any>('portal_open', { p_token: token }, 'anon')).toMatchObject({ business: 'Kopi Dina' })
  await run('activate')
  expect((await db.as(A, () => db.call<any>('load_dashboard'))).members).toHaveLength(1)
  expect((await load()).log.map((l: any) => [l.action, l.business])).toEqual([['Mengaktifkan lagi', 'Kopi Dina'], ['Menangguhkan', 'Kopi Dina']])
})

it('paket bisa diubah selama muat, dan campaign hanya untuk Tumbuh', async () => {
  const campaign = (p: object) => db.as(A, () => db.call<number>('save_campaign', { p_operator: boss, p: { name: 'x', message: 'x', segment: 'all', ...p } }))
  const before = await mine(), draft = await campaign({})
  await db.as(A, () => db.call('top_up_demo', { p_operator: boss, p_amount: 50_000 }))
  await run('plan', { id, plan: 'tumbuh', members: 2000 })
  expect(await mine()).toMatchObject({ member_limit: 2000, plan_renews: before.plan_renews })
  expect((await load()).log[0].action).toBe('Mengubah paket ke Tumbuh 2.000 member')
  await run('plan', { id, plan: 'perkenalan', members: 100 })
  expect(await mine()).toMatchObject({ plan: 'perkenalan', member_limit: 100 })
  expect((await mine()).plan_renews).not.toBe(before.plan_renews)
  await refuse(() => campaign({}), /paket Tumbuh/)
  await refuse(() => db.as(A, () => db.call('send_campaign', { p_operator: boss, p_campaign: draft })), /paket Tumbuh/)
  await refuse(() => run('plan', { id, plan: 'tumbuh', members: 700 }), /tidak tersedia/)
  await refuse(() => run('plan', { id }), /tidak tersedia/)
  await db.rows("insert into members (business_id, name, phone, portal_token) select $1, 'x', '62811' || lpad(n::text, 8, '0'), 'uji' || n from generate_series(1, 100) n", [id])
  await run('plan', { id, plan: 'tumbuh', members: 500 })
  await refuse(() => run('plan', { id, plan: 'perkenalan', members: 100 }), /101 member/)
  expect((await load()).payments).toHaveLength(1)
})

it('hapus permanen perlu nama yang cocok dan hanya mengenai bisnis itu', async () => {
  const count = async () => (await db.one('select (select count(*) from members where business_id = 1)::int as m, (select count(*) from activities where business_id = 1)::int as a'))
  const before = await count()
  await refuse(() => run('delete', { id, name: 'kopi' }), /tidak cocok/)
  await refuse(() => run('delete'), /tidak cocok/)
  await run('delete', { id, name: ' Kopi Dina ' })
  await refuse(() => run('suspend'), /sudah tidak ada/)
  for (const table of ['public.members', 'public.cards', 'public.activities', 'public.staff', 'private.payments', 'private.accounts'])
    expect((await db.one(`select count(*)::int as n from ${table} where business_id = $1`, [id])).n).toBe(0)
  expect(await count()).toEqual(before)
  expect(await state()).toMatchObject({ has_business: false })
})

it('akun demo dilindungi', async () => {
  for (const action of ['suspend', 'plan', 'delete']) await refuse(() => run(action, { id: 1, name: 'Cumi Hitam Pak Kris', plan: 'tumbuh', members: 500 }), /dilindungi/)
  await db.call('reset_demo', { p_operator: OWNER })
  expect((await db.call<any>('load_dashboard')).business).toMatchObject({ status: 'active', sample: false })
})

it('pendaftaran bisa ditutup dan dibuka', async () => {
  await run('signup', { open: false })
  await refuse(() => db.as(B, () => db.call('open_business', order)), /ditutup/)
  await run('signup', { open: true })
  await db.as(B, () => db.call('open_business', { ...order, p_name: 'Kedua' }))
  await refuse(() => run('signup', {}), /sudah tidak ada/)
  await refuse(() => run('x'), /tidak dikenal/)
})

it('bisnis contoh berlabel, tidak memakan tempat, dan bisa disegarkan', async () => {
  await run('samples'); await run('samples')
  const samples = (await load()).businesses.filter((b: any) => b.sample)
  expect(samples).toHaveLength(5)
  for (const b of samples) { expect(b.members).toBeGreaterThan(0); expect(b.members).toBeLessThanOrEqual(b.member_limit); expect(b.stamps).toBeGreaterThan(0); expect(Date.parse(b.plan_renews)).toBeGreaterThan(Date.now()) }
  expect((await load()).payments).toHaveLength(6)
  await db.pg.exec('update private.platform_settings set max_businesses = 3')
  expect((await state()).open).toBe(true)
  expect((await mine()).members).toBe(1)
})

it('pemilik bisnis contoh bisa masuk, dan tetap bisa setelah disegarkan', async () => {
  await db.pg.query('insert into private.sample_logins values ($1, 2)', [B])
  for (let round = 0; round < 2; round++) {
    await run('samples')
    const own = await db.as(B, () => db.call<any>('load_dashboard'))
    expect([own.business.name, own.members.length]).toEqual(['Roti Fajar', 287])
    expect(own.staff[0].email).toBe((await db.one('select email from auth.users where id = $1', [B])).email)
  }
  // Every card, level and reward must follow from the recorded history.
  const wrong = await db.rows(`select c.id from cards c join business b on b.id = c.business_id and b.sample join members m on m.id = c.member_id
    where c.earned <> (select count(*) from activities a where a.card_id = c.id and a.type = 'stamp')
      or (c.completed_at is not null) <> (c.earned = c.goal)
      or c.redeemed <> exists (select 1 from activities a where a.card_id = c.id and a.type = 'reward')
      or (c.completed_at is null and c.level_no <> m.level)`)
  expect(wrong).toEqual([])
  expect(await db.rows(`select m.id from members m join business b on b.id = m.business_id and b.sample
    where (select count(*) from cards c where c.member_id = m.id and c.completed_at is null) <> 1`)).toEqual([])
  expect((await db.one(`select count(*)::int as n from activities a join business b on b.id = a.business_id and b.sample where a.created_at > now() or a.created_at < b.created_at`)).n).toBe(0)
  expect(await db.rows(`select name from business b where sample and not exists (select 1 from cards c where c.business_id = b.id and c.redeemed)`)).toEqual([])
  // The normal rules work on this data too.
  await db.as(B, async () => {
    const own = await db.call<any>('load_dashboard'), card = own.cards.find((c: any) => !c.completed_at && c.earned < c.goal - 1)
    expect(await db.call('give_stamp', { p_operator: own.staff[0].id, p_card: card.id, p_repeat: true })).toMatchObject({ added: 1, earned: card.earned + 1 })
  })
})
