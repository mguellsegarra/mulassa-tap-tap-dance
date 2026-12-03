-- Lane v5 keeps accelerating after 220 s. Replace the old 48 m/s plausibility ceiling in place.
begin;

-- A replayed run: kept once per seed, the best raised when beaten (a tie keeps the first). Resolves the best, whether this run
-- raised it, and the rank. p_metres is the replay's metres.
create or replace function public.lane_record(p_uid uuid, p_seed bigint, p_metres integer, p_ticks integer)
returns table(best integer, improved boolean, "position" bigint)
language plpgsql security definer set search_path = '' as $$
declare v_best integer; v_improved boolean := false; v_finish timestamptz;
  v_t double precision; v_ramp double precision; v_creep double precision; v_late double precision;
  v_distance double precision; v_speed double precision;
begin
  perform 1 from leaderboard_private.profiles where user_id = p_uid and released_at is null for update;
  if not found then raise exception 'lane_profile_required' using errcode = 'P0001'; end if;
  if p_ticks not between 1 and 144000 then
    raise exception 'implausible' using errcode = 'P0001';
  end if;
  v_t := p_ticks / 120.0::double precision;
  v_ramp := least(v_t, 60);
  v_creep := greatest(least(v_t, 220) - 60, 0);
  v_late := greatest(v_t - 220, 0);
  v_distance := 40 * v_ramp - 26 * 60 / 2.3 * (1 - power(1 - v_ramp / 60, 2.3))
    + 40 * v_creep + 0.025 * v_creep * v_creep + 48 * v_late + 0.05 * v_late * v_late;
  v_speed := 40 - 26 * power(1 - v_ramp / 60, 1.3) + 0.05 * v_creep + 0.10 * v_late;
  -- Integral of speedAt plus the right-endpoint sum's maximum excess for a monotone curve.
  -- Allow 1 mm for floating-point accumulation in the simulation's tick clock and metres.
  if p_metres not between (14::bigint * p_ticks / 120) and floor(v_distance + (v_speed - 14) / 120 + 0.001) then
    raise exception 'implausible' using errcode = 'P0001';
  end if;
  insert into leaderboard_private.lane_runs (user_id, seed, score, ticks) values (p_uid, p_seed, p_metres, p_ticks)
    on conflict do nothing;
  if not found then raise exception 'lane_seed_used' using errcode = '23505'; end if;
  -- The profile lock serializes submissions. The first run may have been played offline; later runs spend wall time,
  -- with at most 30 s of outstanding play across all submissions. Idle time cannot be banked for another burst.
  -- Too soon is not a forgery: lane_too_soon rolls the run back (its seed free again) so the client sends it later.
  select b.score, b.played_until into v_best, v_finish from leaderboard_private.lane_best b where b.user_id = p_uid;
  v_finish := greatest(now(), v_finish + interval '1 second' * p_ticks / 120);
  if v_finish > now() + interval '30 seconds' then raise exception 'lane_too_soon' using errcode = 'P0001'; end if;
  if v_best is null or p_metres > v_best then
    insert into leaderboard_private.lane_best (user_id, score, played_until) values (p_uid, p_metres, v_finish)
      on conflict (user_id) do update set score = excluded.score, achieved_at = now(), played_until = excluded.played_until;
    v_best := p_metres;
    v_improved := true;
  else
    update leaderboard_private.lane_best set played_until = v_finish where user_id = p_uid;
  end if;
  update leaderboard_private.profiles set last_active_at = now() where user_id = p_uid;
  return query select v_best, v_improved, (select count(*) + 1 from leaderboard_private.lane_best b
    join leaderboard_private.profiles p on p.user_id = b.user_id
    where not p.is_seed and b.score > v_best);
end $$;
revoke all on function public.lane_record(uuid, bigint, integer, integer) from public, anon, authenticated;
grant execute on function public.lane_record(uuid, bigint, integer, integer) to service_role;

commit;
