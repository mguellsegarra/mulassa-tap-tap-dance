// Dev only (?autoplay): she runs by herself, for captures and for watching the road. Each frame she makes for the lane
// whose next obstacle is furthest off, a lane at a time.
import { LANES, PLAYER_AT, midX } from './rules.js';

const LOOK = 40; // metres ahead she cares about

// where the nearest obstacle in `lane` is (m of arc ahead of her), Infinity if none within LOOK
function clearFor(run, lane) {
  let near = Infinity;
  for (const t of run.things) {
    if (t.flat || t.d < PLAYER_AT - 1.8) continue;
    const half = t.wide ? LANES[2] / 2 : 0;
    if (Math.abs(midX(t) - LANES[lane]) < 1.35 + half) near = Math.min(near, t.d - PLAYER_AT);
  }
  return near > LOOK ? Infinity : near;
}

// → -1, 0 or 1: the move to make this frame
export function botMove(run, lane) {
  const score = l => Math.min(clearFor(run, l), LOOK + 1) + (l === lane ? 2 : 0);
  let best = lane;
  for (const l of [0, 1, 2]) if (score(l) - Math.abs(l - lane) > score(best) - Math.abs(best - lane)) best = l; // the far lane too: a pair of gegants closes two
  const next = lane + Math.sign(best - lane);
  return next !== lane && clearFor(run, next) > 3.5 ? next - lane : 0; // never into a lane about to be hit, on the way or at the end
}
