/* 省記憶體，但畫面不變。四項各自獨立，網址加 ?off=share,pack,join,free,all（想關哪幾項寫哪幾項）就照舊，方便找問題：
   share 相同的貼圖整個網頁只放一份；pack 座標和方向改用較小的數字格式；join 同一棟沒有貼圖的材質併成一個網格（顏色和粗糙度改放在頂點上），繪製次數大減；
   free 送進顯示晶片後，網頁自己那一份就放掉（只在手機，電腦版畫面被系統中斷後要靠它恢復）；all 手機也把每一棟都載入（在 app.js） */
import * as THREE from 'three';
const SLOTS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap'];
export const gone = { MB: 0, shared: 0 };

/* ---- 貼圖 ---- */
function hash(u8) { let a = 0x811c9dc5, b = 7; for (let i = 0; i < u8.length; i++) { a = Math.imul(a ^ u8[i], 0x01000193); b = Math.imul(b, 31) + u8[i] | 0; } return `${a}_${b}_${u8.length}`; }
function imageKeys(u8) {   // 直接看 glb 裡的圖檔內容，一樣的就是同一張
  const n = new DataView(u8.buffer, u8.byteOffset).getUint32(12, true), j = JSON.parse(new TextDecoder().decode(u8.subarray(20, 20 + n))), B = 20 + n + 8;
  const img = (j.images || []).map(i => { if (i.bufferView == null) return null; const v = j.bufferViews[i.bufferView], o = B + (v.byteOffset || 0); return hash(u8.subarray(o, o + v.byteLength)); });
  return (j.textures || []).map(t => img[t.source ?? t.extensions?.EXT_texture_webp?.source] || null);
}
const pool = new Map();
export function shareTextures(gltf, u8, aniso) {
  const keys = imageKeys(u8), fresh = new Set(), spare = new Set(), mats = new Set(); gltf.scene.traverse(m => { for (const M of [m.material].flat()) if (M) mats.add(M); });
  for (const M of mats) for (const s of SLOTS) {
    const t = M[s]; if (!t?.isTexture) continue; const q = gltf.parser.associations.get(t), h = keys[q?.textures]; if (!h) { fresh.add(t); continue; }
    const key = [h, t.colorSpace, t.wrapS, t.wrapT, t.magFilter, t.minFilter, t.flipY, t.channel, ...t.repeat.toArray(), ...t.offset.toArray(), t.rotation].join();
    let p = pool.get(key); if (!p) { pool.set(key, p = t); t.userData.key = key; t.userData.refs = 0; t.anisotropy = aniso; fresh.add(t); } else if (p !== t) { spare.add(t); gone.shared++; M[s] = p; }
    p.userData.refs++;
  }
  const keep = new Set([...fresh].map(t => t.source)); for (const t of spare) if (!keep.has(t.source)) { t.source.data?.close?.(); keep.add(t.source); }
  return fresh;
}
export function dropTexture(t) { if (!t) return; if (t.userData.key) { if (--t.userData.refs > 0) return; pool.delete(t.userData.key); } t.dispose(); }
export function uploadAndFree(renderer, set) {   // 先全部送進顯示晶片，再放掉解碼的圖片
  const src = new Map(); for (const t of set) { const i = t.image; if (!(i instanceof ImageBitmap) || !i.width) continue; t.userData.wh = { width: i.width, height: i.height }; renderer.initTexture(t); src.set(t.source, i); }
  for (const i of src.values()) { gone.MB += i.width * i.height * 4 / 1e6; i.close(); }
}

/* ---- 形狀 ---- */
function drop() { gone.MB += this.array.byteLength / 1e6; this.array = new this.array.constructor(0); }
export function freeAttributes(g) { for (const k in g.attributes) if (k !== 'position') g.attributes[k].onUpload(drop); }   // 點選建築要用到 position 和 index，留著
export const bytesOf = a => a ? a.count * a.itemSize * a.array.BYTES_PER_ELEMENT : 0;
// 整棟共用一個原點和比例，相鄰的零件才不會有縫。太大的（長圍牆、大片鋪面）維持原格式，精度才夠
export function frameOf(scene, lift) { const b = new THREE.Box3().setFromObject(scene), s = b.getSize(new THREE.Vector3()), k = Math.max(s.x, s.y, s.z) / 2 * 1.0001; b.min.y += lift; b.max.y += lift; return k > 0 && k < 130 ? { c: b.getCenter(new THREE.Vector3()), k } : null; }
export function packGeometry(g, f, uv) {
  const p = g.attributes.position.array, n = g.attributes.normal.array, N = p.length / 3, q = new Int16Array(N * 4), m = new Int8Array(N * 4), o = new THREE.BufferGeometry(), r = 32767 / f.k, { x, y, z } = f.c;
  for (let i = 0, a = 0, b = 0; i < N; i++, a += 3, b += 4) {
    q[b] = Math.round((p[a] - x) * r); q[b + 1] = Math.round((p[a + 1] - y) * r); q[b + 2] = Math.round((p[a + 2] - z) * r);
    const l = 127 / (Math.hypot(n[a], n[a + 1], n[a + 2]) || 1); m[b] = Math.round(n[a] * l); m[b + 1] = Math.round(n[a + 1] * l); m[b + 2] = Math.round(n[a + 2] * l);
  }
  o.setAttribute('position', new THREE.BufferAttribute(q, 4, true)); o.setAttribute('normal', new THREE.BufferAttribute(m, 4, true)); if (uv) o.setAttribute('uv', g.attributes.uv);
  for (const k of ['aCol']) if (g.attributes[k]) o.setAttribute(k, g.attributes[k]);
  const I = g.index.array; o.setIndex(new THREE.BufferAttribute(N <= 65535 ? I instanceof Uint16Array ? I : Uint16Array.from(I) : I, 1)); return o;
}
export const place = (mesh, f) => { if (f) { mesh.position.copy(f.c); mesh.scale.setScalar(f.k); } return mesh; };
export function plainShape(m) {   // 選取建築時的紫色外框：還原成世界座標
  m.updateMatrixWorld(); const a = m.geometry.attributes.position, p = new Float32Array(a.count * 3), v = new THREE.Vector3(), g = new THREE.BufferGeometry();
  for (let i = 0; i < a.count; i++) v.fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld).toArray(p, i * 3); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setIndex(new THREE.BufferAttribute(Uint32Array.from(m.geometry.index.array), 1)); return g;
}

/* ---- 合併沒有貼圖的材質 ---- */
export const textured = M => SLOTS.some(s => M[s]) || !!M.bumpMap;
export const canJoin = M => M.type === 'MeshStandardMaterial' && !textured(M) && !M.userData.wall && !M.transparent && M.opacity === 1 && !M.alphaTest && !M.vertexColors && !M.polygonOffset && !M.emissive.getHex() && M.envMapIntensity === 1 && !Object.hasOwn(M, 'onBeforeCompile') && !M.flatShading;
const joined = new Map();
export function joinMaterial(metal) {
  const k = metal.toFixed(3); if (joined.has(k)) return joined.get(k);
  const m = new THREE.MeshStandardMaterial({ name: 'join', color: 0xffffff, roughness: 1, metalness: metal, side: THREE.DoubleSide }); m.shadowSide = THREE.DoubleSide; m.userData.shared = true;
  m.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aCol; varying vec4 vJ;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvJ = aCol;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vJ;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = vJ.rgb * vJ.rgb;').replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = vJ.a;'); };
  m.customProgramCacheKey = () => 'join'; joined.set(k, m); return m;
}
export function stain(g, M) {   // 顏色開根號存 8 位元，暗色才夠細
  const n = g.attributes.position.count, a = new Uint8Array(n * 4), c = [M.color.r, M.color.g, M.color.b].map(v => Math.round(Math.sqrt(Math.min(1, v)) * 255)); c.push(Math.round(M.roughness * 255)); for (let i = 0; i < n; i++) a.set(c, i * 4);
  g.setAttribute('aCol', new THREE.BufferAttribute(a, 4, true)); g.deleteAttribute('uv'); return g;
}
