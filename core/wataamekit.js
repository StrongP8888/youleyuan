// 棉花糖轉轉（わたあめ）的美術模組。規則檔不能 import 這個檔，一律從 view(V) 的 V.WA 拿。
// ・Clouds：棉花糖。每一朵是一片朝著鏡頭的方塊，在著色器裡一步一步走進去算出來的「真的有厚度的雲」：邊緣是半透明的絨毛、表面有一圈一圈繞上去的糖絲，跟著竹籤轉。
//   大小決定形狀和顏色：<20 一小撮白絲｜20 淡粉紅｜40 粉紅｜60 粉紅配天藍、長出兩側的球｜80 再加檸檬黃的頂｜95 特大、會發亮。黃金時間是一層一層的彩虹。
// ・Booth：整個攤子（高台、暖簾、招牌、風鈴、一袋一袋的棉花糖、旗子）＋每人一台機器＋等著買的小客人＋風。update(dt, t, S) 每一格呼叫，其餘的方法是事件。
// 方向：d 正值＝順時針（粉紅 #ff7eb6）、負值＝逆時針（藍 #4cb8ff）。機器上的箭頭畫在平放的方塊上，方塊的「下」朝鏡頭，所以跟手機上看到的方向一樣。
import { T, SHARED } from './stage.js';
import { G, Kit, mx, toy, text3d, hasGlyph } from './geo.js';
import { TAU, sat, clamp, lerp, smooth, back, damp, rng32 } from './util.js';

const PI = Math.PI, C1 = new T.Color(), C2 = new T.Color(), M1 = new T.Matrix4(), M2 = new T.Matrix4(), M3 = new T.Matrix4(), V1 = new T.Vector3(), V2 = new T.Vector3(), S1 = new T.Vector3(), Q1 = new T.Quaternion(), E1 = new T.Euler(), UP = new T.Vector3(0, 1, 0), HID = new T.Matrix4().makeScale(0, 0, 0);
const f3 = v => v.toFixed(4), lin = hex => { C1.set(hex); return `vec3(${f3(C1.r)}, ${f3(C1.g)}, ${f3(C1.b)})`; }, set = (m, i, x, y, z, rx, ry, rz, sx, sy = sx, sz = sx) => m.setMatrixAt(i, M1.compose(V1.set(x, y, z), Q1.setFromEuler(E1.set(rx, ry, rz)), S1.set(sx, sy, sz)));
const DM = new T.MeshBasicMaterial(), geoOf = q => q.build({ a: DM }).children[0].geometry; // 只要幾何
const dyn = (n, k) => new T.InstancedBufferAttribute(new Float32Array(n * k), k).setUsage(T.DynamicDrawUsage);
export const PINK = '#ff7eb6', BLUE = '#4cb8ff';
export const STEP = 0.5, MZ = 1.3, RIM = 0.7; // 毛孩腳下的木箱多高、機器中心在毛孩前面多遠、盆緣多高
export const radOf = s => 0.15 + 0.67 * sat(s / 100) ** 0.8; // 棉花糖的半徑
const quad = () => { const g = new T.InstancedBufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };
const NO3 = 'float h31(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); } float vn3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(mix(h31(i), h31(i + vec3(1., 0., 0.)), f.x), mix(h31(i + vec3(0., 1., 0.)), h31(i + vec3(1., 1., 0.)), f.x), f.y), mix(mix(h31(i + vec3(0., 0., 1.)), h31(i + vec3(1., 0., 1.)), f.x), mix(h31(i + vec3(0., 1., 1.)), h31(i + vec3(1.)), f.x), f.y), f.z); }';

// ───────── 棉花糖 ─────────
const cloudMat = () => new T.ShaderMaterial({ transparent: true, premultipliedAlpha: true, depthWrite: true, fog: false, toneMapped: false, uniforms: { uT: SHARED.uTime },
  vertexShader: `attribute vec4 iP, iS, iK; varying vec3 vW; varying vec4 vP, vS, vK; varying vec2 vR;
    void main(){ float sc = length(modelMatrix[0].xyz); vP = vec4((modelMatrix * vec4(iP.xyz, 1.)).xyz, iP.w * sc); vS = iS; vK = iK; vR = vec2(cos(iS.y), sin(iS.y)); vec3 rx = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]); vW = vP.xyz + (rx * position.x + up * position.y) * vP.w * 1.36; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.); }`,
  fragmentShader: `uniform mat4 projectionMatrix; uniform float uT; varying vec3 vW; varying vec4 vP, vS, vK; varying vec2 vR; ${NO3}
    float smn(float a, float b, float k){ float h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * k * .25; }
    /* 形狀：中間一顆球，越大旁邊長出越多球（左右、前後、頂上）。小的時候是繞在竹籤上的一條 */
    float map(vec3 p){
      float s = vS.x, w1 = smoothstep(.32, .5, s), w2 = smoothstep(.55, .7, s), w3 = smoothstep(.76, .88, s), sl = smoothstep(.3, .12, s);
      float d = length(p * vec3(1. + sl * .7, 1. - sl * .12, 1. + sl * .7)) - .70 - .06 * sl; d /= 1. + sl * .5;
      if (w1 > 0.) { d = smn(d, length(p - vec3(.44, -.16, .16)) - .42 * w1, .2); d = smn(d, length(p - vec3(-.40, -.02, -.24)) - .42 * w1, .2); }
      if (w2 > 0.) { d = smn(d, length(p - vec3(-.28, -.2, .44)) - .4 * w2, .18); d = smn(d, length(p - vec3(.24, .16, -.46)) - .4 * w2, .18); }
      if (w3 > 0.) { d = smn(d, length(p - vec3(.05, .56, .03)) - .43 * w3, .16); d = smn(d, length(p - vec3(.36, .34, .22)) - .32 * w3, .16); }
      return d; }
    vec3 tint(vec3 p){
      float y = p.y * 4.2, r = max(length(p.xz), .05), h = (p.x * cos(y) + p.z * sin(y)) / r, k = vK.x; vec3 a = ${lin('#fff3f0')}, pk = ${lin('#ff86bf')}, lp = ${lin('#ffc3df')}, sk = ${lin('#7fcdff')}, le = ${lin('#ffe06a')}, vi = ${lin('#c79bff')};
      vec3 c = mix(a, lp, smoothstep(.4, 1.2, k)); c = mix(c, mix(pk, lp, smoothstep(-.1, .5, h) * .45), smoothstep(1.4, 2.2, k)); float band = smoothstep(-.22, .22, h);
      c = mix(c, mix(pk, sk, band), smoothstep(2.4, 3.1, k)); c = mix(c, mix(c, le, smoothstep(.22, .42, p.y + h * .08)), smoothstep(3.4, 4.1, k)); c = mix(c, mix(c, vi, smoothstep(-.18, -.4, p.y - h * .1)), smoothstep(4.4, 5., k));
      if (vK.y > .01) { float u = p.y * .56 + .44 + h * .07; vec3 q[6]; q[0] = vi; q[1] = sk; q[2] = ${lin('#7fe8b4')}; q[3] = le; q[4] = ${lin('#ffab5e')}; q[5] = ${lin('#ff7f9f')}; float z = clamp(u, 0., .999) * 5.; vec3 rb = q[0]; for (int i = 1; i < 6; i++) rb = mix(rb, q[i], smoothstep(float(i) - .72, float(i) - .28, z)); c = mix(c, rb, vK.y); }
      return c; }
    void main(){
      vec3 ro = (cameraPosition - vP.xyz) / vP.w, rd = normalize(vW - cameraPosition); float melt = vS.w; vec3 sq = vec3(1. / (1. + .22 * melt), 1. / (1. - .62 * melt), 1. / (1. + .22 * melt));
      float b = dot(ro, rd), dd = b * b - dot(ro, ro) + 1.42; if (dd <= 0.) discard; dd = sqrt(dd); float t0 = -b - dd, t1 = -b + dd, yh = 1.12 / sq.y, ya = (yh - ro.y) / rd.y, yb = (-yh - ro.y) / rd.y; t0 = max(t0, min(ya, yb)); t1 = min(t1, max(ya, yb)); if (t1 <= t0) discard; float st = (t1 - t0) / 30., jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
      vec3 L = normalize(vec3(-.42, .8, .5)), acc = vec3(0.); float al = 0., hit = -1.;
      for (int i = 0; i < 30; i++) {
        float t = t0 + (float(i) + jit) * st; vec3 q = (ro + rd * t) * sq, p = vec3(q.x * vR.x + q.z * vR.y, q.y, q.z * vR.x - q.x * vR.y); float d = map(p); if (d > .17) continue; /* 轉的方向：角度加大＝順時針 */
        vec3 e = p + vS.z * 7.; float n1 = vn3(e * 5.2), n2 = vn3(vec3(e.x * 3.4, e.y * 19. + n1 * 3., e.z * 3.4)), n3 = vn3(e * 15.), dn = d + (n1 - .5) * .19 + (n2 - .5) * .13 + (n3 - .5) * .09;
        float den = smoothstep(.06, -.13, dn); if (den < .004) continue;
        vec3 Lr = vec3(L.x * vR.x + L.z * vR.y, L.y, L.z * vR.x - L.x * vR.y); float nl = clamp((map(p + Lr * .2) - d) / .2, -1., 1.), lit = smoothstep(-.75, .9, nl), oc = smoothstep(-.34, .02, d);
        vec3 c = tint(p); c = mix(c * c * vec3(.70, .56, .82), c * 1.06 + .05, lit) * (.80 + .2 * oc) * (.84 + .28 * n2); c += (1. - den) * (.10 + .12 * lit) + c * vK.w * .4;
        float a = 1. - exp(-den * st * 15. * (1. + 1.2 * melt)); acc += (1. - al) * a * c; al += (1. - al) * a; if (hit < 0. && al > .3) hit = t; if (al > .985) break; }
      al *= vK.z; acc *= vK.z; if (al < .015) discard; if (hit < 0.) hit = -b; vec4 clip = projectionMatrix * viewMatrix * vec4(cameraPosition + rd * hit * vP.w, 1.); gl_FragDepth = clip.z / clip.w * .5 + .5; gl_FragColor = vec4(acc, al); }` });
export class Clouds {
  constructor(max = 40) {
    this.max = max; this.g = new T.Group(); const g = (this.geo = quad()); for (const k of ['iP', 'iS', 'iK']) g.setAttribute(k, (this[k] = dyn(max, 4))); this.mat = cloudMat(); this.m = new T.Mesh(g, this.mat); this.m.frustumCulled = false; this.m.renderOrder = 3; this.g.add(this.m);
    this.sm = new T.MeshBasicMaterial({ colorWrite: false, depthWrite: false }); this.sh = new T.InstancedMesh(G.puff(0.86, 1, 0.05, 3), this.sm, max); this.sh.castShadow = true; this.sh.frustumCulled = false; this.sh.instanceMatrix.setUsage(T.DynamicDrawUsage); this.g.add(this.sh); this.n = 0; // sh：只負責投影子，本身看不見
  }
  begin() { this.n = 0; }
  // s 大小 0～100、R 半徑、a 轉到幾度（正＝順時針）、o：{ seed, melt 垮掉 0～1, lv 顏色的階段（可以是小數）, rb 彩虹, al 透明度, glow }
  put(x, y, z, s, R, a, o = {}) { const i = this.n; if (i >= this.max || R < 0.01) return; this.n++; this.iP.setXYZW(i, x, y, z, R); this.iS.setXYZW(i, s / 100, a, o.seed || 0, o.melt || 0); this.iK.setXYZW(i, o.lv ?? 0, o.rb || 0, o.al ?? 1, o.glow || 0); set(this.sh, i, x, y, z, 0, 0, 0, R, R * (1 - 0.62 * (o.melt || 0)), R); }
  end() { this.geo.instanceCount = this.n; this.sh.count = this.n; this.g.visible = this.n > 0; for (const k of ['iP', 'iS', 'iK']) this[k].needsUpdate = true; this.sh.instanceMatrix.needsUpdate = true; }
  dispose() { this.geo.dispose(); this.mat.dispose(); this.sh.geometry.dispose(); this.sh.dispose(); this.sm.dispose(); }
}

// ───────── 軟軟的粒子：kind 0 一小團棉絮｜1 四角星閃光（加亮）｜2 圓圈（加亮）─────────
export class Bits {
  constructor(max = 220) {
    this.max = max; this.i = 0; this.a = []; this.r = rng32(9); this.wx = 0; const g = (this.geo = quad()); for (const k of ['iP', 'iC']) g.setAttribute(k, (this[k] = dyn(max, 4))); this.iR = dyn(max, 2); g.setAttribute('iR', this.iR);
    this.mat = new T.ShaderMaterial({ transparent: true, premultipliedAlpha: true, depthWrite: false, fog: false, toneMapped: false,
      vertexShader: 'attribute vec4 iP, iC; attribute vec2 iR; varying vec2 q; varying vec4 c; varying vec2 k; void main(){ q = position.xy; c = iC; k = iR; vec4 p = modelViewMatrix * vec4(iP.xyz, 1.); float z = length(modelMatrix[0].xyz) * iP.w, s = sin(iR.y), o = cos(iR.y); p.xy += mat2(o, s, -s, o) * position.xy * z; p.z += z * .5; gl_Position = projectionMatrix * p; }',
      fragmentShader: `varying vec2 q; varying vec4 c; varying vec2 k; ${NO3} void main(){ float r = length(q); if (k.x < .5) { float t = atan(q.y, q.x), e = .78 + .16 * vn3(vec3(q * 3.4, k.y)) - .1 * sin(t * 3. + k.y * 5.); float a = smoothstep(e, e - .62, r) * c.a; gl_FragColor = vec4(c.rgb * (.82 + .24 * smoothstep(-.6, .7, q.y)) * a, a); return; }
        if (k.x < 1.5) { vec2 p = abs(q); float s = max(0., 1. - pow(p.x, .5) - pow(p.y, .5)) * 3. + max(0., .3 - r) * 2.; gl_FragColor = vec4(c.rgb * s * c.a, 0.); return; } gl_FragColor = vec4(c.rgb * smoothstep(.07, 0., abs(r - .9)) * c.a, 0.); }` });
    this.g = this.m = new T.Mesh(g, this.mat); this.m.frustumCulled = false; this.m.renderOrder = 7;
  }
  add(o) { if (this.a.length >= this.max) this.a.shift(); C1.set(o.c || '#ffffff'); const k = o.k ?? 1; this.a.push({ t: 0, life: 0.8, s: 0.12, vx: 0, vy: 0, vz: 0, g: 0, d: 1.5, kind: 0, rot: this.r() * TAU, w: 0, wind: 0, ...o, cr: C1.r * k, cg: C1.g * k, cb: C1.b * k }); }
  burst(x, y, z, cs, n, o = {}) { const r = this.r; for (let i = 0; i < n; i++) { const a = r() * TAU, b = r() * 2 - 1, q = Math.sqrt(1 - b * b), v = (o.v ?? 2) * (0.5 + r() * 0.7); this.add({ x, y, z, ...o, vx: Math.cos(a) * q * v + (o.vx || 0), vy: b * v + (o.vy ?? 0.6), vz: Math.sin(a) * q * v, c: cs[i % cs.length], s: (o.s ?? 0.13) * (0.6 + r() * 0.8), life: (o.life ?? 0.8) * (0.7 + r() * 0.6) }); } }
  update(dt) {
    let n = 0; for (const p of this.a) { p.t += dt; if (p.t >= p.life) continue; if (p.t < 0) { this.a[n++] = p; continue; } const k = Math.exp(-p.d * dt); p.vy -= p.g * dt; p.vx = p.vx * k + this.wx * p.wind * dt; p.vy *= k; p.vz *= k; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rot += p.w * dt; this.a[n++] = p; } this.a.length = n; let i = 0;
    for (const p of this.a) { if (p.t < 0) continue; const u = p.t / p.life, al = Math.min(1, u * 9) * (1 - u) ** (p.kind ? 1.2 : 0.8), s = p.s * (p.kind === 2 ? 0.3 + 0.9 * (1 - (1 - u) ** 3) : p.kind ? 1 - u * 0.5 : 0.75 + 0.45 * u); this.iP.setXYZW(i, p.x, p.y, p.z, s); this.iC.setXYZW(i, p.cr, p.cg, p.cb, al * (p.al ?? 1)); this.iR.setXY(i, p.kind, p.rot); i++; }
    this.geo.instanceCount = i; this.m.visible = i > 0; if (i) this.iP.needsUpdate = this.iC.needsUpdate = this.iR.needsUpdate = true;
  }
  dispose() { this.geo.dispose(); this.mat.dispose(); }
}

// ───────── 會流動的大箭頭：機器上一圈、招牌旁邊兩面圓牌，全部一次畫 ─────────
const arrowMat = u => new T.ShaderMaterial({ transparent: true, premultipliedAlpha: true, depthWrite: false, fog: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, uniforms: u,
  vertexShader: 'attribute vec4 iA; varying vec2 q; varying vec4 a; void main(){ q = vec2(position.x, -position.y); a = iA; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }',
  fragmentShader: `uniform float uDir, uWarn, uPh, uFl; varying vec2 q; varying vec4 a; /* a：x 轉反了 0～1、y 盆裡的糖絲、z 內圈、w 這個人的相位 */ ${NO3}
    const vec3 PK = ${lin('#ff5fa6')}, BL = ${lin('#2fa8ff')}, RD = ${lin('#ff2f3f')};
    void main(){ float r = length(q), ph = atan(q.y, q.x), px = fwidth(r) * 1.2 + .004, inn = a.z, mid = (inn + .97) * .5, hw = (.97 - inn) * .5; vec3 col = uDir > 0. ? PK : BL, nx = uDir > 0. ? BL : PK; float bl = step(.02, uWarn) * step(.5, fract(uWarn * 3.5)); col = mix(col, nx, bl); /* 換方向的預告：在「現在的顏色」和「下一個顏色」之間整個切換著閃，不要半透明地混——粉紅混藍會變成紫色，說明卡上沒有紫色，紫色又是玩家色（第五輪第二次審查） */ col = mix(col, RD, a.x * .85);
      float al = smoothstep(1. + px, 1. - px, r) * smoothstep(inn - px, inn + px, r); vec3 c = vec3(.028, .030, .10) + col * .05; /* 深藍底 */
      float cn = a.y < -.5 ? 2. : 3., d = uDir, u = fract(ph * d * cn / 6.28318 - uPh), v = (r - mid) / hw, ax = u * 6.28318 / cn * mid, L = 6.28318 / cn * mid, hd = hw * 1.7, x1 = L * .96, x0 = x1 - hd, e = px * 1.6;
      float body = smoothstep(.42 + e / hw, .42 - e / hw, abs(v)) * smoothstep(L * .2 - e, L * .2 + e, ax - hw * .35 * (1. - abs(v))) * smoothstep(x0 + e, x0 - e, ax), head = smoothstep(e / hw, -e / hw, abs(v) - .96 * (x1 - ax) / hd) * smoothstep(x0 - e, x0 + e, ax), m = max(body, head);
      float hot = 1.3 + .6 * uFl + .35 * a.x; c = mix(c, col * hot * (.82 + .3 * smoothstep(L * .1, x1, ax)) + .05, m); c += col * .35 * smoothstep(.1, 0., abs(abs(v) - .97)) ; gl_FragColor = vec4(c * al, al);
      if (r < inn) { /* 盆子裡：一圈一圈飛起來的糖絲 */ float k = max(a.y, 0.), y = r / inn; vec2 o = vec2(cos(a.w), sin(a.w)), s = vec2(q.x * o.x + q.y * o.y, q.y * o.x - q.x * o.y); float n = vn3(vec3(s * 2.6 / max(r, .05) * .5, r * 34.)), n2 = vn3(vec3(s * 5., r * 60. + 9.)), t = smoothstep(.5, .86, n * .65 + n2 * .45) * smoothstep(.18, .5, y) * smoothstep(1., .9, y) * k; vec3 w = ${lin('#fff4f9')}; gl_FragColor = vec4(w * t * .6, t * .6); } }` });

// ───────── 機器前面的面板：左邊是分五格的大小表，右邊是現在賣多少 ─────────
let numTex = null; const nums = () => { if (numTex) return numTex; const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = 640; c.height = 384; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#fff'; x.font = '900 84px "YLY Num", "YLY", sans-serif'; for (let i = 0; i < 20; i++) x.fillText(i ? String(i) : '0', (i % 5) * 128 + 64, Math.floor(i / 5) * 96 + 52); numTex = new T.CanvasTexture(c); numTex.minFilter = T.LinearMipmapLinearFilter; numTex.anisotropy = 4; return numTex; };
const panelMat = () => new T.ShaderMaterial({ fog: false, toneMapped: false, transparent: true, premultipliedAlpha: true, uniforms: { tN: { value: nums() }, uT: SHARED.uTime },
  vertexShader: 'attribute vec4 iA; varying vec2 q; varying vec4 a; void main(){ q = position.xy; a = iA; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }',
  fragmentShader: `uniform sampler2D tN; uniform float uT; varying vec2 q; varying vec4 a; /* a：大小 0～1、賣多少、滿了 0～1、剛升級 */
    float box(vec2 p, vec2 b, float r){ vec2 d = abs(p) - b + r; return length(max(d, 0.)) + min(max(d.x, d.y), 0.) - r; }
    vec3 pal(float i){ return i < .5 ? ${lin('#fff0e6')} : i < 1.5 ? ${lin('#ffc3df')} : i < 2.5 ? ${lin('#ff86bf')} : i < 3.5 ? ${lin('#7fcdff')} : i < 4.5 ? ${lin('#ffe06a')} : ${lin('#c79bff')}; }
    void main(){ vec2 p = q * vec2(3.3, 1.); float w = fwidth(p.y) * .8, o = box(p, vec2(3.25, .96), .42), al = smoothstep(w, -w, o); vec3 c = mix(${lin('#fff3dc')}, ${lin('#232a5c')}, smoothstep(w, -w, o + .13)); float bk = a.z * step(.5, fract(uT * 4.)); c = mix(c, ${lin('#ff3346')}, bk * smoothstep(w, -w, o + .13));
      /* 刻度：20、40、60、80、95 */ float x = (p.x + 3.) / 3.75, s = 0.; for (int i = 0; i < 6; i++) { float l = float(i) * .2, h = i == 5 ? 1. : i == 4 ? .95 : l + .2; if (i == 5) l = .95; if (x > l && x < h) { float cx = (l + h) * .5 * 3.75 - 3., hh = .28 + .085 * float(i); vec2 z = vec2(p.x - cx, p.y + .56 - hh); float b = box(z, vec2((h - l) * 1.875 - .045, hh), .09), on = smoothstep(.0, .01, a.x - x); vec3 pc = pal(float(i)); s = smoothstep(w, -w, b); c = mix(c, mix(pc * .13 + .02, pc * (1.05 + .5 * a.w), on), s); } }
      vec2 n = (p - vec2(2.02, .0)) / vec2(1.16, .9); if (abs(n.x) < 1. && abs(n.y) < 1.) { float v = floor(a.y + .5); vec2 uv = (vec2(mod(v, 5.), floor(v / 5.)) + vec2(n.x, -n.y) * .5 + .5) / vec2(5., 4.); float t = texture2D(tN, vec2(uv.x, 1. - uv.y)).a; c = mix(c, v < .5 ? vec3(.10, .12, .30) : ${lin('#ffd23f')} * (1.15 + .8 * a.w), t); }
      gl_FragColor = vec4(c * al, al); }` });

// ───────── 小客人：穿浴衣的動物小孩（小狸貓、小熊、小鹿、小松鼠；不用玩家的八種毛孩）。大頭、短手短腳，體型各不相同 ─────────
// f 毛色、l 肚子和口鼻的淺色、d 深色、y 浴衣、o 腰帶、w 胖瘦、h 高矮
const KIDS = [{ k: 'tanuki', f: '#dcc09a', l: '#fff3dc', d: '#94705c', y: '#4b5fae', o: '#ffe27a', w: 1.12, h: 0.97 }, { k: 'kuma', f: '#c48d64', l: '#f7dcb4', d: '#8a5840', y: '#f6e7c8', o: '#d9574a', w: 1.1, h: 1.08 }, { k: 'shika', f: '#efb878', l: '#fff3df', d: '#a86f48', y: '#5aa58e', o: '#fff3dc', w: 0.93, h: 1.07 }, { k: 'risu', f: '#dd7a4e', l: '#ffe9cf', d: '#a34f35', y: '#8d79c9', o: '#ffd9a0', w: 0.92, h: 0.88 }];
function kidGeo({ k, f, l, d, y, o }) {
  const q = new Kit(4), A = 'a'; for (const s of [-1, 1]) q.add(A, G.cap(0.075, 0.06, 3, 8), mx(s * 0.1, 0.12, 0), f).add(A, G.box(0.17, 0.07, 0.25, 0.03), mx(s * 0.1, 0.035, 0.02), k === 'tanuki' ? d : '#7a4a34');
  q.add(A, G.lathe([[0.001, 0.13], [0.24, 0.14], [0.27, 0.2], [0.24, 0.38], [0.19, 0.54], [0.12, 0.6], [0.001, 0.62]], 18), null, y).add(A, G.lathe([[0.235, 0.33], [0.26, 0.35], [0.245, 0.45], [0.215, 0.47]], 18), null, o);
  for (const s of [-1, 1]) q.add(A, G.box(0.045, 0.2, 0.03, 0.012), mx(s * 0.055, 0.54, 0.165, -0.32, 0, s * 0.5), '#fff8ea'); for (let i = 0; i < 9; i++) { const a = i * 2.4, yy = 0.2 + (i % 3) * 0.045; q.add(A, G.ball(0.026, 6, 4), mx(Math.sin(a) * 0.262, yy, Math.cos(a) * 0.262), o); } // 衣領、浴衣上的小圓點
  q.add(A, G.ball(0.35, 20, 13), mx(0, 0.87, 0, 0, 0, 0, 1.06, 0.95, 1), f).add(A, G.ball(0.17, 14, 8), mx(0, 0.775, 0.255, 0, 0, 0, 1.12, 0.72, 0.62), l).add(A, G.ball(0.045, 10, 8), mx(0, 0.848, 0.352, 0, 0, 0, 1.25, 0.85, 0.7), '#3a2430'); for (const s of [-1, 1]) q.add(A, G.ball(0.055, 10, 6), mx(s * 0.248, 0.8, 0.246, 0, s * 0.75, 0, 1, 0.7, 0.35), '#ff9c95'); // 頭、口鼻、鼻子、腮紅
  const ear = (x, yy, r, z = 0, sz = 0.55, in2 = l) => { for (const s of [-1, 1]) q.add(A, G.ball(r, 12, 8), mx(s * x, yy, -0.02 + z, 0, 0, 0, 1, 1, sz), k === 'tanuki' ? d : f).add(A, G.ball(r * 0.62, 10, 6), mx(s * x, yy - r * 0.08, r * sz * 0.72 - 0.02 + z, 0, 0, 0, 1, 1, 0.45), in2); };
  if (k === 'tanuki') { ear(0.245, 1.16, 0.115, 0, 0.55, f); for (const s of [-1, 1]) q.add(A, G.ball(0.12, 14, 10), mx(s * 0.165, 0.865, 0.255, 0, s * 0.42, s * -0.55, 1.15, 0.8, 0.42), d).add(A, G.ball(0.05, 10, 6), mx(s * 0.12, 1.0, 0.29, -0.3, s * 0.3, 0, 1.2, 0.6, 0.4), l); /* 眼睛周圍的深色毛、淺色的眉毛 */
    [[0, 0.15, 0.13, d], [0.09, 0.15, 0.15, f], [0.19, 0.19, 0.14, d]].forEach(([a, b, r, c]) => q.add(A, G.ball(r, 12, 9), mx(0.24 + a, 0.12 + b, -0.2), c)); q.add(A, G.ball(0.1, 12, 8), mx(0.03, 1.215, 0.06, -0.25, 0.5, 0.15, 1.5, 0.22, 0.95), '#6cc65a').add(A, G.cap(0.013, 0.07, 3, 6), mx(0.17, 1.25, 0.1, 0, 0, -1), '#4f9e46'); } // 頭上頂一片葉子
  if (k === 'kuma') { ear(0.265, 1.17, 0.135); q.add(A, G.ball(0.09, 10, 8), mx(0.1, 0.26, -0.27), f); }
  if (k === 'shika') { for (const s of [-1, 1]) { q.add(A, G.ball(0.1, 14, 9), mx(s * 0.4, 1.06, -0.03, 0, s * 0.25, s * 0.35, 1.55, 0.75, 0.5), f).add(A, G.ball(0.065, 12, 8), mx(s * 0.41, 1.06, 0.005, 0, s * 0.25, s * 0.35, 1.5, 0.7, 0.45), '#ffc9b4').add(A, G.cap(0.032, 0.14, 4, 8), mx(s * 0.13, 1.27, -0.01, 0, 0, -s * 0.25), d).add(A, G.cap(0.026, 0.06, 4, 8), mx(s * 0.185, 1.29, -0.01, 0, 0, -s * 1.0), d); } for (const [x, yy, z] of [[0, 1.155, 0.17], [-0.1, 1.11, 0.215], [0.1, 1.11, 0.215], [0.24, 1.07, 0.1], [-0.24, 1.07, 0.1]]) q.add(A, G.ball(0.03, 8, 6), mx(x, yy, z), '#fffaf0'); q.add(A, G.ball(0.08, 10, 8), mx(0.1, 0.27, -0.27), l); } // 短短的角、白斑點
  if (k === 'risu') { for (const s of [-1, 1]) q.add(A, G.cone(0.095, 0.24, 12), mx(s * 0.22, 1.21, -0.02, 0, 0, -s * 0.22, 1, 1, 0.65), f).add(A, G.cone(0.055, 0.15, 10), mx(s * 0.217, 1.19, 0.03, 0, 0, -s * 0.22, 1, 1, 0.5), l); q.add(A, G.ball(0.06, 10, 6), mx(0, 1.1, 0.235, -0.75, 0, 0, 0.7, 1.7, 0.3), d); [[0.2, 0.22, 0.13], [0.34, 0.34, 0.17], [0.42, 0.55, 0.2], [0.42, 0.79, 0.2], [0.34, 0.98, 0.15]].forEach(([x, yy, r], i) => q.add(A, G.ball(r, 10, 7), mx(x, yy, -0.24), i > 2 ? '#f0a070' : f)); } // 捲起來的大尾巴
  return geoOf(q);
}
const starShape = (r, r2 = 0.5) => { const s = new T.Shape(); for (let i = 0; i < 10; i++) { const a = (i * PI) / 5, q = i % 2 ? r * r2 : r; s[i ? 'lineTo' : 'moveTo'](Math.sin(a) * q, Math.cos(a) * q); } return new T.ExtrudeGeometry(s, { depth: 0.02, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 1 }); };
const FACE = {
  dot(q) { for (const s of [-1, 1]) q.add('a', G.ball(0.052, 12, 10), mx(s * 0.14, 0.9, 0.328, 0, s * 0.35, 0, 0.9, 1.25, 0.45), '#2c1f33').add('a', G.ball(0.018, 8, 6), mx(s * 0.14 + 0.016, 0.927, 0.353), '#fffdf2'); },
  star(q) { for (const s of [-1, 1]) q.add('a', G.ball(0.095, 12, 8), mx(s * 0.15, 0.91, 0.308, 0, s * 0.35, 0, 1, 1.08, 0.42), '#2c1f33').add('a', starShape(0.074), mx(s * 0.158, 0.91, 0.341, -0.04, s * 0.35), '#ffdc4a'); },
  joy(q) { for (const s of [-1, 1]) q.add('a', G.tor(0.062, 0.02, 6, 12, PI), mx(s * 0.145, 0.885, 0.34, 0, s * 0.35), '#2c1f33'); },
  meh(q) { q.add('a', G.cap(0.016, 0.07, 4, 8), mx(0, 0.745, 0.362, 0, 0, PI / 2 + 0.12), '#8a3b34'); }, smile(q) { q.add('a', G.tor(0.05, 0.016, 6, 12, PI), mx(0, 0.782, 0.366, 0.2, 0, PI), '#8a3b34'); }, open(q) { q.add('a', G.ball(0.075, 14, 10), mx(0, 0.745, 0.345, 0.2, 0, 0, 1, 0.9, 0.35), '#8f2f35').add('a', G.ball(0.045, 10, 8), mx(0, 0.715, 0.362, 0.2, 0, 0, 1, 0.6, 0.35), '#ff8f8f'); },
};
class Kids {
  constructor(n) {
    const max = (this.max = n * 2 + 2); this.g = new T.Group(); this.mat = toy({ roughness: 0.62 }); this.m = {}; const inst = (k, geo, c, cast = true) => { const m = new T.InstancedMesh(geo, this.mat, c); m.castShadow = cast; m.receiveShadow = cast; m.frustumCulled = false; m.count = 0; m.instanceMatrix.setUsage(T.DynamicDrawUsage); this.m[k] = m; this.g.add(m); };
    KIDS.forEach((k, i) => inst('k' + i, kidGeo(k), max)); for (const k in FACE) { const q = new Kit(4); FACE[k](q); inst(k, geoOf(q), max, false); }
    const a = new Kit(4), h = new Kit(4); a.add('a', G.cyl(0.055, 0.1, 0.2, 10), mx(0, -0.1, 0), '#ffffff'); h.add('a', G.ball(0.066, 10, 7), mx(0, -0.225, 0), '#ffffff'); inst('arm', geoOf(a), max * 2); inst('paw', geoOf(h), max * 2, false); // 袖子用浴衣的顏色、手用毛色
  }
  begin() { for (const k in this.m) this.m[k].count = 0; }
  add(k, M, c) { const m = this.m[k], i = m.count; if (i >= m.instanceMatrix.count) return; m.setMatrixAt(i, M); if (c) m.setColorAt(i, C2.set(c)); m.count = i + 1; }
  // face：[眼睛, 嘴]；arms：左右手抬多高（0 垂著、1 舉到頭上）；sq 壓扁彈起
  put(v, x, y, z, yaw, s, o = {}) { const q = o.sq || 0, D = KIDS[v]; M2.compose(V1.set(x, y, z), Q1.setFromEuler(E1.set(o.rx || 0, yaw, o.rz || 0, 'YXZ')), S1.set(s * D.w * (1 + q * 0.5), s * D.h * (1 - q), s * D.w * (1 + q * 0.5))); E1.order = 'XYZ'; this.add('k' + v, M2); for (const f of o.face || ['dot', 'smile']) this.add(f, M2); for (const e of [-1, 1]) { const a = o.arms || 0; M3.compose(V1.set(e * 0.2, 0.52, 0.02), Q1.setFromEuler(E1.set(-a * 2.75 - 0.15, 0, e * (0.5 - a * 0.32))), S1.setScalar(1)).premultiply(M2); this.add('arm', M3, D.y); this.add('paw', M3, D.k === 'tanuki' ? D.d : D.f); } }
  end() { for (const k in this.m) { const m = this.m[k]; m.visible = m.count > 0; if (m.visible) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; } } }
  dispose() { for (const k in this.m) { this.m[k].geometry.dispose(); this.m[k].dispose(); } this.mat.dispose(); }
}

// ───────── 會飄的布：掛在 uTop 這個高度，越下面飄得越多 ─────────
const clothMat = (u, o = {}) => toy({ roughness: 0.85, side: T.DoubleSide, key: 'wa-cloth', rim: 0.7, u, vsHead: 'uniform float uTop, uWi, uLen;', vs: '{ float k = clamp((uTop - position.y) / uLen, 0., 1.2), a = uWi, w = sin(uTime * (1.7 + 5. * abs(a)) + position.x * 1.7 + position.y * 1.3); transformed.z += k * (.05 + .30 * abs(a)) * w + k * k * abs(a) * .35; transformed.x += k * k * (a * .75 + .02 * sin(uTime * 1.3 + position.x)); transformed.y += k * k * abs(a) * .22; }', ...o });
const latheRaw = (pts, s) => new T.LatheGeometry(pts.map(p => new T.Vector2(p[0], p[1])), s); // 不重排順序：先往上再往內、往下的碗，裡面那一面的法線才朝上
const strip = (w, h, n = 7, m = 3) => new T.PlaneGeometry(w, h, m, n);
const cream = '#fff3dc', wood = '#c98f56', wood2 = '#e0b47c', dark = '#6b4030', shu = '#e0523c';

export class Booth {
  // seats：[{ x, z, y, rear }]；colors：玩家色；M：共用材質 { matte, gloss, metal, glow }
  constructor(seats, colors, M, o = {}) {
    this.s = seats; const n = (this.n = seats.length), two = seats.some(s => s.y > 0); this.two = two; this.g = new T.Group(); this.own = []; this.t = 0; this.r = rng32(23); this.wi = 0; this.wt = 0; this.dir = 1; this.fl = 0; this.warn = 0; this.ph = 0; this.o = o;
    this.W = Math.max(4.4, Math.max(...seats.map(s => Math.abs(s.x))) + 1.95); this.BZ = two ? -4.3 : -1.75; this.BY = two ? 1.35 : 0; this.H = this.BY + (two ? 3.1 : 3.15);
    this.uw = { value: 0 }; this.cloth = clothMat({ uTop: { value: this.H }, uLen: { value: 1.0 }, uWi: this.uw }); this.own.push(this.cloth); this.stat(M); this.sway(M); this.machines(colors, M);
    this.clouds = new Clouds(n * 3 + 4); this.bits = new Bits(); this.kids = new Kids(n); this.g.add(this.clouds.g, this.bits.g, this.kids.g); this.streaks();
    this.st = seats.map((_, i) => ({ a: 0, s: 0, R: 0, lv: 0, up: 0, bad: 0, spin: 0, k: 0, kv: i % 4, kt: 1, seed: i * 1.37, wob: 0, kl: 0, pos: new T.Vector3() })); this.ord = seats.map((_, i) => i).sort((a, b) => seats[a].z - seats[b].z); this.sold = []; this.fly = []; this.fell = []; this.coins = []; this.kn = n;
  }
  // ───── 不會動的：台子、柱子、橫樑、招牌 ─────
  stat(M) {
    const k = new Kit(6), { W, BZ, BY, H, two } = this, L = W * 2 + 0.5;
    const deck = (z0, z1, y, h) => { const c = Math.ceil(L / 1.05), w = L / c; for (let i = 0; i < c; i++) k.add('matte', G.box(w - 0.025, 0.14, z1 - z0, 0.04), mx((i - (c - 1) / 2) * w, y - 0.07, (z0 + z1) / 2), i % 2 ? '#c08a56' : '#b57e4b', { j: 0.05 }); k.add('gloss', G.box(L + 0.12, 0.2, 0.16, 0.06), mx(0, y - 0.07, z1 + 0.04), '#ff9fc6'); if (h > 0) k.add('matte', G.box(L - 0.1, h, z1 - z0 - 0.1, 0.05), mx(0, y - 0.14 - h / 2, (z0 + z1) / 2), '#8a5b3c'); };
    if (two) { deck(BZ - 0.35, -0.16, BY, BY); deck(-0.02, 3.35, 0.06, 0); } else deck(BZ - 0.35, 2.6, 0.06, 0);
    if (two) { const c = Math.round(L / 0.9), w = L / c; for (let i = 0; i < c; i++) k.add('matte', G.box(w * 0.98, BY - 0.33, 0.06, 0.03), mx((i - (c - 1) / 2) * w, (BY - 0.33) / 2 + 0.12, -0.12), i % 2 ? cream : '#ffb8d4', { ao: 0.25 }); } // 後排高台前面的布
    for (const s of this.s) { k.add('matte', G.box(1.0, STEP + 0.02, 0.86, 0.07), mx(s.x, s.y + STEP / 2 + 0.02, s.z), '#d9a869', { ao: 0.3 }).add('matte', G.box(1.06, 0.07, 0.92, 0.03), mx(s.x, s.y + STEP + 0.02, s.z), '#efc88f'); }
    for (const s of [-1, 1]) { const x = s * W; k.add('gloss', G.cyl(0.13, 0.16, H + 0.35, 16), mx(x, (H + 0.35) / 2, BZ), shu).add('gloss', G.ball(0.2, 16, 12), mx(x, H + 0.42, BZ), '#ffcf5a').add('gloss', G.tor(0.17, 0.05, 8, 18), mx(x, BY + 0.9, BZ, PI / 2), '#ffcf5a'); for (let i = 0; i < 2; i++) { const y = H - 0.75 - i * 0.92, X = x + s * 0.5; k.add('glow', G.ball(0.34, 20, 14), mx(X, y, BZ + 0.1, 0, 0, 0, 1, 1.08, 1), i ? '#ffb27a' : '#ff6a50', { top: i ? '#ffe3b0' : '#ffa06a' }).add('gloss', G.cyl(0.17, 0.2, 0.09, 16), mx(X, y + 0.36, BZ + 0.1), '#3b2a3a').add('gloss', G.cyl(0.2, 0.17, 0.09, 16), mx(X, y - 0.36, BZ + 0.1), '#3b2a3a'); } k.add('gloss', G.cap(0.05, 0.75, 4, 8), mx(x + s * 0.4, H - 0.22, BZ + 0.1, 0, 0, PI / 2), shu); }
    k.add('gloss', G.cap(0.11, W * 2 + 0.5, 6, 14), mx(0, H + 0.1, BZ, 0, 0, PI / 2), shu).add('matte', G.box(W * 2, 0.07, 0.07, 0.02), mx(0, H - 1.22, BZ - 0.12), wood);
    { const c = Math.round(W * 2 / 0.62), w = (W * 2 - 0.3) / c, h = H - 1.45 - BY; for (let i = 0; i < c; i++) k.add('matte', G.box(w - 0.02, h, 0.1, 0.03), mx((i - (c - 1) / 2) * w, BY + h / 2, BZ - 0.3), i % 2 ? '#6d6bb0' : '#7876bd', { ao: 0.3 }); k.add('gloss', G.box(W * 2 - 0.2, 0.13, 0.2, 0.05), mx(0, BY + h + 0.02, BZ - 0.3), '#ffcf8a'); } // 後面的矮牆：深一點的藤色，棉花糖和毛孩才跳得出來
    // 招牌：棉花糖形狀的雲朵板子，上面是立體字
    const sy = H + 0.52, sz = BZ + 0.3; for (const [x, y, r] of [[-1.55, 0, 0.5], [-0.8, 0.18, 0.62], [0, 0.26, 0.68], [0.8, 0.18, 0.62], [1.55, 0, 0.5], [-1.1, -0.24, 0.5], [0, -0.26, 0.55], [1.1, -0.24, 0.5]]) { k.add('matte', G.ball(r, 24, 16), mx(x, sy + y, sz - 0.22, 0, 0, 0, 1, 1, 0.34), '#ffd9ea', { top: '#fff6fb' }).add('matte', G.ball(r + 0.09, 24, 16), mx(x, sy + y, sz - 0.3, 0, 0, 0, 1, 1, 0.3), '#ff8fc0'); }
    for (const s of [-1, 1]) { const x = s * 3.02; k.add('gloss', G.cyl(0.78, 0.78, 0.12, 40), mx(x, sy, sz - 0.1, PI / 2), cream).add('gloss', G.tor(0.77, 0.06, 8, 40), mx(x, sy, sz - 0.04), '#ffcf5a').add('gloss', G.cyl(0.05, 0.05, 0.5, 8), mx(x, sy - 0.55, sz - 0.16), shu); } this.disc = [-3.02, 3.02].map(x => [x, sy, sz + 0.0]);
    // 兩邊的砂糖罐和木箱
    for (const s of [-1, 1]) { const x = s * (W + (two ? 0.1 : -0.15)), z = two ? 0.5 : 0.3, y = 0.06; k.add('matte', G.box(0.86, 0.6, 0.7, 0.06), mx(x, y + 0.3, z, 0, s * 0.15), wood, { ao: 0.25 }).add('matte', G.box(0.92, 0.08, 0.76, 0.03), mx(x, y + 0.62, z, 0, s * 0.15), wood2); [['#ff9cc8', -0.22, 0.08], ['#8fd6ff', 0.2, 0.12], ['#ffe07a', 0.0, -0.16]].forEach(([c, a, b], i) => k.add('gloss', G.cyl(0.16, 0.17, 0.32, 18), mx(x + a, y + 0.82, z + b), c).add('gloss', G.ball(0.15, 14, 8), mx(x + a, y + 0.97, z + b, 0, 0, 0, 1, 0.45, 1), '#ffffff').add('gloss', G.cyl(0.12, 0.17, 0.05, 18), mx(x + a, y + 1.07, z + b), i ? cream : shu)); }
    const glow = new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false, color: new T.Color(1.3, 1.2, 1.1) }); this.own.push(glow); k.build({ matte: M.matte, gloss: M.gloss, glow }, { parent: this.g });
    if (!hasGlyph('わたあめ')) { const cv = document.createElement('canvas'), x = cv.getContext('2d'); cv.width = 1024; cv.height = 288; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round'; x.font = '900 236px "YLY", sans-serif'; x.lineWidth = 40; x.strokeStyle = '#b3265f'; x.strokeText('わたあめ', 512, 152); x.fillStyle = '#ff5f9e'; x.fillText('わたあめ', 512, 146); const tx = new T.CanvasTexture(cv); tx.colorSpace = T.SRGBColorSpace; tx.anisotropy = 4; const m = new T.MeshBasicMaterial({ map: tx, transparent: true, toneMapped: false, depthWrite: false }), e = new T.Mesh(new T.PlaneGeometry(3.6, 1.01), m); e.position.set(0, sy + 0.02, sz + 0.05); this.g.add(e); this.own.push(m, tx); } // 立體字的字庫還沒有這幾個字：先用畫的
    else { const t = text3d('わたあめ', { size: 0.86, gap: 0.02, depth: 0.16, bevel: 0.05, face: '#ff4f93', side: '#b3265f', glow: 0.35, cast: false }); t.position.set(0, sy - 0.4, sz + 0.12); this.g.add(t); this.own.push(t.userData.mf, t.userData.ms); }
  }
  // ───── 會被風吹的：暖簾、旗子、風鈴、一袋一袋的棉花糖 ─────
  sway(M) {
    const { W, BZ, H } = this, k = new Kit(8), c = Math.round((W * 2 - 0.4) / 0.72), w = (W * 2 - 0.4) / c; for (let i = 0; i < c; i++) k.add('c', strip(w * 0.95, i % 2 ? 0.86 : 0.98), mx((i - (c - 1) / 2) * w, H - (i % 2 ? 0.43 : 0.49), BZ + 0.16), i % 2 ? cream : '#ff9fc6'); k.build({ c: this.cloth }, { parent: this.g });
    // 直立的旗子（のぼり）：畫字的貼圖
    const cv = document.createElement('canvas'), x = cv.getContext('2d'); cv.width = 128; cv.height = 512; x.fillStyle = '#ff7eb0'; x.fillRect(0, 0, 128, 512); x.fillStyle = '#fff6ea'; x.fillRect(10, 10, 108, 492); x.fillStyle = '#ff7eb0'; x.beginPath(); x.arc(64, 62, 34, 0, TAU); x.arc(38, 74, 22, 0, TAU); x.arc(90, 74, 22, 0, TAU); x.fill(); x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#e8407f'; x.font = '900 88px "YLY", sans-serif'; [...'わたあめ'].forEach((ch, i) => x.fillText(ch, 64, 158 + i * 94));
    const tx = (this.tex = new T.CanvasTexture(cv)); tx.colorSpace = T.SRGBColorSpace; tx.anisotropy = 4; const gs = [-1, 1].map(s => { const g = strip(0.72, 2.7, 10, 3); g.translate(s * (W + 1.25), this.BY * 0.5 + 1.75, BZ + 0.9); return g; }), ng = T.mergeGeometries(gs), nm = clothMat({ uTop: { value: this.BY * 0.5 + 3.1 }, uLen: { value: 2.7 }, uWi: this.uw }, { map: tx, vertexColors: false, key: 'wa-nobori' }), m = new T.Mesh(ng, nm); m.castShadow = true; this.g.add(m); this.own.push(nm);
    const p = new Kit(9); for (const s of [-1, 1]) p.add('gloss', G.cyl(0.035, 0.045, this.BY * 0.5 + 3.3, 8), mx(s * (W + 0.86), (this.BY * 0.5 + 3.3) / 2, BZ + 0.9), '#f4e6c8').add('gloss', G.cyl(0.03, 0.03, 0.86, 8), mx(s * (W + 1.25), this.BY * 0.5 + 3.14, BZ + 0.9, 0, 0, PI / 2), '#f4e6c8').add('gloss', G.ball(0.08, 10, 8), mx(s * (W + 0.86), this.BY * 0.5 + 3.33, BZ + 0.9), '#ffcf5a'); p.build({ gloss: M.gloss }, { parent: this.g });
    // 風鈴：玻璃罩＋垂下來的紙片。掛在暖簾前面
    const nf = Math.max(6, Math.round(W * 1.5)), glass = (this.gm = new T.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.92, toneMapped: false })); this.own.push(glass); const bell = new Kit(1); bell.add('a', new T.SphereGeometry(0.15, 14, 8, 0, TAU, 0, PI * 0.72), mx(0, -0.3, 0), '#8fd8ff', { top: '#e8fbff' }).add('a', G.tor(0.128, 0.016, 6, 18), mx(0, -0.395, 0, PI / 2), '#ffffff').add('a', G.ball(0.03, 8, 6), mx(0, -0.14, 0), '#ff8a7a').add('a', G.ball(0.05, 8, 6), mx(0.09, -0.3, 0.1, 0, 0, 0, 1, 1, 0.5), '#ff6f8a').add('a', G.ball(0.05, 8, 6), mx(-0.07, -0.33, 0.115, 0, 0, 0, 1, 1, 0.5), '#ff6f8a').add('a', G.cyl(0.008, 0.008, 0.45, 5), mx(0, -0.5, 0), '#ffffff'); const card = new Kit(1); card.add('a', G.box(0.13, 0.34, 0.012, 0.005), mx(0, -0.17, 0), '#ffffff');
    const inst = (kit, mat, c, cast) => { const e = new T.InstancedMesh(kit.build({ a: mat }).children[0].geometry, mat, c); e.frustumCulled = false; e.castShadow = !!cast; e.instanceMatrix.setUsage(T.DynamicDrawUsage); this.g.add(e); return e; };
    this.bell = inst(bell, glass, nf); this.card = inst(card, M.matte, nf); this.bx = Array.from({ length: nf }, (_, i) => ({ x: ((i + 0.5) / nf - 0.5) * (W * 2 - 0.9), a: 0, v: 0, p: i * 1.9 })).filter(b => Math.abs(b.x) > 0.001); this.bx.forEach((_, i) => this.card.setColorAt(i, C1.set(['#ffb3d1', '#bfe6ff', '#ffeaa0', '#c9f0d2'][i % 4])));
    // 掛在後面的一袋一袋棉花糖（祭典攤子都這樣掛）
    const bag = new Kit(2); bag.add('a', G.lathe([[0.001, -0.95], [0.2, -0.94], [0.29, -0.82], [0.31, -0.6], [0.27, -0.36], [0.12, -0.2], [0.06, -0.15], [0.12, -0.07], [0.1, -0.05], [0.001, -0.1]], 14), mx(0, 0, 0, 0, 0, 0, 1, 1, 0.62), '#ffffff', { top: '#fff4fa' }).add('a', starShape(0.15), mx(0, -0.6, 0.175, -0.02), '#fffdf4').add('a', G.tor(0.06, 0.022, 6, 12), mx(0, -0.15, 0, PI / 2), '#ff5f7a'); const nb = Math.round(W * 1.7); const bm = toy({ roughness: 0.3, key: 'g', emissive: '#ffd9ec', emissiveIntensity: 0.16 }); this.own.push(bm); this.bag = inst(bag, bm, nb, true); this.bg = Array.from({ length: nb }, (_, i) => ({ x: ((i + 0.5) / nb - 0.5) * (W * 2 - 0.5), p: i * 2.4 })); this.bg.forEach((_, i) => this.bag.setColorAt(i, C1.set(['#ffc0da', '#bfe4ff', '#fff0b8', '#d9ccff'][i % 4])));
  }
  // ───── 機器：每人一台 ─────
  machines(colors, M) {
    const n = this.n, inst = (parts, mat, tint, cast = true) => { const q = new Kit(3); parts(q); const m = new T.InstancedMesh(q.build({ a: mat }).children[0].geometry, mat, n); m.castShadow = cast; m.receiveShadow = true; m.frustumCulled = false; this.s.forEach((s, i) => { m.setMatrixAt(i, mx(s.x, s.y + 0.06, s.z + MZ)); if (tint) m.setColorAt(i, C1.set(colors[i])); }); this.g.add(m); return m; };
    inst(q => q.add('a', G.lathe([[0.76, 0.1], [0.84, 0.16], [0.85, 0.3], [0.82, 0.38], [0.92, 0.44], [1.06, 0.46], [1.12, 0.5], [1.09, 0.535], [0.6, 0.54]], 40), null, '#ffffff').add('a', G.box(1.62, 0.5, 0.2, 0.09), mx(0, 0.24, 1.06, -0.62), '#ffffff').add('a', G.box(1.2, 0.3, 0.5, 0.1), mx(0, 0.18, 0.8), '#ffffff'), M.gloss, true);
    inst(q => { q.add('a', G.cyl(0.7, 0.76, 0.12, 24), mx(0, 0.06, 0), '#5a4a63').add('a', latheRaw([[0.62, 0.52], [0.68, 0.56], [0.69, 0.63], [0.66, 0.665], [0.62, 0.65], [0.56, 0.56], [0.42, 0.5], [0.001, 0.49]], 44), null, '#f3dce8').add('a', G.tor(0.665, 0.035, 6, 36), mx(0, 0.65, 0, PI / 2), '#fff8ea'); for (const s of [-1, 1]) q.add('a', G.ball(0.075, 12, 9), mx(s * 0.86, 0.3, 0.42), '#ffcf5a'); }, M.gloss);
    this.head = inst(q => { q.add('a', G.cyl(0.13, 0.17, 0.12, 20), mx(0, 0.53, 0), '#b9b3c6').add('a', G.lathe([[0.13, 0.58], [0.15, 0.61], [0.12, 0.66], [0.001, 0.68]], 20), null, '#ff8f6a'); for (let i = 0; i < 6; i++) q.add('a', G.box(0.03, 0.08, 0.02, 0.008), mx(Math.sin(i * 1.047) * 0.155, 0.535, Math.cos(i * 1.047) * 0.155, 0, i * 1.047), '#5a4a63'); }, M.gloss, false, false);
    const sq = new Kit(2); sq.add('a', G.cyl(0.03, 0.03, 1, 10), mx(0, 0.5, 0), '#fff0cf'); const sk = sq.build({ a: M.matte }).children[0].geometry; this.stick = new T.InstancedMesh(sk, M.matte, n * 3 + 4); this.stick.castShadow = true; this.stick.frustumCulled = false; this.g.add(this.stick);
    this.ua = { uDir: { value: 1 }, uWarn: { value: 0 }, uPh: { value: 0 }, uFl: { value: 0 } }; const am = arrowMat(this.ua), ag = new T.PlaneGeometry(2, 2); this.iA = dyn(n + 2, 4); ag.setAttribute('iA', this.iA); this.arrow = new T.InstancedMesh(ag, am, n + 2); this.arrow.frustumCulled = false; this.arrow.renderOrder = 1; this.g.add(this.arrow); this.own.push(am);
    this.s.forEach((s, i) => set(this.arrow, i, s.x, s.y + 0.615, s.z + MZ, -PI / 2, 0, 0, 1.085)); this.disc.forEach(([x, y, z], i) => { set(this.arrow, n + i, x, y, z, 0, 0, 0, 0.7); this.iA.setXYZW(n + i, 0, -1, 0.42, 0); }); this.arrow.instanceMatrix.needsUpdate = true;
    const pm = panelMat(), pg = new T.PlaneGeometry(2, 2); this.iV = dyn(n, 4); pg.setAttribute('iA', this.iV); this.panel = new T.InstancedMesh(pg, pm, n); this.panel.frustumCulled = false; this.panel.renderOrder = 1; this.s.forEach((s, i) => set(this.panel, i, s.x, s.y + 0.06 + 0.24 + 0.106 * 0.581, s.z + MZ + 1.06 + 0.106 * 0.814, -0.62, 0, 0, 0.75, 0.227, 1)); this.g.add(this.panel); this.own.push(pm);
  }
  // ───── 風：一條一條橫著吹過去、打著圈的白線 ─────
  streaks() {
    const N = 26, g = new T.InstancedBufferGeometry(), pg = new T.PlaneGeometry(1, 1, 48, 1); g.index = pg.index; g.setAttribute('position', pg.attributes.position); const a = dyn(N, 4), b = dyn(N, 4), r = this.r; for (let i = 0; i < N; i++) { a.setXYZW(i, r() * 1.0, lerp(0.7, this.H + 0.6, r()), lerp(this.BZ + 1, 3.2, r()), 3.4 + r() * 3.4); b.setXYZW(i, 0.6 + r() * 0.6, r() * 6, r() < 0.45 ? 1 : 0, 0.022 + r() * 0.026); } g.setAttribute('iA', a); g.setAttribute('iB', b); g.instanceCount = N;
    this.us = { uP: { value: 0 }, uK: { value: 0 }, uD: { value: 1 }, uW: { value: this.W + 5 } }; const m = new T.ShaderMaterial({ transparent: true, premultipliedAlpha: true, depthWrite: false, fog: false, toneMapped: false, side: T.DoubleSide, uniforms: this.us,
      vertexShader: 'attribute vec4 iA, iB; uniform float uP, uD, uW; varying vec2 q; void main(){ float u = position.x + .5, x = (fract(iA.x + uP * iB.x) * 2. - 1.) * uW + (u - .5) * iA.w, y = iA.y + .13 * sin(u * 6. + iB.y); if (iB.z > .5) { float k = smoothstep(.55, 1., u), an = k * 6.0; x += -sin(an) * .34 * k + k * -.25; y += (1. - cos(an)) * .3 * k; } vec4 p = modelViewMatrix * vec4(x * uD, y, iA.z, 1.); p.y += position.y * iB.w * 2. * length(modelMatrix[0].xyz) * sin(u * 3.14159); q = vec2(u, position.y); gl_Position = projectionMatrix * p; }',
      fragmentShader: 'uniform float uK; varying vec2 q; void main(){ float a = uK * smoothstep(0., .5, q.x) * smoothstep(1., .93, q.x) * .8; gl_FragColor = vec4(vec3(.92, .98, 1.) * a, a * .8); }' }); this.str = new T.Mesh(g, m); this.str.frustumCulled = false; this.str.renderOrder = 8; this.str.visible = false; this.g.add(this.str); this.own.push(m);
  }

  // ───── 事件 ─────
  cen(i, out = V2) { const s = this.s[i]; return out.set(s.x, s.y + RIM + 0.06 + 0.46 * radOf(this.st[i].s), s.z + MZ + 0.24 * radOf(this.st[i].s)); } // 棉花糖現在的中心
  kidAt(i, out = V2) { const s = this.s[i]; return out.set(s.x + (this.two ? 1.34 : 1.5), s.y + 0.06, s.z + (this.two ? 0.95 : 1.0)); }
  sell(i, lv, s, gold, val) { const q = this.st[i], c = this.st[i].pos, r = this.bits; this.sold.push({ i, lv, s, gold, t: 0, x: c.x, y: c.y, z: c.z, a: q.a, v: q.kv, seed: q.seed, val }); q.kv = (q.kv + 1 + Math.floor(this.r() * 3)) % 4; q.kt = -0.95; q.s = 0; q.lv = 0; q.seed += 1.7; r.burst(c.x, c.y, c.z, ['#ffffff', '#ffd9ea', gold ? '#ffe27a' : '#ffc0dc'], 5 + lv * 2, { kind: 1, k: 1.4, s: 0.2, v: 2.4, life: 0.5 }); if (lv >= 4) r.add({ x: c.x, y: c.y, z: c.z, kind: 2, c: gold || lv === 5 ? '#ffd23f' : '#ff9fcf', s: 1.25, life: 0.45, k: 0.9 }); }
  fall(i, s) { const q = this.st[i], c = q.pos; this.fell.push({ i, t: 0, s, x: c.x, y: c.y, z: c.z, a: q.a, lv: q.lv, seed: q.seed, rb: q.rb || 0, dr: 0 }); q.s = 0; q.lv = 0; q.seed += 1.7; this.bits.burst(c.x, c.y, c.z, ['#ffd0e4', '#fff3f0', '#bfe4ff'], 14, { s: 0.2, v: 2.6, g: 2.5, life: 1.0, al: 0.9 }); }
  blow(i, s, d) { const q = this.st[i], c = q.pos, R = radOf(s); this.fly.push({ t: 0, x: c.x + d * R * 0.4, y: c.y + R * 0.4, z: c.z, d, s: 42, R: 0.3 + 0.24 * sat((s - 50) / 50), a: 0, lv: q.lv, seed: q.seed + 0.5, rb: q.rb || 0 }); this.bits.burst(c.x, c.y + R * 0.3, c.z, ['#ffd0e4', '#fff3f0'], 9, { s: 0.15, v: 1.4, vx: d * 3, life: 1.2, wind: 6 }); }
  up(i, lv) { const q = this.st[i], c = q.pos; q.up = 1; this.bits.burst(c.x, c.y, c.z, lv >= 4 ? ['#ffe27a', '#ffffff'] : ['#ffffff', '#ffc0dc'], 4 + lv * 2, { kind: 1, k: 1.3, s: 0.16 + lv * 0.02, v: 1.6 + radOf(q.s) * 2, life: 0.5 }); }
  nope(i) { this.st[i].no = 0.5; }
  reverse() { this.fl = 1; }

  // S：{ dir, warn 換方向的預告 0～1, wind 0 沒有 1 預告 2 在吹, wd 風往哪邊, list: [{ s, w, a 轉了幾圈, full 0～1, val 賣多少, rb 彩虹, hand Vector3｜null, bad, wait, calm }] }
  update(dt, t, S) {
    this.t += dt; const n = this.n, B = this.bits, r = this.r, C = this.clouds, K = this.kids; this.fl = Math.max(0, this.fl - dt * 1.4); this.wt = damp(this.wt, S.wind === 2 ? 1 : S.wind === 1 ? 0.36 : 0, S.wind === 2 ? 9 : 3, dt); this.wi = (S.wd || 1) * this.wt; this.uw.value = this.wi; B.wx = (S.wd || 1) * this.wt * 3;
    const u = this.ua; u.uDir.value = S.dir; u.uWarn.value = S.warn; u.uFl.value = this.fl; this.ph += dt * (0.55 + 1.6 * this.fl); u.uPh.value = this.ph; const us = this.us; us.uP.value += dt * 1.05; us.uK.value = damp(us.uK.value, S.wind === 2 ? 1 : S.wind === 1 ? 0.18 : 0, 8, dt); us.uD.value = S.wd || 1; this.str.visible = us.uK.value > 0.02;
    // 風鈴、袋子
    this.bx.forEach((b, i) => { const F = this.wi * 26 + Math.sin(t * 9 + b.p) * this.wt * 34 + Math.sin(t * 1.3 + b.p) * 1.1; b.v += (F - b.a * 40 - b.v * 2.6) * dt; b.a = clamp(b.a + b.v * dt, -1.1, 1.1); const y = this.H + 0.02, z = this.BZ + 0.42; set(this.bell, i, b.x, y, z, 0, 0, b.a * 0.7, 1.15); V1.set(0, -0.7, 0).applyMatrix4(M1); set(this.card, i, V1.x, V1.y, V1.z, 0.1 * Math.sin(t * 7 + b.p) * this.wt, Math.sin(t * (1 + this.wt * 8) + b.p) * (0.4 + this.wt), b.a * 1.4, 1.15); }); this.bell.count = this.card.count = this.bx.length; this.bell.instanceMatrix.needsUpdate = this.card.instanceMatrix.needsUpdate = true;
    this.bg.forEach((b, i) => set(this.bag, i, b.x, this.H - 1.2, this.BZ - 0.02, 0.1 + 0.05 * Math.sin(t * 5 + b.p) * this.wt, 0.12 * Math.sin(t * 0.8 + b.p), 0.04 * Math.sin(t * 1.4 + b.p) + this.wi * 0.45 + 0.12 * this.wt * Math.sin(t * 8 + b.p), 1.0)); this.bag.instanceMatrix.needsUpdate = true;
    C.begin(); K.begin(); let sk = 0; const rod = (ax, ay, az, bx, by, bz) => { V1.set(bx - ax, by - ay, bz - az); const L = V1.length(); if (L < 0.01) return; Q1.setFromUnitVectors(UP, V1.multiplyScalar(1 / L)); this.stick.setMatrixAt(sk++, M1.compose(V1.set(ax, ay, az), Q1, S1.set(1, L, 1))); };
    // 正在捲的
    for (const i of this.ord) {
      const L = S.list[i], q = this.st[i], s = this.s[i]; q.up = Math.max(0, q.up - dt * 2.6); q.no = Math.max(0, (q.no || 0) - dt); q.bad = damp(q.bad, L.bad ? 1 : 0, 12, dt); q.spin = damp(q.spin, L.wait ? 0.35 : Math.min(1, Math.abs(L.w) / 1.6), 6, dt); q.k += dt * (6 + 16 * q.spin); set(this.head, i, s.x, s.y + 0.06, s.z + MZ, 0, -q.k, 0, 1);
      this.iA.setXYZW(i, q.bad * (0.6 + 0.4 * Math.sin(t * 16)), 0.25 + 0.75 * q.spin, 0.605, (q.fil = (q.fil || 0) + dt * (1.5 + 7 * q.spin) * (L.w < 0 ? -1 : 1))); this.iV.setXYZW(i, L.s / 100, L.val, L.full > 0 ? 1 : 0, q.up);
      q.a = L.a * TAU; q.s = L.s; q.lv = damp(q.lv, tier(L.s), 7, dt); q.rb = damp(q.rb || 0, L.rb ? 1 : 0, 5, dt); const shake = L.full > 0 ? L.full : 0, R0 = radOf(L.s) * (1 + 0.16 * Math.sin(q.up * PI) + shake * 0.1 * Math.sin(t * 26)), c = this.cen(i, q.pos); let ox = 0, oz = 0; if (L.hand) { ox = clamp(L.hand.x - s.x, -0.45, 0.4) + 0.06; oz = clamp(L.hand.z - s.z - 0.6, -0.4, 0.4); }
      c.x += ox * 0.9 + shake * 0.07 * Math.sin(t * 31) + (q.no > 0 ? 0.08 * Math.sin(t * 40) : 0); c.z += oz * 0.7 - (L.calm ? 0.22 : 0); c.y += 0.02 * Math.sin(t * 2.1 + i); if (S.wind === 2 && !L.calm && L.s > 50) c.x += this.wi * 0.12 + 0.05 * Math.sin(t * 30 + i);
      if (!L.wait) { if (L.hand) { const k = 0.25; rod(L.hand.x + (L.hand.x - c.x) * k, L.hand.y + (L.hand.y - c.y) * k, L.hand.z + (L.hand.z - c.z) * k, c.x, c.y - 0.05, c.z); } if (L.s > 0.5) C.put(c.x, c.y, c.z, L.s, R0, q.a, { seed: q.seed, lv: q.lv, rb: q.rb, glow: (L.s >= 95 ? 0.35 : 0) + q.up * 0.5 + (L.rb ? 0.15 : 0), melt: shake * 0.12 }); }
      if (!L.wait && (L.s >= 95 || (L.rb && L.s > 35)) && r() < dt * (L.s >= 95 ? 9 : 4)) { const a = r() * TAU, e = r() * 1.6 - 0.4; B.add({ x: c.x + Math.cos(a) * R0 * 0.95, y: c.y + e * R0 * 0.8, z: c.z + Math.abs(Math.sin(a)) * R0, kind: 1, c: L.rb ? ['#ff9fcf', '#ffe27a', '#9fe0ff', '#b8f5c8'][Math.floor(r() * 4)] : '#fff0a8', k: 1.7, s: 0.2 + r() * 0.12, life: 0.55, rot: r() * 0.4, w: 0.6, vy: 0.15 }); }
      if (q.spin > 0.45 && !L.wait && r() < dt * 7 * q.spin) { const a = q.k + r(); B.add({ x: s.x + Math.cos(a) * 0.5, y: s.y + RIM + 0.05, z: s.z + MZ + Math.sin(a) * 0.5, vx: -Math.sin(a) * 0.9 * Math.sign(L.w), vz: Math.cos(a) * 0.9 * Math.sign(L.w), vy: 0.5, c: r() < 0.5 ? '#fff6f8' : '#ffd6e8', s: 0.055 + r() * 0.04, life: 0.6, al: 0.75, wind: 2 }); }
      // 等著買的小客人：越大越興奮
      q.kt = Math.min(9, q.kt + dt); if (q.kt > 0) { const e = Math.min(1, q.kt * 3.2), lv = tier(L.s), p = this.kidAt(i, V2), ex = lv >= 4 ? 1 : lv >= 3 ? 0.55 : lv >= 2 ? 0.2 : 0, hop = ex > 0.4 ? Math.abs(Math.sin(t * (4.5 + ex * 2.5) + i * 1.3)) * 0.16 * ex : 0, x = p.x + (1 - e) * 0.35, y = p.y + Math.sin(e * PI) * 0.35 + hop; K.put(q.kv, x, y, p.z, -0.5 + 0.06 * Math.sin(t * 1.3 + i), 1.02 * back(e), { sq: hop > 0 ? 0.09 * Math.cos((t * (4.5 + ex * 2.5) + i * 1.3) * 2) * ex : 0.02 * Math.sin(t * 2.4 + i), rz: 0.05 * Math.sin(t * 1.7 + i * 2), arms: ex > 0.9 ? 0.72 + 0.1 * Math.sin(t * 14) : ex > 0.4 ? 0.4 : 0.05, face: lv >= 4 ? ['star', 'open'] : lv >= 2 ? ['dot', 'smile'] : ['dot', q.kt > 1.4 && lv === 0 && !L.wait ? 'meh' : 'smile'] }); }
    }
    // 賣掉的：飛到客人手上 → 客人的反應 → 蹦蹦跳跳離開。金幣從客人那邊飛回毛孩身上
    for (const o of this.sold) {
      o.t += dt; const p = this.kidAt(o.i, V2), kx = p.x, ky = p.y, kz = p.z, big = o.lv >= 4, R = radOf(o.s) * 0.92, T1 = 0.3, T2 = big ? 1.05 : 0.9, T3 = T2 + 0.55, u = sat(o.t / T1), out = sat((o.t - T2) / (T3 - T2)); if (o.t > T3) { o.done = 1; continue; }
      const hop = o.t > T1 && !out ? Math.abs(Math.sin((o.t - T1) * (big ? 11 : 8))) * (big ? 0.34 : o.lv >= 2 ? 0.16 : 0.03) : 0, e = out * out, x = kx + e * 0.9, y = ky + hop + Math.sin(out * PI) * 0.5 - out * 0.25, z = kz + out * 0.35, sc = 1.02 * (1 - smooth(0.45, 1, out)); K.put(o.v, x, y, z, -0.35 + out * 1.2, Math.max(0.01, sc), { sq: hop ? 0.08 * Math.cos((o.t - T1) * 22) : 0, arms: 0.98, rz: o.lv === 1 ? 0.12 : 0, face: big ? ['star', 'open'] : o.lv >= 2 ? ['joy', 'open'] : ['dot', 'meh'] });
      const hx = x - 0.02, hy = y + (1.2 * KIDS[o.v].h + 0.42 * R + 0.25) * sc, hz = z + 0.12, k = u * u * (3 - 2 * u), cx = lerp(o.x, hx, k), cy = lerp(o.y, hy, k) + Math.sin(u * PI) * 0.45, cz = lerp(o.z, hz, k), RR = R * (out ? sc : 1); C.put(cx, cy, cz, o.s, RR, o.a + o.t * 2, { seed: o.seed, lv: o.lv, rb: o.gold ? 1 : 0, glow: 0.3 * (1 - u) + (o.lv === 5 ? 0.25 : 0) }); if (sk < this.stick.instanceMatrix.count) rod(cx, cy - RR * 0.7 - 0.4 * sc, cz, cx, cy, cz);
      if (o.t > T1 && !o.hit) { o.hit = 1; if (big) { B.burst(hx, hy, hz, ['#ffe27a', '#ffffff', '#ff9fcf'], 14, { kind: 1, k: 1.6, s: 0.26, v: 3, life: 0.65 }); B.add({ x: hx, y: hy, z: hz, kind: 2, c: '#ffe27a', s: 1.2, life: 0.4, k: 0.9 }); } const N = Math.min(8, Math.max(1, o.val ?? o.lv)), s = this.s[o.i]; for (let j = 0; j < N; j++) this.coins.push({ t: -0.05 * j, x: kx, y: ky + 0.7, z: kz + 0.35, x1: s.x, y1: s.y + STEP + 1.0, z1: s.z + 0.35, a: r() * 9, h: 0.7 + r() * 0.4, k: o.lv === 5 && j === N - 1 ? 5 : 1 }); }
    } this.sold = this.sold.filter(o => !o.done);
    // 被吹走的一截、垮掉的
    for (const o of this.fly) { o.t += dt; const u = o.t / 1.7; if (u >= 1) { o.done = 1; continue; } o.x += o.d * (1.2 + o.t * 6.5) * dt; o.y += (1.1 + Math.sin(o.t * 5) * 1.2) * dt; o.z += 0.3 * dt; o.a += dt * 5 * o.d; C.put(o.x, o.y, o.z, o.s, o.R * (1 - 0.3 * u), o.a, { seed: o.seed, lv: Math.max(2, o.lv), rb: o.rb, al: 1 - smooth(0.7, 1, u) }); if (r() < dt * 14) B.add({ x: o.x, y: o.y, z: o.z, c: '#ffe0ee', s: 0.09, life: 0.7, al: 0.8, wind: 1 }); } this.fly = this.fly.filter(o => !o.done);
    for (const o of this.fell) { o.t += dt; const s = this.s[o.i], u = o.t / 1.15; if (u >= 1) { o.done = 1; continue; } const m = smooth(0, 0.42, u), R = radOf(o.s), y = lerp(o.y, s.y + RIM + 0.02, Math.min(1, u * u * 7)); C.put(o.x + 0.05 * Math.sin(o.t * 30) * (1 - m), y + 0.1 * (1 - m), o.z + 0.06, o.s, R * (1 + 0.12 * m - 0.45 * smooth(0.55, 1, u)), o.a + o.t, { seed: o.seed, lv: o.lv, rb: o.rb, melt: m, al: 1 - smooth(0.7, 1, u) }); if (r() < dt * 22 && u < 0.6) { const a = r() * TAU; B.add({ x: o.x + Math.cos(a) * R * 0.9, y: y - 0.05, z: o.z + Math.sin(a) * R * 0.9, vy: -0.3, g: 5, d: 0.5, c: '#ff9cc8', s: 0.075, life: 0.6 }); } } this.fell = this.fell.filter(o => !o.done);
    C.end(); K.end(); this.stick.count = sk; this.stick.instanceMatrix.needsUpdate = true; this.head.instanceMatrix.needsUpdate = true; this.iA.needsUpdate = this.iV.needsUpdate = true;
    const cl = (this.coinL ||= []); cl.length = 0; for (const c of this.coins) { c.t += dt; const u = c.t / 0.5; if (u >= 1) { c.done = 1; B.add({ x: c.x1, y: c.y1, z: c.z1 + 0.3, kind: 1, c: '#ffe27a', k: 1.5, s: 0.24, life: 0.3 }); continue; } if (u < 0) continue; cl.push({ x: lerp(c.x, c.x1, u), y: lerp(c.y, c.y1, u) + Math.sin(u * PI) * c.h, z: lerp(c.z, c.z1, u) + 0.25 * Math.sin(u * PI), k: c.k, a: c.k > 1 ? 0.5 : 0.72 }); } this.coins = this.coins.filter(c => !c.done); this.o.coins?.draw(cl, t);
    B.update(dt);
  }
  dispose() { for (const o of [this.clouds, this.bits, this.kids]) { this.g.remove(o.g); o.dispose(); } this.g.traverse(o => { if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); }); for (const m of this.own) m.dispose(); this.tex.dispose(); }
}
const tier = s => (s >= 95 ? 5 : s >= 80 ? 4 : s >= 60 ? 3 : s >= 40 ? 2 : s >= 20 ? 1 : 0);

// 材質先編譯一次，第一次選到才不會卡
export function warm(stage) {
  const M = { matte: toy({ roughness: 0.8 }), gloss: toy({ roughness: 0.3, key: 'g' }) }, b = new Booth([{ x: 0, y: 0, z: 0 }], ['#ff4d4d'], M); b.fly.push({ t: 0, x: 0, y: 1, z: 0, d: 1, s: 42, R: 0.3, a: 0, lv: 2, seed: 0, rb: 0 }); b.sell(0, 5, 98, 1);
  b.update(0.016, 1, { dir: 1, warn: 0, wind: 2, wd: 1, list: [{ s: 98, w: 1, a: 0, full: 0, val: 8, rb: 1, hand: new T.Vector3(0, 1, 0.6) }] }); for (const k in b.kids.m) b.kids.m[k].visible = true; b.str.visible = true;
  const rt = stage.r.getRenderTarget(); stage.scene.add(b.g); stage.r.setRenderTarget(stage.pipe.main || null); stage.r.compile(stage.scene, stage.dir.cam); stage.r.setRenderTarget(rt); stage.scene.remove(b.g); b.dispose(); M.matte.dispose(); M.gloss.dispose();
}
