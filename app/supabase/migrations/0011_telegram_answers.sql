-- The bot answers questions about the dashboard. It only reads, and the numbers follow the same rules as the pages.

begin;

alter table private.telegram add column connected_at timestamptz;

create or replace function private.telegram_join(p_code text, p_chat bigint, p_name text) returns text language sql security definer set search_path = '' as $$
  with joined as (
    update private.telegram t set chat_id = p_chat, name = left(p_name, 64), code = null, code_expires = null, claimed_at = null, connected_at = now()
    from public.business b
    where t.code = encode(sha256(p_code::bytea), 'hex') and t.code_expires > now() and b.id = t.business_id and b.status = 'active'
    returning b.name)
  select name from joined
$$;

-- Continues this request as the owner who connected the chat, so row level security shows that business only.
-- A chat connected to several businesses gets the latest one.
create function private.telegram_enter(p_chat bigint) returns boolean language plpgsql security definer set search_path = '' as $$
declare u uuid;
begin
  select a.user_id into u from private.telegram t join public.business b on b.id = t.business_id join private.accounts a on a.business_id = t.business_id
  where t.chat_id = p_chat and b.status = 'active' order by t.connected_at desc nulls last limit 1;
  if u is null then return false; end if;
  perform set_config('request.jwt.claim.sub', u::text, true), set_config('request.jwt.claims', jsonb_build_object('sub', u, 'role', 'authenticated')::text, true);
  return true;
end $$;

create function private.telegram_count(p_from timestamptz, p_to timestamptz) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('stamps', coalesce(sum(after - before) filter (where type = 'stamp'), 0), 'visits', count(*) filter (where type = 'stamp'),
    'joined', count(*) filter (where type = 'new'), 'rewards', count(*) filter (where type = 'reward'))
  from public.activities where created_at >= p_from and created_at < p_to
$$;

-- Null when the chat is not connected.
create function public.telegram_answer(p_chat bigint, p_topic text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare days int := case p_topic when 'minggu' then 7 else 1 end; since timestamptz; f jsonb;
begin
  if not private.telegram_enter(p_chat) then return null; end if;
  since := (date_trunc('day', now() at time zone 'Asia/Jakarta') - (days - 1) * interval '1 day') at time zone 'Asia/Jakarta';
  if p_topic in ('hariini', 'minggu') then
    f := jsonb_build_object('now', private.telegram_count(since, 'infinity'), 'before', private.telegram_count(since - days * interval '1 day', since));
  elsif p_topic = 'hampir' then
    with x as (select m.name, c.goal - c.earned as n from public.members m join public.cards c on c.member_id = m.id
               where c.completed_at is null and c.earned > 0 and c.goal - c.earned between 1 and 2)
    select jsonb_build_object('total', (select count(*) from x), 'list', coalesce(jsonb_agg(l), '[]')) into f from (select * from x order by n, name limit 10) l;
  elsif p_topic = 'reward' then
    with x as (select m.name, c.reward, c.expires_at from public.members m join public.cards c on c.member_id = m.id
               where c.completed_at is not null and not c.redeemed and (c.expires_at is null or c.expires_at > now()))
    select jsonb_build_object('total', (select count(*) from x), 'soon', (select count(*) from x where expires_at < now() + interval '7 days'), 'list', coalesce(jsonb_agg(l), '[]')) into f
    from (select name, reward, ceil(extract(epoch from expires_at - now()) / 86400)::int as n from x order by expires_at nulls last, name limit 10) l;
  elsif p_topic = 'jarang' then
    with x as (select m.name, floor(extract(epoch from now() - max(a.created_at)) / 86400)::int as n
               from public.members m join public.activities a on a.member_id = m.id and a.type in ('new', 'stamp') group by m.id, m.name)
    select jsonb_build_object('total', (select count(*) from x where n >= 30), 'list', coalesce(jsonb_agg(l), '[]')) into f
    from (select * from x where n >= 30 order by n desc, name limit 10) l;
  elsif p_topic = 'member' then
    select jsonb_build_object('total', (select count(*) from public.members), 'limit', b.member_limit,
      'joined', (select count(distinct a.member_id) from public.activities a join public.members m on m.id = a.member_id where a.type = 'new' and a.created_at >= since - interval '29 days'),
      'list', (select jsonb_agg(jsonb_build_object('name', l.name, 'n', (select count(*) from public.members m where m.level = l.id)) order by l.no) from private.levels() l)) into f
    from public.business b;
  elsif p_topic = 'kasir' then
    select jsonb_build_object('list', coalesce(jsonb_agg(l), '[]')) into f
    from (select operator as name, sum(after - before)::int as n, count(*)::int as visits from public.activities
          where type = 'stamp' and created_at >= since group by operator order by n desc, name limit 10) l;
  elsif p_topic = 'campaign' then
    select jsonb_build_object('plan', b.plan, 'last', (
      select jsonb_build_object('name', c.name, 'day', to_char(c.sent_at at time zone 'Asia/Jakarta', 'DD-MM-YYYY'), 'sent', jsonb_array_length(c.recipients),
        'returned', (select count(*) from jsonb_array_elements(c.recipients) r where exists (
          select 1 from public.activities a where a.member_id = (r->>'id')::int and a.type = 'stamp' and a.created_at > c.sent_at)))
      from public.campaigns c where c.status = 'sent' order by c.sent_at desc limit 1)) into f from public.business b;
  elsif p_topic = 'paket' then
    select jsonb_build_object('plan', b.plan, 'members', (select count(*) from public.members), 'limit', b.member_limit, 'balance', b.balance,
      'renews', to_char(b.plan_renews at time zone 'Asia/Jakarta', 'DD-MM-YYYY'), 'ai', private.ai_credits()) into f from public.business b;
  else
    return null;
  end if;
  return f || jsonb_build_object('business', (select name from public.business));
end $$;

-- Takes one credit before the AI reads a typed question. Null when the chat is not connected.
create function public.telegram_ask(p_chat bigint) returns bigint language plpgsql security definer set search_path = '' as $$
declare b public.business; c jsonb;
begin
  if not private.telegram_enter(p_chat) then return null; end if;
  select * into b from public.business;
  if not b.ai_enabled then perform private.fail('Pertanyaan bebas memakai AI. Aktifkan izinnya di Stampin: Settings > Telegram & AI.'); end if;
  c := private.ai_credits();
  if b.plan = 'perkenalan' and (c->>'used')::int >= (c->>'quota')::int and (c->>'bought')::int <= 0 then
    perform private.fail('Kredit AI bulan ini habis. Jatah baru tersedia tanggal 1.'); end if;
  return private.ai_reserve('ask');
end $$;

revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.telegram_enter(bigint), private.telegram_count(timestamptz, timestamptz) to stampin_rules;
grant create on schema public to stampin_rules;
alter function public.telegram_answer(bigint, text) owner to stampin_rules;
alter function public.telegram_ask(bigint) owner to stampin_rules;
revoke create on schema public from stampin_rules;
revoke execute on function public.telegram_answer(bigint, text), public.telegram_ask(bigint) from public, anon, authenticated;
grant execute on function public.telegram_answer(bigint, text), public.telegram_ask(bigint) to service_role;

commit;
