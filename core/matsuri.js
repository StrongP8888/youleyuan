// 日式祭典（夏日縁日）的背景：park.scene('matsuri') 換上來的整套場景，全部用程式堆。介面說明在 docs/R4.md「祭典場地」。
// 座標跟遊樂園一樣：X 往右、Z 往鏡頭（南），中央半徑 13 留給場地；北邊（-Z）是背景。
//
// 佈局（從場地往外）：
//   半徑 13.6 內     石板廣場（場地、觀眾）
//   z -10 ～ -19     比賽鏡頭上方那一條：正中間櫓台（太鼓）、左右各一排屋台、夏天的綠樹、松樹、竹子、小池塘和紅橋
//   |x| 14 ～ 20     兩側的屋台、樹、風車架
//   z -25 以北       大鳥居、參道兩旁的屋台、神社、五重塔、圓圓的山（有一座像富士山）、月亮。都壓得很低：從煙火大會的鏡頭看，
//                    仰角 7 度以上全部留給夜空
// 分組：near 會投影子；det 場地附近但不投影子；north 是 z < -22 的東西，比賽鏡頭看不到時整組不畫（park.cull()）。
import { T, SHARED } from './stage.js';
import { toy, Kit, G as G0, mx } from './geo.js';
import { rng32, lerp, TAU } from './util.js';

const PI = Math.PI, V3 = (x, y, z) => new T.Vector3(x, y, z), f = v => Number(v).toFixed(3);
const G = { ...G0, box: (w, h, d, r = 0.06, s = 1) => G0.box(w, h, d, r, s) };
const C = { shu: '#e8472f', shu2: '#c93322', cream: '#fff3dc', wood: '#b9793f', wood2: '#d9a566', dark: '#5b3a2c', tile: '#46507e', tile2: '#5d6aa0', stone: '#b9b4ae', stone2: '#d2ccc2', navy: '#24346b', ai: '#3f6fd0', gold: '#ffd23f', pink: '#ff9cc4', green: '#3fa35a', bulb: '#ffdf9c' };

// ───────── 佈局資料 ─────────
const YAGURA = [0, -12.9];
const STALLS = [ // [x, z, 轉向, 種類, 屋頂色]
  [-6.6, -12.7, 0.06, 'tako', C.shu], [-12.1, -12.1, 0.18, 'kori', '#4cb8ff'], [6.6, -12.7, -0.06, 'ringo', '#ffb52e'], [12.1, -12.1, -0.18, 'mask', '#5fc9a8'],
  [-17.1, -6.6, PI / 2 - 0.35, 'wata', C.pink], [17.1, -6.6, -PI / 2 + 0.35, 'dango', '#8f7bff'], [-17.6, 0.2, PI / 2 - 0.05, 'ringo', C.shu], [17.6, 0.2, -PI / 2 + 0.05, 'tako', '#4cb8ff'],
];
const FAR_STALLS = [[-7.2, -30, 0.5, 'kori', C.shu], [7.2, -30, -0.5, 'dango', '#4cb8ff'], [-8, -36.5, 0.5, 'mask', '#ffb52e'], [8, -36.5, -0.5, 'wata', '#5fc9a8'], [-15, -27, 0.2, 'tako', C.pink], [15, -27, -0.2, 'ringo', C.shu], [-22.5, -26, 0.1, 'dango', '#8f7bff'], [22.5, -26, -0.1, 'kori', '#ffb52e'], [-30, -24, 0.2, 'ringo', '#4cb8ff'], [30, -24, -0.2, 'tako', C.shu]];
const POLES = [[-9.7, -9.9], [9.7, -9.9], [-14.7, 2.4], [14.7, 2.4], [-13.4, 11.6], [13.4, 11.6]];
const PATHS = [['c', 0, 0, 13.7], ['l', 0, -10, 0, -60, 3], ['c', YAGURA[0], YAGURA[1], 4.4], ['l', -21, -10.3, 21, -10.3, 1.7], ['l', -15, 0, -46, 4, 1.8], ['l', 15, 0, 46, 4, 1.8], ['l', 0, 12, 0, 60, 2.8], ['l', -34, -24, 34, -24, 2.2], ['c', 0, -57, 10]];
const LIGHTS = [[-6.6, -11], [-12.1, -10.6], [6.6, -11], [12.1, -10.6], [-15.2, -6.6], [15.2, -6.6], [-15.8, 0.3], [15.8, 0.3], [0, -11.5], [-3.5, -9.6], [3.5, -9.6], [-6, -29], [6, -29], [-15, -25.4], [15, -25.4], [0, -50]];

const GROUND_FS = `{
  vec2 p = vW.xz; float r = length(p), d = pathD(p), aw = fwidth(d) * .8 + .015;
  /* 圓形廣場：一圈一圈的石板；參道：錯縫的長石板；外面是苔綠的草地 */
  float ring = floor(r / 1.36), n = floor(6.28318 * (ring + .6) * 1.36 / 1.9), an = (atan(p.x, p.y) / 6.28318 + .5) * n + .5 * mod(ring, 2.);
  vec2 a1 = vec2(abs(fract(an) - .5) * 6.28318 * r / max(n, 1.), abs(fract(r / 1.36) - .5) * 1.36), h1 = vec2(3.14159 * r / max(n, 1.), .68); vec2 e1 = h1 - a1; float j1 = min(e1.x, e1.y), id1 = h21(vec2(ring, floor(mod(an, max(n, 1.)))));
  vec2 q = p / vec2(1.9, 1.15); q.x += .5 * mod(floor(q.y), 2.); vec2 e2 = (.5 - abs(fract(q) - .5)) * vec2(1.9, 1.15); float j2 = min(e2.x, e2.y), id2 = h21(floor(q));
  float inP = step(r, 13.7), j = mix(j2, j1, inP), id = mix(id2, id1, inP), w = fwidth(r) * .7 + .012;
  vec3 st = mix(vec3(.62, .55, .47), vec3(.74, .68, .59), id); st = mix(st, vec3(.60, .60, .66), step(.86, id) * .5); st = mix(st, vec3(.76, .55, .45), step(id, .1) * .45); st *= .95 + .1 * vn(p * 3.);
  float band = inP * smoothstep(.09 + w, .09, abs(r - 12.92)); st = mix(st, vec3(.86, .22, .12), band * .75);
  vec3 col = mix(st * vec3(.66, .66, .62), st, smoothstep(.025, .025 + w * 1.6, j));
  float chk = smoothstep(-.2, .2, vn(p * .22) + .3 * vn(p * .9) - .62); vec3 gr = mix(vec3(.185, .42, .135), vec3(.27, .52, .155), chk) * (.88 + .24 * vn(p * .35)) * (.94 + .12 * vn(p * 5.)); gr = mix(gr, vec3(.22, .46, .19), smoothstep(60., 130., r) * .6);
  col = mix(col, vec3(.84, .79, .71), smoothstep(-.4 - aw, -.4 + aw, d)); col = mix(col, gr * .6, smoothstep(-aw, aw, d)); col = mix(col, gr, smoothstep(.12, .4, d));
  /* 夜晚：地面壓暗、偏藍，越往外越暗；屋台、燈籠底下留著暖色的光暈。場地旁邊（半徑 13 內）只壓一點，觀眾和邊界才看得清楚 */
  float out1 = smoothstep(9., 17., r); vec3 nt = mix(vec3(.40, .50, .80), vec3(.17, .25, .50), out1);
  diffuseColor.rgb = col * mix(vec3(1.), nt, uNight); totalEmissiveRadiance += col * (lamps(p) * mix(.62, .42, uNight) + vec3(.34, .32, .62) * uLamp * mix(.15, .08, uNight));
}`;
const GLSL = `uniform float uLamp, uNight; float smn(float a, float b){ float h = clamp(.5 + .5 * (b - a) / 1.4, 0., 1.); return mix(b, a, h) - 1.4 * h * (1. - h); }
float sg(vec2 p, vec2 a, vec2 b){ vec2 q = p - a, e = b - a; return length(q - e * clamp(dot(q, e) / dot(e, e), 0., 1.)); }
float pathD(vec2 p){ float d = 1e3; ${PATHS.map(p => `d = smn(d, ${p[0] === 'c' ? `length(p - vec2(${f(p[1])}, ${f(p[2])})) - ${f(p[3])}` : `sg(p, vec2(${f(p[1])}, ${f(p[2])}), vec2(${f(p[3])}, ${f(p[4])})) - ${f(p[5])}`});`).join(' ')} return d; }
vec3 lamps(vec2 p){ float s = 0.; vec2 q; ${LIGHTS.map(([x, z]) => `q = p - vec2(${f(x)}, ${f(z)}); s += 1.15 / (1. + dot(q, q) * .13);`).join(' ')} return vec3(1., .56, .24) * min(s, 1.35) * uLamp; }`;

// ───────── 幾何小工具 ─────────
const flat = (g, y = 0) => g.rotateX(-PI / 2).translate(0, y, 0);
// 翹角的屋頂：底部半寬 X × 半深 Z、頂部（屋脊）半寬 x1 × 半深 z1、高 h、四個角往上翹 up。sub 每邊切幾段
function hip(X, Z, x1, z1, h, up = 0.3, sub = 6, rows = 4) {
  const v = [], S = [[0, 1], [1, 0], [0, -1], [-1, 0]], P = (s, t, k) => { const a = lerp(X, x1, k), b = lerp(Z, z1, k), y = h * (0.62 * k + 0.38 * k * k) + up * Math.abs(t) ** 3 * (1 - k) ** 2; return s[1] ? [t * a * s[1], y, b * s[1]] : [a * s[0], y, -t * b * s[0]]; };
  for (const s of S) for (let i = 0; i < sub; i++) for (let j = 0; j < rows; j++) { const t0 = (i / sub) * 2 - 1, t1 = ((i + 1) / sub) * 2 - 1, k0 = j / rows, k1 = (j + 1) / rows, A = P(s, t0, k0), B = P(s, t1, k0), D = P(s, t0, k1), E = P(s, t1, k1); v.push(...A, ...B, ...D, ...B, ...E, ...D); }
  const g0 = new T.BufferGeometry(); g0.setAttribute('position', new T.Float32BufferAttribute(v, 3)); g0.computeVertexNormals(); return g0;
}
// 一條布：剖面 [z, y]
function cloth(w, prof) { const v = [], ix = []; prof.forEach(([z, y]) => v.push(-w / 2, y, z, w / 2, y, z)); for (let i = 0; i < prof.length - 1; i++) ix.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3); const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(v, 3)); g.setIndex(ix); g.computeVertexNormals(); return g; }
const tube = (pts, r, n = 10, k = 6) => new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(p => V3(...p))), n, r, k);

export class Matsuri {
  constructor(park) {
    this.p = park; this.low = park.low; this.g = new T.Group(); this.g.name = 'matsuri'; this.north = new T.Group(); this.g.add(this.north); this.r = rng32(717); this.block = []; this.lan = []; this.blobs = []; this.wheels = []; this.strips = []; this.own = []; this.t = 0;
    this.mats(); const near = (this.near = new Kit(31)), det = (this.det = new Kit(32)), nor = (this.nor = new Kit(33));
    { const add = nor.add; nor.add = function (m, g, ...a) { const q = g.parameters; return add.call(this, m, g.type === 'SphereGeometry' && q.widthSegments > 10 && q.thetaLength === PI ? G.ball(q.radius, 9, 6) : g, ...a); }; } /* 遠處的球用省的 */
    this.ground(); this.yagura(near); STALLS.forEach(([x, z, a, t, c]) => this.yatai(near, x, z, a, t, c)); FAR_STALLS.forEach(([x, z, a, t, c]) => this.yatai(nor, x, z, a, t, c)); this.poles(near, det); this.garden(near, det); this.gate(nor); this.shrine(nor); this.trees(near, det, nor); this.hills(nor);
    const put = (k, o, parent) => { for (const m of k.build(this.M, o).children.slice()) parent.add(m); }; put(near, {}, (this.nearG = new T.Group())); this.g.add(this.nearG); const dg = new T.Group(); put(det, { cast: false }, dg); park.strip(dg); this.g.add(dg); const ng = new T.Group(); put(nor, { cast: false, recv: false }, ng); park.strip(ng); this.north.add(ng); /* 鏡頭都在南邊：看不到的背面不畫 */
    this.soft(); this.sky();
  }
  mats() {
    const P = this.p.M, L = this.p.uL; this.M = { matte: P.matte, gloss: P.gloss, cloth: P.cloth, lit: P.lit, leaf: P.leaf, far: P.far, win: P.win, glow: P.glow, water: P.water, cloud: P.cloud };
    const own = m => { this.own.push(m); return m; }; this.uN = { value: 0 };
    this.M.leaf = own(toy({ roughness: 0.85, key: 'mt-leaf', rim: 0.9, vs: 'transformed.xz += vec2(sin(uTime * 1.3 + position.x * .5), cos(uTime * 1.1 + position.z * .6)) * .014 * clamp(position.y - 1.5, 0., 4.);', u: { ...L, uNight: this.uN }, fsHead: 'uniform float uLamp, uNight;', fs: 'diffuseColor.rgb *= mix(vec3(1.), vec3(.40, .52, .80), uNight); totalEmissiveRadiance += diffuseColor.rgb * vec3(.7, .8, 1.) * uLamp * .14;' })); /* 樹葉：夜晚壓暗偏藍 */
    // 山和遠處的樹：入夜變成藍紫色的剪影
    this.M.hill = own(toy({ roughness: 0.95, key: 'mt-hill', rim: 0.25, u: { ...L, uNight: this.uN }, fsHead: 'uniform float uLamp, uNight;', fs: '{ float l = dot(diffuseColor.rgb, vec3(.3, .6, .1)); diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.20, .22, .52), vec3(.045, .06, .21), uNight) * (.5 + l), uLamp * mix(.72, .94, uNight)); totalEmissiveRadiance += diffuseColor.rgb * uLamp * .16; }' }));
    this.M.ground = own(toy({ roughness: 0.92, key: 'mt-ground', world: true, rim: 0.15, u: { ...L, uNight: this.uN }, fsHead: GLSL, fs: GROUND_FS }));
  }
  ground() { const m = new T.Mesh(flat(new T.CircleGeometry(230, 96), -0.03), this.M.ground); m.receiveShadow = true; m.name = 'ground'; this.g.add(m); }
  blob(x, z, R, a = 0.35) { this.blobs.push([x, z, R, a]); }
  // 燈籠：掛在 (x, y, z) 下面。s 大小、k 圖案編號（看 lanternTex）
  lantern(x, y, z, s = 1, k = 0, north = false) { this.lan.push([x, y, z, s, k, north]); }
  string(k, a, b, sag, gap = 1.05, s = 0.8, north = false, pat = [1, 0, 4, 0]) {
    k.add('matte', new T.TubeGeometry(new T.QuadraticBezierCurve3(a, a.clone().lerp(b, 0.5).setY((a.y + b.y) / 2 - sag * 2), b), 10, 0.025, 4), null, '#6b4a3a');
    const n = Math.max(2, Math.round(a.distanceTo(b) / gap)); for (let i = 1; i < n; i++) { const t = i / n; this.lantern(lerp(a.x, b.x, t), lerp(a.y, b.y, t) - sag * 4 * t * (1 - t), lerp(a.z, b.z, t), s, pat[i % pat.length], north); }
  }

  // ───────── 櫓台：盆踊りの高台，紅白幕、朱紅欄杆、大太鼓 ─────────
  yagura(k) {
    const [x, z] = YAGURA, W = 2.15, H = 1.55; this.block.push([x, z, 3]); this.blob(x, z, 3.7, 0.4);
    k.at(mx(x, 0, z), q => {
      for (let s = 0; s < 4; s++) q.at(mx(0, 0, 0, 0, (s * PI) / 2), e => { const n = 8, w = (W * 2) / n; for (let i = 0; i < n; i++) e.add('cloth', cloth(w, [[W + 0.02, H - 0.1], [W + 0.07, H * 0.5], [W + 0.02 + 0.07 * (i % 2), 0.12]]), mx((i - (n - 1) / 2) * w, 0, 0), i % 2 ? C.cream : C.shu); e.add('gloss', G.cap(0.075, W * 2, 3, 8), mx(0, H + 0.62, W + 0.12, 0, 0, PI / 2), C.shu); for (let i = 0; i < 6; i++) e.add('gloss', G.cyl(0.05, 0.05, 0.5, 8), mx((i - 2.5) * 0.82, H + 0.36, W + 0.12), C.shu); });
      q.add('matte', G.box(W * 2 + 0.6, 0.24, W * 2 + 0.6, 0.08), mx(0, H, 0), C.wood2); q.add('matte', G.box(W * 2 + 0.1, 0.03, W * 2 + 0.1, 0.01), mx(0, H + 0.125, 0), '#c98f56');
      for (const s of [-1, 1]) for (const e of [-1, 1]) { q.add('gloss', G.cyl(0.13, 0.15, 5.2, 12), mx(s * (W + 0.12), 2.6, e * (W + 0.12)), C.shu); q.add('gloss', G.cyl(0.17, 0.17, 0.12, 12), mx(s * (W + 0.12), H + 0.95, e * (W + 0.12)), C.gold); }
      this.roof(q, 0, 5.05, 0, W + 1, W + 1, 0.12, 0.12, 1.35, 0.42, C.tile, C.shu); q.add('gloss', G.ball(0.24, 14, 10), mx(0, 6.5, 0), C.gold); q.add('gloss', G.cone(0.13, 0.4, 10), mx(0, 6.82, 0), C.gold);
      // 太鼓：鼓面朝南北
      q.at(mx(0, H + 0.16, 0.1), e => { for (const s of [-1, 1]) { e.add('matte', G.box(0.2, 0.75, 1.15, 0.06), mx(s * 0.55, 0.3, 0, 0, 0, s * 0.25), C.dark); } e.add('gloss', G.lathe([[0.74, -0.72], [0.9, -0.4], [0.95, 0], [0.9, 0.4], [0.74, 0.72]], 26), mx(0, 0.98, 0, PI / 2), '#b5392a'); for (const s of [-1, 1]) { e.add('matte', G.cyl(0.76, 0.76, 0.06, 26), mx(0, 0.98, s * 0.73, PI / 2), '#fff0d2'); e.add('matte', G.tor(0.36, 0.07, 6, 24), mx(0, 0.98, s * 0.765), C.dark); for (let i = 0; i < 14; i++) { const a = (i * TAU) / 14; e.add('gloss', G.ball(0.055, 6, 4), mx(Math.cos(a) * 0.81, 0.98 + Math.sin(a) * 0.81, s * 0.62), C.gold); } } });
    });
    for (const s of [-1, 1]) for (const e of [-1, 1]) this.lantern(x + s * (W + 0.75), 4.95, z + e * (W + 0.75), 1.25, 2); for (let i = 0; i < 4; i++) this.lantern(x + (i - 1.5) * 1.05, 4.95, z + W + 0.55, 0.85, i % 2 ? 0 : 1);
    this.drum = [[x - 1.35, z + 0.55, 0.75, 1, H + 0.13], [x + 1.35, z + 0.55, -0.75, 1, H + 0.13]]; // 台上打太鼓的兩隻
  }
  // 屋頂：瓦＋簷下一圈＋屋脊
  roof(q, x, y, z, X, Z, x1, z1, h, up, c, trim, sub = 6) {
    q.add('lit', hip(X, Z, x1, z1, h, up, sub, sub > 4 ? 4 : 3), mx(x, y, z), c, { top: C.tile2 }); q.add('lit', hip(X, Z, X * 0.7, Z * 0.7, -0.14, up, sub, 1).scale(1, 1, -1), mx(x, y - 0.02, z), trim);
    if (x1 > 0.3) { q.add('gloss', G.cap(0.13 + h * 0.03, x1 * 2, 3, 8), mx(x, y + h + 0.06, z, 0, 0, PI / 2), trim); for (const s of [-1, 1]) q.add('gloss', G.ball(0.2 + h * 0.03, 10, 8), mx(x + s * (x1 + 0.1), y + h + 0.16, z), C.gold); }
  }

  // ───────── 屋台 ─────────
  yatai(k, x, z, ry, type, c) {
    const w = 4.3, d = 2.7, h = 1.95, far = k === this.nor, det = far ? k : this.det, W = V3(); this.block.push([x, z, 2.5]); this.blob(x, z, 2.9, 0.34); const M = mx(x, 0, z, 0, ry), m0 = det.m0; det.m0 = M;
    k.at(M, q => {
      q.add('matte', G.box(w, 0.12, d, 0.05), mx(0, 0.04, 0), C.wood2); q.add('lit', G.box(w * 0.94, h, 0.12, 0.05), mx(0, h / 2 + 0.1, -d * 0.42), '#ffe3b0'); det.add('win', G.box(w * 0.86, 0.16, 0.06, 0.02), mx(0, h - 0.1, -d * 0.42 + 0.1), '#ffe9bd');
      q.add('matte', G.box(w * 0.94, 0.82, 0.62, 0.08), mx(0, 0.46, d * 0.32), C.wood); q.add('matte', G.box(w, 0.12, 0.86, 0.05), mx(0, 0.92, d * 0.32), C.wood2); for (let i = 0; i < 5; i++) q.add('cloth', cloth(w * 0.17, [[d * 0.32 + 0.33, 0.84], [d * 0.32 + 0.36, 0.2]]), mx((i - 2) * w * 0.18, 0, 0), i % 2 ? C.cream : c);
      for (const s of [-1, 1]) for (const e of [-1, 1]) q.add('matte', G.cyl(0.08, 0.09, h, 6), mx(s * w * 0.46, h / 2, e * d * 0.42), C.dark);
      // 屋頂：直條布棚，中間高、往前後微微內凹；前面垂一排暖簾
      const n = 8, sw = (w * 1.12) / n, prof = [[-d * 0.64, h - 0.02], [-d * 0.34, h + 0.26], [0, h + 0.72], [d * 0.34, h + 0.26], [d * 0.66, h - 0.02], [d * 0.67, h - 0.3]]; for (let i = 0; i < n; i++) q.add('cloth', cloth(sw, prof), mx((i - (n - 1) / 2) * sw, 0, 0), i % 2 ? C.cream : c); for (const s of [-1, 1]) { const g = new T.BufferGeometry(), X = s * w * 0.56; g.setAttribute('position', new T.Float32BufferAttribute([X, h - 0.02, -d * 0.62, X, h + 0.68, 0, X, h - 0.02, d * 0.62], 3)); g.computeVertexNormals(); q.add('cloth', g, null, C.cream); }
      q.add('gloss', G.cap(0.075, w * 1.12, 2, 8), mx(0, h + 0.74, 0, 0, 0, PI / 2), c);
      for (let i = 0; i < 5; i++) q.add('cloth', cloth(w * 0.17, [[d * 0.5, h - 0.02], [d * 0.52, h - 0.34], [d * 0.5 + 0.03 * (i % 2), h - 0.62]]), mx((i - 2) * w * 0.186, 0, 0), i === 2 ? C.cream : c); /* 暖簾 */
      if (!far) for (let i = 0; i < 6; i++) det.add('gloss', G.ball(0.15, 8, 6), mx((i - 2.5) * w * 0.14, 1.12, d * 0.34), { tako: '#c98343', kori: ['#ff7f9c', '#6fd0ff', '#ffe27a'][i % 3], ringo: C.shu, mask: ['#fff6e6', C.pink, '#ffd23f'][i % 3], wata: ['#ffc4dc', '#bfe6ff'][i % 2], dango: ['#ffb3d1', '#fff6e6', '#9ed27a'][i % 3] }[type]);
      
    }); det.at(mx(0, h + 0.3, 0.62, 0.32), e => this.top[type](e, 0)); det.m0 = m0; /* 招牌放在屋頂前坡、往鏡頭傾；不投影子 */
    for (const s of [-1, 0, 1]) { W.set(s * w * 0.44, h - 0.03, d * 0.72).applyMatrix4(M); this.lantern(W.x, W.y, W.z, s ? 0.78 : 0.62, s ? 1 : 0, far); }
  }
  // 屋頂上的大招牌：從比賽鏡頭（上方）看一眼認得出賣什麼
  top = {
    tako: (q, y) => q.at(mx(0, y + 0.1, 0.15, 0.3), e => { e.add('matte', G.lathe([[0.75, 0], [1.0, 0.24], [0.95, 0.26], [0.7, 0.06], [0.001, 0.06]], 20), mx(0, 0, 0, 0, 0, 0, 1.45, 1, 0.82), '#f3d9a4'); [[-0.72, 0], [0.02, 0.08], [0.76, 0]].forEach(([X, Z], i) => { e.add('gloss', G.ball(0.47, 18, 12), mx(X, 0.42, Z), '#d9914a'); e.add('gloss', new T.SphereGeometry(0.485, 18, 6, 0, TAU, 0, PI * 0.36), mx(X, 0.42, Z, 0.12, i), '#7a3a20'); for (let j = 0; j < 6; j++) e.add('matte', G.box(0.13, 0.03, 0.05, 0.01), mx(X + Math.cos(j * 2.4) * 0.2, 0.9 - (j % 3) * 0.03, Z + Math.sin(j * 2.4) * 0.2, 0, j), j % 2 ? '#6cc65a' : '#ffe9b8'); }); e.add('matte', G.cyl(0.035, 0.035, 0.9, 6), mx(0.95, 0.95, 0.1, 0, 0, -0.5), C.wood2); }),
    kori: (q, y) => { q.add('gloss', G.lathe([[0.32, 0], [0.34, 0.08], [0.13, 0.16], [0.13, 0.28], [0.6, 0.62], [0.66, 0.66]], 22), mx(0, y - 0.08, 0), '#8fd8f2'); q.add('matte', G.lathe([[0.74, 0], [0.72, 0.2], [0.5, 0.62], [0.24, 0.92], [0.001, 1.02]], 20), mx(0, y + 0.52, 0), '#f4fbff'); q.add('gloss', G.lathe([[0.62, 0.42], [0.51, 0.62], [0.25, 0.94], [0.001, 1.05]], 20), mx(0, y + 0.52, 0), '#ff5f86'); q.add('gloss', G.ball(0.15, 12, 9), mx(0, y + 1.62, 0), C.shu); },
    ringo: (q, y) => { for (const [X, Z, s, t] of [[-0.78, 0.05, 0.9, 0.2], [0, 0.1, 1.1, 0], [0.8, 0.05, 0.9, -0.2]]) q.at(mx(X, y + 0.55, Z, 0.25, 0, t, s), e => { e.add('gloss', G.ball(0.5, 22, 15), null, '#f0283a'); e.add('gloss', G.lathe([[0.53, 0.02], [0.56, -0.12], [0.38, -0.4], [0.001, -0.53]], 18), null, '#ff8a3c'); e.add('matte', G.cyl(0.05, 0.05, 0.72, 8), mx(0, 0.78, 0), C.cream); e.add('gloss', G.ball(0.1, 8, 6), mx(-0.18, 0.26, 0.36), '#ffd9d0'); }); },
    mask: (q, y) => q.at(mx(0, y + 0.72, 0.25, -0.5), e => { e.add('gloss', G.ball(0.72, 24, 16), mx(0, 0, 0, 0, 0, 0, 1, 0.95, 0.5), '#fff8ea'); e.add('gloss', G.ball(0.34, 16, 11), mx(0, -0.24, 0.26, 0, 0, 0, 1, 0.75, 1), '#fff8ea'); e.add('gloss', G.ball(0.09, 10, 8), mx(0, -0.14, 0.62), C.navy); for (const s of [-1, 1]) { e.add('gloss', G.cone(0.27, 0.62, 12), mx(s * 0.46, 0.72, 0, 0, 0, -s * 0.28, 1, 1, 0.45), '#fff8ea'); e.add('gloss', G.cone(0.15, 0.4, 10), mx(s * 0.45, 0.68, 0.09, 0, 0, -s * 0.28, 1, 1, 0.4), C.shu); e.add('gloss', G.cap(0.055, 0.24, 3, 8), mx(s * 0.3, 0.12, 0.35, 0, 0.5 * s, PI / 2 + s * 0.4), C.navy); for (let i = 0; i < 2; i++) e.add('gloss', G.cap(0.04, 0.2, 2, 6), mx(s * 0.5, -0.16 - i * 0.15, 0.24, 0, s * 0.9, PI / 2 - s * 0.25), C.shu); } e.add('gloss', G.ball(0.1, 10, 8), mx(0, 0.42, 0.33, 0, 0, 0, 0.8, 1.4, 0.5), C.shu); }),
    wata: (q, y) => { for (const [X, c, s] of [[-0.62, '#ffc4dc', 1], [0.62, '#c9ecff', 0.92]]) { q.add('matte', G.cone(0.15, 0.9, 10), mx(X, y + 0.25, 0, PI), C.cream); for (const [a, b, r] of [[0, 0.95, 0.5], [-0.3, 0.8, 0.36], [0.3, 0.82, 0.36], [0.05, 1.34, 0.34], [0, 0.85, 0.42]]) q.add('matte', G.ball(r * s, 12, 9), mx(X + a, y + b * s, r === 0.42 ? 0.22 : 0), c); } },
    dango: (q, y) => { for (const [X, t] of [[-0.6, 0.12], [0.6, -0.12]]) q.at(mx(X, y + 0.35, 0.1, 0.2, 0, t), e => { ['#8fcf6a', '#fff6e6', '#ff9cc4'].forEach((c, i) => e.add('gloss', G.ball(0.4, 18, 12), mx(0, i * 0.62, 0, 0, 0, 0, 1, 0.9, 1), c)); e.add('matte', G.cyl(0.05, 0.05, 2.5, 8), mx(0, 0.62, 0), C.wood2); }); },
  };

  // ───────── 燈籠桿、從櫓台拉出去的燈籠串、風車架 ─────────
  poles(k, det) {
    const Y = 4.35; POLES.forEach(([x, z], i) => { this.block.push([x, z, 0.5]); this.blob(x, z, 0.75, 0.3); k.at(mx(x, 0, z), q => { q.add('gloss', G.lathe([[0.34, 0], [0.34, 0.16], [0.16, 0.3], [0.12, 0.6], [0.09, Y + 0.2]], 12), null, C.shu); q.add('gloss', G.tor(0.15, 0.05, 6, 12), mx(0, 1.3, 0, PI / 2), C.gold); q.add('gloss', G.ball(0.16, 12, 9), mx(0, Y + 0.3, 0), C.gold); }); });
    const [yx, yz] = YAGURA, top = (s, e) => V3(yx + s * 2.9, 4.9, yz + e * 2.9), at = i => V3(POLES[i][0], Y, POLES[i][1]);
    this.string(det, top(-1, 1), at(0), 0.3, 1.25, 0.62); this.string(det, top(1, 1), at(1), 0.3, 1.25, 0.62); this.string(det, at(0), at(2), 0.55, 1.12, 0.8); this.string(det, at(1), at(3), 0.55, 1.12, 0.8); this.string(det, at(2), at(4), 0.5, 1.12, 0.8); this.string(det, at(3), at(5), 0.5, 1.12, 0.8);
    this.string(det, top(-1, -1), V3(-15.5, 4.6, -18.6), 0.7, 1.15, 0.8); this.string(det, top(1, -1), V3(15.5, 4.6, -18.6), 0.7, 1.15, 0.8);
    for (const s of [-1, 1]) k.add('gloss', G.cyl(0.09, 0.12, 4.7, 10), mx(s * 15.5, 2.35, -18.6), C.shu);
    // 風車架：竹架上一排一排的風車
    for (const s of [-1, 1]) { const x = s * 14.6, z = -9.4, a = -s * 0.6; this.block.push([x, z, 1.2]); this.blob(x, z, 1.4, 0.25); k.at(mx(x, 0, z, 0, a), q => { for (const e of [-1, 1]) q.add('gloss', G.cyl(0.06, 0.06, 2.1, 8), mx(e * 0.95, 1.05, 0), '#8fb84e'); for (const y of [0.75, 1.32, 1.9]) q.add('gloss', G.cyl(0.045, 0.045, 2.1, 8), mx(0, y, 0, 0, 0, PI / 2), '#a9cc62'); }); for (let j = 0; j < 3; j++) for (let i = 0; i < 4; i++) { const X = (i - 1.5) * 0.52 + (j % 2) * 0.1; this.wheels.push([x + Math.cos(a) * X + Math.sin(a) * 0.12, 0.75 + j * 0.57, z - Math.sin(a) * X + Math.cos(a) * 0.12, a, [C.shu, C.gold, '#4cb8ff', C.pink, '#5fc9a8'][(i + j * 2 + (s > 0)) % 5]]); } }
    // 七夕的竹子：掛著五顏六色的短冊
    for (const [x, z, h] of [[-20.6, -15.5, 6.6], [20.6, -15.5, 6.6], [-9.6, -19.4, 6], [9.6, -19.4, 6]]) this.tanabata(k, det, x, z, h);
  }

  // ───────── 石燈籠、池塘和紅橋、花叢 ─────────
  toro(k, x, z, s = 1) { this.block.push([x, z, 0.7 * s]); this.blob(x, z, 0.95 * s, 0.35); k.at(mx(x, 0, z, 0, 0, 0, s), q => { q.add('matte', G.lathe([[0.55, 0], [0.55, 0.16], [0.38, 0.26], [0.2, 0.34], [0.18, 0.95], [0.22, 1.02], [0.46, 1.14], [0.46, 1.24], [0.001, 1.25]], 12), null, C.stone, { ao: 0.15 }); q.add('win', G.box(0.5, 0.42, 0.5, 0.07), mx(0, 1.46, 0), '#ffe9bd'); for (const a of [-1, 1]) for (const b of [-1, 1]) q.add('matte', G.box(0.12, 0.46, 0.12, 0.03), mx(a * 0.25, 1.46, b * 0.25), C.stone); q.add('matte', hip(0.62, 0.62, 0.1, 0.1, 0.42, 0.14, 4, 3), mx(0, 1.66, 0), C.stone2); q.add('matte', G.box(1, 0.06, 1, 0.02), mx(0, 1.68, 0), C.stone); q.add('matte', G.ball(0.15, 10, 8), mx(0, 2.15, 0), C.stone2); }); }
  bush(k, x, z, s, c = 0) { this.blob(x, z, 0.9 * s, 0.25); const A = [['#3f9a52', '#86cf5c'], ['#8d78dc', '#d3c6ff'], ['#4f8fd8', '#b9d6ff']][c]; for (const [a, b, r] of [[-0.55, 0, 0.5], [0.1, 0.12, 0.62], [0.65, -0.05, 0.48]]) k.add('leaf', G.ball(r * s, 10, 7), mx(x + a * s, r * 0.62 * s, z + b * s), A[0], { top: A[1], j: 0.05 }); }
  garden(k, det) {
    for (const s of [-1, 1]) { this.toro(k, s * 3.4, -9.7, 0.95); this.toro(k, s * 9.6, -16.6, 1); this.toro(k, s * 15.6, -3.6, 0.9); this.toro(k, s * 4.6, -18.6, 1); this.bush(det, s * 9.4, -11.6, 0.8, 2); this.bush(det, s * 4.4, -16.4, 0.95, 1); this.bush(det, s * 15.6, 3.4, 0.9, 1); this.bush(det, s * 19.6, -4, 1, 2); this.bush(det, s * 19.8, 3.6, 1.1, 0); this.bush(det, s * 11.8, -18.4, 1.1, 0); this.bush(det, s * 7.2, -19.2, 1, 2); this.bush(det, s * 17, 7.8, 1, 0); }
    // 兩個小池塘，上面一座紅色的拱橋
    for (const s of [-1, 1]) { const x = s * 17.6, z = -16.6; this.block.push([x, z, 3.2]); det.add('gloss', G.tor(1, 0.1, 7, 40), mx(x, 0.04, z, PI / 2, 0, 0, 3.1, 2.1, 2), C.stone2); det.add('water', flat(new T.CircleGeometry(1, 40), 0.08), mx(x, 0, z, 0, 0, 0, 3.05, 1, 2.05), '#3fb0de'); for (let i = 0; i < 4; i++) det.add('leaf', flat(new T.CircleGeometry(0.36, 12, 0.4, 5.5), 0.12), mx(x + Math.cos(i * 1.7 + s) * 2.2, 0, z + Math.sin(i * 1.7 + s) * 1.4, 0, i), '#6cc65a');
      k.at(mx(x, 0, z, 0, PI / 2 + s * 0.35), q => { const n = 9; for (let i = 0; i < n; i++) { const t = i / (n - 1) * 2 - 1, y = 0.22 + 0.85 * (1 - t * t); q.add('gloss', G.box(0.62, 0.13, 1.25, 0.04), mx(t * 2.35, y, 0, 0, 0, -t * 0.62), i % 2 ? '#e0563c' : C.shu); for (const e of [-1, 1]) if (i % 2 === 0) { q.add('gloss', G.cyl(0.06, 0.06, 0.62, 8), mx(t * 2.35, y + 0.34, e * 0.58), C.shu); q.add('gloss', G.ball(0.1, 8, 6), mx(t * 2.35, y + 0.7, e * 0.58), C.gold); } } for (const e of [-1, 1]) q.add('gloss', tube([-1, -0.5, 0, 0.5, 1].map(t => [t * 2.35, 0.77 + 0.85 * (1 - t * t), e * 0.58]), 0.055, 14, 6), null, C.shu); }); }
  }

  // ───────── 鳥居 ─────────
  torii(k, x, z, W, H, rope = true) { // W 兩柱中心的距離、H 笠木頂端的高度
    const r = H * 0.045, kas = (w, h, d, up, y, c) => { const s = new T.Shape(), n = 14; for (let i = 0; i <= n; i++) { const t = (i / n) * 2 - 1; s[i ? 'lineTo' : 'moveTo'](t * w, up * Math.abs(t) ** 2.4); } for (let i = n; i >= 0; i--) { const t = (i / n) * 2 - 1; s.lineTo(t * w * 1.03, h + up * Math.abs(t) ** 2.4); } k.add('lit', new T.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 2 }), mx(x, y, z - d / 2), c); };
    for (const s of [-1, 1]) { k.add('lit', G.cyl(r * 0.92, r * 1.12, H * 0.9, 18), mx(x + s * W * 0.5, H * 0.45, z, 0, 0, s * 0.03), C.shu); k.add('lit', G.cyl(r * 1.45, r * 1.6, H * 0.09, 18), mx(x + s * W * 0.513, H * 0.045, z), C.navy); this.blob(x + s * W * 0.51, z, r * 4, 0.4); this.block.push([x + s * W * 0.5, z, 0.9]); }
    k.add('lit', G.box(W * 1.24, H * 0.062, r * 1.5, 0.06), mx(x, H * 0.7, z), C.shu); k.add('lit', G.box(H * 0.1, H * 0.13, r * 1.4, 0.05), mx(x, H * 0.79, z), C.shu); k.add('lit', G.box(H * 0.13, H * 0.16, 0.12, 0.05), mx(x, H * 0.79, z + r * 1), C.navy); k.add('gloss', G.box(H * 0.09, H * 0.12, 0.08, 0.03), mx(x, H * 0.79, z + r * 1 + 0.05), C.gold);
    kas(W * 0.66, H * 0.055, r * 2, H * 0.045, H * 0.86, C.shu); kas(W * 0.7, H * 0.05, r * 2.6, H * 0.05, H * 0.915, C.navy);
    if (rope) { k.add('matte', tube([[-W * 0.47, H * 0.68, 0], [-W * 0.25, H * 0.6, 0], [0, H * 0.57, 0], [W * 0.25, H * 0.6, 0], [W * 0.47, H * 0.68, 0]].map(p => [x + p[0], p[1], z + r * 1.4]), H * 0.028, 24, 8), null, '#e8c98a'); for (let i = 0; i < 5; i++) { const X = (i - 2) * W * 0.17, y = H * (0.565 + 0.05 * ((i - 2) / 2) ** 2); for (let j = 0; j < 3; j++) k.add('cloth', new T.PlaneGeometry(H * 0.045, H * 0.055), mx(x + X + (j % 2 ? 1 : -1) * H * 0.011, y - H * (0.04 + j * 0.045), z + r * 1.4 + 0.05), '#fffaf0'); } }
  }
  gate(k) { this.torii(k, 0, -25.5, 11.5, 8.4); this.lantern(-3.3, 5.7, -25.2, 1.9, 1, true); this.lantern(3.3, 5.7, -25.2, 1.9, 2, true); for (const [z, W, H] of [[-41, 7.4, 5.8], [-46, 7, 5.5]]) this.torii(k, 0, z, W, H, false); for (const s of [-1, 1]) { for (const z of [-28.2, -33, -39.5]) this.toro(k, s * 3.9, z, 1.15); this.string(k, V3(s * 5.4, 5, -25.5), V3(s * 19, 4.6, -23.6), 0.9, 1.3, 0.95, true); this.string(k, V3(s * 19, 4.6, -23.6), V3(s * 34, 4.6, -21), 0.9, 1.3, 0.95, true); this.string(k, V3(s * 4.6, 4.4, -29), V3(s * 4.6, 4.4, -44), 0.7, 1.3, 0.9, true); for (const [x, z] of [[19, -23.6], [34, -21]]) k.add('gloss', G.cyl(0.1, 0.13, 4.8, 8), mx(s * x, 2.4, z), C.shu); } }

  // ───────── 神社、五重塔 ─────────
  shrine(k) {
    const x = 0, z = -62; this.block.push([x, z, 11]); this.blob(x, z, 12, 0.4);
    k.at(mx(x, 0, z), q => { for (let i = 0; i < 4; i++) q.add('matte', G.box(16 - i * 0.8, 0.5, 11 - i * 0.8, 0.08), mx(0, 0.25 + i * 0.45, 0.6 - i * 0.3), i % 2 ? C.stone : C.stone2); q.add('lit', G.box(11, 4, 6, 0.1), mx(0, 3.6, -0.6), '#fff0d2'); for (let i = 0; i < 6; i++) q.add('lit', G.cyl(0.24, 0.26, 4, 12), mx((i - 2.5) * 2.25, 3.6, 2.9), C.shu); for (let i = 0; i < 5; i++) q.add('win', G.box(1.6, 2.5, 0.12, 0.05), mx((i - 2) * 2.25, 3.2, 2.45), '#ffe3b0'); q.add('lit', G.box(13, 0.4, 0.4, 0.08), mx(0, 5.4, 2.9), C.shu); this.roof(q, 0, 5.6, 0, 8.6, 5.6, 4.6, 0.25, 4.1, 0.95, C.tile, C.shu, 8); for (const s of [-1, 1]) { q.add('gloss', G.box(0.18, 1.5, 0.18, 0.04), mx(s * 4.4, 10.1, 0.3, 0.5), C.gold); q.add('gloss', G.box(0.18, 1.5, 0.18, 0.04), mx(s * 4.4, 10.1, -0.3, -0.5), C.gold); } });
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) this.lantern(s * (1.4 + i * 2.2), 6.1, z + 3.9, 1.7, [2, 1, 0][i], true);
    const P = [27, -66]; this.block.push([...P, 5]); this.blob(...P, 6, 0.4); k.at(mx(P[0], 0, P[1], 0, 0.3), q => { q.add('matte', G.box(8, 0.8, 8, 0.1), mx(0, 0.4, 0), C.stone2); for (let i = 0; i < 5; i++) { const s = 1 - i * 0.12, y = 0.8 + i * 2.5; q.add('lit', G.box(4.4 * s, 2, 4.4 * s, 0.08), mx(0, y + 0.95, 0), '#fff0d2'); for (const a of [-1, 1]) for (const b of [-1, 1]) q.add('lit', G.cyl(0.15, 0.15, 2, 8), mx(a * 2.2 * s, y + 0.95, b * 2.2 * s), C.shu); for (let j = 0; j < 4; j++) q.at(mx(0, 0, 0, 0, (j * PI) / 2), e => { e.add('win', G.box(1.7 * s, 1.1, 0.1, 0.04), mx(0, y + 0.95, 2.22 * s), '#ffe3b0'); e.add('lit', G.box(4.9 * s, 0.14, 0.12, 0.03), mx(0, y + 0.3, 2.45 * s), C.shu); }); this.roof(q, 0, y + 1.95, 0, 3.9 * s, 3.9 * s, 1.9 * s, 1.9 * s, 0.85, 0.42, C.tile, C.shu, 4); } q.add('lit', hip(1.95 * 0.52, 1.95 * 0.52, 0.05, 0.05, 0.8, 0.1, 4, 2), mx(0, 13.55, 0), C.tile); q.add('gloss', G.cyl(0.07, 0.1, 2.4, 8), mx(0, 15.2, 0), C.gold); for (let i = 0; i < 4; i++) q.add('gloss', G.tor(0.32 - i * 0.05, 0.06, 5, 14), mx(0, 14.6 + i * 0.42, 0, PI / 2), C.gold); });
  }

  // ───────── 樹：夏天的綠樹、竹子、松樹 ─────────
  natsu(k, x, z, s, lo = false) {
    const r = this.r, A = lo ? [8, 6] : [14, 10], [a0, a1, a2] = [['#3f9f4e', '#4fae58', '#a6dc6c'], ['#2f8f5a', '#3c9f66', '#8ed488'], ['#5aa844', '#69b64e', '#c4e67a']][Math.floor(r() * 3)]; this.block.push([x, z, 1.7 * s]); this.blob(x, z, 2.2 * s, 0.4); k.at(mx(x, 0, z, 0, r() * 6, 0, s), q => { q.add('matte', tube([[0, 0, 0], [0.12, 0.9, 0], [-0.05, 1.7, 0.1], [0.1, 2.5, 0]], 0.2, lo ? 3 : 6, lo ? 5 : 7), null, '#7a5540'); if (!lo) for (const [a, b] of [[0.9, 0.3], [-0.8, -0.4]]) q.add('matte', tube([[0, 1.5, 0], [a * 0.6, 2, b * 0.6], [a, 2.5, b]], 0.1, 4, 5), null, '#7a5540');
      const L = lo ? [[0, 3, 0, 1.45], [0.95, 2.6, 0.4, 0.95], [-0.95, 2.7, -0.3, 0.95]] : [[0, 3.15, 0, 1.25], [1.1, 2.7, 0.35, 0.9], [-1.1, 2.75, -0.3, 0.92], [0.2, 2.6, 1.05, 0.85], [-0.2, 2.65, -1.05, 0.85], [0.55, 3.7, -0.3, 0.75]]; L.forEach(([a, b, c, R], i) => q.add('leaf', G.ball(R, ...A), mx(a, b, c, 0, i), i % 2 ? a1 : a0, { top: a2, j: 0.04 })); });
  }
  bamboo(k, x, z, s, lo = false) { // 一叢竹子：幾根往外彎的竹竿，葉子一層一層
    const r = this.r; this.block.push([x, z, 1.4 * s]); this.blob(x, z, 1.7 * s, 0.36); k.at(mx(x, 0, z, 0, r() * 6, 0, s), q => { const n = lo ? 3 : 5; for (let i = 0; i < n; i++) { const a = (i * TAU) / n + 0.4, c = Math.cos(a), d = Math.sin(a), h = 4.1 + (i % 2) * 0.7, P = t => [c * (0.28 + 0.85 * t * t), h * t, d * (0.28 + 0.85 * t * t)]; q.add('gloss', tube([0, 0.35, 0.7, 1].map(P), 0.075, lo ? 3 : 6, lo ? 4 : 6), null, i % 2 ? '#8fb84e' : '#a9cc62'); for (const t of lo ? [0.72, 1] : [0.56, 0.78, 1]) { const [X, Y, Z] = P(t); q.add('leaf', G.ball(0.62, lo ? 7 : 10, lo ? 4 : 6), mx(X * 1.12, Y, Z * 1.12, 0, a, 0.2, 1.1, 0.42, 0.8), '#58a843', { top: '#bfe070', j: 0.05 }); } } });
  }
  tanabata(k, det, x, z, h) {
    this.block.push([x, z, 1.1]); this.blob(x, z, 1.5, 0.32); const s = x < 0 ? 1 : -1, P = t => [x + s * 1.5 * t ** 2.4, h * t, z + 0.5 * t * t]; k.add('gloss', tube([0, 0.25, 0.5, 0.75, 1].map(P), 0.095, 14, 8), null, '#9cc458'); for (let i = 1; i < 7; i++) k.add('gloss', G.tor(0.1, 0.025, 4, 10), mx(...P(i / 8), PI / 2), '#dcebaa');
    const cs = ['#ff5d6c', '#ffd23f', '#4cb8ff', '#fff6e0', '#a98cff', '#5fd6a0', '#ff9838']; for (let i = 0; i < 15; i++) { const t = 0.3 + (i / 14) * 0.68, a = i * 2.4, [X, Y, Z] = P(t), R = 1.05 * (1.15 - t * 0.6), ex = X + Math.cos(a) * R, ez = Z + Math.sin(a) * R, ey = Y - 0.12; k.add('gloss', tube([[X, Y, Z], [(X + ex) / 2, Y + 0.16, (Z + ez) / 2], [ex, ey, ez]], 0.022, 3, 4), null, '#9cc458'); det.add('leaf', G.ball(0.36, 7, 4), mx(ex, ey + 0.05, ez, 0, -a, 0, 1.25, 0.32, 0.6), '#58a843', { top: '#bfe070' }); this.strips.push([ex, ey - 0.04, ez, cs[(i * 3) % 7], 0.9 + this.r() * 0.35]); this.strips.push([(X + ex * 2) / 3, ey - 0.02, (Z + ez * 2) / 3 + 0.1, cs[(i * 3 + 2) % 7], 0.8 + this.r() * 0.3]); }
  }
  pine(k, x, z, s, lo = false) {
    const r = this.r; this.block.push([x, z, 1.6 * s]); this.blob(x, z, 2 * s, 0.4); k.at(mx(x, 0, z, 0, r() * 6, 0, s), q => { q.add('matte', tube([[0, 0, 0], [0.35, 1, 0], [-0.1, 2, 0.1], [0.3, 3.1, 0]], 0.17, lo ? 4 : 6, lo ? 5 : 6), null, '#6d4636'); for (const [a, b, c, R] of [[0.9, 1.75, 0.2, 0.85], [-0.85, 2.35, -0.2, 0.95], [0.7, 3, -0.3, 0.85], [0.05, 3.65, 0.1, 0.95], [-0.2, 2.5, 0.9, 0.7]]) { q.add('leaf', G.ball(R, lo ? 8 : 14, lo ? 4 : 8), mx(a, b, c, 0, a, 0, 1.15, 0.5, 1), '#23855a', { top: '#76c96a', j: 0.04 }); } });
  }
  trees(near, det, nor) {
    for (const s of [-1, 1]) { this.natsu(near, s * 20.6, -10.6, 1.15); this.bamboo(near, s * 12.6, -18.3, 0.95); this.pine(near, s * 14.6, -20.6, 1.0); this.pine(near, s * 21, 4.6, 1.05); this.natsu(det, s * 18.8, 10.6, 1.1); this.natsu(det, s * 23.2, -20.4, 1.1); }
    const r = this.r, put = this.block, N = this.low ? 60 : 105; let c = 0; const pd = (x, z) => Math.min(Math.abs(x) - (z < 0 ? 3.4 : 3.4), 99);
    for (let i = 0; i < 5000 && c < N; i++) { const a = r() * TAU, R = 25 + Math.sqrt(r()) * 68, x = Math.sin(a) * R, z = Math.cos(a) * R - 22, s = 1.05 + r() * 0.7; if (Math.abs(x) < 24 && z > -23 && z < 14) continue; if (z > 8 && Math.abs(x) < 20) continue; if (pd(x, z) < 1.8 * s || (z < -22 && z > -26.5 && Math.abs(x) < 36)) continue; if (Math.abs(z - 4) < 4 && Math.abs(x) < 48) continue; if (put.some(b => Math.hypot(x - b[0], z - b[1]) < b[2] + 1.55 * s)) continue; const q = r(); (q < 0.5 ? this.natsu : q < 0.68 ? this.bamboo : this.pine).call(this, nor, x, z, s, true); c++; }
  }
  hills(k) {
    const r = this.r; for (let i = 0; i < 20; i++) { const a = (i / 20) * TAU + r() * 0.12, R = 122 + (i % 3) * 14, h = 6 + r() * 6 + (i % 3) * 2; k.add('hill', G.ball(1, 18, 8), mx(Math.sin(a) * R, -2, Math.cos(a) * R - 15, 0, -a, 0, 26 + r() * 16, h, 20), ['#5cab6c', '#6fb98a', '#7cc3a0'][i % 3], { top: ['#94d286', '#a3d9a8', '#aee0c4'][i % 3] }); }
    // 像富士山的大山：雪線是波浪形的
    k.at(mx(-62, -2, -165), q => { const P = t => 46 * (1 - t) ** 1.7 + 5.5 * (1 - t) + 4.2, H = 27, n = 40, m = 10, v = [], w = [], snow = (a, t) => t > 0.62 + 0.07 * Math.sin(a * 7) + 0.03 * Math.sin(a * 13); for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const c = [[i, j], [i + 1, j], [i, j + 1], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([a, b]) => { const A = (a / n) * TAU, T0 = b / m; return [Math.sin(A) * P(T0), T0 * H, Math.cos(A) * P(T0), snow(((i + 0.5) / n) * TAU, (j + 0.5) / m)]; }); for (const p of c) (p[3] ? w : v).push(p[0], p[1], p[2]); } for (const [L, c, t] of [[v, '#5f7fc0', '#7f9ad8'], [w, '#f4f8ff', '#ffffff']]) { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(L, 3)); g.computeVertexNormals(); q.add('hill', g, null, c, { top: t }); } q.add('hill', flat(new T.CircleGeometry(P(1), 24), H), null, '#f4f8ff'); });
    for (let i = 0; i < 60; i++) { const a = r() * TAU, R = 100 + r() * 12, s = 2.4 + r() * 1.6; k.add('hill', G.ball(1, 7, 4), mx(Math.sin(a) * R, 1.4, Math.cos(a) * R - 18, 0, 0, 0, s, s, 2.4), i % 3 ? '#46a062' : '#5bb05a', { top: i % 3 ? '#92d078' : '#b4dd7c' }); }
  }

  // ───────── 燈籠、風車、短冊、螢火蟲、柔影 ─────────
  lanternTex() { // 4 × 2 的圖集：0 白底紅邊、1 紅底「祭」、2 白底「まつり」、3 水波、4 肉球、5 直條、6 黃、7 藍
    const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 512; const c = cv.getContext('2d'), F = '900 {}px "YLY","Hiragino Maru Gothic ProN","Hiragino Sans","Yu Gothic","Noto Sans JP","Noto Sans CJK JP","Noto Sans TC",sans-serif', cell = (i, bg, fn) => { c.save(); c.translate((i % 4) * 256, (i >> 2) * 256); c.beginPath(); c.rect(0, 0, 256, 256); c.clip(); c.fillStyle = bg; c.fillRect(0, 0, 256, 256); c.translate(128, 128); fn(); c.restore(); }, band = col => { c.fillStyle = col; c.fillRect(-128, -128, 256, 40); c.fillRect(-128, 88, 256, 40); }, txt = (s, px, col) => { c.fillStyle = col; c.font = F.replace('{}', px); c.textAlign = 'center'; c.textBaseline = 'middle'; const h = px * 0.98; [...s].forEach((q, i) => c.fillText(q, 0, (i - (s.length - 1) / 2) * h + px * 0.05)); }, ci = (x, y, r, col) => { c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); };
    const paw = col => { c.fillStyle = col; c.beginPath(); c.ellipse(0, 18, 36, 28, 0, 0, TAU); c.fill(); for (const [a, b, r] of [[-43, -8, 13], [-17, -32, 16], [17, -32, 16], [43, -8, 13]]) ci(a, b, r, col); };
    cell(0, '#fff3dc', () => band('#e8472f')); cell(1, '#f04a32', () => { band('#2b2f52'); txt('祭', 140, '#fff6e0'); }); cell(2, '#fff3dc', () => { band('#e8472f'); txt('まつり', 60, '#2b2f52'); }); cell(3, '#dff1ff', () => { band('#3f6fd0'); c.strokeStyle = '#4c8fe0'; c.lineWidth = 11; for (let j = 0; j < 3; j++) { c.beginPath(); for (let x = -128; x <= 128; x += 8) c.lineTo(x, -34 + j * 34 + Math.sin(x * 0.098) * 10); c.stroke(); } }); cell(4, '#fff3dc', () => { band('#e8472f'); paw('#e8472f'); }); cell(5, '#fff3dc', () => { c.fillStyle = '#f04a32'; for (let i = 0; i < 4; i++) c.fillRect(-128 + i * 64, -128, 32, 256); }); cell(6, '#ffd060', () => band('#e8472f')); cell(7, '#cfe8ff', () => { band('#3f6fd0'); paw('#3f6fd0'); });
    const t = new T.CanvasTexture(cv); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t;
  }
  soft() {
    const L = this.p.uL, own = m => { this.own.push(m); return m; }, tex = own(this.lanternTex());
    const g = G.lathe([[0.001, -0.02], [0.17, -0.02], [0.17, -0.1], [0.32, -0.18], [0.41, -0.38], [0.41, -0.62], [0.32, -0.82], [0.17, -0.9], [0.17, -0.98]], this.low ? 9 : 12), gn = G.lathe([[0.001, -0.02], [0.18, -0.02], [0.18, -0.1], [0.4, -0.32], [0.4, -0.68], [0.18, -0.9], [0.18, -0.98]], 8), lm = own(toy({ vertexColors: false, roughness: 0.6, rim: 0.7, key: 'mt-lan', u: { ...L, uMap: { value: tex } }, vsHead: 'attribute float iK; varying float vK, vY; varying vec2 vQ;', vs: '{ vK = iK; vY = position.y; vQ = uv; float a = sin(uTime * 1.5 + instanceMatrix[3][0] * 1.7 + instanceMatrix[3][2]) * .09; transformed.x += position.y * a; transformed.z += position.y * a * .5; }', fsHead: 'uniform float uLamp; uniform sampler2D uMap; varying float vK, vY; varying vec2 vQ;', fs: `{ vec2 q = vec2(fract(vQ.x * 2. + .5), clamp((vY + .9) / .8, 0., 1.)); float w = vY + .5; vec3 c = textureGrad(uMap, vec2((mod(vK, 4.) + .01 + q.x * .98) / 4., 1. - (floor(vK / 4.) + 1. - (.01 + q.y * .98)) / 2.), dFdx(vec2(vQ.x * .5, vY * .6)), dFdy(vec2(vQ.x * .5, vY * .6))).rgb; float cap = step(.39, abs(w)); c *= .9 + .1 * cos(w * 88.); c = mix(c, vec3(.045, .035, .06), cap); diffuseColor.rgb = c; float gl = 1. - smoothstep(.1, .5, abs(w)); totalEmissiveRadiance += (1. - cap) * c * (.10 + uLamp * vec3(1., .74, .46) * (.35 + .95 * gl)); }` }));
    this.hang = (l, geo) => { const im = new T.InstancedMesh(geo, lm, l.length), K = new Float32Array(l.length); l.forEach(([x, y, z, s, k], i) => { im.setMatrixAt(i, mx(x, y, z, 0, 0.25 * Math.sin(i * 2.4), 0, s)); K[i] = k; }); geo.setAttribute('iK', new T.InstancedBufferAttribute(K, 1)); im.frustumCulled = false; im.name = 'lanterns'; return im; }; this.lanG = g; this.g.add(this.hang(this.lan.filter(q => !q[5]), g)); this.north.add(this.hang(this.lan.filter(q => q[5]), gn));
    // 風車：aH 輪心、w 轉速；繞著朝向的軸轉
    const wk = [], hub = [], ax = []; for (const [x, y, z, a, c] of this.wheels) { const k = new Kit(1); for (let i = 0; i < 4; i++) { const s = new T.Shape(); s.moveTo(0, 0); s.lineTo(0.02, 0.25); s.quadraticCurveTo(0.2, 0.26, 0.22, 0.08); s.lineTo(0, 0); k.add('p', new T.ShapeGeometry(s, 3), mx(0, 0, 0, 0, 0, (i * PI) / 2), i % 2 ? C.cream : c); } k.add('p', G.ball(0.05, 6, 4), mx(0, 0, 0.03), C.gold); const q = k.build({ p: DUMMY }).children[0].geometry, n = q.attributes.position.count, v = 2.5 + this.r() * 3; for (let i = 0; i < n; i++) { hub.push(x, y, z, v); ax.push(a); } wk.push(q); }
    const wg = T.mergeGeometries(wk); wg.setAttribute('aH', new T.Float32BufferAttribute(hub, 4)); wg.setAttribute('aA', new T.Float32BufferAttribute(ax, 1)); wg.boundingSphere = new T.Sphere(V3(0, 1.4, -9.1), 16); const wm = new T.Mesh(wg, own(toy({ roughness: 0.4, side: T.DoubleSide, key: 'mt-wheel', u: L, vsHead: 'attribute vec4 aH; attribute float aA;', vs: '{ float t = uTime * aH.w + aH.x * 3. + aH.y; mat2 R = mat2(cos(t), sin(t), -sin(t), cos(t)); vec3 q = vec3(R * position.xy, position.z); transformed = aH.xyz + vec3(cos(aA) * q.x + sin(aA) * q.z, q.y, -sin(aA) * q.x + cos(aA) * q.z); }', fsHead: 'uniform float uLamp;', fs: 'totalEmissiveRadiance += diffuseColor.rgb * uLamp * .35;' }))); wm.name = 'wheels'; this.g.add(wm);
    // 短冊：一張一張的紙片，掛在竹枝上翻動。aS：離上緣多遠、相位
    const kk = [], ks = []; for (const [x, y, z, c, sc] of this.strips) { const k = new Kit(2); k.add('p', new T.PlaneGeometry(0.2, 0.62, 1, 3).translate(0, -0.39, 0), null, c); k.add('p', new T.PlaneGeometry(0.02, 0.1).translate(0, -0.04, 0), null, C.cream); const q = k.build({ p: DUMMY }).children[0].geometry, p = q.attributes.position, ph = this.r() * 6; for (let i = 0; i < p.count; i++) ks.push(-p.getY(i), ph); q.applyMatrix4(mx(x, y, z, 0, (this.r() - 0.5) * 1.4, 0, sc)); kk.push(q); }
    const kg = T.mergeGeometries(kk); kg.setAttribute('aS', new T.Float32BufferAttribute(ks, 2)); const km = new T.Mesh(kg, own(toy({ roughness: 0.7, side: T.DoubleSide, key: 'mt-tan', u: L, vsHead: 'attribute vec2 aS;', vs: 'transformed.x += sin(uTime * 1.9 + aS.y + aS.x * 1.5) * .16 * aS.x; transformed.z += cos(uTime * 1.5 + aS.y * 2. + aS.x * 2.) * .22 * aS.x;', fsHead: 'uniform float uLamp;', fs: 'totalEmissiveRadiance += diffuseColor.rgb * (.08 + uLamp * .3);' }))); km.name = 'tanzaku'; this.g.add(km);
    // 螢火蟲：黃昏和夜晚才出來，只在場地外圍的草地上慢慢飄；小小的黃綠色，不會跟金幣搞混
    const n = this.low ? 14 : 36, pp = new Float32Array(n * 4), pg = G.ball(0.055, 6, 4); for (let i = 0; i < n; i++) { const s = i % 2 ? 1 : -1; pp.set(i % 5 < 2 ? [s * (9 + this.r() * 13), 0.5 + this.r() * 1.5, -21 + this.r() * 4.5, this.r()] : [s * (17 + this.r() * 6), 0.5 + this.r() * 1.5, -5 + this.r() * 14, this.r()], i * 4); } pg.setAttribute('iP', new T.InstancedBufferAttribute(pp, 4)); const pm = (this.fire = new T.InstancedMesh(pg, own(toy({ vertexColors: false, color: '#2c3a10', roughness: 1, rim: 0, key: 'mt-fire', vsHead: 'attribute vec4 iP; varying float vB;', vs: '{ float t = uTime * (.35 + iP.w * .3) + iP.w * 40.; vB = smoothstep(.1, .8, .5 + .5 * sin(uTime * (1.1 + iP.w) + iP.w * 60.)); transformed = position * (.5 + .7 * vB) + iP.xyz + vec3(sin(t) * 1.1, sin(t * 1.7) * .35, cos(t * .8) * .9); }', fsHead: 'varying float vB;', fs: 'totalEmissiveRadiance += vec3(1.1, 2., .25) * vB;' })), n)), I = new T.Matrix4(); for (let i = 0; i < n; i++) pm.setMatrixAt(i, I); pm.frustumCulled = false; pm.name = 'fireflies'; this.g.add(pm);
    const v = [], cl = [], ix = []; for (const [x, z, R, a] of this.blobs) { const o = v.length / 3; v.push(x, 0.012, z); cl.push(0.03, 0.04, 0.12, a); for (let i = 0; i < 14; i++) { const t = (i * TAU) / 14; v.push(x + Math.sin(t) * R, 0.012, z + Math.cos(t) * R); cl.push(0.03, 0.04, 0.12, 0); ix.push(o, o + 1 + i, o + 1 + ((i + 1) % 14)); } } const bg = new T.BufferGeometry(); bg.setAttribute('position', new T.Float32BufferAttribute(v, 3)); bg.setAttribute('color', new T.Float32BufferAttribute(cl, 4)); bg.setIndex(ix); this.g.add(new T.Mesh(bg, own(new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }))));
  }
  sky() { // 月亮（左上角）和幾朵雲
    const m = (this.moonM = new T.MeshBasicMaterial({ vertexColors: true, fog: false, toneMapped: false, transparent: true })); this.own.push(m); const k = new Kit(4), a = -0.635, e = 0.376, R = 196; /* 煙火大會的鏡頭裡在左上角（設施名牌的下面、夜空的活動範圍左邊外面；畫面大約 x 95、y 125），不擋準星和金幣，右上角留給計時器；小一點、暗一點 */ k.at(mx(Math.sin(a) * Math.cos(e) * R, Math.sin(e) * R, -Math.cos(a) * Math.cos(e) * R, e, -a, 0, 4.6), q => { q.add('m', new T.CircleGeometry(1, 40), null, '#cdbd92'); for (const [x, y, r] of [[-0.35, 0.3, 0.2], [0.3, 0.1, 0.28], [-0.1, -0.42, 0.22]]) q.add('m', new T.CircleGeometry(r, 18), mx(x, y, 0.01), '#b9a272'); }); const sr = rng32(5); for (let i = 0; i < 190; i++) { const A = (sr() - 0.5) * 2.6, E = 0.16 + sr() ** 1.2 * 0.9, s = i % 9 ? 0.2 + sr() * 0.25 : 0.62; k.add('m', new T.CircleGeometry(s, 6), mx(Math.sin(A) * Math.cos(E) * 215, Math.sin(E) * 215, -Math.cos(A) * Math.cos(E) * 215, E, -A, 0), ['#fff4d8', '#cfe0ff', '#ffe0ea'][i % 3]); } /* 星星 */ k.build({ m }, { cast: false, recv: false, parent: this.north }); this.moon = this.north.children[this.north.children.length - 1];
    const c = new Kit(5), r = rng32(9); for (let i = 0; i < 8; i++) { const A = (i / 8) * TAU + r() * 0.3 + 0.35, D = 170 + r() * 25; c.at(mx(Math.sin(A) * D, 19 + r() * 22, Math.cos(A) * D, 0, A + PI, 0, 0.75 + r() * 0.5), q => { for (let j = 0; j < 5; j++) { const t = (j / 4) * 2 - 1; q.add('cloud', G.ball(1, 12, 7), mx(t * 11, (1 - t * t) * 2.6, 0, 0, 0, 0, 6 - Math.abs(t) * 2.4, 4.2 - Math.abs(t) * 1.8, 4), '#ffffff'); } }); } c.build(this.M, { cast: false, recv: false, parent: (this.cloudG = new T.Group()) }); this.north.add(this.cloudG);
  }

  // 頒獎台（祭典版）：木頭台子＋漆板、紅毛氈、後面的紅白幕和燈籠串，兩旁疊著酒樽、上面坐一隻小達摩。台階的位置和高度跟遊樂園的一樣
  podium() {
    if (this.pod) return this.pod; const g = (this.pod = new T.Group()), k = new Kit(14), S = [[0, 1.0, '#e8472f', '#a3271a'], [-1.66, 0.7, '#3566c8', '#1c3a80'], [1.66, 0.45, '#2f9a68', '#14573a']]; g.name = 'podium'; const ring = (R0, R1, y0, y1, c) => k.add('lit', G.lathe([[R0, y0], [R0, y1 - 0.02], [R0 - 0.05, y1], [R1, y1]], 56), null, c);
    ring(3.78, 3.3, 0, 0.055, C.wood2); k.add('matte', flat(new T.CircleGeometry(3.4, 56), 0.05), null, '#d23a2c'); k.add('gloss', G.tor(3.3, 0.03, 5, 60), mx(0, 0.055, 0, PI / 2), C.gold);
    for (const [x, h, c] of S) { k.add('matte', G.box(1.62, h - 0.04, 1.56, 0.06, 2), mx(x, (h - 0.04) / 2, 0), C.wood); k.add('gloss', G.box(1.36, h - 0.2, 0.06, 0.05, 2), mx(x, (h - 0.12 + 0.05) / 2, 0.775), c); k.add('matte', G.box(1.74, 0.13, 1.68, 0.05, 2), mx(x, h - 0.065, 0), '#edc98e'); for (const e of [-1, 1]) k.add('matte', G.box(0.12, h - 0.1, 0.06, 0.02), mx(x + e * 0.74, (h - 0.1) / 2, 0.79), C.wood2); for (let i = 0; i < 3; i++) k.add('matte', G.box(1.66, 0.008, 0.02, 0.003), mx(x, h + 0.001, (i - 1) * 0.42), '#b98a50'); }
    // 後面的紅白幕
    const W = 6.2, n = 14, w = W / n, Z = -1.35, H = 2.15; for (let i = 0; i < n; i++) { const X = (i - (n - 1) / 2) * w; k.add('cloth', cloth(w, [[Z, H], [Z + 0.05 * (i % 2 ? 1 : -1), H * 0.55], [Z + 0.02, 0.06]]), mx(X, 0, 0), i % 2 ? C.cream : C.shu); } k.add('matte', G.box(W + 0.1, 0.24, 0.05, 0.02), mx(0, H - 0.02, Z + 0.05), C.navy); for (let i = 0; i < 7; i++) k.add('gloss', G.ball(0.07, 8, 6), mx((i - 3) * 0.95, H - 0.02, Z + 0.09), C.gold);
    for (const s of [-1, 1]) { k.add('gloss', G.cyl(0.085, 0.1, 4.2, 12), mx(s * (W / 2 + 0.12), 2.1, Z), C.shu); k.add('gloss', G.ball(0.15, 12, 9), mx(s * (W / 2 + 0.12), 4.28, Z), C.gold); }
    // 酒樽：稻草包的木桶，麻繩、紅色的爪印
    const taru = (x, y, z, a, c) => k.at(mx(x, y, z, 0, a), q => { q.add('matte', G.lathe([[0.001, 0], [0.44, 0], [0.52, 0.1], [0.55, 0.45], [0.52, 0.82], [0.44, 0.92], [0.001, 0.92]], 22), null, '#fff3d6', { ao: 0.12 }); for (const [Y, R] of [[0.13, 0.535], [0.79, 0.535]]) for (const d of [-0.035, 0.035]) q.add('matte', G.tor(R, 0.035, 5, 24), mx(0, Y + d, 0, PI / 2), '#d9a85c'); q.add('matte', G.cyl(0.3, 0.3, 0.05, 18), mx(0, 0.93, 0), '#d9a85c'); const on = (u, v, r) => q.add('gloss', G.ball(r, 10, 7), mx(Math.sin(u) * 0.545, v, Math.cos(u) * 0.545, 0, u, 0, 1, 0.85, 0.22), c); on(0, 0.4, 0.15); for (const [u, v] of [[-0.4, 0.52], [-0.15, 0.64], [0.15, 0.64], [0.4, 0.52]]) on(u, v, 0.07); });
    const daruma = (x, y, z, a, s) => k.at(mx(x, y, z, 0, a, 0, s), q => { q.add('gloss', G.ball(0.5, 24, 16), mx(0, 0.44, 0, 0, 0, 0, 1, 0.94, 0.95), '#ee3a2c'); q.add('gloss', G.ball(0.36, 20, 14), mx(0, 0.56, 0.21, 0, 0, 0, 1, 0.82, 0.8), '#fff3dc'); for (const e of [-1, 1]) { q.add('gloss', G.ball(0.095, 12, 9), mx(e * 0.14, 0.6, 0.47, 0, 0, 0, 1, 1, 0.45), '#ffffff'); q.add('gloss', G.ball(0.05, 10, 8), mx(e * 0.13, 0.6, 0.51, 0, 0, 0, 1, 1, 0.5), C.navy); q.add('gloss', G.cap(0.03, 0.13, 3, 8), mx(e * 0.15, 0.755, 0.42, 0.4, 0, PI / 2 + e * 0.35), C.navy); q.add('gloss', G.ball(0.05, 8, 6), mx(e * 0.27, 0.49, 0.42, 0, e * 0.5, 0, 1, 0.7, 0.4), '#ff9d9d'); q.add('gloss', G.tor(0.12, 0.028, 5, 12, PI), mx(e * 0.2, 0.17, 0.42, 0.35, e * 0.3, 0), C.gold); } q.add('gloss', G.tor(0.06, 0.02, 5, 10, PI), mx(0, 0.49, 0.5, 0, 0, PI), C.navy); });
    for (const s of [-1, 1]) { taru(s * 3.95, 0, -1.35, -s * 0.25, '#e8472f'); taru(s * 5.05, 0, -1.2, -s * 0.35, '#3566c8'); taru(s * 4.5, 0.95, -1.3, -s * 0.3, s > 0 ? '#2f9a68' : '#e8472f'); daruma(s * 4.5, 1.9, -1.28, -s * 0.3, 1.05); }
    k.build(this.M, { parent: g });
    // 數字 1、2、3
    const cv = document.createElement('canvas'); cv.width = 768; cv.height = 256; const q = cv.getContext('2d'); q.font = '210px "YLY Num","Lilita One",Impact,sans-serif'; q.textAlign = 'center'; q.textBaseline = 'middle'; q.lineJoin = 'round'; S.forEach(([, , , d], i) => { q.strokeStyle = d; q.lineWidth = 26; q.strokeText(i + 1, 128 + i * 256, 138); q.fillStyle = '#fff6e0'; q.fillText(i + 1, 128 + i * 256, 138); }); const t = new T.CanvasTexture(cv); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8;
    const L = S.map(([x, h], i) => { const s = (h - 0.17) * 1.42, p = new T.PlaneGeometry(s * (1 + i * 0.14), s).translate(x, (h - 0.12 + 0.05) / 2, 0.812), uv = p.attributes.uv; for (let j = 0; j < 4; j++) uv.setX(j, (i + uv.getX(j)) / 3); return p; }), nm = new T.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, emissive: '#ffffff', emissiveMap: t, emissiveIntensity: 0.4 }); this.own.push(t, nm); g.add(new T.Mesh(T.mergeGeometries(L), nm));
    // 紅白幕上面的燈籠串
    const l = []; for (let i = 0; i < 7; i++) { const u = i / 6, X = (u - 0.5) * W; l.push([X, 4.1 - 0.42 * 4 * u * (1 - u), Z, 0.72, [1, 0, 4, 2, 4, 0, 1][i]]); } const rope = new Kit(1); rope.add('matte', tube([-0.5, -0.25, 0, 0.25, 0.5].map(u => [u * (W + 0.24), 4.12 - 0.42 * (1 - 4 * u * u), Z]), 0.025, 16, 4), null, '#6b4a3a'); rope.build(this.M, { cast: false, parent: g }); g.add(this.hang(l, this.lanG.clone())); this.g.add(g); return g;
  }
  time(p, name) {
    const low = p.el < 20, night = name === 'night', k = night ? 1 : name === 'dusk' ? 0.75 : 0, s = this.p.s; for (const m of this.nearG.children) m.castShadow = !low && !this.M[m.name].userData.noCast; this.uN.value = night ? 1 : 0; this.moon.visible = k > 0; this.moonM.color.setScalar(1.25 * k); this.moonM.opacity = k; this.cloudG.visible = !k; this.fire.visible = k > 0;
    // 黃昏和夜晚：天空照下來的環境光是紫的，白色毛孩會被染色。環境光減半，改由中性偏暖的天光、輪廓光補回來（太陽不動）
    if (k) { s.scene.environmentIntensity = p.env * (night ? 0.5 : 0.45); s.hemi.color.set('#fff4e6'); s.hemi.groundColor.set('#8c8580'); s.hemi.intensity = night ? 0.4 : 0.5; SHARED.uRim.value.set('#fff1de').multiplyScalar(p.ri * 0.85); const o = s.pipe.m.out.uniforms; o.uLo.value.set(0.985, 0.985, 1.04); o.uHi.value.set(1.02, 1, 0.965); this.tinted = true; }
  }
  // 離開祭典：把上面動過的光還原成時段原本的數字
  untint() { if (!this.tinted) return; this.tinted = false; const s = this.p.s, p = s.now, o = s.pipe.m.out.uniforms; s.scene.environmentIntensity = p.env; s.hemi.color.set(p.mid); s.hemi.groundColor.set(p.gnd); s.hemi.intensity = 0.4 * p.env; SHARED.uRim.value.set(p.rim).multiplyScalar(p.ri); o.uLo.value.set(...p.lo); o.uHi.value.set(...p.hi); }
  update(dt) { this.t += dt; this.cloudG.rotation.y += dt * 0.003; }
  dispose() { for (const m of this.own) m.dispose(); }
}
const DUMMY = new T.MeshBasicMaterial();
