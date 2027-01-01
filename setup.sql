-- Golf trial: run once in a NEW Supabase project (SQL Editor > New query > Run).
-- Nobody can read or write the tables directly. Phones only use the functions below:
-- a round needs its code, and a player's scores need that player's secret.
create table public.golf_rounds (
  code text primary key, name text not null, course text not null check (course in ('jog','car')),
  created_at timestamptz not null default now());
create table public.golf_players (
  id uuid primary key default gen_random_uuid(), secret uuid not null default gen_random_uuid(),
  round_code text not null references public.golf_rounds on delete cascade,
  name text not null, hcp int not null check (hcp between -8 and 54),
  scores jsonb not null default '{}', horn boolean not null default false,
  stats jsonb not null default '{}', joined_at timestamptz not null default now());
create table public.golf_horns (
  id bigint generated always as identity primary key, round_code text not null references public.golf_rounds on delete cascade,
  from_id uuid not null references public.golf_players on delete cascade,
  to_id uuid not null references public.golf_players on delete cascade, at timestamptz not null default now());
create table public.golf_fixes (
  course text not null, hole int not null check (hole between 1 and 18),
  x real not null check (abs(x) < 1500), y real not null check (abs(y) < 1500),
  by_name text, at timestamptz not null default now(), primary key (course, hole));
create index on public.golf_players (round_code);
create index on public.golf_horns (round_code);
alter table public.golf_rounds enable row level security;
alter table public.golf_players enable row level security;
alter table public.golf_horns enable row level security;
alter table public.golf_fixes enable row level security;
revoke all on public.golf_rounds, public.golf_players, public.golf_horns, public.golf_fixes from anon, authenticated;

create function public.golf_create(p_name text, p_course text) returns text
language plpgsql security definer set search_path = '' as $$
declare c text; abc text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
begin
  delete from public.golf_rounds where created_at < now() - interval '90 days';
  loop
    select string_agg(substr(abc, 1 + floor(random() * length(abc))::int, 1), '') into c from generate_series(1, 6);
    begin
      insert into public.golf_rounds (code, name, course) values (c, left(coalesce(nullif(trim(p_name), ''), 'Swindle'), 40), p_course);
      return c;
    exception when unique_violation then null; end;
  end loop;
end $$;

create function public.golf_join(p_code text, p_name text, p_hcp int) returns json
language plpgsql security definer set search_path = '' as $$
declare r public.golf_players;
begin
  if coalesce(trim(p_name), '') = '' then raise exception 'NAME'; end if;
  if not exists (select 1 from public.golf_rounds where code = p_code) then raise exception 'NO_ROUND'; end if;
  if (select count(*) from public.golf_players where round_code = p_code) >= 80 then raise exception 'FULL'; end if;
  insert into public.golf_players (round_code, name, hcp) values (p_code, left(trim(p_name), 20), p_hcp) returning * into r;
  return json_build_object('id', r.id, 'secret', r.secret);
end $$;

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

create function public.golf_leave(p_id uuid, p_secret uuid) returns void
language sql security definer set search_path = '' as $$
  delete from public.golf_players where id = p_id and secret = p_secret $$;

create function public.golf_horn(p_id uuid, p_secret uuid, p_to uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me public.golf_players; t public.golf_players;
begin
  select * into me from public.golf_players where id = p_id and secret = p_secret for update;
  if not found then raise exception 'NOT_YOU'; end if;
  select * into t from public.golf_players where id = p_to and round_code = me.round_code for update;
  if not found then raise exception 'NO_PLAYER'; end if;
  if not t.horn then raise exception 'HORN_OFF'; end if;
  if (select count(*) from public.golf_horns where from_id = me.id) >= 3 then raise exception 'NO_HORNS'; end if;
  if exists (select 1 from public.golf_horns where to_id = t.id and at > now() - interval '2 minutes') then raise exception 'TOO_SOON'; end if;
  insert into public.golf_horns (round_code, from_id, to_id) values (me.round_code, me.id, t.id);
end $$;

create function public.golf_fix(p_id uuid, p_secret uuid, p_hole int, p_x real, p_y real) returns void
language plpgsql security definer set search_path = '' as $$
declare me public.golf_players; c text;
begin
  select * into me from public.golf_players where id = p_id and secret = p_secret;
  if not found then raise exception 'NOT_YOU'; end if;
  select course into c from public.golf_rounds where code = me.round_code;
  insert into public.golf_fixes (course, hole, x, y, by_name) values (c, p_hole, p_x, p_y, me.name)
  on conflict (course, hole) do update set x = excluded.x, y = excluded.y, by_name = excluded.by_name, at = now();
end $$;

create function public.golf_state(p_code text) returns json
language sql stable security definer set search_path = '' as $$
  select json_build_object('code', r.code, 'name', r.name, 'course', r.course,
    'players', coalesce((select json_agg(json_build_object('id', p.id, 'name', p.name, 'hcp', p.hcp, 'scores', p.scores, 'horn', p.horn, 'stats', p.stats) order by p.joined_at)
      from public.golf_players p where p.round_code = r.code), '[]'::json),
    'horns', coalesce((select json_agg(json_build_object('id', h.id, 'from', h.from_id, 'to', h.to_id, 'age', extract(epoch from now() - h.at)::int) order by h.id)
      from public.golf_horns h where h.round_code = r.code), '[]'::json),
    'fixes', coalesce((select json_agg(json_build_object('hole', f.hole, 'x', f.x, 'y', f.y)) from public.golf_fixes f where f.course = r.course), '[]'::json))
  from public.golf_rounds r where r.code = p_code $$;

revoke execute on function public.golf_create, public.golf_join, public.golf_save, public.golf_leave,
  public.golf_horn, public.golf_fix, public.golf_state from public;
grant execute on function public.golf_create, public.golf_join, public.golf_save, public.golf_leave,
  public.golf_horn, public.golf_fix, public.golf_state to anon, authenticated;
