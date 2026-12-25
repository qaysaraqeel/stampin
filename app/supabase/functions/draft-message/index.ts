// Writes a campaign message with Groq. The key stays here: set the secret GROQ_API_KEY in Supabase.
// Deployed without the gateway's own JWT check, because ai_draft_start only runs for a signed-in owner and nothing happens before it.
import { clean, prompt, tones } from './prompt.ts'

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info' }
const reply = (body: object) => Response.json(body, { headers: cors })
const api = Deno.env.get('SUPABASE_URL')!, service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

const rpc = (name: string, args: object, apikey: string, authorization: string) =>
  fetch(`${api}/rest/v1/rpc/${name}`, { method: 'POST', headers: { apikey, authorization, 'content-type': 'application/json' }, body: JSON.stringify(args) })

Deno.serve(async request => {
  if (request.method === 'OPTIONS') return new Response(null, { headers: cors })
  const login = request.headers.get('authorization'), apikey = request.headers.get('apikey'), groq = Deno.env.get('GROQ_API_KEY')
  if (!login || !apikey) return reply({ error: 'Masuk dulu untuk memakai AI.' })
  if (!groq) return reply({ error: 'AI belum dipasang di Stampin. Pesanmu tidak berubah.' })
  const body = await request.json().catch(() => null)
  if (!body || !Object.hasOwn(tones, body.tone)) return reply({ error: 'Pilih gaya pesan.' })
  const topic = String(body.topic ?? '').slice(0, 70)

  const started = await rpc('ai_draft_start', { p_operator: body.operator, p_segment: body.segment, p_level: body.level ?? null }, apikey, login)
  const facts = await started.json()
  // P0001 is raised by private.fail, so its text is written for people.
  if (!started.ok) return reply({ error: facts.code === 'P0001' ? facts.message : 'Draft belum bisa dibuat. Coba lagi.' })

  let message: string | null = null, tokens = 0
  try {
    const answer = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST', signal: AbortSignal.timeout(25_000), headers: { authorization: `Bearer ${groq}`, 'content-type': 'application/json' },
      body: JSON.stringify({ model: 'openai/gpt-oss-120b', messages: prompt(facts, body.segment, body.tone, topic), reasoning_effort: 'low', max_completion_tokens: 1200 }),
    })
    if (!answer.ok) throw new Error(`Groq ${answer.status}`)
    const result = await answer.json()
    tokens = result.usage?.total_tokens ?? 0
    message = clean(result.choices?.[0]?.message?.content, facts, topic)
    if (!message) console.error('Draft ditolak pemeriksaan')
  } catch (error) {
    console.error((error as Error).message)
  }
  const finished = await rpc('ai_finish', { p_id: facts.id, p_ok: Boolean(message), p_tokens: tokens }, service, `Bearer ${service}`)
  if (!finished.ok) console.error(`ai_finish ${finished.status}`)
  return reply(message ? { message } : { error: 'AI belum berhasil membuat draft. Kredit tidak terpotong, coba lagi.' })
})
