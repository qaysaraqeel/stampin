import type { Activity, AiCredits, Member, Message } from './types'

/** Agreed draft pricing. Nothing is billed. */
export const plan = { price: 349_000, members: 500, memberStep: 500, memberStepPrice: 149_000, messages: 100, messageCost: 800 }

/** The same numbers as in buy_ai_credits. */
export const aiPack = { credits: 50, price: 10_000 }
export const aiLeft = (ai: AiCredits) => Math.max(0, ai.quota - ai.used) + ai.bought

export type Choice = { plan: 'perkenalan' | 'tumbuh'; members: number }
/** Everything on sale, as on the landing page. private.price in the database decides what is charged. */
export const choices: Choice[] = [{ plan: 'perkenalan', members: 100 }, ...[500, 1000, 1500, 2000].map(members => ({ plan: 'tumbuh' as const, members }))]
export const planName = (choice: Choice) => choice.plan === 'perkenalan' ? 'Perkenalan' : 'Tumbuh'
export const price = ({ plan: name, members }: Choice) =>
  name === 'perkenalan' ? 89_000 : plan.price + (members - plan.members) / plan.memberStep * plan.memberStepPrice
export const period = (choice: Choice) => choice.plan === 'perkenalan' ? 'untuk 3 bulan' : 'per bulan'

/** One OTP per verified new member plus each operational notification, since `start`. Campaigns use the balance instead. */
export function messagesUsed(members: Member[], activities: Activity[], messages: Message[], start: string) {
  const from = Date.parse(start), verified = new Set(members.filter(m => m.verified).map(m => m.id))
  return activities.filter(a => a.type === 'new' && Date.parse(a.created_at) >= from && (a.otp_sent || verified.has(a.member_id))).length
    + messages.filter(message => !message.campaign && Date.parse(message.created_at) >= from).length
}
