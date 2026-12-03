import { readdir, readFile, rm, stat } from 'node:fs/promises';
import { resolve, relative, sep } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { UNRELEASED_IDS } from '../../src/figures/index.js';
import { LEVELS } from '../../src/jocs/games/memory/figures.js';

const OMIT = new Set(['music/mulassa-taiko.wav', 'music/mulassa-taiko.mid', 'music/drac-taiko.mid', '.DS_Store']);
// A root 404 disables Pages' SPA fallback: unknown URLs must not serve the game with HTTP 200.
const REQUIRED = ['index.html', '404.html', '_headers', 'favicon.ico', 'favicon.svg', 'favicon-32.png',
  'apple-touch-icon.png', 'icon-512.png', 'manifest.webmanifest', 'og.jpg', 'og-jocs.jpg', 'og-pop.jpg', 'og-lane.jpg', 'og-memory.jpg', // index.html's, jocs/'s, pop/'s, jocs/lane/'s and jocs/memory/'s og:image / twitter:image (tools/social/og/build.py)
  'news-lane.jpg', 'news-memory.jpg', // Novetats posters (tools/social/og/build.py)
  'og-1x1.jpg', 'og-jocs-1x1.jpg', 'og-pop-1x1.jpg', 'og-lane-1x1.jpg', 'og-memory-1x1.jpg', // their square twins, in each page's JSON-LD image (Google's thumbnail)
  'share/mulassa-valls.jpg', 'share/drac-valls.jpg', // the share card's fixed photos (share-card.js loadPhoto)
  'sfx/applause.mp3', // the crowd's applause (platform/audio.js loadApplause; tools/music/build_applause.mjs)
  'pop.webmanifest', 'pop-icon-180.png', 'pop-icon-512.png', 'jocs.webmanifest', 'jocs-icon-180.png', 'jocs-icon-512.png', 'lane.webmanifest', 'lane-icon-180.png', 'lane-icon-512.png',
  'memory.webmanifest', 'memory-icon-180.png', 'memory-icon-512.png'];

// Reject unexpected public files rather than accidentally publishing sources or server code.
export async function preparePages(directory, song) {
  const root = resolve(directory);
  const files = [];
  async function walk(folder) {
    for (const entry of await readdir(folder, { withFileTypes: true })) {
      const path = resolve(folder, entry.name);
      const name = relative(root, path).split(sep).join('/');
      if (entry.isSymbolicLink()) throw new Error(`Symlink in deployment: ${name}`);
      if (entry.isDirectory()) await walk(path);
      else if (entry.isFile()) files.push(name);
      else throw new Error(`Unsupported deployment entry: ${name}`);
    }
  }
  await walk(root);
  const songs = Array.isArray(song) ? song : [song];
  const audio = songs.flatMap(s => [s.audio, ...(s.ambient === undefined ? [] : [s.ambient]), ...(s.legacyAudio === undefined ? [] : [s.legacyAudio])]).map(url => {
    if (typeof url !== 'string' || !/^music\/[\w-]+\.mp3\?v=[a-f0-9]+$/.test(url)) {
      throw new Error('Expected local content-versioned MP3 URL');
    }
    return url.split('?')[0];
  });
  const memoryCards = files.includes('jocs/memory/index.html')
    ? ['jocs/memory/cards/back.svg', 'jocs/memory/cards/table.jpg', ...new Set(LEVELS.flatMap(l => l.figures.map(f => `jocs/memory/cards/${f.id}.jpg`)))]
    : [];
  const required = [...REQUIRED, ...audio, ...memoryCards];
  for (const name of required) {
    if (!files.includes(name)) throw new Error(`Missing deployment file: ${name}`);
  }
  const deploy = files.filter(name => !OMIT.has(name));
  // a QA build (vite.config.js: `-qa` stamp) opens every debug flag on any host: never deployed
  if (files.includes('version.json') && /-qa$/.test(JSON.parse(await readFile(resolve(root, 'version.json'), 'utf8')).build ?? '')) throw new Error('A QA build (-qa stamp) must never be deployed');
  if (!deploy.some(name => /^assets\/[\w-]+\.js$/.test(name))) throw new Error('Missing built JavaScript');
  if (deploy.length > 20_000) throw new Error('Pages Free file count exceeded');
  for (const name of deploy) {
    const allowed = required.includes(name)
      || /^assets\/[\w-]+\.(js|css)$/.test(name)
      || /^assets\/[\w-]+\.mp3$/.test(name) // a home's music, imported by its page (Pop's and the games selector's: menu-music.js)
      || /^assets\/clouds-night-[\w-]+\.png$/.test(name) // Lane's night cloud atlas (src/jocs/games/lane/clouds.js)
      || /^fonts\/[\w-]+\.(woff2?|txt)$/.test(name)
      || /^(captures\/[\w-]+\.jpg|videos\/[\w-]+\.(mp4|jpg))$/.test(name) // /projecte/'s screenshots
      || /^[a-z]{2,3}(?:-[A-Za-z]{2,4})?\/projecte\/index\.(html|md)$/.test(name) // /<lang>/projecte/ from tools/deploy/seo-content/<lang>.json
      || /^photo-icons\/[\w-]+\.webp$/.test(name) // free play's drawn move buttons (src/ui/photo-icons.js)
      || /^escuts\/[\w-]+\.[0-9a-f]{8}\.\d+\.png$/.test(name) // the selector pills' arms (src/ui/escuts.js, tools/ui/build-escuts.mjs)
      || /^jocs\/[\w-]+\/index\.html$/.test(name) // docs/jocs/README.md: one page per mini-game
      || name === 'pop/index.html' // mulassa.cat/pop: Mulassa Pop
      || name === 'jocs/index.html' // mulassa.cat/jocs: a short link to the games picker
      || /^jocs\/[\w-]+\/(cards|hero)\/[\w-]+\.(jpg|svg|png|webp)$/.test(name) // a mini-game's own pictures; the games menu's cards and wide heroes
      || /^jocs\/menu\/video\/[\w-]+\.(mp4|jpg)$/.test(name) // the games menu's hero clips and their first frames (src/jocs/menu/hero-video.js)
      || name === 'campanar-valls.svg' // Configuració «Sobre el joc»
      || name === 'version.json' // vite.config.js buildStamp: the woken app's update check
      || name === 'uaf-logo.jpg' // /projecte/'s credits: the Unió Anelles de la Flama logo
      || name === 'share/bou-tradicional-valls.jpg' // the Bou's share photo, once it is released
      || ['robots.txt', 'sitemap.xml', 'llms.txt', 'index.md', 'projecte/index.html', 'projecte/index.md'].includes(name); // tools/deploy/seo-pages.mjs + public/
    if (!allowed) throw new Error(`Unexpected deployment file: ${name}`);
    if ((await stat(resolve(root, name))).size > 25 * 1024 * 1024) {
      throw new Error(`Pages file size exceeded: ${name}`);
    }
  }
  // Only build output is trimmed; generated source music stays intact.
  for (const name of files.filter(name => OMIT.has(name))) await rm(resolve(root, name));
  return deploy;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const dist = fileURLToPath(new URL('../../dist', import.meta.url));
  const read = async name => JSON.parse(await readFile(new URL(`../../src/${name}`, import.meta.url), 'utf8'));
  const songs = [await read('song-mulassa.json'), await read('song-drac.json')];
  // an unreleased figure (src/figures/index.js) ships neither its song's audio nor its textures nor its share photo
  if (UNRELEASED_IDS.has('bou-tradicional-valls')) {
    for (const name of [(await read('song-bou.json')).audio.split('?')[0], 'share/bou-tradicional-valls.jpg']) await rm(resolve(dist, name), { force: true });
  } else songs.push(await read('song-bou.json'));
  const files = await preparePages(dist, songs);
  console.log(`Pages static artifact ready: ${files.length} files; no Functions or Workers.`);
}
