-- The customer's visit story: the pictures they share from their card.

begin;

/** Null when the link is wrong or the number is not verified. A visit is one stamp activity that was not undone, in the last 12 months.
    `visits` has a row for Monday to Sunday, each with the count for morning, lunch, afternoon and evening.
    `top` is only given for real regulars: the best quarter of at least 20 visiting members. Equal counts share the lowest place. */
create function public.portal_story(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v jsonb; me int; place text; mine int; total int; ahead int;
begin
  perform set_config('stampin.token', coalesce(p_token, ''), true);
  select m.id, b.address into me, place from public.members m, public.business b where m.portal_token = p_token and m.verified;
  if me is not null then
    with counts as (select member_id, count(*) as n from public.activities
      where type = 'stamp' and created_at > now() - interval '12 months' group by member_id)
    select coalesce(max(n) filter (where member_id = me), 0), count(*), count(*) filter (where n >= (select n from counts where member_id = me))
      into mine, total, ahead from counts;
    select jsonb_build_object('address', place,
      'top', case when mine >= 3 and total >= 20 and ahead * 4 <= total then ceil(ahead * 20.0 / total)::int * 5 end,
      'visits', (select jsonb_agg(row_counts order by d) from (
        select d, jsonb_agg((select count(*) from public.activities a
            where a.member_id = me and a.type = 'stamp' and a.created_at > now() - interval '12 months'
              and extract(isodow from a.created_at at time zone 'Asia/Jakarta') = d
              and case when extract(hour from a.created_at at time zone 'Asia/Jakarta') < 11 then 1
                       when extract(hour from a.created_at at time zone 'Asia/Jakarta') < 15 then 2
                       when extract(hour from a.created_at at time zone 'Asia/Jakarta') < 18 then 3 else 4 end = h) order by h) as row_counts
        from generate_series(1, 7) d, generate_series(1, 4) h group by d) days)) into v;
  end if;
  perform set_config('stampin.token', '', true);
  return v;
end $$;

grant create on schema public to stampin_rules;
alter function public.portal_story(text) owner to stampin_rules;
revoke create on schema public from stampin_rules;
revoke execute on function public.portal_story(text) from public, anon, authenticated;
grant execute on function public.portal_story(text) to anon, authenticated;

commit;
