// 「達摩木頭人」的 3D 美術：參道（Court）、大達摩（Daruma）、十個假名燈籠（Row）、驚嘆號（Marks）、往外擴的同心圓（Burst）、視線（Gaze）。
// 規則檔（games/daruma.js）不能直接 import 這個檔，一律從 view(V) 的 V.DR 拿（看 core/show.js 的 kit()）。最方便的用法是 Scene：一次建好全部，每格 update(dt, time, s)。
// 座標：場地中心在原點，達摩坐在北邊場外 z = −hd − 1.15，燈籠架在它後面 z = −hd − 3.2。全部材質共用、只編一次（once），一次只會有一個 Scene 活著。
// 做法：地板、達摩身上的金線與臉的輪廓、燈籠的紙和字都在著色器裡畫；眉毛、鬍子、眼睛是立體的零件，表情靠移動和縮放。
import { T, SHARED } from './stage.js';
import { toy, G, Kit, mx, NOISE } from './geo.js';
import { TAU, sat, clamp, lerp, smooth, back, damp, easeOut, noise } from './util.js';

const PI = Math.PI, C1 = new T.Color(), V1 = new T.Vector3(), V2 = new T.Vector3(), UP = new T.Vector3(0, 1, 0), O = new T.Object3D(), M0 = new T.Matrix4().makeScale(0, 0, 0);
const CREAM = '#fff3dc', INK = '#241a2e', GOLD = '#ffc61a', KANA = [...'だるまさんがころんだ'], NK = KANA.length;
const lin = hex => { C1.set(hex); return `vec3(${C1.r.toFixed(4)}, ${C1.g.toFixed(4)}, ${C1.b.toFixed(4)})`; }, U = v => ({ value: v });
const bag = new Map(), once = (k, fn) => { if (!bag.has(k)) { const v = fn(); (v.userData ||= {}).shared = true; bag.set(k, v); } return bag.get(k); }; // 共用資源：第一次用到才建，之後一直留著
const free = g => g.traverse(o => { if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); });
const mats = () => once('mats', () => ({ matte: toy({ roughness: 0.8 }), gloss: toy({ roughness: 0.32, key: 'g' }) }));
const veil = (fs, u, o = {}) => new T.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, toneMapped: false, premultipliedAlpha: true, side: T.DoubleSide, uniforms: { uTime: SHARED.uTime, ...u }, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: `uniform float uTime; varying vec2 vUv; ${fs}`, ...o });
const tube = (pts, r, n = 20, taper = 0) => { const c = new T.CatmullRomCurve3(pts.map(p => new T.Vector3(...p))), g = new T.TubeGeometry(c, n, r, 10); if (taper) { const P = g.attributes.position, q = new T.Vector3(); for (let i = 0; i <= n; i++) { c.getPointAt(i / n, q); const k = lerp(1, Math.sin(PI * clamp(i / n, 0.06, 0.94)) ** 0.6, taper); for (let j = 0; j <= 10; j++) { const v = i * 11 + j; P.setXYZ(v, q.x + (P.getX(v) - q.x) * k, q.y + (P.getY(v) - q.y) * k, q.z + (P.getZ(v) - q.z) * k); } } g.computeVertexNormals(); } return g; };

// ───────── 假名的字圖：5 × 2 格，第 11、12 格是「福」（肚子上的字）。字型晚一點到就重畫 ─────────
const CELL = 256;
function kanaTex() {
  return once('kana', () => {
    const c = document.createElement('canvas'); c.width = CELL * 6; c.height = CELL * 2; const q = c.getContext('2d'), t = new T.CanvasTexture(c); t.colorSpace = T.NoColorSpace; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = T.LinearMipmapLinearFilter;
    const draw = () => { q.fillStyle = '#000'; q.fillRect(0, 0, c.width, c.height); q.fillStyle = q.strokeStyle = '#fff'; q.textAlign = 'center'; q.textBaseline = 'middle'; q.lineJoin = 'round'; q.lineWidth = 9; q.font = `900 ${CELL * 0.82}px "YLY", sans-serif`; KANA.concat('福').forEach((k, i) => { const x = (i < 10 ? i % 5 : 5) * CELL + CELL / 2, y = (i < 10 ? Math.floor(i / 5) : 0) * CELL + CELL * 0.53; q.fillText(k, x, y); q.strokeText(k, x, y); }); t.needsUpdate = true; };
    draw(); document.fonts?.load?.('900 40px "YLY"', KANA.join('') + '福').then(draw).catch(() => {}); return t;
  });
}

// ═════════ 參道 ═════════
const uC = { uSz: U(new T.Vector4(8, 5.2, 4.2, -4.2)), uE: U(new T.Vector4()), uK: U(new T.Vector4()), uGl: U(0), uFr: U(0) }; // uE：兩道視線的落點；uK：x 盯著看、y 可以走、z 最後衝刺、w 視線亮度；uGl：摸到達摩時終點閃一下
const PAW = 'float paw(vec2 p){ float d = length(p * vec2(.86, 1.) - vec2(0., -.12)) - .30; d = min(d, length(p - vec2(-.38, .16)) - .125); d = min(d, length(p - vec2(-.14, .38)) - .14); d = min(d, length(p - vec2(.14, .38)) - .14); return min(d, length(p - vec2(.38, .16)) - .125); }';
const floorMat = () => once('floor', () => toy({ vertexColors: false, roughness: 0.86, rim: 0.12, key: 'dr-floor', world: true, u: uC, fsHead: `uniform vec4 uSz, uE, uK; uniform float uGl, uFr; ${PAW}`, fs: `{
  vec2 p = vW.xz; float w = fwidth(p.x) + .004, ax = abs(p.x); vec3 em = vec3(0.);
  /* 石板：大塊、錯縫、縫裡有一點青苔 */
  vec2 q = p / vec2(1.9, 1.2); q.x += .5 * mod(floor(q.y), 2.); vec2 e = (.5 - abs(fract(q) - .5)) * vec2(1.9, 1.2), id = floor(q); float j = min(e.x, e.y), h = h21(id); vec2 cr = max(.16 - e, 0.); j = min(j, .16 - length(cr));
  vec3 st = mix(vec3(.70, .625, .52), vec3(.80, .73, .62), h); st = mix(st, vec3(.70, .66, .68), step(.86, h) * .5); st *= .96 + .08 * vn(p * 2.6); vec3 c = mix(mix(vec3(.42, .43, .28), vec3(.50, .45, .36), vn(p * 1.7)), st, smoothstep(.03, .035 + w * 1.5, j));
  /* 兩側：耙過的白砂 */
  float side = smoothstep(uSz.x - .82 - w, uSz.x - .82 + w, ax); vec3 sand = vec3(.86, .82, .74) * (.93 + .07 * sin((ax + .10 * sin(p.y * 1.3)) * 26.)); c = mix(c, sand, side); c = mix(c, vec3(.50, .44, .40), smoothstep(.07 + w, .07, abs(ax - uSz.x + .84)));
  /* 往北走的腳印：可以走的時候一排一排往前亮 */
  if (p.y < uSz.z - .5 && p.y > uSz.w + .4 && side < .5) { float cw = 3.2, ix = floor(p.x / cw + .5), iy = floor(p.y / 1.05); vec2 k = vec2(p.x - ix * cw, p.y - (iy + .5) * 1.05); k.x -= (mod(iy, 2.) * 2. - 1.) * .22; float d = paw(vec2(k.x, -k.y) / .40), wv = fract(uTime * .75 + iy * .16); float on = 1. - smoothstep(0., w * 3., d); c = mix(c, c * .80, on * .55); em += vec3(1., .74, .26) * on * uK.y * (.10 + .75 * smoothstep(.55, 1., wv) * smoothstep(1., .92, wv)); }
  /* 起點：奶油色的帶子＋深藍線 */
  float zs = p.y - uSz.z; c = mix(c, vec3(.90, .84, .72) * (.95 + .05 * step(.5, fract(p.x * .5))), smoothstep(-w, w, zs)); c = mix(c, vec3(.12, .17, .42), smoothstep(.10 + w, .10, abs(zs)));
  /* 終點：金色的青海波，越過注連繩就到了 */
  float zg = uSz.w - p.y; if (zg > -.2 && p.y > -uSz.y - .5) { float v = p.y / .34, ro = 0.; vec2 sc = vec2(p.x / .68, v); float best = 9.; for (int i = 0; i < 3; i++) { float ry = ceil(sc.y) + float(i) - 0., rx = floor(sc.x + .5 * mod(ry, 2.)) + .5 - .5 * mod(ry, 2.); vec2 o = vec2(sc.x - rx, (sc.y - ry) * .5); float r = length(o) * 2.; if (r < 1.) { best = r; } } float rg = best > 1. ? 1. : best, fw = fwidth(p.x) * 3.2 + .03; float ln = max(smoothstep(.12 + fw, .12, abs(rg - .90)), max(smoothstep(.09 + fw, .09, abs(rg - .55)), smoothstep(.16 + fw, .16, rg))); vec3 au = mix(vec3(.92, .60, .13), vec3(1., .86, .48), ln); float m = smoothstep(-w, w, zg); c = mix(c, au, m); em += vec3(1., .62, .14) * m * (.10 + uK.y * (.10 + .08 * sin(uTime * 5.)) + uK.z * .15 + uGl * .9); }
  if (p.y < -uSz.y - .42) { float fy = p.y / .55, k = h21(vec2(floor(fy), 3.)); c = mix(vec3(.50, .27, .15), vec3(.60, .35, .19), k) * mix(.6, 1., smoothstep(.0, .06, fract(fy))); } /* 達摩坐的木台 */
  /* 盯著看：一道紅色從達摩那邊往南一口氣罩下來，全場都是「不能動」的範圍；uFr：罩到哪了（0～1） */
  float ed = smoothstep(2.6, -.4, min(uSz.x - ax, uSz.y - abs(p.y))), fz = -uSz.y - 1. + uFr * (uSz.y * 2. + 3.), rk = uK.x * smoothstep(0., .5, fz - p.y); c = mix(c, c * vec3(.86, .40, .42), rk); em += vec3(1., .05, .04) * rk * (.10 + ed * .38 * (.75 + .25 * sin(uTime * 14.))) + vec3(1., .50, .28) * uK.x * smoothstep(.7, .1, abs(fz - p.y)) * step(uFr, .995) * .9;
  for (int i = 0; i < 2; i++) { vec2 o = (p - (i == 0 ? uE.xy : uE.zw)) * vec2(1., 1.15); float r = length(o), a = (smoothstep(1.32, 1.20, r) * .20 + smoothstep(.09, .03, abs(r - 1.26)) * .85 + smoothstep(.07, .02, abs(r - .62)) * .22) * uK.w; em += mix(vec3(1., .84, .42), vec3(1., .30, .16), smoothstep(1.05, 1.26, r)) * a; }
  diffuseColor.rgb = c; totalEmissiveRadiance += em; }` }));
const uFire = U(new T.Color(1, 1, 1)), fireMat = () => once('fire', () => { const m = new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false }); m.userData.noCast = true; return m; });
export class Court {
  constructor({ hw = 8, hd = 5.2, z0 = 4.2, z1 = -4.2 } = {}) {
    this.g = new T.Group(); this.hw = hw; this.hd = hd; uC.uSz.value.set(hw, hd, z0, z1 + 0.8); /* 金色的終點區比注連繩往南一點：走到繩子前面就摸得到 */ this.s = { watch: 0, go: 0, fin: 0, look: 0, gl: 0 }; uC.uK.value.set(0, 0, 0, 0);
    const shp = [new T.PlaneGeometry(hw * 2 + 0.5, hd * 2 + 0.8), new T.PlaneGeometry(12.6 * Math.min(1.16, hw / 8), 3.6).translate(0, hd + 0.4 + 1.8, 0)], fl = new T.Mesh(T.mergeGeometries(shp).rotateX(-PI / 2).translate(0, 0.006, 0), floorMat()); fl.receiveShadow = true; fl.name = 'floor'; this.g.add(fl);
    const k = new Kit(5), fire = new Kit(6), LX = hw + 0.62, nz = 4; // 石燈籠：兩側各四座，最靠鏡頭的那座矮一點
    for (const s of [-1, 1]) for (let i = 0; i < nz; i++) { const z = lerp(-hd + 0.6, hd - 1.2, i / (nz - 1)), m = mx(s * LX, 0, z, 0, 0, 0, i === nz - 1 ? 0.86 : 1); k.at(m, k2 => { const S1 = '#a9a6ad', S2 = '#c4c0c0'; k2.add('matte', G.cyl(0.33, 0.4, 0.2, 6), mx(0, 0.1, 0), S1).add('matte', G.cyl(0.14, 0.2, 0.62, 12), mx(0, 0.48, 0), S2, { ao: 0.25 }).add('matte', G.cyl(0.36, 0.2, 0.17, 6), mx(0, 0.86, 0), S1); for (let q = 0; q < 6; q++) { const a = (q * PI) / 3 + PI / 6; k2.add('matte', G.box(0.09, 0.4, 0.09, 0.02), mx(Math.sin(a) * 0.27, 1.13, Math.cos(a) * 0.27, 0, a), S2); } k2.add('matte', G.lathe([[0.02, 0.36], [0.12, 0.32], [0.28, 0.17], [0.56, 0.05], [0.58, -0.03], [0.4, -0.05]], 6), mx(0, 1.38, 0), S1).add('matte', G.ball(0.12, 12, 9), mx(0, 1.8, 0, 0, 0, 0, 1, 1.2, 1), S2).add('matte', G.puff(0.2, 1, 0.2, i + 2), mx(0.12, 1.5, 0.1, 0, 0, 0, 1, 0.35, 0.8), '#6fa845'); }); fire.at(m, f => f.add('fire', G.cyl(0.235, 0.235, 0.38, 6), mx(0, 1.13, 0), '#ffffff')); }
    // 注連繩：兩根朱紅柱子中間一條粗麻繩，掛著白色的紙垂
    const PX = hw - 0.05, z = z1, sagY = x => 1.5 - 0.2 * (1 - (x / PX) ** 2), fat = x => lerp(0.5, 1.75, Math.max(0, Math.cos((x / PX) * PI * 0.5)) ** 1.1); /* fat：中間粗、兩頭細 */
    for (const s of [-1, 1]) k.add('gloss', G.cyl(0.13, 0.16, 1.62, 16), mx(s * PX, 0.81, z), '#e8472f').add('gloss', G.cyl(0.18, 0.2, 0.22, 16), mx(s * PX, 0.11, z), INK).add('gloss', G.lathe([[0, 0.16], [0.19, 0.03], [0.19, -0.05], [0, -0.06]], 16), mx(s * PX, 1.66, z), INK);
    const rope = new T.Group(), N = 170, m3 = toyRope(), rk = new Kit(8); for (let t = 0; t < 3; t++) { const cv = new T.CatmullRomCurve3(Array.from({ length: N + 1 }, (_, i) => { const x = lerp(-PX, PX, i / N), a = i * 0.36 + (t * TAU) / 3, f = 0.085 * fat(x); return new T.Vector3(x, sagY(x) + Math.cos(a) * f, z + Math.sin(a) * f); })), g = new T.TubeGeometry(cv, N, 0.095, 7), P = g.attributes.position, q = new T.Vector3(); for (let i = 0; i <= N; i++) { cv.getPointAt(i / N, q); const f = fat(q.x); for (let j = 0; j <= 7; j++) { const v = i * 8 + j; P.setXYZ(v, q.x + (P.getX(v) - q.x) * f, q.y + (P.getY(v) - q.y) * f, q.z + (P.getZ(v) - q.z) * f); } } rk.add('rope', g, null, ['#e9c983', '#d3a552', '#f4dda2'][t]); }
    // 紙垂：清楚的之字形（三片錯開的平行四邊形），垂直往下掛
    const zig = new T.Shape(); [[-0.17, 0], [0.13, 0.0], [0.13, -0.24], [0.27, -0.24], [0.19, -0.52], [0.33, -0.52], [0.08, -0.98], [0.06, -0.64], [-0.09, -0.64], [-0.03, -0.36], [-0.17, -0.36]].forEach((q, i) => (i ? zig.lineTo(...q) : zig.moveTo(...q))); const zg = new T.ExtrudeGeometry(zig, { depth: 0.03, bevelEnabled: false });
    const ns = hw > 9 ? 6 : 4; for (let i = 0; i < ns; i++) { const x = lerp(-PX, PX, (i + 0.5) / ns), y = sagY(x) - 0.13 * fat(x); rk.add('rope', zg, mx(x - 0.05, y, z + 0.12), '#fffdf8'); if (i) { const x2 = lerp(-PX, PX, i / ns), y2 = sagY(x2) - 0.13 * fat(x2); rk.add('rope', G.cone(0.17, 0.5, 10), mx(x2, y2 - 0.3, z, PI, 0, 0), '#e2bd6d').add('rope', G.cyl(0.12, 0.12, 0.1, 10), mx(x2, y2 - 0.1, z), '#e8472f'); } }
    rk.build({ rope: m3 }, { parent: rope }); this.rope = rope; k.build(mats(), { parent: this.g }); fire.build({ fire: fireMat() }, { parent: this.g, cast: false, recv: false }); this.g.add(rope);
  }
  flash() { this.s.gl = 1; uR.uW.value.x = 1; }
  shake(x) { uR.uW.value.set(1, x); }
  update(dt, time, { watch = 0, go = 0, fin = 0, look = 0, ex = [0, 0, 0, 0] } = {}) {
    const s = this.s; s.watch = damp(s.watch, watch, watch > s.watch ? 24 : 9, dt); s.go = damp(s.go, go, 10, dt); s.fin = damp(s.fin, fin, 4, dt); s.look = damp(s.look, look, 16, dt); s.gl = Math.max(0, s.gl - dt * 2.2); s.fr = watch ? Math.min(1, (s.fr || 0) + dt / 0.24) : s.watch < 0.05 ? 0 : s.fr; uC.uFr.value = s.fr || 0; uC.uK.value.set(s.watch, s.go, s.fin, s.look); uC.uE.value.set(...ex); uC.uGl.value = s.gl; uR.uW.value.x = Math.max(0, uR.uW.value.x - dt * 1.3);
    const f = 1.25 + 0.2 * noise(time * 6), w = s.watch; fireMat().color.setRGB(lerp(1.75, 2.1, w) * f, lerp(0.92, 0.16, w) * f, lerp(0.32, 0.1, w) * f);
  }
  dispose() { this.g.parent?.remove(this.g); free(this.g); }
}
const uR = { uW: U(new T.Vector2(0, 0)) }, toyRope = () => once('rope', () => toy({ roughness: 0.75, key: 'dr-rope', side: T.DoubleSide, u: uR, vsHead: 'uniform vec2 uW;', vs: 'float wz = exp(-abs(position.x - uW.y) * .35) * uW.x; transformed.y += sin(uTime * 26. + position.x * 2.) * .16 * wz; transformed.z += sin(uTime * 1.6 + position.x * 1.7) * .07 * max(1.3 - position.y, 0.) + sin(uTime * 21.) * .1 * wz;', fsN: 'totalEmissiveRadiance += diffuseColor.rgb * (.05 + .30 * step(.75, diffuseColor.b));' }));

// ═════════ 大達摩 ═════════
const H = 3.0, RAD = 1.62, MY = 1.28, FZ = 0.95; // 高、最胖的半徑、最胖的高度、前後壓扁
const br = y => { const u = y < MY ? (MY - y) / MY : (y - MY) / (H - MY), e = y < MY ? 2.7 : 2.25; return RAD * Math.max(0, 1 - Math.min(1, u) ** e) ** (1 / e); };
const fz = (x, y) => Math.sqrt(Math.max(0, br(y) ** 2 - x * x)) * FZ, on = (x, y, d = 0) => [x, y, fz(x, y) + d]; // 臉上 (x, y) 那一點在身體表面的位置
const facing = (x, y, d = 0) => { const e = 0.02; V1.set(-(fz(x + e, y) - fz(x - e, y)) / (2 * e), -(fz(x, y + e) - fz(x, y - e)) / (2 * e), 1).normalize(); O.position.set(...on(x, y, d)); O.up.set(0, 1, 0); O.lookAt(V1.add(O.position)); O.updateMatrix(); return O.matrix.clone(); }; // 貼著表面、+Z 朝外的矩陣
const uD = { uMap: null, uA: U(new T.Vector4()) }; // uA：x 發火、y 閃光、z 害羞（腮紅）
const bodyMat = () => once('body', () => { uD.uMap = U(kanaTex()); return toy({ vertexColors: false, roughness: 0.34, rim: 1.25, key: 'dr-body', u: uD, vsHead: 'varying vec3 vO;', vs: 'vO = position;', fsHead: `varying vec3 vO; uniform sampler2D uMap; uniform vec4 uA; ${PAW} float gG;
  float seg(vec2 p, vec2 c, float r, float a0, float a1){ vec2 q = p - c; float a = atan(q.y, q.x), m = clamp(a, a0, a1); return length(q - r * vec2(cos(m), sin(m))); }`, fs: `{ vec3 o = vO; float w = fwidth(o.y) + fwidth(o.x) + .003; vec3 red = mix(${lin('#e0202c')}, vec3(.98, .012, .012), uA.x), c = red; gG = 0.; vec3 au = ${lin('#ffc83a')};
  c *= mix(.72, 1.04, smoothstep(.0, 1.5, o.y)); vec2 p = vec2(abs(o.x), o.y);
  /* 身上的金線：左右各兩道往下捲的弧 */
  float side = min(abs(seg(p, vec2(1.35, .30), .62, 1.3, 3.0)) - .045, abs(seg(p, vec2(1.42, .26), .36, 1.2, 3.1)) - .038); float g = smoothstep(w, -w, side);
  if (o.z > 0.) { vec2 f = o.xy - vec2(0., 1.78); float d = (length(f / vec2(1.10, .84)) - 1.) * .9; d = max(d, .33 - length(f - vec2(0., 1.02))); float rm = 0.;
    c = mix(c, c * .62, smoothstep(.22, .06, d)); g = max(g, smoothstep(w, -w, abs(d - .055) - .05)); vec3 sk = mix(${lin('#ffe3c2')}, vec3(1., .60, .46), uA.x * .4); sk = mix(sk, vec3(1., .42, .36), smoothstep(.27, .12, length((vec2(abs(f.x), f.y) - vec2(.80, -.27)) * vec2(1., 1.15))) * (.55 + .3 * uA.z)); float fa = smoothstep(w, -w, d); c = mix(c, sk, fa); g *= 1. - fa; gG = fa * .10;
    vec2 k = (o.xy - vec2(0., .56)) / vec2(.86, .80) + .5; if (k.x > 0. && k.x < 1. && k.y > 0. && k.y < 1.) g = max(g, smoothstep(.35, .6, texture2D(uMap, vec2((5. + k.x) / 6., .5 + k.y * .5)).r)); }
  else { vec2 f = vec2(-o.x, o.y - 1.72); float r = length(f); g = max(g, smoothstep(w, -w, abs(r - .80) - .05)); g = max(g, smoothstep(w, -w, paw((f + vec2(0., .06)) / .92) * .92)); } /* 背後：金色的肉球圓徽 */
  c = mix(c, au, g); gG += g * .22; diffuseColor.rgb = c; }`, fsN: 'totalEmissiveRadiance += diffuseColor.rgb * (gG + uA.x * .07 + uA.y * .16);' }); });
const skin = (k, c, o = {}) => once('sk' + k, () => toy({ vertexColors: false, color: c, roughness: 0.3, rim: 0.8, key: 'dr-' + k, ...o }));
export class Daruma {
  constructor() {
    this.g = new T.Group(); const b = (this.b = new T.Group()); this.g.add(b); // g：位置；b：轉、壓扁、搖（原點在底部）
    const prof = []; for (let i = 0; i <= 44; i++) { const t = i / 44, y = H * (0.5 - 0.5 * Math.cos(PI * t)); prof.push([Math.max(0.001, br(y)), y]); } const body = new T.Mesh(G.lathe(prof, 64).scale(1, 1, FZ), bodyMat()), add = (geo, mat, cast = false) => { const m = new T.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = false; b.add(m); return m; }; body.geometry.computeVertexNormals(); body.castShadow = true; body.receiveShadow = true; b.add(body);
    const ink = skin('ink', INK), merge = l => T.mergeGeometries(l.map(q => { const e = q.index ? q.toNonIndexed() : q; for (const k of Object.keys(e.attributes)) if (k !== 'position' && k !== 'normal') e.deleteAttribute(k); return e; }));
    const EX = 0.45, EY = 1.88; this.EY = EY;
    this.brow = [-1, 1].map(s => { const c = on(s * 0.56, 2.34, 0.03), g = tube([[0.15, 2.28], [0.3, 2.42], [0.58, 2.48], [0.86, 2.38], [1.02, 2.18]].map(([x, y]) => { const q = on(s * x, y, 0.05); return [q[0] - c[0], q[1] - c[1], q[2] - c[2]]; }), 0.115, 22, 0.75), m = add(g, ink); m.position.set(...c); m.userData.c = c; m.userData.s = s; return m; });
    this.stache = add(merge([-1, 1].flatMap(s => [tube([[0.07, 1.46], [0.26, 1.38], [0.5, 1.27], [0.78, 1.28], [0.93, 1.44], [0.84, 1.57]].map(([x, y]) => on(s * x, y, 0.07)), 0.095, 26, 0.8), tube([[0.12, 1.07], [0.24, 0.99], [0.4, 0.99]].map(([x, y]) => on(s * x, y, 0.03)), 0.06, 10, 0.8)])), ink);
    add(G.ball(0.13, 18, 12).applyMatrix4(facing(0, 1.60, 0.07).multiply(mx(0, 0, 0, 0, 0, 0, 1.15, 0.85, 0.8))), skin('nose', '#ffb98f'));
    const pair = fn => merge([-1, 1].map(s => fn(s))), pv = q => q.translate(0, -EY, 0), eye = s => facing(s * EX, EY, 0);
    this.open = new T.Group(); this.open.position.y = EY; b.add(this.open); const op = (g, m) => { const e = new T.Mesh(g, m); this.open.add(e); return e; };
    op(pv(pair(s => G.ball(0.35, 28, 18).applyMatrix4(eye(s).multiply(mx(0, 0, -0.02, 0, 0, 0, 1, 1.04, 0.42))))), skin('eyeW', '#fffdf6', { fsN: 'totalEmissiveRadiance += diffuseColor.rgb * .22;' })); op(pv(pair(s => G.tor(0.335, 0.045, 8, 36).applyMatrix4(eye(s).multiply(mx(0, 0, 0.035, 0, 0, 0, 1, 1.04, 1))))), ink);
    this.pupil = op(pv(pair(s => G.ball(0.165, 22, 14).applyMatrix4(eye(s).multiply(mx(0, 0, 0.125, 0, 0, 0, 1, 1, 0.3))))), ink); this.glint = op(pv(pair(s => G.ball(0.062, 12, 8).applyMatrix4(eye(s).multiply(mx(0.065, 0.075, 0.182, 0, 0, 0, 1, 1, 0.4))))), once('glint', () => new T.MeshBasicMaterial({ color: '#ffffff', toneMapped: false })));
    const lid = d => pair(s => tube([-0.28, -0.15, 0, 0.15, 0.28].map(x => on(s * EX + x, EY + d * (0.12 - x * x * 3), 0.035)), 0.05, 14, 0.4)); this.shut = add(lid(-1), ink); this.happy = add(lid(1), ink);
    this.mouth = add(G.ball(0.2, 20, 14), skin('mouth', '#7a1420')); const mm = facing(0, 1.20, -0.02); mm.decompose(this.mouth.position, this.mouth.quaternion, V2); this.mq = 0;
    this.vein = add(merge([0, 1, 2, 3].map(i => tube([[0.06, 0.2, 0], [0.075, 0.085, 0], [0.2, 0.06, 0]].map(([x, y, z]) => { const a = (i * PI) / 2; return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a), z]; }), 0.034, 8)).map(g => g.applyMatrix4(facing(0.62, 2.74, 0.04).multiply(mx(0, 0, 0, 0, 0, 0, 1.5))))), skin('vein', '#ffd23f', { fsN: 'totalEmissiveRadiance += diffuseColor.rgb * .6;' }));
    this.S = { yaw: 0, sq: 0, sqv: 0, tilt: 0, tv: 0, roll: 0, rv: 0, wide: 0, fire: 0, hot: 0, hop: 0, side: 1, lx: 0, ly: 0, fl: 0 }; this.face = 'shut'; this.joy = 0; this.steam = 0;
  }
  beat(i) { const s = this.S; s.sqv -= 2.6; s.rv += (i % 2 ? 1 : -1) * 1.1; this.mq = 1; } // 數一個字：點一下頭、左右晃
  pat(x = 0) { const s = this.S; s.tv -= 5.2; s.rv += clamp(-x, -1, 1) * 2.4; s.sqv -= 3; this.joy = 0.7; } // 被摸到：像不倒翁一樣晃
  spin() { this.S.side *= -1; this.S.sqv += 7; this.S.hop = 1; }
  zap() { this.S.fl = 1; this.S.sqv += 3; } // 抓到人：眼睛一亮
  // s：{ mode: 'count' 背對大家數數｜'turn' 轉身｜'watch' 盯著看｜'back' 轉回去｜'idle' 笑嘻嘻面對大家, u 轉身的進度 0～1, look: [x, z] 看哪裡, fin 發火, lit 數到第幾個字 }
  update(dt, time, s = {}) {
    const S = this.S, m = s.mode || 'idle', w = m === 'watch' || m === 'turn', h = Math.min(dt, 1 / 30);
    for (const [k, v, K, D] of [['sq', 'sqv', 260, 13], ['tilt', 'tv', 60, 2.6], ['roll', 'rv', 70, 3.2]]) { S[v] += (-K * S[k] - D * S[v]) * h; S[k] += S[v] * h; }
    const u = sat(s.u ?? 1), antic = m === 'count' && s.lit >= 8 ? -0.16 * (s.lit - 7) * S.side * -1 : 0; let yaw = m === 'count' ? PI + antic * 0.5 : m === 'turn' ? PI * (1 - back(u)) : m === 'back' ? PI * smooth(0, 1, u) : 0;
    const L = s.look; if (w && L) { S.lx = damp(S.lx, clamp((L[0] - this.g.position.x) / 9, -1, 1), 12, dt); S.ly = damp(S.ly, clamp((L[1] - this.g.position.z - 5) / 7, -1, 1), 12, dt); } else { S.lx = damp(S.lx, 0, 8, dt); S.ly = damp(S.ly, 0, 8, dt); } if (m === 'watch') yaw += S.lx * 0.42; if (m === 'idle') yaw += Math.sin(time * 0.8) * 0.12; S.yaw = (m === 'watch' || m === 'idle') && Math.abs(yaw - S.yaw) < 1.2 ? damp(S.yaw, yaw, 18, dt) : yaw;
    S.hop = Math.max(0, S.hop - dt * 3.6); S.fire = damp(S.fire, s.fin ? 1 : 0, 3, dt); S.fl = Math.max(0, S.fl - dt * 2.4); this.joy = Math.max(0, this.joy - dt); this.mq = Math.max(0, this.mq - dt * 6);
    const b = this.b, br2 = 0.012 * Math.sin(time * 2.4), q = clamp(S.sq + br2, -0.3, 0.35), sh = s.fin && !w ? Math.sin(time * 47) * 0.012 : 0; b.rotation.set(clamp(S.tilt, -0.3, 0.3), S.yaw * (S.side > 0 ? 1 : -1), clamp(S.roll, -0.3, 0.3), 'XZY'); if (m === 'watch' || m === 'idle') b.rotation.y = S.yaw; b.scale.set(1 - q * 0.5, 1 + q, 1 - q * 0.5); b.position.set(sh, Math.sin(PI * S.hop) * 0.32, 0);
    if (w) this.joy = 0; /* 盯人的時候一律瞪眼：剛被摸到也只晃一下，不笑，免得跟「不要動」打架 */ const face = this.joy > 0 ? 'happy' : w ? 'open' : m === 'idle' ? (time % 3.4 > 3.2 ? 'shut' : s.fin ? 'open' : 'happy') : 'shut'; S.wide = damp(S.wide, face === 'open' ? 1 : 0, face === 'open' ? 26 : 30, dt); this.open.visible = face === 'open'; this.shut.visible = face === 'shut'; this.happy.visible = face === 'happy';
    const pop = 1 + 0.16 * S.hop + S.fl * 0.12; this.open.scale.set(pop, pop * lerp(0.4, 1, S.wide), 1.02); const jx = w ? noise(time * 21) * 0.012 : 0; this.pupil.position.set(S.lx * 0.13 + jx, -0.05 - S.ly * 0.09, 0); this.glint.position.copy(this.pupil.position); this.pupil.scale.setScalar(1); const an = w ? 0.34 : S.fire * 0.24 - (face === 'happy' ? 0.16 : 0);
    for (const e of this.brow) { const { c, s: d } = e.userData; e.rotation.z = damp(e.rotation.z, d * an, 20, dt); e.position.set(c[0], c[1] + (face === 'open' ? 0.07 + S.hop * 0.08 : this.mq * 0.05), c[2]); }
    const mo = w ? 0.42 : m === 'count' ? 0.35 + this.mq * 0.8 : face === 'happy' ? 0.85 : 0.3; this.mouth.scale.set(w ? 1.15 : face === 'happy' ? 1.3 : 0.85, mo, 0.45); this.vein.visible = S.fire > 0.4; this.vein.scale.setScalar(1); uD.uA.value.set(S.fire, S.fl, this.joy > 0 ? 1 : 0, 0);
  }
  top(out, k = 1) { this.b.updateWorldMatrix(true, false); return out.set(0, H * k, 0).applyMatrix4(this.b.matrixWorld); }
  eye(i, out) { this.b.updateWorldMatrix(true, false); return out.set((i ? 1 : -1) * 0.47, this.EY, fz(0.47, this.EY) + 0.1).applyMatrix4(this.b.matrixWorld); }
  dispose() { this.g.parent?.remove(this.g); free(this.g); }
}

// ═════════ 十個假名燈籠（架子、紫色布幕、坐墊也在這裡） ═════════
const GAP = 1.0, uL = { uMap: null, uL: U(new Float32Array(NK)), uB: U(new Float32Array(NK)), uW: U(0), uQ: U(0) }; // uQ：最後三個要不要變成橘紅色警告（一口氣數完的那種不預警）；uL：每個亮多少；uB：剛亮的彈跳；uW：回頭了，全部變紅
const lampMat = () => once('lamp', () => { uL.uMap = U(kanaTex()); return toy({ roughness: 0.62, rim: 0.5, key: 'dr-lamp', u: uL, vsHead: `attribute vec3 aK; varying vec3 vO; varying float vI, vP; varying float vL, vF; uniform float uL[${NK}], uB[${NK}], uW, uQ; varying float vH;`, vs: `{ int i = int(aK.x + .5); vI = aK.x; vP = aK.y; vL = uL[i]; vF = uB[i]; vO = position - vec3(aK.z, 0., 0.); float sw = sin(uTime * 1.7 + aK.x * 1.1) * .035 + sin(uTime * 34. + aK.x) * .03 * uW; vH = step(6.5, aK.x) * uQ; float hot = vH * vL * (1. - uW), b = uB[i] + hot * (.42 + .22 * sin(uTime * 30.)); vec3 q = vO; q.xz *= 1. + b * .26; q.y = (q.y + .5) * (1. + b * .16) - .5; q.x += (q.y - .75) * sw; q.z += (q.y - .75) * (b * -.22); transformed = q + vec3(aK.z, 0., 0.); }`,
  fsHead: 'varying vec3 vO; varying float vI, vP, vL, vF; varying float vH; uniform sampler2D uMap; uniform float uW; float gE;', fs: `{ gE = 0.; if (vP > .5) { float rb = .90 + .10 * smoothstep(-.4, .4, sin(vO.y * 46.)); vec2 k = vec2(vO.x / .84, vO.y / 1.12) + .5; float i = floor(vI + .5), t = 0.; if (vO.z > 0. && k.x > 0. && k.x < 1. && k.y > 0. && k.y < 1.) t = smoothstep(.34, .62, texture2D(uMap, vec2((mod(i, 5.) + k.x) / 6., (1. - floor(i / 5.) + k.y) * .5)).r);
    vec3 off = vec3(.80, .74, .63), lit = mix(vec3(1., .50, .10), vec3(1., .78, .34), smoothstep(.55, .0, length(vO.xy))), rd = mix(vec3(.80, .02, .02), vec3(.98, .05, .03), smoothstep(.55, .0, length(vO.xy))); lit = mix(lit, mix(vec3(.98, .14, .01), vec3(1., .36, .05), smoothstep(.55, .0, length(vO.xy))), vH); vec3 c = mix(mix(off, lit, vL), rd, uW) * rb; vec3 ik = mix(mix(vec3(.035, .055, .20), mix(vec3(.17, .02, .03), vec3(1., .95, .80), vH), vL), vec3(1., .95, .82), uW); c = mix(c, ik, t); diffuseColor.rgb = c; gE = mix(vL * mix(1.05, .6, vH) * (1. + vF * 1.4) * (1. - t * .94 * (1. - vH)), .42 + t * .5, uW); } }`, fsN: 'totalEmissiveRadiance += diffuseColor.rgb * gE;' }); });
export class Row {
  constructor({ cz = 2.05 } = {}) { // cz：坐墊（達摩坐的地方）在架子前面多遠
    this.g = new T.Group(); this.L = uL.uL.value; this.B = uL.uB.value; this.L.fill(0); this.B.fill(0); uL.uW.value = 0; uL.uQ.value = 0; const l = [], X = i => (i - (NK - 1) / 2) * GAP, put = (geo, i, p, y, c) => { const g = (geo.index ? geo.toNonIndexed() : geo).translate(0, y, 0); g.deleteAttribute('uv'); const n = g.attributes.position.count, a = new Float32Array(n * 3), k = new Float32Array(n * 3); C1.set(c); for (let j = 0; j < n; j++) { a.set([X(i), 0, 0].map((v, q) => [i, p, X(i)][q]), j * 3); k.set([C1.r, C1.g, C1.b], j * 3); } g.translate(X(i), 0, 0); g.setAttribute('aK', new T.BufferAttribute(a, 3)); g.setAttribute('color', new T.BufferAttribute(k, 3)); l.push(g); };
    for (let i = 0; i < NK; i++) { const pr = []; for (let j = 0; j <= 13; j++) { const y = -0.6 + (j / 13) * 1.2, r = 0.475 * (1 - Math.abs(y / 0.73) ** 3) ** 0.5; pr.push([r, y]); } put(G.lathe(pr, 22), i, 1, 0, '#ffffff'); put(G.cyl(0.31, 0.31, 0.1, 14), i, 0, 0.63, INK); put(G.cyl(0.31, 0.29, 0.1, 14), i, 0, -0.63, INK); put(G.cyl(0.025, 0.025, 0.34, 6), i, 0, 0.8, INK); put(G.cyl(0.035, 0.09, 0.2, 8), i, 0, -0.76, '#e8472f'); }
    this.m = new T.Mesh(T.mergeGeometries(l), lampMat()); this.m.castShadow = true; this.m.position.set(0, 4.1, 0.5); this.g.add(this.m);
    const k = new Kit(9), W = 5.65; for (const s of [-1, 1]) k.add('gloss', G.cyl(0.17, 0.2, 5.0, 16), mx(s * W, 2.5, 0.25), '#5b2f2a').add('gloss', G.cyl(0.27, 0.32, 0.4, 16), mx(s * W, 0.2, 0.25), INK).add('gloss', G.cyl(0.215, 0.215, 0.14, 16), mx(s * W, 3.0, 0.25), GOLD).add('gloss', G.box(0.13, 0.13, 1.1, 0.03), mx(s * W, 4.55, 0.35), '#5b2f2a');
    k.add('gloss', G.box(W * 2 + 1.5, 0.24, 0.3, 0.06), mx(0, 4.98, 0.5), '#e8472f').add('gloss', G.box(W * 2 + 1.9, 0.15, 0.56, 0.05), mx(0, 5.17, 0.5), INK).add('gloss', G.box(W * 2, 0.15, 0.15, 0.04), mx(0, 3.32, 0.1), '#5b2f2a'); for (const s of [-1, 1]) k.add('gloss', G.box(0.17, 0.28, 0.34, 0.04), mx(s * (W + 0.75), 4.98, 0.5), GOLD);
    k.add('matte', G.box(3.7, 0.34, 2.9, 0.15, 4), mx(0, 0.17, cz), '#6b46b8').add('matte', G.box(3.45, 0.2, 2.65, 0.1, 3), mx(0, 0.38, cz), '#8a63d6'); for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.add('gloss', G.ball(0.13, 12, 9), mx(sx * 1.82, 0.3, cz + sz * 1.42), GOLD).add('matte', G.cone(0.12, 0.3, 10), mx(sx * 1.95, 0.14, cz + sz * 1.52), GOLD); /* 坐墊：紫色、四角金色流蘇 */
    k.build(mats(), { parent: this.g });
    const cg = new T.PlaneGeometry(W * 2 - 0.3, 2.75, 48, 4), P = cg.attributes.position; for (let i = 0; i < P.count; i++) P.setZ(i, Math.sin(P.getX(i) * 3.4) * 0.09); cg.computeVertexNormals(); this.cloth = new T.Mesh(cg, once('cloth', () => toy({ vertexColors: false, roughness: 0.85, rim: 0.5, side: T.DoubleSide, key: 'dr-cloth', u: { uLw: uL.uW }, vsHead: 'varying vec2 vQ;', vs: 'vQ = position.xy; transformed.z += sin(uTime * 1.8 + position.x * 1.2) * .06 * (1.4 - position.y);', fsHead: `varying vec2 vQ; uniform float uLw; ${PAW}`, fs: `{ vec2 q = vQ; float w = fwidth(q.x) + .004; vec3 c = mix(vec3(.13, .085, .34), vec3(.27, .02, .13), uLw * .7); float st = step(.5, fract(q.x / 2.3)); vec3 cr = vec3(.86, .80, .70); c = mix(c, cr * mix(vec3(1.), vec3(.8, .45, .45), uLw * .7), smoothstep(1.02 - w, 1.02 + w, q.y) + smoothstep(-1.12 + w, -1.12 - w, q.y)); vec2 k = vec2(mod(q.x + 1.15, 2.3) - 1.15, q.y + .02); float d = abs(length(k) - .56) - .05; d = min(d, paw(k / .78) * .78); c = mix(c, cr * mix(vec3(1.), vec3(.9, .5, .45), uLw * .7), smoothstep(w, -w, d) * .9); diffuseColor.rgb = c; }` }))); this.cloth.position.set(0, 1.92, 0.27); this.cloth.castShadow = this.cloth.receiveShadow = true; this.g.add(this.cloth);
  }
  beat(i) { this.B[i] = 1; }
  x(i) { return (i - (NK - 1) / 2) * GAP; }
  update(dt, time, { lit = 0, watch = 0, warn = 0 } = {}) { uL.uQ.value = warn; for (let i = 0; i < NK; i++) { this.L[i] = damp(this.L[i], i < lit ? 1 : 0, i < lit ? 40 : 9, dt); this.B[i] = Math.max(0, this.B[i] - dt * 4.2); } uL.uW.value = damp(uL.uW.value, watch ? 1 : 0, watch ? 30 : 9, dt); }
  dispose() { this.g.parent?.remove(this.g); free(this.g); }
}

// ═════════ 視線：從眼睛打到地上的兩道光 ═════════
const uG = { uK: U(0) };
export class Gaze {
  constructor() { this.g = new T.Group(); const cg = new T.CylinderGeometry(0.16, 1.22, 1, 28, 1, true).translate(0, -0.5, 0).rotateX(-PI / 2), m = once('beam', () => veil('uniform float uK; void main(){ float a = uK * mix(.07, .20, clamp(vUv.y, 0., 1.)) * smoothstep(.98, .62, vUv.y); gl_FragColor = vec4(vec3(1., .74, .36) * a, 0.); }', uG)); this.m = [0, 1].map(() => { const e = new T.Mesh(cg, m); e.renderOrder = 6; e.frustumCulled = false; this.g.add(e); return e; }); this.k = 0; this.p = [0, 0, 0, 0]; }
  update(dt, daruma, k, ex) { this.k = damp(this.k, k, k > this.k ? 18 : 22, dt); uG.uK.value = this.k; this.g.visible = this.k > 0.01; if (!this.g.visible) return; this.m.forEach((e, i) => { daruma.eye(i, V1); e.position.copy(V1); V2.set(ex[i * 2], 0, ex[i * 2 + 1]); const d = V1.distanceTo(V2); e.up.copy(UP); e.lookAt(V2); e.scale.set(1, 1, d); }); }
  dispose() { this.g.parent?.remove(this.g); free(this.g); }
}

// ═════════ 達摩背後往外擴的同心圓：回頭是一圈深藍、摸到是三圈金色 ═════════
// 注意：這裡不要畫任何放射狀的條紋（紅底上的放射線會讓人聯想到旭日旗）
const uB = { uT: U(2), uG: U(0) };
export class Burst {
  constructor() { this.g = new T.Mesh(new T.PlaneGeometry(1, 1), once('burst', () => veil(`uniform float uT, uG; float ring(float r, float t, float w){ float R = .36 + .56 * (1. - (1. - t) * (1. - t)), px = fwidth(r) + .002, h = w * (1. - t) + .004; return smoothstep(h + px, h - px, abs(r - R)) * step(0., t) * smoothstep(1., .55, t); } void main(){ float r = length(vUv * 2. - 1.), u = clamp(uT, 0., 1.); if (uG < .5) { float a = ring(r, u, .055) * .8; gl_FragColor = vec4(vec3(.045, .06, .22) * a, a); return; }
    float a = max(ring(r, u, .026), max(ring(r, u * 1.25 - .18, .020) * step(.144, u), ring(r, u * 1.5 - .38, .015) * step(.254, u))); a *= .75; gl_FragColor = vec4(vec3(1.25, .74, .10) * a, a); }`, uB, { depthTest: false }))); /* 不管深度，圓才不會被布幕和繪馬切成一段一段 */ this.g.renderOrder = 4; this.g.frustumCulled = false; this.t = 9; this.life = 0.5; }
  fire(gold = false) { this.t = 0; this.life = gold ? 0.8 : 0.45; uB.uG.value = gold ? 1 : 0; }
  update(dt, cam) { this.t += dt; const u = this.t / this.life; uB.uT.value = u; this.g.visible = u < 1; if (cam) this.g.quaternion.copy(cam.quaternion); this.g.scale.set(10.5, 10.5, 1); }
  dispose() { this.g.parent?.remove(this.g); free(this.g); }
}

// ═════════ 頭上的紅色驚嘆號（最多八個，一次畫完） ═════════
export class Marks {
  constructor(max = 8) {
    const drop = (r, h) => G.lathe([[0.001, 0], [r * 0.62, 0.03], [r * 0.7, 0.08], [r, h * 0.86], [r * 0.82, h * 0.97], [0.001, h]], 18), k = new Kit(3); k.add('m', drop(0.155, 0.62), mx(0, 0.32, 0, 0, 0, 0, 1, 1, 0.8), '#ff2436').add('m', G.ball(0.135, 16, 12), mx(0, 0.13, 0), '#ff2436').add('m', drop(0.225, 0.76), mx(0, 0.25, -0.13, 0, 0, 0, 1, 1, 0.35), '#fffaf0').add('m', G.ball(0.205, 18, 12), mx(0, 0.13, -0.13, 0, 0, 0, 1, 1, 0.35), '#fffaf0'); const m = once('mark', () => toy({ roughness: 0.3, transparent: true, key: 'dr-mark', fsN: 'totalEmissiveRadiance += diffuseColor.rgb * .3;' })), g = k.build({ m }).children[0].geometry;
    this.g = new T.InstancedMesh(g, m, max); this.g.frustumCulled = false; this.g.instanceMatrix.setUsage(T.DynamicDrawUsage); this.t = new Float32Array(max).fill(9); this.g.renderOrder = 8; this.max = max; this.g.count = max; for (let i = 0; i < max; i++) this.g.setMatrixAt(i, M0);
  }
  hit(i) { if (i < this.max) this.t[i] = 0; }
  // at(i, out) 回傳頭頂的位置
  update(dt, cam, at) { let any = false; for (let i = 0; i < this.max; i++) { const t = (this.t[i] += dt); if (t > 1.1) { this.g.setMatrixAt(i, M0); continue; } any = true; const k = back(sat(t / 0.16)) * (1 - smooth(0.95, 1.1, t)) * 2.4; at(i, O.position); O.position.y += 0.12 + Math.abs(Math.sin(t * 13)) * 0.12 * (1 - t); O.quaternion.copy(cam.quaternion); O.rotateZ(Math.sin(t * 38) * 0.16 * (1 - t)); O.scale.setScalar(Math.max(0.001, k)); O.updateMatrix(); this.g.setMatrixAt(i, O.matrix); } this.g.instanceMatrix.needsUpdate = true; this.g.visible = any; }
  dispose() { this.g.parent?.remove(this.g); this.g.geometry.dispose(); this.g.dispose(); }
}

// ═════════ 憋住的汗：頭兩側往外飛的大顆汗滴（從背後也看得到） ═════════
export class Sweat {
  constructor(max = 8) { this.max = max; this.per = 4; const k = new Kit(4), drop = (r, z, c) => k.add('m', G.lathe([[0.001, -r], [r * 0.72, -r * 0.7], [r, 0], [r * 0.72, r * 0.75], [r * 0.25, r * 1.7], [0.001, r * 2.15]], 14), mx(0, z ? -0.015 : 0, z, 0, 0, 0, 1, 1, z ? 0.3 : 0.8), c); drop(0.115, 0, '#5cc8ff'); drop(0.155, -0.09, '#173a7a'); k.add('m', G.ball(0.034, 8, 6), mx(-0.04, 0.03, 0.09), '#ffffff'); const m = once('sweat', () => toy({ roughness: 0.15, transparent: true, key: 'dr-sweat', fsN: 'totalEmissiveRadiance += diffuseColor.rgb * .55;' })); this.g = new T.InstancedMesh(k.build({ m }).children[0].geometry, m, max * this.per); this.g.frustumCulled = false; this.g.renderOrder = 7; this.g.instanceMatrix.setUsage(T.DynamicDrawUsage); this.t = new Float32Array(max); for (let i = 0; i < max * this.per; i++) this.g.setMatrixAt(i, M0); }
  // on(i)：第 i 隻是不是在憋；at(i, out)：頭頂的位置
  update(dt, cam, on, at) {
    let any = false; for (let i = 0; i < this.max; i++) { const o = on?.(i); this.t[i] = o ? this.t[i] + dt : 0; if (o) at(i, V2); for (let j = 0; j < this.per; j++) { const id = i * this.per + j, s = j % 2 ? 1 : -1, t = this.t[i] / 0.62 - (j >> 1) * 0.5 - (j % 2) * 0.12 - (i % 3) * 0.1; if (!o || t < 0) { this.g.setMatrixAt(id, M0); continue; } any = true; const u = t % 1; O.position.set(s * (0.46 + u * 0.5), -0.22 + u * 1.0 - u * u * 0.85 - (j >> 1) * 0.1, 0.15).applyQuaternion(cam.quaternion).add(V2); O.quaternion.copy(cam.quaternion); O.rotateZ(s * lerp(0.9, 2.1, u) * 1.0); O.scale.setScalar(Math.max(0.001, back(sat(u / 0.25)) * (1 - smooth(0.75, 1, u)) * 1.05)); O.updateMatrix(); this.g.setMatrixAt(id, O.matrix); } }
    this.g.visible = any; if (any) this.g.instanceMatrix.needsUpdate = true;
  }
  dispose() { this.g.parent?.remove(this.g); this.g.geometry.dispose(); this.g.dispose(); }
}

// ═════════ 繪馬：達摩兩旁的木牌，寫著摸到一次幾枚（黃金時間換成 +8） ═════════
const uM = { uOn: U(0) };
export class Ema {
  constructor(a = 5, b = 8) {
    this.g = new T.Group(); this.k = 0; const m = once('ema' + a + b, () => { const c = document.createElement('canvas'); c.width = 512; c.height = 256; const q = c.getContext('2d'), t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; const draw = () => { [[a, '#f0cf94', '#7a2418'], [b, '#ffcf33', '#c8141e']].forEach(([v, bg, ink], i) => { q.fillStyle = bg; q.fillRect(i * 256, 0, 256, 256); q.font = '150px "YLY Num", "YLY", sans-serif'; q.textAlign = 'center'; q.textBaseline = 'middle'; q.lineJoin = 'round'; q.lineWidth = 26; q.strokeStyle = '#fffaf0'; q.strokeText('+' + v, i * 256 + 124, 142); q.fillStyle = ink; q.fillText('+' + v, i * 256 + 124, 142); }); t.needsUpdate = true; }; draw(); document.fonts?.load?.('40px "YLY Num"', '+58').then(draw).catch(() => {}); return toy({ vertexColors: false, map: t, roughness: 0.6, rim: 0.5, key: 'dr-ema', u: uM, fsHead: 'uniform float uOn;', fsN: 'totalEmissiveRadiance += diffuseColor.rgb * (.10 + uOn * .28);' }); });
    this.m = m; const sh = new T.Shape(); [[-0.72, -0.5], [0.72, -0.5], [0.72, 0.3], [0, 0.66], [-0.72, 0.3]].forEach((q, i) => (i ? sh.lineTo(...q) : sh.moveTo(...q))); const f = new T.ShapeGeometry(sh), uv = f.attributes.uv, P = f.attributes.position; for (let i = 0; i < P.count; i++) uv.setXY(i, (P.getX(i) / 1.44 + 0.5) * 0.5, clamp((P.getY(i) + 0.5) / 1.16, 0, 1)); this.uv0 = Float32Array.from(uv.array);
    const kk = new Kit(11), L = []; this.b = [-1, 1].map(s => { const b = new T.Group(); b.position.set(s * 3.25, 0, 0); this.g.add(b); const e = new T.Mesh(f, m); e.position.set(0, 1.42 + 0.055, 0.155); e.rotation.x = -0.35; b.add(e); this.face = f; L.push(e); return b; });
    for (const s of [-1, 1]) kk.at(mx(s * 3.25, 0, 0), q => { q.add('gloss', new T.ExtrudeGeometry(sh, { depth: 0.08, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.07, bevelSegments: 2 }), mx(0, 1.42, 0.0, -0.35), '#8a3a24'); q.add('gloss', G.cyl(0.07, 0.09, 1.2, 12), mx(0, 0.55, -0.1), '#5b2f2a').add('gloss', G.cyl(0.24, 0.28, 0.14, 16), mx(0, 0.07, -0.1), INK); }); kk.build(mats(), { parent: this.g });
  }
  set(on) { if (this.on === on) return; this.on = on; this.k = 1; const uv = this.face.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, this.uv0[i * 2] + (on ? 0.5 : 0)); uv.needsUpdate = true; }
  update(dt, time) { this.k = Math.max(0, this.k - dt * 1.6); uM.uOn.value = damp(uM.uOn.value, this.on ? 1 : 0, 5, dt); const q = 1 + 0.35 * Math.sin(PI * this.k) + (this.on ? 0.04 * Math.sin(time * 7) : 0); this.g.scale.setScalar(1); for (const b of this.b) b.scale.setScalar(q * (this.on ? 1.12 : 1)); }
  dispose() { this.g.parent?.remove(this.g); free(this.g); }
}

// ═════════ 全部擺在一起 ═════════
// update(dt, time, s)：s = { ph 節奏的階段, pt 這個階段過了幾秒, pT 這個階段多長, lit 亮到第幾個字, warn 最後三個燈籠要不要變橘紅, fin, hold(i) 第 i 隻是不是在憋, at(i, out) 第 i 隻毛孩的頭頂 }。事件用 beat(i)、turn()、caught(i, x, z)、touch(x)
export class Scene {
  constructor({ hw = 8, hd = 5.2, z0 = 4.2, z1 = -4.2, stage, fx } = {}) {
    this.g = new T.Group(); this.hw = hw; this.hd = hd; this.stage = stage; this.fx = fx; this.court = new Court({ hw, hd, z0, z1 }); const k = (this.k = Math.min(1.16, hw / 8)); /* 場地變大、鏡頭變遠：達摩和燈籠跟著放大 */ this.row = new Row({ cz: 2.05 / k }); this.daruma = new Daruma(); this.gaze = new Gaze(); this.burst = new Burst(); this.marks = new Marks(); this.sweat = new Sweat(); this.ema = new Ema(); this.ema.g.position.set(0, 0, -hd - 0.55); this.row.g.position.set(0, 0, -hd - 3.2); this.row.g.scale.setScalar(k); this.daruma.g.position.set(0, 0.4 * k, -hd - 1.15); this.daruma.g.scale.setScalar(1.1 * k); this.burst.g.position.set(0, 2.2, -hd - 2.6);
    this.g.add(this.court.g, this.row.g, this.daruma.g, this.gaze.g, this.burst.g, this.marks.g, this.sweat.g, this.ema.g); this.ex = [0, 0, 0, 0]; this.hits = []; this.st = 0; this.all = [this.court, this.row, this.daruma, this.gaze, this.burst, this.marks, this.sweat, this.ema];
  }
  beat(i) { this.daruma.beat(i); this.row.beat(i); if (this.fx) this.fx.pop(this.row.x(i) * this.k, 4.0 * this.k, this.row.g.position.z + 1.0 * this.k, i > 6 ? '#ff9a3c' : '#ffd23f', i > 6 ? 9 : 5, { v: 2.2, s: 0.05, hdr: 2 }); }
  turn() { this.daruma.spin(); this.burst.fire(); this.hits.length = 0; }
  caught(i, x, z) { this.marks.hit(i); this.daruma.zap(); this.hits.push({ x, z, t: 0.5 }); }
  touch(x, n = 5) { const d = this.daruma, hd = this.hd; d.pat(x / this.hw); this.burst.fire(true); this.court.flash(); this.court.shake(x); if (this.fx) { this.fx.confetti(0, 3.4, -hd - 1.2, 26 + n * 3, 3, { up: 3, d: 1.5, c: ['#ffc61a', '#ffe27a', '#5fd6b7', '#4cb8ff', '#ff7eb6', '#8f6bff'] }); this.fx.pop(0, 3.6 * this.k, -hd - 0.4, '#ffd23f', 22, { v: 5, s: 0.09, up: 2 }); this.fx.pop(x, 1.2, -hd + 0.7, '#ffd23f', 16, { v: 4 }); } }
  update(dt, time, s) {
    const ph = s.ph, w = ph === 'turn' || ph === 'watch', ex = this.ex;
    // 兩道光只在抓到人的時候射過去（平常不掃，免得有人以為沒被照到就安全）；同時抓到兩隻就一人一道
    this.hits = this.hits.filter(h => (h.t -= dt) > 0); const hs = this.hits, lit = hs.length > 0; if (lit) for (let i = 0; i < 2; i++) { const h = hs[Math.max(0, hs.length - 1 - i)]; ex[i * 2] = h.x; ex[i * 2 + 1] = h.z; } const lk = lit ? [(ex[0] + ex[2]) / 2, (ex[1] + ex[3]) / 2] : [0, 0.5];
    this.court.update(dt, time, { watch: w ? 1 : 0, go: ph === 'chant' || ph === 'back' ? 1 : 0, fin: s.fin ? 1 : 0, look: lit ? 1 : 0, ex }); this.row.update(dt, time, { lit: w ? NK : s.lit, watch: w, warn: s.warn ? 1 : 0 });
    this.daruma.update(dt, time, { mode: ph === 'chant' ? 'count' : ph === 'end' || !ph ? 'idle' : ph, u: s.pT ? s.pt / s.pT : 1, lit: s.lit, fin: s.fin, look: lk });
    const cam = this.stage?.dir.cam; this.gaze.update(dt, this.daruma, lit ? 1.1 : 0, ex); this.burst.update(dt, cam); if (cam && s.at) this.marks.update(dt, cam, s.at); else this.marks.g.visible = false; if (cam && s.at) this.sweat.update(dt, cam, s.hold, s.at); else this.sweat.g.visible = false; this.ema.set(!!s.fin); this.ema.update(dt, time);
    if (s.fin && this.fx && (this.st -= dt) <= 0) { this.st = 0.07; this.daruma.top(V1, 0.97); for (const e of [-1, 1]) this.fx.dust(V1.x + e * 0.55, V1.y, V1.z, 1, { s: 0.3, v: 0.5, up: 3.2, vx: e * 1.5, c: '#fff4ec' }); } /* 發火：頭頂左右噴蒸氣 */
    if (w) SHARED.uCheer.value = 0; /* 觀眾也一起定格 */
  }
  dispose() { for (const o of this.all) o.dispose(); this.g.parent?.remove(this.g); }
}
// 開場先把材質編好，第一次出現才不會卡
export function warmDaruma(stage) {
  const s = new Scene({ stage }); s.update(0.016, 1, { ph: 'watch', pt: 0.1, pT: 1, lit: 5, fin: true, warn: 1, hold: () => true, at: (i, o) => o.set(0, 1, 0) }); s.daruma.vein.visible = true; for (const m of [s.daruma.shut, s.daruma.happy, s.daruma.open]) m.visible = true; for (const o of s.all) o.g.visible = true;
  const rt = stage.r.getRenderTarget(); stage.scene.add(s.g); stage.r.setRenderTarget(stage.pipe.main || null); stage.r.compile(stage.scene, stage.dir.cam); stage.r.setRenderTarget(rt); s.dispose();
}
