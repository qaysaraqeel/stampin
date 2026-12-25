import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'

const file = (name: string) => readFileSync(new URL(`../supabase/${name}`, import.meta.url), 'utf8')

export const OWNER = 1
export const CASHIER = 2
export const DEMO_USER = '00000000-0000-4000-8000-000000000001'

/** A fresh database built from the same files that go to Supabase. */
export async function openDb() {
  const pg = await PGlite.create()
  await pg.exec(`create role anon; create role authenticated; create role service_role; revoke all on schema public from public; grant usage on schema public to service_role;
    create schema auth; create table auth.users (id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    insert into auth.users values ('${DEMO_USER}', 'demo@contoh.id'); set request.jwt.claim.sub = '${DEMO_USER}';`)
  await pg.exec(file('migrations/0001_schema.sql'))
  await pg.exec(file('migrations/0002_functions.sql'))
  await pg.exec(file('migrations/0003_delete_campaign.sql'))
  await pg.exec(file('seed.sql'))
  await pg.exec(file('migrations/0004_many_businesses.sql'))
  await pg.exec(file('migrations/0005_signup.sql'))
  await pg.exec(file('migrations/0006_admin.sql'))
  await pg.exec(file('migrations/0007_faces.sql'))
  await pg.exec(file('migrations/0008_live_samples.sql'))
  await pg.exec(file('migrations/0009_ai_credits.sql'))
  await pg.exec(file('migrations/0010_telegram.sql'))
  await pg.exec(file('migrations/0011_telegram_answers.sql'))
  await pg.exec(file('migrations/0012_story.sql'))
  await pg.exec(file('migrations/0013_sapain.sql'))
  await pg.exec('delete from business where sample') // most tests count rows; admin.test.ts brings the samples back

  const rows = async <T = any>(sql: string, args: unknown[] = []) => (await pg.query<T>(sql, args)).rows
  const one = async <T = any>(sql: string, args: unknown[] = []) => (await rows<T>(sql, args))[0]
  /** Calls a function the way the web app does: logged in as the demo account. */
  const call = async <T = any>(name: string, args: Record<string, unknown> = {}, role = 'authenticated') => {
    const keys = Object.keys(args)
    await pg.exec(`set role ${role}`)
    const sql = `select public.${name}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as v`
    const row = await one<{ v: T }>(sql, keys.map((k) => args[k]))
    await pg.exec('reset role') // after an error the caller's rollback resets the role
    return row?.v as T
  }
  const member = (name: string) => one('select * from members where name = $1', [name])
  const active = (id: number) => one('select * from cards where member_id = $1 and completed_at is null', [id])
  const history = (id: number) => rows('select * from cards where member_id = $1 and completed_at is not null order by cycle desc', [id])
  const last = (type: string) => one('select * from activities where type = $1 order by id desc limit 1', [type])
  /** The program settings as the Loyalty Program form sends them. */
  const program = async (changes: Record<string, unknown> = {}) => {
    const p = await one('select * from program'), b = await one('select * from business')
    return { ...p, business: b.name, bio: b.bio, ...changes }
  }
  const save = async (changes: Record<string, unknown>) => call('save_program', { p_operator: OWNER, p: await program(changes) })
  const stamp = (card: string, extra: Record<string, unknown> = {}) => call('give_stamp', { p_operator: CASHIER, p_card: card, p_repeat: true, ...extra })
  const join = (name: string, phone: string) =>
    call<{ member_id: number; card_id: string; token: string }>('register_member', { p_operator: CASHIER, p_name: name, p_phone: phone, p_consent: true })
  /** Runs `work` signed in as another account. */
  const as = async <T>(user: string, work: () => Promise<T>) => {
    await pg.exec(`set request.jwt.claim.sub = '${user}'`)
    try {
      const result = await work()
      await pg.exec(`set request.jwt.claim.sub = '${DEMO_USER}'`)
      return result
    } catch (error) {
      // Inside a failed transaction this is refused; the caller's rollback then brings the demo account back.
      await pg.exec(`set request.jwt.claim.sub = '${DEMO_USER}'`).catch(() => {})
      throw error
    }
  }
  return { pg, as, rows, one, call, member, active, history, last, program, save, stamp, join }
}
export type Db = Awaited<ReturnType<typeof openDb>>
