-- For a database made before version 2: adds the tree and bunker counts. Keeps all rounds and scores.
begin;
alter table public.golf_players add column stats jsonb not null default '{}';
drop function public.golf_save(uuid, uuid, jsonb, boolean, int);
create function public.golf_save(p_id uuid, p_secret uuid, p_scores jsonb, p_horn boolean, p_hcp int, p_stats jsonb default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if jsonb_typeof(p_scores) <> 'object' or exists (
    select 1 from jsonb_each(p_scores) e where e.key !~ '^([1-9]|1[0-8])$' or e.value::text !~ '^(0|[1-9]|1[0-9]|20)$')
  then raise exception 'SCORES'; end if;
  if p_stats is not null and (jsonb_typeof(p_stats) <> 'object' or exists (
    select 1 from jsonb_each(p_stats) e where e.key not in ('tree','bunker') or e.value::text !~ '^[0-9]{1,2}$'))
  then raise exception 'SCORES'; end if;
  update public.golf_players set scores = p_scores, horn = p_horn, hcp = p_hcp, stats = coalesce(p_stats, stats) where id = p_id and secret = p_secret;
  if not found then raise exception 'NOT_YOU'; end if;
end $$;

create or replace function public.golf_state(p_code text) returns json
language sql stable security definer set search_path = '' as $$
  select json_build_object('code', r.code, 'name', r.name, 'course', r.course,
    'players', coalesce((select json_agg(json_build_object('id', p.id, 'name', p.name, 'hcp', p.hcp, 'scores', p.scores, 'horn', p.horn, 'stats', p.stats) order by p.joined_at)
      from public.golf_players p where p.round_code = r.code), '[]'::json),
    'horns', coalesce((select json_agg(json_build_object('id', h.id, 'from', h.from_id, 'to', h.to_id, 'age', extract(epoch from now() - h.at)::int) order by h.id)
      from public.golf_horns h where h.round_code = r.code), '[]'::json),
    'fixes', coalesce((select json_agg(json_build_object('hole', f.hole, 'x', f.x, 'y', f.y)) from public.golf_fixes f where f.course = r.course), '[]'::json))
  from public.golf_rounds r where r.code = p_code $$;

revoke execute on function public.golf_save(uuid, uuid, jsonb, boolean, int, jsonb) from public;
grant execute on function public.golf_save(uuid, uuid, jsonb, boolean, int, jsonb) to anon, authenticated;
commit;
