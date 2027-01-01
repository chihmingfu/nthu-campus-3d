/* 新年字樣：金色的字浮在校園上空，永遠面向鏡頭。過完年要拿掉：把 ON 改成 false；要整個移除就刪掉這個檔案、greet.webp、
   app.js 裡標了「新年」的三行和 index.html 的按鈕。字型 Dancing Script（SIL Open Font License），圖由 tools/greet_img.mjs 產生。 */
import * as THREE from 'three';
const plane = () => { const g = new THREE.PlaneGeometry(1, 1), u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setY(i, 1 - u.getY(i)); return g; };   // 圖不上下翻轉，改翻座標
export const ON = true;
const DIST = 900, RATIO = 6;   // 離開場鏡頭多遠、圖的寬高比（載入後用實際值）
export async function greetImage(blob) { // 不預乘透明度，邊緣的光暈才不會變黑
  const t = new THREE.Texture(await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.needsUpdate = true; return t;
}
export function makeGreet(scene, opening, tex, button, boxes) { // opening() = 開場鏡頭 { p, t }；boxes() = 面板佔掉的範圍
  let shown = true, ratio = RATIO, full = 1, side = 0; const cam = new THREE.PerspectiveCamera(), at = new THREE.Vector3();
  const m = new THREE.Mesh(plane(), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, fog: false, toneMapped: false })); m.renderOrder = 30; m.visible = false; scene.add(m);
  if (tex.image) ratio = tex.image.width / tex.image.height;
  button.hidden = false; button.setAttribute('aria-pressed', true); button.onclick = () => { shown = !shown; button.setAttribute('aria-pressed', shown); };
  function place(fov, w, h) { // 依開場畫面算位置和大小：直式、橫式都完整露出來，又不蓋到建築
    const home = opening(), b = boxes(), e = home.t.clone().sub(home.p), sky = h / 2 * (1 + e.y / Math.hypot(e.x, e.z) / Math.tan(fov * Math.PI / 360)), W = Math.min(b.right - b.left, h * 1.25), H = W / ratio, x = (b.left + b.right) / 2, y = Math.max(b.top + H / 2, (b.top + sky * .92) / 2);   // sky = 地平線在畫面上的高度，字放在天空中間
    cam.fov = fov; cam.aspect = w / h; cam.position.copy(home.p); cam.lookAt(home.t); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    at.set(0, 1 - y / h * 2, .5).unproject(cam).sub(home.p).normalize().multiplyScalar(DIST).add(home.p); const z = at.clone().applyMatrix4(cam.matrixWorldInverse).z; full = W / h * 2 * Math.tan(fov * Math.PI / 360) * -z; side = (x - w / 2) / W; }
  return { mesh: m, place, update(camera, walking) { const d = camera.position.distanceTo(at), v = shown && !walking ? THREE.MathUtils.smoothstep(d, 220, 420) * (1 - THREE.MathUtils.smoothstep((camera.position.y - at.y) / d, .45, .65)) : 0; m.visible = v > .01;   // 走路、貼近、往下俯視時不顯示
    if (!m.visible) return; const s = full * THREE.MathUtils.clamp(d / DIST, .4, 1.6); m.scale.set(s, s / ratio, 1); m.quaternion.copy(camera.quaternion); m.position.set(side * s, 0, 0).applyQuaternion(camera.quaternion).add(at);   // 往右讓開左邊的面板
    m.material.opacity = v; } };
}
