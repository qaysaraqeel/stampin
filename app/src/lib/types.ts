export type Level = { no: number; id: number; name: string; goal: number; reward: string; theme: string }
/** A level as the owner sets it up. Level 1 only has a name; the rest of it follows the program. */
export type CustomLevel = { id: number; name: string; goal?: number; reward?: string; theme?: string }
export type Program = {
  goal: number; reward: string; theme: string; finish: string; icon: string; method: 'visit' | 'spend'; spend: number; minimum: number
  terms: string; expiry: number; status: 'active' | 'paused'; custom_levels: boolean; levels: CustomLevel[] | null
}
export type Staff = { id: number; name: string; email: string; role: 'owner' | 'cashier'; status: string }
export type Card = {
  id: string; member_id: number; cycle: number; earned: number; goal: number; reward: string
  business: string; bio: string; theme: string; finish: string; icon: string
  method: 'visit' | 'spend'; spend: number; minimum: number; terms: string
  level: string; level_no: number; completed_at: string | null; expires_at: string | null; redeemed: boolean
}
export type Activity = {
  id: number; type: string; member_id: number; name: string; otp_sent?: boolean; card_id?: string; operator: string; detail: string
  was?: string; created_at: string; before?: number; after?: number; goal?: number
  amount?: number; reward?: string; reason?: string; level?: string; void_by?: string; void_at?: string; next_card_id?: string; expires_at?: string
}
export type MemberRow = {
  id: number; name: string; phone: string; verified: boolean; consent: boolean; marketing_consent: boolean
  level: number; portal_token: string; created_at: string; /** 1 to 9; null until the customer picks one. */ face: number | null
}
/** A member with the active card and the finished cards, newest first. */
export type Member = MemberRow & { active: Card; history: Card[] }
/** Channel `whatsapp` only exists in history. `level` is null for every level; `level_missing` when the level of a draft was deleted. */
export type Campaign = {
  id: number; name: string; channel: 'whatsapp' | 'card'; segment: string; level: number | null; level_missing: boolean; level_name: string | null; message: string
  status: 'draft' | 'sent'; cost: number; recipients: { id: number; name: string }[]; sent_at: string | null; withdrawn_at: string | null; updated_at: string; sapain?: boolean
}
export type Business = {
  id: number; name: string; bio: string; slug: string; category: string; address: string; phone: string
  plan_start: string; plan_renews: string
  plan: 'perkenalan' | 'tumbuh'; member_limit: number
  ai_enabled: boolean; sapain_enabled: boolean
}
/** One run of Sapain. `note` says why there is no proposal; `returned` counts recipients who visited after approval. */
export type Proposal = {
  id: number; request: string; status: 'working' | 'waiting' | 'approved' | 'rejected' | 'withdrawn' | 'stopped' | 'expired'
  segment: string | null; message: string | null; reason: string | null; note: string | null
  steps: { tool: string; result: { error?: string }; at: string }[]; recipients: { id: number }[]; customers: number; returned: number
  decided_by: string | null; decided_at: string | null; created_at: string
}
/** AI credits: `used` of this month's `quota`, and what is left of the `bought` ones. */
export type AiCredits = { quota: number; used: number; bought: number }
/** `hour` is Jakarta time. `name` is the connected Telegram account. */
export type Telegram = { connected: boolean; name: string | null; report: boolean; hour: number }
export type DashboardData = {
  business: Business
  ai: AiCredits
  telegram: Telegram
  program: Program
  levels: Level[]; staff: Staff[]; members: MemberRow[]; cards: Card[]; activities: Activity[]; campaigns: Campaign[]; proposals: Proposal[]
}
