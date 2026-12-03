-- Mulassa Lane's plausibility checks (docs/jocs/lane-ranking.md), after 202612010001_lane_board.sql, which is kept as it was
-- committed in case a project applied it. Idempotent: a database that already has played_until (an edited copy of that file)
-- only gets lane_record replaced.
begin;

-- finish time accounting for every accepted run, including ties and lower scores
alter table leaderboard_private.lane_best add column if not exists played_until timestamptz;
-- a best recorded before this: its last accepted run; greatest(now(), ...) in lane_record makes any past time equivalent
update leaderboard_private.lane_best b set played_until = coalesce(
    (select max(r.created_at) from leaderboard_private.lane_runs r where r.user_id = b.user_id), b.achieved_at)
  where b.played_until is null;
alter table leaderboard_private.lane_best alter column played_until set not null;

-- A replayed run: kept once per seed, the best raised when beaten (a tie keeps the first). Resolves the best, whether this run
-- raised it, and the rank. p_metres is the replay's metres.
create or replace function public.lane_record(p_uid uuid, p_seed bigint, p_metres integer, p_ticks integer)
returns table(best integer, improved boolean, "position" bigint)
language plpgsql security definer set search_path = '' as $$
declare v_best integer; v_improved boolean := false; v_finish timestamptz;
begin
  perform 1 from leaderboard_private.profiles where user_id = p_uid and released_at is null for update;
  if not found then raise exception 'lane_profile_required' using errcode = 'P0001'; end if;
  -- run.js uses 120 ticks/s for at most 20 min; rules.js advances 14..48 m/s, rounded down to whole metres.
  if p_ticks not between 1 and 144000 or p_metres not between (14::bigint * p_ticks / 120) and (48::bigint * p_ticks / 120) then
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
