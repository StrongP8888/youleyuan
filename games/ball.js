// 彈珠足球：圓形球場，外牆上每人有一個自己顏色的球門。場上一到三顆大海灘球，用身體推、衝刺把球踢飛。
// 把球撞進別人的門：最後碰到球的人 +5，被進球的人掉 2 枚金幣（烏龍球只掉不加）。被高速的球打到會跌倒。最後 15 秒多一顆黃金球，進球 +10。
import { makeGame } from '../core/game.js';

const hyp = Math.hypot, TAU = Math.PI * 2, BR = 0.55, GR = 0.72, KICK = 13.5, VMAX = 17, GOAL = 5, GOLD = 10;
const wrap = a => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };
const RAD = n => (n <= 4 ? 6.2 : n <= 6 ? 6.9 : 7.5), BALLS = n => (n <= 3 ? 1 : n <= 5 ? 2 : 3);
// 球門：平均分佈在一圈上（角度 a 的方向是 (sin a, cos a)，0 朝鏡頭、π 朝北）。人數是偶數時轉半格，正南邊（畫面最下面、會被計分卡蓋到）才不會剛好有一個門：兩個人就是左右對踢。一個人玩的時候是三個沒有主人的練習球門
const GOALS = n => { const r = RAD(n), k = Math.max(n, 3), w = Math.max(2.4, Math.min(4.2, ((TAU * r) / Math.max(n, 2)) * 0.42)), half = Math.asin(Math.min(0.95, w / 2 / r)); return Array.from({ length: n < 2 ? 3 : n }, (_, i) => ({ a: wrap(Math.PI + ((i + (n >= 2 && n % 2 === 0 ? 0.5 : 0)) * TAU) / (n < 2 ? k : n)), half, own: n < 2 ? -1 : i })); };

export default {
  id: 'ball', name: '彈珠足球', tag: '把球撞進別人的球門', a: 'dash', secs: 70, time: 'afternoon',
  how: '每人顧一個自己顏色的球門。把球撞進別人的門就得分，被進球會掉金幣。衝刺可以把球踢飛',
  keys: ['踢', '衝刺，撞到球就踢飛'], sayAt: 'left',
  radius: RAD, goals: GOALS,
  arena: n => ({ shape: 'round', r: RAD(n), floor: 'none', edge: 'fence' }),
  lineup: { shape: 'round', r: 5.5, floor: 'grass', edge: 'fence' },
  make(env) {
    const n = env.ps.length, mod = this, r = env.rng, R0 = RAD(n), goals = GOALS(n);
    let g, sim, st;
    const mouth = (G, d = 0) => [Math.sin(G.a) * (R0 - d), Math.cos(G.a) * (R0 - d)];
    const newBall = (k, gold) => ({ id: st.n++, x: 0, z: 0, y: 8 + k * 1.5, vx: 0, vz: 0, vy: 0, rad: gold ? GR : BR, gold: gold ? 1 : 0, last: -1, lastT: -9, out: 0, kc: 0 });
    const place = (b, k, m) => { const a = (k / Math.max(1, m)) * TAU + r() * 0.5, d = m > 1 ? 1.7 : 0; b.x = Math.sin(a) * d; b.z = Math.cos(a) * d; b.y = 8; b.vx = b.vz = b.vy = 0; b.last = -1; b.out = 0; };
    const touched = (b, p) => { b.last = p.i; b.lastT = st.t; };
    const score = (b, gi) => { // 球進了第 gi 個門
      const G = goals[gi], own = G.own >= 0 ? st.ps[G.own] : null, sc = b.last >= 0 && b.last !== G.own && st.t - b.lastT < 8 ? st.ps[b.last] : null, v = b.gold ? GOLD : GOAL, [x, z] = mouth(G, 0.2); let lost = 0;
      if (st.live) { if (sc) { sim.give(sc, v, 'goal'); g.sc[sc.i]++; } if (own) { lost = Math.min(own.coins, b.gold ? 4 : 2); if (lost > 0) { own.coins -= lost; sim.spill(x * 0.86, z * 0.86, lost, { own: own.i, dir: Math.atan2(-z, -x), spread: 1.3, v: 4.4, lock: 0.5 }); } g.lost[own.i]++; } }
      sim.ev('goal', { p: sc ? sc.i : -1, v: G.own, g: gi, x, z, a: G.a, gold: b.gold, n: sc ? v : 0, lost }); b.out = 1.4; b.vx = b.vz = 0;
    };
    const game = makeGame(env, mod, { shape: 'round', r: R0, edge: 'wall', a: 'dash', hitDrop: 2, kb: 7, boxes: n <= 4 ? 1 : 2, boxEvery: 7.5, items: ['yarn', 'pie', 'popper', 'hand', 'jelly', 'cookie', 'gum', 'magnet', 'giant', 'x2', 'jackpot'] }, {
      init(s) {
        sim = s; st = s.st;
        st.ps.forEach((p, i) => { const G = goals[n < 2 ? 0 : i], [x, z] = mouth(G, 1.7); Object.assign(p, { x, z, yaw: Math.atan2(-x, -z) }); p.sx = x; p.sz = z; }); // 每個人站在自己的門前
        g = { goals, balls: [], sc: st.ps.map(() => 0), lost: st.ps.map(() => 0), kicks: st.ps.map(() => 0), gold: 0, ct: 2, tick: 0 }; const m = BALLS(n); for (let k = 0; k < m; k++) { const b = newBall(k, 0); place(b, k, m); b.y = b.rad; g.balls.push(b); } return g;
      },
      start() { const m = g.balls.length; g.balls.forEach((b, k) => { place(b, k, m); b.y = b.rad; }); sim.ev('whistle', {}); },
      update(dt) {
        if (st.fin && !g.gold) { g.gold = 1; const b = newBall(0, 1); g.balls.push(b); sim.ev('goldball', {}); }
        const B = g.balls; g.tick++;
        for (const b of B) {
          if (b.out > 0) { b.out -= dt; if (b.out <= 0) { place(b, Math.floor(r() * 6), 6); sim.ev('ballin', { x: b.x, z: b.z }); } continue; }
          b.kc = Math.max(0, b.kc - dt);
          if (b.y > b.rad || b.vy) { b.vy -= 22 * dt; b.y += b.vy * dt; if (b.y <= b.rad) { b.y = b.rad; if (b.vy < -3) { b.vy *= -0.45; sim.ev('ballbounce', { x: b.x, z: b.z }); } else b.vy = 0; } } // 上下彈只是好看，不影響碰撞
          b.x += b.vx * dt; b.z += b.vz * dt; const f = Math.exp(-0.55 * dt); b.vx *= f; b.vz *= f; const sp = hyp(b.vx, b.vz); if (sp > VMAX) { b.vx *= VMAX / sp; b.vz *= VMAX / sp; } else if (sp < 0.12) b.vx = b.vz = 0;
          for (let k = 0; k < n; k++) { // 跟毛孩（每一格從不同的人開始算：兩個人同時碰到球的時候，「最後碰到的人」才不會老是座位後面的那個）
            const p = st.ps[(k + g.tick) % n]; if (p.out || b.y > 1.7 || p.y > 1.2) continue; const R = b.rad + sim.rad(p), dx = b.x - p.x, dz = b.z - p.z, d = hyp(dx, dz); if (d >= R) continue;
            const nx = d > 1e-4 ? dx / d : 1, nz = d > 1e-4 ? dz / d : 0, pv = hyp(p.vx, p.vz), strong = p.stun <= 0 && pv > 6 && (p.dash > 0 || p.boost > 0 || p.giant > 0 || p.rainbow > 0), rvn = (b.vx - p.vx) * nx + (b.vz - p.vz) * nz;
            if (strong && b.kc <= 0) { // 衝刺撞到：踢飛（方向大致照他跑的方向）
              const kx = (p.vx / pv) * 0.7 + nx * 0.3, kz = (p.vz / pv) * 0.7 + nz * 0.3, km = hyp(kx, kz) || 1, pw = KICK * (p.giant > 0 ? 1.2 : 1); b.vx = (kx / km) * pw; b.vz = (kz / km) * pw; b.vy = 3.2; b.kc = 0.25; touched(b, p); g.kicks[p.i]++; sim.ev('kick', { p: p.i, x: b.x, z: b.z }); if (p.dash > 0) { p.vx *= 0.4; p.vz *= 0.4; p.dash = 0; }
            } else if (rvn < -11 && !strong && p.stun <= 0 && p.inv <= 0 && b.last !== p.i && st.live) { // 被飛過來的球打到
              if (sim.hit(p, b.last >= 0 ? st.ps[b.last] : null, 'ball', { drop: 1, dx: -nx, dz: -nz, kb: 5.5, up: 3.5, stun: 0.5 })) { b.vx = (b.vx - 1.6 * rvn * nx) * 0.7; b.vz = (b.vz - 1.6 * rvn * nz) * 0.7; b.vy = 3; }
            } else if (rvn < 0) { b.vx -= rvn * nx * 1.12; b.vz -= rvn * nz * 1.12; if (p.stun <= 0) touched(b, p); } // 推著走
            b.x = p.x + nx * R; b.z = p.z + nz * R;
          }
        }
        for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) { // 球跟球
          const a = B[i], b = B[j]; if (a.out > 0 || b.out > 0 || Math.abs(a.y - b.y) > 1) continue; const dx = b.x - a.x, dz = b.z - a.z, d = hyp(dx, dz), R = a.rad + b.rad; if (d >= R || d < 1e-4) continue; const nx = dx / d, nz = dz / d, rv = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz, push = (R - d) / 2; a.x -= nx * push; a.z -= nz * push; b.x += nx * push; b.z += nz * push; if (rv < 0) { const j2 = rv * 0.95; a.vx += nx * j2; a.vz += nz * j2; b.vx -= nx * j2; b.vz -= nz * j2; }
        }
        for (const b of B) { // 外牆與球門
          if (b.out > 0) continue; const d = hyp(b.x, b.z), lim = R0 - b.rad; if (d <= lim) continue; const ang = Math.atan2(b.x, b.z), slack = (b.rad * 0.55) / R0, gi = goals.findIndex(G => Math.abs(wrap(ang - G.a)) < G.half - slack);
          if (gi >= 0) { if (d > R0 + 0.3) score(b, gi); continue; }
          const nx = b.x / d, nz = b.z / d, vn = b.vx * nx + b.vz * nz; b.x = nx * lim; b.z = nz * lim; if (vn > 0) { b.vx -= 1.8 * vn * nx; b.vz -= 1.8 * vn * nz; if (vn > 3) sim.ev('rim', { x: b.x, z: b.z }); }
        }
        g.ct -= dt; if (g.ct <= 0 && st.live) { g.ct = (1 / (0.2 * n + 0.2)) * (0.7 + r() * 0.6) * (st.fin ? 2.2 : 1); /* 黃金球出來之後少掉一點金幣，畫面留給球 */ const a = r() * TAU, d = Math.sqrt(r()) * R0 * 0.62; sim.coin(Math.sin(a) * d, Math.cos(a) * d, { y: 8, vy: -1, life: 9 }); } // 中場會掉金幣：不能只守在門口
      },
      on: {
        botTick(p, b, dt) { // 站到球後面、對準了就衝刺踢
          if (b.kick == null || p.dashCd > 0 || !st.live) return; const x = g.balls.find(o => o.id === b.kick); if (!x || x.out > 0) return; const ex = x.x - p.x, ez = x.z - p.z, e = hyp(ex, ez), al = (ex * Math.sin(p.yaw) + ez * Math.cos(p.yaw)) / (e || 1);
          if (e < 2 && al > 0.9 && r() < dt * (5 + b.skill * 9)) { p.in.pa = 1; p.in.x = ex / e; p.in.y = ez / e; }
        },
      },
      goal(p, b) { // 電腦：挑一顆球（快進自己門的優先），繞到球後面，把它往最近的別人的門推
        const me = goals.find(G => G.own === p.i); b.kick = null; if (!me) return null; if (b.keeper == null) { b.keeper = b.mood < 0.3; b.pref = goals.map(() => 0.8 + r() * 0.4); } /* pref：每隻電腦各有偏好攻哪個門 */
        const [mx, mz] = mouth(me, 0.4); let ball = null, bs = 1e9, hot = false;
        for (const x of g.balls) { if (x.out > 0 || x.y > 2.5) continue; const d = hyp(x.x - p.x, x.z - p.z), dg = hyp(x.x - mx, x.z - mz), toMe = (x.vx * (mx - x.x) + x.vz * (mz - x.z)) / (dg || 1), th = dg < 3.2 || (toMe > 4 && dg < 7.5), s = d * (b.keeper ? 1.4 : 1) - (th ? 5 : 0) - (x.gold ? 2.5 : 0) + (b.keeper && !th ? dg * 0.7 : 0); if (s < bs) { bs = s; ball = x; hot = th; } }
        if (!ball) return null; if (!hot && Math.sin(st.t * 0.5 + p.i * 2.1 + b.mood * 6) > 0.75) return null; /* 每隔一陣子放下球去撿金幣、搶寶箱 */
        if (b.keeper && !hot && hyp(ball.x - mx, ball.z - mz) > R0 * 1.15) return { x: mx * 0.74, z: mz * 0.74 }; // 守門型：球很遠就待在門前
        let T = null, td = 1e9; for (const G of goals) { if (G === me) continue; const [gx, gz] = mouth(G), d = hyp(gx - ball.x, gz - ball.z) * b.pref[goals.indexOf(G)]; if (d < td) { td = d; T = [gx, gz]; } }
        if (!T) return null; const L = hyp(T[0] - ball.x, T[1] - ball.z) || 1, ux = (T[0] - ball.x) / L, uz = (T[1] - ball.z) / L, rel = (p.x - ball.x) * ux + (p.z - ball.z) * uz, side = (p.x - ball.x) * -uz + (p.z - ball.z) * ux;
        if (rel < -0.2 && Math.abs(side) < 0.75) { b.kick = ball.id; return { x: ball.x + ux * 1.6, z: ball.z + uz * 1.6 }; } // 已經在球後面：衝過去
        if (rel > -0.3 && Math.abs(side) < 1.1) { const sg = side >= 0 ? 1 : -1; return { x: ball.x - uz * sg * 1.5 - ux * 0.4, z: ball.z + ux * sg * 1.5 - uz * 0.4 }; } // 球擋在中間：先繞到旁邊
        return { x: ball.x - ux * (ball.rad + 0.65), z: ball.z - uz * (ball.rad + 0.65) };
      },
      hud() { return { say: st.fin ? `黃金球！進球 +${GOLD}` : '', tone: st.fin ? 'gold' : '', extra: g.sc.map(v => `進 ${v} 球`) }; },
      pad(p) { return { a: '踢', ai: 'kick', note: `進 ${g.sc[p.i]} 球・被進 ${g.lost[p.i]} 球` }; },
      score() { return { goals: g.sc.slice(), lost: g.lost.slice(), kicks: g.kicks.slice() }; },
    });
    return game;
  },
  // 選單上的樣子：四個球門的球場和兩顆球
  preview(V) {
    const BK = V.BK; if (!BK?.Pitch) return null; const r = RAD(4), pitch = new BK.Pitch({ r, goals: GOALS(4).map((G, i) => ({ a: G.a, half: G.half, color: V.colorOf(i) })) }), b1 = new BK.Ball('ball'), b2 = new BK.Ball('ball'); V.root.add(pitch.g, b1.g, b2.g); pitch.time?.(V.stage.now); b1.g.position.set(-1.3, BR, 0.7); b2.g.position.set(1.6, BR, -0.9);
    return { update(dt, t) { pitch.update(dt, t, { fin: false }); b1.update(dt, t, { k: 1, vx: 0, vz: 0, kick: 0 }); b2.update(dt, t, { k: 1, vx: 0, vz: 0, kick: 0 }); }, dispose() { for (const o of [pitch, b1, b2]) { V.root.remove(o.g); o.dispose?.(); } } };
  },
  // 畫面：球場、球門、球
  view(V, game) {
    const BK = V.BK; if (!BK?.Pitch) return null; const g0 = game.st.g, U = V.U, pitch = new BK.Pitch({ r: game.st.r, goals: g0.goals.map(G => ({ a: G.a, half: G.half, color: G.own >= 0 ? V.colorOf(G.own) : null, icon: G.own >= 0 ? V.avatarOf?.(G.own) || null : null })) }), fx = new BK.Fx(); /* icon：球門上掛主人的頭像牌 */ V.root.add(pitch.g, fx.g); pitch.time?.(V.stage.now); const balls = new Map();
    return {
      update(st, dt, ph, evs) {
        const g = st.g, t = V.time(); pitch.update(dt, t, { fin: st.fin });
        for (const b of g.balls) { let o = balls.get(b.id); if (!o) { o = new BK.Ball(b.gold ? 'gold' : 'ball'); o.kk = 0; o.kick = 0; V.root.add(o.g); balls.set(b.id, o); } const on = b.out <= 0; o.kk = U.damp(o.kk, on ? 1 : 0, on ? 12 : 30, dt); o.kick = Math.max(0, o.kick - dt * 5); o.g.visible = o.kk > 0.02; if (on) o.g.position.set(b.x, b.y, b.z); o.update(dt, t, { k: o.kk, vx: on ? b.vx : 0, vz: on ? b.vz : 0, kick: o.kick }); }
        for (const e of evs || []) {
          if (e.k === 'goal') { pitch.flash(e.g, !!e.gold); fx.goal(e.x, e.z, e.a, e.p >= 0 ? V.colorOf(e.p) : '#fff8ea', !!e.gold); if (e.p >= 0) V.pop(e.x * 0.8, 2.6, e.z * 0.8, '+' + e.n, 'big'); V.stage.dir.shake?.(0.25); }
          else if (e.k === 'kick') { fx.kick(e.x, 0.6, e.z, 1); for (const b of g.balls) if (hyp(b.x - e.x, b.z - e.z) < 0.3) { const o = balls.get(b.id); if (o) o.kick = 1; } }
          else if (e.k === 'rim') fx.bounce(e.x, e.z);
        }
        fx.update(dt, t);
      },
      dispose() { V.root.remove(pitch.g, fx.g); pitch.dispose?.(); fx.dispose?.(); for (const o of balls.values()) { V.root.remove(o.g); o.dispose?.(); } },
    };
  },
};
