// 彩繪地板：走過的地磚變成你的顏色。每 12 秒結算一次，你的地磚每 3 塊換 1 枚金幣；時間到的最後一次結算加倍。
import { makeGame } from '../core/game.js';
import { ARENA } from '../core/theme.js';
const hyp = Math.hypot, PAY = 12;

export default {
  id: 'paint', name: '彩繪地板', tag: '把地板塗成你的顏色', a: 'dash', secs: 60, time: 'morning', fin: false,
  how: '走過的地磚會變成你的顏色。定時結算：地磚越多，金幣越多',
  arena: n => ({ shape: 'rect', ...ARENA.rect(n), floor: 'plain', edge: 'fence' }),
  grid: n => (n <= 4 ? { cols: 10, rows: 6 } : { cols: 12, rows: 7 }),
  make(env) {
    const n = env.ps.length, A = ARENA.rect(n), mod = this, { cols, rows } = mod.grid(n), tw = (A.hw * 2) / cols, td = (A.hd * 2) / rows, DIV = n <= 4 ? 3 : 2; // 幾塊地磚換 1 枚（人多每人的地磚少，換得比較划算）
    const idx = (x, z) => { const c = Math.floor((x + A.hw) / tw), r = Math.floor((z + A.hd) / td); return c < 0 || r < 0 || c >= cols || r >= rows ? -1 : r * cols + c; };
    const set = (i, who) => { const g = game.st.g, was = g.tiles[i]; if (i < 0 || was === who) return false; if (was >= 0) g.n[was]--; g.tiles[i] = who; g.n[who]++; g.at[i] = game.st.t; return true; };
    const splat = (x, z, R, who) => { let k = 0; for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const cx = -A.hw + (c + 0.5) * tw, cz = -A.hd + (r + 0.5) * td; if (hyp(cx - x, cz - z) <= R && set(r * cols + c, who)) k++; } if (k) game.sim.ev('splat', { p: who, x, z, r: R, n: k }); };
    const pay = mul => { const st = game.st, g = st.g, give = st.ps.map(p => Math.floor(g.n[p.i] / DIV) * mul); st.ps.forEach((p, i) => { if (give[i] > 0) { p.coins += give[i]; p.got += give[i]; } }); g.pays++; g.last = give; game.sim.ev('pay', { give, mul, tiles: g.n.slice() }); };
    const game = makeGame(env, mod, { shape: 'rect', hw: A.hw, hd: A.hd, edge: 'wall', a: 'dash', boxes: n <= 4 ? 2 : 3, boxEvery: 5.5, hitDrop: 2 }, {
      init: () => ({ cols, rows, tw, td, tiles: new Array(cols * rows).fill(-1), at: new Array(cols * rows).fill(-9), n: env.ps.map(() => 0), next: PAY, pays: 0, last: null, ct: 2 }),
      on: { hit(v, by, how) { if (by && game.st.live) splat(v.x, v.z, 1.9, by.i); } }, // 撞倒別人：他周圍的地磚變成你的
      update(dt, left) {
        const st = game.st, g = st.g, sim = game.sim, r = env.rng;
        for (const p of st.ps) { if (p.out || p.stun > 0 || p.y > 0.4) continue; if (p.rainbow > 0) splat(p.x, p.z, 1.5, p.i); else { const i = idx(p.x, p.z); if (set(i, p.i)) sim.ev('paint', { p: p.i, i, n: g.n[p.i] }); } }
        for (const e of st.ev) if (e.k === 'boom' && e.by >= 0) splat(e.x, e.z, e.r + 0.3, e.by); // 彩紙炸彈：炸到的範圍全部變成你的
        g.next = PAY * (g.pays + 1) - st.t; if (g.next <= 0 && left > 3) pay(1);
        g.ct -= dt; if (g.ct <= 0) { g.ct = (1 / (0.09 * n)) * (0.7 + r() * 0.6); const q = sim.randSpot(1); sim.coin(q[0], q[1], { y: 8, vy: -1, life: 9 }); }
      },
      end() { pay(2); },
      goal(p, b) { // 電腦：找最近一塊不是自己的地磚（別人的比空的更想塗）
        const g = game.st.g; let best = null, bv = 0; for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const o = g.tiles[r * cols + c]; if (o === p.i) continue; const cx = -A.hw + (c + 0.5) * tw, cz = -A.hd + (r + 0.5) * td, d = hyp(cx - p.x, cz - p.z) + 0.8, v = (o >= 0 ? 1.25 : 1) / (d * d) * (0.8 + 0.4 * ((r * 7 + c * 3 + p.i) % 5) / 5); if (v > bv) { bv = v; best = { x: cx, z: cz }; } }
        if (!p.item && !p.roll) for (const x of game.st.boxes) { const d = hyp(x.x - p.x, x.z - p.z) + 0.8; if (2.2 / (d * d) > bv) { bv = 2.2 / (d * d); best = { x: x.x, z: x.z }; } }
        return best;
      },
      hud() { const st = game.st, g = st.g, left = st.secs - st.t, fin = left <= PAY; return { say: fin ? '最後結算加倍！' : `${Math.max(1, Math.ceil(g.next))} 秒後結算`, tone: fin ? 'gold' : g.next < 3 ? 'warn' : '', extra: g.n.map(v => v + ' 塊') }; },
      pad(p) { const g = game.st.g; return { note: `${g.n[p.i]} 塊` }; },
      score() { return { tiles: game.st.g.n.slice() }; },
    });
    return game;
  },
  // 畫面：會變色的地磚
  view(V, game) {
    if (!V.PR.Tiles) return null; const g0 = game.st.g, A = V.A, tiles = new V.PR.Tiles(V.root, { cols: g0.cols, rows: g0.rows, tw: g0.tw, td: g0.td, hw: A.hw, hd: A.hd }), own = new Array(g0.cols * g0.rows).fill(-1);
    return {
      update(st, dt, ph, evs) { const g = st.g, t = V.time(); for (let i = 0; i < own.length; i++) if (g.tiles[i] !== own[i]) { own[i] = g.tiles[i]; tiles.set(i, own[i] >= 0 ? V.colorOf(own[i]) : null, t); } for (const e of evs || []) if (e.k === 'pay') { tiles.flash(t); st.ps.forEach((p, i) => { if (e.give[i] > 0) V.pop(p.x, 2.2, p.z, '+' + e.give[i], 'big'); }); } tiles.update(dt, t); },
      dispose() { tiles.dispose?.(); },
    };
  },
};
