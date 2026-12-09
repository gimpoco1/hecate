begin;
set local lock_timeout = '5s';

-- Acquire locks in the same order as journey writes that invalidate city totals.
lock table public.walks in share row exclusive mode;
alter table public.discovered_cities
  add column discovered_km double precision,
  add column distance_revision uuid,
  add column distance_calculated_revision uuid,
  add column distance_calculation_version smallint,
  -- Existing rows start with NULL totals. Enforce the ranges on writes without scanning the table.
  add constraint discovered_city_distance_range check (discovered_km between 0 and 1000000) not valid,
  add constraint discovered_city_distance_version check (distance_calculation_version > 0) not valid;

create function private.invalidate_city_distances_for_walk()
returns trigger language plpgsql security definer set search_path = '' as $$
declare owner_id uuid := case when tg_op = 'DELETE' then old.user_id else new.user_id end;
begin
  perform pg_advisory_xact_lock(hashtextextended('hecate-city-distance:' || owner_id::text, 0));
  update public.discovered_cities
  set distance_revision = gen_random_uuid()
  where user_id = owner_id;
  return null;
end;
$$;
revoke all on function private.invalidate_city_distances_for_walk() from public, anon, authenticated;

create trigger leaderboard_city_distances_walk_changed
after insert or delete on public.walks
for each row execute function private.invalidate_city_distances_for_walk();

create trigger leaderboard_city_distances_walk_updated
after update of started_at, finished_at, route, achievement_eligible on public.walks
for each row when (
  old.started_at is distinct from new.started_at
  or old.finished_at is distinct from new.finished_at
  or old.route is distinct from new.route
  or old.achievement_eligible is distinct from new.achievement_eligible
) execute function private.invalidate_city_distances_for_walk();

create function private.invalidate_city_distance_for_boundary()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    -- A concurrent journey must either update this city or commit before the city becomes visible.
    perform pg_advisory_xact_lock(hashtextextended('hecate-city-distance:' || new.user_id::text, 0));
  end if;
  new.distance_revision := gen_random_uuid();
  return new;
end;
$$;
revoke all on function private.invalidate_city_distance_for_boundary() from public, anon, authenticated;

create trigger leaderboard_city_distance_inserted
before insert on public.discovered_cities
for each row execute function private.invalidate_city_distance_for_boundary();

create trigger leaderboard_city_distance_boundary_updated
before update on public.discovered_cities
for each row when (old.city_id is distinct from new.city_id or old.geometry is distinct from new.geometry)
execute function private.invalidate_city_distance_for_boundary();

create function public.save_my_leaderboard_city_distances(p_user_id uuid, p_calculation_version smallint, p_distances jsonb)
returns integer language plpgsql set search_path = '' as $$
declare
  owner_id uuid := auth.uid();
  saved_count integer;
begin
  if owner_id is null or p_user_id is distinct from owner_id then
    raise exception 'Sign in to save your city distances.' using errcode = '42501';
  end if;
  if p_calculation_version is null or p_calculation_version < 1
      or jsonb_typeof(p_distances) is distinct from 'array' then
    raise exception 'City distances require a calculation version and an array of totals.' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('hecate-city-distance:' || owner_id::text, 0));
  update public.discovered_cities as city
  set discovered_km = input.discovered_km, distance_calculated_revision = input.revision,
    distance_calculation_version = p_calculation_version
  from jsonb_to_recordset(p_distances) as input(city_id text, revision uuid, discovered_km double precision)
  where city.user_id = owner_id and city.city_id = input.city_id
    and city.distance_revision is not distinct from input.revision
    and input.discovered_km is not null
    and (city.distance_calculation_version is null or city.distance_calculation_version <= p_calculation_version);
  get diagnostics saved_count = row_count;
  return saved_count;
end;
$$;
revoke all on function public.save_my_leaderboard_city_distances(uuid, smallint, jsonb) from public, anon;
grant execute on function public.save_my_leaderboard_city_distances(uuid, smallint, jsonb) to authenticated;

commit;
