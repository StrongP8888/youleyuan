// 八種毛孩：兩腳站立的 Q 版軟膠公仔。每隻是一張蒙皮網格（一次繪製），骨頭就是會動的部位；特別的表情另外掛小網格，用到才顯示。
// 花色不用貼圖：每個頂點存「離色塊邊緣多遠」，在著色器裡切出乾淨的邊，所以面數不多、放大看邊緣還是圓滑的。
// 用法：const p = new Pet('corgi', { color, seed }); scene.add(p.g); 每一格 p.pose(state, dt)。
import { T } from './stage.js';
import { toy, mx } from './geo.js';
import { clamp, lerp, smooth, sat, damp, noise, back, TAU } from './util.js';

const V3 = T.Vector3, PI = Math.PI, abs = Math.abs, sin = Math.sin, cos = Math.cos, max = Math.max, min = Math.min;
const INK = '#221a2a', CREAM = '#fff6e8', PINK = '#ff9fae';

// ───────── 骨頭（公仔面向 +Z，左手在 +X）─────────
const NAMES = ['hip', 'body', 'head', 'earL', 'earL2', 'earR', 'earR2', 'armL', 'foreL', 'armR', 'foreR', 'legL', 'legR', 'tail', 'tail2', 'tail3', 'knot', 'tuft', 'eyeL', 'eyeR', 'spL', 'spR', 'brL', 'brR', 'mIdle', 'mOpen', 'mTight', 'mSad', 'mOh', 'jaw', 'stars', 'cream', 'sweat', 'fire'];
const B = Object.fromEntries(NAMES.map((n, i) => [n, i]));
const PARENT = { hip: -1, body: 0, head: 1, earL: 2, earL2: 3, earR: 2, earR2: 5, armL: 1, foreL: 7, armR: 1, foreR: 9, legL: 0, legR: 0, tail: 1, tail2: 13, tail3: 14, knot: 1 };
const parentOf = n => PARENT[n] ?? B.head;

// ───────── 造型工具 ─────────
const icoCache = new Map();
function ico(d) { if (!icoCache.has(d)) { const g = new T.IcosahedronGeometry(1, d); g.deleteAttribute('uv'); g.deleteAttribute('normal'); icoCache.set(d, T.mergeVertices(g, 1e-4)); } return icoCache.get(d).clone(); }
function tidy(g) { // 合併重複的點、丟掉面積為零的三角形、算平滑法線
  for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k);
  g = T.mergeVertices(g, 1e-5); const i = g.index.array, o = []; for (let k = 0; k < i.length; k += 3) if (i[k] !== i[k + 1] && i[k + 1] !== i[k + 2] && i[k] !== i[k + 2]) o.push(i[k], i[k + 1], i[k + 2]);
  g.setIndex(o); g.computeVertexNormals(); return g;
}
const warp = (g, fn) => { const p = g.attributes.position, v = new V3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); fn(v); p.setXYZ(i, v.x, v.y, v.z); } return tidy(g); };
const ball = (d, x, y, z, rx, ry = rx, rz = rx, fn) => warp(ico(d), v => { v.set(v.x * rx, v.y * ry, v.z * rz); fn?.(v); v.x += x; v.y += y; v.z += z; });
const dome = (seg, rings, a, b, c) => tidy(new T.SphereGeometry(1, seg, rings, 0, TAU, 0, PI / 2).rotateX(PI / 2).scale(a, b, c)); // 朝 +Z 的半球
// 沿著曲線掃出來的圓管：rad(t) 回傳半徑或 [左右半徑, 前後半徑]，兩端自動收圓
// o.open0：起點不收圓（藏在身體裡，把圈數省給看得到的地方）。粗的管子兩端各留三圈收圓、中間平均分；細的筆畫用餘弦分布就好
function sweep(pts, rad, seg = 8, n = 8, o = {}) {
  const c = new T.CatmullRomCurve3(pts.map(p => (p.isVector3 ? p : new V3(...p)))), L = c.getLength(), ref = new V3(...(o.ref || [0, 0, 1])), pos = [], idx = [], p = new V3(), t = new V3(), b = new V3(), m = new V3(), e = o.even ?? 0.35, R1 = k => { const r = rad(k); return (Array.isArray(r) ? max(...r) : r) / L; }, r0 = R1(0), r1 = R1(1), cap = !o.raw && seg >= 8 && e !== 0.75;
  for (let i = 0; i <= seg; i++) {
    const s = i / seg, n0 = o.open0 ? 0 : 3, u = cap ? (i < n0 ? r0 * (1 - cos((i * PI) / 6)) : i > seg - 3 ? 1 - r1 * (1 - cos(((seg - i) * PI) / 6)) : lerp(o.open0 ? 0 : r0, 1 - r1, (i - n0) / (seg - 3 - n0))) : lerp((1 - cos(PI * s)) / 2, s, e); if (o.raw) { c.getPoint(s, p); c.getTangent(clamp(s, 0.001, 0.999), t); } else { c.getPointAt(u, p); c.getTangentAt(clamp(u, 0.001, 0.999), t); } if (i === 0 || o.ref) b.crossVectors(t, abs(t.z) > 0.9 && !o.ref ? ref.set(-1, 0, 0) : ref).normalize(); else b.addScaledVector(t, -b.dot(t)).normalize(); m.crossVectors(b, t); // 沒指定方向就順著上一圈轉，彎來彎去也不會扭到
    let r = rad(u); if (!Array.isArray(r)) r = [r, r]; const q = max(r[0], r[1]), d0 = o.open0 ? 9 : (u * L) / q, d1 = o.open1 ? 9 : ((1 - u) * L) / q, k = (d0 < 1 ? Math.sqrt(1 - (1 - d0) ** 2) : 1) * (d1 < 1 ? Math.sqrt(max(0, 1 - (1 - d1) ** 2)) : 1);
    for (let j = 0; j < n; j++) { const a = (j / n) * TAU; pos.push(p.x + (b.x * cos(a) * r[0] + m.x * sin(a) * r[1]) * k, p.y + (b.y * cos(a) * r[0] + m.y * sin(a) * r[1]) * k, p.z + (b.z * cos(a) * r[0] + m.z * sin(a) * r[1]) * k); }
  }
  for (let i = 0; i < seg; i++) for (let j = 0; j < n; j++) { const a = i * n + j, d = i * n + ((j + 1) % n); idx.push(a, a + n, d, d, a + n, d + n); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx); return tidy(g);
}
// 一個由「方向 → 表面位置」定義的曲面（頭、身體、青蛙的眼窩）；proj(x, y) 找出從正面（或背面）看過去那一點的位置與法線，五官就能服貼
class Surf {
  constructor(c, f, r) { this.c = new V3(...c); this.f = f; this.r = r; }
  at(n, out) { this.f(out.copy(n), n); return out.add(this.c); }
  geo(d) { return warp(ico(d), v => this.at(v.clone().normalize(), v)); }
  p(x, y, s = 1) { // x、y 是相對中心的座標
    const n = new V3(), q = new V3(); let a = x / this.r[0], b = y / this.r[1];
    for (let i = 0; i < 24; i++) { const l = Math.hypot(a, b); if (l > 0.985) { a *= 0.985 / l; b *= 0.985 / l; } n.set(a, b, s * Math.sqrt(1 - a * a - b * b)); this.at(n, q); a += ((x - q.x + this.c.x) / this.r[0]) * 0.8; b += ((y - q.y + this.c.y) / this.r[1]) * 0.8; }
    return q;
  }
  proj(x, y, off = 0, s = 1) { const e = 0.012, p = this.p(x, y, s), u = this.p(x + e, y, s).sub(this.p(x - e, y, s)), v = this.p(x, y + e, s).sub(this.p(x, y - e, s)), n = u.cross(v).normalize().multiplyScalar(s); return { p: p.addScaledVector(n, off), n }; }
}
const G2 = (w, h, d) => new T.SphereGeometry(1, 8, 6).scale(w * 0.56, h * 0.56, d * 0.7); // 小門牙
const facing = (f, k = 1, roll = 0) => { const q = new T.Quaternion().setFromUnitVectors(new V3(0, 0, 1), new V3(f.n.x * k, f.n.y * k, max(0.05, f.n.z)).normalize()); return new T.Matrix4().compose(f.p, q.multiply(new T.Quaternion().setFromAxisAngle(new V3(0, 0, 1), roll)), new V3(1, 1, 1)); };
// 貼在臉上的一筆（兩端圓頭）
const stroke = (S, pts, r, seg = 8, n = 5, off = 0.25, o = { even: 0.75 }) => sweep(pts.map(([x, y]) => S.proj(x, y, r * off).p), () => r, seg, n, o);
// 貼在臉上的一塊（嘴巴裡面）：edge(角度) 回傳外框座標
function patch(S, cx, cy, edge, off = 0.006, seg = 18, rings = 3) {
  const pos = [], idx = [], add = (x, y, o) => { const q = S.proj(x, y, o).p; pos.push(q.x, q.y, q.z); }; add(cx, cy, off * 1.8);
  for (let r = 1; r <= rings; r++) for (let i = 0; i < seg; i++) { const [x, y] = edge((i / seg) * TAU), k = r / rings; add(lerp(cx, cx + x, k), lerp(cy, cy + y, k), r === rings ? -0.004 : off * (1.8 - k * 0.6)); }
  for (let i = 0; i < seg; i++) { const j = (i + 1) % seg; idx.push(0, 1 + i, 1 + j); for (let r = 1; r < rings; r++) { const a = 1 + (r - 1) * seg, b = a + seg; idx.push(a + i, b + i, a + j, a + j, b + i, b + j); } }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx); return tidy(g);
}
// 立耳：底寬尖端圓，前面微微凹進去。原點在耳根，往 +Y 長
const earGeo = (d, w, h, dep, o = {}) => { const { pow = 0.3, dent = 0.45, belly = 0, low = 0.12 } = o; return warp(new T.SphereGeometry(1, 14, d * 3 + 1), v => { const t = (v.y + 1) / 2, R = Math.sqrt(max(1e-6, 1 - v.y * v.y)), pr = Math.pow(max(0, 1 - t), 0.38) * (1 - pow * t) * smooth(-0.35, low, t) * (1 + belly * sin(PI * t)), cx = v.x / R, cz = v.z / R, x = cx * w * pr, e = abs(cx); v.set(x, t * h, cz > 0 ? cz * dep * pr * (1 - dent * 1.6 * (1 - e * e)) : cz * dep * pr); }); };
// 有方向的距離（正的是裡面）
const ell = (x, y, a, b) => (1 - Math.hypot(x / a, y / b)) * min(a, b);
const ell3 = (x, y, z, a, b, c) => (1 - Math.hypot(x / a, y / b, z / c)) * min(a, b, c);
const tilt = (x, y, a, f) => f(x * cos(a) + y * sin(a), -x * sin(a) + y * cos(a));
const heart = (x, y) => { x = abs(x); if (x + y > 1) return -(Math.hypot(x - 0.25, y - 0.75) - Math.SQRT2 / 4); const q = 0.5 * max(x + y, 0); return -Math.sqrt(min(x * x + (y - 1) ** 2, (x - q) ** 2 + (y - q) ** 2)) * Math.sign(x - y); };
const bump = (x, y, a, b = a) => Math.exp(-((x / a) ** 2 + (y / b) ** 2));
// 蓬毛：球面上撒一圈小毛團，取最高的那團
const FIB = n => Array.from({ length: n }, (_, i) => { const y = 1 - ((i + 0.5) / n) * 2, a = i * 2.39996, r = Math.sqrt(1 - y * y); return new V3(cos(a) * r, y, sin(a) * r); });
const fluff = (pts, long = 1, drop = 0) => n => { let m = 0, s = 0, b = null; const l = Math.hypot(n.x, n.y * long, n.z), x = n.x / l, y = (n.y * long) / l, z = n.z / l; for (const q of pts) { const d = x * q.x + y * q.y + z * q.z; if (d > m) { s = m; m = d; b = q; } else if (d > s) s = d; } return sat((m - s) * 7) * (drop ? clamp(0.62 + (b.y - y) * drop, 0.25, 1.25) : 1); }; // 0 在毛團交界、1 在毛團中心

// ───────── 組裝：把零件併成幾張蒙皮網格 ─────────
const col = new T.Color();
class Doll {
  constructor() { this.sets = {}; this.set = 'main'; this.rest = {}; }
  in(set, fn) { const k = this.set; this.set = set; fn(); this.set = k; }
  // w：骨頭名稱，或 (v) => [骨頭A, 骨頭B, 比例] 或 [A, B, C, B 的比例, C 的比例]。o：c 底色、c1/d1 與 c2/d2 兩層色塊、blobs 橢圓斑點（f(v) 回傳以斑點為單位圓的座標，邊緣絕對圓滑；斑點之間要隔開）、bl 腮紅、r 粗糙度、e 自發光、k 領巾色、sh(l, v, n) 明暗倍率、m 擺放
  add(g, w, o = {}) {
    if (o.blobs) { g = g.toNonIndexed(); g.setIndex(Array.from({ length: g.attributes.position.count }, (_, i) => i)); } // 每個三角形只認一個斑點，內插才不會跑出假的斑點
    const p = g.attributes.position, N = p.count, l = new V3(), v = new V3(), nn = new V3(), F = k => new Float32Array(N * k), cA = F(3), c1 = F(3), c2 = F(3), dd = F(3), mt = F(3), qq = F(3).fill(9), hit = o.blobs?.map(q => new T.Color(q.c)), si = new Uint16Array(N * 4), sw = F(4), loc = p.clone();
    if (o.m) g.applyMatrix4(o.m); const nr = g.attributes.normal, P = g.attributes.position, A = new T.Color(o.c || CREAM), A2 = o.top && new T.Color(o.top), C1 = new T.Color(o.c1 || CREAM), C2 = new T.Color(o.c2 || CREAM); g.computeBoundingBox(); const y0 = g.boundingBox.min.y, h = g.boundingBox.max.y - y0; let bi = 0;
    for (let i = 0; i < N; i++) {
      l.fromBufferAttribute(loc, i); v.fromBufferAttribute(P, i); nn.fromBufferAttribute(nr, i); const s = o.sh ? o.sh(l, v, nn) : 1; col.copy(A); if (A2) col.lerp(A2, (v.y - y0) / h);
      const sr = Array.isArray(s) ? s : [s, s, s]; cA.set([col.r * sr[0], col.g * sr[1], col.b * sr[2]], i * 3); c1.set([C1.r * sr[0], C1.g * sr[1], C1.b * sr[2]], i * 3); c2.set([C2.r * sr[0], C2.g * sr[1], C2.b * sr[2]], i * 3);
      dd.set([o.d1 ? o.d1(l, v, nn) : -1, o.d2 ? o.d2(l, v, nn) : -1, o.bl ? o.bl(l, v, nn) : 0], i * 3); if (hit) { if (i % 3 === 0) { let m = 99; bi = 0; o.blobs.forEach((k, j) => { let d = 99; for (let e = 0; e < 3; e++) d = min(d, Math.hypot(...k.f(new V3().fromBufferAttribute(P, i + e)))); if (d < m) { m = d; bi = j; } }); } qq.set(o.blobs[bi].f(v), i * 3); const k = hit[bi]; c2.set([k.r * sr[0], k.g * sr[1], k.b * sr[2]], i * 3); }
      mt.set([o.r ?? 0.58, o.e || 0, o.k || 0], i * 3);
      const q = typeof w === 'function' ? w(v, l) : [w, w, 0]; if (q.length > 3) { si.set([B[q[0]], B[q[1]], B[q[2]], 0], i * 4); sw.set([1 - q[3] - q[4], q[3], q[4], 0], i * 4); } else { si.set([B[q[0]], B[q[1]], 0, 0], i * 4); sw.set([1 - q[2], q[2], 0, 0], i * 4); }
    }
    const at = (n, a, k) => g.setAttribute(n, new T.BufferAttribute(a, k)); at('color', cA, 3); at('c1', c1, 3); at('c2', c2, 3); at('dd', dd, 3); at('mt', mt, 3); at('qq', qq, 3); at('skinIndex', si, 4); at('skinWeight', sw, 4);
    g.userData.tag = o.tag || this.tag; (this.sets[this.set] ??= []).push(g); return this;
  }
  joint(n, x, y, z) { this.rest[n] = x.isVector3 ? x.clone() : new V3(x, y, z); return this; }
  done() { const geo = {}; for (const k in this.sets) geo[k] = T.mergeGeometries(this.sets[k]); const rest = NAMES.map(n => this.rest[n] || this.rest.head.clone()); return { geo, rest }; }
}

// ───────── 共用零件 ─────────
const under = (l, v, n) => lerp(0.86, 1, smooth(-0.9, 0.1, n.y)); // 朝下的面稍微暗一點
// 臉：眼睛、眉毛、各種嘴。o.eye(s) 給每隻眼睛的曲面與中心
function face(D, S, o) {
  const { ex, ey, a = 0.06, b = 0.08, my, ms = 1, eyes = null, tongue = true, mouth = true } = o, ES = s => (eyes ? eyes(s) : { S, x: s * ex, y: ey });
  for (const s of [1, -1]) {
    const L = s > 0 ? 'L' : 'R', E = ES(s), f = E.S.proj(E.x, E.y, -0.004), M = facing(f, 0.8, o.slant ? -s * o.slant : 0), at = (x, y, z) => M.clone().multiply(mx(x, y, z)); D.joint('eye' + L, f.p); D.joint('sp' + L, f.p); D.joint('br' + L, E.S.proj(E.x, E.y + b * (o.by || 1.55)).p);
    const br = [...(o.iris || ['#1c1622', '#4a2d2a'])];
    if (o.white) D.add(dome(18, 2, a * o.white, b * o.white, 0.026), 'eye' + L, { m: M, c: '#fffaf0', r: 0.2 });
    const z0 = o.white ? 0.012 : 0; D.add(dome(18, 3, a, b, 0.036), 'eye' + L, { m: at(0, o.white ? -0.002 : 0, z0), c: br[1], top: br[0], r: 0.09 });
    D.add(dome(10, 2, a * 0.36, b * 0.33, 0.012), 'eye' + L, { m: at(-a * 0.3, b * 0.38, z0 + 0.0275), c: '#ffffff', r: 0.3, e: 0.75 }); D.add(dome(8, 1, a * 0.17, b * 0.15, 0.008), 'eye' + L, { m: at(a * 0.36, -b * 0.42, z0 + 0.0265), c: '#ffffff', r: 0.3, e: 0.5 });
    const sk = o.lid || INK, lw = o.line || 0.0135;
    D.in('happy', () => D.add(stroke(E.S, Array.from({ length: 7 }, (_, i) => { const t = (i / 6) * 2 - 1; return [E.x + t * a * 1.12, E.y - b * 0.35 + (1 - t * t) * b * 0.85]; }), lw * 1.15, 9, 6), 'sp' + L, { c: sk, r: 0.35 }));
    D.in('dizzy', () => D.add(stroke(E.S, Array.from({ length: 18 }, (_, i) => { const q = i / 17, w = s * (q * TAU * 1.75 + 1.2), r = lerp(0.006, a * 1.28, q); return [E.x + cos(w) * r, E.y + sin(w) * r]; }), lw * 0.85, 17, 4, 0.25, { raw: 1, even: 0.75 }), 'sp' + L, { c: sk, r: 0.35 }));
    D.in('wide', () => { D.add(dome(18, 2, a * 1.5, a * 1.62, 0.03), 'sp' + L, { m: M, c: '#fffdf6', r: 0.18, c1: INK, d1: l => Math.hypot(l.x / (a * 1.5), l.y / (a * 1.62)) - 0.9 }); D.add(dome(10, 1, a * 0.5, a * 0.54, 0.02), 'sp' + L, { m: at(0, 0, 0.022), c: INK, r: 0.1 }); D.add(dome(6, 1, a * 0.17, a * 0.17, 0.006), 'sp' + L, { m: at(-a * 0.16, a * 0.2, 0.0375), c: '#ffffff', e: 0.7 }); });
    D.in('brow', () => D.add(stroke(E.S, Array.from({ length: 5 }, (_, i) => { const t = (i / 4) * 2 - 1; return [E.x + t * a * 1.05, E.y + b * (o.by || 1.55) + (1 - t * t) * 0.008]; }), lw * 1.25, 6, 5, 0.5), 'br' + L, { c: o.brow || sk, r: 0.45 }));
  }
  D.H = S; sweat(D, S, o); cream(D, eyes ? [S, eyes(1).S, eyes(-1).S] : [S], eyes ? eyes(1).S.c.x : ex, eyes ? eyes(1).S.c.y : S.c.y + ey, a, b);
  { const fp = S.proj(0, my, mouth ? 0.04 : 0.17).p; D.joint('fire', fp); flame(D, S, fp, ES, a, b); }
  const J = n => D.joint(n, S.proj(0, my).p); for (const n of ['mIdle', 'mOpen', 'mTight', 'mSad', 'mOh']) J(n); if (!mouth) return;
  const w = 0.0082 * (o.mline || 1), c = o.mc || INK, red = '#96283f', arc = (x0, x1, y, h, n = 7, ms1 = ms) => Array.from({ length: n }, (_, i) => { const t = i / (n - 1); return [lerp(x0, x1, t) * ms1, my + (y - 4 * t * (1 - t) * h) * ms1]; });
  const om = (S, w, arc) => { const L = arc(-0.08, 0, 0.012, 0.033, 7), R = arc(0, 0.08, 0.012, 0.033, 7); return stroke(S, [...L, ...R.slice(1)], w, 15, 5); };
  if (o.idle) o.idle(D, S, arc, w, c, om); else D.add(om(S, w, arc), 'mIdle', { c, r: 0.4 });
  const mw = (o.mw || 0.085) * ms, mh = (o.mh || 0.085) * ms, top = my + 0.012 * ms;
  D.in('open', () => D.add(patch(S, 0, top - mh * 0.42, t => { const x = cos(t), y = sin(t); return [x * mw * (y > 0 ? 1 : lerp(1, 0.96, -y)), y > 0 ? y * mh * 0.2 : y * mh * 0.86]; }), 'mOpen', { c: red, r: 0.45, e: 0.12, c1: '#ff8f96', d1: tongue ? (l, v) => ell(v.x, v.y - S.c.y - (top - mh * 1.25), mw * 0.7, mh * 0.6) : null }));
  const mk = o.mk || ms;
  D.in('mouths', () => {
    D.add(stroke(S, [[-0.058, -0.004], [-0.03, 0.007], [0, -0.004], [0.03, 0.007], [0.058, -0.004]].map(([x, y]) => [x * mk, my + y * mk]), w * 1.1, 7, 5), 'mTight', { c, r: 0.4 });
    D.add(stroke(S, arc(-0.055, 0.055, -0.03, -0.034, 7, mk), w * 1.05, 6, 5), 'mSad', { c, r: 0.4 });
    D.add(patch(S, 0, my - 0.018 * mk, t => [cos(t) * 0.036 * mk, sin(t) * 0.05 * mk], 0.006, 16, 2), 'mOh', { c: red, r: 0.45 });
  });
}
// 臉上的奶油：一坨蓋住眼睛的鮮奶油（邊緣像濺開的花、中間擠成一圈一圈）＋一顆櫻桃。L 是底下的曲面（青蛙的眼睛長在另外兩顆球上）
function cream(D, L, ex, cy, a, b) {
  const seg = 22, R = [0.3, 0.52, 0.74, 0.93, 1.07], H = [0.115, 0.135, 0.09, 0.1, -0.03], pos = [], idx = [], hx = ex + a * 2.05, hy = b * 1.95;
  const z = (x, y) => { let m = -9; for (const S of L) { const u = x - S.c.x, v = y - S.c.y; if (Math.hypot(u / S.r[0], v / S.r[1]) < 0.95) m = max(m, S.p(u, v).z); } return m > -9 ? m : L[0].p(x - L[0].c.x, y - L[0].c.y).z; }, z0 = z(0, cy);
  pos.push(0, cy, z0 + 0.15);
  R.forEach((k, j) => { for (let i = 0; i < seg; i++) { const q = (i / seg) * TAU, w = lerp(1, 1 + 0.09 * sin(q * 5 + 0.6) + 0.04 * sin(q * 3 + 2), k) + 0.1 * k * smooth(0, -0.8, sin(q)) * (0.5 + 0.5 * sin(q * 4)), x = cos(q) * hx * k * w, y = cy + sin(q) * hy * k * w; pos.push(x, y, z(x, y) + H[j] + (j < 3 ? 0.012 * sin(q * 2 + j * 2) : 0)); } });
  for (let i = 0; i < seg; i++) { const n = (i + 1) % seg; idx.push(0, 1 + i, 1 + n); for (let j = 0; j < R.length - 1; j++) { const p = 1 + j * seg, q = p + seg; idx.push(p + i, q + i, p + n, p + n, q + i, q + n); } }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx); D.joint('cream', 0, cy, z0);
  D.in('cream', () => { const e = (x, y) => Math.hypot(x / hx, (y - cy) / hy); D.add(tidy(g), 'cream', { c: '#fffdf8', r: 0.32, e: 0.16, sh: (l, v, n) => { const k = lerp(0.72, 1, smooth(-0.8, 0.35, n.y)) * lerp(1, 0.7, smooth(0.92, 1.15, e(v.x, v.y))), q = e(v.x, v.y); const d = k * (1 - 0.13 * bump(q - 0.74, 0, 0.12)); return [d, lerp(d * d, d, 0.35), lerp(d * d, d, 0.45)]; } }); D.add(tidy(new T.SphereGeometry(0.056, 9, 5).translate(0.012, cy + 0.055, z0 + 0.155)), 'cream', { c: '#f0283c', r: 0.15 }); });
}
// 領巾：脖子一圈＋胸前三角＋背後打結的兩條巾角
function scarf(D, S, o = {}) {
  const { y = 0.55, rx = 0.235, rz = 0.225, tube = 0.062, len = 0.235, w = 0.25, zb = 0 } = o, k = 1, tint = (l, v, n) => lerp(0.8, 1, smooth(-0.8, 0.3, n.y));
  D.joint('knot', 0, y, -rz - tube * 0.7 + zb); D.Bd = S; D.sc = [rx, rz]; D.tag = 'scarf';
  const N = 24, ring = new T.TorusGeometry(1, 0.3, 7, N).rotateX(PI / 2); warp(ring, v => { const a = Math.atan2(v.x, v.z), r = Math.hypot(v.x, v.z) - 1, f = cos(a); v.set(sin(a) * (rx + (r / 0.3) * tube), y + (v.y / 0.3) * tube * 0.82 - 0.012 * f, cos(a) * (rz + (r / 0.3) * tube) + (f < 0 ? zb * -f : 0)); });
  D.add(tidy(ring), 'body', { c: '#ffffff', r: 0.72, k, sh: tint });
  const nu = 10, nt = 6, pos = [], idx = [], top = y - 0.005 - S.c.y; // 三角巾角，貼著胸口
  for (let i = 0; i <= nt; i++) for (let j = 0; j <= nu; j++) { const t = i / nt, u = (j / nu) * 2 - 1, W = w * (1 - Math.pow(t, 1.25)) + 0.012, edge = abs(u) === 1 || i === nt, q = S.proj(u * W, top - t * len - 0.03 * (1 - u * u) * (1 - t), edge ? 0.002 : 0.026 + 0.01 * (1 - u * u)); if (i === 0) q.p.z = max(q.p.z, 0); pos.push(q.p.x, q.p.y, q.p.z); }
  for (let i = 0; i < nt; i++) for (let j = 0; j < nu; j++) { const a = i * (nu + 1) + j, b = a + nu + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx); D.add(tidy(g), 'body', { c: '#ffffff', r: 0.72, k, sh: tint, c1: CREAM, d1: (l, v) => 0.026 - (w * (1 - Math.pow(sat((top + S.c.y - v.y) / len), 1.25)) + 0.012 - abs(v.x)) * 0.8 }); // 滾奶油色的邊：同色系的毛孩（黃鴨圍黃巾）也看得出來
  const kz = -rz - tube * 0.9 + zb; D.add(tidy(new T.SphereGeometry(1, 9, 5).scale(0.06, 0.05, 0.05).translate(0, y, kz)), 'knot', { c: '#ffffff', r: 0.72, k, sh: tint });
  for (const s of [1, -1]) D.add(sweep([[s * 0.02, y + 0.005, kz], [s * 0.1, y + 0.02, kz - 0.05], [s * 0.19, y - 0.015, kz - 0.06], [s * 0.255, y - 0.085, kz - 0.03]], t => [lerp(0.03, 0.074, smooth(0, 0.7, t)), 0.024], 7, 7, { ref: [s * 0.25, 0.55, -1] }), 'knot', { c: '#f0ecec', r: 0.72, k, sh: tint });
  D.tag = '';
}
// 手：從肩膀往下的短棒，手肘是軟的。side +1 左手
const arm = (D, s, o) => { const { x = 0.235, y = 0.475, z = 0.02, len = 0.25, r0 = 0.068, r1 = 0.08, flat = 1, out = 0.06, ...c } = o, L = s > 0 ? 'L' : 'R', X = s * x; (D.arms ??= {})[s] = { X, y, z, len, r0, r1, flat, out }; D.joint('arm' + L, X, y, z); D.joint('fore' + L, X + s * out * 0.5, y - len * 0.5, z); D.add(sweep([[X, y + 0.05, z], [X + s * out * 0.35, y - len * 0.35, z], [X + s * out * 0.8, y - len * 0.75, z + 0.008], [X + s * out, y - len, z + 0.012]], t => { const r = lerp(r0, r1, smooth(0.2, 0.75, t)); return [r * flat, r]; }, 8, 11, { ref: [0, 0, 1], even: 0.42 }), v => ['arm' + L, 'fore' + L, smooth(y - len * 0.3, y - len * 0.7, v.y)], { r: 0.58, sh: under, tag: 'arm' + s, ...c }); };
// 腳：短腿＋往前的腳掌，一體成型
const leg = (D, s, o) => { const { x = 0.135, w = 0.108, h = 0.25, toe = 0.075, ...c } = o, L = s > 0 ? 'L' : 'R'; D.joint('leg' + L, s * x, 0.19, 0); D.add(warp(new T.SphereGeometry(1, 16, 8), v => { const y = v.y, f = smooth(0.15, -0.75, y); v.x *= w * (1 + 0.1 * f); v.z = v.z * w * (1 + 0.28 * f) + toe * f * (0.5 + 0.5 * smooth(-1, 0.6, v.z)); v.y = y > -0.35 ? h * 0.42 + y * h * 0.58 : max(0.006, h * 0.42 + y * h * 0.58); v.y = max(v.y, 0.004 + 0.07 * smooth(0.6, 1.3, Math.hypot(v.x / w, (v.z - toe * f) / (w * 1.25)))); v.x += s * x; }), 'leg' + L, { r: 0.58, sh: under, ...c }); };
// 蹼：三個圓趾頭的扁腳掌，加一截短腿
const webfoot = (D, s, o) => { const { x = 0.135, w = 0.135, len = 0.25, c, lc = c, turn = 0.22, hgt = 0.06 } = o, L = s > 0 ? 'L' : 'R'; D.joint('leg' + L, s * x, 0.19, 0); D.add(sweep([[0, 0.24, 0], [0, 0.12, 0], [0, 0.03, 0.01]], () => 0.058, 4, 9, { even: 1 }), 'leg' + L, { c: lc, r: 0.5, m: mx(s * x, 0, 0) }); D.add(warp(new T.SphereGeometry(1, 18, 7), v => { const a = Math.atan2(v.x, v.z), R = Math.hypot(v.x, v.z), f = smooth(-0.1, 0.8, cos(a)), toe = 1 + 0.17 * f * cos(a * 5.4); v.x *= w * lerp(0.62, 1.06, f) * toe; v.z = (v.z > 0 ? v.z * len * 0.74 : v.z * len * 0.36) * toe; v.y = max(0.004, 0.012 + v.y * hgt * (1 - 0.35 * f * R)); }), 'leg' + L, { c, r: 0.42, sh: under, m: mx(s * x, 0, 0, 0, s * turn, 0) }); };
const star5 = () => { const p = [0, 0, 0.022, 0, 0, -0.022], i = []; for (let k = 0; k < 10; k++) { const a = (k / 10) * TAU + PI / 2, r = k % 2 ? 0.032 : 0.066; p.push(cos(a) * r, sin(a) * r, 0); } for (let k = 0; k < 10; k++) { const a = 2 + k, b = 2 + ((k + 1) % 10); i.push(0, a, b, 1, b, a); } const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setIndex(i); return tidy(g); };
const stars = (D, y) => { D.joint('stars', 0, y, 0); D.in('dizzy', () => { for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU; D.add(star5(), 'stars', { m: mx(sin(a) * 0.36, y + (i % 2) * 0.03, cos(a) * 0.36, 0, a, 0.2, 1.35), c: i % 2 ? '#ffd23f' : '#fff0a0', e: 0.7, r: 0.4 }); } }); };
// 辣到噴火：從嘴巴往 +Y 噴的一大朵火＋兩朵小的；眼角兩滴淚
function flame(D, S, p, ES, a, b) {
  D.in('fire', () => {
    const lick = (x, z, rr, len, lean, sg, rg) => D.add(warp(new T.SphereGeometry(1, sg, rg), v => { const u = (v.y + 1) / 2, w = rr * (0.45 + 1.1 * sin(PI * Math.pow(u, 0.62)) * (1 - u * 0.55)) / 1.15, q = Math.sqrt(max(1e-6, 1 - v.y * v.y)), f = q < 0.01 ? 0 : w / q * min(1, q * 2.2); v.set(v.x * f * (1 - u * 0.35) + x + lean * u * u, u * len, v.z * f * (1 - u * 0.35) + z); }), 'fire', { m: new T.Matrix4().setPosition(p), c: '#ff2f0a', c1: '#ff8a0a', c2: '#ffd92e', r: 0.3, e: 0.42, d1: l => len * 0.62 - l.y - abs(l.x - x) * 0.7, d2: l => len * 0.3 - l.y - abs(l.x - x) * 0.7 });
    lick(0, 0, 0.13, 0.6, 0.05, 8, 6); lick(0.075, 0.01, 0.062, 0.34, 0.11, 6, 4);
    for (const s of [1, -1]) { const E = ES(s), f = E.S.proj(E.x + s * a * 1.25, E.y - b * 0.9, 0.012); D.add(warp(new T.SphereGeometry(1, 6, 4), v => { const u = (v.y + 1) / 2; v.set(v.x * 0.03 * (1 - u * u * 0.8), v.y * 0.045, v.z * 0.026 * (1 - u * u * 0.8)); }), 'head', { m: new T.Matrix4().setPosition(f.p), c: '#8fd8ff', top: '#e4f7ff', r: 0.12, e: 0.35 }); }
  });
}
// 冷汗：太陽穴旁邊的一滴水（木頭人憋著不動時）
function sweat(D, S, o) { const f = S.proj(-S.r[0] * 0.62, S.r[1] * (o.eyes ? 0.2 : 0.42), 0.012); D.joint('sweat', f.p); D.in('sweat', () => D.add(warp(new T.SphereGeometry(1, 8, 5), v => { const u = (v.y + 1) / 2; v.set(v.x * 0.036 * (1 - u * u * 0.85), v.y * 0.058 + 0.01, v.z * 0.03 * (1 - u * u * 0.85)); }), 'sweat', { m: new T.Matrix4().setPosition(f.p), c: '#8fd8ff', top: '#e4f7ff', r: 0.12, e: 0.35 })); }

// ───────── 祭典打扮：法被＋鉢巻 ─────────
// 換掉主網格裡的領巾，所以繪製次數不變；第一次穿才建。後襬有一部分跟著巾角的骨頭，跑起來會飄
const FEST = { // hem 下襬高度、crest 背上圓徽的高度、band 鉢巻前後的仰角（度，從正前方往上量，超過 90 是在頭頂後面）、tail 尾巴挪開（不要擋到圓徽）[上下, 往前, 往旁邊轉, 往左, 縮放]
  corgi: { hem: 0.235, crest: 0.4, band: [29, 164], tail: [-0.235, 0.03, 0] }, samoyed: { hem: 0.2, crest: 0.39, band: [29, 164], tail: [-0.12, -0.05, 1.35, 0.2, 0.68] }, cat: { hem: 0.2, crest: 0.39, band: [29, 164], tail: [-0.05, -0.02, 0] }, bunny: { hem: 0.215, crest: 0.415, band: [29, 160], tail: [-0.09, 0, 0] },
  duck: { hem: 0.215, crest: 0.4, band: [33, 162], tail: [-0.13, 0, 0] }, penguin: { hem: 0.2, crest: 0.39, band: [38, 162], tail: [-0.03, 0, 0] }, panda: { hem: 0.2, crest: 0.39, band: [31, 162], tail: [-0.06, -0.03, 0] }, frog: { hem: 0.2, crest: 0.38, band: [108, 194], tail: [0, 0, 0] },
};
const cloth = (l, v, m) => lerp(0.8, 1, smooth(-0.7, 0.35, m.y));
function tailor(D, y0, y1) { // 量身：at(方位, 0 上緣～1 下襬, 再往外多少) 是貼著身體、往下微微張開的一點（方位 0 是正後方）
  const S = D.Bd.coat, n = new V3(), q = new V3();
  const rad = (az, y) => { const ny = clamp((y - S.c.y) / S.r[1], -0.98, 0.98), k = Math.sqrt(1 - ny * ny); S.at(n.set(sin(az) * k, ny, -cos(az) * k), q); return Math.hypot(q.x, q.z); };
  const at = (az, t, off) => { let R = 0; for (let i = 0; i <= 6; i++) R = max(R, rad(az, lerp(y0, y1, (t * i) / 6))); R += 0.026 + 0.06 * t * t + off; return [sin(az) * R, lerp(y0, y1, t), -cos(az) * R]; }; // az 0 是正後方
  const gap = t => lerp(0.075, 0.105, t) / 0.31, mesh = (pos, idx) => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos.flat(), 3)); g.setIndex(idx); return tidy(g); };
  const grid = (cols, rows, f) => { const pos = [], idx = []; for (let i = 0; i <= rows; i++) for (let j = 0; j <= cols; j++) pos.push(f(j / cols, i, j)); for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) { const a = i * (cols + 1) + j, b = a + cols + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); } return mesh(pos, idx); };
  // 袖子：rows 是 [離肩膀多遠, 半徑]
  const tube = (s, rows, N = 11) => { const A = D.arms[s], w = max(A.flat, 0.72), pos = [], idx = [], cx = d => A.X + s * A.out * smooth(-0.05, A.len, d); for (const [d, rr] of rows) for (let j = 0; j < N; j++) { const a = (j / N) * TAU; pos.push([cx(d) + cos(a) * rr * w, A.y - d, A.z + sin(a) * rr]); } for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < N; j++) { const a = i * N + j, b = i * N + ((j + 1) % N); idx.push(a, b, a + N, b, b + N, a + N); } return mesh(pos, idx); };
  const armW = s => { const A = D.arms[s], L = s > 0 ? 'L' : 'R'; return v => ['arm' + L, 'fore' + L, 0.8 * smooth(A.y - A.len * 0.3, A.y - A.len * 0.7, v.y)]; };
  return { at, gap, mesh, grid, tube, armW };
}
function happi(D, kind) {
  const F = FEST[kind], H = D.H, y0 = 0.575, y1 = F.hem, n = new V3(), q = new V3(), NAVY = '#2b3558', { at, gap, mesh, grid, tube, armW } = tailor(D, y0, y1);
  const TT = [0, 0.26, 0.5, 0.72, 0.87, 1, 1.0], back = v => ['body', 'knot', 0.5 * smooth(0.46, y1, v.y) * smooth(0.06, -0.22, v.z)], hemY = lerp(y0, y1, 0.87);
  D.add(grid(22, 6, (u, i) => at((u * 2 - 1) * (PI - gap(TT[i])), TT[i], i === 6 ? -0.055 : 0)), back, { c: '#ffffff', k: 1, r: 0.75, sh: cloth, c1: CREAM, d1: (l, v) => 0.013 - abs(v.y - hemY), blobs: [{ c: '#fffaf0', f: v => [v.x / 0.128, (v.y - F.crest) / 0.128, v.z < 0 ? 0 : 9] }] });
  for (const s of [1, -1]) D.add(grid(2, 5, (u, i, j) => at(s * (PI - gap(TT[i])) + (u * 2 - 1) * 0.115, TT[i], j === 1 ? 0.022 : -0.012)), back, { c: NAVY, r: 0.75, sh: cloth }); // 前襟
  const tOf = y => (y - y0) / (y1 - y0), pad = (x, y, a, b, k = 9) => { const pos = [], idx = [], P = (u, v, o) => { const t = tOf(v), R = Math.hypot(...[0, 2].map(e => at(0, t, 0)[e])); return at(Math.asin(u / R), t, o); }; pos.push(P(x, y, 0.018)); for (let i = 0; i < k; i++) { const w = (i / k) * TAU; pos.push(P(x + cos(w) * a, y + sin(w) * b, 0.012)); idx.push(0, 1 + ((i + 1) % k), 1 + i); } return mesh(pos, idx); }, C = F.crest; // 圓徽裡的肉球
  for (const [x, y, a, b, k] of [[0, C - 0.034, 0.056, 0.046, 12], [-0.07, C + 0.018, 0.024, 0.029], [0.07, C + 0.018, 0.024, 0.029], [-0.026, C + 0.056, 0.024, 0.03], [0.026, C + 0.056, 0.024, 0.03]]) D.add(pad(x, y, a, b, k), back, { c: '#e2e2e2', k: 1, r: 0.75 });
  for (const s of [1, -1]) { // 袖子
    const A = D.arms[s], top = 0.05;
    D.add(tube(s, [[-top - 0.012, 0.03], [-top * 0.6, A.r0 + 0.012], [0.03, A.r0 + 0.034], [A.len * 0.4, A.r1 + 0.034], [A.len * 0.56, A.r1 + 0.05], [A.len * 0.575, A.r1 * 0.8]]), armW(s), { c: '#ffffff', k: 1, r: 0.75, sh: cloth, c1: CREAM, d1: (l, v) => A.y - A.len * 0.5 - v.y });
  }
  const rd = a => [0, sin((a * PI) / 180), cos((a * PI) / 180)], [f, b] = F.band.map(a => new V3(...rd(a))), N = new V3(0, f.z - b.z, b.y - f.y).normalize(); if (N.y < 0) N.negate(); const d = N.dot(f), U = f.clone().addScaledVector(N, -d).normalize(), hp = (a, h, o) => { const e = d + h, k = Math.sqrt(1 - e * e); n.set(sin(a) * k, 0, 0).addScaledVector(U, cos(a) * k).addScaledVector(N, e); H.at(n, q); return [q.x + n.x * o, q.y + n.y * o, q.z + n.z * o]; }, hw = 0.115, M = 26, pos = [], idx = [];
  for (let i = 0; i < M; i++) for (const [h, o] of [[hw, -0.004], [0, 0.036], [-hw, -0.004]]) pos.push(hp((i / M) * TAU, h, o)); for (let i = 0; i < M; i++) for (let j = 0; j < 2; j++) { const a = i * 3 + j, c = ((i + 1) % M) * 3 + j; idx.push(a, a + 1, c, c, a + 1, c + 1); }
  D.add(mesh(pos, idx), 'head', { c: '#ffffff', k: 1, r: 0.75, sh: cloth, c1: '#fffaf0', d1: (l, v) => n.set(v.x / H.r[0], (v.y - H.c.y) / H.r[1], (v.z - H.c.z) / H.r[2]).normalize().dot(N) - d + hw * 0.42 }); /* 下緣一條玩家色，白毛的毛孩才看得出頭巾 */
  const k = new V3(...hp(0.0, 0, 0.045)), up = N.clone(), fw = U.clone(), tie = (x, y, z) => k.clone().add(new V3(x, 0, 0)).addScaledVector(up, y).addScaledVector(fw, z); // 額頭上的結
  D.add(tidy(new T.SphereGeometry(1, 8, 5).scale(0.05, 0.042, 0.036).translate(k.x, k.y, k.z)), 'head', { c: '#fffaf0', r: 0.75, sh: cloth });
  for (const s of [1, -1]) D.add(sweep([tie(s * 0.02, 0, 0), tie(s * 0.07, 0.045, 0.012), tie(s * 0.125, 0.115, 0.0)], t => [lerp(0.02, 0.04, t), lerp(0.018, 0.013, t)], 5, 6, { ref: [0, U.y, U.z] }), 'head', { c: '#fffaf0', r: 0.75, sh: cloth });
}
// ───────── 法國小鎮：藍白條紋衫＋領巾 ─────────
// 領巾維持玩家色（滾紅邊）；衣襬也有一圈玩家色，從背後才看得到是誰
const FETE = { corgi: { hem: 0.2, tail: [-0.2, 0.03, 0] }, samoyed: { hem: 0.2, tail: [-0.08, -0.03, 1.1, 0.12, 0.74] }, cat: { hem: 0.2, tail: [-0.03, 0.02, 0] }, bunny: { hem: 0.2, tail: [-0.06, 0.02, 0] }, duck: { hem: 0.2, tail: [-0.08, 0.02, 0] }, penguin: { hem: 0.2, tail: [-0.03, 0.02, 0] }, panda: { hem: 0.2, tail: [-0.05, 0.02, 0] }, frog: { hem: 0.2, tail: [0, 0, 0] } };
function mariniere(D, kind) {
  const y0 = 0.575, y1 = FETE[kind].hem, { at, grid, tube, armW } = tailor(D, y0, y1), BLUE = '#2f55a8', WHITE = '#fffaf0', NR = 8, slim = t => -0.006 - 0.03 * t * t, yb = 0.255, tb = (y0 - yb) / (y0 - y1);
  const rowOf = v => Math.round(((y0 - v.y) / (y0 - yb)) * NR), body = () => ['body', 'body', 0];
  D.add(grid(18, NR, (u, i) => at((u * 2 - 1) * PI, (tb * i) / NR, slim((tb * i) / NR))), body, { c: WHITE, c1: BLUE, r: 0.78, sh: cloth, d1: (l, v) => (rowOf(v) % 2 ? 0.02 : -0.02) }); /* 條紋：每一圈頂點輪流在藍、白的正中間，邊界剛好落在兩圈中間，畫面再小都乾淨 */
  D.add(grid(18, 2, (u, i) => at((u * 2 - 1) * PI, i ? 1 : tb, i === 2 ? -0.1 : i ? slim(1) + 0.014 : slim(tb) + 0.012)), body, { c: '#ffffff', k: 1, r: 0.75, sh: cloth });
  for (const s of [1, -1]) { const A = D.arms[s], e = A.len * 0.62, st = e / 5, rr = d => (d < 0 ? A.r0 + 0.006 : lerp(A.r0, A.r1, smooth(0, A.len * 0.6, d)) + 0.02), rows = [[-0.062, 0.03], [-0.03, A.r0 + 0.004], ...[1, 2, 3, 4, 5].map(i => [i * st, rr(i * st)]), [e + 0.004, A.r1 * 0.82]]; D.add(tube(s, rows, kind === 'bunny' ? 8 : 9), armW(s), { c: WHITE, c1: BLUE, r: 0.78, sh: cloth, d1: (l, v) => (Math.round((A.y - v.y) / st) % 2 === 0 && A.y - v.y > st ? 0.02 : -0.02) }); }
  for (const g0 of D.sets.main.filter(g => g.userData.tag === 'scarf')) { const g = g0.clone(), p = g.attributes.position, c = g.attributes.c1, red = new T.Color('#e0303f'); g.userData = { tag: '' }; for (let i = 0; i < p.count; i++) { c.setXYZ(i, red.r, red.g, red.b); if (p.getZ(i) > 0.05 && p.getY(i) < 0.53) { const h = Math.hypot(p.getX(i), p.getZ(i)), k = 1 + (0.03 * smooth(0.53, 0.46, p.getY(i))) / h; p.setXYZ(i, p.getX(i) * k, p.getY(i), p.getZ(i) * k); } } const ix = g.index.array, o = [], hid = i => p.getY(i) < 0.58 && p.getY(i) > 0.5 && Math.hypot(p.getX(i) / D.sc[0], p.getZ(i) / D.sc[1]) < 1.02; for (let i = 0; i < ix.length; i += 3) if (!(hid(ix[i]) && hid(ix[i + 1]) && hid(ix[i + 2]))) o.push(ix[i], ix[i + 1], ix[i + 2]); g.setIndex(o); D.sets[D.set].push(g); } /* 領巾貼著脖子的內側看不到，不用畫 */
}
// ───────── 咖啡廳服務生：白襯衫、黑背心、長白圍裙、領結 ─────────
// 玩家色：領結、圍裙的腰帶、背後打的大蝴蝶結
const WAITER = Object.fromEntries(Object.entries(FEST).map(([k, f]) => [k, { hem: 0.335, tail: f.tail }]));
function waiter(D, kind) {
  const y0 = 0.575, y1 = WAITER[kind].hem, V = tailor(D, y0, y1), P = tailor(D, 0.375, 0.12), { at, mesh, grid, tube, armW } = V, WHITE = '#fffdf8', INKY = '#2b2834', body = () => ['body', 'body', 0], ball0 = (x, y, z, a, b, c, o) => D.add(tidy(new T.SphereGeometry(1, 8, 5).scale(a, b, c).translate(x, y, z)), 'body', o);
  D.add(grid(18, 4, (u, i) => at((u * 2 - 1) * PI, [0, 0.25, 0.5, 0.78, 1][i], -0.012)), body, { c: INKY, c1: WHITE, r: 0.62, sh: cloth, d1: (l, v) => (v.z > 0 ? (v.y - 0.37) * 0.85 - abs(v.x) : -0.1) });
  D.add(grid(18, 1, (u, i) => at((u * 2 - 1) * PI, i ? 0.2 : 0, i ? 0.012 : 0.02)), body, { c: WHITE, r: 0.7, sh: cloth }); /* 領子 */
  for (const s of [1, -1]) { const A = D.arms[s], e = A.len * 0.72; D.add(tube(s, [[-0.062, 0.03], [-0.03, A.r0 + 0.01], [0.03, A.r0 + 0.03], [e * 0.7, A.r1 + 0.03], [e * 0.74, A.r1 + 0.014], [e, A.r1 + 0.026], [e + 0.005, A.r1 * 0.82]], kind === 'bunny' ? 8 : 9), armW(s), { c: WHITE, r: 0.72, sh: cloth }); }
  const flap = v => { const d = 0.72 * smooth(0.31, 0.14, v.y), l = smooth(-0.15, 0.15, v.x); return ['body', 'legL', 'legR', d * l, d * (1 - l)]; };
  // 圍裙：前面和兩側，長到腳踝；下半部跟著兩條腿擺
  D.add(grid(12, 5, (u, i) => P.at(PI + (u * 2 - 1) * lerp(1.95, 1.6, i / 5), i / 5, 0.012 - 0.02 * (i / 5) ** 2)), flap, { c: WHITE, r: 0.78, sh: cloth, c1: '#e3dccf', d1: (l, v) => 0.006 - abs(v.y - 0.15) });
  D.add(grid(12, 4, (u, i) => P.at(PI - (u * 2 - 1) * lerp(1.95, 1.6, (i + 1) / 5), (i + 1) / 5, 0.002 - 0.02 * ((i + 1) / 5) ** 2)), flap, { c: '#d8d2ca', r: 0.8 }); /* 背面 */
  D.add(grid(18, 3, (u, i) => P.at((u * 2 - 1) * PI, [-0.02, 0.09, 0.21, 0.23][i], [0.052, 0.074, 0.05, -0.06][i])), body, { c: '#ffffff', k: 1, r: 0.72, sh: cloth }); /* 腰帶 */
  const bz = P.at(0, 0.08, 0.085), by = bz[1] + 0.02, z = bz[2]; ball0(0, by, z, 0.05, 0.046, 0.042, { c: '#ffffff', k: 1, r: 0.72, sh: cloth });
  for (const s of [1, -1]) { D.add(sweep([[s * 0.02, by, z], [s * 0.1, by + 0.05, z - 0.03], [s * 0.2, by + 0.035, z - 0.01]], t => [lerp(0.03, 0.078, smooth(0, 0.6, t)), 0.026], 5, 8, { ref: [0, 0.15, -1] }), 'body', { c: '#ffffff', k: 1, r: 0.72, sh: cloth }); D.add(sweep([[s * 0.015, by, z], [s * 0.05, by - 0.09, z - 0.03], [s * 0.085, by - 0.2, z - 0.035]], t => [lerp(0.024, 0.044, t), 0.014], 4, 6, { ref: [0, 0.1, -1] }), 'body', { c: '#f0ecec', k: 1, r: 0.72, sh: cloth }); }
  const f = at(PI, 0.26, 0.035); ball0(0, f[1], f[2], 0.028, 0.03, 0.026, { c: '#e2e2e2', k: 1, r: 0.5, sh: cloth }); for (const s of [1, -1]) D.add(sweep([[s * 0.01, f[1], f[2]], [s * 0.06, f[1], f[2] - 0.002], [s * 0.115, f[1], f[2] - 0.02]], t => [lerp(0.02, 0.056, t), 0.022], 4, 8, { ref: [0, 0, 1] }), 'body', { c: '#ffffff', k: 1, r: 0.5, sh: cloth });
}
const OUTFIT = { matsuri: [FEST, happi], fete: [FETE, mariniere], garcon: [WAITER, waiter] };
function outfitGeo(d, kind, name) { // 每種打扮第一次穿才建，之後共用
  const W = (d.worn ??= {}); if (W[name]) return W[name]; const D = d.doll, gapA = name === 'matsuri' ? 0.75 : -1, hem = OUTFIT[name][0][kind].hem + (name === 'matsuri' ? 0.09 : 0.05), neck = name === 'matsuri' ? 0.52 : 0.9; D.sets.fest = []; D.in('fest', () => OUTFIT[name][1](D, kind));
  const cut = (g, hid) => { const ix = g.index.array, o = []; for (let i = 0; i < ix.length; i += 3) if (!(hid(ix[i]) && hid(ix[i + 1]) && hid(ix[i + 2]))) o.push(ix[i], ix[i + 1], ix[i + 2]); const c = g.clone(); c.setIndex(o); return c; }, trimArm = g => { const p = g.attributes.position, A = D.arms[g.userData.tag.slice(3)], e = A.y - A.len * (name === 'fete' ? 0.53 : 0.63); return cut(g, i => p.getY(i) > e); }; // 袖子裡看不到的手臂也不用畫
  const trim = g => { const p = g.attributes.position; return cut(g, i => p.getY(i) > hem && p.getY(i) < neck && abs(Math.atan2(p.getX(i), p.getZ(i))) > gapA); }; // 衣服底下看不到的身體不用畫
  return (W[name] = T.mergeGeometries([...D.sets.main.filter(g => g.userData.tag !== 'scarf').map(g => (g.userData.tag === 'bd' ? trim(g) : name !== 'matsuri' && g.userData.tag?.startsWith('arm') ? trimArm(g) : g)), ...D.sets.fest]));
}
// 兩段骨頭的耳朵／尾巴：依高度分權重
const seg2 = (a, b, y0, y1) => v => [a, b, smooth(y0, y1, v.y)];
const base = (D, hc = 0.87) => { D.joint('hip', 0, 0.19, 0); D.joint('body', 0, 0.22, 0); D.joint('head', 0, 0.56, 0); return hc; };
const bodySurf = (o = {}) => { const { r = [0.3, 0.27, 0.265], y = 0.36, neck = 0.74, bum = 0.03, belly = 0.02 } = o; const mk = (fn, g) => new Surf([0, y, 0], (v, n) => { const k = g * lerp(1.04, neck, smooth(-0.35, 1, n.y)); v.set(n.x * r[0] * k, n.y * r[1], n.z * r[2] * k); if (n.z < 0) v.z -= bum * bump(n.x, n.y + 0.4, 0.75, 0.6) * -n.z; else v.z += belly * bump(n.x, n.y + 0.35, 0.7, 0.6) * n.z; fn?.(v, n); }, r), S = mk(o.fn, 1); S.coat = o.fn ? mk(null, 1.06) : S; return S; };
const headSurf = (hc, o = {}) => { const { r = [0.41, 0.36, 0.37], cheek = 0.05, mz = 0, my = -0.3, mw = 0.42, mh = 0.3 } = o; return new Surf([0, hc, 0.005], (v, n) => { const k = 1 + cheek * smooth(0.4, -0.45, n.y); v.set(n.x * r[0] * k, n.y * r[1], n.z * r[2] * (1 + cheek * 0.4 * smooth(0.4, -0.45, n.y))); if (mz && n.z > 0) v.z += mz * bump(n.x, n.y - my, mw, mh) * smooth(0, 0.4, n.z); o.fn?.(v, n); }, r); };
const belly = (x, y, a, b, c) => ({ c, f: v => [(v.x - x) / a, (v.y - y) / b, v.z > -0.04 ? 0 : 9] }), spot = (x, y, z, r, c) => ({ c, f: v => [(v.x - x) / r, (v.y - y) / r, (v.z - z) / r] });
const blush = (S, x, y, a = 0.062, b = 0.045, k = 1) => (l, v) => (v.z > 0 ? k * bump(abs(v.x) - x, v.y - S.c.y - y, a, b) : 0);

// ───────── 八種毛孩 ─────────
const BUILD = {
  corgi(D) {
    const O = '#f3933f', O2 = '#fba652', W = CREAM, hc = base(D), H = headSurf(hc, { mz: 0.075, my: -0.34, mw: 0.42, mh: 0.32, cheek: 0.06 }), Bd = bodySurf({ bum: 0.055, r: [0.305, 0.265, 0.27] });
    D.add(H.geo(6), 'head', { c: O, top: O2, c1: W, r: 0.6, sh: under, bl: blush(H, 0.285, -0.075), d1: (l, v) => { const x = v.x, y = v.y - hc, z = v.z; if (z < -0.05) return -0.2 - y * 0.6 - 0.12; const bz = lerp(0.046, 0.095, smooth(0.2, -0.06, y)) - Math.hypot(x, max(0, y - 0.24)); return max(ell(x, y + 0.2, 0.265, 0.165), z > 0 ? bz : -1); } });
    for (const s of [1, -1]) { const L = s > 0 ? 'L' : 'R', m = mx(s * 0.215, hc + 0.225, -0.01, -0.06, s * 0.3, -s * 0.3); D.joint('ear' + L, s * 0.215, hc + 0.25, -0.01); D.joint('ear' + L + '2', s * 0.27, hc + 0.42, -0.01); D.add(earGeo(3, 0.17, 0.385, 0.085, { pow: 0.42, dent: 0.5 }), seg2('ear' + L, `ear${L}2`, hc + 0.32, hc + 0.55), { m, c: O, r: 0.6, c1: '#ffb3b0', d1: (l, v, n) => (l.z > -0.004 ? 0.115 * Math.pow(max(0, 1 - l.y / 0.325), 0.45) * (1 - 0.8 * l.y) - abs(l.x) - max(0, l.y - 0.3) : -0.05) }); }
    D.add(Bd.geo(5), 'body', { tag: 'bd', c: O, c1: W, r: 0.6, sh: under, d1: (l, v) => (v.z > 0 ? max(ell(v.x, v.y - 0.38, 0.215, 0.34), 0.15 - v.y) : max(heart(v.x / 0.36, (v.y - 0.125) / 0.29) * 0.29, 0.1 - v.y)) });
    for (const s of [1, -1]) { arm(D, s, { c: O, c1: W, d1: (l, v) => 0.335 - v.y }); leg(D, s, { c: O, c1: W, d1: (l, v) => 0.17 - v.y }); }
    D.joint('tail', 0, 0.45, -0.26); D.joint('tail2', 0, 0.5, -0.31); D.joint('tail3', 0, 0.52, -0.33); D.add(sweep([[0, 0.43, -0.25], [0, 0.455, -0.32], [0, 0.5, -0.365]], t => lerp(0.05, 0.042, t), 6, 10), 'tail', { c: O2, r: 0.6 });
    D.add(tidy(new T.SphereGeometry(1, 12, 6).scale(0.052, 0.038, 0.036)), 'head', { m: facing(H.proj(0, -0.06, 0.012), 0.6), c: INK, r: 0.16 });
    face(D, H, { ex: 0.165, ey: 0.01, a: 0.062, b: 0.083, my: -0.135, idle(D, S, arc, w, c, om) { D.add(om(S, w, arc), 'mIdle', { c, r: 0.4 }); D.add(patch(S, 0, -0.175, t => [cos(t) * 0.031, sin(t) * (sin(t) > 0 ? 0.022 : 0.036)], 0.01, 12, 2), 'mIdle', { c: '#ff8089', r: 0.35 }); } });
    scarf(D, Bd); stars(D, 1.36); return { top: 1.62, crown: 1.2, hc };
  },
  samoyed(D) {
    const hc = base(D), fl = fluff(FIB(46), 0.72, 1.5), fb = fluff(FIB(32), 0.72, 1.4), calm = n => 1 - smooth(0.42, 0.72, n.z) * smooth(0.75, 0.45, abs(n.y + 0.05)), ice = f => [lerp(0.7, 1, f), lerp(0.77, 1, f), lerp(0.9, 1, f)], nq = new V3();
    const H = headSurf(hc, { r: [0.395, 0.35, 0.36], mz: 0.075, my: -0.32, mw: 0.4, mh: 0.3, cheek: 0.09, fn: (v, n) => v.multiplyScalar(1 + (fl(n) * 0.15 - 0.035) * calm(n)) }), Bd = bodySurf({ r: [0.3, 0.27, 0.27], bum: 0.03, neck: 0.8, fn: (v, n) => v.multiplyScalar(1 + fb(n) * 0.09 - 0.01) }), W = '#fbfbfd';
    const shade = (c, f, m) => (l, v, n) => { nq.copy(v).sub(c.c); nq.set(nq.x / c.r[0], nq.y / c.r[1], nq.z / c.r[2]).normalize(); const k = lerp(1, smooth(-0.15, 0.5, f(nq)), m(nq)) * lerp(0.72, 1, smooth(-1, 0, n.y)); return ice(k); };
    D.add(H.geo(6), 'head', { c: W, r: 0.68, sh: shade(H, fl, calm), bl: blush(H, 0.27, -0.09, 0.055, 0.038, 0.85) });
    D.add(Bd.geo(4), 'body', { tag: 'bd', c: W, r: 0.68, sh: shade(Bd, fb, () => 1) });
    for (const s of [1, -1]) { const L = s > 0 ? 'L' : 'R'; D.joint('ear' + L, s * 0.225, hc + 0.25, 0); D.joint('ear' + L + '2', s * 0.26, hc + 0.36, 0); D.add(earGeo(2, 0.125, 0.25, 0.08, { pow: 0.42, dent: 0.4 }), seg2('ear' + L, `ear${L}2`, hc + 0.3, hc + 0.45), { m: mx(s * 0.22, hc + 0.22, 0, -0.05, s * 0.3, -s * 0.35), c: W, r: 0.68, sh: (l, v, n) => ice(lerp(0.6, 1, smooth(-1, 0, n.y + 0.6))), c1: '#ffc9c6', d1: l => (l.z > -0.004 ? 0.078 * Math.pow(max(0, 1 - l.y / 0.2), 0.45) * (1 - 1.4 * l.y) - abs(l.x) : -0.05) }); arm(D, s, { c: W, r: 0.68, r0: 0.078, r1: 0.092, len: 0.245, x: 0.24, sh: (l, v, n) => ice(lerp(0.5, 1, smooth(-1, 0.1, n.y))) }); leg(D, s, { c: W, r: 0.68, w: 0.114, sh: (l, v, n) => ice(lerp(0.5, 1, smooth(-1, 0.1, n.y))) }); }
    // 捲到背上的大蓬尾巴
    D.joint('tail', 0, 0.3, -0.26); D.joint('tail2', 0, 0.46, -0.44); D.joint('tail3', 0.1, 0.62, -0.5); const f3 = v => 0.5 + 0.5 * sin(v.x * 30 + 1) * sin(v.y * 27) * cos(v.z * 25 + 0.6), tg = sweep([[0, 0.28, -0.22], [-0.05, 0.35, -0.36], [-0.09, 0.47, -0.46], [-0.06, 0.6, -0.51], [0.05, 0.65, -0.52], [0.12, 0.56, -0.54], [0.06, 0.485, -0.575]], t => lerp(0.08, 0.13, smooth(0, 0.45, t)) * lerp(1, 0.8, smooth(0.6, 1, t)), 17, 16, { even: 0.8, open0: 1 });
    { const q = tg.attributes.position, n = tg.attributes.normal; for (let i = 0; i < q.count; i++) { nq.fromBufferAttribute(q, i); const k = (f3(nq) - 0.35) * 0.06; q.setXYZ(i, nq.x + n.getX(i) * k, nq.y + n.getY(i) * k, nq.z + n.getZ(i) * k); } tg.computeVertexNormals(); }
    D.add(tg, v => (v.y < 0.46 ? ['tail', 'tail2', smooth(0.34, 0.46, v.y)] : ['tail2', 'tail3', smooth(-0.04, 0.14, v.x)]), { c: W, r: 0.68, sh: (l, v, n) => ice(lerp(0.45, 1, smooth(-0.9, 0.2, n.y)) * lerp(0.72, 1, smooth(0.1, 0.6, f3(v)))) });
    D.add(tidy(new T.SphereGeometry(1, 12, 6).scale(0.054, 0.04, 0.036)), 'head', { m: facing(H.proj(0, -0.055, 0.012), 0.6), c: INK, r: 0.16 });
    face(D, H, { ex: 0.158, ey: 0.018, a: 0.054, b: 0.072, my: -0.13, iris: ['#1c1622', '#3d2a30'], idle(D, S, arc, w, c) { const h = [[0.112, 0.03], [0.1, 0.008], [0.066, -0.02], [0.03, -0.022]]; D.add(stroke(S, [...h.map(([x, y]) => [-x, y]), [-0.008, -0.002], [0, 0.004], [0.008, -0.002], ...h.reverse()].map(([x, y]) => [x, -0.13 + y]), w * 1.05, 18, 5), 'mIdle', { c, r: 0.4 }); D.add(patch(S, 0, -0.166, t => [cos(t) * 0.03, sin(t) * (sin(t) > 0 ? 0.016 : 0.03)], 0.01, 12, 2), 'mIdle', { c: '#ff8f97', r: 0.35 }); } });
    scarf(D, Bd, { rx: 0.25, rz: 0.24, tube: 0.064, zb: -0.01 }); stars(D, 1.34); return { top: 1.42, crown: 1.22, hc };
  },
  cat(D) {
    const hc = base(D), H = headSurf(hc, { mz: 0.035, my: -0.32, mw: 0.42, mh: 0.26, cheek: 0.07, r: [0.41, 0.345, 0.365] }), Bd = bodySurf({ r: [0.28, 0.265, 0.25], bum: 0.02 }), O = '#f7a04b', K = '#4a3a3e', W = '#fff5e6';
    D.add(H.geo(6), 'head', { c: W, r: 0.6, sh: under, c1: O, c2: K, bl: blush(H, 0.275, -0.085), d1: (l, v) => ell3(v.x - 0.25, v.y - hc - 0.24, v.z - 0.06, 0.225, 0.25, 0.3), d2: (l, v) => ell3(v.x + 0.23, v.y - hc - 0.19, v.z + 0.1, 0.25, 0.25, 0.34) });
    D.add(Bd.geo(5), 'body', { tag: 'bd', c: W, r: 0.6, sh: under, c1: O, c2: K, d1: (l, v) => ell3(v.x - 0.2, v.y - 0.3, v.z + 0.16, 0.19, 0.17, 0.2), d2: (l, v) => ell3(v.x + 0.18, v.y - 0.44, v.z + 0.16, 0.2, 0.16, 0.2) });
    for (const s of [1, -1]) { const L = s > 0 ? 'L' : 'R'; D.joint('ear' + L, s * 0.225, hc + 0.24, 0); D.joint('ear' + L + '2', s * 0.27, hc + 0.36, 0); D.add(earGeo(3, 0.155, 0.31, 0.075, { pow: 0.62, dent: 0.5 }), seg2('ear' + L, `ear${L}2`, hc + 0.3, hc + 0.47), { m: mx(s * 0.23, hc + 0.19, -0.005, -0.05, s * 0.25, -s * 0.36), c: s > 0 ? O : K, r: 0.6, c1: '#ffb3b0', d1: l => (l.z > -0.004 ? 0.1 * Math.pow(max(0, 1 - l.y / 0.25), 0.5) * (1 - 1.4 * l.y) - abs(l.x) : -0.05) }); arm(D, s, { c: s > 0 ? W : K, c1: W, d1: (l, v) => 0.3 - v.y, r0: 0.064, r1: 0.076, x: 0.225 }); leg(D, s, { c: W, c1: O, d1: (l, v) => (s > 0 ? v.y - 0.17 : -1) }); for (const q of [0, 1]) D.add(stroke(H, [[s * 0.235, -0.095 - q * 0.045], [s * 0.285, -0.09 - q * 0.055], [s * 0.335, -0.075 - q * 0.066]], 0.0075, 4, 5, 0.6), 'head', { c: '#7a6468', r: 0.5 }); }
    D.joint('tail', 0, 0.24, -0.24); D.joint('tail2', 0.26, 0.33, -0.42); D.joint('tail3', 0.35, 0.56, -0.4); D.add(sweep([[0, 0.24, -0.2], [0.08, 0.21, -0.34], [0.23, 0.27, -0.42], [0.335, 0.42, -0.42], [0.35, 0.58, -0.4], [0.33, 0.72, -0.41], [0.38, 0.84, -0.44]], t => lerp(0.046, 0.05, t), 13, 8, { even: 0.85, open0: 1 }), v => (v.y < 0.46 ? ['tail', 'tail2', smooth(0.26, 0.42, v.y)] : ['tail2', 'tail3', smooth(0.5, 0.66, v.y)]), { c: O, c1: K, r: 0.6, d1: (l, v) => v.y - 0.66 });
    D.add(tidy(new T.SphereGeometry(1, 10, 6).scale(0.034, 0.025, 0.026)), 'head', { m: facing(H.proj(0, -0.07, 0.006), 0.6), c: '#ff8f9c', r: 0.25 });
    face(D, H, { ex: 0.168, ey: 0.0, a: 0.061, b: 0.08, my: -0.115, ms: 0.9, slant: 0.08, iris: ['#1c1622', '#4b5a2a'] });
    scarf(D, Bd, { rx: 0.225, rz: 0.215 }); stars(D, 1.34); return { top: 1.5, crown: 1.2, hc };
  },
  bunny(D) {
    const hc = base(D, 0.86), H = headSurf(hc, { mz: 0.035, my: -0.3, mw: 0.45, mh: 0.3, cheek: 0.09, r: [0.395, 0.35, 0.365] }), Bd = bodySurf({ r: [0.285, 0.27, 0.26], bum: 0.045 }), W = '#fff1e6', P = '#ffc4c8', fb = fluff(FIB(20));
    D.add(H.geo(6), 'head', { c: W, r: 0.62, sh: under, bl: blush(H, 0.265, -0.09, 0.068, 0.05, 1.05) }); D.add(Bd.geo(4), 'body', { tag: 'bd', c: W, r: 0.62, sh: under, blobs: [belly(0, 0.3, 0.175, 0.2, '#ffd9d6')] });
    for (const s of [1, -1]) { const L = s > 0 ? 'L' : 'R'; D.joint('ear' + L, s * 0.13, hc + 0.3, -0.02); D.joint('ear' + L + '2', s * 0.17, hc + 0.55, -0.02); D.add(earGeo(3, 0.118, 0.6, 0.07, { pow: 0.12, dent: 0.5, low: 0.62 }), v => ['ear' + L, `ear${L}2`, smooth(hc + 0.44, hc + 0.66, v.y)], { m: mx(s * 0.125, hc + 0.25, -0.02, -0.04, s * 0.22, -s * 0.16), c: W, r: 0.62, c1: '#ff9fae', d1: l => (l.z > -0.004 ? 0.066 * smooth(-0.1, 0.32, l.y) * Math.pow(max(0, 1 - l.y / 0.535), 0.4) - abs(l.x) : -0.05) }); arm(D, s, { c: W, r: 0.62, c1: P, d1: (l, v) => 0.285 - v.y }); leg(D, s, { c: W, r: 0.62, toe: 0.09, c1: P, d1: (l, v) => 0.065 - v.y }); }
    D.joint('tail', 0, 0.27, -0.28); D.joint('tail2', 0, 0.27, -0.33); D.joint('tail3', 0, 0.27, -0.36); D.add(warp(ico(3), v => { const k = 0.122 * (1 + 0.16 * fb(v)); v.multiplyScalar(k); v.y += 0.275; v.z -= 0.355; }), 'tail', { c: '#fffaf4', r: 0.7, sh: under });
    D.add(tidy(new T.SphereGeometry(1, 10, 6).scale(0.036, 0.027, 0.026)), 'head', { m: facing(H.proj(0, -0.065, 0.006), 0.6), c: '#ff7f96', r: 0.25 });
    for (const s of [1, -1]) D.add(tidy(G2(0.031, 0.05, 0.02)), 'head', { m: facing(H.proj(s * 0.0155, -0.148, 0.004), 0.7), c: '#ffffff', r: 0.25, e: 0.12, c1: '#cbb3b0', d1: l => (s * l.x < -0.0145 ? 0.01 : -0.01) });
    face(D, H, { ex: 0.165, ey: 0.004, a: 0.06, b: 0.082, my: -0.11, ms: 0.85, iris: ['#1c1622', '#6a2a3c'], mh: 0.1 });
    scarf(D, Bd, { rx: 0.225, rz: 0.218 }); stars(D, 1.34); return { top: 1.8, crown: 1.2, hc };
  },
  duck(D) {
    const hc = base(D, 0.86), Y1 = '#ffc62f', Y2 = '#ffd64f', O = '#ff8f2a', H = headSurf(hc, { r: [0.38, 0.36, 0.365], cheek: 0.05 }), Bd = bodySurf({ r: [0.295, 0.27, 0.275], bum: 0.07, belly: 0.03 });
    D.add(H.geo(6), 'head', { c: Y1, top: Y2, r: 0.56, sh: under, bl: blush(H, 0.262, -0.07, 0.06, 0.045, 1.1) }); D.add(Bd.geo(4), 'body', { tag: 'bd', c: Y1, r: 0.56, sh: under, blobs: [belly(0, 0.3, 0.17, 0.2, '#ffe795')] });
    for (const s of [1, -1]) { arm(D, s, { c: '#ffc01c', r: 0.56, r0: 0.07, r1: 0.1, flat: 0.52, len: 0.25, x: 0.25, out: 0.075, z: 0 }); webfoot(D, s, { c: O }); }
    const bz = H.p(0, -0.07).z; D.joint('jaw', 0, hc - 0.093, bz - 0.05); // 扁嘴
    D.add(warp(ico(3), v => { const f = smooth(-0.3, 1, v.z); v.set(v.x * lerp(0.115, 0.15, f), v.y * lerp(0.062, 0.03, f) + 0.045 * f * f + (v.y < 0 ? 0.012 * (1 - f) : 0), v.z * 0.145); }), 'head', { m: mx(0, hc - 0.07, bz + 0.035), c: O, top: '#ffab3f', r: 0.32 });
    D.add(warp(ico(2), v => { const f = smooth(-0.3, 1, v.z); v.set(v.x * lerp(0.1, 0.128, f), v.y * 0.026 + 0.03 * f * f, v.z * 0.125); }), 'jaw', { m: mx(0, hc - 0.103, bz + 0.028), c: '#f27c1c', r: 0.35, c1: '#c23a48', d1: (l, v, n) => (n.y > 0.2 ? ell(l.x, l.z + 0.01, 0.1, 0.1) : -0.05) });
    for (const s of [1, -1]) D.add(dome(6, 1, 0.011, 0.007, 0.004), 'head', { m: mx(s * 0.036, hc - 0.008, bz + 0.085, -1.05, s * 0.2, 0), c: '#b85a10' });
    D.joint('tuft', 0, hc + 0.33, 0); for (const [k, p] of [[1, [[0, hc + 0.31, 0.0], [0, hc + 0.42, -0.05], [0, hc + 0.53, -0.03], [0, hc + 0.55, 0.06], [0, hc + 0.5, 0.095]]], [0.8, [[0.01, hc + 0.31, -0.03], [0.05, hc + 0.4, -0.09], [0.1, hc + 0.46, -0.08], [0.13, hc + 0.44, -0.03]]]]) D.add(sweep(p, t => k * (0.03 + 0.03 * sin(PI * min(1, t * 1.3 + 0.1))), 10, 9, { even: 0.6, open0: 1 }), 'tuft', { c: Y2, r: 0.56 });
    D.joint('tail', 0, 0.3, -0.29); D.joint('tail2', 0, 0.36, -0.36); D.joint('tail3', 0, 0.42, -0.4); D.add(sweep([[0, 0.25, -0.23], [0, 0.295, -0.37], [0, 0.38, -0.45], [0, 0.49, -0.47]], t => [lerp(0.13, 0.035, Math.pow(t, 0.8)), lerp(0.085, 0.024, t)], 9, 12, { ref: [0, 0.7, 0.7], open0: 1 }), 'tail', { c: Y1, top: Y2, r: 0.56 });
    face(D, H, { ex: 0.17, ey: 0.035, a: 0.056, b: 0.076, my: -0.1, mouth: false, iris: ['#1c1622', '#4a2d2a'] });
    scarf(D, Bd, { rx: 0.23, rz: 0.222 }); stars(D, 1.36); return { top: 1.46, crown: 1.21, hc };
  },
  penguin(D) {
    const hc = base(D), N1 = '#2c3d70', N2 = '#3b5290', W = '#fff8ee', O = '#ffa52e', H = headSurf(hc, { r: [0.4, 0.365, 0.37], cheek: 0.05 }), Bd = bodySurf({ r: [0.3, 0.275, 0.27], bum: 0.03, belly: 0.04, neck: 0.8 });
    D.add(H.geo(6), 'head', { c: N1, top: N2, r: 0.5, sh: under, c1: W, bl: blush(H, 0.225, -0.1, 0.055, 0.042, 1.1), d1: (l, v) => (v.z > 0 ? ell(v.x, v.y - hc + 0.12, 0.28, 0.17) : -0.12), blobs: [{ c: W, f: v => tilt(abs(v.x) - 0.142, v.y - hc - 0.02, -0.25, (a, b) => [a / 0.155, b / 0.19, v.z > 0 ? 0 : 9]) }] });
    D.add(Bd.geo(5), 'body', { tag: 'bd', c: N1, r: 0.5, sh: under, blobs: [belly(0, 0.32, 0.215, 0.3, W)] });
    for (const s of [1, -1]) { arm(D, s, { c: N1, top: N2, r: 0.5, r0: 0.066, r1: 0.084, flat: 0.5, len: 0.28, x: 0.255, out: 0.1, z: 0, c1: W, d1: (l, v, n) => (-s * n.x > 0.35 ? 0.02 : -0.02) }); webfoot(D, s, { c: O, lc: O, w: 0.12, len: 0.225, x: 0.125 }); }
    const bz = H.p(0, -0.06).z; D.joint('jaw', 0, hc - 0.082, bz - 0.03);
    D.add(warp(ico(3), v => { const f = smooth(-0.2, 1, v.z); v.set(v.x * lerp(0.078, 0.042, f), v.y * lerp(0.044, 0.026, f) - 0.02 * f * f, v.z * 0.1); }), 'head', { m: mx(0, hc - 0.055, bz + 0.022), c: O, top: '#ffbb4d', r: 0.3 });
    D.add(warp(ico(2), v => { const f = smooth(-0.2, 1, v.z); v.set(v.x * lerp(0.064, 0.034, f), v.y * 0.022 - 0.012 * f, v.z * 0.078); }), 'jaw', { m: mx(0, hc - 0.09, bz + 0.016), c: '#f28c1c', r: 0.35, c1: '#c23a48', d1: (l, v, n) => (n.y > 0.2 ? 0.02 : -0.05) });
    D.joint('tail', 0, 0.2, -0.27); D.joint('tail2', 0, 0.18, -0.33); D.joint('tail3', 0, 0.17, -0.37); D.add(sweep([[0, 0.24, -0.23], [0, 0.18, -0.33], [0, 0.17, -0.41]], t => [lerp(0.075, 0.05, t), 0.035], 5, 9, { ref: [0, 1, 0.2] }), 'tail', { c: N1, r: 0.5 });
    face(D, H, { ex: 0.152, ey: 0.03, a: 0.054, b: 0.074, my: -0.1, mouth: false });
    scarf(D, Bd, { rx: 0.245, rz: 0.235 }); stars(D, 1.34); return { top: 1.32, crown: 1.22, hc };
  },
  panda(D) {
    const hc = base(D, 0.88), K = '#33303f', W = '#fff7ea', H = headSurf(hc, { r: [0.42, 0.365, 0.38], cheek: 0.075, mz: 0.035, my: -0.32, mw: 0.42, mh: 0.28 }), Bd = bodySurf({ r: [0.345, 0.29, 0.315], bum: 0.045, belly: 0.035, neck: 0.72 });
    D.add(H.geo(6), 'head', { c: W, r: 0.62, sh: under, bl: blush(H, 0.325, -0.135, 0.05, 0.036), blobs: [{ c: K, f: v => tilt(abs(v.x) - 0.178, v.y - hc + 0.008, 0.6, (a, b) => [a / 0.09, b / 0.126, v.z > 0 ? 0 : 9]) }] });
    D.add(Bd.geo(5), 'body', { tag: 'bd', c: W, r: 0.62, sh: under, c1: K, d1: (l, v) => v.y - 0.425 - 0.02 * cos(v.x * 6) });
    for (const s of [1, -1]) { const L = s > 0 ? 'L' : 'R'; D.joint('ear' + L, s * 0.27, hc + 0.23, -0.02); D.joint('ear' + L + '2', s * 0.29, hc + 0.3, -0.02); D.add(warp(new T.SphereGeometry(1, 18, 8).rotateX(PI / 2), v => { v.set(v.x * 0.135, v.y * 0.13, v.z > 0 ? v.z * 0.075 * (1 - 0.7 * bump(v.x, v.y, 0.6)) : v.z * 0.075); }), 'ear' + L, { m: mx(s * 0.295, hc + 0.285, -0.02, -0.05, s * 0.35, -s * 0.3), c: K, r: 0.62, c1: '#5a5266', d1: l => (l.z > 0 ? ell(l.x, l.y, 0.078, 0.076) : -0.1) }); arm(D, s, { c: K, r0: 0.08, r1: 0.093, x: 0.275, len: 0.255, r: 0.6 }); leg(D, s, { c: K, w: 0.122, x: 0.155, r: 0.6 }); }
    D.joint('tail', 0, 0.27, -0.34); D.joint('tail2', 0, 0.27, -0.38); D.joint('tail3', 0, 0.27, -0.4); D.add(ball(2, 0, 0.27, -0.375, 0.085, 0.08, 0.07), 'tail', { c: W, r: 0.62, sh: under });
    D.add(tidy(new T.SphereGeometry(1, 12, 6).scale(0.046, 0.032, 0.03)), 'head', { m: facing(H.proj(0, -0.07, 0.008), 0.6), c: INK, r: 0.18 });
    face(D, H, { ex: 0.165, ey: 0.012, a: 0.054, b: 0.07, my: -0.125, ms: 0.85, white: 1.09, iris: ['#1a1520', '#5a3a30'], lid: '#fff4e2', brow: INK, by: 2.15, line: 0.015 });
    scarf(D, Bd, { rx: 0.262, rz: 0.25, tube: 0.066, len: 0.24, w: 0.26, zb: -0.015 }); stars(D, 1.38); return { top: 1.42, crown: 1.23, hc };
  },
  frog(D) {
    const hc = base(D, 0.8), A = '#7fcf3f', A2 = '#95dd52', K = '#4fa032', Bl = '#eef2a8', H = headSurf(hc, { r: [0.425, 0.295, 0.37], cheek: 0.05, fn: (v, n) => { v.z += 0.02 * smooth(0.2, 1, n.z); } }), Bd = bodySurf({ r: [0.295, 0.265, 0.265], bum: 0.02, belly: 0.045 }), mound = [1, -1].map(s => new Surf([s * 0.205, hc + 0.225, 0.075], (v, n) => v.set(n.x * 0.152, n.y * 0.15, n.z * 0.15), [0.152, 0.15, 0.15]));
    const spots = [[0, 0.24, -0.2, 0.085], [0.17, 0.12, -0.29, 0.065], [-0.18, 0.1, -0.28, 0.075]];
    D.add(H.geo(6), 'head', { c: A, top: A2, r: 0.42, sh: under, c1: Bl, blobs: spots.map(([x, y, z, q]) => spot(x, hc + y, z, q, K)), bl: blush(H, 0.3, -0.055, 0.055, 0.04, 1.15), d1: (l, v) => (v.z > -0.05 ? ell(v.x, v.y - hc + 0.225, 0.36, 0.135) : -0.05) });
    for (const i of [0, 1]) D.add(mound[i].geo(3), 'head', { c: A2, r: 0.42 });
    D.add(Bd.geo(5), 'body', { tag: 'bd', c: A, r: 0.42, sh: under, blobs: [belly(0, 0.3, 0.205, 0.25, Bl), spot(0.1, 0.42, -0.26, 0.078, K), spot(-0.12, 0.31, -0.27, 0.09, K)] });
    for (const s of [1, -1]) { arm(D, s, { c: A, r: 0.42, r0: 0.058, r1: 0.086, len: 0.26 }); webfoot(D, s, { c: '#6cc034', lc: A, w: 0.145, len: 0.27, turn: 0.3 }); D.add(dome(6, 1, 0.011, 0.008, 0.005), 'head', { m: facing(H.proj(s * 0.035, 0.035, 0)), c: '#4c8f2c' }); }
    D.joint('tail', 0, 0.3, -0.28);
    face(D, H, { ex: 0, ey: 0, a: 0.075, b: 0.086, my: -0.045, eyes: s => ({ S: mound[s > 0 ? 0 : 1], x: 0, y: 0.006 }), white: 1.3, iris: ['#1c1622', '#3a3020'], lid: '#24421c', brow: '#3d7f2a', by: 1.85, mw: 0.17, mh: 0.13, mk: 1.75, idle(D, S, arc, w, c) { D.add(stroke(S, arc(-0.215, 0.215, 0.035, 0.062, 11), w * 1.2, 16, 5), 'mIdle', { c: '#3a4a20', r: 0.4 }); } });
    scarf(D, Bd, { rx: 0.23, rz: 0.222, y: 0.54 }); stars(D, 1.32); return { top: 1.3, crown: 1.18, hc };
  },
};
const FEEL = { // 動作個性：wad 左右搖擺、hop 彈跳、arm 手張開、swing 擺手、runArm 跑步時手再張開、wag 尾巴（幅度、快慢）、lag 尾巴分節的波浪、ear 耳朵鬆緊、tip 耳尖跟著彎多少、tailUp 跑的時候尾巴翹多少
  corgi: { curl: 0.8, wad: 0.1, hop: 1, arm: 0.28, wag: [0.5, 9], ear: 0.55, tip: 0.35 },
  samoyed: { wad: 0.08, hop: 0.95, arm: 0.3, wag: [0.2, 6], ear: 0.4, tip: 0.3, tailUp: -0.1, lag: 0.3 },
  cat: { wad: 0.05, hop: 0.85, arm: 0.24, tuck: -0.55, wag: [0.34, 2.1], ear: 0.45, tip: 0.3, tailUp: -0.35, lag: 1.1 },
  bunny: { wad: 0.05, hop: 1.75, arm: 0.26, curl: 0.95, wag: [0.18, 10], ear: 1.05, tip: 0.75 },
  duck: { wad: 0.17, hop: 0.8, arm: 0.36, swing: 0.4, runArm: 0.75, wag: [0.4, 8], ear: 0.5 },
  penguin: { wad: 0.24, hop: 0.6, arm: 0.42, swing: 0.25, runArm: 0.6, wag: [0.25, 5], ear: 0.5 },
  panda: { wad: 0.15, hop: 0.75, arm: 0.34, swing: 0.85, wag: [0.3, 5], ear: 0.25 },
  frog: { wad: 0.06, hop: 1.6, arm: 0.36, runArm: 0.25, wag: [0, 1], ear: 0.3 },
};
const cacheD = new Map();
function design(kind) { if (!cacheD.has(kind)) { const D = new Doll(), info = (BUILD[kind] || BUILD.corgi)(D); cacheD.set(kind, { doll: D, ...D.done(), ...info, feel: FEEL[kind] || FEEL.corgi }); } return cacheD.get(kind); }

// ───────── 材質 ─────────
const petMat = u => toy({
  key: 'pet', rim: 1.15, roughness: 0.6, u,
  vsHead: 'attribute vec3 c1, c2, dd, mt, qq; varying vec3 vQQ, vC1, vC2, vDD, vMT, vRest; uniform float uPuff;',
  vs: 'vQQ = qq; vC1 = c1; vC2 = c2; vDD = dd; vMT = mt; vRest = position; if (uPuff > .001) transformed += normal * uPuff * (.35 + sin(position.x * 47. + uTime * 60.) * sin(position.y * 53.) * sin(position.z * 41. + 1.)) * step(.55, mt.x) * step(mt.x, .7) * smoothstep(.3, .1, position.z);',
  fsHead: `varying vec3 vQQ, vC1, vC2, vDD, vMT, vRest; uniform vec3 uScarf; uniform float uRain, uFlash, uBlink, uWet, uHot;
    vec3 hue(float h){ return clamp(abs(fract(h + vec3(0., .667, .333)) * 6. - 3.) - 1., 0., 1.); }`,
  fs: `if (uBlink > .01 && mod(floor(gl_FragCoord.x) + floor(gl_FragCoord.y), 2.) < uBlink) discard;
    diffuseColor.rgb *= mix(vec3(1.), uScarf, vMT.z);
    { float a = min(fwidth(vDD.x) * .75, .03) + 1e-4, b = min(fwidth(vDD.y) * .75, .03) + 1e-4, ql = 1. - length(vQQ), qf = min(fwidth(ql) * .75, .25) + 1e-4; diffuseColor.rgb = mix(diffuseColor.rgb, vC1, smoothstep(-a, a, vDD.x)); diffuseColor.rgb = mix(diffuseColor.rgb, vC2, max(smoothstep(-b, b, vDD.y), smoothstep(-qf, qf, ql))); }
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1., .30, .30), clamp(vDD.z, 0., 1.) * .58 * smoothstep(.06, .3, max(diffuseColor.r, diffuseColor.g))); totalEmissiveRadiance += diffuseColor.rgb * (vMT.y + .06 + uRim * vec3(.38, .31, .30));
    if (uHot > .001) { float k = uHot * smoothstep(.52, .8, vRest.y) * smoothstep(-.47, -.38, vRest.z) * smoothstep(.05, .22, max(diffuseColor.r, diffuseColor.g)) * step(.4, vMT.x) * (1. - step(.73, vMT.x)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1., .10, .05), k * .55); }
    if (uWet > .001) { float k = uWet * step(.4, vMT.x); diffuseColor.rgb *= mix(vec3(1.), vec3(.60, .68, .80), k); totalEmissiveRadiance *= 1. - k * .3; }
    if (uRain > .001) { vec3 q = hue(vRest.y * .75 + vRest.x * .35 - uTime * .9); q = q * q * .85 + .12; float k = uRain * (1. - step(vMT.x, .25)); diffuseColor.rgb = mix(diffuseColor.rgb, q, k * .62); totalEmissiveRadiance += q * k * .42; }
    { float k = uFlash * step(.25, vMT.x); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.), k); totalEmissiveRadiance += vec3(1., .97, .85) * k * .45; }`,
  fsN: 'roughnessFactor = mix(vMT.x, min(vMT.x, .24), uWet); if (uRain > .001) roughnessFactor = mix(roughnessFactor, .25, uRain * .6);',
});

// ───────── 姿勢頻道 ─────────
const CH = ['X', 'Y', 'Z', 'RX', 'RY', 'RZ', 'SX', 'SY', 'SZ', 'BX', 'BY', 'BZ', 'HX', 'HY', 'HZ', 'HU', 'ALX', 'ALZ', 'ALS', 'FLX', 'FLZ', 'ARX', 'ARZ', 'ARS', 'FRX', 'FRZ', 'LLX', 'LLZ', 'LLY', 'LRX', 'LRZ', 'LRY', 'EX', 'EZ', 'TX', 'TW'];
const I = Object.fromEntries(CH.map((k, i) => [k, i])), NC = CH.length;
const { X, Y, Z, RX, RY, RZ, SX, SY, SZ, BX, BY, BZ, HX, HY, HZ, HU, ALX, ALZ, ALS, FLX, FLZ, ARX, ARZ, ARS, FRX, FRZ, LLX, LLZ, LLY, LRX, LRZ, LRY, EX, EZ, TX, TW } = I;
// 彈簧：0 耳朵前後 1 左耳尖 2 右耳尖 3 尾巴上下 4 尾巴左右 5 尾巴尖左右 6 巾角 7 翹毛 8 壓扁 9 耳朵張開 10 尾巴尖上下
const SPK = [190, 120, 105, 150, 130, 80, 120, 170, 330, 170, 90], SPC = [10, 7.5, 7, 10, 9, 7, 9, 7, 14, 10, 7.5];
const EYES = { idle: 'n', effort: 'n', sad: 'n', happy: 'happy', smile: 'n', dizzy: 'dizzy', shock: 'wide', proud: 'happy', sneak: 'n', freeze: 'wide', spicy: 'wide' }, MOUTH = { idle: 'mIdle', effort: 'mTight', sad: 'mSad', happy: 'mOpen', smile: 'mOpen', dizzy: 'mSad', shock: 'mOh', proud: 'mIdle', sneak: 'mTight', freeze: 'mTight', spicy: 'mOpen' };
const NONE = {};

// 這幾個小函式放在外面，pose() 每格才不會配置新物件
const mixG = (G, w, i, v) => { G[i] = lerp(G[i], v, w); };
const rot = (b, i, x, y, z) => { b[i].rotation.set(x, y, z); };
function sitG(G, t) { const w = t * 5.2; G[Y] = -0.105; G[RX] = -0.14; G[BX] = 0.06; G[LLX] = -1.36; G[LRX] = -1.36; G[LLZ] = 0.3; G[LRZ] = -0.3; G[LLY] = G[LRY] = -0.015; G[ALX] = 0.42; G[ARX] = 0.42; G[ALZ] = 0.62; G[ARZ] = -0.62; G[FLX] = G[FRX] = 0; G[HX] = 0.05 + sin(w) * 0.13; G[HZ] = cos(w) * 0.17; G[HY] = 0; G[BZ] = cos(w) * 0.05; G[X] = 0; G[EZ] = 0.35; return 15; } // 坐倒在地、頭繞圈圈

// 坐在卡丁車裡：屁股在原點、腿往前伸。k 是坐下的程度
function seatG(G, k, sp) { mixG(G, k, Y, -0.088 + max(0, G[Y]) * 0.3); mixG(G, k, X, 0); mixG(G, k, Z, 0); mixG(G, k, RX, -0.05 + 0.05 * sp); mixG(G, k, RZ, 0); mixG(G, k, LLX, -1.38); mixG(G, k, LRX, -1.38); mixG(G, k, LLZ, 0.2); mixG(G, k, LRZ, -0.2); mixG(G, k, LLY, 0); mixG(G, k, LRY, 0); }
// 右手動作的軌跡。o：[手的 x, y, z（毛孩本地、沒縮放）, 握柄往前倒的角度, 往外倒的角度, 身體扭轉, 身體前彎, 壓扁]
const setA = (o, x, y, z, p, q, tw, bend, sq) => { o[0] = x; o[1] = y; o[2] = z; o[3] = p; o[4] = q; o[5] = tw; o[6] = bend; o[7] = sq; };
const bez = (a, b, c, t) => (1 - t) * (1 - t) * a + 2 * t * (1 - t) * b + t * t * c;
function actTo(name, a, t, o) {
  if (name === 'swing') { const u = a / 0.34;
    if (u < 0.3) { const q = smooth(0, 0.3, u); setA(o, lerp(-0.42, -0.48, q), lerp(0.55, 0.9, q), lerp(0.2, -0.12, q), lerp(0, -1.05, q), 0.1, -0.45 * q, -0.2 * q, 0.05 * q); }
    else if (u < 0.6) { const q = ((u - 0.3) / 0.3) ** 1.7; setA(o, bez(-0.48, -0.44, -0.13, q), bez(0.9, 1.22, 0.42, q), bez(-0.12, 0.5, 0.5, q), lerp(-1.05, 1.95, q), 0.1 * (1 - q), lerp(-0.45, 0.42, q), lerp(-0.2, 0.36, q), 0.05 - 0.05 * q); }
    else { const h = sat((u - 0.82) / 0.35), b = sin(h * PI); setA(o, -0.13, 0.42 + b * 0.05, 0.5, 1.95 - b * 0.2, 0, 0.42, 0.36 - 0.05 * h, -0.11 * (1 - h)); } } // 打到地面：先整個停住，再輕輕彈一下
  else if (name === 'punch') { const u = a / 0.3;
    if (u < 0.28) { const q = smooth(0, 0.28, u); setA(o, -0.42, lerp(0.55, 0.66, q), lerp(0.2, 0.02, q), 0, 0, -0.4 * q, -0.08 * q, 0); }
    else { const q = back((u - 0.28) / 0.34); setA(o, lerp(-0.42, -0.25, q), lerp(0.66, 0.75, q), lerp(0.02, 0.5, q), 0, 0, lerp(-0.4, 0.45, q), lerp(-0.08, 0.16, q), 0); } }
  else if (name === 'throw') { const u = a / 0.3;
    if (u < 0.34) { const q = smooth(0, 0.34, u); setA(o, lerp(-0.42, -0.47, q), lerp(0.55, 0.92, q), lerp(0.2, -0.14, q), -0.8 * q, 0, -0.5 * q, -0.2 * q, 0.04 * q); }
    else { const q = sat((u - 0.34) / 0.36) ** 1.4; setA(o, bez(-0.47, -0.45, -0.16, q), bez(0.92, 1.2, 0.56, q), bez(-0.14, 0.45, 0.5, q), lerp(-0.8, 1.2, q), 0, lerp(-0.5, 0.5, q), lerp(-0.2, 0.28, q), 0.04 * (1 - q)); } }
  else if (name === 'scoop') { const u = a / 0.3; /* 網子往前下方一撈，再端平提起來 */
    if (u < 0.42) { const q = smooth(0, 0.42, u); setA(o, lerp(-0.42, -0.24, q), bez(0.55, 0.72, 0.36, q), lerp(0.2, 0.47, q), 2.05 * q, 0.1 * (1 - q), 0.3 * q, 0.38 * q, -0.05 * q); }
    else { const q = back((u - 0.42) / 0.5); setA(o, lerp(-0.24, -0.27, q), lerp(0.36, 0.64, q), lerp(0.47, 0.45, q), lerp(2.05, 1.32, q), 0, lerp(0.3, 0.16, q), lerp(0.38, 0.04, q), lerp(-0.05, 0.03, q)); } }
  else if (name === 'grab') { const u = a / 0.25; /* 兩手往前伸，再抱回胸前 */
    if (u < 0.45) { const q = smooth(0, 0.45, u); setA(o, lerp(-0.3, -0.15, q), lerp(0.5, 0.5, q), lerp(0.2, 0.78, q), 0, 0, 0, 0.36 * q, -0.03 * q); }
    else { const q = smooth(0.45, 1, u); setA(o, lerp(-0.15, -0.14, q), lerp(0.5, 0.48, q), lerp(0.78, 0.42, q), 0, 0, 0, lerp(0.36, -0.04, q), 0.02 * q); } }
  else if (name === 'launch') { const u = a / 0.35; /* 壓下引爆器，再舉手歡呼 */
    if (u < 0.4) { const q = smooth(0, 0.3, u); setA(o, lerp(-0.3, -0.11, q), bez(0.5, 0.85, 0.28, q), lerp(0.2, 0.46, q), 0, 0, 0, 0.36 * q, -0.12 * q); }
    else { const q = back((u - 0.4) / 0.6); setA(o, lerp(-0.11, -0.47, q), lerp(0.28, 1.08, q), lerp(0.46, 0.06, q), 0, 0, 0, lerp(0.36, -0.14, q), lerp(-0.12, 0.05, q)); } }
  else { const k = Math.exp(-a * 13), j = sin(t * 41); setA(o, -0.31, 0.75 + 0.03 * k + j * 0.006, 0.45 - 0.085 * k - 0.012 * abs(j), -0.14 * k + j * 0.012, 0, 0.3 - 0.08 * k, 0.05 - 0.08 * k, 0); } // 瞄準；剛開槍時往後頂一下，之後小抖
}
// 讓手掌碰到指定的點（身體骨頭的本地座標）：手臂轉過去，不夠長就拉長上臂（手掌不變形）。w 是跟原本姿勢混合的比例
const qA = new T.Quaternion(), qB = new T.Quaternion(), qC = new T.Quaternion(), qI = new T.Quaternion(), vA = new V3(), vB = new V3(), vC = new V3(), mA = new T.Matrix4(), eA = new T.Euler(), PALM = 0.11;
function reach(p, side, tgt, w, far = 3.2) { /* far：手臂最多拉長幾倍 */
  const i = side > 0 ? B.armL : B.armR, A = p.bones[i], F = p.bones[i + 1], f = p.rest[i + 1], px = f.x + side * 0.025, pz = f.z + 0.01; vB.copy(tgt).sub(A.position); const d2 = vB.lengthSq(), k = clamp((Math.sqrt(max(1e-4, d2 - px * px - pz * pz)) - PALM) / -f.y, 0.5, far);
  vC.set(px, f.y * k - PALM, pz).normalize(); qA.setFromUnitVectors(vC, vB.normalize()); A.quaternion.slerp(qA, w); F.quaternion.slerp(qI, w); A.scale.y = lerp(A.scale.y, k, w); F.scale.y = lerp(1, 1 / k, w);
}

// 第五輪的動作。A0／Q0 是動作開始那一刻手的位置（連續做動作時從上一個姿勢接過去）。o 同 actTo；q：[左手 x, y, z, 左手要不要跟, 整隻側傾（正＝往自己的右邊）, 上下, 頭側傾, 左腿前後, 左腿張開, 右腿前後, 右腿張開, 整隻前傾, 手腕翻]
const ACT5 = { bonL: 1, bonR: 1, bonUp: 1, clap: 1, slap: 1, toss: 1, bowl: 1, dig: 1 };
const setQ = (q, x, y, z, w, rz, up, hz, l, lz, rr, rrz, rx, f) => { q[0] = x; q[1] = y; q[2] = z; q[3] = w; q[4] = rz; q[5] = up; q[6] = hz; q[7] = l; q[8] = lz; q[9] = rr; q[10] = rrz; q[11] = rx; q[12] = f; };
function act5(name, a, A0, Q0, o, q) {
  if (name === 'bonL' || name === 'bonR' || name === 'bonUp') { /* 盆舞：先往胸前收一下，再擺出去；到位時手腕翻一下 */
    const u = a / 0.25, e = back(u * 1.02), d = sin(sat(u) * PI) * 0.16, f = sin(sat((a - 0.16) / 0.26) * PI) * 0.75, up = name === 'bonUp', s = name === 'bonL' ? 1 : -1; /* s：+1 往自己的左邊（+X） */
    const nx = up ? 0.5 : 1.0, ny = up ? 1.36 : 0.98, nz = up ? 0.02 : -0.02, fx = 0.52, fy = 0.8, fz = 0.42; /* 靠外側那隻手、跨過來那隻手 */
    const Lx = up ? nx : s > 0 ? nx : -fx, Ly = up ? ny : s > 0 ? ny : fy, Lz = up ? nz : s > 0 ? nz : fz, Rx = up ? -nx : s > 0 ? fx : -nx, Ry = up ? ny : s > 0 ? fy : ny, Rz = up ? nz : s > 0 ? fz : nz;
    setA(o, lerp(A0[0], Rx, e) * (1 - d), lerp(A0[1], Ry, e) - d * 0.9, lerp(A0[2], Rz, e) + d * 0.6, up ? -0.1 : 0, 0, up ? 0 : s * 0.42 * e, up ? -0.14 * e : 0, up ? 0.1 * e : -0.02);
    setQ(q, lerp(Q0[0], Lx, e) * (1 - d), lerp(Q0[1], Ly, e) - d * 0.9, lerp(Q0[2], Lz, e) + d * 0.6, 1, up ? 0 : -s * 0.24 * e, up ? 0.05 * e : 0, up ? 0 : s * 0.1 * e, up ? 0 : s > 0 ? 0 : -0.2 * e, up ? 0.12 : s > 0 ? 0.06 : 0.55 * e, up ? 0 : s > 0 ? -0.2 * e : 0, up ? -0.12 : s > 0 ? -0.55 * e : -0.06, 0, f);
  } else if (name === 'clap') { /* 先張開再合掌（0.12 秒），之後分開一點停住 */
    const c = smooth(0, 0.05, a), x = a < 0.05 ? lerp(max(0.2, Q0[0]), 0.36, c) : a < 0.12 ? lerp(0.36, 0.062, ((a - 0.05) / 0.07) ** 1.6) : lerp(0.062, 0.15, back((a - 0.135) / 0.13)), k = sat(a / 0.06), hit = a < 0.12 ? 0 : Math.exp(-(a - 0.12) * 14), y = lerp((A0[1] + Q0[1]) / 2, 0.62, k), z = lerp((A0[2] + Q0[2]) / 2, 0.5, k);
    setA(o, -x, y, z, 0, 0, 0, 0.06 + hit * 0.06, -0.05 * hit); setQ(q, x, y, z, 1, 0, 0, 0, 0, 0.08, 0, -0.08, 0, 0);
  } else if (name === 'slap') { /* 高舉（0.07 秒）→ 用力拍到地上（0.16 秒）→ 頓住 */
    if (a < 0.07) { const e = smooth(0, 0.07, a); setA(o, lerp(A0[0], -0.36, e), lerp(A0[1], 1.24, e), lerp(A0[2], 0.0, e), -0.6 * e, 0, -0.3 * e, -0.2 * e, 0.08 * e); setQ(q, 0, 0, 0, 0, 0.06 * e, 0.03 * e, 0, 0, 0.1, 0, -0.1, 0, 0); }
    else { const e = sat((a - 0.07) / 0.09) ** 1.6, h = a < 0.16 ? 0 : Math.exp(-(a - 0.16) * 11); setA(o, bez(-0.36, -0.4, -0.13, e), bez(1.24, 1.1, 0.075, e), bez(0, 0.75, 0.52, e), lerp(-0.6, 1.7, e), 0, lerp(-0.3, 0.42, e), lerp(-0.2, 0.62, e), lerp(0.08, -0.03, e) - 0.12 * h); setQ(q, 0, 0, 0, 0, 0, lerp(0.03, -0.05, e), 0, -0.55 * e, lerp(0.1, 0.24, e), 0.15 * e, lerp(-0.1, -0.24, e), 0.32 * e, 0); }
  } else if (name === 'toss') { /* 腰間往前撒：0.1 秒出手，手繼續往上送完 */
    const e = sat(a / 0.1) ** 1.3, g = back((a - 0.1) / 0.16); if (a < 0.1) setA(o, bez(-0.36, -0.42, -0.25, e), bez(0.34, 0.36, 0.62, e), bez(0.02, 0.36, 0.56, e), 0.9 * e, 0, lerp(-0.4, 0.3, e), lerp(-0.06, 0.12, e), 0); else setA(o, lerp(-0.25, -0.38, g), lerp(0.62, 0.86, g), lerp(0.56, 0.5, g), lerp(0.9, 0.35, g), 0, lerp(0.3, 0.42, g), lerp(0.12, 0.06, g), 0.03 * g);
    setQ(q, 0, 0, 0, 0, 0, 0, 0, -0.35 * e, 0.06, 0.35 * e, -0.06, 0.06 * e, 0);
  } else if (name === 'bowl') { /* 下手拋：往後擺到 0.11 秒，0.22 秒在前方出手，手順勢往上送；左腳在前微蹲、右腳往後抬 */
    const w = smooth(0, 0.11, a), e = sat((a - 0.11) / 0.11) ** 1.35, g = smooth(0.22, 0.46, a);
    if (a < 0.11) setA(o, lerp(A0[0], -0.36, w), lerp(A0[1], 0.4, w), lerp(A0[2], -0.42, w), -0.8 * w, 0, -0.45 * w, 0.16 * w, 0); else if (a < 0.22) setA(o, bez(-0.36, -0.36, -0.27, e), bez(0.4, 0.02, 0.46, e), bez(-0.42, 0.1, 0.56, e), lerp(-0.8, 0.8, e), 0, lerp(-0.45, 0.25, e), lerp(0.16, 0.3, e), -0.05 * e); else setA(o, lerp(-0.27, -0.26, g), lerp(0.46, 0.98, g), lerp(0.56, 0.44, g), lerp(0.8, 0.1, g), 0, lerp(0.25, 0.35, g), lerp(0.3, 0.1, g), -0.05);
    setQ(q, 0, 0, 0, 0, -0.1 * e, -0.05 * w, 0.06 * e, -0.42 * w, 0.05, lerp(0.15 * w, 1.15, e), -0.16, 0.12 * w, 0);
  } else { /* 刨地：兩掌輪流往後扒，一秒五下半 */
    const w = a * TAU * 5.5, l = sin(w), rr = sin(w + PI), k = sat(a / 0.08);
    setA(o, lerp(A0[0], -0.14, k), lerp(A0[1], 0.07 + max(0, cos(w + PI)) * 0.2, k), lerp(A0[2], 0.6 + rr * 0.15, k), 1.4, 0, 0, 0, 0); setQ(q, lerp(Q0[0], 0.14, k), lerp(Q0[1], 0.07 + max(0, cos(w)) * 0.2, k), lerp(Q0[2], 0.6 + l * 0.15, k), 1, 0, 0, 0, 0, 0, 0, 0, 0, 0);
  }
}
// 趴低：屁股翹高、頭貼地，腳掌還踩在地上。k 是趴下的程度，nose 1＝鼻子貼地、0＝抬起來一點（刨地時手要有地方動）
function crouchG(G, k, nose, st) { const rx = lerp(0.78, 1.0, nose), bx = lerp(0.3, 0.42, nose), h = rx + bx; mixG(G, k, RX, rx); mixG(G, k, BX, bx); mixG(G, k, BY, 0); mixG(G, k, BZ, 0); mixG(G, k, RZ, 0); mixG(G, k, X, 0); mixG(G, k, Y, 0.33 * cos(rx) - 0.33 + 0.012); mixG(G, k, Z, -0.02); mixG(G, k, HU, 0); mixG(G, k, HX, lerp(0.5, 0.72, nose) - h); mixG(G, k, LLX, -rx - st * 0.55); mixG(G, k, LRX, -rx + st * 0.55); mixG(G, k, LLZ, 0.14); mixG(G, k, LRZ, -0.14); mixG(G, k, ALX, -h + 0.1 + st * 0.4); mixG(G, k, ARX, -h + 0.1 - st * 0.4); mixG(G, k, ALZ, 0.2); mixG(G, k, ARZ, -0.2); mixG(G, k, FLX, 0); mixG(G, k, FRX, 0); mixG(G, k, FLZ, 0); mixG(G, k, FRZ, 0); mixG(G, k, TX, 0.55); mixG(G, k, SY, 0); mixG(G, k, SX, 0); mixG(G, k, SZ, 0); }

export class Pet {
  constructor(kind = 'corgi', o = {}) {
    const d = (this.d = design(kind)); this.kind = kind; this.seed = o.seed ?? 1; this.foot = false; this.t = (this.seed * 1.37) % 40;
    const g = (this.g = new T.Group()); this.sq = new T.Group(); this.spin = new T.Group(); g.add(this.sq); this.sq.add(this.spin); this.mid = 0.52; this.spin.position.y = this.mid; // sq 負責壓扁拉長（以腳底為準），spin 負責整隻翻滾（以身體中心為準）
    this.u = { uScarf: { value: new T.Color(o.color || '#ff4d4d') }, uRain: { value: 0 }, uFlash: { value: 0 }, uBlink: { value: 0 }, uPuff: { value: 0 }, uWet: { value: 0 }, uHot: { value: 0 } }; this.mat = petMat(this.u);
    this.bones = NAMES.map(() => new T.Bone()); this.rest = NAMES.map((n, i) => { const p = n === 'hip' ? -1 : parentOf(n), r = d.rest[i].clone(); return p < 0 ? r : r.sub(d.rest[p]); });
    NAMES.forEach((n, i) => { const b = this.bones[i]; b.position.copy(this.rest[i]); if (i) this.bones[parentOf(n)].add(b); }); const holder = (this.holder = new T.Group()); holder.position.y = -this.mid; this.spin.add(holder); holder.add(this.bones[0]); g.updateMatrixWorld(true); this.skel = new T.Skeleton(this.bones);
    this.m = {}; const id = new T.Matrix4(); for (const k in d.geo) { const m = (this.m[k] = new T.SkinnedMesh(d.geo[k], this.mat)); m.name = kind + ':' + k; m.castShadow = k === 'main'; m.receiveShadow = true; m.frustumCulled = false; m.visible = k === 'main'; holder.add(m); m.bind(this.skel, id); }
    this.P = new Float32Array(NC); this.G = new Float32Array(NC); this.s = new Float32Array(SPK.length); this.v = new Float32Array(SPK.length); this.st = new Float32Array(SPK.length);
    this.ph = this.seed * 2.1; this.sp = 0; this.kk = 14; this.key = ''; this.roll = 0; this.tw = 0; this.face = 'idle'; this.fk = 1; this.blinkT = 1 + ((this.seed * 0.73) % 2.4); this.lid = 1; this.twitch = 2 + ((this.seed * 1.9) % 3); this.wasAir = false; this.lastVy = 0; this.px = this.pz = this.py = 0; this.vx = this.vy = this.vz = 0; this.ready = false; this.moodT = 0; this.mood = null; this.dz = 0; this.lookY = 0; this.flew = false; this.act = null; this.aT = 0; this.aw = 0; this.hw = 0; this.ww = 0; this.flT = 9; this.creamed = false; this.A = new Float32Array(8); this.AG = new Float32Array(8); this.A0 = new Float32Array(8); this.Q = new Float32Array(13); this.QG = new Float32Array(13); this.Q0 = new Float32Array(13); this.Q[0] = 0.42; this.Q[1] = 0.55; this.Q[2] = 0.2; this.lw = 0; this.a5 = false; this.stw = 0; this.stP = 0; this.trw = 0; this.wy = 0; setA(this.A, -0.42, 0.55, 0.2, 0, 0.1, 0, 0, 0); this.setFace('idle');
    this.pose(NONE, 0.0001);
  }
  // 換衣服：'matsuri' 祭典（玩家色法被＋白鉢巻）｜'fete' 法國小鎮（藍白條紋衫＋領巾）｜'garcon' 咖啡廳服務生｜null 平常
  wear(o = null) { this.fest = OUTFIT[o]?.[0][this.kind] || null; this.m.main.geometry = this.fest ? outfitGeo(this.d, this.kind, o) : this.d.geo.main; return this; }
  setColor(hex) { this.u.uScarf.value.set(hex); return this; }
  setFace(f) {
    if (f === this.face && this.ready) return; this.face = f; this.fk = 0; const e = EYES[f], mo = MOUTH[f], m = this.m, b = this.bones, jaw = !m.mouths;
    for (const k of ['happy', 'dizzy', 'wide']) if (m[k]) m[k].visible = e === k; this.eyeOn = e === 'n'; if (m.brow) m.brow.visible = f === 'effort' || f === 'sad' || f === 'shock';
    if (!jaw) { m.open.visible = mo === 'mOpen'; m.mouths.visible = mo === 'mTight' || mo === 'mSad' || mo === 'mOh'; for (const k of ['mTight', 'mSad', 'mOh']) b[B[k]].scale.setScalar(k === mo ? 1 : 1e-4); } b[B.mIdle].scale.setScalar(mo === 'mIdle' ? 1 : 1e-4);
    this.jawT = f === 'happy' ? 0.72 : f === 'spicy' ? 0.85 : f === 'smile' ? 0.45 : f === 'shock' ? 0.6 : f === 'dizzy' ? 0.2 : f === 'sad' ? 0.06 : 0;
  }
  pose(s = NONE, dt = 0.016) {
    dt = clamp(dt, 1e-4, 0.1); const G = this.G, P = this.P, F = this.d.feel, t = (this.t += dt), S = this.s, SV = this.v, ST = this.st, b = this.bones, stun = s.stun || null, st = s.stunT ?? (stun === this.stun0 ? (this.stT = (this.stT || 0) + dt) : (this.stT = 0)), dash = s.dash || 0, air = !!s.air, mood = stun ? null : s.mood || null, sz = s.scale ?? 1;
    this.stun0 = stun; if (mood !== this.mood) { this.mood = mood; this.moodT = 0; } const mt = (this.moodT += dt), x = s.x || 0, y = s.y || 0, z = s.z || 0, yaw = s.yaw || 0; this.g.position.set(x, y, z); this.g.rotation.y = yaw;
    // 自己量速度（給耳朵尾巴的慣性用）；瞬間移動不算
    let ax = 0, az = 0, ay = 0; if (this.ready) { const vx = (x - this.px) / dt, vz = (z - this.pz) / dt, vy = (y - this.py) / dt; if (vx * vx + vz * vz + vy * vy < 900) { const e = 1 - Math.exp(-18 * dt), ox = this.vx, oy = this.vy, oz = this.vz; this.vx += (vx - ox) * e; this.vz += (vz - oz) * e; this.vy += (vy - oy) * e; ax = (this.vx - ox) / dt; az = (this.vz - oz) / dt; ay = (this.vy - oy) / dt; } else this.vx = this.vy = this.vz = 0; } this.px = x; this.py = y; this.pz = z;
    const cy = cos(yaw), sy = sin(yaw), aF = clamp(ax * sy + az * cy, -60, 60), aS = clamp(ax * cy - az * sy, -60, 60); ay = clamp(ay, -60, 60);
    let sp = s.speed || 0; if (!this.ready) this.sp = sp; this.sp = damp(this.sp, sp, 14, dt); const snf = stun ? 0 : sat(s.sniff || 0), seat = stun === 'tumble' ? 0 : sat(s.sit || 0), wind = seat * this.sp, le = clamp(s.lean || 0, -1, 1), wet = sat(s.wet || 0); sp = air || stun ? 0 : this.sp * (1 - seat); const run = smooth(0.04, 0.4, sp), rk = min(sp, 1.4), snk = stun ? 0 : sat(s.sneak || 0) * (1 - seat), fz = stun ? 0 : sat(s.freeze || 0);
    G.fill(0); let kk = 12, face = 'idle', wagK = 1, starOn = 0; this.foot = false; for (let i = 0; i < ST.length; i++) ST[i] = 0;
    const br = sin(t * 2.3), n1 = noise(t * 0.45 + this.seed), n2 = noise(t * 0.32 + 7 + this.seed);
    // 站著：呼吸、重心左右移、東張西望
    G[SY] = br * 0.014; G[SX] = G[SZ] = -br * 0.008; G[HU] = br * 0.006; G[HX] = -0.03 + n1 * 0.05; G[HY] = n2 * 0.34; G[HZ] = n1 * 0.06; G[BZ] = sin(t * 1.15) * 0.025; G[X] = sin(t * 1.15) * 0.012; G[ALZ] = F.arm + br * 0.03; G[ARZ] = -F.arm - br * 0.03; G[ALX] = G[ARX] = -0.08; G[FLZ] = -0.12; G[FRZ] = 0.12; G[FLX] = G[FRX] = -0.15; G[LLZ] = 0.04; G[LRZ] = -0.04; G[TW] = F.wag[0];
    if (run > 0) { // 跑
      const p0 = this.ph; this.ph += dt * TAU * (1.35 + 1.65 * rk) * (1 - 0.42 * snk) * (1 - fz) * (s.tray ? 1.3 : 1); if (Math.floor(this.ph / PI) !== Math.floor(p0 / PI) && sp > 0.12) this.foot = true;
      const q = this.ph, sn = sin(q), cs = cos(q), a = run * (0.55 + 0.45 * min(rk, 1.2)), up = abs(sn); kk = lerp(12, 42, run);
      mixG(G, run, Y, (up * 0.095 * F.hop + 0.01) * a); mixG(G, run, X, -cs * F.wad * 0.35 * a); mixG(G, run, RZ, cs * F.wad * a); mixG(G, run, RX, (0.13 + 0.17 * rk) * run); mixG(G, run, BY, cs * 0.2 * a); mixG(G, run, BX, 0.05 * a); mixG(G, run, BZ, 0); mixG(G, run, SY, (up - 0.45) * 0.1 * a); mixG(G, run, SX, -(up - 0.45) * 0.055 * a); mixG(G, run, SZ, -(up - 0.45) * 0.055 * a);
      mixG(G, run, HX, -0.1 - 0.13 * rk + (1 - up) * 0.09 * a); mixG(G, run, HY, -cs * 0.1 * a); mixG(G, run, HZ, -cs * F.wad * 0.6 * a); mixG(G, run, HU, -(1 - up) * 0.012 * a);
      // cs = 1：左腳在前。抬起來的那隻往前收，踩地的那隻往後蹬
      mixG(G, run, LLX, -cs * 1.02 * a + 0.05); mixG(G, run, LRX, cs * 1.02 * a + 0.05); mixG(G, run, LLY, max(0, -sn) * 0.075 * a); mixG(G, run, LRY, max(0, sn) * 0.075 * a); mixG(G, run, LLZ, 0.03); mixG(G, run, LRZ, -0.03);
      const as = F.swing ?? 1; mixG(G, run, ALX, cs * 1.15 * a * as - 0.1); mixG(G, run, ARX, -cs * 1.15 * a * as - 0.1); mixG(G, run, ALZ, F.arm + 0.2 * a + (F.runArm || 0) * a); mixG(G, run, ARZ, -F.arm - 0.2 * a - (F.runArm || 0) * a); mixG(G, run, FLX, -0.75 * a * as); mixG(G, run, FRX, -0.75 * a * as); mixG(G, run, FLZ, -0.1); mixG(G, run, FRZ, 0.1);
      wagK = lerp(1, 0.55, run); if (sp > 1.08) face = 'effort';
    }
    if (snk > 0 && !air) { // 躡手躡腳：踮腳、彎腰、兩手縮在胸前，一步一步抬很高
      const q = this.ph, sn = sin(q), cs = cos(q), w = snk, a = max(run, 0.12); kk = lerp(kk, 24, w); mixG(G, w, Y, 0.035 + abs(sn) * 0.035 * a); mixG(G, w, SY, -0.05 - abs(cs) * 0.03 * a); mixG(G, w, SX, 0.02); mixG(G, w, SZ, 0.02); mixG(G, w, X, -cs * 0.02 * a); mixG(G, w, RX, 0.13); mixG(G, w, RZ, cs * 0.09 * a); mixG(G, w, BX, 0.22); mixG(G, w, BY, cs * 0.14 * a); mixG(G, w, BZ, 0);
      mixG(G, w, HX, -0.3 + abs(cs) * 0.06); mixG(G, w, HY, run > 0.1 ? cs * 0.12 : sin(t * 1.7) * 0.4); mixG(G, w, HZ, -cs * 0.1 * a); mixG(G, w, HU, -0.012);
      mixG(G, w, LLX, 0.14 - cs * 0.55 * a - max(0, -sn) * 0.75 * a); mixG(G, w, LRX, 0.14 + cs * 0.55 * a - max(0, sn) * 0.75 * a); mixG(G, w, LLY, max(0, -sn) * 0.1 * a - 0.02); mixG(G, w, LRY, max(0, sn) * 0.1 * a - 0.02); mixG(G, w, LLZ, 0.02); mixG(G, w, LRZ, -0.02);
      const b0 = sn * 0.14 * a; mixG(G, w, ALX, -1.05 + b0); mixG(G, w, ARX, -1.05 - b0); mixG(G, w, ALZ, 0.06); mixG(G, w, ARZ, -0.06); mixG(G, w, FLX, -0.95); mixG(G, w, FRX, -0.95); mixG(G, w, FLZ, -0.45); mixG(G, w, FRZ, 0.45); wagK *= 1 - 0.7 * w; if (w > 0.5 && face !== 'effort') face = 'sneak';
    }
    if (air && !stun && seat < 0.5) { // 空中
      const vy = s.vy ?? this.vy, up = smooth(-1.5, 3, vy), dn = 1 - up, fl = sin(t * 26) * 0.16; kk = 20;
      G[SY] = 0.1 * up - 0.02 * dn; G[SX] = G[SZ] = -0.05 * up + 0.02 * dn; G[RX] = 0.14 * up - 0.06 * dn; G[HX] = -0.2 * up + 0.16 * dn; G[HY] = 0; G[HZ] = 0; G[BZ] = G[X] = 0;
      G[ALZ] = lerp(1.5 + fl, 2.2, up); G[ARZ] = -lerp(1.5 - fl, 2.2, up); G[ALX] = G[ARX] = -0.2; G[FLX] = G[FRX] = -0.2; G[ALS] = G[ARS] = 0.12 * up; G[LLX] = lerp(-1.05, 0.5, up); G[LRX] = lerp(-0.85, 0.15, up); G[LLY] = G[LRY] = 0.055 * dn; G[LLZ] = 0.16; G[LRZ] = -0.16; if (mood !== 'cheer') face = up > 0.5 ? 'smile' : 'idle';
    }
    if (mood && !(run > 0.5 && mood !== 'cheer' && mood !== 'sad' && mood !== 'shock')) switch (mood) {
      case 'cheer': { const w = t * 8.2, h = abs(sin(w)), c = 1 - h; kk = 26; face = 'happy'; if (!air) { G[Y] = h * 0.26; G[SY] = (h - 0.35) * 0.16 - max(0, 0.25 - h) * 0.5; G[SX] = G[SZ] = -G[SY] * 0.5; } G[RX] = 0; G[RZ] = sin(w) * 0.06; G[BX] = -0.08; G[BY] = sin(w * 0.5) * 0.2; G[HX] = -0.16; G[HY] = sin(w * 0.5) * 0.18; G[HZ] = sin(w) * 0.09; G[ALZ] = 2.12 + sin(t * 23) * 0.14; G[ARZ] = -2.12 + sin(t * 23) * 0.14; G[ALX] = G[ARX] = -0.42; G[FLZ] = G[FRZ] = 0; G[FLX] = G[FRX] = 0; G[ALS] = G[ARS] = 0.55; G[LLX] = -0.35 * h; G[LRX] = 0.25 * h; G[LLZ] = 0.1 + 0.18 * h; G[LRZ] = -0.1 - 0.18 * h; G[LLY] = G[LRY] = h * 0.03; wagK = 1.6; if (!air && c > 0.93) this.foot = this.cf ? false : (this.cf = true); else this.cf = false; break; }
      case 'sad': { const sg = Math.pow(max(0, sin(t * 1.5)), 6), sl = 1 - run; kk = run > 0.5 ? kk : 7; face = 'sad'; G[HX] = 0.24 + sg * 0.05; G[HY] = sin(t * 0.8) * 0.13; G[HZ] = 0.07; G[BX] = lerp(0.05, 0.17, sl); G[SY] = -0.035 + sg * 0.045; G[SX] = G[SZ] = 0.012 + sg * 0.015; G[HU] = -0.01 + sg * 0.014; if (sl > 0.5) { G[ALX] = G[ARX] = -0.34; G[ALZ] = 0.12; G[ARZ] = -0.12; G[FLX] = G[FRX] = 0; G[LLX] = G[LRX] = 0.03; } G[EX] = -0.55; G[EZ] = 0.75; G[TX] = -0.8; wagK = 0.1; break; }
      case 'wave': { const w = sin(t * 11); kk = 18; face = 'smile'; G[ALZ] = 2.05 + w * 0.12; G[FLZ] = 0.15 + w * 0.6; G[ALX] = -0.35; G[FLX] = 0; G[ALS] = 0.3; G[BZ] = -0.08; G[HZ] = -0.14 + w * 0.03; G[HX] = -0.07; G[HY] = 0.1; G[Y] = abs(sin(t * 5.5)) * 0.022; wagK = 1.4; break; }
      case 'shock': { const j = 1 - smooth(0, 0.32, mt), sh = sin(t * 55) * 0.012; kk = 30; face = 'shock'; G[Y] = sin(sat(mt / 0.3) * PI) * 0.22; G[SY] = 0.07 + j * 0.08; G[SX] = G[SZ] = -0.035; G[X] = sh; G[BX] = -0.14; G[HX] = -0.1; G[HY] = 0; G[HZ] = sh; G[ALZ] = 1.75; G[ARZ] = -1.75; G[ALX] = G[ARX] = -0.3; G[FLZ] = 0.55; G[FRZ] = -0.55; G[FLX] = G[FRX] = 0; G[LLZ] = 0.22; G[LRZ] = -0.22; G[EX] = 0.12; G[TX] = 0.5; wagK = 0; break; }
      case 'proud': { const w = sin(t * 3.1); kk = 14; face = 'proud'; G[BX] = -0.2; G[HX] = -0.1 + w * 0.035; G[HY] = sin(t * 1.3) * 0.22; G[HZ] = 0.05; G[SY] = 0.04 + w * 0.012; G[SX] = 0.02; G[ALZ] = 1.15; G[ARZ] = -1.15; G[ALX] = G[ARX] = 0.12; G[FLZ] = -1.75; G[FRZ] = 1.75; G[FLX] = G[FRX] = -0.15; G[LLZ] = 0.16; G[LRZ] = -0.16; G[BZ] = 0; G[EX] = 0.06; G[TX] = 0.3; break; }
      case 'dance': { const w = t * 6.4, a = sin(w), c = abs(cos(w)), l = sat(a * 1.6), r = sat(-a * 1.6); kk = 26; face = sin(w * 0.25) > -0.2 ? 'happy' : 'smile'; G[X] = a * 0.085; G[Y] = c * 0.05; G[RZ] = -a * 0.13; G[BY] = a * 0.38; G[BZ] = a * 0.1; G[HZ] = a * 0.22; G[HY] = -a * 0.2; G[HX] = -0.06 + c * 0.06; G[SY] = (c - 0.5) * 0.07; G[SX] = G[SZ] = -G[SY] * 0.5; G[ALZ] = lerp(0.65, 2.25, l); G[ARZ] = -lerp(0.65, 2.25, r); G[ALX] = -0.45; G[ARX] = -0.45; G[FLX] = G[FRX] = -0.5; G[ALS] = 0.25 * l; G[ARS] = 0.25 * r; G[LLX] = -0.55 * r; G[LRX] = -0.55 * l; G[LLY] = r * 0.06; G[LRY] = l * 0.06; G[LLZ] = 0.1; G[LRZ] = -0.1; wagK = 1.5; break; }
    }
    if (dash > 0.01 && !stun) { // 衝：整隻拉成砲彈
      const k = sat(dash * 1.6); kk = lerp(kk, 48, k); face = 'effort'; mixG(G, k, RX, 0.82); mixG(G, k, BX, 0.1); mixG(G, k, BY, 0); mixG(G, k, HX, -0.62); mixG(G, k, HY, 0); mixG(G, k, HZ, 0); mixG(G, k, Y, 0.05); mixG(G, k, SZ, 0.3); mixG(G, k, SY, -0.12); mixG(G, k, SX, -0.13); mixG(G, k, ALX, 0.9); mixG(G, k, ARX, 0.9); mixG(G, k, ALZ, 0.42); mixG(G, k, ARZ, -0.42); mixG(G, k, FLX, 0.1); mixG(G, k, FRX, 0.1); mixG(G, k, LLX, 0.75 + sin(t * 60) * 0.22); mixG(G, k, LRX, 0.75 - sin(t * 60) * 0.22); mixG(G, k, EX, -0.7); mixG(G, k, EZ, 0.1); mixG(G, k, TX, -0.3); wagK *= 1 - k;
    }
    // 翻滾與打轉：直接累積角度，停下來時轉到最近的整圈
    let fly = false; if (stun === 'tumble') { if (air || y > 0.06) this.flew = true; fly = air || y > 0.06 || (st < 0.3 && !this.flew); } else this.flew = false;
    if (fly) this.roll -= dt * lerp(13, 8, sat(st * 1.4)); else if (this.roll) { const to = Math.round(this.roll / TAU) * TAU; this.roll = damp(this.roll, to, 13, dt); if (abs(this.roll - to) < 0.002) this.roll = 0; }
    if (stun === 'slip' && st < 0.75 && seat < 0.5) this.tw += dt * 21 * (1 - st / 0.85); else if (this.tw) { const to = Math.ceil(this.tw / TAU - 0.25) * TAU; this.tw = damp(this.tw, to, 8, dt); if (abs(this.tw - to) < 0.002) this.tw = 0; }
    if (stun === 'wash') this.wy += dt * lerp(8.5, 5, sat(st / 1.2)); else if (this.wy) { const to = Math.ceil(this.wy / TAU - 0.3) * TAU; this.wy = damp(this.wy, to, 8, dt); if (abs(this.wy - to) < 0.002) this.wy = 0; } this.sq.rotation.y = this.wy;
    if (stun) {
      face = 'dizzy'; wagK = 0.1;
      if (stun === 'tumble') { if (fly) { const f = sin(st * 30) * 0.3; kk = 26; G[SY] = 0.03; G[ALZ] = 1.8 + f; G[ARZ] = -1.8 + f; G[ALX] = -0.5; G[ARX] = 0.3; G[LLX] = -0.7 + f; G[LRX] = 0.4 + f; G[LLZ] = 0.4; G[LRZ] = -0.4; G[HX] = -0.15; G[HY] = 0; } else { kk = sitG(G, t); starOn = 1; } }
      else if (stun === 'slip') { const k = smooth(0.22, 0.6, st), f = sin(st * 34) * 0.4; if (k < 0.5) { kk = 24; face = 'shock'; G[RX] = -0.42; G[BZ] = f * 0.2; G[RZ] = f * 0.3; G[Y] = 0.09; G[LLX] = -1.0 + f; G[LRX] = -0.2 - f; G[ALZ] = 1.7 + f; G[ARZ] = -1.7 + f; G[ALX] = -0.4; G[ARX] = -0.4; G[HX] = 0.2; G[HY] = 0; } else { kk = sitG(G, t); starOn = st > 0.7 ? 1 : 0; } }
      else if (stun === 'zap') { const j = sin(t * 97), j2 = sin(t * 83 + 1); kk = 60; face = 'shock'; G[X] = j * 0.028; G[Z] = j2 * 0.02; G[Y] = 0.03 + abs(j2) * 0.025; G[RZ] = j2 * 0.05; G[SY] = 0.05 + j * 0.03; G[SX] = G[SZ] = 0.05 - j * 0.02; G[ALZ] = 1.55 + j * 0.16; G[ARZ] = -1.55 + j2 * 0.16; G[ALX] = G[ARX] = 0; G[FLX] = G[FRX] = 0; G[FLZ] = 0.1; G[FRZ] = -0.1; G[LLZ] = 0.36; G[LRZ] = -0.36; G[HX] = -0.12; G[HY] = 0; G[HZ] = j * 0.05; G[EX] = 0.05; G[EZ] = j * 0.2; G[TX] = 0.6; }
      else if (stun === 'flat') { const k = smooth(0.5, 0.62, st), w2 = t * 9; kk = 24; starOn = k; G[HX] = lerp(-1.02, 0.06 + cos(w2) * 0.1, k); G[HY] = 0; G[HZ] = sin(w2) * 0.12 * k; G[Z] = 0; G[ALZ] = lerp(1.5, 0.8, k); G[ARZ] = -G[ALZ]; G[ALX] = G[ARX] = 0; G[FLX] = G[FRX] = 0; G[LLX] = G[LRX] = -0.5 * (1 - k); G[LLZ] = lerp(0.7, 0.16, k); G[LRZ] = -G[LLZ]; G[EZ] = 0.5; }
      else if (stun === 'wash') { /* 被水沖走：仰躺在水面打轉、手腳亂揮 */
        const f = sin(st * 19), f2 = cos(st * 16); kk = 26; face = st % 1.6 > 0.9 ? 'dizzy' : 'shock'; wagK = 0.6; G[RX] = -1.36; G[RZ] = sin(st * 5) * 0.12; G[Y] = -0.13 + sin(st * 6.5) * 0.035; G[X] = G[Z] = 0; G[BX] = 0.12; G[BY] = sin(st * 8) * 0.12; G[BZ] = 0; G[HX] = 0.32 + f2 * 0.05; G[HY] = 0; G[HZ] = sin(st * 5 + 1) * 0.16; G[SY] = 0;
        G[ALZ] = 1.75 + f * 0.7; G[ARZ] = -1.75 + f2 * 0.7; G[ALX] = -0.6 + f2 * 0.5; G[ARX] = -0.6 - f * 0.5; G[FLX] = G[FRX] = -0.25; G[LLX] = -0.6 + f * 0.6; G[LRX] = -0.6 - f * 0.6; G[LLZ] = 0.3; G[LRZ] = -0.3; G[EZ] = 0.5; G[EX] = f * 0.2; }
      else if (stun === 'spicy') { /* 辣到：原地蹦跳、手亂揮、仰頭噴火 */
        const w = st * 11.5, h = abs(sin(w)), a = sin(w), f = sin(st * 31) * 0.3; kk = 32; face = 'spicy'; wagK = 1.5; G[Y] = h * 0.2; G[X] = 0; G[SY] = (h - 0.4) * 0.14; G[SX] = G[SZ] = -G[SY] * 0.5; G[RX] = -0.05; G[RZ] = a * 0.08; G[BX] = -0.1; G[BY] = a * 0.22; G[BZ] = 0; G[HX] = -0.38 + f * 0.08; G[HY] = 0; G[HZ] = a * 0.06;
        G[ALZ] = 1.55 + f; G[ARZ] = -1.55 + f; G[ALX] = -0.55; G[ARX] = -0.55; G[FLX] = G[FRX] = -0.5; G[FLZ] = 0.4; G[FRZ] = -0.4; G[LLX] = a * 0.6; G[LRX] = -a * 0.6; G[LLY] = max(0, a) * 0.07; G[LRY] = max(0, -a) * 0.07; G[LLZ] = 0.16; G[LRZ] = -0.16; G[EX] = 0.05; G[TX] = 0.5; }
      else if (stun === 'shock') { /* 被抓到：嚇得彈起來，落地後僵直 */
        const h = sin(sat(st / 0.34) * PI), k = smooth(0.3, 0.44, st), j = sin(t * 58) * 0.014; kk = 42; face = 'shock'; wagK = 0; G[Y] = h * 0.42; G[X] = j; G[SY] = lerp(0.16, 0.05, k); G[SX] = G[SZ] = lerp(-0.08, -0.03, k); G[RX] = -0.06; G[RZ] = j; G[BX] = -0.12; G[BY] = G[BZ] = 0; G[HX] = -0.1; G[HY] = 0; G[HZ] = j;
        G[ALZ] = lerp(2.2, 1.45, k); G[ARZ] = -G[ALZ]; G[ALX] = G[ARX] = -0.2; G[ALS] = G[ARS] = 0.15; G[FLX] = G[FRX] = 0; G[FLZ] = lerp(0.1, 0.55, k); G[FRZ] = -G[FLZ]; G[LLZ] = lerp(0.42, 0.14, k); G[LRZ] = -G[LLZ]; G[LLX] = G[LRX] = 0; G[EX] = 0.15; G[EZ] = -0.25; G[TX] = 0.8; }
      else if (stun === 'bubble') { /* 關在泡泡裡：慢慢前後左右歪來歪去、手腳划水；大多往後仰，俯視鏡頭才看得到臉 */
        const u = st + this.seed * 0.7, e = smooth(0, 0.35, st), q = u * 8.5, q2 = u * 7.1; kk = 22; face = st % 3.4 > 2.5 ? 'dizzy' : 'shock'; wagK = 0.4;
        G[RX] = e * (-0.13 + sin(u * 1.75) * 0.36); G[RZ] = e * sin(u * 1.25 + 0.9) * 0.48; G[RY] = e * sin(u * 0.85) * 0.4; G[Y] = 0.1 * e + sin(u * 2.3) * 0.025; G[X] = 0; G[SX] = G[SY] = G[SZ] = -0.09 * e;
        G[BX] = 0.1; G[BY] = sin(q2 * 0.5) * 0.16; G[BZ] = 0; G[HX] = -0.12 + sin(u * 1.75 - 0.7) * 0.1; G[HZ] = -sin(u * 1.25 + 0.4) * 0.14; G[HY] = sin(u * 1.1) * 0.2;
        G[ALZ] = 1.25 + sin(q2) * 0.6; G[ARZ] = -1.25 - sin(q2 + 2.2) * 0.6; G[ALX] = -0.35 + cos(q2) * 0.65; G[ARX] = -0.35 + cos(q2 + 2.2) * 0.65; G[FLX] = G[FRX] = -0.3; G[FLZ] = G[FRZ] = 0;
        G[LLX] = -0.3 + sin(q) * 0.75; G[LRX] = -0.3 - sin(q) * 0.75; G[LLZ] = 0.24; G[LRZ] = -0.24; G[EX] = -(F.curl ?? 0.5) + sin(u * 2.1) * 0.2; G[EZ] = 0.8 + sin(u * 1.6 + 1) * 0.2; G[TX] = (F.tuck || 0) + sin(u * 1.9) * 0.25; }
      else { kk = 12; const w2 = t * 3.6; starOn = 1; G[RZ] = sin(w2) * 0.13; G[RX] = cos(w2) * 0.09; G[X] = sin(w2) * 0.04; G[HX] = 0.1 + cos(w2 + 0.8) * 0.16; G[HZ] = sin(w2 + 0.8) * 0.2; G[HY] = 0; G[ALZ] = 0.55 + sin(w2) * 0.25; G[ARZ] = -0.55 + sin(w2) * 0.25; G[LLX] = sin(w2) * 0.2; G[LRX] = -sin(w2) * 0.2; G[EZ] = 0.4; }
    }
    // ── 第二輪：坐車、傾斜、濕答答、拿東西、右手動作 ──
    if (seat > 0) { seatG(G, seat, min(this.sp, 1.6)); if (!stun && !mood) { kk = 16; mixG(G, seat, BX, 0.13); mixG(G, seat, HX, -0.1 + n1 * 0.03); mixG(G, seat, HY, n2 * 0.12 - le * 0.22); if (this.sp > 1.15) face = 'effort'; } wagK *= 1 - 0.5 * seat; }
    if (le && !stun) { G[BZ] += le * lerp(0.2, 0.26, seat); G[HZ] += le * lerp(-0.06, 0.1, seat); G[RZ] += le * 0.12; G[X] -= le * 0.062; } // 正的往毛孩自己的右邊（面向 +Z 時是 −X）；腳底不動
    let shake = 0; if (wet > 0) { G[EX] -= 0.4 * wet; G[EZ] += 0.75 * wet; G[TX] -= 0.75 * wet; wagK *= 1 - 0.7 * wet; if (!stun) { const c = (t + this.seed * 0.37) % 1.7; shake = c < 0.42 ? wet * sin((c / 0.42) * PI) * sin(c * 62) : 0; } }
    const hold = !!s.hold && !stun; this.hw = damp(this.hw, hold ? 1 : 0, 16, dt); if (hold) { G[ARX] = -0.5; G[ARZ] = -1.0; G[ARS] = 0.1; G[FRX] = -1.15; G[FRZ] = 0; G[BY] *= 0.4; G[RZ] *= 0.6; }
    // ── 第五輪：聞地面、端托盤、捲棉花糖 ──
    if (snf > 0 && seat < 0.5 && !air) { const st = run * cos(this.ph) * 0.8; kk = lerp(kk, 20, snf); crouchG(G, snf, 1, st); G[HX] += snf * sin(t * 13) * 0.045; G[HY] = lerp(G[HY], sin(t * 2.3) * 0.38, snf); G[HZ] = lerp(G[HZ], 0, snf); G[RZ] += snf * sin(t * 9) * 0.05; G[EX] -= 0.12 * snf; G[TW] = max(G[TW], 0.55 * snf); wagK = lerp(wagK, 1.6, snf); }
    const tr = (this.trw = damp(this.trw, s.tray && !stun ? 1 : 0, 14, dt)); if (tr > 0.004) { /* 上半身穩、下半身快步；左手收在背後 */ G[Y] *= 1 - 0.7 * tr; G[X] *= 1 - 0.8 * tr; G[RZ] *= 1 - 0.75 * tr; G[RX] *= 1 - 0.6 * tr; mixG(G, tr, BX, -0.05); G[BY] *= 1 - 0.8 * tr; G[BZ] *= 1 - 0.5 * tr; G[SY] *= 1 - 0.6 * tr; G[HX] = lerp(G[HX], -0.06, tr); G[HZ] *= 1 - 0.7 * tr; G[LLX] *= 1 - 0.2 * tr; G[LRX] *= 1 - 0.2 * tr; if (!s.act) { mixG(G, tr, ALX, 0.75); mixG(G, tr, ALZ, 0.12); mixG(G, tr, FLX, 0.5); mixG(G, tr, FLZ, -0.7); } }
    const stw = (this.stw = damp(this.stw, stun || s.act ? 0 : sat(s.stir || 0), 14, dt)); if (stw > 0.004) { this.stP += dt * TAU * (s.stirV || 0); const c = cos(this.stP), n = sin(this.stP); mixG(G, stw, BX, 0.13 - n * 0.05); mixG(G, stw, BY, c * 0.14); mixG(G, stw, BZ, -c * 0.05); mixG(G, stw, X, c * 0.012); mixG(G, stw, HX, 0.1); mixG(G, stw, HY, c * 0.12); mixG(G, stw, HZ, 0); mixG(G, stw, RX, 0.02); kk = max(kk, 26); }
    const act = stun ? null : s.act || null, A = this.A, AG = this.AG; if (act) { const pt = this.aT; this.aT = s.actT ?? (act === this.act ? this.aT + dt : 0); const n5 = !!ACT5[act], Q = this.Q, QG = this.QG; if (n5) { if (act !== this.act || this.aT < pt - 1e-6) { this.A0.set(A); if (this.aw > 0 && this.two && !this.a5) { Q[0] = -A[0]; Q[1] = A[1]; Q[2] = A[2]; } else if (this.lw < 0.02) { Q[0] = 0.42; Q[1] = 0.55; Q[2] = 0.2; } this.Q0.set(Q); } act5(act, this.aT, this.A0, this.Q0, AG, QG); if (act === 'dig') { crouchG(G, 1, 0, 0); G[Y] += abs(sin(this.aT * TAU * 5.5)) * 0.018; G[RZ] = sin(this.aT * TAU * 5.5) * 0.07; wagK = 1.6; } } else actTo(act, this.aT, t, AG); this.a5 = n5; const e = 1 - Math.exp((act === 'shoot' ? -80 : -170) * dt); for (let i = 0; i < 8; i++) A[i] += (AG[i] - A[i]) * e; kk = max(kk, 48); if (face === 'idle' || face === 'sneak') face = act === 'grab' ? 'smile' : act === 'launch' && this.aT > 0.16 ? 'happy' : 'effort'; G[BY] = A[5]; G[BX] += A[6]; G[HY] = -A[5] * 0.8; G[HX] -= A[6] * 0.45; G[SY] += A[7]; G[SX] -= A[7] * 0.5; G[SZ] -= A[7] * 0.5; if (act !== 'shoot' && seat < 0.5 && act !== 'dig') { G[ALX] = 0.5 * A[5]; G[ALZ] = 0.75; } if (n5) { const e5 = 1 - Math.exp(-170 * dt); for (let i = 0; i < 13; i++) Q[i] += (QG[i] - Q[i]) * e5; if (act !== 'dig') { const k = seat < 0.5 ? 1 : 0, rs = 1 - run; G[RZ] = Q[4]; G[X] = -0.52 * sin(Q[4]) * k; G[Y] = G[Y] * run + Q[5]; G[HZ] = Q[6]; G[RX] += Q[11] * k; if (k) { mixG(G, rs, LLX, Q[7] - Q[11]); mixG(G, rs, LLZ, Q[8] - Q[4] * 0.6); mixG(G, rs, LRX, Q[9] - Q[11]); mixG(G, rs, LRZ, Q[10] - Q[4] * 0.6); } } if (act === 'bonL' || act === 'bonR' || act === 'bonUp' || act === 'clap') face = this.aT > 0.1 ? 'happy' : 'smile'; else if (act === 'dig') face = 'effort'; else if (act === 'toss' && this.aT > 0.1) face = 'smile'; } } this.lw = damp(this.lw, act && ACT5[act] && this.QG[3] > 0.5 ? 1 : 0, act ? 48 : 11, dt); const two = act === 'grab' || act === 'launch'; if (act) this.two = two; this.act = act; this.aw = damp(this.aw, act ? 1 : 0, act ? 48 : 11, dt); if (!act && this.aw < 0.02) { this.aw = 0; setA(A, -0.42, 0.55, 0.2, 0, 0.1, 0, 0, 0); }
    if (stun === 'flat') this.flT = st; else if (this.flT < 9) this.flT = this.flT > 1.5 ? 9 : max(this.flT, 0.55) + dt; const ft = this.flT, flat = ft >= 1.5 ? 0 : ft < 0.55 ? smooth(0, 0.05, ft) : Math.exp((0.55 - ft) * 6.5) * cos((ft - 0.55) * 21), fk = flat > 0 ? flat : flat * 0.42;
    // 轉頭看目標
    let ly = 0; if (s.look && !stun && dash < 0.1) { let a = Math.atan2(s.look.x - x, s.look.z - z) - yaw; a -= Math.round(a / TAU) * TAU; ly = clamp(a, -0.95, 0.95) * (abs(a) > 2.5 ? 0.3 : 1); G[HY] = G[HY] * 0.25; } this.lookY = damp(this.lookY, ly, 9, dt);
    // 起跳、落地
    if (this.wasAir && !air && this.ready) { SV[8] -= clamp(abs(this.lastVy), 2, 9) * 0.62; if (!stun || stun === 'tumble') this.foot = true; } if (!this.wasAir && air && this.ready) SV[8] += 1.6; this.wasAir = air; if (air) this.lastVy = s.vy ?? this.vy;
    // 換狀態時先慢後快，過場才不會用跳的
    const key = (stun || '') + (mood || '') + (dash > 0.05 ? 'd' : '') + (air ? 'a' : '') + (run > 0.5 ? 'r' : '') + (seat > 0.5 ? 's' : ''); if (key !== this.key) { const was = !stun && this.key.startsWith('bubble'); this.key = key; if (dash < 0.05 && stun !== 'zap') this.kk = min(this.kk, was ? 6 : 15); } this.kk = damp(this.kk, kk, kk > this.kk ? 7 : 20, dt); if (fz > 0.3) { face = 'freeze'; this.foot = false; } /* 木頭人：姿勢停在這一刻，只剩發抖 */ if (!this.ready) { P.set(G); this.ready = true; } else { const e = (1 - Math.exp(-this.kk * dt)) * (1 - fz); for (let i = 0; i < NC; i++) P[i] += (G[i] - P[i]) * e; }
    // ── 彈簧：耳朵、尾巴、巾角、翹毛、壓扁 ──
    this.twitch -= dt; if (this.twitch < 0) { this.twitch = 1.8 + (abs(sin(t * 12.9)) * 3.4); SV[sin(t * 7.7) > 0 ? 1 : 2] += 7 * F.ear; }
    const bob = run > 0 ? sin(this.ph * 2) * run * min(rk, 1.2) : 0, wg = sin(t * F.wag[1] * (0.6 + 0.4 * wagK)) * P[TW] * wagK, drag = run * (0.3 + 0.35 * rk) + dash * 0.5 + wind * 0.5 * min(1, 0.5 / F.ear), vyk = clamp((air ? s.vy ?? this.vy : 0) * 0.07, -0.55, 0.55);
    const push = ay * 0.35; ST[0] = P[EX] - drag * F.ear - vyk * F.ear; ST[1] = ST[2] = 0; ST[9] = P[EZ] * F.ear; ST[3] = P[TX] + (F.tailUp ?? 0.25) * drag - vyk * 1.1; ST[4] = wg; ST[5] = 0; ST[10] = 0; ST[6] = drag * 1.15 - vyk * 1.4 + noise(t * 3) * 0.05 + run * 0.12 * sin(t * 17); ST[7] = -drag * 0.7 - vyk; ST[8] = 0; if (wind > 0) { const f = wind * noise(t * 7 + this.seed) * 0.16; ST[0] += f * F.ear; ST[3] += f; ST[6] += f * 2; } ST[4] += le * 0.35; if (stun === 'bubble') { ST[6] = 0.5 + sin(st * 2.6) * 0.3; ST[5] = sin(st * 2.2) * 0.4; ST[7] = sin(st * 2.4) * 0.3; }
    const N = Math.ceil(dt / 0.009), h = dt / N; for (let q = 0; q < N; q++) {
      const v0 = SV[0], v4 = SV[4], v3 = SV[3];
      SV[0] += (-aF * 0.9 + bob * 22 - push) * F.ear * h; SV[1] += (-aF * 1.1 + bob * 34 - push) * F.ear * h; SV[2] += (-aF * 1.1 + bob * 34 - push) * F.ear * h; SV[3] += (aF * 0.7 - bob * 20 - ay * 0.5) * h; SV[4] += aS * 0.8 * h; SV[5] += aS * 1.1 * h; SV[6] += (aF * 1.0 + bob * 30 - ay * 0.6) * h; SV[7] += (-aF * 1.2 + bob * 40 - push * 2) * h; SV[9] += (bob * 14 - ay * 0.4) * F.ear * h;
      for (let i = 0; i < SPK.length; i++) { SV[i] += ((ST[i] - S[i]) * SPK[i] - SV[i] * SPC[i]) * h; S[i] = clamp(S[i] + SV[i] * h, -1.7, 1.7); }
      SV[1] -= (SV[0] - v0) * 0.55; SV[2] -= (SV[0] - v0) * 0.5; SV[5] -= (SV[4] - v4) * 0.7; SV[10] -= (SV[3] - v3) * 0.6; // 尖端會慢半拍
    }
    // ── 套到骨頭 ──
    const sq = S[8], roll = this.roll, lift = (1 - cos(roll)) * 0.13, spy = 1 + P[SY] + sq, spx = 1 + P[SX] - sq * 0.5, spz = 1 + P[SZ] - sq * 0.5, fw = 1 + 0.52 * fk; this.sq.scale.set(spx * sz * fw, spy * sz * (1 - 0.8 * fk), spz * sz * fw); this.sq.position.set(P[X] * sz, (P[Y] + lift + (fz ? sin(t * 61) * 0.004 * fz : 0) + (wind ? sin(t * 47) * 0.0045 * wind : 0)) * sz, P[Z] * sz); this.spin.rotation.set(P[RX] + roll, P[RY] + this.tw + shake * 0.16, P[RZ] + (fz ? sin(t * 53) * 0.013 * fz : 0) + (ft > 0.55 && ft < 1.5 ? Math.exp((0.55 - ft) * 4) * sin((ft - 0.55) * 15) * 0.2 : 0));
    rot(b, B.body, P[BX], P[BY], P[BZ]); rot(b, B.head, P[HX], P[HY] + this.lookY - shake * 0.35, P[HZ] + shake * 0.22); b[B.head].position.y = this.rest[B.head].y + P[HU];
    rot(b, B.armL, P[ALX], 0, P[ALZ]); rot(b, B.foreL, P[FLX], 0, P[FLZ]); rot(b, B.armR, P[ARX], 0, P[ARZ]); rot(b, B.foreR, P[FRX], 0, P[FRZ]); b[B.armL].scale.y = 1 + P[ALS]; b[B.armR].scale.y = 1 + P[ARS]; b[B.foreL].scale.y = b[B.foreR].scale.y = 1;
    const ww = (this.ww = damp(this.ww, stun || (mood && mood !== 'sad') ? 0 : seat, 16, dt)), aw = this.aw, lw = this.lw; if (ww > 0.004 || aw > 0 || tr > 0.004 || stw > 0.004 || lw > 0.004) { // 手去握方向盤、揮武器：目標點先換算到身體骨頭的座標
      this.sq.updateMatrix(); this.spin.updateMatrix(); this.holder.updateMatrix(); b[B.hip].updateMatrix(); b[B.body].updateMatrix(); mA.multiplyMatrices(this.sq.matrix, this.spin.matrix).multiply(this.holder.matrix).multiply(b[B.hip].matrix).multiply(b[B.body].matrix).invert();
      if (ww > 0.004) { const c = cos(le * 0.4) * 0.17, n = sin(le * 0.4) * 0.17; reach(this, 1, vA.set(c, 0.58 + n, 0.36).multiplyScalar(sz).applyMatrix4(mA), ww); reach(this, -1, vA.set(-c, 0.58 - n, 0.36).multiplyScalar(sz).applyMatrix4(mA), ww * (1 - aw)); }
      if (stw > 0.004) { reach(this, -1, vA.set(-0.06 + cos(this.stP) * 0.12, 0.64, 0.52 - sin(this.stP) * 0.12).multiplyScalar(sz).applyMatrix4(mA), stw, 4.6); reach(this, 1, vA.set(0.3, 0.46, 0.36).multiplyScalar(sz).applyMatrix4(mA), stw, 4.6); }
      if (tr > 0.004) reach(this, -1, vA.set(-0.6, 0.98, 0.34).multiplyScalar(sz).applyMatrix4(mA), tr, 4.8);
      if (lw > 0.004) reach(this, 1, vA.set(this.Q[0], this.Q[1], this.Q[2]).multiplyScalar(sz).applyMatrix4(mA), lw, 6.6);
      if (aw > 0 && this.two) reach(this, 1, vA.set(-A[0], A[1] - 0.088 * seat, A[2]).multiplyScalar(sz).applyMatrix4(mA), aw);
      if (aw > 0) reach(this, -1, vA.set(A[0], A[1] - 0.088 * seat, A[2]).multiplyScalar(sz).applyMatrix4(mA), aw, this.a5 ? 6.6 : 3.2);
      if (lw > 0.004 && this.Q[12]) { b[B.foreL].rotation.z += this.Q[12] * lw; b[B.foreR].rotation.z -= this.Q[12] * lw; }
    }
    rot(b, B.legL, P[LLX], 0, P[LLZ]); rot(b, B.legR, P[LRX], 0, P[LRZ]); b[B.legL].position.y = this.rest[B.legL].y + P[LLY]; b[B.legR].position.y = this.rest[B.legR].y + P[LRY];
    const e2 = F.tip ?? 0.6; rot(b, B.earL, S[0], 0, -S[9]); rot(b, B.earR, S[0], 0, S[9]); rot(b, B.earL2, S[0] * e2 + S[1] * 0.6, 0, -S[9] * e2); rot(b, B.earR2, S[0] * e2 + S[2] * 0.6, 0, S[9] * e2);
    const tl = F.lag ?? 0, sl = sin(t * F.wag[1] * 0.8 - 1.3) * P[TW] * wagK * tl, sl2 = sin(t * F.wag[1] * 0.8 - 2.5) * P[TW] * wagK * tl; rot(b, B.tail, -S[3], S[4] * 0.5, S[4]); rot(b, B.tail2, -S[3] * 0.4 - S[10] * 0.4, 0, S[5] * 0.6 + sl); rot(b, B.tail3, -S[10] * 0.5, 0, S[5] * 0.7 + sl2); rot(b, B.knot, S[6], 0, S[4] * 0.15 + S[5] * 0.3); rot(b, B.tuft, S[7], 0, S[5] * 0.4); { const ft2 = this.fest?.tail, tb = b[B.tail]; tb.position.y = this.rest[B.tail].y + (F.seatTail ?? 0.1) * seat + (ft2 ? ft2[0] : 0); tb.position.z = this.rest[B.tail].z - (ft2 ? ft2[1] : 0); tb.position.x = this.rest[B.tail].x + (ft2?.[3] || 0); tb.scale.setScalar(ft2?.[4] || 1); if (ft2) tb.rotation.z += ft2[2]; }
    // ── 臉 ──
    const cr = sat(s.face || 0), cm = cr > 0.02; if (cm !== this.creamed) { this.creamed = cm; this.face = ''; } this.setFace(face); if (cm) { const m = this.m, c = b[B.cream], k = lerp(0.42, 1, cr); if (m.happy) m.happy.visible = m.dizzy.visible = m.wide.visible = m.brow.visible = false; this.eyeOn = true; c.scale.set(k, k, k); c.position.copy(this.rest[B.cream]); c.position.y -= (1 - cr) * 0.05; } this.m.cream.visible = cm; // 有奶油時只留原本的眼睛，三角形才不會超過
    this.fk = min(1, this.fk + dt * 9); const pop = 0.55 + 0.45 * this.fk + 0.25 * sin(this.fk * PI); this.blinkT -= dt; if (this.blinkT < 0) { if (this.blinkT < -0.13) this.blinkT = (sin(t * 3.7) > 0.55 ? 0.12 : 1.5 + abs(sin(t * 5.1)) * 2.8); } const shut = this.blinkT < 0 && (face === 'idle' || face === 'smile') && !cm ? 1 : 0; this.lid = damp(this.lid, shut ? 0.08 : 1, 45, dt);
    const sad = face === 'sad', eff = face === 'effort', el = b[B.eyeL], er = b[B.eyeR], closed = this.eyeOn && this.lid < 0.42 && !cm; if (this.eyeOn && !cm) this.m.happy.visible = closed; /* 閉眼：借笑眼的弧線壓扁來用 */ if (this.eyeOn && !closed) { const w = sad ? 0.96 : 1, hh = (sad ? 0.84 : eff ? 0.82 : 1) * this.lid * (0.7 + 0.3 * pop); el.scale.set(w, hh, 1); er.scale.set(w, hh, 1); } else { el.scale.setScalar(1e-4); er.scale.setScalar(1e-4); } const ez = sad ? -0.22 : eff ? 0.16 : 0; el.rotation.z = damp(el.rotation.z, ez, 16, dt); er.rotation.z = -el.rotation.z;
    b[B.spL].scale.set(pop, closed ? 0.45 : pop, pop); b[B.spR].scale.copy(b[B.spL].scale); const bz = eff ? 0.34 : sad ? -0.55 : -0.1, by = eff ? -0.026 : sad ? 0.004 : 0.032; b[B.brL].rotation.z = damp(b[B.brL].rotation.z, bz, 18, dt); b[B.brR].rotation.z = -b[B.brL].rotation.z; b[B.brL].position.y = b[B.brR].position.y = this.rest[B.brL].y + by * pop; b[B.mOpen].scale.set(pop, pop * (face === 'happy' ? 1.06 + sin(t * 17) * 0.06 : 0.8), 1); this.jaw = damp(this.jaw || 0, this.jawT + (face === 'happy' ? sin(t * 17) * 0.08 : 0), 22, dt); b[B.jaw].rotation.x = this.jaw;
    this.dz = damp(this.dz, starOn, 10, dt); const so = b[B.stars]; so.scale.setScalar(max(1e-4, this.dz)); so.rotation.set(0.1 * sin(t * 2), t * 4.6, 0.1 * cos(t * 2)); so.position.y = this.rest[B.stars].y + sin(t * 6) * 0.02;
    this.fzk = damp(this.fzk || 0, fz > 0.3 ? 1 : 0, 16, dt); const sw = this.m.sweat; if ((sw.visible = this.fzk > 0.02)) { const c = (t * 0.62) % 1, w = b[B.sweat]; w.position.copy(this.rest[B.sweat]); w.position.y -= c * c * 0.13; w.scale.setScalar(max(1e-4, this.fzk * smooth(0, 0.18, c) * smooth(1, 0.86, c) * 1.15)); }
    this.fire = damp(this.fire || 0, stun === 'spicy' ? 1 : 0, 14, dt); const fr = this.m.fire; if ((fr.visible = this.fire > 0.02)) { const w = b[B.fire], k = this.fire * smooth(0, 0.12, st + (stun ? 0 : 1)), p = 0.86 + 0.22 * sin(t * 15) + 0.08 * sin(t * 37); w.scale.set(max(1e-4, k * (1.02 + 0.1 * sin(t * 29))), max(1e-4, k * p), max(1e-4, k * (1 + 0.1 * sin(t * 25)))); w.rotation.set(1.32 + sin(t * 9) * 0.06, 0, sin(t * 13) * 0.1); }
    // ── 光 ──
    const u = this.u; u.uHot.value = this.fire; u.uWet.value = damp(u.uWet.value, wet, 10, dt); u.uRain.value = damp(u.uRain.value, s.rainbow || 0, 14, dt); u.uFlash.value = stun === 'zap' ? 0.62 * smooth(0.1, 0.7, cos(st * 19)) : 0; /* 一秒閃三下：再快對光敏感的人不好 */ u.uPuff.value = damp(u.uPuff.value, stun === 'zap' ? 0.06 : 0, 22, dt); const bl = s.blink || 0; u.uBlink.value = bl > 0.01 && sin(t * 34) > 0 ? 1.0 : 0; if (bl > 0.01 && u.uBlink.value === 0) u.uFlash.value = max(u.uFlash.value, 0.22 * bl);
    return this;
  }
  anchor(name, out = new V3()) {
    const b = this.bones, d = this.d, i = name === 'handL' ? B.foreL : name === 'handR' || name === 'tray' ? B.foreR : name === 'back' ? B.body : B.head; b[i].updateWorldMatrix(true, false);
    if (i === B.head) out.set(0, (name === 'top' ? d.top : name === 'crown' ? d.crown : d.hc) - d.rest[B.head].y, 0); else if (name === 'back') out.set(0, 0.2, -0.34); else out.set(name === 'handL' ? 0.025 : -0.025, -0.11, 0.01);
    out.applyMatrix4(b[i].matrixWorld); if (name === 'tray') out.y += 0.075 * this.sq.scale.y; /* 托盤底面：手掌正上方 */ return out;
  }
  // 右手握著的東西的世界矩陣：原點在手掌、+Y 握柄往上、+Z 正前方，不含縮放。拿著時跟著身體晃，做動作時照動作的軌跡轉
  grip(out = new T.Matrix4()) {
    const b = this.bones, a = this.aw, A = this.A; b[B.foreR].updateWorldMatrix(true, false); vA.set(-0.025, -PALM, 0.01).applyMatrix4(b[B.foreR].matrixWorld);
    this.g.getWorldQuaternion(qB); const up = max(this.trw, this.stw) * (1 - a); if (up > 0.004) { /* 托盤、竹籤：永遠直立（竹籤的上端往繞圈的中心微微傾） */ qC.copy(this.spin.quaternion).multiply(b[B.body].quaternion).slerp(qI, up); qB.multiply(qC); const k = this.stw > this.trw ? this.stw : 0; eA.set(-sin(this.stP) * -0.2 * k + 0.1 * this.hw * (1 - up), 0, cos(this.stP) * 0.2 * k + 0.4 * this.hw * (1 - up)); qB.multiply(qC.setFromEuler(eA)); return out.compose(vA, qB, vB.set(1, 1, 1)); }
    qC.copy(this.spin.quaternion).multiply(b[B.body].quaternion).slerp(qI, a); qB.multiply(qC); eA.set(lerp(0.1 * this.hw, A[3], a), 0, lerp(0.4 * this.hw, A[4], a)); qB.multiply(qC.setFromEuler(eA)); return out.compose(vA, qB, vB.set(1, 1, 1));
  }
  dispose() { this.g.parent?.remove(this.g); this.mat.dispose(); this.skel.dispose(); } // 幾何是同種類共用的，不丟
}
// 給實驗台與測試用：一隻最多幾個三角形、幾次繪製（不含影子）
export function petStats(kind, wear = null) { const d = design(kind), g = wear ? { ...d.geo, main: outfitGeo(d, kind, wear) } : d.geo, n = k => (g[k] ? g[k].index.count / 3 : 0), F = { happy: ['happy', 'open'], dizzy: ['dizzy', 'mouths'], shock: ['wide', 'mouths', 'brow'], sad: ['mouths', 'brow'], cream: ['mouths', 'cream'], freeze: ['wide', 'mouths', 'sweat'], spicy: ['wide', 'open', 'fire'] }, sum = Object.values(F).map(l => l.reduce((a, k) => a + n(k), n('main'))); return { idle: n('main'), max: max(...sum), draws: 1 + max(...Object.values(F).map(l => l.filter(k => g[k]).length)) }; }
