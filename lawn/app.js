import { wallDetail, setWallDetail, startWallDetail, wallDetailBytes, wallReady, setWallSize } from './wall_detail.js?v=65f';
import * as THREE from 'three';
import { makeAO, leafA } from '../ao.js?v=64';
import { makeLake, splitLake, wetGround } from './lake.js?v=65f';   // 成功湖的水面
import { shareTextures, dropTexture, uploadAndFree, freeAttributes, bytesOf, frameOf, packGeometry, place, plainShape, textured, canJoin, joinMaterial, stain } from './pack.js?v=65f';   // 省記憶體
import { FAR, farMesh, farNames } from './far.js?v=65f';   // 遠看用的建築
import { loadNewTrees, thinOutside, loadCut, ISLAND } from './trees.js?v=65f';   // 較自然的樹
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { makeGreet, greetImage, ON as GREET } from '../greet.js?v=64';   // 新年
import { CLOTH, finer, wave, makeBirds, tick as lawnTick, still } from '../lawn.js?v=64';   // 飄動的國旗、鴿子
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

// 模型都在 campus.json（每行一個 base64 的 glb），由 pack_detail.py 產生。樹和路燈的位置在 instances.json。
const MODEL = 'campus.json';
// 霧和色調照 Blender 版：霧 = 0.92*(1-exp(-距離/6500))，色調 = AgX 加中高對比
// 直立的牆面和窗戶不畫角落陰影：只在畫給 AO 用的圖時（曝光值暫時變成 2），把直立面的 alpha 寫成 .25 當記號
THREE.ShaderChunk.dithering_fragment += `
#if defined( STANDARD ) && defined( TONE_MAPPING ) && defined( OPAQUE )
  if ( abs( toneMappingExposure ) > 1.5 ) gl_FragColor.a = mix( .25, 1., smoothstep( .3, .6, abs( dot( nonPerturbedNormal, ( viewMatrix * vec4( 0., 1., 0., 0. ) ).xyz ) ) ) );
#endif
`;
THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor * mix( vec3( 1.0 ), vec3( 0.97, 1.02, 1.1 ), smoothstep( 1500.0, 7000.0, vFogDepth ) ), 0.92 * ( 1.0 - exp( - vFogDepth / 6500.0 ) ) );
#endif`;
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace('// v = agxLook(v, look);', 'color = pow( max( color, vec3( 0.0 ) ), vec3( 1.22 ) ) * 1.06; { float l = dot( color, vec3( .2126, .7152, .0722 ) ); color = l + ( color - l ) * 1.32; }');
// 照片色調：只調明暗對比和一點飽和度，紅綠藍等比例縮放，所以不偏色；天空（NO_GRADE）不動。開關藏在曝光值的正負號，切換不必重編材質
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(/(vec3 AgXToneMapping[\s\S]*?)color \*= toneMappingExposure;([\s\S]*?)return color;/, `$1color *= min( abs( toneMappingExposure ), 1. );$2
  #ifndef NO_GRADE
  if ( toneMappingExposure < 0.0 ) { float l = max( dot( color, vec3( .2126, .7152, .0722 ) ), 1e-4 ), p = pow( l, 1.0 / 2.2 ), q = p + .5 * p * ( 1.0 - p ) * ( p - .42 ); color *= pow( q / p, 2.2 ); l = dot( color, vec3( .2126, .7152, .0722 ) ); color = clamp( l + ( color - l ) * 1.06, 0.0, 1.0 ); }
  #endif
  return color;`);
const $ = id => document.getElementById(id);
const t0 = performance.now();
const touch = matchMedia('(pointer:coarse)').matches;
if (innerWidth < 760) $('panel').open = false;
/* 手機：省記憶體等級和狀態紀錄。iOS 會因為負擔太重而收回 3D 畫面（WebGL context 遺失），已解碼的圖片也一起不見，
   逐項補不可靠，所以記住鏡頭位置、整頁重新載入，並自動改用更省的等級。電腦版完全不走這裡。 */
const VER = 'v65f測試';
const WALK = false, NEEDWALK = WALK || !!window.BAKE || !!window.TESTWALK;   // 「走進校園」暫時停用（按鈕反灰）；改成 true 就全部恢復
const TIERS = [   // 平常用 0；真的又中斷時才自動往後退一級
  { dpr: 2, aa: true, sh: 2048, near: 120, min: 60, max: 200, far: 260, tiny: 1e9, load: 260, keep: 416, n: 999, gap: 250, wall: 512, tex: 4096 },
  { dpr: 1.75, aa: false, sh: 1024, near: 14, min: 6, max: 30, far: 110, tiny: 480, load: 200, keep: 330, n: 10, gap: 700, wall: 512, tex: 512 },
  { dpr: 1.35, aa: false, sh: 1024, near: 5, min: 2, max: 10, far: 70, tiny: 320, load: 140, keep: 240, n: 5, gap: 1000, wall: 256, tex: 256 },
  { dpr: 1, aa: false, sh: 0, near: 0, min: 0, max: 0, far: 30, tiny: 180, load: 0, keep: 0, n: 0, gap: 1500, wall: 0, tex: 128 }];
// 手機和電腦同一份程式，差別都寫在這裡（手機的畫質等級在上面的 TIERS）。手機沿用 v61 的載入方式，實機上確認過；要試新的，一項一項改成和電腦一樣。
const LOAD = touch ? { one: true, early: false, tint: false, calmShadow: false, hallFirst: false, moving: false, share: true, pack: true, join: true, free: true, all: true, far: true, cover: true } : { one: false, early: true, tint: true, calmShadow: true, hallFirst: true, moving: true, share: true, pack: true, join: true, free: false, all: true, far: true, cover: true };
const OFF = (new URLSearchParams(location.search).get('off') || '').split(',').filter(k => ['share', 'pack', 'join', 'free', 'all', 'far', 'cover'].includes(k)); for (const k of OFF) LOAD[k] = false;   // 一項一項關掉，找問題用；說明在 pack.js
const BIRDS = 8;   // 大草皮上空的鴿子數，手機和電腦一樣
// cover：載入時蓋住校園、只顯示進度，全部放好才一次出現（見「載入畫面」一節）；one：一次只下載並放進一棟，中間照等級的 gap 休息；early：地面圖和建築清單和主檔一起下載；tint：簡單版方塊用各棟自己的顏色；calmShadow：連續載入時少重算陰影；hallFirst：大禮堂和成功湖先載入，其他照畫面上的大小（關掉就是最近的先）；moving：「動態效果」一開始開不開
const store = { get() { for (const f of [() => localStorage.getItem('campusLawn'), () => window.name]) try { const v = JSON.parse(f()); if (v?.ver) return v; } catch { /* 換下一個地方找 */ } return null; },
  set(v) { const t = JSON.stringify(v); try { localStorage.setItem('campusLawn', t); } catch { /* 不能存 */ } try { window.name = t; } catch { /* 不能存 */ } } };
const st = (() => { if (!touch) return {}; const q = store.get(), v = q?.ver === VER ? q : { ver: VER, auto: 0, pick: null, log: [] };
  if (v.live && !v.end && Date.now() - v.at < 6e5) { v.log.push({ ...v.live, why: '整頁被關掉' }); v.auto = Math.min(3, Math.max(v.auto, (v.live.tier ?? 0) + 1)); }
  v.log = [...v.log.slice(0, 1), ...v.log.slice(1).slice(-3)]; v.live = null; return v; })();
const asked = touch ? new URLSearchParams(location.search).get('save') : null, pinned = touch && (/^[0-3]$/.test(asked || '') ? +asked : st.pick), tier = touch ? pinned ?? st.auto : -1, T = TIERS[tier] || null;
if (T && LOAD.all && tier === 0) Object.assign(T, LOAD.far ? { load: FAR.at + 50, keep: FAR.at + 110, gap: 80 } : { load: 1e9, keep: 1e9 });   // 手機：走近的才載入完整模型，遠的是貼圖版
if (T && tier > 0) FAR.at = Math.min(FAR.at, T.load * .8);
const diag = { lost: 0, err: '', doing: '下載主檔' };
const note = e => { diag.err = String(e?.message || e).slice(0, 90); };
addEventListener('error', e => note(e.message)); addEventListener('unhandledrejection', e => note(e.reason));

let dead = false; const fail = e => { dead = true; console.error(e); $('load').hidden = false; $('again').hidden = false; $('msg').textContent = '無法顯示：' + (e?.message || e); };
if (T?.wall) setWallSize(T.wall);
let renderer;
try { renderer = new THREE.WebGLRenderer({ antialias: T ? T.aa : true, powerPreference: touch ? 'default' : 'high-performance' }); }
catch (e) { fail('這個瀏覽器沒有開啟 3D 顯示（WebGL）'); throw e; }
renderer.setPixelRatio(Math.min(devicePixelRatio, T ? T.dpr : 2));
renderer.toneMapping = THREE.AgXToneMapping; renderer.toneMappingExposure = -1;   // 負的 = 開照片色調
let aoOn = !touch; const ao = makeAO(renderer, { lite: touch, samples: !T || T.aa ? 4 : 0 });   // 手機預設關，想比較可以自己開
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;           // 場景不動，陰影只在需要時重算
$('view').append(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(48, 1, 1, 30000);
const controls = new OrbitControls(camera, renderer.domElement);
Object.assign(controls, { enableDamping: true, dampingFactor: .08, maxPolarAngle: 1.52, minDistance: 4, maxDistance: 2600 });

/* ---------- 太陽、天空、陰影 ---------- */
const sun = new THREE.DirectionalLight(0xffffff, 3);
sun.castShadow = !T || T.sh > 0;
sun.shadow.mapSize.setScalar(T ? T.sh || 16 : renderer.capabilities.maxTextureSize >= 16384 ? 8192 : 4096);
sun.shadow.bias = -.0004;
scene.add(sun, sun.target);
const HAZE = new THREE.Color(.6, .68, .76);
const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false,
  uniforms: { sunDir: { value: new THREE.Vector3() }, haze: { value: HAZE.clone() }, zenith: { value: new THREE.Color(.24, .68, 1.6) }, warm: { value: 0 } },
  vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
  fragmentShader: `uniform vec3 sunDir, haze, zenith; uniform float warm; varying vec3 d; void main(){ vec3 v = normalize(d); float h = max(v.y, 0.), s = max(dot(v, sunDir), 0.);
    vec3 c = mix(haze * vec3(2.05, 1.92, 1.78), zenith, 1. - exp(-h * 4.2)); c += vec3(1., .82, .58) * (pow(s, 12.) * .22 + pow(s, 300.) * .5) + vec3(.5, .2, .02) * warm * pow(1. - h, 6.) * (.25 + .75 * s);
    if (v.y < 0.) c = mix(c, vec3(.13, .16, .14), smoothstep(0., .25, -v.y)); gl_FragColor = vec4(c, 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    }` }));
// 看得到的天空另外畫：上深下亮的藍，加幾片柔和的白雲。sky 原本的材質只留給環境光用，建築和地面的顏色才不會變
function cloudTexture(N = 256) { const d = new Uint8Array(N * N), f = new Float32Array(N * N); let seed = 11; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let c = 4, a = 1; c <= 128; c *= 2, a *= .56) { const g = Float32Array.from({ length: c * c }, rnd), k = c / N;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const X = x * k, Y = y * k, i = X | 0, j = Y | 0, e = t => t * t * (3 - 2 * t), u = e(X - i), v = e(Y - j), i2 = (i + 1) % c, j2 = (j + 1) % c; f[y * N + x] += a * ((g[j * c + i] * (1 - u) + g[j * c + i2] * u) * (1 - v) + (g[j2 * c + i] * (1 - u) + g[j2 * c + i2] * u) * v); } }
  let lo = 1e9, hi = -1e9; for (const v of f) { lo = Math.min(lo, v); hi = Math.max(hi, v); } f.forEach((v, i) => d[i] = (v - lo) / (hi - lo) * 255);
  const t = new THREE.DataTexture(d, N, N, THREE.RedFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t; }
const oldSky = sky.material, newSky = new THREE.ShaderMaterial({ defines: { NO_GRADE: 1 }, side: THREE.BackSide, depthWrite: false, depthTest: false, uniforms: { sunDir: oldSky.uniforms.sunDir, haze: oldSky.uniforms.haze, warm: oldSky.uniforms.warm, noise: { value: cloudTexture() } }, vertexShader: oldSky.vertexShader,
  fragmentShader: `uniform vec3 sunDir, haze; uniform float warm; uniform sampler2D noise; varying vec3 d; void main(){ vec3 v = normalize(d); float h = max(v.y, 0.), s = max(dot(v, sunDir), 0.);
    vec3 c = mix(vec3(.26, .56, 1.5), vec3(.075, .19, .6), smoothstep(0., .7, h)); c = mix(c, haze * mix(vec3(.95, 1.25, 1.85), vec3(2., 1.75, 1.5), warm), exp(-h * mix(13., 4., warm)) * .8); c = mix(c, haze * vec3(1.02, 1.12, 1.3), exp(-h * 45.) * .7);
    c += vec3(1., .82, .58) * (pow(s, 12.) * .16 + pow(s, 300.) * .5) + vec3(.5, .2, .02) * warm * pow(1. - h, 6.) * (.25 + .75 * s);
    vec2 p = v.xz / (h + .16); float n = texture2D(noise, p * .11 + .13).r * .62 + texture2D(noise, p.yx * .31 + .4).r * .38, k = smoothstep(.5, .8, n) * smoothstep(.02, .2, h);
    c = mix(c, mix(vec3(.75, .9, 1.2), vec3(2.3, 2.34, 2.4), k) * mix(vec3(1.), vec3(1., .82, .66), warm), k * .82);
    if (v.y < 0.) c = mix(c, vec3(.13, .16, .14), smoothstep(0., .25, -v.y)); gl_FragColor = vec4(c, 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    }` });
sky.scale.setScalar(9000); sky.renderOrder = -10; sky.frustumCulled = false; scene.add(sky);
scene.fog = new THREE.FogExp2(HAZE.getHex(), .0001); scene.fog.color.copy(HAZE);
let pmrem = new THREE.PMREMGenerator(renderer), envScene = new THREE.Scene();
const sunDir = new THREE.Vector3(); let envRT;
function setHour(h) {
  // 新竹緯度 24.8 度，太陽赤緯 -12.7 度。15:00 正好是 Blender 版的太陽位置。+X 東、-Z 北
  const H = (h - 12) * Math.PI / 12, lat = .4328, dec = -.2217, cd = Math.cos(dec), sd = Math.sin(dec);
  sunDir.set(-Math.sin(H) * cd, Math.sin(lat) * sd + Math.cos(lat) * cd * Math.cos(H), Math.sin(lat) * cd * Math.cos(H) - Math.cos(lat) * sd).normalize();
  const up = Math.max(sunDir.y, 0), low = Math.min(1, up / .5);
  sun.color.setRGB(1, .62 + .28 * low, .36 + .42 * low);
  sun.intensity = 5.2 * Math.min(1, .25 + up * 1.6);
  oldSky.uniforms.sunDir.value.copy(sunDir); oldSky.uniforms.warm.value = 1 - low;
  scene.fog.color.copy(HAZE).lerp(new THREE.Color(.72, .56, .44), (1 - low) * .7); oldSky.uniforms.haze.value.copy(scene.fog.color);
  const Z = oldSky.uniforms.zenith.value, z0 = Z.clone(); Z.setRGB(.36, .72, 1.25); // 環境光用較淡的藍，陰影才不會太藍
  scene.remove(sky); envScene.add(sky); sky.material = oldSky;
  const old = envRT; envRT = pmrem.fromScene(envScene, 0, 1, 20000); old?.dispose();
  envScene.remove(sky); scene.add(sky); sky.material = newSky; Z.copy(z0);
  scene.environment = envRT.texture; scene.environmentIntensity = .72;
  for (const m of waterMats) { m.envMap = envRT.texture; m.envMapIntensity = 1; } if (lake) { lake.mat.envMap = envRT.texture; lake.touchUp(); }
  const hh = Math.floor(h), mm = Math.round((h - hh) * 60);
  $('hourOut').textContent = `${hh}:${String(mm).padStart(2, '0')}`;
  fitShadow(true);
}
let shadowDirty = false;
const shadowCentre = () => controls.target;
const sf = { c: new THREE.Vector3(1e9, 0, 0), r: 0 };
function fitShadow(force) {
  const c = walking ? camera.position : shadowCentre();
  const r = walking ? 160 : THREE.MathUtils.clamp(camera.position.distanceTo(controls.target) * .95, 160, 1300);
  if (!force && c.distanceTo(sf.c) < sf.r * .22 && r < sf.r * 1.25 && r > sf.r * .6) return;
  sf.c.copy(c); sf.r = r;
  const s = sun.shadow.camera;
  s.left = s.bottom = -r; s.right = s.top = r; s.near = 10; s.far = 4200; s.updateProjectionMatrix();
  sun.shadow.normalBias = r / 700;
  sun.target.position.copy(c); sun.position.copy(c).addScaledVector(sunDir, 2000);
  sun.target.updateMatrixWorld(); shadowDirty = true;
}

/* ---------- 載入模型 ---------- */
let walking = false, bytes = 0, tDown = 0;
const picks = [], buildings = [], waterMats = []; let lake = null, lakeGeo = null;
let grid, mask, groundMat, farLand;
async function groundImage(url) { // 地面圖：先用壓縮版快速顯示，再換成無損原圖
  const bmp = await createImageBitmap(await download(url), { colorSpaceConversion: 'none' }), t = new THREE.Texture(bmp);
  Object.assign(t, { flipY: false, colorSpace: THREE.SRGBColorSpace, anisotropy: touch ? 4 : 8, needsUpdate: true }); if (tier > 0 || LOAD.free) freeAfterUpload(t); return t;
}
/* ---------- 材質雜訊：屋頂、柏油、草皮、樹葉的深淺，參數來自 Blender 版 ---------- */
const NOISE = `varying vec3 vW;
float h3(vec3 p){ p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm(vec3 p){ return (n3(p) + .5*n3(p*2.03+7.) + .25*n3(p*4.1+3.)) / 1.75; }
`;
function noisy(mat, a, b, scale, leaf) {
  if (/^(pave_walk_lot_)?asphalt$/.test(mat.name)) { a = [.074, .069, .059]; b = [.096, .090, .077]; } // 模型給的深淺差一倍，看起來像水漬；天光又偏藍，所以柏油稍微調暖
  mat.color.set(0xffffff);
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, { nA: { value: new THREE.Vector3(...a) }, nB: { value: new THREE.Vector3(...b) }, nS: { value: scale }, leafA });
    sh.vertexShader = 'varying vec3 vW;\n' + (leaf ? 'attribute float aLeaf; attribute float aTint; varying float vLeaf; varying float vTint; varying float vUp;\n' : '') + sh.vertexShader.replace('#include <project_vertex>', `vec4 nw = vec4(transformed, 1.);
      #ifdef USE_INSTANCING
        nw = instanceMatrix * nw;
      #endif
      vW = (modelMatrix * nw).xyz; ${leaf ? 'vLeaf = aLeaf; vTint = aTint; vUp = position.y * .11 + normal.y * .22;' : ''}
      #include <project_vertex>`);
    sh.fragmentShader = 'uniform vec3 nA, nB; uniform float nS;\n' + (leaf ? 'uniform float leafA; varying float vLeaf; varying float vTint; varying float vUp; float nH;\n' : 'float nH;\n') + NOISE + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      { float nT = smoothstep(.28, .72, fbm(vW * nS)); ${leaf ? '' : 'nT = mix(nT, .5, smoothstep(.3, 1.2, length(fwidth(vW)) * nS)); // 遠處顆粒比一個像素還小，改用平均色，才不會閃爍\n'} vec3 c = mix(nA, nB, nT); ${leaf ? 'c = mix(c, vec3(.13, .14, .03), vTint) * vec3(1., .96, .84) * mix(.27, 1.02, smoothstep(.2, 1.05, vUp)); c = mix(vec3(.09, .065, .045), c, step(.5, vLeaf));' : ''} diffuseColor.rgb = c; ${leaf ? '' : '\n#ifdef USE_COLOR\n diffuseColor.rgb *= vColor.rgb;\n#endif\n'} ${leaf ? 'nH = n3(vW * 2.2) + .5 * n3(vW * 4.9 + 5.);' : ''} }`);
    if (leaf) sh.fragmentShader = sh.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\n gl_FragColor.a = leafA;').replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { float w = length(fwidth(vW)) * 2.2, amp = .42 * vLeaf * (1. - smoothstep(.25, 1.1, w)); // 樹葉凹凸，遠處淡出避免閃爍
        vec3 q = -vViewPosition, sx = dFdx(q), sy = dFdy(q), R1 = cross(sy, normal), R2 = cross(normal, sx); float D = dot(sx, R1);
        vec3 gr = sign(D) * (dFdx(nH) * R1 + dFdy(nH) * R2); normal = normalize(abs(D) * normal - amp * gr); }`);
  };
  mat.customProgramCacheKey = () => leaf ? 'leaf' : 'noise';
  return mat;
}
const CAMPUS = { x0: 0, z0: 0, nx: 0, nz: 0, step: 5 };

const Q = document.documentElement.dataset.v || '';   // GitHub 版：檔名後面加版本號，手機才不會拿到舊檔
const OWN = new Set(['far.json','forest.webp','outside.json','sizes.json',]);   // 測試頁自己的檔案
async function download(url) {   // 15 秒沒有收到任何資料就放棄重來，最多三次；找不到檔案（4xx）不重試
  const at = OWN.has(url) ? 'lawn/' + url + '?v=65f' : url + (Q ? '?v=' + Q : '');
  for (let n = 0; ; n++) {
    const stop = new AbortController(); let got = 0, timer; const alive = () => { clearTimeout(timer); timer = setTimeout(() => stop.abort(new Error('下載停住了')), 15000); };
    try {
      alive(); const res = await fetch(at, { signal: stop.signal }); if (!res.ok) throw Object.assign(new Error(`下載失敗（${res.status}）`), { final: res.status < 500 });
      const rd = res.body.getReader(), parts = [];
      for (;;) { const { done, value } = await rd.read(); if (done) break; alive(); parts.push(value); got += value.length; bytes += value.length; tell(); }
      clearTimeout(timer); return new Blob(parts);
    } catch (e) { clearTimeout(timer); bytes -= got; if (e.final || n >= 2) throw e; await new Promise(f => setTimeout(f, 1000 * (n + 1))); }
  }
}
/* ---------- 載入畫面 ----------
   貼圖版建築、沒有貼圖版的東西、開場附近的完整模型都放好，才一次顯示校園；其他完整模型之後在背景載入，到了才取代貼圖版。等的時候只看到進度。進度 = 已下載的量（sizes.json 有每個檔案的大小，由 tools/sizes.py 產生）
   + 整理場景的步驟 + 擺好的棟數，只會往前。不會卡在這裡：檔案失敗就跳過；30 秒完全沒有進展就先顯示校園，其餘在背景繼續；
   超過 45 秒會出現按鈕，可以先進去看。?off=cover 改回邊載入邊顯示。 */
const load = { on: LOAD.cover, ready: false, sizes: null, goal: 0, total: 0, put: 0, steps: 0, best: 0, moved: performance.now(), mark: '' };
const STEPS = 6, tick = () => new Promise(f => setTimeout(f));
function tell() {
  if (dead) return;
  if (!load.on) { if (!window.campus) $('msg').textContent = `下載模型 ${(bytes / 1e6).toFixed(1)} MB`; return; }
  const mark = `${bytes}|${load.put}|${load.steps}`; if (mark !== load.mark) { load.mark = mark; load.moved = performance.now(); }
  const all = load.total || 8e7, b = Math.min(1, bytes / all), n = load.goal ? load.put / load.goal : 0; load.best = Math.max(load.best, .6 * b + .1 * Math.min(1, load.steps / STEPS) + .3 * n);
  const pc = Math.min(99, Math.floor(load.best * 100)); $('bar').value = pc; $('pct').textContent = pc + '%';
  $('msg').textContent = `下載 ${(Math.min(bytes, all) / 1e6).toFixed(0)} / ${(all / 1e6).toFixed(0)} MB` + (load.goal ? `，擺好 ${load.put} / ${load.goal} 棟` : load.steps ? '，整理場景' : '');
}
function measure(list) { const q = load.sizes; if (!q) return; const has = k => q.main[k] || 0, skip = ['trees.json', 'tree_leaf.webp', 'outside.json', 'forest.webp', 'holes.json'];   // 這幾個由別的模組下載，不算在 bytes
  const main = [MODEL, 'instances.json', 'fields.json', 'details.json', 'around.json', 'benches.json', 'intros.json', 'sizes.json', ...(GREET ? ['greet.webp'] : []), ...(LOAD.tint ? ['colors.json'] : []), ...(LOAD.moving ? ['birds.json'] : []), ...(LOAD.far ? ['far.json'] : []), ...(tier > 0 ? ['ground_phone.webp'] : touch ? ['ground_fast.webp'] : ['ground_fast.webp', 'ground_cover.webp'])].filter(k => !skip.includes(k));
  load.total = main.reduce((n, k) => n + has(k), 0) + (list ? list.map(d => q.detail[d.file] || 0) : [q.first[touch ? 1 : 0]]).reduce((a, b) => a + b, 0); }
const step1 = async () => { load.steps++; tell(); if (load.on) await tick(); };
function uncover() { if (!load.on) return; load.on = false; $('pct').textContent = ''; $('bar').hidden = $('skip').hidden = true; $('load').hidden = true; load.s = (performance.now() - t0) / 1000; $('time').textContent = `${load.s.toFixed(1)} 秒，${(bytes / 1e6).toFixed(0)} MB`; renderer.setAnimationLoop(frame); }
if (load.on) { $('bar').hidden = false; $('skip').onclick = uncover; tell(); let was = performance.now(); const t = setInterval(() => { const now = performance.now(); if (!load.on) return clearInterval(t); if (now - was > 4000 && document.hidden) load.moved = now; was = now;
  if (load.ready && now - t0 > 45000) $('skip').hidden = false; if (now - load.moved < 30000) return; if (load.ready) uncover(); else $('again').hidden = false; }, 1000); }
// 地形、樹、簡單方塊都準備好以後：同時下載好幾棟，下載好就放，不必休息，也不必等畫面
async function placeAll(extras) {
  if (LOAD.far && !NEEDWALK) { diag.doing = '貼圖版建築'; await placeFars(new Set(await farNames(() => download('far.json')).catch(e => (note(e), [])))); } await step1();
  const e = camera.position, hit = pending.filter(q => lone(q) || q.box.distanceToPoint(e) < FAR.at * 1.1), close = hit.filter(q => !lone(q)).sort((a, b) => a.box.distanceToPoint(e) - b.box.distanceToPoint(e));
  const goal = [...hit.filter(lone), ...T ? close.slice(0, T.n) : close]; measure(goal.map(q => q.d)); load.goal = goal.length; load.ready = true; tell();
  const AHEAD = T ? 6 : 12, came = []; let asked = 0, given = 0, drawn = 0, wake = () => {};   // came：下載好的先放，一個檔案慢或停住不會擋到其他的
  const more = () => { while (load.on && asked < goal.length && asked < given + AHEAD) { const q = goal[asked++], ok = () => { came.push(q); wake(); }; getDetail(q.d.file).then(ok, ok); } };
  const next = async () => { more(); while (load.on && !came.length && given < goal.length) await new Promise(f => { const old = wake; wake = () => { old(); f(); }; setTimeout(f, 1000); }); return came.shift(); };
  const worker = async () => { while (load.on && given < goal.length) { const q = await next(); if (!q) continue; given++; more(); const i = pending.indexOf(q); if (i < 0) { load.put++; continue; } pending.splice(i, 1); diag.doing = '載入 ' + q.d.label;
    const job = loadDetail(q).catch(e => { note(e); pending.push(q); retry(q, e); }).finally(() => { fetched.delete(q.d.file); busy.delete(job); load.put++; showCount(); }); busy.add(job); await job; tell(); await tick();
    if (load.put - drawn >= (T ? 12 : 1e9)) { drawn = load.put; frame(performance.now()); await tick(); } } };   // 手機：每 12 棟畫一次（看不到），模型先交給顯示晶片，主記憶體才放得掉
  await Promise.all(Array.from({ length: T ? 1 : 3 }, worker)); if (!load.on) return;
  await Promise.allSettled(extras); for (let n = 0; load.on && !wallReady() && n < 100; n++) await new Promise(f => setTimeout(f, 100));
  if (!load.on) return; diag.doing = '第一個畫面'; $('msg').textContent = '畫出校園…'; $('pct').textContent = '99%'; await new Promise(f => setTimeout(f, 60)); shadowDirty = true; shadowAt = -1e9; lod.key = ''; frame(performance.now()); await tick(); diag.beat = 0; uncover(); diag.doing = '看畫面';
}
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
async function parse64(b64) { const bin = atob(b64), out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); const g = await loader.parseAsync(out.buffer, ''), fresh = LOAD.share ? shareTextures(g, out, touch ? 4 : 16) : texturesOf(g); if (T) await slim(g);
  if (LOAD.free) uploadAndFree(renderer, fresh); return g; }
function texturesOf(g) { const S = new Set(); g.scene.traverse(m => { for (const M of [m.material].flat()) for (const k in M || {}) if (M[k]?.isTexture) { M[k].anisotropy = touch ? 4 : 16; S.add(M[k]); } }); return S; }
// 手機：貼圖縮到等級允許的大小，上傳到顯示晶片以後就放掉解碼的圖片
const wh = t => t.userData.wh || t.image || {};
function freeAfterUpload(t) { t.onUpdate = () => { const i = t.image; t.userData.wh ||= { width: i.width, height: i.height }; i.close?.(); t.onUpdate = null; }; return t; }
async function slim(g) {
  const by = new Map(); g.scene.traverse(m => { for (const M of [m.material].flat()) for (const k in M || {}) if (M[k]?.isTexture) { const q = M[k]; if (!by.has(q.source)) by.set(q.source, new Set()); by.get(q.source).add(q); } });
  for (const [src, set] of by) {
    const i = src.data; if (!(i instanceof ImageBitmap) || !i.width) continue; const k = T.tex / Math.max(i.width, i.height);
    if (k < 1) { try { src.data = await createImageBitmap(i, { resizeWidth: Math.max(1, Math.round(i.width * k)), resizeHeight: Math.max(1, Math.round(i.height * k)), resizeQuality: 'high', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); i.close(); } catch (e) { note(e); } }
    if (set.size === 1 && tier > 0 && !LOAD.free) freeAfterUpload([...set][0]);
  }
}
// 壓縮過的座標還原成一般浮點數，並套用物件自己的位置
function worldGeometry(m, keepUV) {
  const g = new THREE.BufferGeometry(), src = m.geometry;
  for (const [n, k] of [['position', 3], ['normal', 3], ['uv', 2]]) {
    const a = src.attributes[n]; if (n === 'uv' && !keepUV) continue;
    const out = new Float32Array(src.attributes.position.count * k);
    if (a) for (let i = 0; i < a.count; i++) { out[i * k] = a.getX(i); out[i * k + 1] = a.getY(i); if (k > 2) out[i * k + 2] = a.getZ(i); }
    g.setAttribute(n, new THREE.BufferAttribute(out, k));
  }
  g.setIndex(src.index ? Array.from(src.index.array) : [...Array(src.attributes.position.count).keys()]);
  if (!src.attributes.normal) g.computeVertexNormals();
  return g.applyMatrix4(m.matrixWorld);
}
const extra = m => { for (let o = m; o; o = o.parent) if (o.userData.cat) return o.userData; return { cat: 'other' }; };

function noise(x, z) { // 平滑亂數，用來讓草地顏色有變化
  const h = (i, j) => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); };
  const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  return (h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b;
}
function buildTerrain(g) {
  g.computeBoundingBox(); const b = g.boundingBox, p = g.attributes.position, S = CAMPUS.step;
  Object.assign(CAMPUS, { x0: b.min.x, z0: b.min.z, nx: Math.round((b.max.x - b.min.x) / S) + 1, nz: Math.round((b.max.z - b.min.z) / S) + 1, box: b });
  grid = new Float32Array(CAMPUS.nx * CAMPUS.nz).fill(b.min.y);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    grid[Math.round((z - b.min.z) / S) * CAMPUS.nx + Math.round((x - b.min.x) / S)] = p.getY(i);
  }
  cutCells(g, S);
  groundMat = new THREE.MeshStandardMaterial({ name: 'ground_cover', roughness: .95, metalness: 0 }); wallDetail(groundMat); wetGround(groundMat);
  const m = new THREE.Mesh(g, groundMat); m.receiveShadow = m.castShadow = true; scene.add(m);
}
// 地形大多是 5 公尺方格；挖過的地方（實齋南側通道）三角形不照方格切，那幾格改查真正的三角形
const cuts = new Map(), PITS = [[484, 312, 600, 338, 75.57]]; // 挖空、沒有土的地方：[x0, z0, x1, z1, 底部高度]，底部的鋪面在建築模型裡
function cutCells(g, S) {
  const p = g.attributes.position, I = g.index.array, { x0, z0, nx } = CAMPUS, gx = i => (p.getX(i) - x0) / S, gz = i => (p.getZ(i) - z0) / S, odd = v => Math.abs(v - Math.round(v)) > .02, seen = new Map();
  const cells = (t, f) => { const X = [0, 1, 2].map(k => gx(I[t + k])), Z = [0, 1, 2].map(k => gz(I[t + k])); for (let j = Math.floor(Math.min(...Z) + .02); j < Math.max(...Z) - .02; j++) for (let i = Math.floor(Math.min(...X) + .02); i < Math.max(...X) - .02; i++) f(j * nx + i); };
  for (let i = 0; i < p.count; i++) { if (odd(gx(i)) || odd(gz(i))) continue; const k = Math.round(gz(i)) * nx + Math.round(gx(i)), y = p.getY(i); if (seen.has(k) && Math.abs(seen.get(k) - y) > .05) for (const q of [0, 1, nx, nx + 1]) cuts.set(k - q, []); seen.set(k, y); }
  for (let t = 0; t < I.length; t += 3) if ([0, 1, 2].some(k => odd(gx(I[t + k])) || odd(gz(I[t + k])))) cells(t, c => cuts.set(c, []));
  for (let k = 0; k < grid.length; k++) if (!seen.has(k)) for (const q of [0, 1, nx, nx + 1]) if (!cuts.has(k - q)) cuts.set(k - q, []); // 格點被挖掉的
  if (cuts.size) for (let t = 0; t < I.length; t += 3) cells(t, c => cuts.get(c)?.push([0, 1, 2].flatMap(k => [p.getX(I[t + k]), p.getY(I[t + k]), p.getZ(I[t + k])])));
}
const inPit = (x, z) => PITS.find(q => x > q[0] && z > q[1] && x < q[2] && z < q[3]); // 跨在通道上的棚架，一端在高處，要用低的那端算離地高
// 球場底下的地形也是挖空的，地面高度改查球場表面。fields.json 由 pack_fields.py 產生，1 公尺一格，單位公分，65535 表示沒有
let fields = [];
const readFields = t => { fields = JSON.parse(t).map(f => ({ ...f, d: new Uint16Array(Uint8Array.from(atob(f.d), c => c.charCodeAt(0)).buffer) })); };
function fieldHeight(x, z) {
  for (const { x0, z0, w, h, y, d } of fields) {
    const u = x - x0, v = z - z0, i = Math.floor(u), j = Math.floor(v); if (i < 0 || j < 0 || i >= w - 1 || j >= h - 1) continue;
    const q = [d[j * w + i], d[j * w + i + 1], d[(j + 1) * w + i], d[(j + 1) * w + i + 1]]; if (q.includes(65535)) continue;
    const a = u - i, b = v - j; return y + ((q[0] * (1 - a) + q[1] * a) * (1 - b) + (q[2] * (1 - a) + q[3] * a) * b) / 100;
  }
}
function cutHeight(list, x, z) {
  let y = -1e9, low = 1e9;
  for (const [ax, ay, az, bx, by, bz, cx, cy, cz] of list) {
    low = Math.min(low, ay, by, cy); const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (Math.abs(d) < 1e-3) continue;
    const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d; if (u > -.01 && v > -.01 && u + v < 1.01) y = Math.max(y, u * ay + v * by + (1 - u - v) * cy);
  }
  return y > -1e8 ? y : inPit(x, z)?.[4] ?? fieldHeight(x, z) ?? low;
}
function ground(x, z) {
  const { x0, z0, nx, nz, step } = CAMPUS, u = THREE.MathUtils.clamp((x - x0) / step, 0, nx - 1.001), v = THREE.MathUtils.clamp((z - z0) / step, 0, nz - 1.001);
  const i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * nx + i, cut = cuts.size && cuts.get(k); if (cut) return cutHeight(cut, x, z);
  return (grid[k] * (1 - a) + grid[k + 1] * a) * (1 - b) + (grid[k + nx] * (1 - a) + grid[k + nx + 1] * a) * b;
}
function rippleMap() { // 可無縫重複的水波法線
  const N = 256, d = new Uint8Array(N * N * 4), W = [[3, 1, .9], [-2, 4, .8], [5, -3, .5], [1, 7, .45], [-8, 3, .3], [9, 8, .22], [-5, -11, .2], [14, -2, .14]];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let a = 0, b = 0; W.forEach(([p, q, s], i) => { const c = Math.cos((p * x + q * y) / N * 2 * Math.PI + i * 1.7) * s; a += c * p / 9; b += c * q / 9; });
    const l = Math.hypot(a, b, 3), o = (y * N + x) * 4; d[o] = (a / l * .5 + .5) * 255; d[o + 1] = (b / l * .5 + .5) * 255; d[o + 2] = (3 / l * .5 + .5) * 255; d[o + 3] = 255;
  }
  const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}
const blenderOnly = m => { try { return JSON.parse(m.userData.blender_only); } catch { return null; } };
const STATUS = { ok: '高度來自測量資料', survey_only: '高度來自測量資料，地圖上沒有名稱', estimated: '高度是估計的', unconfirmed: '不確定現在還在不在' };

// 已經由細節版取代、不再畫的簡單版：球場的單色平面、田徑場看台和兩座亭子的方盒
// 簡單版方塊的顏色：colors.json 是每棟細緻版的牆面和屋頂平均色除以方塊原本的顏色（tools/bake_colors.mjs 產生）；沒有細緻版的用淡淡的水泥、米、灰褐色
let COLORS = {}; const PLAIN = [[.62, .58, .52], [.52, .51, .48], [.66, .59, .48], [.5, .46, .42], [.58, .57, .55]];
function tintBlock(g, ex, name) {
  const id = ex.osm_id || ex.label, k = /^roof/.test(name) ? 'r' : /^facade/.test(name) ? 'f' : 'w', h = [...id].reduce((a, c) => Math.imul(a, 31) + c.charCodeAt(0) | 0, 7) >>> 0;
  const c = COLORS[id]?.[k] || (k !== 'r' && /_guess/.test(name) ? PLAIN[h % 5] : [1, 1, 1]), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set(c, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
}
const HIDE = new Set(['pitch', 'pitch.001', '室外網球場', '棒球場', '籃球場', '排球場', '溜冰場', 'w1060264592', 'w1075268912', 'w1075272386']);
// 拿掉範圍裡的巷子：三角形的中心在裡面就不畫
function trim(g, cut, w) {
  const p = g.attributes.position, I = g.index.array, K = i => Math.round(p.getX(i) * 20) + ',' + Math.round(p.getZ(i) * 20), k = [], gone = new Set(), up = new Map();
  const top = a => { while (up.get(a) !== a) a = up.get(a); return a; };
  for (let i = 0; i < I.length; i += 3) { const t = [I[i], I[i + 1], I[i + 2]], c = w => cut.at((p.getX(t[0]) + p.getX(t[1]) + p.getX(t[2])) / 3, (p.getZ(t[0]) + p.getZ(t[1]) + p.getZ(t[2])) / 3, w); if (c(w) || t.some(v => cut.at(p.getX(v), p.getZ(v), w)) && c(0)) t.forEach(v => gone.add(K(v))); else k.push(t); }
  for (let i = 0; i < p.count; i++) if (Math.hypot(p.getX(i) - 897.2, p.getZ(i) - 74.5) < 3.2) p.setXYZ(i, p.getX(i) + 5.8, p.getY(i), p.getZ(i) - 3.5); // 操場旁那條路的末端原本差幾公尺沒接上，少了後面的路會變成斷頭，拉過去接
  if (!gone.size) return;
  // 邊界上剩下的零星碎片（不到 12 個三角形、原本和拿掉的部分相連）一起拿掉
  const keys = k.map(t => { const q = t.map(K); q.forEach(a => up.has(a) || up.set(a, a)); up.set(top(q[1]), top(q[0])); up.set(top(q[2]), top(q[0])); return q; }), n = {}, hit = new Set();
  keys.forEach(q => { const r = top(q[0]); n[r] = (n[r] || 0) + 1; if (q.some(a => gone.has(a))) hit.add(r); });
  g.setIndex(k.filter((t, i) => { const r = top(keys[i][0]); return n[r] >= 12 || !hit.has(r); }).flat());
}
function buildScene(scenes, cut) {
  const groups = new Map(), maskTris = { building: [], road: [], water: [], pitch: [], path: [] };
  for (const sc of scenes) { sc.updateMatrixWorld(true); sc.traverse(m => {
    if (!m.isMesh) return;
    const ex = extra(m), mat = m.material;
    if (HIDE.has(ex.label) || ex.cat === 'building' && cut?.ids.has(ex.osm_id || ex.label)) return;
    if (m.isInstancedMesh) { const c = m.clone(); m.matrixWorld.decompose(c.position, c.quaternion, c.scale); c.castShadow = c.receiveShadow = true; scene.add(c); return; }
    const g = worldGeometry(m, true); if (cut && (ex.cat === 'road' || ex.cat === 'path')) trim(g, cut, m.material.name === 'asphalt' ? 3 : 6);
    if (ex.cat === 'terrain' && ex.label === 'terrain') return buildTerrain(g);
    maskTris[ex.cat]?.push(g); if (LOAD.tint && ex.cat === 'building') { tintBlock(g, ex, mat.name); mat.vertexColors = true; }
    const key = ex.cat + mat.uuid; if (!groups.has(key)) groups.set(key, { cat: ex.cat, mat, list: [] });
    groups.get(key).list.push({ g, ex });
  }); }
  for (const { cat, mat, list } of groups.values()) { // 同材質合併成一個網格：面數不變，繪製次數大減
    const g = mergeGeometries(list.map(l => l.g)); let M = mat;
    if (cat === 'water') {
      const p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 31, p.getZ(i) / 31);
      M = new THREE.MeshStandardMaterial({ color: new THREE.Color(.045, .075, .05), roughness: .42, metalness: 0, normalMap: rippleMap(), normalScale: new THREE.Vector2(.05, .05) }); waterMats.push(M); if (g.index) { const [a, b] = splitLake(g); if (a.index.count) { lakeGeo = a; g.setIndex(b.index); } }
    } else { const n = blenderOnly(M); if (n?.noise_color_a) noisy(M, n.noise_color_a, M.name === 'far_land' ? [.15, .17, .11] : n.noise_color_b, n.noise_scale_per_m); if (M.map) M.map.anisotropy = touch ? 4 : 16; }
    if (cat === 'road' || cat === 'pitch' || cat === 'path') { const k = /mark/.test(M.name) ? -4 : -2; Object.assign(M, { polygonOffset: true, polygonOffsetFactor: k, polygonOffsetUnits: k }); } // 標線只比路面高 2 公分
    wallDetail(M); M.side = THREE.DoubleSide; M.shadowSide = THREE.DoubleSide;
    if (M.name === 'road_verge') M = groundMat; // 路邊土坡接著地面，用同一張地面大圖
    const mesh = new THREE.Mesh(g, M); mesh.receiveShadow = true; mesh.castShadow = cat === 'building' || cat === 'other'; scene.add(mesh); if (M.name === 'far_land') farLand = mesh;
    if (cat !== 'building') continue;
    let start = 0; mesh.userData.ranges = [];
    for (const { g: one, ex } of list) {
      const n = one.index.count / 3; one.computeBoundingBox();
      let b = buildings.find(q => q.id === (ex.osm_id || ex.label));
      if (!b) { b = { id: ex.osm_id || ex.label, ex, box: one.boundingBox.clone(), geos: [] }; buildings.push(b); } else b.box.union(one.boundingBox);
      b.geos.push(one); b.parts ||= []; b.parts.push({ mesh, start: start * 3, end: (start + n) * 3 }); b.named = !/^(w|r|survey_)[\dA-Z]/.test(ex.label);
      mesh.userData.ranges.push({ start, end: start + n, b }); start += n;
    }
    picks.push(mesh); if (LOAD.free) { freeAttributes(g); for (const { g: one } of list) for (const k of ['normal', 'uv', 'color']) one.deleteAttribute(k); }   // 原本的方塊只留點選要用的座標
  }
  if (!NEEDWALK) return;   // 走路停用時不必畫遮罩（在開頭要好幾秒）
  maskTris.road.push(...maskTris.path);
  for (const g of maskTris.road) floors.add(g); for (const g of maskTris.water) waters.add(g);
  // 俯視遮罩（1 公尺一格）：走動時擋住建築和水，測試樹也避開這些地方
  const cv = document.createElement('canvas'), W = cv.width = (CAMPUS.nx - 1) * 5, H = cv.height = (CAMPUS.nz - 1) * 5, x = cv.getContext('2d', { willReadFrequently: true });
  x.lineWidth = 1;
  for (const [cat, color] of [['pitch', '#00f'], ['water', '#0f0'], ['road', '#00f'], ['building', '#f00']]) {
    x.fillStyle = x.strokeStyle = color; x.beginPath(); let n = 0; const flush = () => { x.fill('nonzero'); x.stroke(); x.beginPath(); };
    for (const g of maskTris[cat]) { const p = g.attributes.position, I = g.index.array;
      for (let i = 0; i < I.length; i += 3) { for (let k = 0; k < 3; k++) x[k ? 'lineTo' : 'moveTo'](p.getX(I[i + k]) - CAMPUS.x0, p.getZ(I[i + k]) - CAMPUS.z0); x.closePath(); if (cat === 'road' && ++n % 200 === 0) flush(); } } // 路面有十幾萬個三角形，一次畫完會卡好幾分鐘，所以分批
    x.fill('nonzero'); if (cat !== 'road') x.stroke();
    if (cat === 'pitch' || cat === 'road') { x.stroke(); }
  }
  mask = { W, H, d: x.getImageData(0, 0, W, H).data };
}
// 0 空地、1 建築、2 水、3 路或球場、4 範圍外
function at(x, z) {
  const i = Math.floor(x - CAMPUS.x0), j = Math.floor(z - CAMPUS.z0); if (i < 2 || j < 2 || i >= mask.W - 2 || j >= mask.H - 2) return 4;
  const o = (j * mask.W + i) * 4; return mask.d[o] > 127 ? 1 : mask.d[o + 1] > 127 ? 2 : mask.d[o + 2] > 127 ? 3 : 0;
}

/* ---------- 樹和路燈：全部用真實位置，近處細緻、遠處簡化 ---------- */
const LEVELS = { auto: { near: T ? T.near : 1000, far: T ? T.far : 800 }, high: { near: 2000, far: 1e9 }, full: { near: 1e9, far: 1e9 } };
// 自動模式守住速度：電腦低於 40 張/秒就減少細緻樹，高於 60 才增加；手機門檻是 45 和 55
const AUTO = T ? { lo: 45, hi: 55, min: T.min, max: T.max } : { lo: 40, hi: 60, min: 150, max: 2000 };
function adapt(fps) {
  if (level !== 'auto' || !treesOn || document.hidden) return; const q = LEVELS.auto, old = q.near;
  if (fps < AUTO.lo) q.near = Math.max(AUTO.min, Math.round(q.near * .75)); else if (fps >= AUTO.hi && ++adapt.calm > 3) { q.near = Math.min(AUTO.max, q.near + 100); adapt.calm = 0; }
  if (fps < AUTO.hi) adapt.calm = fps < AUTO.lo ? -12 : 0; if (q.near !== old) lod.key = '';
}
adapt.calm = 0;
let trees, treesOn = true, level = 'auto', shadowOnly;
function treeGeo(gltf) { // 樹幹和樹葉併成一個網格，一種樹只畫一次
  gltf.scene.updateMatrixWorld(true); const list = [];
  gltf.scene.traverse(m => { if (!m.isMesh) return; const g = worldGeometry(m), n = g.attributes.position.count; g.setAttribute('aLeaf', new THREE.BufferAttribute(new Float32Array(n).fill(m.material.name.startsWith('leaf') ? 1 : 0), 1)); list.push(g); if (m.material.name.startsWith('leaf')) list.leaf = m.material; });
  const g = mergeGeometries(list); g.userData.leaf = list.leaf; return g;
}
// 手機遠處的樹：樹冠 20 面、樹幹省略，大小照遠處版的樹冠
function miniTree(far) {
  const p = far.attributes.position, L = far.attributes.aLeaf, b = new THREE.Box3(), v = new THREE.Vector3(); for (let i = 0; i < p.count; i++) if (L.getX(i) > .5) b.expandByPoint(v.fromBufferAttribute(p, i));
  const c = b.getCenter(new THREE.Vector3()), z = b.getSize(new THREE.Vector3()), g = mergeVertices(new THREE.IcosahedronGeometry(1, 0).deleteAttribute('uv').deleteAttribute('normal')); g.computeVertexNormals(); g.scale(z.x * .5, z.y * .52, z.z * .5).translate(c.x, c.y, c.z);
  g.setAttribute('aLeaf', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(1), 1)); return g;
}
function batch(geo, mat, max) {
  const g = new THREE.BufferGeometry(); for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]); g.setIndex(geo.index);
  g.setAttribute('aTint', new THREE.InstancedBufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage));
  const m = new THREE.InstancedMesh(g, mat, max); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.receiveShadow = true; m.count = 0; scene.add(m); return m;
}
let NT = null;   // 較自然的樹（trees.js）。下載失敗時退回 campus.json 裡原本的樹
const slot = i => trees.kind[i] % 5, fine = i => trees.kind[i] < 5 || !!NT;
function buildTrees(inst, parts) {
  const plain = inst.trees.length; if (NT) inst.trees.push(...ISLAND);   // 小島的樹排在最後面
  const n = inst.trees.length, M = new Float32Array(n * 16), P = new Float32Array(n * 3), tint = new Float32Array(n), kind = new Uint8Array(n), o = new THREE.Object3D(), per = [0, 0, 0, 0, 0], camp = [0, 0, 0, 0, 0];
  inst.trees.forEach(([x, y, z, r, s, k, t], i) => { o.position.set(x, y, z); o.rotation.y = r; o.scale.setScalar(s); o.updateMatrix(); o.matrix.toArray(M, i * 16); P.set([x, y + 5, z], i * 3); tint[i] = t; kind[i] = k; per[k % 5]++; if (k < 5) camp[k]++; });
  trees = { n, M, P, tint, kind, plain, near: [], mid: [], far: [], tiny: [], shMid: [], shFar: [], cand: new Uint32Array(n), dist: new Float32Array(n) };
  for (let k = 0; k < 5; k++) {
    const G = [`tree_${k}`, `tree_${k + 5}`, `far_${k + 5}`].map(q => treeGeo(parts[q])), b = blenderOnly(G[1].userData.leaf), N = NT?.kinds[k], most = Math.max(1, per[k]);
    const plainMat = noisy(new THREE.MeshStandardMaterial({ roughness: .85, side: THREE.DoubleSide }), b.noise_color_a, b.noise_color_b, b.noise_scale_per_m, true), mat = N ? NT.mat : plainMat, mini = tier > 0 ? miniTree(G[2]) : null;
    trees.near.push(batch(N ? N.near : G[0], mat, N ? most : camp[k])); trees.mid.push(batch(N ? N.mid : G[1], mat, most)); trees.far.push(batch(N ? N.far : G[2], mat, most)); if (mini) trees.tiny.push(batch(mini, plainMat, most));   // 手機很遠的樹只剩一小團，沿用原本的
    const sm = N ? NT.shadow : new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide });
    for (const [a, g] of N ? [[trees.shMid, tier > 0 ? N.far : N.mid], [trees.shFar, N.far]] : [[trees.shMid, mini ? G[2] : G[1]], [trees.shFar, mini || G[2]]]) { const m = batch(g, sm, most); m.castShadow = true; m.receiveShadow = false; m.visible = false; a.push(m); }
  }
  o.scale.setScalar(1); parts.lamp.scene.updateMatrixWorld(true);
  parts.lamp.scene.traverse(m => { if (!m.isMesh) return; const im = new THREE.InstancedMesh(worldGeometry(m), m.material, inst.lamps.length); inst.lamps.forEach(([x, y, z, r, s], i) => { o.position.set(x, y, z); o.rotation.y = r; o.scale.setScalar(s); o.updateMatrix(); im.setMatrixAt(i, o.matrix); }); im.castShadow = im.receiveShadow = true; im.computeBoundingSphere(); scene.add(im); });
}
function put(m, i) { const c = m.count++; m.instanceMatrix.array.set(trees.M.subarray(i * 16, i * 16 + 16), c * 16); m.geometry.attributes.aTint.array[c] = trees.tint[i]; }
function done(m) { m.visible = m.count > 0; for (const a of [m.instanceMatrix, m.geometry.attributes.aTint]) { a.clearUpdateRanges(); a.addUpdateRange(0, m.count * a.itemSize); a.needsUpdate = true; } }
const lod = { p: new THREE.Vector3(1e9, 0, 0), d: new THREE.Vector3(), cam: new THREE.PerspectiveCamera(), f: new THREE.Frustum(), m: new THREE.Matrix4(), fwd: new THREE.Vector3(), key: '' };
function updateTrees(force) {
  if (!trees) return; camera.getWorldDirection(lod.fwd); const key = level + treesOn + camera.aspect + camera.fov;
  if (!force && key === lod.key && camera.position.distanceTo(lod.p) < (walking ? 3 : 6) && lod.fwd.dot(lod.d) > .9985) return;
  lod.key = key; lod.p.copy(camera.position); lod.d.copy(lod.fwd);
  const all = [...trees.near, ...trees.mid, ...trees.far, ...trees.tiny], tinyD = T ? T.tiny : 1e9; for (const m of all) m.count = 0;
  if (treesOn) {
    const { near, far } = LEVELS[level], c = lod.cam, pl = lod.f.planes, { P, kind, cand, dist } = trees, X = camera.position.x, Y = camera.position.y, Z = camera.position.z; let nc = 0;
    c.fov = Math.min(150, camera.fov + 10); c.aspect = camera.aspect; c.near = .1; c.far = 30000; c.updateProjectionMatrix(); c.position.copy(camera.position); c.quaternion.copy(camera.quaternion); c.updateMatrixWorld();
    lod.f.setFromProjectionMatrix(lod.m.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse), renderer.coordinateSystem);
    for (let i = 0; i < trees.n; i++) {
      const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; let ok = true;
      for (let k = 0; k < 5 && ok; k++) { const q = pl[k], N = q.normal; ok = N.x * x + N.y * y + N.z * z + q.constant > -16; } if (!ok) continue;
      const d = Math.hypot(x - X, y - Y, z - Z);
      if (fine(i) && (level === 'full' || d < 600)) { cand[nc++] = i; dist[i] = d; } else put((d > tinyD ? trees.tiny : d > far ? trees.far : trees.mid)[slot(i)], i);
    }
    const cs = nc > near ? cand.subarray(0, nc).sort((a, b) => dist[a] - dist[b]) : cand;
    for (let q = 0; q < nc; q++) { const i = cs[q]; put((q < near ? trees.near : dist[i] > tinyD ? trees.tiny : dist[i] > far ? trees.far : trees.mid)[slot(i)], i); }
  }
  all.forEach(done);
}
// 陰影只在太陽或視角範圍改變時重算。這時才放入所有樹，不管是否在畫面內
const tiny = new THREE.WebGLRenderTarget(1, 1); let shadowAt = -1e9;
let shadowLate = false; const shadowSoon = () => { if (LOAD.calmShadow && loading()) shadowLate = true; else shadowDirty = true; };   // 載入途中最多每 0.9 秒重算一次陰影，不必每放一棟就算
function updateShadow() {
  if (shadowLate && (!loading() || performance.now() - shadowAt > 900)) { shadowLate = false; shadowDirty = true; }
  if (!shadowDirty || T && !T.sh) return; const t = performance.now(); if (touch && t - shadowAt < 1200) return; shadowAt = t; shadowDirty = false; shadowN++;   // 手機：陰影重算很重，連續載入建築時最多 1.2 秒一次
  const sh = trees ? [...trees.shMid, ...trees.shFar] : []; for (const m of sh) m.count = 0;
  if (treesOn && trees) { const { P, kind } = trees, r = sf.r * 1.5 + 30, R = r * r; for (let i = 0; i < trees.n; i++) { const x = P[i * 3] - sf.c.x, z = P[i * 3 + 2] - sf.c.z; if (x * x + z * z < R * 1.6) put((sf.r > (touch ? 250 : 600) ? trees.shFar : trees.shMid)[slot(i)], i); } }
  sh.forEach(done); renderer.shadowMap.needsUpdate = true; const hide = touch && trees ? [...trees.near, ...trees.mid, ...trees.far, ...trees.tiny].filter(m => m.visible) : []; for (const m of hide) m.visible = false;   // 這次只要陰影，手機不必連樹再畫一遍
  renderer.setRenderTarget(tiny); renderer.render(scene, camera); renderer.setRenderTarget(null); for (const m of hide) m.visible = true; for (const m of sh) m.visible = false;
}
function setTrees(on) { treesOn = on; $('trees').setAttribute('aria-pressed', on); shadowDirty = true; }
let greet = null;   // 新年字樣
/* 會動的東西（國旗、鴿子，之後的行人和車）：全部由「動態效果」一個開關管。關掉時不畫、不更新；沒開過就不下載。
   要加新的，在 MOVERS 加一項：[名稱, async () => ({ mesh, update(秒, camera) })]，mesh 可以是整個 Group。固定不動的東西（長椅）不放這裡。 */
const MOVERS = [['鴿子', async () => makeBirds(JSON.parse(await (await download('birds.json')).text()), BIRDS)]];
const movers = []; let moving = false, moversAsked = false; const cloths = [];
const flagState = () => { still(!moving); for (const m of cloths) m.receiveShadow = !moving; };   // 旗子會動、陰影不會動，飄的時候旗面不接影子才不會有固定的黑塊
function setMoving(on) {
  moving = on; $('moving').setAttribute('aria-pressed', on); flagState(); for (const q of movers) q.mesh.visible = on;
  if (on && !moversAsked) { moversAsked = true; return Promise.all(MOVERS.map(([name, make]) => make().then(q => { q.name = name; q.mesh.visible = moving; scene.add(q.mesh); movers.push(q); }).catch(e => console.warn(name + '沒有載入', e)))); }
}
let shadowN = 0, lookOnly = false;
function draw() { swapDetails(); updateTrees(benching); updateShadow(); greet?.update(camera, walking); if (lake && !lookOnly) { camera.updateMatrixWorld(); lake.reflect(camera, trees ? [...trees.near, ...trees.mid, ...trees.far, ...trees.tiny, ...(greet?.mesh ? [greet.mesh] : []), ...movers.map(q => q.mesh)] : [], details, treesOn, `${LOAD.calmShadow && sun.castShadow ? 0 : details.length}|${shadowN}|${treesOn}|${renderer.toneMappingExposure}`, sims); } if (aoOn) ao.render(scene, camera); else renderer.render(scene, camera); }

/* ---------- 個別建築的細緻版 ----------
   details.json 列出每一棟：{ file, replaces: [現有建築的 label 或 osm_id], label, height, floors, walk, clear: [[x, z, 半徑]], far }
   file 是 pack_detail.py 同樣格式的 base64 glb。近處用細緻版，遠處換回現有版；要換一棟只換它的檔案。 */
const sims = new Map(), details = [], rails = [], solids = [];
// 牆、柱、花圃等擋路的部分做成 0.2 公尺一格的平面圖，走動時只查表，面數多也不會變慢。
// 平面圖由 tools/bake_grids.mjs 事先算好放在 grids.json：現場算很慢（奕園入口石碑在 iPhone 上卡住 15 秒，3D 畫面就被系統收回）。
// 換了模型或 bbox、base、block 而忘了重算時，gridKey 會對不上，改在現場分段算
const GR = 5, gridBox = box => { const x0 = box.min.x - 1, z0 = box.min.z - 1; return { x0, z0, W: Math.ceil((box.max.x - x0 + 1) * GR), H: Math.ceil((box.max.z - z0 + 1) * GR) }; };
const gridKey = (d, text) => { let h = 7; const add = t => { for (let i = 0; i < t.length; i++) h = Math.imul(h, 31) + t.charCodeAt(i) | 0; }; add(text.slice(-4000) + text.length); add(JSON.stringify([d.bbox, d.base, d.block, d.steps, d.lift])); return h; };
const gridOf = ({ x0, z0, W, H }, d) => ({ d, W, H, hit(x, z) { const i = Math.floor((x - x0) * GR), j = Math.floor((z - z0) * GR); return i >= 0 && j >= 0 && i < W && j < H && d[j * W + i] === 1; } });
let baked = null; const bakedGrids = () => baked ||= download('grids.json').then(b => b.text()).then(JSON.parse).catch(() => ({}));
// 每個數字是「和上一列相同／不同」交替的長度，7 位元一組
function unpackGrid(b64, box) { const g = gridBox(box), { W, H } = g, b = atob(b64), d = new Uint8Array(W * H); let i = 0, v = 0;
  for (let k = 0; k < b.length;) { let n = 0, s = 0, c; do { c = b.charCodeAt(k++); n |= (c & 127) << s; s += 7; } while (c & 128); if (v) d.fill(1, i, i + n); i += n; v ^= 1; }
  for (let q = W; q < d.length; q++) d[q] ^= d[q - W]; return gridOf(g, d); }
async function solidGrid(geos, box, base = -1e9, block = [], part = 300) { // block：details.json 裡手動指定、整塊不能進入的多邊形；part：現場算時每一段的三角形數
  const R = GR, G = gridBox(box), { x0, z0, W, H } = G, cv = document.createElement('canvas'), c = (cv.width = W, cv.height = H, cv.getContext('2d', { willReadFrequently: true })); let n = 0;
  c.fillStyle = c.strokeStyle = '#f00'; c.lineWidth = 1.5; c.beginPath(); const paint = () => { c.fill(); c.stroke(); c.beginPath(); n = 0; };
  for (const g of geos) { const p = g.attributes.position, I = g.index.array;
    for (let i = 0; i < I.length; i += 3) { const y = [0, 1, 2].map(k => p.getY(I[i + k])), b = Math.max(base, Math.min(...(inPit(p.getX(I[i]), p.getZ(I[i])) ? [0, 1, 2] : [0]).map(k => ground(p.getX(I[i + k]), p.getZ(I[i + k]))))); if (Math.max(...y) < b + .5 || Math.min(...y) > b + 1.8) continue;
      for (let k = 0; k < 3; k++) c[k ? 'lineTo' : 'moveTo']((p.getX(I[i + k]) - x0) * R, (p.getZ(I[i + k]) - z0) * R); c.closePath(); if (++n >= part) { paint(); await rest(); } } }
  for (const q of block) { q.forEach(([x, z], k) => c[k ? 'lineTo' : 'moveTo']((x - x0) * R, (z - z0) * R)); c.closePath(); }
  paint(); const px = c.getImageData(0, 0, W, H).data, d = new Uint8Array(W * H); for (let i = 0; i < d.length; i++) d[i] = px[i * 4 + 3] > 100 ? 1 : 0; cv.width = cv.height = 0; return gridOf(G, d);
}
const rest = () => new Promise(f => setTimeout(f));   // 讓畫面先更新
// 地板索引：把非垂直的三角形按 4 公尺格子分好，查某一點的所有高度，不必每次掃過整個網格
class Floors {
  constructor() { this.bins = new Map(); }
  add(g, keep) { const p = g.attributes.position, I = g.index.array; for (let i = 0; i < I.length; i += 3) { const v = [0, 1, 2].flatMap(k => [p.getX(I[i + k]), p.getY(I[i + k]), p.getZ(I[i + k])]); if (Math.abs((v[3] - v[0]) * (v[8] - v[2]) - (v[6] - v[0]) * (v[5] - v[2])) < 1e-6 || keep && !keep((v[0] + v[3] + v[6]) / 3, (v[2] + v[5] + v[8]) / 3)) continue;
    const a = Math.floor(Math.min(v[0], v[3], v[6]) / 4), b = Math.floor(Math.max(v[0], v[3], v[6]) / 4), c = Math.floor(Math.min(v[2], v[5], v[8]) / 4), d = Math.floor(Math.max(v[2], v[5], v[8]) / 4);
    for (let x = a; x <= b; x++) for (let z = c; z <= d; z++) { const k = x * 100003 + z; if (!this.bins.has(k)) this.bins.set(k, []); this.bins.get(k).push(v); } } }
  at(x, z) { const out = []; for (const v of this.bins.get(Math.floor(x / 4) * 100003 + Math.floor(z / 4)) || []) { const D = (v[5] - v[8]) * (v[0] - v[6]) + (v[6] - v[3]) * (v[2] - v[8]), a = ((v[5] - v[8]) * (x - v[6]) + (v[6] - v[3]) * (z - v[8])) / D, b = ((v[8] - v[2]) * (x - v[6]) + (v[0] - v[6]) * (z - v[8])) / D, c = 1 - a - b; if (a >= -1e-6 && b >= -1e-6 && c >= -1e-6) out.push(a * v[1] + b * v[4] + c * v[7]); } return out; }
}
const floors = new Floors(), waters = new Floors(), filled = new Floors(); // filled：底下是實心的斜坡和台階，不能從下面走進去
function showBase(b, on) { for (const p of b.parts || []) { const ix = p.mesh.geometry.index; p.keep ||= ix.array.slice(p.start, p.end); if (on) ix.array.set(p.keep, p.start); else ix.array.fill(0, p.start, p.end); ix.addUpdateRange(p.start, p.end - p.start); ix.needsUpdate = true; } }
// 樓梯：details.json 的 stairs 是 [起點 x, z, 終點 x, z, 半寬]，這條帶子裡一律可走，高度取模型表面；後面再加兩個數字就是兩端的高度（沒有模型表面的短接道）
const stairs = [], onStairs = (x, z, list = stairs, more = 0) => list.some(([a, b, c, d, w]) => { const l = Math.hypot(c - a, d - b), u = (c - a) / l, v = (d - b) / l, f = (x - a) * u + (z - b) * v, s = (z - b) * u - (x - a) * v; return f > -more && f < l + more && Math.abs(s) < w + more; });
// 先登記每一棟（名稱、範圍、說明），模型檔等走近，或等主畫面都好了再下載
const pending = [];
function addName(n) { if ([...$('names').options].some(o => o.value === n)) return; const o = document.createElement('option'); o.value = n; $('names').append(o); }
function register(d) {
  const old = (d.replaces || []).map(k => buildings.find(b => b.ex.label === k || b.id === k)).filter(Boolean), v = d.bbox;
  const b = old[0] || { id: d.label, ex: { label: d.label, height: d.height, floors: d.floors, landmark: true, guessed: d.guessed, photos: d.photos }, named: true, geos: [], box: new THREE.Box3(V(v[0], v[1], v[2]), V(v[3], v[4], v[5])) };
  if (old.length && !b.named) { b.named = true; b.ex.label = d.label; addName(d.label); }   // 原本沒有名稱的方塊換成有名稱的模型
  if (old.length) Object.assign(b.ex, { height: d.height ?? b.ex.height, landmark: true, guessed: d.guessed, photos: d.photos });
  else if (!d.ground) { buildings.push(b); addName(d.label); }
  for (const [x, z, r] of d.clear || []) for (let i = 0; i < trees.plain; i++) if (Math.hypot(trees.P[i * 3] - x, trees.P[i * 3 + 2] - z) < r) trees.M.fill(0, i * 16, i * 16 + 15);
  b.file ||= d.file.slice(0, -5);
  if (d.view) b.view = d.view; // 很長的東西（圍牆）指定找建築時看哪裡
  pending.push({ d, b, old, box: new THREE.Box3(V(v[0], v[1], v[2]), V(v[3], v[4], v[5])), tries: 0 }); lod.key = '';
}
// 載入順序：成功湖和大禮堂最先，再來是目前畫面上看起來大的。下載可以同時好幾個，解開和放進場景一次只做少數幾個，每個都不長，不會卡住畫面。
// 電腦一打開就全部載入；手機只載入走近的（省記憶體），一次一個、先下載好下一個
const FIRST = d => d.file === 'lm_hall.json' || d.bbox[0] < 690 && d.bbox[3] > 425 && d.bbox[2] < 230 && d.bbox[5] > -10;
const fetched = new Map(), lone = q => q.d.always || LOAD.far && !sims.has(q.d.file), busy = new Set(), GET = T ? 2 : 6, PUT = T ? 1 : 3, ff = new THREE.Frustum(), fm = new THREE.Matrix4(), fs = new THREE.Vector3();
const getDetail = f => { if (!fetched.has(f)) { const t = download(f).then(b => b.text()); t.catch(() => fetched.delete(f)); fetched.set(f, t); } return fetched.get(f); };
function queue(all) {
  const p = fly ? fly.q : camera.position, out = [], near = T ? Math.max(2, T.load) : 1e9; ff.setFromProjectionMatrix(fm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  const mine = T && !all ? details.filter(own) : null, full = mine && mine.length >= T.n ? Math.max(0, ...mine.map(q => q.box.distanceToPoint(p))) - 30 : 1e9;   // 手機：同時只留最近的幾棟
  for (const q of pending) {
    if (T && !T.n && !lone(q)) continue; const e = q.box.distanceToPoint(p); if (!all && !lone(q) && (e >= near || e > full && !LOAD.one)) continue;   // always：球場、裝置藝術，遠處也要看得到
    if (!LOAD.hallFirst) { out.push([-(lone(q) ? Math.min(e, near - 1) : e), q]); continue; }
    out.push([(q.d.file === 'lm_hall.json' ? 2e6 : FIRST(q.d) ? 1e6 : 0) + q.box.getSize(fs).length() / Math.max(20, e) * (ff.intersectsBox(q.box) ? 1 : .15), q]);
  }
  out.sort((a, b) => b[0] - a[0]); if (LOAD.one && !all && out.length && !out[0][1].d.always && -out[0][0] > full) return [];   // 最近的一棟也比手上的都遠：先不載入
  return out.map(a => a[1]);
}
function retry(q, e) { console.warn(q.d.file, e); const i = pending.indexOf(q); if (i >= 0) pending.splice(i, 1); q.ask = q.got = false; if (++q.tries < 3) setTimeout(() => pending.push(q), 4000 * q.tries); }   // 下載失敗：過幾秒再試，最多三次
function pump(all) {
  if (LOAD.one) { // 手機：一次一棟，下載完就放進場景
    if (busy.size) return Promise.race(busy); const q = queue(all)[0]; if (!q) return null; pending.splice(pending.indexOf(q), 1); diag.doing = '載入 ' + q.d.label;
    const job = loadDetail(q).catch(e => { pending.push(q); retry(q, e); }).finally(() => { fetched.delete(q.d.file); busy.delete(job); diag.doing = '看畫面'; showCount(); }); busy.add(job); return job;
  }
  if (busy.size < PUT && pending.length) {
    for (const q of queue(all).slice(0, GET)) {
      if (!q.ask) { q.ask = true; getDetail(q.d.file).then(() => { q.got = true; }, e => retry(q, e)); }
      if (!q.got || busy.size >= PUT) continue;   // 先到的先放
      pending.splice(pending.indexOf(q), 1); diag.doing = '載入 ' + q.d.label;
      const job = loadDetail(q).catch(e => { pending.push(q); retry(q, e); }).finally(() => { fetched.delete(q.d.file); busy.delete(job); if (!busy.size) diag.doing = '看畫面'; showCount(); });
      busy.add(job); }
  }
  return busy.size ? Promise.race(busy) : null;
}
const loading = () => busy.size > 0 || !T && pending.length > 0;
const showCount = () => { $('fineB').textContent = `${details.length} / ${details.length + pending.length + busy.size}，共下載 ${(bytes / 1e6).toFixed(0)} MB`; };
// 球場是一層一層鋪的，每層只差 3 到 5 公分；從高處看深度分不清，照順序往前推，才不會閃
const LAYER = { sp_track_red: 1, sp_court_red: 1, sp_red_clay: 1, sp_track_worn: 2, sp_court_green: 2, sp_tennis_blue: 2, sp_dry_grass: 3, sp_key_pink: 3, ar_joint: 3, road_mark_white: 3, sp_line_white: 5 };
async function loadDetail({ d, b, old, box, built }) { // built：手機釋放後再載入，走路用的資料還在，不必重做
  const all = [], text = await getDetail(d.file), [[, b64]] = JSON.parse(text), gltf = await parse64(b64), group = new THREE.Group(), by = new Map(), plain = new Map();
  gltf.scene.updateMatrixWorld(true); const frame = LOAD.pack && !NEEDWALK && !d.ground && d.file !== 'art_flag.json' ? frameOf(gltf.scene, d.lift || 0) : null, tidy = (g, uv) => { const o = frame ? packGeometry(g, frame, uv) : g; if (LOAD.free) freeAttributes(o); return o; };
  gltf.scene.traverse(m => { if (m.isMesh) { const k = m.material.uuid; if (!by.has(k)) by.set(k, { mat: m.material, list: [] }); const g = worldGeometry(m, true); if (d.lift) g.translate(0, d.lift, 0); by.get(k).list.push(g); } }); // lift：鋪面和地面太貼近時整件抬高幾公分
  for (const { mat, list } of by.values()) {
    const isStep = !!d.steps && d.steps.includes(mat.name); // steps：可以走上去的台階材質，不當障礙物
    const cloth = d.file === 'art_flag.json' && CLOTH.test(mat.name); let g = mergeGeometries(list); if (cloth) g = finer(g); const n = blenderOnly(mat); if (n?.noise_color_a) noisy(mat, n.noise_color_a, n.noise_color_b, n.noise_scale_per_m); if (mat.map) mat.map.anisotropy = touch ? 4 : 16;
    wallDetail(mat); mat.side = mat.shadowSide = THREE.DoubleSide; const k = d.file.startsWith('lm_') && LAYER[mat.name]; if (k) Object.assign(mat, { polygonOffset: true, polygonOffsetFactor: -k, polygonOffsetUnits: -k * 2 });
    const net = /^sp_net/.test(mat.name), base = d.ground || mat.name === 'road_verge';
    if (LOAD.join && !NEEDWALK && !d.ground && !base && !isStep && !net && !cloth && !(d.small && new RegExp(d.small[0]).test(mat.name)) && canJoin(mat)) { const q = mat.metalness.toFixed(3); if (!plain.has(q)) plain.set(q, []); plain.get(q).push(stain(g, mat)); mat.dispose(); continue; }
    const m = place(new THREE.Mesh(tidy(g, base || textured(mat)), base ? groundMat : mat), frame); const clear = d.file === 'lm_ermen.json' && mat.name === 'gate_glass'; if (clear) { mat.color.setRGB(.13, .33, .14); Object.assign(mat, { transparent: true, opacity: .48, depthWrite: false, side: THREE.FrontSide, envMapIntensity: 2 }); } /* 清華園門的玻璃：淡綠、看得到後面 */ m.castShadow = !net && !clear; m.receiveShadow = true; if (cloth) { wave(mat); cloths.push(m); flagState(); } if (net) mat.depthWrite = false; /* 圍網看得過去，也不投下整片影子 */ m.userData.b = b; group.add(m); m.updateMatrixWorld(); if (!d.ground) picks.push(m);
    if (!old.length) (b.meshes ||= []).push(m);
    if (built) continue;
    if (!NEEDWALK) continue;
    if (d.walk && d.solid) { if (d.steps ? isStep : !/hedge|ixora|leaf/.test(mat.name)) floors.add(g); } else if (d.walk) { floors.add(g); if (!d.ground) rails.push(m); }
    if (d.stairs) floors.add(g, (x, z) => onStairs(x, z, d.stairs, 4));
    if (!isStep) all.push(g); else if (d.filled) filled.add(g);
  }
  for (const [q, list] of plain) { const m = place(new THREE.Mesh(tidy(mergeGeometries(list), false), joinMaterial(+q)), frame); m.castShadow = m.receiveShadow = true; m.userData.b = b; group.add(m); m.updateMatrixWorld(); picks.push(m); if (!old.length) (b.meshes ||= []).push(m); }
  if (d.stairs && !built && NEEDWALK) stairs.push(...d.stairs);
  if (d.solid && !built && NEEDWALK) { const key = gridKey(d, text), q = window.BAKE ? null : (await bakedGrids())[d.file]; if (q?.[0] === key) solids.push(unpackGrid(q[1], box)); else { if (!window.BAKE) console.warn('走路格子要重算：' + d.file); const g = await solidGrid(all, box, d.base, d.block, window.BAKE ? 1e9 : 300); solids.push(g); window.BAKE?.push([d.file, key, g]); } }
  const small = d.small ? group.children.filter(m => new RegExp(d.small[0]).test(m.material.name)) : null;   // small：[材質名稱, 距離]，腳踏車這類小東西只有近處才畫，遠處看不出來
  const sim = sims.get(d.file) || null, rec = { d, b, group, old, box, small, sim, far: (d.far || 700) * (touch ? .45 : 1), always: !old.length };
  group.visible = false; scene.add(group); details.push(rec); if (sim) sim.full = rec; lod.key = ''; swapDetails();   // 看得到的才會在 swapDetails 裡重算陰影
}
// 有貼圖版的建築：一開始就放好貼圖版，原本的方塊不再出現
async function placeFars(names) {
  for (const q of pending) { if (!names.has(q.d.file) || sims.has(q.d.file)) continue; const mesh = await farMesh(q.d.file, () => download('far.json'), touch ? 4 : 16, tier > 0 ? .5 : 1, LOAD.free).catch(e => (note(e), null)); if (!mesh) continue;
    mesh.traverse(m => { m.userData.b = q.b; picks.push(m); }); mesh.visible = true; scene.add(mesh); q.old.forEach(b => showBase(b, false)); sims.set(q.d.file, { mesh, box: q.box, full: null }); if (sims.size % 10 === 0) { tell(); await tick(); } }
}
// 手機：離開夠遠的照片版整棟釋放，省記憶體；走回來會再載入。擋路和地板的資料很小，留著
const KEEP = T ? T.keep : 1e9;
const own = q => q.d.solid && !q.d.ground && !lone(q);
function release() {
  const mine = details.filter(own).map(q => [q.box.distanceToPoint(camera.position), q]).sort((a, b) => a[0] - b[0]), over = new Set(mine.slice(T.n).map(a => a[1]));
  for (let i = details.length; i--;) {
    const q = details[i]; if (!own(q) || !over.has(q) && q.box.distanceToPoint(camera.position) < KEEP) continue;
    if (q.sim) { q.sim.full = null; q.sim.mesh.visible = true; } else if (q.group.visible) q.old.forEach(b => showBase(b, true)); q.group.visible = false;
    q.group.traverse(m => { if (!m.isMesh) return; const k = picks.indexOf(m); if (k >= 0) picks.splice(k, 1); m.geometry.dispose(); if (m.material === groundMat) return; /* 地面的材質是共用的，放掉會讓整片地面變黑 */ for (const t of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap']) dropTexture(m.material[t]); if (!m.material.userData.shared) m.material.dispose(); });
    if (!q.old.length) q.b.meshes = []; scene.remove(q.group); details.splice(i, 1); pending.push({ d: q.d, b: q.b, old: q.old, box: q.box, tries: 0, built: true }); shadowDirty = true;
  }
}
function swapDetails() {
  for (const q of details) if (q.small) { const on = q.box.distanceToPoint(camera.position) < q.d.small[1] * (touch ? .4 : 1) * (q.small[0]?.visible ? 1.1 : 1); if (on !== q.small[0]?.visible) { for (const m of q.small) m.visible = on; shadowDirty = true; } }
  // 一棟只畫一層：完整模型載入後，原本的方塊就不再出現（方塊的窗戶是通用圖案，和模型對不上）。visible 一定要是 true 或 false：three.js 把 undefined 當成看得見，以前超過距離時兩層疊在一起畫，窗戶整片閃
  for (const q of details) {
    const d = q.box.distanceToPoint(camera.position);
    if (q.sim) { const near = d < FAR.at * (q.group.visible ? 1.1 : 1); if (near !== q.group.visible) { q.group.visible = near; q.sim.mesh.visible = !near; shadowSoon(); } continue; }   // 兩種剛好只出現一種；完整模型還沒到以前一直是貼圖版
    const on = !!(q.old.length && !q.d.far || d < q.far * (q.group.visible ? 1.1 : 1) || q.always && d < 3000 || q.d.always); if (on === q.group.visible) continue; q.group.visible = on; q.old.forEach(b => showBase(b, !on)); shadowSoon();
  }
}

/* ---------- 長椅 ----------
   benches.json：models 是 base64 的 glb，items 是 [第幾種, x, z, 朝向角度]。固定的東西，不受「動態效果」影響。 */
async function loadBenches() {
  const q = JSON.parse(await (await download('benches.json')).text()), up = V(0, 1, 0), one = V(1, 1, 1); let k = 0;
  for (const b64 of Object.values(q.models)) {
    const my = q.items.filter(i => i[0] === k), sc = (await parse64(b64)).scene; k++; sc.updateMatrixWorld(true);
    sc.traverse(m => { if (!m.isMesh) return; const im = new THREE.InstancedMesh(worldGeometry(m), m.material, my.length); my.forEach(([, x, z, a], i) => im.setMatrixAt(i, new THREE.Matrix4().compose(V(x, ground(x, z), z), new THREE.Quaternion().setFromAxisAngle(up, a * Math.PI / 180), one))); im.castShadow = im.receiveShadow = true; scene.add(im); });
  }
  shadowSoon();
}

/* ---------- 校園周圍的道路、地面和路名 ----------
   around.json：roads、land 是 base64 的 glb，names 是路名位置，由 pack_around.py 產生。第一個畫面出來後才下載。 */
const roadNames = []; let namesOn = true;
async function loadAround() {
  const A = JSON.parse(await (await download('around.json')).text());
  for (const [k, lift] of [['land', 0], ['roads', -2]]) {
    const by = new Map(), sc = (await parse64(A[k])).scene; sc.updateMatrixWorld(true);
    sc.traverse(m => { if (!m.isMesh) return; const M = m.material; if (!by.has(M)) by.set(M, []); by.get(M).push(worldGeometry(m, true)); });
    for (const [M, list] of by) {
      const g = mergeGeometries(list), n = blenderOnly(M), line = /line/.test(M.name); if (n?.noise_color_a) noisy(M, n.noise_color_a, n.noise_color_b, n.noise_scale_per_m); wallDetail(M);
      if (M.name === 'road_concrete') M.color.setRGB(.36, .345, .30); M.side = THREE.DoubleSide; if (lift) Object.assign(M, { polygonOffset: true, polygonOffsetFactor: line ? -4 : lift, polygonOffsetUnits: line ? -4 : lift });
      const mesh = new THREE.Mesh(g, M); mesh.receiveShadow = true; scene.add(mesh); if (NEEDWALK && M.name === 'asphalt') floors.add(g);
    }
  }
  if (farLand) farLand.position.y = -5; // 原本的平地在 27 公尺，會蓋過西北邊較低的地面
  const rank = { motorway: 0, secondary: 1, tertiary: 2, motorway_link: 3 };
  for (const q of A.names.sort((a, b) => (rank[a.kind] ?? 4) - (rank[b.kind] ?? 4))) { const el = document.createElement('span'); el.textContent = q.name; el.className = rank[q.kind] < 2 ? 'big' : ''; el.hidden = true; $('roads').append(el); roadNames.push({ el, p: V(q.x, q.y + 6, q.z), rank: rank[q.kind] ?? 4 }); }
}
// 路名：俯瞰而且離地 40 公尺以上才顯示。主要道路優先，互相重疊或離太遠的先藏起來
const np = new THREE.Vector3();
function showNames() {
  const p = camera.position, up = p.y - ground(p.x, p.z), on = namesOn && !walking && up > 40, used = [], W = innerWidth, H = innerHeight;
  for (const q of roadNames) {
    let ok = on; const d = p.distanceTo(q.p); if (ok) { np.copy(q.p).project(camera); ok = np.z < 1 && Math.abs(np.x) < .97 && Math.abs(np.y) < .95 && d < [6000, 4500, 3200, 2600, 2000][q.rank]; }
    if (ok) { const x = (np.x + 1) / 2 * W, y = (1 - np.y) / 2 * H, w = q.el.textContent.length * (q.rank < 2 ? 9 : 8) + 10; ok = !used.some(u => Math.abs(u[0] - x) < u[2] + w && Math.abs(u[1] - y) < 26); if (ok) { used.push([x, y, w]); q.el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%)`; } }
    if (q.el.hidden === ok) q.el.hidden = !ok;
  }
}

/* ---------- 點建築 ---------- */
const ray = new THREE.Raycaster(), hi = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: 0xb01cb6, transparent: true, opacity: .42, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide }));
hi.visible = false; scene.add(hi);
// 學校的正式介紹：intros.json 是 { 檔名: [正式名稱, 介紹, [[來源, 網址]…]] }，由 tools/pack_intros.py 產生；只有名稱的就只顯示名稱
let intros = {}, chosen = null;
function select(b) {
  chosen = b;
  hi.visible = !!b; $('info').hidden = !b; if (!b) return;
  const shape = b.meshes?.length ? b.meshes.map(plainShape) : b.geos;
  if (shape.length) { hi.geometry.dispose(); hi.geometry = mergeGeometries(shape); } else hi.visible = false;
  const h = parseFloat(b.ex.height), f = parseInt(b.ex.floors), box = $('info'), q = intros[b.file] || [];
  box.querySelector('h2').textContent = b.named ? q[0] || b.ex.label : '沒有名稱的建築';
  const p = box.querySelector('p'); p.textContent = q[1] || ''; p.hidden = !q[1];
  const src = $('src'); src.hidden = !q[2]?.length; src.replaceChildren('資料來源：', ...(q[2] || []).flatMap(([t, u], i) => { const a = document.createElement('a'); a.textContent = t; a.href = u; a.target = '_blank'; a.rel = 'noopener noreferrer'; return i ? ['、', a] : [a]; }));
  $('note').textContent = [h ? `高約 ${h.toFixed(1)} 公尺` : '', f ? `${f} 層` : '', STATUS[b.ex.status], b.ex.landmark ? b.ex.photos ? '依照片製作' + (b.ex.guessed ? `。推測的部分：${b.ex.guessed}` : '') : b.ex.guessed || '推測' : b.ex.facade_source === '推測' ? '外牆是推測的' : '外牆照照片'].filter(Boolean).join('，');
  $('noteB').hidden = false; showNote(false); box.scrollTop = 0;
}
// 建模時的說明（哪裡是推測的）收在按鈕後面，每次點新的建築都先收起來
const showNote = on => { $('note').hidden = !on; $('noteB').setAttribute('aria-expanded', on); };
function pick(e) {
  const r = renderer.domElement.getBoundingClientRect();
  ray.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), camera);
  const hit = ray.intersectObjects(picks.filter(m => m.visible && m.parent?.visible))[0]; if (!hit) return select(null);
  const P = new THREE.Vector3(); // 被山擋住的不算
  for (let d = 2; d < hit.distance - 6; d += 4) { ray.ray.at(d, P); if (P.y < ground(P.x, P.z) - 1) return select(null); }
  select(hit.object.userData.b || hit.object.userData.ranges.find(q => hit.faceIndex >= q.start && hit.faceIndex < q.end)?.b);
}

/* ---------- 視角 ---------- */
let fly;
function goTo(target, pos) {
  if (walking) setWalk(false);
  if (matchMedia('(prefers-reduced-motion:reduce)').matches) { controls.target.copy(target); camera.position.copy(pos); return; }
  fly = { t: 0, a: controls.target.clone(), b: target, p: camera.position.clone(), q: pos };
}
function focus(b) { const w = b.view; if (w) { goTo(V(w[0], w[1], w[2]), V(w[3], w[4], w[5])); return select(b); } const c = b.box.getCenter(new THREE.Vector3()), s = b.box.getSize(new THREE.Vector3()).length(); goTo(c, c.clone().add(new THREE.Vector3(-.35, .55, -.85).normalize().multiplyScalar(Math.max(110, s * 1.7)))); select(b); }
const V = (x, y, z) => new THREE.Vector3(x, y, z);
// 打開網頁的第一個畫面：正門外的上空往南看整個校園（Jimmy 指定的視角）。直式畫面窄，沿同一方向退後、升高
const opening = () => { const k = THREE.MathUtils.clamp((1.35 - innerWidth / innerHeight) / .8, 0, 1); return { t: V(343, 60, 50), p: V(766, 153, -406).add(V(105, 45, -113).multiplyScalar(k)) }; };
function noWalk(b) { if (!WALK) { b.disabled = true; b.title = '暫時停用'; } }
const GROUPS = [ // 跳轉按鈕，依類別分組：[名稱, 看的點, 鏡頭位置]
  ['俯瞰', [['北側全景', V(330, 60, 60), V(820, 420, -760)], ['南側全景', V(250, 70, 250), V(-350, 480, 1080)], ['周圍道路', V(380, 60, 330), V(380, 2250, 1500)]]],
  ['校門', [['正門', V(674.6, 59.6, -249.4), V(681.4, 59.6, -258.4)], ['清華園門', V(389, 60, -36.4), V(383, 60.2, -36.4)], ['南門', V(-148.7, 89.6, 919.9), V(-155.6, 90.4, 926.8)]]],
  ['景點', [['成功湖', V(555, 58, 110), V(690, 135, -80)], ['進步碼頭', V(464, 56.2, 67), V(452.5, 60.5, 80.6)], ['環湖木棧道', V(560, 57.2, 136), V(590, 62.2, 122)]]],
  ['教學大樓（北側）', [['工程一館', V(600, 64.1, -85), V(590, 57.7, -112)], ['化工館', V(515, 64.4, -200), V(558, 56.6, -168)], ['台達館', V(217, 65.4, -157), V(240, 56.9, -160)], ['教育館', V(362, 60.7, -142), V(338, 59.4, -125)], ['物理館', V(215, 80, 15), V(260, 95, 90)], ['物理館大門', V(250, 63, 11.5), V(268, 60, 11.5)], ['化學館', V(597, 70, -210), V(556, 60, -112)], ['綜合二館', V(337, 72, 8), V(337, 82, 66)], ['綜合三館', V(342, 70, -80), V(342, 59, -128)], ['綜合四館', V(688, 60.2, -140), V(716, 70.4, -176)], ['材料科技館', V(168, 59.8, -216), V(168, 64.8, -187)], ['劉炯朗館', V(212, 79.8, -70), V(270, 90.8, -62)], ['蒙民偉樓', V(194, 71.9, 92), V(235, 75.3, 60)], ['工程三館', V(255, 59.5, -212), V(254, 64.6, -178)], ['科儀中心', V(604, 64, -24), V(574, 67.2, -24)]]],
  ['教學大樓（南側）', [['人社館', V(-47.5, 92.5, 451), V(-40, 90.6, 443.5)], ['工科館', V(82, 86.3, 373), V(86, 88.8, 425)], ['生醫環科館', V(122, 93.7, 585), V(122, 89.1, 640)], ['生命科學二館', V(-28, 94.5, 555), V(-70, 113.6, 505)], ['台積館', V(-190, 109, 848), V(-125, 119.6, 875)], ['清華實驗室', V(-42, 107.9, 962), V(-20, 104, 1015)], ['生命科學一館', V(20, 89.8, 515), V(-10, 109.2, 462)], ['生物科技館', V(108, 79.5, 503), V(122, 91.2, 536)], ['綠能大樓', V(132, 84.8, 412), V(185, 86.7, 448)], ['竹師教育學院', V(104.2, 103.2, 986.1), V(192.4, 111.2, 1080.7)]]],
  ['圖書館、行政和運動', [['旺宏館', V(474, 65.4, -127), V(516, 60.8, -92)], ['行政大樓', V(436, 62.6, -34), V(458, 60.3, -16)], ['風雲樓', V(460, 71.2, 230), V(432, 75.3, 196)], ['新體育館', V(128, 71.1, 94), V(112, 70.3, 100)], ['校友體育館', V(-30, 69.1, -95), V(-14, 64.6, -78)]]],
  ['宿舍', [['清齋', V(320, 100, 350), V(380, 112, 290)], ['儒齋', V(457, 96, 418), V(447, 104, 340)], ['學齋', V(316, 98, 488), V(385, 104, 470)], ['碩齋', V(686.8, 82.5, 360.5), V(722.3, 110.8, 274.7)], ['鴻齋', V(373.8, 95.1, 431.7), V(400.7, 111, 366.7)], ['誠齋', V(396.4, 88.7, 334.9), V(346.6, 103.4, 314.2)], ['義齋', V(392, 91.1, 365.7), V(339.7, 91.4, 344)], ['華齋', V(409.1, 77.6, 288.8), V(367.8, 88.6, 271.7)], ['信齋 A', V(572.7, 85.1, 354.3), V(565.8, 81.5, 339.9)], ['信齋 B', V(557, 88.3, 376.1), V(541.1, 95.8, 414.4)], ['信齋 C', V(524.8, 88.9, 390.7), V(509.4, 96.1, 427.9)], ['禮齋', V(533.8, 89.3, 361.3), V(557.5, 105.7, 304)], ['仁齋和實齋', V(525, 84.3, 317), V(560, 95.5, 275)], ['實齋交誼廳', V(470, 78, 298), V(500, 80, 290)], ['明齋', V(320.2, 67.4, 182.9), V(271.8, 83.8, 162.8)], ['平齋', V(315.6, 67.8, 198.4), V(269, 83.6, 179.1)], ['善齋', V(349.5, 68.7, 242.9), V(379.9, 78.1, 230.3)], ['新齋', V(290.4, 98.8, 296.3), V(261, 113.4, 225.5)], ['雅齋', V(178, 76, 185), V(186, 84, 230)], ['靜齋', V(122.4, 75.8, 204.1), V(150.9, 100.2, 135.2)], ['慧齋', V(124.7, 71.9, 248.9), V(183.2, 94.4, 224.6)], ['文齋', V(74.8, 80.7, 260.1), V(126.3, 79.3, 281.5)]]],
  ['生活、藝文和運動', [['大禮堂', V(386.7, 64.6, 81.5), V(419.9, 69.1, 76)], ['合勤演藝廳', V(408.2, 62.7, -11.2), V(387.1, 80.8, -62.3)], ['水木生活中心', V(423.5, 67.7, 230.3), V(430.6, 69, 197.3)], ['小吃部', V(305, 64.7, 130.7), V(303.4, 62.9, 101.8)], ['小吃部旁玻璃屋', V(327.8, 64.8, 163.1), V(364.9, 78, 147.7)], ['社團辦公室', V(415.2, 64, 132.9), V(475.4, 87.4, 108)], ['桌球館', V(146, 68.3, 10), V(112, 71.4, 18)], ['游泳池', V(142.4, 64.4, -68.2), V(72, 73.4, -68.2)], ['室內網球場', V(26.4, 63, -218.3), V(-30.3, 81.4, -241.9)], ['名人堂', V(282.7, 64.6, 45), V(328.4, 79.9, 26.1)], ['文學館', V(1.1, 97.8, 394.2), V(-15.1, 106.3, 355.1)], ['宏亮美術館', V(-26.3, 94, 858), V(49.8, 121.8, 889.5)], ['捷英文物館', V(66, 98, 920), V(45, 106, 965)], ['藝術工坊', V(414.4, 56.8, -225.2), V(407.5, 57.6, -241.7)], ['陶藝教室', V(495.9, 57.6, -278.7), V(503.8, 56, -297.8)], ['清華會館', V(98.7, 61.3, -408.5), V(71.1, 74.3, -341.9)], ['第二招待所', V(116.3, 61.2, -280.2), V(119.5, 60.3, -260)], ['BTB+', V(473.4, 85.1, 355.5), V(479.5, 85.2, 340.7)], ['T-house', V(473, 86.1, 364), V(490, 94.5, 378)], ['三合院', V(69, 87, 903), V(45, 100, 890)]]],
  ['球場和運動場', [['球場全景', V(30, 60, -40), V(330, 330, 60)], ['田徑場', V(-5, 65, 16), V(95, 105, 95)], ['司令台', V(56, 67.5, 18), V(20, 68.5, 18)], ['攀岩場', V(36, 71, 100), V(8, 73, 72)], ['棒球場', V(45, 60, -140), V(-40, 95, -85)], ['籃球場', V(122, 57, -170), V(168, 84, -215)], ['排球場', V(80, 66, 61), V(122, 86, 100)], ['室外網球場', V(-26, 56, -216), V(-75, 82, -170)], ['溜冰場', V(430, 60.5, 207.5), V(408, 72, 186)]]],
  ['裝置藝術和亭子', [['葉子', V(-161.5, 93.5, 768), V(-146, 95, 784)], ['三腳鐘', V(486, 58.8, -34), V(473, 60.8, -34)], ['旗桿與升旗臺', V(516.3, 62, -62.4), V(500, 63, -48)], ['昇華', V(66, 67, -24), V(82, 70, -24)], ['無聲的對話', V(46.4, 82.5, 430), V(38, 83.5, 440)], ['鳳凰', V(374, 60.6, 52.6), V(379.7, 61.6, 58.3)], ['堅毅之心', V(478, 57.7, -82.6), V(471, 59, -74)], ['日晷', V(537.7, 56.5, -182.7), V(527, 61, -171)], ['對奕對藝', V(22, 84.5, 815), V(11.4, 88.5, 825.6)], ['清鏡', V(353.5, 60, -33), V(343, 60.5, -44)], ['沉思者', V(501.5, 57.3, -131.5), V(497, 58.4, -127)], ['痕', V(336, 59, -86.3), V(331, 60.5, -82)], ['清齋公共藝術', V(336.5, 82.5, 354), V(325.9, 85.5, 364.6)], ['易．翼', V(596, 58, -86), V(596, 59.5, -97)], ['奕園石碑', V(134, 75.5, 679), V(143, 77, 676)], ['奕園緣起碑', V(62, 77, 715.6), V(68, 78, 710)], ['舊日晷', V(248.2, 56, -117.9), V(253.8, 57, -111.9)], ['壬戌亭', V(262, 57, -78), V(250, 60, -64)], ['梅亭', V(20, 81, 181), V(28.5, 83, 189.5)], ['月涵亭', V(-3.7, 91.5, 255), V(8.3, 94.5, 243)], ['奕亭', V(50.4, 78, 717.5), V(38, 81, 705)]]],
  ['研究和其他設施', [['原子爐', V(187.2, 80.4, 502.2), V(221.1, 106.7, 420.2)], ['同位素館', V(208.4, 76.3, 551.4), V(275.7, 98.1, 579.2)], ['加速器館', V(203.5, 77.7, 622.2), V(180.3, 96.8, 566.2)], ['高能光電', V(168, 84.9, 623.6), V(148.6, 80.8, 670.5)], ['動機化學', V(515.2, 60.8, -260.6), V(611.1, 96.7, -300.4)], ['合金實驗館', V(3, 58.8, -252.8), V(-48.7, 77.4, -231.3)], ['材料實驗館', V(70.2, 62.8, -245.6), V(92.4, 64.7, -299.4)], ['創新育成中心', V(-99.2, 108, 910.4), V(-203.6, 108.5, 953.6)], ['舊創新育成中心', V(656.8, 61.7, -86.2), V(628.9, 86, -153.5)], ['自強樓', V(165, 56, -284), V(185, 62, -259)], ['莊敬樓', V(62, 56, -318), V(18, 72, -345)], ['醫輔中心', V(429.1, 61.5, -201.5), V(383.3, 75.9, -220.5)], ['駐警隊', V(168.2, 72.5, 303.7), V(141.5, 70.9, 314.7)], ['機車塔', V(554.5, 59.3, -310.1), V(487.7, 82, -337.8)], ['電工房', V(262.7, 66.9, 170.5), V(229.7, 79.1, 156.8)], ['北區廢水處理廠', V(242.3, 56.8, -267.1), V(216.9, 55.3, -277.6)], ['南區廢水處理廠', V(179.2, 81, 711.8), V(193, 90.2, 678.5)], ['配水池', V(-267.1, 106.6, 593.8), V(-310.4, 123.9, 611.7)], ['女廁所', V(-219.4, 93.3, 858.6), V(-225.8, 93.5, 874.1)]]],
];
for (const [i, [g, list]] of GROUPS.entries()) { // 平常只展開第一組，免得面板太長
  const d = document.createElement('details'), h = document.createElement('summary'), r = document.createElement('div'); d.className = 'grp'; d.open = i < 1; d.name = 'places'; h.textContent = g; r.className = 'row'; d.append(h, r); $('places').append(d);
  for (const [n, t, p] of list) { const b = document.createElement('button'); b.textContent = n; b.onclick = () => { select(null); goTo(t.clone(), p.clone()); }; r.append(b); }
  if (g === '景點') { const b = document.createElement('button'); b.textContent = '走克恭橋'; noWalk(b); b.onclick = () => { select(null); setWalk(true, BRIDGE); }; r.append(b); }
}
const BRIDGE = [475.9, 106.6, 505.6, 86.4]; // 橋頭位置和面向的寄梅亭
const key = {}, eye = { yaw: 0, pitch: 0, y: 0 }, stick = { x: 0, y: 0 };
const hint = () => $('hint').textContent = walking ? (touch ? '左下搖桿走動，拖曳畫面轉頭。' : 'W A S D 或方向鍵走動，按住 Shift 加速，拖曳畫面轉頭。') : (touch ? '單指旋轉，雙指縮放和平移，點建築看名稱。' : '左鍵旋轉，滾輪縮放，右鍵平移，點建築看名稱。');
// 腳下的高度：在目前高度往上半步以內，找最高的可走面（橋面、亭子地板、路、地面）。欄杆和水面不能走
const STEP = .9, wall = new THREE.Raycaster();
function floorAt(x, z, from = eye.to) {
  for (const r of stairs) if (r.length > 5 && onStairs(x, z, [r])) { const l = Math.hypot(r[2] - r[0], r[3] - r[1]), f = ((x - r[0]) * (r[2] - r[0]) + (z - r[1]) * (r[3] - r[1])) / l / l; return r[5] + (r[6] - r[5]) * f; }
  const wet = at(x, z) === 2; let y = wet ? -1e9 : ground(x, z), water = -1e9; from ??= ground(x, z) + 2.5;
  if (wet) for (const h of waters.at(x, z)) water = Math.max(water, h);
  for (const h of filled.at(x, z)) if (h > from + STEP) return null;
  for (const h of floors.at(x, z)) { if (h > from + STEP && h < from + 1.75) return null; if (h <= from + STEP && h > water + .02) y = Math.max(y, h); }
  return y < -1e8 ? null : y;
}
const clearWay = (p, dx, dz) => { if (!rails.length || !(dx || dz)) return true; const d = V(dx, 0, dz).normalize(); const base = Math.max(eye.to, floorAt(p.x + d.x * .45, p.z + d.z * .45) ?? eye.to); for (const h of [.5, .95]) { wall.set(V(p.x, base + h, p.z), d); wall.far = .55; if (wall.intersectObjects(rails, false).length) return false; } return true; };
const free = (x, z) => onStairs(x, z) ? floorAt(x, z) !== null : !solids.some(s => s.hit(x, z)) && (at(x, z) !== 1 || filled.at(x, z).length > 0) && at(x, z) !== 4 && floorAt(x, z) !== null; // 建築範圍內只有鋪面（門廊、挑空廣場）能走
function setWalk(on, spot) {
  if (on && !WALK) return;
  eye.to = undefined;
  walking = on; controls.enabled = !on; fly = null; $('walk').setAttribute('aria-pressed', on); $('orbit').setAttribute('aria-pressed', !on); $('stick').hidden = !(on && touch); hint();
  if (on) {
    let { x, z } = controls.target; const d = controls.target.clone().sub(camera.position); eye.yaw = Math.atan2(-d.x, -d.z); eye.pitch = 0;
    if (spot) { [x, z] = spot; eye.yaw = Math.atan2(x - spot[2], z - spot[3]); } else search: for (let r = 0; r < 400; r += 3) for (let a = 0; a < 6.28; a += .4) { const X = x + Math.cos(a) * r, Z = z + Math.sin(a) * r; if (free(X, Z) && [[8, 0], [-8, 0], [0, 8], [0, -8]].every(([p, q]) => free(X + p, Z + q))) { x = X; z = Z; break search; } }
    eye.to = floorAt(x, z) ?? ground(x, z); camera.position.set(x, eye.to + 1.65, z); eye.y = camera.position.y; if (innerWidth < 760) $('panel').open = false; $('view').focus();
  } else { const f = V(-Math.sin(eye.yaw), 0, -Math.cos(eye.yaw)); controls.target.copy(camera.position); camera.position.addScaledVector(f, -150).y += 110; camera.up.set(0, 1, 0); }
  camera.fov = on ? 62 : 48; camera.updateProjectionMatrix(); fitShadow(true);
}
// 加速時一步會超過薄牆的厚度，所以拆成每步不到 0.2 公尺
function stepWalk(dt) { const n = Math.ceil((key.ShiftLeft || key.ShiftRight ? 22 : 6) * dt / .2); for (let i = 0; i < n; i++) stepOnce(dt / n); }
function stepOnce(dt) {
  let f = (key.KeyW || key.ArrowUp ? 1 : 0) - (key.KeyS || key.ArrowDown ? 1 : 0) - stick.y, s = (key.KeyD || key.ArrowRight ? 1 : 0) - (key.KeyA || key.ArrowLeft ? 1 : 0) + stick.x;
  const l = Math.hypot(f, s); if (l > 1) { f /= l; s /= l; }
  const v = (key.ShiftLeft || key.ShiftRight ? 22 : 6) * dt, c = Math.cos(eye.yaw), n = Math.sin(eye.yaw), dx = (-n * f + c * s) * v, dz = (-c * f - n * s) * v, p = camera.position;
  if (l) { const w = .45; if (free(p.x + dx + Math.sign(dx) * w, p.z) && clearWay(p, dx, 0)) p.x += dx; if (free(p.x, p.z + dz + Math.sign(dz) * w) && clearWay(p, 0, dz)) p.z += dz; eye.to = floorAt(p.x, p.z) ?? eye.to; }
  eye.y += ((eye.to ?? eye.y - 1.65) + 1.65 - eye.y) * Math.min(1, dt * 12); p.y = eye.y; camera.rotation.set(eye.pitch, eye.yaw, 0, 'YXZ');
}

/* ---------- 操作 ---------- */
const cv = renderer.domElement; let press;
cv.addEventListener('pointerdown', e => { $('view').focus({ preventScroll: true }); fly = null; if (e.isPrimary) press = { x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, id: e.pointerId, far: 0 }; else if (walking && !press) press = { x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, id: e.pointerId, far: 0 }; else if (press) press.far = 99; if (walking) cv.setPointerCapture(e.pointerId); });
cv.addEventListener('pointermove', e => { if (!press || e.pointerId !== press.id) return; press.far = Math.max(press.far, Math.hypot(e.clientX - press.x, e.clientY - press.y)); if (walking) { eye.yaw += (e.clientX - press.lx) * .004; eye.pitch = THREE.MathUtils.clamp(eye.pitch + (e.clientY - press.ly) * .004, -1.3, 1.3); } press.lx = e.clientX; press.ly = e.clientY; });
cv.addEventListener('pointerup', e => { if (press?.id !== e.pointerId) return; if (press.far < 6 && e.button === 0) pick(e); press = null; });
cv.addEventListener('pointercancel', () => press = null);
cv.addEventListener('wheel', () => fly = null, { passive: true });
addEventListener('keydown', e => { if (/INPUT/.test(e.target.tagName)) return; key[e.code] = true; if (walking && /^Arrow/.test(e.code)) e.preventDefault(); if (e.code === 'Escape') select(null); });
addEventListener('keyup', e => key[e.code] = false); addEventListener('blur', () => { for (const k in key) key[k] = false; });
{ const S = $('stick'), k = S.firstElementChild, move = e => { const r = S.getBoundingClientRect(); let x = (e.clientX - r.left) / r.width * 2 - 1, y = (e.clientY - r.top) / r.height * 2 - 1; const l = Math.max(1, Math.hypot(x, y)); stick.x = x / l; stick.y = y / l; k.style.transform = `translate(${stick.x * 34}px,${stick.y * 34}px)`; }, end = () => { stick.x = stick.y = 0; k.style.transform = ''; };
  S.addEventListener('pointerdown', e => { e.preventDefault(); S.setPointerCapture(e.pointerId); move(e); }); S.addEventListener('pointermove', e => S.hasPointerCapture(e.pointerId) && move(e)); S.addEventListener('pointerup', end); S.addEventListener('pointercancel', end); }
$('orbit').onclick = () => walking && setWalk(false); $('walk').onclick = () => walking || setWalk(true); noWalk($('walk'));
$('hour').oninput = e => setHour(+e.target.value);
$('trees').onclick = () => setTrees(!treesOn);
$('walls').onclick = e => { const v = e.currentTarget.getAttribute('aria-pressed') !== 'true'; e.currentTarget.setAttribute('aria-pressed', v); setWallDetail(v); };
const setAO = on => { aoOn = on; $('ao').setAttribute('aria-pressed', on); if (!on) ao.free(); }, setGrade = on => { renderer.toneMappingExposure = on ? -1 : 1; $('grade').setAttribute('aria-pressed', on); };
setAO(aoOn); $('ao').onclick = () => setAO(!aoOn); $('grade').onclick = () => setGrade(renderer.toneMappingExposure > 0);
const setRefl = on => { lake?.set(on); $('refl').setAttribute('aria-pressed', on); }; $('refl').onclick = () => setRefl(!lake?.on);
$('moving').onclick = () => setMoving(!moving);
$('names2').onclick = e => { namesOn = !namesOn; e.currentTarget.setAttribute('aria-pressed', namesOn); };
$('level').onchange = e => { level = e.target.value; };
$('info').querySelector('.x').onclick = () => select(null); $('noteB').onclick = () => showNote($('note').hidden);
$('find').onchange = e => { const q = e.target.value.trim(); if (!q) return; const name = b => intros[b.file]?.[0] || '', b = buildings.find(b => b.named && (b.ex.label === q || name(b) === q)) || buildings.find(b => b.named && (b.ex.label.includes(q) || name(b).includes(q))); if (b) focus(b); else { select(null); $('info').hidden = false; $('info').querySelector('h2').textContent = '找不到這棟建築'; $('src').hidden = $('noteB').hidden = $('note').hidden = true; $('info').querySelector('p').hidden = false; $('info').querySelector('p').textContent = `沒有名稱含「${q}」的建築，試試簡短一點的字。`; } };

/* ---------- 流暢度 ---------- */
let benching = false;
const pause = () => new Promise(r => setTimeout(r, 0));
async function bench() { // 連續算圖並等顯示晶片畫完，不受螢幕更新率限制
  benching = true; $('bench').disabled = true; const gl = renderer.getContext(), px = new Uint8Array(4), p = camera.position.clone(), q = camera.quaternion.clone(), t = controls.target.clone(), N = 72, ms = [];
  const r = p.clone().sub(t), pivot = walking ? null : t;
  for (let i = -6; i < N; i++) {
    const a = i / N * Math.PI * 2; if (pivot) { camera.position.copy(r).applyAxisAngle(camera.up, a).add(pivot); camera.lookAt(pivot); } else camera.rotation.set(0, a, 0, 'YXZ');
    const s = performance.now(); draw(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); if (i >= 0) ms.push(performance.now() - s);
    if (i % 4 === 0) await pause();
  }
  camera.position.copy(p); camera.quaternion.copy(q); ms.sort((a, b) => a - b); const avg = ms.reduce((a, b) => a + b) / N, slow = ms[Math.floor(N * .95)];
  $('benchOut').hidden = false; $('benchOut').textContent = `極限約 ${Math.round(1000 / avg)} 張/秒（不受螢幕更新率限制）。每張 ${avg.toFixed(1)} 毫秒，較慢時 ${slow.toFixed(1)} 毫秒`;
  $('bench').disabled = false; benching = false; last = performance.now(); frames = 0; mark = last; return { avg, slow, tris: renderer.info.render.triangles, calls: renderer.info.render.calls };
}
$('bench').onclick = bench;
{ const gl = renderer.getContext(), x = gl.getExtension('WEBGL_debug_renderer_info'), n = String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER)); $('gpu').textContent = (n.match(/ANGLE \([^,]+, (?:ANGLE Metal Renderer: )?(.+?)(?: \(0x| Direct3D|,|\)$)/)?.[1] || n).trim(); }

/* ---------- 主迴圈 ---------- */
let last = performance.now(), frames = 0, mark = last, pumped = 0;
function resize() { const w = innerWidth, h = innerHeight; greet?.place(camera.fov, w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); renderer.setSize(w, h); }
addEventListener('resize', resize);
function frame(now) { try { step(now); } catch (e) { note(e); if (!frame.n) console.error(e); frame.n = (frame.n || 0) + 1; } }   // 一張畫面出錯不要讓整個迴圈停掉
function step(now) {
  if (diag.beat && !document.hidden && !diag.wasHidden) { const g = performance.now() - diag.beat; if (window.campus && g > (diag.gap || 0)) { diag.gap = g; diag.gapAt = diag.doing; } } diag.wasHidden = document.hidden; diag.beat = now; if (benching || renderer.getContext().isContextLost()) return; const dt = Math.min(.1, (now - last) / 1000); last = now;
  if (walking) stepWalk(dt);
  else {
    if (fly) { fly.t = Math.min(1, fly.t + dt / 1.6); const k = fly.t ** 2 * (3 - 2 * fly.t); controls.target.lerpVectors(fly.a, fly.b, k); camera.position.lerpVectors(fly.p, fly.q, k); if (fly.t === 1) fly = null; }
    controls.update(); const g = ground(camera.position.x, camera.position.z) + 4; if (camera.position.y < g) camera.position.y = g;
  }
  const near = walking ? .2 : THREE.MathUtils.clamp(camera.position.distanceTo(controls.target) * .02, .15, 20); if (Math.abs(near - camera.near) > near * .1) { camera.near = near; camera.updateProjectionMatrix(); }
  for (const m of waterMats) m.normalMap.offset.set(now * .000012, now * .000019); lake?.tick(now); if (moving) { lawnTick(now); for (const q of movers) q.update(now * .001, camera); }
  sky.position.copy(camera.position); fitShadow(); if (!T || now - pumped > T.gap && !busy.size) { pumped = now; if (touch) release(); if (!load.on) pump(); } draw(); showNames();
  if (++frames && now - mark > 1000) { { const f = frames * 1000 / (now - mark); $('fps').textContent = Math.round(f); if (now - mark < 1600 && now > 4000 && trees) { adapt(f); lake?.adapt(f); } $('fine').textContent = trees ? trees.near.reduce((a, m) => a + m.count, 0).toLocaleString() + ' 棵' : ''; } frames = 0; mark = now; $('tris').textContent = renderer.info.render.triangles.toLocaleString(); $('calls').textContent = renderer.info.render.calls; $('res').textContent = `${cv.width}×${cv.height}`; }
}
/* ---------- 3D 畫面被系統收回 ---------- */
const cv0 = renderer.domElement;
function overlay(text, button) { if (!text && load.on) { $('again').hidden = true; return tell(); } $('load').hidden = !text; $('msg').textContent = text || ''; $('again').hidden = !button; }
const view = () => ({ p: camera.position.toArray(), t: controls.target.toArray(), q: camera.quaternion.toArray(), walk: walking, hour: +$('hour').value });
const live = () => ({ s: Math.round((performance.now() - t0) / 1000), n: details.length, doing: diag.doing, mb: diag.mb || 0, tris: Math.round(renderer.info.render.triangles / 1e4), tier, hidden: document.hidden });
const save = end => { if (touch) { st.at = Date.now(); st.end = !!end; st.live = window.campus || end === undefined ? live() : st.live; store.set(st); } };
function reload() { if (window.campus) { st.cam = view(); st.camAt = Date.now(); } save(true); location.reload(); }
$('again').onclick = reload;
cv0.addEventListener('webglcontextlost', e => {
  e.preventDefault(); diag.lost++;
  if (!touch) return overlay('畫面被系統中斷，正在恢復…');
  renderer.setAnimationLoop(null); const old = st.log.filter(q => Date.now() - q.at < 6e5).length; st.log.push({ ...live(), at: Date.now(), why: '畫面被收回' });
  const go = () => { if (document.hidden) return document.addEventListener('visibilitychange', go, { once: true }); setTimeout(reload, 600); };
  if (document.hidden) { overlay('切到別的 app 時畫面被收回，正在重新載入…'); return go(); }
  if (pinned != null || tier >= 3 || old >= 4) { save(true); return overlay(`3D 畫面被手機收回（省記憶體等級 ${tier}）。${lossText(st.log.at(-1))}`, true); }
  st.auto = tier + 1; overlay(`3D 畫面被手機收回，改用更省記憶體的等級 ${tier + 1} 重新載入…`); go();
});
cv0.addEventListener('webglcontextrestored', async () => {   // 電腦版：重建環境光、陰影和地面圖
  if (touch) return;
  try {
    pmrem = new THREE.PMREMGenerator(renderer); envRT = null; tiny.dispose(); sun.shadow.map?.dispose(); sun.shadow.map = null; setHour(+$('hour').value); shadowAt = -1e9; lod.key = '';
    if (groundMat?.map) { const old = groundMat.map; groundMat.map = await groundImage('ground_cover.webp'); old.dispose(); }
  } catch (e) { note(e); }
  overlay('');
});
// 估計顯示記憶體：網格加貼圖
function gpuMB() {
  const G = new Set(), T = new Set(); let n = 0;
  const tex = t => { if (!t?.isTexture || T.has(t)) return; T.add(t); const i = wh(t); if (i.width) n += i.width * i.height * 4 * (t.generateMipmaps === false ? 1 : 1.33); };
  scene.traverse(m => { const g = m.geometry; if (!g) return; if (!G.has(g)) { G.add(g); for (const k in g.attributes) n += bytesOf(g.attributes[k]); n += bytesOf(g.index); } if (m.instanceMatrix) n += m.instanceMatrix.array.byteLength; for (const M of [m.material].flat()) for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'bumpMap']) tex(M[k]); });
  return Math.round((n + wallDetailBytes() + sun.shadow.mapSize.x ** 2 * 4 + cv0.width * cv0.height * (T && !T.aa ? 12 : 40)) / 1e6);
}
const lossText = q => `開啟後 ${q.s} 秒、${q.n} 棟、${q.doing}、約 ${q.mb} MB、${q.tris} 萬面${q.hidden ? '、在背景' : ''}`;
function showDiag() {
  diag.mb = gpuMB(); const a = st.log[0], z = st.log.at(-1); $('diag').textContent = `${VER}${OFF.length ? '・關掉 ' + OFF.join('、') : ''}・等級 ${tier}${pinned != null ? '（指定）' : ''}・${$('gpu').textContent}\n約 ${diag.mb} MB・${details.length} 棟・${Math.round(renderer.info.render.triangles / 1e4)} 萬面`
    + (a ? `\n中斷 ${st.log.length} 次。第一次（等級 ${a.tier}，${a.why}）：${lossText(a)}${z !== a ? `\n最近（等級 ${z.tier}）：${lossText(z)}` : ''}` : '\n中斷 0 次') + (load.s ? `\n開啟 ${load.s.toFixed(1)} 秒` : '') + `\n最長停頓 ${((diag.gap || 0) / 1000).toFixed(1)} 秒（${diag.gapAt || '—'}）` + (diag.err ? `\n錯誤：${diag.err}` : '');
  if (!document.hidden) save(false);
}
if (touch) {
  $('diag').hidden = false; $('tierBox').hidden = false; $('tier').value = pinned != null ? pinned : 'auto';
  $('tier').onchange = e => { st.pick = e.target.value === 'auto' ? null : +e.target.value; st.auto = 0; st.log = []; try { history.replaceState(null, '', location.pathname); } catch { /* 內嵌時不能改網址 */ } reload(); };
  addEventListener('pagehide', () => save(true)); document.addEventListener('visibilitychange', () => window.campus && save(document.hidden)); let stall = 0;
  setInterval(() => { if (!window.campus) return save(false); if (renderer.getContext().isContextLost()) return; showDiag(); stall = !diag.off && !load.on && !document.hidden && !benching && performance.now() - diag.beat > 4000 ? stall + 1 : 0; if (stall > 1) { stall = 0; note('畫面停住超過 4 秒'); renderer.setAnimationLoop(null); renderer.setAnimationLoop(frame); } }, 2000);
}
try {
  resize(); hint();
  const getGround = () => groundImage(tier > 0 ? 'ground_phone.webp' : 'ground_fast.webp'), getList = () => download('details.json').then(b => b.text()).then(JSON.parse);
  if (load.on) download('sizes.json').then(b => b.text()).then(t => { load.sizes = JSON.parse(t); measure(); tell(); }).catch(() => {});
  const treeFile = f => OWN.has(f) ? 'lawn/' + f + '?v=65f' : f + (Q ? '?v=' + Q : ''); let fast, list, newTrees; if (LOAD.early || LOAD.cover) { newTrees = loadNewTrees(treeFile); newTrees.catch(() => {}); fast = getGround(); list = getList(); fast.catch(() => {}); list.catch(() => {}); }
  const [model, inst, , tints] = await Promise.all([download(MODEL).then(b => b.text()).then(JSON.parse), download('instances.json').then(b => b.text()).then(JSON.parse), download('fields.json').then(b => b.text()).then(readFields), LOAD.tint ? download('colors.json').then(b => b.text()).then(JSON.parse).catch(() => ({})) : {}]); COLORS = tints; fast ??= getGround();
  if (LOAD.hallFirst && !LOAD.cover) list.then(L => L.filter(FIRST).sort((a, b) => (a.file !== 'lm_hall.json') - (b.file !== 'lm_hall.json')).forEach(d => getDetail(d.file))).catch(() => {});   // 電腦：整理場景時先下載湖邊和大禮堂
  tDown = performance.now() - t0; await step1(); if (!load.on) $('msg').textContent = '整理場景…';
  diag.doing = '整理場景'; const parts = {};
  if (T) for (const q of model) { diag.doing = '整理 ' + q[0]; parts[q[0]] = await parse64(q[1]); q[1] = ''; }   // 手機一次只解開一個，字串用完就放掉
  else Object.assign(parts, Object.fromEntries(await Promise.all(model.map(async ([n, b]) => [n, await parse64(b)]))));
  await step1(); const cut = await loadCut(treeFile).catch(e => (note(e), null)); if (cut) inst.lamps = inst.lamps.filter(l => !cut.at(l[0], l[2])); buildScene([parts.buildings.scene, parts.terrain.scene, parts.surfaces.scene], cut); NT = await (newTrees || loadNewTrees(treeFile)).catch(e => (note(e), null)); await thinOutside(inst, groundMat, treeFile, cut).catch(note); buildTrees(inst, parts); groundMat.map = await fast;
  await step1(); if (lakeGeo) { const t0 = performance.now(); lake = makeLake({ renderer, scene, geo: lakeGeo, ripple: rippleMap(), ground, touch, sky }); lake.plantLater(trees, batch); lake.info.ms = Math.round(performance.now() - t0); setRefl(lake.on); }
  { const o = opening(); controls.target.copy(o.t); camera.position.copy(o.p); } controls.update(); const back = touch && st.cam && Date.now() - st.camAt < 12e4 ? st.cam : null; st.cam = null;
  if (back) { $('hour').value = back.hour; if (back.walk) { const f = new THREE.Vector3(0, 0, -1).applyQuaternion(new THREE.Quaternion(...back.q)); setWalk(true, [back.p[0], back.p[2], back.p[0] + f.x * 10, back.p[2] + f.z * 10]); } else { camera.position.set(...back.p); controls.target.set(...back.t); controls.update(); } }
  await step1(); setHour(+$('hour').value);
  for (const b of buildings.filter(b => b.named).sort((a, c) => a.ex.label.localeCompare(c.ex.label, 'zh-Hant'))) addName(b.ex.label);
  if (GREET) await download('greet.webp').then(greetImage).then(t => { const box = () => { const a = $('panel').querySelector('summary').getBoundingClientRect(), b = $('perf').querySelector('summary').getBoundingClientRect(), w = innerWidth, narrow = w < 760; return narrow ? { left: 10, right: w - 10, top: a.bottom + 28 } : { left: Math.max(a.right, 306) + 24, right: (b.top < 200 && b.left > w / 2 ? b.left : w) - 24, top: 14 }; };
    greet = makeGreet(scene, opening, t, $('greet'), box); greet.place(camera.fov, innerWidth, innerHeight); }).catch(e => console.warn('新年字樣沒有載入', e));   // 新年
  await step1(); if (!load.on) { diag.doing = '第一個畫面'; frame(performance.now()); }
  $('time').textContent = `${((performance.now() - t0) / 1000).toFixed(1)} 秒，${(bytes / 1e6).toFixed(1)} MB`; if (!load.on) { $('load').hidden = true; renderer.setAnimationLoop(frame); }
  diag.doing = '牆面貼圖和周圍道路'; if (T && !T.wall) setWallDetail(false); else startWallDetail(); // 牆面貼圖等第一個畫面出來才下載
  download('intros.json').then(b => b.text()).then(t => { intros = JSON.parse(t); if (chosen) select(chosen); }).catch(e => console.warn('建築介紹沒有載入', e));
  const birds = setMoving(LOAD.moving), seats = loadBenches().catch(e => console.warn('長椅沒有載入', e));
  const around = loadAround().catch(e => console.warn('周圍道路沒有載入', e));
  list ??= getList(); const listed = list.then(L => { L.forEach(register); showCount(); });
  let sharp; if (touch) { $('sharp').textContent = '手機版'; showCount(); } else sharp = (async () => { await list; while (!LOAD.cover && pending.length) await new Promise(f => setTimeout(f, 200)); return groundImage('ground_cover.webp'); })().then(t => { const old = groundMat.map; groundMat.map = t; old.dispose(); $('sharp').textContent = `${(bytes / 1e6).toFixed(0)} MB`; }).catch(e => { console.warn(e); $('sharp').textContent = '快速版'; }).finally(showCount);
  window.campus = { FAR, sims, lake, groundMat, get birds() { return movers.find(q => q.name === '鴿子'); }, movers, setMoving, setRefl, greet, ao, setAO, setGrade, bench, diag, gpuMB, st, tier, release, around, showNames, roadNames, scene, floors, solids, free, pump, pending, loadAll: async () => { while (pending.length || busy.size) await (pump(true) || new Promise(f => setTimeout(f, 50))); }, stairs, draw, floorAt, stepWalk, key, eye, details, adapt, LEVELS, fitShadow, get trees() { return trees; }, setHour, setLevel: v => level = v, stats: () => ({ ...renderer.info.render }), bench, setTrees, setWalk, focus, buildings, camera, controls, goTo, at, ground, renderer, times: () => ({ download: tDown, bytes, all: load.s }), load };
  if (load.on) { await listed; await placeAll([around, seats, birds, sharp]); }
} catch (e) { fail(e); }
