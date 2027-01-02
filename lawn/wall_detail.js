// 牆面質地：可重複貼圖（磚和磁磚自製，其他來自 Poly Haven CC0），照公尺鋪在牆上。顏色沿用原本的牆色。
// 用法見 README.md。材質名稱不在下面兩張表裡的（校名、匾額、校門白牆、玻璃、窗框、屋頂）完全不動。
import * as THREE from 'three';
const SIZE = { long: [2.35, 2.176], square: [2, 2], render: [1.998, 1.998], concrete: [2.71, 2.71], deck: [1.8, 1.8], asphalt: [4.04, 4.04], grass: [2, 2] };   // 一張圖蓋幾公尺
const ROUGH = { deck: 0.7, grass: 0.9, asphalt: 0.8 };   // 粗糙度下限，免得逆光時整片反白
// 細節版模型（lm_*.glb）：材質名 → 質地。最後的數字是原本貼圖一次重複的公尺數
const DETAIL = {
  hg_tile: ['long', 2.4], hg_band: ['render'], hg_concrete: ['render'],
  gy_pink: ['long', 2.4], gy_grey_tile: ['long', 2.4], gy_concrete: ['render'],
  wh_brick: ['long', 2], wh_white: ['render', 2.4], wh_tower: ['render'], nb_concrete: ['concrete', 2.4],
  jy_wall: ['render', 2.4], jy_pier: ['render'], xz_white: ['render', 2.4], xz_trim: ['render'],
  fy_white_tile: ['square', 2.4], rs_pink_tile: ['square', 2.4], rs_concrete: ['concrete', 2.4], rs_concrete_dark: ['concrete'],
  gym_white_tile: ['square', 2.4], lk_deck_wood: ['deck', 2.4], lk_pier_wood: ['deck', 2.4], lk_walk_wood: ['deck', 2.4], asphalt: ['asphalt'], pave_walk_lot_asphalt: ['asphalt'], field: ['grass'], ground_cover: ['grass'],
  td_mauve_tile: ['square', 2.4], td_court_tile: ['square', 2.4], td_grey_tile: ['square', 2.4], td_dark_tile: ['square', 2.4], td_brick_frame: ['long', 2.4],
  ph_concrete: ['concrete', 2.4], ph_frame: ['concrete', 2.4], ch_tile: ['long', 2.4], ch_band: ['long'], ch_beige: ['render'], zh_white: ['square', 2.4],   // 教學大樓第一批
  ts_brick: ['long', 2.4], ts_line: ['render'], ts_concrete: ['concrete'], lb_tan_tile: ['square', 2.4], lb_concrete: ['concrete'], mt_plaster: ['render'],   // 第二批
  z4_wall: ['render', 2.4], z4_panel: ['render'], z4_cream: ['render'], z4_eave: ['concrete'], bm_tile: ['square', 2.4], le_tile: ['square', 2.4], le_pink: ['render'], le_concrete: ['concrete'],   // 第三批
  mm_concrete: ['concrete', 2.4], bt_plaster: ['render', 2.4], sc_brick: ['long', 2.4], sc_line: ['render'], l1_tile: ['square', 2.4], e3_tile: ['square', 2.4], gy_light_tile: ['long', 2.4],   // 第四、五批
  lc_white: ['render'], ed_brick: ['long', 2.4], ed_orange_brick: ['long', 2.4], ed_white: ['render', 2.4], ed_light_slab: ['render'], ed_grey_canopy: ['concrete'],
  // 宿舍和其他有名字的建築（金屬板、石材、玻璃不加）
  dm_red_brick: ['long', 2.4], dm_red_brick_tile: ['long', 2.4], dm_white_brick_tile: ['long', 2.4], dm_mauve_brick_tile: ['long', 2.4], dm_grey_strip_tile: ['long', 2.4],
  dm_grey_tile: ['square', 2.4], dm_cream_tile: ['square', 2.4], dm_white_tile: ['square', 2.4], dm_pink_tile: ['square', 2.4], dm_light_grey_tile: ['square', 2.4], dm_salmon_tile: ['square', 2.4], dm_tan_tile: ['square', 2.4], dm_rose_tile: ['square', 2.4], dm_grey_mosaic: ['square', 2.4],
  dm_white_plaster: ['render', 2.4], dm_grey_plaster: ['render', 2.4], dm_pale_cream_plaster: ['render', 2.4], dm_pale_green_wall: ['render', 2.4], dm_hall_white: ['render', 2.4],
  dm_concrete: ['concrete', 2.4], dm_board_concrete: ['concrete', 2.4], dm_pebble_concrete: ['concrete', 2.4], dm_grey_pebble_wall: ['concrete', 2.4],
  dm_cream_plaster: ['render'], dm_dark_slab: ['render'], dm_yellow_wall: ['render'], dm_red_band: ['render'], dm_ochre_beam: ['render'], dm_portal_orange: ['render'], dm_dark_green_base: ['render'],
  dm_dark_concrete: ['concrete'], dm_deck_grey: ['concrete'],
  dm_deck_wood: ['deck'],
  dm_aged_white_plaster: ['render', 2.4], dm_base_washed_granite: ['render', 2.4], dm_fair_faced_plaster: ['render', 2.4], dm_yellow_plaster: ['render', 2.4],
  dm_brick_tile: ['long', 2.4], dm_pale_pink_tile: ['square', 2.4], dm_slate_tile: ['square', 2.4], dm_warm_grey_tile: ['square', 2.4],
  // 照照片修正的宿舍（v27）：板縫、直貼磚帶用模型自己的貼圖，其他照舊
  dm_white_long_tile: ['long', 2.4], dm_white_small_tile: ['square', 2.4], dm_cream_small_tile: ['square', 2.4],
  dm_brick_band: ['concrete', 2.4, true], dm_grey_beige_panel: ['concrete', 2.4, true], dm_dark_grey_concrete: ['concrete', 2.4, true], dm_worn_step: ['concrete', 2.4, true],
  dm_stained_white_wall: ['render', 2.4], dm_plain_grey_wall: ['render', 2.4], dm_mid_grey_panel: ['render', 2.4], dm_white_paint_wall: ['render'], dm_dim_white: ['render'],
  // 第二到四批（v28）
  dm_cream_long_tile: ['long', 2.4], dm_weathered_strip: ['long', 2.4], dm_old_red_brick: ['long', 2.4], dm_pale_pink_brick: ['long', 2.4], ed_dark_brick: ['long', 2.4], dm_guest_red_brick: ['long', 2.4],
  dm_mauve_tile: ['square', 2.4], dm_grey_brick_tile: ['square', 2.4], dm_small_red_tile: ['square', 2.4], bm_blue_grey_tile: ['square', 2.4], bm_light_tile: ['square', 2.4], lb_brown_grey_tile: ['square', 2.4], mt_black_tile: ['square', 2.4],
  dm_grey_brown_concrete: ['concrete', 2.4], dm_thouse_grey: ['concrete', 2.4], lt_grey_concrete: ['concrete', 2.4], lt_grey_folded_roof: ['concrete', 2.4], mm_grey_concrete: ['concrete', 2.4], jy_blue_grey_concrete: ['concrete', 2.4], gn_beige_concrete: ['concrete', 2.4], mt_concrete_wall: ['concrete', 2.4], ed_concrete_grey_white: ['concrete', 2.4], dm_bare_grey_render: ['concrete', 2.4], z4_dark_pier: ['concrete', 2.4], wh_terrace_slab: ['concrete', 2.4], dm_cement_dado: ['concrete', 2.4],
  dm_planter_brick: ['concrete', 2.4, true], dm_irregular_stone: ['concrete', 2.4, true], dm_brick_screen: ['concrete', 2.4, true], dm_rubble_wall: ['concrete', 2.4, true], hl_cream_stone: ['concrete', 2.4, true], le_warm_concrete: ['concrete', 2.4, true], dm_beige_concrete: ['concrete', 2.4, true], lb_dark_stone: ['concrete', 2.4, true],
  dm_old_white_wall: ['render', 2.4], js_white_paint: ['render', 2.4], gn_panel_wall: ['render', 2.4], z4_pale_panel: ['render', 2.4], dm_guest2_white: ['render', 2.4], bm_band: ['render', 2.4], bt_grey_panel: ['render', 2.4], le_pink_panel: ['render', 2.4], hl_pale_entrance: ['render', 2.4], dm_dull_beam: ['render', 2.4],
  dm_hall_white_strip: ['long', 2.4], dm_hall_soffit: ['render'], dm_portal_inner: ['render'], dm_cobble_slope: ['concrete', 1.3, true],   // 第五批（v29）
  jy_green_grey_b_concrete: ['concrete', 4, true], jy_light_top: ['concrete', 4, true], jy_dark_base: ['render'],
  dm_court_brick: ['concrete', 2, true], dm_court_concrete: ['concrete', 2.4], dm_court_white: ['render', 2.4], dm_stair_white: ['render'], dm_grey_terrazzo: ['concrete'],   // 宿舍最後一批（v30）
  // 球場、看台、裝置藝術和亭子（v31）：場地顏色、碎石和石板的圖案用模型自己的
  sp_white_concrete: ['concrete', 2.4], sp_rink_concrete: ['concrete', 7, true], sp_track_red: ['asphalt', 22, true], sp_track_worn: ['asphalt', 24, true], sp_court_red: ['asphalt', 8, true], sp_court_green: ['asphalt', 8, true], sp_key_pink: ['asphalt', 4, true], sp_volley_green: ['asphalt', 8, true],
  sp_tennis_green: ['asphalt', 8, true], sp_tennis_blue: ['asphalt', 8, true], sp_tennis_red: ['asphalt', 8, true], ar_pale_concrete: ['concrete', 2.4], ar_brown_concrete: ['concrete', 2.4], ar_washed_stone: ['concrete', 2.4, true], ar_plaza_paving: ['concrete', 7, true], ar_granite_paving: ['concrete', 5, true], ar_granite_grey: ['concrete', 2.4, true], ar_travertine: ['concrete', 2.4, true],
  hg_step_stone: ['concrete'], hg_step_riser: ['concrete'], sk_ramp_concrete: ['concrete'], sk_ramp_deck: ['concrete', 3], sk_step_stone: ['concrete'], sk_step_riser: ['concrete'],   // 化工館日晷廣場、小吃部斜坡（v33、v34）
  // 人行道和鋪面：磚縫、石板縫用模型自己的貼圖（第三個值 true = 保留圖案，並照圖案做出凹縫），這裡只加表面顆粒
  fs_walk_grey_paver: ['concrete', 2.4, true], fs_walk_slate: ['concrete', 2.4, true],
  pave_walk_block_grey: ['concrete', 2.4, true], pave_walk_block_red: ['concrete', 2.4, true], pave_walk_dark_stone_white_grid: ['concrete', 2.4, true], pave_walk_red_brick_lattice: ['concrete', 2.4, true], pave_walk_terrace_grid: ['concrete', 2.4, true], pave_walk_brown_slab: ['concrete', 2.4, true], pave_walk_cement_panel: ['concrete', 2.4, true], pave_walk_concrete: ['concrete', 2.4, true], pave_walk_pale_granite: ['concrete', 2.4, true], pave_walk_grey_long_slab: ['concrete', 2.4, true], pave_walk_old_boardwalk: ['concrete', 2.4, true], pave_walk_pale_grey_brick: ['concrete', 2.4, true], pave_walk_red_grey_herringbone: ['concrete', 2.4, true], pave_walk_red_interlock: ['concrete', 2.4, true], pave_walk_red_brick_mixed: ['concrete', 2.4, true], pave_walk_red_grey_square: ['concrete', 2.4, true], pave_walk_anti_slip_tile: ['concrete', 2.4, true], pave_walk_stone_slab: ['concrete', 2.4, true], pave_walk_dark_grey_brick: ['concrete', 2.4, true], pave_walk_small_grey_brick: ['concrete', 2.4, true], pave_walk_step_concrete: ['concrete', 2.4, true], pave_walk_wood_deck: ['concrete', 2.4, true],
  pave_walk_dirt: ['asphalt', 2.4, true], pave_walk_gravel: ['asphalt', 2.4, true], pave_walk_asphalt_path: ['asphalt', 2.4, true], pave_walk_washed_pale_stone: ['asphalt', 2.4, true],
};
// 一般版模型（buildings）：facade_名稱、wall_名稱 → 質地、窗戶半寬、窗底、窗頂（佔一格的比例）
const BASIC = {
  '化學館': ['long', 0.25, 0.352, 0.773],
  '台積館': ['long', 0.25, 0.336, 0.781],
  '國立清華大學創新育成中心': ['long', 0.453, 0.336, 0.781],
  '創新育成中心': ['long', 0.25, 0.352, 0.773],
  '駐衛警察隊': ['long', 0.25, 0.352, 0.773],
  '竹師教育學院大樓': ['long', 0.43, 0.336, 0.781],
  '動機化學實驗室': ['long', 0.25, 0.352, 0.773],
  '化工館': ['long', 0.227, 0.352, 0.773],
  '工程一館': ['long', 0.453, 0.339, 0.781],
  '綠色低碳能源大樓': ['square', 0.148, 0.383, 0.734],
  '台達館': ['square', 0.352, 0.336, 0.781],
  '人文社會館': ['square', 0.375, 0.352, 0.773],
  '風雲樓': ['square', 0.352, 0.352, 0.773],
  '第一綜合大樓': ['render', 0.43, 0.312, 0.812],
  '第二綜合大樓': ['render', 0.312, 0.297, 0.82],
  '第三綜合大樓': ['render', 0.312, 0.312, 0.812],
  '材料科技館': ['render', 0.25, 0.312, 0.812],
  '劉炯朗館': ['render', 0.273, 0.312, 0.812],
  '工科館': ['render', 0.297, 0.281, 0.836],
  '科儀中心': ['render', 0.398, 0.352, 0.773],
  '蒙民偉樓': ['render', 0.352, 0.312, 0.812],
  '生命科學': ['render', 0.297, 0.312, 0.812],
  '教育館': ['render', 0.438, 0.32, 0.797],
  '總圖書館': ['render', 0.43, 0.312, 0.812],
  '物理館': ['concrete', 0.25, 0.234, 0.886],
  '捷英文物館': ['concrete'],
  '宏亮美術館': ['concrete'],};
// 貼圖等 startWallDetail() 才下載，不擋第一個畫面。每種質地兩張圖都到了才顯示，在那之前維持原樣。
const V = globalThis.document?.documentElement.dataset.v || '', sets = {}, loader = new THREE.TextureLoader(), touch = typeof matchMedia === 'function' && matchMedia('(pointer:coarse)').matches;
// 手機用小一點的牆面貼圖（大小由 app.js 的省記憶體等級決定），上傳後就放掉畫布
let size = 1024; export const setWallSize = n => { size = n; };
function half(t) { if (!touch || size >= t.image.width) return t.image; const c = document.createElement('canvas'); c.width = c.height = size; c.getContext('2d').drawImage(t.image, 0, 0, size, size); return c; }
export const wallDetailBytes = () => Object.values(sets).reduce((n, q) => n + [q.c, q.n].reduce((a, t) => a + ((t.userData.wh || t.image)?.width || 0) ** 2 * 5.33, 0), 0);
let want = true, started = false;
const refresh = () => { for (const q of Object.values(sets)) q.on.value = want && q.left === 0 ? 1 : 0; };
function fetchMaps(q) {
  if (q.asked || !started || !want) return; q.asked = true;   // 關著的時候不下載
  for (const s of ['c', 'n']) loader.load(`${q.base}wall_${q.kind}_${s}.webp${V ? '?v=' + V : ''}`, t => { q[s].image = half(t); if (q[s].image.getContext) { const w = size, u = q[s]; u.onUpdate = () => { u.userData.wh = { width: w, height: w }; u.image.width = u.image.height = 1; u.onUpdate = null; }; } q[s].needsUpdate = true; q.left--; refresh(); }, undefined, () => { q.bad = true; console.warn('牆面質地沒有載入', q.kind, s); });
}
export const setWallDetail = v => { want = !!v; Object.values(sets).forEach(fetchMaps); refresh(); };
export const wallReady = () => !want || !started || Object.values(sets).every(q => q.left === 0 || q.bad);
export const wallDetailOn = () => want;
export const startWallDetail = () => { started = true; Object.values(sets).forEach(fetchMaps); };   // 第一個畫面出來之後呼叫一次
function maps(kind, base) {
  if (sets[kind]) return sets[kind];
  const make = srgb => { const t = new THREE.Texture(); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = touch ? 4 : 16; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
  const q = sets[kind] = { kind, base, left: 2, on: { value: 0 }, c: make(true), n: make(false) }; fetchMaps(q); return q;
}
export function wallDetail(mat, base = './') {
  const nm = mat.name.replace(/\.\d+$/, ''), d = DETAIL[nm], b = !d && BASIC[nm.replace(/^(facade|wall)_/, '')];
  if ((!d && !(b && /^(facade|wall)_/.test(nm))) || mat.userData.wall) return false;
  const kind = (d || b)[0]; 
  const tile = kind !== 'render', pave = !!(d && d[2] && mat.map), keep = !tile || kind === 'deck' || pave, map = !!mat.map, win = b && map && b.length > 3, uv = d && map && d[1], t = maps(kind, base);
  mat.userData.wall = kind; if (pave) { mat.bumpMap = mat.map; mat.bumpScale = .03; }   // 縫比磚面暗，拿來當高度就會凹下去
  const before = mat.onBeforeCompile, key0 = mat.customProgramCacheKey?.() ?? '', gc = nm === 'ground_cover';
  mat.onBeforeCompile = (s, rr) => {
    before?.call(mat, s, rr);   // 先跑原本的（例如 noisy 的深淺），再疊上質地
    Object.assign(s.uniforms, { wOn: t.on, wC: { value: t.c }, wN: { value: t.n } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 wP, wG;').replace('#include <begin_vertex>', '#include <begin_vertex>\nwP = (modelMatrix * vec4(position, 1.)).xyz; wG = mat3(modelMatrix) * normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 wP, wG; uniform sampler2D wC, wN; uniform float wOn; vec3 wT, wB, wD = vec3(0., 0., 1.); float wM = 0., wR = .85;
float wh(vec2 p){ p = fract(p * vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float wn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(wh(i), wh(i+vec2(1,0)), f.x), mix(wh(i+vec2(0,1)), wh(i+vec2(1,1)), f.x), f.y); }`)
      .replace('#include <alphamap_fragment>', `#include <alphamap_fragment>
if (wOn > .5) {
  vec3 N = normalize(wG); bool flat_ = abs(N.y) > .5;
  wT = flat_ ? vec3(1., 0., 0.) : normalize(vec3(N.z, 0., -N.x)); wB = flat_ ? vec3(0., 0., -1.) : vec3(0., 1., 0.);
  vec2 p = vec2(dot(wP, wT), dot(wP, wB)); wM = 1.;
  ${uv ? `vec2 q = vec2(vMapUv.x, 1. - vMapUv.y) * ${uv.toFixed(2)}, dx = dFdx(q), dy = dFdy(q);   // 細節版：用原本的 UV，圓弧牆才不會斷開
  if (abs(dx.x * dy.y - dx.y * dy.x) > 1e-3 * abs(dot(dFdx(p), vec2(dFdy(p).y, -dFdy(p).x)))) { float sg = dx.x * dot(dFdx(wP), wT) + dy.x * dot(dFdy(wP), wT); p = q; if (sg < 0.) wT = -wT; }` : ''}
  ${win ? `vec2 u = vec2(fract(vMapUv.x * 4.) - .5, 1. - fract(vMapUv.y * 4.)); u.x = abs(u.x);   // 窗戶、窗台、樓層線保持原樣
  bool wi = u.x < ${(b[1] + .024).toFixed(3)} && u.y > ${(b[2] - .078).toFixed(3)} && u.y < ${(b[3] + .008).toFixed(3)}; wM = (wi || u.y < .078) ? 0. : 1.;` : ''}
  {
    ${gc ? 'vec3 g0 = diffuseColor.rgb; wM = smoothstep(1.02, 1.25, g0.g / max(g0.r, 1e-3));   // 地面大圖：只有綠色的地方是草' : ''}
    vec2 s = p / vec2(${SIZE[kind].map(v => v.toFixed(3)).join(', ')}); vec3 k = texture2D(wC, s).rgb * 2.5, n = texture2D(wN, s).rgb;
    wD = vec3(n.xy * 2. - 1., 1.); wR = max(n.b, ${(ROUGH[kind] || 0).toFixed(2)}); vec3 c = diffuseColor.rgb;
    ${!keep && d && map && !gc ? 'c = diffuse * texture2D(map, vMapUv, 16.).rgb;   // 原本的大格磁磚換成平均色' : ''}
    k *= ${tile ? '.93 + .14' : '.88 + .24'} * (wn(p * vec2(.9, .22)) * .6 + wn(p * vec2(3.1, .5) + 7.) * .4);   // 大片深淺，打散重複
    diffuseColor.rgb = mix(diffuseColor.rgb, c * k, wM);
  }
}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nif (wM > 0.) roughnessFactor = wR;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
if (wM > 0.) { vec3 N = normalize(wG) * (gl_FrontFacing ? 1. : -1.); normal = ${pave ? 'normalize(normal + (viewMatrix * vec4(wT * wD.x + wB * wD.y, 0.)).xyz * .5)' : 'normalize((viewMatrix * vec4(wT * wD.x + wB * wD.y + N * wD.z, 0.)).xyz)'}; }`);
  };
  mat.customProgramCacheKey = () => [key0, 'wall', kind, pave, map, uv, gc, win && b.join()].join();
  mat.needsUpdate = true; return true;
}
