-- The five sample businesses get complete data, so their dashboards open like a real one. Still fictional and labelled.

begin;

-- Which login owns which sample. Kept apart from accounts, because refreshing deletes and remakes the businesses.
create table private.sample_logins (
  user_id uuid primary key references auth.users on delete cascade,
  shop int not null unique check (shop between 1 and 5)
);
-- No policies on purpose: only functions that run as the table owner read it.
alter table private.sample_logins enable row level security;

-- The same text always gives the same number from 0 to 1, so every refresh tells the same story.
create function private.sample_random(p text) returns float language sql immutable set search_path = '' as $$
  select (abs(hashtext(p)::bigint) % 1000) / 1000.0
$$;

create or replace function private.refresh_samples() returns void language plpgsql set search_path = '' as $$
declare
  s record; made int; since timestamptz; until timestamptz; mail text; themes text[]; seed text;
  n int; who int; person text; joined timestamptz; last_visit timestamptz; wanted int; visits timestamptz[]; cycles int;
  levels constant text[] := array['Kenalan','Teman','Sahabat','Keluarga','Legenda'];
  hours constant int[] := array[8,8,9,10,11,12,12,12,13,15,16,16,17,18,19];
  firsts constant text[] := array['Adit','Alya','Anisa','Arif','Ayu','Bagas','Bayu','Bella','Citra','Dewi','Dimas','Dinda','Eka','Fajar','Farah','Galih','Gilang','Hana','Hendra','Indah',
    'Intan','Joko','Kartika','Laras','Lukman','Maya','Mira','Nabila','Niko','Putri','Rangga','Ratna','Reza','Rizky','Salma','Sinta','Tari','Teguh','Vina','Yoga'];
  lasts constant text[] := array['Pratama','Lestari','Saputra','Wijaya','Nugroho','Permata','Santoso','Maharani','Hidayat','Kusuma','Ramadhan','Wulandari','Setiawan','Anggraini','Firmansyah','Utami'];
begin
  delete from public.business where sample;
  for s in select * from (values
    (1, 'Kedai Bumi', 'Kopi dan obrolan hangat', 'Coffee shop', 'tumbuh', 1000, 612, 4200, 140, 'forest', 'qris', 'active', 10, 'Gratis 1 kopi', 'coffee', 'Bima Santoso', 'Rara'),
    (2, 'Roti Fajar', 'Roti hangat setiap pagi', 'Bakery', 'tumbuh', 500, 287, 1900, 95, 'amber', 'transfer', 'active', 8, 'Gratis 1 croissant', 'croissant', 'Fajar Hidayat', 'Tika'),
    (3, 'Warung Daun', 'Masakan rumahan', 'Restaurant', 'tumbuh', 500, 143, 760, 62, 'berry', 'qris', 'active', 10, 'Gratis 1 porsi', 'utensils', 'Dewi Lestari', 'Agus'),
    (4, 'Teh Uma', 'Teh segar setiap hari', 'Beverage shop', 'perkenalan', 100, 64, 310, 40, 'ocean', 'qris', 'active', 8, 'Gratis 1 minuman', 'boba', 'Uma Kartika', 'Sari'),
    (5, 'Kopi Lintang', 'Kopi untuk malam panjang', 'Coffee shop', 'perkenalan', 100, 38, 120, 75, 'graphite', 'transfer', 'suspended', 10, 'Gratis 1 kopi', 'coffee', 'Lintang Kusuma', 'Doni')
  ) v(shop, name, bio, category, plan, seats, members, stamps, days, theme, method, status, goal, reward, icon, owner, cashier) loop
    since := date_trunc('day', now() at time zone 'Asia/Jakarta') at time zone 'Asia/Jakarta' - make_interval(days => s.days);
    until := now() - case s.status when 'suspended' then interval '10 days' else interval '5 minutes' end;
    themes := s.theme || array_remove(array['ocean','berry','amber','graphite','forest'], s.theme);
    select u.email into mail from private.sample_logins l join auth.users u on u.id = l.user_id where l.shop = s.shop;
    insert into public.business (name, bio, category, address, phone, slug, plan, member_limit, status, sample, created_at, plan_start, plan_renews)
    values (s.name, s.bio, s.category, 'Malang, Jawa Timur', '6280000000000', 'contoh-' || replace(lower(s.name), ' ', '-'), s.plan, s.seats, s.status, true, since, since,
      case s.plan when 'perkenalan' then since + interval '3 months'
        else since + make_interval(months => (extract(year from age(now(), since)) * 12 + extract(month from age(now(), since)))::int + 1) end)
    returning id into made;
    insert into private.accounts select l.user_id, made from private.sample_logins l where l.shop = s.shop on conflict do nothing;
    insert into public.program (id, goal, reward, theme, finish, icon, method, spend) values (made, s.goal, s.reward, s.theme, 'matte', s.icon, 'visit', 25000);
    insert into public.staff (business_id, name, email, role, status) values
      (made, s.owner, coalesce(mail, 'owner@contoh.example'), 'owner', 'active'), (made, s.cashier, 'kasir@contoh.example', 'cashier', 'active');
    insert into private.payments (business_id, plan, member_limit, amount, method, created_at) values (made, s.plan, s.seats, private.price(s.plan, s.seats), s.method, since);

    for n in 1..s.members loop
      seed := s.shop || '-' || n;
      -- 40 first names and 16 last names give 640 different people.
      person := firsts[(n * 37 + s.shop * 11) % 640 % 40 + 1] || ' ' || lasts[(n * 37 + s.shop * 11) % 640 / 40 + 1];
      joined := since + make_interval(days => floor(extract(epoch from until - since) / 86400 * n / (s.members + 1))::int,
        hours => hours[floor(private.sample_random(seed || 'h') * 15)::int + 1], mins => floor(private.sample_random(seed || 'm') * 60)::int);
      if joined > until - interval '2 minutes' then joined := joined - interval '1 day'; end if;
      -- One in four stopped coming.
      last_visit := joined + (until - joined) * case when private.sample_random(seed || 'stop') < 0.25 then 0.4 else 1 end;
      -- A few regulars collect most stamps; the average matches the total asked for.
      wanted := round(s.stamps::float / s.members * 4 * private.sample_random(seed || 'k') ^ 3);
      visits := array(select distinct t from (
        select joined + interval '1 minute' as t
        union all
        select date_trunc('day', joined at time zone 'Asia/Jakarta') at time zone 'Asia/Jakarta'
          + make_interval(days => floor(extract(epoch from last_visit - joined) / 86400 * (i - private.sample_random(seed || 'd' || i)) / wanted)::int,
              hours => hours[floor(private.sample_random(seed || 'h' || i) * 15)::int + 1], mins => floor(private.sample_random(seed || 'm' || i) * 60)::int)
        from generate_series(1, wanted) i) x
        where t = joined + interval '1 minute' or t between joined + interval '1 hour' and until order by t);
      cycles := cardinality(visits) / s.goal + 1;

      insert into public.members (business_id, name, phone, verified, marketing_consent, level, seen_level, portal_token, face, created_at)
      select made, person, '62800' || lpad(n::text, 8, '0'), v.ok, private.sample_random(seed || 'promo') < 0.6, least(cycles, 5), least(cycles, 5), private.token(),
        case when v.ok and private.sample_random(seed || 'face') < 0.5 then n % 9 + 1 end, joined
      from (select private.sample_random(seed || 'otp') < 0.92 as ok) v returning id into who;

      insert into public.cards (business_id, id, member_id, cycle, earned, goal, reward, business, bio, theme, finish, icon, method, spend, minimum, terms, expiry, level, level_no, completed_at, redeemed)
      select made, '99' || s.shop || lpad(n::text, 5, '0') || lpad(c::text, 4, '0'), who, c, least(cardinality(visits) - (c - 1) * s.goal, s.goal), s.goal, s.reward, s.name, s.bio,
        themes[least(c, 5)], 'matte', s.icon, 'visit', 25000, 0, '', 0, levels[least(c, 5)], least(c, 5), visits[c * s.goal],
        coalesce(private.sample_random(seed || 'r' || c) < 0.8 and visits[c * s.goal] + interval '2 days' < until, false)
      from generate_series(1, cycles) c;

      -- The same entries, in the same words, as the functions behind the dashboard write.
      insert into public.activities (business_id, type, member_id, name, card_id, operator, detail, goal, before, after, reward, level, level_up, next_card_id, created_at)
      select made, e.type, who, person, c.id, case when private.sample_random(seed || 'op' || e.at) < 0.75 then s.cashier else s.owner end,
        e.detail, e.goal, e.before, e.after, e.reward, 'Level ' || c.level_no || ', ' || c.level, e.level_up, e.next_card, e.at
      from (
        select 0 as pos, 'new' as type, 1 as cycle, 'Kartu Level 1 diterbitkan' as detail, s.goal as goal, null::int as before, 0 as after, null as reward, null as level_up, null as next_card, joined as at
        union all
        select 1, 'stamp', (i - 1) / s.goal + 1, '+1 stamp · ' || (i - 1) % s.goal + 1 || '/' || s.goal, s.goal, (i - 1) % s.goal, (i - 1) % s.goal + 1, null, null, null, visits[i]
        from generate_series(1, cardinality(visits)) i
        union all
        select 2, 'unlock', d.cycle, s.reward, s.goal, s.goal, s.goal, s.reward, case when d.cycle < 5 then levels[d.cycle + 1] end,
          (select x.id from public.cards x where x.member_id = who and x.cycle = d.cycle + 1), d.completed_at
        from public.cards d where d.member_id = who and d.completed_at is not null
        union all
        select 3, 'level', d.cycle + 1, levels[d.cycle] || ' → ' || levels[d.cycle + 1], null, null, null, null, null, null, d.completed_at
        from public.cards d where d.member_id = who and d.completed_at is not null and d.cycle < 5
        union all
        select 4, 'reward', d.cycle, s.reward, s.goal, s.goal, s.goal, s.reward, null, null, d.completed_at + interval '2 days'
        from public.cards d where d.member_id = who and d.redeemed
      ) e join public.cards c on c.member_id = who and c.cycle = e.cycle order by e.at, e.pos;
    end loop;
  end loop;
end $$;
revoke execute on function private.sample_random(text), private.refresh_samples() from public, anon, authenticated;

select private.refresh_samples();

commit;
