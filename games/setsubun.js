// 撒豆驅鬼（節分の豆まき）：神社的院子裡，鬼從鳥居和兩邊的門闖進來。大家拿著一枡豆子，朝面對的方向一把一把撒，把鬼打到哭著逃跑。
// 最後一下打跑鬼的人加分，鬼逃跑時掉的金幣誰都能撿。豆子撒完要到場地兩邊補。福神會來灑金幣，打到她會生氣。最後 15 秒大鬼出場。
import { makeGame } from '../core/game.js';

const hyp = Math.hypot, TAU = Math.PI * 2;
const wrap = a => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };
const SIZE = n => (n <= 4 ? { hw: 8.5, hd: 5.4 } : n <= 6 ? { hw: 9.5, hd: 5.8 } : { hw: 10.5, hd: 6.2 });
const MASU = 8, CD = 0.4, OUT = 0.1, RANGE = 4.2, FLY = 0.28, FAN = [-14, -4.7, 4.7, 14].map(v => (v * Math.PI) / 180); // 一枡幾把；冷卻；按下去多久出手；射程；飛多久；四顆豆子的角度
// 三種鬼。r 身體半徑、hp 血、v 走多快、kb 一顆豆子推多遠、gain 打跑的人 +幾枚、drop 掉幾枚
const ONI = { s: { r: 0.46, hp: 7, v: 2.5, kb: 0.85, gain: 2, drop: 1 }, m: { r: 0.62, hp: 16, v: 2.1, kb: 0.45, gain: 3, drop: 3 }, b: { r: 1.2, hp: 0, v: 1.9, kb: 0.1, gain: 8, drop: 12 } };
const STANDS = n => { const { hw, hd } = SIZE(n); return [[-hw + 0.35, hd * 0.46], [hw - 0.35, hd * 0.46]]; }; // 補豆子的兩個圈（站上去就補）
const GATEZ = -0.42; // 東西兩側的木門在 z = hd × 這個
// 鬼的出入口是玉垣上的四個木門：[x, z, 往場外的方向 x, z]。北邊正中間的鳥居是神明的入口，鬼不走那裡，只有福神從鳥居進出
const DOORS = n => { const { hw, hd } = SIZE(n), x = hw * 0.62, z = hd * GATEZ; return [[-x, -hd, 0, -1], [x, -hd, 0, -1], [-hw, z, -1, 0], [hw, z, 1, 0]]; };

const NOTAG = { tag: false };

export default {
  id: 'setsubun', name: '撒豆驅鬼', tag: '鬼は外、福は内', jp: '節分の豆まき', scene: 'matsuri', kit: 'SB', a: 'none', secs: 60, time: 'dusk', music: 'matsuri', noB: true, sayAt: 'left', clockAt: 'right',
  how: '面對鬼按 A 撒豆子，用完了到兩邊補',
  keys: ['撒', '朝面前撒一把豆子'], stick: '跟鬼保持距離',
  legend: [['oni', '最後一下打跑的人加分'], ['beans', '一枡 8 把，用完去兩邊補'], ['fuku', '福神會灑金幣，別打她']],
  awards: [{ k: 'oni', t: '驅鬼大師', w: v => `打跑 ${v} 隻鬼`, min: 6 }, { k: 'fuku', t: '福は内', w: v => `撿到福神的 ${v} 枚金幣`, min: 8 }],
  hits: { oni: ['被鬼撞到', 'bump', true], kana: ['被金棒掃到', 'hammer', true] },
  ev: {
    sbtoss(e, H) { H.play('beanthrow'); H.fx(e.p, 'tap'); },
    sbhit(e, H) { H.play('beanhit', { p: 0.95 + Math.random() * 0.15, v: e.big === 'b' ? 1 : e.big === 'm' ? 0.8 : 0.6 }); },
    sbcry(e, H) { H.play('onicry', { p: e.big === 'b' ? 0.6 : e.big === 'm' ? 0.85 : 1.1 }); H.play('onirun', { v: 0.7 }); if (e.p >= 0) H.fx(e.p, 'good', e.big === 'b' ? '打跑大鬼！' : '打跑了！'); if (e.big === 'b') { H.shake(0.35); H.flash(0.25, [1, 0.88, 0.45]); } },
    sbboss(e, H) { H.play('bossroar'); H.shake(0.4); H.all('tap'); },
    sbwind(e, H) { if (e.big === 'b') H.play('bossroar', { p: 1.4, v: 0.45 }); },
    sbslam(e, H) { H.play('hammer', { p: e.big === 'b' ? 0.6 : 1, v: e.big === 'b' ? 1 : 0.6 }); if (e.big === 'b') H.shake(0.3); },
    sbfuku(e, H) { H.play('fukubell'); },
    sbangry(e, H) { H.play('back'); H.fx(e.p, 'hit', '打到福神了'); },
    sbmasu(e, H) { H.play('masu'); H.fx(e.p, 'item', '豆子補滿'); },
    sbnone(e, H) { H.play('back', { v: 0.6 }); H.fx(e.p, 'tap'); },
  },
  size: SIZE, doors: DOORS, stands: STANDS,
  arena: n => { const { hw, hd } = SIZE(n); return { shape: 'rect', hw, hd, floor: 'none', edge: 'fence', clear: DOORS(n).map(d => [d[0] + d[2] * 1.7, d[1] + d[3] * 1.9, 1.5]).concat([-1, 1].map(s => [s * (hw + 1.3), hd * 0.46, 1.35]), [[0, -hd - 1.9, 1.9]]) }; }, /* 觀眾讓開四個木門、鳥居和兩邊的補豆台 */
  cam: n => { const { hw, hd } = SIZE(n), k = Math.max(hw / 10, hd / 6); return { p: [0, 18.6 * k, 21.2 * k], l: [0, 0, -0.9 * k], f: 32, focus: 28.8 * k, range: 26 * k, dof: 0.4 }; },
  lineup: { shape: 'rect', hw: 8, hd: 4.8, floor: 'stone', edge: 'fence' },
  make(env) {
    const n = env.ps.length, mod = this, r = env.rng, { hw, hd } = SIZE(n), stands = STANDS(n);
    const gates = DOORS(n).map(d => [d[0] + d[2] * 1.5, d[1] + d[3] * 1.5, d[0] - d[2] * 0.8, d[1] - d[3] * 0.8]); // 門外的位置、進到場內的第一點
    let g, sim, st;
    const cap = () => Math.min(6, Math.floor(2 + n / 2) + (st.fin ? 1 : 0)), hurtK = q => (q.k === 'b' ? 0 : 1);
    const add = (k, gi) => {
      const G = gates[gi ?? Math.floor(r() * 4)], T = ONI[k], hp = k === 'b' ? Math.round(26 + 7 * n) : Math.round(T.hp * (1.38 + 0.025 * n)); /* 人多，鬼也耐打一點 */  let c = Math.floor(r() * 3); if (c === g.lastC) c = (c + 1) % 3; g.lastC = c; /* 顏色輪流：紅、青、綠 */
      const q = { id: st.n++, k, c: k === 'b' ? 0 : c, x: G[0] + (r() - 0.5) * 0.8, z: G[1], gx: G[2], gz: G[3], ix: (r() * 2 - 1) * hw * 0.55, iz: (r() * 1.3 - 0.45) * hd * 0.6, yaw: Math.atan2(G[2] - G[0], G[3] - G[1]), hp, mhp: hp, s: 'in', t: 0, kx: 0, kz: 0, hurt: 9, tg: -1, cd: 0.6 + r(), ph: r() * TAU, wx: 0, wz: 0, wt: 0, by: -1 }; g.oni.push(q); return q;
    };
    const setS = (q, s) => { q.s = s; q.t = 0; };
    const cry = (q, p) => { // 血歸零：哭著逃出去，路上掉金幣
      const T = ONI[q.k]; setS(q, 'cry'); let bd = 1e9; for (const G of gates) { const d = hyp(G[0] - q.x, G[1] - q.z); if (d < bd) { bd = d; q.gx = G[0]; q.gz = G[1]; } } q.kx = q.kz = 0;
      if (st.live) { if (p) { sim.give(p, T.gain, 'oni'); g.n[p.i]++; } sim.spill(q.x, q.z, T.drop, { v: q.k === 'b' ? 5 : 3, life: 9, lock: 0.35 }); }
      sim.ev('sbcry', { p: p ? p.i : -1, x: q.x, z: q.z, big: q.k, n: T.gain }); if (q.k === 'b') g.boss = 2;
    };
    const push = (p, dx, dz, how, o) => sim.hit(p, null, how, { drop: 2, dx, dz, kb: 7.5, up: 4.8, stun: 0.8, ...o });
    // 一把豆子出手
    const toss = p => {
      const i = p.i, a0 = g.aim[i], hx = p.x + Math.sin(a0) * 0.45, hz = p.z + Math.cos(a0) * 0.45; for (const f of FAN) { const a = a0 + f + (r() - 0.5) * 0.05; g.beans.push({ id: st.n++, x: hx, z: hz, x0: hx, z0: hz, dx: Math.sin(a), dz: Math.cos(a), R: RANGE * (0.93 + r() * 0.12), t: 0, own: i }); } sim.ev('sbtoss', { p: i, x: hx, z: hz, a: a0 });
    };
    const stepBeans = dt => { // 每格從不同的豆子開始算：兩個人同時打到同一隻，「最後一下」才不會老是同一個座位
      const B = g.beans, m = B.length; for (let j = 0; j < m; j++) {
        const b = B[(j + g.tick) % m]; if (b.dead) continue; b.t += dt; const u = Math.min(1, b.t / FLY), d = b.R * (1 - (1 - u) * (1 - u) * 0.35 - (1 - u) * 0.65); b.x = b.x0 + b.dx * d; b.z = b.z0 + b.dz * d; let hit = null, hd2 = 1e9;
        for (const q of g.oni) { if (q.s === 'cry') continue; const e = hyp(q.x - b.x, q.z - b.z); if (e < ONI[q.k].r + 0.2 && e < hd2) { hd2 = e; hit = q; } }
        if (hit) { const q = hit, T = ONI[q.k], p = st.ps[b.own]; b.dead = 1; q.hp--; q.hurt = 0; q.by = b.own; q.kx += b.dx * T.kb; q.kz += b.dz * T.kb; sim.ev('sbhit', { p: b.own, x: b.x, z: b.z, id: q.id, big: q.k }); if (q.hp <= 0) cry(q, p); else if (q.k === 'b' && q.hp % 9 === 0 && st.live) { const a = r() * TAU; sim.coin(q.x + b.dx * -0.6, q.z + b.dz * -0.6, { y: 2.6, vx: -b.dx * 2.4 + Math.cos(a), vz: -b.dz * 2.4 + Math.sin(a), vy: 4, life: 8, lock: 0.2 }); } continue; } /* 打大鬼：每九下掉出一枚金幣，沒搶到最後一下的人也有得拿 */
        const f = g.fk; if (f && f.on && f.mad <= 0 && hyp(f.x - b.x, f.z - b.z) < 0.62) { b.dead = 1; f.mad = 3; f.by = b.own; const p = st.ps[b.own], k = st.live ? Math.min(2, p.coins) : 0; p.coins -= k; sim.ev('sbangry', { p: b.own, x: f.x, z: f.z, n: k }); continue; }
        for (const p of st.ps) if (p.i !== b.own && !p.out && hyp(p.x - b.x, p.z - b.z) < 0.5) { b.dead = 1; if (p.stun <= 0) { p.vx += b.dx * 1.1; p.vz += b.dz * 1.1; } sim.ev('sbtick', { x: b.x, z: b.z }); break; }
        if (b.dead) continue; if (u >= 1 || Math.abs(b.x) > hw || Math.abs(b.z) > hd) { b.dead = 1; sim.ev('sbland', { x: b.x, z: b.z, a: Math.atan2(b.dx, b.dz) }); }
      }
      if (m) g.beans = B.filter(b => !b.dead);
    };
    const slam = q => { // 金棒打下來：中鬼打面前，大鬼掃一整圈
      const big = q.k === 'b', R = big ? 3.0 : 1.65; sim.ev('sbslam', { x: q.x, z: q.z, a: q.yaw, big: q.k, r: R }); let any = false;
      for (const p of st.ps) { if (p.out) continue; const dx = p.x - q.x, dz = p.z - q.z, d = hyp(dx, dz) || 1; if (d > R + 0.25 || (!big && Math.abs(wrap(Math.atan2(dx, dz) - q.yaw)) > 1.15)) continue; if (push(p, dx / d, dz / d, 'kana', big ? { kb: 10, up: 6.5, drop: 3 } : {})) any = true; } setS(q, any ? 'proud' : 'rest');
    };
    const stepOni = dt => {
      const L = g.oni; for (let j = 0; j < L.length; j++) {
        const q = L[(j + g.tick) % L.length], T = ONI[q.k], big = q.k === 'b'; q.t += dt; q.hurt += dt; q.cd -= dt; let vx = 0, vz = 0, face = null;
        if (q.s === 'in') { const dx = q.gx - q.x, dz = q.gz - q.z, d = hyp(dx, dz); if (d < 0.3) { if (q.ix != null && !big) { q.gx = q.ix; q.gz = q.iz; q.ix = null; q.t = 0; } else setS(q, 'walk'); } else if (q.t > 2.2 && q.ix == null) setS(q, 'walk'); /* 先闖到場地中間，再開始追人 */ else { const v = T.v * (big ? 1.5 : 1.9); vx = (dx / d) * v; vz = (dz / d) * v; } }
        else if (q.s === 'cry') { const dx = q.gx - q.x, dz = q.gz - q.z, d = hyp(dx, dz); if (d < 0.5 || q.t > 6) { q.gone = 1; continue; } const v = q.t < 0.45 ? 0 : big ? 4.6 : 5.6; vx = (dx / d) * v; vz = (dz / d) * v; if (q.t < 0.45) face = q.yaw; }
        else if (q.s === 'wind') { const p = st.ps[q.tg]; if (!big && p && q.t < 0.25) face = Math.atan2(p.x - q.x, p.z - q.z); else face = q.yaw; if (q.t > (big ? 1.0 : 0.5)) slam(q); }
        else if (q.s === 'proud') { face = q.yaw; if (q.t > 0.8) { setS(q, 'walk'); q.cd = 0.7; } } else if (q.s === 'rest') { face = q.yaw; if (q.t > (big ? 0.9 : 0.55)) { setS(q, 'walk'); q.cd = big ? 1.2 : 0.9; } }
        else { // 慢慢追最近的人
          q.wt -= dt; let bd = 1e9, bp = null; for (let k = 0; k < n; k++) { const p = st.ps[(k + g.tick) % n]; if (p.out || p.stun > 0 || p.inv > 0.3) continue; const d = hyp(p.x - q.x, p.z - q.z) * (q.tg === p.i ? 0.8 : 1); if (d < bd) { bd = d; bp = p; } } q.tg = bp ? bp.i : -1;
          if (bp) { const dx = bp.x - q.x, dz = bp.z - q.z, d = hyp(dx, dz) || 1, w = 0.35 * Math.sin(st.t * 1.7 + q.ph), c = Math.cos(w), s = Math.sin(w), ux = dx / d, uz = dz / d; vx = (ux * c - uz * s) * T.v; vz = (ux * s + uz * c) * T.v; if (q.k !== 's' && q.cd <= 0 && q.hurt > 0.12 && d < (big ? 3.3 : 1.5)) { setS(q, 'wind'); q.yaw = Math.atan2(dx, dz); vx = vz = 0; sim.ev('sbwind', { x: q.x, z: q.z, big: q.k }); } }
          else { if (q.wt <= 0) { q.wt = 1.5 + r(); q.wx = (r() * 2 - 1) * (hw - 1.5); q.wz = (r() * 2 - 1) * (hd - 1.5); } const dx = q.wx - q.x, dz = q.wz - q.z, d = hyp(dx, dz) || 1; if (d > 0.4) { vx = (dx / d) * T.v * 0.6; vz = (dz / d) * T.v * 0.6; } }
        }
        if (q.hurt < 0.13 && q.s !== 'cry' && !big) { vx *= 0.15; vz *= 0.15; } else if (big && q.hurt < 0.12) { vx *= 0.35; vz *= 0.35; }
        for (const o of L) if (o !== q && o.s !== 'cry' && q.s !== 'cry') { const dx = q.x - o.x, dz = q.z - o.z, m = T.r + ONI[o.k].r + 0.1, d = hyp(dx, dz) || 0.01; if (d < m) { const k = (m - d) * 5 * (big ? 0.15 : 1); vx += (dx / d) * k; vz += (dz / d) * k; } }
        const f = Math.exp(-7 * dt); q.x += (vx + q.kx) * dt; q.z += (vz + q.kz) * dt; q.kx *= f; q.kz *= f; q.v = hyp(vx, vz); const w = face ?? (q.v > 0.2 ? Math.atan2(vx, vz) : q.yaw); q.yaw += wrap(w - q.yaw) * (1 - Math.exp(-(big ? 5 : 9) * dt));
        if (q.s !== 'in' && q.s !== 'cry') { const mx = hw - T.r, mz = hd - T.r; q.x = Math.max(-mx, Math.min(mx, q.x)); q.z = Math.max(-mz, Math.min(mz, q.z)); }
        if (q.s === 'walk' || q.s === 'in') for (let k = 0; k < n; k++) { const p = st.ps[(k + g.tick) % n]; if (p.out || p.inv > 0 || p.stun > 0 || p.y > 0.9) continue; const dx = p.x - q.x, dz = p.z - q.z, d = hyp(dx, dz) || 1; if (d < T.r + 0.38) { if (push(p, dx / d, dz / d, 'oni')) { setS(q, 'proud'); break; } } }
        if ((q.s === 'wind' || q.s === 'proud' || q.s === 'rest') || big) for (const p of st.ps) { const dx = p.x - q.x, dz = p.z - q.z, d = hyp(dx, dz) || 1, m = T.r + 0.36; if (!p.out && p.y < 1 && d < m && q.s !== 'cry') { p.x = q.x + (dx / d) * m; p.z = q.z + (dz / d) * m; } } // 站著的鬼是實心的
      }
      if (L.some(q => q.gone)) g.oni = L.filter(q => !q.gone);
    };
    const stepFuku = dt => { // 福神：從鳥居進來，在場上繞一圈灑金幣，再從鳥居回去
      let f = g.fk; if (!f) { g.ft -= dt; if (g.ft > 0) return; const s = r() < 0.5 ? -1 : 1, j = () => (r() - 0.5) * 1.6; f = g.fk = { x: 0, z: -hd - 1.6, yaw: 0, on: false, mad: 0, t: 0, ct: 0.3, by: -1, v: 0, w: 0, path: [[0, -hd + 0.8], [s * hw * 0.5 + j(), -hd * 0.2 + j() * 0.6], [s * hw * 0.22 + j(), hd * 0.48], [-s * hw * 0.5 + j(), hd * 0.1 + j() * 0.6], [0, -hd + 0.8], [0, -hd - 1.7]] }; sim.ev('sbfuku', { x: 0, z: -hd }); return; }
      f.t += dt; f.mad = Math.max(0, f.mad - dt); const stop = f.mad > 1.6, P = f.path[f.w], dx = P[0] - f.x, dz = P[1] - f.z, d = hyp(dx, dz) || 1; f.on = f.z > -hd + 0.3; const sp = (f.v = stop ? 0 : f.on ? 1.85 : 2.4); if (!stop) { f.yaw += wrap(Math.atan2(dx, dz) - f.yaw) * Math.min(1, 3.2 * dt); /* 轉彎走弧線 */ const far = d > 1.1, a = far ? f.yaw : Math.atan2(dx, dz); f.x += Math.sin(a) * sp * dt; f.z += Math.cos(a) * sp * dt; }
      if (f.on && f.mad <= 0 && st.live) { f.ct -= dt; if (f.ct <= 0) { f.ct = g.fe; const c = sim.coin(f.x, f.z, { y: 1.2, vx: Math.sin(f.yaw) * 0.6 + (r() - 0.5) * 3.2, vz: Math.cos(f.yaw) * 0.6 + (r() - 0.5) * 3.2, vy: 4.5, life: 10, lock: 0.25 }); if (c) { c.fk = 1; sim.ev('sbgive', { x: f.x, z: f.z }); } } }
      if (d < 0.45 && ++f.w >= f.path.length) { g.fk = null; g.ft = 6 + r() * 3; }
    };
    const step = dt => { g.tick++; for (const p of st.ps) { const i = p.i; g.cd[i] = Math.max(0, g.cd[i] - dt); if (g.wait[i] > 0) { g.wait[i] -= dt; if (p.stun > 0) g.wait[i] = 0; else if (g.wait[i] <= 0) toss(p); }
        if (g.left[i] < MASU && p.stun <= 0 && stands.some(s => hyp(p.x - s[0], p.z - s[1]) < 1.35)) { g.fill[i] += dt; if (g.fill[i] >= 0.4) { g.left[i] = MASU; g.fill[i] = 0; sim.ev('sbmasu', { p: i, x: p.x, z: p.z, s: p.x < 0 ? 0 : 1 }); } } else g.fill[i] = 0; } stepOni(dt); stepBeans(dt); };
    const game = makeGame(env, mod, { shape: 'rect', hw, hd, edge: 'wall', a: 'none', items: false, boxes: 0, hitDrop: 2 }, {
      init(s) { sim = s; st = s.st; const z = v => st.ps.map(() => v); return (g = { oni: [], beans: [], left: z(MASU), cd: z(0), wait: z(0), aim: z(0), fill: z(0), n: z(0), fc: z(0), fk: null, ft: 7, fe: 1.15, ot: 0.4, tick: 0, lastC: -1, boss: 0, bt: 0, mt: 2 + Math.floor(r() * 2), hw, hd, stands, t0: 0 }); },
      warm: step,
      start() { g.oni.length = 0; g.beans.length = 0; g.left.fill(MASU); for (const a of [g.cd, g.wait, g.n, g.fc, g.fill]) a.fill(0); g.fk = null; g.ft = 6 + r() * 2; g.ot = 0.3; g.boss = 0; },
      update(dt, left) {
        step(dt); if (!st.live) return; stepFuku(dt); const alive = g.oni.filter(q => q.s !== 'cry' && q.k !== 'b').length;
        g.ot -= dt; if (g.ot <= 0 && alive < cap()) { g.mt--; const m = g.mt <= 0; if (m) g.mt = 2 + Math.floor(r() * 2); add(m ? 'm' : 's'); g.ot = (st.t < 2 ? 0.5 : Math.min(3, 9.5 / (n + 0.5)) * (alive < 2 ? 0.75 : 1)) * (0.7 + r() * 0.6); }
        if (st.fin && !g.boss) { g.boss = 1; const q = add('b', r() < 0.5 ? 0 : 1); g.bt = st.t; sim.ev('sbboss', { x: q.x, z: q.z }); }
      },
      on: {
        mod: p => (g.wait[p.i] > 0 || g.cd[p.i] > CD - 0.2 ? 0.55 : 1),
        coin(p, c) { if (c.fk) g.fc[p.i] += c.k; },
        act(p, ix, iz, m) {
          const i = p.i; if (g.cd[i] > 0) return 'wait'; if (g.left[i] <= 0) { g.cd[i] = 0.4; sim.ev('sbnone', { p: i, x: p.x, z: p.z }); return true; }
          let a = m > 0.25 ? Math.atan2(ix, iz) : p.yaw, bs = 1e9, ba = a; for (const q of g.oni) { if (q.s === 'cry') continue; const dx = q.x - p.x, dz = q.z - p.z, d = hyp(dx, dz) - ONI[q.k].r; if (d > RANGE + 0.3) continue; const w = Math.atan2(dx, dz), e = Math.abs(wrap(w - a)); if (e < 0.62 && e * 3 + d * 0.4 < bs) { bs = e * 3 + d * 0.4; ba = w; } } /* 稍微幫忙瞄準：大致面對就好 */
          a = ba; g.aim[i] = a; p.yaw = a; p.lock = 0.24; g.wait[i] = OUT; g.cd[i] = CD; if (st.live) g.left[i]--; p.act = 'toss'; p.actT = 0; p.actD = 0.34; return true;
        },
        botTick(p, b, dt) {
          const i = p.i, I = p.in; b.sh = (b.sh || 0) - dt; if (b.fleeT > 0) b.fleeT -= dt; if (b.sh > 0 || g.cd[i] > 0 || g.left[i] <= 0) return; let bq = null, bd = 1e9; for (const q of g.oni) { if (q.s === 'cry') continue; const d = hyp(q.x - p.x, q.z - p.z) - ONI[q.k].r; if (d < bd) { bd = d; bq = q; } } if (!bq || bd > 2.6 + b.skill * 1.1) return;
          const dx = bq.x - p.x, dz = bq.z - p.z, d = hyp(dx, dz), f = g.fk; if (f && f.on && f.mad <= 0 && b.skill > r() * 0.75) { const ex = f.x - p.x, ez = f.z - p.z, al = (ex * dx + ez * dz) / d, side = Math.abs(ex * dz - ez * dx) / d; if (al > 0 && al < RANGE + 0.4 && side < 0.6 + al * 0.25) return; } /* 福神在前面：先不要撒 */
          const er = (1 - b.skill) * (r() - 0.5) * 2.4; I.x = Math.sin(Math.atan2(dx, dz) + er); I.y = Math.cos(Math.atan2(dx, dz) + er); I.pa = 1; b.sh = 0.1 + r() * (1.02 - b.skill) * 5;
        },
      },
      goal(p, b) {
        const i = p.i; let nq = null, nd = 1e9; for (const q of g.oni) { if (q.s === 'cry') continue; const d = hyp(q.x - p.x, q.z - p.z) - ONI[q.k].r; if (d < nd) { nd = d; nq = q; } } if (b.keep == null) b.keep = 1.7 + r() * 1.3;
        if (nq && (nd < (0.75 + b.skill * 0.85) || (nq.s === 'wind' && nd < (nq.k === 'b' ? 2.3 : 1.4) && b.skill > 0.6))) return { flee: [nq.x, nq.z] }; /* 太近了：先退開 */
        if (g.left[i] <= 0 || (g.left[i] <= 2 && nd > 4 && b.skill > 0.6)) { const s = stands.reduce((a, c) => (hyp(c[0] - p.x, c[1] - p.z) < hyp(a[0] - p.x, a[1] - p.z) ? c : a)); return { x: s[0], z: s[1] }; }
        let bg = null, bv = 0; for (const c of st.coins) { if (c.y > 2.5 || c.lock > 0.2) continue; const d = hyp(c.x - p.x, c.z - p.z), dq = nq ? hyp(c.x - nq.x, c.z - nq.z) : 9, v = (c.k * (dq < 1.3 ? 0.3 : 1) * (0.75 + r() * 0.5)) / (d + 0.7); if (v > bv) { bv = v; bg = { x: c.x, z: c.z }; } }
        let tq = null, tv = 0; for (const q of g.oni) { if (q.s === 'cry') continue; const d = hyp(q.x - p.x, q.z - p.z); let c = 1; for (const o of st.ps) if (o !== p && q.k !== 'b' && hyp(o.x - q.x, o.z - q.z) < 2.6) c *= 0.72; const v = ((ONI[q.k].gain * 0.55 + 0.6) * (1.5 - q.hp / q.mhp * 0.5) * c * (0.7 + r() * 0.6)) / (d + 1.5); if (v > tv) { tv = v; tq = q; } }
        if (bg && bv * (0.45 + b.skill * 0.8) > tv * 0.75) return bg; if (!tq) return bg; const dx = p.x - tq.x, dz = p.z - tq.z, d = hyp(dx, dz) || 1, want = ONI[tq.k].r + b.keep, w = (b.mood - 0.5) * 0.9, dz2 = dz / d + 0.55, dl = hyp(dx / d, dz2) || 1, c = Math.cos(w), s = Math.sin(w); return { x: tq.x + ((dx / d * c - dz2 * s) / dl) * want, z: tq.z + ((dx / d * s + dz2 * c) / dl) * want }; /* 站的位置偏南：不要全部堵在鳥居門口 */
      },
      hud() {
        const extra = g.n.map(v => `打跑 ${v}`), f = g.fk; if (st.fin && st.t - g.bt < 3.2) return { say: '大鬼來了！', pic: 'oni', tone: 'gold', extra };
        if (f && f.t < 3 && st.live && !st.fin) return { say: '福神來了，別打到她', pic: 'fuku', tone: '', extra }; return { say: st.t < 3.2 ? '鬼來了，撒豆子！' : '', tone: st.t < 3.2 ? 'warn' : '', extra };
      },
      pad(p) { const v = g.left[p.i], o = { a: '撒', ai: 'beans', an: v }; if (v <= 0) return { ...o, tone: 'warn', big: '沒豆了', note: '到旁邊補豆子' }; for (const q of g.oni) if (q.k === 'b' && q.s === 'wind' && hyp(q.x - p.x, q.z - p.z) < 3.6) return { ...o, tone: 'danger', big: '快閃！' }; return { ...o, tone: st.fin ? 'gold' : '', note: `打跑 ${g.n[p.i]} 隻鬼` }; },
      score() { return { oni: g.n.slice(), fuku: g.fc.slice() }; },
    });
    return game;
  },
  // 選單上的樣子：院子裡一隻大鬼、幾隻小鬼追著福神跑
  preview(V) {
    const SB = V.SB; if (!SB?.Court) return null; const { hw, hd } = SIZE(4), co = new SB.Court({ hw, hd, doors: DOORS(4), stands: STANDS(4) }), on = new SB.Onis(6), fk = new SB.Fuku(); V.root.add(co.g, on.g, fk.g); const L = [['s', 0], ['m', 1], ['s', 2]];
    return { update(dt, t) { co.update(dt, t, { call: false }); const at = u => [Math.cos(u) * hw * 0.62, 0.9 + Math.sin(u) * hd * 0.5, Math.atan2(-Math.sin(u) * hw * 0.62, Math.cos(u) * hd * 0.5)], w = t * 0.34, f = at(w); fk.g.position.set(f[0], 0, f[1]); fk.g.rotation.y = f[2]; fk.update(dt, t, { v: 1.5 }); on.begin(); on.add({ k: 'b', c: 0, x: 0, z: -hd + 1.6, yaw: 0.35 * Math.sin(t * 0.6), s: 'proud', t: 1 + (t % 40), hurt: 9, id: 1 }, t); L.forEach(([k, c], i) => { const q = at(w - 0.62 - i * 0.48); on.add({ k, c, x: q[0], z: q[1], yaw: q[2], s: 'walk', v: 1.4, ph: t * 8 + i, hurt: 9, id: i + 2 }, t); }); on.end(); }, dispose() { for (const o of [co, on, fk]) { V.root.remove(o.g); o.dispose(); } } };
  },
  // 畫面：院子、鬼、福神、飛來飛去的豆子、每個人手上的小枡
  view(V, game) {
    const SB = V.SB; if (!SB?.Court) return null; const T = V.T, U = V.U, S0 = game.st, g0 = S0.g, co = new SB.Court({ hw: g0.hw, hd: g0.hd, doors: DOORS(S0.ps.length), stands: g0.stands }), on = new SB.Onis(14), fk = new SB.Fuku(), be = new SB.Beans(260), ma = new SB.Masus(8), zo = new SB.Zones(8), ba = new SB.Bars(12), sg = new SB.Signs(10), fx = new SB.Fx(), all = [co, on, fk, be, ma, zo, ba, sg, fx]; for (const o of all) V.root.add(o.g);
    const P = new T.Vector3(), looks = new Map(), me = S0.ps.map((p, i) => { ma.color(i, V.colorOf(i)); return { k: 0, lv: 1, say: 0, up: 0 }; }); let fkk = 0, fx0 = 0, fz0 = 0, fy0 = 0, st0 = 0;
    return {
      update(st, dt, ph, evs) {
        const g = st.g, t = V.time(); if (!g) return; let nh = 0;
        for (const e of evs || []) {
          if (e.k === 'sbhit') { if (nh++ < 8) fx.hit(e.x, e.big === 'b' ? 1.5 : 0.8, e.z, e.big === 'b'); be.land(e.x, e.z, Math.random() * 6, 0.8, 1.2); }
          else if (e.k === 'sbland' || e.k === 'sbtick') be.land(e.x, e.z, e.a ?? Math.random() * 6, e.k === 'sbtick' ? 0.8 : 0.3);
          else if (e.k === 'sbcry') { fx.beat(e.x, e.big === 'b' ? 2 : 0.9, e.z, e.big === 'b'); if (e.big === 'b') { V.pop(0, 2.6, 0.5, '鬼は外！福は内！', 'big'); V.fx.confetti?.(e.x, 3.4, e.z, 70, 3, { up: 3 }); } }
          else if (e.k === 'hit') { fx.hit(e.x, 1.1, e.z, true); fx.hit(e.x, 0.8, e.z, true); fx.puffs(e.x, e.z, 6, 1.8); } /* 不用內建的大爆炸星：會蓋住毛孩和旁邊的鬼 */
          else if (e.k === 'sbslam') fx.slam(e.x, e.z, e.a, e.big === 'b');
          else if (e.k === 'sbboss') { fx.puffs(e.x, e.z + 1, 14, 3, '#f3e6d2', 0.3); }
          else if (e.k === 'sbangry') { fx.steam(e.x, 1.9, e.z); V.pop(e.x, 2.6, e.z, e.n ? `打到福神！−${e.n}` : '打到福神！', 'bad'); }
          else if (e.k === 'sbgive') fx.glitter(e.x, 1.5, e.z, 9, '#ffd23f');
          else if (e.k === 'sbmasu') { fx.glitter(e.x, 0.9, e.z, 7, '#ffdf86'); if (!V.actor(e.p)?.p.bot) V.pop(e.x, 2.3, e.z, '豆子滿了', 'zh'); }
          else if (e.k === 'sbnone' && me[e.p].say <= 0 && !V.actor(e.p)?.p.bot) { me[e.p].say = 1.6; V.pop(e.x, 2.2, e.z, '沒豆子了！', 'bad'); }
        }
        // 鬼
        on.begin(); ba.begin(); zo.begin(); sg.begin();
        for (const q of g.oni) {
          let L = looks.get(q.id); if (!L) looks.set(q.id, (L = { ph: q.ph, hp: 1, bar: 0, tt: 0, yaw: q.yaw, sc: q.k === 'b' ? 1 : 0.93 + ((q.id * 0.37) % 1) * 0.14 })); L.on = true; L.ph += dt * (1.5 + (q.v || 0) * (q.k === 'b' ? 3 : q.s === 'cry' ? 4.2 : 5.2)); L.hp = U.damp(L.hp, q.hp / q.mhp, 14, dt); L.bar = q.hurt < 1.6 && q.s !== 'cry' ? Math.min(1, L.bar + dt * 12) : Math.max(0, L.bar - dt * 4); L.yaw = U.angDamp(L.yaw, q.yaw, 16, dt);
          const top = on.add({ k: q.k, c: q.c, x: q.x, z: q.z, yaw: L.yaw, s: q.s === 'in' ? 'walk' : q.s, t: q.t, hurt: q.hurt, v: q.v, ph: L.ph, sc: L.sc, id: q.id }, t);
          if (q.s === 'cry') { L.tt -= dt; if (L.tt <= 0) { L.tt = 0.07; fx.tear(top.x, top.y - 0.35, top.z, q.k === 'b' ? 1.9 : 1); } }
          if (q.k === 'b' && q.s !== 'cry') ba.add(top.x, top.y + 0.55, top.z, 1.35, L.hp, 1); else if (L.bar > 0.02) ba.add(top.x, top.y + 0.42, top.z, q.k === 'm' ? 0.62 : 0.46, L.hp, L.bar);
          if (q.s === 'wind') { const big = q.k === 'b'; zo.add(q.x, q.z, big ? 3.0 : 1.65, Math.min(1, q.t / (big ? 1 : 0.5)), q.yaw, big); }
        }
        for (const [id, L] of looks) if (L.on) L.on = false; else looks.delete(id);
        // 福神
        const f = g.fk; fkk = U.damp(fkk, f ? 1 : 0, 9, dt); if (f) { fx0 = f.x; fz0 = f.z; fy0 = f.yaw; st0 -= dt; if (st0 <= 0 && f.on && f.mad <= 0) { st0 = 0.2; fx.glitter(f.x, 1.3, f.z, 2); } if (f.mad > 1.6 && st0 <= 0) { st0 = 0.3; fx.steam(f.x, 1.8, f.z); } } fk.g.position.set(fx0, 0, fz0); fk.g.rotation.y = fy0; fk.update(dt, t, { k: fkk < 0.03 ? 0 : fkk, v: f ? f.v : 0, mad: f && f.mad > 0 ? 1 : 0 });
        // 豆子
        be.begin(); for (const b of g.beans) { const u = Math.min(1, b.t / FLY); be.fly(b.x, 0.78 + 0.55 * u * (1 - u) * 2 - 0.5 * u * u, b.z, Math.atan2(b.dx, b.dz), Math.min(1.05, b.t * 9), 0.45 - u * 0.9); } be.end(dt);
        // 毛孩：左手捧著小枡
        let call = 0; st.ps.forEach((p, i) => { const a = V.actor(i), o = me[i]; if (!a) return; o.say -= dt; o.up -= dt; if (g.wait[i] > 0 && Math.cos(g.aim[i]) < -0.35) o.up = 0.45; a.ext = o.up > 0 ? NOTAG : null; /* 往北（畫面上方）撒：名牌先收起來，不然會蓋住剛出手的豆子 */ if (g.left[i] <= 0) call = 1; o.k = U.damp(o.k, 1, 9, dt); o.lv = U.damp(o.lv, g.left[i] / MASU, 12, dt); a.pet.anchor('handL', P); P.y -= 0.13; ma.set(i, P, p.yaw, a.pet.g.visible ? o.k * 1.12 : 0, g.left[i] <= 0 ? 0 : Math.max(0.12, o.lv), p.stun > 0 ? Math.sin(t * 20) * 0.4 : 0); });
        if (call) co.st.forEach(s => sg.add(1, s.x, 3.0 + 0.15 * Math.abs(Math.sin(t * 4.6)), s.z - 0.45, 0.38)); sg.end(); on.end(); ba.end(); zo.end(); co.update(dt, t, { call }); fx.update(dt);
      },
      dispose() { for (const o of all) { V.root.remove(o.g); o.dispose(); } for (let i = 0; i < S0.ps.length; i++) { const a = V.actor(i); if (a) a.ext = null; } },
    };
  },
};
