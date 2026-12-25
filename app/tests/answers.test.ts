import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from 'vitest'
import { daysAway, periodStats } from '../src/lib/analytics'
import { returned } from '../src/lib/campaigns'
import { joinMembers, readyRewards } from '../src/lib/members'
import { addDays, dayOf, overviewNumbers } from '../src/lib/stats'
import type { DashboardData } from '../src/lib/types'
import { answer, askPrompt, commands, keyboard, pickTopic, topicOf, topics, type Topic } from '../supabase/functions/telegram/answers'
import { openDb, OWNER, type Db } from './db'

const USER = '00000000-0000-4000-8000-000000000002'
let db: Db
const ask = (topic: string, chat = 77) => db.call<any>('telegram_answer', { p_chat: chat, p_topic: topic }, 'service_role')
const askAi = (chat = 77) => db.call<any>('telegram_ask', { p_chat: chat }, 'service_role')
async function connect(operator: number, chat: number) {
  const code = await db.call<string>('telegram_link', { p_operator: operator })
  await db.call('telegram_connect', { p_code: code, p_chat: chat, p_name: 'x' }, 'service_role')
}
async function refuse(work: () => Promise<unknown>, message: RegExp) {
  await db.pg.exec('savepoint s')
  let text = 'tidak ditolak'
  try { await work() } catch (error) { text = (error as Error).message; await db.pg.exec('rollback to s; reset role') }
  expect(text).toMatch(message)
}
beforeAll(async () => { db = await openDb() }, 60_000)
afterAll(() => db.pg.close())
beforeEach(async () => { await db.pg.exec('begin'); await connect(OWNER, 77) })
afterEach(async () => { await db.pg.exec('rollback'); await db.pg.exec('reset role') })

it('angka bot sama dengan dashboard', async () => {
  // Some activity today, whatever day the seed was made.
  for (const card of await db.rows('select id from cards where completed_at is null and goal - earned > 3 order by id limit 3')) await db.stamp(card.id)
  await db.rows(`insert into campaigns (business_id, name, segment, message, status, recipients, sent_at)
    select 1, 'Promo', 'all', 'x', 'sent', jsonb_agg(jsonb_build_object('id', id, 'name', name)), now() - interval '10 days' from (select id, name from members order by id limit 40) m`)
  const data = await db.call<DashboardData>('load_dashboard'), members = joinMembers(data), today = dayOf(Date.now())
  for (const [topic, days] of [['hariini', 1], ['minggu', 7]] as const) {
    const facts = await ask(topic)
    for (const [key, shift] of [['now', 0], ['before', days]] as const) {
      const to = addDays(today, -shift), from = addDays(to, 1 - days), stats = periodStats(data.activities, { from, to })
      const inside = data.activities.filter(a => dayOf(a.created_at) >= from && dayOf(a.created_at) <= to)
      expect(facts[key]).toEqual({ visits: stats.visits.length, joined: stats.joined, rewards: inside.filter(a => a.type === 'reward').length,
        stamps: stats.visits.reduce((sum, a) => sum + a.after! - a.before!, 0) })
    }
  }
  const away = daysAway(data.activities), sent = data.campaigns.filter(c => c.sent_at).toSorted((a, b) => b.sent_at!.localeCompare(a.sent_at!))[0]!
  expect((await ask('jarang')).total).toBe(members.filter(m => away(m.id) >= 30).length)
  expect((await ask('reward')).total).toBe(members.reduce((sum, m) => sum + readyRewards(m), 0))
  expect((await ask('hampir')).total).toBe(members.filter(m => m.active.earned && m.active.goal - m.active.earned <= 2).length)
  const people = await ask('member')
  expect(people).toMatchObject({ total: members.length, joined: overviewNumbers(members, data.activities).joined })
  expect(people.list).toEqual(data.levels.map(l => ({ name: l.name, n: members.filter(m => m.level === l.id).length })))
  expect((await ask('campaign')).last).toMatchObject({ name: sent.name, sent: sent.recipients.length, returned: returned(sent, data.activities).length })
  expect((await ask('kasir')).list.reduce((sum: number, x: any) => sum + x.n, 0)).toBe((await ask('hariini')).now.stamps)
  expect(await ask('paket')).toMatchObject({ plan: data.business.plan, balance: data.business.balance, ai: data.ai })
})

it('semua jawaban bisa ditulis, tanpa nomor telepon', async () => {
  const phones = (await db.rows('select phone from members')).map(m => m.phone)
  for (const topic of Object.keys(topics) as Topic[]) {
    const text = answer(topic, await ask(topic))
    expect(text).not.toMatch(/undefined|null|NaN/)
    expect(text.length).toBeLessThan(4096)
    expect(phones.some(phone => text.includes(phone))).toBe(false)
  }
  expect((await ask('jarang')).list.length).toBeLessThanOrEqual(10)
})

it('chat hanya melihat bisnisnya sendiri', async () => {
  expect(await ask('member', 88)).toBeNull()
  expect(await askAi(88)).toBeNull()
  await db.rows("insert into auth.users values ($1, 'dua@contoh.id')", [USER])
  const id = (await db.one("insert into business (name, phone, slug) values ('Roti Dua', '6281200000000', 'roti-dua') returning id")).id
  await db.rows('insert into private.accounts values ($1, $2)', [USER, id])
  await db.rows("insert into program (id, goal, reward, theme, finish, icon, method, spend) values ($1, 5, 'Roti gratis', 'berry', 'matte', 'croissant', 'visit', 10000)", [id])
  const boss = (await db.one("insert into staff (business_id, name, email, role, status) values ($1, 'Dua', 'dua@contoh.id', 'owner', 'active') returning id", [id])).id
  await db.as(USER, () => connect(boss, 88))
  expect(await ask('member', 88)).toMatchObject({ business: 'Roti Dua', total: 0 })
  expect((await ask('member')).total).toBe(248)
  for (const topic of Object.keys(topics) as Topic[]) expect(answer(topic, await ask(topic, 88))).toMatch(/^Roti Dua: /) // everything empty
  await db.rows("update business set status = 'suspended' where id = $1", [id])
  expect(await ask('member', 88)).toBeNull()
  await refuse(() => db.call('telegram_answer', { p_chat: 77, p_topic: 'member' }), /permission denied/)
  await refuse(() => db.call('telegram_ask', { p_chat: 77 }), /permission denied/)
})

it('pertanyaan bebas butuh izin dan memakai satu kredit', async () => {
  await refuse(askAi, /Aktifkan izinnya/)
  await db.rows('update business set ai_enabled = true where id = 1')
  const usage = await askAi(), used = async () => (await ask('paket')).ai.used
  expect(await used()).toBe(1)
  await db.call('ai_finish', { p_id: usage, p_ok: false, p_tokens: 9 }, 'service_role')
  expect(await used()).toBe(0)
})

it('tombol, perintah, dan pilihan AI', () => {
  expect(topicOf('/hariini')).toBe('hariini')
  expect(topicOf('Hampir reward')).toBe('hampir')
  expect(topicOf('minggu ini ramai?')).toBeUndefined()
  expect(keyboard.keyboard.flat().map(button => topicOf(button.text))).toEqual(Object.keys(topics))
  for (const { command, description } of commands) { expect(command).toMatch(/^[a-z0-9_]{1,32}$/); expect(description.length).toBeLessThan(256) }
  expect(pickTopic(' "Minggu". ')).toBe('minggu')
  for (const other of ['lain', 'hapus semua', '', null]) expect(pickTopic(other)).toBeUndefined()
  expect(askPrompt('x'.repeat(999))[1]!.content).toHaveLength(300)
})
