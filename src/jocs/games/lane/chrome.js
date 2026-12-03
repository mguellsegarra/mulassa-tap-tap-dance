// Syncs iPhone Safari edge strips (.edge-*, .sheet-edge, .home-cover), page background and theme-color with Lane's
// time-of-day sky and road colours. Zero per-frame allocations; DOM writes are throttled during runs.
import { Color } from 'three';
import { R } from './rules.js';
import { SKY_ROWS, SKY_STOPS, SKY_Z } from './sky.js';
import { watchDim } from './input.js';

const CAM_Y = 5.2, CAM_Z = 8.8, LOOK_Y = 1.1, LOOK_Z = -10;
const PITCH = Math.atan2(LOOK_Y - CAM_Y, CAM_Z - LOOK_Z);
const SKY_DIST = CAM_Z - SKY_Z;
const DIR_LEN = Math.hypot(6, 14, 8), DIR_Y = 14 / DIR_LEN, DIR_Z = 8 / DIR_LEN;
const ASPHALT = new Color('#8d8680'), LAMP_AMBER = new Color('#ffc36e');
const LAMP_MEAN = 0.88; // mean streetlamp spill on the near road: matches lit asphalt without pulsing as lamps pass
const DIM_R = 0x12, DIM_G = 0x0d, DIM_B = 0x09, DIM_A = 0xb3 / 255; // #120d09b3 (style.css & sheets.css .sheet-dim)
const ROTATE_BG = '#262a33'; // --page-edge (#rotate)
const COLOR_STEP = 6; // minimum sRGB channel change (0..255) before writing DOM during a run
const MIN_MS = 250; // minimum interval (ms) between non-forced DOM writes during a run (halved for the 2x day/night cycle)

const linearToByte = v => {
  const c = v <= 0 ? 0 : v >= 1 ? 1 : v;
  return Math.round((c <= 0.0031308 ? c * 12.92 : 1.055 * (c ** (1 / 2.4)) - 0.055) * 255);
};
const dimByte = (c, d) => Math.round(d * DIM_A + c * (1 - DIM_A));
const hex2 = n => (n < 16 ? '0' : '') + n.toString(16);
const toHex = (r, g, b) => `#${hex2(r)}${hex2(g)}${hex2(b)}`;

export function createLaneChrome(dimIds) {
  const root = document.documentElement;
  const meta = document.querySelector('meta[name="theme-color"]');
  let isReady = root.classList.contains('ready'), coverDim = false, sheetDim = false;
  let wrongOrient = document.body.classList.contains('wrong-orient');
  let lastPalette = null, lastFov = 68, hemiW = 0.999, dotNL = 0.84;
  let lastTr = -1, lastTg = -1, lastTb = -1, lastBr = -1, lastBg = -1, lastBb = -1;
  let topHex = '#8fd0f5', dimTopHex = '#37474f', lastMeta = meta?.content ?? '', lastWrite = -Infinity;

  function updateGeometry(fovDeg) {
    lastFov = fovDeg;
    const ang = PITCH - (fovDeg * Math.PI) / 360;
    const dy = Math.sin(ang), dz = -Math.cos(ang), oy = CAM_Y + R, oz = CAM_Z;
    const b = 2 * (oy * dy + oz * dz), c = oy * oy + oz * oz - R * R;
    const t = (-b - Math.sqrt(Math.max(0, b * b - 4 * c))) / 2;
    const py = oy + t * dy, pz = oz + t * dz, inv = 1 / Math.hypot(py, pz);
    const ny = py * inv, nz = pz * inv;
    hemiW = 0.5 * ny + 0.5;
    dotNL = Math.max(0, ny * DIR_Y + nz * DIR_Z);
  }
  updateGeometry(lastFov);

  function syncMeta() {
    if (!isReady || !meta) return;
    const next = wrongOrient ? ROTATE_BG : (coverDim || sheetDim) ? dimTopHex : topHex;
    if (next !== lastMeta) meta.content = lastMeta = next;
  }

  function sync(palette, fovDeg = lastFov, force = false) {
    lastPalette = palette;
    if (Math.abs(fovDeg - lastFov) > 0.25) updateGeometry(fovDeg);

    // Top edge: exact sky strip colour at the top of the viewport (sky.js vertex linear lerp + sRGB)
    const yTop = CAM_Y + SKY_DIST * Math.tan(PITCH + (lastFov * Math.PI) / 360);
    let i = 0;
    while (i < SKY_ROWS.length - 2 && yTop >= SKY_ROWS[i + 1]) i++;
    const f = Math.min(1, Math.max(0, (yTop - SKY_ROWS[i]) / (SKY_ROWS[i + 1] - SKY_ROWS[i])));
    const a = palette.sky[SKY_STOPS[i]], b = palette.sky[SKY_STOPS[i + 1]];
    const tr = linearToByte(a.r + (b.r - a.r) * f);
    const tg = linearToByte(a.g + (b.g - a.g) * f);
    const tb = linearToByte(a.b + (b.b - a.b) * f);

    // Bottom edge: lit road asphalt at the foot of the viewport (MeshLambertMaterial + mean streetlamp spill)
    const hg = palette.hemiGround, hs = palette.hemiSky, dr = palette.dir, lp = LAMP_MEAN * palette.lamps;
    const lr = (hg.r + (hs.r - hg.r) * hemiW) * palette.hemi + dr.r * palette.dirI * dotNL + LAMP_AMBER.r * lp;
    const lg = (hg.g + (hs.g - hg.g) * hemiW) * palette.hemi + dr.g * palette.dirI * dotNL + LAMP_AMBER.g * lp;
    const lb = (hg.b + (hs.b - hg.b) * hemiW) * palette.hemi + dr.b * palette.dirI * dotNL + LAMP_AMBER.b * lp;
    const br = linearToByte(ASPHALT.r * palette.road.r * lr);
    const bg = linearToByte(ASPHALT.g * palette.road.g * lg);
    const bb = linearToByte(ASPHALT.b * palette.road.b * lb);

    const delta = lastTr < 0 ? 255 : Math.max(
      Math.abs(tr - lastTr), Math.abs(tg - lastTg), Math.abs(tb - lastTb),
      Math.abs(br - lastBr), Math.abs(bg - lastBg), Math.abs(bb - lastBb),
    );
    if (!force && delta < COLOR_STEP) return;
    const now = performance.now();
    if (!force && now - lastWrite < MIN_MS) return;
    if (delta === 0) return;

    lastTr = tr; lastTg = tg; lastTb = tb; lastBr = br; lastBg = bg; lastBb = bb;
    lastWrite = now;
    topHex = toHex(tr, tg, tb);
    const botHex = toHex(br, bg, bb);
    dimTopHex = toHex(dimByte(tr, DIM_R), dimByte(tg, DIM_G), dimByte(tb, DIM_B));
    const dimBotHex = toHex(dimByte(br, DIM_R), dimByte(bg, DIM_G), dimByte(bb, DIM_B));
    const s = root.style;
    s.setProperty('--edge-top', topHex);
    s.setProperty('--edge-bottom', botHex);
    s.setProperty('--edge-dim-top', dimTopHex);
    s.setProperty('--edge-dim-bottom', dimBotHex);
    syncMeta();
  }

  watchDim(dimIds, dimmed => { coverDim = dimmed; syncMeta(); });
  new MutationObserver(() => {
    const open = !!document.querySelector('dialog.sheet[open]');
    if (open === sheetDim) return;
    sheetDim = open;
    root.toggleAttribute('data-sheet-dim', open);
    syncMeta();
  }).observe(document.body, { subtree: true, attributeFilter: ['open'] });
  new MutationObserver(() => {
    const wrong = document.body.classList.contains('wrong-orient');
    if (wrong === wrongOrient) return;
    wrongOrient = wrong;
    syncMeta();
  }).observe(document.body, { attributes: true, attributeFilter: ['class'] });

  if (!isReady) {
    const readyObs = new MutationObserver(() => {
      if (!root.classList.contains('ready')) return;
      isReady = true;
      readyObs.disconnect();
      syncMeta();
    });
    readyObs.observe(root, { attributes: true, attributeFilter: ['class'] });
  }

  return {
    sync,
    resize(fovDeg) { if (lastPalette) sync(lastPalette, fovDeg, true); else updateGeometry(fovDeg); },
  };
}
