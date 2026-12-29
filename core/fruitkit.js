// 「水果地板」的 3D 美術：水池上的浮板（Deck）、報水果的大看板（Sign）。介面見 docs/API.md「core/fruitkit.js」。
// 做法：
// ・24 塊浮板是一個 InstancedMesh；底色、圓盤、水果、問號、紅白警告邊、金邊全部在著色器裡畫，每塊自己的數值放在實體屬性裡。
// ・水果圖示來自 icons.js 的 SVG，畫到一張 4 × 2 格的圖集（浮板和看板共用）。圖還沒好之前先放「色塊＋第一個字」，好了自動換上。
// ・換水果和蓋牌是同一套「翻牌片」過場：圖案切成幾條橫片各自翻面。只有圖案在翻，板子不動（上面站著人）。
import { T, SHARED } from './stage.js';
import { toy, G, mx } from './geo.js';
import { FRUITS } from './theme.js';
import { icon, ICON_NAMES } from './icons.js';
import { TAU, sat, lerp, smooth, back, damp, rng32 } from './util.js';

const PI = Math.PI, NONE = {}, C1 = new T.Color(), O = new T.Object3D(), M0 = new T.Matrix4().makeScale(0, 0, 0);
const CREAM = '#fff3dc', NAVY = '#1c2a5e', RED = '#f0182c', WATER = -0.5, GAP = 0.12, TH = 0.5;
const lin = hex => { C1.set(hex); return `vec3(${C1.r.toFixed(4)}, ${C1.g.toFixed(4)}, ${C1.b.toFixed(4)})`; };
const bag = new Map(), once = (k, fn) => { if (!bag.has(k)) { const v = fn(); if (v.isBufferGeometry) v.userData.shared = true; bag.set(k, v); } return bag.get(k); }; // 共用資源：第一次用到才建，之後一直留著
const N = FRUITS.length, HID = 6; // 圖集第 0～5 格是水果，第 6 格是問號
const idx = id => Math.max(0, FRUITS.findIndex(f => f.id === id));

// ───────── 圖集 ─────────
const CELL = 256;
function atlas() {
  return once('atlas', () => {
    const c = document.createElement('canvas'); c.width = CELL * 4; c.height = CELL * 2; const q = c.getContext('2d'), t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = T.LinearMipmapLinearFilter;
    const at = i => [(i % 4) * CELL, Math.floor(i / 4) * CELL], bg = (i, col) => { q.fillStyle = col; q.fillRect(...at(i), CELL, CELL); }; // 底色塗滿（跟圓盤同色），縮小時邊緣才不會出現黑邊
    bg(7, CREAM); q.textAlign = 'center'; q.textBaseline = 'middle'; q.lineJoin = q.lineCap = 'round';
    FRUITS.forEach((f, i) => {
      const [x, y] = at(i); bg(i, CREAM); q.fillStyle = f.color; q.strokeStyle = NAVY; q.lineWidth = 12; q.beginPath(); q.arc(x + 128, y + 128, 100, 0, TAU); q.fill(); q.stroke(); q.fillStyle = '#fff8ea'; q.font = '900 120px "YLY", sans-serif'; q.fillText(f.name[0], x + 128, y + 134);
      if (!ICON_NAMES.includes(f.id)) return; /* 圖示還沒做好：維持色塊 */
      const im = new Image(); im.onload = () => { bg(i, CREAM); q.drawImage(im, x + 6, y + 6, CELL - 12, CELL - 12); t.needsUpdate = true; }; im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(icon(f.id).replace('<svg ', `<svg width="${CELL}" height="${CELL}" `));
    });
    const [x, y] = at(HID); bg(HID, '#2f449c'); // 問號自己畫，不靠字型
    for (const [w, col] of [[62, NAVY], [36, '#ffe9a8']]) { q.strokeStyle = q.fillStyle = col; q.lineWidth = w; q.beginPath(); q.arc(x + 128, y + 88, 46, PI * 1.02, PI * 2.32); q.quadraticCurveTo(x + 128, y + 138, x + 128, y + 160); q.stroke(); q.beginPath(); q.arc(x + 128, y + 214, w * 0.62, 0, TAU); q.fill(); }
    return t;
  });
}
const uFace = () => once('uFace', () => ({ uMap: { value: atlas() }, uF: { value: [...FRUITS.map(f => new T.Color(f.color)), new T.Color('#1d2c70'), new T.Color(CREAM)] } }));
// 圖示取樣：q 是 −1～1（y 往上）、id 是第幾格
const FACE = `uniform sampler2D uMap; uniform vec3 uF[8];
  vec4 gQ; vec3 cell(vec2 q, float id){ id = floor(id + .5); vec2 u = clamp(q, -.985, .985) * .5 + .5; return textureGrad(uMap, vec2((mod(id, 4.) + u.x) / 4., 1. - (floor(id / 4.) + 1. - u.y) / 2.), gQ.xy * vec2(.125, .25), gQ.zw * vec2(.125, .25)).rgb; }
  float rbox(vec2 p, vec2 h, float r){ vec2 q = abs(p) - h + r; return min(max(q.x, q.y), 0.) + length(max(q, 0.)) - r; }`;

// ═════════ 浮板 ═════════
const CR = 0.36; // 平面上的圓角半徑
function padGeo(a, b) { // 圓角長方形的泡棉板（半寬 a、半深 b）：上緣倒圓角、側面中間一道凹溝
  const S = 6, P = [], prof = [[0.13, 0, 0, 1], [0.13, 0, 0.1, 1], [0.075, -0.02, 0.5, 0.86], [0.02, -0.075, 0.86, 0.5], [0, -0.14, 1, 0.1], [0, -0.23, 1, -0.3], [0.045, -0.26, 1, 0], [0.045, -0.3, 1, 0], [0, -0.33, 1, 0.3], [0, -0.42, 1, -0.1], [0.08, -TH, 0.5, -0.86]];
  for (const [sx, sz, s] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) for (let i = 0; i <= S; i++) { const t = (s + i / S) * PI / 2; P.push([sx * (a - CR), sz * (b - CR), Math.cos(t), Math.sin(t)]); }
  const m = P.length, pos = [0, 0, 0], nor = [0, 1, 0], id = []; for (const [ins, y, nh, ny] of prof) for (const [x, z, cx, cz] of P) { pos.push(x + cx * (CR - ins), y, z + cz * (CR - ins)); const l = Math.hypot(nh, ny); nor.push((cx * nh) / l, ny / l, (cz * nh) / l); }
  for (let i = 0; i < m; i++) { const j = (i + 1) % m; id.push(0, 1 + j, 1 + i); for (let r = 0; r < prof.length - 1; r++) { const u = 1 + r * m, v = u + m; id.push(u + i, u + j, v + i, u + j, v + j, v + i); } }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); g.setIndex(id); return g;
}
function skirtGeo(a, b) { // 沿著板子外圍的一圈水牆（uv：x 繞一圈、y 由下往上）；高度和外翻在著色器裡做
  const n = 96, h = 5, pos = [], uv = [], nor = [], id = [], pt = t => { const c = Math.cos(t), s = Math.sin(t), k = 1 / (Math.abs(c) ** 6 + Math.abs(s) ** 6) ** (1 / 6); return [c * k * a, s * k * b, c, s]; };
  const F = [], L = [0]; for (let i = 0; i <= 720; i++) { F.push(pt((i / 720) * TAU)); if (i) L.push(L[i - 1] + Math.hypot(F[i][0] - F[i - 1][0], F[i][1] - F[i - 1][1])); }
  const ring = []; for (let i = 0, q = 0; i <= n; i++) { while (q < 720 && L[q] < (i / n) * L[720] - 1e-6) q++; ring.push(F[q]); } // 照周長平均分，浪頭才不會擠在角落
  for (let j = 0; j <= h; j++) ring.forEach((p, i) => { pos.push(p[0], 0, p[1]); nor.push(p[2], 0, p[3]); uv.push(i / n, j / h); });
  for (let j = 0; j < h; j++) for (let i = 0; i < n; i++) { const p = j * (n + 1) + i, q = p + n + 1; id.push(p, q, p + 1, p + 1, q, q + 1); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(id); return g;
}
const DEEP = 1.9, SW = 0.43; // 完全沉下去時上表面在 y = −1.9（水面下 1.4）；down 走到 SW 時上表面剛好沒入水面
const DROPS = 640, FLIP = 0.42, SPLASH = 0.5; // 水珠上限、翻牌秒數、水花從炸開到收乾淨的秒數
export class Deck {
  constructor({ cols = 6, rows = 4, tw = 2.7, td = 2.3 } = NONE) {
    const n = (this.n = cols * rows), a = (tw - GAP) / 2, b = (td - GAP) / 2; this.a = a; this.b = b; this.g = new T.Group(); this.x = new Float32Array(n); this.z = new Float32Array(n);
    for (let i = 0; i < n; i++) { this.x[i] = ((i % cols) - (cols - 1) / 2) * tw; this.z[i] = (Math.floor(i / cols) - (rows - 1) / 2) * td; }
    this.cur = new Int8Array(n); this.old = new Int8Array(n); this.sw = new Float32Array(n).fill(1); this.d = new Float32Array(n); this.w = new Float32Array(n); this.pd = new Float32Array(n); this.wet = new Float32Array(n); this.dir = new Int8Array(n);
    this.t0 = new Float32Array(n).fill(-9); this.pw = new Float32Array(n); this.hd = 0; this.hv = new Float32Array(n); this.fin = 0; this.r = rng32(11); this.ph = new Float32Array(n).map(() => this.r());
    this.uB = { uSz: { value: new T.Vector4(a, b, 0, 0) } }; const at = (g, k) => { const x = new T.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(T.DynamicDrawUsage); g.setAttribute(k, x); return x; };
    // 一、板子。iA：現在的水果、原本的水果、換到哪（0～1）、蓋牌（0～1）；iB：警告、濕、留下來（keep）、隨機相位
    const pg = padGeo(a, b); this.A = at(pg, 'iA'); this.B = at(pg, 'iB');
    const mat = toy({ key: 'fr-pad', vertexColors: false, color: '#ffffff', roughness: 0.45, rim: 0.5, u: { ...uFace(), ...this.uB },
      vsHead: 'attribute vec4 iA, iB; varying vec4 vA, vB; varying vec3 vO;', vs: 'vA = iA; vB = iB; vO = position;',
      fsHead: `varying vec4 vA, vB; varying vec3 vO; uniform vec4 uSz; float gE, gW, gPx; vec4 gD; ${FACE}
        /* 一塊板子的圖案：主題色底＋奶油圓盤＋水果。圓盤和圖示往前後拉長一點，抵銷斜著看的壓扁 */
        vec3 art(vec2 p, float id){ vec2 h = uSz.xy, R = vec2(min(h.x, h.y) * .87, min(h.x, h.y) * .90); float hq = step(5.5, id); vec3 c = uF[int(id + .5)]; vec3 plate = mix(uF[7], ${lin('#2f449c')}, hq);
          float d = (length(p / R) - 1.) * R.x, px = gPx; c = mix(c, c * .62, smoothstep(.10 + px, .02, d) * .55); c = mix(c, plate, smoothstep(px, -px, d)); vec2 q = vec2(p.x, -p.y) / (R * vec2(.80, .86)); gQ = gD / (R * vec2(.80, .86)).xyxy * vec4(1., -1., 1., -1.); vec3 ic = cell(q, id); float m = smoothstep(px, -px, rbox(q, vec2(.98), .1)); return mix(c, ic, m * smoothstep(px, -px, d)); }
        /* 翻牌片：切成五條橫片，由遠到近一條一條翻 */
        vec3 flip(vec2 p, float f, float g, float t){ if (t <= .001) return art(p, f); if (t >= .999) return art(p, g); float n = 5., H = uSz.y * 2. / n, s = clamp(floor((p.y + uSz.y) / H), 0., n - 1.), v = ((p.y + uSz.y) / H - s) * 2. - 1.; float k = clamp(t * 2.2 - s * .3, 0., 1.), c = cos(k * 3.14159), ac = max(abs(c), .02); if (abs(v) > ac + .01) return ${lin('#101a40')}; vec2 q = vec2(p.x, (s + .5 + v / ac * .5) * H - uSz.y); return art(q, c > 0. ? f : g) * (.55 + .45 * ac) + .22 * (1. - ac); }`,
      fs: `{ gD = vec4(dFdx(vO.xz), dFdy(vO.xz)); gPx = fwidth(vO.x) + .001; /* 微分要在分支外面先算好 */ vec2 p = vO.xz, h = uSz.xy; float top = step(-.10, vO.y), ed = rbox(p, h, ${CR.toFixed(2)}), px = fwidth(ed) + .001; vec3 cr = ${lin(CREAM)}; gE = 0.; gW = 0.;
        float fr = vA.z >= .999 ? vA.x : vA.y; vec3 c;
        if (vA.w <= .001) c = flip(p, vA.y, vA.x, vA.z); else c = flip(p, fr, 6., vA.w);
        vec3 rimC = cr; float bw = .17;
        rimC = mix(rimC, vec3(1., .60, .03), uSz.z); gE += uSz.z * (.25 + .7 * smoothstep(.8, 1., sin(atan(p.y, p.x) * 2. - uTime * 4. + vB.w * 6.28))); /* 最後衝刺：一圈金邊，光沿著邊跑 */
        float wn = vB.x; if (wn > .01) { float s = sin((p.x + p.y) * 7. - uTime * 9.), ps = fwidth(s) * .75 + .02; rimC = mix(rimC, mix(${lin(RED)}, ${lin('#f3e6d0')}, smoothstep(-ps, ps, s)), smoothstep(0., .15, wn)); gE *= 1. - smoothstep(0., .15, wn); bw = .17 + .10 * smoothstep(0., .2, wn); }
        float kp = vB.z; if (kp > .01) { float sn = sin(atan(p.y / h.y, p.x / h.x) * 10. - uTime * 6.), sp = fwidth(vO.x) * 4. + .05; vec3 au = mix(vec3(1., .40, .0), vec3(1., .93, .74), smoothstep(-sp, sp, sn)); rimC = mix(rimC, au, kp); gE = mix(gE, .26 + .14 * sin(uTime * 7.), kp); bw = mix(bw, .25, kp); } /* 留下來的板子：金白相間的外框沿著邊跑（香蕉板本來就是黃的，要靠白色那幾段才跳得出來） */
        float rim = smoothstep(-px, px, ed + bw); vec3 side = mix(cr, cr * .72, smoothstep(.03, .0, abs(vO.y + .28) - .02)); side = mix(side, mix(cr, ${lin('#7fc4ea')}, .55), smoothstep(-.36, -.5, vO.y));
        diffuseColor.rgb = mix(side, mix(c, rimC, rim), top); gE = .05 + .10 * top * (1. - smoothstep(0., .15, vB.x)) + gE * mix(0., rim, top);
        if (vB.y > .01) { float rv = sin(p.x * 7. + sin(p.y * 3. + vB.w * 20.) * 1.2) * sin(p.x * 3.1 + vB.w * 9.), fl = sin(p.y * 5. - uTime * 7. + rv * 2.); gW = vB.y * mix(.75, smoothstep(-.35, .5, rv + fl * .4), .6); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * .72 + vec3(.05, .16, .2), gW * .55); diffuseColor.rgb += vec3(.55, .75, .8) * smoothstep(.72, .95, rv * .5 + fl * .5) * vB.y * .7; } /* 剛浮上來：水一條一條往外流，慢慢乾 */
      }`,
      fsN: 'roughnessFactor = mix(roughnessFactor, .08, gW); totalEmissiveRadiance += diffuseColor.rgb * gE;' });
    this.m = new T.InstancedMesh(pg, mat, n); this.m.castShadow = this.m.receiveShadow = true;
    // 二、水面上的圖樣：板子邊的泡沫、往外擴的水波、沉下去之後水底淡淡的顏色（看得出它會從哪裡冒上來）。iC：沉多深、水花開始幾秒、力道、相位；iD：顏色、留下來
    const fg = new T.InstancedBufferGeometry(); { const p = new T.PlaneGeometry(2, 2).rotateX(-PI / 2); fg.index = p.index; fg.setAttribute('position', p.attributes.position); } const F = new Float32Array(n * 4); for (let i = 0; i < n; i++) F.set([this.x[i], this.z[i], 0, 0], i * 4); fg.setAttribute('iP', new T.InstancedBufferAttribute(F, 4)); this.C = at(fg, 'iC'); this.D = at(fg, 'iD'); fg.instanceCount = n;
    const uL = (this.uL = { value: new T.Color(1, 1, 1) }), DEC = { transparent: true, depthWrite: false, premultipliedAlpha: true, fog: false }, U = { uTime: SHARED.uTime, ...this.uB, uL };
    this.foam = new T.Mesh(fg, new T.ShaderMaterial({ ...DEC, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, uniforms: U,
      vertexShader: `attribute vec4 iP, iC, iD; uniform vec4 uSz; varying vec2 q; varying vec4 vC, vD; void main(){ q = position.xz * (uSz.xy + .75); vC = iC; vD = iD; gl_Position = projectionMatrix * modelViewMatrix * vec4(iP.x + q.x, ${(WATER + 0.02).toFixed(2)}, iP.y + q.y, 1.); }`,
      fragmentShader: `uniform float uTime; uniform vec4 uSz; uniform vec3 uL; varying vec2 q; varying vec4 vC, vD; float rb(vec2 p, vec2 h, float r){ vec2 k = abs(p) - h + r; return min(max(k.x, k.y), 0.) + length(max(k, 0.)) - r; }
        void main(){ float d = rb(q, uSz.xy, ${CR.toFixed(2)}), px = fwidth(d) + .002, a = 0., wb = sin(atan(q.y, q.x) * 9. + uTime * 2. + vC.w * 40.) * .5 + sin(atan(q.y, q.x) * 17. - uTime * 2.7) * .3; vec3 c = vec3(0.); float sunk = smoothstep(.3, .6, vC.x), age = vC.y, lim = smoothstep(.75, .45, d);
          float gh = sunk * smoothstep(.1, -.95, d) * .20 * (1. - smoothstep(.5, .95, vC.x)); c = vD.rgb * gh; a = gh; /* 往下沉時一點點淡淡的色暈，到水底就完全看不見 */
          float fo = (1. - sunk) * smoothstep(.13 + .04 * wb + px, .08 + .04 * wb - px, d) * .7; c = mix(c, vec3(.93, .98, .98), fo); a = max(a, fo); /* 貼著板子的泡沫 */
          if (age < ${SPLASH.toFixed(2)}) { float k = age / ${SPLASH.toFixed(2)}, e = min(vC.z * 1.6, 1.) * (1. - k) * (1. - k * k), R = .22 * k; float w1 = smoothstep(.09, .02, abs(d - R + .05 * wb)) * .4 * (1. - sunk); float in1 = smoothstep(.1, -.35, d) * sunk * smoothstep(-.5, .7, sin(q.x * 4. + sin(q.y * 3. + uTime * 2.) * 1.3 + vC.w * 30.) * sin(q.y * 4.4 + sin(q.x * 3. - uTime * 2.) * 1.4 + vC.w * 17.)) * .85; float s = max(w1, in1) * e * lim; c = mix(c, vec3(.96, 1., 1.), s); a = max(a, s); } /* 翻上來的白沫：半秒內整片淡掉（不是縮成碎點） */
          c *= uL; if (vD.w > .01) { float g = smoothstep(.62, .0, d) * vD.w * (.62 + .18 * sin(uTime * 7.)); g *= g; c = mix(c, vec3(1.25, .78, .14), g); a = max(a, g); } /* 留下來的板子：外圍水面一圈金光 */
          gl_FragColor = vec4(c, a); }` })); this.foam.frustumCulled = false; this.foam.renderOrder = 1; this.foam.onBeforeRender = (R, scene) => { if (scene.fog) uL.value.copy(scene.fog.color).multiplyScalar(0.75).addScalar(0.32); }; /* 泡沫和水牆不吃光線，用遠景霧的顏色讓它跟著時段變 */
    // 三、水牆：沉下去（或冒上來）的瞬間沿著板子四邊噴起來的一圈水
    const sg = new T.InstancedBufferGeometry(), sk = skirtGeo(a, b); sg.index = sk.index; for (const k of ['position', 'normal', 'uv']) sg.setAttribute(k, sk.attributes[k]); sg.setAttribute('iP', fg.attributes.iP); sg.setAttribute('iC', this.C); sg.instanceCount = n;
    this.skirt = new T.Mesh(sg, new T.ShaderMaterial({ ...DEC, side: T.DoubleSide, uniforms: U,
      vertexShader: `attribute vec4 iP, iC; varying vec2 vU; varying float vK, vH; void main(){ float k = clamp(iC.y / ${SPLASH.toFixed(2)}, 0., 1.), on = step(iC.y, ${SPLASH.toFixed(2)}) * step(.01, iC.z); vU = uv; vK = k; float a = uv.x * 6.28318, j = .76 + .20 * sin(a * 9. + iC.w * 50.) + .12 * sin(a * 5. + iC.w * 23.); float h = iC.z * 1.05 * j * 4. * k * (1. - k) * on; vH = h; vec3 p = position + normal * (uv.y * uv.y * (.12 + .55 * k) + .02); p.y = ${WATER.toFixed(2)} + uv.y * h; gl_Position = on > .5 ? projectionMatrix * modelViewMatrix * vec4(p.x + iP.x, p.y, p.z + iP.y, 1.) : vec4(9., 9., 9., 1.); }`,
      fragmentShader: `uniform vec3 uL; varying vec2 vU; varying float vK, vH; void main(){ float y = vU.y, s = .5 + .5 * sin(vU.x * 6.28318 * 14. + 2. * y) * sin(vU.x * 6.28318 * 5. + 2.); float a = smoothstep(1.0, .90, y + .06 * s) * (1. - smoothstep(.65, 1., vK)) * mix(.62, .92, y); vec3 c = mix(vec3(.26, .72, .92), vec3(.95, 1., 1.), clamp(smoothstep(.55, .85, y + .12 * s) + smoothstep(.7, .95, s) * .35, 0., 1.)); gl_FragColor = vec4(c * uL * a, a); }` })); this.skirt.frustumCulled = false; this.skirt.renderOrder = 3;
    // 四、水珠（一個池子，全部的板子共用）
    this.dm = new T.InstancedMesh(new T.SphereGeometry(1, 9, 7), once('drop', () => toy({ key: 'fr-drop', vertexColors: false, color: '#a6e6fb', roughness: 0.12, rim: 1.6, fsN: 'totalEmissiveRadiance += diffuseColor.rgb * .35;' })), DROPS); this.dm.instanceMatrix.setUsage(T.DynamicDrawUsage); this.dm.frustumCulled = false; this.dm.count = 0; this.P = new Float32Array(DROPS * 8); this.np = 0; // 每顆：x y z vx vy vz 大小 剩餘秒數
    this.m.frustumCulled = false; this.m.instanceMatrix.setUsage(T.DynamicDrawUsage); this.g.add(this.m, this.foam, this.skirt, this.dm); this.down = this.warn = this.keep = null; this.kp = new Float32Array(n); for (let i = 0; i < n; i++) this.cur[i] = this.old[i] = i % N; this.update(0, 0);
  }
  set(i, id) { const v = idx(id); if (i < 0 || i >= this.n || v === this.cur[i]) return; this.old[i] = this.cur[i]; this.cur[i] = v; this.sw[i] = this.d[i] > 0.8 || this.hv[i] > 0.99 ? 1 : 0; } // 在水底或蓋著的時候直接換，看得到的時候才播翻牌
  drop(x, y, z, vx, vy, vz, s, life) { if (this.np >= DROPS) return; const o = this.np++ * 8, P = this.P; P[o] = x; P[o + 1] = y; P[o + 2] = z; P[o + 3] = vx; P[o + 4] = vy; P[o + 5] = vz; P[o + 6] = s; P[o + 7] = life; }
  burst(i, n, pw, time) { // 沿著板子四邊往外噴一圈水珠
    const r = this.r, { a, b } = this; this.t0[i] = time; this.pw[i] = pw;
    for (let q = 0; q < n; q++) { const u = r() * (a + b) * 2, lr = u > a * 2, s = r() < 0.5 ? -1 : 1, X = lr ? s * a : (r() * 2 - 1) * a, Z = lr ? (r() * 2 - 1) * b : s * b, o = (0.4 + r() * 1.5) * pw; this.drop(this.x[i] + X, WATER + 0.05, this.z[i] + Z, lr ? s * o : (r() - 0.5) * 1.2, (1.8 + r() * 1.7) * pw ** 0.6, lr ? (r() - 0.5) * 1.2 : s * o, 0.05 + r() * r() * 0.12, SPLASH + 0.05); }
  }
  update(dt, time, s = NONE) { // down、warn、keep：每塊 0～1 的陣列；hide、fin
    const { n, A, B, C, D } = this, h = Math.min(dt, 0.05), W = SHARED.uTime.value, dn = (this.down = s.down ?? this.down), wa = (this.warn = s.warn ?? this.warn), ke = (this.keep = s.keep ?? this.keep); this.hd = s.hide ?? this.hd; this.fv = s.fin ?? this.fv; this.fin = damp(this.fin, this.fv ? 1 : 0, 6, dt); this.uB.uSz.value.z = this.fin;
    for (let i = 0; i < n; i++) {
      const d = (this.d[i] = sat(dn?.[i] ?? 0)), w = (this.w[i] = sat(wa?.[i] ?? 0) * (1 - sat(d * 3))), p = this.pd[i], ph = this.ph[i], o = i * 4, kp = (this.kp[i] = d > 0.02 ? 0 : damp(this.kp[i], sat(ke?.[i] ?? 0), 12, dt));
      if (dt > 0) {
        if (p < 0.02 && d >= 0.02) { this.t0[i] = time; this.pw[i] = 0.35; } // 剛開始往下：先一圈小水波
        if (p < SW && d >= SW) this.burst(i, 24, 1, time); else if (p > SW && d <= SW) { this.burst(i, 16, 0.72, time); this.wet[i] = 1; } // 沒入水面、冒出水面
        if (this.wet[i] > 0.35 && d < SW && this.r() < h * 26) { const lr = this.r() < 0.3, q = this.r() < 0.5 ? -1 : 1, e = this.r() * 2 - 1; this.drop(this.x[i] + (lr ? q * this.a : e * this.a), -0.08 - DEEP * d ** 1.6, this.z[i] + (lr ? e * this.b : this.b), lr ? q * 0.3 : 0, 0.1, lr ? 0 : 0.3, 0.05 + this.r() * 0.04, 0.6); } // 滴水
      } this.pd[i] = d; if (d < SW) this.wet[i] = Math.max(0, this.wet[i] - dt / 1.7); if (this.sw[i] < 1) this.sw[i] = Math.min(1, this.sw[i] + dt / FLIP);
      const hv = (this.hv[i] = sat(this.hd * 1.6 - ph * 0.6)), up = d < SW && this.wet[i] > 0 ? this.wet[i] ** 2 : 0; // 蓋牌時每塊錯開一點
      if (d >= 0.999) this.m.setMatrixAt(i, M0); // 完全在水底：不畫
      else { const y = -DEEP * d ** 1.6 - 0.06 * w + 0.08 * kp - 0.014 * (1 + Math.sin(time * 1.7 + ph * TAU)) * (1 - w) + 0.05 * up * Math.sin((1 - this.wet[i]) * 22), t = Math.sin(d * PI) * 0.13, j = 0.045 * w; O.position.set(this.x[i] + j * Math.sin(time * 71 + ph * 30), y, this.z[i] + j * Math.sin(time * 63 + ph * 50)); O.rotation.set(t * (ph > 0.5 ? 1 : -1) + 0.018 * w * Math.sin(time * 53 + ph * 9) + 0.02 * up * Math.sin(time * 9), 0, t * (((ph * 7) % 1) - 0.5) * 2 + 0.014 * w * Math.sin(time * 47)); O.scale.setScalar(1); O.updateMatrix(); this.m.setMatrixAt(i, O.matrix); }
      A.array.set([this.cur[i], this.old[i], smooth(0, 1, this.sw[i]), hv], o); B.array.set([w, this.wet[i], kp, ph], o); C.array.set([d, time - this.t0[i], this.pw[i], ph], o); C1.set(hv > 0.5 ? '#1d2c70' : FRUITS[this.cur[i]].color); D.array.set([C1.r, C1.g, C1.b, kp], o);
    }
    for (const x of [A, B, C, D, this.m.instanceMatrix]) x.needsUpdate = true;
    const P = this.P; let k = 0; for (let i = 0; i < this.np; i++) { const o = i * 8; P[o + 4] -= 13 * h; P[o] += P[o + 3] * h; P[o + 1] += P[o + 4] * h; P[o + 2] += P[o + 5] * h; P[o + 7] -= h; if (P[o + 7] <= 0 || (P[o + 1] < WATER && P[o + 4] < 0)) continue; if (k !== i) P.copyWithin(k * 8, o, o + 8); const q = k * 8, v = Math.min(1.9, 1 + Math.abs(P[q + 4]) * 0.14), z = P[q + 6]; O.position.set(P[q], P[q + 1], P[q + 2]); O.rotation.set(0, 0, -Math.atan2(P[q + 3], Math.abs(P[q + 4]) + 0.5) * Math.sign(P[q + 4] || 1)); O.scale.set(z / Math.sqrt(v), z * v, z / Math.sqrt(v)); O.updateMatrix(); this.dm.setMatrixAt(k++, O.matrix); }
    this.np = this.dm.count = k; this.dm.visible = k > 0; if (k) this.dm.instanceMatrix.needsUpdate = true;
    let sp = false; for (let i = 0; i < n; i++) if (time - this.t0[i] < SPLASH) sp = true; this.skirt.visible = sp;
  }
  dispose() { this.g.parent?.remove(this.g); for (const e of [this.m, this.foam, this.skirt, this.dm]) e.geometry.dispose(); for (const e of [this.m, this.foam, this.skirt]) e.material.dispose(); this.m.dispose(); this.dm.dispose(); }
}

// ═════════ 看板 ═════════
// 零件合併：每個頂點自帶顏色與（粗糙度、自發光、旗標、編號）
class Parts {
  constructor() { this.l = []; }
  add(geo, m, c, p = NONE) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone(); for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); const n = g.attributes.position.count, a = new Float32Array(n * 3), b = new Float32Array(n * 4); C1.set(c);
    for (let i = 0; i < n; i++) { a.set([C1.r, C1.g, C1.b], i * 3); b.set([p.r ?? 0.32, p.e ?? 0.05, p.w ?? 0, p.i ?? 0], i * 4); } g.setAttribute('color', new T.BufferAttribute(a, 3)); g.setAttribute('aP', new T.BufferAttribute(b, 4)); if (m) g.applyMatrix4(m); this.l.push(g); return this;
  }
  done() { const g = T.mergeGeometries(this.l, false); g.computeBoundingSphere(); for (const x of this.l) x.dispose(); return g; }
}
const SWD = 5, SHT = 3, BASE = 0.15, NB = 48, TILT = -0.2; // 螢幕寬、高、底邊的 y（離水面 0.65：再高的話，圖示會被畫面上方的計時器蓋住）、燈泡數、往後仰
export class Sign {
  constructor() {
    this.g = new T.Group(); this.u = { uS: { value: new T.Vector4() }, uT: { value: new T.Vector4() }, uR: { value: new T.Vector3() } }; // uS：叫到的水果、喊出來的進度、蓋牌、最後衝刺；uT：剩多少、有沒有在倒數、轉動模糊、時間；uR：三條拉霸各自的位置
    const cy = BASE + SHT / 2, at = m => mx(0, cy, 0, TILT).multiply(m), X = SWD / 2 + 0.17, Y = SHT / 2 + 0.17;
    const solid = (key, o) => toy({ rim: 1.15, key: 'fr-' + key, u: this.u, vsHead: 'attribute vec4 aP; varying vec4 vP;', vs: 'vP = aP;', fsHead: 'varying vec4 vP; uniform vec4 uS, uT;' + (o.h || ''), fs: o.fs || '', fsN: 'roughnessFactor = vP.x; totalEmissiveRadiance += diffuseColor.rgb * vP.y;' + (o.n || '') });
    const p = new Parts(); // 旗標 1＝外框（蓋牌時變深藍）
    for (const q of [-1, 1]) { for (let j = 0; j < 5; j++) p.add(new T.CylinderGeometry(0.2, 0.2, 0.5, 24, 1, true), mx(q * 1.75, -1.15 + j * 0.5, -0.32), j % 2 ? '#ff7eb6' : CREAM); p.add(G.tor(0.46, 0.2, 14, 36), mx(q * 1.75, WATER + 0.06, -0.32, PI / 2), '#ffb35c'); p.add(G.ball(0.3, 22, 16), mx(q * 1.75, 0.02, -0.32, 0, 0, 0, 1, 0.55, 1), CREAM); }
    p.add(G.box(SWD + 0.72, SHT + 0.72, 0.5, 0.24, 5), at(mx(0, 0, -0.1)), '#ff6fae', { w: 1, e: 0.08 }).add(G.box(SWD + 0.12, SHT + 0.12, 0.3, 0.14, 3), at(mx(0, 0, 0.06)), NAVY); for (const q of [-1, 1]) p.add(G.ball(0.24, 20, 14), at(mx(q * (SWD / 2 + 0.3), SHT / 2 + 0.3, 0)), '#ffd23f', { e: 0.2 });
    this.body = new T.Mesh(p.done(), (this.bm = solid('sign', { fs: `if (vP.z > .5) { diffuseColor.rgb = mix(diffuseColor.rgb, ${lin('#2c3f98')}, uS.z); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1., .56, .02), uS.w); }` }))); this.body.castShadow = this.body.receiveShadow = true;
    const b = new Parts(), per = 4 * (X + Y); // 燈泡：編號是「離螢幕底邊中央多遠」（0～1），所以由上往下、左右對稱地熄，最後剩底下那幾顆（上面會被計時器蓋到）
    for (let i = 0; i < NB; i++) { let s = ((i + 0.5) / NB) * per, x, y; const f = Math.min(i + 0.5, NB - i - 0.5) / (NB / 2); if (s < X) { x = s; y = -Y; } else if ((s -= X) < 2 * Y) { x = X; y = -Y + s; } else if ((s -= 2 * Y) < 2 * X) { x = X - s; y = Y; } else if ((s -= 2 * X) < 2 * Y) { x = -X; y = Y - s; } else { x = -X + s - 2 * Y; y = -Y; } b.add(G.ball(0.12, 14, 10), at(mx(x, y, 0.19)), '#ffe2a0', { e: 0, w: f, i }); }
    this.bulb = new T.Mesh(b.done(), (this.lm = solid('bulb', { fs: `float ct = uT.y, onb = step(vP.z, uT.x), ch = smoothstep(-.1, .6, sin(vP.w * 2.0944 - uT.w * (5. + 7. * uS.w))), hot = ct * step(uT.x, .3), bk = .55 + .45 * sin(uT.w * 22.); diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.10, .12, .26), mix(vec3(1., .82, .34), vec3(1., .05, .06), hot), onb), ct);`, n: 'totalEmissiveRadiance += diffuseColor.rgb * mix(.15 + 1.5 * ch, onb * mix(1.6, .6 + 2.2 * bk, hot), ct);' })));
    // 螢幕：自己會亮，不吃光線
    this.scr = new T.Mesh(new T.PlaneGeometry(SWD, SHT), new T.ShaderMaterial({ fog: false, uniforms: { ...this.u, ...uFace() }, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      vertexShader: 'varying vec2 q; void main(){ q = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec2 q; uniform vec4 uS, uT; uniform vec3 uR; ${FACE}
        vec3 badge(vec2 p, float r, float id, vec3 bg){ float d = length(p) - r, px = fwidth(p.x) + .001; vec3 c = mix(bg, ${lin(NAVY)}, smoothstep(px, -px, d - .07)); vec3 pl = id > 5.5 ? ${lin('#2f449c')} : uF[7]; c = mix(c, pl, smoothstep(px, -px, d)); vec2 k = p / (r * .84); gQ = vec4(dFdx(q), dFdy(q)) / (r * .84); return mix(c, cell(k, id), smoothstep(px, -px, rbox(k, vec2(.98), .1)) * smoothstep(px, -px, d)); }
        void main(){ float px = fwidth(q.x) + .001, t = uT.w; vec3 c;
          { float w = ${(SWD / 3).toFixed(4)}, n = clamp(floor((q.x + ${(SWD / 2).toFixed(2)}) / w), 0., 2.), x = q.x + ${(SWD / 2).toFixed(2)} - (n + .5) * w; float pos = (n < .5 ? uR.x : n < 1.5 ? uR.y : uR.z), y = q.y / 1.75 + pos, id = mod(floor(y + .5), 6.); vec2 k = vec2(x, (fract(y + .5) - .5) * 1.75); c = badge(k, .70, id, uF[int(id + .5)]); vec3 av = uF[int(id + .5)] * .75 + .22; c = mix(c, av, uT.z * .45 * (.6 + .4 * sin(q.y * 9. + pos * 40.))); c *= 1. - .55 * smoothstep(.75, 1.5, abs(q.y)); c = mix(c, ${lin(NAVY)}, smoothstep(px, -px, w * .5 - abs(x) - .05)); }
          if (uS.z > .001) { vec3 b = ${lin('#141f52')}; for (int i = 0; i < 2; i++) { float s = i == 0 ? 1. : -1.; vec2 o = vec2(s * 1.35 * sin(t * 1.3 + s), -.2 + .2 * cos(t * 1.7 + s * 2.)); b += vec3(.16, .24, .55) * smoothstep(1.35, 1.1, length(q - o)); } vec2 k = (q - vec2(0., -.26)) / 1.14; gQ = vec4(dFdx(q), dFdy(q)) / 1.14; vec3 m = cell(k, 6.); float kq = smoothstep(.25, .6, m.r) * step(max(abs(k.x), abs(k.y)), .98); b = mix(b, vec3(1.15, .85, .32), kq); c = mix(c, b, uS.z * (1. - uT.z)); } /* 蓋牌：兩盞聚光掃來掃去，中間一個大問號 */
          float cl = uS.y; if (cl > .001) { float id = uS.x; vec3 f = uF[int(id + .5)]; float an = atan(q.x, q.y + .24), ry = sin(an * 12. + t * 1.5), pr = fwidth(ry) + .02; vec3 b = mix(f * .82, f * 1.05 + .10, smoothstep(-pr, pr, ry)); float z = 1. + .22 * (1. - uS.y) * 4. * uS.y + .03 * sin(t * 6.); b = badge(q - vec2(0., -.24), 1.14 * z * min(1., cl * 1.4), id, b); float R = length(q) - 3.2 * cl; c = mix(c, b, smoothstep(px, -px, R)); c += vec3(1.) * smoothstep(.25, 0., abs(R)) * (1. - cl); } /* 喊出來：水果色從中間炸開，圖示彈出來 */
          float ed = rbox(q, vec2(${(SWD / 2).toFixed(2)}, ${(SHT / 2).toFixed(2)}), .22); c = mix(${lin(NAVY)}, c, smoothstep(px, -px, ed)); gl_FragColor = vec4(c * 1.02, 1.); }` }));
    this.scr.applyMatrix4(at(mx(0, 0, 0.222))); this.g.add(this.body, this.bulb, this.scr); this.s = { fruit: null, spin: 0, left: 1, hide: 0, fin: 0 }; this.call = 0; this.id = 0; this.hq = 0; this.fq = 0; this.bl = 0; this.r = [0, 2.3, 4.1];
  }
  update(dt, time, st = NONE) { // fruit、spin、left、hide、fin
    const s = this.s; for (const k of Object.keys(s)) if (st[k] !== undefined) s[k] = st[k]; const spin = sat(+s.spin || 0), on = !!s.fruit && spin < 0.5; if (s.fruit) this.id = idx(s.fruit);
    this.call = on ? Math.min(1, this.call + dt / 0.32) : Math.max(0, this.call - dt / 0.16); this.bl = damp(this.bl, spin, 9, dt); this.hq = damp(this.hq, s.hide ? 1 : 0, 9, dt); this.fq = damp(this.fq, s.fin ? 1 : 0, 6, dt); [1, 1.27, 0.86].forEach((k, i) => { this.r[i] = (this.r[i] + dt * k * (0.35 + 9 * this.bl)) % 6; });
    const c = on ? back(this.call) : this.call; this.u.uS.value.set(this.id, Math.max(0, Math.min(1, c)), this.hq < 0.002 ? 0 : this.hq, this.fq); this.u.uT.value.set(sat(s.left), on ? 1 : 0, sat(this.bl), time); this.u.uR.value.set(...this.r);
    const k = 1 + 0.05 * Math.sin(this.call * PI) * (on ? 1 : 0), sh = on && s.left < 0.3 ? 0.012 * Math.sin(time * 50) : 0; this.g.scale.set(k, k, 1); this.body.rotation.z = this.bulb.rotation.z = sh; this.scr.rotation.set(TILT, 0, sh);
  }
  dispose() { this.g.parent?.remove(this.g); for (const e of [this.body, this.bulb, this.scr]) { e.geometry.dispose(); e.material.dispose(); } }
}

// 開場先把所有材質編好、圖集畫好，比賽開始才不會卡一下
export function warmFruit(stage) {
  const g = new T.Group(), all = [new Deck(), new Sign()], n = 24; for (const p of all) { p.update(0.016, 1, { down: new Array(n).fill(0.2), warn: new Array(n).fill(0), fruit: 'apple', hide: 0 }); p.update(0.016, 1.02, { down: new Array(n).fill(0.6) }); p.g.traverse(o => { o.visible = true; }); g.add(p.g); }
  const rt = stage.r.getRenderTarget(); stage.scene.add(g); stage.r.setRenderTarget(stage.pipe.main || null); stage.r.compile(stage.scene, stage.dir.cam); stage.r.setRenderTarget(rt); stage.scene.remove(g); for (const p of all) p.dispose();
}
