// Play the game's sequencer against the same distance and speed as an uninterrupted run.
import { execFileSync } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

export async function renderLaneAudio(browser, directory) {
  await mkdir(directory, { recursive: true });
  const page = await browser.newPage();
  await page.goto(`http://localhost:${process.env.PORT ?? 5178}/robots.txt`);
  for (const id of ['aligot', 'bequetero']) {
    const { pcm, drop, peak } = await page.evaluate(async id => {
      const { createMusic } = await import('/src/jocs/games/lane/music.js');
      const { createBand } = await import('/src/jocs/games/lane/band.js');
      const { speedAt } = await import('/src/jocs/games/lane/rules.js');
      const { SONGS } = await import('/src/jocs/songs/index.js');
      const seconds = 65, rate = 44100;
      const ctx = new OfflineAudioContext(1, rate * seconds, rate);
      const master = ctx.createGain();
      master.gain.value = .545; // Run output gain in Lane's sound.js, before quantizing the samples.
      master.connect(ctx.destination);
      let metres = 0, drop;
      const music = createMusic(ctx, master, (context, out) => {
        const band = createBand(context, out);
        return { ...band, boom(time, ...args) {
          drop ??= { seconds: time, metres: metres + (time - ctx.currentTime) * speedAt(time) };
          band.boom(time, ...args);
        } };
      });
      music.start(SONGS[id]);
      const rendering = ctx.suspend(0);
      const buffer = ctx.startRendering();
      await rendering;
      for (let frame = 0; frame < seconds * 20; frame++) {
        const speed = speedAt(frame / 20);
        music.tick(speed, metres);
        metres += speed / 20;
        const next = frame + 1 < seconds * 20 ? ctx.suspend((frame + 1) / 20) : null;
        await ctx.resume();
        if (next) await next;
      }
      const samples = (await buffer).getChannelData(0);
      const data = new Uint8Array(samples.length * 2), view = new DataView(data.buffer);
      let peak = 0;
      for (let i = 0; i < samples.length; i++) {
        peak = Math.max(peak, Math.abs(samples[i]));
        view.setInt16(i * 2, Math.round(samples[i] * 32767), true);
      }
      if (peak >= 1 || !drop) throw Error(`${id}: peak ${peak}, festival ${JSON.stringify(drop)}`);
      let bytes = '';
      for (let i = 0; i < data.length; i += 32768) bytes += String.fromCharCode(...data.subarray(i, i + 32768));
      return { pcm: btoa(bytes), drop, peak };
    }, id);
    execFileSync('ffmpeg', ['-v','error','-y','-f','s16le','-ar','44100','-ac','1','-i','pipe:0',join(directory, id + '.flac')], { input: Buffer.from(pcm,'base64') });
    console.log(id, drop, 'peak', peak);
  }
  await page.close();
}
