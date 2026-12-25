import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from 'vitest'
import { customerMessage } from '../src/lib/portal'
import { run, tools, type Call } from '../supabase/functions/sapain/agent'
import { CASHIER, openDb, OWNER, type Db } from './db'

const USER = '00000000-0000-4000-8000-000000000002'
const text = 'Halo {nama}, sudah lama tidak mampir. Stamp kamu masih tersimpan.'
let db: Db
const start = (p_request = 'Bantu pelanggan lama kembali', p_operator = OWNER) => db.call<any>('sapain_start', { p_operator, p_request })
const tool = (id: number, p_tool: string, p_args = {}) => db.call<any>('sapain_tool', { p_id: id, p_tool, p_args }, 'service_role')
const finish = (id: number, p_ok = true, p_note: string | null = null) => db.call('sapain_finish', { p_id: id, p_ok, p_tokens: 900, p_note }, 'service_role')
const decide = (id: number, p_approve = true, p_message = text, p_operator = OWNER) => db.call<number>('sapain_decide', { p_operator, p_id: id, p_approve, p_message })
const dashboard = () => db.call<any>('load_dashboard')
const shown = async () => (await dashboard()).proposals[0]
const page = (token: string) => db.call<any>('portal_open', { p_token: token }, 'anon')
/** The newest message from the business behind the bell, or null. */
const promo = (opened: any) => opened.notes.find((note: any) => note.kind === 'promo') ?? null
/** A proposal that waits for the owner. */
async function proposal(message = text) {
  const { id } = await start()
  expect(await tool(id, 'simpan_usulan', { segment: 'inactive', message, reason: 'Lama tidak datang.' })).toEqual({ saved: true, customers: 15 })
  await finish(id)
  return id as number
}
/** The first recipient, verified so the card page opens. */
async function recipient(id: number) {
  const { member } = await db.one("select (recipients->0->>'id')::int as member from proposals where id = $1", [id])
  return db.one('update members set verified = true where id = $1 returning *', [member])
}
async function refuse(work: () => Promise<unknown>, message: RegExp) {
  await db.pg.exec('savepoint s')
  let said = 'tidak ditolak'
  try { await work() } catch (error) { said = (error as Error).message; await db.pg.exec('rollback to s; reset role') }
  expect(said).toMatch(message)
}
beforeAll(async () => { db = await openDb() }, 60_000)
afterAll(() => db.pg.close())
beforeEach(async () => { await db.pg.exec('begin; update business set ai_enabled = true, sapain_enabled = true where id = 1') })
afterEach(async () => { await db.pg.exec('rollback; reset role') })

it('aktif secara bawaan, dan hanya owner yang bisa menyalakan', async () => {
  const flip = (p_enabled: boolean, p_operator = OWNER) => db.call('sapain_switch', { p_operator, p_enabled })
  expect((await db.one("select column_default from information_schema.columns where table_name = 'business' and column_name = 'sapain_enabled'")).column_default).toBe('true')
  await refuse(() => flip(true, CASHIER), /Hanya owner/)
  const waiting = await proposal()
  await flip(false)
  await refuse(start, /Aktifkan dulu Sapain/)
  await refuse(() => decide(waiting), /Aktifkan dulu Sapain/)
  await flip(true)
  await db.call('ai_permission', { p_operator: OWNER, p_enabled: false })
  await refuse(start, /izin AI/)
  await flip(false)
  await refuse(() => flip(true), /izin AI/)
})

it('satu kerja memakai satu kredit, dan yang gagal tidak memotong', async () => {
  const used = async () => (await dashboard()).ai.used
  const { id } = await start()
  expect(await used()).toBe(1)
  await finish(id, false, 'AI sedang tidak bisa dihubungi.')
  expect(await used()).toBe(0)
  expect(await shown()).toMatchObject({ status: 'stopped', note: 'AI sedang tidak bisa dihubungi.' })
  await proposal()
  expect(await used()).toBe(1)
  await refuse(start, /masih menunggu/)
  await db.rows("update proposals set created_at = created_at - interval '4 days'")
  expect((await shown()).status).toBe('expired')
  await start()
})

it('alatnya hanya memberi jumlah, dan setiap langkah tercatat', async () => {
  const { id, ...facts } = await start()
  expect(Object.keys(facts).sort()).toEqual(['business', 'category', 'goal', 'reward'])
  const results = [await tool(id, 'baca_ringkasan'), await tool(id, 'hitung_segmen'), await tool(id, 'baca_hari_ramai'), await tool(id, 'baca_hasil_lalu')]
  expect(results[0].members).toBe(248)
  expect(results[1]).toMatchObject({ inactive: 15, all: 155 })
  expect(Object.keys(results[2])).toHaveLength(7)
  expect(await db.call('sapain_progress')).toEqual(['baca_ringkasan', 'hitung_segmen', 'baca_hari_ramai', 'baca_hasil_lalu'])
  expect(results[3]).toEqual([])
  const told = JSON.stringify(results)
  for (const { name, phone } of await db.rows('select name, phone from members')) for (const secret of [`"${name}"`, phone]) expect(told).not.toContain(secret)
  expect((await shown()).steps.map((s: any) => s.tool)).toEqual(['baca_ringkasan', 'hitung_segmen', 'baca_hari_ramai', 'baca_hasil_lalu'])
})

it('tidak punya alat untuk stamp, reward, saldo, atau persetujuan', async () => {
  const { id } = await start(), before = await db.one('select (select sum(earned) from cards) as stamps, (select balance from business where id = 1) as balance')
  for (const name of ['give_stamp', 'redeem_reward', 'buy_ai_credits', 'sapain_decide']) expect(await tool(id, name, { p_card: 'x' })).toEqual({ error: 'Alat ini tidak ada.' })
  expect(await db.one('select (select sum(earned) from cards) as stamps, (select balance from business where id = 1) as balance')).toEqual(before)
  for (let step = 5; step <= 8; step++) expect(await tool(id, 'baca_ringkasan')).toHaveProperty('members') // refused tools count as steps too
  expect(await tool(id, 'baca_ringkasan')).toEqual({ error: 'Batas langkah tercapai.' })
  await refuse(() => db.call('sapain_decide', { p_operator: OWNER, p_id: id, p_approve: true, p_message: text }, 'service_role'), /permission denied/)
  await refuse(() => db.call('sapain_tool', { p_id: id, p_tool: 'baca_ringkasan', p_args: {} }), /permission denied/)
  await refuse(() => db.call('sapain_finish', { p_id: id, p_ok: false, p_tokens: 0, p_note: null }), /permission denied/)
})

it('usulan yang tidak valid ditolak dengan alasan yang bisa diperbaiki', async () => {
  const { id } = await start(), save = (extra: object) => tool(id, 'simpan_usulan', { segment: 'inactive', message: text, reason: 'x', ...extra })
  expect((await save({ segment: 'x' })).error).toMatch(/Segmen/)
  for (const message of ['Halo!', 'Halo {nama} https://x.id', 'Halo {nama} {promo}', `{nama} ${'a'.repeat(700)}`, null]) expect((await save({ message })).error).toMatch(/Pesan/)
  expect(await save({})).toEqual({ saved: true, customers: 15 })
  expect(await save({})).toEqual({ error: 'Kerja ini sudah selesai.' })
})

it('pesan baru tampil setelah owner menyetujui isi yang sama persis', async () => {
  const id = await proposal(), person = await recipient(id)
  expect(promo(await page(person.portal_token))).toBeNull()
  await refuse(() => decide(id, true, text, CASHIER), /Hanya owner/)
  await refuse(() => decide(id, true, 'Halo {nama}, isi lain.'), /berubah/)
  const edited = 'Halo {nama}, kami kangen. Kamu {level} kami.'
  await refuse(() => db.call('sapain_edit', { p_operator: CASHIER, p_id: id, p_message: edited }), /Hanya owner/)
  await db.call('sapain_edit', { p_operator: OWNER, p_id: id, p_message: edited })
  await refuse(() => decide(id), /berubah/)
  expect(await decide(id, true, edited)).toBe(15)
  const opened = await page(person.portal_token), message = promo(opened)
  expect(customerMessage(opened)!.notes).toEqual(opened.notes)
  expect(message.text).toMatch(new RegExp(`^Halo ${person.name}, kami kangen\\. Kamu \\S+ kami\\.$`))
  expect(await shown()).toMatchObject({ status: 'approved', customers: 15, returned: 0, decided_via: 'dashboard' })
  expect((await shown()).decided_by).toBeTruthy()
  await refuse(() => decide(id, true, edited), /tidak menunggu/)
  const outside = await db.one("select portal_token from members where verified and not exists (select 1 from proposals p, jsonb_array_elements(p.recipients) r where (r->>'id')::int = members.id) limit 1")
  expect(promo(await page(outside.portal_token))).toBeNull()
})

it('yang izinnya dicabut atau sudah datang lagi tidak disapa', async () => {
  const id = await proposal(), [a, b] = await db.rows("select (r->>'id')::int as id from proposals, jsonb_array_elements(recipients) r where proposals.id = $1 limit 2", [id])
  await db.rows('update members set marketing_consent = false where id = $1', [a.id])
  await db.stamp((await db.active(b.id)).id)
  expect(await decide(id)).toBe(13)
})

it('pesan hilang setelah ditutup, ditarik, kedaluwarsa, atau pelanggan datang', async () => {
  const id = await proposal(), person = await recipient(id), open = async () => promo(await page(person.portal_token))
  await decide(id)
  const attempt = async (work: () => Promise<unknown>) => { await db.pg.exec('savepoint t'); await work(); expect(await open()).toBeNull(); await db.pg.exec('rollback to t; reset role'); expect(await open()).not.toBeNull() }
  await attempt(() => db.call('portal_close_message', { p_token: person.portal_token, p_id: `p${id}` }, 'anon'))
  await attempt(() => db.call('sapain_withdraw', { p_operator: OWNER, p_id: id }))
  await attempt(() => db.rows("update proposals set decided_at = decided_at - interval '15 days'"))
  await refuse(() => db.call('sapain_withdraw', { p_operator: CASHIER, p_id: id }), /Hanya owner/)
  await db.rows("update proposals set decided_at = decided_at - interval '1 hour'")
  await db.stamp((await db.active(person.id)).id)
  expect(await open()).toBeNull()
  expect((await shown()).returned).toBe(1)
  await finish(id, false) // a late answer changes nothing
  const next = await start()
  expect((await tool(next.id, 'hitung_segmen')).inactive).toBe(0) // nobody is greeted twice
  expect(await tool(next.id, 'baca_hasil_lalu')).toEqual([{ segment: 'inactive', status: 'approved', customers: 15, returned: 1 }])
})

it('usulan yang ditolak tidak pernah tampil', async () => {
  const id = await proposal(), person = await recipient(id)
  await refuse(() => decide(id, null as never), /Pilih/)
  expect(await decide(id, false)).toBe(0)
  expect(promo(await page(person.portal_token))).toBeNull()
  expect((await shown()).status).toBe('rejected')
  await refuse(() => decide(id), /tidak menunggu/)
})

it('bisnis lain tidak bisa membaca atau memutuskan, dan reset membersihkan', async () => {
  const id = await proposal()
  await db.pg.exec(`insert into auth.users values ('${USER}', 'dua@contoh.id')`)
  const shop = (await db.one("insert into business (name, phone, slug) values ('Roti Dua', '6281200000000', 'roti-dua') returning id")).id
  await db.rows('insert into private.accounts values ($1, $2)', [USER, shop])
  const boss = (await db.one("insert into staff (business_id, name, email, role, status) values ($1, 'Dua', 'dua@contoh.id', 'owner', 'active') returning id", [shop])).id
  await db.rows('update business set ai_enabled = true, sapain_enabled = true where id = $1', [shop])
  expect((await db.as(USER, dashboard)).proposals).toEqual([])
  await db.rows("update proposals set status = 'working', steps = '[{\"tool\": \"x\"}]'")
  expect(await db.as(USER, () => db.call('sapain_progress'))).toEqual([])
  await db.rows("update proposals set status = 'waiting'")
  await refuse(() => db.as(USER, () => decide(id, true, text, boss)), /tidak menunggu/)
  await refuse(() => db.as(USER, () => db.call('sapain_edit', { p_operator: boss, p_id: id, p_message: text })), /tidak menunggu/)
  await db.call('reset_demo', { p_operator: OWNER })
  const { proposals, cards, activities } = await dashboard()
  expect(proposals.map((p: any) => [p.segment, p.status])).toEqual([['atRisk', 'approved'], ['inactive', 'approved'], ['atRisk', 'approved']])
  for (const p of proposals) expect(p.returned).toBeGreaterThan(0)
  // The sample visits are on the cards too, and none of them is in the future.
  for (const c of cards.filter((c: any) => !c.completed_at && c.earned)) expect(activities.find((a: any) => a.card_id === c.id && a.type === 'stamp').after).toBe(c.earned)
  expect(activities.every((a: any) => new Date(a.created_at) <= new Date())).toBe(true)
})

/** Runs the agent on the real database with a model that follows a script. */
async function agent(script: ([name: string, args?: object | string][] | string)[], request = 'Bantu pelanggan lama kembali') {
  const { id, ...facts } = await start(request), seen: any[] = []
  const result = await run(facts, request, async messages => {
    seen.push(structuredClone(messages))
    const next = script[Math.min(seen.length, script.length) - 1]!
    if (next === 'mati') throw new Error('Groq 503')
    return { tokens: 100, message: typeof next === 'string' ? { role: 'assistant', content: next }
      : { role: 'assistant', tool_calls: next.map(([name, args = {}], i): Call => ({ id: `c${seen.length}${i}`, function: { name, arguments: typeof args === 'string' ? args : JSON.stringify(args) } })) } }
  }, (name, args) => tool(id, name, args))
  await finish(id, result.ok, result.note)
  return { ...result, seen, told: seen.at(-1).filter((m: any) => m.role === 'tool').map((m: any) => JSON.parse(m.content)) }
}

it('agen membaca data, memperbaiki pesan yang ditolak, lalu menunggu owner', async () => {
  const save = (message: string) => ['simpan_usulan', { segment: 'inactive', message, reason: '15 pelanggan lama tidak datang.' }] as [string, object]
  const { ok, tokens, seen, told } = await agent([[['baca_ringkasan'], ['hitung_segmen']], [save('Halo {nama}, diskon 20% hari ini.')], [save('Halo!')], [save(text)]])
  expect({ ok, tokens, rounds: seen.length }).toEqual({ ok: true, tokens: 400, rounds: 4 })
  expect(told.slice(2).map((r: any) => r.error)).toEqual(['Angka 20 tidak ada di data. Hapus dari pesan.', 'Pesan harus menyapa dengan {nama}.'])
  expect(await shown()).toMatchObject({ status: 'waiting', message: text, customers: 15, decided_at: null })
})

it('angka dari owner sendiri boleh dipakai', async () => {
  await agent([[['simpan_usulan', { segment: 'inactive', message: 'Halo {nama}, ada diskon 20% hari ini.', reason: 'x' }]]], 'Beri tahu ada diskon 20%')
  expect((await shown()).status).toBe('waiting')
})

it('alasan Sapain memakai nama segmen di dashboard, bukan nama kodenya', async () => {
  await agent([[['simpan_usulan', { segment: 'inactive', message: 'Halo {nama}, kami kangen kamu.', reason: 'Segmen inactive lebih banyak dari atRisk.' }]]])
  expect((await shown()).reason).toBe('Segmen Tidak aktif lebih banyak dari Mulai jarang datang.')
})

it('permintaan di luar tugas dijawab dengan alasan, tanpa usulan', async () => {
  expect(await agent(['Aku tidak bisa memberi stamp.'], 'Beri semua orang stamp gratis')).toMatchObject({ ok: true, note: 'Aku tidak bisa memberi stamp.' })
  expect(await shown()).toMatchObject({ status: 'stopped', note: 'Aku tidak bisa memberi stamp.', customers: 0 })
})

it('agen berhenti sendiri dan kredit kembali saat gagal', async () => {
  const used = async () => (await dashboard()).ai.used
  expect(await agent([[['baca_ringkasan']]])).toMatchObject({ ok: false, tokens: 600 }) // never finishes
  expect(await agent([[['baca_ringkasan', '{rusak']], 'mati'])).toMatchObject({ ok: false, told: [{ error: 'Isi alat bukan JSON yang benar.' }] })
  expect(await agent([''])).toMatchObject({ ok: false })
  expect(await used()).toBe(0)
})

it('daftar alat untuk model sama dengan yang dikenal database', async () => {
  const { id } = await start()
  for (const { function: f } of tools) expect((await tool(id, f.name)).error ?? '').not.toMatch(/tidak ada/)
})

it('campaign di kartu pelanggan gratis, bisa dihapus, dan bisa ditarik', async () => {
  const send = async (segment: string, message: string) => {
    const id = await db.call<number>('save_campaign', { p_operator: OWNER, p: { name: 'Kabar', segment, message } })
    return { id, sent: await db.call<number>('send_campaign', { p_operator: OWNER, p_campaign: id }) }
  }
  const alya = await db.member('Alya'), open = async () => promo(await page(alya.portal_token))
  expect((await db.member('Rani')).marketing_consent).toBe(false)
  const news = await send('all', 'Halo {nama}, {level} kami.{naik_level}')
  expect(await db.one('select channel, cost from campaigns where id = $1', [news.id])).toEqual({ channel: 'card', cost: 0 })
  const levels = (await page(alya.portal_token)).levels as string[], level = (await db.one('select name from private.levels() where id = $1', [alya.level])).name
  const next = levels[levels.indexOf(level) + 1]
  expect(await open()).toMatchObject({ id: `c${news.id}`, text: `Halo Alya, ${level} kami.${next ? ` Begitu kartu penuh, kamu naik ke level ${next}.` : ''}` })

  await db.rows("update campaigns set sent_at = sent_at - interval '1 hour' where id = $1", [news.id])
  await db.stamp((await db.active(alya.id)).id)
  expect((await open()).id).toBe(`c${news.id}`) // news stays after a visit
  await db.rows("update campaigns set segment = 'inactive' where id = $1", [news.id])
  expect(await open()).toBeNull() // an invitation does not
  await db.rows("update campaigns set segment = 'all' where id = $1", [news.id])

  await db.call('portal_close_message', { p_token: alya.portal_token, p_id: `c${news.id}` }, 'anon')
  expect(await open()).toBeNull()
  expect((await db.one("select count(*)::int as n from campaigns, jsonb_array_elements(recipients) r where r ? 'closed'")).n).toBe(1)

  expect(promo(await page((await db.member('Rani')).portal_token))).toBeNull() // no promo consent

  const second = await send('all', 'Lagi'), pull = (p_operator = OWNER) => db.call('withdraw_campaign', { p_operator, p_campaign: second.id })
  expect(await open()).toMatchObject({ id: `c${second.id}`, text: 'Lagi' })
  await refuse(() => pull(CASHIER), /Hanya owner/)
  await pull()
  expect(await open()).toBeNull()
  await refuse(pull, /tidak sedang tampil/)
})

it('lonceng berisi notifikasi rutin, terbaru dulu, dan stamp yang dibatalkan ikut hilang', async () => {
  const { id, portal_token } = await db.member('Rani'), notes = async () => (await page(portal_token)).notes as { kind: string; text: string; at: string }[]
  await db.rows("update activities set created_at = created_at - interval '40 days' where member_id = $1", [id])
  expect(await notes()).toEqual([])
  const card = await db.active(id)
  await db.rows('update cards set earned = goal - 2 where id = $1', [card.id])
  await db.stamp(card.id)
  expect(await notes()).toMatchObject([{ kind: 'stamp', text: `+1 stamp, sekarang ${card.goal - 1} dari ${card.goal}.` }])
  await db.rows("update activities set created_at = created_at - interval '1 hour' where member_id = $1", [id])
  await db.stamp(card.id)
  const full = await notes()
  expect(full.map(note => note.kind)).toEqual(['level', 'unlock', 'stamp'])
  expect(full[0]!.text).toMatch(/^Kamu naik ke level \S+\.$/)
  expect(full[1]!.text).toBe(`Kartu penuh. Reward kamu: ${card.reward}.`)
  await db.rows("update activities set type = 'void' where member_id = $1 and type = 'stamp'", [id])
  expect((await notes()).map(note => note.kind)).toEqual(['level', 'unlock'])
  expect((await db.one('select count(*)::int as n from messages')).n).toBe(0) // nothing goes to WhatsApp
})

it('bisnis contoh punya riwayat Sapain yang cocok dengan kunjungannya', async () => {
  await db.rows('select private.refresh_samples()')
  const seen = await db.rows(`select p.segment, p.message, p.decided_at < now() as past, jsonb_array_length(p.recipients) as people, private.sapain_returned(p) as back, private.sapain_wrong(p.message) as wrong
    from proposals p join business b on b.id = p.business_id where b.name = 'Kedai Bumi' order by p.id`)
  expect(seen.map(p => p.segment)).toEqual(['inactive', 'atRisk', 'inactive', 'atRisk'])
  for (const p of seen) {
    expect(p).toMatchObject({ past: true, wrong: null })
    expect(p.back).toBeGreaterThan(0)
    expect(p.back).toBeLessThan(p.people)
  }
  // Someone who has not come back yet still has the newest message on the card page, and enough people are left for a live run.
  const shop = (await db.one("select id from business where name = 'Kedai Bumi'")).id
  const quiet = await db.one(`select m.portal_token from proposals p cross join jsonb_array_elements(p.recipients) r join members m on m.id = (r->>'id')::int
    where p.business_id = $1 and p.decided_at > now() - interval '14 days' and not exists (select 1 from activities a where a.member_id = m.id and a.type = 'stamp' and a.created_at > p.decided_at) limit 1`, [shop])
  expect(JSON.stringify(await db.call('portal_open', { p_token: quiet.portal_token }, 'anon'))).toContain('sudah dua minggu lebih')
  expect((await db.one(`select count(*)::int as n from members m where business_id = $1 and marketing_consent and (select max(created_at) from activities where member_id = m.id) < now() - interval '30 days'
    and not exists (select 1 from proposals p, jsonb_array_elements(p.recipients) r where p.decided_at > now() - interval '14 days' and (r->>'id')::int = m.id)`, [shop])).n).toBeGreaterThan(50)
})
