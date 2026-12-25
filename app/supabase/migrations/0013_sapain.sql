-- Sapain, the AI agent that helps customers come back. It reads counts and writes one proposal; only the owner can show it to customers.
-- Also: the bell on the customer's card page. Campaigns, Sapain and routine notices all go there, for free. WhatsApp is only for OTP codes,
-- so the campaign balance is gone too. Old WhatsApp campaigns stay in the history.

begin;

alter table public.business add column sapain_enabled boolean not null default true;
alter table public.campaigns add column channel text not null default 'whatsapp' check (channel in ('whatsapp', 'card')), add column withdrawn_at timestamptz;
alter table public.campaigns alter column channel set default 'card'; -- the rows that exist already keep 'whatsapp'
update public.campaigns set channel = 'card', message = replace(message, E'\n\nJika tidak ingin menerima promo lagi, sampaikan kepada staf kami.', '') where status = 'draft';

create table public.proposals (
  id bigint generated always as identity primary key,
  business_id int not null default private.current_business() references public.business on delete cascade,
  usage bigint not null,                  -- the credit in private.ai_usage
  request text not null,
  status text not null default 'working' check (status in ('working', 'waiting', 'approved', 'rejected', 'withdrawn', 'stopped')),
  segment text,
  message text,
  reason text,
  note text,                              -- why it stopped without a proposal
  steps jsonb not null default '[]',
  recipients jsonb not null default '[]', -- [{id, closed}]
  decided_by text,
  decided_via text,
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.proposals (business_id, created_at);
alter table public.proposals enable row level security;
revoke all on public.proposals from anon, authenticated;
grant select, insert, update, delete on public.proposals to stampin_rules;
create policy own_business on public.proposals to stampin_rules
  using (business_id = (select private.current_business())) with check (business_id = (select private.current_business()));

------------------------------------------------------------------ rules shared below

-- What is wrong with a message, or null. The placeholders are the ones portal_open fills in.
create function private.sapain_wrong(p_message text) returns text language sql immutable set search_path = '' as $$
  select case
    when length(btrim(coalesce(p_message, ''))) not between 1 and 600 then 'Pesan harus berisi 1 sampai 600 huruf.'
    when position('{nama}' in p_message) = 0 then 'Pesan harus menyapa dengan {nama}.'
    when replace(replace(p_message, '{nama}', ''), '{level}', '') ~ '[{}<>]' then 'Pesan hanya boleh memakai {nama} dan {level}.'
    when p_message ~* '(https?:|www\.|wa\.me)' then 'Pesan tidak boleh memuat tautan.' end
$$;

-- The segment without anyone who got a message in the last 14 days.
create function private.sapain_audience(p_segment text) returns setof int language sql stable set search_path = '' as $$
  select m.id from private.audience(p_segment, null) m where not exists (
    select 1 from public.proposals p cross join jsonb_array_elements(p.recipients) r
    where p.status in ('approved', 'withdrawn') and p.decided_at > now() - interval '14 days' and (r->>'id')::int = m.id)
$$;

-- Recipients who visited after the message was shown. Not proof that the message brought them back.
create function private.sapain_returned(p public.proposals) returns int language sql stable set search_path = '' as $$
  select count(*)::int from jsonb_array_elements(p.recipients) r where p.decided_at is not null and exists (
    select 1 from public.activities a where a.member_id = (r->>'id')::int and a.type = 'stamp' and a.created_at > p.decided_at)
$$;

create function private.sapain_status(p public.proposals) returns text language sql stable set search_path = '' as $$
  select case when p.status = 'waiting' and p.created_at < now() - interval '3 days' then 'expired'
    when p.status = 'working' and p.created_at < now() - interval '5 minutes' then 'stopped' else p.status end
$$;

create function private.sapain_ready() returns void language plpgsql set search_path = '' as $$
declare b public.business;
begin
  select * into b from public.business;
  if not b.sapain_enabled then perform private.fail('Aktifkan dulu Sapain di Settings.'); end if;
  if not b.ai_enabled then perform private.fail('Aktifkan dulu izin AI di Settings, bagian Telegram & AI.'); end if;
end $$;

------------------------------------------------------------------ the owner

create function public.sapain_switch(p_operator int, p_enabled boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.staff_name(p_operator, true);
  update public.business set sapain_enabled = coalesce(p_enabled, false) where true;
  if p_enabled then perform private.sapain_ready(); end if;
end $$;

-- Takes one credit and returns everything the agent knows before it uses its tools.
create function public.sapain_start(p_operator int, p_request text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare credit bigint; made bigint; asked text := btrim(coalesce(p_request, ''));
begin
  perform private.staff_name(p_operator, true);
  perform private.sapain_ready();
  if length(asked) not between 1 and 300 then perform private.fail('Tulis permintaan, maksimal 300 huruf.'); end if;
  credit := private.ai_reserve('agent'); -- also makes two starts wait for each other
  if exists (select 1 from public.proposals p where private.sapain_status(p) in ('working', 'waiting')) then
    perform private.fail('Usulan sebelumnya masih menunggu keputusanmu.'); end if;
  insert into public.proposals (usage, request) values (credit, asked) returning id into made;
  return (select jsonb_build_object('id', made, 'business', b.name, 'category', b.category, 'goal', pr.goal, 'reward', pr.reward)
    from public.business b, public.program pr);
end $$;

create function public.sapain_edit(p_operator int, p_id bigint, p_message text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.staff_name(p_operator, true);
  if private.sapain_wrong(p_message) is not null then perform private.fail(private.sapain_wrong(p_message)); end if;
  update public.proposals p set message = btrim(p_message) where p.id = p_id and private.sapain_status(p) = 'waiting';
  if not found then perform private.fail('Usulan ini tidak menunggu keputusan lagi.'); end if;
end $$;

-- p_message is the text the owner had on screen, so nobody approves something they have not read. Returns how many customers see it.
create function public.sapain_decide(p_operator int, p_id bigint, p_approve boolean, p_message text) returns int language plpgsql security definer set search_path = '' as $$
declare op text := private.staff_name(p_operator, true); d public.proposals; people jsonb := '[]';
begin
  if p_approve is null then perform private.fail('Pilih setujui atau tolak.'); end if;
  select * into d from public.proposals p where p.id = p_id and private.sapain_status(p) = 'waiting' for update;
  if not found then perform private.fail('Usulan ini tidak menunggu keputusan lagi.'); end if;
  if p_approve then
    perform private.sapain_ready();
    if p_message is distinct from d.message then perform private.fail('Isi pesan sudah berubah. Baca lagi sebelum menyetujui.'); end if;
    -- Only people who were in the proposal and still fit: consent may be gone, or they may have visited since.
    select coalesce(jsonb_agg(r), '[]') into people from jsonb_array_elements(d.recipients) r
    where (r->>'id')::int in (select private.sapain_audience(d.segment));
    if people = '[]' then perform private.fail('Tidak ada lagi pelanggan yang cocok dengan usulan ini.'); end if;
  end if;
  update public.proposals set status = case when p_approve then 'approved' else 'rejected' end, recipients = case when p_approve then people else recipients end,
    decided_by = op, decided_via = 'dashboard', decided_at = now() where id = d.id;
  return jsonb_array_length(people);
end $$;

-- The tools used by the run of this moment, so the dashboard can follow it without loading everything again.
create function public.sapain_progress() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(s->>'tool'), '[]') from public.proposals p cross join jsonb_array_elements(p.steps) s where private.sapain_status(p) = 'working'
$$;

create function public.sapain_withdraw(p_operator int, p_id bigint) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.staff_name(p_operator, true);
  update public.proposals set status = 'withdrawn' where id = p_id and status = 'approved';
  if not found then perform private.fail('Pesan ini tidak sedang tampil.'); end if;
end $$;

------------------------------------------------------------------ the agent, for the server function only

-- Continues this request as the owner of the proposal's business, so row level security shows that business only.
create function private.sapain_enter(p_id bigint) returns boolean language plpgsql security definer set search_path = '' as $$
declare u uuid;
begin
  select a.user_id into u from public.proposals p join public.business b on b.id = p.business_id join private.accounts a on a.business_id = p.business_id
  where p.id = p_id and b.status = 'active';
  if u is null then return false; end if;
  perform set_config('request.jwt.claim.sub', u::text, true), set_config('request.jwt.claims', jsonb_build_object('sub', u, 'role', 'authenticated')::text, true);
  return true;
end $$;

-- Every tool the agent has. Mistakes come back as text, so the agent can correct itself. No names or numbers of customers.
create function public.sapain_tool(p_id bigint, p_tool text, p_args jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare d public.proposals; v jsonb; seg text := p_args->>'segment'; msg text := btrim(p_args->>'message'); people jsonb;
        kinds constant text[] := array['new', 'loyal', 'almost', 'atRisk', 'inactive', 'all'];
begin
  if private.sapain_enter(p_id) then select * into d from public.proposals where id = p_id for update; end if;
  if d.id is null or private.sapain_status(d) <> 'working' then return '{"error": "Kerja ini sudah selesai."}'; end if;
  perform private.sapain_ready(); -- switched off while working
  if jsonb_array_length(d.steps) >= 8 then return '{"error": "Batas langkah tercapai."}'; end if;

  if p_tool = 'baca_ringkasan' then
    select jsonb_build_object('members', (select count(*) from public.members),
      'active_30_days', count(distinct member_id) filter (where type = 'stamp'), 'visits_30_days', count(*) filter (where type = 'stamp'),
      'rewards_waiting', (select count(*) from public.cards where completed_at is not null and not redeemed and (expires_at is null or expires_at > now()))) into v
    from public.activities where created_at >= now() - interval '30 days';
  elsif p_tool = 'hitung_segmen' then
    select jsonb_object_agg(k, (select count(*) from private.sapain_audience(k))) into v from unnest(kinds) k;
  elsif p_tool = 'baca_hari_ramai' then
    select jsonb_object_agg(name, (select count(*) from public.activities where type = 'stamp' and created_at >= now() - interval '30 days'
      and extract(isodow from created_at at time zone 'Asia/Jakarta') = n)) into v
    from unnest(array['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu']) with ordinality days(name, n);
  elsif p_tool = 'baca_hasil_lalu' then
    select coalesce(jsonb_agg(jsonb_build_object('segment', p.segment, 'status', p.status, 'customers', jsonb_array_length(p.recipients), 'returned', private.sapain_returned(p)) order by p.id desc), '[]') into v
    from (select * from public.proposals where decided_at is not null order by id desc limit 3) p;
  elsif p_tool = 'simpan_usulan' then
    if (seg = any(kinds)) is not true then v := '{"error": "Segmen tidak dikenal."}';
    elsif private.sapain_wrong(msg) is not null then v := jsonb_build_object('error', private.sapain_wrong(msg));
    else
      select coalesce(jsonb_agg(jsonb_build_object('id', a)), '[]') into people from private.sapain_audience(seg) a;
      if people = '[]' then v := '{"error": "Segmen ini tidak punya pelanggan yang bisa disapa."}';
      else
        update public.proposals set status = 'waiting', segment = seg, message = msg, reason = left(btrim(coalesce(p_args->>'reason', '')), 300), recipients = people where id = d.id;
        v := jsonb_build_object('saved', true, 'customers', jsonb_array_length(people));
      end if;
    end if;
  else
    v := '{"error": "Alat ini tidak ada."}';
  end if;
  update public.proposals set steps = steps || jsonb_build_array(jsonb_build_object('tool', left(p_tool, 40), 'result', v, 'at', now())) where id = d.id;
  return v;
end $$;

-- p_note says why there is no proposal. After the first call nothing changes any more.
create function public.sapain_finish(p_id bigint, p_ok boolean, p_tokens int, p_note text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.sapain_enter(p_id) then return; end if;
  perform private.ai_close((select usage from public.proposals where id = p_id), p_ok, p_tokens);
  update public.proposals set status = 'stopped', note = left(p_note, 400) where id = p_id and status = 'working';
end $$;

------------------------------------------------------------------ the customer's card page

create function private.closed_by(p_recipients jsonb, p_member int) returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_agg(case when (r->>'id')::int = p_member then r || '{"closed": true}' else r end) from jsonb_array_elements(p_recipients) r
$$;

-- What the bell shows, newest first. Messages from the business need promo consent, and an invitation to come back is gone after a visit;
-- news to all or loyal members stays. Routine notices come straight from the member's own activity, so a cancelled stamp disappears here too.
create function private.card_notes(m public.members) returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'text', n.text, 'at', n.at, 'kind', n.kind) order by n.at desc, n.pos desc), '[]') from (
    select x.id, btrim(replace(replace(replace(replace(x.message, ' {naik_level}', l.up), '{naik_level}', l.up), '{level}', l.name), '{nama}', m.name)) as text, x.shown as at, 'promo' as kind, 0 as pos
    from (
      select 'p' || p.id as id, p.message, p.recipients, p.decided_at as shown, true as invites from public.proposals p where p.status = 'approved'
      union all
      select 'c' || c.id, c.message, c.recipients, c.sent_at, c.segment not in ('all', 'loyal') from public.campaigns c where c.status = 'sent' and c.channel = 'card' and c.withdrawn_at is null) x
    cross join jsonb_array_elements(x.recipients) r
    cross join (select l.name, coalesce((select ' Begitu kartu penuh, kamu naik ke level ' || n.name || '.' from private.levels() n where n.no = l.no + 1), '') as up
      from private.levels() l where l.id = m.level) l
    where m.marketing_consent and x.shown > now() - interval '14 days' and (r->>'id')::int = m.id and not coalesce((r->>'closed')::boolean, false)
      and not (x.invites and exists (select 1 from public.activities a where a.member_id = m.id and a.type = 'stamp' and a.created_at > x.shown))
    union all
    select 'a' || a.id, coalesce(case a.type
      when 'new' then 'Kartu stamp kamu sudah aktif. Selamat datang!'
      when 'stamp' then '+' || (a.after - a.before) || ' stamp, sekarang ' || a.after || ' dari ' || a.goal || '.'
      when 'unlock' then 'Kartu penuh. Reward kamu: ' || a.reward || '.'
      when 'level' then 'Kamu naik ke level ' || split_part(a.level, ', ', 2) || '.'
      else 'Reward ditukar: ' || a.reward || '.' end, a.detail), a.created_at, a.type, a.id
    from public.activities a
    where a.member_id = m.id and a.type in ('new', 'stamp', 'unlock', 'level', 'reward') and a.created_at > now() - interval '30 days'
      and not (a.type = 'stamp' and a.after = a.goal) -- the full card has its own notice
    order by at desc, pos desc limit 20) n
$$;

create or replace function public.portal_open(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v jsonb;
begin
  perform set_config('stampin.token', coalesce(p_token, ''), true);
  select jsonb_build_object('business', b.name, 'verified', m.verified, 'phone_hint', '•••• ' || right(m.phone, 4)) ||
    case when not m.verified then '{}'::jsonb else jsonb_build_object(
      'name', m.name, 'phone', m.phone, 'face', m.face, 'seen_level', m.seen_level,
      'levels', (select jsonb_agg(l.name order by l.no) from private.levels() l),
      'notes', private.card_notes(m),
      'cards', (select jsonb_agg(jsonb_build_object('id', c.id, 'cycle', c.cycle, 'earned', c.earned, 'goal', c.goal, 'reward', c.reward,
         'business', c.business, 'bio', c.bio, 'theme', c.theme, 'finish', c.finish, 'icon', c.icon, 'level', c.level, 'level_no', c.level_no,
         'completed_at', c.completed_at, 'redeemed', c.redeemed, 'expired', not c.redeemed and coalesce(c.expires_at <= now(), false)) order by c.cycle desc)
        from public.cards c where c.member_id = m.id)) end
  into v from public.members m, public.business b where m.portal_token = p_token;
  perform set_config('stampin.token', '', true);
  return v;
end $$;

create function public.portal_close_message(p_token text, p_id text) returns void language plpgsql security definer set search_path = '' as $$
declare who int;
begin
  perform set_config('stampin.token', coalesce(p_token, ''), true);
  select id into who from public.members where portal_token = p_token and verified;
  update public.proposals p set recipients = private.closed_by(p.recipients, who) where 'p' || p.id = p_id and p.status = 'approved' and who is not null;
  update public.campaigns c set recipients = private.closed_by(c.recipients, who) where 'c' || c.id = p_id and c.status = 'sent' and who is not null;
  perform set_config('stampin.token', '', true);
end $$;

------------------------------------------------------------------ campaigns: always on the card page, always free

create or replace function public.save_campaign(p_operator int, p jsonb) returns int
language plpgsql security definer set search_path = '' as $$
declare op text := private.staff_name(p_operator, true); saved int; lvl int := (p->>'level')::int; lvl_name text;
begin
  if length(btrim(coalesce(p->>'name', ''))) not between 1 and 80 or length(btrim(coalesce(p->>'message', ''))) not between 1 and 1000
     or (p->>'segment' in ('new','loyal','almost','atRisk','inactive','all')) is not true then
    perform private.fail('Isi nama, target penerima, dan pesan campaign.'); end if;
  if lvl is not null then
    select name into lvl_name from private.levels() where id = lvl;
    if not found then perform private.fail('Level untuk draft ini sudah tidak ada. Pilih level lagi.'); end if;
  end if;
  if p ? 'id' then
    update public.campaigns set name = btrim(p->>'name'), segment = p->>'segment', level = lvl, level_missing = false, level_name = lvl_name,
      message = btrim(p->>'message'), updated_at = now() where id = (p->>'id')::int and status = 'draft' returning id into saved;
    if saved is null then perform private.fail('Campaign ini sudah terkirim atau tidak ditemukan.'); end if;
  else
    insert into public.campaigns (name, segment, level, level_name, message)
    values (btrim(p->>'name'), p->>'segment', lvl, lvl_name, btrim(p->>'message')) returning id into saved;
  end if;
  return saved;
end $$;

create or replace function public.send_campaign(p_operator int, p_campaign int) returns int
language plpgsql security definer set search_path = '' as $$
declare op text := private.staff_name(p_operator, true); d public.campaigns; people jsonb; n int;
begin
  select * into d from public.campaigns where id = p_campaign and status = 'draft' for update;
  if not found then perform private.fail('Campaign ini sudah terkirim atau tidak ditemukan.'); end if;
  if d.level_missing then perform private.fail('Level untuk draft ini sudah tidak ada. Pilih level lagi.'); end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name)), '[]'), count(*) into people, n from private.audience(d.segment, d.level);
  if n = 0 then perform private.fail('Belum ada penerima yang cocok.'); end if;
  update public.campaigns set status = 'sent', cost = 0, recipients = people, sent_at = now(), updated_at = now() where id = d.id;
  return n;
end $$;

create function public.withdraw_campaign(p_operator int, p_campaign int) returns void language plpgsql security definer set search_path = '' as $$
declare op text := private.staff_name(p_operator, true);
begin
  update public.campaigns set withdrawn_at = now() where id = p_campaign and status = 'sent' and channel = 'card' and withdrawn_at is null;
  if not found then perform private.fail('Pesan ini tidak sedang tampil di kartu pelanggan.'); end if;
end $$;

------------------------------------------------------------------ no more WhatsApp notices, no more balance

-- Writes one activity. The bell reads it from there.
create or replace function private.log(p public.activities) returns void language plpgsql as $$
declare c public.cards;
begin
  select * into c from public.cards where id = p.card_id;
  insert into public.activities (type, member_id, name, card_id, operator, detail, goal, before, after, amount,
                                 reward, reason, level, level_up, next_card_id, expires_at)
  values (p.type, p.member_id, p.name, p.card_id, p.operator, coalesce(p.detail, ''), p.goal, p.before, p.after, p.amount,
          p.reward, p.reason, 'Level ' || c.level_no || ', ' || c.level, p.level_up, p.next_card_id, p.expires_at);
end $$;

drop function public.top_up_demo(int, int);
create or replace function public.buy_ai_credits(p_operator int) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.staff_name(p_operator, true);
  if (select plan from public.business) = 'perkenalan' then perform private.fail('Tambah kredit tersedia di paket Tumbuh.'); end if;
  update public.business set ai_bought = ai_bought + 50 where true; -- the payment is simulated
end $$;

------------------------------------------------------------------ dashboard and reset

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
    'proposals', (select coalesce(jsonb_agg((to_jsonb(p) - array['business_id', 'usage']) || jsonb_build_object('status', private.sapain_status(p),
      'customers', jsonb_array_length(p.recipients), 'returned', private.sapain_returned(p)) order by p.id desc), '[]') from public.proposals p))
$$;

create or replace function public.reset_demo(p_operator int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.staff_name(p_operator, true);
  if private.current_business() is distinct from 1 then perform private.fail('Reset hanya untuk akun demo.'); end if;
  perform private.reset_demo();
  perform private.sample_sapain(1);
end $$;

------------------------------------------------------------------ sample history

-- Earlier messages for the two demo businesses. Recipients follow from the business's own visits: who fitted the segment on that day.
-- Business 1 has nobody who came back after a long absence, so two in five of those recipients get one sample visit. Run it once per fresh set of data.
create function private.sample_sapain(p_shop int) returns void language plpgsql set search_path = '' as $$
declare owner text; cashier text; h record; r record; shown timestamptz; people jsonb; c public.cards;
begin
  select min(name) filter (where role = 'owner'), min(name) filter (where role = 'cashier') into owner, cashier from public.staff where business_id = p_shop and status = 'active';
  if owner is null then return; end if;
  update public.business set ai_enabled = true, sapain_enabled = true where id = p_shop and sample;
  delete from public.proposals where business_id = p_shop;
  for h in select v.* from (values
    (false, 48, 'inactive', 'Halo {nama}, sudah lama tidak mampir ke Kedai Bumi. Stamp kamu masih tersimpan, yuk lanjutkan sambil ngopi.'),
    (false, 34, 'atRisk', 'Halo {nama}, apa kabar? Kursi favoritmu masih ada. Mampir lagi ya, stamp kamu tinggal dilanjutkan.'),
    (false, 20, 'inactive', 'Halo {nama}, kami kangen obrolan hangatnya. Kartu stamp kamu masih aktif dan siap diisi lagi.'),
    (false, 6, 'atRisk', 'Halo {nama}, sudah dua minggu lebih kita tidak ketemu. Yuk mampir lagi dan lanjutkan stamp kamu.'),
    (true, 30, 'atRisk', 'Halo {nama}, sudah dua minggu lebih kita tidak ketemu. Mampir lagi yuk, stamp kamu tinggal dilanjutkan.'),
    (true, 16, 'inactive', 'Halo {nama}, sudah lama kita tidak ketemu. Stamp kamu masih tersimpan, kami tunggu kunjungan berikutnya.'),
    (true, 5, 'atRisk', 'Halo {nama}, apa kabar? Kami kangen kamu. Yuk mampir lagi dan lanjutkan stamp kamu.')
  ) v(main, days, segment, message) where v.main = (p_shop = 1) loop
    shown := (date_trunc('day', now() at time zone 'Asia/Jakarta') - make_interval(days => h.days) + interval '10 hours') at time zone 'Asia/Jakarta';
    select coalesce(jsonb_agg(jsonb_build_object('id', m.id) order by m.id), '[]') into people
    from public.members m cross join lateral (
      select count(*) filter (where a.type = 'stamp') as visits, shown - max(a.created_at) as away
      from public.activities a where a.member_id = m.id and a.type in ('new', 'stamp') and a.created_at <= shown) v
    where m.business_id = p_shop and m.marketing_consent and case h.segment
      when 'inactive' then v.away >= interval '30 days' else v.visits >= 2 and v.away >= interval '14 days' and v.away < interval '30 days' end;
    continue when people = '[]';
    -- usage 0: no AI ran for these, so no credit is counted.
    insert into public.proposals (business_id, usage, request, status, segment, message, reason, recipients, decided_by, decided_via, decided_at, created_at)
    values (p_shop, 0, 'Siapkan pesan untuk segmen ini.', 'approved', h.segment, h.message,
      jsonb_array_length(people) || case h.segment when 'inactive' then ' pelanggan sudah 30 hari atau lebih tidak datang.' else ' pelanggan mulai jarang datang.' end,
      people, owner, 'dashboard', shown, shown - interval '4 minutes');
    continue when p_shop <> 1;
    for r in select (x->>'id')::int as id, n from jsonb_array_elements(people) with ordinality q(x, n) where n % 5 in (2, 4) loop
      update public.cards set earned = earned + 1 where member_id = r.id and completed_at is null and earned + 1 < goal returning * into c;
      continue when not found;
      insert into public.activities (business_id, type, member_id, name, card_id, operator, detail, goal, before, after, level, created_at)
      select p_shop, 'stamp', m.id, m.name, c.id, coalesce(cashier, owner), '+1 stamp · ' || c.earned || '/' || c.goal, c.goal, c.earned - 1, c.earned,
        'Level ' || c.level_no || ', ' || c.level, shown + make_interval(days => 1 + (r.n % 3)::int, hours => 2 + r.n::int % 6, mins => 7 * r.n::int % 60)
      from public.members m where m.id = r.id;
    end loop;
  end loop;
end $$;

-- Refreshing the samples deletes and remakes the businesses, so their history is made again too.
alter function private.refresh_samples() rename to fill_samples;
create function private.refresh_samples() returns void language plpgsql set search_path = '' as $$
begin
  perform private.fill_samples();
  perform private.sample_sapain((select id from public.business where sample and name = 'Kedai Bumi'));
end $$;
select private.sample_sapain((select id from public.business where sample and name = 'Kedai Bumi'));

------------------------------------------------------------------ who may call what

revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.sapain_wrong(text), private.sapain_audience(text), private.sapain_returned(public.proposals), private.sapain_status(public.proposals),
  private.sapain_ready(), private.sapain_enter(bigint), private.closed_by(jsonb, int), private.card_notes(public.members), private.sample_sapain(int) to stampin_rules;
do $$
declare f regprocedure;
begin
  grant create on schema public to stampin_rules;
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and (p.proname like 'sapain\_%' or p.proname in ('portal_close_message', 'withdraw_campaign')) loop
    execute format('alter function %s owner to stampin_rules', f);
    execute format('revoke execute on function %s from public, anon, authenticated, service_role', f);
    execute format('grant execute on function %s to %s', f, case (select proname from pg_proc where oid = f)
      when 'sapain_tool' then 'service_role' when 'sapain_finish' then 'service_role' when 'portal_close_message' then 'anon, authenticated' else 'authenticated' end);
  end loop;
  revoke create on schema public from stampin_rules;
end $$;

commit;
