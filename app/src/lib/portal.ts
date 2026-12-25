import { phone } from './format'
import { rewardAvailable } from './members'
import type { Card, Level, Member } from './types'

type PortalCard = Pick<Card, 'id' | 'cycle' | 'earned' | 'goal' | 'reward' | 'business' | 'bio' | 'theme' | 'finish' | 'icon' | 'level' | 'level_no' | 'completed_at' | 'redeemed'> & { expired: boolean }
/** What portal_open returns. Everything except the first line is only there once the number is verified. */
export type PortalData = { business: string; verified: boolean; phone_hint: string } & Partial<OpenPortal>
type OpenPortal = { name: string; phone: string; face: number | null; seen_level: number; levels: string[]; cards: PortalCard[]; notes: Note[] }
/** One line behind the bell, newest first. Kind `promo` is a message from the business, already filled in for this customer. */
type Note = { id: string; text: string; at: string; kind: 'promo' | 'new' | 'stamp' | 'unlock' | 'level' | 'reward' }

/** The data public/customer.html draws. */
function message(member: { name: string; phone: string; verified: boolean; face: number | null }, levels: string[], cards: PortalCard[], seenLevel: number, notes: Note[] = []) {
  const list = cards.map(({ id, cycle, earned, goal, reward, business, bio, theme, finish, icon, level, level_no: levelNo, completed_at, redeemed, expired }) =>
    ({ id, cycle, earned, goal, reward, business, bio, theme, finish, icon, level, levelNo, redeemed, expired, done: completed_at !== null }))
  return {
    type: 'stampin-portal', levels, seenLevel, notes, member: { name: member.name, phone: phone(member.phone), verified: member.verified, face: member.face },
    active: list.find(card => !card.done)!, history: list.filter(card => card.done).sort((a, b) => a.cycle - b.cycle),
  }
}
export type PortalMessage = ReturnType<typeof message>

export const customerMessage = (data: PortalData): PortalMessage | null =>
  data.verified && data.cards ? message({ name: data.name!, phone: data.phone!, verified: true, face: data.face! }, data.levels!, data.cards, data.seen_level!, data.notes) : null

/** The same page as staff see it from the dashboard. */
export const previewMessage = (member: Member, levels: Level[]) =>
  message(member, levels.map(level => level.name), [member.active, ...member.history].map(card => ({ ...card, expired: card.completed_at !== null && !card.redeemed && !rewardAvailable(card) })), member.active.level_no)

export const portalLink = (slug: string, token: string) => `${import.meta.env.VITE_LINK_ORIGIN || location.origin}/${slug}/m/${token}`
