/* 手機當機測試：自動輪流試不同組合。當掉就重開並接著試，結果留在瀏覽器裡。 */
(() => {
const KEY = 'campusTest2', $ = id => document.getElementById(id), Q = new URLSearchParams(location.search);
const T = [
  ['基準：全部照順序載入', {}],
  ['和正式版一樣的速度', { normal: 1 }],
  ['29 個球場和藝術品都不載', { none: 1 }],
  ['跳過「籃球場看台」', { skip: ['籃球場看台'] }],
  ['跳過「奕園入口石碑」', { skip: ['奕園入口石碑'] }],
  ['跳過籃球場、奕園、看台', { skip: ['籃球場', '奕園入口石碑', '籃球場看台'] }],
  ['倒過來的順序', { rev: 1 }],
  ['只載「籃球場看台」', { only: ['籃球場看台'] }],
  ['只載「奕園入口石碑」', { only: ['奕園入口石碑'] }],
  ['只載前 25 個', { stop: 25 }],
  ['關掉牆面質地', { noWall: 1 }],
  ['關掉陰影', { noShadow: 1 }],
  ['關掉 polygonOffset', { noOffset: 1 }],
  ['不縮小也不釋放貼圖圖片', { keepBmp: 1 }],
  ['貼圖改用一般圖片載入', { img: 1 }],
  ['29 個項目不用貼圖', { noTex: 1 }],
  ['不做走路用的格子', { noGrid: 1 }],
  ['改用第一頂點模式', { prov: 1 }],
  ['不載周圍道路', { noAround: 1 }],
  ['不畫樹', { noTrees: 1 }],
  ['每一格都等顯示晶片畫完', { sync: 1 }],
  ['不改寫原本模型的索引', { noIx: 1 }]];
const load = () => { for (const f of [() => localStorage.getItem(KEY), () => window.name]) try { const v = JSON.parse(f()); if (v?.test) return v; } catch { /* 換下一個 */ } return null; };
const S = load() || { test: 1, i: -1, res: [], cur: null, slow: 0, env: null };
const save = () => { const t = JSON.stringify(S); try { localStorage.setItem(KEY, t); } catch { /* 不能存 */ } try { window.name = t; } catch { /* 不能存 */ } };
const t0 = performance.now(), sec = () => ((performance.now() - t0) / 1000).toFixed(1);
let ended = false;
const steps = { step(s) { if (ended || !S.cur) return; S.cur.log.push(sec() + ' ' + s); if (S.cur.log.length > 16) S.cur.log.splice(0, S.cur.log.length - 16); S.cur.at = Date.now(); save(); const e = $('tNow'); if (e) e.textContent = s; },
  msg(s) { if (!S.cur) return; S.cur.msg = [...(S.cur.msg || []), String(s).slice(0, 160)].slice(-3); save(); } };
for (const k of ['error', 'warn']) { const o = console[k]; console[k] = (...a) => { steps.msg(a.map(x => x?.message || String(x)).join(' ')); o.apply(console, a); }; }
addEventListener('error', e => steps.msg('ERR ' + e.message)); addEventListener('unhandledrejection', e => steps.msg('REJ ' + (e.reason?.message || e.reason)));
// 下一個要試哪一個
function next() {
  let i = S.res.length ? S.res.at(-1).i + 1 : 0; const base = S.res.find(r => r.i === 0), n1 = S.res.find(r => r.i === 1);
  if (i === 1 && base && !base.ok) i = 2;                                   // 快速版就會當，不必再試慢的
  if (n1 && !n1.ok) S.slow = 1;                                            // 只有慢的會當，後面都用慢的
  if (n1 && n1.ok && base?.ok && i === 2) return -1;                       // 兩個都沒當：先停，回報
  return i < T.length ? i : -1;
}
function finish(ok, why) {
  if (ended || !S.cur) return; const c = S.cur; S.res.push({ i: c.i, ok, why, ft: ok ? null : (window.TEST.frames || []).join(' '), s: +sec() || 0, n: c.n || 0, log: c.log.slice(-7), msg: c.msg }); S.cur = null; ended = true; save(); const j = next(); S.i = j; save();
  if (j < 0) return show(); $('tNow').textContent = (ok ? '通過' : '當掉') + '，3 秒後試下一個…'; setTimeout(() => location.reload(), ok ? 800 : 3000);
}
const css = 'position:fixed;inset:0;z-index:99;overflow:auto;background:#fff;color:#22182a;padding:14px 16px 40px;font:14px/1.45 system-ui,sans-serif';
const el = (h, st) => { const d = document.createElement('div'); d.style.cssText = st; d.innerHTML = h; document.body.append(d); return d; };
const esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
function show() {
  document.querySelectorAll('.tbox').forEach(e => e.remove());
  const bad = S.res.filter(r => !r.ok), f = bad[0], d = el(`<b style="font-size:19px;color:#7f1084">測試完成，請截這張圖</b><div style="font-size:12px;color:#6a5f73;margin:4px 0">${esc(S.env || '')}</div>`
    + S.res.map(r => `<div style="font-size:12px;line-height:17px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${r.ok ? '✅' : '❌'} ${esc(T[r.i][0])}<span style="color:#6a5f73;font-size:10.5px"> ${r.ok ? r.s + '秒 ' + r.n + '項' : r.s + '秒 ' + r.n + '項 ' + (r.why === '畫面被收回' ? '' : esc(r.why) + ' ') + esc((r.log.at(-1) || '').split('（')[0])}</span></div>`).join('')
    + (f ? `<div style="margin-top:6px;font-size:10.5px;line-height:1.35"><b>第一次當掉前的步驟</b><br>${f.log.map(esc).join('<br>')}${f.ft ? '<br>最後幾格（間隔/指令 毫秒）：' + esc(f.ft) : ''}${f.msg ? '<br>訊息：' + f.msg.map(esc).join('<br>') : ''}</div>` : '<p>全部通過，沒有當掉。</p>')
    + '<p style="margin:8px 0"><button id="tAgain">重新測試</button></p>', css); d.className = 'tbox'; $('tAgain').onclick = () => { S.res = []; S.i = -1; S.cur = null; S.slow = 0; save(); start(); };
}
function start() { S.i = 0; save(); location.reload(); }
window.TEST = { ...steps, S, finish, sec, count(n) { if (S.cur) S.cur.n = n; }, env(t) { S.env = t; save(); }, fake: Q.get('fake'), quick: Q.has('quick'),
  blank() { S.blank = (S.blank || 0) + 1; S.cur = null; ended = true; save(); if (S.blank < 3) return setTimeout(() => location.reload(), 4000); S.blank = 0; save(); el('<b style="font-size:18px">顯示晶片沒有恢復</b><p>請把 Chrome 從背景整個關掉，再重新打開同一個網址，測試會自動接著做。</p>', css); } };
addEventListener('DOMContentLoaded', () => {
  if (S.cur) { const c = S.cur; S.res.push({ i: c.i, ok: false, why: '整頁被關掉', s: Math.round((c.at - c.start) / 1000), n: c.n || 0, log: c.log.slice(-7), msg: c.msg }); S.cur = null; S.i = next(); save(); }   // 上一輪沒有收尾：整頁被系統關掉
  $('load').hidden = true;
  if (S.i < 0) { if (S.res.length) return show(); const d = el(`<b style="font-size:20px;color:#7f1084">手機當機測試</b><p>按下開始後會自動輪流試 ${T.length} 種組合，大約 10 到 15 分鐘。畫面會自己重新載入很多次，這是正常的。</p><p>請讓手機亮著、停在這一頁，最好插著電。最後出現結果時截一張圖就好。如果出現「重複發生問題」，重新打開同一個網址就會接著測。</p><p><button id="tGo" style="font-size:18px;padding:10px 26px;background:#7f1084;color:#fff">開始測試</button></p>`, css); d.className = 'tbox'; $('tGo').onclick = start; return; }
  const t = T[S.i]; S.cur = { i: S.i, log: [], start: Date.now(), at: Date.now(), n: 0 }; save(); window.TEST.o = { ...t[1], ...(S.slow ? { normal: 1 } : {}) };
  el(`<b>測試 ${S.i + 1} / ${T.length}：${esc(t[0])}</b><div id="tNow" style="font-size:12px;overflow-wrap:anywhere"></div><div style="font-size:12px;color:#6a5f73">已當掉 ${S.res.filter(r => !r.ok).length} 次、通過 ${S.res.filter(r => r.ok).length} 次。請讓手機亮著，停在這一頁。</div>`, 'position:fixed;left:10px;right:10px;top:10px;z-index:98;background:#fffffff2;border-radius:10px;padding:10px 14px;font:14px/1.45 system-ui,sans-serif');
  $('panel').hidden = $('perf').hidden = true; navigator.wakeLock?.request('screen').catch(() => {});
  document.addEventListener('visibilitychange', () => { if (S.cur) { S.cur.log.push(sec() + (document.hidden ? ' 切到背景' : ' 回到畫面')); save(); if (!document.hidden) navigator.wakeLock?.request('screen').catch(() => {}); } });
  setTimeout(() => finish(false, '超過 150 秒沒有完成'), 150000);
  steps.step('開始'); const s = document.createElement('script'); s.type = 'module'; s.src = 'test/app.js?v=' + document.documentElement.dataset.v; document.body.append(s);
});
})();
