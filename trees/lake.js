/* 成功湖的水面：岸邊漸層和濕痕、兩層波紋、陽光閃光、倒影。其他水面（昆明湖、泳池、水池）不走這裡。
   倒影：把鏡頭對水面鏡射，另外畫一張較小的圖，只有看得到湖、而且鏡頭或場景有變時才重畫。
   那張圖用和畫面相同的色調設定（同 ao.js），不必為倒影重編所有材質；水面最後才在畫面顏色上疊倒影。 */
import * as THREE from 'three';
// 湖水的顏色和波紋強度：照成功湖照片 No. 188、355、413、417 調
const LK = { DEEP: 'vec3( .05, .063, .022 )', MID: 'vec3( .064, .075, .027 )', SHORE: 'vec3( .11, .103, .05 )', BIG: '.07', SMALL: '.1', GLINT: '.11', CLIP: .5, WOBBLE: '.8', TINT: 'vec3( .86, .9, .8 )', FRES: '1.25' };
export const LAKE = { x0: 440, x1: 673, z0: 8, z1: 210, y: 57.18 };
const inLake = (x, y, z) => Math.abs(y - LAKE.y) < .15 && x > LAKE.x0 && x < LAKE.x1 && z > LAKE.z0 && z < LAKE.z1;
// 把合併好的水面拆成 [成功湖, 其他]
export function splitLake(g) {
  const p = g.attributes.position, I = g.index.array, a = [], b = [];
  for (let i = 0; i < I.length; i += 3) (inLake((p.getX(I[i]) + p.getX(I[i + 1]) + p.getX(I[i + 2])) / 3, p.getY(I[i]), (p.getZ(I[i]) + p.getZ(I[i + 1]) + p.getZ(I[i + 2])) / 3) ? a : b).push(I[i], I[i + 1], I[i + 2]);
  const rest = g.clone(); rest.setIndex(b); const lake = g.clone(); lake.setIndex(a); return [lake, rest];
}
// 離岸距離圖（半公尺一格，水裡為正、岸上為負）：用畫布填滿湖面，再做兩次一維距離轉換
function shoreMap(g, ground) {
  const M = 8, S = 2, W = Math.ceil((LAKE.x1 - LAKE.x0 + 2 * M) * S), H = Math.ceil((LAKE.z1 - LAKE.z0 + 2 * M) * S), ox = LAKE.x0 - M, oz = LAKE.z0 - M, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const x = cv.getContext('2d', { willReadFrequently: true }), p = g.attributes.position, I = g.index.array; x.fillStyle = x.strokeStyle = '#fff'; x.lineWidth = .3; x.beginPath();
  for (let i = 0; i < I.length; i += 3) { for (let k = 0; k < 3; k++) x[k ? 'lineTo' : 'moveTo']((p.getX(I[i + k]) - ox) * S, (p.getZ(I[i + k]) - oz) * S); x.closePath(); } x.fill('nonzero'); x.stroke();
  const d = x.getImageData(0, 0, W, H).data, wet = new Uint8Array(W * H); for (let i = 0; i < wet.length; i++) wet[i] = d[i * 4 + 3] > 127 && ground((i % W + .5) / S + ox, (Math.floor(i / W) + .5) / S + oz) < LAKE.y ? 1 : 0;
  const edt = on => { const f = new Float32Array(W * H), n = Math.max(W, H), q = new Float32Array(n), v = new Int32Array(n), z = new Float32Array(n + 1), INF = 1e10; for (let i = 0; i < f.length; i++) f[i] = wet[i] === on ? INF : 0;
    const line = (o, s, m) => { for (let i = 0; i < m; i++) q[i] = f[o + i * s]; let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF; for (let i = 1; i < m; i++) { let t; do { const r = v[k]; t = (q[i] + i * i - q[r] - r * r) / (2 * i - 2 * r); } while (t <= z[k] && --k > -1); k++; v[k] = i; z[k] = t; z[k + 1] = INF; } k = 0; for (let i = 0; i < m; i++) { while (z[k + 1] < i) k++; f[o + i * s] = (i - v[k]) ** 2 + q[v[k]]; } };
    for (let i = 0; i < W; i++) line(i, W, H); for (let j = 0; j < H; j++) line(j * W, 1, W); return f; };
  const a = edt(1), b = edt(0), o = new Uint16Array(W * H); for (let i = 0; i < o.length; i++) o[i] = THREE.DataUtils.toHalfFloat((Math.sqrt(a[i]) - Math.sqrt(b[i])) / S);
  const t = new THREE.DataTexture(o, W, H, THREE.RedFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return { t, box: new THREE.Vector4(ox, oz, S / W, S / H) };
}
// 岸上的濕痕：地面材質在湖邊、水面往上四十公分內變深（跟著真正的水線走，水面的外框有些地方埋在土坡底下，不能拿來當水線）
export function wetGround(m) {
  const prev = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { prev.call(m, s, r);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWet;').replace('#include <project_vertex>', '#include <project_vertex>\nvWet = ( modelMatrix * vec4( transformed, 1. ) ).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWet;').replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
  if ( vWet.x > ${LAKE.x0 - 4}. && vWet.x < ${LAKE.x1 + 4}. && vWet.z > ${LAKE.z0 - 4}. && vWet.z < ${LAKE.z1 + 4}. ) { float n = sin( vWet.x * 1.7 + sin( vWet.z * 1.1 ) * 2. ) * sin( vWet.z * 1.9 + 1. ), w = 1. - smoothstep( .1, .42 + .1 * n, vWet.y - ${LAKE.y} ); diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * vec3( .52, .46, .37 ) + vec3( .01, .008, .004 ), w * .85 ); roughnessFactor = mix( roughnessFactor, .55, w ); }`); };
  const key = m.customProgramCacheKey?.() ?? ''; m.customProgramCacheKey = () => key + '|wet';
}
export function makeLake({ renderer, scene, geo, ripple, ground, touch, sky }) {
  const shore = shoreMap(geo, ground), U = { tN: { value: ripple }, tS: { value: shore.t }, uBox: { value: shore.box }, uTime: { value: 0 }, tR: { value: null }, uRM: { value: new THREE.Matrix4() }, uR: { value: 0 }, uPx: { value: 1 } };
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .2, metalness: 0, side: THREE.DoubleSide }); mat.name = 'lake'; mat.envMapIntensity = 1;
  mat.onBeforeCompile = s => { Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLake;').replace('#include <project_vertex>', '#include <project_vertex>\nvLake = ( modelMatrix * vec4( transformed, 1. ) ).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vLake; uniform sampler2D tN, tS, tR; uniform vec4 uBox; uniform float uTime, uR, uPx; uniform mat4 uRM; vec2 lakeS; float lakeD, lakeF;
vec2 rp( vec2 p, float t, float c, float s, vec2 v ){ return texture2D( tN, mat2( c, s, -s, c ) * p / t + v * uTime ).xy * 2. - 1.; }`)
      .replace('#include <color_fragment>', `lakeD = texture2D( tS, ( vLake.xz - uBox.xy ) * uBox.zw ).r;
  { vec2 p = vLake.xz; float fw = max( length( dFdx( p ) ), length( dFdy( p ) ) ), big = 1. - smoothstep( .5, 2.2, fw ), small = 1. - smoothstep( .05, .28, fw );
    vec2 q = rp( p, 83., .8, .6, vec2( .0011, -.0007 ) ); float gust = clamp( .75 + q.x * 1.6 + q.y * 1.3, .3, 1.35 );   // 風吹過的明暗塊，也打散重複的格紋
    lakeS = ( rp( p + q * 9., 23., .921, .391, vec2( .012, .021 ) ) * BIG * big + rp( p + q * 5., 5.3, -.45, .893, vec2( -.05, .031 ) ) * SMALL * small ) * gust * smoothstep( -.2, 2.5, lakeD );
    float edge = exp( - max( lakeD, 0. ) / 2.2 ); diffuseColor.rgb = mix( mix( DEEP, MID, exp( - max( lakeD, 0. ) / 14. ) ), SHORE, edge ) * ( 1. + q.x * .16 ); diffuseColor.rgb *= mix( .5, 1., smoothstep( .0, .55, lakeD + lakeS.x ) ); }`)
      .replace('#include <normal_fragment_maps>', 'normal = normalize( ( viewMatrix * vec4( lakeS.x, 1., lakeS.y, 0. ) ).xyz );')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
  { vec3 V = normalize( cameraPosition - vLake ), Nw = normalize( vec3( lakeS.x, 1., lakeS.y ) ); lakeF = .03 + .97 * pow( 1. - clamp( dot( V, Nw ), 0., 1. ), 5. );
    reflectedLight.directDiffuse *= .55; reflectedLight.indirectDiffuse *= vec3( 1.5, 1.4, .95 );   // 混濁的水：影子落在水上只有淡淡一層
    reflectedLight.directSpecular *= GLINT; reflectedLight.indirectSpecular *= ( 1. - uR ) * vec3( .34, .4, .34 );   // 沒有倒影時只映天空，壓暗一點當作四周樹影
    }`)
      .replace('#include <dithering_fragment>', `if ( uR > 0. ) { float d = distance( cameraPosition, vLake ); vec4 r = uRM * vec4( vLake.x + lakeS.x * WOBBLE * 14., vLake.y, vLake.z + lakeS.y * WOBBLE * 14., 1. ); vec2 uv = r.xy / r.w, st = vec2( 0., uPx * ( .8 + 2.2 * clamp( d / 160., 0., 1. ) ) ); vec3 c = vec3( 0. );
    for ( int i = -2; i <= 2; i ++ ) c += texture2D( tR, clamp( uv + st * float( i ), .002, .998 ) ).rgb * ( i == 0 ? .3 : abs( float( i ) ) == 1. ? .22 : .13 );
    vec3 a = pow( gl_FragColor.rgb, vec3( 2.2 ) ) , b = pow( c, vec3( 2.2 ) ) * TINT; gl_FragColor.rgb = pow( mix( a, b, clamp( lakeF * FRES, 0., .94 ) * uR ), vec3( 1. / 2.2 ) ); }
  #include <dithering_fragment>`);
    for (const k in LK) s.fragmentShader = s.fragmentShader.replaceAll(new RegExp(`\\b${k}\\b`, 'g'), LK[k]); };
  const mesh = new THREE.Mesh(geo, mat); mesh.receiveShadow = true; geo.computeBoundingBox(); geo.computeBoundingSphere(); scene.add(mesh);
  /* 倒影 */
  let on = !touch, rt = null, key = '', skip = 0, step = touch ? 2 : 0, slow = 0, trees = null, dirty = true, T0 = null; const cam = new THREE.PerspectiveCamera(), size = new THREE.Vector2(), v = new THREE.Vector3(), q = new THREE.Vector4(), pl = new THREE.Plane(), fr = new THREE.Frustum(), m4 = new THREE.Matrix4(), K = new Float64Array(32), box = geo.boundingBox.clone(), info = { triangles: 0, calls: 0, draws: 0 };
  const STEP = [{ s: .5, w: 1280, n: 1 }, { s: .38, w: 900, n: 1 }, { s: .34, w: 640, n: 2 }];
  // 倒影專用的樹：只放湖附近的，用中、遠距離版，不影響畫面上樹的細緻程度
  function plant(T, batch) { trees = []; const far = touch ? 130 : 260, near = touch ? -1 : 26, n = new Array(10).fill(0), f = new Array(10).fill(0), L = []; const c = (x, z) => { const X = Math.max(LAKE.x0 - x, 0, x - LAKE.x1), Z = Math.max(LAKE.z0 - z, 0, z - LAKE.z1); return Math.hypot(X, Z); }, D = shore.t.image, H = THREE.DataUtils.fromHalfFloat;
    for (let i = 0; i < T.n; i++) { const x = T.P[i * 3], z = T.P[i * 3 + 2], d = c(x, z); if (d > far) continue; const a = Math.floor((x - shore.box.x) * 2), b = Math.floor((z - shore.box.y) * 2), sd = a >= 0 && b >= 0 && a < D.width && b < D.height ? -H(D.data[b * D.width + a]) : d + 8, k = T.kind[i] % 5 + (T.fresh && T.area[i] ? 5 : 0), isN = sd < near; (isN ? n : f)[k]++; L.push([i, k, isN]); }
    const A = n.map((c, k) => c && batch(T.mid[k].geometry, T.mid[k].material, c)), B = f.map((c, k) => c && batch(T.far[k].geometry, T.far[k].material, c));
    for (const [i, k, isN] of L) { const m = (isN ? A : B)[k], c = m.count++; m.instanceMatrix.array.set(T.M.subarray(i * 16, i * 16 + 16), c * 16); m.geometry.attributes.aTint.array[c] = T.tint[i]; }
    for (const m of [...A, ...B]) if (m) { m.visible = false; m.instanceMatrix.needsUpdate = m.geometry.attributes.aTint.needsUpdate = true; trees.push(m); } }
  function replant(T, batch) { if (trees) for (const m of trees) { m.removeFromParent(); m.dispose(); } trees = null; T0 = [T, batch]; dirty = true; if (on) plant(T, batch); }
  function free() { rt?.dispose(); rt = null; key = ''; U.tR.value = null; U.uR.value = 0; }
  function reflect(camera, hideList, details, treesOn, tag) {
    const y = LAKE.y, dist = box.distanceToPoint(camera.position), fade = 1 - THREE.MathUtils.smoothstep(dist, 900, 1300);
    m4.multiplyMatrices(camera.projectionMatrix, m4.copy(camera.matrixWorld).invert()); fr.setFromProjectionMatrix(m4); info.fresh = false;
    if (!on || fade <= 0 || camera.position.y < y + .2) { U.uR.value = 0; return; } if (!fr.intersectsBox(box)) return;
    const Q = STEP[step]; renderer.getDrawingBufferSize(size); const s = Math.min(Q.s, Q.w / size.x), w = Math.max(64, Math.round(size.x * s)), h = Math.max(64, Math.round(size.y * s));
    if (!rt || rt.width !== w || rt.height !== h) { rt?.dispose(); rt = new THREE.WebGLRenderTarget(w, h, { samples: touch ? 0 : 4, colorSpace: THREE.SRGBColorSpace, internalFormat: 'RGBA8', minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); rt.isXRRenderTarget = true; U.tR.value = rt.texture; U.uPx.value = 1 / h; key = ''; }
    let same = !dirty && key === tag; const E = camera.matrixWorld.elements, F = camera.projectionMatrix.elements; for (let i = 0; i < 16; i++) { if (Math.abs(K[i] - E[i]) > 1e-5 || Math.abs(K[i + 16] - F[i]) > 1e-6) same = false; }
    if (same || ++skip < Q.n && U.uR.value > 0) { U.uR.value = fade; return; } skip = 0; for (let i = 0; i < 16; i++) { K[i] = E[i]; K[i + 16] = F[i]; } key = tag; dirty = false;
    // 鏡頭對水面鏡射（做法同 three.js 的 Reflector），近平面斜切在水面上，水面以下不入鏡
    const p = camera.position; cam.position.set(p.x, 2 * y - p.y, p.z); cam.up.set(0, 1, 0).applyQuaternion(camera.quaternion); cam.up.y *= -1; v.set(0, 0, -1).applyQuaternion(camera.quaternion); cam.lookAt(p.x + v.x, 2 * y - p.y - v.y, p.z + v.z); cam.updateMatrixWorld(); cam.projectionMatrix.copy(camera.projectionMatrix);
    U.uRM.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    pl.setComponents(0, 1, 0, -y + LK.CLIP).applyMatrix4(cam.matrixWorldInverse); const e = cam.projectionMatrix.elements, c = q.set(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant), X = (Math.sign(c.x) + e[8]) / e[0], Y = (Math.sign(c.y) + e[9]) / e[5], W = (1 + e[10]) / e[14]; c.multiplyScalar(2 / (c.x * X + c.y * Y - c.z + c.w * W)); e[2] = c.x; e[6] = c.y; e[10] = c.z + 1; e[14] = c.w; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    const off = [mesh, ...hideList]; for (const D of details) if (D.box.distanceToPoint(v.set(THREE.MathUtils.clamp(D.box.getCenter(v).x, LAKE.x0, LAKE.x1), y, THREE.MathUtils.clamp(v.z, LAKE.z0, LAKE.z1))) > (touch ? 60 : 320)) off.push(D.group);
    const was = off.map(m => m.visible); for (const m of off) m.visible = false; if (treesOn && trees) for (const m of trees) m.visible = true;
    const sh = renderer.shadowMap.needsUpdate, sp = sky.position.clone(); renderer.shadowMap.needsUpdate = false; sky.position.copy(cam.position); sky.updateMatrixWorld(); renderer.setRenderTarget(rt); renderer.render(scene, cam); renderer.setRenderTarget(null); renderer.shadowMap.needsUpdate = sh; sky.position.copy(sp); sky.updateMatrixWorld();
    info.triangles = renderer.info.render.triangles; info.calls = renderer.info.render.calls; info.draws++; info.fresh = true; off.forEach((m, i) => m.visible = was[i]); if (trees) for (const m of trees) m.visible = false; U.uR.value = fade;
  }
  return { replant, mesh, mat, U, info, plantLater: (...a) => { T0 = a; if (on) plant(...a); }, free, reflect, tick: now => { U.uTime.value = now * .001 % 36000; }, touchUp: () => { dirty = true; }, get on() { return on; }, set(x) { on = x; if (!x) free(); else if (!trees && T0) plant(...T0); }, get step() { return step; }, set step(x) { step = x; },
    adapt(fps) { if (!on || !info.draws || touch) return; slow = fps < 33 ? slow + 1 : 0; if (slow >= 4 && step < 2) { step++; slow = 0; } }, get rt() { return rt; } };   // 連續 4 秒低於 33 張：倒影降一級解析度，再不夠就隔張重畫
}
