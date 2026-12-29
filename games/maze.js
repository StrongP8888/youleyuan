// 水球迷宮：格子迷宮裡放水球。水球幾秒後往四個方向噴出十字水柱——炸開禮物箱（掉金幣和強化）、引爆別的水球、把噴到的毛孩關進泡泡。
// 被關住的人掉 3 枚金幣（放水球的人另外 +2）；別人碰到泡泡就戳破它，再搶走 3 枚。箱子炸掉之後會有新的空投下來，最後 15 秒空投的是金色箱。
// 毛孩在這裡互相穿得過去、不能衝撞；A 鍵是放水球。
import { makeGame } from '../core/game.js';
import { MAZE_UPS } from '../core/theme.js';

const CELL = 1.3, FUSE = 2.4, BLAST = 0.45, TRAP = 2.6, CHAIN = 0.07, V0 = 4.3, VS = 0.45, CAP0 = 2, POW0 = 2, CAP1 = 5, POW1 = 6, SK1 = 3;
const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // 北（−z）、東、南、西
const P_UP = 0.24, P_COIN = 0.62; // 禮物箱開出強化、金幣的機率（剩下是空的）
const hyp = Math.hypot, lim = (v, m) => Math.max(-m, Math.min(m, v));
const GRID = n => (n <= 2 ? { cols: 11, rows: 7 } : n <= 4 ? { cols: 13, rows: 7 } : { cols: 15, rows: 9 }); // 人少用小一點的迷宮，才碰得到面
// 出生點：盡量讓每個人分到差不多大的地盤（四個角、上下中間、左右中間、正中央），哪個座位站哪一個每場抽籤
const SPAWN = (cols, rows, n) => { const C = cols - 1, R = rows - 1, TL = [0, 0], BR = [C, R], TR = [C, 0], BL = [0, R], T = [C / 2, 0], B = [C / 2, R], L = [0, R / 2], Rt = [C, R / 2], M = [C / 2, R / 2]; return n <= 2 ? [TL, BR] : n === 3 ? [TL, TR, B] : n === 4 ? [TL, BR, TR, BL] : n === 5 ? [TL, BR, TR, BL, M] : n === 6 ? [TL, BR, TR, BL, T, B] : n === 7 ? [TL, BR, TR, BL, T, B, M] : [TL, BR, TR, BL, T, B, L, Rt]; };

export default {
  id: 'maze', name: '水球迷宮', tag: '放水球炸箱子', a: 'none', secs: 70, time: 'afternoon', music: 'arcade',
  how: '按 A 在腳下放水球，過一下往四個方向噴水柱。炸開禮物箱撿金幣和強化，被噴到會關進泡泡',
  keys: ['水球', '在腳下放一顆水球'], stick: '走迷宮', noB: true, sayAt: 'left', legend: [['plus', '多放一顆'], ['long', '水柱加長'], ['skate', '跑更快'], ['bubble', '被關住：連按 A 掙脫']],
  grid: GRID, cell: CELL,
  arena: n => { const { cols, rows } = GRID(n); return { shape: 'rect', hw: (cols * CELL) / 2, hd: (rows * CELL) / 2, floor: 'none', edge: 'fence' }; },
  lineup: { shape: 'rect', hw: 8, hd: 4.8, floor: 'candy', edge: 'fence' },
  cam: n => { const { cols, rows } = GRID(n), k = Math.max((cols * CELL) / 16.9, (rows * CELL) / 9.8); return { p: [0, 19.6 * k, 14.9 * k], l: [0, 0, 0.35 * k], f: 32, focus: 24.5 * k, range: 12 * k, dof: 0.6 }; }, // 比一般設施陡（俯角約 53 度）：格子才看得清楚，柱子不會擋到後面那一格
  make(env) {
    const n = env.ps.length, mod = this, r = env.rng, { cols, rows } = GRID(n), W = cols * CELL, H = rows * CELL, N = cols * rows;
    const cx = c => (c - (cols - 1) / 2) * CELL, cz = q => (q - (rows - 1) / 2) * CELL, col = x => Math.floor((x + W / 2) / CELL), row = z => Math.floor((z + H / 2) / CELL);
    const id = (c, q) => q * cols + c, inb = (c, q) => c >= 0 && q >= 0 && c < cols && q < rows, X = i => cx(i % cols), Z = i => cz(Math.floor(i / cols));
    let g, sim, st;
    const ballAt = i => g.bl.find(b => b.i === i && !b.dead);
    // 這一格對這隻毛孩來說能不能走（水球：放下去的那一刻站在上面的人可以走出去）
    const blocked = (p, c, q) => { if (!inb(c, q)) return true; const i = id(c, q); if (g.map[i]) return true; if (g.bm[i]) { const b = ballAt(i); return !(b && b.pass.includes(p.i)); } return false; };
    const speed = p => (V0 + VS * p.sk) * sim.vmul(p);

    // ───────── 走路：只走四個方向，自動對齊走道、轉角會幫忙滑過去 ─────────
    const steer = (p, ix, iz, v, dt) => {
      const ax = Math.abs(ix), az = Math.abs(iz), m = hyp(ix, iz); if (m < 0.2) { p.vx = p.vz = 0; return; }
      if (p.ax == null || (p.ax ? ax > az * 1.3 : az > ax * 1.3)) p.ax = az > ax ? 1 : 0; /* 1＝沿著 z 走。搖桿要明顯偏過去才換方向，免得在兩個方向之間抖 */
      const s = p.ax ? Math.sign(iz) : Math.sign(ix), c = col(p.x), q = row(p.z), along = p.ax ? p.z - cz(q) : p.x - cx(c), off = p.ax ? p.x - cx(c) : p.z - cz(q), sp = v * Math.min(1, m / 0.55), dc = p.ax ? 0 : s, dq = p.ax ? s : 0;
      let va = sp * s, vo = lim(-off / dt, sp);
      if (!blocked(p, c + dc, q + dq)) { const k = Math.abs(off); if (k > 0.2) va *= Math.max(0.15, 1 - (k - 0.2) / 0.3); } /* 前面是空的：還沒對齊走道就先慢一點，不要切過柱子的角 */
      else {
        const room = -along * s; va = room > 0 ? Math.min(sp, room / dt) * s : 0; /* 前面擋住：最多走到這一格的中心 */
        if (Math.abs(off) > 0.1 * CELL) { const sd = Math.sign(off), pc = p.ax ? sd : 0, pq = p.ax ? 0 : sd; if (!blocked(p, c + pc, q + pq) && !blocked(p, c + pc + dc, q + pq + dq)) { vo = sp * sd; va = 0; } } /* 轉角輔助：差一點就到旁邊那條走道，幫他滑過去 */
      }
      if (p.ax) { p.vz = va; p.vx = vo; } else { p.vx = va; p.vz = vo; }
    };

    // ───────── 箱子、強化、金幣 ─────────
    const loot = (i, gold) => {
      const x = X(i), z = Z(i), coin = (k = 1) => sim.coin(x + (r() - 0.5) * 0.5, z + (r() - 0.5) * 0.5, { y: 0.5, vy: 4 + r() * 1.5, life: 18, k });
      if (gold) { coin(); coin(); if (r() < 0.5) coin(); return; }
      const u = r();
      if (u < P_UP) { const tot = MAZE_UPS.reduce((a, b) => a + b.w, 0); let v = r() * tot, kind = MAZE_UPS[0].id; for (const it of MAZE_UPS) { v -= it.w; if (v <= 0) { kind = it.id; break; } } g.ups.push({ id: st.n++, i, x, z, kind, t: 0 }); if (g.ups.length > 22) g.ups.shift(); }
      else if (u < P_UP + P_COIN) { const w = r(); if (w < 0.05) coin(5); else { coin(); if (w > 0.32) coin(); if (w > 0.8) coin(); } }
    };
    const crack = (i, by) => { const gold = g.map[i] === 3; g.map[i] = 0; const k = g.crates.findIndex(c => c.i === i); if (k >= 0) g.crates.splice(k, 1); if (by >= 0) g.broke[by]++; sim.ev('crate', { x: X(i), z: Z(i), gold: gold ? 1 : 0, p: by }); loot(i, gold); };
    const take = (p, kind) => { let full = false; if (kind === 'plus') { if (p.cap < CAP1) p.cap++; else full = true; } else if (kind === 'long') { if (p.pow < POW1) p.pow++; else full = true; } else if (p.sk < SK1) p.sk++; else full = true; if (full && st.live) sim.give(p, 2, 'power'); p.ups++; return full; }; /* 已經滿了就換成 2 枚金幣 */

    // ───────── 水球爆開 ─────────
    const heat = (i, own) => { g.hot[i] = BLAST; g.hotBy[i] = own; };
    const explode = b => {
      const own = st.ps[b.own]; if (own) own.nb = Math.max(0, own.nb - 1); g.bm[b.i] = 0; heat(b.i, b.own); const arms = [0, 0, 0, 0];
      DIRS.forEach(([dc, dq], d) => { for (let k = 1; k <= b.pow; k++) { const c = b.c + dc * k, q = b.q + dq * k; if (!inb(c, q)) break; const i = id(c, q), m = g.map[i]; if (m === 1) break; arms[d] = k; heat(i, b.own); if (m >= 2) { crack(i, b.own); break; } if (g.bm[i]) { const o = ballAt(i); if (o && o !== b) o.t = Math.min(o.t, CHAIN); break; } } });
      sim.ev('burst', { p: b.own, x: cx(b.c), z: cz(b.q), arms, pow: b.pow });
    };
    // 被水柱噴到：關進泡泡
    const trap = (v, by) => {
      if (!sim.hit(v, by, 'blast', { kind: 'bubble', stun: TRAP, kb: 0, drop: 0 })) return;
      const k = st.live ? Math.min(v.coins, 3) : 0;
      if (k > 0) { v.coins -= k; const c = col(v.x), q = row(v.z), free = DIRS.map(([dc, dq]) => [c + dc, q + dq]).filter(([a, b]) => inb(a, b) && !g.map[id(a, b)] && !g.bm[id(a, b)]); for (let j = 0; j < k; j++) { const f = free.length ? free[(j + v.i) % free.length] : [c, q]; sim.coin(cx(f[0]) + (r() - 0.5) * 0.4, cz(f[1]) + (r() - 0.5) * 0.4, { y: 1, vy: 3.5, own: v.i, lock: 0.5, life: 12 }); } sim.ev('drop', { p: v.i, n: k, x: v.x, z: v.z }); } /* 掉出來的金幣落在旁邊的空格（不會掉進柱子裡） */
      if (by && by !== v && st.live) { g.traps[by.i]++; sim.give(by, 2, 'trap'); }
      sim.ev('trap', { p: v.i, by: by && by !== v ? by.i : -1, x: v.x, z: v.z });
    };

    // ───────── 電腦毛孩：算哪幾格幾秒後會被噴、找路、放了水球要逃得掉 ─────────
    const D = new Float32Array(N), E = new Float32Array(N), dist = new Int16Array(N), par = new Int16Array(N), Q = new Int16Array(N), val = new Float32Array(N); let dAt = -1;
    const cross = (c0, q0, pow, out) => { out.length = 0; out.push(id(c0, q0)); for (const [dc, dq] of DIRS) for (let k = 1; k <= pow; k++) { const c = c0 + dc * k, q = q0 + dq * k; if (!inb(c, q)) break; const i = id(c, q), m = g.map[i]; if (m === 1) break; out.push(i); if (m >= 2 || g.bm[i]) break; } return out; };
    const danger = () => { // D[i]：這一格幾秒後會被噴到（Infinity＝安全）。連環爆也算進去
      if (dAt === st.t) return D; dAt = st.t; D.fill(Infinity); for (let i = 0; i < N; i++) if (g.hot[i] > 0) D[i] = 0;
      const L = g.bl.filter(b => !b.dead).map(b => ({ b, t: b.t, cs: cross(b.c, b.q, b.pow, []) })); let ch = true, it = 0;
      while (ch && it++ < 6) { ch = false; for (const o of L) for (const i of o.cs) if (g.bm[i]) { const j = L.find(x => x.b.i === i); if (j && j !== o && j.t > o.t + CHAIN) { j.t = o.t + CHAIN; ch = true; } } }
      for (const o of L) for (const i of o.cs) if (o.t < D[i]) D[i] = o.t; return D;
    };
    const bfs = (p, c0, q0, ex) => { // 從 (c0, q0) 出發幾步走得到每一格；只走「走到的時候不會剛好被噴」的格子
      dist.fill(-1); const s = id(c0, q0), step = CELL / speed(p); dist[s] = 0; par[s] = -1; Q[0] = s; let h = 0, t = 1;
      while (h < t) { const i = Q[h++], c = i % cols, q = (i - c) / cols, d = dist[i]; for (const [dc, dq] of DIRS) { const c2 = c + dc, q2 = q + dq; if (!inb(c2, q2)) continue; const j = id(c2, q2); if (dist[j] >= 0 || blocked(p, c2, q2)) continue; const at = (d + 1) * step, dg = ex ? Math.min(D[j], ex[j]) : D[j]; if (dg < at + 0.4 && dg + BLAST + 0.15 > at - step) continue; dist[j] = d + 1; par[j] = i; Q[t++] = j; } }
    };
    const tmp = [];
    const canFlee = (p, c, q) => { // 在這裡放一顆之後，來得及躲到安全的地方嗎
      E.fill(Infinity); for (const i of cross(c, q, p.pow + (st.fin ? 1 : 0), tmp)) E[i] = FUSE; bfs(p, c, q, E); const step = CELL / speed(p);
      for (let i = 0; i < N; i++) if (dist[i] > 0 && D[i] === Infinity && E[i] === Infinity && dist[i] * step < FUSE - 0.55) return true; return false;
    };
    const plan = (p, b, c0, q0, pre) => {
      danger(); const here = id(c0, q0), go = i => { b.goal = i; let k = i; if (k === here || k < 0) { b.next = -1; return; } while (par[k] !== here && par[k] >= 0) k = par[k]; b.next = k; };
      bfs(p, c0, q0, null);
      if (D[here] < Infinity && r() > (1 - b.skill) * 0.1) { // 站的地方要被噴了：找最近的安全格
        let best = -1, bd = 1e9, tie = 0; for (let i = 0; i < N; i++) { if (dist[i] < 0 || D[i] < Infinity) continue; if (dist[i] < bd) { bd = dist[i]; best = i; tie = 1; } else if (dist[i] === bd && r() * ++tie < 1) best = i; } /* 一樣近的安全格隨機挑一個（不要老是挑到同一個方向） */
        if (best < 0) { let bt = D[here]; best = here; for (let i = 0; i < N; i++) if (dist[i] >= 0 && D[i] > bt) { bt = D[i]; best = i; } } /* 沒有安全的：去最晚被噴的地方 */
        b.put = 0; go(best); return;
      }
      if (pre || !st.live) { go(here); return; }
      // 每一格有什麼好東西
      val.fill(0); for (const c of st.coins) { if (c.lock > 0 && c.own === p.i) continue; const a = col(c.x), q = row(c.z); if (inb(a, q)) val[id(a, q)] += c.k > 1 ? 4 : 1.1; }
      for (const u of g.ups) val[u.i] += (u.kind === 'plus' ? p.cap < CAP1 : u.kind === 'long' ? p.pow < POW1 : p.sk < SK1) ? 3.2 : 1.6;
      for (const v of st.ps) if (v !== p && !v.out && v.stun > 0 && v.stunK === 'bubble') { const a = col(v.x), q = row(v.z); if (inb(a, q)) val[id(a, q)] += 2.5 + Math.min(3, v.coins) * 1.2; }
      const can = p.nb < p.cap, pow = p.pow + (st.fin ? 1 : 0); let best = -1, bv = 0, bomb = 0;
      for (let i = 0; i < N; i++) {
        const d = dist[i]; if (d < 0 || d > 10 || D[i] < Infinity) continue; let bo = 0;
        if (can) { const c = i % cols, q = (i - c) / cols; for (const [dc, dq] of DIRS) for (let k = 1; k <= pow; k++) { const c2 = c + dc * k, q2 = q + dq * k; if (!inb(c2, q2)) break; const j = id(c2, q2), m = g.map[j]; if (m === 1) break; if (m >= 2) { bo += m === 3 ? 2.6 : 1.2; break; } if (g.bm[j]) break; for (const v of st.ps) if (v !== p && !v.out && v.stun <= 0 && v.inv <= 0 && col(v.x) === c2 && row(v.z) === q2) bo += (1.2 + Math.min(v.coins, 6) * 0.15) * b.agg * (k <= 2 ? 1.4 : 1); } }
        const v = (val[i] + bo * 0.9) / (d + 1.6) * (i === b.goal ? 1.25 : 1) * (0.93 + r() * 0.14); if (v > bv) { bv = v; best = i; bomb = bo; } /* 加一點隨機：一樣好的目標不要老是挑到左上角那個 */
      }
      if (best < 0 || bv < 0.05) { // 沒事做：隨便逛
        if (!(b.goal >= 0 && dist[b.goal] > 0 && D[b.goal] === Infinity) || r() < 0.03) { let k = 0; best = here; for (let i = 0; i < N; i++) if (dist[i] >= 2 && dist[i] <= 7 && D[i] === Infinity && r() * ++k < 1) best = i; } else best = b.goal;
        go(best); return;
      }
      if (best === here) { // 到了：值得放就放（先確定逃得掉；bfs 會被 canFlee 蓋掉，所以放在最後）
        b.next = -1; b.goal = here; if (bomb > 0 && can && !g.bm[here] && val[here] < 0.5 && r() < 0.5 + b.skill * 0.5) { if (canFlee(p, c0, q0)) b.put = 1; else b.goal = -1; }
        return;
      }
      go(best);
    };

    const game = makeGame(env, mod, { shape: 'rect', hw: W / 2, hd: H / 2, edge: 'wall', a: 'none', ghost: true, items: false, boxes: 0, hitDrop: 0 }, {
      init(s) {
        sim = s; st = s.st; const map = new Array(N).fill(0), sp = SPAWN(cols, rows, n).map(v => [r(), v]).sort((a, b) => a[0] - b[0]).map(v => v[1]), crates = [];
        for (let q = 1; q < rows; q += 2) for (let c = 1; c < cols; c += 2) map[id(c, q)] = 1; // 柱子：奇數欄、奇數列
        const keep = new Set(); st.ps.forEach((p, k) => { const [c, q] = sp[k % sp.length]; for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) if (Math.abs(a) + Math.abs(b) <= 2 && inb(c + a, q + b)) keep.add(id(c + a, q + b)); Object.assign(p, { x: cx(c), z: cz(q), yaw: Math.atan2(-cx(c), -cz(q) + 0.01), cap: CAP0, pow: POW0, sk: 0, nb: 0, ax: null, ups: 0, placed: 0 }); p.sx = p.x; p.sz = p.z; }); /* 出生點附近兩格不放箱子，才有地方躲第一顆水球 */
        for (let i = 0; i < N; i++) if (!map[i] && !keep.has(i) && r() < 0.74) { map[i] = 2; crates.push({ id: st.n++, i, gold: 0 }); }
        return (g = { cols, rows, cell: CELL, fuse: FUSE, trapT: TRAP, map, crates, drops: [], bl: [], ups: [], bm: new Array(N).fill(0), res: new Array(N).fill(0), hot: new Array(N).fill(0), hotBy: new Array(N).fill(-1), n0: crates.length, dropT: 3, traps: st.ps.map(() => 0), pops: st.ps.map(() => 0), broke: st.ps.map(() => 0), was: st.ps.map(() => 0) });
      },
      start() { for (const p of st.ps) Object.assign(p, { cap: CAP0, pow: POW0, sk: 0, nb: 0, ups: 0, placed: 0 }); for (const b of g.bl) g.bm[b.i] = 0; g.bl.length = 0; g.hot.fill(0); },
      on: {
        move(p, dt, ctl, ix, iz) {
          if (!ctl) { if (p.stunK !== 'bubble') return false; steer(p, p.in.x, p.in.y, 1.1, dt); if (p.bufA > 0) { p.bufA = 0; p.stun = Math.max(0.05, p.stun - 0.22); sim.ev('wiggle', { p: p.i, x: p.x, z: p.z }); } return true; } /* 關在泡泡裡：慢慢飄，連按 A 可以早一點掙脫 */
          steer(p, ix, iz, speed(p), dt); return true;
        },
        act(p) { // A：在腳下放一顆水球
          if (!st.live) return true; const c = col(p.x), q = row(p.z), i = id(c, q); if (!inb(c, q) || g.bm[i] || g.map[i] || p.nb >= p.cap) { sim.ev('nope', { p: p.i }); return true; }
          g.bm[i] = 1; g.bl.push({ id: st.n++, i, c, q, own: p.i, t: FUSE, pow: p.pow + (st.fin ? 1 : 0), dead: false, pass: st.ps.filter(o => !o.out && col(o.x) === c && row(o.z) === q).map(o => o.i) }); p.nb++; p.placed++; sim.ev('place', { p: p.i, x: cx(c), z: cz(q) }); return true;
        },
      },
      update(dt) {
        // 水球倒數、爆開
        for (const b of g.bl) { if (b.pass.length) b.pass = b.pass.filter(k => { const o = st.ps[k]; return !o.out && Math.abs(o.x - cx(b.c)) < CELL * 0.78 && Math.abs(o.z - cz(b.q)) < CELL * 0.78; }); b.t -= dt; }
        for (const b of g.bl) if (b.t <= 0 && !b.dead) { b.dead = true; explode(b); } if (g.bl.some(b => b.dead)) g.bl = g.bl.filter(b => !b.dead);
        // 水柱還在的格子：站在上面的人被關進泡泡
        for (const p of st.ps) { if (p.out || p.stun > 0) continue; const c = col(p.x), q = row(p.z); if (!inb(c, q)) continue; const i = id(c, q); if (g.hot[i] > 0) trap(p, st.ps[g.hotBy[i]] || null); }
        for (let i = 0; i < N; i++) if (g.hot[i] > 0) g.hot[i] = Math.max(0, g.hot[i] - dt);
        // 泡泡：別人碰到就戳破、搶 3 枚
        st.ps.forEach((v, k) => {
          const in1 = !v.out && v.stun > 0 && v.stunK === 'bubble';
          if (in1 && v.stunT > 0.5) for (const q of st.ps) { if (q === v || q.out || q.stun > 0) continue; if (hyp(q.x - v.x, q.z - v.z) < 0.95) { const m = st.live ? Math.min(3, v.coins) : 0; v.coins -= m; q.coins += m; q.got += m; g.pops[q.i]++; v.stun = 0.001; sim.ev('bpop', { p: q.i, v: v.i, n: m, x: v.x, z: v.z }); break; } }
          if (g.was[k] && !in1 && !v.out) sim.ev('free', { p: v.i, x: v.x, z: v.z }); g.was[k] = in1 ? 1 : 0;
        });
        // 撿強化
        for (let k = g.ups.length - 1; k >= 0; k--) { const u = g.ups[k]; u.t += dt; for (const p of st.ps) { if (p.out || p.stun > 0) continue; if (hyp(p.x - u.x, p.z - u.z) < 0.62) { const full = take(p, u.kind); sim.ev('power', { p: p.i, id: u.kind, x: u.x, z: u.z, full: full ? 1 : 0 }); g.ups.splice(k, 1); break; } } }
        // 空投：箱子少了就一批一批補（每隔幾秒一波，人越多一波越多）；最後 15 秒改成一直丟金色的
        g.dropT -= dt; const fin = st.fin;
        if (g.dropT <= 0 && st.live) {
          g.dropT = (fin ? 1.5 : 5) * (0.85 + r() * 0.3); const want = Math.round(g.n0 * (fin ? 0.9 : n > 6 ? 0.8 : 0.7)); let need = Math.min(want - g.crates.length - g.drops.length, fin ? Math.min(3, 1 + Math.ceil(n / 3)) : n < 3 ? 1 + n : 2 + n);
          for (let tries = 0; need > 0 && tries < 60; tries++) { const i = Math.floor(r() * N); if (g.map[i] || g.bm[i] || g.res[i] || g.hot[i] > 0 || g.ups.some(u => u.i === i)) continue; const x = X(i), z = Z(i); if (st.ps.some(p => !p.out && Math.abs(p.x - x) < CELL * 1.2 && Math.abs(p.z - z) < CELL * 1.2)) continue; g.res[i] = 1; g.drops.push({ id: st.n++, i, t: -r() * (fin ? 0.9 : 0.6), T: 1.5, gold: fin ? 1 : 0 }); need--; sim.ev('airdrop', { x, z, gold: fin ? 1 : 0 }); }
        }
        for (let k = g.drops.length - 1; k >= 0; k--) { const d = g.drops[k]; d.t += dt; if (d.t < d.T) continue; g.drops.splice(k, 1); g.res[d.i] = 0; const c = d.i % cols, q = (d.i - c) / cols; if (g.bm[d.i] || st.ps.some(p => !p.out && col(p.x) === c && row(p.z) === q)) { sim.ev('crate', { x: X(d.i), z: Z(d.i), gold: d.gold, p: -1, air: 1 }); loot(d.i, d.gold); } else { g.map[d.i] = d.gold ? 3 : 2; g.crates.push({ id: d.id, i: d.i, gold: d.gold }); sim.ev('thump', { x: X(d.i), z: Z(d.i) }); } } /* 落地的那一格有人或有水球：箱子直接摔開 */
      },
      bot(p0, dt, pre) {
        const p = p0, I = p.in, b = (p.bot ||= { t: r() * 0.3, skill: 0.5 + r() * 0.45, agg: 0.35 + r() * 0.6, goal: -1, next: -1, put: 0 }); I.x = I.y = 0; if (p.out) return;
        if (p.stun > 0) { if (p.stunK === 'bubble' && r() < dt * (2 + b.skill * 5)) I.pa = 1; return; }
        const c0 = col(p.x), q0 = row(p.z); if (!inb(c0, q0)) return; b.t -= dt; if (b.t <= 0) { b.t = 0.1 + r() * 0.08 + (1 - b.skill) * 0.14; plan(p, b, c0, q0, pre); }
        if (b.put && st.live) { b.put = 0; I.pa = 1; b.t = 0; return; }
        if (b.next >= 0) { const dx = X(b.next) - p.x, dz = Z(b.next) - p.z; if (Math.abs(dx) > Math.abs(dz)) I.x = Math.abs(dx) > 0.06 ? Math.sign(dx) : 0; else I.y = Math.abs(dz) > 0.06 ? Math.sign(dz) : 0; }
        else { const dx = cx(c0) - p.x, dz = cz(q0) - p.z; if (Math.abs(dx) > 0.12) I.x = Math.sign(dx) * 0.6; else if (Math.abs(dz) > 0.12) I.y = Math.sign(dz) * 0.6; } /* 沒有要去哪：站回格子中間 */
      },
      hud() { return { say: st.fin ? '金色空投！水柱加長' : '', tone: st.fin ? 'gold' : '', extra: st.ps.map(p => `{balloon}${p.cap} {long}${p.pow + (st.fin ? 1 : 0)}`) }; }, /* 計分卡上的小標籤：水球幾顆、水柱幾格（用圖示） */
      pad(p) { const in1 = p.stun > 0 && p.stunK === 'bubble'; return in1 ? { a: '掙脫', ai: 'bubble', tone: 'danger', note: '被關住了！連按 A 掙脫' } : { a: '水球', ai: 'balloon', an: Math.max(0, p.cap - p.nb), note: `水柱 ${p.pow + (st.fin ? 1 : 0)} 格${p.sk ? '・加速 ' + p.sk : ''}` }; },
      score() { return { traps: g.traps.slice(), bpops: g.pops.slice(), broke: g.broke.slice() }; },
    });
    return game;
  },
  // 選單上的樣子：一塊擺好箱子的迷宮、兩顆水球
  preview(V) {
    const MZ = V.MZ; if (!MZ?.Board) return null; const cols = 13, rows = 7, pillars = [], list = []; let s = 11; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, X = c => (c - (cols - 1) / 2) * CELL, Z = q => (q - (rows - 1) / 2) * CELL;
    for (let q = 0; q < rows; q++) for (let c = 0; c < cols; c++) { if (c % 2 && q % 2) pillars.push([c, q]); else if (((c > 1 && c < cols - 2) || (q > 1 && q < rows - 2)) && rnd() < 0.72) list.push({ id: list.length + 1, x: X(c), z: Z(q), y: 0, gold: false, chute: 0 }); }
    const board = new MZ.Board({ cols, rows, cell: CELL, pillars }), crates = new MZ.Crates({ cell: CELL, max: cols * rows }), b1 = new MZ.Balloon(), b2 = new MZ.Balloon(); V.root.add(board.g, crates.g, b1.g, b2.g); b1.set(V.colorOf(0)); b2.set(V.colorOf(1)); b1.g.position.set(X(0), 0, Z(0)); b2.g.position.set(X(cols - 1), 0, Z(rows - 1));
    return { update(dt, t) { board.update(dt, t, { fin: false }); crates.set(list); crates.update(dt, t); b1.update(dt, t, { k: 1, fuse: (t * 0.35) % 1 }); b2.update(dt, t, { k: 1, fuse: (t * 0.35 + 0.5) % 1 }); }, dispose() { for (const o of [board, crates, b1, b2]) { V.root.remove(o.g); o.dispose?.(); } } };
  },
  // 畫面：迷宮檯面、禮物箱、水球、十字水柱、泡泡、強化、空投
  view(V, game) {
    const MZ = V.MZ; if (!MZ?.Board) return null; const g0 = game.st.g, { cols, rows } = g0, U = V.U, X = i => (i % cols - (cols - 1) / 2) * CELL, Z = i => (Math.floor(i / cols) - (rows - 1) / 2) * CELL;
    const pillars = []; g0.map.forEach((m, i) => { if (m === 1) pillars.push([i % cols, Math.floor(i / cols)]); });
    const board = new MZ.Board({ cols, rows, cell: CELL, pillars }), crates = new MZ.Crates({ cell: CELL, max: cols * rows }), fx = new MZ.Fx(); V.root.add(board.g, crates.g, fx.g);
    // 一種東西一個池：照 id 對上去，這一格沒出現的就收起來
    const pool = make => { const free = [], live = new Map(); return { live, get(id, init) { let o = live.get(id); if (!o) { o = free.pop() || make(); V.root.add(o.g); o.g.visible = true; o.kk = 0; live.set(id, o); init?.(o); } o.seen = true; return o; }, sweep() { for (const [id, o] of live) { if (o.seen) { o.seen = false; continue; } live.delete(id); o.g.visible = false; V.root.remove(o.g); free.push(o); } }, dispose() { for (const o of [...live.values(), ...free]) { V.root.remove(o.g); o.dispose?.(); } } }; };
    const balls = pool(() => new MZ.Balloon()), marks = pool(() => new MZ.Mark(CELL)), ups = { plus: pool(() => new MZ.PowerUp('plus')), long: pool(() => new MZ.PowerUp('long')), skate: pool(() => new MZ.PowerUp('skate')) }, blasts = [], bubbles = [], list = [], danger = MZ.Danger ? new MZ.Danger({ cell: CELL, max: cols * rows }) : null, hot = new Float32Array(cols * rows), dl = [], off = game.st.ps.map(() => [0, 0]), DR = [[0, -1], [1, 0], [0, 1], [-1, 0]]; if (danger) V.root.add(danger.g);
    const blast = t => { let b = blasts.find(o => o.done); if (!b && blasts.length < 28) { b = new MZ.Blast(); V.root.add(b.g); blasts.push(b); } if (!b) b = blasts.reduce((a, o) => (o.at < a.at ? o : a)); b.at = t; return b; }; /* 用完的拿回來再用（水漬乾了才算用完）；真的不夠就拿最舊的 */
    return {
      update(st, dt, ph, evs) {
        const g = st.g, t = V.time(); board.update(dt, t, { fin: st.fin });
        list.length = 0; for (const c of g.crates) list.push({ id: c.id, x: X(c.i), z: Z(c.i), y: 0, gold: !!c.gold, chute: 0 });
        for (const d of g.drops) { const u = Math.max(0, d.t) / d.T; /* 同一波的箱子各自晚一點點出發（t 從負的開始） */ list.push({ id: d.id, x: X(d.i), z: Z(d.i), y: 9 * (1 - u) * (1 - u * 0.35), gold: !!d.gold, chute: u < 0.9 ? 1 : (1 - u) / 0.1 }); marks.get(d.id, o => o.g.position.set(X(d.i), 0.02, Z(d.i))).update(dt, t, { k: Math.min(1, d.t * 5), t: u }); }
        crates.set(list); crates.update(dt, t); marks.sweep();
        if (danger) { // 危險範圍：每顆水球會噴到哪幾格先淡淡標出來，快爆的前 0.8 秒變成紅白閃
          hot.fill(0); for (const b of g.bl) { const k = b.t < 0.8 ? 0.5 + 0.5 * (1 - Math.max(0, b.t) / 0.8) : 0.3, put = i => { if (k > hot[i]) hot[i] = k; }; put(b.i); for (const [dc, dq] of DR) for (let s = 1; s <= b.pow; s++) { const c = b.c + dc * s, q = b.q + dq * s; if (c < 0 || q < 0 || c >= cols || q >= rows) break; const i = q * cols + c, m = g.map[i]; if (m === 1) break; put(i); if (m >= 2 || g.bm[i]) break; } }
          dl.length = 0; for (let i = 0; i < hot.length; i++) if (hot[i] > 0) dl.push({ x: X(i), z: Z(i), k: hot[i] }); danger.set(dl); danger.update(dt, t);
        }
        for (const b of g.bl) { const o = balls.get(b.id, o => { o.set(V.colorOf(b.own)); o.g.position.set(X(b.i), 0, Z(b.i)); }); o.kk = U.damp(o.kk, 1, 18, dt); o.update(dt, t, { k: o.kk, fuse: 1 - Math.max(0, b.t) / g.fuse }); } balls.sweep();
        for (const k in ups) { for (const u of g.ups) if (u.kind === k) { const o = ups[k].get(u.id, o => o.g.position.set(u.x, 0, u.z)); o.kk = U.damp(o.kk, 1, 12, dt); o.update(dt, t, { k: o.kk }); } ups[k].sweep(); }
        st.ps.forEach((p, i) => { // 毛孩在這裡可以疊在一起：畫的時候把擠在同一格的錯開一點，才分得出誰是誰（腳下的圓環留在真正的位置）。泡泡跟毛孩用同一個高度
          const a = V.actor(i), in1 = !p.out && p.stun > 0 && p.stunK === 'bubble', o = off[i]; let n = 0, k = 0; if (!p.out) for (const q of st.ps) { if (q.out || Math.abs(q.x - p.x) > 0.62 || Math.abs(q.z - p.z) > 0.62) continue; if (q.i < p.i) k++; n++; }
          const ang = n > 1 ? (k / n) * Math.PI * 2 + 0.5 : 0; o[0] = U.damp(o[0], n > 1 ? Math.cos(ang) * 0.32 : 0, 9, dt); o[1] = U.damp(o[1], n > 1 ? Math.sin(ang) * 0.22 : 0, 9, dt); const px = p.x + o[0], pz = p.z + o[1], moved = Math.abs(o[0]) + Math.abs(o[1]) > 0.015;
          let b = bubbles[i]; if (in1 && !b) { b = bubbles[i] = new MZ.Bubble(); b.kk = 0; V.root.add(b.g); } const y = 0.3 + Math.sin(t * 2.6 + i * 1.7) * 0.07;
          if (a) a.ext = in1 ? { x: px, z: pz, y, seed: i * 7.3 } : moved ? { x: px, z: pz } : null;
          if (a) a.up = in1 ? 1.05 : 0; /* 名牌讓到泡泡頭上的「！」上面 */ if (b) { b.kk = U.damp(b.kk, in1 ? 1 : 0, in1 ? 14 : 22, dt); b.g.visible = b.kk > 0.02; if (in1) b.g.position.set(px, y - 0.3, pz); /* 泡泡的原點在地上、中心在 1.0；毛孩浮在 0.3 左右剛好在正中間 */ b.update(dt, t, { k: b.kk, left: in1 ? p.stun / g.trapT : 0, color: V.colorOf(i) }); }
        });
        for (const e of evs || []) {
          if (e.k === 'burst') blast(t).fire({ x: e.x, z: e.z, cell: CELL, arms: e.arms, color: V.colorOf(e.p), dur: BLAST });
          else if (e.k === 'crate') fx.crate(e.x, e.z, !!e.gold); else if (e.k === 'power') { fx.pick(e.x, e.z, e.id); V.pop(e.x, 1.6, e.z, e.full ? '+2' : (MAZE_UPS.find(u => u.id === e.id)?.name || ''), 'item'); }
          else if (e.k === 'trap') fx.trap(e.x, e.z, V.colorOf(e.p)); else if (e.k === 'bpop' || e.k === 'free') { fx.pop(e.x, 1.1, e.z, V.colorOf(e.k === 'bpop' ? e.v : e.p)); if (e.k === 'bpop' && e.n > 0) V.pop(e.x, 2.2, e.z, '搶到 ' + e.n, 'big'); }
          else if (e.k === 'thump') V.fx.dust(e.x, 0.05, e.z, 8, { s: 0.14, v: 1.6, up: 0.6 });
        }
        for (const b of blasts) if (!b.done) b.update(dt, t); fx.update(dt, t);
      },
      dispose() { for (const o of [board, crates, fx, danger, ...blasts, ...bubbles.filter(Boolean)].filter(Boolean)) { V.root.remove(o.g); o.dispose?.(); } balls.dispose(); marks.dispose(); for (const k in ups) ups[k].dispose(); for (let i = 0; i < game.st.ps.length; i++) { const a = V.actor(i); if (a) { a.ext = null; a.up = 0; } } },
    };
  },
};
