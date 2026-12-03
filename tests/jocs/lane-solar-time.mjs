import assert from 'node:assert/strict';
import test from 'node:test';
import { LANE_LOOP, LANE_SUNSET_FROM, laneLookBuffer, lookAt } from '../../src/jocs/games/lane/daycycle.js';
import { createLaneTime, landmarks } from '../../src/jocs/games/lane/solar-time.js';

test('a run opens with the Valls clock at real sunrise and with sunset half an hour early', () => {
  // US Naval Observatory daily ephemerides for Valls, local time:
  // https://aa.usno.navy.mil/api/rstt/oneday?date=2026-06-21&coords=41.2865,1.2497&tz=2 (rise 06:22 CEST)
  // https://aa.usno.navy.mil/api/rstt/oneday?date=2026-12-21&coords=41.2865,1.2497&tz=1 (set 17:29 CET)
  function around(utc, civilMinutes) {
    // Bracket the horizon crossing by four minutes either side to allow for ephemeris precision.
    return [-4, 4].map(delta => {
      const clock = createLaneTime(new Date(Date.parse(utc) + delta * 60_000));
      const sky = laneLookBuffer();
      const dial = clock.sample(0, sky);
      assert.ok(Math.abs(dial - civilMinutes - delta) < 1 / 60, 'the dial starts at the real civil time in Valls');
      return sky;
    });
  }

  const [dawn, morning] = around('2026-06-21T04:22:00Z', 6 * 60 + 22);
  assert.ok(dawn.sun[0] < 0 && dawn.sun[1] < morning.sun[1], 'the sun rises on the left');
  assert.ok(dawn.lamps > 0 && morning.lamps === 0, 'the street lights go out at the real sunrise');

  const [evening, dusk] = around('2026-12-21T15:59:00Z', 16 * 60 + 59);
  assert.ok(dusk.sun[0] > 0 && evening.sun[1] > dusk.sun[1], 'the sun sets on the right');
  assert.ok(evening.lamps === 0 && dusk.lamps > 0, 'the street lights come on thirty minutes before the real sunset');
});

test('the 2x day/night cycle loops every 2000 m with consistent ?m0 landmarks and monotonic clock', () => {
  assert.equal(LANE_LOOP, 2000, 'full day/night loop is 2000 m');
  assert.equal(LANE_SUNSET_FROM, 350, 'sunset ramp starts at 350 m');

  const { rows } = landmarks(Date.parse('2026-06-21T12:00:00Z'));
  for (let i = 1; i < rows.length; i++) {
    assert.ok(rows[i][0] > rows[i - 1][0], 'landmark metres increase strictly');
    assert.ok(rows[i][1] > rows[i - 1][1], 'landmark solar minutes increase strictly');
  }
  assert.equal(rows.at(-1)[0], LANE_LOOP);

  const day = lookAt(0), dusk = lookAt(600), blue = lookAt(700), night = lookAt(1000), dawn = lookAt(1525), sunrise = lookAt(1650);
  assert.equal(day.lamps, 0, 'm0=0 is day with lamps off');
  assert.equal(dusk.lamps, 0, 'm0=600 is sunset (posta) before lamps light');
  assert.equal(blue.lamps, 1, 'm0=700 is blue hour (blava) with lamps full on');
  assert.equal(night.stars, 1, 'm0=1000 is full night with stars');
  assert.equal(night.lamps, 1, 'm0=1000 has lamps and lanterns full on');
  assert.equal(dawn.lamps, 1, 'm0=1525 is dawn (alba) with lamps still on');
  assert.equal(sunrise.lamps, 0, 'm0=1650 is sunrise (sortida) with lamps off');

  // Advancing by LANE_LOOP (2000 m) completes one full solar day and returns to the same civil minute.
  const clock = createLaneTime(new Date('2026-06-21T10:00:00Z'));
  const a = laneLookBuffer(), b = laneLookBuffer();
  const m0 = clock.sample(0, a), m1 = clock.sample(LANE_LOOP, b);
  assert.ok(Math.abs(m0 - m1) < 1e-6, '2000 m wraps back to the same civil minute');
  assert.ok(Math.abs(a.sun[1] - b.sun[1]) < 1e-6, '2000 m wraps back to the same sun height');

  // Warmup shot (absolute 675 m) hits dusk/blue-hour blend with both afterglow and lamps/stars active.
  const warm = laneLookBuffer();
  clock.sample(675, warm, true);
  assert.ok(warm.lamps > 0.5 && warm.stars > 0 && warm.flood > 0 && warm.moonO > 0 && warm.sunGlow.r > 0.1,
    'boot warmup at 675 m exercises lamps, stars, floodlights, moon and afterglow');
});
