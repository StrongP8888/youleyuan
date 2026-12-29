// 國王餅（La galette des rois）：麵包師傅把小瓷偶（fève）藏進其中一個餅，餅在桌上兩兩交換位置；看好了，去站在對的那個餅前面。
// 每一回：show 藏小瓷偶 → mix 洗牌 → pick 搶站踏墊 → rev 一個一個切開。第一個站上去而且沒離開過的人多拿 3 枚；戴著皇冠又猜對（連任）再多 3 枚。最後一回（黃金時間）兩個餅都有、金幣加倍。
// 座標：長桌在北邊場外（z = −hd − 1.7），踏墊在它前面；洗牌的時候中間拉起一條繩子（g.zr），大家只能待在南半場，不會擋到桌子。
// g.pies[i] 是第 i 個餅：s 現在在第幾格（左到右）、x y z 畫在哪、has 裡面有沒有小瓷偶。g.sw 是這一回排好的交換：{ a, b 兩個餅, s0, s1 從哪一格換到哪一格, t0, T }，a 從前面繞、b 從後面繞。
import { makeGame } from '../core/game.js';

const hyp = Math.hypot, PI = Math.PI, clamp = (v, a, b) => (v < a ? a : v > b ? b : v), NUM = '①②③④⑤⑥';
const SIZE = n => (n <= 4 ? { hw: 8.2, hd: 4.6 } : n <= 6 ? { hw: 8.8, hd: 4.8 } : { hw: 9.6, hd: 5.1 });
// 六回的難度：K 幾個餅、n 換幾次、T 換一次幾秒、gap 兩次之間停多久、dbl 兩對同時換的機率、far 最遠隔幾格、in 每次換到「有小瓷偶的那個」的機率
const LV = [
  { K: 3, n: 4, T: 0.62, gap: 0.13, dbl: 0, far: 1, in: 0.8 }, { K: 3, n: 5, T: 0.54, gap: 0.1, dbl: 0, far: 2, in: 0.75 }, { K: 4, n: 6, T: 0.47, gap: 0.07, dbl: 0, far: 2, in: 0.65 },
  { K: 4, n: 7, T: 0.42, gap: 0.06, dbl: 0.25, far: 2, in: 0.62 }, { K: 5, n: 8, T: 0.385, gap: 0.05, dbl: 0.4, far: 3, in: 0.6 }, { K: 5, n: 9, T: 0.36, gap: 0.04, dbl: 0.5, far: 3, in: 0.6 },
];
const SHOW = 1.7, SETTLE = 0.22, PICK = 3.4, AFTER = 1.15, PAY = 5, PAYFIN = 10, FIRST = 3, AGAIN = 3, PW = 1.25, PD = 1; // PW、PD：踏墊的半寬、半深

export default {
  id: 'galette', name: '國王餅', tag: '小瓷偶藏在哪一塊', fr: 'La galette des rois', scene: 'fete', kit: 'GL', a: 'dash', secs: 71, music: 'musette', noB: true, fin: false, clockAt: 'right', sayAt: 'left', // fin: false：黃金時間由這裡自己喊（剛好是最後一回的開頭）
  time: ['late', { az: -38, el: 40, sun: '#ffdca6', si: 3.5 }], // 太陽改到鏡頭左前方：餅的正面和師傅的臉才亮
  how: '看好小瓷偶藏進哪個餅，洗牌之後站到那個餅前面',
  keys: ['衝', '把別人撞出踏墊'], stick: '移動', legend: [['feve', '看好它藏在哪'], ['galette', `站對了 +${PAY}`], ['bolt', `第一個到 +${FIRST}`], ['papercrown', `戴著皇冠又猜對 +${AGAIN}`]],
  size: SIZE, levels: LV,
  arena: n => { const { hw, hd } = SIZE(n), c = []; for (let x = -hw - 0.5; x <= hw + 0.6; x += 1.5) c.push([x, -hd - 1.6, 1.9], [x, -hd - 3.2, 1.5]); return { shape: 'rect', hw, hd, floor: 'none', edge: 'fence', clear: c }; }, // clear：長桌和師傅的位置，觀眾讓開
  cam: n => { const { hw, hd } = SIZE(n), k = Math.max(hw / 8.2, hd / 4.6); return { p: [0, 12.4 * k, 14.4 * k], l: [0, 0.2, -2.75 * k], f: 33, focus: 21 * k, range: 26 * k, dof: 0.35 }; },
  lineup: { shape: 'rect', hw: 8, hd: 4.8, floor: 'stone', edge: 'fence' },
  hits: { dash: ['被撞開', 'bump'] },
  ev: {
    gshow(e, H) { H.play('crownon', { p: 1.25, v: 0.6 }); H.all('tap'); },
    ghide(e, H) { H.play('cut', { p: 1.3, v: 0.7 }); },
    gswap(e, H) { H.play('shuffle', { p: 0.92 + e.u * 0.35, v: 0.75 }); },
    gpick(e, H) { H.play('bell2'); H.all('go', '快去！'); },
    gtick(e, H) { H.play('tick', { p: 1 + e.i * 0.12 }); },
    gfirst(e, H) { H.fx(e.p, 'tap'); },
    glock(e, H) { H.play('drumroll'); H.all('tap'); },
    gcut(e, H) { H.play('cut', { p: 0.9 + e.i * 0.06 }); },
    gfeve(e, H) { H.play('tada2'); H.shake(0.22); H.flash(0.12, [1, 0.85, 0.35]); },
    gwin(e, H) { H.play('crownon'); H.fx(e.p, 'good', (e.again ? '連任 +' : '猜對了 +') + e.n); },
    gmiss(e, H) { H.fx(e.p, 'hit', '空的'); },
    gbirds(e, H) { H.play('boost', { p: 1.5, v: 0.3 }); },
  },
  awards: [{ k: 'king', t: '國王餅之王', w: v => `找到小瓷偶 ${v} 次`, min: 3 }],
  make(env) {
    const n = env.ps.length, mod = this, r = env.rng, { hw, hd } = SIZE(n), zr = -hd + 3.7, zp = -hd + 1.42, zt = -hd - 1.75, big = n >= 7 ? 1 : 0; let g, sim, st, turn = 0; // zr 繩子、zp 踏墊、zt 長桌
    const lvOf = k => { const L = LV[Math.min(k, LV.length - 1)]; return { ...L, K: Math.min(6, L.K + big) }; }, pads = () => env.pads?.();
    const slots = K => { const sp = Math.min(3.3, (hw * 2 - 2.5) / K); return Array.from({ length: K }, (_, i) => (i - (K - 1) / 2) * sp); };
    const go = (ph, T) => { g.ph = ph; g.pt = 0; g.pT = T; };
    const closed = () => g.ph === 'wait' || g.ph === 'show' || g.ph === 'mix' || g.ph === 'end0';
    // 這一回怎麼換：先在紙上換一遍。每一次挑一對（多半有換到有小瓷偶的那個），後面幾回偶爾兩對一起換；同時換的兩對不會交叉，眼睛才跟得上
    const plan = (L, has) => {
      const ord = g.pies.map(p => p.id), out = []; let t = 0, last = ''; const pair = (lo, hi, want) => { for (let k = 0; k < 40; k++) { let a = lo + Math.floor(r() * (hi - lo + 1)); if (want != null) a = want; const d = (1 + Math.floor(r() * L.far)) * (r() < 0.5 ? 1 : -1), b = a + d; if (b < lo || b > hi || a < lo || a > hi) continue; const q = [Math.min(a, b), Math.max(a, b)]; if (q.join() === last && k < 25 && hi - lo > 1) continue; return q; } return null; };
      for (let i = 0; i < L.n; i++) {
        const u = i / Math.max(1, L.n - 1), base = L.T * (1.14 - 0.24 * u), tg = ord.indexOf(has[Math.floor(r() * has.length)]), one = pair(0, L.K - 1, r() < L.in ? tg : null) || [0, 1], L2 = [one]; last = one.join();
        if (r() < L.dbl) { const side = r() < 0.5 ? [[0, one[0] - 1], [one[1] + 1, L.K - 1]] : [[one[1] + 1, L.K - 1], [0, one[0] - 1]]; for (const [lo, hi] of side) if (hi - lo >= 1) { const q = pair(lo, hi, null); if (q) { L2.push(q); break; } } }
        let T = 0; for (const [s0, s1] of L2) { const flip = r() < 0.5, A = ord[flip ? s1 : s0], B = ord[flip ? s0 : s1], d = base * (1 + 0.16 * (s1 - s0 - 1)); out.push({ a: A, b: B, s0: flip ? s1 : s0, s1: flip ? s0 : s1, t0: t, T: d, i, on: 0 }); T = Math.max(T, d); ord[s0] = flip ? B : B; ord[s0] = flip ? A : B; ord[s1] = flip ? B : A; }
        t += T + L.gap;
      }
      return { out, T: t };
    };
    const place = () => { for (const p of g.pies) { p.x = g.xs[p.s]; p.y = 0; p.z = 0; } };
    const begin = k => { // 新的一回
      const L = lvOf(k), left = st.live ? st.secs - st.t : 99; g.round = k; g.K = L.K; g.xs = slots(L.K); g.pies = Array.from({ length: L.K }, (_, i) => ({ id: i, s: i, x: g.xs[i], y: 0, z: 0, has: 0 })); g.fresh = 1;
      const est = SHOW + L.n * (L.T + L.gap) * 1.1 + SETTLE + PICK + 1.52 + AFTER, last = st.live && left - est < 9.8; if (last && !st.fin) { st.fin = true; sim.ev('gold', {}); }
      const a = Math.floor(r() * L.K); let b = -1; if (st.fin) { do b = Math.floor(r() * L.K); while (b === a); } const has = b < 0 ? [a] : [a, b].sort((x, y) => x - y); for (const i of has) g.pies[i].has = 1; g.has = has.slice();
      const pl = plan(L, has); g.sw = pl.out; g.mixT = pl.T + SETTLE; g.swi = 0; g.coinAt = []; if (st.live) { const m = Math.round(2 + n / 2); for (let i = 0; i < m; i++) g.coinAt.push({ t: (0.12 + 0.62 * ((i + r()) / m)) * pl.T, k: i === m - 1 && (k === 2 || k === 4) ? 5 : 1 }); }
      g.veil = k >= 1 && r() < (k === 1 ? 0.6 : 1) ? (k % 2 ? 1 : 2) : 0; g.veilT = pl.T * (0.52 + r() * 0.16); g.veilDir = r() < 0.5 ? 1 : -1; // 洗牌後半：1 鴿子、2 彩帶
      g.on.fill(-1); g.at.fill(0); g.res.fill(0); g.lead = g.xs.map(() => -1); g.cut = g.xs.map(() => 99); g.open = 0; go('show', SHOW + (has.length > 1 ? 0.35 : 0)); sim.ev('gshow', { n: has.length }); pads();
    };
    const padOf = p => { if (p.out || p.y > 1.2 || Math.abs(p.z - zp) > PD) return -1; for (let i = 0; i < g.xs.length; i++) if (Math.abs(p.x - g.xs[i]) <= PW) return i; return -1; };
    const watchPads = () => { // 誰站在哪一塊、誰最早到（離開就重算）。同一格裡誰先算，每格輪流
      const N = st.ps.length; turn = (turn + 1) % N; for (let k = 0; k < N; k++) { const p = st.ps[(k + turn) % N], i = p.i, j = p.stun > 0 ? -1 : padOf(p); if (j !== g.on[i]) { g.on[i] = j; g.at[i] = j < 0 ? 0 : ++g.seq; } }
      for (let j = 0; j < g.K; j++) { let b = -1; for (let i = 0; i < N; i++) if (g.on[i] === j && (b < 0 || g.at[i] < g.at[b])) b = i; if (b !== g.lead[j]) { g.lead[j] = b; if (b >= 0) sim.ev('gfirst', { p: b, j }); } }
    };
    const lock = () => { // 時間到：站在哪一塊就是哪一塊，開始切餅。空的先切，有小瓷偶的最後
      const sl = g.pies.slice().sort((x, y) => x.s - y.s), em = sl.filter(p => !p.has), step = Math.min(0.32, 0.86 / em.length); em.forEach((p, i) => { g.cut[p.s] = 1.02 - (em.length - 1 - i) * step; }); g.tb = 1.52; /* 滾鼓 1.46 秒的地方有一聲重音，金光接在它後面 */ for (const p of sl) if (p.has) g.cut[p.s] = g.tb; go('rev', g.tb + AFTER); sim.ev('glock', {}); pads();
    };
    const burst = () => {
      const who = [], pay = st.fin ? PAYFIN : PAY; for (const p of g.pies) if (p.has) sim.ev('gfeve', { x: p.x, j: p.s }); g.open = 1;
      for (const p of st.ps) { const j = g.on[p.i], hit = j >= 0 && g.pies.some(q => q.has && q.s === j); const again = hit && g.crown[p.i] ? 1 : 0; g.crown[p.i] = hit ? 1 : 0; if (!hit) continue; const f = g.lead[j] === p.i ? 1 : 0, v = pay + (f ? FIRST : 0) + (again ? AGAIN : 0); g.again[p.i] = again; g.res[p.i] = v; who.push(p.i); if (st.live) { g.king[p.i]++; if (f) g.firsts[p.i]++; sim.give(p, v, 'king'); } sim.ev('gwin', { p: p.i, n: v, f, again, x: p.x, z: p.z }); } pads(); return who;
    };
    const cycle = dt => {
      if (g.over) return; g.pt += dt; const ph = g.ph, t = g.pt;
      if (ph === 'wait') { if (t >= g.pT) begin(st.live ? g.round + 1 : 0); }
      else if (ph === 'show') { if (!g.hid && t > 1.2) { g.hid = 1; sim.ev('ghide', { x: g.xs[g.has[0]] }); } if (t >= g.pT) { g.hid = 0; go('mix', g.mixT); pads(); } }
      else if (ph === 'mix') {
        for (const w of g.sw) { const u = clamp((t - w.t0) / w.T, 0, 1), A = g.pies[w.a], B = g.pies[w.b]; if (u > 0 && !w.on) { w.on = 1; A.s = w.s1; B.s = w.s0; sim.ev('gswap', { u: w.i / g.sw.length, x: (g.xs[w.s0] + g.xs[w.s1]) / 2 }); for (const p of st.ps) if (p.bot) eye(p, w); }
          if (w.on === 1) { const e = 0.45 * u + 0.55 * u * u * (3 - 2 * u), th = PI * e, x0 = g.xs[w.s0], x1 = g.xs[w.s1], m = (x0 + x1) / 2, h = (x1 - x0) / 2, far = Math.abs(w.s1 - w.s0) - 1, sn = Math.sin(th); A.x = m - h * Math.cos(th); A.z = (0.78 + 0.2 * far) * sn; A.y = (0.1 + 0.32 * Math.min(1, far)) * sn; B.x = m + h * Math.cos(th); B.z = -(0.5 + 0.06 * far) * sn; B.y = (0.86 + 0.14 * far) * sn; if (u >= 1) { w.on = 2; A.x = x1; B.x = x0; A.y = A.z = B.y = B.z = 0; } } }
        while (g.coinAt.length && t >= g.coinAt[0].t) { const c = g.coinAt.shift(); sim.coin((r() * 2 - 1) * (hw - 1), zr + 1 + r() * (hd - zr - 1.9), { y: 2.4, vy: 2, life: 6, k: c.k }); }
        if (g.veil && t >= g.veilT) { sim.ev('gbirds', { kind: g.veil, d: g.veilDir }); g.veil = 0; }
        if (t >= g.pT) { place(); g.seq = 0; g.tk = 9; g.on.fill(-1); go('pick', PICK); sim.ev('gpick', {}); pads(); }
      } else if (ph === 'pick') { watchPads(); const c = Math.ceil(g.pT - t); if (c < g.tk && c <= 3 && c > 0) { g.tk = c; sim.ev('gtick', { i: 3 - c }); } if (t >= g.pT) lock(); }
      else if (ph === 'rev') {
        for (const p of g.pies) if (!p.has && g.cut[p.s] <= t && !p.cut) { p.cut = 1; sim.ev('gcut', { x: p.x, j: p.s, i: p.s }); for (const q of st.ps) if (g.on[q.i] === p.s) { g.res[q.i] = -1; sim.ev('gmiss', { p: q.i }); } pads(); }
        if (!g.open && t >= g.tb) burst(); if (t >= g.pT) { if (st.fin && st.secs - st.t < 9) { go('end0', 99); } else begin(st.live ? g.round + 1 : 0); }
      }
    };
    // ───── 電腦毛孩的眼力：每換一次有一點機率跟丟（跟丟就以為是另外那一個），換得越快、正在撿金幣的時候越容易跟丟 ─────
    const eye = (p, w) => { const b = p.bot; if (typeof b !== 'object' || !b || b.see == null) return; const inv = w.a === b.see || w.b === b.see, q = clamp((0.66 - w.T) * 0.46, 0.012, 0.2) * (2 - 1.7 * b.skill) * (b.greedy ? 2.1 : 1) * (inv ? 1 : 0.12); b.conf *= 1 - q * 0.8; if (r() < q) { b.see = inv ? (b.see === w.a ? w.b : w.a) : r() < 0.5 ? w.a : w.b; b.conf *= 0.6; } };
    const lockd = p => g.ph === 'rev' && g.on[p.i] >= 0 && g.pt < Math.min(g.cut[g.on[p.i]] + 0.12, g.tb + 0.1); // 自己那個餅還沒切開：站在墊子上等
    const game = makeGame(env, mod, { shape: 'rect', hw, hd, edge: 'wall', a: 'dash', items: false, boxes: 0, dashV: 11.5, dashCd: 1.1, kb: 7.6, hitUp: 4, stun: 0.62, hitDrop: 1 }, {
      init(s) { sim = s; st = s.st; const z = () => st.ps.map(() => 0); g = { hw, hd, zr, zp, zt, pw: PW, pd: PD, ph: 'wait', pt: 0, pT: 1.2, round: -1, K: lvOf(0).K, xs: slots(lvOf(0).K), pies: [], has: [], sw: [], mixT: 0, on: st.ps.map(() => -1), at: z(), lead: [], res: z(), crown: z(), king: z(), again: z(), firsts: z(), cut: [], tb: 9, open: 0, seq: 0, tk: 9, veil: 0, veilT: 0, veilDir: 1, coinAt: [], over: false, hid: 0 }; g.pies = g.xs.map((x, i) => ({ id: i, s: i, x, y: 0, z: 0, has: 0 })); g.lead = g.xs.map(() => -1); g.cut = g.xs.map(() => 99);
        st.ps.forEach((p, i) => { p.x = p.sx = (i - (n - 1) / 2) * Math.min(1.8, (hw * 2 - 2) / n); p.z = p.sz = zr + 2.4 + (i % 2) * 0.9; p.yaw = PI; }); return g; },
      warm(dt) { cycle(dt); keep(dt); }, // 開場說明的時候師傅先示範（不算分）
      start() { for (const a of [g.crown, g.king, g.firsts, g.res]) a.fill(0); g.on.fill(-1); g.round = -1; g.open = 0; g.hid = 0; g.pies.forEach(p => { p.has = 0; p.cut = 0; p.s = p.id; }); place(); g.cut.fill(99); go('wait', 0.35); },
      update(dt) { if (!st.live) return; cycle(dt); keep(dt); },
      end() { g.over = true; if (g.ph !== 'rev') go('end0', 99); },
      on: {
        can: p => !lockd(p),
        move(p, dt) { if (!lockd(p) || p.stun > 0) return false; const f = Math.exp(-14 * dt); p.vx *= f; p.vz *= f; p.dash = 0; return true; },
      },
      bot(p, dt, pre) { brain(p, dt, pre); },
      hud() {
        const extra = g.crown.map(v => (v ? '{papercrown}' : '')), ph = g.ph, t = g.pt; if (!st.live) return { extra };
        if (ph === 'show') return { say: st.fin ? `這次藏兩個！+${PAYFIN}` : '看好小瓷偶！', pic: 'feve', tone: st.fin ? 'gold' : '', extra };
        if (ph === 'mix') return t < 2.6 ? { say: '跟緊它！', pic: 'galette', tone: '', extra } : { say: '', extra };
        if (ph === 'pick') return { say: '快去站好！', pic: 'bolt', tone: 'gold', extra };
        if (ph === 'rev') return g.open ? { say: 'La fève !', pic: 'feve', tone: 'gold', extra } : { say: '切開看看…', pic: 'galette', tone: '', extra };
        return { say: '', extra };
      },
      pad(p) {
        const a = { a: '衝', ai: 'bolt' }, ph = g.ph, j = g.on[p.i], pay = st.fin ? PAYFIN : PAY;
        if (ph === 'show') return { ...a, pic: 'feve', note: st.fin ? '這次有兩個，都看好！' : '看好小瓷偶在哪一個' };
        if (ph === 'mix') return { ...a, pic: 'galette', note: '跟緊它！撿金幣小心漏看' };
        if (ph === 'pick') return j >= 0 ? { a: '衝', big: NUM[j], tone: 'gold', note: g.lead[j] === p.i ? `第一個到！站對多 +${FIRST}` : '站好，不要被撞出去' } : { ...a, pic: 'galette', tone: 'gold', note: g.crown[p.i] ? `快去站好！連任多 +${AGAIN}` : '快去站在那個餅前面！' };
        if (ph === 'rev') { const v = g.res[p.i]; if (v > 0) return { ...a, pic: 'papercrown', tone: 'gold', note: `${g.again[p.i] ? '國王連任' : '找到小瓷偶'}！+${v}` }; if (v < 0) return { a: '衝', big: NUM[j] || '', note: '空的…下一回看仔細' }; return j >= 0 ? { a: '衝', big: NUM[j], note: `切開看看…猜對 +${pay}` } : { ...a, pic: 'galette', note: '沒有站到踏墊上' }; }
        return a;
      },
      score() { return { king: g.king.slice(), first: g.firsts.slice() }; },
    });
    // 繩子拉起來的時候：還在北邊的人請到南邊來；站著不動的人轉頭看桌子
    const keep = dt => { if (g.over) return; const c = closed(); for (const p of st.ps) { if (c && p.z < zr) { p.z = Math.min(zr, p.z + 8.5 * dt); if (p.vz < 0) p.vz = 0; } if ((c || g.ph === 'rev') && p.spd < 0.08 && p.stun <= 0) { let d = Math.atan2(-p.x * 0.5, zt - p.z) - p.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); p.yaw += d * Math.min(1, dt * 7); } } };
    const brain = (p, dt, pre) => {
      const I = p.in, b = (p.bot ||= { skill: r(), greed: r(), agg: r(), t: 0, tx: p.sx, tz: p.sz, seen: '', see: null, conf: 1, react: 0, dT: 1 + r(), slot: -1, ox: 0, oz: 0 }); I.x = I.y = 0; b.t -= dt; b.dT -= dt; if (p.stun > 0) return;
      let tx = b.tx, tz = b.tz; if (pre) { tx = p.sx; tz = p.sz; }
      else {
        const key = g.ph + g.round; if (b.seen !== key) { b.seen = key; b.t = 0;
          if (g.ph === 'show') { b.see = g.has[Math.floor(r() * g.has.length)]; b.conf = 1; b.sx = clamp(p.x + (r() - 0.5) * 7, -hw + 1.2, hw - 1.2); b.sz = zr + 0.7 + r() * 2.6; b.greedy = false; b.want = r() < 0.25 + b.greed * 0.6; }
          else if (g.ph === 'pick') { b.react = 0.22 + r() * 0.35 + (1 - b.skill) * r() * 0.6; const q = g.pies[b.see ?? 0]; b.sure = b.conf > 0.42 + r() * 0.3; b.slot = b.sure || r() < 0.45 ? q.s : -1; b.ox = (r() - 0.5) * 1.3; b.oz = (r() - 0.5) * 0.9; b.bump = r() < 0.2 + b.agg * 0.6; }
          else if (g.ph === 'rev') b.out = 0.35 + r() * 0.6; }
        if (b.t <= 0) { b.t = 0.12 + r() * 0.16;
          if (g.ph === 'show' || g.ph === 'mix' || g.ph === 'end0' || g.ph === 'wait') { tx = b.sx ?? p.x; tz = b.sz ?? p.z; b.greedy = false; // 看桌子；貪心的會去撿附近的金幣（撿的時候容易跟丟）
            let bv = 0.05; if (b.want || g.ph === 'end0') for (const c of st.coins) { if (c.y > 2.6 || c.z < zr - 0.3) continue; const e = hyp(c.x - p.x, c.z - p.z) + 0.6, v = (c.k * (0.75 + r() * 0.5)) / (e * e); if (v > bv) { bv = v; tx = c.x; tz = c.z; b.greedy = true; } } }
          else if (g.ph === 'pick') {
            if (g.pt < b.react) { tx = p.x; tz = p.z; }
            else { if (b.slot < 0 || (!b.sure && r() < 0.25)) { const cnt = g.xs.map((_, j) => st.ps.filter(q => q !== p && g.on[q.i] === j).length), m = Math.max(...cnt); if (m > 0) { const L = cnt.map((v, j) => (v === m ? j : -1)).filter(j => j >= 0); b.slot = L[Math.floor(r() * L.length)]; } else if (g.pt > 1.6) b.slot = b.slot < 0 ? Math.floor(r() * g.K) : b.slot; } /* 沒把握：跟人多的那一塊；大家都還沒動就再等一下 */
              if (b.slot < 0) { tx = p.x * 0.8; tz = zp + PD + 0.8; } else { tx = g.xs[b.slot] + b.ox; tz = zp + b.oz; } } }
          else { if (g.pt > g.tb + b.out) { tx = p.x * 0.85; tz = zr + 1.2; } else { tx = p.x; tz = p.z; } }
          b.tx = tx; b.tz = tz; } }
      let dx = tx - p.x, dz = tz - p.z; const d = hyp(dx, dz), near = d < 0.22; if (!near) { dx /= d; dz /= d; } else dx = dz = 0;
      const wide = g.ph === 'pick' ? 0.84 : 1.35; for (const q of st.ps) { if (q === p) continue; const ex = p.x - q.x, ez = p.z - q.z, e = hyp(ex, ez); if (e < wide && e > 1e-3) { dx += (ex / e) * (wide - e) * 1.1; dz += (ez / e) * (wide - e) * 1.1; } }
      const m = hyp(dx, dz); if (m < 0.16) return; const sp = Math.min(1, m) * (g.ph === 'pick' ? 1 : b.greedy ? 1 : 0.7) * (d < 0.6 ? 0.6 : 1); I.x = (dx / m) * sp; I.y = (dz / m) * sp;
      if (pre || p.dashCd > 0 || b.dT > 0 || !st.live) return; // 衝：搶路、把站在同一塊的人撞出去
      if (g.ph === 'pick' && g.pt > b.react) { b.dT = 0.25 + r() * 0.35; const L = b.slot >= 0 ? g.lead[b.slot] : -1, q = L >= 0 && L !== p.i ? st.ps[L] : null; if (b.bump && q && q.inv <= 0 && q.stun <= 0) { const ex = q.x - p.x, ez = q.z - p.z, e = hyp(ex, ez); if (e < 2.6 && e > 0.7) { I.x = ex / e; I.y = ez / e; I.pa = 1; b.dT = 1.2 + r() * 2; return; } } if (d > 3.2 && r() < 0.25 + b.skill * 0.5) { I.pa = 1; b.dT = 1 + r(); } }
      else if (g.ph === 'mix' && b.agg > 0.7) { b.dT = 0.8 + r() * 1.5; for (const q of st.ps) { if (q === p || q.inv > 0) continue; const ex = q.x - p.x, ez = q.z - p.z, e = hyp(ex, ez); if (e < 2.2 && e > 0.7 && r() < 0.35) { I.x = ex / e; I.y = ez / e; I.pa = 1; b.dT = 4 + r() * 5; break; } } }
    };
    return game;
  },
  // 選單上的樣子：師傅自己一直藏、一直洗牌、一直切
  preview(V) {
    const GL = V.GL; if (!GL?.Scene) return null; const { hw, hd } = SIZE(4), ps = [{ i: 0, bot: true }]; let seed = 11; const rng = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }, game = this.make({ ps, rng, secs: 1e9, pads() {} }), st = game.st, g = st.g, sc = new GL.Scene({ hw, hd, zr: g.zr, zp: g.zp, pw: PW, pd: PD, fx: V.fx, players: 1 }); V.root.add(sc.g); let acc = 0;
    return { update(dt, t) { acc = Math.min(0.2, acc + dt); while (acc > 0) { game.warm(1 / 60); acc -= 1 / 60; for (const e of st.ev) if (e.k === 'gcut') sc.cutAt(e.j); else if (e.k === 'gfeve') sc.burst(e.x); st.ev.length = 0; } sc.crowns.set(0, null); sc.crowns.flush(); sc.update(dt, t, g); }, dispose() { V.root.remove(sc.g); sc.dispose(); } };
  },
  // 畫面：把模擬的狀態交給 Scene；猜對的毛孩頭上戴紙皇冠
  view(V, game) {
    const GL = V.GL; if (!GL?.Scene) return null; const { T, U } = V, st0 = game.st, g0 = st0.g, N = st0.ps.length, sc = new GL.Scene({ hw: g0.hw, hd: g0.hd, zr: g0.zr, zp: g0.zp, pw: g0.pw, pd: g0.pd, fx: V.fx, colorOf: V.colorOf, players: N }); V.root.add(sc.g); const a = new T.Vector3(), b = new T.Vector3(), ck = st0.ps.map(() => 0), ct = st0.ps.map(() => 9), ext = st0.ps.map(() => ({ mood: null, tag: true })), sad = st0.ps.map(() => 0), face = st0.ps.map(() => PI); let zoom = 0; const F = this.cam(N).f;
    return {
      update(st, dt, ph, evs) {
        const g = st.g, t = V.time(); for (const e of evs || []) {
          if (e.k === 'gcut') sc.cutAt(e.j); else if (e.k === 'gbirds') sc.fly(e.kind, e.d); else if (e.k === 'gfeve') { sc.burst(e.x); V.pop(e.x, 3.5, g.zt + 0.6, 'La fève !', 'big'); zoom = 1; } else if (e.k === 'gwin') { ct[e.p] = 0; V.fx.ring(e.x, e.z, '#ffd23f', 1.5); if (st.live) V.pop(e.x, 2.3, e.z, '+' + e.n, 'big'); } else if (e.k === 'gmiss') sad[e.p] = 1.1; else if (e.k === 'glock') zoom = 0.5;
        }
        sc.update(dt, t, g); const won = g.ph === 'rev' && g.open;
        for (let i = 0; i < N; i++) { // 紙皇冠：從上面掉下來戴上，跟著頭歪；沒有連續猜對就在下一次揭曉時收掉
          const A = V.actor(i), p = st.ps[i]; ct[i] += dt; sad[i] = Math.max(0, sad[i] - dt); ck[i] = U.damp(ck[i], g.crown[i] ? 1 : 0, g.crown[i] ? 16 : 12, dt); if (!A?.on) { sc.crowns.set(i, null, a, 0, 0); continue; } const mood = won && g.res[i] > 0 ? 'cheer' : sad[i] > 0 && p.spd < 0.1 ? 'sad' : null; face[i] = mood === 'cheer' ? U.angDamp(face[i], 0, 11, dt) : p.yaw; if (mood === 'cheer') ext[i].yaw = face[i]; else delete ext[i].yaw; /* 猜對的人轉過來面對鏡頭歡呼，才看得到臉 */ const j = g.on[i], tag = !(j >= 0 && ((g.ph === 'rev' && !(g.open && sc.cnt[j] < 3)) || (g.ph === 'pick' && sc.cnt[j] > 2))); ext[i].mood = mood; ext[i].tag = tag; A.ext = mood || !tag ? ext[i] : null; /* 切餅的時候、墊子上擠了三個人以上：收掉名牌，才不會疊成一堆擋住餅（認圓環和領巾的顏色） */ if (ck[i] < 0.02) { sc.crowns.set(i, null, a, 0, 0); continue; }
          A.pet.anchor('head', b); A.pet.anchor('crown', a); b.subVectors(a, b).normalize(); const dr = Math.max(0, 1 - ct[i] / 0.32); a.addScaledVector(b, -0.055); a.y += dr * dr * 1.6; sc.crowns.set(i, a, b, (mood === 'cheer' ? face[i] : p.yaw) + dr * 5, 0.92 * ck[i] * (1 + 0.25 * Math.max(0, 0.5 - ct[i]))); A.lift = 0.18 * ck[i]; }
        sc.crowns.flush(); zoom = U.damp(zoom, 0, 2.6, dt); const d = V.stage.dir; if (!d.a) d.f = F * (1 - 0.03 * zoom);
      },
      dispose() { V.root.remove(sc.g); sc.dispose(); for (let i = 0; i < N; i++) { const A = V.actor(i); if (A) { A.ext = null; A.lift = 0; } } },
    };
  },
};
