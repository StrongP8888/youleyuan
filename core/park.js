// 遊樂園：整座背景＋中央的比賽場地，全部用程式堆出來，沒有模型檔、沒有貼圖檔。
// 座標：X 往右、Z 往鏡頭（南）。中央半徑 13 留給場地；北邊（-Z）是背景。介面說明在 docs/API.md。
//
// 佈局（從場地往外）：
//   半徑 13.5 內   圓形大廣場（場地、觀眾）
//   z -10 ～ -17   比賽鏡頭上方那一條：迷你旋轉木馬（西北）、咖啡杯（東北）、攤位、噴水池、花圃
//   z -17          小火車的鐵軌（繞整個廣場一圈）
//   更遠           大帳篷、大旋轉木馬、雲霄飛車、城堡、摩天輪、溜滑梯塔、丘陵、熱氣球、雲
// 鏡頭請留在 x ±40、y 0.5～45、z 0～60 裡（EYE）：北邊的東西只留得下從這裡看得到的面，從背後看會是空的。
// 大門：沒有場地時（大廳）在 z = -9；有場地或頒獎台時退到 z = -24，才不會擋到水池，頒獎時也能整座入鏡。
import { T, SHARED } from './stage.js';
import { toy, Kit, G as G0, mx } from './geo.js';
import { CANDY } from './theme.js';
import { rng32, lerp, clamp, damp, TAU } from './util.js';
import { Matsuri } from './matsuri.js';
import { Fete } from './fete.js';

const [RED, ORANGE, LEMON, MINT, SKY, GRAPE, PINK, CREAM] = CANDY;
const C = { cream: '#fff3dc', cream2: '#f3dfbd', wood: '#c98f56', wood2: '#e6c08a', steel: '#c9d3d8', navy: '#1b2440', slate: '#3b4a5c', leaf: '#3fa35a', leaf2: '#8ed65f', bulb: '#ffe0a0', trunk: '#a8714a' };
const G = { ...G0, box: (w, h, d, r = 0.06, s = 1) => G0.box(w, h, d, r, s) }; // 倒圓角預設只切一段，省三角形
const PI = Math.PI, V3 = (x, y, z) => new T.Vector3(x, y, z);

// ───────── 佈局資料 ─────────
export const GATE = { near: -9, far: -24, sign: [0, 5.2, 0.48], signW: 11, signH: 2.2 }; // sign：招牌面中心（相對於大門），立體字放在這個點
const AT = { mini: [-13.9, -11], cups: [13.9, -11], fountain: [0, -13.9], big: [23.5, -33], tent: [-20.5, -33], wheel: [40, -84], castle: [11, -86], helter: [35, -15], pond: [27, 11] };
// 小路：capsule（x1,z1,x2,z2,半寬）或圓（x,z,r）。地面著色器和「哪裡可以種樹」都用這一份
const PATHS = [
  ['c', 0, 0, 13.7], ['c', ...AT.mini, 4.3], ['c', ...AT.cups, 4.3], ['c', ...AT.fountain, 4.6], ['l', 0, -10, 0, -62, 4.3], ['l', 12, -2, 60, -9, 1.9], ['l', -12, -2, -60, -7, 1.9], ['l', 0, 12, 0, 46, 2.6],
  ['l', 0, -27, 46, -24, 1.7], ['l', 0, -27, -46, -22, 1.7], ['c', AT.big[0], AT.big[1], 8], ['c', AT.tent[0], AT.tent[1], 8.6], ['c', AT.helter[0], AT.helter[1], 5], ['l', 0, -50, 40, -78, 2.2], ['c', AT.castle[0], AT.castle[1] + 6, 12], ['l', 13, 6, 40, 24, 1.6], ['l', -13, 6, -40, 24, 1.6], ['l', -16, -11, -16, -27, 1.4], ['l', 16, -11, 16, -27, 1.4],
];
const smin = (a, b, k) => { const h = clamp(0.5 + (0.5 * (b - a)) / k, 0, 1); return lerp(b, a, h) - k * h * (1 - h); };
const segD = (x, z, a, b, c, d) => { const u = c - a, v = d - b, t = clamp(((x - a) * u + (z - b) * v) / (u * u + v * v), 0, 1); return Math.hypot(x - a - u * t, z - b - v * t); };
const pathD = (x, z) => PATHS.reduce((d, p) => smin(d, p[0] === 'c' ? Math.hypot(x - p[1], z - p[2]) - p[3] : segD(x, z, p[1], p[2], p[3], p[4]) - p[5], 1.6), 1e3);
const f = v => Number(v).toFixed(3);
const PATH_GLSL = `float smn(float a, float b){ float h = clamp(.5 + .5 * (b - a) / 1.6, 0., 1.); return mix(b, a, h) - 1.6 * h * (1. - h); }
float sg(vec2 p, vec2 a, vec2 b){ vec2 q = p - a, e = b - a; return length(q - e * clamp(dot(q, e) / dot(e, e), 0., 1.)); }
float pathD(vec2 p){ float d = 1e3; ${PATHS.map(p => `d = smn(d, ${p[0] === 'c' ? `length(p - vec2(${f(p[1])}, ${f(p[2])})) - ${f(p[3])}` : `sg(p, vec2(${f(p[1])}, ${f(p[2])}), vec2(${f(p[3])}, ${f(p[4])})) - ${f(p[5])}`});`).join(' ')} return d; }`;
// 路燈（近的會在地上打出一圈光）
const LAMPS = [[-9.9, -10], [9.9, -10], [-14.6, 1.2], [14.6, 1.2], [-13, 11.5], [13, 11.5], [-5.4, -20], [5.4, -20], [-5.4, -31], [5.4, -31], [-5.4, -42], [5.4, -42], [-27, -5.5], [27, -7], [0, -13.9], [-13.9, -11], [13.9, -11], [23.5, -33], [-20.5, -33], [35, -15]];
const LAMP_GLSL = `uniform float uLamp; vec3 lamps(vec2 p){ float s = 0.; ${LAMPS.map(([x, z], i) => `s += ${i > 13 ? '1.1' : '1.'} / (1. + dot(p - vec2(${f(x)}, ${f(z)}), p - vec2(${f(x)}, ${f(z)})) * ${i > 13 ? '.09' : '.2'});`).join(' ')} return vec3(1., .60, .28) * min(s, 1.5) * uLamp; }`;

// 鐵軌：圓角長方形，回傳一圈的取樣點 [x, z, yaw]
const RAIL = { hx: 21, z0: -17.2, z1: 19.5, r: 8 };
function railPts(n = 480) {
  const { hx, z0, z1, r } = RAIL, a = 2 * (hx - r), b = z1 - z0 - 2 * r, q = (PI / 2) * r, L = 2 * a + 2 * b + 4 * q, o = [];
  const seg = [[a, s => [-hx + r + s, z0, PI / 2]], [q, s => { const t = s / r; return [hx - r + r * Math.sin(t), z0 + r - r * Math.cos(t), PI / 2 - t]; }], [b, s => [hx, z0 + r + s, 0]], [q, s => { const t = s / r; return [hx - r + r * Math.cos(t), z1 - r + r * Math.sin(t), -t]; }], [a, s => [hx - r - s, z1, -PI / 2]], [q, s => { const t = s / r; return [-hx + r - r * Math.sin(t), z1 - r + r * Math.cos(t), -PI / 2 - t]; }], [b, s => [-hx, z1 - r - s, PI]], [q, s => { const t = s / r; return [-hx + r - r * Math.cos(t), z0 + r - r * Math.sin(t), PI - t]; }]];
  for (let i = 0; i < n; i++) { let s = (i / n) * L; for (const [l, fn] of seg) { if (s < l) { o.push(fn(s)); break; } s -= l; } }
  o.L = L; return o;
}

// ───────── 幾何小工具 ─────────
const sector = (pts, n, i, sub = 2) => new T.LatheGeometry(pts.map(p => new T.Vector2(p[0], p[1])), sub, (i * TAU) / n, TAU / n); // 傘面的一片
const flat = (g, y = 0) => g.rotateX(-PI / 2).translate(0, y, 0);
function push(k, mat, geo, m) { const g = geo.clone(); if (m) g.applyMatrix4(m); g.applyMatrix4(k.m0); if (!k.b.has(mat)) k.b.set(mat, []); k.b.get(mat).push(g); } // 已經上好色的幾何直接丟進 Kit
// 雨棚的一條布：剖面 prof 是 [z, y] 的點，中間微微鼓起來
function strip(w, prof, puff = 0.05) {
  const v = [], ix = [], X = [-0.5, -0.25, 0, 0.25, 0.5], H = [0, 0.75, 1, 0.75, 0]; prof.forEach(([z, y]) => X.forEach((x, j) => v.push(x * w, y + H[j] * puff, z)));
  for (let i = 0; i < prof.length - 1; i++) for (let j = 0; j < 4; j++) { const a = i * 5 + j, b = a + 5; ix.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(v, 3)); g.setIndex(ix); g.computeVertexNormals(); return g;
}
const scallop = r => new T.CircleGeometry(r, 10, PI, PI); // 布簾下緣的半圓
function parasol(k, mat, pts, n, cols, m, o = {}) { k.at(m || mx(), q => { for (let i = 0; i < n; i++) { q.add(mat, sector(pts, n, i, o.sub || 2), null, cols[i % cols.length]); if (o.scal) { const [r, y] = pts[0], a = ((i + 0.5) * TAU) / n, w = r * Math.sin(PI / n) * 1.02; q.add(mat, scallop(w).scale(1, o.scal / w, 1), mx(Math.sin(a) * r * 0.995, y + 0.01, Math.cos(a) * r * 0.995, 0, a), cols[i % cols.length]); } } }); }
function canvasTex(w, h, fn) { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t; }

// 丟掉「任何鏡頭都看不到正面」的三角形（畫出來也會被背面剔除，所以畫面完全一樣）。
// 前提：鏡頭都在 EYE 這個範圍裡（全遊戲的鏡頭都在場地南邊）。只能用在不投影、單面材質、不會轉的東西；會繞 Y 軸轉的用 EYE_R
const EYE = [-40, 40, 0.5, 45, 0, 60], EYE_R = [-75, 75, 0.5, 45, -75, 75];
// 看不到的三角形不是真的刪掉，是搬到最後面、用 drawRange 不畫；賽道（track.js）的鏡頭會跑到樂園背面，那時再整份畫（看 open()）
function strip3(g, e, ox = 0, oy = 0, oz = 0, pad = 0) {
  const p = g.attributes.position, n = p.count, keep = [], back = []; for (let i = 0; i < n; i += 3) {
    const ax = p.getX(i), ay = p.getY(i), az = p.getZ(i), ux = p.getX(i + 1) - ax, uy = p.getY(i + 1) - ay, uz = p.getZ(i + 1) - az, vx = p.getX(i + 2) - ax, vy = p.getY(i + 2) - ay, vz = p.getZ(i + 2) - az, nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz); if (l < 1e-9) continue;
    const d = nx * ((nx > 0 ? e[1] : e[0]) - ax - ox) + ny * ((ny > 0 ? e[3] : e[2]) - ay - oy) + nz * ((nz > 0 ? e[5] : e[4]) - az - oz); (d > -l * (0.05 + pad) ? keep : back).push(i);
  }
  const all = [...keep, ...back], tri = g.userData.tri; if (tri) g.userData.tri = Uint16Array.from(all, i => tri[i / 3]);
  for (const k of Object.keys(g.attributes)) { const a = g.attributes[k], s = a.itemSize, o = new Float32Array(all.length * 3 * s); all.forEach((i, j) => o.set(a.array.subarray(i * s, (i + 3) * s), j * 3 * s)); g.setAttribute(k, new T.BufferAttribute(o, s)); } g.setDrawRange(0, keep.length * 3); return g;
}
// 丟掉整片埋在別的零件裡面的三角形。inside(x, y, z) 回答「這一點在不在裡面」
function bury(g, inside) { if (g.index) g = g.toNonIndexed(); const p = g.attributes.position, keep = []; for (let i = 0; i < p.count; i += 3) if (![0, 1, 2].every(j => inside(p.getX(i + j), p.getY(i + j), p.getZ(i + j)))) keep.push(i); for (const k of Object.keys(g.attributes)) { const a = g.attributes[k], s = a.itemSize, o = new Float32Array(keep.length * 3 * s); keep.forEach((i, j) => o.set(a.array.subarray(i * s, (i + 3) * s), j * 3 * s)); g.setAttribute(k, new T.BufferAttribute(o, s)); } return g; }
const stripAll = (G1, e, ...o) => G1.traverse(m => { if (m.isMesh && !m.isInstancedMesh && !m.geometry.index && m.material.side === T.FrontSide && !m.castShadow) strip3(m.geometry, e, ...o); });

// 每個三角形屬於哪一個物件（this.cur，0＝不能單獨拿掉的）：在合併之前記下來，之後 open() 才能把擋路的帳篷、樹整個藏起來
const tag = (kit, park) => { const add = kit.add; kit.add = function (m, ...a) { add.call(this, m, ...a); const l = this.b.get(m); l[l.length - 1].userData.o = park.cur; return this; }; };
function buildTagged(kit, mats, o) { const L = {}; for (const [k, l] of kit.b) { let n = 0; for (const g of l) n += g.attributes.position.count / 3; const t = (L[k] = new Uint16Array(n)); n = 0; for (const g of l) { const c = g.attributes.position.count / 3; t.fill(g.userData.o || 0, n, n + c); n += c; } } const G1 = kit.build(mats, o); for (const m of G1.children) if (L[m.name] && !m.geometry.userData.tri) m.geometry.userData.tri = L[m.name]; return G1; }

// ───────── 觀眾毛孩（簡化版） ─────────
// 高約 1.2、面向 +Z、原點在腳底。lo：省面數
function petGeo(id, lo = false) {
  const k = new Kit(1), A = lo ? 8 : 11, B = lo ? 6 : 8, E = lo ? 4 : 5, w = '#fff6e6', dk = '#2b3150', a = (g, m, c, o) => k.add('p', g, m, c, o);
  const S = { corgi: ['#f39a4a', w], samoyed: ['#fdf4e6', '#ffffff'], cat: ['#fbf0de', '#ffffff'], bunny: ['#ffc4d6', '#fff0f2'], duck: ['#ffd84a', '#ffe98c'], penguin: ['#4d86d8', w], panda: ['#fbf3e6', '#ffffff'], frog: ['#74cf5c', '#dff5b0'] }[id], [c, belly] = S;
  a(G.lathe([[0.001, 0.02], [0.24, 0.04], [0.33, 0.2], [0.31, 0.4], [0.2, 0.6], [0.001, 0.66]], A), null, id === 'panda' ? dk : c, { ao: 0.2 });
  a(G.ball(0.25, A - 3, B - 3), mx(0, 0.28, 0.1, 0, 0, 0, 0.95, 1.05, 1), belly);
  a(G.ball(0.4, A + 2, B), mx(0, 0.83, 0, 0, 0, 0, 1.06, 0.94, 1), c);
  for (const s of [-1, 1]) a(G.cap(0.085, 0.13, 1, 5), mx(s * 0.38, 0.47, 0.06, 0, 0, s * 0.9), id === 'panda' ? dk : c);
  for (const s of [-1, 1]) a(G.ball(0.1, 5, 3), mx(s * 0.15, 0.05, 0.1, 0, 0, 0, 1, 0.7, 1.4), id === 'duck' || id === 'penguin' ? '#ff9a3c' : id === 'panda' ? dk : belly);
  const ear = (s, col, x, y, h, r, t = 0.4) => a(G.cone(r, h, E), mx(s * x, y, -0.02, 0, 0, -s * t, 1, 1, 0.55), col);
  const eyeY = id === 'frog' ? 1.2 : 0.87, ex = id === 'frog' ? 0.2 : 0.17, ez = id === 'frog' ? 0.17 : 0.36;
  if (id === 'corgi') { for (const s of [-1, 1]) { ear(s, c, 0.25, 1.26, 0.42, 0.17); ear(s, '#ffd9c2', 0.25, 1.24, 0.3, 0.1); } a(G.ball(0.2, 7, 5), mx(0, 0.74, 0.25, 0, 0, 0, 1.25, 0.85, 1), w); a(G.ball(0.12, 7, 5), mx(0, 0.98, 0.33, 0, 0, 0, 0.7, 1.5, 0.5), w); a(G.ball(0.1, 6, 5), mx(0, 0.34, -0.33), w); }
  if (id === 'samoyed') { for (const s of [-1, 1]) { ear(s, c, 0.22, 1.2, 0.28, 0.14); a(G.ball(0.17, 7, 5), mx(s * 0.27, 0.72, 0.14), '#ffffff'); } a(G.ball(0.16, 7, 5), mx(0, 0.75, 0.29, 0, 0, 0, 1.2, 0.8, 1), '#ffffff'); a(G.ball(0.2, 7, 5), mx(0, 0.52, -0.32), '#ffffff'); }
  if (id === 'cat') { ear(-1, '#f39a4a', 0.24, 1.2, 0.3, 0.16); ear(1, '#4a3f4d', 0.24, 1.2, 0.3, 0.16); a(G.ball(0.3, 9, 6), mx(-0.17, 1.0, -0.06), '#f39a4a'); a(G.ball(0.28, 9, 6), mx(0.19, 0.99, -0.1), '#4a3f4d'); a(G.cap(0.06, 0.32, 1, 5), mx(0.14, 0.5, -0.36, -0.5), '#f39a4a'); }
  if (id === 'bunny') { for (const s of [-1, 1]) { a(G.cap(0.1, 0.34, 1, 5), mx(s * 0.15, 1.36, -0.03, -0.12, 0, -s * 0.16, 1, 1, 0.7), c); a(G.cap(0.055, 0.28, 1, 5), mx(s * 0.15, 1.36, 0.02, -0.12, 0, -s * 0.16, 1, 1, 0.7), '#ff9dbb'); } a(G.ball(0.13, 7, 5), mx(0, 0.24, -0.33), '#ffffff'); }
  if (id === 'duck') { a(G.ball(0.14, 10, 6), mx(0, 0.76, 0.42, 0, 0, 0, 1.35, 0.5, 1.1), '#ff9a3c'); a(G.cone(0.07, 0.1, 5), mx(0, 1.26, -0.02, -0.4), c); a(G.cone(0.14, 0.26, 6), mx(0, 0.32, -0.36, -1.1), c); }
  if (id === 'penguin') { a(G.ball(0.31, 9, 6), mx(0, 0.8, 0.13, 0, 0, 0, 1.05, 0.92, 0.95), w); a(G.cone(0.08, 0.16, 6), mx(0, 0.78, 0.47, PI / 2), '#ff9a3c'); }
  if (id === 'panda') { for (const s of [-1, 1]) { a(G.ball(0.15, 7, 5), mx(s * 0.29, 1.17, -0.02, 0, 0, 0, 1, 1, 0.7), dk); a(G.ball(0.12, 7, 5), mx(s * 0.17, 0.85, 0.31, 0, 0, s * 0.5, 0.85, 1.15, 0.6), dk); } }
  if (id === 'frog') { for (const s of [-1, 1]) { a(G.ball(0.15, 7, 5), mx(s * 0.2, 1.17, 0.05), c); a(G.ball(0.11, 7, 5), mx(s * 0.2, 1.19, 0.11), '#ffffff'); } a(G.cap(0.022, 0.26, 1, 5), mx(0, 0.74, 0.39, 0, 0, PI / 2), '#2f7a44'); }
  for (const s of [-1, 1]) { a(G.ball(0.056, 5, 4), mx(s * ex, eyeY, ez + (id === 'penguin' ? 0.05 : 0.01), 0, 0, 0, 1, 1.25, 0.6), id === 'panda' ? '#ffffff' : dk); if (!lo) a(G.ball(0.06, 5, 3), mx(s * 0.27, 0.74, 0.29, 0, 0, 0, 1, 0.6, 0.5), id === 'frog' ? '#ffb27a' : '#ff9d9d'); }
  if (!'duck penguin frog'.includes(id)) a(G.ball(0.045, 6, 4), mx(0, 0.79, id === 'corgi' || id === 'samoyed' ? 0.46 : 0.41), id === 'bunny' ? '#ff7a9c' : dk);
  const RB = [[0, 0.24], [0.2, 0.33], [0.4, 0.31], [0.6, 0.2], [0.66, 0.02]]; return bury(k.build({ p: DUMMY }).children[0].geometry, (x, y, z) => { if ((x / 0.424) ** 2 + ((y - 0.83) / 0.376) ** 2 + (z / 0.4) ** 2 < 0.84) return true; if (y < 0.05 || y > 0.62) return false; let i = 0; while (RB[i + 1][0] < y) i++; const R = lerp(RB[i][1], RB[i + 1][1], (y - RB[i][0]) / (RB[i + 1][0] - RB[i][0])) * 0.9; return x * x + z * z < R * R; });
}
const DUMMY = new T.MeshBasicMaterial();
const PETS = ['corgi', 'samoyed', 'cat', 'bunny', 'duck', 'penguin', 'panda', 'frog'];

export class Park {
  constructor(stage, o = {}) {
    this.s = stage; this.low = o.quality === 'low'; this.g = new T.Group(); this.g.name = 'park'; stage.scene.add(this.g); this.r = rng32(20261228);
    this.cheer = 0.15; this._cheer = 0.15; this.t = 0; this.lampK = 0; this.uL = { uLamp: { value: 0 } }; this.uLift = { value: 0 }; this.uHole = { value: 0 }; this.uPool = { value: new T.Vector3() }; this.uW = { value: 0 }; this.blobs = []; this.flagsL = []; this.pennL = []; this.ballL = []; this.trash = []; this.block = []; this.cur = 0; this.oid = 0; this.opened = null; this.hid = null;
    for (const n of ['stall', 'tent', 'tree', 'flowerbed', 'hedge', 'fountain', 'bunting', 'string', 'bunch', 'rail', 'base']) { const f = this[n]; this[n] = function (...a) { if (this.cur) return f.apply(this, a); this.cur = ++this.oid; const q = f.apply(this, a); this.cur = 0; return q; }; } // 這些可以一個一個拿掉
    this.pet = Object.fromEntries(PETS.map(id => [id, petGeo(id, this.low)])); this.petLo = this.low ? this.pet : Object.fromEntries(PETS.map(id => [id, petGeo(id, true)]));
    this.mats();
    const near = (this.near = new Kit(5)), far = (this.farK = new Kit(9)), nor = (this.norK = new Kit(11)), sky = nor, det = (this.detK = new Kit(13)); this.northG = new T.Group(); this.g.add(this.northG);
    // near：會投影子；det：場地附近但不投影子的小東西；far：兩側與南邊；nor（sky）：z < -22 的東西與天際線。far 和 nor 不投影，比賽鏡頭看不到，整組不畫（看 cull()）
    for (const k of [far, nor]) { const add = k.add; k.add = function (m, g, ...a) { return add.call(this, m, m === 'glow' && g.parameters?.widthSegments === 6 ? G.ball(g.parameters.radius, 5, 3) : g, ...a); }; } // 遠處的燈泡只有兩三個像素，用最省的球
    for (const k of [near, far, nor, det]) tag(k, this);
    this.ground(); this.rail(near); this.stalls(near); this.fountain(near); this.mini(); this.cups(); this.lamps(near, far, nor); this.beds(near, far, nor); this.bigTop(nor); this.village(far); this.helter(far); this.castle(sky); this.coaster(sky); this.wheel(sky); this.bigCarousel(); this.pond(far); this.trees(near, far, nor); this.hills(sky);
    det.b.set('glow', [...(det.b.get('glow') || []), ...(near.b.get('glow') || [])]); near.b.delete('glow'); buildTagged(near, this.M, { parent: (this.nearG = new T.Group()) }); this.g.add(this.nearG); buildTagged(far, this.M, { cast: false, parent: (this.farG = new T.Group()) }); stripAll(this.farG, EYE); this.g.add(this.farG); for (const [k, o] of [[det, {}], [nor, { recv: false }]]) { const q = buildTagged(k, this.M, { cast: false, ...o }); stripAll(q, EYE); (k === nor ? this.northG : this.g).add(q); if (k === det) this.detG = q; }
    this.air(); this.gate(); this.soft(); this.crowd(); this.floors = {}; this.arenaG = null;
    this.fill = [['#ffe6cc', -10], ['#e6dcff', 10]].map(([c, x]) => { const l = new T.PointLight(c, 0, 60, 1); l.position.set(x, 5, 17); this.g.add(l); return l; }); // 入夜的嘉年華燈：從鏡頭這一側補光，角色才不會變成剪影（白天強度 0）
    this.podG = null; this.mode = 'none'; this.at = 'park'; this.areas = {}; this.place();
    this.time(stage.now, stage.timeName);
  }

  mats() {
    const L = this.uL, lit = k => `totalEmissiveRadiance += diffuseColor.rgb * uLamp * ${k};`;
    this.M = {
      matte: toy({ roughness: 0.8 }), gloss: toy({ roughness: 0.32, key: 'g' }),
      cloth: toy({ roughness: 0.75, side: T.DoubleSide, key: 'cloth', rim: 0.8, u: L, fsHead: 'uniform float uLamp;', fs: lit('.42') }), // 帳篷布：晚上從裡面透光
      lit: toy({ roughness: 0.4, key: 'lit', u: L, fsHead: 'uniform float uLamp;', fs: lit('.5') }), // 遊樂設施的彩色部分：晚上被燈照亮
      leaf: toy({ roughness: 0.85, key: 'leaf', rim: 1.2, vs: 'transformed.xz += vec2(sin(uTime * 1.3 + position.x * .5), cos(uTime * 1.1 + position.z * .6)) * .014 * clamp(position.y - 1.5, 0., 4.);', u: L, fsHead: 'uniform float uLamp;', fs: 'totalEmissiveRadiance += diffuseColor.rgb * vec3(.5, .8, 1.) * uLamp * .16;' }),
      far: toy({ roughness: 0.95, key: 'far', rim: 0.6 }),
      win: toy({ roughness: 0.3, key: 'win', u: L, fsHead: 'uniform float uLamp;', fs: 'totalEmissiveRadiance += vec3(2.6, 1.45, .55) * uLamp;' }), // 窗戶
      glow: new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
      neon: toy({ roughness: 0.4, key: 'neon', u: L, fsHead: 'uniform float uLamp;', fs: lit('2.6') }),
      horse: toy({ roughness: 0.35, key: 'horse', u: L, fsHead: 'uniform float uLamp;', fs: lit('.4'), vs: '{ float q = floor(atan(position.z, position.x) / .7853982 + .5); transformed.y += sin(uTime * 2.2 + q * 1.5708) * .07 * step(length(position.xz), 100.) * length(position.xz) * .45; }' }),
      water: toy({ roughness: 0.3, key: 'water', world: true, rim: 0.5, u: { ...L, uA: (this.uA = { value: new T.Vector4(0, 0, 0, 0) }) }, fsHead: WATER_HEAD, fs: WATER_FS, fsN: WATER_N }),
    };
    this.M.glow.userData.noCast = true; this.M.neon.userData.noCast = true; this.M.water.userData.noCast = true;
  }

  // ───────── 地面：草地＋小路＋圓形廣場，全部畫在材質裡 ─────────
  ground() {
    const m = (this.groundM = toy({ roughness: 0.92, key: 'ground', world: true, rim: 0.15, u: { ...this.uL, uHole: this.uHole, uPool: this.uPool }, fsHead: `uniform float uHole; uniform vec3 uPool; ${LAMP_GLSL} ${PATH_GLSL}`, fs: `{
      vec2 p = vW.xz; float r = length(p); if (r < uHole || (abs(p.x) < uPool.x && abs(p.y - uPool.y) < uPool.z)) discard;
      float d = pathD(p), aw = fwidth(d) * .8 + .015, a = atan(p.x, p.y);
      float chk = smoothstep(-.06, .06, sin(p.x * .7854 + p.y * .7854)) ;
      vec3 gr = mix(vec3(.205, .50, .125), vec3(.26, .57, .15), chk) * (.88 + .24 * vn(p * .35)) * (.95 + .1 * vn(p * 5.));
      gr = mix(gr, vec3(.30, .58, .20), smoothstep(60., 130., r) * .6);
      vec3 cr = vec3(.87, .74, .55), pk = vec3(.86, .56, .47), bl = vec3(.52, .70, .76);
      float inP = step(r, 13.7);
      float ray = smoothstep(-.03, .03, sin(a * 12.) * min(r, 6.) * .2), ring = floor(r / 2.28), fr = fract(r / 2.28);
      vec3 star = mix(cr, mix(pk, cr, .45), ray); star = mix(star, mix(bl, cr, .3), step(10.6, r) * (1. - step(12.9, r)) * step(.5, fract(a * 24. / 6.28318)));
      float ln = smoothstep(.0, .07, abs(r - 10.6) - .06) * smoothstep(.0, .07, abs(r - 12.9) - .06); star = mix(vec3(.95, .87, .72), star, ln);
      vec2 tq = p / 1.5; tq.x += .5 * mod(floor(tq.y), 2.); vec2 tf = abs(fract(tq) - .5); float tl = smoothstep(.485, .455, max(tf.x, tf.y)); float th = h21(floor(tq));
      vec3 pav = mix(cr, th < .16 ? pk : th < .3 ? bl : cr, .42) * (.95 + .08 * th) * mix(.86, 1., tl);
      vec3 col = mix(pav, star * (.97 + .05 * vn(p * 2.)), inP);
      col = mix(col, vec3(.93, .86, .74), smoothstep(-.42 - aw, -.42 + aw, d)); // 路緣石
      col = mix(col, gr * .62, smoothstep(-aw, aw, d)); col = mix(col, gr, smoothstep(.12, .4, d));
      diffuseColor.rgb = col; totalEmissiveRadiance += col * (lamps(p) * .6 + vec3(.30, .30, .62) * uLamp * .16);
    }` }));
    const g = new T.Mesh(flat(new T.CircleGeometry(230, 96), -0.03), m); g.receiveShadow = true; g.name = 'ground'; this.g.add(g);
  }

  // ───────── 小火車 ─────────
  rail(k) {
    const P = (this.railP = railPts()), pt = i => { const [x, z] = P[((i % P.length) + P.length) % P.length]; return V3(x, 0, z); };
    const cv = new T.CatmullRomCurve3(Array.from({ length: 96 }, (_, i) => pt(i * 5)), true);
    for (const s of [-1, 1]) { const pts = Array.from({ length: 96 }, (_, i) => { const [x, z, w] = P[i * 5]; return V3(x + Math.cos(w) * s * 0.42, 0.11, z - Math.sin(w) * s * 0.42); }); k.add('gloss', new T.TubeGeometry(new T.CatmullRomCurve3(pts, true), 130, 0.055, 4, true), null, '#b9c4cc'); }
    for (let i = 0; i < 132; i++) { const [x, z, w] = P[Math.floor((i / 132) * P.length)]; k.add('matte', new T.BoxGeometry(1.35, 0.1, 0.36), mx(x, 0.03, z, 0, w), i % 2 ? '#c98f56' : '#b67c46'); }
    // 車頭
    this.railO = this.cur; const t = new Kit(2), eng = new T.Group(); t.add('lit', G.box(0.95, 0.28, 1.9, 0.1), mx(0, 0.42, 0), '#3b57b8'); t.add('lit', G.cyl(0.38, 0.38, 1.15, 20), mx(0, 0.86, 0.3, PI / 2), RED); t.add('lit', G.cyl(0.4, 0.4, 0.12, 20), mx(0, 0.86, 0.3, PI / 2), CREAM); t.add('lit', G.ball(0.37, 20, 10), mx(0, 0.86, 0.86, 0, 0, 0, 1, 1, 0.45), CREAM); t.add('lit', G.box(0.95, 0.8, 0.72, 0.12), mx(0, 0.95, -0.58), RED); t.add('lit', G.box(1.12, 0.16, 0.95, 0.08), mx(0, 1.42, -0.58), CREAM); t.add('lit', G.lathe([[0.11, 0], [0.12, 0.25], [0.2, 0.42], [0.2, 0.48], [0.001, 0.48]], 14), mx(0, 1.18, 0.62), '#3b57b8'); t.add('glow', G.ball(0.13, 12, 8), mx(0, 1.0, 1.02), C.bulb);
    for (const s of [-1, 1]) { for (const z of [-0.6, 0.05, 0.6]) t.add('gloss', G.cyl(0.24, 0.24, 0.14, 16), mx(s * 0.46, 0.3, z, 0, 0, PI / 2), LEMON); t.add('matte', G.ball(0.055, 8, 6), mx(s * 0.15, 0.95, 1.02), C.navy); }
    t.build(this.M, { parent: eng }); this.g.add(eng); this.eng = eng;
    // 車廂：每節坐兩隻
    const w = new Kit(3); w.add('w', G.box(1.05, 0.55, 1.35, 0.14), mx(0, 0.55, 0), '#ffffff'); w.add('w', G.box(1.13, 0.12, 1.43, 0.05), mx(0, 0.84, 0), '#fff0d0'); for (const s of [-1, 1]) for (const z of [-0.4, 0.4]) w.add('w', G.cyl(0.2, 0.2, 0.12, 12), mx(s * 0.48, 0.24, z, 0, 0, PI / 2), '#5a5a78');
    const wg = w.build({ w: DUMMY }).children[0].geometry, n = 6, im = (this.wag = new T.InstancedMesh(wg, this.M.lit, n)); [ORANGE, LEMON, MINT, SKY, GRAPE, PINK].forEach((c, i) => im.setColorAt(i, new T.Color(c))); im.castShadow = im.receiveShadow = true; im.frustumCulled = false; this.g.add(im);
    const rk = new Kit(4); this.trainS = 0.13; this.riderG = [];
    for (let i = 0; i < 2; i++) { for (const [j, s] of [[0, -1], [1, 1]]) push(rk, 'crowd', this.petLo[PETS[(i * 3 + j * 5) % 8]], mx(s * 0.24, 0.5, j * 0.2 - 0.1, 0, 0, 0, 0.72)); const g = rk.build({ crowd: DUMMY }).children[0].geometry; const m = new T.InstancedMesh(g, this.M.matte, 3); m.frustumCulled = false; this.g.add(m); this.riderG.push(m); }
  }
  moveTrain() {
    const P = this.railP, n = P.length, L = P.L, at = (s, y) => { let u = (((s % L) + L) % L) / L * n, i = Math.floor(u) % n, k = u - Math.floor(u); const a = P[i], b = P[(i + 1) % n]; let w = b[2] - a[2]; if (w > PI) w -= TAU; if (w < -PI) w += TAU; TP.set(lerp(a[0], b[0], k), y, lerp(a[1], b[1], k)); TQ.setFromAxisAngle(UP, a[2] + w * k); };
    const s = this.trainS * L; at(s, 0.06); this.eng.position.copy(TP); this.eng.quaternion.copy(TQ);
    for (let i = 0; i < 6; i++) { at(s - 1.85 - i * 1.62, 0.06); TM.compose(TP, TQ, ONE); this.wag.setMatrixAt(i, TM); this.riderG[i % 2].setMatrixAt(i >> 1, TM); } this.wag.instanceMatrix.needsUpdate = true; for (const m of this.riderG) m.instanceMatrix.needsUpdate = true;
  }

  // ───────── 攤位 ─────────
  // 拱形條紋雨棚＋櫃台＋屋頂上一個巨大的招牌食物（從上面看一眼認得出來）
  stall(k, x, z, ry, o) {
    const { w = 4.4, d = 3, h = 2.05, c = RED, c2 = CREAM, base = c, n = 8, rise = 0.75, top } = o; this.block.push([x, z, Math.max(w, d) * 0.55]); this.blob(x, z, w * 0.62, 0.32);
    const SM = mx(x, 0, z, 0, ry), dm = this.detK.m0; if (k === this.near) this.detK.m0 = SM; // 櫃台上的小東西、灑在甜甜圈上的糖不投影，另外放
    k.at(SM, q => {
      q.add('matte', G.box(w * 0.98, 0.14, d * 0.98, 0.06), mx(0, 0.05, 0), C.cream2); q.add('lit', G.box(w * 0.92, h + 0.2, 0.16, 0.06), mx(0, h / 2 + 0.1, -d * 0.4), base === CREAM ? '#ffd9b8' : base);
      q.add('gloss', G.box(w * 0.92, 0.85, 0.7, 0.14), mx(0, 0.45, d * 0.3), base); for (let i = 0; i < 5; i++) q.add('gloss', G.box(w * 0.085, 0.7, 0.1, 0.04), mx((i - 2) * w * 0.18, 0.45, d * 0.3 + 0.34), C.cream); q.add('gloss', G.box(w, 0.14, 0.95, 0.07), mx(0, 0.95, d * 0.3), C.cream);
      for (const s of [-1, 1]) for (const e of [-1, 1]) q.add('gloss', G.cyl(0.09, 0.09, h + 0.2, 8), mx(s * w * 0.46, h / 2 + 0.1, e * d * 0.42), C.cream);
      const prof = [], ns = k === this.near ? 10 : 6; for (let i = 0; i <= ns; i++) { const t = (i / ns) * 2 - 1; prof.push([t * d * 0.62, h + rise * (1 - Math.abs(t) ** 2.2)]); } const sw = (w * 1.1) / n;
      for (let i = 0; i < n; i++) { const X = (i - (n - 1) / 2) * sw, col = i % 2 ? c2 : c; q.add('cloth', strip(sw, prof), mx(X, 0, 0), col); for (const e of [-1, 1]) q.add('cloth', scallop(sw / 2).scale(1, 1.15, 1), mx(X, h + 0.055, e * d * 0.617, 0, e > 0 ? 0 : PI), col); }
      for (let i = 0; i < 9; i++) q.add('glow', G.ball(0.065, 6, 4), mx((i - 4) * w * 0.128, h - 0.05, d * 0.62 + 0.09), C.bulb);
      const qd = k === this.near ? this.detK : k; for (let i = 0; i < 5; i++) qd.add('gloss', G.ball(0.17, 8, 6), mx((i - 2) * w * 0.16, 1.16, d * 0.3 + 0.05), CANDY[(i * 3 + Math.round(x)) & 7]);
      top?.(q, h + rise);
    }); this.detK.m0 = dm;
  }
  stalls(k) {
    const spr = [RED, LEMON, MINT, SKY, CREAM, GRAPE];
    const donut = (q, y) => q.at(mx(0, y + 0.42, 0.25, 0.42), e => { e.add('gloss', G.tor(0.72, 0.36, 10, 24), mx(0, 0, 0, PI / 2), '#e8a866'); e.add('gloss', G.tor(0.72, 0.37, 12, 28), mx(0, 0.07, 0, PI / 2, 0, 0, 1.02, 1.02, 0.92), PINK); for (let i = 0; i < 20; i++) { const a = i * 2.39996, R = 0.72 + Math.sin(i * 3.7) * 0.2; e.add('gloss', G.cap(0.045, 0.1, 1, 5), mx(Math.cos(a) * R, 0.07 + 0.34 * Math.sqrt(Math.max(0, 1 - ((R - 0.72) / 0.37) ** 2)), Math.sin(a) * R, PI / 2, 0, i * 1.7), spr[i % 6]); } });
    const ice = (q, y) => q.at(mx(0, y + 0.05, 0.1, 0.95, 0, -0.5), e => { e.add('gloss', G.cone(0.46, 1.5, 20), mx(0, 0.35, 0, PI), '#e9a95c'); for (let i = 0; i < 3; i++) e.add('gloss', G.tor(0.36 - i * 0.12, 0.035, 6, 20), mx(0, 0.85 - i * 0.4, 0, PI / 2), '#c98343'); e.add('gloss', G.ball(0.56, 18, 12), mx(0, 1.32, 0), '#ffb3d1'); e.add('gloss', G.tor(0.46, 0.14, 8, 20), mx(0, 1.1, 0, PI / 2), '#ffb3d1'); e.add('gloss', G.ball(0.43, 16, 11), mx(0, 1.95, 0), '#fff1cf'); e.add('gloss', G.ball(0.16, 12, 10), mx(0, 2.42, 0), RED); });
    const pop = (q, y) => { q.add('gloss', G.lathe([[0.42, 0], [0.62, 0.95]], 24), mx(0, y - 0.12, 0), SKY); for (let i = 0; i < 6; i++) q.add('gloss', sector([[0.43, 0], [0.635, 0.95]], 12, i * 2, 2), mx(0, y - 0.12, 0), CREAM); for (let i = 0; i < 17; i++) { const a = i * 2.4, R = 0.13 * Math.sqrt(i); this.detK.add('matte', G.ball(0.2, 7, 5), mx(Math.cos(a) * R, y + 0.98 - R * R * 0.5, Math.sin(a) * R, i, i), i % 4 ? '#fff4d6' : '#ffe39a'); } };
    const duck = (q, y) => { q.add('gloss', G.ball(0.62, 18, 12), mx(0, y + 0.36, 0, 0, 0, 0, 1, 0.78, 1.18), '#ffd84a'); q.add('gloss', G.ball(0.42, 18, 12), mx(0, y + 1.05, 0.34), '#ffd84a'); q.add('gloss', G.ball(0.2, 14, 8), mx(0, y + 0.98, 0.78, 0, 0, 0, 1.3, 0.45, 1.1), ORANGE); q.add('gloss', G.cone(0.24, 0.5, 10), mx(0, y + 0.55, -0.72, -1), '#ffd84a'); for (const s of [-1, 1]) { q.add('gloss', G.ball(0.07, 8, 6), mx(s * 0.18, y + 1.16, 0.7), C.navy); q.add('gloss', G.ball(0.3, 12, 8), mx(s * 0.56, y + 0.42, -0.1, 0, 0, 0, 0.4, 0.7, 1.2), '#ffc62f'); } };
    const lolly = (q, y) => { for (const [X, a, b, s] of [[-0.85, PINK, CREAM, 0.8], [0.15, MINT, CREAM, 1], [1.05, GRAPE, '#ffd9ef', 0.72]]) { q.add('gloss', G.cyl(0.06, 0.06, 0.9, 10), mx(X, y + 0.2, 0), CREAM); for (let i = 0; i < 8; i++) q.add('gloss', new T.SphereGeometry(0.56 * s, 3, 8, (i * TAU) / 8, TAU / 8).scale(1, 0.36, 1), mx(X, y + 0.72 * s + 0.16, 0, 1.15), i % 2 ? a : b); } };
    this.stall(k, -7.7, -13.9, 0.1, { c: PINK, base: '#ff9cc4', top: donut }); this.stall(k, 7.7, -13.9, -0.1, { c: SKY, base: '#7accff', top: ice });
    this.stall(k, -15.4, -4.3, PI / 2 - 0.15, { c: ORANGE, base: '#ffb35e', w: 4.2, d: 2.8, top: duck }); this.stall(k, 15.4, -4.3, -PI / 2 + 0.15, { c: GRAPE, base: '#a98cff', w: 4.2, d: 2.8, top: pop });
    this.stall(k, -16.2, 4.2, PI / 2 + 0.1, { c: MINT, base: '#8be6cd', top: lolly }); this.stall(k, 16.2, 4.2, -PI / 2 - 0.1, { c: PINK, base: '#ff9cc4', top: donut });
    // 氣球攤車
    for (const [x, z] of [[-10.6, -8.9], [10.8, -8.9]]) { this.cur = ++this.oid; k.at(mx(x, 0, z, 0, x * 0.03), q => { q.add('gloss', G.box(0.95, 0.5, 0.62, 0.12), mx(0, 0.52, 0), x < 0 ? LEMON : MINT); q.add('gloss', G.box(1.05, 0.1, 0.72, 0.05), mx(0, 0.8, 0), C.cream); for (const s of [-1, 1]) q.add('gloss', G.tor(0.22, 0.06, 8, 18), mx(s * 0.3, 0.26, 0.34), C.cream); }); this.bunch(x, 0.8, z, 9, 1); this.cur = 0; this.block.push([x, z, 0.9]); }
  }
  bunch(x, y, z, n, s = 1, L = 1) { for (let i = 0; i < n; i++) { const a = i * 2.39996, R = Math.sqrt(i / n) * 0.42; this.ballL.push([x, y, z, Math.cos(a) * R, Math.sin(a) * R, s * (0.9 + 0.2 * this.r()), L * (1 - R * 0.35 + this.r() * 0.18), i, this.cur]); } } // 一把氣球

  // ───────── 噴水池 ─────────
  fountain(k) {
    const [x, z] = AT.fountain; this.block.push([x, z, 3.2]); this.blob(x, z, 2.9, 0.25);
    k.at(mx(x, 0, z), q => {
      for (let i = 0; i < 16; i++) q.add('gloss', sector([[2.34, 0], [2.42, 0.12], [2.4, 0.42], [2.3, 0.5], [2.08, 0.5], [2.02, 0.4], [2.02, 0.2]].map(p => p), 16, i, 2), null, i % 2 ? '#8fd8f2' : C.cream);
      q.add('gloss', G.lathe([[0.45, 0], [0.3, 0.3], [0.24, 0.9], [0.4, 1.05], [1.05, 1.28], [1.12, 1.36], [1.04, 1.38], [0.2, 1.24]], 28), null, C.cream); q.add('gloss', G.lathe([[0.18, 1.2], [0.14, 1.75], [0.5, 1.95], [0.54, 2.02], [0.46, 2.03], [0.05, 1.94]], 24), null, PINK); q.add('gloss', G.ball(0.2, 16, 12), mx(0, 2.16, 0), LEMON);
      q.add('water', flat(new T.CircleGeometry(2.1, 32), 0.36), null, '#59c8ee'); q.add('water', flat(new T.CircleGeometry(1.02, 24), 1.33), null, '#7fdcf4');
      for (let i = 0; i < 12; i++) { const a = (i * TAU) / 12; q.add('glow', G.ball(0.07, 6, 4), mx(Math.sin(a) * 2.42, 0.28, Math.cos(a) * 2.42), C.bulb); }
    });
    const n = this.low ? 40 : 110, g = G.ball(0.08, 5, 3), p = new Float32Array(n * 3); g.deleteAttribute('uv'); for (let i = 0; i < n; i++) p.set([(i % 10) * (TAU / 10) + (i % 2 ? 0 : 0.06), (Math.floor(i / 10) + (i % 10) * 0.37) / (n / 10), i % 5 === 0 ? 1 : 0], i * 3); g.setAttribute('iP', new T.InstancedBufferAttribute(p, 3));
    const m = toy({ vertexColors: false, color: '#dff6ff', roughness: 0.1, key: 'drop', rim: 1.5, u: this.uL, fsHead: 'uniform float uLamp;', fs: 'totalEmissiveRadiance += diffuseColor.rgb * uLamp * .9;', vsHead: 'attribute vec3 iP;', vs: '{ float t = fract(uTime * .75 + iP.y); float R = mix(.12, 1.65, t), y = 2.15 + 1.5 * t - 3.3 * t * t; transformed *= .75 + .5 * sin(t * 3.14); transformed += vec3(cos(iP.x) * R, y, sin(iP.x) * R); }' });
    const im = new T.InstancedMesh(g, m, n), I = new T.Matrix4(); for (let i = 0; i < n; i++) im.setMatrixAt(i, I); im.position.set(x, 0, z); im.frustumCulled = false; this.g.add(im); this.dropM = im; this.fountO = this.cur;
  }

  // ───────── 旋轉木馬 ─────────
  horse(q, m, c, c2) { q.at(m, e => { const a = (g, mm, cc) => e.add('horse', g, mm, cc); a(G.cap(0.24, 0.5, 2, 8), mx(0, 0.95, 0, PI / 2), c); a(G.cap(0.14, 0.34, 2, 8), mx(0, 1.26, 0.42, -2.6), c); a(G.cap(0.13, 0.2, 2, 8), mx(0, 1.48, 0.62, 1.15), c); for (const s of [-1, 1]) { a(G.cap(0.07, 0.3, 1, 5), mx(s * 0.13, 0.62, 0.36, -0.7), c); a(G.cap(0.07, 0.3, 1, 5), mx(s * 0.13, 0.62, -0.34, 0.6), c); a(G.cone(0.05, 0.14, 6), mx(s * 0.08, 1.66, 0.5), c); } a(G.box(0.4, 0.14, 0.42, 0.06), mx(0, 1.18, -0.02), c2); a(G.cap(0.08, 0.34, 2, 8), mx(0, 1.32, 0.24, 0.5), c2); a(G.cap(0.08, 0.3, 2, 8), mx(0, 1.0, -0.52, -0.6), c2); a(G.cyl(0.035, 0.035, 2.4, 8), mx(0, 1.5, 0), LEMON); }); }
  // R 傘半徑、h 傘緣高度、top 傘頂高度
  carousel(R, h, top, n, cols, S) {
    const g = new T.Group(), k = new Kit(3), T0 = top - h;
    for (let i = 0; i < 16; i++) k.add('lit', sector([[R * 0.97, 0.1], [R * 0.97, 0.28], [R * 0.93, 0.32], [0.001, 0.32]], 16, i, 2), null, i % 2 ? CREAM : cols[0]);
    k.add('lit', G.cyl(R * 0.2, R * 0.22, h, 24), mx(0, h / 2, 0), CREAM); for (let i = 0; i < 8; i++) k.add('lit', G.box(R * 0.1, h * 0.55, 0.06, 0.03), mx(Math.sin(i * PI / 4) * R * 0.21, h * 0.5, Math.cos(i * PI / 4) * R * 0.21, 0, i * PI / 4), cols[i % 2]);
    const prof = []; for (let i = 0; i <= 8; i++) { const t = i / 8; prof.push([R * (1 - t) * 1.04 + 0.02, h + T0 * (0.72 * t + 0.28 * t ** 2.6)]); } parasol(k, 'cloth', prof, 16, cols, null, { scal: R * 0.11, sub: 3 });
    k.add('lit', G.tor(R * 1.03, R * 0.028, 6, 40), mx(0, h, 0, PI / 2), CREAM); k.add('gloss', G.ball(R * 0.075, 16, 12), mx(0, top + R * 0.04, 0), LEMON);
    for (let i = 0; i < 24; i++) { const a = (i * TAU) / 24; k.add('glow', G.ball(R * 0.027, 6, 4), mx(Math.sin(a) * R * 1.06, h + 0.02, Math.cos(a) * R * 1.06), C.bulb); } for (let i = 0; i < 8; i++) for (const t of [0.3, 0.55, 0.78]) { const a = (i * TAU) / 8; k.add('glow', G.ball(R * 0.022, 6, 4), mx(Math.sin(a) * R * (1 - t) * 1.05, h + T0 * (0.72 * t + 0.28 * t ** 2.6) + 0.05, Math.cos(a) * R * (1 - t) * 1.05), C.bulb); }
    const hc = ['#fff6e6', '#ffc4d6', '#bfe6ff', '#ffe39a'], hs = [RED, GRAPE, ORANGE, MINT]; for (let i = 0; i < n; i++) { const a = (i * TAU) / 8, rr = R * 0.7; this.horse(k, mx(Math.cos(a) * rr, 0.1, Math.sin(a) * rr, 0, -a, 0, S), hc[i % 4], hs[(i * 3) % 4]); }
    k.build(this.M, { parent: g }); return g;
  }
  base(k, x, z, R, c) { if (z < -25) k = this.norK; k.add('gloss', G.cyl(R, R + 0.12, 0.2, 48), mx(x, 0.08, z), c); this.block.push([x, z, R]); this.blob(x, z, R * 1.25, 0.35); }
  mini() { const [x, z] = AT.mini; this.base(this.near, x, z, 3.35, '#ffb3d1'); const g = (this.miniG = this.carousel(3.15, 2.75, 4.25, 8, [RED, CREAM, LEMON, CREAM], 0.95)); g.position.set(x, 0.05, z); g.traverse(m => { if (m.name === 'horse') m.castShadow = false; }); this.g.add(g); }
  bigCarousel() { const [x, z] = AT.big; this.base(this.farK, x, z, 6.4, '#8fd8f2'); const g = (this.bigG = this.carousel(6, 5.4, 8.7, 8, [PINK, CREAM, SKY, CREAM], 1.75)); g.position.set(x, 0.1, z); this.northG.add(g); g.traverse(m => (m.castShadow = false)); this.flag(x, 9.1, z, 1.5, RED); }
  // 咖啡杯：整個很矮，從上面看最漂亮
  cups() {
    const [x, z] = AT.cups; this.base(this.near, x, z, 3.5, '#a8e8d6'); const g = (this.cupG = new T.Group()), k = new Kit(4);
    for (let i = 0; i < 20; i++) { k.add('lit', sector([[3.3, 0.12], [3.3, 0.26], [3.22, 0.3], [1.9, 0.3]], 20, i, 1), null, i % 2 ? '#ffd9ea' : '#ff9cc4'); k.add('lit', sector([[1.92, 0.3], [0.001, 0.31]], 20, i, 1), null, i % 2 ? CREAM : '#ffe39a'); }
    [SKY, LEMON, GRAPE, MINT, ORANGE].forEach((c, i) => { const a = (i * TAU) / 5, R = 2.12; k.at(mx(Math.cos(a) * R, 0.3, Math.sin(a) * R, 0, i * 1.9), q => { q.add('lit', G.lathe([[0.001, 0.04], [0.72, 0.05], [0.95, 0.16], [0.92, 0.12], [0.001, 0.02]].slice(0, 3), 22), null, CREAM); q.add('lit', G.lathe([[0.4, 0.08], [0.62, 0.22], [0.76, 0.5], [0.8, 0.86], [0.83, 0.9], [0.78, 0.92], [0.72, 0.86], [0.66, 0.45], [0.001, 0.4]].slice(0, 6), 22), null, c); q.add('cloth', G.lathe([[0.66, 0.45], [0.75, 0.9]], 22), null, C.cream2); q.add('matte', flat(new T.CircleGeometry(0.68, 24), 0.5), null, '#c98f56'); q.add('lit', G.tor(0.835, 0.035, 5, 22), mx(0, 0.9, 0, PI / 2), CREAM); q.add('lit', G.tor(0.26, 0.085, 7, 14), mx(0.93, 0.52, 0), c); for (let j = 0; j < 6; j++) q.add('lit', G.ball(0.1, 6, 4), mx(Math.sin(j * 1.047 + 0.5) * 0.76, 0.5, Math.cos(j * 1.047 + 0.5) * 0.76, 0, j * 1.047 + 0.5, 0, 1, 1, 0.4), CREAM); push(q, 'matte', this.petLo[PETS[i]], mx(-0.24, 0.3, 0, 0, 0.6, 0, 0.72)); push(q, 'matte', this.petLo[PETS[(i + 3) % 8]], mx(0.28, 0.3, 0.05, 0, -0.5, 0, 0.72)); }); });
    k.add('lit', G.lathe([[0.55, 0.3], [0.62, 0.55], [0.8, 0.85], [0.78, 1.15], [0.45, 1.5], [0.3, 1.56], [0.001, 1.58]], 28), null, '#ff9cc4'); k.add('lit', G.lathe([[0.36, 1.55], [0.34, 1.63], [0.001, 1.75]], 20), null, CREAM); k.add('lit', G.ball(0.12, 12, 8), mx(0, 1.82, 0), RED); k.add('lit', G.cap(0.1, 0.4, 4, 10), mx(0.85, 1.15, 0, 0, 0, -0.8), '#ff9cc4'); k.add('lit', G.tor(0.32, 0.075, 8, 18), mx(-0.8, 1.02, 0), '#ff9cc4'); // 中間的茶壺
    for (let i = 0; i < 20; i++) { const a = (i * TAU) / 20; k.add('glow', G.ball(0.075, 6, 4), mx(Math.sin(a) * 3.33, 0.24, Math.cos(a) * 3.33), C.bulb); }
    k.build(this.M, { parent: g }); g.traverse(m => { if (m.name === 'matte') m.castShadow = false; }); g.position.set(x, 0.05, z); this.g.add(g);
  }

  // ───────── 路燈、燈泡串、三角旗 ─────────
  lamps(near, far, nor) {
    const post = (k, x, z, h, c) => { this.cur = ++this.oid; this.block.push([x, z, 0.5]); this.blob(x, z, 0.7, 0.3); k.at(mx(x, 0, z), q => { q.add('gloss', G.lathe([[0.34, 0], [0.34, 0.14], [0.2, 0.26], [0.13, 0.5], [0.1, h - 0.55], [0.16, h - 0.5]], 10), null, c); q.add('gloss', G.tor(0.14, 0.05, 6, 14), mx(0, 1.2, 0, PI / 2), CREAM); q.add('gloss', G.lathe([[0.13, h - 0.55], [0.26, h - 0.42], [0.001, h - 0.4]], 16), null, CREAM); q.add('glow', G.ball(0.34, 14, 10), mx(0, h - 0.14, 0), '#ffdf9c'); q.add('gloss', G.lathe([[0.3, h + 0.06], [0.16, h + 0.22], [0.05, h + 0.32], [0.001, h + 0.42]], 16), null, c); }); this.cur = 0; };
    LAMPS.slice(0, 14).forEach(([x, z], i) => post(i < 4 ? near : z < -22 ? nor : far, x, z, i < 4 ? 4.3 : 4.5, i < 4 ? '#3f8fe0' : CANDY[[3, 6, 4, 5][i % 4]]));
    const Y = 4; this.bunting(near, V3(-9.9, Y, -10), V3(9.9, Y, -10), 0.42); for (const s of [-1, 1]) { this.bunting(near, V3(s * 9.9, Y, -10), V3(s * 14.6, Y, 1.2), 0.7); this.string(near, V3(s * 14.6, Y, 1.2), V3(s * 13, Y, 11.5), 0.8); }
    for (const z of [-20, -31]) { this.string(nor, V3(-5.4, 4.2, z), V3(-5.4, 4.2, z - 11), 0.8); this.string(nor, V3(5.4, 4.2, z), V3(5.4, 4.2, z - 11), 0.8); } this.bunting(nor, V3(-5.4, 4.3, -31), V3(5.4, 4.3, -31), 0.6); this.bunting(nor, V3(-5.4, 4.3, -42), V3(5.4, 4.3, -42), 0.6);
  }
  rope(k, a, b, sag, r = 0.025) { if (k === this.near) k = this.detK; k.add('matte', new T.TubeGeometry(new T.QuadraticBezierCurve3(a, a.clone().lerp(b, 0.5).setY((a.y + b.y) / 2 - sag * 2), b), 14, r, 4), null, C.cream); }
  bunting(k, a, b, sag, gap = 0.62) { this.rope(k, a, b, sag); const n = Math.floor(a.distanceTo(b) / gap), w = Math.atan2(-(b.z - a.z), b.x - a.x); for (let i = 1; i < n; i++) { const t = i / n; this.pennL.push([lerp(a.x, b.x, t), lerp(a.y, b.y, t) - sag * 4 * t * (1 - t), lerp(a.z, b.z, t), w, i, this.cur]); } }
  string(k, a, b, sag, gap = 0.75, r = 0.09) { this.rope(k, a, b, sag, 0.02); const n = Math.floor(a.distanceTo(b) / gap); for (let i = 1; i < n; i++) { const t = i / n; k.add('glow', G.ball(r, 6, 4), mx(lerp(a.x, b.x, t), lerp(a.y, b.y, t) - sag * 4 * t * (1 - t) - 0.08, lerp(a.z, b.z, t)), C.bulb); } }
  flag(x, y, z, s, c) { this.flagsL.push([x, y, z, s, c, this.cur]); }

  // ───────── 花圃、樹籬 ─────────
  flowerbed(k, x, z, rx, rz, ry, c, n = 26) { this.block.push([x, z, Math.max(rx, rz)]); const near = k === this.near; if (near) k = this.detK; k.at(mx(x, 0, z, 0, ry), q => { q.add('gloss', G.lathe([[1.0, 0], [1.03, 0.1], [1.0, 0.2], [0.9, 0.2]], 20), mx(0, 0, 0, 0, 0, 0, rx, 1.2, rz), C.cream); q.add('leaf', G.lathe([[0.94, 0.12], [0.8, 0.26], [0.001, 0.36]], 14), mx(0, 0, 0, 0, 0, 0, rx, 1.2, rz), '#4cab4c', { top: '#79cc55' }); for (let i = 0; i < n; i++) { const a = i * 2.39996, R = Math.sqrt((i + 0.5) / n) * 0.84, X = Math.cos(a) * R, Z = Math.sin(a) * R, y = 0.42 * (1 - R * R * 0.55), col = c[Math.floor(R * 0.999 / 0.84 * c.length)]; q.add('gloss', new T.SphereGeometry(0.21, 6, 2, 0, TAU, 0, PI * 0.62), mx(X * rx, y + 0.08, Z * rz, 0, i, 0, 1, 0.6, 1), col, { j: 0.05 }); if (near) q.add('gloss', G.ball(0.08, 5, 2), mx(X * rx, y + 0.18, Z * rz), col === LEMON ? ORANGE : '#fff3b0'); } }); }
  hedge(k, x, z, w, ry = 0, s = 1) { if (k === this.near) k = this.detK; const n = Math.max(2, Math.round(w / (0.85 * s))); k.at(mx(x, 0, z, 0, ry), q => { for (let i = 0; i < n; i++) q.add('leaf', G.ball(0.56 * s, 9, 6), mx((i - (n - 1) / 2) * (w / n), 0.42 * s, 0, 0, i, 0, 1, 0.95 + 0.12 * (i % 2), 1), '#37994f', { top: '#83cf58', j: 0.05 }); }); }
  beds(near, far, nor) {
    for (const s of [-1, 1]) { this.flowerbed(near, s * 3.95, -11.9, 0.95, 0.75, 0, [LEMON, PINK, CREAM], 20); this.flowerbed(near, s * 3.7, -15.6, 1.3, 0.8, s * -0.3, [CREAM, s > 0 ? GRAPE : RED, PINK], 28);
      this.flowerbed(near, s * 11.4, -15.7, 1.15, 0.72, 0, [LEMON, s > 0 ? PINK : GRAPE, CREAM], 24); this.flowerbed(near, s * 18.4, -7.8, 1.1, 1.3, 0, [CREAM, PINK, LEMON], 28); this.flowerbed(near, s * 17.2, 0.2, 0.9, 1.2, 0, [LEMON, RED, CREAM], 24);
      this.hedge(near, s * 9.5, -19, 8.5, 0, 0.9); this.hedge(near, s * 17.6, -19, 5.5, 0, 0.9); this.hedge(near, s * 18.2, -14.9, 3.4, s * 0.75, 0.9); this.flowerbed(near, s * 13.6, -20.6, 3.2, 0.9, 0, [PINK, LEMON, CREAM], 46); this.flowerbed(near, s * 7.2, -21, 1.4, 0.8, 0, [GRAPE, CREAM, SKY], 26);
      this.flowerbed(far, s * 7.5, 16, 3, 1.1, s * 0.15, [LEMON, PINK, CREAM], 44); this.flowerbed(far, s * 16.5, 14.5, 1.6, 1.6, 0, [CREAM, RED, LEMON], 36); this.hedge(far, s * 8, 21.5, 9, 0, 0.8); this.flowerbed(far, s * 25, -21, 2, 1, 0, [PINK, CREAM, GRAPE], 30); this.flowerbed(nor, s * 9, -35, 1.6, 2.6, 0, [RED, LEMON, CREAM], 36); this.flowerbed(nor, s * 8.6, -48, 1.6, 2.6, 0, [GRAPE, PINK, CREAM], 30); }
    // 長椅
    for (const [x, z, a] of [[-5.9, -11.2, 0.35], [5.9, -11.2, -0.35], [-18.6, -3, 1.4], [18.6, -3, -1.4]]) { this.cur = ++this.oid; near.at(mx(x, 0, z, 0, a), q => { for (let i = 0; i < 3; i++) { q.add('matte', G.box(1.5, 0.09, 0.17, 0.04), mx(0, 0.46, -0.2 + i * 0.2), C.wood2); if (i < 2) q.add('matte', G.box(1.5, 0.17, 0.09, 0.04), mx(0, 0.68 + i * 0.22, -0.32), C.wood2); } for (const s of [-1, 1]) q.add('gloss', G.box(0.1, 0.9, 0.62, 0.05), mx(s * 0.62, 0.42, -0.06), '#3f8fe0'); }); this.cur = 0; }
  }

  // ───────── 大帳篷 ─────────
  tent(k, x, z, R, h, cols, o = {}) { // R 半徑、h 總高
    const n = o.n || 16, wall = h * (o.wall || 0.36); this.block.push([x, z, R + 0.6]); this.blob(x, z, R * 1.3, 0.38);
    k.at(mx(x, 0, z, 0, o.ry || 0), q => {
      parasol(q, 'cloth', [[R * 0.94, 0], [R * 0.92, wall]], n, cols, null); const prof = []; const np = R > 5 ? 9 : 6; for (let i = 0; i <= np; i++) { const t = i / np; prof.push([R * 1.05 * (1 - t) ** 1.25 + 0.05, wall + (h - wall) * (0.55 * t + 0.45 * t * t)]); } parasol(q, 'cloth', prof, n, cols, null, { scal: R * 0.13, sub: 2 });
      q.add('lit', G.tor(R * 1.05, R * 0.02 + 0.03, 5, 28), mx(0, wall, 0, PI / 2), CREAM); q.add('gloss', G.ball(R * 0.05 + 0.12, 12, 10), mx(0, h + 0.1, 0), LEMON); q.add('gloss', G.cyl(0.05, 0.05, h * 0.16, 8), mx(0, h + h * 0.08, 0), CREAM);
      if (o.door) { q.add('win', G.box(R * 0.42, wall * 0.86, 0.3, 0.12), mx(0, wall * 0.43, R * 0.9), '#5a3a6a'); for (const s of [-1, 1]) q.add('cloth', G.cone(R * 0.15, wall * 0.95, 12), mx(s * R * 0.24, wall * 0.46, R * 0.96, 0, 0, 0, 1, 1, 0.5), LEMON); }
      const nb = Math.min(36, Math.round(R * 5)); for (let i = 0; i < nb; i++) { const a = (i * TAU) / nb; q.add('glow', G.ball(0.07 + R * 0.007, 6, 4), mx(Math.sin(a) * R * 1.08, wall + 0.05, Math.cos(a) * R * 1.08), C.bulb); } if (o.ribs) for (let i = 0; i < 8; i++) for (let j = 1; j < 6; j++) { const a = (i * TAU) / 8, [rr, y] = prof[j + 1]; q.add('glow', G.ball(0.1, 6, 4), mx(Math.sin(a) * rr, y + 0.1, Math.cos(a) * rr), C.bulb); }
    }); this.flag(x, h + h * 0.13, z, Math.max(0.9, R * 0.24), o.flag || RED);
  }
  bigTop(k) { const [x, z] = AT.tent; this.tent(k, x, z, 6.8, 9.6, [RED, CREAM], { n: 20, door: true, ribs: true, ry: 0.55, flag: LEMON }); for (const s of [-1, 1]) { this.tent(k, x + s * 8.3 + 1, z + (s < 0 ? 3 : -4.5), 2.4, 4.8, [SKY, CREAM], { n: 12, flag: PINK }); } }
  village(k) { // 填滿空拍畫面的小帳篷和攤位
    for (const [x, z, R, h, c, fl] of [[-30, -13, 2.7, 5.4, MINT, RED], [-36, -17, 2.2, 4.6, PINK, LEMON], [30, -26.5, 2.4, 5, ORANGE, SKY], [44, -16, 2.8, 5.6, MINT, PINK], [48, -28, 3.4, 6.6, RED, LEMON], [36, -40, 2.8, 5.8, GRAPE, LEMON], [13, -46, 2.3, 4.8, LEMON, RED], [14, -56, 2.8, 5.6, PINK, SKY], [55, -4, 3, 6, SKY, RED], [-44, -30, 3.2, 6.4, GRAPE, LEMON], [30, -58, 3, 6.2, SKY, RED], [58, -46, 3.6, 7, ORANGE, SKY], [40, 1.5, 2.3, 4.6, PINK, LEMON]]) this.tent(z + R * 1.1 < -22.5 ? this.norK : k, x, z, R, h, [c, CREAM], { n: 12, flag: fl });
    for (const [x, z, a, c, b] of [[11.6, -26.5 - 4, 0, LEMON, '#ffe39a'], [-10.4, -30.5, 0.2, MINT, '#8be6cd'], [27.5, -11.5, 0.1, RED, '#ff8d8d'], [44, -7, 0.1, ORANGE, '#ffb35e'], [23, -23.5, 0, GRAPE, '#a98cff'], [-26, -9.5, 0, PINK, '#ff9cc4'], [32, -3, PI, SKY, '#7accff'], [49, -3, PI, PINK, '#ff9cc4']]) { this.stall(z < -26 ? this.norK : k, x, z, a, { c, base: b }); this.bunch(x + 2.4, 1.6, z + 0.6, 5, 1.1); }
  }

  // ───────── 螺旋溜滑梯塔 ─────────
  helter(k) {
    const [x, z] = AT.helter, H = 11; this.block.push([x, z, 4]); this.blob(x, z, 5, 0.4);
    k.at(mx(x, 0, z), q => {
      q.add('gloss', G.cyl(3.4, 3.5, 0.3, 40), mx(0, 0.15, 0), CREAM); for (let i = 0; i < 10; i++) { const y0 = 0.3 + i * 0.82, r = t => lerp(2.1, 1.15, t / 10); q.add('lit', G.lathe([[r(i), y0], [r(i + 1), y0 + 0.82]], 28), null, i % 2 ? CREAM : SKY); }
      q.add('lit', G.cyl(1.7, 1.4, 0.3, 28), mx(0, 8.6, 0), RED); for (let i = 0; i < 8; i++) q.add('gloss', G.cyl(0.07, 0.07, 1.3, 8), mx(Math.sin(i * PI / 4) * 1.35, 9.3, Math.cos(i * PI / 4) * 1.35), CREAM); q.add('win', G.cyl(0.8, 0.8, 1.2, 16), mx(0, 9.3, 0), '#ffe39a'); parasol(q, 'cloth', [[1.95, 9.9], [1.1, 10.6], [0.4, 11.4], [0.04, 12.2]], 12, [RED, CREAM], null, { scal: 0.34 });
      const v = [], ix = [], N = 110, turns = 2.6; for (let i = 0; i <= N; i++) { const t = i / N, a = t * turns * TAU + 0.4, y = lerp(8.4, 0.5, t), r = lerp(1.25, 2.25, t); for (const [dr, dy] of [[0, 0.42], [0.06, 0.06], [0.55, -0.02], [1.02, 0.1], [1.08, 0.46], [1.18, 0.44], [1.14, -0.05], [0.55, -0.2], [-0.05, -0.1]]) v.push(Math.sin(a) * (r + dr), y + dy, Math.cos(a) * (r + dr)); } const m = 9; for (let i = 0; i < N; i++) for (let j = 0; j < m - 1; j++) { const a = i * m + j, b = a + m; ix.push(a, b, a + 1, a + 1, b, b + 1); }
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(v, 3)); g.setIndex(ix); g.computeVertexNormals(); q.add('cloth', g, null, LEMON); for (let i = 0; i < 52; i++) { const t = i / 52, a = t * turns * TAU + 0.4, r = lerp(1.25, 2.25, t) + 1.13; q.add('glow', G.ball(0.085, 6, 4), mx(Math.sin(a) * r, lerp(8.4, 0.5, t) + 0.5, Math.cos(a) * r), C.bulb); }
    }); this.flag(x, 12.4, z, 1.6, GRAPE);
  }

  // ───────── 城堡 ─────────
  castle(k) {
    const [x, z] = AT.castle, W = '#fbe9d2', W2 = '#f6d3cf', R1 = '#5a8fe8', R2 = '#ff7eb6', R3 = '#8f6bff'; this.block.push([x, z, 13]); this.blob(x, z, 15, 0.4);
    k.at(mx(x, 0, z, 0, -0.12, 0, 1.02), q => {
      const tower = (X, Z, r, h, c, rc, seg = 16) => { q.add('lit', G.cyl(r, r * 1.08, h, seg), mx(X, h / 2, Z), c, { ao: 0.12 }); q.add('lit', G.cyl(r * 1.22, r * 1.05, r * 0.5, seg), mx(X, h + r * 0.1, Z), c); for (let i = 0; i < 8; i++) q.add('lit', new T.BoxGeometry(r * 0.42, r * 0.4, r * 0.3), mx(X + Math.sin(i * PI / 4) * r * 1.08, h + r * 0.5, Z + Math.cos(i * PI / 4) * r * 1.08, 0, i * PI / 4), c); const H = r * 3; q.add('lit', G.lathe([[r * 1.12, 0], [r * 0.7, H * 0.32], [r * 0.3, H * 0.68], [0.03, H]], seg), mx(X, h + r * 0.35, Z), rc); q.add('gloss', G.ball(r * 0.14, 10, 8), mx(X, h + r * 0.35 + H, Z), LEMON); for (let i = 0; i < 2; i++) q.add('win', G.cap(r * 0.17, r * 0.42, 3, 10), mx(X, h * (0.55 + i * 0.27), Z + r * 1.0, 0, 0, 0, 1, 1, 0.5), '#4f6fa8'); if (X) this.flag(x + X, h + r * 0.4 + H, z + Z, r * 0.9, rc === R1 ? RED : LEMON); for (let i = 0; i < 8; i++) q.add('glow', G.ball(0.13, 6, 4), mx(X + Math.sin(i * PI / 4) * r * 1.27, h + r * 0.3, Z + Math.cos(i * PI / 4) * r * 1.27), C.bulb); };
      const wall = (X, Z, w, h, d) => { q.add('lit', G.box(w, h, d, 0.12), mx(X, h / 2, Z), W, { ao: 0.12 }); const n = Math.round(w / 1.3); for (let i = 0; i < n; i++) q.add('lit', new T.BoxGeometry(0.72, 0.7, d + 0.2), mx(X + (i - (n - 1) / 2) * (w / n), h + 0.25, Z), W2); };
      wall(-5.6, 3, 6.5, 5, 1.4); wall(5.6, 3, 6.5, 5, 1.4); q.add('lit', G.box(5.6, 8, 3, 0.2), mx(0, 4, 3), W2, { ao: 0.12 }); q.add('win', G.cap(1.25, 1.6, 4, 16), mx(0, 1.6, 4.35, 0, 0, 0, 1, 1, 0.3), '#7a4f3a'); q.add('lit', G.tor(1.55, 0.22, 8, 24, PI), mx(0, 2.4, 4.5), R2); for (const s of [-1, 1]) q.add('lit', G.cyl(0.22, 0.22, 2.4, 10), mx(s * 1.55, 1.2, 4.5), R2);
      q.add('lit', G.box(8, 11, 6, 0.3), mx(0, 5.5, -1.5), W, { ao: 0.1 }); tower(-9, 3, 1.7, 7.4, W2, R1); tower(9, 3, 1.7, 7.4, W2, R1); tower(-3.6, 3.4, 1.1, 9.2, W, R2, 16); tower(3.6, 3.4, 1.1, 9.2, W, R2, 16); tower(-5.4, -3, 1.6, 12, W, R3); tower(5.4, -3.4, 1.5, 13, W, R1); tower(0, -1.5, 2.05, 12.7, W2, R2, 24); tower(1.9, 1.9, 0.9, 13, W, R3, 14);
    });
  }

  // ───────── 雲霄飛車 ─────────
  coaster(k) {
    // [x, y, z, 上方向 x, y, z]：中間有一個大圈
    const D = [[-4, 1.8, -47], [-14, 2.1, -46], [-23, 6.4, -46.5], [-30, 12.4, -48.5], [-35, 14, -53, 0.25, 1, 0], [-37, 8.5, -59.5, 0.5, 1, 0], [-33.5, 2.8, -63.4, 0.3, 1, 0], [-28, 2.3, -63.9], ...[1, 2, 3, 4, 5, 6, 7].map(i => { const a = (i * PI) / 4; return [-28 + Math.sin(a) * 4.5, 6.8 - Math.cos(a) * 4.5, -63.9 - i * 0.25, -Math.sin(a), Math.cos(a), 0]; }), [-28, 2.3, -65.9], [-20, 3, -66.3], [-12, 8.6, -65.5], [-4, 3.4, -62, 0, 1, -0.3], [1.5, 5.6, -55.5, -0.5, 1, 0], [2, 2.6, -49.5, -0.5, 1, 0]];
    const cv = new T.CatmullRomCurve3(D.map(d => V3(d[0], d[1], d[2])), true, 'centripetal'), N = 420, F = (this.coF = { p: [], q: [], n: N, L: cv.getLength() }), M = new T.Matrix4(), X = V3(), U = V3(), Tn = V3(), Y = V3(), nD = D.length;
    for (let i = 0; i < N; i++) { const u = i / N, t = cv.getUtoTmapping(u), s = t * nD, j = Math.floor(s) % nD, w = s - Math.floor(s), e = w * w * (3 - 2 * w), a = D[j], b = D[(j + 1) % nD]; cv.getPoint(t, Y); cv.getTangent(t, Tn); U.set(lerp(a[3] || 0, b[3] || 0, e), lerp(a[4] ?? 1, b[4] ?? 1, e), lerp(a[5] || 0, b[5] || 0, e)); X.crossVectors(U, Tn).normalize(); U.crossVectors(Tn, X).normalize(); M.makeBasis(X, U, Tn); F.p.push(Y.clone()); F.q.push(new T.Quaternion().setFromRotationMatrix(M)); }
    const off = (i, x, y) => V3(x, y, 0).applyQuaternion(F.q[i % N]).add(F.p[i % N]), line = (x, y, r, c, m = 'lit', seg = 5) => k.add(m, new T.TubeGeometry(new T.CatmullRomCurve3(Array.from({ length: N / 3 }, (_, i) => off(i * 3, x, y)), true), 190, r, seg, true), null, c); line(-0.62, 0, 0.14, RED, 'lit', 4); line(0.62, 0, 0.14, RED, 'lit', 4); line(0, -0.55, 0.22, CREAM, 'lit', 5);
    for (let i = 0; i < N; i += 5) { M.compose(off(i, 0, -0.22), F.q[i], ONE); k.add('lit', new T.BoxGeometry(1.35, 0.14, 0.24), M.clone(), CREAM); }
    for (let i = 0; i < N; i += 11) { const p = off(i, 0, -0.6); if (i % N > 0.44 * N && p.y > 3 && V3(0, 1, 0).applyQuaternion(F.q[i]).y < 0.75) continue; if (p.y < 0.6) continue; const h = p.y; for (const s of h > 5 ? [-1, 1] : [0]) { const a = off(i, s * 0.4, -0.55), b = V3(a.x + s * h * 0.1, 0, a.z), d = a.clone().sub(b), len = d.length(); M.compose(b.clone().addScaledVector(d, 0.5), TQ.setFromUnitVectors(UP, d.normalize()).clone(), ONE); k.add('matte', G.cyl(0.13, 0.15, len, 5), M.clone(), '#fff0d2'); } if (h > 6) k.add('matte', G.cyl(0.08, 0.08, h * 0.12 + 0.9, 6), mx(p.x, h * 0.5, p.z, 0, 0, PI / 2), '#fff0d2'); if (h > 2) this.block.push([p.x, p.z, 1.4]); }
    for (let i = 0; i < N; i += 4) for (const s of [-1, 1]) if ((i / 4 + (s > 0)) % 2) { const p = off(i, s * 0.62, 0.2); k.add('glow', G.ball(0.1, 6, 4), mx(p.x, p.y, p.z), C.bulb); }
    this.tentStation(k);
    const w = new Kit(6); w.add('w', G.box(1.25, 0.62, 1.7, 0.2), mx(0, 0.5, 0), '#ffffff'); w.add('w', G.ball(0.55, 14, 8), mx(0, 0.5, 0.75, 0, 0, 0, 1.1, 0.6, 0.8), '#ffffff'); w.add('w', G.box(1.3, 0.12, 1.75, 0.05), mx(0, 0.76, 0), '#fff0d0'); for (const s of [-1, 1]) w.add('w', G.ball(0.3, 10, 8), mx(s * 0.3, 1.08, -0.1), s > 0 ? '#ffe0b0' : '#fff6e6'); const im = (this.car = new T.InstancedMesh(w.build({ w: DUMMY }).children[0].geometry, this.M.lit, 6)); [LEMON, SKY, PINK, MINT, ORANGE, GRAPE].forEach((c, i) => im.setColorAt(i, new T.Color(c))); im.frustumCulled = false; this.northG.add(im); this.coS = 0.18 * F.L; this.coV = 6;
  }
  tentStation(k) { k.at(mx(-9, 0, -46.6), q => { q.add('gloss', G.box(9, 1.2, 4.4, 0.15), mx(0, 0.5, 0), '#ffd9b8'); const prof = []; for (let i = 0; i <= 10; i++) { const t = i / 5 - 1; prof.push([t * 2.9, 5 + 1.3 * (1 - t * t)]); } for (let i = 0; i < 10; i++) { q.add('cloth', strip(1.02, prof), mx((i - 4.5) * 1.02, 0, 0), i % 2 ? CREAM : MINT); q.add('cloth', scallop(0.51), mx((i - 4.5) * 1.02, 5.07, 2.89), i % 2 ? CREAM : MINT); } for (const s of [-1, 0, 1]) for (const e of [-1, 1]) q.add('gloss', G.cyl(0.14, 0.14, 5, 10), mx(s * 4.6, 2.5, e * 2.5), CREAM); }); this.block.push([-9, -46.6, 5]); this.blob(-9, -46.6, 6, 0.35); }
  moveCoaster(dt) {
    const F = this.coF, n = F.n; let u = ((this.coS / F.L) * n) % n; const y = F.p[Math.floor(u)].y, ti = Math.floor(u); const v = ti < n * 0.24 ? 5.5 : Math.sqrt(Math.max(25, 30 + 14 * (14 - y))); this.coV = damp(this.coV, v, 3, dt); this.coS = (this.coS + this.coV * dt) % F.L;
    for (let i = 0; i < 6; i++) { u = ((((this.coS - i * 2.05) % F.L) + F.L) % F.L) / F.L * n; const a = Math.floor(u) % n, b = (a + 1) % n, k = u - Math.floor(u); TP.lerpVectors(F.p[a], F.p[b], k); TQ.copy(F.q[a]).slerp(F.q[b], k); TM.compose(TP, TQ, ONE); this.car.setMatrixAt(i, TM); } this.car.instanceMatrix.needsUpdate = true;
  }

  // ───────── 摩天輪 ─────────
  wheel(k) {
    const [x, z] = AT.wheel, R = 9.8, H = 11.9, n = 12; this.block.push([x, z, 9]); this.blob(x, z, 9, 0.35);
    k.at(mx(x, 0, z), q => { q.add('gloss', G.box(17, 0.7, 7, 0.3), mx(0, 0.3, 0), '#8fd8f2'); q.add('gloss', G.box(15, 0.5, 5.4, 0.2), mx(0, 0.8, 0), CREAM); for (const s of [-1, 1]) for (const e of [-1, 1]) { const a = V3(s * 6, 0.8, e * 2.1), b = V3(s * 0.4, H, e * 1.7), d = b.clone().sub(a), m = new T.Matrix4().compose(a.clone().addScaledVector(d, 0.5), new T.Quaternion().setFromUnitVectors(UP, d.clone().normalize()), ONE); q.add('lit', G.cyl(0.34, 0.5, d.length(), 12), m, PINK); for (let i = 1; i < 12; i++) { const p = a.clone().addScaledVector(d, i / 12); q.add('glow', G.ball(0.13, 6, 4), mx(p.x, p.y, p.z + e * 0.5), C.bulb); } } });
    const g = (this.whG = new T.Group()), w = new Kit(8); for (const e of [-1, 1]) { w.add('neon', G.tor(R, 0.2, 6, 60), mx(0, 0, e * 1.05), SKY); w.add('neon', G.tor(R * 0.62, 0.13, 5, 44), mx(0, 0, e * 1.05), PINK); for (let i = 0; i < n; i++) { const a = (i * TAU) / n; w.add('lit', G.cyl(0.1, 0.14, R, 5), mx(Math.cos(a) * R / 2, Math.sin(a) * R / 2, e * 1.05, 0, 0, a - PI / 2), CREAM); const b = a + PI / n; w.add('lit', G.cyl(0.07, 0.07, R * 0.45, 4), mx(Math.cos(b) * R * 0.8, Math.sin(b) * R * 0.8, e * 1.05, 0, 0, b - PI / 2 + 0.4), CREAM); } for (let i = 0; i < 48; i++) { const a = (i * TAU) / 48; w.add('glow', G.ball(0.19, 5, 3), mx(Math.cos(a) * R, Math.sin(a) * R, e * 1.32), i % 2 ? C.bulb : '#ffb0d8'); } for (let i = 0; i < n; i++) for (let j = 1; j < 5; j++) { const a = (i * TAU) / n; w.add('glow', G.ball(0.13, 5, 3), mx(Math.cos(a) * R * j * 0.2, Math.sin(a) * R * j * 0.2, e * 1.25), C.bulb); } }
    for (let i = 0; i < n; i++) { const a = (i * TAU) / n; w.add('lit', G.cyl(0.13, 0.13, 2.3, 8), mx(Math.cos(a) * R, Math.sin(a) * R, 0, PI / 2), CREAM); } w.add('lit', G.cyl(1.15, 1.15, 3.7, 28), mx(0, 0, 0, PI / 2), RED); w.add('lit', G.cyl(0.75, 0.75, 4, 24), mx(0, 0, 0, PI / 2), CREAM); for (let i = 0; i < 8; i++) w.add('neon', G.ball(0.34, 10, 8), mx(Math.cos(i * PI / 4) * 1.9, Math.sin(i * PI / 4) * 1.9, 1.15), [LEMON, PINK][i % 2]); w.build(this.M, { cast: false, recv: false, parent: g }); g.position.set(x, H, z); this.northG.add(g);
    // 車廂：角度存在頂點屬性裡，著色器自己算位置，所以永遠保持水平
    const cab = c => { const q = new Kit(1); q.add('c', G.lathe([[0.4, -2.3], [0.95, -2.1], [1.08, -1.5], [1.08, -1.3]], 14), null, c); q.add('c', G.tor(1.08, 0.1, 5, 14), mx(0, -1.3, 0, PI / 2), CREAM); for (let i = 0; i < 4; i++) q.add('c', G.cyl(0.06, 0.06, 1, 6), mx(Math.cos(i * 1.57 + 0.78) * 0.95, -0.85, Math.sin(i * 1.57 + 0.78) * 0.95), CREAM); q.add('c', G.lathe([[1.22, -0.45], [0.8, -0.1], [0.05, 0.15]], 14), null, c); q.add('c', G.ball(0.3, 8, 6), mx(-0.3, -1.05, 0), '#fff6e6'); q.add('c', G.ball(0.3, 8, 6), mx(0.35, -1.05, 0), '#ffd9a0'); return q.build({ c: DUMMY }).children[0].geometry; }, L = []; for (let i = 0; i < n; i++) { const gg = cab(CANDY[[0, 2, 4, 6, 3, 1][i % 6]]); gg.setAttribute('aA', new T.BufferAttribute(new Float32Array(gg.attributes.position.count).fill((i * TAU) / n), 1)); L.push(gg); }
    const cm = new T.Mesh(strip3(T.mergeGeometries(L), EYE, x, H, z, R), toy({ roughness: 0.4, key: 'cab', u: { ...this.uL, uW: this.uW }, vsHead: 'attribute float aA; uniform float uW;', vs: `transformed.xy += vec2(cos(aA + uW), sin(aA + uW)) * ${f(R)};`, fsHead: 'uniform float uLamp;', fs: 'totalEmissiveRadiance += diffuseColor.rgb * uLamp * .8;' })); cm.position.set(x, H, z); cm.geometry.boundingSphere = new T.Sphere(V3(), R + 4); this.northG.add(cm);
  }

  // ───────── 天鵝船池塘 ─────────
  pond(k) {
    const [x, z] = AT.pond; this.block.push([x, z, 5.6]); k.at(mx(x, 0, z), q => { q.add('gloss', G.tor(1, 0.09, 8, 48), mx(0, 0.05, 0, PI / 2, 0, 0, 5.4, 4.1, 3), C.cream); q.add('water', flat(new T.CircleGeometry(1, 48), 0.09), mx(0, 0, 0, 0, 0, 0, 5.3, 1, 4), '#4fc0ea'); for (let i = 0; i < 5; i++) q.add('leaf', flat(new T.CircleGeometry(0.42, 14, 0.4, 5.5), 0.12), mx(Math.cos(i * 1.4) * 4.3, 0, Math.sin(i * 1.4) * 3.1, 0, i), '#6cc65a'); });
    const g = (this.swanG = new T.Group()), w = new Kit(4); for (let i = 0; i < 3; i++) { const a = (i * TAU) / 3; w.at(mx(Math.cos(a) * 2.9, 0, Math.sin(a) * 2, 0, -a, 0, 1), q => { const c = ['#fff6e6', '#ffc4d6', '#fff6e6'][i]; q.add('gloss', G.ball(0.8, 20, 12), mx(0, 0.35, 0, 0, 0, 0, 0.8, 0.55, 1.15), c); q.add('gloss', G.cap(0.15, 0.7, 4, 10), mx(0, 0.95, 0.72, -0.15), c); q.add('gloss', G.ball(0.26, 14, 10), mx(0, 1.42, 0.82), c); q.add('gloss', G.cone(0.1, 0.32, 8), mx(0, 1.38, 1.12, PI / 2), ORANGE); push(q, 'matte', this.petLo[PETS[i * 2]], mx(0, 0.45, -0.15, 0, 0, 0, 0.75)); }); } w.build(this.M, { cast: false, parent: g }); g.position.set(x, 0.05, z); this.g.add(g);
  }

  // ───────── 樹 ─────────
  tree(k, x, z, s, kind) {
    const r = this.r, [A, B, C2, D2] = k === this.near ? [18, 12, 14, 10] : z > -42 && s > 1.3 ? [13, 9, 9, 6] : [10, 7, 7, 5]; this.blob(x, z, 1.7 * s, 0.4); k.at(mx(x, 0, z, 0, r() * 6, 0, s), q => { const [a, b] = [['#3da653', '#97d95f'], ['#2f9a63', '#7fd07a'], ['#5bb548', '#bfe36a'], ['#ff9cc4', '#ffd0e2']][kind]; q.add('matte', G.lathe([[0.3, 0], [0.19, 0.4], [0.17, 1.5]], k === this.near ? 9 : 5), null, C.trunk);
      if (kind === 1) for (let i = 0; i < 3; i++) q.add('leaf', G.lathe([[0.55, 0.12], [1.32, 0], [1.38, 0.14], [0.75, 0.75], [0.001, 1.45]].map(p => [p[0] * (1 - i * 0.22), p[1]]).slice(1), k === this.near ? 14 : 9), mx(0, 1.05 + i * 0.95, 0), a, { top: b }); else { q.add('leaf', G.ball(1.35, A, B), mx(0, 2.5, 0, 0, 0, 0, 1, 0.95, 1), a, { top: b, j: 0.04 }); const cut = (R, X, Y, Z) => bury(G.ball(R, C2, D2), (x, y, z) => (x + X) ** 2 + ((y + Y - 2.5) / 0.95) ** 2 + (z + Z) ** 2 < 1.35 * 1.35 * 0.84); q.add('leaf', cut(0.85, 0.8, 2.05, 0.35), mx(0.8, 2.05, 0.35), a, { top: b, j: 0.04 }); q.add('leaf', cut(0.8, -0.62, 2.95, -0.25), mx(-0.62, 2.95, -0.25), a, { top: b, j: 0.04 }); if (kind === 0 && z > -42) for (let i = 0; i < 5; i++) { const t = i * 2.4; q.add('gloss', G.ball(0.15, 5, 4), mx(Math.cos(t) * 1.15, 2.5 + Math.sin(i * 1.9) * 0.6, Math.sin(t) * 1.15), i % 2 ? RED : ORANGE); } } });
  }
  trees(near, far, nor) {
    const r = this.r, put = []; const ok = (x, z, R) => pathD(x, z) > R + 0.3 && !this.block.some(b => Math.hypot(x - b[0], z - b[1]) < b[2] + R) && !put.some(p => Math.hypot(x - p[0], z - p[1]) < p[2] + R) && !(Math.abs(Math.abs(x) - RAIL.hx) < 1.2 + R && z > -19 && z < 21) && !(Math.abs(z + 17.2) < 1.2 + R && Math.abs(x) < 22) && !(Math.abs(z - 19.5) < 1.2 + R && Math.abs(x) < 22) && !(Math.abs(x) < 13.5 && z > -26.5 && z < -21.5);
    for (const [x, z, s, kd] of [[-18.2, -5.1, 1.25, 3], [18.4, -5.0, 1.25, 0], [-18.7, 1.8, 1.3, 2], [18.6, 2, 1.3, 3], [-18.6, -11.4, 1.1, 0], [18.7, -11.3, 1.1, 2]]) { this.tree(near, x, z, s, kd); put.push([x, z, 1.6]); }
    const N = this.low ? 80 : 135; let c = 0; for (let i = 0; i < 6000 && c < N; i++) { const a = r() * TAU, R = 20 + Math.sqrt(r()) * 78, x = Math.sin(a) * R, z = Math.cos(a) * R - 26, s = 1.05 + r() * 0.75; if (z > 9 && Math.abs(x) < 19) continue; if (Math.hypot(x + 20, z - 32) < 15) continue; if (!ok(x, z, 1.35 * s)) continue; put.push([x, z, 1.35 * s]); this.tree(z < -25 ? nor : Math.abs(x) < 25 && z > -23 && z < 10 ? this.detK : far, x, z, s, [0, 1, 2, 1, 0, 3][Math.floor(r() * 6)]); c++; }
    for (let i = 0; i < 60; i++) { const a = r() * TAU, R = 24 + r() * 50, x = Math.sin(a) * R, z = Math.cos(a) * R - 18; if (ok(x, z, 0.6) && z < 26) { this.cur = ++this.oid; (z < -24 ? nor : Math.abs(x) < 25 && z < 10 ? this.detK : far).add('leaf', G.ball(0.7, 8, 5), mx(x, 0.4, z, 0, 0, 0, 1.2, 0.8, 1), '#37994f', { top: '#8bd45c' }); this.cur = 0; put.push([x, z, 0.8]); } }
  }
  hills(k) { // 遠方一圈丘陵，把地平線藏起來
    for (let i = 0; i < 22; i++) { const a = (i / 22) * TAU + this.r() * 0.1, R = 128 + (i % 3) * 16, w = 30 + this.r() * 18, h = 8 + this.r() * 8 + (i % 3) * 3; k.add('far', G.ball(1, 18, 8), mx(Math.sin(a) * R, -2, Math.cos(a) * R - 15, 0, -a, 0, w, h, 22), ['#6fbf6a', '#7fc98a', '#8ccfa8'][i % 3], { top: ['#a5dd7c', '#b0e09c', '#b9e6c0'][i % 3] }); }
    for (let i = 0; i < 70; i++) { const a = this.r() * TAU, R = 104 + this.r() * 12; k.add('leaf', G.ball(1, 7, 4), mx(Math.sin(a) * R, 1.6, Math.cos(a) * R - 18, 0, 0, 0, 2.6 + this.r() * 1.6, 2.6 + this.r() * 1.6, 2.4), '#4fae62', { top: '#9fdc74' }); }
  }

  // ───────── 天上：熱氣球、雲 ─────────
  air() {
    this.hot = []; const D = [[-41, 20.5, -88, 0.95, RED, CREAM, 0], [21, 16, -70, 0.9, LEMON, ORANGE, 2], [-13, 24, -88, 0.9, GRAPE, PINK, 4], [58, 20, -66, 1, MINT, CREAM, 1], [-10, 20, -64, 0.7, SKY, CREAM, 3]];
    for (const [x, y, z, s, a, b, ph] of D) { const k = new Kit(1), g = new T.Group(); const prof = []; for (let i = 0; i <= 10; i++) { const t = i / 10, an = -1.15 + t * (1.15 + PI / 2); prof.push([Math.max(0.02, Math.cos(an) * 3.1 * (an < 0 ? 1 - 0.18 * (an / 1.15) ** 2 : 1)), Math.sin(an) * (an < 0 ? 4 : 3) + 0.4]); } for (let i = 0; i < 12; i++) k.add('cloth', sector(prof, 12, i, 2), null, i % 2 ? b : a); k.add('gloss', G.tor(1.15, 0.13, 6, 24), mx(0, -3.2, 0, PI / 2), CREAM); for (let i = 0; i < 4; i++) k.add('matte', G.cyl(0.04, 0.04, 1.3, 5), mx(Math.cos(i * 1.57 + 0.78) * 0.7, -3.8, Math.sin(i * 1.57 + 0.78) * 0.7), CREAM); k.add('matte', G.box(1.35, 1, 1.35, 0.2), mx(0, -4.8, 0), C.wood); k.add('matte', G.box(1.5, 0.2, 1.5, 0.08), mx(0, -4.3, 0), C.wood2); k.add('glow', G.ball(0.22, 6, 4), mx(0, -3.5, 0), '#ffc070'); k.build(this.M, { cast: false, recv: false, parent: g }); g.position.set(x, y, z); g.scale.setScalar(s); g.userData = { x, y, z, ph }; this.northG.add(g); this.hot.push(g); }
    const cm = (this.cloudM = toy({ roughness: 1, key: 'cloud', rim: 0.5, emissive: '#ffffff', emissiveIntensity: 0.34, fog: false })), k = new Kit(77), r = rng32(12); this.M.cloud = cm;
    for (let i = 0; i < 11; i++) { const a = (i / 11) * TAU + r() * 0.25, R = 165 + r() * 30, y = 24 + r() * 26, S = 0.8 + r() * 0.7; k.at(mx(Math.sin(a) * R, y, Math.cos(a) * R, 0, a + PI, 0, S), q => { const n = 5; for (let j = 0; j < n; j++) { const t = (j / (n - 1)) * 2 - 1; q.add('cloud', G.ball(1, 12, 7), mx(t * 11, (1 - t * t) * 3, (r() - 0.5) * 3, 0, 0, 0, 6 - Math.abs(t) * 2.6 + r(), 4.6 - Math.abs(t) * 2 + r(), 4), '#ffffff'); } }); }
    this.cloudG = new T.Group(); k.build(this.M, { cast: false, recv: false, parent: this.cloudG }); stripAll(this.cloudG, EYE_R); this.northG.add(this.cloudG);
  }

  // ───────── 樂園大門 ─────────
  gate() {
    const g = (this.gateG = new T.Group()), k = new Kit(6); this.gateSign = new T.Group(); this.gateSign.position.set(...GATE.sign); g.add(this.gateSign); // 立體字可以直接加進 park.gateSign
    for (const s of [-1, 1]) k.at(mx(s * 6.75, 0, 0), q => {
      q.add('lit', G.lathe([[1.2, 0], [1.22, 0.3], [1.05, 0.55], [0.92, 0.62]], 28), null, '#5a8fe8'); for (let i = 0; i < 12; i++) q.add('lit', sector([[0.86, 0.5], [0.8, 5.1]], 12, i, 3), null, i % 2 ? CREAM : PINK); q.add('lit', G.tor(0.88, 0.1, 8, 28), mx(0, 3.9, 0, PI / 2), LEMON); q.add('lit', G.lathe([[0.82, 5], [1.1, 5.25], [1.12, 5.45], [0.9, 5.5]], 28), null, '#5a8fe8'); parasol(q, 'cloth', [[1.28, 5.42], [0.8, 5.95], [0.32, 6.6], [0.03, 7.2]], 12, ['#5a8fe8', '#78a8f5'], null); q.add('gloss', G.ball(0.17, 14, 10), mx(0, 7.22, 0), LEMON);
      for (let i = 0; i < 12; i++) q.add('glow', G.ball(0.085, 6, 4), mx(Math.sin(i * TAU / 12) * 1.2, 5.36, Math.cos(i * TAU / 12) * 1.2), C.bulb); for (let i = 0; i < 7; i++) q.add('glow', G.ball(0.08, 6, 4), mx(0, 1 + i * 0.42, 0.9 - i * 0.004), C.bulb);
      for (const e of [0.7, 0]) { const X = s * (1.75 + (0.7 - e) * 2.2); q.add('gloss', G.lathe([[0.42, 0], [0.6, 0.6], [0.66, 0.66], [0.6, 0.72], [0.001, 0.66]], 20), mx(X, 0, 0.5), e ? '#ffb35e' : MINT); q.add('leaf', G.ball(0.62, 14, 10), mx(X, 1.08, 0.5), '#3da653', { top: '#8bd45c' }); for (let i = 0; i < 9; i++) q.add('gloss', G.ball(0.12, 6, 4), mx(X + Math.cos(i * 2.4) * 0.5, 1.1 + Math.sin(i * 1.7) * 0.42, 0.5 + Math.abs(Math.sin(i * 2.4)) * 0.42), [PINK, LEMON, CREAM][i % 3]); }
      for (let i = 0; i < 4; i++) { q.add('gloss', G.cyl(0.09, 0.09, 1, 10), mx(s * (1.3 + i * 1.35), 0.5, -0.3), CREAM); q.add('gloss', G.ball(0.15, 10, 8), mx(s * (1.3 + i * 1.35), 1.06, -0.3), CANDY[(i * 2) % 7]); } for (const y of [0.35, 0.8]) q.add('gloss', G.cap(0.055, 4, 3, 8), mx(s * 3.3, y, -0.3, 0, 0, PI / 2), CREAM);
    });
    // 招牌板：上緣是拱形
    const sh = (w, h, a, r) => { const s = new T.Shape(), n = 28; s.moveTo(-w / 2 + r, -h / 2); s.lineTo(w / 2 - r, -h / 2); s.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r); s.lineTo(w / 2, h / 2 - r * 0.6); for (let i = 0; i <= n; i++) { const t = 1 - (2 * i) / n; s.lineTo(t * (w / 2 - r * 0.4), h / 2 + a * (1 - t * t)); } s.lineTo(-w / 2, h / 2 - r * 0.6); s.lineTo(-w / 2, -h / 2 + r); s.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2); return s; };
    const slab = (w, h, a, r, d, y, z, c, mat = 'lit') => k.add(mat, new T.ExtrudeGeometry(sh(w, h, a, r), { depth: d, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.08, bevelSegments: 3, curveSegments: 8 }), mx(0, y, z), c); slab(12.4, 2.5, 0.75, 0.4, 0.42, 5.5, -0.3, PINK); slab(11.9, 2.26, 0.62, 0.34, 0.16, 5.5, 0.16, CREAM); slab(11.4, 2.02, 0.5, 0.3, 0.1, 5.5, 0.28, '#3a56c4');
    const N = 34; for (let i = 0; i <= N; i++) { const t = 1 - (2 * i) / N; k.add('glow', G.ball(0.095, 8, 6), mx(t * 5.93, 5.5 + 1.17 + 0.66 * (1 - t * t), 0.36), C.bulb); if (i % 1 === 0) k.add('glow', G.ball(0.095, 8, 6), mx(t * 5.8, 4.33, 0.36), C.bulb); }
    for (const [x, y, s, c] of [[0, 7.1, 1, LEMON]]) { const st = new T.Shape(); for (let i = 0; i < 10; i++) { const a = (i * PI) / 5 + PI / 2, R = i % 2 ? 0.26 : 0.52; st[i ? 'lineTo' : 'moveTo'](Math.cos(a) * R * s, Math.sin(a) * R * s); } k.add('neon', new T.ExtrudeGeometry(st, { depth: 0.2, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.08, bevelSegments: 3 }), mx(x, y + 0.12, 0.05), c); }
    const n = 14, sw = 11.9 / n; for (let i = 0; i < n; i++) { const X = (i - (n - 1) / 2) * sw, col = i % 2 ? CREAM : RED; k.add('cloth', strip(sw, [[-0.35, 4.3], [0.1, 4.28], [0.42, 4.12], [0.56, 3.9]], 0.03), mx(X, 0, 0), col); k.add('cloth', scallop(sw / 2), mx(X, 3.91, 0.565), col); } // 招牌下面的布簾
    const body = new T.Group(); body.scale.y = 0.94; g.add(body); k.build(this.M, { parent: body }); stripAll(body, EYE, 0, 0, GATE.near); this.g.add(g);
  }

  // ───────── 旗子、三角旗、氣球：各一個 InstancedMesh ─────────
  soft() {
    const inst = (g, mat, n) => { const im = new T.InstancedMesh(g, mat, n); im.frustumCulled = false; this.g.add(im); return im; }, c = new T.Color();
    const fg = new T.PlaneGeometry(1.7, 1, 10, 3).translate(0.85, -0.5, 0), p = fg.attributes.position; for (let i = 0; i < p.count; i++) { const t = p.getX(i) / 1.7; p.setY(i, (p.getY(i) + 0.5) * (1 - t * 0.75) - 0.5); }
    this.flagM = inst(fg, toy({ vertexColors: false, side: T.DoubleSide, roughness: 0.75, key: 'flag', rim: 0.4, vs: 'transformed.z += sin(position.x * 3.4 - uTime * 5. + instanceMatrix[3][0]) * .16 * position.x; transformed.y -= position.x * position.x * .06;', vsN: 'objectNormal = normalize(vec3(-cos(position.x * 3.4 - uTime * 5. + instanceMatrix[3][0]) * .4 * min(position.x, 1.), 0., 1.));' }), this.flagsL.length + 2);
    this.flagsL.forEach(([x, y, z, s, col], i) => { this.flagM.setMatrixAt(i, mx(x, y, z, 0, -0.35, 0, s)); this.flagM.setColorAt(i, c.set(col)); }); this.gateFlag = this.flagsL.length; for (let i = 0; i < 2; i++) this.flagM.setColorAt(this.gateFlag + i, c.set(i ? LEMON : RED));
    const tg = new T.BufferGeometry(); tg.setAttribute('position', new T.Float32BufferAttribute([-0.25, 0, 0, 0, -0.62, 0, 0.25, 0, 0], 3)); tg.setAttribute('normal', new T.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3)); const pm = inst(tg, toy({ vertexColors: false, side: T.DoubleSide, roughness: 0.75, key: 'penn', rim: 0.3, u: this.uL, vs: 'transformed.z += sin(uTime * 3. + instanceMatrix[3][0] * 1.3 + instanceMatrix[3][2]) * .22 * -position.y;', fsHead: 'uniform float uLamp;', fs: 'totalEmissiveRadiance += diffuseColor.rgb * uLamp * .25;' }), this.pennL.length); this.pennL.forEach(([x, y, z, w, i], j) => { pm.setMatrixAt(j, mx(x, y, z, 0, w, 0, 1.15)); pm.setColorAt(j, c.set([RED, LEMON, SKY, CREAM, PINK, MINT][i % 6])); });
    const k = new Kit(1); k.add('b', G.lathe([[0.02, 1.22], [0.17, 1.34], [0.29, 1.56], [0.31, 1.74], [0.24, 1.94], [0.1, 2.03], [0.001, 2.045]], this.low ? 8 : 12), null, '#ffffff'); k.add('b', G.cone(0.05, 0.07, 6), mx(0, 1.21, 0), '#eeeeee'); k.add('b', G.cyl(0.012, 0.012, 1.2, 3, true), mx(0, 0.6, 0), '#ffffff'); const bg = k.build({ b: DUMMY }).children[0].geometry;
    const bm = (this.ballM = inst(bg, toy({ roughness: 0.18, key: 'balloon', rim: 1.6, u: this.uL, vs: '{ float h = position.y * position.y * .05; transformed.x += sin(uTime * 1.4 + instanceMatrix[3][0] * 5. + instanceMatrix[0][0] * 40.) * h; transformed.z += cos(uTime * 1.1 + instanceMatrix[3][2] * 4. + instanceMatrix[0][0] * 50.) * h; }', fsHead: 'uniform float uLamp;', fs: 'totalEmissiveRadiance += diffuseColor.rgb * uLamp * .3;' }), this.ballL.length)); this.ballL.forEach(([x, y, z, dx, dz, s, l, i], j) => { TM.makeRotationFromEuler(new T.Euler(dz * 0.8, 0, -dx * 0.8)); TM.scale(TP.set(s, s * l, s)); TM.setPosition(x, y, z); bm.setMatrixAt(j, TM); bm.setColorAt(j, c.set(CANDY[(i * 3 + Math.round(Math.abs(x))) % 7])); }); 
    // 貼地的柔影：遠的東西不進陰影貼圖，靠這個站穩
    const v = [], cl = [], ix = []; for (const [x, z, R, a] of this.blobs) { const o = v.length / 3; v.push(x, 0.012, z); cl.push(0.02, 0.05, 0.1, a); for (let i = 0; i < 14; i++) { const t = (i * TAU) / 14; v.push(x + Math.sin(t) * R, 0.012, z + Math.cos(t) * R); cl.push(0.02, 0.05, 0.1, 0); ix.push(o, o + 1 + i, o + 1 + ((i + 1) % 14)); } } const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(v, 3)); g.setAttribute('color', new T.Float32BufferAttribute(cl, 4)); g.setIndex(ix); const b = new T.Mesh(g, new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); b.name = 'blobs'; g.userData.tri = Uint16Array.from({ length: this.blobs.length * 14 }, (_, i) => this.blobs[Math.floor(i / 14)][4]); this.blobM = b; this.pennM = pm; this.g.add(b);
  }
  blob(x, z, R, a) { this.blobs.push([x, z, R, a, this.cur]); }

  // ───────── 觀眾 ─────────
  crowd() {
    const cap = this.low ? 12 : 30, m = (this.crowdM = toy({ roughness: 0.75, key: 'crowd', rim: 1.3, u: this.uL, vsHead: 'attribute vec2 iF;', vs: '{ float on = step(iF.y, uCheer * 1.3), e = on * uCheer, t = uTime * (5. + iF.y * 2.6) + iF.x * 6.2832, j = abs(sin(t)); if (abs(position.x) > .33 && position.y < .74) transformed.y += (abs(position.x) - .33) * (.4 + 3. * e); transformed.y *= 1. - .14 * e * (1. - j) + .015 * sin(uTime * 2. + iF.x * 20.); transformed.y += j * .55 * e; transformed.x += sin(uTime * 1.1 + iF.x * 30.) * .05 * transformed.y; }', fsHead: 'uniform float uLamp;', fs: 'totalEmissiveRadiance += diffuseColor.rgb * vec3(1., .72, .5) * uLamp * .22;' }));
    this.pets = PETS.map(id => { const g = this.pet[id].clone(); g.setAttribute('iF', new T.InstancedBufferAttribute(new Float32Array(cap * 2), 2)); const im = new T.InstancedMesh(g, m, cap); im.receiveShadow = true; im.frustumCulled = false; im.count = 0; im.name = 'crowd-' + id; this.g.add(im); return im; }); this.cap = cap;
    const sg = T.mergeGeometries([G.ball(0.33, 6, 4).scale(1, 1.05, 1).translate(0, 0.34, 0), G.ball(0.42, 7, 4).translate(0, 0.84, 0), G.cone(0.13, 0.4, 4).translate(-0.2, 1.25, 0), G.cone(0.13, 0.4, 4).translate(0.2, 1.25, 0)].map(g => g.toNonIndexed())); // 觀眾的影子用一個簡單的替身投，八種共用
    const sm = (this.crowdS = new T.InstancedMesh(sg, new T.MeshBasicMaterial({ colorWrite: false, depthWrite: false }), cap * 8)); sm.castShadow = true; sm.frustumCulled = false; sm.name = 'crowd-shadow'; sm.visible = !this.low; this.g.add(sm);
  }
  seatF = new Float32Array(1000); seatK = new Uint8Array(500); /* 每個座位坐的是哪一種毛孩 */
  seat(list) { // list: [x, z, yaw, 大小]
    const r = rng32(77), n = this.pets.map(() => 0), all = list.filter((_, i) => !this.low || Math.floor(i * 0.5) !== Math.floor((i - 1) * 0.5)); let prev = -1, sn = 0;
    for (const [x, z, w, s = 1, y = 0] of all) { let i = Math.floor(r() * 8); if (i === prev) i = (i + 3) % 8; for (let q = 0; q < 8 && n[i] >= this.cap; q++) i = (i + 1) % 8; if (n[i] >= this.cap) break; prev = i; const im = this.pets[i], j = n[i]++, k = s * (0.94 + r() * 0.16); TQ.setFromAxisAngle(UP, w + (r() - 0.5) * 0.5); TM.compose(TP.set(x, y, z), TQ, TS.set(k, k, k)); im.setMatrixAt(j, TM); this.crowdS.setMatrixAt(sn, TM); const fa = r(), fb = r(); this.seatF[sn * 2] = fa; this.seatF[sn * 2 + 1] = fb; this.seatK[sn] = i; sn++; im.geometry.attributes.iF.setXY(j, fa, fb); }
    if (this.fes) this.mt.wear.forEach(({ im, rate, from, ok }) => { let j = 0; const at = this.crowdS.instanceMatrix.array; for (let i = 0; i < sn && j < im.instanceMatrix.count; i++) { if ((i * 7 + from) % 10 >= rate || (ok && !ok(this.seatK[i], i))) continue; TM.fromArray(at, i * 16); im.setMatrixAt(j, TM); im.geometry.attributes.iF.setXY(j++, this.seatF[i * 2], this.seatF[i * 2 + 1]); } im.count = j; im.instanceMatrix.needsUpdate = im.geometry.attributes.iF.needsUpdate = true; });
    this.crowdS.count = sn; this.crowdS.instanceMatrix.needsUpdate = true; this.pets.forEach((im, i) => { im.count = n[i]; im.instanceMatrix.needsUpdate = true; im.geometry.attributes.iF.needsUpdate = true; });
  }
  // 祭典的觀眾。cfg.clear: [[x, z, 半徑], …] 觀眾要讓開的地方（設施自己放了大東西）；地板自己畫的長方形場地，北邊正中間預設留一條 5.6 寬的參道
  placeFes(r, J) {
    const c = this.cfg, L = [], B = this.mt.block, clr = c?.clear || [], gap = c?.shape === 'rect' && c.floor === 'none' ? 2.8 : 0, add = (x, z, w, s = 1) => { if (z < -(c?.hd || 0) && Math.abs(x) < gap && gap) return; if (clr.some(q => Math.hypot(x - q[0], z - q[1]) < q[2] + 0.4) || B.some(q => Math.hypot(x - q[0], z - q[1]) < q[2] + 0.3)) return; L.push([x, z, w, s]); };
    if (c?.shape === 'round') { const R = (this.edgeR || c.r + 1.25) + 0.85; for (let q = 0; q < 2; q++) { const RR = R + q * 1.02, n = Math.floor((TAU * RR) / 1.02); for (let i = 0; i < n; i++) { const a = ((i + (q % 2) * 0.5) * TAU) / n, x = Math.sin(a) * RR + J(), Z = Math.cos(a) * RR + J(); if ((Z > 3 && q) || Z > R * 0.72 || r() < 0.07) continue; add(x, Z, Math.atan2(-x, -Z), Z > 3 ? 0.78 : 1); } } }
    else if (c) { const hw = c.hw + 1.25, hd = c.hd + 1.3; for (let q = 0; q < 3; q++) { const n = Math.floor((2 * hw + 1.4) / 1.02); for (let i = 0; i < n; i++) { if (r() < 0.06 + q * 0.13) continue; const x = (i - (n - 1) / 2) * 1.02 + (q % 2) * 0.5 + J(); add(x, -hd - q + J(), -x * 0.03); } } for (const s of [-1, 1]) for (let q = 0; q < 2; q++) { const n = Math.floor((2 * c.hd) / 1.02); for (let i = 0; i < n; i++) { if (r() < 0.06 + q * 0.13) continue; const Z = -c.hd + 0.5 + i * 1.02 + (q % 2) * 0.4 + J(); add(s * (hw + 0.1 + q) + J(), Z, -s * (PI / 2 + Z * 0.04), Z > c.hd * 0.5 ? 0.8 : 1); } } }
    else if (this.mt.pod?.visible) { for (const s of [-1, 1]) for (let q = 0; q < 4; q++) for (let i = 0; i < 9; i++) { if (r() < 0.05) continue; const x = s * (3.4 + i * 1.02 + (q % 2) * 0.5) + J(), Z = -3.2 - q * 1.05 + i * 0.3 + J(); if (Z < 1.4) add(x, Z, -s * 0.5 * (i / 9)); } }
    else for (const s of [-1, 1]) for (let q = 0; q < 2; q++) for (let i = 0; i < 13; i++) { if (r() < 0.1) continue; const a = 0.24 + i * 0.079 + (q % 2) * 0.04, R = 11.6 + q; add(s * Math.sin(a) * R + J(), -Math.cos(a) * R + J(), -s * a * 0.5); } /* 沒有場地（煙火大會）：站在北邊屋台前面 */
    for (const d of this.mt.drum) L.unshift(d.slice(0, 5)); this.seat(L);
  }
  place() { // 依目前的模式擺大門和觀眾
    const pod = !!this.podG?.visible, c = this.cfg, z = c || pod ? GATE.far : GATE.near, r = rng32(31), J = () => (r() - 0.5) * 0.3, L = []; this.gateG.position.z = z; for (let i = 0; i < 2; i++) this.flagM.setMatrixAt(this.gateFlag + i, mx(i ? 6.75 : -6.75, 7.5, z, 0, -0.2, 0, 0.62)); this.flagM.instanceMatrix.needsUpdate = true; if (this.fes) return this.placeFes(r, J);
    const free = (x, z) => !this.block.some(b => b[0] * b[0] + b[1] * b[1] < 420 && Math.hypot(x - b[0], z - b[1]) < b[2] + 0.35), add = (x, z, w, s) => free(x, z) && L.push([x, z, w, s]);
    if (c?.floor === 'none' && c.edge === 'water' && c.pool) { // 水果地板：池子兩側和北邊各兩排
      const p = c.pool, ok = (x, z) => !this.block.some(b => { if (Math.hypot(b[0], b[1]) > 21 || this.strand(b[0], b[1]) || (Math.abs(b[0]) < p.x + 0.8 && b[1] > p.z0 - 0.8 && b[1] < p.z1 + 0.8)) return false; const big = Math.abs(Math.abs(b[0]) - 13.9) < 0.1 && b[1] === -11, bx = big ? b[0] + Math.sign(b[0]) * 2.05 : b[0], R = b[0] === 0 && b[2] === 3.2 ? 2.5 : b[2]; if (Math.abs(b[0]) === 7.7 && z > -11.85) return false; /* 攤位的雨棚只到 z = -12 */ return Math.hypot(x - bx, z - b[1]) < R + 0.4; }), put = (x, z, w, s) => ok(x, z) && L.push([x, z, w, s]);
      for (const s of [-1, 1]) for (let q = 0; q < 2; q++) for (let Z = p.z0 + 0.5 + (q % 2) * 0.45; Z < p.z1 - 0.4; Z += 1.02) { if (r() < 0.06 + q * 0.12) continue; const zz = Z + J(); put(s * (p.x + 1.45 + q) + J(), zz, -s * (PI / 2 - 0.1), zz > 4.5 ? 0.8 : 1); }
      for (let q = 0; q < 2; q++) { const n = Math.floor((2 * p.x + 0.6) / 1.02); for (let i = 0; i < n; i++) { if (r() < 0.05 + q * 0.12) continue; const x = (i - (n - 1) / 2) * 1.02 + (q % 2) * 0.5 + J(); put(x, p.z0 - 1.28 - q * 0.95 + J() * 0.6, -x * 0.03, 1); } } }
    else if (c?.floor === 'none' && c.edge === 'water') { for (const s of [-1, 1]) for (let q = 0; q < 2; q++) for (let i = 0; i < 17; i++) { if (r() < 0.06 + q * 0.12) continue; const Z = -7.5 + i * 1.02 + (q % 2) * 0.45 + J(); add(s * (10.75 + q * 1.0) + J(), Z, -s * (PI / 2 - 0.25), Z > 5 ? 0.8 : 1); } } // 大水池兩側的觀眾
    else if (c?.shape === 'round' || (c && c.r && c.shape !== 'rect')) { const R = this.edgeR + 0.85; for (let q = 0; q < 2; q++) { const RR = R + q * 1.02, n = Math.floor((TAU * RR) / 1.02); for (let i = 0; i < n; i++) { const a = ((i + (q % 2) * 0.5) * TAU) / n, x = Math.sin(a) * RR + J(), Z = Math.cos(a) * RR + J(); if (Z > 3 && q) continue; if (Z > R * 0.72) continue; if (r() < 0.07) continue; add(x, Z, Math.atan2(-x, -Z), Z > 3 ? 0.78 : 1); } } }
    else if (c) { const hw = c.hw + 1.25, hd = c.hd + 1.3; for (let q = 0; q < 3; q++) { const y = -hd - q * 1.0, n = Math.floor((2 * hw + 1.4) / 1.02); for (let i = 0; i < n; i++) { if (r() < 0.06 + q * 0.13) continue; const x = (i - (n - 1) / 2) * 1.02 + (q % 2) * 0.5 + J(); add(x, y + J(), -x * 0.03, 1); } } for (const s of [-1, 1]) for (let q = 0; q < 2; q++) { const n = Math.floor((2 * c.hd) / 1.02); for (let i = 0; i < n; i++) { if (r() < 0.06 + q * 0.13) continue; const Z = -c.hd + 0.5 + i * 1.02 + (q % 2) * 0.4 + J(), small = Z > c.hd * 0.5; add(s * (hw + 0.1 + q * 1.0) + J(), Z, -s * (PI / 2 + Z * 0.04), small ? 0.8 : 1); } } }
    else if (pod) { for (const s of [-1, 1]) for (let q = 0; q < 4; q++) for (let i = 0; i < 8; i++) { const x = s * (3.7 + i * 1.02 + (q % 2) * 0.5) + J(), Z = -3 - q * 1.05 + i * 0.32 + J(); if (Z < 2) add(x, Z, -s * 0.5 * (i / 8), 1); } }
    else { for (const s of [-1, 1]) for (let q = 0; q < 3; q++) for (let i = 0; i < 13; i++) { const a = 0.95 + i * 0.088 + (q % 2) * 0.04, R = 10.4 + q * 1.0; add(s * Math.sin(a) * R + J(), -Math.cos(a) * R + J(), -s * a * 0.75, 1); } }
    this.seat(L);
  }

  // ───────── 比賽場地 ─────────
  floor(kind) {
    if (this.floors[kind]) return this.floors[kind]; const u = { uB: { value: new T.Vector4() }, uT: { value: new T.Color() }, uE: { value: new T.Color() } }, F = {
      plaza: `vec2 q = p / 1.0; vec2 id = floor(q); float k = mod(id.x + id.y, 2.); vec2 t = abs(fract(q) - .5); float ln = smoothstep(.5, .47, max(t.x, t.y)); c = mix(vec3(.60, .70, .78), vec3(.80, .765, .685), k); c *= .975 + .05 * h21(id); c *= mix(.93, 1., ln);`,
      grass: `float s = smoothstep(-.12, .12, sin(p.x * 1.5708)); c = mix(vec3(.25, .53, .15), vec3(.34, .62, .19), s) * (.93 + .14 * vn(p * 1.3)) * (.96 + .08 * vn(p * 9.)); vec2 g = p * .55; vec2 gi = floor(g); vec2 o = vec2(h21(gi), h21(gi + 7.)) * .6 + .2; float dd = length(fract(g) - o); c = mix(c, vec3(.86, .87, .74), smoothstep(.055, .04, dd) * step(.72, h21(gi + 3.)));`,
      wood: `float w = 1.0, id = floor(p.y / w), fy = fract(p.y / w), sx = p.x / 4. + h21(vec2(id, 3.)) * 4., fx = fract(sx); float h = h21(vec2(id, floor(sx))); c = mix(vec3(.62, .40, .22), vec3(.74, .52, .31), h) * (.95 + .1 * vn(vec2(p.x * .9, p.y * 7.) + h * 30.)); c *= mix(.62, 1., smoothstep(.0, .035, fy) * smoothstep(1., .965, fy) * smoothstep(.0, .009, fx) * smoothstep(1., .991, fx));`,
      candy: `vec2 q = p / 2.; q.x += .5 * mod(floor(q.y), 2.); vec2 id = floor(q); float d = length(fract(q) - .5), h = mod(id.x + id.y * 2., 4.); vec3 k = h < 1. ? vec3(.86, .50, .62) : h < 2. ? vec3(.44, .72, .66) : h < 3. ? vec3(.47, .63, .84) : vec3(.62, .54, .84); c = mix(k, vec3(.82, .74, .66), smoothstep(.355, .375, d));`,
      stone: `vec2 q = p / vec2(1.7, 1.12); q.x += .5 * mod(floor(q.y), 2.); vec2 id = floor(q), e = (.5 - abs(fract(q) - .5)) * vec2(1.7, 1.12); float h = h21(id), j = min(e.x, e.y), jw = fwidth(p.y) + .01; c = mix(vec3(.60, .555, .50), vec3(.72, .67, .60), h); c = mix(c, vec3(.60, .61, .66), step(.85, h) * .5); c *= .95 + .1 * vn(p * 3.2); c = mix(vec3(.40, .42, .32), c, smoothstep(.03, .03 + jw * 1.5, j)); /* 神社的石板地：錯縫、縫裡一點苔 */`,
      mat: `vec2 q = p / 1.5; vec2 id = floor(q), f = fract(q) - .5; float sd = 9.; vec2 dl = vec2(0.); // 巧拼：每一邊的凸點輪流歸左右兩塊
        for (int e = 0; e < 4; e++) { vec2 n = e == 0 ? vec2(1., 0.) : e == 1 ? vec2(-1., 0.) : e == 2 ? vec2(0., 1.) : vec2(0., -1.); vec2 a = id + min(n, 0.); float own = mod(a.x + a.y, 2.) < .5 ? 1. : -1., m = (n.x + n.y) > 0. ? own : -own; vec2 g = vec2(dot(f, n) - .5, dot(f, vec2(n.y, n.x)));
          for (int j = 0; j < 2; j++) { vec2 kc = g - vec2(m * .07, j == 0 ? -.2 : .2); float kn = length(kc) - .1, si = m > 0. ? min(g.x, kn) : -min(-g.x, kn); if (abs(g.y - (j == 0 ? -.2 : .2)) < .2) { sd = min(sd, abs(si)); if (si > 0.) dl = n; } } }
        id += dl; float h = mod(id.x + 2. * id.y, 5.); vec3 k = h < 1. ? vec3(.80, .50, .60) : h < 2. ? vec3(.44, .71, .64) : h < 3. ? vec3(.47, .64, .82) : h < 4. ? vec3(.80, .73, .62) : vec3(.62, .56, .82); k = mix(vec3(.70, .69, .68), k, .42); c = k * (.985 + .03 * vn(p * 14.)); c *= mix(.86, 1., smoothstep(.006, .022, sd)); c *= 1. + .03 * smoothstep(.022, .035, sd) * smoothstep(.06, .04, sd);`,
      plain: `c = uT * (.985 + .03 * vn(p * 1.2));` }[kind] || '';
    const m = toy({ roughness: 0.86, key: 'fl-' + kind, world: true, rim: 0.12, u: { ...this.uL, ...u, uLift: this.uLift }, fsHead: `uniform float uLift; uniform vec4 uB; uniform vec3 uT, uE; ${LAMP_GLSL}`, fs: `{ vec2 p = vW.xz; vec3 c = vec3(.8); { ${F} }
      float d = uB.w > .5 ? length(p) - uB.z : max(abs(p.x) - uB.x, abs(p.y) - uB.y), aw = fwidth(d) * .75; // 邊框線：場地邊緣往內 0.3
      c = mix(c, vec3(.95, .90, .80), smoothstep(-.34 - aw, -.34 + aw, d)); c = mix(c, uE, smoothstep(-.12 - aw, -.12 + aw, d)); diffuseColor.rgb = c; totalEmissiveRadiance += c * (lamps(p) * .2 + vec3(.62, .64, 1.) * uLamp * .20 + vec3(1., .92, .80) * uLift); }` }); m.userData.u = u; return (this.floors[kind] = m);
  }
  arena(cfg) {
    if (this.arenaG) { this.g.remove(this.arenaG); this.arenaG.traverse(o => { o.geometry?.dispose(); if (o.isInstancedMesh) o.dispose(); }); this.arenaG = null; } this.plat = null; this.uHole.value = 0; this.uPool.value.set(0, 0, 0); if (this.opened?.startsWith('pool')) this.open(null); if (this.poolR) { this.miniG.position.x = AT.mini[0]; this.cupG.position.x = AT.cups[0]; } this.poolR = false; this.cfg = cfg || null; this.edgeR = 0; if (!cfg) { this.place(); return null; }
    const g = (this.arenaG = new T.Group()), k = new Kit(12), round = cfg.shape === 'round', kind = ['plaza', 'grass', 'wood', 'candy', 'plain', 'mat', 'stone'].includes(cfg.floor) ? cfg.floor : 'plaza', edge = cfg.edge || 'fence', m = this.floor(kind), tint = cfg.tint || { plaza: '#a3abf0', grass: '#ff9838', wood: '#19b5a4', candy: '#ff86b4', plain: '#ffe3bd', mat: '#fff3dc', stone: this.at === 'fete' ? '#2b7796' : '#e8472f' }[kind], { hw = 10, hd = 6, r = 6 } = cfg, edgeC = kind === 'plain' ? '#a3abf0' : tint; g.name = 'arena';
    m.userData.u.uB.value.set(hw, hd, r, round ? 1 : 0); m.userData.u.uT.value.set(tint); m.userData.u.uE.value.set(edgeC); const M = { ...this.M, fl: m };
    const none = cfg.floor === 'none', plat = !none && round && edge !== 'fence' ? (this.plat = { g: new T.Group(), r, u: m.userData.u.uB.value, balls: null, d: null }) : (this.plat = null), pk = plat ? new Kit(13) : k; // 水池、球池的平台自己一組，擂台才能縮小（arenaScale）
    if (none) ; else if (round) pk.add('fl', flat(new T.CircleGeometry(r + 0.12, 72), 0), null, '#ffffff'); else k.add('fl', flat(new T.PlaneGeometry(hw * 2 + 0.9, hd * 2 + 0.9), 0), null, '#ffffff');
    if (cfg.floor === 'none') { if (edge === 'water') this.poolRect(k, M, cfg.pool, hw, hd); else if (round) this.edgeR = r + 1.25; /* 彈珠足球：球場自己畫，這裡只留觀眾的位置（網兜深 1.3） */ }
    else if (edge === 'fence' && this.fes) { if (this.mt.fence) this.edgeR = this.mt.fence(k, round, hw, hd, r); else this.fenceTake(k, round, hw, hd, r); }
    else if (edge === 'fence' && kind === 'mat') this.fencePad(k, hw, hd);
    else if (edge === 'fence') round ? this.fenceRound(k, r, edgeC) : this.fenceRect(k, hw, hd, edgeC);
    else { const R = (this.edgeR = r + 4.25); this.uHole.value = R + 0.2; const wet = edge === 'water', cs = wet ? [CREAM, '#ff9cc4'] : [CREAM, '#8f9bff'];
      for (let i = 0; i < 36; i++) pk.add('gloss', sector([[r + 0.02, -1.5], [r + 0.1, -0.2], [r + 0.26, -0.16], [r + 0.3, -0.06], [r + 0.24, 0.02], [r + 0.08, 0.03]], 36, i, 3), null, cs[i % 2]); // 平台側面：看得出厚度
      for (let i = 0; i < 40; i++) k.add('gloss', sector([[R + 0.02, -1.4], [R + 0.02, 0.14], [R + 0.12, 0.24], [R + 0.42, 0.24], [R + 0.52, 0.12], [R + 0.52, -0.05]].reverse(), 40, i, 2), null, i % 2 ? '#fff3dc' : wet ? '#7fd0f5' : '#ffb35e'); this.edgeR = R + 0.5;
      const inner = new T.CylinderGeometry(R + 0.03, R + 0.03, 1.6, 72, 1, true); inner.scale(-1, 1, 1); k.add('cloth', inner, mx(0, -0.65, 0), wet ? '#4fb8ea' : '#ffb35e');
      if (wet) { this.uA.value.set(r + 0.1, R, 1, 0); k.add('pool', flat(new T.RingGeometry(r * 0.45, R + 0.1, 96, 1), -0.5), null, '#38b6e8'); M.pool = this.M.pool = this.M.pool || toy({ roughness: 0.3, key: 'pool', world: true, rim: 0.5, u: { ...this.uL, uA: this.uA }, fsHead: WATER_HEAD, fs: '#define POOL\n' + WATER_FS, fsN: WATER_N }); this.M.pool.userData.noCast = true; this.floats(k, r, R); }
      else { k.add('matte', flat(new T.RingGeometry(r * 0.45, R + 0.1, 72, 1), -0.82), null, '#ff8fb8'); this.balls(g, r, R); }
    }
    k.build(M, { parent: g }); if (plat) { plat.g.name = 'platform'; pk.build(M, { parent: plat.g }); g.add(plat.g); g.userData.platform = plat.g; } g.traverse(o => { if (o.name && 'fl pool matte'.includes(o.name)) o.castShadow = false; }); this.g.add(g); this.arenaScale(1); this.place(); return g;
  }
  arenaScale(k) { // 圓形的水池／球池場地：平台縮成 k 倍（0.5～1）。地板圖案是世界座標，不會被擠壓；邊框線和泡沫跟著新的邊緣。可以每格呼叫
    const p = this.plat; if (!p) return; k = clamp(k, 0.5, 1); p.g.scale.set(k, 1, k); p.u.z = p.r * k; this.uA.value.x = (p.r + 0.1) * k;
    if (p.balls) { const e = p.r * k - 0.5; let a = 0, b = p.d.length; while (a < b) { const m = (a + b) >> 1; if (p.d[m] > e) a = m + 1; else b = m; } p.balls.count = a; } // 球由外往內排好，被平台蓋住的不畫
  }
  fenceRect(k, hw, hd, tint) {
    const X = hw + 0.42, Z = hd + 0.42, cs = [PINK, SKY, LEMON, MINT, GRAPE, ORANGE], curb = (x, z, w, d, c) => k.add('gloss', G.box(w, 0.2, d, 0.07, 1), mx(x, 0.03, z), c);
    const nx = Math.round((2 * X) / 1.25), nz = Math.round((2 * Z) / 1.25); for (let i = 0; i < nx; i++) for (const s of [-1, 1]) curb((i + 0.5) * ((2 * X) / nx) - X, s * (Z + 0.05), (2 * X) / nx - 0.02, 0.36, i % 2 ? CREAM : tint); for (let i = 0; i < nz; i++) for (const s of [-1, 1]) curb(s * (X + 0.05), (i + 0.5) * ((2 * Z) / nz) - Z, 0.36, (2 * Z) / nz - 0.02, i % 2 ? CREAM : tint);
    const post = (x, z, h, c) => { k.add('gloss', G.cap(0.1, h - 0.2, 4, 10), mx(x, h / 2 + 0.02, z), CREAM); k.add('gloss', G.ball(0.16, 14, 10), mx(x, h + 0.06, z), c); }, bar = (x, z, len, y, ry, c, r = 0.06) => k.add('gloss', G.cap(r, len, 3, 8), mx(x, y, z, 0, ry, PI / 2), c); let c = 0;
    const N = Math.round(hw / 0.8), S = Math.round(hd / 0.8); for (let i = 1; i < N; i++) post(-X + (i * 2 * X) / N, -Z, 0.84, cs[c++ % 6]); for (let i = 1; i < N / 2; i++) post(-X + (i * 4 * X) / N, Z, 0.36, cs[c++ % 6]); for (const s of [-1, 1]) for (let i = 1; i < S; i++) post(s * X, -Z + (i * 2 * Z) / S, i > S * 0.7 ? 0.62 : 0.84, cs[c++ % 6]);
    for (const y of [0.34, 0.68]) { bar(0, -Z, 2 * X, y, 0, y > 0.5 ? tint : CREAM, y > 0.5 ? 0.075 : 0.055); for (const s of [-1, 1]) bar(s * X, 0, 2 * Z, y - (y > 0.5 ? 0.1 : 0.04), PI / 2, y > 0.5 ? tint : CREAM, y > 0.5 ? 0.075 : 0.055); } bar(0, Z, 2 * X, 0.26, 0, tint, 0.055);
    for (const s of [-1, 1]) { this.cornerPost(k, s * X, -Z, 2.6, tint); this.cornerPost(k, s * X, Z, 0.72, tint); this.string(k, V3(s * X, 2.5, -Z), V3(s * 9.9, 3.95, -10), 0.3); }
  }
  poolRect(k, M, pool, hw, hd) { // pool：{ x, z0, z1 } 水面的範圍（水果地板），沒給就是闖關的大小。 闖關：長方形大水池（跑步機蓋在上面）。水面 x ±9.3、z -17.2～10.2，y = -0.5
    const { x: X, z0, z1 } = pool || { x: 9.3, z0: -17.2, z1: 10.2 }, zc = (z0 + z1) / 2, hz = (z1 - z0) / 2, w = 0.62; this.uPool.value.set(X + 0.2, zc, hz + 0.2); this.uA.value.set(-99, 999, X, 0); this.poolR = true;
    const nx = pool ? 2 * Math.round(X * 0.65) : 12, nz = pool ? 2 * Math.round(hz * 0.66) : 18, bx = (2 * X + 2 * w) / nx, bz = (2 * hz) / nz; for (let i = 0; i < nx; i++) for (const s of [-1, 1]) k.add('gloss', G.box(bx - 0.02, 0.46, w, 0.12, 2), mx(-X - w + (i + 0.5) * bx, 0.02, zc + s * (hz + w / 2)), i % 2 ? CREAM : '#7fd0f5'); for (let i = 0; i < nz; i++) for (const s of [-1, 1]) k.add('gloss', G.box(w, 0.46, bz - 0.02, 0.12, 2), mx(s * (X + w / 2), 0.02, z0 + (i + 0.5) * bz), i % 2 ? '#7fd0f5' : CREAM);
    for (const s of [-1, 1]) { k.add('matte', G.box(0.3, 1.4, 2 * hz + 0.4, 0.02), mx(s * (X + 0.17), -0.85, zc), '#4fb8ea'); k.add('matte', G.box(2 * X + 0.4, 1.4, 0.3, 0.02), mx(0, -0.85, zc + s * (hz + 0.17)), '#4fb8ea'); }
    const M2 = (this.M.poolr = this.M.poolr || toy({ roughness: 0.3, key: 'poolr', world: true, rim: 0.5, u: { ...this.uL, uPool: this.uPool }, fsHead: WATER_HEAD + ' uniform vec3 uPool;', fs: '#define POOLR\n' + WATER_FS, fsN: WATER_N })); M2.userData.noCast = true; M.poolr = M2; k.add('poolr', flat(new T.PlaneGeometry(2 * X + 0.1, 2 * hz + 0.1), -0.5), mx(0, 0, zc), '#38b6e8');
    const rings = pool ? [[-6.3, -hd - 3.1, PINK, 0.9], [7.1, -hd - 2.8, LEMON, 0.85], [-4.3, -hd - 4.3, SKY, 0.75], [4.7, -hd - 4.2, MINT, 0.8], [-hw - 1.55, 1.2, ORANGE, 0.6], [hw + 1.55, -1.9, PINK, 0.6]] : [[-7.9, -11, PINK, 0.9], [7.8, -6.5, LEMON, 0.85], [-7.8, 1.5, MINT, 0.8], [8, 6.2, ORANGE, 0.85], [7.9, -14.2, SKY, 0.8]]; // 游泳圈。水果地板：離浮板（hw、hd）至少 0.9，北邊中間留給大看板
    for (const [x, z, c, s] of rings) for (let i = 0; i < 8; i++) k.add('gloss', new T.TorusGeometry(0.5 * s, 0.2 * s, 12, 4, TAU / 8), mx(x, -0.42, z, PI / 2, 0, (i * TAU) / 8), i % 2 ? CREAM : c);
    const hit = (x, z) => Math.abs(x) < X + w + 0.15 && z > z0 - w - 0.15 && z < z1 + w + 0.15; if (!pool) return this.open('pool', (x, z) => hit(x, z) && !(Math.abs(x) > 10 && z > -9.6 && z < -8.3)); /* 闖關的水池只擦到氣球攤車一點點，攤車留著 */
    // 比較寬的水池：旋轉木馬和咖啡杯往外挪 2 格（底座重畫一個）；北邊池邊的花圃、長椅收起來，留給兩排觀眾
    const dx = 2.05; this.miniG.position.x = AT.mini[0] - dx; this.cupG.position.x = AT.cups[0] + dx; k.add('gloss', G.cyl(3.35, 3.47, 0.2, 48), mx(AT.mini[0] - dx, 0.08, AT.mini[1]), '#ffb3d1'); k.add('gloss', G.cyl(3.5, 3.62, 0.2, 48), mx(AT.cups[0] + dx, 0.08, AT.cups[1]), '#a8e8d6');
    this.open(`pool${X}_${z0}_${z1}`, (x, z) => hit(x, z) || this.strand(x, z) || (Math.hypot(Math.abs(x) - 13.9 - dx, z + 11) < 3.7));
  }
  strand(x, z) { const a = Math.abs(x), p = this.cfg.pool; return a > 2.6 && a < 6.7 && z > Math.max(p.z0 - 2.6, -11.95) && z < p.z0; } // 水果地板北邊池岸：花圃和長椅的位置
  fenceTake(k, round, hw, hd, r) { // 祭典的矮竹籬：竹柱、兩道橫竹、黑色麻繩結；南邊更矮
    const B = ['#a9cc62', '#8fb84e', '#c3da7c'], tie = '#2b2f52', post = (x, z, h, i) => { k.add('gloss', G.cyl(0.085, 0.095, h, 9), mx(x, h / 2, z), B[i % 3]); k.add('gloss', G.cyl(0.095, 0.095, 0.04, 9), mx(x, h, z), '#e6efb0'); for (const y of h > 0.6 ? [0.3, 0.64] : [0.24]) k.add('matte', G.tor(0.1, 0.03, 4, 9), mx(x, y, z, PI / 2), tie); };
    if (round) { const R = r + 0.42, n = 40; this.edgeR = R; for (let i = 0; i < n; i++) { const a = (i * TAU) / n, z = Math.cos(a) * R; post(Math.sin(a) * R, z, z > R * 0.45 ? 0.38 : 0.84, i); } const a0 = 1.08; for (const y of [0.3, 0.64]) k.add('gloss', G.tor(R, 0.05, 6, 60, TAU - 2 * a0), mx(0, y, 0, -PI / 2, 0, PI / 2 + a0), B[y > 0.5 ? 0 : 1]); k.add('gloss', G.tor(R, 0.045, 6, 24, 2 * a0), mx(0, 0.24, 0, -PI / 2, 0, -PI / 2 - a0), B[0]); return; }
    const X = hw + 0.42, Z = hd + 0.42, nx = Math.round((2 * X) / 0.95), nz = Math.round((2 * Z) / 0.95), bar = (x, z, l, y, a, c) => k.add('gloss', G.cap(0.05, l, 2, 7), mx(x, y, z, 0, a, PI / 2), c);
    for (let i = 0; i <= nx; i++) { const x = -X + (i * 2 * X) / nx; post(x, -Z, 0.84, i); post(x, Z, 0.38, i + 1); } for (let i = 1; i < nz; i++) for (const s of [-1, 1]) post(s * X, -Z + (i * 2 * Z) / nz, i > nz * 0.7 ? 0.6 : 0.84, i);
    for (const y of [0.3, 0.64]) { bar(0, -Z, 2 * X, y, 0, B[y > 0.5 ? 0 : 1]); for (const s of [-1, 1]) bar(s * X, 0, 2 * Z, y - (y > 0.5 ? 0.1 : 0), PI / 2, B[y > 0.5 ? 0 : 1]); } bar(0, Z, 2 * X, 0.24, 0, B[0]);
  }
  fencePad(k, hw, hd) { // 玩具大亂鬥：軟墊圍欄（一塊一塊的泡棉積木）
    const X = hw + 0.5, Z = hd + 0.5, cs = ['#ff9cc4', '#7accff', '#8be6cd', '#b9a2ff', '#ffd9a0'], pad = (x, z, w, h, d, c) => { k.add('gloss', G.box(w - 0.05, h, d, 0.17, 3), mx(x, h / 2 - 0.02, z), c); }; let c = 0;
    const nx = Math.round((2 * X) / 1.9), nz = Math.round((2 * Z) / 1.9), bx = (2 * X) / nx, bz = (2 * Z) / nz; for (let i = 0; i < nx; i++) { pad(-X + (i + 0.5) * bx, -Z, bx, 0.86, 0.56, cs[c % 5]); pad(-X + (i + 0.5) * bx, Z, bx, 0.36, 0.5, cs[(c++ + 2) % 5]); } for (let i = 0; i < nz; i++) for (const s of [-1, 1]) pad(s * X, -Z + (i + 0.5) * bz, 0.56, i > nz * 0.6 ? 0.6 : 0.86, bz, cs[(c++ + (s > 0 ? 1 : 0)) % 5]);
    for (const s of [-1, 1]) { this.cornerPost(k, s * X, -Z, 2.6, '#ff86b4'); this.cornerPost(k, s * X, Z, 0.72, '#ff86b4'); this.string(k, V3(s * X, 2.5, -Z), V3(s * 9.9, 3.95, -10), 0.3); }
  }
  cornerPost(k, x, z, h, c) { k.add('gloss', G.lathe([[0.3, 0], [0.3, 0.2], [0.17, 0.32], [0.13, h - 0.2], [0.2, h - 0.12]], 16), mx(x, 0, z), CREAM); k.add('gloss', G.tor(0.17, 0.06, 8, 16), mx(x, 0.42, z, PI / 2), c); k.add('glow', G.ball(0.25, 16, 12), mx(x, h + 0.06, z), '#ffdf9c'); k.add('gloss', G.lathe([[0.22, 0], [0.1, 0.1], [0.001, 0.2]], 14), mx(x, h + 0.22, z), c); }
  fenceRound(k, r, tint) { const R = r + 0.42, cs = [PINK, SKY, LEMON, MINT, GRAPE, ORANGE], n = 26; this.edgeR = R; for (let i = 0; i < 40; i++) k.add('gloss', sector([[R + 0.22, -0.02], [R + 0.22, 0.1], [R + 0.16, 0.14], [R - 0.12, 0.14], [R - 0.18, 0.02]], 40, i, 2), null, i % 2 ? CREAM : tint); for (let i = 0; i < n; i++) { const a = (i * TAU) / n, x = Math.sin(a) * R, z = Math.cos(a) * R, h = z > R * 0.45 ? 0.36 : 0.84; k.add('gloss', G.cap(0.1, h - 0.2, 4, 10), mx(x, h / 2, z), CREAM); k.add('gloss', G.ball(0.16, 14, 10), mx(x, h + 0.06, z), cs[i % 6]); } const a0 = 1.08; for (const y of [0.34, 0.68]) k.add('gloss', G.tor(R, 0.06, 6, 60, TAU - 2 * a0), mx(0, y, 0, -PI / 2, 0, PI / 2 + a0 - PI + PI), y > 0.5 ? tint : CREAM); k.add('gloss', G.tor(R, 0.05, 6, 24, 2 * a0), mx(0, 0.26, 0, -PI / 2, 0, -PI / 2 - a0), tint); }
  floats(k, r, R) { const q = (r + R) / 2; for (const [a, c, s] of [[2.55, PINK, 1], [-2.35, LEMON, 0.9], [1.25, MINT, 0.85], [-1.2, ORANGE, 0.95], [3.35, SKY, 0.8]]) { const x = Math.sin(a) * (q + 0.5), z = Math.cos(a) * (q + 0.5); for (let i = 0; i < 8; i++) k.add('gloss', new T.TorusGeometry(0.5 * s, 0.2 * s, 12, 4, TAU / 8), mx(x, -0.42, z, PI / 2, 0, (i * TAU) / 8), i % 2 ? CREAM : c); } } // 游泳圈
  balls(g, r, R) {
    const D = 0.43, L = [], rnd = rng32(8), st = 0.74; for (let j = -20; j <= 20; j++) for (let i = -20; i <= 20; i++) { const x = (i + (j & 1) * 0.5) * st + (rnd() - 0.5) * 0.16, z = j * st * 0.866 + (rnd() - 0.5) * 0.16, d = Math.hypot(x, z); if (d > r * 0.5 && d < R - 0.12) L.push([x, z, d, 0]); } let p = 0; for (const q of L) { let h = Math.floor(rnd() * 7); if (h === p) h = (h + 2) % 7; q[3] = p = h; } L.sort((a, b) => b[2] - a[2]);
    const geo = new T.SphereGeometry(D, this.low ? 9 : 13, this.low ? 4 : 5, 0, TAU, 0, PI * 0.56), im = new T.InstancedMesh(geo, (this.M.ballpit = this.M.ballpit || toy({ vertexColors: false, roughness: 0.22, key: 'pit', rim: 1.2, u: this.uL, vs: 'transformed.y += sin(uTime * 1.6 + instanceMatrix[3][0] * 1.7 + instanceMatrix[3][2] * 2.1) * .035;', fsHead: 'uniform float uLamp;', fs: 'totalEmissiveRadiance += diffuseColor.rgb * uLamp * .22;' })), L.length), c = new T.Color(), cs = [RED, ORANGE, LEMON, MINT, SKY, GRAPE, PINK]; L.forEach(([x, z, , h], i) => { im.setMatrixAt(i, mx(x, -0.93 + (rnd() - 0.5) * 0.24, z)); im.setColorAt(i, c.set(cs[h])); }); im.receiveShadow = true; im.castShadow = false; im.name = 'balls'; g.add(im); this.plat.balls = im; this.plat.d = Float32Array.from(L, q => q[2]);
  }

  // ───────── 頒獎台 ─────────
  podium(on) {
    if (this.fes) { if (on && this.podG) this.podG.visible = false; const g = on || this.mt.pod ? this.mt.podium() : null; if (g) g.visible = !!on; this.place(); return g; } /* 祭典有自己的一套台子 */
    if (this.mt?.pod) this.mt.pod.visible = false;
    if (on && !this.podG) {
      this.podG = this.podiumOld(); this.g.add(this.podG); this.time(this.s.now, this.s.timeName);
    }
    if (this.podG) this.podG.visible = !!on; this.place(); return this.podG;
  }
  podiumOld() {
      const g = new T.Group(), k = new Kit(14), S = [[0, 1.0, '#ff5d86', '#ff8fae'], [-1.66, 0.7, '#3f9be6', '#7cc3ff'], [1.66, 0.45, '#2fbfa3', '#7be0ca']]; g.name = 'podium';
      for (let i = 0; i < 24; i++) k.add('lit', sector([[3.75, 0.0], [3.75, 0.03], [3.7, 0.05], [3.2, 0.05]], 24, i, 2), null, i % 2 ? CREAM : '#ff9cc4'); k.add('lit', flat(new T.CircleGeometry(3.24, 56), 0.048), null, '#fbe3c0'); for (let i = 0; i < 28; i++) { const a = (i * TAU) / 28; k.add('glow', G.ball(0.055, 6, 4), mx(Math.sin(a) * 3.77, 0.07, Math.cos(a) * 3.77), C.bulb); }
      for (const [x, h, c, c2] of S) { k.add('lit', G.box(1.62, h - 0.04, 1.56, 0.1, 3), mx(x, (h - 0.04) / 2, 0), c); k.add('lit', G.box(1.7, 0.12, 1.64, 0.058, 3), mx(x, h - 0.06, 0), CREAM); k.add('lit', G.box(1.4, 0.03, 1.34, 0.014, 2), mx(x, h - 0.005, 0), c2); }
      const t = canvasTex(768, 256, q => { q.font = '210px "YLY Num","Lilita One",Impact,sans-serif'; q.textAlign = 'center'; q.textBaseline = 'middle'; q.lineJoin = 'round'; for (let i = 0; i < 3; i++) { q.strokeStyle = ['#a8234e', '#1d5596', '#107a64'][i]; q.lineWidth = 26; q.strokeText(i + 1, 128 + i * 256, 138); q.fillStyle = '#fff6e0'; q.fillText(i + 1, 128 + i * 256, 138); } }), L = []; S.forEach(([x, h], i) => { const s = (h - 0.17) * 1.42, p = new T.PlaneGeometry(s * (1 + i * 0.14), s).translate(x, (h - 0.12 + 0.05) / 2, 0.79), uv = p.attributes.uv; for (let q = 0; q < 4; q++) uv.setX(q, (i + uv.getX(q)) / 3); L.push(p); }); const num = (this.numM = new T.Mesh(T.mergeGeometries(L), new T.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, emissive: '#ffffff', emissiveMap: t, emissiveIntensity: 0.15 }))); g.add(num);
      const cs = [PINK, LEMON, SKY, CREAM, GRAPE, MINT]; for (const s of [-1, 1]) { for (let i = 0; i < 9; i++) for (let j = 0; j < 4; j++) { const a = j * (PI / 2) + i * 0.79, y = 0.3 + i * 0.36, x = s * (3.15 + Math.sin(i * 0.36) * 0.12); k.add('lit', G.ball(0.26 + 0.03 * ((i + j) % 3), 14, 10), mx(x + Math.cos(a) * 0.25, y, -0.9 + Math.sin(a) * 0.25), cs[(i + j * 2 + (s > 0)) % 6]); } k.add('lit', G.ball(0.44, 24, 18), mx(s * 3.2, 3.75, -0.9), s > 0 ? SKY : PINK); }
      return k.build(this.M, { parent: g });
  }

  // ───────── 時段與每一格 ─────────
  time(p, name) {
    const k = (this.lampK = name === 'dusk' || name === 'night' ? 1 : name === 'golden' ? 0.22 : name === 'late' ? 0.05 : 0); this.uL.uLamp.value = k; this.M.glow.color.setScalar(lerp(1, 2.7, k)); this.cloudM.emissive.set(p.cloud); this.cloudM.color.set(p.cloud); for (const l of this.fill) l.intensity = name === 'dusk' ? (this.fes ? 22 : 17) : name === 'golden' ? (this.at === 'fete' && Math.cos((p.az * PI) / 180) > 0.2 ? 0 : this.fes ? 13 : 9) : this.fes && name === 'night' ? 4 : 0; this.fill.forEach((l, i) => l.color.set(this.fes ? '#fff0de' : ['#ffe6cc', '#e6dcff'][i])); /* 祭典的補光用中性的暖白，白毛才是白的 */ this.uLift.value = name === 'golden' ? 0.25 : 0; /* 夕陽時場地大半在影子裡：地板提亮一點，角色正面補一點光 */ const lowSun = p.el < 20; this.nearG.children.forEach(m => (m.castShadow = !lowSun && !this.M[m.name].userData.noCast)); /* 太陽很低時攤位和燈柱的影子會長到蓋住整個場地，關掉（腳下還有貼地的柔影） */ if (this.fes) { this.mt.time(p, name); if (!this.hid) this.crowdS.visible = !this.low && !lowSun; } /* 祭典的夕陽：觀眾的長影子不要蓋進場地 */ if (this.numM) this.numM.material.emissiveIntensity = lerp(0.15, 0.5, k); this.cloudM.emissiveIntensity = name === 'dusk' || name === 'night' ? 0.2 : 0.34;
    if (this.s.pipe.o.bloom) this.s.pipe.m.out.uniforms.uBloom.value = this.at === 'fete' && k < 0.5 ? 0.2 : 0.55; /* 小鎮的白天：太陽在鏡頭這一側，白毛過亮的地方不要暈成一層霧（排名畫面最明顯）；太陽已經在正面時也不用再補光 */
  }
  update(dt) {
    this.t += dt; this._cheer = damp(this._cheer, clamp(this.cheer, 0, 1), 4, dt); SHARED.uCheer.value = this._cheer;
    this.miniG.rotation.y -= dt * 0.42; this.bigG.rotation.y -= dt * 0.3; this.cupG.rotation.y += dt * 0.5; this.swanG.rotation.y += dt * 0.12; this.whG.rotation.z = this.uW.value = (this.uW.value + dt * 0.11) % TAU; this.cloudG.rotation.y += dt * 0.003;
    this.cull(); if (this.fes) return this.mt.update(dt); this.trainS = (this.trainS + (dt * 3.6) / this.railP.L) % 1; this.moveTrain(); if (this.northG.visible) this.moveCoaster(dt); else this.coS = (this.coS + 9 * dt) % this.coF.L;
    for (const g of this.hot) { const u = g.userData, t = this.t; g.position.set(u.x + Math.sin(t * 0.09 + u.ph) * 2.2, u.y + Math.sin(t * 0.35 + u.ph * 2) * 0.7, u.z); g.rotation.y = t * 0.06 + u.ph; }
  }
  // 樂園當賽道的風景（或在前面挖一個大水池）時用：test(x, z) 回答「這裡要不要淨空」，碰到的攤位、帳篷、樹、旗串整個藏起來；back：背面也要畫（鏡頭會跑到北邊）。
  // open(null) 恢復原狀。key：同一種用法給同一個名字，第二次就不用重算
  open(key, test, back = false) {
    if (this.opened === key) return; if (this.opened) { for (const [m, g] of this.alt[this.opened].geo) m.geometry = g; for (const [im, sv] of this.alt[this.opened].inst) { im.instanceMatrix.array.set(sv); im.instanceMatrix.needsUpdate = true; } this.opened = null; for (const o of [this.eng, this.wag, ...this.riderG, this.dropM]) o.visible = true; }
    if (!key) { this.place(); return; } const A = (this.alt ||= {}), L = [this.blobM]; for (const q of [this.nearG, this.farG, this.detG, this.northG]) q.traverse(m => m.isMesh && L.push(m));
    if (!A[key]) {
      const bad = new Uint8Array(this.oid + 1); for (const m of L) { const t = m.geometry.userData.tri; if (!t || m === this.blobM) continue; const p = m.geometry.attributes.position; for (let i = 0; i < p.count; i++) { const o = t[(i / 3) | 0]; if (o && !bad[o] && test(p.getX(i), p.getZ(i))) bad[o] = 1; } }
      for (const [l, c] of [[this.flagsL, 5], [this.pennL, 5], [this.ballL, 8]]) for (const q of l) if (q[c] && test(q[0], q[2])) bad[q[c]] = 1; // 只有氣球、沒有攤車的那幾把
      const alt = []; this.g.traverse(m => { if (!m.isMesh || m.isInstancedMesh) return; const g = m.geometry, t = g.userData.tri, all = back && g.drawRange.count !== Infinity; if (!t && !all) return; const src = g.index, n = (src ? src.count : g.attributes.position.count) / 3, lim = all ? n : Math.min(n, g.drawRange.count / 3), ix = []; for (let i = 0; i < lim; i++) if (!t || !bad[t[i]]) for (let j = 0; j < 3; j++) ix.push(src ? src.getX(i * 3 + j) : i * 3 + j); if (ix.length === lim * 3 && !all) return; const q = new T.BufferGeometry(); for (const k of Object.keys(g.attributes)) q.setAttribute(k, g.attributes[k]); if (all && ix.length === n * 3) q.setDrawRange(0, Infinity); else q.setIndex(new T.BufferAttribute(new Uint32Array(ix), 1)); alt.push([m, q]); });
      A[key] = { alt, bad, geo: [], inst: [] };
    }
    const a = A[key]; a.geo = a.alt.map(([m, q]) => { const g = m.geometry; m.geometry = q; return [m, g]; });
    a.inst = [[this.flagM, this.flagsL, 5], [this.pennM, this.pennL, 5], [this.ballM, this.ballL, 8]].map(([im, l, c]) => { const M = im.instanceMatrix, sv = M.array.slice(); l.forEach((q, i) => { if (a.bad[q[c]]) M.array.fill(0, i * 16, i * 16 + 15); }); M.needsUpdate = true; return [im, sv]; });
    if (a.bad[this.fountO]) this.dropM.visible = false; if (a.bad[this.railO]) for (const o of [this.eng, this.wag, ...this.riderG]) o.visible = false; this.opened = key; this.back = back;
  }
  // 換整套背景：'park' 遊樂園、'matsuri' 日式祭典、'fete' 法國小鎮（第一次用到才建，之後留著）。呼叫順序：scene → arena → stage.time
  // this.at 現在是哪一座；this.mt 現在（或上一次）用的那座祭典／小鎮；this.fes 不是遊樂園時，存著被藏起來的遊樂園零件
  scene(name = 'park') {
    const to = name === 'matsuri' || name === 'fete' ? name : 'park'; if (to === this.at) return; if (this.mt?.pod) this.mt.pod.visible = false; if (this.podG) this.podG.visible = false; if (this.fes) this.mt.untint(); if (this.cfg || this.opened) this.arena(null); if (this.hid) this.show(true);
    if (this.fes) { this.mt.g.visible = this.mt.happi.visible = false; if (to === 'park') { for (const o of this.fes) o.visible = true; this.fes = null; } }
    if (to !== 'park') {
      this.mt = this.areas[to] ||= this.buildArea(to); if (!this.fes) { this.fes = []; const keep = new Set([this.arenaG, this.podG, this.crowdS, ...this.pets]); for (const o of this.g.children) if (o.visible && !o.isLight && !keep.has(o)) { o.visible = false; this.fes.push(o); } } this.mt.g.visible = this.mt.happi.visible = true;
    }
    this.at = to; if (to === 'park') this.crowdS.visible = !this.low; this.place(); this.time(this.s.now, this.s.timeName); this.cull();
  }
  buildArea(to) { // 觀眾的打扮：跟觀眾同一個材質、同一個矩陣，所以跳動完全一致
    const a = to === 'fete' ? new Fete(this) : new Matsuri(this), W = a.crowdWear?.() || this.happiWear(), c = new T.Color(); a.g.visible = false; this.g.add(a.g); a.happi = new T.Group(); a.happi.visible = false; this.g.add(a.happi);
    a.wear = W.map(([q, rate, from, cols, ok]) => { const n = rate > 5 ? 150 : 80; q.setAttribute('iF', new T.InstancedBufferAttribute(new Float32Array(n * 2), 2)); const im = new T.InstancedMesh(q, this.crowdM, n); if (cols) for (let i = 0; i < n; i++) im.setColorAt(i, c.set(cols[i % cols.length])); im.frustumCulled = false; im.count = 0; a.happi.add(im); return { im, rate, from, ok }; }); return a;
  }
  happiWear() {
    // 祭典的觀眾：一部分綁頭巾、一部分拿團扇。跟觀眾同一個材質、同一個矩陣，所以跳動完全一致
    const k = new Kit(3), add = (g, m, c) => k.add('p', g, m, c); add(G.tor(0.385, 0.05, 4, 13), mx(0, 0.99, 0, PI / 2, 0, 0, 1.06, 1, 1.5), '#fff8ea'); add(G.ball(0.08, 6, 5), mx(0.1, 1.0, 0.41), '#e8472f'); for (const e of [-1, 1]) add(G.ball(0.1, 6, 4), mx(e * 0.09, 1.0, -0.42, 0, 0, e * 0.5, 1.2, 0.6, 0.6), '#fff8ea');
    const g = k.build({ p: DUMMY }).children[0].geometry, k2 = new Kit(3); k2.add('p', G.cyl(0.23, 0.23, 0.03, 14), mx(0.6, 1.12, 0.14, PI / 2), '#e8472f').add('p', G.cyl(0.12, 0.12, 0.036, 10), mx(0.6, 1.12, 0.14, PI / 2), '#fff8ea').add('p', G.cyl(0.025, 0.025, 0.2, 5), mx(0.6, 0.85, 0.14), '#d9a566'); return [[g, 4, 0], [k2.build({ p: DUMMY }).children[0].geometry, 3, 3]];
  }
  strip(g) { stripAll(g, EYE); }
  warmFes() { // 載入時先把祭典和法國小鎮都建好、材質編譯好，第一次切換才不會頓（大約花 1～2 秒，之後切換是即時的）
    if (this.fes) return; const s = this.s, rt = s.r.getRenderTarget(), busy = this.cfg || this.opened; for (const n of ['matsuri', 'fete']) { if (busy) { this.areas[n] ||= this.buildArea(n); continue; } this.scene(n); s.r.setRenderTarget(s.pipe.main || null); s.r.compile(s.scene, s.dir.cam); s.r.setRenderTarget(rt); } if (!busy) this.scene('park');
  }
  show(v) { // 整座樂園背景藏起來／放回來（場地、頒獎台不受影響）
    if (v === !this.hid) return; if (v) { for (const o of this.hid) o.visible = true; this.hid = null; if (this.fes) this.time(this.s.now, this.s.timeName); return; }
    this.hid = this.g.children.filter(o => o.visible && !o.isLight && o !== this.arenaG && o !== this.podG); for (const o of this.hid) o.visible = false;
  }
  cull() { // 比賽鏡頭從上往下看：畫面最上緣碰到地面的地方如果比 z = -22 還近，北邊那一大塊就完全不在畫面裡，不用畫
    if (this.hid) return; let see = !!(!this.fes && this.opened && this.back); for (const v of this.s.views) { const c = v.cam; c.getWorldDirection(TP); const down = Math.asin(-TP.y) - ((c.fov * PI) / 360), flat = Math.abs(TP.x) < 0.05 && TP.z < 0; if (!flat || down < 0.05 || c.position.z - c.position.y / Math.tan(down) < -22.6) see = true; }
    if (this.fes) { this.mt.north.visible = see; return; }
    this.northG.visible = this.farG.visible = see; this.gateG.visible = see || this.gateG.position.z > GATE.far;
  }
  dispose() { this.scene('park'); for (const a of Object.values(this.areas)) a.dispose(); this.open(null); for (const a of Object.values(this.alt || {})) for (const [, q] of a.alt) q.dispose(); this.s.scene.remove(this.g); this.g.traverse(o => { o.geometry?.dispose(); if (o.isInstancedMesh) o.dispose(); const m = o.material; for (const q of Array.isArray(m) ? m : m ? [m] : []) { q.map?.dispose(); q.dispose(); } }); Object.values(this.floors).forEach(m => m.dispose()); Object.values(this.M).forEach(m => m.dispose()); this.pets = []; }
}
const UP = V3(0, 1, 0), ONE = V3(1, 1, 1), TP = V3(), TS = V3(), TQ = new T.Quaternion(), TM = new T.Matrix4();

// ───────── 水 ─────────
// uA：x 平台半徑、y 水池半徑（只有大水池用，靠近邊緣的地方有白色泡沫）
const WATER_HEAD = `uniform float uLamp; uniform vec4 uA;
float cau(vec2 p, float t){ vec2 q = mod(p * 6.28318, 6.28318) - 250., i = q; float c = 1.; for (int n = 0; n < 4; n++) { float w = t * (1. - 3.5 / float(n + 1)); i = q + vec2(cos(w - i.x) + sin(w + i.y), sin(w - i.y) + cos(w + i.x)); c += 1. / length(vec2(q.x / (sin(i.x + w) / .005), q.y / (cos(i.y + w) / .005))); } c = 1.17 - pow(c / 4., 1.4); return pow(abs(c), 8.); // 水底的光網
}`;
const WATER_FS = `{ vec2 p = vW.xz; float r = length(p); vec2 w = p + .25 * vec2(sin(p.y * 1.3 + uTime * .7), cos(p.x * 1.1 + uTime * .6)); float k = smoothstep(.02, .42, cau(w * .2, uTime * .55 + 20.)), k2 = .5 + .5 * sin(w.x * .8 + sin(w.y * .6 + uTime * .4) * 1.6);
#ifdef POOL
float e = min(r - uA.x, uA.y - r); vec3 deep = vec3(.03, .30, .56), sh = vec3(.12, .62, .74); vec3 c = mix(sh, deep, smoothstep(.1, 2., e)); c = mix(c, sh, smoothstep(.1, .95, k2) * .22); c = mix(c, vec3(.60, .92, .95), k * .5);
float fo = smoothstep(.36, .2, e + .12 * sin(atan(p.x, p.y) * 22. + uTime * 1.6) * sin(uTime * .9 + r)); c = mix(c, vec3(.93, .98, .97), fo * .85); float rip = smoothstep(.05, .0, abs(fract((r - uA.x) * .62 - uTime * .16) - .5) - .012) * smoothstep(2.6, .6, r - uA.x); c = mix(c, vec3(.75, .95, .97), rip * .35);
#else
vec3 c = mix(diffuseColor.rgb, vec3(.8, .97, 1.), k * .45);
#endif
#ifdef POOLR
{ float e = min(uPool.x - .2 - abs(p.x), uPool.z - .2 - abs(p.y - uPool.y)); c = mix(vec3(.12, .62, .74), vec3(.03, .30, .56), smoothstep(.1, 2.6, e)); c = mix(c, vec3(.12, .62, .74), smoothstep(.1, .95, k2) * .22); c = mix(c, vec3(.60, .92, .95), k * .32); float fo = smoothstep(.34, .2, e + .1 * sin((p.x + p.y) * 3.4 + uTime * 1.6) * sin(uTime * .9)); c = mix(c, vec3(.93, .98, .97), fo * .85); }
#endif
diffuseColor.rgb = c; totalEmissiveRadiance += c * uLamp * vec3(.5, .6, .8) * .5; }`;
const WATER_N = `{ vec2 p = vW.xz; vec3 up = normalize((viewMatrix * vec4(0., 1., 0., 0.)).xyz), ax = normalize((viewMatrix * vec4(1., 0., 0., 0.)).xyz), az = normalize((viewMatrix * vec4(0., 0., 1., 0.)).xyz); float a = cos(p.x * 2.1 + p.y * 1.3 + uTime * 1.4) + cos(p.x * -1.7 + p.y * 3.1 + uTime * 1.9) * .6, b = cos(p.y * 2.4 - p.x * .9 + uTime * 1.2) + cos(p.y * 3.3 + p.x * 2.2 - uTime * 1.7) * .6; normal = normalize(up + (ax * a + az * b) * .05); }`;
