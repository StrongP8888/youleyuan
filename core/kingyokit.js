// 撈金魚（金魚すくい）的 3D 美術：大木盆與水、金魚、紙網、小木桶、補給站、水桶、記號、一次性特效。介面寫在各類別上面。
// 規則檔（games/kingyo.js）不能直接 import 這個檔，一律從 view(V) 的 V.KG 拿。前面的小工具跟 mazekit.js 同一套做法。
import { T, SHARED } from './stage.js';
import { toy, G, mx, NOISE } from './geo.js';
import { icon } from './icons.js';
import { TAU, sat, lerp, smooth, back, easeOut, rng32 } from './util.js';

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
const solid = (key, o = {}) => toy({ rim: 1.15, ...o, key: 'kg-' + key, vsHead: P_VS + (o.vsHead || ''), vs: P_V + (o.vs || ''), fsHead: 'varying vec4 vP; varying vec3 vO;' + GOLD + (o.fsHead || ''), fsN: P_N + (o.fsN || '') });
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

export const WATER = 0.2; // 水面高度：毛孩站在 y = 0，水到腳踝
const WOOD = '#d79a58', WOOD2 = '#e9b878', INK = '#2a2350';
const inst = (geo, mat, n, cast = true) => { const m = new T.InstancedMesh(geo, mat, n); m.instanceMatrix.setUsage(T.DynamicDrawUsage); m.frustumCulled = false; m.castShadow = cast; m.receiveShadow = cast; m.count = 0; return m; };
const attr = (geo, name, n, k) => { const a = new T.InstancedBufferAttribute(new Float32Array(n * k), k).setUsage(T.DynamicDrawUsage); geo.setAttribute(name, a); return a; };

// ═════════ 大木盆與水 ═════════
// new Tub({ r, stands, pails })：木盆、盆底、水面、四個補給站、三個水桶。角度 a 的方向是 (cos a, sin a)，+z 朝鏡頭
// ripple(x, z, amp) 水面放一圈漣漪；wake(i, x, z, 半徑, 0～1) 第 i 隻毛孩腳邊的水波（半徑＝會嚇到魚的距離）；tip(i) 第 i 個水桶倒一下
const rimH = a => lerp(0.62, 0.3, smooth(-0.45, 0.5, Math.sin(a))), NR = 20;
const CAUS = 'float caus(vec2 p, float t){ vec2 q = p + .35 * vec2(vn(p * .9 + t * .5), vn(p * .9 + 7. - t * .45)); float a = abs(vn(q * 1.35 + vec2(t * .32, -t * .21)) - vn(q * 1.35 + vec2(-t * .27, t * .3) + 11.)); float b = abs(vn(q * 2.3 + vec2(-t * .3, t * .26) + 3.) - vn(q * 2.3 + vec2(t * .22, t * .33) + 23.)); return smoothstep(.13, .0, a) * .75 + smoothstep(.10, .0, b) * .45; }';
const standGeo = () => once('stand', () => { // 正面朝 +Z（盆子中間）
  const p = new Parts(), O = { r: 0.55, e: 0.05, ao: 0.2 }, P = { r: 0.7, e: 0.22 }; p.add(G.box(1.25, 0.5, 0.56, 0.08, 1), mx(0, 0.25, 0), WOOD2, O).add(G.box(1.42, 0.1, 0.7, 0.05, 1), mx(0, 0.54, 0), '#b8743a', O);
  for (let i = 0; i < 5; i++) p.add(G.box(0.24, 0.32, 0.05, 0.03, 1), mx(-0.5 + i * 0.25, 0.32, 0.3, -0.08), i % 2 ? '#fff6e4' : '#2f7fd6', { r: 0.7, e: 0.1 }); // 藍白相間的短簾
  for (const [x, rz] of [[-0.42, 0.34], [-0.2, 0.12], [0.44, -0.3]]) { const M = mx(x, 0.58, -0.08, -0.12, 0, rz); p.add(G.cyl(0.024, 0.028, 0.2, 8), M.clone().multiply(mx(0, 0.1, 0)), '#e8c48c', O).add(G.tor(0.16, 0.026, 5, 16), M.clone().multiply(mx(0, 0.34, 0)), x < -0.3 ? '#ff8fb8' : x < 0 ? '#5fd6b7' : '#ffd23f', { r: 0.3, e: 0.15 }).add(G.cyl(0.155, 0.155, 0.012, 14), M.clone().multiply(mx(0, 0.34, 0, PI / 2)), '#fffaf0', P); }
  return p.done();
});
// 補給站的牌子：藍底的大圓牌＋紙網圖示，永遠面對鏡頭；原點在柱腳
const boardGeo = () => once('board', () => new Parts().add(G.cyl(0.05, 0.06, 0.6, 10), mx(0, 0.25, -0.03), '#c98f56', { r: 0.6 }).add(G.cyl(0.56, 0.56, 0.1, 40), mx(0, 0.98, 0, PI / 2), '#fff8ea', { r: 0.4, e: 0.22, w: 1 }).add(G.cyl(0.49, 0.49, 0.03, 40), mx(0, 0.98, 0.05, PI / 2), '#1668e0', { r: 0.4, e: 0.3, w: 1 }).done());
const iconMat = () => once('poiIcon', () => { const t = new T.Texture(); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; const m = new T.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, fog: false, visible: false }); if (typeof Image !== 'undefined') { const im = new Image(); im.onload = () => { const c = document.createElement('canvas'); c.width = c.height = 256; c.getContext('2d').drawImage(im, 0, 0, 256, 256); t.image = c; t.needsUpdate = true; m.visible = true; }; let v = icon('poi').replace(/<svg\b/, '<svg width="256" height="256"'); if (!/xmlns=/.test(v)) v = v.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"'); im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(v); } return m; });
const pailGeo = () => once('pail', () => { const p = new Parts(), O = { r: 0.6, e: 0.05 }; p.add(G.lathe([[0.001, 0.03], [0.3, 0.03], [0.32, 0], [0.4, 0.56], [0.43, 0.6], [0.36, 0.6], [0.34, 0.5], [0.001, 0.48]], 28), null, WOOD2, O).add(G.cyl(0.345, 0.345, 0.02, 28), mx(0, 0.5, 0), '#7fd6f2', { r: 0.15, e: 0.25 }); for (const [y, r] of [[0.14, 0.342], [0.42, 0.385]]) p.add(G.tor(r, 0.026, 6, 32), mx(0, y, 0, PI / 2), '#e0a42e', { r: 0.35, e: 0.1 }); for (const q of [-1, 1]) p.add(G.box(0.1, 0.24, 0.07, 0.03, 1), mx(q * 0.4, 0.66, 0), WOOD, O); return p.add(G.cyl(0.035, 0.035, 0.84, 10), mx(0, 0.73, 0, 0, 0, PI / 2), '#c98f56', O).done(); });
const lampGeo = () => once('lamp', () => { const p = new Parts(); p.add(G.cyl(0.035, 0.045, 0.5, 8), mx(0, 0.25, 0), '#8a4a2a', { r: 0.6 }).add(G.lathe([[0.001, 0.5], [0.12, 0.5], [0.13, 0.53], [0.001, 0.54]], 18), null, INK, { r: 0.5 }).add(surf(24, 12, (u, v, o) => { const a = u * TAU, r = (0.13 + 0.12 * Math.sin(v * PI) ** 0.7) * (1 + 0.035 * Math.cos(v * 9 * TAU)); o.set(Math.sin(a) * r, 0.53 + v * 0.44, -Math.cos(a) * r); }), null, '#ff9a4a', { r: 0.7, e: 1.05, w: 1 }).add(G.lathe([[0.001, 0.96], [0.13, 0.96], [0.12, 1.0], [0.001, 1.01]], 18), null, INK, { r: 0.5 }); return p.done(); });
export class Tub {
  constructor({ r = 6, stands = NONE_A, pails = NONE_A } = NONE) {
    this.g = new T.Group(); this.r = r; this.ri = 0; this.R = Array.from({ length: NR }, () => new T.Vector4(0, 0, 9, 0)); this.W = Array.from({ length: 8 }, () => new T.Vector4(0, 0, 1, 0)); this.K = new T.Vector4(0, 0, 0, 0); this.call = 0; this.own = [];
    const mesh = (geo, mat, cast) => { const e = new T.Mesh(geo, mat); e.castShadow = cast; e.receiveShadow = true; this.g.add(e); return e; }, W0 = 0.46, SEG = 144;
    // 盆緣：北邊高、南邊矮；一片一片的木板在著色器裡畫
    const pf = [[0, 0], [0, 0.9], [0.1, 1], [0.34, 1], [0.44, 0.9], [W0, 0.55], [W0 + 0.02, -0.7]], cv = []; for (let i = 0; i < pf.length - 1; i++) for (let k = 0; k < 2; k++) cv.push([lerp(pf[i][0], pf[i + 1][0], k / 2), lerp(pf[i][1], pf[i + 1][1], k / 2)]); cv.push(pf[pf.length - 1]);
    const rim = new Parts().add(surf(SEG, cv.length - 1, (u, v, o) => { const a = -u * TAU, [d, y] = cv[Math.min(cv.length - 1, Math.round(v * (cv.length - 1)))], h = rimH(a); o.set(Math.cos(a) * (r + d), y * h, Math.sin(a) * (r + d)); }), null, '#ffffff', { r: 0.6, w: 1 });
    for (const y of [0.1, -0.02]) rim.add(G.tor(r + W0 + 0.02, 0.055, 6, 120), mx(0, y, 0, PI / 2), '#e0a42e', { r: 0.4, e: 0.08 }); // 竹箍
    const wood = once('rimM', () => solid('rim', { rim: 0.8, fs: `if (vP.w > .5) { float an = atan(vO.z, vO.x) / 6.28318 * 44., id = floor(an), f = fract(an), px = fwidth(an) + .001, rr = length(vO.xz); float j = fract(sin(id * 12.7) * 43.7); vec3 c = mix(${lin('#d08f4c')}, ${lin('#efc182')}, j); c *= 1. - .10 * smoothstep(.55, .9, sin((vO.y * 3. + rr * 5.) * 7. + j * 20. + sin(an * 3.) * .8)); float gr = smoothstep(.06 + px, .03, min(f, 1. - f)); diffuseColor.rgb = mix(c, ${lin('#8f5627')}, gr * .75 * step(px, .5)); if (vO.y < ${(WATER + 0.05).toFixed(2)} && rr < ${(r + 0.05).toFixed(2)}) diffuseColor.rgb *= .72; }` })); this.own.push(rim); // 泡到水的地方顏色深一點
    this.rim = mesh(rim.done(), wood, true);
    // 盆底：淺水藍，晃動的光紋
    this.bm = toy({ key: 'kg-bed', vertexColors: false, color: '#ffffff', roughness: 0.75, rim: 0, world: true, fsHead: CAUS, fs: `float br = length(vW.xz) / ${r.toFixed(2)}; vec3 bc = mix(${lin('#6fe0f2')}, ${lin('#22a4e0')}, smoothstep(.2, 1.02, br)); vec2 sg = vW.xz * vec2(.62, 1.24); float row = floor(sg.y); vec2 sq = vec2(fract(sg.x + mod(row, 2.) * .5) - .5, fract(sg.y)); float sd = length(vec2(sq.x, sq.y * .5)); /* 盆底淡淡的青海波花紋 */ float sl = smoothstep(.035, .015, abs(fract(sd * 6.) - .5) * .16) * step(sd, .5); bc *= 1. + .07 * sl; float cs = caus(vW.xz * .85, uTime); bc = mix(bc, vec3(.86, 1., 1.), cs * .22); diffuseColor.rgb = bc * (1. - .28 * smoothstep(.93, 1., br));`, fsN: 'totalEmissiveRadiance += vec3(.55, .82, .86) * cs * .07 + diffuseColor.rgb * .20;' });
    this.bed = mesh(new T.CircleGeometry(r + 0.04, 96).rotateX(-PI / 2), this.bm, false); this.bed.position.y = 0.006;
    // 水面：一層很薄的顏色＋漣漪、毛孩腳邊的水波、燈籠的倒影、金鯉的光暈
    const L = (this.lamps = Array.from({ length: 5 }, (_, i) => (-0.5 + (i - 2) * 0.115) * PI)).map(a => new T.Vector2(Math.cos(a) * (r + 0.26), Math.sin(a) * (r + 0.26)));
    this.wm = new T.ShaderMaterial({ transparent: true, depthWrite: false, premultipliedAlpha: true, fog: false, toneMapped: false, uniforms: { uTime: SHARED.uTime, uR: { value: this.R }, uW: { value: this.W }, uK: { value: this.K }, uL: { value: L }, uD: { value: 1 } }, vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `varying vec3 vW; uniform float uTime, uD; uniform vec4 uR[${NR}], uW[8], uK; uniform vec2 uL[5]; ${SATU} ${NOISE} void main(){ vec2 p = vW.xz; float R = ${r.toFixed(2)}, e = length(p), px = fwidth(p.x) * 1.3, h = 0., hi = 0., dk = 0.; vec2 nz = vec2(vn(p * 1.7 + uTime * .5), vn(p * 1.7 + 9. - uTime * .45)) - .5;
        for (int i = 0; i < ${NR}; i++) { vec4 q = uR[i]; float L = .55 + q.w * .75, u = q.z / L; if (u >= 1.) continue; float d = length(p - q.xy + nz * .05), rd = .06 + (1. - pow(1. - u, 2.)) * (.28 + .95 * q.w), w = (.022 + .035 * q.w) * (1. - u * .55); float a = (1. - u) * min(1., .5 + q.w); hi += smoothstep(w + px, w * .4, abs(d - rd)) * a; hi += smoothstep(w * .7 + px, w * .3, abs(d - rd * .55)) * a * .5 * step(.35, q.w); dk += smoothstep(w * 2.4, w, abs(d - rd + w * 2.2)) * a * .3; }
        for (int i = 0; i < 8; i++) { vec4 q = uW[i]; if (q.w < .02) continue; vec2 v = p - q.xy; float d = length(v) + (vn(v * 2.2 + uTime * 1.7) - .5) * .12 * q.w; if (d > q.z + .3) continue; for (int j = 0; j < 3; j++) { float u = fract(uTime * (.8 + .5 * q.w) + float(j) / 3.), rd = mix(.36, q.z, u), w = (.018 + .055 * q.w) * (1. - u * .5); hi += smoothstep(w + px, w * .35, abs(d - rd)) * q.w * (1. - u) * 1.25; dk += smoothstep(w * 2.6, w, abs(d - rd + w * 2.2)) * q.w * (1. - u) * .3; } }
        vec2 r2 = p + nz * .5; float lm = 0.; for (int i = 0; i < 5; i++) { vec2 v = r2 - uL[i]; float g = smoothstep(.34, .02, abs(v.x + sin(v.y * 7. - uTime * 2.6) * .07)) * smoothstep(2.6, .2, v.y) * step(0., v.y); lm += g * (.45 + .55 * sin(v.y * 9. - uTime * 3.2 + vn(p * 3.) * 5.)); } lm = max(lm, 0.); /* 燈籠的倒影，被水波切成一段一段 */
        float gl = smoothstep(.80, .93, vn(p * 2.4 + vec2(uTime * .5, -uTime * .35)) * .6 + vn(p * 5.5 - uTime * .6) * .4); /* 水面的亮點 */
        float edge = smoothstep(R - .13, R - .05, e + nz.x * .1); vec3 c = ${lin('#2f9fdc')} * .15; float a = .15; c += vec3(.75, .95, 1.) * edge * .5; a += edge * .35;
        float kd = length(p - uK.xy); if (uK.w > .01) { float an = atan(p.y - uK.y, p.x - uK.x), ry = .72 + .28 * sin(an * 8. + uTime * 1.3); float g = smoothstep(uK.z, .15, kd) * uK.w; float ln = smoothstep(.05 + px, .02, abs(kd - uK.z * (.72 + .06 * sin(uTime * 3.)))) * uK.w; vec3 gc = vec3(1.25, .82, .16); c = mix(c, gc * .7, g * .42 * ry); a = mix(a, .62, g * .42); c += gc * ln * .8; a = max(a, ln * .7); }
        c = mix(c, ${lin('#1a5f9e')} * a, saturate(dk)); hi = saturate(hi); c = mix(c, vec3(.92, 1.04, 1.08), hi * .88); a = max(a, hi * .88); c += vec3(1.25, .62, .22) * lm * .75 + vec3(.95, 1., .95) * gl * .42; a = min(1., a + lm * .3 + gl * .25); gl_FragColor = vec4(c, a); }` });
    this.water = mesh(new T.CircleGeometry(r + 0.03, 96).rotateX(-PI / 2), this.wm, false); this.water.position.y = WATER; this.water.renderOrder = 3; this.water.receiveShadow = false;
    // 北邊的小燈籠
    const lg = new Parts(); lg.l = this.lamps.map(a => { const g = lampGeo().clone(); g.applyMatrix4(mx(Math.cos(a) * (r + 0.26), rimH(a) - 0.04, Math.sin(a) * (r + 0.26))); return g; }); this.lampM = mesh(lg.done(), base(), true);
    this.sm = borrow('stand', u => solid('stand', { u, fsHead: 'uniform vec4 uA;', fsN: 'totalEmissiveRadiance += diffuseColor.rgb * uA.x * (vP.w > .5 ? .14 + .12 * sin(uTime * 9.) : .16);' }));
    this.st = stands.map(a => ({ a, x: Math.cos(a) * (r + 0.72), z: Math.sin(a) * (r + 0.72), y: 0 })); if (stands.length) { this.sk = inst(standGeo(), this.sm, stands.length); this.sk.count = stands.length; this.st.forEach((s, i) => { M1.compose(V1.set(s.x, s.y, s.z), Q1.setFromEuler(E1.set(0, Math.atan2(-s.x, -s.z) * (s.z > 0 ? 0.55 : 0.62), 0)), S1.setScalar(s.z > 0 ? 0.92 : 1.05)); this.sk.setMatrixAt(i, M1); }); this.g.add(this.sk); this.bd = inst(boardGeo(), this.sm, stands.length); this.ic = inst(once('iconG', () => new T.PlaneGeometry(0.86, 0.86).translate(0, 0.98, 0.075)), iconMat(), stands.length, false); this.bd.count = this.ic.count = stands.length; this.ic.renderOrder = 4; this.g.add(this.bd, this.ic); this.poseBoards(0); } // 攤子轉向盆子，但不要整個背對鏡頭
    this.pl = pails.map(a => ({ a, t: 9 })); if (pails.length) { this.pk = inst(pailGeo(), base(), pails.length); this.pk.count = pails.length; this.g.add(this.pk); } this.posePails();
  }
  poseBoards(time) { // 平常輕輕晃；有人網子破了就左右招手、變大
    const c = this.call; this.st.forEach((s, i) => { M1.compose(V1.set(s.x, 0.52, s.z), Q1.setFromEuler(E1.set(-0.42, 0, 0.05 * Math.sin(time * 1.6 + i) + 0.3 * c * Math.sin(time * 7 + i))), S1.setScalar(1 + 0.16 * c + 0.05 * c * Math.sin(time * 9))); this.bd.setMatrixAt(i, M1); this.ic.setMatrixAt(i, M1); }); this.bd.instanceMatrix.needsUpdate = this.ic.instanceMatrix.needsUpdate = true;
  }
  posePails() { this.pl.forEach((p, i) => { const u = p.t, k = u < 0.18 ? easeOut(u / 0.18) : u < 0.75 ? 1 : 1 - smooth(0.75, 1.15, u), h = rimH(p.a), d = this.r + 0.34 - k * 0.2; M1.compose(V1.set(Math.cos(p.a) * d, h + 0.0 + k * 0.42, Math.sin(p.a) * d), Q1.setFromEuler(E1.set(k * 1.75, Math.atan2(-Math.cos(p.a), -Math.sin(p.a)), 0, 'YXZ')), S1.setScalar(1.15)); this.pk.setMatrixAt(i, M1); }); E1.order = 'XYZ'; if (this.pk) this.pk.instanceMatrix.needsUpdate = true; }
  ripple(x, z, amp = 0.4) { this.R[this.ri].set(x, z, 0, amp); this.ri = (this.ri + 1) % NR; }
  wake(i, x, z, rad, amp) { if (this.W[i]) this.W[i].set(x, z, rad, amp); }
  koi(x, z, k) { this.K.set(x, z, 1.55, k); }
  tip(i) { if (this.pl[i]) this.pl[i].t = 0; }
  mouth(i, out) { const p = this.pl[i]; return out.set(Math.cos(p.a) * (this.r - 0.2), rimH(p.a) + 0.55, Math.sin(p.a) * (this.r - 0.2)); }
  update(dt, time, s = NONE) { for (const q of this.R) q.z += dt; let mv = false; for (const p of this.pl) if (p.t < 2) { p.t += dt; mv = true; } if (mv) this.posePails(); if (s.call !== undefined) this.call += ((s.call ? 1 : 0) - this.call) * (1 - Math.exp(-9 * dt)); this.sm.userData.A.x = this.call; if (this.bd) this.poseBoards(time); }
  dispose() { this.g.parent?.remove(this.g); this.rim.geometry.dispose(); this.bed.geometry.dispose(); this.water.geometry.dispose(); this.lampM.geometry.dispose(); this.bm.dispose(); this.wm.dispose(); this.sk?.dispose(); this.bd?.dispose(); this.ic?.dispose(); this.pk?.dispose(); giveBack(this.sm); this.sm = null; }
}
const NONE_A = [];

// ═════════ 金魚 ═════════
// new Fishes(max)：全部的魚（盆裡的、在網子上蹦的、小木桶裡的），一種魚一個 InstancedMesh。
// 每格 begin() → add(種類, x, y, z, 朝向, { pitch, roll, s 大小, ph 擺尾相位, amp 擺尾幅度 }) → end()。頭朝 +Z（朝向 a 的前進方向是 (sin a, cos a)）
// 從正上方看最好認：身體圓胖、尾巴是攤開的大扇子。旗標 1：紅白花的花紋；2：金鯉
const fishGeo = k => once('fish' + k, () => {
  const p = new Parts(), D = { red: ['#ff3d1f', '#ff7a3a', 0.15, 0.13], mix: ['#ffffff', '#fff3ec', 0.215, 0.18], black: ['#2b2440', '#6a5a9a', 0.215, 0.18], koi: ['#ffae00', '#ffe06a', 0.27, 0.23] }[k], L = { red: 0.66, mix: 0.98, black: 0.8, koi: 1.6 }[k], [c, fin, w, h] = D, koi = k === 'koi', bl = k === 'black', O = { r: koi ? 0.26 : 0.32, m: koi ? 0.22 : 0, e: koi ? 0.42 : bl ? 0.06 : 0.34, w: k === 'mix' ? 1 : koi ? 2 : 0 }, F = { r: 0.45, m: 0, e: koi ? 0.5 : bl ? 0.2 : 0.36, w: koi ? 2 : 0 }, zN = L * 0.46, zT = -L * 0.16, body = koi ? 1.0 : 0.62;
  const z0 = L * 0.46, z1 = z0 - L * body; p.add(surf(koi ? 18 : 14, koi ? 16 : 11, (u, v, o) => { const a = u * TAU, q = Math.sin(Math.min(1, v * 1.02) * PI * (koi ? 0.93 : 0.95)) ** 0.62 * (1 - 0.34 * smooth(0.35, 1, v)); o.set(-Math.sin(a) * w * q, Math.cos(a) * h * q, z0 - v * (z0 - z1)); }), null, c, { ...O, top: undefined });
  const fan = (x, z, ry, l, wd, rx = 0) => p.add(new T.SphereGeometry(1, 14, 4), mx(x, 0.0, z, 0, ry, 0).multiply(mx(0, 0, -l * 0.86, rx)).multiply(mx(0, 0, 0, 0, 0, 0, wd, 0.022, l)), fin, F); // 尾巴的一瓣
  const tz = z1 + 0.03, tl = L * (koi ? 0.17 : 0.2) * (k === 'black' ? 1.12 : 1); if (koi) { for (const q of [-1, 1]) fan(0, tz, q * 0.42, tl * 1.05, tl * 0.44); fan(0, tz, 0, tl * 0.75, tl * 0.4); } else { for (const q of [-1, 1]) { fan(0, tz, q * 0.88, tl, tl * 0.5); fan(0, tz, q * 0.3, tl * 1.14, tl * 0.48); } }
  for (const q of [-1, 1]) { p.add(new T.SphereGeometry(1, 10, 4), mx(q * w * 1.12, -h * 0.25, z0 - L * (koi ? 0.27 : 0.3), 0, q * -0.75, q * 0.25, w * (koi ? 0.62 : 0.6), 0.02, w * (koi ? 0.38 : 0.42)), fin, F); // 胸鰭
    if (bl) p.add(new T.SphereGeometry(0.085, 12, 9), mx(q * w * 0.92, h * 0.45, z0 - L * 0.15), '#2b2440', { r: 0.25, e: 0.15 }).add(new T.SphereGeometry(0.068, 12, 9), mx(q * w * 1.1, h * 0.72, z0 - L * 0.13), '#fff1c2', { r: 0.2, e: 0.45 }).add(new T.SphereGeometry(0.04, 8, 6), mx(q * w * 1.2, h * 0.98, z0 - L * 0.12), '#1b1730', { r: 0.15 }); // 出目金的大眼睛
    else { const e = koi ? 0.05 : 0.034; p.add(new T.SphereGeometry(e, 7, 5), mx(q * w * (koi ? 0.47 : 0.6), h * (koi ? 0.38 : 0.44), z0 - L * (koi ? 0.14 : 0.13)), '#1b1730', { r: 0.15 }); } if (koi) p.add(tube([[q * 0.08, -0.02, z0 - 0.02], [q * 0.17, 0, z0 + 0.06], [q * 0.22, 0.02, z0 + 0.02]], 0.014, 6, 5), null, '#fff0b8', { r: 0.4, e: 0.3 }); } // 金鯉的鬍鬚
  p.add(new T.SphereGeometry(1, 6, 4), mx(0, h * 0.92, (z0 + z1) / 2 + 0.02, 0, 0, 0, 0.022, h * 0.42, L * (koi ? 0.17 : 0.13)), fin, F); return p.done(); // 背鰭
});
export const FS = 1.32; // 魚整體放大（比賽鏡頭下才看得清楚；跟規則檔的 len 對得上）
const FL = { red: 0.66, mix: 0.98, black: 0.8, koi: 1.6 }, KINDS = ['red', 'mix', 'black', 'koi'];
const fishMat = () => once('fishM', () => knee(solid('fish', { rim: 1.5, vsHead: 'attribute vec3 iP;', vs: 'float wt = smoothstep(.16, -.55, position.z / iP.z); transformed.x += sin(iP.x - position.z / iP.z * 3.4) * iP.y * iP.z * (.03 + .24 * wt * wt); transformed.z += abs(sin(iP.x)) * .02 * wt;', // 尾巴擺得最大，頭只晃一點點
  fsHead: '', fs: `if (vP.w > .5 && vP.w < 1.5) { vec2 q = vO.xz; float nz = .012 * sin(vO.z * 40. + vO.x * 31.); float d = min(length((q - vec2(.035, .20)) / vec2(1.15, .85)) - .118, length((q - vec2(-.045, -.055)) / vec2(1.05, .8)) - .092) + nz; /* 白底，背上兩大塊紅斑 */ diffuseColor.rgb = mix(diffuseColor.rgb, ${lin('#f5281c')}, smoothstep(.012, -.012, d)); }
    if (vP.w > 1.5) { vec2 s = vec2(vO.x * 13., vO.z * 11.); float rw = floor(s.y); s.x += mod(rw, 2.) * .5; vec2 f = fract(s) - .5; diffuseColor.rgb *= 1. - .16 * smoothstep(.40, .50, length(f + vec2(0., .18))) * step(abs(vO.x), .24); }` }), 'vP.x + .3')); // 金鯉的鱗片
export class Fishes {
  constructor(max = 96) { this.g = new T.Group(); this.k = {}; for (const k of KINDS) { const n = k === 'koi' ? 4 : k === 'red' ? max : max >> 1, geo = fishGeo(k).clone(), iP = attr(geo, 'iP', n, 3), m = inst(geo, fishMat(), n); m.receiveShadow = false; this.g.add(m); this.k[k] = { m, iP, n, c: 0 }; } }
  begin() { for (const k of KINDS) this.k[k].c = 0; }
  add(k, x, y, z, yaw, o = NONE) { const q = this.k[k]; if (!q || q.c >= q.n) return; const i = q.c++; M1.compose(V1.set(x, y, z), Q1.setFromEuler(E1.set(o.pitch || 0, yaw, o.roll || 0, 'YXZ')), S1.setScalar((o.s ?? 1) * FS)); E1.order = 'XYZ'; q.m.setMatrixAt(i, M1); q.iP.setXYZ(i, o.ph || 0, o.amp ?? 0.6, FL[k]); }
  put(k, mat, o = NONE) { const q = this.k[k]; if (!q || q.c >= q.n) return; const i = q.c++; q.m.setMatrixAt(i, mat); q.iP.setXYZ(i, o.ph || 0, o.amp ?? 0.6, FL[k]); } // 直接給矩陣（在網子上蹦）
  end() { for (const k of KINDS) { const q = this.k[k]; q.m.count = q.c; q.m.visible = q.c > 0; if (q.c) q.m.instanceMatrix.needsUpdate = q.iP.needsUpdate = true; } }
  dispose() { this.g.parent?.remove(this.g); for (const k of KINDS) { this.k[k].m.geometry.dispose(); this.k[k].m.dispose(); } }
}

// ═════════ 紙網（ポイ） ═════════
// new Poi(玩家色)：原點在握點、+Y 往網面。每格 update(dt, time, { k 大小, left 剩幾格 0～5 })；tear() 破掉的瞬間
export const NETY = 0.8; // 網面中心離握點多遠
export class Poi {
  constructor(color = '#ff4d4d') {
    this.g = new T.Group(); this.g.matrixAutoUpdate = false; this.s = { k: 1, left: 5 }; this.bt = 9; this.ph = Math.random() * 9; this.pm = borrow('poi', u => solid('poi', { u, rim: 1.4, fsHead: 'uniform vec3 uC;', fs: 'if (vP.w > .5) diffuseColor.rgb = uC;', fsN: 'if (vP.w > .5) totalEmissiveRadiance += uC * .12;' })); this.pm.userData.C.set(color);
    this.a = hard(once('poiG', () => new Parts().add(G.cap(0.042, 0.42, 6, 10), mx(0, 0.15, 0), '#fff3dc', { r: 0.4, e: 0.08 }).add(G.cyl(0.056, 0.056, 0.13, 12), mx(0, 0.39, 0), '#ffffff', { r: 0.3, w: 1 }).add(G.tor(0.37, 0.052, 10, 40), mx(0, NETY, 0), '#ffffff', { r: 0.28, w: 1 }).done()), this.pm); this.a.receiveShadow = false;
    this.p = veil(once('paper', () => new T.CircleGeometry(0.36, 40).translate(0, NETY, 0)), once('paperM', () => glass(`vec2 q = (vUv - .5) * 2.; float r = length(q), px = fwidth(r) * 1.2, wet = uA.x, nz = vn(q * 5. + uA.w * 7.) - .5; float d = 9.; /* 洞：用掉第 2、3、4 格各多破一個，越破越大 */
      d = min(d, length(q - vec2(.22, .30)) - .30 * smoothstep(.3, .5, wet) - .14 * smoothstep(.5, .9, wet)); d = min(d, wet > .5 ? length(q - vec2(-.40, -.02)) - .24 * smoothstep(.5, .7, wet) - .06 * smoothstep(.7, .9, wet) : 9.); d = min(d, wet > .7 ? length(q - vec2(.16, -.46)) - .27 * smoothstep(.7, .85, wet) : 9.); d += nz * .10; if (uA.y > .5) d = .70 + .22 * nz * 2. + .10 * sin(atan(q.y, q.x) * 7. + uA.w) - r < 0. ? 9. : -1.; /* 整張破掉：只剩框邊的碎紙 */
      float a = smoothstep(-px, px, d) * step(r, 1.); if (a < .01) discard; float ln = smoothstep(.045 + px, .02, abs(d - .02)); vec3 dry = vec3(1., .985, .94), we = ${lin('#9fcfe6')}; float bl = smoothstep(.25, .7, wet + nz * .7 - (1. - r) * .15); vec3 c = mix(dry, we, bl * .75) * (.92 + .08 * q.y); c = mix(c, ${lin('#5f93b8')}, ln * .8); float o = mix(.97, .62, bl); o = max(o, ln * .95); a *= o; gl_FragColor = vec4(c * a, a) * uA.z;`, { m: { side: T.DoubleSide } })), 4); this.g.add(this.a, this.p);
  }
  set(c) { this.pm.userData.C.set(c); }
  tear() { this.bt = 0; }
  update(dt, time, s) { const m = this.s; if (s) for (const k in m) if (s[k] !== undefined) m[k] = s[k]; this.bt += dt; this.g.visible = m.k > 0.02; this.p.userData.A.set(m.left > 0 ? (5 - m.left) / 5 : 1, m.left > 0 ? 0 : 1, 1, this.ph); }
  dispose() { this.g.parent?.remove(this.g); giveBack(this.pm); this.pm = null; }
}

// ═════════ 小木桶：漂在每隻毛孩旁邊，裝撈到的魚 ═════════
export class Bowls {
  constructor(n = 8) { this.g = new T.Group(); this.n = n; const geo = once('bowl', () => new Parts().add(G.lathe([[0.001, 0.02], [0.26, 0.02], [0.3, 0.06], [0.355, 0.3], [0.34, 0.33], [0.3, 0.32], [0.28, 0.22], [0.001, 0.21]], 28), null, WOOD2, { r: 0.55, e: 0.06 }).add(G.cyl(0.285, 0.285, 0.012, 28), mx(0, 0.235, 0), '#6fcdf0', { r: 0.12, e: 0.3 }).add(G.tor(0.336, 0.042, 8, 32), mx(0, 0.19, 0, PI / 2), '#ffffff', { r: 0.3, w: 1 }).done()).clone(); this.C = attr(geo, 'iC', n, 3); this.m = inst(geo, once('bowlM', () => solid('bowl', { vsHead: 'attribute vec3 iC; varying vec3 vC;', vs: 'vC = iC;', fsHead: 'varying vec3 vC;', fs: 'if (vP.w > .5) diffuseColor.rgb = vC;', fsN: 'if (vP.w > .5) totalEmissiveRadiance += vC * .12;' })), n); this.g.add(this.m); this.m.count = n; for (let i = 0; i < n; i++) this.m.setMatrixAt(i, HID); }
  color(i, c) { C1.set(c); this.C.setXYZ(i, C1.r, C1.g, C1.b); this.C.needsUpdate = true; }
  set(i, x, y, z, s = 1, tilt = 0, time = 0) { if (s < 0.02) this.m.setMatrixAt(i, HID); else { M1.compose(V1.set(x, y, z), Q1.setFromEuler(E1.set(0.07 * Math.sin(time * 1.9 + i) + tilt, i, 0.07 * Math.cos(time * 1.6 + i * 2))), S1.setScalar(s)); this.m.setMatrixAt(i, M1); } this.m.instanceMatrix.needsUpdate = true; }
  dispose() { this.g.parent?.remove(this.g); this.m.geometry.dispose(); this.m.dispose(); }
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
  add(c, x, y, z, vx, vy, vz, s, life) { const i = this.i, p = this.p[i]; this.i = (i + 1) % this.p.length; p.on = true; p.t = p.dl = p.g = p.d = p.wx = p.wy = p.wz = p.in = 0; p.sx = p.sy = p.sz = 1; p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz; p.s = s; p.life = life; C1.set(c); this.m.instanceColor.setXYZ(i, C1.r, C1.g, C1.b); this.m.instanceColor.needsUpdate = true; this.m.visible = true; return p; }
  update(dt) {
    if (!this.m.visible) return; let live = 0; const L = this.p, m = this.m; for (let i = 0; i < L.length; i++) { const p = L[i]; if (!p.on) continue; live = i + 1; if (p.dl > 0) { p.dl -= dt; m.setMatrixAt(i, HID); continue; } p.t += dt; const u = p.t / p.life; if (u >= 1) { p.on = false; m.setMatrixAt(i, HID); continue; }
      const k = Math.exp(-p.d * dt); p.vx *= k; p.vz *= k; p.vy = p.vy * (p.d ? Math.exp(-p.d * 0.5 * dt) : 1) - p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.g && p.y < 0.05 && p.vy < 0) { p.y = 0.05; p.vy *= -0.35; p.vx *= 0.6; p.vz *= 0.6; } p.rx += p.wx * dt; p.ry += p.wy * dt; p.rz += p.wz * dt;
      const z = p.s * (p.in ? smooth(0, 0.3, u) * (1 - 0.5 * u) : sat(u * 14 + 0.3) * (u > 0.6 ? 1 - ((u - 0.6) / 0.4) ** 2 : 1)); M1.compose(V1.set(p.x, p.y, p.z), Q1.setFromEuler(E1.set(p.rx, p.ry, p.rz)), S1.set(z * p.sx, z * p.sy, z * p.sz)); m.setMatrixAt(i, M1); }
    m.instanceMatrix.needsUpdate = true; m.count = live; if (!live) { m.visible = false; this.i = 0; }
  }
}

const AQUA = ['#8fdcf6', '#dff6ff', '#5cc2f0'];
export class Fx {
  constructor() {
    this.g = new T.Group(); this.r = rng32(23); const mk = (k, o) => toy({ vertexColors: false, key: 'kg-' + k, rim: 1, ...o });
    this.drop = new Swarm(new T.SphereGeometry(1, 10, 7), mk('drop', { roughness: 0.12, rim: 1.8, fsN: 'totalEmissiveRadiance += diffuseColor.rgb * .28;' }), 260, false); this.star = new Swarm(pillow(5, 0.52, 0.36, 30, 2), mk('star', { roughness: 0.35, fsN: 'totalEmissiveRadiance += diffuseColor.rgb * .4;' }), 90, false);
    this.pap = new Swarm(surf(5, 3, (u, v, o) => { const x = u - 0.5, y = v - 0.5; o.set(x, 0.4 * (0.25 - x * x), y * (0.8 + 0.3 * Math.sin(u * 7))); }, false), mk('pap', { roughness: 0.7, side: T.DoubleSide, fsN: 'totalEmissiveRadiance += diffuseColor.rgb * .22;' }), 70, false);
    this.crown = new Swarm(surf(54, 8, (u, v, o) => { const a = u * TAU, n = 0.5 + 0.5 * Math.cos(a * 9), t = v, R = 0.62 + 0.42 * t * t; o.set(Math.sin(a) * R, t * (0.5 + 0.5 * n ** 0.7), -Math.cos(a) * R); }), mk('crown', { roughness: 0.1, rim: 1.6, side: T.DoubleSide, vsHead: 'varying float vH;', vs: 'vH = position.y;', fsHead: 'varying float vH;', fs: `diffuseColor.rgb = mix(${lin('#4fb6ea')}, ${lin('#eafaff')}, smoothstep(.2, .8, vH));`, fsN: 'totalEmissiveRadiance += diffuseColor.rgb * .24;' }), 24, false); this.all = [this.drop, this.star, this.pap, this.crown]; for (const s of this.all) this.g.add(s.m);
  }
  drops(x, y, z, n, o = NONE) { const r = this.r; for (let i = 0; i < n; i++) { const a = ((i + r()) / n) * TAU, v = (o.v ?? 1.8) * (0.6 + r() * 0.7), p = this.drop.add((o.c || AQUA)[i % (o.c || AQUA).length], x + Math.cos(a) * (o.r ?? 0.25), y, z + Math.sin(a) * (o.r ?? 0.25), Math.cos(a) * v + (o.vx || 0), (o.up ?? 3.2) * (0.6 + r() * 0.7), Math.sin(a) * v + (o.vz || 0), (o.s ?? 0.07) * (0.6 + r() * 0.8), (o.life ?? 0.55) * (0.8 + r() * 0.4)); p.g = 12; p.dl = r() * (o.dl || 0); } }
  crownAt(x, z, s, h, life = 0.34) { const p = this.crown.add('#ffffff', x, WATER - 0.04, z, 0, 0, 0, s, life); p.sy = h / s; p.ry = this.r() * 6; }
  scoop(x, z, n) { this.crownAt(x, z, n ? 0.62 : 0.5, n ? 0.62 : 0.4); this.drops(x, WATER, z, n ? 16 : 9, { v: n ? 2 : 1.5, up: n ? 4.4 : 3, s: 0.075, r: 0.45 }); }
  plop(x, z, big) { this.crownAt(x, z, big ? 0.7 : 0.26, big ? 0.7 : 0.24, 0.26); this.drops(x, WATER, z, big ? 14 : 5, { v: big ? 2 : 1, up: big ? 4.4 : 2.4, s: big ? 0.08 : 0.05, r: 0.12 }); }
  dart(x, z, a) { this.drops(x, WATER, z, 4, { v: 0.7, up: 2.1, s: 0.05, r: 0.1, vx: -Math.sin(a) * 1.4, vz: -Math.cos(a) * 1.4, life: 0.36 }); } // 魚竄開：尾巴往後甩出水花
  steps(x, z, k) { this.drops(x, WATER, z, k > 0.7 ? 5 : 2, { v: 0.9 + k, up: 1.6 + 1.6 * k, s: 0.045 + 0.03 * k, r: 0.25, life: 0.4 }); }
  soak(x, z) { this.drops(x, 0.9, z, 24, { v: 2.4, up: 3.6, s: 0.1, r: 0.35, life: 0.65 }); }
  tear(x, y, z) { const r = this.r; for (let i = 0; i < 12; i++) { const a = r() * TAU, v = 1 + r() * 2.2, p = this.pap.add(i % 3 ? '#fffaf0' : '#cfe8f4', x, y, z, Math.cos(a) * v, 2 + r() * 2.6, Math.sin(a) * v, 0.13 + r() * 0.13, 0.75 + r() * 0.4); p.g = 6; p.d = 2; p.rx = r() * 6; p.rz = r() * 6; p.wx = 6 + r() * 8; p.wz = 5 - r() * 10; } this.drops(x, y, z, 8, { v: 1.4, up: 2, s: 0.06, r: 0.1 }); }
  gain(x, y, z, gold) { const r = this.r, n = gold ? 18 : 5; for (let i = 0; i < n; i++) { const a = ((i + r()) / n) * TAU, v = (gold ? 2.8 : 1.6) * (0.7 + r() * 0.5), p = this.star.add(gold ? (i % 3 ? '#ffc61a' : '#fff0a8') : i % 2 ? '#ffd23f' : '#fff3c4', x, y, z, Math.cos(a) * v, (gold ? 5.4 : 3.6) * (0.7 + r() * 0.5), Math.sin(a) * v, (gold ? 0.2 : 0.12) * (0.8 + r() * 0.4), gold ? 0.9 : 0.55); p.g = 10; p.rx = -0.8; p.wz = 9 - r() * 18; } }
  pour(x, y, z, dx, dz, k = 1) { const r = this.r; for (let i = 0; i < 5 * k; i++) { const p = this.drop.add(AQUA[i % 3], x + (r() - 0.5) * 0.45, y + r() * 0.2, z + (r() - 0.5) * 0.45, dx * (2 + r() * 1.6), 0.6 + r(), dz * (2 + r() * 1.6), 0.09 + r() * 0.09, 0.5 + r() * 0.2); p.g = 9; } }
  update(dt) { for (const s of this.all) { s.update(dt); } }
  dispose() { this.g.parent?.remove(this.g); for (const s of this.all) { s.m.geometry.dispose(); s.m.material.dispose(); s.m.dispose(); } }
}

// 開場先把材質編好，第一次出現才不會卡
export function warmKingyo(stage) {
  const g = new T.Group(), tub = new Tub({ r: 6, stands: [0, 1], pails: [2] }), fish = new Fishes(8), poi = new Poi(), bowl = new Bowls(1), sg = new Signs(4), fx = new Fx(); fish.begin(); for (const k of KINDS) fish.add(k, 0, 0.1, 0, 0); fish.end(); sg.begin(); sg.add(0, 0, 1, 0, 0.3); sg.end(); bowl.set(0, 0, 0, 0); fx.scoop(0, 0, 3); fx.tear(0, 1, 0); fx.gain(0, 1, 0, true); fx.update(0.02); poi.update(0.016, 0, { k: 1, left: 3 }); const all = [tub, fish, poi, bowl, sg, fx]; for (const p of all) g.add(p.g);
  const rt = stage.r.getRenderTarget(); stage.scene.add(g); stage.r.setRenderTarget(stage.pipe.main || null); stage.r.compile(stage.scene, stage.dir.cam); stage.r.setRenderTarget(rt); stage.scene.remove(g); for (const p of all) p.dispose();
}
