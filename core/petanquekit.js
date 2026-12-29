// 法式滾球（La pétanque）的 3D 美術：礫石球場（Court）、鐵球（Boules）、小木球（Cochon）、捲尺（Tapes）、裁判刺蝟（Umpire）、地上的瞄準圈與記號（Decals）、特效（Fx）。
// 規則檔（games/petanque.js）不能直接 import 這個檔，一律從 view(V) 的 V.PQ 拿。
// 做法：24 顆鐵球是一個 InstancedMesh，玩家色的寬環紋在著色器裡畫（中間一圈＋兩頭的圓蓋，怎麼滾從上面都看得到）；地上所有記號是同一個 InstancedMesh，一次畫完；球場的礫石、樹蔭都在地板的著色器裡。
import { T, SHARED } from './stage.js';
import { toy, G, mx, NOISE } from './geo.js';
import { TAU, sat, clamp, lerp, smooth, back, damp, angDamp, rng32 } from './util.js';

const PI = Math.PI, C1 = new T.Color(), V1 = new T.Vector3(), Q1 = new T.Quaternion(), Q2 = new T.Quaternion(), M1 = new T.Matrix4(), S1 = new T.Vector3(), E1 = new T.Euler(), UP = new T.Vector3(0, 1, 0), NONE = {};
const STEEL = '#c3cde2', GROOVE = '#7f8db4', JACK = '#e9c794', LIME = '#b9f227', CREAM = '#fff3dc', INK = '#2b2440', WOOD = '#b9804a';
const lin = hex => { C1.set(hex); return `vec3(${C1.r.toFixed(4)}, ${C1.g.toFixed(4)}, ${C1.b.toFixed(4)})`; };
const bag = new Map(), once = (k, fn) => { if (!bag.has(k)) { const o = fn(); (o.userData ||= {}).shared = true; bag.set(k, o); } return bag.get(k); }; // 共用資源：第一次用到才建，之後一直留著
class Prop { constructor() { this.g = new T.Group(); } update() {} dispose() { this.g.parent?.remove(this.g); } }
const tint = c => { C1.set(c); return [C1.r, C1.g, C1.b]; };

// 零件合併：aP＝粗糙度、金屬度、自發光、旗標（1 木紋、2 梧桐樹皮、3 樹葉）
class Parts {
  constructor() { this.l = []; }
  add(geo, m, c, p = NONE) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone(); for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    g.computeBoundingBox(); const y0 = g.boundingBox.min.y, h = g.boundingBox.max.y - y0 || 1, q = g.attributes.position, n = q.count, a = new Float32Array(n * 3), b = new Float32Array(n * 4), A = tint(c), B = p.top ? tint(p.top) : A;
    for (let i = 0; i < n; i++) { const t = (q.getY(i) - y0) / h, k = p.ao ? lerp(1 - p.ao, 1, smooth(0, 0.6, t)) : 1; for (let j = 0; j < 3; j++) a[i * 3 + j] = lerp(A[j], B[j], t) * k; b.set([p.r ?? 0.55, p.m ?? 0, p.e ?? 0, p.w ?? 0], i * 4); }
    g.setAttribute('color', new T.BufferAttribute(a, 3)); g.setAttribute('aP', new T.BufferAttribute(b, 4)); if (m) g.applyMatrix4(m); this.l.push(g); return this;
  }
  done() { const g = T.mergeGeometries(this.l, false); g.computeBoundingSphere(); return g; }
}
const propMat = () => once('propM', () => toy({ rim: 1.1, key: 'pq-prop', vsHead: 'attribute vec4 aP; varying vec4 vP; varying vec3 vO;', vs: 'vP = aP; vO = position; if (aP.w > 2.5) transformed.x += .05 * sin(uTime * 1.1 + position.z * 2.) * smoothstep(3., 6., position.y);', fsHead: `varying vec4 vP; varying vec3 vO; ${NOISE}`,
  fs: `if (vP.w > .5 && vP.w < 1.5) diffuseColor.rgb *= .82 + .3 * vn(vec2(vO.x * 1.3 + vO.y * 14., vO.z * 1.3 + vO.y * 9.)); else if (vP.w > 1.5 && vP.w < 2.5) { float a = atan(vO.x - sign(vO.x) * 9., vO.z + 5.); vec2 q = vec2(a * 2.6, vO.y * 1.5) + sign(vO.x) * 4.; float n = vn(q) * .65 + vn(q * 2.3 + 7.) * .35; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.42, .40, .24), smoothstep(.52, .56, n)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.86, .80, .60), smoothstep(.40, .36, n)); } else if (vP.w > 2.5) diffuseColor.rgb *= .84 + .32 * vn(vO.xz * 2.2 + vO.y * 1.7);`,
  fsN: 'roughnessFactor = vP.x; metalnessFactor = vP.y; totalEmissiveRadiance += diffuseColor.rgb * vP.z;' })); // 梧桐樹皮：一塊一塊剝落的米白、橄欖、灰褐
const glass = (fs, o = {}) => new T.ShaderMaterial({ transparent: true, depthWrite: false, premultipliedAlpha: true, fog: false, toneMapped: false, ...o.m, uniforms: { uTime: SHARED.uTime, ...(o.u || {}) },
  vertexShader: `varying vec2 vUv; uniform float uTime; ${o.vsHead || ''} void main(){ vUv = uv; vec3 p = position; ${o.vs || ''} gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.); }`, fragmentShader: `varying vec2 vUv; uniform float uTime; ${NOISE} ${o.fsHead || ''} void main(){ ${fs} }` });
const surf0 = R => new T.CylinderGeometry(R * 1.025, R * 1.025, R * 0.42, 28, 1, true); // 小木球的腰線
const mesh = (geo, mat, name, cast = true) => { const m = new T.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = true; m.name = name; return m; };

// ═════════ 球場 ═════════
const floorMat = () => once('floorM', () => toy({ vertexColors: false, roughness: 0.93, key: 'pq-floor', rim: 0.1, vsHead: 'varying vec3 vO;', vs: 'vO = position;', fsHead: `varying vec3 vO; ${NOISE}
  float peb(vec2 p, float k, float s, out float id){ vec2 g = p * k + s, f = floor(g); float b = 9.; id = 0.; for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 o = vec2(float(i), float(j)), c = f + o; vec2 d = o + .2 + .6 * vec2(h21(c), h21(c + 7.7)) - (g - f); float l = length(d) / (.22 + .3 * h21(c + 3.1)); if (l < b) { b = l; id = h21(c + 11.3); } } return b; }`, fs: `{ vec2 p = vO.xz; float a, b2; float w = fwidth(p.x);
    vec3 c = mix(vec3(.840, .640, .390), vec3(.900, .735, .490), vn(p * .7) * .7 + vn(p * 2.3) * .3);
    float d1 = peb(p, 5.2, 0., a), d2 = peb(p, 10.5, 4.3, b2); float s = 1. - smoothstep(.0, .05, w * .8); /* 遠看縮小時淡掉，不會閃 */
    c = mix(c, mix(vec3(.60, .47, .32), vec3(.90, .80, .62), a), smoothstep(1., .8, d1) * step(.62, a) * .8); c *= 1. - .13 * smoothstep(1.35, 1., d1) * smoothstep(.8, 1., d1) * step(.62, a); c = mix(c, mix(vec3(.55, .44, .32), vec3(.88, .79, .63), b2), smoothstep(1., .7, d2) * step(.45, b2) * .5);
    float t = uTime * .25; vec2 q = p + vec2(sin(t * 1.7) * .12, cos(t * 1.3) * .1); float n = vn(q * 1.1 + 3.) * .5 + vn(q * 2.6 + vec2(t * .2, 1.)) * .3 + vn(q * 5.5 - vec2(0., t * .3)) * .2; float ds = min(length((p - vec2(-7.2, -5.6)) * vec2(.8, 1.)) - 2.9, length((p - vec2(7.4, -6.)) * vec2(.8, 1.)) - 2.5); float sh = smoothstep(.10, -.10, ds + (n - .5) * 2.6) * smoothstep(.80, .66, vn(q * 3.4 + 20.)); c = mix(c, c * vec3(.56, .64, .84), sh * .85); /* 兩棵梧桐樹的樹蔭：只在後面兩個角落，葉縫漏下一點一點的陽光，慢慢晃 */
    diffuseColor.rgb = c; }` }));
export const POLES = [[-9.0, -4.8], [9.0, -4.8]]; // 兩棵梧桐樹（樹皮的著色器也用這兩個位置）
export class Court extends Prop {
  constructor({ hw = 7, hd = 4.7, cz = -1.7, homes = [], colors = [], homeZ = 5.05 } = {}) {
    super(); const r = rng32(8), p = new Parts(), X = hw + 0.17, Zz = hd + 0.17; const fl = (this.fl = mesh(new T.PlaneGeometry(hw * 2 + 0.2, hd * 2 + 0.2).rotateX(-PI / 2).translate(0, 0.012, cz), floorMat(), 'gravel', false));
    // 木框：一節一節的粗木頭，四個角有木樁
    for (const s of [-1, 1]) { const m = Math.round(hw / 1.2); for (let i = 0; i < m; i++) { const L = (2 * X) / m; p.add(G.box(L - 0.035, 0.26, 0.24, 0.07, 3), mx(-X + L * (i + 0.5), 0.12, cz + s * Zz), i % 2 ? WOOD : '#c48d55', { w: 1, r: 0.75 }); } for (let i = 0; i < 4; i++) { const L = (2 * Zz) / 4; p.add(G.box(0.24, 0.26, L - 0.035, 0.07, 3), mx(s * X, 0.12, cz - Zz + L * (i + 0.5)), i % 2 ? '#c48d55' : WOOD, { w: 1, r: 0.75 }); } for (const t of [-1, 1]) p.add(G.cyl(0.19, 0.2, 0.46, 16), mx(s * X, 0.2, cz + t * Zz), '#a56c3a', { w: 1, r: 0.7 }).add(G.ball(0.19, 16, 8), mx(s * X, 0.43, cz + t * Zz, 0, 0, 0, 1, 0.45, 1), '#cf9a62', { r: 0.6 }); }
    // 兩棵梧桐樹：站在球場後面兩側，樹皮一塊一塊的
    POLES.forEach(([x, z], k) => { const s = Math.sign(x), W = { w: 2, r: 0.85 }; p.add(G.lathe([[0.62, 0], [0.44, 0.25], [0.34, 0.9], [0.31, 2.2], [0.34, 3.2], [0.2, 3.9]], 18), mx(x, 0, z), '#a9a287', W); for (const [a, l, t] of [[s * 0.75, 1.7, 0.3], [-s * 0.62, 1.5, -0.2], [s * 0.1, 1.6, -0.55]]) p.add(G.cyl(0.12, 0.2, l, 10), mx(x, 3.0, z, t, 0, a).multiply(mx(0, l / 2, 0)), '#a9a287', W);
      for (const [dx, dy, dz, R] of [[0, 5.3, 0, 1.35], [1.5, 4.75, 0.2, 1.1], [-1.45, 4.8, -0.1, 1.05], [0.5, 4.7, 1.0, 0.95], [-0.6, 4.65, -1.1, 1.05], [0.8, 5.9, -0.5, 0.95], [-0.8, 5.85, 0.4, 0.9]]) p.add(G.puff(R, 2, 0.13, dx * 3 + k), mx(x + dx * s, dy, z + dz), r() < 0.5 ? '#5fae4a' : '#6fbd52', { top: '#a6db6c', w: 3, r: 0.9, ao: 0.25 }); });
    // 左右的長椅；右邊一個放球的木架和一條擦球布
    for (const s of [-1, 1]) { const x = s * (hw + 1.35), at = m => mx(x, 0, cz + 1.6, 0, -s * PI / 2).multiply(m); for (let i = 0; i < 3; i++) p.add(G.box(2.1, 0.09, 0.17, 0.04), at(mx(0, 0.5, -0.2 + i * 0.2)), '#3f7f5f', { w: 1, r: 0.5 }); for (let i = 0; i < 2; i++) p.add(G.box(2.1, 0.17, 0.08, 0.04), at(mx(0, 0.75 + i * 0.22, -0.32 - i * 0.04, -0.15)), '#3f7f5f', { w: 1, r: 0.5 }); for (const t of [-0.85, 0.85]) p.add(G.box(0.1, 0.5, 0.5, 0.04), at(mx(t, 0.25, -0.02)), '#3b4a5c', { r: 0.4 }).add(G.box(0.1, 0.62, 0.09, 0.04), at(mx(t, 0.72, -0.36, -0.15)), '#3b4a5c', { r: 0.4 }); }
    { const x = hw + 1.3, z = cz - 1.0; for (const t of [-1, 1]) p.add(G.box(0.1, 0.95, 0.1, 0.03), mx(x, 0.47, z + t * 0.62), WOOD, { w: 1 }); for (const y of [0.32, 0.72]) { p.add(G.box(0.42, 0.07, 1.35, 0.03), mx(x, y, z), '#cf9a62', { w: 1 }); for (let i = 0; i < 4; i++) p.add(G.ball(0.14, 14, 10), mx(x, y + 0.17, z - 0.48 + i * 0.32), STEEL, { m: 0.6, r: 0.28 }); } p.add(G.box(0.46, 0.03, 0.4, 0.012), mx(x, 1.0, z + 0.62, 0, 0, 0.06), '#fff8ea', { r: 0.9 }).add(G.box(0.03, 0.34, 0.4, 0.012), mx(x - 0.23, 0.84, z + 0.62), '#4cb8ff', { r: 0.9 }); }
    // 毛孩腳下的投擲圈：圓圓的塑膠圈（正式比賽真的會用）
    homes.forEach((x, i) => p.add(G.tor(0.6, 0.055, 8, 40), mx(x, 0.05, homeZ, PI / 2), colors[i], { r: 0.35, e: 0.18 }));
    this.st = mesh(p.done(), propMat(), 'court'); this.g.add(fl, this.st);
  }
  dispose() { super.dispose(); this.fl.geometry.dispose(); this.st.geometry.dispose(); }
}

// ═════════ 鐵球 ═════════
const MAXB = 32, ballMat = () => once('ballM', () => toy({ vertexColors: false, color: STEEL, rim: 1.4, key: 'pq-ball', vsHead: 'attribute vec4 iC; varying vec4 vC; varying vec3 vO;', vs: 'vC = iC; vO = position;', fsHead: 'varying vec4 vC; varying vec3 vO; float pqB = 0.;', fs: `{ vec3 n = normalize(vO); float y = abs(n.y), w = fwidth(n.y) + .012; float band = max(1. - smoothstep(.27 - w, .27 + w, y), smoothstep(.93 - w, .93 + w, y)); float gr = max(1. - smoothstep(.016, .016 + w, abs(y - .30)), max(1. - smoothstep(.012, .012 + w, abs(y - .62)), 1. - smoothstep(.014, .014 + w, abs(y - .915)))); diffuseColor.rgb = mix(diffuseColor.rgb, ${lin(GROOVE)} * .7, gr); diffuseColor.rgb = mix(diffuseColor.rgb, vC.rgb, band); pqB = band; }`,
  fsN: 'roughnessFactor = mix(.24, .42, pqB); metalnessFactor = mix(.45, .0, pqB); totalEmissiveRadiance += diffuseColor.rgb * mix(.20, .22, pqB) + vec3(1., .8, .35) * vC.w;' }));
export class Boules extends Prop {
  constructor(R = 0.31) { super(); this.R = R; const g = new T.SphereGeometry(R, 24, 18); this.C = new T.InstancedBufferAttribute(new Float32Array(MAXB * 4), 4); this.C.setUsage(T.DynamicDrawUsage); g.setAttribute('iC', this.C); const im = (this.im = new T.InstancedMesh(g, ballMat(), MAXB)); im.instanceMatrix.setUsage(T.DynamicDrawUsage); im.castShadow = im.receiveShadow = true; im.frustumCulled = false; im.count = 0; im.name = 'boules'; this.g.add(im); this.q = new Map(); this.n = 0; }
  begin() { this.n = 0; for (const o of this.q.values()) o.on = false; }
  add(key, x, y, z, rgb, glow = 0, s = 1) { // y：球底離地多高。轉多少從移動的距離自己算
    if (this.n >= MAXB) return; let o = this.q.get(key); if (!o) { o = { x, z, q: new T.Quaternion().setFromEuler(E1.set(0.5 + (this.q.size % 5) * 0.23, this.q.size * 1.9, 0.35)) }; this.q.set(key, o); } o.on = true; const dx = x - o.x, dz = z - o.z, d = Math.hypot(dx, dz); if (d > 1e-4 && d < 1.5) { Q1.setFromAxisAngle(V1.set(dz / d, 0, -dx / d), d / this.R / (y > 0.05 ? 3 : 1)); o.q.premultiply(Q1).normalize(); } o.x = x; o.z = z;
    M1.compose(V1.set(x, y + this.R * s, z), o.q, S1.setScalar(s)); const i = this.n++; M1.toArray(this.im.instanceMatrix.array, i * 16); this.C.array.set([rgb[0], rgb[1], rgb[2], glow], i * 4);
  }
  end() { for (const [k, o] of this.q) if (!o.on) this.q.delete(k); this.im.count = this.n; this.im.visible = this.n > 0; this.im.instanceMatrix.needsUpdate = this.C.needsUpdate = true; }
  dispose() { super.dispose(); this.im.geometry.dispose(); this.im.dispose(); }
}

// ═════════ 小木球：原木色＋白色描邊＋一條亮綠腰線（八個玩家色都沒有的顏色）；上方一支永遠畫在最前面的箭頭 ═════════
const pinMat = () => once('pinM', () => new T.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, premultipliedAlpha: true, fog: false, toneMapped: false, uniforms: { uK: { value: 1 } }, vertexShader: 'varying vec2 q; void main(){ q = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: `varying vec2 q; uniform float uK; float box(vec2 p, vec2 b, float r){ vec2 d = abs(p) - b + r; return length(max(d, 0.)) + min(max(d.x, d.y), 0.) - r; }
    float tri(vec2 p){ p.x = abs(p.x); vec2 n = normalize(vec2(.62, -.52)); return max(dot(p - vec2(0., .10), n), p.y - .62) - .03; }
    void main(){ float d = min(tri(q), box(q - vec2(0., .86), vec2(.20, .30), .06)), w = fwidth(q.x) * 1.2; vec3 c = ${lin(LIME)}; c = mix(c, vec3(1.), smoothstep(-.075 - w, -.075, d)); c = mix(c, ${lin('#1b2440')}, smoothstep(-w, 0., d)); float a = smoothstep(.075, .075 - w, d) * uK; gl_FragColor = vec4(c * a, a); }` }));
export class Cochon extends Prop {
  constructor(R = 0.2) {
    super(); this.R = R; const a = new Parts(); a.add(G.ball(R, 22, 16), null, JACK, { r: 0.45, e: 0.18, w: 1 }).add(surf0(R), null, LIME, { r: 0.4, e: 0.45 }); this.b = mesh(a.done(), propMat(), 'cochonnet');
    this.o = mesh(new T.SphereGeometry(R * 1.2, 22, 16), once('outM', () => new T.MeshBasicMaterial({ color: '#fffaf0', side: T.BackSide, fog: false })), 'outline', false); this.o.receiveShadow = false;
    this.f = mesh(new T.PlaneGeometry(1.5, 1.6).translate(0, 0.6, 0), pinMat(), 'pin', false); this.f.receiveShadow = false; this.f.renderOrder = 30; this.g.add(this.b, this.o, this.f); this.x = this.z = 0; this.k = 0;
  }
  update(dt, t, c, flag = 1, cam = null) { // flag：要不要顯示箭頭；cam：箭頭要正面對著的鏡頭
    const dx = c.x - this.x, dz = c.z - this.z, d = Math.hypot(dx, dz); if (d > 1e-4 && d < 1.5) { Q1.setFromAxisAngle(V1.set(dz / d, 0, -dx / d), d / this.R); this.b.quaternion.premultiply(Q1).normalize(); } this.x = c.x; this.z = c.z; this.k = damp(this.k, flag, 9, dt); this.b.position.set(c.x, c.y + this.R, c.z); this.o.position.copy(this.b.position); this.f.visible = this.k > 0.03; this.f.scale.setScalar(this.k * 0.92); this.f.position.set(c.x, c.y + this.R * 2 + 0.06 + 0.12 * Math.abs(Math.sin(t * 3)), c.z); if (cam) this.f.quaternion.copy(cam.quaternion);
  }
  dispose() { super.dispose(); for (const m of [this.b, this.o, this.f]) m.geometry.dispose(); }
}

// ═════════ 名次小牌子：第五名以後的「5」「6」…貼在自己的球上（永遠畫在最前面） ═════════
const numMat = n => once('num' + n, () => { const c = document.createElement('canvas'); c.width = c.height = 128; const q = c.getContext('2d'), t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; q.beginPath(); q.arc(64, 64, 56, 0, TAU); q.fillStyle = '#102449'; q.fill(); q.lineWidth = 7; q.strokeStyle = '#fffaf0'; q.stroke(); q.fillStyle = '#fffaf0'; q.font = '900 82px "YLY Num", "YLY", sans-serif'; q.textAlign = 'center'; q.textBaseline = 'middle'; q.fillText(String(n), 64, 69); return new T.MeshBasicMaterial({ map: t, transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false }); });
export class Ranks extends Prop {
  constructor() { super(); this.geo = new T.PlaneGeometry(0.46, 0.46); this.L = []; }
  show(n, x, z) { const m = new T.Mesh(this.geo, numMat(n)); m.position.set(x, 0.42, z); m.renderOrder = 31; m.name = 'rank'; m.scale.setScalar(0.001); this.g.add(m); this.L.push({ m, t: 0 }); }
  update(dt, cam) { let k = 0; for (const o of this.L) { o.t += dt; if (o.t > 1.7) { this.g.remove(o.m); continue; } this.L[k++] = o; if (cam) o.m.quaternion.copy(cam.quaternion); o.m.scale.setScalar(Math.max(0.001, back(o.t / 0.22) * (1 - smooth(1.45, 1.7, o.t)))); } this.L.length = k; }
  dispose() { super.dispose(); this.geo.dispose(); }
}

// ═════════ 捲尺 ═════════
export class Tapes extends Prop {
  constructor() {
    super(); const g = new T.PlaneGeometry(1, 1, 24, 1).rotateX(-PI / 2).translate(0.5, 0, 0); this.L = new T.InstancedBufferAttribute(new Float32Array(8 * 2), 2); g.setAttribute('iL', this.L);
    const m = once('tapeM', () => glass('float x = vUv.x * vL.x, w = fwidth(x) + .002, y = vUv.y; vec3 c = vec3(1., .80, .10); float a = abs(fract(x / .25 + .5) - .5) * .25, b = abs(fract(x / .0625 + .5) - .5) * .0625; float k = max((1. - smoothstep(.012, .012 + w, a)) * step(y, .62), (1. - smoothstep(.006, .006 + w, b)) * step(y, .34)); c = mix(c, vec3(.10, .07, .16), k); c = mix(c, vec3(.80, .08, .12), step(vL.x - .07, x)); float e = smoothstep(.0, .06, y) * smoothstep(1., .94, y); c = mix(vec3(.55, .35, .02), c, e); gl_FragColor = vec4(c, 1.);', { m: { side: T.DoubleSide, transparent: false, depthWrite: true }, vsHead: 'attribute vec2 iL; varying vec2 vL;', vs: 'vL = iL; float s = p.x; p = (instanceMatrix * vec4(p, 1.)).xyz; p.y -= sin(s * 3.1416) * .1 * iL.y;', fsHead: 'varying vec2 vL;' }));
    const im = (this.im = new T.InstancedMesh(g, m, 8)); im.frustumCulled = false; im.count = 0; im.name = 'tape'; this.g.add(im); this.n = 0;
  }
  begin() { this.n = 0; }
  add(x0, z0, x1, z1, u) { const dx = x1 - x0, dz = z1 - z0, d = Math.hypot(dx, dz) * u; if (d < 0.05 || this.n >= 8) return; const i = this.n++; M1.compose(V1.set(x0, 0.7 + i * 0.012, z0), Q1.setFromAxisAngle(UP, Math.atan2(-dz, dx)), S1.set(d, 1, 0.24)); M1.toArray(this.im.instanceMatrix.array, i * 16); this.L.setXY(i, d, Math.min(1, d)); }
  end() { this.im.count = this.n; this.im.visible = this.n > 0; this.im.instanceMatrix.needsUpdate = this.L.needsUpdate = true; }
  dispose() { super.dispose(); this.im.geometry.dispose(); this.im.dispose(); }
}

// ═════════ 裁判：一隻圓滾滾的刺蝟，掛著哨子、手上拿捲尺 ═════════
export class Umpire extends Prop {
  constructor(x = -8, z = -4) {
    super(); this.home = [x, z]; this.x = x; this.z = z; this.yaw = 0.7; this.t = 0; this.thr = 9; this.hop = 0; const p = new Parts(), SK = '#f1d3a6', SP = '#7a5238', q = { r: 0.7 };
    p.add(G.ball(0.46, 26, 20), mx(0, 0.52, 0, 0, 0, 0, 1, 1.02, 0.94), SK, q); p.add(G.ball(0.5, 26, 18), mx(0, 0.62, -0.1, 0, 0, 0, 1.0, 1.06, 0.94), SP, q); // 肚子、背上的刺殼
    p.add(G.ball(0.4, 26, 20), mx(0, 1.12, 0.08, 0, 0, 0, 1.04, 0.92, 0.95), SK, q); p.add(G.ball(0.44, 26, 18), mx(0, 1.2, -0.08, 0, 0, 0, 1.06, 0.98, 0.95), SP, q);
    const r = rng32(5); for (let i = 0; i < 120; i++) { const u = (i + 0.5) / 120, a = i * 2.39996, y = 1 - 1.75 * u, s = Math.sqrt(Math.max(0, 1 - y * y)), dx = Math.cos(a) * s, dz = Math.sin(a) * s; if (dz > 0.18 + 0.5 * Math.max(0, y)) continue; const up = i % 2, R = up ? 0.42 : 0.48, cy = up ? 1.2 : 0.62, n = new T.Vector3(dx, y + 0.12, dz - 0.15).normalize(); p.add(G.cone(0.075, 0.2, 7), new T.Matrix4().compose(new T.Vector3(dx * R, cy + y * R * 0.96, -0.08 + dz * R * 0.94), new T.Quaternion().setFromUnitVectors(UP, n), new T.Vector3(1, 0.9 + r() * 0.3, 1)), r() < 0.4 ? '#a67a55' : '#8e6244', { top: '#e8cfa8', r: 0.8 }); }
    p.add(G.ball(0.19, 18, 12), mx(0, 1.03, 0.44, 0, 0, 0, 1, 0.8, 0.95), '#f8e2bf', q).add(G.ball(0.085, 14, 10), mx(0, 1.09, 0.62, 0, 0, 0, 1.15, 0.9, 0.9), INK, { r: 0.2 }); for (const s of [-1, 1]) { p.add(G.ball(0.058, 14, 10), mx(s * 0.175, 1.2, 0.41, 0, 0, 0, 0.9, 1.25, 0.6), INK, { r: 0.2 }).add(G.ball(0.02, 8, 6), mx(s * 0.175 - 0.018, 1.23, 0.45), '#ffffff', { e: 0.6 }).add(G.ball(0.07, 10, 8), mx(s * 0.29, 1.06, 0.35, 0, s * 0.6, 0, 1, 0.65, 0.35), '#ff9d8c', { r: 0.7 }).add(G.ball(0.11, 14, 10), mx(s * 0.3, 1.47, 0.06, 0, 0, 0, 1, 1, 0.6), SK, q).add(G.ball(0.07, 10, 8), mx(s * 0.3, 1.47, 0.115, 0, 0, 0, 1, 1, 0.4), '#e9a28c', q).add(G.ball(0.15, 14, 9), mx(s * 0.19, 0.07, 0.1, 0, 0, 0, 1, 0.55, 1.35), '#c99a6c', q); }
    p.add(G.tor(0.36, 0.045, 8, 30), mx(0, 0.86, 0.04, PI / 2 + 0.12, 0, 0, 1, 1, 1), '#2f9e8f', { r: 0.4 }).add(G.cyl(0.075, 0.075, 0.1, 16), mx(0, 0.68, 0.45, 0, 0, PI / 2), '#ffd23f', { r: 0.25, m: 0.4 }).add(G.box(0.07, 0.06, 0.14, 0.02), mx(0, 0.72, 0.53), '#ffd23f', { r: 0.25, m: 0.4 }); // 哨子和掛繩
    this.body = mesh(p.done(), propMat(), 'umpire'); const arm = tape => { const a = new Parts(); a.add(G.cap(0.085, 0.24, 6, 12), mx(0, -0.15, 0), SK, q).add(G.ball(0.1, 12, 9), mx(0, -0.32, 0), '#c99a6c', q); if (tape) a.add(G.cyl(0.17, 0.17, 0.12, 24), mx(0, -0.42, 0.06, 0, 0, PI / 2), '#ffcf33', { r: 0.3 }).add(G.cyl(0.08, 0.08, 0.135, 16), mx(0, -0.42, 0.06, 0, 0, PI / 2), INK, { r: 0.4 }); return a.done(); }; this.aL = mesh(arm(true), propMat(), 'armL'); this.aR = mesh(arm(false), propMat(), 'armR'); this.aL.position.set(0.42, 0.84, 0.1); this.aR.position.set(-0.42, 0.84, 0.1); this.tilt = new T.Group(); this.tilt.add(this.body, this.aL, this.aR); this.g.add(this.tilt); this.g.scale.setScalar(1.08); this.place();
  }
  toss() { this.thr = 0; }
  place() { this.g.position.set(this.x, 0, this.z); this.g.rotation.y = this.yaw; }
  update(dt, t, o = NONE) { // at：要去哪 [x, z]（不給就回家）；look：看哪裡；meas：正在量；cheer
    const [tx, tz] = o.at || this.home, dx = tx - this.x, dz = tz - this.z, d = Math.hypot(dx, dz), v = Math.min(d / Math.max(dt, 1e-3), d > 0.06 ? 11 : 0); if (v) { this.x += (dx / d) * v * dt; this.z += (dz / d) * v * dt; this.hop += dt * 11; } else this.hop = 0; const w = v ? Math.atan2(dx, dz) : o.meas ? 0 : o.look ? Math.atan2(o.look[0] - this.x, o.look[1] - this.z) : 0.6; this.yaw = angDamp(this.yaw, w, 12, dt); this.place(); this.thr += dt; const j = Math.abs(Math.sin(this.hop)), u = this.thr, sw = u < 0.6 ? Math.sin(sat(u / 0.3) * PI) * 1.9 + (u > 0.3 ? 0 : 0) : 0, ch = o.cheer ? 1 : 0; this.ck = damp(this.ck || 0, ch, 12, dt); this.mk = damp(this.mk || 0, o.meas && !v ? 1 : 0, 10, dt);
    const br = Math.sin(t * 2.4) * 0.018, cj = this.ck * Math.abs(Math.sin(t * 9)) * 0.22; this.tilt.position.y = j * 0.26 + cj; this.tilt.scale.set(1 - br * 0.5, 1 + br + (v ? (j - 0.5) * 0.08 : 0), 1 - br * 0.5); this.tilt.rotation.x = 0.2 * this.mk * (1 - this.ck) + (v ? 0.12 : 0); this.aR.rotation.set(-sw * 1.2 - this.ck * 2.7 - 0.6 * this.mk * (1 - this.ck), 0, -0.35 - this.ck * 0.3 + br * 3); this.aL.rotation.set(-0.35 - this.ck * 2.4 - 0.75 * this.mk * (1 - this.ck), 0, 0.35 + this.ck * 0.3 - br * 3);
  }
  dispose() { super.dispose(); for (const m of [this.body, this.aL, this.aR]) m.geometry.dispose(); }
}

// ═════════ 地上的記號 ═════════
const ND = 320;
export class Decals extends Prop { // 種類：0 影子、1 高拋的落點圈（細線）、2 平射的箭頭、3 小點、4 往外擴的光圈、5 細圈（離小木球多遠）、6 腳下的粗圈
  constructor() {
    super(); const g = new T.PlaneGeometry(2, 2).rotateX(-PI / 2); this.A = new T.InstancedBufferAttribute(new Float32Array(ND * 3), 3); this.A.setUsage(T.DynamicDrawUsage); g.setAttribute('iA', this.A); this.n = 0; this.w = [];
    const im = (this.im = new T.InstancedMesh(g, once('decalM', () => glass(`float r = length(q), w = fwidth(r) + .001, a = 0., add = 0., K = vA.x; vec3 c = vC, cream = vec3(1., .96, .88);
      if (K < .5) { a = .5 * smoothstep(1., .2, r); c = vec3(.09, .05, .07); }
      else if (K < 1.5) { float th = max(mix(.06, .10, vA.z), w * 1.6); a = smoothstep(1., 1. - w, r) * smoothstep(1. - th - w, 1. - th, r); a = max(a, (1. - smoothstep(.07, .07 + w, r)) * .9); a *= .85; } /* 落點圈：細線、不填色，中心一個小點 */
      else if (K < 2.5) { float y = q.y * .5 + .5, f = fwidth(q.y) + .002, X = abs(q.x), h = (1. - y) / .45 * .98; float sh = step(y, .56) * (1. - smoothstep(.36, .36 + f, X)) * smoothstep(.0, .2, y), hd = step(.55, y) * (1. - smoothstep(0., f * 2., X - h)); a = max(sh * (.6 + .4 * step(.5, fract(y * 5. - uTime * 3.))), hd); c = mix(c, cream, max(hd * smoothstep(-.26 - f, -.26 + f, X - h), sh * smoothstep(.22, .22 + f, X)) * .9); }
      else if (K < 3.5) { a = smoothstep(1., 1. - w * 2., r); }
      else if (K < 4.5) { float t = vA.z, i = mix(.55, .94, t); a = smoothstep(1., 1. - w * 2., r) * smoothstep(i - .1, i + .06, r); add = .3; }
      else if (K < 5.5) { float th = vA.z; a = (1. - smoothstep(th, th + w * 1.5, abs(r - 1. + th + w * 1.5))); }
      else { a = smoothstep(1., 1. - w * 2., r) * smoothstep(.76 - w, .76 + w, r); a = max(a, .35 * smoothstep(1., .5, r)); }
      a *= vA.y; gl_FragColor = vec4(c * a, a * (1. - add));`, { m: { polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }, vsHead: 'attribute vec3 iA; varying vec3 vC, vA; varying vec2 q;', vs: 'vC = instanceColor; vA = iA; q = p.xz; p = (instanceMatrix * vec4(p, 1.)).xyz;', fsHead: 'varying vec3 vC, vA; varying vec2 q;' })), ND));
    im.instanceColor = new T.InstancedBufferAttribute(new Float32Array(ND * 3), 3); im.instanceMatrix.setUsage(T.DynamicDrawUsage); im.instanceColor.setUsage(T.DynamicDrawUsage); im.frustumCulled = false; im.renderOrder = 1; im.count = 0; im.name = 'decals'; this.g.add(im);
  }
  add(kind, x, z, r, rgb, a = 1, e = 0, len = r, yaw = 0) { if (this.n >= ND || a <= 0.004) return; const i = this.n++; M1.compose(V1.set(x, 0.026, z), Q1.setFromAxisAngle(UP, yaw), S1.set(r, 1, len)); M1.toArray(this.im.instanceMatrix.array, i * 16); this.im.instanceColor.array.set(rgb, i * 3); this.A.array.set([kind, a, e], i * 3); }
  wave(x, z, r, rgb, life = 0.5, boost = 1) { this.w.push({ x, z, r, rgb, t: 0, life, boost }); }
  begin() { this.n = 0; }
  end(dt) { let k = 0; for (const q of this.w) { q.t += dt; const u = q.t / q.life; if (u >= 1) continue; this.w[k++] = q; this.add(4, q.x, q.z, q.r * (0.25 + 0.75 * (1 - (1 - u) ** 3)), q.rgb, (1 - u) ** 0.8 * q.boost, u); } this.w.length = k; const im = this.im; im.count = this.n; im.visible = this.n > 0; im.instanceMatrix.needsUpdate = im.instanceColor.needsUpdate = this.A.needsUpdate = true; }
  dispose() { super.dispose(); this.im.geometry.dispose(); this.im.dispose(); }
}

// ═════════ 特效：礫石、星星、火花、軌跡 ═════════
class Swarm { // 一種粒子一個 InstancedMesh；粒子物件一開始就建好，放特效時只改數字
  constructor(g, geo, mat, n, cast = false) { const im = (this.im = new T.InstancedMesh(geo, mat, n)); im.instanceColor = new T.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3); im.instanceMatrix.setUsage(T.DynamicDrawUsage); im.instanceColor.setUsage(T.DynamicDrawUsage); im.castShadow = cast; im.frustumCulled = false; im.count = 0; im.visible = false; g.add(im); this.i = 0; this.p = Array.from({ length: n }, () => ({ t: 1, life: 0 })); }
  next(life, rgb, s) { const p = this.p[this.i]; this.i = (this.i + 1) % this.p.length; return Object.assign(p, { t: 0, life, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, g: 9, d: 1, s, a: 0, w: 0, r: rgb[0], gg: rgb[1], b: rgb[2] }); }
  update(dt) {
    let c = 0; const A = this.im.instanceMatrix.array, B = this.im.instanceColor.array; for (const p of this.p) { p.t += dt; if (p.t >= p.life) continue; const u = p.t / p.life, k = Math.exp(-p.d * dt); p.vy -= p.g * dt; p.vx *= k; p.vz *= k; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.y < p.s && p.g) { p.y = p.s; p.vy *= -0.35; p.vx *= 0.7; p.vz *= 0.7; p.w *= 0.6; } p.a += p.w * dt; const s = p.s * smooth(0, 0.06, u) * (1 - smooth(0.6, 1, u));
      M1.compose(V1.set(p.x, p.y, p.z), Q1.setFromEuler(E1.set(-0.55, 0, p.a)), S1.setScalar(s)); M1.toArray(A, c * 16); B[c * 3] = p.r; B[c * 3 + 1] = p.gg; B[c * 3 + 2] = p.b; c++; }
    this.im.count = c; this.im.visible = c > 0; if (c) this.im.instanceMatrix.needsUpdate = this.im.instanceColor.needsUpdate = true;
  }
}
const GR = ['#d9b98a', '#efd9b2', '#b9966a', '#f7ead0'].map(tint), GOLD = tint('#ffcf33'), WH = tint('#fffaf0');
export class Fx extends Prop {
  constructor() { super(); this.r = rng32(23); const inst = (k, e, o) => once('fx-' + k, () => toy({ vertexColors: false, key: 'pq-' + k, roughness: 0.6, rim: 1, fsN: `totalEmissiveRadiance += diffuseColor.rgb * ${e};`, ...o }));
    this.peb = new Swarm(this.g, once('peb', () => new T.IcosahedronGeometry(1, 0)), inst('peb', '.1'), 220); this.star = new Swarm(this.g, once('star', () => { const s = new T.Shape(); for (let i = 0; i < 10; i++) { const a = (i * PI) / 5 + PI / 2, R = i % 2 ? 0.5 : 1; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * R, Math.sin(a) * R); } return new T.ExtrudeGeometry(s, { depth: 0.2, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.1, bevelSegments: 1 }).translate(0, 0, -0.1); }), inst('star', '.4'), 60); this.dot = new Swarm(this.g, once('dot', () => new T.SphereGeometry(1, 8, 6)), once('fx-dot', () => new T.MeshBasicMaterial({ fog: false })), 260); this.all = [this.peb, this.star, this.dot]; }
  gravel(x, z, n, v, dx = 0, dz = 0) { const r = this.r; for (let i = 0; i < n; i++) { const p = this.peb.next(0.5 + r() * 0.4, GR[i % 4], 0.03 + r() * 0.04), a = r() * TAU, q = v * (0.3 + r() * 0.7); p.x = x + Math.sin(a) * 0.15; p.z = z + Math.cos(a) * 0.15; p.y = 0.08; p.vx = Math.sin(a) * q + dx * v * 0.9; p.vz = Math.cos(a) * q + dz * v * 0.9; p.vy = (1.6 + r() * 2.2) * (0.6 + v * 0.22); p.g = 14; p.w = (r() - 0.5) * 20; } }
  stars(x, y, z, cols, n, v, s = 0.13) { const r = this.r; for (let i = 0; i < n; i++) { const p = this.star.next(0.6 + r() * 0.4, cols[i % cols.length], s * (0.7 + r() * 0.6)), a = (i / n) * TAU + r(); p.x = x; p.y = y; p.z = z; p.vx = Math.sin(a) * v * (0.5 + r() * 0.6); p.vz = Math.cos(a) * v * (0.5 + r() * 0.6); p.vy = 4 + r() * 3; p.g = 12; p.a = r() * 6; p.w = (r() - 0.5) * 12; } }
  spark(x, y, z, n, v) { const r = this.r; for (let i = 0; i < n; i++) { const p = this.dot.next(0.18 + r() * 0.16, i % 2 ? GOLD : WH, 0.045), a = r() * TAU, q = v * (0.5 + r() * 0.7); p.x = x; p.y = y; p.z = z; p.vx = Math.sin(a) * q; p.vz = Math.cos(a) * q; p.vy = 1 + r() * 2.5; p.g = 6; p.d = 3; } }
  trail(x, y, z, rgb, s = 0.09, life = 0.32) { const p = this.dot.next(life, rgb, s); p.x = x; p.y = y; p.z = z; p.g = 0; }
  update(dt) { for (const s of this.all) s.update(dt); }
  dispose() { super.dispose(); for (const s of this.all) s.im.dispose(); }
}
export { tint, LIME };

// 第一次選到這個設施時先把材質編譯好
export function warm(stage) {
  const g = new T.Group(), c = new Court({ homes: [0], colors: ['#ff4d4d'] }), b = new Boules(), j = new Cochon(), t = new Tapes(), u = new Umpire(), d = new Decals(), f = new Fx(), n = new Ranks(), all = [c, b, j, t, u, d, f, n]; for (let i = 5; i < 9; i++) n.show(i, 0, 0); b.begin(); b.add(1, 0, 0, 0, [1, 0, 0]); b.end(); j.update(0.1, 0, { x: 0, y: 0, z: 0 }); t.begin(); t.add(0, 0, 1, 0, 1); t.end(); d.begin(); d.add(1, 0, 0, 1, [1, 0, 0]); d.end(0.01); f.gravel(0, 0, 4, 1); f.stars(0, 1, 0, [GOLD], 2, 1); f.spark(0, 1, 0, 2, 1); f.update(0.05);
  for (const p of all) { p.g.traverse(o => { o.visible = true; }); g.add(p.g); } const rt = stage.r.getRenderTarget(); stage.scene.add(g); stage.r.setRenderTarget(stage.pipe.main || null); stage.r.compile(stage.scene, stage.dir.cam); stage.r.setRenderTarget(rt); stage.scene.remove(g); for (const p of all) p.dispose();
}
