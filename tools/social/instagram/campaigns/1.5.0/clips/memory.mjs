// Mulassa Memory's footage for the 1.5.0 stories and reel (tools/qa/record-clip.mjs): the selector clip's own game
// (tools/qa/clips/memory.mjs: the Bestiari level and its bot), filmed 9:16 at the story's size.
export { url, css, prepare } from '../../../../../qa/clips/memory.mjs';
export const seconds = 16;
export const crf = 16;
export const clips = [
  { name: 'memory', viewport: [1080, 1920] },        // full frame: the reel and the split story
  { name: 'memory-window', viewport: [1080, 822] },  // the stories' window under the title (template.html .window), as Pop's story
];
