// 飆速卡丁的卡丁車與賽道上的東西。介面見 docs/API.md「core/kartkit.js」。
// 做法跟 core/props.js 同一套：
// ・硬的零件併成一個網格，每個頂點自帶金屬度、粗糙度、自發光（aP）；會動的零件（輪子、方向盤、旗子、氣球）用 aQ 記轉軸，在頂點著色器裡轉，所以一台車只要畫一次。
// ・玩家色、輪子轉角這些「每台車不一樣」的數值放在借來的材質裡（borrow／giveBack，用完還回池子，不會重編著色器）。
// ・噴火、火花、箭頭、速度線是著色器畫的，大家共用一份材質，畫之前才把自己的數值餵進去（feed）。
// 左右的慣例：車頭朝 +Z 時，駕駛的右手邊是本地 −X（從車後面看就是畫面右邊）。steer、side 都是「正的＝駕駛的右邊」，跟 core/road.js 的 x 一樣。
import { T, SHARED } from './stage.js';
import { toy, G, mx, NOISE } from './geo.js';
import { CANDY } from './theme.js';
import { TAU, sat, clamp, lerp, smooth, back, damp, rng32 } from './util.js';

const PI = Math.PI, C1 = new T.Color(), C2 = new T.Color(), V1 = new T.Vector3(), NONE = {};
const lin = hex => { C1.set(hex); return `vec3(${C1.r.toFixed(4)}, ${C1.g.toFixed(4)}, ${C1.b.toFixed(4)})`; };
// 共用資源：第一次用到才建，之後一直留著。標上 shared，外面整批清場景時才不會誤刪
const bag = new Map(), once = (k, fn) => { if (!bag.has(k)) { const o = fn(); (o.userData ||= {}).shared = true; bag.set(k, o); } return bag.get(k); };
const SATU = '\n#ifndef saturate\n#define saturate(a) clamp(a, 0., 1.)\n#endif\n';

// ───────── 零件合併 ─────────
// p：m 金屬度、r 粗糙度、e 自發光倍率、w 旗標（給各材質自己用）；top 往上漸層、ao 底部壓暗；q：[轉軸 x, y, z, 種類]
class Parts {
  constructor() { this.l = []; }
  add(geo, m, c, p = NONE) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone(); for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    g.computeBoundingBox(); const y0 = g.boundingBox.min.y, h = g.boundingBox.max.y - y0 || 1, q = g.attributes.position, n = q.count, a = new Float32Array(n * 3), b = new Float32Array(n * 4), d = new Float32Array(n * 4);
    C1.set(c); C2.set(p.top || c);
    for (let i = 0; i < n; i++) { const t = (q.getY(i) - y0) / h, k = p.ao ? lerp(1 - p.ao, 1, smooth(0, 0.6, t)) : 1; a[i * 3] = lerp(C1.r, C2.r, t) * k; a[i * 3 + 1] = lerp(C1.g, C2.g, t) * k; a[i * 3 + 2] = lerp(C1.b, C2.b, t) * k; b.set([p.m ?? 0, p.r ?? 0.35, p.e ?? 0, p.w ?? 0], i * 4); if (p.q) d.set(p.q, i * 4); }
    g.setAttribute('color', new T.BufferAttribute(a, 3)); g.setAttribute('aP', new T.BufferAttribute(b, 4)); g.setAttribute('aQ', new T.BufferAttribute(d, 4)); if (m) g.applyMatrix4(m); this.l.push(g); return this;
  }
  done() { const g = T.mergeGeometries(this.l, false); g.computeBoundingSphere(); return g; }
}
// 參數曲面：fn(u, v, out)，u 方向首尾相接
function surf(nu, nv, fn) {
  const p = [], id = []; for (let j = 0; j <= nv; j++) for (let i = 0; i < nu; i++) { fn(i / nu, j / nv, V1); p.push(V1.x, V1.y, V1.z); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * nu + i, b = j * nu + ((i + 1) % nu), c = a + nu, d = b + nu; id.push(a, c, b, b, c, d); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setIndex(id); g.computeVertexNormals(); return g;
}
const pw = (v, e) => Math.sign(v) * Math.abs(v) ** e;
// 圓角方塊狀的胖球（n 越大越方），比圓角方塊省三角形又沒有平面感
const fat = (rx, ry, rz, n = 3, a = 16, b = 8) => surf(a, b, (u, v, o) => { const t = u * TAU, f = (v - 0.5) * PI * 0.9999, e = 2 / n, c = pw(Math.cos(f), e); o.set(-rx * pw(Math.sin(t), e) * c, ry * pw(Math.sin(f), e), rz * pw(Math.cos(t), e) * c); });
const tube = (pts, r, n = 12, k = 8) => new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(p => new T.Vector3(...p))), n, r, k);

// ───────── 材質 ─────────
// 金屬：環境只有天空的漸層，純金屬會偏暗，補一層假的攝影棚反射（亮、暗、亮三段）
const SHINE = `vec3 shine(vec3 n, vec3 v, vec3 c, float m){ vec3 R = reflect(-v, n); float f = pow(1. - saturate(dot(n, v)), 2.), st = .06 + .62 * smoothstep(-.02, .42, R.y) * smoothstep(1.05, .55, R.y) + .34 * smoothstep(.7, .98, R.y) + .3 * smoothstep(-.25, -.8, R.y); return m * c * (st + .3 * f); }`;
const solid = (key, o = {}) => toy({ rim: 1.15, ...o, key: 'kk-' + key, vsHead: 'attribute vec4 aP, aQ; varying vec4 vP, vQ; varying vec3 vO;' + (o.vsHead || ''), vsN: o.vsN || '', vs: 'vP = aP; vQ = aQ; vO = position;' + (o.vs || ''), fsHead: 'varying vec4 vP, vQ; varying vec3 vO;' + SHINE + (o.fsHead || ''), fsN: 'roughnessFactor = vP.y; metalnessFactor = vP.x; totalEmissiveRadiance += diffuseColor.rgb * vP.z + shine(normal, normalize(vViewPosition), diffuseColor.rgb, vP.x);' + (o.fsN || '') });
const base = () => once('base', () => solid('base'));
const free = new Map();
function borrow(key, make) { const l = free.get(key); if (l?.length) return l.pop(); const u = { uA: { value: new T.Vector4() }, uC: { value: new T.Color() }, uW: { value: new T.Matrix4() } }, m = make(u); m.userData = { ...m.userData, key, u, shared: true }; return m; }
function giveBack(m) { if (!m) return; const k = m.userData.key; if (!free.has(k)) free.set(k, []); if (!free.get(k).includes(m)) free.get(k).push(m); }

// 著色器材質：輸出「預乘透明度」，同一次繪製裡可以同時有遮色（a > 0）與加亮（a = 0）
const VN = 'varying vec2 vUv; varying vec3 vN, vV, vO; ';
const glass = (fs, o = {}) => new T.ShaderMaterial({
  transparent: true, depthWrite: false, premultipliedAlpha: true, fog: false, toneMapped: false, ...o.m,
  uniforms: { uTime: SHARED.uTime, uA: { value: new T.Vector4() }, uC: { value: new T.Color() } },
  vertexShader: `${VN} uniform float uTime; uniform vec4 uA; uniform vec3 uC; ${o.vsHead || ''} void main(){ vUv = uv; vO = position; vec3 p = position, n = normal; ${o.vs || ''} vec4 mv = modelViewMatrix * vec4(p, 1.); vV = -mv.xyz; vN = normalMatrix * n; gl_Position = projectionMatrix * mv; ${o.end || ''} }`,
  fragmentShader: `${VN} uniform float uTime; uniform vec4 uA; uniform vec3 uC; ${SATU} ${NOISE} ${o.fsHead || ''} void main(){ ${fs} }`,
});
function feed(r, s, c, g, m) { const d = this.userData, u = m.uniforms; u.uA.value.copy(d.A); if (d.C) u.uC.value.copy(d.C); m.uniformsNeedUpdate = true; }
function veil(geo, mat, order = 0) { const e = new T.Mesh(geo, mat); e.userData.A = new T.Vector4(); e.onBeforeRender = feed; e.renderOrder = order; return e; }
const hard = (geo, mat = base()) => { const e = new T.Mesh(geo, mat); e.castShadow = e.receiveShadow = true; return e; };
const flat = () => once('flat', () => new T.PlaneGeometry(2, 2).rotateX(-PI / 2)); // 貼地的方片，邊長 2；uv 的 v 往 −Z
const DECAL = { polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 };
// 一堆方片（給火花、速度線用）：position＝方片角落 (±1, ±1, 編號)、normal＝三個亂數
function cards(n, seed) {
  const p = [], q = [], uv = [], id = [], r = rng32(seed);
  for (let i = 0; i < n; i++) { const a = [r(), r(), r()]; for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { p.push(x, y, i); q.push(...a); uv.push((x + 1) / 2, (y + 1) / 2); } id.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(q, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(id); g.boundingSphere = new T.Sphere(new T.Vector3(), 3); return g;
}

class Prop { constructor() { this.g = new T.Group(); this.ph = (Prop.n = (Prop.n + 0.618) % 1) * 20; } update() {} dispose() { this.g.parent?.remove(this.g); giveBack(this.pm); this.pm = null; } }
Prop.n = 0;

// ═════════ 卡丁車 ═════════
const RW = { x: 0.52, y: 0.31, z: -0.56, r: 0.31, h: 0.18 }, FW = { x: 0.55, y: 0.255, z: 0.6, r: 0.255, h: 0.15 }; // 後輪、前輪：中心、半徑、半寬
const HUB = [0, 0.98, 0.26], COL = 0.62; // 方向盤中心、盤面往後仰的角度
const PIPE = [0.115, 0.46, -0.9]; // 排氣管口（左右各一，緊靠在一起；分太開從後面看會像兩顆眼睛）
// 旗標 w：1 玩家色、2 車身（玩家色＋白色飾條）、3 輪胎、4 椅背、5 輪圈。aQ.w：1 後輪、2 前輪、3 方向盤
const kartGeo = () => once('kart', () => {
  const p = new Parts(), W = '#ffffff', cream = '#fff8ea', nv = '#2c3557';
  // 車身：像浴缸一樣一圈一圈往上長，再翻進去變成座艙。每一圈：[半寬, 往前多長, 往後多長, 前面的高度, 後面的高度]
  const R = [[0.02, 0.02, 0.02, 0.1, 0.1], [0.33, 0.74, 0.7, 0.1, 0.12], [0.42, 0.88, 0.82, 0.16, 0.18], [0.455, 0.93, 0.87, 0.27, 0.32], [0.43, 0.88, 0.84, 0.375, 0.45], [0.4, 0.68, 0.76, 0.48, 0.53], [0.36, 0.42, 0.62, 0.545, 0.545], [0.33, 0.36, 0.56, 0.44, 0.44], [0.3, 0.3, 0.5, 0.32, 0.32], [0.02, 0.02, 0.02, 0.31, 0.31]];
  const ring = (r, a, o) => { const s = Math.sin(a), c = Math.cos(a), e = 2 / 2.5, z = (c > 0 ? r[1] : r[2]) * pw(c, e), f = Math.max(0, z / r[1]); return o.set(r[0] * pw(s, e) * (1 - 0.16 * f * f), lerp(r[4], r[3], smooth(-0.3, 1, c)), z); };
  const A = new T.Vector3(), cr = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
  p.add(surf(22, 11, (u, v, o) => { const f = Math.min(v * 9, 8.9999), i = Math.floor(f), t = f - i, a = -u * TAU, P = [-1, 0, 1, 2].map(k => ring(R[clamp(i + k, 0, 9)], a, A).toArray()); o.set(cr(P[0][0], P[1][0], P[2][0], P[3][0], t), cr(P[0][1], P[1][1], P[2][1], P[3][1], t), cr(P[0][2], P[1][2], P[2][2], P[3][2], t)); }), null, W, { r: 0.2, w: 2 });
  p.add(surf(17, 4, (u, v, o) => { const f = v * TAU; ring([0.365 + 0.045 * Math.cos(f), 0.43 + 0.045 * Math.cos(f), 0.6 + 0.045 * Math.cos(f), 0.545, 0.545], -u * TAU, o); o.y += 0.045 * Math.sin(f); }), null, cream, { r: 0.4 }); // 座艙的軟墊邊
  for (const q of [-1, 1]) {
    p.add(fat(0.15, 0.13, 0.3, 2.4, 10, 4), mx(q * 0.5, 0.27, 0.05), W, { r: 0.2, w: 1 }); // 側箱
    p.add(G.ball(0.105, 10, 6), mx(q * 0.25, 0.36, 0.79, 0, q * 0.25, 0, 1, 1, 0.7), '#ffe9a0', { r: 0.12, e: 0.12 }); // 車頭燈
    const pm = mx(q * PIPE[0], PIPE[1] - 0.035, PIPE[2] + 0.15, -PI / 2 + 0.24, 0, 0); p.add(G.lathe([[0.075, -0.2], [0.085, 0.05], [0.118, 0.13], [0.118, 0.19], [0.082, 0.195]], 12), pm, '#aebccb', { m: 0.8, r: 0.25, e: 0.04 }).add(G.lathe([[0.086, 0.186], [0.001, 0.192]], 12), pm, '#e0561c', { r: 0.8, e: 0.25 }); // 排氣管
    // 後輪的擋泥板：從後上方看，玩家色主要靠它和椅背
    p.add(surf(8, 7, (u, v, o) => { const a = u * TAU, f = -0.2 + v * 2.3, e = Math.sin(clamp(v, 0.001, 0.999) * PI) ** 0.3, d = RW.r + 0.072 + 0.036 * pw(Math.sin(a), 0.8) * e; o.set(-0.165 * pw(Math.cos(a), 0.7) * (0.75 + 0.25 * e), Math.cos(f - 0.9) * d, Math.sin(f - 0.9) * d); }), mx(q * RW.x, RW.y, RW.z), W, { r: 0.2, w: 1 });
  }
  p.add(G.cap(0.075, 0.62, 2, 7), mx(0, 0.23, -0.865, 0, 0, PI / 2), cream, { r: 0.3 }).add(G.cap(0.075, 0.5, 2, 7), mx(0, 0.18, 0.875, 0, 0, PI / 2), cream, { r: 0.3 }); // 前後保險桿
  p.add(G.lathe([[0.17, 0], [0.165, 0.03], [0.14, 0.045], [0.001, 0.045]], 12), mx(0, 0.468, 0.64, 0.5), '#fffdf4', { r: 0.4 }); // 號碼牌（留白）
  p.add(surf(16, 8, (u, v, o) => { const t = u * TAU, f = (v - 0.5) * PI * 0.9999, e = 0.72, c = pw(Math.cos(f), e), x = -0.39 * pw(Math.sin(t), e) * c; o.set(x, 0.67 + 0.3 * pw(Math.sin(f), e), -0.715 + 0.075 * pw(Math.cos(t), e) * c + 0.6 * x * x); }), null, W, { r: 0.22, w: 4 }); // 椅背
  const sw = [...HUB, 3]; p.add(G.cyl(0.035, 0.045, 0.5, 8, true), mx(0, 0.785, 0.4, -COL), nv, { r: 0.4 }).add(G.tor(0.185, 0.034, 5, 16), mx(...HUB, PI / 2 - COL), nv, { r: 0.35, q: sw }).add(G.cyl(0.03, 0.03, 0.34, 6, true), mx(...HUB, -COL, 0, PI / 2), cream, { r: 0.35, q: sw }).add(G.ball(0.062, 8, 5), mx(...HUB, -COL, 0, 0, 1, 0.7, 1), W, { r: 0.25, w: 1, q: sw });
  for (const [w, kind] of [[RW, 1], [FW, 2]]) for (const q of [-1, 1]) {
    const o = [q * w.x, w.y, w.z, kind], m = mx(q * w.x, w.y, w.z, 0, 0, -q * PI / 2), { r, h } = w;
    p.add(G.lathe([[r * 0.55, -h * 0.9], [r * 0.86, -h], [r * 0.985, -h * 0.68], [r, 0], [r * 0.985, h * 0.68], [r * 0.84, h]], 16), m, '#333c5e', { r: 0.62, w: 3, q: o }); // 輪胎
    p.add(G.lathe([[r * 0.86, h * 0.98], [r * 0.6, h * 0.9], [r * 0.25, h * 1.02], [0.001, h * 1.1]], 12), m, W, { r: 0.22, w: 5, q: o }); // 輪圈
  }
  return p.done();
});
// uA：x 後輪轉角、y 前輪打多少、z 輪子轉多快（胎紋糊掉）、w 噴火（排氣管燒紅）；uW：車身傾斜的反矩陣（輪子留在地上）
const TURN = `uniform vec4 uA; uniform mat4 uW;
vec3 ax(vec3 p, float a){ float s = sin(a), c = cos(a); return vec3(p.x, c * p.y - s * p.z, s * p.y + c * p.z); }
vec3 ay(vec3 p, float a){ float s = sin(a), c = cos(a); return vec3(c * p.x + s * p.z, p.y, c * p.z - s * p.x); }
vec3 turn(vec3 p, float k){ if (k > 2.5) return ax(ay(ax(p, ${COL}), -uA.y * 1.5), -${COL}); if (k > 1.5) return ay(ax(p, uA.x * ${(RW.r / FW.r).toFixed(3)}), -uA.y * .5); return ax(p, uA.x); }`;
const kartMat = () => borrow('kart', u => solid('kart', { u, rim: 1.35, vsHead: TURN,
  vsN: 'if (aQ.w > .5) { objectNormal = turn(objectNormal, aQ.w); if (aQ.w < 2.5) objectNormal = mat3(uW) * objectNormal; }',
  vs: 'if (aQ.w > .5) { vO = position - aQ.xyz; transformed = turn(vO, aQ.w) + aQ.xyz; if (aQ.w < 2.5) transformed = (uW * vec4(transformed, 1.)).xyz; }',
  fsHead: 'uniform vec4 uA; uniform vec3 uC;',
  fs: `float kf = vP.w; vec3 crm = ${lin('#fff8ea')};
    if (kf > .5 && kf < 2.5 || kf > 3.5) diffuseColor.rgb *= uC;
    if (kf > 1.5 && kf < 2.5) { float px = fwidth(vO.x) + .001, py = fwidth(vO.y) + .001, s = smoothstep(.15 + px, .15, abs(vO.x)) * step(.3, vO.z) * step(.2, vO.y); s = max(s, smoothstep(.175 + py, .175, vO.y)); diffuseColor.rgb = mix(diffuseColor.rgb, crm, s); }
    if (kf > 2.5 && kf < 3.5) { float a = atan(vO.z, vO.y) / 6.28318 * 12., r = length(vO.yz), w = abs(fract(a + (vO.x > 0. ? .5 : 0.)) - .5) * 2., px = fwidth(w); float lug = smoothstep(.5 - px, .5 + px, w) * smoothstep(.02, .03, abs(vO.x)); diffuseColor.rgb *= mix(mix(.62, 1.5, lug), 1.05, .7 * saturate(uA.z)); }
    if (kf > 3.5 && kf < 4.5) { vec2 q = vec2(vO.x / .39, (vO.y - .67) / .30); float d = pow(pow(abs(q.x), 2.8) + pow(abs(q.y), 2.8), 1. / 2.8), px = fwidth(d); float s = smoothstep(.86 - px, .86 + px, d); float pc = fwidth(vO.x) + .001; s = max(s, smoothstep(.055 + pc, .055 - pc, abs(vO.x))); diffuseColor.rgb = mix(diffuseColor.rgb, crm, s); }
    if (kf > 4.5) { float a = atan(vO.z, vO.y) / 6.28318 * 5., r = length(vO.yz), w = abs(fract(a) - .5) * 2., px = fwidth(w); float sp = smoothstep(.45 - px, .45 + px, w) * step(.075, r); diffuseColor.rgb = mix(diffuseColor.rgb, crm, max(sp * (1. - .5 * saturate(uA.z)), step(r, .05))); }`,
  fsN: `if (vP.w > .5 && vP.w < 2.5 || vP.w > 3.5) totalEmissiveRadiance += diffuseColor.rgb * .1;
    if (vP.x > .5) totalEmissiveRadiance += vec3(1.6, .35, .04) * uA.w * smoothstep(-.8, -.95, vO.z);` }));

// 噴火：兩管，每管外焰（橘）＋內焰（藍白）。uv：x 沿著火焰 0 根部～1 尖端、y 0 外焰／1 內焰。幾何的 z 是長度方向（−Z），單位長 1
const flameGeo = () => once('flame', () => {
  const l = []; for (const q of [-1, 1]) for (const k of [0, 1]) {
    const nu = 8, nv = 5, g = surf(nu, nv, (u, v, o) => { const r = (k ? 0.078 : 0.17) * (v < 0.28 ? lerp(0.62, 1, Math.sin((v / 0.28) * PI / 2)) : Math.cos(((v - 0.28) / 0.72) * PI / 2) ** 0.85) + 0.0005, a = u * TAU; o.set(Math.cos(a) * r, Math.sin(a) * r, -v); });
    const n = g.attributes.position.count, uv = new Float32Array(n * 2), sd = new Float32Array(n); for (let i = 0; i < n; i++) { uv[i * 2] = Math.floor(i / nu) / nv; uv[i * 2 + 1] = k; sd[i] = q; } g.setAttribute('uv', new T.BufferAttribute(uv, 2)); g.setAttribute('sd', new T.BufferAttribute(sd, 1)); l.push(g); }
  l.sort((a, b) => a.attributes.uv.getY(0) - b.attributes.uv.getY(0)); const g = T.mergeGeometries(l, false); g.boundingSphere = new T.Sphere(new T.Vector3(0, 0.6, -2.4), 2.6); return g;
});
// 火焰往正後方平平地噴：往上翹的話，從後上方看會自己縮短。uA：x 噴火 0～1、y 亂數相位
const flameMat = () => once('flameM', () => glass(`
  float t = vUv.x, f = saturate(dot(normalize(vN), normalize(vV))), nz = vn(vec2(vO.x * 9. + vO.y * 7. + uA.y, t * 5. + uTime * 13.));
  if (vUv.y < .5) { float a = smoothstep(0., .5, f) * smoothstep(1., .55, t + nz * .25) * smoothstep(0., .08, t); vec3 c = mix(vec3(1.5, .82, .03), vec3(1.25, .27, .0), smoothstep(.15, .8, t + .3 * nz)); gl_FragColor = vec4(c * a, a * .92); }
  else { float a = smoothstep(.05, .55, f) * smoothstep(1., .7, t); vec3 c = mix(vec3(1.7, 2.1, 2.4), vec3(.12, .75, 2.4), smoothstep(.2, .9, t + .25 * nz)); gl_FragColor = vec4(c * a, a); }`,
  { m: { side: T.FrontSide }, vsHead: 'attribute float sd;', vs: `float b = uA.x, L = (uv.y > .5 ? .62 : 1.) * (.95 + 1.95 * b) * (1. + .13 * sin(uTime * 47. + sd * 2. + uA.y) + .09 * sin(uTime * 83. + uA.y)), R = (1.25 + 1.45 * b) * mix(.42, 1., smoothstep(0., .3, uv.x)); L *= smoothstep(0., .15, b); R *= smoothstep(0., .15, b);
    p.xy *= R * (1. + .16 * sin(uv.x * 9. - uTime * 40. + sd) * uv.x); p.x += sd * (.05 + .10 * uv.x * b) * uv.x * L + sin(uTime * 31. - uv.x * 5. + sd * 3.) * .032 * uv.x; p.y += .04 * uv.x * L; p.z *= L; p += vec3(sd * ${PIPE[0]}, ${PIPE[1]}, ${PIPE[2] - 0.03});` }));
// 甩尾火花：後輪貼地的地方往後、往外、往上噴。前兩片是輪子邊的光團。uA：x 強度、y 外側 (±1)、z 等級、w 相位
const sparkGeo = () => once('sparkG', () => { const g = cards(38, 5); g.boundingSphere = new T.Sphere(new T.Vector3(0, 0.4, -1.2), 2.2); return g; });
const sparkMat = () => once('sparkM', () => glass(`vec2 q = vUv * 2. - 1.;
  if (vO.z < 1.5) { float r = length(q), an = atan(q.y, q.x), s = .55 + .25 * sin(an * 5. + uTime * 31.) + .2 * sin(an * 3. - uTime * 43.); float a = pow(saturate(1. - r / (.35 + .65 * s)), 1.3) * uA.x; gl_FragColor = vec4(mix(uC * 2.2, vec3(3.), pow(saturate(1. - r * 2.2), 1.5)) * a, a * .5); }
  else { float w = abs(q.x), t = vUv.y, a = smoothstep(1., .55, w / (.25 + .75 * t)) * smoothstep(0., .5, t) * vN.x; vec3 c = mix(uC * 2.4, vec3(3.), smoothstep(.55, .1, w) * smoothstep(.35, .9, t)); gl_FragColor = vec4(c * a, a * .85); }`,
  { end: `float sc = length(modelViewMatrix[0].xyz), id = position.z, lv = uA.z, sg = mod(id, 3.) < 1.5 ? uA.y : -uA.y, inn = sg == uA.y ? 1. : .55; if (id < 1.5) { sg = id < .5 ? uA.y : -uA.y; inn = id < .5 ? 1. : .55; }
    vec3 o = vec3(-sg * ${RW.x}, .06, ${RW.z - 0.24});
    if (id < 1.5) { vec4 m = modelViewMatrix * vec4(o + vec3(0., .06, -.05), 1.); m.xy += position.xy * inn * (.3 + .1 * lv) * uA.x * sc; gl_Position = projectionMatrix * m; gl_Position.z -= .006 * gl_Position.w; }
    else { float t = fract(uTime * (2.1 + normal.x * 1.5) + normal.y * 9. + uA.w), life = t * .42; vec3 v = vec3(-sg * (.4 + 2.6 * normal.z), 1.5 + 2.6 * normal.x * inn, -1.6 - 3.2 * normal.y) * (.75 + .14 * lv);
      vec3 a = o + v * life + vec3(0., -4.5 * life * life, 0.), vv = v + vec3(0., -9. * life, 0.); a.y = max(a.y, .03); vec4 m = modelViewMatrix * vec4(a, 1.); vec3 d = mat3(modelViewMatrix) * vv; vec2 dir = normalize(d.xy + vec2(1e-4)); float k = (1. - t * t) * uA.x * inn;
      m.xy += dir * position.y * (.07 * sc + .035 * length(d.xy) * .6) * k * (.8 + .15 * lv) + vec2(dir.y, -dir.x) * position.x * (.028 + .010 * lv) * k * sc; gl_Position = projectionMatrix * m; vN = vec3(smoothstep(0., .06, t)); }` }));
// 車底：柔和的暗影＋噴火和甩尾時照在地上的光。uA：x 噴火、y 甩尾強度、z 外側
const underMat = () => once('under', () => glass(`vec2 q = vO.xz * vec2(1.3, 1.95); vec2 e = max(abs(q) - vec2(.38, .62), 0.); float s = .5 * smoothstep(.5, .0, length(e)); vec3 c = ${lin('#1b2450')} * s;
  vec2 b = (q - vec2(0., -1.35)) / vec2(.62, .6); c += vec3(1.1, .42, .08) * uA.x * .75 * pow(saturate(1. - length(b)), 1.5); float o = q.x * -uA.z; c += uC * uA.y * .9 * pow(saturate(1. - length((q - vec2(-uA.z * .55, -.95)) / vec2(.7, .6))), 1.5);
  gl_FragColor = vec4(c, s);`, { m: DECAL }));
// 噴射時拖在車後的玩家色光帶：貼地，兩條輪跡最亮，往後漸淡。uA：x 噴火、y 目前長度
const trailGeo = () => once('trailG', () => { const g = new T.PlaneGeometry(1.5, 1).rotateX(-PI / 2).translate(0, 0, -0.5); g.boundingSphere = new T.Sphere(new T.Vector3(0, 0, -0.5), 1); return g; });
const trailMat = () => once('trailM', () => glass(`float t = saturate(-vO.z) /* MSAA 會讓邊緣超出範圍，不夾住的話 pow 會算出黑點 */, w = abs(vO.x) / (.75 - .2 * t), tr = smoothstep(.34, .08, abs(w - .66)), bd = smoothstep(1., .8, w);
  float fl = .72 + .28 * sin(t * uA.y * 5. + vO.x * 3. - uTime * -34.), a = smoothstep(0., .06, t) * pow(1. - t, 1.15) * (bd * .5 + tr * .5) * fl * smoothstep(0., .3, uA.x); vec3 c = mix(uC * 1.25, vec3(1.3), tr * .22 * (1. - t)); gl_FragColor = vec4(c * a, a * .85);`, { m: DECAL }));
const DRIFT = ['#2f9bff', '#2f9bff', '#ff8a12', '#b040ff'].map(c => new T.Color(c));

export class Kart extends Prop {
  constructor(color = '#ff4d4d') {
    super(); this.pm = kartMat(); this.seat = new T.Vector3(0, 0.32, -0.15); this.hub = new T.Vector3(...HUB); // 座椅面中心、方向盤中心（body 的本地座標；車身沒傾斜時等於 g 的本地座標）
    this.body = new T.Group(); this.mesh = hard(kartGeo(), this.pm); this.fire = veil(flameGeo(), flameMat(), 6); this.body.add(this.mesh, this.fire); this.fire.userData.A.y = this.ph; // 毛孩掛在 body 底下，過彎會跟著車身一起傾
    this.sp = veil(sparkGeo(), sparkMat(), 7); this.sp.userData.C = new T.Color(); this.sp.userData.A.w = this.ph; this.un = veil(flat(), underMat(), 1); this.un.userData.C = this.sp.userData.C; this.un.scale.set(1.3, 1, 1.95); this.un.position.y = 0.025;
    this.tr = veil(trailGeo(), trailMat(), 2); this.tr.userData.C = new T.Color(); this.tr.position.set(0, 0.03, -0.75);
    this.g.add(this.body, this.sp, this.un, this.tr); this.s = { speed: 0, steer: 0, boost: 0, drift: 0, side: 1, k: 1 }; this.roll = this.st = this.bo = this.dr = this.spin = 0; this.set(color); this.update(0, 0);
  }
  set(color) { this.pm.userData.u.uC.value.set(color); this.tr.userData.C.set(color); return this; }
  update(dt, time, s = NONE) {
    const S = this.s; for (const k in S) if (s[k] !== undefined) S[k] = s[k]; const t = time + this.ph, v = S.speed, on = S.drift > 0, sd = S.side < 0 ? -1 : 1, u = this.pm.userData.u, z = Math.max(1e-4, back(S.k)); this.g.visible = S.k > 0.001;
    this.st = damp(this.st, clamp(S.steer, -1, 1), 14, dt); this.bo = damp(this.bo, sat(S.boost), S.boost > this.bo ? 30 : 10, dt); this.dr = damp(this.dr, on ? 1 : 0, 18, dt); this.roll = damp(this.roll, this.st * (0.07 + 0.05 * Math.min(1, v)), 9, dt); this.spin = (this.spin + dt * v * 24) % TAU;
    const b = this.body, sh = Math.min(1.6, v) * 0.006 + this.bo * 0.006; b.position.y = sh * (Math.sin(t * 51) + 0.6 * Math.sin(t * 83)) + 0.004 * Math.sin(t * 31); b.rotation.set(-0.05 * this.bo + sh * 0.8 * Math.sin(t * 43), 0, this.roll + sh * Math.sin(t * 61));
    this.body.scale.setScalar(z); b.updateMatrix(); u.uW.value.compose(V1.set(0, 0, 0), b.quaternion, ONE).setPosition(0, b.position.y / z, 0).invert(); u.uA.value.set(this.spin, this.st, sat(v * 1.1 - 0.1), this.bo);
    this.fire.visible = this.bo > 0.02; this.fire.userData.A.x = this.bo; this.sp.visible = this.dr > 0.02; if (on) this.sp.userData.C.copy(DRIFT[clamp(Math.round(S.drift), 1, 3)]);
    const a = this.sp.userData.A; a.x = this.dr; a.y = sd; if (on) a.z = clamp(S.drift, 1, 3); this.sp.scale.setScalar(z); this.un.scale.set(1.3 * z, 1, 1.95 * z); this.un.userData.A.set(this.bo, this.dr * (0.6 + 0.15 * a.z), sd, 0);
    const L = 1.4 + 2.7 * this.bo; this.tr.visible = this.bo > 0.02; this.tr.scale.set(z, 1, L * z); this.tr.position.z = -0.75 * z; this.tr.userData.A.set(this.bo, L, 0, 0);
  }
}
const ONE = new T.Vector3(1, 1, 1);

// ═════════ 賽道上的小東西 ═════════
// ───────── 加速帶 ─────────
export class Pad extends Prop {
  constructor() {
    super(); this.a = hard(once('padG', () => { const p = new Parts(); for (const q of [-1, 1]) p.add(G.cap(0.075, 2.95, 4, 10), mx(q * 1.125, 0.045, 0, PI / 2), '#fff8ea', { r: 0.3 }); return p.done(); })); this.a.castShadow = false;
    // 底板＋兩側往上的光幕併在一起
    this.b = veil(once('padL', () => { const a = new T.PlaneGeometry(2.24, 3.2).rotateX(-PI / 2).translate(0, 0.03, 0), l = [a]; for (const q of [-1, 1]) l.push(new T.PlaneGeometry(3.1, 0.55).rotateY(PI / 2).translate(q * 1.125, 0.32, 0)); return T.mergeGeometries(l, false); }), once('padM', () => glass(`
      vec3 hot = mix(vec3(.02, .62, 1.7), vec3(1.7, .72, .02), uA.x), core = mix(vec3(.45, 1.7, 2.3), vec3(2.3, 1.6, .3), uA.x), dk = mix(${lin('#0f2f8f')}, ${lin('#a03800')}, uA.x);
      if (abs(vO.x) > 1.122) { float h = (vO.y - .045) / .55, st = .55 + .45 * sin((vO.z * 1.6 - uTime * 3.2) * 6.28318 * .6); float a = pow(saturate(1. - h), 2.) * .55 * st * uA.y * smoothstep(1.55, 1.2, abs(vO.z)); gl_FragColor = vec4(hot * a, a * .15); return; }
      float w = vO.z - abs(vO.x) * -.62, s = fract(w / 1.04 - uTime * 2.2), px = fwidth(w) / 1.04 + .004; float ch = smoothstep(.36 - px, .36 + px, s) * smoothstep(1., 1. - px, s), tip = smoothstep(.36, 1., s); ch *= smoothstep(1.02, .96, abs(vO.x));
      float run = .75 + .25 * sin(vO.z * 1.5 - uTime * 9.), ed = smoothstep(1.6, 1.35, abs(vO.z)); vec3 c = mix(dk * (.75 + .35 * run), mix(hot, core, tip * tip) * (.65 + .35 * run), ch); float a = mix(smoothstep(1.6, 1.52, abs(vO.z)), ed, ch * .5) * uA.y; gl_FragColor = vec4(c * a, a);`, { m: { ...DECAL, side: T.DoubleSide } })), 2);
    this.g.add(this.a, this.b); this.go = 0;
  }
  update(dt, time, s = NONE) { const k = (this.k = s.k ?? this.k ?? 1); if (s.gold !== undefined) this.go = +s.gold; this.g.visible = k > 0.001; const z = Math.max(1e-4, back(k)); this.a.scale.set(z, z, z); this.b.scale.set(z, 1, z); this.b.userData.A.set(this.go, sat(k * 2), 0, 0); }
}

// ───────── 三角錐 ─────────
export class Cone extends Prop {
  constructor() {
    super(); this.a = hard(once('coneG', () => {
      const p = new Parts(), o = '#ff6a1a', w = '#fff8ea', R = y => lerp(0.185, 0.062, (y - 0.06) / 0.4), band = (a, b, c, e) => p.add(G.lathe([[R(a), a], [R(b), b]], 20), null, c, { r: 0.35, e });
      p.add(fat(0.265, 0.045, 0.265, 5, 16, 5), mx(0, 0.045, 0), o, { r: 0.4, e: 0.1 }); band(0.06, 0.18, o, 0.12); band(0.18, 0.3, w, 0.1); band(0.3, 0.44, o, 0.12);
      p.add(G.lathe([[R(0.44), 0.44], [0.066, 0.475], [0.045, 0.5], [0.001, 0.505]], 16), null, o, { r: 0.35, e: 0.12 }); return p.done();
    })); this.g.add(this.a);
  }
  update(dt, time, s = NONE) { const k = (this.k = s.k ?? this.k ?? 1), z = Math.max(1e-4, back(k)); this.g.visible = k > 0.001; this.a.scale.set(z, z * (1 + 0.25 * Math.sin(sat(k) * PI)), z); }
}

// ───────── 一灘果醬 ─────────
export class Jam extends Prop {
  constructor() {
    super(); this.a = hard(once('jamG', () => {
      const p = new Parts(), R = a => 0.73 + 0.075 * Math.sin(a * 3 + 0.6) + 0.055 * Math.sin(a * 5 + 2.2), red = '#d3123f';
      p.add(surf(36, 6, (u, v, o) => { const a = -u * TAU, r = R(-a) * (v < 0.35 ? 1 - 0.1 * (v / 0.35) ** 2 : 0.9 * (1 - (v - 0.35) / 0.65)) + 0.0005, y = v < 0.35 ? 0.075 * Math.sin((v / 0.35) * PI / 2) : 0.075 + 0.012 * Math.sin(a * 2 + r * 9); o.set(Math.sin(a) * r, y, Math.cos(a) * r); }), null, red, { r: 0.06, e: 0.12, w: 1 });
      for (const [x, z, r] of [[0.3, 0.12, 0.17], [-0.26, -0.24, 0.2], [-0.12, 0.34, 0.13], [0.2, -0.36, 0.12], [0.02, 0.02, 0.1]]) p.add(G.ball(r, 14, 8), mx(x, 0.07, z, 0, 0, 0, 1, 0.62, 1), '#ee2350', { r: 0.08, e: 0.14, w: 1 }); // 果肉
      for (const [x, z, r] of [[0.79, -0.2, 0.06], [-0.76, 0.3, 0.07], [0.42, 0.72, 0.05]]) p.add(G.ball(r, 10, 6), mx(x, 0.01, z, 0, 0, 0, 1, 0.7, 1), red, { r: 0.08, e: 0.12, w: 1 }); return p.done();
    }), once('jamM', () => solid('jam', { rim: 1.6, vs: 'transformed.y *= 1. + .16 * sin(uTime * 3. + position.x * 6. + position.z * 4.);', // 上面一片一片的反光是著色器畫的，遠看才有「濕濕黏黏」的感覺
      fsN: 'vec3 jr = inverseTransformDirection(reflect(-normalize(vViewPosition), normal), viewMatrix); float jh = smoothstep(.80, .9, dot(jr, normalize(vec3(-.35, .9, .25)))) * .9 + smoothstep(.05, .0, abs(length(vO.xz) - .62)) * smoothstep(.5, .9, sin(atan(vO.x, vO.z) * 2. + .8)) * smoothstep(.05, .07, vO.y); totalEmissiveRadiance += vec3(1., .72, .74) * saturate(jh) * .75;' }))); this.a.castShadow = false; this.g.add(this.a);
  }
  update(dt, time, s = NONE) { const k = (this.k = s.k ?? this.k ?? 1), z = Math.max(1e-4, back(k)); this.g.visible = k > 0.001; this.a.scale.set(z, Math.max(1e-4, sat(k)), z); }
}

// ───────── 氮氣瓶 ─────────
export class Nitro extends Prop {
  constructor() {
    super(); this.a = hard(once('nitroG', () => {
      const p = new Parts(), st = { m: 0.75, r: 0.2, e: 0.1 };
      p.add(G.lathe([[0.001, -0.3], [0.12, -0.3], [0.165, -0.275], [0.18, -0.23], [0.18, 0.06], [0.165, 0.125], [0.12, 0.175], [0.07, 0.195], [0.001, 0.2]], 24), null, '#1478ff', { r: 0.18, e: 0.16, w: 1 });
      p.add(G.lathe([[0.07, 0.185], [0.075, 0.23], [0.05, 0.245], [0.001, 0.25]], 14), null, '#e8eef4', st).add(G.cap(0.035, 0.15, 4, 10), mx(0, 0.265, 0, 0, 0, PI / 2), '#ff4d5e', { r: 0.3, e: 0.2 }); return p.done();
    }), once('nitroM', () => solid('nitro', { rim: 1.6, fsHead: 'float drop(vec2 p, float r, float h){ float t = saturate(p.y / h); return max(p.y - h * .97, length(vec2(p.x, min(p.y, 0.))) - r * (p.y > 0. ? pow(1. - t, .75) * (1. + .55 * t) : 1.)); }', // 瓶身繞一圈三個火焰標誌（轉到哪都看得到），上下各一圈白
      fs: `if (vP.w > .5) { float a = atan(vO.x, vO.z); a = mod(a + 1.0472, 2.09440) - 1.0472; vec2 q = vec2(a * .18, vO.y + .125); q.x += .02 * sin(q.y * 26.); float px = fwidth(vO.y) + .002, d = drop(q, .088, .24), e = drop(q + vec2(0., .02), .046, .13);
        diffuseColor.rgb = mix(diffuseColor.rgb, ${lin('#fff8ea')}, max(smoothstep(px, -px, abs(vO.y + .245) - .018), smoothstep(px, -px, abs(vO.y - .118) - .014))); diffuseColor.rgb = mix(diffuseColor.rgb, ${lin('#fff8ea')}, smoothstep(px, -px, d - .018)); diffuseColor.rgb = mix(diffuseColor.rgb, ${lin('#ff7a12')}, smoothstep(px, -px, d)); diffuseColor.rgb = mix(diffuseColor.rgb, ${lin('#ffe552')}, smoothstep(px, -px, e)); }` })));
    // 背後永遠面向鏡頭的藍色光暈＋一圈亮環，遠遠就看得到
    this.h = veil(once('quad', () => new T.PlaneGeometry(2, 2)), once('nitroH', () => glass(`vec2 q = vUv * 2. - 1.; float r = length(q), an = atan(q.y, q.x), px = fwidth(r); float ring = smoothstep(.045 + px, .045 - px, abs(r - .74 - .02 * sin(uTime * 5. + uA.y))), g = pow(saturate(1. - r), 1.2) * .4, ry = pow(.5 + .5 * sin(an * 8. + uTime * 1.6), 4.) * smoothstep(1., .5, r) * smoothstep(.2, .6, r) * .35; float a = (g + ry + ring * .8) * uA.x; gl_FragColor = vec4(vec3(.16, .85, 2.) * a + vec3(.5) * ring * uA.x, a * .5);`, { vs: 'p = vec3(0.);', end: 'mv.xy += position.xy * .56 * uA.x * length(modelMatrix[0].xyz); mv.z -= .25; gl_Position = projectionMatrix * mv;' })), 3); this.h.frustumCulled = false;
    this.g.add(this.a, this.h);
  }
  update(dt, time, s = NONE) { const k = (this.k = s.k ?? this.k ?? 1), t = time + this.ph, z = Math.max(1e-4, back(k)); this.g.visible = k > 0.001; this.a.scale.setScalar(z); this.a.position.y = this.h.position.y = 0.06 * Math.sin(t * 2.6); this.a.rotation.set(0.16, t * 2.4, 0.2, 'YXZ'); this.h.userData.A.set(sat(z), this.ph, 0, 0); }
}

// ═════════ 拱門 ═════════
const ARCH_H = 4.2;
// 旗標 w：1 橫幅格紋、2 旗子格紋、3 地上格紋、4 燈泡、5 氣球、6 地上的虛線。aQ：旗子的旗桿位置／氣球的球心（w 是相位）
const CHECK = 'float chk(vec2 q){ vec2 f = max(fwidth(q), .0005), s = 2. * (abs(fract((q - .5 * f) * .5) - .5) - abs(fract((q + .5 * f) * .5) - .5)) / f; return .5 - .5 * s.x * s.y; }';
const archMat = () => borrow('arch', u => solid('arch', { u, rim: 1.4, vsHead: 'uniform vec4 uA;', fsHead: 'uniform vec4 uA;' + CHECK,
  vs: `if (aP.w > 1.5 && aP.w < 2.5) { float d = abs(position.x - aQ.x); transformed.z += sin(d * 3.6 - uTime * 7. + aQ.w) * .17 * min(d, 1.); transformed.y -= d * d * .05; }
    if (aP.w > 4.5 && aP.w < 5.5) { vec3 d = position - aQ.xyz; transformed = aQ.xyz + d * (1. + .10 * uA.y * (.5 + .5 * sin(aQ.w * 3.))) + vec3(sin(uTime * 1.5 + aQ.x * .5 + aQ.w), sin(uTime * 2.1 + aQ.w * 1.7) * .6, cos(uTime * 1.8 + aQ.y * .8 + aQ.w)) * .055 * min(1., aQ.y); }`,
  fs: `float af = vP.w; vec3 nv = mix(${lin('#1b2440')}, ${lin('#e07800')}, uA.x), wt = mix(${lin('#fff8ea')}, ${lin('#fff0a0')}, uA.x);
    if (af > .5 && af < 1.5) diffuseColor.rgb = mix(nv, wt, chk(vec2(vO.x, vO.y - 4.36) / .42 + vec2(.5, 0.)));
    else if (af > 1.5 && af < 2.5) diffuseColor.rgb = mix(nv, wt, chk((vO.xy - vQ.xy) / .38));
    else if (af > 2.5 && af < 3.5) diffuseColor.rgb = mix(nv, wt, chk(vO.xz / .8 + vec2(.5, 0.)));
    else diffuseColor.rgb = mix(diffuseColor.rgb, ${lin('#ffd020')} * (.42 + .75 * dot(diffuseColor.rgb, vec3(.3, .55, .15))), uA.x);`,
  // 金色：自己發亮＋一道斜斜掃過去的光。光只留在門框和地上那條線：門洞裡、路面上不要放整片的光，車會被洗掉
  fsN: `float sw = smoothstep(.82, 1., sin((vO.x + vO.y * .9) * .8 - uTime * 5.)), top = step(vP.w, 2.5) + step(3.5, vP.w) * step(vP.w, 5.5); totalEmissiveRadiance += diffuseColor.rgb * (uA.x * top * (.24 + .7 * sw) + uA.y * (top * .5 + (1. - top) * .25));
    if (vP.w > 3.5 && vP.w < 4.5) totalEmissiveRadiance += diffuseColor.rgb * (1.2 + 1.6 * step(.5, fract(vQ.w * .5 + uTime * 1.6)) + uA.y * 2.);` }));
const startGeo = w => {
  const p = new Parts(), X = w / 2 + 0.42, sky = '#2f9dff', cr = '#fff8ea', ye = '#ffd23f', B = w + 1.1, y = ARCH_H + 0.79; // 橫幅三格高（0.42 一格）
  for (const q of [-1, 1]) {
    p.add(G.lathe([[0.001, 0.34], [0.3, 0.34], [0.6, 0.28], [0.68, 0.14], [0.68, 0]], 24), mx(q * (X + 0.26), 0, 0), cr, { r: 0.4 }); p.add(G.cyl(0.36, 0.36, 6, 20, true), mx(q * X, 3, 0), sky, { r: 0.22, e: 0.06 });
    for (const h of [0.95, 1.95, 2.95]) p.add(G.cyl(0.385, 0.385, 0.42, 20, true), mx(q * X, h, 0), cr, { r: 0.3 }).add(G.tor(0.36, 0.03, 6, 20), mx(q * X, h + 0.21, 0, PI / 2), cr).add(G.tor(0.36, 0.03, 6, 20), mx(q * X, h - 0.21, 0, PI / 2), cr);
    p.add(G.lathe([[0.36, 0], [0.45, 0.04], [0.45, 0.14], [0.3, 0.2], [0.001, 0.2]], 20), mx(q * X, 5.95, 0), ye, { r: 0.3, e: 0.1 }).add(G.cyl(0.05, 0.05, 1.7, 10), mx(q * X, 6.9, 0), cr).add(G.ball(0.13, 14, 10), mx(q * X, 7.8, 0), ye, { r: 0.25, e: 0.15 });
    for (const f of [1, -1]) { const g = new T.PlaneGeometry(1.52, 1.14, 14, 1); if (f < 0) g.rotateY(PI); p.add(g, mx(q * (X + 0.8), 7.1, f * 0.012), '#ffffff', { r: 0.6, w: 2, e: 0.08, q: [q * X, 7.1, 0, q] }); } // 旗子往外飄，兩面各一片
  }
  p.add(G.box(B, 1.26, 0.5, 0.05, 2), mx(0, y, 0), '#ffffff', { r: 0.3, w: 1, e: 0.08 }); for (const s of [-1, 1]) p.add(G.cap(0.13, B, 5, 12), mx(0, y + s * 0.7, 0, 0, 0, PI / 2, 1, 1, 2.2), s > 0 ? ye : '#ff4d5e', { r: 0.25, e: 0.1 });
  const n = Math.round(w / 0.75); for (let i = 0; i <= n; i++) for (const s of [-1, 1]) p.add(G.ball(0.1, 10, 7), mx(lerp(-w / 2, w / 2, i / n), y - 0.7, s * 0.3), '#fff0b0', { w: 4, q: [0, 0, 0, i] });
  p.add(new T.PlaneGeometry(w, 2.4).rotateX(-PI / 2), mx(0, 0.035, 0), '#ffffff', { r: 0.7, w: 3 }); return p.done(); // 地上的起跑線：三排格子
};
const checkGeo = w => {
  const p = new Parts(), a = w / 2 + 0.62, b = ARCH_H + 0.6, N = 200, at = t => { const c = Math.cos(t), s = Math.sin(t); return [-a * pw(c, 0.62), b * Math.max(0, s) ** 0.62]; }, L = [0]; // 拱門的線：圓角很大的門形
  for (let i = 1; i <= N; i++) { const q = at(((i - 1) / N) * PI), r = at((i / N) * PI); L.push(L[i - 1] + Math.hypot(r[0] - q[0], r[1] - q[1])); }
  const n = Math.round(L[N] / 0.62), bal = r => G.lathe([[0.13, -1.18], [0.05, -1.06], [0.5, -0.83], [0.86, -0.4], [0.98, 0.06], [0.86, 0.52], [0.5, 0.87], [0.001, 1]].map(q => [q[0] * r, q[1] * r]), 13), rnd = rng32(4);
  for (let i = 0; i <= n; i++) {
    const l = (i / n) * L[N]; let j = 0; while (j < N - 1 && L[j + 1] < l) j++; const t = ((j + (l - L[j]) / (L[j + 1] - L[j] || 1)) / N) * PI, [x, y] = at(t), [x1, y1] = at(Math.min(PI, t + 0.01)), [x0, y0] = at(Math.max(0, t - 0.01)), d = Math.atan2(y1 - y0, x1 - x0), nx = -Math.sin(d), ny = Math.cos(d);
    for (let k = 0; k < 3; k++) { const f = (k / 3) * TAU + i * 1.05, R = 0.3, r = 0.34 + 0.05 * rnd(), o = Math.cos(f) * R, z = Math.sin(f) * R, c = CANDY[(i + k * 3) % 8], cx = x + nx * o, cy = Math.max(0.36, y + ny * o + 0.1); // 三顆一圈繞著線擺，尾巴朝線心
      p.add(bal(r), mx(cx, cy, z, z * 2.2, 0, -nx * o * 2.6), c, { r: 0.14, e: 0.1, w: 5, q: [cx, cy, z, i * 0.9 + k * 2.1] }); }
  }
  for (const q of [-1, 1]) p.add(G.lathe([[0.001, 0.26], [0.5, 0.26], [0.72, 0.2], [0.78, 0.1], [0.78, 0]], 24), mx(q * a, 0, 0), '#fff8ea', { r: 0.4 });
  for (const z of [-0.42, 0.42]) p.add(new T.PlaneGeometry(w, 0.3).rotateX(-PI / 2), mx(0, 0.035, z), '#fff8ea', { r: 0.7, w: 6 }); return p.done();
};
export class Arch extends Prop {
  constructor({ w = 11.2, kind = 'start' } = {}) {
    super(); this.pm = archMat(); this.a = hard(once(`arch-${kind}-${w}`, () => (kind === 'check' ? checkGeo(w) : startGeo(w))), this.pm);
    this.g.add(this.a); this.s = { k: 1, gold: 0, pass: 0 }; this.go = 0;
  }
  update(dt, time, s = NONE) {
    const S = this.s; for (const k in S) if (s[k] !== undefined) S[k] = +s[k]; const z = Math.max(1e-4, back(S.k)); this.g.visible = S.k > 0.001; this.go = damp(this.go, S.gold, 6, dt); this.g.scale.set(1, z, 1); // 出現時從地上長出來
    this.pm.userData.u.uA.value.set(this.go, sat(S.pass), 0, 0);
  }
}

// ───────── 救援氣球 ─────────
export class Tow extends Prop {
  constructor() {
    super(); this.a = hard(once('towG', () => {
      const p = new Parts(), rope = '#fff3dc', K = 2.42, cols = ['#ff4d5e', '#ffd23f', '#4cb8ff', '#5fd6b7', '#ff7eb6', '#ff9838', '#8f6bff'], P = [[0, 4.95, 0], [0.62, 4.5, 0.2], [-0.6, 4.55, 0.22], [0.12, 4.42, -0.6], [-0.2, 4.2, 0.62], [0.55, 4.05, -0.42], [-0.6, 3.98, -0.35]];
      const bal = G.lathe([[0.001, -1.2], [0.13, -1.18], [0.05, -1.06], [0.3, -0.96], [0.62, -0.72], [0.88, -0.36], [0.98, 0.06], [0.88, 0.5], [0.62, 0.82], [0.3, 0.97], [0.001, 1]].map(q => [q[0] * 0.47, q[1] * 0.47]), 18);
      P.forEach(([x, y, z], i) => { p.add(bal, mx(x, y, z, z * 0.45, 0, -x * 0.45), cols[i], { r: 0.14, e: 0.12, w: 1 }); const d = new T.Vector3(0, -0.55, 0).applyEuler(new T.Euler(z * 0.45, 0, -x * 0.45)); p.add(tube([[x + d.x, y + d.y, z + d.z], [x * 0.25, 3.25, z * 0.25], [0, K + 0.35, 0]], 0.018, 8, 5), null, rope, { r: 0.7, e: 0.15 }); });
      p.add(G.ball(0.13, 14, 10), mx(0, K + 0.32, 0), '#ff4d5e', { r: 0.25, e: 0.1 }).add(tube([[0, K + 0.25, 0], [0.02, K + 0.1, 0], [0.17, K - 0.02, 0], [0.15, K - 0.2, 0], [0, K - 0.27, 0], [-0.15, K - 0.17, 0]], 0.05, 18, 8), null, '#dfe6ee', { m: 0.75, r: 0.22, e: 0.1 }).add(G.ball(0.052, 10, 8), mx(-0.15, K - 0.17, 0), '#dfe6ee', { m: 0.75, r: 0.22, e: 0.1 }); // 大鉤子
      for (const [x, z] of [[0.52, 0.5], [-0.52, 0.5], [0.52, -0.62], [-0.52, -0.62]]) p.add(tube([[0, K - 0.25, 0], [x * 0.95, 1.45, z * 0.95], [x, 0.4, z]], 0.026, 10, 6), null, '#ffd23f', { r: 0.6, e: 0.12 }).add(G.ball(0.07, 10, 8), mx(x, 0.42, z), '#ff4d5e', { r: 0.3, e: 0.1 }); return p.done(); // 四條吊帶繞過毛孩兩側，扣在車身四角
    }), once('towM', () => solid('tow', { rim: 1.5, vs: 'float th = smoothstep(2.4, 4.6, position.y); transformed += vec3(sin(uTime * 2.2 + position.y * .7), vP.w * .04 * sin(uTime * 3. + position.x * 7.), cos(uTime * 1.8 + position.y * .6)) * vec3(.13, 1., .11) * th;' }))); this.g.add(this.a); // 上面的氣球會晃，掛在車上的那頭不動
  }
  update(dt, time, s = NONE) { const k = (this.k = s.k ?? this.k ?? 1), e = 1 - (1 - sat(k)) ** 3; this.g.visible = k > 0.001; this.a.position.y = (1 - e) * 4; this.a.scale.setScalar(Math.max(1e-4, lerp(0.4, 1, e))); this.a.rotation.y = (1 - e) * 1.5 + 0.12 * Math.sin((time + this.ph) * 1.3); }
}

// ═════════ 速度線 ═════════
// 直接畫在螢幕座標上（不受鏡頭視角影響），中間留空。uA：x 強度、y 時間（自己累加，k 變大時才會變快而不是跳格）
export class SpeedFx extends Prop {
  constructor() {
    super(); this.a = veil(once('speedG', () => cards(150, 11)), once('speedM', () => glass(`float w = abs(vUv.x * 2. - 1.), t = vUv.y; float a = smoothstep(1., .35, w) * smoothstep(0., .55, t) * vN.x; gl_FragColor = vec4(mix(vec3(.62, .84, 1.), vec3(1.25), smoothstep(.75, .3, w) * smoothstep(.1, .6, t)) * a, a);`,
      { m: { depthTest: false }, end: `float id = position.z, k = uA.x, on = smoothstep(id / 190., id / 190. + .1, k + .04), ang = (id + normal.x * .9) * 2.39996, t = fract(uA.y * (.8 + .7 * normal.y) + normal.z * 7.);
        vec2 d = vec2(cos(ang), sin(ang)), ad = abs(d) + 1e-4; float edge = min(1. / ad.x, 1. / ad.y), keep = min(.43 / ad.x, .54 / ad.y), in0 = max(keep, edge * mix(.80, .46 + .28 * normal.x, k)), r = mix(in0, edge * 1.25, t * t) + uv.y * edge * (.16 + .42 * k) * (.55 + t); // keep：中央 40% 寬、50% 高留空給車
        vec2 q = d * r + vec2(d.y, -d.x) * position.x * (.0045 + .013 * k * (.35 + normal.y)) * mix(.2, 1., uv.y) * r; gl_Position = vec4(q.x, q.y, 0., 1.); if (on < .001) gl_Position = vec4(9., 9., 9., 1.); vN = vec3(on * smoothstep(0., .25, t) * (.55 + .4 * k)); ` })), 50); this.a.frustumCulled = false; this.g.add(this.a); this.t = 0; this.k = 0;
  }
  update(dt, time, s = NONE) { const k = (this.k = sat(s.k ?? this.k)); this.t += dt * (0.9 + 1.9 * k); this.g.visible = k > 0.01; this.a.userData.A.set(k, this.t, 0, 0); }
}

// 把所有材質先編好，第一次出現時才不會卡一下
export function warmKart(stage) {
  const g = new T.Group(), all = [new Kart('#ffffff'), new Pad(), new Cone(), new Jam(), new Nitro(), new Arch({ kind: 'start' }), new Arch({ kind: 'check' }), new Tow(), new SpeedFx()]; for (const p of all) { p.update(0.016, 1, { k: 1, speed: 1, boost: 1, drift: 3, gold: 1, pass: 1 }); p.g.traverse(o => { o.visible = true; }); g.add(p.g); }
  const rt = stage.r.getRenderTarget(); stage.scene.add(g); stage.r.setRenderTarget(stage.pipe.main || null); stage.r.compile(stage.scene, stage.dir.cam); stage.r.setRenderTarget(rt); stage.scene.remove(g); for (const p of all) p.dispose();
}
