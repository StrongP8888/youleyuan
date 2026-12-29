// 金幣雨：廣場上金幣照圖形一波一波從天上掉下來，搶最多的贏。最後 15 秒黃金時間。
import { makeGame } from '../core/game.js';
import { ARENA } from '../core/theme.js';
const TAU = Math.PI * 2;

// 一波金幣的圖形：回傳 [[x, z, 延遲秒數], …]，座標是 -1～1 的比例（之後乘上場地大小）
const SHAPES = {
  scatter: (r, n) => Array.from({ length: n }, () => [r() * 2 - 1, r() * 2 - 1, r() * 0.9]),
  line: (r, n) => { const a = r() * Math.PI, c = Math.cos(a), s = Math.sin(a), ox = (r() - 0.5) * 0.5, oz = (r() - 0.5) * 0.5; return Array.from({ length: n }, (_, i) => { const t = (i / (n - 1)) * 2 - 1; return [ox + c * t * 0.95, oz + s * t * 0.95, i * 0.05]; }); },
  ring: (r, n) => { const R = 0.45 + r() * 0.35, ox = (r() - 0.5) * 0.6, oz = (r() - 0.5) * 0.3; return Array.from({ length: n }, (_, i) => [ox + Math.cos((i / n) * TAU) * R * 0.6, oz + Math.sin((i / n) * TAU) * R, i * 0.04]); },
  cross: (r, n) => Array.from({ length: n }, (_, i) => { const t = (Math.floor(i / 2) / Math.max(1, Math.floor(n / 2) - 1)) * 2 - 1; return i % 2 ? [t * 0.8, t * 0.85, i * 0.04] : [t * 0.8, -t * 0.85, i * 0.04]; }),
  spiral: (r, n) => { const k = r() < 0.5 ? 1 : -1; return Array.from({ length: n }, (_, i) => { const t = i / n, a = t * TAU * 1.6 * k; return [Math.cos(a) * (0.15 + t * 0.6) * 0.75, Math.sin(a) * (0.15 + t * 0.75), i * 0.06]; }); },
  paw: (r, n) => { const ox = (r() - 0.5) * 1.0, oz = (r() - 0.5) * 0.3, P = [], pad = Math.max(5, Math.round(n * 0.45)), toe = Math.max(2, Math.floor((n - pad) / 4)); for (let i = 0; i < pad; i++) P.push([ox + Math.cos((i / pad) * TAU) * 0.17, oz + 0.22 + Math.sin((i / pad) * TAU) * 0.3, i * 0.03]); for (let t = 0; t < 4; t++) { const cx = ox + (t - 1.5) * 0.17, cz = oz - 0.42 + Math.abs(t - 1.5) * 0.16; for (let i = 0; i < toe; i++) P.push([cx + Math.cos((i / toe) * TAU) * 0.05, cz + Math.sin((i / toe) * TAU) * 0.12, 0.25 + t * 0.08]); } return P; }, // 爪印
};
const ORDER = ['scatter', 'ring', 'line', 'scatter', 'paw', 'cross', 'spiral', 'scatter', 'line', 'ring'];

export default {
  id: 'rain', name: '金幣雨', tag: '搶最多金幣', a: 'dash', secs: 60, time: 'afternoon',
  how: '金幣從天上掉下來，能撿多少算多少。撞人可以把他的金幣撞出來',
  arena: n => ({ shape: 'rect', ...ARENA.rect(n), floor: 'plaza', edge: 'fence' }),
  make(env) {
    const n = env.ps.length, A = ARENA.rect(n), mod = this;
    const game = makeGame(env, mod, { shape: 'rect', hw: A.hw, hd: A.hd, edge: 'wall', a: 'dash', boxes: n <= 4 ? 2 : 3, boxEvery: 4.5 }, {
      init: () => ({ wave: 0, wt: 0.6, q: [], big: [20, 40], say: '', sayT: 0 }),
      update(dt, left) {
        const st = game.st, g = st.g, sim = game.sim, r = env.rng, gold = st.fin; g.wt -= dt; g.sayT -= dt;
        if (g.wt <= 0) { // 下一波
          const cps = (0.3 + 0.5 * n) * (gold ? 1.9 : 1), W = gold ? 2.4 : 3.2, N = Math.max(4, Math.round(cps * W)), name = gold && g.wave % 2 ? 'scatter' : ORDER[g.wave % ORDER.length]; g.wave++; g.wt = W;
          for (const [x, z, d] of SHAPES[name](r, N)) g.q.push({ x: Math.max(-1, Math.min(1, x)) * (A.hw - 0.8), z: Math.max(-1, Math.min(1, z)) * (A.hd - 0.8), d, k: gold && r() < 0.12 ? 5 : 1 });
        }
        for (let i = g.q.length - 1; i >= 0; i--) { const c = g.q[i]; c.d -= dt; if (c.d <= 0) { sim.coin(c.x, c.z, { y: 9 + r() * 1.5, vy: -1, k: c.k, life: 10 }); g.q.splice(i, 1); } }
        if (g.big.length && st.t >= g.big[0]) { g.big.shift(); for (let i = 0; i < 3; i++) { const q = sim.randSpot(1.5); sim.coin(q[0], q[1], { y: 10 + i, vy: -1, k: 5, life: 11 }); } g.say = '大金幣來了！'; g.sayT = 2.5; sim.ev('big', {}); }
      },
      hud() { const st = game.st, g = st.g; return st.fin ? { say: '黃金時間！金幣加倍', tone: 'gold' } : g.sayT > 0 ? { say: g.say, tone: 'gold' } : { say: '' }; },
    });
    return game;
  },
};
