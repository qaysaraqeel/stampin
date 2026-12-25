import { number } from './format'
import type { CustomLevel, DashboardData, Level, Program } from './types'

/** What the Loyalty Program form edits: the program plus the business name and bio printed on the card. A number is '' while its field is empty. */
export type Draft = Omit<Program, 'spend' | 'minimum' | 'expiry'> & { business: string; bio: string; spend: number | ''; minimum: number | ''; expiry: number | '' }

export const savedDraft = ({ business, program }: Pick<DashboardData, 'business' | 'program'>): Draft => {
  const { goal, reward, theme, finish, icon, method, spend, minimum, terms, expiry, status, custom_levels, levels } = program
  return { business: business.name, bio: business.bio, goal, reward, theme, finish, icon, method, spend, minimum, terms, expiry, status, custom_levels, levels }
}

/** What save_program receives. Levels edited before switching back to the default ones are left as they were saved. */
export function programPayload(draft: Draft, saved: Draft) {
  const clean = (level: CustomLevel) => level.id === 1 ? { id: 1, name: level.name.trim() }
    : { id: level.id, name: level.name.trim(), goal: level.goal, reward: level.reward?.trim(), theme: level.theme }
  return {
    ...draft, business: draft.business.trim(), bio: draft.bio.trim(), reward: draft.reward.trim(), terms: draft.terms.trim(),
    spend: draft.spend || (draft.method === 'spend' ? 0 : saved.spend), minimum: draft.minimum || 0, expiry: draft.expiry || 0,
    levels: draft.custom_levels ? draft.levels!.map(clean) : saved.levels?.map(clean) ?? null,
  }
}
export const isChanged = (draft: Draft, saved: Draft) => JSON.stringify(programPayload(draft, saved)) !== JSON.stringify(programPayload(saved, saved))

const defaultNames = ['Kenalan', 'Teman', 'Sahabat', 'Keluarga', 'Legenda']
/** Same as private.levels in the database, but for a draft that is not saved yet. */
export function draftLevels({ custom_levels, levels, goal, reward, theme }: Draft): Level[] {
  const colors = ['ocean', 'berry', 'amber', 'graphite', 'forest'].filter(color => color !== theme)
  const list: CustomLevel[] = custom_levels ? levels! : defaultNames.map((name, i) => ({ id: i + 1, name, theme: colors[i - 1] }))
  return list.map((level, i) => i === 0
    ? { no: 1, id: level.id, name: level.name, goal, reward, theme }
    : { no: i + 1, id: level.id, name: level.name, goal: level.goal ?? goal, reward: level.reward ?? reward, theme: level.theme ?? theme })
}

/** Custom levels start from the default five, unless they were edited or saved before. */
export const startLevels = (draft: Draft): CustomLevel[] =>
  draft.levels ?? draftLevels({ ...draft, custom_levels: false }).map(({ id, name, goal, reward, theme }) => id === 1 ? { id, name } : { id, name, goal, reward: reward.trim(), theme })

/** Ids of saved levels are not reused, so members of a deleted level do not end up in the new one. */
export function newLevel(draft: Draft, saved: Level[], themes: string[]): CustomLevel {
  const list = draft.levels!, used = [draft.theme, ...list.map(level => level.theme)]
  return {
    id: Math.max(...list.map(level => level.id), ...saved.map(level => level.id)) + 1, name: `Level ${list.length + 1}`,
    goal: list.at(-1)!.goal ?? draft.goal, reward: '', theme: themes.find(theme => !used.includes(theme)) ?? 'aurora',
  }
}

export function ruleSummary(draft: Draft, level: Level, showLevel: boolean) {
  const spend = draft.method === 'spend' ? `1 stamp setiap belanja Rp${number(draft.spend || 0)}` : '1 stamp setiap pembelian'
  return [
    showLevel && `Level ${level.no}, ${level.name || 'Tanpa nama'}.`,
    draft.status === 'paused' && 'Program sedang dijeda.',
    `${spend}${draft.minimum ? `, minimum transaksi Rp${number(draft.minimum)}` : ''}.`,
    `Kumpulkan ${level.goal} stamp untuk ${level.reward.trim() || 'reward'}.`,
    draft.expiry && `Reward berlaku ${draft.expiry} hari.`,
    !draft.custom_levels && 'Sama untuk semua level.',
  ].filter(Boolean).join(' ')
}

// Only for the first steps on Overview, so remembering it in this browser is enough.
const savedKey = (business: number) => `stampin-program-saved-${business}`
export const programSaved = (business: number) => localStorage.getItem(savedKey(business)) !== null
export const markProgramSaved = (business: number) => localStorage.setItem(savedKey(business), '1')
