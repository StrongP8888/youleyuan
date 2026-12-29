// 彈珠足球的球場、球和特效。介面見 docs/API.md「core/ballkit.js」。
// 角度的算法跟毛孩的面向一樣：角度 a 的方向是 (sin a, cos a)，a = 0 朝 +Z（鏡頭這一側）、a = π 朝北。
// 做法：
// ・草皮、中圈、門前區、球門裡的地面全部畫在一片圓盤的材質裡；外牆、門柱、燈、網架併成一個硬的網格；八個網子併成一個半透明網格。頭像牌的牌面是第四個網格，所以整座球場最多畫 4 次。
// ・「第幾個球門」存在頂點屬性裡，進球的閃光、網子鼓起來用一個長度 8 的 uniform 陣列餵進去。
// ・材質用完還回池子（borrow／giveBack），下一場不用重編著色器。
import { T, SHARED } from './stage.js';
import { toy, G, mx, NOISE } from './geo.js';
import { CANDY } from './theme.js';
import { TAU, sat, clamp, lerp, smooth, back, damp, rng32 } from './util.js';

const PI = Math.PI, MAX = 8, C1 = new T.Color(), C2 = new T.Color(), V1 = new T.Vector3(), Q1 = new T.Quaternion(), M1 = new T.Matrix4(), S1 = new T.Vector3(), E1 = new T.Euler(), NONE = {};
const CREAM = '#fff3dc';
const lin = hex => { C1.set(hex); return `vec3(${C1.r.toFixed(4)}, ${C1.g.toFixed(4)}, ${C1.b.toFixed(4)})`; };
const mixHex = (a, b, t) => '#' + C1.set(a).lerp(C2.set(b), t).getHexString();
// 共用資源：第一次用到才建，之後一直留著。標上 shared，外面整批清場景時才不會誤刪
const bag = new Map(), once = (k, fn) => { if (!bag.has(k)) { const o = fn(); (o.userData ||= {}).shared = true; bag.set(k, o); } return bag.get(k); };
const free = new Map();
function borrow(key, make) { const l = free.get(key); if (l?.length) return l.pop(); const m = make(); m.userData = { ...m.userData, key, shared: true }; return m; }
function giveBack(m) { if (!m) return; const k = m.userData.key; if (!free.has(k)) free.set(k, []); if (!free.get(k).includes(m)) free.get(k).push(m); }

// ───────── 零件合併：每個頂點帶 aP（金屬度、粗糙度、自發光、旗標）與 aI（第幾個球門） ─────────
class Parts {
  constructor() { this.l = []; }
  add(geo, m, c, p = NONE) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone(); for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    g.computeBoundingBox(); const y0 = g.boundingBox.min.y, h = g.boundingBox.max.y - y0 || 1, q = g.attributes.position, n = q.count, a = new Float32Array(n * 3), b = new Float32Array(n * 4), d = new Float32Array(n).fill(p.i ?? 0); C1.set(c);
    for (let i = 0; i < n; i++) { const k = p.ao ? lerp(1 - p.ao, 1, smooth(0, 0.6, (q.getY(i) - y0) / h)) : 1; a[i * 3] = C1.r * k; a[i * 3 + 1] = C1.g * k; a[i * 3 + 2] = C1.b * k; b.set([p.m ?? 0, p.r ?? 0.35, p.e ?? 0, p.w ?? 0], i * 4); }
    g.setAttribute('color', new T.BufferAttribute(a, 3)); g.setAttribute('aP', new T.BufferAttribute(b, 4)); g.setAttribute('aI', new T.BufferAttribute(d, 1)); if (m) g.applyMatrix4(m); this.l.push(g); return this;
  }
  done() { const g = T.mergeGeometries(this.l, false); g.computeBoundingSphere(); return g; }
}
// 參數曲面：fn(u, v, out)；u 方向首尾相接
function surf(nu, nv, fn) {
  const p = [], id = []; for (let j = 0; j <= nv; j++) for (let i = 0; i < nu; i++) { fn(i / nu, j / nv, V1); p.push(V1.x, V1.y, V1.z); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * nu + i, b = j * nu + ((i + 1) % nu), c = a + nu, d = b + nu; id.push(a, c, b, b, c, d); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setIndex(id); g.computeVertexNormals(); return g;
}
const pw = (v, e) => Math.sign(v) * Math.abs(v) ** e;
const SATU = '\n#ifndef saturate\n#define saturate(a) clamp(a, 0., 1.)\n#endif\n';
const DECAL = { polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 };
// 著色器材質：輸出「預乘透明度」（a > 0 是遮色、a = 0 是加亮）
const glass = (fs, o = {}) => new T.ShaderMaterial({
  transparent: true, depthWrite: false, premultipliedAlpha: true, fog: false, toneMapped: false, ...o.m, uniforms: { uTime: SHARED.uTime, ...(o.u || {}) },
  vertexShader: `varying vec2 vUv; varying vec3 vO; uniform float uTime; ${o.vsHead || ''} void main(){ vUv = uv; vO = position; vec3 p = position; ${o.vs || ''} vec4 mv = modelViewMatrix * vec4(p, 1.); ${o.mv || ''} gl_Position = projectionMatrix * mv; ${o.end || ''} }`,
  fragmentShader: `varying vec2 vUv; varying vec3 vO; uniform float uTime; ${SATU} ${NOISE} ${o.fsHead || ''} void main(){ ${fs} }`,
});
class Prop { constructor() { this.g = new T.Group(); this.ph = (Prop.n = (Prop.n + 0.618) % 1) * 20; } update() {} dispose() { this.g.parent?.remove(this.g); } }
Prop.n = 0;

// ═════════ 球場 ═════════
const DEEP = 1.3; // 網兜多深
const goalU = () => ({ uR: { value: 6 }, uN: { value: 0 }, uFin: { value: 0 }, uG: { value: Array.from({ length: MAX }, () => new T.Vector4()) }, uC: { value: Array.from({ length: MAX }, () => new T.Color()) } }); // uG：x 角度、y 半開口、z 閃光 0～1（黃金球 0～2）、w 網子鼓起多少
const arr = `uniform float uR, uFin; uniform int uN; uniform vec4 uG[${MAX}]; uniform vec3 uC[${MAX}];`;

const turfMat = u => toy({ vertexColors: false, roughness: 0.88, key: 'bk-turf', rim: 0.12, u, vsHead: 'varying vec3 vO;', vs: 'vO = position;', fsHead: `varying vec3 vO; uniform float uLift; ${arr} ${NOISE}
  float paw(vec2 p){ float d = length(p * vec2(.86, 1.) - vec2(0., .15)) - .27; d = min(d, length(p - vec2(-.36, -.08)) - .115); d = min(d, length(p - vec2(-.135, -.29)) - .13); d = min(d, length(p - vec2(.135, -.29)) - .13); return min(d, length(p - vec2(.36, -.08)) - .115); }`, fs: `{
  vec2 p = vO.xz; float r = length(p), w = fwidth(r) + .004, an = atan(p.x, p.y); bool out1 = r > uR + .22, keep = !out1; vec3 cream = vec3(.93, .88, .76);
  /* 草皮：割草機一來一回的深淺條紋，外圈再繞一圈 */
  float st = smoothstep(-.09, .09, sin(p.x * 3.14159 / 1.15)), ri = smoothstep(uR - 1.0 - w, uR - 1.0 + w, r); st = mix(st, smoothstep(-.03, .03, sin(an * 14.)), ri);
  vec3 c = mix(vec3(.200, .490, .205), vec3(.285, .600, .255), st) * (.95 + .1 * vn(p * 1.4)) * (.97 + .06 * vn(p * 11.));
  /* 白線：場邊、中圈、中點 */
  float ln = 0.; ln = max(ln, 1. - smoothstep(.055, .055 + w, abs(r - (uR - .2)))); ln = max(ln, 1. - smoothstep(.06, .06 + w, abs(r - uR * .27))); ln = max(ln, 1. - smoothstep(.2, .2 + w, r));
  c = mix(c, cream, ln * .9);
  vec3 glow = vec3(0.);
  for (int i = 0; i < ${MAX}; i++) { if (i >= uN) break; vec4 g = uG[i]; vec2 o = vec2(sin(g.x), cos(g.x)) * uR, q = p - o; float R = uR * sin(g.y) * 1.16, d = length(q) - R, dw = fwidth(d) + .004; float da = abs(mod(an - g.x + 3.14159, 6.28318) - 3.14159); bool mouth = da < g.y + .02; if (out1 && mouth) keep = true;
    float in1 = 1. - smoothstep(-dw, dw, d); if (r > uR) in1 = mouth ? 1. : 0.; vec3 k = uC[i] * (.86 + .1 * smoothstep(-.02, .02, sin((d) * 9.))) ; if (r > uR) k *= .62; /* 門裡面深一點，看得出是「洞」 */
    c = mix(c, k, in1 * .93); c = mix(c, cream, (1. - smoothstep(.06, .06 + dw, abs(d))) * step(r, uR) * .95); /* 門前區＋白框 */
    if (mouth) c = mix(c, cream, 1. - smoothstep(.07, .07 + w, abs(r - uR))); /* 門線 */
    vec2 h = (p - o * (1. - R * .47 / uR)) / (R * .62); float pd = paw(h), pw1 = fwidth(pd) + .004; if (r < uR) c = mix(c, cream, (1. - smoothstep(-pw1, pw1, pd)) * .85); /* 腳印：門前區中間 */
    glow += (uC[i] * .10 * in1 + mix(uC[i], vec3(1., .95, .8), .5) * .9 * exp(-pow((abs(d) - .02) * 7., 2.)) * step(r, uR)) * min(g.z, 1.2) * (.6 + .4 * sin(uTime * 20.)); } /* 進球：白框亮起來，區塊本身只亮一點點，站在上面的毛孩才不會被洗白 */
  if (!keep) discard; diffuseColor.rgb = c; totalEmissiveRadiance += glow + c * uLift; }` });

const hardMat = u => toy({ rim: 1.15, key: 'bk-hard', u, vsHead: 'attribute vec4 aP; attribute float aI; varying vec4 vP; varying float vI; varying vec3 vO;', vs: 'vP = aP; vI = aI; vO = position;', fsHead: `varying vec4 vP; varying float vI; varying vec3 vO; ${arr}`,
  fs: 'if (vP.w > .5 && vP.w < 1.5) { float ch = .55 + .45 * sin(atan(vO.x, vO.z) * 20. - uTime * 9.); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1., .55, .05) * (1. + 2.6 * ch), uFin); }',
  fsN: 'roughnessFactor = vP.y; metalnessFactor = vP.x; float fz = vP.w > 1.5 ? uG[int(vI + .5)].z : 0.; float bl = .5 + .5 * sin(uTime * 26.); totalEmissiveRadiance += diffuseColor.rgb * (vP.z + (vP.w > 2.5 ? fz * 1.5 * bl : fz * .22 * bl)); if (vP.w > 2.5) totalEmissiveRadiance += vec3(1., .9, .6) * fz * bl * .3;' });

const netMat = u => glass(`vec2 q = vUv / .27, w = fwidth(q) + .001, f = abs(fract(q) - .5); vec2 l = smoothstep(.5 - .085 - w, .5 - .085 + w, f); float cord = max(l.x, l.y); vec3 c = uC[int(vI + .5)]; float fz = uG[int(vI + .5)].z * (.5 + .5 * sin(uTime * 26.));
  float a = mix(.17, .92, cord); vec3 k = mix(c * .9, mix(c, vec3(1., .97, .9), .62), cord) * (.82 + .25 * vL) * uDay + c * fz * .35; gl_FragColor = vec4(k * a, a);`, { m: { side: T.DoubleSide }, u, vsHead: `attribute vec3 aN; varying float vI, vL; ${arr}`, vs: 'vI = aN.x; vec4 g = uG[int(aN.x + .5)]; float e = sin(aN.y * 3.14159) * sin(min(aN.z * 1.15, 1.) * 3.14159); vec3 rd = vec3(sin(g.x), 0., cos(g.x)); p += (rd * .62 + vec3(0., .34, 0.)) * e * (g.w + .025 * sin(uTime * 2.2 + aN.x * 2.1 + aN.y * 5.)); vL = clamp(p.y / 1.2, 0., 1.);', fsHead: `varying float vI, vL; uniform float uDay; ${arr}` });

// 網子的側面輪廓（往外 d、高度比例）：從橫桿往後、彎下來到地面
const NETP = [[0.1, 1], [0.42, 0.97], [0.74, 0.86], [1.0, 0.66], [1.18, 0.4], [1.27, 0.16], [1.3, 0.02]];
// SVG 字串 → 圖片（同一個頭像只載入一次）。petAvatar 沒有寫死寬高，畫到 canvas 前要補上
const pics = new Map();
function picture(svg) { if (!pics.has(svg)) pics.set(svg, new Promise(res => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); let s = svg.replace(/<svg\b/, '<svg width="256" height="256"'); if (!/xmlns=/.test(s)) s = s.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"'); im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s); })); return pics.get(svg); }
export class Pitch extends Prop {
  constructor({ r = 6.2, goals = [] } = {}) {
    super(); this.r = r; const gs = (this.goals = goals.slice(0, MAX).map(q => ({ a: q.a, half: q.half ?? 0.26, color: q.color || CREAM, icon: q.icon || null }))); this.S = { fin: 0 }; this.t = gs.map(() => 99); this.gold = gs.map(() => 0);
    this.m = [borrow('bk-turf', () => { const u = { ...goalU(), uLift: { value: 0 } }, m = turfMat(u); m.userData.u = u; return m; }), borrow('bk-hard', () => { const u = goalU(), m = hardMat(u); m.userData.u = u; return m; }), borrow('bk-net', () => { const u = { ...goalU(), uDay: { value: 1 } }, m = netMat(u); m.userData.u = u; return m; })];
    for (const m of this.m) { const u = m.userData.u; u.uR.value = r; u.uN.value = gs.length; u.uFin.value = 0; for (let i = 0; i < MAX; i++) { const q = gs[i]; u.uG.value[i].set(q?.a ?? 0, q?.half ?? 0, 0, 0); u.uC.value[i].set(q?.color || CREAM); } }
    const turf = (this.turf = new T.Mesh(new T.CircleGeometry(r + DEEP + 0.12, 96).rotateX(-PI / 2), this.m[0])); turf.receiveShadow = true; turf.name = 'turf';
    const hard = (this.hard = new T.Mesh(this.build(), this.m[1])); hard.castShadow = hard.receiveShadow = true; hard.name = 'wall';
    if (gs.some(q => q.icon)) this.badges();
    this.g.add(turf, hard); if (gs.length) { const net = (this.net = new T.Mesh(this.nets(), this.m[2])); net.renderOrder = 3; net.name = 'net'; this.g.add(net); }
  }
  tall(q) { return Math.cos(q.a) > 0.3 ? 0.6 : 1.5; } // 朝鏡頭那一側的球門要矮
  build() {
    const { r, goals } = this, p = new Parts(), gs = goals.map((q, i) => ({ ...q, i, a: ((q.a % TAU) + TAU) % TAU })).sort((x, y) => x.a - y.a), post = 0.17;
    // 外牆：一節一節的充氣軟墊，奶油白和「最近那個球門的淡色」輪流
    const pad = (a0, a1, c) => { const R = r + 0.27, da = a1 - a0, L = da * R, E = [0, 0.025, 0.07, 0.14, 0.2], nv = 10, V = j => (j < 5 ? E[j] / L : j > 5 ? 1 - E[10 - j] / L : 0.5); /* 兩頭切得密，端面才圓 */ p.add(surf(14, nv, (u, w, o) => { const v = V(Math.round(w * nv)), t = u * TAU, s = clamp((Math.min(v, 1 - v) * L) / 0.2, 0, 1), k = Math.sqrt(1 - (1 - s) ** 2) || 0.0001, x = pw(Math.cos(t), 0.62) * 0.25 * k, y = 0.25 + pw(Math.sin(t), 0.62) * 0.25 * k, a = a0 + da * v; o.set(Math.sin(a) * (R + x), y, Math.cos(a) * (R + x)); }), null, c, { r: 0.34, ao: 0.2 }); };
    const bulb = a => { p.add(G.ball(0.1, 12, 8), mx(Math.sin(a) * (r + 0.27), 0.47, Math.cos(a) * (r + 0.27)), '#ffe7a8', { r: 0.3, e: 0.75, w: 1 }); };
    const span = (a0, a1, A, B) => { const n = Math.max(1, Math.round(((a1 - a0) * (r + 0.27)) / 1.15)), d = (a1 - a0) / n; for (let i = 0; i < n; i++) { const own = i + 0.5 < n / 2 ? A : B, odd = (i + 0.5 < n / 2 ? i : n - 1 - i) % 2; pad(a0 + d * i + 0.004, a0 + d * (i + 1) - 0.004, odd ? CREAM : mixHex(own, CREAM, 0.3)); if (i) bulb(a0 + d * i); } };
    if (!gs.length) span(0, TAU, '#8fd8f2', '#8fd8f2'); gs.forEach((q, j) => { const b = gs[(j + 1) % gs.length], a0 = q.a + q.half + post / r, a1 = b.a - b.half - post / r + (j === gs.length - 1 ? TAU : 0); if (a1 > a0 + 0.02) span(a0, a1, q.color, b.color); });
    for (const q of gs) { // 門柱、燈、橫桿、網架
      const h = this.tall(q), c = q.color, R = r + 0.2, at = (a, d) => [Math.sin(a) * (r + d), Math.cos(a) * (r + d)], pr = { r: 0.28, w: 2, i: q.i };
      for (const s of [-1, 1]) { const a = q.a + s * q.half, x = Math.sin(a) * R, z = Math.cos(a) * R; p.add(G.lathe([[0.27, 0], [0.27, 0.1], [0.21, 0.17]], 18), mx(x, 0, z), CREAM, pr); p.add(G.cyl(post, post, h - 0.1, 18), mx(x, h / 2 + 0.02, z), c, pr); for (let k = 0; k < (h > 1 ? 2 : 1); k++) p.add(G.cyl(post + 0.012, post + 0.012, h > 1 ? 0.2 : 0.12, 18), mx(x, h > 1 ? 0.55 + k * 0.5 : 0.36, z), CREAM, pr);
        p.add(G.cyl(0.2, 0.22, 0.09, 18), mx(x, h + 0.01, z), CREAM, pr); p.add(G.ball(0.19, 18, 13), mx(x, h + 0.2, z), c, { r: 0.25, e: 0.5, w: 3, i: q.i });
        p.add(new T.TubeGeometry(new T.CatmullRomCurve3(NETP.map(([d, y]) => { const [X, Z] = at(a, d + 0.08); return new T.Vector3(X, y * (h - 0.06), Z); })), 12, 0.045, 6), null, c, pr); }
      const arc = (d, y, rad, col) => p.add(new T.TubeGeometry(new T.CatmullRomCurve3(Array.from({ length: 9 }, (_, i) => { const [X, Z] = at(q.a + (i / 4 - 1) * q.half, d); return new T.Vector3(X, y, Z); })), 14, rad, 8), null, col, pr); arc(0.2, h - 0.05, 0.085, c); arc(DEEP + 0.08, 0.05, 0.05, c);
    }
    for (const q of gs) if (q.icon) { // 頭像牌的圓框和架子（跟門柱同一個網格，不多花繪製次數）
      const b = this.spot(q), c = q.color, pr = { r: 0.3, w: 2, i: q.i }; p.add(G.cyl(0.57, 0.57, 0.1, 36), b.m.clone().multiply(mx(0, 0, 0, PI / 2)), c, pr); p.add(G.tor(0.56, 0.085, 10, 40), b.m, c, pr);
      const rod = (x0, y0, z0, x1, y1, z1) => p.add(new T.TubeGeometry(new T.LineCurve3(new T.Vector3(x0, y0, z0), new T.Vector3(x1, y1, z1)), 1, 0.055, 8), null, CREAM, pr);
      if (b.low) { p.add(G.lathe([[0.3, 0], [0.3, 0.07], [0.12, 0.14]], 18), mx(b.x, 0, b.z - 0.1), CREAM, pr); rod(b.x, 0.05, b.z - 0.1, b.x, b.y, b.z - 0.08); } else for (const s of [-1, 1]) { const e = q.a + s * 0.055, R = r + 0.2; rod(Math.sin(e) * R, this.tall(q) - 0.05, Math.cos(e) * R, b.x + (Math.sin(e) - Math.sin(q.a)) * R, b.y - 0.2, b.z - 0.08); }
    }
    return p.done();
  }
  // 頭像牌放哪裡：背面的門立在橫桿上方；朝鏡頭的矮門放在門柱外側的地上（外牆外面），不擋門前。牌面對著比賽鏡頭（roundCam）
  spot(q) {
    const r = this.r, k = r / 6, low = this.tall(q) < 1, sg = Math.sin(q.a) < 0 ? -1 : 1, a = low ? q.a + sg * (q.half + 0.95 / r) : q.a, R = r + (low ? 1.12 : 0.25), x = Math.sin(a) * R + (low ? 0 : Math.sin(q.a) * 0.3), z = Math.cos(a) * R, y = low ? 0.66 : 2.22;
    const m = new T.Matrix4().lookAt(new T.Vector3(0, 12 * k, 18.5 * k), new T.Vector3(x, y, z), new T.Vector3(0, 1, 0)).setPosition(x, y, z); return { x, y, z, low, m };
  }
  badges() { // 八塊牌面合成一個網格、一張 4 × 2 的圖集；頭像載好之前是玩家色的圓牌
    const m = borrow('bk-face', () => { const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 512; const t = new T.CanvasTexture(cv); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; const e = toy({ vertexColors: false, map: t, roughness: 0.5, rim: 0.4, key: 'bk-face', fsN: 'totalEmissiveRadiance += diffuseColor.rgb * .06;' }); e.userData.cv = cv; return e; }); this.fm = m; const c = m.userData.cv.getContext('2d'), L = [];
    this.goals.forEach((q, i) => { const X = (i % 4) * 256, Y = (i >> 2) * 256; c.fillStyle = q.color; c.fillRect(X, Y, 256, 256); if (!q.icon) return; const g = new T.CircleGeometry(0.52, 40), uv = g.attributes.uv; for (let j = 0; j < uv.count; j++) uv.setXY(j, ((i % 4) + 0.02 + uv.getX(j) * 0.96) / 4, 1 - ((i >> 2) + 0.02 + (1 - uv.getY(j)) * 0.96) / 2); L.push(g.applyMatrix4(this.spot(q).m.clone().multiply(mx(0, 0, 0.062))));
      picture(q.icon).then(im => { if (this.fm !== m || !im) return; c.fillStyle = mixHex(q.color, '#fff8ea', 0.55); c.fillRect(X, Y, 256, 256); c.drawImage(im, X + 22, Y + 20, 212, 212); m.map.needsUpdate = true; }); });
    m.map.needsUpdate = true; this.face = new T.Mesh(T.mergeGeometries(L), m); this.face.receiveShadow = true; this.face.name = 'badges'; this.g.add(this.face);
  }
  nets() { // aN：第幾個球門、橫向 0～1、沿輪廓 0～1；uv 是公尺
    const pos = [], uv = [], an = [], id = [], P = NETP.length, push = (x, y, z, u, v, i, a, b) => { pos.push(x, y, z); uv.push(u, v); an.push(i, a, b); };
    this.goals.forEach((q, i) => { const h = this.tall(q) - 0.06, len = [0]; for (let k = 1; k < P; k++) len.push(len[k - 1] + Math.hypot(NETP[k][0] - NETP[k - 1][0], (NETP[k][1] - NETP[k - 1][1]) * h)); const N = 10, W = 2 * q.half * (this.r + 0.7), base = pos.length / 3;
      for (let j = 0; j <= N; j++) for (let k = 0; k < P; k++) { const a = q.a + ((j / N) * 2 - 1) * q.half, d = this.r + NETP[k][0] + 0.08; push(Math.sin(a) * d, NETP[k][1] * h, Math.cos(a) * d, (j / N) * W, len[k], i, j / N, k / (P - 1)); }
      for (let j = 0; j < N; j++) for (let k = 0; k < P - 1; k++) { const a = base + j * P + k, b = a + P; id.push(a, b, a + 1, a + 1, b, b + 1); }
      for (const s of [-1, 1]) { const b0 = pos.length / 3, a = q.a + s * q.half; for (let k = 0; k < P; k++) for (const y of [NETP[k][1] * h, 0.02]) { const d = this.r + NETP[k][0] + 0.08; push(Math.sin(a) * d, y, Math.cos(a) * d, NETP[k][0], y, i, 0, 0); } for (let k = 0; k < P - 1; k++) { const o = b0 + k * 2; id.push(o, o + 1, o + 2, o + 2, o + 1, o + 3); } } });
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setAttribute('aN', new T.Float32BufferAttribute(an, 3)); g.setIndex(id); g.computeBoundingSphere(); g.boundingSphere.radius += 1; return g;
  }
  flash(i, gold = false) { if (i >= 0 && i < this.t.length) { this.t[i] = 0; this.gold[i] = gold ? 1 : 0; } }
  time(p) { this.m[2].userData.u.uDay.value = clamp(0.35 + p.si * 0.18, 0.5, 1); this.m[0].userData.u.uLift.value = p.el < 20 ? (p.si < 2 ? 0.16 : 0.2) : 0; } // p：stage.now。網子不吃光，照陽光強度調亮度；太陽很低的時段草皮補一點亮（不呼叫就是白天）
  update(dt, time, s = NONE) {
    if (s.fin !== undefined) this.S.fin = +s.fin; for (const m of this.m) m.userData.u.uFin.value = damp(m.userData.u.uFin.value, this.S.fin, 5, dt);
    for (let i = 0; i < this.t.length; i++) { const t = (this.t[i] += dt), k = this.gold[i] ? 1.7 : 1, f = t < 1.6 ? k * (1 - smooth(0.7, 1.6, t)) : 0, w = t < 1.8 ? k ** 0.5 * Math.exp(-t * 3.2) * Math.cos(t * 11) * smooth(0, 0.05, t) : 0; for (const m of this.m) { const g = m.userData.u.uG.value[i]; g.z = f; g.w = w; } }
  }
  dispose() { super.dispose(); for (const e of [this.turf, this.hard, this.net, this.face]) e?.geometry.dispose(); for (const m of this.m) giveBack(m); this.m = []; giveBack(this.fm); this.fm = null; }
}

// ═════════ 球 ═════════
const BR = { ball: 0.55, gold: 0.72 }, NAVY = '#1b2440';
const ballMat = kind => once('ball-' + kind, () => { const gold = kind === 'gold'; return toy({ vertexColors: false, roughness: gold ? 0.3 : 0.3, metalness: 0, rim: gold ? 0 : 1.5, key: 'bk-ball-' + kind, vsHead: 'varying vec3 vO;', vs: 'vO = position;', fsHead: 'varying vec3 vO; float star5(vec2 p, float r){ float a = atan(p.x, p.y), k = 6.28318 / 5.; a = abs(mod(a + k * .5, k) - k * .5); float l = length(p); vec2 q = l * vec2(cos(a), sin(a)); vec2 A = vec2(r, 0.), B = r * .55 * vec2(cos(k * .5), sin(k * .5)), e = B - A; return (e.y * (q.x - A.x) - e.x * (q.y - A.y)) / length(e); }',
  /* 黃金球：深藍的星星和接縫、輪廓一圈粗的深藍外框，跟滿地的金幣分得開 */
  fsN: gold ? `{ float nv = saturate(dot(normal, normalize(vViewPosition))), w = fwidth(nv) + .01, o = 1. - smoothstep(.5 - w, .5 + w, nv); diffuseColor.rgb = mix(diffuseColor.rgb, ${lin(NAVY)}, o); totalEmissiveRadiance *= 1. - o; }` : '',
  fs: gold ? `{ vec3 n = normalize(vO); float w = fwidth(n.y) + .012; vec3 c = vec3(1., .55, .02), dk = ${lin(NAVY)}; /* 六面都有一顆星，怎麼滾都看得到 */ vec3 b = abs(n); vec2 q = b.x > b.y && b.x > b.z ? n.zy / b.x : b.y > b.z ? n.xz / b.y : n.xy / b.z; float d = star5(q, .62); c = mix(c, vec3(1., .86, .38), 1. - smoothstep(.10 - w, .10 + w, d)); c = mix(c, dk, 1. - smoothstep(-w, w, d)); diffuseColor.rgb = c; totalEmissiveRadiance += c * (.2 + .12 * sin(uTime * 7.)); }`
    : `{ vec3 n = normalize(vO); float a = atan(n.x, n.z) / 6.28318 * 6. + 3., i = floor(a), f = fract(a), s = length(n.xz), w = (fwidth(n.x) + fwidth(n.z) + .004) / max(s, .05) * .6; vec3 cr = vec3(.95, .89, .76), c = mod(i, 2.) < .5 ? cr : i < 2. ? ${lin(CANDY[0])} : i < 4. ? ${lin(CANDY[4])} : ${lin(CANDY[2])}; float e = min(f, 1. - f); c = mix(cr * .97, c, smoothstep(0., w, e)); /* 兩頭的圓蓋 */ float wy = fwidth(s) + .004; c = mix(c, n.y > 0. ? ${lin(CANDY[6])} : ${lin(CANDY[3])}, 1. - smoothstep(.3 - wy, .3 + wy, s)); c = mix(c, cr, 1. - smoothstep(.035, .035 + wy, abs(s - .32))); diffuseColor.rgb = c; totalEmissiveRadiance += c * .06; }` }); });
const shadeMat = () => once('shade', () => glass(`float r = length(vUv * 2. - 1.); float a = .5 * pow(smoothstep(1., .1, r), 1.3); gl_FragColor = vec4(${lin('#142a2a')} * a, a);`, { m: DECAL }));
const flat = () => once('flat', () => new T.PlaneGeometry(2, 2).rotateX(-PI / 2));
// 黃金球的尾巴：記住最近走過的 16 個點，每格更新成一條貼著球心高度的帶子（aT：x 橫向 −1～1、y 濃度）
const TN = 16, tailMat = () => glass('float e = 1. - abs(vT.x), w = fwidth(vT.x) + .02; float a = smoothstep(0., .1 + w, e) * vT.y, core = smoothstep(.25, .75, e); vec3 c = mix(vec3(1., .36, .0), vec3(1.6, 1.0, .16), core); vec2 g = vec2(vT.x * 3., vT.z * 3.4), gi = floor(g); float tw = step(.72, h21(gi)) * smoothstep(.42, .0, length(fract(g) - .5)) * (.5 + .5 * sin(uTime * 22. + h21(gi + 5.) * 30.)); a *= .95; gl_FragColor = vec4(c * a + vec3(1.6, 1.3, .7) * tw * vT.y, a);', { m: { side: T.DoubleSide }, vsHead: 'attribute vec3 aT; varying vec3 vT;', vs: 'vT = aT;', fsHead: 'varying vec3 vT;' });
class Tail {
  constructor(R) { this.R = R; this.x = new Float32Array(TN); this.y = new Float32Array(TN); this.z = new Float32Array(TN); this.a = new Float32Array(TN); this.s = new Float32Array(TN); this.len = 0; this.fresh = true; const n = (TN + 1) * 2, id = []; for (let i = 0; i < TN; i++) id.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3); const g = (this.geo = new T.BufferGeometry()); this.P = new T.BufferAttribute(new Float32Array(n * 3), 3); this.T = new T.BufferAttribute(new Float32Array(n * 3), 3); this.P.setUsage(T.DynamicDrawUsage); this.T.setUsage(T.DynamicDrawUsage); g.setAttribute('position', this.P); g.setAttribute('aT', this.T); g.setAttribute('uv', new T.BufferAttribute(new Float32Array(n * 2), 2)); g.setIndex(id); this.m = new T.Mesh(g, once('tail', tailMat)); this.m.frustumCulled = false; this.m.renderOrder = 2; }
  update(dt, c, k) {
    const { x, y, z, a, s, R } = this, d = this.fresh ? 9 : Math.hypot(c.x - x[0], c.z - z[0]); if (d > 2 || k < 0.05) { x.fill(c.x); y.fill(c.y); z.fill(c.z); a.fill(9); s.fill(0); this.len = 0; this.fresh = false; } /* 重新擺球：尾巴不要跟著橫跨全場 */
    else if (d > 0.3) { for (let i = TN - 1; i > 0; i--) { x[i] = x[i - 1]; y[i] = y[i - 1]; z[i] = z[i - 1]; a[i] = a[i - 1]; s[i] = s[i - 1]; } this.len += d; x[0] = c.x; y[0] = c.y; z[0] = c.z; a[0] = 0; s[0] = this.len; }
    const P = this.P.array, A = this.T.array; let px = c.x, pz = c.z, nx = 0, ny = -0.84, nz = 0.545; /* 帶子的寬度方向＝行進方向 × 比賽鏡頭的方向：正面朝鏡頭才看得出粗細 */ for (let i = 0; i < TN; i++) a[i] += dt;
    for (let i = 0; i <= TN; i++) { const j = i - 1, X = i ? x[j] : c.x, Y = i ? y[j] : c.y, Z = i ? z[j] : c.z, ex = i ? px - X : c.x - x[0], ez = i ? pz - Z : c.z - z[0], l = Math.hypot(ex, ez); if (l > 0.02) { const ux = ex / l, uz = ez / l, m = Math.hypot(uz * 0.545, ux) || 1; nx = (-uz * 0.545) / m; ny = (-ux * 0.84) / m; nz = (ux * 0.545) / m; } const u = i / TN, al = sat((0.62 - a[i ? j : 0]) / 0.3) * sat((1 - u) * 1.7) * k, w = R * 0.9 * (1 - u * 0.7) * (0.35 + 0.65 * Math.sqrt(al)); for (let q = 0; q < 2; q++) { const g = q ? 1 : -1, v = (i * 2 + q) * 3; P[v] = X + nx * w * g - c.x; P[v + 1] = Math.max(0.06, Y + ny * w * g) - c.y; P[v + 2] = Z + nz * w * g - c.z; A[v] = g; A[v + 1] = al; A[v + 2] = i ? s[j] : this.len; } px = X; pz = Z; }
    this.P.needsUpdate = this.T.needsUpdate = true;
  }
}
// 黃金球頭上的大箭頭：尖端在原點、往下指；紅色面＋奶油白粗邊
const arrowGeo = () => once('arrow', () => { const p = new Parts(), sh = o => { const s = new T.Shape(), W = 0.52 + o, N = 0.21 + o * 0.9; [[0, -o * 1.5], [W + o * 0.6, 0.55 + o], [N, 0.55 + o], [N, 1.02 + o], [-N, 1.02 + o], [-N, 0.55 + o], [-W - o * 0.6, 0.55 + o]].forEach(([x, y], i) => s[i ? 'lineTo' : 'moveTo'](x, y)); return s; }, ex = (o, d) => new T.ExtrudeGeometry(sh(o), { depth: d, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.04, bevelSegments: 3 }); p.add(ex(0.1, 0.12), mx(0, 0.2, -0.06), '#fff8ea').add(ex(-0.02, 0.1), mx(0, 0.2, 0.05), '#ff3b4a'); return p.done(); });
const arrowMat = () => toy({ roughness: 0.35, key: 'bk-arrow', rim: 0.8, fsN: 'totalEmissiveRadiance += diffuseColor.rgb * .3;' });
export class Ball extends Prop {
  constructor(kind = 'ball') {
    super(); this.kind = BR[kind] ? kind : 'ball'; const R = (this.R = BR[this.kind]); this.S = { k: 1, vx: 0, vz: 0, kick: 0 }; this.kt = 9; this.dir = 0; this.sq = new T.Group(); this.sp = new T.Mesh(once('bs' + R, () => new T.SphereGeometry(R, 36, 26)), ballMat(this.kind)); this.sp.castShadow = this.sp.receiveShadow = true; this.sp.quaternion.setFromEuler(E1.set(0.5, this.ph, 0.4)); this.q = this.sp.quaternion.clone(); this.sq.add(this.sp); this.g.add(this.sq);
    const sh = (this.sh = new T.Mesh(flat(), shadeMat())); sh.renderOrder = 1; this.g.add(sh);
    if (this.kind === 'gold') { this.tail = new Tail(R); this.ar = new T.Mesh(arrowGeo(), once('arrowM', arrowMat)); this.ar.rotation.x = -0.4; this.ar.castShadow = false; this.g.add(this.tail.m, this.ar); }
  }
  update(dt, time, s = NONE) {
    const S = this.S; if (s.kick !== undefined) { if (s.kick > S.kick + 0.25) this.kt = 0; S.kick = s.kick; } if (s.k !== undefined) S.k = s.k; if (s.vx !== undefined) S.vx = s.vx; if (s.vz !== undefined) S.vz = s.vz;
    const R = this.R, v = Math.hypot(S.vx, S.vz); this.g.visible = S.k > 0.001; if (v > 0.02) { this.dir = Math.atan2(S.vx, S.vz); Q1.setFromAxisAngle(V1.set(S.vz / v, 0, -S.vx / v), (v * dt) / R); this.q.premultiply(Q1).normalize(); }
    // 被踢到：沿著飛出去的方向先壓扁、再拉長、彈兩下
    this.kt += dt; const t = this.kt, w = t < 1 ? Math.exp(-t * 5.5) * Math.cos(t * 19) : 0, st = clamp(v / 14, 0, 1) * 0.07 * (1 - Math.abs(w)), a = 1 - 0.36 * w + st, b = 1 + 0.17 * w - st * 0.5, k = Math.max(1e-4, back(S.k));
    this.sq.rotation.y = this.dir; this.sq.scale.set(b * k, b * k, a * k); this.sq.position.y = R * (b * k - 1); /* 變胖的時候底下還是貼著地 */ Q1.setFromAxisAngle(V1.set(0, 1, 0), -this.dir); this.sp.quaternion.copy(Q1).multiply(this.q);
    const y = this.g.position.y - R, f = clamp(1 - y / 4, 0.25, 1); this.sh.position.y = 0.025 - this.g.position.y; this.sh.scale.setScalar(R * (1.25 + clamp(y, 0, 4) * 0.12) * Math.min(1, k) * (0.6 + 0.4 * f));
    if (this.tail) { this.tail.update(dt, this.g.position, sat(S.k)); this.bt = (this.bt || 0) + dt; const h = Math.abs(Math.sin(this.bt * 5.2)); this.ar.position.y = R + 0.12 + h * 0.34; const q = 1 - 0.16 * (1 - h) ** 4; this.ar.scale.set(k * (2 - q), k * q, k); } /* 箭頭：彈跳，最低點壓扁一下；跟著球走、不跟著球轉 */
  }
  dispose() { super.dispose(); this.tail?.geo.dispose(); }
}

// ═════════ 一次性特效 ═════════
// 一種粒子一個 InstancedMesh；粒子物件一開始就全部建好，放特效時只改數字
class Swarm {
  constructor(g, geo, mat, n) { const im = (this.im = new T.InstancedMesh(geo, mat, n)); im.instanceColor = new T.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3); im.instanceMatrix.setUsage(T.DynamicDrawUsage); im.instanceColor.setUsage(T.DynamicDrawUsage); im.frustumCulled = false; im.count = 0; im.visible = false; g.add(im); this.i = 0; this.p = Array.from({ length: n }, () => ({ t: 1, life: 0, wait: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0, wx: 0, wy: 0, wz: 0, sx: 1, sy: 1, sz: 1, g: 0, d: 0, grow: 0, flo: 0, r: 1, gg: 1, b: 1 })); }
  next(life, hex, boost = 1) { const p = this.p[this.i]; this.i = (this.i + 1) % this.p.length; C1.set(hex); p.t = 0; p.life = life; p.wait = 0; p.vx = p.vy = p.vz = p.rx = p.ry = p.rz = p.wx = p.wy = p.wz = p.g = p.d = p.grow = p.flo = 0; p.sx = p.sy = p.sz = 1; p.r = C1.r * boost; p.gg = C1.g * boost; p.b = C1.b * boost; return p; }
  update(dt) {
    let c = 0; const A = this.im.instanceMatrix.array, B = this.im.instanceColor.array; for (const p of this.p) { if (p.t >= p.life) continue; if (p.wait > 0) { p.wait -= dt; continue; } p.t += dt; if (p.t >= p.life) continue;
      const u = p.t / p.life, k = Math.exp(-p.d * dt); p.vy -= p.g * dt; p.vx *= k; p.vy *= k; p.vz *= k; if (p.flo && p.vy < -p.flo) p.vy = -p.flo; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.y < 0.05 && p.g) { p.y = 0.05; p.vx *= 0.8; p.vz *= 0.8; p.wx = p.wz = 0; } p.rx += p.wx * dt; p.ry += p.wy * dt; p.rz += p.wz * dt;
      const s = p.grow > 0 ? 1 + p.grow * (1 - (1 - u) ** 3) : p.grow < 0 ? smooth(0, 0.16, u) * (1 - smooth(0.4, 1, u)) : smooth(0, 0.06, u) * (1 - smooth(0.78, 1, u)); M1.compose(V1.set(p.x, p.y, p.z), Q1.setFromEuler(E1.set(p.rx, p.ry, p.rz, 'YXZ')), S1.set(p.sx * s, p.sy * s, p.sz * s)); const f = this.fade ? (1 - u) ** 1.3 : 1; M1.toArray(A, c * 16); B[c * 3] = p.r * f; B[c * 3 + 1] = p.gg * f; B[c * 3 + 2] = p.b * f; c++; }
    this.im.count = c; this.im.visible = c > 0; if (c) this.im.instanceMatrix.needsUpdate = this.im.instanceColor.needsUpdate = true;
  }
}
const starGeo = () => once('star', () => { const s = new T.Shape(); for (let i = 0; i < 10; i++) { const a = (i * PI) / 5 + PI / 2, R = i % 2 ? 0.5 : 1; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * R, Math.sin(a) * R); } return new T.ExtrudeGeometry(s, { depth: 0.22, bevelEnabled: true, bevelThickness: 0.14, bevelSize: 0.12, bevelSegments: 2 }).translate(0, 0, -0.11); });
const paperGeo = () => once('paper', () => { const g = new T.PlaneGeometry(1, 1.5, 1, 3), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, 0.22 * (p.getY(i) / 0.75) ** 2); g.computeVertexNormals(); return g; });
export class Fx extends Prop {
  constructor() {
    super(); const inst = (k, o) => once('fx-' + k, () => toy({ vertexColors: false, key: 'bk-' + k, ...o })); this.r = rng32(19);
    this.star = new Swarm(this.g, starGeo(), inst('star', { roughness: 0.35, fsN: 'totalEmissiveRadiance += diffuseColor.rgb * .22;' }), 70); this.paper = new Swarm(this.g, paperGeo(), inst('paper', { roughness: 0.6, side: T.DoubleSide, fsN: 'totalEmissiveRadiance += diffuseColor.rgb * .3;' }), 320);
    this.puff = new Swarm(this.g, once('puff', () => new T.SphereGeometry(1, 12, 9)), inst('puff', { roughness: 0.9, rim: 1.2, fsN: 'totalEmissiveRadiance += diffuseColor.rgb * .35;' }), 130);
    this.ring = new Swarm(this.g, flat(), once('fx-ring', () => glass('float r = length(vUv * 2. - 1.), w = fwidth(r); float a = smoothstep(1., 1. - w * 2., r) * smoothstep(.74 - w, .8, r) ; gl_FragColor = vec4(vC * a, a * .3 * max(vC.r, max(vC.g, vC.b)));', { m: { ...DECAL, side: T.DoubleSide }, vsHead: 'varying vec3 vC;', fsHead: 'varying vec3 vC;', vs: 'vC = instanceColor; p = (instanceMatrix * vec4(p, 1.)).xyz;' })), 24); this.ring.fade = true; this.ring.im.renderOrder = 2; this.star.im.castShadow = true; this.all = [this.star, this.paper, this.puff, this.ring];
  }
  // 進球：從網子後面往場外、往上噴，不往場內散（球還在跑，不能擋）。靠鏡頭那一側噴得低，才不會擋到門前
  goal(x, z, a, hex, gold = false) {
    const r = this.r, dx = Math.sin(a), dz = Math.cos(a), sx = dz, sz = -dx, K = gold ? 1.35 : 1, low = dz > 0.3, U = gold ? 1.18 : 1, cols = gold ? ['#ffc61a', '#ffe27a', hex, CREAM] : [hex, hex, mixHex(hex, '#ffffff', 0.45), CREAM, '#ffd23f'];
    for (let i = 0; i < 30 * K; i++) { const p = this.paper.next(1 + r() * 0.7, cols[i % cols.length]), o = (r() - 0.5) * 1.7, f = 1.1 + r() * 2.2, e = 0.8 + r() * 0.5; p.x = x + dx * e + sx * o; p.z = z + dz * e + sz * o; p.y = 0.6 + r() * 0.4; p.vx = dx * f + sx * o * (low ? 0.9 : 1.9); p.vz = dz * f + sz * o * (low ? 0.9 : 1.9); p.vy = U * (low ? 1.8 + r() * 2 : 6.5 + r() * 4); p.g = 9; p.d = 1.1; p.flo = 1.8; p.rx = r() * 6; p.ry = r() * 6; p.wx = (r() - 0.5) * 14; p.wz = (r() - 0.5) * 14; p.wy = (r() - 0.5) * 8; p.sx = p.sy = p.sz = (low ? 0.14 : 0.2) + r() * 0.08; }
    for (let i = 0; i < 6 * K; i++) { const p = this.star.next(0.75 + r() * 0.3, i % 3 ? (gold ? '#ffb400' : hex) : CREAM), o = (i / (6 * K) - 0.5) * 1.8, f = 1.2 + r() * 1.6; p.x = x + dx * 0.9 + sx * o; p.z = z + dz * 0.9 + sz * o; p.y = 0.8; p.vx = dx * f + sx * o; p.vz = dz * f + sz * o; p.vy = U * (low ? 2.5 + r() * 1.3 : 8 + r() * 2.5); p.g = 11; p.d = 0.6; p.rx = -0.5; p.rz = r() * 6; p.wz = (r() - 0.5) * 9; p.sx = p.sy = p.sz = (low ? 0.17 : 0.24) + r() * 0.09 + (gold ? 0.04 : 0); }
    const q = this.ring.next(0.55, gold ? '#ffc61a' : hex, 0.8); q.x = x + dx * 0.95; q.z = z + dz * 0.95; q.y = 0.06; q.sx = q.sz = 0.4; q.grow = 1.5;
  }
  // 踢到球：地上一圈衝擊波、立起來一圈＋往外射的速度線
  kick(x, y, z, power = 1) {
    const r = this.r, K = clamp(power, 0.2, 1.5), p = this.ring.next(0.3, '#fff6de', 0.95); p.x = x; p.y = Math.max(0.06, y - 0.45); p.z = z; p.sx = p.sz = 0.23 + 0.08 * K; p.grow = 1.6 + 1.3 * K; const w = this.ring.next(0.22, '#ffffff', 1); w.x = x; w.y = y + 0.4; w.z = z; w.rx = PI * 0.3; w.sx = w.sz = 0.28; w.grow = 0.8 + 0.4 * K;
    const n = Math.round(4 + 3 * K), a0 = r() * 6; for (let i = 0; i < n; i++) { const a = a0 + (i / n) * TAU, q = this.puff.next(0.2 + r() * 0.08, i % 2 ? '#fff8ea' : '#ffe27a', 1.2), v = (3.6 + r() * 2.4) * (0.6 + 0.4 * K); q.x = x + Math.sin(a) * 0.65; q.y = y + 0.05 + r() * 0.25; q.z = z + Math.cos(a) * 0.65; q.vx = Math.sin(a) * v; q.vz = Math.cos(a) * v; q.vy = 0.8 + r(); q.d = 5; q.ry = a; q.grow = -1; q.sx = q.sy = 0.04; q.sz = 0.17 + 0.12 * K; }
    if (K > 0.8) for (let i = 0; i < 2; i++) { const s = this.star.next(0.4, '#ffd23f', 1.2), a = r() * TAU; s.x = x; s.y = y + 0.3; s.z = z; s.vx = Math.sin(a) * 3; s.vz = Math.cos(a) * 3; s.vy = 2.5 + r() * 2; s.g = 8; s.rx = -0.5; s.wz = 8; s.sx = s.sy = s.sz = 0.14; }
  }
  bounce(x, z) { // 撞到外牆：牆邊一排小塵球往場內散
    const r = this.r, l = Math.hypot(x, z) || 1, dx = -x / l, dz = -z / l; for (let i = 0; i < 12; i++) { const o = (i / 11 - 0.5) * 2, p = this.puff.next(0.45 + r() * 0.2, i % 3 ? '#f6ecd2' : '#ffffff'); p.x = x + dz * o * 0.55; p.z = z - dx * o * 0.55; p.y = 0.3 + r() * 0.3; p.vx = dz * o * 4.6 + dx * (0.5 + r()); p.vz = -dx * o * 4.6 + dz * (0.5 + r()); p.vy = 1 + r() * 1.4; p.d = 4.5; p.grow = -1; p.sx = p.sy = p.sz = 0.15 + r() * 0.1; }
    const q = this.ring.next(0.3, '#fff6de', 0.9); q.x = x; q.z = z; q.y = 0.05; q.sx = q.sz = 0.4; q.grow = 1.4;
  }
  update(dt) { for (const s of this.all) s.update(dt); }
  dispose() { super.dispose(); for (const s of this.all) s.im.dispose(); }
}

// 開場前先把所有材質編譯一次，比賽中第一次出現時才不會頓一下
export function warmBall(stage) {
  const g = new T.Group(), all = [new Pitch({ r: 6.2, goals: [{ a: PI, half: 0.26, color: '#ff4d4d', icon: '<svg viewBox="0 0 1 1"/>' }] }), new Ball('ball'), new Ball('gold'), new Fx()]; all[3].goal(0, 0, PI, '#ff4d4d', true); all[3].kick(0, 1, 0, 1); for (const p of all) { p.update(0.016, 1, NONE); p.g.traverse(o => { o.visible = true; }); g.add(p.g); }
  const rt = stage.r.getRenderTarget(); stage.scene.add(g); stage.r.setRenderTarget(stage.pipe.main || null); stage.r.compile(stage.scene, stage.dir.cam); stage.r.setRenderTarget(rt); stage.scene.remove(g); for (const p of all) p.dispose();
}
