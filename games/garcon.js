// 咖啡廳端盤賽（La course des garçons de café）：到吧台拿托盤，送到舉手的那一桌。推到底跑得快，可是托盤會晃——晃過頭就掉一樣。
// 晃動值 0～1（g.sh）：跑太快、急轉、急停、被撞都會加，走慢一點或按住 A（穩住）會降。過 0.55 東西開始滑，到 1 掉一樣、退回 0.5。
// 上桌：還在的每樣 +1，三樣都在是「Parfait !」再 +1，送得快再 +1。掉光了就回吧台重拿。最後 15 秒是大單：四樣，全到再 +3。
import { makeGame } from '../core/game.js';

const KINDS = [['cafe', '咖啡'], ['croissant', '可頌'], ['jus', '果汁'], ['tarte', '草莓塔']]; // 托盤上的東西，順序跟 core/garconkit.js 的 ITEMS 一樣
const TR = 1.0, BODY = 0.43, SERVE = 1.95, WARN = 0.55, V = 0.7, VB = 0.86, hyp = Math.hypot; // 桌子（連椅子、客人）的半徑、毛孩身體、離桌子中心多近就上桌、開始滑的晃動值、端著托盤、空手的最高速度倍率
const SIZE = n => (n <= 4 ? { hw: 8.5, hd: 5.4 } : n <= 6 ? { hw: 9.5, hd: 5.8 } : { hw: 10.5, hd: 6.3 }), BAR = n => SIZE(n).hw * (n <= 4 ? 0.6 : 0.68); // BAR：吧台的半長
// 圓桌排三列、前後錯開（走道至少兩隻毛孩寬），北邊留一整條給吧台
const ROWS = { 5: [2, 1, 2], 6: [2, 2, 2], 7: [2, 3, 2], 8: [3, 2, 3], 9: [3, 3, 3], 10: [3, 4, 3], 11: [4, 3, 4], 12: [4, 4, 4] };
function tablesOf(n) {
  const { hw, hd } = SIZE(n), R = ROWS[4 + n], out = [], big = Math.max(...R), gap = Math.min(5.6, (2 * hw - 5) / Math.max(1, big - 1)), z0 = -hd + (n <= 4 ? 3.6 : 4.05), z1 = hd - (n <= 4 ? 1.5 : 1.35); /* z0：北排桌子離吧台夠遠，中間才有一條走道 */
  R.forEach((c, r) => { const same = R[0] === R[1] && R[1] === R[2], off = same ? (r % 2 ? 0.2 : -0.2) * gap : 0; for (let i = 0; i < c; i++) out.push([(i - (c - 1) / 2) * gap + off, z0 + ((z1 - z0) * r) / 2]); }); return out;
}
const DIR = ['下', '右下', '右', '右上', '上', '左上', '左', '左下'], dirOf = (dx, dz) => DIR[((Math.round(Math.atan2(dx, dz) / (Math.PI / 4)) % 8) + 8) % 8];

export default {
  id: 'garcon', name: '咖啡廳端盤賽', tag: '又快又穩送上桌', fr: 'La course des garçons de café', scene: 'fete', wear: 'garcon', kit: 'GC', a: 'none', secs: 60, time: 'morning', music: 'musette', noB: true, pops: false,
  how: '到吧台拿托盤，送到插著你的旗子那一桌，跑太猛東西會掉',
  keys: ['穩住', '按住：慢下來，托盤不晃'], stick: '推一半最穩，推到底最快', sayAt: 'left', clockAt: 'right', legend: [['tray', '到吧台拿托盤'], ['flagtable', '送到你的旗子'], ['steady', '晃了就按住 A']],
  size: SIZE, bar: BAR, tables: tablesOf, kinds: KINDS, TR,
  arena: n => { const { hw, hd } = SIZE(n), clear = []; for (let x = -BAR(n) - 2; x <= BAR(n) + 2.01; x += 1.5) clear.push([x, -hd - 1.6, 1.7]); return { shape: 'rect', hw, hd, floor: 'none', edge: 'fence', clear }; }, /* 觀眾讓開吧台和店面 */
  lineup: { shape: 'rect', hw: 8, hd: 4.8, floor: 'stone', edge: 'fence' },
  cam: n => { const { hw, hd } = SIZE(n), k = Math.max(hw / 10, hd / 6), a = 0.77, D = 28.8 * k; return { p: [0, D * Math.sin(a), -0.5 * k + D * Math.cos(a)], l: [0, 0, -0.5 * k], f: 32, focus: 26.5 * k, range: 19 * k, dof: 0.3 }; }, // 俯角 44 度：比一般陡一點，桌子和客人才不會擋住後面的毛孩
  awards: [{ k: 'parfait', t: '金牌服務生', w: v => `一樣都沒掉 ${v} 次`, min: 4 }, { k: 'spill', t: '杯子剋星', w: v => `打破 ${v} 樣`, min: 5 }],
  ev: {
    gload(e, H) { H.play('trayload'); H.play('bell2', { v: 0.5 }); H.fx(e.p, 'tap', e.no + ' 號桌'); },
    gwarn(e, H) { H.play('clink', { p: 0.95 + e.v * 0.25, v: 0.7 }); H.fx(e.p, 'tap'); },
    gbump(e, H) { H.play('clink', { v: 0.6 }); H.fx(e.p, 'tap'); },
    gdrop(e, H) { H.play('crash'); H.fx(e.p, 'hit', e.left ? '掉了一樣' : '全掉光了'); },
    gserve(e, H) { H.play('serve', { p: e.ok ? 1.12 : 1 }); H.fx(e.p, 'good', '+' + e.n); },
  },
  make(env) {
    const n = env.ps.length, mod = this, r = env.rng, { hw, hd } = SIZE(n), bw = BAR(n), TB = tablesOf(n), LOAD = n <= 4 ? 1.4 : 1.0; let g, sim, st; /* LOAD：在吧台裝一盤要幾秒（人少走道空，裝久一點，平均金幣才跟人多的時候差不多） */
    const atBar = p => p.z < -hd + 1.25 && Math.abs(p.x) < bw + 0.3;
    const want = []; // 每個人的第 k 單要走差不多遠：大家共用同一串距離，誰都不會老是分到遠的桌子
    const order = p => {
      const i = p.i, k = g.cnt[i]++; while (want.length <= k) want.push(6.5 + r() * (hw - 1)); let b = -1, bs = 1e9;
      TB.forEach(([x, z], t) => { if (g.tb[t].p >= 0 || t === g.last[i]) return; let s = Math.abs(hyp(x - p.x, z - p.z) - want[k]) + r() * 1.6 + (g.tb[t].busy > 0 ? 2.5 : 0); for (const o of g.tb) if (o.p >= 0 && hyp(o.x - x, o.z - z) < 4.2) s += 1; if (s < bs) { bs = s; b = t; } });
      g.to[i] = g.last[i] = b; g.tb[b].p = i; g.ot[i] = 0; g.far[i] = hyp(TB[b][0] - p.x, TB[b][1] - p.z);
    };
    const load = p => { const i = p.i; g.tray[i] = st.fin ? [0, 1, 2, 3] : [0, 1, 2]; g.full[i] = g.tray[i].length; g.sh[i] = 0; g.ld[i] = 0; order(p); sim.ev('gload', { p: i, x: p.x, z: p.z, t: g.to[i], no: g.to[i] + 1, m: g.full[i] }); };
    const clear = i => { const t = g.to[i]; if (t >= 0) g.tb[t].p = -1; g.to[i] = -1; g.tray[i] = []; g.sh[i] = 0; };
    const drop = p => { const i = p.i, T = g.tray[i], kd = T.splice(Math.floor(r() * T.length), 1)[0]; g.sh[i] = 0.5; g.spill[i]++; g.dt[i] = 0; sim.ev('gdrop', { p: i, x: p.x, z: p.z, kd, left: T.length }); if (!T.length) { clear(i); g.lost[i] = 1.6; } };
    const serve = p => {
      const i = p.i, T = g.tray[i], t = g.to[i], big = g.full[i] > 3, ok = T.length === g.full[i], quick = g.ot[i] < 0.9 + g.far[i] / 3.4, v = T.length + (ok ? (big ? 3 : 1) : 0) + (quick ? 1 : 0);
      if (ok) g.parf[i]++; g.serv[i]++; sim.give(p, v, 'serve'); sim.ev('gserve', { p: i, x: p.x, z: p.z, t, items: T.slice(), ok: ok ? 1 : 0, quick: quick ? 1 : 0, n: v }); g.tb[t].busy = 4.5; clear(i);
    };
    const bump = (p, v) => { const i = p.i; if (g.bt[i] > 0) return; g.bt[i] = 0.7; if (!g.tray[i].length) return; g.sh[i] += v; sim.ev('gbump', { p: i, x: p.x, z: p.z }); };
    // 推離桌子；晃動值照「這一格速度變了多少」算，所以撞到桌子、急停、急轉都會晃
    const body = (p, dt) => {
      const i = p.i; for (const [x, z] of TB) { const dx = p.x - x, dz = p.z - z, d = hyp(dx, dz) || 1e-4, m = TR + BODY; if (d >= m) continue; const nx = dx / d, nz = dz / d; p.x = x + nx * m; p.z = z + nz * m; const vn = p.vx * nx + p.vz * nz; if (vn < 0) { p.vx -= nx * vn; p.vz -= nz * vn; } }
      const vm = 5.6 * V, s = hyp(p.vx, p.vz) / vm, s0 = hyp(g.vx[i], g.vz[i]) / vm; if (g.tray[i].length) {
        let q = g.sh[i]; const calm = !!p.in.a && p.stun <= 0; let turn = 0; if (s > 0.15 && s0 > 0.15) { turn = Math.abs(Math.atan2(p.vx * g.vz[i] - p.vz * g.vx[i], p.vx * g.vx[i] + p.vz * g.vz[i])); } const k = calm ? 0.35 : 1;
        q += (turn * 0.14 * Math.min(1, s0) * smooth01((s0 - 0.35) / 0.4) + Math.max(0, Math.abs(s - s0) - 0.3 * dt) * (s > s0 ? 0.13 : 0.09)) * k;
        if (calm) q -= 0.95 * dt; else if (s > 0.62) q += 0.40 * dt * (s - 0.62) / 0.38; else q -= dt * (0.05 + 0.34 * (0.62 - s) / 0.62);
        g.sh[i] = Math.max(0, q);
      } g.vx[i] = p.vx; g.vz[i] = p.vz;
    };
    const run = dt => { const o = st.tick = ((st.tick || 0) + 1) % n; for (let q = 0; q < n; q++) body(st.ps[(q + o) % n], dt); for (const t of g.tb) t.busy = Math.max(0, t.busy - dt); };
    const game = makeGame(env, mod, { shape: 'rect', hw, hd, edge: 'wall', a: 'none', items: false, boxes: 0 }, {
      init(s) {
        sim = s; st = s.st; const z = () => st.ps.map(() => 0); g = { tray: st.ps.map(() => []), full: z(), sh: z(), to: st.ps.map(() => -1), last: st.ps.map(() => -1), ot: z(), far: z(), ld: z(), dt: z(), bt: z(), wt: z(), lost: z(), cnt: z(), vx: z(), vz: z(), parf: z(), spill: z(), serv: z(), tb: TB.map(([x, z2]) => ({ x, z: z2, p: -1, busy: 0 })) };
        const base = Math.floor(r() * n); st.ps.forEach((p, i) => { const k = (i + base) % n; p.x = ((k + 0.5) / n - 0.5) * 2 * bw; p.z = -hd + 1.75; p.yaw = 0; p.sx = p.x; p.sz = p.z; }); return g; // 一開始大家排在吧台前
      },
      warm(dt) { run(dt); },
      start() { for (const a of [g.sh, g.ot, g.ld, g.parf, g.spill, g.serv, g.cnt, g.lost]) a.fill(0); st.ps.forEach((_, i) => clear(i)); },
      on: { mod: p => (g.tray[p.i].length ? V * (p.in.a ? 0.5 : 1) : VB), touch(a, b) { const v = hyp(a.vx - b.vx, a.vz - b.vz); if (v > 1.2) { bump(a, 0.35); bump(b, 0.35); } } },
      update(dt) {
        run(dt); if (!st.live) return; const o = st.tick;
        for (let q = 0; q < n; q++) {
          const p = st.ps[(q + o) % n], i = p.i; g.bt[i] = Math.max(0, g.bt[i] - dt); g.lost[i] = Math.max(0, g.lost[i] - dt); g.dt[i] += dt;
          if (!g.tray[i].length) { if (atBar(p)) { g.ld[i] += dt; if (g.ld[i] >= LOAD) load(p); } else g.ld[i] = Math.max(0, g.ld[i] - dt * 2); continue; }
          g.ot[i] += dt; const t = g.tb[g.to[i]]; if (hyp(p.x - t.x, p.z - t.z) < SERVE) { serve(p); continue; }
          if (g.sh[i] >= 1) { drop(p); continue; }
          if (g.sh[i] > WARN) { g.wt[i] -= dt; if (g.wt[i] <= 0) { g.wt[i] = 0.46 - 0.24 * (g.sh[i] - WARN) / (1 - WARN); sim.ev('gwarn', { p: i, v: g.sh[i] }); } } else g.wt[i] = 0;
        }
      },
      bot(p, dt, pre) { think(p, dt, pre); },
      hud() { const extra = g.tray.map(T => (T.length ? `{tray}${T.length}` : '')); if (st.fin && st.secs - st.t > 11.5) return { say: '大單！四樣全到 +7', tone: 'gold', pic: 'tray', extra }; return { say: st.t < 3.5 ? '到吧台拿托盤！' : '', extra }; },
      pad(p) {
        const i = p.i, T = g.tray[i], o = { a: '穩住', ai: 'steady' }; if (g.lost[i] > 0) return { ...o, tone: 'danger', note: '掉光了！回吧台重拿' }; if (!T.length) return { ...o, pic: 'tray', note: g.ld[i] > 0 ? '裝托盤中…' : '到上面的吧台拿托盤' };
        const t = g.tb[g.to[i]]; return { ...o, an: T.length, meter: Math.min(1, g.sh[i]), pic: 'flagtable', tone: g.sh[i] > WARN ? 'warn' : '', note: `${g.to[i] + 1} 號桌，往${dirOf(t.x - p.x, t.z - p.z)}` };
      },
      /* an：A 鍵上的數字＝托盤上還剩幾樣 */
      score() { return { parfait: g.parf.slice(), spill: g.spill.slice(), served: g.serv.slice() }; },
    });

    // ───────── 電腦：繞過桌子、讓開別人，端盤子多快、多晃才肯穩住照個性 ─────────
    function think(p, dt, pre) {
      const I = p.in, i = p.i, b = (p.bot ||= { skill: 0.02 + r() * 0.96, pace: 0.66 + r() * 0.34, side: r() < 0.5 ? 1 : -1, x: p.x, dx: 0, dz: 0, calm: 0, wait: r() * 0.4, st: 0, sk: 0 }); I.a = false; if (p.stun > 0) { I.x = I.y = 0; return; }
      const has = g.tray[i].length > 0; if (pre || !st.live) { I.x = I.y = 0; return; }
      if (has !== b.has) { b.has = has; b.wait = has ? 0.1 + (1 - b.skill) * 0.5 * r() : 0.1 + (1 - b.skill) * (1.4 + 3.6 * r()); /* 慢的人慢在上完桌之後，不要拿著托盤杵在吧台前擋路 */ if (!has) { let bs = -1e9; for (let q = 0; q < 7; q++) { const x = Math.max(-bw + 0.4, Math.min(bw - 0.4, p.x + (r() - 0.5) * 9)); let d = 3; for (const o of st.ps) if (o !== p) d = Math.min(d, Math.abs((o.z < -hd + 2 ? o.x : o.bot?.x ?? 99) - x)); const s = d - Math.abs(x - p.x) * 0.25; if (s > bs) { bs = s; b.x = x; } } } /* 吧台挑一個人少的位置 */ b.pn = Math.min(1, b.pace + (r() - 0.5) * 0.2); } b.wait -= dt; if (b.wait > 0) { I.x = I.y = 0; return; }
      let tx, tz, skip = -1; if (has) { const t = g.tb[g.to[i]]; tx = t.x; tz = t.z; skip = g.to[i]; } else { tx = b.x; tz = -hd + 0.75; if (atBar(p)) { I.x = I.y = 0; if (p.z > -hd + 0.95) I.y = -0.3; return; } }
      let dx = tx - p.x, dz = tz - p.z; const D = hyp(dx, dz) || 1; dx /= D; dz /= D;
      let near = 1e9; for (let t = 0; t < TB.length; t++) { if (t === skip) continue; const ex = TB[t][0] - p.x, ez = TB[t][1] - p.z, al = ex * dx + ez * dz; if (al < 0 || al > Math.min(D, 4.2) || al > near) continue; const la = ex * dz - ez * dx, m = TR + BODY + 0.22; if (Math.abs(la) > m) continue; near = al; /* 前面有桌子擋著：往切線那一邊偏 */ const d = hyp(ex, ez) || 1, a = Math.asin(Math.min(1, m / d)), c = Math.cos(a), q = Math.sin(a), A = [(ex / d) * c - (ez / d) * q, (ex / d) * q + (ez / d) * c], B = [(ex / d) * c + (ez / d) * q, -(ex / d) * q + (ez / d) * c], k = A[0] * dx + A[1] * dz - B[0] * dx - B[1] * dz + (b.tab === t ? b.side * 0.3 : 0); b.side = Math.abs(k) < 0.05 ? b.side : k > 0 ? 1 : -1; b.tab = t; [b.ax, b.az] = b.side > 0 ? A : B; }
      if (near < 1e9) { const wx = p.x + b.ax * 1.2, wz = p.z + b.az * 1.2; if (Math.abs(wx) > hw - 0.3 || Math.abs(wz) > hd - 0.3) { b.side = -b.side; b.tab = -1; } dx = b.ax; dz = b.az; }
      for (const q of st.ps) { if (q === p || q.out) continue; const ex = p.x - q.x, ez = p.z - q.z, d = hyp(ex, ez); if (d > 1.9 || d < 1e-3) continue; const w = (1.9 - d) * 0.9 * (0.4 + b.skill * 0.6); dx += (ex / d) * w - (ez / d) * w * 0.35; dz += (ez / d) * w + (ex / d) * w * 0.35; }
      const m = hyp(dx, dz) || 1; dx /= m; dz /= m; const f = 1 - Math.exp(-dt * (has ? 9 : 14)); b.dx += (dx - b.dx) * f; b.dz += (dz - b.dz) * f; const h = hyp(b.dx, b.dz) || 1;
      let v = 1; if (has) { const lim = 0.58 + (1 - b.skill) * 0.55; /* 晃到多少才肯慢下來（手不穩的人太晚） */ if (g.sh[i] > lim) b.calm = 0.25 + r() * 0.3; b.calm -= dt; if (b.calm > 0) { if (b.skill > 0.45) I.a = true; else v = 0.45; } else v = b.pn; }
      I.x = (b.dx / h) * v; I.y = (b.dz / h) * v; b.st = hyp(p.vx, p.vz) < 0.4 ? b.st + dt : 0; if (b.st > 0.5) { b.st = 0; b.side = -b.side; const q = b.dx; b.dx = -b.dz * b.side; b.dz = q * b.side; } /* 卡住了：換一邊繞 */
    }
    return game;
  },
  // 選單上的樣子：坐滿客人的咖啡座，幾桌插著旗子、幾桌已經上好菜
  preview(V) {
    const GC = V.GC; if (!GC?.Terrasse) return null; const { hw, hd } = SIZE(4), TB = tablesOf(4), ter = new GC.Terrasse({ hw, hd, bar: BAR(4) }), tb = new GC.Tables(TB, [BOSS, 0.25, -hd - 1.45]), P = new GC.Things(), C = new GC.Cards(), G = new GC.Ground(), all = [ter, tb, P, C, G]; for (const o of all) V.root.add(o.g); const wave = TB.map((_, i) => (i % 2 ? 0 : 1)), gd = []; TB.forEach(([x, z], i) => { if (wave[i]) gd.push({ x, z, r: 1.55, ring: 1, color: V.colorOf(i / 2) }); });
    return { update(dt, t) { ter.update(dt, t, { call: 1 }); tb.update(dt, t, { wave, busy: 1 }); P.begin(); C.begin(); TB.forEach(([x, z], i) => { if (wave[i]) C.flag(x, GC.TABLE_Y, z, 1, i, V.colorOf(i / 2)); else [0, 1, 2].forEach(k => P.item(k, x + PUT[k][0], GC.TABLE_Y, z + PUT[k][1], 1.2)); }); P.end(); C.end(); G.draw(gd); }, dispose() { for (const o of all) o.dispose(); } };
  },
  // 畫面：咖啡座、每個人的托盤、桌上的旗子、上桌和打翻
  view(V, game) {
    const GC = V.GC; if (!GC?.Terrasse) return null; const U = V.U, n = game.st.ps.length, { hw, hd } = SIZE(n), TB = tablesOf(n), ter = new GC.Terrasse({ hw, hd, bar: BAR(n) }), tb = new GC.Tables(TB, [BOSS, 0.25, -hd - 1.45]), P = new GC.Things(), C = new GC.Cards(), G = new GC.Ground(), A = new GC.Arrows(), B = new GC.Bits(), all = [ter, tb, P, C, G, A, B]; for (const o of all) V.root.add(o.g);
    const NT = TB.length, trays = game.st.ps.map((_, i) => new GC.Tray(i * 1.7)), v = new V.T.Vector3(), w = new V.T.Vector3(), fl = new Array(NT).fill(0), who = new Array(NT).fill(-1), joy = new Array(NT).fill(0), wave = new Array(NT).fill(0), on = TB.map(() => []), fall = [], pud = [], gd = [], ar = [];
    return {
      update(st, dt, ph, evs) {
        const g = st.g, t = V.time(), live = ph === 'play'; gd.length = ar.length = 0; let call = 0;
        for (const e of evs || []) {
          const p = st.ps[e.p], a = V.actor(e.p), T1 = trays[e.p], c = T1 && V.colorOf(e.p);
          if (e.k === 'gload') T1.load(g.tray[e.p].slice(), [p.x, ter.barY, ter.barZ]);
          else if (e.k === 'gdrop') { const q = T1.take(e.kd); if (q) { T1.where(q, v); const an = Math.atan2(v.x - p.x, v.z - p.z); fall.push({ kd: e.kd, x: v.x, y: v.y, z: v.z, vx: Math.sin(an) * 1.5 + p.vx * 0.35, vz: Math.cos(an) * 1.5 + p.vz * 0.35, vy: 1.7, t: 0, rx: 0 }); } V.pop(p.x + 0.7, 1.5, p.z, e.left ? 'Oups !' : 'Oh là là !', 'bad'); }
          else if (e.k === 'gserve') {
            on[e.t].length = 0; for (const kd of e.items) { const q = T1.take(kd); if (!q) continue; T1.where(q, v); on[e.t].push({ kd, x0: v.x, y0: v.y, z0: v.z, x: TB[e.t][0] + PUT[kd][0], z: TB[e.t][1] + PUT[kd][1], t: -on[e.t].length * 0.09 }); } T1.l.length = 0; joy[e.t] = 2.2; const x = TB[e.t][0], z = TB[e.t][1];
            V.pop(x, 2.35, z, e.ok ? 'Parfait ! +' + e.n : '+' + e.n, e.ok ? 'big' : ''); if (e.ok) { V.fx.pop(x, 1.3, z, '#ffd23f', 18, { v: 3 }); V.fx.ring(x, z, c, 2.2); } V.fx.pop(p.x, 1.6, p.z, '#ffc61a', 6, { v: 2 });
          } else if (e.k === 'gbump') V.fx.pop(p.x, 1.3, p.z, '#fff3dc', 6, { v: 2 });
        }
        P.begin(); C.begin();
        st.ps.forEach((p, i) => {
          const a = V.actor(i); if (!a || !a.on) return; const has = g.tray[i].length > 0, up = has || (live && g.ld[i] > 0.25); if (live && !has) call = 1; a.ext = up ? { tray: true } : null; if (!up) { trays[i].k = 0; trays[i].px = null; a.lift = 0; return; }
          a.pet.anchor('tray', v); trays[i].draw(P, C, v, p.yaw, has ? g.sh[i] : 0, dt, t); if (has && g.sh[i] > 0.46) { C.shake(v.x, v.y + 0.2, v.z, Math.min(1, g.sh[i])); if (g.sh[i] > WARN) C.alert(v.x + (v.x < a.top.x ? -0.24 : 0.24), v.y + 0.12, v.z, g.sh[i]); /* 往托盤外側讓一點，不要被名牌蓋住 */ }
          if (has && g.to[i] >= 0) { const T2 = TB[g.to[i]], dx = T2[0] - p.x, dz = T2[1] - p.z, d = Math.hypot(dx, dz) || 1; ar.push({ x: a.top.x + (dx / d) * 0.12 * Math.sin(t * 7), y: a.top.y + 0.3, z: a.top.z + (dz / d) * 0.12 * Math.sin(t * 7), yaw: Math.atan2(dx, dz), color: V.colorOf(i) }); a.lift = 0.42; } else a.lift = 0;
        });
        for (let k = 0; k < NT; k++) { // 每一桌：旗子、招手、桌上的東西
          const T1 = g.tb[k], [x, z] = TB[k]; if (T1.p >= 0) who[k] = T1.p; fl[k] = Math.max(0, Math.min(1, fl[k] + (T1.p >= 0 ? dt * 4 : -dt * 6))); wave[k] = T1.p >= 0 ? 1 : 0; joy[k] = Math.max(0, joy[k] - dt); if (fl[k] > 0.01) { C.flag(x, GC.TABLE_Y, z, fl[k], k, V.colorOf(who[k])); gd.push({ x, z, r: 1.5 * U.back(fl[k]), ring: 1, a: fl[k], color: V.colorOf(who[k]) }); } else C.plate(x - 0.33, GC.TABLE_Y + 0.16, z + 0.32, 1, k);
          const L = on[k]; for (const q of L) { q.t += dt; const u = U.sat(q.t / 0.32), s = 1.2 * (T1.busy <= 0 ? 1 - U.sat((q.t - 4.4) * 3) : 1), b = q.t > 0.32 ? Math.exp(-(q.t - 0.32) * 9) * Math.cos((q.t - 0.32) * 25) * 0.3 : 0; if (s <= 0.01) continue; P.item(q.kd, U.lerp(q.x0, q.x, u), U.lerp(q.y0, GC.TABLE_Y, u) + 1.6 * u * (1 - u), U.lerp(q.z0, q.z, u), s, { sq: b, ry: q.kd }); if (q.kd === 0 && u >= 1) C.steam(q.x, GC.TABLE_Y + 0.24, q.z, s, k); } if (L.length && L[0].t > 5) L.length = 0;
        }
        for (let k = fall.length - 1; k >= 0; k--) { const q = fall[k], h = Math.min(dt, 0.05); q.t += h; q.vy -= 13 * h; q.x += q.vx * h; q.y += q.vy * h; q.z += q.vz * h; q.rx += 7 * h; if (q.y <= 0.05) { B.crash(q.kd, q.x, q.z); V.fx.dust(q.x, 0.05, q.z, 4, { v: 1.4, s: 0.1 }); if (q.kd !== 1) pud.push({ x: q.x, z: q.z, ph: q.x * 3 + 20, color: ['#6b3a1e', '', '#ff9a1c', '#ff8a94'][q.kd], t: 0, R: q.kd === 3 ? 0.36 : 0.56 }); fall.splice(k, 1); continue; } P.item(q.kd, q.x, q.y, q.z, 1.14, { rx: q.rx, rz: q.rx * 0.6, dry: true }); }
        for (let k = pud.length - 1; k >= 0; k--) { const q = pud[k]; q.t += dt; if (q.t > 4.5) { pud.splice(k, 1); continue; } gd.push({ x: q.x, z: q.z, ph: q.ph, color: q.color, r: q.R * U.easeOut(q.t * 5), a: 1 - U.smooth(3.2, 4.5, q.t) }); }
        ter.update(dt, t, { call }); tb.update(dt, t, { wave, happy: joy.map(q => (q > 0 ? 1 : 0)), busy: evs?.some(e => e.k === 'gload') ? 1 : Math.max(0, Math.sin(t * 0.6)) > 0.8 ? 1 : 0 }); P.end(); C.end(); G.draw(gd); A.draw(ar); B.update(dt);
      },
      dispose() { for (const o of all) o.dispose(); for (let i = 0; i < n; i++) { const a = V.actor(i); if (a) { a.ext = null; a.lift = 0; } } },
    };
  },
};
const BOSS = 0.15, PUT = [[-0.27, 0.06], [0.24, 0.02], [0, 0.3], [0.02, -0.2]]; // 老闆娘站在吧台的哪裡；上桌時四樣東西放在桌上的位置
const smooth01 = t => { t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); };
