/* 遠看用的建築：外形只有直立的牆和平頂，窗戶、屋頂設備是一整面的圖（由 tools/lod_bake.mjs 從完整模型拍出來，模型改過要重跑）。
   完整模型的窗框遠看比一個像素還細，鏡頭一動就忽隱忽現；貼圖有 mipmap，遠看會平均成穩定的顏色，面數也少很多。
   網址加 ?off=far 就不用；?far=公尺 改切換距離（電腦版也會打開） */
import * as THREE from 'three';
const ask = new URLSearchParams(location.search).get('far');
export const FAR = { at: +ask || 110, on: +ask > 0, MB: 0 };
let file;
export async function farMesh(name, load, aniso) {
  const q = (await (file ||= load().then(b => b.text()).then(JSON.parse)))[name]; if (!q) return null;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(q.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(q.nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(q.uv, 2)); g.setIndex(q.ix);
  const u = Uint8Array.from(atob(q.img), c => c.charCodeAt(0)), t = new THREE.Texture(await createImageBitmap(new Blob([u], { type: 'image/webp' }), { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }));
  t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; t.needsUpdate = true; FAR.MB += q.w * q.h * 4 * 1.33 / 1e6; q.img = q.pos = q.nor = q.uv = null;
  const k = q.gain || 1, m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ name: 'far', map: t, color: new THREE.Color(k, k, k), roughness: .8, metalness: 0, side: THREE.DoubleSide })); m.material.shadowSide = THREE.DoubleSide; m.castShadow = m.receiveShadow = true; m.visible = false; return m;
}
