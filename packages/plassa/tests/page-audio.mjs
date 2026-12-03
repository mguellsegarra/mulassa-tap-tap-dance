// The games' audio through the page's life (packages/plassa/src/page-audio.js): nothing reported before the first tap, a
// frozen clock stopped and woken by the next tap (or left to the run's pause), leaving pauses the run and fades out,
// a sound a tap can't bring back is reported (iOS waiting for that tap is not), a resume refused inside a tap is, and iOS's session follows what should sound.
import assert from 'node:assert/strict';

const timers = [];
globalThis.setTimeout = (f, ms) => { timers.push({ f, ms }); return timers.length; };
globalThis.clearTimeout = id => { if (timers[id - 1]) timers[id - 1].f = null; };
const fire = () => { for (const t of timers.splice(0).filter(x => x.f)) t.f(); };
const flush = () => new Promise(r => setImmediate(r));
let focused = true;
globalThis.document = Object.assign(new EventTarget(), { hidden: false, hasFocus: () => focused });
const win = new EventTarget();
globalThis.addEventListener = win.addEventListener.bind(win);
globalThis.matchMedia = () => ({ matches: true });
const session = { type: 'auto' };
Object.defineProperty(globalThis, 'navigator', { value: { audioSession: session, userActivation: { isActive: true } }, configurable: true });

const { errors } = await import('../src/errors.js');
const reports = [];
errors.report = kind => reports.push(kind);
const { createPageAudio } = await import('../src/page-audio.js');

const ctx = {
  state: 'suspended', currentTime: 0, destination: {}, sampleRate: 48000,
  resume() { this.state = 'running'; return Promise.resolve(); },
  suspend() { this.state = 'suspended'; return Promise.resolve(); },
  createBuffer: () => ({}), createBufferSource: () => ({ connect() {}, start() {} }),
};
const out = { gain: { value: 1, cancelScheduledValues() {}, setTargetAtTime(v) { this.value = v; } } };
let hearing = true, inRun = false;
const log = [];
const life = createPageAudio(ctx, out, { hearing: () => hearing, stall: () => inRun && log.push('pause') > 0 });

// before the first tap a refused context is not a stall
for (let t = 0; t <= 3000; t += 500) life.watch(t);
assert.deepEqual(reports, [], 'no report before the page was ever tapped');

life.gesture();
assert.equal(ctx.state, 'running', 'the first tap wakes it');
assert.equal(session.type, 'playback', 'something sounds: the playback session');

// running with its clock standing still (AirPods dropping out), on the home: stopped, the next tap wakes it, nothing reported
for (let t = 4000; t <= 5200; t += 400) life.watch(t);
fire();
assert.deepEqual(reports, [], 'not reported yet: the next tap may fix it');
assert.equal(ctx.state, 'suspended', 'stopped, so a tap can restart it');
life.gesture();
assert.equal(ctx.state, 'running', 'the next tap wakes it');
ctx.currentTime += 1; fire();
assert.deepEqual(reports, [], 'the tap brought it back: nothing reported');
life.gesture(); // the tap after it finds it running: back for good (as mulassa.cat's audio-resume.js)

// in a run the game handles it (its pause), nothing is reported
inRun = true;
for (let t = 6000; t <= 7600; t += 400) life.watch(t); // the first frame sees the clock that moved above
assert.deepEqual([log.splice(0), reports], [['pause'], []], 'a run pauses instead');

// leaving the page: a fade, the context stops; 'auto' while hidden
document.hidden = true;
document.dispatchEvent(new Event('visibilitychange'));
assert.equal(out.gain.value, 0, 'faded out');
fire();
assert.deepEqual([ctx.state, session.type], ['suspended', 'auto']);

// back, something should sound, iOS keeps it stopped: reported only when a tap can't wake it
inRun = false;
ctx.resume = function () { return Promise.resolve(); }; // refused without a tap
document.hidden = false;
document.dispatchEvent(new Event('visibilitychange'));
await flush();
fire();
assert.deepEqual(reports, [], 'stopped until a tap: iOS\'s rule, not reported');
life.gesture(); fire(); // the tap's resume refused too
assert.deepEqual(reports.splice(0), ['audio-not-back'], 'a sound a tap can\'t bring back is reported');
ctx.resume = function () { this.state = 'running'; return Promise.resolve(); };
life.gesture();
assert.equal(ctx.state, 'running');

// nothing should sound (music off): iOS's ambient session, and a tap never starts the context (it would pause Spotify)
hearing = false;
life.hush(); fire();
life.gesture();
assert.deepEqual([ctx.state, session.type], ['suspended', 'ambient'], 'a silent page stays stopped on iOS');
console.log('page audio: no report before a tap, frozen clock stopped and woken, run pauses, leave fades, not-back reported, iOS session ok');

// Autoplay let the context run before any tap (Chrome after the tap that led here): the first tap is the audible one, so
// a clock that then stands still is caught (woke was only ever set by wake(), which never ran: the watch stayed off)
{
  const ctx2 = { ...ctx, state: 'running', currentTime: 5 }, life2 = createPageAudio(ctx2, out, { hearing: () => true });
  for (let t = 0; t <= 3000; t += 500) life2.watch(t);
  assert.deepEqual(reports, [], 'before any tap: nothing reported');
  life2.gesture();
  for (let t = 4000; t <= 5200; t += 400) life2.watch(t);
  fire();
  life2.gesture(); fire(); // the tap restarts it, its clock still frozen
  assert.deepEqual(reports.splice(0), ['menu-audio-stalled'], 'an already running context\'s frozen clock is caught after the first tap');
}
console.log('page audio: the first tap counts on a context autoplay already let run ok');

// resume() refused: inside a tap it is reported, without one (back from another app) it is iOS's rule
{
  const ctx3 = { ...ctx, state: 'suspended', resume: () => Promise.reject(new DOMException('no', 'NotAllowedError')) };
  const life3 = createPageAudio(ctx3, out, { hearing: () => true });
  navigator.userActivation.isActive = false; life3.resume(); await flush();
  assert.deepEqual(reports, [], 'refused without a tap: not reported');
  navigator.userActivation.isActive = true; life3.resume(); await flush();
  assert.deepEqual(reports.splice(0), ['audio-resume-failed'], 'refused inside a tap: reported');
}
console.log('page audio: a refused resume reported only inside a tap ok');

// window blur with document.hasFocus() still true (iOS Safari Control Centre) hushes audio;
// AudioContext 'interrupted' statechange pauses an active run immediately without waiting STALL_MS.
{
  const ctx4 = Object.assign(new EventTarget(), {
    state: 'running', currentTime: 1, destination: {}, sampleRate: 48000,
    resume() { this.state = 'running'; return Promise.resolve(); },
    suspend() { this.state = 'suspended'; return Promise.resolve(); },
    createBuffer: () => ({}), createBufferSource: () => ({ connect() {}, start() {} }),
  });
  const out4 = { gain: { value: 1, cancelScheduledValues() {}, setTargetAtTime(v) { this.value = v; } } };
  let paused = 0;
  const life4 = createPageAudio(ctx4, out4, { hearing: () => true, stall: () => (++paused, true) });
  life4.gesture();
  focused = true;
  document.hidden = false;
  win.dispatchEvent(new Event('blur'));
  assert.equal(out4.gain.value, 0, 'window blur fades out even when hasFocus() is still true');
  fire();
  assert.equal(ctx4.state, 'suspended', 'window blur suspends the context');
  ctx4.state = 'running';
  ctx4.state = 'interrupted';
  ctx4.dispatchEvent(new Event('statechange'));
  assert.equal(paused, 1, 'interrupted AudioContext pauses a run immediately');
}
console.log('page audio: window blur with hasFocus() and iOS interrupted statechange ok');

// iOS, a run left by a window blur with hasFocus() still true: the run pauses and the sound fades; the session's interruption
// ends on its own and brings the context back `running` (the 80 ms suspend did not stick), its gain still at 0. «Continua»'s
// tap must bring the sound back: the game is running again before wake() (a paused run is not hearing(): silent on iOS),
// and any later tap on a running, hushed context restores the gain too.
for (const stuck of [false, true]) {
  const ctx5 = Object.assign(new EventTarget(), {
    state: 'running', currentTime: 1, destination: {}, sampleRate: 48000, resumed: 0,
    resume() { this.resumed++; this.inTap = navigator.userActivation.isActive; this.state = 'running'; return Promise.resolve(); },
    suspend() { if (stuck || this.state !== 'interrupted') this.state = 'suspended'; return Promise.resolve(); },
    createBuffer: () => ({}), createBufferSource: () => ({ connect() {}, start() {} }),
  });
  const out5 = { gain: { value: 1, cancelScheduledValues() {}, setTargetAtTime(v) { this.value = v; } } };
  let mode = 'run';
  const life5 = createPageAudio(ctx5, out5, { hearing: () => mode === 'run', stall: () => mode === 'run' && (mode = 'paused', true) });
  life5.gesture();
  focused = true; document.hidden = false;
  win.dispatchEvent(new Event('blur'));
  mode = 'paused'; // page-leave.js's pause
  ctx5.state = 'interrupted'; ctx5.dispatchEvent(new Event('statechange'));
  fire();
  assert.equal(out5.gain.value, 0, 'leaving hushes');
  if (!stuck) ctx5.state = 'running'; // iOS ends the interruption on its own
  life5.gesture(); // Continua's touchend, still paused: nothing should sound yet
  mode = 'run'; life5.wake(); // Continua's click (Lane's resume): running first, then wake inside the tap
  assert.deepEqual([ctx5.state, out5.gain.value], ['running', 1], `Continua brings the sound back (${stuck ? 'suspended' : 'running'} context)`);
  if (stuck) assert.deepEqual([ctx5.resumed, ctx5.inTap], [1, true], 'a suspended context is resumed inside Continua\'s tap');
  win.dispatchEvent(new Event('blur')); mode = 'paused'; fire();
  ctx5.state = 'running'; mode = 'run';
  life5.gesture(); // a tap on a running, hushed context (a game that resumed without wake())
  assert.equal(out5.gain.value, 1, 'a tap restores the gain of a context iOS brought back running');
}
console.log('page audio: Continua after a blur, an interruption and a hush brings the sound back ok');

// back with the sound stopped, and the tap that should wake it is «Surt» with the music off: the page went silent, so the
// sound not coming back is no fault (audio-wake.js's confirm, as checkBack)
{
  const ctx6 = { ...ctx, state: 'running', currentTime: 1, resume() { return Promise.resolve(); } }; // refused without a tap
  let on6 = true;
  const life6 = createPageAudio(ctx6, out, { hearing: () => on6 });
  life6.gesture();
  document.hidden = true; document.dispatchEvent(new Event('visibilitychange')); fire();
  document.hidden = false; document.dispatchEvent(new Event('visibilitychange')); await flush(); fire();
  on6 = false; life6.gesture(); fire();
  assert.deepEqual(reports, [], 'a tap that leaves the page silent reports no lost sound');
}
console.log('page audio: a silent page reports no audio-not-back ok');
