// 卡丁車賽道：繞著樂園一圈的路面、護欄和路邊佈景。路線資料在 core/tracks.js，取樣器是 core/road.js；介面說明在 docs/API.md。
// 所有東西都用「沿著賽道走多遠 s、離中心線多遠 x（右邊為正）」來擺，改路線不用改這裡。
//
// 速度感來自：路面橫向的接縫和虛線、一格一格的路緣石和軟墊護欄、路面上每 5 格一道的色帶（直線上變成大 V 字）和密虛線、羽毛旗、三角旗串、彩虹圈隧道。
// 路邊的小東西一律用 Flock（InstancedMesh）：只有鏡頭前面看得到的才送去畫。
import { T, SHARED } from './stage.js';
import { toy, Kit, G as G0, mx } from './geo.js';
import { CANDY } from './theme.js';
import { KART_PATH } from './tracks.js';
import { rng32, clamp, damp, TAU } from './util.js';

const [RED, ORANGE, LEMON, MINT, SKY, GRAPE, PINK, CREAM] = CANDY, NAVY = '#24346b', BULB = '#ffe0a0', PI = Math.PI;
const G = { ...G0, box: (w, h, d, r = 0.06, s = 1) => G0.box(w, h, d, r, s) };
const PETS = ['corgi', 'samoyed', 'cat', 'bunny', 'duck', 'penguin', 'panda', 'frog'], DUMMY = new T.MeshBasicMaterial();
const V3 = (x, y, z) => new T.Vector3(x, y, z), P = V3(), D = V3();
const one = fn => { const k = new Kit(3); fn((g, m, c, o) => k.add('p', g, m, c, o)); return k.build({ p: DUMMY }).children[0].geometry; }; // 一堆零件併成一個幾何

// ───────── 一群一樣的東西：每格只送鏡頭看得到的 ─────────
class Flock {
  constructor(geo, mat, { cast = false, r = 2, far = 150, near = -7, extra = false, recv = true } = {}) { this.geo = geo; this.mat = mat; this.o = { cast, r, far, near, recv }; this.l = []; this.extra = extra; }
  add(m, c = '#ffffff', x0 = 0, x1 = 0) { this.l.push([m, c, x0, x1]); }
  build(parent) {
    const n = this.l.length; this.n = n; if (!n) return; const c = new T.Color(); this.M = new Float32Array(n * 16); this.C = new Float32Array(n * 3); this.X = new Float32Array(n * 2);
    this.l.forEach(([m, col, a, b], i) => { m.toArray(this.M, i * 16); c.set(col).toArray(this.C, i * 3); this.X[i * 2] = a; this.X[i * 2 + 1] = b; }); this.l = null;
    const im = (this.im = new T.InstancedMesh(this.geo, this.mat, n)); im.instanceColor = new T.InstancedBufferAttribute(new Float32Array(n * 3), 3); im.instanceMatrix.setUsage(T.DynamicDrawUsage); im.instanceColor.setUsage(T.DynamicDrawUsage); if (this.extra) this.geo.setAttribute('iF', (this.iF = new T.InstancedBufferAttribute(new Float32Array(n * 2), 2)));
    im.castShadow = this.o.cast; im.receiveShadow = this.o.recv; im.frustumCulled = false; im.count = 0; parent.add(im);
    if (this.o.cast) { let c = 0; im.onBeforeShadow = () => { c = im.count; im.count = this.nc; }; im.onAfterShadow = () => { im.count = c; }; } // 影子只畫近的（排在最前面 nc 個）
  }
  cull(px, pz, fx, fz, tan) { // (px, pz) 鏡頭、(fx, fz) 往前的方向、tan 水平視角一半的正切
    if (!this.im) return; const { M, C, X, im } = this, A = im.instanceMatrix.array, B = im.instanceColor.array, F = this.iF?.array, { r, far, near } = this.o; let c = 0;
    for (let pass = 0; pass < 2; pass++) { // 第一輪放近的（會投影子），第二輪放遠的
      for (let i = 0, a = 0; i < this.n; i++, a += 16) { const dx = M[a + 12] - px, dz = M[a + 14] - pz, f = dx * fx + dz * fz; if (f < near || f > far || (f < 46) !== !pass) continue; const l = Math.abs(dx * fz - dz * fx); if (l > Math.max(f, 0) * tan + r + 7) continue; const q = c * 16; for (let j = 0; j < 16; j++) A[q + j] = M[a + j]; for (let j = 0; j < 3; j++) B[c * 3 + j] = C[i * 3 + j]; if (F) { F[c * 2] = X[i * 2]; F[c * 2 + 1] = X[i * 2 + 1]; } c++; }
      if (!pass) this.nc = c;
    }
    im.count = c; im.instanceMatrix.needsUpdate = im.instanceColor.needsUpdate = true; if (this.iF) this.iF.needsUpdate = true;
  }
}

export class Track {
  constructor(stage, park, road, { hw = 5.6 } = {}) {
    this.s = stage; this.park = park; this.road = road; this.hw = hw; this.g = new T.Group(); this.g.name = 'track'; stage.scene.add(this.g); this.own = []; this.flocks = []; this.r = rng32(4242); this.put = []; this.uFin = { value: 0 }; this.cx = 1e9;
    this.wasHid = !!park.hid; park.show(true); this.grid(); park.open('kart', (x, z) => this.near(x, z), true);
    // 已經有東西的地方：樂園的攤位、帳篷、樹（沒被清掉的）
    const bad = park.alt.kart.bad; for (const [x, z, R, , o] of park.blobs) if (!o || !bad[o]) this.put.push([x, z, R * 0.62]); for (const [x, z, R] of park.block) if (this.dist(x, z) > hw + 1.2 + R * 0.8) this.put.push([x, z, R]);
    { const O = (this.O = new Uint8Array(260 * 260)), q = V3(); for (const L of [park.nearG, park.farG, park.detG, park.northG]) L.traverse(m => { // 樂園的東西實際站在哪些格子上（高度 0.4～8），城堡塔樓、雲霄飛車的腳都算進來
      if (!m.isMesh || m.isInstancedMesh || m.name === 'cloud' || m.name === 'far') return; m.updateWorldMatrix(true, false); const p = m.geometry.attributes.position, ix = m.geometry.index, n = ix ? ix.count : p.count; for (let i = 0; i < n; i++) { q.fromBufferAttribute(p, ix ? ix.getX(i) : i).applyMatrix4(m.matrixWorld); if (q.y < 0.4 || q.y > 8) continue; const a = Math.round(q.x) + 130, b = Math.round(q.z) + 150; if (a >= 0 && b >= 0 && a < 260 && b < 260) O[b * 260 + a] = 1; } }); }
    this.kits = [0, 1, 2, 3, 4].map(i => new Kit(17 + i)); this.blobs = [];
    for (const s of KART_PATH.arches || []) for (const e of [-1, 1]) { const o = this.at(s, e * (hw + 1.2)); this.put.push([o.x, o.z, 1.2]); } // 拱門柱子的位置
    this.mats(); this.surface(); this.barrier(); this.stands(); this.toys(); this.boards(); this.row(); this.crowd(); this.scatter(); this.finish();
  }
  // ───────── 位置工具 ─────────
  grid() { // 0.5 一格的表：每一點離賽道中心線多遠（最遠記到 30）
    const S = 0.5, N = 400, d = (this.D = new Float32Array(N * N).fill(99)), { X, Z } = this.road, R = 30; this.gN = N; this.gS = S;
    for (let i = 0; i < X.length; i += 2) { const cx = Math.round(X[i] / S) + N / 2, cz = Math.round((Z[i] + 20) / S) + N / 2, q = R / S; for (let b = Math.max(0, cz - q); b < Math.min(N, cz + q); b++) for (let a = Math.max(0, cx - q); a < Math.min(N, cx + q); a++) { const e = Math.hypot((a - N / 2) * S - X[i], (b - N / 2) * S - 20 - Z[i]), j = b * N + a; if (e < d[j]) d[j] = e; } }
  }
  dist(x, z) { const N = this.gN, a = Math.round(x / this.gS) + N / 2, b = Math.round((z + 20) / this.gS) + N / 2; return a < 0 || b < 0 || a >= N || b >= N ? 99 : this.D[b * N + a]; }
  near(x, z) { return this.dist(x, z) < this.hw + 1.25; }
  free(x, z, R, gap = 0.9) { if (this.dist(x, z) < this.hw + gap + R) return false; if (Math.abs(x) < 23 + R && z > -19.5 - R && z < 21.5 + R) return false; for (const p of this.put) if ((x - p[0]) ** 2 + (z - p[1]) ** 2 < (p[2] + R) ** 2) return false; const e = Math.ceil(R + 0.2), a = Math.round(x) + 130, b = Math.round(z) + 150; for (let i = -e; i <= e; i++) for (let j = -e; j <= e; j++) if (i * i + j * j <= (R + 0.6) ** 2 && this.O[(b + j) * 260 + a + i]) return false; return true; }
  at(s, x) { return this.road.map(x, -s, {}); }
  // 在 (s, x) 放東西：空的才放。yaw 0＝面向賽道前進方向
  try(s, x, R, fn, yaw = 0, gap) { const o = this.at(s, x); if (!this.free(o.x, o.z, R, gap)) return false; this.put.push([o.x, o.z, R]); fn(o.x, o.z, o.th + yaw, o); return true; }
  kitAt(s) { const L = this.road.L; return this.kits[Math.floor((((s + 36) % L + L) % L) / L * 5) % 5]; } // 不會動的東西分五段，看不到的那幾段整組剔除
  blob(x, z, R, a = 0.35) { this.blobs.push([x, z, R, a]); }
  inner(s, side) { let k = 0; for (let d = -14; d <= 10; d += 4) k = Math.max(k, -side * this.road.curve(s + d)); return k; } // 這一側是彎內的話，彎多急
  inside(s, side) { let k = 0; for (let d = -4; d <= 22; d += 2) k = Math.max(k, -side * this.road.curve(s + d)); return k > 0.018 || this.inner(s, side) > 0.018; } // 彎道內側（含入彎前）：鏡頭會貼著，不放高的東西
  flock(...a) { const q = new Flock(...a); this.flocks.push(q); return q; }

  mats() {
    const L = this.park.uL, u = { ...L, uFin: this.uFin }, H = 'uniform float uLamp, uFin;', FD = '{ float nd = length(vViewPosition); if (nd < 9. && fract(52.98292 * fract(dot(floor(gl_FragCoord.xy), vec2(.0671106, .0058372)))) >= smoothstep(4.5, 9., nd)) discard; }', LIT = 'normal = normalize(mix(normal, normalize((viewMatrix * vec4(0., 1., .35, 0.)).xyz), .5));'; // FD：離鏡頭太近的東西用細網點淡出；LIT：布旗的兩面都吃得到天光，背光面才不會變髒
    this.M = { ...this.park.M }; this.FD = FD;
    this.m = {
      sway: toy({ roughness: 0.85, key: 'tsway', rim: 1.2, u, fsHead: H, vs: 'transformed.xz += vec2(sin(uTime * 1.3 + instanceMatrix[3][0]), cos(uTime * 1.1 + instanceMatrix[3][2])) * .02 * clamp(position.y - 1., 0., 4.);', fs: FD + 'totalEmissiveRadiance += diffuseColor.rgb * vec3(.6, .8, 1.) * uLamp * .16;' }),
      toy: toy({ roughness: 0.38, key: 'ttoy', u, fsHead: H, fs: FD + 'totalEmissiveRadiance += diffuseColor.rgb * uLamp * .4;' }),
      lamp: toy({ roughness: 0.4, key: 'tlamp', u, fsHead: H, fs: FD + '{ float b = step(.8, diffuseColor.g) * step(diffuseColor.b, .6); totalEmissiveRadiance += diffuseColor.rgb * (b * (.35 + uLamp * 3. + uFin * .8) + uLamp * .25); }' }),
      wave: toy({ roughness: 0.75, side: T.DoubleSide, key: 'twave', rim: 0.5, u, fsHead: H, vs: '{ float w = max(position.x - .05, 0.); transformed.z += sin(position.x * 3.2 - uTime * 6. + position.y * 1.2 + instanceMatrix[3][0] + instanceMatrix[3][2]) * .2 * w; }', fsN: LIT, fs: FD + 'totalEmissiveRadiance += diffuseColor.rgb * (.1 + uLamp * .3);' }),
      penn: toy({ roughness: 0.75, side: T.DoubleSide, key: 'tpenn', rim: 0.4, u, vsHead: 'attribute float aH;', fsHead: H, vs: 'transformed.z += sin(uTime * 3.4 + position.x * 1.7 + instanceMatrix[3][0]) * .3 * aH;', fsN: LIT, fs: FD + 'totalEmissiveRadiance += diffuseColor.rgb * (.04 + uLamp * .4);' }),
      hoop: toy({ roughness: 0.35, key: 'thoop', rim: 1.2, u, fsHead: H, fs: FD + 'totalEmissiveRadiance += diffuseColor.rgb * (.08 + uLamp * .7 + uFin * .4);' }),
      gloss: toy({ roughness: 0.32, key: 'tgloss', u, fsHead: H, fs: FD }),
      cloth: toy({ roughness: 0.75, side: T.DoubleSide, key: 'tcloth', rim: 0.8, u, fsHead: H, fs: FD + 'totalEmissiveRadiance += diffuseColor.rgb * uLamp * .42;' }),
      balloon: toy({ roughness: 0.18, key: 'tballoon', rim: 1.6, u, vs: '{ float h = position.y * position.y * .05; transformed.x += sin(uTime * 1.4 + instanceMatrix[3][0] * 5. + instanceMatrix[0][0] * 40.) * h; transformed.z += cos(uTime * 1.1 + instanceMatrix[3][2] * 4. + instanceMatrix[0][0] * 50.) * h; }', fsHead: H, fs: FD + 'totalEmissiveRadiance += diffuseColor.rgb * uLamp * .3;' }),
      pad: toy({ roughness: 0.42, key: 'tpad', rim: 1.1, u, fsHead: H, fs: 'totalEmissiveRadiance += diffuseColor.rgb * uLamp * .3;' }),
    };
    for (const k in this.m) this.own.push(this.m[k]);
  }

  // ───────── 路面 ─────────
  surface() {
    const { road, hw } = this, W = hw + 2.7, st = s => { let k = 0; for (let d = -8; d <= 8; d += 2) k = Math.max(k, Math.abs(road.curve(s + d))); return 1 - clamp((k - 0.008) / 0.02, 0, 1); }, lat = [-W, -hw - 0.05, -hw, -3.6, -1.2, 1.2, 3.6, hw, hw + 0.05, W], N = Math.round(road.L), v = [], a = [], ix = [], o = {}, c = lat.length;
    for (let i = 0; i <= N; i++) { const s = (i / N) * road.L; for (const x of lat) { road.map(x, -s, o); v.push(o.x, 0, o.z); a.push(x, s, Math.abs(road.curve(Math.round((s - 0.75) / 3) * 3 + 0.75)) > 0.017 ? 1 : 0, st(s)); } } // 第三個值：這塊路緣石是不是彎道（紅白），只在白色那格的中間切換
    for (let i = 0; i < N; i++) for (let j = 0; j < c - 1; j++) { const p = i * c + j, q = p + c; ix.push(p, p + 1, q, p + 1, q + 1, q); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(v, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(v.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setAttribute('aR', new T.Float32BufferAttribute(a, 4)); g.setIndex(ix);
    const m = toy({ vertexColors: false, roughness: 0.8, key: 'troad', world: true, rim: 0.12, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, u: { ...this.park.uL, uFin: this.uFin }, vsHead: 'attribute vec4 aR; varying vec4 vR;', vs: 'vR = aR;', fsHead: `varying vec4 vR; uniform float uLamp, uFin; const float HW = ${hw.toFixed(3)}, LL = ${road.L.toFixed(3)};
      float bar(float d, float w){ float a = fwidth(d) + .003; return 1. - smoothstep(w - a, w + a, abs(d)); }`, fs: `{
      float x = vR.x, s = vR.y, ax = abs(x), ws = fwidth(s) + .003, wx = fwidth(x) + .003;
      // 柏油：藍灰色、順著方向的細紋、輪胎走過的兩道深色、每 9 格一條接縫（往後飛的線）
      float id = floor(s / 9.), sj = abs(fract(s / 9.) - .5) * 9.; vec3 c = vec3(.225, .245, .33) * (.96 + .08 * h21(vec2(id, 3.)));
      c *= .94 + .12 * vn(vec2(x * 3.2, s * .32)); c *= 1. - .10 * exp(-pow((ax - 2.3) / .8, 2.));
      vec3 cream = vec3(.90, .84, .70); float inn = smoothstep(HW - .98 + wx, HW - .98 - wx, ax), open = smoothstep(27., 33., LL - s) * smoothstep(2., 8., s), far = 1. - smoothstep(.7, 2., ws);
      // 會「往後飛」的節奏：深淺相間的柏油＋每 5 格一道淡藍色帶。直線上色帶折成跨滿整條路的大 V 字（指向前方）
      { float q = s + ax * .62 * vR.w, f = fract(q / 10.), b = abs(fract(q / 5.) - .5) * 5., w = mix(.24, .5, vR.w); float alt = smoothstep(0., .02 + ws * .1, f) - smoothstep(.5, .52 + ws * .1, f); c *= mix(1., mix(.88, 1.13, alt), far * open); c = mix(c, vec3(.52, .62, .82), smoothstep(w + ws, w - ws * .5, b) * mix(.34, .42, vR.w) * inn * far * open); }
      // 虛線：中線（4 格一段）、兩側車道線（2.5 格一段，短而密）
      c = mix(c, cream, bar(x, .11) * smoothstep(1.05 + ws, 1.05 - ws * .5, abs(fract(s / 4.) - .5) * 4.) * .85);
      c = mix(c, cream, bar(ax - (HW - 1.5), .075) * smoothstep(.62 + ws, .62 - ws * .5, abs(fract(s / 2.5) - .5) * 2.5) * .62 * open);
      vec3 edge = mix(cream, vec3(1.3, .72, .12) * (1.1 + .5 * sin(s * .9 - uTime * 16.)), uFin); c = mix(c, edge, bar(ax - (HW - .92), .085)); // 邊線：最後衝刺變金色往前跑
      // 起跑格位：八格，左右交錯
      { float b = LL - s; if (b < 25. && b > 2.) { float side = step(0., x), q = (b - 3.6 - side * 2.4) / 4.8, f = fract(q) * 4.8, n = floor(q), on = step(0., n) * step(n, 3.), lx = ax - 2.2; float box = max(bar(f - .09, .09) * step(abs(lx), 1.05), bar(abs(lx) - .98, .07) * step(f, 1.15)); c = mix(c, cream, box * on * .9); } }
      // 路緣石：彎道紅白、直線藍白，兩格一塊，中間微微鼓起來
      { float t = (ax - (HW - .72)) / .72, on = smoothstep(-wx, wx, ax - (HW - .72)) * (1. - smoothstep(HW - wx, HW + wx, ax)); float f = fract(s / 3.), al = smoothstep(.0, ws * .7, f) - smoothstep(.5 - ws * .35, .5 + ws * .35, f); al = mix(al, .5, smoothstep(.6, 1.6, ws)); vec3 hot = mix(vec3(.18, .50, .86), vec3(.86, .13, .16), step(.5, vR.z)); float j = abs(fract(s / 1.5) - .5) * 1.5; vec3 k = mix(vec3(.92, .87, .76), hot, al) * (.80 + .28 * sin(clamp(t, 0., 1.) * 3.1416)) * mix(1., .72, (1. - smoothstep(.03, .03 + ws, .75 - j))); c = mix(c, k, on); }
      // 護欄外側：奶油色的人行鋪面
      { float on = smoothstep(HW - wx, HW + wx, ax); vec2 q = vec2(s / 1.5, (ax - HW) / .9); q.x += .5 * mod(floor(q.y), 2.); vec2 e = abs(fract(q) - .5); float th = h21(floor(q)); vec3 k = mix(vec3(.84, .72, .54), th < .2 ? vec3(.84, .58, .50) : th < .34 ? vec3(.55, .70, .76) : vec3(.86, .75, .57), .45) * mix(.84, 1., smoothstep(.49, .44, max(e.x, e.y))); k = mix(k, vec3(.93, .86, .74), smoothstep(HW + 2.4 - wx, HW + 2.4 + wx, ax)); c = mix(c, k, on); }
      diffuseColor.rgb = c; totalEmissiveRadiance += c * vec3(.72, .66, .9) * uLamp * .3; if (uFin > .01) totalEmissiveRadiance += edge * bar(ax - (HW - .92), .085) * uFin * .8;
    }` });
    const e = new T.Mesh(g, m); e.name = 'road'; e.receiveShadow = true; e.frustumCulled = false; this.g.add(e); this.own.push(m);
  }

  // ───────── 護欄：直線和彎內是一節一節的充氣軟墊，彎外是輪胎牆 ─────────
  zone(s) { return [[SKY, CREAM], [MINT, CREAM], [GRAPE, CREAM], [ORANGE, CREAM], [PINK, CREAM]][Math.floor((((s + 40) % this.road.L + this.road.L) % this.road.L) / this.road.L * 5) % 5]; }
  barrier() {
    const { road, hw } = this, n = Math.round(road.L / 2.4), ds = road.L / n, prof = [[0, 0], [0, 0.5], [0.07, 0.68], [0.23, 0.76], [0.39, 0.68], [0.46, 0.5], [0.46, 0]], v = [], nr = [], c = [], col = new T.Color(), o = {}, tyre = this.flock(one(a => { for (const [y, C] of [[0, '#ffffff'], [0.4, '#ffffff']]) a(G.lathe([[0.2, y + 0.03], [0.38, y], [0.47, y + 0.1], [0.47, y + 0.3], [0.38, y + 0.4], [0.2, y + 0.37]], 11), null, C, { ao: 0.25 }); a(G.cyl(0.2, 0.2, 0.7, 8, true), mx(0, 0.36, 0), '#4a5270'); }), this.m.pad, { cast: true, r: 1 });
    this.tyres = [];
    for (const side of [-1, 1]) for (let i = 0; i < n; i++) {
      const s0 = i * ds, mid = s0 + ds / 2, k = -side * road.curve(mid); if (k < -0.03) { for (let j = 0; j < 3; j++) { const s = s0 + (j + 0.5) * (ds / 3), p = this.at(s, side * (hw + 0.52)); tyre.add(mx(p.x, 0, p.z, 0, j + i, 0), i % 2 ? '#fff6e6' : RED); } continue; }
      col.set(this.zone(mid)[i % 2]); const E = [0.02, 0.22, ds - 0.22, ds - 0.02], sc = [0.86, 1, 1, 0.86], ring = E.map((e, q) => prof.map(([x, y]) => { road.map(side * (hw + 0.16 + (x - 0.23) * sc[q] + 0.23), -(s0 + e), o); return [o.x, y * sc[q], o.z]; }));
      const tri = (A, B, C) => { const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2]; let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; const l = Math.hypot(x, y, z) || 1; v.push(...A, ...B, ...C); for (let q = 0; q < 3; q++) { nr.push(x / l, y / l, z / l); const h = [A, B, C][q][1], a = 0.74 + 0.26 * clamp(h / 0.5, 0, 1); c.push(col.r * a, col.g * a, col.b * a); } };
      for (let q = 0; q < 3; q++) for (let j = 0; j < 6; j++) { const A = ring[q][j], B = ring[q][j + 1], C = ring[q + 1][j + 1], Q = ring[q + 1][j]; if (side < 0) { tri(A, Q, C); tri(A, C, B); } else { tri(A, B, C); tri(A, C, Q); } }
      for (const [R, f] of [[ring[0], side < 0], [ring[3], side > 0]]) for (let j = 1; j < 6; j++) f ? tri(R[0], R[j], R[j + 1]) : tri(R[0], R[j + 1], R[j]);
    }
    const g0 = new T.BufferGeometry(); g0.setAttribute('position', new T.Float32BufferAttribute(v, 3)); g0.setAttribute('color', new T.Float32BufferAttribute(c, 3)); g0.setAttribute('normal', new T.Float32BufferAttribute(nr, 3)); this.smooth(g0); const m = new T.Mesh(g0, this.m.pad); m.castShadow = m.receiveShadow = true; m.name = 'pads'; this.g.add(m);
  }
  smooth(g) { // 同一個位置、夾角小於 50 度的法線平均
    const p = g.attributes.position, n = g.attributes.normal, H = new Map(), src = n.array.slice(); for (let i = 0; i < p.count; i++) { const k = `${p.getX(i).toFixed(2)},${p.getY(i).toFixed(2)},${p.getZ(i).toFixed(2)}`; (H.get(k) || H.set(k, []).get(k)).push(i); }
    for (const l of H.values()) for (const i of l) { let x = 0, y = 0, z = 0; for (const j of l) { const a = src[j * 3], b = src[j * 3 + 1], c = src[j * 3 + 2]; if (a * src[i * 3] + b * src[i * 3 + 1] + c * src[i * 3 + 2] > 0.62) { x += a; y += b; z += c; } } const q = Math.hypot(x, y, z) || 1; n.setXYZ(i, x / q, y / q, z / q); }
  }

  // ───────── 看台 ─────────
  stands() {
    this.seats = [];
    // len 長、rows 幾排；放在彎或直線的外側
    const stand = (s, x, len, rows, c) => { const k = this.kitAt(s), o = this.at(s, x), side = Math.sign(x), ry = o.th + side * PI / 2; for (let i = -1; i <= 1; i++) { const q = this.at(s + i * len * 0.33, x + side * 1.5); this.put.push([q.x, q.z, len * 0.2 + 1.2]); } this.blob(o.x, o.z, len * 0.55, 0.3);
      k.at(mx(o.x, 0, o.z, 0, ry), q => { // 本地 +Z 面向賽道
        for (let i = 0; i < rows; i++) { const h = 0.55 + i * 0.6; q.add('pad', G.box(len, h, 1.05, 0.06), mx(0, h / 2, -i * 1.0), i % 2 ? '#fff0d6' : c, { ao: 0.15 }); for (let j = 0; j < Math.floor(len / 1.02); j++) { if (this.r() < 0.16) continue; const lx = (j - (Math.floor(len / 1.02) - 1) / 2) * 1.02 + (i % 2) * 0.3 - 0.15, C = Math.cos(ry), S = Math.sin(ry), lz = -i * 1.0; this.seats.push([o.x + lx * C + lz * S, h, o.z - lx * S + lz * C, ry + (this.r() - 0.5) * 0.5, 0.92]); } }
        const Hh = 0.55 + rows * 0.6 + 2.1, dz = -(rows - 1) / 2, n = Math.round(len / 1.3), w = (len + 1.2) / n; for (let i = 0; i < n; i++) { const X = (i - (n - 1) / 2) * w, C = i % 2 ? CREAM : c; q.add('cloth', new T.CylinderGeometry(rows * 0.95, rows * 0.95, w, 6, 1, true, PI / 2 - 0.72, 1.44).rotateZ(PI / 2), mx(X, Hh - rows * 0.95 + 0.6, dz), C); q.add('cloth', new T.CircleGeometry(w / 2, 8, PI, PI), mx(X, Hh - rows * 0.24 + 0.6, dz + rows * 0.63, 0), C); }
        for (const s1 of [-1, 1]) for (const z of [dz + rows * 0.55, dz - rows * 0.55]) q.add('gloss', G.cyl(0.1, 0.1, Hh, 8), mx(s1 * len * 0.49, Hh / 2, z), CREAM); for (let i = 0; i < n; i += 1) q.add('glow', G.ball(0.1, 5, 3), mx((i - (n - 1) / 2) * w, Hh - rows * 0.22 + 0.45, dz + rows * 0.66), BULB);
      }); };
    stand(4, 9.3, 21, 4, SKY); stand(-20, 9.3, 15, 4, PINK); stand(62, 9.4, 13, 4, MINT); stand(245, 10.5, 12, 3, ORANGE); stand(302, 9.6, 13, 4, GRAPE);
  }

  // ───────── 路邊的巨大玩具 ─────────
  toys() {
    const T1 = {
      duck: q => { q.add('gloss', G.ball(1.7, 22, 14), mx(0, 1.45, 0, 0, 0, 0, 1, 0.85, 1.2), '#ffd84a'); q.add('gloss', G.ball(1.15, 22, 14), mx(0, 3.35, 0.9), '#ffd84a'); q.add('gloss', G.ball(0.55, 14, 8), mx(0, 3.15, 2.05, 0, 0, 0, 1.3, 0.45, 1.1), ORANGE); q.add('gloss', G.cone(0.6, 1.4, 10), mx(0, 2, -1.95, -1), '#ffd84a'); for (const s of [-1, 1]) { q.add('gloss', G.ball(0.2, 10, 8), mx(s * 0.5, 3.65, 1.88), NAVY); q.add('gloss', G.ball(0.8, 14, 9), mx(s * 1.5, 1.6, -0.2, 0, 0, 0, 0.4, 0.7, 1.2), '#ffc62f'); } },
      donut: q => q.at(mx(0, 2.5, 0, 0.12), e => { e.add('gloss', G.tor(1.65, 0.8, 14, 30), null, '#e8a866'); e.add('gloss', G.tor(1.65, 0.82, 14, 30), mx(0, 0, 0.14, 0, 0, 0, 1.01, 1.01, 0.92), PINK); for (let i = 0; i < 26; i++) { const a = i * 2.39996, R = 1.65 + Math.sin(i * 3.7) * 0.45; e.add('gloss', G.cap(0.09, 0.24, 1, 5), mx(Math.cos(a) * R, Math.sin(a) * R, 0.14 + 0.77 * Math.sqrt(Math.max(0, 1 - ((R - 1.65) / 0.82) ** 2)), 0, 0, i * 1.7), CANDY[i % 6]); } }),
      ice: q => { q.add('gloss', G.cone(1.15, 3.4, 20), mx(0, 1.75, 0, PI), '#e9a95c'); for (let i = 0; i < 3; i++) q.add('gloss', G.tor(1.02 - i * 0.28, 0.08, 6, 20), mx(0, 3.05 - i * 0.85, 0, PI / 2), '#c98343'); q.add('gloss', G.ball(1.4, 20, 13), mx(0, 4.3, 0), '#ffb3d1'); q.add('gloss', G.tor(1.15, 0.34, 8, 20), mx(0, 3.75, 0, PI / 2), '#ffb3d1'); q.add('gloss', G.ball(1.05, 18, 12), mx(0, 5.85, 0), '#fff1cf'); q.add('gloss', G.ball(0.4, 12, 10), mx(0, 7, 0), RED); },
      gum: q => { q.add('gloss', G.lathe([[1.5, 0], [1.55, 0.3], [1.15, 0.6], [1.0, 1.9], [1.35, 2.3], [1.3, 2.45]], 22), null, RED); q.add('gloss', G.ball(1.75, 24, 16), mx(0, 3.75, 0), '#cfeefa'); for (let i = 0; i < 34; i++) { const y = 1 - (i + 0.5) / 34 * 1.75, R = Math.sqrt(1 - y * y), a = i * 2.39996; q.add('gloss', G.ball(0.4, 8, 6), mx(Math.cos(a) * R * 1.48, 3.75 - y * 0.0 + (y - 0.1) * 1.48, Math.sin(a) * R * 1.48), CANDY[(i * 3) % 7]); } q.add('gloss', G.lathe([[0.9, 5.2], [0.95, 5.4], [0.5, 5.7], [0.001, 5.75]], 20), null, RED); q.add('gloss', G.box(0.7, 0.8, 0.3, 0.1), mx(0, 1.25, 1.02), CREAM); },
      blocks: q => { [[-1.1, 0.9, 0, 0.2, SKY], [1.0, 0.9, 0.2, -0.25, RED], [0, 2.65, 0.1, 0.4, LEMON]].forEach(([x, y, z, a, c]) => { q.add('gloss', G.box(1.75, 1.75, 1.75, 0.22, 3), mx(x, y, z, 0, a), c); for (let i = 0; i < 4; i++) q.at(mx(x, y, z, 0, a + i * PI / 2), e => { e.add('gloss', new T.CircleGeometry(0.58, 20), mx(0, 0, 0.885), CREAM); e.add('gloss', new T.CircleGeometry(0.4, i % 2 ? 4 : 20), mx(0, 0, 0.9), c); }); }); q.add('gloss', G.ball(0.85, 20, 14), mx(-1.5, 2.6, 0.2), PINK); },
      ball: q => { for (let i = 0; i < 8; i++) q.add('gloss', new T.SphereGeometry(2.1, 4, 16, (i * TAU) / 8, TAU / 8), mx(0, 2.05, 0, 0.5, 0, 0.35), [RED, CREAM, SKY, CREAM, LEMON, CREAM, MINT, CREAM][i]); q.add('gloss', G.cyl(0.45, 0.45, 0.1, 16), mx(0, 2.05, 0, 0.5, 0, 0.35).multiply(mx(0, 2.08, 0)), CREAM); },
      gift: q => { [[0, 1.1, 0, 2.2, GRAPE, LEMON], [1.9, 0.75, 0.9, 1.5, MINT, RED], [0.1, 2.85, 0, 1.3, PINK, CREAM]].forEach(([x, y, z, w, c, c2]) => { q.add('gloss', G.box(w, w, w, 0.1, 2), mx(x, y, z), c); q.add('gloss', G.box(w * 1.08, w * 0.2, w * 1.08, 0.06), mx(x, y + w * 0.42, z), c); q.add('gloss', G.box(w * 0.18, w * 1.06, w * 1.1, 0.03), mx(x, y, z), c2); q.add('gloss', G.box(w * 1.1, w * 1.06, w * 0.18, 0.03), mx(x, y, z), c2); }); for (const s of [-1, 1]) q.add('gloss', G.tor(0.34, 0.12, 8, 16), mx(0.1 + s * 0.33, 3.75, 0, 0, 0, s * 0.5), CREAM); },
      pin: q => { for (const [x, z] of [[0, 0], [-1.3, -0.9], [1.3, -0.9]]) { q.add('gloss', G.lathe([[0.4, 0], [0.62, 0.9], [0.68, 1.4], [0.5, 2.2], [0.27, 2.75], [0.36, 3.2], [0.34, 3.5], [0.001, 3.72]], 18), mx(x, 0, z), CREAM); for (const y of [2.45, 2.75]) q.add('gloss', G.tor(0.34 - (y - 2.45) * 0.1, 0.07, 6, 18), mx(x, y, z, PI / 2), RED); } },
    };
    const big = (n, s, x, sc = 1, ya = 0) => { const side = Math.sign(x), t = x + 0; for (const d of [0, 2, -2, 4, -4, 6, -6]) for (const e of [0, 1.5, 3]) if (this.try(s + d, t + side * e, 2.2 * sc, (X, Z, th) => { this.blob(X, Z, 3 * sc, 0.4); this.kitAt(s).at(mx(X, 0, Z, 0, th + side * 0.95 * 1 + PI + ya * side - side * 0.4, 0, sc), T1[n]); }, 0, 1.4)) return; };
    const L = ['duck', 'gum', 'donut', 'ball', 'ice', 'blocks', 'pin', 'gift'], n = Math.round(this.road.L / 17); for (let i = 0; i < n; i++) { const s = 27 + i * 17, side = i % 2 ? -1 : 1; big(L[(i * 3 + (i >> 3)) % 8], s, side * (this.inner(s, side) > 0.025 ? 12.5 : 10.6), 0.95 + 0.35 * this.r()); }
  }

  // ───────── 看板：圖案、彎道箭頭 ─────────
  boards() {
    const W = 256, H = 144, cv = document.createElement('canvas'); cv.width = 1024; cv.height = 576; const c = cv.getContext('2d');
    const cell = (i, bg, fn) => { c.save(); c.translate((i % 4) * W, (i >> 2) * H); c.beginPath(); c.rect(0, 0, W, H); c.clip(); c.fillStyle = bg; c.fillRect(0, 0, W, H); c.translate(W / 2, H / 2); fn(); c.restore(); }, ci = (x, y, r, f) => { c.fillStyle = f; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); }, rays = (a, n = 16) => { c.fillStyle = a; for (let i = 0; i < n; i++) { c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, 200, (i * TAU) / n, ((i + 0.5) * TAU) / n); c.fill(); } };
    const paw = (x, y, s, f) => { c.fillStyle = f; c.beginPath(); c.ellipse(x, y + 12 * s, 24 * s, 19 * s, 0, 0, TAU); c.fill(); for (const [a, b, q] of [[-29, -6, 9], [-11, -22, 11], [11, -22, 11], [29, -6, 9]]) ci(x + a * s, y + b * s, q * s, f); }, star = (x, y, R, f) => { c.fillStyle = f; c.beginPath(); for (let i = 0; i < 10; i++) { const a = (i * PI) / 5 - PI / 2, q = i % 2 ? R * 0.5 : R; c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } c.fill(); }, poly = (f, ...p) => { c.fillStyle = f; c.beginPath(); p.forEach(q => c.lineTo(...q)); c.fill(); };
    const chev = (d, f) => { for (const x of [-76, 0, 76]) poly(f, [x - 34 * d, -58], [x + 2 * d, -58], [x + 38 * d, 0], [x + 2 * d, 58], [x - 34 * d, 58], [x + 2 * d, 0]); };
    cell(0, '#ff7eb6', () => { rays('#ff96c4'); paw(0, 0, 1.75, '#fff3dc'); }); cell(1, '#2c6fe0', () => { rays('#3f86f0'); ci(0, 0, 56, '#e79a00'); ci(0, 0, 50, '#ffc61a'); paw(0, 2, 0.95, '#e79a00'); }); cell(2, '#5fd6b7', () => { for (const [x, y] of [[-80, -34], [80, 34], [-86, 40], [84, -36]]) star(x, y, 20, '#fff3dc'); star(0, 4, 58, '#ff4d5e'); star(0, 4, 40, '#fff3dc'); }); cell(3, '#8f6bff', () => { rays('#9f80ff'); poly('#ffd23f', [18, -66], [-42, 10], [-6, 10], [-20, 66], [44, -14], [8, -14]); });
    cell(4, '#ffd23f', () => { ci(0, 0, 58, '#c97b3c'); ci(0, 0, 53, '#ff7eb6'); ci(0, 0, 19, '#ffd23f'); for (let i = 0; i < 14; i++) { c.save(); c.rotate(i * 2.4); c.fillStyle = ['#fff3dc', '#4cb8ff', '#5fd6b7'][i % 3]; c.fillRect(28 + (i % 3) * 6, -3, 13, 6); c.restore(); } }); cell(5, '#4cb8ff', () => { c.rotate(-0.3); c.fillStyle = '#fff3dc'; c.fillRect(-52, -14, 104, 28); for (const s of [-1, 1]) for (const y of [-15, 15]) ci(s * 56, y, 21, '#fff3dc'); }); cell(6, '#ff4d5e', () => { for (let i = -5; i < 6; i++) for (let j = -3; j < 3; j++) if ((i + j) % 2 === 0) { c.fillStyle = '#fff3dc'; c.fillRect(i * 26, j * 26, 26, 26); } ci(0, 0, 44, '#ff4d5e'); star(0, 3, 38, '#ffd23f'); }); cell(7, '#ff9838', () => { rays('#ffa753'); for (const s of [-1, 1]) ci(s * 24, -14, 30, '#fff3dc'); poly('#fff3dc', [-52, 0], [52, 0], [0, 58]); });
    cell(8, '#ffcf33', () => chev(-1, NAVY)); cell(9, '#ffcf33', () => chev(1, NAVY)); cell(10, '#fff3dc', () => { for (let i = 0; i < 11; i++) { c.fillStyle = i % 2 ? '#4cb8ff' : '#fff3dc'; c.fillRect(-W / 2 + i * 24, -H / 2, 24, H); } ci(0, 0, 50, '#fff3dc'); paw(0, 0, 1.2, '#ff7eb6'); });
    const t = new T.CanvasTexture(cv); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; const m = toy({ vertexColors: false, map: t, roughness: 0.5, key: 'tboard', u: { ...this.park.uL }, fsHead: 'uniform float uLamp;', fs: this.FD + 'totalEmissiveRadiance += diffuseColor.rgb * uLamp * .9;' }); this.own.push(m, t); const L = [];
    const board = (i, s, x, w, h, y, turn) => this.try(s, x, w * 0.36, (X, Z, th) => { const M = mx(X, 0, Z, 0, th + PI + Math.sign(x) * turn); this.blob(X, Z, w * 0.55, 0.3); this.kitAt(s).at(M, q => { q.add('gloss', G.box(w + 0.3, h + 0.3, 0.26, 0.12, 2), mx(0, y + h / 2, -0.15), i === 8 || i === 9 ? NAVY : CREAM); for (const a of [-1, 1]) q.add('gloss', G.cyl(0.11, 0.13, y + 0.2, 8), mx(a * w * 0.32, y / 2, -0.15), CREAM); }); const p = new T.PlaneGeometry(w, h).translate(0, y + h / 2, 0.0), uv = p.attributes.uv; for (let q = 0; q < 4; q++) uv.setXY(q, ((i % 4) + 0.02 + uv.getX(q) * 0.96) / 4, 1 - ((i >> 2) + 0.02 + (1 - uv.getY(q)) * 0.96) / 4); p.applyMatrix4(M); L.push(p); }, 0, 1.1);
    // 彎外的箭頭牌：排成一排指方向
    for (let s = 0; s < this.road.L; s += 5.2) { const kk = this.road.curve(s); if (Math.abs(kk) > 0.034) board(kk > 0 ? 8 : 9, s, Math.sign(kk) * 7.9, 2.5, 1.4, 0.95, 0.5); }
    let i = 0; for (let s = 12; s < this.road.L; s += 13) for (const side of [i % 2 ? 1 : -1, i % 2 ? -1 : 1]) { if (this.inside(s, side)) continue; const x = side * 8.9; if (board([0, 1, 2, 3, 4, 5, 6, 7, 10][i % 9], s, x, 3.7, 2.08, 1.3, 0.42)) { i++; break; } }
    const e = new T.Mesh(T.mergeGeometries(L), m); e.name = 'boards'; e.receiveShadow = true; this.g.add(e);
  }

  // ───────── 沿路一排一排的東西：旗、路燈、旗串、彩虹圈、棒棒糖、花叢 ─────────
  row() {
    const { road, hw, m } = this, L = road.L;
    // 彩虹圈隧道（西北彎）
    const hg = one(a => { const n = 30, W = hw + 1.15, H = 11.6, pts = []; for (let i = 0; i <= n; i++) { const t = PI * i / n; pts.push(V3(-Math.cos(t) * W * (1 + 0.1 * Math.sin(t)), Math.sin(t) ** 0.8 * H, 0)); } a(new T.TubeGeometry(new T.CatmullRomCurve3(pts), 40, 0.3, 8), null, '#ffffff'); for (const s of [-1, 1]) a(G.cyl(0.5, 0.62, 0.7, 14), mx(s * W, 0.35, 0), '#fff3dc'); }), hoop = this.flock(hg, m.hoop, { cast: true, r: 8, far: 140 }); const h0 = L * 0.615; for (let i = 0; i < 10; i++) { const p = this.at(h0 + i * 3.8, 0); hoop.add(mx(p.x, 0, p.z, 0, p.th), [RED, ORANGE, LEMON, MINT, SKY, GRAPE, PINK][i % 7]); for (const s of [-1, 1]) { const q = this.at(h0 + i * 3.8, s * (hw + 1.15)); this.put.push([q.x, q.z, 0.5]); } }
    this.hoops = [h0 - 4, h0 + 40];
    // 橫跨賽道的三角旗串
    const GP = 3.1, gg = one(a => { for (const s of [-1, 1]) { a(G.lathe([[0.34, 0], [0.3, 0.3], [0.13, 0.6], [0.1, 12.2]], 8), mx(s * (hw + GP), 0, 0), CREAM); a(G.ball(0.3, 10, 8), mx(s * (hw + GP), 12.3, 0), LEMON); a(G.tor(0.16, 0.07, 6, 10), mx(s * (hw + GP), 2, 0, PI / 2), RED); } const W = hw + GP, y = x => 11.9 - 1.3 * (1 - (x / W) ** 2); a(new T.TubeGeometry(new T.CatmullRomCurve3(Array.from({ length: 13 }, (_, i) => { const x = -W + i * W / 6; return V3(x, y(x), 0); })), 14, 0.035, 4), null, CREAM); for (let i = 0; i < 15; i++) { const x = (i - 7) * (W / 7.8), q = 0.4; const t = new T.BufferGeometry(); t.setAttribute('position', new T.Float32BufferAttribute([x - q, y(x - q), 0, x, y(x) - 1.05, 0, x + q, y(x + q), 0], 3)); t.setAttribute('normal', new T.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3)); a(t, null, [RED, LEMON, SKY, CREAM, PINK, MINT, GRAPE][i % 7]); } });
    { const p = gg.attributes.position, h = new Float32Array(p.count); for (let i = 0; i < p.count; i++) h[i] = Math.abs(p.getX(i)) < hw + 1.2 ? clamp(11.9 - 1.3 * (1 - (p.getX(i) / (hw + GP)) ** 2) - p.getY(i), 0, 1) : 0; gg.setAttribute('aH', new T.BufferAttribute(h, 1)); }
    const gan = this.flock(gg, m.penn, { cast: true, r: 9, far: 130, recv: false }), ok = s => { s = ((s % L) + L) % L; return s > 8 && s < L - 5 && [-6, 0, 6, 12].every(d => Math.abs(road.curve(s + d)) < 0.03) && !(s > this.hoops[0] - 6 && s < this.hoops[1] + 3) && [-1, 1].every(d => { const q = this.at(s, d * (hw + GP)); return this.free(q.x, q.z, 0.4, 0.6); }); };
    for (let s = 24; s < L - 8; s += 22) for (const d of [0, 2, -2, 4, -4, 6, -6, 8, -8, 10, -10]) if (ok(s + d)) { const p = this.at(s + d, 0); gan.add(mx(p.x, 0, p.z, 0, p.th)); for (const e of [-1, 1]) { const q = this.at(s + d, e * (hw + GP)); this.put.push([q.x, q.z, 0.4]); } break; }
    // 羽毛旗
    const fg = one(a => { a(G.cyl(0.05, 0.07, 3.9, 6), mx(0, 1.95, 0), '#ffffff'); const s = new T.PlaneGeometry(1, 3, 4, 7), p = s.attributes.position; for (let i = 0; i < p.count; i++) { const u = p.getX(i) + 0.5, v = p.getY(i) / 3 + 0.5; p.setXY(i, u * (0.62 + 0.5 * Math.sin(v * 2.6)) * (v > 0.98 ? 0.35 : 1), 0.95 + v * 3.1); } s.computeVertexNormals(); a(s, null, '#ffffff'); a(G.cyl(0.3, 0.34, 0.12, 10), mx(0, 0.06, 0), '#ffffff'); });
    const fl = this.flock(fg, m.wave, { cast: true, r: 2, far: 120, recv: false }); let c = 0; for (let s = 3; s < L; s += 14) for (const side of [-1, 1]) { const S = s + (side > 0 ? 7 : 0); if (this.inside(S, side)) continue; const col = CANDY[(c++ * 3) % 7]; for (const [d, e] of [[0, 3.05], [2, 3.05], [-2, 3.05], [4, 3.05], [-4, 3.05], [0, 4], [3, 4], [-3, 4]]) if (this.try(S + d, side * (hw + e), 0.35, (x, z, th) => fl.add(mx(x, 0, z, 0, side > 0 ? th : th + PI, 0, 1), col), 0, 0.65)) break; }
    // 路燈：燈頭伸到路面上方
    const lg = one(a => { a(G.lathe([[0.36, 0], [0.34, 0.16], [0.18, 0.3], [0.12, 0.6], [0.1, 5.2]], 9), null, '#3f8fe0'); a(G.tor(0.15, 0.055, 6, 12), mx(0, 1.3, 0, PI / 2), CREAM); a(new T.TubeGeometry(new T.QuadraticBezierCurve3(V3(0, 5.1, 0), V3(0, 6.2, 0), V3(0, 6.1, 1.5)), 8, 0.085, 6), null, '#3f8fe0'); a(G.lathe([[0.5, -0.1], [0.36, 0.14], [0.08, 0.3]], 12), mx(0, 5.95, 1.5), RED); a(G.ball(0.36, 12, 9), mx(0, 5.8, 1.5), '#ffdf8c'); });
    const la = this.flock(lg, m.lamp, { cast: true, r: 2, far: 130 }); for (let s = 14; s < L; s += 16) { const side = (Math.floor(s / 16) & 1) ? 1 : -1; for (const e of [side, -side]) if (!this.inside(s, e) && this.try(s, e * (hw + 2.1), 0.45, (x, z, th) => { la.add(mx(x, 0, z, 0, th)); this.blob(x, z, 0.8, 0.3); }, e * PI / 2, 0.7)) break; }
    // 棒棒糖
    const lo = one(a => { a(G.cyl(0.1, 0.1, 2.3, 8), mx(0, 1.15, 0), '#fff3dc'); for (let i = 0; i < 8; i++) a(new T.SphereGeometry(0.95, 3, 8, (i * TAU) / 8, TAU / 8).scale(1, 0.36, 1), mx(0, 2.95, 0, PI / 2), i % 2 ? '#ffffff' : '#fff3dc'); });
    const lol = this.flock(this.swirl(lo), m.toy, { cast: true, r: 2, far: 110 });
    const bg = one(a => { for (const [x, z, r] of [[-0.75, 0, 0.62], [0.05, 0.1, 0.78], [0.85, -0.05, 0.6]]) a(G.ball(r, 9, 6), mx(x, r * 0.62, z), '#37994f', { top: '#8bd45c' }); for (let i = 0; i < 9; i++) { const t = i * 2.4; a(G.ball(0.15, 5, 3), mx(-0.9 + i * 0.23, 0.72 + 0.32 * Math.sin(i * 0.4) + 0.12 * Math.sin(t), 0.42 * Math.cos(t)), [PINK, LEMON, CREAM][i % 3]); } });
    const bu = this.flock(bg, m.sway, { r: 2, far: 100 }); for (let s = 0; s < L; s += 2.6) for (const side of [-1, 1]) { const q = this.r(), S = s + this.r() * 2; if (q < 0.3) this.try(S, side * (hw + 2.5 + this.r() * 2.4), 0.9, (x, z, th) => bu.add(mx(x, 0, z, 0, th + PI / 2, 0, 0.85 + this.r() * 0.35)), 0, 1.2); else if (q < 0.46 && !this.inside(S, side)) this.try(S, side * (hw + 2.2 + this.r() * 2), 0.8, (x, z, th) => lol.add(mx(x, 0, z, 0, th + side * 0.3, 0, 0.75 + this.r() * 0.6), CANDY[Math.floor(this.r() * 7)]), 0, 1); }
    this.tr = this.treeSet();
    for (let s = 0; s < L; s += 4.2) for (const side of [-1, 1]) { const inn = this.inner(s, side) > 0.025; this.plant(s + this.r() * 3, side * (hw + (inn ? 7.5 : 4.6) + this.r() * 3)); }
  }
  swirl(g) { // 棒棒糖：隔片染成奶油白（頂點色），本色由每一支的顏色決定
    const p = g.attributes.position, c = g.attributes.color; for (let i = 0; i < p.count; i += 3) { const y = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3; if (y < 2.05) continue; const x = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3, a = Math.atan2(y - 2.95, x) + Math.hypot(y - 2.95, x) * 1.5, o = Math.floor(((a + 7) / TAU) * 8) & 1; for (let j = 0; j < 3; j++) o ? c.setXYZ(i + j, 1, 1, 1) : c.setXYZ(i + j, 1.7, 1.6, 1.5); } return g;
  }
  treeSet() {
    const tr = q => q(G.lathe([[0.32, 0], [0.2, 0.4], [0.18, 1.6]], 6), null, '#a8714a'), round = (A, B, fr) => one(a => { tr(a); a(G.ball(1.35, 13, 9), mx(0, 2.5, 0, 0, 0, 0, 1, 0.95, 1), A, { top: B }); a(G.ball(0.85, 9, 6), mx(0.8, 2.05, 0.35), A, { top: B }); a(G.ball(0.8, 9, 6), mx(-0.62, 2.95, -0.25), A, { top: B }); if (fr) for (let i = 0; i < 5; i++) { const t = i * 2.4; a(G.ball(0.16, 5, 4), mx(Math.cos(t) * 1.18, 2.5 + Math.sin(i * 1.9) * 0.6, Math.sin(t) * 1.18), i % 2 ? RED : ORANGE); } });
    const pine = one(a => { tr(a); for (let i = 0; i < 3; i++) a(G.lathe([[1.32, 0], [1.38, 0.14], [0.75, 0.75], [0.001, 1.45]].map(p => [p[0] * (1 - i * 0.22), p[1]]), 11), mx(0, 1.05 + i * 0.95, 0), '#2f9a63', { top: '#7fd07a' }); });
    return [round('#3da653', '#97d95f', true), pine, round('#ff9cc4', '#ffd0e2'), round('#5bb548', '#c2e66e')].map(g => this.flock(g, this.m.sway, { cast: true, r: 2.5, far: 170 }));
  }
  plant(s, x, big = 1) { const sc = (1 + this.r() * 0.6) * big; return this.try(s, x, 1.35 * sc, (X, Z) => { const i = [0, 1, 2, 3, 0, 2][Math.floor(this.r() * 6)]; this.tr[i].add(mx(X, 0, Z, 0, this.r() * 6, 0, sc)); this.blob(X, Z, 1.8 * sc, 0.42); }, 0, 1.6); }

  // ───────── 觀眾和氣球 ─────────
  crowd() {
    const { road, hw, r } = this, S = this.seats, stand = (s, x, w = 0) => { const o = this.at(s, x); if (this.free(o.x, o.z, 0.42, 0.62)) { this.put.push([o.x, o.z, 0.34]); S.push([o.x, 0, o.z, o.th + Math.sign(x) * PI / 2 + w + (r() - 0.5) * 0.5, 0.95 + r() * 0.2]); } };
    const seg = (a, b, side, rows) => { for (let q = 0; q < rows; q++) for (let s = a + q * 0.5; s < b; s += 1.04) if (r() > 0.1 + q * 0.16) stand(s + (r() - 0.5) * 0.2, side * (hw + 1.35 + q * 0.95), side * 0.5); };
    seg(-30, 24, -1, 2); seg(14, 26, 1, 2); for (let i = 0; i < 24; i++) { const s = 34 + i * 13.2 + r() * 4, side = r() < 0.5 ? -1 : 1; if (s < road.L - 34) seg(s, s + 4 + r() * 4, side, 2); }
    this.pets = PETS.map(id => this.flock(this.park.petLo[id].clone(), this.park.crowdM, { r: 1, far: 44, extra: true })); const FAR = ['#f39a4a', '#fdf4e6', '#f6dcc0', '#ffc4d6', '#ffd84a', '#4d86d8', '#cfc8cc', '#74cf5c'], fl = this.flock(one(a => { a(G.lathe([[0.001, 0.02], [0.32, 0.12], [0.3, 0.42], [0.001, 0.62]], 6), null, '#ffffff'); a(G.ball(0.41, 7, 5), mx(0, 0.84, 0), '#ffffff'); for (const e of [-1, 1]) { a(G.cone(0.14, 0.4, 3), mx(e * 0.22, 1.25, 0), '#ffffff'); a(new T.CircleGeometry(0.075, 4), mx(e * 0.16, 0.88, 0.4), '#2b3150'); } }), this.park.crowdM, { r: 1, near: 44.001, far: 120, extra: true }); // 44 格以外換成一種簡單的替身，用顏色分種類
     let p = -1; for (const [x, y, z, w, sc] of S) { let i = Math.floor(r() * 8); if (i === p) i = (i + 3) % 8; p = i; const M = mx(x, y, z, 0, w, 0, sc), a = r(), b = r(); this.pets[i].add(M, '#ffffff', a, b); fl.add(M, FAR[i], a, b); }
    const b = this.flock(this.park.ballM.geometry, this.m.balloon, { r: 2, far: 110 }); b.shared = true; for (let s = 6; s < road.L; s += 11) { const side = r() < 0.5 ? -1 : 1; for (const e of [side, -side]) if (!this.inside(s, e) && this.try(s, e * (hw + 2.2), 0.5, (x, z) => { for (let i = 0; i < 7; i++) { const a = i * 2.4, R = Math.sqrt(i / 7) * 0.42, k = 1.25 + r() * 0.3; b.add(mx(x, 0.2, z, Math.sin(a) * R * 0.8, 0, -Math.cos(a) * R * 0.8, k, k * (1.1 - R * 0.3), k), CANDY[(i * 3 + Math.floor(s)) % 7]); } }, 0, 0.75)) break; }
  }
  // ───────── 外圍：補滿草地上的空白 ─────────
  scatter() {
    const { r, road } = this; for (let i = 0; i < 900; i++) { const s = r() * road.L, side = r() < 0.72 ? 1 : -1, q = 12 + r() ** 1.3 * 48; const o = this.at(s, side * q); if (this.dist(o.x, o.z) < Math.min(q - 1.5, 28)) continue; this.plant(s, side * q, 1.1); }
  }

  finish() {
    const { g, M, m } = this; for (const k of this.kits) k.build({ ...M, pad: m.pad, gloss: m.gloss, cloth: m.cloth }, { parent: g }); for (const e of g.children) if (e.name === 'glow') e.castShadow = false;
    const v = [], c = [], ix = []; for (const [x, z, R, a] of this.blobs) { const o = v.length / 3; v.push(x, 0.012, z); c.push(0.02, 0.05, 0.1, a); for (let i = 0; i < 12; i++) { const t = (i * TAU) / 12; v.push(x + Math.sin(t) * R, 0.012, z + Math.cos(t) * R); c.push(0.02, 0.05, 0.1, 0); ix.push(o, o + 1 + i, o + 1 + ((i + 1) % 12)); } } const b = new T.BufferGeometry(); b.setAttribute('position', new T.Float32BufferAttribute(v, 3)); b.setAttribute('color', new T.Float32BufferAttribute(c, 4)); b.setIndex(ix); const bm = new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }); this.own.push(bm); g.add(new T.Mesh(b, bm));
    for (const f of this.flocks) f.build(g);
    const p = this.park; this.bits = [...p.pets.map(o => [o, 0, -5, 15]), [p.crowdS, 0, -5, 15], [p.miniG, -13.9, -11, 4], [p.cupG, 13.9, -11, 4], [p.bigG, 23.5, -33, 7], [p.dropM, 0, -13.9, 3], [p.swanG, 27, 11, 5], [p.whG, 40, -84, 10]].map(([o, x, z, R]) => ({ o, x, z, R, v: o.visible })); // 樂園裡一整組的東西：鏡頭看不到就不畫
  }
  // s：鏡頭在賽道的哪裡（只是參考，實際照鏡頭的位置決定畫哪些）；fin：最後衝刺
  update(dt, time, { fin = false } = {}) {
    this.uFin.value = damp(this.uFin.value, fin ? 1 : 0, 4, dt); const c = this.s.views[0].cam, e = c.matrixWorld.elements, p = c.position; let fx = -e[8], fz = -e[10]; const l = Math.hypot(fx, fz) || 1; fx /= l; fz /= l;
    if (Math.hypot(p.x - this.cx, p.z - this.cz) < 0.8 && Math.abs(fx - this.fx) + Math.abs(fz - this.fz) < 0.02) return; this.cx = p.x; this.cz = p.z; this.fx = fx; this.fz = fz;
    const tan = Math.tan((c.fov * PI) / 360) * c.aspect; for (const f of this.flocks) f.cull(p.x, p.z, fx, fz, tan * 1.08);
    for (const b of this.bits) { const dx = b.x - p.x, dz = b.z - p.z, f = dx * fx + dz * fz; b.o.visible = b.v && f > -b.R && Math.abs(dx * fz - dz * fx) < Math.max(f, 0) * tan * 1.08 + b.R * 1.6; }
  }
  dispose() { this.s.scene.remove(this.g); for (const f of this.flocks) { if (!f.shared) f.geo.dispose(); f.im?.dispose(); } const sh = new Set(this.flocks.map(f => f.geo)); this.g.traverse(o => { if (o.geometry && !sh.has(o.geometry)) o.geometry.dispose(); }); for (const q of this.own) q.dispose(); for (const b of this.bits) b.o.visible = b.v; this.park.open(null); if (this.wasHid) this.park.show(false); }
}
