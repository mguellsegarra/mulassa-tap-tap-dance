// Mulassa Lane's footage for the 1.5.0 stories and reel (tools/qa/record-clip.mjs): the selector clip's own run
// (tools/qa/clips/lane.mjs: the dev bot, ?autoplay), filmed 9:16 at the story's size and long enough for a story.
// The HUD is hidden: the story draws its own titles over the road.
export { url, css, prepare } from '../../../../../qa/clips/lane.mjs';
export const seconds = 16;
export const crf = 16; // a master for the story export, not the selector's light clip
export const clips = [{ name: 'lane', viewport: [1080, 1920] }];
