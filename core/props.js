// 金幣、道具、一次性特效。介面見 docs/API.md「core/props.js」。
// 做法：
// ・不透明的零件全部走同一份材質（toy() 加上「每個頂點自帶金屬度、粗糙度、自發光」），所以一個道具的硬零件通常一次就畫完。
// ・泡泡、光圈、圓環是著色器畫的；同一種道具共用一份材質，每個實體自己的數值在畫之前才餵進去（feed）。
// ・爪印、斜紋這些圖案用距離場在著色器裡算，放多大都是銳利的，也不花三角形。
import { T, SHARED } from './stage.js';
import { toy, G, mx, NOISE } from './geo.js';
import { TAU, sat, lerp, smooth, back, easeOut, damp, rng32 } from './util.js';

const PI = Math.PI, C1 = new T.Color(), C2 = new T.Color(), V1 = new T.Vector3(), M1 = new T.Matrix4(), Q1 = new T.Quaternion(), E1 = new T.Euler(), S1 = new T.Vector3();
const lin = hex => { C1.set(hex); return `vec3(${C1.r.toFixed(4)}, ${C1.g.toFixed(4)}, ${C1.b.toFixed(4)})`; };
const bag = new Map(), once = (k, fn) => { if (!bag.has(k)) bag.set(k, fn()); return bag.get(k); }; // 共用資源：第一次用到才建，之後一直留著
const NONE = {};
const SATU = '\n#ifndef saturate\n#define saturate(a) clamp(a, 0., 1.)\n#endif\n';

// ───────── 零件合併 ─────────
// p：m 金屬度、r 粗糙度、e 自發光倍率、w 旗標（給各材質自己用）；top 往上漸層、ao 底部壓暗
class Parts {
  constructor() { this.l = []; }
  add(geo, m, c, p = NONE) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone(); for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    g.computeBoundingBox(); const y0 = g.boundingBox.min.y, h = g.boundingBox.max.y - y0 || 1, q = g.attributes.position, n = q.count, a = new Float32Array(n * 3), b = new Float32Array(n * 4);
    C1.set(c); C2.set(p.top || c);
    for (let i = 0; i < n; i++) { const t = (q.getY(i) - y0) / h, k = p.ao ? lerp(1 - p.ao, 1, smooth(0, 0.6, t)) : 1; a[i * 3] = lerp(C1.r, C2.r, t) * k; a[i * 3 + 1] = lerp(C1.g, C2.g, t) * k; a[i * 3 + 2] = lerp(C1.b, C2.b, t) * k; b[i * 4] = p.m ?? 0; b[i * 4 + 1] = p.r ?? 0.35; b[i * 4 + 2] = p.e ?? 0; b[i * 4 + 3] = p.w ?? 0; }
    g.setAttribute('color', new T.BufferAttribute(a, 3)); g.setAttribute('aP', new T.BufferAttribute(b, 4)); if (m) g.applyMatrix4(m); this.l.push(g); return this;
  }
  done() { const g = T.mergeGeometries(this.l, false); g.computeBoundingSphere(); return g; }
}
// 參數曲面：fn(u, v, out)；wrap＝u 方向首尾相接（法線不會有接縫）
function surf(nu, nv, fn, wrap = true) {
  const p = [], id = [], w = wrap ? nu : nu + 1; for (let j = 0; j <= nv; j++) for (let i = 0; i < w; i++) { fn(i / nu, j / nv, V1); p.push(V1.x, V1.y, V1.z); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * w + i, b = j * w + ((i + 1) % w), c = a + w, d = b + w; id.push(a, c, b, b, c, d); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setIndex(id); g.computeVertexNormals(); return g;
}
const tube = (pts, r, n = 24, k = 8) => new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(p => new T.Vector3(...p))), n, r, k);
// 枕頭狀的胖星星（外徑 1）
const pillow = (n = 5, inner = 0.55, h = 0.34, seg = 40, rings = 4) => {
  const R = t => inner + (1 - inner) * (0.5 + 0.5 * Math.cos(t * n)) ** 1.2;
  return surf(seg, rings * 2, (u, v, o) => { const a = u * TAU, w = v * 2 - 1, s = Math.cos(w * PI / 2), z = Math.sin(w * PI / 2), r = R(a) * Math.max(s, 1e-4) ** 0.8; o.set(Math.sin(a) * r, Math.cos(a) * r, z * h); });
};

// ───────── 材質 ─────────
const P_VS = 'attribute vec4 aP; varying vec4 vP; varying vec3 vO;', P_V = 'vP = aP; vO = position;';
// 金屬的光：環境只有天空的漸層，純金屬會偏暗偏綠。給金屬一層自己的暖光，再加一道跟著法線跑的亮帶，轉動時就會閃
const GOLD = `
vec3 shine(vec3 n, vec3 v, vec3 c, float m){ float up = saturate(n.y * .5 + .5), f = pow(1. - saturate(dot(n, v)), 2.);
  float h1 = pow(saturate(dot(n, normalize(vec3(-.42, .62, .66)))), 26.), h2 = pow(saturate(dot(n, normalize(vec3(.62, .30, .72)))), 40.);
  vec3 R = reflect(-v, n); float st = .06 + .62 * smoothstep(-.02, .42, R.y) * smoothstep(1.05, .55, R.y) + .34 * smoothstep(.70, .98, R.y) + .34 * smoothstep(-.25, -.8, R.y); // 假的攝影棚反射：亮、暗、亮三段，金屬感主要靠它
  return m * (c * (st + .10 * up + .35 * f) + (c * .8 + vec3(.30, .32, .08)) * (h1 * 1.0 + h2 * .5)); }`;
const P_N = `roughnessFactor = vP.y; metalnessFactor = vP.x; totalEmissiveRadiance += diffuseColor.rgb * vP.z + shine(normal, normalize(vViewPosition), diffuseColor.rgb, vP.x);`;
const solid = (key, o = {}) => toy({ rim: 1.15, ...o, key: 'pr-' + key, vsHead: P_VS + (o.vsHead || ''), vs: P_V + (o.vs || ''), fsHead: 'varying vec4 vP; varying vec3 vO;' + GOLD + (o.fsHead || ''), fsN: P_N + (o.fsN || '') });
// 金色過曝時往淡黃走，不要變成粉橘色
const KNEE = `{ float mv = max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b)); if (mv > .62) { float ov = mv - .62; vec3 h = outgoingLight / mv; outgoingLight = mix(h, vec3(1., .80, .18), saturate(ov * .8) * smoothstep(.75, .35, h.b) * KM) * (.62 + min(ov, 2.4) * .74); } }`;
const knee = (m, km) => { const f = m.onBeforeCompile; m.onBeforeCompile = (q, g) => { f(q, g); q.fragmentShader = q.fragmentShader.replace('#include <opaque_fragment>', `if (${km} > .4) ${KNEE.replace('KM', '1.')}\n#include <opaque_fragment>`); }; return m; };
const base = () => once('m', () => knee(solid('base'), 'vP.x'));
// 每個實體要有自己數值的不透明材質：從池子借，用完還回去（不真的釋放，著色器就不用重編）
const free = new Map();
function borrow(key, make) { const l = free.get(key); if (l?.length) return l.pop(); const A = new T.Vector4(), m = make({ uA: { value: A } }); m.userData.A = A; m.userData.key = key; return m; }
function giveBack(m) { if (!m) return; const k = m.userData.key; if (!free.has(k)) free.set(k, []); if (!free.get(k).includes(m)) free.get(k).push(m); }

// 著色器材質：輸出「預乘透明度」，所以同一次繪製裡可以同時有遮色（a > 0）與加亮（a = 0）
const VN = 'varying vec2 vUv; varying vec3 vN, vV, vO; ';
const glass = (fs, o = {}) => new T.ShaderMaterial({
  transparent: true, depthWrite: false, premultipliedAlpha: true, fog: false, toneMapped: false, ...o.m,
  uniforms: { uTime: SHARED.uTime, uA: { value: new T.Vector4() }, uC: { value: new T.Color() }, uC2: { value: new T.Color() } },
  vertexShader: `${VN} uniform float uTime; uniform vec4 uA; ${o.vsHead || ''} void main(){ vUv = uv; vO = position; vec3 p = position, n = normal; ${o.vs || ''} vec4 mv = modelViewMatrix * vec4(p, 1.); vV = -mv.xyz; vN = normalMatrix * n; gl_Position = projectionMatrix * mv; }`,
  fragmentShader: `${VN} uniform float uTime; uniform vec4 uA; uniform vec3 uC, uC2; ${SATU} ${NOISE} ${o.fsHead || ''} void main(){ ${fs} }`,
});
function feed(r, s, c, g, m) { const d = this.userData, u = m.uniforms; if (d.A) u.uA.value.copy(d.A); if (d.C) u.uC.value.copy(d.C); if (d.C2) u.uC2.value.copy(d.C2); m.uniformsNeedUpdate = true; }
function veil(geo, mat, order = 0) { const e = new T.Mesh(geo, mat); e.userData.A = new T.Vector4(); e.onBeforeRender = feed; e.renderOrder = order; return e; }
const hard = (geo, mat = base()) => { const e = new T.Mesh(geo, mat); e.castShadow = e.receiveShadow = true; return e; };
const flat = () => once('flat', () => new T.PlaneGeometry(2, 2).rotateX(-PI / 2)); // 貼地的方片，邊長 2；uv 的 v 往 −Z
const DECAL = { polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 };
// 地上的柔和暗影。uA：x 濃度
const shadeMat = () => once('shade', () => glass(`float r = length(vUv * 2. - 1.); float a = uA.x * pow(smoothstep(1., .05, r), 1.4); gl_FragColor = vec4(${lin('#1b2450')} * a, a);`, { m: DECAL }));
const blob = (r, k = 0.4) => { const e = veil(flat(), shadeMat(), 1); e.scale.set(r, 1, r); e.userData.A.x = k; e.position.y = 0.02; return e; };
const GLINT = SATU + 'float glint(vec2 q){ q = abs(q); float d = q.x * q.y, r = length(q); return smoothstep(.022, 0., d) * smoothstep(1., .25, r) + smoothstep(.34, 0., r); }';

// ═════════ 金幣 ═════════
const COIN_R = 0.31, BIG = 1 / 0.62;
const PAW = `
float ell(vec2 p, vec2 c, float a, vec2 r){ p -= c; float s = sin(a), k = cos(a); p = mat2(k, -s, s, k) * p; float q = length(p / r); return (q - 1.) * min(r.x, r.y); }
float smn(float a, float b, float k){ float h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * k * .25; }
float paw(vec2 p){ p.x = abs(p.x); float m = smn(ell(p, vec2(0., -.040), 0., vec2(.066, .056)), ell(p, vec2(.050, -.084), .5, vec2(.052, .042)), .05);
  return min(m, min(ell(p, vec2(.047, .098), -.12, vec2(.036, .050)), ell(p, vec2(.129, .034), -.5, vec2(.034, .047)))); }
float star5(vec2 p, float r){ float a = atan(p.x, p.y), k = 6.28318 / 5.; a = abs(mod(a + k * .5, k) - k * .5); float l = length(p); vec2 q = l * vec2(cos(a), sin(a)); vec2 A = vec2(r, 0.), B = r * .5 * vec2(cos(k * .5), sin(k * .5)), e = B - A; return (e.y * (q.x - A.x) - e.x * (q.y - A.y)) / length(e); }`;
export class Coins {
  constructor(parent, max = 400) {
    this.max = max; this.g = new T.Group(); parent.add(this.g);
    // 形狀只有「平的兩面＋一圈倒角＋側邊」（256 個三角形）；凹面、幣緣、爪印的立體感全部在著色器裡用法線做
    const S = 32, cp = [], cn = [], ci = [], ringAt = (r, z, nr, nz) => { const b = cp.length / 3; for (let i = 0; i < S; i++) { const a = (i / S) * TAU; cp.push(Math.cos(a) * r, Math.sin(a) * r, z); cn.push(Math.cos(a) * nr, Math.sin(a) * nr, nz); } return b; }, wall = (a, b) => { for (let i = 0; i < S; i++) { const j = (i + 1) % S; ci.push(a + i, b + j, b + i, a + i, a + j, b + j); } };
    for (const q of [1, -1]) { const c0 = cp.length / 3; cp.push(0, 0, 0.06 * q); cn.push(0, 0, q); const f = ringAt(0.29, 0.06 * q, 0.38, 0.92 * q), e0 = ringAt(COIN_R, 0.032 * q, 0.92, 0.38 * q); for (let i = 0; i < S; i++) { const j = (i + 1) % S; if (q > 0) ci.push(c0, f + i, f + j); else ci.push(c0, f + j, f + i); } if (q > 0) { wall(e0, f); this.e0 = e0; } else { wall(f, e0); wall(e0, this.e0); } }
    const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(cp, 3)); geo.setAttribute('normal', new T.Float32BufferAttribute(cn, 3)); geo.setIndex(ci);
    this.iB = new T.InstancedBufferAttribute(new Float32Array(max), 1).setUsage(T.DynamicDrawUsage); geo.setAttribute('iB', this.iB);
    const mat = knee(toy({
      key: 'pr-coin', vertexColors: false, color: '#ffffff', rim: 0.9,
      vsHead: 'attribute float iB; varying vec3 vO, vTx, vTy, vTz; varying float vB;',
      vs: 'vO = position; vB = iB; mat3 cim = normalMatrix * mat3(instanceMatrix); vTx = cim * vec3(1., 0., 0.); vTy = cim * vec3(0., 1., 0.); vTz = cim * vec3(0., 0., 1.);',
      fsHead: `varying vec3 vO, vTx, vTy, vTz; varying float vB; float gEdge; ${GOLD} ${PAW}`,
      fs: `float cr = length(vO.xy), px = fwidth(cr) + .0005, inF = 1. - smoothstep(.222, .232, cr); float pd = paw(vO.xy);
        vec3 rimC = ${lin('#ffc414')}, fieldC = ${lin('#ffa60a')}, pawC = ${lin('#ffe066')};
        float ang = atan(vO.x, vO.y), big = step(.5, vB), face = smoothstep(.045, .055, abs(vO.z));
        float seg = 6.28318 / 10., aa = mod(ang + seg * .5, seg) - seg * .5; vec2 sq = vec2(sin(aa), cos(aa)) * cr - vec2(0., .2575);
        float sd = star5(sq, .027), enamel = big * smoothstep(.228 - px, .228 + px, cr) * smoothstep(.287 + px, .287 - px, cr) * face;
        rimC = mix(rimC, mix(${lin('#ff1038')}, ${lin('#fff6c0')}, smoothstep(px, -px, sd)), enamel);
        float pm = smoothstep(px, -px, pd); vec3 cc = mix(rimC, mix(fieldC, pawC, pm), inF);
        cc *= 1. - .42 * inF * (1. - pm) * exp(-max(pd, 0.) * 75.) - .30 * inF * smoothstep(.195, .226, cr);
        diffuseColor.rgb = cc; gEdge = enamel * smoothstep(-px, px, sd);`,
      fsN: `float sg = sign(vO.z); vec3 tx = normalize(vTx), ty = normalize(vTy), tz = normalize(vTz) * sg;
        float e = .003; vec2 gd = vec2(paw(vO.xy + vec2(e, 0.)) - pd, paw(vO.xy + vec2(0., e)) - pd) / e;
        vec3 fn = normalize(tz + (tx * gd.x + ty * gd.y) * 1.25 * smoothstep(-.024, -.006, pd) * smoothstep(.008, .0, pd) + (tx * vO.x + ty * vO.y) * pm * 1.2);
        vec3 rd = (tx * vO.x + ty * vO.y) / max(cr, .001); float top = step(.0595, abs(vO.z)) * smoothstep(.291, .284, cr);
        vec3 rn = normalize(tz + rd * (-1.5 * smoothstep(.224, .231, cr) * smoothstep(.248, .238, cr) + .85 * smoothstep(.262, .29, cr))); normal = normalize(mix(mix(normal, rn, top), fn, inF * top));
        roughnessFactor = mix(mix(.26, .5, gEdge), mix(.5, .3, pm), inF); metalnessFactor = mix(mix(.72, .35, inF), .1, gEdge); totalEmissiveRadiance += diffuseColor.rgb * .2 + shine(normal, normalize(vViewPosition), diffuseColor.rgb, 1.) * mix(mix(1., .16, gEdge), .5, inF * (1. - pm)) + vec3(.16, .0, .0) * gEdge;`,
    }), '(1. - gEdge)');
    const m = (this.m = new T.InstancedMesh(geo, mat, max)); m.instanceMatrix.setUsage(T.DynamicDrawUsage); m.frustumCulled = false; m.castShadow = false; m.receiveShadow = false; m.count = 0; this.g.add(m);
    // 第二次繪製：每枚金幣腳下的暗影＋偶爾閃一下的星芒＋大金幣背後會轉的光芒（三個方片放在同一份幾何裡）
    const q = new T.InstancedBufferGeometry(), v = [], id = []; for (const k of [0, 2, 1]) { for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) v.push(a, b, k); const o = v.length / 3 - 4; id.push(o, o + 1, o + 2, o, o + 2, o + 3); }
    q.setAttribute('position', new T.Float32BufferAttribute(v, 3)); q.setIndex(id);
    this.iP = new T.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(T.DynamicDrawUsage); this.iQ = new T.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(T.DynamicDrawUsage); q.setAttribute('iP', this.iP); q.setAttribute('iQ', this.iQ); q.instanceCount = 0;
    const e = (this.e = new T.Mesh(q, new T.ShaderMaterial({
      transparent: true, depthWrite: false, premultipliedAlpha: true, fog: false, ...DECAL, uniforms: { uTime: SHARED.uTime },
      vertexShader: `attribute vec4 iP, iQ; varying vec3 vQ; varying float vK; void main(){ vQ = position; vec4 mv;
        if (position.z < .5) { float h = clamp(iQ.x, 0., 6.); vK = .62 / (1. + h * .55); float s = iP.w * (.46 + h * .035); mv = viewMatrix * vec4(iP.x + position.x * s * 1.12, iQ.w + .02, iP.z - position.y * s, 1.); }
        else if (position.z > 1.5) { vK = iQ.z; mv = viewMatrix * vec4(iP.xyz, 1.); mv.xy += position.xy * iP.w * .44 * vK; mv.z += .02; if (vK < .01) mv.xy = vec2(9999.); }
        else { vK = iQ.y; mv = viewMatrix * vec4(iP.xyz, 1.); mv.xy += (position.xy * (.12 + .2 * vK) + vec2(-.17, .19)) * iP.w; mv.z += .25; if (vK < .01) mv.xy = vec2(9999.); }
        gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform float uTime; varying vec3 vQ; varying float vK; ${GLINT} void main(){ if (vQ.z > 1.5) { float r = length(vQ.xy), px = fwidth(r), n = atan(vQ.y, vQ.x) / 6.28318 * 12. + uTime * .9, w = abs(fract(n) - .5) * 2., R = .79 + (.13 + .08 * mod(floor(n), 2.)) * (1. - w * 1.1), a = smoothstep(px, -px, (r - R) * .6) * smoothstep(.45, .74, r), b = smoothstep(px, -px, (r - R + .045) * .6); gl_FragColor = vec4(mix(vec3(1., .30, .01), vec3(1.25, 1.0, .30), b) * a, a); } else if (vQ.z < .5) { float a = vK * pow(smoothstep(1., .1, length(vQ.xy)), 1.3); gl_FragColor = vec4(${lin('#2a2350')} * a, a); } else gl_FragColor = vec4(vec3(2.4, 2.2, 1.6) * glint(vQ.xy) * vK, 0.); }`,
    }))); e.frustumCulled = false; e.renderOrder = 1; this.g.add(e);
  }
  // y＝離地多高（0＝平常浮在地上的位置，不用自己加半徑）；floor 選填：地板高度（預設 0）
  draw(list, time) {
    const n = Math.min(list.length, this.max), A = this.m.instanceMatrix.array, B = this.iB.array, P = this.iP.array, Q = this.iQ.array;
    for (let i = 0; i < n; i++) {
      const c = list[i], big = c.k >= 5 ? 1 : 0, s = Math.max(0, c.a ?? 1) * (big ? BIG : 1), ph = c.x * 0.55 + c.z * 0.8, t = time * (big ? 2 : 2.7) + ph, w = t - 0.36 * Math.sin(2 * t); // 正面停久一點、側面轉快一點
      const h = c.y || 0, y = h + COIN_R * s + ((big ? 0.2 : 0.1) + 0.045 * Math.sin(time * 3.1 + ph * 2)) * Math.min(1, s), cy = Math.cos(w) * s, sy = Math.sin(w) * s, ct = 0.921, st = -0.389, o = i * 16; // 整枚往後仰約 23 度，斜上方的鏡頭看得到更多正面
      A[o] = cy; A[o + 1] = st * sy; A[o + 2] = -ct * sy; A[o + 3] = 0; A[o + 4] = 0; A[o + 5] = ct * s; A[o + 6] = st * s; A[o + 7] = 0;
      A[o + 8] = sy; A[o + 9] = -st * cy; A[o + 10] = ct * cy; A[o + 11] = 0; A[o + 12] = c.x; A[o + 13] = y; A[o + 14] = c.z; A[o + 15] = 1;
      B[i] = big; const f = i * 4, gl = Math.sin(time * 1.9 + c.x * 12.7 + c.z * 7.3 + i * 0); P[f] = c.x; P[f + 1] = y; P[f + 2] = c.z; P[f + 3] = s; Q[f] = h - (c.floor || 0); Q[f + 1] = smooth(big ? 0.72 : 0.9, 1, gl); Q[f + 2] = big; Q[f + 3] = c.floor || 0;
    }
    this.m.count = n; this.m.visible = this.e.visible = n > 0; this.e.geometry.instanceCount = n; if (!n) return;
    for (const a of [this.m.instanceMatrix, this.iB, this.iP, this.iQ]) a.needsUpdate = true;
  }
  dispose() { this.g.parent?.remove(this.g); this.m.geometry.dispose(); this.m.material.dispose(); this.m.dispose(); this.e.geometry.dispose(); this.e.material.dispose(); }
}

// ═════════ 道具：共同的外殼 ═════════
class Prop { constructor() { this.g = new T.Group(); this.ph = (Prop.n = (Prop.n + 0.618) % 1) * 20; } update() {} dispose() { this.g.parent?.remove(this.g); giveBack(this.pm); this.pm = null; } }
Prop.n = 0;

const sphere = () => once('sphere', () => new T.SphereGeometry(1, 48, 32));

// ───────── 道具泡泡 ─────────
export class Bubble extends Prop {
  constructor() {
    super(); this.box = hard(once('gift', () => {
      const p = new Parts(), pk = '#ff4f9f', ye = '#ffe552', s = 0.4;
      p.add(G.box(s, 0.29, s, 0.045, 3), mx(0, -0.06, 0), pk, { r: 0.35, e: 0.12, ao: 0.25 }).add(G.box(s + 0.06, 0.1, s + 0.06, 0.04, 3), mx(0, 0.115, 0), '#ff77b8', { r: 0.3, e: 0.12 });
      p.add(G.box(0.1, 0.3, s + 0.022, 0.02), mx(0, -0.06, 0), ye, { e: 0.2 }).add(G.box(s + 0.022, 0.3, 0.1, 0.02), mx(0, -0.06, 0), ye, { e: 0.2 }).add(G.box(0.11, 0.106, s + 0.082, 0.03), mx(0, 0.117, 0), ye, { e: 0.2 }).add(G.box(s + 0.082, 0.106, 0.11, 0.03), mx(0, 0.117, 0), ye, { e: 0.2 });
      for (const q of [-1, 1]) p.add(G.tor(0.075, 0.034, 10, 20), mx(q * 0.095, 0.235, 0, 0, 0, q * 0.5, 1.15, 0.8, 1.2), ye, { e: 0.2 }); p.add(G.ball(0.05, 14, 10), mx(0, 0.2, 0), '#ffd21f', { e: 0.2 });
      return p.done();
    }));
    this.film = veil(sphere(), once('bubble', () => glass(`
      vec3 n = normalize(vN), v = normalize(vV); float nv = saturate(dot(n, v)), f = 1. - nv;
      float w = f * 1.15 + .13 * sin(vO.y * 4. + uTime * .8 + 1.7 * sin(vO.x * 2.6 + uTime * .55)) + .1 * sin(vO.z * 5. - uTime * .6);
      vec3 ir = .5 + .5 * cos(6.28318 * (w + vec3(.02, .36, .68))); ir = mix(vec3(dot(ir, vec3(.33))), ir, 1.35); ir = max(ir, 0.);
      float rimA = pow(f, 2.1), line = smoothstep(.70, .86, f);
      vec3 c = mix(ir * 1.05 + .08, mix(${lin('#5b7dff')}, ir, .62), rimA); float a = .07 + .62 * rimA + .3 * line; a = min(a, .96);
      vec2 h = n.xy - vec2(-.47, .55); float ca = .72, sa = .69; h = vec2(ca * h.x + sa * h.y, -sa * h.x + ca * h.y); float win = smoothstep(1.12, .8, length(h / vec2(.24, .115)));
      float arc = smoothstep(.055, .0, abs(length(n.xy) - .80)) * smoothstep(.72, .97, dot(normalize(n.xy + 1e-4), normalize(vec2(.62, -.78))));
      float edge = smoothstep(.86, .97, f);
      gl_FragColor = vec4(c * a + vec3(1.5) * win + vec3(.75, .85, .95) * arc + vec3(.55, .6, .7) * edge, min(1., a + win * .8 + arc * .4));`,
      { vs: 'float ww = .011 * (sin(p.y * 4. + uTime * 2.6 + uA.y) + sin(p.x * 5. - uTime * 2.1 + uA.y)); p *= 1. + ww;' })), 6);
    this.film.userData.A.y = this.ph; this.sh = blob(0.5, 0.34); this.in = new T.Group(); this.in.add(this.box, this.film); this.g.add(this.in, this.sh);
  }
  update(dt, time, s = NONE) {
    const k = s.k ?? 1, t = time + this.ph, b = 0.05 * Math.sin(t * 1.9), w = 0.035 * Math.sin(t * 3.1), z = Math.max(0.0001, back(k)); this.g.visible = k > 0.001;
    this.in.scale.setScalar(z); this.in.position.y = b; this.film.scale.set(0.5 * (1 + w), 0.5 * (1 - w), 0.5 * (1 + w * 0.6)); this.box.rotation.set(0.12 * Math.sin(t * 1.3), t * 1.1, 0.12 * Math.cos(t * 1.1)); this.box.position.y = 0.02 * Math.sin(t * 2.3);
    this.sh.position.y = 0.02 - this.g.position.y; this.sh.scale.set(0.52 * z, 1, 0.5 * z);
  }
}

// ───────── 果凍 ─────────
const shear = (o, sx, sz, xz, y) => { o.matrix.set(xz, sx, 0, 0, 0, y, 0, 0, 0, sz, xz, 0, 0, 0, 0, 1); o.matrixWorldNeedsUpdate = true; };
export class Jelly extends Prop {
  constructor() {
    super(); this.body = hard(once('jellyG', () => {
      const pr = [[0.405, 0], [0.425, 0.05], [0.405, 0.13], [0.37, 0.24], [0.33, 0.35], [0.29, 0.415], [0.21, 0.445], [0.1, 0.45], [0.0005, 0.45]].map(p => new T.Vector3(p[0], p[1], 0)), cv = new T.CatmullRomCurve3(pr);
      return new Parts().add(surf(80, 22, (u, v, o) => { cv.getPoint(v, o); const a = u * TAU, r = o.x * (1 + 0.052 * Math.cos(a * 10) * smooth(0.46, 0.36, o.y)); o.set(Math.sin(a) * r, o.y, -Math.cos(a) * r); }), null, '#ff2f86', { r: 0.12, top: '#ff62a8' }).done();
    }), once('jellyM', () => solid('jelly', { transparent: true, vs: 'transformed.xz *= 1. + .018 * sin(position.y * 16. - uTime * 9.);', fsN: `{ float f = pow(1. - saturate(dot(normal, normalize(vViewPosition))), 1.6); diffuseColor.a = mix(.74, .97, f); totalEmissiveRadiance += diffuseColor.rgb * (.24 + .5 * f) + ${lin('#ff9ac4')} * .22 * smoothstep(.2, .0, vO.y); }` })));
    this.body.renderOrder = 2; this.body.receiveShadow = false;
    this.top = hard(once('jellyT', () => {
      const p = new Parts(), cr = '#fff3dc'; p.add(G.lathe([[0.001, 0.125], [0.05, 0.11], [0.1, 0.07], [0.135, 0.02], [0.13, -0.01], [0.001, -0.02]], 24), mx(0, 0.45, 0), cr, { r: 0.6, e: 0.1 });
      for (let i = 0; i < 7; i++) p.add(G.ball(0.052, 14, 10), mx(Math.sin(i / 7 * TAU) * 0.112, 0.462, Math.cos(i / 7 * TAU) * 0.112), cr, { r: 0.6, e: 0.1 });
      p.add(G.ball(0.112, 24, 18), mx(0, 0.635, 0, 0, 0, 0, 1, 0.94, 1), '#e8112d', { r: 0.12, e: 0.12 }).add(tube([[0, 0.72, 0], [0.02, 0.8, 0], [0.09, 0.88, -0.01]], 0.017, 10, 7), null, '#3f9a45', { r: 0.5 }).add(G.ball(0.026, 10, 8), mx(0.09, 0.88, -0.01), '#3f9a45', { r: 0.5 }); return p.done();
    }));
    this.plate = hard(once('jellyP', () => new Parts().add(G.lathe([[0.001, 0.028], [0.36, 0.028], [0.43, 0.045], [0.485, 0.07], [0.5, 0.062], [0.47, 0.03], [0.4, 0.004], [0.001, 0.004]], 48), null, '#eafcff', { r: 0.2 }).add(G.tor(0.487, 0.017, 8, 56), mx(0, 0.066, 0, PI / 2), '#35bfe0', { r: 0.25 }).done()));
    this.wob = new T.Group(); this.wob.position.y = 0.03; for (const m of [this.body, this.top]) m.matrixAutoUpdate = false; this.wob.add(this.body, this.top); this.g.add(this.plate, this.wob);
  }
  update(dt, time, s = NONE) {
    const k = s.k ?? 1, h = s.hit || 0, t = time + this.ph, z = Math.max(0.0001, back(k)); this.g.visible = k > 0.001; this.g.scale.setScalar(z);
    const q = 0.045 * Math.sin(t * 6.4) + 0.3 * h * Math.sin(time * 27), y = 1 + q, w = 1 / Math.sqrt(Math.max(0.4, y)), sx = 0.07 * Math.sin(t * 4.7) + 0.5 * h * Math.sin(time * 21), sz = 0.05 * Math.cos(t * 5.3) + 0.35 * h * Math.cos(time * 24);
    shear(this.body, sx, sz, w, y); shear(this.top, sx, sz, 1 + h * 0.1, y);
  }
}

// ───────── 毛線球 ─────────
export class Yarn extends Prop {
  constructor() {
    super(); this.ball = hard(once('yarnG', () => {
      const p = new Parts(), R = 0.3, w = 0.042; p.add(G.ball(R + 0.004, 28, 20), null, '#a3122a', { r: 0.9 });
      // 每一束是幾條平行的毛線（只做露在外面的半圈截面），不同方向的束一層一層疊上去
      const band = (rx, ry, rz, lats, lift, c) => { for (const la of lats) { const a = la, rr = (R + lift) * Math.cos(a), y = (R + lift) * Math.sin(a); p.add(surf(44, 5, (u, v, o) => { const f = lerp(1.75, -1.75, v), q = rr + w * Math.cos(f + a * 0) * Math.cos(a) - w * Math.sin(f) * Math.sin(a), h = y + w * Math.cos(f) * Math.sin(a) + w * Math.sin(f) * Math.cos(a), an = -u * TAU; o.set(Math.cos(an) * q, h, Math.sin(an) * q); }), mx(0, 0, 0, rx, ry, rz), c, { r: 0.85, e: 0.08 }); } };
      const L = n => Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * 0.225);
      band(0.2, 0, 0.1, L(9), 0, '#f03a45'); band(PI / 2 + 0.25, 0.3, 0.5, L(5), 0.012, '#ff5a55'); band(0.5, 0.2, PI / 2 - 0.25, L(4), 0.02, '#e32a3c'); band(-0.85, 0.5, 0.75, L(2), 0.046, '#fff0dc'); return p.done();
    }), once('yarnM', () => solid('yarn', { rim: 1.6 })));
    this.ball.scale.setScalar(0.425 / 0.38);
    this.tail = hard(once('yarnT', () => new Parts().add(tube([[0, 0.16, -0.27], [0.03, 0.02, -0.41], [0.08, -0.2, -0.5], [0.05, -0.3, -0.66], [-0.1, -0.305, -0.84], [0.04, -0.305, -1.04], [0.14, -0.3, -1.2]], 0.056, 44, 9), null, '#ff5a55', { r: 0.85, e: 0.08 }).add(G.ball(0.085, 14, 11), mx(0.14, -0.265, -1.2), '#fff0dc', { r: 0.85, e: 0.08 }).done()), once('yarnTM', () => solid('yarnT', { vs: 'transformed.x += sin(position.z * 7. + uTime * 11.) * .11 * smoothstep(-.4, -1.1, position.z);' })));
    this.tail.scale.setScalar(0.425 / 0.35); this.g.add(this.ball, this.tail);
  }
  update(dt, time, s = NONE) { this.ball.rotation.x = s.roll || 0; const k = s.k ?? 1; this.g.visible = k > 0.001; this.g.scale.setScalar(Math.max(0.0001, back(k))); }
}

// ───────── 彩紙炸彈 ─────────
export class Popper extends Prop {
  constructor() {
    super(); this.pm = borrow('popper', u => solid('popper', { u, fsHead: 'uniform vec4 uA;', // uA：x 閃光 0～1、y 引信
      fs: `if (vP.w > .5) { float an = atan(vO.z, vO.x), s = sin(an * 4. + vO.y * 7.5), px = fwidth(s) * .75 + .02; diffuseColor.rgb = mix(${lin('#f0283a')}, ${lin('#fff4e2')}, smoothstep(-px, px, s)); }`,
      fsN: `if (vP.w > .5) { diffuseColor.rgb = mix(diffuseColor.rgb, ${lin('#c40010')}, 1. - pow(1. - uA.x, 2.6)); totalEmissiveRadiance += vec3(1., .0, .0) * uA.x * (.12 + .22 * uA.y); roughnessFactor = mix(roughnessFactor, .5, uA.x); }` }));
    this.ball = hard(once('popG', () => {
      const p = new Parts(), rb = '#22b8c9', nv = '#33457e'; p.add(G.ball(0.4, 48, 36), mx(0, 0.4, 0), '#ffffff', { r: 0.22, w: 1, e: 0.06 }); // 斜紋在著色器裡畫，原點在球底
      p.add(surf(56, 8, (u, v, o) => { const a = u * TAU, f = v * TAU, q = 0.402 + 0.018 * Math.cos(f); o.set(Math.cos(a) * q, 0.4 + 0.062 * Math.sin(f), Math.sin(a) * q); }), null, rb, { r: 0.3, e: 0.1 }); // 腰上一圈緞帶
      for (const q of [-1, 1]) p.add(G.tor(0.085, 0.04, 10, 24), mx(q * 0.115, 0.44, 0.41, 0, q * 0.35, q * 0.35, 1.2, 0.85, 1.1), rb, { r: 0.3, e: 0.12 }).add(G.box(0.085, 0.2, 0.035, 0.016), mx(q * 0.07, 0.29, 0.42, 0.25, 0, q * 0.35), '#1a9cb0', { r: 0.3, e: 0.1 }); p.add(G.ball(0.062, 16, 12), mx(0, 0.43, 0.43), '#5fe0e6', { r: 0.3, e: 0.1 });
      p.add(G.lathe([[0.001, 0.86], [0.1, 0.86], [0.125, 0.845], [0.135, 0.8], [0.15, 0.76], [0.001, 0.74]], 28), null, nv, { r: 0.35 }).add(tube([[0, 0.84, 0], [0.01, 0.94, 0], [0.08, 1.02, 0], [0.17, 1.03, 0]], 0.028, 16, 8), null, '#e6c08a', { r: 0.8, e: 0.1 }); return p.done();
    }), this.pm);
    this.sp = veil(once('sq', () => new T.PlaneGeometry(1, 1)), once('spark', () => glass(`vec2 q = vUv * 2. - 1.; float r = length(q), px = fwidth(r), n = (atan(q.y, q.x) + uA.x) / 6.28318 * 8., w = abs(fract(n) - .5) * 2., R = .36 + (.42 + .2 * sin(floor(n) * 5. + uA.x * 3.)) * (1. - w); float a = smoothstep(px, -px, (r - R) * .5), b = smoothstep(px, -px, (r - R * .62) * .5); gl_FragColor = vec4(mix(vec3(1.15, .32, .01), vec3(2.0, 1.55, .45), b) * a, a);`, { fsHead: GLINT, vsHead: 'uniform vec2 uPx;', vs: '', m: {} })), 7);
    this.dz = veil(flat(), once('danger', () => glass(`vec2 q = vUv * 2. - 1.; float r = length(q), px = fwidth(r), an = atan(q.y, q.x) / 6.28318, w = uA.z; float in1 = smoothstep(1., 1. - px * 1.5, r);
      float st = smoothstep(-.2, .2, sin((an * 28. + uTime * .5) * 6.28318)); float bd = smoothstep(1. - w - px, 1. - w, r) * in1; vec3 c = mix(${lin('#f0283a')}, ${lin('#fff4e2')}, st); float a = max(bd * .92, in1 * (.12 + .3 * uA.x) * (.55 + .45 * smoothstep(uA.y + .02, uA.y - .02, r))) * uA.w; gl_FragColor = vec4(mix(${lin('#ff3b30')}, c, bd) * a, a);`, { m: DECAL })), 1); this.dz.position.y = 0.025;
    this.sh = blob(0.5, 0.5); this.in = new T.Group(); this.in.add(this.ball, this.sp); this.g.add(this.in, this.dz, this.sh);
  }
  update(dt, time, s = NONE) { // r（選填）：在地上畫出爆炸範圍的紅白圈
    const f = sat(s.fuse || 0), k = s.k ?? 1, beat = f * (3 + 5.5 * f * f), b = f > 0 ? 0.5 - 0.5 * Math.cos(beat * TAU) : 0, A = this.pm.userData.A; this.g.visible = k > 0.001; A.set(b * (0.6 + 0.4 * f), f, 0, 0);
    const z = back(k) * (1 + 0.3 * f * f + 0.09 * b * f), j = smooth(0.7, 1, f) * 0.03; this.in.scale.set(Math.max(0.0001, z * (1 + 0.05 * b)), Math.max(0.0001, z * (1 - 0.04 * b)), Math.max(0.0001, z * (1 + 0.05 * b))); this.in.position.set(Math.sin(time * 71) * j, 0, Math.cos(time * 63) * j);
    this.sh.scale.set(0.52 * z, 1, 0.5 * z); this.sh.position.y = 0.028 - this.g.position.y; this.sp.position.set(0.18, 1.04, 0.02); this.sp.scale.setScalar(0.3 + 0.07 * Math.sin(time * 37) + 0.3 * f); this.sp.userData.A.x = time * 9; this.sp.quaternion.copy(FACE.q);
    this.dz.visible = !!s.r; if (s.r) { this.dz.scale.set(s.r, 1, s.r); this.dz.userData.A.set(b * f, f, 0.13 / s.r, sat(k)); this.dz.position.y = 0.025 - this.g.position.y; }
  }
}
// 面向鏡頭的角度：比賽鏡頭固定，預設用俯角 39 度；Sparks 每格會用真正的鏡頭更新
const FACE = { q: new T.Quaternion().setFromEuler(new T.Euler(-0.68, 0, 0)) };

// ───────── 泡泡糖護罩 ─────────
export class Gum extends Prop {
  constructor() {
    super(); this.m = veil(sphere(), once('gum', () => glass(`
      vec3 n = normalize(vN), v = normalize(vV); float f = 1. - saturate(dot(n, v)), rimA = pow(f, 2.4);
      float fl = vn(vO.xy * 2.2 + vec2(uTime * .35, -uTime * .22) + vO.z), fl2 = vn(vO.zy * 3. - uTime * .3 + 7.);
      float bands = smoothstep(.55, .8, fl) * .5 + smoothstep(.6, .8, fl2) * .3;
      vec3 c = mix(${lin('#ff74b8')}, ${lin('#ff3f9e')}, rimA) * 1.12; float a = .08 + .68 * rimA + .16 * smoothstep(.80, .94, f) + bands * .13;
      vec2 h = n.xy - vec2(-.44, .56); h = vec2(.72 * h.x + .69 * h.y, -.69 * h.x + .72 * h.y); float win = smoothstep(1.12, .78, length(h / vec2(.25, .11))), dot2 = smoothstep(.055, .035, length(n.xy - vec2(-.68, .26)));
      float arc = smoothstep(.06, .0, abs(length(n.xy) - .82)) * smoothstep(.75, .97, dot(normalize(n.xy + 1e-4), normalize(vec2(.6, -.8))));
      vec3 add = vec3(1.35, 1.2, 1.3) * max(win, dot2) + vec3(.8, .5, .65) * arc + vec3(.55, .2, .38) * smoothstep(.88, .98, f);
      if (uA.y > .5) { float hole = vn(vO.xy * 5. + vO.z * 4.) * .55 + vn(vO.zx * 9.) * .45; float cut = uA.x * 1.15 - .08; if (hole > cut) discard; float br = smoothstep(cut - .12, cut, hole); a = max(a, br * .95); c = mix(c, ${lin('#ffc2e0')} * 1.25, br); }
      gl_FragColor = vec4(c * a + add * (uA.y > .5 ? uA.x : 1.), min(1., a + win * .7)); `,
      { vs: 'float ww = .016 * (sin(p.y * 5. + uTime * 3. + uA.z) + sin(p.x * 6. - uTime * 2.4 + uA.z)); p *= 1. + ww;' })), 8); this.g.add(this.m); this.last = 0; this.pop = 0; this.wv = 0;
  }
  update(dt, time, s = NONE) {
    const k = sat(s.k ?? 1); if (k < this.last - 1e-5) this.pop = 1; else if (k > this.last + 1e-5 || k >= 1) this.pop = 0; this.last = k; this.g.visible = k > 0.001; const w = 0.02 * Math.sin(time * 2.7 + this.ph);
    const z = 0.95 * (this.pop ? 1 + 0.22 * (1 - k) : Math.max(0.0001, back(k))); this.m.scale.set(z * (1 + w), z * (1 - w), z * (1 + w)); this.m.position.y = this.pop ? 0.7 : lerp(0.95, 0.7, k); this.m.userData.A.set(k, this.pop, this.ph, 0);
  }
}

// ───────── 磁鐵 ─────────
export class Magnet extends Prop {
  constructor() {
    super(); this.mag = hard(once('magG', () => {
      const p = new Parts(), R = 0.215, r = 0.098, red = '#f5293b'; // 開口朝下的 U
      const pts = []; for (let i = 0; i <= 14; i++) { const a = PI - (i / 14) * PI; pts.push([Math.cos(a) * R, Math.sin(a) * R + 0.02, 0]); } pts.unshift([-R, -0.17, 0]); pts.push([R, -0.17, 0]);
      const cv = new T.CatmullRomCurve3(pts.map(q => new T.Vector3(...q))); p.add(new T.TubeGeometry(cv, 48, r, 16), null, red, { r: 0.24, e: 0.12 });
      for (const q of [-1, 1]) p.add(G.lathe([[0.001, 0], [r * 0.8, 0], [r * 1.1, 0.022], [r * 1.1, 0.15], [r * 1.0, 0.172], [0.001, 0.165]], 24), mx(q * R, -0.3, 0), '#fff8ea', { r: 0.22, m: 0, e: 0.14 }); return p.done();
    }));
    this.arc = veil(once('magA', () => new T.PlaneGeometry(0.9, 0.42)), once('magAM', () => glass(`vec2 q = (vUv - .5) * vec2(.9, .42); float a = 0.; for (int i = 0; i < 3; i++) { float t = fract(uTime * 1.3 + float(i) / 3.), y = .21 - t * .4; float w = .30 * (1. - t * .15); float d = abs(q.y - y - .05 * cos(q.x * 9.)); a += smoothstep(.024, .010, d) * smoothstep(w + .01, w - .02, abs(q.x)) * sin(t * 3.14159); } a = min(a, 1.) * uA.x; gl_FragColor = vec4(vec3(1.5, 1.35, .7) * a, a * .8);`, { m: { side: T.DoubleSide } })), 7);
    this.pull = veil(flat(), once('pull', () => glass(`
      vec2 q = vUv * 2. - 1.; float r = length(q), an = atan(q.y, q.x), px = fwidth(r), a = 0.;
      for (int i = 0; i < 3; i++) { float t = fract(uTime * .55 + float(i) / 3.), R = 1. - t * .86, w = mix(.030, .014, t); a = max(a, (smoothstep(w + px, w, abs(r - R))) * smoothstep(0., .18, t) * smoothstep(1., .75, t)); }
      float s = fract(an / 6.28318 * 12.) - .5, t2 = fract(r * 2.4 + uTime * 1.1); float ch = abs(s) * r * 2.4; // 往內跑的小箭頭
      float d = abs(t2 - .4 - ch * .9); float arw = smoothstep(.11, .07, d) * smoothstep(.19, .15, ch) * smoothstep(.22, .4, r) * smoothstep(.98, .8, r);
      float fill = smoothstep(1., .96, r) * (.06 + .09 * r); float ed = smoothstep(.018 + px, .018, abs(r - .98));
      float A = max(max(a * .52, arw * .7), max(fill, ed * .5)) * uA.x; vec3 c = mix(${lin('#ff4d78')}, ${lin('#fff2f0')}, max(arw, 0.) * .85); gl_FragColor = vec4(c * A, A);`, { m: DECAL })), 1);
    this.pull.scale.set(3.2, 1, 3.2); this.top = new T.Group(); this.top.add(this.mag, this.arc); this.arc.position.y = -0.47; this.g.add(this.top, this.pull);
  }
  update(dt, time, s = NONE) {
    const k = s.k ?? 1, t = time + this.ph; this.g.visible = k > 0.001; this.top.position.y = 2.12 + 0.05 * Math.sin(t * 3); this.top.scale.setScalar(Math.max(0.0001, back(k) * 1.4)); this.mag.rotation.y = 0.75 * Math.sin(t * 1.6); this.mag.rotation.x = -0.28; this.arc.rotation.x = -0.35; this.arc.rotation.y = 0; this.arc.userData.A.x = k;
    this.pull.position.y = 0.022 - this.g.position.y; this.pull.userData.A.x = k; const z = 3.2 * lerp(0.6, 1, easeOut(k)); this.pull.scale.set(z, 1, z);
  }
}

// ───────── 打雷雲 ─────────
const zig = (pts, w) => { // 折線變成一條兩頭尖的帶子（XY 平面）；回傳多邊形
  const L = [], R = [], n = pts.length; for (let i = 0; i < n; i++) { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, q = w(i / (n - 1)); L.push([pts[i][0] - dy / l * q, pts[i][1] + dx / l * q]); R.push([pts[i][0] + dy / l * q, pts[i][1] - dx / l * q]); }
  const p = [], add = (a, b, c) => p.push(...a, 0, ...b, 0, ...c, 0); for (let i = 0; i < n - 1; i++) { add(L[i], R[i], R[i + 1]); add(L[i], R[i + 1], L[i + 1]); } return p;
};
export class Cloud extends Prop {
  constructor() {
    super(); this.pm = borrow('cloud', u => solid('cloud', { u, rim: 1.5, vsHead: 'uniform vec4 uA;', vs: 'if (vP.w < .5) transformed *= 1. + .022 * sin(uTime * 2.6 + position.x * 7. + position.z * 5.);', fsHead: 'uniform vec4 uA;', // uA：x 蓄電、y 閃白
      fs: `if (vP.w < .5) diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * ${lin('#6b6a96')} * 1.25, uA.x * .85);`, fsN: 'if (vP.w < .5) totalEmissiveRadiance += vec3(1.0, .98, .72) * uA.y + vec3(.9, .8, .3) * uA.z * smoothstep(.12, -.2, vO.y);' }));
    this.puff = hard(once('cloudG', () => {
      const p = new Parts(), c = '#8089b3', t = '#c3cbe6', L = [[0, 0.02, 0, 0.36], [-0.36, -0.05, 0.02, 0.27], [0.37, -0.06, 0, 0.26], [-0.19, 0.17, -0.05, 0.27], [0.2, 0.2, -0.04, 0.25], [-0.16, -0.06, 0.24, 0.24], [0.19, -0.05, 0.23, 0.23], [0.02, -0.02, -0.27, 0.27], [-0.58, -0.11, 0, 0.16], [0.59, -0.12, 0.02, 0.15]];
      for (const [x, y, z, r] of L) p.add(new T.SphereGeometry(r, 22, 15), mx(x, y, z, 0, 0, 0, 1, 0.88, 1), c, { r: 0.7, top: t, ao: 0.2, e: 0.05 });
      for (const q of [-1, 1]) p.add(G.ball(0.085, 20, 14), mx(q * 0.16, 0.05, 0.43, -0.35, q * 0.25, 0, 1, 1.05, 0.55), '#fff8ea', { r: 0.25, w: 1, e: 0.25 }).add(G.ball(0.046, 14, 10), mx(q * 0.145, 0.045, 0.478, -0.35, 0, 0, 1, 1.1, 0.5), '#1b2440', { r: 0.2, w: 1 }).add(G.cap(0.026, 0.14, 5, 8), mx(q * 0.165, 0.165, 0.455, -0.4, 0, PI / 2 + q * 0.42), '#1b2440', { r: 0.4, w: 1 }); // 氣呼呼的臉
      p.add(tube([[-0.07, -0.13, 0.475], [-0.035, -0.095, 0.487], [0.035, -0.095, 0.487], [0.07, -0.13, 0.475]], 0.021, 12, 7), null, '#1b2440', { w: 1 }); return p.done();
    }), this.pm);
    this.arc = veil(once('cloudA', () => {
      const r = rng32(5), pos = [], ph = [], nor = []; for (let k = 0; k < 9; k++) { const a = (k / 9) * TAU + 0.35, R = 0.62 + 0.1 * r(), pts = [[0, 0.02]]; let x = 0, y = 0; for (let i = 0; i < 4; i++) { x += (i % 2 ? -1 : 1) * (0.07 + 0.04 * r()); y -= 0.085 + 0.03 * r(); pts.push([x, y]); }
        const g = zig(pts, t => 0.034 * (1 - t) + 0.004); for (let i = 0; i < g.length; i += 3) { V1.set(g[i], g[i + 1], g[i + 2]).applyEuler(E1.set(0, 0, Math.sin(a) * 1.15)); pos.push(V1.x + Math.sin(a) * R, V1.y - 0.13 + 0.12 * Math.cos(k * 2.3), V1.z + Math.cos(a) * R * 0.72); ph.push(k); nor.push(0, 0, 1); } }
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(ph.flatMap(v => [v, 0]), 2)); return g;
    }), once('cloudAM', () => glass('gl_FragColor = vec4(vec3(3.2, 2.2, .25), 1.);', { m: { side: T.DoubleSide }, vsHead: 'float hh(float n){ return fract(sin(n * 12.9898) * 43758.5453); }', vs: 'float b = floor(uTime * 13.); if (hh(uv.x * 3.7 + b * 1.31) > uA.x * .62) p *= 0.;' })), 6);
    this.sh = blob(0.75, 0.3); this.top = new T.Group(); this.top.add(this.puff, this.arc); this.g.add(this.top, this.sh);
  }
  update(dt, time, s = NONE) {
    const c = sat(s.charge || 0), z = sat(s.zap || 0), k = s.k ?? 1, t = time + this.ph, j = c * c * 0.025; this.g.visible = k > 0.001; const flick = c > 0.35 ? (Math.sin(Math.floor(time * 13) * 78.233) * 43758.5 % 1 + 1) % 1 : 0; this.pm.userData.A.set(c * (1 - z), z, flick > 0.6 ? c * 0.9 : 0, 0); this.arc.visible = c > 0.12 || z > 0.2; this.arc.userData.A.x = Math.max(c, z * 1.6);
    this.top.position.set(0.05 * Math.sin(t * 1.3) + Math.sin(time * 67) * j, 2.1 + 0.05 * Math.sin(t * 2.2), Math.cos(time * 59) * j); const q = Math.max(0.0001, back(k)) * (1 + 0.08 * c + 0.14 * z); this.top.scale.set(q * (1 + 0.05 * z), q * (1 - 0.06 * c + 0.05 * z), q); this.sh.position.y = 0.02 - this.g.position.y; this.sh.userData.A.x = 0.34 * k * (0.5 + 0.5 * c);
  }
}

// ───────── 皇冠 ─────────
function crownGeo(dia) {
  const p = new Parts(), gold = dia ? '#eef3ff' : '#ffbe14', gm = { m: 0.75, r: dia ? 0.16 : 0.24, e: dia ? 0.1 : 0.22 }, N = 5, H = a => 0.17 + 0.215 * (1 - Math.abs(((((a / TAU) * N) % 1) + 1) % 1 * 2 - 1)) ** 0.92;
  const R = y => 0.292 + 0.17 * y, prof = v => (v < 0.44 ? [v / 0.44, 0.018] : v < 0.56 ? [1, lerp(0.018, -0.018, (v - 0.44) / 0.12)] : [1 - (v - 0.56) / 0.44, -0.018]);
  p.add(surf(100, 12, (u, v, o) => { const a = -u * TAU, h = H(a + PI / N), [t, d] = prof(v), y = t * h + (v > 0.45 && v < 0.55 ? 0.012 : 0), r = R(y) + d; o.set(Math.sin(a) * r, 0.03 + y, Math.cos(a) * r); }), null, gold, { ...gm, top: dia ? '#ffffff' : '#ffdc4a' });
  p.add(G.tor(0.318, 0.021, 10, 56), mx(0, 0.165, 0, PI / 2), dia ? '#ffd23f' : '#ffd84a', gm);
  const gems = dia ? ['#8fe3ff', '#dff6ff', '#8fe3ff', '#dff6ff', '#8fe3ff'] : ['#ff2f4f', '#2fa8ff', '#33d17a', '#b06bff', '#ff7a1a'];
  for (let i = 0; i < N; i++) { const a = (i / N) * TAU, s = Math.sin(a), c = Math.cos(a), r = R(0.4); // 第一個尖角朝 +Z
    p.add(G.ball(0.052, 18, 14), mx(s * r, 0.435, c * r), dia ? '#ffd84a' : '#ffe27a', gm);
    const g = new T.OctahedronGeometry(dia ? 0.082 : 0.07, dia ? 0 : 1); p.add(g, mx(s * (R(0.2) + 0.02), 0.262, c * (R(0.2) + 0.02), 0, a, 0, 0.92, 1.2, 0.62), gems[i], { r: 0.08, e: dia ? 0.75 : 0.45 });
    const b = a + PI / N; p.add(G.ball(0.029, 14, 10), mx(Math.sin(b) * 0.334, 0.113, Math.cos(b) * 0.334), dia ? '#9fe8ff' : '#fff3dc', { r: 0.12, e: 0.3 }).add(G.ball(0.029, 14, 10), mx(s * 0.334, 0.113, c * 0.334), dia ? '#ffffff' : '#fff3dc', { r: 0.12, e: 0.3 }); }
  if (dia) p.add(new T.OctahedronGeometry(0.1, 0), mx(0, 0.36, 0, 0, 0, 0, 1, 1.25, 1), '#a8ecff', { r: 0.05, e: 0.9 });
  p.add(G.ball(0.285, 32, 20), mx(0, 0.1, 0, 0, 0, 0, 1, 0.62, 1), dia ? '#3558e8' : '#d92558', { r: 0.95, e: 0.05 }); // 裡面的絨布
  for (let i = 0; i < 18; i++) { const a = (i / 18) * TAU; p.add(new T.SphereGeometry(0.064, 11, 8), mx(Math.sin(a) * 0.312, 0.045, Math.cos(a) * 0.312, 0, a, 0, 1.05, 0.85, 0.8), '#fff3dc', { r: 0.95, e: 0.08 }); }
  return p.done();
}
export class Crown extends Prop {
  constructor() {
    super(); this.a = hard(once('crownA', () => crownGeo(false))); this.b = hard(once('crownB', () => crownGeo(true)));
    this.st = veil(once('crownS', () => {
      const g = new T.BufferGeometry(), p = [], n = [], uv = [], id = [], r = rng32(9); for (let i = 0; i < 9; i++) { const a = i * 2.4 + 0.3, y = i % 2 ? 0.44 : 0.24, R = i % 2 ? 0.37 : 0.42; for (const [x, z] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { p.push(Math.sin(a) * R, y, Math.cos(a) * R); n.push(i / 9, 0.7 + r() * 0.6, i); uv.push(x, z); } id.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3); }
      g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(id); return g;
    }), once('crownSM', () => new T.ShaderMaterial({ transparent: true, depthWrite: false, premultipliedAlpha: true, fog: false, uniforms: { uTime: SHARED.uTime, uA: { value: new T.Vector4() }, uC: { value: new T.Color() }, uC2: { value: new T.Color() } },
      vertexShader: 'uniform float uTime; uniform vec4 uA; varying vec2 q; varying float k; void main(){ q = uv * 2. - 1.; float t = fract(uTime * uA.y * normal.y + normal.x * 7.3); k = normal.z < uA.z ? smoothstep(0., .18, t) * smoothstep(.45, .2, t) : 0.; vec4 m = modelViewMatrix * vec4(position, 1.); m.xy += q * k * uA.x; m.z += .12; gl_Position = projectionMatrix * m; }', fragmentShader: `uniform vec3 uC; varying vec2 q; varying float k; ${GLINT} void main(){ float g = glint(q); gl_FragColor = vec4(uC * g, saturate(g) * .55 * k); }` })), 9);
    this.st.userData.C = new T.Color();
    this.ray = veil(once('ray', () => new T.CylinderGeometry(0.62, 0.5, 1.9, 40, 1, true).translate(0, 0.95, 0)), once('rayM', () => glass(`float y = saturate(vUv.y), f = pow(abs(dot(normalize(vN), normalize(vV))), 1.5), a = pow(1. - y, 1.7) * (.34 + .26 * sin(vUv.x * 6.28318 * 9. + uTime * 1.6) * sin(vUv.x * 6.28318 * 4. - uTime)) * smoothstep(.05, .7, f) * uA.x; gl_FragColor = vec4(uC * a, a * .42);`, { m: { side: T.DoubleSide } })), 5); this.ray.userData.C = new T.Color();
    this.halo = veil(flat(), once('haloM', () => glass(`vec2 q = vUv * 2. - 1.; float r = length(q), an = atan(q.y, q.x), px = fwidth(r); float t = fract(uTime * .7), R = .5 + .42 * t;
      float ring = smoothstep(.045 + px, .045, abs(r - .52)), w = smoothstep(.03 + px, .03, abs(r - R)) * (1. - t), g = smoothstep(.95, .3, r) * .28, sw = abs(fract(an / 6.28318 * 10. + uTime * .15) - .5) * 2., ry = smoothstep(px, -px, (r - .54 - .42 * (1. - sw)) * .4) * step(.5, r) * .75; float a = max(max(ring * .95, w * .8), max(g, ry)) * uA.x; gl_FragColor = vec4(uC * (1. + .3 * ring) * a, a);`, { m: DECAL })), 1); this.halo.userData.C = this.ray.userData.C; this.halo.scale.set(0.95, 1, 0.95);
    this.in = new T.Group(); this.in.add(this.a, this.b, this.st); this.g.add(this.in, this.ray, this.halo); this.lo = 0;
  }
  update(dt, time, s = NONE) {
    const gem = !!s.gem, lo = !!s.loose, t = time + this.ph; this.a.visible = !gem; this.b.visible = gem; this.lo = damp(this.lo, lo ? 1 : 0, 12, dt); this.in.position.y = this.lo * (0.5 + 0.06 * Math.sin(t * 2.4)); this.in.rotation.y = lo ? this.in.rotation.y + dt * 1.5 : damp(this.in.rotation.y % (TAU / 5), 0, 8, dt); this.in.rotation.z = this.lo * 0.09 * Math.sin(t * 1.7); this.in.rotation.x = this.lo * 0.12;
    this.in.scale.setScalar((1 + 0.32 * this.lo) * (gem ? 1 + 0.03 * Math.sin(time * 6) : 1)); this.ray.visible = this.halo.visible = this.lo > 0.03; this.ray.userData.A.x = this.halo.userData.A.x = this.lo; if (gem) this.ray.userData.C.setRGB(0.18, 0.72, 1.15); else this.ray.userData.C.setRGB(1.12, 0.7, 0.05); this.ray.position.y = this.halo.position.y = 0.024 - this.g.position.y;
    this.st.userData.A.set(gem ? 0.36 : 0.24, gem ? 0.95 : 0.6, gem ? 9 : 4, 0); this.st.userData.C.set(gem ? '#d8f5ff' : '#fff0b0').multiplyScalar(gem ? 3.4 : 2.6);
  }
}

// ───────── 炸彈氣球 ─────────
export class Balloon extends Prop {
  constructor() {
    super(); this.pm = borrow('balloon', u => solid('balloon', { u, rim: 1.4, fsHead: 'uniform vec4 uA;', // uA：x 脹多大、y 閃紅、z 滴答
      fs: `if (vP.w > .5) { vec3 a = ${lin('#ffcf1f')}, b = ${lin('#ff8416')}, c = ${lin('#f51d2c')}; diffuseColor.rgb *= uA.x < .5 ? mix(a, b, uA.x * 2.) : mix(b, c, uA.x * 2. - 1.); }`,
      fsN: `if (vP.w > .5) { float f = pow(1. - saturate(dot(normal, normalize(vViewPosition))), 2.); totalEmissiveRadiance += diffuseColor.rgb * (.12 + .3 * f + .35 * uA.z) + vec3(1.1, .03, .01) * uA.y; }` }));
    this.b = hard(once('ballG', () => {
      const p = new Parts(), w = { r: 0.13, w: 1 }, S = (a, b) => new T.Vector3(Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)), nv = '#2a2348';
      const shape = y => (y < 0 ? 1 + 0.13 * y * y * -1 : 1); p.add(surf(56, 40, (u, v, o) => { const a = u * TAU, f = v * PI, y = -Math.cos(f), r = Math.sin(f) * shape(y); o.set(Math.sin(a) * r, y < 0 ? y * 1.14 : y * 1.02, -Math.cos(a) * r); }), null, '#ffffff', w);
      p.add(G.lathe([[0.001, -1.11], [0.05, -1.13], [0.075, -1.17], [0.15, -1.25], [0.14, -1.275], [0.001, -1.24]], 24), null, '#f2e2e2', w);
      const on = (a, b, k = 1) => { const d = S(a, b); return [d.x * k, d.y * 1.03 * k, d.z * k]; }, E = (a, b, sx, sy, sz, rz = 0, k = 1) => { const q = on(a, b, k); return mx(q[0], q[1], q[2], -b, a, rz, sx, sy, sz); }; // 眼睛、眉毛貼著球面擺
      for (const q of [-1, 1]) p.add(G.ball(0.24, 26, 18), E(q * 0.34, 0.3, 1, 1.22, 0.36, 0, 0.97), '#fff8ea', { r: 0.2, e: 0.18 }).add(G.ball(0.092, 18, 14), E(q * 0.3, 0.27, 1, 1.15, 0.5, 0, 1.055), nv, { r: 0.15 }).add(G.ball(0.03, 10, 8), E(q * 0.3 - 0.03, 0.31, 1, 1, 1, 0, 1.1), '#ffffff', { e: 0.8 }).add(G.cap(0.042, 0.24, 6, 10), E(q * 0.42, 0.72, 1, 1, 0.8, PI / 2 + q * 0.4, 1.01), nv, { r: 0.4 });
      p.add(tube([[-0.3, 0], [-0.2, 0.06], [-0.1, -0.02], [0, 0.06], [0.1, -0.02], [0.2, 0.06], [0.3, 0]].map(([a, b]) => on(a * 1.0, b - 0.16, 1.01)), 0.04, 40, 8), null, nv, { r: 0.4 }); // 發抖的嘴
      p.add(G.lathe([[0.001, 0.2], [0.03, 0.12], [0.075, 0.02], [0.082, -0.04], [0.05, -0.09], [0.001, -0.105]], 18), E(0.95, 0.5, 1.15, 1.15, 0.8, 0, 1.03), '#6fd4ff', { r: 0.1, e: 0.4 }); return p.done();
    }), this.pm);
    this.s = veil(once('string', () => new T.CylinderGeometry(1, 1, 1, 8, 24, true).translate(0, 0.5, 0)), once('stringM', () => glass(`vec3 n = normalize(vN); gl_FragColor = vec4(${lin('#fff3dc')} * (.8 + .25 * n.y), 1.);`, { m: { transparent: false, depthWrite: true }, vs: 'float t = p.y, s = sin(t * 3.14159); vec3 q = vec3(uA.x * t * t + s * .13 * sin(uTime * 2.3 + t * 5.), .9 + (uA.y - .9) * t, uA.z * t * t + s * .08 * cos(uTime * 1.9 + t * 4.)); p = q + vec3(p.x, 0., p.z) * uA.w;' })), 0); this.s.frustumCulled = false;
    this.sh = blob(0.6, 0.3); this.g.add(this.b, this.s, this.sh); this.ox = this.oz = this.vx = this.vz = 0; this.px = this.pz = null;
  }
  update(dt, time, s = NONE) {
    const k = sat(s.k || 0), tk = s.tick || 0, t = time + this.ph, hot = smooth(0.72, 1, k), A = this.pm.userData.A, p = this.g.position, bl = hot * (0.5 + 0.5 * Math.sin(time * (16 + 22 * hot)));
    if (this.px !== null && dt > 0) { this.vx -= sat(Math.abs(p.x - this.px)) * Math.sign(p.x - this.px) * 3.2; this.vz -= sat(Math.abs(p.z - this.pz)) * Math.sign(p.z - this.pz) * 3.2; } this.px = p.x; this.pz = p.z; // 被拖著走，氣球落在後面
    const h = Math.min(dt, 0.05); this.vx += (-28 * this.ox - 5 * this.vx) * h; this.vz += (-28 * this.oz - 5 * this.vz) * h; this.ox += this.vx * h; this.oz += this.vz * h; const m = Math.hypot(this.ox, this.oz), q = m > 0.75 ? 0.75 / m : 1; this.ox *= q; this.oz *= q;
    const r = (k < 0.5 ? lerp(0.36, 0.56, smooth(0, 0.5, k)) : lerp(0.56, 0.86, smooth(0.5, 1, k))) * (1 + 0.1 * tk), j = hot * 0.045, x = this.ox + 0.07 * Math.sin(t * 1.4) + Math.sin(time * 73) * j, z = this.oz + 0.05 * Math.cos(t * 1.1) + Math.cos(time * 61) * j, y = 2.6 + (r - 0.5) * 0.45 + 0.05 * Math.sin(t * 2);
    A.set(k, bl * 0.4, tk, 0); const w = 0.03 * Math.sin(t * 3.3) + hot * 0.035 * Math.sin(time * 47); this.b.scale.set(r * (1 + w), r * (1 - w), r * (1 + w)); this.b.position.set(x, y, z); this.b.rotation.set(-0.3 + z * 0.35, 0.12 * Math.sin(t * 0.9), -x * 0.5 + 0.05 * Math.sin(time * 39) * hot);
    V1.set(0, -1.24 * r, 0).applyQuaternion(this.b.quaternion); this.s.userData.A.set(x + V1.x, y + V1.y, z + V1.z, 0.024); this.sh.position.set(x, 0.02 - p.y, z); this.sh.scale.set(r * 1.25, 1, r * 1.15); this.sh.userData.A.x = 0.3;
  }
}

// ───────── 腳下的圓環 ─────────
export class Ring extends Prop {
  constructor(color = '#ff4d4d') {
    super(); this.m = veil(flat(), once('ringM', () => glass(`
      vec2 q = (vUv * 2. - 1.) * 1.1; q.y = -q.y; float r = length(q), px = fwidth(r), an = atan(q.x, q.y); float a = 0.; vec3 c = vec3(0.); // q.y 正向＝面對的方向（+Z）
      #define PUT(col, m) { float _m = (m); c = mix(c, col, _m); a = a + _m - a * _m; }
      if (uA.x > .001) { float w = abs(fract(an / 6.28318 * 12. + uTime * .22) - .5) * 2., lg = mod(floor(an / 6.28318 * 12. + uTime * .22), 2.), len = .70 + (.24 + .09 * lg + .02 * sin(uTime * 6.)) * (1. - w * 1.25); float s = smoothstep(px, -px, (r - len) * .55) * smoothstep(.60, .62, r); PUT(vec3(1.4, .92, .10), s * uA.x) float g = smoothstep(1.08, .62, r) * step(.46, r) * .38 * uA.x; PUT(vec3(1.5, 1.0, .25), g * (1. - a)) float gr = smoothstep(px, -px, abs(r - .665) - .026); PUT(vec3(1.6, 1.12, .22), gr * uA.x) }
      float ring = max(.455 - r, r - .62), an2 = abs(q.x), tri = max(an2 * .80 + (q.y - .875) * .60,   .54 - q.y); tri -= .018;
      float d = min(ring, tri); float inner = smoothstep(.455, .30, r) * 0.;
      PUT(${lin('#1b2440')}, smoothstep(px, -px, d - .040) * .62) PUT(${lin('#fff8ea')}, smoothstep(px, -px, d - .018)) PUT(uC, smoothstep(px, -px, d + .012)) PUT(uC * 1.0 + .22, smoothstep(px, -px, abs(r - .585) - .012) * .55 * smoothstep(px, -px, ring + .012))
      float shd = smoothstep(.455, .1, r) * .2; PUT(${lin('#1b2440')}, shd * (1. - a)) a *= uA.y; gl_FragColor = vec4(c * a, a);`, { m: DECAL, fsHead: '' })), 2);
    this.m.scale.set(1.1, 1, 1.1); this.m.position.y = 0.03; this.m.userData.C = new T.Color(color); this.g.add(this.m); this.ld = 0;
  }
  set(color) { this.m.userData.C.set(color); return this; }
  update(dt, time, s = NONE) { const k = s.k ?? 1; this.ld = damp(this.ld, s.lead ? 1 : 0, 10, dt); this.g.visible = k > 0.001; const z = 1.1 * Math.max(0.0001, back(k)) * (1 + 0.02 * Math.sin(time * 5) * this.ld); this.m.scale.set(z, 1, z); this.m.userData.A.set(this.ld, sat(k * 2), 0, 0); }
}

// ═════════ 四個設施的佈景 ═════════
// 軟墊橫桿：斜紋在著色器裡繞著桿子畫。uA：x 閃光 0～1、y 金邊 0～1、z 1＝紅黃（高桿）、w 目前的長度比例
const barMat = () => borrow('bar', u => solid('bar', { u, rim: 1.3, fsHead: 'uniform vec4 uA;',
  fs: `if (vP.w > .5) { float s = sin(vO.x * uA.w * 6.6 + atan(vO.z, vO.y)), px = fwidth(s) * .75 + .02; diffuseColor.rgb = mix(${lin('#f0182c')}, mix(${lin('#fff4e2')}, ${lin('#ffc400')}, uA.z), smoothstep(-px, px, s)); }`,
  fsN: `{ float f = 1. - saturate(dot(normal, normalize(vViewPosition))); totalEmissiveRadiance += diffuseColor.rgb * .42 + vec3(1.2, .50, .05) * uA.x * .8 + vec3(1.15, .66, .06) * uA.y * .5 * smoothstep(.7, 1., f); }` }));
const barGeo = (L, r) => once(`bar${L}_${r}`, () => { // 全長 2L、半徑 r，每隔一段有一圈縫線凹槽；兩端是大圓頭
  const p = new Parts(), n = Math.round(L * 2 / 0.9) * 8, core = L - r * 1.5; p.add(surf(20, n, (u, v, o) => { const a = -u * TAU, x = (v * 2 - 1) * core, c = Math.abs(((v * n) / 8) % 1 - 0.5) * 2, q = r * (1 - 0.2 * smooth(0.86, 1, c)); o.set(x, Math.cos(a) * q, -Math.sin(a) * q); }), null, '#ffffff', { r: 0.42, w: 1 });
  for (const q of [-1, 1]) p.add(G.ball(r * 1.5, 24, 18), mx(q * (L - r * 1.5), 0, 0), '#f0182c', { r: 0.25, e: 0.1 }); return p.done();
});
const auraMat = () => once('aura', () => glass(`float f = 1. - abs(dot(normalize(vN), normalize(vV))), a = smoothstep(1., .25, f) * mix(1., smoothstep(.07, .16, f), uA.y) * uA.x; gl_FragColor = vec4(uC * a, a * .55);`)); // 桿子外面一層柔光
const stripMat = () => once('strip', () => glass(`vec2 q = abs(vUv * 2. - 1.); float a = uA.x * smoothstep(1., .15, q.y) * smoothstep(1., .96, q.x) * smoothstep(uA.y - .02, uA.y + .03, q.x); gl_FragColor = vec4(${lin('#1b2450')} * a, a);`, { m: DECAL })); // 桿子正下方的影子（不管太陽多斜都在）
export class Mill extends Prop {
  constructor({ r = 6, hub = 0.85 } = NONE) {
    super(); const L = (this.L = r + 0.5); this.r = r; this.hub = hub; this.pm = barMat(); this.pm2 = barMat(); this.pm2.userData.A.set(0, 0, 1, 1); this.pm.userData.A.set(0, 0, 0, 1);
    this.post = hard(once('post' + hub, () => {
      const p = new Parts(), cr = '#fff3dc'; p.add(G.lathe([[0.001, 0], [hub * 1.12, 0], [hub * 1.14, 0.05], [hub * 1.1, 0.12], [hub * 0.98, 0.15], [0.001, 0.15]], 56), null, '#7a55e6', { r: 0.3, e: 0.06 });
      p.add(surf(64, 24, (u, v, o) => { const a = -u * TAU, y = lerp(0.12, 2.2, v), q = hub * (0.93 - 0.13 * Math.sin(v * PI * 0.5)); o.set(Math.cos(a) * q, y, -Math.sin(a) * q); }), null, '#ffffff', { r: 0.3, w: 1 });
      p.add(G.tor(hub * 0.82, 0.085, 12, 56), mx(0, 2.2, 0, PI / 2), cr, { r: 0.3, e: 0.08 }).add(G.lathe([[0.001, 2.62], [hub * 0.3, 2.59], [hub * 0.58, 2.47], [hub * 0.76, 2.3], [hub * 0.8, 2.2], [0.001, 2.2]], 56), null, '#ff6fb0', { r: 0.25, e: 0.06 });
      for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU; p.add(G.ball(0.062, 14, 10), mx(Math.sin(a) * hub * 0.93, 2.2, Math.cos(a) * hub * 0.93), '#ffe9a0', { r: 0.2, e: 1.3 }); } // 一圈燈泡
      return p.done();
    }), once('postM', () => solid('post', { fs: `if (vP.w > .5) { float s = sin(atan(vO.z, vO.x) * 5. + vO.y * 4.4), px = fwidth(s) * .75 + .02; diffuseColor.rgb = mix(${lin('#39b6f2')}, ${lin('#fff3dc')}, smoothstep(-px, px, s)); }` })));
    this.top = hard(once('vane' + hub, () => { // 風車：八片糖果色的胖葉片，中間一顆星
      const p = new Parts(), k = hub * 1.12, cs = ['#ff9838', '#5fd6b7', '#8f6bff', '#ff7eb6']; for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU, q = pillowLeaf(); p.add(q, mx(0, 0, 0, 0, a, 0).multiply(mx(0, 0, k * 0.62, 0, 0, 0.42, k * 0.27, k * 0.09, k * 0.46)), cs[i % 4], { r: 0.28, e: 0.1 }); }
      p.add(G.lathe([[0.001, 0.14], [0.13, 0.12], [0.2, 0.05], [0.21, -0.02], [0.13, -0.1], [0.001, -0.1]], 32), null, '#fff3dc', { r: 0.3, e: 0.08 }).add(pillow(5, 0.52, 0.4, 40, 3), mx(0, 0.15, 0, -PI / 2, 0, 0, 0.19), '#ff4d5e', { r: 0.25, e: 0.15 }); return p.done();
    }));
    this.top.position.y = 2.74; this.low = new T.Group(); this.low.position.y = 0.3; this.bar = hard(barGeo(L, 0.11), this.pm);
    this.au = veil(once('aura' + L, () => G.cap(0.24, 2 * L - 0.4, 8, 24).rotateZ(PI / 2)), auraMat(), 6); this.au.userData.C = new T.Color();
    this.col = hard(once('collar' + hub, () => new Parts().add(G.tor(hub * 0.97, 0.13, 14, 56), mx(0, 0, 0, PI / 2), '#fff3dc', { r: 0.3, e: 0.06 }).add(G.ball(0.21, 20, 14), mx(hub * 1.02, 0, 0), '#f0182c', { r: 0.28, e: 0.1 }).add(G.ball(0.21, 20, 14), mx(-hub * 1.02, 0, 0), '#f0182c', { r: 0.28, e: 0.1 }).done()));
    this.low.add(this.bar, this.au, this.col);
    this.high = new T.Group(); this.high.position.y = 1.75; this.bar2 = hard(barGeo(L, 0.13), this.pm2); // 支架：從柱頂斜拉到桿子上
    this.stay = hard(once('stay' + hub, () => { const p = new Parts(); for (const q of [-1, 1]) p.add(tube([[q * hub * 0.7, 0.5, 0], [q * (hub + 0.75), 0.04, 0]], 0.05, 4, 10), null, '#3b4a5c', { r: 0.35, m: 0.3 }).add(G.cyl(0.18, 0.18, 0.17, 24), mx(q * (hub + 0.78), 0, 0, 0, 0, PI / 2), '#3b4a5c', { r: 0.35, m: 0.3 }); p.add(G.tor(hub * 0.86, 0.1, 12, 56), mx(0, 0, 0, PI / 2), '#ffcf33', { r: 0.3, e: 0.06 }); return p.done(); }));
    this.high.add(this.bar2, this.stay); this.s1 = veil(flat(), stripMat(), 1); this.s2 = veil(flat(), stripMat(), 1); this.s1.position.y = this.s2.position.y = 0.024; this.g.add(this.post, this.top, this.low, this.high, this.s1, this.s2);
  }
  update(dt, time, s = NONE) { // a／a2 角度、hi 高桿出現、brake 反轉警告、fin 最後衝刺
    const br = sat(s.brake || 0), hi = sat(s.hi || 0), fin = s.fin ? 1 : 0, bl = br > 0 ? sat(br * 3) * (0.5 + 0.5 * Math.sin(time * 34)) : 0, L = this.L, r = this.r;
    this.low.rotation.y = -(s.a || 0); this.s1.rotation.y = -(s.a || 0); this.s1.scale.set(r - 0.04, 1, 0.24); this.s1.userData.A.set(0.62, this.hub / r, 0, 0); this.pm.userData.A.set(bl * 0.12, fin * (0.8 + 0.2 * Math.sin(time * 9)), 0, 1);
    const au = Math.max(bl, fin * 0.95); this.au.visible = au > 0.01; this.au.userData.A.x = br > 0 ? bl * 0.8 : au; this.au.userData.A.y = 1; // 光只亮在桿子外圍；反轉警告是一閃一閃的橘光，暗的那半拍紅白斜紋完全看得到
    if (br > 0) this.au.userData.C.setRGB(1.35, 0.55, 0.05); else this.au.userData.C.setRGB(1.15, 0.72, 0.06); const j = br > 0 ? sat(br * 3) * 0.02 * Math.sin(time * 61) : 0; this.low.position.y = 0.3 + j;
    this.high.visible = this.s2.visible = hi > 0.001; if (hi > 0.001) { const k = easeOut(hi), w = lerp((this.hub * 0.8) / L, 1, k); this.high.rotation.y = this.s2.rotation.y = -(s.a2 || 0); this.bar2.scale.set(w, 1, 1); this.pm2.userData.A.set(hi < 1 ? 0.5 * (0.5 + 0.5 * Math.sin(time * 22)) : 0, 0, 1, w); this.stay.scale.setScalar(lerp(0.8, 1, smooth(0, 0.35, hi))); this.s2.scale.set(Math.min(r - 0.04, L * w), 1, 0.3); this.s2.userData.A.set(0.36 * k, this.hub / Math.max(this.hub, L * w), 0, 0); }
    this.top.rotation.set(0.2, 0, 0); this.top.rotateY(time * 1.5 + br * 3 * Math.sin(time * 20) * 0.02);
  }
  dispose() { super.dispose(); giveBack(this.pm2); this.pm2 = null; }
}
const pillowLeaf = () => new T.SphereGeometry(1, 18, 12);

// ───────── 金色得分圈 ─────────
const ZX = 1.5; // 方片比圈大的倍數（外面留給往外冒的金光）
export class Zone extends Prop {
  constructor(r = 1.55) {
    super(); this.r = r; this.m = veil(flat(), once('zone', () => glass(`
      vec2 q = (vUv * 2. - 1.) * ${ZX.toFixed(2)}; float r = length(q), px = fwidth(r), an = atan(q.y, q.x) / 6.28318, hot = uA.y, a = 0.; vec3 c = vec3(0.);
      #define PUT(col, m) { float _m = saturate(m); c = mix(c, col, _m); a = a + _m - a * _m; }
      float in1 = smoothstep(px, -px, r - 1.); vec3 gold = vec3(1.02, .62, .035), pale = vec3(1.12, .92, .36);
      PUT(vec3(1.2, .80, .09), in1 * (.74 + .14 * hot + .14 * smoothstep(.45, 1., r)))
      float w = fract(r * 1.0 - uTime * (.22 + .5 * hot)); PUT(pale, in1 * smoothstep(.0, .5, w) * smoothstep(1., .5, w) * (.12 + .25 * hot)) // 往外推的光波
      float cr = abs(r - .60); PUT(pale, smoothstep(px, -px, cr - .022) * .62) float pd = paw(q * .30); float pp = fwidth(pd); PUT(pale, smoothstep(pp, -pp, pd) * (.62 + .3 * hot)) // 爪印金幣
      PUT(${lin('#8a5200')}, smoothstep(px, -px, abs(r - .955) - .078) * .55) PUT(gold, smoothstep(px, -px, abs(r - .955) - .055))
      float fl = fract(an * 3. - uTime * (.28 + .45 * hot)); PUT(pale * (1.35 + .8 * hot), smoothstep(px, -px, abs(r - .955) - .034) * smoothstep(.25, .95, fl) * smoothstep(1., .97, fl))
      float N = 18., id = floor(an * N), h = h21(vec2(id + 40., 3.)), t = fract(uTime * (.75 + .5 * h) + h * 7.), R = 1.02 + .42 * t; vec2 e = vec2((fract(an * N) - .5) * 6.28318 / N * r, r - R); PUT(pale * 1.4, smoothstep(px, -px, length(e * vec2(1.5, 1.)) - .040 * (1. - t)) * hot) // 小金光
      PUT(gold, smoothstep(1.32, 1., r) * (1. - in1) * .42 * hot)
      a *= uA.x; gl_FragColor = vec4(c * a, a);`, { m: DECAL, fsHead: PAW })), 1);
    this.wall = veil(once('zoneW', () => new T.CylinderGeometry(1.06, 0.955, 1, 64, 1, true).translate(0, 0.5, 0)), once('zoneWM', () => glass(`float y = saturate(vUv.y), s = .6 + .4 * sin(vUv.x * 6.28318 * 14. + uTime * 2.4) * sin(vUv.x * 6.28318 * 5. - uTime * 1.7); float a = pow(1. - y, 1.8) * s * uA.x; gl_FragColor = vec4(vec3(1.15, .74, .10) * a, a * .5);`, { m: { side: T.DoubleSide } })), 5);
    this.m.position.y = 0.026; this.wall.position.y = 0.03; this.g.add(this.m, this.wall);
  }
  update(dt, time, s = NONE) { const k = sat(s.k ?? 1), h = sat(s.hot || 0), z = this.r * lerp(0.4, 1, easeOut(k)); this.g.visible = k > 0.001; this.m.scale.set(z * ZX, 1, z * ZX); this.m.userData.A.set(k, h, 0, 0); this.wall.scale.set(z, 0.28 + 0.75 * h, z); this.wall.userData.A.x = k * (0.28 + 0.5 * h); }
}

// ───────── 擂台縮小的警告帶 ─────────
export class Band extends Prop {
  constructor() {
    super(); this.t = 0; this.m = veil(flat(), once('band', () => glass(`
      vec2 q = (vUv * 2. - 1.) * uA.x; float r = length(q), px = fwidth(r), an = atan(q.y, q.x), w = uA.x - uA.y; float n = max(6., floor(uA.x * 6.5)); // 斜紋條數跟著周長走
      float s = sin(an * n + (r - uA.y) * 4.2 - uTime * 1.6), ps = fwidth(s) * .75 + .02; float in1 = smoothstep(px, -px, r - uA.x + .02) * smoothstep(px, -px, uA.y - r);
      vec3 c = mix(${lin('#f0182c')}, ${lin('#fff4e2')}, smoothstep(-ps, ps, s)); c = mix(c, vec3(1.25, .12, .05), uA.w * .55); float a = .86 + .12 * uA.w;
      float ed = smoothstep(px, -px, abs(r - uA.y - .06) - .06); c = mix(c, mix(${lin('#fff8ea')}, vec3(1.5, 1.0, .3), uA.w), ed); a = max(a, ed); a *= in1 * uA.z; gl_FragColor = vec4(c * a, a);`, { m: DECAL })), 1); this.m.position.y = 0.022; this.g.add(this.m);
  }
  update(dt, time, s = NONE) { const k = sat(s.k || 0), r0 = s.r0 || 5; this.g.visible = k > 0.001; this.t = k > 0.001 ? this.t + dt * (1.4 + 5.6 * k * k) : 0; this.m.scale.set(r0, 1, r0); this.m.userData.A.set(r0, s.r1 ?? r0 - 1, sat(k * 6), 0.5 - 0.5 * Math.cos(this.t * TAU)); }
}

// ───────── 彩繪地磚 ─────────
const TILE = '#f6ecd8', GAP = 0.08, POP = 0.42;
export class Tiles {
  constructor(parent, { cols, rows, tw, td, hw, hd }) {
    const n = (this.n = cols * rows), w = tw - GAP, d = td - GAP, c = Math.min(w, d) * 0.16, a = w / 2 - c, b = d / 2 - c, pos = [], nor = [], id = [], P = []; this.g = new T.Group(); parent.add(this.g);
    for (const [sx, sz, s] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) for (let i = 0; i <= 4; i++) { const t = (s + i / 4) * PI / 2; P.push([sx * a + Math.cos(t) * c, sz * b + Math.sin(t) * c, Math.cos(t), Math.sin(t)]); }
    const m = P.length; pos.push(0, 0, 0); nor.push(0, 1, 0); for (const p of P) { pos.push(p[0], 0, p[1]); nor.push(0, 1, 0); } for (const y of [0, -0.16]) for (const p of P) { pos.push(p[0], y, p[1]); nor.push(p[2], 0, p[3]); } // 頂面＋往下的側邊（彈起來時才看得到）
    for (let i = 0; i < m; i++) { const j = (i + 1) % m; id.push(0, 1 + j, 1 + i, 1 + m + i, 1 + m + j, 1 + 2 * m + i, 1 + m + j, 1 + 2 * m + j, 1 + 2 * m + i); }
    const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); geo.setIndex(id);
    const at = k => { const x = new T.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(T.DynamicDrawUsage); geo.setAttribute(k, x); return x; }; this.A = at('iA'); this.B = at('iB'); this.fl = { value: 0 }; // iA：舊顏色＋染開進度；iB：新顏色＋（有沒有人塗＋2 × 亮度）
    const mat = toy({ key: 'pr-tile', vertexColors: false, color: '#ffffff', roughness: 0.55, rim: 0.35, u: { uFl: this.fl, uSz: { value: new T.Vector3(w / 2, d / 2, c) } },
      vsHead: 'attribute vec4 iA, iB; varying vec4 vA, vB; varying vec3 vO;', vs: 'vA = iA; vB = iB; vO = position;',
      fsHead: `varying vec4 vA, vB; varying vec3 vO; uniform vec3 uSz; uniform float uFl; float gGlow; ${PAW}`,
      fs: `float own = step(.5, mod(vB.w, 2.)), glow = floor(vB.w / 2.) / 100.; float R = length(vO.xz) / length(uSz.xy), ink = vA.w >= 1. ? 1. : smoothstep(.10, -.02, R - vA.w * 1.15 + .04 * sin(atan(vO.z, vO.x) * 7.)); // 顏料從中間往外染開
        vec3 cc = mix(vA.rgb, vB.rgb, ink); vec2 qd = abs(vO.xz) - uSz.xy + uSz.z; float ed = min(max(qd.x, qd.y), 0.) + length(max(qd, 0.)) - uSz.z, px = fwidth(ed) + .0005; // 到邊緣的距離（負的在裡面）
        float pd = paw(vec2(vO.x, -vO.z) / min(uSz.x, uSz.y) * .27), pp = fwidth(pd), pm = smoothstep(pp, -pp, pd) * own * ink; float bev = smoothstep(-.075, -.02, ed);
        cc = mix(cc, cc * 1.0 + .20 * (1. - cc), pm); cc *= 1. + .10 * bev * step(.02, own) - .12 * bev * (1. - own); diffuseColor.rgb = cc; gGlow = glow + uFl * (.3 + .32 * own) + .1 * own * ink;`,
      fsN: 'roughnessFactor = mix(.8, .5, own * ink); totalEmissiveRadiance += diffuseColor.rgb * gGlow * .8 + vec3(1., .9, .6) * gGlow * .14;' });
    const e = (this.m = new T.InstancedMesh(geo, mat, n)); e.receiveShadow = true; e.castShadow = false; e.frustumCulled = false; e.instanceMatrix.setUsage(T.DynamicDrawUsage); this.g.add(e);
    this.col = new Array(n).fill(null); this.t0 = new Float32Array(n).fill(-1); this.x = new Float32Array(n); this.z = new Float32Array(n); this.ft = -1; this.live = 0; C1.set(TILE);
    for (let i = 0; i < n; i++) { this.x[i] = -hw + tw * ((i % cols) + 0.5); this.z[i] = -hd + td * (Math.floor(i / cols) + 0.5); this.put(i, 0); for (const q of [this.A.array, this.B.array]) { q[i * 4] = C1.r; q[i * 4 + 1] = C1.g; q[i * 4 + 2] = C1.b; } this.A.array[i * 4 + 3] = 1; }
  }
  put(i, u) { // u：彈跳進度 0～1（0 或 1＝平放）
    const h = u > 0 && u < 1 ? 0.2 * Math.sin(u * PI) * (1 - u * 0.35) - 0.03 * Math.sin(u * TAU * 1.5) * u : 0, s = u > 0 && u < 1 ? 1 + 0.07 * Math.sin(u * TAU) * (1 - u) : 1, a = this.m.instanceMatrix.array, o = i * 16; a.fill(0, o, o + 16); a[o] = a[o + 10] = s; a[o + 5] = 1; a[o + 12] = this.x[i]; a[o + 13] = 0.014 + Math.max(0, h); a[o + 14] = this.z[i]; a[o + 15] = 1;
  }
  set(i, color, time) { // time 不給＝直接換色、不播動畫
    const c = color || null; if (i < 0 || i >= this.n || this.col[i] === c) return; const A = this.A.array, B = this.B.array, o = i * 4, k = A[o + 3]; this.col[i] = c; A[o] = k > 0.5 ? B[o] : A[o]; A[o + 1] = k > 0.5 ? B[o + 1] : A[o + 1]; A[o + 2] = k > 0.5 ? B[o + 2] : A[o + 2];
    C1.set(c || TILE); if (c) C1.lerp(C2.set('#fff3dc'), 0.2); B[o] = C1.r; B[o + 1] = C1.g; B[o + 2] = C1.b; B[o + 3] = c ? 1 : 0; const an = time !== undefined && time !== null; A[o + 3] = an ? 0 : 1; this.t0[i] = an ? time : -1; if (!an) this.put(i, 0); this.dirty = true;
  }
  flash(time) { this.ft = time; }
  update(dt, time) {
    let ch = this.dirty; this.dirty = false; const A = this.A.array, B = this.B.array;
    for (let i = 0; i < this.n; i++) { const t0 = this.t0[i]; if (t0 < 0) continue; ch = true; const u = sat((time - t0) / POP), o = i * 4, own = this.col[i] ? 1 : 0; A[o + 3] = sat(u * 1.9); this.put(i, u); B[o + 3] = own + 2 * Math.round(100 * (own ? 0.95 : 0.2) * (1 - u) ** 1.6); if (u >= 1) { A[o + 3] = 1; B[o + 3] = own; this.put(i, 0); this.t0[i] = -1; } }
    if (ch) this.m.instanceMatrix.needsUpdate = this.A.needsUpdate = this.B.needsUpdate = true;
    const f = this.ft >= 0 ? (time - this.ft) / 0.7 : 1; this.fl.value = f >= 0 && f < 1 ? Math.sin(Math.min(1, f * 5) * PI / 2) * (1 - f) ** 1.3 : 0; if (f >= 1) this.ft = -1;
  }
  dispose() { this.g.parent?.remove(this.g); this.m.geometry.dispose(); this.m.material.dispose(); this.m.dispose(); }
}

// ═════════ 一次性特效 ═════════
const HID = new T.Matrix4().makeScale(0, 0, 0);
const slot = () => ({ on: false, t: 0, dl: 0, life: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, g: 0, d: 0, s: 1, m: 0, rx: 0, ry: 0, rz: 0, wx: 0, wy: 0, wz: 0, floor: -99, sx: 1, sy: 1 });
class Swarm { // 固定數量的小東西；欄位物件一開始就建好，之後重複使用
  constructor(scene, geo, mat, n, cast = true) { const m = (this.m = new T.InstancedMesh(geo, mat, n)); m.instanceColor = new T.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3); m.instanceMatrix.setUsage(T.DynamicDrawUsage); m.frustumCulled = false; m.castShadow = cast; m.visible = false; this.p = Array.from({ length: n }, slot); this.i = 0; for (let i = 0; i < n; i++) m.setMatrixAt(i, HID); scene.add(m); }
  add(color, k = 1) { const i = this.i, p = this.p[i]; this.i = (i + 1) % this.p.length; p.on = true; p.t = p.dl = p.vx = p.vy = p.vz = p.g = p.d = p.m = p.rx = p.ry = p.rz = p.wx = p.wy = p.wz = 0; p.life = p.s = p.sx = p.sy = 1; p.floor = -99; C1.set(color); this.m.instanceColor.setXYZ(i, C1.r * k, C1.g * k, C1.b * k); this.m.instanceColor.needsUpdate = true; this.m.visible = true; return p; }
  update(dt, pose) {
    if (!this.m.visible) return; let live = 0; const L = this.p, m = this.m; // live：最後一個還活著的欄位＋1，後面的不用畫
    for (let i = 0; i < L.length; i++) { const p = L[i]; if (!p.on) continue; live = i + 1; if (p.dl > 0) { p.dl -= dt; if (p.dl > 0) { m.setMatrixAt(i, HID); continue; } } p.t += dt; if (p.t >= p.life) { p.on = false; m.setMatrixAt(i, HID); continue; }
      const k = Math.exp(-p.d * dt); p.vx *= k; p.vz *= k; p.vy = (p.vy - p.g * dt) * (p.d ? Math.exp(-p.d * 0.6 * dt) : 1); p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.y < p.floor && p.vy < 0) { p.y = p.floor; p.vy *= -0.45; p.vx *= 0.6; p.vz *= 0.6; }
      p.rx += p.wx * dt; p.ry += p.wy * dt; p.rz += p.wz * dt; Q1.setFromEuler(E1.set(p.rx, p.ry, p.rz)); S1.setScalar(p.s); pose(p, p.t / p.life, S1, Q1); M1.compose(V1.set(p.x, p.y, p.z), Q1, S1); m.setMatrixAt(i, M1); }
    m.instanceMatrix.needsUpdate = true; m.count = live; if (!live) { m.visible = false; this.i = 0; }
  }
  clear() { for (let i = 0; i < this.p.length; i++) { this.p[i].on = false; this.m.setMatrixAt(i, HID); } this.m.instanceMatrix.needsUpdate = true; this.m.visible = false; }
}
// 方片特效：星芒、漫畫爆炸星、光圈、光暈、氣流。kind < 10 面向鏡頭，≥ 10 貼地
const GLI = 0, BURST = 1, HOOP = 2, GLOW = 3, WAVE = 10, RIP = 11, WIND = 12, SPOT = 13;
class Cards {
  constructor(scene, n = 96) {
    this.n = n; this.i = 0; this.p = Array.from({ length: n }, () => ({ on: false, t: 0, dl: 0, life: 1, s0: 1, s1: 1 })); const g = (this.g = new T.InstancedBufferGeometry()); g.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = n;
    const at = k => { const a = new T.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(T.DynamicDrawUsage); g.setAttribute(k, a); return a; }; this.P = at('iP'); this.C = at('iC'); this.K = at('iK');
    this.m = new T.Mesh(g, new T.ShaderMaterial({
      transparent: true, depthWrite: false, premultipliedAlpha: true, fog: false, side: T.DoubleSide, ...DECAL,
      vertexShader: `attribute vec4 iP, iC, iK; varying vec2 q; varying vec4 c, k; void main(){ q = position.xy; c = iC; k = iK; float s = sin(iK.z), o = cos(iK.z); vec4 m; float nz = 0.;
        if (iK.x < 9.5) { m = viewMatrix * vec4(iP.xyz, 1.); m.xy += mat2(o, s, -s, o) * position.xy * iP.w; m.z += .55; nz = 2.6; } else { vec2 l = position.xy * iP.w * vec2(iK.w, 1.); m = viewMatrix * vec4(iP.x + l.x * o + l.y * s, iP.y, iP.z - l.x * s + l.y * o, 1.); }
        gl_Position = projectionMatrix * m; if (nz > 0.) { vec4 g = projectionMatrix * (m + vec4(0., 0., min(nz, -m.z * .5), 0.)); gl_Position.z = g.z / g.w * gl_Position.w; } if (iP.w <= 0.) gl_Position = vec4(9., 9., 9., 1.); }`,
      fragmentShader: `varying vec2 q; varying vec4 c, k; ${NOISE} ${GLINT} void main(){ float u = k.y, r = length(q), an = atan(q.y, q.x), px = fwidth(r) + .001, a = 0.; vec3 o = c.rgb;
        if (k.x < .5) { float g = glint(q) * (1. - u * u); gl_FragColor = vec4(o * g, saturate(g) * .6 * c.a); return; }
        else if (k.x < 1.5) { // 漫畫爆炸星：外圈玩家色、中間奶油白，後半段從中心挖空
          float t = an / 6.28318 * 9., f = abs(fract(t) - .5) * 2., v = h21(vec2(floor(t + 9.), 3.)), R = mix(.50, .76 + .22 * v, pow(f < .0 ? 0. : 1. - f, 1.15)); float body = smoothstep(px, -px, r - R), in1 = smoothstep(px, -px, r - R * .74), hole = smoothstep(px, -px, u * 1.75 - .62 - r); a = body * smoothstep(-px, px, r - max(0., u * 1.75 - .62) * .9); o = mix(o, vec3(1.12, 1.06, .9), in1); }
        else if (k.x < 2.5 || (k.x > 9.5 && k.x < 10.5)) { float w = (k.x < 9. ? .085 : .14) * (1. - u) + .008; a = smoothstep(px, -px, abs(r - (1. - w - .02)) - w) * c.a + smoothstep(1., .3, r) * .16 * (1. - u) * step(9.5, k.x); o = mix(o, vec3(1.5), .5 * smoothstep(w, 0., abs(r - (1. - w * .6)))); }
        else if (k.x < 3.5 || k.x > 12.5) { a = pow(smoothstep(1., 0., r), 1.7) * (1. - u) * c.a; gl_FragColor = vec4(o * a, a * .35); return; }
        else if (k.x < 11.5) { float w = .085 * (1. - u) + .012, wb = r + .008 * sin(an * 6. + 2.), r2 = .62 * smoothstep(.12, .5, u); a = max(smoothstep(px, -px, abs(wb - .93) - w), smoothstep(px, -px, abs(wb - r2) - w * .7) * step(.05, r2)) * (1. - u * u) * c.a; }
        else { // 氣流：三道收尾變尖的風，從前面（y = 1）往後面拉長
          float y = q.y * .5 + .5, h = 0.; for (int i = 0; i < 3; i++) { float x0 = float(i) - 1., len = i == 1 ? 1. : .72, y0 = i == 1 ? 0. : .12, w = (i == 1 ? .30 : .17) * smoothstep(0., .9, (y - (1. - len - y0) ) / len); float hd = 1. - y0 - u * .25, tl = 1. - y0 - len * (1. - smoothstep(.35, 1., u)); h = max(h, smoothstep(px * 2., -px * 2., abs(q.x - x0 * (.52 + .1 * (1. - y))) - w * sqrt(saturate((hd - y) * 5.))) * smoothstep(tl - .02, tl + .25, y)); }
          a = h * c.a * (1. - u * .55); o = mix(o, vec3(1.45), .55 * smoothstep(.55, 1., y)); }
        gl_FragColor = vec4(o * a, a); }`,
    })); this.m.frustumCulled = false; this.m.renderOrder = 10; this.m.visible = false; scene.add(this.m);
  }
  add(kind, x, y, z, s0, s1, life, color, k = 1, o = NONE) { const i = this.i, p = this.p[i], f = i * 4; this.i = (i + 1) % this.n; p.on = true; p.t = 0; p.dl = o.dl || 0; p.life = life; p.s0 = s0; p.s1 = s1; C1.set(color); const P = this.P.array, C = this.C.array, K = this.K.array; P[f] = x; P[f + 1] = y; P[f + 2] = z; P[f + 3] = p.dl > 0 ? 0 : s0; C[f] = C1.r * k; C[f + 1] = C1.g * k; C[f + 2] = C1.b * k; C[f + 3] = o.a ?? 0.95; K[f] = kind; K[f + 1] = 0; K[f + 2] = o.rot || 0; K[f + 3] = o.w ?? 1; this.m.visible = true; this.C.needsUpdate = true; }
  update(dt) { if (!this.m.visible) return; let live = 0; for (let i = 0; i < this.n; i++) { const p = this.p[i]; if (!p.on) continue; live++; if (p.dl > 0) { p.dl -= dt; if (p.dl > 0) continue; } p.t += dt; const u = p.t / p.life; if (u >= 1) { p.on = false; this.P.array[i * 4 + 3] = 0; continue; } this.P.array[i * 4 + 3] = lerp(p.s0, p.s1, easeOut(u)); this.K.array[i * 4 + 1] = u; } this.P.needsUpdate = this.K.needsUpdate = true; if (!live) this.m.visible = false; }
  clear() { for (let i = 0; i < this.n; i++) { this.p[i].on = false; this.P.array[i * 4 + 3] = 0; } this.P.needsUpdate = true; this.m.visible = false; }
}
const grow = u => (u < 0.12 ? 0.35 + (u / 0.12) * 0.65 : u > 0.6 ? 1 - ((u - 0.6) / 0.4) ** 2 : 1);
const POSE = {
  star: (p, u, s, q) => { s.multiplyScalar(grow(u)); if (p.m) { q.copy(FACE.q).multiply(QZ.setFromEuler(E1.set(0.35 * Math.sin(p.ry), 0.5 * Math.sin(p.rx), p.rz))); } },
  ball: (p, u, s) => { if (p.m === 1) { s.multiplyScalar(u < 0.3 ? easeOut(u / 0.3) : 1 - ((u - 0.3) / 0.7) ** 1.6); } else { const v = Math.min(0.7, Math.abs(p.vy) * 0.09); s.set(p.s * (1 - v * 0.35), p.s * (1 + v), p.s * (1 - v * 0.35)).multiplyScalar(u > 0.7 ? 1 - (u - 0.7) / 0.3 : 1); } },
  shard: (p, u, s) => { s.multiplyScalar(u > 0.55 ? 1 - (u - 0.55) / 0.45 : 1); },
  jet: (p, u, s) => { const h = u < 0.32 ? easeOut(u / 0.32) : 1 - ((u - 0.32) / 0.68) ** 2.1, w = p.m ? 0.55 + 0.75 * easeOut(u) : 0.75 + 0.35 * u; s.set(p.s * w, Math.max(0.0001, p.sy * h), p.s * w); },
  bolt: (p, u, s) => { const f = Math.floor(p.t * 22 + p.m), w = u < 0.12 ? 1.5 : u > 0.72 ? (1 - u) / 0.28 : f % 3 === 1 ? 0.72 : 1; s.set((f % 2 ? -1 : 1) * w * p.s, u < 0.1 ? Math.max(0.05, u / 0.1) : 1, 1); if (u < 0.1) p.y = 6 * (1 - u / 0.1); else p.y = 0; },
};
const QZ = new T.Quaternion(), TINT = new T.Color();
const PARTY = ['#ff4d5e', '#ff9838', '#ffd23f', '#5fd6b7', '#4cb8ff', '#8f6bff', '#ff7eb6', '#fff3dc'];
// ── 第二輪特效的內部零件 ──
// 寶箱的蓋子（props2.js 的 Chest 也用這一份，打開時飛出去的才會是同一個蓋子）。p：有 add() 的零件合併器；M：蓋子底面中心的位置；w：旗標
const QM = [[-0.125, 0.085], [-0.095, 0.17], [0, 0.205], [0.1, 0.165], [0.118, 0.07], [0.055, -0.005], [0.004, -0.06], [0, -0.115]];
export const qmark = (p, M, c, k = 1, o = NONE, r = 0.047) => { p.add(tube(QM.map(q => [q[0], q[1], 0]), r, 26, 8), M.clone().multiply(mx(0, 0, 0, 0, 0, 0, k)), c, o); for (const q of [QM[0], QM[7]]) p.add(G.ball(r, 10, 8), M.clone().multiply(mx(q[0] * k, q[1] * k, 0, 0, 0, 0, k)), c, o); p.add(G.ball(r * 1.25, 12, 9), M.clone().multiply(mx(0, -0.215 * k, 0, 0, 0, 0, k)), c, o); };
export function chestLid(p, kind, M, w = 0) {
  const gold = kind === 'buff', W = 0.45, D = 0.345, H = 0.28, at = (...a) => M.clone().multiply(mx(...a)), gm = { m: 0.42, r: 0.34, e: 0, w }, cs = gold ? ['#f59a00', '#ffae0a'] : ['#f23a4c', '#2f7ff2'], trim = gold ? '#4a22a8' : '#f0c078', to = gold ? { r: 0.3, e: 0.06, w } : { r: 0.5, e: 0.08, w };
  for (let i = 0; i < 5; i++) { const x0 = -W + i * 0.18; p.add(surf(20, 6, (u, v, o) => { const a = u * PI, b = 1 - 0.07 * Math.abs(v * 2 - 1) ** 5; o.set(x0 + v * 0.18, Math.sin(a) * H * b, Math.cos(a) * D * b); }, false), M, cs[i % cs.length], gold ? gm : { r: 0.42, e: 0.1, w }); } // 五塊拱形的木板
  for (const q of [-1, 1]) { p.add(surf(20, 1, (u, v, o) => { const a = (q > 0 ? u : 1 - u) * PI; o.set(q * W, Math.sin(a) * H * (1 - v), Math.cos(a) * D * (1 - v)); }, false), M, cs[0], gold ? gm : { r: 0.42, e: 0.1, w }); p.add(new T.TubeGeometry(new T.CatmullRomCurve3(Array.from({ length: 13 }, (_, i) => { const a = (i / 12) * PI; return new T.Vector3(q * W, Math.sin(a) * H, Math.cos(a) * D); })), 22, 0.047, 8), M, trim, to); }
  p.add(G.box(0.99, 0.085, 0.08, 0.035, 1), at(0, 0.012, D), gold ? '#ffc93a' : trim, gold ? gm : to).add(G.box(0.99, 0.085, 0.08, 0.035, 1), at(0, 0.012, -D), gold ? '#ffc93a' : trim, gold ? gm : to);
  for (const [z, ry] of [[1, 0], [-1, PI]]) { const F = at(0, 0, 0, 0, ry, 0).multiply(mx(0, 0.225, 0.2, -0.82, 0, 0)); if (z < 0 && gold) continue; // 前後各一塊圓牌：斜著朝上，俯角鏡頭剛好正對
    p.add(G.cyl(0.27, 0.285, 0.09, 36), F.clone().multiply(mx(0, 0, 0, PI / 2)), gold ? '#4a22a8' : '#fff3dc', { r: 0.35, e: gold ? 0.06 : 0.14, w }).add(G.tor(0.275, 0.032, 8, 36), F.clone().multiply(mx(0, 0, 0.035)), gold ? '#ffc21a' : '#ffcf33', gold ? gm : { r: 0.3, e: 0.12, w });
    if (gold) p.add(pillow(5, 0.52, 0.4, 40, 3), F.clone().multiply(mx(0, -0.005, 0.06, 0, 0, 0, 0.235)), '#ffc61a', { r: 0.3, e: 0.16, w }); else qmark(p, F.clone().multiply(mx(0, 0.005, 0.07)), '#4a2bb8', 0.98, { r: 0.3, e: 0.12, w }, 0.056); }
  return p;
}
// 地上的水漬、奶油漬，和面向鏡頭的一大坨奶油。kind：0 水漬、1 奶油漬、2 面向鏡頭的奶油
class Stains {
  constructor(scene, n = 16) {
    this.n = n; this.i = 0; this.p = Array.from({ length: n }, () => ({ on: false, t: 0, life: 1 })); const g = (this.g = new T.InstancedBufferGeometry()), at = k => { const a = new T.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(T.DynamicDrawUsage); g.setAttribute(k, a); return a; };
    g.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = n; this.P = at('iP'); this.K = at('iK');
    this.m = new T.Mesh(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, premultipliedAlpha: true, fog: false, side: T.DoubleSide, ...DECAL,
      vertexShader: `attribute vec4 iP, iK; varying vec2 q; varying vec4 k; void main(){ q = position.xy; k = iK; vec4 m; if (iK.x > 1.5) { m = viewMatrix * vec4(iP.xyz, 1.); m.xy += position.xy * iP.w; m.z += .7; } else m = viewMatrix * vec4(iP.x + position.x * iP.w, iP.y, iP.z - position.y * iP.w, 1.); gl_Position = projectionMatrix * m; if (iP.w <= 0.) gl_Position = vec4(9., 9., 9., 1.); }`,
      fragmentShader: `varying vec2 q; varying vec4 k; ${SATU} ${NOISE}
        float shape(vec2 p, float u){ float r = length(p), a = atan(p.y, p.x), s = k.z; // 圓圓的一灘＋往外噴的手指頭，外加幾滴小的
          float lob = k.x < .5 ? .075 * sin(a * 3. + s) + .055 * sin(a * 5. - s * 2.) + .03 * sin(a * 8. + s * 3.) : .10 * sqrt(.5 + .5 * sin(a * 6. + s)) + .11 * sqrt(.5 + .5 * sin(a * 4. - s * 1.7)) - .10;
          float d = r - (k.x < .5 ? .70 : .60) - lob; for (int i = 0; i < 5; i++) { float n = float(i), b = n * 1.2566 + s + h21(vec2(n, s)) * .7; d = min(d, length(p - vec2(cos(b), sin(b)) * (.86 + .04 * sin(n * 9. + s))) - .035 - .04 * h21(vec2(s, n + 4.))); } return d; }
        void main(){ float u = k.y, gr = k.x < .5 ? smoothstep(0., .10, u) : smoothstep(0., .2, u); vec2 p = q / max(.25 + .75 * gr, .01); if (k.x > 1.5) p.y += max(0., u - .35) * .35 * (.4 + pow(.5 + .5 * sin(p.x * 11. + k.z), 2.)); // 奶油往下流
          float dry = smoothstep(.45, 1., u) * (k.x > 1.5 ? .0 : .5), d = shape(p, u) + dry, px = fwidth(d) + .001, a = smoothstep(px, -px, d); float hi = smoothstep(.0, -.09, d), e = .02; vec2 g = vec2(shape(p + vec2(e, 0.), u), shape(p + vec2(0., e), u)) - shape(p, u);
          float lit = dot(normalize(g + 1e-5), normalize(vec2(-.6, .8))) * (1. - hi); vec3 c; float A;
          if (k.x < .5) { float sp = smoothstep(.05, .02, abs(length(p - vec2(-.04, .04)) - .42)) * smoothstep(.75, .95, dot(normalize(p + 1e-4), normalize(vec2(-.7, .7)))); c = mix(${lin('#3aa6ee')}, ${lin('#7fd0ff')}, hi) + max(lit, 0.) * .5 + sp * .7; A = (.55 + .3 * (1. - hi)) * smoothstep(1., .7, u); }
          else { c = mix(${lin('#f4dfc0')}, ${lin('#fff8ea')}, saturate(hi + lit * .8)) * 1.06; A = smoothstep(1., k.x > 1.5 ? .72 : .8, u); }
          a *= A; if (a < .003) discard; gl_FragColor = vec4(c * a, a); }` })); this.m.frustumCulled = false; this.m.renderOrder = 3; this.m.visible = false; scene.add(this.m);
  }
  add(kind, x, y, z, s, life, seed) { const i = this.i, p = this.p[i], f = i * 4, P = this.P.array, K = this.K.array; this.i = (i + 1) % this.n; p.on = true; p.t = 0; p.life = life; P[f] = x; P[f + 1] = y; P[f + 2] = z; P[f + 3] = s; K[f] = kind; K[f + 1] = 0; K[f + 2] = seed; this.m.visible = true; }
  update(dt) { if (!this.m.visible) return; let live = 0; for (let i = 0; i < this.n; i++) { const p = this.p[i]; if (!p.on) continue; live++; p.t += dt; const u = p.t / p.life; if (u >= 1) { p.on = false; this.P.array[i * 4 + 3] = 0; continue; } this.K.array[i * 4 + 1] = u; } this.P.needsUpdate = this.K.needsUpdate = true; if (!live) this.m.visible = false; }
  clear() { for (let i = 0; i < this.n; i++) { this.p[i].on = false; this.P.array[i * 4 + 3] = 0; } this.P.needsUpdate = true; this.m.visible = false; }
}
const POSE2 = {
  lid: (p, u, s) => { s.multiplyScalar(u > 0.72 ? 1 - (u - 0.72) / 0.28 : 1); },
  beam: (p, u, s) => { const w = u < 0.15 ? 0.5 + (u / 0.15) * 0.5 : 1 - ((u - 0.15) / 0.85) ** 1.5; s.set(p.s * w, Math.max(0.0001, p.sy * easeOut(u * 2.2)), p.s * w); },
  halo: (p, u, s) => { const R = p.s * (0.72 + 0.34 * easeOut(u)); s.set(R, Math.max(0.0001, p.s * 1.5 * (1 - u ** 3)), R); if (u > 0.7) { const q = 1 - (u - 0.7) / 0.3; s.x *= 0.35 + 0.65 * q; s.z *= 0.35 + 0.65 * q; s.y *= q; } },
  mon: (p, u, s) => { s.multiplyScalar(u < 0.12 ? 0.4 + u * 5 : u > 0.88 ? 1 - (u - 0.88) * 5 : 1); },
};
const MORE = ['lidT', 'lidB', 'beam', 'halo', 'mon', 'stain'];
export class Sparks {
  constructor(stage, fx) {
    this.s = stage; this.fx = fx; const sc = stage.scene, inst = (k, o) => toy({ vertexColors: false, key: 'pr-' + k, rim: 1, ...o }); this.r = rng32(41);
    this.star = new Swarm(sc, pillow(5, 0.52, 0.36, 40, 3), inst('star', { roughness: 0.35, fsN: 'totalEmissiveRadiance += diffuseColor.rgb * .34;' }), 220, false);
    this.ball = new Swarm(sc, new T.SphereGeometry(1, 20, 14), inst('ball', { roughness: 0.55, rim: 1.3, fsN: 'totalEmissiveRadiance += diffuseColor.rgb * .16;' }), 160);
    this.shard = new Swarm(sc, surf(4, 7, (u, v, o) => { const w = Math.sin(v * PI) ** 0.6 * 0.5 + 0.02, x = (u - 0.5) * 2 * w, y = v * 2 - 1; o.set(x, y, 0.35 * (1 - x * x - y * y)); }, false), inst('shard', { roughness: 0.2, side: T.DoubleSide, fsN: 'totalEmissiveRadiance += diffuseColor.rgb * .22;' }), 140, false);
    const wm = inst('water', { roughness: 0.08, rim: 1.8, vsHead: 'varying float vH;', vs: 'vH = position.y;', fsHead: 'varying float vH;', fs: `diffuseColor.rgb = mix(${lin('#2f9fe8')}, ${lin('#d8f6ff')}, smoothstep(.15, 1., vH));`, fsN: 'totalEmissiveRadiance += diffuseColor.rgb * .22;' });
    // 水柱：中間一根胖水柱（頂端圓圓的），外圍一圈往外翻的水花
    this.jet = new Swarm(sc, G.lathe([[0.001, 1], [0.1, 0.98], [0.17, 0.91], [0.18, 0.82], [0.14, 0.7], [0.13, 0.5], [0.18, 0.25], [0.32, 0.06], [0.46, 0]], 28), wm, 10);
    this.lip = new Swarm(sc, surf(72, 12, (u, v, o) => { const a = u * TAU, n = 0.5 + 0.5 * Math.cos(a * 9), H = 0.5 + 0.5 * n ** 0.8, t = v < 0.5 ? v * 2 : 2 - v * 2, th = (v < 0.5 ? 1 : -1) * 0.055 * Math.cos((t - 0.5) * 2) ** 1, R = 0.42 + 0.46 * t * t * (0.75 + 0.25 * n) + th * (1 - t * 0.4); o.set(Math.sin(a) * R, t * H, -Math.cos(a) * R); }), wm, 10);
    // 閃電：粗的鋸齒帶，三層（橘色外框、黃、白芯），前後錯開一點
    const L = [[0.1, 6.2], [-0.32, 4.95], [0.16, 4.7], [-0.3, 3.45], [0.24, 3.2], [-0.16, 1.95], [0.26, 1.72], [0, 0]], pos = [], col = [], lay = (pts, w, c, k, z) => { const p = zig(pts, w); C1.set(c); for (let i = 0; i < p.length; i += 3) { pos.push(p[i], p[i + 1], z); col.push(C1.r * k, C1.g * k, C1.b * k); } };
    const side = [[[-0.3, 3.45], [-0.62, 3.0], [-0.5, 2.85], [-0.86, 2.3]], [[0.24, 3.2], [0.6, 2.75], [0.46, 2.6], [0.8, 2.0]]];
    for (const [w, c, k, z] of [[0.25, '#ff7a00', 1, 0], [0.18, '#ffd000', 1.25, 0.03], [0.075, '#fff6cf', 1.7, 0.06]]) { lay(L, t => w * (t > 0.99 ? 0.25 : 1), c, k, z); for (const q of side) lay(q, t => w * 0.62 * (1 - t) + 0.004, c, k, z); }
    const bg = new T.BufferGeometry(); bg.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); bg.setAttribute('color', new T.Float32BufferAttribute(col, 3)); this.bolt = new Swarm(sc, bg, new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide, fog: false }), 10, false);
    this.card = new Cards(sc); this.more(sc);
  }
  more(sc) { // 第二輪：蓋子、光柱、上升光環、飛過去的金幣、水漬與奶油漬
    for (const [k, kind] of [['lidT', 'toy'], ['lidB', 'buff']]) this[k] = new Swarm(sc, chestLid(new Parts(), kind, mx(0, -0.1, 0)).done(), knee(solid('lid', { side: T.DoubleSide }), 'vP.x'), 6);
    this.beam = new Swarm(sc, new T.CylinderGeometry(1.25, 0.8, 1, 32, 1, true).translate(0, 0.5, 0), new T.ShaderMaterial({ transparent: true, depthWrite: false, premultipliedAlpha: true, fog: false, side: T.DoubleSide, uniforms: { uTime: SHARED.uTime }, vertexShader: 'varying vec2 vUv; varying vec3 c; varying float f; void main(){ vUv = uv; c = instanceColor; vec4 m = modelViewMatrix * instanceMatrix * vec4(position, 1.); vec3 n = normalize(normalMatrix * normalize(vec3(normal.x, 0., normal.z))); f = abs(dot(n, normalize(-m.xyz))); gl_Position = projectionMatrix * m; }',
      fragmentShader: `uniform float uTime; varying vec2 vUv; varying vec3 c; varying float f; ${SATU} void main(){ float y = saturate(vUv.y), s = .6 + .4 * sin(vUv.x * 6.28318 * 9. + uTime * 3.) * sin(vUv.x * 6.28318 * 4. - uTime * 2.); float a = pow(1. - y, 1.3) * s * smoothstep(.0, .6, f) * smoothstep(0., .1, y) * .6; gl_FragColor = vec4(c * a, a * .5); }` }), 8, false); this.beam.m.renderOrder = 6;
    this.halo = new Swarm(sc, G.tor(1, 0.055, 8, 48).rotateX(PI / 2), new T.MeshBasicMaterial({ fog: false }), 16, false);
    const p = new Parts(), gm = { m: 0.75, r: 0.25, e: 0.25 }; p.add(G.lathe([[0.001, -0.04], [0.2, -0.04], [0.21, -0.062], [0.27, -0.062], [0.3, -0.03], [0.3, 0.03], [0.27, 0.062], [0.21, 0.062], [0.2, 0.04], [0.001, 0.04]], 28).rotateX(PI / 2), null, '#ffc414', gm);
    for (const q of [-1, 1]) for (const [x, y, a, b] of [[0, -0.05, 0.082, 0.068], [-0.115, 0.03, 0.036, 0.046], [-0.042, 0.092, 0.036, 0.048], [0.042, 0.092, 0.036, 0.048], [0.115, 0.03, 0.036, 0.046]]) p.add(G.ball(1, 10, 7), mx(x, y, q * 0.04, 0, 0, 0, a, b, 0.03), '#ffec8a', { r: 0.3, e: 0.3 });
    this.mon = new Swarm(sc, p.done(), knee(solid('mon'), 'vP.x'), 40); this.stain = new Stains(sc);
  }
  chest(x, z, kind = 'toy') { // 寶箱打開：蓋子翻著飛走、光往上衝、星星噴出來
    const b = kind === 'buff', r = this.r, a = r() * TAU, p = this[b ? 'lidB' : 'lidT'].add('#ffffff'); p.x = x; p.y = 0.62; p.z = z; p.vx = Math.cos(a) * 2.1; p.vz = -0.8 - r(); p.vy = b ? 8.6 : 7.6; p.g = 17; p.rx = 0; p.wx = -9 - r() * 3; p.wz = (r() - 0.5) * 7; p.life = 0.95; p.floor = 0.15;
    const q = this.beam.add(b ? '#ffb81c' : '#8fd4ff', 1.15); q.x = x; q.y = 0.1; q.z = z; q.s = b ? 0.5 : 0.52; q.sy = b ? 4.6 : 2.5; q.life = b ? 0.75 : 0.5;
    this.card.add(GLOW, x, 0.7, z, 0.9, 1.4, 0.3, b ? '#ffc22a' : '#fff0b8', b ? 0.7 : 0.8); this.card.add(WAVE, x, 0.045, z, 0.5, b ? 2.1 : 1.5, 0.42, b ? '#ffcf33' : '#ff6f8f', 1.05); if (b) this.card.add(WAVE, x, 0.05, z, 0.4, 1.6, 0.5, '#fff0b0', 1.1, { dl: 0.1 }); this.card.add(GLI, x, 0.8, z, b ? 1.5 : 1, 0.5, 0.26, '#fff3c0', 1.7);
    this.stars(x, 0.55, z, b ? 18 : 11, b ? ['#ffc61a', '#ffe27a', '#fff3c4', '#ff4d7e'] : ['#ff4d5e', '#4cb8ff', '#ffd23f', '#fff3dc'], { v: b ? 3.4 : 2.8, up: b ? 8.2 : 6.6, s: b ? 0.23 : 0.19, life: b ? 0.95 : 0.75, r: 0.2, d: 1.1, g: 13 });
    this.drops(x, 0.12, z, 8, '#fff3e0', { v: 2.4, up: 0.8, s: 0.17, life: 0.45, r: 0.45, m: 1, d: 4, g: 0 });
  }
  water(x, z, R = 1.9) { // 水球落地：半徑 R 是真正會潑到人的範圍，水漬和水圈照它畫
    const r = this.r; let p = this.lip.add('#ffffff'); p.x = x; p.y = -0.03; p.z = z; p.s = R * 0.72; p.sy = R * 0.62; p.life = 0.5; p.m = 1; p.ry = r() * TAU; p = this.lip.add('#ffffff'); p.x = x; p.y = -0.03; p.z = z; p.s = R * 0.4; p.sy = R * 0.8; p.life = 0.42; p.m = 1; p.ry = r() * TAU;
    this.stain.add(0, x, 0.02, z, R * 1.14, 2.6, r() * 40); this.card.add(RIP, x, 0.05, z, R * 0.35, R * 1.07, 0.5, '#f2fdff', 1.1); this.card.add(GLI, x, 0.7, z, 1.1, 0.5, 0.2, '#dff6ff', 1.6);
    this.drops(x, 0.25, z, 20, ['#5cc2f7', '#a6e4ff', '#e2f8ff'], { v: R * 2, up: 5, s: 0.15, life: 0.75, r: R * 0.25 }); this.drops(x, 0.4, z, 10, ['#3aa6ee', '#d8f6ff'], { v: R * 0.9, up: 7.4, s: 0.12, life: 0.85, r: 0.2 });
  }
  splat(x, y, z, color) { // 奶油派砸中：一大坨黏在畫面上往下流，奶油塊四濺，櫻桃飛走。給 color 就改成那個顏色的小水花（水槍噴到人）
    if (color) { this.drops(x, y, z, 9, [color, '#e2f8ff'], { v: 2.8, up: 2.8, s: 0.1, life: 0.5, r: 0.35, g: 12 }); this.card.add(HOOP, x, y, z, 0.35, 0.75, 0.22, '#e2f8ff', 1, { a: 0.7 }); return; }
    const r = this.r, cr = ['#fff8ea', '#fff3dc', '#ffeccb']; this.stain.add(2, x, y, z, 0.98, 0.6, r() * 40); if (y < 3) this.stain.add(1, x, 0.022, z + 0.25, 0.72, 1.8, r() * 40); this.card.add(HOOP, x, y, z, 0.6, 1.35, 0.26, '#fff3dc', 1, { a: 0.8 });
    this.drops(x, y, z, 15, cr, { v: 3.5, up: 3.8, s: 0.17, life: 0.7, r: 0.3, g: 12 }); this.drops(x, y + 0.2, z, 8, cr, { v: 1.6, up: 5.6, s: 0.12, life: 0.8, r: 0.2 }); let p; for (let i = 0; i < 6; i++) { const a = r() * TAU, v = 3 + r() * 2; p = this.shard.add('#e0a050'); p.x = x; p.y = y; p.z = z; p.vx = Math.cos(a) * v; p.vz = Math.sin(a) * v; p.vy = 2 + r() * 3; p.g = 11; p.d = 1; p.s = 0.09 + r() * 0.05; p.life = 0.6; p.wx = 9; p.wz = 7; }
    p = this.ball.add('#e8112d'); p.x = x; p.y = y + 0.2; p.z = z; p.vx = (r() - 0.5) * 3; p.vz = 1.5; p.vy = 6.4; p.g = 13; p.s = 0.11; p.life = 0.95; p.floor = 0.11;
  }
  bonk(x, y, z, gold) { // 槌子打中：中間留空（看得到被打扁的毛孩），只有地上的衝擊波＋貼著地往外飛的小星星
    const k = gold ? 1.2 : 1; this.card.add(WAVE, x, 0.05, z, 0.75, 1.45 * k, 0.28, gold ? '#ffb80f' : '#ff4d7e', 1); this.card.add(WAVE, x, 0.055, z, 0.6, 1.1 * k, 0.24, '#fff8ea', 0.95, { dl: 0.06, a: 0.8 });
    this.stars(x, y, z, gold ? 9 : 7, gold ? ['#ffc61a', '#ffc61a', '#ff4d7e'] : ['#ffd23f', '#ffd23f', '#5fe0f0'], { v: 3.9 * k, up: 2.7, s: gold ? 0.17 : 0.145, life: 0.48, r: 0.62, k: 1 }); this.drops(x, 0.1, z, gold ? 9 : 7, '#fff3e0', { v: 3.4 * k, up: 0.5, s: 0.1, life: 0.3, r: 0.75, m: 1, d: 4.5, g: 0 });
  }
  buff(x, y, z, color = '#ffc61a') { // 得到 Buff：三圈光環從腳往頭上升。(x, y, z) 是身體中心（y 約 0.7）
    for (let i = 0; i < 3; i++) { const p = this.halo.add(i === 1 ? '#fff3c4' : color, 1.15); p.x = x; p.y = y - 0.62; p.z = z; p.vy = 3.1; p.d = 0.9; p.s = 0.78; p.life = 0.62; p.dl = i * 0.12; }
    this.card.add(WAVE, x, 0.05, z, 0.3, 1.25, 0.4, color, 1.05); const r = this.r; for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU, p = this.star.add(i % 3 ? color : '#fff3c4', 1.15); p.x = x + Math.cos(a) * 0.72; p.z = z + Math.sin(a) * 0.72; p.y = y - 0.55 + r() * 0.2; p.vy = 2.6 + r() * 1.8; p.d = 0.6; p.g = 0; p.s = 0.12 + r() * 0.07; p.life = 0.55 + r() * 0.3; p.dl = r() * 0.25; p.m = 1; p.rz = r() * TAU; p.wz = 5; p.wx = 5; p.wy = 4; }
  }
  steal(x0, z0, x1, z1, n = 4) { // 金幣一枚接一枚拋過去，到了閃一下
    const r = this.r, D = 0.52, g = 15; for (let i = 0; i < Math.min(12, n); i++) { const p = this.mon.add('#ffffff'), ox = (r() - 0.5) * 0.5, oz = (r() - 0.5) * 0.4; p.x = x0 + ox; p.y = 0.8; p.z = z0 + oz; p.vx = (x1 - x0 - ox) / D; p.vz = (z1 - z0 - oz) / D; p.g = g; p.vy = (g * D) / 2; p.s = 1.05; p.life = D; p.dl = i * 0.07 + 0.0001; p.rx = -0.5; p.ry = r() * 3; p.wy = 9; this.card.add(GLI, x1, 0.9, z1, 0.8, 0.4, 0.2, '#fff0b0', 1.7, { dl: p.dl + D }); }
    this.stars(x0, 0.9, z0, 5, '#ffdf66', { v: 2.2, up: 3.4, s: 0.13, life: 0.45 });
  }
  // 往外噴一把星星
  stars(x, y, z, n, c, o = NONE) { const r = this.r; for (let i = 0; i < n; i++) { const a = ((i + r() * 0.7) / n) * TAU, v = (o.v ?? 3) * (0.75 + r() * 0.5), p = this.star.add(Array.isArray(c) ? c[i % c.length] : c, o.k ?? 1.15); p.x = x + Math.cos(a) * (o.r ?? 0.12); p.y = y; p.z = z + Math.sin(a) * (o.r ?? 0.12) * 0.7; p.vx = Math.cos(a) * v; p.vz = Math.sin(a) * v; p.vy = (o.up ?? 3) * (0.75 + r() * 0.5); p.g = o.g ?? 11; p.d = o.d ?? 1.6; p.s = (o.s ?? 0.15) * (0.75 + r() * 0.5); p.life = (o.life ?? 0.55) * (0.8 + r() * 0.4); p.floor = o.floor ?? 0.1; p.m = 1; p.rz = r() * TAU; p.wz = (r() - 0.5) * 14; p.rx = r() * TAU; p.wx = 7; p.ry = r() * TAU; p.wy = 6; } }
  drops(x, y, z, n, c, o = NONE) { const r = this.r; for (let i = 0; i < n; i++) { const a = ((i + r() * 0.8) / n) * TAU, v = (o.v ?? 2) * (0.6 + r() * 0.6), p = this.ball.add(Array.isArray(c) ? c[i % c.length] : c); p.x = x + Math.cos(a) * (o.r ?? 0.2); p.y = y + r() * 0.15; p.z = z + Math.sin(a) * (o.r ?? 0.2); p.vx = Math.cos(a) * v; p.vz = Math.sin(a) * v; p.vy = (o.up ?? 4) * (0.6 + r() * 0.6); p.g = o.g ?? 13; p.d = o.d ?? 0.4; p.s = (o.s ?? 0.08) * (0.6 + r() * 0.8); p.life = (o.life ?? 0.7) * (0.8 + r() * 0.4); p.m = o.m ?? 0; p.dl = r() * (o.dl ?? 0); } }
  coin(x, y, z, k = 1) {
    const b = k >= 5; this.card.add(GLI, x, y, z, b ? 1.1 : 0.7, b ? 0.7 : 0.4, b ? 0.34 : 0.24, '#fff0b0', 1.8); this.card.add(HOOP, x, y, z, b ? 0.35 : 0.2, b ? 1.05 : 0.58, b ? 0.36 : 0.28, '#ffd23a', 1);
    this.stars(x, y, z, b ? 13 : 5, b ? ['#ffc61a', '#ffe27a', '#ffc61a', '#ff3f63'] : ['#ffc61a', '#ffdf66'], { v: b ? 2.8 : 1.5, up: b ? 5.6 : 4.2, s: b ? 0.2 : 0.145, k: 1.1, life: b ? 0.72 : 0.5, floor: -9 });
  }
  hit(x, y, z, color = '#ffd23f', k = 1) { // k：大小倍率
    const a = this.r() * 6; this.card.add(BURST, x, y, z, 0.55 * k, 1.3 * k, 0.3, color, 1.15, { rot: a, a: 1 }); this.card.add(HOOP, x, y, z, 0.6 * k, 1.4 * k, 0.3, '#fff8ea', 1.1, { dl: 0.05, a: 0.75 });
    this.stars(x, y, z, Math.round(7 * Math.min(1, k)), color, { v: 4.4 * k, up: 3.2 * k, s: 0.2 * k, life: 0.62, r: 0.3 }); this.stars(x, y, z, Math.round(5 * Math.min(1, k)), '#fff3c4', { v: 3.4 * k, up: 4.4 * k, s: 0.13 * k, life: 0.5, r: 0.25, k: 1.4 });
  }
  dash(x, z, yaw = 0, color = '#ffffff') { // (x, z) 是起跑點，氣流往後拉
    const s = Math.sin(yaw), c = Math.cos(yaw), r = this.r; this.card.add(WIND, x - s * 1.7, 0.05, z - c * 1.7, 1.9, 2.7, 0.46, color, 1, { rot: yaw, w: 0.4, a: 0.95 }); this.card.add(WAVE, x - s * 0.1, 0.045, z - c * 0.1, 0.45, 1.3, 0.32, '#fff8ea', 1.1, { a: 0.75 });
    for (let i = 0; i < 9; i++) { const q = (r() - 0.5) * 1.5, v = 1.6 + r() * 5, p = this.ball.add(i % 3 ? '#fff6e2' : color); p.x = x - s * 0.3 + (r() - 0.5) * 0.5; p.y = 0.1; p.z = z - c * 0.3 + (r() - 0.5) * 0.5; p.vx = -s * v + c * q; p.vz = -c * v - s * q; p.vy = 0.7 + r() * 1.3; p.d = 3; p.g = 0.5; p.s = 0.1 + r() * 0.14; p.life = 0.32 + r() * 0.26; p.m = 1; p.floor = 0.05; }
  }
  splash(x, z, y = -0.5) { // y：水面高度（場地的水面在 −0.5）
    const r = this.r; let p = this.jet.add('#ffffff'); p.x = x; p.y = y - 0.04; p.z = z; p.s = 1.35; p.sy = 2.5; p.life = 0.62; p.ry = r() * TAU; p = this.lip.add('#ffffff'); p.x = x; p.y = y - 0.04; p.z = z; p.s = 1.15; p.sy = 1.05; p.life = 0.5; p.m = 1; p.ry = r() * TAU;
    this.card.add(RIP, x, y + 0.05, z, 0.6, 2.5, 0.85, '#f2fdff', 1.15); this.card.add(RIP, x, y + 0.05, z, 0.4, 1.7, 0.75, '#e4faff', 1.1, { dl: 0.2 });
    this.drops(x, y + 0.3, z, 16, ['#8fdcff', '#d8f6ff', '#5cc2f7'], { v: 2.7, up: 6.4, s: 0.125, life: 0.85, r: 0.35 }); this.drops(x, y + 1.6, z, 8, ['#d8f6ff', '#a6e4ff'], { v: 1.4, up: 3.6, s: 0.1, life: 0.7, r: 0.12, dl: 0.1 });
  }
  boom(x, y, z, r0 = 2) {
    const r = this.r, R = r0; this.card.add(BURST, x, y + 0.4, z, R * 0.4, R * 0.98, 0.34, '#ff4a24', 1, { rot: r() * 6, a: 1 }); this.card.add(GLOW, x, y + 0.4, z, R * 0.9, R * 1.5, 0.28, '#ffb020', 1.1); this.card.add(WAVE, x, 0.05, z, R * 0.3, R, 0.42, '#ffcf33', 1.1); this.card.add(WAVE, x, 0.055, z, R * 0.2, R * 0.8, 0.5, '#ff5fae', 1.05, { dl: 0.09 });
    this.stars(x, y + 0.3, z, 14, PARTY, { v: R * 2.5, up: 5.5, s: 0.23, life: 0.8, r: 0.4, d: 2 });
    for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU + r() * 0.3, v = R * (1.6 + r()), p = this.ball.add(i % 2 ? '#fff3dc' : PARTY[(i >> 1) % 7]); p.x = x + Math.cos(a) * 0.3; p.y = y + 0.2; p.z = z + Math.sin(a) * 0.3; p.vx = Math.cos(a) * v; p.vz = Math.sin(a) * v; p.vy = 0.6 + r() * 2.2; p.d = 4; p.s = R * (0.13 + r() * 0.09); p.life = 0.45 + r() * 0.3; p.m = 1; p.floor = 0.1; }
    const f = this.fx; if (f?.paper) for (let i = 0; i < 90; i++) { const a = r() * TAU, v = R * (1.5 + r() * 2.6); f.paper.add({ x, y: y + 0.4, z, vx: Math.cos(a) * v, vy: 3.5 + r() * 5, vz: Math.sin(a) * v, p: r() * TAU, w: 5 + r() * 7, s: 1.1 + r() * 0.9, life: 1.5 + r() * 1.2 }, PARTY[i % 8]); }
  }
  zap(x, z) {
    const r = this.r, p = this.bolt.add('#ffffff'); p.x = x; p.y = 0; p.z = z; p.s = 1; p.life = 0.27; p.m = Math.floor(r() * 2); this.card.add(SPOT, x, 0.05, z, 1.7, 2.1, 0.34, '#ffdc3c', 1.1); this.card.add(WAVE, x, 0.055, z, 0.3, 1.5, 0.36, '#ffe14a', 1.1); this.card.add(BURST, x, 0.35, z, 0.45, 0.95, 0.26, '#ff8c00', 1, { rot: r() * 6, a: 1 }); this.card.add(GLOW, x, 1.6, z, 1.6, 1.9, 0.22, '#ffd84a', 0.45);
    this.stars(x, 0.3, z, 8, ['#ffe45c', '#fff6c8'], { v: 4.2, up: 4, s: 0.15, k: 1.15, life: 0.48, r: 0.25 });
  }
  poof(x, y, z, color = '#fff3dc') {
    const r = this.r; TINT.set('#fff6e6').lerp(C2.set(color), 0.42); for (let i = 0; i < 18; i++) { const a = i * 2.4, b = (i / 18) * 1.5 - 0.35, q = Math.sqrt(Math.max(0, 1 - b * b * 0.6)), v = 2.1 + r() * 1.1, p = this.ball.add(i % 3 === 1 ? TINT : '#fff6e6'); p.x = x + Math.cos(a) * q * 0.18; p.y = y + b * 0.2; p.z = z + Math.sin(a) * q * 0.18; p.vx = Math.cos(a) * q * v; p.vy = b * v * 0.8 + 0.7; p.vz = Math.sin(a) * q * v; p.d = 5; p.g = -0.6; p.s = 0.15 + r() * 0.17; p.life = 0.4 + r() * 0.28; p.m = 1; p.floor = 0.1; }
    this.stars(x, y + 0.1, z, 5, '#ffe27a', { v: 2.6, up: 2.8, s: 0.11, life: 0.5, k: 1.4 });
  }
  pop(x, y, z, color = '#ff7eb6') {
    const r = this.r; this.card.add(HOOP, x, y, z, 0.45, 1.05, 0.26, '#fff8ea', 1.4); this.card.add(GLI, x, y, z, 1, 0.5, 0.2, '#ffffff', 2);
    for (let i = 0; i < 14; i++) { const b = 1 - (2 * (i + 0.5)) / 14, a = i * 2.39996, q = Math.sqrt(1 - b * b), v = 3.6 + r() * 2.2, p = this.shard.add(i % 4 === 3 ? '#fff3dc' : color, 1.05); p.x = x + Math.cos(a) * q * 0.4; p.y = y + b * 0.4; p.z = z + Math.sin(a) * q * 0.4; p.vx = Math.cos(a) * q * v; p.vy = b * v * 0.8 + 1.6; p.vz = Math.sin(a) * q * v; p.g = 9; p.d = 2.4; p.s = 0.15 + r() * 0.08; p.life = 0.5 + r() * 0.25; p.rx = r() * 6; p.ry = r() * 6; p.wx = 6 + r() * 9; p.wz = 5 + r() * 9; p.floor = 0.05; }
  }
  update(dt) { FACE.q.copy(this.s.dir.cam.quaternion); this.star.update(dt, POSE.star); this.ball.update(dt, POSE.ball); this.shard.update(dt, POSE.shard); this.jet.update(dt, POSE.jet); this.lip.update(dt, POSE.jet); this.bolt.update(dt, POSE.bolt); this.card.update(dt); this.lidT.update(dt, POSE2.lid); this.lidB.update(dt, POSE2.lid); this.beam.update(dt, POSE2.beam); this.halo.update(dt, POSE2.halo); this.mon.update(dt, POSE2.mon); this.stain.update(dt); }
  clear() { for (const k of ['star', 'ball', 'shard', 'jet', 'lip', 'bolt', 'card', ...MORE]) this[k].clear(); }
  dispose() { for (const k of ['star', 'ball', 'shard', 'jet', 'lip', 'bolt', 'card', ...MORE]) { const m = this[k].m; m.parent?.remove(m); m.geometry.dispose(); m.material.dispose(); if (m.isInstancedMesh) m.dispose(); } }
}

// 開場先把所有道具的著色器編好，比賽中第一次出現才不會卡一下（選用）
export function warmProps(stage) {
  const g = new T.Group(), all = [new Bubble(), new Jelly(), new Yarn(), new Popper(), new Gum(), new Magnet(), new Cloud(), new Crown(), new Balloon(), new Ring('#ffffff'), new Mill(), new Zone(), new Band()]; for (const p of all) { p.update(0.016, 1, { k: 1, loose: true, lead: true, charge: 1, r: 2, hi: 1, fin: true, r0: 5, r1: 4 }); p.g.traverse(o => { o.visible = true; }); g.add(p.g); }
  const rt = stage.r.getRenderTarget(); stage.scene.add(g); stage.r.setRenderTarget(stage.pipe.main || null); stage.r.compile(stage.scene, stage.dir.cam); stage.r.setRenderTarget(rt); stage.scene.remove(g); for (const p of all) p.dispose();
}
