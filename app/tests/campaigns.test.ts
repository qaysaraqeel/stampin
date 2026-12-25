import { expect, it } from 'vitest'
import { audienceFinder, campaignStatus, messageTemplate, personalize, returned, sapainCampaign, segmentKeys, targetText } from '../src/lib/campaigns'
import { joinMembers } from '../src/lib/members'
import { dayOf } from '../src/lib/stats'
import type { Activity, Campaign, DashboardData, Level, Member, Proposal } from '../src/lib/types'
import { openDb } from './db'
import prototype from './prototype-numbers.json'

it('penerima sama dengan database, di setiap segmen dan level', async () => {
  const db = await openDb(), data = await db.call<DashboardData>('load_dashboard')
  const find = audienceFinder(joinMembers(data), data.activities, Date.parse((await db.one('select now()::text as t')).t))
  for (const segment of segmentKeys) for (const level of [null, ...data.levels.map(l => l.id)]) {
    const expected = (await db.rows('select id from private.audience($1, $2)', [segment, level])).map(row => row.id)
    expect(find(segment, level).map(m => m.id), `${segment} ${level}`).toEqual(expected)
  }
  // The prototype was counted at 20:00 WIB, and the 7 and 30 day windows depend on the hour.
  const evening = audienceFinder(joinMembers(data), data.activities, Date.parse(`${dayOf(new Date().toISOString())}T20:00:00+07:00`))
  expect(Object.fromEntries(segmentKeys.map(key => [key, evening(key).length]))).toEqual(prototype.audience)
  await db.pg.close()
})

const levels = [{ no: 1, id: 1, name: 'Kenalan' }, { no: 2, id: 4, name: 'Teman' }] as Level[]
const campaign = (over: Partial<Campaign>) => ({ segment: 'almost', level: null, level_missing: false, level_name: null, status: 'draft', recipients: [], sent_at: null, ...over }) as Campaign

it('pesan mengisi nama dan level, tanpa sisa tanda kurung', () => {
  const text = messageTemplate('almost', 'Kopi $& Teh')
  expect(text).toContain('di Kopi $& Teh sudah')
  expect(personalize(text, levels, { name: "Ra$'ni", level: 1 } as Member)).toMatch(/^Halo Ra\$'ni!.*kamu! Begitu kartu penuh, kamu naik ke level Teman\.$/)
  expect(personalize('{nama} {level}. {naik_level}', levels, { name: 'Bima', level: 4 } as Member)).toBe('Bima Teman.')
  expect(personalize('{nama} {level}', levels, undefined, 4)).toBe('Pelanggan Teman')
})
it('target menyebut level yang dipilih', () => {
  expect([{}, { level: 4 }, { level_missing: true }, { status: 'sent', level: 9, level_name: 'Lama' } as const].map(over => targetText(campaign(over), levels)))
    .toEqual(['Hampir reward', 'Hampir reward · Teman', 'Hampir reward · pilih level lagi', 'Hampir reward · Lama'])
})
it('kembali berkunjung hanya dihitung setelah pengiriman', () => {
  const act = (member_id: number, created_at: string, type = 'stamp') => ({ member_id, created_at, type }) as Activity
  const sent = campaign({ status: 'sent', sent_at: '2026-12-20T03:00:00Z', recipients: [1, 2, 3].map(id => ({ id, name: '' })) })
  expect(returned(sent, [act(1, '2026-12-20T03:00:01Z'), act(1, '2026-12-21T03:00:00Z'), act(2, '2026-12-20T02:00:00Z'), act(3, '2026-12-21T03:00:00Z', 'void'), act(9, '2026-12-21T03:00:00Z')])).toEqual([1])
})

it('status campaign di kartu mengikuti 14 hari dan penarikan', () => {
  const now = Date.parse('2026-12-25T00:00:00Z'), card = { channel: 'card', status: 'sent', sent_at: '2026-12-20T00:00:00Z' } as const
  expect([{}, card, { ...card, sent_at: '2026-12-01T00:00:00Z' }, { ...card, withdrawn_at: '2026-12-21T00:00:00Z' }, { ...card, channel: 'whatsapp' } as const].map(over => campaignStatus(campaign(over), now).text))
    .toEqual(['Draft', 'Tampil di kartu', 'Selesai', 'Ditarik', 'Dikirim · demo'])
})

it('usulan Sapain yang disetujui masuk riwayat campaign', () => {
  const row = sapainCampaign({ id: 3, segment: 'inactive', message: 'Hai', status: 'withdrawn', recipients: [{ id: 1 }, { id: 9 }], decided_at: '2026-12-20T00:00:00Z' } as Proposal, [{ id: 1, name: 'Alya' }] as Member[])
  expect(row).toMatchObject({ channel: 'card', sapain: true, sent_at: '2026-12-20T00:00:00Z', recipients: [{ id: 1, name: 'Alya' }, { id: 9, name: 'Member dihapus' }] })
  expect(campaignStatus(row).text).toBe('Ditarik')
})
