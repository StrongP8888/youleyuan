// 皇冠爭奪：場上一頂皇冠，戴著的人一直進帳，但跑得慢、不能衝；被撞到皇冠就飛出去。最後 15 秒變鑽石皇冠，加倍。
import { makeGame, K } from '../core/game.js';
import { ARENA } from '../core/theme.js';
const hyp = Math.hypot;

export default {
  id: 'crown', name: '皇冠爭奪', tag: '戴著就進帳', a: 'dash', secs: 70, time: 'late',
  how: '戴著皇冠的人每秒進帳，但跑不快、不能衝。把他撞倒，皇冠就是你的',
  arena: n => ({ shape: 'rect', ...ARENA.rect(n), floor: 'grass', edge: 'fence' }),
  make(env) {
    const n = env.ps.length, A = ARENA.rect(n), mod = this;
    const drop = (sim, v, dx = 0, dz = 0) => { const g = sim.st.g, d = hyp(dx, dz) || 1, r = sim.rng; g.on = -1; g.x = v.x; g.z = v.z; g.y = 1.4; g.vx = (dx / d) * 5.5 + (r() - 0.5) * 5; g.vz = (dz / d) * 5.5 + (r() - 0.5) * 5; g.vy = 8.5; g.cd[v.i] = sim.st.t + 1.1; g.idle = 0; sim.ev('crownloss', { p: v.i, x: v.x, z: v.z }); };
    const game = makeGame(env, mod, { shape: 'rect', hw: A.hw, hd: A.hd, edge: 'wall', a: 'dash', hitDrop: 0, boxes: n <= 4 ? 2 : 3, boxEvery: 6 }, {
      init: () => ({ on: -1, x: 0, z: 0, y: 6, vx: 0, vz: 0, vy: 0, cd: env.ps.map(() => 0), acc: 0, idle: 0, ct: 1, held: env.ps.map(() => 0) }),
      on: {
        hit(v, by, how) { const sim = game.sim; if (sim.st.g.on === v.i) drop(sim, v, by ? v.x - by.x : 0, by ? v.z - by.z : 0); },
        mod: p => (game.st.g.on === p.i ? 0.86 : 1),
        can: p => game.st.g.on !== p.i, // 戴皇冠的人不能衝
        botHit: (p, q) => game.st.g.on === q.i,
      },
      update(dt, left) {
        const st = game.st, g = st.g, sim = game.sim, r = env.rng;
        if (g.on >= 0) { const h = st.ps[g.on]; if (h.out) drop(sim, h); else { g.x = h.x; g.z = h.z; g.y = 0; g.held[h.i] += dt; g.acc += dt * 0.45 * n * (st.fin ? 2 : 1); while (g.acc >= 1) { g.acc -= 1; sim.give(h, 1, 'crown'); } } }
        else { // 皇冠在地上滾
          g.idle += dt; g.vy -= 22 * dt; g.y += g.vy * dt; if (g.y <= 0) { g.y = 0; if (g.vy < -3) { g.vy *= -0.4; g.vx *= 0.6; g.vz *= 0.6; } else g.vy = 0; } g.x += g.vx * dt; g.z += g.vz * dt; if (g.y <= 0) { const f = Math.exp(-4 * dt); g.vx *= f; g.vz *= f; }
          const mx = A.hw - 0.6, mz = A.hd - 0.6; if (Math.abs(g.x) > mx) { g.x = Math.sign(g.x) * mx; g.vx *= -0.7; } if (Math.abs(g.z) > mz) { g.z = Math.sign(g.z) * mz; g.vz *= -0.7; }
          if (g.y < 0.9) { let p = null, bd = 0.95; for (const q of st.ps) { if (q.out || q.stun > 0 || g.cd[q.i] > st.t) continue; const d = hyp(q.x - g.x, q.z - g.z); if (d < bd) { bd = d; p = q; } } /* 好幾個人同時碰到：離皇冠最近的拿到（以前是編號最小的，前面的座位佔便宜） */ if (p) { g.on = p.i; g.acc = 0; p.dash = 0; p.inv = Math.max(p.inv, 0.9); sim.ev('crown', { p: p.i, x: p.x, z: p.z }); /* 剛搶到有 0.9 秒無敵，來得及跑 */ } }
          if (g.idle > 7 && g.on < 0) { g.idle = 0; g.x = 0; g.z = 0; g.y = 6; g.vx = g.vz = 0; g.vy = 0; sim.ev('poof', { x: 0, z: 0 }); } // 太久沒人撿，回到中間
        }
        g.ct -= dt; if (g.ct <= 0) { g.ct = (1 / (0.12 * n)) * (0.7 + r() * 0.6); const q = sim.randSpot(1); sim.coin(q[0], q[1], { y: 8, vy: -1, life: 9 }); } // 地上也會零星掉金幣，沒搶到皇冠的人有事做
      },
      goal(p, b) { const g = game.st.g, ps = game.st.ps; if (g.on === p.i) { let near = null, nd = 1e9; for (const q of ps) if (q !== p && !q.out) { const d = hyp(q.x - p.x, q.z - p.z); if (d < nd) { nd = d; near = q; } } return near && nd < 6 ? { flee: [near.x, near.z] } : null; } if (g.on < 0) return g.cd[p.i] > game.st.t ? null : { x: g.x + g.vx * 0.3, z: g.z + g.vz * 0.3 }; const h = ps[g.on]; return b.agg + b.mood * 0.6 > 0.55 || hyp(h.x - p.x, h.z - p.z) < 4 ? { x: h.x + h.vx * 0.25, z: h.z + h.vz * 0.25, atk: h.i } : null; },
      hud() { const st = game.st, g = st.g; return { say: st.fin ? '鑽石皇冠！進帳加倍' : g.on < 0 ? '皇冠掉了，快搶！' : '', tone: st.fin ? 'gold' : '', crown: g.on }; },
      pad(p) { const g = game.st.g; return g.on === p.i ? { tone: 'gold', big: '逃', a: '' } : null; },
      score() { return { held: game.st.g.held.slice() }; },
    });
    return game;
  },
  // 畫面：皇冠戴在頭上，或掉在地上滾
  view(V) {
    const crown = new V.PR.Crown(), top = new V.T.Vector3(); V.root.add(crown.g);
    return {
      update(st, dt, ph, evs) {
        const g = st.g, t = V.time(), h = g.on >= 0 ? V.actor(g.on) : null;
        if (h && h.on) { h.pet.anchor('crown', top); crown.g.position.copy(top); crown.g.rotation.y = st.ps[g.on].yaw; crown.update(dt, t, { loose: false, gem: st.fin }); } else { crown.g.position.set(g.x, Math.max(0, g.y), g.z); crown.update(dt, t, { loose: g.y < 0.6, gem: st.fin }); }
        for (const e of evs || []) { if (e.k === 'crown') { V.sparks.coin(e.x, 2, e.z, 5); V.pop(e.x, 2.4, e.z, '皇冠！', 'zh'); } else if (e.k === 'crownloss') V.sparks.hit(e.x, 1.6, e.z, '#ffd23f'); }
      },
      dispose() { V.root.remove(crown.g); crown.dispose?.(); },
    };
  },
};
