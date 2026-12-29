// 平面圖示：毛孩大頭照、道具、介面圖示。全部回傳 SVG 字串（viewBox 0 0 100 100，沒有固定寬高，用 CSS 控制大小）。
// 純字串處理，不碰 DOM，Node 也能 import。刻意完全不用 id（漸層、clipPath、use），同一頁貼幾百個也不會互相干擾。
//
// 畫法（每個全彩圖示都一樣，所以看起來是同一套貼紙）：
//   1. 最底下是所有外形的奶油色貼紙邊 → 放在深色底上輪廓也清楚
//   2. 每個色塊：先鋪暗面色，再疊一個往光源（左上）縮小一點點的同形狀當亮面 → 自然留下右下的暗邊，不需要裁切
//   3. 色塊的花紋（斑塊、條紋）畫在亮面上，最後才描深藍輪廓，壓住花紋的邊
const INK = '#1b2440', CREAM = '#fff8ea', W = 4.6, THIN = 3.8, RIM = 2.6, BLUSH = '#ff8fa3';
const n = v => +(+v).toFixed(2);

// ───────── 形狀 ─────────
const C = (x, y, rx, ry = rx, rot = 0) => { const a = rot * Math.PI / 180, dx = rx * Math.cos(a), dy = rx * Math.sin(a), e = `A${rx} ${ry} ${rot} 0 1`; return `M${n(x - dx)} ${n(y - dy)}${e} ${n(x + dx)} ${n(y + dy)}${e} ${n(x - dx)} ${n(y - dy)}Z`; };
// 圓角多邊形：每個角可以有自己的半徑 [x, y, r]
const poly = (pts, r = 6) => { const L = pts.length; return pts.map((p, i) => { const a = pts[(i + L - 1) % L], b = pts[(i + 1) % L], q = p[2] ?? r, at = o => { const d = Math.hypot(o[0] - p[0], o[1] - p[1]), k = Math.min(q / d, 0.5); return `${n(p[0] + (o[0] - p[0]) * k)} ${n(p[1] + (o[1] - p[1]) * k)}`; }; return `${i ? 'L' : 'M'}${at(a)}Q${n(p[0])} ${n(p[1])} ${at(b)}`; }).join('') + 'Z'; };
const box = (x, y, w, h, r) => poly([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], r);
const star = (x, y, R, k = 0.5, r = 4, rot = 0) => poly(Array.from({ length: 10 }, (_, i) => { const a = (i * 36 - 90 + rot) * Math.PI / 180, q = i % 2 ? R * k : R; return [x + Math.cos(a) * q, y + Math.sin(a) * q, i % 2 ? r * 0.7 : r]; }));
// 蓬蓬的波浪輪廓
const fluff = (x, y, rx, ry, m, off = 0) => { const P = Array.from({ length: m }, (_, i) => { const a = (i + off) / m * Math.PI * 2 - Math.PI / 2; return [x + Math.cos(a) * rx, y + Math.sin(a) * ry]; }); return `M${n(P[0][0])} ${n(P[0][1])}` + P.map((p, i) => { const q = P[(i + 1) % m], r = Math.hypot(q[0] - p[0], q[1] - p[1]) * 0.58; return `A${n(r)} ${n(r)} 0 0 1 ${n(q[0])} ${n(q[1])}`; }).join('') + 'Z'; };
// 頭形：上右下左四段貝茲。arc(t0, t1) 取出其中一段輪廓（0 頭頂、1 右、2 下巴、3 左、4 頭頂，順時針），花紋可以沿著頭的邊緣長
const head = ({ top, bot, hw, cy, x = 50, kt = 0.58, kb = 0.6, st = 0.56, sb = 0.6 }) => {
  const u = (cy - top), v = (bot - cy), S = [
    [[x, top], [x + hw * kt, top], [x + hw, cy - u * st], [x + hw, cy]], [[x + hw, cy], [x + hw, cy + v * sb], [x + hw * kb, bot], [x, bot]],
    [[x, bot], [x - hw * kb, bot], [x - hw, cy + v * sb], [x - hw, cy]], [[x - hw, cy], [x - hw, cy - u * st], [x - hw * kt, top], [x, top]]];
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], s = p => `${n(p[0])} ${n(p[1])}`;
  const cut = ([a, b, c, d], t) => { const ab = mix(a, b, t), bc = mix(b, c, t), cd = mix(c, d, t), e = mix(ab, bc, t), f = mix(bc, cd, t), g = mix(e, f, t); return [[a, ab, e, g], [g, f, cd, d]]; };
  const arc = (t0, t1) => { let o = ''; for (let i = Math.floor(t0); i < t1; i++) { let q = S[((i % 4) + 4) % 4]; const a = Math.max(t0 - i, 0), b = Math.min(t1 - i, 1); if (b < 1) q = cut(q, b)[0]; if (a > 0) q = cut(q, a / b)[1]; o += (o ? '' : `M${s(q[0])}`) + `C${s(q[1])} ${s(q[2])} ${s(q[3])}`; } return o; };
  return { d: arc(0, 4) + 'Z', arc };
};

// ───────── 圖層 ─────────
const f = (d, c, x = '') => `<path d="${d}" fill="${c}"${x}/>`;
const line = (d, c = INK, w = THIN, x = '') => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${n(w)}" stroke-linecap="round" stroke-linejoin="round"${x}/>`;
const shine = (d, w = 4, o = 0.75) => line(d, CREAM, w, ` opacity="${o}"`);
const about = (x, y, kx, ky = kx) => ` transform="translate(${n(x * (1 - kx))} ${n(y * (1 - ky))}) scale(${kx} ${ky})"`;
// 有輪廓的色塊。at = [光源中心 x, y, 縮放 x, 縮放 y]；on 是畫在色塊上、輪廓下的花紋
const O = (d, c, { sh, at, on = '', w = W } = {}) => ({ rim: line(d, CREAM, w + RIM * 2, ` fill-opacity="0"`), s: f(d, sh || c) + (sh ? f(d, c, about(...at)) : '') + on + line(d, INK, w) });
// 有輪廓的粗線（鬍鬚、線頭、小線條）
const T = (d, c, w = 4) => ({ rim: line(d, CREAM, w + W * 2 + RIM * 2), s: line(d, INK, w + W * 2) + line(d, c, w) });
const wrap = s => `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">${s}</svg>`;
const sticker = (...L) => { L = L.flat().filter(Boolean); return wrap(L.map(l => l.rim || '').join('') + L.map(l => l.s || l).join('')); };

// 顏色：往深藍推（暗面）或往奶油白推（亮面）
const rgb = h => { h = String(h || '#ff4d4d').replace('#', ''); if (h.length === 3) h = [...h].map(c => c + c).join(''); const v = parseInt(h, 16) || 0; return [v >> 16 & 255, v >> 8 & 255, v & 255]; };
const mixc = (a, b, t) => { const A = rgb(a), B = rgb(b); return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
const deep = (c, t = 0.26) => mixc(c, '#2a1a5e', t), pale = (c, t = 0.4) => mixc(c, CREAM, t);

// ───────── 毛孩 ─────────
const eye = (x, y, r = 6.2) => f(C(x, y, r, r * 1.18), INK) + f(C(x - r * 0.3, y - r * 0.42, r * 0.4), '#fffdf7') + f(C(x + r * 0.34, y + r * 0.5, r * 0.2), '#fffdf7');
const eyes = (y = 55, dx = 17.5, r) => eye(50 - dx, y, r) + eye(50 + dx, y, r);
const blush = (y = 66, dx = 26, c = BLUSH) => f(C(50 - dx, y, 5.6, 3.8), c, ' opacity=".8"') + f(C(50 + dx, y, 5.6, 3.8), c, ' opacity=".8"');
const nose = (y, w = 6, c = INK) => f(poly([[50 - w, y - 3.4, 3.4], [50 + w, y - 3.4, 3.4], [50, y + 5, 4]]), c) + f(C(48, y - 1.4, 1.9, 1.1), '#fffdf7', ' opacity=".85"');
const mouth = (y, w = 7, h = 4.6) => line(`M${50 - w * 1.0} ${y}Q${50 - w * 0.55} ${y + h * 1.35} 50 ${y}Q${50 + w * 0.55} ${y + h * 1.35} ${50 + w} ${y}`, INK, 3.4);
// 左右對稱的零件
const mirror = pts => pts.map(([x, y, r]) => [100 - x, y, r]);

// 每種毛孩：fur 身體色、back 頭後面的圖層（耳朵）、front 頭和臉。八隻共用同一個構圖：頭寬約 82、下巴 y ≈ 80、眼睛 y ≈ 55、視線正前方
const LIT = [46, 30, 0.97, 0.94];
const PETS = {
  corgi() {
    const c = '#f79c3f', sh = '#dc7a2a', h = head({ top: 26, bot: 80, hw: 41, cy: 57 });
    const E = [[13, 50, 4], [9.5, 4, 9], [44, 29, 6]], I = [[17.5, 40, 4], [16.5, 16, 5], [34, 30, 4]];
    const ear = P => O(poly(P), c, { sh, at: [50, 30, 0.95, 0.97] });
    const blaze = h.arc(1.36, 2.64) + 'C24 65 31 59 39 56.5C43.5 54.5 45 47 45.5 40L46 25L54 25L54.5 40C55 47 56.5 54.5 61 56.5C69 59 76 65 77 75Z';
    return { fur: c, furSh: sh, back: [ear(E), ear(mirror(E)), f(poly(I), '#ffb3ad') + f(poly(mirror(I)), '#ffb3ad')],
      front: [O(h.d, c, { sh, at: LIT, on: f(blaze, '#fffaf0') + blush(66, 31) }), eyes(54, 20),
        f('M44 69L56 69L56 74.5A6 6 0 0 1 44 74.5Z', '#ff7f93') + line('M44.2 70L44.2 74A5.8 5.8 0 0 0 55.8 74L55.8 70', INK, 3.2), mouth(68.5, 10, 4.8), nose(62.5, 7)] };
  },
  samoyed() {
    const c = '#fffdf6', sh = '#c3d5ee', E = [[11, 48, 5], [15, 7, 11], [46, 30, 8]], I = [[20, 38, 4], [21.5, 18, 5], [36, 29.5, 4]];
    const ear = P => O(poly(P), c, { sh, at: [50, 30, 0.95, 0.97] });
    // 頭頂平順、臉頰兩側一圈大毛球，才像薩摩耶，不會像綿羊
    const d = 'M50 27C61 25 73 28 79 37Q91 38 88 49Q98 55 90 64Q93 74 81 75Q76 84 64 80Q57 87 50 82Q43 87 36 80Q24 84 19 75Q7 74 10 64Q2 55 12 49Q9 38 21 37C27 28 39 25 50 27Z';
    return { fur: c, furSh: sh, back: [ear(E), ear(mirror(E)), f(poly(I), '#ffc3c4') + f(poly(mirror(I)), '#ffc3c4')],
      front: [O(d, c, { sh, at: [47, 34, 0.965, 0.93], on: blush(65, 29) }), eyes(53.5, 19),
        f('M39.5 66Q50 71 60.5 66C60.5 75 56 79 50 79C44 79 39.5 75 39.5 66Z', '#8a2f45') + f(C(50, 76, 6, 3.6), '#ff8b9b') + line('M39.5 66Q50 71 60.5 66C60.5 75 56 79 50 79C44 79 39.5 75 39.5 66Z', INK, 3.4) + line('M34.5 63.5Q36.5 67 39.5 66M65.5 63.5Q63.5 67 60.5 66', INK, 3.4), nose(61, 7)] };
  },
  cat() {
    const c = '#fffaf0', sh = '#ecd9c4', or = '#f79a3c', bk = '#5a4a62', h = head({ top: 27, bot: 80, hw: 41, cy: 57 });
    const E = [[13, 47, 4], [14, 7, 7], [45, 29, 6]], I = [[19, 38, 3], [19.5, 19, 4], [35, 30, 3]];
    const ear = (P, k) => O(poly(P), k, { sh: deep(k), at: [50, 30, 0.95, 0.97] });
    const pL = h.arc(2.98, 3.92) + 'C48 38 43 43.5 33 42.5C25 42 18 46 9 58Z', pR = h.arc(0.16, 1.04) + 'C87 50 84 44.5 77 44.5C68 44.5 59 42 57 27Z';
    return { fur: c, furSh: sh, back: [ear(E, or), ear(mirror(E), bk), f(poly(I), '#ffc3b5') + f(poly(mirror(I)), '#ffb0b5')],
      front: [O(h.d, c, { sh, at: LIT, on: f(pL, or) + f(pR, bk) + blush(66, 28) + line('M10 60L19 62M15.5 70.5L22.5 69M90 60L81 62M84.5 70.5L77.5 69', INK, 3.2) }), eyes(55, 19), mouth(66.5, 9.6, 5.4), nose(62.5, 5.8, '#ff7d92')] };
  },
  bunny() {
    const c = '#fff3e6', sh = '#efc9c4', h = head({ top: 33, bot: 80, hw: 40, cy: 59, kt: 0.6 }), pk = '#ffaab6';
    const L = 'M23 45C13 31 11 5 24 5C38 5 44 26 42 42Z', Li = 'M27.5 38C21.5 28 19.5 12.5 25 12.5C32 12.5 36 28 35.5 38Z';
    const R = 'M58 42C56 28 58 16 64 11L82 16C84 26 82 36 77 45Z', Ri = 'M64 38C63.5 30 64.5 24 67 20L76 22C76.5 28 75 34 72.5 38Z';
    const tip = 'M59.5 17C61 7 72 3.5 82 8C92 12.5 97 25 94 35C92 40.5 86 40 84 35C82 27 77 22 70 21.5C65 21.5 59 22 59.5 17Z';
    return { fur: c, furSh: sh, back: [O(L, c, { sh, at: [26, 8, 0.94, 0.97] }), f(Li, pk), O(R, c, { sh, at: [66, 14, 0.94, 0.97], on: f(Ri, pk) }), O(tip, c, { sh, at: [74, 9, 0.95, 0.93] })],
      front: [O(h.d, c, { sh, at: [46, 37, 0.97, 0.93], on: blush(67.5, 29) }), eyes(56.5, 19),
        f(box(45, 67, 10, 7.8, 2.6), '#fffdf7') + line(box(45, 67, 10, 7.8, 2.6), INK, 2.8), mouth(65.5, 9.4, 4.6), nose(61, 5.8, '#ff7d92')] };
  },
  duck() {
    const c = '#ffd935', sh = '#f3ae1c', h = head({ top: 25, bot: 80, hw: 40, cy: 55, kt: 0.6 });
    const tuft = 'M41 31C33 27 28 18 32 13.5C36.5 11 42 15 45 20C43 12 46.5 5.5 52.5 5.5C58 7 57.5 14.5 55.5 19.5C60 14.5 66.5 14 69 18C70 24 63 29 58 31Z';
    const bill = 'M27 65C27 58.5 38 60 43 56.5C47 53.8 53 53.8 57 56.5C62 60 73 58.5 73 65C73 73 62 76.5 50 76.5C38 76.5 27 73 27 65Z';
    return { fur: c, furSh: sh, back: [O(tuft, c, { sh, at: [47, 8, 0.95, 0.96] })],
      front: [O(h.d, c, { sh, at: LIT, on: blush(62, 32, '#ff9470') }), eyes(49, 20),
        O(bill, '#ff9434', { sh: '#e06a1c', at: [49, 57, 0.97, 0.86], w: 4 }).s + line('M35 66Q50 71.5 65 66', INK, 3.2) + f(C(45.5, 61, 1.6), '#b8480f') + f(C(54.5, 61, 1.6), '#b8480f')] };
  },
  penguin() {
    const c = '#42598f', sh = '#2d3d6e', h = head({ top: 13, bot: 80, hw: 41, cy: 52, kt: 0.6 });
    const face = 'M50 39C43 24 17 28 16.5 51C16 67 32 76.5 50 76.5C68 76.5 84 67 83.5 51C83 28 57 24 50 39Z';
    return { fur: c, furSh: sh, back: [],
      front: [O(h.d, c, { sh, at: [46, 19, 0.97, 0.95], on: f(face, '#fffaf0') + blush(64, 27) + shine('M20.5 32Q25 23.5 34 20.5', 4.4, 0.4) }), eyes(52, 18.5),
        O('M50 55C55 55 60.5 58 60.5 61.5C60.5 65.5 54 71 50 71C46 71 39.5 65.5 39.5 61.5C39.5 58 45 55 50 55Z', '#ffb02e', { sh: '#f0801c', at: [50, 55, 1, 0.55], w: 4 }).s] };
  },
  panda() {
    const c = '#fffaf0', sh = '#d5d8ea', b = '#414b72', bs = '#2f3759', h = head({ top: 18, bot: 81, hw: 41.5, cy: 51, kt: 0.62, kb: 0.62 });
    const ear = x => O(C(x, 21, 13.6), b, { sh: bs, at: [x - 2, 11, 0.92] }), pe = (x, y, r) => f(C(x, y, 14, 10.8, r), b);
    const ex = x => f(C(x, 53, 6.6, 7.6), '#121a36') + f(C(x - 1.9, 49.8, 2.9), '#fffdf7') + f(C(x + 2.2, 56.4, 1.4), '#fffdf7');
    return { fur: b, furSh: bs, back: [ear(18.5), ear(81.5)],
      front: [O(h.d, c, { sh, at: [46, 24, 0.97, 0.95], on: blush(69, 31) }), pe(29, 54, -52), pe(71, 54, 52), ex(31), ex(69), mouth(68.5, 9, 5), nose(63, 6.8)] };
  },
  frog() {
    // 頭和兩顆眼睛是同一塊：先畫全部的外框，再疊色塊，接縫就不見了
    const c = '#92d94f', sh = '#62b53c', h = head({ top: 29, bot: 78, hw: 40.5, cy: 58, kt: 0.72, kb: 0.62 }), all = h.d + C(27, 26, 16.4) + C(73, 26, 16.4);
    const e = x => f(C(x, 26, 12), '#fffdf7') + f(C(x, 26.5, 8.2, 9), INK) + f(C(x - 2.7, 22.8, 3.1), '#fffdf7') + f(C(x + 2.7, 30.6, 1.6), '#fffdf7');
    const chin = h.arc(1.1, 2.9) + 'Q50 82 89 65Z', u = d => f(d, c);
    return { fur: c, furSh: sh, back: [],
      front: [{ rim: line(all, CREAM, W * 2 + RIM * 2), s: line(all, INK, W * 2) + f(all, sh) + `<g${about(50, 40, 0.975, 0.95)}>${u(h.d)}</g>` + `<g${about(25, 20, 0.95)}>${u(C(27, 26, 16.4))}</g><g${about(71, 20, 0.95)}>${u(C(73, 26, 16.4))}</g>` + f(chin, '#ecf6ab') },
        blush(56, 33, '#ff9d8c'), e(27), e(73), line('M19 59Q50 77 81 59', INK, 4.4), f(C(45, 51, 1.9), '#3f7d2a') + f(C(55, 51, 1.9), '#3f7d2a')] };
  },
};
function scarf(col) {
  const d = 'M13 69Q10 79 20 83L43.5 94Q50 97 56.5 94L80 83Q90 79 87 69Q50 58 13 69Z';
  return O(d, col, { sh: deep(col), at: [48, 72, 0.975, 0.94], on: line('M18 75.5Q50 91 82 75.5', deep(col), 2.8) + line('M26.5 81.5Q34 86 42.5 88.6', pale(col, 0.6), 3.2) });
}
/** 毛孩大頭照：正面、圍著玩家色領巾、透明底。 */
export function petAvatar(speciesId, colorHex = '#ff4d4d') {
  const p = (PETS[speciesId] || PETS.corgi)(), up = s => s && `<g transform="translate(0 -2.4)">${s}</g>`; // 頭往上提一點，領巾（玩家色）露出更多
  const body = O('M20 72C12 78 8.5 84 8.5 89Q8.5 93 13 93L87 93Q91.5 93 91.5 89C91.5 84 88 78 80 72Z', p.fur, { sh: p.furSh, at: [46, 74, 0.96, 0.9] });
  return sticker(body, scarf(colorHex), p.back, p.front.map(l => (l.s != null ? { rim: up(l.rim), s: up(l.s) } : up(l))));
}

// ───────── 爪印（餅乾、金幣、paw 共用同一個造型） ─────────
const PAW = [[0, 13, 19, 15.5, 0], [-24, -6, 7.6, 10, -24], [-9, -19, 8, 10.6, -8], [9, -19, 8, 10.6, 8], [24, -6, 7.6, 10, 24]];
const pawD = (x, y, k = 1, g = 0) => PAW.map(([a, b, rx, ry, r], i) => i ? C(x + a * k, y + b * k, n(rx * k + g), n(ry * k + g), r) : pad(x + a * k, y + b * k, rx * k + g, ry * k + g)).join('');
const pad = (x, y, w, h) => `M${n(x)} ${n(y - h)}C${n(x + w * 0.55)} ${n(y - h)} ${n(x + w)} ${n(y - h * 0.1)} ${n(x + w)} ${n(y + h * 0.45)}C${n(x + w)} ${n(y + h * 1.05)} ${n(x + w * 0.45)} ${n(y + h * 1.05)} ${n(x)} ${n(y + h * 0.85)}C${n(x - w * 0.45)} ${n(y + h * 1.05)} ${n(x - w)} ${n(y + h * 1.05)} ${n(x - w)} ${n(y + h * 0.45)}C${n(x - w)} ${n(y - h * 0.1)} ${n(x - w * 0.55)} ${n(y - h)} ${n(x)} ${n(y - h)}Z`;

// ───────── 道具 ─────────
const ITEM = {
  cookie() {
    const d = pawD(50, 53, 1.1, 5.6), hole = pawD(50, 53, 1.1, -2.2);
    return sticker({ rim: line(d, CREAM, W * 2 + RIM * 2), s: line(d, INK, W * 2) + f(d, '#c97f37') + f(d, '#eeb364', about(47, 40, 0.97, 0.95)) + f(hole, '#8a4a26') + f(hole, '#a65f33', about(50, 62, 0.95)) + shine('M38 63Q41 57 47 56', 3.6, 0.55) });
  },
  jelly() {
    const c = '#5fdcb8', sh = '#2eae8c', d = 'M20 47C20 37 33 34 50 34C67 34 80 37 80 47C80.5 57 85 64 87.5 74C90 86 84 92 74 92L26 92C16 92 10 86 12.5 74C15 64 19.5 57 20 47Z';
    return sticker(O(d, c, { sh, at: [46, 40, 0.95, 0.92], on: f('M20 47C20 37 33 34 50 34C67 34 80 37 80 47L80.5 53C78 58 71 58 69 53C67 49 62 50 61 54C59 60 51 60 49 54C47 50 42 50 40 54C37 61 29 60 27 55C25 52 22 54 19.5 55Z', '#b9f7e2') + shine('M21.5 78Q22.5 71 25 66.5', 5, 0.85) }),
      T('M51 13Q53 8 59 7.5', '#57cc5a', 1.6), O('M33 42C30 36 36 32 42 33C45 29 55 29 58 33C64 32 70 36 67 42C62 47 38 47 33 42Z', '#fffaf0', { sh: '#e3d5e0', at: [48, 33, 0.95, 0.85], w: 4 }), O(C(50, 22, 11), '#ff4d5e', { sh: '#cc2a45', at: [46, 14, 0.9], on: f(C(45.8, 18, 3.2, 2.5, -30), '#fffdf7') }),
      eye(39, 70, 4.4), eye(61, 70, 4.4), line('M45.5 75.5Q50 80 54.5 75.5', INK, 3.4));
  },
  yarn() {
    const c = '#ff5a5f', s = '#c92f49', d = C(47, 46, 36);
    return sticker(T('M54 80C64 92 72 79 79 82C86 85 82 91 89 90.5', c, 4.4), O(d, c, { sh: s, at: [40, 32, 0.93], on: line('M20 25Q42 34 46 80M31 15Q56 28 60 78M45 11Q68 26 73 69', s, 4) + line('M14 57Q26 42 41 41M18 67Q30 52 44 51', s, 4) + shine('M21 41Q22 32 28 26', 4.6, 0.7) }));
  },
  gum() {
    const c = '#ff8cc3';
    return sticker(O(C(48, 48, 40), c, { sh: '#f0589f', at: [43, 38, 0.94], on: f(C(50, 51, 27), '#ffa6d1') + shine('M20 45Q22 28 37 20', 7, 0.95) + f(C(46.5, 17.5, 3.6), CREAM, ' opacity=".95"') + shine('M73 63Q68 72 59 76', 5, 0.6) }), O(C(83, 83, 10), c, { sh: '#f0589f', at: [80, 79, 0.88], on: f(C(80, 79.5, 2.8), CREAM) }));
  },
  magnet() {
    const c = '#ff4d5e', s = '#c92a46', U = 'M14 33L14 54C14 78 30 93 50 93C70 93 86 78 86 54L86 33L63 33L63 54C63 63 57 69 50 69C43 69 37 63 37 54L37 33Z';
    const tip = x => f(`M${x - 13} 30L${x + 13} 30L${x + 13} 49L${x - 13} 49Z`, '#e3e7f0') + f(`M${x - 13} 30L${x + 5} 30L${x + 5} 49L${x - 13} 49Z`, '#fffdf7') + line(`M${x - 11.5} 49L${x + 11.5} 49`, INK, 3.8);
    const zap = 'M18 18.5L15 10M33 18.5L36 10M67 18.5L64 10M82 18.5L85 10';
    return sticker(T(zap, '#ffcf33', 4.8), { rim: line(U, CREAM, W + RIM * 2), s: f(U, s) + f(U, c, about(48, 40, 0.965, 0.95)) + shine('M23 58Q26 74 38 81', 5, 0.65) + `<g>${tip(25.5)}${tip(74.5)}</g>` + line(U, INK, W) });
  },
  popper() {
    // 紅白條紋沿著球面彎；兩端剛好接在球的邊上，被輪廓蓋住
    const X = 39.5, Y = 62.5, R = 31.5, stripe = (y, h) => { const w = v => Math.sqrt(R * R - (v - Y) ** 2), a = w(y), b = w(y + h); return `M${n(X - a)} ${y}Q${X} ${y + 9} ${n(X + a)} ${y}A${R} ${R} 0 0 1 ${n(X + b)} ${y + h}Q${X} ${y + h + 9} ${n(X - b)} ${y + h}A${R} ${R} 0 0 1 ${n(X - a)} ${y}Z`; };
    return sticker(T('M62 34Q64 20 78 19', '#e6c08a', 4), O(poly([[44, 37, 4], [58, 24.5, 4], [74, 42, 4], [61, 55, 4]]), '#4cb8ff', { sh: '#1f7fd6', at: [55, 33, 0.85] }), O(C(X, Y, R), '#fffaf0', { sh: '#e4d3d8', at: [34, 50, 0.93], on: f(stripe(44, 11.5), '#ff4d5e') + f(stripe(67.5, 11.5), '#ff4d5e') + shine('M16.5 57Q18 48 24.5 42', 5, 0.85) }), O(star(81, 19, 15.5, 0.54, 3), '#ffcf33', { sh: '#ff9838', at: [81, 18, 0.82], w: 4 }));
  },
  cloud() {
    const d = 'M25 62C12 62 6 53 8 44C10 36 17 32 24 33C26 18 38 9 51 10C62 11 70 17 73 26C84 25 93 33 93 44C93 55 85 62 75 62Z';
    return sticker(O(d, '#8b99c4', { sh: '#6170a3', at: [47, 14, 0.96, 0.9], on: shine('M33 32Q36 21 48 19', 5, 0.6) }), O(poly([[47, 42, 3], [68, 42, 3], [59, 58, 2], [72, 58, 4], [41, 96, 4], [48, 71, 2], [34, 71, 4]]), '#ffcf33', { sh: '#ff9f2e', at: [46, 46, 0.9, 0.93] }));
  },
  rainbow() {
    const band = ['#ff4d5e', '#ffa02e', '#57cc5a', '#3f9dff'], r = i => 62 - i * 9.4, arc = q => `M${n(76 - q)} 92A${n(q)} ${n(q)} 0 0 1 76 ${n(92 - q)}`;
    const all = `M${76 - 66.7} 92A66.7 66.7 0 0 1 76 ${92 - 66.7}L76 ${n(92 - 29.1)}A29.1 29.1 0 0 0 ${n(76 - 29.1)} 92Z`;
    return sticker(O(all, band[0], { on: band.map((c, i) => `<path d="${arc(r(i))}" fill="none" stroke="${c}" stroke-width="9.8"/>`).join('') }), O(star(65, 38, 33, 0.54, 6, 8), '#ffd23f', { sh: '#ff9f2e', at: [62, 33, 0.92], on: '' }), eye(58.5, 38.5, 3.6), eye(72, 40, 3.6), line('M61.8 46.5Q64.5 49.8 68 47.3', INK, 3));
  },
};

// ───────── 其他 ─────────
const mono = s => wrap(`<g fill="none" stroke="currentColor" stroke-width="11" stroke-linecap="round" stroke-linejoin="round">${s}</g>`);
const sm = (d, w) => `<path d="${d}"${w ? ` stroke-width="${w}"` : ''}/>`, sf = (d, w = 5) => `<path d="${d}" fill="currentColor" stroke-width="${w}"/>`;
const speaker = sf('M13 40L27 40L46 23L46 77L27 60L13 60Z', 9);
const medal = (c, s, l, rib, num) => () => sticker(
  O(poly([[17, 6, 4], [41, 6, 4], [59, 42, 3], [36, 48, 3]]), rib, { sh: deep(rib), at: [20, 8, 0.92, 0.98] }), O(poly([[83, 6, 4], [59, 6, 4], [41, 42, 3], [64, 48, 3]]), rib, { sh: deep(rib), at: [62, 8, 0.9, 0.98] }),
  O(C(50, 64, 30.5), c, { sh: s, at: [45, 54, 0.93], on: f(C(50, 64, 21.5), l) + shine('M26 60Q28 50 35 44.5', 4, 0.85) }), line(num, INK, 7.4));
const DIGIT = { 1: 'M43.5 57L51.5 51.5L51.5 76.5', 2: 'M41.5 57.5C42 48.5 58 48.5 58 57.5C58 64 47 69 41.5 76L59 76', 3: 'M42 53.5C46 49.5 57.5 50 57 57C56.7 62 51 63 48.5 63C52 63 58.5 64 58.5 70C58.5 78 46 78.5 41.5 73.5' };
const ICON = {
  coin: () => sticker(O(C(53, 53, 41), '#e08a00', {}), O(C(48, 48, 41), '#ffc61a', { sh: '#f5a300', at: [43, 38, 0.95], on: f(C(48, 48, 31), '#ffdf5e') + shine('M15.5 45Q18 26 34 17.5', 4.4, 0.9), }), f(pawD(48, 50, 0.8), '#c97400')),
  crown: () => { const g = '#ffc61a', s = '#ef9400'; return sticker(O('M13 34Q11 28 17 29L33 42L46 18Q50 12 54 18L67 42L83 29Q89 28 87 34L80 80Q79 87 72 87L28 87Q21 87 20 80Z', g, { sh: s, at: [46, 40, 0.95, 0.93], on: f('M18 70L82 70L80 80Q79 87 72 87L28 87Q21 87 20 80Z', '#ffe07a') + line('M18 68.5L82 68.5', s, 3.6) + shine('M24 45L28 60', 4.4, 0.8) }), O(C(12, 27, 7.5), '#ff7eb6', { w: 4 }), O(C(88, 27, 7.5), '#ff7eb6', { w: 4 }), O(C(50, 13.5, 8), '#ff4d5e', { w: 4 }), f(C(50, 78.5, 5.4), '#ff4d5e') + f(C(33, 78.5, 4), '#4cb8ff') + f(C(67, 78.5, 4), '#4cb8ff')); },
  star: () => sticker(O(star(50, 53, 46, 0.55, 9), '#ffcf33', { sh: '#ff9f2e', at: [46, 46, 0.93], on: shine('M41 43L46 33', 5, 0.85) })),
  bolt: () => sticker(O(poly([[37, 6, 5], [73, 6, 5], [59, 38, 3], [82, 38, 6], [33, 95, 6], [45, 57, 3], [18, 57, 6]]), '#ffcf33', { sh: '#ff9f2e', at: [42, 22, 0.92, 0.95], on: shine('M40 17L31 46', 4.6, 0.8) })),
  stick: () => sticker(O('M10 72C10 60 26 56 50 56C74 56 90 60 90 72L90 78C90 90 74 94 50 94C26 94 10 90 10 78Z', '#4cb8ff', { sh: '#1f7fd6', at: [47, 60, 0.96, 0.84] }), f(C(50, 70, 20, 7), '#1d4fb8'), O(poly([[42.5, 34], [57.5, 34], [57.5, 72], [42.5, 72]], 5), '#e3e7f0', { sh: '#aab4cc', at: [44, 50, 0.7, 1] }), O(C(50, 27, 22), '#ff4d5e', { sh: '#c92a46', at: [44, 17, 0.92], on: shine('M36.5 26Q38 17 46 13.5', 5, 0.85) })),
  phone: () => sticker(O(box(5, 23, 90, 54, 13), '#46568a', { sh: '#303d6b', at: [47, 27, 0.98, 0.94] }), f(box(14, 31.5, 72, 37, 7), '#ffcf33'), f(C(33, 50, 12.5), '#303d6b') + f(C(34.5, 48, 7.4), CREAM), f(C(71, 45, 9), '#ff4d5e'), f(C(56, 59, 5.6), '#2f8df0')),
  bot: () => { const c = '#b9c6e4', s = '#8696c4', E = [[13, 44, 4], [16, 11, 7], [43, 28, 5]]; return sticker(T('M50 27L50 14', '#8696c4', 2), O(C(50, 11, 6.5), '#ffcf33', { w: 4 }), O(poly(E), c, { sh: s, at: [50, 30, 0.95] }), O(poly(mirror(E)), c, { sh: s, at: [50, 30, 0.95] }), O(box(6, 50, 16, 22, 6), '#ff9838'), O(box(78, 50, 16, 22, 6), '#ff9838'), O(box(13, 26, 74, 66, 24), c, { sh: s, at: [46, 32, 0.96, 0.94], on: shine('M23 47Q23 37 32 35', 4.4, 0.75) }), f(box(22, 43, 56, 37, 14), '#24315c'), line('M33 58.5Q38 50 43 58.5M57 58.5Q62 50 67 58.5', '#6ff0d0', 5.4) + line('M43.5 68.5Q50 74 56.5 68.5', '#6ff0d0', 4.6)); },
  medal1: medal('#ffc61a', '#e08a00', '#ffe07a', '#ff4d5e', DIGIT[1]),
  medal2: medal('#c6d2e6', '#8c9bbd', '#eef3fb', '#3d8bff', DIGIT[2]),
  medal3: medal('#e39a5c', '#b0632d', '#f8c899', '#3fcf6e', DIGIT[3]),
  // 單色（currentColor）
  paw: () => wrap(`<path d="${pawD(50, 53, 1.42)}" fill="currentColor"/>`),
  check: () => mono(sm('M17 53L40 76L83 28', 15)),
  back: () => mono(sm('M44 21L15 50L44 79M17 50L85 50', 14)),
  sound: () => mono(speaker + sm('M61 37Q70 50 61 63M75 23Q93 50 75 77', 9.5)),
  mute: () => mono(speaker + sm('M63 38L87 62M87 38L63 62', 10)),
  full: () => mono(sm('M16 37L16 16L37 16M63 16L84 16L84 37M84 63L84 84L63 84M37 84L16 84L16 63', 12.5)),
  clock: () => mono(sm(C(50, 57, 32), 11) + sm('M50 41L50 58L61 64', 9) + sm('M40 9L60 9', 11) + sm('M81 21L85 25', 11)),
};

// ───────── 設施（選單大圖示） ─────────
const G = (t, ...L) => L.flat().map(l => (l.s != null ? { rim: `<g transform="${t}">${l.rim}</g>`, s: `<g transform="${t}">${l.s}</g>` } : `<g transform="${t}">${l}</g>`));
const coinAt = (x, y, r, w = W) => [O(C(x + r * 0.11, y + r * 0.12, r), '#e08a00', { w }), O(C(x, y, r), '#ffc61a', { sh: '#f5a300', at: [x - r * 0.12, y - r * 0.25, 0.94], w, on: f(C(x, y, r * 0.74), '#ffdf5e') + shine(`M${n(x - r * 0.79)} ${n(y - r * 0.1)}Q${n(x - r * 0.72)} ${n(y - r * 0.55)} ${n(x - r * 0.34)} ${n(y - r * 0.74)}`, r * 0.11, 0.9) }), f(pawD(x, y + r * 0.05, r / 50), '#c97400')];
const burst = (x, y, R, m, k = 0.66, r = 3, rot = 0) => poly(Array.from({ length: m * 2 }, (_, i) => { const a = (i * 180 / m - 90 + rot) * Math.PI / 180, q = i % 2 ? R * k : R; return [x + Math.cos(a) * q, y + Math.sin(a) * q, r]; }));
const twinkle = (x, y, r) => O(burst(x, y, r, 4, 0.42, 1.6), '#fffdf7', { w: 3.8 });
const drop = (x, y, r, rot = 0, c = '#8fdcff') => G(`rotate(${rot} ${x} ${y})`, O(`M${x} ${n(y - r * 1.5)}C${n(x + r * 0.5)} ${n(y - r * 0.7)} ${x + r} ${n(y - r * 0.2)} ${x + r} ${n(y + r * 0.25)}A${r} ${r} 0 0 1 ${x - r} ${n(y + r * 0.25)}C${x - r} ${n(y - r * 0.2)} ${n(x - r * 0.5)} ${n(y - r * 0.7)} ${x} ${n(y - r * 1.5)}Z`, c, { w: 3.8 }));
const GAME = {
  tour() {
    const X = 50, Y = 45, R = 31.5, P = i => { const a = (i * 60 - 90) * Math.PI / 180; return [n(X + Math.cos(a) * R), n(Y + Math.sin(a) * R)]; };
    const cs = [['#ff4d5e', '#c92a46'], ['#ffcf33', '#ef9400'], ['#57cc5a', '#2f9a45'], ['#4cb8ff', '#1f7fd6'], ['#8f6bff', '#6238cf'], ['#ff7eb6', '#d94b8b']];
    return sticker(O(C(X, Y, R), '#cfeaff', { w: 13 }), line(C(X, Y, R), '#fffaf0', 4.6), line([0, 1, 2].map(i => `M${P(i).join(' ')}L${P(i + 3).join(' ')}`).join(''), INK, 3.8),
      T(`M${X} ${Y}L27 88M${X} ${Y}L73 88`, '#ff4d5e', 5), O(box(13, 84, 74, 11, 5), '#ffcf33', { sh: '#ef9400', at: [48, 84, 0.98, 0.7] }),
      cs.map(([c, sh], i) => { const [x, y] = P(i); return O(C(x, y, 8.6), c, { sh, at: [x - 2, y - 4, 0.86], w: 4, on: f(C(x - 2.6, y - 3.2, 2.5, 1.9, -30), '#fffdf7') }); }), O(star(X, Y, 11.5, 0.56, 2.6), '#ffcf33', { sh: '#ff9f2e', at: [X - 1, Y - 2, 0.85], w: 4 }));
  },
  rain: () => sticker(T('M29 12L29 27M45 19L45 29', '#ffe07a', 4), T('M66 10L66 14M80 10L80 19', '#ffe07a', 4), coinAt(73, 43, 17, 4.2), coinAt(80, 81, 12, 4.2), coinAt(34, 64, 26)),
  crown() {
    const g = '#ffc61a', s = '#ef9400', d = 'M21 38Q19 31 25 33L37 43L47 23Q50 18 53 23L63 43L75 33Q81 31 79 38L74 70Q73 75 67 75L33 75Q27 75 26 70Z';
    return sticker(O('M16 65Q50 58 84 65Q94 63 92.5 71Q88.5 79 92.5 86Q94 94.5 84 92.5Q50 97 16 92.5Q6 94.5 7.5 86Q11.5 79 7.5 71Q6 63 16 65Z', '#a26bff', { sh: '#6f3fd6', at: [48, 64, 0.97, 0.88], on: shine('M17 73Q20 71.5 25 71', 4.4, 0.6) }),
      O(d, g, { sh: s, at: [46, 42, 0.95, 0.93], on: f('M24 61L76 61L74 70Q73 75 67 75L33 75Q27 75 26 70Z', '#ffe07a') + line('M24 60L76 60', s, 3.4) + shine('M29.5 44L32 54', 4.2, 0.85) }),
      O(C(20.5, 30, 6.4), '#ff7eb6', { w: 4 }), O(C(79.5, 30, 6.4), '#ff7eb6', { w: 4 }), O(C(50, 17, 7.6), '#ff4d5e', { w: 4, on: f(C(47.6, 14.6, 2.3, 1.8, -30), '#fffdf7') }), f(C(50, 67.6, 4.4), '#ff4d5e') + f(C(37, 67.6, 3.4), '#4cb8ff') + f(C(63, 67.6, 3.4), '#4cb8ff'),
      twinkle(30, 13, 9), twinkle(74, 13.5, 7), twinkle(87, 50, 7.6));
  },
  mill() {
    // 橫桿水平畫好再整根轉一點角度
    const bar = box(5.5, 58, 89, 15, 7.4), stripes = [11, 32, 53, 74].map(x => `M${x + 6} 58L${x + 17} 58L${x + 11} 73L${x} 73Z`).join('');
    const jx = 29, jy = 27;
    return sticker(O('M8 80C8 70 26 66 50 66C74 66 92 70 92 80L92 84C92 92 74 96 50 96C26 96 8 92 8 84Z', '#5fd6b7', { sh: '#2a9d85', at: [48, 68, 0.97, 0.8] }),
      O(box(40, 50, 22, 34, 8), '#4cb8ff', { sh: '#1f7fd6', at: [44, 52, 0.84, 0.97] }), G('rotate(-7 50 65)', O(bar, '#fffaf0', { sh: '#e4d3d8', at: [50, 58, 1, 0.8], on: f(stripes, '#ff4d5e') })), O(C(51, 49, 9.5), '#8f6bff', { sh: '#6238cf', at: [48, 45, 0.88], on: f(C(48, 45.6, 2.8, 2.1, -30), '#fffdf7') }),
      T('M65 17Q83 17 84 35', '#ffcf33', 4.4), O(poly([[75.5, 34, 3], [92.5, 34, 3], [84, 47, 3]]), '#ffcf33', { w: 4 }),
      // 跳起來的小鴨
      T(`M${jx - 6} ${jy + 14}L${jx - 8} ${jy + 18}M${jx + 6} ${jy + 14}L${jx + 8} ${jy + 18}`, '#ff9434', 3.4), O(C(jx - 17, jy + 1, 8, 5, 40), '#ffd935', { w: 4 }), O(C(jx + 17, jy + 1, 8, 5, -40), '#ffd935', { w: 4 }), O(`M${jx - 5} ${jy - 12}C${jx - 10} ${jy - 17} ${jx - 6} ${jy - 22} ${jx - 1} ${jy - 18}C${jx + 1} ${jy - 23} ${jx + 8} ${jy - 20} ${jx + 5} ${jy - 12}Z`, '#ffd935', { w: 4 }),
      O(C(jx, jy, 16.5, 15.5), '#ffd935', { sh: '#f3ae1c', at: [jx - 2, jy - 6, 0.93], on: f(C(jx - 11, jy + 3.5, 3.2, 2.3) + C(jx + 11, jy + 3.5, 3.2, 2.3), '#ff9470') }), eye(jx - 7.5, jy - 3, 3.5), eye(jx + 7.5, jy - 3, 3.5), O(`M${jx - 8} ${jy + 4}Q${jx} ${jy - 1} ${jx + 8} ${jy + 4}Q${jx} ${jy + 11} ${jx - 8} ${jy + 4}Z`, '#ff9434', { w: 3.2 }).s);
  },
  paint() {
    const S = 31, tile = (x, y, c) => O(box(x, y, S, S, 7), c, { sh: deep(c, 0.3), at: [x + S * 0.45, y + 2, 0.95, 0.9], on: shine(`M${x + 7} ${y + 13}L${x + 7} ${y + 8.5}Q${x + 7} ${y + 7} ${x + 8.5} ${y + 7}L${x + 13} ${y + 7}`, 3.6, 0.6) });
    const pk = '#ff6fb5', brush = G('translate(-9 6) rotate(38 58 58)', O(box(52, -5, 12, 29, 6), '#ffcf33', { sh: '#ef9400', at: [55, 0, 0.78, 1] }), O(box(45.5, 18, 25, 13, 3.4), '#e3e7f0', { sh: '#aab4cc', at: [50, 20, 0.82, 1] }), O('M44 31L72 31C74 42 72 49 67 53C63 56.5 60 58 58 63C56 58 53 56.5 49 53C44 49 42 42 44 31Z', '#fff3dc', { sh: '#e6c08a', at: [53, 31, 0.92, 1], on: f('M42.8 42Q46.5 47 51 42Q56 37 61 42Q66 47 73.2 42C73 47.5 71 50 67 53C63 56.5 60 58 58 63C56 58 53 56.5 49 53C45 50 43 47.5 42.8 42Z', pk) }));
    return sticker(tile(6, 26, '#3d8bff'), tile(39.5, 26, '#ffc928'), tile(6, 59.5, '#3fcf6e'), tile(39.5, 59.5, '#ff4d4d'),
      G('translate(9 6)', O('M19 68C13 61 19 55 27 58C30 51 41 51 44 57C53 53 62 58 57 66C64 71 59 80 50 77C47 85 36 86 33 79C24 83 14 77 19 68Z', pk, { sh: '#d94b8b', at: [36, 58, 0.95, 0.92], w: 4.2, on: shine('M25.5 68Q26.5 64.5 30.5 63.5', 4, 0.8) })), brush);
  },
  bomb: () => sticker(O(burst(75, 26, 20.5, 8, 0.52, 2, 12), '#ffcf33', { sh: '#ff9838', at: [75, 26, 0.72] }), O(burst(17, 78, 14.5, 7, 0.52, 1.8, 8), '#ffcf33', { sh: '#ff9838', at: [17, 78, 0.7], w: 4 }), T('M46 84Q55 87 62 84Q71 80 77 88', '#ff9aa0', 3), O(poly([[46, 72, 3], [56.5, 87, 4], [35.5, 87, 4]]), '#ff4d4d', { sh: '#b3202a', at: [44, 75, 0.8], w: 4.2 }),
    O('M46 9C69 9 81 25 81 43C81 62 63 78 46 78C29 78 11 62 11 43C11 25 23 9 46 9Z', '#ff4d4d', { sh: '#c4263a', at: [40, 24, 0.94], on: shine('M20.5 37Q22 23 34 18', 6, 0.9) + f(C(23, 54, 5.6, 3.8) + C(69, 54, 5.6, 3.8), '#ff9aa0') }),
    eye(33, 44, 6.2), eye(59, 44, 6.2), line('M25 34.5L36 30.5M67 34.5L56 30.5', INK, 3.8), line('M35.5 60.5Q39 56 42.5 60.5T49.5 60.5T56.5 60.5', INK, 3.8), drop(74.5, 25, 5.6, 12)),
  ring() {
    const ball = (x, y, c, dir) => { const k = x + dir * 2; return [O(C(x, y, 16), c, { sh: deep(c, 0.34), at: [x - 3, y - 8, 0.92], on: shine(`M${n(x - 10)} ${y - 1}Q${n(x - 9.5)} ${y - 7.5} ${n(x - 4.5)} ${y - 10}`, 3.6, 0.8) }), line(`M${k - 7} ${y - 4}L${k - 2.6} ${y - 1}L${k - 7} ${y + 2}M${k + 7} ${y - 4}L${k + 2.6} ${y - 1}L${k + 7} ${y + 2}M${k - 3} ${y + 8}Q${k} ${y + 5} ${k + 3} ${y + 8}`, INK, 3.2)]; };
    return sticker(O('M12 63Q3 66 4.8 75C5 89 26 95.5 50 95.5C74 95.5 95 89 95.2 75Q97 66 88 63Q70 56 50 56Q30 56 12 63Z', '#3fa9ff', { sh: '#1f7fd6', at: [48, 60, 0.98, 0.9], on: line('M11 78Q16 74 21 79M79 79Q84 74 89 78M36 90.5Q43 86.5 50 90.5T64 90.5', '#c9ecff', 4) }),
      O('M17 62C17 53 31 49 50 49C69 49 83 53 83 62L83 70C83 79 69 83 50 83C31 83 17 79 17 70Z', '#8f6bff', { sh: '#6238cf', at: [46, 60, 0.96, 1] }), O(C(50, 62, 33, 12.4), '#5fd6b7', { on: `<path d="${C(50, 63, 21, 6.8)}" fill="#a4f0da" stroke="#ffcf33" stroke-width="3.6"/>` }),
      drop(8.5, 48, 5, -30), drop(91.5, 48, 5, 30), O(burst(50, 29, 23, 8, 0.55, 2, 22.5), '#ffcf33', { sh: '#ff9838', at: [50, 29, 0.72], on: f(burst(50, 27, 11, 8, 0.5, 1, 22.5), '#fffdf7') }), ball(31, 44, '#ff4d4d', 1), ball(69, 44, '#3d8bff', -1));
  },
};

// ───────── 第二輪：新道具、寶箱、武器、三個新設施 ─────────
// 多個粗線段融合成一塊軟膠（手指、泡泡葉子）：parts = [[路徑, 粗細], …]，一起描邊再一起上色，接縫看不到
const blob = (parts, c, { sh = deep(c), on = '', w = W, dx = -1.6, dy = -1.8 } = {}) => { const P = (k, col) => parts.map(([d, t]) => line(d, col, t + k)).join(''); return { rim: P(w * 2 + RIM * 2, CREAM), s: P(w * 2, INK) + P(0, sh) + `<g transform="translate(${dx} ${dy})">${P(-3.4, c)}</g>` + on }; };
const heart = (x, y, r) => `M${x} ${n(y)}C${n(x - r * 0.5)} ${n(y - r * 0.55)} ${n(x - r * 1.05)} ${n(y - r * 0.8)} ${n(x - r)} ${n(y - r * 1.4)}C${n(x - r * 0.95)} ${n(y - r * 2.05)} ${n(x - r * 0.2)} ${n(y - r * 2.1)} ${x} ${n(y - r * 1.6)}C${n(x + r * 0.2)} ${n(y - r * 2.1)} ${n(x + r * 0.95)} ${n(y - r * 2.05)} ${n(x + r)} ${n(y - r * 1.4)}C${n(x + r * 1.05)} ${n(y - r * 0.8)} ${n(x + r * 0.5)} ${n(y - r * 0.55)} ${x} ${n(y)}Z`;
const donut = (x, y, r, w = W) => {
  const hole = C(x, y - r * 0.06, r * 0.32, r * 0.28), ice = fluff(x, y - r * 0.06, r * 0.78, r * 0.72, 9), sp = [[-0.62, -0.1, 60], [-0.3, -0.62, -20], [0.32, -0.6, 40], [0.64, -0.12, -50], [0.38, 0.42, 15], [-0.36, 0.42, -40]], col = ['#ffcf33', '#4cb8ff', '#fffdf7'];
  return O(C(x, y, r), '#e9a854', { sh: '#c67d32', at: [x - r * 0.1, y - r * 0.3, 0.95], w, on: f(ice, '#ff7eb6') + sp.map(([a, b, q], i) => { const X = x + a * r, Y = y + b * r, k = r * 0.1, t = q * Math.PI / 180; return line(`M${n(X - Math.cos(t) * k)} ${n(Y - Math.sin(t) * k)}L${n(X + Math.cos(t) * k)} ${n(Y + Math.sin(t) * k)}`, col[i % 3], r * 0.13); }).join('') + f(hole, CREAM) + line(hole, INK, w * 0.9) });
};
// 充氣槌：槌頭在上、握柄往下（呼叫端用 G 轉角度）。q 是線寬補償：縮小使用時傳大一點
const hammerArt = (gold, q = 1, len = 48) => {
  const w = W * q, [c, sh, cap, capS, h, hS] = gold ? ['#ffc61a', '#ef9400', '#ffe07a', '#ffc61a', '#ffc61a', '#ef9400'] : ['#ff4d5e', '#c92a46', '#ffcf33', '#ef9400', '#4cb8ff', '#1f7fd6'];
  return [O(box(43, 48, 14, len, 7), h, { sh: hS, at: [46, 60, 0.74, 1], w }), O(box(18, 12, 64, 42, 12), c, { sh, at: [48, 14, 1, 0.86], w }), O(box(9, 8, 17, 50, 8.5), cap, { sh: capS, at: [14, 14, 0.84, 0.94], w }), O(box(74, 8, 17, 50, 8.5), cap, { sh: capS, at: [79, 14, 0.84, 0.94], w }), f(star(50, 33.5, 14.5, 0.54, 2.6), '#fffdf7') + shine('M33 20L43 20', 4.4, 0.75)];
};
// 玩具水槍：槍口朝右
const gunArt = (q = 1) => { const w = W * q; return [
  O(box(27, 14, 38, 27, 12), '#7fd4ff', { sh: '#3fa9ff', at: [43, 16, 0.96, 0.82], w, on: shine('M36 25Q37 21 42 20.5', 4.4, 0.9) }), O(box(76, 40, 18, 16, 5), '#ff9838', { sh: '#e06a1c', at: [82, 41, 1, 0.72], w }),
  O(poly([[17, 54, 5], [44, 54, 3], [39, 90, 8], [13, 90, 8]]), '#57cc5a', { sh: '#2f9a45', at: [22, 60, 0.86, 0.97], w }), O(box(47, 56, 11, 18, 4.5), '#ff9838', { w }), O(box(9, 35, 72, 27, 12), '#57cc5a', { sh: '#2f9a45', at: [44, 37, 0.98, 0.82], w, on: f(box(48, 43, 22, 9.5, 4.6), '#ffcf33') + shine('M20 45L34 45', 4.4, 0.7) })]; };
const bang = (x, y, r = 16, rot = 10) => O(burst(x, y, r, 8, 0.54, 2, rot), '#ffcf33', { sh: '#ff9838', at: [x, y, 0.72], w: 4 });
// 寶箱：兩種共用外形，顏色與正面圖案不同
const chestArt = (front, lid, side, on) => [
  O(box(12, 46, 76, 46, 8), side, { on: front }), O('M8 48L8 38C8 22 19 13 33 13L67 13C81 13 92 22 92 38L92 48Q92 52 88 52L12 52Q8 52 8 48Z', side, { on: lid }), on];

Object.assign(ITEM, {
  splash: () => sticker(T('M10 52L10 61M20 77L17 84M85 71L88 77', '#8fdcff', 4.4), O(poly([[63, 21, 3], [75, 5, 5], [88, 19, 5], [72, 30, 3]], 4), '#4cb8ff', { sh: '#1f7fd6', at: [70, 14, 0.8] }),
    O('M68 25C83 36 87 57 75 73C62 90 38 92 26 78C13 63 18 41 35 31C46 24 58 20 68 25Z', '#4cb8ff', { sh: '#1f7fd6', at: [44, 38, 0.94], on: f('M20 60Q31 52 42 59T63 58T83 52C84 60 81 67 75 73C62 90 38 92 26 78C21 72 19 66 20 60Z', '#2f8df0') + shine('M29.5 51Q32 42 41 37', 6, 0.9) + f(C(50.5, 34, 3.4), CREAM) })),
  pie: () => sticker(G('rotate(-9 50 55)', O(poly([[13, 64, 3], [87, 64, 3], [75, 91, 7], [25, 91, 7]]), '#cfd8ea', { sh: '#94a2c4', at: [44, 66, 0.96, 0.8] }), O(fluff(50, 63, 40, 7.5, 13), '#eeb364', { sh: '#c97f37', at: [48, 56, 0.98, 0.8] }),
    O('M17 60C11 51 18 42 27 43C26 32 36 25 45 28C50 21 60 24 61 31C71 30 77 37 74 44C84 44 89 52 83 60C74 67 26 67 17 60Z', '#fffdf6', { sh: '#d5d8ea', at: [47, 30, 0.96, 0.92], on: line('M35 46Q45 53 57 45', '#d5d8ea', 4.4) }), O(C(50, 18, 11.5), '#ff4d5e', { sh: '#cc2a45', at: [46, 12, 0.9], on: f(C(45.6, 14, 3.4, 2.6, -30), '#fffdf7') }))),
  hand: () => sticker(blob([['M55 66C54 84 36 74 32 83C29 91 20 91 12 88', 8]], '#a6e84f', { dx: 0, dy: 0 }), blob([['M46 55L24 48', 15], ['M48 40L37 20', 15.5], ['M60 38L61 14', 15.5], ['M71 44L83 25', 15.5], ['M52 48L66 48L62 56L56 56Z', 27]], '#a6e84f', { sh: '#5fb23a', on: f(C(59, 53, 13, 10.5), '#d6f8a0') + shine('M35 18.5L38 24', 4.4, 0.9) + shine('M59 14L59 20', 4.4, 0.9) + shine('M82 25L79 30', 4.4, 0.9) })),
  giant: () => sticker(O(poly([[50, 4, 5], [79, 33, 5], [62, 33, 2], [62, 56, 2], [38, 56, 2], [38, 33, 2], [21, 33, 5]]), '#ffcf33', { sh: '#ff9f2e', at: [47, 20, 0.92, 0.94] }), O('M11 58C11 50 28 46 50 46C72 46 89 50 89 58L89 83C89 91 72 95 50 95C28 95 11 91 11 83Z', '#ff4d5e', { sh: '#c92a46', at: [46, 66, 0.95, 1], on: shine('M20 71L20 80', 5, 0.7) }), O(C(50, 57, 39, 10.6), '#e3e7f0', { sh: '#aab4cc', at: [50, 54, 0.9, 0.8] }), f(C(50, 80.5, 14.5, 12), '#fffaf0') + f(pawD(50, 81.5, 0.36), '#c92a46')),
  x2: () => sticker(T('M46 50Q47 74 34 89', '#2f9a45', 4.4), [0, 90, 180, 270].map(a => G(`rotate(${a - 8} 46 42)`, O(heart(46, 40, 17.5), '#5fd35a', { sh: '#2f9a45', at: [44, 14, 0.93], on: line('M46 36L46 24', '#2f9a45', 3.6) }))).flat(), blob([['M53 71L66 84M66 71L53 84', 7], ['M74 67C75 55 92 55 91 67C90 75 77 81 74 88L92 88', 7]], '#ffcf33', { sh: '#ffcf33', dx: 0, dy: 0 })),
  jackpot: () => sticker(T('M41 67L41 84M58 67L58 90', '#ffe07a', 5), T('M16 83L16 90M83 83L83 86', '#ffe07a', 5), coinAt(16, 58, 15, 4.4), coinAt(82, 55, 15, 4.4), coinAt(49, 30, 26)),
});
// Buff（撿到馬上生效）：金邊圓章底；丟的、放的沒有底
export const BUFF_ICONS = ['cookie', 'gum', 'magnet', 'giant', 'x2', 'jackpot', 'rainbow'];
const buffBadge = svg => { const d = C(50, 50, 45), inner = svg.slice(svg.indexOf('>') + 1, -6); return wrap(line(d, CREAM, W + RIM * 2) + f(d, '#ffc61a') + f(C(50, 50, 38), '#7650ea') + f('M12 50A38 38 0 0 1 88 50Q50 34 12 50Z', '#9474ff') + line(d, INK, W) + `<g transform="translate(12.5 12.5) scale(.75)">${inner}</g>`); };
/** 道具圖示（theme.js 的 ITEMS）。Buff 類自動加金邊圓章底。 */
export const itemIcon = id => { const s = (Object.hasOwn(ITEM, id) ? ITEM[id] : ICON.star)(); return BUFF_ICONS.includes(id) ? buffBadge(s) : s; };

Object.assign(ICON, {
  chest: () => { const st = (y, h) => [24, 56].map(x => f(`M${x} ${y}h16v${h}h-16z`, '#3d8bff')).join(''); return sticker(chestArt(st(46, 46) + f('M12 82h76v10h-76z', INK, ' opacity=".2"'), st(13, 40) + f('M8 44h84v8h-84z', INK, ' opacity=".2"') + shine('M17 33Q19 24 28 21', 4.6, 0.8), '#ff4d5e', blob([['M36 40C36 22 64 22 64 40C64 51 50 50 50 62M50 77L50.1 77', 9]], '#ffcf33', { sh: '#ffcf33', dx: 0, dy: 0 }))); },
  chestgold: () => sticker(G('translate(7 12) scale(.86)', T('M23 2L20 -3M50 -1L50 -5M77 2L80 -3', '#ffe07a', 4), chestArt(f('M12 80h76v12h-76z', '#ef9400') + f('M12 46h76v10h-76z', '#fff3b0'), f('M8 43h84v9h-84z', '#ef9400') + shine('M17 33Q19 24 28 21', 4.6, 0.9), '#ffc61a', [O(star(50, 53, 24, 0.55, 4), '#fffdf7', { sh: '#ffe07a', at: [47, 46, 0.86] })]).flat())),
  hammer: () => sticker(G('translate(-3.5 6) rotate(32 50 50) translate(10 8.5) scale(.81)', hammerArt(false, 1.14))),
  goldhammer: () => sticker(G('translate(-3.5 6) rotate(32 50 50) translate(10 8.5) scale(.81)', hammerArt(true, 1.14)), twinkle(17, 63, 9), twinkle(82, 83, 8)),
  gun: () => sticker(G('translate(-3 8) scale(.87)', gunArt(1.1)), T('M85 34L89 30M88 50.5L90 50.5M85 67L89 71', '#8fdcff', 3.4)),
  glove: () => sticker(T('M22 78L16 64L36 74L28 54L48 64L41 46', '#cfd8ea', 4.4), G('rotate(45 18 82)', O(box(4, 74, 28, 15, 6.5), '#4cb8ff', { sh: '#1f7fd6', at: [14, 74, 0.98, 0.76] })), G('translate(8.5 1.5) rotate(-45 58 42) translate(6 4) scale(.86)', O('M47 24C52 12 70 10 82 16C95 23 98 40 94 53C90 66 74 70 60 67C51 66 46 62 46 56Z', '#ff4d5e', { sh: '#c92a46', at: [62, 26, 0.94], on: shine('M66 22Q73 19 80 22.5', 5, 0.8), w: 5.2 }), O('M46 28C54 20 73 24 74 35C75 45 60 49 47 46Z', '#ff4d5e', { sh: '#e23a50', at: [56, 28, 0.92], w: 5.2 }), O(box(32, 21, 17, 48, 6), '#fffaf0', { sh: '#d5d8ea', at: [36, 28, 0.84, 0.95], w: 5.2 }))),
  nitro: () => sticker(G('translate(5 5.5) rotate(14 50 50) scale(.89)', O(box(41, 13, 18, 18, 4), '#cfd8ea', { sh: '#94a2c4', at: [44, 14, 0.8, 1] }), O(box(31, 4, 38, 12, 5), '#ff4d5e', { sh: '#c92a46', at: [46, 5, 0.97, 0.72] }), O('M24 48C24 33 36 27 50 27C64 27 76 33 76 48L76 84Q76 96 64 96L36 96Q24 96 24 84Z', '#3d8bff', { sh: '#1d4fb8', at: [45, 40, 0.94, 0.97], on: shine('M32.5 46Q33 40 38 37', 5, 0.85) }), O('M51 41C52 51 67 56 65 71C64 82 57 87 50 87C42 87 35 81 35 72C35 65 39 61 41 56C44 58 45 60 46 62C50 56 48 48 51 41Z', '#ff9838', { w: 4, on: f('M50 64C52 69 57 71 57 77C57 82 54 84 50 84C46 84 43 81 43 77C43 72 48 70 50 64Z', '#ffe07a') }))),
  flag: () => { const X = i => 19 + i * 18, Y = (i, j) => 14 + j * 17 + [0, 5.5, 4, 0, 3][i], q = []; for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) if ((i + j) % 2 === 0) q.push(`M${X(i)} ${Y(i, j)}L${X(i + 1)} ${Y(i + 1, j)}L${X(i + 1)} ${Y(i + 1, j + 1)}L${X(i)} ${Y(i, j + 1)}Z`);
    const top = [0, 1, 2, 3, 4].map(i => `${X(i)} ${Y(i, 0)}`), bot = [4, 3, 2, 1, 0].map(i => `${X(i)} ${Y(i, 3)}`); return sticker(O(`M${top.join('L')}L${bot.join('L')}Z`, '#fffdf7', { on: f(q.join(''), '#2b3557') }), T('M17 14L17 89', '#ffcf33', 5), O(C(17, 13, 6.8), '#ff4d5e', { w: 4 })); },
  food: () => sticker(donut(50, 50, 43)),
  fist: () => sticker(G('translate(8 11) scale(.84)', T('M8 23L3 19M26 5L23 0M92 23L97 19M74 5L77 0', '#ffcf33', 4.4), O('M33 62L67 62L70 90Q70 95 65 95L35 95Q30 95 30 90Z', '#fff3e6', { sh: '#efc9c4', at: [46, 70, 0.92, 1] }), O('M50 17C57 11 68 14 70 22C80 22 86 32 83 42C87 58 72 74 50 74C28 74 13 58 17 42C14 32 20 22 30 22C32 14 43 11 50 17Z', '#fff3e6', { sh: '#efc9c4', at: [47, 30, 0.95, 0.94], on: f(C(50, 57, 13, 9.5) + C(29, 44, 5.6, 6.6, -18) + C(43, 38, 5.6, 6.8, -5) + C(57, 38, 5.6, 6.8, 5) + C(71, 44, 5.6, 6.6, 18), '#ff8fa3') + line('M30 22Q33 25 33.5 29M50 17L50 25M70 22Q67 25 66.5 29', INK, 3.8) }))),
});

Object.assign(GAME, {
  kart() {
    const wheel = (x, y, r) => [O(C(x, y, r), '#3b4568', { sh: '#262f50', at: [x - 2, y - 4, 0.9] }), O(C(x, y, r * 0.48), '#ffcf33', { w: 3.6 })];
    return sticker(T('M10 35L18 35M10 51L15 51', '#8fdcff', 4), O(poly([[13, 58, 4], [30, 58, 4], [30, 71, 4], [13, 71, 4]]), '#cfd8ea', { sh: '#94a2c4', at: [20, 58, 1, 0.7], w: 4 }),
      // 柯基駕駛
      O(poly([[29, 23, 3], [30, 3, 5], [46, 14, 4]]), '#f79c3f', { w: 4.2 }), O(poly([[67, 23, 3], [66, 3, 5], [50, 14, 4]]), '#f79c3f', { w: 4.2 }), O(C(48, 29, 21, 19), '#f79c3f', { sh: '#dc7a2a', at: [46, 20, 0.94], on: f('M46 8L54 8L55 23C61 27 69 31 71 38L64 50L38 50L31 40C35 31 44 29 45 23Z', '#fffaf0') }), eye(40, 28, 3.8), eye(60, 28, 3.8), f(C(50.5, 34.5, 4, 2.9), INK) + line('M44.5 39.5Q47.5 43 50.5 39.5Q53.5 43 56.5 39.5', INK, 2.8),
      T('M72 41L66 56', '#cfd8ea', 3.4), O('M22 60C22 52 27 49 34 50L60 53C68 49 78 51 85 57C93 61 97 66 96 73Q95 80 87 80L27 80Q19 80 19 72Z', '#ff4d5e', { sh: '#c92a46', at: [54, 54, 0.98, 0.82], on: f('M79 53h7l12 28h-8z', '#fffaf0') + shine('M32 58L44 59.5', 4.6, 0.75) }), wheel(30, 78, 16), wheel(78, 79, 14.5));
  },
  run() {
    const g = '#92d94f', gs = '#62b53c', X = 35, Y = 32, hurdle = box(12, 58, 60, 13, 5), st = [17, 37, 57].map(x => f(`M${x + 4} 57h10l-4 15h-10z`, '#ff4d5e')).join('');
    return sticker(O(box(5.5, 82, 89, 12.5, 6), '#8f6bff', { sh: '#6238cf', at: [50, 83, 1, 0.7] }), T('M22 67L22 84M62 67L62 84', '#cfd8ea', 4), O(hurdle, '#fffaf0', { on: st }),
      blob([[`M${X - 13} ${Y + 10}L${X - 19} ${Y + 15}M${X + 13} ${Y + 10}L${X + 21} ${Y + 12}`, 7]], g, { sh: g, dx: 0, dy: 0, w: 4.2 }),
      (() => { const all = [C(X, Y, 20.5, 16), C(X - 10.5, Y - 14.5, 9), C(X + 10.5, Y - 14.5, 9)].join(''); return { rim: line(all, CREAM, 8.8 + RIM * 2), s: line(all, INK, 8.8) + f(all, gs) + `<g transform="translate(-.8 -1.6)">${f(C(X, Y, 19.4, 14.6) + C(X - 10.5, Y - 14, 8) + C(X + 10.5, Y - 14, 8), g)}</g>` + f(C(X - 10, Y - 14.5, 6.4) + C(X + 10, Y - 14.5, 6.4), '#fffdf7') + f(C(X - 8.8, Y - 14.2, 4, 4.5) + C(X + 11.2, Y - 14.2, 4, 4.5), INK) + f(C(X - 10, Y - 16, 1.5) + C(X + 10, Y - 16, 1.5), '#fffdf7') + f(C(X - 14.5, Y + 2, 3.4, 2.4) + C(X + 14.5, Y + 2, 3.4, 2.4), '#ff9d8c') + f(`M${X - 9} ${Y}Q${X} ${Y + 4} ${X + 9} ${Y}Q${X + 7} ${Y + 10} ${X} ${Y + 10}Q${X - 7} ${Y + 10} ${X - 9} ${Y}Z`, '#8a2f45') + line(`M${X - 9} ${Y}Q${X} ${Y + 4} ${X + 9} ${Y}Q${X + 7} ${Y + 10} ${X} ${Y + 10}Q${X - 7} ${Y + 10} ${X - 9} ${Y}Z`, INK, 3) }; })(), twinkle(81, 13, 8), donut(77.5, 41, 16.5, 4.2));
  },
  brawl: () => sticker(O(burst(52, 48, 45, 10, 0.72, 2.6), '#ffcf33', { sh: '#ff9838', at: [52, 48, 0.86] }), G('translate(31 31) rotate(-47) scale(.6) translate(-50 -33)', hammerArt(false, 1.45, 108)), G('translate(57 57) rotate(-33) scale(.7) translate(-50 -50)', gunArt(1.3))),
});

// ───────── 第三輪：水果、水球迷宮、水果地板、彈珠足球 ─────────
// 六種水果：輪廓刻意差很多（心形圓＋葉、正圓切面、彎月、葫蘆、三顆正三角、倒三角一大串），會縮小貼在 3D 浮板上
const leaf = (x, y, rot, k = 1, w = W) => G(`translate(${x} ${y}) rotate(${rot}) scale(${k})`, O('M0 0C4 -14 20 -18 32 -10C28 4 12 10 0 0Z', '#5fd35a', { sh: '#2f9a45', at: [16, -14, 0.94, 0.88], w: w / k }));
const FRUIT = {
  apple: () => [T('M50 35Q49 22 42 13', '#a5673a', 4.6), leaf(52, 25, -8, 1.02), O('M50 35C62 24 90 27 90 54C90 77 73 94 61 94C56 94 54 91 50 91C46 91 44 94 39 94C27 94 10 77 10 54C10 27 38 24 50 35Z', '#ff4d4d', { sh: '#c4263a', at: [44, 44, 0.94], on: shine('M22 58Q21 44 32 39.5', 6.4, 0.9) })],
  orange: () => { const seg = i => { const a = (i * 60 - 90) * Math.PI / 180, p = (r, d) => [50 + Math.cos(a + d) * r, 50 + Math.sin(a + d) * r]; return poly([[...p(7, 0), 2], [...p(32, -0.46), 6], [...p(33.5, 0), 9], [...p(32, 0.46), 6]]); }; return [O(C(50, 50, 43), '#ff9526', { sh: '#e06a1c', at: [46, 42, 0.95], on: f(C(50, 50, 34.5), '#fff3d0') + [0, 1, 2, 3, 4, 5].map(i => f(seg(i), '#ffa63d')).join('') + shine('M13.6 44Q17 26 31 18', 4, 0.75) })]; },
  banana: () => [O('M69 9Q76 4 83 9L83 19C98 55 70 92 26 89Q12 88 9 79Q7 71 16 69C48 70 66 48 69 22Z', '#ffd935', { sh: '#efa51a', at: [58, 40, 0.97, 0.93], on: f('M69 20L69 9Q76 4 83 9L83 18Z', '#8a5a34') + f('M19 69L16 69Q7 71 9 79Q11.5 86.5 20 88.4Z', '#8a5a34') + line('M80 27C82 54 60 76 27 79', '#e39a17', 4.4) + shine('M69 45Q61 60 45 67', 5, 0.85) })],
  pear: () => [T('M51 21Q51 14 57 10.5', '#a5673a', 4.6), leaf(49, 21, 198, 0.86), O('M50 17C65 17 69 30 70 41C72 52 86 57 86 73C86 88 70 95 50 95C30 95 14 88 14 73C14 57 28 52 30 41C31 30 35 17 50 17Z', '#7fd348', { sh: '#4b9f35', at: [44, 40, 0.94, 0.95], on: shine('M27 74Q26 65 34 59', 6.4, 0.9) })],
  berry: () => [[50, 30, 0], [28, 67, -14], [72, 67, 14]].map(([x, y, q]) => O(C(x, y, 22), '#4a8dff', { sh: '#2457c9', at: [x - 3, y - 9, 0.9], on: f(star(x, y - 1, 14.5, 0.5, 2, q), '#1e3f94') + f(C(x, y - 1, 4.4), '#7fb0ff') + shine(`M${x - 16} ${y - 1}Q${x - 15} ${y - 9.5} ${x - 8.5} ${y - 14}`, 4, 0.85) })),
  grape: () => { const g = [[50, 83]], R = 12.6; [[39, 63], [61, 63], [28, 43], [50, 43], [72, 43]].forEach(p => g.push(p)); const L = [T('M50 28L52 8', '#a5673a', 4.6), leaf(54, 19, -2, 1)];
    return G('translate(3.5 3) scale(.93)', L.concat([[17, 38], [83, 38], [39, 33], [61, 33], ...g.slice(3), ...g.slice(1, 3), g[0]].map(([x, y]) => O(C(x, y, R), '#a26bff', { sh: '#6a38d1', at: [x - 2, y - 5, 0.88], on: f(C(x - 4.4, y - 4.4, 3.4, 2.6, -35), CREAM, ' opacity=".9"') }))).flat()); },
};
// 綁口的水球（正面、綁口在上）：x y 是球心
const waterBalloon = (x, y, r, c, sh = deep(c), w = W) => [
  O(poly([[x - r * 0.1, y - r * 0.92, 2], [x + r * 0.1, y - r * 0.92, 2], [x + r * 0.42, y - r * 1.5, r * 0.12], [x, y - r * 1.36, r * 0.1], [x - r * 0.42, y - r * 1.5, r * 0.12]]), c, { sh, at: [x - r * 0.1, y - r * 1.6, 0.85, 0.8], w }),
  O(`M${x} ${n(y - r)}C${n(x + r * 0.7)} ${n(y - r)} ${n(x + r * 1.08)} ${n(y - r * 0.35)} ${n(x + r * 1.08)} ${n(y + r * 0.16)}C${n(x + r * 1.08)} ${n(y + r * 0.72)} ${n(x + r * 0.6)} ${n(y + r * 0.96)} ${x} ${n(y + r * 0.96)}C${n(x - r * 0.6)} ${n(y + r * 0.96)} ${n(x - r * 1.08)} ${n(y + r * 0.72)} ${n(x - r * 1.08)} ${n(y + r * 0.16)}C${n(x - r * 1.08)} ${n(y - r * 0.35)} ${n(x - r * 0.7)} ${n(y - r)} ${x} ${n(y - r)}Z`, c, { sh, at: [x - r * 0.2, y - r * 0.4, 0.94], w, on: f(`M${n(x - r * 1.08)} ${n(y + r * 0.16)}Q${n(x - r * 0.55)} ${n(y - r * 0.14)} ${x} ${n(y + r * 0.12)}T${n(x + r * 1.08)} ${n(y + r * 0.16)}C${n(x + r * 1.08)} ${n(y + r * 0.72)} ${n(x + r * 0.6)} ${n(y + r * 0.96)} ${x} ${n(y + r * 0.96)}C${n(x - r * 0.6)} ${n(y + r * 0.96)} ${n(x - r * 1.08)} ${n(y + r * 0.72)} ${n(x - r * 1.08)} ${n(y + r * 0.16)}Z`, sh, ' opacity=".55"') + shine(`M${n(x - r * 0.72)} ${n(y - r * 0.06)}Q${n(x - r * 0.68)} ${n(y - r * 0.5)} ${n(x - r * 0.32)} ${n(y - r * 0.68)}`, r * 0.17, 0.95) }),
  T(`M${n(x - r * 0.2)} ${n(y - r * 1.02)}L${n(x + r * 0.2)} ${n(y - r * 1.02)}`, '#ffcf33', r * 0.1)];
// 海灘球：六片糖果色從偏一點的極點放射出去
const beachBall = (x, y, r, w = W) => { const px = x - r * 0.18, py = y - r * 0.22, col = ['#ff4d5e', '#ffcf33', '#4cb8ff'], at = d => { const a = d * Math.PI / 180, cx = Math.cos(a), cy = Math.sin(a), b = (px - x) * cx + (py - y) * cy, t = -b + Math.sqrt(b * b - (px - x) ** 2 - (py - y) ** 2 + r * r); return [n(px + cx * t), n(py + cy * t)]; }, mid = (d, bend) => { const [X, Y] = at(d), a = (d + 90) * Math.PI / 180; return `${n((px + X) / 2 + Math.cos(a) * bend)} ${n((py + Y) / 2 + Math.sin(a) * bend)}`; };
  return O(C(x, y, r), CREAM, { sh: '#d5d8ea', at: [x - r * 0.1, y - r * 0.3, 0.95], w, on: col.map((c, i) => { const a = i * 120 - 70, b = a + 58; return f(`M${n(px)} ${n(py)}Q${mid(a, r * 0.16)} ${at(a).join(' ')}A${r} ${r} 0 0 1 ${at(b).join(' ')}Q${mid(b, r * 0.16)} ${n(px)} ${n(py)}Z`, c); }).join('') + f(C(px, py, r * 0.15), '#fffdf7') + shine(`M${n(x - r * 0.74)} ${n(y + r * 0.04)}Q${n(x - r * 0.72)} ${n(y - r * 0.46)} ${n(x - r * 0.4)} ${n(y - r * 0.68)}`, r * 0.12, 0.9) }); };
// 球門：x0 x1 左右門柱、y0 橫樑、y1 地面
const goalArt = (x0, x1, y0, y1, post = '#fffaf0', t = 6) => { const net = [], sx = (x1 - x0) / 5, sy = (y1 - y0) / 3.4; for (let i = 1; i < 5; i++) net.push(`M${n(x0 + sx * i)} ${y0}L${n(x0 + sx * i)} ${y1}`); for (let j = 1; j < 4; j++) net.push(`M${x0} ${n(y0 + sy * j)}L${x1} ${n(y0 + sy * j)}`); return [{ rim: '', s: f(`M${x0} ${y0}H${x1}V${y1}H${x0}Z`, '#3f6fb8') + line(net.join(''), '#cfeaff', 3.2) }, T(`M${x0} ${y1}L${x0} ${y0 + 5}Q${x0} ${y0} ${x0 + 5} ${y0}L${x1 - 5} ${y0}Q${x1} ${y0} ${x1} ${y0 + 5}L${x1} ${y1}`, post, t)]; };
const plusOne = (x, y, k = 1) => blob([[`M${x} ${y}h${n(15 * k)}M${n(x + 7.5 * k)} ${n(y - 7.5 * k)}v${n(15 * k)}`, 7 * k], [`M${n(x + 24 * k)} ${n(y - 7 * k)}L${n(x + 30 * k)} ${n(y - 11 * k)}L${n(x + 30 * k)} ${n(y + 11 * k)}`, 7 * k]], '#ffcf33', { sh: '#ffcf33', dx: 0, dy: 0 });

Object.assign(ICON, Object.fromEntries(Object.keys(FRUIT).map(id => [id, () => sticker(...FRUIT[id]())])), {
  balloon: () => sticker(waterBalloon(50, 58, 36, '#4cc3ff', '#1f86e0')),
  plus: () => sticker(waterBalloon(41, 51, 30, '#3d8bff', '#1d4fb8'), plusOne(51, 76, 1.15)),
  long: () => sticker(O(poly([[5.5, 50, 5], [33, 20, 5], [33, 33, 2], [67, 33, 2], [67, 20, 5], [94.5, 50, 5], [67, 80, 5], [67, 67, 2], [33, 67, 2], [33, 80, 5]]), '#ff9838', { sh: '#e0661a', at: [48, 36, 0.96, 0.88], on: shine('M17 47L27.5 36.5', 4.6, 0.8) }), drop(50, 53, 10.5, 0, '#8fdcff')),
  skate: () => sticker(T('M24 77L82 77', '#cfd8ea', 4), O(C(32, 86, 8.4), '#ffcf33', { sh: '#ef9400', at: [30, 82, 0.86] }), O(C(74, 86, 8.4), '#ffcf33', { sh: '#ef9400', at: [72, 82, 0.86] }),
    O('M29 16Q29 11 34 11L54 11Q59 11 59 16L59 34C62 44 73 45 82 49C92 53 94 60 93 68Q92 73 87 73L25 73Q19 73 20 67C24 52 29 38 29 16Z', '#57cc5a', { sh: '#2f9a45', at: [52, 20, 0.95, 0.95], on: f('M20.4 65L93.3 65L93 68Q92 73 87 73L25 73Q19 73 20 67Z', '#fffaf0') + line('M64 47L58 54M75 51L70 58', CREAM, 4.4) + f('M28.8 21L29 16Q29 11 34 11L54 11Q59 11 59 16L59 21Z', '#a9ec9f') }),
    O('M41 53C34 58 22 57 16 50C20 50 21 49 22 48C13 47 7 41 5.5 33C11 36 14 35 16 34C9 29 7 22 9 15C18 25 34 26 42 36C47 42 47 49 41 53Z', '#fffdf7', { sh: '#cfdcf2', at: [30, 26, 0.95, 0.92], on: line('M22 48Q28 48 32 45M16 34Q22 37 27 36', '#b9c9e6', 3.4) })),
  bubble: () => { const d = C(50, 50, 43.5); return sticker(O(d, '#c4ecff', { sh: '#8fcdf7', at: [47, 44, 0.95], on: line('M82 32A37 37 0 0 1 76 76', '#ff9fd2', 5) + line('M70 81A37 37 0 0 1 48 86.5', '#b79bff', 5) }), { rim: '', s: G('rotate(-12 50 53)', O('M44 33C36 27 37 19 44 20C47 13 55 13 55 20C62 17 65 25 58 32Z', '#ffd935', { w: 4 }), O(C(50, 53, 24, 22), '#ffd935', { sh: '#f3ae1c', at: [47, 44, 0.94], w: 4.2, on: f(C(34, 60, 4, 2.8) + C(66, 60, 4, 2.8), '#ff9470') }), O(C(50, 63, 9, 7), '#ff9434', { w: 3.8, on: f(C(50, 64.5, 5.6, 3.8), '#8a2f45') })).map(l => l.s).join('') + G('rotate(-12 50 53)', f(C(40, 48, 7.4, 8) + C(60, 48, 7.4, 8), '#fffdf7') + line(C(40, 48, 7.4, 8) + C(60, 48, 7.4, 8), INK, 3) + f(C(41, 49, 3) + C(59, 49, 3), INK)).join('') + shine('M16.5 45Q19 27 34 18.5', 6.4, 0.95) + f(C(16.5, 56, 3.2), CREAM) }); },
  kick: () => sticker(beachBall(73, 28, 20.5), G('translate(5 2) rotate(-20 36 68) scale(.96)', O('M10 38Q10 34 14 34L32 34Q36 34 37 38C39 49 50 51 60 54C70 57 73 63 72 71Q71 75 67 75L14 75Q9 75 9 70Z', '#ff4d5e', { sh: '#c92a46', at: [36, 44, 0.95, 0.94], on: f('M9.1 66L72 66Q72.4 68.5 72 71Q71 75 67 75L14 75Q9 75 9 70Z', '#fffaf0') + f('M9.9 43L10 38Q10 34 14 34L32 34Q36 34 37 38Q37.6 41 38.8 43Z', '#ff9aa0') + line('M44 52L39 58M54 55L49 61', CREAM, 4.4) })), O(burst(62, 50, 15, 8, 0.52, 1.6, 12), '#ffcf33', { sh: '#ff9838', at: [62, 50, 0.7], w: 4 }), T('M26 13L33 21M11 24L16 30', '#8fdcff', 3.6)),
  goal: () => sticker(O(box(5.5, 80, 89, 14.5, 7), '#57cc5a', { sh: '#2f9a45', at: [50, 80, 1, 0.72] }), goalArt(15, 85, 17, 84)),
});

Object.assign(GAME, {
  maze() {
    const gift = (x, y, c, r) => O(box(x, y, 27, 27, 5.5), c, { sh: deep(c, 0.3), at: [x + 12, y, 0.95, 0.88], on: f(`M${x + 9.5} ${y}h8v27h-8zM${x} ${y + 8.5}h27v8h-27z`, r) + f(C(x + 13.5, y + 12.5, 5.6), r) + line(C(x + 13.5, y + 12.5, 5.6), INK, 3) });
    return sticker(gift(8.5, 8.5, '#ffcf33', '#8f6bff'), gift(64.5, 64.5, '#ffcf33', '#8f6bff'), gift(64.5, 8.5, '#57cc5a', '#fff3dc'), gift(8.5, 64.5, '#57cc5a', '#fff3dc'),
      blob([['M50 18L50 82M18 50L82 50', 20]], '#5cc8ff', { sh: '#2f8df0', on: line('M50 17L50 23M50 77L50 83M17 50L23 50M77 50L83 50', '#e6f8ff', 9) }), waterBalloon(50, 54, 17.5, '#ff5fae', '#d13a86'));
  },
  fruit() {
    const put = (id, x, y, k, r = 0) => G(`translate(${x} ${y}) rotate(${r}) scale(${k}) translate(-50 -50)`, ...FRUIT[id]());
    return sticker(O('M10 67Q4 69 5.5 77C7 89 27 95 50 95C73 95 93 89 94.5 77Q96 69 90 67Q70 61 50 61Q30 61 10 67Z', '#3fa9ff', { sh: '#1f7fd6', at: [48, 62, 0.98, 0.9], on: line('M12 80Q17 76 22 81M78 81Q83 76 88 80', '#c9ecff', 4) }),
      O('M22 58L78 58Q83 58 85 63L89 72Q91 76 91 79Q91 86 84 86L16 86Q9 86 9 79Q9 76 11 72L15 63Q17 58 22 58Z', '#fff3dc', { sh: '#e6c08a', at: [50, 58, 1, 0.9] }), O('M22 57L78 57Q83 57 85 61L89 70Q91 77 84 77L16 77Q9 77 11 70L15 61Q17 57 22 57Z', '#ff7eb6', { on: f(C(50, 67, 27, 7.4), CREAM) }),
      put('banana', 23, 45, 0.46, -6), put('grape', 77, 43, 0.46, 5), put('apple', 50, 36, 0.6));
  },
  ball: () => sticker(O(C(50, 78, 44.5, 16.5), '#57cc5a', { sh: '#2f9a45', at: [50, 70, 1, 0.9], on: line(C(50, 78, 30, 9), '#d9f7c8', 3.6) }), goalArt(17, 83, 14, 70, '#ff4d5e', 6), beachBall(53, 65, 25)),
});

// ───────── 第四輪：日本風設施（達摩木頭人、撈金魚、迴轉壽司、煙火大會、麻糬碰碰、夾娃娃大戰） ─────────
const put = (L, x, y, k, r = 0) => G(`translate(${x} ${y}) rotate(${r}) scale(${k}) translate(-50 -50)`, ...L.flat());
const smile = (x, y, w = 5, t = 3.4) => line(`M${x - w} ${y}Q${x} ${n(y + w * 0.95)} ${x + w} ${y}`, INK, t);
const cheeks = (x, y, dx, r = 4.6) => f(C(x - dx, y, r, r * 0.68) + C(x + dx, y, r, r * 0.68), BLUSH, ' opacity=".85"');

// 壽司：一律斜俯視放在小盤子上，盤子邊的顏色跟著種類。六種的輪廓刻意不同：紅色長條、寬白條的橘色長條、方塊＋海苔帶、翹尾巴、黑色高杯＋珠珠、圓圓的切面
const dish = (c, sh = deep(c, 0.3)) => O('M4.5 71C4.5 61 25 54 50 54C75 54 95.5 61 95.5 71C95.5 84 77 95 50 95C23 95 4.5 84 4.5 71Z', c, { sh, at: [50, 58, 0.99, 0.9], on: f(C(50, 71, 34, 11.5), '#fffaf0') });
const rice = () => O('M15 58C13 48 24 45 50 45C76 45 87 48 85 58C87 71 78 77 50 77C22 77 13 71 15 58Z', '#fffdf6', { sh: '#d3dcec', at: [48, 48, 0.97, 0.88] });
const NETA = 'M8 47C8 27 26 15 51 15C76 15 92 27 92 47C92 58 84 60 75 56C60 50 40 50 25 56C16 60 8 58 8 47Z';
const SUSHI = {
  tuna: () => [dish('#ff4d5e'), rice(), O(NETA, '#f0344c', { sh: '#b81f3d', at: [47, 22, 0.96, 0.9], on: line('M35 47L45 30M55 46L65 29', '#ff8a96', 4.6) + shine('M19 38Q22 28 32 24', 5, 0.85) })],
  salmon: () => [dish('#ff7a1a'), rice(), O(NETA, '#ff6f0f', { sh: '#cf4c06', at: [47, 22, 0.96, 0.9], on: line('M27 49Q29 34 41 22M57 46Q59 32 71 21', '#fff6e6', 10) })],
  egg: () => [dish('#ffcf33', '#d99000'), rice(), O('M9 32Q9 21 20 20L80 20Q91 21 91 32L91 48Q91 58 80 58L20 58Q9 58 9 48Z', '#ffd93b', { sh: '#eda51c', at: [48, 22, 0.98, 0.78], on: shine('M18 29L30 29', 5, 0.9) }), O('M39 17.5L61 17.5L61 77.5Q50 78.5 39 77.5Z', '#33405f', { sh: '#232c48', at: [43, 20, 0.8, 1] })],
  shrimp: () => [dish('#ff8fb4'), rice(), O('M64 42C56 32 49 18 50 7C59 4 69 9 72 22C77 12 87 9 95.5 14C95 27 88 40 78 47Z', '#ff3b3b', { sh: '#bf2136', at: [68, 14, 0.92], on: line('M58 14L67 31M87 20L76 34', '#ff9a90', 4) }), O('M7 49C6 34 22 27 42 27C62 27 78 32 81 44C83 54 77 59 68 56C55 51 38 51 25 57C15 61 8 58 7 49Z', '#fffdf8', { sh: '#efdcdc', at: [45, 32, 0.96, 0.9], on: line('M24 51Q21 43 28 35M42 47Q39 39 44 33M59 47Q57 39 60 34', '#ffb3b8', 3.6) })],
  roe: () => [dish('#4cb8ff'), O('M15 38C15 28 30 23 50 23C70 23 85 28 85 38L82 65C80 75 68 79 50 79C32 79 20 75 18 65Z', '#33405f', { sh: '#212a45', at: [44, 40, 0.95, 1], on: shine('M24 52L26 64', 5, 0.35) }),
    [[33, 21], [50, 16], [67, 21], [23, 33], [41, 31], [59, 31], [77, 33], [50, 41], [33, 42], [67, 42]].map(([x, y]) => O(C(x, y, 9.6), '#ff7a24', { sh: '#e04e0c', at: [x - 2, y - 4, 0.86], w: 3.4, on: f(C(x - 3, y - 3.2, 2.9, 2.3, -30), '#fff1dc') }))],
  roll: () => [dish('#57cc5a'), O(C(69, 37, 23, 25), '#33405f', { sh: '#212a45', at: [64, 28, 0.92] }), O(C(41, 46, 32, 33), '#33405f', { sh: '#212a45', at: [37, 34, 0.95], on: f(C(39.5, 45.5, 23.5, 24.5), '#fffdf6') + f(C(39.5, 45.5, 11.5, 12), '#3fae4a') + f(C(39.5, 45.5, 7, 7.4), '#a4e86a') })],
};
const flame = (x, y, k) => put([O('M52 8C56 30 82 40 80 66C79 84 66 94 50 94C34 94 21 84 20 66C19 52 30 44 32 30C40 36 43 42 44 48C52 38 48 22 52 8Z', '#ff7a2e', { w: W / k, on: f('M51 48C54 60 65 64 65 76C65 86 58 90 50 90C42 90 35 86 35 76C35 66 46 60 51 48Z', '#ffe07a') })], x, y, k);
const wasabiArt = () => [dish('#a26bff'), flame(17, 26, 0.26), flame(83, 26, 0.26), O('M44 16C50 8 60 11 62 20C70 28 72 33 80 43C90 56 91 80 50 80C9 80 10 57 20 45C28 34 36 30 44 16Z', '#9be63c', { sh: '#5bb327', at: [46, 24, 0.95, 0.94], on: shine('M31 45Q35 36 42 31', 5, 0.9) + line('M58 27Q63 33 66 37', '#6cc52e', 4) }),
  eye(37, 56, 6), eye(63, 56, 6), line('M27 44.5L43 50.5M73 44.5L57 50.5', INK, 4.4) + line('M38 67.5Q51 76 62 65.5', INK, 4)];
const toroArt = () => [dish('#ffc61a', '#d98a00'), rice(), O(NETA, '#ffca28', { sh: '#ef9a00', at: [47, 22, 0.96, 0.9], on: line('M22 48Q31 36 27 27M41 46Q51 34 46 22M61 46Q71 35 66 23', '#fff6cf', 5.6) }), twinkle(84, 18, 12.5), twinkle(14, 19, 9.5)];

// 紙網：框是一圈粗塑膠，紙是另外一塊（破掉時紙上有真的洞）
const poiArt = paper => [blob([['M50 60L50 88', 9.5]], '#ff6fb5', { sh: '#d94b8b' }), paper, blob([[C(50, 37, 35, 28), 5]], '#ff6fb5', { sh: '#ff6fb5', dx: 0, dy: 0 }), O(box(39, 62, 22, 9.5, 4), '#ffcf33', { sh: '#ef9400', at: [48, 62, 1, 0.76], w: 4 })];
const POI_D = C(50, 37, 35, 28);
const poiWhole = () => poiArt({ rim: '', s: f(POI_D, '#fffdf7') + f('M15.5 41Q24 35 33 41T50 41T67 41T84.5 41C82 55 68 65 50 65C32 65 18 55 15.5 41Z', '#c5e8fa') + line('M31 21L31 28M50 16L50 25M69 21L69 28', '#e6dcc6', 4) + line('M37 52L47 52M57 57L63 55.5', '#fffdf7', 4) });
const poiTorn = () => { const J = [[24, 38], [36, 30], [40, 17], [53, 25], [71, 20], [68, 35], [78, 47], [60, 47], [50, 58], [40, 47]], hole = poly(J.slice().reverse(), 1.6); return poiArt({ rim: line(hole, CREAM, 9), s: f(POI_D + hole, '#d3ecfa') + line(hole, INK, 3.8) }).concat(drop(22, 82, 7.5)); };
const fishArt = (c = '#ff4d3d', sh = '#c9262f', fin = '#ff8a6b') => [
  O('M34 50C24 40 18 26 8 24C4 34 8 44 12 50C8 56 4 68 9 78C20 76 26 62 34 54Z', fin, { sh: c, at: [14, 40, 0.9], on: line('M27 47Q20 40 15 34M27 55Q20 62 15 68', c, 3.6) }), O('M44 32C46 18 58 12 70 17C70 24 68 30 66 36Z', fin, { sh: c, at: [56, 18, 0.9] }),
  O('M28 51C36 34 50 27 66 28C84 29 95 40 95 52C95 65 83 76 65 76C49 76 36 68 28 51Z', c, { sh, at: [60, 36, 0.95, 0.92], on: f('M42 67C54 61 76 61 92 61C87 70.5 77 75.5 65 75.5C55 75.5 47 72.5 42 67Z', '#ffd9c4') + shine('M47 40Q54 34 63 34', 5, 0.8) }), O('M52 56C50 66 42 72 35 72C35 62 42 54 52 56Z', fin, { sh: c, at: [42, 58, 0.88], w: 4 }), eye(78, 46, 6.6), f(C(69, 58, 4.6, 3.2), '#ff9fae'), smile(86, 56, 3.6, 3.2)];
const koiArt = () => [O('M25 72C15 69 8 74 5.5 84C14 85 16 85 18 86C17 91 20 95 24 95.5C32 91 34 84 31 77Z', '#ffe07a', { sh: '#ef9400', at: [14, 78, 0.9] }), O('M46 33C36 24 28 25 22 31C27 40 36 45 46 46Z', '#ffe07a', { sh: '#ef9400', at: [32, 30, 0.88] }), O('M66 53C76 62 76 71 70 78C61 74 55 65 53 55Z', '#ffe07a', { sh: '#ef9400', at: [64, 62, 0.88] }),
  O('M23 79C22 56 34 28 62 16C76 9 90 12 92 22C95 36 80 52 66 62C52 72 36 80 23 79Z', '#ffc61a', { sh: '#ef9400', at: [52, 36, 0.95], on: f('M40 34C50 34 56 42 50 50C44 56 34 52 32 46Z', '#ff7a2e') + shine('M31 65Q32 58 36 52', 4.6, 0.9) }), eye(75, 23, 5), eye(85, 33, 5), twinkle(18, 20, 13)];

const darumaArt = (glare = false) => [O('M50 6C76 6 94 28 94 55C94 80 78 94 50 94C22 94 6 80 6 55C6 28 24 6 50 6Z', '#ff4338', { sh: '#c2202e', at: [46, 26, 0.95], on: line('M17 74Q28 72 27 84M83 74Q72 72 73 84', '#ffcf33', 5) + f(C(50, 87, 9, 6.4), '#ffcf33') + shine('M19 36Q24 22 37 16', 6, 0.75) }),
  O('M50 31C60 20 84 26 84 48C84 66 70 76 50 76C30 76 16 66 16 48C16 26 40 20 50 31Z', '#fff3dc', { sh: '#ecd0a4', at: [48, 34, 0.96, 0.93] }), f(C(33, 51, 11) + C(67, 51, 11), '#fffdf7') + line(C(33, 51, 11) + C(67, 51, 11), INK, 3.6) + f(C(34.5, 52, 5.6) + C(65.5, 52, 5.6), INK) + f(C(32.6, 49.8, 2) + C(63.6, 49.8, 2), '#fffdf7'),
  line(glare ? 'M20 36Q32 32 43 41M80 36Q68 32 57 41' : 'M20 39Q29 30 42 36M80 39Q71 30 58 36', INK, 6.6) + cheeks(50, 65, 22, 4.6) + line('M43 66.5Q50 62 57 66.5', INK, 4) + line('M46 58L54 58', '#e0a878', 3.8)];

const clawArt = (mid = true) => [T('M50 11L50 22', '#cfd8ea', 5),
  O('M37 46C22 48 12 60 15 75C16 82 22 89 32 91Q37 91 36 86C29 80 27 72 30 66C32 61 37 59 42 58Z', '#cfd8ea', { sh: '#94a2c4', at: [24, 54, 0.9] }), O('M63 46C78 48 88 60 85 75C84 82 78 89 68 91Q63 91 64 86C71 80 73 72 70 66C68 61 63 59 58 58Z', '#cfd8ea', { sh: '#94a2c4', at: [70, 54, 0.9] }),
  mid ? O(box(44, 48, 12, 34, 5.5), '#cfd8ea', { sh: '#94a2c4', at: [47, 52, 0.76, 1] }) : { rim: '', s: '' }, O('M30 38Q30 21 50 21Q70 21 70 38L70 48Q70 56 62 56L38 56Q30 56 30 48Z', '#ff4d5e', { sh: '#c92a46', at: [46, 26, 0.94], on: f('M29 43H71V49H29Z', '#ffcf33') + shine('M38.5 35Q39 30 44 28.5', 4.6, 0.85) })];
const bearArt = () => { const c = '#d99a5b', sh = '#b06f35'; return [O(C(24, 23, 13), c, { sh, at: [22, 16, 0.9], on: f(C(24.5, 24, 6.4), '#ffd9b0') }), O(C(76, 23, 13), c, { sh, at: [74, 16, 0.9], on: f(C(75.5, 24, 6.4), '#ffd9b0') }),
  O(C(20, 72, 9, 12, 40), c, { sh, at: [18, 66, 0.9] }), O(C(80, 72, 9, 12, -40), c, { sh, at: [78, 66, 0.9] }), O(C(50, 77, 25, 18), c, { sh, at: [46, 68, 0.94], on: f(C(50, 81, 13.5, 11), '#ffd9b0') }),
  O(C(50, 41, 35, 30), c, { sh, at: [46, 26, 0.95], on: f(C(50, 53, 16, 12), '#ffe9cf') }), eye(34, 40, 5.4), eye(66, 40, 5.4), cheeks(50, 51, 25, 4.8), f(C(50, 48, 5, 3.6), INK) + mouth(53.5, 6, 3.6), O('M50 71C43 63 33 64 33 71C33 78 43 79 50 71C57 63 67 64 67 71C67 78 57 79 50 71Z', '#ff4d5e', { sh: '#ff4d5e', at: [50, 70, 1], w: 4 })]; };

// 麻糬：軟軟塌塌的一顆，有小臉
const mochiArt = (x, y, r, c = '#fffdf6', sh = '#d3dcec', dir = 0, w = W) => { const e = r * 0.15, X = x + dir * r * 0.14; return [O(`M${x} ${n(y - r * 0.8)}C${n(x + r * 0.62)} ${n(y - r * 0.8)} ${n(x + r * 1.1)} ${n(y - r * 0.28)} ${n(x + r * 1.1)} ${n(y + r * 0.24)}C${n(x + r * 1.1)} ${n(y + r * 0.7)} ${n(x + r * 0.76)} ${n(y + r * 0.8)} ${x} ${n(y + r * 0.8)}C${n(x - r * 0.76)} ${n(y + r * 0.8)} ${n(x - r * 1.1)} ${n(y + r * 0.7)} ${n(x - r * 1.1)} ${n(y + r * 0.24)}C${n(x - r * 1.1)} ${n(y - r * 0.28)} ${n(x - r * 0.62)} ${n(y - r * 0.8)} ${x} ${n(y - r * 0.8)}Z`, c, { sh, at: [x - r * 0.1, y - r * 0.4, 0.95, 0.9], w, on: shine(`M${n(x - r * 0.72)} ${n(y - r * 0.14)}Q${n(x - r * 0.62)} ${n(y - r * 0.44)} ${n(x - r * 0.3)} ${n(y - r * 0.55)}`, r * 0.13, 0.9) }), eye(X - r * 0.36, y + r * 0.08, e), eye(X + r * 0.36, y + r * 0.08, e), cheeks(X, y + r * 0.38, r * 0.62, r * 0.13), smile(X, n(y + r * 0.32), n(r * 0.14), 3.4)]; };
const kagamiArt = () => [O(poly([[18, 74, 3], [82, 74, 3], [76, 95, 4], [24, 95, 4]]), '#eab870', { sh: '#c48a42', at: [46, 76, 0.97, 0.8] }), O(box(8, 68, 84, 12, 5), '#f4cf94', { sh: '#d9a55c', at: [50, 68, 1, 0.75] }), O(C(50, 57, 37, 16.5), '#fffdf6', { sh: '#d3dcec', at: [46, 48, 0.96, 0.9] }), O(C(50, 37.5, 27, 13.5), '#fffdf6', { sh: '#d3dcec', at: [46, 30, 0.96, 0.9] }), leaf(53, 14.5, 12, 0.7), O(C(47, 20, 13.5, 12), '#ff9526', { sh: '#e06a1c', at: [45, 14, 0.9], on: shine('M38.5 20Q39 15 43 13', 4, 0.8) }), eye(38, 56, 4.4), eye(62, 56, 4.4), cheeks(50, 62, 21, 4.2), smile(50, 60.5, 4.2, 3.2)];

// 煙火：放射的粗短線，內外兩圈
const bloom = (x, y, r, a, b, m = 8, t = r * 0.17) => { const ray = (r0, r1, off) => Array.from({ length: m }, (_, i) => { const q = (i + off) / m * Math.PI * 2 - Math.PI / 2; return `M${n(x + Math.cos(q) * r0)} ${n(y + Math.sin(q) * r0)}L${n(x + Math.cos(q) * r1)} ${n(y + Math.sin(q) * r1)}`; }).join(''), P = [[ray(r * 0.5, r * 0.92, 0), a, t], [ray(r * 0.72, r * 0.74, 0.5), b, t * 1.25]], all = (c, k) => P.map(([d, , q]) => line(d, c, q + k)).join(''); return [{ rim: all(CREAM, W * 1.7 + RIM * 2), s: all(INK, W * 1.7) + P.map(([d, c, q]) => line(d, c, q)).join('') }, O(star(x, y, r * 0.37, 0.56, r * 0.06), '#fff6cf', { w: W * 0.86 })]; };
const crowArt = () => { const c = '#3a2a5c', sh = '#251a40', hi = '#8f7fc4', edge = l => ({ rim: l.rim, s: l.s }); return [
  O('M30 58C15 60 7 70 5.5 83C14 83 18 81 20 81C20 87 23 89 26 90C33 87 41 81 45 74Z', c, { sh, at: [20, 66, 0.9], on: line('M33 66Q22 71 15 79', hi, 3.4) }), T('M46 85L43 91.5M60 85L63 91.5', '#ff9f2e', 3.4), O('M36 27C22 20 26 8 36 13C35 3 47 1 51 9C57 3 65 7 62 17Z', c, { w: 4.2 }),
  O('M50 14C72 14 83 30 83 50C83 74 70 87 52 87C34 87 21 74 21 52C21 30 32 14 50 14Z', c, { sh, at: [46, 26, 0.95], on: f(C(57, 74, 15, 10), '#54427f') + line('M28.5 43Q30 27 44 21', hi, 4.4) }), edge(O('M25 50C38 47 48 56 45 72C36 77 23 73 19 63C18 57 20 52 25 50Z', '#4a3872', { sh, at: [30, 52, 0.9], w: 4.2 })),
  f('M37 33L58 41C58 50 53 54 47.5 54C40 54 35.5 45 37 33Z M84 33L66 41C65.5 49 69 53 74 53C80.5 53 84.5 44 84 33Z', '#ffd935') + line('M37 33L58 41C58 50 53 54 47.5 54C40 54 35.5 45 37 33Z M84 33L66 41C65.5 49 69 53 74 53C80.5 53 84.5 44 84 33Z', '#150e29', 3.2) + f(C(50.5, 45.5, 3.4) + C(72.5, 45, 3.2), '#150e29') + line('M35 30L58 39M86 30L66 39', '#150e29', 5.4), O('M54 56C61 50 75 50 95 59C84 67 70 71 60 67C54 64 51 60 54 56Z', '#ff9f2e', { sh: '#d9660f', at: [66, 53, 0.95, 0.8], w: 4.2 })]; };
const lanternArt = () => [T('M50 9L50 12', '#cfd8ea', 2.4), T('M50 84L50 90', '#ffcf33', 5), O('M50 18C76 18 91 32 91 49C91 66 76 80 50 80C24 80 9 66 9 49C9 32 24 18 50 18Z', '#ff5a3c', { sh: '#d02f35', at: [45, 40, 0.95], on: f(C(50, 49, 27, 24), '#ffa22e') + f(C(50, 49, 18, 18), '#ffe07a') + line('M12.5 38Q50 47 87.5 38M12.5 60Q50 69 87.5 60', '#c22a35', 3.6) }), f(pawD(50, 50, 0.42), '#c22a35'), O(box(30, 10, 40, 11.5, 4.5), '#46568a', { sh: '#303d6b', at: [46, 11, 0.97, 0.76] }), O(box(32, 76.5, 36, 11, 4.5), '#46568a', { sh: '#303d6b', at: [46, 77, 0.97, 0.76] })];

Object.assign(ICON, Object.fromEntries(Object.keys(SUSHI).map(id => [id, () => sticker(SUSHI[id]().flat())])), {
  wasabi: () => sticker(wasabiArt().flat()), toro: () => sticker(toroArt()),
  poi: () => sticker(poiWhole(), put(fishArt(), 50, 37, 0.4, -14)), poibroken: () => sticker(poiTorn()), claw: () => sticker(clawArt()),
  daruma: () => sticker(darumaArt()),
  stop: () => sticker(O(poly([[31, 6, 5], [69, 6, 5], [94, 31, 5], [94, 69, 5], [69, 94, 5], [31, 94, 5], [6, 69, 5], [6, 31, 5]]), '#ff4d4d', { sh: '#c4263a', at: [46, 36, 0.95] }), { rim: '', s: blob([['M38 54L36 32', 11], ['M50 52L50 25', 11], ['M62 54L64 32', 11], ['M42 60L58 60L56 66L44 66Z', 23], ['M66 65L76 52', 10.5]], '#fffdf7', { sh: '#ffd3cf', w: 4 }).s }),
  walk: () => sticker([[31.5, 67, -16], [67.5, 33, 14]].map(([x, y, r]) => G(`rotate(${r} ${x} ${y})`, { rim: line(pawD(x, y, 0.72, 1), CREAM, W * 2 + RIM * 2), s: line(pawD(x, y, 0.72, 1), INK, W * 2) + f(pawD(x, y, 0.72, 1), '#57cc5a') + shine(`M${x - 8} ${y + 11}Q${x - 6} ${y + 5} ${x} ${y + 4}`, 3.8, 0.7) })).flat()),
  fish: () => sticker(fishArt()), koi: () => sticker(koiArt()),
  grab: () => sticker(put([O('M4.5 71C4.5 61 25 54 50 54C75 54 95.5 61 95.5 71C95.5 84 77 95 50 95C23 95 4.5 84 4.5 71Z', '#4cb8ff', { sh: '#1f7fd6', at: [50, 58, 0.99, 0.9], on: f(C(50, 71, 34, 11.5), '#fffaf0') }), ...SUSHI.tuna().slice(1)], 39, 63, 0.72), G('translate(-1 7) scale(.93)', G('rotate(38 76 14)', O(box(63, 5, 27, 16, 5), '#ff4d5e', { sh: '#c92a46', at: [72, 6, 0.96, 0.8] })), blob([['M71 23L68 33', 19], ['M64 40L72 41', 25], ['M58 38L45 45L43 55', 11.5], ['M64 47L57 55L57 66', 11.5], ['M74 47L72 58L70 71', 11.5], ['M80 44L84 57L81 70', 11.5]], '#fff3e6', { sh: '#efc9c4' }))),
  rocket: () => sticker(blob([['M44 58L19 83', 8]], '#ffcf33', { sh: '#ff9f2e' }), blob([['M35 45L15 62M57 66L42 86', 5]], '#ff9838', { sh: '#ff9838', dx: 0, dy: 0 }), O(C(61, 39, 31), '#ff4d5e', { sh: '#c92a46', at: [56, 29, 0.94], on: `<g transform="translate(61 39) rotate(45)">${f('M-29.3 -10L29.3 -10A31 31 0 0 1 29.3 10L-29.3 10A31 31 0 0 1 -29.3 -10Z', '#fff3dc') + line('M-27 -10L27 -10M-27 10L27 10', '#ffcf33', 4)}</g>` }), f(star(61, 39, 12, 0.54, 1.6), '#3d8bff'), shine('M39 33Q42 22 52 17', 5, 0.85)),
  aim: () => sticker(blob([[C(50, 50, 27), 7.5], ['M50 12L50 32M50 68L50 88M12 50L32 50M68 50L88 50', 7.5]], '#ffcf33', { sh: '#ff9f2e', dx: -0.6, dy: -0.8 }), O(C(50, 50, 7.4), '#ff4d5e', { w: 4 })),
  crow: () => sticker(crowArt()),
  burst: () => sticker(bloom(50, 50, 43, '#ff5fae', '#ffcf33')),
  /* 被踢飛的麻糬：往右上飛，左下角被撞扁，後面拖速度線 */
  kickmochi: () => sticker(T('M11 38L22 43M47 91L46 82', '#8fdcff', 4.4), O('M30 54C22 44 26 28 42 18C60 7 86 12 92 32C98 53 84 74 64 77C50 79 47 70 45 64C41 60 35 60 30 54Z', '#fffdf6', { sh: '#d3dcec', at: [58, 26, 0.95], on: shine('M39 31Q44 24 53 21', 5.4, 0.9) }), line('M47 40L57 43L49 50M82 28L73 35L83 40', INK, 4.6), f(C(52, 57, 5.2, 3.8, -20) + C(86, 47, 4.6, 3.6, -20), BLUSH, ' opacity=".85"'), O(C(69, 53, 6, 7.4, -20), '#8a2f45', { w: 3.8 }).s, O(burst(25, 73, 21, 8, 0.54, 2, 10), '#ffcf33', { sh: '#ff9838', at: [25, 73, 0.7] })),
  mochi: () => sticker(mochiArt(50, 54, 39)), kagami: () => sticker(kagamiArt().flat()),
  prize: () => sticker(bearArt()),
  chute: () => sticker(O(C(50, 73, 44, 21.5), '#ffcf33', { sh: '#ef9400', at: [50, 64, 0.98, 0.9] }), { rim: '', s: f(C(50, 72, 31, 12.5), '#2b3557') + line(C(50, 72, 31, 12.5), INK, 4) }, O(poly([[38, 6, 5], [62, 6, 5], [62, 40, 2], [79, 40, 5], [50, 73, 6], [21, 40, 5], [38, 40, 2]]), '#ff4d5e', { sh: '#c92a46', at: [46, 20, 0.92, 0.95], on: shine('M45 15L45 30', 4.6, 0.8) })),
  lantern: () => sticker(lanternArt()),
});

Object.assign(GAME, {
  daruma: () => sticker(O('M12 76Q50 70 88 76Q95.5 78 93 84Q91 88 93 91Q93 95.5 86 95Q50 97 14 95Q7 95.5 7 91Q9 88 7 84Q4.5 78 12 76Z', '#8f6bff', { sh: '#6238cf', at: [48, 76, 0.98, 0.8] }), put(darumaArt(true), 50, 46, 0.86)),
  kingyo: () => sticker(G('translate(2 8) rotate(-24 50 50) scale(.95)', poiWhole()), put(fishArt(), 47, 35, 0.72, -16), drop(14, 80, 6, -20), drop(30, 88, 4.6, -6), drop(88, 60, 5.6, 14)),
  sushi: () => sticker(O(box(5.5, 70, 89, 24.5, 8), '#5b6894', { sh: '#3b4568', at: [50, 70, 1, 0.78], on: line('M17 80L24 85.5L17 91M75 80L82 85.5L75 91', '#ffcf33', 4) }), put([dish('#4cb8ff'), ...SUSHI.tuna().slice(1)], 50, 46, 0.88)),
  hanabi: () => sticker(O(C(50, 50, 44.5), '#33488f', { sh: '#25346e', at: [46, 40, 0.95] }), { rim: '', s: bloom(42, 42, 34, '#ff6fb5', '#ffcf33').concat(bloom(73, 71, 14.5, '#5fe0c8', '#ffcf33', 6, 5)).map(l => l.s).join('') + shine('M22 80L22 80.1M33 87L33 87.1M82 34L82 34.1', 4, 0.9) }),
  mochi: () => sticker(T('M50 9L50 16M33 12L37 19M67 12L63 19', '#ffcf33', 4.2), mochiArt(30.5, 60, 23, '#ffb3cc', '#ee7fa4', 1), mochiArt(69.5, 60, 23, '#fffdf6', '#d3dcec', -1), O(heart(50, 47, 9.5), '#ff4d5e', { w: 4.2 })),
  crane: () => sticker(put(clawArt(false).slice(0, 1).concat(clawArt(false).slice(4)), 50, 41, 0.86), put(bearArt(), 50, 66, 0.6), put(clawArt(false).slice(1, 3), 50, 41, 0.92), twinkle(14, 21, 9), twinkle(87, 26, 8)),
});

// ───────── 第五輪：日本六個＋法國六個 ─────────
const pack = (...L) => sticker(L.flat(Infinity)), at5 = (L, x, y, k, r = 0) => put([L].flat(Infinity), x, y, k, r); // 零件可以任意巢狀
const raw = s => ({ rim: '', s });
const SKIN = ['#fff3e6', '#efc9c4'], WOOD = ['#e2a862', '#b57a3a'];
// 張開的手掌，指尖朝上，袖口在下（呼叫端轉方向）
const palm = (sleeve = '#ff4d5e') => [O(box(38, 78, 27, 16, 5), sleeve, { sh: deep(sleeve), at: [47, 79, 0.96, 0.8] }), blob([['M36 52L31 29', 12], ['M46 50L45 20', 12], ['M57 50L60 21', 12], ['M66 54L73 32', 11.5], ['M41 57L61 57L58 72L44 72Z', 22], ['M36 66L22 54', 11.5]], SKIN[0], { sh: SKIN[1] })];
const arrow = (c, sh) => (dir) => { const P = [[6, 50, 7], [44, 12, 7], [44, 31, 3], [93, 31, 8], [93, 69, 8], [44, 69, 3], [44, 88, 7]], q = P.map(([x, y, r]) => (dir === 'l' ? [x, y, r] : dir === 'r' ? [100 - x, y, r] : [y, x, r])), [px, py, pk] = dir === 'l' ? [58, 52, 0.6] : dir === 'r' ? [42, 52, 0.6] : [50, 58, 0.5]; return [O(poly(q), c, { sh, at: [46, 34, 0.94] }), raw(f(pawD(px, py, pk), CREAM))]; };

const taiko = () => [O('M22 74L78 74L88 93Q88 95 85 95L15 95Q12 95 12 93Z', WOOD[0], { sh: WOOD[1], at: [48, 74, 0.97, 0.8] }), O(C(50, 56, 37), '#ff4d3d', { sh: '#c4263a', at: [45, 42, 0.95], on: Array.from({ length: 12 }, (_, i) => f(C(50 + Math.cos(i * Math.PI / 6) * 32, 56 + Math.sin(i * Math.PI / 6) * 32, 2.6), '#ffcf33')).join('') }), O(C(50, 56, 26.5), '#fff3dc', { sh: '#ecd0a4', at: [46, 48, 0.95], w: 4 }), raw(f(pawD(50, 57, 0.56), '#ff8a5c'))];
const stick2 = (x0, y0, x1, y1) => blob([[`M${x0} ${y0}L${x1} ${y1}`, 7.5], [`M${x1} ${y1}L${x1 + 0.1} ${y1}`, 11]], '#f4cf94', { sh: '#c98f4e' });

const ninjaHead = () => [O('M80 40C92 34 97 40 95.5 50C90 49 86 50 81 52Z M80 48C92 52 95 62 90 70C85 64 82 60 77 56Z', '#ff4d5e', { sh: '#c92a46', at: [88, 44, 0.9] }),
  O('M49 8C74 8 88 27 88 52C88 78 72 92 49 92C26 92 10 78 10 52C10 27 24 8 49 8Z', '#5563b8', { sh: '#35407f', at: [44, 28, 0.95], on: shine('M22 34Q27 22 39 17', 5.4, 0.5) + line('M20 76Q48 88 79 74', '#35407f', 4) }), O('M14 46Q48 34 84 46Q88 55 84 65Q49 72 14 65Q10 55 14 46Z', '#ffe3c2', { sh: '#efbf94', at: [48, 62, 0.98, 0.86], w: 4.2 }), eye(35, 56, 6.6), eye(63, 56, 6.6), raw(line('M24 44L42 48.5M74 44L56 48.5', INK, 5)),
  O('M12 34Q48 20 86 34L87 43Q48 31 11 43Z', '#ff4d5e', { sh: '#c92a46', at: [48, 28, 0.99, 0.8], w: 4.2 })];
const smoke = (x, y, k, c = '#f3f0ff') => at5([O('M18 74C6 72 4 56 16 51C14 36 30 28 40 36C46 22 68 22 72 38C86 36 96 48 90 60C98 70 88 80 78 77C70 88 54 86 50 79C40 88 24 86 18 74Z', c, { sh: '#c5bdea', at: [46, 36, 0.95, 0.92], w: W / k, on: line('M36 60Q46 50 56 58', '#c5bdea', 6) })], x, y, k);
const shuriken = (x, y, r, rot = 0) => [O(poly(Array.from({ length: 8 }, (_, i) => { const a = (i * 45 + rot) * Math.PI / 180, q = i % 2 ? r * 0.42 : r; return [x + Math.cos(a) * q, y + Math.sin(a) * q, 2]; })), '#cfd8ea', { sh: '#94a2c4', at: [x - 2, y - 3, 0.86], w: 4, on: f(C(x, y, r * 0.2), INK) })];

// 歌牌：一張大圖（蘋果）＋角落一個り
const card = () => [O(box(15, 6, 70, 88, 9), '#fffaf0', { sh: '#e6d8c0', at: [46, 20, 0.97, 0.96], on: line(box(23, 14, 54, 72, 5), '#2fae8c', 5.4) }), at5(FRUIT.apple(), 47, 61, 0.42), O(C(66, 27, 12), '#fffdf7', { w: 3.6 }), raw(line('M62 21.5Q61 26 62.5 29.5M70 20.5Q72 30 65.5 34', INK, 3.8))];

// 電車：原創塗裝（薄荷綠車身、奶油色腰帶、珊瑚色裙板），車頭就是一張臉
const train = () => [T('M22 92L14 96M78 92L86 96', '#94a2c4', 3), O(box(34, 3.5, 32, 14, 5), '#ffcf33', { sh: '#ef9400', at: [48, 4, 0.98, 0.76] }), O('M34 11L66 11Q86 12 88 34L90 72Q90 88 76 88L24 88Q10 88 10 72L12 34Q14 12 34 11Z', '#5fd6b7', { sh: '#2fa688', at: [46, 26, 0.96], on: f('M10.6 56L89.4 56L90 72Q90 88 76 88L24 88Q10 88 10 72Z', '#fff3dc') + f('M10.2 78L89.8 78Q88 88 76 88L24 88Q12 88 10.2 78Z', '#ff8a5c') }),
  O('M30 21L70 21Q77 22 78 31L79 47Q79 50 75 50L25 50Q21 50 21 47L22 31Q23 22 30 21Z', '#a9e2ff', { sh: '#6fbdf0', at: [48, 24, 0.97, 0.9], w: 4.2, on: line('M50 19L50 52', INK, 4) + shine('M30 41L38 29M60 41L68 29', 5, 0.9) }), eye(31, 64, 6), eye(69, 64, 6), cheeks(50, 71, 28, 4.4), raw(smile(50, 67, 7, 3.8))];

const oni = (c = '#ff4d3d', sh = '#c4263a') => [O('M26 36C16 28 13 16 18 5C28 9 37 17 39 28Z', '#ffe07a', { sh: '#ef9f1a', at: [24, 14, 0.9], on: line('M17 20L31 14M21 30L37 22', '#ef9f1a', 4) }), O('M74 36C84 28 87 16 82 5C72 9 63 17 61 28Z', '#ffe07a', { sh: '#ef9f1a', at: [74, 14, 0.9], on: line('M83 20L69 14M79 30L63 22', '#ef9f1a', 4) }),
  O(C(9.5, 60, 7, 9), c, { sh, at: [8, 54, 0.88] }), O(C(90.5, 60, 7, 9), c, { sh, at: [88, 54, 0.88] }), O('M50 21C76 21 90 38 90 58C90 81 74 94 50 94C26 94 10 81 10 58C10 38 24 21 50 21Z', c, { sh, at: [46, 36, 0.95] }),
  O('M15 45C8 36 16 27 24 29C26 19 38 17 43 23C47 16 58 16 61 23C68 17 78 21 78 30C87 29 91 38 85 45C79 49 74 45 72 41C67 47 59 45 57 40C53 46 45 45 43 40C40 46 32 46 29 41C26 47 20 49 15 45Z', '#46508a', { sh: '#2f3766', at: [46, 24, 0.95, 0.88] }), f(C(34, 60, 9.4, 10) + C(66, 60, 9.4, 10), '#fffdf7') + line(C(34, 60, 9.4, 10) + C(66, 60, 9.4, 10), INK, 3.4) + f(C(36, 61, 4.8) + C(64, 61, 4.8), INK), raw(line('M21 48.5L43 55M79 48.5L57 55', INK, 6)), raw(cheeks(50, 74, 28, 5)),
  raw(f('M32 76Q50 82 68 76Q66 89 50 89Q34 89 32 76Z', '#8a2f45') + f('M36 77.2L45 78.8L40 87ZM64 77.2L55 78.8L60 87Z', '#fffdf7') + line('M32 76Q50 82 68 76Q66 89 50 89Q34 89 32 76Z', INK, 3.8)), raw(f(C(50, 68, 6, 4), sh))];
const bean = (x, y, r = 7, rot = 0) => O(C(x, y, r, r * 0.84, rot), '#ffdf9e', { sh: '#dfa552', at: [x - 1.5, y - 2, 0.84], w: 3.8 });

const cotton = (c = '#ff9fcf', sh = '#ec6bab', hi = '#ffc9e4', face = true) => [blob([['M50 66L50 90', 7]], '#fff3dc', { sh: '#e6c08a' }), O('M50 5C62 3 72 9 74 18C87 19 94 31 88 42C95 54 86 67 73 67C67 77 56 77 50 72C44 77 33 77 27 67C14 67 5 54 12 42C6 31 13 19 26 18C28 9 38 3 50 5Z', c, { sh, at: [45, 26, 0.95, 0.94], on: line('M24 32Q31 20 45 21M70 25Q79 30 78 39M22 55Q27 62 36 61M62 64Q74 62 78 54', hi, 6) }), face ? [eye(38, 42, 5.6), eye(62, 42, 5.6), raw(cheeks(50, 51, 21, 4.8) + smile(50, 49, 5, 3.6))] : []];

const boule = (x, y, r, c = '#c3cde2', sh = '#7f8db4') => O(C(x, y, r), c, { sh, at: [x - r * 0.16, y - r * 0.3, 0.93], on: line(`M${n(x - r * 0.9)} ${n(y + r * 0.2)}Q${n(x + r * 0.1)} ${n(y + r * 0.5)} ${n(x + r * 0.84)} ${n(y - r * 0.32)}M${n(x - r * 0.68)} ${n(y + r * 0.58)}Q${n(x + r * 0.3)} ${n(y + r * 0.8)} ${n(x + r * 0.92)} ${n(y + r * 0.06)}`, sh, Math.max(3, r * 0.11)) + shine(`M${n(x - r * 0.66)} ${n(y - r * 0.12)}Q${n(x - r * 0.6)} ${n(y - r * 0.52)} ${n(x - r * 0.26)} ${n(y - r * 0.66)}`, Math.max(3.4, r * 0.17), 1) });
// 小木球（跟 3D 一樣）：原木色球身、一條亮綠腰線、外圍一圈白色描邊（在深藍輪廓的內側）
const piglet = (x, y, r) => { const d = `M${n(x - r * 0.9)} ${n(y + r * 0.08)}Q${n(x + r * 0.08)} ${n(y + r * 0.5)} ${n(x + r * 0.9)} ${n(y - r * 0.02)}`, e = Math.max(1.7, r * 0.12); return O(C(x, y, r), '#e9c794', { sh: '#bd8a4e', at: [x - r * 0.2, y - r * 0.34, 0.86], on: `<path d="${d}" fill="none" stroke="#b9f227" stroke-width="${n(r * 0.42)}"/>` + shine(`M${n(x - r * 0.58)} ${n(y - r * 0.16)}Q${n(x - r * 0.5)} ${n(y - r * 0.48)} ${n(x - r * 0.18)} ${n(y - r * 0.58)}`, Math.max(2, r * 0.17), 0.95) + line(C(x, y, r - W / 2 - e / 2 + 0.2), '#fffaf0', e + 0.4) }); };
const sand = () => O('M8 74Q22 62 50 62Q78 62 92 74Q97 88 84 92Q50 97 16 92Q3 88 8 74Z', '#f4cf94', { sh: '#d9a55c', at: [48, 64, 0.98, 0.86] });

const croissant = (x, y, k, r = 0) => at5([O('M6 66C4 50 14 34 30 28C42 20 60 20 71 28C87 34 96 50 94 66C93 74 83 74 79 67C75 58 66 53 50 53C34 53 25 58 21 67C17 74 7 74 6 66Z', '#f2ab48', { sh: '#c9762a', at: [46, 32, 0.95, 0.92], w: W / k, on: line('M22 36Q27 46 30 55M42 25Q42 38 43 52M60 24Q59 38 58 52M79 36Q73 46 70 55', '#c9762a', 4.6) + shine('M27 38Q31 33 36 31', 5, 0.8) })], x, y, k, r);
const cup = (x, y, k) => at5([O('M70 40C92 34 96 66 68 68L68 58C80 56 80 47 70 50Z', '#fffdf7', { sh: '#cfd8ea', at: [78, 46, 0.94], w: W / k }), O('M14 34L76 34L73 64Q70 84 54 84L36 84Q20 84 17 64Z', '#fffdf7', { sh: '#cfd8ea', at: [40, 44, 0.95], w: W / k, on: f('M15.6 52L74.4 52L73.4 62L16.6 62Z', '#4cb8ff') }), O(C(45, 34, 31, 9), '#8a5230', { w: W / k * 0.9 })], x, y, k);
const steam = (x, y, h = 14) => T(`M${x} ${y}Q${x - 6} ${n(y - h * 0.33)} ${x} ${n(y - h * 0.5)}T${x} ${y - h}`, '#e6f3ff', 3.4);
const platter = (y = 74) => [O(C(50, y + 3, 44, 13), '#94a2c4', {}), O(C(50, y, 44, 12.5), '#dfe6f3', { sh: '#b4c0da', at: [48, y - 5, 0.98, 0.9], on: line(C(50, y, 34, 8), '#b4c0da', 3.4) })];

// 熱氣球：直條紋
const hotair = (a, b, a2 = deep(a)) => [T('M36 66L41 80M64 66L59 80', '#e2a862', 2.6), O(box(37, 78, 26, 17, 5), WOOD[0], { sh: WOOD[1], at: [46, 79, 0.97, 0.76], on: line('M36 86L64 86', WOOD[1], 3) }), O('M50 5C75 5 89 21 89 38C89 54 73 64 65 72L35 72C27 64 11 54 11 38C11 21 25 5 50 5Z', a, { sh: a2, at: [45, 28, 0.96], on: f('M50 5C36 14 31 26 31 38C31 54 38 64 42 72L58 72C62 64 69 54 69 38C69 26 64 14 50 5Z', b) + f('M50 5C44 14 42 26 42 38C42 54 46 64 47.5 72L52.5 72C54 64 58 54 58 38C58 26 56 14 50 5Z', a) + shine('M19 38Q19 25 28 17', 5.4, 0.85) }), O(box(34, 68, 32, 7, 3), '#fff3dc', { w: 4 })];

// 國王餅：烤得金黃的圓酥皮餅，從中心往外旋的弧線刻紋（rosace；跟 3D 的餅同一種刻法）
const galette = (cut = false) => [O(C(50, 66, 45, 26), '#fffdf7', { sh: '#cfd8ea', at: [49, 60, 0.98, 0.92] }), O('M12 54C12 40 30 33 50 33C70 33 88 40 88 54L88 63C88 77 70 85 50 85C30 85 12 77 12 63Z', '#e59a3a', { sh: '#b9691e', at: [48, 50, 0.97, 0.93] }), O(C(50, 54, 38, 21), '#ffc45c', { sh: '#ec9c33', at: [47, 48, 0.96, 0.9], w: 4, on: line('M50.0 50.6Q52.8 43.2 74.0 43.7M54.8 51.9Q67.0 48.4 79.6 57.9M55.9 54.7Q68.5 57.9 62.9 69.2M52.6 57.0Q56.0 64.4 36.5 69.1M47.4 57.0Q39.0 63.1 20.3 57.6M44.1 54.7Q30.3 54.9 26.4 43.4M45.2 51.9Q36.4 46.1 50.3 37.2', '#c97a24', 3.4) + shine('M20 51Q23 43 33 39.5', 4.6, 0.85) }),
  cut ? O('M50 55L85 66C81 76 67 84.5 52 85Z', '#fff0c4', { sh: '#f0c878', at: [62, 62, 0.92], w: 4 }) : []];
// 紙皇冠：一圈金色厚紙，看得到後面內側
const papercrown = () => [O(poly([[16, 58, 2], [22, 30, 3], [36, 46, 2], [50, 24, 3], [64, 46, 2], [78, 30, 3], [84, 58, 2]]), '#d98f00', {}), O(poly([[9, 38, 4], [27, 56, 2], [36, 26, 4], [50, 54, 2], [64, 26, 4], [73, 56, 2], [91, 38, 4], [85, 80, 5], [50, 91, 14], [15, 80, 5]]), '#ffcf33', { sh: '#ef9f1a', at: [46, 46, 0.95, 0.94], on: line('M14 73Q50 90 86 73', '#fff3b0', 5) }), raw(f(C(50, 70, 5.6), '#ff4d5e') + f(C(31, 66.5, 4.6) + C(69, 66.5, 4.6), '#3d8bff'))];
// 小瓷偶：胖胖的金色小皇冠，有臉，底下一圈白瓷
const feve = () => [O('M12 38Q9 27 19 30L33 40L44 19Q50 11 56 19L67 40L81 30Q91 27 88 38L83 74Q81 86 68 86L32 86Q19 86 17 74Z', '#ffcf33', { sh: '#ef9400', at: [45, 40, 0.95, 0.94], on: f('M15.6 71L84.4 71L83 78Q80 86 68 86L32 86Q20 86 17 78Z', '#fffdf7') + shine('M23 43L26 57', 5, 0.9) }), O(C(50, 14, 7), '#4cb8ff', { w: 4 }), O(C(13, 30, 5.6), '#ff7eb6', { w: 4 }), O(C(87, 30, 5.6), '#ff7eb6', { w: 4 }), eye(38, 55, 5.4), eye(62, 55, 5.4), raw(cheeks(50, 63, 21, 4.4) + smile(50, 61, 4.6, 3.4))];

const truffle = (x, y, k, r = 0) => at5([O('M50 10C64 6 78 14 82 26C94 34 96 52 89 63C88 78 74 90 60 88C48 95 30 92 23 81C10 76 4 60 10 47C8 32 20 18 34 17C38 12 44 10 50 10Z', '#6b5560', { sh: '#46343f', at: [44, 34, 0.94], w: W / k, on: line('M36 22L46 32L40 45L26 46L20 36M46 32L62 28L72 38L66 52L50 56L40 45M66 52L76 60L70 74L56 74L50 56M26 46L24 62L34 72L48 68', '#46343f', 5) + shine('M20 42Q22 30 31 25', 5, 0.5) })], x, y, k, r);
const snout = () => [O('M50 24C76 18 95 36 93 58C91 80 72 88 50 88C28 88 9 80 7 58C5 36 24 18 50 24Z', '#fff3e6', { sh: '#efc9a4', at: [46, 36, 0.95], on: f(C(20, 64, 2.4) + C(27, 71, 2.4) + C(80, 64, 2.4) + C(73, 71, 2.4), '#d9a878') }), raw(line('M50 56L50 66M50 66Q41 78 29 72M50 66Q59 78 71 72', INK, 4.6)), O('M50 24C66 22 77 28 75 38C72 50 60 58 50 58C40 58 28 50 25 38C23 28 34 22 50 24Z', '#3a4166', { sh: '#262d4c', at: [46, 30, 0.93], on: shine('M36 33Q40 29.5 46 30', 4.6, 0.9) + f(C(39, 45, 4, 3, 30) + C(61, 45, 4, 3, -30), '#151b33') })];

// 浪：左邊一道捲起來的浪頭
const wave = () => [O('M5.5 90C5 52 22 20 52 17C76 15 91 30 90 47C89 60 74 64 66 56C61 51 63 44 69 43C61 35 46 42 46 58C46 74 66 80 94.5 76L94.5 90Q94 95 89 95L11 95Q6 95 5.5 90Z', '#3fa9ff', { sh: '#1f6fd6', at: [44, 40, 0.96], on: line('M18 82Q20 48 40 34M32 88Q29 66 37 52', '#8fd4ff', 5) + line('M56 90Q66 86 76 90', '#8fd4ff', 4.4) }), O('M42 19C38 10 48 5 54 10C59 3 70 5 71 12C79 9 87 15 85 23C93 25 96 34 91 40C96 47 91 56 83 54C78 47 84 39 76 33C68 25 52 24 42 19Z', '#fffdf7', { sh: '#cfe6f7', at: [68, 14, 0.94, 0.94], w: 4.2 })];
// 海上的修道院小島：原創造型（圓頂鐘樓加一高一矮兩座塔）
const abbey = () => [O(C(72, 27, 15), '#ffcf33', { sh: '#ff9f2e', at: [70, 23, 0.9] }), T('M46 6L46 14', '#ff7eb6', 2.4), O('M18 56Q22 42 32 39L32 30L38 30L38 26Q38 13 46 13Q54 13 54 26L54 32L62 32L62 40Q74 44 82 58Q88 66 90 74L10 74Q12 64 18 56Z', '#9a86d6', { sh: '#6a55ad', at: [42, 34, 0.94, 0.95], on: f('M12 74Q22 56 40 60Q60 52 88 74Z', '#57b96a') + f(box(42.5, 24, 7, 10, 3.4) + box(34, 42, 6, 8, 3) + box(47, 43, 6, 8, 3) + box(60, 46, 6, 8, 3), '#ffe07a') })];

Object.assign(ICON, {
  clap: () => pack(T('M50 8L50 17M29 13L34 21M71 13L66 21', '#ffcf33', 4.6), G('rotate(17 32 62)', O(box(19, 72, 25, 20, 5), '#4cb8ff', { sh: '#1f7fd6', at: [28, 78, 0.96, 0.8] }), blob([['M31 67L33 57', 24], ['M33 58L38 35', 20], ['M40 66L50 57', 11]], SKIN[0], { sh: SKIN[1] })), G('rotate(-17 68 62)', O(box(56, 72, 25, 20, 5), '#ff4d5e', { sh: '#c92a46', at: [64, 78, 0.96, 0.8] }), blob([['M69 67L67 57', 24], ['M67 58L62 35', 20], ['M60 66L50 59', 11]], SKIN[0], { sh: SKIN[1] }))),
  slash: () => pack(O('M7 88C40 84 74 56 86 6C98 44 76 92 30 94C20 95 10 92 7 88Z', '#8fe3ff', { sh: '#3fa9ff', at: [66, 62, 0.95], on: f('M20 90C52 82 78 56 87 20C92 52 70 86 32 90Z', '#fffdf7') }), T('M14 66Q38 54 52 30M12 44Q24 36 31 24', '#cfd8ea', 4.6), twinkle(83, 82, 11)),
  slap: () => pack(O(poly([[18, 66, 5], [82, 66, 5], [94, 92, 6], [6, 92, 6]]), '#fffaf0', { sh: '#e6d8c0', at: [50, 66, 0.98, 0.86], on: line(poly([[24, 72, 3], [76, 72, 3], [83, 86, 3], [17, 86, 3]]), '#2fae8c', 4.6) }), T('M10 54L18 59M90 54L82 59M7 38L14 40M93 38L86 40', '#ffcf33', 4.4), at5(palm(), 50, 44, 0.84, 184)),
  train: () => pack(at5(train(), 50, 50, 0.93)),
  beans: () => pack([[34, 31], [66, 31], [50, 23], [22, 40], [78, 40], [42, 38], [59, 38]].map(([x, y], i) => bean(x, y, 10.5, i * 37)), O(poly([[9, 42, 4], [91, 42, 4], [84, 92, 7], [16, 92, 7]]), '#f0c07a', { sh: '#c48a42', at: [46, 44, 0.96, 0.9], on: line('M10 53L90 53', '#c48a42', 4) + f('M50 60L62 72L50 84L38 72Z', '#ff4d3d') })),
  spin: () => pack(ringArrow('#ff7eb6', '#d94b8b', false)),
  boule: () => pack(boule(50, 50, 42)),
  steady: () => pack(O(box(4.5, 21, 20, 28, 5), '#ff4d5e', { sh: '#c92a46', at: [12, 22, 0.86, 0.95] }), blob([['M32 35L56 35', 23], ['M56 29L88 31', 11], ['M56 38L84 41', 11], ['M42 42L54 53', 11]], SKIN[0], { sh: SKIN[1] }), T('M34 58L34 64M62 58L62 64M84 56L84 62', '#ffcf33', 4.4), platter(80)),
  burner: () => pack(O('M52 7C58 24 80 34 80 56C80 70 68 79 50 79C32 79 20 70 20 55C20 42 30 36 33 22C41 27 44 33 45 40C52 30 50 18 52 7Z', '#ff7a2e', { sh: '#e04a1c', at: [46, 48, 0.94], on: f('M51 38C56 50 68 53 68 64C68 74 60 79 50 79C40 79 32 74 32 63C32 54 46 50 51 38Z', '#ffcf33') + f('M50 57C53 64 59 66 59 71.5C59 77 55 79 50 79C45 79 41 77 41 71C41 66 48 64 50 57Z', '#fffbe6') }), O('M24 74L76 74L69 94Q68 95.5 65 95.5L35 95.5Q32 95.5 31 94Z', '#cfd8ea', { sh: '#94a2c4', at: [46, 76, 0.96, 0.8] })),
  feve: () => pack(feve()),
  dig: () => pack(T('M14 40L8 30M27 26L23 15', '#e2a862', 5.4), O(C(90, 50, 5), '#a5673a', { w: 4 }), O('M5.5 88C8 70 24 62 38 64C52 54 80 60 90 76Q96 88 90 93Q50 97 10 93Q5 92 5.5 88Z', '#a5673a', { sh: '#7a4526', at: [46, 68, 0.96, 0.88], on: f(C(24, 80, 3.4) + C(76, 82, 3.6) + C(60, 88, 2.8), '#d99a5b') }), G('rotate(24 56 46)', T('M42 66L41 75M54 69L54 78M66 66L67 75', '#fff3dc', 4), O('M36 14L72 14L74 48C80 62 70 72 54 72C38 72 28 62 34 48Z', '#f79c3f', { sh: '#dc7a2a', at: [48, 34, 0.94], on: f('M33 50C38 44 70 44 75 50C80 62 70 72 54 72C38 72 28 62 33 50Z', '#fffaf0') }), raw(line('M47 62L47 70M61 62L61 70', INK, 4)))),
  bucket: () => pack(T('M18 38C18 1 82 1 82 38', '#cfd8ea', 4.4), coinAt(37, 36, 12.5, 4), coinAt(63, 36, 12.5, 4), coinAt(50, 30, 13.5, 4), O('M11 42L89 42L80 86Q78 94 70 94L30 94Q22 94 20 86Z', '#3d8bff', { sh: '#1d4fb8', at: [45, 46, 0.95], on: f('M11.5 42L88.5 42L86.6 53L13.4 53Z', '#8fc4ff') + shine('M25 62L28 78', 5.4, 0.8) })),
});
function ringArrow(c, sh, ccw) { // 順時針的繞圈箭頭；ccw 左右鏡射。底部留缺口
  const a = d => [50 + Math.cos(d * Math.PI / 180) * 31, 52 + Math.sin(d * Math.PI / 180) * 31], m = ([x, y]) => [ccw ? 100 - x : x, y], p = ([x, y]) => `${n(x)} ${n(y)}`, s = m(a(125)), e = m(a(12)), tip = [[62, 60], [94, 60], [80, 85]].map(m);
  return [{ ...blob([[`M${p(s)}A31 31 0 1 ${ccw ? 0 : 1} ${p(e)}`, 15]], c, { sh }) }, O(poly(tip.map(q => [...q, 4])), c, { sh, at: [80, 60, 0.94, 0.86] }), raw(`<path d="M${p(m(a(190)))}A31 31 0 0 ${ccw ? 0 : 1} ${p(m(a(250)))}" fill="none" stroke="${CREAM}" stroke-width="4.6" stroke-linecap="round" opacity=".8"/>`)];
}

Object.assign(GAME, {
  bon: () => pack(taiko(), stick2(13, 12, 38, 40), stick2(87, 12, 62, 40), T('M50 9L50 16M37 12L40 17M63 12L60 17', '#ffcf33', 4)),
  ninja: () => pack(at5(ninjaHead(), 50, 44, 0.86), smoke(27, 77, 0.53), smoke(73, 78, 0.5), shuriken(86, 17, 11, 20)),
  karuta: () => pack(at5([O(box(15, 6, 70, 88, 9), '#4cb8ff', { sh: '#1f7fd6', at: [46, 20, 0.97, 0.96] })], 53, 46, 0.78, 14), at5(card(), 40, 47, 0.82, -10), T('M87 52L91 49M82 43L84 38', '#ffcf33', 4), at5(palm(), 68, 67, 0.62, -28)),
  densha: () => pack(O(box(5.5, 83, 89, 12, 5), '#ffcf33', { sh: '#ef9400', at: [50, 83, 1, 0.74], on: f([16, 33, 50, 67, 84].map(x => C(x, 88, 2.6)).join(''), '#ef9400') }), at5(train(), 50, 45, 0.86)),
  setsubun: () => pack(at5(oni(), 56, 45, 0.86), bean(12, 68, 8.4, 20), bean(20, 86, 8.4, -30), bean(41, 87, 8, 40)),
  wataame: () => pack(G('rotate(12 50 50) translate(3 2) scale(.95)', ...cotton().flat(Infinity)), twinkle(13, 80, 9), twinkle(86, 84, 7.5)),
  petanque: () => pack(sand(), boule(28, 54, 21), boule(70, 45, 23), boule(66, 77, 16), piglet(40, 80, 12)),
  garcon: () => pack(steam(38, 24, 15), croissant(72, 45, 0.46, 8), cup(37, 42, 0.52), platter(63), O(box(41, 82, 18, 13.5, 4), '#3b4568', { sh: '#262f50', at: [46, 83, 0.9] }), blob([['M42 78L58 78', 11], ['M33 73L38 77M67 73L62 77', 8]], SKIN[0], { sh: SKIN[1] })),
  ballon: () => pack(O('M8 80C4 72 12 65 19 68C23 60 35 62 36 70C44 70 46 80 39 83L14 84Q9 84 8 80Z', '#fffdf7', { sh: '#cfe6f7', at: [22, 66, 0.94, 0.9] }), O('M64 88C61 80 69 75 74 78C79 71 90 74 90 81C97 83 96 92 90 93L70 93Q65 93 64 88Z', '#fffdf7', { sh: '#cfe6f7', at: [78, 78, 0.94, 0.9] }), at5(hotair('#ff8a5c', '#fff3dc', '#d95f38'), 50, 47, 0.92)),
  galette: () => pack(at5(galette(true), 50, 56, 0.96), at5(papercrown(), 48, 27, 0.6, -6)),
  truffe: () => pack(O('M6 76C16 66 34 70 50 66C70 62 88 68 94 78Q96 90 86 93Q50 97 14 93Q3 90 6 76Z', '#c97f37', { sh: '#96561f', at: [48, 70, 0.98, 0.86] }), truffle(50, 73, 0.46), at5(snout(), 50, 32, 0.66), T('M16 70Q10 63 16 57T16 45M84 70Q90 63 84 57T84 45', '#ffcf33', 4)),
  maree: () => pack(at5(abbey(), 53, 46, 0.88), O('M5.5 88L5.5 74C8 56 24 50 35 58C40 62 38 70 32 69C38 76 48 74 54 66C62 58 74 60 78 68C84 74 90 72 94.5 68L94.5 88Q94 95 87 95L13 95Q6 95 5.5 88Z', '#3fa9ff', { sh: '#1f6fd6', at: [46, 64, 0.98, 0.9], on: line('M17 84Q25 79 33 84M58 84Q66 79 74 84', '#bfe9ff', 4.4) }), raw(line('M9.6 72C13 60 25 56 33 61', '#fffdf7', 5.4))),
});
// 說明卡、手機提示、大螢幕提示用的
const pig = () => { const c = '#a56a45', sh = '#7a4a2c'; return [O('M20 34C10 26 8 14 14 7C26 9 36 17 38 28Z', c, { sh, at: [22, 14, 0.9], on: f('M22 30C17 24 15 18 17 14C24 16 29 21 31 27Z', '#ffb3a6') }), O('M80 34C90 26 92 14 86 7C74 9 64 17 62 28Z', c, { sh, at: [78, 14, 0.9], on: f('M78 30C83 24 85 18 83 14C76 16 71 21 69 27Z', '#ffb3a6') }),
  O('M50 17C76 17 92 34 92 56C92 80 75 93 50 93C25 93 8 80 8 56C8 34 24 17 50 17Z', c, { sh, at: [46, 32, 0.95], on: f('M42 17L58 17L54 36L50 42L46 36Z', sh) }), eye(29, 49, 5.8), eye(71, 49, 5.8), raw(line('M19 37L38 43M81 37L62 43', INK, 5)),
  O('M27 78C20 74 18 66 22 58C28 60 33 66 34 74Z', '#fffdf7', { w: 4 }), O('M73 78C80 74 82 66 78 58C72 60 67 66 66 74Z', '#fffdf7', { w: 4 }), O(C(50, 69, 21, 15.5), '#ffb3a6', { sh: '#e88a80', at: [47, 62, 0.94], w: 4.2 }), raw(f(C(42.5, 69, 4, 5.6) + C(57.5, 69, 4, 5.6), '#7a3b3b'))]; };
const flagTri = (x, y, r, c, sh) => G(`rotate(${r} ${x} ${y})`, O(poly([[x - 14.5, y, 4], [x + 14.5, y, 4], [x, y + 43, 5]]), c, { sh, at: [x - 4, y, 0.92, 0.94] }));

Object.assign(ICON, {
  fanion: () => pack(T('M8 22Q50 44 92 22', '#ffcf33', 4), flagTri(22, 30, 10, '#3d6bff', '#2446c4'), flagTri(50, 36, 0, '#fffdf7', '#d3dcec'), flagTri(78, 30, -10, '#ff4d4d', '#c4263a'), O(C(8.5, 21, 5.4), '#ffcf33', { w: 4 }), O(C(91.5, 21, 5.4), '#ffcf33', { w: 4 })),
  arrowl: () => pack(arrow('#4cb8ff', '#1f7fd6')('l')), arrowr: () => pack(arrow('#ff7eb6', '#d94b8b')('r')), arrowu: () => pack(arrow('#ffc028', '#e88a00')('u')),
  rest: () => pack(O(C(50, 50, 43), '#8f9bc8', { sh: '#6270a6', at: [45, 38, 0.95], on: shine('M17 42Q21 26 35 18', 5, 0.7) }), O(box(29, 28, 16, 44, 6), '#fffdf7', { sh: '#cfd8ea', at: [35, 34, 0.86, 0.97] }), O(box(55, 28, 16, 44, 6), '#fffdf7', { sh: '#cfd8ea', at: [61, 34, 0.86, 0.97] })),
  question: () => pack(O(C(50, 50, 43), '#fff3dc', { sh: '#e0cda6', at: [45, 38, 0.95] }), raw(line('M35 39C35 20 66 20 66 38C66 50 50 49 50 62', INK, 12) + f(C(50, 77.5, 7.2), INK))),
  log: () => pack(G('translate(4 7) scale(.92) rotate(-14 50 54)', T('M58 30L66 17', '#a5673a', 5), leaf(66, 18, 0, 0.72), O('M24 30L78 30C89 30 94 42 94 54C94 66 89 78 78 78L24 78Z', '#b9743f', { sh: '#8a5028', at: [50, 30, 0.98, 0.84], on: line('M48 42L68 42M58 53L82 53M50 65L70 65', '#8a5028', 4.6) }), O(C(24, 54, 17, 24.5), '#ffdf9e', { sh: '#e6b566', at: [22, 46, 0.94], on: line(C(24, 54, 9, 14), '#d99a4e', 4) + f(C(24, 54, 3, 4.6), '#d99a4e') }))),
  ninja: () => pack(ninjaHead()),
  scroll: () => pack(O('M20 26L80 26L80 74L20 74Z', '#fff3dc', { sh: '#e6cf9e', at: [50, 30, 1, 0.94], on: line('M35 41L62 41M35 52L66 52M35 63L54 63', '#8a6fc4', 5) }), T('M16 12L16 88M84 12L84 88', '#ffcf33', 5), O(box(8, 19, 16, 62, 6), '#8f6bff', { sh: '#6238cf', at: [12, 24, 0.8, 0.97] }), O(box(76, 19, 16, 62, 6), '#8f6bff', { sh: '#6238cf', at: [80, 24, 0.8, 0.97] })),
  card: () => pack(at5(card(), 50, 50, 0.97, 5)),
  door: () => pack(O(box(6, 6, 88, 88, 11), '#5fd6b7', { sh: '#2fa688', at: [47, 12, 0.98, 0.94] }), O(box(18, 18, 64, 76, 4), '#ffe9a8', { on: f(box(18, 80, 64, 16, 1), '#ffcf33') }), O(box(18, 18, 15, 76, 3), '#fff3dc', { sh: '#e0cda6', at: [24, 20, 0.82, 1], on: f(box(22, 28, 7, 24, 3), '#a9e2ff') }), O(box(67, 18, 15, 76, 3), '#fff3dc', { sh: '#e0cda6', at: [73, 20, 0.82, 1], on: f(box(71, 28, 7, 24, 3), '#a9e2ff') }), O(poly([[50, 32, 4], [66, 51, 4], [57, 51, 2], [57, 73, 3], [43, 73, 3], [43, 51, 2], [34, 51, 4]]), '#ff4d5e', { sh: '#c92a46', at: [47, 40, 0.92, 0.95], w: 4.2 })),
  yellowline: () => pack(O(box(6, 6, 88, 88, 11), '#dfe3f0', { sh: '#b4bdd6', at: [48, 12, 0.98, 0.95], on: f('M6 17Q6 6 17 6L83 6Q94 6 94 17L94 26L6 26Z', '#5b6894') + f('M6 28H94V49H6Z', '#ffcf33') + f([18, 34, 50, 66, 82].map(x => C(x, 38.5, 4.6)).join(''), '#e39a00') + line('M7 27L93 27M7 50L93 50', INK, 4) }), O(poly([[50, 93, 5], [27, 72, 5], [40, 72, 2], [40, 57, 4], [60, 57, 4], [60, 72, 2], [73, 72, 5]]), '#ff4d5e', { sh: '#c92a46', at: [46, 62, 0.92, 0.94], w: 4.2 })),
  oni: () => pack(oni()),
  fuku: () => pack(at5([O('M50 6C78 6 92 26 92 50C92 66 88 80 80 88L20 88C12 80 8 66 8 50C8 26 22 6 50 6Z', '#3f4877', { sh: '#2b3257', at: [46, 26, 0.95] }), O(C(50, 9, 10, 6.6), '#ffcf33', { sh: '#ef9400', at: [47, 7, 0.88], w: 4 }), O('M50 23C58 33 76 34 82 48C88 70 72 94 50 94C28 94 12 70 18 48C24 34 42 33 50 23Z', '#fffaf0', { sh: '#ecd9cf', at: [47, 42, 0.95] }), f(C(27, 68, 8.6, 7) + C(73, 68, 8.6, 7), '#ff9fb0'), raw(line('M27 56Q35 47 43 56M57 56Q65 47 73 56', INK, 5) + f(C(37, 43, 4.4, 2.8) + C(63, 43, 4.4, 2.8), '#6b76a8')), raw(f('M41 74Q46 71 50 74Q54 71 59 74Q56 83 50 83Q44 83 41 74Z', '#ff4d5e') + line('M41 74Q46 71 50 74Q54 71 59 74Q56 83 50 83Q44 83 41 74Z', INK, 3.2) + line('M48 65Q50 67 52 65', '#d9a890', 3.6))], 50, 50, 0.95)),
  spinr: () => pack(ringArrow('#4cb8ff', '#1f7fd6', true)),
  cotton: () => pack(cotton('#ff9fcf', '#ec6bab', '#ffd6ea', false), raw(line('M50 57C38 57 33 46 39 38C46 29 61 32 62 43C62 50 53 52 50 46', '#ec6bab', 5.4))),
  sell: () => pack(at5(cotton('#ff9fcf', '#ec6bab', '#ffd6ea', false), 34, 42, 0.68, -8), coinAt(68, 67, 24), T('M66 24Q80 22 82 32', '#57cc5a', 4.6), O(poly([[73, 31, 3], [92, 31, 3], [82, 43, 3]]), '#57cc5a', { w: 4 })),
  wind: () => pack(at5(blob([['M8 36L58 36C74 36 76 15 62 14C54 14 50 20 53 26', 9], ['M16 54L78 54C96 54 95 32 81 33C76 34 73 38 74 42', 9], ['M8 72L52 72C66 72 68 90 55 90C49 90 46 86 47 82', 9]], '#a9e2ff', { sh: '#5fb6f0' }), 48.5, 48, 0.9)),
  cochonnet: () => pack(O(C(50, 78, 44, 16), '#f4cf94', { sh: '#d9a55c', at: [48, 72, 0.98, 0.9], on: line(C(50, 78, 32, 9.6), '#c98f4e', 4) }), piglet(50, 50, 30)),
  tray: () => pack(steam(37, 30, 17), croissant(71, 52, 0.5, 6), cup(36, 49, 0.58), platter(76)),
  flagtable: () => pack(T('M50 48L50 8', '#cfd8ea', 4), O('M52 8L82 14Q86 16 82 19L52 32Z', '#ffcf33', { sh: '#ef9400', at: [56, 14, 0.92] }), T('M50 66L50 88M50 86L30 92M50 86L70 92', '#8a93b8', 5), O('M7 55L93 55L88 72Q80 80 72 73Q61 82 50 74Q39 82 28 73Q20 80 12 72Z', '#4cb8ff', { sh: '#1f7fd6', at: [46, 58, 0.98, 0.9] }), O(C(50, 54, 43, 12.5), '#fffdf7', { sh: '#cfd8ea', at: [48, 50, 0.98, 0.9] }), T('M50 53L50 44', '#cfd8ea', 4)),
  hotair: () => pack(hotair('#3d8bff', '#ffcf33')),
  goldring: () => pack(blob([[C(50, 50, 29, 32.5), 12]], '#ffcf33', { sh: '#ef9400', on: shine('M20.6 43Q24 28 36 21.5', 4, 0.95) }), leaf(30, 72, 127, 0.72), leaf(29, 71, 217, 0.72), leaf(70, 28, -53, 0.72), leaf(71, 29, 37, 0.72)),
  stormcloud: () => pack(O('M25 60C11 60 5 51 7 42C9 33 17 29 24 31C26 16 38 7 52 8C63 9 71 16 73 25C85 23 94 32 94 43C94 54 86 60 75 60Z', '#5d6f8c', { sh: '#3d4c66', at: [47, 14, 0.96, 0.9], on: shine('M33 28Q36 18 47 16', 5, 0.5) }), raw(line('M31 33L43 38M69 33L57 38', INK, 4.8)), eye(39, 44, 4.8), eye(61, 44, 4.8), O(poly([[29, 60, 2], [44, 60, 2], [38, 70, 2], [48, 70, 3], [24, 95, 3], [30, 78, 2], [19, 78, 3]]), '#ffcf33', { sh: '#ff9f2e', at: [30, 62, 0.9], w: 4.2 }), O(poly([[63, 60, 2], [78, 60, 2], [72, 70, 2], [82, 70, 3], [58, 95, 3], [64, 78, 2], [53, 78, 3]]), '#ffcf33', { sh: '#ff9f2e', at: [64, 62, 0.9], w: 4.2 })),
  galette: () => pack(at5(galette(), 50, 50, 0.98)),
  papercrown: () => pack(at5(papercrown(), 50, 49, 0.98)),
  nose: () => pack(at5(snout(), 50, 63, 0.8), T('M29 32Q22 26 29 20T29 10M50 26Q43 21 50 16T50 9M71 32Q64 26 71 20T71 10', '#ffcf33', 4.4)),
  truffle: () => pack(truffle(50, 50, 0.97)),
  boar: () => pack(pig()),
  wave: () => pack(at5(wave(), 50, 49, 0.97)),
  bell: () => pack(O(C(50, 82, 11), '#ef9400', { sh: '#c96f00', at: [47, 78, 0.88] }), O(C(50, 13, 8), '#cfd8ea', { w: 4.2, on: f(C(50, 13, 2.6), INK) }), O('M50 18C70 18 77 33 78 49C79 61 83 66 90 72Q93 80 84 81L16 81Q7 80 10 72C17 66 21 61 22 49C23 33 30 18 50 18Z', '#ffc61a', { sh: '#ef9400', at: [44, 32, 0.95], on: line('M18 68L82 68', '#ef9400', 4.6) + shine('M33 50Q33 35 42 29', 5.4, 0.9) })),
  shell: () => pack(O(poly([[34, 78, 3], [66, 78, 3], [72, 93, 5], [28, 93, 5]]), '#ffa6c6', { sh: '#e8719c', at: [47, 80, 0.94, 0.8] }), O('M50 88C42 88 14 66 8 46C5 36 13 29 20 32C19 20 31 13 38 20C41 8 59 8 62 20C69 13 81 20 80 32C87 29 95 36 92 46C86 66 58 88 50 88Z', '#ffa6c6', { sh: '#e8719c', at: [46, 36, 0.95], on: line('M50 80L50 24M45 78L31 32M55 78L69 32M40 74L17 46M60 74L83 46', '#e8719c', 4.4) + shine('M23 41Q25 37 28 36', 4.6, 0.9) })),
});
/** 介面圖示。單色的（paw check sound mute full back clock）用 currentColor，其他全彩。 */
export const icon = name => (Object.hasOwn(ICON, name) ? ICON[name] : ICON.star)();
/** 設施的選單圖示：tour rain crown mill paint bomb ring kart run brawl maze fruit ball daruma kingyo sushi hanabi mochi crane bon ninja karuta densha setsubun wataame petanque garcon ballon galette truffe maree。 */
export const gameIcon = id => (Object.hasOwn(GAME, id) ? GAME[id] : GAME.tour)();
export const ITEM_ICON_NAMES = Object.keys(ITEM), ICON_NAMES = Object.keys(ICON), GAME_ICON_NAMES = Object.keys(GAME);
