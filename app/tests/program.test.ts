import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from 'vitest'
import { draftLevels, isChanged, newLevel, programPayload, ruleSummary, savedDraft, startLevels, type Draft } from '../src/lib/program'
import type { DashboardData } from '../src/lib/types'
import { OWNER, openDb, type Db } from './db'

let db: Db
beforeAll(async () => { db = await openDb() }, 60_000)
afterAll(() => db.pg.close())
beforeEach(async () => { await db.pg.exec('begin') })
afterEach(async () => { await db.pg.exec('rollback') })
const load = () => db.call<DashboardData>('load_dashboard')
const themes = ['aurora', 'forest', 'berry', 'ocean', 'amber', 'graphite']

it('level di form sama dengan level di database, default maupun atur sendiri', async () => {
  const start = await load(), saved = savedDraft(start)
  expect(draftLevels(saved)).toEqual(start.levels)
  expect(isChanged(saved, saved)).toBe(false)
  const drafts: Draft[] = [
    { ...saved, theme: 'ocean', goal: 8, reward: 'Gratis teh' },
    { ...saved, custom_levels: true, levels: startLevels(saved) },
    { ...saved, custom_levels: true, levels: [{ id: 1, name: 'Awal' }, { id: 7, name: 'Inti', goal: 5, reward: 'Roti', theme: 'forest' }] },
  ]
  for (const draft of drafts) {
    expect(isChanged(draft, saved)).toBe(true)
    await db.call('save_program', { p_operator: OWNER, p: programPayload(draft, saved) })
    const now = await load()
    expect(now.levels).toEqual(draftLevels(draft))
    expect(isChanged(savedDraft(now), draft)).toBe(false)
  }
})
it('level yang diubah lalu kembali ke default tidak dianggap perubahan', async () => {
  const saved = savedDraft(await load())
  expect(isChanged({ ...saved, custom_levels: false, levels: startLevels(saved) }, saved)).toBe(false)
  expect(isChanged({ ...saved, reward: saved.reward + ' ' }, saved)).toBe(false)
})
it('level baru memakai id dan warna yang belum dipakai', async () => {
  const { levels, ...data } = await load(), saved = savedDraft(data)
  const draft = { ...saved, custom_levels: true, levels: startLevels(saved).slice(0, 2) }
  expect(newLevel(draft, levels, themes)).toEqual({ id: 6, name: 'Level 3', goal: 10, reward: '', theme: 'forest' })
})
it('ringkasan aturan', async () => {
  const saved = savedDraft(await load()), level = draftLevels(saved)[0]!
  expect(ruleSummary(saved, level, false)).toBe('1 stamp setiap pembelian. Kumpulkan 10 stamp untuk Gratis 1 porsi. Sama untuk semua level.')
  expect(ruleSummary({ ...saved, custom_levels: true, status: 'paused', method: 'spend', spend: 25000, minimum: 20000, expiry: 7 }, level, true))
    .toBe('Level 1, Kenalan. Program sedang dijeda. 1 stamp setiap belanja Rp25.000, minimum transaksi Rp20.000. Kumpulkan 10 stamp untuk Gratis 1 porsi. Reward berlaku 7 hari.')
})
