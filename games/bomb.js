// 炸彈氣球：一顆越脹越大的氣球綁在某人身上，碰到別人就傳過去。爆炸時身上的人掉三分之一金幣。一開始綁在第一名身上。
import { makeGame } from '../core/game.js';
import { ARENA } from '../core/theme.js';
const hyp = Math.hypot;

export default {
  id: 'bomb', name: '炸彈氣球', tag: '快傳給別人', a: 'dash', secs: 70, time: 'golden',
  how: '氣球會越脹越大，碰到別人就傳過去。爆炸的時候在誰身上，誰就噴金幣',
  arena: n => ({ shape: 'rect', ...ARENA.rect(n), floor: 'wood', edge: 'fence' }),
  make(env) {
    const n = env.ps.length, A = ARENA.rect(n), mod = this, r = env.rng;
    const pick = () => { const st = game.st, g = st.g, c = st.ps.filter(p => !p.out && p.i !== g.last); if (!c.length) return -1; const key = p => (st.t < 1 ? (env.bank?.[p.i] || 0) : p.coins) + r() * 0.5; return c.reduce((a, b) => (key(b) > key(a) ? b : a)).i; }; // 綁在目前最有錢的人身上（剛被炸的那個除外）
    const game = makeGame(env, mod, { shape: 'rect', hw: A.hw, hd: A.hd, edge: 'wall', a: 'dash', boxes: n <= 4 ? 2 : 3, boxEvery: 6 }, {
      init: () => ({ on: -1, t: 0, fuse: 12, cd: 0, from: -1, wait: 1.6, last: -1, tk: 0, n: 0, ct: 1, pops: env.ps.map(() => 0), pass: env.ps.map(() => 0) }),
      on: {
        touch(a, b) { const st = game.st, g = st.g; if (g.on < 0 || g.cd > 0 || !st.live) return; const h = g.on === a.i ? a : g.on === b.i ? b : null; if (!h) return; const o = h === a ? b : a; if (o.rainbow > 0 || o.out || o.i === g.from && g.cd > -0.5) return; g.on = o.i; g.from = h.i; g.cd = 0.75; g.pass[h.i]++; game.sim.ev('pass', { p: o.i, from: h.i, x: o.x, z: o.z }); },
        mod: p => (game.st.g.on === p.i ? 1.12 : 1), // 拿著氣球的人跑快一點，才追得到人
        botHit: (p, q) => game.st.g.on === p.i,
      },
      update(dt, left) {
        const st = game.st, g = st.g, sim = game.sim; g.cd -= dt;
        if (g.on < 0) { g.wait -= dt; if (g.wait <= 0 && left > 4) { const i = pick(); if (i >= 0) { g.on = i; g.t = 0; g.from = -1; g.cd = 0.5; g.tk = 0; g.fuse = Math.max(5, 12.5 - 5 * (st.t / st.secs) + (r() - 0.5) * 3); sim.ev('balloon', { p: i }); } } }
        else {
          const h = st.ps[g.on], k = g.t / g.fuse; g.t += dt; g.tk -= dt; if (g.tk <= 0) { g.tk = 0.85 - 0.72 * k * k; sim.ev('tock', { p: h.i, u: k }); }
          if (g.t >= g.fuse) { // 爆！
            const x = h.x, z = h.z; h.inv = 0; const drop = h.rainbow > 0 ? 0 : Math.max(3, Math.ceil(h.coins / 3)); sim.ev('pop', { p: h.i, x, z });
            if (sim.hit(h, null, 'boom', { drop, kb: 3, up: 10, stun: 1.5, dx: r() - 0.5, dz: r() - 0.5 })) g.pops[h.i]++;
            for (const q of st.ps) if (q !== h && !q.out && hyp(q.x - x, q.z - z) < 2.4) sim.hit(q, null, 'boom', { drop: 2, dx: q.x - x, dz: q.z - z, kb: 8 }); // 旁邊的人也會被波及
            g.last = h.i; g.on = -1; g.wait = 2.2; g.n++;
          }
        }
        g.ct -= dt; if (g.ct <= 0) { g.ct = (1 / (0.42 * n)) * (0.7 + r() * 0.6) * (st.fin ? 0.6 : 1); const q = sim.randSpot(1); sim.coin(q[0], q[1], { y: 8, vy: -1, life: 10, k: st.fin && r() < 0.15 ? 5 : 1 }); }
      },
      goal(p, b) {
        const g = game.st.g, ps = game.st.ps; if (g.on < 0) return null;
        if (g.on === p.i) { let best = null, bv = -1; for (const q of ps) { if (q === p || q.out || q.rainbow > 0 || (q.i === g.from && g.cd > -0.5)) continue; const d = hyp(q.x - p.x, q.z - p.z) + 1, v = (1 + q.coins * 0.03) / d; if (v > bv) { bv = v; best = q; } } return best ? { x: best.x + best.vx * 0.2, z: best.z + best.vz * 0.2, atk: best.i } : null; }
        const h = ps[g.on], d = hyp(h.x - p.x, h.z - p.z), scared = 3.2 + 3.5 * (g.t / g.fuse) * b.skill; return d < scared ? { flee: [h.x, h.z] } : null;
      },
      hud() { const st = game.st, g = st.g; return { say: g.on < 0 ? (g.n ? '下一顆氣球要來了…' : '氣球會綁在誰身上？') : g.t / g.fuse > 0.75 ? '快爆了！！' : '', tone: g.on >= 0 && g.t / g.fuse > 0.75 ? 'warn' : '', bomb: g.on }; },
      pad(p) { const g = game.st.g; return g.on === p.i ? { tone: 'danger', big: '傳' } : null; },
      score() { return { pops: game.st.g.pops.slice(), pass: game.st.g.pass.slice() }; },
    });
    return game;
  },
  // 畫面：氣球綁在身上、越脹越大，爆炸時噴碎片
  view(V) {
    const bal = new V.PR.Balloon(); V.root.add(bal.g); bal.g.visible = false; let tick = 0;
    return {
      update(st, dt, ph, evs) {
        const g = st.g, t = V.time(); tick = Math.max(0, tick - dt * 5);
        for (const e of evs || []) { if (e.k === 'tock') tick = 1; else if (e.k === 'pop') { V.sparks.pop(e.x, 2.6, e.z, '#ff4d4d'); V.sparks.boom(e.x, 1.2, e.z, 2.4); V.fx.confetti(e.x, 2.4, e.z, 40, 1.5, { up: 3 }); } else if (e.k === 'pass') V.sparks.hit(e.x, 1.6, e.z, '#ffffff'); else if (e.k === 'balloon') { const q = st.ps[e.p]; V.sparks.poof(q.x, 2.6, q.z, '#ffd23f'); V.pop(q.x, 3.2, q.z, '氣球來了！', 'zh'); } }
        st.ps.forEach((p, i) => { const a = V.actor(i); if (a) a.lift = i === g.on && !p.out ? 1.5 + 0.85 * Math.min(1, g.t / g.fuse) : 0; }); // 名牌抬到氣球上面，不要蓋住它的臉
        if (g.on < 0 || st.ps[g.on].out) { bal.g.visible = false; return; } const q = st.ps[g.on]; bal.g.visible = true; bal.g.position.set(q.x, q.y, q.z); bal.update(dt, t, { k: Math.min(1, g.t / g.fuse), tick });
      },
      dispose() { V.root.remove(bal.g); bal.dispose?.(); for (let i = 0; i < 8; i++) { const a = V.actor(i); if (a) a.lift = 0; } },
    };
  },
};
