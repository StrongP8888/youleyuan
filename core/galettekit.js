// 「國王餅」的 3D 美術：拼花地板與圍欄（Hall）、長桌（Table）、國王餅（Pies）、小瓷偶（Feves）、踏墊（Mats）、麵包師傅（Chef）、桌子底下的小孩（Kid）、紙皇冠（Crowns）、繩子（Cord）、鴿子和彩帶（Veil）、金光（Glow）。
// 規則檔（games/galette.js）不能直接 import 這個檔，一律從 view(V) 的 V.GL 拿（看 core/show.js 的 kit()）。最方便的用法是 Scene：一次建好全部，每格 update(dt, time, s)。
// 座標：場地中心在原點；長桌中心 z = −hd − 1.75、桌面高 TY；師傅站在桌子後面 z = −hd − 3.4。材質共用、只編一次（once），一次只會有一個 Scene 活著。
// 國王餅（galette des rois）：千層酥皮的圓餅，邊緣一圈壓紋，整片封口、刷蛋液烤成金棕色，表面用刀劃出從中心往外旋的弧線（rosace）。整個餅分成「大半個」和「前面那一塊」兩個 InstancedMesh，切開就是把前面那一塊掀起來——每一個餅用的是同一份幾何，長得一模一樣。
// 傳統：吃到小瓷偶（fève）的人當一天國王或王后、戴紙皇冠；年紀最小的小孩躲到桌子底下，喊每一塊要分給誰——所以桌巾底下有一隻小土撥鼠。
import { T, SHARED } from './stage.js';
import { toy, G, Kit, mx, NOISE } from './geo.js';
import { TAU, sat, clamp, lerp, smooth, back, damp, easeOut, rng32 } from './util.js';

const PI = Math.PI, C1 = new T.Color(), V1 = new T.Vector3(), V2 = new T.Vector3(), Q1 = new T.Quaternion(), Q2 = new T.Quaternion(), E1 = new T.Euler(), S1 = new T.Vector3(), M1 = new T.Matrix4(), M2 = new T.Matrix4(), M3 = new T.Matrix4(), HID = new T.Matrix4().makeScale(0, 0, 0), UP = new T.Vector3(0, 1, 0);
const lin = hex => { C1.set(hex); return `vec3(${C1.r.toFixed(4)}, ${C1.g.toFixed(4)}, ${C1.b.toFixed(4)})`; }, U = v => ({ value: v }), f3 = v => Number(v).toFixed(3);
const bag = new Map(), once = (k, fn) => { if (!bag.has(k)) { const v = fn(); (v.userData ||= {}).shared = true; bag.set(k, v); } return bag.get(k); }; // 共用資源：第一次用到才建，之後一直留著
const free = g => g.traverse(o => { if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); });
const NAVY = '#26346a', CREAM = '#fff3dc', WHITE = '#fffaf0', GOLD = '#ffc531', WOOD = '#c98f56', IRON = '#2f5a4c';
export const TY = 1.12, RP = 1.0, TILT = 0.36; // 桌面高度、餅的半徑、餅架往鏡頭傾多少（從高處看才看得到整個餅面）
const mats = () => once('mats', () => ({ matte: toy({ roughness: 0.82 }), gloss: toy({ roughness: 0.32, key: 'g' }), soft: toy({ roughness: 0.55, key: 'gl-soft' }), metal: toy({ roughness: 0.28, metalness: 0.75, key: 'm' }) }));
const inst = (geo, mat, n, cast = true) => { const m = new T.InstancedMesh(geo, mat, n); m.frustumCulled = false; m.castShadow = cast; m.receiveShadow = true; m.instanceMatrix.setUsage(T.DynamicDrawUsage); for (let i = 0; i < n; i++) m.setMatrixAt(i, HID); return m; };
const one = fn => { const k = new Kit(3); fn(k); return k.build({ a: DUM }).children[0].geometry; }, DUM = new T.MeshBasicMaterial(); // 把一串零件併成一個上好色的幾何（材質鍵一律 'a'）
const tube = (pts, r, n = 16, k = 8) => new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(p => new T.Vector3(...p))), n, r, k);

// ───────── 字圖：踏墊的號碼（1～6）、「1er」、桌巾上的法文。字型晚一點到就重畫 ─────────
function numTex() {
  return once('num', () => {
    const S = 256, c = document.createElement('canvas'); c.width = S * 4; c.height = S * 2; const q = c.getContext('2d'), t = new T.CanvasTexture(c); t.colorSpace = T.NoColorSpace; t.anisotropy = 8;
    const draw = () => { q.fillStyle = '#000'; q.fillRect(0, 0, c.width, c.height); q.fillStyle = '#fff'; q.textAlign = 'center'; q.textBaseline = 'alphabetic'; for (let i = 0; i < 6; i++) { q.font = `${S * 0.82}px "YLY Num", "Arial Black", sans-serif`; const s = String(i + 1), m = q.measureText(s), h = m.actualBoundingBoxAscent - m.actualBoundingBoxDescent; q.fillText(s, ((i % 4) + 0.5) * S - (m.actualBoundingBoxRight - m.actualBoundingBoxLeft) / 2, (Math.floor(i / 4) + 0.5) * S + h / 2); }
      const x0 = S * 2, y0 = S; q.font = `${S * 0.72}px "YLY Num", "Arial Black", sans-serif`; q.fillText('1', x0 + S * 0.32, y0 + S * 0.76); q.font = `900 ${S * 0.36}px "YLY", "Arial Black", sans-serif`; q.fillText('er', x0 + S * 0.68, y0 + S * 0.48); t.needsUpdate = true; };
    draw(); Promise.all([document.fonts?.load?.('40px "YLY Num"', '123456'), document.fonts?.load?.('900 40px "YLY"', 'er')]).then(draw).catch(() => {}); return t;
  });
}
function nameTex() {
  return once('name', () => {
    const c = document.createElement('canvas'); c.width = 1536; c.height = 192; const q = c.getContext('2d'), t = new T.CanvasTexture(c); t.colorSpace = T.NoColorSpace; t.anisotropy = 8;
    const draw = () => { q.fillStyle = '#000'; q.fillRect(0, 0, c.width, c.height); q.fillStyle = '#fff'; q.textAlign = 'center'; q.textBaseline = 'middle'; q.font = '900 132px "YLY", "Georgia", serif'; q.fillText('La galette des rois', 768, 100, 1500); t.needsUpdate = true; };
    draw(); document.fonts?.load?.('900 40px "YLY"', 'La galette des rois').then(draw).catch(() => {}); return t;
  });
}

// ═════════ 地板：人字拼花（point de Hongrie）＋踏墊那一排的深藍地毯；兩側和南邊的鑄鐵矮欄杆 ═════════
const uF = { uSz: U(new T.Vector4(8.5, 5.4, -1.7, -6.0)), uHot: U(0) }; // uSz：hw、hd、繩子的 z、桌子前緣的 z；uHot：可以上去站了，地毯亮起來
const floorMat = () => once('floor', () => toy({ vertexColors: false, roughness: 0.62, rim: 0.12, key: 'gl-floor', world: true, u: uF, fsHead: 'uniform vec4 uSz; uniform float uHot; float crn(vec2 p){ p.x = abs(p.x); float t = .10 + .26 * max(1. - abs(p.x) / .11, 1. - abs(p.x - .30) / .15); return max(max(p.x - .33, -p.y - .16), p.y - t); }', fs: `{
  vec2 p = vW.xz; float w = fwidth(p.x) + .003, ax = abs(p.x); vec3 em = vec3(0.); if (ax > uSz.x + .62 && p.y > uSz.w + .3) discard;
  /* 人字拼花：一欄一欄，木條往中間斜 */
  float cw = 1.05, cx = p.x / cw, ic = floor(cx), fx = fract(cx), s = mod(ic, 2.) * 2. - 1., v = (p.y + s * (fx - .5) * cw * .75) / .30, iv = floor(v), fv = fract(v); float h = h21(vec2(ic * 3.1 + 7., iv)), gx = min(fx, 1. - fx) * cw, gy = min(fv, 1. - fv) * .30, wy = fwidth(p.y) + .003;
  vec3 a = mix(vec3(.60, .365, .175), vec3(.76, .505, .27), h); a *= .93 + .10 * vn(vec2(p.x * 2.2, v * 7.)); a = mix(a * .62, a, smoothstep(.004, .012 + wy, min(gx, gy))); vec3 c = a;
  /* 四周的鑲邊：深藍、奶油、深藍 */
  float e = min(uSz.x + .3 - ax, uSz.y + .3 - p.y); c = mix(c, ${lin('#8a5530')}, smoothstep(.86 + w, .86, e)); c = mix(c, ${lin(NAVY)}, smoothstep(.72 + w, .72, e)); c = mix(c, ${lin('#ffe2a8')}, smoothstep(.56 + w, .56, e) * smoothstep(.46 - w, .46, e)); c = mix(c, ${lin('#8a5530')}, smoothstep(.30 + w, .30, e));
  /* 踏墊那一排：深藍的地毯，兩道金邊，灑著小皇冠 */
  float z0 = uSz.z - .30, k = min(z0 - p.y, uSz.x + .10 - ax); if (k > -.1) { vec3 b = mix(${lin('#2a3f86')}, ${lin('#22336f')}, vn(p * 9.) * .7); vec2 q = p / vec2(1.30, 1.0); q.x += .5 * mod(floor(q.y), 2.); vec2 l = (fract(q) - .5) * vec2(1.30, 1.); l.y = -l.y; float cd = crn(l / .62) * .62; b = mix(b, ${lin('#ffc04a')}, smoothstep(w, -w, cd) * .55); vec3 gd = ${lin('#ffbf3a')};
    b = mix(b, gd, smoothstep(.10 - w, .10, k) * smoothstep(.20 + w, .20, k)); b = mix(b, gd * .9, smoothstep(.28 - w, .28, k) * smoothstep(.32 + w, .32, k)); c = mix(c, b, smoothstep(-w, w, k)); em += vec3(.10, .16, .50) * uHot * .22 * smoothstep(0., .3, k); }
  c *= mix(.55, 1., smoothstep(uSz.w - .2, uSz.w + 1.1, p.y)); /* 桌子底下暗一點 */
  diffuseColor.rgb = c; totalEmissiveRadiance += em; }` }));
export class Hall {
  constructor({ hw, hd, zr }) {
    this.g = new T.Group(); uF.uSz.value.set(hw, hd, zr, -hd - 0.6); uF.uHot.value = 0; const zb = -hd - 4.35, fl = new T.Mesh(new T.PlaneGeometry(hw * 2 + 3.6, hd + 0.3 - zb).rotateX(-PI / 2).translate(0, 0.006, (hd + 0.3 + zb) / 2), floorMat()); fl.receiveShadow = true; this.g.add(fl);
    const k = new Kit(5), X = hw + 0.42, Z = hd + 0.42, X2 = hw + 1.8; k.add('matte', G.box(hw * 2 + 1.66, 0.12, 0.26, 0.05), mx(0, 0.03, Z - 0.05), '#e6dcc8'); for (const s of [-1, 1]) { const ze = -hd - 0.3; k.add('matte', G.box(0.26, 0.12, Z - ze, 0.05), mx(s * (hw + 0.7), 0.03, (Z + ze) / 2), '#e6dcc8').add('matte', G.box(0.26, 0.12, ze - zb, 0.05), mx(s * X2, 0.03, (ze + zb) / 2), '#e6dcc8').add('matte', G.box(X2 - hw - 0.44, 0.12, 0.26, 0.05), mx(s * (X2 + hw + 0.7) / 2, 0.03, ze), '#e6dcc8'); }
    const seg = (x0, z0, x1, z1, h, fl2) => { const dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz), a = Math.atan2(-dz, dx), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, n = Math.max(2, Math.round(l / 0.3)); for (const y of h > 0.5 ? [0.16, h - 0.06] : [h - 0.04]) k.add('gloss', G.cap(0.04, l, 2, 6), mx(cx, y, cz, 0, a, PI / 2), IRON); for (let i = 0; i <= n; i++) k.add('gloss', i % n ? new T.CylinderGeometry(0.022, 0.022, h - 0.06, 5) : G.cyl(0.06, 0.075, h, 8), mx(x0 + (dx * i) / n, h / 2, z0 + (dz * i) / n), IRON); k.add('gloss', G.ball(0.1, 10, 8), mx(x0, h + 0.07, z0), GOLD);
      if (fl2) { k.add('matte', G.box(l * 0.66, 0.26, 0.3, 0.05), mx(cx, h - 0.14, cz, 0, a), '#b86a44'); for (let i = 0; i < 6; i++) { const t = (i - 2.5) * l * 0.105, c = Math.cos(a), s = Math.sin(a); k.add('matte', G.ball(0.15, 8, 6), mx(cx + c * t, h - 0.02, cz - s * t), '#3f9a4a').add('gloss', G.ball(0.12, 8, 6), mx(cx + c * t + 0.03, h + 0.1 + (i % 2) * 0.05, cz - s * t), i % 3 ? '#fff4c9' : '#ff9fb8'); } } };
    const nx = Math.round((2 * X) / 1.8), nz = Math.round((Z + hd - 0.2) / 1.8), zn = -hd + 0.2; for (let i = 0; i < nx; i++) seg(-X + (i * 2 * X) / nx, Z, -X + ((i + 1) * 2 * X) / nx, Z, 0.34, false); for (let i = 0; i < nz; i++) for (const s of [-1, 1]) seg(s * X, zn + (i * (Z - zn)) / nz, s * X, zn + ((i + 1) * (Z - zn)) / nz, i > nz * 0.6 ? 0.46 : 0.78, i % 2 === 0 && i < nz * 0.6); for (const s of [-1, 1]) k.add('gloss', G.ball(0.1, 10, 8), mx(s * X, 0.41, Z), GOLD);
    k.build(mats(), { parent: this.g });
  }
  update(dt, hot) { uF.uHot.value = damp(uF.uHot.value, hot, 8, dt); }
}

// ═════════ 長桌：白桌巾（深藍邊、波浪下襬）、桌巾上繡著法文；兩端擺一疊紙皇冠、水壺、蘋果、含羞草 ═════════
const ZT = hd => -hd - 1.75, TD = 2.3; // 桌子中心的 z、桌子的深度
const clothMat = () => once('cloth', () => toy({ vertexColors: false, roughness: 0.86, rim: 0.45, key: 'gl-cloth', side: T.DoubleSide, u: { uName: U(nameTex()) }, vsHead: 'attribute vec2 aC; varying vec2 vC; varying vec3 vO;', vs: 'vC = aC; vO = position; transformed.z += aC.y * (sin(position.x * 3.1) * .055 + sin(uTime * 1.3 + position.x * .8) * .018);', fsHead: `varying vec2 vC; varying vec3 vO; uniform sampler2D uName; ${NOISE}`, fs: `{
  /* aC.y：0 桌面、0～1 往下垂；aC.x：離桌面前緣多遠（桌面那一片用） */
  vec3 wh = vec3(.93, .90, .84), nv = ${lin('#2f4486')}, gd = ${lin('#f0b53c')}; float w = fwidth(vC.y) + .004, weave = .97 + .03 * sin(vO.x * 90.) * sin((vC.x + vC.y) * 90.); vec3 c = wh * weave;
  if (vC.y > .001) { float sc = .90 + .07 * abs(sin(vO.x * 2.6)); if (vC.y > sc) discard; float b = vC.y; c = mix(c, nv, smoothstep(sc - .22 - w, sc - .22, b) * smoothstep(sc - .06 + w, sc - .06, b)); c = mix(c, gd, smoothstep(sc - .28 - w, sc - .28, b) * smoothstep(sc - .245 + w, sc - .245, b));
    vec2 k = vec2(vO.x / 5.6 + .5, 1. - (b - .10) / .50); if (abs(vO.x) < 2.8 && k.y > 0. && k.y < 1.) c = mix(c, nv, smoothstep(.35, .6, texture2D(uName, k).r)); c *= .96 + .05 * sin(vO.x * 3.1 + 1.2); }
  else { float d = vC.x, w2 = fwidth(d) + .003; c = mix(c, nv, smoothstep(.10 - w2, .10, d) * smoothstep(.16 + w2, .16, d)); c = mix(c, nv, smoothstep(.21 - w2, .21, d) * smoothstep(.235 + w2, .235, d)); }
  diffuseColor.rgb = c; }` }));
export class Table {
  constructor({ hw, hd }) {
    this.g = new T.Group(); const TW = (this.w = hw + 1.15), z = ZT(hd), D = TD / 2, L = []; this.z = z;
    const strip = (pts, aC) => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pts.flat(), 3)); g.setAttribute('aC', new T.Float32BufferAttribute(aC.flat(), 2)); return g; };
    { const g = new T.PlaneGeometry(TW * 2, TD, 40, 8).rotateX(-PI / 2), P = g.attributes.position, a = []; for (let i = 0; i < P.count; i++) a.push([Math.min(TW - Math.abs(P.getX(i)), D - Math.abs(P.getZ(i))), 0]); g.deleteAttribute('uv'); g.setAttribute('aC', new T.Float32BufferAttribute(a.flat(), 2)); g.translate(0, TY, z); L.push(g.toNonIndexed()); }
    const drop = (x0, z0, x1, z1, n) => { const p = [], a = [], nx = z1 - z0, nz = x0 - x1, l = Math.hypot(nx, nz), H = 0.92, R = 6; const at = (i, j) => { const t = i / n, v = j / R, o = 0.02 + 0.16 * v ** 0.7; return [[lerp(x0, x1, t) - (nx / l) * o, TY - H * v, lerp(z0, z1, t) - (nz / l) * o], [0.5, Math.max(0.002, v)]]; }; for (let i = 0; i < n; i++) for (let j = 0; j < R; j++) for (const [u, v] of [[0, 0], [0, 1], [1, 1], [0, 0], [1, 1], [1, 0]]) { const q = at(i + u, j + v); p.push(q[0]); a.push(q[1]); } const g = strip(p, a); g.computeVertexNormals(); return g; };
    L.push(drop(-TW, z + D, TW, z + D, 90), drop(TW, z + D, TW, z - D, 14), drop(-TW, z - D, -TW, z + D, 14)); for (const g of L) for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'aC'].includes(k)) g.deleteAttribute(k);
    const m = new T.Mesh(T.mergeGeometries(L), clothMat()); m.castShadow = m.receiveShadow = true; this.g.add(m);
    const k = new Kit(9); for (const s of [-1, 1]) for (const e of [-1, 1]) k.add('soft', G.cyl(0.1, 0.13, TY, 10), mx(s * (TW - 0.4), TY / 2, z + e * 0.8), '#8a5530'); k.add('soft', G.box(TW * 2 - 0.5, 0.1, TD - 0.4, 0.04), mx(0, TY - 0.09, z), '#8a5530');
    const X = hw + 0.42; // 桌子兩端的東西（餅換位置的時候碰不到）
    k.at(mx(-X, TY, z + 0.35), q => { for (let i = 0; i < 4; i++) q.add('gloss', crownGeo(), mx(0.02 * (i % 2 ? 1 : -1), i * 0.13, 0, 0, i * 0.35, 0, 1.55), GOLD); }); k.at(mx(-X + 0.1, TY, z - 0.65), q => { const V = '#5b86c9'; q.add('gloss', G.lathe([[0.001, 0], [0.2, 0], [0.27, 0.16], [0.24, 0.36], [0.13, 0.5], [0.17, 0.6]], 18), null, '#fff8ea').add('gloss', G.tor(0.26, 0.022, 6, 20), mx(0, 0.18, 0, PI / 2), V); const r = rng32(4); for (let i = 0; i < 34; i++) { const a = i * 2.4, d = 0.1 + 0.3 * r(), y = 0.75 + 0.42 * r() - d * 0.5; q.add('soft', G.ball(0.06 + r() * 0.03, 7, 5), mx(Math.cos(a) * d, y, Math.sin(a) * d), i % 4 ? '#ffd42e' : '#ffb914'); } for (let i = 0; i < 7; i++) { const a = i * 0.9; q.add('soft', G.ball(0.13, 7, 5), mx(Math.cos(a) * 0.27, 0.72 + 0.1 * (i % 2), Math.sin(a) * 0.27, 0, 0, 0, 1, 0.7, 1), '#7fa06a'); } }); // 含羞草（mimosa）：一月開的黃色小絨球
    k.at(mx(X, TY, z - 0.5), q => { q.add('gloss', G.lathe([[0.001, 0], [0.22, 0], [0.31, 0.2], [0.27, 0.46], [0.18, 0.62], [0.22, 0.78], [0.19, 0.78]], 20), null, '#fff8ea').add('gloss', G.tor(0.3, 0.03, 6, 22), mx(0, 0.24, 0, PI / 2), '#4a6fb5').add('gloss', G.tor(0.19, 0.045, 7, 16, PI * 1.1), mx(0.27, 0.46, 0, 0, 0, -PI * 0.55), '#fff8ea').add('gloss', G.cone(0.08, 0.16, 8), mx(-0.2, 0.74, 0, 0, 0, 1.0), '#fff8ea'); });
    k.at(mx(X - 0.05, TY, z + 0.42), q => { q.add('soft', G.lathe([[0.001, 0.02], [0.24, 0.02], [0.44, 0.2], [0.47, 0.2], [0.27, 0], [0.001, 0]], 20), null, '#d9a566'); for (const [x, y, zz, c] of [[-0.16, 0.2, 0.08, '#e8483c'], [0.15, 0.2, 0.1, '#e8b53c'], [0.0, 0.2, -0.17, '#c8d24a'], [0.02, 0.42, 0.02, '#e8483c']]) q.add('gloss', G.ball(0.17, 14, 10), mx(x, y, zz, 0, 0, 0, 1, 0.92, 1), c).add('soft', G.cyl(0.012, 0.016, 0.1, 5), mx(x + 0.02, y + 0.18, zz, 0.2, 0, 0.2), '#6b4428'); });
    k.build(mats(), { parent: this.g });
  }
}

// ═════════ 國王餅 ═════════
const FL = 32, WA = (2.5 * TAU) / FL, RIM = 0.88, H0 = 0.2, H1 = 0.21; // FL：邊緣有幾道刀背壓的小凹痕；WA：切下來那一塊的半角（朝 +Z，剛好切在凹痕上）；RIM：封口的平邊從哪裡開始；H0 邊的高度、H1 中間再鼓起多少
const dent = a => (0.5 - 0.5 * Math.cos(a * FL)) ** 6, rOf = a => RP * (1 - 0.026 * dent(a)), topY = (u, a) => { if (u > RIM) { const v = (u - RIM) / (1 - RIM); return H0 - 0.022 * dent(a) * v - 0.04 * v ** 4; } return H0 + H1 * (1 - (u / RIM) ** 2.6) ** 0.85; };
const pt = (u, a) => { const R = rOf(a) * u; return [Math.sin(a) * R, topY(u, a), Math.cos(a) * R]; };
function pieGeo(a0, a1) { // 從角度 a0 到 a1 的一塊：上面、側面、兩個切面。aI：0 外皮、1 切面（看得到杏仁餡）
  const P = [], N = [], I = [], put = (p, n, k) => { P.push(...p); N.push(...n); I.push(k); }, na = Math.max(6, Math.round(((a1 - a0) / TAU) * FL * 4)), us = [0.001, 0.2, 0.38, 0.54, 0.67, 0.77, 0.84, RIM, 0.92, 0.96, 1], nu = us.length - 1;
  const nor = (u, a) => { const e = 0.006, u0 = Math.max(0.002, u - e), u1 = Math.min(1, u + e), A = pt(u0, a), B = pt(u1, a), C = pt(Math.max(u, 0.05), a - e), D = pt(Math.max(u, 0.05), a + e), x = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], y = [D[0] - C[0], D[1] - C[1], D[2] - C[2]]; V1.set(...x).cross(V2.set(...y)); if (V1.y < 0) V1.negate(); V1.normalize(); return [V1.x, V1.y, V1.z]; };
  for (let i = 0; i < na; i++) for (let j = 0; j < nu; j++) { const A = [us[j], lerp(a0, a1, i / na)], B = [us[j + 1], A[1]], D = [us[j], lerp(a0, a1, (i + 1) / na)], C = [us[j + 1], D[1]]; for (const q of j ? [A, B, C, A, C, D] : [A, B, C]) put(pt(...q), nor(...q), 0); }
  const sr = [[0, 1], [0.35, 1.018], [0.7, 1.018], [1, 0.97]]; for (let i = 0; i < na; i++) for (let j = 0; j < 3; j++) { const s = (a, q) => { const R = rOf(a) * q[1], y = topY(1, a) * (1 - q[0]); return [Math.sin(a) * R, y, Math.cos(a) * R]; }, b0 = lerp(a0, a1, i / na), b1 = lerp(a0, a1, (i + 1) / na), A = s(b0, sr[j]), B = s(b0, sr[j + 1]), C = s(b1, sr[j + 1]), D = s(b1, sr[j]), n0 = [Math.sin(b0), 0.1, Math.cos(b0)], n1 = [Math.sin(b1), 0.1, Math.cos(b1)]; for (const [p, n] of [[A, n0], [B, n0], [C, n1], [A, n0], [C, n1], [D, n1]]) put(p, n, 0.35); }
  for (const [a, d] of [[a0, -1], [a1, 1]]) { const n = [Math.cos(a) * d, 0, -Math.sin(a) * d]; for (let j = 0; j < nu; j++) { const A = pt(us[j], a), B = pt(us[j + 1], a), A0 = [A[0], 0, A[2]], B0 = [B[0], 0, B[2]], L = d > 0 ? [A0, B0, B, A0, B, A] : [A0, B, B0, A0, A, B]; for (const p of L) put(p, n, 1); } }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(N, 3)); g.setAttribute('aI', new T.Float32BufferAttribute(I, 1)); g.userData.shared = true; return g;
}
const crustMat = () => once('crust', () => toy({ vertexColors: false, roughness: 0.3, rim: 0.5, key: 'gl-crust', side: T.DoubleSide, vsHead: 'attribute float aI; varying float vI; varying vec3 vO;', vs: 'vI = aI; vO = position;', fsHead: `varying float vI; varying vec3 vO; float gH; ${NOISE}`, fs: `{ vec3 o = vO; float r = length(o.xz), a = atan(o.x, o.z), w = fwidth(o.x) + fwidth(o.z); gH = 0.; vec3 c;
  if (vI > .6) { /* 切面：上下是一層一層的酥皮，中間是杏仁奶油餡 */ float top = ${f3(H0)} + ${f3(H1)} * pow(max(0., 1. - pow(min(r / ${f3(RIM)}, 1.), 2.6)), .85), v = o.y / top, ly = .5 + .5 * sin(o.y * 150. + sin(r * 14.) * 1.2); vec3 pa = mix(vec3(.80, .46, .13), vec3(1., .80, .42), ly), fr = mix(vec3(1., .88, .52), vec3(.99, .80, .40), vn(o.xy * 26. + o.z * 19.)); c = mix(pa, fr, smoothstep(.20, .27, v) * smoothstep(.78, .71, v) * smoothstep(.93, .82, r)); }
  else if (vI > .2) { /* 側面：烤開的千層，一層深一層淺 */ float ly = .5 + .5 * sin(o.y * 125. + sin(a * 9.) * 1.1 + sin(a * 23.) * .7); c = mix(vec3(.58, .26, .05), vec3(1., .74, .36), smoothstep(.15, .85, ly)); }
  else {
    /* 整片封口的酥皮：光滑、刷了蛋液，中間和邊緣烤得深一點 */
    vec3 g0 = vec3(.90, .47, .085), g1 = vec3(.98, .62, .16), dk = vec3(.52, .20, .03); c = mix(g0, g1, smoothstep(.2, .8, vn(o.xz * 3.2 + 3.))); c = mix(c, vec3(.76, .34, .05), smoothstep(.45, .0, r) * .5 + smoothstep(.60, .86, r) * .30);
    /* 刀劃的 rosace：從中心往外旋的弧線，細細凹下去（不是凸起的條） */
    float n = 16., q = 1.55 * pow(r, 1.25), ph = (a + q) * n / 6.28318, dq = 1.94 * pow(r, .25), d = abs(fract(ph + .5) - .5) * 6.28318 / n * r / sqrt(1. + r * r * dq * dq), m = smoothstep(.10, .15, r) * smoothstep(${f3(RIM - 0.03)}, ${f3(RIM - 0.07)}, r);
    float k = smoothstep(.012 + w * .7, .003, d) * m, hal = smoothstep(.055, .010, d) * m; c = mix(c, vec3(.74, .32, .045), hal * .26); c = mix(c, vec3(.36, .125, .02), k * .92); gH = -k * .014;
    /* 烘焙用的小氣孔 */ float hole = smoothstep(.04 + w, .03, r); c = mix(c, vec3(.30, .11, .02), hole); gH -= hole * .014;
    /* 封口的邊：刀背壓出來的一道一道小凹痕 */
    float dn = pow(.5 - .5 * cos(a * ${f3(FL)}), 9.), rm = smoothstep(${f3(RIM - 0.02)}, ${f3(RIM + 0.03)}, r); c = mix(c, mix(vec3(.93, .54, .13), dk, dn * .72), rm); gH -= rm * dn * .016; c = mix(c, dk, smoothstep(.022, .004, abs(r - ${f3(RIM)})) * .38); }
  diffuseColor.rgb = c; }`, fsN: '{ vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), R1 = cross(sy, normal), R2 = cross(normal, sx); float dt0 = dot(sx, R1); normal = normalize(abs(dt0) * normal - sign(dt0) * (dFdx(gH) * R1 + dFdy(gH) * R2)); } totalEmissiveRadiance += diffuseColor.rgb * .05;' }));
const standGeo = () => once('stand', () => { // 白瓷餅架（上面傾斜的盤子）＋蕾絲紙墊
  const L = [], add = (geo, m, c) => { const g = geo.index ? geo.toNonIndexed() : geo.clone(); for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); if (m) g.applyMatrix4(m); C1.set(c); const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([C1.r, C1.g, C1.b], i * 3); g.setAttribute('color', new T.BufferAttribute(a, 3)); L.push(g); }, tl = mx(0, 0.4, 0, TILT);
  add(G.lathe([[0.001, 0.0], [0.5, 0.0], [0.5, 0.04], [0.2, 0.1], [0.15, 0.3], [0.3, 0.42], [0.001, 0.42]], 28), mx(0, 0, -0.03), WHITE); add(G.lathe([[0.001, -0.05], [0.9, -0.05], [1.16, 0.0], [1.2, 0.045], [1.15, 0.045], [1.1, 0.02], [0.001, 0.02]], 44), tl, WHITE); add(G.tor(1.178, 0.022, 6, 52), tl.clone().multiply(mx(0, 0.045, 0, PI / 2)), '#4a6fb5');
  const sh = new T.Shape(), nn = 26 * 8; for (let i = 0; i <= nn; i++) { const a = (i / nn) * TAU, r = 1.055 + 0.035 * Math.abs(Math.sin(a * 13)); i ? sh.lineTo(Math.cos(a) * r, Math.sin(a) * r) : sh.moveTo(r, 0); } for (let i = 0; i < 26; i++) { const a = ((i + 0.5) / 26) * TAU, h = new T.Path(); h.absarc(Math.cos(a) * 1.045, Math.sin(a) * 1.045, 0.02, 0, TAU); sh.holes.push(h); } add(new T.ShapeGeometry(sh, 6).rotateX(-PI / 2), tl.clone().multiply(mx(0, 0.055, 0)), '#ffffff');
  return T.mergeGeometries(L);
});
export class Pies { // set(i, { x, y, z, k 大小, spin 轉多少, open 掀開 0～1 })
  constructor(n = 6) { this.g = new T.Group(); this.n = n; const cm = crustMat(); this.st = inst(standGeo(), once('china', () => toy({ roughness: 0.35, key: 'gl-china', rim: 0.7, side: T.DoubleSide })), n); this.big = inst(once('pieA', () => pieGeo(WA, TAU - WA)), cm, n); this.cut = inst(once('pieB', () => pieGeo(-WA, WA)), cm, n); this.g.add(this.st, this.big, this.cut); this.zt = 0; }
  // 餅面的座標系：原點在餅架盤子的中心，Y 垂直盤面
  frame(q, out) { return out.compose(V1.set(q.x, TY + (q.y || 0), this.zt + (q.z || 0)), Q1.identity(), S1.setScalar(Math.max(1e-4, q.k ?? 1))).multiply(M3.copy(once('tl', () => mx(0, 0.455, 0, TILT)))); }
  set(i, q) {
    if (!q || (q.k ?? 1) < 0.01) { for (const m of [this.st, this.big, this.cut]) m.setMatrixAt(i, HID); return; } this.st.setMatrixAt(i, M1.compose(V1.set(q.x, TY + (q.y || 0), this.zt + (q.z || 0)), Q1.identity(), S1.setScalar(q.k ?? 1)));
    const F = this.frame(q, M1), o = q.open || 0; F.multiply(M2.makeRotationY(q.spin || 0)); this.big.setMatrixAt(i, F); /* 掀起來：往前拉出來、往上抬、尖端翹高，露出裡面 */ const e = easeOut(o); F.multiply(M2.compose(V1.set(0, 0.30 * e + 0.10 * Math.sin(o * PI), 0.42 * e), Q1.setFromEuler(E1.set(-0.62 * e, 0, 0)), S1.setScalar(1))); this.cut.setMatrixAt(i, F);
  }
  flush() { for (const m of [this.st, this.big, this.cut]) m.instanceMatrix.needsUpdate = true; }
}

// ═════════ 紙皇冠與小瓷偶 ═════════
function crownGeo() { // 一圈紙做的皇冠：八個尖角、有厚度、往外開一點；原點在底部中心，底部半徑 0.24
  return once('crown', () => { const n = 64, P = [], I = [], pts = 8, r0 = 0.245, r1 = 0.30, th = 0.014, top = a => { const u = Math.abs(((a / TAU) * pts) % 1 - 0.5) * 2; return 0.135 + 0.165 * u ** 1.15; }; for (let i = 0; i <= n; i++) { const a = (i / n) * TAU, h = top(a), s = Math.sin(a), c = Math.cos(a), rt = lerp(r0, r1, h / 0.3); for (const [r, y] of [[r0 + th, 0], [rt + th, h], [rt - th, h], [r0 - th, 0]]) P.push(s * r, y, c * r); } for (let i = 0; i < n; i++) for (let j = 0; j < 4; j++) { const a = i * 4 + j, b = i * 4 + ((j + 1) % 4), c = b + 4, d = a + 4; I.push(a, d, c, a, c, b); } const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setIndex(I); const q = g.toNonIndexed(); q.computeVertexNormals(); return q; }).clone();
}
export class Crowns { // 毛孩頭上的紙皇冠。set(i, 位置, 往上的方向, yaw, 大小)
  constructor(n = 8) { this.g = new T.Group(); this.n = n; const geo = once('crownB', () => one(k => { k.add('a', crownGeo(), null, '#ffc21f'); const band = G.lathe([[0.266, 0.02], [0.282, 0.08]], 40); k.add('a', band, null, '#fff0b8'); for (let i = 0; i < 8; i++) { const a = ((i + 0.5) / 8) * TAU, A = (i / 8) * TAU; k.add('a', G.ball(0.034, 8, 5), mx(Math.sin(A) * 0.303, 0.305, Math.cos(A) * 0.303), i % 2 ? '#ffffff' : '#ffe27a').add('a', G.ball(0.036, 8, 5), mx(Math.sin(A) * 0.285, 0.13, Math.cos(A) * 0.285, 0, A, 0, 1, 1.1, 0.5), i % 2 ? '#4a6fe0' : '#f0455a'); void a; } })); this.m = inst(geo, once('paperM', () => toy({ roughness: 0.34, metalness: 0.12, rim: 1.1, key: 'gl-paper', side: T.DoubleSide, fsN: 'totalEmissiveRadiance += diffuseColor.rgb * .20;' })), n); this.g.add(this.m); this.any = false; }
  set(i, p, up, yaw, s) { if (s < 0.01 || !p) { this.m.setMatrixAt(i, HID); return; } Q1.setFromUnitVectors(UP, up).multiply(Q2.setFromAxisAngle(UP, yaw)); this.m.setMatrixAt(i, M1.compose(p, Q1, S1.setScalar(s))); this.any = true; }
  flush() { this.m.visible = this.any; this.any = false; this.m.instanceMatrix.needsUpdate = true; }
}
export class Feves { // 小瓷偶：白瓷底座上一個有小臉的金色皇冠（跟圖示 feve 同一個造型）。原點在底部，高約 0.62
  constructor(n = 2) {
    this.g = new T.Group(); this.n = n; const geo = once('feve', () => one(k => {
      k.add('a', G.lathe([[0.001, 0], [0.25, 0], [0.275, 0.04], [0.25, 0.09], [0.001, 0.09]], 28), null, '#fffdf7'); const N = 80, P = [], I = [], T5 = 5, top = a => { const u = Math.abs((((a / TAU) * T5 + 0.5) % 1) - 0.5) * 2; return 0.27 + 0.2 * (1 - u) ** 1.0; }; // 皇冠本體：正面（+Z）是一個尖角
      for (let i = 0; i <= N; i++) { const a = (i / N) * TAU, h = top(a), s = Math.sin(a), c = Math.cos(a), rt = 0.225 + 0.075 * (h / 0.47); for (const [r, y] of [[0.225, 0.08], [0.255, 0.2], [rt, h], [rt - 0.05, h - 0.02], [0.17, 0.14]]) P.push(s * r, y, c * r); } for (let i = 0; i < N; i++) for (let j = 0; j < 4; j++) { const a = i * 5 + j, d = a + 5; I.push(a, d, d + 1, a, d + 1, a + 1); } const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); k.add('a', g, null, '#ffc52a').add('a', G.cyl(0.2, 0.2, 0.02, 24), mx(0, 0.2, 0), '#e8940c');
      for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU, r = 0.285; k.add('a', G.ball(i ? 0.05 : 0.06, 14, 10), mx(Math.sin(a) * r, 0.51, Math.cos(a) * r), i ? '#ff7eb6' : '#4cb8ff'); }
      for (const s of [-1, 1]) k.add('a', G.ball(0.036, 12, 9), mx(s * 0.095, 0.225, 0.24, 0, s * 0.38, 0, 1, 1.25, 0.5), '#2a1a2e').add('a', G.ball(0.012, 6, 5), mx(s * 0.095 + 0.012, 0.24, 0.262), '#ffffff').add('a', G.ball(0.034, 10, 7), mx(s * 0.16, 0.165, 0.198, 0, s * 0.7, 0, 1, 0.7, 0.35), '#ff9a8a'); k.add('a', tube([[-0.035, 0.178, 0.252], [0, 0.16, 0.258], [0.035, 0.178, 0.252]], 0.011, 8, 6), null, '#2a1a2e'); }));
    this.m = inst(geo, once('feveM', () => toy({ roughness: 0.18, rim: 1.3, key: 'gl-feve', fsN: 'totalEmissiveRadiance += diffuseColor.rgb * .22;' })), n); this.g.add(this.m); this.p = Array.from({ length: n }, () => new T.Vector3(0, -9, 0));
  }
  set(i, x, y, z, s, yaw = 0, rx = 0) { this.p[i].set(x, y, z); this.m.setMatrixAt(i, s < 0.01 ? HID : M1.compose(V1.set(x, y, z), Q1.setFromEuler(E1.set(rx, yaw, 0, 'YXZ')), S1.setScalar(s))); this.m.instanceMatrix.needsUpdate = true; }
}

// ═════════ 踏墊：號碼、倒數的金邊、站上去往下壓；揭曉的時候空的變灰、對的變金 ═════════
const uM = { uNum: null, uS: U(Array.from({ length: 6 }, () => new T.Vector4())), uP: U(0), uB: U(new T.Vector2(1.25, 1)) }; // uS：x 亮、y 空的、z 對的、w 有人；uP：倒數剩多少
const matMat = () => once('mat', () => { uM.uNum = U(numTex()); return toy({ vertexColors: false, roughness: 0.7, rim: 0.3, key: 'gl-mat', u: uM, vsHead: 'attribute float aN; varying float vN; varying vec3 vO; varying vec3 vNn;', vs: 'vN = aN; vO = position; vNn = normal;', fsHead: 'varying float vN; varying vec3 vO; varying vec3 vNn; uniform sampler2D uNum; uniform vec4 uS[6]; uniform float uP; uniform vec2 uB; float gE;', fs: `{ int id = int(vN + .5); vec4 s = uS[id]; vec2 p = vO.xz; float w = fwidth(p.x) + .004; vec2 q = abs(p) - (uB - .20); float d = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - .20, e = -d; vec3 cr = ${lin('#fff0d2')}, gd = ${lin('#ffbd2e')}, nv = ${lin('#2b3f86')};
  vec3 c = cr; if (vNn.y > .5) { /* 外框 */ float bd = smoothstep(.21 + w, .21, e); vec3 b = nv; /* 倒數：金邊從正上方兩邊一起縮回來 */ float a = abs(atan(p.x / uB.x, p.y / uB.y)) / 3.14159, on = step(1. - uP, a); b = mix(b, gd, max(on * s.x, s.z)); c = mix(cr, b, bd);
    c = mix(c, nv, smoothstep(.29 + w, .29, e) * smoothstep(.255 - w, .255, e)); vec2 k = (p - vec2(0., .0)) / 1.42 * vec2(1., 1.) + .5; float i = float(id); if (k.x > 0. && k.x < 1. && k.y > 0. && k.y < 1.) { vec2 t = vec2((mod(i, 4.) + k.x) / 4., 1. - (floor(i / 4.) + k.y) / 2.); c = mix(c, mix(nv, vec3(.62, .30, .02), s.z), smoothstep(.35, .62, texture2D(uNum, t).r)); }
    c = mix(c, c * vec3(1.05, .98, .72), s.w * .5); } else c = nv; float g = dot(c, vec3(.3, .6, .1)); c = mix(c, vec3(g) * vec3(.46, .48, .56), s.y * .85); c = mix(c, c * vec3(1.08, .92, .5), s.z * .8); gE = s.x * .14 + s.z * .34 + .02; diffuseColor.rgb = c; }`, fsN: 'totalEmissiveRadiance += diffuseColor.rgb * gE;' }); });
const erMat = () => once('er', () => toy({ vertexColors: false, roughness: 0.75, rim: 0.2, key: 'gl-er', u: { uNum: U(numTex()) }, vsHead: 'varying vec3 vO; varying vec3 vNn;', vs: 'vO = position; vNn = normal;', fsHead: 'varying vec3 vO; varying vec3 vNn; uniform sampler2D uNum;', fs: `{ vec3 pc = diffuseColor.rgb; float r = length(vO.xy), w = fwidth(r) + .002; vec3 c = ${lin('#ffc531')}; if (vNn.z > .5) { c = mix(${lin('#ffd45a')}, pc, smoothstep(.235 - w, .235, r)); c = mix(c, vec3(1.), smoothstep(.225 - w, .225, r) * smoothstep(.245 + w, .245, r)); vec2 k = vO.xy / .46 + .5; if (k.x > 0. && k.x < 1. && k.y > 0. && k.y < 1.) c = mix(c, ${lin('#5a2a08')}, smoothstep(.35, .6, texture2D(uNum, vec2((2. + k.x) / 4., k.y * .5)).r)); } diffuseColor.rgb = c; }`, fsN: 'totalEmissiveRadiance += diffuseColor.rgb * .06;' }));
export class Mats {
  constructor({ pw = 1.25, pd = 1, z = -4, n = 6 }) {
    this.g = new T.Group(); this.n = n; this.z = z; this.pw = pw; this.pd = pd; uM.uB.value.set(pw, pd); const sh = new T.Shape(), r = 0.2, a = pw, b = pd; sh.moveTo(-a + r, -b); sh.lineTo(a - r, -b); sh.absarc(a - r, -b + r, r, -PI / 2, 0); sh.lineTo(a, b - r); sh.absarc(a - r, b - r, r, 0, PI / 2); sh.lineTo(-a + r, b); sh.absarc(-a + r, b - r, r, PI / 2, PI); sh.lineTo(-a, -b + r); sh.absarc(-a + r, -b + r, r, PI, PI * 1.5);
    const geo = new T.ExtrudeGeometry(sh, { depth: 0.07, bevelEnabled: false, curveSegments: 6 }).rotateX(-PI / 2); geo.deleteAttribute('uv'); geo.setAttribute('aN', new T.InstancedBufferAttribute(new Float32Array(Array.from({ length: n }, (_, i) => i)), 1)); this.m = inst(geo, matMat(), n, false);
    this.er = inst(once('erG', () => new T.CylinderGeometry(0.29, 0.29, 0.05, 32).rotateX(PI / 2)), erMat(), n); this.er.instanceColor = new T.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3); this.g.add(this.m, this.er); this.st = Array.from({ length: n }, () => ({ k: 0, x: 0, press: 0, er: 0, hop: 0, who: -1 }));
  }
  // s：{ xs 每一塊的 x, lit 可以站, left 倒數剩幾成, res[i] 1 對的／-1 空的／0, who[i] 目前「第一個到」的是誰, cnt[i] 上面有幾個人 }
  update(dt, time, s, colorOf) {
    uM.uP.value = s.left; for (let i = 0; i < this.n; i++) { const q = this.st[i], on = i < s.xs.length, S = uM.uS.value[i]; if (on && q.k < 0.02) q.x = s.xs[i]; q.k = damp(q.k, on ? 1 : 0, 12, dt); if (on) q.x = damp(q.x, s.xs[i], 10, dt); q.press = damp(q.press, s.cnt[i] ? 1 : 0, 18, dt); const lit = s.lit ? 0.75 + 0.25 * Math.sin(time * 9 + i * 0.7) : 0; S.x = damp(S.x, lit, 14, dt); S.y = damp(S.y, s.res[i] < 0 ? 1 : 0, 14, dt); S.z = damp(S.z, s.res[i] > 0 ? 0.85 + 0.15 * Math.sin(time * 12) : 0, 14, dt); S.w = q.press;
      this.m.setMatrixAt(i, q.k < 0.02 ? HID : M1.compose(V1.set(q.x, 0.012 - q.press * 0.03, this.z), Q1.identity(), S1.set(q.k, 1, q.k)));
      const w = s.res[i] < 0 ? -1 : s.who[i] ?? -1; if (w !== q.who) { q.who = w; q.hop = 1; if (w >= 0) { C1.set(colorOf(w)); this.er.instanceColor.setXYZ(i, C1.r, C1.g, C1.b); this.er.instanceColor.needsUpdate = true; } } q.hop = Math.max(0, q.hop - dt * 3.2); q.er = damp(q.er, w >= 0 ? 1 : 0, 16, dt); this.er.setMatrixAt(i, q.er < 0.03 ? HID : M1.compose(V1.set(q.x + this.pw - 0.3, 0.36 + Math.sin(q.hop * PI) * 0.35, this.z + this.pd - 0.12), Q1.setFromEuler(E1.set(-0.55, Math.sin(q.hop * PI) * 1.2, 0)), S1.setScalar(q.er * 1.12))); }
    this.m.instanceMatrix.needsUpdate = this.er.instanceMatrix.needsUpdate = true;
  }
}

// ═════════ 繩子：黃銅柱子＋深藍絨繩。洗牌的時候升起來，選的時候沉到地板下 ═════════
export class Cord {
  constructor({ hw, z }) { this.g = new T.Group(); const k = new Kit(4), n = 6, X = hw - 0.15; for (let i = 0; i < n; i++) { const x = lerp(-X, X, i / (n - 1)); k.add('gloss', G.lathe([[0.001, 0], [0.2, 0], [0.2, 0.04], [0.06, 0.08], [0.045, 0.12], [0.045, 0.66], [0.075, 0.68], [0.045, 0.72], [0.001, 0.72]], 16), mx(x, 0, 0), '#e8aa2c').add('gloss', G.ball(0.085, 14, 10), mx(x, 0.78, 0), '#ffcf4a'); if (i < n - 1) { const x1 = lerp(-X, X, (i + 1) / (n - 1)), pts = Array.from({ length: 9 }, (_, j) => { const t = j / 8; return [lerp(x, x1, t), 0.68 - 0.3 * (1 - (2 * t - 1) ** 2), 0]; }); k.add('matte', tube(pts, 0.055, 22, 8), null, '#3a55b0'); } } k.build(mats(), { parent: this.g }); this.g.position.z = z; this.y = 1; }
  update(dt, up) { this.y = damp(this.y, up ? 1 : 0, up ? 9 : 14, dt); this.g.visible = this.y > 0.02; this.g.position.y = (this.y - 1) * 0.95; }
}

// ═════════ 麵包師傅：一隻胖胖的土撥鼠（marmotte，阿爾卑斯山的），高廚師帽、白外套、深藍圍裙 ═════════
const FUR = '#9a7657', FUR2 = '#6f5240', MUZ = '#ffe9cc', INK = '#2a1a22';
function marmot(k, o = {}) { // 頭：原點在頭的中心，半徑約 0.6，面向 +Z
  k.add('a', G.ball(0.6, 32, 22), mx(0, 0, 0, 0, 0, 0, 1.1, 0.92, 0.94), FUR, { top: '#7d5e47' }); for (const s of [-1, 1]) { k.add('a', G.ball(0.3, 20, 14), mx(s * 0.36, -0.17, 0.26, 0, 0, 0, 1, 0.86, 0.9), '#c9a582').add('a', G.ball(0.17, 16, 12), mx(s * 0.52, 0.4, -0.06, 0, s * 0.3, 0, 1, 1, 0.6), FUR2).add('a', G.ball(0.1, 12, 9), mx(s * 0.53, 0.4, 0.03, 0, s * 0.3, 0, 1, 1, 0.5), '#f0b79a').add('a', G.ball(0.085, 12, 8), mx(s * 0.44, -0.12, 0.505, 0, s * 0.7, 0, 1, 0.65, 0.35), '#ff9c86'); }
  k.add('a', G.ball(0.27, 22, 16), mx(0, -0.14, 0.42, 0, 0, 0, 1.12, 0.8, 0.8), MUZ).add('a', G.ball(0.1, 16, 11), mx(0, -0.02, 0.635, 0, 0, 0, 1.2, 0.8, 0.7), INK).add('a', G.ball(0.03, 8, 6), mx(0.03, 0.015, 0.695), '#ffffff'); for (const s of [-1, 1]) k.add('a', G.box(0.09, 0.19, 0.05, 0.025), mx(s * 0.048, -0.36, 0.6, 0.1), '#ffffff'); if (o.cap) return;
}
const eyesGeo = (happy, sy = 1) => one(k => { for (const s of [-1, 1]) if (happy) k.add('a', tube([[s * 0.25 - 0.09, 0.05, 0.525], [s * 0.25, 0.135, 0.545], [s * 0.25 + 0.09, 0.05, 0.525]], 0.03, 10, 7), null, INK); else k.add('a', G.ball(0.088, 16, 12), mx(s * 0.25, 0.08, 0.51, 0, s * 0.4, 0, 1, 1.3 * sy, 0.45), INK).add('a', G.ball(0.03, 8, 6), mx(s * 0.25 + 0.025, 0.13, 0.555), '#ffffff'); });
export class Chef {
  constructor() {
    const M = mats().soft, sh = (geo, p) => { const m = new T.Mesh(geo, M); m.castShadow = true; m.receiveShadow = true; p.add(m); return m; }; this.g = new T.Group(); this.b = new T.Group(); this.g.add(this.b); this.head = new T.Group(); this.head.position.set(0, 1.92, 0.04);
    sh(once('chefB', () => one(k => { k.add('a', G.lathe([[0.001, 0.1], [0.52, 0.1], [0.68, 0.4], [0.7, 0.75], [0.58, 1.15], [0.36, 1.42], [0.001, 1.5]], 32), null, '#fff6e6'); k.add('a', new T.LatheGeometry([[0.53, 0.09], [0.7, 0.4], [0.722, 0.74], [0.69, 0.9]].map(p => new T.Vector2(...p)), 28, -1.25, 2.5), null, '#31468c'); k.add('a', G.tor(0.70, 0.035, 7, 36), mx(0, 0.88, 0, PI / 2), '#26346a'); for (const s of [-1, 1]) for (let i = 0; i < 2; i++) k.add('a', G.ball(0.05, 10, 8), mx(s * 0.15, 1.02 + i * 0.17, 0.63 - i * 0.1), '#31468c'); k.add('a', G.tor(0.36, 0.105, 9, 30), mx(0, 1.4, 0.02, PI / 2 - 0.1), '#ffcf4a').add('a', G.cone(0.13, 0.26, 10), mx(-0.09, 1.24, 0.47, PI - 0.35, 0, -0.35), '#ffcf4a').add('a', G.cone(0.13, 0.26, 10), mx(0.09, 1.24, 0.47, PI - 0.35, 0, 0.35), '#ffbd2e'); })), this.b);
    this.b.add(this.head); sh(once('chefH', () => one(k => { marmot(k); /* 高廚師帽：一圈帽帶＋鼓鼓的帽頂 */ k.at(mx(0, 0.44, -0.04, -0.1), q => { q.add('a', G.cyl(0.43, 0.4, 0.32, 30), mx(0, 0.14, 0), '#fff8ea'); for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU; q.add('a', G.ball(0.25, 16, 12), mx(Math.sin(a) * 0.33, 0.5, Math.cos(a) * 0.33, 0, 0, 0, 1, 1.15, 1), '#fffaf0'); } q.add('a', G.ball(0.42, 22, 16), mx(0, 0.6, 0, 0, 0, 0, 1, 0.72, 1), '#fffaf0'); }); })), this.head);
    this.eo = sh(once('eyeO', () => eyesGeo(false)), this.head); this.eh = sh(once('eyeH', () => eyesGeo(true)), this.head); this.eo.castShadow = this.eh.castShadow = false;
    this.arm = [-1, 1].map(s => { const a = new T.Group(); a.position.set(s * 0.52, 1.2, 0.02); this.b.add(a); sh(once('arm', () => one(k => { k.add('a', G.cap(0.16, 0.42, 8, 16), mx(0, -0.3, 0), '#fff6e6').add('a', G.tor(0.15, 0.045, 7, 18), mx(0, -0.55, 0, PI / 2), '#31468c').add('a', G.ball(0.175, 18, 13), mx(0, -0.68, 0), FUR); })), a); a.rotation.order = 'ZXY'; return a; });
    this.pin = sh(once('pin', () => one(k => { k.add('a', G.cap(0.105, 0.62, 6, 14), mx(0, 0, 0, 0, 0, PI / 2), '#e0ab6c'); for (const s of [-1, 1]) k.add('a', G.cap(0.05, 0.14, 5, 10), mx(s * 0.5, 0, 0, 0, 0, PI / 2), '#b9793f'); })), this.arm[1]); this.pin.position.set(0, -0.74, 0.1); this.knife = sh(once('server', () => one(k => { const b = new T.Shape(); b.moveTo(-0.05, 0); b.lineTo(-0.17, 0.2); b.lineTo(0, 0.62); b.lineTo(0.17, 0.2); b.lineTo(0.05, 0); k.add('a', new T.ExtrudeGeometry(b, { depth: 0.025, bevelEnabled: false }), mx(0, 0.02, 0), '#dfe6f0').add('a', G.cap(0.05, 0.26, 5, 10), mx(0, -0.14, 0.01), '#31468c'); })), this.arm[1]); this.knife.position.set(0, -0.78, 0.1); this.knife.rotation.x = 1.9;
    this.s = { x: 0, vx: 0, hop: 0, ar: [0, 0, 0, 0], shake: 0, ph: 0, joy: 0, blink: 0 };
  }
  // s：{ mode 'idle' 'show' 'mix' 'pick' 'cut' 'win', tx 想站在哪, u 進度, two 兩隻手都舉 }
  update(dt, time, s = {}) {
    const S = this.s, m = s.mode || 'idle', x0 = S.x; S.x = damp(S.x, s.tx || 0, m === 'show' ? 9 : 5.5, dt); const v = Math.abs(S.x - x0) / Math.max(dt, 1e-3); S.ph += dt * (4 + Math.min(12, v * 2.2)); const wk = sat(v / 2); S.shake = Math.max(0, S.shake - dt * 1.7); S.joy = damp(S.joy, m === 'win' ? 1 : 0, 10, dt);
    const hop = Math.abs(Math.sin(S.ph)) * 0.13 * wk + Math.abs(Math.sin(time * 9)) * 0.26 * S.joy, br = Math.sin(time * 2.6) * 0.015; this.g.position.x = S.x; this.b.position.y = hop; this.b.scale.set(1 - br, 1 + br, 1 - br); this.b.rotation.set(0, clamp((S.x - x0) / Math.max(dt, 1e-3) * 0.12, -0.7, 0.7), Math.sin(S.ph) * 0.06 * wk);
    // 手臂：rotation.z 往外張開、rotation.x 往前舉（負的是往前上方）
    const T0 = { idle: [0.35, -0.25, 0.35, -0.25], show: s.two ? [2.55, -0.3, 2.55, -0.3] : [0.45, -0.5, 2.55, -0.3], mix: [0.7 + 0.3 * Math.sin(time * 7), -1.5 - 0.5 * Math.sin(time * 7), 0.6 + 0.35 * Math.sin(time * 7 + 1.4), -1.6 + 0.6 * Math.sin(time * 7)], pick: [0.25, -1.15, 0.25, -1.15], cut: [0.45, -0.55, 0.25, -1.25 + 0.35 * Math.sin(time * 14)], win: [0.45 + 0.2 * Math.sin(time * 10), -2.8, 0.45 - 0.2 * Math.sin(time * 10), -2.8] }[m]; for (let i = 0; i < 4; i++) S.ar[i] = damp(S.ar[i], T0[i], m === 'mix' ? 20 : 13, dt); this.arm[0].rotation.set(S.ar[1], 0, -S.ar[0]); this.arm[1].rotation.set(S.ar[3], 0, S.ar[2]); this.reach = damp(this.reach ?? 1, m === 'show' ? 1.5 : 1, 12, dt); this.arm[1].scale.y = this.reach; this.arm[0].scale.y = m === 'show' && s.two ? this.reach : 1; this.pin.visible = m === 'mix'; this.knife.visible = m === 'cut';
    const sk = S.shake > 0 ? Math.sin(S.shake * 24) * 0.5 * Math.min(1, S.shake * 3) : 0; this.head.rotation.set((m === 'show' ? -0.12 : m === 'pick' ? 0.1 + 0.05 * Math.sin(time * 14) : 0.04) - S.joy * 0.12, sk + (m === 'mix' ? Math.sin(time * 3.4) * 0.3 : 0), Math.sin(time * 1.7) * 0.03 + S.joy * Math.sin(time * 9) * 0.08); const bl = time % 3.1 < 0.12; this.eh.visible = S.joy > 0.4 || bl || (S.shake > 0.05 && m === 'cut'); this.eo.visible = !this.eh.visible;
  }
  no() { this.s.shake = 0.75; }
  hand(i, out) { this.arm[i].updateWorldMatrix(true, false); return out.set(0, -0.86, 0.05).applyMatrix4(this.arm[i].matrixWorld); }
}

// ═════════ 桌子底下的小孩：年紀最小的那隻小土撥鼠，從桌巾的下襬探頭出來 ═════════
export class Kid {
  constructor() { const M = mats().soft, sh = (geo, p) => { const m = new T.Mesh(geo, M); m.castShadow = m.receiveShadow = true; p.add(m); return m; }; this.g = new T.Group(); this.h = new T.Group(); this.g.add(this.h); sh(once('kidH', () => one(k => { marmot(k); for (const s of [-1, 1]) k.add('a', G.ball(0.15, 14, 10), mx(s * 0.42, -0.5, 0.42, 0, 0, 0, 1, 0.75, 1.2), FUR); })), this.h); this.eo = sh(once('eyeO', () => eyesGeo(false)), this.h); this.eh = sh(once('eyeH', () => eyesGeo(true)), this.h); this.h.traverse(o => { if (o.isMesh) o.castShadow = false; }); this.h.scale.setScalar(0.7); this.k = 0; this.x = 0; }
  update(dt, time, s) { const want = s.out && Math.abs(this.x - s.x) < 0.1 ? 1 : 0; this.k = damp(this.k, want, want ? 7 : 12, dt); if (this.k < 0.06 && Math.abs(this.x - s.x) > 0.05) this.x = s.x; this.g.visible = this.k > 0.03; this.g.position.set(this.x, 0.36, s.z - 0.8 + this.k * 0.98); const lk = s.look; this.h.rotation.set(-0.38 + (s.joy ? Math.sin(time * 11) * 0.1 : 0), lk ? clamp((lk - this.x) * 0.16, -0.75, 0.75) : Math.sin(time * 2.1) * 0.5, s.joy ? Math.sin(time * 9) * 0.16 : Math.sin(time * 1.6) * 0.08); this.eh.visible = !!s.joy || (time + 1.3) % 2.7 < 0.13; this.eo.visible = !this.eh.visible; }
}

// ═════════ 遮眼的干擾：一群鴿子，或一把彩帶，從鏡頭和桌子中間飛過去（半透明） ═════════
const birdGeo = () => once('bird', () => { const L = [], add = (geo, m, c, wing = 0) => { const g = geo.index ? geo.toNonIndexed() : geo.clone(); for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); if (m) g.applyMatrix4(m); C1.set(c); const n = g.attributes.position.count, a = new Float32Array(n * 3), w = new Float32Array(n).fill(wing); for (let i = 0; i < n; i++) a.set([C1.r, C1.g, C1.b], i * 3); g.setAttribute('color', new T.BufferAttribute(a, 3)); g.setAttribute('aW', new T.BufferAttribute(w, 1)); L.push(g); }; // 頭朝 +X
  add(G.ball(0.3, 18, 13), mx(0, 0, 0, 0, 0, 0.1, 1.45, 0.92, 0.95), '#a9b4cc'); add(G.ball(0.19, 16, 12), mx(0.42, 0.2, 0), '#8593b8'); add(G.tor(0.15, 0.05, 6, 16), mx(0.34, 0.08, 0, 0, PI / 2, 0.5), '#7fc0a8'); add(G.cone(0.055, 0.14, 8), mx(0.63, 0.18, 0, 0, 0, -PI / 2), '#ffb04a'); for (const s of [-1, 1]) add(G.ball(0.035, 8, 6), mx(0.5, 0.25, s * 0.14), INK); add(G.box(0.42, 0.06, 0.34, 0.03), mx(-0.52, 0.02, 0, 0, 0, -0.12), '#8d99b8');
  for (const s of [-1, 1]) add(G.ball(0.3, 14, 8), mx(-0.02, 0.1, s * 0.42, 0, s * 0.15, 0, 0.72, 0.12, 1.15), '#c4cde0', s); return T.mergeGeometries(L); });
const uV = { uA: U(0.8) }, veilMat = () => once('veilM', () => { const m = toy({ roughness: 0.75, rim: 0.8, key: 'gl-bird', transparent: true, opacity: 0.9, vsHead: 'attribute float aW;', vs: 'if (abs(aW) > .5) { float ph = uTime * 17. + instanceMatrix[3].y * 3., d = max(abs(position.z) - .14, 0.); float an = sin(ph) * .85 + .25; transformed.y += d * sin(an); transformed.z = sign(aW) * (.14 + d * cos(an)); }' }); return m; });
const ribGeo = () => once('rib', () => { const g = new T.PlaneGeometry(0.2, 3.0, 1, 40), P = g.attributes.position; for (let i = 0; i < P.count; i++) { const y = P.getY(i), a = y * 5.4, x = P.getX(i); P.setXYZ(i, Math.sin(a) * 0.24 + x * Math.cos(a) * 0.4, y + x * 0.9, Math.cos(a) * 0.24 - x * Math.sin(a) * 0.4); } g.computeVertexNormals(); g.deleteAttribute('uv'); return g; });
export class Veil {
  constructor() { this.g = new T.Group(); this.b = inst(birdGeo(), veilMat(), 9, false); this.r = inst(ribGeo(), once('ribM', () => toy({ vertexColors: false, roughness: 0.6, key: 'gl-rib', side: T.DoubleSide, transparent: true, opacity: 0.82, rim: 0.5, fsN: 'totalEmissiveRadiance += diffuseColor.rgb * .18;' })), 14, false); this.r.instanceColor = new T.InstancedBufferAttribute(new Float32Array(14 * 3), 3); ['#ffd23f', '#ff8fb0', '#7fd6c0', '#fff3dc', '#8fa6ff'].forEach((c, j) => { C1.set(c); for (let i = j; i < 14; i += 5) this.r.instanceColor.setXYZ(i, C1.r, C1.g, C1.b); }); this.b.receiveShadow = this.r.receiveShadow = false; this.g.add(this.b, this.r); this.b.visible = this.r.visible = false; this.t = 9; this.kind = 0; this.d = 1; this.rn = rng32(5); this.q = Array.from({ length: 14 }, () => ({ x: 0, y: 0, z: 0, s: 1, p: 0 })); }
  go(kind, d, hw, hd) { this.kind = kind; this.d = d; this.t = 0; this.hw = hw; this.hd = hd; const r = this.rn; for (const q of this.q) { q.x = r(); q.y = r(); q.z = r(); q.s = 0.85 + r() * 0.35; q.p = r() * TAU; } }
  update(dt, time) {
    if (this.t > 2.6) { this.b.visible = this.r.visible = false; return; } this.t += dt; const t = this.t, { hw, hd, d } = this, B = this.kind === 1, m = B ? this.b : this.r; this.b.visible = B; this.r.visible = !B; const n = m.count;
    for (let i = 0; i < n; i++) { const q = this.q[i]; if (B) { const u = t * 13.5 - 3 - i * 1.25 - q.x * 0.8, x = d * (u - hw - 1.5), y = 3.3 + Math.sin(t * 5 + q.p) * 0.22 + q.y * 1.6, z = -hd + 3.2 + q.z * 1.6; m.setMatrixAt(i, Math.abs(x) > hw + 6 ? HID : M1.compose(V1.set(x, y, z), Q1.setFromEuler(E1.set(0, d > 0 ? 0 : PI, Math.sin(t * 6 + q.p) * 0.08)), S1.setScalar(q.s * 1.05))); }
      else { const u = t - q.x * 0.5, x = lerp(-hw, hw, (i + q.z * 0.8) / n) + d * u * 1.2, y = 9.6 - u * 5.4; m.setMatrixAt(i, u < 0 || y < -1 ? HID : M1.compose(V1.set(x, y, -hd + 3.0 + q.y * 1.6), Q1.setFromEuler(E1.set(0.2, u * 5 + q.p, 0.25 * Math.sin(u * 4 + q.p))), S1.setScalar(q.s * 0.85 * smooth(-0.8, 1.2, y)))); } }
    m.instanceMatrix.needsUpdate = true;
  }
}

// ═════════ 金光：從切開的地方往上的一柱光，加上往外擴的同心圓 ═════════
const glowMat = k => new T.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, toneMapped: false, side: T.DoubleSide, blending: T.AdditiveBlending, uniforms: { uTime: SHARED.uTime, uK: U(0), uT: U(0) }, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: k ? 'varying vec2 vUv; uniform float uK, uT; void main(){ float r = length(vUv - .5) * 2.; float a = 0.; for (int i = 0; i < 3; i++) { float q = uT * 1.1 - float(i) * .22, R = clamp(q, 0., 1.); a += smoothstep(.09, .0, abs(r - R)) * (1. - R) * step(0., q); } a += smoothstep(1., .0, r) * .35; gl_FragColor = vec4(vec3(1., .72, .22) * a * uK * smoothstep(1., .9, r), 1.); }' : 'varying vec2 vUv; uniform float uK, uTime; void main(){ float y = clamp(vUv.y, 0., 1.), a = pow(1. - y, 2.2) * smoothstep(0., .04, y); a *= .75 + .25 * sin(vUv.x * 6.2832 * 6. + uTime * 2.) * sin(vUv.x * 6.2832 * 4. - uTime * 3.); gl_FragColor = vec4(mix(vec3(1., .62, .14), vec3(1., .90, .55), 1. - y) * a * uK, 1.); }' });
export class Glow {
  constructor() { this.g = new T.Group(); this.m = [glowMat(0), glowMat(1)]; const cone = new T.CylinderGeometry(1.0, 0.42, 3.4, 36, 1, true).translate(0, 1.7, 0); this.c = new T.Mesh(cone, this.m[0]); this.d = new T.Mesh(new T.PlaneGeometry(5.4, 5.4), this.m[1]); this.d.rotation.x = -0.75; this.d.position.set(0, 0.55, -0.6); this.c.renderOrder = this.d.renderOrder = 3; this.g.add(this.c, this.d); this.g.visible = false; this.k = 0; this.t = 0; }
  go(x, y, z) { this.g.position.set(x, y, z); this.k = 1; this.t = 0; }
  update(dt, hold) { if (this.k <= 0) return; this.t += dt; this.k = hold ? 1 : Math.max(0, this.k - dt * 3); this.g.visible = this.k > 0; const k = this.k * easeOut(this.t * 6); this.m[0].uniforms.uK.value = k * 0.55; this.m[1].uniforms.uK.value = k * 0.6; this.m[1].uniforms.uT.value = this.t; this.c.scale.set(1, 0.3 + 0.7 * easeOut(this.t * 4), 1); }
  dispose() { for (const m of this.m) m.dispose(); }
}

// ═════════ 小瓷偶背後的深藍圓牌：背景的攤子很花，墊一塊才一眼看得到它在哪 ═════════
export class Badge {
  constructor() { this.g = new T.Mesh(new T.PlaneGeometry(2, 2), (this.mat = new T.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, toneMapped: false, uniforms: { uTime: SHARED.uTime }, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: `varying vec2 vUv; uniform float uTime; void main(){ float r = length(vUv), w = fwidth(r) * 1.2, p = .86 + .02 * sin(uTime * 8.); vec3 c = mix(${lin('#3a56b8')}, ${lin('#1b2a66')}, smoothstep(0., .8, r)); c = mix(c, ${lin('#ffcf3f')} * 1.25, smoothstep(p - .13 - w, p - .13, r)); float a = smoothstep(p + w, p - w, r) * mix(.88, 1., smoothstep(p - .14, p - .13, r)); gl_FragColor = vec4(c, a); }` }))); this.g.rotation.x = -0.66; this.g.renderOrder = 4; this.g.visible = false; }
  set(x, y, z, s) { this.g.visible = s > 0.02; this.g.position.set(x, y, z); this.g.scale.setScalar(Math.max(s, 0.001)); }
  dispose() { this.mat.dispose(); }
}

// ═════════ 全部組起來 ═════════
// update(dt, time, s)，s：{ ph 階段, pt 這個階段過了幾秒, pT 這個階段總共幾秒, K, xs, pies: [{ id, s, x, y, z, has }], has: [哪幾個], cut: [每一格什麼時候切], tb 金光那一刻, open, fin, on: [每個人站在哪一格], lead: [每一格第一個到的], seated }
export class Scene {
  constructor({ hw = 8.5, hd = 5.4, zr = -1.7, zp = -4, pw = 1.25, pd = 1, fx = null, colorOf = () => '#ffffff', players = 8 }) {
    this.g = new T.Group(); Object.assign(this, { hw, hd, zr, zp, fx, colorOf }); this.hall = new Hall({ hw, hd, zr }); this.table = new Table({ hw, hd }); this.pies = new Pies(6); this.pies.zt = this.zt = ZT(hd) + 0.02; this.feves = new Feves(2); this.mats = new Mats({ pw, pd, z: zp }); this.cord = new Cord({ hw, z: zr - 0.42 }); this.chef = new Chef(); this.chef.g.position.z = -hd - 3.3; this.chef.g.position.y = 0.5; this.kid = new Kid(); this.crowns = new Crowns(players); this.veil = new Veil(); this.glow = [new Glow(), new Glow()]; this.badge = [new Badge(), new Badge()];
    for (const p of [this.hall, this.table, this.pies, this.feves, this.mats, this.cord, this.chef, this.kid, this.crowns, this.veil, ...this.glow, ...this.badge]) this.g.add(p.g); this.pk = Array.from({ length: 6 }, () => ({ k: 0, x: 0, open: 0, spin: 0 })); this.cnt = new Array(6).fill(0); this.res = new Array(6).fill(0); this.tw = 0;
  }
  // 事件
  fly(kind, d) { this.veil.go(kind, d, this.hw, this.hd); }
  cutAt(j) { this.chef.no(); this.fx?.dust(this.X(j), TY + 0.9, this.zt + 0.7, 5, { s: 0.1, v: 0.9, c: '#ffd9a0' }); }
  X(j) { return this.last?.xs[j] ?? 0; }
  burst(x) { const i = this.glow[0].k > 0 && this.glow[0].t < 0.05 ? 1 : 0; this.glow[i].go(x, TY + 0.6, this.zt - 0.25); this.fx?.pop(x, TY + 1.0, this.zt + 0.6, '#ffd23f', 34, { v: 5.2, up: 3.2, s: 0.085, hdr: 2.6 }); this.fx?.confetti(x, TY + 1.5, this.zt + 1, 46, 1.6, { up: 4.2, c: ['#ffc61a', '#ffe27a', '#fff3dc', '#ffb03a'] }); }
  update(dt, time, s) {
    this.last = s; const { ph, pt } = s, show = ph === 'show', two = s.has.length > 1, rev = ph === 'rev', C = this.chef, T1 = s.pT || 1.7; this.hall.update(dt, ph === 'pick' ? 1 : 0); this.cord.update(dt, ph === 'mix' || (show && pt > 0.3) || ph === 'wait');
    // 藏小瓷偶的時間表：0～0.75 高高舉起（閃一下）→ 0.75～1.15 飛進餅裡 → 蓋起來 → 轉一圈
    const h0 = T1 - 1.0, h1 = h0 + 0.38, tl = show ? pt : ph === 'mix' ? 99 : -1;
    for (let i = 0; i < 6; i++) {
      const q = this.pk[i], p = s.pies[i]; if (!p) { q.k = damp(q.k, 0, 16, dt); this.pies.set(i, q.k > 0.02 ? { x: q.x, k: q.k } : null); continue; } if (q.k < 0.05 || ph === 'mix') q.x = p.x; else q.x = damp(q.x, p.x, 14, dt); q.k = damp(q.k, 1, 11, dt); let open = 0, spin = 0, k = q.k;
      if (show && p.has) { open = smooth(h0 - 0.35, h0 - 0.05, tl) * (1 - smooth(h1, h1 + 0.16, tl)); } if (show) { const u = sat((tl - h1 - 0.2) / 0.42); spin = u * u * (3 - 2 * u) * TAU; } if (rev) { const c = s.cut[p.s]; open = back(sat((pt - c) / 0.22)); if (p.has && pt > c) k *= 1 + 0.10 * Math.exp(-(pt - c) * 4) * Math.sin((pt - c) * 26); } q.open = rev || show ? open : damp(q.open, 0, 14, dt); this.pies.set(i, { x: q.x, y: ph === 'mix' ? p.y : 0, z: ph === 'mix' ? p.z : 0, k, open: q.open, spin });
    }
    this.pies.flush();
    // 師傅
    const hx = s.has.map(i => s.pies[i]?.x ?? 0), mid = hx.reduce((a, b) => a + b, 0) / (hx.length || 1); let mode = 'idle', tx = 0; if (show) { mode = pt < h1 ? 'show' : 'idle'; tx = clamp(mid, -4.5, 4.5) * (two ? 0.4 : 1); } else if (ph === 'mix') mode = 'mix'; else if (ph === 'pick') mode = 'pick'; else if (rev) { if (s.open) { mode = 'win'; const gap = two ? Math.abs(hx[0] - hx[1]) : 0; tx = gap > 4.4 ? mid : mid + (mid > 0.1 ? -1 : 1) * (gap / 2 + 2); /* 站到旁邊去，不要被小瓷偶擋住 */ } else { mode = 'cut'; let j = -1, b = 99; for (let i = 0; i < s.K; i++) if (s.cut[i] >= pt - 0.12 && s.cut[i] < b) { b = s.cut[i]; j = i; } tx = j < 0 ? 0 : s.xs[j]; } } C.update(dt, time, { mode, tx, two });
    // 小瓷偶：在手上 → 飛進餅裡 → 看不見；揭曉時從切開的地方浮起來轉
    for (let i = 0; i < 2; i++) {
      const p = s.pies[s.has[i]], F = this.feves, B = this.badge[i]; B.g.visible = false; if (!p) { F.set(i, 0, -9, 0, 0); continue; }
      if (show && tl < h1 + 0.05) { const hv = C.hand(two ? i : 1, V2), ix = hv.x, iy = hv.y, iz = hv.z, u = sat((tl - h0) / (h1 - h0)), e = u * u * (3 - 2 * u), gx = p.x, gy = TY + 0.62, gz = this.zt + 0.5, k = 1.9 * back(sat(tl / 0.25)) * (1 - 0.62 * e); if (tl < h1) B.set(lerp(ix, gx, e), lerp(iy, gy, e) + Math.sin(u * PI) * 0.9 + 0.32 * k, lerp(iz, gz, e) - 0.45, 0.5 * k); F.set(i, lerp(ix, gx, e), lerp(iy, gy, e) + Math.sin(u * PI) * 0.9, lerp(iz, gz, e), tl > h1 ? 0 : k, Math.sin(time * 3) * 0.35 + e * TAU, 0.3); this.tw -= dt; if (this.tw <= 0 && u <= 0) { this.tw = 0.09; this.fx?.pop(ix, iy + 0.45, iz + 0.2, '#ffe27a', 3, { v: 1.7, up: 0.6, g: 1.2, s: 0.055, hdr: 3 }); } }
      else if (rev && s.open) { const u = pt - s.tb, e = back(sat(u / 0.4)); const y = TY + 0.55 + e * 1.15 + Math.sin(time * 4) * 0.05, k = 0.5 + 1.25 * e; B.set(p.x, y + 0.32 * k, this.zt + 0.1, 0.5 * k * e); F.set(i, p.x, y, this.zt + 0.55, k, Math.sin(time * 2.6) * 0.5 + (1 - e) * 5, 0.3); } else F.set(i, 0, -9, 0, 0);
    }
    for (const g of this.glow) g.update(dt, rev && s.open);
    // 踏墊
    this.cnt.fill(0); for (const j of s.on) if (j >= 0) this.cnt[j]++; for (let j = 0; j < 6; j++) { const p = rev && s.pies.find(q => q.s === j); this.res[j] = !p ? 0 : p.has ? (s.open ? 1 : 0) : pt >= s.cut[j] ? -1 : 0; } this.mats.update(dt, time, { xs: s.xs, lit: ph === 'pick', left: ph === 'pick' ? 1 - pt / T1 : 0, res: this.res, who: ph === 'pick' || rev ? s.lead : [], cnt: this.cnt }, this.colorOf);
    // 桌子底下的小孩：躲在兩塊踏墊中間；洗牌的時候左看右看，切開時探頭
    const sp = s.xs.length > 1 ? s.xs[1] - s.xs[0] : 3; this.kid.update(dt, time, { x: s.K % 2 ? -sp * 1.5 : -sp, /* 兩塊踏墊中間，而且不擋桌巾上的字 */ z: -this.hd - 0.62, out: ph !== 'show' || pt > 0.6, look: ph === 'mix' ? 0 : 0, joy: rev && s.open });
    this.veil.update(dt, time);
  }
  dispose() { this.g.parent?.remove(this.g); for (const g of [...this.glow, ...this.badge]) g.dispose(); free(this.g); }
}

// 第一次選到這個設施時主機會呼叫：把材質先編譯好，之後才不會頓一下
export function warm(stage) {
  const sc = new Scene({}); sc.g.position.y = -60; stage.scene.add(sc.g); sc.veil.b.visible = sc.veil.r.visible = true; for (const g of [...sc.glow, ...sc.badge]) g.g.visible = true; sc.kid.g.visible = true; try { stage.r?.compile?.(stage.scene, stage.dir?.cam); } finally { stage.scene.remove(sc.g); sc.dispose(); }
}
