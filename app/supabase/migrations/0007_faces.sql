-- Customers pick one of the nine faces for their card. Empty means not chosen yet: the card then shows the Stampin logo.

begin;

alter table public.members add column face int check (face between 1 and 9);

create or replace function public.portal_open(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v jsonb;
begin
  perform set_config('stampin.token', coalesce(p_token, ''), true);
  select jsonb_build_object('business', b.name, 'verified', m.verified, 'phone_hint', '•••• ' || right(m.phone, 4)) ||
    case when not m.verified then '{}'::jsonb else jsonb_build_object(
      'name', m.name, 'phone', m.phone, 'face', m.face, 'seen_level', m.seen_level,
      'levels', (select jsonb_agg(l.name order by l.no) from private.levels() l),
      'cards', (select jsonb_agg(jsonb_build_object('id', c.id, 'cycle', c.cycle, 'earned', c.earned, 'goal', c.goal, 'reward', c.reward,
         'business', c.business, 'bio', c.bio, 'theme', c.theme, 'finish', c.finish, 'icon', c.icon, 'level', c.level, 'level_no', c.level_no,
         'completed_at', c.completed_at, 'redeemed', c.redeemed, 'expired', not c.redeemed and coalesce(c.expires_at <= now(), false)) order by c.cycle desc)
        from public.cards c where c.member_id = m.id)) end
  into v from public.members m, public.business b where m.portal_token = p_token;
  perform set_config('stampin.token', '', true);
  return v;
end $$;

-- False when the link is wrong, the number is not verified, or the face does not exist.
create function public.portal_set_face(p_token text, p_face int) returns boolean
language plpgsql security definer set search_path = '' as $$
declare done boolean;
begin
  perform set_config('stampin.token', coalesce(p_token, ''), true);
  update public.members set face = p_face where portal_token = p_token and verified and p_face between 1 and 9;
  done := found;
  perform set_config('stampin.token', '', true);
  return done;
end $$;

grant create on schema public to stampin_rules;
alter function public.portal_set_face(text, int) owner to stampin_rules;
revoke create on schema public from stampin_rules;
revoke execute on function public.portal_set_face(text, int) from public, anon, authenticated;
grant execute on function public.portal_set_face(text, int) to anon, authenticated;

commit;
