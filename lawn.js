/* 大草皮上會動的東西：飄動的國旗、盤旋的鴿子。
   都在顯示晶片上變形，主程式每張畫面只更新幾個數字。太陽陰影不跟著動（整個場景的陰影是固定的）。
   鴿子模型：Low poly 3D Pigeon，作者 mujtaba-io，OpenGameArt，CC0（免標註）。顏色是自己加的。birds.json 由 tools/pack_birds.py 產生。 */
import * as THREE from 'three';
const uT = { value: 0 }, uOn = { value: 1 };
export const still = off => { uOn.value = off ? 0 : 1; };   // 旗子靜止時和原本的模型完全一樣

/* ---------- 國旗 ---------- */
export const CLOTH = /^(ar_flag_red|ar_flag_blue|sp_line_white)$/;   // art_flag.json 裡屬於旗面的材質
const POLE = 516.40, LONG = 2.51;
// 旗面原本只有幾十個點，切細才彎得順
export function finer(geo, max = .16) {
  const g = geo.index ? geo.toNonIndexed() : geo, names = Object.keys(g.attributes); let tris = [];
  for (let i = 0; i < g.attributes.position.count; i += 3) tris.push([0, 1, 2].map(k => names.map(n => { const a = g.attributes[n]; return Array.from({ length: a.itemSize }, (_, c) => a.getComponent(i + k, c)); })));
  const P = names.indexOf('position'), len = (a, b) => Math.hypot(...a[P].map((v, c) => v - b[P][c])), mid = (a, b) => a.map((v, n) => v.map((w, c) => (w + b[n][c]) / 2)), done = [];
  while (tris.length) { const t = tris.pop(), e = [0, 1, 2].map(k => len(t[k], t[(k + 1) % 3])), k = e.indexOf(Math.max(...e)); if (e[k] <= max) { done.push(t); continue; } const a = t[k], b = t[(k + 1) % 3], c = t[(k + 2) % 3], m = mid(a, b); tris.push([a, m, c], [m, b, c]); }
  const out = new THREE.BufferGeometry(); names.forEach((n, i) => out.setAttribute(n, new THREE.Float32BufferAttribute(done.flat().flatMap(v => v[i]), g.attributes[n].itemSize))); return out;
}
export function wave(mat) {
  const old = mat.onBeforeCompile, key = mat.customProgramCacheKey();
  mat.onBeforeCompile = (sh, r) => { old?.call(mat, sh, r); sh.uniforms.uFlagT = uT; sh.uniforms.uFlagOn = uOn;
    sh.vertexShader = `uniform float uFlagT, uFlagOn;
      float flagZ(vec2 p){ float d = max(0., p.x - ${POLE.toFixed(2)}), s = min(1., d / ${LONG}); float a = .25 * pow(s, .85) * (1. + .3 * sin(uFlagT * .7)); return uFlagOn * a * (sin(3.1 * d - 5.4 * uFlagT + .55 * p.y) + .32 * sin(6.7 * d - 8.3 * uFlagT - .9 * p.y)); }
      ` + sh.vertexShader.replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
      { float z0 = flagZ(position.xy); objectNormal = normalize(vec3(objectNormal.xy - vec2(flagZ(position.xy + vec2(.02, 0.)) - z0, flagZ(position.xy + vec2(0., .02)) - z0) / .02 * objectNormal.z, objectNormal.z)); }`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      { float d = max(0., position.x - ${POLE.toFixed(2)}), s = min(1., d / ${LONG}); transformed.z += flagZ(position.xy); transformed.y += uFlagOn * s * s * (.07 * sin(2.3 * d - 4.1 * uFlagT) - .06); transformed.x -= uFlagOn * .05 * s * (1. + sin(uFlagT * 1.9)); }`); };
  mat.customProgramCacheKey = () => key + '|flag';
}

/* ---------- 鴿子 ----------
   一群沿著草皮長邊的橢圓繞圈，靠旗桿那一端飛高，從旗子上方過去。拍幾下、滑一下，轉彎時身體會側傾。
   實際大小（翅膀張開 60 公分）在遠處看不到，所以離鏡頭越遠畫得越大，最多 BIG 倍。 */
const MID = [542, -100], DIR = [.578, -.816], A = 41, B = 19, SPEED = 9.5, BIG = 4;
const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
export function makeBirds(data, count) {
  const { n, frames } = data, pos = new Int16Array(bytes(data.pos).buffer), tex = new Float32Array(n * frames * 4);
  for (let i = 0; i < n * frames; i++) for (let c = 0; c < 3; c++) tex[i * 4 + c] = pos[i * 3 + c] * data.scale;
  const T = new THREE.DataTexture(tex, n, frames, THREE.RGBAFormat, THREE.FloatType); T.needsUpdate = true;
  const g = new THREE.BufferGeometry(), glide = new Float32Array(n * 3); for (let i = 0; i < n * 3; i++) glide[i] = pos[(frames - 1) * n * 3 + i] * data.scale;
  const col = new Float32Array(bytes(data.col)).map(v => v / 255), id = new Float32Array(n).map((_, i) => i), anim = new THREE.InstancedBufferAttribute(new Float32Array(count * 2), 2); anim.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('position', new THREE.BufferAttribute(glide, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aId', new THREE.BufferAttribute(id, 1)); g.setAttribute('aAnim', anim); g.setIndex(new THREE.BufferAttribute(new Uint16Array(bytes(data.tri).buffer), 1));
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: .75, metalness: 0, side: THREE.DoubleSide });
  mat.onBeforeCompile = sh => { sh.uniforms.tPose = { value: T };
    sh.vertexShader = 'uniform highp sampler2D tPose; attribute float aId; attribute vec2 aAnim;\n' + sh.vertexShader.replace('#include <begin_vertex>', `int bi = int(aId + .5), bf = int(aAnim.x); vec3 bp = mix(texelFetch(tPose, ivec2(bi, bf), 0).xyz, texelFetch(tPose, ivec2(bi, (bf + 1) % ${frames - 1}), 0).xyz, fract(aAnim.x));
      vec3 transformed = mix(bp, texelFetch(tPose, ivec2(bi, ${frames - 1}), 0).xyz, aAnim.y);`); };
  mat.customProgramCacheKey = () => 'birds';
  const mesh = new THREE.InstancedMesh(g, mat, count); mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.frustumCulled = false; mesh.receiveShadow = false; mesh.castShadow = false;
  // 每隻的位置、步調、毛色都固定但各不相同：大多灰色，一隻偏白、一隻偏深
  const rnd = (i, k) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); }, tints = [[1, 1, 1], [.86, .88, .92], [1.1, 1.08, 1.04], [2, 1.9, 1.75], [.95, .97, 1], [.55, .56, .6], [1.05, 1, .96], [.9, .92, .95]];
  const flock = Array.from({ length: count }, (_, i) => { const second = i >= Math.ceil(count * .62); mesh.setColorAt(i, new THREE.Color(...tints[i % tints.length])); return { lag: (second ? 88 : 0) + (i % 5) * 2.6 + rnd(i, 1) * 1.6, side: (rnd(i, 2) - .5) * 9, up: (rnd(i, 3) - .5) * 4.5, rate: 4.3 + rnd(i, 4) * 1.1, a: rnd(i, 5) * 6.28, flap: rnd(i, 6) * 12, g: 0 }; });
  const M = new THREE.Matrix4(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), p = new THREE.Vector3(), q = new THREE.Vector3(), w = new THREE.Vector3(), ROUND = Math.PI * (3 * (A + B) - Math.sqrt((3 * A + B) * (A + 3 * B)));
  function at(b, t, v) { // 橢圓加上每隻自己的左右、上下晃動
    const k = (t * SPEED - b.lag) / ROUND * Math.PI * 2, c = Math.cos(k), s = Math.sin(k), r = 1 + (b.side + 2.2 * Math.sin(t * .37 + b.a)) / (A + B) * 1.6, a = A * c * r, e = B * s * r + 3 * Math.sin(t * .11);
    return v.set(MID[0] + DIR[0] * a - DIR[1] * e, 70.5 - 5.5 * c + b.up + .9 * Math.sin(t * .53 + b.a * 2), MID[1] + DIR[1] * a + DIR[0] * e); }
  let last = 0;
  return { mesh, flock, at, update(t, camera) {
    mesh.count = camera.position.distanceToSquared(p.set(MID[0], 70, MID[1])) < 700 * 700 ? count : 0; const dt = Math.min(.1, Math.max(0, t - last)); last = t; if (!mesh.count) return;
    flock.forEach((b, i) => {
      at(b, t, p); at(b, t + .12, q); at(b, t - .12, w); Z.subVectors(q, w); const climb = Z.y; Z.normalize(); w.add(q).addScaledVector(p, -2).multiplyScalar(1 / .0144);   // w = 加速度，側傾讓它看起來是轉出來的
      Y.set(w.x * .8, 9.8, w.z * .8).normalize(); X.crossVectors(Y, Z).normalize(); Y.crossVectors(Z, X);
      const rest = Math.sin(t * .8 + b.a * 3) > .55 && climb < .6 ? 1 : 0; b.g += (rest - b.g) * Math.min(1, dt * 7); b.flap = (b.flap + dt * b.rate * (frames - 1)) % (frames - 1);
      const size = THREE.MathUtils.clamp(camera.position.distanceTo(p) / 28, 1, BIG); M.makeBasis(X, Y, Z).scale(q.set(size, size, size)).setPosition(p); mesh.setMatrixAt(i, M); anim.setXY(i, b.flap, b.g);
    });
    mesh.instanceMatrix.needsUpdate = true; anim.needsUpdate = true; } };
}
export const tick = now => { uT.value = now * .001 % 36000; };
