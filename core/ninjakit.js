// 「忍者捉迷藏」的 3D 美術：忍者屋敷的中庭（Court）、小忍者公仔（Dolls）、變身的煙（Smoke）、替身木頭（Logs）、刀光（Arcs）、巻物（Scroll）。
// 規則檔（games/ninja.js）不能直接 import 這個檔，一律從 V.NJ 拿。最方便的用法是 Scene：一次建好全部，每格 update(dt, time, g)，g 就是模擬的 st.g。
// 最重要的規矩：公仔只看 g.b 裡每一個的位置、速度、揮刀的時間，不知道（也不能知道）哪一個是玩家。要加動作，請用每個公仔都有的 sd（隨機種子），不要用編號。
// 座標：場地中心在原點；屋敷在北邊場外，月亮在屋頂後面。材質共用、只編一次（once）。
import { T, SHARED } from './stage.js';
import { toy, G, Kit, mx } from './geo.js';
import { Coins } from './props.js';
import { TAU, sat, clamp, lerp, smooth, back, damp, easeOut, noise, rng32 } from './util.js';

const PI = Math.PI, C1 = new T.Color(), V1 = new T.Vector3(), HID = new T.Matrix4().makeScale(0, 0, 0), U = v => ({ value: v });
const NAVY = '#2b3872', DEEP = '#1f2a58', INK = '#1b2440', CREAM = '#fff3dc', SKIN = '#ffd2ab', STONE = '#aaa7b4', WOOD = '#8a5a3c', DARKWOOD = '#5a3b35', BAMBOO = '#a9b46a';
const lin = hex => { C1.set(hex); return `vec3(${C1.r.toFixed(4)}, ${C1.g.toFixed(4)}, ${C1.b.toFixed(4)})`; };
const bag = new Map(), once = (k, fn) => { if (!bag.has(k)) { const v = fn(); (v.userData ||= {}).shared = true; bag.set(k, v); } return bag.get(k); };
const free = g => g.traverse(o => { if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); });
const mats = () => once('mats', () => { const glow = new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false }); glow.userData.noCast = true; return { matte: toy({ roughness: 0.8 }), gloss: toy({ roughness: 0.38, key: 'g' }), glow }; });
const one = fill => { const k = new Kit(3); fill(k); const g = k.build({ v: mats().matte }).children[0].geometry; g.userData.shared = true; return g; }; // 把一組零件合成一份幾何（給 InstancedMesh 用）
const tube = (pts, r, n = 24, closed = false, seg = 8) => new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(p => new T.Vector3(...p)), closed), n, r, seg, closed);

// ═════════ 小忍者公仔 ═════════
// 頭：深藍頭巾的胖橢圓，中間開一條橫的縫露出臉，縫的邊緣有一圈厚布；兩顆大眼睛另外畫（會眨）。身體：水滴形的忍者服、奶油色衣領和腰帶、胸口一枚小月牙。
const HR = [0.53, 0.455, 0.49], HC = 0.41; // 頭的三個半徑、頭心離脖子多高
const onHead = (a, b, k = 1) => [Math.sin(a) * Math.cos(b) * HR[0] * k, Math.sin(b) * HR[1] * k + HC, Math.cos(a) * Math.cos(b) * HR[2] * k];
const slit = (t, k = 1) => { const c = Math.cos(t), s = Math.sin(t), q = 0.62; return [Math.sign(c) * Math.abs(c) ** q * 0.80 * k, Math.sign(s) * Math.abs(s) ** q * 0.295 * k - 0.03]; }; // 眼睛那條縫的輪廓（經緯度的超橢圓）
function faceGeo() { const R = 3, S = 24, P = [], I = []; P.push(...onHead(0, -0.03, 1.012)); for (let i = 1; i <= R; i++) for (let j = 0; j < S; j++) { const [a, b] = slit((j / S) * TAU, i / R); P.push(...onHead(a, b, 1.012)); } for (let j = 0; j < S; j++) I.push(0, 1 + j, 1 + ((j + 1) % S)); for (let i = 0; i < R - 1; i++) for (let j = 0; j < S; j++) { const a = 1 + i * S + j, b = 1 + i * S + ((j + 1) % S); I.push(a, a + S, b, b, a + S, b + S); } const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); return g; }
const moonGeo = (r, q = 14) => { const s = new T.Shape(); s.absarc(0, 0, r, 0.75, TAU - 0.75, false); s.absarc(r * 0.62, 0, r * 0.72, TAU - 1.25, 1.25, true); return new T.ExtrudeGeometry(s, { depth: 0.02, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.01, bevelSegments: 1, curveSegments: q }); };
const leafTail = (s) => { const g = new T.SphereGeometry(1, 8, 5); const P = g.attributes.position; for (let i = 0; i < P.count; i++) { const y = P.getY(i), w = lerp(0.55, 1.15, sat((1 - y) / 2)); P.setX(i, P.getX(i) * w * 0.105); P.setZ(i, P.getZ(i) * 0.04); P.setY(i, (y - 1) * 0.2); } g.rotateZ(s * 0.5); g.rotateX(0.5); g.computeVertexNormals(); return g; };
const GEO = {
  head: () => one(k => {
    k.add('v', new T.SphereGeometry(1, 23, 13), mx(0, HC, 0, 0, 0, 0, ...HR), NAVY, { ao: 0.12 }).add('v', faceGeo(), null, SKIN);
    const rim = Array.from({ length: 28 }, (_, i) => onHead(...slit((i / 28) * TAU, 1.03), 1.012)); k.add('v', tube(rim, 0.05, 25, true, 5), null, '#42539c');
    for (const s of [-1, 1]) { const [x, y, z] = onHead(s * 0.56, -0.17, 1.015); k.add('v', G.ball(1, 8, 5), mx(x, y, z, 0, s * 0.56, 0, 0.075, 0.045, 0.02), '#ff9c93'); const [bx, by, bz] = onHead(s * 0.33, 0.17, 1.03); k.add('v', G.cap(0.021, 0.085, 1, 5), mx(bx, by, bz, 0, s * 0.33, PI / 2 + s * 0.3), INK); } // 腮紅、認真的小眉毛
    k.add('v', G.ball(0.1, 10, 7), mx(0, HC + 0.12, -HR[2] - 0.03, 0, 0, 0, 1.1, 0.95, 0.8), '#38488c'); // 後腦勺的結
  }),
  tail: () => one(k => { for (const s of [-1, 1]) k.add('v', leafTail(s), mx(s * 0.03, 0, 0), '#4659a6', { top: '#38488c' }); }),
  eyes: () => one(k => { for (const s of [-1, 1]) { const a = s * 0.31, [x, y, z] = onHead(a, -0.035, 1.02); k.add('v', G.ball(1, 11, 7), mx(x, y - HC, z, 0, a, 0, 0.068, 0.1, 0.03), '#171c33').add('v', G.ball(1, 6, 4), mx(x - 0.02, y - HC + 0.04, z + 0.026, 0, a, 0, 0.024, 0.029, 0.012), '#ffffff').add('v', G.ball(1, 5, 3), mx(x + 0.022, y - HC - 0.04, z + 0.027, 0, a, 0, 0.012, 0.014, 0.008), '#dfe6ff'); } }),
  body: () => one(k => {
    k.add('v', G.lathe([[0.001, 0.13], [0.2, 0.13], [0.33, 0.19], [0.385, 0.3], [0.375, 0.42], [0.31, 0.56], [0.23, 0.66], [0.001, 0.7]], 17), null, NAVY, { ao: 0.18 });
    k.add('v', G.lathe([[0.36, 0.305], [0.405, 0.315], [0.412, 0.36], [0.405, 0.405], [0.36, 0.415]], 17), null, CREAM); // 腰帶
    k.add('v', G.ball(0.07, 8, 6), mx(0.13, 0.36, 0.385, 0, 0, 0, 1, 0.9, 0.7), '#f2dfbd'); for (const s of [-1, 1]) k.add('v', G.cap(0.032, 0.1, 1, 5), mx(0.13 + s * 0.05, 0.27, 0.392, 0.1, 0, s * 0.35, 1, 1, 0.6), '#f2dfbd'); // 腰帶打的結
    for (const s of [-1, 1]) k.add('v', tube([[s * 0.24, 0.64, 0.05], [s * 0.15, 0.57, 0.24], [s * 0.02, 0.47, 0.335], [-s * 0.07, 0.42, 0.36]], 0.03, 6, false, 5), null, CREAM); // 交叉的衣領
    k.add('v', moonGeo(0.095, 3), mx(0, 0.51, -0.35, 0.36, PI, 0.5), CREAM); // 背上一枚月牙
    k.add('v', tube([[-0.25, 0.6, 0.12], [-0.1, 0.63, -0.25], [0.12, 0.5, -0.345], [0.3, 0.34, -0.25]], 0.026, 7, false, 4), null, '#8a5a3c'); // 背刀的帶子
    k.at(mx(0.02, 0.5, -0.42, 0.12, 0, 0.72), q => q.add('v', G.cap(0.052, 0.62, 1, 7), mx(0, -0.1, 0), '#7a3f36').add('v', G.cyl(0.062, 0.062, 0.06, 8), mx(0, 0.2, 0), '#e2b25c').add('v', G.cyl(0.058, 0.05, 0.05, 8), mx(0, -0.42, 0), '#e2b25c')); // 刀鞘
  }),
  arm: () => one(k => { k.add('v', G.cap(0.088, 0.16, 1, 8), mx(0, -0.1, 0), NAVY).add('v', G.cyl(0.1, 0.092, 0.1, 8), mx(0, -0.2, 0), '#f2dfbd').add('v', G.ball(0.088, 8, 5), mx(0, -0.285, 0.01), SKIN); }),
  foot: () => one(k => { k.add('v', G.cyl(0.115, 0.125, 0.16, 9, true), mx(0, 0.06, -0.02), '#f2dfbd').add('v', G.ball(1, 10, 6), mx(0, -0.04, 0.05, 0, 0, 0, 0.142, 0.095, 0.2), DEEP); }),
  shade: () => one(k => { k.add('v', G.ball(1, 10, 6), mx(0, 0.6 + HC, 0, 0, 0, 0, ...HR.map(v => v * 0.97)), INK).add('v', G.cyl(0.24, 0.37, 0.5, 9, true), mx(0, 0.36, 0), INK).add('v', G.cyl(0.3, 0.26, 0.12, 8, true), mx(0, 0.06, 0.02), INK); }), // 只用來投影子的簡單形狀（省三角形）
  sword: () => one(k => { k.add('v', G.cap(0.036, 0.15, 1, 5), mx(0, 0.02, 0), INK).add('v', G.cyl(0.09, 0.09, 0.03, 10), mx(0, 0.14, 0), '#e2b25c').add('v', G.box(0.075, 0.68, 0.03, 0.014, 1), mx(0, 0.49, 0), '#eaf0ff').add('v', G.cone(0.043, 0.09, 4), mx(0, 0.86, 0, 0, 0.785, 0, 1, 1, 0.55), '#eaf0ff'); }),
};
const geo = n => once('g-' + n, GEO[n]), clothMat = () => once('cloth', () => toy({ roughness: 0.56, rim: 1.7, key: 'nj-doll', fsN: 'totalEmissiveRadiance += diffuseColor.rgb * .10;' }));
const ghost = () => once('ghost', () => new T.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
const mA = new T.Matrix4(), mB = new T.Matrix4(), mC = new T.Matrix4(), qA = new T.Quaternion(), eA = new T.Euler(), pA = new T.Vector3(), sA = new T.Vector3();
const put = (m, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => m.compose(pA.set(x, y, z), qA.setFromEuler(eA.set(rx, ry, rz)), sA.set(sx, sy, sz));
export const SCALE = 1.12, SWING = 0.44;
export class Dolls {
  constructor(max = 32) {
    this.g = new T.Group(); this.max = max; this.p = {}; for (const [k, c] of [['head', 1], ['eyes', 1], ['tail', 1], ['body', 1], ['arm', 2], ['foot', 2], ['sword', 1], ['shade', 1]]) { const m = new T.InstancedMesh(geo(k), k === 'shade' ? ghost() : clothMat(), max * c); m.instanceMatrix.setUsage(T.DynamicDrawUsage); m.frustumCulled = false; m.castShadow = k === 'shade'; m.receiveShadow = k !== 'shade'; m.name = 'nj-' + k; m.count = 0; this.g.add(m); this.p[k] = m; }
    this.s = Array.from({ length: max }, () => ({ ph: 0, v: 0, lx: 0, tw: 0, ty: 0, pop: 1, on: false }));
  }
  // list：g.b（每一個有 x、z、vx、vz、yaw、sw、sd、form）；只畫 form 是 'nin' 的
  update(dt, t, list) {
    const { p } = this; let n = 0;
    for (let i = 0; i < list.length && i < this.max; i++) {
      const b = list[i], s = this.s[i]; if (b.form !== 'nin') { s.on = false; continue; } if (!s.on) { s.on = true; s.pop = 0; s.v = 0; s.ty = b.yaw; s.x = b.x; s.z = b.z; }
      if (Math.hypot(b.x - s.x, b.z - s.z) > 1.2) { s.pop = 0; s.v = 0; s.ty = b.yaw; } s.x = b.x; s.z = b.z; /* 瞬間移動：在煙裡面彈出來 */ s.pop = Math.min(1, s.pop + dt * 4);
      const sp = Math.min(1, Math.hypot(b.vx, b.vz) / 3), sw = b.sw >= 0 ? b.sw : -1, cut = sw >= 0; s.v = damp(s.v, cut ? 0 : sp, 14, dt); s.ph += dt * (7 + 6.2 * s.v) * (s.v > 0.05 ? 1 : 0); if (s.v < 0.05) s.ph += (Math.round(s.ph / PI) * PI - s.ph) * Math.min(1, dt * 10);
      const w = s.v, ph = s.ph, step = Math.sin(ph), br = Math.sin(t * 2.6 + b.sd * 20) * (1 - w), sd = b.sd, bob = Math.abs(Math.cos(ph)) * 0.075 * w, u = cut ? sat(sw / 0.2) : 0, rec = cut ? sat((sw - 0.26) / 0.16) : 1; /* u：揮下去；rec：收刀 */
      const pp = back(s.pop), sq = 1 + br * 0.018 - (cut ? Math.sin(sat(sw / 0.25) * PI) * 0.1 : 0) + (bob - 0.035 * w) * 0.8, sx = SCALE * pp * (1 / Math.sqrt(sq)), sy = SCALE * pp * sq;
      put(mA, b.x, 0, b.z, 0, b.yaw, 0, sx, sy, sx); // 整隻
      const lean = w * 0.2 + (cut ? 0.34 * easeOut(u) * (1 - rec) : 0), roll = step * 0.1 * w, tw = cut ? lerp(-0.7, 0.75, easeOut(u)) * (1 - rec) : step * 0.16 * w; put(mB, 0, bob, 0, lean, tw, roll); mB.premultiply(mA); p.body.setMatrixAt(n, mB); p.shade.setMatrixAt(n, mB); // 上半身：搖搖擺擺
      const look = (1 - w) * noise(t * 0.55 + sd * 90) * 0.55 * smooth(0.1, 0.5, Math.abs(noise(t * 0.31 + sd * 40))); put(mC, 0, 0.6, 0.0, -lean * 0.75 + br * 0.02, look - tw * 0.6, -roll * 1.5 + noise(t * 0.4 + sd * 60) * 0.05); mC.premultiply(mB); p.head.setMatrixAt(n, mC); // 頭
      const bt = (t * 0.31 + sd * 7.7) % 1, blink = bt < 0.045 ? Math.abs(bt / 0.0225 - 1) : 1; put(M1, 0, HC, 0, 0, 0, 0, 1, Math.max(0.1, blink) * (cut ? 0.72 : 1), 1); M1.premultiply(mC); p.eyes.setMatrixAt(n, M1);
      s.tw = damp(s.tw, clamp(Math.atan2(Math.sin(b.yaw - s.ty), Math.cos(b.yaw - s.ty)) * 6, -1, 1), 8, dt); s.ty = s.ty + Math.atan2(Math.sin(b.yaw - s.ty), Math.cos(b.yaw - s.ty)) * Math.min(1, dt * 12); put(M1, 0, HC + 0.12, -HR[2] - 0.08, 0.2 + w * 0.85 + Math.sin(ph * 2 + 1) * 0.16 * w + br * 0.05 + (cut ? 0.7 : 0), 0, s.tw * 0.7 + Math.sin(t * 2 + sd * 30) * 0.06); M1.premultiply(mC); p.tail.setMatrixAt(n, M1); // 頭巾的兩條尾巴：跑起來往後飄
      for (const q of [-1, 1]) { // 手：跑的時候往後甩（忍者跑），揮刀時右手（−X）從上往下劈
        let rx = lerp(0.12 + br * 0.05, 0.95 + q * step * 0.28, w), rz = q * lerp(0.42, 0.5, w); if (cut) { if (q < 0) { rx = lerp(lerp(-2.7, -0.75, easeOut(u)), rx, rec); rz = lerp(lerp(-0.5, 0.3, easeOut(u)), rz, rec); } else { rx = lerp(0.8, rx, rec); rz = 0.95; } }
        put(M1, q * 0.315, 0.575, 0, rx, 0, rz); M1.premultiply(mB); p.arm.setMatrixAt(n * 2 + (q > 0 ? 1 : 0), M1);
        if (q < 0) { if (cut && rec < 0.75) put(M2, 0, -0.285, 0.03, 1.75, 0, 0, 1.12); else { put(M2, 0.02 + 0.02, 0.5, -0.42, 0.12, 0, 0.72); M2.multiply(put(M3, 0, 0.33, 0, 0, 0, 0, 0.92)); M3.makeRotationX(PI); M2.multiply(M3); M1.copy(mB); } M2.premultiply(M1); p.sword.setMatrixAt(n, M2); } // 刀：平常插在背後，揮的時候在手上
        const f = q * step, fz = f * 0.2 * w, fy = Math.max(0, Math.cos(ph) * q) * 0.13 * w; put(M1, q * 0.165, 0.135 + fy, fz + (cut ? (q < 0 ? 0.2 : -0.18) * (1 - rec) : 0), -f * 0.5 * w, q * 0.16, 0); M1.premultiply(mA); p.foot.setMatrixAt(n * 2 + (q > 0 ? 1 : 0), M1); }
      n++;
    }
    for (const k in p) { const m = p[k]; m.count = k === 'arm' || k === 'foot' ? n * 2 : n; m.visible = n > 0; m.instanceMatrix.needsUpdate = true; }
  }
  dispose() { this.g.parent?.remove(this.g); for (const k in this.p) this.p[k].dispose(); }
}
const M1 = new T.Matrix4(), M2 = new T.Matrix4(), M3 = new T.Matrix4();

// ═════════ 變身的煙「ドロン」 ═════════
const smokeMat = () => once('smoke', () => toy({ vertexColors: false, roughness: 0.95, rim: 1.2, key: 'nj-smoke', fsN: 'totalEmissiveRadiance += diffuseColor.rgb * vec3(.30, .29, .38);' }));
export class Smoke {
  constructor(max = 440) { this.max = max; this.m = new T.InstancedMesh(once('g-smoke', () => new T.SphereGeometry(1, 10, 6)), smokeMat(), max); this.m.instanceColor = new T.InstancedBufferAttribute(new Float32Array(max * 3).fill(1), 3); this.m.instanceMatrix.setUsage(T.DynamicDrawUsage); this.m.frustumCulled = false; this.m.count = 0; this.m.visible = false; this.g = this.m; this.a = Array.from({ length: max }, () => ({ on: false, t: 0 })); this.i = 0; this.r = rng32(19); this.C = ['#ffffff', '#f0ecff', '#d9d6f5', '#fff3e4'].map(c => new T.Color(c)); }
  puff(x, z, k = 1, N = 8) { const r = this.r; for (let j = 0; j < N; j++) { const q = this.a[this.i], a = (j / N) * TAU + r() * 0.7, top = j >= N * 0.62, v = (top ? 0.75 : 1.25) * (0.7 + r() * 0.6); Object.assign(q, { on: true, t: -r() * 0.05, L: (0.5 + r() * 0.28) * (N < 8 ? 0.72 : 1), x: x + Math.cos(a) * 0.12, y: top ? 0.7 + r() * 0.3 : 0.3 + r() * 0.2, z: z + Math.sin(a) * 0.12, vx: Math.cos(a) * v, vy: top ? 0.9 + r() * 0.6 : 0.3, vz: Math.sin(a) * v, s: (top ? 0.36 : 0.42) * (0.8 + r() * 0.45) * k, ry: r() * TAU }); this.m.setColorAt(this.i, this.C[Math.floor(r() * 4)]); this.i = (this.i + 1) % this.max; } this.m.instanceColor.needsUpdate = true; this.m.visible = true; }
  update(dt) { if (!this.m.visible) return; let n = 0; for (let i = 0; i < this.max; i++) { const q = this.a[i]; if (!q.on) { this.m.setMatrixAt(i, HID); continue; } q.t += dt; const u = q.t / q.L; if (u >= 1) { q.on = false; this.m.setMatrixAt(i, HID); continue; } n = i + 1; const f = Math.exp(-3.2 * dt); q.vx *= f; q.vy *= f; q.vz *= f; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; const s = q.s * easeOut(sat(u * 5)) * (1 - smooth(0.45, 1, u)) * (1 + u * 0.5); this.m.setMatrixAt(i, put(mA, q.x, q.y, q.z, 0, q.ry + u, 0, Math.max(1e-4, s))); } this.m.count = n; this.m.visible = n > 0; this.m.instanceMatrix.needsUpdate = true; }
  dispose() { this.m.parent?.remove(this.m); this.m.dispose(); }
}

// ═════════ 替身木頭（変わり身の術）：一截圓木，綁著小忍者的頭巾 ═════════
const logGeo = () => once('g-log', () => one(k => {
  k.add('v', G.cyl(0.32, 0.35, 1.0, 16), mx(0, 0.5, 0), '#a8703f', { ao: 0.2 }); for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU + (i % 3) * 0.2; k.add('v', G.cyl(0.02, 0.026, 0.36 + (i % 3) * 0.14, 5), mx(Math.sin(a) * 0.33, 0.3 + (i % 4) * 0.14, Math.cos(a) * 0.33), '#7d4f2c'); } // 樹皮
  k.add('v', G.cyl(0.3, 0.32, 0.03, 16), mx(0, 1.01, 0), '#f5d49c').add('v', G.tor(0.2, 0.016, 4, 18), mx(0, 1.03, 0, PI / 2), '#cf9355').add('v', G.tor(0.1, 0.016, 4, 12), mx(0, 1.03, 0, PI / 2), '#cf9355').add('v', G.ball(0.035, 6, 4), mx(0, 1.02, 0, 0, 0, 0, 1, 0.5, 1), '#cf9355'); // 年輪
  k.add('v', G.lathe([[0.32, 0.6], [0.375, 0.61], [0.385, 0.68], [0.375, 0.75], [0.32, 0.76]], 16), null, NAVY).add('v', G.ball(0.08, 8, 6), mx(0.12, 0.68, 0.38), '#38488c'); for (const s of [-1, 1]) k.add('v', leafTail(s), mx(0.12 + s * 0.03, 0.66, 0.42, -0.8, 0, 0, 0.85), '#4659a6'); // 留下來的頭巾
  k.add('v', G.cyl(0.055, 0.07, 0.24, 7), mx(-0.36, 0.36, 0.06, 0, 0, 1.0), '#a8703f').add('v', G.ball(1, 8, 5), mx(-0.52, 0.5, 0.08, 0, 0, 0.7, 0.13, 0.035, 0.075), '#7cc95a'); // 小樹枝和一片葉子
}));
export class Logs {
  constructor(max = 32) { this.max = max; this.m = new T.InstancedMesh(logGeo(), mats().matte, max); this.m.instanceMatrix.setUsage(T.DynamicDrawUsage); this.m.frustumCulled = false; this.m.castShadow = this.m.receiveShadow = true; this.m.count = 0; this.g = this.m; this.t = new Float32Array(max); }
  update(dt, list) { let n = 0; for (let i = 0; i < list.length && i < this.max; i++) { const b = list[i]; if (b.form !== 'log') { this.t[i] = 0; continue; } const t = (this.t[i] += dt), T0 = 0.42, u = sat(t / T0), dir = b.sd > 0.5 ? 1 : -1, y = u < 1 ? 4 * 1.15 * u * (1 - u) : Math.abs(Math.sin((t - T0) * 11)) * 0.16 * Math.exp(-(t - T0) * 6), wb = u < 1 ? (1 - u) * PI * 2 : Math.sin((t - T0) * 13) * 0.2 * Math.exp(-(t - T0) * 4.5); this.m.setMatrixAt(n++, put(mA, b.x, y, b.z, wb * 0.9, b.yaw * 0.12, wb * dir * 0.45, 1.08 * easeOut(t * 7))); } this.m.count = n; this.m.visible = n > 0; this.m.instanceMatrix.needsUpdate = true; }
  dispose() { this.m.parent?.remove(this.m); this.m.dispose(); }
}

// ═════════ 刀光：在揮刀的人前面掃過的月牙。真人假人同一個 ═════════
const arcMat = () => once('arc', () => new T.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, side: T.DoubleSide, premultipliedAlpha: true, vertexShader: 'attribute float iU; varying vec2 q; varying float u; void main(){ q = uv; u = iU; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }',
  fragmentShader: 'varying vec2 q; varying float u; void main(){ float hd = smoothstep(0., .5, u) * 1.25, a = smoothstep(hd - .75, hd, q.x) * step(q.x, hd); float w = sin(clamp(q.x / max(hd, .01), 0., 1.) * 3.1416); float e = smoothstep(0., .3, q.y - (1. - w) * .95) * smoothstep(1., .85, q.y); a *= e * (1. - smoothstep(.5, 1., u)); vec3 c = mix(vec3(.42, .62, 1.25), vec3(1.5, 1.5, 1.6), smoothstep(.35, .9, q.y)); gl_FragColor = vec4(c * a, a * .75); }' }));
export class Arcs {
  constructor(max = 24) { this.max = max; const S = 30, P = [], Q = [], I = []; for (let i = 0; i <= S; i++) { const a = lerp(-1.25, 1.25, i / S); for (let j = 0; j < 2; j++) { const r = j ? 1.45 : 0.78; P.push(-Math.sin(a) * r, 0.62 + Math.sin(a) * -0.12 + (j ? 0 : 0.06), Math.cos(a) * r); Q.push(i / S, j); } if (i < S) I.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(Q, 2)); g.setIndex(I); this.u = new T.InstancedBufferAttribute(new Float32Array(max), 1).setUsage(T.DynamicDrawUsage); g.setAttribute('iU', this.u); this.m = new T.InstancedMesh(g, arcMat(), max); this.m.frustumCulled = false; this.m.renderOrder = 4; this.m.count = 0; this.g = this.m; }
  update(list) { let n = 0; for (const b of list) if (b.form === 'nin' && b.sw >= 0.03 && b.sw < 0.38 && n < this.max) { this.u.array[n] = (b.sw - 0.03) / 0.35; this.m.setMatrixAt(n++, put(mA, b.x, 0, b.z, 0, b.dir, 0, 1.05)); } this.m.count = n; this.m.visible = n > 0; this.u.needsUpdate = this.m.instanceMatrix.needsUpdate = true; }
  dispose() { this.m.parent?.remove(this.m); this.m.geometry.dispose(); this.m.dispose(); }
}

// ═════════ 巻物：紫色的軸、奶油色的紙，金光 ═════════
const rayMat = () => once('ray', () => new T.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, side: T.DoubleSide, premultipliedAlpha: true, uniforms: { uTime: SHARED.uTime, uK: U(1) }, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'uniform float uTime, uK; varying vec2 vUv; void main(){ float y = clamp(vUv.y, 0., 1.), s = .72 + .28 * sin(vUv.x * 37.7 + uTime * 3.); float a = pow(1. - y, 1.6) * s * uK * .34; gl_FragColor = vec4(vec3(1.35, .92, .28) * a, a * .25); }' }));
const haloMat = () => once('halo', () => new T.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, premultipliedAlpha: true, uniforms: { uTime: SHARED.uTime }, vertexShader: 'varying vec2 q; void main(){ q = position.xy; vec4 p = modelViewMatrix * vec4(0., 0., 0., 1.); p.xy += position.xy * 1.05; p.z -= .35; gl_Position = projectionMatrix * p; }', fragmentShader: 'uniform float uTime; varying vec2 q; void main(){ float r = length(q), g = pow(max(0., 1. - r), 2.) * .9, a = atan(q.y, q.x) / 6.28318 * 12. + uTime * .5, w = abs(fract(a) - .5) * 2.; float b = smoothstep(.5, .3, w) * smoothstep(1., .35, r) * .32; gl_FragColor = vec4(vec3(1.5, 1.02, .32) * (g + b), (g + b) * .2); }' }));
export class Scroll {
  constructor() {
    this.g = new T.Group(); this.o = new T.Group(); const k = new Kit(4); k.add('gloss', G.cyl(0.17, 0.17, 0.72, 22), mx(0, 0, 0, 0, 0, PI / 2), CREAM).add('gloss', G.cyl(0.176, 0.176, 0.4, 22), mx(0, 0, 0, 0, 0, PI / 2), '#8f6bff').add('gloss', G.tor(0.18, 0.02, 8, 26), mx(-0.2, 0, 0, 0, PI / 2), '#ffc61a').add('gloss', G.tor(0.18, 0.02, 8, 26), mx(0.2, 0, 0, 0, PI / 2), '#ffc61a').add('gloss', G.cyl(0.182, 0.182, 0.1, 22), mx(0, 0, 0, 0, 0, PI / 2), '#e8472f').add('gloss', G.ball(0.055, 10, 8), mx(0, 0.0, 0.18), '#e8472f'); for (const s of [-1, 1]) k.add('gloss', G.lathe([[0.001, 0.13], [0.08, 0.12], [0.105, 0.06], [0.1, 0], [0.06, -0.03]], 18), mx(s * 0.38, 0, 0, 0, 0, -s * PI / 2), '#ffc61a'); k.build(mats(), { parent: this.o }); this.o.scale.setScalar(1.25);
    this.ray = new T.Mesh(new T.CylinderGeometry(0.75, 0.5, 2.6, 28, 1, true).translate(0, 1.3, 0), rayMat()); this.ray.renderOrder = 3; this.halo = new T.Mesh(new T.PlaneGeometry(2, 2), haloMat()); this.halo.renderOrder = 2; this.halo.frustumCulled = false; this.o.add(this.halo); this.g.add(this.o, this.ray); this.g.visible = false; this.y = 6; this.x = 0; this.z = 0;
  }
  update(dt, t, s, top) { // s：g.scroll（沒有就是 null）；top：拿著的人頭頂多高
    this.g.visible = !!s; if (!s) { this.y = 6; return; } const on = s.on >= 0, y = on ? top + 0.42 + Math.sin(t * 5) * 0.05 : 0.72 + Math.sin(t * 2.6) * 0.09; this.y = damp(this.y, y, on ? 12 : 6, dt); this.x = on ? s.x : damp(this.x, s.x, 14, dt); this.z = on ? s.z : damp(this.z, s.z, 14, dt); this.o.position.set(this.x, this.y, this.z); this.o.rotation.set(0.25, Math.sin(t * 1.7) * 0.6, 0.12); this.ray.position.set(this.x, 0.02, this.z);
  }
  dispose() { this.g.parent?.remove(this.g); free(this.g); }
}

// ═════════ 對答案的光柱：時間到，真人一個一個現形，頭上打下一道自己顏色的光 ═════════
const beamMat = () => once('beam', () => new T.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, side: T.BackSide, premultipliedAlpha: true, vertexShader: 'attribute vec4 iC; varying vec4 c; varying vec2 vUv; varying float f; void main(){ c = iC; vUv = uv; vec4 m = modelViewMatrix * instanceMatrix * vec4(position, 1.); vec3 n = normalize(normalMatrix * vec3(position.x, 0., position.z) + vec3(1e-5)); f = position.y < .001 ? 1. : abs(dot(n, normalize(-m.xyz))); gl_Position = projectionMatrix * m; }',
  fragmentShader: 'varying vec4 c; varying vec2 vUv; varying float f; void main(){ float a; if (vUv.x < -.5) { float r = clamp(vUv.y, 0., 1.); a = smoothstep(1., .82, r) * (.35 + .65 * smoothstep(.62, .86, r)); } else { float y = clamp(vUv.y, 0., 1.); a = pow(1. - y, .8) * smoothstep(0., .75, f) * .55; } a *= c.a; vec3 k = mix(c.rgb, vec3(1., .93, .74), .45); gl_FragColor = vec4(k * a * 1.25, a * .3); }' }));
export class Beams {
  constructor(max = 8) { // 上面一段圓筒、地上一圈亮盤（uv.x 用 −1 標記）
    const c = new T.CylinderGeometry(0.62, 0.86, 4.6, 26, 1, true).translate(0, 2.3, 0), d = new T.CircleGeometry(1, 30).rotateX(-PI / 2), P = d.attributes.position, Q = d.attributes.uv; for (let i = 0; i < P.count; i++) Q.setXY(i, -1, i ? 1 : 0); d.scale(1.12, 1, 1.12); { const I = d.index.array; for (let q = 0; q < I.length; q += 3) [I[q], I[q + 1]] = [I[q + 1], I[q]]; } /* 只畫背面：光柱只留毛孩身後那一半，不會蓋在臉上；地上的亮盤翻過來才看得到 */ const g = T.mergeGeometries([c, d]);
    this.c = new T.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(T.DynamicDrawUsage); g.setAttribute('iC', this.c); this.m = new T.InstancedMesh(g, beamMat(), max); this.m.frustumCulled = false; this.m.renderOrder = 3; this.m.count = 0; this.m.visible = false; this.g = this.m;
  }
  // list：[{ x, z, t 打下來幾秒了, c 顏色 }]
  update(list) { let n = 0; for (const b of list) { if (n >= this.c.count) break; const u = easeOut(sat(b.t / 0.22)); C1.set(b.c); this.c.setXYZW(n, C1.r, C1.g, C1.b, u * (0.62 + 0.5 * Math.exp(-b.t * 3))); this.m.setMatrixAt(n++, put(mA, b.x, 0.03, b.z, 0, 0, 0, 0.6 + 0.4 * back(sat(b.t / 0.3)), 1, 0.6 + 0.4 * back(sat(b.t / 0.3)))); } this.m.count = n; this.m.visible = n > 0; this.c.needsUpdate = this.m.instanceMatrix.needsUpdate = true; }
  dispose() { this.m.parent?.remove(this.m); this.m.geometry.dispose(); this.m.dispose(); }
}

// ═════════ 忍者屋敷的中庭 ═════════
const uF = { uSz: U(new T.Vector4(8.5, 5.4, 0, 0)), uL: U([0, 1, 2, 3].map(() => new T.Vector3())), uCl: U(new T.Vector2(0, 0)), uSc: U(0) }; // uCl.x：雲遮住多少；uCl.y：雲影走到哪
const floorMat = () => once('floor', () => toy({ vertexColors: false, roughness: 0.92, rim: 0.1, key: 'nj-floor', world: true, u: uF, fsHead: 'uniform vec4 uSz; uniform vec3 uL[4]; uniform vec2 uCl; uniform float uSc;', fs: `{
  vec2 p = vW.xz; float w = fwidth(p.x) + .003; vec3 em = vec3(0.);
  /* 砂紋：平常是一道一道的橫紋，靠近石燈籠和中間的月見石就變成一圈一圈的水波 */
  float d0 = length(p) - 1.25, dm = d0; for (int i = 0; i < 4; i++) dm = min(dm, length(p - uL[i].xy) - uL[i].z);
  float ring = smoothstep(1.32, 1.24, dm), ph = mix((p.y + .16 * sin(p.x * .55) + .05 * sin(p.x * 1.7 + 1.)) * 3.1, dm * 3.6, step(.5, ring)); float tr = abs(fract(ph) - .5) * 2.; float ln = smoothstep(.16, .62, tr), edge = smoothstep(.09 + w, .04, abs(dm - 1.28));
  vec3 lo = ${lin('#a39daa')}, hi = ${lin('#ebe5e2')}; float gr = h21(floor(p * 34.)); vec3 c = mix(lo, hi, mix(.55, ln, smoothstep(.09, .03, w * 1.2)) * .75 + .25); c *= .93 + .10 * gr; c = mix(c, lo * .92, edge * .6); c *= .95 + .08 * vn(p * .7);
  /* 石燈籠腳下的青苔 */
  for (int i = 0; i < 4; i++) { float d = length(p - uL[i].xy) - uL[i].z + .13 * (vn(p * 4.) - .5) * 2.; vec3 ms = mix(${lin('#5f8f56')}, ${lin('#86b46a')}, vn(p * 9.)); c = mix(c, ms, smoothstep(.27 + w, .25, d)); float r = length(p - uL[i].xy); em += vec3(1., .56, .22) * exp(-r * r * .5) * (.52 + .03 * sin(uTime * 7. + float(i) * 2.)); }
  /* 邊緣：一圈切石 */
  vec2 q = uSz.xy - abs(p); float e = min(q.x, q.y); if (e < .16) { float s = q.x < q.y ? p.y : p.x; float j = abs(fract(s / 1.15) - .5) * 1.15; c = mix(${lin('#7f83a3')}, ${lin('#a3a7c2')}, h21(vec2(floor(s / 1.15), step(q.x, q.y)))) * mix(.62, 1., smoothstep(.0, .05, .575 - j)) * mix(.7, 1., smoothstep(.16, .12, e)); }
  /* 雲影：從西邊慢慢蓋過來 */
  float cl = smoothstep(-.8, 1.2, uCl.y - p.x + 1.6 * (vn(p * .45 + 3.) - .5) * 2.); c = mix(c, c * vec3(.50, .54, .80), cl * uCl.x);
  em += vec3(1., .66, .16) * uSc * (exp(-d0 * d0 * 1.4) * .5 + smoothstep(.1, .0, abs(d0 - .12)) * .5) * step(0., d0);
  diffuseColor.rgb = c; totalEmissiveRadiance += em * diffuseColor.rgb * 1.6; }` }));
// 紙門：燈光從裡面透出來，偶爾有小忍者的影子跑過去
const shojiMat = () => once('shoji', () => new T.ShaderMaterial({ toneMapped: false, uniforms: { uTime: SHARED.uTime, uN: U(8), uK: U(1) }, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: `uniform float uTime, uN, uK; varying vec2 vUv; float h(float n){ return fract(sin(n * 127.1) * 43758.5); }
  void main(){ float X = vUv.x * uN, b = floor(X), y = vUv.y; vec2 q = vec2(fract(X), y); vec3 lit = mix(vec3(1.05, .56, .22), vec3(1.25, .86, .46), smoothstep(.9, .1, length((q - vec2(.5, .42)) * vec2(.9, 1.)))); lit *= .92 + .08 * sin(uTime * 1.3 + b * 2.4);
  for (int i = 0; i < 2; i++) { float f = float(i), c = uTime * (.11 + f * .035) + f * .47, k = floor(c), dir = h(k + f * 9.) > .5 ? 1. : -1., sx = (fract(c) * 1.5 - .25), x = (X - (dir > 0. ? sx : 1. - sx) * uN) * 1.55, bo = abs(sin(uTime * 9.)) * .05; vec2 p = vec2(x * dir, (y - bo) * 1.25);
    float s = length((p - vec2(0., .62)) * vec2(1., 1.12)) - .25; s = min(s, length((p - vec2(0., .22)) * vec2(1.15, .8)) - .2); vec2 t = p - vec2(-.32, .72 + .05 * sin(uTime * 14.)); s = min(s, length(t * vec2(.6, 2.2)) - .11); lit = mix(lit, vec3(.30, .16, .16), smoothstep(.05, -.03, s) * .82); }
  vec2 g = abs(fract(q * vec2(4., 5.)) - .5); float bar = max(smoothstep(.43, .46, g.x), smoothstep(.435, .47, g.y)); vec2 fr = min(q, 1. - q); bar = max(bar, step(min(fr.x * 1.7, fr.y * 1.5), .06)); vec3 c = mix(lit, vec3(.17, .10, .10), bar * .92); if (y < .17) c = mix(vec3(.20, .12, .12), vec3(.27, .16, .14), step(.5, fract(X * 3.)));
  gl_FragColor = vec4(c * uK, 1.); }` }));
const moonMat = () => once('moon', () => new T.ShaderMaterial({ toneMapped: false, fog: false, uniforms: { uK: U(1) }, vertexShader: 'varying vec3 n, o; void main(){ o = position; n = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'uniform float uK; varying vec3 n, o; float s(vec2 p, vec2 c, float r){ return smoothstep(r, r * .7, length(p - c)); } void main(){ vec2 p = normalize(o).xy; float m = max(max(s(p, vec2(-.25, .3), .3), s(p, vec2(.12, .02), .34)), max(s(p, vec2(.36, .38), .17), s(p, vec2(-.32, -.32), .2))); vec3 c = mix(vec3(1.22, 1.06, .68), vec3(.88, .70, .42), m * .75); c *= .72 + .28 * pow(max(n.z, 0.), .5); gl_FragColor = vec4(c * uK, 1.); }' }));
const moonGlow = () => once('mglow', () => new T.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, premultipliedAlpha: true, uniforms: { uK: U(1) }, vertexShader: 'varying vec2 q; void main(){ q = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'uniform float uK; varying vec2 q; void main(){ float r = length(q) / 3.6, a = pow(max(0., 1. - r), 2.2) * 1.0 * uK; gl_FragColor = vec4(vec3(.95, .82, .62) * a, a * .35); }' }));
const lampGlow = () => once('lamp', () => { const m = new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false }); m.userData.noCast = true; return m; });
export class Court {
  constructor({ hw = 8.5, hd = 5.4, lamps = [] } = {}) {
    this.g = new T.Group(); this.hw = hw; this.hd = hd; this.k = 0; this.sc = 0; uF.uSz.value.set(hw + 0.3, hd + 0.3, 0, 0); lamps.forEach((l, i) => uF.uL.value[i]?.set(l[0], l[1], l[2])); uF.uCl.value.set(0, 0); uF.uSc.value = 0;
    const fl = new T.Mesh(new T.PlaneGeometry(hw * 2 + 0.6, hd * 2 + 0.6).rotateX(-PI / 2).translate(0, 0.006, 0), floorMat()); fl.receiveShadow = true; fl.name = 'floor'; this.g.add(fl); const k = new Kit(5), R = rng32(31), rr = (a, b) => a + (b - a) * R();
    // 中間的月見石：扁平的大圓石，刻一枚月牙
    k.add('matte', G.lathe([[0.001, 0.07], [0.98, 0.07], [1.1, 0.045], [1.14, 0]], 44), null, '#a9adcb').add('matte', moonGeo(0.56), mx(0.1, 0.062, 0, -PI / 2, 0, 0, 1, 1, 0.5), '#eceeff');
    // 飛石：從緣側彎彎地走到中間，再往東南走出去
    const path = new T.CatmullRomCurve3([[-hw * 0.3, -hd + 0.5], [-hw * 0.22, -hd * 0.62], [-hw * 0.04, -hd * 0.36], [0, 0], [hw * 0.1, hd * 0.36], [hw * 0.3, hd * 0.62], [hw * 0.36, hd - 0.4]].map(q => new T.Vector3(q[0], 0, q[1]))), L = path.getLength(), nS = Math.floor(L / 0.98);
    for (let i = 0; i <= nS; i++) { const q = path.getPointAt(i / nS), s = i % 2 ? 0.16 : -0.16; if (Math.hypot(q.x, q.z) < 1.55) continue; k.add('matte', G.puff(1, 1, 0.09, i * 1.7), mx(q.x + s, 0, q.z, 0, rr(0, TAU), 0, rr(0.38, 0.46), 0.11, rr(0.3, 0.37)), i % 3 ? '#b3b7d2' : '#c3c6dc'); }
    const nk = new Kit(6); this.lamps(k, lamps); this.house(k, nk, hw, hd); this.fence(k, nk, hw, hd); this.garden(k, nk, hw, hd, R); const MT = { ...mats(), glow: lampGlow() }; k.build(MT, { parent: this.g }); nk.build(MT, { parent: this.g, cast: false }); // nk：不用投影子的小零件（瓦、竹節、葉子），省一半三角形
    const W = hw * 2 + 0.2, sh = (this.sh = new T.Mesh(new T.PlaneGeometry(W, 1.62), shojiMat())); shojiMat().uniforms.uN.value = Math.round(W / 1.72); sh.position.set(0, 1.27, -hd - 1.86); this.g.add(sh);
    // 月亮掛在屋頂後面；兩朵雲平常停在兩旁，遮月的時候合起來
    const MX = hw * 0.36, MY = 3.92, MZ = -hd - 2.45; this.moon = new T.Mesh(new T.SphereGeometry(0.96, 32, 22), moonMat()); this.moon.position.set(MX, MY, MZ); const gl = new T.Mesh(new T.PlaneGeometry(7.2, 7.2), moonGlow()); gl.position.set(MX, MY, MZ - 0.2); this.g.add(gl, this.moon);
    this.cl = [-1, 1].map(s => { const kk = new Kit(8), g = new T.Group(); [[0, 0, 0.78], [0.85, -0.14, 0.62], [-0.86, -0.16, 0.6], [0.4, 0.34, 0.56], [-0.42, 0.26, 0.52], [1.5, -0.3, 0.4], [-1.48, -0.32, 0.38]].forEach(([x, y, r], i) => kk.add('matte', G.puff(r, 2, 0.05, i + s), mx(x, y, 0, 0, 0, 0, 1, 0.86, 0.7), '#8d8fce', { top: '#c9c6f2' })); kk.build(mats(), { parent: g, cast: false }); g.position.set(MX + s * 3.0, MY - 0.1, MZ + 0.95); g.userData = { x: MX, s }; this.g.add(g); return g; });
  }
  lamps(k, L) { // 雪見燈籠：矮矮的、斗笠很寬，不會擋到後面的公仔
    L.forEach(([x, z], i) => k.at(mx(x, 0, z, 0, i * 0.5), q => { for (let j = 0; j < 4; j++) { const a = j * PI / 2 + 0.4; q.add('matte', tube([[Math.sin(a) * 0.4, 0.02, Math.cos(a) * 0.4], [Math.sin(a) * 0.4, 0.16, Math.cos(a) * 0.4], [Math.sin(a) * 0.24, 0.3, Math.cos(a) * 0.24]], 0.065, 8), null, STONE); } q.add('matte', G.cyl(0.34, 0.3, 0.1, 6), mx(0, 0.34, 0), '#c9c8d0').add('glow', G.cyl(0.27, 0.27, 0.36, 6), mx(0, 0.55, 0), new T.Color('#ffb861').multiplyScalar(1.6)); for (let j = 0; j < 6; j++) { const a = j * PI / 3 + PI / 6; q.add('matte', new T.BoxGeometry(0.06, 0.37, 0.06), mx(Math.sin(a) * 0.285, 0.55, Math.cos(a) * 0.285, 0, a), '#c9c8d0'); }
      q.add('matte', G.lathe([[0.02, 0.22], [0.14, 0.18], [0.32, 0.09], [0.5, 0.02], [0.51, -0.03], [0.3, -0.03]], 6), mx(0, 0.78, 0), STONE).add('matte', G.ball(0.09, 14, 10), mx(0, 1.03, 0, 0, 0, 0, 1, 1.15, 1), '#c9c8d0').add('matte', G.ball(0.13, 8, 5), mx(0.2, 0.89, 0.16, 0, 0, 0.3, 1.1, 0.32, 0.8), '#7fae62'); }));
  }
  house(k, nk, hw, hd) {
    const W = hw * 2 + 0.4, z0 = -hd - 0.5, nb = Math.round((hw * 2 + 0.2) / 1.72), bw = (hw * 2 + 0.2) / nb; // 緣側（木頭走廊）→ 紙門 → 瓦屋頂
    for (let i = 0; i < Math.round(W / 0.62); i++) nk.add('matte', new T.BoxGeometry(0.595, 0.12, 1.42), mx(-W / 2 + (i + 0.5) * (W / Math.round(W / 0.62)), 0.36, z0 - 0.7), i % 2 ? '#a06a48' : '#925f41'); k.add('matte', G.box(W, 0.14, 0.12, 0.03, 1), mx(0, 0.24, z0 - 0.02), DARKWOOD).add('matte', G.box(W, 0.3, 0.1, 0.02, 1), mx(0, 0.12, z0 - 0.4), INK);
    for (let i = 0; i <= nb; i++) { const x = -hw - 0.1 + i * bw; k.add('matte', new T.BoxGeometry(0.17, 2.0, 0.17), mx(x, 1.3, -hd - 1.82), DARKWOOD); if (i % 2 === 0) k.add('matte', G.box(0.14, 2.0, 0.14, 0.03, 1), mx(x, 1.3, z0 - 0.12), WOOD).add('matte', G.box(0.24, 0.2, 0.24, 0.04, 1), mx(x, 0.1, z0 - 0.12), STONE); }
    k.add('matte', G.box(W, 0.2, 0.2, 0.04, 1), mx(0, 2.2, -hd - 1.82), DARKWOOD).add('matte', G.box(W + 0.3, 0.13, 0.16, 0.04, 1), mx(0, 2.24, z0 - 0.12), WOOD).add('matte', G.box(1.4, 0.2, 0.55, 0.08, 1), mx(-hw * 0.3, 0.12, z0 + 0.3), '#9b9fba'); // 沓脫石
    const zr = -hd - 2.55, yr = 2.82, ze = z0 + 0.18, ye = 2.16, len = Math.hypot(zr - ze, yr - ye), an = Math.atan2(yr - ye, ze - zr), RW = W + 1.1, nt = Math.round(RW / 0.44), rw = RW / nt; // 瓦：一條一條的圓筒瓦，簷口一排圓瓦當
    k.add('matte', G.box(RW, 0.14, len, 0.04, 1), mx(0, (yr + ye) / 2, (zr + ze) / 2, an), '#39426f'); for (let i = 0; i <= nt; i++) { const x = -RW / 2 + i * rw; nk.add('matte', G.cyl(0.115, 0.115, len, 8, true), mx(x, (yr + ye) / 2 + 0.09, (zr + ze) / 2, an + PI / 2), i % 2 ? '#5a66a0' : '#525d95').add('matte', G.cyl(0.14, 0.14, 0.07, 12), mx(x, ye + 0.08, ze + 0.02, an + PI / 2), '#7d89c0'); }
    for (let j = 1; j < 5; j++) { const u = j / 5; nk.add('matte', new T.BoxGeometry(RW, 0.05, 0.07), mx(0, lerp(ye, yr, u) + 0.09, lerp(ze, zr, u), an), '#454f84'); } k.add('matte', G.box(RW + 0.1, 0.3, 0.34, 0.1, 1), mx(0, yr + 0.18, zr), '#454f84').add('matte', G.cyl(0.13, 0.13, RW + 0.2, 12), mx(0, yr + 0.38, zr, 0, 0, PI / 2), '#6a76ae'); for (const s of [-1, 1]) k.add('matte', G.ball(0.3, 16, 12), mx(s * (RW / 2 + 0.02), yr + 0.34, zr, 0, 0, 0, 0.55, 1.15, 1), '#7d89c0');
  }
  fence(k, nk, hw, hd) { // 竹籬：東西兩側一根一根的竹子（建仁寺垣），靠鏡頭的南邊只有低低的兩根橫竹
    const X = hw + 0.36, n = Math.round((hd * 2 + 0.5) / 0.235); for (const s of [-1, 1]) { k.add('matte', new T.BoxGeometry(0.08, 0.9, hd * 1.55), mx(s * X, 0.45, -hd * 0.24), BAMBOO); /* 藏在竹子裡面的薄板：替整排竹子投影子 */ for (let i = 0; i <= n; i++) { const z = lerp(-hd - 0.25, hd + 0.3, i / n), h = (i > n * 0.75 ? 0.62 : 0.98) + ((i * 7) % 3) * 0.02; nk.add('gloss', G.cyl(0.092, 0.1, h, 8, true), mx(s * X, h / 2, z), i % 2 ? BAMBOO : '#97a45c'); nk.add('gloss', G.cyl(0.1, 0.1, 0.035, 8, true), mx(s * X, h * 0.62, z), '#c9d08c').add('gloss', G.cyl(0.075, 0.092, 0.03, 8), mx(s * X, h + 0.012, z), '#d7dc9f'); }
      const L1 = hd * 1.5; for (const y of [0.3, 0.72]) k.add('gloss', G.cap(0.055, L1, 4, 8), mx(s * (X - 0.12), y, -hd - 0.2 + L1 / 2, PI / 2), '#c2b06a'); k.add('gloss', G.cap(0.055, hd * 0.5, 4, 8), mx(s * (X - 0.12), 0.3, hd * 0.78, PI / 2), '#c2b06a'); for (let i = 0; i < 6; i++) k.add('matte', G.ball(0.07, 9, 7), mx(s * (X - 0.17), i % 2 ? 0.72 : 0.3, lerp(-hd + 0.2, hd * 0.45, i / 5)), INK); } // 棕櫚繩打的結
    const m = Math.round((hw * 2) / 1.5); for (let i = 0; i <= m; i++) { const x = lerp(-hw - 0.1, hw + 0.1, i / m); k.add('gloss', G.cap(0.065, 0.24, 4, 9), mx(x, 0.15, hd + 0.42), '#97a45c').add('matte', G.ball(0.075, 9, 7), mx(x, 0.24, hd + 0.46), INK); } for (const y of [0.13, 0.25]) k.add('gloss', G.cap(0.042, hw * 2 + 0.2, 4, 8), mx(0, y, hd + 0.42, 0, 0, PI / 2), BAMBOO);
  }
  garden(k, nk, hw, hd, R) { // 角落：松樹、竹子、石頭
    const pine = (x, z, s, f) => nk.at(mx(x, 0, z, 0, f, 0, s), q => { q.add('matte', tube([[0, 0, 0], [0.12, 0.7, 0], [-0.22, 1.3, 0.05], [0.18, 1.95, 0], [0.05, 2.4, 0]], 0.15, 16), null, '#7a5044'); for (const [px, py, pz, r] of [[-0.75, 1.42, 0.15, 0.62], [0.78, 1.9, 0, 0.66], [-0.3, 2.25, -0.2, 0.55], [0.12, 2.72, 0, 0.6], [0.55, 1.15, 0.3, 0.42]]) q.add('matte', G.puff(r, 2, 0.12, px * 9 + 3), mx(px, py, pz, 0, 0, 0, 1.2, 0.46, 1), '#2f7d63', { top: '#62b387' }); q.add('matte', tube([[-0.18, 1.25, 0], [-0.75, 1.35, 0.12]], 0.06, 6), null, '#7a5044').add('matte', tube([[0.1, 1.75, 0], [0.75, 1.8, 0]], 0.06, 6), null, '#7a5044'); });
    pine(-hw - 1.5, -hd + 0.2, 1.05, 0.3); pine(hw + 1.55, -hd + 0.6, 0.95, 2.6);
    for (const s of [-1, 1]) { for (let i = 0; i < 6; i++) { const x = s * (hw + 1.0 + R() * 1.7), z = -hd - 1.6 - R() * 1.6, h = 3.1 + R() * 1.1, l = (R() - 0.5) * 0.18; for (let j = 0; j < 4; j++) nk.add('gloss', G.cyl(0.085, 0.09, h / 4 - 0.03, 7), mx(x + l * j, (j + 0.5) * h / 4, z, 0, 0, -l * 0.8), j % 2 ? '#7fae62' : '#6c9c58'); for (let j = 0; j < 5; j++) nk.add('matte', G.ball(1, 7, 4), mx(x + l * 3 + (R() - 0.5) * 1.1, h * (0.62 + R() * 0.4), z + (R() - 0.5) * 0.7, 0.3, R() * TAU, 0.4 - R() * 0.8, 0.42, 0.05, 0.13), R() < 0.5 ? '#5fa56b' : '#86c07a'); }
      for (const [dx, z, r] of [[1.05, hd - 1.2, 0.36], [1.5, hd - 0.7, 0.26], [1.1, -1.2, 0.3]]) nk.add('matte', G.puff(r, 1, 0.14, dx * 7 + r), mx(s * (hw + dx), r * 0.4, z, 0, r * 9, 0, 1.2, 0.8, 1), '#8f94b4').add('matte', G.puff(r * 0.8, 1, 0.12, r * 5), mx(s * (hw + dx + 0.45), r * 0.3, z + 0.2, 0, 0, 0, 1.1, 0.6, 1), '#5c9468', { top: '#86b46a' }); }
  }
  // cover 0～1：月亮被遮住多少；gold 0～1：巻物出來的時候中間的石頭發金光
  update(dt, t, cover, gold) { this.k = damp(this.k, cover, 9, dt); this.sc = damp(this.sc, gold, 5, dt); const k = this.k; uF.uCl.value.set(k, lerp(-this.hw - 3, this.hw + 4, k)); uF.uSc.value = this.sc * (0.8 + 0.2 * Math.sin(t * 5)); this.cl.forEach((g, i) => { const { x, s } = g.userData; g.position.x = x + s * lerp(2.35, 0.42, k) + Math.sin(t * 0.4 + i * 2) * 0.14; g.position.y = lerp(3.5, 3.85, k) + Math.sin(t * 0.7 + i) * 0.05 + (i ? 0.1 : -0.12); g.scale.setScalar(0.8 + k * 0.55); }); moonGlow().uniforms.uK.value = 1 - k * 0.8; moonMat().uniforms.uK.value = 1 - k * 0.35; }
  dispose() { this.g.parent?.remove(this.g); free(this.g); }
}

// ═════════ 全部一起 ═════════
const NONE = [];
export class Scene {
  constructor({ hw = 8.5, hd = 5.4, lamps = [], stage = null, fx = null, sparks = null, max = 32 } = {}) {
    this.g = new T.Group(); this.stage = stage; this.fx = fx; this.sparks = sparks; this.court = new Court({ hw, hd, lamps }); this.dolls = new Dolls(max); this.smoke = new Smoke(); this.logs = new Logs(max); this.arcs = new Arcs(); this.scroll = new Scroll(); this.beams = new Beams(); this.g.add(this.beams.g, this.court.g, this.dolls.g, this.smoke.g, this.logs.g, this.arcs.g, this.scroll.g); this.coins = new Coins(this.g, 40); this.L = []; this.dark = 0;
  }
  leaves(x, z) { this.fx?.confetti(x, 0.9, z, 9, 0.7, { d: 0.7, up: 3, c: ['#7cc95a', '#3fa35a', '#b9d46a', '#5fa56b'] }); } // 木頭出現的時候葉子飄一下
  // g：模擬的 st.g；top：拿巻物的人頭頂多高（變回毛孩的時候不一樣高）
  update(dt, t, g, top = 1.62, beams = NONE) { // beams：對答案的光柱（平常是空的）
    this.beams.update(beams);
    for (const [x, z, k, N] of g.pf) this.smoke.puff(x, z, k, N); g.pf.length = 0;
    const cover = g.cloud >= 0 && g.cloud < 1.15 ? 1 : 0; this.court.update(dt, t, cover, g.scroll && g.scroll.on < 0 ? 1 : 0); this.dolls.update(dt, t, g.b); this.logs.update(dt, g.b); this.arcs.update(g.b); this.smoke.update(dt); this.scroll.update(dt, t, g.scroll, top);
    this.L.length = 0; for (const c of g.c) if (c.t >= 0) this.L.push({ x: c.x, y: 0, z: c.z, k: 1, a: back(sat(c.t * 4)) }); this.coins.draw(this.L, t);
    if (this.stage) { const dim = g.fin ? 0.75 : cover; this.dark = damp(this.dark, dim, 9, dt); this.stage.sun.intensity = this.stage.now.si * (1 - 0.42 * this.dark); this.stage.tint(dim * 0.5, [0.52, 0.56, 0.8]); } // 變暗是洗牌的掩護，不是關燈：公仔的輪廓還是看得到
  }
  dispose() { if (this.stage) { this.stage.sun.intensity = this.stage.now.si; this.stage.tint(0); } for (const o of [this.court, this.dolls, this.smoke, this.logs, this.arcs, this.scroll, this.beams, this.coins]) o.dispose(); this.g.parent?.remove(this.g); }
}
// 第一次選到這個設施時先把材質編好，進場才不會卡
export function warm(stage) {
  const s = new Scene({ lamps: [[2, 2, 0.5]] }), b = { x: 0, z: 0, vx: 0, vz: 0, yaw: 0, dir: 0, sd: 0.3, sw: 0.1, form: 'nin' }; s.update(0.016, 1, { b: [b, { ...b, form: 'log' }], c: [{ x: 0, z: 0, t: 1 }], pf: [[0, 0, 1]], scroll: { x: 0, z: 0, on: -1 }, cloud: -1 }, 1.6, [{ x: 0, z: 0, t: 1, c: '#ffffff' }]); s.smoke.m.visible = true;
  const rt = stage.r.getRenderTarget(); stage.scene.add(s.g); stage.r.setRenderTarget(stage.pipe.main || null); stage.r.compile(stage.scene, stage.dir.cam); stage.r.setRenderTarget(rt); s.dispose();
}
