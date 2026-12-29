// 撒豆驅鬼（節分の豆まき）的 3D 美術：神社的院子與鳥居、鬼（小鬼、中鬼、大鬼）、福神、豆子、豆枡、補豆台、記號與血條、一次性特效。介面寫在各類別上面。
// 規則檔（games/setsubun.js）不能直接 import 這個檔，一律從 view(V) 的 V.SB 拿。前面的小工具跟 kingyokit.js 同一套做法。
import { T, SHARED } from './stage.js';
import { toy, G, mx, NOISE } from './geo.js';
import { icon } from './icons.js';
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
const solid = (key, o = {}) => toy({ rim: 1.15, ...o, key: 'sb-' + key, vsHead: P_VS + (o.vsHead || ''), vs: P_V + (o.vs || ''), fsHead: 'varying vec4 vP; varying vec3 vO;' + GOLD + (o.fsHead || ''), fsN: P_N + (o.fsN || '') });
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

const INK = '#2a1c33', VER = '#e2482c', WOOD = '#d79a58', WOOD2 = '#efc58a', BEAN = '#ffdf86', CREAM = '#fff3dc';
const inst = (geo, mat, n, cast = true) => { const m = new T.InstancedMesh(geo, mat, n); m.instanceMatrix.setUsage(T.DynamicDrawUsage); m.frustumCulled = false; m.castShadow = cast; m.receiveShadow = cast; m.count = 0; return m; };
const attr = (geo, name, n, k) => { const a = new T.InstancedBufferAttribute(new Float32Array(n * k), k).setUsage(T.DynamicDrawUsage); geo.setAttribute(name, a); return a; };


const mul = (a, ...q) => a.clone().multiply(mx(...q));
// 圖示貼圖（非同步載入，載好才顯示）
const iconMat = name => once('icon-' + name, () => { const t = new T.Texture(); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; const m = new T.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, fog: false, visible: false }); if (typeof Image !== 'undefined') { const im = new Image(); im.onload = () => { const c = document.createElement('canvas'); c.width = c.height = 256; c.getContext('2d').drawImage(im, 0, 0, 256, 256); t.image = c; t.needsUpdate = true; m.visible = true; }; let v = icon(name).replace(/<svg\b/, '<svg width="256" height="256"'); if (!/xmlns=/.test(v)) v = v.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"'); im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(v); } return m; });

// ═════════ 神社的院子 ═════════
// new Court({ hw, hd, doors, stands })：石板地、玉垣（紅柱子的矮籬）、北邊正中間的鳥居（神明的入口，只當背景）、鬼闖進來的木門、四盞篝火、兩個補豆台。doors：[[x, z, 往場外的方向 x, z]…]；stands：[[x, z]…]
// update(dt, time, { call }) call：有人沒豆子了，補豆台的牌子招手
const toriiGeo = (W, H, rope) => { // 兩根柱子、笠木、貫；原點在地面中央，面向 ±Z
  const p = new Parts(), O = { r: 0.42, e: 0.1, ao: 0.12 }, w2 = W / 2, r = H * 0.052; for (const s of [-1, 1]) p.add(G.cyl(r * 0.86, r, H * 0.93, 18), mx(s * w2 * 0.98, H * 0.465, 0, 0, 0, s * 0.03), VER, O).add(G.cyl(r * 1.35, r * 1.45, H * 0.09, 18), mx(s * w2, H * 0.045, 0), INK, { r: 0.6 });
  const beam = (y, len, h, d, c, lift) => p.add(surf(4, 18, (u, v, o) => { const a = u * TAU + PI / 4, x = (v - 0.5) * len, k = (Math.abs(x) / (len / 2)) ** 2.4 * lift; o.set(x, y + k + Math.sign(Math.sin(a)) * h / 2, Math.sign(Math.cos(a)) * d / 2); }), null, c, O).add(G.box(0.02, h, d, 0.008, 1), mx(-len / 2, y + lift, 0), c, O).add(G.box(0.02, h, d, 0.008, 1), mx(len / 2, y + lift, 0), c, O);
  beam(H * 0.985, W * 1.46, H * 0.05, r * 3.4, INK, H * 0.055); beam(H * 0.925, W * 1.38, H * 0.07, r * 2.7, VER, H * 0.05); p.add(G.box(W * 1.18, H * 0.06, r * 1.5, 0.03, 1), mx(0, H * 0.72, 0), VER, O).add(G.box(W * 0.07, H * 0.14, r * 1.3, 0.03, 1), mx(0, H * 0.82, 0), VER, O);
  if (rope) { const y = H * 0.66, R = H * 0.038; p.add(surf(8, 60, (u, v, o) => { const x = (v - 0.5) * W * 0.94, a = u * TAU, tw = 1 + 0.2 * Math.sin(v * 62 + a * 2), rr = R * (0.55 + 0.75 * Math.sin(v * PI)) * tw; o.set(x, y - 0.24 * Math.sin(v * PI) + Math.sin(a) * rr, r * 1.7 + Math.cos(a) * rr); }), null, '#f0d28a', { r: 0.8, e: 0.12 }); // 注連繩和紙垂
    for (const [x, s] of [[-0.33, 0.9], [-0.11, 1], [0.11, 1], [0.33, 0.9]]) for (let i = 0; i < 3; i++) p.add(G.box(0.15, 0.17, 0.02, 0.006, 1), mx(x * W + (i % 2 ? 0.055 : -0.03), y - 0.42 * s - i * 0.15, r * 1.8, 0, 0, 0.12 * (i % 2 ? 1 : -1)), '#fffaf0', { r: 0.7, e: 0.25 }); }
  return p.done();
};
// 木門（木戸）：兩根粗柱子、兩片往外推開的木板門。原點在門檻中央，往場外是 −Z；沒有門楣，大鬼才擠得過來
const kidoGeo = () => { const p = new Parts(), W = { r: 0.7, e: 0.05, ao: 0.2 }, D = '#7a4c30', L = '#a9703f'; for (const s of [-1, 1]) { p.add(new T.BoxGeometry(0.3, 1.55, 0.3), mx(s * 1.24, 0.775, 0), D, W).add(new T.ConeGeometry(0.31, 0.24, 4).rotateY(PI / 4), mx(s * 1.24, 1.66, 0), INK, { r: 0.6 }).add(new T.BoxGeometry(0.36, 0.12, 0.36), mx(s * 1.24, 0.06, 0), '#8f8798', { r: 0.8 }); const M = mx(s * 1.12, 0, -0.1, 0, s * 1.02, 0); for (let i = 0; i < 4; i++) p.add(G.box(0.255, 1.12 + (i % 2) * 0.05, 0.07, 0.02, 1), mul(M, -s * (0.14 + i * 0.262), 0.66, 0), i % 2 ? L : '#bb8049', W); for (const y of [0.36, 0.98]) p.add(new T.BoxGeometry(1.06, 0.12, 0.13), mul(M, -s * 0.53, y, 0), D, W); p.add(G.tor(0.09, 0.022, 6, 14), mul(M, -s * 0.93, 0.68, 0.06), '#3c3550', { r: 0.4, m: 0.3 }); } return p.done(); };
const fireGeo = () => once('kagari', () => { const p = new Parts(), I = { r: 0.5, m: 0.2 }; for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU; p.add(tube([[Math.cos(a) * 0.36, 0, Math.sin(a) * 0.36], [Math.cos(a) * 0.05, 0.62, Math.sin(a) * 0.05], [-Math.cos(a) * 0.22, 1.0, -Math.sin(a) * 0.22]], 0.032, 8, 6), null, '#3c3550', I); } for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU; p.add(tube([[Math.cos(a) * 0.12, 0.86, Math.sin(a) * 0.12], [Math.cos(a) * 0.29, 0.98, Math.sin(a) * 0.29], [Math.cos(a) * 0.34, 1.22, Math.sin(a) * 0.34]], 0.02, 6, 5), null, '#3c3550', I); } p.add(G.tor(0.34, 0.03, 6, 24), mx(0, 1.2, 0, PI / 2), '#3c3550', I); for (let i = 0; i < 5; i++) p.add(G.cyl(0.055, 0.055, 0.5, 7), mx(0, 1.04 + i * 0.03, 0, PI / 2 - 0.2, i * 1.3, 0), '#8a4a26', { r: 0.8, e: 0.5 }); return p.done(); });
const masuBig = (p, x, y, z, s) => { const O = { r: 0.55, e: 0.08, ao: 0.15 }, t = 0.1, w = 1; const M = mx(x, y, z, 0, 0, 0, s); for (const q of [-1, 1]) p.add(G.box(w, 0.55, t, 0.025, 1), mul(M, 0, 0.275, q * (w - t) / 2), WOOD2, O).add(G.box(t, 0.55, w - 2 * t + 0.02, 0.025, 1), mul(M, q * (w - t) / 2, 0.275, 0), '#f6d5a0', O); const r = rng32(5); p.add(new T.SphereGeometry(0.52, 18, 8, 0, TAU, 0, PI / 2), mul(M, 0, 0.4, 0, 0, 0, 0, 0.82, 0.62, 0.82), '#e8b84e', { r: 0.6, e: 0.2 }); for (let i = 0; i < 46; i++) { const a = i * 2.4, d = Math.sqrt((i + 0.5) / 46) * 0.42; p.add(new T.SphereGeometry(0.078, 6, 4), mul(M, Math.cos(a) * d, 0.42 + 0.3 * Math.sqrt(1 - (d / 0.5) ** 2), Math.sin(a) * d, r() * 3, r() * 3, 0, 1, 0.85, 1.05), i % 3 ? BEAN : '#ffcf5e', { r: 0.45, e: 0.3 }); } };
const standGeo = () => once('stand', () => { const p = new Parts(), O = { r: 0.6, e: 0.05, ao: 0.2 }; p.add(G.box(1.5, 0.5, 0.95, 0.06, 1), mx(0, 0.25, 0), WOOD, O).add(G.box(1.62, 0.09, 1.08, 0.04, 1), mx(0, 0.53, 0), '#fff6e4', { r: 0.7, e: 0.1 }); for (let i = 0; i < 5; i++) p.add(G.box(0.3, 0.32, 0.04, 0.02, 1), mx(-0.6 + i * 0.3, 0.37, 0.53, -0.06), i % 2 ? '#fff6e4' : '#6a3aa8', { r: 0.7, e: 0.12 }); masuBig(p, 0, 0.57, 0, 0.92); return p.done(); }); // 白木的三方台、紫白的布，上面一個裝滿福豆的大枡
const boardGeo = () => once('board', () => new Parts().add(G.cyl(0.05, 0.06, 0.62, 10), mx(0, 0.26, -0.03), '#c98f56', { r: 0.6 }).add(G.cyl(0.54, 0.54, 0.1, 40), mx(0, 0.98, 0, PI / 2), '#fff8ea', { r: 0.4, e: 0.22 }).add(G.cyl(0.47, 0.47, 0.03, 40), mx(0, 0.98, 0.05, PI / 2), '#6a3aa8', { r: 0.4, e: 0.3 }).done());
export class Court {
  constructor({ hw = 8.5, hd = 5.4, doors = [], stands = [] } = NONE) {
    this.g = new T.Group(); this.own = []; this.s = { call: 0 }; this.call = 0; this.t = 0; const mesh = (geo, mat, cast = true, own = true) => { const e = new T.Mesh(geo, mat); e.castShadow = cast; e.receiveShadow = true; this.g.add(e); if (own) this.own.push(geo); return e; }, B = 0.42;
    this.fm = toy({ key: 'sb-floor', vertexColors: false, color: '#ffffff', roughness: 0.82, rim: 0.2, world: true, fs: `vec2 p = vW.xz, HW = vec2(${hw.toFixed(2)}, ${hd.toFixed(2)}); float path = 1. - smoothstep(1.55, 1.6, abs(p.x)); /* 只有鳥居前面是參道 */
        vec2 g = p / vec2(1.42, .95); float row = floor(g.y); g.x += mod(row, 2.) * .5; vec2 id = vec2(floor(g.x), row), f = fract(g) - .5; vec2 q = (abs(f) - .5) * vec2(1.42, .95) + .16; float d = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - .13, px = fwidth(p.x) * 1.2; float h = h21(id + 3.), tile = smoothstep(px, -px, d + .005);
        vec3 a = mix(${lin('#d9cfd6')}, ${lin('#efe6e4')}, h), b = mix(${lin('#ffe9bf')}, ${lin('#fff4d8')}, h); vec3 c = mix(a, b, path); c *= .97 + .06 * vn(p * 3.); float ed = smoothstep(-.05, -.01, d); c *= 1. - .10 * ed; vec3 gr = mix(${lin('#a59bb0')}, ${lin('#a9bb7c')}, smoothstep(.45, .75, vn(p * .8 + 5.)) * .8); /* 石縫：有的長青苔 */
        c = mix(mix(gr, c, .3), c, tile); float e = min(HW.x - abs(p.x), HW.y - abs(p.y)); c *= .86 + .14 * smoothstep(0., .5, e); diffuseColor.rgb = c;`, fsN: 'totalEmissiveRadiance += diffuseColor.rgb * vec3(.32, .27, .27);' }); /* 自己亮一點：傍晚的主光很斜，地面會太暗，跟外面的石板接不起來 */
    this.floor = mesh(new T.PlaneGeometry(hw * 2, hd * 2).rotateX(-PI / 2), this.fm, false); this.floor.position.y = 0.004;
    // 一圈石頭基座；北邊和兩側是紅柱子的玉垣，門口留空，南邊只有矮石頭
    const p = new Parts(), S = { r: 0.75, e: 0.02, ao: 0.15 }, blk = (x, z, w, d, h) => p.add(G.box(w - 0.04, h + 0.1, d, 0.07, 1), mx(x, h / 2 - 0.05, z), (Math.round(x * 7 + z * 13) & 1) ? '#cfc6cf' : '#bdb4c4', S), gN = 1.75, gD = 1.28, posts = [];
    const run = (x0, z0, x1, z1, h, skip) => { const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(L / 1.3)), ax = Math.abs(x1 - x0) > 0.1; for (let i = 0; i < n; i++) { const u = (i + 0.5) / n, x = lerp(x0, x1, u), z = lerp(z0, z1, u); blk(x, z, ax ? L / n : B, ax ? B : L / n, h); if (!skip) for (let j = 0; j < 3; j++) { const v = (i + (j + 0.5) / 3) / n; posts.push([lerp(x0, x1, v), h, lerp(z0, z1, v)]); } } if (!skip) for (const y of [0.26, 0.5]) p.add(new T.BoxGeometry(ax ? L : 0.07, 0.07, ax ? 0.07 : L), mx((x0 + x1) / 2, h + y, (z0 + z1) / 2), VER, { r: 0.45, e: 0.08 }); };
    const X = hw + B / 2, Z = hd + B / 2, sz = stands.length ? stands[0][1] : 99; const cut = (a, b, holes, fn) => { let c = a; for (const [m, h] of holes.sort((u, v) => u[0] - v[0])) { if (m - h - c > 0.3) fn(c, m - h); c = m + h; } if (b - c > 0.3) fn(c, b); }; /* 一排籬笆挖掉幾個缺口 */
    cut(-X, X, [[0, gN], ...doors.filter(d => d[3]).map(d => [d[0], gD])], (a, b) => run(a, -Z, b, -Z, 0.24)); for (const q of [-1, 1]) { cut(-hd, sz < 90 ? sz - 0.95 : hd, doors.filter(d => d[2] === q).map(d => [d[1], gD]), (a, b) => run(q * X, a, q * X, b, 0.22)); if (sz < 90) run(q * X, sz + 0.95, q * X, hd, 0.2, true); } run(-X, Z, X, Z, 0.16, true);
    p.add(G.box(gN * 2, 0.06, 1.7, 0.02, 1), mx(0, -0.012, -hd - 0.82), '#fbeed6', S); this.wall = mesh(p.done(), base());
    this.pm = inst(once('tama', () => new Parts().add(new T.BoxGeometry(0.17, 0.7, 0.17), mx(0, 0.33, 0), VER, { r: 0.45, e: 0.08, ao: 0.15 }).add(new T.BoxGeometry(0.2, 0.1, 0.2), mx(0, 0.69, 0), INK, { r: 0.6 }).done()), base(), posts.length); this.pm.count = posts.length; posts.forEach((q, i) => this.pm.setMatrixAt(i, M1.makeTranslation(...q))); this.g.add(this.pm);
    const t0 = mesh(once('toriiN', () => toriiGeo(4.3, 4.5, true)), base(), true, false); t0.position.set(0, 0, -hd - 0.95); if (doors.length) { const dm = (this.dm = inst(once('kido', kidoGeo), base(), doors.length)); dm.count = doors.length; doors.forEach(([x, z, ox, oz], i) => { M1.compose(V1.set(x + ox * B / 2, 0, z + oz * B / 2), Q1.setFromEuler(E1.set(0, Math.atan2(-ox, -oz), 0)), S1.setScalar(1)); dm.setMatrixAt(i, M1); const e = veil(flat(), once('gloom', () => glass(`vec2 q = vUv * 2. - 1.; float r = length(q) + (vn(q * 2.4 + uTime * .35) - .5) * .35; float a = smoothstep(1., .2, r) * .62; gl_FragColor = vec4(${lin('#2a1c4a')} * a, a);`, { m: DECAL })), 1); e.position.set(x + ox * 1.45, 0.02, z + oz * 1.45); e.scale.set(1.45, 1, 1.45); this.g.add(e); }); this.g.add(dm); } this.torii = t0;
    const F = (this.F = [[-hw - 0.75, -hd - 0.75], [hw + 0.75, -hd - 0.75], [-hw - 1.0, hd - 0.5], [hw + 1.0, hd - 0.5]]); this.kg = inst(fireGeo(), base(), 4, false); this.kg.count = 4; F.forEach((f, i) => this.kg.setMatrixAt(i, M1.makeTranslation(f[0], 0, f[1]))); this.g.add(this.kg);
    const fg = new T.InstancedBufferGeometry(); fg.setAttribute('position', new T.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 2, 0, -1, 2, 0], 3)); fg.setIndex([0, 1, 2, 0, 2, 3]); const ip = new T.InstancedBufferAttribute(new Float32Array(16), 4); F.forEach((f, i) => ip.setXYZW(i, f[0], 1.08, f[1], i * 3.7)); fg.setAttribute('iP', ip); fg.instanceCount = 4; this.own.push(fg); // 火焰：面向鏡頭
    const fm = once('flame', () => new T.ShaderMaterial({ transparent: true, depthWrite: false, premultipliedAlpha: true, fog: false, toneMapped: false, uniforms: { uTime: SHARED.uTime }, vertexShader: 'attribute vec4 iP; varying vec2 q; varying float s; void main(){ q = position.xy; s = iP.w; vec4 m = viewMatrix * vec4(iP.xyz, 1.); m.xy += q * vec2(.62, .72); gl_Position = projectionMatrix * m; }',
      fragmentShader: `uniform float uTime; varying vec2 q; varying float s; ${SATU} ${NOISE} void main(){ float y = q.y * .5, t = uTime * 2.6 + s; vec2 p = q; p.x += (vn(vec2(q.x * 2., q.y * 1.6 - t * 1.6) + s) - .5) * 1.0 * y; float w = .62 * pow(saturate(1. - y), .75) * smoothstep(-.1, .16, y) + .02; float d = abs(p.x) - w, a = smoothstep(.10, -.02, d) * step(y, .98), in1 = smoothstep(.02, -.22, d + y * .16), in2 = smoothstep(-.08, -.30, d + y * .32); vec3 c = mix(vec3(1.5, .26, .03), vec3(1.7, .78, .08), in1); c = mix(c, vec3(1.8, 1.45, .55), in2); float gl = exp(-dot(q - vec2(0., .5), q - vec2(0., .5)) * 2.6) * .22; gl_FragColor = vec4(c * a + vec3(1.2, .45, .1) * gl * (1. - a), a * .92); }` })); this.fl = new T.Mesh(fg, fm); this.fl.frustumCulled = false; this.fl.renderOrder = 6; this.g.add(this.fl);
    this.st = stands.map(([x, z]) => ({ x: x + Math.sign(x) * 1.0, z })); if (stands.length) { this.sk = inst(standGeo(), base(), stands.length); this.bd = inst(boardGeo(), base(), stands.length); this.ic = inst(once('iconG', () => new T.PlaneGeometry(0.84, 0.84).translate(0, 0.98, 0.075)), iconMat('beans'), stands.length, false); this.ic.renderOrder = 4; for (const m of [this.sk, this.bd, this.ic]) { m.count = stands.length; this.g.add(m); } this.st.forEach((s, i) => { M1.compose(V1.set(s.x, 0, s.z), Q1.setFromEuler(E1.set(0, -Math.sign(s.x) * 0.5, 0)), S1.setScalar(1.08)); this.sk.setMatrixAt(i, M1); }); }
    const pads = stands.map(([x, z]) => { const e = veil(flat(), once('pad', () => glass(`vec2 q = vUv * 2. - 1.; float r = length(q), px = fwidth(r) * 1.2, an = atan(q.y, q.x) / 6.28318; float rg = smoothstep(px, -px, abs(r - .90) - .035), ds = smoothstep(px, -px, abs(r - .74) - .02) * step(.45, fract(an * 16. + uTime * .25)); float a = max(max(rg, ds) * (.55 + .4 * uA.x), smoothstep(1., .2, r) * (.10 + .22 * uA.x)); gl_FragColor = vec4(mix(${lin('#7a45c0')}, vec3(1.15, .78, .2), uA.x * (.6 + .4 * sin(uTime * 7.))) * a, a);`, { m: DECAL })), 1); e.position.set(x, 0.022, z); e.scale.set(1.35, 1, 1.35); this.g.add(e); return e; }); this.pads = pads; this.pose(0); // 站上去就補豆的圈
  }
  pose(time) { if (!this.bd) return; const c = this.call; this.st.forEach((s, i) => { M1.compose(V1.set(s.x + Math.sign(s.x) * 0.1, 1.0, s.z - 0.45), Q1.setFromEuler(E1.set(-0.42, 0, 0.05 * Math.sin(time * 1.6 + i) + 0.26 * c * Math.sin(time * 7 + i))), S1.setScalar(1.05 + 0.14 * c)); this.bd.setMatrixAt(i, M1); this.ic.setMatrixAt(i, M1); }); this.bd.instanceMatrix.needsUpdate = this.ic.instanceMatrix.needsUpdate = true; }
  update(dt, time, s) { if (s && s.call !== undefined) this.s.call = s.call; this.call = damp(this.call, this.s.call ? 1 : 0, 9, dt); for (const e of this.pads) e.userData.A.x = this.call; this.pose(time); }
  dispose() { this.g.parent?.remove(this.g); for (const g of this.own) g.dispose(); this.fm.dispose(); for (const m of [this.pm, this.dm, this.kg, this.sk, this.bd, this.ic]) m?.dispose(); }
}

// ═════════ 鬼 ═════════
// new Onis(max)：場上全部的鬼。頭（三種）、身體、手、腳、金棒各一個 InstancedMesh，姿勢每格在這裡算。
// 每格 begin() → add({ k: 's'|'m'|'b', c: 0 紅 1 青 2 綠, x, z, yaw, s: 狀態, t: 進入狀態幾秒, hurt: 幾秒前被打, v: 走多快, ph: 走路相位, y, id }, time) → end()
// 狀態：in walk 走路（小鬼舉著雙手、中鬼扛金棒）｜wind 舉棒蓄力｜rest 打下去之後｜proud 得意大笑｜cry 哭著逃跑
export const OK = { s: 1.02, m: 1.32, b: 2.5 };
const SKIN = ['#dd1a2a', '#2558d0', '#159048'].map(c => new T.Color(c)), HAIR = ['#2c3160', '#262a58', '#2a2f5c'].map(c => new T.Color(c));
// 旗標：1 皮膚、2 頭髮、3 虎皮；10 以上是表情零件，照這一隻現在的表情決定畫不畫
const EX = 'float shown(float w, float e){ if (w < 9.5) return 1.; if (w < 10.5) return e < .5 || e > 3.5 ? 1. : 0.; if (w < 11.5) return abs(e - 1.) < .5 ? 1. : 0.; if (w < 12.5) return abs(e - 2.) < .5 ? 1. : 0.; if (w < 13.5) return abs(e - 3.) < .5 ? 1. : 0.; if (w < 14.5) return e < .5 || e > 2.5 ? 1. : 0.; if (w < 15.5) return e > .5 && e < 2.5 ? 1. : 0.; if (w < 16.5) return e < .5 ? 1. : 0.; if (w < 17.5) return e > 1.5 ? 1. : 0.; return abs(e - 1.) < .5 ? 1. : 0.; }'; // e：0 平常、1 被打到（＞＜）、2 大哭、3 得意、4 出力
const oniMat = () => once('oniM', () => knee(solid('oni', { rim: 1.55, vsHead: 'attribute vec4 iC; attribute vec4 iH; varying vec4 vC, vH;' + EX, vs: 'vC = iC; vH = iH; transformed *= shown(aP.w, iH.w);', fsHead: 'varying vec4 vC, vH;',
  fs: `float hw0 = vP.w; if (hw0 > .5 && hw0 < 1.5) { diffuseColor.rgb *= vC.rgb; } else if (hw0 > 1.5 && hw0 < 2.5) diffuseColor.rgb *= vH.rgb; else if (hw0 > 2.5 && hw0 < 3.5) { float an = atan(vO.x, vO.z), y = vO.y; float s = sin(y * 34. + sin(an * 5.) * 1.7 + step(0., sin(an * 2.5)) * 1.8), k = abs(fract(an * 1.6) - .5) * 2.; diffuseColor.rgb = mix(${lin('#ffc21c')}, ${lin('#2e1c2c')}, smoothstep(.05, .25, s - .35 - k * .75)); }`, // 虎皮：黃底黑條紋，條紋一段一段尖尖的
  fsN: 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1., .96, .86), vC.w * .7); totalEmissiveRadiance += diffuseColor.rgb * (.13 + vC.w * .5);' }), 'vP.x'));
const horn = (p, x, y, z, rz, rx, h, r) => p.add(surf(11, 9, (u, v, o) => { const a = u * TAU, q = r * (1 - v) ** 0.72 * (1 + 0.07 * Math.sin(v * 26)), b = v * v * h * 0.16; o.set(-Math.sin(a) * q, v * h, Math.cos(a) * q + b); }), mx(x, y, z, rx, 0, rz), '#ffe07a', { r: 0.32, e: 0.3, top: '#ffb400' });
const headGeo = k => once('oniH' + k, () => { // 原點在脖子，臉朝 +Z
  const p = new Parts(), S = { r: 0.4, w: 1 }, cy = 0.36, big = k === 'b', at = (x, y, z) => { const q = Math.sqrt(Math.max(0, 1 - (x / 0.5) ** 2 - ((y - cy) / 0.42) ** 2)) * 0.44; return z + q; };
  p.add(surf(24, 15, (u, v, o) => { const a = u * TAU, f = v * PI, y = -Math.cos(f), r = Math.sin(f) ** 0.92, j = y < 0 ? 1 + 0.1 * Math.sin(-y * PI) : 1; o.set(Math.sin(a) * r * 0.5 * j, cy + y * 0.42, -Math.cos(a) * r * 0.44 * j); }), null, '#ffffff', S); // 頭：下巴比較寬，胖胖的
  for (const s of [-1, 1]) { p.add(new T.ConeGeometry(0.1, 0.26, 10), mx(s * 0.54, cy + 0.06, -0.02, 0, 0, -s * 1.15, 1, 1, 0.55), '#ffffff', S).add(new T.SphereGeometry(1, 12, 8), mx(s * 0.3, cy - 0.12, at(0.3, cy - 0.12, -0.035), 0, s * 0.6, 0, 0.09, 0.06, 0.05), '#ff9a8a', { r: 0.5, e: 0.12 }); // 尖耳朵、腮紅
    const ex = s * 0.17, ey = cy + 0.07, ez = at(0.17, ey, 0); p.add(new T.SphereGeometry(1, 12, 8), mx(ex, ey, ez - 0.045, 0, s * 0.28, 0, 0.125, 0.14, 0.085), '#fffdf4', { r: 0.2, e: 0.3, w: 10 }).add(new T.SphereGeometry(1, 9, 6), mx(ex - s * 0.022, ey - 0.01, ez + 0.026, 0, s * 0.2, 0, 0.056, 0.07, 0.03), INK, { r: 0.15, w: 10 }).add(new T.SphereGeometry(0.02, 7, 5), mx(ex - s * 0.03, ey + 0.028, ez + 0.055), '#ffffff', { e: 0.8, w: 10 });
    const L = (a, w, r = 0.026) => p.add(tube(a.map(([x, y]) => [ex + s * x, ey + y, ez + 0.012 - Math.abs(x) * 0.12]), r, 8, 5), null, INK, { r: 0.3, w }); L([[0.09, 0.085], [-0.06, 0.0], [0.09, -0.085]], 11, 0.03); L([[-0.1, 0.02], [0, -0.055], [0.1, 0.02]], 12, 0.028); L([[-0.1, -0.03], [0, 0.06], [0.1, -0.03]], 13, 0.03);
    p.add(G.cap(big ? 0.052 : 0.042, 0.17, 3, 7), mx(ex + s * 0.01, ey + 0.165, ez + 0.0, 0, 0, PI / 2 + s * 0.42), INK, { r: 0.6, w: 14 }).add(G.cap(0.036, 0.13, 3, 6), mx(ex, ey + 0.17, ez, 0, 0, PI / 2 - s * 0.45), INK, { r: 0.6, w: 15 }); // 兇的眉毛、八字眉
    p.add(surf(8, 8, (u, v, o) => { const a = u * TAU, q = 0.03 + 0.02 * v; o.set(-Math.sin(a) * q * 1.3, -v * 0.3, Math.cos(a) * q * 0.7); }), mx(ex + s * 0.05, ey - 0.03, ez + 0.03, 0.12, 0, s * 0.1), '#8fdcff', { r: 0.1, e: 0.45, w: 12 }); // 兩道眼淚
    p.add(new T.ConeGeometry(0.042, 0.13, 9), mx(s * 0.125, cy - 0.155, at(0.125, cy - 0.17, 0.018), -0.12, 0, s * 0.08), '#fffaf0', { r: 0.25, e: 0.3 }); } // 往上翹的獠牙
  p.add(new T.SphereGeometry(1, 10, 7), mx(0, cy - 0.045, 0.45, 0, 0, 0, 0.085, 0.07, 0.07), '#ffb9a8', S); const mz = at(0, cy - 0.2, 0);
  p.add(tube([[-0.17, cy - 0.185, mz - 0.03], [-0.08, cy - 0.225, mz + 0.012], [0, cy - 0.21, mz + 0.02], [0.08, cy - 0.225, mz + 0.012], [0.17, cy - 0.185, mz - 0.03]], 0.024, 10, 5), null, INK, { r: 0.3, w: 16 }).add(tube([[-0.1, cy - 0.23, mz], [-0.05, cy - 0.195, mz + 0.01], [0, cy - 0.23, mz + 0.012], [0.05, cy - 0.195, mz + 0.01], [0.1, cy - 0.23, mz]], 0.022, 10, 5), null, INK, { r: 0.3, w: 18 });
  p.add(new T.SphereGeometry(1, 12, 8), mx(0, cy - 0.225, mz - 0.025, -0.25, 0, 0, 0.155, 0.1, 0.055), '#5a1026', { r: 0.4, w: 17 }).add(new T.SphereGeometry(1, 12, 8), mx(0, cy - 0.265, mz + 0.012, -0.25, 0, 0, 0.09, 0.045, 0.03), '#ff7a86', { r: 0.4, e: 0.2, w: 17 });
  const nC = big ? 40 : 27; for (let i = 0; i < nC; i++) { const y = 1 - (i + 0.5) / nC * (big ? 1.55 : 1.08), a = i * 2.39996, q = Math.sqrt(Math.max(0, 1 - y * y)), x = Math.sin(a) * q, z = -Math.cos(a) * q; if (z > 0.35 && y < 0.72 - 0.2 * Math.abs(x)) continue; const r = (big ? 0.15 : 0.125) + 0.02 * Math.sin(i * 5.1); p.add(new T.SphereGeometry(r, big ? 9 : 8, big ? 7 : 5), mx(x * 0.47, cy + y * 0.4 + 0.02, z * 0.42 - 0.02), i % 3 === 0 ? '#c8c8d8' : '#ffffff', { r: 0.6, w: 2 }); } // 捲捲頭
  if (k === 's') horn(p, 0, cy + 0.43, 0.1, 0, 0.14, 0.42, 0.135); else for (const s of [-1, 1]) horn(p, s * (big ? 0.27 : 0.23), cy + (big ? 0.36 : 0.37), 0.1, -s * (big ? 0.34 : 0.24), 0.12, big ? 0.5 : 0.4, big ? 0.14 : 0.115);
  if (big) for (let i = 0; i < 9; i++) { const u = i / 8 - 0.5; p.add(new T.SphereGeometry(0.1, 9, 7), mx(u * 0.78, cy - 0.33 + 0.34 * u * u * 1.6, 0.36 - 0.75 * u * u), '#ffffff', { r: 0.75, w: 2 }); } return p.done(); // 大鬼有一圈鬍子
});
const bodyGeo = () => once('oniB', () => { const p = new Parts(), S = { r: 0.42, w: 1 }, pr = v => { const y = v * 0.62, r = 0.2 + 0.2 * Math.sin(Math.min(1, v * 1.12) * PI * 0.86) ** 0.8; return [r * (v > 0.96 ? 0.75 : 1), y]; };
  p.add(surf(26, 16, (u, v, o) => { const a = u * TAU, [r, y] = pr(v), b = 1 + 0.12 * Math.cos(a) * Math.sin(v * PI) * -1; o.set(Math.sin(a) * r, y - 0.04, -Math.cos(a) * r * 0.92 * b); }), null, '#ffffff', S).add(new T.SphereGeometry(0.03, 8, 6), mx(0, 0.33, 0.395), INK, { r: 0.5 });
  p.add(surf(40, 7, (u, v, o) => { const a = u * TAU, y = lerp(-0.1, 0.27, v), [r] = pr(sat((y + 0.04) / 0.62)), zz = v < 0.05 ? 0.05 * Math.abs(((u * 10) % 1) - 0.5) * 2 : 0; o.set(Math.sin(a) * (r + 0.026 + (1 - v) * 0.025), y - zz, -Math.cos(a) * (r + 0.026 + (1 - v) * 0.025) * 0.95); }), null, '#ffffff', { r: 0.65, w: 3 }).add(G.tor(0.392, 0.032, 6, 30), mx(0, 0.27, 0.0, PI / 2, 0, 0, 1, 0.95, 1), '#fff0c8', { r: 0.7, e: 0.1 }); return p.done(); }); // 虎皮褲
const armGeo = () => once('oniA', () => new Parts().add(G.cap(0.088, 0.24, 6, 12), mx(0, -0.17, 0), '#ffffff', { r: 0.42, w: 1 }).add(new T.SphereGeometry(0.122, 14, 10), mx(0, -0.36, 0.01), '#ffffff', { r: 0.42, w: 1 }).add(G.tor(0.098, 0.03, 6, 18), mx(0, -0.24, 0, PI / 2), '#ffc62e', { r: 0.35, m: 0.4, e: 0.15 }).done());
const legGeo = () => once('oniL', () => new Parts().add(G.cap(0.1, 0.12, 6, 12), mx(0, -0.12, 0), '#ffffff', { r: 0.42, w: 1 }).add(new T.SphereGeometry(1, 14, 10), mx(0, -0.24, 0.045, 0, 0, 0, 0.125, 0.075, 0.175), '#ffffff', { r: 0.42, w: 1 }).done());
const clubGeo = () => once('oniK', () => { const p = new Parts(), I = { r: 0.35, m: 0.35, e: 0.08 }; p.add(G.lathe([[0.001, -0.16], [0.05, -0.16], [0.045, 0.16], [0.085, 0.24], [0.125, 0.66], [0.13, 0.86], [0.1, 0.94], [0.001, 0.95]], 16), null, '#4a5482', I).add(G.tor(0.058, 0.028, 6, 14), mx(0, -0.17, 0), '#ffc62e', { r: 0.3, m: 0.5, e: 0.15 }).add(G.tor(0.075, 0.022, 6, 16), mx(0, 0.2, 0, PI / 2), '#ffc62e', { r: 0.3, m: 0.5, e: 0.15 }); for (let j = 0; j < 4; j++) for (let i = 0; i < 6; i++) { const a = ((i + (j % 2) * 0.5) / 6) * TAU, r = 0.095 + j * 0.011; p.add(new T.ConeGeometry(0.034, 0.07, 7), mx(Math.sin(a) * r, 0.34 + j * 0.16, Math.cos(a) * r, 0, a, 0).multiply(mx(0, 0, 0.02, PI / 2)), '#c9d3f0', { r: 0.3, m: 0.4, e: 0.15 }); } return p.done(); });
const MB = new T.Matrix4(), MH = new T.Matrix4(), MA = new T.Matrix4(), MR = new T.Matrix4(), MT = new T.Matrix4(), lm = (out, par, x, y, z, rx, ry, rz, sx = 1, sy = sx, sz = sx) => out.compose(V1.set(x, y, z), Q1.setFromEuler(E1.set(rx, ry, rz)), S1.set(sx, sy, sz)).premultiply(par);
export class Onis {
  constructor(max = 12) { this.g = new T.Group(); this.max = max; const mk = (geo, n, cast = true) => { const g = geo.clone(), C = attr(g, 'iC', n, 4), H = attr(g, 'iH', n, 4), m = inst(g, oniMat(), n, cast); m.receiveShadow = false; this.g.add(m); return { m, C, H, n, c: 0 }; }; this.P = { s: mk(headGeo('s'), max), m: mk(headGeo('m'), max), b: mk(headGeo('b'), 2), body: mk(bodyGeo(), max), arm: mk(armGeo(), max * 2, false), leg: mk(legGeo(), max * 2, false), club: mk(clubGeo(), max) }; this.top = new T.Vector3(); }
  begin() { for (const k in this.P) this.P[k].c = 0; }
  put(k, mat, c, fl, ex) { const q = this.P[k]; if (q.c >= q.n) return; const i = q.c++, s = SKIN[c], h = HAIR[c]; q.m.setMatrixAt(i, mat); q.C.setXYZW(i, s.r, s.g, s.b, fl); q.H.setXYZW(i, h.r, h.g, h.b, ex); }
  add(q, time) {
    const k = q.k, big = k === 'b', K = OK[k] * (q.sc ?? 1), t = q.t || 0, w = q.ph || 0, mv = Math.min(1, (q.v || 0) / 1.2), hurt = q.hurt < 0.26 ? 1 - q.hurt / 0.26 : 0; let y = q.y || 0, lean = 0, roll = Math.sin(w) * 0.13 * mv, yaw = q.yaw, sq = 1 + 0.02 * Math.sin(time * 3.1 + q.id), ex = 0, al = [0, 0], ar = [0, 0], cr = 0, hx = 0, hz = -roll * 0.6, leg = Math.sin(w) * 0.75 * mv, club = k !== 's';
    y += Math.abs(Math.cos(w)) * 0.06 * mv * K; const S = q.s;
    if (S === 'cry') { ex = 2; club = false; const j = sat(t / 0.42); if (t < 0.42) { y += Math.sin(j * PI) * 0.7; sq = 1 + 0.16 * Math.sin(j * PI); lean = -0.3; al = [-0.2, -2.6]; ar = [-0.2, 2.6]; } else { lean = 0.3; const f = Math.sin(time * 27 + q.id); al = [-0.3 + f * 0.5, -2.3]; ar = [-0.3 - f * 0.5, 2.3]; leg = Math.sin(w * 1.0) * 1.15; hx = -0.35; } }
    else if (S === 'wind') { ex = 4; const u = sat(t / (big ? 0.8 : 0.4)); lean = -0.24 * u; ar = [lerp(-1.2, -2.85, easeOut(u)), 0.2]; al = [-0.5 * u, -0.7 * u]; cr = -0.3 * u; roll = 0.03 * Math.sin(time * 55) * u; hx = -0.12 * u; sq = 1 + 0.07 * u; leg = 0.3 * u; }
    else if (S === 'rest' || (S === 'proud' && t < 0.22 && club)) { ex = 4; const u = sat(t / 0.16); if (big) { yaw += (1 - (1 - sat(t / 0.42)) ** 2) * TAU; ar = [-1.35, 0.9]; al = [-0.9, -1.1]; cr = 1.05; lean = 0.12; } else { lean = lerp(-0.2, 0.36, u); ar = [lerp(-2.85, -0.75, u), 0.1]; al = [0.5, -0.5]; cr = 0.55; sq = 1 - 0.1 * Math.sin(u * PI); } if (S === 'rest' && t > 0.5 && !big) { ex = 0; } }
    else if (S === 'proud') { ex = 3; const h = Math.abs(Math.sin(t * 11)); y += h * 0.12 * K; sq = 1 - 0.07 * (1 - h); lean = -0.2; al = [-0.15, -0.95]; ar = club ? [-1.4, 0.35] : [-0.15, 0.95]; cr = -0.6; hx = -0.18; roll = 0; }
    else if (k === 's') { const f = Math.sin(time * 6.5 + q.id * 2); al = [-0.55, -2.25 - 0.2 * f]; ar = [-0.55, 2.25 - 0.2 * f]; lean = 0.1; } // がおー：雙手舉高
    else { al = [-0.5, -2.05 - 0.22 * Math.sin(time * 5 + q.id)]; ar = [-1.15 + 0.12 * Math.sin(w), 0.28]; cr = -0.95; lean = 0.05; } // 金棒扛在肩上
    if (hurt > 0 && S !== 'cry') { if (hurt > 0.15) ex = 1; const h = big ? hurt * 0.45 : hurt; sq *= 1 - 0.2 * h; lean -= 0.42 * h; hx -= 0.2 * h; y += 0.05 * h; } // 被豆子打到：縮一下、閉眼、往後仰
    const fl = S === 'cry' ? 0 : hurt * hurt * 0.3, inv = 1 / Math.sqrt(sq), c = q.c | 0; MR.compose(V1.set(q.x, y, q.z), Q1.setFromEuler(E1.set(0, yaw, 0)), S1.setScalar(K));
    lm(MB, MR, 0, 0.3, 0, lean, 0, roll, inv, sq, inv); this.put('body', MB, c, fl, 0); lm(MH, MB, 0, 0.5, 0.01, hx, 0, hz); this.put(k, MH, c, fl, ex); this.top.set(0, 1.0, 0.1).applyMatrix4(MH);
    lm(MA, MB, 0.36, 0.44, 0, al[0], 0, -al[1]); this.put('arm', MA, c, fl, 0); lm(MA, MB, -0.36, 0.44, 0, ar[0], 0, -ar[1]); this.put('arm', MA, c, fl, 0); if (club) { lm(MT, MA, 0, -0.37, 0.02, PI / 2 + cr, 0, 0, big ? 1.12 : 1); this.put('club', MT, c, fl * 0.5, 0); }
    lm(MA, MR, 0.17, 0.3, 0, leg, 0, 0); this.put('leg', MA, c, fl, 0); lm(MA, MR, -0.17, 0.3, 0, -leg, 0, 0); this.put('leg', MA, c, fl, 0); return this.top;
  }
  end() { for (const k in this.P) { const q = this.P[k]; q.m.count = q.c; q.m.visible = q.c > 0; if (q.c) q.m.instanceMatrix.needsUpdate = q.C.needsUpdate = q.H.needsUpdate = true; } }
  dispose() { this.g.parent?.remove(this.g); for (const k in this.P) { this.P[k].m.geometry.dispose(); this.P[k].m.dispose(); } }
}

// ═════════ 福神（お多福） ═════════
// new Fuku()：原點在腳下、面向 +Z。update(dt, time, { v 走多快, mad 0～1 生氣, k 出現 })
const cnv = (n, fn) => { const c = document.createElement('canvas'); c.width = c.height = n; const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; const q = c.getContext('2d'), d = () => { q.clearRect(0, 0, n, n); fn(q, n); t.needsUpdate = true; }; d(); return [t, d]; };
const glowMat = () => once('fukuGl', () => { const [t] = cnv(128, q => { const g = q.createRadialGradient(64, 64, 4, 64, 64, 63); g.addColorStop(0, 'rgba(255,226,120,.85)'); g.addColorStop(0.45, 'rgba(255,208,84,.42)'); g.addColorStop(1, 'rgba(255,196,60,0)'); q.fillStyle = g; q.fillRect(0, 0, 128, 128); }); return new T.SpriteMaterial({ map: t, transparent: true, depthWrite: false, fog: false }); }); // 身後一團柔和的金光
const fukuMat = () => once('fukuTag', () => { const [t, d] = cnv(256, (q, n) => { const c = n / 2, disc = (r, f) => { q.fillStyle = f; q.beginPath(); q.arc(c, c, r, 0, 7); q.fill(); }; disc(124, '#8a5200'); disc(116, '#ffc62e'); disc(97, '#fffaf0'); q.fillStyle = q.strokeStyle = '#e0243c'; q.lineWidth = 7; q.lineJoin = 'round'; q.textAlign = 'center'; q.textBaseline = 'middle'; q.font = '900 142px "YLY", sans-serif'; q.strokeText('福', c, c + 6); q.fillText('福', c, c + 6); }); document.fonts?.load?.('900 40px "YLY"', '福').then(d).catch(() => {}); return new T.SpriteMaterial({ map: t, transparent: true, depthWrite: false, depthTest: false /* 「福」字牌永遠畫在最前面：她站在鳥居下面時不會被橫木和注連繩擋住（第五輪第二次審查） */, fog: false }); }); // 頭上的「福」字圓牌
export class Fuku extends Prop {
  constructor() {
    super({ k: 1, v: 0, mad: 0 }); this.w = 0; this.md = 0; this.pm = borrow('fuku', u => knee(solid('fuku', { u, rim: 1.35, vsHead: 'uniform vec4 uA;', vs: 'if (aP.w > 9.5) transformed *= (aP.w < 10.5 ? step(uA.x, .5) : step(.5, uA.x));', fsHead: 'uniform vec4 uA;', // 旗標 10 笑臉、11 生氣的臉、2 和服、3 腮紅
      fs: `if (vP.w > 1.5 && vP.w < 2.5) { float an = atan(vO.x, vO.z) * 3.2, y = vO.y * 7.; vec2 g = vec2(an + mod(floor(y), 2.) * .5, y), f = fract(g) - .5; float a = atan(f.y, f.x), r = length(f), d = r - .20 - .05 * cos(a * 5.); diffuseColor.rgb = mix(diffuseColor.rgb, ${lin('#ff6f9f')}, smoothstep(.03, -.03, d) * step(.05, vO.y) * .95); diffuseColor.rgb = mix(diffuseColor.rgb, ${lin('#ffd23f')}, smoothstep(.06, .03, r) * step(.05, vO.y)); } if (vP.w > 2.5 && vP.w < 3.5) diffuseColor.rgb = mix(diffuseColor.rgb, ${lin('#ff3b3b')}, uA.x * .8);`,
      fsN: 'totalEmissiveRadiance += diffuseColor.rgb * .08;' }), 'vP.x'));
    this.b = hard(once('fukuG', () => {
      const p = new Parts(), K = { r: 0.6, e: 0.06 }; p.add(surf(26, 9, (u, v, o) => { const a = u * TAU, r = lerp(0.44, 0.26, smooth(0, 1, v)) * (1 + 0.1 * Math.sin(v * PI)); o.set(Math.sin(a) * r, 0.05 + v * 0.62, -Math.cos(a) * r * 0.9); }), null, '#fff3ee', { ...K, e: 0.16, w: 2 }).add(G.cyl(0.43, 0.45, 0.08, 32), mx(0, 0.05, 0, 0, 0, 0, 1, 1, 0.9), '#ff86ab', K).add(G.cyl(0.352, 0.37, 0.2, 32), mx(0, 0.42, 0, 0, 0, 0, 1, 1, 0.92), '#ffc62e', { r: 0.4, m: 0.25, e: 0.15 }).add(G.tor(0.365, 0.028, 6, 32), mx(0, 0.42, 0, PI / 2, 0, 0, 1, 0.92, 1), '#ff6f9f', K); // 白底粉紅梅花的和服、金色腰帶（從上面看是一團淺色，跟鬼完全相反）
      for (const [r, y, c] of [[0.2, 0.68, '#fff6e4'], [0.23, 0.655, '#ff86ab'], [0.255, 0.63, '#fff6e4']]) p.add(G.tor(r, 0.035, 6, 24), mx(0, y, 0.01, PI / 2 + 0.12, 0, 0, 1, 0.95, 1), c, K); // 一層一層的領子
      for (const s of [-1, 1]) p.add(surf(14, 10, (u, v, o) => { const a = u * TAU, r = lerp(0.09, 0.17, v); o.set(-Math.sin(a) * r * 0.62, -v * 0.36, Math.cos(a) * r); }), mx(s * 0.27, 0.62, 0.06, -0.95, 0, s * 0.25), '#ffd7e2', { ...K, e: 0.16, w: 2 }).add(new T.SphereGeometry(0.07, 12, 9), mx(s * 0.17, 0.4, 0.38), '#fff4ea', { r: 0.4, e: 0.18 });
      masuBig(p, 0, 0.36, 0.44, 0.3); for (let i = 0; i < 7; i++) p.add(G.cyl(0.07, 0.07, 0.022, 14), mx(Math.sin(i * 2.4) * 0.07, 0.54 + i * 0.016, 0.44 + Math.cos(i * 2.4) * 0.06, 0.5 * Math.sin(i * 3), 0, 0.5 * Math.cos(i * 2)), '#ffc62e', { r: 0.25, m: 0.7, e: 0.25 }); // 手上捧著一枡金幣
      const hy = 1.08, zf = (x, y) => 0.4 * Math.sqrt(Math.max(0, 1 - (x / 0.47) ** 2 - ((y - hy) / 0.42) ** 2)); p.add(surf(24, 14, (u, v, o) => { const a = u * TAU, f = v * PI, y = -Math.cos(f), r = Math.sin(f) ** 0.9 * (1 + 0.13 * Math.sin(sat(0.5 - y * 0.7) * PI)); o.set(Math.sin(a) * r * 0.43, hy + y * 0.41, -Math.cos(a) * r * 0.39); }), null, '#fff7f0', { r: 0.45, e: 0.2 }); // 下半部很澎的白臉
      for (const s of [-1, 1]) { const F = (x, y, z = 0) => [s * x, y, zf(x, y) + z]; p.add(new T.SphereGeometry(1, 10, 7), mx(...F(0.27, hy - 0.12, -0.02), 0, s * 0.6, 0, 0.115, 0.095, 0.04), '#ff9fb0', { r: 0.5, e: 0.2, w: 3 }).add(new T.SphereGeometry(1, 10, 7), mx(...F(0.13, hy + 0.2, 0.0), 0, 0, s * 0.2, 0.05, 0.03, 0.02), '#8a7a96', { r: 0.6 });
        p.add(tube([F(0.07, hy + 0.02, 0.012), F(0.15, hy + 0.085, 0.012), F(0.24, hy + 0.015, 0.012)], 0.03, 12, 6), null, INK, { r: 0.3, w: 10 }).add(tube([F(0.07, hy + 0.01, 0.012), F(0.15, hy + 0.06, 0.012), F(0.24, hy + 0.1, 0.012)], 0.026, 12, 6), null, INK, { r: 0.3, w: 11 }).add(new T.SphereGeometry(0.03, 8, 6), mx(...F(0.15, hy + 0.01, 0.015)), INK, { r: 0.2, w: 11 }); }
      p.add(new T.SphereGeometry(1, 10, 8), mx(0, hy - 0.07, 0.39, 0, 0, 0, 0.045, 0.032, 0.03), '#ffe6da', { r: 0.5, e: 0.15 }).add(new T.SphereGeometry(1, 12, 8), mx(0, hy - 0.2, 0.355, -0.3, 0, 0, 0.062, 0.045, 0.03), '#e8203a', { r: 0.3, e: 0.2, w: 10 }).add(tube([[-0.07, hy - 0.225, 0.36], [0, hy - 0.185, 0.375], [0.07, hy - 0.225, 0.36]], 0.022, 10, 6), null, '#e8203a', { r: 0.3, e: 0.2, w: 11 });
      const H = { r: 0.35, e: 0.04 }, hc = '#2b2a4a'; p.add(surf(30, 12, (u, v, o) => { const a = u * TAU, f = v * PI * 0.62, fr = Math.max(0, -Math.cos(a)), cut = f > 0.9 ? 1 - 0.0 * fr : 1, r = Math.sin(Math.min(f, 1.6)); const lim = lerp(PI * 0.66, 0.86, fr ** 1.5), g = Math.min(f, lim), rr = Math.sin(g) * cut; o.set(-Math.sin(a) * rr * 0.475, hy + 0.035 + Math.cos(g) * 0.44, Math.cos(a) * -rr * -0.43 * -1); }), null, hc, H); // 頭髮：額頭露出來、兩側往下包
      for (const s of [-1, 1]) p.add(new T.SphereGeometry(1, 10, 7), mx(s * 0.43, hy - 0.02, -0.06, 0, 0, s * 0.1, 0.12, 0.3, 0.2), hc, H); p.add(surf(28, 10, (u, v, o) => { const a = u * TAU, f = v * PI, q = Math.sin(f) ** 0.75; o.set(Math.sin(a) * q * 0.56, hy + 0.36 - Math.cos(f) * 0.2 + 0.05 * Math.sin(a * 7) * q * 0.4, -0.1 - Math.cos(a) * q * 0.5); }), null, '#ffce3a', { r: 0.55, e: 0.24, top: '#ffe58a' }).add(G.tor(0.43, 0.062, 7, 32), mx(0, hy + 0.23, -0.05, PI / 2 + 0.16, 0, 0, 1, 0.92, 1), '#fff8ea', { r: 0.6, e: 0.24 }).add(new T.SphereGeometry(0.075, 10, 8), mx(0, hy + 0.58, -0.1), '#ff6f9f', { r: 0.4, e: 0.3 }); for (const q of [-1, 1]) p.add(new T.SphereGeometry(0.06, 9, 7), mx(q * 0.44, hy + 0.2, 0.14), '#ff6f9f', { r: 0.3, e: 0.35 }); return p.done(); // 福の神的圓頭巾：把黑頭髮蓋掉大半
    }), this.pm);
    this.h = veil(flat(), once('fukuH', () => glass(`vec2 q = vUv * 2. - 1.; float r = length(q), px = fwidth(r) * 1.2; float a = smoothstep(1., .15, r) * .62 + smoothstep(px, -px, abs(r - .8 - .05 * sin(uTime * 3.)) - .022) * .75 + smoothstep(px, -px, abs(fract(r * 1.6 - uTime * .5) - .5) - .03) * smoothstep(.8, .3, r) * .3; gl_FragColor = vec4(mix(vec3(1.2, .82, .16), vec3(.8, .12, .2), uA.x) * a, a) * uA.y;`, { m: DECAL })), 1); this.h.scale.set(1.7, 1, 1.7); this.gl = new T.Sprite(glowMat()); this.gl.scale.set(4.2, 4.2, 1); this.gl.position.y = 1.0; this.gl.renderOrder = 2; this.tag = new T.Sprite(fukuMat()); this.tag.scale.set(1.12, 1.12, 1); this.tag.renderOrder = 12; this.g.add(this.gl, this.tag); this.in = new T.Group(); this.in.add(this.b); this.g.add(this.in, this.h);
  }
  update(dt, time, s) { const m = this.take(s); this.md = damp(this.md, m.mad > 0 ? 1 : 0, 14, dt); this.w += dt * (2.5 + m.v * 3.4); const mv = Math.min(1, m.v), z = 1.28 * pop(m.k), j = this.md > 0.5 && m.v < 0.1 ? Math.abs(Math.sin(time * 16)) : 0; this.pm.userData.A.x = this.md; this.in.scale.set(z * (1 + 0.05 * j), z * (1 - 0.06 * j), z * (1 + 0.05 * j)); this.in.position.y = Math.abs(Math.sin(this.w)) * 0.07 * mv + j * 0.08; this.in.rotation.z = Math.sin(this.w) * 0.09 * mv + (j ? 0.05 * Math.sin(time * 33) : 0); this.h.userData.A.set(this.md, sat(m.k), 0, 0); this.h.position.y = 0.024 - this.g.position.y; const kk = pop(m.k), ok = 1 - this.md; this.tag.position.set(this.md * 0.06 * Math.sin(time * 40), 2.72 + 0.06 * Math.sin(time * 2.6), 0); this.tag.scale.setScalar(1.12 * kk); this.gl.scale.setScalar((3.9 + 0.25 * Math.sin(time * 2.2)) * kk * (0.35 + 0.65 * ok)); }
}

// ═════════ 豆子 ═════════
// new Beans(max)：飛在空中的豆子（每格 begin → fly(x, y, z, 方向, 拖尾長度) → end）；land(x, z, 方向) 落地彈兩下、躺一會兒才消失
export class Beans {
  constructor(max = 260) {
    this.g = new T.Group(); this.max = max; this.r = rng32(11); this.L = Array.from({ length: 150 }, () => ({ on: false })); this.li = 0; this.c = 0; const geo = once('bean', () => new Parts().add(surf(9, 6, (u, v, o) => { const a = u * TAU, f = v * PI, r = Math.sin(f); o.set(-Math.sin(a) * r * 0.86, Math.cos(f) * 0.9, Math.cos(a) * r); }), null, BEAN, { r: 0.35, e: 0.42 }).done()); this.m = inst(geo, base(), max, false); this.g.add(this.m);
    const q = (this.tg = new T.InstancedBufferGeometry()); q.setAttribute('position', new T.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); q.setIndex([0, 1, 2, 0, 2, 3]); this.A = attr(q, 'iA', 128, 4); this.B = attr(q, 'iB', 128, 2); q.instanceCount = 0; this.tc = 0; // 拖尾：從豆子往後拉的亮條
    this.t = new T.Mesh(q, once('trail', () => new T.ShaderMaterial({ transparent: true, depthWrite: false, premultipliedAlpha: true, fog: false, toneMapped: false, side: T.DoubleSide, vertexShader: 'attribute vec4 iA; attribute vec2 iB; varying vec2 q; void main(){ q = position.xy; vec3 d = vec3(sin(iA.w), -iB.y, cos(iA.w)); vec4 a = viewMatrix * vec4(iA.xyz, 1.), b = viewMatrix * vec4(iA.xyz - d * iB.x, 1.); vec2 n = normalize(vec2(-(a.y - b.y), a.x - b.x) + 1e-5); vec4 m = mix(a, b, q.y); m.xy += n * q.x * .20 * (1. - q.y * .85); gl_Position = projectionMatrix * m; }', fragmentShader: 'varying vec2 q; void main(){ float e = abs(q.x), a = smoothstep(1., .82, e) * smoothstep(1., .35, q.y), c = smoothstep(.62, .42, e) * smoothstep(.75, .3, q.y); gl_FragColor = vec4(mix(vec3(.86, .20, .01), vec3(1.35, .95, .22), c) * a, a); }' }))); this.t.frustumCulled = false; this.t.renderOrder = 5; this.g.add(this.t);
  }
  begin() { this.c = 0; this.tc = 0; }
  one(x, y, z, a, s) { if (this.c >= this.max) return; M1.compose(V1.set(x, y, z), Q1.setFromEuler(E1.set(a * 1.3, a, a * 0.7)), S1.setScalar(s)); this.m.setMatrixAt(this.c++, M1); }
  fly(x, y, z, a, len, dy = 0) { /* 一顆規則上的豆子畫成一大兩小，看起來才像一把 */ this.one(x, y, z, a + y * 9, 0.205); const sx = Math.cos(a), sz = -Math.sin(a), k = Math.min(1, len); for (const q of [-1, 1]) this.one(x + sx * q * 0.17 - Math.sin(a) * (0.26 + q * 0.09) * k, y + 0.1 * q, z + sz * q * 0.17 - Math.cos(a) * (0.26 + q * 0.09) * k, a * 2 + q, 0.14); if (this.tc < 128 && len > 0.02) { this.A.setXYZW(this.tc, x, y, z, a); this.B.setXY(this.tc++, len, dy); } }
  land(x, z, a, y = 0.3, v = 1) { const p = this.L[this.li], r = this.r; this.li = (this.li + 1) % this.L.length; const b = a + (r() - 0.5) * 1.6; Object.assign(p, { on: true, t: 0, x, y, z, vx: Math.sin(b) * (0.8 + r() * 1.6) * v, vz: Math.cos(b) * (0.8 + r() * 1.6) * v, vy: 1.4 + r() * 1.8 * v, a: r() * 6, life: 1.5 + r() * 1.3 }); }
  end(dt) {
    for (const p of this.L) { if (!p.on) continue; p.t += dt; if (p.t > p.life) { p.on = false; continue; } if (p.y > 0.075 || p.vy > 0) { p.vy -= 15 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.a += dt * 9; if (p.y < 0.075) { p.y = 0.075; p.vy = p.vy < -1.2 ? p.vy * -0.4 : 0; p.vx *= 0.5; p.vz *= 0.5; } } this.one(p.x, p.y, p.z, p.a, 0.115 * sat((p.life - p.t) * 4)); }
    this.m.count = this.c; this.m.visible = this.c > 0; if (this.c) this.m.instanceMatrix.needsUpdate = true; this.tg.instanceCount = this.tc; this.t.visible = this.tc > 0; if (this.tc) this.A.needsUpdate = this.B.needsUpdate = true;
  }
  dispose() { this.g.parent?.remove(this.g); this.m.dispose(); this.tg.dispose(); }
}
// 毛孩手上的小枡：color(i, 玩家色)、set(i, 位置, yaw, 大小, 豆子剩多少 0～1)
export class Masus {
  constructor(n = 8) { this.g = new T.Group(); this.n = n; const geo = once('masu', () => { const p = new Parts(), O = { r: 0.5, e: 0.1 }; for (const q of [-1, 1]) p.add(new T.BoxGeometry(0.4, 0.27, 0.05), mx(0, 0.135, q * 0.175), WOOD2, O).add(new T.BoxGeometry(0.05, 0.27, 0.31), mx(q * 0.175, 0.135, 0), '#f8d9a6', O).add(new T.BoxGeometry(0.412, 0.075, 0.012), mx(0, 0.1, q * 0.203), '#ffffff', { r: 0.4, w: 1 }).add(new T.BoxGeometry(0.012, 0.075, 0.412), mx(q * 0.203, 0.1, 0), '#ffffff', { r: 0.4, w: 1 }); p.add(new T.BoxGeometry(0.36, 0.03, 0.36), mx(0, 0.02, 0), '#b9814a', O); for (let i = 0; i < 12; i++) { const a = i * 2.4, d = Math.sqrt((i + 0.4) / 12) * 0.13; p.add(new T.SphereGeometry(0.055, 6, 4), mx(Math.cos(a) * d, 0.27 - d * d * 2.2, Math.sin(a) * d), i % 3 ? BEAN : '#ffcf5e', { r: 0.4, e: 0.35, w: 2 }); } return p.done(); }).clone(); this.C = attr(geo, 'iC', n, 4); this.m = inst(geo, once('masuM', () => solid('masu', { vsHead: 'attribute vec4 iC; varying vec3 vC;', vs: 'vC = iC.rgb; if (aP.w > 1.5) { transformed.y -= (1. - iC.w) * .21; if (iC.w < .02) transformed *= 0.; }', fsHead: 'varying vec3 vC;', fs: 'if (vP.w > .5 && vP.w < 1.5) diffuseColor.rgb = vC;' })), n); this.m.count = n; this.g.add(this.m); for (let i = 0; i < n; i++) { this.m.setMatrixAt(i, HID); this.C.setXYZW(i, 1, 1, 1, 1); } }
  color(i, c) { C1.set(c); this.C.setXYZW(i, C1.r, C1.g, C1.b, 1); }
  set(i, v, yaw, s, lv, tilt = 0) { if (s < 0.02) this.m.setMatrixAt(i, HID); else { M1.compose(v, Q1.setFromEuler(E1.set(tilt, yaw, 0, 'YXZ')), S1.setScalar(s)); E1.order = 'XYZ'; this.m.setMatrixAt(i, M1); } this.C.setW(i, lv); this.m.instanceMatrix.needsUpdate = this.C.needsUpdate = true; }
  dispose() { this.g.parent?.remove(this.g); this.m.geometry.dispose(); this.m.dispose(); }
}

// ═════════ 金棒要打下來的範圍 ═════════
// begin → add(x, z, 半徑, 0～1 快打下來了, 朝向, 圓：整圈／扇形) → end
export class Zones {
  constructor(n = 8) { this.g = new T.Group(); this.n = n; this.c = 0; const g = (this.geo = new T.InstancedBufferGeometry()); g.setAttribute('position', new T.Float32BufferAttribute([-1, 0, 1, 1, 0, 1, 1, 0, -1, -1, 0, -1], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = 0; this.P = attr(g, 'iP', n, 4); this.K = attr(g, 'iK', n, 2);
    this.m = new T.Mesh(g, once('zoneM', () => new T.ShaderMaterial({ transparent: true, depthWrite: false, premultipliedAlpha: true, fog: false, toneMapped: false, ...DECAL, uniforms: { uTime: SHARED.uTime }, vertexShader: 'attribute vec4 iP; attribute vec2 iK; varying vec2 q; varying vec3 k; void main(){ q = position.xz; k = vec3(iP.w, iK); vec3 p = vec3(iP.x + q.x * iP.z, .03, iP.y + q.y * iP.z); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }',
      fragmentShader: `uniform float uTime; varying vec2 q; varying vec3 k; ${SATU} void main(){ float r = length(q), px = fwidth(r) * 1.2 + .001, an = atan(q.x, q.y) - k.y; an = abs(mod(an + 3.14159, 6.28318) - 3.14159); float d = r - .97; if (k.z < .5) d = max(d, (an - 1.15) * r); float in1 = smoothstep(px, -px, d), ed = smoothstep(px, -px, abs(d + .035) - .035), fl = smoothstep(px, -px, r - k.x) * in1; float bl = .5 + .5 * sin(uTime * (10. + 22. * k.x)); vec3 c = mix(${lin('#ff7a1a')}, ${lin('#ffd23a')}, bl * k.x * .7); float a = in1 * .22 + fl * .30; a = max(a, ed * .95); c = mix(c, ${lin('#c22e0a')}, ed * .7); gl_FragColor = vec4(c * a, a) * smoothstep(0., .12, k.x); }` }))); this.m.frustumCulled = false; this.m.renderOrder = 1; this.g.add(this.m); }
  begin() { this.c = 0; }
  add(x, z, R, k, yaw = 0, full = true) { if (this.c >= this.n) return; const i = this.c++; this.P.setXYZW(i, x, z, R, k); this.K.setXY(i, yaw, full ? 1 : 0); }
  end() { this.geo.instanceCount = this.c; this.m.visible = this.c > 0; if (this.c) this.P.needsUpdate = this.K.needsUpdate = true; }
  dispose() { this.g.parent?.remove(this.g); this.geo.dispose(); }
}
// ═════════ 血條（面向鏡頭） ═════════
export class Bars {
  constructor(n = 10) { this.g = new T.Group(); this.n = n; this.c = 0; const g = (this.geo = new T.InstancedBufferGeometry()); g.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = 0; this.P = attr(g, 'iP', n, 4); this.K = attr(g, 'iK', n, 2);
    this.m = new T.Mesh(g, once('barM', () => new T.ShaderMaterial({ transparent: true, depthWrite: false, premultipliedAlpha: true, fog: false, toneMapped: false, vertexShader: 'attribute vec4 iP; attribute vec2 iK; varying vec2 q; varying vec3 k; void main(){ q = position.xy; k = vec3(iP.w, iK); vec4 m = viewMatrix * vec4(iP.xyz, 1.); m.xyz *= 1. - 1.2 / length(m.xyz); m.xy += q * vec2(iP.w, .13 + iP.w * .035); gl_Position = projectionMatrix * m; }',
      fragmentShader: `varying vec2 q; varying vec3 k; ${SATU} void main(){ float H = .13 + k.x * .035; vec2 p = q * vec2(k.x, H), b = abs(p) - vec2(k.x, H) + H; float d = length(max(b, 0.)) + min(max(b.x, b.y), 0.) - H, px = fwidth(p.x) * 1.2, a = smoothstep(px, -px, d), in1 = smoothstep(px, -px, d + H * .34); float f = smoothstep(px, -px, p.x - (-k.x + H * .4 + (2. * k.x - H * .8) * k.y)); vec3 c = mix(${lin('#2a1c33')}, mix(${lin('#6b5a78')}, mix(vec3(1., .28, .05), vec3(1.1, .74, .10), k.y) * (1. + .25 * step(0., p.y)), f), in1); gl_FragColor = vec4(c, 1.) * a * k.z; }` }))); this.m.frustumCulled = false; this.m.renderOrder = 11; this.g.add(this.m); }
  begin() { this.c = 0; }
  add(x, y, z, w, v, a = 1) { if (this.c >= this.n) return; const i = this.c++; this.P.setXYZW(i, x, y, z, w); this.K.setXY(i, v, a); }
  end() { this.geo.instanceCount = this.c; this.m.visible = this.c > 0; if (this.c) this.P.needsUpdate = this.K.needsUpdate = true; }
  dispose() { this.g.parent?.remove(this.g); this.geo.dispose(); }
}

// ═════════ 面向鏡頭的小記號：0 驚嘆號、1 往下的箭頭 ═════════
export class Signs {
  constructor(n = 48) {
    this.g = new T.Group(); this.n = n; this.c = 0; const g = (this.geo = new T.InstancedBufferGeometry()); g.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = 0; this.P = attr(g, 'iP', n, 4); this.K = attr(g, 'iK', n, 2);
    this.m = new T.Mesh(g, once('signM', () => new T.ShaderMaterial({ transparent: true, depthWrite: false, premultipliedAlpha: true, fog: false, toneMapped: false, vertexShader: 'attribute vec4 iP; attribute vec2 iK; varying vec2 q; varying vec2 k; void main(){ q = position.xy; k = iK; vec4 m = viewMatrix * vec4(iP.xyz, 1.); m.xyz *= 1. - .9 / length(m.xyz); m.xy += q * iP.w; gl_Position = projectionMatrix * m; }',
      fragmentShader: `varying vec2 q; varying vec2 k; ${SATU} float bx(vec2 p, vec2 b, float r){ vec2 d = abs(p) - b + r; return length(max(d, 0.)) + min(max(d.x, d.y), 0.) - r; } void main(){ float d; if (k.x < .5) { vec2 p = q; p.x -= p.y * .12; d = min(bx(p - vec2(0., .24), vec2(mix(.13, .23, saturate((p.y + .2) / .9)), .50), .12), length(p - vec2(0., -.60)) - .19); } else { float hd = max(-q.y - .74, abs(q.x) * .82 + (-q.y - .74) * -.0 - (q.y + .74) * .72); d = min(max(hd, q.y - .02), bx(q - vec2(0., .34), vec2(.25, .42), .1)); } float px = fwidth(q.x) * 1.2, o = smoothstep(px, -px, d - .17), a = smoothstep(px, -px, d); vec3 c = mix(${lin('#2a2350')}, k.x < .5 ? vec3(1.15, .80, .06) : vec3(1.2, .92, .16), a); gl_FragColor = vec4(c * o, o) * k.y; }` }))); this.m.frustumCulled = false; this.m.renderOrder = 12; this.g.add(this.m);
  }
  begin() { this.c = 0; }
  add(kind, x, y, z, s, a = 1) { if (this.c >= this.n) return; const i = this.c++; this.P.setXYZW(i, x, y, z, s); this.K.setXY(i, kind, a); }
  end() { this.geo.instanceCount = this.c; this.m.visible = this.c > 0; if (this.c) this.P.needsUpdate = this.K.needsUpdate = true; }
  dispose() { this.g.parent?.remove(this.g); this.geo.dispose(); }
}

// ═════════ 一次性特效 ═════════
const HID = new T.Matrix4().makeScale(0, 0, 0);
class Swarm { /* 固定數量的小東西，欄位一開始就建好重複用 */
  constructor(geo, mat, n, cast) { const m = (this.m = new T.InstancedMesh(geo, mat, n)); m.instanceColor = new T.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3); m.instanceMatrix.setUsage(T.DynamicDrawUsage); m.frustumCulled = false; m.castShadow = cast; m.visible = false; this.i = 0; this.p = Array.from({ length: n }, () => ({ on: false, t: 0, life: 1, dl: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, g: 0, d: 0, s: 1, sx: 1, sy: 1, sz: 1, rx: 0, ry: 0, rz: 0, wx: 0, wy: 0, wz: 0, in: 0 })); for (let i = 0; i < n; i++) m.setMatrixAt(i, HID); }
  add(c, x, y, z, vx, vy, vz, s, life) { const i = this.i, p = this.p[i]; this.i = (i + 1) % this.p.length; p.on = true; p.t = p.dl = p.g = p.d = p.wx = p.wy = p.wz = p.in = p.grow = p.rx = p.ry = p.rz = 0; p.sx = p.sy = p.sz = 1; p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz; p.s = s; p.life = life; C1.set(c); this.m.instanceColor.setXYZ(i, C1.r, C1.g, C1.b); this.m.instanceColor.needsUpdate = true; this.m.visible = true; return p; }
  update(dt) {
    if (!this.m.visible) return; let live = 0; const L = this.p, m = this.m; for (let i = 0; i < L.length; i++) { const p = L[i]; if (!p.on) continue; live = i + 1; if (p.dl > 0) { p.dl -= dt; m.setMatrixAt(i, HID); continue; } p.t += dt; const u = p.t / p.life; if (u >= 1) { p.on = false; m.setMatrixAt(i, HID); continue; }
      const k = Math.exp(-p.d * dt); p.vx *= k; p.vz *= k; p.vy = p.vy * (p.d ? Math.exp(-p.d * 0.5 * dt) : 1) - p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.g && p.y < 0.05 && p.vy < 0) { p.y = 0.05; p.vy *= -0.35; p.vx *= 0.6; p.vz *= 0.6; } p.rx += p.wx * dt; p.ry += p.wy * dt; p.rz += p.wz * dt;
      const z = p.s * (p.grow ? 0.25 + 0.75 * easeOut(u * 1.2) : p.in ? smooth(0, 0.3, u) * (1 - 0.5 * u) : sat(u * 14 + 0.3) * (u > 0.6 ? 1 - ((u - 0.6) / 0.4) ** 2 : 1)); M1.compose(V1.set(p.x, p.y, p.z), Q1.setFromEuler(E1.set(p.rx, p.ry, p.rz)), S1.set(z * p.sx, z * p.sy * (p.grow ? Math.max(0.02, 1 - u) : 1), z * p.sz)); m.setMatrixAt(i, M1); }
    m.instanceMatrix.needsUpdate = true; m.count = live; if (!live) { m.visible = false; this.i = 0; }
  }
}


export class Fx {
  constructor() {
    this.g = new T.Group(); this.r = rng32(29); const mk = (k, o) => toy({ vertexColors: false, key: 'sb-' + k, rim: 1, ...o });
    this.star = new Swarm(pillow(5, 0.52, 0.36, 30, 2), mk('star', { roughness: 0.35, fsN: 'totalEmissiveRadiance += diffuseColor.rgb * .5;' }), 120, false); this.drop = new Swarm(new T.SphereGeometry(1, 9, 7), mk('drop', { roughness: 0.15, rim: 1.7, fsN: 'totalEmissiveRadiance += diffuseColor.rgb * .35;' }), 160, false); this.puff = new Swarm(new T.SphereGeometry(1, 12, 9), mk('puff', { roughness: 0.9, rim: 0.8, fsN: 'totalEmissiveRadiance += diffuseColor.rgb * .22;' }), 90, false); this.ring = new Swarm(new T.TorusGeometry(1, 0.075, 6, 44).rotateX(PI / 2), new T.MeshBasicMaterial({ fog: false }), 20, false); this.all = [this.star, this.drop, this.puff, this.ring]; for (const s of this.all) this.g.add(s.m);
  }
  hit(x, y, z, big) { const r = this.r; for (let i = 0; i < 2; i++) { const a = r() * TAU, v = 1.6 + r() * 1.6, p = this.star.add(i ? '#fff0a8' : '#ffcf33', x, y, z, Math.cos(a) * v, 2.4 + r() * 1.8, Math.sin(a) * v, (big ? 0.17 : 0.13), 0.34); p.g = 9; p.rx = -0.8; p.wz = 9 - r() * 18; } }
  puffs(x, z, n = 8, v = 1.6, c = '#efe6dc', s = 0.2, y = 0.12) { const r = this.r; for (let i = 0; i < n; i++) { const a = ((i + r()) / n) * TAU, q = v * (0.7 + r() * 0.6), p = this.puff.add(c, x + Math.cos(a) * 0.25, y, z + Math.sin(a) * 0.25, Math.cos(a) * q, 0.5 + r() * 0.8, Math.sin(a) * q, s * (0.7 + r() * 0.6), 0.4 + r() * 0.25); p.d = 3.5; } }
  wave(x, z, s, c, life = 0.35) { const p = this.ring.add(c, x, 0.09, z, 0, 0, 0, s, life); p.grow = 1; }
  slam(x, z, a, big) { const R = big ? 0 : 1.05, px = x + Math.sin(a) * R, pz = z + Math.cos(a) * R; this.puffs(px, pz, big ? 22 : 9, big ? 5.4 : 2, '#f3e6d2', big ? 0.34 : 0.2); this.wave(px, pz, big ? 2.7 : 1, '#ffb52e', big ? 0.42 : 0.3); if (big) this.wave(px, pz, 1.9, '#fff0c8', 0.36); }
  beat(x, y, z, big) { const r = this.r, n = big ? 34 : 11; for (let i = 0; i < n; i++) { const a = ((i + r()) / n) * TAU, v = (big ? 4.4 : 2.4) * (0.7 + r() * 0.5), p = this.star.add(['#ffcf33', '#fff0a8', '#ff8a2a'][i % 3], x, y, z, Math.cos(a) * v, (big ? 6.5 : 4.2) * (0.7 + r() * 0.5), Math.sin(a) * v, (big ? 0.25 : 0.16) * (0.8 + r() * 0.4), big ? 1.0 : 0.6); p.g = 11; p.rx = -0.8; p.wz = 9 - r() * 18; } this.wave(x, z, big ? 3 : 1.2, '#ffcf33', big ? 0.5 : 0.32); this.puffs(x, z, big ? 18 : 7, big ? 4 : 1.8); }
  tear(x, y, z, s = 1) { const r = this.r; for (let i = 0; i < 2; i++) { const a = r() * TAU, p = this.drop.add(i ? '#bdeaff' : '#6fc8f5', x, y, z, Math.cos(a) * 1.8, 2 + r() * 1.6, Math.sin(a) * 1.8, 0.075 * s, 0.5); p.g = 11; } }
  steam(x, y, z) { const r = this.r; for (const s of [-1, 1]) { const p = this.puff.add('#ffffff', x + s * 0.4, y, z, s * (1.3 + r()), 0.7 + r() * 0.5, 0, 0.14, 0.4); p.d = 2.5; } }
  glitter(x, y, z, n = 5, c = '#ffd23f') { const r = this.r; for (let i = 0; i < n; i++) { const a = r() * TAU, p = this.star.add(i % 2 ? c : '#fff3c4', x + Math.cos(a) * 0.3, y, z + Math.sin(a) * 0.3, Math.cos(a) * 0.9, 1.6 + r() * 1.6, Math.sin(a) * 0.9, 0.09 + r() * 0.05, 0.5 + r() * 0.2); p.g = 4; p.rx = -0.8; p.wz = 6; } }
  update(dt) { for (const s of this.all) s.update(dt); }
  dispose() { this.g.parent?.remove(this.g); for (const s of this.all) { s.m.geometry.dispose(); s.m.material.dispose(); s.m.dispose(); } }
}

// 第一次選到這個設施時先把材質編好
export function warm(stage) {
  const g = new T.Group(), co = new Court({ hw: 3, hd: 3, doors: [[-3, 0, -1, 0]], stands: [[-2, 1], [2, 1]] }), on = new Onis(4), fk = new Fuku(), be = new Beans(8), ma = new Masus(1), zo = new Zones(1), ba = new Bars(1), sg = new Signs(2), fx = new Fx(); on.begin(); for (const k of ['s', 'm', 'b']) on.add({ k, c: 0, x: 0, z: 0, yaw: 0, s: 'walk', hurt: 9, id: 1 }, 1); on.end(); be.begin(); be.fly(0, 1, 0, 0, 1); be.end(0); ma.set(0, new T.Vector3(), 0, 1, 1); zo.begin(); zo.add(0, 0, 1, 0.5); zo.end(); ba.begin(); ba.add(0, 1, 0, 1, 0.5); ba.end(); sg.begin(); sg.add(0, 0, 1, 0, 0.3); sg.end(); fx.beat(0, 1, 0, false); fx.tear(0, 1, 0); fx.update(0.02); fk.update(0.016, 1, NONE); const all = [co, on, fk, be, ma, zo, ba, sg, fx]; for (const p of all) g.add(p.g);
  const rt = stage.r.getRenderTarget(); stage.scene.add(g); stage.r.setRenderTarget(stage.pipe.main || null); stage.r.compile(stage.scene, stage.dir.cam); stage.r.setRenderTarget(rt); stage.scene.remove(g); for (const p of all) p.dispose();
}
