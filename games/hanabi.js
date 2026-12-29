// 煙火大會（花火大会）：毛孩站在河岸，用搖桿移動夜空裡的準星，按 A 從自己的砲筒放煙火，飛到準星的位置炸開，炸到的金幣都是他的。
// 模擬裡毛孩的座標就是準星：x 是夜空的左右，z 是高低（z 越小越高）。畫面上的位置：X = x、Y = SKY.y − z、Z = SKY.z。
// 夜空裡的東西（g.sky）：金幣隊伍（一排、一圈、之字形）、大金幣 +5、天燈 +3、煙火球（炸到會連環爆）、烏鴉（炸到會被偷 2 枚）。全部照固定的路線飛（at），所以電腦也能算提前量。
import { makeGame } from '../core/game.js';
import { clamp, lerp, TAU } from '../core/util.js';

const hyp = Math.hypot, HW = 14, HD = 4.6, SKY = { y: 10.7, z: -8 }, SPEED = 9.2, EDGE = HW + 1, XL = 14.4, ZL = 3.9; // 夜空最低的地方在鳥居頂端上面；XL、ZL：東西飄到多旁邊、多低就看不見（不會跑到燈柱外側、不會被佈景吃掉）
const R0 = 1.8, R1 = 2.25, CHAIN = 2.6, WIN = 0.16, CD = 0.25, SPECIAL = 4, BONUS = 2; // 炸開半徑、黃金時間、煙火球；WIN：花瓣張開的這段時間都還炸得到；一發 SPECIAL 個以上是大成功
const VAL = { coin: 1, big: 5, lan: 3, ball: 0, crow: 0 }, RAD = { coin: 0.25, big: 0.5, lan: 0.5, ball: 0.5, crow: 0.42 }, SHAPES = ['paw', 'heart', 'star'];
const NOTE = { sp: ['大成功！', 'gold'], crow: ['烏鴉生氣了！偷走 2 枚', 'danger'], best: ['新紀錄！', 'gold'] };
const flight = (px, x, z) => 0.6 + 0.3 * clamp(hyp(x - px, z - 8) / 22, 0, 1); // 煙火飛多久
export const homeX = (i, n) => (i - (n - 1) / 2) * Math.min(2.4, 13 / Math.max(1, n)); // 第 i 隻站在河岸的哪裡

// 夜空裡的東西 t 秒後在哪：o.t 是出場後經過的時間
const tri = u => 4 * Math.abs(u - Math.floor(u + 0.5)) - 1;
function at(o, dt = 0) {
  const t = o.t + dt;
  if (o.m === 'fall') return [o.x0 + Math.sin(t * 1.3 + o.a) * 0.25, o.z0 + o.v * t];
  if (o.m === 'rise') return [o.x0 + Math.sin(t * 0.6 + o.a) * 0.7, o.z0 - o.v * t];
  const cx = o.x0 + o.v * t, wave = o.amp * Math.sin(t * o.w + o.ph);
  if (o.m === 'ring') return [cx + Math.cos(o.a + t * o.s) * o.rr, o.z0 + wave + Math.sin(o.a + t * o.s) * o.rr];
  if (o.m === 'zig') return [cx + o.dx, o.z0 + o.zz * tri(o.dx * 0.24 + t * 0.22)];
  return [cx + o.dx, o.z0 + o.amp * Math.sin(t * o.w + o.ph + o.dx * 0.45)];
}

const vis = (x, z, m) => clamp(XL - Math.abs(x), 0, 1) * (m === 'fall' ? clamp((ZL - z) / 0.7, 0, 1) : 1); // 靠近兩側（和下緣）時淡出：0 看不見、也炸不到

export default {
  id: 'hanabi', name: '煙火大會', jp: '花火大会', tag: '瞄準金幣放煙火', a: 'none', secs: 60, time: 'night', scene: 'matsuri', music: 'yoru',
  how: '瞄準夜空的金幣放煙火，別炸到烏鴉',
  keys: ['發射', '煙火飛到準星的位置炸開'], stick: '移動準星', noB: true, legend: [['coin', '4 枚以上有獎'], ['lantern', '天燈 +3'], ['burst', '連環爆'], ['crow', '偷 2 枚']],
  sayAt: 'left', clockAt: 'right',
  arena: () => ({ shape: 'none' }), lineup: { shape: 'rect', hw: 8, hd: 4.8, floor: 'stone', edge: 'fence' },
  cam: () => ({ p: [0, 1.85, 19], l: [0, 5.95, SKY.z], f: 44, focus: 14, range: 60, dof: 0 }), // 低角度往北看夜空。不開景深：金幣、煙火、毛孩、準星都要清楚
  cam0: () => ({ p: [0, 2.7, 17.2], l: [0, 2.7, 0], f: 40, focus: 14, range: 60, dof: 0 }), // 開場：先看河岸上的毛孩和祭典的燈火（上面留一截放煙火的天空），再抬頭看夜空
  awards: [{ k: 'best', t: '煙火師傅', w: v => `一發炸到 ${v} 枚`, min: 7, max: true }, { k: 'crow', t: '烏鴉之友', w: v => `炸到烏鴉 ${v} 次`, min: 3 }],
  ev: {
    hbfire(e, H) { H.play('launch', { v: 0.7 }); H.fx(e.p, 'tap'); },
    hbboom(e, H) { if (e.sp) { H.play('fwbig'); H.shake(0.16); } else H.play('fwburst', { v: e.n ? 0.95 : 0.6, p: e.ch ? 0.75 : 1 }); if (e.ch) H.shake(0.2); },
    hbfin(e, H) { H.play(e.sp ? 'fwbig' : 'fwburst', { v: 0.8 }); },
    hbspec(e, H) { H.play('fwbig'); H.shake(0.16); },
    hbcoin(e, H) { H.play('skycoin', { p: 1 + Math.min(e.c, 10) * 0.08, v: 0.8 }); },
    hbsum(e, H) { H.fx(e.p, 'good', e.sp ? `大成功 +${e.v}` : `+${e.v}`); },
    hbmiss(e, H) { H.play('fizzle', { v: 0.35 }); },
    hbcrow(e, H) { H.play('crow'); H.fx(e.p, 'hit', e.n ? `烏鴉 −${e.n}` : '烏鴉'); },
    hbpush(e, H) { H.fx(e.p, 'tap', '準星被震開'); },
  },
  make(env) {
    const n = env.ps.length, r = env.rng, mod = this; let g, sim, st;
    const pick = L => L[Math.floor(r() * L.length)], R = () => (st.fin ? R1 : R0);
    // ───── 夜空裡的東西 ─────
    const add = (k, m, o) => { const q = { id: st.n++, k, m, t: 0, x: 0, z: 0, x0: 0, z0: 0, v: 0, a: 0, s: 0, dx: 0, amp: 0, w: 1, ph: 0, rr: 0, zz: 0, life: 40, ...o }; [q.x, q.z] = at(q); g.sky.push(q); return q; };
    const lane = () => { let best = 0, bd = -1; for (let i = 0; i < 4; i++) { const z = r() * 7, d = Math.min(9, ...g.lanes.map(l => Math.abs(l - z))); if (d > bd) { bd = d; best = z; } } g.lanes.push(best); if (g.lanes.length > 3) g.lanes.shift(); return best; }; // 挑一條最近沒有用過的高度
    const high = m => lerp(-3.5 + m, ZL - 0.2 - m, lane() / 7); // m：這一隊上下會晃多少（整隊都要留在看得見的高度）
    function flock(o = {}) { // 一隊金幣橫著飄過去
      const dir = o.dir || (r() < 0.5 ? 1 : -1), v = dir * (1.35 + r() * 1.05) * (st.fin ? 1.15 : 1), m = o.m || pick(['row', 'row', 'ring', 'ring', 'zig']), x = o.x ?? -dir * EDGE, amp = 0.25 + r() * 0.4, z0 = high(amp + (m === 'ring' ? 1.45 : m === 'zig' ? 0.85 : 0)), base = { x0: x, z0, v, amp, w: 0.7 + r() * 0.6, ph: r() * TAU, life: 40 }; let mid = null;
      if (m === 'ring') { const c = 5 + Math.floor(r() * 2), rr = 1.3 + r() * 0.15, s = (r() < 0.5 ? 1 : -1) * 0.9; for (let i = 0; i < c; i++) add('coin', 'ring', { ...base, a: (i / c) * TAU, s, rr }); const u = o.calm ? 1 : r(); mid = u < 0.24 ? 'crow' : u < 0.42 ? 'big' : u < 0.55 ? 'ball' : null; if (mid) add(mid, 'row', { ...base }); }
      else if (m === 'zig') { const c = 4 + Math.floor(r() * 3); for (let i = 0; i < c; i++) add('coin', 'zig', { ...base, dx: -dir * i * 1.05, zz: 0.85 }); }
      else { const c = 3 + Math.floor(r() * 4); for (let i = 0; i < c; i++) add('coin', 'row', { ...base, dx: -dir * i * 1.12 }); if (o.calm) return; if (r() < 0.3) add('crow', 'row', { ...base, dx: dir * 1.6 }); else if (r() < 0.2) add('ball', 'row', { ...base, dx: -dir * c * 1.12 }); }
    }
    const single = k => { const dir = r() < 0.5 ? 1 : -1, amp = k === 'big' ? 1.1 : 0.6; if (k === 'lan') return add('lan', 'rise', { x0: (r() * 2 - 1) * (HW - 2.5), z0: 0.7 - r() * 0.6, v: 0.4 + r() * 0.2, a: r() * TAU }); return add(k, 'row', { x0: -dir * EDGE, z0: high(amp), v: dir * (k === 'big' ? 2.6 + r() * 0.8 : k === 'crow' ? 2.2 + r() : 1.1 + r() * 0.5), amp, w: k === 'big' ? 1.5 : 1.1, ph: r() * TAU }); };
    function spawn(dt) {
      const k = 0.16 + n * 0.088, T = g.T; T.flock -= dt * k; T.lan -= dt * k; T.big -= dt * k; T.ball -= dt * k; T.crow -= dt * k; T.rain -= dt;
      if (T.flock <= 0) { T.flock = 1.68 * (0.7 + r() * 0.6); flock(); } if (T.lan <= 0) { T.lan = 6.5 * (0.6 + r() * 0.8); single('lan'); } if (T.big <= 0) { T.big = 15 * (0.6 + r() * 0.8); single('big'); } if (T.ball <= 0) { T.ball = 9 * (0.6 + r() * 0.8); single('ball'); } if (T.crow <= 0) { T.crow = 9 * (0.6 + r() * 0.8); single('crow'); }
      if (st.fin && T.rain <= 0) { T.rain = 1.05 / (0.4 + n * 0.25); const x0 = (r() * 2 - 1) * (HW - 1.6); add(r() < 0.045 ? 'big' : 'coin', 'fall', { x0, z0: -HD - 2.2, v: 2.1 + r() * 1.3, a: r() * TAU }); }
    }
    // ───── 發射、炸開 ─────
    const ready = p => g.cd[p.i] <= 0 && !g.sh.some(s => s.by === p.i);
    function fire(p) { const px = homeX(p.i, n), T = flight(px, p.x, p.z); g.sh.push({ id: st.n++, by: p.i, x: p.x, z: p.z, t: 0, T }); g.act[p.i] = g.t; if (st.live) g.shots[p.i]++; sim.ev('hbfire', { p: p.i, x: p.x, z: p.z }); }
    const boom = (sh, x, z, rad, ch) => g.bm.push({ sh, x, z, r: rad, t: 0, ch, on: false });
    function stepBoom(b, dt) {
      const sh = b.sh, p = st.ps[sh.by], live = st.live; let hit = 0; b.t += dt; if (b.t < 0) return false;
      if (live) for (let i = 0; i < g.sky.length; i++) {
        const o = g.sky[i]; if (o.dead || vis(o.x, o.z, o.m) < 0.35 || hyp(o.x - b.x, o.z - b.z) > b.r + RAD[o.k] * 0.6) continue; o.dead = true;
        if (o.k === 'crow') { const m = Math.min(2, p.coins); p.coins -= m; g.crow[p.i]++; g.msg[p.i] = ['crow', 1.8]; sh.crow = 1; sim.ev('hbcrow', { p: p.i, x: o.x, z: o.z, n: m }); continue; }
        sim.ev('hbhit', { p: p.i, x: o.x, z: o.z, kind: o.k }); if (o.k === 'ball') { sh.open++; const q = boomLater(sh, o); g.bm.push(q); continue; }
        const v = VAL[o.k]; p.coins += v; p.got += v; sh.n++; sh.v += v; hit++; for (let c = 0; c < Math.min(v, 3); c++) g.q.push({ t: 0.05 * g.q.filter(q => q.p === p.i).length, p: p.i, c: sh.c++ });
      }
      else if (!g.fin) for (const o of g.sky) if (!o.dead && o.k !== 'crow' && o.k !== 'ball' && vis(o.x, o.z, o.m) > 0.35 && hyp(o.x - b.x, o.z - b.z) < b.r + RAD[o.k] * 0.6) { o.dead = true; sim.ev('hbhit', { p: p.i, x: o.x, z: o.z, kind: o.k }); } // 開場試玩：炸得到，但不算分
      let sp = ''; if (sh.n >= SPECIAL && !sh.sp) { sh.sp = sp = pick(SHAPES); p.coins += BONUS; p.got += BONUS; g.msg[p.i] = ['sp', 1.6]; g.cheer[p.i] = 1.3; }
      if (!b.on) { b.on = true; sim.ev('hbboom', { p: p.i, x: b.x, z: b.z, r: b.r, n: hit, sp, ch: b.ch }); for (const q of st.ps) if (q !== p && g.kb[q.i] <= -0.9 && hyp(q.x - b.x, q.z - b.z) < b.r * 0.8) { const dx = q.x - b.x, dz = q.z - b.z, d = hyp(dx, dz) || 1; q.vx = (dx / d) * 9; q.vz = (dz / d) * 9; g.kb[q.i] = 0.24; sim.ev('hbpush', { p: q.i, by: p.i, x: q.x, z: q.z }); } }
      else if (sp) sim.ev('hbspec', { p: p.i, x: b.x, z: b.z, r: b.r, sp });
      if (b.t < WIN) return false; sh.open--; if (sh.open <= 0) finish(sh, p); return true;
    }
    const boomLater = (sh, o) => ({ sh, x: o.x, z: o.z, r: CHAIN, t: -0.13, ch: 1, on: false });
    function finish(sh, p) { if (!st.live) return; if (sh.v > 0) { if (sh.v > g.best[p.i]) g.best[p.i] = sh.v; sim.ev('hbsum', { p: p.i, v: sh.v + (sh.sp ? BONUS : 0), n: sh.n, sp: sh.sp, x: sh.x, z: sh.z }); } else if (!sh.crow) sim.ev('hbmiss', { p: p.i, x: sh.x, z: sh.z }); }
    function tick(dt) {
      g.t += dt; g.f++; for (let i = 0; i < n; i++) { g.cd[i] -= dt; g.kb[i] -= dt; g.cheer[i] -= dt; if (g.msg[i] && (g.msg[i][1] -= dt) <= 0) g.msg[i] = null; }
      for (const o of g.sky) { o.t += dt; [o.x, o.z] = at(o); if (o.t > 2 && (Math.abs(o.x) > EDGE + 9 || (o.m === 'row' || o.m === 'zig' || o.m === 'ring') && o.v * o.x > 0 && Math.abs(o.x) > EDGE) || o.z < -HD - 3 || (o.m === 'fall' && o.z > ZL)) o.dead = true; }
      for (let i = g.sh.length - 1; i >= 0; i--) { const s = g.sh[i]; s.t += dt; if (s.t < s.T) continue; g.sh.splice(i, 1); g.cd[s.by] = CD; boom({ by: s.by, x: s.x, z: s.z, n: 0, v: 0, c: 0, open: 1, sp: '', crow: 0 }, s.x, s.z, R(), 0); }
      for (let i = 0; i < g.bm.length; i++) if (stepBoom(g.bm[i], dt)) g.bm[i].done = true; g.bm = g.bm.filter(b => !b.done); g.sky = g.sky.filter(o => !o.dead);
      for (const q of g.q) { q.t -= dt; if (q.t <= 0) { sim.ev('hbcoin', { p: q.p, c: q.c }); q.done = true; } } if (g.q.length) g.q = g.q.filter(q => !q.done);
    }
    // ───── 電腦毛孩：挑預計炸得到最多的地方，算提前量 ─────
    const spot = (o, dt) => (o.m === 'ring' ? [o.x0 + o.v * (o.t + dt), o.z0 + o.amp * Math.sin((o.t + dt) * o.w + o.ph)] : at(o, dt)); // 一圈的金幣瞄圓心
    function think(p, b) {
      const L = g.sky, px = homeX(p.i, n); let best = null, bs = 0.35; if (!L.length) return null;
      for (let k = 0; k < 9; k++) {
        const o = L[Math.floor(r() * L.length)]; if (o.k === 'crow') continue; let [x, z] = spot(o, 0.8); const lead = 0.75 + clamp(hyp(x - p.x, z - p.z) / SPEED, 0, 2); [x, z] = spot(o, lead); if (vis(x, z, o.m) < 0.5 || Math.abs(z) > HD - 0.45) continue;
        let v = 0; for (const q of L) { const [ax, az] = at(q, lead); if (hyp(ax - x, az - z) < R() * 0.92) v += q.k === 'crow' ? -5 * b.care : q.k === 'ball' ? 3 : VAL[q.k] + 0.15; } if (v >= SPECIAL) v += 1;
        for (const q of st.ps) if (q !== p && q.bot?.tgt && hyp(q.bot.tx - x, q.bot.tz - z) < 3.6) v *= 0.35; /* 別人已經在瞄的，換一個 */ const sc = (v * (0.75 + r() * 0.5)) / (0.95 + hyp(x - p.x, z - p.z) / SPEED); if (sc > bs) { bs = sc; best = o; }
      }
      return best;
    }
    function bot(p, dt, pre) {
      const I = p.in, b = (p.bot ||= { skill: 0.22 + r() * 0.72, care: r() < 0.75 ? 0.6 + r() * 0.6 : 0, t: r() * 0.5, tgt: 0, tx: p.x, tz: p.z, ex: 0, ez: 0, hold: 0, lead: 1 }); b.t -= dt; b.hold -= dt; I.x = I.y = 0;
      if (pre) { if (b.t <= 0) { b.t = 0.7 + r() * 1.6; b.tx = clamp(p.sx + (r() - 0.5) * 6, -HW + 1, HW - 1); b.tz = clamp(p.sz + (r() - 0.5) * 5, -HD + 1, HD - 1.5); if (r() < 0.6 && ready(p)) I.pa = 1; } } // 開場：到處晃、試放幾發，場面才熱鬧
      else {
        let o = b.tgt && g.sky.find(q => q.id === b.tgt); if (!o || b.t <= 0) { b.t = 1.1 + r() * 0.8; o = think(p, b); b.tgt = o ? o.id : 0; const e = 0.35 + (1 - b.skill) * 1.9; b.ex = (r() - 0.5) * 2 * e; b.ez = (r() - 0.5) * 2 * e; b.lead = lerp(0.2 + r() * 1.1, 1, b.skill); b.hold = 0.15 + (1 - b.skill) * (0.4 + r() * 1.1); }
        if (!o) { if (b.t < 0.9) b.t = Math.min(b.t, 0.25); b.tx = clamp(b.tx, -HW + 2, HW - 2); } else {
          const T = flight(homeX(p.i, n), p.x, p.z) + 0.05, [x, z] = spot(o, T * b.lead); b.tx = x + b.ex; b.tz = z + b.ez;
          if (Math.abs(b.tx) > HW + 0.8 || Math.abs(b.tz) > HD + 0.8) { b.tgt = 0; b.t = 0; }
          else if (hyp(clamp(b.tx, -HW + 0.4, HW - 0.4) - p.x, clamp(b.tz, -HD + 0.4, HD - 0.4) - p.z) < 0.4 && b.hold <= 0 && ready(p)) { let bad = false; if (b.care > 0.3) for (const q of g.sky) if (q.k === 'crow') { const [ax, az] = at(q, T); if (hyp(ax - p.x, az - p.z) < R() + 0.2) bad = true; } if (bad) { b.t = 0; b.tgt = 0; } else { I.pa = 1; b.t = 0.35 + r() * 0.4 + (1 - b.skill) * 1.2; b.hold = 0.3; } }
        }
      }
      const dx = clamp(b.tx, -HW + 0.4, HW - 0.4) - p.x, dz = clamp(b.tz, -HD + 0.4, HD - 0.4) - p.z, d = hyp(dx, dz); if (d > 0.1) { const k = Math.min(1, d / 1.1) * (0.5 + 0.45 * b.skill) / d; I.x = dx * k; I.y = dz * k; }
    }
    const game = makeGame(env, mod, { shape: 'rect', hw: HW, hd: HD, edge: 'wall', a: 'none', ghost: true, items: false, boxes: 0 }, {
      init(s) {
        sim = s; st = s.st; const z = () => st.ps.map(() => 0); st.ps.forEach((p, i) => { p.x = p.sx = homeX(i, n) * 1.55; p.z = p.sz = 0.6 + (i % 2 ? -1.5 : 1); });
        g = { t: 0, f: 0, botF: -1, bots: [], n, sky: [], sh: [], bm: [], q: [], lanes: [], cd: z(), kb: z(), cheer: z(), act: st.ps.map(() => -9), msg: st.ps.map(() => null), shots: z(), best: z(), crow: z(), T: { flock: 0, lan: 1.5, big: 4, ball: 3, crow: 5, rain: 0 } }; return g;
      },
      start() { g.sky.length = 0; for (let i = 0; i < 2 + Math.ceil(n * 0.6); i++) flock({ x: (r() * 2 - 1) * 9 }); single('lan').z0 -= 1; },
      end() { g.fin = 0.001; },
      warm(dt) { if (!g.fin && !st.live && g.sky.length < 7) flock({ m: pick(['row', 'ring', 'zig']), x: g.t < 0.1 ? (r() * 2 - 1) * 8 : undefined, calm: 1 }); tick(dt); if (g.fin > 0 && g.fin < 14 && (g.ft = (g.ft || 0) - dt) <= 0) { g.ft = 0.17; g.fin++; const top = st.ps.reduce((a, q) => (q.coins > a.coins ? q : a)); sim.ev('hbfin', { p: r() < 0.5 ? top.i : Math.floor(r() * n), x: (r() * 2 - 1) * 11, z: -4 + r() * 5.5, sp: r() < 0.35 ? pick(SHAPES) : '' }); } }, // 時間到：大家一起放的壓軸連發，領先的人的顏色最多
      update(dt) { spawn(dt); tick(dt); },
      bot(p, dt, pre) { // 主機每格都照座位順序叫電腦：第一個被叫到的時候，把上一格有出現的電腦一次想完，每格輪流從不同的人開始，不然最後一個座位永遠比較吃虧
        if (g.botF !== g.f) { g.botF = g.f; const L = g.bots; g.bots = []; for (let k = 0; k < L.length; k++) bot(L[(k + g.f) % L.length], dt, pre); } g.bots.push(p);
      },
      hud: () => ({ say: st.live && st.t < 3.8 ? '把準星對準金幣，按 A 發射！' : st.fin && st.live && st.secs - st.t > 12.2 ? '黃金時間！金幣雨' : '', tone: st.fin ? 'gold' : '', extra: st.ps.map(p => (g.best[p.i] ? (n > 5 ? `最多 ${g.best[p.i]}` : `最多一發 ${g.best[p.i]} 枚`) : '')) }),
      pad: p => { const m = g.msg[p.i], N = m && NOTE[m[0]]; return { a: '發射', ai: 'rocket', pic: 'aim', note: N ? N[0] : st.fin ? '金幣雨！炸得更大' : g.best[p.i] ? `最多一發 ${g.best[p.i]} 枚` : '瞄準金幣再發射', tone: N ? N[1] : st.fin ? 'gold' : '' }; },
      score: () => ({ shots: g.shots.slice(), best: g.best.slice(), crow: g.crow.slice() }),
      on: {
        act(p) { if (!ready(p)) return 'wait'; fire(p); return true; },
        move(p, dt, ctl, ix, iz) { // 準星要跟手：推多少就走多快，放開馬上停
          if (g.kb[p.i] > 0) { const f = Math.exp(-6 * dt); p.vx *= f; p.vz *= f; return true; } const m = hyp(ix, iz), k = 1 - Math.exp(-(m > 0.05 ? 26 : 45) * dt); p.vx += (ix * SPEED - p.vx) * k; p.vz += (iz * SPEED - p.vz) * k; return true;
        },
      },
    });
    return game;
  },
  // ───── 畫面 ─────
  view(V, game) {
    const HB = V.HB; if (!HB?.Fire) return null; const st = game.st, g = st.g, n = st.ps.length, xs = st.ps.map((_, i) => homeX(i, n)), col = xs.map((_, i) => V.colorOf(i)), map = (x, z) => [x, SKY.y - z, SKY.z], tmp = new V.T.Vector3();
    const shore = new HB.Shore(xs, col, V.M), sky = new HB.Sky(), fire = new HB.Fire(), ret = new HB.Reticles(col, xs.map((_, i) => V.avatarOf(i))), glow = new HB.Glow(V.stage), rk = new Map(), act = xs.map(() => 9), wait = []; V.root.add(shore.g, sky.g, fire.g, ret.g);
    const exts = xs.map(x => ({ x, y: HB.spotY, z: HB.spotZ, yaw: 0, speed: 0, dash: 0, ring: false, act: null, actT: 0 })), out = new Array(n), yaw = xs.map(() => 0);
    const rocket = (s, u, o) => { const [X, Y, Z] = map(s.x, s.z), a = HB.tube(xs[s.by], tmp), e = 1 - (1 - u) ** 1.7, w = Math.sin(u * 9 + s.id) * 0.14 * (1 - u); o.x = a.x + (X - a.x) * e ** 1.15 + w; o.y = a.y + (Y - a.y) * e; o.z = a.z + (Z - a.z) * e; return o; }, P = {}, Q = {};
    const pop = (d, f) => wait.push({ d, f }); let farT = 1, decT = 0, decN = 0; const DEC = [['#ff7eb6', -11, 14.5, 'heart'], ['#ffd23f', 10, 15.5, ''], ['#5fd6b7', -4, 17, ''], ['#ff9838', 15, 13.5, 'star'], ['#8fb4ff', 4, 16, ''], ['#ff5f7a', -16, 14, 'paw']]; // DEC：開場的裝飾煙火（鳥居後面的天空，不算分）
    const deco = () => { const [c, x, y, sp] = DEC[decN++ % DEC.length]; fire.burst(x, y, -30, c, sp ? 2.9 : 3.5, { shape: sp }); glow.hit(c, 0.4); shore.light(x * 0.55, c, 0.8); };
    return {
      update(s, dt, ph, evs) {
        const t = V.time(), D = V.stage.dir; D.lift += ((ph === 'intro' ? 0.22 : 0) - D.lift) * Math.min(1, dt * 4); /* 開場說明卡蓋住畫面下面：先把畫面往上挪，看得到河岸上的毛孩 */
        for (const e of evs || []) {
          const c = e.p != null ? col[e.p] : '#ffffff', [x, y, z] = e.x != null ? map(e.x, e.z) : [0, 0, 0];
          if (e.k === 'hbfire') { const a = HB.tube(xs[e.p], tmp); fire.muzzle(a.x, a.y, a.z, c); shore.fire(e.p); ret.kick(e.p); }
          else if (e.k === 'hbboom') { if (e.ch) fire.chain(x, y, z, c, e.r); else fire.burst(x, y, z, c, e.r, { shape: e.sp, dim: !e.n && st.live }); if (e.ch && e.sp) fire.shape(x, y, z, c, e.r, e.sp); const k = e.sp || e.ch ? 1 : e.n ? 0.6 : 0.35; glow.hit(c, k); shore.light(x, c, k * 1.5); if (e.sp || e.ch) V.stage.flash(0.07, [1, 0.94, 0.8]); }
          else if (e.k === 'hbfin') { fire.burst(x, y, z, c, 2.3, { shape: e.sp }); glow.hit(c, 0.7); shore.light(x, c, 1); }
          else if (e.k === 'hbspec') { fire.shape(x, y, z, c, e.r, e.sp); glow.hit(c, 1); shore.light(x, c, 1.4); }
          else if (e.k === 'hbhit') { if (e.kind === 'ball') continue; const big = e.kind === 'big', lan = e.kind === 'lan'; fire.pick(x, y, z, lan ? '#ff8a3c' : '#ffc61a', big ? 14 : 7); for (let i = 0; i < (lan ? 3 : 1); i++) sky.fly(x + i * 0.2, y, z, xs[e.p], HB.spotY + 1.1, HB.spotZ, 0.06 + i * 0.07, big ? 'big' : 'coin'); }
          else if (e.k === 'hbcrow') { sky.steal(x, y, z, e.n); if (e.n) V.pop(x, y + 0.4, z, '-' + e.n, 'bad'); fire.pick(x, y, z, '#7683c8', 9); }
          else if (e.k === 'hbsum') { V.pop(x, y, z, '+' + e.v, e.sp ? 'big' : ''); if (e.sp) pop(0.12, () => V.pop(x, y + 1.5, z, '大成功！', 'zh')); }
        }
        for (let i = wait.length - 1; i >= 0; i--) if ((wait[i].d -= dt) <= 0) wait.splice(i, 1)[0].f();
        for (const q of s.g.sh) { // 飛行中的煙火彈：從砲筒到落點，拖著火花
          const u = Math.min(1, q.t / q.T), u0 = rk.get(q.id) ?? 0, m = Math.min(12, Math.max(1, Math.round((u - u0) * 46))); for (let i = 1; i <= m; i++) { const v = u0 + ((u - u0) * i) / m; rocket(q, v, P); fire.tail(P.x, P.y, P.z, 0, 0, 0, col[q.by]); } rk.set(q.id, u); rocket(q, u, Q); fire.head(Q.x, Q.y, Q.z, col[q.by], dt);
        }
        if (ph === 'intro' && (decT -= dt) <= 0) { if (!decN) { deco(); fire.t += 0.35; deco(); fire.t += 0.2; } else deco(); decT = 0.75; } /* 開場第一格就已經有兩朵開在天上 */
        if ((farT -= dt) <= 0) { const k = Math.random(), side = Math.random() < 0.5 ? -1 : 1; farT = s.fin ? 0.7 + k * 0.5 : 2.2 + k * 2; fire.far(side * (12 + Math.random() * 36), 17 + Math.random() * 14, -62, 5 + Math.random() * 3, Math.random() < 0.4); } // 天邊的煙火：布景，黃金時間放得更勤
        ret.g.visible = ph !== 'outro';
        if (rk.size > 40) for (const id of rk.keys()) if (!s.g.sh.some(q => q.id === id)) rk.delete(id);
        s.ps.forEach((p, i) => {
          const a = V.actor(i), E = exts[i], q = s.g.sh.find(o => o.by === i); act[i] = s.g.t - s.g.act[i]; yaw[i] += (Math.max(-0.55, Math.min(0.55, (p.x - xs[i]) * 0.05)) - yaw[i]) * Math.min(1, dt * 6);
          E.yaw = yaw[i]; E.act = act[i] < 1.15 && s.g.cheer[i] <= 0 ? 'launch' : null; E.actT = act[i]; if (s.g.cheer[i] > 0) E.mood = 'cheer'; else if (s.g.msg[i]?.[0] === 'crow') E.mood = 'sad'; else delete E.mood; if (a) a.ext = E;
          const [x, y, z] = map(p.x, p.z), L = q && map(q.x, q.z); out[i] = { x, y, z, R: s.fin ? R1 : R0, load: q ? 0 : Math.max(0, Math.min(1, 1 - s.g.cd[i] / CD)), lock: q ? { x: L[0], y: L[1], z: L[2], u: q.t / q.T } : null };
        });
        for (const o of s.g.sky) { o.vis = vis(o.x, o.z, o.m); if (o.k === 'crow') o.warn = s.ps.some(p => hyp(p.x - o.x, p.z - o.z) < (s.fin ? R1 : R0) + RAD.crow); } /* 被誰的準星圈住的烏鴉：頭上亮紅色的 × */
        shore.update(dt, t, act); sky.update(dt, t, s.g.sky, map); fire.update(dt); ret.update(dt, t, out); glow.update(dt);
      },
      dispose() { V.stage.dir.lift = 0; for (const o of [shore, sky, fire, ret]) { V.root.remove(o.g); o.dispose(); } glow.dispose(); for (let i = 0; i < n; i++) { const a = V.actor(i); if (a) a.ext = null; } },
    };
  },
  preview(V) { // 選單：從空中看祭典會場，廣場上四個砲筒輪流放煙火，天上一直有兩三朵
    const HB = V.HB; if (!HB?.Fire) return null; const fire = new HB.Fire(4400), sky = new HB.Sky(), L = [], xs = [-4.2, -1.4, 1.4, 4.2], col = xs.map((_, i) => V.colorOf(i)), tubes = new HB.Tubes(xs, col, V.M), veil = new HB.Veil(19, 8.5, 0.78); let w = 0.1, k = 0; veil.g.position.set(0.5, 6.8, 3); for (const m in sky.m) sky.m[m].renderOrder = 2; V.root.add(veil.g, fire.g, sky.g, tubes.g);
    const AT = [[-8, 6.2, 5], [-0.5, 7.4, 3], [8.5, 6.6, 4], [3.5, 5.6, 8]], shot = i => { const [x, y, z] = AT[i], n = k++; return { i, x: x + (Math.random() - 0.5) * 1.6, y: y + Math.random(), z, t: 0, sp: n % 3 === 1 ? ['heart', 'star', 'paw'][Math.floor(n / 3) % 3] : '' }; };
    const open = q => { fire.burst(q.x, q.y, q.z, col[q.i], q.sp ? 2.1 : 2.5, { shape: q.sp, long: 1.7 }); for (let j = 0; j < 5; j++) { const a = (j / 5) * TAU + q.x; sky.fly(q.x + Math.cos(a) * 1.7, q.y + Math.sin(a) * 1.7, q.z, xs[q.i], 1.6, 0, 0.15 + j * 0.09); } }; // 炸下來的金幣掉回砲筒
    open(shot(0)); fire.t += 0.45; open(shot(1)); fire.t += 0.25; // 一選到就已經有兩朵開著
    return {
      update(dt, t) {
        w -= dt; if (w <= 0) { w = 0.55; const q = shot((k * 3 + 2) % 4); L.push(q); fire.muzzle(xs[q.i], 1.6, 0, col[q.i]); tubes.fire(q.i); }
        for (const q of L) { q.t += dt; const u = q.t / 0.7, e = 1 - (1 - Math.min(1, u)) ** 1.7, x = xs[q.i] + (q.x - xs[q.i]) * e, y = 1.6 + (q.y - 1.6) * e, z = q.z * e; if (u >= 1) { open(q); q.done = 1; } else { fire.head(x, y, z, col[q.i], dt); for (let j = 0; j < 4; j++) fire.tail(x, y - j * 0.15, z, 0, 0, 0, col[q.i]); } } for (let i = L.length - 1; i >= 0; i--) if (L[i].done) L.splice(i, 1);
        sky.update(dt, t, [], null); fire.update(dt); tubes.update(dt);
      },
      dispose() { for (const o of [veil, fire, sky, tubes]) { V.root.remove(o.g); o.dispose(); } },
    };
  },
};
