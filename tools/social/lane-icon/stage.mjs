// A paused Lane run on a capture page, with window.stageIcon(opts) to set its stage and camera (options: game.mjs's header).
// Used by game.mjs (icon, link previews) and tools/social/lane-campanar/all.mjs (the menu's card and hero).
export async function stagedLane(page, base, m0 = 1000) {
  // Only this capture page receives the staging code, after Vite serves Lane's module.
  await page.route('**/src/jocs/games/lane/main.js*', async route => {
    const response = await route.fetch();
    await route.fulfill({ response, body: await response.text() + `
      window.stageIcon = ({ things = [], cam, look, fov, town, roll = 0, moon = true, face = 0, px = 0, bou, view }) => {
        mode = 'paused';
        world.advance(roll, 0); // a few metres further on: where the lane dashes fall
        if (town) world.fitTown(...town);
        world.near(run.metres, 0, clock);
        road.clear();
        const end = clock + 29 / 30, random = Math.random;
        for (const t of things) {
          // sway: the dancing giants' phase (gegants.js k) chosen so the last frame finds them square to the road
          if (t.k !== undefined) {
            const phase = (((Math.PI * Math.ceil((end * 1.5 + t.k) / Math.PI) - t.k) / 1.5 - end) % (2 * Math.PI / 1.5) + 2 * Math.PI / 1.5) % (2 * Math.PI / 1.5);
            Math.random = () => phase / 9;
          }
          road.show({ ...t, d: PLAYER_AT + t.d });
          Math.random = random;
        }
        for (let i = 0; i < 30; i++) road.place(clock + i / 30); // the lanterns settle on their cords
        player.position.x = px;
        player.rotation.y = face; // face: turns the Mulassa (rad; Math.PI = towards the camera's side of the road)
        // moon: false leaves the night sky with only its stars (sky.js places the moon's disc at z -212)
        for (const o of scene.children) if (o.isMesh && o.position.z === -212) o.visible = moon;
        if (bou) { // a second runner switched to the Bou; its tick sets its size and stance
          const r = createRunners(), b = new THREE.Group();
          r.turn(0);
          if (r.voice !== 'bou') r.turn(1);
          r.tick(clock, 0, 0, 0);
          b.add(r.g, shadow(.6, 1.1));
          onDrum(b, bou[0], PLAYER_AT + (bou[2] ?? 0));
          b.rotation.y = bou[1];
          scene.add(b);
        }
        if (view) {
          const [ext, cx, yOff] = view;
          camera.setViewOffset(innerWidth, innerHeight, innerWidth * (.5 - cx * ext), innerHeight * yOff, innerWidth * ext, innerHeight * ext);
        } else {
          camera.clearViewOffset();
          camera.fov = fov;
          camera.aspect = innerWidth / innerHeight;
          camera.position.set(...cam);
          camera.lookAt(...look);
          camera.updateProjectionMatrix();
        }
        renderer.render(scene, camera);
      };` });
  });
  await page.goto(base + '/jocs/lane/?mute&m0=' + m0);
  await page.waitForSelector('html.ready');
  for (const id of ['tap-start', 'play']) {
    await page.waitForSelector('#' + id, { state: 'visible' });
    await page.locator('#' + id).click({ force: true });
  }
  await page.waitForFunction(() => Number(document.querySelector('#dist-n')?.textContent) >= 23);
}

// The link previews' art (tools/social/og/lane-run*.jpg, approved 2 Dec 2026): the Mulassa side-on in the left lane and the
// Bou turned to the camera in the right one, facing the Gegants, the campanar sunk until its cross clears the lettering
const GEGANTS = [{ kind: 'gegant', lane: 0, wide: true, d: 4.4, k: 0 }, { kind: 'geganta', lane: 1, wide: true, d: 4.4, k: 1 }];
export const OG_SHOTS = {
  wide: { things: GEGANTS, roll: 4, moon: false, face: 4.71, size: [1200, 630], px: -2.3, bou: [2.5, 2.2, 1.3],
    cam: [0, 2.3, 5.2], look: [0, 2.5, -3], fov: 55, town: [15, .92] },
  square: { things: GEGANTS, roll: 4, moon: false, face: 4.71, size: [1200, 1200], px: -1.75, bou: [2, 2.2, .3],
    cam: [0, 1.9, 5.6], look: [0, 2.15, -3], fov: 62, town: [12, 1] },
};
