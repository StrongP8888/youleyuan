// 撈金魚（金魚すくい）：圓形大木盆裡裝滿淺水，金魚一小群一小群地逛。拿紙網撈魚，但是魚會怕——走得越快，魚越早逃走。
// 慢慢靠近（搖桿推一點點）或站著不動等魚游過來，才撈得到。紙網撈幾次會破，要到盆邊的補給站換新的。金鯉要用還很新的網子才撈得起來。
import { makeGame } from '../core/game.js';

const hyp = Math.hypot, TAU = Math.PI * 2, sat = v => (v < 0 ? 0 : v > 1 ? 1 : v);
const wrap = a => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };
const RAD = n => (n <= 4 ? 6.0 : n <= 6 ? 6.6 : 7.2);
const POI = 5, WADE = 0.8, REACH = 0.75, NET = 0.95, HITT = 0.13, CD = 0.7; // 紙網幾格；水裡走多快；網子落在面前多遠、多大；按下去多久碰到水；冷卻
// 四種魚。v：值幾枚；shy：膽小倍率；cruise 平常游多快；rush 逃走多快；wear 撈起來多扣幾格；len 身長（畫面用）
export const FISH = {
  red: { v: 1, shy: 1, cruise: 0.95, rush: 6.4, wear: 0, len: 0.86 },
  mix: { v: 2, shy: 1.05, cruise: 0.85, rush: 6.4, wear: 0, len: 1.25 },
  black: { v: 3, shy: 1.2, cruise: 0.7, rush: 7.4, wear: 1, len: 1.05 },
  koi: { v: 10, shy: 1.1, cruise: 1.25, rush: 6.8, wear: 9, len: 2.1 },
};
// 補給站四個（盆緣上）、倒魚的水桶三個。角度 a 的方向是 (cos a, sin a)，+z 朝鏡頭。南邊兩個偏向左右，不擋盆裡
const STAND = [-0.24, -0.76, 0.14, 0.86].map(v => v * Math.PI), PAIL = [-0.5, 0.0, 1.0].map(v => v * Math.PI);
const quiet = v => 0.82 + 1.8 * v; // 警戒距離：站著不動 0.8，全速 2.6

export default {
  id: 'kingyo', name: '撈金魚', jp: '金魚すくい', tag: '慢慢靠近再撈', a: 'none', secs: 65, time: 'night', scene: 'matsuri', music: 'matsuri',
  how: '慢慢靠近再按 A 撈，跑太快魚會逃。紙網破了到盆邊換新的',
  keys: ['撈', '把面前的魚撈起來'], stick: '輕推慢走，魚不會跑', noB: true, sayAt: 'left',
  legend: [['fish', '紅 1・花 2・黑 3 枚'], ['koi', '金鯉 10 枚，要新網子'], ['poibroken', '網破了到盆邊換']],
  awards: [
    { k: 'fish', t: '金魚達人', w: v => `撈到 ${v} 條金魚`, min: 25 },
    { k: 'koi', t: '金鯉獵人', w: v => `撈到 ${v} 條金鯉`, min: 2 },
    { k: 'tear', t: '破網大王', w: v => `弄破 ${v} 支紙網`, min: 6 },
  ],
  noDust: true, /* 在水裡走，不揚灰塵 */
  hits: { net: ['被潑水了', 'splash'] },
  ev: {
    kscoop(e, H) { H.play(e.n ? 'scoop' : 'scoopmiss', { v: e.n ? 1 : 0.8 }); if (!e.n) H.fx(e.p, 'tap'); },
    kfish(e, H) { H.play('fishget', { p: 1 + 0.12 * (e.v - 1), v: 1 }); H.fx(e.p, 'good', `撈到 ${e.n} 條`); },
    kkoi(e, H) { H.play('koi'); H.fx(e.p, 'good', '金鯉！+10'); H.flash(0.22, [1, 0.85, 0.35]); H.shake(0.2); },
    ktear(e, H) { H.play('tear'); H.fx(e.p, 'hit', '紙網破了'); },
    kslip(e, H) { H.fx(e.p, 'hit', '網子太舊，金鯉跑了'); },
    knew(e, H) { H.play('newpoi'); H.fx(e.p, 'item', '新紙網'); },
    knone(e, H) { H.play('back', { v: 0.6 }); H.fx(e.p, 'tap'); },
    kpour(e, H) { H.play('pour', { v: e.n > 6 ? 1 : 0.55 }); },
    kcome(e, H) { H.play('koi', { p: 0.75, v: 0.5 }); },
  },
  radius: RAD, stands: STAND, pails: PAIL,
  cam: n => { const k = RAD(n) / 6; return { p: [0, 14.2 * k, 17.4 * k], l: [0, 0, 0.1 * k], f: 33, focus: 22.4 * k, range: 14 * k, dof: 0.6 }; },
  arena: n => ({ shape: 'round', r: RAD(n), floor: 'none', edge: 'fence', clear: STAND.map(a => [Math.cos(a) * (RAD(n) + 1.5), Math.sin(a) * (RAD(n) + 1.5), 1.45]) }), // clear：補給站後面和兩旁的觀眾讓開，牌子才看得到
  lineup: { shape: 'rect', hw: 8, hd: 4.8, floor: 'stone', edge: 'fence' },
  make(env) {
    const n = env.ps.length, mod = this, r = env.rng, R = RAD(n), pick = a => a[Math.floor(r() * a.length)];
    const spots = STAND.map(a => [Math.cos(a) * (R + 0.1), Math.sin(a) * (R + 0.1)]);
    let g, sim, st;
    const base = () => 8 + 3 * n, want = () => (st.fin ? Math.round(base() * 1.45) : base());
    const kind = () => { const u = r(); return u < (st.fin ? 0.55 : 0.7) ? 'red' : u < (st.fin ? 0.82 : 0.9) ? 'mix' : 'black'; };
    const pt = (m = 1.3) => { const a = r() * TAU, d = Math.sqrt(r()) * (R - m); return [Math.cos(a) * d, Math.sin(a) * d]; };
    // 一條魚。a 是頭的方向（前進是 (sin a, cos a)）；f 逃走還剩幾秒；air 還在空中幾秒（從水桶倒進來、被潑出來）
    const add = (k, x, z, o = {}) => { const q = { id: st.n++, k, x, z, a: r() * TAU, v: 0.4, f: 0, cc: 0, w: r() * TAU, sc: Math.floor(r() * g.sch.length), ox: (r() - 0.5) * 1.7, oz: (r() - 0.5) * 1.7, air: 0, aT: 0, x0: x, z0: z, y0: 0, ...o }; g.fish.push(q); return q; };
    const pour = (m, big) => { // 從水桶倒進來：在空中劃一道弧線落進盆裡
      const b = Math.floor(r() * PAIL.length), an = PAIL[b], bx = Math.cos(an) * (R + 0.1), bz = Math.sin(an) * (R + 0.1); for (let i = 0; i < m; i++) { const d = R - 1.5 - r() * (big ? 3 : 1.6), aa = an + (r() - 0.5) * (big ? 0.9 : 0.5), T = 0.45 + r() * 0.3; add(kind(), Math.cos(aa) * d, Math.sin(aa) * d, { air: T + i * 0.05, aT: T, x0: bx, z0: bz, y0: 1.15, a: Math.atan2(-bx, -bz) }); } sim.ev('kpour', { b, n: m });
    };
    const callKoi = () => { const [x, z] = pt(1.8); g.koi = 1; g.kc = st.t; add('koi', x, z, { air: 0.01, aT: 0.01, x0: x, z0: z, sc: -1 }); sim.ev('kcome', { x, z }); };
    const scare = (q, x, z, p, k = 1, again = false) => { // 嚇跑：往反方向衝出去，靠近盆邊就沿著盆邊溜走
      let dx = q.x - x, dz = q.z - z; const d = hyp(dx, dz) || 1, turn = (r() - 0.5) * 0.9, c = Math.cos(turn), s = Math.sin(turn); dx /= d; dz /= d; [dx, dz] = [dx * c - dz * s, dx * s + dz * c]; const e = hyp(q.x, q.z);
      if (e > R - 1.5) { const nx = q.x / e, nz = q.z / e, o = dx * nx + dz * nz; if (o > -0.2) { const tx = -nz, tz = nx, sg = dx * tx + dz * tz >= 0 ? 1 : -1; dx = tx * sg - nx * 0.45; dz = tz * sg - nz * 0.45; } }
      q.a = Math.atan2(dx, dz); q.f = (0.62 + r() * 0.2) * k; q.v = FISH[q.k].rush; q.cc = q.f + 0.55; if (!again) sim.ev('kspook', { p: p ? p.i : -1, x: q.x, z: q.z, a: q.a, f: q.id });
    };
    // 網子碰到水：撈最近的三條；撈到別人就潑他一身水
    const net = p => {
      const i = p.i, fx = Math.sin(p.yaw), fz = Math.cos(p.yaw), cx = p.x + fx * REACH, cz = p.z + fz * REACH, L = [];
      for (const q of g.fish) { if (q.air > 0) continue; const d = hyp(q.x - cx, q.z - cz); if (d < NET && !(r() < (q.f > 0.24 ? 0.88 : g.sp[i] > 0.62 ? 0.6 : 0))) L.push([d, q]); } /* 正在竄逃的魚會從網子邊溜走：撈的是「沒發現你」的魚 */ L.sort((a, b) => a[0] - b[0]);
      let got = [], v = 0, cost = 1, koi = L.find(e => e[1].k === 'koi')?.[1] || null, slip = false; if (koi) { cost = 9; if (g.poi[i] >= 3) { got = [koi]; v = FISH.koi.v; } else slip = true; } else { got = L.slice(0, 3).map(e => e[1]); for (const q of got) { v += FISH[q.k].v; cost += FISH[q.k].wear; } }
      sim.ev('kscoop', { p: i, x: cx, z: cz, n: got.length });
      if (got.length) { // 撈到了
        const ids = new Set(got.map(q => q.id)); g.fish = g.fish.filter(q => !ids.has(q.id)); if (koi) { g.koi = 0; g.kt = st.fin ? 2.2 : 14 + r() * 5; }
        if (st.live) { if (koi) { p.coins += v; p.got += v; } /* 金鯉不走 sim.give：畫面自己跳一行「金鯉！+10」 */ else sim.give(p, v, 'fish'); g.n[i] += got.length; if (koi) g.kn[i]++; } sim.ev(koi ? 'kkoi' : 'kfish', { p: i, x: cx, z: cz, n: got.length, v, list: got.map(q => q.k) });
      }
      if (slip) { scare(koi, p.x, p.z, null, 1.5); sim.ev('kslip', { p: i, x: cx, z: cz }); }
      for (const q of g.fish) if (q.air <= 0 && q !== koi && hyp(q.x - cx, q.z - cz) < 1.55 && r() < 0.85) scare(q, cx - fx * 0.4, cz - fz * 0.4, null); // 沒撈到的都嚇跑
      for (const o of st.ps) { if (o === p || o.out || hyp(o.x - cx, o.z - cz) > 0.72) continue; if (sim.hit(o, p, 'net', { drop: 0, kind: 'dizzy', dx: fx, dz: fz, kb: 3.4, stun: 0.45 })) { const m = st.live ? Math.min(2, o.coins) : 0; o.coins -= m; if (m) sim.ev('drop', { p: o.i, n: m, x: o.x, z: o.z }); for (let k = 0; k < m; k++) { const a = r() * TAU, d = 1.2 + r() * 0.5; let x = o.x + Math.cos(a) * d, z = o.z + Math.sin(a) * d; const e = hyp(x, z), mx = R - 0.7; if (e > mx) { x *= mx / e; z *= mx / e; } add('red', x, z, { air: 0.42, aT: 0.42, x0: o.x, z0: o.z, y0: 0.9 }); } sim.ev('ksoak', { p: i, v: o.i, x: o.x, z: o.z }); } }
      if (st.live) { g.poi[i] = Math.max(0, g.poi[i] - cost); if (g.poi[i] <= 0) { g.tear[i]++; g.brk[i] = 0; sim.ev('ktear', { p: i, x: cx, z: cz, koi: koi ? 1 : 0, got: got.length }); } }
    };
    const swim = dt => {
      for (const s of g.sch) { const dx = s.tx - s.x, dz = s.tz - s.z, d = hyp(dx, dz); if (d < 0.4) { let q = pt(1.7); const S = st.ps.filter(p => g.idle[p.i] > 0.8 && !p.out); if (S.length && r() < 0.5) { const p = pick(S); q = [p.x + Math.sin(p.yaw) * 0.9, p.z + Math.cos(p.yaw) * 0.9]; const e = hyp(q[0], q[1]); if (e > R - 1) q = [q[0] * (R - 1) / e, q[1] * (R - 1) / e]; } s.tx = q[0]; s.tz = q[1]; } else { s.x += (dx / d) * 0.62 * dt; s.z += (dz / d) * 0.62 * dt; } } // 每一群有一個看不見的「帶頭的點」到處逛
      const F = g.fish; g.tick++;
      for (let i = 0; i < F.length; i++) {
        const q = F[i], K = FISH[q.k]; if (q.air > 0) { q.air -= dt; if (q.air <= 0) { q.air = 0; q.v = 2; q.cc = 0.7; if (q.aT > 0.05) sim.ev('kplop', { x: q.x, z: q.z, k2: q.k }); } continue; }
        q.cc = Math.max(0, q.cc - dt); let near = null, nd = 9, nv = 0;
        for (const p of st.ps) { if (p.out) continue; const v = p.stun > 0 ? 0.4 : sat(p.spd / WADE), d = hyp(q.x - p.x, q.z - p.z) - (g.idle[p.i] > 0.8 ? 0.62 : quiet(v)) * K.shy; if (d < nd) { nd = d; near = p; nv = v; } } /* 站著不動一會兒，魚就不把你當一回事 */
        if (near && nd < 0 && (nv > 0.5 ? q.f <= 0.15 : q.f <= 0 && q.cc <= 0)) { // 被追著跑的魚會一直逃，追不上；慢慢靠近的只逃一次
          const again = q.f > 0 || q.cc > 0; scare(q, near.x, near.z, near, 1, again); if (nv > 0.6) { g.wild[near.i] = 1.6; for (const o of F) if (o !== q && o.sc === q.sc && o.air <= 0 && o.f <= 0 && o.k !== 'koi' && hyp(o.x - q.x, o.z - q.z) < 1.1) scare(o, near.x, near.z, near, 0.9, again); } // 一條嚇到，旁邊的跟著散
        }
        if (q.f > 0) { q.f -= dt; q.v += (K.rush * 0.5 - q.v) * (1 - Math.exp(-3.2 * dt)); if (q.f <= 0) q.f = 0; }
        else {
          q.v += (K.cruise - q.v) * (1 - Math.exp(-3.4 * dt)); q.w += (r() - 0.5) * 7 * dt; const e = hyp(q.x, q.z); let tx = Math.sin(q.a) * 0.9 + Math.sin(q.w) * 0.42, tz = Math.cos(q.a) * 0.9 + Math.cos(q.w) * 0.42;
          if (q.sc >= 0) { const s = g.sch[q.sc % g.sch.length], dx = s.x + q.ox - q.x, dz = s.z + q.oz - q.z, d = hyp(dx, dz) || 1, k = Math.min(1.1, d * 0.42); tx += (dx / d) * k; tz += (dz / d) * k; if (d > 2.4) q.v += (K.cruise * 1.5 - q.v) * 3 * dt; }
          for (const p of st.ps) if (g.idle[p.i] > 1 && !p.out && q.k !== 'koi') { const dx = p.x + Math.sin(p.yaw) * 0.85 - q.x, dz = p.z + Math.cos(p.yaw) * 0.85 - q.z, d = hyp(dx, dz); if (d < 2.6 && d > 0.3) { tx += (dx / d) * 0.75; tz += (dz / d) * 0.75; } } // 有人站著不動：好奇靠過來看
          if ((i + g.tick) % 3 === 0) { q.sx = q.sz = 0; for (let j = 0; j < F.length; j++) { if (j === i) continue; const o = F[j], dx = q.x - o.x, dz = q.z - o.z, m = (K.len + FISH[o.k].len) * 0.45; if (Math.abs(dx) > m || Math.abs(dz) > m) continue; const d = hyp(dx, dz) || 0.01; if (d < m) { q.sx += (dx / d) * (1 - d / m); q.sz += (dz / d) * (1 - d / m); } } } // 不要疊在一起
          tx += (q.sx || 0) * 1.7; tz += (q.sz || 0) * 1.7;
          if (near && nd < 0.4) { const dx = q.x - near.x, dz = q.z - near.z, d = hyp(dx, dz) || 1, k = 1.1 * (1 - nd / 0.4); tx += (dx / d) * k; tz += (dz / d) * k; } // 站著的人：從旁邊繞過去
          if (e > R - 1.2) { const k = (e - R + 1.2) * 2.6; tx -= (q.x / e) * k; tz -= (q.z / e) * k; }
          const da = wrap(Math.atan2(tx, tz) - q.a); q.a += Math.max(-1, Math.min(1, da)) * Math.min(1, 4.2 * dt);
        }
        q.x += Math.sin(q.a) * q.v * dt; q.z += Math.cos(q.a) * q.v * dt; const e = hyp(q.x, q.z), m = R - 0.35 - K.len * 0.2; if (e > m) { q.x *= m / e; q.z *= m / e; const nx = q.x / m, nz = q.z / m, o = Math.sin(q.a) * nx + Math.cos(q.a) * nz; if (o > 0) q.a = Math.atan2(Math.sin(q.a) - 1.25 * o * nx, Math.cos(q.a) - 1.25 * o * nz); }
      }
    };
    const step = dt => {
      swim(dt);
      for (const p of st.ps) { const i = p.i; g.cd[i] = Math.max(0, g.cd[i] - dt); g.brk[i] += dt; g.idle[i] = p.spd < 0.08 && p.stun <= 0 ? g.idle[i] + dt : 0; g.wild[i] = Math.max(0, g.wild[i] - dt); if (g.dip[i] > 0) { g.dip[i] -= dt; if (p.stun > 0) g.dip[i] = 0; else if (g.dip[i] <= 0) { g.dip[i] = 0; net(p); } }
        if (g.poi[i] <= 2 && !(g.dip[i] > 0) && p.stun <= 0) { for (let k = 0; k < spots.length; k++) if (hyp(p.x - spots[k][0], p.z - spots[k][1]) < 1.3) { const old = g.poi[i]; g.poi[i] = POI; g.cd[i] = Math.max(g.cd[i], 0.25); sim.ev('knew', { p: i, s: k, x: p.x, z: p.z, old }); break; } } }
    };
    const game = makeGame(env, mod, { shape: 'round', r: R, edge: 'wall', a: 'none', items: false, boxes: 0, hitDrop: 0 }, {
      init(s) {
        sim = s; st = s.st; const zero = () => st.ps.map(() => 0); g = { fish: [], sch: [], poi: st.ps.map(() => POI), cd: zero(), sp: zero(), dip: zero(), brk: st.ps.map(() => 9), wild: zero(), idle: zero(), n: zero(), kn: zero(), tear: zero(), koi: 0, kc: -9, kt: 13, pt: 1, tick: 0, r: R };
        const m = 2 + Math.ceil(n / 2.4), off = r() * TAU; for (let k = 0; k < m; k++) { const a = off + (k / m) * TAU, d = R * 0.42, q = pt(1.7); g.sch.push({ x: Math.cos(a) * d, z: Math.sin(a) * d, tx: q[0], tz: q[1] }); } st.g = g;
        for (let k = 0; k < base(); k++) { const s = k % m; const q = add(k % 10 < 7 ? 'red' : k % 10 < 9 ? 'mix' : 'black', 0, 0, { sc: s }); q.x = g.sch[s].x + q.ox; q.z = g.sch[s].z + q.oz; } return g;
      },
      warm: step,
      start() { g.poi.fill(POI); g.cd.fill(0); g.dip.fill(0); g.brk.fill(9); for (const a of [g.n, g.kn, g.tear, g.wild]) a.fill(0); g.kt = 11 + r() * 4; g.pt = 1; g.kc = -9; },
      update(dt) {
        step(dt); if (!st.live) return; const inPool = g.fish.length - (g.koi ? 1 : 0), lack = want() - inPool;
        if (st.fin && !g.big) { g.big = true; pour(Math.min(18, Math.max(6, lack)), true); g.kt = Math.min(g.kt, 0.8); g.pt = 1.5; }
        g.pt -= dt; if (g.pt <= 0 && lack > 0) { const m = Math.min(st.fin ? 6 : 4, lack); pour(m, false); g.pt = (st.fin ? 0.9 : 1.7) - Math.min(0.9, lack * 0.06); }
        if (!g.koi) { g.kt -= dt; if (g.kt <= 0) callKoi(); }
      },
      on: {
        mod: p => WADE * (g.dip[p.i] > 0 || g.cd[p.i] > CD - 0.28 ? 0.35 : 1),
        act(p) { const i = p.i; if (g.cd[i] > 0) return g.cd[i] < 0.2 ? 'wait' : true; if (g.poi[i] <= 0) { sim.ev('knone', { p: i, x: p.x, z: p.z }); g.cd[i] = 0.4; return true; } g.dip[i] = HITT; g.cd[i] = CD; g.sp[i] = sat(p.spd / WADE); /* 衝太快的時候撈，水波會把魚推開 */ p.act = 'scoop'; p.actT = 0; p.actD = 0.62; return true; },
        botTick(p, b, dt) { // 電腦：靠近魚就放慢，圈裡有魚就撈
          const i = p.i, I = p.in; if (g.poi[i] <= 0) return; const q = b.fid != null ? g.fish.find(f => f.id === b.fid) : null; if (!q) return;
          const all = b.rush ? 1 : 0.95 - b.skill * 0.45, m0 = hyp(I.x, I.y); if (m0 > all) { I.x *= all / m0; I.y *= all / m0; } /* 技術好的平常就走得慢，一路不驚動魚 */ const d = hyp(q.x - p.x, q.z - p.z), from = 1.6 + b.skill * 2.4; if (d < from && !b.rush) { const s = 0.2 + (1 - b.skill) * 0.75, k = d < 1.25 ? s * 0.7 : s; const m = hyp(I.x, I.y); if (m > k) { I.x *= k / m; I.y *= k / m; } }
          b.wait = (b.wait || 0) - dt; if (g.cd[i] > 0 || b.wait > 0) return; const cx = p.x + Math.sin(p.yaw) * REACH, cz = p.z + Math.cos(p.yaw) * REACH; let c = 0, koi = false; for (const f of g.fish) if (f.air <= 0 && hyp(f.x - cx, f.z - cz) < NET - 0.12) { c++; if (f.k === 'koi') koi = true; }
          if (koi && g.poi[i] < 3 && b.skill > 0.6) return; /* 網子太舊：聰明的不去碰金鯉 */ if (c > 0 && r() < dt * (2.2 + b.skill * 5.5) * (c > 1 || koi ? 1.8 : 1)) { I.pa = 1; b.fid = null; b.wait = 0.25 + r() * 0.5; } else if (c === 0 && r() < dt * (1 - b.skill) * 0.35 && d < 2) { I.pa = 1; b.wait = 0.6; } /* 手癢空撈 */
        },
      },
      goal(p, b) {
        const i = p.i, fresh = g.poi[i]; if (fresh <= 0 || (fresh <= 1 && b.skill > 0.75 && g.fish.length < 6)) { b.fid = null; let best = null, bd = 1e9; if (b.st == null || r() < 0.02) b.st = spots.map(() => 0.9 + r() * 0.2); spots.forEach((s, k) => { const d = hyp(s[0] - p.x, s[1] - p.z) * b.st[k]; if (d < bd) { bd = d; best = s; } }); return { x: best[0], z: best[1] }; }
        let q = b.fid != null ? g.fish.find(f => f.id === b.fid) : null; b.keep = (b.keep || 0) - 0.25; if (q && (q.f > 0.25 || q.air > 0)) q = null;
        if (!q || b.keep <= 0) { // 挑一條：身邊的同伴越多越好、越近越好；別人已經在追的少挑
          let bs = -1, bq = null; for (const f of g.fish) { if (f.air > 0 || (f.k === 'koi' && fresh < 3)) continue; const d = hyp(f.x - p.x, f.z - p.z); let v = FISH[f.k].v * (f.k === 'koi' ? 0.8 : 1); for (const o of g.fish) if (o !== f && o.air <= 0 && Math.abs(o.x - f.x) < 0.9 && Math.abs(o.z - f.z) < 0.9) v += FISH[o.k].v * 0.45; let c = 1; for (const o of st.ps) if (o !== p) { const e = hyp(o.x - f.x, o.z - f.z); if (e < 2.6) c *= e < d ? 0.3 : 0.6; } const s = (v * c * (0.55 + r() * 0.9)) / (d + 1.2) * (f.f > 0 ? 0.3 : 1); if (s > bs) { bs = s; bq = f; } }
          q = bq; b.fid = q ? q.id : null; b.keep = 2.2 + r() * 2.2; b.rush = r() < (1 - b.skill) * 0.5;
        }
        if (!q) return { x: p.sx * 0.5, z: p.sz * 0.5 }; const dx = q.x - p.x, dz = q.z - p.z, d = hyp(dx, dz) || 1, lead = Math.min(0.6, d * 0.2); return { x: q.x + Math.sin(q.a) * q.v * lead - (dx / d) * 0.55, z: q.z + Math.cos(q.a) * q.v * lead - (dz / d) * 0.55 };
      },
      hud() {
        const extra = g.poi.map(v => (v > 0 ? `{poi}${v} 格` : '{poibroken}破了')); const ft = st.t - (st.secs - 15); /* 提示只亮 3 秒就收掉，不要一直擋著上面的人 */
        if (st.fin) return ft < 3.2 ? { say: '大放送！魚變多了', pic: 'koi', tone: 'gold', extra } : { extra }; if (g.koi && st.live && st.t - g.kc < 3) return { say: '金鯉來了！', pic: 'koi', tone: 'gold', extra };
        return { say: st.t < 5 ? '慢慢走，魚才不會跑' : '', tone: '', extra };
      },
      pad(p) {
        const v = g.poi[p.i]; if (v <= 0) return { a: '破了', ai: 'poibroken', an: 0, tone: 'danger', big: '網破了', note: '紙網破了！到盆邊換新的' };
        return { a: '撈', ai: 'poi', an: v, tone: st.fin ? 'gold' : '', note: g.wild[p.i] > 0 ? '太快了！搖桿輕輕推' : v <= 2 ? '網子快破了，可以去盆邊換' : `撈到 ${g.n[p.i]} 條` };
      },
      score() { return { fish: g.n.slice(), koi: g.kn.slice(), tear: g.tear.slice() }; },
    });
    return game;
  },
  // 選單上的樣子：木盆、幾群金魚、一條金鯉
  preview(V) {
    const KG = V.KG; if (!KG?.Tub) return null; const R = RAD(4), tub = new KG.Tub({ r: R, stands: STAND, pails: PAIL }), fish = new KG.Fishes(40); V.root.add(tub.g, fish.g); let rt = 0;
    const L = Array.from({ length: 24 }, (_, i) => ({ k: i === 0 ? 'koi' : i % 10 < 7 ? 'red' : i % 10 < 9 ? 'mix' : 'black', d: 1.2 + ((i * 0.618) % 1) * (R - 2.2), a: (i % 4) * 1.6 + ((i * 0.37) % 1) * 1.1, s: i % 4 < 2 ? 1 : -1, w: 0.24 + ((i * 0.29) % 1) * 0.08 }));
    return { update(dt, t) { fish.begin(); for (const q of L) { const a = q.a + t * q.w * q.s, x = Math.cos(a) * q.d, z = Math.sin(a) * q.d * 0.92; fish.add(q.k, x, 0.13, z, Math.atan2(-Math.sin(a) * q.s, Math.cos(a) * q.s), { ph: t * 9 + q.a * 9, amp: 0.7 }); if (q.k === 'koi') tub.koi(x, z, 1); } fish.end(); rt -= dt; if (rt <= 0) { rt = 0.5; const q = L[1 + Math.floor(Math.random() * 23)], a = q.a + t * q.w * q.s; tub.ripple(Math.cos(a) * q.d, Math.sin(a) * q.d * 0.92, 0.3); } tub.update(dt, t, { call: false }); }, dispose() { for (const o of [tub, fish]) { V.root.remove(o.g); o.dispose(); } } };
  },
  // 畫面：木盆、魚群、每個人手上的紙網和漂在旁邊的小木桶
  view(V, game) {
    const KG = V.KG; if (!KG?.Tub) return null; const T = V.T, U = V.U, S0 = game.st, n = S0.ps.length, R = S0.r, tub = new KG.Tub({ r: R, stands: STAND, pails: PAIL }), fish = new KG.Fishes(110), bowls = new KG.Bowls(8), sign = new KG.Signs(48), fx = new KG.Fx(); V.root.add(tub.g, fish.g, bowls.g, sign.g, fx.g);
    const M = new T.Matrix4(), M2 = new T.Matrix4(), P = new T.Vector3(), Q = new T.Quaternion(), E = new T.Euler(), S = new T.Vector3(), W = new T.Vector3();
    const me = S0.ps.map((p, i) => { const poi = new KG.Poi(V.colorOf(i)); V.root.add(poi.g); bowls.color(i, V.colorOf(i)); return { poi, k: 0, bx: p.x, bz: p.z, wk: 0, wet: 0, inb: [], bk: 0, hop: 0, warn: 0, warnT: 0, bang: 0, say: 0, big: 0, st: 0 }; }), looks = new Map(), bangs = [], caught = [], pours = []; let kk = 0, kx = 0, kz = 0, jump = 3, call = 0;
    const netAt = i => { const o = me[i]; return W.set(0, KG.NETY, 0).applyMatrix4(o.poi.g.matrix); };
    return {
      update(st, dt, ph, evs) {
        const g = st.g, t = V.time(); if (!g) return; let nrip = 0;
        for (const e of evs || []) {
          if (e.k === 'kspook') { fx.dart(e.x, e.z, e.a); if (nrip++ < 3) tub.ripple(e.x, e.z, 0.22); if (e.p >= 0 && me[e.p].bang <= 0 && !bangs.some(b => Math.hypot(b.x - e.x, b.z - e.z) < 2.4)) { me[e.p].bang = 0.9; bangs.push({ f: e.f, x: e.x, z: e.z, t: 0 }); } } /* 一群魚只有最先被嚇到的那一條頭上冒驚嘆號 */
          else if (e.k === 'kscoop') { fx.scoop(e.x, e.z, e.n); tub.ripple(e.x, e.z, e.n ? 0.85 : 0.6); }
          else if (e.k === 'kfish' || e.k === 'kkoi') { e.list.forEach((k, j) => caught.push({ p: e.p, k, j, n: e.list.length, t: -0.02 * j, s: 0, x: 0, y: 0, z: 0 })); fx.gain(e.x, 0.7, e.z, e.k === 'kkoi'); if (e.k === 'kkoi') { me[e.p].big = 1.2; /* 這段時間不跳別的字 */ V.pop(e.x, 2.6, e.z, '金鯉！+10', 'big'); V.stage.dir.shake?.(0.25); } }
          else if (e.k === 'ktear') { const w = netAt(e.p); me[e.p].poi.tear(); fx.tear(w.x, w.y + 0.1, w.z); if (!e.koi) me[e.p].say = e.got ? 0.6 : 0.01; } /* 同時有「+N」就晚一點再跳；撈金鯉不跳這行 */
          else if (e.k === 'kslip') { fx.plop(e.x, e.z, true); V.pop(e.x, 2.3, e.z, '金鯉跑了！', 'bad'); }
          else if (e.k === 'knew') { me[e.p].k = 0.15; const w = netAt(e.p); fx.gain(w.x, w.y, w.z, false); if (me[e.p].big <= 0) V.pop(e.x, 2.4, e.z, '新網子！', 'zh'); }
          else if (e.k === 'knone') { V.pop(e.x, 2.2, e.z, '網子破了！', 'bad'); }
          else if (e.k === 'kplop') { fx.plop(e.x, e.z, false); if (nrip++ < 3) tub.ripple(e.x, e.z, 0.3); }
          else if (e.k === 'kpour') { tub.tip(e.b); pours.push({ b: e.b, t: 0, k: e.n > 6 ? 2 : 1 }); }
          else if (e.k === 'kcome') { jump = 0; }
          else if (e.k === 'ksoak') { fx.soak(e.x, e.z); me[e.v].wet = 1.6; }
        }
        for (let i = pours.length - 1; i >= 0; i--) { const q = pours[i]; q.t += dt; if (q.t > 0.14 && q.t < 0.7) { const w = tub.mouth(q.b, W), d = Math.hypot(w.x, w.z); fx.pour(w.x, w.y, w.z, -w.x / d, -w.z / d, q.k); } if (q.t > 0.8) pours.splice(i, 1); }
        // 毛孩：手上的網子、腳邊的水波、旁邊的小木桶
        call = 0; st.ps.forEach((p, i) => {
          const a = V.actor(i), o = me[i]; if (!a) return; if (g.poi[i] <= 0) call = 1; o.wet = Math.max(0, o.wet - dt); a.ext = { hold: true, wet: Math.min(1, o.wet) }; const v = p.stun > 0 ? 0.3 : Math.min(1, p.spd / WADE); o.wk = U.damp(o.wk, v, 7, dt); const amp = o.wk < 0.12 ? 0 : Math.pow(o.wk, 1.5); tub.wake(i, p.x, p.z, quiet(o.wk) * (0.45 + 0.55 * o.wk), amp); /* 水波畫到多遠，魚就怕到多遠 */
          o.st += dt * (2 + 7 * v); if (v > 0.45 && o.st > 1) { o.st = 0; fx.steps(p.x, p.z, v); }
          o.bang -= dt; o.big -= dt; if (o.say > 0) { o.say -= dt; if (o.say <= 0 && g.poi[i] <= 0) V.pop(p.x, 2.2, p.z, '啪！破了', 'bad'); }
          o.warnT -= dt; if (!a.p.bot && g.wild[i] > 1.55 && o.warnT <= 0 && o.warn < 3 && ph === 'play') { o.warn++; o.warnT = 4; V.pop(p.x, 2.3, p.z, '太快了，魚跑掉！', 'bad'); }
          o.k = U.damp(o.k, 1, 12, dt); a.pet.grip(M); const s = 1.04 * o.k; o.poi.g.matrix.copy(M).scale(S.set(s, s, s)); o.poi.g.matrixWorldNeedsUpdate = true; o.poi.update(dt, t, { k: a.pet.g.visible ? 1 : 0, left: g.poi[i] });
          const tx = p.x - Math.sin(p.yaw) * 0.5 + Math.cos(p.yaw) * 0.85, tz = p.z - Math.cos(p.yaw) * 0.5 - Math.sin(p.yaw) * 0.85, k = 1 - Math.exp(-5 * dt); o.bx += (tx - o.bx) * k; o.bz += (tz - o.bz) * k; const e = Math.hypot(o.bx, o.bz), m = R - 0.42; if (e > m) { o.bx *= m / e; o.bz *= m / e; } o.hop = Math.max(0, o.hop - dt * 3.5); o.bk = U.damp(o.bk, 1, 6, dt); bowls.set(i, o.bx, 0.1 - Math.sin(o.hop * Math.PI) * 0.05, o.bz, (0.88 + 0.16 * Math.sin(o.hop * Math.PI)) * o.bk, 0, t);
        });
        // 魚
        fish.begin(); sign.begin(); let koi = null; jump -= dt; if (jump < -0.75) jump = 4 + Math.random() * 3;
        for (const q of g.fish) {
          let L = looks.get(q.id); if (!L) looks.set(q.id, (L = { ph: Math.random() * 9, s: q.k === 'koi' ? 0.05 : 0.4, a: q.a, y: 0 })); L.on = true; L.s = U.damp(L.s, 1, 6, dt); L.ph += dt * (5 + q.v * 4.2); L.a = U.angDamp ? U.angDamp(L.a, q.a, 14, dt) : q.a;
          if (q.air > 0 && q.aT > 0.05) { if (q.air > q.aT) continue; const u = 1 - q.air / q.aT; fish.add(q.k, U.lerp(q.x0, q.x, u), U.lerp(q.y0, 0.12, u) + Math.sin(u * Math.PI) * 0.9, U.lerp(q.z0, q.z, u), q.a, { pitch: -0.9 + u * 1.9, ph: t * 34 + q.id, amp: 1.1, s: L.s }); continue; }
          let y = 0.12 + 0.02 * Math.sin(t * 2 + q.id), pitch = 0; if (q.k === 'koi') { koi = q; if (jump < 0 && jump > -0.7 && q.f <= 0) { const u = -jump / 0.7; y += Math.sin(u * Math.PI) * 0.75; pitch = -0.8 + 1.6 * u; if (!L.up) { L.up = true; fx.plop(q.x, q.z, true); tub.ripple(q.x, q.z, 0.8); } } else if (L.up) { L.up = false; fx.plop(q.x, q.z, true); tub.ripple(q.x, q.z, 1); } } /* 金鯉偶爾跳出水面 */
          fish.add(q.k, q.x, y, q.z, L.a, { ph: L.ph, amp: q.f > 0 ? 1.15 : 0.62, s: L.s, pitch, roll: 0.12 * Math.sin(L.ph * 0.5) });
        }
        for (const [id, L] of looks) if (L.on) L.on = false; else looks.delete(id);
        for (let i = bangs.length - 1; i >= 0; i--) { const b = bangs[i]; b.t += dt; if (b.t > 0.5) { bangs.splice(i, 1); continue; } const q = g.fish.find(f => f.id === b.f); if (q) { b.x = q.x; b.z = q.z; } const u = b.t / 0.5; sign.add(0, b.x, 0.62 + 0.25 * U.easeOut(u * 2), b.z, 0.3 * U.back(Math.min(1, u * 4)), u > 0.75 ? (1 - u) * 4 : 1); }
        kk = U.damp(kk, koi ? 1 : 0, 4, dt); if (koi) { kx = koi.x; kz = koi.z; } tub.koi(kx, kz, kk < 0.02 ? 0 : kk);
        // 撈起來的魚：先在網子上蹦兩下，再跳進小木桶
        for (let i = caught.length - 1; i >= 0; i--) {
          const c = caught[i], o = me[c.p]; c.t += dt; if (c.t < 0) continue; const big = c.k === 'koi', A = big ? 0.62 : 0.5, B = big ? 0.55 : 0.36, sc = big ? 0.8 : 0.72;
          if (c.t < A) { const hop = Math.abs(Math.sin(c.t * (big ? 13 : 19) + c.j)) * (big ? 0.42 : 0.3); netAt(c.p); c.x = W.x + (c.j - (c.n - 1) / 2) * 0.26; c.y = Math.max(W.y, 0.45) + 0.1 + hop; c.z = W.z + (c.j % 2) * 0.12; fish.add(c.k, c.x, c.y, c.z, c.j * 2.1 + Math.floor(c.t * 9) * 1.3, { ph: t * 38, amp: 1.5, s: sc * U.back(Math.min(1, c.t * 9 + 0.4)), roll: Math.sin(c.t * 31 + c.j) * 0.9 }); }
          else if (c.t < A + B) { const u = (c.t - A) / B, x = U.lerp(c.x, o.bx, u), z = U.lerp(c.z, o.bz, u); fish.add(c.k, x, U.lerp(c.y, 0.35, u) + Math.sin(u * Math.PI) * (big ? 1.5 : 0.9), z, t * 9, { pitch: u * 6.2, ph: t * 38, amp: 1.3, s: U.lerp(sc, big ? 0.34 : 0.5, u) }); }
          else { o.inb.push(c.k); if (o.inb.length > 4) o.inb.splice(o.inb.findIndex(k => k !== 'koi') < 0 ? 0 : o.inb.findIndex(k => k !== 'koi'), 1); o.hop = 1; fx.drops(o.bx, 0.4, o.bz, 5, { v: 0.8, up: 2, s: 0.045, r: 0.12 }); caught.splice(i, 1); }
        }
        me.forEach((o, i) => { if (st.t < 0.05 && ph === 'play') o.inb.length = 0; o.inb.forEach((k, j) => { const a = t * 1.1 + j * 1.6 + i; fish.add(k, o.bx + Math.cos(a) * 0.12, 0.33, o.bz + Math.sin(a) * 0.12, -a, { ph: t * 8 + j, amp: 0.7, s: k === 'koi' ? 0.27 : 0.4 }); }); });
        if (call) tub.st.forEach((s, i) => sign.add(1, s.x, 2.62 + 0.16 * Math.abs(Math.sin(t * 4.6)), s.z, 0.4)); fish.end(); sign.end(); tub.update(dt, t, { call }); fx.update(dt);
      },
      dispose() { for (const o of [tub, fish, bowls, sign, fx, ...me.map(q => q.poi)]) { V.root.remove(o.g); o.dispose(); } for (let i = 0; i < n; i++) { const a = V.actor(i); if (a) a.ext = null; } },
    };
  },
};
