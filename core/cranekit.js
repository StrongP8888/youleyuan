// 「夾娃娃大戰」的 3D 美術：機台（Machine）、會飛的座艙＋夾子（Pod）、繩子與垂直光束（Lines）、瞄準圈（Aims）、五種獎品（Prizes）。
// 規則檔（games/crane.js）不能直接 import 這個檔，一律從 view(V) 的 V.CR 拿。
// 做法跟 core/kartkit.js 同一套：
// ・硬的零件併成一個網格，每個頂點自帶金屬度、粗糙度、自發光、旗標（aP）；會動的零件（螺旋槳、夾子的三根爪子）用 aQ 記轉軸，在頂點著色器裡轉。
// ・玩家色、夾子開多大這些「每台不一樣」的數值放在借來的材質裡（borrow／giveBack，用完還回池子，不會重編著色器）。
// ・獎品、繩子、光束、瞄準圈都是實體繪製：全場不管幾個人，各只畫一次。
// 座標：一台座艙的 (x, z) 就是它正下方地面的位置，跟模擬一樣；座艙底部在離地 FLY 的地方。
import { T, SHARED } from './stage.js';
import { toy, G, mx, NOISE } from './geo.js';
import { TAU, sat, clamp, lerp, smooth, back, damp, rng32 } from './util.js';

const PI = Math.PI, C1 = new T.Color(), C2 = new T.Color(), V1 = new T.Vector3(), M1 = new T.Matrix4(), Q1 = new T.Quaternion(), E1 = new T.Euler(), S1 = new T.Vector3(), NONE = {}, UP = new T.Vector3(0, 1, 0);
const lin = hex => { C1.set(hex); return `vec3(${C1.r.toFixed(4)}, ${C1.g.toFixed(4)}, ${C1.b.toFixed(4)})`; };
const bag = new Map(), once = (k, fn) => { if (!bag.has(k)) { const o = fn(); (o.userData ||= {}).shared = true; bag.set(k, o); } return bag.get(k); }; // 共用資源：第一次用到才建，之後一直留著
const SATU = '\n#ifndef saturate\n#define saturate(a) clamp(a, 0., 1.)\n#endif\n';
const CREAM = '#fff8ea', NAVY = '#2c3557', GOLD = '#ffc61a';

// ───────── 零件合併 ─────────
// p：m 金屬度、r 粗糙度、e 自發光倍率、w 旗標（給各材質自己用）；top 往上漸層、ao 底部壓暗；q：四個自訂數字（轉軸、相位…）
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
function surf(nu, nv, fn) { // 參數曲面：fn(u, v, out)，u 方向首尾相接
  const p = [], id = []; for (let j = 0; j <= nv; j++) for (let i = 0; i < nu; i++) { fn(i / nu, j / nv, V1); p.push(V1.x, V1.y, V1.z); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * nu + i, b = j * nu + ((i + 1) % nu), c = a + nu, d = b + nu; id.push(a, c, b, b, c, d); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setIndex(id); g.computeVertexNormals(); return g;
}
const pw = (v, e) => Math.sign(v) * Math.abs(v) ** e;
const fat = (rx, ry, rz, n = 3, a = 16, b = 8) => surf(a, b, (u, v, o) => { const t = u * TAU, f = (v - 0.5) * PI * 0.9999, e = 2 / n, c = pw(Math.cos(f), e); o.set(-rx * pw(Math.sin(t), e) * c, ry * pw(Math.sin(f), e), rz * pw(Math.cos(t), e) * c); }); // 圓角方塊狀的胖球（n 越大越方）
const tube = (pts, r, n = 12, k = 8) => new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(p => new T.Vector3(...p))), n, r, k);
const star = (R, h, bev = 0.02) => { const s = new T.Shape(); for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU, r = i % 2 ? R * 0.56 : R; s[i ? 'lineTo' : 'moveTo'](Math.sin(a) * r, Math.cos(a) * r); } s.closePath(); return new T.ExtrudeGeometry(s, { depth: h, bevelEnabled: true, bevelSize: bev, bevelThickness: bev, bevelSegments: 2, curveSegments: 1 }); }; // 胖星星，正面朝 +Z

// ───────── 材質 ─────────
const SHINE = `vec3 shine(vec3 n, vec3 v, vec3 c, float m){ vec3 R = reflect(-v, n); float f = pow(1. - saturate(dot(n, v)), 2.), st = .06 + .62 * smoothstep(-.02, .42, R.y) * smoothstep(1.05, .55, R.y) + .34 * smoothstep(.7, .98, R.y) + .3 * smoothstep(-.25, -.8, R.y); return m * c * (st + .3 * f); }`; // 金屬補一層假的攝影棚反射（環境只有天空，純金屬會偏暗）
const solid = (key, o = {}) => toy({ rim: 1.15, ...o, key: 'cr-' + key, vsHead: 'attribute vec4 aP, aQ; varying vec4 vP, vQ; varying vec3 vO;' + (o.vsHead || ''), vsN: o.vsN || '', vs: 'vP = aP; vQ = aQ; vO = position;' + (o.vs || ''), fsHead: 'varying vec4 vP, vQ; varying vec3 vO;' + SHINE + (o.fsHead || ''), fsN: 'roughnessFactor = vP.y; metalnessFactor = vP.x; totalEmissiveRadiance += diffuseColor.rgb * vP.z + shine(normal, normalize(vViewPosition), diffuseColor.rgb, vP.x);' + (o.fsN || '') });
const free = new Map();
function borrow(key, make) { const l = free.get(key); if (l?.length) return l.pop(); const u = { uA: { value: new T.Vector4() }, uC: { value: new T.Color() } }, m = make(u); m.userData = { ...m.userData, key, u, shared: true }; return m; }
function giveBack(m) { if (!m) return; const k = m.userData.key; if (!free.has(k)) free.set(k, []); if (!free.get(k).includes(m)) free.get(k).push(m); }
// 著色器材質：輸出「預乘透明度」，同一次繪製裡可以同時有遮色（a > 0）與加亮（a = 0）
const VN = 'varying vec2 vUv; varying vec3 vO; ';
const glass = (fs, o = {}) => new T.ShaderMaterial({
  transparent: true, depthWrite: false, premultipliedAlpha: true, fog: false, toneMapped: false, ...o.m,
  uniforms: { uTime: SHARED.uTime, uA: { value: new T.Vector4() }, ...o.u },
  vertexShader: `${VN} uniform float uTime; uniform vec4 uA; ${o.head || ''} ${o.vsHead || ''} void main(){ vUv = uv; vO = position; vec3 p = position; ${o.vs || ''} vec4 mv = modelViewMatrix * vec4(p, 1.); ${o.view || ''} gl_Position = projectionMatrix * mv; ${o.end || ''} }`,
  fragmentShader: `${VN} uniform float uTime; uniform vec4 uA; ${SATU} ${NOISE} ${o.head || ''} ${o.fsHead || ''} void main(){ ${fs} }`,
});
function feed(r, s, c, g, m) { m.uniforms.uA.value.copy(this.userData.A); m.uniformsNeedUpdate = true; }
function veil(geo, mat, order = 0) { const e = new T.Mesh(geo, mat); e.userData.A = new T.Vector4(); e.onBeforeRender = feed; e.renderOrder = order; return e; }
const hard = (geo, mat) => { const e = new T.Mesh(geo, mat); e.castShadow = e.receiveShadow = true; return e; };
const DECAL = { polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 };

// ═════════ 獎品 ═════════
// 原點在底部中心、正面朝 +Z。旗標 w：1 整塊吃實體的顏色、2 扭蛋的透明蓋子（實體顏色調淡）
export const KINDS = ['ball', 'toy', 'bear', 'big', 'cup'], SIZE = [0.88, 1.08, 1.24, 1.08, 1.42], TALL = [0.76, 0.98, 1.08, 1.3, 1.06].map((h, i) => h * SIZE[i]); // SIZE：放大倍率，越貴越大（扭蛋寬 0.65、大布偶寬 2.0）；TALL：高度（吊在夾子下面時要知道頂端在哪）
const SHR = [0.33, 0.28, 0.33, 0.6, 0.28].map((v, i) => v * SIZE[i]);
// 每種獎品固定一個顏色：遠遠看顏色就知道是哪一種、值多少。避開八個玩家色（theme.js 的 PCOLORS），才不會以為「這是誰的」
const TINT = { ball: '#9df5cf', toy: '#c4ee1e', bear: '#8f4a1e', big: '#8a1264', cup: '#ffffff' };
const eye = (p, x, y, z, r, a = 0) => p.add(G.ball(r, 9, 7), mx(x, y, z, 0, a, 0, 0.86, 1.15, 0.5), '#1b2440', { r: 0.12 }).add(G.ball(r * 0.34, 4, 3), mx(x - r * 0.28, y + r * 0.45, z + r * 0.42), '#ffffff', { e: 0.7 });
const GEO = {
  ball(p) { // 扭蛋：下半是實色、上半是淡色的蓋子，中間一圈接縫，歪歪地躺著
    const m = mx(0, 0.37, 0, -0.2, 0, -0.42), half = s => G.lathe([[0.001, s], [0.26, s * 0.966], [0.5, s * 0.866], [0.707, s * 0.707], [0.866, s * 0.5], [0.966, s * 0.26], [1, s * 0.02]].map(q => [q[0] * 0.37, q[1] * 0.37]), 17);
    p.add(half(-1), m, '#ffffff', { r: 0.18, w: 1 }).add(half(1), m, '#ffffff', { r: 0.06, w: 2, e: 0.05 }).add(G.tor(0.368, 0.026, 4, 20), m.clone().multiply(mx(0, 0, 0, PI / 2)), CREAM, { r: 0.3 });
    p.add(star(0.12, 0.02, 0.018), m.clone().multiply(mx(0, 0.205, 0.265, -0.62)), '#2b8f70', { r: 0.2, e: 0.2 });
  },
  toy(p) { // 小公仔：戴派對帽的發條玩偶，站在圓座上
    p.add(G.lathe([[0.001, 0.1], [0.3, 0.1], [0.34, 0.07], [0.34, 0]], 15), null, CREAM, { r: 0.3 });
    p.add(G.lathe([[0.001, 0.08], [0.24, 0.1], [0.31, 0.2], [0.32, 0.36], [0.29, 0.52], [0.2, 0.63], [0.001, 0.67]], 15), null, '#ffffff', { r: 0.2, w: 1 }).add(G.ball(0.2, 10, 7), mx(0, 0.29, 0.155, 0, 0, 0, 1, 0.85, 0.95), CREAM, { r: 0.3 });
    for (const q of [-1, 1]) { eye(p, q * 0.11, 0.5, 0.265, 0.055, q * 0.3); p.add(G.ball(0.045, 6, 4), mx(q * 0.2, 0.42, 0.24, 0, q * 0.6, 0, 1.1, 0.7, 0.4), '#ff9a7a', { r: 0.5 }).add(G.cap(0.065, 0.1, 2, 7), mx(q * 0.33, 0.34, 0.06, 0, 0, q * 0.8), '#ffffff', { r: 0.2, w: 1 }).add(G.ball(0.09, 7, 5), mx(q * 0.12, 0.12, 0.14, 0, 0, 0, 1, 0.7, 1.3), NAVY, { r: 0.3 }); }
    p.add(G.cone(0.19, 0.34, 14), mx(0, 0.78, 0), '#3a2a6b', { r: 0.4 }).add(G.tor(0.115, 0.022, 4, 12), mx(0, 0.76, 0, PI / 2), CREAM).add(G.tor(0.18, 0.03, 4, 14), mx(0, 0.63, 0, PI / 2), CREAM).add(G.ball(0.065, 8, 6), mx(0, 0.95, 0), CREAM, { r: 0.5, e: 0.15 });
    p.add(G.cyl(0.03, 0.03, 0.14, 6), mx(0, 0.36, -0.36, PI / 2), '#cfd8e2', { m: 0.7, r: 0.25 }); for (const q of [-1, 1]) p.add(G.tor(0.06, 0.024, 4, 8), mx(q * 0.065, 0.36, -0.44), '#cfd8e2', { m: 0.7, r: 0.25 }); // 背後的發條
  },
  bear(p) { // 熊布偶：坐著，手腳往前伸，脖子打蝴蝶結
    const w = { r: 0.85, w: 1 }; p.add(G.ball(0.34, 12, 8), mx(0, 0.33, -0.02, 0, 0, 0, 1, 0.98, 0.92), '#ffffff', w).add(G.ball(0.23, 10, 7), mx(0, 0.31, 0.15, 0, 0, 0, 0.95, 1, 0.75), CREAM, { r: 0.85 }).add(G.ball(0.36, 15, 9), mx(0, 0.76, 0.03, 0, 0, 0, 1.04, 0.92, 0.94), '#ffffff', w).add(G.ball(0.155, 10, 7), mx(0, 0.68, 0.31, 0, 0, 0, 1.15, 0.82, 0.8), CREAM, { r: 0.8 }).add(G.ball(0.06, 8, 5), mx(0, 0.735, 0.43, 0, 0, 0, 1.3, 0.85, 0.7), '#3a2a3c', { r: 0.2 });
    for (const q of [-1, 1]) { eye(p, q * 0.15, 0.82, 0.335, 0.05, q * 0.35); p.add(G.ball(0.13, 9, 7), mx(q * 0.27, 1.0, -0.02, 0, 0, 0, 1, 1, 0.65), '#ffffff', w).add(G.ball(0.08, 7, 5), mx(q * 0.27, 1.0, 0.05, 0, 0, 0, 1, 1, 0.6), '#f0c9a0', { r: 0.8 }); p.add(G.cap(0.115, 0.16, 3, 8), mx(q * 0.22, 0.13, 0.28, PI / 2, 0, -q * 0.35), '#ffffff', w).add(G.ball(0.085, 8, 5), mx(q * 0.275, 0.14, 0.455, 0, q * 0.35, 0, 1, 1, 0.45), '#f0c9a0', { r: 0.8 }).add(G.cap(0.09, 0.18, 3, 8), mx(q * 0.34, 0.42, 0.1, -0.7, 0, q * 0.75), '#ffffff', w); p.add(G.ball(0.1, 8, 6), mx(q * 0.1, 0.5, 0.31, 0, 0, q * 0.45, 1.25, 0.8, 0.55), CREAM, { r: 0.5 }); }
    p.add(G.ball(0.05, 6, 5), mx(0, 0.5, 0.35), '#e9d3b0', { r: 0.5 });
  },
  big(p) { // 大布偶：圓滾滾的大章魚，八隻胖腳攤在旁邊，頭上歪歪一個蝴蝶結
    p.add(surf(18, 11, (u, v, o) => { const a = -u * TAU, f = (v - 0.5) * PI * 0.9999, c = Math.cos(f), y = Math.sin(f), R = 0.62 * (1 + 0.05 * y); o.set(Math.sin(a) * c * R, 0.7 + y * 0.58, Math.cos(a) * c * R); }), null, '#ffffff', { r: 0.7, w: 1 });
    for (let i = 0; i < 8; i++) { const a = ((i + 0.5) / 8) * TAU, s = Math.sin(a), c = Math.cos(a); p.add(tube([[s * 0.32, 0.3, c * 0.32], [s * 0.55, 0.15, c * 0.55], [s * 0.72, 0.13, c * 0.72], [s * 0.79, 0.24, c * 0.79]], 0.125, 4, 6), null, '#ffffff', { r: 0.7, w: 1 }).add(G.ball(0.13, 7, 4), mx(s * 0.79, 0.25, c * 0.79), '#ffffff', { r: 0.7, w: 1 }); }
    for (const q of [-1, 1]) { eye(p, q * 0.22, 0.74, 0.575, 0.092, q * 0.35); p.add(G.ball(0.08, 8, 5), mx(q * 0.38, 0.58, 0.48, 0, q * 0.7, 0, 1.2, 0.7, 0.4), '#ff9fb0', { r: 0.6 }).add(G.ball(0.17, 9, 7), mx(0.24 + q * 0.15, 1.2 - q * 0.05, 0.16, 0, 0, -0.35 + q * 0.35, 1.15, 0.85, 0.6), CREAM, { r: 0.5 }); }
    p.add(G.ball(0.075, 10, 8), mx(0.24, 1.21, 0.2), '#e9d3b0', { r: 0.5 }).add(G.tor(0.075, 0.035, 5, 12), mx(0, 0.565, 0.615, -0.1), '#ffd6c8', { r: 0.6 });
  },
  cup(p) { // 金色獎盃
    const g = { m: 0.75, r: 0.2, e: 0.14 }, DG = '#ffb400'; /* 深金色 */ p.add(G.cyl(0.27, 0.31, 0.2, 24), mx(0, 0.1, 0), '#3a2a4a', { r: 0.25 }).add(G.box(0.26, 0.09, 0.03, 0.012, 1), mx(0, 0.1, 0.3, -0.18), DG, g);
    p.add(G.lathe([[0.2, 0.2], [0.21, 0.25], [0.1, 0.31], [0.065, 0.42], [0.09, 0.47], [0.2, 0.52], [0.33, 0.66], [0.38, 0.86], [0.385, 1.0], [0.415, 1.03], [0.4, 1.06], [0.355, 1.03], [0.34, 0.88], [0.27, 0.7], [0.001, 0.62]], 22), null, DG, g);
    for (const q of [-1, 1]) p.add(G.tor(0.17, 0.045, 6, 14), mx(q * 0.41, 0.8, 0, 0, 0, 0, 0.9, 1.05, 1), DG, g); p.add(star(0.17, 0.03, 0.03), mx(0, 0.82, 0.365, -0.12), '#fff3b0', { m: 0.3, r: 0.2, e: 0.55 });
  },
};
const prizeMat = () => once('prizeM', () => solid('prize', { rim: 1.35, vsHead: 'attribute vec3 iC; attribute vec2 iL; varying vec3 vC; varying vec2 vL;', vs: 'vC = iC; vL = iL;', fsHead: 'varying vec3 vC; varying vec2 vL;',
  fs: 'if (vP.w > .5 && vP.w < 1.5) diffuseColor.rgb *= vC; else if (vP.w > 1.5) diffuseColor.rgb *= vec3(1., .96, .86);',
  fsN: 'float pf = pow(1. - saturate(dot(normal, normalize(vViewPosition))), 1.6), pb = .6 + .4 * sin(uTime * 11.); totalEmissiveRadiance += vL.x * (diffuseColor.rgb * .55 * pb + vec3(1., .95, .75) * pf * .3 * pb) + diffuseColor.rgb * vL.y * .34;' })); // iL.x：被瞄準圈鎖定，整個亮起來；iL.y：吊在座艙的影子裡，補一點亮
// 被鎖定的獎品外面套一圈亮邊（把模型沿法線撐大、只畫背面）；躺在地上的金獎盃頭上一道往上的光柱（被夾走就關掉，不然會把那個人洗成金色）
const edgeMat = () => once('edgeM', () => glass('gl_FragColor = vec4(vec3(1.9, 1.75, 1.05) * (.8 + .2 * sin(uTime * 13.)), 1.);', { m: { side: T.BackSide, transparent: false, depthWrite: false }, vs: 'p = (instanceMatrix * vec4(p + normal * .075, 1.)).xyz;' }));
const cupRay = () => once('cupRayM', () => glass('float y = saturate(vUv.y) /* MSAA 會讓邊緣超出範圍，不夾住 pow 會算出黑點 */, a = pow(1. - y, 1.3) * (.42 + .12 * sin(vUv.x * 6.28318 * 6. + uTime * 2.) + .08 * sin(uTime * 5.)); gl_FragColor = vec4(vec3(1.5, .95, .16) * a, a * .35);', { m: { side: T.DoubleSide }, vs: 'p = (instanceMatrix * vec4(p, 1.)).xyz;' }));
export class Prizes { // 每一格：begin() → put(…) 一個一個放 → end()
  constructor(max = 48) {
    this.g = new T.Group(); this.max = max; this.L = KINDS.map(k => {
      const g = once('prize-' + k, () => { const p = new Parts(); GEO[k](p); return p.done(); }).clone(); g.userData = {}; g.setAttribute('iC', new T.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(T.DynamicDrawUsage)); g.setAttribute('iL', new T.InstancedBufferAttribute(new Float32Array(max * 2), 2).setUsage(T.DynamicDrawUsage));
      const m = new T.InstancedMesh(g, prizeMat(), max); m.instanceMatrix.setUsage(T.DynamicDrawUsage); m.receiveShadow = true; m.frustumCulled = false; m.count = 0; m.name = 'prize-' + k; this.g.add(m); return m; });
    const sg = once('prizeSh', () => new T.SphereGeometry(1, 8, 5)), sm = once('prizeShM', () => new T.MeshBasicMaterial({ colorWrite: false, depthWrite: false })); this.sh = new T.InstancedMesh(sg, sm, (this.sm = max + 16)); this.sh.castShadow = true; this.sh.frustumCulled = false; this.sh.count = 0; this.sh.name = 'prize-shadow'; this.g.add(this.sh); // 影子用一個橢圓球的替身投，五種共用一次
    this.E = this.L.map((m, i) => { const e = new T.InstancedMesh(once('prize-' + KINDS[i], () => null), edgeMat(), 8); e.renderOrder = 1; /* 在其他不透明的東西之後畫，才不會被地板蓋掉 */ e.name = 'prize-edge'; return e; });
    this.R = new T.InstancedMesh(once('cupRayG', () => new T.CylinderGeometry(0.62, 0.42, 3.4, 28, 1, true).translate(0, 1.7, 0)), cupRay(), 12); this.R.renderOrder = 5; for (const m of [...this.E, this.R]) { m.instanceMatrix.setUsage(T.DynamicDrawUsage); m.frustumCulled = false; m.count = 0; this.g.add(m); }
    this.C = KINDS.map(k => new T.Color(TINT[k]));
  }
  begin() { this.sh.count = this.R.count = 0; for (const m of this.L) m.count = 0; for (const m of this.E) m.count = 0; }
  blob(x, y, z, rx, ry) { const n = this.sh.count; if (n >= this.sm) return; this.sh.count++; this.sh.setMatrixAt(n, M1.compose(V1.set(x, y, z), Q1.identity(), S1.set(rx, ry, rx))); } // 多投一個橢圓球的影子（座艙和毛孩用）：地上的影子乾淨，也省三角形
  put(k, c, x, y, z, ry = 0, rx = 0, rz = 0, sx = 1, sy = sx, lit = 0, held = 0) { const m = this.L[k], i = m.count; if (i >= this.max) return; m.count++; m.setMatrixAt(i, M1.compose(V1.set(x, y, z), Q1.setFromEuler(E1.set(rx, ry, rz, 'XZY')), S1.set(SIZE[k] * sx, SIZE[k] * sy, SIZE[k] * sx))); const q = this.C[k], e = this.E[k]; if (lit > 0.3 && e.count < 8) e.setMatrixAt(e.count++, M1); if (k === 4 && !held && this.R.count < 12) this.R.setMatrixAt(this.R.count++, M1.compose(V1.set(x, y + TALL[4] * sy * 0.9, z), Q1.identity(), S1.set(1, 1, 1))); m.geometry.attributes.iC.setXYZ(i, q.r, q.g, q.b); m.geometry.attributes.iL.setXY(i, lit, held); this.blob(x, y + TALL[k] * sy * 0.46, z, SHR[k] * sx, TALL[k] * sy * 0.46); }
  end() { this.sh.instanceMatrix.needsUpdate = true; for (const m of [...this.E, this.R]) { m.visible = m.count > 0; m.instanceMatrix.needsUpdate = true; } for (const m of this.L) { m.visible = m.count > 0; m.instanceMatrix.needsUpdate = true; m.geometry.attributes.iC.needsUpdate = true; m.geometry.attributes.iL.needsUpdate = true; } }
  dispose() { this.g.parent?.remove(this.g); this.sh.dispose(); for (const m of [...this.E, this.R]) m.dispose(); for (const m of this.L) { m.geometry.dispose(); m.dispose(); } }
}

// ═════════ 座艙＋夾子 ═════════
export const FLY = 2.1; // 座艙底部平常離地多高
const FAN = [0.77, 0.6, -0.06], CS = 1.92, LEN = 0.66 * CS, HUB = [0, 1.02, 0.31], COL = 0.62; // 螺旋槳中心；夾子放大倍率；爪尖離夾子頂多遠；方向盤
// 旗標 w：1 玩家色、2 碗狀的艙身（玩家色＋奶油色飾帶）、3 螺旋槳葉、5 椅背
const podGeo = () => once('pod', () => {
  const p = new Parts(), W = '#ffffff'; const bowl = G.lathe([[0.001, 0], [0.24, 0.01], [0.42, 0.07], [0.56, 0.18], [0.63, 0.32], [0.64, 0.46], [0.61, 0.56], [0.56, 0.55], [0.54, 0.44], [0.5, 0.36], [0.001, 0.34]], 24); p.add(bowl, mx(0, 0, 0, 0, 0, 0, 1, 1, 1.1), W, { r: 0.18, w: 2 });
  p.add(G.tor(0.6, 0.06, 5, 24), mx(0, 0.555, 0, PI / 2, 0, 0, 1, 1.1, 1), CREAM, { r: 0.35 }); // 艙口的軟墊邊
  p.add(surf(16, 6, (u, v, o) => { const t = u * TAU, f = (v - 0.5) * PI * 0.9999, e = 0.72, c = pw(Math.cos(f), e), x = -0.36 * pw(Math.sin(t), e) * c; o.set(x, 0.79 + 0.27 * pw(Math.sin(f), e), -0.61 + 0.075 * pw(Math.cos(t), e) * c + 0.7 * x * x); }), null, W, { r: 0.22, w: 5 }); // 椅背
  p.add(G.ball(0.15, 10, 6), mx(0, 0.33, 0.67, 0, 0, 0, 1, 1, 0.75), '#ffe9a0', { r: 0.12, e: 0.4 }).add(G.tor(0.15, 0.036, 5, 16), mx(0, 0.33, 0.69), CREAM, { r: 0.3 }); // 前燈
  p.add(tube([[0, 0.36, -0.62], [0, 0.42, -0.8], [0, 0.55, -0.92]], 0.06, 5, 7), null, CREAM, { r: 0.35 }).add(fat(0.05, 0.17, 0.14, 2.6, 10, 6), mx(0, 0.66, -0.96, 0.3), W, { r: 0.2, w: 1 }); // 尾巴
  for (const q of [-1, 1]) { const c = [q * FAN[0], FAN[1], FAN[2]]; p.add(G.tor(0.205, 0.058, 5, 15), mx(...c, PI / 2), CREAM, { r: 0.3 }).add(G.tor(0.215, 0.03, 3, 15), mx(c[0], c[1] - 0.05, c[2], PI / 2), W, { r: 0.2, w: 1 }).add(G.ball(0.055, 7, 5), mx(...c), W, { r: 0.25, w: 1 }).add(G.cyl(0.02, 0.02, 0.4, 6), mx(c[0], c[1] - 0.035, c[2], 0, 0, PI / 2), NAVY); for (let i = 0; i < 3; i++) p.add(fat(0.098, 0.014, 0.062, 2.4, 8, 3), mx(...c, 0.0, (i / 3) * TAU).multiply(mx(0.095, 0.015, 0, 0.45)), '#ffe9b0', { r: 0.3, w: 3, q: [...c, q] }); }
  p.add(G.lathe([[0.17, 0.03], [0.17, -0.07], [0.12, -0.12], [0.001, -0.12]], 18), null, '#c2ccda', { m: 0.6, r: 0.3 }); // 捲線器
  p.add(G.cyl(0.032, 0.042, 0.46, 8, true), mx(0, 0.84, 0.43, -COL), NAVY, { r: 0.4 }).add(G.tor(0.18, 0.034, 5, 16), mx(...HUB, PI / 2 - COL), NAVY, { r: 0.35 }).add(G.cyl(0.028, 0.028, 0.33, 6, true), mx(...HUB, -COL, 0, PI / 2), CREAM).add(G.ball(0.06, 8, 6), mx(...HUB, -COL, 0, 0, 1, 0.7, 1), W, { r: 0.25, w: 1 });
  return p.done();
});
// uA：x 螺旋槳轉角、y 閃光（被撞、送到時）
const podMat = () => borrow('pod', u => solid('pod', { u, rim: 1.4, vsHead: 'uniform vec4 uA; vec3 fan(vec3 p, float s){ float a = uA.x * s, c = cos(a), n = sin(a); return vec3(c * p.x + n * p.z, p.y, c * p.z - n * p.x); }', vsN: 'if (aQ.w != 0.) objectNormal = fan(objectNormal, aQ.w);', vs: 'if (aQ.w != 0.) transformed = fan(position - aQ.xyz, aQ.w) + aQ.xyz;', fsHead: 'uniform vec4 uA; uniform vec3 uC;',
  fs: `float kf = vP.w; vec3 crm = ${lin(CREAM)}; if (kf > .5 && kf < 2.5 || kf > 4.5) diffuseColor.rgb *= uC;
    if (kf > 1.5 && kf < 2.5) { float py = fwidth(vO.y) + .001, r = length(vO.xz); float s = smoothstep(.05 + py, .05 - py, abs(vO.y - .30)) * step(.5, r); s = max(s, smoothstep(.08 + py, .08 - py, vO.y)); diffuseColor.rgb = mix(diffuseColor.rgb, crm, s); }
    if (kf > 4.5) { vec2 q = vec2(vO.x / .36, (vO.y - .79) / .27); float d = pow(pow(abs(q.x), 2.8) + pow(abs(q.y), 2.8), 1. / 2.8), px = fwidth(d); diffuseColor.rgb = mix(diffuseColor.rgb, crm, smoothstep(.83 - px, .83 + px, d)); }`,
  fsN: 'if (vP.w > .5 && vP.w < 2.5 || vP.w > 4.5) totalEmissiveRadiance += diffuseColor.rgb * .12; totalEmissiveRadiance += (diffuseColor.rgb * .5 + .25) * uA.y;' }));
// 夾子：原點在頂端（繩子接的地方），三根爪子往下。uA.x：開多大（0 併攏～1 全開）。aQ：x 是這根爪子朝哪個方向、w = 1
const HR = 0.12, HY = -0.17;
const clawGeo = () => once('claw', () => {
  const p = new Parts(), st = { m: 0.65, r: 0.22, e: 0.12 }; p.add(G.lathe([[0.04, 0.02], [0.07, 0], [0.16, -0.05], [0.19, -0.12]], 16), null, '#ffffff', { r: 0.2, w: 1 }).add(G.lathe([[0.19, -0.12], [0.2, -0.16], [0.19, -0.21], [0.1, -0.25], [0.001, -0.25]], 16), null, CREAM, { r: 0.3 }).add(G.tor(0.045, 0.02, 6, 12), mx(0, 0.04, 0), '#cfd8e2', st);
  for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU + PI / 3, m = mx(0, 0, 0, 0, a), q = [a, 0, 0, 1]; p.add(tube([[0, HY, HR], [0, HY - 0.06, HR + 0.16], [0, HY - 0.2, HR + 0.21], [0, HY - 0.36, HR + 0.12], [0, HY - 0.46, HR - 0.04]], 0.05, 8, 6), m, '#eef3f9', { ...st, q }).add(G.ball(0.066, 7, 5), m.clone().multiply(mx(0, HY - 0.05, HR + 0.14)), '#ffffff', { r: 0.25, w: 1, q }).add(G.ball(0.07, 8, 6), m.clone().multiply(mx(0, HY - 0.46, HR - 0.05)), '#ffffff', { r: 0.3, w: 1, q }); }
  return p.done();
});
const clawMat = () => borrow('claw', u => solid('claw', { u, rim: 1.4, vsHead: 'uniform vec4 uA; vec3 bend(vec3 p, float a){ vec3 d = vec3(sin(a), 0., cos(a)); float q = dot(p, d), t = uA.x * .95 - .12, c = cos(t), s = sin(t), y = p.y; vec3 e = p - d * q - vec3(0., y, 0.); return e + d * (q * c - y * s) + vec3(0., q * s + y * c, 0.); }', // 繞著根部的軸往外張開
  vsN: 'if (aQ.w > .5) objectNormal = bend(objectNormal, aQ.x);', vs: `if (aQ.w > .5) { vec3 hg = vec3(sin(aQ.x) * ${HR}, ${HY}, cos(aQ.x) * ${HR}); transformed = bend(position - hg, aQ.x) + hg; }`, fsHead: 'uniform vec3 uC; uniform vec4 uA;', fs: 'if (vP.w > .5) diffuseColor.rgb *= uC;', fsN: 'totalEmissiveRadiance += diffuseColor.rgb * .3 * uA.y * (.6 + .4 * sin(uTime * 13.));' }));
// 一台座艙：g 放進場景就好（位置自己算）。毛孩掛在 body 底下、坐在 seat。算完之後 tip 是夾子頂端、top 是繩子上端（給 Lines 用），prize(k) 告訴你吊著的獎品要畫在哪
export class Pod {
  constructor(color = '#ff4d4d') {
    this.g = new T.Group(); this.lean = new T.Group(); this.body = new T.Group(); this.seat = new T.Vector3(0, 0.36, -0.1); this.pm = podMat(); this.cm = clawMat(); this.mesh = hard(podGeo(), this.pm); this.claw = hard(clawGeo(), this.cm); this.claw.scale.setScalar(CS); this.claw.castShadow = this.mesh.castShadow = false; this.body.add(this.mesh); this.lean.add(this.body); this.g.add(this.lean, this.claw); this.pm.userData.u.uC.value.set(color); this.cm.userData.u.uC.value.set(color); this.pm.userData.u.uA.value.set(0, 0, 0, 0);
    this.ph = (Pod.n = ((Pod.n || 0) + 0.618) % 1) * 20; this.top = new T.Vector3(); this.tip = new T.Vector3(); this.fl = this.spin = this.rx = this.rz = this.wx = this.wz = this.sx = this.sz = this.ux = this.uz = this.pvx = this.pvz = 0; this.y = FLY; this.L = 0.3; this.op = 0.3; this.last = ''; this.first = true;
  }
  bump(nx, nz, f = 1) { this.wx += nz * 5 * f; this.wz -= nx * 5 * f; this.ux += nx * 3 * f; this.uz += nz * 3 * f; this.fl = 0.8; } // 被撞：整台歪一下
  // s：{ x, z, vx, vz, yaw, cp 夾子階段 ''｜'down'｜'grab'｜'up', u 這個階段走了多少 0～1, hold 吊著第幾種獎品（−1 沒有）, aim 正下方夾得到第幾種（−1 沒有） }
  update(dt, t, s) {
    const h = Math.min(dt, 0.04), ax = dt > 0 ? clamp((s.vx - this.pvx) / dt, -40, 40) : 0, az = dt > 0 ? clamp((s.vz - this.pvz) / dt, -40, 40) : 0, tt = t + this.ph, has = s.hold >= 0, still = s.cp === 'down' || s.cp === 'grab'; this.pvx = s.vx; this.pvz = s.vz;
    const rest = has ? 0.16 : 0.1, lock = !s.cp && !has && s.aim >= 0; if (!s.cp) this.un = s.aim >= 0 ? s.aim : -1; const want = has ? Math.max(FLY, TALL[s.hold] * HELD[s.hold] + 0.36 * CS + rest + 0.2) : FLY; this.y = this.first ? want : damp(this.y, want, 7, dt); this.first = false; const y = this.y + 0.045 * Math.sin(tt * 2.3) * (still ? 0.3 : 1);
    this.wx += ((s.vz * 0.045 - this.rx) * 130 - this.wx * 11) * h; this.wz += ((-s.vx * 0.045 - this.rz) * 130 - this.wz * 11) * h; this.rx += this.wx * h; this.rz += this.wz * h; this.g.position.set(s.x, y, s.z); this.lean.rotation.set(this.rx + 0.015 * Math.sin(tt * 1.7), 0, this.rz + 0.015 * Math.cos(tt * 1.3)); this.body.rotation.y = s.yaw;
    this.spin = (this.spin + dt * (15 + 3 * Math.hypot(s.vx, s.vz))) % TAU; this.fl = Math.max(0, this.fl - dt * 5); this.pm.userData.u.uA.value.set(this.spin, this.fl, 0, 0);
    // 夾子：下降（張開）→ 合起來 → 晃著升回來
    const full = Math.min(y - 0.12 - LEN - 0.02, this.un >= 0 ? y - 0.12 - TALL[this.un] - 0.24 * CS : 9), /* 夾子頂到獎品就停 */ u = sat(s.u || 0); let L = rest, op = has ? [0.12, 0.2, 0.42, 0.75, 0.5][s.hold] : lock ? 0.85 : 0.3; /* 對準了：爪子先張開 */ if (s.cp === 'down') { L = lerp(this.L0 ?? rest, full, u * u * (3 - 2 * u)); op = lerp(0.6, 1, sat(u * 3)); } else if (s.cp === 'grab') { L = full; op = lerp(1, has ? op : 0, sat(u * 2.2)); } else if (s.cp === 'up') { L = lerp(full, rest, u * u * (3 - 2 * u)); if (!has) op = 0; }
    if (s.cp !== this.last) { if (s.cp === 'down') this.L0 = this.L; if (s.cp === 'up' || (s.cp === '' && this.last === 'up')) { const k = has ? 1.3 : 2.6, a = tt * 7; this.ux += Math.cos(a) * k; this.uz += Math.sin(a) * k * 0.6; } this.last = s.cp; } // 升上來的時候晃兩下
    this.L = s.cp ? L : damp(this.L, L, 12, dt); this.op = s.cp ? op : damp(this.op, op, 14, dt);
    const kk = has ? 34 : 60, cc = still ? 16 : has ? 2.2 : 3.4; this.ux += (-kk * this.sx - cc * this.ux - ax * 0.55) * h; this.uz += (-kk * this.sz - cc * this.uz - az * 0.55) * h; this.sx = clamp(this.sx + this.ux * h, -0.55, 0.55); this.sz = clamp(this.sz + this.uz * h, -0.55, 0.55);
    const w = still ? 1 - smooth(0, 0.6, s.cp === 'grab' ? 1 : u) : 1, dx = this.sx * w, dz = this.sz * w; this.dx = dx; this.dz = dz; this.claw.position.set(dx, -0.12 - this.L, dz); this.claw.rotation.set(-dz * 0.9, 0, dx * 0.9); this.lk = damp(this.lk || 0, lock ? 1 : 0, 18, dt); this.cm.userData.u.uA.value.set(this.op, this.lk, 0, 0);
    this.top.set(s.x, y - 0.1, s.z); this.tip.set(s.x + dx, y - 0.12 - this.L + 0.05, s.z + dz);
  }
  prize(k, o) { const H = TALL[k] * HELD[k], y = Math.max(0, this.tip.y - 0.36 * CS - H); o.y = y; o.x = this.tip.x + this.dx * 0.8; o.z = this.tip.z + this.dz * 0.8; o.rx = -this.dz * 1.3; o.rz = this.dx * 1.3; o.s = HELD[k]; return o; }
  dispose() { this.g.parent?.remove(this.g); giveBack(this.pm); giveBack(this.cm); this.pm = this.cm = null; }
}
const HELD = [1, 0.95, 0.88, 0.76, 0.78]; // 吊著的時候畫小一點點，才不會拖地

// ═════════ 繩子與垂直光束 ═════════
// 繩子從座艙到夾子；光束從夾子垂到地上的瞄準圈，玩家靠它對位置；吊著獎品時，地上一條往出口流動的光帶（貼地，永遠不會蓋到人）
export class Lines {
  constructor(n = 8) {
    const cyl = () => new T.CylinderGeometry(1, 1, 1, 8, 1, true).translate(0, 0.5, 0); this.g = new T.Group(); this.n = n; this.a = new T.InstancedMesh(cyl(), once('rope', () => toy({ key: 'cr-rope', roughness: 0.4, vertexColors: false, color: '#59658c' })), n); this.a.castShadow = true;
    const b = new T.InstancedBufferGeometry(), q = cyl(); b.index = q.index; b.attributes = q.attributes; for (const [k, m] of [['iA', 3], ['iC', 3]]) b.setAttribute(k, new T.InstancedBufferAttribute(new Float32Array(n * m), m).setUsage(T.DynamicDrawUsage)); b.instanceCount = 0;
    this.b = new T.Mesh(b, once('beam', () => glass('float d = smoothstep(.18, .3, abs(fract(vH * 3.2 + uTime * 1.6) - .5)); float a = d * smoothstep(0., .12, vH); gl_FragColor = vec4(mix(vC, vec3(1.), .35) * a, a * .9);', { head: 'varying vec3 vC; varying float vH;', vsHead: 'attribute vec3 iA, iC;', vs: 'vC = iC; vH = p.y * iA.z; p = vec3(iA.x + p.x * .036, p.y * iA.z, iA.y + p.z * .036);' }))); this.b.renderOrder = 4; const c = new T.InstancedBufferGeometry(), w = new T.PlaneGeometry(1, 1).rotateX(-PI / 2).translate(0, 0, 0.5); c.index = w.index; c.attributes = w.attributes; for (const [k, m] of [['iA', 4], ['iC', 3]]) c.setAttribute(k, new T.InstancedBufferAttribute(new Float32Array(n * m), m).setUsage(T.DynamicDrawUsage)); c.instanceCount = 0;
    this.c = new T.Mesh(c, once('trail', () => glass('float w = vD.x, l = vD.y, s = fract((l + abs(w) * .75) / .62 - uTime * 2.2), px = fwidth(l) / .62 + .02; float a = smoothstep(.42 - px, .42 + px, s) * smoothstep(1., 1. - px, s) * smoothstep(.36, .32, abs(w)) * smoothstep(0., .25, l) * smoothstep(0., .15, vD.z - l) * .85; gl_FragColor = vec4(mix(vC, vec3(1.), .45) * a, a);', { m: DECAL, head: 'varying vec3 vC, vD;', vsHead: 'attribute vec4 iA; attribute vec3 iC;', vs: 'vec2 d = vec2(iA.z - iA.x, -iA.y); float L = max(length(d), .001), len = max(L - iA.w - 1.0, 0.); d /= L; vC = iC; vD = vec3(p.x * .8, p.z * len, len); vec2 q = iA.xy + d * (1.0 + vD.y) + vec2(d.y, -d.x) * vD.x; p = vec3(q.x, .045, q.y);' }))); this.c.renderOrder = 2; for (const m of [this.a, this.b, this.c]) { m.frustumCulled = false; this.g.add(m); }
  }
  begin() { this.k = this.kc = 0; }
  put(top, tip, x, z, color, to = null) { /* to：吊著獎品時要去的出口（x） */ const i = this.k++; if (i >= this.n) return; V1.subVectors(tip, top); const l = V1.length() || 0.001; Q1.setFromUnitVectors(UP, V1.divideScalar(l)); this.a.setMatrixAt(i, M1.compose(top, Q1, S1.set(0.05, l, 0.05))); const g = this.b.geometry.attributes; g.iA.setXYZ(i, x, z, Math.max(0.01, tip.y - 0.25 * CS)); C1.set(color); g.iC.setXYZ(i, C1.r, C1.g, C1.b); if (to != null) { const c = this.c.geometry.attributes, j = this.kc++; c.iA.setXYZW(j, x, z, to, HOLE + RIM); c.iC.setXYZ(j, C1.r, C1.g, C1.b); } }
  end() { this.c.geometry.instanceCount = this.kc; this.c.geometry.attributes.iA.needsUpdate = this.c.geometry.attributes.iC.needsUpdate = true; this.a.count = this.b.geometry.instanceCount = Math.min(this.k, this.n); this.a.instanceMatrix.needsUpdate = true; this.b.geometry.attributes.iA.needsUpdate = this.b.geometry.attributes.iC.needsUpdate = true; }
  dispose() { this.g.parent?.remove(this.g); this.a.geometry.dispose(); this.a.dispose(); this.b.geometry.dispose(); this.c.geometry.dispose(); }
}

// ═════════ 瞄準圈 ═════════
// 貼地的粗圈＋四個刻度，中間挖空（獎品要看得到）。畫的時候把深度往鏡頭拉近 1.7：蓋得過獎品，但蓋不過在上空的座艙；吊著獎品時不拉近，獎品才不會被自己的圈蓋住；被擋住的部分另外用淡淡的一層補上，任何時候都找得到自己的圈。
// lock 0～1：正下方有夾得到的獎品（變粗變亮、四個刻度變成往內夾的箭頭，圈撐大到圍住獎品）｜hold 0～1：吊著獎品（箭頭指向出口）
const RINGF = `vec2 q = vUv * 2.6 - 1.3; float r = length(q), px = fwidth(r) + .001, lk = vS.x, hd = vS.y, pl = .5 + .5 * sin(uTime * 13.);
  float d = abs(r - .74) - mix(.06, .085, lk) + hd * .015; vec2 m = max(abs(q.x), abs(q.y)) * vec2(1., 0.) + min(abs(q.x), abs(q.y)) * vec2(0., 1.);
  float tk = max(m.y - .05, abs(m.x - .74) - .17), tp = .84 + .06 * pl, tr = max(m.y * .86 - (m.x - tp) * .72, m.x - tp - .24); d = min(d, mix(mix(tk, tr, step(.4, lk)), 9., step(.5, hd)));
  vec2 e = vec2(dot(q, vD), dot(q, vec2(-vD.y, vD.x))); float ao = .88 + .06 * sin(uTime * 8.), ar = max(abs(e.y) * .8 + (e.x - ao - .3) * .75, ao - e.x); d = min(d, mix(9., ar, step(.5, hd)));
  float o = smoothstep(px, -px, d - .058), c = smoothstep(px, -px, d - .024), k = smoothstep(px, -px, d); vec3 col = mix(${lin('#141c40')}, ${lin('#fffdf5')}, c); col = mix(col, vC * (1. + .25 * lk * pl), k); float a = o * .96;`;
const ringMat = ghost => once('ring' + ghost, () => glass(RINGF + `a *= vS.z ${ghost ? '* .30' : ''}; gl_FragColor = vec4(col * a, a);`, { m: ghost ? { depthTest: false } : {}, head: 'varying vec3 vC, vS; varying vec2 vD;', vsHead: 'attribute vec4 iP; attribute vec3 iC, iS;', vs: 'vC = iC; vS = iS; vD = length(vec2(iP.w - iP.x, iP.y)) > .01 ? normalize(vec2(iP.w - iP.x, iP.y)) : vec2(0., 1.); p = vec3(iP.x + p.x * iP.z, .05, iP.y + p.z * iP.z);', view: ghost ? '' : 'mv.xyz *= 1. - 1.7 * (1. - iS.y) / length((modelViewMatrix * vec4(iP.x, 0., iP.y, 1.)).xyz);' }));
export class Aims {
  constructor(n = 8) {
    this.g = new T.Group(); this.n = n; this.L = Array.from({ length: n }, () => ({ lock: 0, hold: 0, pop: 0 })); const b = (this.geo = new T.InstancedBufferGeometry()), q = new T.PlaneGeometry(2.6, 2.6).rotateX(-PI / 2); b.index = q.index; b.attributes = q.attributes; for (const [k, m] of [['iP', 4], ['iC', 3], ['iS', 3]]) b.setAttribute(k, new T.InstancedBufferAttribute(new Float32Array(n * m), m).setUsage(T.DynamicDrawUsage)); b.instanceCount = 0;
    for (const gh of [true, false]) { const m = new T.Mesh(b, ringMat(gh)); m.frustumCulled = false; m.renderOrder = gh ? 8 : 3; this.g.add(m); }
  }
  begin() { this.k = 0; }
  put(dt, x, z, color, lock, hold, down = 0, to = 0, fit = 1) { /* to：吊著獎品時箭頭指向哪個出口（x）；fit：圈要多大（圍住鎖定的獎品） */ const i = this.k++; if (i >= this.n) return; const l = this.L[i], g = this.geo.attributes; if (lock && l.lock < 0.05) l.pop = 1; l.pop = Math.max(0, l.pop - dt * 5); l.lock = damp(l.lock, lock ? 1 : 0, 22, dt); l.hold = damp(l.hold, hold ? 1 : 0, 16, dt); l.fit = damp(l.fit || fit, fit, 14, dt); g.iP.setXYZW(i, x, z, l.fit + 0.22 * l.pop - 0.14 * down, to); C1.set(color); g.iC.setXYZ(i, C1.r, C1.g, C1.b); g.iS.setXYZ(i, l.lock, l.hold, 1); }
  end() { this.geo.instanceCount = Math.min(this.k, this.n); for (const k of ['iP', 'iC', 'iS']) this.geo.attributes[k].needsUpdate = true; }
  dispose() { this.g.parent?.remove(this.g); this.geo.dispose(); }
}

// ═════════ 機台 ═════════
const HOLE = 1.25, RIM = 0.82; // 出口半徑、外圈的寬度
// 地板：灰藍色的軟墊格子（當背景就好，獎品才跳得出來）。旗標 w：1 地板、2 出口的圓邊（往內跑的箭頭）、3 燈泡
const machMat = () => borrow('mach', u => solid('mach', { u, rim: 1.1, fsHead: 'uniform vec4 uA;', // uA：x 最後衝刺（金色）、y 有獎品掉進去（燈泡閃）、z w 第一個／第二個出口的圓邊閃
  fs: `if (vP.w > .5 && vP.w < 1.5) { vec2 q = vO.xz / 1.5, id = floor(q), f = abs(fract(q) - .5); float k = mod(id.x + id.y, 2.), e = max(f.x, f.y), px = fwidth(e); vec3 c = mix(${lin('#737b99')}, ${lin('#7f87a4')}, k); c *= 1. - .16 * smoothstep(.455, .5, e); c *= 1. + .05 * smoothstep(.5, .1, length(f)); float r = length(vec2(abs(vO.x) - vQ.x, vO.z)); c = mix(c, ${lin('#4d5578')}, .55 * smoothstep(2.9, 1.9, r)); diffuseColor.rgb = c; }
    if (vP.w > 1.5 && vP.w < 2.5) { vec2 h = vec2(vO.x - vQ.x, vO.z); float a = atan(h.x, h.y) / 6.28318 * 16., r = length(h), t = (r - 1.25) / .8, w = abs(fract(a) - .5) * 2.; float s = fract(t * 1.5 + w * .42 + uTime * 1.3), px = fwidth(a) * 1.2 + .03; float ch = smoothstep(.45 - px, .45 + px, s) * smoothstep(1., 1. - px, s); diffuseColor.rgb = mix(mix(${lin('#ff5f9e')}, ${lin('#ff9d00')}, uA.x), mix(${lin('#fff6d8')}, ${lin('#fff2a0')}, uA.x), ch); }`,
  fsN: 'if (vP.w > 1.5 && vP.w < 2.5) totalEmissiveRadiance += diffuseColor.rgb * (.3 + /* 閃光留一點就好，不要洗掉旁邊的人 */ .4 * (vQ.x > .01 ? uA.w : uA.z) - .1 * uA.x); if (vP.w > 2.5) { float on = step(.5, fract(vQ.w * .3333 - uTime * mix(1.1, 2.4, uA.x))); totalEmissiveRadiance += mix(diffuseColor.rgb, vec3(1., .72, .12), uA.x) * (.35 + 1.5 * on + 1.2 * uA.y); }' }));
const machGeo = (hw, hd, holes) => once(`mach-${hw}-${hd}-${holes}`, () => {
  const p = new Parts(), X = hw + 0.42, Z = hd + 0.42, TOP = (3.45 * hd) / 4.8, LOW = 0.8, blue = '#5aa9f2', pink = '#ff8fbd', mint = '#74dcc4', lem = '#ffd86b';
  p.add(new T.PlaneGeometry(2 * X, 2 * Z).rotateX(-PI / 2), null, '#ffffff', { r: 0.82, w: 1, q: [Math.abs(holes[0]), 0, 0, 0] });
  for (const hx of holes) p.add(new T.LatheGeometry([[HOLE + RIM, 0], [HOLE + RIM - 0.05, 0.06], [HOLE + RIM * 0.6, 0.17], [HOLE + 0.12, 0.2], [HOLE, 0.1], [HOLE - 0.04, -0.05]].map(q => new T.Vector2(...q)), 48), mx(hx, 0, 0), '#ffffff', { r: 0.35, w: 2, q: [hx, 0, 0, 0] });
  // 四周的軟墊：北邊和兩側高一點，南邊很矮
  const pad = (x, z, w, d, h, c) => p.add(G.box(w - 0.04, h, d, 0.14, 1), mx(x, h / 2 - 0.02, z), c, { r: 0.45 }), nx = Math.round((2 * X) / 1.7), nz = Math.round((2 * Z) / 1.7), bx = (2 * X) / nx, bz = (2 * Z) / nz, cs = [CREAM, pink, CREAM, blue, CREAM, mint, CREAM, lem];
  for (let i = 0; i < nx; i++) { pad(-X + (i + 0.5) * bx, -Z - 0.16, bx, 0.46, 0.62, cs[i % 8]); pad(-X + (i + 0.5) * bx, Z + 0.16, bx, 0.42, 0.3, cs[(i + 3) % 8]); } for (let i = 0; i < nz; i++) for (const s of [-1, 1]) pad(s * (X + 0.16), -Z + (i + 0.5) * bz, 0.42, bz, lerp(0.62, 0.32, i / (nz - 1)), cs[(i + (s > 0 ? 2 : 5)) % 8]);
  // 柱子、橫樑（側邊的框跟玻璃畫在一起，看 paneGeo）
  const x0 = X + 0.2, z0 = -Z - 0.2, z1 = Z + 0.2; for (const s of [-1, 1]) {
    p.add(G.lathe([[0.001, 0], [0.46, 0], [0.46, 0.3], [0.32, 0.44], [0.27, 0.6], [0.27, TOP - 0.2], [0.36, TOP]], 22), mx(s * x0, 0, z0), CREAM, { r: 0.3 }); for (const [y, c] of [[0.3, pink], [0.52, blue], [0.74, mint]]) p.add(G.cyl(0.285, 0.285, 0.34, 20, true), mx(s * x0, y * TOP, z0), c, { r: 0.25 });
    p.add(G.lathe([[0.001, 0], [0.36, 0], [0.36, 0.24], [0.24, 0.36], [0.2, LOW], [0.26, LOW + 0.06], [0.001, LOW + 0.1]], 18), mx(s * x0, 0, z1), CREAM, { r: 0.3 }).add(G.ball(0.23, 16, 12), mx(s * x0, LOW + 0.24, z1), '#ffe6a6', { r: 0.2, w: 3, q: [0, 0, 0, s > 0 ? 1 : 2] });
  }
  p.add(G.box(2 * x0 + 1.1, 0.78, 0.62, 0.24, 2), mx(0, TOP + 0.28, z0), blue, { r: 0.25 }).add(G.cap(0.09, 2 * x0 + 0.5, 4, 10), mx(0, TOP + 0.72, z0 + 0.1, 0, 0, PI / 2), CREAM, { r: 0.3 }).add(G.cap(0.09, 2 * x0 + 0.5, 4, 10), mx(0, TOP - 0.16, z0 + 0.1, 0, 0, PI / 2), CREAM, { r: 0.3 });
  const nb = Math.round((2 * x0) / 0.62); for (let i = 0; i <= nb; i++) { const x = lerp(-x0, x0, i / nb); if (Math.abs(x) > 1.75) p.add(G.ball(0.125, 7, 5), mx(x, TOP + 0.28, z0 + 0.33), '#ffe6a6', { r: 0.2, w: 3, q: [0, 0, 0, i] }); }
  // 招牌：大圓牌上一顆星星，兩邊各一隻彎彎的爪子（不寫字）
  p.add(G.cyl(1.25, 1.25, 0.3, 36), mx(0, TOP + 0.36, z0 + 0.22, PI / 2, 0, 0, 1.15, 1, 0.8), pink, { r: 0.25 }).add(G.tor(1.25, 0.12, 5, 30), mx(0, TOP + 0.36, z0 + 0.36, 0, 0, 0, 1.15, 0.8, 1), CREAM, { r: 0.3 }).add(star(0.56, 0.12, 0.07), mx(0, TOP + 0.32, z0 + 0.4), '#ffd23f', { r: 0.25, e: 0.3 });
  for (const s of [-1, 1]) p.add(tube([[s * 0.55, TOP + 0.85, z0 + 0.46], [s * 0.95, TOP + 0.62, z0 + 0.46], [s * 0.98, TOP + 0.2, z0 + 0.46], [s * 0.62, TOP - 0.14, z0 + 0.46]], 0.085, 14, 9), null, CREAM, { r: 0.25 });
  return p.done();
});
// 玻璃：很淡的藍，幾道斜斜的反光慢慢滑過去。兩側的玻璃從後面的柱子彎下來，再平平地拉到前面，上緣一條半透明的淡色框（uv.x < −5 的是框）
const paneGeo = (hw, hd) => once(`pane-${hw}-${hd}`, () => {
  const X = hw + 0.62, Z = hd + 0.62, H = (3.4 * hd) / 4.8, LOW = 1.0, N = 22, pos = [], uv = [], tri = (...v) => { for (const [x, y, z, u, w] of v) { pos.push(x, y, z); uv.push(u, w); } }, quad = (a, b, c, d) => tri(a, b, c, a, c, d);
  quad([-X, 0.5, -Z, 0, 0], [X, 0.5, -Z, 2 * X, 0], [X, H, -Z, 2 * X, 4], [-X, H, -Z, 0, 4]); const top = u => LOW + (H - 0.2 - LOW) * (1 - smooth(0, 0.42, u)), l = [];
  for (const s of [-1, 1]) { for (let i = 0; i < N; i++) { const a = i / N, b = (i + 1) / N, za = lerp(-Z, Z, a), zb = lerp(-Z, Z, b), c = 2 * Z; quad([s * X, 0.35, za, a * c, 0], [s * X, 0.35, zb, b * c, 0], [s * X, top(b), zb, b * c, top(b)], [s * X, top(a), za, a * c, top(a)]); } const P = []; for (let i = 0; i <= 12; i++) P.push([s * X, top(i / 12), lerp(-Z, Z, i / 12)]); l.push(tube(P, 0.075, 30, 6).toNonIndexed()); }
  for (const g of l) { const q = g.attributes.position; for (let i = 0; i < q.count; i++) { pos.push(q.getX(i), q.getY(i), q.getZ(i)); uv.push(-9, 0); } }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(pos.map(() => 0), 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); return g;
});
const paneMat = () => once('paneM', () => glass('if (vUv.x < -5.) { gl_FragColor = vec4(vec3(.86, .95, 1.) * .42, .42); return; } float s = vUv.x * .8 + vUv.y * .55 - uTime * .12, f = fract(s * .16); float b = smoothstep(.0, .02, f) * smoothstep(.17, .15, f) + .7 * smoothstep(.21, .23, f) * smoothstep(.29, .27, f); float a = .06 + .13 * b; gl_FragColor = vec4(vec3(.80, .93, 1.) * a, a * .75);', { m: { side: T.DoubleSide } }));
// 出口：一片貼地的圓，在著色器裡算「往下看進一個圓筒」的樣子（地面底下還是樂園的地，不能真的挖洞）
const pitMat = () => once('pitM', () => glass(`vec3 d = normalize(vW - cameraPosition); vec2 o = vO.xz; float A = dot(d.xz, d.xz), B = dot(o, d.xz), C = dot(o, o) - ${(HOLE * HOLE).toFixed(3)}; float t = (-B + sqrt(max(B * B - A * C, 0.))) / max(A, 1e-4), dep = -d.y * t; vec2 h = o + d.xz * t; float an = atan(h.x, h.y);
    vec3 gl = mix(vec3(1.5, .35, 1.0), vec3(2.2, 1.0, .08), uA.x); float bands = smoothstep(.55, .62, fract(dep * 1.5 - uTime * 1.5)) * smoothstep(1., .93, fract(dep * 1.5 - uTime * 1.5)); vec3 c = mix(${lin('#6a3fc4')}, ${lin('#1a1050')}, smoothstep(0., 2.2, dep)); c += gl * bands * exp(-dep * .7) * .8; c *= .92 + .08 * sin(an * 12.); c += gl * .5 * exp(-dep * 5.) + vec3(.7, .55, .25) * uA.y * exp(-dep * .8); gl_FragColor = vec4(c, 1.);`, { m: { transparent: false, depthWrite: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }, head: 'varying vec3 vW;', vs: 'vW = (modelMatrix * vec4(p, 1.)).xyz;' }));
export class Machine {
  constructor({ hw = 8, hd = 4.8, holes = [0] } = {}) {
    this.g = new T.Group(); this.pm = machMat(); this.m = hard(machGeo(hw, hd, holes), this.pm); this.m.castShadow = false; /* 機台不投影：上面的橫樑會在觀眾身上劃一條黑線 */ this.pane = veil(paneGeo(hw, hd), paneMat(), 10); this.g.add(this.m, this.pane);
    this.H = holes.map(x => { // 每個出口：洞、往上的光（上空不要放東西：會蓋住飛在出口北邊的人）
      const pit = veil(once('pitG', () => new T.CircleGeometry(HOLE, 48).rotateX(-PI / 2)), pitMat(), 0); pit.position.set(x, 0.02, 0);
      const ray = veil(once('rayG', () => new T.CylinderGeometry(HOLE * 1.12, HOLE * 0.98, 2.2, 40, 1, true).translate(0, 1.1, 0)), once('rayM', () => glass('float a = pow(1. - saturate(vUv.y), 2.) * (.20 + .06 * sin(vUv.x * 6.28318 * 10. + uTime * 1.5) + .12 * uA.y); vec3 c = mix(vec3(1., .55, .9), vec3(1.3, .8, .15), uA.x); gl_FragColor = vec4(c * a, a * .2);', { m: { side: T.DoubleSide } })), 5); ray.position.x = x;
      this.g.add(pit, ray); return { x, pit, ray, fl: 0 }; }); this.go = 0;
  }
  flash(i = 0) { if (this.H[i]) this.H[i].fl = 1; } // 第 i 個出口有獎品掉進去
  update(dt, t, { fin = false } = NONE) {
    this.go = damp(this.go, fin ? 1 : 0, 5, dt); const L = this.H; L.forEach((h, i) => {
      h.fl = Math.max(0, h.fl - dt * 2.4); for (const o of [h.pit, h.ray]) o.userData.A.set(this.go, h.fl, 0, 0);
    }); this.pm.userData.u.uA.value.set(this.go, Math.max(...L.map(h => h.fl)), L[0].fl, L[1]?.fl || 0);
  }
  dispose() { this.g.parent?.remove(this.g); giveBack(this.pm); this.pm = null; }
}

// 把所有材質先編好，第一次出現時才不會卡一下
export function warmCrane(stage) {
  const g = new T.Group(), m = new Machine({ hw: 8, hd: 4.8 }), pod = new Pod('#ffffff'), pz = new Prizes(4), ln = new Lines(1), am = new Aims(1), all = [m, pod, pz, ln, am]; m.update(0.016, 1); pod.update(0.016, 1, { x: 0, z: 0, vx: 0, vz: 0, yaw: 0, cp: '', u: 0, hold: -1, aim: -1 });
  pz.begin(); for (let k = 0; k < 5; k++) pz.put(k, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1); pz.end(); ln.begin(); ln.put(pod.top, pod.tip, 3, 3, '#ffffff', 0); ln.end(); am.begin(); am.put(0.016, 0, 0, '#ffffff', 1, 0); am.end(); for (const o of all) g.add(o.g);
  const rt = stage.r.getRenderTarget(); stage.scene.add(g); stage.r.setRenderTarget(stage.pipe.main || null); stage.r.compile(stage.scene, stage.dir.cam); stage.r.setRenderTarget(rt); stage.scene.remove(g); for (const o of all) o.dispose();
}
