// A game can uncover the scene as soon as warmScene resolves. Even a failed precompile must
// submit the first real draw before then, with the loading cover getting a paint of its own.
import assert from 'node:assert/strict';
import { warmScene } from '../src/boot.js';

const frames = [];
globalThis.requestAnimationFrame = paint => frames.push(paint);
for (const compileFails of [false, true]) {
  const calls = [];
  const scene = {}, camera = {};
  const renderer = {
    info: { programs: [{ getUniforms() { calls.push('link'); } }] },
    async compileAsync(s, c) {
      assert.equal(s, scene);
      assert.equal(c, camera);
      calls.push('compile');
      if (compileFails) throw Error('driver');
    },
    render(s, c) { assert.equal(s, scene); assert.equal(c, camera); calls.push('draw'); },
  };
  const warming = warmScene(renderer, scene, camera);
  assert.deepEqual(calls, []);
  frames.shift()();
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.deepEqual(calls, ['compile', 'link']);
  frames.shift()();
  await warming;
  assert.deepEqual(calls, ['compile', 'link', 'draw']);
  assert.equal(frames.length, 0);
}
