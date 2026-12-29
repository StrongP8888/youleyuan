// 煙火大會（花火大会）的美術模組：煙火粒子池、夜空裡的東西、準星、河岸。規則檔不能 import 這個檔，一律從 view(V) 的 V.HB 拿。
// 夜空裡的東西全部自己發光（不吃場景的燈）。繪製次數固定：煙火 1、夜空的東西最多 8、準星 1、河岸約 12，跟人數和煙火數量無關。
// ・Fire：全部煙火共用一個固定大小的粒子池。位置在頂點著色器裡用公式算（起點、初速、阻力、重力），CPU 只在放出來的那一刻寫一次。
// ・Sky：金幣、大金幣、天燈、煙火球、烏鴉、它們的光暈，還有炸到之後飛回毛孩身上的金幣。
// ・Reticles：準星（玩家色的圈＋小頭像＋爆炸範圍）與「已鎖定落點」的小靶。
// ・Shore：木棧台、燈籠柱、砲筒與引爆器、河面（煙火的倒影）、水燈。
import { T, SHARED } from './stage.js';
import { G, Kit, mx, toy, NOISE } from './geo.js';
import { TAU, sat, clamp, lerp, smooth, back, easeOut, damp, rng32 } from './util.js';

const PI = Math.PI, C1 = new T.Color(), C2 = new T.Color(), M1 = new T.Matrix4(), M2 = new T.Matrix4(), V1 = new T.Vector3(), S1 = new T.Vector3(), Q1 = new T.Quaternion(), E1 = new T.Euler();
const mixHex = (a, b, t) => '#' + C1.set(a).lerp(C2.set(b), t).getHexString();
const dyn = (n, k) => new T.InstancedBufferAttribute(new Float32Array(n * k), k).setUsage(T.DynamicDrawUsage);

// ───────── 形狀煙火：平面圖案上的點（半徑約 1） ─────────
const outline = (f, n) => Array.from({ length: n }, (_, i) => f((i / n) * TAU));
const HEART = outline(a => [1.02 * Math.sin(a) ** 3, (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) / 15.5 + 0.1], 60);
const STAR = Array.from({ length: 60 }, (_, i) => { const u = (i / 60) * 10, k = Math.floor(u), f = u - k, P = j => { const a = (j * PI) / 5, r = j % 2 ? 0.47 : 1.1; return [Math.sin(a) * r, Math.cos(a) * r]; }, a = P(k), b = P(k + 1); return [lerp(a[0], b[0], f), lerp(a[1], b[1], f)]; });
const PAW = [...outline(a => [0.56 * Math.sin(a) * (1 - 0.12 * Math.cos(a)), -0.42 + 0.43 * Math.cos(a)], 26), ...[[-0.78, 0.12], [-0.3, 0.6], [0.3, 0.6], [0.78, 0.12]].flatMap(([x, y]) => outline(a => [x + 0.2 * Math.sin(a), y + 0.27 * Math.cos(a)], 11))];
const SHAPES = { heart: HEART, star: STAR, paw: PAW };

// ───────── 煙火粒子池 ─────────
// kind：0 花瓣（拖著尾巴的光點）｜1 金粉（會閃）｜2 一團光｜3 光圈
export class Fire {
  constructor(max = 5200) {
    this.max = max; this.i = 0; this.t = 0; this.end = 0; this.r = rng32(41); this.lo = max; this.hi = -1;
    const g = (this.geo = new T.InstancedBufferGeometry()); g.setAttribute('position', new T.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = max;
    for (const k of ['iP', 'iV', 'iC', 'iK']) { this[k] = dyn(max, 4); g.setAttribute(k, this[k]); } this.iP.array.fill(-99);
    this.mat = new T.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, toneMapped: false, blending: T.AdditiveBlending, uniforms: { uT: { value: 0 } },
      vertexShader: `attribute vec4 iP, iV, iC, iK; uniform float uT; varying vec3 vC; varying vec3 vQ; varying float vK;
        vec3 at(float t){ float d = iK.y, e = (1. - exp(-d * t)) / d; return iP.xyz + iV.xyz * e - vec3(0., iK.z * (t - e) / d, 0.); }
        void main(){
          float t = uT - iP.w, L = iV.w; if (t < 0. || t > L) { gl_Position = vec4(9., 9., 9., 1.); return; }
          float u = t / L, s = iC.w, k = floor(iK.x + .5), rn = iK.w; vec2 q = vec2(position.x, position.y); vec4 h = viewMatrix * vec4(at(t), 1.); vK = k; vec3 c = iC.rgb; float a = 1.;
          if (k > 1.5) { s *= k > 2.5 ? .35 + .75 * (1. - pow(1. - u, 3.)) : .75 + .35 * u; h.xy += vec2(q.x, q.y * 2. - 1.) * s; vQ = vec3(q.x, q.y * 2. - 1., u); a = k > 2.5 ? (1. - u) * (1. - u) : (1. - u) * (1. - u) * smoothstep(0., .06, u + .03); vC = c * a; gl_Position = projectionMatrix * h; return; }
          float tw = sin(uT * (22. + rn * 30.) + rn * 50.), len = k < .5 ? .2 : .05; vec4 b = viewMatrix * vec4(at(max(0., t - len)), 1.);
          vec2 d = h.xy - b.xy; float l = length(d); vec2 n = l > 1e-4 ? d / l : vec2(0., 1.);
          s *= k < .5 ? 1. - .55 * u : .7 + .5 * max(0., tw); float px = -h.z * .0013; a = min(1., s / px); s = max(s, px); a *= a;
          vec2 m = mix(b.xy - n * s, h.xy + n * s, q.y) + vec2(n.y, -n.x) * q.x * s; vQ = vec3(q.x, q.y, (l + 2. * s) / s);
          if (k < .5) { c = mix(vec3(1.3, 1.2, 1.05), c, smoothstep(0., .14, u)); a *= mix(.12, 1., smoothstep(.02, .26, u)) * (1. - smoothstep(.45, 1., u)) * (u > .6 ? .6 + .4 * tw : 1.); }
          else a *= smoothstep(0., .08, u) * (1. - smoothstep(.5, 1., u)) * (.35 + .65 * smoothstep(-.3, .6, tw));
          vC = c * a; gl_Position = projectionMatrix * vec4(m, mix(b.z, h.z, q.y), 1.);
        }`,
      fragmentShader: `varying vec3 vC; varying vec3 vQ; varying float vK; void main(){
          if (vK > 2.5) { float r = length(vQ.xy), w = .12 * (1. - vQ.z) + .02; gl_FragColor = vec4(vC * smoothstep(w, 0., abs(r - .86)), 1.); return; }
          if (vK > 1.5) { float r = length(vQ.xy), f = max(0., 1. - r); gl_FragColor = vec4(vC * f * f * (.35 + f), 1.); return; }
          float L = vQ.z, y = vQ.y * L, e = max(0., max(1. - y, y - (L - 1.))), r = length(vec2(vQ.x, e)), f = max(0., 1. - r * r), tr = smoothstep(0., 1., vQ.y); gl_FragColor = vec4(vC * f * (.12 + .88 * tr * tr), 1.); }` });
    this.m = new T.Mesh(g, this.mat); this.m.frustumCulled = false; this.m.renderOrder = 6; this.g = this.m; this.m.onAfterRender = () => { this.lo = this.max; this.hi = -1; }; /* 真的畫出來（上傳完）才把範圍歸零：跳過不畫的格子寫的東西也要留著 */
  }
  // 放一顆粒子：位置、初速、顏色（可以大於 1）、大小、幾秒、種類、阻力、重力、延遲
  add(x, y, z, vx, vy, vz, c, s, life, kind = 0, drag = 3, grav = 1, delay = 0) {
    const i = this.i, f = i * 4, P = this.iP.array, V = this.iV.array, C = this.iC.array, K = this.iK.array; this.i = (i + 1) % this.max; const t0 = this.t + delay;
    P[f] = x; P[f + 1] = y; P[f + 2] = z; P[f + 3] = t0; V[f] = vx; V[f + 1] = vy; V[f + 2] = vz; V[f + 3] = life; C[f] = c[0]; C[f + 1] = c[1]; C[f + 2] = c[2]; C[f + 3] = s; K[f] = kind; K[f + 1] = drag; K[f + 2] = grav; K[f + 3] = this.r();
    if (i < this.lo) this.lo = i; if (i > this.hi) this.hi = i; if (t0 + life > this.end) this.end = t0 + life;
  }
  rgb(hex, k = 1, w = 0) { C1.set(hex); return [lerp(C1.r, 1, w) * k, lerp(C1.g, 1, w) * k, lerp(C1.b, 1, w) * k]; }
  // 菊花：一圈一圈的花瓣拖著尾巴張開，花心是另一個顏色，最後落下金粉
  burst(x, y, z, hex, R, o = {}) { // o.long：開得比較久、比較亮（選單預覽：背景很亮）
    const r = this.r, big = !!o.shape, n = o.dim ? 56 : big ? 80 : 120, d = 3.4, lf = o.long || 1, main = this.rgb(hex, o.long ? 3.4 : 2.4, 0.02), lite = this.rgb(hex, 2.3, 0.5), gold = [2.5, 1.55, 0.5], RR = R * (big ? 2.1 : o.dim ? 1.15 : 1.75);
    this.add(x, y, z, 0, 0, 0, this.rgb(hex, big ? 0.4 : 0.3, 0.3), R * 1.3, 0.24, 2); this.add(x, y, z, 0, 0, 0, this.rgb(hex, o.dim ? 0.07 : 0.15), R * 2.2, 1.3, 2); if (!o.dim) this.add(x, y, z, 0, 0, 0, this.rgb(hex, 0.45, 0.2), R * 1.08, 0.45, 3);
    const a0 = r() * TAU; for (let i = 0; i < n; i++) { const b = 1 - (2 * (i + 0.5)) / n, a = a0 + i * 2.39996, q = Math.sqrt(1 - b * b), v = RR * d * (0.93 + r() * 0.12); this.add(x, y, z, Math.cos(a) * q * v, b * v, Math.sin(a) * q * v * 0.8, big ? [1.5, 0.85, 0.25] : i % 6 === 5 ? lite : main, (big ? 0.05 : 0.1) * (o.long ? 1.7 : 1), (1.25 + r() * 0.5) * lf, 0, d, 1.5); }
    if (!o.dim && !big) for (let i = 0; i < 26; i++) { const b = 1 - (2 * (i + 0.5)) / 26, a = i * 2.39996 - a0, q = Math.sqrt(1 - b * b), v = RR * 0.48 * d; this.add(x, y, z, Math.cos(a) * q * v, b * v, Math.sin(a) * q * v, (i % 2 ? gold : lite).map(v => v * 0.6), 0.06, 0.75 + r() * 0.25, 0, d, 1.2); } // 花心
    const m = o.dim ? 8 : big ? 60 : 24; for (let i = 0; i < m; i++) { const a = r() * TAU, q = Math.sqrt(r()) * RR * 1.02; this.add(x + Math.cos(a) * q, y + Math.sin(a) * q * 0.95, z + (r() - 0.5), Math.cos(a) * 0.4, -0.15, 0, r() < 0.7 ? gold : lite, 0.05 + r() * 0.035, 1.1 + r() * (big ? 1.5 : 0.8), 1, 1.2, 1.5, 0.4 + r() * 0.35); } // 慢慢落下的金粉
    if (big) this.shape(x, y, z, hex, R, o.shape, lf);
  }
  shape(x, y, z, hex, R, name, lf = 1) { // 大成功：肉球、愛心、星星
    const L = SHAPES[name] || HEART, d = 5, c = this.rgb(hex, 2.9, 0.12), w = this.rgb(hex, 2.5, 0.75), k = R * 1.45; for (let j = 0; j < 2; j++) for (const [px, py] of L) { const s = j ? 0.8 : 1; this.add(x, y, z + 0.1, px * k * s * d, py * k * s * d + 0.4, 0, j ? w : c, (j ? 0.08 : 0.15) * (lf > 1 ? 1.5 : 1), (1.65 + this.r() * 0.35) * lf, 0, d, 0.5); }
    this.add(x, y, z, 0, 0, 0, this.rgb(hex, 0.9, 0.4), R * 2.3, 0.7, 3);
  }
  far(x, y, z, R, w) { // 遠方天邊的煙火（只是布景）：小小的、金色或銀白，不會跟玩家的混在一起
    const r = this.r, c = w ? [1.5, 1.6, 2.1] : [2.2, 1.35, 0.5]; this.add(x, y, z, 0, 0, 0, c.map(v => v * 0.16), R * 1.6, 0.8, 2); for (let i = 0; i < 64; i++) { const b = 1 - (2 * (i + 0.5)) / 64, a = i * 2.39996, q = Math.sqrt(1 - b * b), v = R * 2.2 * (0.9 + r() * 0.2); this.add(x, y, z, Math.cos(a) * q * v, b * v, 0, c, R * 0.026, 1.9 + r() * 0.8, i % 3 ? 0 : 1, 2.2, R * 0.3); }
  }
  chain(x, y, z, hex, R) { this.burst(x, y, z, hex, R); const r = this.r; for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU + 0.2, X = x + Math.cos(a) * R * 0.72, Y = y + Math.sin(a) * R * 0.72, dl = 0.1 + r() * 0.22, c = this.rgb(['#ff7eb6', '#ffd23f', '#5fd6b7', '#8fb4ff'][i % 4], 2.4); this.add(X, Y, z, 0, 0, 0, c.map(v => v * 0.5), 0.8, 0.25, 2, 1, 0, dl); for (let k = 0; k < 12; k++) { const b = (k / 12) * TAU; this.add(X, Y, z, Math.cos(b) * 3.4, Math.sin(b) * 3.4, 0, c, 0.055, 0.55 + r() * 0.2, 0, 4, 1.4, dl); } } } // 煙火球：周圍再連環爆一圈小花
  tail(x, y, z, vx, vy, vz, hex) { const r = this.r, j = () => (r() - 0.5) * 0.9; this.add(x, y, z, vx * 0.05 + j(), vy * 0.05 + j(), vz * 0.05 + j(), r() < 0.35 ? this.rgb(hex, 1.9, 0.35) : [2.3, 1.45, 0.55], 0.05 + r() * 0.03, 0.35 + r() * 0.4, 1, 2, 1.6); }
  head(x, y, z, hex, dt) { this.add(x, y, z, 0, 0, 0, this.rgb(hex, 1.7, 0.45), 0.5, Math.max(0.05, dt * 1.7), 2); }
  muzzle(x, y, z, hex) { const r = this.r; this.add(x, y, z, 0, 0, 0, this.rgb(hex, 1.3, 0.6), 0.85, 0.22, 2); for (let i = 0; i < 16; i++) { const a = r() * TAU, v = 0.4 + r() * 1.3; this.add(x, y, z, Math.cos(a) * v, 2.6 + r() * 3.6, Math.sin(a) * v, [2.4, 1.6, 0.6], 0.022 + r() * 0.016, 0.3 + r() * 0.3, 0, 3, 5); } }
  pick(x, y, z, hex = '#ffc61a', n = 7) { const r = this.r, c = this.rgb(hex, 2.4, 0.25); this.add(x, y, z, 0, 0, 0, c.map(v => v * 0.5), 0.75, 0.22, 2); for (let i = 0; i < n; i++) { const a = ((i + r() * 0.5) / n) * TAU; this.add(x, y, z, Math.cos(a) * 4, Math.sin(a) * 4, 0, c, 0.06, 0.4, 0, 5, 1); } }
  update(dt) { // 只上傳這一格寫過的那一段
    this.t += dt; this.mat.uniforms.uT.value = this.t; this.m.visible = this.t <= this.end + 0.05; if (this.hi < 0) return;
    for (const k of ['iP', 'iV', 'iC', 'iK']) { const a = this[k]; a.clearUpdateRanges(); a.addUpdateRange(this.lo * 4, (this.hi - this.lo + 1) * 4); a.needsUpdate = true; }
  }
  clear() { this.iP.array.fill(-99); this.lo = 0; this.hi = this.max - 1; this.end = 0; }
  dispose() { this.geo.dispose(); this.mat.dispose(); }
}

// ───────── 夜空裡的東西 ─────────
// 零件：頂點顏色＋自發光 e（1 以上就會有光暈）。明暗在著色器裡自己算，不吃場景的燈
class Parts {
  constructor() { this.l = []; }
  add(geo, m, c, e = 0, c2 = null) { const g = geo.index ? geo.toNonIndexed() : geo; for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); g.computeBoundingBox(); const p = g.attributes.position, n = p.count, y0 = g.boundingBox.min.y, h = g.boundingBox.max.y - y0 || 1, a = new Float32Array(n * 4); C1.set(c); C2.set(c2 || c); for (let i = 0; i < n; i++) { const t = (p.getY(i) - y0) / h; a.set([lerp(C1.r, C2.r, t), lerp(C1.g, C2.g, t), lerp(C1.b, C2.b, t), e], i * 4); } g.setAttribute('aC', new T.BufferAttribute(a, 4)); if (m) g.applyMatrix4(m); this.l.push(g); return this; }
  hull(geo, m, c, e, w) { const g = geo.index ? geo.toNonIndexed() : geo.clone(), p = g.attributes.position, N = g.attributes.normal; for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) + N.getX(i) * w[0], p.getY(i) + N.getY(i) * w[1], p.getZ(i) + N.getZ(i) * w[2]); for (const a of [p, N]) for (let i = 0; i < a.count; i += 3) { const x = a.getX(i), y = a.getY(i), z = a.getZ(i); a.setXYZ(i, a.getX(i + 1), a.getY(i + 1), a.getZ(i + 1)); a.setXYZ(i + 1, x, y, z); } return this.add(g, m, c, e); } // 外框：往外長一圈、面翻過來，只有從後面露出來的那一圈看得到
  geo() { return T.mergeGeometries(this.l, false); }
}
const pawParts = (P, z, s, c, e) => { for (const [x, y, rx, ry] of [[0, -0.075, 0.125, 0.095], [-0.145, 0.055, 0.048, 0.062], [-0.053, 0.13, 0.05, 0.066], [0.053, 0.13, 0.05, 0.066], [0.145, 0.055, 0.048, 0.062]]) P.add(G.ball(1, 12, 5), mx(x * s, y * s, z, 0, 0, 0, rx * s, ry * s, 0.035), c, e); };
const GEO = {
  coin() { const P = new Parts(); P.add(G.cyl(0.36, 0.36, 0.09, 28), mx(0, 0, 0, PI / 2), '#ffcb1f', 0.5).add(G.tor(0.36, 0.066, 6, 26), null, '#ff9c12', 0.34); pawParts(P, 0.045, 1.35, '#fff6bc', 0.75); return P.geo(); },
  big() { const P = new Parts(); P.add(G.cyl(0.52, 0.52, 0.12, 36), mx(0, 0, 0, PI / 2), '#ff9d0a', 0.34).add(G.tor(0.53, 0.095, 10, 36), null, '#ff3d55', 0.3).add(G.tor(0.655, 0.04, 6, 36), null, '#ffe27a', 0.6); for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU; P.add(G.ball(0.045, 8, 6), mx(Math.sin(a) * 0.53, Math.cos(a) * 0.53, 0.085), '#fff6c0', 0.9); } pawParts(P, 0.06, 1.95, '#fff3b0', 0.7); return P.geo(); },
lan() { // 天燈：下面亮、上面暗的紙燈，有一張笑臉，外面一圈白色的亮邊（才不會跟背景的燈籠混在一起）
    const P = new Parts(), body = () => G.lathe([[0.3, -0.5], [0.36, -0.42], [0.46, 0.05], [0.47, 0.25], [0.4, 0.45], [0.22, 0.56], [0, 0.6]], 20); P.add(body(), null, '#ffd257', 0.75, '#ff6a3a').hull(body(), null, '#fffdf2', 1.1, [0.075, 0.075, 0.075]).add(G.tor(0.31, 0.04, 6, 20), mx(0, -0.5, 0, PI / 2), '#a8542c', 0.1).add(G.ball(0.14, 12, 8), mx(0, -0.52, 0, 0, 0, 0, 1, 1.4, 1), '#fff3b0', 2);
    for (const s of [-1, 1]) P.add(G.ball(0.055, 10, 8), mx(s * 0.16, 0.08, 0.42, 0, 0, 0, 1, 1.35, 0.5), '#5a2418').add(G.ball(0.06, 10, 6), mx(s * 0.27, -0.03, 0.375, 0, s * 0.5, 0, 1.2, 0.7, 0.4), '#ff6f6a', 0.5); P.add(G.tor(0.075, 0.022, 6, 12, PI), mx(0, 0.02, 0.44, 0, 0, PI), '#5a2418'); return P.geo(); },
  ball() { // 花火玉：米色的紙球、紅色的帶子、點著的引線
    const P = new Parts(), red = '#e2382f'; P.add(G.ball(0.46, 24, 16), null, '#e8cd96', 0.25, '#fff0cc').hull(G.ball(0.46, 20, 14), null, '#5b2a1c', 0, [0.045, 0.045, 0.045]).add(G.tor(0.45, 0.075, 8, 28), mx(0, 0, 0, PI / 2 + 0.12), red, 0.3).add(G.tor(0.45, 0.075, 8, 28), mx(0, 0, 0, 0, PI / 2 + 0.35), red, 0.3).add(G.cyl(0.13, 0.17, 0.12, 14), mx(0, 0.48, 0), red, 0.2).add(G.cap(0.035, 0.22, 4, 8), mx(0.06, 0.63, 0, 0, 0, -0.5), '#fff3dc', 0.4).add(G.ball(0.12, 10, 8), mx(0.15, 0.77, 0), '#fff3b0', 2.2); return P.geo(); },
  crow() { // 烏鴉：近黑的深紫色、淡紫色外框、黃眼睛、皺著眉頭。面向 +X
    const P = new Parts(), c = '#22123a', d = '#3d2660', o = '#d9ccff', w = [0.06, 0.06, 0.06], body = [[() => G.ball(0.4, 20, 14), mx(0, 0, 0, 0, 0, 0, 1.12, 0.95, 0.9)], [() => G.ball(0.31, 18, 12), mx(0.36, 0.24, 0)], [() => G.box(0.42, 0.1, 0.3, 0.05), mx(-0.55, 0.06, 0, 0, 0, -0.28)], [() => G.cone(0.07, 0.24, 8), mx(0.28, 0.58, 0, 0, 0, 0.6)]]; for (const [f, m] of body) P.add(f(), m, c, 0.12, d).hull(f(), m, o, 0.55, w); P.add(G.cone(0.13, 0.38, 12), mx(0.78, 0.18, 0, 0, 0, -PI / 2 - 0.2, 1, 1, 0.8), '#ff9226', 0.35);
    for (const s of [-1, 1]) P.add(G.ball(0.125, 14, 10), mx(0.45, 0.29, s * 0.2), '#ffd91f', 1).add(G.ball(0.052, 10, 8), mx(0.535, 0.275, s * 0.29), '#1b1030').add(G.box(0.3, 0.085, 0.09, 0.03), mx(0.47, 0.4, s * 0.27, 0, 0, -0.5), c, 0.05); return P.geo(); },
  wing() { const P = new Parts(), c = '#22123a', d = '#3d2660', L = [[mx(-0.05, 0.36, 0, 0, 0, 0, 0.26, 0.42, 0.06), [0.2, 0.13, 0.4]], ...[0, 1, 2].map(i => [mx(-0.16 + i * 0.13, 0.72 - i * 0.05, 0, 0, 0, 0.3 - i * 0.25, 0.075, 0.2, 0.05), [0.6, 0.25, 0.4]])]; for (const [m, w] of L) P.add(G.ball(1, 14, 8), m, c, 0.12, d).hull(G.ball(1, 14, 8), m, '#d9ccff', 0.55, w); return P.geo(); },
  no() { const P = new Parts(); for (const a of [-PI / 4, PI / 4]) P.add(G.box(0.86, 0.24, 0.12, 0.06), mx(0, 0, 0.05, 0, 0, a), '#ff1226', 0.12).add(G.box(1.0, 0.38, 0.06, 0.03), mx(0, 0, -0.08, 0, 0, a), '#fff8ea', 0.3); return P.geo(); }, // 「不要炸」的紅色 ×
};
const bag = new Map(), once = (k, f) => { if (!bag.has(k)) { const o = f(); (o.userData ||= {}).shared = true; bag.set(k, o); } return bag.get(k); };
const skyMat = () => once('sky', () => new T.ShaderMaterial({ fog: false, toneMapped: false,
  vertexShader: 'attribute vec4 aC; varying vec4 vC; varying vec3 vN, vP; void main(){ vC = aC; mat3 m = mat3(instanceMatrix); vN = normalize(normalMatrix * (m * (normal / vec3(dot(m[0], m[0]), dot(m[1], m[1]), dot(m[2], m[2]))))); vec4 p = modelViewMatrix * instanceMatrix * vec4(position, 1.); vP = -normalize(p.xyz); gl_Position = projectionMatrix * p; }',
  fragmentShader: 'varying vec4 vC; varying vec3 vN, vP; void main(){ vec3 n = normalize(vN), v = normalize(vP); if (dot(n, v) < 0.) n = -n; float l = max(0., dot(n, normalize(vec3(-.35, .75, .6)))), r = pow(1. - max(0., dot(n, v)), 2.5), s = pow(max(0., dot(n, normalize(vec3(-.3, .6, 1.2)))), 36.); vec3 c = vC.rgb * (.5 + .55 * l + vC.a); c += mix(vC.rgb, vec3(1.), .4) * (r * .4 + s * .45); gl_FragColor = vec4(c, 1.); }' }));
const haloMat = () => once('halo', () => new T.ShaderMaterial({ fog: false, toneMapped: false, transparent: true, depthWrite: false, blending: T.AdditiveBlending,
  vertexShader: 'attribute vec4 iP, iC; varying vec2 q; varying vec4 c; void main(){ q = position.xy; c = iC; vec4 p = viewMatrix * vec4(iP.xyz, 1.); p.xy += q * iP.w; p.z -= .7; gl_Position = projectionMatrix * p; }',
  fragmentShader: 'varying vec2 q; varying vec4 c; void main(){ float r = length(q), f = max(0., 1. - r); gl_FragColor = vec4(c.rgb * (f * f * .9 + c.a * smoothstep(.07, 0., abs(r - .8))), 1.); }' }));
const HALO = { coin: [0.42, 0.27, 0.03, 0.68], big: [1, 0.5, 0.08, 1.75], lan: [0.7, 0.5, 0.36, 1.45], ball: [0.85, 0.6, 0.24, 1.3], crow: [0.26, 0.2, 0.46, 1.25] }, SIZE = { coin: 1.12, big: 1.12, lan: 1.12, ball: 1.08, crow: 1.15 }, CAP = { coin: 260, big: 24, lan: 20, ball: 20, crow: 28, wing: 56, no: 28 };
export class Sky {
  constructor() {
    this.g = new T.Group(); this.m = {}; this.n = {}; for (const k in CAP) { const m = new T.InstancedMesh(once('g-' + k, GEO[k]), skyMat(), CAP[k]); m.instanceMatrix.setUsage(T.DynamicDrawUsage); m.frustumCulled = false; m.count = 0; m.visible = false; this.m[k] = m; this.g.add(m); }
    const g = (this.hg = new T.InstancedBufferGeometry()); g.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); this.hP = dyn(260, 4); this.hC = dyn(260, 4); g.setAttribute('iP', this.hP); g.setAttribute('iC', this.hC); this.h = new T.Mesh(g, haloMat()); this.h.frustumCulled = false; this.h.renderOrder = 2; this.g.add(this.h); this.fl = []; this.th = []; this.born = new Map();
  }
  put(k, x, y, z, rx, ry, rz, s, sy = s) { const i = this.n[k]; if (i >= CAP[k]) return; M1.compose(V1.set(x, y, z), Q1.setFromEuler(E1.set(rx, ry, rz)), S1.set(s, sy, s)); M1.toArray(this.m[k].instanceMatrix.array, i * 16); this.n[k] = i + 1; }
  crow(x, y, z, dir, t, s) { const f = Math.sin(t * 11), tilt = 0.1 * Math.sin(t * 2.3), ry = dir > 0 ? -0.5 : PI + 0.5; this.put('crow', x, y + f * -0.07 * s, z, 0, ry, tilt, s); /* 兩片翅膀：從背上往兩邊張開，上下拍 */ E1.set(0, ry, tilt); M2.compose(V1.set(x, y + f * -0.07 * s, z), Q1.setFromEuler(E1), S1.set(s, s, s)); for (const e of [-1, 1]) { const i = this.n.wing; if (i >= CAP.wing) return; M1.makeRotationX(e * (0.75 - f * 0.75)).setPosition(-0.05, 0.2, e * 0.2).premultiply(M2); M1.toArray(this.m.wing.instanceMatrix.array, i * 16); this.n.wing = i + 1; } }
  halo(k, x, y, z, s, ring = 0) { const i = this.hn, H = HALO[k]; if (i >= 260) return; this.hn = i + 1; this.hP.setXYZW(i, x, y, z, H[3] * s); this.hC.setXYZW(i, H[0], H[1], H[2], ring); }
  fly(x, y, z, x1, y1, z1, delay = 0, k = 'coin') { if (this.fl.length < 90) this.fl.push({ x, y, z, x1, y1, z1, t: -delay, T: 0.55 + Math.random() * 0.12, k, a: Math.random() * TAU }); } // 炸到的金幣先彈開，再飛回毛孩身上
  steal(x, y, z, n) { this.th.push({ x, y, z, n, t: 0, d: x > 0 ? -1 : 1 }); } // 被炸到的烏鴉叼著金幣溜走
  update(dt, t, list, map) { // list：st.g.sky；map(x, z) → [X, Y, Z]
    for (const k in CAP) this.n[k] = 0; this.hn = 0; const seen = this.seen || (this.seen = new Set()); seen.clear();
    for (const o of list) {
      const p = map(o.x, o.z), k = o.k, ph = o.id * 1.7; let b = this.born.get(o.id) || 0; b = Math.min(1, b + dt * 3); this.born.set(o.id, b); seen.add(o.id); const v = o.vis ?? 1; if (v <= 0.01) continue; const s = SIZE[k] * back(b) * v;
      if (k === 'coin') { this.put('coin', p[0], p[1], p[2], 0.05, 0.75 * Math.sin(t * 2.4 + o.x * 0.5 + ph * 0.1), 0.08 * Math.sin(t * 1.7 + ph), s); this.halo('coin', p[0], p[1], p[2], s); }
      else if (k === 'big') { this.put('big', p[0], p[1], p[2], 0, 0.6 * Math.sin(t * 2.1 + ph), 0, s * (1 + 0.05 * Math.sin(t * 6))); this.halo('big', p[0], p[1], p[2], s * (1 + 0.08 * Math.sin(t * 6))); }
      else if (k === 'lan') { this.put('lan', p[0], p[1], p[2], 0.04, 0.35 * Math.sin(t * 0.9 + ph), 0.1 * Math.sin(t * 1.3 + ph), s); this.halo('lan', p[0], p[1], p[2], s * (1 + 0.05 * Math.sin(t * 9 + ph))); }
      else if (k === 'ball') { const q = 0.5 + 0.5 * Math.sin(t * 7 + ph); this.put('ball', p[0], p[1], p[2], 0, 0.4 * Math.sin(t * 1.2 + ph), 0.22 * Math.sin(t * 1.9 + ph), s * (1 + 0.06 * q)); this.halo('ball', p[0], p[1], p[2], s * (1 + 0.12 * q), 0.35); }
      else { this.crow(p[0], p[1], p[2], o.v, t + ph, s * 1.12); this.halo('crow', p[0], p[1], p[2], s); if (o.warn) this.put('no', p[0], p[1] + 1.12 * s, p[2] + 0.6, 0, 0, 0.12 * Math.sin(t * 9), s * (0.95 + 0.14 * Math.sin(t * 12))); }
    }
    if (this.born.size > seen.size + 60) for (const id of this.born.keys()) if (!seen.has(id)) this.born.delete(id);
    for (const f of this.fl) { f.t += dt; if (f.t < 0) { this.put(f.k, f.x, f.y, f.z, 0, 0, 0, 1.2); continue; } const u = f.t / f.T; if (u >= 1) { f.done = 1; continue; } const e = u * u * (3 - 2 * u), o = Math.sin(u * PI) * 0.9; this.put(f.k, lerp(f.x, f.x1, e) + Math.cos(f.a) * o, lerp(f.y, f.y1, e) + Math.sin(f.a) * o * 0.6 + 0.6 * Math.sin(Math.min(1, u * 2.2) * PI), lerp(f.z, f.z1, u ** 1.6), 0, u * 9 + f.a, 0, lerp(1.2, f.k === 'big' ? 0.3 : 0.42, u)); }
    if (this.fl.length) this.fl = this.fl.filter(f => !f.done);
    for (const h of this.th) { h.t += dt; const u = h.t / 1.7, j = Math.sin(h.t * 26) * Math.max(0, 0.3 - h.t) * 0.8, x = h.x + h.d * h.t * h.t * 3.4 + j, y = h.y + 0.7 * h.t + h.t * h.t * 1.7, s = 1.25 * (1 - smooth(0.8, 1, u)); this.crow(x, y, h.z + 0.4, h.d, h.t * 1.9, s); this.halo('crow', x, y, h.z, s); for (let i = 0; i < h.n; i++) this.put('coin', x + (i - 0.5) * 0.5, y - 0.75 * s, h.z + 0.5, 0, h.t * 7 + i, 0, s * 0.75); if (u >= 1) h.done = 1; } if (this.th.length) this.th = this.th.filter(h => !h.done);
    for (const k in CAP) { const m = this.m[k]; m.count = this.n[k]; m.visible = m.count > 0; if (m.visible) m.instanceMatrix.needsUpdate = true; } this.hg.instanceCount = this.hn; this.h.visible = this.hn > 0; this.hP.needsUpdate = this.hC.needsUpdate = true;
  }
  dispose() { for (const k in this.m) this.m[k].dispose(); this.hg.dispose(); }
}

// ───────── 準星：大圈是爆炸範圍、小圈是玩家色、右下角掛著小頭像；飛行中落點留一個小靶 ─────────
export class Reticles {
  constructor(colors, avatars) {
    const n = (this.n = colors.length), cv = document.createElement('canvas'), S = 160; cv.width = S * 4; cv.height = S * 2; const c = cv.getContext('2d'); this.tex = new T.CanvasTexture(cv); this.tex.colorSpace = T.SRGBColorSpace; this.tex.minFilter = T.LinearMipmapLinearFilter; this.tex.generateMipmaps = true;
    colors.forEach((hex, i) => { const x = (i % 4) * S, y = Math.floor(i / 4) * S; c.fillStyle = '#102449'; c.beginPath(); c.arc(x + S / 2, y + S / 2, S * 0.49, 0, TAU); c.fill(); c.fillStyle = hex; c.beginPath(); c.arc(x + S / 2, y + S / 2, S * 0.455, 0, TAU); c.fill(); c.fillStyle = mixHex(hex, '#fff8ea', 0.78); c.beginPath(); c.arc(x + S / 2, y + S / 2, S * 0.385, 0, TAU); c.fill(); if (avatars[i]) { const im = new Image(); im.onload = () => { if (this.dead) return; c.drawImage(im, x + S * 0.14, y + S * 0.12, S * 0.72, S * 0.72); this.tex.needsUpdate = true; }; im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(avatars[i].replace('<svg ', '<svg width="160" height="160" ')); } });
    const g = (this.geo = new T.InstancedBufferGeometry()); g.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); this.P = dyn(n * 2, 4); this.K = dyn(n * 2, 4); this.C = dyn(n * 2, 3); g.setAttribute('iP', this.P); g.setAttribute('iK', this.K); g.setAttribute('iC', this.C); this.cols = colors.map(h => new T.Color(h)); this.pop = colors.map(() => 0);
    this.mat = new T.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, fog: false, toneMapped: false, premultipliedAlpha: true, blending: T.CustomBlending, blendSrc: 201, blendDst: 205, blendSrcAlpha: 200, blendDstAlpha: 201, uniforms: { tA: { value: this.tex }, uT: { value: 0 } }, // One、OneMinusSrcAlpha
      vertexShader: 'attribute vec4 iP, iK; attribute vec3 iC; varying vec2 q; varying vec4 k; varying vec3 c; void main(){ q = position.xy * 2.6; k = iK; c = iC; vec4 p = viewMatrix * vec4(iP.xyz, 1.); p.xy += q * iP.w; gl_Position = projectionMatrix * p; if (iK.w <= 0.) gl_Position = vec4(9., 9., 9., 1.); }',
      fragmentShader: `varying vec2 q; varying vec4 k; varying vec3 c; uniform sampler2D tA; uniform float uT; vec4 o; float px;
        void lay(vec3 col, float a){ o = vec4(col * a + o.rgb * (1. - a), a + o.a * (1. - a)); } float ln(float d, float w){ return smoothstep(w + px, w - px, abs(d)); }
        void main(){ o = vec4(0.); px = fwidth(q.x) * .8; float r = length(q), a = atan(q.x, q.y), al = k.w; vec3 ink = vec3(.012, .02, .07), cr = vec3(1., .94, .8);
          if (k.x < .5) { /* 準星。k.y 編號、k.z 裝填進度 0～1；q 的單位就是世界單位 */
            float R = floor(k.y / 8.) * .01, id = mod(k.y, 8.), ds = smoothstep(-.1, .1, sin(a * 15. + uT * 1.2)); lay(c, ln(r - R, .075) * ds * .55); lay(c, ln(r - R, .035) * ds * .85);
            float rr = .6; lay(ink, smoothstep(.6, .3, r) * .22); lay(ink, ln(r - rr - .02, .2)); float on = step(a / 6.2832 + .5, k.z); lay(mix(c * .5, c, on), ln(r - rr, .1)); lay(cr, ln(r - rr + .065, .02) * step(.999, k.z));
            vec2 t = abs(q); float tk = max(min(t.x, t.y) - .05, abs(max(t.x, t.y) - .63) - .2); lay(ink, smoothstep(px, -px, tk - .055)); lay(cr, smoothstep(px, -px, tk)); lay(ink, smoothstep(.13 + px, .13 - px, r)); lay(cr, smoothstep(.085 + px, .085 - px, r));
            vec2 b = (q - vec2(.86, -.86)) / .54; if (max(abs(b.x), abs(b.y)) < 1.) { vec2 uv = (b * .5 + .5); uv = (vec2(mod(id, 4.), 1. - floor(id / 4.)) + uv) / vec2(4., 2.); vec4 s = texture2D(tA, uv); lay(s.rgb, s.a * smoothstep(1., .96, length(b))); }
          } else { /* 已鎖定的落點：外圈往內縮，縮到底就炸 */
            float u = k.z, w = 1.5 - 1.02 * u, an = uT * 2.6; lay(ink, ln(r - w, .1) * .7); lay(c, ln(r - w, .06)); vec2 p = mat2(cos(an), sin(an), -sin(an), cos(an)) * q; float x = max(min(abs(p.x + p.y), abs(p.x - p.y)) * .7071 - .055, r - .4); lay(ink, smoothstep(px, -px, x - .06)); lay(mix(c, cr, .25), smoothstep(px, -px, x)); }
          gl_FragColor = o * al; }` });
    this.m = this.g = new T.Mesh(g, this.mat); this.m.frustumCulled = false; this.m.renderOrder = 12;
  }
  kick(i) { this.pop[i] = 1; }
  // list：[{ x, y, z, R 爆炸半徑, load 裝填 0～1, lock: null 或 { x, y, z, u } }]
  update(dt, t, list) {
    this.mat.uniforms.uT.value = t; list.forEach((o, i) => { this.pop[i] = Math.max(0, this.pop[i] - dt * 5); const c = this.cols[i], s = 1 - 0.2 * Math.sin(this.pop[i] * PI); this.P.setXYZW(i + this.n, o.x, o.y, o.z + 0.4, s); this.K.setXYZW(i + this.n, 0, i + 8 * Math.round(o.R * 100), o.load, 1); const L = o.lock; if (L) this.P.setXYZW(i, L.x, L.y, L.z + 0.2, 1); this.K.setXYZW(i, 1, 0, L ? L.u : 0, L ? 1 : 0); this.C.setXYZ(i, c.r, c.g, c.b); this.C.setXYZ(i + this.n, c.r, c.g, c.b); }); this.P.needsUpdate = this.K.needsUpdate = this.C.needsUpdate = true;
  }
  dispose() { this.dead = true; this.geo.dispose(); this.mat.dispose(); this.tex.dispose(); }
}

// ───────── 河岸 ─────────
const FRONT = 6.5, LIFT = 0.6; // 毛孩站的那一排
export const spotZ = FRONT, spotY = LIFT, tube = (x, out = V1) => out.set(x + 0.64, LIFT + 1.02, FRONT - 0.42); // LIFT：整個河岸墊高，河面才蓋得住背景的石板廣場
const waterMat = () => new T.ShaderMaterial({ fog: false, toneMapped: false, uniforms: { uT: { value: 0 }, uL: { value: Array.from({ length: 10 }, () => new T.Vector4()) }, uX: { value: new Float32Array(10) } },
  vertexShader: 'varying vec3 w; void main(){ vec4 p = modelMatrix * vec4(position, 1.); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
  fragmentShader: `varying vec3 w; uniform float uT; uniform vec4 uL[10]; uniform float uX[10]; ${NOISE}
    void main(){ /* 倒影是直的一條一條：把水面的點換算成「畫面上的左右」，跟天上的東西對齊 */
      float D = 19. - w.z, sx = w.x / D * 27., far = clamp((5. - w.z) / 14.6, 0., 1.), f = mix(5., 11., far); vec2 q = vec2(w.x * .55, w.z * f * .35);
      float n = vn(q + vec2(uT * .25, uT * .9)) * .6 + vn(q * 2.1 - vec2(uT * .5, uT * .7)) * .4, rip = n - .5, x = sx + rip * mix(1.7, .8, far);
      vec3 c = mix(vec3(.018, .03, .13), vec3(.12, .07, .2), far * far); c += vec3(.05, .06, .16) * smoothstep(.62, .8, n);
      float lg = pow(.5 + .5 * sin(x * 2.05 + sin(x * .7) * 1.4), 5.) * smoothstep(.36, .62, n); c += vec3(1., .42, .12) * lg * (.12 + .6 * far * far); /* 對岸燈籠的倒影 */
      float br = smoothstep(.34, .68, n); for (int i = 0; i < 10; i++) { float d = (x - uX[i]) / (1.15 + 1.2 * (1. - far)); c += uL[i].rgb * uL[i].w * (exp(-d * d) * (.2 + br) + .05); }
      gl_FragColor = vec4(c, 1.); }` });
export class Shore {
  constructor(xs, colors, M) {
    this.n = xs.length; this.xs = xs; this.g = new T.Group(); this.g.position.y = LIFT; this.kick = xs.map(() => 0); const k = new Kit(5), W = 15, y0 = -0.1;
    // 木棧台
    for (let i = -7; i <= 7; i++) k.add('matte', G.box(1.94, 0.2, 5.6, 0.05), mx(i * 1.98, y0, FRONT + 1.5), i % 2 ? '#b9804c' : '#c98f56', { j: 0.05 }); k.add('matte', G.box(W * 2, 0.34, 0.2, 0.07), mx(0, -0.2, FRONT - 1.36), '#8f5a34').add('gloss', G.box(W * 2, 0.12, 0.24, 0.05), mx(0, 0.02, FRONT - 1.32), '#d8432f'); // 棧台後緣一條朱紅色的邊
    // 對岸的石頭護岸
    for (let i = 0; i < 30; i++) k.add('matte', G.box(1.5, 0.5, 0.6, 0.16), mx((i - 14.5) * 1.52, -0.24, -9.75), i % 3 === 0 ? '#8d86a0' : i % 3 === 1 ? '#7c7794' : '#98909f', { j: 0.06 });
    // 兩側的燈籠柱：一根紅柱子、橫桿、三顆燈籠
    for (const s of [-1, 1]) { const X = s * 8.05, Z = FRONT - 0.7; k.add('gloss', G.cyl(0.09, 0.12, 4.6, 14), mx(X, 2.2, Z), '#d8432f').add('gloss', G.ball(0.17, 14, 10), mx(X, 4.56, Z), '#ffc861').add('gloss', G.cap(0.06, 1.5, 4, 10), mx(X - s * 0.62, 4.15, Z, 0, 0, PI / 2), '#b5342a'); [[0.35, 3.45, '#ff5a3c'], [1.05, 3.45, '#ffd9a0']].forEach(([dx, y, c]) => { const x = X - s * dx; k.add('glow', G.ball(0.34, 18, 14), mx(x, y, Z, 0, 0, 0, 1, 1.12, 1), c, { top: mixHex(c, '#fff3c4', 0.35) }).add('gloss', G.cyl(0.15, 0.17, 0.08, 14), mx(x, y + 0.38, Z), '#3b2a3a').add('gloss', G.cyl(0.17, 0.15, 0.08, 14), mx(x, y - 0.38, Z), '#3b2a3a').add('matte', G.cyl(0.02, 0.02, 0.4, 6), mx(x, y + 0.55, Z), '#3b2a3a'); }); }
    this.own = { glow: new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false, color: new T.Color(1.35, 1.2, 1.1) }) }; k.build({ matte: M.matte, gloss: M.gloss, glow: this.own.glow }, { parent: this.g });
    // 砲筒、引爆器：每人一組，用 instancing
    const inst = (parts, mat, tint) => { const kk = new Kit(3); parts(kk); const g = kk.build({ a: mat }).children[0].geometry, m = new T.InstancedMesh(g, mat, this.n); m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; xs.forEach((x, i) => { m.setMatrixAt(i, mx(x, 0, FRONT)); if (tint) m.setColorAt(i, C1.set(colors[i])); }); this.g.add(m); return m; };
    this.tubeB = inst(q => q.add('a', G.cyl(0.24, 0.27, 0.16, 18), mx(0, 0.08, 0), '#5b3a2a').add('a', G.tor(0.235, 0.045, 8, 20), mx(0, 0.98, 0, PI / 2), '#ffd98a').add('a', G.cyl(0.2, 0.2, 0.02, 16), mx(0, 0.965, 0), '#1b2440').add('a', G.tor(0.225, 0.035, 8, 20), mx(0, 0.32, 0, PI / 2), '#e6c08a').add('a', G.tor(0.225, 0.035, 8, 20), mx(0, 0.7, 0, PI / 2), '#e6c08a'), M.gloss); this.tubeC = inst(q => q.add('a', G.cyl(0.225, 0.225, 0.86, 20), mx(0, 0.52, 0), '#ffffff'), M.gloss, true);
    this.boxB = inst(q => q.add('a', G.box(0.42, 0.26, 0.3, 0.06), mx(0, 0.13, 0.66), '#a9683a').add('a', G.box(0.46, 0.05, 0.34, 0.025), mx(0, 0.265, 0.66), '#e6c08a'), M.matte); this.boxC = inst(q => q.add('a', G.cap(0.06, 0.3, 4, 10), mx(0, 0.0, 0.66, 0, 0, PI / 2), '#ffffff').add('a', G.cyl(0.028, 0.028, 0.5, 8), mx(0, -0.24, 0.66), '#d9d4c4'), M.gloss, true); this.boxC.castShadow = false;
    // 河面
    const wg = new T.PlaneGeometry(64, 1, 1, 1), p = wg.attributes.position; for (let i = 0; i < 4; i++) { const f = p.getY(i) > 0; p.setXYZ(i, p.getX(i), f ? -0.12 : -0.52, f ? -9.6 : FRONT - 1.4); } p.needsUpdate = true; this.water = new T.Mesh(wg, waterMat()); this.water.frustumCulled = false; this.g.add(this.water); // 遠的那一邊稍微抬高（騙鏡頭），水面在低角度才看得到
    // 水燈：漂在河上的小紙燈
    const l = new Kit(4); l.add('a', G.box(0.42, 0.44, 0.42, 0.07), mx(0, 0.32, 0), '#ff9a3c', { top: '#ffe9b0' }).add('a', G.box(0.6, 0.09, 0.6, 0.04), mx(0, 0.05, 0), '#6b3d2c'); this.lg = l.build({ a: this.own.glow }).children[0].geometry; this.lan = new T.InstancedMesh(this.lg, this.own.glow, 16); this.lan.frustumCulled = false; const r = rng32(8); this.L = Array.from({ length: 16 }, (_, i) => ({ x: -17 + (i * 34) / 16 + r(), z: -7.6 + (i % 4) * 2.5 + r(), a: r() * 6, v: 0.22 + r() * 0.1 })); this.g.add(this.lan);
    this.lights = Array.from({ length: 10 }, () => ({ k: 0 })); this.li = 0; this.pose(0);
  }
  light(x, hex, k = 1) { const L = this.lights[this.li], u = this.water.material.uniforms; L.k = k; C1.set(hex); u.uL.value[this.li].set(lerp(C1.r, 1, 0.12), lerp(C1.g, 1, 0.12), lerp(C1.b, 1, 0.12), k); u.uX.value[this.li] = x; this.li = (this.li + 1) % 10; } // 煙火在河面的倒影
  fire(i) { this.kick[i] = 1; }
  pose(t, act) {
    this.xs.forEach((x, i) => { const k = this.kick[i], sq = Math.sin(k * PI) * 0.25 * k; M1.compose(V1.set(x + 0.64, 0, FRONT - 0.42), Q1.setFromEuler(E1.set(-0.1, 0, clamp(x * 0.012, -0.1, 0.1))), S1.set(1 + sq * 0.7, 1 - sq, 1 + sq * 0.7)); this.tubeB.setMatrixAt(i, M1); this.tubeC.setMatrixAt(i, M1); const a = act ? act[i] : 9, h = a < 0.12 ? lerp(0.64, 0.37, a / 0.12) : a < 0.5 ? 0.37 : 0.64 - 0.37 * Math.max(0, 1 - (a - 0.5) * 5); this.boxC.setMatrixAt(i, M1.makeTranslation(x, h, FRONT)); }); /* 把手：按下去的時候往下壓 */
    this.tubeB.instanceMatrix.needsUpdate = this.tubeC.instanceMatrix.needsUpdate = this.boxC.instanceMatrix.needsUpdate = true;
    this.L.forEach((o, i) => { const x = ((o.x + o.v * t + 18) % 36) - 18, y = lerp(-0.52, -0.12, (5.1 - o.z) / 14.7) + 0.03 * Math.sin(t * 1.7 + o.a); this.lan.setMatrixAt(i, mx(x, y, o.z, 0.05 * Math.sin(t * 1.3 + o.a), o.a, 0.05 * Math.sin(t + o.a), 0.92)); }); this.lan.instanceMatrix.needsUpdate = true;
  }
  update(dt, t, act) { const u = this.water.material.uniforms; u.uT.value = t; this.lights.forEach((l, i) => { l.k = damp(l.k, 0, 2.6, dt); u.uL.value[i].w = l.k < 0.01 ? 0 : l.k; }); for (let i = 0; i < this.n; i++) this.kick[i] = Math.max(0, this.kick[i] - dt * 4); this.pose(t, act); }
  dispose() { this.g.traverse(o => { if (o.isMesh) { o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); } }); this.water.material.dispose(); this.own.glow.dispose(); }
}

// 選單預覽用：煙火後面一片柔柔的夜色，把亮著燈的攤子壓暗，煙火的顏色才跳得出來
export class Veil {
  constructor(w, h, k = 0.8) { this.g = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({ blending: T.CustomBlending, /* 不標透明：跟著不透明的東西照 renderOrder 排，之後畫的金幣才不會一起被壓暗 */ depthWrite: false, depthTest: false, fog: false, toneMapped: false, uniforms: { uS: { value: new T.Vector2(w, h) }, uK: { value: k } }, vertexShader: 'varying vec2 q; uniform vec2 uS; void main(){ q = position.xy; vec4 p = modelViewMatrix * vec4(0., 0., 0., 1.); p.xy += q * uS; gl_Position = projectionMatrix * p; }', fragmentShader: 'varying vec2 q; uniform float uK; void main(){ float r = length(q); gl_FragColor = vec4(.012, .02, .10, uK * smoothstep(1., .35, r)); }' })); this.g.renderOrder = 1; this.g.frustumCulled = false; }
  dispose() { this.g.geometry.dispose(); this.g.material.dispose(); }
}
// 選單預覽用：廣場中間一排砲筒
export class Tubes {
  constructor(xs, colors, M) { this.g = new T.Group(); this.k = xs.map(() => 0); this.t = xs.map((x, i) => { const k = new Kit(2); k.add('gloss', G.cyl(0.42, 0.42, 1.5, 22), mx(0, 0.8, 0), colors[i]).add('gloss', G.cyl(0.46, 0.55, 0.3, 22), mx(0, 0.15, 0), '#5b3a2a').add('gloss', G.tor(0.43, 0.09, 8, 24), mx(0, 1.55, 0, PI / 2), '#ffd98a').add('gloss', G.tor(0.43, 0.06, 8, 24), mx(0, 0.85, 0, PI / 2), '#e6c08a'); const g = k.build({ gloss: M.gloss }); g.position.x = x; this.g.add(g); return g; }); }
  fire(i) { this.k[i] = 1; }
  update(dt) { this.t.forEach((g, i) => { this.k[i] = Math.max(0, this.k[i] - dt * 4); const s = Math.sin(this.k[i] * PI) * 0.22; g.scale.set(1 + s * 0.7, 1 - s, 1 + s * 0.7); }); }
  dispose() { this.g.traverse(o => o.geometry?.dispose()); }
}

// 煙火照亮河岸：把環境光和輪廓光往煙火的顏色推一下，再慢慢退回去（不加新的燈，材質不用重編）
export class Glow {
  constructor(stage) { this.s = stage; this.c0 = stage.hemi.color.clone(); this.i0 = stage.hemi.intensity; this.r0 = SHARED.uRim.value.clone(); this.c = new T.Color('#ffffff'); this.k = 0; }
  hit(hex, k) { this.c.lerp(C1.set(hex), 0.7); this.k = Math.min(1.25, Math.max(this.k, k)); }
  update(dt) { this.k = damp(this.k, 0, 4.2, dt); const h = this.s.hemi, k = this.k; h.color.copy(this.c0).lerp(this.c, Math.min(0.6, k * 0.6)); h.intensity = this.i0 + k * 0.6; SHARED.uRim.value.copy(this.r0); C2.copy(this.c).multiplyScalar(k * 0.75); SHARED.uRim.value.add(C2); }
  dispose() { this.s.hemi.color.copy(this.c0); this.s.hemi.intensity = this.i0; SHARED.uRim.value.copy(this.r0); }
}

// 開場先把材質編好，第一次放煙火才不會卡
export function warmHanabi(stage) {
  const g = new T.Group(), M = { matte: toy({ roughness: 0.8 }), gloss: toy({ roughness: 0.3, key: 'g' }) }, fire = new Fire(200), sky = new Sky(), ret = new Reticles(['#ff4d4d'], ['']), veil = new Veil(1, 1), sh = new Shore([0], ['#ff4d4d'], M); fire.burst(0, 0, 0, '#ff4d4d', 1); fire.update(0.1);
  sky.update(0.4, 1, ['coin', 'big', 'lan', 'ball', 'crow'].map((k, id) => ({ id, k, x: 0, z: 0, v: 1 })), () => [0, 0, 0]); ret.update(0.1, 1, [{ x: 0, y: 0, z: 0, R: 1, load: 1, lock: null }]); g.add(fire.g, sky.g, ret.g, veil.g, sh.g);
  const rt = stage.r.getRenderTarget(); stage.scene.add(g); stage.r.setRenderTarget(stage.pipe.main || null); stage.r.compile(stage.scene, stage.dir.cam); stage.r.setRenderTarget(rt); stage.scene.remove(g); for (const o of [fire, sky, ret, veil, sh]) o.dispose(); M.matte.dispose(); M.gloss.dispose();
}
