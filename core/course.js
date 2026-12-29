// 「貪吃闖關」的巨型跑步機：機台、皮帶、障礙、關卡拱門、關卡線、點心。介面見 docs/API.md「core/course.js」。
// 做法（跟 props.js 同一套）：
// ・每個頂點自帶「金屬度、粗糙度、自發光、圖案編號」（aP），一樣東西不管幾個零件、幾種花紋，通常一次就畫完。
// ・條紋、箭頭、木紋都在著色器裡用公式畫，放多大都是銳利的，也不花三角形。
// ・要跳的（跨欄、圓木）＝黃底深藍斜紋；要閃的（擺槌、推牆）＝紅白。不要拿這兩組花紋做別的東西。
// ・拱門和擺槌的腳踩在護欄上面那排滾輪上（RAIL），不會跟機台穿模，也不佔皮帶的寬度。
import { T } from './stage.js';
import { toy, G, mx } from './geo.js';
import { CANDY } from './theme.js';
import { TAU, sat, lerp, smooth, back, damp, rng32 } from './util.js';

const PI = Math.PI, NONE = {}, C1 = new T.Color(), C2 = new T.Color(), V1 = new T.Vector3();
const CREAM = '#fff3dc', NAVY = '#232a52', RED = '#f0182c', YEL = '#ffc400', VIO = '#6a4fd0', VIO2 = '#4d3aa6', PINK = '#ff7eb6', MINT = '#5fd6b7';
const RAIL = { w: 0.88, y: 0.42 }; // 護欄寬、滾輪頂端的高度
const TH = 0.6; // 皮帶厚度
const lin = hex => { C1.set(hex); return `vec3(${C1.r.toFixed(4)}, ${C1.g.toFixed(4)}, ${C1.b.toFixed(4)})`; };
const bag = new Map(), once = (k, fn) => { if (!bag.has(k)) { const v = fn(); if (v.isBufferGeometry) v.userData.shared = true; bag.set(k, v); } return bag.get(k); }; // 共用資源：第一次用到才建，之後一直留著
const R1 = v => Math.round(v * 10) / 10; // 障礙的寬度以 0.1 為一級，相近的寬度共用同一份幾何

// ───────── 零件合併 ─────────
// p：m 金屬度、r 粗糙度、e 自發光、w 圖案編號（見 PAT）；top 往上漸層、ao 底部壓暗
class Parts {
  constructor() { this.l = []; }
  add(geo, m, c, p = NONE) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone(); for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    g.computeBoundingBox(); const y0 = g.boundingBox.min.y, h = g.boundingBox.max.y - y0 || 1, q = g.attributes.position, n = q.count, a = new Float32Array(n * 3), b = new Float32Array(n * 4);
    C1.set(c); C2.set(p.top || c);
    for (let i = 0; i < n; i++) { const t = (q.getY(i) - y0) / h, k = p.ao ? lerp(1 - p.ao, 1, smooth(0, 0.6, t)) : 1; a[i * 3] = lerp(C1.r, C2.r, t) * k; a[i * 3 + 1] = lerp(C1.g, C2.g, t) * k; a[i * 3 + 2] = lerp(C1.b, C2.b, t) * k; b[i * 4] = p.m ?? 0; b[i * 4 + 1] = p.r ?? 0.35; b[i * 4 + 2] = p.e ?? 0.05; b[i * 4 + 3] = p.w ?? 0; }
    g.setAttribute('color', new T.BufferAttribute(a, 3)); g.setAttribute('aP', new T.BufferAttribute(b, 4)); if (m) g.applyMatrix4(m); this.l.push(g); this.n = (this.n || 0) + n; return this;
  }
  done() { const g = T.mergeGeometries(this.l, false); g.computeBoundingSphere(); for (const x of this.l) x.dispose(); return g; }
}
// 參數曲面：fn(u, v, out)，u 方向首尾相接
function surf(nu, nv, fn) {
  const p = [], id = []; for (let j = 0; j <= nv; j++) for (let i = 0; i < nu; i++) { fn(i / nu, j / nv, V1); p.push(V1.x, V1.y, V1.z); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * nu + i, b = j * nu + ((i + 1) % nu); id.push(a, a + nu, b, b, a + nu, b + nu); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setIndex(id); g.computeVertexNormals(); return g;
}
// 沿 X 的充氣管：長 L、半徑 r，每隔 gap 有一圈縫線；兩端收圓
const tubeX = (L, r, gap = 0.9, seg = 24) => { const c = L - r * 1.2, k = Math.max(1, Math.round(c / gap)), n = k * 8; return surf(seg, n + 8, (u, v, o) => { const j = Math.round(v * (n + 8)), a = -u * TAU; let x, q; if (j < 4 || j > n + 4) { const e = j < 4 ? -1 : 1, f = (j < 4 ? 4 - j : j - n - 4) / 4 * PI / 2; x = e * (c / 2 + Math.sin(f) * r * 0.6); q = r * Math.max(Math.cos(f), 1e-3); } else { const t = (j - 4) / n; x = (t - 0.5) * c; q = r * (1 - (j > 4 && j < n + 4 && (j - 4) % 8 === 0 ? 0.13 : 0)); } o.set(x, Math.cos(a) * q, Math.sin(a) * q); }); };
// 彎管：給中心線的點
const tube = (pts, r, n = 24, k = 14) => new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(p => new T.Vector3(...p))), n, r, k);
const star = (R, h) => { const s = new T.Shape(); for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU, r = i % 2 ? R * 0.55 : R; s[i ? 'lineTo' : 'moveTo'](Math.sin(a) * r, Math.cos(a) * r); } s.closePath(); return new T.ExtrudeGeometry(s, { depth: h, bevelEnabled: true, bevelThickness: h * 0.6, bevelSize: R * 0.12, bevelSegments: 3, steps: 1 }); };

// ───────── 材質 ─────────
const HEAD = 'varying vec4 vP; varying vec3 vO; float stp(float s){ float px = fwidth(s) * .75 + .02; return smoothstep(-px, px, s); }';
// 圖案編號：1 黃藍斜紋（繞著 X 軸）、2 紅白斜紋（機台近端）、3 紅白沙灘球（擺槌）、4 圓木、5 年輪
const PAT = `float pw = floor(vP.w + .5);
  if (pw == 1.) diffuseColor.rgb = mix(${lin(NAVY)}, ${lin(YEL)}, stp(sin(vO.x * 4.6 + atan(vO.z, vO.y)) + .12));
  else if (pw == 2.) diffuseColor.rgb = mix(${lin(RED)}, ${lin('#fff4e2')}, stp(sin((abs(vO.x) + vO.y + vO.z) * 4.6)));
  else if (pw == 3.) diffuseColor.rgb = mix(${lin(RED)}, ${lin('#fff4e2')}, stp(sin(atan(vO.z, vO.x) * 5. + vO.y * 1.5)));
  else if (pw == 4.) { float an = atan(vO.z, vO.y); float g = sin(an * 7. + sin(vO.x * 2.1 + an * 2.) * 1.3); diffuseColor.rgb *= mix(.72, 1.06, smoothstep(-.75, -.35, g)); }
  else if (pw == 5.) { float r = length(vO.yz); diffuseColor.rgb = mix(${lin('#f3cf95')}, ${lin('#b97a41')}, smoothstep(.35, .75, sin(r * 46. + .6 * sin(atan(vO.z, vO.y) * 3.)))); }`;
const FIN = 'roughnessFactor = vP.y; metalnessFactor = vP.x; totalEmissiveRadiance += diffuseColor.rgb * vP.z;';
const solid = (key, o = {}) => toy({ rim: 1.15, ...o, key: 'co-' + key, vsHead: 'attribute vec4 aP; varying vec4 vP; varying vec3 vO;' + (o.vsHead || ''), vs: 'vP = aP; vO = position;' + (o.vs || ''), fsHead: HEAD + (o.fsHead || ''), fs: PAT + (o.fs || ''), fsN: FIN + (o.fsN || '') });
const base = () => once('m', () => solid('base'));
// 每個實體要有自己數值的材質：從池子借、用完還回去（不真的釋放，著色器不用重編）。uA：雜項數值；uC：主題色
const free = new Map();
function borrow(key, make) { const l = free.get(key); if (l?.length) return l.pop(); const A = new T.Vector4(), C = new T.Color(), m = make({ uA: { value: A }, uC: { value: C } }); Object.assign(m.userData, { A, C, key }); return m; }
function giveBack(m) { if (!m) return; const k = m.userData.key; if (!free.has(k)) free.set(k, []); if (!free.get(k).includes(m)) free.get(k).push(m); }
const hard = (geo, mat = base()) => { const e = new T.Mesh(geo, mat); e.castShadow = e.receiveShadow = true; return e; };

// 貼地的影子（不管太陽多斜，正下方一定有一塊，才看得出東西在哪裡）。uA：x 濃度、y 圓角方形的長寬比、z 影子的 X 位置、w＞0 時多畫一條紅白斜紋危險帶（擺槌掃過的範圍，半透明）
const shadeMat = () => once('shade', () => new T.ShaderMaterial({
  transparent: true, depthWrite: false, premultipliedAlpha: true, fog: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, uniforms: { uA: { value: new T.Vector4() }, uS: { value: new T.Vector2() } },
  vertexShader: 'varying vec2 q; uniform vec2 uS; void main(){ q = position.xz * uS; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: `varying vec2 q; uniform vec4 uA; uniform vec2 uS; void main(){ vec3 c = vec3(0.); float a = 0.;
    if (uA.w > .001) { float px = fwidth(q.y), d = abs(q.y); float s = sin((q.x + q.y) * 3.7), ps = fwidth(s) * .75 + .02, in1 = smoothstep(px, -px, d - ${PB.toFixed(2)}), ln = in1 * smoothstep(-px, px, d - ${PB.toFixed(2)} + .11);
      vec3 b = mix(mix(${lin(RED)}, ${lin('#fff4e2')}, smoothstep(-ps, ps, s)), ${lin(RED)}, ln); a = in1 * mix(.58, .95, ln) * uA.w; c = b * a; // 斜紋半透明，兩條邊線實心
      float r = length(vec2(q.x - uA.z, q.y) / vec2(1.05, .95)); float k = smoothstep(1., .25, r) * uA.x; c = mix(c, ${lin('#1b2450')}, k); a = a + k - a * k; }
    else { vec2 e = uS - abs(q); float k = smoothstep(0., uA.y, e.x) * smoothstep(0., uA.y, e.y) * uA.x; c = ${lin('#1b2450')} * k; a = k; }
    gl_FragColor = vec4(c, a); }` }));
function feed(r, s, c, g, m) { m.uniforms.uA.value.copy(this.userData.A); m.uniforms.uS.value.set(this.scale.x, this.scale.z); m.uniformsNeedUpdate = true; }
const shadow = (hx, hz, k = 0.5, soft = 0.3) => { const e = new T.Mesh(once('flat', () => new T.PlaneGeometry(2, 2).rotateX(-PI / 2)), shadeMat()); e.userData.A = new T.Vector4(k, soft, 0, 0); e.onBeforeRender = feed; e.renderOrder = 1; e.scale.set(hx, 1, hz); e.position.y = 0.02; return e; };

class Prop { constructor() { this.g = new T.Group(); this.ph = (Prop.n = ((Prop.n || 0) + 0.618) % 1) * 20; this.k = 1; } update() {} dispose() { this.g.parent?.remove(this.g); giveBack(this.pm); this.pm = null; } }
// 出現時的縮放：整個東西從地面彈出來
const grow = (p, s, o = p.g) => { const k = (p.k = s.k ?? p.k); o.visible = k > 0.001; o.scale.setScalar(Math.max(0.001, back(k))); return k; };
// 高的東西（拱門、擺槌）是「充氣」：寬度不變、由下往上站起來，腳才會一直踩在護欄上
const inflate = (p, s, o) => { const k = (p.k = s.k ?? p.k); p.g.visible = k > 0.001; const y = Math.max(0.01, back(k)); o.scale.set(1, y, 1); o.position.y = RAIL.y * (1 - y); return k; };

// ═════════ 機台 ═════════
export class Frame extends Prop {
  constructor({ hw = 5.2, z0 = -15, z1 = 7.5 } = NONE) {
    super(); const L = z1 - z0, zc = (z0 + z1) / 2, xr = hw + 0.03 + RAIL.w / 2, zf = z0 + 0.4, p = new Parts(), warn = 4.6, S = [-1, 1];
    this.pm = borrow('spin', u => solid('spin', { u, vsHead: 'attribute vec2 aC; varying vec2 vRq; uniform vec4 uA;', // uA.x：滾輪轉了多少。轉軸位置在 aC（y, z）
      vsN: 'float cs = cos(uA.x), sn = sin(uA.x); objectNormal.yz = mat2(cs, sn, -sn, cs) * objectNormal.yz;', vs: 'vec2 rq = position.yz - aC; vRq = rq; transformed.yz = aC + mat2(cs, sn, -sn, cs) * rq;', fsHead: 'varying vec2 vRq;',
      fs: `float vAn = atan(vRq.y, vRq.x); if (pw == 6.) diffuseColor.rgb = mix(diffuseColor.rgb, ${lin(CREAM)}, stp(sin(vAn * 3.)) * .42); else if (pw == 7.) diffuseColor.rgb = mix(diffuseColor.rgb, ${lin('#6a72a8')}, stp(sin(vAn * 9.) - .35));` }));
    this.bm = borrow('bulb', u => solid('bulb', { u, fsHead: 'uniform vec4 uA;', // 燈泡跑馬燈：aP.w 是第幾顆（這裡不畫圖案）；uA：x 跑到哪、y 最後衝刺
      fsN: 'float on = smoothstep(.1, .8, sin(vP.x * 2.0944 - uA.x)); metalnessFactor = 0.; totalEmissiveRadiance += diffuseColor.rgb * mix(vec3(1.), vec3(1.2, .72, .2), uA.y) * (.25 + (1.25 + uA.y) * on);' }));
    // 兩側護欄：底座＋內外兩條圓唇，中間夾著一排滾輪；最近的一段換成紅白（再過去就掉下去了）
    for (const q of S) {
      const x = q * xr, zw = z1 - warn;
      p.add(G.box(RAIL.w, 0.95, L + 0.5, 0.12, 2), mx(x, -0.36, zc), VIO2, { r: 0.4, top: VIO });
      for (const [e, c, r] of [[-q, CREAM, 0.1], [q, PINK, 0.12]]) for (const [a, b, w] of [[zf, zw, 0], [zw, z1 + 0.25, 2]]) p.add(new T.CapsuleGeometry(r, b - a - r, 5, 14, w ? 6 : 1).rotateX(PI / 2), mx(x + e * (RAIL.w / 2 - 0.08), 0.24, (a + b) / 2), c, { r: 0.28, w, e: w ? 0.22 : 0.06 });
      const n = Math.round(L / 3.75); // 伸進水裡的支架：胖柱子＋橫臂，柱子之間綁著浮筒
      for (let i = 0; i <= n; i++) {
        const z = lerp(z0 + 2.6, z1 - 0.2, i / n), X = q * (hw + 1.75); p.add(G.box(1.1, 0.26, 0.42, 0.1, 1), mx(q * (hw + 1.25), -0.34, z), VIO, { r: 0.4 });
        for (let j = 0; j < 5; j++) p.add(new T.CylinderGeometry(0.29, 0.29, 0.5, 18, 1, true), mx(X, -2.2 + j * 0.5 + 0.02, z), j % 2 ? MINT : CREAM, { r: 0.35 });
        p.add(G.lathe([[0.001, 0.42], [0.2, 0.37], [0.33, 0.22], [0.38, 0.08], [0.36, 0], [0.001, 0]], 20), mx(X, 0.05, z), PINK, { r: 0.25, e: 0.08 });
        if (i < n) { const st = (z1 - 0.2 - z0 - 2.6) / n, zz = z + st / 2, l = st - 1.0; for (let j = 0; j < 4; j++) p.add(new T.CylinderGeometry(0.4, 0.4, l / 4, 16, 1, true).rotateX(PI / 2), mx(X, -0.82, zz + (j - 1.5) * l / 4), j % 2 ? CREAM : '#ffb35c', { r: 0.3 }); for (const e of S) p.add(G.ball(0.4, 16, 6), mx(X, -0.82, zz + e * l / 2, 0, 0, 0, 1, 1, 0.45), e < 0 ? '#ffb35c' : CREAM, { r: 0.3 }); }
      }
    }
    // 近端：大滾筒兩邊的軸承座＋外面一條紅白充氣防撞條
    const zd = z1 + 0.35, dr = 0.78;
    for (const q of S) p.add(new T.CylinderGeometry(0.95, 0.95, 0.5, 36).rotateZ(PI / 2), mx(q * (xr + 0.12), -0.62, zd), VIO, { r: 0.35 }).add(G.tor(0.95, 0.1, 10, 36).rotateY(PI / 2), mx(q * (xr + 0.37), -0.62, zd), CREAM).add(G.ball(0.34, 20, 14), mx(q * (xr + 0.37), -0.62, zd, 0, 0, 0, 0.6, 1, 1), PINK, { r: 0.25 });
    p.add(tubeX(hw * 2 + 0.7, 0.3, 1.1, 20), mx(0, -0.72, zd + 1.25), '#ffffff', { w: 2, e: 0.2 });
    // 遠端：出場口。兩座糖果塔夾著門洞，上面是遮雨棚和一塊空招牌
    const H = 2.15, tx = hw + 1.3;
    p.add(G.box(hw * 2 + 0.6, 0.3, 4, 0.08, 1), mx(0, H + 0.35, zf - 2.1), VIO2).add(G.box(hw * 2 + 0.6, H + 2, 0.3, 0.08, 1), mx(0, H / 2 - 1, zf - 3.9), '#1f2145', { e: 0 }); for (const q of S) p.add(G.box(0.3, H + 1.6, 4, 0.08, 1), mx(q * (hw + 0.25), H / 2 - 0.6, zf - 2.1), '#2b2a5c', { e: 0 });
    p.add(G.box(hw * 2 + 1.4, 0.62, 0.7, 0.2, 3), mx(0, H + 0.36, zf - 0.1), VIO, { r: 0.32, e: 0.08 });
    for (const q of S) {
      for (let j = 0; j < 6; j++) p.add(G.lathe([[0.001, 0], [0.98, 0], [1.05, 0.12], [1.05, 0.6], [0.98, 0.74], [0.001, 0.74]], 36), mx(q * tx, -1.05 + j * 0.74, zf - 0.5), j % 2 ? CREAM : PINK, { r: 0.35, e: 0.04 });
      p.add(G.lathe([[0.001, 0], [1.2, 0], [1.27, 0.12], [1.2, 0.24], [0.98, 0.5], [0.62, 0.86], [0.28, 1.1], [0.001, 1.18]], 40), mx(q * tx, 3.38, zf - 0.5), VIO, { r: 0.28, e: 0.08 }).add(G.ball(0.2, 18, 14), mx(q * tx, 4.68, zf - 0.5), '#ffd23f', { r: 0.25, e: 0.25 });
    }
    const na = 13, aw = (hw * 2 + 0.5) / na; for (let i = 0; i < na; i++) { const x = (i - (na - 1) / 2) * aw, c = i % 2 ? CREAM : PINK, sh = new T.Shape(); sh.moveTo(-aw / 2, 0.62); sh.lineTo(-aw / 2, 0); sh.absarc(0, 0, aw / 2, PI, TAU, false); sh.lineTo(aw / 2, 0.62); sh.closePath(); p.add(new T.ExtrudeGeometry(sh, { depth: 0.06, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.03, bevelSegments: 2, curveSegments: 8, steps: 1 }), mx(x, H + 0.02, zf + 0.72, -0.62), c, { r: 0.6, e: 0.06 }); }
    const sy = H + 1.52, sw = 7.4, sh = 1.5, tilt = -0.22; // 招牌（留白，不放字）
    p.add(G.box(sw + 0.5, sh + 0.4, 0.4, 0.19, 4), mx(0, sy, zf - 0.35, tilt), CREAM, { r: 0.3, e: 0.08 }).add(G.box(sw, sh - 0.1, 0.3, 0.14, 3), mx(0, sy, zf - 0.35, tilt).multiply(mx(0, 0, 0.12)), VIO2, { r: 0.3, e: 0.05 });
    for (const q of S) p.add(star(0.36, 0.12), mx(0, sy, zf - 0.35, tilt).multiply(mx(q * (sw / 2 + 0.28), sh / 2 + 0.05, 0.2, 0, 0, q * -0.25)), '#ffd23f', { r: 0.25, e: 0.2 });
    this.body = hard(p.done());
    // 會轉的：兩排滾輪＋近端滾筒（同一次繪製，在著色器裡各自繞自己的軸轉）
    const s = new Parts(), C = [], put = (g, m, c, o, y, z) => { const n0 = s.n || 0; s.add(g, m, c, o); for (let i = n0; i < s.n; i++) C.push(y, z); }, nr = Math.round((L - 0.6) / 0.52);
    for (const q of S) for (let i = 0; i <= nr; i++) { const z = lerp(zf + 0.35, z1, i / nr), y = RAIL.y - 0.15; put(new T.CylinderGeometry(0.15, 0.15, 0.56, 14).rotateZ(PI / 2), mx(q * xr, y, z), z > z1 - warn ? RED : '#8f7be8', { w: 6, r: 0.3 }, y, z); }
    put(new T.CylinderGeometry(dr, dr, hw * 2 + 0.04, 48).rotateZ(PI / 2), mx(0, -dr - 0.03, zd), '#3a4070', { w: 7, r: 0.5 }, -dr - 0.03, zd);
    const sg = s.done(); sg.setAttribute('aC', new T.Float32BufferAttribute(C, 2)); this.spin = hard(sg, this.pm);
    // 燈泡：護欄外側一排＋招牌一圈
    const b = new Parts(); let id = 0; const bulb = m => b.add(G.ball(0.085, 10, 6), m, '#ffe2a0', { m: id++, r: 0.25, e: 0 });
    for (const q of S) { id = 0; for (let z = z1 - warn - 0.4; z > zf + 0.6; z -= 0.8) bulb(mx(q * (xr + RAIL.w / 2 + 0.03), 0.3, z)); }
    id = 0; const nx = 18, ny = 3, sm = mx(0, sy, zf - 0.35, tilt), hx = sw / 2 + 0.11, hy = sh / 2 + 0.06, on = (x, y) => bulb(sm.clone().multiply(mx(x, y, 0.22))); for (let i = 0; i < nx; i++) on(lerp(-hx, hx, i / nx), hy); for (let i = 0; i < ny; i++) on(hx, lerp(hy, -hy, i / ny)); for (let i = 0; i < nx; i++) on(lerp(hx, -hx, i / nx), -hy); for (let i = 0; i < ny; i++) on(-hx, lerp(-hy, hy, i / ny));
    this.bulb = new T.Mesh(b.done(), this.bm);
    // 布簾：一條一條、被裡面的風往外吹
    const cu = new Parts(), nc = 16, cw = (hw * 2 + 0.2) / nc; for (let i = 0; i < nc; i++) cu.add(new T.PlaneGeometry(cw * 1.16, H + 0.1, 3, 9).translate(0, -(H + 0.1) / 2, 0), mx((i - (nc - 1) / 2) * cw, H + 0.12, zf - 0.12 - (i % 2) * 0.16), i % 2 ? '#8f6bff' : '#ffb1d3', { r: 0.75, w: 20 + i });
    this.cm = borrow('cloth', u => solid('cloth', { u, side: T.DoubleSide, vsHead: 'uniform vec4 uA;', vs: `float h = clamp((${(H + 0.12).toFixed(2)} - position.y) / ${H.toFixed(2)}, 0., 1.), id = aP.w; transformed.z += h * h * (.32 + .2 * sin(uTime * 2.6 + id * 1.9) + .08 * sin(uTime * 7. + id * 4.)) * uA.x + .05 * h * cos(fract(position.x * ${(1 / cw).toFixed(3)}) * 6.28);`, fs: 'diffuseColor.rgb *= .72 + .28 * smoothstep(.0, 1.6, vO.y);' }));
    this.cloth = new T.Mesh(cu.done(), this.cm); this.cloth.receiveShadow = true;
    // 塔上的大齒輪（跟著皮帶速度轉）
    const gg = new Parts(); for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; gg.add(G.box(0.24, 0.26, 0.2, 0.07, 2), mx(Math.sin(a) * 0.62, Math.cos(a) * 0.62, 0, 0, 0, -a), '#ffb35c', { r: 0.3 }); }
    gg.add(new T.CylinderGeometry(0.58, 0.58, 0.18, 36).rotateX(PI / 2), null, '#ffb35c', { r: 0.3 }).add(G.tor(0.4, 0.07, 10, 32), mx(0, 0, 0.1), CREAM).add(star(0.2, 0.08), mx(0, 0, 0.1), VIO, { r: 0.3 }); const gm = (this.gearG = gg.done());
    this.gears = S.map(q => { const e = hard(gm); e.position.set(q * tx, 1.75, zf + 0.62); this.g.add(e); return e; });
    this.g.add(this.body, this.spin, this.bulb, this.cloth); this.sp = 0; this.fin = 0; this.run = 0; this.dr = dr;
  }
  update(dt, time, s = NONE) {
    const v = (this.sp = s.speed ?? this.sp); this.fin = damp(this.fin, s.fin ? 1 : 0, 6, dt); const A = this.pm.userData.A, B = this.bm.userData.A;
    A.x = (A.x + (v / this.dr) * dt) % TAU; // 滾輪和滾筒同一個轉速：小滾輪照真的速度轉會快到像在倒轉
    this.run += dt * (2.5 + v * 0.5 + 6 * this.fin); B.set(this.run % TAU, this.fin, 0, 0); this.cm.userData.A.x = 0.8 + Math.min(v, 12) * 0.05;
    this.gears.forEach((e, i) => { e.rotation.z += (i ? -1 : 1) * dt * (0.3 + v * 0.35); });
  }
  dispose() { super.dispose(); giveBack(this.bm); giveBack(this.cm); this.bm = this.cm = null; for (const e of [this.body, this.spin, this.bulb, this.cloth]) e.geometry.dispose(); this.gearG.dispose(); }
}

// ═════════ 皮帶 ═════════
// 幾何依尺寸共用；同一個尺寸沒人用而且存太多時才釋放
const slabs = new Map();
function slabGeo(w, d, kind) {
  const key = `${kind}${w.toFixed(2)}_${d.toFixed(2)}`; let e = slabs.get(key);
  if (!e) {
    const p = new Parts();
    if (kind === 'plank') { // 一片一片的木板釘在兩根圓木樑上
      const n = Math.max(2, Math.round(d / 0.56)), s = d / n, r = rng32(5), wood = ['#e2ac6c', '#c98a50', '#edc088'];
      for (let i = 0; i < n; i++) p.add(G.box(w, 0.2, s - 0.08, 0.07, 2), mx(0, -0.1, -d / 2 + s * (i + 0.5)), wood[Math.floor(r() * 3)], { r: 0.7, w: 8 });
      for (const q of [-1, 1]) p.add(new T.CapsuleGeometry(0.19, d - 0.5, 5, 14).rotateX(PI / 2), mx(q * (w / 2 - 0.36), -0.39, 0), '#a86f3f', { r: 0.7 });
    } else p.add(G.box(w, TH, d, 0.14, 3), mx(0, -TH / 2, 0), '#ffffff', { r: 0.62, w: 9 });
    const g = p.done(); g.userData.shared = true; slabs.set(key, (e = { g, n: 0, key }));
  } e.n++; return e;
}
function dropSlab(e) { e.n--; if (slabs.size > 40) for (const [k, q] of slabs) if (q.n <= 0) { q.g.dispose(); slabs.delete(k); } }
export class Slab extends Prop {
  constructor(w = 10.4, d = 6, kind = 'belt') {
    super(); this.e = slabGeo(w, d, kind);
    this.pm = borrow('slab', u => solid('slab', { u, rim: 0.7, fsHead: 'uniform vec4 uA; uniform vec3 uC; float gE;', // uA：半寬、半長、前緣（近）線、後緣（遠）線
      fs: `if (pw >= 8.) { vec2 h = uA.xy, q = vO.xz, e = h - abs(q); float px = fwidth(q.y) + .001, pxx = fwidth(q.x) + .001, top = smoothstep(-.17, -.11, vO.y), ed = q.y > 0. ? uA.z : uA.w;
        vec3 pale = mix(uC, ${lin('#fff8ea')}, .82);
        if (pw < 8.5) { diffuseColor.rgb *= .92 + .08 * sin(q.x * 5. + sin(q.y * 9.)); float ln = smoothstep(px, -px, abs(e.y - .15) - .14) * ed; diffuseColor.rgb = mix(diffuseColor.rgb, pale, ln); float sd = smoothstep(pxx, -pxx, abs(e.x - .13) - .07) * (1. - ln); diffuseColor.rgb = mix(diffuseColor.rgb, uC, sd); gE = .04 + .25 * ln; }
        else {
          vec3 rub = mix(${lin('#5c6096')}, uC, .26), c = rub; float rib = .5 + .5 * cos(q.y * 6.28318 / .3); c *= 1. - .10 * smoothstep(.5, 1., rib) * smoothstep(.12, .03, px); // 防滑紋（遠到看不清楚時淡掉，才不會閃）
          float nl = max(1., floor(h.x * 2. / 3.3 + .5)), lw = h.x * 2. / nl, lx = abs(fract((q.x + h.x) / lw) - .5) * lw; float nz = max(1., floor(h.y * 2. / 2.2 + .5)), lz = h.y * 2. / nz, zz = (fract((q.y + h.y) / lz) - .5) * lz; // 往前（−Z）的箭頭：一道 3.3 寬
          float ar = zz - lx * .62 + .3, am = smoothstep(px, -px, abs(ar) - .21) * smoothstep(pxx, -pxx, lx - .98); c = mix(c, mix(rub, uC, .82), am);
          float sd = smoothstep(pxx, -pxx, abs(e.x - .2) - .09); c = mix(c, uC, sd);
          float ln = smoothstep(px, -px, abs(e.y - .2) - .16) * ed; c = mix(c, pale, ln);
          float ux = abs(normalize(cross(dFdx(vO), dFdy(vO))).x) > .7 ? q.y : q.x; float dt = length(vec2((fract(ux / .8) - .5) * .8, vO.y + .33)), pd = fwidth(dt); vec3 sc = mix(uC * .62, pale, smoothstep(pd, -pd, dt - .13)); // 側面：主題色＋一排圓點
          diffuseColor.rgb = mix(sc, c, top); gE = .05 + .28 * ln * top + .1 * am; } }`, fsN: 'if (vP.w > 7.5) totalEmissiveRadiance += diffuseColor.rgb * gE;' }));
    this.pm.userData.A.set(w / 2, d / 2, 1, 1); this.m = hard(this.e.g, this.pm); this.g.add(this.m); this.tint(CANDY[4]);
  }
  tint(color) { this.pm.userData.C.set(color); return this; }
  edge(near = 1, far = 1) { const A = this.pm.userData.A; A.z = near ? 1 : 0; A.w = far ? 1 : 0; return this; } // 後面緊接著另一塊時關掉那一側的亮線，亮線才只代表「這裡會掉下去」
  update(dt, time, s = NONE) { const k = (this.k = s.k ?? this.k); this.m.visible = k > 0.001; this.m.scale.setScalar(lerp(0.7, 1, back(k))); this.m.position.y = (1 - smooth(0, 1, k)) * -1.6; } // k＜1：從水裡浮上來
  dispose() { if (this.e) { dropSlab(this.e); this.e = null; } super.dispose(); }
}

// ═════════ 要跳的 ═════════
export class Hurdle extends Prop {
  constructor(w = 3) {
    super(); w = Math.max(1.2, R1(w)); this.w = w; const r = 0.19, y = 0.55 - r;
    this.m = hard(once('hur' + w, () => { // 原點放在橫桿的軸心，斜紋才會繞著桿子走
      const p = new Parts(), n = Math.max(2, Math.ceil(w / 3) + 1); p.add(tubeX(w - 0.3, r, 0.8, 22), null, '#ffffff', { w: 1, r: 0.32, e: 0.22 });
      for (let i = 0; i < n; i++) { const x = lerp(-w / 2 + 0.24, w / 2 - 0.24, i / (n - 1)), o = i === 0 || i === n - 1; if (o) p.add(G.ball(0.24, 22, 16), mx(x, 0, 0), '#ff8a1f', { r: 0.25, e: 0.14 }); p.add(G.lathe([[0.001, 0.36], [0.11, 0.34], [0.14, 0.16], [0.3, 0.1], [0.34, 0.04], [0.32, 0], [0.001, 0]], 24), mx(x, -y, 0), '#ff8a1f', { r: 0.3, e: 0.1 }); } return p.done();
    }));
    this.in = new T.Group(); this.in.add(this.m); this.m.position.y = y; this.g.add(this.in, (this.s = shadow(w / 2 + 0.1, 0.42, 0.5, 0.3))); this.h = 0;
  }
  update(dt, time, s = NONE) { const k = grow(this, s, this.in), h = (this.h = s.hit ?? this.h); this.s.visible = k > 0.3; this.in.rotation.x = -h * 0.55 * Math.cos(time * 26); this.in.position.y = h * 0.08 * Math.abs(Math.sin(time * 26)); }
}
export class Log extends Prop {
  constructor(w = 4) {
    super(); w = Math.max(1.4, R1(w)); const R = 0.42;
    this.m = hard(once('log' + w, () => {
      const p = new Parts(), n = Math.max(2, Math.round(w / 2.4) + 1), bw = Math.min(0.8, w / n * 0.55), ring = (a, b, r, o, c) => p.add(new T.CylinderGeometry(r, r, b - a, 36, 1, true).rotateZ(PI / 2), mx((a + b) / 2, 0, 0), c, o); // 樹皮＋一圈一圈黃藍斜紋的軟墊
      const cx = i => lerp(-w / 2 + 0.12 + bw / 2, w / 2 - 0.12 - bw / 2, i / (n - 1)); ring(-w / 2 + 0.05, w / 2 - 0.05, R - 0.045, { w: 4, r: 0.75 }, '#b0713d');
      for (const q of [-1, 1]) p.add(new T.CylinderGeometry(R - 0.07, R - 0.07, 0.06, 36).rotateZ(PI / 2), mx(q * (w / 2 - 0.03), 0, 0), '#ffffff', { w: 5, r: 0.7 });
      for (let i = 0; i < n; i++) { const c = cx(i), a = bw / 2; ring(c - a + 0.05, c + a - 0.05, R, { w: 1, r: 0.32, e: 0.22 }, '#ffffff'); for (const q of [-1, 1]) p.add(G.tor(R - 0.045, 0.05, 8, 36).rotateY(PI / 2), mx(c + q * (a - 0.05), 0, 0), '#ff8a1f', { r: 0.3, e: 0.1 }); }
      for (let i = 0; i < n - 1; i++) { const x = (cx(i) + cx(i + 1)) / 2, a = i * 2.4 + 0.6; p.add(new T.CylinderGeometry(0.09, 0.12, 0.14, 16), mx(0, 0, 0, a).multiply(mx(x, R - 0.03, 0)), '#8f5a30', { r: 0.7 }).add(new T.CylinderGeometry(0.07, 0.07, 0.02, 16), mx(0, 0, 0, a).multiply(mx(x, R + 0.045, 0)), '#f3cf95', { r: 0.7 }); } return p.done(); // 斷枝：滾動時看得出在轉
    }));
    this.s = shadow(w / 2 + 0.12, 0.62, 0.55, 0.42); this.s.position.y = 0.02 - R; this.g.add(this.m, this.s); this.r = 0;
  }
  update(dt, time, s = NONE) { const k = grow(this, s, this.m); this.s.visible = k > 0.3; this.m.rotation.x = (this.r = s.roll ?? this.r); }
}

// ═════════ 要閃的 ═════════
const PH = 4.25, PL = 3.3, PB = 0.85; // 鋼索高度、吊臂長度、危險帶半寬（＝槌頭半徑）
export class Pendulum extends Prop {
  constructor({ hw = 5.2 } = NONE) {
    super(); this.hw = hw; const xl = hw + 0.03 + RAIL.w / 2;
    const geo = once('pend' + hw, () => {
      const p = new Parts(), top = PH + 0.25; // 兩根立柱踩在護欄滾輪上，中間只拉一條細鋼索（粗橫樑會擋住後面的毛孩）
      p.add(new T.CylinderGeometry(0.045, 0.045, xl * 2, 10).rotateZ(PI / 2), mx(0, top, 0), '#eef0ff', { r: 0.4, e: 0.1 });
      for (const q of [-1, 1]) p.add(G.cap(0.15, top - RAIL.y - 0.3, 6, 18), mx(q * xl, (top + RAIL.y) / 2 + 0.05, 0), '#d5daf6', { r: 0.32, e: 0.06 }).add(G.box(0.8, 0.24, 1.3, 0.11, 3), mx(q * xl, RAIL.y + 0.12, 0), CREAM, { r: 0.3 }).add(G.ball(0.25, 22, 16), mx(q * xl, top, 0), CREAM, { r: 0.28 });
      const n0 = p.n; // 以下跟著第二根骨頭：原點是槌頭中心
      p.add(G.ball(0.85, 40, 28), null, '#ffffff', { w: 3, r: 0.24, e: 0.22 }).add(G.lathe([[0.001, 0.98], [0.17, 0.96], [0.27, 0.86], [0.3, 0.74], [0.001, 0.7]], 28), null, NAVY, { r: 0.3 }).add(new T.CylinderGeometry(0.065, 0.065, PL - 0.9, 14), mx(0, 0.9 + (PL - 0.9) / 2, 0), CREAM, { r: 0.35 });
      p.add(new T.CylinderGeometry(0.19, 0.19, 0.3, 24).rotateX(PI / 2), mx(0, PL, 0), CREAM, { r: 0.3 }).add(G.ball(0.1, 16, 10), mx(0, PL, 0.16), '#ffd23f', { r: 0.25, e: 0.2 });
      const g = p.done(), n = g.attributes.position.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4); for (let i = 0; i < n; i++) { si[i * 4] = i < n0 ? 0 : 1; sw[i * 4] = 1; } g.setAttribute('skinIndex', new T.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new T.Float32BufferAttribute(sw, 4)); return g;
    });
    // 兩根骨頭（架子、吊臂）：架子和槌頭一次畫完，影子也會跟著動
    const m = (this.m = new T.SkinnedMesh(geo, once('mSkin', () => solid('base')))); this.b0 = new T.Bone(); this.b1 = new T.Bone(); this.b0.add(this.b1); m.add(this.b0); m.bind(new T.Skeleton([this.b0, this.b1], [new T.Matrix4(), new T.Matrix4()]), new T.Matrix4()); m.castShadow = m.receiveShadow = true; m.frustumCulled = false;
    this.s = shadow(hw - 0.05, 1.05, 0.62); this.g.add(m, this.s); this.x = 0; // s：地上的紅白危險帶＋槌頭的影子
  }
  update(dt, time, s = NONE) {
    const k = inflate(this, s, this.m), x = (this.x = s.x ?? this.x), px = x * 0.7, dx = x - px, dy = Math.sqrt(PL * PL - dx * dx); // 吊點沿著鋼索滑，槌頭才能從這一頭掃到那一頭又不會甩太高
    this.b1.position.set(x, PH + 0.25 - dy, 0); this.b1.rotation.z = Math.atan2(dx, dy); const A = this.s.userData.A; A.z = x; A.x = 0.62 * sat(k * 2); A.w = sat(k * 2);
  }
  dispose() { super.dispose(); this.m.skeleton.dispose(); }
}
export class Wall extends Prop {
  constructor(w = 3) {
    super(); w = Math.max(1.4, R1(w));
    this.m = hard(once('wall' + w, () => { // 一條一條胖胖的充氣柱併成一面牆，中間一張臭臉
      const p = new Parts(); let n = Math.max(3, Math.round(w / 0.62)); if (n % 2 === 0) n++; const cw = w / n;
      for (let i = 0; i < n; i++) p.add(G.box(cw * 1.1, 1.5, 0.74, Math.min(0.24, cw * 0.45), 3), mx((i - (n - 1) / 2) * cw * (1 - 0.1 / n), 0.95 - (i % 2 ? 0.03 : 0), 0), i % 2 ? '#fff4e2' : RED, { r: 0.3, e: 0.2 });
      p.add(tubeX(w, 0.2, 1.1, 18), mx(0, 0.2, 0, 0, 0, 0, 1, 1, 2), NAVY, { r: 0.35 });
      const f = Math.min(1, w / 2.2), z = 0.37; for (const q of [-1, 1]) p.add(G.ball(0.27, 24, 16), mx(q * 0.33 * f, 1.12, z, -0.1, 0, 0, f, f, 0.4), '#fffaf0', { r: 0.2, e: 0.25 }).add(G.ball(0.12, 18, 12), mx(q * 0.27 * f, 1.08, z + 0.09, 0, 0, 0, f, f, 0.5), NAVY, { r: 0.15 }).add(G.cap(0.065, 0.36 * f, 6, 12), mx(q * 0.34 * f, 1.4, z + 0.07, 0, 0, PI / 2 + q * 0.42), NAVY, { r: 0.35 });
      p.add(tube([[-0.24 * f, 0.62, z + 0.03], [-0.1 * f, 0.72, z + 0.05], [0.1 * f, 0.72, z + 0.05], [0.24 * f, 0.62, z + 0.03]], 0.055, 16, 10), null, NAVY, { r: 0.35 }); return p.done();
    }));
    this.s = shadow(w / 2 + 0.28, 0.78, 0.55, 0.4); this.g.add(this.m, this.s);
  }
  update(dt, time, s = NONE) { const k = grow(this, s, this.m), b = 0.012 * Math.sin(time * 3 + this.ph); this.m.scale.y *= 1 + b; this.m.scale.x *= 1 - b; this.s.visible = k > 0.3; }
}

// ───────── 彈簧床 ─────────
export class Spring extends Prop {
  constructor() {
    super(); this.m = hard(once('spr', () => { // 胖胖的薄荷綠軟墊框＋四個角的球
      const p = new Parts(), a = 0.67; for (const q of [-1, 1]) p.add(G.cap(0.18, a * 2, 6, 18), mx(0, 0.24, q * a, 0, 0, PI / 2), MINT, { r: 0.28, e: 0.12 }).add(G.cap(0.18, a * 2, 6, 18), mx(q * a, 0.24, 0, PI / 2), MINT, { r: 0.28, e: 0.12 });
      for (const x of [-1, 1]) for (const z of [-1, 1]) p.add(G.ball(0.23, 22, 16), mx(x * a, 0.25, z * a), CREAM, { r: 0.25, e: 0.1 }).add(G.cyl(0.14, 0.17, 0.2, 18), mx(x * a, 0.1, z * a), NAVY, { r: 0.35 }); p.add(G.box(1.3, 0.1, 1.3, 0.04, 1), mx(0, 0.05, 0), NAVY, { r: 0.6, e: 0 }); return p.done();
    }));
    this.pm = borrow('bed', u => solid('bed', { u, vsHead: 'uniform vec4 uA;', // uA：x 網面高度、y 發亮
      vs: 'float bw = (1. - pow(abs(position.x) / .62, 2.)) * (1. - pow(abs(position.z) / .62, 2.)); transformed.y += bw * uA.x;', fsHead: 'uniform vec4 uA; float gA;',
      fs: `{ vec2 q = vO.xz; float px = fwidth(q.y) + .001; float t = fract(uTime * .9); gA = 0.; for (int i = 0; i < 2; i++) { float v = q.y - abs(q.x) * .75 + .42 - .42 * float(i); gA = max(gA, smoothstep(px, -px, abs(v) - .095) * smoothstep(px, -px, abs(q.x) - .40)); } diffuseColor.rgb = mix(mix(${lin('#4c39b0')}, ${lin('#6b55d8')}, smoothstep(.7, .1, length(q))), ${lin('#fff8ea')}, gA); gA *= .35 + .3 * sin(uTime * 7. + q.y * 5.); }`,
      fsN: 'totalEmissiveRadiance += diffuseColor.rgb * (gA + uA.y * 1.2);' }));
    this.bed = new T.Mesh(once('bedG', () => new Parts().add(new T.PlaneGeometry(1.24, 1.24, 12, 12).rotateX(-PI / 2), mx(0, 0.3, 0), '#ffffff', { r: 0.5 }).done()), this.pm); this.bed.receiveShadow = true; this.in = new T.Group(); this.in.add(this.m, this.bed); this.g.add(this.in); this.f = 0;
  }
  update(dt, time, s = NONE) { grow(this, s, this.in); const f = (this.f = s.fire ?? this.f); this.pm.userData.A.set(-0.05 + f * 0.5 * Math.cos((1 - f) * 16), f, 0, 0); this.in.scale.y *= 1 + 0.18 * f * Math.sin((1 - f) * 16 + 1); }
}

// ═════════ 關卡拱門 ═════════
// 數字貼圖：1～9 排成一張，所有拱門共用；換數字只是換一份 uv 不同的方片
const digits = () => once('digits', () => { const c = document.createElement('canvas'); c.width = c.height = 768; const q = c.getContext('2d'); q.font = '236px "YLY Num", sans-serif'; q.textAlign = 'center'; q.textBaseline = 'middle'; q.lineJoin = 'round'; for (let i = 0; i < 9; i++) { const x = (i % 3) * 256 + 128, y = Math.floor(i / 3) * 256 + 138; q.strokeStyle = '#1b2440'; q.lineWidth = 30; q.strokeText(i + 1, x, y); q.fillStyle = '#ffd23f'; q.fillText(i + 1, x, y); } const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t; });
const digitGeo = n => once('dig' + n, () => { const g = new T.PlaneGeometry(1.75, 1.75), u = g.attributes.uv, i = n - 1; for (let q = 0; q < 4; q++) u.setXY(q, ((i % 3) + u.getX(q)) / 3, 1 - (Math.floor(i / 3) + 1 - u.getY(q)) / 3); return g; });
export class Gate extends Prop {
  constructor({ hw = 5.2 } = NONE) {
    super(); const xl = hw + 0.03 + RAIL.w / 2, ty = 4.72, r = 0.42;
    this.pm = borrow('gate', u => solid('gate', { u, rim: 1.3, fsHead: 'uniform vec4 uA; uniform vec3 uC;', fs: 'if (pw == 10.) diffuseColor.rgb = uC;', fsN: 'if (vP.w > 10.5) totalEmissiveRadiance += diffuseColor.rgb * (.25 + 1.3 * smoothstep(.1, .8, sin((vP.w - 20.) * 2.0944 - uTime * 6.))); totalEmissiveRadiance += (diffuseColor.rgb + .25) * uA.x * 1.1;' })); // 10＝主題色；20 以上＝燈泡（第幾顆）
    this.m = hard(once('gate' + hw, () => { // 充氣拱門：一節一節胖胖的，兩色交錯
      const p = new Parts(), path = []; const bend = 1.1; path.push([-xl, RAIL.y + 0.2, 0], [-xl, 2, 0], [-xl, ty - bend, 0], [-xl + bend * 0.3, ty - bend * 0.3, 0], [-xl + bend, ty, 0], [0, ty, 0], [xl - bend, ty, 0], [xl - bend * 0.3, ty - bend * 0.3, 0], [xl, ty - bend, 0], [xl, 2, 0], [xl, RAIL.y + 0.2, 0]);
      const cv = new T.CatmullRomCurve3(path.map(a => new T.Vector3(...a)), false, 'centripetal'), n = 21, st = 7, P = new T.Vector3(), Q = new T.Vector3();
      for (let i = 0; i < n; i++) p.add(surf(22, st, (u, v, o) => { const t = (i + v) / n; cv.getPointAt(sat(t), P); cv.getTangentAt(sat(t), Q); const a = u * TAU, rr = r * (0.8 + 0.2 * Math.sqrt(Math.max(0, 1 - (v * 2 - 1) ** 2))), nx = -Q.y, ny = Q.x; o.set(P.x + nx * Math.cos(a) * rr, P.y + ny * Math.cos(a) * rr, -Math.sin(a) * rr); }), null, i % 2 ? CREAM : '#ffffff', { w: i % 2 ? 0 : 10, r: 0.3, e: 0.1 });
      for (const q of [-1, 1]) p.add(G.box(0.84, 0.26, 1.5, 0.12, 3), mx(q * xl, RAIL.y + 0.13, 0), VIO, { r: 0.3 }); return p.done();
    }), this.pm);
    this.bd = hard(once('gateB', () => { // 上面的大牌子（跟拱門分開：靠近毛孩時可以單獨收起來，才不會擋住後面的人）。座標以牌子中心為原點
      const p = new Parts(); for (const q of [-1, 1]) p.add(star(0.42, 0.14), mx(q * 2.55, 0.15, 0.14, 0.1, 0, q * -0.2), '#ffd23f', { r: 0.25, e: 0.25 });
      p.add(G.box(4.1, 2.1, 0.5, 0.24, 4), null, CREAM, { r: 0.28, e: 0.1 }).add(G.box(3.6, 1.62, 0.3, 0.14, 4), mx(0, 0, 0.14), '#ffffff', { w: 10, r: 0.35, e: 0.05 });
      let id = 0; const bl = (x, y) => p.add(G.ball(0.085, 12, 8), mx(x, y, 0.26), '#ffe2a0', { r: 0.25, e: 0, w: 20 + id++ }), X = 1.92, Y = 0.93; for (let i = 0; i < 10; i++) bl(lerp(-X, X, i / 10), Y); for (let i = 0; i < 5; i++) bl(X, lerp(Y, -Y, i / 5)); for (let i = 0; i < 10; i++) bl(lerp(X, -X, i / 10), -Y); for (let i = 0; i < 5; i++) bl(-X, lerp(-Y, Y, i / 5)); return p.done();
    }), this.pm);
    this.num = new T.Mesh(digitGeo(1), once('digM', () => new T.MeshStandardMaterial({ map: digits(), transparent: true, roughness: 0.4, emissive: '#ffffff', emissiveMap: digits(), emissiveIntensity: 0.35, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }))); this.num.position.set(0, 0, 0.31);
    this.top = new T.Group(); this.top.position.set(0, 5.28, 0.42); this.top.rotation.x = -0.42; this.top.add(this.bd, this.num); this.in = new T.Group(); this.in.add(this.m, this.top); this.g.add(this.in); this.n = 1; this.pa = 0; this.bk = 1; this.tint(VIO);
  }
  set(n) { this.n = Math.min(9, Math.max(1, n | 0)); this.num.geometry = digitGeo(this.n); return this; }
  tint(color) { this.pm.userData.C.set(color); return this; } // 換這一關的主題色
  update(dt, time, s = NONE) { inflate(this, s, this.in); const b = (this.bk = s.board ?? this.bk); this.top.scale.setScalar(Math.max(1e-3, b)); this.top.visible = b > 0.01; /* board：牌子的大小（0 收起來） */ const a = (this.pa = s.pass ?? this.pa); this.pm.userData.A.x = a * (0.75 + 0.25 * Math.sin(time * 40)); this.num.scale.setScalar(1 + 0.25 * a); this.in.rotation.x = 0.012 * Math.sin(time * 1.7 + this.ph); }
}

// ───────── 關卡線 ─────────
// 拱門收起來之後，靠地上這條發光的格子線告訴玩家「過了這裡就領獎金」。前後寬 0.5，外面再一圈柔光。uA：x 出現、y 有人通過、z 時間
const LZ = 1.1;
const lineMat = () => once('line', () => new T.ShaderMaterial({
  transparent: true, depthWrite: false, premultipliedAlpha: true, fog: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, uniforms: { uA: { value: new T.Vector4() }, uC: { value: new T.Color() }, uW: { value: 5 } },
  vertexShader: `varying vec2 q; uniform float uW; void main(){ q = position.xz * vec2(uW, ${LZ.toFixed(2)}); gl_Position = projectionMatrix * modelViewMatrix * vec4(q.x, 0., q.y, 1.); }`,
  fragmentShader: `varying vec2 q; uniform vec4 uA; uniform vec3 uC; uniform float uW; void main(){ float px = fwidth(q.y), d = abs(q.y), pw = uA.y, w = uW * uA.x;
    float cx = q.x / .42, sx = sin(cx * 3.14159), pc = fwidth(sx) + .02, row = q.y > 0. ? 1. : -1.; float ck = smoothstep(-pc, pc, sx * row);
    vec3 gold = vec3(1.15, .66, .04), c = mix(uC * .75, ${lin('#fff8ea')}, ck); c = mix(c, gold, smoothstep(-px, px, d - .19)); // 兩排格子（主題色＋奶油），前後各一條金邊
    float sh = smoothstep(.35, .0, abs(fract(q.x * .12 - uA.z * .45) - .5)); c += gold * (.25 * sh + 1.1 * pw); // 一道光沿著線跑
    float in1 = smoothstep(px, -px, d - .25), gl = smoothstep(${LZ.toFixed(2)}, .2, d); gl = gl * gl * (.38 + .10 * sin(uA.z * 4.) + 1.0 * pw);
    float e = smoothstep(.02, -.02, abs(q.x) - w); gl_FragColor = vec4(mix(gold * gl, c, in1), max(in1, gl * .55)) * e; }` }));
function feedLine(r, s, c, g, m) { const u = m.uniforms; u.uA.value.copy(this.userData.A); u.uC.value.copy(this.userData.C); u.uW.value = this.userData.w; m.uniformsNeedUpdate = true; }
export class Line extends Prop {
  constructor({ hw = 5.2 } = NONE) {
    super(); const e = (this.m = new T.Mesh(once('flat', () => new T.PlaneGeometry(2, 2).rotateX(-PI / 2)), lineMat())); Object.assign(e.userData, { A: new T.Vector4(1, 0, 0, 0), C: new T.Color(VIO), w: hw - 0.05 }); // 寬度在著色器裡拉，這片本身只有 2 × 2
    e.onBeforeRender = feedLine; e.frustumCulled = false; e.renderOrder = 1; e.position.y = 0.03; this.g.add(e); this.pa = 0;
  }
  tint(color) { this.m.userData.C.set(color); return this; }
  update(dt, time, s = NONE) { const k = (this.k = s.k ?? this.k); this.pa = s.pass ?? this.pa; this.m.visible = k > 0.001; this.m.userData.A.set(sat(k), sat(this.pa), time, 0); } // k：從中間往兩邊展開
}

// ═════════ 點心 ═════════
const foods = {
  donut: () => { // 甜甜圈：立起來面向鏡頭，咖啡色底＋粉紅糖霜＋彩色糖粒
    const p = new Parts(), R = 0.2, r = 0.115, rd = rng32(4); p.add(G.tor(R, r, 16, 36), null, '#e09a48', { r: 0.5, e: 0.22 });
    p.add(surf(44, 10, (u, v, o) => { const a = -u * TAU, f = lerp(-0.25 - 0.17 * Math.sin(a * 5), PI + 0.35, v), q = R + Math.cos(f) * r * 1.13; o.set(Math.cos(a) * q, Math.sin(a) * q, Math.sin(f) * r * 1.2); }), null, '#ff5fa8', { r: 0.2, e: 0.28 });
    for (let i = 0; i < 15; i++) { const a = i / 15 * TAU + rd() * 0.2, f = PI / 2 + (rd() - 0.5) * 1.5, q = R + Math.cos(f) * r * 1.13; p.add(G.cap(0.014, 0.045, 3, 7), mx(Math.cos(a) * q, Math.sin(a) * q, Math.sin(f) * r * 1.24, 0, 0, rd() * 6), ['#fff8ea', '#ffe04a', '#5fe0ff', '#7dff9a'][i % 4], { e: 0.4 }); } return p.done();
  },
  drum: () => { // 雞腿：胖肉＋露出來的骨頭，斜著擺
    const p = new Parts(), t = mx(0.02, 0.03, 0, 0, 0, -0.8); p.add(G.lathe([[0.001, 0.29], [0.09, 0.275], [0.165, 0.215], [0.2, 0.12], [0.19, 0.02], [0.14, -0.08], [0.09, -0.15], [0.07, -0.19], [0.001, -0.2]], 28), t, '#7a2f0c', { r: 0.22, e: 0.2, top: '#d0661c' });
    p.add(G.cyl(0.05, 0.05, 0.24, 14), t.clone().multiply(mx(0, -0.26, 0)), '#fff6e4', { r: 0.4, e: 0.3 }).add(G.tor(0.066, 0.026, 8, 20), t.clone().multiply(mx(0, -0.185, 0, PI / 2)), '#d0661c', { r: 0.3, e: 0.2 }); for (const q of [-1, 1]) p.add(G.ball(0.085, 16, 12), t.clone().multiply(mx(q * 0.06, -0.4, 0)), '#fff6e4', { r: 0.4, e: 0.3 }); return p.done();
  },
  apple: () => { // 蘋果：上下凹進去的胖圓球＋梗＋一片大葉子
    const p = new Parts(); p.add(surf(32, 22, (u, v, o) => { const a = -u * TAU, f = v * PI, q = 0.265 * Math.sin(f) * (1 + 0.08 * Math.cos(f) * -1) * (1 + 0.025 * Math.cos(a * 5) * v), y = -Math.cos(f) * 0.25 - 0.09 * Math.exp(-((Math.sin(f) / 0.34) ** 2)) * -Math.cos(f); o.set(Math.cos(a) * q, y, -Math.sin(a) * q); }), null, '#f2203a', { r: 0.16, e: 0.26 });
    p.add(G.cyl(0.024, 0.018, 0.17, 10), mx(0.015, 0.25, 0, 0, 0, -0.2), '#7a4a22', { r: 0.6 }).add(G.ball(0.11, 16, 10), mx(0.12, 0.3, 0.01, 0, 0, 0.45, 1, 0.3, 0.6), '#58d84a', { r: 0.3, e: 0.25 }).add(G.ball(0.05, 12, 8), mx(-0.13, 0.1, 0.19, 0.3, -0.5, 0.4, 0.7, 1.2, 0.3), '#ffd9d2', { r: 0.2, e: 0.4 }); return p.done();
  },
};
export class Food extends Prop {
  constructor(kind = 'donut') { super(); this.kind = foods[kind] ? kind : 'donut'; this.m = hard(once('food-' + this.kind, foods[this.kind])); this.g.add(this.m); }
  update(dt, time, s = NONE) { const k = grow(this, s, this.m), t = time + this.ph; this.m.scale.multiplyScalar(1.15 + 0.04 * Math.sin(t * 5)); this.m.position.y = 0.07 * Math.sin(t * 2.6); this.m.rotation.set(-0.42, Math.sin(t * 1.6) * 0.9, 0.1 * Math.sin(t * 2.1)); } // 左右慢慢轉、不轉整圈：側面和背面認不出是什麼
}

// 開場先把所有材質編好，比賽中第一次出現才不會卡一下
export function warmCourse(stage) {
  const g = new T.Group(), all = [new Frame(), new Slab(4, 4), new Slab(2, 4, 'plank'), new Hurdle(3), new Log(3), new Pendulum(), new Wall(3), new Spring(), new Gate(), new Line(), new Food('donut'), new Food('drum'), new Food('apple')]; for (const p of all) { p.update(0.016, 1, { k: 1 }); g.add(p.g); }
  const rt = stage.r.getRenderTarget(); stage.scene.add(g); stage.r.setRenderTarget(stage.pipe.main || null); stage.r.compile(stage.scene, stage.dir.cam); stage.r.setRenderTarget(rt); stage.scene.remove(g); for (const p of all) p.dispose();
}
