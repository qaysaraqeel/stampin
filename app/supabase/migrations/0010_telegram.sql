-- Daily report on Telegram. One bot serves every business; an owner connects with a link that works once.

begin;

create table private.telegram (
  business_id int primary key references public.business on delete cascade,
  chat_id bigint,
  name text,
  code text,                -- sha256 of the link's code
  code_expires timestamptz,
  report boolean not null default true,
  hour int not null default 20 check (hour between 0 and 23), -- Jakarta time
  last_report date,
  claimed_at timestamptz
);
create unique index on private.telegram (code);
-- No policies on purpose: only functions that run as the table owner reach it.
alter table private.telegram enable row level security;

create function private.telegram_state() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce((select jsonb_build_object('connected', chat_id is not null, 'name', name, 'report', report, 'hour', hour)
    from private.telegram where business_id = private.current_business()), '{"connected": false, "name": null, "report": true, "hour": 20}')
$$;

create function private.telegram_new_code() returns text language plpgsql security definer set search_path = '' as $$
declare made text := replace(gen_random_uuid()::text, '-', '');
begin
  insert into private.telegram (business_id, code, code_expires)
  values (private.current_business(), encode(sha256(made::bytea), 'hex'), now() + interval '10 minutes')
  on conflict (business_id) do update set code = excluded.code, code_expires = excluded.code_expires;
  return made;
end $$;

create function private.telegram_set(p_report boolean, p_hour int) returns void language sql security definer set search_path = '' as $$
  insert into private.telegram (business_id, report, hour) values (private.current_business(), p_report, p_hour)
  on conflict (business_id) do update set report = excluded.report, hour = excluded.hour
$$;

create function private.telegram_drop() returns void language sql security definer set search_path = '' as $$
  update private.telegram set chat_id = null, name = null, code = null, code_expires = null where business_id = private.current_business()
$$;

-- Returns the business name, or null when the link was used before or is too old.
create function private.telegram_join(p_code text, p_chat bigint, p_name text) returns text language sql security definer set search_path = '' as $$
  with joined as (
    update private.telegram t set chat_id = p_chat, name = left(p_name, 64), code = null, code_expires = null, claimed_at = null
    from public.business b
    where t.code = encode(sha256(p_code::bytea), 'hex') and t.code_expires > now() and b.id = t.business_id and b.status = 'active'
    returning b.name)
  select name from joined
$$;

-- Whose report should go out now. After a failed attempt it is tried again, until three hours past the chosen hour.
create function private.telegram_ready() returns setof int language sql stable security definer set search_path = '' as $$
  select t.business_id from private.telegram t join public.business b on b.id = t.business_id
  cross join (select now() at time zone 'Asia/Jakarta' as t) as clock(t)
  where b.status = 'active' and t.chat_id is not null and t.report and t.last_report is distinct from clock.t::date
    and extract(hour from clock.t) between t.hour and t.hour + 2
    and (t.claimed_at is null or t.claimed_at < now() - interval '10 minutes')
$$;

-- Takes the waiting reports, so calling this twice never sends one twice.
-- shortcut: 10 reports per call, one call every 5 minutes. Raise it above about 300 connected businesses.
create function private.telegram_take() returns jsonb language plpgsql security definer set search_path = '' as $$
declare r record; f jsonb; made bigint; result jsonb := '[]'; day date; since timestamptz; until timestamptz;
begin
  perform 1 from private.platform_settings for update; -- the same lock as ai_reserve
  for r in select t.*, b.name as business, b.category, b.ai_enabled from private.telegram t join public.business b on b.id = t.business_id
           where t.business_id in (select private.telegram_ready()) order by t.claimed_at nulls first, t.business_id limit 10 loop
    update private.telegram set claimed_at = now() where business_id = r.business_id;
    -- A report in the morning is about the day before.
    day := (now() at time zone 'Asia/Jakarta')::date - case when r.hour < 12 then 1 else 0 end;
    since := day::timestamp at time zone 'Asia/Jakarta';
    until := since + interval '1 day';
    select jsonb_build_object('stamps', coalesce(sum(a.after - a.before) filter (where a.type = 'stamp'), 0),
      'joined', count(*) filter (where a.type = 'new'), 'rewards', count(*) filter (where a.type = 'reward')) into f
    from public.activities a where a.business_id = r.business_id and a.created_at >= since and a.created_at < until;
    made := null;
    if r.ai_enabled and (select count(*) from private.ai_usage where created_at > now() - interval '1 day') < (select ai_daily_limit from private.platform_settings) then
      insert into private.ai_usage (business_id, kind, bought) values (r.business_id, 'report', false) returning id into made;
    end if;
    result := result || jsonb_build_array(f || jsonb_build_object('id', r.business_id, 'chat', r.chat_id, 'business', r.business, 'category', r.category,
      'day', case when r.hour < 12 then 'kemarin' else 'hari ini' end, 'usage', made,
      'almost', (select count(*) from public.cards c where c.business_id = r.business_id and c.completed_at is null and c.earned > 0 and c.goal - c.earned between 1 and 2)));
  end loop;
  return result;
end $$;

-- 'gone' means the owner blocked the bot.
create function private.telegram_mark(p_business int, p_chat bigint, p_result text) returns void language sql security definer set search_path = '' as $$
  update private.telegram set
    last_report = case when p_result = 'sent' then (now() at time zone 'Asia/Jakarta')::date else last_report end,
    name = case when p_result = 'gone' then null else name end,
    chat_id = case when p_result = 'gone' then null else chat_id end
  where business_id = p_business and chat_id = p_chat
$$;

-- For the owner.
create function public.telegram_link(p_operator int) returns text language plpgsql security definer set search_path = '' as $$
begin
  perform private.staff_name(p_operator, true);
  return private.telegram_new_code();
end $$;
create function public.telegram_save(p_operator int, p_report boolean, p_hour int) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.staff_name(p_operator, true);
  if p_report is null or (p_hour between 0 and 23) is not true then perform private.fail('Pilih jam laporan.'); end if;
  perform private.telegram_set(p_report, p_hour);
end $$;
create function public.telegram_unlink(p_operator int) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.staff_name(p_operator, true);
  perform private.telegram_drop();
end $$;

-- For the server function only.
create function public.telegram_connect(p_code text, p_chat bigint, p_name text) returns text language sql security definer set search_path = '' as $$
  select private.telegram_join(p_code, p_chat, p_name)
$$;
create function public.telegram_due() returns jsonb language sql security definer set search_path = '' as $$ select private.telegram_take() $$;
create function public.telegram_done(p_business int, p_chat bigint, p_result text) returns void language sql security definer set search_path = '' as $$
  select private.telegram_mark(p_business, p_chat, p_result)
$$;

-- Reports are free: they count for the daily limit of all Stampin, not for a business's credits.
create or replace function private.ai_credits() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('quota', private.ai_quota(b.plan), 'used', u.used, 'bought', b.ai_bought - u.bought)
  from public.business b cross join lateral (
    select count(*) filter (where not x.bought and x.created_at >= date_trunc('month', now() at time zone 'Asia/Jakarta') at time zone 'Asia/Jakarta') as used,
           count(*) filter (where x.bought) as bought
    from private.ai_usage x
    where x.business_id = b.id and x.kind <> 'report' and (x.status = 'done' or (x.status = 'pending' and x.created_at > now() - interval '5 minutes'))) u
  where b.id = private.current_business()
$$;
create or replace function private.ai_reserve(p_kind text) returns bigint language plpgsql security definer set search_path = '' as $$
declare shop int := private.current_business(); c jsonb; made bigint;
begin
  -- One at a time, so two clicks cannot spend the same credit and the daily limit holds.
  perform 1 from private.platform_settings for update;
  c := private.ai_credits();
  if c is null then perform private.fail('Bisnis tidak ditemukan.'); end if;
  if (c->>'used')::int >= (c->>'quota')::int and (c->>'bought')::int <= 0 then perform private.fail('Kredit AI habis. Tambah kredit di Settings, bagian Telegram & AI.'); end if;
  if (select count(*) from private.ai_usage where business_id = shop and kind <> 'report' and created_at > now() - interval '1 day') >= 20 then
    perform private.fail('Batas AI hari ini sudah tercapai. Coba lagi besok.'); end if;
  if (select count(*) from private.ai_usage where created_at > now() - interval '1 day') >= (select ai_daily_limit from private.platform_settings) then
    perform private.fail('AI sedang penuh hari ini. Coba lagi besok.'); end if;
  insert into private.ai_usage (business_id, kind, bought) values (shop, p_kind, (c->>'used')::int >= (c->>'quota')::int) returning id into made;
  return made;
end $$;

create or replace function public.load_dashboard() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'business', (select to_jsonb(b) from public.business b),
    'ai', private.ai_credits(),
    'telegram', private.telegram_state(),
    'program', (select to_jsonb(p) from public.program p),
    'levels', (select jsonb_agg(to_jsonb(l) order by l.no) from private.levels() l),
    'staff', (select coalesce(jsonb_agg((to_jsonb(s) - 'business_id') order by s.id), '[]') from public.staff s),
    'members', (select coalesce(jsonb_agg((to_jsonb(m) - 'business_id') order by m.created_at desc, m.id), '[]') from public.members m),
    'cards', (select coalesce(jsonb_agg((to_jsonb(c) - 'business_id') order by c.member_id, c.cycle desc), '[]') from public.cards c),
    'activities', (select coalesce(jsonb_agg(jsonb_strip_nulls((to_jsonb(a) - 'business_id')) order by a.created_at desc, a.id desc), '[]') from public.activities a),
    'campaigns', (select coalesce(jsonb_agg((to_jsonb(c) - 'business_id') order by c.updated_at desc, c.id desc), '[]') from public.campaigns c),
    'messages', (select coalesce(jsonb_agg((to_jsonb(x) - 'business_id') order by x.id desc), '[]') from public.messages x))
$$;

revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.telegram_state(), private.telegram_new_code(), private.telegram_set(boolean, int), private.telegram_drop(),
  private.telegram_join(text, bigint, text), private.telegram_take(), private.telegram_mark(int, bigint, text) to stampin_rules;
grant create on schema public to stampin_rules;
alter function public.telegram_link(int) owner to stampin_rules;
alter function public.telegram_save(int, boolean, int) owner to stampin_rules;
alter function public.telegram_unlink(int) owner to stampin_rules;
alter function public.telegram_connect(text, bigint, text) owner to stampin_rules;
alter function public.telegram_due() owner to stampin_rules;
alter function public.telegram_done(int, bigint, text) owner to stampin_rules;
revoke create on schema public from stampin_rules;
revoke execute on function public.telegram_link(int), public.telegram_save(int, boolean, int), public.telegram_unlink(int),
  public.telegram_connect(text, bigint, text), public.telegram_due(), public.telegram_done(int, bigint, text) from public, anon, authenticated;
grant execute on function public.telegram_link(int), public.telegram_save(int, boolean, int), public.telegram_unlink(int) to authenticated;
grant execute on function public.telegram_connect(text, bigint, text), public.telegram_due(), public.telegram_done(int, bigint, text) to service_role;

commit;
