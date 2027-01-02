/* 遠看用的建築（貼圖版）：直立的牆和平頂用一整面的圖，由 tools/lod_bake.mjs 從完整模型拍出來；盒子包不住的部分（斜屋頂、鋼架、前庭）由 lod_extra.mjs 直接取面，再用 unstack.py 把和盒子同一平面的退開，才不會閃。模型改過要重跑。
   有完整模型的建築只有兩種樣子：比 FAR.at 近是完整模型，其他時候是貼圖版，兩種不會同時出現。?far=公尺 改切換距離 */
import * as THREE from 'three';
const ask = new URLSearchParams(location.search).get('far');
export const FAR = { at: +ask || (matchMedia('(pointer:coarse)').matches ? 220 : 450), MB: 0 };
let file; const EX = new THREE.MeshStandardMaterial({ name: 'farEx', vertexColors: true, flatShading: true, roughness: .8, metalness: 0, side: THREE.DoubleSide });
const all = load => file ||= load().then(b => b.text()).then(JSON.parse);
export const farNames = async load => Object.keys(await all(load));
export async function farMesh(name, load, aniso, scale, free) {
  const q = (await all(load))[name]; if (!q) return null;
  const raw = (t, A) => new A(Uint8Array.from(atob(t), c => c.charCodeAt(0)).buffer), cm = t => Float32Array.from(raw(t, Int16Array), (v, i) => v / 100 + q.o[i % 3]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(cm(q.pos), 3)); g.setAttribute('normal', new THREE.BufferAttribute(raw(q.nor, Int8Array), 3, true)); g.setAttribute('uv', new THREE.BufferAttribute(raw(q.uv, Uint16Array), 2, true)); g.setIndex(new THREE.BufferAttribute(raw(q.ix, Uint16Array), 1));
  const u = Uint8Array.from(atob(q.img), c => c.charCodeAt(0)), t = new THREE.Texture(await createImageBitmap(new Blob([u], { type: 'image/webp' }), { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none', ...(scale < 1 ? { resizeWidth: Math.round(q.w * scale), resizeHeight: Math.round(q.h * scale), resizeQuality: 'high' } : {}) }));
  t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; t.needsUpdate = true; if (free) t.onUpdate = () => { t.userData.wh = { width: t.image.width, height: t.image.height }; t.image.close(); t.onUpdate = null; }; FAR.MB += q.w * q.h * 4 * 1.33 / 1e6;
  const k = q.gain || 1, m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ name: 'far', map: t, color: new THREE.Color(k, k, k), roughness: .8, metalness: 0, side: THREE.DoubleSide })); m.material.shadowSide = THREE.DoubleSide; m.castShadow = m.receiveShadow = true; m.visible = false;
  if (q.xi) {   // 盒子包不住的部分（斜屋頂、外掛鋼架、欄杆、前庭）：每面一個平均色，沒有貼圖
    const e = new THREE.BufferGeometry(), C = raw(q.xc, Uint8Array); e.setAttribute('position', new THREE.BufferAttribute(cm(q.xp), 3)); e.setAttribute('color', new THREE.BufferAttribute(Float32Array.from(C, v => (v / 255) ** 2), 3)); e.setIndex(new THREE.BufferAttribute(raw(q.xi, Uint16Array), 1));
    const n = new THREE.Mesh(e, EX); n.castShadow = n.receiveShadow = true; m.add(n);
  }
  for (const k in q) q[k] = null;
  return m;
}
