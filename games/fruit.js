// 水果地板：水池上漂著 6 × 4 塊浮板，每塊是一種水果。看板喊哪個水果，就要在倒數結束前站到那種浮板上，其他的沉進水裡。
// 站對的人加金幣（越後面越多）；掉下水掉一成金幣、過一下從天上掉回來。每一輪換一批水果、越來越快；最後 15 秒是蓋牌回合，喊之前圖案全部蓋起來，要靠記憶。
import { makeGame } from '../core/game.js';
import { FRUITS } from '../core/theme.js';

const COLS = 6, ROWS = 4, NT = COLS * ROWS, DROP = 2.0, RISE = 0.9, SINK = 0.24, hyp = Math.hypot; // SINK：板子開始沉之後多久，上面的人才掉下去（先跟著沉一下）
const SIZE = n => (n <= 4 ? { tw: 2.7, td: 2.3 } : { tw: 3.1, td: 2.6 });

export default {
  id: 'fruit', name: '水果地板', tag: '站對水果才不會掉下去', a: 'dash', secs: 65, time: 'noon',
  how: '看板喊哪個水果，就趕快站到那種地板上，其他的會沉下去。越後面越快，最後還會蓋牌考記憶',
  size: SIZE, sayAt: 'left', clockAt: 'right',
  arena: n => { const { tw, td } = SIZE(n), hw = (COLS * tw) / 2, hd = (ROWS * td) / 2; return { shape: 'rect', hw, hd, floor: 'none', edge: 'water', pool: { x: hw + 2.2, z0: -(hd + 5.2), z1: hd + 2.6 } }; },
  lineup: { shape: 'rect', hw: 8, hd: 4.8, floor: 'wood', edge: 'fence' },
  make(env) {
    const n = env.ps.length, mod = this, r = env.rng, { tw, td } = SIZE(n), hw = (COLS * tw) / 2, hd = (ROWS * td) / 2;
    const tx = i => ((i % COLS) - (COLS - 1) / 2) * tw, tz = i => (Math.floor(i / COLS) - (ROWS - 1) / 2) * td, tile = (x, z) => { const c = Math.floor((x + hw) / tw), q = Math.floor((z + hd) / td); return c < 0 || q < 0 || c >= COLS || q >= ROWS ? -1 : q * COLS + c; };
    const mix = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    let g, sim, st;
    const roamT = k => Math.max(1.9, (k ? 3.3 : 4.2) - 0.22 * k) + (g.hide ? 0.7 : 0), callT = k => Math.max(1.75, 3.3 - 0.2 * k) + (g.hide ? 0.5 : 0);
    const safeN = k => (g.hide ? 3 : k < 2 ? 4 : k < 5 || n > 6 ? 3 : k < 7 || n > 4 ? 2 : 1); // 這一輪對的浮板有幾塊：越後面越少（蓋牌回合留 3 塊；7 人以上最少留 3 塊，不然站不下）
    // 換一批水果：先決定等一下要喊哪一種、它有幾塊；另外一兩種也給差不多的數量，免得「最少的那種就是答案」
    const deal = () => {
      const F = FRUITS.length, ord = mix(FRUITS.map((_, i) => i)), s = safeN(g.round), cnt = new Array(F).fill(0), dec = s < 4 ? 1 + (r() < 0.5 ? 1 : 0) : 0; let left = NT - s; cnt[ord[0]] = s;
      for (let k = 1; k <= dec; k++) { cnt[ord[k]] = s + (r() < 0.5 ? 0 : 1); left -= cnt[ord[k]]; } const rest = ord.slice(1 + dec); rest.forEach((f, k) => { const v = Math.floor(left / (rest.length - k)); cnt[f] = v; left -= v; });
      const bag = []; cnt.forEach((v, f) => { for (let k = 0; k < v; k++) bag.push(f); }); g.tiles = mix(bag); g.next = ord[0];
    };
    const sprinkle = k => { for (let i = 0; i < k; i++) { const t = Math.floor(r() * NT); if (g.down[t]) continue; sim.coin(tx(t) + (r() - 0.5) * tw * 0.7, tz(t) + (r() - 0.5) * td * 0.7, { y: 7 + r() * 2, vy: -1, life: 10, k: st.fin && r() < 0.15 ? 5 : 1 }); } };
    const go = (ph, t) => { g.ph = ph; g.pt = g.pT = t; };
    const game = makeGame(env, mod, { shape: 'rect', hw, hd, edge: 'fall', a: 'dash', fallLoss: 0.1, hitDrop: 2, kb: 8, boxes: n <= 4 ? 1 : 2, boxEvery: 7, items: ['yarn', 'splash', 'pie', 'popper', 'hand', 'jelly', 'cookie', 'gum', 'magnet', 'x2', 'jackpot'] }, {
      init(s) { sim = s; st = s.st; g = { tw, td, cols: COLS, rows: ROWS, tiles: [], down: new Array(NT).fill(0), dt: new Array(NT).fill(9), ph: 'roam', pt: 9, pT: 9, round: 0, call: -1, next: 0, hide: false, paid: true, quake: false, water: true, safe: st.ps.map(() => 0), ko: st.ps.map(() => 0), ct: 1 }; deal(); return g; },
      start() { g.round = 0; g.hide = false; g.call = -1; g.down.fill(0); deal(); go('roam', roamT(0)); sprinkle(n + 3); },
      on: {
        fall(p, by) { if (by && st.live) { g.ko[by.i]++; sim.give(by, 2, 'ko'); sim.ev('ko', { p: by.i, v: p.i, x: by.x, z: by.z, n: 2 }); } },
        spawn(p) { let best = -1, bs = -1e9; for (let i = 0; i < NT; i++) { if (g.down[i]) continue; let s = r() * 2; for (const q of st.ps) if (q !== p && !q.out) s += Math.min(3, hyp(q.x - tx(i), q.z - tz(i))) * 0.5; if (s > bs) { bs = s; best = i; } } return best < 0 ? [0, 0] : [tx(best) + (r() - 0.5) * tw * 0.4, tz(best) + (r() - 0.5) * td * 0.4]; }, /* 掉回來：挑一塊浮著、人少的板子 */
        botTick(p, b) { if (g.ph === 'call' || g.ph === 'drop') b.aT = Math.max(b.aT, 0.5); }, /* 找板子的時候不要亂衝 */
      },
      update(dt, left) {
        if (!st.live) return; g.pt -= dt; for (let i = 0; i < NT; i++) g.dt[i] += dt;
        if (g.ph === 'roam' && g.pt <= 0) { g.call = g.next; g.quake = false; go('call', callT(g.round)); sim.ev('call', { f: g.call, hide: g.hide ? 1 : 0 }); }
        else if (g.ph === 'call' && g.pt <= 0.8 && !g.quake) { g.quake = true; sim.ev('quake', {}); } /* 要沉下去之前先抖 0.8 秒 */
        else if (g.ph === 'call' && g.pt <= 0) { // 喊的以外都沉下去
          for (let i = 0; i < NT; i++) if (g.tiles[i] !== g.call) { g.down[i] = 1; g.dt[i] = 0; } go('drop', DROP); g.paid = false; sim.ev('tsink', {});
          st.coins = st.coins.filter(c => { const t = tile(c.x, c.z); return t < 0 || !g.down[t]; }); st.boxes = st.boxes.filter(b => { const t = tile(b.x, b.z); return t >= 0 && !g.down[t]; }); st.things = st.things.filter(t => { if (t.k !== 'jelly') return true; const k = tile(t.x, t.z); return k >= 0 && !g.down[k]; });
        } else if (g.ph === 'drop') {
          if (!g.paid && g.pT - g.pt >= 0.7) { g.paid = true; const v = g.hide ? 5 : 2 + Math.min(2, Math.floor(g.round / 3)); let k = 0; for (const p of st.ps) { const t = tile(p.x, p.z); if (p.out || t < 0 || g.down[t]) continue; g.safe[p.i]++; sim.give(p, v, 'safe'); sim.ev('safe', { p: p.i, x: p.x, z: p.z, n: v, i: k++ }); } } /* 板子沉下去 0.7 秒後還站著的人：過關 */
          if (g.pt <= 0) { g.down.fill(0); for (let i = 0; i < NT; i++) g.dt[i] = 0; g.round++; g.hide = left < 16; g.call = -1; deal(); go('rise', RISE); sim.ev('trise', {}); }
        } else if (g.ph === 'rise' && g.pt <= 0) { go('roam', roamT(g.round)); sprinkle(n + 2); if (g.hide) sim.ev('memo', {}); }
        // 站在沉下去的板子上：跟著沉一下，然後掉進水裡
        for (const p of st.ps) { if (p.out || p.air) continue; const t = tile(p.x, p.z); if (t >= 0 && g.down[t] && g.dt[t] > SINK) sim.fall(p); }
        if (g.ph === 'call' || g.ph === 'drop') st.boxT = Math.max(st.boxT, 0.6); else { g.ct -= dt; if (g.ct <= 0) { g.ct = (1 / (0.2 * n + 0.2)) * (0.7 + r() * 0.6); sprinkle(1); } }
      },
      goal(p, b) { // 電腦：喊了之後反應一下，跑去最近的那種板子（蓋牌回合有時候會記錯）
        if (g.ph !== 'call' && g.ph !== 'drop') return null;
        if (b.fr !== g.round) { b.fr = g.round; b.react = 0.2 + (1 - b.skill) * r() * 1.1; b.fruit = g.hide && r() < (1 - b.skill) * 0.6 + 0.06 ? Math.floor(r() * FRUITS.length) : g.call; b.tile = -1; b.ox = (r() - 0.5) * 0.6; b.oz = (r() - 0.5) * 0.6; }
        if (g.ph === 'call' && g.pT - g.pt < b.react) return null;
        if (b.tile < 0 || (g.ph === 'drop' && g.down[b.tile])) { let bd = 1e9; b.tile = -1; for (let i = 0; i < NT; i++) { if (g.tiles[i] !== (g.ph === 'drop' ? g.call : b.fruit) || g.down[i]) continue; const d = hyp(tx(i) - p.x, tz(i) - p.z) * (0.85 + r() * 0.3); if (d < bd) { bd = d; b.tile = i; } } }
        return b.tile < 0 ? null : { x: tx(b.tile) + b.ox * tw, z: tz(b.tile) + b.oz * td };
      },
      hud() {
        const f = g.call >= 0 ? FRUITS[g.call] : null, extra = g.safe.map(v => `過 ${v} 關`);
        if (g.ph === 'call' && f) return { say: `站到「${f.name}」！`, pic: f.id, tone: 'warn', extra };
        if (g.ph === 'drop' && f) return { say: `「${f.name}」以外都沉下去了`, pic: f.id, tone: '', extra };
        if (g.hide) return { say: '記住位置！等一下會蓋牌', tone: 'gold', extra };
        return { say: st.t < 3 ? '等看板喊水果' : '', tone: '', extra };
      },
      pad(p) { const f = g.call >= 0 ? FRUITS[g.call] : null; if ((g.ph === 'call' || g.ph === 'drop') && f) return { pic: f.id, note: g.ph === 'call' ? `快站到「${f.name}」上！` : `「${f.name}」以外都沉了` }; return { note: g.hide ? '記住水果的位置！' : `過 ${g.safe[p.i]} 關` }; },
      score() { return { safe: g.safe.slice(), ko: g.ko.slice() }; },
    });
    return game;
  },
  // 選單上的樣子：一片擺好水果的浮板和看板
  preview(V) {
    const FK = V.FK; if (!FK?.Deck) return null; const { tw, td } = SIZE(4), deck = new FK.Deck({ cols: COLS, rows: ROWS, tw, td }), sign = new FK.Sign(), down = new Array(NT).fill(0), warn = new Array(NT).fill(0);
    for (let i = 0; i < NT; i++) deck.set(i, FRUITS[(i * 5 + Math.floor(i / COLS) * 2) % FRUITS.length].id); sign.g.position.set(0, 0, -((ROWS * td) / 2 + 2.4)); V.root.add(deck.g, sign.g);
    return { update(dt, t) { deck.update(dt, t, { down, warn, hide: 0, fin: false }); sign.update(dt, t, { fruit: null, spin: 1, left: 0, hide: false, fin: false }); }, dispose() { V.root.remove(deck.g, sign.g); deck.dispose?.(); sign.dispose?.(); } };
  },
  // 畫面：浮板、報水果的看板；站在沉下去的板子上的毛孩跟著往下掉
  view(V, game) {
    const FK = V.FK; if (!FK?.Deck) return null; const g0 = game.st.g, U = V.U, { tw, td } = g0, hw = (COLS * tw) / 2, hd = (ROWS * td) / 2, deck = new FK.Deck({ cols: COLS, rows: ROWS, tw, td }), sign = new FK.Sign(); sign.g.position.set(0, 0, -(hd + 2.4)); V.root.add(deck.g, sign.g);
    const down = new Array(NT).fill(0), warn = new Array(NT).fill(0), keep = new Array(NT).fill(0), cur = new Array(NT).fill(-1), tile = (x, z) => { const c = Math.floor((x + hw) / tw), q = Math.floor((z + hd) / td); return c < 0 || q < 0 || c >= COLS || q >= ROWS ? -1 : q * COLS + c; }; let hide = 0;
    return {
      update(st, dt, ph, evs) {
        const g = st.g, t = V.time(), on = g.ph === 'call' || g.ph === 'drop', soon = g.ph === 'call' && g.pt < 0.8 ? 1 - g.pt / 0.8 : 0;
        for (let i = 0; i < NT; i++) { if (g.tiles[i] !== cur[i]) { cur[i] = g.tiles[i]; deck.set(i, FRUITS[cur[i]].id); } down[i] = g.down[i] ? Math.min(1, down[i] + dt / 0.6) : Math.max(0, down[i] - dt / 0.7); warn[i] = soon && (g.hide || g.tiles[i] !== g.call) ? soon : 0; keep[i] = U.damp(keep[i], g.ph === 'drop' && !g.down[i] ? 1 : 0, 10, dt); } /* 蓋牌回合每一塊都抖，不然就洩題了。keep：別的板子沉下去之後，留下來的那幾塊亮起來 */
        const hT = g.hide && g.ph === 'call' ? 1 : 0; /* 蓋牌只蓋到沉下去的那一刻：沉的同時翻回來，站對的人看得到答案 */ hide = hT > hide ? Math.min(1, hide + dt / 0.6) : Math.max(0, hide - dt / 0.5);
        deck.update(dt, t, { down, warn, keep, hide, fin: st.fin }); sign.update(dt, t, { fruit: on && g.call >= 0 ? FRUITS[g.call].id : null, spin: on ? 0 : 1, left: g.ph === 'call' ? Math.max(0, g.pt / g.pT) : 0, hide: g.hide, fin: st.fin });
        st.ps.forEach((p, i) => { const a = V.actor(i); if (!a) return; const k = p.out || p.air ? -1 : tile(p.x, p.z), d = k >= 0 ? down[k] : 0, up = k >= 0 ? keep[k] * 0.08 : 0; a.ext = d > 0.01 ? { y: -1.9 * Math.pow(d, 1.6) } : up > 0.004 ? { y: up } : null; }); /* 板子沉，毛孩跟著沉；留下來的板子會浮高一點點，毛孩也跟著 */
        for (const e of evs || []) if (e.k === 'safe') V.pop(e.x, 2.3, e.z, '+' + e.n, 'big');
      },
      dispose() { V.root.remove(deck.g, sign.g); deck.dispose?.(); sign.dispose?.(); for (let i = 0; i < game.st.ps.length; i++) { const a = V.actor(i); if (a) a.ext = null; } },
    };
  },
};
