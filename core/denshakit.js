// 「趕電車」的 3D 美術：車站（Station）、電車（Train）、站長（Master）、通過列車的風（Wind），和把它們包在一起的 Scene。
// 規則檔（games/densha.js）不能直接 import 這個檔，一律從 view(V) 的 V.DS 拿。最方便的用法是 Scene：一次建好，每格 update(dt, time, { T, fin })，T 就是模擬裡兩側的流程。
// 座標：月台上緣 y = 0，鐵軌在 y = BED。北側（−Z）是 1 番線、南側（＋Z）是 2 番線，電車都從西邊來、往東邊走。車廂的地板跟月台一樣高。
// 做法：
// ・硬的零件併成一個網格，每個頂點自帶金屬度、粗糙度、自發光、旗標（aP）。車身的腰帶、裙板、車頭的玻璃在著色器裡照高度上色，換塗裝只要換三個顏色。
// ・南側的電車在鏡頭跟月台中間：照 uCut 切掉上半截（像娃娃屋一樣看得到車廂裡面），切口用背面塗成奶油色，看起來是實心的。
// ・地上的乘車記號、點字磚、樓梯口都畫在同一片地板的著色器裡，每個門的狀態放在 uD。
import { T, SHARED } from './stage.js';
import { toy, G, mx, NOISE } from './geo.js';
import { TAU, sat, clamp, lerp, smooth, back, damp, rng32 } from './util.js';

export const RIDE = { z: 1.02, z2: 1.1 }; // 上車的毛孩站在離月台邊多遠的地方（北側貼著車門的玻璃、南側在車廂中間）
const PI = Math.PI, C1 = new T.Color(), C2 = new T.Color(), V1 = new T.Vector3(), M1 = new T.Matrix4(), NONE = {}, U = v => ({ value: v });
const lin = hex => { C1.set(hex); return `vec3(${C1.r.toFixed(4)}, ${C1.g.toFixed(4)}, ${C1.b.toFixed(4)})`; };
const bag = new Map(), once = (k, fn) => { if (!bag.has(k)) { const o = fn(); (o.userData ||= {}).shared = true; bag.set(k, o); } return bag.get(k); }; // 共用資源：第一次用到才建，之後一直留著
const CREAM = '#fff3dc', MINT = '#5fd6b7', CORAL = '#ff8a5c', NAVY = '#26315c', STEEL = '#c9d3d8', YEL = '#ffc928';
export const BED = -0.95, GAP = 0.32, CARD = 2.5, ND = 6; // 鐵軌的高度；月台邊到車身的縫；車廂多深；每側幾個門
const DOOR = { w: 1.3, h: 2.08 }, CUT = [1.02, 0.64], HEAD = 1.35; // 車門；南側車身切到多高（靠月台、靠鏡頭）；車頭多長
export const LIVERY = { norm: ['#74dfc3', '#fff6e4', '#ff9a72', 0.1], gold: ['#ffcc2b', '#fff8e0', '#f0a010', 0.26], pass: ['#7c3558', CREAM, '#d9a441', 0.05] }; // 塗裝：車身、腰帶、裙板、自發光

// ───────── 零件合併 ─────────
// p：m 金屬度、r 粗糙度、e 自發光、w 旗標；top 往上漸層、ao 底部壓暗；q 四個自訂數字；inn：[軸, 方向] 法線朝這邊的面是車廂裡面，改塗奶油色
class Parts {
  constructor(mz = 1) { this.l = []; this.mz = mz; } // mz = −1：整個前後翻面（南側的電車）
  add(geo, m, c, p = NONE) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone(); for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); if (m) g.applyMatrix4(m);
    g.computeBoundingBox(); const y0 = g.boundingBox.min.y, h = g.boundingBox.max.y - y0 || 1, q = g.attributes.position, N = g.attributes.normal, n = q.count, a = new Float32Array(n * 3), b = new Float32Array(n * 4), d = new Float32Array(n * 4), inC = new T.Color(p.inC || '#ffe9c4');
    for (let i = 0; i < n; i++) { C1.set(c); C2.set(p.top || c); const inside = p.inn && N[p.inn[0] === 'x' ? 'getX' : 'getZ'](i) * p.inn[1] > 0.6; if (inside) { C1.copy(inC); C2.copy(inC); } const t = (q.getY(i) - y0) / h, k = p.ao ? lerp(1 - p.ao, 1, smooth(0, 0.6, t)) : 1; a[i * 3] = lerp(C1.r, C2.r, t) * k; a[i * 3 + 1] = lerp(C1.g, C2.g, t) * k; a[i * 3 + 2] = lerp(C1.b, C2.b, t) * k; b.set([p.m ?? 0, p.r ?? 0.35, inside ? 0.18 : p.e ?? 0, inside ? 0 : p.w ?? 0], i * 4); if (p.q) d.set(p.q, i * 4); }
    g.setAttribute('color', new T.BufferAttribute(a, 3)); g.setAttribute('aP', new T.BufferAttribute(b, 4)); g.setAttribute('aQ', new T.BufferAttribute(d, 4));
    if (this.mz < 0) { for (const k of ['position', 'normal']) { const A = g.attributes[k]; for (let i = 0; i < n; i++) A.setZ(i, -A.getZ(i)); } for (const A of Object.values(g.attributes)) { const s = A.itemSize, r = A.array; for (let i = 0; i < n; i += 3) for (let j = 0; j < s; j++) { const u = (i + 1) * s + j, v = (i + 2) * s + j, w = r[u]; r[u] = r[v]; r[v] = w; } } }
    this.l.push(g); return this;
  }
  done() { const g = T.mergeGeometries(this.l, false); g.computeBoundingSphere(); return g; }
}
const surf = (nu, nv, fn) => { const p = [], id = []; for (let j = 0; j <= nv; j++) for (let i = 0; i < nu; i++) { fn(i / nu, j / nv, V1); p.push(V1.x, V1.y, V1.z); } for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * nu + i, b = j * nu + ((i + 1) % nu), c = a + nu, d = b + nu; id.push(a, c, b, b, c, d); } const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setIndex(id); g.computeVertexNormals(); return g; }; // 參數曲面，u 方向首尾相接
const pw = (v, e) => Math.sign(v) * Math.abs(v) ** e;
const tube = (pts, r, n = 12, k = 8) => new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(p => new T.Vector3(...p))), n, r, k);
const rr = (s, x0, y0, x1, y1, r) => { s.moveTo(x0 + r, y0); s.lineTo(x1 - r, y0); s.quadraticCurveTo(x1, y0, x1, y0 + r); s.lineTo(x1, y1 - r); s.quadraticCurveTo(x1, y1, x1 - r, y1); s.lineTo(x0 + r, y1); s.quadraticCurveTo(x0, y1, x0, y1 - r); s.lineTo(x0, y0 + r); s.quadraticCurveTo(x0, y0, x0 + r, y0); return s; }; // 圓角長方形的路徑
const slab = (shape, d, bev = 0.018) => new T.ExtrudeGeometry(shape, { depth: d - bev * 2, bevelEnabled: bev > 0, bevelSize: bev, bevelOffset: -bev, bevelThickness: bev, bevelSegments: 1, curveSegments: 4 }).translate(0, 0, bev);

// ───────── 材質 ─────────
const SHINE = `vec3 shine(vec3 n, vec3 v, vec3 c, float m){ vec3 R = reflect(-v, n); float f = pow(1. - saturate(dot(n, v)), 2.), st = .06 + .62 * smoothstep(-.02, .42, R.y) * smoothstep(1.05, .55, R.y) + .34 * smoothstep(.7, .98, R.y) + .3 * smoothstep(-.25, -.8, R.y); return m * c * (st + .3 * f); }`;
const solid = (key, o = {}) => toy({ rim: 1.1, ...o, key: 'ds-' + key, vsHead: 'attribute vec4 aP, aQ; varying vec4 vP, vQ; varying vec3 vO;' + (o.vsHead || ''), vs: 'vP = aP; vQ = aQ; vO = position;' + (o.vs || ''), fsHead: 'varying vec4 vP, vQ; varying vec3 vO;' + SHINE + (o.fsHead || ''), fsN: 'roughnessFactor = vP.y; metalnessFactor = vP.x; totalEmissiveRadiance += diffuseColor.rgb * vP.z + shine(normal, normalize(vViewPosition), diffuseColor.rgb, vP.x);' + (o.fsN || '') });
const base = () => once('base', () => solid('base'));
const veil = (fs, u, o = {}) => new T.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, toneMapped: false, premultipliedAlpha: true, side: T.DoubleSide, uniforms: { uTime: SHARED.uTime, ...u }, vertexShader: 'varying vec2 vUv; varying vec3 vO; void main(){ vUv = uv; vO = position; vec4 p = vec4(position, 1.);\n#ifdef USE_INSTANCING\np = instanceMatrix * p;\n#endif\ngl_Position = projectionMatrix * modelViewMatrix * p; }', fragmentShader: `uniform float uTime; varying vec2 vUv; varying vec3 vO; ${NOISE} ${fs}`, ...o });
const mesh = (g, m, name, cast = false) => { const e = new T.Mesh(g, m); e.castShadow = cast; e.receiveShadow = true; e.name = name; return e; };

// ───────── 字：號碼牌的圖集、站名牌、發車看板 ─────────
const FONT = '"YLY", "Hiragino Sans", "Noto Sans CJK JP", "Noto Sans JP", sans-serif';
const canvasTex = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const q = c.getContext('2d'), t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = T.LinearMipmapLinearFilter; const go = () => { q.clearRect(0, 0, w, h); q.textAlign = 'center'; q.textBaseline = 'middle'; q.lineJoin = 'round'; draw(q, w, h); t.needsUpdate = true; }; go(); document.fonts?.load?.('900 40px "YLY"', 'まつり駅番線①②').then(go).catch(() => {}); return { t, go }; };
const numTex = () => once('num', () => canvasTex(1024, 192, q => { q.fillStyle = '#000'; q.fillRect(0, 0, 1024, 192); q.fillStyle = '#fff'; q.font = `900 150px ${FONT}`; for (let i = 0; i < 6; i++) q.fillText(String(i + 1), 85 + i * 170, 104); })); // 地上的 1～6
const plateTex = () => once('plate', () => canvasTex(1024, 640, (q, w) => { // 站名牌：深色木牌（上面 400 高）；下面兩塊吊牌是鄰站（はなび、わたあめ）。刻意不用「白底一條色帶」的版型，那個太像真實的鐵路公司
  q.fillStyle = '#7a4526'; q.fillRect(0, 0, w, 400); const r = rng32(9); for (let i = 0; i < 26; i++) { q.strokeStyle = i % 2 ? 'rgba(60,28,12,.30)' : 'rgba(190,120,70,.22)'; q.lineWidth = 3 + r() * 5; q.beginPath(); const y = r() * 400; q.moveTo(0, y); q.bezierCurveTo(340, y + (r() - 0.5) * 40, 680, y + (r() - 0.5) * 40, w, y + (r() - 0.5) * 24); q.stroke(); }
  q.strokeStyle = '#f2b53c'; q.lineWidth = 12; q.beginPath(); q.roundRect(26, 26, w - 52, 348, 44); q.stroke(); q.fillStyle = '#fff3d6'; q.font = `900 236px ${FONT}`; q.fillText('まつり', w / 2 - 96, 212); q.fillStyle = '#e8472f'; q.beginPath(); q.arc(w - 170, 200, 104, 0, TAU); q.fill(); q.fillStyle = '#fff3d6'; q.font = `900 132px ${FONT}`; q.fillText('駅', w - 170, 208);
  for (const [x, c, t, k] of [[0, '#2f3f86', 'はなび', 0], [512, '#d9588f', 'わたあめ', 1]]) { q.fillStyle = c; q.fillRect(x, 400, 512, 240); q.fillStyle = '#fff3d6'; q.font = `900 ${k ? 80 : 104}px ${FONT}`; q.fillText(t, x + (k ? 326 : 312), 526); if (k) { for (const [a, b, R] of [[0, -14, 44], [-34, 10, 34], [34, 10, 34], [0, 22, 36]]) { q.beginPath(); q.arc(x + 84 + a, 508 + b, R * 0.72, 0, TAU); q.fill(); } q.fillRect(x + 79, 540, 10, 66); } else for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU, R = i % 2 ? 34 : 58; q.fillStyle = i % 2 ? '#ffd23f' : '#ff9fc4'; q.beginPath(); q.arc(x + 90 + Math.cos(a) * R, 520 + Math.sin(a) * R, i % 2 ? 9 : 12, 0, TAU); q.fill(); } }
}));
const exitTex = () => once('exit', () => canvasTex(512, 160, (q, w, h) => { q.fillStyle = '#ffd23f'; q.fillRect(0, 0, w, h); q.fillStyle = '#241f33'; q.font = `900 112px ${FONT}`; q.fillText('出口', w / 2, h / 2 + 4); }));

// ═════════ 車站 ═════════
// uD：十二個門的記號（北側 0～5、南側 6～11）：0 平常、1 這個門會開、2 正在開、3 客滿。uE：x y 通過列車的警示（北、南）、z 最後衝刺
const uS = { uSz: U(new T.Vector4(9.5, 2.7, 3, 0)), uD: U(new Float32Array(12)), uE: U(new T.Vector3()), uNum: U(null), uH: U(new T.Vector2(1.1, 0.42)) };
const floorMat = () => once('floor', () => { uS.uNum.value = numTex().t; return toy({ vertexColors: false, roughness: 0.8, rim: 0.12, key: 'ds-floor', world: true, u: uS, fsHead: 'uniform vec4 uSz; uniform float uD[12]; uniform vec3 uE; uniform sampler2D uNum; uniform vec2 uH; float gDot; vec2 gDn;', fs: `{
  vec2 p = vW.xz; if (abs(p.x) < uH.x && abs(p.y) < uH.y) discard; float s = p.y < 0. ? -1. : 1., z = abs(p.y), w = fwidth(p.y) + .003, wx = fwidth(p.x) + .003, e = uSz.y - z; vec3 em = vec3(0.); gDot = 0.; gDn = vec2(0.); /* e：離月台邊緣多遠 */
  /* 地磚 */
  vec2 q = p / vec2(1.2, .6); q.x += .5 * mod(floor(q.y), 2.); vec2 id = floor(q), f = (.5 - abs(fract(q) - .5)) * vec2(1.2, .6); vec3 c = mix(vec3(.60, .545, .47), vec3(.66, .60, .52), h21(id)) * (.96 + .07 * vn(p * 5.)); c *= mix(.80, 1., smoothstep(.012, .022 + w, min(f.x, f.y)));
  /* 邊緣：水泥收邊、白線 */
  c = mix(c, vec3(.50, .49, .50), smoothstep(.36 + w, .36, e)); c = mix(c, vec3(.94, .92, .87), smoothstep(.30 + w, .30, e) * smoothstep(.12 - w, .12, e));
  /* 點字磚：黃色、一塊一塊的凸點；靠月台裡面那一側多一條直線（告訴腳哪一邊是安全的） */
  float b0 = .86, b1 = 1.30; if (e > b0 - w && e < b1 + .16) { vec3 y = ${lin('#ffc21a')}; float m = smoothstep(b0 - w, b0, e) * smoothstep(b1 + w, b1, e); vec2 g = vec2(p.x, e - b0) / .11, o = fract(g) - .5; float r = length(o), px = fwidth(g.x) + .02; float dt = smoothstep(.34 + px, .34 - px, r); gDot = m * dt * step(px, .5); gDn = o * vec2(1., -s); vec2 tl = abs(fract(vec2(p.x, e - b0) / .44) - .5); y *= mix(.90, 1.10, dt); y *= 1. - .22 * smoothstep(.47, .5, max(tl.x, tl.y)); c = mix(c, y, m); float ln = smoothstep(.032 + w, .032, abs(e - b1 - .09)); c = mix(c, ${lin('#ffd24a')}, ln); }
  /* 每個門：圓圈裡的號碼、排隊的腳印、門口的地墊 */
  float fi = p.x / uSz.z + 2.5, ix = clamp(floor(fi + .5), 0., 5.), dx = p.x - (ix - 2.5) * uSz.z; int k = int(ix) + (s > 0. ? 6 : 0); float on = 0.; for (int i = 0; i < 12; i++) if (i == k) on = uD[i]; float go = step(.5, on) * step(on, 2.5), full = step(2.5, on), pl = .5 + .5 * sin(uTime * 7.), opn = step(1.5, on) * go;
  vec3 GO = vec3(.62, 1., .20), NO = vec3(1., .20, .14), mk = mix(mix(vec3(.93, .92, .88), GO, go), NO, full);
  if (e < b0 && abs(dx) < .72) { float ed = max(abs(dx) - .62, abs(e - .60) - .24), fr = smoothstep(w, -w, abs(ed) - .028), in1 = smoothstep(w, -w, ed); float ch = fract((e * 1. + abs(dx) * .62) / .30 + uTime * 1.7), cv = smoothstep(.42, .48, ch) * smoothstep(1., .94, ch); float idle = 1. - max(go, full); c = mix(c, mk, fr * mix(.55, 1., 1. - idle)); vec3 pad = mix(mk * .30, mk, cv * go + full * .55); c = mix(c, pad, in1 * (1. - idle)); em += mk * in1 * (go * cv * (.45 + .45 * opn * pl) + full * .25) + mk * fr * go * .5; }
  float cz = e - 1.77; vec2 o = vec2(dx, s * -cz); float r = length(o), R = .37; if (r < R + .16) { float dk = smoothstep(w, -w, r - R), rg = smoothstep(w, -w, abs(r - R - .055) - .035); vec2 uv = o / (R * 1.62); float tx = texture2D(uNum, vec2((85. + ix * 170. + uv.x * 82.) / 1024., .46 - uv.y * .5)).r; vec3 disc = mix(mix(vec3(.20, .25, .42), vec3(.10, .42, .10), go), vec3(.55, .08, .06), full), num = mix(vec3(.95, .94, .90), vec3(1., 1., .86), go); c = mix(c, mix(disc, num, tx), dk); c = mix(c, mk, rg); em += (mk * rg * (.5 + .7 * pl) + mix(GO * .16, num * .8, tx) * dk) * go + mk * (rg + dk * .2) * full * .3; }
  /* 通過列車：黃線外面整條警示斜紋 */
  float wn = s < 0. ? uE.x : uE.y; if (wn > .01 && e < b0 + .02) { float st = smoothstep(-.1, .1, sin((p.x + e) * 6.2832 / .9 - uTime * 6.)); vec3 a = mix(vec3(.95, .30, .05), vec3(1., .82, .16), st); c = mix(c, a, wn * .85); em += a * wn * (.25 + .35 * pl); } if (wn > .01) em += ${lin('#ffc21a')} * wn * (.3 + .5 * pl) * smoothstep(b0 - w, b0, e) * smoothstep(b1 + w, b1, e);
  diffuseColor.rgb = c; totalEmissiveRadiance += em; }`, fsN: 'normal = normalize(normal + (viewMatrix * vec4(gDn.x, 0., gDn.y, 0.)).xyz * gDot * 1.1);' }); });
const bedMat = () => once('bed', () => toy({ vertexColors: false, roughness: 0.95, rim: 0.05, key: 'ds-bed', world: true, fs: `{ vec2 p = vW.xz; vec2 q = p * 5.2, i = floor(q); float h = 9., v = 0.; for (int a = -1; a <= 1; a++) for (int b = -1; b <= 1; b++) { vec2 o = i + vec2(a, b); vec2 c = o + .5 + (vec2(h21(o), h21(o + 7.)) - .5) * .7; float d = length(q - c); if (d < h) { h = d; v = h21(o + 3.); } } diffuseColor.rgb = mix(vec3(.30, .27, .27), vec3(.52, .47, .44), v) * mix(1.12, .55, smoothstep(.1, .75, h)); }` })); // 道碴
export class Station {
  constructor({ hw = 9.5, hd = 2.7, sp = 3 } = {}) {
    this.g = new T.Group(); this.hw = hw; this.hd = hd; this.sp = sp; uS.uSz.value.set(hw, hd, sp, 0); uS.uD.value.fill(0); uS.uE.value.set(0, 0, 0); const EX = hw + 9, W = 26 + hw, zT = hd + GAP + CARD + 0.75, p = new Parts(), cz = CREAM; // EX：月台畫到多遠；W：鐵軌畫到多遠；zT：鐵軌外側的牆
    const fl = mesh(new T.PlaneGeometry(EX * 2, hd * 2).rotateX(-PI / 2), floorMat(), 'floor'); this.g.add(fl);
    const bed = mesh(new T.PlaneGeometry(W * 2, zT * 2 + 9).rotateX(-PI / 2).translate(0, BED - 0.12, 0), bedMat(), 'bed'); this.g.add(bed);
    for (const s of [-1, 1]) { // 月台的側面（上緣突出來一點）、鐵軌、枕木
      p.add(G.box(EX * 2, 0.2, 0.16, 0.05, 1), mx(0, -0.1, s * (hd - 0.02)), '#d8d2c6', { r: 0.7 }).add(new T.PlaneGeometry(EX * 2, 1.2).rotateY(s > 0 ? 0 : PI), mx(0, -0.7, s * (hd - 0.12)), '#8d8580', { r: 0.9, ao: 0.4 });
      const zc = s * (hd + GAP + CARD / 2); for (const q of [-1, 1]) p.add(G.box(W * 2, 0.13, 0.1, 0.03, 1), mx(0, BED + 0.04, zc + q * 0.62), '#b9a79d', { m: 0.6, r: 0.3 }).add(new T.PlaneGeometry(W * 2, 0.05).rotateX(-PI / 2), mx(0, BED + 0.108, zc + q * 0.62), '#eef2f6', { m: 0.5, r: 0.2 });
      for (let x = -W; x < W; x += 0.78) p.add(new T.BoxGeometry(0.3, 0.1, 2.1), mx(x, BED - 0.07, zc), '#7a5844', { r: 0.9 });
    }
    // 北邊：擋土牆、鋪面、木柵欄（觀眾站在後面）、花圃；南邊：矮矮的草坡
    p.add(G.box(W * 2, 1.05, 0.3, 0.05, 1), mx(0, BED + 0.44, -zT), '#b7a48f', { r: 0.9 }).add(G.box(W * 2, 0.12, 0.44, 0.04, 1), mx(0, 0.02, -zT), '#e6dcc8', { r: 0.7 }).add(new T.PlaneGeometry(W * 2, 9).rotateX(-PI / 2), mx(0, -0.01, -zT - 4.5), '#d9bd94', { r: 0.9 });
    for (let x = -W; x < W; x += 1.1) p.add(G.box(0.12, 0.62, 0.1, 0.03, 1), mx(x, 0.3, -zT - 0.25), '#c98f56', { r: 0.7 }); for (const y of [0.24, 0.5]) p.add(G.box(W * 2, 0.08, 0.07, 0.03, 1), mx(0, y, -zT - 0.22), '#e6c08a', { r: 0.7 });
    p.add(new T.PlaneGeometry(W * 2, 5).rotateX(-PI / 2 + 0.12), mx(0, BED + 0.2, zT + 2.3), '#79bf55', { r: 0.95 }); const r = rng32(5); for (let i = 0; i < 26; i++) { const x = (i - 12.5) * 1.35 + r() * 0.5, R = 0.34 + r() * 0.2; p.add(G.puff(R, 1, 0.14, i), mx(x, BED + 0.32, zT + 0.25 + r() * 0.5), ['#5aa844', '#6cbb4e', '#4f9e4a'][i % 3], { r: 0.9, top: '#a4d868' }); for (let j = 0; j < 2; j++) p.add(G.ball(0.07, 6, 4), mx(x + (r() - 0.5) * 0.5, BED + 0.34 + R * 0.9, zT + 0.35 + r() * 0.4), ['#8f7bff', '#fff3dc', '#7fc4ff'][(i + j) % 3], { r: 0.6 }); } // 線路旁邊的紫陽花
    // 月台中間的樓梯口：兩邊都可以走上來，中間往下
    const hx = uS.uH.value.x, hz = uS.uH.value.y; for (const s of [-1, 1]) { p.add(new T.PlaneGeometry(hx * 2, 1.5).rotateY(s > 0 ? PI : 0), mx(0, -0.75, s * hz), '#cdb996', { r: 0.8, ao: 0.5 }); for (let i = 0; i < 5; i++) { const x = s * (hx - 0.1 - i * 0.21), y = -0.16 - i * 0.2; p.add(G.box(0.22, 0.2, hz * 2, 0.02, 1), mx(x, y - 0.1, 0), '#e6d8bd', { r: 0.8 }).add(G.box(0.06, 0.03, hz * 2, 0.01, 1), mx(x + s * 0.085, y + 0.005, 0), YEL, { r: 0.6 }); }
      const zr = s * (hz + 0.1); for (const x of [-hx, 0, hx]) p.add(G.cap(0.05, 0.44, 3, 8), mx(x, 0.24, zr), STEEL, { m: 0.5, r: 0.3 }); p.add(tube([[-hx - 0.12, 0.06, zr], [-hx - 0.1, 0.42, zr], [-hx + 0.06, 0.54, zr], [0, 0.54, zr], [hx - 0.06, 0.54, zr], [hx + 0.1, 0.42, zr], [hx + 0.12, 0.06, zr]], 0.062, 30, 8), null, CORAL, { r: 0.3 }).add(G.box(hx * 2, 0.24, 0.04, 0.02, 1), mx(0, 0.26, zr), '#dff3ec', { r: 0.2, e: 0.05 }); }
    // 場地兩頭的柵門，外面是長椅、自動販賣機、花盆
    for (const s of [-1, 1]) { const X = s * (hw + 0.22); for (let i = 0; i < 6; i++) p.add(G.cap(0.055, 0.5, 3, 8), mx(X, 0.28, lerp(-hd + 0.3, hd - 0.3, i / 5)), CREAM, { r: 0.35 }); for (const y of [0.28, 0.56]) p.add(G.cap(0.05, hd * 2 - 0.5, 3, 8), mx(X, y, 0, PI / 2), y > 0.4 ? CORAL : CREAM, { r: 0.35 }); }
    this.bench(p, -hw - 1.35, -0.95); this.vend(p, -hw - 1.5, 0.75); p.add(G.lathe([[0.001, 0.42], [0.3, 0.42], [0.34, 0.36], [0.26, 0], [0.001, 0]], 16), mx(hw + 1.1, 0, -1.45), '#c9704a', { r: 0.6 }).add(G.puff(0.42, 2, 0.16, 3), mx(hw + 1.1, 0.72, -1.45), '#4f9e4a', { r: 0.9, top: '#a4d868' }); for (let i = 0; i < 6; i++) p.add(G.ball(0.09, 8, 6), mx(hw + 1.1 + Math.cos(i * 1.05) * 0.34, 0.86 + (i % 2) * 0.16, -1.45 + Math.sin(i * 1.05) * 0.34), i % 2 ? '#8f7bff' : '#fff3dc', { r: 0.6 });
    // 柵欄後面：燈籠串、兩座站名牌、發車看板的柱子
    const zb = -zT - 1.35; for (let i = 0; i < 5; i++) { const x = (i - 2) * (hw * 0.62); p.add(G.cyl(0.08, 0.1, 3.7, 10), mx(x, 1.85, zb - 2.6), '#8a5a3c', { r: 0.7 }).add(G.ball(0.14, 10, 8), mx(x, 3.75, zb - 2.6), YEL, { r: 0.4 }); }
    this.m = mesh(p.done(), base(), 'station', true); this.g.add(this.m);
    const lan = new Parts(), n = Math.round(hw * 2.4); for (let i = 0; i <= n; i++) { const u = i / n, x = lerp(-hw * 1.24, hw * 1.24, u), sg = Math.abs(Math.sin(u * PI * 4)), y = 3.6 - 0.62 * sg; lan.add(G.lathe([[0.001, 0.24], [0.1, 0.24], [0.2, 0.14], [0.235, 0], [0.2, -0.14], [0.1, -0.24], [0.001, -0.24]], 12), mx(x, y - 0.24, zb - 2.6), i % 3 ? '#ff6a4a' : '#fff0d0', { r: 0.6, e: 0.45 }).add(G.cyl(0.1, 0.1, 0.05, 10), mx(x, y + 0.01, zb - 2.6), '#2a2236').add(G.cyl(0.1, 0.1, 0.05, 10), mx(x, y - 0.49, zb - 2.6), '#2a2236'); } this.lan = mesh(lan.done(), base(), 'lantern'); this.g.add(this.lan);
    const uvBox = (g, u0, v0, u1, v1) => { const a = g.attributes.uv; for (let i = 0; i < a.count; i++) a.setXY(i, lerp(u0, u1, a.getX(i)), lerp(v0, v1, a.getY(i))); return g; };
    for (const s of [-1, 1]) { const pl = new T.Group(), q = new Parts(), RED = '#e8472f'; q.add(G.box(2.86, 1.18, 0.14, 0.06, 2), mx(0, 1.62, 0), '#5e331b', { r: 0.7 }); for (const x of [-1.3, 1.3]) q.add(G.cyl(0.085, 0.1, 2.3, 12), mx(x, 1.05, -0.08), RED, { r: 0.35 }); for (const e of [-1, 1]) q.add(G.box(1.86, 0.12, 0.62, 0.05, 1), mx(e * 0.84, 2.42, 0, 0, 0, -e * 0.2), RED, { r: 0.35 }).add(G.box(1.92, 0.07, 0.7, 0.03, 1), mx(e * 0.86, 2.5, 0, 0, 0, -e * 0.2), '#2c3557', { r: 0.4 }); q.add(G.ball(0.13, 12, 8), mx(0, 2.7, 0), YEL, { r: 0.35 });
      for (const e of [-1, 1]) { q.add(G.lathe([[0.001, 0.3], [0.12, 0.3], [0.24, 0.17], [0.28, 0], [0.24, -0.17], [0.12, -0.3], [0.001, -0.3]], 14), mx(e * 1.68, 1.72, 0.05), '#ff6a4a', { r: 0.6, e: 0.5 }); for (const y of [0.3, -0.3]) q.add(G.cyl(0.125, 0.125, 0.06, 12), mx(e * 1.68, 1.72 + y, 0.05), '#2a2236'); q.add(G.box(1.2, 0.54, 0.09, 0.05, 2), mx(e * 0.68, 0.7, 0.02), '#5e331b', { r: 0.7 }); for (const x of [-0.4, 0.4]) q.add(G.cyl(0.02, 0.02, 0.2, 6), mx(e * 0.68 + x, 1.0, 0.02), YEL); } /* 屋頂兩端掛燈籠，下面吊兩塊鄰站的小牌子 */
      pl.add(mesh(q.done(), base(), 'plate')); const f = mesh(T.mergeGeometries([uvBox(new T.PlaneGeometry(2.7, 1.04), 0, 0.375, 1, 1).translate(0, 1.62, 0.078), ...[-1, 1].map(e => uvBox(new T.PlaneGeometry(1.1, 0.46), e < 0 ? 0 : 0.5, 0, e < 0 ? 0.5 : 1, 0.375).translate(e * 0.68, 0.7, 0.072))]), once('plateM', () => toy({ vertexColors: false, roughness: 0.6, map: plateTex().t, rim: 0.3, key: 'ds-plate' })), 'plateF'); pl.add(f); pl.position.set(s * hw * 0.62, 0, zb + 0.55); pl.rotation.x = -0.12; pl.scale.setScalar(1.08); this.g.add(pl); }
    const sg = mesh(new T.PlaneGeometry(0.92, 0.29).translate(0, 0.74, hz * -1 - 0.02), once('exitM', () => toy({ vertexColors: false, roughness: 0.45, map: exitTex().t, rim: 0.3, emissive: '#ffffff', emissiveMap: exitTex().t, emissiveIntensity: 0.25, key: 'ds-exit' })), 'exit'); this.g.add(sg);
    this.board = new Board(hw); this.board.g.position.set(0, 0, zb - 0.6); this.g.add(this.board.g);
  }
  bench(p, x, z) { for (const y of [0.38]) for (let i = 0; i < 3; i++) p.add(G.box(0.2, 0.07, 1.5, 0.03, 1), mx(x - 0.24 + i * 0.23, y, z), '#e6b57a', { r: 0.6 }); for (let i = 0; i < 2; i++) p.add(G.box(0.07, 0.18, 1.5, 0.03, 1), mx(x - 0.42, 0.62 + i * 0.24, z, 0, 0, 0.15), '#e6b57a', { r: 0.6 }); for (const s of [-1, 1]) p.add(G.box(0.62, 0.36, 0.09, 0.04, 1), mx(x - 0.05, 0.18, z + s * 0.62), NAVY, { r: 0.4 }); }
  vend(p, x, z) { const m = (a, b, c) => mx(x + a, b, z + c, 0, 0.42); p.add(G.box(0.95, 1.75, 0.75, 0.1, 2), m(0, 0.9, 0), CORAL, { r: 0.3 }); const q = mx(x, 0, z, 0, 0.42), at = (a, b, c, ...r) => q.clone().multiply(mx(a, b, c, ...r)); p.add(G.box(0.8, 0.86, 0.06, 0.04, 1), at(0, 1.22, 0.37), '#e9fbff', { r: 0.15, e: 0.35 }).add(G.box(0.6, 0.2, 0.05, 0.03, 1), at(0, 0.34, 0.37), NAVY, { r: 0.4 }).add(G.box(0.8, 0.1, 0.05, 0.02, 1), at(0, 0.68, 0.37), CREAM, { r: 0.3, e: 0.2 }); const c = ['#5fbf9a', '#d9a441', '#c98f56', '#fff3dc']; for (let j = 0; j < 2; j++) for (let i = 0; i < 4; i++) p.add(G.cap(0.062, 0.16, 3, 8), at((i - 1.5) * 0.18, 1.05 + j * 0.38, 0.42), c[(i + j) % 4], { r: 0.3, e: 0.1 }); }
  update(dt, t, { T: L, fin = false } = NONE) {
    const D = uS.uD.value; D.fill(0); if (L) L.forEach((q, s) => { const live = q.kind !== 'pass' && ['announce', 'arrive', 'open', 'close'].includes(q.ph); if (live) for (const d of q.doors) D[s * 6 + d.i] = d.n >= d.cap ? 3 : q.ph === 'open' ? 2 : 1; const w = q.kind === 'pass' && (q.ph === 'announce' || q.ph === 'pass') ? 1 : 0, k = s ? 'y' : 'x'; uS.uE.value[k] = damp(uS.uE.value[k], w, w ? 10 : 5, dt); }); this.board.update(dt, t, L);
  }
  dispose() { this.g.parent?.remove(this.g); this.g.traverse(o => { if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose(); }); }
}

// ───────── 發車看板：兩列，一列一條線 ─────────
const CIR = '①②③④⑤⑥';
class Board {
  constructor(hw) {
    this.g = new T.Group(); const W = 6.9, H = 1.69, p = new Parts(); this.key = ''; p.add(G.box(W + 0.34, H + 0.34, 0.3, 0.12, 3), null, NAVY, { r: 0.35 }).add(G.box(W + 0.7, 0.16, 0.56, 0.07, 2), mx(0, H / 2 + 0.24, 0.05), CORAL, { r: 0.3 }); for (const x of [-W / 2 + 0.9, W / 2 - 0.9]) p.add(G.cyl(0.1, 0.12, 3.4, 12), mx(x, -2.0, -0.1), STEEL, { m: 0.5, r: 0.3 });
    this.in = new T.Group(); this.in.position.y = 3.3; this.in.rotation.x = -0.4; this.in.add(mesh(p.done(), base(), 'board', false)); this.st = [NONE, NONE]; this.c = canvasTex(1536, 376, q => this.draw(q)); this.mat = new T.MeshBasicMaterial({ map: this.c.t, toneMapped: false }); this.mat.color.setScalar(1.15); this.in.add(mesh(new T.PlaneGeometry(W, H).translate(0, 0, 0.16), this.mat, 'boardF')); this.g.add(this.in);
  }
  draw(q) {
    q.fillStyle = '#10142c'; q.fillRect(0, 0, 1536, 376); q.fillStyle = '#2a3158'; q.fillRect(0, 185, 1536, 6);
    this.st.forEach((s, i) => { const y = 94 + i * 188, on = !!s.msg; q.textAlign = 'center'; q.fillStyle = on ? (s.warn ? '#ff7a3a' : s.gold ? '#ffd23f' : '#7ff0c8') : '#46507e'; q.beginPath(); q.roundRect(18, y - 74, 262, 148, 26); q.fill(); q.fillStyle = '#10142c'; q.font = `900 104px ${FONT}`; q.fillText(String(i + 1), 78, y + 6); q.font = `900 72px ${FONT}`; q.fillText('番線', 190, y + 6); if (!on) { q.fillStyle = '#46507e'; q.font = `700 64px ${FONT}`; q.textAlign = 'left'; q.fillText('つぎの電車をおまちください', 320, y + 4); return; }
      q.textAlign = 'left'; q.font = `900 92px ${FONT}`; q.fillStyle = s.warn ? '#ff9a4a' : s.gold ? '#ffe27a' : '#ffd27a'; q.fillText(s.type, 316, y + 4); q.fillStyle = s.warn ? '#ffd27a' : '#eafff6'; q.font = `900 ${s.warn ? 80 : 86}px ${FONT}`; q.fillText(s.msg, s.warn ? 556 : s.gold ? 740 : 650, y + 4); if (s.doors) { q.textAlign = 'right'; q.fillStyle = '#c8ff6a'; q.font = `900 ${s.doors.length > 3 ? 96 : 124}px ${FONT}`; q.fillText(s.doors, 1510, y + 4); } });
  }
  update(dt, t, L) {
    if (!L) return; const S = L.map(q => { const live = ['announce', 'arrive', 'open', 'close', 'pass'].includes(q.ph); if (!live) return NONE; if (q.kind === 'pass') return { warn: 1, type: '通過', msg: '黄色い線の内側へ' }; return { gold: q.kind === 'gold', type: q.kind === 'gold' ? 'まつり号' : '普通', msg: q.kind === 'gold' ? (q.ph === 'open' ? '発車' : '') || 'まもなく' : q.ph === 'open' || q.ph === 'close' ? '発車します' : 'まもなく', doors: q.doors.map(d => CIR[d.i]).join('') }; });
    const k = JSON.stringify(S); if (k !== this.key) { this.key = k; this.st = S; this.c.go(); }
  }
}

// ═════════ 電車 ═════════
// 旗標 w：1 車身（照高度上色）、2 車頭（多一塊大玻璃）、3 車門、9 不要被切掉（南側的門框）、10 肉球徽章（裙板色）。本地座標：靠月台的那面牆在 z = 0，車身往 −z 長（南側翻面）
const trainMat = cut => { const u = { uC1: U(new T.Color(MINT)), uC2: U(new T.Color(CREAM)), uC3: U(new T.Color(CORAL)), uK: U(new T.Vector4(0, 0, 0, 0)), uCut: U(new T.Vector2(...(cut ? CUT : [99, 99]))) }, m = solid('train' + (cut ? 'c' : ''), { u, rim: 1.2, side: cut ? T.DoubleSide : T.FrontSide, fsHead: 'uniform vec3 uC1, uC2, uC3; uniform vec4 uK; uniform vec2 uCut; float gCut;', // uK：x 自發光、y 車頭燈
  fs: `gCut = 0.; float ky = mix(uCut.x, uCut.y, smoothstep(.2, 2.3, abs(vO.z))); if (vP.w < 8.5) { if (vO.y > ky) discard; } float kf = vP.w, py = fwidth(vO.y) + .001;
    if (kf > .5 && kf < 2.5) { vec3 c = uC1; if (kf < 1.5) { float lx = (fract(vO.x / .52) - .5) * .52, wv = .60 + .085 * sqrt(max(0., 1. - lx * lx / .0676)), px = fwidth(vO.x) + .001; c = mix(c, uC2, smoothstep(wv + py, wv, vO.y)); float ld = length(vec2(lx / .125, (vO.y - .43) / .135)); c = mix(c, vec3(.10, .09, .22), smoothstep(px, -px, abs(lx) - .062) * smoothstep(py, -py, abs(vO.y - .43) - .165)); c = mix(c, uC3 * mix(1., .72, smoothstep(.35, .5, abs(fract((vO.y - .43) / .07) - .5))), smoothstep(1. + py * 9., 1. - py * 9., ld)); } else c = mix(c, uC2, smoothstep(.075 + py, .075, abs(vO.y - .60))); /* 車身下緣：祭典布幕的波浪邊，每一格掛一個燈籠 */ c = mix(c, uC3, smoothstep(.24 + py, .24, vO.y)); c = mix(c, uC2, smoothstep(2.30 - py, 2.30, vO.y)); if (kf > 1.5) { float px = fwidth(vQ.x) + .002; float gl = max(max(abs(vO.y - 1.66) - .43, .30 - vQ.x), abs(vQ.y) - .93); vec2 cr = max(vec2(abs(vO.y - 1.66) - .21, .52 - vQ.x), 0.); gl = max(gl, length(cr) - .22); c = mix(c, vec3(.05, .08, .17) + vec3(.16, .26, .34) * smoothstep(1.2, 2.2, vO.y + vQ.y * .3), smoothstep(px, -px, gl)); } diffuseColor.rgb *= c; }
    if (kf > 2.5 && kf < 3.5) { vec3 c = mix(uC2, uC3, smoothstep(.24 + py, .24, vO.y)); c = mix(c, uC1, smoothstep(.05 + py, .05, abs(vO.y - .60))); diffuseColor.rgb *= c; }
    if (kf > 1.5 && kf < 2.5 && vO.y > ky - .04) { gCut = 1.; diffuseColor.rgb = vec3(1., .90, .74); }
    if (kf > 9.5) diffuseColor.rgb *= uC3;
    if (!gl_FrontFacing && kf < 8.5) { gCut = 1.; diffuseColor.rgb = vec3(1., .90, .74); }`,
  fsN: 'if (vP.w > .5 && vP.w < 3.5) totalEmissiveRadiance += diffuseColor.rgb * uK.x; if (vP.w > 3.5 && vP.w < 4.5) totalEmissiveRadiance += diffuseColor.rgb * uK.y; if (gCut > .5) { totalEmissiveRadiance += diffuseColor.rgb * .22; }' }); m.userData.u = u; return m; };
const carGeo = (sp, south) => once(`train-${sp.toFixed(2)}-${south}`, () => {
  const p = new Parts(south ? -1 : 1), CL = sp * 3, D = CARD, WT = 2.52, dw = DOOR.w / 2, W = '#ffffff', wins = [];
  const wall = doors => { const s = rr(new T.Shape(), -CL / 2 + 0.05, -0.5, CL / 2 - 0.05, WT, 0.06), hole = (a, b, y0, y1, r) => s.holes.push(rr(new T.Path(), a, y0, b, y1, r)); for (const k of [-1, 0, 1]) if (doors) hole(k * sp - dw, k * sp + dw, 0, DOOR.h, 0.1); const y0 = 0.8, y1 = 1.98, g = 0.24; for (const k of [-0.5, 0.5]) { const a = (k - 0.5) * sp + dw + g, b = (k + 0.5) * sp - dw - g; hole(a, b, y0, y1, 0.16); wins.push([a, b]); } for (const e of [-1, 1]) { const a = sp + dw + 0.2, b = CL / 2 - 0.2, L = e < 0 ? [-b, -a] : [a, b]; if (b - a > 0.25) { hole(L[0], L[1], y0, y1, 0.12); wins.push(L); } } return s; };
  const A = wall(true), nW = wins.length, B = wall(false);
  for (const c of [-1, 1]) {
    const X = (c * CL) / 2, at = (x, y, z, ...r) => mx(X + x, y, z, ...r);
    p.add(slab(A, 0.13), at(0, 0, -0.13), W, { r: 0.22, w: 1, inn: ['z', -1] }).add(slab(B, 0.13), at(0, 0, -D), W, { r: 0.22, w: 1, inn: ['z', 1] });
    p.add(G.box(CL - 0.08, 0.14, D - 0.1, 0.03, 1), at(0, -0.08, -D / 2), '#c79a6b', { r: 0.6 }).add(G.box(CL - 0.5, 0.5, D - 0.5, 0.08, 1), at(0, -0.62, -D / 2), '#3b3f58', { r: 0.6 }); // 地板、底盤
    for (const e of [-1, 1]) { p.add(G.box(0.12, 3, D, 0.05, 1), at(e * (CL / 2 - 0.09), 1.0, -D / 2), W, { r: 0.25, w: 1, inn: ['x', -e] }); for (const q of [-0.5, 0.5]) for (const z of [-0.6, -D + 0.6]) p.add(G.cyl(0.3, 0.3, 0.14, 16), at(e * (CL / 2 - 1.5) + q * 1.1, BED + 0.4, z, PI / 2), '#5b6078', { m: 0.5, r: 0.35 }); }
    // 車廂裡：靠外側一排長椅、扶手、吊環
    for (const k of [-0.5, 0.5]) { const L = sp * 0.86; p.add(G.box(L, 0.2, 0.52, 0.08, 2), at(k * sp, 0.36, -D + 0.46), '#e8705a', { r: 0.7 }).add(G.box(L, 0.5, 0.14, 0.06, 2), at(k * sp, 0.62, -D + 0.24), '#f08a6e', { r: 0.7 }).add(G.box(L - 0.1, 0.28, 0.4, 0.04, 1), at(k * sp, 0.13, -D + 0.42), '#ead9b8', { r: 0.6 }); } for (const k of [-1, 0, 1]) for (const e of [-1, 1]) p.add(G.cyl(0.03, 0.03, 2.4, 8, true), at(k * sp + e * (dw + 0.1), 1.2, -0.42), '#ffe08a', { m: 0.4, r: 0.3, e: 0.1 });
    if (!south) { // 車頂：圓圓的，上面有冷氣和通風口；裡面有燈
      const s = new T.Shape(); s.moveTo(0.05, WT - 0.08); s.quadraticCurveTo(0.06, WT + 0.2, -0.35, WT + 0.34); s.quadraticCurveTo(-D / 2, WT + 0.5, -D + 0.35, WT + 0.34); s.quadraticCurveTo(-D - 0.06, WT + 0.2, -D - 0.05, WT - 0.08); s.closePath(); p.add(new T.ExtrudeGeometry(s, { depth: CL - 0.1, bevelEnabled: false, curveSegments: 8 }).rotateY(-PI / 2).translate(CL / 2 - 0.05, 0, 0), at(0, 0, 0), '#f4ead6', { r: 0.4 });
      for (const k of [-0.62, 0.62]) p.add(G.box(1.9, 0.3, 1.3, 0.12, 2), at(k * sp * 1.25, WT + 0.52, -D / 2), '#dfe5e4', { r: 0.4 }).add(G.box(1.5, 0.04, 0.9, 0.02, 1), at(k * sp * 1.25, WT + 0.68, -D / 2), '#a9b6bd', { r: 0.5 }); p.add(G.box(CL - 0.8, 0.05, 0.26, 0.02, 1), at(0, WT - 0.12, -D / 2 - 0.2), '#fff6da', { e: 1.1 });
    }
  }
  for (let i = 0; i < 3; i++) p.add(G.box(0.1, 2.7 + (i % 2) * 0.12, D - 0.2 + (i % 2) * 0.12, 0.05, 1), mx(-0.08 + i * 0.08, 1.0, -D / 2), '#4a5070', { r: 0.8 }); // 車廂中間的折棚
  // 車頭：前後各一個，圓圓鼓鼓
  for (const e of [-1, 1]) {
    const yc = 1.18, ry = 1.84, rz = D / 2, X = e * CL, K = 14, nU = 34, f = surf(nU, K, (u, v, o) => { const a = e * u * TAU, k = Math.min(v, 0.9995), sc = (1 - k ** 3.2) ** (1 / 2.6), ca = pw(Math.cos(a), 0.38), sa = pw(Math.sin(a), 0.38); o.set(X + e * k * HEAD, yc + sa * ry * lerp(sc, sc ** 0.75, 0.5) - 0.12 * k, -D / 2 + ca * rz * sc); if (south) o.y = Math.min(o.y, lerp(CUT[0], CUT[1], smooth(0.2, 2.3, Math.abs(o.z))) - 0.012); }); /* 南側的車頭：高過切口的部分壓平成一片斜斜的蓋子 */
    p.add(f, null, W, { r: 0.16, w: 2 }); const g = p.l[p.l.length - 1], P = g.attributes.position, Q = g.attributes.aQ; for (let i = 0; i < P.count; i++) Q.setXY(i, Math.abs(P.getX(i)) - CL, (Math.abs(P.getZ(i)) - D / 2) / rz);
    for (const z of [-0.62, -D + 0.62]) p.add(G.ball(0.17, 14, 10), mx(X + e * (HEAD - 0.17), 0.5, z, 0, 0, 0, 0.6, 1, 1), '#fff2c0', { r: 0.1, w: 4 }).add(G.tor(0.18, 0.045, 8, 18), mx(X + e * (HEAD - 0.13), 0.5, z, 0, PI / 2), CREAM, { r: 0.3 }); p.add(G.box(0.3, 0.2, 0.9, 0.08, 2), mx(X + e * (HEAD + 0.02), -0.18, -D / 2), '#4a5070', { r: 0.5 });
    if (!south) p.add(G.box(0.2, 0.26, 1.05, 0.08, 2), mx(X + e * 0.72, 2.5, -D / 2, 0, 0, -e * 0.5), '#1b2440', { r: 0.3 }).add(G.box(0.2, 0.15, 0.86, 0.05, 1), mx(X + e * 0.75, 2.51, -D / 2, 0, 0, -e * 0.5), '#ffd27a', { e: 0.9 });
  }
  // 肉球徽章：這條線的標誌。北側在兩節車頂中間和車頭正面，南側在車頭斜斜的蓋子上
  const paw = (m, k) => { p.add(G.ball(0.36 * k, 14, 8), m.clone().multiply(mx(0, 0, 0.12 * k, 0, 0, 0, 1.12, 0.3, 0.86)), W, { r: 0.35, w: 10, e: 0.08 }); for (const [a, b] of [[-0.42, -0.16], [-0.16, -0.42], [0.16, -0.42], [0.42, -0.16]]) p.add(G.ball(0.15 * k, 10, 6), m.clone().multiply(mx(a * k, 0, b * k, 0, 0, 0, 0.9, 0.55, 1.15)), W, { r: 0.35, w: 10, e: 0.08 }); };
  if (south) for (const e of [-1, 1]) paw(mx(e * (CL + 0.62), 0.85, -D / 2, -0.27).multiply(mx(0, 0, 0, 0, PI)), 0.85); else for (const e of [-1, 1]) { paw(mx((e * CL) / 2, WT + 0.44, -D / 2), 1.5); paw(mx(e * (CL + HEAD - 0.03), 0.8, -D / 2, 0, 0, -e * PI / 2).multiply(mx(0, 0, 0, 0, e * PI / 2)), 0.6); }
  if (south) for (let i = 0; i < ND; i++) { const x = (i - 2.5) * sp; for (const e of [-1, 1]) p.add(G.box(0.1, 1.6, 0.12, 0.04, 1), mx(x + e * (dw + 0.06), 0.8, -0.065), CREAM, { r: 0.3, w: 9 }); p.add(G.box(DOOR.w + 0.28, 0.24, 0.17, 0.08, 2), mx(x, 1.62, -0.065), NAVY, { r: 0.35, w: 9 }); } // 南側：切掉上半截，但是門框留著，門上的燈才有地方掛
  else for (let i = 0; i < ND; i++) p.add(G.box(DOOR.w + 0.1, 0.3, 0.08, 0.04, 1), mx((i - 2.5) * sp, 2.3, 0.02), NAVY, { r: 0.35 });
  const g = p.done(); g.userData.wins = wins.slice(0, nW); return g;
});
const leafGeo = south => once('leaf' + south, () => { const p = new Parts(south ? -1 : 1), s = rr(new T.Shape(), -0.325, 0.02, 0.325, DOOR.h - 0.02, 0.05); s.holes.push(rr(new T.Path(), -0.2, 0.84, 0.2, 1.84, 0.1)); p.add(slab(s, 0.08, 0.012), mx(0, 0, -0.04), '#ffffff', { r: 0.25, w: 3 }).add(G.box(0.05, 1.98, 0.09, 0.02, 1), mx(0.31, 1.03, 0), '#4a5070', { r: 0.8 }); return p.done(); }); // 本地 +x 是門縫那一側（有黑色膠條）
const glassMat = () => once('glass', () => veil('void main(){ float s = vO.x * .8 + vO.y * .6, f = fract(s * .55); float b = smoothstep(.0, .03, f) * smoothstep(.2, .17, f) + .6 * smoothstep(.26, .28, f) * smoothstep(.36, .34, f); float a = .10 + .20 * b; gl_FragColor = vec4(vec3(.80, .94, 1.) * a, a * .7); }', {}));
export class Train {
  constructor({ sp = 3, south = false } = {}) {
    this.g = new T.Group(); this.south = south; this.sp = sp; const k = south ? 1 : 0, geo = carGeo(sp, k); this.mat = once('trainM' + k, () => trainMat(k)); this.u = this.mat.userData.u; this.m = mesh(geo, this.mat, 'train'); this.g.add(this.m); this.op = new Float32Array(ND); this.nod = this.nv = 0; this.ox = null; this.vx = 0; this.half = sp * 3 + HEAD; // half：車子一半多長
    this.lf = new T.InstancedMesh(leafGeo(k), this.mat, ND * 2); this.lf.frustumCulled = false; this.lf.receiveShadow = true; this.lf.name = 'doors'; this.g.add(this.lf);
    if (!south) { const l = []; for (const c of [-1, 1]) for (const [a, b] of geo.userData.wins) l.push(new T.PlaneGeometry(b - a, 1.18).translate((c * sp * 3) / 2 + (a + b) / 2, 1.39, -0.07)); this.gl = mesh(once(`win-${sp.toFixed(2)}`, () => T.mergeGeometries(l)), glassMat(), 'glass'); this.lg = new T.InstancedMesh(once('leafG', () => new T.PlaneGeometry(0.4, 1).translate(0, 1.34, 0)), glassMat(), ND * 2); this.lg.frustumCulled = false; this.gl.renderOrder = this.lg.renderOrder = 4; this.g.add(this.gl, this.lg); }
    this.lamp = new T.InstancedMesh(once('lamp', () => G.cap(0.085, 0.14, 2, 8).rotateZ(PI / 2)), once('lampM', () => new T.MeshBasicMaterial({ toneMapped: false })), ND * 4); this.lamp.frustumCulled = false; this.lamp.name = 'lamps'; this.g.add(this.lamp); for (let i = 0; i < ND * 4; i++) this.lamp.setColorAt(i, C1.set('#fff')); this.livery('norm'); this.doors(0, [], 'idle', 0);
  }
  livery(k) { if (this.kind === k) return; this.kind = k; const L = LIVERY[k] || LIVERY.norm; this.u.uC1.value.set(L[0]); this.u.uC2.value.set(L[1]); this.u.uC3.value.set(L[2]); this.u.uK.value.set(L[3], 1.1, 0, 0); }
  // 門：D 是會開的那幾個 { i, cap, n, pin }；ph 階段；pt 這個階段過了幾秒
  doors(dt, D, ph, pt, t = 0) {
    let li = 0; const sz = this.south ? -1 : 1; for (let i = 0; i < ND; i++) {
      const d = D.find(q => q.i === i), x = (i - 2.5) * this.sp; let k = 0; if (d) { if (ph === 'open') { const u = pt; k = u < 0.12 ? -0.05 * Math.sin((u / 0.12) * PI) : back(sat((u - 0.12) / 0.42)) * 0.97; } else if (ph === 'close') k = 1 - sat((pt - 0.1) / 0.4) ** 1.6; if (d.pin > 0) k = Math.max(k, 0.42 + 0.3 * Math.sin((1 - d.pin / 0.5) * PI) + 0.05 * Math.sin(t * 60)); } this.op[i] = ph === 'open' || ph === 'close' ? k : damp(this.op[i], 0, 16, dt); // 先縮一下再滑開；夾到人會彈開
      for (const e of [-1, 1]) { const j = i * 2 + (e > 0 ? 1 : 0), X = x + e * (0.33 + this.op[i] * 0.6); M1.makeRotationY(e > 0 ? PI : 0); if (e > 0) M1.scale(V1.set(1, 1, 1)); M1.setPosition(X, 0, -0.2 * sz); this.lf.setMatrixAt(j, M1); this.lg?.setMatrixAt(j, M1); }
      const cap = d ? d.cap : 0, live = d && (ph === 'open' || ph === 'arrive' || ph === 'close'); for (const f of [1, -1]) for (let q = 0; q < 2; q++) { const show = live && q < cap && (this.south || f > 0), full = live && q < d.n; M1.makeTranslation(x + (cap > 1 ? (q - 0.5) * 0.46 : 0), this.south ? 1.63 : 2.32, (f > 0 ? 0.075 : -0.17) * sz); if (!show) M1.scale(V1.setScalar(0.0001)); else if (cap < 2) M1.scale(V1.set(1.7, 1, 1)); this.lamp.setMatrixAt(li, M1); if (full) C1.setRGB(2.2, 0.18, 0.1); else C1.setRGB(0.5, 2.1, 0.35).multiplyScalar(ph === 'open' ? 0.85 + 0.3 * Math.sin(t * 12) : 0.7); this.lamp.setColorAt(li++, C1); }
    }
    this.lf.instanceMatrix.needsUpdate = this.lamp.instanceMatrix.needsUpdate = this.lamp.instanceColor.needsUpdate = true; if (this.lg) this.lg.instanceMatrix.needsUpdate = true;
  }
  place(dt, x, show) { // 停車、起步時車身微微點頭
    this.g.visible = show; if (!show) { this.ox = null; this.nod = this.nv = 0; return; } const v = this.ox == null || dt <= 0 ? this.vx : (x - this.ox) / dt, a = this.ox == null ? 0 : clamp((v - this.vx) / Math.max(dt, 0.001), -60, 60); this.ox = x; this.vx = v; const h = Math.min(dt, 0.04); this.nv += (-90 * this.nod - 7 * this.nv + a * 0.012) * h; this.nod += this.nv * h; this.m.position.x = this.lf.position.x = 0; this.g.position.x = x; this.g.rotation.z = this.nod * 0.35; this.g.position.y = Math.abs(v) > 3 ? 0.012 * Math.sin(x * 2.2) : 0;
  }
  dispose() { this.g.parent?.remove(this.g); this.lf.dispose(); this.lg?.dispose(); this.lamp.dispose(); }
}

// ═════════ 頭像牌：誰上了車 ═════════
// 上車的瞬間在車頂邊緣（北側）／車身外側（南側）彈出一塊圓牌：玩家色的外圈＋毛孩的頭像，跟著車一起開走
export class Badges {
  constructor(L = []) { // L：每個人 { color, svg }
    this.g = new T.Group(); this.L = L.map(({ color, svg }) => {
      const c = document.createElement('canvas'); c.width = c.height = 192; const q = c.getContext('2d'), t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = T.LinearMipmapLinearFilter;
      const disc = im => { q.clearRect(0, 0, 192, 192); for (const [R, f] of [[95, '#1b2440'], [88, color], [69, '#fff8ea']]) { q.fillStyle = f; q.beginPath(); q.arc(96, 96, R, 0, TAU); q.fill(); } if (im) q.drawImage(im, 31, 29, 130, 130); t.needsUpdate = true; }; disc(null); if (svg) { const im = new Image(); im.onload = () => disc(im); im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg.replace('<svg ', '<svg width="192" height="192" ')); }
      const m = new T.Mesh(once('badge', () => new T.PlaneGeometry(1, 1)), new T.MeshBasicMaterial({ map: t, transparent: true, alphaTest: 0.05, toneMapped: false, fog: false })); m.renderOrder = 7; m.visible = false; m.name = 'badge'; this.g.add(m); return { m, t, k: 0 }; });
  }
  put(i, dt, s, x) { // s：哪一側（null＝收起來）；x：在哪
    const o = this.L[i]; if (!o) return; if (s == null) { o.k = 0; o.m.visible = false; return; } o.k = Math.min(1, o.k + dt * 3.2); const z = back(o.k); o.m.visible = true; o.m.scale.setScalar(Math.max(0.001, z) * (s ? 1.02 : 1.3)); o.m.rotation.x = -0.72; if (s) o.m.position.set(x, 0.34, this.zS); else o.m.position.set(x, 3.0 + 0.5 * Math.sin(o.k * PI), this.zN);
  }
  dispose() { this.g.parent?.remove(this.g); for (const o of this.L) { o.t.dispose(); o.m.material.dispose(); } }
}

// ═════════ 站長：一隻圓滾滾的狸貓 ═════════
export class Master {
  constructor() {
    this.g = new T.Group(); const p = new Parts(), F = '#a87b52', DK = '#5a3f32', CO = '#2c3a78'; this.b = new T.Group(); this.g.add(this.b);
    p.add(G.lathe([[0.001, 0.14], [0.3, 0.14], [0.46, 0.28], [0.5, 0.5], [0.43, 0.76], [0.28, 0.93], [0.001, 0.98]], 24), null, CO, { r: 0.6 }).add(G.tor(0.47, 0.035, 6, 24), mx(0, 0.4, 0, PI / 2, 0, 0, 1.03, 1.03, 1), CREAM, { r: 0.5 }); for (const q of [-1, 1]) p.add(G.ball(0.17, 12, 8), mx(q * 0.2, 0.1, 0.08, 0, 0, 0, 1, 0.7, 1.35), DK, { r: 0.6 }); for (let i = 0; i < 3; i++) for (const q of [-1, 1]) p.add(G.ball(0.036, 8, 6), mx(q * 0.12, 0.5 + i * 0.13, 0.47 - i * 0.035), YEL, { m: 0.5, r: 0.25 });
    p.add(G.ball(0.46, 24, 18), mx(0, 1.3, 0, 0, 0, 0, 1.08, 0.92, 0.95), F, { r: 0.85 }).add(G.ball(0.2, 16, 10), mx(0, 1.2, 0.37, 0, 0, 0, 1.15, 0.8, 0.75), CREAM, { r: 0.85 }).add(G.ball(0.065, 10, 8), mx(0, 1.27, 0.53, 0, 0, 0, 1.25, 0.85, 0.8), '#2b1f2b', { r: 0.2 });
    for (const q of [-1, 1]) p.add(G.ball(0.17, 14, 10), mx(q * 0.21, 1.32, 0.32, 0, q * 0.45, q * -0.35, 1.05, 0.78, 0.5), DK, { r: 0.85 }).add(G.ball(0.058, 10, 8), mx(q * 0.18, 1.345, 0.415, 0, q * 0.4), '#ffffff', { r: 0.2, e: 0.2 }).add(G.ball(0.042, 10, 8), mx(q * 0.178, 1.345, 0.452, 0, q * 0.4), '#1b1626', { r: 0.1 }).add(G.ball(0.14, 14, 10), mx(q * 0.36, 1.62, -0.05, 0, 0, 0, 1, 1, 0.6), F, { r: 0.85 }).add(G.ball(0.08, 10, 8), mx(q * 0.36, 1.62, 0.02, 0, 0, 0, 1, 1, 0.5), DK, { r: 0.85 }).add(G.ball(0.06, 8, 6), mx(q * 0.33, 1.2, 0.34, 0, q * 0.7, 0, 1.2, 0.7, 0.4), '#ff9a86', { r: 0.7 });
    p.add(G.lathe([[0.001, 0.2], [0.34, 0.2], [0.4, 0.13], [0.33, 0.02], [0.33, -0.08]], 24), mx(0, 1.68, -0.02, 0.05), CO, { r: 0.5 }).add(G.cyl(0.335, 0.335, 0.1, 24, true), mx(0, 1.65, -0.02, 0.05), CORAL, { r: 0.4 }).add(G.ball(0.24, 16, 8), mx(0, 1.6, 0.26, 0.25, 0, 0, 1.1, 0.16, 0.8), '#1b2247', { r: 0.25 }).add(G.ball(0.06, 10, 8), mx(0, 1.68, 0.32, 0, 0, 0, 1, 1, 0.5), YEL, { m: 0.6, r: 0.2 }); // 制帽
    for (let i = 0; i < 4; i++) p.add(G.ball(0.2 - Math.abs(i - 1.4) * 0.025, 14, 10), mx(0, 0.34 + i * 0.13, -0.5 - i * 0.12), i % 2 ? DK : F, { r: 0.85 }); this.b.add(mesh(p.done(), base(), 'master', true));
    this.a = [-1, 1].map(q => { const k = new Parts(); k.add(G.cap(0.105, 0.24, 5, 12), mx(0, -0.17, 0), CO, { r: 0.6 }).add(G.cyl(0.118, 0.118, 0.06, 14), mx(0, -0.31, 0), YEL, { r: 0.4 }).add(G.ball(0.125, 14, 10), mx(0, -0.42, 0), '#fffdf6', { r: 0.5 }); if (q < 0) k.add(G.cap(0.03, 0.12, 4, 8), mx(0, -0.55, 0.0), '#fffdf6', { r: 0.5 }); const g = new T.Group(); g.position.set(q * 0.42, 0.82, 0.04); g.add(mesh(k.done(), base(), 'arm', true)); this.b.add(g); return g; });
    this.w = mesh(new Parts().add(G.cyl(0.05, 0.05, 0.09, 12), mx(0, 0, 0, 0, 0, PI / 2), YEL, { m: 0.6, r: 0.2 }).add(G.box(0.06, 0.05, 0.13, 0.02, 1), mx(0, 0.03, 0.06), YEL, { m: 0.6, r: 0.2 }).done(), base(), 'whistle'); this.w.position.set(0, 1.12, 0.56); this.b.add(this.w); this.s = { r: 0.2, l: 0.2, rx: 0, y: 0, wh: 0 };
  }
  update(dt, t, L) { // 廣播：指著進站的那一側確認；開門：招手；關門：吹哨、舉手；通過：兩手張開擋住
    const s = this.s; let r = 0.25, l = 0.25, rx = 0, y = -0.5, wh = 0, q = null, sd = 0; if (L) { const i = L.findIndex(e => e.ph !== 'idle'); if (i >= 0) { q = L[i]; sd = i ? 1 : -1; } }
    if (q) { if (q.kind === 'pass' && q.ph !== 'depart') { r = 1.7; l = 1.7; wh = 1; y = sd > 0 ? -0.35 : -0.9; } else if (q.ph === 'announce' || q.ph === 'arrive') { r = 1.55; rx = sd > 0 ? -0.5 : 0.5; y = sd > 0 ? -0.2 : -1.15; } else if (q.ph === 'open') { r = 2.3 + 0.45 * Math.sin(t * 9); y = -0.6; } else if (q.ph === 'close') { r = 2.95; wh = 1; } else if (q.ph === 'depart') { r = 2.6; l = 0.5; } }
    for (const [k, v] of [['r', r], ['l', l], ['rx', rx], ['y', y], ['wh', wh]]) s[k] = damp(s[k], v, 11, dt); this.a[0].rotation.set(s.rx, 0, -s.r); this.a[1].rotation.set(0, 0, s.l); this.g.rotation.y = s.y; const b = Math.sin(t * 3.2) * 0.012 + s.wh * 0.02 * Math.sin(t * 40); this.b.scale.set(1 - b * 0.5, 1 + b, 1 - b * 0.5); this.w.scale.setScalar(Math.max(0.001, s.wh));
  }
  dispose() { this.g.parent?.remove(this.g); this.g.traverse(o => o.geometry && !o.geometry.userData.shared && o.geometry.dispose()); }
}

// ═════════ 通過列車的風：沿著月台邊緣一條一條往前衝的白線 ═════════
const uW = { uK: U(0) }, windMat = () => once('wind', () => veil('uniform float uK; void main(){ vec2 q = vec2(vUv.x * 9. - uTime * 5.5, vUv.y * 13.); float r = floor(q.y), h = h21(vec2(r, 3.)), u = fract(q.x * (.5 + h * .5) + h * 7.), v = abs(fract(q.y) - .5) * 2.; float a = smoothstep(0., .5, u) * smoothstep(1., .86, u) * smoothstep(.55, .1, v) * step(.35, h) * smoothstep(0., .08, vUv.x) * smoothstep(1., .92, vUv.x) * uK * .5; gl_FragColor = vec4(vec3(1.1) * a, a * .6); }', uW));
export class Wind {
  constructor({ hw = 9.5, hd = 2.7 } = {}) { this.g = new T.Group(); this.hd = hd; this.k = 0; const l = [new T.PlaneGeometry(hw * 2.6, 1.9).rotateX(-PI / 2 + 0.5).translate(0, 0.75, 0), new T.PlaneGeometry(hw * 2.6, 1.6).rotateX(-PI / 2).translate(0, 0.12, -0.2)]; this.m = new T.Mesh(T.mergeGeometries(l), windMat()); this.m.renderOrder = 6; this.m.frustumCulled = false; this.g.add(this.m); }
  update(dt, side) { if (side >= 0) this.g.position.z = (side ? 1 : -1) * (this.hd - 0.55); this.k = damp(this.k, side >= 0 ? 1 : 0, 8, dt); uW.uK.value = this.k; this.g.visible = this.k > 0.02; }
  dispose() { this.g.parent?.remove(this.g); this.m.geometry.dispose(); }
}

// ═════════ 全部包在一起 ═════════
const ARR = 0.9; // 廣播的最後幾秒電車就開始從西邊滑進來
export class Scene {
  constructor({ hw = 9.5, hd = 2.7, sp = 3, park = null, who = [] } = {}) {
    this.g = new T.Group(); this.hw = hw; this.hd = hd; this.sp = sp; this.st = new Station({ hw, hd, sp }); this.tr = [0, 1].map(s => { const q = new Train({ sp, south: !!s }); q.g.position.z = (s ? 1 : -1) * (hd + GAP); if (s) q.g.scale.z = 0.8; return q; }); this.ms = new Master(); this.ms.g.position.set(hw + 1.25, 0, 0.55); this.ms.g.scale.setScalar(1.05); this.wind = new Wind({ hw, hd }); this.g.add(this.st.g, this.tr[0].g, this.tr[1].g, this.ms.g, this.wind.g); this.bd = new Badges(who); this.bd.zN = -hd - GAP + 0.12; this.bd.zS = hd + GAP + CARD * 0.8 + 0.4; /* 牌子往後斜，要離車身遠一點，上緣才不會插進去 */ this.g.add(this.bd.g); this.off = [null, null]; this.dep = [9, 9]; this.S = hw * 2 + 7; this.move(park);
  }
  move(park) { // 祭典的背景整個往北、往下挪：車站蓋在前面，鐵軌兩邊才不會撞到屋台和樹。離場時還原
    const m = park?.mt; if (!m?.g) return; const dz = -18, dy = -1.45; m.g.position.set(0, dy, dz); for (const b of m.block) b[1] += dz; for (const d of m.drum || []) { d[1] += dz; if (d.length > 4) d[4] += dy; } park.place?.(); this.undo = () => { m.g.position.set(0, 0, 0); for (const b of m.block) b[1] -= dz; for (const d of m.drum || []) { d[1] -= dz; if (d.length > 4) d[4] -= dy; } park.place?.(); };
  }
  // 電車現在的 x（null＝不在畫面裡）
  where(s, q, dt) {
    const S = this.S; if (q.ph === 'depart' && this.last?.[s] !== 'depart') this.dep[s] = 0; (this.last ||= [])[s] = q.ph; this.dep[s] += dt; const D = this.dep[s], gone = 8 * D * D;
    if (q.kind === 'pass' && q.ph === 'pass') return -this.hw - 16 + (q.pt / q.pT) * (this.hw * 2 + 50) - this.tr[s].half; if (q.ph === 'arrive' || (q.ph === 'announce' && q.kind !== 'pass' && q.pT - q.pt < ARR)) { const t = q.ph === 'arrive' ? ARR + q.pt : ARR - (q.pT - q.pt), T0 = ARR + 1.3, u = sat(t / T0); return -S * (1 - u) ** 2.1; } if (q.ph === 'open' || q.ph === 'close') return 0; if (gone < S * 1.15) return gone; return null;
  }
  update(dt, t, { T: L, fin = false } = NONE) {
    this.st.update(dt, t, { T: L, fin }); this.ms.update(dt, t, L); let w = -1; L?.forEach((q, s) => { const x = this.where(s, q, dt), tr = this.tr[s]; this.off[s] = x; if (x != null && (x < 0 || q.ph === 'pass')) tr.livery(q.kind); tr.place(dt, x ?? 0, x != null); if (x != null) tr.doors(dt, q.kind === 'pass' ? [] : q.doors, q.ph, q.pt, t); if (q.ph === 'pass') w = s; }); this.wind.update(dt, w);
  }
  dispose() { this.undo?.(); this.undo = null; for (const o of [this.st, ...this.tr, this.ms, this.wind, this.bd]) o.dispose(); this.g.parent?.remove(this.g); }
}

// 把所有材質先編好，第一次出現時才不會卡一下
export function warm(stage) {
  const sc = new Scene({ who: [{ color: '#ffffff' }] }), D = [{ i: 0, x: -7.5, cap: 2, n: 1, pin: 0 }]; sc.update(0.016, 1, { T: [{ ph: 'open', pt: 1, pT: 2, kind: 'norm', doors: D }, { ph: 'open', pt: 1, pT: 2, kind: 'gold', doors: D }] }); sc.bd.put(0, 1, 0, 0); sc.g.traverse(o => { o.visible = true; });
  const rt = stage.r.getRenderTarget(); stage.scene.add(sc.g); stage.r.setRenderTarget(stage.pipe.main || null); stage.r.compile(stage.scene, stage.dir.cam); stage.r.setRenderTarget(rt); stage.scene.remove(sc.g); sc.dispose();
}
