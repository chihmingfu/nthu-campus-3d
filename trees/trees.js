/* 較自然的樹（全校）：枝幹由 EZ-Tree（MIT，Daniel Greenheck）產生，樹葉圖也來自 EZ-Tree。
   trees.json 有 5 種樹的近、中、遠版本，高度和寬度跟原本的樹相同，位置完全不動。產生方式見 gen.mjs、atlas.py。 */
import * as THREE from 'three';
import { leafA } from '../ao.js';
import { LAKE } from './lake.js?v=894587';
export const AREA = new URLSearchParams(location.search).get('area') === 'lake' ? 250 : 1e9;   // ?area=lake 只換湖邊 250 公尺內
// 寄梅亭小島的樹：照片 No. 412、413、417 看得到好幾棵，位置是推的（避開亭子、鋪面和橋頭）。欄位和 instances.json 相同
export const ISLAND = [[499.6, 57.7, 84.8, .6, .84, 1, .3], [502.6, 57.7, 81.9, 2.4, .8, 1, .12], [508.3, 57.65, 81.9, 4.1, .74, 3, .2], [511.0, 57.65, 86.6, 5.2, .78, 1, .34], [506.2, 57.7, 92.3, 3.3, .8, 1, .25]];
export const inArea = (x, z) => Math.hypot(Math.max(LAKE.x0 - x, 0, x - LAKE.x1), Math.max(LAKE.z0 - z, 0, z - LAKE.z1)) < AREA;
const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer;
function geo(d, scale) {
  const g = new THREE.BufferGeometry(), a = new Uint8Array(bytes(d.a)), n = a.length / 4, L = new Float32Array(n), S = new Float32Array(n), N = new Int8Array(bytes(d.n)), M = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { L[i] = a[i * 4] / 255; S[i] = a[i * 4 + 1] / 255; for (let k = 0; k < 3; k++) M[i * 3 + k] = N[i * 4 + k] / 127; }
  g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(new Int16Array(bytes(d.p)), v => v * scale), 3)); g.setAttribute('normal', new THREE.BufferAttribute(M, 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(bytes(d.u)), 2, true));
  g.setAttribute('aLeaf', new THREE.BufferAttribute(L, 1)); g.setAttribute('aShade', new THREE.BufferAttribute(S, 1)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(bytes(d.i)), 1)); return g;
}
// 幾乎側對鏡頭的葉片會變成細長條，淡掉。縮小後的樹葉圖會越來越透明，樹會變禿；依縮小的程度把透明度補回來
const ALPHA = `#ifdef USE_MAP
  { diffuseColor *= texture2D( map, vMapUv, -.6 ); vec2 tx = vMapUv * vec2( textureSize( map, 0 ) ); float mip = max( 0., .5 * log2( max( dot( dFdx( tx ), dFdx( tx ) ), dot( dFdy( tx ), dFdy( tx ) ) ) ) ); diffuseColor.a = vLeaf > .5 ? diffuseColor.a * ( 1. + mip * .10 ) * smoothstep( .03, .22, abs( dot( normalize( cross( dFdx( vViewPosition ), dFdy( vViewPosition ) ) ), normalize( vViewPosition ) ) ) ) : 1.; }
  #endif`;
function leafMat(map) {
  const m = new THREE.MeshStandardMaterial({ map, alphaTest: .5, roughness: 1, side: THREE.DoubleSide }); m.name = 'tree_new'; m.envMapIntensity = .9;
  m.onBeforeCompile = s => { s.uniforms.leafA = leafA;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aLeaf, aShade, aTint; varying float vLeaf, vShade, vTint; varying vec3 vT;').replace('#include <project_vertex>', '#include <project_vertex>\nvLeaf = aLeaf; vShade = aShade; vTint = aTint; vT = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float leafA; varying float vLeaf, vShade, vTint; varying vec3 vT;')
      .replace('#include <map_fragment>', ALPHA)
      .replace('#include <alphatest_fragment>', `#include <alphatest_fragment>
  if ( vLeaf > .5 ) { vec3 c = diffuseColor.rgb; c = mix( c, c * vec3( 1.32, 1.18, .75 ), vTint * 1.3 ); diffuseColor.rgb = c * mix( .30, 1.25, vShade ); }   // 樹冠裡面暗、外面亮；每棵深淺不同
  else { float k = sin( vT.y * 9. + sin( vT.x * 31. ) * 2. + sin( vT.z * 27. ) * 2. ) * .5 + .5; diffuseColor.rgb = mix( vec3( .060, .047, .036 ), vec3( .135, .112, .088 ), k ) * vShade; }`)
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize( vNormal ), nonPerturbedNormal = normal;')   // 葉片正反面用同一個方向，整個樹冠才像一團，不會一片亮一片暗
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
  #if NUM_DIR_LIGHTS > 0
  { float back = pow( clamp( dot( -directionalLights[ 0 ].direction, normalize( vViewPosition ) ), 0., 1. ), 3. ); reflectedLight.indirectSpecular *= .15; reflectedLight.directSpecular *= .4; reflectedLight.indirectDiffuse *= vLeaf > .5 ? mix( 1.25, 2., vShade ) : 1.5;   // 葉子互相透光，樹林裡不會全黑（照片 No. 422）
      // 葉子不反射天空，不然會泛灰藍
    reflectedLight.directDiffuse += vLeaf * vShade * vShade * back * .10 * directionalLights[ 0 ].color * diffuseColor.rgb * vec3( 1.2, 1.25, .5 ); }   // 逆光時葉子透一點光
  #endif`)
      .replace('#include <dithering_fragment>', '#include <dithering_fragment>\n gl_FragColor.a = leafA;'); };
  m.customProgramCacheKey = () => 'tree_new'; return m;
}
/* 校區外的樹只留一部分；其餘的位置還在 instances.json，網址加 ?outside=all 就全部回來。拿掉樹的地方，地面畫成從空中看的樹冠 */
export async function thinOutside(base, q, inst, mat) {
  if (new URLSearchParams(location.search).get('outside') === 'all') return;
  const o = await (await fetch(base + 'outside.json' + q)).json(), keep = new Set(o.keep), map = await new THREE.TextureLoader().loadAsync(base + 'forest.webp' + q); map.flipY = false;
  inst.trees = inst.trees.filter((t, i) => t[5] < 5 || keep.has(i));
  const was = mat.onBeforeCompile, key = mat.customProgramCacheKey(), box = new THREE.Vector4(o.box[0], o.box[1], 1 / o.box[2], 1 / o.box[3]);
  mat.onBeforeCompile = (s, r) => { was.call(mat, s, r); s.uniforms.tFor = { value: map }; s.uniforms.uFor = { value: box };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vFor;').replace('#include <project_vertex>', '#include <project_vertex>\nvFor = ( modelMatrix * vec4( transformed, 1. ) ).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vFor; uniform sampler2D tFor; uniform vec4 uFor;
vec2 fh( vec2 p ) { p = fract( p * vec2( .1031, .1030 ) ); p += dot( p, p.yx + 33.33 ); return fract( vec2( p.x + p.y, p.x * 1.7 + p.y ) * ( p.yx + 7.3 ) ); }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
  { float fm = smoothstep( .25, .8, texture2D( tFor, ( vFor.xz - uFor.xy ) * uFor.zw ).r );
    if ( fm > 0. ) { vec2 p = vFor.xz / 7.5, c = floor( p ); float b = 9., id = 0.; for ( int i = 0; i < 9; i ++ ) { vec2 g = c + vec2( i % 3 - 1, i / 3 - 1 ), h = fh( g ); float d = distance( p, g + .15 + h * .7 ); if ( d < b ) { b = d; id = h.x; } }
      float fw = smoothstep( .6, 2., length( fwidth( p ) ) ), crown = mix( smoothstep( .85, .1, b ), .55, fw ); id = mix( id, .5, fw );   // 遠到分不出一棵棵時用平均色，不會閃
      diffuseColor.rgb = mix( diffuseColor.rgb, mix( vec3( .016, .034, .008 ), vec3( .092, .160, .030 ) * ( .75 + .5 * id ), crown ), fm * .94 ); } }`); };
  mat.customProgramCacheKey = () => key + '|forest'; mat.needsUpdate = true;
}
export async function loadNewTrees(base, q) {
  const j = await (await fetch(base + 'trees.json' + q)).json(), map = await new THREE.TextureLoader().loadAsync(base + 'tree_leaf.webp' + q);
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4; map.generateMipmaps = true; map.minFilter = THREE.LinearMipmapLinearFilter;
  return { mat: leafMat(map), shadow: new THREE.MeshBasicMaterial({ map, alphaTest: .42, colorWrite: false, depthWrite: false, side: THREE.DoubleSide }), kinds: j.kinds.map(k => ({ near: geo(k.near, j.scale), mid: geo(k.mid, j.scale), far: geo(k.far, j.scale) })) };
}
