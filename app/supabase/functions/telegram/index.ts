// The Stampin bot: connects an owner's chat, answers questions and sends the daily reports. Secrets in Supabase: TELEGRAM_BOT_TOKEN, and GROQ_API_KEY for the tips and typed questions.
// Deployed without the gateway's own JWT check, because Telegram calls it too. Who may do what is checked below, per caller.
import { answer, askPrompt, commands, keyboard, pickTopic, topicOf, type Topic } from './answers.ts'
import { cleanTip, plainTip, prompt, report, type Facts } from './report.ts'

type Due = Facts & { id: number; chat: number; usage: number | null }
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info' }
const reply = (body: object, status = 200) => Response.json(body, { status, headers: cors })
const api = Deno.env.get('SUPABASE_URL')!, service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

const rpc = (name: string, args: object, apikey = service, authorization = `Bearer ${service}`) =>
  fetch(`${api}/rest/v1/rpc/${name}`, { method: 'POST', headers: { apikey, authorization, 'content-type': 'application/json' }, body: JSON.stringify(args) })
const bot = (token: string, method: string, args: object = {}) =>
  fetch(`https://api.telegram.org/bot${token}/${method}`, { method: 'POST', signal: AbortSignal.timeout(15_000), headers: { 'content-type': 'application/json' }, body: JSON.stringify(args) })

/** What Telegram must send along, so nobody else can pretend to be it. Follows from the token, so there is no second secret to keep. */
async function hookSecret(token: string) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`stampin-webhook:${token}`))
  return [...new Uint8Array(hash)].map(byte => byte.toString(16).padStart(2, '0')).join('')
}

async function link(token: string, operator: unknown, apikey: string, login: string) {
  const made = await rpc('telegram_link', { p_operator: operator }, apikey, login)
  const code = await made.json()
  // P0001 is raised by private.fail, so its text is written for people.
  if (!made.ok) return reply({ error: code.code === 'P0001' ? code.message : 'Telegram belum bisa dihubungkan. Coba lagi.' })
  const [me, hook] = await Promise.all([bot(token, 'getMe'),
    bot(token, 'setWebhook', { url: `${api}/functions/v1/telegram`, secret_token: await hookSecret(token), allowed_updates: ['message'] })])
  if (!me.ok || !hook.ok) {
    console.error(`getMe ${me.status}, setWebhook ${hook.status}`)
    return reply({ error: 'Bot Telegram Stampin belum siap. Coba lagi nanti.' })
  }
  return reply({ url: `https://t.me/${(await me.json()).result.username}?start=${code}` })
}

async function heard(token: string, update: any) {
  const message = update?.message, chat = message?.chat
  if (chat?.type !== 'private' || typeof message.text !== 'string') return reply({})
  const say = (text: string, buttons = true) => reply({ method: 'sendMessage', chat_id: chat.id, text, ...(buttons && { reply_markup: keyboard }) })
  const stranger = () => say('Chat ini belum terhubung. Hubungkan di Stampin: Settings > Telegram & AI.', false)
  const menu = () => bot(token, 'setMyCommands', { commands }).catch(() => null) // the error could show the token
  const show = async (topic: Topic) => {
    const found = await rpc('telegram_answer', { p_chat: chat.id, p_topic: topic })
    if (!found.ok) return say('Datanya belum bisa dibaca. Coba lagi sebentar.')
    const facts = await found.json()
    return facts ? say(answer(topic, facts)) : stranger()
  }

  const code = message.text.match(/^\/start ([\w-]{1,64})$/)?.[1]
  if (code) {
    const joined = await rpc('telegram_connect', { p_code: code, p_chat: chat.id, p_name: chat.username ? `@${chat.username}` : chat.first_name ?? 'Telegram' })
    if (!joined.ok) return say('Belum berhasil terhubung. Coba lagi dari Stampin.', false)
    const name = await joined.json()
    if (!name) return say('Tautan ini sudah dipakai atau kedaluwarsa. Buat yang baru di Stampin: Settings > Telegram & AI.', false)
    await menu()
    return say(`Terhubung dengan ${name}. Laporan harian akan dikirim ke sini, dan jamnya bisa diubah di Stampin.\n\nTekan tombol di bawah untuk melihat data bisnismu.`)
  }
  const topic = topicOf(message.text)
  if (topic) return show(topic)
  if (message.text.startsWith('/')) {
    await menu()
    return say('Tekan tombol di bawah, atau ketik pertanyaanmu. Tombol gratis, pertanyaan bebas memakai 1 kredit AI.')
  }

  const asked = await rpc('telegram_ask', { p_chat: chat.id }), usage = await asked.json()
  // P0001 is raised by private.fail, so its text is written for people.
  if (!asked.ok) return say(`${usage.code === 'P0001' ? usage.message : 'Pertanyaanmu belum bisa dibaca.'}\n\nTombol di bawah tetap bisa dipakai.`)
  if (usage === null) return stranger()
  const { text, tokens } = await groq(askPrompt(message.text), 400), picked = pickTopic(text)
  await rpc('ai_finish', { p_id: usage, p_ok: Boolean(picked), p_tokens: tokens })
  return picked ? show(picked) : say(text ? 'Aku belum bisa menjawab itu. Kredit tidak terpotong. Yang bisa kujawab ada di tombol bawah.' : 'AI sedang tidak bisa dihubungi. Kredit tidak terpotong. Pakai tombol di bawah dulu, ya.')
}

/** The AI's text, or null when it could not be reached. */
async function groq(messages: object[], limit: number): Promise<{ text: string | null; tokens: number }> {
  try {
    const answer = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST', signal: AbortSignal.timeout(20_000), headers: { authorization: `Bearer ${Deno.env.get('GROQ_API_KEY')}`, 'content-type': 'application/json' },
      body: JSON.stringify({ model: 'openai/gpt-oss-120b', messages, reasoning_effort: 'low', max_completion_tokens: limit }),
    })
    if (!answer.ok) throw new Error(`Groq ${answer.status}`)
    const result = await answer.json()
    return { text: result.choices?.[0]?.message?.content || null, tokens: result.usage?.total_tokens ?? 0 }
  } catch (error) {
    console.error((error as Error).message)
    return { text: null, tokens: 0 }
  }
}

async function aiTip(due: Due) {
  if (!due.usage) return null
  const { text, tokens } = await groq(prompt(due), 800), tip = cleanTip(text)
  await rpc('ai_finish', { p_id: due.usage, p_ok: Boolean(tip), p_tokens: tokens })
  return tip
}

async function send(token: string, due: Due) {
  const text = report(due, await aiTip(due) ?? plainTip(due))
  const sent = await bot(token, 'sendMessage', { chat_id: due.chat, text }).catch(() => null) // the error could show the token
  if (!sent?.ok) console.error(`sendMessage ${sent?.status ?? 'tidak terhubung'}`)
  const result = sent?.ok ? 'sent' : sent?.status === 403 ? 'gone' : 'retry'
  const marked = await rpc('telegram_done', { p_business: due.id, p_chat: due.chat, p_result: result })
  if (!marked.ok) console.error(`telegram_done ${marked.status}`)
}

Deno.serve(async request => {
  if (request.method === 'OPTIONS') return new Response(null, { headers: cors })
  const token = Deno.env.get('TELEGRAM_BOT_TOKEN')
  if (!token) return reply({ error: 'Bot Telegram belum dipasang di Stampin.' })
  const body = await request.json().catch(() => null)

  const secret = request.headers.get('x-telegram-bot-api-secret-token')
  if (secret) return secret === await hookSecret(token) ? heard(token, body) : reply({}, 401)

  // Open on purpose: it only sends reports that are due, each one once.
  if (body?.action === 'reports') {
    const due = await rpc('telegram_due', {})
    if (!due.ok) return reply({ error: 'Laporan belum bisa dibaca.' }, 500)
    await Promise.all((await due.json() as Due[]).map(one => send(token, one)))
    return reply({})
  }

  const login = request.headers.get('authorization'), apikey = request.headers.get('apikey')
  if (body?.action !== 'link' || !login || !apikey) return reply({ error: 'Masuk dulu untuk menghubungkan Telegram.' })
  try {
    return await link(token, body.operator, apikey, login)
  } catch {
    return reply({ error: 'Telegram belum bisa dihubungi. Coba lagi.' })
  }
})
