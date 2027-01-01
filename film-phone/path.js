// 鏡頭路線：每段的關鍵點用自然三次樣條連起來（速度和加速度都連續）
function spline(T, V) { const n = T.length; if (n === 2) return t => V[0] + (V[1] - V[0]) * (t - T[0]) / (T[1] - T[0]);
  const a = Array(n).fill(0), b = Array(n).fill(1), c = Array(n).fill(0), d = Array(n).fill(0); for (let i = 1; i < n - 1; i++) { const h0 = T[i] - T[i - 1], h1 = T[i + 1] - T[i]; a[i] = h0; b[i] = 2 * (h0 + h1); c[i] = h1; d[i] = 6 * ((V[i + 1] - V[i]) / h1 - (V[i] - V[i - 1]) / h0); }
  for (let i = 1; i < n; i++) { const m = a[i] / b[i - 1]; b[i] -= m * c[i - 1]; d[i] -= m * d[i - 1]; } const M = Array(n).fill(0); M[n - 1] = d[n - 1] / b[n - 1]; for (let i = n - 2; i >= 0; i--) M[i] = (d[i] - c[i] * M[i + 1]) / b[i];
  return t => { let i = 0; while (i < n - 2 && t > T[i + 1]) i++; const h = T[i + 1] - T[i], A = (T[i + 1] - t) / h, B = (t - T[i]) / h; return A * V[i] + B * V[i + 1] + ((A ** 3 - A) * M[i] + (B ** 3 - B) * M[i + 1]) * h * h / 6; }; }
export function build(SHOTS) { let at = 0; return SHOTS.map(s => { const T = s.keys.map(k => k[0]), f = [0, 1, 2].map(i => spline(T, s.keys.map(k => k[1][i]))), g = [0, 1, 2].map(i => spline(T, s.keys.map(k => k[2][i]))), q = { ...s, start: at, len: T.at(-1), pos: t => f.map(h => h(t)), look: t => g.map(h => h(t)) }; at += q.len; return q; }); }
export const find = (P, t) => { const s = P.findLast(s => t >= s.start - 1e-6) || P[0]; return [s, Math.min(s.len, t - s.start)]; };
