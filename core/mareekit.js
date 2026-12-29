// 大潮來了（La grande marée）的 3D 美術：沙灘、潮水、海上修道院小島、石頭碼頭、寶物、水桶、海鷗、流沙、特效。
// 規則檔（games/maree.js）不能直接 import 這個檔，一律從 view(V) 的 V.MR 拿。材質全部共用（第一次用到才建，之後一直留著），換場只丟幾何。
import { T, SHARED } from './stage.js';
import { toy, G, Kit, mx } from './geo.js';
import { TAU, sat, lerp, smooth, back, easeOut, damp, rng32, clamp } from './util.js';

const PI = Math.PI, C1 = new T.Color(), C2 = new T.Color(), V1 = new T.Vector3(), V2 = new T.Vector3(), M1 = new T.Matrix4(), M2 = new T.Matrix4(), Q1 = new T.Quaternion(), E1 = new T.Euler(), S1 = new T.Vector3(), HID = new T.Matrix4().makeScale(0, 0, 0);
const lin = hex => { C1.set(hex); return `vec3(${C1.r.toFixed(4)}, ${C1.g.toFixed(4)}, ${C1.b.toFixed(4)})`; };
const bag = new Map(), once = (k, fn) => { if (!bag.has(k)) bag.set(k, fn()); return bag.get(k); };
const put = (im, i, x, y, z, rx, ry, rz, s, sy = s, sz = s) => im.setMatrixAt(i, M1.compose(V1.set(x, y, z), Q1.setFromEuler(E1.set(rx, ry, rz)), S1.set(s, sy, sz)));

// ───────── 地形 ─────────
export const QUAY = 0.45; // 碼頭比沙灘高多少
const EDGE = -4.25, FOOT = -3.35, ZW = -8.6; // 斜坡從碼頭邊緣到沙灘
export const groundY = z => (z <= EDGE ? QUAY : z >= FOOT ? 0 : QUAY * (1 - smooth(EDGE, FOOT, z)));

// 潮水、沙灘共用的狀態：uL 水線、uR 正在漲潮 0～1（浪頭多高）、uW 預告發亮、uDry 沙灘乾了多少、uGold 百年大潮、uHW 場地半寬、uSafe 碼頭邊緣的金光（0～1，已經含呼吸）
const U = { uL: { value: -3.9 }, uR: { value: 0 }, uW: { value: 0 }, uDry: { value: 0 }, uGold: { value: 0 }, uHW: { value: 9 }, uSafe: { value: 0 } };
const LINE = `
uniform float uL, uR, uW, uDry, uGold, uHW;
float shoreX(float x, float t){ float a = abs(x), hi = smoothstep(-.5, -3.6, uL); // 滿潮時海水繞到碼頭兩側、把整座島圍起來
  return uL + .15 * sin(x * .55 + t * .7) + .09 * sin(x * 1.27 - t * 1.1) - hi * 34. * smoothstep(uHW + 3.4, uHW + 13., a) - (1. - hi) * 1.2 * smoothstep(uHW + 4., uHW + 16., a); }`;

const FL = `
float fbm(vec2 p){ return vn(p) * .6 + vn(p * 2.13 + 7.3) * .28 + vn(p * 4.7 + 3.1) * .12; }`;
const sandMat = () => once('sand', () => toy({
  key: 'mr-sand', world: true, vertexColors: false, roughness: 0.92, rim: 0.25, u: U,
  fsHead: `${LINE}${FL} uniform float uSafe; float gWet, gPool, gRip;`,
  fs: `{ vec2 p = vW.xz; float ln = shoreX(p.x, uTime), d = p.y - ln, n = fbm(p * .55), n2 = vn(p * 2.6);
    float base = smoothstep(-.9, 2.3, p.y + (n - .5) * 3.4), soak = (1. - uDry) * smoothstep(-3.9, -3.2, p.y), lap = smoothstep(-1.7, -.25, d + (n - .5) * .8);
    float edge = smoothstep(.0, .22, uDry * 1.25 - n * .55 - smoothstep(-3.6, 2.4, p.y) * .55); soak *= 1. - edge * .85; // 從碼頭這邊先乾，邊界是不規則的
    gWet = max(max(base * .82, soak * .8), lap);
    vec3 dry = mix(${lin('#e2c28e')}, ${lin('#eed2a2')}, smoothstep(.3, .75, n)), wet = mix(${lin('#bfa58c')}, ${lin('#d3bb9f')}, smoothstep(.25, .8, n));
    vec3 c = mix(dry, wet, gWet); c = mix(c, ${lin('#8f8580')}, smoothstep(5., 26., p.y) * .5);
    float w = p.y * 10.5 + sin(p.x * .5 + p.y * .3) * 1.7 + vn(p * vec2(.7, 1.1)) * 6.5 + sin(p.x * 1.9) * .4, rp = 1. - 2. * pow(abs(sin(w * .5)), .7), amp = smoothstep(.22, .55, vn(p * vec2(.24, .4) + 11.)) * (.4 + .6 * gWet); // 沙紋
    gRip = cos(w) * amp; c *= 1. + rp * amp * .12;
    c = mix(c, c * .86, smoothstep(.72, .78, n2) * smoothstep(.55, .7, n) * .5);
    float pl = fbm(p * vec2(.46, 1.05) + vec2(3.7, 1.9)) + (n2 - .5) * .03, pz = smoothstep(-.6, 1.2, p.y) * smoothstep(${'-.05'}, -.6, d); // 潮池
    gPool = smoothstep(.675, .69, pl) * pz; float rimP = smoothstep(.645, .675, pl) * pz * (1. - gPool);
    c = mix(c, c * .84, rimP); c = mix(c, mix(${lin('#b9dfe0')}, ${lin('#8ecbd2')}, smoothstep(.69, .75, pl)) + .10 * smoothstep(.6, 1., sin(uTime * .8 + p.x * 2. + p.y * 5.)), gPool * .92);
    vec2 cell = floor(p * 1.7), f = fract(p * 1.7) - .5; float hh = h21(cell + 3.); vec2 o = vec2(h21(cell + 9.) - .5, h21(cell + 17.) - .5) * .6; float sp = smoothstep(.075, .05, length((f - o) * vec2(1., 1.35))) * step(.86, hh) * (1. - gPool); c = mix(c, hh > .95 ? ${lin('#fff3e2')} : ${lin('#8a7468')}, sp * .75); // 小石子、碎貝殼
    float far = smoothstep(-25., -33., p.y + (n - .5) * 3.); c = mix(c, ${lin('#4aa9bd')}, far); gPool = max(gPool, far);
    diffuseColor.rgb = c; }`,
  fsN: `{ vec3 ax = normalize((viewMatrix * vec4(1., 0., 0., 0.)).xyz), az = normalize((viewMatrix * vec4(0., 0., 1., 0.)).xyz); normal = normalize(normal - az * gRip * .22 * (1. - gPool) + (ax * sin(vW.x * 5. + uTime * 1.6) + az * sin(vW.z * 7. - uTime * 1.3)) * .03 * gPool);
    roughnessFactor = mix(mix(.95, .42, gWet), .08, gPool); totalEmissiveRadiance += ${lin('#ffc000')} * uSafe * .2 * smoothstep(-2.1, -3.4, vW.z) * smoothstep(-4.4, -3.6, vW.z) * smoothstep(uHW + 3., uHW + 1.8, abs(vW.x)); }`,
}));

// 潮水：一大片平面，高度、顏色、浪花全部照「離水線多遠」算
const waterMat = () => once('water', () => {
  const m = toy({
    key: 'mr-water', world: true, vertexColors: false, roughness: 0.16, rim: 0.7, transparent: true, depthWrite: false, u: U,
    vsHead: `${LINE} varying float vCr;`,
    vs: `{ float x = position.x, z = position.z, d = z - shoreX(x, uTime); float s = smoothstep(0., 3.2, d); float cr = exp(-pow((d - .85) / .62, 2.)) * uR * (.62 + .2 * sin(x * .9 + uTime * 2.) + .18 * sin(x * 2.3 - uTime * 3.1));
      float bk = exp(-pow((d - 3.4) / .8, 2.)) * uR * .26 * (1. + .5 * sin(x * .7 - uTime * 2.));
      transformed.y = .035 + .2 * s + .95 * cr + bk + s * (.035 * sin(x * 1.1 + z * .7 + uTime * 1.3) + .03 * sin(x * .6 - z * 1.4 + uTime * 1.7)); vCr = cr; }`,
    fsHead: `${LINE}${FL} varying float vCr; float gF, gD;
      float cell(vec2 p, float t){ vec2 i = floor(p), f = fract(p); float a = 9., b = 9.; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(float(x), float(y)), o = vec2(h21(i + g), h21(i + g + 31.7)); o = .5 + .42 * sin(t + 6.283 * o); float e = length(g + o - f); if (e < a) { b = a; a = e; } else if (e < b) b = e; } return b - a; }`,
    fs: `{ vec2 p = vW.xz; float t = uTime, d = p.y - shoreX(p.x, t); gD = d; float n = vn(p * vec2(1.5, 2.2) + vec2(0., t * .35)), n1 = vn(vec2(p.x * 2.6, t * .8)), run = uR;
      float dp = d * mix(.62, 1.05, run); vec3 c = mix(${lin('#a9ecdc')}, ${lin('#58cdd0')}, smoothstep(.1, 1.9, dp)); c = mix(c, ${lin('#2b9fc4')}, smoothstep(1.4, 4.8, dp)); c = mix(c, ${lin('#1e6fae')}, smoothstep(4., 11., dp)); c = mix(c, ${lin('#2a5a9c')}, smoothstep(11., 30., dp) * .6);
      vec2 q = p * vec2(.95, 1.35) + .45 * vec2(sin(p.y * 1.7 + t * .5), cos(p.x * 1.4 + t * .45)); float e = cell(q, t * .9), net = smoothstep(.16, .0, e) * smoothstep(.3, .62, vn(p * .7 + t * .12)); c = mix(c, ${lin('#c9f7ee')}, net * mix(.5, .0, smoothstep(.8, 7., d)) * smoothstep(.2, 1., d)); // 淺水的卡通光網
      float wv = p.y * 1.25 + sin(p.x * .55 + t * .5) * .9 + vn(p * vec2(.4, .7) + t * .15) * 3. - t * .55, cr2 = smoothstep(.82, .97, sin(wv)) * smoothstep(.42, .66, vn(vec2(p.x * .55 - t * .2, floor(wv / 6.2832) * 3.7))); c = mix(c, c * 1.28 + .05, cr2 * smoothstep(2., 6., d)); // 深水的長浪紋
      float w = .22 + .16 * n1 + .75 * run + .1 * uW, a0 = smoothstep(.0, .05, d - .05 * n1), band = a0 * (1. - smoothstep(w, w + .07, d + (n - .5) * .3)); // 水邊的白浪花
      float l2 = 1.05 + .28 * sin(p.x * .7 + t * .6) + .4 * run, b2 = smoothstep(.1, .05, abs(d - l2 + (n - .5) * .4)) * smoothstep(.36, .5, vn(vec2(p.x * .9 + 5., t * .22))); float l3 = 2.35 + .3 * sin(p.x * .5 - t * .5), b3 = smoothstep(.08, .03, abs(d - l3 + (n - .5) * .5)) * smoothstep(.48, .6, vn(vec2(p.x * .8 + 19., t * .2)));
      float lace = run * smoothstep(.16, .05, cell(p * vec2(1.25, 1.5) + vec2(0., t * 1.1), t * 1.4)) * smoothstep(3.4, .5, d) * smoothstep(.1, .5, d); // 漲潮時浪頭後面拖著的泡沫
      gF = sat01(band + b2 * .85 + b3 * .6 + lace * .8 + smoothstep(.45, .8, vCr) * .55 * run);
      c = mix(c, ${lin('#fffdf4')}, gF);
      float gl = uW * (.55 + .45 * sin(t * 11.)) * smoothstep(1.7, .0, d) * a0; c += vec3(.35, .75, .8) * gl;
      diffuseColor.rgb = c; diffuseColor.a = a0 * mix(mix(.62, 1., smoothstep(.2, 3., d)), 1., max(gF, gl)); }`,
    fsN: `{ vec2 p = vW.xz; float t = uTime; vec3 up = normalize((viewMatrix * vec4(0., 1., 0., 0.)).xyz), ax = normalize((viewMatrix * vec4(1., 0., 0., 0.)).xyz), az = normalize((viewMatrix * vec4(0., 0., 1., 0.)).xyz); float sl = uR * (gD < 2.4 ? -(gD - .85) * exp(-pow((gD - .85) / .62, 2.)) * 2.4 : 0.);
      float a = cos(p.x * 2.1 + p.y * 1.3 + t * 1.4) + cos(p.x * -1.7 + p.y * 3.1 + t * 1.9) * .6, b = cos(p.y * 2.4 - p.x * .9 + t * 1.2) + cos(p.y * 3.3 + p.x * 2.2 - t * 1.7) * .6; normal = normalize(up - az * sl + (ax * a + az * b) * .055 * smoothstep(.2, 2., gD)); roughnessFactor = mix(.16, .8, gF); totalEmissiveRadiance += diffuseColor.rgb * (.10 + .22 * gF);
      float gt = smoothstep(.93, .985, vn(p * vec2(3.2, 5.) + vec2(t * .7, -t * .9))) * smoothstep(3., 8., gD); totalEmissiveRadiance += vec3(1.3, 1.1, .8) * gt * (1. - gF); }`,
  });
  const f = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { f(s, r); s.fragmentShader = s.fragmentShader.replace('float gF, gD;', 'float gF, gD; float sat01(float v){ return clamp(v, 0., 1.); }'); }; return m;
});
function waterGeo() { // 水面：靠近沙灘的地方切得細（浪頭要有高度），遠處粗
  const xs = [], zs = []; for (let x = -70; x < -20; x += 5) xs.push(x); for (let x = -20; x <= 20.01; x += 0.5) xs.push(x); for (let x = 25; x <= 70; x += 5) xs.push(x); for (let z = -40; z < -8; z += 4) zs.push(z); for (let z = -8; z < 11; z += 0.2) zs.push(z); for (let z = 11; z <= 16; z += 1) zs.push(z); for (const z of [20, 26, 34, 46, 60]) zs.push(z);
  const p = [], N = [], id = [], w = xs.length; for (const z of zs) for (const x of xs) { p.push(x, 0, z); N.push(0, 1, 0); } for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < w - 1; i++) { const a = j * w + i; id.push(a, a + w, a + 1, a + 1, a + w, a + w + 1); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(N, 3)); g.setIndex(id); return g;
}

// ───────── 建築用的材質：石牆有砌石的縫、屋頂有石板瓦的紋路，都在著色器裡畫 ─────────
const BRICK = `float seam(vec2 q, float gap){ float r = floor(q.y); vec2 f = vec2(fract(q.x + .5 * mod(r, 2.) + h21(vec2(r, 3.)) * .3), fract(q.y)); vec2 e = min(f, 1. - f); return smoothstep(0., gap, min(e.x * 1.7, e.y)); }`;
const FACE = `vec3 wn = normalize(cross(dFdx(vW), dFdy(vW))); float up = abs(wn.y); vec2 uvw = abs(wn.x) > abs(wn.z) ? vec2(vW.z, vW.y) : vec2(vW.x, vW.y);`;
const mats = () => once('mats', () => ({
  matte: toy({ roughness: 0.82, key: 'mr-mt' }), gloss: toy({ roughness: 0.32, key: 'mr-gl' }), metal: toy({ roughness: 0.3, metalness: 0.85, key: 'mr-me', fsN: 'totalEmissiveRadiance += diffuseColor.rgb * .22;' }),
  stone: toy({ roughness: 0.88, key: 'mr-st', world: true, fsHead: BRICK, fs: `{ ${FACE} float s = up > .75 ? 1. : seam(uvw * vec2(1.35, 2.5), .13); vec2 id = floor(uvw * vec2(1.35, 2.5)); diffuseColor.rgb *= mix(.80, 1., s) * (.95 + .10 * h21(id + 5.)); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.72, .82, .62), smoothstep(.5, .75, vn(uvw * .8 + 4.)) * .35 * (1. - up)); }` }),
  roof: toy({ roughness: 0.6, key: 'mr-rf', world: true, fsHead: BRICK, fs: `{ ${FACE} vec2 q = vec2(uvw.x * 2.6, vW.y * 4.2); float s = seam(q, .2); diffuseColor.rgb *= mix(.74, 1.04, s) * (.92 + .16 * h21(floor(q) + 2.)); }` }),
  pave: toy({ roughness: 0.85, key: 'mr-pv', world: true, u: U, fsHead: `uniform float uL, uDry, uSafe; ${BRICK} float gDash, gHalo;`, fs: `{ vec2 p = vW.xz; float s = seam(p * vec2(.95, 1.35), .09), h = h21(floor(p * vec2(.95, 1.35)) + 8.), lo = smoothstep(.40, .06, vW.y); vec3 c = diffuseColor.rgb * mix(.80, 1., s) * (.93 + .12 * h); c = mix(c, c * vec3(.55, .66, .48), lo * (.55 + .45 * vn(p * 2.4))); c = mix(c, c * .75, lo * (1. - uDry)); float q = length(vec2(max(abs(mod(p.x + .7, 1.4) - .7) - .24, 0.), p.y + 4.88)), top = step(p.y, -4.2); gHalo = smoothstep(-6.2, -4.7, p.y) * top; c = mix(c, ${lin('#ffb400')}, uSafe * .9 * gHalo); c = mix(c, ${lin('#59617a')} * (1. - .35 * uSafe), smoothstep(.27, .245, q)); gDash = smoothstep(.205, .18, q); diffuseColor.rgb = mix(c, ${lin('#ffcc14')}, gDash); }`,
    fsN: `totalEmissiveRadiance += ${lin('#ffbe00')} * (gDash * (.2 + .8 * uSafe) + uSafe * .2 * gHalo);` }), // 一排金色的短石條＋往碼頭裡面暈開的金光
  curb: toy({ roughness: 0.6, key: 'mr-curb', u: U, fsHead: 'uniform float uSafe;', fsN: `totalEmissiveRadiance += diffuseColor.rgb * .12 + ${lin('#ffe08a')} * uSafe * .5;` }), // 碼頭邊緣的白石條：踏過這條就安全了；, // 斜坡下半截長滿海藻
  cloth: toy({ roughness: 0.8, key: 'mr-cl', side: T.DoubleSide, vs: 'transformed.z += sin(uTime * 3.6 + position.x * 3.1 + position.y * 2.) * .07;' }),
  glow: new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
}));

// ───────── 小島 ─────────
const gable = (w, h, d) => { const s = new T.Shape(); s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(0, h); s.lineTo(-w / 2, 0); return new T.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 2, steps: 1 }).translate(0, 0, -d / 2); };
const ROOF = ['#7f96b8', '#8aa0bf', '#728aae', '#93a5bd'], WALL = ['#fff8ee', '#f4dccf', '#dfe5ea', '#fbeccb', '#efe6dc', '#e9d3c8'], LAMP = '#ffc46a';
const B1 = (w, h, d, r) => G.box(w, h, d, r, 1); // 遠處的小零件：圓角切一刀就夠
const winG = () => once('wg', () => { const s = new T.Shape(); s.moveTo(-0.5, -0.6); s.lineTo(0.5, -0.6); s.lineTo(0.5, 0.25); s.absarc(0, 0.25, 0.5, 0, PI); s.lineTo(-0.5, -0.6); return new T.ExtrudeGeometry(s, { depth: 0.1, bevelEnabled: false, curveSegments: 8 }); });
const win = (k, x, y, z, s, lit, frame = '#8a6a50') => { k.add('matte', winG(), mx(x, y, z - 0.02, 0, 0, 0, s * 1.3, s * 1.22, 0.5), frame); if (lit) k.add('glow', winG(), mx(x, y, z + 0.02, 0, 0, 0, s, s, 0.5), C2.set(LAMP).multiplyScalar(1.25).clone()); else k.add('gloss', winG(), mx(x, y, z + 0.02, 0, 0, 0, s, s, 0.5), '#44587c'); };
function house(k, r, x, y, z, w, h, d, o = {}) { // 小屋：石牆＋陡屋頂＋煙囪；front：山牆朝前（面海）
  const wall = o.wall || WALL[Math.floor(r() * WALL.length)], rf = o.roof || ROOF[Math.floor(r() * ROOF.length)], rh = w * (o.pitch ?? 0.72), ry = o.ry ?? (r() - 0.5) * 0.14; o = { mat: r() < 0.42 ? 'matte' : 'stone', ...o };
  k.at(mx(x, y, z, 0, ry), q => {
    q.add(o.mat || 'stone', B1(w, h + 1.2, d, 0.06), mx(0, h / 2 - 0.6, 0), wall, { ao: 0.18, j: 0.05 });
    if (o.front) { q.add(o.mat || 'stone', gable(w - 0.1, rh - 0.12, d - 0.12), mx(0, h, 0), wall); const L = Math.hypot(w / 2 + 0.16, rh), a = Math.atan2(rh, w / 2); for (const s of [-1, 1]) q.add('roof', B1(L + 0.12, 0.13, d + 0.34, 0.05), mx(s * (w / 4 + 0.05), h + rh / 2 + 0.04, 0, 0, 0, -s * a), rf, { j: 0.05 }); }
    else { const dh = d * 0.7; q.add(o.mat || 'stone', gable(d - 0.1, dh - 0.12, w - 0.14), mx(0, h, 0, 0, PI / 2), wall); const L = Math.hypot(d / 2 + 0.16, dh), a = Math.atan2(dh, d / 2); for (const s of [-1, 1]) q.add('roof', B1(w + 0.3, 0.13, L + 0.12, 0.05), mx(0, h + dh / 2 + 0.04, s * (d / 4 + 0.05), s * a), rf, { j: 0.05 }); if (w > 1.7) { q.add('stone', B1(0.6, 0.62, 0.6, 0.04), mx((r() - 0.5) * 0.5, h + dh * 0.36, d * 0.3), wall); q.add('roof', G.cone(0.52, 0.42, 4), mx(0, h + dh * 0.36 + 0.5, d * 0.3, 0, PI / 4), rf); win(q, 0, h + dh * 0.36, d * 0.3 + 0.31, 0.2, r() < 0.6); } }
    const c = w > 1.8 ? 2 : 1, f = d / 2 + 0.02; for (let i = 0; i < c; i++) { const wx = c === 1 ? (o.door ? 0.3 : 0) : (i - 0.5) * w * 0.48; win(q, wx, h * 0.62, f, 0.24, r() < 0.55); for (const s of [-1, 1]) q.add('matte', B1(0.13, 0.42, 0.06, 0.03), mx(wx + s * 0.27, h * 0.62, f + 0.02), o.shut || ['#5f87a8', '#7d9b7a', '#a9756a'][Math.floor(r() * 3)]); }
    if (o.front) win(q, 0, h + rh * 0.34, d / 2 + 0.02, 0.19, r() < 0.7);
    const sx = (r() < 0.5 ? -1 : 1) * w * 0.3; q.add('stone', B1(0.3, 0.9, 0.3, 0.04), mx(sx, h + rh * 0.72, -d * 0.12), wall); q.add('matte', G.cyl(0.08, 0.1, 0.2, 8), mx(sx, h + rh * 0.72 + 0.5, -d * 0.12), '#c77c55');
  });
}
const tower = (k, x, y, z, r, h, o = {}) => { k.add('stone', G.cyl(r, r * 1.12, h + 1, 20), mx(x, y + h / 2 - 0.5, z), o.wall || '#e6dacb', { ao: 0.2 }); k.add('stone', G.cyl(r * 1.18, r * 1.05, 0.34, 20), mx(x, y + h, z), '#eadcc2'); k.add('roof', G.cone(r * 1.36, o.rh ?? r * 2, 20), mx(x, y + h + 0.17 + (o.rh ?? r * 2) / 2, z), o.roof || ROOF[0]); k.add('metal', G.ball(0.11, 12, 8), mx(x, y + h + 0.25 + (o.rh ?? r * 2), z), '#ffd46a'); };
const tree = (k, x, y, z, s, c = '#6f9f58') => { k.add('matte', G.cyl(0.1 * s, 0.14 * s, 0.7 * s, 8), mx(x, y + 0.3 * s, z), '#8a6a50'); for (const [a, b, d, q] of [[0, 0.95, 0, 0.55], [0.36, 0.75, 0.1, 0.4], [-0.34, 0.78, 0.05, 0.42]]) k.add('matte', G.puff(q * s, 2, 0.12, x + a), mx(x + a * s, y + b * s, z + d * s), c, { ao: 0.35, top: '#a4c96c' }); };
const rock = (k, r, x, y, z, sx, sy, sz, c = '#8f8794', top = '#b9ab9d') => k.add('matte', G.puff(1, 2, 0.2, r() * 9), mx(x, y, z, 0, r() * 6, 0, sx, sy, sz), c, { top, ao: 0.3, j: 0.06 });

function island(k, hw) {
  const r = rng32(1912), W = hw + 2.4;
  // 岩石底座：兩座山頭（右邊高的是修道院，左邊矮的是燈塔）
  rock(k, r, 1.5, 0.2, -19, 13, 6.6, 8.5); rock(k, r, 6.5, 0, -16.5, 7, 4.6, 6); rock(k, r, -5, 0, -16.5, 7, 3.9, 6); rock(k, r, -W - 3.4, -0.2, -13.4, 3.4, 2.7, 3); rock(k, r, 2.6, 4.6, -19.6, 6.6, 3.4, 4.6, '#8f8794', '#a9b07c');
  for (const s of [-1, 1]) for (let i = 0; i < 7; i++) { const a = i / 6; rock(k, r, s * (W + 0.7 + a * 1.4 + r() * 0.8), -0.1, -4.9 - a * 6.5, 0.9 + r() * 0.7, 0.7 + a * 0.9 + r() * 0.4, 0.9 + r() * 0.6, i % 2 ? '#857d8c' : '#948b95'); }
  for (let i = 0; i < 12; i++) rock(k, r, (r() * 2 - 1) * 10, 1.6 + r() * 2.4, -11.8 - r() * 4, 1 + r() * 0.8, 0.9 + r() * 0.5, 0.8, '#948b95', '#9dae74');
  // 城牆：靠碼頭後面那一道，兩頭有圓塔，中間是城門和掛鐘的山牆
  const zw = ZW, wl = '#dcd0c2'; for (const s of [-1, 1]) { k.add('stone', B1(W - 1.5, 2.6, 0.8, 0.06), mx(s * (W / 2 + 0.75), 1.1, zw), wl, { ao: 0.15 }); k.add('stone', B1(W - 1.5, 0.2, 1.05, 0.05), mx(s * (W / 2 + 0.75), 2.45, zw), '#f3eadc'); const m = Math.floor((W - 2) / 0.95); for (let i = 0; i < m; i++) k.add('stone', B1(0.52, 0.42, 0.95, 0.05), mx(s * (2 + i * 0.95), 2.72, zw), '#eee3d4', { j: 0.05 }); tower(k, s * W, 0, zw + 0.2, 1.25, 3.5, { rh: 2.3, roof: s > 0 ? ROOF[1] : ROOF[2] }); for (const dy of [1.3, 2.4]) k.add('gloss', B1(0.16, 0.46, 0.1, 0.03), mx(s * W, dy, zw + 1.46), '#44587c'); }
  k.add('stone', B1(3.1, 3.3, 1.3, 0.08), mx(0, 1.3, zw), '#eee3d2', { ao: 0.12 }); k.add('stone', B1(3.4, 0.24, 1.55, 0.06), mx(0, 2.92, zw), '#f7eedf');
  { const s = new T.Shape(); s.moveTo(-0.72, 0); s.lineTo(0.72, 0); s.lineTo(0.72, 0.9); s.absarc(0, 0.9, 0.72, 0, PI); s.lineTo(-0.72, 0); const g = new T.ExtrudeGeometry(s, { depth: 0.2, bevelEnabled: false, curveSegments: 12 }); k.add('matte', g, mx(0, 0.42, zw + 0.5), '#4a3b44'); k.add('matte', new T.TorusGeometry(0.84, 0.14, 8, 18, PI), mx(0, 1.32, zw + 0.67), '#f3e8d2'); for (const q of [-1, 1]) k.add('matte', B1(0.26, 0.9, 0.26, 0.05), mx(q * 0.84, 0.87, zw + 0.67), '#f3e8d2'); for (let i = -2; i <= 2; i++) k.add('matte', B1(0.07, 1.6, 0.07, 0.03), mx(i * 0.27, 1.17, zw + 0.72), '#6b5548'); }
  { const y = 3.04; for (const q of [-1, 1]) k.add('stone', B1(0.5, 1.75, 0.7, 0.05), mx(q * 0.95, y + 0.8, zw), '#eee3d2'); k.add('stone', new T.TorusGeometry(0.72, 0.25, 8, 18, PI), mx(0, y + 1.4, zw, 0, 0, 0, 1.3, 1.2, 1.3), '#eadcc2'); k.add('stone', gable(2.7, 1.0, 0.7), mx(0, y + 2.05, zw), '#eee3d2'); for (const q of [-1, 1]) k.add('roof', B1(1.75, 0.14, 1.0, 0.05), mx(q * 0.72, y + 2.62, zw, 0, 0, -q * 0.64), ROOF[2]); k.add('matte', B1(1.6, 0.12, 0.14, 0.04), mx(0, y + 1.55, zw), '#6b5548'); }
  // 房子：三層往上疊
  const row = (y, z, L) => { for (const [x, w, h, d, o] of L) house(k, r, x, y + (r() - 0.5) * 0.25, z, w, h, d, o); };
  row(1.9, -11.4, [[-8.7, 1.9, 1.5, 1.7, { front: 1 }], [-6.7, 2.1, 1.9, 1.7], [-4.7, 1.7, 1.6, 1.7, { front: 1 }], [-2.8, 1.8, 1.9, 1.6], [2.9, 1.8, 1.7, 1.7, { front: 1 }], [4.9, 2.2, 1.9, 1.7], [6.9, 1.7, 2.1, 1.7, { front: 1 }], [8.8, 1.9, 1.5, 1.7]]);
  row(3.9, -13.5, [[-6.6, 1.8, 1.5, 1.6, { front: 1 }], [-4.4, 2.2, 1.7, 1.6], [-2.2, 1.7, 1.9, 1.6, { front: 1 }], [0, 2.1, 1.5, 1.6], [2.2, 1.7, 1.9, 1.6, { front: 1 }], [4.4, 2.1, 1.6, 1.6], [6.6, 1.8, 1.8, 1.6, { front: 1 }]]);
  row(5.6, -15.5, [[-4.2, 1.9, 1.5, 1.6], [-2.1, 1.6, 1.7, 1.6, { front: 1 }], [6.4, 1.9, 1.4, 1.6]]);
  for (const [x, y, z, s] of [[-7.8, 2.6, -12.2, 1.1], [0.9, 2.4, -11.4, 1.1], [-0.8, 2.3, -11.2, 0.9], [8.0, 4.0, -13.6, 1.2], [-8.2, 3.6, -14, 1.3], [-6, 5.2, -15.6, 1.3], [-0.6, 5.9, -15.6, 1.0], [8.6, 4.6, -15.2, 1.4]]) tree(k, x, y, z, s);
  // 修道院：圍牆平台、中殿、扶壁、方塔和尖塔
  k.at(mx(2.6, 7.2, -18.4), q => {
    const a = '#f3e8d8', b = '#fff5e6'; q.add('stone', B1(9.2, 3.2, 5.2, 0.12), mx(0, -1.4, 0), '#ddcfbe', { ao: 0.25 }); q.add('stone', B1(9.5, 0.25, 5.5, 0.06), mx(0, 0.22, 0), b); for (let i = 0; i < 6; i++) { q.add('stone', B1(0.5, 2.8, 0.7, 0.08), mx(-4 + i * 1.6, -1.5, 2.75), a); }
    q.add('stone', B1(5.6, 2.9, 2.6, 0.08), mx(-1.3, 1.6, 0), a, { ao: 0.12 }); q.add('stone', gable(2.5, 1.75, 5.4), mx(-1.3, 3.05, 0, 0, PI / 2), a); for (const s of [-1, 1]) q.add('roof', B1(5.9, 0.15, 2.35, 0.05), mx(-1.3, 3.05 + 0.92, s * 0.68, s * 0.955), ROOF[0]);
    for (let i = 0; i < 4; i++) { const x = -3.5 + i * 1.42; q.add('stone', B1(0.3, 2.4, 0.6, 0.06), mx(x, 1.3, 1.5), b); q.add('stone', G.cone(0.26, 0.6, 4), mx(x, 2.8, 1.5, 0, PI / 4), b); if (i < 3) win(q, x + 0.71, 1.75, 1.32, 0.62, i !== 1, b); }
    q.add('stone', B1(6.6, 1.3, 1.4, 0.06), mx(-1.2, 0.8, 1.9), '#dfcfb0'); q.add('roof', B1(6.8, 0.12, 1.6, 0.04), mx(-1.2, 1.52, 1.95, 0.24), ROOF[1]);
    q.add('stone', B1(2.1, 5.6, 2.1, 0.08), mx(2.5, 2.9, 0), b, { ao: 0.1 }); q.add('stone', B1(2.4, 0.24, 2.4, 0.05), mx(2.5, 5.75, 0), '#fff4de'); for (const s of [-1, 1]) { win(q, 2.5 + s * 0.45, 4.6, 1.07, 0.42, 1, a); for (const t of [-1, 1]) { q.add('stone', B1(0.34, 0.9, 0.34, 0.05), mx(2.5 + s * 0.98, 6.2, t * 0.98), b); q.add('roof', G.cone(0.28, 0.7, 4), mx(2.5 + s * 0.98, 7, t * 0.98, 0, PI / 4), ROOF[2]); } } win(q, 2.5, 2.6, 1.07, 0.5, 0, a);
    q.add('roof', G.cone(1.25, 4.4, 8), mx(2.5, 8.05, 0, 0, PI / 8), ROOF[0]); q.add('metal', G.cyl(0.05, 0.05, 0.9, 8), mx(2.5, 10.6, 0), '#ffd46a'); q.add('metal', G.ball(0.17, 14, 10), mx(2.5, 10.35, 0), '#ffd46a'); q.add('metal', G.cap(0.13, 0.34, 6, 12), mx(2.58, 11.12, 0, 0, 0, PI / 2 - 0.25), '#ffd46a'); q.add('metal', B1(0.7, 0.08, 0.22, 0.03), mx(2.5, 11.22, 0, 0, 0, 0.3), '#ffd46a'); /* 塔頂：展翅的金色海鷗 */
    tower(q, -4.5, 0.2, 1.3, 0.72, 2.7, { rh: 1.7, wall: a, roof: ROOF[2] }); tree(q, 4.3, 0.3, 1.6, 1.0); tree(q, -5.6, -0.4, 2.0, 1.1);
  });
  // 燈塔：左邊的小山頭，一座石橋連過去
  k.at(mx(-W - 3.6, 2.1, -13.6), q => { q.add('stone', G.cyl(0.72, 1.05, 4.6, 24), mx(0, 2, 0), '#f7efe0', { ao: 0.12 }); for (const y of [1.2, 2.9]) q.add('gloss', G.cyl(0.86 - y * 0.035, 0.9 - y * 0.035, 0.5, 24), mx(0, y, 0), '#6d7f97'); q.add('stone', G.cyl(1.05, 0.9, 0.2, 24), mx(0, 4.4, 0), '#e9dabd'); q.add('glow', G.cyl(0.46, 0.46, 0.78, 16), mx(0, 4.9, 0), C2.set('#ffd68a').multiplyScalar(1.7).clone()); for (let i = 0; i < 6; i++) q.add('matte', G.cyl(0.045, 0.045, 0.85, 6), mx(Math.cos(i * 1.047) * 0.56, 4.9, Math.sin(i * 1.047) * 0.56), '#3b4a5c'); q.add('roof', G.cone(0.8, 0.8, 20), mx(0, 5.7, 0), ROOF[2]); q.add('metal', G.ball(0.12, 10, 8), mx(0, 6.15, 0), '#ffd46a'); q.add('stone', B1(1.5, 1, 1.2, 0.05), mx(1.3, 0.2, 0.5), '#eadbbd'); q.add('roof', G.cone(1.15, 0.7, 4), mx(1.3, 1.02, 0.5, 0, PI / 4), ROOF[1]); win(q, 1.3, 0.3, 1.12, 0.26, 1); });
  // 掛在城牆上的小旗串（藍、白、紅）
  const F = ['#3f63a8', '#fff8ea', '#d95347']; let q = 0; for (const s of [-1, 1]) { const x0 = s * 1.7, x1 = s * (W - 1.2), m = 11; for (let i = 0; i < m; i++) { const u = (i + 0.5) / m, x = lerp(x0, x1, u), y = 2.55 + 0.9 * (1 - u) * 0.2 - Math.sin(u * PI) * 0.45, t = new T.Shape(); t.moveTo(-0.2, 0); t.lineTo(0.2, 0); t.lineTo(0, -0.42); t.lineTo(-0.2, 0); k.add('cloth', new T.ShapeGeometry(t), mx(x, y, zw + 0.62), F[q++ % 3]); } const c = new T.CatmullRomCurve3([0, 0.25, 0.5, 0.75, 1].map(u => new T.Vector3(lerp(x0, x1, u), 2.57 + 0.18 * (1 - u) - Math.sin(u * PI) * 0.45, zw + 0.6))); k.add('matte', new T.TubeGeometry(c, 18, 0.022, 5), null, '#fff3dc'); }
}

// ───────── 碼頭 ─────────
function quay(k, hw) {
  const r = rng32(77), W = hw + 2.4, P = [[ZW, QUAY], [EDGE, QUAY]]; for (let i = 1; i <= 7; i++) { const z = lerp(EDGE, FOOT, i / 7); P.push([z, groundY(z)]); } P.push([FOOT + 0.05, -0.2]);
  const p = [], id = []; for (const [z, y] of P) p.push(-W, y, z, W, y, z); for (let i = 0; i < P.length - 1; i++) { const a = i * 2; id.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setIndex(id); g.computeVertexNormals(); k.add('pave', g, null, '#b9bec9');
  for (const s of [-1, 1]) k.add('stone', B1(0.7, 1, 5.7, 0.1), mx(s * (W + 0.1), 0.12, -6.4), '#cfc7bd');
  const m = Math.round((W * 2) / 1.05); for (let i = 0; i < m; i++) k.add('curb', B1((W * 2) / m - 0.05, 0.22, 0.46, 0.07), mx(-W + (i + 0.5) * ((W * 2) / m), QUAY - 0.05, EDGE - 0.02), '#fffaf0', { j: 0.02 }); // 碼頭邊緣的白石條（會發金光）
  // 繫船柱
  for (const x of [-W + 0.9, -W / 2, W / 2, W - 0.9]) { k.add('gloss', G.lathe([[0.001, 0], [0.24, 0], [0.24, 0.08], [0.15, 0.16], [0.14, 0.42], [0.25, 0.5], [0.25, 0.6], [0.16, 0.68], [0.001, 0.7]], 18), mx(x, QUAY, -6.75), '#3b4a5c'); k.add('matte', G.tor(0.19, 0.05, 7, 18), mx(x, QUAY + 0.24, -6.75, PI / 2), '#e8d3a0'); }
  // 路燈
  for (const s of [-1, 1]) { const x = s * (hw * 0.62); k.add('gloss', G.cyl(0.05, 0.09, 2.3, 10), mx(x, QUAY + 1.15, -7.65), '#3b4a5c'); k.add('gloss', G.cyl(0.17, 0.12, 0.08, 6), mx(x, QUAY + 2.32, -7.65), '#3b4a5c'); k.add('glow', G.cyl(0.17, 0.12, 0.34, 6), mx(x, QUAY + 2.53, -7.65), C2.set('#ffd08a').multiplyScalar(1.6).clone()); k.add('gloss', G.cone(0.25, 0.2, 6), mx(x, QUAY + 2.8, -7.65), '#3b4a5c'); }
  // 捕蝦籠、木桶、木箱、繩圈
  const pot = (x, z, ry, y = QUAY) => k.at(mx(x, y, z, 0, ry), q => { for (let i = 0; i < 5; i++) q.add('matte', new T.TorusGeometry(0.34, 0.035, 6, 14, PI), mx(-0.44 + i * 0.22, 0.06, 0, 0, PI / 2), '#b98a55'); for (let i = 0; i < 7; i++) { const a = (i / 6) * PI; q.add('matte', B1(0.98, 0.035, 0.05, 0.015), mx(0, 0.06 + Math.sin(a) * 0.34, Math.cos(a) * 0.34, a), '#d3a76c'); } q.add('matte', B1(1, 0.07, 0.74, 0.03), mx(0, 0.04, 0), '#a87846'); });
  const barrel = (x, z, c = '#b87d48') => { k.add('matte', G.lathe([[0.001, 0], [0.27, 0], [0.34, 0.32], [0.34, 0.42], [0.27, 0.74], [0.001, 0.74]], 18), mx(x, QUAY, z), c, { ao: 0.2 }); for (const y of [0.16, 0.58]) k.add('gloss', G.tor(0.315, 0.03, 6, 20), mx(x, QUAY + y, z, PI / 2), '#5b6780'); };
  pot(-hw * 0.86, -7.25, 0.3); pot(-hw * 0.86 - 1.1, -7.4, -0.2); pot(-hw * 0.86 - 0.5, -7.35, 0.1, QUAY + 0.4); pot(hw * 0.4, -7.6, 0.15); barrel(hw * 0.86, -7.3); barrel(hw * 0.86 + 0.75, -7.45, '#a86f42'); barrel(-hw * 0.36, -7.6);
  const crate = (x, z, ry) => k.at(mx(x, QUAY, z, 0, ry), q => { q.add('matte', B1(0.86, 0.46, 0.6, 0.05), mx(0, 0.24, 0), '#d9ad72', { ao: 0.2 }); for (const y of [0.12, 0.36]) q.add('matte', B1(0.92, 0.1, 0.66, 0.03), mx(0, y, 0), '#c08f55'); for (let i = 0; i < 7; i++) q.add('gloss', G.ball(0.12, 10, 8), mx(-0.3 + (i % 4) * 0.2, 0.5, -0.12 + (i > 3 ? 0.24 : 0), 0, i, 0, 1.3, 0.6, 0.8), i % 2 ? '#3f4f74' : '#50628a'); }); /* 一箱淡菜 */ crate(hw * 0.86 - 1.1, -7.25, -0.2); crate(hw * 0.22, -7.65, 0.2);
  for (const [x, z] of [[-hw * 0.2, -7.55], [hw * 0.7, -7.2]]) for (let i = 0; i < 3; i++) k.add('matte', G.tor(0.3 - i * 0.05, 0.065, 7, 20), mx(x, QUAY + 0.07 + i * 0.1, z, PI / 2), i % 2 ? '#e8d3a0' : '#dcc288');
  // 手推蝦網（haveneau）靠在城牆上
  for (const [x, a] of [[-hw * 0.52, 0.16], [-hw * 0.52 - 0.7, -0.1]]) k.at(mx(x, QUAY, ZW + 0.75, -0.16, 0, a), q => { q.add('matte', G.cyl(0.04, 0.045, 2.5, 8), mx(0, 1.25, 0), '#c98f56'); q.add('matte', G.cyl(0.04, 0.04, 1.3, 8), mx(0, 2.35, 0, 0, 0, PI / 2), '#a87846'); q.add('cloth', G.puff(0.42, 2, 0.1, 3), mx(0, 2.0, 0.02, 0, 0, 0, 1.35, 0.85, 0.25), '#e9e2cf'); });
  // 救生圈（奶油色配橘）掛在木架上
  { const x = hw * 0.52, z = -7.6; k.add('matte', G.cyl(0.07, 0.08, 1.5, 10), mx(x, QUAY + 0.75, z), '#f7efe0'); k.add('matte', B1(0.95, 0.12, 0.12, 0.04), mx(x, QUAY + 1.45, z), '#f7efe0'); for (let i = 0; i < 8; i++) k.add('gloss', new T.TorusGeometry(0.34, 0.115, 10, 8, PI / 4 + 0.01), mx(x, QUAY + 1.0, z + 0.14, 0, 0, (i * PI) / 4), i % 2 ? '#f08a3c' : '#fff8ea'); }
}

// 木樁（養淡菜的 bouchots）：排在沙灘兩側，當場地的邊界
function posts(k, hw) {
  const r = rng32(5); for (const s of [-1, 1]) { let px = 0, py = 0, pz = 0; for (let i = 0; i < 9; i++) { const x = s * (hw + 0.42 + (r() - 0.5) * 0.12), z = -2.5 + i * 1.12, h = 0.78 + r() * 0.2; k.add('matte', G.cyl(0.12, 0.15, h, 10), mx(x, h / 2, z, (r() - 0.5) * 0.12, 0, (r() - 0.5) * 0.12), '#7a5b48', { top: '#b08a68' }); for (let j = 0; j < 9; j++) { const a = r() * TAU, y = 0.08 + r() * 0.42; k.add('gloss', G.ball(0.075, 7, 6), mx(x + Math.cos(a) * 0.14, y, z + Math.sin(a) * 0.14, r(), r() * 6, r(), 0.8, 1.4, 0.8), j % 3 ? '#39486e' : '#55608a'); } if (i) { const c = new T.CatmullRomCurve3([new T.Vector3(px, py, pz), new T.Vector3((px + x) / 2, (py + h) / 2 - 0.26, (pz + z) / 2), new T.Vector3(x, h - 0.1, z)]); k.add('matte', new T.TubeGeometry(c, 8, 0.03, 5), null, '#e8d3a0'); } px = x; py = h - 0.1; pz = z; } }
  // 場外的礁石和海藻
  for (const [x, z, s] of [[-hw - 3.2, 4.4, 0.85], [-hw - 4.4, 5.3, 0.6], [hw + 3.4, 5.0, 0.9], [hw + 2.5, 3.9, 0.5], [hw + 5, -0.6, 1.1], [-hw - 5.6, -1.4, 1.1], [-hw - 8, 3, 1.3], [hw + 8.2, 2.4, 1.4], [hw + 9.4, 3.8, 0.8]]) { rock(k, r, x, 0, z, s * 1.25, s * 0.62, s, '#7f7988', '#9d9490'); rock(k, r, x + s * 0.2, s * 0.34, z - s * 0.1, s * 0.8, s * 0.36, s * 0.7, '#5f7f4c', '#8aa85a'); }
}

// ───────── 會動的小船 ─────────
function boatGeo(k, c, trim, sail) { // 船頭朝 +X
  const S = 14, N = 8, p = [], id = [], hull = (u, v) => { const w = 0.62 * Math.sqrt(Math.max(0, 1 - Math.abs(u) ** 2.6)) * (u > 0 ? 1 - 0.25 * u : 1), a = (v - 0.5) * PI, k0 = Math.abs(Math.sin(a)) ** 0.7 * Math.sign(Math.sin(a)); return [u * 1.55 + (Math.cos(a) < 0.5 ? u * 0.1 : 0), 0.62 - Math.cos(a) * 0.62 + (u > 0 ? u * u * 0.26 : u * u * 0.1) * (1 - Math.cos(a) * 0.6), k0 * w]; };
  for (let i = 0; i <= S; i++) for (let j = 0; j <= N; j++) p.push(...hull((i / S) * 2 - 1, j / N)); for (let i = 0; i < S; i++) for (let j = 0; j < N; j++) { const a = i * (N + 1) + j, b = a + N + 1; id.push(a, a + 1, b, a + 1, b + 1, b); id.push(a, b, a + 1, a + 1, b, b + 1); } const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setIndex(id); const ng = g.toNonIndexed(); ng.computeVertexNormals(); k.add('gloss', ng, null, c);
  for (const s of [0, 1]) { const pts = []; for (let i = 0; i <= S; i++) { const q = hull((i / S) * 2 - 1, s); pts.push(new T.Vector3(q[0], q[1] + 0.02, q[2])); } k.add('gloss', new T.TubeGeometry(new T.CatmullRomCurve3(pts), 24, 0.065, 7), null, trim); }
  k.add('matte', G.box(2.2, 0.06, 0.86, 0.03), mx(-0.05, 0.34, 0), '#c98f56'); for (const x of [-0.75, 0.15]) k.add('matte', G.box(0.26, 0.08, 1.12, 0.03), mx(x, 0.56, 0), '#e6c08a');
  k.add('matte', G.cyl(0.045, 0.06, 2.4, 9), mx(0.45, 1.5, 0), '#b98a55'); k.add('matte', G.cap(0.13, 1.5, 6, 12), mx(-0.2, 1.02, 0, 0, 0, PI / 2 + 0.06), sail); k.add('matte', G.cyl(0.035, 0.035, 2, 8), mx(-0.25, 0.86, 0, 0, 0, PI / 2 + 0.06), '#b98a55'); k.add('cloth', G.box(0.42, 0.26, 0.02, 0.01), mx(0.68, 2.52, 0), sail);
}

// ───────── 海鷗 ─────────
const gullMat = () => once('gull', () => toy({ key: 'mr-gull', roughness: 0.6, vsHead: 'attribute float aW; attribute vec2 iF;', vs: '{ float w = abs(aW); float fl = sin(uTime * 13. + iF.y) * .55 * iF.x; if (w > 0.) { float x = w * mix(.34, 1., iF.x); transformed.x = sign(aW) * (.12 + x * cos(fl)); transformed.y = position.y + x * sin(fl) * 1.1 - (1. - iF.x) * w * .18; } }' }));
function gullGeo() {
  const L = [], add = (g, m, c, w = 0) => { g = g.index ? g.toNonIndexed() : g.clone(); g.deleteAttribute('uv'); g.applyMatrix4(m); const n = g.attributes.position.count, a = new Float32Array(n * 3), b = new Float32Array(n); C1.set(c); C2.set('#4a5568'); for (let i = 0; i < n; i++) { const x = g.attributes.position.getX(i), tip = w ? smooth(0.55, 0.66, Math.abs(x)) : 0; a[i * 3] = lerp(C1.r, C2.r, tip); a[i * 3 + 1] = lerp(C1.g, C2.g, tip); a[i * 3 + 2] = lerp(C1.b, C2.b, tip); b[i] = w ? w * Math.max(0.001, Math.abs(x)) : 0; } g.setAttribute('color', new T.BufferAttribute(a, 3)); g.setAttribute('aW', new T.BufferAttribute(b, 1)); L.push(g); };
  add(G.ball(0.2, 14, 10), mx(0, 0.2, 0, 0.15, 0, 0, 0.9, 0.85, 1.5), '#fffaf0'); add(G.ball(0.14, 14, 10), mx(0, 0.4, 0.26), '#fffaf0'); add(G.cone(0.05, 0.17, 8), mx(0, 0.38, 0.45, PI / 2), '#ffb02e'); for (const s of [-1, 1]) { add(G.ball(0.026, 8, 6), mx(s * 0.085, 0.44, 0.36), '#1b2440'); add(G.box(0.02, 0.12, 0.02, 0.005), mx(s * 0.06, 0.02, 0.02), '#ff9838'); { const wg = new T.BoxGeometry(0.76, 0.045, 0.3, 6, 1, 2), q = wg.attributes.position; for (let i = 0; i < q.count; i++) { const u = (q.getX(i) * s) / 0.76 + 0.5; q.setZ(i, q.getZ(i) * (1.15 - 0.85 * u * u) + (0.1 * Math.sin(Math.min(1, u * 1.6) * PI * 0.5) - 0.24 * u * u)); } add(wg, mx(s * 0.38, 0.28, 0), '#f3f5f9', s); } } add(G.box(0.2, 0.04, 0.24, 0.02), mx(0, 0.24, -0.36, 0.1), '#e8ecf2');
  const g = T.mergeGeometries(L, false); return g;
}
export class Gulls {
  constructor(hw, n = 12) { this.n = n; const g = gullGeo(); this.f = new T.InstancedBufferAttribute(new Float32Array(n * 2), 2).setUsage(T.DynamicDrawUsage); g.setAttribute('iF', this.f); this.g = this.im = new T.InstancedMesh(g, gullMat(), n); this.im.frustumCulled = false; this.im.castShadow = true; const r = rng32(31); this.k = 0;
    this.a = Array.from({ length: n }, (_, i) => { const s = i % 2 ? 1 : -1, post = i < 6; return { x0: post ? s * (hw + 0.42) : s * (hw + 4 + r() * 4), z0: post ? -2.5 + (1 + Math.floor(i / 2) * 3) * 1.12 : 3 + r() * 4, y0: post ? 0.92 : 1.1 + r() * 0.8, x1: (i / (n - 1) * 2 - 1) * (hw + 0.6), z1: ZW, y1: 2.95, d: r() * 0.35, h: 1.8 + r() * 1.6, ph: r() * 6, post, u: 1 }; }); }
  // go：0＝在沙灘（木樁上、海面上）、1＝飛回島上的城牆
  update(dt, t, go) { this.a.forEach((q, i) => { const to = go ? 1 : 0; q.u = clamp(q.u + Math.sign(to - q.u) * dt / (go ? 2.1 : 3.2) * (Math.abs(to - q.u) > 0.001 ? 1 : 0), 0, 1); const u = clamp((q.u - q.d * 0.6) / (1 - q.d * 0.6), 0, 1), e = u * u * (3 - 2 * u), fly = Math.min(1, 4 * u * (1 - u) * 2.5), sea = !q.post && u < 0.5; let x = lerp(q.x0, q.x1, e), z = lerp(q.z0, q.z1, e), y = lerp(q.y0, q.y1, e) + Math.sin(PI * u) * q.h; if (sea) { const k = 1 - u * 2; x += Math.cos(t * 0.6 + q.ph) * 2.2 * k; z += Math.sin(t * 0.6 + q.ph) * 1.2 * k; y += Math.sin(t * 1.1 + q.ph) * 0.3 * k; } const dx = x - (q.px ?? x), dz = z - (q.pz ?? z); if (dx * dx + dz * dz > 1e-6) q.yaw = Math.atan2(dx, dz); else q.yaw = damp(q.yaw ?? 0, Math.sin(t * 0.3 + q.ph) * 0.8, 2, dt); q.px = x; q.pz = z; const f = Math.max(fly, sea ? 1 : 0); this.f.setXY(i, f, q.ph); put(this.im, i, x, y + (f < 0.1 ? Math.max(0, Math.sin(t * 5 + q.ph * 3)) * 0.02 : 0), z, f * 0.05, q.yaw, 0, 1.12); }); this.im.instanceMatrix.needsUpdate = true; this.f.needsUpdate = true; }
  dispose() { this.im.geometry.dispose(); this.im.dispose(); }
}

// ───────── 整個海灣 ─────────
export class Bay {
  constructor(hw = 9) {
    this.hw = hw; this.g = new T.Group(); this.own = []; U.uHW.value = hw; const M = mats(), own = m => { this.own.push(m); return m; };
    const sand = own(new T.Mesh(new T.PlaneGeometry(260, 220).rotateX(-PI / 2), sandMat())); sand.receiveShadow = true; sand.position.z = -8; this.g.add(sand);
    const w = (this.water = own(new T.Mesh(waterGeo(), waterMat()))); w.receiveShadow = true; w.frustumCulled = false; w.renderOrder = -1; this.g.add(w);
    const k = new Kit(9), S = new T.Group(); island(k, hw); quay(k, hw); posts(k, hw); k.build(M, { parent: S }); for (const m of S.children) { own(m); if (m.name === 'glow') m.castShadow = m.receiveShadow = false; } this.g.add(S);
    // 掛鐘（預告時大力搖）
    { const b = new Kit(1); b.add('metal', G.lathe([[0.001, 0], [0.12, -0.02], [0.24, -0.12], [0.3, -0.5], [0.44, -0.74], [0.47, -0.84], [0.4, -0.86], [0.001, -0.7]], 26), null, '#e9b04a'); b.add('metal', G.ball(0.12, 12, 9), mx(0, -0.86, 0), '#b9833a'); b.add('metal', G.tor(0.445, 0.035, 8, 30), mx(0, -0.72, 0, PI / 2), '#ffd98a'); this.bell = new T.Group(); b.build(M, { parent: this.bell }); this.bell.children.forEach(own); this.bell.position.set(0, 4.55, ZW); this.g.add(this.bell); }
    this.boats = [['#3d5a86', '#fff3dc', '#e0a45c', -hw - 3.3, 1.0, 0.55, 0.16], ['#5b7f63', '#fff3dc', '#d8cdb4', hw + 3.6, 1.7, 2.65, -0.17]].map(([c, tr, sl, x, z, ry, roll]) => { const b = new Kit(2); boatGeo(b, c, tr, sl); const g = new T.Group(); b.build(M, { parent: g }); g.children.forEach(own); g.position.set(x, 0, z); g.rotation.y = ry; g.scale.setScalar(1.15); g.userData = { x, z, ry, roll, f: 0 }; this.g.add(g); return g; });
    this.gulls = new Gulls(hw); this.g.add(this.gulls.g); this.mud = new Mud(); this.g.add(this.mud.g); this.horse = new Horse(); this.g.add(this.horse.g); this.edge = new Edge(); this.g.add(this.edge.g); this.foam = new Foam(hw); this.g.add(this.foam.g); this.r = 0; this.w = 0; this.safe = 0; this.dry = 0; this.sw = 0; this.hT = 0;
  }
  // s：{ line 水線, ph 階段, pt 這個階段過了幾秒, T 乾潮多長, gold, mud: [{ id, x, z, r }], carry 有人桶裡有東西 }
  update(dt, t, s) {
    const rise = s.ph === 'rise', warn = s.ph === 'warn'; this.r = damp(this.r, rise ? (s.gold ? 1.15 : 1) : 0, rise ? 5 : 3, dt); this.w = damp(this.w, warn ? 1 : rise ? 0.35 : 0, 8, dt); if (s.ph === 'low' || warn) this.dry = Math.min(1, this.dry + dt / 8.5); else if (s.ph === 'high') this.dry = 0; U.uL.value = s.line; U.uR.value = this.r; U.uW.value = this.w; U.uDry.value = this.dry; U.uHW.value = this.hw; U.uGold.value = s.gold ? 1 : 0;
    this.safe = damp(this.safe, warn || rise ? 1 : s.carry ? 0.5 : 0, 4, dt); U.uSafe.value = this.safe * (0.78 + 0.22 * Math.sin(t * 2.6));
    this.sw = damp(this.sw, warn || rise ? 1 : 0, warn || rise ? 6 : 1.2, dt); this.bell.rotation.z = Math.sin(t * 5.4) * 0.72 * this.sw; this.bell.position.x = 0;
    for (const b of this.boats) { const q = b.userData, wet = smooth(-0.6, 1.1, q.z - s.line); q.f = damp(q.f, wet, 3, dt); b.position.y = lerp(-0.1, 0.02 + Math.sin(t * 1.3 + q.x) * 0.06, q.f); b.rotation.set(Math.sin(t * 1.1 + q.z) * 0.05 * q.f, q.ry + Math.sin(t * 0.5 + q.x) * 0.06 * q.f, q.roll * 0, 'YXZ'); b.rotation.x += q.roll * (1 - q.f); }
    this.gulls.update(dt, t, warn || rise || s.ph === 'high'); this.mud.update(dt, t, s.mud || [], s.line); this.foam.update(dt, t, s.line, this.r); this.edge.update(dt, t, warn ? 1 : rise ? 0.55 * sat(1.4 - s.pt) : 0); if (rise && this.was !== 'rise') this.horse.go(this.hw, ++this.hT); this.was = s.ph; this.horse.update(dt, t, s.line, rise);
  }
  dispose() { for (const m of this.own) m.geometry.dispose(); this.gulls.dispose(); this.mud.dispose(); this.foam.dispose(); this.horse.dispose(); this.edge.dispose(); U.uR.value = U.uW.value = U.uSafe.value = 0; this.g.parent?.remove(this.g); }
}

// ───────── 浪頭：漲潮時沿著水線翻滾的一整排白泡泡（軟膠感的浪花） ─────────
const shoreJs = (x, t, line, hw) => { const a = Math.abs(x), hi = smooth(0, 1, (-0.5 - line) / 3.1); return line + 0.15 * Math.sin(x * 0.55 + t * 0.7) + 0.09 * Math.sin(x * 1.27 - t * 1.1) - hi * 34 * smooth(hw + 3.4, hw + 13, a) - (1 - hi) * 1.2 * smooth(hw + 4, hw + 16, a); };
export class Foam {
  constructor(hw, n = 120) { this.n = n; this.hw = hw; const r = rng32(12), W = hw + 9; this.a = Array.from({ length: n }, (_, i) => ({ x: -W + ((i + r() * 0.8) / n) * W * 2, s: 0.2 + r() * 0.26, d: 0.18 + r() * 0.75, p: r() * TAU, w: 4 + r() * 4 })); this.g = this.im = new T.InstancedMesh(new T.IcosahedronGeometry(1, 2), once('foam', () => toy({ key: 'mr-foam', vertexColors: false, color: '#ffffff', roughness: 0.7, rim: 1.3, fsN: 'totalEmissiveRadiance += vec3(.30, .34, .36);' })), n); this.im.frustumCulled = false; this.im.receiveShadow = true; }
  update(dt, t, line, k) { this.im.visible = k > 0.03; if (!this.im.visible) return; this.a.forEach((q, i) => { const e = Math.min(1, k * 1.2) * (0.72 + 0.28 * Math.sin(t * q.w + q.p)), z = shoreJs(q.x, t, line, this.hw) + q.d, h = 0.95 * Math.exp(-(((q.d - 0.85) / 0.62) ** 2)) * k * 0.62; put(this.im, i, q.x, 0.04 + h + 0.08 * Math.sin(t * q.w * 0.8 + q.p * 2), z, 0, 0, 0, q.s * e, q.s * e * 0.86, q.s * e); }); this.im.instanceMatrix.needsUpdate = true; }
  dispose() { this.im.geometry.dispose(); this.im.dispose(); }
}

// ───────── 流沙：深色的濕沙，慢慢往中間轉，冒泡 ─────────
export class Mud {
  constructor(max = 5) {
    this.max = max; this.g = new T.Group(); this.at = new Map(); const geo = new T.CircleGeometry(1.25, 40).rotateX(-PI / 2); this.ik = new T.InstancedBufferAttribute(new Float32Array(max * 2), 2).setUsage(T.DynamicDrawUsage); geo.setAttribute('iK', this.ik);
    this.im = new T.InstancedMesh(geo, once('mud', () => toy({ key: 'mr-mud', world: true, vertexColors: false, roughness: 0.3, rim: 0.5, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, vsHead: 'attribute vec2 iK; varying vec2 vK; varying vec2 vQ;', vs: 'vK = iK; vQ = position.xz;', fsHead: 'varying vec2 vK; varying vec2 vQ; float gM;',
      fs: `{ vec2 q = vQ; float r = length(q), a = atan(q.y, q.x) + vK.y, w = r + .07 * sin(a * 3. + vK.y) + .05 * sin(a * 5. - vK.y * 2.); float sp = sin(a * 2. - log(r + .15) * 4.2 - uTime * .9 + vn(q * 2.) * 1.5), rg = sin(r * 13. + uTime * 1.1); vec3 c = mix(${lin('#6b4e3b')}, ${lin('#8a6749')}, .5 + .5 * sp); c = mix(c, ${lin('#4d382f')}, smoothstep(.62, .05, r) * .75); c *= 1. + .05 * rg; c = mix(c, ${lin('#a88560')}, smoothstep(.84, .98, w) * .7); diffuseColor.rgb = c; diffuseColor.a = smoothstep(1.06, .93, w) * vK.x * .95; gM = sp * .5 + rg * .3; }`, fsN: 'normal = normalize(normal + normalize((viewMatrix * vec4(1., 0., .6, 0.)).xyz) * gM * .12);' })), max);
    this.im.receiveShadow = true; this.im.frustumCulled = false; this.im.renderOrder = -2; this.bb = new T.InstancedMesh(new T.SphereGeometry(1, 14, 10, 0, TAU, 0, PI / 2), once('mudb', () => toy({ key: 'mr-mb', vertexColors: false, color: '#a98765', roughness: 0.18, rim: 1.4 })), max * 4); this.bb.frustumCulled = false; this.g.add(this.im, this.bb);
  }
  update(dt, t, list, line) { let n = 0, b = 0; for (const m of list.slice(0, this.max)) { const k = sat((line - m.z - 0.6) * 0.9); put(this.im, n, m.x, 0.012, m.z, 0, 0, 0, m.r); this.ik.setXY(n++, k, m.id % 6.28); for (let i = 0; i < 4; i++) { const T0 = 1.5 + ((m.id * 7 + i * 3) % 5) * 0.22, c = t / T0 + i * 0.37 + m.id * 0.13, f = c - Math.floor(c), a = Math.floor(c) * 2.4 + i * 1.9, R = m.r * (0.15 + 0.5 * ((Math.floor(c) * 0.618 + i * 0.3) % 1)), s = f < 0.82 ? 0.15 * Math.sin((f / 0.82) * PI * 0.5) : 0; put(this.bb, b++, m.x + Math.cos(a) * R, 0.01, m.z + Math.sin(a) * R, 0, 0, 0, Math.max(1e-4, s * k * (1 - i * 0.12))); } } this.im.count = n; this.bb.count = b; this.im.visible = this.bb.visible = n > 0; this.im.instanceMatrix.needsUpdate = this.bb.instanceMatrix.needsUpdate = this.ik.needsUpdate = true; }
  dispose() { for (const m of [this.im, this.bb]) { m.geometry.dispose(); m.dispose(); } }
}

// ───────── 彩蛋：浪頭裡一閃而過的白色小馬（à la vitesse d'un cheval au galop） ─────────
const horseTex = () => once('horse', () => {
  const c = document.createElement('canvas'); c.width = 512; c.height = 320; const x = c.getContext('2d'); x.fillStyle = x.strokeStyle = '#fff'; x.lineCap = x.lineJoin = 'round';
  const el = (a, b, rx, ry, r = 0) => { x.beginPath(); x.ellipse(a, b, rx, ry, r, 0, TAU); x.fill(); }, ln = (w, ...p) => { x.lineWidth = w; x.beginPath(); x.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 4) x.quadraticCurveTo(p[i], p[i + 1], p[i + 2], p[i + 3]); x.stroke(); };
  x.shadowColor = '#fff'; x.shadowBlur = 10; el(235, 178, 92, 48, -0.06); el(318, 160, 48, 46); ln(50, 325, 150, 352, 112, 372, 84); el(392, 78, 38, 24, 0.5); el(420, 96, 20, 15, 0.5); x.beginPath(); x.moveTo(366, 62); x.lineTo(372, 28); x.lineTo(388, 58); x.fill();
  ln(22, 335, 190, 385, 190, 398, 222); ln(18, 398, 222, 408, 244, 392, 256); ln(22, 318, 195, 350, 232, 382, 236); ln(20, 175, 196, 128, 206, 104, 244); ln(20, 190, 206, 150, 240, 112, 262); for (let i = 0; i < 7; i++) ln(13, 372 - i * 10, 66 + i * 13, 330 - i * 12, 52 + i * 11, 306 - i * 13, 82 + i * 12); for (let i = 0; i < 5; i++) ln(13, 150, 158 + i * 5, 100, 122 + i * 12, 52, 150 + i * 14);
  x.globalCompositeOperation = 'destination-out'; x.shadowBlur = 0; el(392, 72, 4.5, 5.5); const g = x.createLinearGradient(0, 200, 0, 290); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,1)'); x.fillStyle = g; x.fillRect(0, 190, 512, 130); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
});
export class Horse {
  constructor() { this.g = this.m = new T.Mesh(new T.PlaneGeometry(2.6, 1.62).translate(0, 0.7, 0), once('horseM', () => new T.MeshBasicMaterial({ map: horseTex(), transparent: true, depthWrite: false, opacity: 0, fog: false, color: '#f4fffc' }))); this.m.visible = false; this.m.renderOrder = 1; this.t = 9; }
  go(hw, n) { this.t = n % 4 === 1 || n % 4 === 3 ? 0 : 9; this.dir = n % 4 === 3 ? -1 : 1; this.x = -this.dir * hw * (0.25 + (n % 3) * 0.12); }
  update(dt, t, line, on) { this.t += dt; const u = (this.t - 0.35) / 1.05; if (!(this.m.visible = on && u > 0 && u < 1)) return; this.x += this.dir * dt * 3.4; this.m.position.set(this.x, 0.28 + Math.abs(Math.sin(u * 9)) * 0.22, line + 0.75); this.m.rotation.set(-0.35, 0, Math.sin(u * 18) * 0.09); this.m.scale.set(this.dir, 1, 1); this.m.material.opacity = Math.sin(u * PI) * 0.6; }
  dispose() { this.m.geometry.dispose(); }
}

// ───────── 預告：畫面下緣（海那一邊）湧上來的水光 ─────────
export class Edge {
  constructor() { this.g = new T.Mesh(new T.PlaneGeometry(2, 2), once('edge', () => new T.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false, uniforms: { uK: { value: 0 }, uTime: SHARED.uTime }, vertexShader: 'varying vec2 q; void main(){ q = position.xy; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: 'varying vec2 q; uniform float uK, uTime; void main(){ float x = q.x, b = q.y + 1., sd = 1. - abs(q.x), w = .16 + .035 * sin(x * 7. + uTime * 3.) + .025 * sin(x * 13. - uTime * 4.2), h = min(b, sd * 1.7 + max(0., q.y + .1) * 1.4); float p = .75 + .25 * sin(uTime * 9.), k = smoothstep(w * 2.1, 0., h) * .55, ed = 0.; vec3 c = mix(vec3(.10, .55, .75), vec3(.95, 1., 1.), ed); gl_FragColor = vec4(c, clamp(k + ed, 0., 1.) * uK * p); }' }))); this.g.frustumCulled = false; this.g.renderOrder = 40; this.k = 0; this.g.visible = false; }
  update(dt, t, on) { this.k = damp(this.k, on, 7, dt); this.g.visible = this.k > 0.02; this.g.material.uniforms.uK.value = this.k; }
  dispose() { this.g.geometry.dispose(); }
}

// ───────── 寶物 ─────────
class Parts { // 零件合併：p 是 { m 金屬、r 粗糙、e 自發光 }
  constructor() { this.l = []; }
  add(geo, m, c, p = {}) { const g = geo.index ? geo.toNonIndexed() : geo.clone(); for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && !(k === 'color' && !c)) g.deleteAttribute(k); const n = g.attributes.position.count, b = new Float32Array(n * 3); if (c) { const a = new Float32Array(n * 3); C1.set(c); for (let i = 0; i < n; i++) { a[i * 3] = C1.r; a[i * 3 + 1] = C1.g; a[i * 3 + 2] = C1.b; } g.setAttribute('color', new T.BufferAttribute(a, 3)); } for (let i = 0; i < n; i++) { b[i * 3] = p.m || 0; b[i * 3 + 1] = p.r ?? 0.4; b[i * 3 + 2] = p.e || 0; } g.setAttribute('aP', new T.BufferAttribute(b, 3)); if (m) g.applyMatrix4(m); this.l.push(g); return this; }
  done() { return T.mergeGeometries(this.l, false); }
}
const lootMat = () => once('loot', () => toy({ key: 'mr-loot', roughness: 0.4, rim: 1.5, vsHead: 'attribute vec3 aP; varying vec3 vP, vO; varying float vI;', vs: 'vP = aP; vO = position; vI = instanceMatrix[3].x * 1.7 + instanceMatrix[3].z;', fsHead: 'varying vec3 vP, vO; varying float vI;',
  fsN: `{ roughnessFactor = vP.y; metalnessFactor = vP.x * .55; vec3 v = normalize(vViewPosition), R = reflect(-v, normal); float st = .12 + .7 * smoothstep(0., .45, R.y) * smoothstep(1.05, .6, R.y), sw = fract(uTime * .32 + vI * .21) * 7. - 2., gl = smoothstep(.16, .0, abs(vO.x * .8 + vO.y - sw)); totalEmissiveRadiance += diffuseColor.rgb * (vP.z + vP.x * st * .8) + vec3(1., .95, .85) * gl * .55; }` }));
const fan = (R, ribs, dome, ca, cb, o = {}) => { // 扇貝的一片：原點在鉸合處，往 +Y 張開，凸面朝 +Z
  const nu = ribs * 4, nv = 6, p = [], c = [], id = [], a = new T.Color(ca), b = new T.Color(cb), th = o.th ?? 0.06; for (const side of [0, 1]) for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const u = i / nu * 2 - 1, v = j / nv, an = u * 1.22, rb = Math.cos(u * ribs * PI), rr = R * (v ** 0.8) * (1 + 0.05 * rb * v) * (0.86 + 0.14 * Math.cos(an)), z = dome * Math.sin(Math.min(1, v * 1.02) ** 0.75 * PI * 0.86) * (1 - 0.45 * u * u) + 0.035 * rb * v * R; p.push(Math.sin(an) * rr, Math.cos(an) * rr, z - (side ? th : 0)); C1.copy(a).lerp(b, side ? (o.inner ?? 0) : smooth(-0.35, 0.55, -rb) * 0.85 + 0.25 * smooth(0.55, 0.6, v) * smooth(0.72, 0.67, v)); if (side && o.ic) C1.set(o.ic); c.push(C1.r, C1.g, C1.b); }
  const w = nu + 1, m = w * (nv + 1); for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const q = j * w + i; id.push(q, q + 1, q + w, q + 1, q + w + 1, q + w); id.push(m + q, m + q + w, m + q + 1, m + q + 1, m + q + w, m + q + w + 1); } for (let i = 0; i < nu; i++) { const q = nv * w + i; id.push(q, q + 1, m + q, q + 1, m + q + 1, m + q); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('color', new T.Float32BufferAttribute(c, 3)); g.setIndex(id); g.computeVertexNormals(); return g; };
const starfish = () => { const S = 40, R = 5, p = [], c = [], id = [], a = new T.Color('#f0532d'), b = new T.Color('#ff8f5a'), rad = t => 0.44 + 0.56 * (0.5 + 0.5 * Math.cos(t * 5)) ** 1.35; for (let j = 0; j <= R; j++) for (let i = 0; i < S; i++) { const t = (i / S) * TAU, v = j / R, r = rad(t) * Math.min(1, v * 1.06) ** 0.9; const e = 0.5 + 0.5 * Math.cos(t * 5); p.push(Math.sin(t) * r * 0.56, 0.19 * Math.sqrt(Math.max(0, 1 - v * v)) * (0.75 + 0.25 * e) + (1 - v) * 0.03, Math.cos(t) * r * 0.56); C1.copy(a).lerp(b, (1 - v) * 0.5 + 0.5 * e * (1 - v)); c.push(C1.r, C1.g, C1.b); } for (let j = 0; j < R; j++) for (let i = 0; i < S; i++) { const q = j * S + i, n = j * S + ((i + 1) % S); id.push(q, q + S, n, n, q + S, n + S); } const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('color', new T.Float32BufferAttribute(c, 3)); g.setIndex(id); g.computeVertexNormals(); return g; };
function chestG(gold) { const p = new Parts(), wd = gold ? '#ffb411' : '#9a5a30', wl = gold ? '#ffc62e' : '#b8713e', bd = gold ? '#ffe89a' : '#ffc83a', W = gold ? { m: 0.55, r: 0.32, e: 0.04 } : { r: 0.6 }, B = { m: 0.7, r: 0.28, e: gold ? 0.1 : 0.24 }; p.add(B1(1.12, 0.52, 0.76, 0.07), mx(0, 0.27, 0), wd, W); p.add(new T.CylinderGeometry(0.4, 0.4, 1.12, 14, 1, false, 0, PI).rotateZ(PI / 2).rotateX(-PI / 2 + PI / 2), mx(0, 0.53, 0, 0, 0, 0, 1, 0.86, 0.96), wl, W); for (const x of [-0.42, 0.42]) { p.add(B1(0.15, 0.55, 0.81, 0.04), mx(x, 0.275, 0), bd, B); p.add(new T.CylinderGeometry(0.43, 0.43, 0.15, 14, 1, false, 0, PI).rotateZ(PI / 2), mx(x, 0.53, 0, 0, 0, 0, 1, 0.88, 0.97), bd, B); } p.add(B1(1.16, 0.09, 0.82, 0.03), mx(0, 0.53, 0), bd, B); p.add(B1(0.26, 0.3, 0.1, 0.04), mx(0, 0.47, 0.41), gold ? '#e8483f' : '#fff0b0', gold ? { r: 0.15, e: 0.35 } : B); p.add(G.ball(0.05, 10, 8), mx(0, 0.46, 0.47), '#5a3420'); if (gold) for (const x of [-0.42, 0.42]) p.add(G.ball(0.07, 12, 9), mx(x, 0.72, 0.33), '#e8483f', { r: 0.15, e: 0.35 }); return p.done(); }
const LOOT = {
  shell: () => new Parts().add(fan(0.62, 7, 0.2, '#fff4e4', '#f29a8a', { ic: '#ffe6d6' }), mx(0, 0.02, 0.18, -0.72), null, { r: 0.35, e: 0.12 }).add(G.box(0.24, 0.13, 0.1, 0.04), mx(0, 0.05, 0.18, -0.72), '#f6c3b0').done(),
  star: () => { const p = new Parts().add(starfish(), mx(0, 0.02, 0, 0, PI), null, { r: 0.5, e: 0.14 }); for (let a = 0; a < 5; a++) for (let i = 0; i < 3; i++) { const t = (a / 5) * TAU + PI, r = 0.15 + i * 0.13; p.add(G.ball(0.042 - i * 0.007, 6, 4), mx(Math.sin(t) * r, 0.2 - i * 0.038, Math.cos(t) * r), '#fff0d8', { r: 0.4, e: 0.2 }); } return p.done(); },
  pearl: () => new Parts().add(fan(0.74, 6, 0.2, '#6b7fae', '#4d5f8f', { ic: '#efe4ff' }), mx(0, 0.24, 0.36, -PI / 2 - 0.02, 0, 0, 1, 1, -1), null, { r: 0.3, e: 0.06 }).add(fan(0.74, 6, 0.2, '#6b7fae', '#4d5f8f', { ic: '#efe4ff' }).rotateY(PI), mx(0, 0.1, -0.3, -0.42), null, { r: 0.3, e: 0.1 }).add(G.ball(0.27, 20, 14), mx(0, 0.34, 0.02), '#fffaf4', { r: 0.08, e: 0.42 }).done(),
  chest: () => chestG(false), gold: () => chestG(true),
};
export const SIZE = { shell: 1, star: 1.08, pearl: 1.08, chest: 1.02, gold: 1.22 };
// 全部的寶物（地上的、桶裡的、漂在水上的）：一種一個 InstancedMesh。每格 begin() → add(種類, …) → end()
export class Loot {
  constructor(max = 70) { this.g = new T.Group(); this.m = {}; this.c = {}; this.max = max; for (const k in LOOT) { const im = (this.m[k] = new T.InstancedMesh(once('lg-' + k, () => { const g = LOOT[k](); g.userData.shared = true; return g; }), lootMat(), max)); im.castShadow = im.receiveShadow = true; im.frustumCulled = false; this.g.add(im); } }
  begin() { for (const k in this.m) this.c[k] = 0; }
  add(k, x, y, z, rx, ry, rz, s) { const i = this.c[k]; if (i >= this.max) return; this.c[k] = i + 1; put(this.m[k], i, x, y, z, rx, ry, rz, s); }
  mat(k, m) { const i = this.c[k]; if (i >= this.max) return; this.c[k] = i + 1; this.m[k].setMatrixAt(i, m); }
  end() { for (const k in this.m) { const m = this.m[k]; m.count = this.c[k]; m.visible = m.count > 0; m.instanceMatrix.needsUpdate = true; } }
  dispose() { for (const k in this.m) this.m[k].dispose(); }
}
// 值錢的東西腳下的光暈（珍珠淡青、寶箱金）
export class Aura {
  constructor(max = 40) { const g = new T.PlaneGeometry(2, 2).rotateX(-PI / 2); this.c = new T.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(T.DynamicDrawUsage); g.setAttribute('iC', this.c); this.max = max; this.n = 0; this.g = this.im = new T.InstancedMesh(g, once('aura', () => new T.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, blending: T.AdditiveBlending, uniforms: { uTime: SHARED.uTime }, vertexShader: 'attribute vec4 iC; varying vec4 c; varying vec2 q; void main(){ c = iC; q = position.xz; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); gl_Position.z -= .0004 * gl_Position.w; }', fragmentShader: 'varying vec4 c; varying vec2 q; uniform float uTime; void main(){ float r = length(q), a = atan(q.y, q.x), ray = .75 + .25 * sin(a * 8. + uTime * 1.2); float k = pow(max(0., 1. - r), 1.6) * ray + smoothstep(.05, .0, abs(r - .8 - .05 * sin(uTime * 3.))) * .22; gl_FragColor = vec4(c.rgb * k * c.a, 1.); }' })), max); this.im.frustumCulled = false; }
  begin() { this.n = 0; } add(x, y, z, s, c, a) { if (this.n >= this.max) return; C1.set(c); this.c.setXYZW(this.n, C1.r, C1.g, C1.b, a); put(this.im, this.n++, x, y, z, 0, 0, 0, s); }
  end() { this.im.count = this.n; this.im.visible = this.n > 0; this.im.instanceMatrix.needsUpdate = this.c.needsUpdate = true; } dispose() { this.im.geometry.dispose(); this.im.dispose(); }
}

// ───────── 水桶（掛在毛孩手上；桶身的寬帶是玩家色） ─────────
function bucketGeo() {
  const L = [], add = (g, m, c, k = 0, me = 0) => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); if (m) g.applyMatrix4(m); const n = g.attributes.position.count, a = new Float32Array(n * 3), b = new Float32Array(n * 2); C1.set(c); for (let i = 0; i < n; i++) { a.set([C1.r, C1.g, C1.b], i * 3); b[i * 2] = k; b[i * 2 + 1] = me; } g.setAttribute('color', new T.BufferAttribute(a, 3)); g.setAttribute('aM', new T.BufferAttribute(b, 2)); L.push(g); };
  // 原點在提把頂端，桶身在下面
  const y = -0.62; add(G.lathe([[0.001, 0], [0.2, 0], [0.22, 0.02], [0.245, 0.12]], 24), mx(0, y, 0), '#f4f7fb', 0, 0.4); add(G.lathe([[0.245, 0.12], [0.285, 0.29]], 24), mx(0, y, 0), '#ffffff', 1); add(G.lathe([[0.285, 0.29], [0.3, 0.38], [0.33, 0.39], [0.33, 0.42], [0.29, 0.42], [0.26, 0.3]], 24), mx(0, y, 0), '#f4f7fb', 0, 0.4); add(G.lathe([[0.001, 0.29], [0.27, 0.29]].reverse(), 24), mx(0, y, 0), '#5a6b8c'); add(new T.TorusGeometry(0.3, 0.024, 7, 20, PI), mx(0, y + 0.38, 0, 0, 0, 0, 1, 0.83, 1), '#c9d3d8', 0, 0.4); add(G.cap(0.04, 0.12, 5, 9), mx(0, y + 0.63, 0, 0, 0, PI / 2), '#c98f56'); for (const s of [-1, 1]) add(G.ball(0.045, 8, 6), mx(s * 0.3, y + 0.38, 0), '#c9d3d8', 0, 0.4);
  return T.mergeGeometries(L, false);
}
export class Buckets {
  constructor(cols) { const n = cols.length, g = bucketGeo(), c = new Float32Array(n * 3); cols.forEach((h, i) => { C1.set(h); c.set([C1.r, C1.g, C1.b], i * 3); }); g.setAttribute('iC', new T.InstancedBufferAttribute(c, 3)); this.g = this.im = new T.InstancedMesh(g, once('buck', () => toy({ key: 'mr-buck', roughness: 0.32, rim: 1.4, side: T.DoubleSide, vsHead: 'attribute vec2 aM; attribute vec3 iC; varying float vM;', vs: 'vColor.rgb = mix(vColor.rgb, iC, aM.x); vM = aM.y;', fsHead: 'varying float vM;', fsN: 'metalnessFactor = vM * .5; totalEmissiveRadiance += diffuseColor.rgb * .12;' })), n); this.im.castShadow = this.im.receiveShadow = true; this.im.frustumCulled = false; this.n = n; for (let i = 0; i < n; i++) this.im.setMatrixAt(i, HID); }
  set(i, m) { this.im.setMatrixAt(i, m || HID); this.im.instanceMatrix.needsUpdate = true; }
  dispose() { this.im.geometry.dispose(); this.im.dispose(); }
}

// ───────── 頭上的小數字：桶裡有幾枚（左邊的小水桶跟計分卡上的 bucket 圖示同一個樣子：還沒存進去的） ─────────
const pail = (x, cx, cy, k) => { // 圖示的座標是 100 × 100
  const P = (d, f, w, c = '#102449') => { const p = new Path2D(d); if (w) { x.lineWidth = w; x.strokeStyle = c; x.stroke(p); } if (f) { x.fillStyle = f; x.fill(p); } }, body = 'M11 40L89 40L80 86Q78 94 70 94L30 94Q22 94 20 86Z', hd = 'M20 40C20 2 80 2 80 40';
  x.save(); x.translate(cx - 50 * k, cy - 52 * k); x.scale(k, k); x.lineJoin = x.lineCap = 'round'; P(hd, null, 20); P(hd, null, 8, '#dfe6f3'); P(body, '#3d8bff', 14); P('M11 40L89 40L86 55L14 55Z', '#a5d1ff'); P('M27 64L30 80', null, 7, '#ffffff'); x.restore();
};
const NW = 1.5; // 一格的寬是高的幾倍
const numTex = () => once('num', () => { const c = document.createElement('canvas'), s = 102.4, W = s * NW; c.width = 1536; c.height = 1024; const x = c.getContext('2d'); x.textAlign = 'center'; x.textBaseline = 'middle'; for (let i = 0; i < 100; i++) { const cx = (i % 10 + 0.5) * W, cy = (Math.floor(i / 10) + 0.5) * s, w = i > 9 ? 128 : 104, L = cx - w / 2, big = i >= 12; x.fillStyle = '#102449'; x.beginPath(); x.roundRect(L, cy - 32, w, 64, 32); x.fill(); x.fillStyle = big ? '#ffcf33' : '#fff8ea'; x.beginPath(); x.roundRect(L + 6, cy - 26, w - 12, 52, 26); x.fill(); pail(x, L + 31, cy - 3, 0.66); x.fillStyle = '#102449'; x.font = '400 50px "YLY Num", "Arial Black", sans-serif'; x.fillText(String(i), L + 60 + (w - 70) / 2, cy + 3); } const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t; });
export class Counts {
  constructor(n) { const g = new T.PlaneGeometry(NW, 1); this.a = new T.InstancedBufferAttribute(new Float32Array(n * 2), 2).setUsage(T.DynamicDrawUsage); g.setAttribute('iN', this.a); this.k = new Array(n).fill(0); this.v = new Array(n).fill(0); this.g = this.im = new T.InstancedMesh(g, once('numM', () => new T.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, fog: false, uniforms: { m: { value: numTex() } }, vertexShader: 'attribute vec2 iN; varying vec2 v; void main(){ v = (vec2(mod(iN.x, 10.), 9. - floor(iN.x / 10.)) + uv) / 10.; vec4 p = modelViewMatrix * instanceMatrix * vec4(0., 0., 0., 1.); p.xy += position.xy * iN.y; gl_Position = projectionMatrix * p; }', fragmentShader: 'uniform sampler2D m; varying vec2 v; void main(){ vec4 c = texture2D(m, v); if (c.a < .02) discard; gl_FragColor = vec4(c.rgb * 1.05, c.a); }' })), n); this.im.frustumCulled = false; this.im.renderOrder = 30; }
  set(i, n, x, y, z, dt) { if (n > this.v[i]) this.k[i] = 1; this.v[i] = n; this.k[i] = Math.max(0, this.k[i] - dt * 4); this.a.setXY(i, Math.min(99, n), n > 0 ? 0.92 * (1 + 0.4 * Math.sin(this.k[i] * PI)) : 0); put(this.im, i, x, y, z, 0, 0, 0, 1); this.im.instanceMatrix.needsUpdate = this.a.needsUpdate = true; }
  dispose() { this.im.geometry.dispose(); this.im.dispose(); }
}

// ───────── 被沖走的東西：在水面上漂、慢慢往海裡退、沉下去 ─────────
export class Drift {
  constructor() { this.l = []; this.r = rng32(8); }
  add(k, x, z, o = {}) { const r = this.r, a = r() * TAU, v = o.v ?? 0.6; if (this.l.length > 90) this.l.shift(); this.l.push({ k, x, z, y: o.y ?? 0.25, vx: Math.cos(a) * v * (0.5 + r()), vz: Math.sin(a) * v * 0.6 + (o.vz ?? 0.8), vy: o.up ?? 0, t: 0, life: 3.2 + r() * 1.4, p: r() * 6, w: (r() - 0.5) * 4, s: o.s ?? 1 }); }
  update(dt, t, line, loot) { for (let i = this.l.length - 1; i >= 0; i--) { const q = this.l[i]; q.t += dt; if (q.t > q.life) { this.l.splice(i, 1); continue; } const surf = q.z > line ? 0.2 + 0.07 * Math.sin(t * 2.6 + q.p) : 0.02; q.vy -= 13 * dt; q.y += q.vy * dt; if (q.y < surf) { q.y = surf; q.vy = 0; } const f = Math.exp(-0.7 * dt); q.vx *= f; q.x += q.vx * dt; q.z += q.vz * dt; const e = sat((q.life - q.t) * 1.4); loot.add(q.k, q.x, q.y - (1 - e) * 0.5, q.z, Math.sin(t * 2.1 + q.p) * 0.35, q.p + q.t * q.w * 0.5, Math.cos(t * 1.8 + q.p) * 0.3, SIZE[q.k] * q.s * lerp(0.5, 0.9, e)); } }
}

// 第一次選到這個設施時把材質先編譯好
export function warm(stage) {
  const g = new T.Group(), bay = new Bay(9), loot = new Loot(4), bk = new Buckets(['#ff4d4d']), ct = new Counts(1), au = new Aura(2); loot.begin(); for (const k in LOOT) loot.add(k, 0, 0, 0, 0, 0, 0, 1); loot.end(); bk.set(0, M2.identity()); ct.set(0, 5, 0, 1, 0, 0.1); au.begin(); au.add(0, 0, 0, 1, '#ffffff', 1); au.end(); bay.update(0.016, 0, { line: 2, ph: 'warn', pt: 0.5, mud: [{ id: 1, x: 0, z: 0, r: 1 }] }); bay.horse.m.visible = bay.edge.g.visible = bay.foam.im.visible = true; g.add(bay.g, loot.g, bk.g, ct.g, au.g);
  const rt = stage.r.getRenderTarget(); stage.scene.add(g); stage.r.setRenderTarget(stage.pipe.main || null); stage.r.compile(stage.scene, stage.dir.cam); stage.r.setRenderTarget(rt); stage.scene.remove(g); for (const o of [bay, loot, bk, ct, au]) o.dispose();
}
