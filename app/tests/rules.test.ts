import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { CASHIER, OWNER, openDb, type Db } from './db'
import prototype from './prototype-numbers.json'

let db: Db
beforeAll(async () => { db = await openDb() }, 60_000)
// Every test starts from the same demo data.
beforeEach(async () => { await db.pg.exec('begin') })
afterEach(async () => { await db.pg.exec('rollback') })

/** A failed call inside a transaction needs a savepoint, or the rest of the test cannot continue. */
async function rejects(run: () => Promise<unknown>, message: RegExp) {
  await db.pg.exec('savepoint s')
  await expect(run()).rejects.toThrow(message)
  await db.pg.exec('rollback to s; reset role')
}
async function fill(memberId: number) {
  const card = await db.active(memberId)
  for (let i = card.earned; i < card.goal; i++) await db.stamp(card.id)
  return card
}

describe('data demo', () => {
  it('sama dengan prototype', async () => {
    const n = await db.one(`select (select count(*)::int from members) as members,
      (select count(*)::int from cards where completed_at is not null and not redeemed) as ready,
      (select sum(after - before)::int from activities where type in ('stamp', 'fix')
        and (created_at at time zone 'Asia/Jakarta')::date > (now() at time zone 'Asia/Jakarta')::date - 30) as stamps`)
    expect(n.stamps).toBe(prototype.stamps)
    expect(n.members).toBe(prototype.members)
    expect(n.ready).toBe(prototype.ready)
    for (const [segment, count] of Object.entries(prototype.audience)) {
      const { c } = await db.one('select count(*)::int as c from private.audience($1, null)', [segment])
      // The clock moves within the day, so a member on the edge of a period may differ.
      expect(Math.abs(c - count), segment).toBeLessThanOrEqual(segment === 'all' || segment === 'almost' ? 0 : 6)
    }
  })
  it('tidak punya aktivitas di masa depan dan urutannya tetap', async () => {
    expect((await db.one('select count(*)::int as c from activities where created_at > now()')).c).toBe(0)
    expect((await db.one('select count(*)::int as c from (select created_at < lag(created_at) over (order by id) as back from activities) x where back')).c).toBe(0)
  })
  it('reset jam berapa pun tidak menghasilkan waktu di masa depan', async () => {
    for (const now of ['2027-01-05T00:05:00+07:00', '2027-01-05T07:00:00+07:00', '2027-01-05T23:00:00+07:00']) {
      const { late, back } = await db.one(`with d as materialized (select data->>'made_at' as made, data->'activities'->'cols' as cols, data->'activities'->'rows' as list from private.demo_seed),
        s as (select made, a.value->>(jsonb_array_length(cols) - 1) as at, (a.value->>0)::int as id from d, jsonb_array_elements(list) a),
        t as (select id, private.shift(at::timestamptz, made::timestamptz, $1::timestamptz) as at from s)
        select count(*) filter (where at > $1::timestamptz)::int as late, count(*) filter (where at < prev)::int as back
        from (select at, lag(at) over (order by id) as prev from t) x`, [now])
      expect({ late, back }, now).toEqual({ late: 0, back: 0 })
    }
  })
  it('jumlah stamp dan level setiap kartu cocok dengan riwayatnya', async () => {
    const bad = await db.rows(`select c.id from cards c left join lateral (
      select coalesce(sum(after - before), 0)::int as n from activities a where a.card_id = c.id and a.type in ('stamp','fix')) s on true where s.n <> c.earned`)
    expect(bad).toEqual([])
    expect(await db.rows('select m.id from members m join cards c on c.member_id = m.id and c.completed_at is null where c.level_no <> m.level')).toEqual([])
  })
  it('Rani siap untuk demo: 9/10 dan satu reward', async () => {
    const m = await db.member('Rani')
    expect(await db.active(m.id)).toMatchObject({ earned: 9, goal: 10, level: 'Teman' })
    expect((await db.history(m.id)).map((c) => c.redeemed)).toEqual([false])
  })
  it('reset menghapus perubahan dan mempertahankan link Rani', async () => {
    const extra = await db.join('Juri', '081299990000')
    const { portal_token } = await db.member('Rani')
    await db.call('reset_demo', { p_operator: OWNER })
    expect(await db.call('portal_open', { p_token: extra.token }, 'anon')).toBeFalsy()
    expect((await db.member('Rani')).portal_token).toBe(portal_token)
    expect((await db.join('Juri lagi', '081299990000')).member_id).toBeGreaterThan(100000) // never one of the sample's ids
  })
  it('kasir tidak bisa reset', () => rejects(() => db.call('reset_demo', { p_operator: CASHIER }), /Hanya owner/))
})

describe('akses', () => {
  it('tanpa login tidak bisa membaca tabel atau memberi stamp', async () => {
    for (const t of ['business', 'program', 'staff', 'members', 'cards', 'activities', 'campaigns', 'messages'])
      await rejects(async () => { await db.pg.exec('set role anon'); await db.rows(`select * from ${t}`) }, /permission denied/)
    await rejects(() => db.call('load_dashboard', {}, 'anon'), /permission denied/)
    await rejects(() => db.call('give_stamp', { p_operator: OWNER, p_card: '1' }, 'anon'), /permission denied/)
  })
  it('akun demo hanya bisa membaca, tidak bisa mengubah tabel atau membuka data awal', async () => {
    for (const sql of ['update cards set earned = 10', "insert into members (name, phone, portal_token) values ('x', '1', 'x')", 'delete from activities', 'select * from private.demo_seed', 'select private.reset_demo()'])
      await rejects(async () => { await db.pg.exec('set role authenticated'); await db.rows(sql) }, /permission denied/)
  })
  it('akun demo bisa memuat dashboard', async () => {
    const d = await db.call<any>('load_dashboard')
    expect(d.members).toHaveLength(248)
    expect(d.levels.map((l: any) => l.name)).toEqual(['Kenalan', 'Teman', 'Sahabat', 'Keluarga', 'Legenda'])
  })
  it('staf nonaktif ditolak', async () => {
    await db.call('save_staff', { p_operator: OWNER, p: { id: CASHIER, status: 'disabled' } })
    await rejects(() => db.join('Budi', '081299990000'), /tidak aktif/)
  })
})

describe('stamp', () => {
  it('per pembelian memberi 1 stamp dan mencatat operator', async () => {
    const { card_id } = await db.join('Budi', '081299990000')
    expect(await db.stamp(card_id)).toMatchObject({ added: 1, earned: 1, full: false })
    expect(await db.last('stamp')).toMatchObject({ before: 0, after: 1, operator: 'Dina', level: 'Level 1, Kenalan', detail: '+1 stamp · 1/10' })
  })
  it('per nominal dibulatkan ke bawah dan tidak melewati target', async () => {
    await db.save({ method: 'spend', spend: 25000 })
    const { card_id, member_id } = await db.join('Budi', '081299990000')
    expect(await db.stamp(card_id, { p_amount: 74999 })).toMatchObject({ added: 2 })
    await rejects(() => db.stamp(card_id, { p_amount: 24999 }), /belum cukup/)
    expect(await db.stamp(card_id, { p_amount: 1_000_000 })).toMatchObject({ added: 8, full: true })
    expect((await db.active(member_id)).earned).toBe(0)
  })
  it('menolak nominal yang salah', async () => {
    await db.save({ minimum: 20000 })
    const { card_id } = await db.join('Budi', '081299990000')
    for (const n of [null, 0, -5, 100_000_001]) await rejects(() => db.stamp(card_id, { p_amount: n }), /nominal pembelian yang valid/)
    await rejects(() => db.stamp(card_id, { p_amount: 19999 }), /minimum/)
    expect(await db.stamp(card_id, { p_amount: 20000 })).toMatchObject({ added: 1 })
  })
  it('stamp kedua dalam 10 menit harus dikonfirmasi', async () => {
    const { card_id } = await db.join('Budi', '081299990000')
    await db.stamp(card_id, { p_repeat: false })
    await rejects(() => db.stamp(card_id, { p_repeat: false }), /pembelian baru/)
    expect(await db.stamp(card_id, { p_repeat: true })).toMatchObject({ earned: 2 })
  })
  it('program dijeda menolak stamp dan member baru, reward lama tetap bisa ditukar', async () => {
    await db.save({ status: 'paused' })
    const rani = await db.member('Rani')
    await rejects(async () => db.stamp((await db.active(rani.id)).id), /dijeda/)
    await rejects(() => db.join('Budi', '081299990000'), /dijeda/)
    await db.call('redeem_reward', { p_operator: CASHIER, p_card: (await db.history(rani.id))[0].id })
  })
  it('Card ID boleh ditulis dengan spasi, kartu asing ditolak', async () => {
    const { card_id } = await db.join('Budi', '081299990000')
    await db.stamp(card_id.replace(/(\d{4})(?=\d)/g, '$1 '))
    await rejects(() => db.stamp('999'), /tidak ditemukan/)
  })
})

describe('kartu penuh, reward, dan level', () => {
  it('satu scan Rani membuka reward, menaikkan level, dan menerbitkan kartu baru', async () => {
    const { id } = await db.member('Rani'), card = await db.active(id)
    expect(await db.stamp(card.id)).toMatchObject({ full: true, level_up: 'Sahabat' })
    expect(await db.active(id)).toMatchObject({ earned: 0, cycle: 3, level: 'Sahabat', level_no: 3, theme: 'berry' })
    expect((await db.member('Rani')).level).toBe(3)
    expect(await db.last('level')).toMatchObject({ detail: 'Teman → Sahabat' })
    expect(await db.last('unlock')).toMatchObject({ card_id: card.id, level_up: 'Sahabat', reward: 'Gratis 1 porsi' })
    await rejects(() => db.stamp(card.id), /sudah penuh/)
  })
  it('level tertinggi berulang tanpa catatan naik level', async () => {
    const { member_id } = await db.join('Budi', '081299990000')
    for (let i = 0; i < 5; i++) await fill(member_id)
    expect(await db.active(member_id)).toMatchObject({ level: 'Legenda', cycle: 6, earned: 0 })
    expect((await db.rows("select 1 from activities where member_id = $1 and type = 'level'", [member_id])).length).toBe(4)
  })
  it('reward hanya bisa ditukar sekali', async () => {
    const card = (await db.history((await db.member('Rani')).id))[0]
    await db.call('redeem_reward', { p_operator: CASHIER, p_card: card.id })
    await rejects(() => db.call('redeem_reward', { p_operator: CASHIER, p_card: card.id }), /sudah ditukar/)
  })
  it('kartu belum penuh dan reward kedaluwarsa tidak bisa ditukar', async () => {
    await db.save({ expiry: 7 })
    const { member_id, card_id } = await db.join('Budi', '081299990000')
    await rejects(() => db.call('redeem_reward', { p_operator: CASHIER, p_card: card_id }), /belum penuh/)
    await fill(member_id)
    const full = (await db.history(member_id))[0]
    expect(Math.round((full.expires_at - full.completed_at) / 86_400_000)).toBe(7)
    await db.rows("update cards set expires_at = now() - interval '1 second' where id = $1", [card_id])
    await rejects(() => db.call('redeem_reward', { p_operator: CASHIER, p_card: card_id }), /kedaluwarsa/)
  })
  it('desain langsung berlaku di kartu aktif, aturan baru menunggu kartu berikutnya, riwayat tetap', async () => {
    const { id } = await db.member('Rani'), old = (await db.history(id))[0]
    await db.save({ business: 'Kopi Baru', finish: 'chrome', theme: 'forest', goal: 5, reward: 'Gratis roti' })
    expect(await db.active(id)).toMatchObject({ business: 'Kopi Baru', finish: 'chrome', goal: 10, reward: 'Gratis 1 porsi', theme: 'ocean' })
    expect((await db.history(id))[0]).toEqual(old)
    await db.stamp((await db.active(id)).id)
    expect(await db.active(id)).toMatchObject({ goal: 5, reward: 'Gratis roti' })
  })
})

describe('atur level sendiri', () => {
  const levels = [
    { id: 1, name: 'Baru' },
    { id: 2, name: 'Akrab', goal: 6, reward: 'Donat', theme: 'berry' },
    { id: 3, name: 'Inti', goal: 8, reward: 'Pizza', theme: 'amber' },
  ]
  const where = (level: number) => db.rows('select id from members where level = $1', [level])

  it('ganti mode mempertahankan posisi, sisanya masuk level tertinggi', async () => {
    const [a, b, c, d, e] = await Promise.all([1, 2, 3, 4, 5].map(where))
    await db.save({ custom_levels: true, levels })
    expect((await where(1)).length).toBe(a.length)
    expect((await where(2)).length).toBe(b.length)
    expect((await where(3)).length).toBe(c.length + d.length + e.length)
    const { id } = await db.member('Rani')
    expect(await db.active(id)).toMatchObject({ level: 'Akrab', theme: 'berry', goal: 10 })
    await db.stamp((await db.active(id)).id)
    expect(await db.active(id)).toMatchObject({ level: 'Inti', goal: 8, reward: 'Pizza' })
  })
  it('level yang dihapus memindahkan member ke level terdekat di bawahnya', async () => {
    await db.save({ custom_levels: true, levels })
    const two = await where(2), three = await where(3)
    await db.save({ custom_levels: true, levels: [levels[0], levels[2]] })
    expect((await db.one('select count(*)::int as c from members where level = 1 and id = any($1)', [two.map((m) => m.id)])).c).toBe(two.length)
    expect((await where(3)).length).toBe(three.length)
    expect(await db.rows('select 1 from cards c join members m on m.id = c.member_id where c.completed_at is null and m.level = 3 and c.level_no <> 2')).toEqual([])
  })
  it('menolak susunan yang salah', async () => {
    await rejects(() => db.save({ custom_levels: true, levels: [levels[0]] }), /2 sampai 5/)
    await rejects(() => db.save({ custom_levels: true, levels: [levels[0], { ...levels[1], id: 1 }] }), /tidak valid/)
    await rejects(() => db.save({ custom_levels: true, levels: [levels[0], { id: 2, name: 'Akrab' }] }), /Lengkapi/)
    await rejects(() => db.save({ goal: 7 }), /tidak valid/)
    await rejects(async () => db.call('save_program', { p_operator: CASHIER, p: await db.program() }), /Hanya owner/)
  })
  it('draft campaign kehilangan level yang sudah tidak ada', async () => {
    const id = await db.call('save_campaign', { p_operator: OWNER, p: { name: 'Halo', segment: 'all', level: 5, message: 'Hai {nama}' } })
    await db.save({ custom_levels: true, levels })
    await rejects(() => db.call('send_campaign', { p_operator: OWNER, p_campaign: id }), /Pilih level lagi/)
  })
})

describe('koreksi dan pembatalan', () => {
  const undo = (id: number, reason = 'Salah scan', operator = OWNER) => db.call('undo_activity', { p_operator: operator, p_activity: id, p_reason: reason })

  it('koreksi khusus owner, wajib beralasan, dan tidak melebihi stamp', async () => {
    const { id } = await db.member('Rani')
    const fix = (p_operator: number, p_count: number, p_reason: string) => db.call('correct_stamp', { p_operator, p_member: id, p_count, p_reason })
    await rejects(() => fix(CASHIER, 1, 'x'), /Hanya owner/)
    await rejects(() => fix(OWNER, 1, ' '), /alasannya/)
    await rejects(() => fix(OWNER, 10, 'x'), /1 sampai 9/)
    await fix(OWNER, 2, 'Salah hitung')
    expect((await db.active(id)).earned).toBe(7)
  })
  it('membatalkan stamp terakhir', async () => {
    const { id } = await db.member('Fahri'), card = await db.active(id)
    await db.stamp(card.id)
    const s = await db.last('stamp')
    await rejects(() => undo(s.id, 'x', CASHIER), /Hanya owner/)
    await undo(s.id)
    expect((await db.active(id)).earned).toBe(card.earned)
    expect(await db.one('select type, was, reason, void_by from activities where id = $1', [s.id])).toEqual({ type: 'void', was: 'stamp', reason: 'Salah scan', void_by: 'Admin Kris' })
    await rejects(() => undo(s.id), /tidak bisa dibatalkan/)
  })
  it('stamp lama tidak bisa dibatalkan, juga setelah koreksi', async () => {
    const { member_id, card_id } = await db.join('Budi', '081299990000')
    await db.stamp(card_id)
    const first = await db.last('stamp')
    await db.call('correct_stamp', { p_operator: OWNER, p_member: member_id, p_count: 1, p_reason: 'x' })
    await db.stamp(card_id)
    await rejects(() => undo(first.id), /stamp terakhir/)
  })
  it('membatalkan stamp yang membuat kartu penuh menarik reward, level, dan kartu baru', async () => {
    const { id } = await db.member('Rani'), card = await db.active(id), before = await db.rows('select * from cards order by id')
    await db.stamp(card.id)
    await undo((await db.last('stamp')).id)
    expect(await db.rows('select * from cards order by id')).toEqual(before)
    expect((await db.member('Rani')).level).toBe(2)
    expect((await db.rows("select was from activities where type = 'void' order by id")).map((r) => r.was)).toEqual(['stamp', 'unlock', 'level'])
    // It can be completed again afterwards.
    expect(await db.stamp(card.id)).toMatchObject({ full: true, level_up: 'Sahabat' })
  })
  it('ditolak kalau reward sudah ditukar atau kartu berikutnya sudah berisi', async () => {
    const { id } = await db.member('Rani'), card = await db.active(id)
    await db.stamp(card.id)
    const s = await db.last('stamp')
    await db.call('redeem_reward', { p_operator: CASHIER, p_card: card.id })
    await rejects(() => undo(s.id), /Batalkan penukarannya dulu/)
    await undo((await db.last('reward')).id)
    expect((await db.history(id))[0].redeemed).toBe(false)
    await db.stamp((await db.active(id)).id)
    await rejects(() => undo(s.id), /sudah berisi stamp/)
  })
})

describe('member', () => {
  it('nomor yang sama ditulis berbeda tetap dianggap satu', async () => {
    await db.join('Budi', '0812-9999-0000')
    for (const phone of ['81299990000', '+62 812 9999 0000', '6281299990000']) await rejects(() => db.join('Lain', phone), /sudah terdaftar/)
    await rejects(() => db.join('Lain', '021555'), /valid/)
    await rejects(() => db.join('  ', '081299990001'), /nama/)
    await rejects(() => db.call('register_member', { p_operator: CASHIER, p_name: 'A', p_phone: '081299990001', p_consent: false }), /Persetujuan/)
  })
  it('kasir boleh ganti nama, hanya owner yang boleh ganti nomor', async () => {
    const m = await db.member('Rani')
    const edit = (p_operator: number, p_name: string, p_phone: string) => db.call('update_member', { p_operator, p_member: m.id, p_name, p_phone, p_marketing: false })
    await edit(CASHIER, 'Rani Putri', m.phone)
    expect((await db.rows('select distinct name from activities where member_id = $1', [m.id])).map((r) => r.name)).toEqual(['Rani Putri'])
    await rejects(() => edit(CASHIER, 'Rani Putri', '081299990000'), /Hanya owner/)
    await rejects(() => edit(OWNER, 'Rani Putri', '6281234567890'), /sudah dipakai/)
    await edit(OWNER, 'Rani Putri', '081299990000')
    expect(await db.member('Rani Putri')).toMatchObject({ verified: false, phone: '6281299990000' })
    expect(await db.call('portal_open', { p_token: m.portal_token }, 'anon')).toBeFalsy()
  })
  it('menghapus member menyisakan riwayat tanpa data pribadi', async () => {
    const m = await db.member('Rani')
    const count = async () => (await db.one('select count(*)::int as c from activities where member_id = $1', [m.id])).c
    const before = await count()
    await rejects(() => db.call('delete_members', { p_operator: CASHIER, p_members: [m.id] }), /Hanya owner/)
    expect(await db.call('delete_members', { p_operator: OWNER, p_members: [m.id] })).toBe(1)
    expect(await count()).toBe(before + 1)
    const all = JSON.stringify(await db.call('load_dashboard'))
    expect(all).not.toContain('"Rani"')
    expect(all).not.toContain(m.phone)
    expect(await db.call('portal_open', { p_token: m.portal_token }, 'anon')).toBeFalsy()
  })
})

describe('halaman pelanggan', () => {
  it('sebelum OTP tidak menampilkan nama, nomor, atau kartu', async () => {
    const { token } = await db.join('Budi', '081299990000')
    const closed = await db.call<any>('portal_open', { p_token: token }, 'anon')
    expect(closed).toEqual({ business: 'Cumi Hitam Pak Kris', verified: false, phone_hint: '•••• 0000' })
    expect(await db.call('portal_verify', { p_token: token, p_code: '000000' }, 'anon')).toBe(false)
    expect(await db.call('portal_verify', { p_token: 'salah', p_code: '246810' }, 'anon')).toBe(false)
    expect(await db.call('portal_verify', { p_token: token, p_code: '246810' }, 'anon')).toBe(true)
    expect(await db.call<any>('portal_open', { p_token: token }, 'anon')).toMatchObject({ name: 'Budi', cards: [{ earned: 0, level: 'Kenalan' }] })
  })
  it('melihat stamp baru dan momen naik level satu kali', async () => {
    const m = await db.member('Rani'), open = () => db.call<any>('portal_open', { p_token: m.portal_token }, 'anon')
    await db.stamp((await db.active(m.id)).id)
    const page = await open()
    expect(page.cards[0]).toMatchObject({ earned: 0, level_no: 3 })
    expect(page.seen_level).toBe(2)
    await db.call('portal_seen_level', { p_token: m.portal_token }, 'anon')
    expect((await open()).seen_level).toBe(3)
  })
})

describe('campaign dan pesan simulasi', () => {
  it('memotong saldo sesuai penerima dan hanya terkirim sekali', async () => {
    const id = await db.call('save_campaign', { p_operator: OWNER, p: { name: 'Halo', segment: 'almost', message: 'Hai {nama}' } })
    const before = (await db.one('select balance from business')).balance
    const n = await db.call<number>('send_campaign', { p_operator: OWNER, p_campaign: id })
    expect(n).toBe(prototype.audience.almost)
    expect((await db.one('select balance from business')).balance).toBe(before - n * 800)
    await rejects(() => db.call('send_campaign', { p_operator: OWNER, p_campaign: id }), /sudah terkirim/)
  })
  it('draft bisa dihapus owner, yang terkirim tidak', async () => {
    const make = () => db.call<number>('save_campaign', { p_operator: OWNER, p: { name: 'Halo', segment: 'almost', message: 'Hai' } })
    const remove = (p_campaign: number, p_operator = OWNER, role?: string) => db.call('delete_campaign', { p_operator, p_campaign }, role)
    const draft = await make(), sent = await make()
    await db.call('send_campaign', { p_operator: OWNER, p_campaign: sent })
    await rejects(() => remove(draft, CASHIER), /Hanya owner/)
    await rejects(() => remove(draft, OWNER, 'anon'), /permission denied/)
    await rejects(() => remove(sent), /sudah terkirim/)
    await remove(draft)
    await rejects(() => remove(draft), /tidak ditemukan/)
    expect(await db.one('select count(*)::int as n from campaigns where id = $1', [sent])).toEqual({ n: 1 })
  })
  it('ditolak kalau saldo kurang', async () => {
    await db.rows('update business set balance = 799')
    const id = await db.call('save_campaign', { p_operator: OWNER, p: { name: 'Halo', segment: 'all', message: 'Hai' } })
    await rejects(() => db.call('send_campaign', { p_operator: OWNER, p_campaign: id }), /Saldo/)
    await db.call('top_up_demo', { p_operator: OWNER, p_amount: 500000 })
    expect((await db.one('select balance from business')).balance).toBe(500799)
  })
  it('pesan reward tercapai menyebut kenaikan level, hanya saat koneksi demo aktif', async () => {
    const { id } = await db.member('Rani')
    await db.call('save_business', { p_operator: OWNER, p: { wa_connected: true } })
    await db.stamp((await db.active(id)).id)
    expect((await db.rows('select type from messages')).map((m) => m.type)).toEqual(['Reward tercapai, naik ke level Sahabat'])
  })
})
