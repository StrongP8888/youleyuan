// 麻糬碰碰（もちもち合体）的 3D 美術：大木臼（Usu）、七級麻糬（Mochis）、地上的圈圈與虛線（Decals）、特效（Fx）。
// 規則檔（games/mochi.js）不能直接 import 這個檔，一律從 view(V) 的 V.MC 拿。
// 做法：
// ・每一級一個 InstancedMesh（身體、配料、臉全部併在一起）。軟軟的變形（拉長、壓扁、歪、呼吸）全部算進每一顆的矩陣，所以影子也會跟著變形。
// ・臉有三組眼睛（張開、瞇眼笑、用力閉），存在同一個幾何裡，不用的那兩組在頂點著色器裡縮成一點。
// ・地上的所有圖案（掉落的影子、誰碰過的色圈、連到另一顆的虛線、合體的光圈、鏡餅的光芒）是同一個 InstancedMesh，一次畫完。
import { T, SHARED } from './stage.js';
import { toy, G, mx, NOISE } from './geo.js';
import { TAU, sat, clamp, lerp, smooth, back, damp, rng32 } from './util.js';

const PI = Math.PI, C1 = new T.Color(), V1 = new T.Vector3(), V2 = new T.Vector3(), Q1 = new T.Quaternion(), M1 = new T.Matrix4(), S1 = new T.Vector3(), E1 = new T.Euler(), NONE = {}, Z = new T.Vector3(0, 0, 1);
const RAD = [0, 0.34, 0.45, 0.57, 0.71, 0.87, 1.04, 1.25], MAXN = 48, INK = '#3a2230';
export const TINT = ['#ffffff', '#fffaf0', '#ffb7cf', '#a9cf6c', '#dc9a3a', '#f4708c', '#c9761e', '#ffc61a']; // 每一級的代表色（特效用）
const lin = hex => { C1.set(hex); return `vec3(${C1.r.toFixed(4)}, ${C1.g.toFixed(4)}, ${C1.b.toFixed(4)})`; };
const bag = new Map(), once = (k, fn) => { if (!bag.has(k)) { const o = fn(); (o.userData ||= {}).shared = true; bag.set(k, o); } return bag.get(k); }; // 共用資源：第一次用到才建，之後一直留著（標上 shared，清場景時不會誤刪）
class Prop { constructor() { this.g = new T.Group(); } update() {} dispose() { this.g.parent?.remove(this.g); } }

// 零件合併：aP＝粗糙度、自發光、撒粉多少、旗標；aC＝臉的中心與哪一組（0 一直都在）
class Parts {
  constructor() { this.l = []; }
  add(geo, m, c, p = NONE) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone(); for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    g.computeBoundingBox(); const y0 = g.boundingBox.min.y, h = g.boundingBox.max.y - y0 || 1, q = g.attributes.position, n = q.count, a = new Float32Array(n * 3), b = new Float32Array(n * 4), d = new Float32Array(n * 4); const top = p.top ? new T.Color(p.top) : null; C1.set(c);
    for (let i = 0; i < n; i++) { const t = (q.getY(i) - y0) / h, k = p.ao ? lerp(1 - p.ao, 1, smooth(0, 0.6, t)) : 1; for (let j = 0; j < 3; j++) { const e = 'rgb'[j]; a[i * 3 + j] = (top ? lerp(C1[e], top[e], t) : C1[e]) * k; } b.set([p.r ?? 0.55, p.e ?? 0, p.f ?? 0, p.w ?? 0], i * 4); d.set([p.c?.x ?? 0, p.c?.y ?? 0, p.c?.z ?? 0, p.s ?? 0], i * 4); }
    g.setAttribute('color', new T.BufferAttribute(a, 3)); g.setAttribute('aP', new T.BufferAttribute(b, 4)); g.setAttribute('aC', new T.BufferAttribute(d, 4)); if (m) g.applyMatrix4(m); this.l.push(g); return this;
  }
  done() { const g = T.mergeGeometries(this.l, false); g.computeBoundingSphere(); return g; }
}
// 參數曲面：u 方向首尾相接
function surf(nu, nv, fn) {
  const p = [], id = []; for (let j = 0; j <= nv; j++) for (let i = 0; i < nu; i++) { fn(i / nu, j / nv, V1); p.push(V1.x, V1.y, V1.z); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * nu + i, b = j * nu + ((i + 1) % nu), c = a + nu, d = b + nu; id.push(a, b, c, b, d, c); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setIndex(id); g.computeVertexNormals(); return g;
}
const glass = (fs, o = {}) => new T.ShaderMaterial({ transparent: true, depthWrite: false, premultipliedAlpha: true, fog: false, toneMapped: false, ...o.m, uniforms: { uTime: SHARED.uTime, ...(o.u || {}) },
  vertexShader: `varying vec2 vUv; uniform float uTime; ${o.vsHead || ''} void main(){ vUv = uv; vec3 p = position; ${o.vs || ''} gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.); }`, fragmentShader: `varying vec2 vUv; uniform float uTime; ${NOISE} ${o.fsHead || ''} void main(){ ${fs} }` });

// ═════════ 麻糬 ═════════
// 麻糬的身體：底下平平的、腰最寬、上面圓。az＝0 朝鏡頭，el＝−π/2 底部中心～π/2 頂端
const HT = [0, 1.36, 1.32, 1.3, 1.26, 1.22, 1.16, 0.74];
function skin(R, H, az, el, o) { const s = Math.sin(el), c = Math.max(0, Math.cos(el)), x = R * (s < 0 ? c ** 0.62 : c ** 0.92), y = s < 0 ? H * 0.4 * (1 - (-s) ** 1.25) : H * (0.4 + 0.6 * s); return o.set(Math.sin(az) * x, y, Math.cos(az) * x); }
const bodyGeo = (R, H, nu = 30, nv = 17) => surf(nu, nv, (u, v, o) => skin(R, H, u * TAU, (v - 0.5) * PI, o));
function onSkin(R, H, az, el, lift = 0) { // 貼在表面上：回傳把 +Z 轉到法線方向的矩陣
  const a = skin(R, H, az, el, new T.Vector3()), b = skin(R, H, az + 0.02, el, new T.Vector3()).sub(a), c = skin(R, H, az, el + 0.02, new T.Vector3()).sub(a), n = b.cross(c).normalize(); a.addScaledVector(n, lift);
  const x = new T.Vector3(0, 1, 0).cross(n).normalize(), y = n.clone().cross(x); return { p: a, n, m: new T.Matrix4().makeBasis(x, y, n).setPosition(a) };
}
const arc = (w, h, r, n = 10) => new T.TubeGeometry(new T.CatmullRomCurve3(Array.from({ length: 7 }, (_, i) => { const t = (i / 6) * 2 - 1; return new T.Vector3(t * w, h * (1 - t * t), 0); })), Math.min(n, 7), r, 5);
function face(p, R, H, o = {}) { // 臉：眼睛三組、腮紅、嘴
  const { el = 0.42, gap = 0.3, e = 0.12, mouth = 'w', y = 0, c = INK } = o, E = e * R, S = { r: 0.25 };
  for (const s of [-1, 1]) {
    const q = onSkin(R, H, s * gap, el + y, 0), at = m => q.m.clone().multiply(m), k = i => ({ ...S, c: q.p, s: i });
    p.add(G.ball(1, 12, 9), at(mx(0, 0, 0, 0, 0, 0, E * 0.86, E * 1.18, E * 0.42)), c, k(1)).add(G.ball(1, 6, 4), at(mx(-E * 0.25, E * 0.42, E * 0.36, 0, 0, 0, E * 0.33, E * 0.36, E * 0.14)), '#ffffff', { r: 0.3, e: 0.5, c: q.p, s: 1 });
    p.add(arc(E * 1.05, E * 1.0, E * 0.3), at(mx(0, -E * 0.45, E * 0.12)), c, k(2));
    for (const j of [-1, 1]) p.add(G.cap(E * 0.27, E * 1.25, 1, 5), at(mx(0, j * E * 0.42, E * 0.14, 0, 0, PI / 2 + s * j * 0.52)), c, k(3));
    const b = onSkin(R, H, s * (gap + 0.3), el + y - 0.24, 0); p.add(G.ball(1, 9, 5), b.m.clone().multiply(mx(0, 0, 0, 0, 0, 0, E * 1.05, E * 0.7, E * 0.13)), o.cheek || '#ff8f9f', { r: 0.7, e: 0.08 });
  }
  const m = onSkin(R, H, 0, el + y - 0.2, 0), mt = q => m.m.clone().multiply(q), w = E * 0.62;
  if (mouth === 'w') for (const s of [-1, 1]) p.add(arc(w * 0.62, -w * 0.75, E * 0.2, 6), mt(mx(s * w * 0.62, 0, E * 0.12)), c, S); else if (mouth === 'o') p.add(G.ball(1, 10, 7), mt(mx(0, 0, 0, 0, 0, 0, E * 0.42, E * 0.5, E * 0.3)), '#8f3346', S);
  else if (mouth === 'D') p.add(G.ball(1, 12, 8), mt(mx(0, -E * 0.1, 0, 0, 0, 0, E * 0.85, E * 0.72, E * 0.26)), '#8f3346', S).add(G.ball(1, 8, 6), mt(mx(0, -E * 0.42, E * 0.12, 0, 0, 0, E * 0.5, E * 0.3, E * 0.2)), '#ff8f9f', S); else p.add(arc(w * 1.1, -w * 0.95, E * 0.24, 8), mt(mx(0, 0, E * 0.12)), c, S);
}
const leaf = (l, w) => surf(4, 6, (u, v, o) => { const k = Math.sin(v * PI) ** 0.7 * w, a = u * TAU; o.set(Math.cos(a) * k, Math.sin(a) * 0.05 * l + v * (1 - v) * 0.5 * l, v * l); });
const berry = (R, h, n = 18) => surf(n, 9, (u, v, o) => { const e = (v - 0.5) * PI, s = Math.sin(e), c = Math.cos(e) ** 0.85, w = 1 - 0.42 * smooth(-0.1, 1, s); o.set(Math.sin(u * TAU) * R * c * w, (s * 0.5 + 0.5) * h, Math.cos(u * TAU) * R * c * w); });
const GEO = [null,
  p => { const R = RAD[1], H = R * HT[1]; p.add(bodyGeo(R, H, 22, 11), null, '#fffaf0', { f: 0.5 }); face(p, R, H, { e: 0.165, gap: 0.36, mouth: 'o', cheek: '#ffb0b8' }); }, // 白麻糬
  p => { // 櫻花麻糬：頭上一朵櫻花
    const R = RAD[2], H = R * HT[2]; p.add(bodyGeo(R, H, 24, 11), null, '#ff9fc0', { top: '#ffbdd3', f: 0.35 }); face(p, R, H, { e: 0.145, gap: 0.34, mouth: 'w', cheek: '#ff5f8a' });
    const q = onSkin(R, H, 0, 1.22, R * 0.03).m; for (let i = 0; i < 5; i++) p.add(G.ball(1, 9, 6), q.clone().multiply(mx(0, 0, 0, 0, 0, (i / 5) * TAU)).multiply(mx(0, R * 0.21, 0, -0.25, 0, 0, R * 0.155, R * 0.2, R * 0.06)), '#fff3f7', { r: 0.5, e: 0.1 }); p.add(G.ball(1, 8, 6), q.clone().multiply(mx(0, 0, R * 0.05, 0, 0, 0, R * 0.085)), '#ffcf3f', { e: 0.15 }); },
  p => { // 艾草麻糬：頭上三顆紅豆
    const R = RAD[3], H = R * HT[3]; p.add(bodyGeo(R, H, 24, 12), null, '#7fae48', { top: '#a5cc68', f: 0.3, w: 1 }); face(p, R, H, { e: 0.13, gap: 0.32, mouth: 'u', cheek: '#f58f7a' });
    for (const [x, z, a] of [[-0.17, 0.02, 0.5], [0.17, 0.05, -0.5], [0.01, -0.2, 0]]) p.add(G.ball(1, 12, 9), mx(x * R, H * 0.985, z * R, 0, a, 0, R * 0.19, R * 0.135, R * 0.14), '#8c2f34', { r: 0.18, e: 0.03 }); },
  p => { // 黃豆粉麻糬：白麻糬整顆撒上黃褐色的粉，粉的邊緣不整齊，頭上堆得厚一點
    const R = RAD[4], H = R * HT[4], r = rng32(11); p.add(bodyGeo(R, H, 26, 13), null, '#fff3da', { r: 0.9, w: 2 }); face(p, R, H, { e: 0.118, gap: 0.31, mouth: 'u' });
    p.add(surf(24, 6, (u, v, o) => { const a = u * TAU, q = 1 - v; o.set(Math.sin(a) * R * 0.36 * q, H * 0.95 + R * 0.17 * (1 - q * q) + R * 0.02 * Math.sin(a * 5) * q, Math.cos(a) * R * 0.36 * q); }), null, '#c98f3e', { top: '#e2b060', r: 0.95 });
    for (let i = 0; i < 12; i++) { const az = r() * TAU, el = 0.75 + r() * 0.65, q = onSkin(R, H, az, el); p.add(G.ball(1, 6, 4), mx(q.p.x, q.p.y, q.p.z, r() * 3, r() * 3, 0, R * (0.025 + r() * 0.03)), r() < 0.5 ? '#f0c878' : '#c98a38', { r: 0.95 }); } },
  p => { // 草莓大福：頭上一整顆草莓
    const R = RAD[5], H = R * HT[5]; p.add(bodyGeo(R, H, 28, 14), null, '#ef5f7e', { top: '#ff8aa0', f: 0.32 }); face(p, R, H, { e: 0.108, gap: 0.3, mouth: 'w', cheek: '#d92f55' });
    const Y = H * 0.93; p.add(G.tor(R * 0.33, R * 0.12, 9, 22), mx(0, Y + R * 0.03, 0, PI / 2), '#fff6ea', { r: 0.4, e: 0.05 }).add(berry(R * 0.36, R * 0.66), mx(0, Y, 0), '#e3142f', { top: '#ff3b45', r: 0.16, e: 0.06 });
    for (let j = 0; j < 3; j++) for (let i = 0; i < 7; i++) { const a = ((i + j * 0.5) / 7) * TAU, w = [0.355, 0.315, 0.24][j] * R; p.add(G.ball(1, 4, 3), mx(Math.sin(a) * w, Y + R * [0.25, 0.4, 0.53][j], Math.cos(a) * w, 0, 0, 0, R * 0.024, R * 0.038, R * 0.024), '#ffe08a', { e: 0.15 }); }
    for (let i = 0; i < 5; i++) p.add(leaf(R * 0.3, R * 0.085), mx(0, Y + R * 0.63, 0, 0.35, (i / 5) * TAU + 0.3), '#4fa53a', { r: 0.4 }); p.add(G.cyl(R * 0.03, R * 0.04, R * 0.14, 7), mx(0, Y + R * 0.72, 0, 0, 0, 0.2), '#6fbf4a'); },
  p => { // 醬油團子（みたらし）：烤成淡黃色的麻糬，頭頂淋一小攤琥珀色的醬汁，一根竹籤斜斜地穿過去
    const R = RAD[6], H = R * HT[6]; p.add(bodyGeo(R, H, 30, 15), null, '#f3d49a', { top: '#fff0cf', r: 0.45 }); face(p, R, H, { e: 0.1, gap: 0.29, el: 0.24, mouth: 'u', cheek: '#ff9a8a' });
    const D = [[-0.62, 0.17, 0.62], [1.02, 0.15, 0.42], [2.7, 0.17, 0.25]], E0 = 1.02; /* 三條細細的滴流：方向、粗細、流到多低。不要流到額頭兩側，不然會像瀏海 */
    p.add(surf(90, 9, (u, v, o) => { const a = u * TAU; let e0 = E0 + 0.05 * Math.sin(a * 3 + 1) + 0.03 * Math.sin(a * 5), dr = 0; for (const [c, w, l] of D) { const q = Math.abs(Math.atan2(Math.sin(a - c), Math.cos(a - c))) / w; if (q < 1) { const f = Math.sqrt(1 - q * q) * 0.5 + 0.5 * (1 - q * q); e0 = Math.min(e0, e0 + (l - e0) * f); dr = Math.max(dr, f); } } const e = lerp(e0, PI / 2, v); skin(R, H, a, e, o); const k = v < 0.02 ? -0.012 : (0.045 + 0.03 * dr * (1 - v)) * Math.min(1, v * 8) ** 0.5; o.x *= 1 + k; o.z *= 1 + k; o.y += k * R * 0.9; }), null, '#b85406', { top: '#d8760e', r: 0.05, e: 0.18 });
    p.add(G.ball(1, 8, 5), mx(-R * 0.2, H * 1.0 + R * 0.03, R * 0.2, 0.3, 0.4, 0, R * 0.13, R * 0.02, R * 0.05), '#fff0c4', { r: 0.1, e: 0.4 });
    const A = [-1.18 * R, H * 1.22], B = [1.42 * R, H * 0.3], dx = B[0] - A[0], dy = B[1] - A[1], L = Math.hypot(dx, dy), at = mx((A[0] + B[0]) / 2, (A[1] + B[1]) / 2, 0, 0, 0, Math.atan2(dy, dx) - PI / 2); /* 竹籤只是造型，不影響碰撞 */
    p.add(G.cyl(R * 0.07, R * 0.07, L, 10), at, '#a56a2a', { r: 0.6 }).add(G.cone(R * 0.07, R * 0.2, 10), at.clone().multiply(mx(0, L / 2 + R * 0.1, 0)), '#c98c44', { r: 0.6 }).add(G.ball(R * 0.1, 10, 8), at.clone().multiply(mx(0, -L / 2, 0)), '#8a5220', { r: 0.6 }); },
  p => { // 鏡餅：木台、紅白紙、兩層白麻糬、一顆帶葉子的橘子
    const R = RAD[7], b = 0.24, H = R * 0.78; p.add(G.box(R * 1.72, 0.2, R * 1.72, 0.05), mx(0, 0.1, 0), '#d9a05c', { ao: 0.25 }); for (const [w, a, c, y] of [[1.5, PI / 4, '#e8304a', 0.2], [1.42, 0, '#fffaf0', 0.215]]) p.add(G.box(R * w, 0.03, R * w, 0.01), mx(0, y, 0, 0, a), c, { r: 0.7 });
    const t = new Parts(); t.add(bodyGeo(R * 0.93, H, 36, 18), null, '#fff6e6', { f: 0.35, e: 0.05 }); face(t, R * 0.93, H, { e: 0.115, gap: 0.3, el: 0.3, mouth: 'D' }); for (const g of t.l) { const a = g.attributes.aC; for (let i = 0; i < a.count; i++) if (a.getW(i)) a.setY(i, a.getY(i) + b); g.applyMatrix4(mx(0, b, 0)); p.l.push(g); }
    p.add(bodyGeo(R * 0.66, R * 0.56, 32, 15), mx(0, b + H * 0.86, 0), '#fffaf0', { f: 0.35, e: 0.05 }); const y = b + H * 0.86 + R * 0.5; p.add(G.ball(1, 24, 16), mx(0, y + R * 0.2, 0, 0, 0, 0, R * 0.31, R * 0.26, R * 0.31), '#ff8a12', { top: '#ffa32e', r: 0.3, e: 0.08 }); p.add(G.cyl(0.03, 0.04, 0.14, 7), mx(0, y + R * 0.48, 0), '#6a8f3a'); for (const a of [0.9, -1.1]) p.add(leaf(R * 0.36, R * 0.11), mx(0, y + R * 0.46, 0, -0.2, a), '#3f9a3e', { r: 0.35 }); },
];
const mochiMat = () => once('mochi-mat', () => toy({ rim: 1.5, key: 'mc-mochi', vsHead: 'attribute vec4 aP, aC, iD; varying vec4 vP; varying vec3 vO; varying vec4 vD;', vs: 'vP = aP; vO = position; vD = iD; if (aC.w > .5 && abs(aC.w - iD.x) > .5) transformed = aC.xyz;', fsHead: `varying vec4 vP; varying vec3 vO; varying vec4 vD; ${NOISE}`,
  fs: `{ float up = smoothstep(-.1, .9, normalize(vO + vec3(0., -.1, 0.)).y); float n = mix(vn(vO.xy * 5.5) * .6 + vn(vO.xy * 14. + 3.) * .4, vn(vO.xz * 5.5) * .6 + vn(vO.xz * 14. + 3.) * .4, up);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1., .97, .92), vP.z * smoothstep(.36, .86, n + up * .2) * (.35 + .65 * up)); /* 撒在上面的白粉 */
    if (vP.w > .5 && vP.w < 1.5) diffuseColor.rgb *= mix(vec3(.76, .84, .66), vec3(1.), smoothstep(.17, .3, mix(vn(vO.xy * 17.), vn(vO.xz * 17.), up))); /* 艾草的碎葉 */
    else if (vP.w > 1.5 && vP.w < 2.5) { float g = mix(vn(vO.xy * 44.), vn(vO.xz * 44.), up), e = mix(vn(vO.xy * 5.5 + vO.z), vn(vO.xz * 5.5), up); vec3 k = mix(vec3(.60, .290, .040), vec3(.80, .450, .080), smoothstep(.2, .75, g)); diffuseColor.rgb = mix(diffuseColor.rgb, k, smoothstep(.0, .05, vO.y - .10 - .22 * e - .05 * g)); } /* 黃豆粉：一粒一粒的，底下露出一點白麻糬 */ }`,
  fsN: 'roughnessFactor = vP.x; { vec3 vv = normalize(vViewPosition); float th = pow(1. - saturate(dot(normal, vv)), 2.); totalEmissiveRadiance += diffuseColor.rgb * (vP.y + .10 + .16 * th) + diffuseColor.rgb * vec3(1., .82, .45) * vD.y; }' })); // 邊緣薄的地方透一點光，看起來才軟
const lvGeo = lv => once('lv' + lv, () => { const p = new Parts(); GEO[lv](p); return p.done(); });

export class Mochis extends Prop {
  constructor() {
    super(); this.L = [null]; this.v = new Map(); this.gh = []; this.r = rng32(5);
    for (let lv = 1; lv <= 7; lv++) { const src = lvGeo(lv), g = new T.BufferGeometry(); for (const k in src.attributes) g.setAttribute(k, src.attributes[k]); g.boundingSphere = src.boundingSphere; const d = new T.InstancedBufferAttribute(new Float32Array(MAXN * 4), 4); d.setUsage(T.DynamicDrawUsage); g.setAttribute('iD', d); const im = new T.InstancedMesh(g, mochiMat(), MAXN); im.instanceMatrix.setUsage(T.DynamicDrawUsage); im.castShadow = im.receiveShadow = true; im.frustumCulled = false; im.count = 0; im.visible = false; im.name = 'mochi' + lv; this.g.add(im); this.L.push({ im, d, n: 0 }); }
  }
  // 放一顆：dir 方向拉長 k 倍，直的 sy 倍（底下貼著地），lx／lz 上半身歪多少
  put(lv, x, y, z, s, sy, dx, dz, k, lx, lz, fc, glow) {
    const l = this.L[lv]; if (l.n >= MAXN) return; const w = 1 / Math.sqrt(Math.max(0.2, sy)), a = s * w * k, b = (s * w) / Math.sqrt(k), h = s * sy, c = a - b, A = l.im.instanceMatrix.array, o = l.n * 16;
    A[o] = b + c * dx * dx; A[o + 1] = 0; A[o + 2] = c * dx * dz; A[o + 3] = 0; A[o + 4] = lx * h; A[o + 5] = h; A[o + 6] = lz * h; A[o + 7] = 0; A[o + 8] = c * dx * dz; A[o + 9] = 0; A[o + 10] = b + c * dz * dz; A[o + 11] = 0; A[o + 12] = x; A[o + 13] = y; A[o + 14] = z; A[o + 15] = 1; l.d.array.set([fc, glow, 0, 0], l.n * 4); l.n++;
  }
  bump(id, v) { const s = this.v.get(id); if (s) s.sv += v; }
  // 合體：舊的兩顆先擠在一起（SQ 秒），新的再「啵」地鼓出來
  merge(e) { const lv = e.lv - 1; let dx = e.x2 - e.x1, dz = e.z2 - e.z1; const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d; this.gh.push({ lv, t: 0, x: e.x, z: e.z, dx, dz, d: d / 2, id: e.id }); }
  // list：模擬裡的麻糬；st 時間；near：正在被推、另一顆就在附近的 id
  update(dt, time, list, near = null) {
    for (let i = 1; i <= 7; i++) this.L[i].n = 0; const SQ = 0.1; let w = 0;
    for (const q of this.gh) { q.t += dt; if (q.t >= SQ) continue; this.gh[w++] = q; const u = q.t / SQ, dd = q.d * (1 - 0.45 * u), k = 1 - 0.34 * u; for (const s of [-1, 1]) this.put(q.lv, q.x + q.dx * dd * s, 0.03, q.z + q.dz * dd * s, 1, 1 + 0.12 * u, q.dx, q.dz, k, -q.dx * s * 0.25 * u, -q.dz * s * 0.25 * u, 2, 0.25 * u); } this.gh.length = w;
    for (const v of this.v.values()) v.on = false;
    for (const m of list) {
      let v = this.v.get(m.id); if (!v) { const born = this.gh.some(q => q.id === m.id); v = { s: 0, sv: 0, lx: 0, lz: 0, ax: 0, az: 0, vx: m.vx, vz: m.vz, vy: m.vy, k: 1, dx: 1, dz: 0, t: 0, wait: born ? SQ : 0, pop: born, ph: this.r() * 9, on: true, scare: 0, y: m.y }; if (born) v.s = -0.42; this.v.set(m.id, v); } v.on = true;
      if (v.wait > 0) { v.wait -= dt; v.vx = m.vx; v.vz = m.vz; v.vy = m.vy; if (v.wait <= 0) v.sv = 7.5; continue; } v.t += dt;
      const h = Math.min(dt, 0.033), jx = clamp(m.vx - v.vx, -9, 9), jz = clamp(m.vz - v.vz, -9, 9), soft = 0.7 + 0.3 * m.rad; v.vx = m.vx; v.vz = m.vz; v.ax -= jx * 0.75; v.az -= jz * 0.75; if (m.vy > v.vy + 2.5 && v.y < 0.4) v.sv -= Math.min(9, (m.vy - v.vy) * 0.75); v.vy = m.vy; v.y = m.y; // 速度突然變了：上半身慢半拍；落地：壓扁
      for (let i = 0; i < 2; i++) { const e = h / 2; v.ax += (-190 * v.lx * (1.25 - soft * 0.4) - 9 * v.ax) * e; v.az += (-190 * v.lz * (1.25 - soft * 0.4) - 9 * v.az) * e; v.lx = clamp(v.lx + v.ax * e, -0.5, 0.5); v.lz = clamp(v.lz + v.az * e, -0.5, 0.5); v.sv += (-(330 / soft) * v.s - 8.5 * v.sv) * e; v.s = clamp(v.s + v.sv * e, -0.45, 0.5); }
      const sp = Math.hypot(m.vx, m.vz); if (sp > 0.25) { v.dx = m.vx / sp; v.dz = m.vz / sp; } v.k = damp(v.k, 1 + clamp((sp - 0.4) / 11, 0, 0.34), 14, dt); v.scare = sp > 6.5 ? 0.35 : v.scare - dt;
      let s = m.rad / RAD[m.lv], sy = 1 + v.s + 0.022 * Math.sin(time * 2.6 + v.ph) + (m.fall ? Math.min(0.28, -m.vy * 0.018) : 0), y = m.y, gl = v.pop ? (m.lv === 7 ? 0.2 : 0.45) * Math.max(0, 1 - v.t * 3) : 0, sh = 0; if (v.pop) s *= 0.72 + 0.28 * back(v.t / 0.2) + 0.1 * Math.max(0, 1 - Math.abs(v.t - 0.12) * 9);
      const nr = near?.has(m.id); if (nr) sy += 0.06 * Math.sin(time * 13); if (m.glow > 0) { const u = 1 - m.glow / 1.2; gl += 0.06 + 0.16 * u * u + 0.07 * Math.sin(time * 26) * u; s *= 1 + 0.16 * u ** 3; sy += 0.05 * Math.sin(time * 34) * u; y += 0.55 * Math.sin(Math.min(1, u * 1.25) * PI * 0.5); sh = 0.05 * u * Math.sin(time * 47); }
      const bl = (time * 0.31 + m.lv * 0.37) % 1, fc = v.scare > 0 ? 3 : nr || m.glow > 0 || (v.pop && v.t < 0.8) || (bl > 0.965 && m.lv < 7) ? 2 : 1; // 同一級的一起眨眼
      this.put(m.lv, m.x + sh, y, m.z, s, sy, v.dx, v.dz, v.k, v.lx, v.lz, fc, gl);
    }
    for (const [id, v] of this.v) if (!v.on) this.v.delete(id);
    for (let i = 1; i <= 7; i++) { const l = this.L[i]; l.im.count = l.n; l.im.visible = l.n > 0; if (l.n) l.im.instanceMatrix.needsUpdate = l.d.needsUpdate = true; }
  }
  dispose() { super.dispose(); for (let i = 1; i <= 7; i++) { this.L[i].im.geometry.dispose(); this.L[i].im.dispose(); } this.v.clear(); }
}

// ═════════ 地上的圖案 ═════════
const ND = 260;
export class Decals extends Prop { // add(種類, x, z, 半徑, 顏色, 透明度, 額外)。種類：0 影子、1 誰碰過的色圈、2 虛線的點、3 另一半腳下的跳動圈、4 往外擴的光圈、5 鏡餅的光芒
  constructor() {
    super(); const g = new T.PlaneGeometry(2, 2).rotateX(-PI / 2); this.A = new T.InstancedBufferAttribute(new Float32Array(ND * 3), 3); this.A.setUsage(T.DynamicDrawUsage); g.setAttribute('iA', this.A); this.n = 0; this.w = [];
    const im = (this.im = new T.InstancedMesh(g, once('decal', () => glass(`float r = length(q), w = fwidth(r) + .001, a = 0., add = 0.; vec3 c = vC; float K = vA.x;
      if (K < .5) { a = .42 * smoothstep(1., .25, r); c = vec3(.10, .045, .03); }
      else if (K < 1.5) { float s = sin(atan(q.y, q.x) * 14.), sw = fwidth(s) + .02; a = smoothstep(1., 1. - w * 2., r) * smoothstep(.89 - w, .89 + w, r) * smoothstep(-.25 - sw, -.25 + sw, s) * .72; } /* 細虛線：比毛孩腳下的圈輕很多 */
      else if (K < 2.5) { a = smoothstep(1., 1. - w * 2., r); c = mix(vec3(1., .97, .9), c, smoothstep(.72 + w, .72 - w, r)); }
      else if (K < 3.5) { float s = smoothstep(-.1, .1, sin(atan(q.y, q.x) * 8. + uTime * 4.)); a = smoothstep(1., 1. - w * 2., r) * smoothstep(.8 - w, .8 + w, r) * s; }
      else if (K < 4.5) { float t = vA.z, i = mix(.62, .95, t); a = smoothstep(1., 1. - w * 2., r) * smoothstep(i - .1, i + .06, r); add = .35; }
      else { float an = atan(q.y, q.x), s = smoothstep(.0, .35, sin(an * 9. + uTime * 1.6)) * .75 + smoothstep(.2, .6, sin(an * 5. - uTime * 1.1)) * .4; a = s * smoothstep(1., .1, r); add = .6; }
      a *= vA.y; gl_FragColor = vec4(c * a, a * (1. - add));`, { m: { polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }, vsHead: 'attribute vec3 iA; varying vec3 vC, vA; varying vec2 q;', vs: 'vC = instanceColor; vA = iA; q = p.xz; p = (instanceMatrix * vec4(p, 1.)).xyz;', fsHead: 'varying vec3 vC, vA; varying vec2 q;' })), ND));
    im.instanceColor = new T.InstancedBufferAttribute(new Float32Array(ND * 3), 3); im.instanceMatrix.setUsage(T.DynamicDrawUsage); im.instanceColor.setUsage(T.DynamicDrawUsage); im.frustumCulled = false; im.renderOrder = 1; im.count = 0; im.name = 'decals'; this.g.add(im);
  }
  add(kind, x, z, r, hex, a = 1, e = 0, sz = r) { if (this.n >= ND || a <= 0.004) return; const i = this.n++; M1.makeScale(r, 1, sz).setPosition(x, 0.022, z); M1.toArray(this.im.instanceMatrix.array, i * 16); C1.set(hex); this.im.instanceColor.array.set([C1.r, C1.g, C1.b], i * 3); this.A.array.set([kind, a, e], i * 3); }
  wave(x, z, r, hex, life = 0.5, boost = 1) { this.w.push({ x, z, r, hex, t: 0, life, boost }); }
  begin() { this.n = 0; }
  end(dt) { let k = 0; for (const q of this.w) { q.t += dt; const u = q.t / q.life; if (u >= 1) continue; this.w[k++] = q; this.add(4, q.x, q.z, q.r * (0.25 + 0.75 * (1 - (1 - u) ** 3)), q.hex, (1 - u) ** 0.8 * q.boost, u); } this.w.length = k; const im = this.im; im.count = this.n; im.visible = this.n > 0; im.instanceMatrix.needsUpdate = im.instanceColor.needsUpdate = this.A.needsUpdate = true; }
  dispose() { super.dispose(); this.im.geometry.dispose(); this.im.dispose(); }
}

// ═════════ 特效：麻糬小球、星星、光柱 ═════════
class Swarm { // 一種粒子一個 InstancedMesh；粒子物件一開始就建好，放特效時只改數字
  constructor(g, geo, mat, n) { const im = (this.im = new T.InstancedMesh(geo, mat, n)); im.instanceColor = new T.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3); im.instanceMatrix.setUsage(T.DynamicDrawUsage); im.instanceColor.setUsage(T.DynamicDrawUsage); im.frustumCulled = false; im.count = 0; im.visible = false; g.add(im); this.i = 0; this.p = Array.from({ length: n }, () => ({ t: 1, life: 0 })); }
  next(life, hex, s) { const p = this.p[this.i]; this.i = (this.i + 1) % this.p.length; C1.set(hex); return Object.assign(p, { t: 0, life, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, g: 9, d: 1, s, a: 0, w: 0, r: C1.r, gg: C1.g, b: C1.b }); }
  update(dt) {
    let c = 0; const A = this.im.instanceMatrix.array, B = this.im.instanceColor.array; for (const p of this.p) { p.t += dt; if (p.t >= p.life) continue; const u = p.t / p.life, k = Math.exp(-p.d * dt); p.vy -= p.g * dt; p.vx *= k; p.vz *= k; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.y < p.s) { p.y = p.s; p.vy *= -0.4; } p.a += p.w * dt; const s = p.s * smooth(0, 0.08, u) * (1 - smooth(0.6, 1, u));
      M1.compose(V1.set(p.x, p.y, p.z), Q1.setFromEuler(E1.set(-0.55, 0, p.a)), S1.setScalar(s)); M1.toArray(A, c * 16); B[c * 3] = p.r; B[c * 3 + 1] = p.gg; B[c * 3 + 2] = p.b; c++; }
    this.im.count = c; this.im.visible = c > 0; if (c) this.im.instanceMatrix.needsUpdate = this.im.instanceColor.needsUpdate = true;
  }
}
export class Fx extends Prop {
  constructor() {
    super(); this.r = rng32(23); const inst = (k, e) => once('fx-' + k, () => toy({ vertexColors: false, key: 'mc-' + k, roughness: 0.45, rim: 1.2, fsN: `totalEmissiveRadiance += diffuseColor.rgb * ${e};` }));
    this.blob = new Swarm(this.g, once('blob', () => new T.SphereGeometry(1, 8, 6)), inst('blob', '.25'), 200); this.star = new Swarm(this.g, once('star', () => { const s = new T.Shape(); for (let i = 0; i < 10; i++) { const a = (i * PI) / 5 + PI / 2, R = i % 2 ? 0.5 : 1; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * R, Math.sin(a) * R); } return new T.ExtrudeGeometry(s, { depth: 0.2, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.1, bevelSegments: 1 }).translate(0, 0, -0.1); }), inst('star', '.4'), 70);
    this.beam = new T.Mesh(once('beamG', () => new T.CylinderGeometry(1.25, 1, 1, 40, 1, true).translate(0, 0.5, 0)), once('beamM', () => glass('float y = 1. - vUv.y, s = .55 + .45 * sin(vUv.x * 56.5 + uTime * 3.) * sin(vUv.x * 25.1 - uTime * 2.); float a = pow(y, .0) * pow(1. - vUv.y, 1.6) * s * uK; gl_FragColor = vec4(vec3(1.3, .85, .28) * a * .8, a * .15);', { u: { uK: { value: 0 } }, m: { side: T.BackSide }, fsHead: 'uniform float uK;' }))); this.beam.renderOrder = 6; this.beam.visible = false; this.g.add(this.beam); this.all = [this.blob, this.star]; this.bk = 0;
  }
  burst(x, z, R, cols, n, v, o = {}) { const r = this.r; for (let i = 0; i < n; i++) { const p = this.blob.next(0.45 + r() * 0.35, cols[i % cols.length], (o.s ?? 0.06) * (0.6 + r() * 0.8)), a = (i / n) * TAU + r() * 0.5, q = v * (0.6 + r() * 0.6); p.x = x + Math.sin(a) * R * 0.8; p.z = z + Math.cos(a) * R * 0.8; p.y = (o.y ?? 0.3) + r() * 0.3 * R; p.vx = Math.sin(a) * q; p.vz = Math.cos(a) * q; p.vy = (o.up ?? 3) * (0.6 + r() * 0.7); p.g = 13; p.d = 1.5; } }
  stars(x, y, z, cols, n, v, s = 0.13) { const r = this.r; for (let i = 0; i < n; i++) { const p = this.star.next(0.6 + r() * 0.4, cols[i % cols.length], s * (0.7 + r() * 0.6)), a = (i / n) * TAU + r(); p.x = x; p.y = y; p.z = z; p.vx = Math.sin(a) * v * (0.5 + r() * 0.6); p.vz = Math.cos(a) * v * (0.5 + r() * 0.6); p.vy = 4 + r() * 3; p.g = 12; p.a = r() * 6; p.w = (r() - 0.5) * 12; } }
  merge(x, z, lv, hex) { const R = RAD[lv], c = TINT[lv]; this.burst(x, z, R, hex ? [c, hex, '#fffaf0'] : [c, '#fffaf0'], 5 + lv * 2, 2 + lv * 0.45, { s: 0.045 + lv * 0.011, y: R * 0.5, up: 3 + lv * 0.25 }); if (lv >= 4) this.stars(x, R * 1.2, z, hex ? ['#ffd23f', hex] : ['#ffd23f'], lv + 1, 2 + lv * 0.4, 0.09 + lv * 0.014); }
  kagami(x, z, R, k) { this.bk = k; this.beam.position.set(x, 0.05, z); this.beam.scale.set(R, 5.5, R); } // 每一格給：光柱多亮
  boom(x, z) { this.burst(x, z, 0.9, ['#fffaf0', '#fff0d8', '#ffc61a'], 46, 6, { s: 0.14, y: 0.6, up: 6.5 }); this.stars(x, 1.2, z, ['#ffd23f', '#ff5a6e', '#ffffff'], 26, 6.5, 0.2); }
  update(dt) { for (const s of this.all) s.update(dt); const u = this.beam.material.uniforms.uK; u.value = damp(u.value, this.bk, 12, dt); this.beam.visible = u.value > 0.01; this.bk = 0; }
  dispose() { super.dispose(); for (const s of this.all) s.im.dispose(); this.beam.material.uniforms.uK.value = 0; }
}

// ═════════ 大木臼 ═════════
// 地板是一整塊木頭的橫切面（淡淡的年輪、撒著一點一點的片栗粉、中間烙了一隻兔子），邊緣高起來一圈，外面綁著注連繩。後面兩側各有一組小木臼和自己會搗的木杵。
const RIM = 0.5;
const floorMat = u => toy({ vertexColors: false, roughness: 0.72, key: 'mc-floor', rim: 0.15, u, vsHead: 'varying vec3 vO;', vs: 'vO = position;', fsHead: `varying vec3 vO; uniform float uR, uFin; ${NOISE}
  float el(vec2 p, vec2 c, vec2 r, float a){ p -= c; p = mat2(cos(a), sin(a), -sin(a), cos(a)) * p; return (length(p / r) - 1.) * min(r.x, r.y); }`, fs: `{
  vec2 p = vO.xz; float r = length(p), an = atan(p.x, p.y); vec2 q = p + (vec2(vn(p * .55), vn(p * .55 + 9.)) - .5) * .9; float rr = length(q - vec2(.2, -.15)), id = rr * 2.6;
  float ring = .5 + .5 * sin(id * 6.28318 + vn(p * 2.) * 1.4), late = pow(ring, 3.), fine = vn(vec2(an * 40., r * 3.)); float w = fwidth(id) ; late *= smoothstep(.9, .25, w);
  vec3 c = mix(vec3(.860, .580, .300), vec3(.720, .435, .200), late * .5); c *= .95 + .1 * fine; c *= .97 + .06 * vn(p * .8 + 4.);
  { vec2 e = p / 1.25; float d = el(e, vec2(0., .22), vec2(.40, .34), 0.); d = min(d, el(e, vec2(-.17, -.32), vec2(.105, .36), -.16)); d = min(d, el(e, vec2(.17, -.32), vec2(.105, .36), .16)); float fw = fwidth(e.x) + .004, b = smoothstep(fw, -fw, d);
    float ey = min(el(e, vec2(-.14, .18), vec2(.045, .06), 0.), min(el(e, vec2(.14, .18), vec2(.045, .06), 0.), el(e, vec2(0., .3), vec2(.05, .03), 0.))); b *= smoothstep(-fw, fw, ey); float ci = abs(length(e) - .92) - .035; b = max(b, smoothstep(fw, -fw, ci)); c = mix(c, vec3(.330, .140, .055), b * (.62 + .2 * vn(p * 9.))); } /* 烙印：月亮裡的兔子 */
  { float den = smoothstep(.42, .72, vn(p * .75 + 2.)) * .5 + .5 * smoothstep(uR * .55, uR, r); den *= smoothstep(1.2, 1.7, r); for (int i = 0; i < 2; i++) { float k = i == 0 ? 3.4 : 7.5; vec2 g = p * k + float(i) * 7.3, f = floor(g), o = vec2(h21(f + 1.), h21(f + 5.)), d = fract(g) - .3 - .4 * o; float t = h21(f + 9.) * 6.28, R = .08 + .13 * h21(f + 3.), l = length(d) * (1. + .07 * sin(atan(d.y, d.x) * 3. + t)), fw = fwidth(g.x) + .01; c = mix(c, vec3(.96, .92, .84), .92 * smoothstep(R + fw, R - fw, l) * step(1. - den * .3, h21(f + 13.))); } } /* 撒在台上的片栗粉：邊緣清楚的小白點 */
  c *= 1. - .28 * smoothstep(uR - .4, uR + .05, r); diffuseColor.rgb = c; totalEmissiveRadiance += vec3(1., .62, .12) * uFin * (.35 + .25 * sin(uTime * 5.)) * exp(-pow((r - uR + .16) * 9., 2.)); }` });
const woodMat = u => toy({ rim: 0.9, key: 'mc-wood', u, vsHead: 'attribute vec4 aP; varying vec4 vP; varying vec3 vO;', vs: 'vP = aP; vO = position;', fsHead: `varying vec4 vP; varying vec3 vO; uniform float uFin; ${NOISE}`, fs: `if (vP.w > .5 && vP.w < 1.5) { float a = atan(vO.x, vO.z), g = vn(vec2(a * 60., length(vO.xz) * 1.5 + vO.y * 2.)); diffuseColor.rgb *= .78 + .36 * g; diffuseColor.rgb *= 1. - .25 * smoothstep(.55, .75, vn(vec2(a * 14., vO.y * .7))); } else if (vP.w > 1.5) { diffuseColor.rgb *= .84 + .28 * vn(vec2(vO.x * 9. + vO.z * 9., vO.y * 1.6)); }`, fsN: 'roughnessFactor = vP.x; totalEmissiveRadiance += diffuseColor.rgb * vP.y;' });
export const spots = r => [-1, 1].map(s => [s * (r + 1.95) * 0.8, -(r + 1.95) * 0.6]); // 兩組小木臼放哪裡（arena 的 clear 也用同樣的算式）
export class Usu extends Prop {
  constructor(r = 5.6) {
    super(); this.r = r; this.u = once('usu-u', () => ({ uR: { value: r }, uFin: { value: 0 } })); this.u.uR.value = r; this.u.uFin.value = 0; this.fm = once('floorM', () => floorMat(this.u)); this.wm = once('woodM', () => woodMat(this.u)); /* 材質留著重複用，下一場不用重編 */ this.t = [0, 0.5];
    const fl = (this.fl = new T.Mesh(new T.CircleGeometry(r + 0.06, 96).rotateX(-PI / 2).translate(0, 0.008, 0), this.fm)); fl.receiveShadow = true; fl.name = 'floor';
    const p = new Parts(); // 邊緣：圓圓胖胖的一圈，外面往下收
    p.add(G.lathe([[r + 0.88, -0.05], [r + 0.9, 0.1], [r + 0.82, 0.3], [r + 0.7, RIM - 0.06], [r + 0.55, RIM + 0.02], [r + 0.4, RIM + 0.03], [r + 0.22, RIM - 0.02], [r + 0.1, RIM - 0.13], [r + 0.03, 0.18], [r, 0]], 120), null, '#dba566', { w: 1, r: 0.6 });
    { const R0 = r + 0.98, N = 210, tw = Math.round(r * 5.2); p.add(surf(N, 9, (u, v, o) => { const a = u * TAU, b = v * TAU, k = 0.115 * (1 + 0.2 * Math.cos((b + u * tw * TAU) * 3)); const y = 0.24 + Math.sin(b) * k * 1.12; o.set(Math.sin(a) * (R0 + Math.cos(b) * k), y, Math.cos(a) * (R0 + Math.cos(b) * k)); }), null, '#e8cd84', { r: 0.85, e: 0.04 }); // 注連繩
      const n = Math.round(r * 3.2); for (let i = 0; i < n; i++) { const a = ((i + 0.5) / n) * TAU, at = mx(Math.sin(a) * (R0 + 0.12), 0.24, Math.cos(a) * (R0 + 0.12), 0, a); for (let j = 0; j < 3; j++) p.add(new T.BoxGeometry(0.2, 0.15, 0.03), at.clone().multiply(mx((j % 2 ? 1 : -1) * 0.055, 0.02 - j * 0.09, 0.06 + j * 0.06, -0.55, 0, 0.12)), '#fffaf0', { r: 0.8, e: 0.12 }); } } // 紙垂
    this.sp = spots(r); for (const [x, z] of this.sp) { const at = q => mx(x, 0, z).multiply(q); p.add(G.lathe([[0.62, 0], [0.66, 0.1], [0.52, 0.35], [0.56, 0.62], [0.74, 0.86], [0.72, 0.96], [0.6, 0.98], [0.5, 0.86], [0.001, 0.72]], 32), at(mx()), '#b9793f', { w: 2, r: 0.6, ao: 0.2 }); p.add(G.tor(0.56, 0.055, 8, 32), at(mx(0, 0.5, 0, PI / 2)), '#e8cd84', { r: 0.85 }); }
    const rg = p.done(), P = rg.attributes.position; for (let i = 0; i < P.count; i++) { const x = P.getX(i), z = P.getZ(i), d = Math.hypot(x, z); if (z > 0 && d < r + 0.95) P.setY(i, P.getY(i) * (1 - 0.42 * smooth(0.25, 0.85, z / d))); } rg.computeBoundingSphere(); /* 靠鏡頭這一側的邊緣矮一點，才不會擋到站在最前面的麻糬 */ const rim = (this.rim = new T.Mesh(rg, this.wm)); rim.castShadow = rim.receiveShadow = true; rim.name = 'rim';
    const k = new Parts(); k.add(G.lathe([[0.001, 0], [0.24, 0], [0.31, 0.06], [0.33, 0.3], [0.27, 0.66], [0.33, 1.02], [0.31, 1.26], [0.24, 1.32], [0.001, 1.32]], 26), mx(2.1, 0, 0), '#d9a05c', { w: 2, r: 0.5 }).add(G.cap(0.085, 2.2, 5, 12), mx(1.05, 0.66, 0, 0, 0, PI / 2), '#edc78c', { w: 2, r: 0.5 }).add(G.tor(0.295, 0.045, 8, 26), mx(2.1, 0.62, 0, PI / 2), '#e8304a'); // 杵：轉軸在原點、杵頭在 x = 2.1
    this.kg = k.done(); this.lg = new Parts().add(bodyGeo(0.5, 0.42, 24, 13), null, '#fffaf0', { r: 0.5, e: 0.1 }).done(); this.kine = []; this.lump = [];
    this.sp.forEach(([x, z], i) => { const a = new T.Mesh(this.kg, this.wm), b = new T.Mesh(this.lg, this.wm), s = i ? 1 : -1; a.castShadow = b.castShadow = true; a.rotation.order = 'YXZ'; a.position.set(x + s * 2.05, 0.92, z - 0.45); a.rotation.y = Math.atan2(0.45, s * -2.05) * -1; a.scale.setScalar(1); b.position.set(x, 0.7, z); this.kine.push(a); this.lump.push(b); }); this.g.add(fl, rim, ...this.kine, ...this.lump);
  }
  update(dt, time, o = NONE) { // fin：黃金時間（木杵搗得更快、邊緣亮起來）
    const f = o.fin ? 1 : 0; this.u.uFin.value = damp(this.u.uFin.value, f, 4, dt); this.kine.forEach((k, i) => { this.t[i] = (this.t[i] + dt * (f ? 1.5 : 0.75)) % 1; const u = this.t[i], up = u < 0.62 ? smooth(0, 0.62, u) : 1 - ((u - 0.62) / 0.13) ** 2, a = u > 0.75 ? 0.05 * Math.sin((u - 0.75) * 12.5) : Math.max(0, up); k.rotation.z = a * 0.62; const h = u > 0.75 ? (u - 0.75) / 0.25 : 1, s = u > 0.75 || u < 0.02 ? 1 - 0.38 * Math.exp(-h * 3) * Math.cos(h * 14) : 1; this.lump[i].scale.set(1 / Math.sqrt(s), s, 1 / Math.sqrt(s)); });
  }
  dispose() { super.dispose(); this.fl.geometry.dispose(); this.rim.geometry.dispose(); this.kg.dispose(); this.lg.dispose(); }
}

// 開場前先把材質編譯一次，比賽中第一次出現才不會頓一下
export function warmMochi(stage) {
  const g = new T.Group(), a = new Mochis(), d = new Decals(), f = new Fx(), u = new Usu(5.6), all = [a, d, f, u]; a.update(0.016, 1, [1, 2, 3, 4, 5, 6, 7].map(lv => ({ id: lv, lv, x: lv, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rad: RAD[lv], glow: 0, fall: 0 }))); d.begin(); d.add(1, 0, 0, 1, '#ff0000'); d.end(0.01); f.merge(0, 0, 5, '#ff0000'); f.update(0.05); u.update(0.016, 1);
  for (const p of all) { p.g.traverse(o => { o.visible = true; }); g.add(p.g); } const rt = stage.r.getRenderTarget(); stage.scene.add(g); stage.r.setRenderTarget(stage.pipe.main || null); stage.r.compile(stage.scene, stage.dir.cam); stage.r.setRenderTarget(rt); stage.scene.remove(g); for (const p of all) p.dispose();
}
