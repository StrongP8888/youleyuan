// 水球迷宮的全部 3D 美術：棋盤檯面、禮物箱、水球、十字水柱、泡泡、強化、空投預告、一次性特效。介面見 docs/API.md「core/mazekit.js」。
// 前面的小工具（零件合併、材質、貼地片）跟 props2.js 同一套做法，那邊沒有輸出，所以這裡放一份自己的。
import { T, SHARED } from './stage.js';
import { toy, G, mx, NOISE } from './geo.js';
import { TAU, sat, lerp, smooth, back, easeOut, damp, rng32 } from './util.js';

const PI = Math.PI, C1 = new T.Color(), C2 = new T.Color(), V1 = new T.Vector3(), M1 = new T.Matrix4(), Q1 = new T.Quaternion(), E1 = new T.Euler(), S1 = new T.Vector3();
const lin = hex => { C1.set(hex); return `vec3(${C1.r.toFixed(4)}, ${C1.g.toFixed(4)}, ${C1.b.toFixed(4)})`; };
const bag = new Map(), once = (k, fn) => { if (!bag.has(k)) bag.set(k, fn()); return bag.get(k); }; // 共用資源：第一次用到才建，之後一直留著
const NONE = {};
const SATU = '\n#ifndef saturate\n#define saturate(a) clamp(a, 0., 1.)\n#endif\n';

// ───────── 零件合併 ─────────
// p：m 金屬度、r 粗糙度、e 自發光倍率、w 旗標（給各材質自己用）；top 往上漸層、ao 底部壓暗
class Parts {
  constructor() { this.l = []; }
  add(geo, m, c, p = NONE) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone(); for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    g.computeBoundingBox(); const y0 = g.boundingBox.min.y, h = g.boundingBox.max.y - y0 || 1, q = g.attributes.position, n = q.count, a = new Float32Array(n * 3), b = new Float32Array(n * 4);
    C1.set(c); C2.set(p.top || c);
    for (let i = 0; i < n; i++) { const t = (q.getY(i) - y0) / h, k = p.ao ? lerp(1 - p.ao, 1, smooth(0, 0.6, t)) : 1; a[i * 3] = lerp(C1.r, C2.r, t) * k; a[i * 3 + 1] = lerp(C1.g, C2.g, t) * k; a[i * 3 + 2] = lerp(C1.b, C2.b, t) * k; b[i * 4] = p.m ?? 0; b[i * 4 + 1] = p.r ?? 0.35; b[i * 4 + 2] = p.e ?? 0; b[i * 4 + 3] = p.w ?? 0; }
    g.setAttribute('color', new T.BufferAttribute(a, 3)); g.setAttribute('aP', new T.BufferAttribute(b, 4)); if (m) g.applyMatrix4(m); this.l.push(g); return this;
  }
  done() { const g = T.mergeGeometries(this.l, false); g.computeBoundingSphere(); return g; }
}
// 參數曲面：fn(u, v, out)；wrap＝u 方向首尾相接（法線不會有接縫）
function surf(nu, nv, fn, wrap = true) {
  const p = [], id = [], w = wrap ? nu : nu + 1; for (let j = 0; j <= nv; j++) for (let i = 0; i < w; i++) { fn(i / nu, j / nv, V1); p.push(V1.x, V1.y, V1.z); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * w + i, b = j * w + ((i + 1) % w), c = a + w, d = b + w; id.push(a, c, b, b, c, d); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setIndex(id); g.computeVertexNormals(); return g;
}
const tube = (pts, r, n = 24, k = 8) => new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(p => new T.Vector3(...p))), n, r, k);
// 枕頭狀的胖星星（外徑 1）
const pillow = (n = 5, inner = 0.55, h = 0.34, seg = 40, rings = 4) => {
  const R = t => inner + (1 - inner) * (0.5 + 0.5 * Math.cos(t * n)) ** 1.2;
  return surf(seg, rings * 2, (u, v, o) => { const a = u * TAU, w = v * 2 - 1, s = Math.cos(w * PI / 2), z = Math.sin(w * PI / 2), r = R(a) * Math.max(s, 1e-4) ** 0.8; o.set(Math.sin(a) * r, Math.cos(a) * r, z * h); });
};

// ───────── 材質 ─────────
const P_VS = 'attribute vec4 aP; varying vec4 vP; varying vec3 vO;', P_V = 'vP = aP; vO = position;';
// 金屬的光：環境只有天空的漸層，純金屬會偏暗偏綠。給金屬一層自己的暖光，再加一道跟著法線跑的亮帶，轉動時就會閃
const GOLD = `
vec3 shine(vec3 n, vec3 v, vec3 c, float m){ float up = saturate(n.y * .5 + .5), f = pow(1. - saturate(dot(n, v)), 2.);
  float h1 = pow(saturate(dot(n, normalize(vec3(-.42, .62, .66)))), 26.), h2 = pow(saturate(dot(n, normalize(vec3(.62, .30, .72)))), 40.);
  vec3 R = reflect(-v, n); float st = .06 + .62 * smoothstep(-.02, .42, R.y) * smoothstep(1.05, .55, R.y) + .34 * smoothstep(.70, .98, R.y) + .34 * smoothstep(-.25, -.8, R.y); // 假的攝影棚反射：亮、暗、亮三段，金屬感主要靠它
  return m * (c * (st + .10 * up + .35 * f) + (c * .8 + vec3(.30, .32, .08)) * (h1 * 1.0 + h2 * .5)); }`;
const P_N = `roughnessFactor = vP.y; metalnessFactor = vP.x; totalEmissiveRadiance += diffuseColor.rgb * vP.z + shine(normal, normalize(vViewPosition), diffuseColor.rgb, vP.x);`;
const solid = (key, o = {}) => toy({ rim: 1.15, ...o, key: 'mz-' + key, vsHead: P_VS + (o.vsHead || ''), vs: P_V + (o.vs || ''), fsHead: 'varying vec4 vP; varying vec3 vO;' + GOLD + (o.fsHead || ''), fsN: P_N + (o.fsN || '') });
// 金色過曝時往淡黃走，不要變成粉橘色
const KNEE = `{ float mv = max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b)); if (mv > .62) { float ov = mv - .62; vec3 h = outgoingLight / mv; outgoingLight = mix(h, vec3(1., .80, .18), saturate(ov * .8) * smoothstep(.75, .35, h.b) * KM) * (.62 + min(ov, 2.4) * .74); } }`;
const knee = (m, km) => { const f = m.onBeforeCompile; m.onBeforeCompile = (q, g) => { f(q, g); q.fragmentShader = q.fragmentShader.replace('#include <opaque_fragment>', `if (${km} > .4) ${KNEE.replace('KM', '1.')}\n#include <opaque_fragment>`); }; return m; };
const base = () => once('m', () => knee(solid('base'), 'vP.x'));
// 每個實體要有自己數值的不透明材質：從池子借，用完還回去（不真的釋放，著色器就不用重編）
const free = new Map();
function borrow(key, make) { const l = free.get(key); if (l?.length) return l.pop(); const A = new T.Vector4(), C = new T.Color(), m = make({ uA: { value: A }, uC: { value: C } }); m.userData.A = A; m.userData.C = C; m.userData.key = key; return m; }
function giveBack(m) { if (!m) return; const k = m.userData.key; if (!free.has(k)) free.set(k, []); if (!free.get(k).includes(m)) free.get(k).push(m); }

// 著色器材質：輸出「預乘透明度」，所以同一次繪製裡可以同時有遮色（a > 0）與加亮（a = 0）
const VN = 'varying vec2 vUv; varying vec3 vN, vV, vO; ';
const glass = (fs, o = {}) => new T.ShaderMaterial({
  transparent: true, depthWrite: false, premultipliedAlpha: true, fog: false, toneMapped: false, ...o.m,
  uniforms: { uTime: SHARED.uTime, uA: { value: new T.Vector4() }, uC: { value: new T.Color() }, uC2: { value: new T.Color() }, uC3: { value: new T.Color() } },
  vertexShader: `${VN} uniform float uTime; uniform vec4 uA; ${o.vsHead || ''} void main(){ vUv = uv; vO = position; vec3 p = position, n = normal; ${o.vs || ''} vec4 mv = modelViewMatrix * vec4(p, 1.); ${o.mv || ''} vV = -mv.xyz; vN = normalMatrix * n; gl_Position = projectionMatrix * mv; }`,
  fragmentShader: `${VN} uniform float uTime; uniform vec4 uA; uniform vec3 uC, uC2, uC3; ${SATU} ${NOISE} ${o.fsHead || ''} void main(){ ${fs} }`,
});
function feed(r, s, c, g, m) { const d = this.userData, u = m.uniforms; if (d.A) u.uA.value.copy(d.A); if (d.C) u.uC.value.copy(d.C); if (d.C2) u.uC2.value.copy(d.C2); if (d.C3) u.uC3.value.copy(d.C3); m.uniformsNeedUpdate = true; }
function veil(geo, mat, order = 0) { const e = new T.Mesh(geo, mat); e.userData.A = new T.Vector4(); e.onBeforeRender = feed; e.renderOrder = order; return e; }
const hard = (geo, mat = base()) => { const e = new T.Mesh(geo, mat); e.castShadow = e.receiveShadow = true; return e; };
const flat = () => once('flat', () => new T.PlaneGeometry(2, 2).rotateX(-PI / 2)); // 貼地的方片，邊長 2；uv 的 v 往 −Z
const DECAL = { polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 };
const GLINT = SATU + 'float glint(vec2 q){ q = abs(q); float d = q.x * q.y, r = length(q); return smoothstep(.022, 0., d) * smoothstep(1., .25, r) + smoothstep(.34, 0., r); }';
const STAR5 = `float star5(vec2 p, float r){ float a = atan(p.x, p.y), k = 6.28318 / 5.; a = abs(mod(a + k * .5, k) - k * .5); float l = length(p); vec2 q = l * vec2(cos(a), sin(a)); vec2 A = vec2(r, 0.), B = r * .5 * vec2(cos(k * .5), sin(k * .5)), e = B - A; return (e.y * (q.x - A.x) - e.x * (q.y - A.y)) / length(e); }`;

// ═════════ 共同的外殼 ═════════
// state 沒給的欄位沿用上一次的值（this.s）
class Prop {
  constructor(s) { this.g = new T.Group(); this.ph = (Prop.n = (Prop.n + 0.618) % 1) * 20; this.s = s; }
  take(s) { const m = this.s; if (s) for (const q in m) if (s[q] !== undefined) m[q] = s[q]; const k = m.k; this.g.visible = k > 0.001; return m; }
  dispose() { this.g.parent?.remove(this.g); giveBack(this.pm); this.pm = null; }
}
Prop.n = 0;
const pop = k => Math.max(0.0001, back(k));
const ROT = 'vec2 r2(vec2 p, float a){ float s = sin(a), c = cos(a); return vec2(c * p.x + s * p.y, -s * p.x + c * p.y); }';
const teardrop = (r, a = 12) => G.lathe([[0.001, r * 2.1], [r * 0.22, r * 1.55], [r * 0.62, r * 0.75], [r * 0.95, r * 0.12], [r * 0.9, -r * 0.4], [r * 0.5, -r * 0.86], [0.001, -r]], a);

const INK = '#1b2a5c';
const shared = (geo, mat, n) => { const m = new T.InstancedMesh(geo, mat, n); m.instanceMatrix.setUsage(T.DynamicDrawUsage); m.frustumCulled = false; m.castShadow = m.receiveShadow = true; return m; };

// ═════════ 檯面 ═════════
// 炸不掉的東西（外牆、柱子）都是同一家的藍灰色積木；炸得掉的箱子才有花俏的顏色
const STONE = '#75829f', STONE2 = '#97a4be';
const pillarGeo = cell => once('pillar' + cell, () => { const w = cell * 0.86, p = new Parts(); return p.add(G.box(w, 0.74, w, 0.13, 2), mx(0, 0.37, 0), STONE, { r: 0.42, e: 0.04, ao: 0.3, top: STONE2 }).add(G.lathe([[0.001, 0.85], [0.29, 0.85], [0.335, 0.835], [0.35, 0.8], [0.35, 0.72]], 28), null, '#b3bed3', { r: 0.4, e: 0.04 }).done(); });
export class Board {
  constructor({ cols = 13, rows = 7, cell = 1.3, pillars = [] } = NONE) {
    this.g = new T.Group(); this.s = { fin: false }; const W = cols * cell, H = rows * cell, t = 0.6, p = new Parts(), O = { r: 0.5, e: 0.05, ao: 0.22 }; this.f = 0;
    p.add(G.box(W + t * 2 + 0.16, 0.66, H + t * 2 + 0.16, 0.16, 3), mx(0, -0.36, 0), '#f3dcb8', { r: 0.6, e: 0.04 }); /* 墊高的底座 */
    const side = (len, n, h, at) => { for (let i = 0; i < n; i++) { const L = len / n, x = -len / 2 + (i + 0.5) * L; at(L - 0.035, x, h, i % 2 ? '#fff0d8' : STONE); } };
    const nx = 2 * Math.round(W / 2.9) + 1, nz = 2 * Math.round(H / 3.1) + 1, bulb = (x, y, z) => p.add(G.ball(0.085, 12, 9), mx(x, y, z), '#fff3d0', { r: 0.25, w: 1 });
    side(W, nx, 0.8, (L, x, h, c) => p.add(G.box(L, h + 0.1, t, 0.16, 2), mx(x, h / 2 - 0.05, -H / 2 - t / 2), c, O)); side(W, nx, 0.45, (L, x, h, c) => p.add(G.box(L, h + 0.1, t, 0.16, 2), mx(x, h / 2 - 0.05, H / 2 + t / 2), c, O));
    for (const q of [-1, 1]) side(H, nz, 0.8, (L, z, h, c) => p.add(G.box(t, h + 0.1, L, 0.16, 2), mx(q * (W / 2 + t / 2), h / 2 - 0.05, z), c, O));
    for (const q of [-1, 1]) for (const [z, h] of [[-H / 2 - t / 2, 0.8], [H / 2 + t / 2, 0.45]]) p.add(G.box(t + 0.08, h + 0.1, t + 0.08, 0.2, 3), mx(q * (W / 2 + t / 2), h / 2 - 0.05, z), '#ff7eb6', O);
    for (let i = 0; i < cols; i++) { const x = (i - (cols - 1) / 2) * cell; bulb(x, 0.8, -H / 2 - t / 2); bulb(x, 0.45, H / 2 + t / 2); } for (let i = 0; i < rows; i++) for (const q of [-1, 1]) bulb(q * (W / 2 + t / 2), 0.8, (i - (rows - 1) / 2) * cell);
    this.pm = borrow('wall', u => solid('wall', { u, fsHead: 'uniform vec4 uA;', fsN: `if (vP.w > .5) { float a = .5 + .5 * sin((vO.x - vO.z) * 1.9 - uTime * mix(1.6, 9., uA.x)); totalEmissiveRadiance += mix(vec3(.38, .34, .24) * (.6 + .6 * a), vec3(2.4, 1.25, .12) * (.35 + a), uA.x); diffuseColor.rgb = mix(diffuseColor.rgb, ${lin('#ffb400')}, uA.x); }` }));
    this.wall = hard(p.done(), this.pm);
    const fg = new Parts().add(new T.PlaneGeometry(W, H).rotateX(-PI / 2), null, '#ffffff', { r: 0.62 }).done(); this.fm = solid('mzfloor', { rim: 0.3, u: { uG: { value: new T.Vector4(W, H, cell, 0) } }, fsHead: 'uniform vec4 uG;',
      fs: `vec2 c = (vO.xz + uG.xy * .5) / uG.z, id = floor(c), f = fract(c) - .5; vec2 q = abs(f) - .5 + .11 + .026; float d = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - .11, px = fwidth(d), ck = mod(id.x + id.y, 2.), tile = smoothstep(px, -px, d);
        vec3 k = mix(${lin('#d3efc0')}, ${lin('#a2d9a4')}, ck); float ed = smoothstep(-.055, -.02, d); k *= 1. + ed * (.16 * smoothstep(-.1, .5, -f.y - f.x * .4) - .13 * smoothstep(-.1, .5, f.y + f.x * .4)); diffuseColor.rgb = mix(${lin('#7fbd8d')}, k, tile);` }); /* 每格一片圓角地墊，兩個綠交錯 */
    this.floor = new T.Mesh(fg, this.fm); this.floor.receiveShadow = true; this.g.add(this.wall, this.floor);
    if (pillars.length) { const m = (this.pil = shared(pillarGeo(cell), base(), pillars.length)); pillars.forEach(([c, r], i) => m.setMatrixAt(i, M1.makeTranslation((c - (cols - 1) / 2) * cell, 0, (r - (rows - 1) / 2) * cell))); this.g.add(m); }
  }
  update(dt, time, s) { if (s && s.fin !== undefined) this.s.fin = s.fin; this.f = damp(this.f, this.s.fin ? 1 : 0, 6, dt); this.pm.userData.A.x = this.f; }
  dispose() { this.g.parent?.remove(this.g); this.wall.geometry.dispose(); this.floor.geometry.dispose(); this.fm.dispose(); this.pil?.dispose(); giveBack(this.pm); this.pm = null; }
}

// ═════════ 禮物箱 ═════════
const WRAP = [['#ff5f9e', '#ffe14d'], ['#24bfb0', '#fff6e4'], ['#ff9a2e', '#7a45e6'], ['#9566ff', '#ffd23f']], GOLDW = ['#ffae0a', '#f0284f'];
const WRAPC = [...WRAP, GOLDW].map(q => q.map(c => new T.Color(c)));
const crateGeo = cell => once('crate' + cell, () => { /* 旗標：1 箱身、2 蓋子、3 緞帶 */
  const w = cell * 0.86, p = new Parts(), R = { r: 0.35, w: 3 }, b = 0.25; p.add(G.box(w - 0.05, 0.6, w - 0.05, 0.06, 1), mx(0, 0.3, 0), '#ffffff', { r: 0.4, w: 1, ao: 0.3 }).add(G.box(w, 0.2, w, 0.06, 1), mx(0, 0.62, 0), '#ffffff', { r: 0.35, w: 2 });
  for (const ry of [0, PI / 2]) p.add(G.box(b, 0.58, w - 0.026, 0.02, 1), mx(0, 0.3, 0, 0, ry, 0), '#ffffff', R).add(G.box(b, 0.212, w + 0.024, 0.04, 1), mx(0, 0.62, 0, 0, ry, 0), '#ffffff', R);
  for (const q of [-1, 1]) p.add(G.tor(0.125, 0.058, 6, 14), mx(q * 0.165, 0.77, 0, PI / 2 - 0.25, 0, q * 0.35, 1.3, 0.95, 1), '#ffffff', R).add(G.box(0.12, 0.035, 0.27, 0.016, 1), mx(q * 0.13, 0.735, 0.2, 0.06, q * 0.5, 0), '#ffffff', R); return p.add(G.ball(0.088, 10, 7), mx(0, 0.785, 0, 0, 0, 0, 1, 0.9, 1), '#ffffff', R).done();
});
const chuteGeo = () => once('chute', () => {
  const p = new Parts(), O = { r: 0.55, e: 0.16 }; for (let i = 0; i < 8; i++) p.add(surf(5, 7, (u, v, o) => { const a = ((i + u) / 8) * TAU, f = v * PI * 0.5, puff = 1 + 0.07 * Math.sin(u * PI) * Math.sin(f), r = 0.5 * Math.sin(f) * puff; o.set(Math.cos(a) * r, 1.24 + 0.3 * Math.cos(f) * puff + 0.036 * Math.sin(u * PI) * v ** 4, Math.sin(a) * r); }, false), null, i % 2 ? '#fff6e4' : '#ff7eb6', O);
  for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU, b = (Math.floor(i / 2) + 0.5) * (PI / 2); p.add(tube([[Math.cos(a) * 0.495, 1.25, Math.sin(a) * 0.495], [Math.cos(b) * 0.36, 0.72, Math.sin(b) * 0.36]], 0.016, 1, 5), null, '#fff6e4', O); } return p.done();
});
const hash = id => { let h = 0; const s = String(id); for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); return ((h ^ (h >>> 13)) >>> 0); };
export class Crates {
  constructor({ cell = 1.3, max = 80 } = NONE) {
    this.g = new T.Group(); this.max = max; this.map = new Map(); this.stamp = 0; this.pool = [];
    const geo = crateGeo(cell).clone(), at = (k, n) => { const a = new T.InstancedBufferAttribute(new Float32Array(max * n), n).setUsage(T.DynamicDrawUsage); geo.setAttribute(k, a); return a; }; this.A = at('iA', 4); this.B = at('iB', 3);
    this.m = shared(geo, once('crateM', () => knee(solid('crate', { vsHead: 'attribute vec4 iA; attribute vec3 iB; varying vec4 vA; varying vec3 vB;', vs: 'vA = iA; vB = iB;', fsHead: 'varying vec4 vA; varying vec3 vB;',
      fs: 'diffuseColor.rgb *= vP.w > 2.5 ? vB : vP.w > 1.5 ? min(vA.rgb * 1.12 + .035, vec3(1.)) : vA.rgb * .86;', fsN: 'if (vP.w < 2.5) { totalEmissiveRadiance += shine(normal, normalize(vViewPosition), diffuseColor.rgb, .6 * vA.w) + diffuseColor.rgb * .05; } else totalEmissiveRadiance += diffuseColor.rgb * .1;' }), 'vA.w')), max);
    this.c = shared(chuteGeo(), once('chuteM', () => solid('chute', { side: T.DoubleSide })), 16); this.m.count = this.c.count = 0; this.g.add(this.m, this.c);
  }
  set(list) { /* 每格呼叫一次；list 可以每次都是同一個陣列 */
    const st = ++this.stamp; for (let i = 0; i < list.length; i++) { const c = list[i]; let q = this.map.get(c.id); if (!q) { q = this.pool.pop() || { x: 0, y: 0, z: 0, chute: 0, gold: false, h: 0, t: 0, land: 9, st: 0 }; q.h = hash(c.id); q.t = 0; q.land = 9; q.y = c.y || 0; q.air = q.y > 0.02; this.map.set(c.id, q); } const y = c.y || 0; if (q.air && y <= 0.02) { q.land = 0; q.air = false; } else if (y > 0.02) q.air = true; q.x = c.x; q.z = c.z; q.y = y; q.gold = !!c.gold; q.chute = c.chute || 0; q.st = st; }
    if (this.map.size > list.length) for (const [id, q] of this.map) if (q.st !== st) { this.map.delete(id); this.pool.push(q); }
  }
  update(dt, time) {
    let n = 0, k = 0; const A = this.A.array, B = this.B.array; for (const q of this.map.values()) {
      if (n >= this.max) break; q.t += dt; q.land += dt; const born = q.air ? sat(q.t / 0.2) : back(q.t / 0.32 - (q.h % 7) * 0.03), l = q.land, sq = l < 0.6 ? -0.3 * Math.exp(-l * 7) * Math.cos(l * 24) : 0, s = Math.max(0.0001, born), w = q.air ? 0.1 : 0, ph = q.h % 60;
      Q1.setFromEuler(E1.set(w * Math.sin(time * 2.3 + ph), q.air ? 0.25 * Math.sin(time * 1.1 + ph) : ((q.h % 3) - 1) * 0.035, w * Math.cos(time * 1.9 + ph))); M1.compose(V1.set(q.x, q.y, q.z), Q1, S1.set(s * (1 - sq * 0.5), s * (1 + sq), s * (1 - sq * 0.5))); this.m.setMatrixAt(n, M1);
      const c = WRAPC[q.gold ? 4 : q.h % 4]; A[n * 4] = c[0].r; A[n * 4 + 1] = c[0].g; A[n * 4 + 2] = c[0].b; A[n * 4 + 3] = q.gold ? 1 : 0; B[n * 3] = c[1].r; B[n * 3 + 1] = c[1].g; B[n * 3 + 2] = c[1].b; n++;
      const u = q.chute * smooth(0.5, 1.5, q.y); /* 離地 1.5 以內很快收起來，不擋後面的格子 */
      if (u > 0.01 && k < 16) { M1.compose(V1, Q1, S1.set(u * (1 + 0.03 * Math.sin(time * 5 + ph)), 0.45 + 0.55 * u, u * (1 + 0.03 * Math.cos(time * 4.4 + ph)))); this.c.setMatrixAt(k++, M1); }
    }
    this.m.count = n; this.c.count = k; this.m.visible = n > 0; this.c.visible = k > 0; if (n) this.m.instanceMatrix.needsUpdate = this.A.needsUpdate = this.B.needsUpdate = true; if (k) this.c.instanceMatrix.needsUpdate = true;
  }
  dispose() { this.g.parent?.remove(this.g); this.m.geometry.dispose(); this.m.dispose(); this.c.dispose(); this.map.clear(); }
}

// ═════════ 水球 ═════════
export class Balloon extends Prop {
  constructor(color = '#ff4d4d') {
    super({ k: 1, fuse: 0 }); this.beat = 0; this.last = 0; this.pm = borrow('bal', u => solid('bal', { u, rim: 1.4, vs: 'if (aP.w > .5) transformed.xz *= 1. + .02 * sin(position.y * 12. + uTime * 7.);', fsHead: 'uniform vec4 uA; uniform vec3 uC;', /* uA：x 發亮、y 變紅、z 閃的另一半壓暗（紅色玩家的球也看得出在閃） */
      fs: `{ float wv = .50 + .022 * sin(vO.x * 11. + uTime * 4.) + .022 * sin(vO.z * 9. - uTime * 3.4), wl = smoothstep(.012, -.012, vO.y - wv); vec3 bc = pow(uC, vec3(1.25)); diffuseColor.rgb = vP.w > .5 ? mix(mix(bc, vec3(1.), .10) * .92, bc * .62, wl) : bc * .55; }`,
      fsN: `if (vP.w > .5) { vec3 v = normalize(vViewPosition); float f = 1. - saturate(dot(normal, v)); vec2 h = normal.xy - vec2(-.40, .50); h = vec2(.75 * h.x + .66 * h.y, -.66 * h.x + .75 * h.y); float win = smoothstep(1.12, .82, length(h / vec2(.27, .13))) + smoothstep(.09, .06, length(normal.xy - vec2(-.66, .12))), ed = smoothstep(.60, .74, f); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.), ed * .85); totalEmissiveRadiance += diffuseColor.rgb * (.02 + .30 * uA.x) + vec3(.45) * saturate(win) + vec3(.12) * ed; }
        diffuseColor.rgb = mix(diffuseColor.rgb * (1. - .42 * uA.z), vec3(.66, .0, .004), uA.y * .95); totalEmissiveRadiance *= 1. - .6 * uA.y; totalEmissiveRadiance += vec3(.16, .0, .0) * uA.y;` })); this.set(color);
    this.b = hard(once('balG', () => { const p = new Parts(); p.add(surf(34, 18, (u, v, o) => { const a = u * TAU, f = v * PI, y = -Math.cos(f), r = Math.sin(f) * (1 - 0.07 * y); o.set(Math.sin(a) * r * 0.475, 0.41 + (y < 0 ? 0.41 * Math.tanh(y * 1.9) / Math.tanh(1.9) : y * 0.4), -Math.cos(a) * r * 0.475); }), null, '#ffffff', { r: 0.12, w: 1 });
      return p.add(G.lathe([[0.001, 0.96], [0.12, 0.965], [0.125, 0.94], [0.055, 0.87], [0.05, 0.84], [0.09, 0.79], [0.001, 0.79]], 20), null, '#ffffff', { r: 0.3 }).add(G.tor(0.058, 0.026, 8, 18), mx(0, 0.855, 0, PI / 2), '#ffffff', { r: 0.3 }).done(); }), this.pm);
    this.sh = veil(flat(), once('balSh', () => glass(`vec2 q = vUv * 2. - 1.; float r = length(q), px = fwidth(r), sh = pow(smoothstep(.72, .1, r), 1.1) * .55; float R = mix(.97, .60, uA.y), rg = smoothstep(px, -px, abs(r - R + .03) - .03) * uA.z; vec3 c = ${lin('#16305a')} * sh * (1. - rg) + mix(uC, vec3(1.1, .05, .05), uA.w) * rg; gl_FragColor = vec4(c, max(sh * (1. - rg), 0.) + rg) * uA.x;`, { m: DECAL })), 1); /* 影子＋一圈越縮越小的倒數線 */
    this.sh.userData.C = this.pm.userData.C; this.sh.scale.set(0.62, 1, 0.62); this.g.add(this.b, this.sh);
  }
  set(color) { this.pm?.userData.C.set(color); return this; }
  update(dt, time, s) {
    const m = this.take(s), f = sat(m.fuse); if (f < this.last - 0.01) this.beat = 0; this.last = f; this.beat += dt * (1.5 + 7 * f * f); const b = 0.5 - 0.5 * Math.cos(this.beat * TAU), hot = smooth(0.9, 1, f), z = pop(m.k) * (1 + 0.14 * f * f + 0.14 * hot), w = (0.045 + 0.05 * f) * (b * 2 - 1);
    this.b.scale.set(z * (1 + w), z * (1 - w * 0.8), z * (1 + w)); const red = smooth(0.4, 0.75, f), fl = smooth(0.3, 0.7, b); this.pm.userData.A.set(b * (0.2 + 0.4 * f) * (1 - red), fl * red, (1 - fl) * red, 0); this.sh.position.y = 0.022 - this.g.position.y; this.sh.userData.A.set(sat(m.k), f, 0.9, red * fl);
  }
}

// ═════════ 十字水柱 ═════════
// 四個方向的水柱畫在同一個網格裡：uv＝（第幾臂 0 北 1 東 2 南 3 西 4 中心水花, 編號），長度由 uA（四臂現在噴到多遠）決定
const DIRG = 'vec2 dirOf(float i){ return i < .5 ? vec2(0., -1.) : i < 1.5 ? vec2(1., 0.) : i < 2.5 ? vec2(0., 1.) : vec2(-1., 0.); } float lenOf(float i, vec4 L){ return i < .5 ? L.x : i < 1.5 ? L.y : i < 2.5 ? L.z : L.w; }';
const tagUv = (g, a, b) => { if (g.index) g = g.toNonIndexed(); const n = g.attributes.position.count, u = new Float32Array(n * 2); for (let i = 0; i < n; i++) { u[i * 2] = a; u[i * 2 + 1] = b; } g.setAttribute('uv', new T.BufferAttribute(u, 2)); return g; };
const armGeo = () => once('armG', () => { /* 每一臂：x＝橫截面角度 0～1、z＝0～1 直的那段、1～2 圓頭 */
  const l = []; for (let k = 0; k < 4; k++) l.push(tagUv(surf(12, 28, (u, v, o) => { o.set(u, 0, v < 0.7 ? v / 0.7 : 1 + (v - 0.7) / 0.3); }, false), k, 0));
  l.push(tagUv(surf(63, 9, (u, v, o) => { const a = u * TAU, n = 0.5 + 0.5 * Math.cos(a * 9), t = v, R = 0.42 + 0.5 * t * t * (0.7 + 0.3 * n); o.set(Math.sin(a) * R, t * (0.62 + 0.42 * n ** 0.5), Math.cos(a) * R); }), 4, 0)); return T.mergeGeometries(l);
});
const WATERC = `vec3 wcol(vec3 tint, float k){ return mix(mix(${lin('#1f93f2')}, tint, .05), mix(${lin('#7fd6ff')}, tint, .06), k); }`;
const armMat = () => once('armM', () => glass(`
  if (uC2.g < .01) discard; vec3 n = normalize(vN), v = normalize(vV); float up = saturate(n.y), c = vO.x, s = vO.z; vec3 col;
  if (vUv.x > 3.5) { col = mix(wcol(uC, .45 + .7 * vO.y), vec3(1.05, 1.08, 1.1), smoothstep(.55, .75, vO.y)); n.y = abs(n.y) * .4 + .6; }
  else { float e = abs(c * 2. - 1.), nz = vn(vec2(s * 3.2 - uC2.r * 26., c * 5. + vUv.x * 7.)), foam = smoothstep(.70, .76, e + (nz - .5) * .26), tip = smoothstep(.62, .70, vO.y + (nz - .5) * .3), st = smoothstep(.62, .70, vn(vec2(s * 1.4 - uC2.r * 34., c * 9. + 3.))) * smoothstep(.62, .4, e);
    col = wcol(uC, .15 + .75 * up * (1. - e * .5)); col = mix(col, vec3(.72, .92, 1.08), st * .8); float band = smoothstep(.52, .57, e + (nz - .5) * .26) * (1. - foam); col = mix(col, uC * .95 + .04, band * .85); col = mix(col, vec3(1.02, 1.06, 1.1), max(foam, tip)); } /* 白色只留在浪花邊和前端，中間一直是藍的，浪花裡面鑲一條玩家色 */
  col *= .80 + .26 * smoothstep(-.2, 1., n.y); gl_FragColor = vec4(col, 1.);`, { m: { transparent: false, depthWrite: true, side: T.DoubleSide }, fsHead: WATERC, vsHead: 'uniform vec3 uC2;' + DIRG + SATU,
  vs: `float q = uC2.g, tt = uC2.r; if (uv.x > 3.5) { float gr = smoothstep(0., .07, tt); p = vec3(p.x * (.55 + .5 * gr) * mix(.7, 1., q), p.y * 1.15 * gr * q, p.z * (.55 + .5 * gr) * mix(.7, 1., q)); vO = vec3(0., position.y, 0.); }
    else { float L = lenOf(uv.x, uA), R = .52, zz, cap, tp = saturate(position.z - 1.); if (position.z <= 1.) { zz = position.z * max(L - R, 0.); cap = 1.; } else { zz = max(L - R, 0.) + min(R, L) * sin(tp * 1.5708); cap = cos(tp * 1.5708); } if (L < .05) { cap = 0.; }
      float th = position.x * 3.14159, wob = 1. + .10 * sin(zz * 5.2 - tt * 60. + uv.x) + .05 * sin(zz * 11. + tt * 41.), W = .54 * wob * cap * q, H = (.40 + .10 * sin(zz * 4.1 - tt * 52.) + .16 * smoothstep(.6, 0., abs(zz - L + .35))) * cap * q; vec2 d = dirOf(uv.x), sd = vec2(-d.y, d.x); float cx = cos(th), sy = sin(th);
      p = vec3(d.x * zz + sd.x * cx * W, sy * H + .012, d.y * zz + sd.y * cx * W); n = normalize(vec3(sd.x * cx * .9 + d.x * tp * .8, sy + .12, sd.y * cx * .9 + d.y * tp * .8)); vO = vec3(position.x, tp, zz); }` }));
const DN = 30, dropG = () => once('dropG', () => { const l = []; for (let i = 0; i < DN; i++) l.push(tagUv(new T.SphereGeometry(1, 10, 7), i % 5, i)); return T.mergeGeometries(l); });
const dropM = () => once('dropM', () => glass(`vec3 n = normalize(vN); vec3 c = mix(wcol(uC, .3 + .6 * saturate(n.y)), vec3(1.05), vO.x > .5 ? .85 : smoothstep(.5, .75, dot(n, normalize(vec3(-.4, .6, .6))))); gl_FragColor = vec4(c, 1.);`, { m: { transparent: false, depthWrite: true }, fsHead: WATERC, vsHead: 'uniform vec3 uC2;' + DIRG + SATU,
  vs: `float id = uv.y, tt = uC2.r, r1 = fract(id * .618 + uC2.b), r2 = fract(id * .381 + uC2.b * 1.7), life = .42 + .34 * r1, u = tt / life, s = (.055 + .075 * r2) * smoothstep(0., .08, u) * smoothstep(1., .75, u); vO = vec3(step(.6, r1), 0., 0.); vec3 o, w;
    if (uv.x > 3.5 || id < 8.) { float a = id * 2.4 + uC2.b * 6.; o = vec3(cos(a) * .2, .3, sin(a) * .2); w = vec3(cos(a) * (1. + 2.2 * r2), 5.2 + 3.4 * r1, sin(a) * (1. + 2.2 * r2)); }
    else { vec2 d = dirOf(uv.x), sd = vec2(-d.y, d.x); float L = lenOf(uv.x, uA), sg = r2 > .5 ? 1. : -1.; if (L < .7) s = 0.; o = vec3(d.x * L * (.25 + .75 * r1) + sd.x * sg * .35, .2, d.y * L * (.25 + .75 * r1) + sd.y * sg * .35); w = vec3(d.x * 1.2 + sd.x * sg * 1.6, 2.6 + 2.4 * r2, d.y * 1.2 + sd.y * sg * 1.6); }
    float y = o.y + w.y * tt - 11. * tt * tt; if (y < .02) s = 0.; float st = clamp(abs(w.y - 22. * tt) * .05, 0., .45); p = p * s * vec3(1. - st * .4, 1. + st, 1. - st * .4) + vec3(o.x + w.x * tt, y, o.z + w.z * tt);` }));
// 地上：被噴到的每一格一片亮藍＋白框，接著變成一灘水漬慢慢乾
const cellM = () => once('cellM', () => glass(`
  vec2 w = vO.xz * uC2.x; float cell = uC2.y, t = uC2.z; vec2 g = w / cell, id = floor(g + .5), f = g - id; float ax = abs(id.x), az = abs(id.y); bool on = (ax < .5 && (id.y <= .0 ? az <= uA.x + .1 : az <= uA.z + .1)) || (az < .5 && (id.x >= 0. ? ax <= uA.y + .1 : ax <= uA.w + .1)); float D = max(ax, az);
  float live = saturate(uC.r), dry = saturate(uC.g); if (!on && live <= 0.) { discard; }
  vec2 q = abs(f) - .5 + .13; float d = length(max(q, 0.)) - .13 + .025, px = fwidth(g.x) * 1.2; float arr = smoothstep(D * .012, D * .012 + .03, t), fill = on ? smoothstep(px, -px, d) * arr * live : 0., rim = on ? smoothstep(px, -px, abs(d + .035) - .035) * arr * live : 0.;
  /* 水漬：沿著十字的一長灘，邊緣有波浪 */
  float ln = f.x * 0. + 1e3, sx = abs(w.x), sz = abs(w.y); float Lx = (w.x > 0. ? uA.y : uA.w) * cell + .42, Lz = (w.y > 0. ? uA.z : uA.x) * cell + .42; vec2 a = vec2(max(sx - Lx + .4, 0.), sz), b = vec2(sx, max(sz - Lz + .4, 0.)); float nz = vn(w * 2.6 + uC.b * 30.) - .5; ln = min(length(a), length(b)) - .42 + nz * .30 + dry * .55; float pw = fwidth(ln) + .001, pud = smoothstep(pw, -pw, ln) * (1. - smoothstep(.55, 1., dry)), hi = smoothstep(-.03, -.10, ln);
  vec3 pc = mix(${lin('#2f8fd8')}, ${lin('#6cc4f5')}, hi) + smoothstep(.70, .74, vn(w * 1.7 + 9.)) * hi * .25; float pa = pud * .6; vec3 c = pc * pa; float A = pa;
  float fa = fill * .72; c = mix(c, ${lin('#3fb0f8')} * 1.02, fa); A = A + fa - A * fa; c = mix(c, uC3 * 1.05 + .03, rim * .95); A = A + rim * .95 * (1. - A); if (A < .004) discard; gl_FragColor = vec4(c, A);`, { m: DECAL }));
const ARM0 = [1, 1, 1, 1];
export class Blast {
  constructor() {
    this.g = new T.Group(); this.done = true; this.t = 0; this.dur = 0.45; this.cell = 1.3; this.n = [0, 0, 0, 0]; this.a = veil(armGeo(), armMat(), 0); this.d = veil(dropG(), dropM(), 0); this.p = veil(flat(), cellM(), 1); this.p.position.y = 0.024;
    for (const e of [this.a, this.d, this.p]) { e.userData.C = new T.Color(); e.userData.C2 = new T.Color(); e.frustumCulled = false; } this.p.userData.C3 = this.a.userData.C; this.g.add(this.a, this.d, this.p); this.g.visible = false;
  }
  fire({ x = 0, z = 0, cell = 1.3, arms = ARM0, color = '#3d8bff', dur = 0.45 } = NONE) {
    this.g.position.set(x, 0, z); this.cell = cell; this.dur = dur; this.t = 0; this.done = false; this.g.visible = true; let m = 0; for (let i = 0; i < 4; i++) { this.n[i] = arms[i] || 0; m = Math.max(m, this.n[i]); } this.seed = (Blast.n = (Blast.n + 0.618) % 1);
    this.a.userData.C.set(color); this.d.userData.C.set(color); const S = (m + 0.8) * cell; this.p.scale.set(S, 1, S); this.p.userData.A.set(this.n[0], this.n[1], this.n[2], this.n[3]); this.S = S; this.pose(); return this;
  }
  pose() {
    const t = this.t, n = this.n, c = this.cell, e = easeOut(sat((t + 0.012) / 0.08)), out = sat((t - this.dur) / 0.16), q = (1 - out) ** 0.8 * (t < 0.14 ? 1 + 0.25 * (1 - t / 0.14) : 1), L = i => (n[i] > 0 ? (n[i] + 0.46) * c * e * (1 - 0.12 * out) : 0.0); this.a.visible = out < 1; this.d.visible = t < 0.8;
    this.a.userData.A.set(L(0), L(1), L(2), L(3)); this.d.userData.A.set(n[0] * c, n[1] * c, n[2] * c, n[3] * c); this.a.userData.C2.setRGB(t, q, this.seed); this.d.userData.C2.setRGB(t, 1, this.seed); this.p.userData.C2.setRGB(this.S, c, t); this.p.userData.C.setRGB(1 - sat((t - this.dur) / 0.2), sat((t - this.dur) / 1.5), this.seed);
  }
  update(dt) { if (this.done) return; this.t += dt; if (this.t >= this.dur + 1.5) { this.done = true; this.g.visible = false; return; } this.pose(); }
  dispose() { this.g.parent?.remove(this.g); this.done = true; }
}
Blast.n = 0;

// ═════════ 危險範圍 ═════════
// 一格一片，全部一次畫完；畫在水漬（y = 0.024）和水球腳下那圈線（0.022）的下面。閃爍的節奏直接由 k 算出來，同一顆水球的每一格會一起閃
export class Danger {
  constructor({ cell = 1.3, max = 160 } = NONE) {
    this.g = new T.Group(); this.max = max; this.map = new Map(); this.pool = []; this.st = 0; const q = (this.geo = new T.InstancedBufferGeometry()); q.setAttribute('position', new T.Float32BufferAttribute([-1, 0, 1, 1, 0, 1, 1, 0, -1, -1, 0, -1], 3)); q.setIndex([0, 1, 2, 0, 2, 3]); q.instanceCount = 0; this.P = new T.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(T.DynamicDrawUsage); q.setAttribute('iP', this.P); /* x, z, k, 濃度 */
    this.m = new T.Mesh(q, once('dangerM' + cell, () => new T.ShaderMaterial({ transparent: true, depthWrite: false, premultipliedAlpha: true, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      vertexShader: `attribute vec4 iP; varying vec2 q, w; varying vec2 k; void main(){ q = position.xz; k = iP.zw; vec3 p = vec3(iP.x + position.x * ${(cell * 0.45).toFixed(4)}, .014, iP.y + position.z * ${(cell * 0.45).toFixed(4)}); w = p.xz; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
      fragmentShader: `varying vec2 q, w; varying vec2 k; ${SATU} void main(){ vec2 b = abs(q) - 1. + .24; float d = length(max(b, 0.)) + min(max(b.x, b.y), 0.) - .24, px = fwidth(q.x) + .001, in1 = smoothstep(px, -px, d), ed = smoothstep(px, -px, abs(d + .06) - .06); float h = smoothstep(.48, .60, k.x), e = saturate(k.x - .5), fl = .5 - .5 * cos(6.28318 * (e * 4. + e * e * 14.));
        float s = sin((w.x + w.y) * 7.2), sp = fwidth(s) * .75 + .02; vec3 red = vec3(1.02, .012, .03), st = mix(red, ${lin('#fff1dc')} * .92, smoothstep(-sp, sp, s)); st = mix(st, vec3(1.18, .02, .03), fl * .6); st = mix(st, red, ed);
        vec3 c = mix(vec3(1.35, .16, .34), st, h); float a = mix(mix(.25, .46, ed), mix(.62, .97, saturate(e * 2.4)), h) * in1 * k.y; gl_FragColor = vec4(c * a, a); }` }))); this.m.frustumCulled = false; this.m.renderOrder = 0; this.g.add(this.m);
  }
  set(list) {
    const st = ++this.st; for (let i = 0; i < list.length; i++) { const c = list[i], id = Math.round(c.x * 20) * 4096 + Math.round(c.z * 20); let q = this.map.get(id); if (!q) { q = this.pool.pop() || { x: 0, z: 0, k: 0, a: 0, st: 0 }; q.a = 0; this.map.set(id, q); } q.x = c.x; q.z = c.z; q.k = c.k; q.st = st; }
  }
  update(dt) { /* 進出各有一小段淡入淡出 */
    let n = 0; const P = this.P.array; for (const [id, q] of this.map) { q.a = q.st === this.st ? Math.min(1, q.a + dt * 9) : q.a - dt * 9; if (q.a <= 0) { this.map.delete(id); this.pool.push(q); continue; } if (n >= this.max) continue; const f = n++ * 4; P[f] = q.x; P[f + 1] = q.z; P[f + 2] = q.k; P[f + 3] = q.a; } this.geo.instanceCount = n; this.m.visible = n > 0; if (n) this.P.needsUpdate = true;
  }
  dispose() { this.g.parent?.remove(this.g); this.geo.dispose(); this.map.clear(); }
}

// ═════════ 關住毛孩的泡泡 ═════════
export class Bubble extends Prop {
  constructor() {
    super({ k: 1, left: 1, color: '#4fc0fb' }); this.col = ''; /* 球＋「！」牌畫在同一個網格：牌子的頂點 x 加 10 當記號，在著色器裡轉成面向鏡頭 */
    this.m = veil(once('mzbubG', () => T.mergeGeometries([new T.SphereGeometry(1, 36, 26), new T.PlaneGeometry(2, 2).translate(10, 0, 0)])), once('mzbub', () => glass(`
      if (vO.x > 5.) { vec2 q = vUv * 2. - 1.; vec2 b = abs(q) - .92 + .42; float d = length(max(b, 0.)) + min(max(b.x, b.y), 0.) - .42, px = fwidth(q.x) * 1.2, y = q.y; float bar = max(abs(q.x) - mix(.11, .20, saturate((y + .18) / .78)), abs(y - .21) - .41), dt = length(q - vec2(0., -.50)) - .165, ex = smoothstep(px, -px, min(bar - .02, dt)); float a = smoothstep(px, -px, d); vec3 c = mix(${lin('#7a0a1c')}, ${lin('#fff8ea')}, smoothstep(px, -px, d + .07)); c = mix(c, ${lin('#f0182c')}, smoothstep(px, -px, d + .20)); c = mix(c, ${lin('#fff8ea')}, ex); gl_FragColor = vec4(c * a, a) * uA.y; return; }
      vec3 n = normalize(vN), v = normalize(vV); float f = 1. - saturate(dot(n, v)), w = f * 1.1 + .12 * sin(vO.y * 4. + uTime * .9 + 1.6 * sin(vO.x * 2.6 + uTime * .6)) + .09 * sin(vO.z * 5. - uTime * .7); vec3 ir = .5 + .5 * cos(6.28318 * (w + vec3(.02, .36, .68))); ir = max(mix(vec3(dot(ir, vec3(.33))), ir, 1.35), 0.);
      float rimA = pow(f, 2.6), line = smoothstep(.62, .78, f), edge = smoothstep(.76, .90, f); vec3 c = mix(ir * .9 + .15, mix(${lin('#3f8dff')}, ir, .5), rimA); float a = .04 + .5 * rimA + .2 * line, band = smoothstep(.44, .60, f); /* 中間幾乎全透，看得到裡面的毛孩 */
      vec2 h = n.xy - vec2(-.46, .56); h = vec2(.72 * h.x + .69 * h.y, -.69 * h.x + .72 * h.y); float win = smoothstep(1.12, .8, length(h / vec2(.29, .135))) + smoothstep(.085, .06, length(n.xy - vec2(-.72, .20))), arc = smoothstep(.055, 0., abs(length(n.xy) - .82)) * smoothstep(.74, .97, dot(normalize(n.xy + 1e-4), normalize(vec2(.6, -.8)))); win = saturate(win);
      vec3 col = c * a; float A = a, B = band * .82; col = mix(col, uC * .95 + .03, B); A = A + B - A * B; float wl = smoothstep(.88, .95, f) * .9; col = mix(col, vec3(1.05), wl); A = max(A, wl); col += vec3(1.1) * win + vec3(.8, .9, 1.) * arc * .8; A = min(1., A + win * .9 + arc * .5); /* 玩家色的厚邊，最外面一條白線 */ col = mix(col, vec3(1.25, .45, .55) * (.25 + .75 * rimA + .3 * edge), uA.x * .8); A = max(A, uA.x * (.16 + .6 * rimA)); gl_FragColor = vec4(col, A) * uA.y;`,
      { vs: 'if (position.x < 5.) { float ww = uA.w * (sin(p.y * 4. + uTime * 3.1 + uA.z) + sin(p.x * 5. - uTime * 2.5 + uA.z)); p *= 1. + ww; }',
        mv: 'if (position.x > 5.) { float hp = abs(sin(uTime * 5.2 + uA.z)); mv = viewMatrix * vec4((modelMatrix * vec4(0., 0., 0., 1.)).xyz + vec3(0., 1.6 + .16 * hp, 0.), 1.); mv.xy += vec2(position.x - 10., position.y) * vec2(.33 - .03 * hp, .36 + .03 * hp) * uA.y; mv.xyz *= 1. - 1.1 / length(mv.xyz); }' })), 8); this.m.frustumCulled = false; this.m.userData.C = new T.Color();
    this.sh = veil(flat(), once('mzbubS', () => glass(`float r = length(vUv * 2. - 1.), px = fwidth(r), sh = pow(smoothstep(.95, .1, r), 1.2) * .36, rg = smoothstep(px, -px, abs(r - .88) - .035) * .7; gl_FragColor = vec4(${lin('#16305a')} * sh * (1. - rg) + mix(uC, vec3(1.), .25) * rg, sh + rg - sh * rg) * uA.x;`, { m: DECAL })), 1); this.sh.userData.C = this.m.userData.C; this.g.add(this.m, this.sh);
  }
  update(dt, time, s) {
    const m = this.take(s); if (m.color !== this.col) this.m.userData.C.set((this.col = m.color) || '#4fc0fb'); const k = sat(m.k), low = m.left < 0.25 ? 1 - m.left / 0.25 : 0, t = time + this.ph, bl = m.left < 0.25 ? 0.5 + 0.5 * Math.sin(time * (14 + 16 * low)) : 0, w = 0.03 * Math.sin(t * 2.9) + low * 0.03 * Math.sin(time * 31), z = pop(k); this.m.scale.set(z * (1 + w), z * (1 - w), z * (1 + w * 0.6)); this.m.position.y = 1; this.m.rotation.y = t * 0.3; this.m.userData.A.set(bl, sat(k * 3), this.ph, 0.013 + 0.012 * low);
    this.sh.position.y = 0.024 - this.g.position.y; this.sh.scale.set(0.72 * z, 1, 0.72 * z); this.sh.userData.A.x = k;
  }
}

// ═════════ 強化 ═════════
const PUP = { plus: '#1f8ff5', long: '#ff8412', skate: '#25b956' };
const pupGeo = id => once('pup' + id, () => { /* 旗標 1：上面浮著的圖示（在著色器裡左右擺、上下浮） */
  const p = new Parts(), c = PUP[id], I = { r: 0.28, e: 0.16, w: 1 }, X = { r: 0.35, e: 0.22, w: 1 }, D = { r: 0.5, e: 0, w: 1 }, T0 = mx(0, 0.66, 0.03, -0.86, 0, 0, 1.1), at = (...q) => T0.clone().multiply(mx(...q));
  p.add(G.lathe([[0.001, 0.07], [0.3, 0.07], [0.37, 0.062], [0.415, 0.035], [0.425, 0], [0.001, 0]], 32), null, c, { r: 0.35, e: 0.25 }).add(G.tor(0.345, 0.032, 6, 32), mx(0, 0.066, 0, PI / 2), '#fff8ea', { r: 0.3, e: 0.35 });
  const both = (fn) => { fn(0.036, -0.05, INK, D); fn(0, 0.03, null, X); }; /* 後面一層粗的深藍底，前面才是顏色 */
  if (id === 'plus') { p.add(new T.SphereGeometry(0.3, 20, 14), at(-0.05, -0.02, -0.12, 0, 0, 0, 1, 0.96, 0.8), '#35a6ff', { r: 0.12, e: 0.2, w: 1 }).add(G.lathe([[0.001, 0.1], [0.075, 0.09], [0.03, 0.02], [0.05, -0.02], [0.001, -0.02]], 16), at(-0.05, 0.28, -0.12), '#1668d8', I).add(G.ball(0.06, 12, 9), at(-0.17, 0.13, 0.1, 0, 0, 0.6, 1.3, 0.8, 0.4), '#ffffff', X);
    both((e, z, k, o) => { const C = k || '#ffffff'; p.add(G.box(0.27 + e * 2, 0.09 + e * 2, 0.09, 0.03, 1), at(-0.115, -0.05, 0.2 + z), C, o).add(G.box(0.09 + e * 2, 0.27 + e * 2, 0.09, 0.03, 1), at(-0.115, -0.05, 0.2 + z), C, o).add(G.box(0.1 + e * 2, 0.36 + e * 2, 0.09, 0.03, 1), at(0.205, -0.03, 0.2 + z), C, o).add(G.box(0.15 + e * 2, 0.085 + e * 2, 0.09, 0.03, 1), at(0.15, 0.09, 0.2 + z, 0, 0, 0.6), C, o); }); }
  else if (id === 'long') both((e, z, k, o) => { const C = k || '#ff8a14'; p.add(G.box(0.44, 0.13 + e * 2, 0.1, 0.04, 1), at(0, 0, z), C, o);
    for (const q of [-1, 1]) { const s = new T.Shape(), w = 0.2 + e * 1.7; s.moveTo(0.19 - e, -w); s.lineTo(0.39 + e * 1.5, 0); s.lineTo(0.19 - e, w); s.closePath(); p.add(new T.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.03, bevelSegments: 3, curveSegments: 4 }).translate(0, 0, -0.025), at(0, 0, z, 0, q < 0 ? PI : 0, 0), C, o); } });
  else { const gr = '#22c45e', wh = '#ffffff'; /* 側面的溜冰鞋：鞋頭朝右，後跟一片大翅膀 */
    both((e, z, k, o) => { const C = k || gr; if (k) z = -0.13; else z = 0; const d = k ? 0.05 : 0.2; p.add(G.box(0.25 + e * 2, 0.4 + e * 2, d, 0.07, 1), at(-0.06, 0.13, z), C, o).add(G.box(0.46 + e * 2, 0.2 + e * 2, d, 0.08, 1), at(0.05, -0.02, z), C, o); for (const x of [-0.1, 0.19]) p.add(G.cyl(0.1 + e, 0.1 + e, k ? 0.05 : 0.17, 20), at(x, -0.215, z, PI / 2), k || '#ff5f9e', o);
      for (let i = 0; i < 3; i++) p.add(G.ball(1, 10, 7), at(-0.27 - e * 0.2, 0.24 - i * 0.1, k ? -0.12 : 0.06, 0, 0, -0.35 + i * 0.22, 0.19 - i * 0.035 + e, 0.062 + e, 0.04), k || wh, o); });
    p.add(G.box(0.3, 0.075, 0.23, 0.03, 1), at(-0.06, 0.32, 0), wh, X).add(G.box(0.5, 0.055, 0.22, 0.02, 1), at(0.05, -0.115, 0), wh, X); for (const y of [0.1, 0.19]) p.add(G.box(0.15, 0.04, 0.05, 0.015, 1), at(0.0, y, 0.1, 0, 0, -0.3), wh, X); for (const x of [-0.1, 0.19]) p.add(G.cyl(0.04, 0.04, 0.2, 12), at(x, -0.215, 0, PI / 2), wh, X); }
  return p.done();
});
const pupMat = () => once('pupM', () => solid('pup', { vsHead: ROT, vsN: 'if (aP.w > .5) objectNormal.xz = r2(objectNormal.xz, .34 * sin(uTime * 1.9));', vs: 'if (aP.w > .5) { transformed.xz = r2(transformed.xz, .34 * sin(uTime * 1.9)); transformed.y += .045 * sin(uTime * 3.1); }' }));
export class PowerUp extends Prop {
  constructor(id = 'plus') {
    super({ k: 1 }); this.id = id; this.m = hard(pupGeo(id), pupMat()); this.ray = veil(once('pupRay', () => new T.CylinderGeometry(0.46, 0.38, 0.8, 36, 1, true).translate(0, 0.44, 0)), once('pupRayM', () => glass('float y = saturate(vUv.y), f = abs(dot(normalize(vN), normalize(vV))), a = pow(1. - y, 1.6) * (.7 + .3 * sin(vUv.x * 50. + uTime * 1.7)) * smoothstep(.05, .7, f) * .55 * uA.x; gl_FragColor = vec4(uC * a, a * .5);', { m: { side: T.DoubleSide } })), 5);
    this.pad = veil(flat(), once('pupPad', () => glass('float r = length(vUv * 2. - 1.), a = smoothstep(1., .5, r) * (.42 + .14 * sin(uTime * 4.)) * uA.x; gl_FragColor = vec4(uC * a, a);', { m: DECAL })), 1); this.ray.userData.C = this.pad.userData.C = new T.Color(PUP[id]); this.pad.scale.set(0.62, 1, 0.62); this.g.add(this.m, this.ray, this.pad);
  }
  update(dt, time, s) { const k = this.take(s).k; this.m.scale.setScalar(pop(k)); this.ray.userData.A.x = this.pad.userData.A.x = sat(k); this.pad.position.y = 0.022 - this.g.position.y; }
}

// ═════════ 空投預告 ═════════
export class Mark extends Prop {
  constructor(cell = 1.3) {
    super({ k: 1, t: 0 }); this.cell = cell; this.m = veil(flat(), once('mzmark', () => glass(`vec2 q = vUv * 2. - 1.; float r = length(q), px = fwidth(r), t = uA.y, a = 0.; vec3 c = vec3(0.);
      vec2 b = abs(q) - mix(.30, .74, t) + .12; float d = length(max(b, 0.)) + min(max(b.x, b.y), 0.) - .12, soft = mix(.30, .03, t), sh = smoothstep(soft, -soft, d) * mix(.30, .62, t); c = ${lin('#1b2450')} * sh; a = sh; /* 箱子的影子：越來越大、越來越清楚 */
      float R = mix(.93, .62, t), an = atan(q.y, q.x) / 6.28318, st = smoothstep(-.2, .2, sin((an * 10. + uTime * .5) * 6.28318)), rg = smoothstep(px, -px, abs(r - R) - .075), out1 = smoothstep(px, -px, abs(r - R) - .108); vec3 rc = mix(${lin('#7a3cf0')}, ${lin('#ffffff')}, st);
      c = mix(c, ${lin('#2a1f5c')}, out1); a = max(a, out1); c = mix(c, rc, rg); float cr = smoothstep(px, -px, max(min(abs(q.x), abs(q.y)) - .035, abs(r - R) - .15)) * (1. - rg); c = mix(c, vec3(1.), cr); a = max(a, cr); a *= 1.; gl_FragColor = vec4(c, a) * uA.x;`, { m: DECAL })), 1); this.g.add(this.m);
  }
  update(dt, time, s) { const m = this.take(s), z = this.cell * 0.5 * lerp(1.25, 1, easeOut(m.k)); this.m.scale.set(z, 1, z); this.m.position.y = 0.026 - this.g.position.y; this.m.userData.A.set(sat(m.k), sat(m.t), 0, 0); }
}

// ═════════ 一次性特效 ═════════
const HID = new T.Matrix4().makeScale(0, 0, 0);
class Swarm { /* 固定數量的小東西，欄位一開始就建好重複用 */
  constructor(geo, mat, n, cast) { const m = (this.m = new T.InstancedMesh(geo, mat, n)); m.instanceColor = new T.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3); m.instanceMatrix.setUsage(T.DynamicDrawUsage); m.frustumCulled = false; m.castShadow = cast; m.visible = false; this.i = 0; this.p = Array.from({ length: n }, () => ({ on: false, t: 0, life: 1, dl: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, g: 0, d: 0, s: 1, sx: 1, sy: 1, sz: 1, rx: 0, ry: 0, rz: 0, wx: 0, wy: 0, wz: 0, in: 0 })); for (let i = 0; i < n; i++) m.setMatrixAt(i, HID); }
  add(c, x, y, z, vx, vy, vz, s, life) { const i = this.i, p = this.p[i]; this.i = (i + 1) % this.p.length; p.on = true; p.t = p.dl = p.g = p.d = p.wx = p.wy = p.wz = p.in = 0; p.sx = p.sy = p.sz = 1; p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz; p.s = s; p.life = life; C1.set(c); this.m.instanceColor.setXYZ(i, C1.r, C1.g, C1.b); this.m.instanceColor.needsUpdate = true; this.m.visible = true; return p; }
  update(dt) {
    if (!this.m.visible) return; let live = 0; const L = this.p, m = this.m; for (let i = 0; i < L.length; i++) { const p = L[i]; if (!p.on) continue; live = i + 1; if (p.dl > 0) { p.dl -= dt; m.setMatrixAt(i, HID); continue; } p.t += dt; const u = p.t / p.life; if (u >= 1) { p.on = false; m.setMatrixAt(i, HID); continue; }
      const k = Math.exp(-p.d * dt); p.vx *= k; p.vz *= k; p.vy = p.vy * (p.d ? Math.exp(-p.d * 0.5 * dt) : 1) - p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.g && p.y < 0.05 && p.vy < 0) { p.y = 0.05; p.vy *= -0.35; p.vx *= 0.6; p.vz *= 0.6; } p.rx += p.wx * dt; p.ry += p.wy * dt; p.rz += p.wz * dt;
      const z = p.s * (p.in ? smooth(0, 0.3, u) * (1 - 0.5 * u) : sat(u * 14 + 0.3) * (u > 0.6 ? 1 - ((u - 0.6) / 0.4) ** 2 : 1)); M1.compose(V1.set(p.x, p.y, p.z), Q1.setFromEuler(E1.set(p.rx, p.ry, p.rz)), S1.set(z * p.sx, z * p.sy, z * p.sz)); m.setMatrixAt(i, M1); }
    m.instanceMatrix.needsUpdate = true; m.count = live; if (!live) { m.visible = false; this.i = 0; }
  }
}
const RING = 0, FLAT = 1, GLOW = 2; /* 面向鏡頭的環、水平的環、面向鏡頭的光暈 */
class Rings {
  constructor(n = 72) {
    this.n = n; this.i = 0; this.p = Array.from({ length: n }, () => ({ on: false, t: 0, dl: 0, life: 1, s0: 1, s1: 1, vy: 0 })); const g = (this.geo = new T.InstancedBufferGeometry()), at = k => { const a = new T.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(T.DynamicDrawUsage); g.setAttribute(k, a); return a; }; g.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = n; this.P = at('iP'); this.C = at('iC');
    this.m = new T.Mesh(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, premultipliedAlpha: true, fog: false, side: T.DoubleSide, ...DECAL, /* iC.w＝種類＋進度 */
      vertexShader: 'attribute vec4 iP, iC; varying vec2 q; varying vec4 c; void main(){ q = position.xy; c = iC; vec4 m; if (floor(iC.w) == 1.) m = viewMatrix * vec4(iP.x + q.x * iP.w, iP.y, iP.z - q.y * iP.w, 1.); else { m = viewMatrix * vec4(iP.xyz, 1.); m.xy += q * iP.w; m.z += .6; } gl_Position = projectionMatrix * m; if (iP.w <= 0.) gl_Position = vec4(9., 9., 9., 1.); }',
      fragmentShader: `varying vec2 q; varying vec4 c; ${SATU} void main(){ float k = floor(c.w), u = fract(c.w), r = length(q), px = fwidth(r) + .001; if (k > 1.5) { float a = pow(smoothstep(1., 0., r), 1.6) * (1. - u) * .55; gl_FragColor = vec4(c.rgb * a, a * .5); return; } float w = .10 * (1. - u) + .014, d = abs(r - .97 + w) - w, a = smoothstep(px, -px, d) * (1. - u * u); vec3 o = mix(c.rgb, vec3(1.1), .75 * smoothstep(-w * .2, -w * .9, d)); gl_FragColor = vec4(o * a, a); }` })); this.m.frustumCulled = false; this.m.renderOrder = 10; this.m.visible = false;
  }
  add(kind, c, x, y, z, s0, s1, life, dl = 0, vy = 0) { const i = this.i, p = this.p[i], f = i * 4, P = this.P.array, C = this.C.array; this.i = (i + 1) % this.n; p.on = true; p.t = 0; p.dl = dl; p.life = life; p.s0 = s0; p.s1 = s1; p.vy = vy; p.k = kind; C1.set(c); P[f] = x; P[f + 1] = y; P[f + 2] = z; P[f + 3] = dl > 0 ? 0 : s0; C[f] = C1.r; C[f + 1] = C1.g; C[f + 2] = C1.b; C[f + 3] = kind; this.P.needsUpdate = this.C.needsUpdate = true; this.m.visible = true; }
  update(dt) { if (!this.m.visible) return; let live = false; const P = this.P.array, C = this.C.array; for (let i = 0; i < this.n; i++) { const p = this.p[i], f = i * 4; if (!p.on) continue; live = true; if (p.dl > 0) { p.dl -= dt; continue; } p.t += dt; const u = p.t / p.life; if (u >= 1) { p.on = false; P[f + 3] = 0; continue; } P[f + 1] += p.vy * dt; P[f + 3] = lerp(p.s0, p.s1, easeOut(u)); C[f + 3] = p.k + Math.min(0.998, u); } this.P.needsUpdate = this.C.needsUpdate = true; if (!live) this.m.visible = false; }
}
const CANDYS = ['#ff5f9e', '#24bfb0', '#ff9a2e', '#9566ff', '#ffd23f', '#fff6e4'], GOLDS = ['#ffb40f', '#ffe27a', '#ffb40f', '#f0284f'];
export class Fx {
  constructor() {
    this.g = new T.Group(); this.r = rng32(19); const inst = (k, o) => toy({ vertexColors: false, key: 'mz-' + k, rim: 1, ...o });
    this.paper = new Swarm(surf(6, 3, (u, v, o) => { const x = u - 0.5, y = v - 0.5; o.set(x, 0.28 * (0.25 - x * x) * 1.6, y * 0.72); }, false), inst('paper', { roughness: 0.5, side: T.DoubleSide, fsN: 'totalEmissiveRadiance += diffuseColor.rgb * .16;' }), 420, false); /* 捲捲的包裝紙片；拉長就是緞帶 */
    this.star = new Swarm(pillow(5, 0.52, 0.36, 30, 2), inst('star', { roughness: 0.35, fsN: 'totalEmissiveRadiance += diffuseColor.rgb * .34;' }), 180, false); this.ball = new Swarm(new T.SphereGeometry(1, 12, 9), inst('ball', { roughness: 0.15, rim: 1.6, fsN: 'totalEmissiveRadiance += diffuseColor.rgb * .22;' }), 200, false); this.ring = new Rings(); this.g.add(this.paper.m, this.star.m, this.ball.m, this.ring.m);
  }
  crate(x, z, gold) {
    const r = this.r, C = gold ? GOLDS : CANDYS, off = Math.floor(r() * 6); for (let i = 0; i < 15; i++) { const a = ((i + r()) / 15) * TAU, v = 1.8 + r() * 2.8, rb = i % 5 === 4, p = this.paper.add(C[(i + off) % C.length], x + Math.cos(a) * 0.3, 0.3 + r() * 0.35, z + Math.sin(a) * 0.3, Math.cos(a) * v, 3.4 + r() * 3.6, Math.sin(a) * v, 0.3 + r() * 0.16, 0.65 + r() * 0.35); p.g = 11; p.d = 1.6; p.rx = r() * 6; p.ry = r() * 6; p.wx = 5 + r() * 9; p.wz = (r() - 0.5) * 16; if (rb) { p.sx = 2; p.sz = 0.5; } }
    for (let i = 0; i < (gold ? 9 : 5); i++) { const a = r() * TAU, v = 1.4 + r() * 1.8, p = this.star.add(gold ? GOLDS[i % 4] : i % 2 ? '#ffd23f' : '#fff3c4', x, 0.6, z, Math.cos(a) * v, 4.6 + r() * 2.4, Math.sin(a) * v, gold ? 0.18 : 0.14, 0.6 + r() * 0.25); p.g = 11; p.rx = -0.8; p.wz = (r() - 0.5) * 14; }
    this.ring.add(FLAT, gold ? '#ffb40f' : '#ff7eb6', x, 0.05, z, 0.35, gold ? 1.05 : 0.85, 0.3); if (gold) this.ring.add(GLOW, '#ffb40f', x, 0.6, z, 0.8, 1.3, 0.3);
  }
  pop(x, y, z, color = '#5cc2f7') {
    const r = this.r; this.ring.add(RING, color, x, y, z, 0.8, 1.35, 0.26); this.ring.add(RING, '#ffffff', x, y, z, 0.6, 1.02, 0.22, 0.05);
    for (let i = 0; i < 18; i++) { const b = 1 - (2 * (i + 0.5)) / 18, a = i * 2.39996, q = Math.sqrt(1 - b * b), v = 2.6 + r() * 1.8, p = this.ball.add(i % 3 === 0 ? color : i % 3 === 1 ? '#8fdcff' : '#e2f8ff', x + Math.cos(a) * q * 0.75, y + b * 0.75, z + Math.sin(a) * q * 0.75, Math.cos(a) * q * v, b * v + 1.4, Math.sin(a) * q * v, 0.06 + r() * 0.055, 0.4 + r() * 0.25); p.g = 9; p.d = 1.5; }
  }
  pick(x, z, id = 'plus') { const c = PUP[id] || PUP.plus, r = this.r; for (let i = 0; i < 3; i++) this.ring.add(FLAT, i === 1 ? '#fff8ea' : c, x, 0.12, z, 0.45, 0.78, 0.55, i * 0.1, 2.7); for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU, p = this.star.add(i % 3 ? c : '#fff3c4', x + Math.cos(a) * 0.6, 0.2 + r() * 0.2, z + Math.sin(a) * 0.6, 0, 2.2 + r() * 1.6, 0, 0.11 + r() * 0.05, 0.5 + r() * 0.25); p.dl = r() * 0.15 + 0.0001; p.rx = -0.8; p.wz = 6; } }
  trap(x, z, color = '#5cc2f7') { /* 水花從外面往內收，剛好收成泡泡的大小 */
    const r = this.r, L = 0.26; for (let i = 0; i < 20; i++) { const b = 1 - (2 * (i + 0.5)) / 20, a = i * 2.39996, q = Math.sqrt(1 - b * b), R0 = 1.4 + r() * 0.2, v = (R0 - 1) / L, p = this.ball.add(i % 3 ? '#8fdcff' : color, x + Math.cos(a) * q * R0, Math.max(0.1, 1 + b * R0), z + Math.sin(a) * q * R0, -Math.cos(a) * q * v, -b * v * 0.9, -Math.sin(a) * q * v, 0.06 + r() * 0.04, L + r() * 0.05); p.in = 1; }
    this.ring.add(RING, '#8fdcff', x, 1, z, 1.35, 1, 0.24); this.ring.add(RING, color, x, 1, z, 1, 1.12, 0.2, 0.22);
  }
  update(dt) { this.paper.update(dt); this.star.update(dt); this.ball.update(dt); this.ring.update(dt); }
  dispose() { this.g.parent?.remove(this.g); for (const q of [this.paper, this.star, this.ball, this.ring]) { q.m.geometry.dispose(); q.m.material.dispose(); if (q.m.isInstancedMesh) q.m.dispose(); } }
}

// 開場先把材質編好，第一次出現才不會卡
export function warmMaze(stage) {
  const g = new T.Group(), cr = new Crates({ max: 4 }), fx = new Fx(), dg = new Danger(), bl = new Blast().fire({}), all = [new Board({ cols: 3, rows: 3, pillars: [[1, 1]] }), new Balloon(), new Bubble(), new PowerUp('plus'), new PowerUp('long'), new PowerUp('skate'), new Mark()];
  cr.set([{ id: 1, x: 0, z: 0, y: 2, chute: 1 }]); cr.update(0.1, 1); dg.set([{ x: 0, z: 0, k: 1 }]); dg.update(0.1); fx.crate(0, 0, true); fx.pop(0, 1, 0); fx.update(0.02); for (const p of all) p.update(0.016, 1, { k: 1 }); all.push(cr, fx, bl, dg); for (const p of all) { p.g.visible = true; g.add(p.g); }
  const rt = stage.r.getRenderTarget(); stage.scene.add(g); stage.r.setRenderTarget(stage.pipe.main || null); stage.r.compile(stage.scene, stage.dir.cam); stage.r.setRenderTarget(rt); stage.scene.remove(g); for (const p of all) p.dispose();
}
