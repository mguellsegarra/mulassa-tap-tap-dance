// The invitation and home controls animate over the same 10 CSS pixel blur. While they move, draw the
// road at the filter's resolution. Hand the settled menu back to CSS before the run and its HUD fade in.
import { ShaderMaterial, SRGBColorSpace, Vector2, WebGLRenderTarget } from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { warmScene, yieldBoot } from '#plassa/boot.js';

export async function createHomeRoad(renderer, scene, camera, menu, low) {
  const desktop = matchMedia('(pointer: fine)');
  const sharp = () => renderer.render(scene, camera);
  if (!desktop.matches || low) {
    menu.classList.add('native-road');
    sharp();
    return { draw: sharp, finish() {} };
  }
  const road = new WebGLRenderTarget(1, 1, { colorSpace: SRGBColorSpace });
  const across = new WebGLRenderTarget(1, 1, { depthBuffer: false });
  const pass = new FullScreenQuad(new ShaderMaterial({
    uniforms: { image: { value: null }, stepUV: { value: new Vector2() }, extent: { value: new Vector2() }, encode: { value: false } },
    depthTest: false, depthWrite: false,
    vertexShader: `uniform vec2 extent;
      varying vec2 p;
      void main() { p = uv * extent; gl_Position = vec4(position.xy, 0., 1.); }`,
    fragmentShader: `uniform sampler2D image;
      uniform vec2 stepUV;
      uniform bool encode;
      varying vec2 p;
      vec4 sampleAt(float offset) {
        vec4 c = texture2D(image, p + stepUV * offset);
        return encode ? sRGBTransferOETF(c) : c;
      }
      void main() {
        gl_FragColor = .159676 * sampleAt(0.)
          + .263348 * (sampleAt(1.440286) + sampleAt(-1.440286))
          + .122118 * (sampleAt(3.363547) + sampleAt(-3.363547))
          + .030573 * (sampleAt(5.293178) + sampleAt(-5.293178))
          + .004122 * (sampleAt(7.231475) + sampleAt(-7.231475));
      }`,
  }));
  const u = pass.material.uniforms;
  const size = new Vector2();
  let active = true, finished = false, paintPress = false;
  menu.querySelector('#play').addEventListener('pointerdown', () => { paintPress = true; });
  menu.classList.add('soft-road');
  renderer.domElement.classList.add('soft-road');
  function resize() {
    // Gaussian sigma = 2.5 texels at quarter size (10 CSS px). Each bilinear tap combines two neighbours.
    renderer.getSize(size);
    const w = Math.max(1, Math.round(size.x / 4)), h = Math.max(1, Math.round(size.y / 4));
    if (w !== road.width || h !== road.height) {
      road.setSize(w, h); across.setSize(w, h);
    }
  }
  function filter(source, x, y, encode) {
    u.image.value = source.texture;
    u.stepUV.value.set(x, y);
    u.encode.value = encode;
    pass.render(renderer);
  }
  function composite() {
    renderer.setRenderTarget(across);
    u.extent.value.set(1, 1);
    filter(road, 1 / road.width, 0, true);
    renderer.setRenderTarget(null);
    // Leave one filtered texel beyond the visible corner for the compositor's bilinear sample at its edge.
    const { width, height } = renderer.domElement, dpr = renderer.getPixelRatio();
    const w = Math.ceil(width / 4) + 1, h = Math.ceil(height / 4) + 1;
    renderer.setViewport(0, 0, w / dpr, h / dpr);
    renderer.setScissor(0, 0, w / dpr, h / dpr);
    renderer.setScissorTest(true);
    u.extent.value.set(4 * w / width, 4 * h / height);
    filter(across, 0, 1 / road.height, false);
  }
  function release() {
    active = false;
    menu.classList.remove('soft-road');
    renderer.domElement.classList.remove('soft-road');
    renderer.getSize(size);
    renderer.setViewport(0, 0, size.x, size.y);
    renderer.setScissor(0, 0, size.x, size.y);
    renderer.setScissorTest(false);
    road.dispose(); across.dispose(); pass.material.dispose(); pass.dispose();
  }
  resize();
  renderer.setRenderTarget(road);
  try { await warmScene(renderer, scene, camera); } finally { renderer.setRenderTarget(null); }
  await yieldBoot();
  composite();
  function draw() {
    if (paintPress) {
      paintPress = false;
      if (!menu.hidden) return; // let the button paint its press over the last road frame
    }
    if (active && (finished || menu.hidden || !desktop.matches)) release();
    if (!active) return sharp();
    resize();
    renderer.setRenderTarget(road);
    sharp();
    composite();
  }
  return { draw, finish() { finished = true; } };
}
