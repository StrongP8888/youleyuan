// 第二輪：寶箱、丟的道具、狀態、玩具武器。介面見 docs/API.md「core/props2.js」。
// 前半段的小工具（零件合併、材質、貼地片）跟 props.js 是同一套做法；props.js 沒有輸出它們，所以這裡放一份自己的。
import { T, SHARED } from './stage.js';
import { toy, G, mx, NOISE } from './geo.js';
import { TAU, sat, lerp, smooth, back, easeOut, rng32 } from './util.js';
import { chestLid, qmark } from './props.js';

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
const solid = (key, o = {}) => toy({ rim: 1.15, ...o, key: 'p2-' + key, vsHead: P_VS + (o.vsHead || ''), vs: P_V + (o.vs || ''), fsHead: 'varying vec4 vP; varying vec3 vO;' + GOLD + (o.fsHead || ''), fsN: P_N + (o.fsN || '') });
// 金色過曝時往淡黃走，不要變成粉橘色
const KNEE = `{ float mv = max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b)); if (mv > .62) { float ov = mv - .62; vec3 h = outgoingLight / mv; outgoingLight = mix(h, vec3(1., .80, .18), saturate(ov * .8) * smoothstep(.75, .35, h.b) * KM) * (.62 + min(ov, 2.4) * .74); } }`;
const knee = (m, km) => { const f = m.onBeforeCompile; m.onBeforeCompile = (q, g) => { f(q, g); q.fragmentShader = q.fragmentShader.replace('#include <opaque_fragment>', `if (${km} > .4) ${KNEE.replace('KM', '1.')}\n#include <opaque_fragment>`); }; return m; };
const base = () => once('m', () => knee(solid('base'), 'vP.x'));
// 每個實體要有自己數值的不透明材質：從池子借，用完還回去（不真的釋放，著色器就不用重編）
const free = new Map();
function borrow(key, make) { const l = free.get(key); if (l?.length) return l.pop(); const A = new T.Vector4(), m = make({ uA: { value: A } }); m.userData.A = A; m.userData.key = key; return m; }
function giveBack(m) { if (!m) return; const k = m.userData.key; if (!free.has(k)) free.set(k, []); if (!free.get(k).includes(m)) free.get(k).push(m); }

// 著色器材質：輸出「預乘透明度」，所以同一次繪製裡可以同時有遮色（a > 0）與加亮（a = 0）
const VN = 'varying vec2 vUv; varying vec3 vN, vV, vO; ';
const glass = (fs, o = {}) => new T.ShaderMaterial({
  transparent: true, depthWrite: false, premultipliedAlpha: true, fog: false, toneMapped: false, ...o.m,
  uniforms: { uTime: SHARED.uTime, uA: { value: new T.Vector4() }, uC: { value: new T.Color() }, uC2: { value: new T.Color() } },
  vertexShader: `${VN} uniform float uTime; uniform vec4 uA; ${o.vsHead || ''} void main(){ vUv = uv; vO = position; vec3 p = position, n = normal; ${o.vs || ''} vec4 mv = modelViewMatrix * vec4(p, 1.); ${o.mv || ''} vV = -mv.xyz; vN = normalMatrix * n; gl_Position = projectionMatrix * mv; }`,
  fragmentShader: `${VN} uniform float uTime; uniform vec4 uA; uniform vec3 uC, uC2; ${SATU} ${NOISE} ${o.fsHead || ''} void main(){ ${fs} }`,
});
function feed(r, s, c, g, m) { const d = this.userData, u = m.uniforms; if (d.A) u.uA.value.copy(d.A); if (d.C) u.uC.value.copy(d.C); if (d.C2) u.uC2.value.copy(d.C2); m.uniformsNeedUpdate = true; }
function veil(geo, mat, order = 0) { const e = new T.Mesh(geo, mat); e.userData.A = new T.Vector4(); e.onBeforeRender = feed; e.renderOrder = order; return e; }
const hard = (geo, mat = base()) => { const e = new T.Mesh(geo, mat); e.castShadow = e.receiveShadow = true; return e; };
const flat = () => once('flat', () => new T.PlaneGeometry(2, 2).rotateX(-PI / 2)); // 貼地的方片，邊長 2；uv 的 v 往 −Z
const DECAL = { polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 };
// 地上的柔和暗影。uA：x 濃度
const shadeMat = () => once('shade', () => glass(`float r = length(vUv * 2. - 1.); float a = uA.x * pow(smoothstep(1., .05, r), 1.4); gl_FragColor = vec4(${lin('#1b2450')} * a, a);`, { m: DECAL }));
const blob = (r, k = 0.4) => { const e = veil(flat(), shadeMat(), 1); e.scale.set(r, 1, r); e.userData.A.x = k; e.position.y = 0.02; return e; };
const GLINT = SATU + 'float glint(vec2 q){ q = abs(q); float d = q.x * q.y, r = length(q); return smoothstep(.022, 0., d) * smoothstep(1., .25, r) + smoothstep(.34, 0., r); }';
const STAR5 = `float star5(vec2 p, float r){ float a = atan(p.x, p.y), k = 6.28318 / 5.; a = abs(mod(a + k * .5, k) - k * .5); float l = length(p); vec2 q = l * vec2(cos(a), sin(a)); vec2 A = vec2(r, 0.), B = r * .5 * vec2(cos(k * .5), sin(k * .5)), e = B - A; return (e.y * (q.x - A.x) - e.x * (q.y - A.y)) / length(e); }`;
const sphere = () => once('sphere', () => new T.SphereGeometry(1, 36, 26));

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
// 一把會飄的小星芒：normal 存（相位, 高度 0～1, 半徑倍率）
// uA：x 大小、y 半徑、z 高度、w 0～1 濃度；uC 顏色；uC2.r 底部高度、uC2.g 轉速、uC2.b 上升速度
const glintGeo = n => once('glint' + n, () => { const r = rng32(n * 7), p = [], q = [], uv = [], id = [], g = new T.BufferGeometry(); for (let i = 0; i < n; i++) { const a = [i / n, r(), 0.85 + r() * 0.3]; for (const [x, y] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { p.push(0, 0, 0); q.push(...a); uv.push(x, y); } id.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3); } g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(q, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(id); return g; });
const glintMat = () => once('glintM', () => glass(`float g = glint(vUv * 2. - 1.) * vO.x; gl_FragColor = vec4(uC * g, saturate(g) * .55);`, { fsHead: GLINT, vsHead: 'uniform vec3 uC2;',
  vs: 'float an = normal.x * 6.28318 + uTime * uC2.g, t = fract(normal.y + uTime * uC2.b * (.7 + .6 * fract(normal.x * 7.3))), tw = sin(t * 3.14159) * (.55 + .45 * sin(uTime * 9. + normal.x * 40.)); p = vec3(cos(an) * uA.y * normal.z, uC2.r + t * uA.z, sin(an) * uA.y * normal.z); vO = vec3(uA.w, 0., 0.); n = vec3(0., 0., 1.);',
  mv: 'mv.xy += (uv * 2. - 1.) * uA.x * tw; mv.z += .05;' }));
const glints = (n, size, R, H, y0, spin, rise, color, k = 2) => { const e = veil(glintGeo(n), glintMat(), 9); e.frustumCulled = false; e.userData.A.set(size, R, H, 1); e.userData.C = new T.Color(color).multiplyScalar(k); e.userData.C2 = new T.Color(); e.userData.C2.setRGB(y0, spin, rise); return e; };

// ═════════ 寶箱 ═════════
const HINGE = [0.49, -0.34];
function chestGeo(kind) {
  const p = new Parts(), gold = kind === 'buff', gm = { m: 0.42, r: 0.34, e: 0 }, cs = gold ? ['#f59a00', '#ffae0a'] : ['#f23a4c', '#2f7ff2'], trim = gold ? '#4a22a8' : '#f0c078', to = gold ? { r: 0.3, e: 0.06 } : { r: 0.5, e: 0.08 };
  for (let i = 0; i < 5; i++) p.add(G.box(0.181, 0.43, 0.66, 0.03, 1), mx(-0.36 + i * 0.18, 0.255, 0), cs[i % cs.length], gold ? { ...gm, ao: 0.25 } : { r: 0.42, e: 0.1, ao: 0.2 });
  for (const y of [0.055, 0.45]) for (const z of [-0.335, 0.335]) p.add(G.box(0.99, y > 0.2 ? 0.075 : 0.1, 0.075, 0.034, 1), mx(0, y, z), gold ? '#ffc93a' : trim, gold ? gm : to);
  for (const x of [-0.455, 0.455]) { for (const y of [0.055, 0.45]) p.add(G.box(0.075, y > 0.2 ? 0.075 : 0.1, 0.7, 0.034, 1), mx(x, y, 0), gold ? '#ffc93a' : trim, gold ? gm : to); for (const z of [-0.335, 0.335]) p.add(G.box(0.095, 0.46, 0.095, 0.04, 1), mx(x, 0.25, z), trim, to).add(G.ball(0.062, 12, 9), mx(x, 0.05, z), gold ? '#ffb80f' : '#ffcf33', { r: 0.25, e: gold ? 0 : 0.14 }); }
  p.add(G.box(0.82, 0.06, 0.58, 0.02, 1), mx(0, 0.47, 0), gold ? '#ffcf3a' : '#ffe9a0', { e: gold ? 0.6 : 0.5 }); // 箱子裡的光，從蓋子縫透出來
  if (gold) for (const x of [-0.27, 0.27]) p.add(pillow(5, 0.52, 0.42, 30, 2), mx(x, 0.255, 0.345, 0, 0, 0, 0.125), '#fff0b0', { r: 0.3, e: 0.05 });
  p.add(G.box(0.17, 0.17, 0.07, 0.05, 1), mx(0, 0.36, 0.37), gold ? '#4a22a8' : '#ffcf33', { r: 0.25, e: gold ? 0.06 : 0.14 }).add(G.ball(0.036, 10, 8), mx(0, 0.35, 0.405), gold ? '#ffc61a' : '#4a2bb8', { r: 0.3 });
  return chestLid(p, kind, mx(0, HINGE[0], 0), 1).done();
}
export class Chest extends Prop { // 正面朝 +Z（圓牌斜著朝上），呼叫端把正面轉向鏡頭就看得最清楚
  constructor(kind = 'toy') {
    super({ k: 1 }); const gold = (this.gold = kind === 'buff'); this.kind = kind;
    this.pm = borrow('chest', u => knee(solid('chest', { u, vsHead: 'uniform vec4 uA;' + ROT, vsN: 'if (aP.w > .5) objectNormal.yz = r2(objectNormal.yz, uA.x);', vs: `if (aP.w > .5) transformed.yz = r2(transformed.yz - vec2(${HINGE.join(', ')}), uA.x) + vec2(${HINGE.join(', ')});` }), 'vP.x')); // uA.x：蓋子打開幾弧度
    this.box = hard(once('chest' + kind, () => chestGeo(kind)), this.pm);
    this.ray = veil(once('chestRay', () => new T.CylinderGeometry(0.66, 0.44, 1, 40, 1, true).translate(0, 0.5, 0)), once('chestRayM', () => glass(`
      float y = saturate(vUv.y), f = pow(abs(dot(normalize(vN), normalize(vV))), 1.2), s = .62 + .38 * sin(vUv.x * 6.28318 * 7. + uTime * 1.3) * sin(vUv.x * 6.28318 * 3. - uTime * .9);
      float a = pow(1. - y, 1.6) * s * smoothstep(.05, .75, f) * uA.y * (gl_FrontFacing ? .3 : 1.); vec2 g = vec2(vUv.x * 5., y * uA.z * 2.8 - uTime * .55); vec2 id = floor(g); float h = h21(id + 3.); vec2 q = (fract(g) - .5 - vec2(h - .5, h21(id + 9.) - .5) * .4) * 2.; // 光柱裡往上飄的小星星
      float st = step(.62, h) * smoothstep(.05, -.05, star5(q, .5)) * smoothstep(1., .55, y) * smoothstep(0., .12, y) * smoothstep(.1, .5, f) * uA.w * (gl_FrontFacing ? smoothstep(.15, .4, y) : 1.); gl_FragColor = vec4(uC * a + mix(uC, vec3(1.05, .85, .35), .55) * st, a * .4 + st * .8) * uA.x;`, { fsHead: STAR5, m: { side: T.DoubleSide } })), 5);
    this.ray.userData.C = new T.Color(gold ? '#ffb01a' : '#bfe6ff'); this.ray.userData.A.set(1, gold ? 0.8 : 0.36, gold ? 3 : 1.2, gold ? 1 : 0); this.ray.scale.set(gold ? 0.42 : 1, gold ? 3 : 1.2, gold ? 0.42 : 1);
    this.pad = veil(flat(), once('chestPad', () => glass(`vec2 q = vUv * 2. - 1.; float r = length(q), px = fwidth(r), an = atan(q.y, q.x) / 6.28318; float sh = pow(smoothstep(.72, .12, r), 1.2) * .5 * uA.y; float sa = (fract(an * 8. + uTime * .16) - .5) * 6.28318 / 8.; vec2 sq = vec2(sin(sa), cos(sa)) * r - vec2(0., .84); // 影子＋柔光＋一圈繞著轉的小星星（跟大金幣的放射光芒分開）
      float ray = max(smoothstep(px, -px, star5(sq, .115)), smoothstep(px, -px, abs(r - .66) - .018) * .8) * uA.z, gl = smoothstep(1., .35, r) * .34 * uA.w; float a = max(ray, gl); vec3 c = uC * a * (1. - sh) + ${lin('#1b2450')} * sh * (1. - a * .6); float A = 1. - (1. - a) * (1. - sh); gl_FragColor = vec4(c, A) * uA.x;`, { m: DECAL, fsHead: STAR5 })), 1);
    this.pad.userData.C = new T.Color(gold ? '#ffc21c' : '#ffffff').multiplyScalar(gold ? 1.1 : 0.9); this.pad.scale.set(gold ? 1.12 : 0.88, 1, gold ? 1.06 : 0.84); this.g.add(this.box, this.ray, this.pad);
  }
  update(dt, time, s) {
    const k = this.take(s).k; if (!this.g.visible) return; const gold = this.gold, T0 = gold ? 1.25 : 1.6, u = ((time + this.ph) / T0) % 1, z = pop(k); let y = 0, q = 0, o = 0; // 蹲一下 → 跳起來（蓋子掀開）→ 落地壓扁 → 彈回來
    if (u < 0.14) q = -0.13 * Math.sin((u / 0.14) * PI * 0.5); else if (u < 0.5) { const v = (u - 0.14) / 0.36; y = 4 * v * (1 - v) * 0.2; q = 0.1 * Math.cos(v * PI) + 0.02; o = Math.sin(v * PI); } else if (u < 0.86) { const v = (u - 0.5) / 0.36; q = -0.12 * Math.exp(-v * 3.2) * Math.cos(v * 11); o = 0.35 * Math.exp(-v * 4) * Math.abs(Math.cos(v * 9)); }
    this.pm.userData.A.x = (gold ? 0.1 : 0.05) + o * 0.34; this.box.position.y = y; this.box.scale.set(z * (1 - q * 0.5), z * (1 + q), z * (1 - q * 0.5)); this.box.rotation.z = 0.05 * o * Math.sin(Math.floor((time + this.ph) / T0) * 2.4);
    this.ray.position.y = (gold ? 0.8 : 0.5) * z + y; this.ray.userData.A.x = sat(k); this.pad.position.y = 0.024 - this.g.position.y; const A = this.pad.userData.A; A.set(sat(k), 1 - y * 1.6, gold ? 0.85 : 0, gold ? 0.55 : 0.7);
  }
}

// ═════════ 丟的道具 ═════════
const VZ = new T.Vector3(0, 0, 1), DV = new T.Vector3(), QT = new T.Quaternion();
export class Splash extends Prop { // 會自己看飛行方向：球往前拉長、結和水珠拖在後面。呼叫端只要移動 g.position
  constructor() {
    super({ k: 1 }); this.b = hard(once('splG', () => {
      const p = new Parts(); p.add(new T.SphereGeometry(0.3, 40, 28), null, '#2f9df5', { r: 0.08, w: 1 }).add(G.lathe([[0.001, 0], [0.075, 0.0], [0.03, 0.05], [0.036, 0.065], [0.085, 0.12], [0.001, 0.1]], 18), mx(0, 0, -0.285, -PI / 2), '#0d48c8', { r: 0.2, e: 0.1 });
      for (const [x, y, z, r] of [[0.1, 0.08, -0.5, 0.062], [-0.1, -0.05, -0.62, 0.05], [0.03, -0.1, -0.8, 0.038]]) p.add(teardrop(r), mx(x, y, z, -PI / 2), '#eaf8ff', { r: 0.1, e: 0.4, w: 2 }); return p.done();
    }), once('splM', () => solid('spl', { rim: 2.2, vs: 'if (aP.w > .5 && aP.w < 1.5) transformed *= 1. + .055 * (sin(position.y * 13. + uTime * 17.) + sin(position.x * 11. - uTime * 14.));',
      fsN: `if (vP.w > .5 && vP.w < 1.5) { vec3 v = normalize(vViewPosition); float f = 1. - saturate(dot(normal, v)), wl = smoothstep(.02, -.02, vO.y - .05 - .025 * sin(vO.x * 16. + uTime * 9.)); diffuseColor.rgb = mix(${lin('#3d9cf7')}, ${lin('#0d48c8')}, wl); float ed = smoothstep(.56, .70, f); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.), ed); totalEmissiveRadiance += vec3(.55, .6, .62) * ed; vec2 h = normal.xy - vec2(-.42, .52); float win = smoothstep(1.1, .8, length(vec2(.75 * h.x + .66 * h.y, -.66 * h.x + .75 * h.y) / vec2(.26, .13))); totalEmissiveRadiance += diffuseColor.rgb * .2 + vec3(.9) * win + ${lin('#c8f0ff')} * .5 * smoothstep(.03, .0, abs(vO.y - .05 - .025 * sin(vO.x * 16. + uTime * 9.))); }` })));
    this.g.add(this.b); this.v = 0; this.px = null; this.py = this.pz = 0;
  }
  update(dt, time, s) {
    const k = this.take(s).k, p = this.g.position; if (this.px !== null && dt > 0) { DV.set(p.x - this.px, p.y - this.py, p.z - this.pz); const L = DV.length(), v = L / dt; if (L > 1e-4 && v < 60) { DV.multiplyScalar(1 / L); QT.setFromUnitVectors(VZ, DV); if (this.v < 0.01) this.b.quaternion.copy(QT); else this.b.quaternion.slerp(QT, 1 - Math.exp(-14 * dt)); this.v = Math.min(1, v / 9); } } this.px = p.x; this.py = p.y; this.pz = p.z;
    const z = pop(k) * 1.25, w = 0.09 * Math.sin(time * 15 + this.ph), q = this.v * 0.14; this.b.scale.set(z * (1 + w - q * 0.6), z * (1 - w - q * 0.6), z * (1 + q));
  }
}
const creamGeo = (R, H) => surf(56, 16, (u, v, o) => { const a = u * TAU, t = v, r = R * (1 - t) ** 0.72 * (1 + 0.13 * Math.sin(a * 2 + t * 15) * (1 - t * 0.5)), h = H * (t ** 0.85) + 0.018 * Math.cos(a * 2 + t * 15); o.set(Math.sin(a) * r, Math.cos(a) * r, h); });
export class Pie extends Prop {
  constructor() {
    super({ k: 1 }); this.b = hard(once('pieG', () => {
      const p = new Parts(), cr = '#fff8ea'; p.add(G.lathe([[0.001, -0.1], [0.2, -0.1], [0.285, 0.0], [0.31, 0.012], [0.31, 0.03], [0.27, 0.03], [0.001, 0.0]], 44).rotateX(PI / 2), null, '#5cc8ee', { r: 0.25, e: 0.06 }); // 派盤
      p.add(surf(72, 10, (u, v, o) => { const a = u * TAU, f = v * TAU, w = 0.043 * (1 + 0.28 * Math.sin(a * 18)); o.set(Math.sin(a) * (0.262 - w * Math.cos(f)), Math.cos(a) * (0.262 - w * Math.cos(f)), 0.045 + w * Math.sin(f)); }), null, '#e39a3c', { r: 0.6, e: 0.12 }); // 波浪派皮
      p.add(creamGeo(0.245, 0.24), mx(0, 0, 0.045), cr, { r: 0.5, e: 0.16 }); for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; p.add(creamGeo(0.07, 0.1), mx(Math.sin(a) * 0.19, Math.cos(a) * 0.19, 0.06), cr, { r: 0.5, e: 0.16 }); }
      p.add(G.ball(0.078, 20, 14), mx(0, 0, 0.315), '#e8112d', { r: 0.12, e: 0.16 }).add(tube([[0, 0.03, 0.38], [0.02, 0.07, 0.42], [0.08, 0.1, 0.44]], 0.013, 8, 6), null, '#3f9a45', { r: 0.5 });
      for (const [x, y, z, r] of [[0.2, 0.1, -0.22, 0.06], [-0.16, 0.16, -0.36, 0.048], [0.02, -0.12, -0.46, 0.04]]) p.add(teardrop(r, 10), mx(x, y, z, -PI / 2), cr, { r: 0.5, e: 0.16 }); return p.done(); // 飛的時候甩在後面的奶油
    })); this.b.rotation.order = 'YXZ'; this.g.add(this.b);
  }
  update(dt, time, s) { const k = this.take(s).k, t = time + this.ph; this.b.scale.setScalar(pop(k) * 1.12); this.b.rotation.set(-0.28 + 0.1 * Math.sin(t * 11), 0, t * 7); } // 微微仰起來，俯角鏡頭才看得到奶油那面
}
// 手掌：從掌心往外一整圈的輪廓（每根手指是一個膠囊），單層封閉曲面，半透明也不會看到裡面打結
const handGeo = () => { const F = [[-0.92, 0.27, 0.05], [-0.31, 0.33, 0.053], [0.29, 0.325, 0.053], [0.88, 0.265, 0.048], [1.78, 0.22, 0.056]], R = a => { let m = 0.15; for (const [f, L, w] of F) { let d = a - f; if (d > PI) d -= TAU; if (d < -PI) d += TAU; if (Math.abs(d) > 1.4) continue; const q = Math.abs(Math.sin(d)); m = Math.max(m, q < w / L ? L * Math.cos(d) + Math.sqrt(w * w - (L * q) ** 2) : w / q); } return m; };
  return surf(150, 12, (u, v, o) => { const a = -u * TAU, w = v * 2 - 1, r = R(a > -PI ? a : a + TAU), c = Math.cos(w * PI / 2), q = r * Math.max(c, 1e-4) ** 0.45; o.set(Math.sin(a) * q, Math.sin(w * PI / 2) * (0.08 - 0.025 * smooth(0.1, 0.2, q) + 0.012 * smooth(0.25, 0.36, q)), Math.cos(a) * q); }); };
const goo = () => once('goo', () => solid('goo', { transparent: true, rim: 1.6, vsHead: 'varying float vZ;', vs: 'vZ = position.z; if (aP.w > .5) { float e = sin(position.z * 3.14159); transformed.x += e * .075 * sin(position.z * 13. - uTime * 21.); transformed.y += e * (.05 * sin(position.z * 9. - uTime * 17.) - .06); }',
  fsN: `{ float f = pow(1. - saturate(dot(normal, normalize(vViewPosition))), 1.5); diffuseColor.a = mix(.84, .98, f); diffuseColor.rgb = mix(diffuseColor.rgb, ${lin('#1f8f1a')}, f * .8); totalEmissiveRadiance += diffuseColor.rgb * .16; }` }));
export class Hand extends Prop { // len＝掌心離原點多遠
  constructor() {
    super({ k: 1, len: 0 }); const c = '#8fe62a'; this.arm = hard(once('armG', () => new Parts().add(surf(12, 44, (u, v, o) => { const a = -u * TAU, r = 0.052 + 0.05 * (1 - v) ** 3 + 0.03 * smooth(0.93, 1, v); o.set(Math.cos(a) * r, Math.sin(a) * r, v); }), null, c, { r: 0.12, w: 1 }).done()), goo());
    this.hand = hard(once('handG', () => new Parts().add(handGeo(), null, c, { r: 0.12 }).done()), goo()); this.arm.renderOrder = 2; this.hand.renderOrder = 3; this.arm.frustumCulled = false; this.arm.receiveShadow = this.hand.receiveShadow = false; this.g.add(this.arm, this.hand);
  }
  update(dt, time, s) { const m = this.take(s), L = m.len, z = pop(m.k) * 1.4, t = time + this.ph; this.arm.visible = L > 0.05; this.arm.scale.set(1, 1, Math.max(0.01, L - 0.1)); this.hand.position.z = L; this.hand.scale.set(z * (1 + 0.07 * Math.sin(t * 19)), z, z * (1 - 0.07 * Math.sin(t * 19))); this.hand.rotation.set(-0.12 + 0.16 * Math.sin(t * 13), 0, 0.14 * Math.sin(t * 9)); }
}

// ═════════ 狀態（掛在毛孩身上，原點在腳下；g 不要跟著毛孩轉，不然字會背對鏡頭）═════════
const icon = (k, m) => { const e = new T.Mesh(k, m); e.renderOrder = 4; return e; }; // 頭上的圖示：不投影子
export class Wet extends Prop {
  constructor() {
    super({ k: 1 }); this.dr = veil(once('wetG', () => { // 十四顆水滴：從身上冒出來、往下掉。uv 存（相位, 編號）
      const l = []; for (let i = 0; i < 14; i++) { const g = teardrop(1, 10).toNonIndexed(), n = g.attributes.position.count; g.setAttribute('uv', new T.Float32BufferAttribute(Array.from({ length: n * 2 }, (_, j) => (j % 2 ? i : (i * 0.618) % 1)), 2)); l.push(g); } return T.mergeGeometries(l);
    }), once('wetM', () => glass(`vec3 n = normalize(vN), v = normalize(vV); float f = 1. - saturate(dot(n, v)); vec3 c = mix(${lin('#4db8fa')}, ${lin('#1a7fe0')}, pow(f, 1.6)); c = mix(c, vec3(1.15), smoothstep(.28, .18, length(n.xy - vec2(-.35, .4)))); gl_FragColor = vec4(c, 1.) * .95 * uA.x;`,
      { vs: 'float t = fract(uTime * .95 + uv.x), id = uv.y, a = id * 2.4 + floor(uTime * .95 + uv.x) * 1.7, h = 1.32 - .5 * fract(id * .37), fall = max(0., t - .3) / .7, y = mix(h, .04, fall * fall), s = .082 * (.75 + .5 * fract(id * .73)) * smoothstep(0., .25, t) * smoothstep(1., .94, t); p = p * s * vec3(1., 1. + fall * .5, 1.) + vec3(cos(a) * .58, y, sin(a) * .54);' })), 6); this.dr.frustumCulled = false;
    this.pud = veil(flat(), once('pudM', () => glass(`vec2 q = vUv * 2. - 1.; float r = length(q), an = atan(q.y, q.x), s = uA.y; float d = r - .72 - .09 * sin(an * 3. + s) - .055 * sin(an * 5. - s * 2. + uTime * .7), px = fwidth(d); d = min(d, length(q - vec2(.84, -.34)) - .10); d = min(d, length(q - vec2(-.80, .50)) - .075); float a = smoothstep(px, -px, d), in1 = smoothstep(0., -.10, d);
      vec3 c = mix(${lin('#2f97e6')}, ${lin('#74caff')}, in1); for (int i = 0; i < 3; i++) { float t = fract(uTime * .9 + float(i) * .33), b = float(i) * 2.1 + floor(uTime * .9 + float(i) * .33) * 1.3; float w = abs(length(q - vec2(cos(b), sin(b)) * .42) - t * .34); c += smoothstep(.03 + px, .03, w) * (1. - t) * .5; } // 水滴打出來的漣漪
      c += smoothstep(.07, .03, abs(r - .56)) * smoothstep(.8, .95, dot(normalize(q + 1e-4), normalize(vec2(-.7, .7)))) * .7; a *= .78 * uA.x; gl_FragColor = vec4(c * a, a);`, { m: DECAL })), 1); this.pud.userData.A.y = this.ph; this.g.add(this.dr, this.pud);
  }
  update(dt, time, s) { const k = this.take(s).k; this.dr.userData.A.x = sat(k); this.pud.userData.A.x = sat(k); const z = 0.86 * easeOut(k); this.pud.scale.set(z, 1, z * 0.94); this.pud.position.y = 0.023 - this.g.position.y; }
}
const INKC = '#2a1f5c';
export class Dizzy extends Prop {
  constructor() {
    super({ k: 1 }); this.m = icon(once('dizG', () => {
      const p = new Parts(), R = 0.6, y = 1.74; for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU, M = mx(Math.sin(a) * R, y + 0.06 * Math.sin(a * 2), Math.cos(a) * R, 0, a, 0); // 三顆星、兩隻小鳥輪流排一圈
        if (i % 2 === 0) p.add(pillow(5, 0.52, 0.42, 40, 3), M.clone().multiply(mx(0, 0, 0, -0.35, 0, 0.2, 0.165)), '#ffd023', { r: 0.25, e: 0.4, w: 1 });
        else { const c = '#4cc4f5', at = (...q) => M.clone().multiply(mx(0, 0, 0, 0, PI / 2, 0, 1.2)).multiply(mx(...q)); p.add(G.ball(0.1, 18, 14), at(0, 0, 0, 0, 0, 0, 0.95, 0.9, 1.25), c, { r: 0.35, e: 0.2, w: 1 }).add(G.ball(0.078, 16, 12), at(0, 0.075, 0.1), c, { r: 0.35, e: 0.2, w: 1 }).add(G.cone(0.032, 0.08, 10), at(0, 0.07, 0.2, PI / 2), '#ff9a1f', { r: 0.3, e: 0.2, w: 1 }).add(G.cone(0.05, 0.13, 10), at(0, 0.05, -0.16, -PI / 2 + 0.5, 0, 0, 1, 1, 0.5), '#2f9ada', { r: 0.4, e: 0.2, w: 1 });
          for (const q of [-1, 1]) p.add(G.ball(0.08, 12, 8), at(q * 0.12, 0.05, -0.01, 0, 0, q * 0.5, 1.15, 0.28, 0.75), '#d8f3ff', { r: 0.4, e: 0.2, w: 1 }).add(G.ball(0.019, 8, 6), at(q * 0.05, 0.1, 0.155), '#1b2440', { w: 1 }); } }
      for (const q of [-1, 1]) { const M = mx(q * 0.82, 1.42, 0, -0.5, 0, -q * 0.22).multiply(mx(0, 0, 0, 0, 0, 0, q, 1, 1)); qmark(p, M.clone().multiply(mx(0, 0, -0.035)), '#fff8ea', 1.12, { r: 0.4, e: 0.35, w: 2 }, 0.088); qmark(p, M.clone().multiply(mx(0, 0, 0.055)), '#a03bf0', 1.12, { r: 0.3, e: 0.3, w: 2 }, 0.05); } // 一正一反的兩個問號：左右顛倒了
      return p.done();
    }), once('dizM', () => solid('diz', { side: T.DoubleSide, vsHead: ROT, vsN: 'if (aP.w > .5 && aP.w < 1.5) objectNormal.xz = r2(objectNormal.xz, -uTime * 3.4);', vs: 'if (aP.w > .5 && aP.w < 1.5) { transformed.xz = r2(transformed.xz, -uTime * 3.4); transformed.y += .05 * sin(atan(transformed.z, transformed.x) * 2. + uTime * 2.) + transformed.z * .12; } else if (aP.w > 1.5) transformed.y += .06 * sin(uTime * 6. + step(0., position.x) * 3.14159);' }))); this.g.add(this.m);
  }
  update(dt, time, s) { const z = pop(this.take(s).k); this.m.scale.setScalar(z); this.m.position.y = (1 - z) * 1.4; }
}
export class Lucky extends Prop {
  constructor() {
    super({ k: 1 }); this.m = icon(once('luckG', () => {
      const p = new Parts(), X = -0.4, Y = 2.12, H = t => 0.94 - 0.36 * Math.exp(-((t / 0.4) ** 2)) + 0.3 * Math.exp(-(((Math.abs(t) - PI) / 0.4) ** 2)), leaf = surf(44, 8, (u, v, o) => { const a = u * TAU, t = a > PI ? a - TAU : a, w = v * 2 - 1, r = H(t) * Math.max(Math.cos(w * PI / 2), 1e-4) ** 0.75; o.set(Math.sin(a) * r, Math.cos(a) * r, Math.sin(w * PI / 2) * 0.36); });
      for (let i = 0; i < 4; i++) { const M = mx(X, Y, 0, 0, 0, PI / 4 + (i * PI) / 2); p.add(leaf, M.clone().multiply(mx(0, 0.165, 0, 0, 0, 0, 0.152)), '#1fb84a', { r: 0.28, e: 0.22, top: '#4be36a', w: 1 }); for (const q of [-1, 1]) p.add(G.ball(1, 10, 8), M.clone().multiply(mx(0, 0.165, q * 0.043, 0, 0, 0, 0.02, 0.085, 0.018)), '#b9f7a8', { r: 0.4, e: 0.3, w: 1 }); }
      p.add(tube([[X, Y, 0], [X + 0.03, Y - 0.16, 0], [X + 0.09, Y - 0.34, 0]], 0.034, 10, 8), null, '#189a3c', { r: 0.4, e: 0.15, w: 1 }).add(G.ball(0.05, 14, 10), mx(X, Y, 0), '#d6ffb8', { r: 0.3, e: 0.3, w: 1 });
      const two = [[-0.115, 0.09], [-0.07, 0.17], [0.03, 0.19], [0.108, 0.12], [0.09, 0.02], [-0.02, -0.08], [-0.12, -0.17]], M = mx(0.32, Y, 0.05, -0.35), at = (...q) => M.clone().multiply(mx(...q)); // 「×2」：後面一層深藍的粗框
      for (const [r, z, c, e] of [[0.098, -0.05, INKC, 0], [0.056, 0.05, '#ffd023', 0.45]]) { const o = { r: 0.3, e }; for (const q of [-1, 1]) p.add(G.cap(r, 0.33, 6, 10), at(-0.24, -0.02, z, 0, 0, (q * PI) / 4), c, o); const D = at(0.22, 0, z, 0, 0, 0, 1.18, 1.18, 1); p.add(tube(two.map(q => [q[0], q[1], 0]), r, 26, 8), D, c, o).add(G.cap(r, 0.23, 6, 10), D.clone().multiply(mx(0, -0.17, 0, 0, 0, PI / 2)), c, o).add(G.ball(r, 10, 8), D.clone().multiply(mx(...two[0], 0)), c, o); }
      return p.done();
    }), once('luckM', () => solid('luck', { vsHead: ROT, vsN: 'if (aP.w > .5) objectNormal.xz = r2(objectNormal.xz, .75 * sin(uTime * 2.2));', vs: 'if (aP.w > .5) transformed.xz = r2(transformed.xz + vec2(.4, 0.), .75 * sin(uTime * 2.2)) - vec2(.4, 0.);' }))); // 左右搖著轉：一直看得到四片葉子
    this.gl = glints(16, 0.17, 0.66, 1.35, 0.1, 1.5, 0.45, '#ffc935', 1.7); this.g.add(this.m, this.gl);
  }
  update(dt, time, s) { const k = this.take(s).k, z = pop(k), t = time + this.ph; this.m.scale.setScalar(z); this.m.position.y = (1 - z) * 1.6 + 0.05 * Math.sin(t * 3.2); this.gl.userData.A.w = sat(k); }
}
export class Mega extends Prop { // 照一般大小的毛孩做；毛孩放大幾倍，呼叫端把 g.scale 也設成幾倍
  constructor() {
    super({ k: 1, step: 0 }); this.last = 0; this.t = [9, 9, 9]; this.i = 0;
    this.q = veil(flat(), once('megaQ', () => glass(`vec2 q = vUv * 2. - 1.; float r = length(q), px = fwidth(r), an = atan(q.y, q.x), a = 0.; vec3 c = vec3(0.); for (int i = 0; i < 3; i++) { float t = i == 0 ? uA.x : i == 1 ? uA.y : uA.z; if (t >= 1.) continue; float R = .30 + .66 * (1. - pow(1. - t, 2.5)), w = .075 * (1. - t) + .008, d = abs(r - R) - w; float b = smoothstep(px, -px, d) * (1. - t * t); c = mix(c, mix(vec3(1.1, .42, .04), vec3(1.2, .95, .35), smoothstep(-w * .1, -w * .8, d)), b); a = b + a * (1. - b); float ds = smoothstep(px, -px, abs(r - R - .075) - .028 * (1. - t)) * step(.5, fract(an / 6.28318 * 16.)) * (1. - t); ds *= 1. - t; c = mix(c, vec3(1.2, .8, .2), ds); a = ds + a * (1. - ds); } // 震波＋外面一圈短線
      float g = smoothstep(.62, .2, r) * .30 * (1. - a); c += vec3(1.1, .5, .05) * g; a += g; gl_FragColor = vec4(c, a) * uA.w;`, { m: DECAL })), 1); this.q.scale.set(1.9, 1, 1.9);
    this.l = veil(once('megaL', () => new T.CylinderGeometry(0.86, 0.7, 1.75, 48, 1, true).translate(0, 0.875, 0)), once('megaLM', () => glass(`float y = saturate(vUv.y), N = 22., g = vUv.x * N, id = floor(g), h = h21(vec2(id, 5.)), h2 = h21(vec2(id, 9.)); float t = fract(y * .75 - uTime * (.9 + h * .7) + h2), w = .30 * smoothstep(0., .35, t) * smoothstep(.62, .5, t); float a = step(.38, h) * smoothstep(w, w - .12, abs(fract(g) - .5)) * step(.02, w) * smoothstep(1., .6, y) * smoothstep(0., .1, y) * uA.x; // 往上衝的力量線
      float f = abs(dot(normalize(vN), normalize(vV))); a *= mix(1., .25, smoothstep(.55, .95, f)); gl_FragColor = vec4(mix(vec3(1.2, .55, .05), vec3(1.25, 1.05, .45), t * 1.4) * a, a * .85);`, { m: { side: T.DoubleSide } })), 6); this.g.add(this.q, this.l); // 正前方的線調淡，不擋臉
  }
  update(dt, time, s) { const m = this.take(s), t = this.t; if (m.step > 0.6 && this.last <= 0.6) { t[this.i] = 0; this.i = (this.i + 1) % 3; } this.last = m.step; for (let i = 0; i < 3; i++) t[i] = Math.min(9, t[i] + dt / 0.6); this.q.userData.A.set(t[0], t[1], t[2], sat(m.k)); this.q.position.y = 0.026 - this.g.position.y / (this.g.scale.y || 1); this.l.userData.A.x = sat(m.k); }
}

export class Zoom extends Prop { // 加速中：g.rotation.y 請設成毛孩的面向（+Z 是前面），速度線才會在身後
  constructor() {
    super({ k: 1 }); this.fl = veil(once('zoomG', () => { // uv 存（種類 0 火焰／1 速度線, 編號）
      const l = [], tag = (g, a, b) => { g = g.toNonIndexed(); const n = g.attributes.position.count; g.setAttribute('uv', new T.Float32BufferAttribute(Array.from({ length: n * 2 }, (_, j) => (j % 2 ? b : a)), 2)); l.push(g); }; for (let i = 0; i < 9; i++) tag(teardrop(1, 10), 0, i); for (let i = 0; i < 6; i++) tag(new T.SphereGeometry(1, 8, 10).rotateX(PI / 2), 1, i); return T.mergeGeometries(l);
    }), once('zoomM', () => glass(`if (vUv.x < .5) { float f = abs(dot(normalize(vN), normalize(vV))), y = vO.y * .33 + .33; vec3 c = mix(vec3(1.25, .95, .22), vec3(1.15, .30, .02), smoothstep(.15, .75, y + (1. - f) * .55)); gl_FragColor = vec4(c, 1.) * uA.x; } else { float a = smoothstep(-1., .9, vO.z) * .9 * uA.x; gl_FragColor = vec4(mix(vec3(1.15, .5, .06), vec3(1.15, 1.02, .75), smoothstep(-.4, .7, vO.z)) * a, a); }`,
      { vs: `float id = uv.y; if (uv.x < .5) { float a = id * .69813 - uTime * 5., fk = .75 + .3 * sin(uTime * 23. + id * 2.7), s = .088 + .02 * sin(id * 5.); p = vec3(p.x * s, (p.y + .8) * s * fk * 1.15, p.z * s); p.x += p.y * .55 * sin(a); p.z -= p.y * .55 * cos(a) + p.y * .35; p += vec3(cos(a) * .56, .02, sin(a) * .5); }
        else { float t = fract(uTime * 2.3 + id * .381), q = id - 2.5; p = vec3(p.x * .042, p.y * .042, p.z * (.38 + .1 * sin(id * 4.))) * sin(t * 3.14159); p += vec3(q * .17, .22 + .75 * fract(id * .618 + .2), -.75 - .75 * t); }` })), 6); this.fl.frustumCulled = false;
    this.sw = veil(flat(), once('zoomS', () => glass(`vec2 q = vUv * 2. - 1.; float r = length(q), px = fwidth(r), an = atan(q.y, q.x) / 6.28318, s = fract(an * 3. - r * .9 - uTime * 1.6), w = .11 * smoothstep(0., .75, s) * smoothstep(1., .92, s); float a = smoothstep(px, -px, abs(r - .74) - w) * .85, g = smoothstep(1., .3, r) * .3 * (1. - a); gl_FragColor = vec4(mix(vec3(1.1, .42, .04), vec3(1.15, .85, .25), s) * a + vec3(1.05, .45, .05) * g, a + g) * uA.x;`, { m: DECAL })), 1); this.sw.scale.set(0.82, 1, 0.78); this.g.add(this.fl, this.sw); // 腳邊的風旋
  }
  update(dt, time, s) { const k = this.take(s).k; this.fl.userData.A.x = this.sw.userData.A.x = sat(k); this.fl.scale.setScalar(pop(k)); this.sw.position.y = 0.024 - this.g.position.y; }
}
export class Mark extends Prop { // 水球落點：跟彩紙炸彈的紅白範圍圈同一套，換成藍白。t 越接近 1 越實，裡面的藍色從中心漲滿
  constructor(r = 1.9) {
    super({ k: 1, t: 0 }); this.r = r; this.m = veil(flat(), once('markM', () => glass(`vec2 q = vUv * 2. - 1.; float r = length(q), px = fwidth(r), an = atan(q.y, q.x) / 6.28318, t = uA.y, w = uA.z, in1 = smoothstep(px, -px, r - 1. + px); float st = smoothstep(-.2, .2, sin((an * 14. + uTime * .35) * 6.28318)); // 藍白虛線，慢慢轉
      float bd = smoothstep(1. - w - px, 1. - w + px, r) * in1, ed = smoothstep(px, -px, abs(r - 1. + w + .012) - .012) * in1; vec3 c = mix(${lin('#1668e8')}, ${lin('#ffffff')}, st); float fill = in1 * (.26 + .34 * smoothstep(t + .02, t - .02, r) * (.5 + .5 * t));
      vec2 p = q / vec2(.29, .42); p.y += .15; float up = smoothstep(-.1, 1.35, p.y), d = length(vec2(p.x / max(1. - up * .96, .04), p.y > 0. ? p.y * .72 : p.y)) - .85, pd = fwidth(d); float dr = smoothstep(pd, -pd, d) * step(p.y, 1.25) * (.5 + .4 * t); // 中間的水滴
      float A = max(fill, dr); vec3 col = mix(vec3(.02, .42, 1.25), ${lin('#eaf7ff')}, dr * .9); A = max(A, ed * .8); col = mix(col, ${lin('#123a9c')}, ed); float B = bd * (.72 + .28 * t); col = mix(col, c, bd); A = max(A, B) * uA.x * (.8 + .2 * t); gl_FragColor = vec4(col * A, A);`, { m: DECAL })), 1); this.g.add(this.m);
  }
  update(dt, time, s) { const m = this.take(s), z = this.r * lerp(0.7, 1, easeOut(m.k)); this.m.scale.set(z, 1, z); this.m.position.y = 0.026 - this.g.position.y; this.m.userData.A.set(sat(m.k), sat(m.t), 0.15 / this.r, 0); }
}

// ═════════ 玩具武器 ═════════
// 槌子：旗標 1＝槌頭（打到東西時沿 Z 壓扁、往旁邊鼓出來）
function hammerGeo(gold) {
  const p = new Parts(), k = gold ? 1.52 : 1, hy = gold ? 0.985 : 0.59, R = gold ? 0.4 : 0.26, L = gold ? 0.6 : 0.4, gm = { m: 0.55, r: 0.3, e: 0 }, H = { w: 1 }, h0 = -0.1, h1 = hy - R * 0.8, hr = gold ? 0.062 : 0.056, N = gold ? 7 : 5;
  p.add(G.lathe(Array.from({ length: N * 6 + 1 }, (_, i) => { const t = i / (N * 6); return [i === 0 || i === N * 6 ? 0.001 : hr * (0.82 + 0.26 * Math.abs(Math.sin(t * N * PI)) ** 0.6), lerp(h0, h1, t)]; }), 20), null, gold ? '#e8174f' : '#25bdf0', { r: 0.25, e: 0.1 }).add(G.ball(hr * 1.5, 16, 12), mx(0, h0, 0), gold ? '#ffd23f' : '#ffd023', gold ? gm : { r: 0.25, e: 0.1 }); // 一節一節充氣的握柄
  const pr = [[0.001, -L], [R * 0.72, -L], [R * 0.95, -L * 0.93], [R * 1.05, -L * 0.8], [R * 0.99, -L * 0.62], [R * 0.86, -L * 0.55]], mid = Array.from({ length: 19 }, (_, i) => { const t = i / 18; return [R * (0.84 + 0.13 * Math.abs(Math.sin(t * 3 * PI)) ** 0.55), lerp(-L * 0.55, L * 0.55, t)]; });
  const cap = gold ? '#ffb91a' : '#25bdf0', bodyC = gold ? '#ff9a00' : '#ff3d7a', Z = (q = 1) => mx(0, hy, 0, (q * PI) / 2);
  p.add(G.lathe(pr, 36), Z(1), cap, gold ? { ...gm, w: 1 } : { r: 0.22, e: 0.1, ...H }).add(G.lathe(pr, 36), Z(-1), cap, gold ? { ...gm, w: 1 } : { r: 0.22, e: 0.1, ...H }).add(G.lathe(mid, 36), Z(1), bodyC, gold ? { ...gm, w: 1 } : { r: 0.22, e: 0.1, ...H }); // 三節鼓鼓的槌身＋兩頭
  for (const q of [-0.19, 0.19]) p.add(G.tor(R * 0.88, 0.014 * k, 6, 40), mx(0, hy, q * L), gold ? '#fff3b0' : '#ffd0e0', { r: 0.4, e: 0.15, ...H }); // 縫線
  for (const q of [-1, 1]) p.add(pillow(5, 0.52, 0.3, 40, 3), mx(0, hy, q * L, 0, 0, 0, R * 0.76), gold ? '#ff3d6e' : '#ffd023', { r: 0.22, e: 0.25, ...H });
  for (const q of [-1, 1]) p.add(pillow(5, 0.52, 0.3, 30, 2), mx(q * R * 0.95, hy, 0, 0, PI / 2, 0, R * 0.52), gold ? '#fff3b0' : '#fff3dc', { r: 0.25, e: 0.25, ...H }); p.add(pillow(5, 0.52, 0.3, 30, 2), mx(0, hy + R * 0.95, 0, -PI / 2, 0, 0, R * 0.52), gold ? '#fff3b0' : '#fff3dc', { r: 0.25, e: 0.25, ...H });
  p.add(G.cyl(0.02 * k, 0.025 * k, 0.05 * k, 10), mx(R * 0.62, hy + R * 0.72, L * 0.28, 0, 0, -0.7), '#fff3dc', { r: 0.3, ...H }); return p.done(); // 充氣嘴
}
export class Hammer extends Prop {
  constructor({ gold = false } = NONE) {
    super({ k: 1, squash: 0 }); this.gold = gold; const hy = gold ? 0.985 : 0.59; this.pm = borrow('ham' + (gold ? 'G' : ''), u => knee(solid('ham', { u, rim: 1.4, vsHead: 'uniform vec4 uA;', vs: 'if (aP.w > .5) { transformed.z *= 1. - .52 * uA.x; transformed.x *= 1. + .3 * uA.x; transformed.y = uA.y + (transformed.y - uA.y) * (1. + .3 * uA.x); }', fsHead: 'uniform vec4 uA;', fsN: 'if (uA.z > .5) { float b = fract((vO.x + vO.y * .8 + vO.z * .5) * .42 - uTime * .55); totalEmissiveRadiance += vec3(.5, .38, .1) * smoothstep(.0, .05, b) * smoothstep(.13, .06, b); }' }), 'vP.x')); // 黃金槌：一道光掃過去
    this.pm.userData.A.set(0, hy, gold ? 1 : 0, 0); this.m = hard(once('ham' + gold, () => hammerGeo(gold)), this.pm); this.g.add(this.m); if (gold) { this.gl = glints(8, 0.2, 0.52, 0.8, 0.6, 0.7, 0.5, '#fff0b0', 1.3); this.g.add(this.gl); }
  }
  update(dt, time, s) { const m = this.take(s); this.g.children[0].scale.setScalar(pop(m.k)); this.pm.userData.A.x = sat(m.squash); if (this.gl) this.gl.userData.A.w = sat(m.k); }
}
const MUZ = [0.135, 0.8]; // 槍口（y, z）
export class WaterGun extends Prop { // len：水柱末端離握點多遠
  constructor() {
    super({ k: 1, fire: 0, len: 0 }); const or = '#ff8a1f', li = '#ffd023', gr = '#22c07a';
    this.b = hard(once('gunG', () => { const p = new Parts(), O = { r: 0.24, e: 0.12 };
      p.add(G.cap(0.062, 0.17, 8, 16), mx(0, -0.09, -0.03, 0.22), gr, O).add(G.ball(1, 32, 22), mx(0, 0.125, 0.12, 0, 0, 0, 0.165, 0.155, 0.33), or, O).add(G.lathe([[0.001, 0], [0.1, 0], [0.118, 0.03], [0.1, 0.1], [0.085, 0.13], [0.085, 0.24], [0.13, 0.27], [0.15, 0.31], [0.13, 0.35], [0.06, 0.37], [0.05, 0.35], [0.001, 0.34]], 28), mx(0, MUZ[0], 0.43, PI / 2), li, O); // 胖胖的槍身＋喇叭槍口
      for (const z of [0.3, 0.38]) p.add(G.tor(0.118 - (z - 0.3) * 0.2, 0.026, 8, 28), mx(0, MUZ[0], z + 0.04), gr, O); p.add(G.tor(0.062, 0.02, 8, 20), mx(0, -0.045, 0.09, 0, PI / 2, 0, 1, 1.05, 1), li, O).add(G.cyl(0.075, 0.09, 0.08, 20), mx(0, 0.285, 0.04), gr, O).add(G.cyl(0.075, 0.075, 0.06, 20), mx(0, 0.735, 0.04), gr, O).add(G.ball(0.062, 14, 10), mx(0, 0.775, 0.04), li, O);
      for (const q of [-1, 1]) p.add(pillow(5, 0.52, 0.35, 30, 2), mx(q * 0.158, 0.14, 0.14, 0, PI / 2, 0, 0.1), '#fff3dc', { r: 0.25, e: 0.2 }); p.add(G.ball(0.07, 14, 10), mx(0, 0.13, -0.22), gr, O); return p.done(); }));
    this.tank = veil(sphere(), once('tankM', () => glass(`vec3 n = normalize(vN), v = normalize(vV); float f = 1. - saturate(dot(n, v)), lv = .22 + .07 * sin(vO.x * 5. + uTime * 5.) - uA.y * .25, wa = smoothstep(.03, -.03, vO.y - lv); vec3 c = mix(${lin('#c4efff')}, ${lin('#1e90f0')}, wa * .92); float bub = 0.; for (int i = 0; i < 4; i++) { float t = fract(uTime * .6 + float(i) * .27); bub = max(bub, smoothstep(.10, .07, length(vO.xy - vec2(sin(float(i) * 2.6) * .45, -.8 + t * 1.)))); } c = mix(c, vec3(.9, 1., 1.1), max(bub * wa * .7, smoothstep(.05, .02, abs(vO.y - lv)) * .7)); // 水面、氣泡
      vec2 h = n.xy - vec2(-.42, .5); float win = smoothstep(1.12, .8, length(vec2(.72 * h.x + .69 * h.y, -.69 * h.x + .72 * h.y) / vec2(.26, .12))); float a = mix(.38, .8, wa) + .3 * pow(f, 2.); a = min(a, .97); gl_FragColor = vec4(c * a + vec3(1.2) * win + .25 * pow(f, 3.), min(1., a + win)) * uA.x;`)), 5); this.tank.position.set(0, 0.515, 0.04); // 透明水箱：看得到水在晃
    this.jet = veil(once('jetG', () => { const l = [], c = surf(16, 40, (u, v, o) => { const a = -u * TAU; o.set(Math.cos(a), Math.sin(a), v); }).toNonIndexed(), tag = (g, id) => { const n = g.attributes.position.count; g.setAttribute('uv', new T.Float32BufferAttribute(Array.from({ length: n * 2 }, (_, j) => (j % 2 ? id : 0)), 2)); l.push(g); }; tag(c, 0); for (let i = 1; i <= 12; i++) { const b = new T.SphereGeometry(1, 10, 8).toNonIndexed(); b.deleteAttribute('uv'); tag(b, i); } return T.mergeGeometries(l); }), once('jetM', () => glass(`vec3 n = normalize(vN), v = normalize(vV); float f = 1. - saturate(dot(n, v)), z = vUv.y < .5 ? vO.z * uA.y : 0.; float st = .5 + .5 * sin(z * 9. - uTime * 46. + 2. * sin(atan(vO.y, vO.x) * 2.)); vec3 c = mix(${lin('#36a8f5')}, ${lin('#d2f3ff')}, vUv.y < .5 ? smoothstep(.45, .85, st) * .75 : .3 + .3 * n.y); c = mix(c, vec3(1.12), vUv.y < .5 ? smoothstep(.45, .15, abs(n.y - .75)) * .65 : smoothstep(.36, .24, length(n.xy - vec2(-.35, .42)))); c = mix(c, ${lin('#1a78d8')}, pow(f, 2.) * .6); gl_FragColor = vec4(c, 1.) * .94;`,
      { vs: `float L = max(uA.y, .05), F = uA.x; if (uv.y < .5) { float z = p.z * L, r = (.062 + .05 * p.z + .016 * sin(z * 8. - uTime * 40.)) * F; p = vec3(p.x * r + .03 * p.z * sin(z * 3. - uTime * 23.), p.y * r + .03 * p.z * sin(z * 2.6 - uTime * 19.), z); } else { float id = uv.y, t = fract(uTime * 3.1 + id * .381), a = id * 2.4 + floor(uTime * 3.1 + id * .381); p = p * (.13 - .07 * t) * F * (1. + .4 * fract(id * .7)) + vec3(cos(a) * (.12 + .62 * t), sin(a) * (.12 + .5 * t) - .5 * t * t + .1, L - .06 - .55 * t * fract(id * .53)); }` })), 6); this.jet.frustumCulled = false; this.jet.position.set(0, MUZ[0], MUZ[1]); this.g.add(this.b, this.tank, this.jet); // 水柱＋末端炸開的水花
  }
  update(dt, time, s) { const m = this.take(s), z = pop(m.k), f = sat(m.fire), j = f * 0.012 * Math.sin(time * 70); this.b.scale.setScalar(z); this.b.position.z = this.tank.position.z = j; this.tank.position.z += 0.04 * z; this.tank.position.y = 0.515 * z; this.tank.scale.set(0.215 * z * (1 + f * 0.05 * Math.sin(time * 31)), 0.225 * z, 0.215 * z); this.tank.userData.A.set(sat(m.k), f, 0, 0); this.jet.visible = f > 0.02 && m.len > MUZ[1]; this.jet.userData.A.set(Math.min(1, f * 1.4), m.len - MUZ[1], 0, 0); }
}
const COILS = 8, WIRE = 0.03, REST = 0.17; // 彈簧：圈數、線粗、收起來時的長度
export class Glove extends Prop { // ext＝0 收著，拳頭中心在 z = 0.52；彈出去就是 0.52 + ext
  constructor() {
    super({ k: 1, ext: 0 }); this.pm = borrow('spring', u => knee(solid('spring', { u, vsHead: 'uniform vec4 uA;', vs: `if (aP.w > .5) { float c = position.z - normal.z * ${WIRE}; transformed.z = .15 + c * uA.x + normal.z * ${WIRE}; transformed.x += uA.y * sin(c * 9. - uTime * 30.) * sin(c * 3.14159); }` }), 'vP.x')); // 彈簧拉長時線不會變扁
    this.h = hard(once('springG', () => { const p = new Parts(), O = { r: 0.25, e: 0.1 }, helix = new T.CatmullRomCurve3(Array.from({ length: COILS * 10 + 1 }, (_, i) => { const t = i / (COILS * 10), a = t * COILS * TAU; return new T.Vector3(Math.cos(a) * 0.115, Math.sin(a) * 0.115, t); }));
      p.add(G.cap(0.06, 0.2, 8, 16), mx(0, -0.02, 0), '#25bdf0', O); for (const y of [-0.09, -0.02, 0.05]) p.add(G.tor(0.062, 0.014, 6, 20), mx(0, y, 0, PI / 2), '#fff3dc', O); p.add(G.cyl(0.15, 0.165, 0.07, 28), mx(0, 0, 0.12, PI / 2), '#ffd023', O).add(G.cyl(0.06, 0.06, 0.1, 16), mx(0, 0, 0.06, PI / 2), '#ffd023', O);
      p.add(new T.TubeGeometry(helix, COILS * 16, WIRE, 7), null, '#e4ecf6', { m: 0.7, r: 0.25, e: 0.2, w: 1 }); return p.done(); }), this.pm); this.h.frustumCulled = false;
    this.f = hard(once('gloveG', () => { const p = new Parts(), c = '#f5243a', O = { r: 0.2, e: 0.12 }; p.add(G.ball(1, 32, 24), mx(0, 0.01, 0.03, 0, 0, 0, 0.255, 0.235, 0.255), c, O).add(G.ball(1, 26, 18), mx(0, 0.075, 0.13, 0, 0, 0, 0.235, 0.165, 0.17), c, O).add(G.cap(0.088, 0.13, 10, 18), mx(-0.21, 0.02, 0.1, PI / 2 - 0.15, 0.25, 0), '#ff4458', O); // 拳頭、指節、大拇指
      p.add(G.lathe([[0.001, -0.17], [0.15, -0.17], [0.185, -0.15], [0.19, -0.1], [0.175, -0.03], [0.001, 0]], 32), mx(0, 0, -0.16, PI / 2), '#fff3dc', O).add(G.tor(0.186, 0.028, 8, 32), mx(0, 0, -0.29), '#ffd023', O).add(pillow(5, 0.52, 0.34, 40, 3), mx(0, 0.2, 0.02, -PI / 2 + 0.1, 0, 0, 0.12), '#ffd023', { r: 0.25, e: 0.3 }); return p.done(); })); this.g.add(this.h, this.f);
  }
  update(dt, time, s) { const m = this.take(s), z = pop(m.k), e = Math.max(0, m.ext), q = Math.min(1, e / 1.2); this.h.scale.setScalar(z); this.f.scale.set(z * (1 + 0.14 * q), z * (1 + 0.14 * q), z * (1 + 0.14 * q)); this.f.position.z = 0.52 * z + e; this.f.rotation.z = 0.05 * Math.sin(time * 40) * q; this.pm.userData.A.set(Math.max(0.05, (0.52 * z + e - 0.3 * z) / z - 0.15 + 0.12), 0.05 * q, 0, 0); }
}
// 底座顏色、武器、放大、（握點往下移多少讓中心在轉軸上）、往後移、仰起來的角度
const PICK = { hammer: ['#f5243a', () => new Hammer(), 1.12, 0.375, 0, 0], gun: ['#1f8ff5', () => new WaterGun(), 1.1, 0.3, 0.3, 0], glove: ['#ffd000', () => { const w = new Glove(); w.s.ext = 0.3; return w; }, 1, 0.48, 0, -PI / 2], gold: ['#ff9800', () => new Hammer({ gold: true }), 0.82, 0.65, 0, 0] };
export class Pickup extends Prop {
  constructor(id = 'hammer') {
    super({ k: 1 }); const [c, make, z, y, zb, rx] = PICK[id] || PICK.hammer, gold = id === 'gold'; this.id = id; this.w = make(); this.w.g.scale.setScalar(z); this.w.g.position.set(0, -y * z, -zb * z); this.w.g.rotation.x = rx; this.piv = new T.Group(); this.tl = new T.Group(); this.tl.rotation.z = 0.1; this.tl.add(this.w.g); this.piv.add(this.tl);
    this.m = hard(once('pick' + id, () => { const p = new Parts(); p.add(G.lathe([[0.001, 0.085], [0.46, 0.085], [0.5, 0.075], [0.58, 0.05], [0.62, 0.0], [0.001, 0]], 48), null, c, { r: 0.35, e: gold ? 0.2 : 0.22 }).add(G.tor(0.535, 0.042, 8, 48), mx(0, 0.07, 0, PI / 2), '#fff8ea', { r: 0.25, e: 0.3 }).add(pillow(5, 0.52, 0.12, 40, 2), mx(0, 0.085, 0, -PI / 2, 0, 0, 0.3), '#fff8ea', { r: 0.3, e: 0.25 }); // 圓底座
      for (const [k2, dz, cc, e] of [[1.32, -0.04, '#fff8ea', 0.35], [1, 0.05, c, 0.55]]) { const q = k2 === 1 ? 0 : 0.045; p.add(new T.CylinderGeometry(0.2 + q * 1.5, 0.02 + q, 0.2 + q * 1.4, 4, 1).rotateY(PI / 4).scale(1, 1, 0.45), mx(0, 2.18 - q * 0.2, dz), cc, { r: 0.35, e, w: 1 }).add(G.box(0.16 + q * 2, 0.2 + q * 2, 0.12, 0.04, 2), mx(0, 2.36, dz), cc, { r: 0.35, e, w: 1 }); } return p.done(); }), once('pickM', () => solid('pick', { vsHead: ROT, vs: 'if (aP.w > .5) transformed.y += .13 * abs(sin(uTime * 4.2));' })));
    this.ray = veil(once('pickRay', () => new T.CylinderGeometry(0.6, 0.52, 1.25, 40, 1, true).translate(0, 0.7, 0)), once('pickRayM', () => glass(`float y = saturate(vUv.y), f = abs(dot(normalize(vN), normalize(vV))), s = .7 + .3 * sin(vUv.x * 6.28318 * 8. + uTime * 1.6); float a = pow(1. - y, 1.7) * s * smoothstep(.05, .7, f) * .55 * uA.y * uA.x; gl_FragColor = vec4(uC * a, a * .45);`, { m: { side: T.DoubleSide } })), 5); this.ray.userData.C = new T.Color(c); this.ray.userData.A.y = gold ? 1.5 : 0.65; this.g.add(this.m, this.piv, this.ray);
  }
  update(dt, time, s) { const k = this.take(s).k, z = pop(k), t = time + this.ph; this.w.update(dt, time, NONE); this.m.scale.setScalar(z); this.piv.scale.setScalar(z); this.piv.position.y = 1.22 + 0.07 * Math.sin(t * 2.6); this.piv.rotation.y = t * 1.5; this.ray.userData.A.x = sat(k); }
  dispose() { this.w.dispose(); super.dispose(); }
}

// 跟 warmProps 一樣：開場先把材質編好，第一次出現才不會卡
export function warmProps2(stage) {
  const g = new T.Group(), all = [new Chest('toy'), new Chest('buff'), new Splash(), new Pie(), new Hand(), new Wet(), new Dizzy(), new Lucky(), new Mega(), new Zoom(), new Mark(), new Hammer(), new Hammer({ gold: true }), new WaterGun(), new Glove(), new Pickup('hammer')]; for (const p of all) { p.update(0.016, 1, { k: 1, len: 3, fire: 1, ext: 1, step: 1, squash: 0 }); p.g.traverse(o => { o.visible = true; }); g.add(p.g); }
  const rt = stage.r.getRenderTarget(); stage.scene.add(g); stage.r.setRenderTarget(stage.pipe.main || null); stage.r.compile(stage.scene, stage.dir.cam); stage.r.setRenderTarget(rt); stage.scene.remove(g); for (const p of all) p.dispose();
}
