// 逐格輸出：?size=1920x1080&fps=30&run=名稱[&from=0&to=180][&list=3,5.5]。每格時間 = 格號 / fps，水波照這個時間走。
// 圖送回 film_server.py 存檔；已經有的格子跳過，所以中斷後重開同一個網址就會接著做。
import { build, find } from './path.js?v=p1'; import { SHOTS, FOV } from './shots.js?v=p1';
const Q = new URLSearchParams(location.search), fps = +(Q.get('fps') || 4), run = Q.get('run') || 'test', { w, h } = FILMSIZE, LIVE = FILMSIZE.live, big = FILMSIZE.hq, $ = i => document.getElementById(i), say = t => { document.getElementById('ftext').textContent = document.getElementById('ftag').textContent = t; if (!LIVE) document.getElementById('fmsg').hidden = true; }, wait = ms => new Promise(f => setTimeout(f, ms));
const P = build(SHOTS), total = P.at(-1).start + P.at(-1).len; window.filmInfo = { total, done: false }; let PH = false;
// 手機：只載入鏡頭拍得到、而且在畫面上夠大的建築；其他太遠太小，維持簡單版，省記憶體
function onlyNeeded(c) { const cam = c.camera.clone(), L = c.pending, big = L.map(() => 0); cam.aspect = w / h; const m = cam.projectionMatrix.clone(), pl = [], v = cam.position.clone();
  for (const s of P) for (let t = 0; t <= s.len; t += 1) { cam.position.set(...s.pos(t)); cam.fov = (s.fov || FOV) + 4; cam.up.set(0, 1, 0); cam.lookAt(...s.look(t)); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    L.forEach((q, i) => { let a = 9, b = -9, l = 9, r = -9, f = 0; for (let k = 0; k < 8; k++) { v.set(k & 1 ? q.box.max.x : q.box.min.x, k & 2 ? q.box.max.y : q.box.min.y, k & 4 ? q.box.max.z : q.box.min.z); if (-v.clone().applyMatrix4(cam.matrixWorldInverse).z < 1) continue; f++; v.applyMatrix4(m); a = Math.min(a, v.y); b = Math.max(b, v.y); l = Math.min(l, v.x); r = Math.max(r, v.x); }
      if (f && r > -1 && l < 1 && b > -1 && a < 1) big[i] = Math.max(big[i], f < 8 ? 1 : Math.max((r - l) / 2 * w / h, (b - a) / 2)); }); }
const no = L.map((q, i) => i).filter(i => !L[i].d.ground).sort((x, y) => big[y] - big[x]).slice([50, 28, 12, 0][c.tier]), cut = new Set(no), keep = L.filter((q, i) => !cut.has(i)); filmInfo.left = no.slice(0, 8).map(i => L[i].d.label + big[i].toFixed(2)); filmInfo.need = [keep.length, L.length]; L.length = 0; L.push(...keep); }
try {
  while (!window.campus) await wait(200); const c = campus, r = c.renderer; c.diag.off = 1;
  while (!c.pending.length && !c.details.length) await wait(50); say('載入建築…'); PH = !!(LIVE && c.tier >= 0);
  if (PH) { onlyNeeded(c); c.renderer.domElement.addEventListener('webglcontextlost', () => { $('fmsg').hidden = false; say('手機把 3D 畫面收回了（負擔太重），正在用較省的畫質重新載入…'); }); } const keep = setInterval(() => say(`載入建築，還有 ${c.pending.length}`), 500); await c.loadAll(); await c.around; clearInterval(keep);
  say('等地面原圖和牆面貼圖…'); for (let i = 0; i < 600 && !c.groundReady(); i++) await wait(200); await wait(1500);
  c.controls.enabled = false; if (PH) c.setLevel('auto'); else c.setLevel('film'); Object.assign(c.FILMTREE, { d: +(Q.get('tree') || (big ? 450 : 150)) }); c.setHour(+(Q.get('hour') || 15)); if (!PH) { if (!c.lake.on) c.setRefl(true); c.setAO(Q.get('ao') !== '0'); c.lake.step = 0; } c.setGrade(true);
  r.setPixelRatio(1); r.setSize(PH ? Math.round(w * 2 / 3) : w, PH ? Math.round(h * 2 / 3) : h, false); c.camera.aspect = w / h; c.camera.fov = FOV; const S = +(Q.get('shadow') || (PH ? 2048 : big ? 16384 : 8192)), N = Math.min(S, r.capabilities.maxTextureSize); c.sun.shadow.mapSize.setScalar(N); c.sun.shadow.map?.dispose(); c.sun.shadow.map = null;
  if (c.greet) { const g = innerWidth; c.greet.place(P[0].fov || FOV, w, h); }
  let cur = null;
  const shadow = s => { const [x, y, z, R] = s.shadow, cam = c.sun.shadow.camera; c.sf.c.set(x, y, z); c.sf.r = R; cam.left = cam.bottom = -R; cam.right = cam.top = R; cam.near = 10; cam.far = 4200; cam.updateProjectionMatrix(); c.sun.shadow.normalBias = R / 700 * 8192 / N; c.sun.target.position.set(x, y, z); c.sun.position.copy(c.sun.target.position).addScaledVector(c.sunDir, 2000); c.sun.target.updateMatrixWorld(); c.sun.updateMatrixWorld(); c.force(); };
  const draw = T => { const [s, t] = find(P, T), p = s.pos(t), l = s.look(t); const cut = cur !== s; if (cut) { cur = s; shadow(s); } c.camera.position.set(...p); c.camera.up.set(0, 1, 0); c.camera.fov = s.fov || FOV; c.camera.near = s.near || .5; c.camera.lookAt(...l); c.camera.updateProjectionMatrix(); c.camera.updateMatrixWorld(); c.controls.target.set(...l);
    const ms = 40000 + T * 1000; for (const m of c.waterMats) m.normalMap.offset.set(ms * .000012, ms * .000019); c.lake.tick(ms); c.sky.position.copy(c.camera.position); if (c.greet) c.greet.mesh.layers.set(s.sign ? 0 : 5); c.updateTrees(!LIVE || cut); c.draw(); if (cut && PH && c.lake.on) c.draw(); };   // 手機的倒影隔張才更新，換段時多畫一次，才不會閃一下舊的倒影
  if (LIVE) { await player(c, draw); } else {
  // 開頭淡入、結尾淡出
  const o = document.createElement('canvas'); o.width = w; o.height = h; const x = o.getContext('2d'); window.filmDraw = draw;
  const grab = T => { draw(T); x.globalAlpha = 1; x.drawImage(r.domElement, 0, 0, w, h); const f = Math.min(1, (T + .001) / 1, (total - T) / 1.5); if (f < 1) { x.globalAlpha = 1 - Math.max(0, f); x.fillStyle = '#000'; x.fillRect(0, 0, w, h); } return new Promise(f => o.toBlob(f, 'image/png')); };
  const list = Q.get('list') ? Q.get('list').split(',').map(Number) : null, have = new Set(await (await fetch('/frames/' + run)).json()), a = Math.round((+(Q.get('from') || 0)) * fps), b = Math.round((+(Q.get('to') || total)) * fps), t0 = performance.now(); let n = 0;
  draw(list ? list[0] : a / fps); // 先畫一張，讓貼圖和著色器就緒
  await wait(300); cur = null;
  for (let i = list ? 0 : a; i < (list ? list.length : b); i++) { const name = list ? 't' + list[i].toFixed(2).padStart(6, '0') : String(i).padStart(5, '0'); if (have.has(name)) continue;
    const blob = await grab(list ? list[i] : i / fps); for (let k = 0; ; k++) try { const q = await fetch(`/frame/${run}/${name}`, { method: 'POST', body: blob }); if (!q.ok) throw 0; break; } catch (e) { if (k > 20) throw new Error('存不了圖'); await wait(1000); }
    n++; const left = (list ? list.length : b) - i - 1, s = (performance.now() - t0) / n / 1000; say(`第 ${i + 1} 格，每格 ${s.toFixed(2)} 秒，還要 ${Math.ceil(left * s / 60)} 分鐘`); filmInfo.at = i; filmInfo.per = s; if (r.getContext().isContextLost()) throw new Error('3D 畫面中斷，重新整理就會接著做'); await wait(0); }
  say('完成'); filmInfo.done = true; }
} catch (e) { say('錯誤：' + e.message); filmInfo.error = e.message + e.stack; console.error(e); }

// 即時播放：照實際經過的時間走，跟不上就跳格，不會變慢動作
async function player(c, draw) {
  const names = P.map(s => s.name), tag = $('ftag'), bar = $('fbar'), msg = $('fmsg'), mmss = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
  for (const [i, s] of P.entries()) { say(`準備第 ${i + 1} / ${P.length} 段…`); await wait(30); draw(s.start + .01); draw(s.start + s.len - .05); }   // 先把每段畫過一次，播放時才不會頓
  let lock = null, T = 0, on = false, last = 0, n = 0, mark = 0, fps = 0, idle = 0; const stat = P.map(() => [0, 0]);
  const btn = (t, f) => { const b = document.createElement('button'); b.textContent = t; b.onclick = () => { f(); b.blur(); wake(); }; bar.append(b); return b; };
  const range = document.createElement('input'); range.type = 'range'; range.min = 0; range.max = total; range.step = .1; range.setAttribute('aria-label', '時間'); range.oninput = () => seek(+range.value); bar.append(range);
  const play = btn('暫停', () => set(!on)); btn('從頭播', () => { seek(0); set(true); }); if (document.fullscreenEnabled) btn('全螢幕', full); const jump = names.map((t, i) => btn(PH ? `${i + 1}` : `${i + 1} ${t}`, () => seek(P[i].start)));
  function full() { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.().catch(() => {}); }
  function set(v) { on = v; last = performance.now(); n = 0; mark = last; play.textContent = on ? '暫停' : '播放'; if (on) navigator.wakeLock?.request('screen').then(k => { lock?.release(); lock = k; }).catch(() => {}); else { lock?.release(); lock = null; } }
  function seek(t) { T = Math.min(total - .01, Math.max(0, t)); show(); }
  function wake() { document.body.classList.remove('idle'); clearTimeout(idle); idle = setTimeout(() => on && document.body.classList.add('idle'), 2500); }
  function show() { draw(T); const s = find(P, T)[0], i = P.indexOf(s); range.value = T; tag.textContent = `第 ${i + 1} 段 ${s.name}　${mmss(T)} / ${mmss(total)}${fps ? `　${fps} 張/秒` : ''}`; jump.forEach((b, k) => b.classList.toggle('on', k === i)); return i; }
  const loop = now => { requestAnimationFrame(loop); if (!on) return; T += Math.max(0, now - last) / 1000; last = now; if (T >= total) { T = total - .01; show(); set(false); wake(); end(); return; }
    const i = show(); stat[i][0]++; n++; if (now - mark > 1000) { fps = Math.round(n * 1000 / (now - mark)); stat[i][1] = Math.min(stat[i][1] || 999, fps); n = 0; mark = now; } };
  const start = document.createElement('button'); function end() { msg.hidden = false; $('ftext').textContent = '播完了'; start.textContent = PH ? '再播一次（較順）' : '再播一次'; }
  const mode = all => { c.setAO(all); c.setRefl(all); LV.near = all ? 200 : 120; r.setSize(all ? w : Math.round(w * 2 / 3), all ? h : Math.round(h * 2 / 3), false); }, r = c.renderer, LV = c.LEVELS.auto, more = document.createElement('button');
  more.textContent = '播放（效果全開，可能較慢）'; more.hidden = !PH || c.tier > 0; more.onclick = () => { mode(true); go(); }; const go = () => { msg.hidden = true; if (!document.fullscreenElement) full(); seek(0); set(true); wake(); };
  start.textContent = PH ? '播放（較順）' : '播放（全螢幕）'; start.onclick = () => { if (PH) mode(false); go(); }; const ask = `鏡頭路線試播，${mmss(total)}，共 ${P.length} 段。` + (PH ? '點畫面可以暫停或跳段。' + (c.tier > 0 ? '剛才手機中斷過，這次用較省的畫質。' : '') : '滑鼠移到下方可以暫停或跳段，空白鍵也能暫停。'); $('ftext').textContent = ask;
  if (PH && !navigator.standalone && !matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches) { const tip = document.createElement('small'); tip.textContent = '想要整個螢幕滿版：按瀏覽器的「分享」→「加入主畫面」，再從主畫面打開。'; tip.style.maxWidth = '19em'; $('ftext').after(tip); } const credit = document.createElement('small'); credit.innerHTML = document.getElementById('credit').innerHTML; credit.style.cssText = 'font-size:13px;opacity:.8'; credit.querySelectorAll('a').forEach(x => x.style.color = '#fff'); msg.append(start, more, credit); bar.hidden = false;
  addEventListener('pointermove', wake); addEventListener('pointerdown', wake); addEventListener('keydown', e => { if (e.code === 'Space') { e.preventDefault(); if (msg.hidden) set(!on); } else if (e.code === 'ArrowRight') seek(T + 5); else if (e.code === 'ArrowLeft') seek(T - 5); else return; wake(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) set(false); }); seek(0); filmInfo.ready = true; Object.assign(filmInfo, { now: () => T, seek, set, stat }); requestAnimationFrame(loop);
}
