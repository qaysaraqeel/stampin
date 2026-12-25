import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { openDb, OWNER, type Db } from './db'

// Two businesses share the database. The second one tries to reach the first, the demo, through every function.
const USER = '00000000-0000-4000-8000-000000000002', NOBODY = '00000000-0000-4000-8000-000000000003'
const tables = ['business', 'program', 'staff', 'members', 'cards', 'activities', 'campaigns', 'messages']
let db: Db, boss: number, mine: { member_id: number; card_id: string; token: string }, id: number
const other = <T = any>(name: string, args: Record<string, unknown> = {}) => db.as(USER, () => db.call<T>(name, { p_operator: boss, ...args }))
/** Everything one business owns, to compare before and after. */
const snapshot = async (business: number) => JSON.stringify(await Promise.all(tables.map(t =>
  db.rows(`select to_jsonb(x) as v from ${t} x where ${t === 'business' || t === 'program' ? 'id' : 'business_id'} = $1 order by x.id::text`, [business]))))
async function refuse(work: () => Promise<unknown>, message: RegExp) {
  let text = 'tidak ditolak'
  try { await work() } catch (error) { text = (error as Error).message; await db.pg.exec('reset role') }
  expect(text).toMatch(message)
}

beforeAll(async () => {
  db = await openDb()
  await db.pg.exec(`insert into auth.users values ('${USER}', 'dua@contoh.id'), ('${NOBODY}', 'tiga@contoh.id')`)
  id = (await db.one("insert into business (name, phone, slug) values ('Roti Dua', '6281200000000', 'roti-dua') returning id")).id
  await db.rows("insert into private.accounts values ($1, $2)", [USER, id])
  await db.rows("insert into program (id, goal, reward, theme, finish, icon, method, spend) values ($1, 5, 'Roti gratis', 'berry', 'matte', 'croissant', 'visit', 10000)", [id])
  boss = (await db.one("insert into staff (business_id, name, email, role, status) values ($1, 'Dua', 'dua@contoh.id', 'owner', 'active') returning id", [id])).id
  const rani = await db.member('Rani')
  mine = await other('register_member', { p_name: 'Rani Dua', p_phone: rani.phone, p_consent: true }) // the same number is fine in another business
}, 60_000)
afterAll(() => db.pg.close())

describe('data antarbisnis', () => {
  it('dashboard hanya memuat bisnis sendiri', async () => {
    const data = await db.as(USER, () => db.call<any>('load_dashboard'))
    expect(data).toMatchObject({ business: { name: 'Roti Dua' }, program: { goal: 5 }, members: [{ name: 'Rani Dua' }], staff: [{ name: 'Dua' }] })
    expect([data.cards.length, data.activities.length, data.campaigns.length]).toEqual([1, 1, 0])
    expect((await db.call<any>('load_dashboard')).members).toHaveLength(248)
  })

  it('akun tanpa bisnis tidak mendapat data apa pun', async () => {
    const data = await db.as(NOBODY, () => db.call<any>('load_dashboard'))
    expect(data).toMatchObject({ business: null, program: null, members: [], cards: [], activities: [], staff: [] })
    await refuse(() => db.as(NOBODY, () => db.call('register_member', { p_operator: OWNER, p_name: 'X', p_phone: '081234567890', p_consent: true })), /tidak aktif/)
  })

  it('setiap fungsi menolak ID milik bisnis lain', async () => {
    const before = await snapshot(1), rani = await db.member('Rani'), card = (await db.active(rani.id)).id
    const act = (await db.one("select id from activities where type = 'stamp' and business_id = 1 order by id desc limit 1")).id
    const draft = (await db.one("select id from campaigns where business_id = 1")).id
    const full = (await db.one('select id from cards where business_id = 1 and completed_at is not null and not redeemed limit 1')).id
    const campaign = { name: 'x', message: 'x', segment: 'all' }
    await refuse(() => db.as(USER, () => db.call('give_stamp', { p_operator: OWNER, p_card: mine.card_id })), /tidak aktif/)
    await refuse(() => other('give_stamp', { p_card: card }), /tidak ditemukan/)
    await refuse(() => other('redeem_reward', { p_card: full }), /tidak ditemukan/)
    await refuse(() => other('update_member', { p_member: rani.id, p_name: 'X', p_phone: '081234567890', p_marketing: true }), /tidak ditemukan/)
    await refuse(() => other('correct_stamp', { p_member: rani.id, p_count: 1, p_reason: 'x' }), /tidak ditemukan/)
    await refuse(() => other('undo_activity', { p_activity: act, p_reason: 'x' }), /tidak bisa dibatalkan/)
    await refuse(() => other('save_staff', { p: { id: OWNER, name: 'X' } }), /tidak ditemukan/)
    await refuse(() => other('save_campaign', { p: { ...campaign, id: draft } }), /tidak ditemukan/)
    await refuse(() => other('send_campaign', { p_campaign: draft }), /tidak ditemukan/)
    await refuse(() => other('delete_campaign', { p_campaign: draft }), /tidak ditemukan/)
    await refuse(() => other('reset_demo'), /hanya untuk akun demo/)
    await refuse(() => other('save_business', { p: { slug: 'cumi-hitam-pak-kris' } }), /sudah dipakai bisnis lain/)
    expect(await other('delete_members', { p_members: [rani.id] })).toBe(0)
    expect(await snapshot(1)).toBe(before)
  })

  it('perubahan di satu bisnis tidak menyentuh bisnis lain', async () => {
    const before = await snapshot(1)
    await other('save_program', { p: { ...(await db.one('select * from program where id = $1', [id])), business: 'Roti Baru', bio: '', theme: 'ocean', goal: 6, custom_levels: true,
      levels: [{ id: 1, name: 'Satu' }, { id: 2, name: 'Dua', goal: 8, reward: 'Dua roti', theme: 'amber' }] } })
    await other('save_business', { p: { name: 'Roti Lagi', wa_connected: true } })
    await other('save_staff', { p: { name: 'Kasir', email: 'kasir@contoh.id' } })
    await other('top_up_demo', { p_amount: 50000 })
    await other('update_member', { p_member: mine.member_id, p_name: 'Rani Dua', p_phone: '081234567891', p_marketing: true })
    await other('give_stamp', { p_card: mine.card_id })
    await other('send_campaign', { p_campaign: await other('save_campaign', { p: { name: 'x', message: 'x', segment: 'all' } }) })
    expect(await snapshot(1)).toBe(before)
    expect(await db.one('select name, balance from business where id = $1', [id])).toEqual({ name: 'Roti Lagi', balance: 49200 })
  })

  it('halaman pelanggan memakai bisnis dari linknya, siapa pun yang sedang login', async () => {
    const open = (token: string, role: string) => db.call<any>('portal_open', { p_token: token }, role)
    mine.token = (await db.member('Rani Dua')).portal_token // changing the number replaced the link
    for (const role of ['anon', 'authenticated']) {
      expect(await open('ranidemo2345', role)).toMatchObject({ business: 'Cumi Hitam Pak Kris' })
      expect(await open(mine.token, role)).toMatchObject({ business: 'Roti Lagi' })
    }
    expect(await db.call('portal_verify', { p_token: mine.token, p_code: '246810' }, 'anon')).toBe(true)
    await db.call('portal_seen_level', { p_token: mine.token }, 'anon')
    const page = await open(mine.token, 'anon')
    expect(page).toMatchObject({ name: 'Rani Dua', levels: ['Satu', 'Dua'] })
    expect(page.cards).toHaveLength(1)
    expect(await open('', 'anon')).toBeFalsy()
  })

  it('reset demo tidak menyentuh bisnis lain, dan akun demo tetap tersambung', async () => {
    const before = await snapshot(id)
    await db.call('register_member', { p_operator: OWNER, p_name: 'Tamu', p_phone: '081234567899', p_consent: true })
    await db.call('reset_demo', { p_operator: OWNER })
    expect(await snapshot(id)).toBe(before)
    expect((await db.call<any>('load_dashboard')).members).toHaveLength(248)
    // From the SQL editor nobody is signed in and row level security does not apply.
    await db.pg.exec("set request.jwt.claim.sub = ''; select private.reset_demo()")
    await db.as(USER, async () => {}) // back to the demo login
    expect(await snapshot(id)).toBe(before)
  })

  it('tidak ada fungsi publik yang melewati penyaringan', async () => {
    const open = await db.rows("select proname from pg_proc where pronamespace = 'public'::regnamespace and pg_get_userbyid(proowner) <> 'stampin_rules'")
    expect(open).toEqual([])
    expect(await db.one("select rolbypassrls, rolsuper from pg_roles where rolname = 'stampin_rules'")).toEqual({ rolbypassrls: false, rolsuper: false })
    expect((await db.rows("select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity"))).toEqual([])
  })
})
