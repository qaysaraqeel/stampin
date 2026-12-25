-- Business rules. Messages are shown to users, so they are in Indonesian.
-- Lock order is always program first, then member.
-- Supabase rejects UPDATE without WHERE for API users, so every UPDATE here has one.

create function private.fail(message text) returns void language plpgsql as $$
begin raise exception '%', message using errcode = 'P0001'; end $$;

create function private.staff_name(p_operator int, p_owner boolean default false) returns text
language plpgsql as $$
declare s public.staff;
begin
  select * into s from public.staff where id = p_operator and status = 'active';
  if not found then perform private.fail('Akun staf ini tidak aktif.'); end if;
  if p_owner and s.role <> 'owner' then perform private.fail('Hanya owner yang bisa melakukan ini.'); end if;
  return s.name;
end $$;

create function private.token() returns text language sql volatile as $$
  select translate(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12) ||
                   substr(replace(gen_random_uuid()::text, '-', ''), 1, 4), '01', 'xy')
$$;

create function private.phone(p text) returns text language plpgsql immutable as $$
declare d text := regexp_replace(coalesce(p, ''), '\D', '', 'g');
begin
  d := case when d like '0%' then '62' || substr(d, 2) when d like '8%' then '62' || d else d end;
  if d !~ '^628\d{8,12}$' then perform private.fail('Masukkan nomor WhatsApp Indonesia yang valid.'); end if;
  return d;
end $$;

-- Resolved levels in order: no, id, name, goal, reward, theme. Level 1 always follows the program.
create function private.levels() returns table (no int, id int, name text, goal int, reward text, theme text)
language sql stable as $$
  with p as (select * from public.program where program.id = 1),
  names as (
    select n.ord::int as no, n.name from unnest(array['Kenalan','Teman','Sahabat','Keluarga','Legenda']) with ordinality n(name, ord)
  ),
  colors as (
    select (row_number() over (order by c.ord))::int + 1 as no, c.theme
    from unnest(array['ocean','berry','amber','graphite','forest']) with ordinality c(theme, ord), p
    where c.theme <> p.theme
  )
  select n.no, n.no, n.name, p.goal, p.reward, coalesce(c.theme, p.theme)
  from p cross join names n left join colors c on c.no = n.no
  where not p.custom_levels
  union all
  select l.ord::int, (l.v->>'id')::int, l.v->>'name',
         case when l.ord = 1 then p.goal else (l.v->>'goal')::int end,
         case when l.ord = 1 then p.reward else l.v->>'reward' end,
         case when l.ord = 1 then p.theme else l.v->>'theme' end
  from p, jsonb_array_elements(p.levels) with ordinality l(v, ord)
  where p.custom_levels
$$;

create function private.level_no(p_level int) returns int language sql stable as $$
  select coalesce((select no from private.levels() where id = p_level), 1)
$$;

create function private.issue_card(p_member int, p_level_no int, p_cycle int) returns public.cards
language plpgsql as $$
declare new_id text; c public.cards;
begin
  loop
    new_id := lpad(floor(random() * 1e12)::bigint::text, 12, '0');
    exit when not exists (select 1 from public.cards where id = new_id);
  end loop;
  insert into public.cards (id, member_id, cycle, goal, reward, business, bio, theme, finish, icon,
                            method, spend, minimum, terms, expiry, level, level_no)
  select new_id, p_member, p_cycle, l.goal, l.reward, b.name, b.bio, l.theme, p.finish, p.icon,
         p.method, p.spend, p.minimum, p.terms, p.expiry, l.name, l.no
  from public.program p, public.business b, private.levels() l where l.no = p_level_no
  returning * into c;
  return c;
end $$;

-- Writes one activity and, when WhatsApp is on in the demo, its simulated message.
create function private.log(p public.activities) returns void language plpgsql as $$
declare c public.cards; label text;
begin
  select * into c from public.cards where id = p.card_id;
  insert into public.activities (type, member_id, name, card_id, operator, detail, goal, before, after, amount,
                                 reward, reason, level, level_up, next_card_id, expires_at)
  values (p.type, p.member_id, p.name, p.card_id, p.operator, coalesce(p.detail, ''), p.goal, p.before, p.after, p.amount,
          p.reward, p.reason, 'Level ' || c.level_no || ', ' || c.level, p.level_up, p.next_card_id, p.expires_at);
  label := case p.type when 'new' then 'Member baru' when 'stamp' then 'Stamp diberikan'
                       when 'unlock' then 'Reward tercapai' when 'reward' then 'Reward ditukar' end;
  if label is not null then
    insert into public.messages (member_id, name, type)
    select p.member_id, p.name, label || coalesce(', naik ke level ' || p.level_up, '')
    from public.business b join public.members m on m.id = p.member_id
    where b.wa_connected and m.consent and coalesce((b.notify->>p.type)::boolean, false);
  end if;
end $$;

create function private.entry(p_type text, m public.members, c public.cards, p_operator text, p_detail text)
returns public.activities language plpgsql as $$
declare a public.activities;
begin
  a.type := p_type; a.member_id := m.id; a.name := m.name; a.card_id := c.id;
  a.operator := p_operator; a.detail := p_detail; a.goal := c.goal;
  return a;
end $$;

-- Changing the number or deleting a member must not lower the count of OTPs already used.
create function private.keep_otp(p_member int) returns void language sql as $$
  update public.activities a set otp_sent = true from public.members m
  where m.id = p_member and m.verified and a.member_id = m.id and a.type = 'new'
$$;

create function private.lock_member(p_member int) returns public.members language plpgsql as $$
declare m public.members;
begin
  perform 1 from public.program for share;
  select * into m from public.members where id = p_member for update;
  if not found then perform private.fail('Member tidak ditemukan.'); end if;
  return m;
end $$;

-- Locks the card's member, then reads the card, so two scans at once are handled one after the other.
create function private.lock_card(p_card text) returns public.cards language plpgsql as $$
declare id_text text := regexp_replace(coalesce(p_card, ''), '\D', '', 'g'); owner_id int; c public.cards;
begin
  select member_id into owner_id from public.cards where id = id_text;
  if owner_id is null then perform private.fail('Kartu tidak ditemukan dalam data bisnis ini.'); end if;
  perform private.lock_member(owner_id);
  select * into c from public.cards where id = id_text;
  if not found then perform private.fail('Kartu tidak ditemukan dalam data bisnis ini.'); end if;
  return c;
end $$;

create function private.reason(p text) returns text language plpgsql immutable as $$
begin
  if btrim(coalesce(p, '')) = '' then perform private.fail('Isi alasannya.'); end if;
  return left(btrim(p), 200);
end $$;

------------------------------------------------------------------ dashboard: read

-- shortcut: sends all data at once, fine for about 1 MB of demo data; load per page for a real product.
create function public.load_dashboard() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'business', (select to_jsonb(b) from public.business b),
    'program', (select to_jsonb(p) from public.program p),
    'levels', (select jsonb_agg(to_jsonb(l) order by l.no) from private.levels() l),
    'staff', (select coalesce(jsonb_agg(to_jsonb(s) order by s.id), '[]') from public.staff s),
    'members', (select coalesce(jsonb_agg(to_jsonb(m) order by m.created_at desc, m.id), '[]') from public.members m),
    'cards', (select coalesce(jsonb_agg(to_jsonb(c) order by c.member_id, c.cycle desc), '[]') from public.cards c),
    'activities', (select coalesce(jsonb_agg(jsonb_strip_nulls(to_jsonb(a)) order by a.created_at desc, a.id desc), '[]') from public.activities a),
    'campaigns', (select coalesce(jsonb_agg(to_jsonb(c) order by c.updated_at desc, c.id desc), '[]') from public.campaigns c),
    'messages', (select coalesce(jsonb_agg(to_jsonb(x) order by x.id desc), '[]') from public.messages x))
$$;

------------------------------------------------------------------ dashboard: members

create function public.register_member(p_operator int, p_name text, p_phone text, p_consent boolean, p_marketing boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare op text := private.staff_name(p_operator); m public.members; c public.cards; a public.activities;
begin
  if (select status from public.program for share) = 'paused' then perform private.fail('Program sedang dijeda.'); end if;
  if btrim(coalesce(p_name, '')) = '' or length(btrim(p_name)) > 60 then perform private.fail('Isi nama pelanggan, maksimal 60 huruf.'); end if;
  if p_consent is not true then perform private.fail('Persetujuan pelanggan diperlukan.'); end if;
  insert into public.members (name, phone, marketing_consent, level, portal_token)
  values (btrim(p_name), private.phone(p_phone), coalesce(p_marketing, false), (select id from private.levels() where no = 1), private.token())
  on conflict (phone) do nothing returning * into m;
  if m.id is null then perform private.fail('Nomor WhatsApp ini sudah terdaftar di bisnis ini.'); end if;
  c := private.issue_card(m.id, 1, 1);
  a := private.entry('new', m, c, op, 'Kartu Level 1 diterbitkan'); a.after := 0;
  perform private.log(a);
  return jsonb_build_object('member_id', m.id, 'card_id', c.id, 'token', m.portal_token);
end $$;

create function public.update_member(p_operator int, p_member int, p_name text, p_phone text, p_marketing boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare op text := private.staff_name(p_operator); m public.members; c public.cards; phone_new text; changed text[] := '{}';
begin
  m := private.lock_member(p_member);
  phone_new := private.phone(p_phone);
  if btrim(coalesce(p_name, '')) = '' or length(btrim(p_name)) > 60 then perform private.fail('Isi nama pelanggan, maksimal 60 huruf.'); end if;
  if phone_new <> m.phone then
    perform private.staff_name(p_operator, true);
    if exists (select 1 from public.members where phone = phone_new) then perform private.fail('Nomor WhatsApp ini sudah dipakai member lain.'); end if;
    perform private.keep_otp(m.id);
    update public.members set phone = phone_new, verified = false, portal_token = private.token() where id = m.id;
  end if;
  if btrim(p_name) <> m.name then
    changed := changed || 'Nama'::text;
    update public.activities set name = btrim(p_name) where member_id = m.id;
    update public.messages set name = btrim(p_name) where member_id = m.id;
  end if;
  if phone_new <> m.phone then changed := changed || 'Nomor WhatsApp'::text; end if;
  update public.members set name = btrim(p_name), marketing_consent = coalesce(p_marketing, marketing_consent) where id = m.id returning * into m;
  if cardinality(changed) > 0 then
    select * into c from public.cards where member_id = m.id and completed_at is null;
    perform private.log(private.entry('edit', m, c, op, array_to_string(changed, ' dan ') || ' diubah'));
  end if;
exception when unique_violation then perform private.fail('Nomor WhatsApp ini sudah dipakai member lain.');
end $$;

create function public.delete_members(p_operator int, p_members int[]) returns int
language plpgsql security definer set search_path = '' as $$
declare op text := private.staff_name(p_operator, true); gone constant text := 'Member dihapus'; m public.members; card text; n int := 0;
begin
  for m in select * from public.members where id = any(p_members) order by id for update loop
    perform private.keep_otp(m.id);
    select id into card from public.cards where member_id = m.id and completed_at is null;
    update public.activities set name = gone, reason = case when reason is null then null else 'Dihapus bersama data member' end where member_id = m.id;
    update public.messages set name = gone where member_id = m.id;
    update public.campaigns set recipients = (
      select jsonb_agg(case when (r->>'id')::int = m.id then jsonb_set(r, '{name}', to_jsonb(gone)) else r end) from jsonb_array_elements(recipients) r)
    where recipients @> jsonb_build_array(jsonb_build_object('id', m.id));
    delete from public.members where id = m.id;
    insert into public.activities (type, member_id, name, card_id, operator, detail) values ('remove', m.id, gone, card, op, 'Data pribadi dihapus');
    n := n + 1;
  end loop;
  return n;
end $$;

------------------------------------------------------------------ dashboard: cards

create function public.give_stamp(p_operator int, p_card text, p_amount int default null, p_repeat boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare op text := private.staff_name(p_operator); c public.cards; m public.members; next public.cards; a public.activities;
        n int := 1; from_no int; top_no int; to_no int; up text; needs_amount boolean;
begin
  c := private.lock_card(p_card);
  select * into m from public.members where id = c.member_id;
  if (select status from public.program) = 'paused' then perform private.fail('Program sedang dijeda.'); end if;
  if c.completed_at is not null then perform private.fail('Kartu ini sudah penuh dan tidak menerima stamp lagi.'); end if;
  needs_amount := c.method = 'spend' or c.minimum > 0;
  if needs_amount then
    if p_amount is null or p_amount <= 0 or p_amount > 100000000 then perform private.fail('Masukkan nominal pembelian yang valid.'); end if;
    if p_amount < c.minimum then perform private.fail('Nominal belum mencapai minimum transaksi.'); end if;
    if c.method = 'spend' then n := p_amount / c.spend; end if;
    if n < 1 then perform private.fail('Nominal belum cukup untuk satu stamp.'); end if;
  end if;
  if p_repeat is not true and exists (
    select 1 from public.activities where member_id = m.id and type = 'stamp' and created_at > now() - interval '10 minutes'
  ) then perform private.fail('Member ini baru saja mendapat stamp. Konfirmasi dulu bahwa ini pembelian baru.'); end if;

  n := least(n, c.goal - c.earned);
  update public.cards set earned = earned + n where id = c.id returning * into c;
  a := private.entry('stamp', m, c, op, '+' || n || ' stamp · ' || c.earned || '/' || c.goal);
  a.before := c.earned - n; a.after := c.earned; a.amount := case when needs_amount then p_amount end;
  perform private.log(a);

  if c.earned = c.goal then
    from_no := private.level_no(m.level);
    select max(no) into top_no from private.levels();
    to_no := least(from_no + 1, top_no);
    update public.cards set completed_at = now(), expires_at = case when expiry > 0 then now() + expiry * interval '1 day' end
    where id = c.id returning * into c;
    next := private.issue_card(m.id, to_no, c.cycle + 1);
    update public.members set level = (select id from private.levels() where no = to_no) where id = m.id;
    if to_no > from_no then up := next.level; end if;
    a := private.entry('unlock', m, c, op, c.reward);
    a.before := c.goal; a.after := c.goal; a.reward := c.reward; a.expires_at := c.expires_at; a.next_card_id := next.id; a.level_up := up;
    perform private.log(a);
    if up is not null then
      a := private.entry('level', m, next, op, (select name from private.levels() where no = from_no) || ' → ' || up);
      a.goal := null;
      perform private.log(a);
    end if;
  end if;
  return jsonb_build_object('added', n, 'earned', c.earned, 'goal', c.goal, 'full', c.completed_at is not null, 'level_up', up, 'next_card_id', next.id);
end $$;

create function public.redeem_reward(p_operator int, p_card text) returns void
language plpgsql security definer set search_path = '' as $$
declare op text := private.staff_name(p_operator); c public.cards; m public.members; a public.activities;
begin
  c := private.lock_card(p_card);
  select * into m from public.members where id = c.member_id;
  if c.completed_at is null then perform private.fail('Kartu ini belum penuh.'); end if;
  if c.redeemed then perform private.fail('Reward ini sudah ditukar.'); end if;
  if c.expires_at <= now() then perform private.fail('Reward ini sudah kedaluwarsa.'); end if;
  update public.cards set redeemed = true where id = c.id;
  a := private.entry('reward', m, c, op, c.reward);
  a.before := c.goal; a.after := c.goal; a.reward := c.reward;
  perform private.log(a);
end $$;

create function public.correct_stamp(p_operator int, p_member int, p_count int, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare op text := private.staff_name(p_operator, true); m public.members; c public.cards; a public.activities;
begin
  m := private.lock_member(p_member);
  select * into c from public.cards where member_id = m.id and completed_at is null;
  if p_count is null or p_count < 1 or p_count > c.earned then perform private.fail('Isi jumlah 1 sampai ' || c.earned || '.'); end if;
  update public.cards set earned = earned - p_count where id = c.id returning * into c;
  a := private.entry('fix', m, c, op, '-' || p_count || ' stamp · ' || c.earned || '/' || c.goal);
  a.reason := private.reason(p_reason); a.before := c.earned + p_count; a.after := c.earned;
  perform private.log(a);
end $$;

create function public.undo_activity(p_operator int, p_activity int, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare op text := private.staff_name(p_operator, true); why text := private.reason(p_reason);
        r public.activities; m public.members; c public.cards; next public.cards; l record; undone int[]; a public.activities;
begin
  select * into r from public.activities where id = p_activity;
  if not found or r.type not in ('stamp', 'reward') then perform private.fail('Aktivitas ini tidak bisa dibatalkan.'); end if;
  m := private.lock_member(r.member_id);
  select * into r from public.activities where id = p_activity; -- may have changed while waiting for the lock
  select * into c from public.cards where id = r.card_id;
  undone := array[r.id];

  if r.type = 'reward' then
    if not c.redeemed then perform private.fail('Penukaran ini sudah dibatalkan.'); end if;
    update public.cards set redeemed = false where id = c.id;
  elsif r.type = 'stamp' then
    if r.id <> (select id from public.activities where card_id = c.id and type = 'stamp' order by created_at desc, id desc limit 1)
       or r.after <> c.earned then
      perform private.fail('Hanya stamp terakhir yang bisa dibatalkan di sini. Untuk mengurangi stamp lain, buka detail member lalu Koreksi stamp.');
    end if;
    if c.completed_at is not null then
      select * into next from public.cards where member_id = m.id and completed_at is null;
      if c.redeemed then perform private.fail('Reward dari kartu ini sudah ditukar. Batalkan penukarannya dulu.'); end if;
      if next.cycle <> c.cycle + 1 or next.earned > 0 then
        perform private.fail('Kartu berikutnya sudah berisi stamp, jadi stamp ini tidak bisa dibatalkan lagi.');
      end if;
      undone := undone || array(select id from public.activities
        where (type = 'unlock' and card_id = c.id) or (type = 'level' and card_id = next.id));
      delete from public.cards where id = next.id;
      -- Back to the level printed on the card, or the closest one if the levels were changed since.
      select * into l from private.levels() order by (name = c.level) desc, abs(no - c.level_no), no limit 1;
      update public.members set level = l.id, seen_level = least(seen_level, l.no) where id = m.id;
      update public.cards set completed_at = null, expires_at = null, theme = l.theme, level = l.name, level_no = l.no where id = c.id;
    end if;
    update public.cards set earned = r.before where id = c.id returning * into c;
  else
    perform private.fail('Aktivitas ini sudah dibatalkan.');
  end if;

  update public.activities set was = type, type = 'void', reason = why, void_by = op, void_at = now() where id = any(undone);
  a := private.entry('undo', m, c, op, case r.type when 'stamp' then 'Stamp diberikan' else 'Reward ditukar' end || ' · ' || r.detail);
  a.reason := why;
  if r.type = 'stamp' then a.before := r.after; a.after := r.before; else a.goal := null; end if;
  perform private.log(a);
end $$;

------------------------------------------------------------------ dashboard: settings

create function public.save_program(p_operator int, p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare op text := private.staff_name(p_operator, true); was public.program; old_levels jsonb; custom boolean := coalesce((p->>'custom_levels')::boolean, false);
        lv jsonb; i int := 0; m record; target int; n int;
        themes constant text[] := array['aurora','forest','berry','ocean','amber','graphite'];
        goals constant int[] := array[5,6,8,10,12,15,20];
begin
  select * into was from public.program for update;
  select jsonb_agg(to_jsonb(l) order by l.no) into old_levels from private.levels() l;

  if length(btrim(coalesce(p->>'business', ''))) not between 1 and 28 then perform private.fail('Isi nama bisnis, maksimal 28 huruf.'); end if;
  if length(btrim(coalesce(p->>'reward', ''))) not between 1 and 48 then perform private.fail('Isi reward, maksimal 48 huruf.'); end if;
  if length(coalesce(p->>'bio', '')) > 48 then perform private.fail('Bio maksimal 48 huruf.'); end if;
  if ((p->>'goal')::int = any(goals)) is not true or ((p->>'theme') = any(themes)) is not true
     or ((p->>'finish') = any(array['matte','pearl','prism','chrome'])) is not true
     or ((p->>'icon') = any(array['coffee','boba','burger','croissant','donut','ice-cream','stampin','pizza','utensils'])) is not true
     or ((p->>'method') = any(array['visit','spend'])) is not true or ((p->>'status') = any(array['active','paused'])) is not true
     or ((p->>'spend')::int between 1000 and 100000000) is not true or ((p->>'minimum')::int between 0 and 100000000) is not true
     or ((p->>'expiry')::int between 0 and 365) is not true
  then perform private.fail('Pengaturan program tidak valid.'); end if;

  if custom then
    if jsonb_typeof(p->'levels') is distinct from 'array' or jsonb_array_length(p->'levels') not between 2 and 5 then
      perform private.fail('Jumlah level harus 2 sampai 5.'); end if;
    if (select count(distinct (v->>'id')::int) from jsonb_array_elements(p->'levels') v) <> jsonb_array_length(p->'levels')
       or (p->'levels'->0->>'id')::int <> 1 then perform private.fail('Susunan level tidak valid.'); end if;
    for lv in select * from jsonb_array_elements(p->'levels') loop
      i := i + 1;
      if length(btrim(coalesce(lv->>'name', ''))) not between 1 and 14 then perform private.fail('Isi nama level, maksimal 14 huruf.'); end if;
      if i > 1 and (((lv->>'goal')::int = any(goals)) is not true or ((lv->>'theme') = any(themes)) is not true
         or length(btrim(coalesce(lv->>'reward', ''))) not between 1 and 48)
      then perform private.fail('Lengkapi target, reward, dan warna setiap level.'); end if;
    end loop;
  end if;

  update public.business set name = btrim(p->>'business'), bio = btrim(coalesce(p->>'bio', '')) where id = 1;
  update public.program set goal = (p->>'goal')::int, reward = btrim(p->>'reward'), theme = p->>'theme', finish = p->>'finish', icon = p->>'icon',
    method = p->>'method', spend = (p->>'spend')::int, minimum = (p->>'minimum')::int, terms = left(btrim(coalesce(p->>'terms', '')), 300),
    expiry = (p->>'expiry')::int, status = p->>'status', custom_levels = custom, levels = case when custom then p->'levels' else levels end where id = 1;

  -- A member keeps the level. If it was deleted, the closest remaining level below applies.
  -- Switching between default and custom levels keeps the position instead.
  select max(no) into n from private.levels();
  for m in select o.id, o.no from jsonb_to_recordset(old_levels) o(id int, no int) loop
    if was.custom_levels <> custom then
      select id into target from private.levels() where no = least(m.no, n);
    else
      select l.id into target from private.levels() l
      left join jsonb_to_recordset(old_levels) o(id int, no int) on o.id = l.id
      where l.id = m.id or o.no < m.no order by (l.id = m.id) desc, o.no desc limit 1;
    end if;
    -- Marked negative first, so a member already moved is not picked up again.
    update public.members set level = -target where level = m.id;
  end loop;
  update public.members set level = -level where level < 0;

  -- Design and level names apply to active cards at once. Goal, reward and rules wait for the next card.
  update public.cards c set business = b.name, bio = b.bio, finish = pr.finish, icon = pr.icon, theme = l.theme, level = l.name, level_no = l.no
  from public.members mm join private.levels() l on l.id = mm.level, public.business b, public.program pr
  where c.member_id = mm.id and c.completed_at is null;

  -- Level ids can be reused, so a draft loses its level when that level is gone or means something else now.
  update public.campaigns d set level = null, level_missing = true
  where d.status = 'draft' and d.level is not null and not exists (
    select 1 from private.levels() l where l.id = d.level and (was.custom_levels = custom or l.name = d.level_name));
end $$;

create function public.save_business(p_operator int, p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare op text := private.staff_name(p_operator, true);
begin
  if p ? 'name' and length(btrim(coalesce(p->>'name', ''))) not between 1 and 28 then perform private.fail('Isi nama bisnis, maksimal 28 huruf.'); end if;
  if p ? 'slug' and coalesce(p->>'slug', '') !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then perform private.fail('Alamat halaman hanya boleh huruf kecil, angka, dan tanda hubung.'); end if;
  update public.business set
    name = coalesce(btrim(p->>'name'), name), category = coalesce(p->>'category', category), address = coalesce(btrim(p->>'address'), address),
    phone = case when p ? 'phone' then private.phone(p->>'phone') else phone end, slug = coalesce(p->>'slug', slug),
    wa_connected = coalesce((p->>'wa_connected')::boolean, wa_connected),
    notify = case when p ? 'notify' then jsonb_build_object(
      'new', coalesce((p->'notify'->>'new')::boolean, false), 'stamp', coalesce((p->'notify'->>'stamp')::boolean, false),
      'unlock', coalesce((p->'notify'->>'unlock')::boolean, false), 'reward', coalesce((p->'notify'->>'reward')::boolean, false)) else notify end
  where id = 1;
  if p ? 'name' then update public.cards set business = btrim(p->>'name') where completed_at is null; end if;
end $$;

-- With an id it changes the owner's name or a cashier's status; without one it adds a cashier.
create function public.save_staff(p_operator int, p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare op text := private.staff_name(p_operator, true); s public.staff;
begin
  if p ? 'id' then
    select * into s from public.staff where id = (p->>'id')::int for update;
    if not found then perform private.fail('Staf tidak ditemukan.'); end if;
    if s.role = 'owner' then
      if length(btrim(coalesce(p->>'name', ''))) not between 1 and 40 then perform private.fail('Isi nama, maksimal 40 huruf.'); end if;
      update public.staff set name = btrim(p->>'name') where id = s.id;
    else
      if (p->>'status' in ('active', 'disabled')) is not true then perform private.fail('Status staf tidak valid.'); end if;
      update public.staff set status = p->>'status' where id = s.id;
    end if;
    return;
  end if;
  if length(btrim(coalesce(p->>'name', ''))) not between 1 and 40 or lower(btrim(coalesce(p->>'email', ''))) !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    perform private.fail('Isi nama dan email yang valid.'); end if;
  insert into public.staff (name, email, role, status) values (btrim(p->>'name'), lower(btrim(p->>'email')), 'cashier', 'pending');
exception when unique_violation then perform private.fail('Email ini sudah terdaftar.');
end $$;

------------------------------------------------------------------ dashboard: campaigns

create function private.audience(p_segment text, p_level int) returns setof public.members language sql stable as $$
  select m.* from public.members m
  join public.cards c on c.member_id = m.id and c.completed_at is null
  cross join lateral (
    select count(*) filter (where a.type = 'stamp') as visits,
           count(*) filter (where a.type = 'stamp' and a.created_at >= now() - interval '30 days') as recent,
           min(a.created_at) filter (where a.type = 'new') as joined,
           now() - max(a.created_at) filter (where a.type in ('new', 'stamp')) as away
    from public.activities a where a.member_id = m.id) v
  where m.marketing_consent and m.consent and (p_level is null or m.level = p_level)
    and case p_segment
      when 'all' then true
      when 'new' then v.joined >= now() - interval '7 days'
      when 'loyal' then v.recent >= 4
      when 'almost' then c.earned >= c.goal * 0.75 and c.earned < c.goal
      when 'atRisk' then v.visits >= 2 and v.away >= interval '14 days' and v.away < interval '30 days'
      when 'inactive' then v.away >= interval '30 days'
      else false end
  order by m.id
$$;

create function public.save_campaign(p_operator int, p jsonb) returns int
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

create function public.send_campaign(p_operator int, p_campaign int) returns int
language plpgsql security definer set search_path = '' as $$
declare op text := private.staff_name(p_operator, true); d public.campaigns; people jsonb; n int; total int; money int;
begin
  select * into d from public.campaigns where id = p_campaign and status = 'draft' for update;
  if not found then perform private.fail('Campaign ini sudah terkirim atau tidak ditemukan.'); end if;
  if d.level_missing then perform private.fail('Level untuk draft ini sudah tidak ada. Pilih level lagi.'); end if;
  select balance into money from public.business for update;
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name)), '[]'), count(*) into people, n from private.audience(d.segment, d.level);
  total := n * 800;
  if n = 0 then perform private.fail('Belum ada penerima yang cocok.'); end if;
  if total > money then perform private.fail('Saldo campaign tidak cukup.'); end if;
  update public.business set balance = balance - total where id = 1;
  update public.campaigns set status = 'sent', cost = total, recipients = people, sent_at = now(), updated_at = now() where id = d.id;
  insert into public.messages (member_id, name, type, campaign)
  select (r->>'id')::int, r->>'name', 'Campaign: ' || d.name, true from jsonb_array_elements(people) r;
  return n;
end $$;

create function public.top_up_demo(p_operator int, p_amount int) returns void
language plpgsql security definer set search_path = '' as $$
declare op text := private.staff_name(p_operator, true);
begin
  if (p_amount between 1000 and 10000000) is not true then perform private.fail('Nominal isi saldo tidak valid.'); end if;
  if (select balance from public.business) > 100000000 then perform private.fail('Saldo demo sudah maksimal.'); end if;
  update public.business set balance = balance + p_amount where id = 1;
end $$;

------------------------------------------------------------------ customer page: works without login, only with the link's token

create function public.portal_open(p_token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('business', b.name, 'verified', m.verified, 'phone_hint', '•••• ' || right(m.phone, 4)) ||
    case when not m.verified then '{}'::jsonb else jsonb_build_object(
      'name', m.name, 'phone', m.phone, 'seen_level', m.seen_level,
      'levels', (select jsonb_agg(l.name order by l.no) from private.levels() l),
      'cards', (select jsonb_agg(jsonb_build_object('id', c.id, 'cycle', c.cycle, 'earned', c.earned, 'goal', c.goal, 'reward', c.reward,
         'business', c.business, 'bio', c.bio, 'theme', c.theme, 'finish', c.finish, 'icon', c.icon, 'level', c.level, 'level_no', c.level_no,
         'completed_at', c.completed_at, 'redeemed', c.redeemed, 'expired', not c.redeemed and coalesce(c.expires_at <= now(), false)) order by c.cycle desc)
        from public.cards c where c.member_id = m.id)) end
  from public.members m, public.business b where m.portal_token = p_token
$$;

-- shortcut: the demo code is fixed and shown on screen; a real product needs a random code sent to the number.
create function public.portal_verify(p_token text, p_code text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if p_code is distinct from '246810' then return false; end if;
  update public.members set verified = true where portal_token = p_token;
  return found;
end $$;

create function public.portal_seen_level(p_token text) returns void
language sql security definer set search_path = '' as $$
  update public.members m set seen_level = private.level_no(m.level) where m.portal_token = p_token and m.verified
$$;

------------------------------------------------------------------ demo reset

-- Sample times move by whole days, so shop hours stay right. Times on the sample's last day are squeezed
-- into the part of today that has already passed, so nothing lands in the future.
create function private.shift(p_at timestamptz, p_made timestamptz, p_now timestamptz default now()) returns timestamptz language sql stable as $$
  with d as (select date_trunc('day', p_made at time zone 'Asia/Jakarta') at time zone 'Asia/Jakarta' as made_day,
                    date_trunc('day', p_now at time zone 'Asia/Jakarta') at time zone 'Asia/Jakarta' as today)
  select case when p_at is null then null
              when p_at >= made_day and p_at <= p_made then today + (p_now - today) * (extract(epoch from p_at - made_day) / extract(epoch from p_made - made_day))
              else p_at + (today - made_day) end from d
$$;

create function private.reset_demo() returns void language plpgsql as $$
declare d jsonb; made timestamptz; t text; col text;
begin
  select data into d from private.demo_seed;
  if d is null then perform private.fail('Data demo belum dipasang.'); end if;
  made := (d->>'made_at')::timestamptz;
  perform 1 from public.program for update;
  truncate public.business, public.program, public.staff, public.members, public.cards, public.activities, public.campaigns, public.messages restart identity;
  foreach t in array array['business','program','staff','members','cards','activities','campaigns'] loop
    -- Seed tables are {cols: [...], rows: [[...]]} to stay small. Columns left out keep their defaults.
    select string_agg(quote_ident(k), ', ' order by i) into col from jsonb_array_elements_text(d->t->'cols') with ordinality c(k, i);
    execute format('insert into public.%I (%s) select %s from jsonb_populate_recordset(null::public.%I, $1)', t, col, col, t)
    using (select jsonb_agg((select jsonb_object_agg(k, r.v->(i::int - 1)) from jsonb_array_elements_text(d->t->'cols') with ordinality c(k, i)))
           from jsonb_array_elements(d->t->'rows') r(v));
  end loop;
  update public.business set plan_start = private.shift(plan_start, made), plan_renews = private.shift(plan_renews, made) where id = 1;
  update public.members set created_at = private.shift(created_at, made) where true;
  update public.cards set completed_at = private.shift(completed_at, made), expires_at = private.shift(expires_at, made) where completed_at is not null;
  update public.activities set created_at = private.shift(created_at, made), expires_at = private.shift(expires_at, made) where true;
  foreach t in array array['staff','members','activities','campaigns'] loop
    execute format('select setval(pg_get_serial_sequence(%L, ''id''), (select max(id) from public.%I))', 'public.' || t, t);
  end loop;
end $$;

create function public.reset_demo(p_operator int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.staff_name(p_operator, true);
  perform private.reset_demo();
end $$;

------------------------------------------------------------------ who may call what

revoke execute on all functions in schema private from public, anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.portal_open(text), public.portal_verify(text, text), public.portal_seen_level(text) to anon, authenticated;
grant execute on function public.load_dashboard(), public.register_member(int, text, text, boolean, boolean),
  public.update_member(int, int, text, text, boolean), public.delete_members(int, int[]), public.give_stamp(int, text, int, boolean),
  public.redeem_reward(int, text), public.correct_stamp(int, int, int, text), public.undo_activity(int, int, text),
  public.save_program(int, jsonb), public.save_business(int, jsonb), public.save_staff(int, jsonb), public.save_campaign(int, jsonb),
  public.send_campaign(int, int), public.top_up_demo(int, int), public.reset_demo(int) to authenticated;
