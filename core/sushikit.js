// 迴轉壽司（回転寿司）的美術模組：壽司攤（地板、輸送帶、櫃台、暖簾燈籠）、盤子和八種壽司、點單泡泡、頭上的盤子塔、章魚大將。
// 規則檔（games/sushi.js）不能直接 import 這個檔，一律從 view(V) 的 V.SU 拿。
// 做法（跟 fruitkit、course 同一套）：
// ・零件自帶「金屬、粗糙、自發光、圖案編號」（aP），一樣東西不管幾種花紋都一次畫完；條紋、木紋、海苔都在著色器裡畫。
// ・盤子和壽司全部是 InstancedMesh：帶子上的、飛在空中的、師傅手上的、疊在頭上的，都是同一批（每格呼叫 Plates.draw）。
// ・壽司做得比真的大很多，而且永遠朝鏡頭擺同一個方向——玩家要在一圈轉動的盤子裡一眼找到自己點的那一種。
import { T, SHARED } from './stage.js';
import { toy, G, mx, NOISE } from './geo.js';
import { icon } from './icons.js';
import { TAU, sat, lerp, smooth, back, damp, rng32 } from './util.js';

const PI = Math.PI, NONE = {}, C1 = new T.Color(), C2 = new T.Color(), V1 = new T.Vector3(), O = new T.Object3D(), Q0 = new T.Quaternion();
const CREAM = '#fff3dc', NORI = '#26304d', RICE = '#fffaf0', NAVY = '#1c2a5e', RED = '#e8364a', WOOD = '#d9a868', DARK = '#8a5a3a';
// 順序跟 games/sushi.js 的 KINDS 一樣。rim：盤子邊的顏色
export const KINDS = [{ id: 'tuna', rim: '#ff4d5e' }, { id: 'salmon', rim: '#ff7a1a' }, { id: 'egg', rim: '#ffcf33' }, { id: 'shrimp', rim: '#ff8fb4' }, { id: 'roe', rim: '#4cb8ff' }, { id: 'roll', rim: '#57cc5a' }, { id: 'wasabi', rim: '#a26bff' }, { id: 'toro', rim: '#ffb400' }];
const lin = hex => { C1.set(hex); return `vec3(${C1.r.toFixed(4)}, ${C1.g.toFixed(4)}, ${C1.b.toFixed(4)})`; };
const bag = new Map(), once = (k, fn) => { if (!bag.has(k)) { const v = fn(); if (v.isBufferGeometry) v.userData.shared = true; bag.set(k, v); } return bag.get(k); }; // 共用資源：第一次用到才建，之後一直留著

// ───────── 零件合併 ─────────
class Parts { // p：m 金屬、r 粗糙、e 自發光、w 圖案編號；top 往上漸層
  constructor() { this.l = []; }
  add(geo, m, c, p = NONE) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone(); for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); g.computeBoundingBox(); const y0 = g.boundingBox.min.y, h = g.boundingBox.max.y - y0 || 1, q = g.attributes.position, n = q.count, a = new Float32Array(n * 3), b = new Float32Array(n * 4); C1.set(c); C2.set(p.top || c);
    for (let i = 0; i < n; i++) { const t = (q.getY(i) - y0) / h; a[i * 3] = lerp(C1.r, C2.r, t); a[i * 3 + 1] = lerp(C1.g, C2.g, t); a[i * 3 + 2] = lerp(C1.b, C2.b, t); b[i * 4] = p.m ?? 0; b[i * 4 + 1] = p.r ?? 0.35; b[i * 4 + 2] = p.e ?? 0.05; b[i * 4 + 3] = p.w ?? 0; }
    g.setAttribute('color', new T.BufferAttribute(a, 3)); g.setAttribute('aP', new T.BufferAttribute(b, 4)); if (m) g.applyMatrix4(m); this.l.push(g); return this;
  }
  done() { const g = T.mergeGeometries(this.l, false); g.computeBoundingSphere(); for (const x of this.l) x.dispose(); return g; }
}
function surf(nu, nv, fn) { // 參數曲面，u 方向首尾相接；法線朝外的條件：u 逆時針、v 往上
  const p = [], id = []; for (let j = 0; j <= nv; j++) for (let i = 0; i < nu; i++) { fn(i / nu, j / nv, V1); p.push(V1.x, V1.y, V1.z); } for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * nu + i, b = j * nu + ((i + 1) % nu); id.push(a, a + nu, b, b, a + nu, b + nu); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setIndex(id); g.computeVertexNormals(); return g;
}
const pw = (v, e) => Math.sign(v) * Math.abs(v) ** e;
// 圓角塊：介於橢圓球和方塊之間（e 越小越方），fn 可以再彎它
const lump = (rx, ry, rz, e = 0.55, fn = null, nu = 24, nv = 12) => surf(nu, nv, (u, v, o) => { const a = -u * TAU, f = (v - 0.5) * PI, c = Math.cos(f) ** (e * 1.1); o.set(rx * c * pw(Math.cos(a), e), ry * pw(Math.sin(f), e), rz * c * -pw(Math.sin(a), e)); fn?.(o); });
const starG = (R, h) => { const s = new T.Shape(); for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU, r = i % 2 ? R * 0.55 : R; s[i ? 'lineTo' : 'moveTo'](Math.sin(a) * r, Math.cos(a) * r); } s.closePath(); return new T.ExtrudeGeometry(s, { depth: h, bevelEnabled: true, bevelThickness: h * 0.6, bevelSize: R * 0.12, bevelSegments: 2, steps: 1 }); };

// ───────── 材質 ─────────
const HEAD = 'varying vec4 vP; varying vec3 vO; float stp(float s){ float px = fwidth(s) * .75 + .015; return smoothstep(-px, px, s); }';
// 圖案：1 鮪魚淡紋、2 鮭魚白條、3 蝦條紋、4 大腹肉油花、5 小黃瓜卷的切面、6 木紋、7 漁網海波（桶子上的布）、8 暖簾、9 燈籠
const PAT = `float pw = floor(vP.w + .5);
  if (pw == 1.) { float s = sin(vO.x * 22. + vO.z * 13.); diffuseColor.rgb = mix(diffuseColor.rgb, ${lin('#ff9aa4')}, stp(s - .84) * .8); }
  else if (pw == 2.) { float s = sin(vO.x * 19. + vO.z * 13. + .5); diffuseColor.rgb = mix(diffuseColor.rgb, ${lin('#fff1dc')}, stp(s - .40)); }
  else if (pw == 3.) { float s = sin(vO.x * 34. + vO.z * vO.z * 16. + .6); diffuseColor.rgb = mix(diffuseColor.rgb, ${lin('#ffb3b0')}, stp(s - .45)); }
  else if (pw == 4.) { float s = sin(vO.x * 17. - vO.z * 11. + sin(vO.z * 16. + vO.x * 6.) * .9); diffuseColor.rgb = mix(diffuseColor.rgb, ${lin('#fff6d2')}, stp(s - .55) * .9); }
  else if (pw == 6.) { float g = sin(vO.z * 16. + sin(vO.x * 1.7) * 1.6) * .5 + sin(vO.z * 41. + vO.x) * .25; diffuseColor.rgb *= .94 + .07 * g; }`;
const FIN = 'roughnessFactor = vP.y; metalnessFactor = vP.x; totalEmissiveRadiance += diffuseColor.rgb * vP.z;';
const solid = (key, o = {}) => toy({ rim: 1.1, ...o, key: 'su-' + key, vsHead: 'attribute vec4 aP; varying vec4 vP; varying vec3 vO;' + (o.vsHead || ''), vs: 'vP = aP; vO = position;' + (o.vs || ''), fsHead: HEAD + (o.fsHead || ''), fs: PAT + (o.fs || ''), fsN: FIN + (o.fsN || '') });
const base = () => once('m', () => solid('base'));
const hard = (geo, mat = base()) => { const e = new T.Mesh(geo, mat); e.castShadow = e.receiveShadow = true; return e; };

// ───────── 八種壽司（原點＝盤子面的中心，長邊沿 X；長約 0.86）─────────
const riceG = () => lump(0.37, 0.135, 0.235, 0.6, null, 16, 8);
const droop = k => o => { o.y -= k * (o.x / 0.43) ** 2 * 0.1 + 0.25 * o.z * o.z; }; // 魚片兩端垂下來一點
const nigiri = (color, w, ex = NONE) => new Parts().add(riceG(), mx(0, 0.135, 0), RICE, { r: 0.7, e: 0.12 }).add(lump(0.44, 0.09, 0.28, 0.6, droop(1.1), 24, 10), mx(0, 0.31, 0), color, { r: 0.2, e: 0.16, w, ...ex });
const FOOD = {
  tuna: () => nigiri('#f0344c', 1).done(),
  salmon: () => nigiri('#ff6f0f', 2).done(),
  egg: () => new Parts().add(riceG(), mx(0, 0.135, 0), RICE, { r: 0.7, e: 0.12 }).add(G.box(0.84, 0.2, 0.54, 0.075, 3), mx(0, 0.35, 0), '#ffd42e', { r: 0.42, e: 0.18 }).add(G.box(0.2, 0.44, 0.59, 0.06, 2), mx(0, 0.245, 0), NORI, { r: 0.5, e: 0.04 }).done(),
  shrimp: () => { const p = nigiri('#fffaf5', 3, { e: 0.2 }); for (const q of [-1, 1]) p.add(lump(0.25, 0.07, 0.15, 0.8, null, 18, 8), mx(0.53, 0.37, q * 0.14, 0, -q * 0.55, 0.5), '#ff2a2a', { r: 0.22, e: 0.24 }); p.add(G.ball(0.12, 14, 10), mx(0.37, 0.29, 0), '#ff4030', { r: 0.22, e: 0.22 }); return p.done(); }, // 白身體、淡粉細紋、大紅尾巴：跟橘底粗白紋的鮭魚分開
  roe: () => { // 軍艦卷：海苔杯＋一堆橘色珠珠
    const p = new Parts(); p.add(surf(36, 6, (u, v, o) => { const a = -u * TAU, k = 0.95 + 0.05 * v; o.set(0.41 * k * pw(Math.cos(a), 0.8), 0.31 * v, 0.29 * k * -pw(Math.sin(a), 0.8)); }), null, NORI, { r: 0.5, e: 0.05 }).add(lump(0.385, 0.05, 0.265, 0.8), mx(0, 0.285, 0), RICE, { r: 0.7, e: 0.1 });
    for (const [x, z, y] of [[-0.24, 0.06, 0], [-0.13, -0.13, 0], [-0.12, 0.13, 0], [0, 0, 0.09], [0.02, -0.17, 0], [0.03, 0.18, 0], [0.14, -0.09, 0.05], [0.16, 0.12, 0.02], [0.26, 0.01, 0], [-0.13, 0, 0.08], [0.1, 0.05, 0.12], [-0.05, 0.08, 0.1]]) p.add(G.ball(0.1, 12, 8), mx(x, 0.345 + y, z), '#ff6a14', { r: 0.1, e: 0.3 }).add(G.ball(0.03, 6, 5), mx(x - 0.035, 0.42 + y, z + 0.035), '#ffe0b0', { r: 0.1, e: 0.5 }); return p.done();
  },
  roll: () => { // 兩塊立起來、切面朝上斜斜對著鏡頭的細卷
    const p = new Parts(), one = (x, z, r, t) => { const m = mx(x, 0.21, z, t); p.add(new T.CylinderGeometry(r, r * 0.98, 0.36, 30), m, NORI, { r: 0.5, e: 0.05 }).add(new T.CylinderGeometry(r * 0.79, r * 0.79, 0.03, 28), m.clone().multiply(mx(0, 0.175, 0)), '#fffdf6', { r: 0.7, e: 0.2 }).add(new T.CylinderGeometry(r * 0.42, r * 0.42, 0.03, 22), m.clone().multiply(mx(0, 0.187, 0)), '#2fae44', { r: 0.4, e: 0.25 }).add(new T.CylinderGeometry(r * 0.24, r * 0.24, 0.03, 18), m.clone().multiply(mx(0, 0.193, 0)), '#aef06e', { r: 0.4, e: 0.3 }); }; one(-0.2, 0.05, 0.245, 0.28); one(0.24, -0.02, 0.22, 0.28); return p.done();
  },
  wasabi: () => { // 一坨亮綠色，長著小惡魔的角，瞇著眼睛賊笑
    const p = new Parts(); p.add(surf(30, 20, (u, v, o) => { const a = -u * TAU, t = v, r = 0.385 * Math.sqrt(Math.max(0, 1 - t ** 2.4)) * (1 - 0.5 * t ** 2.2) * (1 + 0.035 * Math.sin(a * 3 + t * 5)) * (0.82 + 0.18 * smooth(0, 0.25, t)), b = smooth(0.7, 1, t); o.set(Math.cos(a) * r + 0.1 * b * b, 0.02 + t * 0.54, -Math.sin(a) * r); }), null, '#6fdc1e', { r: 0.35, e: 0.32, top: '#c4ff52' });
    for (const q of [-1, 1]) p.add(new T.ConeGeometry(0.07, 0.2, 14), mx(q * 0.24, 0.5, -0.02, 0, 0, -q * 0.55), '#8a4ff0', { r: 0.3, e: 0.3 });
    for (const q of [-1, 1]) p.add(G.ball(0.075, 14, 10), mx(q * 0.115, 0.27, 0.255, -0.35, 0, 0, 1, 0.8, 0.5), '#fffdf0', { r: 0.2, e: 0.4 }).add(G.ball(0.036, 10, 8), mx(q * 0.1, 0.262, 0.295, -0.35, 0, 0, 1, 1, 0.5), '#2a1a4a', { r: 0.2 }).add(G.cap(0.022, 0.11, 4, 8), mx(q * 0.115, 0.345, 0.255, -0.3, 0, PI / 2 + q * 0.5), '#2a5a1a', { r: 0.4 }); p.add(G.tor(0.09, 0.02, 8, 16, PI * 0.8), mx(0.01, 0.2, 0.325, -0.3, 0, PI * 1.1), '#2a5a1a', { r: 0.4 }); return p.done();
  },
  toro: () => nigiri('#ffc926', 4, { e: 0.34, r: 0.18 }).add(starG(0.1, 0.035), mx(0, 0.42, 0.02, -PI / 2 + 0.55), '#fff6c8', { r: 0.2, e: 0.7 }).done(),
};
const PR = 0.47, PH = 0.085; // 盤子的半徑和厚度
const dishG = lo => once('dish' + lo, () => { // aW：1＝盤子邊（上色）、0＝奶油色的盤面
  const g = new T.LatheGeometry((lo ? [[0.24, 0], [PR, 0.075], [PR - 0.03, 0.095], [PR - 0.13, 0.055], [0.001, 0.05]] : [[0.24, 0.0], [0.26, 0.012], [PR - 0.02, 0.06], [PR, 0.078], [PR - 0.012, 0.095], [PR - 0.045, 0.092], [PR - 0.12, 0.062], [PR - 0.13, 0.055], [0.001, 0.05]]).map(p => new T.Vector2(...p)), lo ? 20 : 30), p = g.attributes.position, w = new Float32Array(p.count); for (let i = 0; i < p.count; i++) w[i] = Math.hypot(p.getX(i), p.getZ(i)) > PR - 0.125 || p.getY(i) < 0.045 ? 1 : 0; g.setAttribute('aW', new T.BufferAttribute(w, 1)); g.deleteAttribute('uv'); return g;
});
// 每格呼叫 begin() → add() / dish() → end()。food：第幾種（−1＝空盤）；rot 給傾斜
export class Plates {
  constructor(max = 48, dishes = 60, stacked = 64) {
    this.g = new T.Group(); const mk = (geo, mat, n) => { const m = new T.InstancedMesh(geo, mat, n); m.instanceMatrix.setUsage(T.DynamicDrawUsage); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.count = 0; m.userData.max = n; this.g.add(m); return m; };
    this.food = KINDS.map(k => mk(once('food-' + k.id, FOOD[k.id]), base(), max));
    const dm = once('dishM', () => toy({ key: 'su-dish', vertexColors: false, color: '#ffffff', roughness: 0.22, rim: 1.2, vsHead: 'attribute float aW; varying float vW1;', vs: 'vW1 = aW;', fsHead: 'varying float vW1;', fs: `vec3 rimC = diffuseColor.rgb; diffuseColor.rgb = mix(${lin('#fff6e6')}, rimC, step(.5, vW1));`, fsN: 'totalEmissiveRadiance += diffuseColor.rgb * mix(.08, .16, vW1);' })); [this.dm, this.sm] = [[0, dishes], [1, stacked]].map(([lo, n]) => { const m = mk(dishG(lo), dm, n); m.instanceColor = new T.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3); return m; }); /* dm 帶子上的、sm 疊在頭上的（面數少很多） */ this.all = [...this.food, this.dm, this.sm]; this.col = KINDS.map(k => new T.Color(k.rim)); this.gold = new T.Color('#ffb400');
  }
  begin() { for (const m of this.all) m.count = 0; }
  put(m, x, y, z, rx, ry, rz, sx, sy) { if (m.count >= m.userData.max) return -1; O.position.set(x, y, z); O.rotation.set(rx, ry, rz); O.scale.set(sx, sy, sx); O.updateMatrix(); m.setMatrixAt(m.count, O.matrix); return m.count++; }
  dish(k, x, y, z, rx = 0, rz = 0, s = 1, sy = s, gold = false, m = this.dm) { const i = this.put(m, x, y, z, rx, 0, rz, s, sy); if (i >= 0) m.setColorAt(i, gold ? this.gold : this.col[k]); }
  add(k, x, y, z, s = 1, o = NONE) { const sq = o.sq || 0, f = s * (o.fs ?? 1), rx = o.rx || 0, rz = o.rz || 0; if (!o.bare) this.dish(k, x, y, z, rx, rz, s); this.put(this.food[k], x, y + (o.bare ? 0 : 0.052 * s), z, rx, o.ry ?? 0.22, rz, f * (1 + sq * 0.5), f * (1 - sq)); } // sq：落地時壓扁多少；bare：沒有盤子（師傅手上的）；fs：壽司另外縮放（被吃掉）
  end() { for (const m of this.all) { m.visible = m.count > 0; if (m.count) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; } } }
  dispose() { this.g.parent?.remove(this.g); for (const m of this.all) m.dispose(); }
}

// ───────── 操場形的一圈 ─────────
// 沿著中心線掃一個斷面。prof：[離中軸多遠, 高度]；回傳的 uv.x 是弧長、uv.y 是斷面第幾段
function ringG(L, R, prof, n = 40) {
  const A = PI * R, path = [], arc = (cx, a0) => { for (let i = 0; i <= n; i++) { const a = a0 + (i / n) * PI; path.push([cx, Math.sin(a), -Math.cos(a), a]); } }; arc(L, 0); arc(-L, PI); path.push(path[0]);
  const pos = [], uv = [], id = [], m = prof.length; let s = 2 * L; path.forEach((p, i) => { if (i) s += i === n + 1 || i === path.length - 1 ? 2 * L : A / n; prof.forEach(([d, y], j) => { pos.push(p[0] + p[1] * d, y, p[2] * d); uv.push(s, j / (m - 1)); }); });
  for (let i = 0; i < path.length - 1; i++) for (let j = 0; j < m - 1; j++) { const a = i * m + j, b = a + m; id.push(a, a + 1, b, b, a + 1, b + 1); } let g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(id); g = g.toNonIndexed(); g.computeVertexNormals(); return g;
}
export const BELT_Y = 0.42; // 帶面的高度
export class Stall {
  constructor({ hw, hd, L, R = 2.2, belt = 0.5 }) {
    this.g = new T.Group(); this.u = { uOff: { value: 0 }, uFin: { value: 0 } }; const p = new Parts(), Y = BELT_Y, S = [-1, 1], sm = g => T.mergeVertices((g.deleteAttribute('uv'), g.deleteAttribute('normal'), g), 1e-4), ring = (prof, c, o) => { const g = sm(ringG(L, R, prof)); g.computeVertexNormals(); p.add(g, null, c, o); };
    // 地板：淺色木地板，四周一圈木框；gL 是攤子的燈照在輸送帶四周的暖光
    this.floor = new T.Mesh(new T.PlaneGeometry(hw * 2 + 1.1, hd * 2 + 1.1).rotateX(-PI / 2), toy({ key: 'su-floor', vertexColors: false, color: '#ffffff', roughness: 0.62, rim: 0.2, world: true, u: { uH: { value: new T.Vector4(hw, hd, L, R + belt) } }, fsHead: 'uniform vec4 uH; float gL;', fs: `{ vec2 p = vW.xz; float w = .62, id = floor(p.y / w), fy = fract(p.y / w), sx = p.x / 3.4 + h21(vec2(id, 3.)) * 5., fx = fract(sx), h = h21(vec2(id, floor(sx))); float gr = vn(vec2(p.x * 1.1 + h * 40., p.y * 9.)); vec3 c = mix(vec3(.83, .66, .43), vec3(.95, .80, .57), h * .6 + gr * .4);
      float ay = fwidth(p.y) / w, ax = fwidth(p.x) / 3.4; c *= mix(.74, 1., smoothstep(0., .03 + ay, min(fy, 1. - fy)) * smoothstep(0., .005 + ax, min(fx, 1. - fx)));
      float D = length(p - vec2(clamp(p.x, -uH.z, uH.z), 0.)) - uH.w, px = fwidth(D); float mt = smoothstep(px, -px, abs(D - .78) - .74); vec2 q = p * 1.0; vec3 mat = mix(vec3(.17, .36, .66), vec3(.23, .44, .75), step(.5, fract((p.x + p.y) * .9))); /* 帶子外圍一圈藍色斜紋地墊：毛孩走的地方 */ c = mix(c, mat, mt); c = mix(c, vec3(.90, .84, .70), smoothstep(px, -px, abs(D - 1.52) - .055)); c *= mix(.62, 1., smoothstep(.0, .45, D));
      vec2 e = abs(p) - uH.xy; float d = max(e.x, e.y); px = fwidth(d); c = mix(c, vec3(.50, .27, .15), smoothstep(-px, px, d + .02)); diffuseColor.rgb = c; gL = exp(-max(D, 0.) * max(D, 0.) * .16); }`, fsN: 'totalEmissiveRadiance += diffuseColor.rgb * (.10 + vec3(.62, .44, .20) * gL);' })); this.floor.receiveShadow = true; this.floor.position.y = 0.004;
    // 輸送帶的身體：深紅漆木箱＋奶油色圓唇；內側是師傅的木頭櫃台
    const o = R + belt, i = R - belt; ring([[o + 0.1, 0], [o + 0.1, 0.1], [o + 0.05, 0.13], [o + 0.05, Y - 0.1], [o + 0.12, Y - 0.05], [o + 0.13, Y + 0.02], [o + 0.09, Y + 0.075], [o + 0.02, Y + 0.07], [o, Y]], '#b5303f', { r: 0.3, e: 0.08 }); ring([[o + 0.135, Y - 0.03], [o + 0.14, Y + 0.02], [o + 0.095, Y + 0.085], [o + 0.015, Y + 0.08], [o - 0.005, Y]], CREAM, { r: 0.3, e: 0.12 });
    ring([[i + 0.005, Y], [i - 0.015, Y + 0.08], [i - 0.095, Y + 0.085], [i - 0.12, Y + 0.02]], CREAM, { r: 0.3, e: 0.12 }); ring([[i - 0.08, Y + 0.05], [i - 0.12, Y + 0.12], [i - 0.6, Y + 0.12], [i - 0.66, Y + 0.08], [i - 0.68, 0]], WOOD, { r: 0.5, e: 0.08, w: 6 }); // 櫃台
    { const f = new T.Shape(), d = i - 0.6; f.moveTo(-L, -d); f.lineTo(L, -d); f.absarc(L, 0, d, -PI / 2, PI / 2, false); f.lineTo(-L, d); f.absarc(-L, 0, d, PI / 2, PI * 1.5, false); p.add(new T.ShapeGeometry(f, 20).rotateX(-PI / 2), mx(0, 0.02, 0), '#cf9c66', { r: 0.7, e: 0.16, w: 6 }); }
    for (let k = 0, n = Math.round((4 * L + TAU * o) / 0.95); k < n; k++) { const P = 4 * L + TAU * o, s = (k / n) * P, q = track(L, o, s); p.add(new T.SphereGeometry(0.075, 12, 8), mx(q[0] + q[2] * 0.055, Y * 0.52, q[1] + q[3] * 0.055, 0, 0, 0, 1, 1, 1), '#ffd98a', { r: 0.25, e: 0.35 }); } // 箱子側面一排圓釘
    // 櫃台上的東西（矮的，不擋後面的帶子）：飯桶、魚盤、茶杯
    const tub = (x, z, s) => { for (let k = 0; k < 2; k++) p.add(new T.CylinderGeometry(0.4 * s, 0.37 * s, 0.17 * s, 26), mx(x, 0.62 + k * 0.12 * s, z), k ? '#e9bf82' : '#dcae6e', { r: 0.6, w: 6 }); p.add(G.tor(0.395 * s, 0.03, 8, 26), mx(x, 0.66, z, PI / 2), '#c9883a', { r: 0.4 }).add(lump(0.34 * s, 0.14 * s, 0.34 * s, 0.9), mx(x, 0.62 + 0.2 * s, z), RICE, { r: 0.7, e: 0.12 }); };
    for (const [x, w] of [[-1.75, 0.92], [1.95, 1.5]]) p.add(G.box(w, 0.5, 1.1, 0.06, 2), mx(x, 0.27, -0.05), '#e0ad70', { r: 0.6, w: 6, e: 0.08 }); /* 師傅兩邊的小工作檯 */ tub(-1.75, -0.15, 1); for (const [x, z, c] of [[1.55, -0.35, '#f0344c'], [1.75, 0.25, '#ff8a2b'], [2.35, -0.1, '#ffd42e']]) { p.add(G.box(0.56, 0.08, 0.46, 0.035, 1), mx(x, 0.55, z), DARK, { r: 0.5 }); for (let k = 0; k < 3; k++) p.add(lump(0.075, 0.05, 0.18, 0.7, null, 12, 6), mx(x - 0.16 + k * 0.16, 0.62, z, 0, 0.2), c, { r: 0.25, e: 0.1 }); }
    for (const q of S) for (let k = 0; k < 3; k++) { const a = (k - 1) * 0.3, x = q * (L + 1.36 * Math.cos(a)), z = 1.36 * Math.sin(a); p.add(new T.CylinderGeometry(0.12, 0.1, 0.24, 16), mx(x, 0.64, z), ['#5fae8c', CREAM, '#5b7fc7'][k], { r: 0.3 }).add(new T.CylinderGeometry(0.1, 0.1, 0.02, 16), mx(x, 0.755, z), '#9bbf4a', { r: 0.2 }); } // 茶杯
    // 吧台裡面（圈圈中間的地上）：大飯桶、醬油瓶、捲簾、疊好的盤子。高度壓在 0.95 以下、靠北放，才不會擋到後面的帶子
    const cask = (x, z, k) => { p.add(new T.CylinderGeometry(0.44 * k, 0.38 * k, 0.62 * k, 26), mx(x, 0.31 * k, z), '#e6b878', { r: 0.6, w: 6, e: 0.08 }).add(lump(0.39 * k, 0.17 * k, 0.39 * k, 0.9), mx(x, 0.66 * k, z), RICE, { r: 0.7, e: 0.14 }); for (const y of [0.14, 0.48]) p.add(G.tor((0.392 + y * 0.1) * k, 0.028, 8, 26), mx(x, y * k, z, PI / 2), '#d08a2e', { r: 0.4 }); p.add(G.box(0.1, 0.03, 0.42, 0.014, 1), mx(x + 0.12, 0.86 * k, z, 0.12, 0.7, 0), WOOD, { r: 0.5 }); };
    const soy = (x, z, c) => p.add(G.lathe([[0.001, 0], [0.14, 0], [0.155, 0.05], [0.155, 0.36], [0.09, 0.47], [0.06, 0.52], [0.06, 0.58], [0.001, 0.58]], 18), mx(x, 0.02, z), '#3a2230', { r: 0.15, e: 0.05 }).add(new T.CylinderGeometry(0.16, 0.16, 0.18, 18, 1, true), mx(x, 0.24, z), '#fff3dc', { r: 0.6, e: 0.12 }).add(new T.CylinderGeometry(0.075, 0.075, 0.1, 14), mx(x, 0.62, z), c, { r: 0.3, e: 0.12 });
    const mat = (x, z, a) => { for (let k = 0; k < 9; k++) p.add(G.cap(0.038, 0.62, 2, 6), mx(x, 0, z, 0, a).multiply(mx((k - 4) * 0.078, 0.07, 0, PI / 2)), k % 2 ? '#a9c765' : '#c3da7e', { r: 0.5, e: 0.08 }); p.add(tubeRoll(), mx(x, 0, z, 0, a).multiply(mx(0.02, 0.2, 0, PI / 2)), NORI, { r: 0.5 }); };
    const pile = (x, z) => ['#ff4d5e', '#4cb8ff', '#ffcf33', '#57cc5a', '#ff8fb4'].forEach((c, k) => p.add(new T.CylinderGeometry(0.27, 0.2, 0.07, 22), mx(x + 0.012 * (k % 2), 0.06 + k * 0.075, z), c, { r: 0.25, e: 0.1 }));
    cask(-L + 0.05, -0.3, 1); soy(-L + 0.75, -0.55, '#ff5a4f'); soy(-L + 1.08, -0.4, '#57cc5a'); pile(-L - 0.5, 0.35); mat(-L + 0.75, 0.42, 0.25); cask(L - 0.1, -0.35, 0.92); pile(L + 0.5, 0.35); soy(L + 0.55, -0.3, '#ffcf33'); mat(L - 0.35, 0.5, -0.3); if (L > 4.8) { cask(-3.1, -0.3, 0.85); pile(3.35, -0.35); soy(-3.0, 0.45, '#ffcf33'); soy(3.3, 0.4, '#57cc5a'); soy(3.65, 0.25, '#ff5a4f'); }
    // 場地邊框：矮木欄（南邊低一點），四角小行燈
    const post = (x, z, h) => p.add(G.box(0.26, h, 0.26, 0.05, 1), mx(x, h / 2, z), DARK, { r: 0.5 }), B = 0.32; for (const q of S) { p.add(G.box(hw * 2 + 0.9, 0.16, 0.2, 0.07, 2), mx(0, q < 0 ? 0.5 : 0.3, q * (hd + B)), '#a8683f', { r: 0.45, e: 0.05, w: 6 }).add(G.box(0.2, 0.16, hd * 2 + 0.6, 0.07, 2), mx(q * (hw + B), 0.42, 0), '#a8683f', { r: 0.45, e: 0.05 }); for (let x = -hw; x <= hw + 0.01; x += hw / 4) post(x, q * (hd + B), q < 0 ? 0.6 : 0.4); for (let z = -hd + hd / 2; z < hd - 0.1; z += hd / 2) post(q * (hw + B), z, 0.52); }
    const lamp = new Parts(), box = (x, z, s) => { p.add(G.box(0.5 * s, 0.1, 0.5 * s, 0.03, 1), mx(x, 0.05, z), '#5a3426', { r: 0.5 }).add(G.box(0.52 * s, 0.09, 0.52 * s, 0.03, 1), mx(x, 0.1 + 0.62 * s, z), '#5a3426', { r: 0.5 }); for (const a of S) for (const b of S) p.add(G.box(0.06, 0.62 * s, 0.06, 0.02, 1), mx(x + a * 0.2 * s, 0.08 + 0.31 * s, z + b * 0.2 * s), '#5a3426', { r: 0.5 }); lamp.add(G.box(0.38 * s, 0.56 * s, 0.38 * s, 0.04, 1), mx(x, 0.08 + 0.31 * s, z), '#ffdca0', { e: 1.1, r: 0.8 }); };
    for (const q of S) { box(q * (hw + B), hd + B, 1.05); box(q * (hw + B), -hd - B, 1.3); }
    // 北邊：攤子的門面。原木方柱、一片瓦片小屋簷，掛暖簾和燈籠（不要漆成朱紅色、不要兩層橫樑，會變成鳥居）
    const zn = -hd - B - 0.12, W = Math.min(3.7, hw * 0.42), top = 3.4, RW = W * 2 + 2.1; for (const q of S) { p.add(G.box(0.26, top, 0.26, 0.05, 2), mx(q * W, top / 2, zn), '#d9a868', { r: 0.6, e: 0.08, w: 6 }).add(G.box(0.16, 0.95, 0.14, 0.04, 1), mx(q * (W + 0.36), top - 0.4, zn, 0, 0, q * -0.75), '#c08a50', { r: 0.6 }); } p.add(G.box(RW - 0.5, 0.2, 0.24, 0.05, 2), mx(0, top - 0.02, zn), '#c08a50', { r: 0.6, e: 0.06 }).add(new T.CylinderGeometry(0.05, 0.05, W * 2, 10).rotateZ(PI / 2), mx(0, top - 0.42, zn + 0.4), WOOD);
    { const nt = Math.round(RW / 0.36), tw = RW / nt; for (const [q, len] of [[1, 0.78], [-1, 0.78]]) { const a = q * 0.52, m = mx(0, top + 0.62, zn, a); p.add(G.box(RW, 0.09, len, 0.03, 1), m.clone().multiply(mx(0, 0, q * len / 2)), '#c08a50', { r: 0.6 }); for (let k = 0; k < nt; k++) for (let e = 0; e < (q > 0 ? 3 : 1); e++) { const l = q > 0 ? len / 3 : len; p.add(new T.CylinderGeometry(tw * 0.47, tw * 0.5, l + 0.05, 8, 1, true).rotateX(q * PI / 2), m.clone().multiply(mx((k - (nt - 1) / 2) * tw, 0.05 + (2 - e) * 0.018, q * (e + 0.5) * l, 0, 0, 0, 1, 0.62, 1)), (k + e) % 2 ? '#4f79b8' : '#5b88c9', { r: 0.4, e: 0.08 }); } } p.add(G.cap(0.13, RW - 0.1, 5, 14), mx(0, top + 0.68, zn, 0, 0, PI / 2), '#3f66a4', { r: 0.4, e: 0.08 }); for (const q of S) p.add(G.ball(0.2, 18, 12), mx(q * RW / 2, top + 0.68, zn), '#3f66a4', { r: 0.4, e: 0.08 }); }
    for (const q of S) for (let k = 0; k < 2; k++) { const x = q * (W + 0.42), y = top - 0.62 - k * 0.98; lamp.add(surf(26, 14, (u, v, o) => { const a = -u * TAU, f = v * PI, r = 0.33 * Math.sin(f) ** 0.55 * (1 + 0.035 * Math.cos(v * 14 * PI)); o.set(Math.cos(a) * r, (v - 0.5) * 0.72, -Math.sin(a) * r); }), mx(x, y, zn + 0.1), k ? '#fff0c8' : '#ff5a3c', { e: k ? 0.95 : 1.25, r: 0.8 }); for (const e of S) p.add(new T.CylinderGeometry(0.15, 0.15, 0.08, 16), mx(x, y + e * 0.36, zn + 0.1), NORI, { r: 0.4 }); }
    this.body = hard(p.done()); this.lamp = new T.Mesh(lamp.done(), base());
    // 帶面：一片一片月牙形的鏈板，往前捲
    const bg = ringG(L, R, [[o, Y + 0.004], [i, Y + 0.004]], 48); this.belt = new T.Mesh(bg, toy({ key: 'su-belt', vertexColors: false, color: '#ffffff', roughness: 0.4, rim: 0.5, u: this.u, vsHead: 'varying vec2 vB;', vs: 'vB = uv;', fsHead: 'varying vec2 vB; uniform float uOff, uFin;', fs: `{ float x = (vB.y - .5) * 2., G = ${((4 * L + TAU * R) / Math.round((4 * L + TAU * R) / 0.42)).toFixed(5)}, s = vB.x - uOff - .16 * (1. - x * x), k = fract(s / G), px = fwidth(s) / G; vec3 a = mix(vec3(.155, .185, .27), vec3(.23, .27, .38), k); a = mix(a, vec3(.42, .47, .60), smoothstep(.12 + px, .04, k) * .7); a = mix(a, vec3(.07, .085, .14), smoothstep(1. - .07 - px, 1. - .03, k)); a = mix(a, mix(a, vec3(.75, .45, .06), .5), uFin * smoothstep(.2, .0, k)); diffuseColor.rgb = a * (1. - .35 * smoothstep(.8, 1., abs(x))); }`, fsN: 'totalEmissiveRadiance += diffuseColor.rgb * .12;' })); this.belt.receiveShadow = true;
    // 暖簾：四片布，上面的字是自己畫的筆劃（す・し・魚），風吹會晃
    const n = 5, cw = (W * 2 - 0.5) / n, ng = T.mergeGeometries(Array.from({ length: n }, (_, k) => { const g = new T.PlaneGeometry(cw - 0.05, 1.25, 6, 8).translate((k - (n - 1) / 2) * cw, -0.62, 0), id = new Float32Array(g.attributes.position.count).fill(k); g.setAttribute('aI', new T.BufferAttribute(id, 1)); return g; })); this.noren = new T.Mesh(ng, once('norenM', () => toy({ key: 'su-noren', vertexColors: false, color: '#ffffff', roughness: 0.8, side: T.DoubleSide, map: norenTex(), vsHead: 'attribute float aI;', vs: 'float h = clamp(-position.y / 1.25, 0., 1.); transformed.z += h * h * (.10 + .12 * sin(uTime * 1.9 + aI * 1.3) + .03 * sin(uTime * 5. + position.x * 5.));', fsN: 'totalEmissiveRadiance += diffuseColor.rgb * .28;' }))); { const uv = ng.attributes.uv, ai = ng.attributes.aI; for (let k = 0; k < uv.count; k++) uv.setX(k, (ai.getX(k) + uv.getX(k)) / n); } this.noren.position.set(0, top - 0.42, zn + 0.42); this.noren.castShadow = true;
    this.g.add(this.floor, this.body, this.lamp, this.belt, this.noren); this.fin = 0;
  }
  update(dt, time, s = NONE) { this.u.uOff.value = s.off ?? this.u.uOff.value; this.fin = damp(this.fin, s.fin ? 1 : 0, 5, dt); this.u.uFin.value = this.fin; } // off：輸送帶走了多遠
  dispose() { this.g.parent?.remove(this.g); for (const e of [this.floor, this.body, this.lamp, this.belt, this.noren]) e.geometry.dispose(); this.floor.material.dispose(); this.belt.material.dispose(); }
}
const tubeRoll = () => new T.CylinderGeometry(0.11, 0.11, 0.56, 16);
function track(L, R, s) { const A = PI * R; if (s < 2 * L) return [-L + s, -R, 0, -1]; s -= 2 * L; if (s < A) { const a = s / R; return [L + Math.sin(a) * R, -Math.cos(a) * R, Math.sin(a), -Math.cos(a)]; } s -= A; if (s < 2 * L) return [L - s, R, 0, 1]; s -= 2 * L; const a = s / R; return [-L - Math.sin(a) * R, Math.cos(a) * R, -Math.sin(a), Math.cos(a)]; }
function norenTex() { // 深藍布、白色的字：波浪、す、し、魚、波浪
  return once('norenT', () => {
    const c = document.createElement('canvas'), W = 240, H = 256; c.width = W * 5; c.height = H; const q = c.getContext('2d'); q.lineCap = q.lineJoin = 'round';
    for (let k = 0; k < 5; k++) { const x = k * W; q.fillStyle = k % 2 ? '#2b4aa0' : '#c8323f'; q.fillRect(x, 0, W, H); q.fillStyle = 'rgba(255,243,220,.9)'; q.fillRect(x, H - 26, W, 10); }
    q.strokeStyle = q.fillStyle = '#fff6e2'; const S = (x, y, w, fn) => { q.save(); q.translate(x, y); q.lineWidth = w; q.beginPath(); fn(q); q.stroke(); q.restore(); };
    S(W * 1 + 120, 118, 22, g => { g.moveTo(-72, -42); g.lineTo(72, -46); g.moveTo(14, -84); g.lineTo(16, 8); g.bezierCurveTo(10, 44, -44, 34, -36, 0); g.bezierCurveTo(-28, -28, 14, -22, 16, 8); g.bezierCurveTo(20, 48, 4, 72, -26, 86); }); // す
    S(W * 3 + 120, 118, 24, g => { g.moveTo(-34, -80); g.bezierCurveTo(-38, -10, -44, 66, 6, 72); g.bezierCurveTo(40, 74, 56, 48, 64, 20); }); // し
    q.save(); q.translate(W * 2 + 118, 112); q.beginPath(); q.ellipse(-12, 0, 66, 42, 0, 0, TAU); q.fill(); q.beginPath(); q.moveTo(40, 0); q.lineTo(88, -40); q.quadraticCurveTo(74, 0, 88, 40); q.closePath(); q.fill(); q.fillStyle = '#c8323f'; q.beginPath(); q.arc(-46, -10, 9, 0, TAU); q.fill(); q.lineWidth = 8; q.strokeStyle = '#c8323f'; q.beginPath(); q.arc(-44, 0, 34, -0.8, 0.8); q.stroke(); q.restore(); // 魚
    for (const k of [0, 4]) for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) for (const r of [34, 20]) { const x = k * W + 40 + i * 80 + (j % 2 ? 40 : 0); if (x > (k + 1) * W - 20) continue; q.lineWidth = 7; q.beginPath(); q.arc(x, 90 + j * 44, r, PI, TAU); q.stroke(); }
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t;
  });
}

// ═════════ 點單泡泡、盤子上的氣氛、瞄準圈（都是一次畫完全部）═════════
const CELL = 256;
function atlas() { // 八種圖示。底色塗滿奶油色（跟泡泡同色），縮小時邊緣才不會變黑
  return once('atlas', () => {
    const c = document.createElement('canvas'); c.width = CELL * 4; c.height = CELL * 2; const q = c.getContext('2d'), t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = T.LinearMipmapLinearFilter; t.anisotropy = 4;
    KINDS.forEach((k, i) => { const x = (i % 4) * CELL, y = Math.floor(i / 4) * CELL; q.fillStyle = '#fffaf0'; q.fillRect(x, y, CELL, CELL); q.fillStyle = k.rim; q.beginPath(); q.arc(x + 128, y + 128, 80, 0, TAU); q.fill(); const im = new Image(); im.onload = () => { q.fillStyle = '#fffaf0'; q.fillRect(x, y, CELL, CELL); q.drawImage(im, x + 8, y + 8, CELL - 16, CELL - 16); t.needsUpdate = true; }; im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(icon(k.id).replace('<svg ', `<svg width="${CELL}" height="${CELL}" `)); }); return t;
  });
}
function quads(max, attrs) { const g = new T.InstancedBufferGeometry(), p = new T.PlaneGeometry(2, 2); g.index = p.index; g.setAttribute('position', p.attributes.position); const A = {}; for (const k of attrs) { A[k] = new T.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(T.DynamicDrawUsage); g.setAttribute(k, A[k]); } g.instanceCount = 0; return [g, A]; }
const DEC = { transparent: true, depthWrite: false, premultipliedAlpha: true, fog: false, toneMapped: false };
export class Bubbles { // 頭上的點單。list：[{ x, y, z, s 大小, kind, left 剩多少時間 0～1, color, dx 毛孩的頭在泡泡的左（負）右（正）多遠 }]，y 是泡泡尖角的位置。spread() 會把疊在一起的推開
  constructor(max = 8) {
    const [g, A] = quads(max, ['iP', 'iQ', 'iC']); this.A = A; this.g = new T.Mesh(g, new T.ShaderMaterial({ ...DEC, depthTest: false, uniforms: { uTime: SHARED.uTime, uMap: { value: atlas() } },
      vertexShader: 'attribute vec4 iP, iQ, iC; varying vec2 q; varying vec4 vQ, vC; void main(){ q = vec2(position.x, position.y) * 1.16; vQ = iQ; vC = iC; vec4 m = viewMatrix * vec4(iP.xyz, 1.); m.xy += vec2(q.x, q.y + 1.2) * iP.w; gl_Position = projectionMatrix * m; }',
      fragmentShader: `varying vec2 q; varying vec4 vQ, vC; uniform sampler2D uMap; uniform float uTime; float rb(vec2 p, vec2 h, float r){ vec2 k = abs(p) - h + r; return min(max(k.x, k.y), 0.) + length(max(k, 0.)) - r; }
        void main(){ float px = fwidth(q.x) + .001; float tx = clamp(vQ.z, -1., 1.) * mix(.95, .5, clamp((q.y + 1.14) / .34, 0., 1.)); float tail = max(abs(q.x - tx) - (q.y + 1.14) * .8, q.y + .8), d = min(rb(q, vec2(.92), .46), tail);
          float urg = step(vQ.y, .28) * (.5 + .5 * sin(uTime * 16.)); vec3 c = mix(vC.rgb, vec3(1., .12, .1), urg); vec3 pap = ${lin('#fffaf0')}; float in1 = smoothstep(px, -px, d + .13);
          vec2 u = clamp(q / .74, -.985, .985) * .5 + .5; float id = floor(vQ.x + .5); vec3 ic = texture2D(uMap, vec2((mod(id, 4.) + u.x) / 4., 1. - (floor(id / 4.) + 1. - u.y) / 2.)).rgb, body = mix(pap, ic, step(max(abs(q.x), abs(q.y)), .735));
          c = mix(c, body, in1); float a = smoothstep(px, -px, d); float o = smoothstep(.10 + px, .06, d); c = mix(${lin('#1b2440')}, c, a); gl_FragColor = vec4(c * .98 * o, o); }` })); this.g.frustumCulled = false; this.g.renderOrder = 30; this.max = max;
  }
  // 在畫面上會疊在一起的泡泡往左右推開。list 是所有人（連沒有泡泡、只有名牌的也算）：[{ x, y, z, w 半寬, h 高, off 上一格推了多少 }]，結果寫回 off
  spread(list, cam, dt) {
    const D = 28, n = list.length; for (const b of list) { V1.set(b.x, b.y, b.z).applyMatrix4(cam.matrixWorldInverse); b.k = D / Math.max(1, -V1.z); b.sx = V1.x * b.k; b.sy = V1.y * b.k; b.to = 0; }
    for (let it = 0; it < 10; it++) for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { const a = list[i], b = list[j], lo = Math.max(a.sy, b.sy), hi = Math.min(a.sy + a.h, b.sy + b.h); if (hi - lo < 0.12) continue; const d = b.sx + b.to - a.sx - a.to, m = a.w + b.w - Math.abs(d); if (m <= 0) continue; const q = Math.abs(b.sx - a.sx) > 0.02 ? Math.sign(b.sx - a.sx) : 1, u = ((a.w + b.w - d * q) / 2) * 0.6; a.to -= q * u; b.to += q * u; }
    for (const b of list) b.off = damp(b.off, Math.max(-2.2, Math.min(2.2, b.to)) / b.k, 11, dt);
  }
  draw(list) { const { iP, iQ, iC } = this.A, n = Math.min(this.max, list.length); for (let i = 0; i < n; i++) { const b = list[i]; iP.setXYZW(i, b.x, b.y, b.z, b.s); iQ.setXYZW(i, b.kind, b.left, (b.dx || 0) / b.s, 0); C1.set(b.color); iC.setXYZW(i, C1.r, C1.g, C1.b, 1); } this.g.geometry.instanceCount = n; this.g.visible = n > 0; for (const a of [iP, iQ, iC]) a.needsUpdate = true; }
  dispose() { this.g.parent?.remove(this.g); this.g.geometry.dispose(); this.g.material.dispose(); }
}
export class Auras { // 盤子上的氣氛。list：[{ x, y, z, k: 0 芥末的毒煙｜1 金色的閃光｜2 辣到的火（y＝頭頂）, ph }]
  constructor(max = 28) {
    const [g, A] = quads(max, ['iP']); this.A = A; this.max = max; this.g = new T.Mesh(g, new T.ShaderMaterial({ ...DEC, uniforms: { uTime: SHARED.uTime }, vertexShader: 'attribute vec4 iP; varying vec2 q; varying float k, ph; void main(){ q = position.xy; k = floor(iP.w / 10.); ph = mod(iP.w, 10.); vec4 m = viewMatrix * vec4(iP.xyz, 1.); m.xy += k < .5 ? vec2(q.x * .5, q.y * .62 + .72) : k < 1.5 ? q * .85 + vec2(0., .22) : vec2(q.x * 1.15, q.y * 1.05 + .8); m.z += .3; gl_Position = projectionMatrix * m; }',
      fragmentShader: `varying vec2 q; varying float k, ph; uniform float uTime; float gl(vec2 p){ p = abs(p); return smoothstep(.035, 0., p.x * p.y * 1.6) * smoothstep(1., .1, length(p)); }
        void main(){ if (k < .5) { float a = 0., t = uTime * .8 + ph; vec3 c = vec3(0.); for (int i = 0; i < 4; i++) { float u = fract(t * .55 + float(i) * .25), r = .16 + .26 * u; vec2 o = vec2(sin(u * 7. + float(i) * 2.4 + ph) * .34, u * 1.7 - .95); float d = length(q * vec2(.8, 1.) - o); float s = smoothstep(r, r * .45, d) * smoothstep(0., .15, u) * (1. - u) * .8; c = mix(c, mix(vec3(.45, .95, .12), vec3(.52, .25, .85), step(.5, fract(float(i) * .5))), s); a = a + s - a * s; } gl_FragColor = vec4(c * a, a * .8); }
          else if (k > 1.5) { float y = q.y * .5 + .5, t = uTime * 7. + ph, x = q.x + .16 * sin(y * 7. - t) * y + .07 * sin(y * 15. - t * 1.7); float w = .62 * sqrt(max(0., y + .02)) * pow(max(0., 1. - y), .75) * 1.75, tg = .5 + .5 * sin(q.x * 11. + sin(t) * 1.2); w *= 1. - .35 * tg * y; float d = abs(x) - w, px = fwidth(q.x) + .01; float a = smoothstep(px, -px * 2., d); vec3 c = mix(vec3(.95, .06, .01), vec3(1., .30, .01), smoothstep(-.10, -.24, d)); c = mix(c, vec3(1., .74, .10), smoothstep(-.28, -.42, d + y * .22)); gl_FragColor = vec4(c * a, a); }
          else { vec3 c = vec3(0.); for (int i = 0; i < 4; i++) { float u = fract(uTime * .8 + float(i) * .25 + ph), an = float(i) * 2.4 + ph + floor(uTime * .8 + float(i) * .25 + ph) * 1.7; vec2 o = vec2(cos(an) * .62, sin(an) * .42); c += vec3(2.4, 1.8, .6) * gl((q - o) / (.34 * sin(u * 3.14159) + .001)); } float r = length(q); c += vec3(1., .6, .08) * .30 * smoothstep(1., .2, r); gl_FragColor = vec4(c, 0.); } }` })); this.g.frustumCulled = false; this.g.renderOrder = 8;
  }
  draw(list) { const n = Math.min(this.max, list.length); for (let i = 0; i < n; i++) { const a = list[i]; this.A.iP.setXYZW(i, a.x, a.y, a.z, a.k * 10 + (a.ph % 9.9)); } this.g.geometry.instanceCount = n; this.g.visible = n > 0; this.A.iP.needsUpdate = true; }
  dispose() { this.g.parent?.remove(this.g); this.g.geometry.dispose(); this.g.material.dispose(); }
}
export class Marks { // 按下去會拿到的那一盤：盤子外圍一圈玩家色。list：[{ x, y, z, color, k }]
  constructor(max = 8) { // 不看深度：盤子被自己的毛孩擋住時，圈圈還是看得到
    const [g, A] = quads(max, ['iP', 'iC']); this.A = A; this.max = max; this.g = new T.Mesh(g, new T.ShaderMaterial({ ...DEC, depthTest: false, uniforms: { uTime: SHARED.uTime }, vertexShader: 'attribute vec4 iP, iC; varying vec2 q; varying vec4 c; void main(){ q = position.xy; c = iC; gl_Position = projectionMatrix * viewMatrix * vec4(iP.x + q.x * .74, iP.y, iP.z - q.y * .74, 1.); }',
      fragmentShader: `varying vec2 q; varying vec4 c; uniform float uTime; void main(){ float r = length(q) * .74, px = fwidth(r), R = .60 + .03 * sin(uTime * 9.); float a = smoothstep(px, -px, abs(r - R) - .075), b = smoothstep(px, -px, abs(r - R) - .045); vec3 k = mix(${lin('#fffaf0')}, c.rgb * 1.15, b); a *= c.a; gl_FragColor = vec4(k * a, a); }` })); this.g.frustumCulled = false; this.g.renderOrder = 3;
  }
  draw(list) { const n = Math.min(this.max, list.length); for (let i = 0; i < n; i++) { const a = list[i]; this.A.iP.setXYZW(i, a.x, a.y, a.z, 0); C1.set(a.color); this.A.iC.setXYZW(i, C1.r, C1.g, C1.b, a.k ?? 1); } this.g.geometry.instanceCount = n; this.g.visible = n > 0; this.A.iP.needsUpdate = this.A.iC.needsUpdate = true; }
  dispose() { this.g.parent?.remove(this.g); this.g.geometry.dispose(); this.g.material.dispose(); }
}

// ───────── 頭上的盤子塔 ─────────
export class Tower { // 一隻毛孩一座。draw 把盤子畫進 Plates；回傳塔有多高
  constructor() { this.x = this.z = this.vx = this.vz = 0; this.lx = this.lz = null; this.pop = this.h = this.n = 0; }
  kick(x, z) { this.vx += x; this.vz += z; }
  draw(P, stack, ate, hx, hy, hz, dt, time) { // ate：吃了幾盤。每滿 5 盤換 1 個金盤（最多 3 個，墊在最下面），上面疊零頭的 0～4 盤
    const h = Math.min(dt, 0.04); if (this.lx !== null && dt > 0) { this.vx -= (hx - this.lx) * 3.4; this.vz -= (hz - this.lz) * 3.4; } this.lx = hx; this.lz = hz; this.vx += (-95 * this.x - 7 * this.vx) * h; this.vz += (-95 * this.z - 7 * this.vz) * h; this.x = Math.max(-0.5, Math.min(0.5, this.x + this.vx * h)); this.z = Math.max(-0.5, Math.min(0.5, this.z + this.vz * h)); this.pop = Math.max(0, this.pop - dt * 5); // 走路、被撞都會甩
    const m = ate % 5, gold = Math.min(3, Math.floor(ate / 5)), n = gold + m, T1 = 0.075; for (let j = 0; j < n; j++) { const u = (j + 1) / 7, b = u ** 1.4 * 0.8, y = hy + j * T1 + (j === n - 1 ? 0.16 * this.pop : 0); P.dish(j < gold ? 0 : stack[Math.max(0, stack.length - m + j - gold)] ?? 0, hx + this.x * b + 0.012 * Math.sin(j * 2.3), y, hz + this.z * b, this.z * b * 1.3, -this.x * b * 1.3, 0.74, 0.74, j < gold, P.sm); } return n * T1 + (n ? 0.03 : 0);
  }
}

// ═════════ 章魚大將 ═════════
const NA = 6, HOME = [[-0.42, 0.72, 0.86], [0.42, 0.72, 0.86], [-1.25, 1.0, 0.35], [1.25, 1.0, 0.35], [-1.12, 0.85, -0.55], [1.12, 0.85, -0.55]], ROOT = [[-0.34, 0.5, 0.42], [0.34, 0.5, 0.42], [-0.52, 0.52, 0.12], [0.52, 0.52, 0.12], [-0.45, 0.5, -0.28], [0.45, 0.5, -0.28]];
export class Chef { // 原點＝地面，臉朝 +Z。toss(kind, x, z)：某隻手把壽司丟向場上的 (x, z)；hand(i, out)：手的世界座標
  constructor() {
    this.g = new T.Group(); this.head = hard(once('taco', () => { // 圓滾滾的頭：眼睛、腮紅、嘟嘟嘴、頭巾；原點在脖子
      const p = new Parts(), skin = '#ff8a78', on = (x, y, k = 1) => { const z = Math.sqrt(Math.max(0, 1 - (x / 0.74) ** 2 - ((y - 0.62) / 0.7) ** 2)) * 0.70; return [x * k, y, z * k]; };
      p.add(surf(44, 26, (u, v, o) => { const a = -u * TAU, f = (v - 0.5) * PI, r = Math.cos(f) ** 0.86, y = Math.sin(f), sq = 1 + 0.05 * y; o.set(Math.cos(a) * r * 0.74 * sq, 0.62 + y * 0.7, -Math.sin(a) * r * 0.7 * sq); }), null, '#f56f62', { r: 0.28, e: 0.12, top: '#ff9d86' });
      for (const q of [-1, 1]) { const e = on(q * 0.27, 0.62); p.add(G.ball(0.155, 22, 16), mx(e[0], e[1], e[2] - 0.03, -0.1, q * 0.3, 0, 1, 1.12, 0.5), '#fffdf4', { r: 0.15, e: 0.3 }).add(G.ball(0.095, 18, 14), mx(e[0] - q * 0.02, e[1] + 0.005, e[2] + 0.04, -0.1, q * 0.3, 0, 1, 1.15, 0.5), '#2a1f3a', { r: 0.1 }).add(G.ball(0.034, 10, 8), mx(e[0] - q * 0.02 - 0.03, e[1] + 0.05, e[2] + 0.085), '#ffffff', { e: 1 }); const c = on(q * 0.45, 0.42); p.add(G.ball(0.1, 14, 10), mx(c[0], c[1], c[2] - 0.02, 0, q * 0.6, 0, 1, 0.6, 0.35), '#ff5a6e', { r: 0.5, e: 0.2 }); const b = on(q * 0.27, 0.84); p.add(G.cap(0.032, 0.15, 5, 10), mx(b[0], b[1], b[2] + 0.02, 0, 0, PI / 2 + q * 0.28), '#7a2f3a', { r: 0.5 }); }
      { const m = on(0, 0.42); p.add(new T.CylinderGeometry(0.1, 0.075, 0.13, 20, 1).rotateX(PI / 2), mx(0, 0.42, m[2] + 0.03), skin, { r: 0.3, e: 0.12 }).add(G.tor(0.082, 0.03, 10, 20), mx(0, 0.42, m[2] + 0.1), '#ff7a6c', { r: 0.3, e: 0.12 }).add(G.ball(0.06, 12, 8), mx(0, 0.42, m[2] + 0.085, 0, 0, 0, 1, 1, 0.3), '#7a2f3a'); }
      p.add(surf(44, 6, (u, v, o) => { const a = -u * TAU, y = 0.95 + v * 0.17, k = Math.sqrt(Math.max(0, 1 - ((y - 0.62) / 0.7) ** 2)) ** 0.86 * 1.045 + 0.02 * Math.sin(v * PI); o.set(Math.cos(a) * k * 0.755, y + 0.03 * Math.cos(a * 2), -Math.sin(a) * k * 0.715); }), null, '#ffffff', { r: 0.7, e: 0.16 }); for (let k = 0; k < 9; k++) { const a = (k / 9) * TAU + 0.35, K = Math.sqrt(1 - ((1.03 - 0.62) / 0.7) ** 2) ** 0.86 * 1.06; p.add(G.ball(0.042, 10, 6), mx(Math.sin(a) * K * 0.755, 1.035 - 0.03 * Math.cos(a * 2), Math.cos(a) * K * 0.715, 0, a, 0, 1, 1, 0.4), '#3a62c8', { r: 0.6 }); } // 白頭巾＋藍點
      p.add(G.ball(0.085, 14, 10), mx(0.44, 1.08, 0.42), '#ffffff', { r: 0.7, e: 0.16 }); for (const q of [-1, 1]) p.add(lump(0.15, 0.05, 0.08, 0.8, null, 14, 8), mx(0.44 + q * 0.13, 1.14 + q * 0.03, 0.44, 0, -0.5, 0.5 * q + 0.3), '#ffffff', { r: 0.7, e: 0.16 }); return p.done();
    }));
    this.body = hard(once('tacoB', () => new Parts().add(surf(36, 10, (u, v, o) => { const a = -u * TAU, r = lerp(0.74, 0.42, v ** 0.8); o.set(Math.cos(a) * r, v * 0.78, -Math.sin(a) * r * 0.85); }), null, '#2f56b5', { r: 0.6, e: 0.08 }).add(G.tor(0.43, 0.07, 10, 30), mx(0, 0.76, 0, PI / 2, 0, 0, 1, 0.88, 1), '#fff6e2', { r: 0.6, e: 0.1 }).add(G.box(0.5, 0.5, 0.1, 0.05, 2), mx(0, 0.36, 0.55, -0.32), '#fff6e2', { r: 0.6, e: 0.1 }).done()));
    // 手：六條貝茲曲線的管子，一次畫完
    const tg = new T.InstancedBufferGeometry(), pos = [], id = [], SA = 14, ST = 20; for (let j = 0; j <= ST; j++) for (let i = 0; i < SA; i++) pos.push(Math.cos((i / SA) * TAU), Math.sin((i / SA) * TAU), j < ST - 6 ? (j / (ST - 6)) * 0.92 : 0.92 + 0.08 * Math.sin(((j - ST + 6) / 6) * PI / 2)); for (let j = 0; j < ST; j++) for (let i = 0; i < SA; i++) { const a = j * SA + i, b = j * SA + ((i + 1) % SA); id.push(a, b, a + SA, b, b + SA, a + SA); } tg.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); tg.setAttribute('normal', new T.Float32BufferAttribute(pos.map((v, i) => (i % 3 === 2 ? 0 : v)), 3)); tg.setIndex(id); this.B = ['a0', 'a1', 'a2', 'a3'].map(k => { const a = new T.InstancedBufferAttribute(new Float32Array(NA * 3), 3).setUsage(T.DynamicDrawUsage); tg.setAttribute(k, a); return a; }); tg.instanceCount = NA;
    this.arms = new T.Mesh(tg, once('armM', () => toy({ key: 'su-arm', vertexColors: false, color: '#ff8272', roughness: 0.28, rim: 1.3, vsHead: 'attribute vec3 a0, a1, a2, a3; varying vec3 vA;', vsN: `float t = position.z, k = 1. - t; vec3 c = a0 * k * k * k + a1 * 3. * k * k * t + a2 * 3. * k * t * t + a3 * t * t * t, tn = normalize((a1 - a0) * k * k + 2. * (a2 - a1) * k * t + (a3 - a2) * t * t + 1e-5), sd = normalize(cross(tn, vec3(.02, .3, 1.))), up = cross(sd, tn); objectNormal = normalize(sd * position.x + up * position.y);`, vs: 'float rr = mix(.155, .085, smoothstep(0., 1., t)) * (1. + .12 * smoothstep(.7, .95, t)) * sqrt(max(0., 1. - pow(max(0., t - .92) / .0801, 2.))); transformed = c + objectNormal * rr; vA = vec3(position.xy, t);', fsHead: 'varying vec3 vA;', fs: `float un = smoothstep(.35, .75, -vA.y), dt = length(vec2(vA.x * 1.6, (fract(vA.z * 9.) - .5) * 1.1)); diffuseColor.rgb = mix(diffuseColor.rgb, ${lin('#ffc4b4')}, un); diffuseColor.rgb = mix(diffuseColor.rgb, ${lin('#fff0e4')}, un * smoothstep(.34, .26, dt));`, fsN: 'totalEmissiveRadiance += diffuseColor.rgb * .14;' }))); this.arms.frustumCulled = false; this.arms.receiveShadow = true;
    this.g.add(this.head, this.body, this.arms); this.h = HOME.map(p => new T.Vector3(...p)); this.a = HOME.map((_, i) => ({ t: 9, kind: -1, x: 0, z: 0, next: i % KINDS.length })); this.bz = 0; this.hit = 0; this.yaw = 0; this.r = rng32(5); this.head.position.y = 0.62;
  }
  hand(i, out) { return out.copy(this.h[i]).applyMatrix4(this.g.matrixWorld); }
  toss(kind, x, z) { // 挑一隻離目標順手、又沒在忙的手
    const lx = x - this.g.position.x, lz = z - this.g.position.z; let b = 2, bs = 1e9; for (let i = 0; i < NA; i++) { const a = this.a[i], s = Math.hypot(HOME[i][0] * 2 - lx, HOME[i][2] * 2 - lz) + (a.t < 0.45 ? 9 : 0) + (i < 2 ? 1.5 : 0); if (s < bs) { bs = s; b = i; } } const a = this.a[b]; a.t = 0; a.kind = kind; a.x = lx; a.z = lz; this.look = Math.atan2(lx, lz) * 0.35; return b;
  }
  update(dt, time, s = NONE) { // busy：黃金時間手忙腳亂
    this.bz = damp(this.bz, s.busy ? 1 : 0, 4, dt); const bz = this.bz, sp = 1 + bz * 1.1, t = (this.t = (this.t || 0) + dt * sp); this.look = damp(this.look || 0, 0, 2.5, dt); this.yaw = damp(this.yaw, Math.max(-0.9, Math.min(0.9, this.look)), 9, dt);
    const bob = Math.sin(t * 6.4); this.head.position.set(0.05 * Math.sin(t * 3.2) * (1 + bz), 0.62 + 0.03 * bob, 0); this.head.rotation.set(0.06 + 0.04 * Math.sin(t * 6.4 + 0.6), this.yaw + 0.12 * Math.sin(t * 1.3), 0.05 * Math.sin(t * 3.2) * (1 + bz)); this.head.scale.set(1 - 0.02 * bob, 1 + 0.03 * bob, 1 - 0.02 * bob);
    for (let i = 0; i < NA; i++) {
      const a = this.a[i], H = HOME[i], h = this.h[i]; a.t += dt; let x = H[0], y = H[1], z = H[2], k = 14; const w = t * 5.2 + i * 1.9;
      if (i < 2) { const q = Math.max(0, Math.sin(t * 7.5)) ** 2; x = (i ? 1 : -1) * lerp(0.36, 0.17, q); y = 0.74 + 0.1 * (1 - q); } else { x += 0.1 * Math.sin(w * 0.8) * (1 + bz); y += 0.13 * Math.sin(w); z += 0.1 * Math.cos(w * 0.9); } // 前面兩隻手一直捏，其他的晃來晃去
      if (a.t < 0.5) { const d = Math.hypot(a.x, a.z) || 1, dx = a.x / d, dz = a.z / d, u = a.t; if (u < 0.09) { x = H[0] * 0.8 - dx * 0.3; y = 1.55; z = H[2] - dz * 0.3; k = 40; } else { const e = sat((u - 0.09) / 0.1); x = lerp(H[0], dx * 1.25, e); y = lerp(1.9, 1.35, e); z = lerp(H[2], dz * 1.1, e); k = 38; } } // 往後一收、往前一甩
      const f = 1 - Math.exp(-k * dt); h.x += (x - h.x) * f; h.y += (y - h.y) * f; h.z += (z - h.z) * f;
      const R = ROOT[i], out = Math.sign(R[0]), dx = h.x - R[0], dz = h.z - R[2]; this.B[0].setXYZ(i, R[0], R[1], R[2]); this.B[1].setXYZ(i, R[0] + out * 0.4 + dx * 0.2, R[1] + 0.02, R[2] + dz * 0.3); this.B[2].setXYZ(i, h.x + out * 0.18, h.y - 0.42 + 0.06 * Math.sin(w), h.z); this.B[3].setXYZ(i, h.x, h.y, h.z);
    } for (const b of this.B) b.needsUpdate = true;
  }
  held(P, time) { // 手上的東西：前面兩隻手中間一團正在捏的壽司；側面的手各托一顆準備丟的
    const q = Math.max(0, Math.sin(this.t * 7.5)) ** 2, M = this.g.position, k = Math.floor(this.t * 0.6) % 6; P.add(k, M.x, 0.6 - 0.02 * q, M.z + 0.9, 0.62, { bare: true, sq: 0.35 * q }); for (let i = 2; i < NA; i++) { const a = this.a[i]; if (a.t < 0.55) { if (a.t < 0.1 && a.kind >= 0) P.add(a.kind, M.x + this.h[i].x, this.h[i].y + 0.02, M.z + this.h[i].z, 0.7, { bare: a.kind !== 6 }); continue; } P.add((a.next + Math.floor(this.t * 0.25 + i)) % 6, M.x + this.h[i].x, this.h[i].y + 0.05, M.z + this.h[i].z, 0.6 * back(sat((a.t - 0.55) * 4)), { bare: true }); }
  }
  dispose() { this.g.parent?.remove(this.g); this.arms.geometry.dispose(); }
}

// 開場先把所有材質編好、圖集畫好，比賽開始才不會卡一下
export function warmSushi(stage) {
  const g = new T.Group(), P = new Plates(12, 20), all = [new Stall({ hw: 8, hd: 5, L: 3 }), new Chef(), P, new Bubbles(), new Auras(), new Marks()]; P.begin(); KINDS.forEach((_, i) => P.add(i, i, 1, 0)); P.end(); all[1].update(0.016, 1); all[3].draw([{ x: 0, y: 1, z: 0, s: 0.5, kind: 0, left: 1, color: '#ffffff' }]); all[4].draw([{ x: 0, y: 1, z: 0, k: 0, ph: 0 }]); all[5].draw([{ x: 0, y: 1, z: 0, color: '#ffffff' }]); for (const p of all) g.add(p.g);
  const rt = stage.r.getRenderTarget(); stage.scene.add(g); stage.r.setRenderTarget(stage.pipe.main || null); stage.r.compile(stage.scene, stage.dir.cam); stage.r.setRenderTarget(rt); stage.scene.remove(g); for (const p of all) p.dispose();
}
