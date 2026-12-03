import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { createLaneLamps, lightLaneBand } from '../../src/jocs/games/lane/fanals.js';

test('street lamps fade with their spill on the road and retire their posts out of sight', () => {
  const drum = new THREE.Group(), iron = new THREE.MeshLambertMaterial();
  const phase = { value: new THREE.Vector3() };
  const road = new THREE.Mesh(new THREE.CylinderGeometry(32, 32, 8), new THREE.MeshLambertMaterial());
  lightLaneBand(road, 4, 32, phase);
  const shader = { ...THREE.ShaderLib.lambert, uniforms: {} };
  road.material.onBeforeCompile(shader);
  const spill = shader.uniforms.uLaneLamps;
  assert.ok(spill, 'the asphalt receives the changing lamp intensity');
  const setLamps = createLaneLamps(drum, iron, geometry => geometry, 4, 2 * Math.PI * 32, phase);

  function visibleMeshes() {
    const meshes = [];
    drum.traverseVisible(obj => { if (obj.isMesh && obj.material.visible) meshes.push(obj); });
    return meshes;
  }
  setLamps(1, true);
  const visible = visibleMeshes();
  const posts = visible.filter(mesh => mesh.material === iron);
  const glass = visible.find(mesh => mesh.material.emissive && mesh.material !== iron)?.material;
  const bloom = visible.find(mesh => mesh.material.blending === THREE.AdditiveBlending)?.material;
  assert.ok(posts.length && glass && bloom, 'the player sees posts, lit glass and a glow at night');
  for (const colour of [glass.emissive, bloom.color, shader.uniforms.uLaneLampColor.value]) {
    assert.ok(colour.r > colour.g && colour.g > colour.b, 'the pane, glow and spill are warm');
  }

  const intensity = () => [glass.emissiveIntensity, bloom.visible ? bloom.opacity : 0, spill.value.z];
  const night = intensity();
  setLamps(0.5);
  intensity().forEach((value, i) => assert.ok(value > 0 && value < night[i], 'each light fades through dusk'));
  setLamps(0);
  assert.deepEqual(intensity(), [0, 0, 0], 'all three lights go out during the day');
  const atDawn = new Set(visibleMeshes());
  assert.ok(posts.every(post => atDawn.has(post)), 'posts in view stay standing');

  // Carry these same posts behind the drum, then back into view in daylight.
  drum.rotation.x = Math.PI;
  setLamps(0);
  drum.rotation.x = 2 * Math.PI;
  setLamps(0);
  assert.equal(visibleMeshes().filter(mesh => mesh.material === iron).length, 0, 'retired posts stay off the daytime road');
});
