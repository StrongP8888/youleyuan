// 「盆舞大會」的 3D 美術：廣場地板（Ground）、櫓台（Yagura）、四格大燈籠板（Board）、狸貓太鼓手（Drummer）、腳邊的四個成績點（Dots）。
// 規則檔（games/bon.js）從 view(V) 的 V.BN 拿。最方便的用法是 Scene：一次建好全部，每格 update(dt, time, s)。
// 座標：場地中心在原點，櫓台就在正中央，全部照 k = r ÷ 6.2 放大。毛孩圍成的圈半徑 r − 1.45，正北（櫓台後面）不站人，所以櫓台不會擋到誰；
// 燈籠板掛在四根柱子上面，下緣剛好在北邊毛孩的頭頂之上（從比賽鏡頭看）。
// 所有會跟著拍子動的東西都看 s.b（現在是第幾拍，小數）。不要畫任何放射狀的紅白條紋（會讓人聯想到旭日旗）；紅白幕是直條的布幕。
import { T, SHARED } from './stage.js';
import { toy, G, Kit, mx, NOISE } from './geo.js';
import { icon } from './icons.js';
import { TAU, sat, clamp, lerp, smooth, back, damp } from './util.js';

const PI = Math.PI, C1 = new T.Color(), V1 = new T.Vector3(), V2 = new T.Vector3(), Q1 = new T.Quaternion(), DOWN = new T.Vector3(0, -1, 0), O = new T.Object3D();
const CREAM = '#fff3dc', INK = '#241a2e', SHU = '#e8472f', WOOD = '#8a4b30', GOLD = '#ffc61a', NAVY = '#24346b', U = v => ({ value: v });
const lin = hex => { C1.set(hex); return `vec3(${C1.r.toFixed(4)}, ${C1.g.toFixed(4)}, ${C1.b.toFixed(4)})`; };
const bag = new Map(), once = (k, fn) => { if (!bag.has(k)) { const v = fn(); (v.userData ||= {}).shared = true; bag.set(k, v); } return bag.get(k); }; // 共用資源：第一次用到才建，之後一直留著
const free = g => g.traverse(o => { if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); });
const mats = () => once('mats', () => ({ matte: toy({ roughness: 0.8 }), gloss: toy({ roughness: 0.34, key: 'g' }), bulb: bulbMat() }));
export const COL = ['#f2e2c0', '#4cb8ff', '#ff7eb6', '#ffc028', '#ff8a3c', '#b9a7e8']; // 每個動作的顏色（跟圖示一致）：？、左、右、上、拍手、休止

// ───────── 會跟著拍子亮的燈籠（燈籠串、地上的行燈） ─────────
const uB = { uBeat: U(0), uGold: U(0), uTurn: U(0) }; // uBeat：剛到拍子的那一下 1 → 0；uGold：黃金時間；uTurn：輪到大家跳
const bulbMat = () => { const m = toy({ roughness: 0.6, rim: 0.6, key: 'bn-bulb', u: uB, fsHead: 'uniform float uBeat, uGold, uTurn;', fsN: 'totalEmissiveRadiance += diffuseColor.rgb * (.55 + uBeat * .55 + uGold * .35);' }); return m; };
const LR = '#ff5a34', LC = '#ffe2a6';
const paper = (k, x, y, z, s, c) => k.add('bulb', G.lathe([[0.13, -0.2], [0.2, -0.13], [0.22, 0], [0.2, 0.13], [0.13, 0.2]], 14), mx(x, y, z, 0, 0, 0, s), c).add('gloss', G.cyl(0.13, 0.13, 0.05, 12), mx(x, y + 0.215 * s, z, 0, 0, 0, s), INK).add('gloss', G.cyl(0.13, 0.13, 0.05, 12), mx(x, y - 0.215 * s, z, 0, 0, 0, s), INK);
const string = (k, a, b, n, sag, s = 1) => { const p = u => [lerp(a[0], b[0], u), lerp(a[1], b[1], u) - sag * 4 * u * (1 - u), lerp(a[2], b[2], u)], pts = Array.from({ length: 13 }, (_, i) => new T.Vector3(...p(i / 12))); k.add('gloss', new T.TubeGeometry(new T.CatmullRomCurve3(pts), 16, 0.022, 5), null, INK); for (let i = 0; i < n; i++) { const q = p((i + 0.5) / n); paper(k, q[0], q[1] - 0.26 * s, q[2], s, i % 2 ? LC : LR); } };

// ═════════ 地板 ═════════
const uG = { uR: U(new T.Vector4(6.2, 4.5, 0, 0)), uW: U(new T.Vector4()), ...uB }; // uR：場地半徑、圈的半徑；uW：x 第幾拍（小數）、y 輪到大家、z 黃金、w 開始了
const groundMat = () => once('ground', () => toy({ vertexColors: false, roughness: 0.85, rim: 0.15, key: 'bn-ground', world: true, u: uG, fsHead: 'uniform vec4 uR, uW; uniform float uBeat;', fs: `{
  vec2 p = vW.xz; float r = length(p), w = fwidth(r) + .003, an = atan(p.x, p.y) / 6.28318; vec3 em = vec3(0.);
  /* 踩實的砂地，外圈一圈石板；跳舞的那一圈鋪淺色的蓆子 */
  vec3 c = mix(vec3(.62, .50, .37), vec3(.70, .58, .44), vn(p * 1.1)) * (.94 + .1 * vn(p * 7.));
  float ro = uR.x - .42, st = smoothstep(ro - w, ro + w, r); float n = floor(6.28318 * uR.x / 1.25), id = floor(an * n), f = abs(fract(an * n) - .5); vec3 sc = mix(vec3(.60, .57, .60), vec3(.74, .69, .66), h21(vec2(id, 3.))); float jt = min((.5 - f) * 6.28318 * r / n, min(r - ro, uR.x + .3 - r)); sc *= smoothstep(.0, .04 + w, jt) * .35 + .65; c = mix(c, sc, st);
  float l = abs(r - uR.y), mat1 = smoothstep(.98 + w, .98 - w, l); vec3 tt = mix(vec3(.80, .70, .47), vec3(.74, .64, .42), smoothstep(-.3, .3, sin(r * 44.))) * (.95 + .08 * vn(p * 4.)); c = mix(c, tt, mat1); float hem = smoothstep(.07 + w, .07, abs(l - .92)); c = mix(c, ${lin('#2c3f7d')}, hem);
  /* 圈上的小花紋：八個方位的梅花，一段走一格 */
  float a8 = (fract(an * 8.) - .5) / 8. * 6.28318 * r; vec2 q = vec2(a8, r - uR.y); float fl = 9.; for (int i = 0; i < 5; i++) { float t = float(i) * 1.25664; fl = min(fl, length(q - .17 * vec2(sin(t), cos(t))) - .115); } c = mix(c, c * vec3(.72, .60, .55), smoothstep(w, -w, fl) * mat1 * .8);
  /* 拍子：從櫓台往外擴的一圈光（同心圓）。看示範是淡藍、換大家跳是金色 */
  float fr = fract(uW.x), R = 1.2 + fr * (uR.x - .8), wv = smoothstep(.55, .0, abs(r - R)) * (1. - fr) * step(1.2, r); vec3 wc = mix(vec3(.30, .52, 1.), vec3(1., .66, .16), max(uW.y, uW.z)); em += wc * wv * .38 * uW.w; em += wc * mat1 * (.03 + .13 * uBeat * uW.y) * uW.w; em += wc * hem * uW.y * (.25 + .5 * uBeat);
  diffuseColor.rgb = c; totalEmissiveRadiance += em; }` }));
export class Ground {
  constructor(r) {
    this.g = new T.Group(); uG.uR.value.set(r, r - 1.45, 0, 0); const f = new T.Mesh(new T.CircleGeometry(r + 0.3, 96).rotateX(-PI / 2).translate(0, 0.006, 0), groundMat()); f.receiveShadow = true; this.g.add(f);
    const k = new Kit(3), n = Math.round((TAU * (r + 0.5)) / 1.5); for (let i = 0; i < n; i++) { const a = ((i + 0.5) / n) * TAU, x = Math.sin(a) * (r + 0.55), z = Math.cos(a) * (r + 0.55); k.at(mx(x, 0, z, 0, a), q => { q.add('gloss', G.box(0.42, 0.09, 0.42, 0.03), mx(0, 0.045, 0), INK).add('bulb', G.box(0.34, 0.42, 0.34, 0.03), mx(0, 0.3, 0), i % 3 ? LC : LR).add('gloss', G.box(0.42, 0.07, 0.42, 0.03), mx(0, 0.54, 0), INK); for (const s of [-1, 1]) q.add('gloss', G.box(0.04, 0.44, 0.04, 0.01), mx(s * 0.18, 0.3, 0.18), INK); }); }
    k.build(mats(), { parent: this.g });
  }
  dispose() { this.g.parent?.remove(this.g); free(this.g); }
}

// ═════════ 櫓台：木架、紅白幕、欄杆、大太鼓、燈籠串 ═════════
const DECK = 1.78, HB = 5.12; // 台面高、燈籠板中心高
const clothMat = () => once('cloth', () => toy({ vertexColors: false, roughness: 0.85, rim: 0.4, key: 'bn-cloth', side: T.DoubleSide, vsHead: 'varying vec2 vQ;', vs: 'vQ = uv; transformed += normal * sin(uv.x * 25.13 + 1.57) * .035 * (1.2 - uv.y); transformed.z += sin(uTime * 1.7 + uv.x * 6.) * .02 * (1. - uv.y);', fsHead: 'varying vec2 vQ;', fs: `{ float s = fract(vQ.x * 4.), w = fwidth(vQ.x * 4.) + .002; float k = smoothstep(.25 - w, .25 + w, abs(s - .5)); vec3 c = mix(${lin('#fff6e6')}, ${lin('#e23a2e')}, k); c = mix(c, ${lin('#24346b')}, smoothstep(.885, .895, vQ.y)); diffuseColor.rgb = c * (.82 + .18 * vQ.y); }`, fsN: 'totalEmissiveRadiance += diffuseColor.rgb * .10;' })); // 紅白幕：直條，上緣一道深藍
const skinMat = () => once('skin', () => toy({ vertexColors: false, roughness: 0.55, rim: 0.7, key: 'bn-skin', u: uB, vsHead: 'varying vec3 vO;', vs: 'vO = position;', fsHead: 'varying vec3 vO; uniform float uBeat;', fs: `{ vec2 p = vO.xy / .74; float r = length(p), w = fwidth(r) + .004; vec3 c = mix(${lin('#fff0d2')}, ${lin('#f1d3a0')}, smoothstep(.55, 1., r)); float a = atan(p.y, p.x), t = 1.; /* 三つ巴：三個勾玉 */ for (int i = 0; i < 3; i++) { float b = float(i) * 2.0944 + .6; vec2 h = .30 * vec2(cos(b), sin(b)); t = min(t, length(p - h) - .155); for (int j = 1; j < 9; j++) { float u = float(j) / 8., bb = b + u * 1.9, rr = .30 + .24 * u; t = min(t, length(p - rr * vec2(cos(bb), sin(bb))) - .150 * (1. - u * .92)); } } c = mix(c, ${lin('#24346b')}, smoothstep(w, -w, t)); c = mix(c, ${lin('#24346b')}, smoothstep(.028 + w, .028, abs(r - .74))); diffuseColor.rgb = c; }`, fsN: 'totalEmissiveRadiance += diffuseColor.rgb * (.08 + uBeat * .22);' }));
export class Yagura {
  constructor(r, k0) {
    this.g = new T.Group(); const k = new Kit(5), B = 1.12, D = 0.94;
    k.add('matte', G.box(2.62, 0.22, 2.62, 0.06), mx(0, 0.11, 0), '#a9a2a6').add('matte', G.box(2 * B - 0.12, 1.4, 2 * B - 0.12, 0.05), mx(0, 0.92, 0), '#5b3a34').add('gloss', G.box(2.44, 0.16, 2.44, 0.05), mx(0, DECK - 0.08, 0), '#c98f56').add('gloss', G.box(2.52, 0.1, 2.52, 0.04), mx(0, DECK - 0.2, 0), WOOD);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { k.add('gloss', G.cyl(0.075, 0.09, HB - 0.75, 12), mx(sx * D, (HB - 0.75) / 2, sz * D * 0.95), SHU).add('gloss', G.cyl(0.105, 0.105, 0.09, 12), mx(sx * D, DECK + 0.5, sz * D * 0.95), INK); }
    for (const s of [-1, 1]) { for (const y of [0.24, 0.44]) { k.add('gloss', G.box(2 * D, 0.07, 0.07, 0.02), mx(0, DECK + y, -D * 0.95), SHU).add('gloss', G.box(0.07, 0.07, 2 * D * 0.95, 0.02), mx(s * D, DECK + y, 0), SHU); } k.add('gloss', G.box(0.14, 0.14, 2.4, 0.03), mx(s * D, HB - 0.72, 0), INK); }
    k.add('gloss', G.box(2 * D, 0.07, 0.07, 0.02), mx(0, DECK + 0.2, D * 0.95), SHU); /* 正面的欄杆低一點，太鼓手才看得清楚 */
    k.at(mx(0, DECK, -0.62), q => { q.add('gloss', new T.CylinderGeometry(0.7, 0.7, 0.7, 28).rotateX(PI / 2), mx(0, 1.3, 0), '#a8402c').add('gloss', G.tor(0.735, 0.055, 8, 36), mx(0, 1.3, 0.33), INK).add('gloss', G.tor(0.735, 0.055, 8, 36), mx(0, 1.3, -0.33), INK); for (const s of [-1, 1]) q.add('gloss', G.box(0.12, 1.25, 0.16, 0.03), mx(s * 0.5, 0.5, 0, 0, 0, s * 0.34), WOOD); q.add('gloss', G.box(1.5, 0.12, 0.5, 0.03), mx(0, 0.06, 0), WOOD); for (let i = 0; i < 18; i++) { const a = (i / 18) * TAU; q.add('gloss', G.ball(0.035, 8, 6), mx(Math.cos(a) * 0.72, 1.3 + Math.sin(a) * 0.72, 0.27), GOLD); } });
    for (const s of [-1, 1]) for (const y of [0.32]) paper(k, s * (B + 0.28), DECK - 0.5 + y, B + 0.12, 1.25, s < 0 ? LR : LR);
    // 燈籠串：從燈籠板兩端拉到場地外的柱子（只往北邊和兩側拉，不會從鏡頭前面橫過去）
    const R = r / k0, P = [[-(R + 1.0), 3.7, -1.7], [R + 1.0, 3.7, -1.7], [-(R * 0.62), 3.9, -(R + 0.75)], [R * 0.62, 3.9, -(R + 0.75)]]; for (const p of P) { k.add('gloss', G.cyl(0.07, 0.1, p[1] + 0.2, 10), mx(p[0], (p[1] + 0.2) / 2, p[2]), SHU).add('gloss', G.ball(0.13, 12, 9), mx(p[0], p[1] + 0.26, p[2]), GOLD).add('gloss', G.cyl(0.17, 0.2, 0.2, 12), mx(p[0], 0.1, p[2]), INK); string(k, [Math.sign(p[0]) * 2.95, HB + 0.3, 0], p, Math.abs(p[2]) > 3 ? 7 : 5, 0.42); }
    k.build(mats(), { parent: this.g }); const cg = [0, 1, 2, 3].map(i => new T.PlaneGeometry(2 * B + 0.1, 1.24, 48, 3).translate(0, 0, B + 0.03).rotateY((i * PI) / 2)), cl = new T.Mesh(T.mergeGeometries(cg), clothMat()); cl.position.y = 0.95; cl.castShadow = cl.receiveShadow = true; this.g.add(cl);
    this.skin = new T.Mesh(new T.CircleGeometry(0.7, 40), skinMat()); this.skin.position.set(0, DECK + 1.3, -0.62 + 0.352); this.g.add(this.skin); this.hit = 0;
  }
  bang(v = 1) { this.hit = v; }
  update(dt) { this.hit = Math.max(0, this.hit - dt * 6); this.skin.position.z = -0.268 - this.hit * 0.035; }
  dispose() { this.g.parent?.remove(this.g); free(this.g); }
}

// ═════════ 四格大燈籠板 ═════════
const CELL = 256, CW = 1.48, STEP = 1.6, uL = { uMap: null, uS: U([0, 1, 2, 3].map(() => new T.Vector4())), uP: U(new T.Vector4()), uF: U(new T.Vector2(-1, 0)), uGold: uB.uGold }; // uS[i]：x 圖示、y 亮、z 圖示出現多少、w 現在輪到這一格；uP：剛亮的彈跳
function atlas() { // 3 × 2 格：？、←、→、↑、拍手、休止
  return once('atlas', () => {
    const c = document.createElement('canvas'); c.width = CELL * 3; c.height = CELL * 2; const q = c.getContext('2d'), t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; t.premultiplyAlpha = true;
    const x0 = CELL / 2, y0 = CELL / 2; for (const [w, col] of [[66, '#14224d'], [36, '#ffcf33']]) { q.strokeStyle = q.fillStyle = col; q.lineWidth = w; q.lineCap = 'round'; q.beginPath(); q.arc(x0, y0 - 38, 44, PI * 1.02, PI * 2.32); q.quadraticCurveTo(x0, y0 + 12, x0, y0 + 32); q.stroke(); q.beginPath(); q.arc(x0, y0 + 82, w * 0.58, 0, TAU); q.fill(); }
    ['arrowl', 'arrowr', 'arrowu', 'clap', 'rest'].forEach((id, i) => { const im = new Image(), n = i + 1, x = (n % 3) * CELL, y = Math.floor(n / 3) * CELL; im.onload = () => { q.clearRect(x, y, CELL, CELL); q.drawImage(im, x + 8, y + 8, CELL - 16, CELL - 16); t.needsUpdate = true; }; let s = icon(id).replace(/<svg\b/, `<svg width="${CELL}" height="${CELL}"`); if (!/xmlns=/.test(s)) s = s.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"'); im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s); });
    return t;
  });
}
const cellMat = () => once('cell', () => { uL.uMap = U(atlas()); return toy({ roughness: 0.6, rim: 0.4, key: 'bn-cell', u: uL, vsHead: 'attribute vec3 aK; varying vec3 vO; varying float vI, vPp; uniform vec4 uS[4], uP;', vs: '{ int i = int(aK.x + .5); vI = aK.x; vPp = aK.y; vec3 q = position - vec3(aK.z, 0., 0.); vO = q; q *= 1. + uP[i] * .20 + uS[i].w * .05; q.y += uS[i].w * .05; transformed = q + vec3(aK.z, 0., uP[i] * .12); }',
  fsHead: `varying vec3 vO; varying float vI, vPp; uniform sampler2D uMap; uniform vec4 uS[4], uP; uniform vec2 uF; uniform float uGold; float gE; vec3 tint(float i){ return i < .5 ? ${lin(COL[0])} : i < 1.5 ? ${lin(COL[1])} : i < 2.5 ? ${lin(COL[2])} : i < 3.5 ? ${lin(COL[3])} : i < 4.5 ? ${lin(COL[4])} : ${lin(COL[5])}; }`,
  fs: `{ gE = 0.; if (vPp > .5) { vec4 s = uS[int(vI + .5)]; float id = floor(s.x + .5); vec2 k = vO.xy / 1.24 + .5; vec4 ic = vec4(0.); vec2 u = (vec2(mod(id, 3.), 1. - floor(id / 3.)) + clamp(k, 0.01, .99)) / vec2(3., 2.); vec4 tx = texture2D(uMap, u); if (vO.z > 0. && k.x > 0. && k.x < 1. && k.y > 0. && k.y < 1.) ic = tx * s.z;
    float rb = .94 + .06 * smoothstep(-.4, .4, sin(vO.y * 40.)), d = length(vO.xy) / .8; vec3 off = vec3(.80, .73, .60), on = mix(tint(id), vec3(1., .95, .82), .62 - .55 * smoothstep(.1, .95, d)); vec3 c = mix(off, on, s.y) * rb; float al = clamp(ic.a, 0., 1.); c = mix(c, ic.rgb / max(ic.a, .001), al); diffuseColor.rgb = c; gE = mix(.10, .40, s.y) * mix(1., .25, al);
    float e = max(abs(vO.x) / .74, abs(vO.y) / .74); float fr = smoothstep(.86, .90, e) * step(0., vO.z); vec3 fc = vec3(1., .62, .08); diffuseColor.rgb = mix(diffuseColor.rgb, fc, fr * s.w); gE = mix(gE, .9, fr * s.w); float fl = step(abs(vI - uF.x), .5) * uF.y; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1., .93, .62), fl * (1. - al) * .8); gE += fl * mix(.55, .0, al); } }`, fsN: 'totalEmissiveRadiance += diffuseColor.rgb * gE;' }); });
const temariMat = () => once('temari', () => toy({ vertexColors: false, roughness: 0.4, rim: 1, key: 'bn-temari', vsHead: 'varying vec3 vO;', vs: 'vO = position;', fsHead: 'varying vec3 vO;', fs: `{ vec3 n = normalize(vO); float a = 9.; for (int i = 0; i < 3; i++) { float t = float(i) * 1.0472; a = min(a, abs(dot(n, vec3(cos(t), 0., sin(t))))); } float eq = abs(n.y); vec3 c = ${lin('#ff4f86')}; c = mix(c, ${lin('#fff6e6')}, smoothstep(.20, .17, a)); c = mix(c, ${lin('#ffc61a')}, smoothstep(.09, .06, a)); c = mix(c, ${lin('#24a39a')}, smoothstep(.22, .19, eq)); c = mix(c, ${lin('#ffe27a')}, smoothstep(.09, .06, eq)); diffuseColor.rgb = c; }`, fsN: 'totalEmissiveRadiance += diffuseColor.rgb * .55;' }));
export class Board {
  constructor() {
    this.g = new T.Group(); const l = [], put = (geo, i, p, c) => { const g = geo.index ? geo.toNonIndexed() : geo; g.deleteAttribute('uv'); const n = g.attributes.position.count, a = new Float32Array(n * 3), b = new Float32Array(n * 3), X = (i - 1.5) * STEP; C1.set(c); for (let j = 0; j < n; j++) { a.set([i, p, X], j * 3); b.set([C1.r, C1.g, C1.b], j * 3); } g.translate(X, 0, 0); g.setAttribute('aK', new T.BufferAttribute(a, 3)); g.setAttribute('color', new T.BufferAttribute(b, 3)); l.push(g); };
    for (let i = 0; i < 4; i++) { put(G.box(CW, 1.46, 0.46, 0.2, 5), i, 1, '#ffffff'); put(G.box(CW * 0.78, 0.12, 0.4, 0.05).translate(0, 0.76, 0), i, 0, INK); put(G.box(CW * 0.78, 0.12, 0.4, 0.05).translate(0, -0.76, 0), i, 0, INK); }
    this.m = new T.Mesh(T.mergeGeometries(l), cellMat()); this.m.castShadow = true; this.g.add(this.m); this.st = [0, 1, 2, 3].map(() => ({ id: 0, lit: 0, ic: 0, cur: 0, pop: 0 }));
    const k = new Kit(6), W = STEP * 2 + 0.12; k.add('gloss', G.box(W * 2 + 0.5, 0.16, 0.34, 0.05), mx(0, 0.96, 0), SHU).add('gloss', G.box(W * 2 + 0.9, 0.11, 0.62, 0.04), mx(0, 1.1, 0), INK).add('gloss', G.box(W * 2 + 0.3, 0.14, 0.3, 0.04), mx(0, -0.93, -0.04), SHU); for (const s of [-1, 1]) { k.add('gloss', G.box(0.13, 2.0, 0.26, 0.04), mx(s * W, 0, 0), SHU).add('gloss', G.box(0.2, 0.2, 0.36, 0.04), mx(s * (W + 0.28), 0.96, 0), GOLD); paper(k, s * (W + 0.3), 0.5, 0, 1.35, LR); k.add('gloss', G.box(0.13, 1.3, 0.22, 0.04), mx(s * W, 1.55, -0.12), SHU); } k.add('matte', G.box(W * 2, 1.16, 0.1, 0.03), mx(0, 1.66, -0.2), '#1b2656').add('gloss', G.box(W * 2 + 0.9, 0.14, 0.5, 0.05), mx(0, 2.3, -0.1), INK).add('gloss', G.box(W * 2 + 0.5, 0.1, 0.3, 0.04), mx(0, 2.2, -0.06), SHU); for (let i = 0; i < 4; i++) k.add('bulb', G.cyl(0.3, 0.3, 0.05, 24), mx((i - 1.5) * STEP, 1.17, 0.14), '#ffd778'); /* 手鞠球的跑道：深藍底才看得清楚球；圓點是每一拍落下的地方 */ k.build(mats(), { parent: this.g });
    this.ball = new T.Mesh(G.ball(0.31, 24, 16), temariMat()); this.ball.castShadow = true; this.g.add(this.ball); this.bk = 0; this.g.position.set(0, HB, 0.05); this.g.rotation.x = -0.42;
  }
  bump(i) { if (this.st[i]) this.st[i].pop = 1; }
  // s：{ seq 這一段的四個動作, shown 示範亮到第幾格, b 這一段的第幾拍（−0.5～8）, gold 蓋牌 }；seq 是 null 就當展示用（四個圖示輪流亮）
  update(dt, time, s) {
    const b = s.b ?? -1, demo = b < 3.62, idle = !s.seq, cv = s.gold && !demo; for (let i = 0; i < 4; i++) {
      const c = this.st[i], want = idle ? i + 1 : cv && b < 4 + i + 0.55 ? 0 : s.seq[i], vis = idle ? 1 : demo ? (i < s.shown ? 1 : 0) : 1, now = idle ? Math.floor(time * 1.9) % 4 === i : demo ? Math.floor(b) === i : Math.round(b) - 4 === i && b < 7.5; /* 黃金時間：每一格過了拍子才翻開答案 */
      if (c.id !== want) { if (vis && c.ic > 0.5) c.pop = Math.max(c.pop, 0.7); c.id = want; } c.lit = damp(c.lit, now ? 1 : idle ? 0.45 : demo ? (vis ? 0.5 : 0) : cv ? 0.4 : i < b - 4 ? 0.25 : 0.55, now ? 40 : 12, dt); c.ic = damp(c.ic, vis, vis ? 40 : 14, dt); c.cur = damp(c.cur, !demo && !idle && now ? 1 : 0, 26, dt); c.pop = Math.max(0, c.pop - dt * 5); uL.uS.value[i].set(c.id, c.lit, c.ic, c.cur); uL.uP.value.setComponent(i, c.pop); }
    const bi = Math.floor(b); if (bi !== this.bi) { this.bi = bi; if (!idle && b >= 4 && b < 8) { this.st[bi - 4].pop = 1; this.fl = 1; this.fi = bi - 4; } } this.fl = Math.max(0, (this.fl || 0) - dt * 4.5); uL.uF.value.set(this.fi ?? -1, this.fl); /* 換你的時候：球落下的那一刻，那張牌彈一下、閃一下＝就是現在 */
    // 跳動的手鞠球：每一拍剛好落在那一格上面，看球就知道什麼時候要動
const on = !idle && b >= -0.02 && b < 7.8; this.bk = damp(this.bk, on ? 1 : 0, on ? 16 : 10, dt); this.ball.visible = this.bk > 0.02; if (on) { const f = Math.floor(Math.max(0, b)), q = Math.max(0, b) - f, c0 = f % 4, c1 = f >= 7 ? 3 : (f + 1) % 4; this.ball.position.set((lerp(c0, c1, q) - 1.5) * STEP, 1.5 + Math.sin(PI * q) * (c1 === 0 ? 0.62 : 0.5), 0.2); const sq = Math.max(0, 1 - Math.min(q, 1 - q) * 9); this.ball.scale.set(this.bk * (1 + sq * 0.22), this.bk * (1 - sq * 0.28), this.bk * (1 + sq * 0.22)); this.ball.rotation.set(time * 3, 0, -b * 2.2); } else this.ball.scale.setScalar(Math.max(0.01, this.bk));
  }
  dispose() { this.g.parent?.remove(this.g); free(this.g); }
}

// ═════════ 狸貓太鼓手：深藍法被、頭頂一片葉子、兩支鼓棒。示範時面對大家跳，換大家跳的時候轉過去打鼓 ═════════
const FUR = '#a9713f', FUR2 = '#5a3a2a', BELLY = '#ffe6bd', ARM = { // 兩隻手往哪裡伸（畫面座標；[畫面左邊那隻, 右邊那隻]）
  0: [[-0.75, -0.55, 0.35], [0.75, -0.55, 0.35]], 1: [[-1, 0.42, 0.15], [-0.72, 0.62, 0.75]], 2: [[0.72, 0.62, 0.75], [1, 0.42, 0.15]], 3: [[-0.42, 1, 0.12], [0.42, 1, 0.12]], 4: [[0.42, 0.22, 1], [-0.42, 0.22, 1]], 5: [[-0.35, -1, 0.15], [0.35, -1, 0.15]] };
export class Drummer {
  constructor() {
    this.g = new T.Group(); this.b = new T.Group(); this.g.add(this.b); const M = { g: once('tanuki', () => toy({ roughness: 0.42, key: 'bn-tanuki', fsN: 'totalEmissiveRadiance += diffuseColor.rgb * .20;' })) }, k = new Kit(7);
    k.add('g', G.ball(0.5, 26, 18), mx(0, 0.52, 0, 0, 0, 0, 1, 1, 0.92), NAVY).add('g', G.ball(0.4, 22, 16), mx(0, 0.47, 0.17, 0, 0, 0, 0.92, 1, 0.9), BELLY); for (const s of [-1, 1]) k.add('g', G.box(0.13, 0.72, 0.06, 0.03, 3), mx(s * 0.25, 0.62, 0.42, -0.16, s * 0.4, s * -0.16), CREAM).add('g', G.ball(0.17, 16, 12), mx(s * 0.22, 0.1, 0.1, 0, 0, 0, 1, 0.75, 1.35), FUR2);
    k.add('g', G.tor(0.475, 0.055, 8, 32), mx(0, 0.36, 0, PI / 2, 0, 0, 1, 0.93, 1), CREAM); k.add('g', G.tor(0.17, 0.035, 8, 22), mx(0, 0.62, -0.455, -0.16), CREAM).add('g', G.ball(0.075, 12, 8), mx(0, 0.62, -0.46, 0, 0, 0, 1, 1, 0.5), CREAM); /* 背後的圓徽 */
    const tail = new T.Group(); this.tail = tail; const kt = new Kit(8); for (let i = 0; i < 5; i++) kt.add('g', G.ball(0.2 - Math.abs(i - 2) * 0.03, 16, 12), mx(0, 0.02 + i * 0.13, -0.08 - i * 0.1), i % 2 ? FUR2 : FUR); kt.build(M, { parent: tail }); tail.position.set(0, 0.2, -0.42); k.build(M, { parent: this.b }); this.b.add(tail);
    const h = (this.head = new T.Group()); h.position.y = 0.98; const q = new Kit(9); q.add('g', G.ball(0.47, 28, 20), mx(0, 0.3, 0, 0, 0, 0, 1.12, 0.94, 0.95), FUR).add('g', G.ball(0.3, 22, 16), mx(0, 0.17, 0.25, 0, 0, 0, 1.15, 0.74, 0.85), BELLY).add('g', G.ball(0.075, 14, 10), mx(0, 0.27, 0.5, 0, 0, 0, 1.25, 0.9, 0.8), INK);
    for (const s of [-1, 1]) { q.add('g', G.ball(0.17, 18, 12), mx(s * 0.24, 0.34, 0.315, 0, s * 0.45, s * -0.45, 1.18, 0.85, 0.62), FUR2).add('g', G.ball(0.07, 14, 10), mx(s * 0.2, 0.37, 0.425, 0, 0, 0, 1, 1.15, 0.6), '#fffaf0').add('g', G.ball(0.048, 12, 8), mx(s * 0.195, 0.365, 0.462, 0, 0, 0, 1, 1.15, 0.5), INK).add('g', G.ball(0.15, 16, 12), mx(s * 0.36, 0.67, -0.04, 0, 0, 0, 1, 1, 0.6), FUR).add('g', G.ball(0.085, 12, 9), mx(s * 0.36, 0.67, 0.05, 0, 0, 0, 1, 1, 0.5), FUR2).add('g', G.ball(0.065, 12, 8), mx(s * 0.31, 0.16, 0.41, 0, 0, 0, 1.2, 0.8, 0.4), '#ff9d8a'); }
    q.add('g', new T.TubeGeometry(new T.CatmullRomCurve3([[-0.1, 0.15], [-0.05, 0.1], [0, 0.13], [0.05, 0.1], [0.1, 0.15]].map(([x, y]) => new T.Vector3(x, y, 0.5 - x * x * 3))), 12, 0.018, 6), null, INK); q.add('g', G.tor(0.465, 0.055, 8, 36), mx(0, 0.5, 0, PI / 2 + 0.12, 0, 0, 1.07, 0.94, 1), '#fffaf0'); for (const s of [-1, 1]) q.add('g', G.cone(0.075, 0.24, 10), mx(0.33 + s * 0.05, 0.62 + s * 0.04, 0.33, 0.3, 0, s * -0.7 - 0.4), '#fffaf0'); /* 擰起來的頭巾，結在前面偏一邊 */
    q.add('g', G.ball(0.2, 18, 10), mx(0.02, 0.82, 0.05, 0.35, 0.5, 0.2, 1.25, 0.13, 0.72), '#58b84e').add('g', G.cyl(0.018, 0.02, 0.16, 6), mx(-0.16, 0.8, -0.05, 0, 0, 1.0), '#3f8f3c'); q.build(M, { parent: h }); this.b.add(h);
    this.arm = [-1, 1].map(s => { const a = new T.Group(); a.position.set(s * 0.4, 0.8, 0.05); const e = new Kit(10); e.add('g', G.cap(0.135, 0.18, 6, 14), mx(0, -0.14, 0), NAVY).add('g', G.cyl(0.165, 0.165, 0.06, 16), mx(0, -0.27, 0), CREAM).add('g', G.ball(0.125, 16, 12), mx(0, -0.41, 0), FUR2).add('g', G.cyl(0.045, 0.055, 0.62, 10), mx(0, -0.66, 0.05, -0.2), '#f3d7a4').add('g', G.ball(0.06, 10, 8), mx(0, -0.97, 0.115), '#f3d7a4'); e.build(M, { parent: a }); this.b.add(a); return a; });
    this.g.position.set(0, DECK, 0.3); this.a = 0; this.sq = 0; this.yaw = 0; this.hit = 0; this.alt = 0; this.lean = 0;
  }
  pose(a) { this.a = a; this.sq = 1; }
  // s：{ demo 正在示範, beat 現在第幾拍（小數）, joy 開心 }
  update(dt, time, s) {
    const f = s.beat - Math.floor(s.beat), dr = !s.demo && !s.joy; this.sq = Math.max(0, this.sq - dt * 5); this.yaw = damp(this.yaw, dr ? PI : 0, 12, dt); const A = s.joy ? (Math.floor(s.beat) % 2 ? 3 : 4) : this.a, t = ARM[A] || ARM[0], par = Math.floor(s.beat) & 1;
    this.arm.forEach((m, i) => { if (dr) { const mine = i === par, up = mine ? (f < 0.16 ? 1 - f / 0.16 : 0) : 0, lift = i === 1 - par ? smooth(0.15, 0.85, f) : 0; V1.set((i ? 1 : -1) * lerp(0.42, 0.12, up), lerp(0.05, 1.0, lift) + up * 0.55, lerp(0.75, 1, up)); } else V1.set(...t[i]); V1.normalize(); Q1.setFromUnitVectors(DOWN, V1); m.quaternion.slerp(Q1, 1 - Math.exp(-(dr ? 34 : 20) * dt)); });
    this.lean = damp(this.lean, dr ? 0 : A === 1 ? 0.2 : A === 2 ? -0.2 : 0, 16, dt); const hop = s.joy ? Math.abs(Math.sin(s.beat * PI)) * 0.22 : Math.sin(PI * Math.min(1, f / 0.5)) * 0.06 + (A === 3 && !dr ? this.sq * 0.12 : 0), q = Math.max(0, 1 - f * 4) * 0.07 - this.sq * 0.05; this.b.position.y = hop; this.b.rotation.set(0, this.yaw, this.lean); this.b.scale.set(1 + q * 0.6, 1 - q, 1 + q * 0.6); this.head.rotation.set(A === 3 && !dr ? -0.22 : A === 5 && !dr ? 0.3 : 0.05, 0, this.lean * 0.7 + (dr ? Math.sin(s.beat * PI) * 0.08 : 0)); this.tail.rotation.z = Math.sin(s.beat * PI) * 0.35; this.g.scale.setScalar(1.24);
  }
  dispose() { this.g.parent?.remove(this.g); free(this.g); }
}

// ═════════ 腳邊的四個成績點：空心＝還沒到、綠勾＝いいね、金星＝ぴったり、紅叉＝沒對到；人多的時候外面加玩家色的膠囊框，小尖角指著主人（全部一次畫完） ═════════
export class Dots {
  constructor(max = 8) {
    this.max = max; const g = (this.geo = new T.InstancedBufferGeometry()), n = max * 5, at = k => { const a = new T.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(T.DynamicDrawUsage); g.setAttribute(k, a); return a; }; g.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = n; this.P = at('iP'); this.S = at('iS'); this.C = at('iC'); this.pop = new Float32Array(n); this.old = new Int8Array(n); this.k = new Float32Array(max);
    this.g = new T.Mesh(g, once('dots', () => new T.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, fog: false, toneMapped: false, vertexShader: 'attribute vec4 iP, iS, iC; varying vec2 q; varying vec4 s, c4; void main(){ s = iS; c4 = iC; q = position.xy * (iS.x < -.5 ? vec2(iS.y + 1.9, 1.9) : vec2(1.15)); vec4 m = viewMatrix * vec4(iP.xyz, 1.); m.xy += vec2(iS.z, 0.) + q * iP.w; gl_Position = iP.w <= .001 ? vec4(9., 9., 9., 1.) : projectionMatrix * m; }',
      fragmentShader: `varying vec2 q; varying vec4 s, c4; float seg(vec2 p, vec2 a, vec2 b){ vec2 d = b - a; return length(p - a - d * clamp(dot(p - a, d) / dot(d, d), 0., 1.)); } void main(){
        if (s.x < -.5) { /* 膠囊框：q 以框的半高為 1，s.y 是直線段的半長，c4.w 是尖角的方向（-1 框在左邊、尖角朝右；1 相反；0 朝上） */ float b = length(vec2(max(abs(q.x) - s.y, 0.), q.y)) - 1., w = fwidth(q.y) + .002; vec2 e = abs(c4.w) < .5 ? vec2(q.x, q.y - 1.) : vec2(q.y, -q.x * c4.w - s.y - 1.); float u = max(abs(e.x) * .8 + e.y * .6 - .3, -e.y - .4), d = min(b, u), o = smoothstep(w, -w, d - .13); if (o < .01) discard;
          vec3 x = mix(vec3(1., .98, .92), pow(c4.rgb, vec3(1.3)), smoothstep(w, -w, d)); x = mix(x, vec3(.055, .085, .26), smoothstep(w, -w, b + .28)); gl_FragColor = vec4(pow(x, vec3(.85)), o); return; }
        float r = length(q), w = fwidth(r) + .002, k = floor(s.x + .5), d = r - .82; vec3 c; vec3 nv = vec3(.055, .085, .26); float t = 9.;
        if (k > 2.5) { vec2 p = vec2(abs(q.x), q.y); const vec2 k1 = vec2(.809016994, -.587785252), k2 = vec2(-k1.x, k1.y); p -= 2. * max(dot(k1, p), 0.) * k1; p -= 2. * max(dot(k2, p), 0.) * k2; p.x = abs(p.x); p.y -= .92; vec2 ba = .52 * vec2(-k1.y, k1.x) - vec2(0., 1.); float h = clamp(dot(p, ba) / dot(ba, ba), 0., .92); d = length(p - ba * h) * sign(p.y * ba.x - p.x * ba.y) - .06; c = vec3(1., .74, .05); }
        else if (k > 1.5) { c = vec3(.10, .72, .24); t = min(seg(q, vec2(-.38, -.02), vec2(-.1, -.32)), seg(q, vec2(-.1, -.32), vec2(.42, .32))) - .14; } else if (k > .5) { c = vec3(.92, .08, .10); t = min(seg(q, vec2(-.32, -.32), vec2(.32, .32)), seg(q, vec2(-.32, .32), vec2(.32, -.32))) - .14; } else { c = mix(vec3(.93, .88, .76) * .55, vec3(1., .80, .22), s.y); }
        float o = smoothstep(w, -w, d - .18); vec3 x = mix(nv, c, smoothstep(w, -w, d)); x = mix(x, vec3(1., .98, .92), smoothstep(w, -w, t)); if (o < .01) discard; gl_FragColor = vec4(pow(x, vec3(.85)), o); }` }))); this.g.frustumCulled = false; this.g.renderOrder = 12;
  }
  // marks[i][k]：0 還沒、1 錯、2 對、3 剛剛好；show：現在要不要顯示；cur：輪到第幾個；at(i, out)：畫在哪裡（中心）；box：要不要框 { tint(i) 玩家色, tail(i) 尖角方向, k 大小 }，有框的時候點小一點、排緊一點
  update(dt, marks, show, cur, at, box) {
    let any = false; const P = this.P.array, S = this.S.array, C = this.C.array, M = this.max * 4, bk = box?.k || 1, sz = box ? 0.84 * bk : 1, gap = box ? 0.52 * bk : 0.64; for (let i = 0; i < this.max; i++) { const m = marks?.[i]; this.k[i] = damp(this.k[i], m && show ? 1 : 0, 14, dt); const k = this.k[i] < 0.02 || !m ? 0 : this.k[i]; if (k) { at(i, V2); any = true; } const z = clamp(1.04 - V2.z * 0.022, 0.92, 1.2); /* 後排離鏡頭遠，畫大一點 */ const h = i * 4, on = box && k; P[h + 3] = on ? 0.36 * bk * k * z : 0; if (on) { P[h] = V2.x; P[h + 1] = V2.y; P[h + 2] = V2.z; S[h] = -1; S[h + 1] = 2.1; S[h + 2] = 0; C1.set(box.tint(i)); C[h] = C1.r; C[h + 1] = C1.g; C[h + 2] = C1.b; C[h + 3] = box.tail(i); } for (let j = 0; j < 4; j++) { const q = i * 4 + j, f = q * 4 + M, v = m ? m[j] : 0; if (v !== this.old[q]) { this.old[q] = v; this.pop[q] = v ? 1 : 0; } this.pop[q] = Math.max(0, this.pop[q] - dt * 4); P[f] = V2.x; P[f + 1] = V2.y + Math.sin(PI * this.pop[q]) * 0.12; P[f + 2] = V2.z; P[f + 3] = k * (v === 3 ? (box ? 0.36 : 0.38) : 0.29) * sz * z * (1 + this.pop[q] * 0.7 + (j === cur && !v ? (box ? 0.14 : 0.25) : 0)); S[f] = v; S[f + 1] = j === cur ? 1 : 0; S[f + 2] = (j - 1.5) * gap * k * z; } }
    this.g.visible = any; if (any) this.P.needsUpdate = this.S.needsUpdate = this.C.needsUpdate = true;
  }
  dispose() { this.g.parent?.remove(this.g); this.geo.dispose(); }
}

// ═════════ 全部擺在一起 ═════════
// update(dt, time, s)：s = { b 音樂第幾拍（小數）, sb 這一段的第幾拍, seq, shown, gold, live, over, marks, foot(i, out) 成績點的位置, box 成績點的框（見 Dots） }。事件：demo(a, i) 示範一拍、beat() 打鼓、firework(x, z, color, big)
export class Scene {
  constructor({ r = 6.2, stage, fx } = {}) {
    this.g = new T.Group(); this.r = r; this.stage = stage; this.fx = fx; const k = (this.k = r / 6.2); this.ground = new Ground(r); this.c = new T.Group(); this.c.scale.setScalar(k); this.yagura = new Yagura(r, k); this.board = new Board(); this.drummer = new Drummer(); this.dots = new Dots(); this.c.add(this.yagura.g, this.board.g, this.drummer.g); this.g.add(this.ground.g, this.c, this.dots.g); this.all = [this.ground, this.yagura, this.board, this.drummer, this.dots]; this.q = []; this.turn = 0; this.gold = 0; this.gt = 0; this.bi = -1; uB.uBeat.value = uB.uGold.value = uB.uTurn.value = 0;
  }
  demo(a, i) { this.drummer.pose(a); this.board.bump(i); if (a !== 5) this.yagura.bang(0.6); }
  firework(x, z, color, y = 4.2, big = 1) { this.q.push({ t: 0, d: 0.26 + Math.random() * 0.12, x, z, y, c: color, big }); }
  update(dt, time, s) {
    const f = s.b - Math.floor(s.b), on = !!s.live, your = on && s.seq && s.sb >= 3.62 && s.sb < 7.75 ? 1 : 0; if (Math.floor(s.b) !== this.bi) { this.bi = Math.floor(s.b); if (your) this.yagura.bang(1); }
    this.turn = damp(this.turn, your, 12, dt); this.gold = damp(this.gold, s.gold ? 1 : 0, 3, dt); uB.uBeat.value = Math.max(0, 1 - f * 2.6); uB.uTurn.value = this.turn; uB.uGold.value = this.gold; uG.uW.value.set(Math.max(0, s.b), this.turn, this.gold, on || s.over ? 1 : 0.5);
    this.yagura.update(dt); this.board.update(dt, time, { seq: s.over ? null : s.seq, shown: s.shown, b: s.sb, gold: s.gold }); this.drummer.update(dt, time, { demo: !your, beat: s.b, joy: s.over }); const cur = s.sb >= 3.5 && s.sb < 7.5 ? Math.round(s.sb) - 4 : -1; this.dots.update(dt, s.marks, on && s.seq && (s.sb > 3.5 && s.sb < 7.95) && !s.over, cur, s.foot || ((i, v) => v.set(0, -9, 0)), s.box);
    for (let i = this.q.length - 1; i >= 0; i--) { const q = this.q[i]; q.t += dt; const u = q.t / q.d; if (u < 1) { this.fx?.pop(q.x, lerp(1.9, q.y, 1 - (1 - u) ** 2), q.z, '#ffe2a0', 1, { v: 0.3, s: 0.06, g: 1, hdr: 3 }); continue; } if (this.fx) { this.fx.pop(q.x, q.y, q.z, q.c, Math.round(26 * q.big), { v: 3.6 * q.big, up: 0.5, g: 3.2, s: 0.085 * q.big, hdr: 3 }); this.fx.pop(q.x, q.y, q.z, '#fff0b0', Math.round(14 * q.big), { v: 2 * q.big, up: 0.4, g: 2.5, s: 0.06, hdr: 4 }); } this.q.splice(i, 1); }
    if ((s.over || s.gold) && this.fx && (this.gt -= dt) <= 0) { this.gt = s.over ? 0.28 : 0.9; const a = Math.random() * TAU, R = this.r + 1.5; this.firework(Math.sin(a) * R, -Math.abs(Math.cos(a)) * R * 0.8 - 1, ['#ffc61a', '#5fd6b7', '#ff9bd0', '#9fd0ff'][Math.floor(Math.random() * 4)], 4.6, s.over ? 1.3 : 0.9); }
  }
  dispose() { for (const o of this.all) o.dispose(); this.g.parent?.remove(this.g); this.q.length = 0; }
}
export function warm(stage) { // 把材質先編譯一次
  const s = new Scene({ stage }); s.update(0.016, 1, { b: 5, sb: 5, seq: [1, 2, 3, 4], shown: 4, live: true, gold: true, marks: [[1, 2, 3, 0]], foot: (i, v) => v.set(0, 1, 0) }); s.board.ball.visible = true; s.dots.g.visible = true;
  const rt = stage.r.getRenderTarget(); stage.scene.add(s.g); stage.r.setRenderTarget(stage.pipe.main || null); stage.r.compile(stage.scene, stage.dir.cam); stage.r.setRenderTarget(rt); s.dispose();
}
