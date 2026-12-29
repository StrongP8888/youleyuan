// 碰碰擂台：水上的圓形擂台，把別人撞下水。掉下水掉三成金幣，撞人下水的 +4。中央金色圈站著每秒 +1。擂台會越來越小。
import { makeGame } from '../core/game.js';
import { ARENA } from '../core/theme.js';
const hyp = Math.hypot, TAU = Math.PI * 2, ZONE = 1.55;

export default {
  id: 'ring', name: '碰碰擂台', tag: '把別人撞下水', a: 'dash', secs: 65, time: 'afternoon', fin: false,
  how: '把別人撞下水就賺 4 枚。站在中間的金色圈，每秒多 1 枚',
  arena: n => ({ shape: 'round', ...ARENA.round(n), floor: 'wood', edge: 'water' }),
  make(env) {
    const n = env.ps.length, A = ARENA.round(n), mod = this, r = env.rng, STAGE = [[0.38, 0.86], [0.68, 0.72]]; // 幾成時間 → 擂台縮到幾成
    const game = makeGame(env, mod, { shape: 'round', r: A.r, edge: 'fall', a: 'dash', fallLoss: 0.3, hitDrop: 2, kb: 9.5, boxes: 2, boxEvery: 6.5, items: ['jelly', 'popper', 'splash', 'pie', 'hand', 'cloud', 'cookie', 'gum', 'magnet', 'rainbow', 'x2', 'jackpot', 'giant'] }, {
      init: () => ({ r0: A.r, zone: ZONE, acc: env.ps.map(() => 0), stage: 0, warn: 0, rNext: A.r, ko: env.ps.map(() => 0), ct: 1.5 }),
      on: {
        fall(p, by) { if (by && game.st.live) { const g = game.st.g; g.ko[by.i]++; game.sim.give(by, 4, 'ko'); game.sim.ev('ko', { p: by.i, v: p.i, x: by.x, z: by.z }); } },
        botHit: (p, q) => (q.x - p.x) * q.x + (q.z - p.z) * q.z > 0 && hyp(q.x, q.z) > game.st.r * 0.45, // 對方比我靠外面就值得撞
      },
      update(dt, left) {
        const st = game.st, g = st.g, sim = game.sim, u = st.t / st.secs;
        if (g.stage < STAGE.length && u >= STAGE[g.stage][0] && g.warn <= 0) { g.warn = 2.8; g.rNext = g.r0 * STAGE[g.stage][1]; sim.ev('shrink', { r: g.rNext }); } // 先閃 2.8 秒再沉下去
        if (g.warn > 0) { g.warn -= dt; if (g.warn <= 0) { st.r = g.rNext; g.stage++; sim.ev('sink', { r: st.r }); } }
        for (const p of st.ps) { if (p.out || p.stun > 0 || hyp(p.x, p.z) > g.zone) { g.acc[p.i] = Math.min(g.acc[p.i], 0.5); continue; } g.acc[p.i] += dt; if (g.acc[p.i] >= 1) { g.acc[p.i] -= 1; sim.give(p, 1, 'zone'); } }
        g.ct -= dt; if (g.ct <= 0) { g.ct = (1 / (0.28 * n)) * (0.7 + r() * 0.6); const a = r() * TAU, d = Math.sqrt(r()) * (st.r - 0.9); sim.coin(Math.cos(a) * d, Math.sin(a) * d, { y: 8, vy: -1, life: 9, k: u > 0.68 && r() < 0.2 ? 5 : 1 }); }
      },
      goal(p, b) { const st = game.st, g = st.g, d = hyp(p.x, p.z); if (g.warn > 0 && d > g.rNext - 1) return { x: p.x * 0.4, z: p.z * 0.4 }; if (b.mood > 0.45 && d > g.zone * 0.6 && st.ps.filter(q => q !== p && !q.out && hyp(q.x, q.z) < g.zone).length < 2) return { x: (r() - 0.5) * 0.8, z: (r() - 0.5) * 0.8 }; return null; },
      hud() { const st = game.st, g = st.g; return { say: g.warn > 0 ? '擂台要縮小了！往裡面跑' : '', tone: g.warn > 0 ? 'warn' : '' }; },
      score() { return { ko: game.st.g.ko.slice() }; },
    });
    return game;
  },
  // 畫面：中央的金色得分圈、縮小前的警告帶、擂台縮小
  view(V) {
    if (!V.PR.Zone) return null; const zone = new V.PR.Zone(ZONE), band = new V.PR.Band(); V.root.add(zone.g, band.g); let k = 1, hot = 0;
    return {
      update(st, dt) { const g = st.g, t = V.time(), inside = st.ps.some(p => !p.out && Math.hypot(p.x, p.z) < g.zone); hot = V.U.damp(hot, inside ? 1 : 0, 8, dt); zone.update(dt, t, { k: 1, hot }); band.update(dt, t, { r0: st.r, r1: g.rNext, k: g.warn > 0 ? 1 - g.warn / 2.8 : 0 }); k = V.U.damp(k, st.r / g.r0, 5, dt); V.park.arenaScale?.(k); },
      dispose() { V.root.remove(zone.g, band.g); zone.dispose?.(); band.dispose?.(); V.park.arenaScale?.(1); },
    };
  },
};
