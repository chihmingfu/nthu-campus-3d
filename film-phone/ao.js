/* 環境遮蔽（AO）：牆角、屋簷下、樹底照不到天光的地方自然變暗。
   場景先畫到一張和畫面同樣設定的圖（同樣的抗鋸齒、色調），再用深度算遮蔽、去雜訊、乘回去。關掉時完全不走這裡。 */
import * as THREE from 'three';
const VS = 'void main(){ gl_Position = vec4(position.xy, 0., 1.); }';
const COMMON = `precision highp float; precision highp sampler2D; uniform sampler2D tD; uniform vec4 uP; uniform vec2 uNF; out vec4 o;
float lin(float d){ return uNF.x * uNF.y / (uNF.y - d * (uNF.y - uNF.x)); }
float Z(ivec2 p){ return lin(texelFetch(tD, clamp(p, ivec2(0), textureSize(tD, 0) - 1), 0).r); }
vec3 at(ivec2 p){ vec2 s = vec2(textureSize(tD, 0)); p = clamp(p, ivec2(0), ivec2(s) - 1); vec2 n = (vec2(p) + .5) / s * 2. - 1.; float z = Z(p); return vec3((n + uP.zw) / uP.xy * z, -z); }
`;
// 逐方向找地平線（GTAO）：半徑隨距離放大，遠看仍有貼地感，也不會小於幾個像素而閃爍
const AO = COMMON + `uniform vec2 uSize; uniform vec3 uUp;
void main(){ vec2 full = vec2(textureSize(tD, 0)), k = full / uSize; ivec2 p = ivec2(gl_FragCoord.xy * k); float d0 = texelFetch(tD, p, 0).r; if (d0 >= 1.) { o = vec4(1.); return; }
  vec3 P = at(p); float z = -P.z; if (z > FAR1) { o = vec4(1.); return; }
  vec3 r = at(p + ivec2(1, 0)) - P, l = P - at(p - ivec2(1, 0)), u = at(p + ivec2(0, 1)) - P, d = P - at(p - ivec2(0, 1));
  ivec2 E = ivec2(full) - 1; vec3 N = normalize(cross(p.x == 0 || p.x < E.x && abs(r.z) < abs(l.z) ? r : l, p.y == 0 || p.y < E.y && abs(u.z) < abs(d.z) ? u : d)), V = normalize(-P); 
  float R = clamp(z * .022, 2.6, 16.), px = min(R * uP.y * .5 * full.y / z, full.y * .22); if (px < 2.) { o = vec4(1.); return; }
  ivec2 c = ivec2(gl_FragCoord.xy) & 3; float n1 = float((c.x * 4 + c.y * 7 + ((c.x ^ c.y) << 2)) & 15) / 16., n2 = float(((c.y - c.x) & 3) * 4 + ((c.x + c.y * 2) & 3)) / 16.; float sum = 0.;
  float wall = 1. - smoothstep(.2, .5, abs(dot(N, uUp))), t0 = mix(.02, .3, wall), t1 = mix(.1, .8, wall);   // 牆面上的窗框、窗台只凸出幾公分，半尺寸的圖算不準，移動時會閃，所以不算；屋簷、牆角、地面都比這個大
  for (int i = 0; i < DIRS; i++) { float a = (float(i) + n1) * 3.14159265 / float(DIRS); vec2 w = vec2(cos(a), sin(a)); vec3 D = vec3(w, 0.), T = D - dot(D, V) * V, A = normalize(cross(D, V)), Np = N - A * dot(N, A); float L = length(Np);
    float cn = clamp(dot(Np, V) / max(L, 1e-4), -1., 1.), g = sign(dot(T, Np)) * acos(cn); vec2 h = vec2(cos(g + 1.5707963), cos(g - 1.5707963));
    for (int j = 0; j < STEPS; j++) { float t = (float(j) + .3 + n2 * .7) / float(STEPS); vec2 off = w * (t * t * px + 1.);
      for (int q = 0; q < 2; q++) { ivec2 sp = p + ivec2(round(q == 0 ? off : -off)); if (any(lessThan(sp, ivec2(0))) || any(greaterThanEqual(sp, ivec2(full)))) continue; vec3 S = at(sp) - P; float e = length(S), f = clamp(1.35 - 1.35 * e * e / (R * R), 0., 1.) * smoothstep(t0, t1, dot(S, N) - z * .0008), H = dot(S, V) / max(e, 1e-4); if (q == 0) h.x = max(h.x, mix(cos(g + 1.5707963), H, f)); else h.y = max(h.y, mix(cos(g - 1.5707963), H, f)); } }
    float h1 = -acos(clamp(h.y, -1., 1.)), h2 = acos(clamp(h.x, -1., 1.));
    sum += L * .25 * ((cn + 2. * h1 * sin(g) - cos(2. * h1 - g)) + (cn + 2. * h2 * sin(g) - cos(2. * h2 - g))); }
  float ao = clamp(sum / float(DIRS), 0., 1.); o = vec4(mix(ao, 1., max(smoothstep(FAR0, FAR1, z), 1. - smoothstep(2., 6., px)))); }`;
// 去掉比幾個像素還細的暗點和暗線（路緣、標線這類一兩個像素高的東西算不準）：涵蓋這一點的每個小窗取最亮，再取其中最暗
const CLOSE = `precision highp float; uniform sampler2D tA; uniform vec2 uSize; out vec4 o;
void main(){ ivec2 p = ivec2(gl_FragCoord.xy), m = ivec2(uSize) - 1; float v[M * M]; for (int i = 0; i < M * M; i++) v[i] = texelFetch(tA, clamp(p + ivec2(i % M - K, i / M - K), ivec2(0), m), 0).r;
  float r = 1.; for (int y = 0; y <= K; y++) for (int x = 0; x <= K; x++) { float b = 0.; for (int j = 0; j <= K; j++) for (int i = 0; i <= K; i++) b = max(b, v[(y + j) * M + x + i]); r = min(r, b); } o = vec4(r); }`;
const BLUR = COMMON + `uniform sampler2D tA; uniform ivec2 uDir; uniform vec2 uSize;
void main(){ ivec2 p = ivec2(gl_FragCoord.xy), m = ivec2(uSize) - 1; vec2 k = vec2(textureSize(tD, 0)) / uSize; float z = Z(ivec2((vec2(p) + .5) * k)), a = 0., w = 0.; float g = (Z(ivec2((vec2(p + uDir) + .5) * k)) - Z(ivec2((vec2(p - uDir) + .5) * k))) * .5; g = clamp(g, -z * .02, z * .02);
  for (int i = -3; i <= 3; i++) { ivec2 q = clamp(p + uDir * i, ivec2(0), m); float e = abs(Z(ivec2((vec2(q) + .5) * k)) - z - g * float(i)), W = exp(-float(i * i) * .12) * max(0., 1. - e / (.12 + z * .006)) + 1e-5; a += texelFetch(tA, q, 0).r * W; w += W; } o = vec4(a / w); }`;
// 放大回原尺寸時只採用深度相近的點，物體邊緣才不會有黑暈；直立的牆面和窗戶（alpha .25）完全不加；樹葉（alpha 較小）減弱，太陽直射的亮面也減弱
const MIX = COMMON + `uniform sampler2D tC, tA; uniform vec2 uSize; uniform float uK; uniform bool uShow;
void main(){ ivec2 p = ivec2(gl_FragCoord.xy); vec4 c = texelFetch(tC, p, 0); float d = texelFetch(tD, p, 0).r; if (d >= 1.) { o = vec4(uShow ? vec3(1.) : c.rgb, 1.); return; }
  float z = lin(d), a = 0., w = 0.; vec2 k = vec2(textureSize(tD, 0)) / uSize, s = (vec2(p) + .5) / k - .5; ivec2 b = ivec2(floor(s)), m = ivec2(uSize) - 1; vec2 f = s - vec2(b);
  for (int i = 0; i < 4; i++) { ivec2 e = ivec2(i & 1, i >> 1), q = clamp(b + e, ivec2(0), m); float W = ((e.x == 1 ? f.x : 1. - f.x) * (e.y == 1 ? f.y : 1. - f.y) + .02) * max(1e-4, 1. - abs(Z(ivec2((vec2(q) + .5) * k)) - z) / (.15 + z * .02)); a += texelFetch(tA, q, 0).r * W; w += W; }
  a /= w; float l = dot(c.rgb, vec3(.3, .59, .11)), v = pow(clamp(a, .34, 1.), uK * (c.a < .5 ? .35 * smoothstep(.25, .5, c.a) : mix(.35, 1., smoothstep(.5, 1., c.a))) * (1. - .45 * smoothstep(.45, .9, l))); o = vec4(uShow ? vec3(v) : c.rgb * v, 1.); }`;

export const leafA = { value: 1 };   // 畫給 AO 用的圖時，樹葉的 alpha 改成 .5 當記號；直接畫到畫面時一定要是 1
export function makeAO(renderer, { lite = false, samples = 4 } = {}) {
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), tri = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3))); tri.frustumCulled = false;
  const U = { tD: { value: null }, uP: { value: new THREE.Vector4() }, uUp: { value: new THREE.Vector3(0, 1, 0) }, uNF: { value: new THREE.Vector2() }, uSize: { value: new THREE.Vector2() }, tC: { value: null }, uK: { value: .8 }, uShow: { value: false } };
  const mk = (fs, extra, defines) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VS, fragmentShader: fs, uniforms: { ...U, ...extra }, defines: defines || {}, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending });
  const mC = mk(CLOSE, { tA: { value: null } }, { K: lite ? 1 : 2, M: lite ? 3 : 5 }), mA = mk(AO, {}, { DIRS: lite ? 2 : 3, STEPS: lite ? 3 : 6, FAR0: '80.', FAR1: '260.' }), mB = mk(BLUR, { tA: { value: null }, uDir: { value: new THREE.Vector2(1, 0) } }), mM = mk(MIX, { tA: { value: null } });
  let main, a, b; const size = new THREE.Vector2();
  function free() { for (const t of [main, a, b]) t?.dispose(); main?.depthTexture?.dispose(); main = a = b = null; }
  function fit() { renderer.getDrawingBufferSize(size); if (main && main.width === size.x && main.height === size.y) return; free();
    main = new THREE.WebGLRenderTarget(size.x, size.y, { samples, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, colorSpace: THREE.SRGBColorSpace, internalFormat: 'RGBA8', depthTexture: new THREE.DepthTexture(size.x, size.y, THREE.UnsignedIntType) });
    main.isXRRenderTarget = true;   // 讓 three.js 照「直接畫到畫面」的方式處理色調和色彩，結果和沒開 AO 時逐點相同
    const s = Math.min(window.FILMSIZE?.ao || .5, Math.sqrt((lite ? 3e5 : window.FILMSIZE?.hq ? 4e6 : 1.1e6) / (size.x * size.y))), o = { depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, format: THREE.RedFormat };
    U.uSize.value.set(Math.ceil(size.x * s), Math.ceil(size.y * s)); a = new THREE.WebGLRenderTarget(U.uSize.value.x, U.uSize.value.y, o); b = a.clone(); U.tD.value = main.depthTexture; U.tC.value = main.texture; }
  const pass = (m, t) => { tri.material = m; renderer.setRenderTarget(t); renderer.render(tri, cam); };
  return { uniforms: U, free, get mb() { return main ? Math.round(size.x * size.y * (8 * (samples || 0) + 8) / 1e6) : 0; }, render(scene, camera) { fit(); const auto = renderer.autoClear; const ex = renderer.toneMappingExposure; leafA.value = .5; renderer.toneMappingExposure = ex * 2; renderer.setRenderTarget(main); renderer.render(scene, camera); leafA.value = 1; renderer.toneMappingExposure = ex; const { triangles, calls } = renderer.info.render, e = camera.projectionMatrix.elements, sh = renderer.shadowMap.needsUpdate;
    U.uP.value.set(e[0], e[5], e[8], e[9]); U.uUp.value.set(0, 1, 0).transformDirection(camera.matrixWorldInverse); U.uNF.value.set(camera.near, camera.far); renderer.autoClear = false;
    pass(mA, b); mC.uniforms.tA.value = b.texture; pass(mC, a); mB.uniforms.tA.value = a.texture; mB.uniforms.uDir.value.set(1, 0); pass(mB, b); mB.uniforms.tA.value = b.texture; mB.uniforms.uDir.value.set(0, 1); pass(mB, a); mM.uniforms.tA.value = a.texture; pass(mM, null);
    renderer.autoClear = auto; renderer.shadowMap.needsUpdate = sh; Object.assign(renderer.info.render, { triangles, calls }); } };
}
