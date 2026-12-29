// 法式滾球（La pétanque）：梧桐樹下的礫石球場，一場四回（mène）。每回裁判先丟出小木球（cochonnet），大家同時把三顆鐵球丟過去，最後量距離，離小木球最近的人分最多。
// 搖桿＝落點（位置式）：推到哪，地上的圈就在哪；放開搖桿，圈留在原地。A 短按＝高拋（pointer，落地只滾一點點），按住 0.35 秒再放＝平射（tirer，貼著地面飛過去把別人的球打飛）。
// 毛孩站在球場南邊不會走動；鐵球、小木球的物理由這個檔自己管（圓對圓、礫石地的摩擦、木框反彈），固定步長、每一格輪流從不同的球開始算。
import { makeGame } from '../core/game.js';
import { clamp, lerp, rng32, TAU } from '../core/util.js';

const hyp = Math.hypot, CZ = -1.2, HD = 4.2, HWOF = n => (n <= 4 ? 6.4 : n <= 6 ? 7 : 7.6), HOME = 4.9; // 球場中心的 z、半深、半寬；毛孩站的 z
const BR = 0.31, CR = 0.2, NEAR = 0.9, HOLD = 0.35, ROUNDS = 4, NB = 3, SWING = 0.11, OUT = 0.22, WALL = 0.42; // 鐵球、小木球的半徑；貼球的距離；按多久算平射；毛孩擺臂到底、出手的時間
const PTS = n => (n <= 4 ? [10, 6, 3, 1] : n <= 6 ? [12, 8, 5, 3, 2, 1] : [14, 9, 6, 4, 3, 2, 1, 1]);
export const homeX = (i, n) => (i - (n - 1) / 2) * Math.min(2.4, 14.6 / Math.max(1, n));
const spread = (x, z, hx) => 0.2 + 0.05 * hyp(x - hx, z - HOME); // 手抖：越遠落點圈越大
const cm = d => Math.round(d * 30); // 量給人看的公分數

export default {
  id: 'petanque', name: '法式滾球', tag: '離小球最近的贏', fr: 'La pétanque', scene: 'fete', kit: 'PQ', a: 'none', secs: 64, time: 'afternoon', music: 'balade', noB: true, pops: false,
  how: '把鐵球丟到小木球旁邊，最近的人分最多',
  keys: ['丟', '短按高拋，按住平射'], stick: '瞄準落點', legend: [['cochonnet', '離它越近越好'], ['boule', '每回 3 顆']],
  sayAt: 'left', clockAt: 'right',
  arena: () => ({ shape: 'none' }), lineup: { shape: 'rect', hw: 8, hd: 4.8, floor: 'stone', edge: 'fence' },
  cam: n => { const k = n <= 4 ? 0.86 : n <= 6 ? 0.91 : 0.97; return { p: [0, 12.8 * k, 16.4 * k], l: [0, 0, 0.35], f: 37, focus: 20 * k, range: 20, dof: 0.32 }; },
  cam0: n => ({ p: [-6.2, n > 4 ? 11.6 : 10.4, n > 4 ? 14.8 : 13.2], l: [0, 0, 0.4], f: 39, focus: 19, range: 30, dof: 0.2 }),
  awards: [{ k: 'near', t: '貼球王', w: v => `${v} 次最靠近小木球`, min: 2 }, { k: 'tir', t: '神射手', w: v => `撞開別人的球 ${v} 次`, min: 3 }],
  ev: {
    pqthrow(e, H) { H.play('boulethrow', { p: e.tir ? 0.85 : 1.1 }); H.fx(e.p, 'tap'); }, pqcharge(e, H) { H.fx(e.p, 'tap'); }, pqland(e, H) { H.play('bouleland', { v: e.tir ? 0.9 : 0.65, p: e.tir ? 0.85 : 1 }); },
    pqclack(e, H) { H.play('clack', { v: clamp(0.35 + e.v * 0.09, 0.35, 1), p: 0.94 + (e.v % 1) * 0.12 }); if (e.v > 5) H.shake(0.12); }, pqcoch(e, H) { H.play('cochon'); },
    pqtir(e, H) { H.fx(e.p, 'good', e.car ? 'Carreau ! +2' : '撞開了 +1'); H.fx(e.o, 'hit', '球被撞開了'); if (e.car) { H.play('mene', { p: 1.25, v: 0.6 }); H.shake(0.15); } },
    pqmene(e, H) { H.play('mene'); }, pqrank(e, H) { H.fx(e.p, 'tap'); }, pqpay(e, H) { H.play('coin', { p: 1.1, v: 0.7 }); H.fx(e.p, 'good', `第 ${e.j + 1} 近 +${e.n}`); }, pqtape(e, H) { H.play('tape', { p: 0.9 + e.i * 0.08 }); }, pqwin(e, H) { H.play('mene', { p: 1.2 }); H.fx(e.p, 'good', `最近！+${e.n}`); H.shake(0.1); },
  },
  hw: HWOF, CZ, HD, BR, CR, NEAR, homeX,
  make(env) {
    const n = env.ps.length, r = env.rng, mod = this, HW = HWOF(n), hx = env.ps.map((_, i) => homeX(i, n)), kb = env.ps.map(p => !!p.local && String(p.pid || '').startsWith('kb')); let g, sim, st;
    const gs = () => clamp((r() + r() + r() - 1.5) * 0.9, -1, 1), Z = () => env.ps.map(() => 0);
    const mine = i => g.balls.filter(b => b.own === i);
    const dist = b => Math.max(0, hyp(b.x - g.c.x, b.z - g.c.z) - BR - CR); // 邊到邊的距離
    const best = i => { let m = null, d = 1e9; for (const b of g.balls) if (b.own === i && b.s === 2) { const e = dist(b); if (e < d) { d = e; m = b; } } return m && { b: m, d }; };
    const board = () => { const L = []; for (let i = 0; i < n; i++) { const q = best(i); if (q) L.push({ i, b: q.b, d: q.d }); } return L.sort((a, b) => a.d - b.d); };

    // ───── 一回（mène） ─────
    function mene(k) {
      g.round = k; g.ph = 'toss'; g.pt = 0; g.balls.length = 0; g.meas = null; g.q.forEach(q => { q.left = NB; q.st = 0; q.t = 9; q.cd = 0; q.press = false; q.msg = ''; });
      let x = 0, z = 0; for (let t = 0; t < 12; t++) { x = (r() * 2 - 1) * (HW - 1.9); z = CZ + (r() * 2 - 1) * (HD - 1.5); if (hyp(x - g.c.x, z - g.c.z) > 3.4) break; } // 跟上一回離遠一點
      const x0 = -HW - 0.55, z0 = CZ - 2.2, T = 0.85; Object.assign(g.c, { s: 1, x: x0, y: 0.9, z: z0, t: 0, T, x0, z0, x1: x, z1: z, vx: 0, vz: 0, y0: 0.9, h: 2.2 });
      st.coins.length = 0; if (st.live) { const m = 3 + Math.ceil(n * 0.75); for (let i = 0; i < m; i++) { let cx = 0, cz = 0; for (let t = 0; t < 30; t++) { cx = (r() * 2 - 1) * (HW - 0.9); cz = CZ + (r() * 2 - 1) * (HD - 0.8); const d = hyp(cx - x, cz - z); if (d > 2.4 && (i % 2 === 0 || d < 4)) break; } sim.coin(cx, cz, { y: 5 + r() * 3, life: 40 }); } /* 離小木球 2 格以內不放（不要擋住目標），一半放在它的外圍，丟過去還是容易順路撿到 */ }
      if (st.live && k === ROUNDS - 1 && !st.fin) { st.fin = true; sim.ev('gold', {}); } sim.ev('pqmene', { n: k + 1 });
    }
    function launch(q, i) { // 出手：從手的位置飛到落點
      const p = st.ps[i], tir = q.tir, s = spread(q.ax, q.az, hx[i]) * (tir ? 0.75 : 1), a = r() * TAU, e = Math.sqrt(r()) * s; let tx = clamp(q.lx + Math.cos(a) * e, -HW + WALL, HW - WALL), tz = clamp(q.lz + Math.sin(a) * e, CZ - HD + WALL, CZ + HD - WALL);
      const yaw = p.yaw, sx = p.x + (Math.cos(yaw) * -0.28 + Math.sin(yaw) * 0.51) * 1.14, sz = p.z + (Math.sin(yaw) * 0.28 + Math.cos(yaw) * 0.51) * 1.14, dx = tx - sx, dz = tz - sz, d = hyp(dx, dz) || 1, ux = dx / d, uz = dz / d, back = tir ? 0.25 : Math.min(0.32, d * 0.1); tx -= ux * back; tz -= uz * back; // 落地後還會滾：落點往回縮一點，停下來才會在圈裡
      g.balls.push({ id: st.n++, own: i, k: NB - q.left, s: 1, tir, x: sx, y: 0.48, z: sz, x0: sx, z0: sz, y0: 0.48, x1: tx, z1: tz, ux, uz, t: 0, T: tir ? 0.16 + d / 21 : 0.62 + d * 0.028, h: tir ? 0.3 : 1.7 + d * 0.13, vx: 0, vz: 0, hit: null, val: 0 });
      q.left--; g.thrown[i]++; sim.ev('pqthrow', { p: i, x: sx, z: sz, tir: tir ? 1 : 0 });
    }
    function ground(b, soft) { const v = b.tir ? 8.4 : 2.1; b.s = 2; b.vx = b.ux * v; b.vz = b.uz * v; b.y = soft ? b.y : 0; b.vy = 0; if (!soft) sim.ev('pqland', { p: b.own, x: b.x, z: b.z, tir: b.tir ? 1 : 0, dx: b.ux, dz: b.uz }); }
    function hands(i, dt) { // 瞄準、按住蓄力、出手
      const p = st.ps[i], q = g.q[i], I = p.in, m = Math.min(1, hyp(I.x, I.y)); q.t += dt; q.cd -= dt; if (q.msgT > 0 && (q.msgT -= dt) <= 0) q.msg = '';
      if (q.want) { q.gx = q.want[0]; q.gz = q.want[1]; } // 電腦直接給想瞄的地方
      else if (kb[i]) { if (m > 0.1) { q.gx = clamp(q.gx + (I.x / Math.max(1, hyp(I.x, I.y))) * 7.5 * dt, -HW + 0.4, HW - 0.4); q.gz = clamp(q.gz + (I.y / Math.max(1, hyp(I.x, I.y))) * 7.5 * dt, CZ - HD + 0.4, CZ + HD - 0.4); } } // 鍵盤只有八個方向：改成移動落點圈，放開就停
      else { // 手機、手把：推到哪，落點就在哪。放開的瞬間搖桿會彈回中間：退回到 0.1 秒前瞄的地方，留在那裡
        const H = q.hist, fast = H.length > 5 && H[H.length - 6][0] - m > 0.3; if (fast && !q.rel) { q.rel = true; const o = H[Math.max(0, H.length - 7)]; q.gx = o[1]; q.gz = o[2]; q.relM = m; } if (q.rel && m > 0.16 && m > q.relM + 0.08) q.rel = false; else if (q.rel) q.relM = Math.min(q.relM, m);
        if (!q.rel && m > 0.14) { const k = (m - 0.14) / 0.82, M = Math.max(Math.abs(I.x), Math.abs(I.y)) || 1, s = Math.min(1, k) / M; q.gx = clamp(I.x * s, -1, 1) * (HW - 0.4); q.gz = CZ + clamp(I.y * s, -1, 1) * (HD - 0.4); } H.push([m, q.gx, q.gz]); if (H.length > 9) H.shift();
      }
      const k = 1 - Math.exp(-(q.want ? 7 : 24) * dt); q.ax += (q.gx - q.ax) * k; q.az += (q.gz - q.az) * k; if (q.st < 3) { const w = Math.atan2(q.ax - p.x, q.az - p.z); p.yaw += Math.atan2(Math.sin(w - p.yaw), Math.cos(w - p.yaw)) * (1 - Math.exp(-14 * dt)); }
      if (q.st === 1) { q.t = Math.min(q.t, SWING); q.h += dt; if (q.h >= HOLD && !q.ch) { q.ch = true; sim.ev('pqcharge', { p: i }); } if (!I.a || g.ph !== 'throw' && st.live) { q.tir = q.h >= HOLD; q.st = 2; q.lx = q.ax; q.lz = q.az; q.ch = false; } } // 按住：手停在最後面；放開才丟
      else if (q.st === 2) { if (q.t >= OUT) { q.st = 3; q.cd = 0.42; launch(q, i); } } else if (q.st === 3 && q.cd <= 0) q.st = 0;
    }
    // ───── 物理 ─────
    function hitTir(a, b, v) { // a 撞到 b：平射撞開別人的球才記
      const t = a.tir && !a.hit ? a : b.tir && !b.hit ? b : null; if (!t || v < 2) return; const o = t === a ? b : a; if (o.own === t.own || o.s !== 2) return; t.hit = { o, x: t.x, z: t.z, ox: o.x, oz: o.z, near: dist(o) < 2.4 };
    }
    function coll(a, b, ma, mb, R) {
      const dx = b.x - a.x, dz = b.z - a.z, d = hyp(dx, dz); if (d >= R) return 0; const nx = d > 1e-4 ? dx / d : 1, nz = d > 1e-4 ? dz / d : 0, wa = mb / (ma + mb), o = Math.min(R - d, 0.12); a.x -= nx * o * wa; a.z -= nz * o * wa; b.x += nx * o * (1 - wa); b.z += nz * o * (1 - wa);
      const rv = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz; if (rv >= 0) return 0; const e = -rv > 1 ? 1.86 : 1; a.vx += nx * rv * wa * e; a.vz += nz * rv * wa * e; b.vx -= nx * rv * (1 - wa) * e; b.vz -= nz * rv * (1 - wa) * e; return -rv;
    }
    function balls(dt) {
      const B = g.balls, c = g.c, m = B.length; g.tick++;
      for (const o of B) if (o.s === 1) { o.t += dt; const u = Math.min(1, o.t / o.T); o.x = lerp(o.x0, o.x1, u); o.z = lerp(o.z0, o.z1, u); o.y = o.y0 * (1 - u) + 4 * o.h * u * (1 - u); if (u >= 1) ground(o); else if (u > 0.6 && o.y < 0.42) for (const q of B) if (q !== o && q.s === 2 && hyp(q.x - o.x, q.z - o.z) < BR * 1.95) { ground(o, true); break; } }
      if (c.s === 1) { c.t += dt; const u = Math.min(1, c.t / c.T); c.x = lerp(c.x0, c.x1, u); c.z = lerp(c.z0, c.z1, u); c.y = c.y0 * (1 - u) + 4 * c.h * u * (1 - u); if (u >= 1) { c.s = 2; c.y = 0; const d = hyp(c.x1 - c.x0, c.z1 - c.z0) || 1; c.vx = ((c.x1 - c.x0) / d) * 1.4; c.vz = ((c.z1 - c.z0) / d) * 1.4; sim.ev('pqcoch', { x: c.x, z: c.z, land: 1 }); } }
      const roll = (o, R, fr, dr) => { if (o.s !== 2) return; if (o.y > 0) { o.vy = (o.vy || 0) - 22 * dt; o.y = Math.max(0, o.y + o.vy * dt); if (!o.y) o.vy = 0; } const v = hyp(o.vx, o.vz); if (v > 0) { const w = Math.max(0, v - (fr + dr * v) * dt) / v; o.vx *= w; o.vz *= w; o.x += o.vx * dt; o.z += o.vz * dt; if (v < 0.05) o.vx = o.vz = 0; } const X = HW - R, z0 = CZ - HD + R, z1 = CZ + HD - R; if (Math.abs(o.x) > X) { o.x = Math.sign(o.x) * X; if (o.x * o.vx > 0) o.vx *= -0.4; } if (o.z < z0) { o.z = z0; if (o.vz < 0) o.vz *= -0.4; } else if (o.z > z1) { o.z = z1; if (o.vz > 0) o.vz *= -0.4; } };
      for (const o of B) roll(o, BR, 5.4, 0.9); roll(c, CR, 3.4, 0.8);
      for (let it = 0; it < 2; it++) for (let i = 0; i < m; i++) { const a = B[(i + g.tick) % m]; if (a.s !== 2 || a.y > 0.4) continue; for (let j = i + 1; j < m; j++) { const b = B[(j + g.tick) % m]; if (b.s !== 2 || b.y > 0.4) continue; const v0 = hyp(a.vx, a.vz) > hyp(b.vx, b.vz), v = coll(a, b, 1, 1, BR * 2); if (v > 0.6) { hitTir(v0 ? a : b, v0 ? b : a, v); sim.ev('pqclack', { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, v }); } }
        if (c.s === 2) { const v = coll(a, c, 1, 0.16, BR + CR); if (v > 0.35) { const s = hyp(c.vx, c.vz); if (s > 5.5) { c.vx *= 5.5 / s; c.vz *= 5.5 / s; } sim.ev('pqcoch', { x: c.x, z: c.z, v }); } } }
      if (st.live) for (const o of B) { if (o.s !== 2) continue; for (const q of st.coins) if (!q.dead && q.y < 0.8 && hyp(q.x - o.x, q.z - o.z) < BR + 0.36) { q.dead = true; const p = st.ps[o.own]; p.coins += q.k; p.got += q.k; sim.ev('coin', { p: p.i, v: q.k, x: q.x, y: 0.2, z: q.z, c: 1, x2: 0 }); } } if (st.coins.some(q => q.dead)) st.coins = st.coins.filter(q => !q.dead);
      for (const o of B) if (o.hit && !o.hit.done && still(o) && still(o.hit.o)) { const h = o.hit; h.done = true; if (hyp(h.o.x - h.ox, h.o.z - h.oz) < 0.8 || !h.near) continue; const car = hyp(o.x - h.x, o.z - h.z) < 0.62, p = st.ps[o.own], v = car ? 2 : 1; g.tir[o.own]++; if (st.live) { p.coins += v; p.got += v; } sim.ev('pqtir', { p: o.own, o: h.o.own, x: o.x, z: o.z, n: v, car: car ? 1 : 0 }); }
    }
    const still = o => o.s === 2 && !o.vx && !o.vz;
    const calm = () => still(g.c) && g.balls.every(still) && g.q.every(q => q.st !== 1 && q.st !== 2);
    function measure() {
      const L = board(), P = PTS(n), k = st.fin ? 2 : 1; g.ph = 'meas'; g.pt = 0; g.meas = L.map((o, j) => { let near = 0; for (const b of g.balls) if (b.own === o.i && dist(b) < NEAR - BR) near++; return { i: o.i, id: o.b.id, x: o.b.x, z: o.b.z, d: o.d, v: ((P[j] ?? 2) + near) * k, near }; }); g.paid = 0; g.taped = 0; g.rest = Math.max(0, L.length - 4); g.t0 = g.rest ? 1.0 : 0.45; g.dt = g.rest ? 0.26 : 0.32; g.told = 0; /* 五個人以上：先亮第五名以後的名次，再拉捲尺 */
    }
    function step(dt) {
      g.pt += dt; for (let k = 0; k < n; k++) hands((k + g.tick) % n, dt); balls(dt); if (!st.live) { if (g.ph === 'toss' && g.c.s === 2 && g.pt > 1.1) { g.ph = 'throw'; g.pt = 0; } else if (g.ph === 'throw' && !g.end && g.q.every(q => !q.left) && calm() && g.pt > 2) mene(0); return; }
      const T = (st.secs / ROUNDS) * (g.round + 1); // 這一回最晚到什麼時候
      if (g.ph === 'toss') { if (g.c.s === 2 && g.pt > 1.0) { g.ph = 'throw'; g.pt = 0; } }
      else if (g.ph === 'throw') { if (st.t > T - 4.9) { g.ph = 'settle'; g.pt = 0; } else if (g.q.every(q => !q.left && q.st === 0) && calm()) { g.ph = 'settle'; g.pt = 0; } }
      else if (g.ph === 'settle') { if (g.pt > 0.25 && calm() || g.pt > 1.7) { for (const o of [...g.balls, g.c]) if (o.s === 2) o.vx = o.vz = 0; measure(); } }
      else if (g.ph === 'meas') {
        const M = g.meas, m = Math.min(M.length, 4), pay = (o, j) => { const p = st.ps[o.i], q = g.q[o.i]; q.msg = j ? `第 ${j + 1} 近 +${o.v}` : `最近！+${o.v}`; q.msgT = 2.4; q.top = !j; p.coins += o.v; p.got += o.v; if (!j) { g.near[o.i]++; sim.ev('pqwin', { p: o.i, x: o.x, z: o.z, n: o.v, d: o.d, id: o.id }); } else if (j < 4) sim.ev('pqpay', { p: o.i, x: o.x, z: o.z, n: o.v, j }); };
        while (g.told < g.rest && g.pt > 0.55 + g.told * 0.08) { const j = M.length - 1 - g.told++, o = M[j]; pay(o, j); sim.ev('pqrank', { p: o.i, x: o.x, z: o.z, j }); }
        while (g.taped < m && g.pt > g.t0 + g.taped * g.dt) { sim.ev('pqtape', { i: g.taped }); g.taped++; } // 捲尺從第四近的量到最近的；量到誰，誰就拿分
        while (g.paid < m && g.pt > g.t0 + g.paid * g.dt + 0.3 + (g.paid === m - 1 ? 0.12 : 0)) { const j = m - 1 - g.paid++; pay(M[j], j); }
        if (g.pt > 3) { if (g.round < ROUNDS - 1) mene(g.round + 1); else if (g.pt > 3.4) game.over = true; }
      }
    }
    // ───── 電腦：瞄小木球加誤差；好位置被別人佔了就平射撞開 ─────
    function bot(p, dt) {
      const q = g.q[p.i], b = (p.bot ||= { skill: 0.1 + r() * 0.85, t: 0.3 + r() * 1.2, tirer: 0.2 + r() * 0.5, k: -1, hold: 0 }); p.in.x = p.in.y = 0; b.t -= dt; q.want ||= [q.ax, q.az];
      if (b.hold > 0) { b.hold -= dt; p.in.a = b.hold > 0; return; } p.in.a = false; if (g.ph !== 'throw' || !q.left || q.st) { b.k = -1; b.t = Math.max(b.t, 0.15 + r() * 0.7); return; }
      if (b.k !== q.left) { // 想好這一顆要丟哪
        b.k = q.left; const L = board(), top = L[0], my = best(p.i), foe = L.find(o => o.i !== p.i), e = lerp(2.3, 0.4, b.skill) * (0.55 + 0.05 * hyp(g.c.x - p.x, g.c.z - p.z)); b.tir = !!foe && foe.d < 1.1 && (!my || my.d > foe.d) && r() < b.tirer * (0.5 + b.skill * 0.7); const tx = b.tir ? foe.b.x : g.c.x, tz = b.tir ? foe.b.z : g.c.z; q.want = [clamp(tx + gs() * e * (b.tir ? 0.4 : 1), -HW + 0.4, HW - 0.4), clamp(tz + gs() * e * (b.tir ? 0.4 : 1), CZ - HD + 0.4, CZ + HD - 0.4)]; b.t = 0.7 + r() * 1.9 + (1 - b.skill) * 0.5; if (top && top.i === p.i && !b.tir) b.t += r() * 1.2; // 已經是最近的：不急，看看情況
      }
      if (b.t <= 0) { p.in.pa = 1; b.hold = b.tir ? HOLD + 0.1 + r() * 0.25 : 0.05; p.in.a = true; b.t = 1; }
    }
    const game = makeGame(env, mod, { shape: 'rect', hw: 10, hd: 7, edge: 'wall', a: 'none', ghost: true, items: false, boxes: 0 }, {
      init(s) {
        sim = s; st = s.st; st.ps.forEach((p, i) => { Object.assign(p, { x: hx[i], z: HOME, yaw: Math.PI }); p.sx = p.x; p.sz = p.z; });
        g = { round: 0, ph: 'toss', pt: 0, tick: 0, end: false, balls: [], meas: null, paid: 0, taped: 0, c: { s: 2, x: 9, y: 0, z: 9, vx: 0, vz: 0 }, near: Z(), tir: Z(), thrown: Z(), q: hx.map((x, i) => ({ left: NB, st: 0, t: 9, h: 0, cd: 0, ch: false, tir: false, gx: x * 0.8, gz: CZ, ax: x * 0.8, az: CZ, lx: 0, lz: 0, rel: false, relM: 0, hist: [], want: null, msg: '', msgT: 0, top: false })) }; mene(0); return g;
      },
      start() { for (const k of ['near', 'tir', 'thrown']) g[k].fill(0); mene(0); }, end() { g.end = true; }, warm(dt) { step(dt); }, update(dt) { step(dt); }, bot(p, dt) { bot(p, dt); },
      on: { move() { return true; }, act(p) { const q = g.q[p.i]; if (g.end || !q.left) return true; if (g.ph !== 'throw') return g.ph === 'toss' ? 'wait' : true; if (q.st) return 'wait'; q.st = 1; q.t = 0; q.h = 0; q.ch = false; return true; } },
      hud() {
        const extra = st.ps.map((_, i) => { const o = best(i); return o ? `${cm(o.d)} 公分` : ''; }), left = (st.secs / ROUNDS) * (g.round + 1) - 4.9 - st.t; if (!st.live) return { say: '', extra };
        if (g.ph === 'toss' || (g.ph === 'throw' && g.pt < 1.6)) return { say: g.round === ROUNDS - 1 ? '最後一回，分數加倍！' : `第 ${g.round + 1} 回`, tone: st.fin ? 'gold' : '', extra }; if (g.ph === 'throw' && left < 3.2) return { say: '快丟！', tone: 'warn', extra }; if (g.ph === 'meas') return { say: g.meas.length ? `量距離：最近 ${cm(g.meas[0].d)} 公分` : '這一回沒有人丟', tone: 'gold', extra }; return { say: '', extra };
      },
      pad(p) {
        const q = g.q[p.i], a = { a: q.ch ? '平射！' : '丟', ai: 'boule', an: q.left }, R = `第 ${g.round + 1} 回`; if (q.msg) return { ...a, note: q.msg, tone: q.top ? 'gold' : '' };
        if (g.ph === 'toss') return { ...a, note: `${R}　等小木球落地` }; if (g.ph === 'throw') return q.ch ? { ...a, note: '放開就平射', tone: 'warn' } : { ...a, note: q.left ? `${R}　還有 ${q.left} 顆` : `${R}　丟完了` }; return { ...a, note: '量距離…' };
      },
      score: () => ({ near: g.near.slice(), tir: g.tir.slice() }),
    });
    return game;
  },
  // ───── 畫面 ─────
  view(V, game) {
    const PQ = V.PQ; if (!PQ?.Court) return null; const st = game.st, n = st.ps.length, HW = HWOF(n), hx = st.ps.map((_, i) => homeX(i, n)), hex = hx.map((_, i) => V.colorOf(i)), col = hex.map(PQ.tint), WHITE = PQ.tint('#fff8ea'), LIME = PQ.tint(PQ.LIME), GOLD = PQ.tint('#ffcf33');
    const court = new PQ.Court({ hw: HW, hd: HD, cz: CZ, homes: hx, colors: hex, homeZ: HOME }), bo = new PQ.Boules(BR), co = new PQ.Cochon(CR), tp = new PQ.Tapes(), um = new PQ.Umpire(-HW - 1.05, CZ - 2.4), de = new PQ.Decals(), fx = new PQ.Fx(), rk = new PQ.Ranks(), all = [court, bo, co, tp, um, de, fx, rk], tmp = new V.T.Vector3(); for (const o of all) V.root.add(o.g);
    const E = hx.map(x => ({ ring: false, act: null, actT: 0, speed: 0 })), show = hx.map(() => 0), cheer = hx.map(() => 0), win = { t: 9, id: 0, x: 0, z: 0, d: 0, c: WHITE }; const CAM0 = this.cam(n); let lead = null, lk = 0, zk = 0, zoomed = false, zx = 0, zz = 0;
    return {
      update(s, dt, ph, evs) {
        const g = s.g, t = V.time(), U = V.U, D = V.stage.dir, c = g.c; D.lift = U.damp(D.lift, ph === 'intro' ? 0.34 : 0, 4, dt); win.t += dt;
        for (const e of evs || []) {
          if (e.k === 'pqmene') { um.toss(); win.t = 9; }
          else if (e.k === 'pqcoch') { if (e.land) { fx.gravel(e.x, e.z, 8, 1.4); de.wave(e.x, e.z, 1.5, LIME, 0.6); } else fx.spark(e.x, 0.25, e.z, 4, 2); }
          else if (e.k === 'pqthrow') V.fx.dust(e.x, 0.06, e.z, 3, { v: 0.8, c: '#ecd9b4' });
          else if (e.k === 'pqland') { fx.gravel(e.x, e.z, e.tir ? 18 : 10, e.tir ? 2.6 : 1.5, e.dx * (e.tir ? 1 : 0.2), e.dz * (e.tir ? 1 : 0.2)); V.fx.dust(e.x, 0.05, e.z, e.tir ? 6 : 4, { v: e.tir ? 1.8 : 1, c: '#ecd9b4', vx: e.dx * 1.4, vz: e.dz * 1.4 }); }
          else if (e.k === 'pqclack') { if (e.v > 1.2) fx.spark(e.x, 0.3, e.z, Math.min(12, 3 + Math.round(e.v * 1.3)), 1.5 + e.v * 0.35); if (e.v > 4) { de.wave(e.x, e.z, 1, WHITE, 0.25); fx.gravel(e.x, e.z, 8, 2); } }
          else if (e.k === 'pqtir') { V.pop(e.x, 0.9, e.z, e.car ? 'Carreau ! +2' : '撞開！+1', 'zh'); if (e.car) { fx.stars(e.x, 0.5, e.z, [col[e.p], GOLD], 10, 3, 0.15); de.wave(e.x, e.z, 1.7, col[e.p], 0.55); cheer[e.p] = 1.3; } }
          else if (e.k === 'pqrank') { rk.show(e.j + 1, e.x, e.z); de.wave(e.x, e.z, 0.75, col[e.p], 0.8); }
          else if (e.k === 'pqpay') V.pop(e.x, 0.9, e.z, '+' + e.n);
          else if (e.k === 'pqwin') { Object.assign(win, { t: 0, id: e.id, x: e.x, z: e.z, d: e.d, c: col[e.p] }); V.pop(e.x, 1.0, e.z, '+' + e.n, 'big'); fx.stars(e.x, 0.6, e.z, [GOLD, col[e.p]], 14, 3.4, 0.17); de.wave(e.x, e.z, 2.2, col[e.p], 0.7); cheer[e.p] = 1.9; if (V.park) V.park.cheer = 1; }
        }
        de.begin(); bo.begin(); tp.begin(); const play = g.ph === 'throw' || g.ph === 'settle', meas = g.ph === 'meas';
        // 毛孩：面向落點、擺臂丟球；下一顆球拿在手上，其他的放在圈圈旁邊
        s.ps.forEach((p, i) => {
          const q = g.q[i], a = V.actor(i), e = E[i]; cheer[i] -= dt; const sw = q.st === 1 || q.st === 2 || (q.st === 3 && q.t < 0.62); e.act = sw ? 'bowl' : null; e.actT = q.t; if (cheer[i] > 0 && !sw) e.mood = 'cheer'; else delete e.mood; if (a) a.ext = e;
          const L = q.left, held = L > 0 && (q.st === 1 || q.st === 2) && a; for (let k = NB - L; k < NB; k++) { if (held && k === NB - L) { a.pet.anchor('handR', tmp); bo.add('h' + i + k, tmp.x, tmp.y - BR - 0.12, tmp.z, col[i], q.ch ? 0.12 + 0.1 * Math.sin(t * 24) : 0); } else { const j = NB - 1 - k; bo.add('h' + i + k, p.x + 0.86, j === 2 ? 0.36 : 0, p.z + (j === 2 ? 0.08 : j ? 0.36 : -0.2), col[i]); } }
          // 落點圈：越遠越大；按住變成平射的箭頭
          show[i] = U.damp(show[i], ph !== 'outro' && L > 0 && (g.ph === 'throw' || g.ph === 'toss') ? 1 : 0, 12, dt); const k = show[i]; if (k > 0.02) {
            const lk2 = q.st === 2, X = lk2 ? q.lx : q.ax, Zz = lk2 ? q.lz : q.az, R = spread(X, Zz, hx[i]) + 0.1, yaw = Math.atan2(X - p.x, Zz - p.z), tir = q.ch || (lk2 && q.tir), dim = (g.ph === 'throw' ? 1 : 0.5) * k; if (tir) { const l = 1.25; de.add(2, X + Math.sin(yaw) * 1.0, Zz + Math.cos(yaw) * 1.0, 0.46, col[i], dim, 0, l, yaw); de.add(5, X, Zz, R * 0.75, col[i], dim, 0.09); } else de.add(1, X, Zz, R * (1 + 0.05 * Math.sin(t * 6 + i)), col[i], dim * (p.bot ? 0.62 : 1), p.bot ? 0 : 1); /* 細線圈：真人的粗一點、清楚一點，電腦的淡一點 */
            const d = hyp(X - p.x, Zz - p.z), m = Math.floor((d - 1.4 - R) / 0.62), f = (t * (tir ? 4 : 1.4)) % 0.62; for (let j = 0; j < m; j++) { const u = 0.95 + j * 0.62 + f; de.add(3, p.x + Math.sin(yaw) * u, p.z + Math.cos(yaw) * u, 0.105, col[i], dim * 0.85 * U.sat(j + f)); } // 從自己腳下連到落點的小點
          }
        });
        // 場上的球：影子、軌跡；目前最近的那一顆
        let top = null, bd = 1e9; if (c.s === 2) for (const b of g.balls) if (b.s === 2) { const d = hyp(b.x - c.x, b.z - c.z); if (d < bd) { bd = d; top = b; } }
        for (const b of g.balls) { const w = meas && win.t < 3 && b.id === win.id; bo.add(b.id, b.x, b.y + (w ? 0.25 * Math.abs(Math.sin(win.t * 6)) * Math.max(0, 1 - win.t / 1.6) : 0), b.z, col[b.own], w ? 0.25 : 0); if (b.y > 0.1) { de.add(0, b.x, b.z, BR * (1.2 + b.y * 0.08), WHITE, 0.8 * U.clamp(1.2 - b.y * 0.16, 0.35, 1)); if (b.s === 1) fx.trail(b.x, b.y + BR, b.z, col[b.own], b.tir ? 0.15 : 0.1, b.tir ? 0.26 : 0.34); } }
        lk = U.damp(lk, top && play ? 1 : 0, 9, dt); if (top) lead = top; if (lead && lk > 0.02 && play) { const d = hyp(lead.x - c.x, lead.z - c.z), m = Math.floor((d - BR - CR) / 0.2), ux = (lead.x - c.x) / (d || 1), uz = (lead.z - c.z) / (d || 1); de.add(6, lead.x, lead.z, BR * 1.75 + 0.03 * Math.sin(t * 7), col[lead.own], lk); for (let j = 0; j < m; j++) de.add(3, c.x + ux * (CR + 0.12 + j * 0.2), c.z + uz * (CR + 0.12 + j * 0.2), 0.065, WHITE, lk * 0.95); }
        if (c.s === 2 && !meas) de.add(5, c.x, c.z, NEAR, WHITE, 0.55, 0.035); else if (c.s === 1) de.add(0, c.x, c.z, 0.26, WHITE, 0.6); // 貼球圈
        if (meas) { // 量距離：捲尺從第四近的一條一條拉到最近的，最後以小木球為中心畫出最近的那一圈
          const M = g.meas, m = Math.min(4, M.length); for (let j = 0; j < m; j++) { const o = M[m - 1 - j], u = U.easeOut((g.pt - g.t0 - j * g.dt) / 0.3), out = o === M[0] ? 1 : 1 - U.smooth(2.35, 2.6, g.pt); if (u > 0 && out > 0) { const e = hyp(o.x - c.x, o.z - c.z) || 1; tp.add(c.x + ((o.x - c.x) / e) * CR, c.z + ((o.z - c.z) / e) * CR, o.x, o.z, u * out); /* 從小木球的邊緣開始量，不要蓋住它 */ de.add(6, o.x, o.z, BR * 1.7, col[o.i], u * out); } }
          if (win.t < 3) { const R = hyp(win.x - c.x, win.z - c.z), u = U.easeOut(win.t / 0.45); de.add(5, c.x, c.z, R * u + 0.02, win.c, 0.95 * (1 - U.smooth(1.5, 2, win.t)), 0.05); de.add(5, c.x, c.z, R * u * 0.62, WHITE, 0.5 * (1 - U.smooth(1.5, 2, win.t)), 0.04); }
        }
        co.update(dt, t, c, c.s === 2 && !meas ? 1 : 0, V.stage.dir?.cam); um.update(dt, t, { at: (g.ph === 'settle' && g.pt > 0.15) || (meas && g.pt < 2.75) ? [U.clamp(c.x - 0.25, -HW + 0.5, HW - 0.5), c.z - 1.05] : null, look: [c.x, c.z], meas, cheer: meas && win.t < 1.1 });
        zk = U.damp(zk, meas && ph === 'play' && g.meas.length && g.pt < 2.75 ? 1 : 0, meas ? 6.5 : 7, dt); if (zk > 0.004 || zoomed) { zoomed = zk > 0.004; if (meas) { zx = c.x; zz = c.z; } const G0 = CAM0, w = zoomed ? zk : 0, mixv = (a, b) => a + (b - a) * w; V.cam?.({ p: [mixv(G0.p[0], zx * 0.96), mixv(G0.p[1], 7.6), mixv(G0.p[2], zz + 8.2)], l: [mixv(G0.l[0], zx), 0, mixv(G0.l[2], zz + 0.15)], f: G0.f, focus: mixv(G0.focus, 11), range: G0.range, dof: mixv(G0.dof, 0.08) }); } /* 量距離：鏡頭推近小木球，大家一起看 */ bo.end(); tp.end(); de.end(dt); fx.update(dt); rk.update(dt, V.stage.dir?.cam);
      },
      dispose() { V.stage.dir.lift = 0; for (const o of all) { V.root.remove(o.g); o.dispose(); } for (let i = 0; i < n; i++) { const a = V.actor(i); if (a) a.ext = null; } },
    };
  },
  // 選單上的樣子：真的讓四隻電腦在這裡丟一場（沒有毛孩，只看球）
  preview(V) {
    if (!V.PQ?.Court) return null; const mod = this; let sd = 5, game, v; const W = { ...V, actor: () => null, pop() {}, park: null, cam() {}, stage: { ...V.stage, dir: { lift: 0 } } }, open = () => { game = this.make({ ps: Array.from({ length: 4 }, (_, i) => ({ i, bot: true })), rng: rng32(sd++), secs: 64, bank: [] }); game.start(); for (let k = 0; k < 60 * 5; k++) { for (let i = 0; i < 4; i++) game.bot({ i }, 1 / 60); game.update(1 / 60); } game.st.ev.length = 0; }; open(); v = this.view(W, game); let acc = 0;
    return { update(dt) { acc = Math.min(0.1, acc + dt); while (acc >= 1 / 60) { acc -= 1 / 60; for (let i = 0; i < 4; i++) game.bot({ i }, 1 / 60); if (!game.over && game.st.t < 63) game.update(1 / 60); else { v.dispose(); open(); v = mod.view(W, game); } } const ev = game.st.ev.slice(); game.st.ev.length = 0; v.update(game.st, dt, 'play', ev); }, dispose() { v.dispose(); } };
  },
};
