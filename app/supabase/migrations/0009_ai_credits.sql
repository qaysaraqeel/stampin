-- AI credits: a monthly allowance per plan, plus credits bought from the campaign balance. One draft costs one credit.

begin;

alter table public.business
  add column ai_enabled boolean not null default false,
  add column ai_bought int not null default 0 check (ai_bought >= 0); -- everything ever bought; what is left follows from ai_usage

-- Groq's limit is for all of Stampin together. Raise this after moving to a paid Groq plan.
alter table private.platform_settings add column ai_daily_limit int not null default 90;

create table private.ai_usage (
  id bigint generated always as identity primary key,
  business_id int references public.business on delete set null, -- kept without its business: it still counts for the daily limit
  kind text not null,
  bought boolean not null,
  status text not null default 'pending' check (status in ('pending', 'done', 'failed')),
  tokens int not null default 0,
  created_at timestamptz not null default now()
);
create index on private.ai_usage (business_id, created_at);
create index on private.ai_usage (created_at);
-- No policies on purpose: only functions that run as the table owner reach it.
alter table private.ai_usage enable row level security;

create function private.ai_quota(p_plan text) returns int language sql immutable set search_path = '' as $$
  select case p_plan when 'tumbuh' then 100 else 15 end
$$;

-- The allowance starts again on the first of the month, Jakarta time. Failed or abandoned requests cost nothing.
create function private.ai_credits() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('quota', private.ai_quota(b.plan), 'used', u.used, 'bought', b.ai_bought - u.bought)
  from public.business b cross join lateral (
    select count(*) filter (where not x.bought and x.created_at >= date_trunc('month', now() at time zone 'Asia/Jakarta') at time zone 'Asia/Jakarta') as used,
           count(*) filter (where x.bought) as bought
    from private.ai_usage x
    where x.business_id = b.id and (x.status = 'done' or (x.status = 'pending' and x.created_at > now() - interval '5 minutes'))) u
  where b.id = private.current_business()
$$;

-- Takes one credit before the AI is called.
create function private.ai_reserve(p_kind text) returns bigint language plpgsql security definer set search_path = '' as $$
declare shop int := private.current_business(); c jsonb; made bigint;
begin
  -- One at a time, so two clicks cannot spend the same credit and the daily limit holds.
  perform 1 from private.platform_settings for update;
  c := private.ai_credits();
  if c is null then perform private.fail('Bisnis tidak ditemukan.'); end if;
  if (c->>'used')::int >= (c->>'quota')::int and (c->>'bought')::int <= 0 then perform private.fail('Kredit AI habis. Tambah kredit di Settings, bagian Fitur AI.'); end if;
  if (select count(*) from private.ai_usage where business_id = shop and created_at > now() - interval '1 day') >= 20 then
    perform private.fail('Batas AI hari ini sudah tercapai. Coba lagi besok.'); end if;
  if (select count(*) from private.ai_usage where created_at > now() - interval '1 day') >= (select ai_daily_limit from private.platform_settings) then
    perform private.fail('AI sedang penuh hari ini. Coba lagi besok.'); end if;
  insert into private.ai_usage (business_id, kind, bought) values (shop, p_kind, (c->>'used')::int >= (c->>'quota')::int) returning id into made;
  return made;
end $$;

-- Everything the AI gets to know. No member names, numbers or counts.
create function public.ai_draft_start(p_operator int, p_segment text, p_level int default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare b public.business; lv record;
begin
  perform private.staff_name(p_operator, true);
  select * into b from public.business;
  if b.plan = 'perkenalan' then perform private.fail('Campaign tersedia di paket Tumbuh.'); end if;
  if not b.ai_enabled then perform private.fail('Aktifkan dulu fitur AI di Settings.'); end if;
  if coalesce(p_segment, '') not in ('new', 'loyal', 'almost', 'atRisk', 'inactive', 'all') then perform private.fail('Pilih target penerima.'); end if;
  -- Rewards can differ per level, so one is only named when every recipient has the same.
  select l.name, l.goal, l.reward into lv from private.levels() l
  where case when p_level is null then l.no = 1 and not (select custom_levels from public.program) else l.id = p_level end;
  if p_level is not null and not found then perform private.fail('Level ini sudah tidak ada. Pilih level lagi.'); end if;
  return jsonb_build_object('id', private.ai_reserve('draft'), 'business', b.name, 'category', b.category, 'goal', lv.goal, 'reward', lv.reward);
end $$;

-- For the server function only: a browser that could report "failed" would write for free.
create function private.ai_close(p_id bigint, p_ok boolean, p_tokens int) returns void language sql security definer set search_path = '' as $$
  update private.ai_usage set status = case when p_ok then 'done' else 'failed' end, tokens = coalesce(p_tokens, 0) where id = p_id and status = 'pending'
$$;
create function public.ai_finish(p_id bigint, p_ok boolean, p_tokens int) returns void language sql security definer set search_path = '' as $$
  select private.ai_close(p_id, p_ok, p_tokens)
$$;

create function public.ai_permission(p_operator int, p_enabled boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.staff_name(p_operator, true);
  update public.business set ai_enabled = coalesce(p_enabled, false) where true;
end $$;

create function public.buy_ai_credits(p_operator int) returns void language plpgsql security definer set search_path = '' as $$
declare b public.business;
begin
  perform private.staff_name(p_operator, true);
  select * into b from public.business for update;
  if b.plan = 'perkenalan' then perform private.fail('Tambah kredit tersedia di paket Tumbuh.'); end if;
  if b.balance < 10000 then perform private.fail('Saldo tidak cukup. Isi saldo di bagian Paket & Penggunaan.'); end if;
  update public.business set balance = balance - 10000, ai_bought = ai_bought + 50 where true;
end $$;

create or replace function public.load_dashboard() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'business', (select to_jsonb(b) from public.business b),
    'ai', private.ai_credits(),
    'program', (select to_jsonb(p) from public.program p),
    'levels', (select jsonb_agg(to_jsonb(l) order by l.no) from private.levels() l),
    'staff', (select coalesce(jsonb_agg((to_jsonb(s) - 'business_id') order by s.id), '[]') from public.staff s),
    'members', (select coalesce(jsonb_agg((to_jsonb(m) - 'business_id') order by m.created_at desc, m.id), '[]') from public.members m),
    'cards', (select coalesce(jsonb_agg((to_jsonb(c) - 'business_id') order by c.member_id, c.cycle desc), '[]') from public.cards c),
    'activities', (select coalesce(jsonb_agg(jsonb_strip_nulls((to_jsonb(a) - 'business_id')) order by a.created_at desc, a.id desc), '[]') from public.activities a),
    'campaigns', (select coalesce(jsonb_agg((to_jsonb(c) - 'business_id') order by c.updated_at desc, c.id desc), '[]') from public.campaigns c),
    'messages', (select coalesce(jsonb_agg((to_jsonb(x) - 'business_id') order by x.id desc), '[]') from public.messages x))
$$;

revoke execute on function private.ai_quota(text), private.ai_credits(), private.ai_reserve(text), private.ai_close(bigint, boolean, int) from public, anon, authenticated;
grant execute on function private.ai_quota(text), private.ai_credits(), private.ai_reserve(text), private.ai_close(bigint, boolean, int) to stampin_rules;
grant create on schema public to stampin_rules;
alter function public.ai_draft_start(int, text, int) owner to stampin_rules;
alter function public.ai_finish(bigint, boolean, int) owner to stampin_rules;
alter function public.ai_permission(int, boolean) owner to stampin_rules;
alter function public.buy_ai_credits(int) owner to stampin_rules;
revoke create on schema public from stampin_rules;
revoke execute on function public.ai_draft_start(int, text, int), public.ai_permission(int, boolean), public.buy_ai_credits(int), public.ai_finish(bigint, boolean, int) from public, anon, authenticated;
grant execute on function public.ai_draft_start(int, text, int), public.ai_permission(int, boolean), public.buy_ai_credits(int) to authenticated;
grant execute on function public.ai_finish(bigint, boolean, int) to service_role;

commit;
