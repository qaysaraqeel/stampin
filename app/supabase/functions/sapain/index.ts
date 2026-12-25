// Runs Sapain with Groq, with the same secret GROQ_API_KEY as draft-message.
// Deployed without the gateway's own JWT check, because sapain_start only runs for a signed-in owner and nothing happens before it.
import { run, tools, type Message } from './agent.ts'

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info' }
const reply = (body: object) => Response.json(body, { headers: cors })
const api = Deno.env.get('SUPABASE_URL')!, service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

const rpc = (name: string, args: object, apikey = service, authorization = `Bearer ${service}`) =>
  fetch(`${api}/rest/v1/rpc/${name}`, { method: 'POST', headers: { apikey, authorization, 'content-type': 'application/json' }, body: JSON.stringify(args) })

Deno.serve(async request => {
  if (request.method === 'OPTIONS') return new Response(null, { headers: cors })
  const login = request.headers.get('authorization'), apikey = request.headers.get('apikey'), groq = Deno.env.get('GROQ_API_KEY')
  if (!login || !apikey) return reply({ error: 'Masuk dulu untuk memakai Sapain.' })
  if (!groq) return reply({ error: 'AI belum dipasang di Stampin.' })
  const body = await request.json().catch(() => null), wish = String(body?.request ?? '').trim()

  const started = await rpc('sapain_start', { p_operator: body?.operator, p_request: wish }, apikey, login)
  const { id, ...facts } = await started.json()
  // P0001 is raised by private.fail, so its text is written for people.
  if (!started.ok) return reply({ error: facts.code === 'P0001' ? facts.message : 'Sapain belum bisa mulai. Coba lagi.' })

  const deadline = AbortSignal.timeout(100_000)
  async function model(messages: Message[], again = true): Promise<{ message: Message; tokens: number }> {
    const answer = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST', signal: AbortSignal.any([deadline, AbortSignal.timeout(25_000)]), headers: { authorization: `Bearer ${groq}`, 'content-type': 'application/json' },
      body: JSON.stringify({ model: 'openai/gpt-oss-120b', messages, tools, reasoning_effort: 'low', max_completion_tokens: 1500 }),
    })
    // Groq answers 400 when the model wrote a broken tool call; a second try usually works.
    if (answer.status === 400 && again) return model(messages, false)
    if (!answer.ok) throw new Error(`Groq ${answer.status}`)
    const result = await answer.json()
    return { message: result.choices[0].message, tokens: result.usage?.total_tokens ?? 0 }
  }
  const { ok, tokens, note } = await run(facts, wish, model, async (name, args) => {
    const used = await rpc('sapain_tool', { p_id: id, p_tool: name, p_args: args })
    if (!used.ok) throw new Error(`sapain_tool ${used.status}`)
    return used.json()
  })
  const failed = 'Sapain belum berhasil menyelesaikan kerjanya. Kredit tidak terpotong, coba lagi.'
  const finished = await rpc('sapain_finish', { p_id: id, p_ok: ok, p_tokens: tokens, p_note: ok ? note : failed })
  if (!finished.ok) console.error(`sapain_finish ${finished.status}`)
  return reply(ok ? { done: true } : { error: failed })
})
