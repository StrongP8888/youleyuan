// 松露獵人（La chasse aux truffes）：秋天的橡樹林。松露埋在落葉底下，大螢幕上看不到——答案在每個人自己的手機上：香味表越滿就是越近。
// 走一走看它變強還是變弱，滿了就按 A 挖（原地 0.7 秒，被撞會中斷）。別人看得到的只有你頭上的記號（… ♪ ! !! 星星）和貼著地的鼻子，所以會有人衝過來搶。
// 野豬每十幾秒衝過去一次：被撞到掉金幣，但是牠也會把沿路的松露拱出來，誰都能撿。
import { makeGame } from '../core/game.js';

const hyp = Math.hypot, TAU = Math.PI * 2, PI = Math.PI, clamp = (v, a, b) => (v < a ? a : v > b ? b : v), lerp = (a, b, t) => a + (b - a) * t;
const RAD = n => (n <= 4 ? 6.6 : n <= 6 ? 7.2 : 7.8);
const DIG = 0.7, REACH = 0.8, HOLE = 6, WALK = 0.84, BV = 9.2; // 挖多久；腳下多遠挖得到；空洞留多久；走路速度倍率；野豬的速度
export const KIND = { noir: { v: 4 }, diamant: { v: 8 }, geant: { v: 12 } }; // 黑松露、黑鑽（特大、閃亮）、黃金時間的特大松露
// 場上的障礙 [種類, x, z, 半徑]：北邊兩棵大橡樹、三個樹樁、一根長青苔的倒木（三個圓接起來）
export const obstacles = R => [['oak', -0.64 * R, -0.62 * R, 0.72], ['oak', 0.7 * R, -0.54 * R, 0.72], ['stump', -0.46 * R, 0.24 * R, 0.6], ['stump', 0.43 * R, 0.4 * R, 0.52], ['stump', 0.3 * R, -0.2 * R, 0.56], ['log', -0.13 * R - 0.74, -0.42 * R + 0.2, 0.42], ['log', -0.13 * R, -0.42 * R, 0.42], ['log', -0.13 * R + 0.74, -0.42 * R - 0.2, 0.42]];
export const BUSH = [0.13, -0.05, -0.37, -0.5, -0.63, -0.95, 0.88].map(v => v * PI); // 樹叢的方向：野豬從這裡衝出來（不從鏡頭這一側）
const FLY = 13; // 一顆松露埋了幾秒還沒人挖，上面就開始有松露蠅打轉（法國人真的靠這種小蒼蠅找松露）——大螢幕上唯一的線索
const LV = ['沒味道', '有一點香', '香香的', '很香！', '就在腳下！'];
export const levelOf = d => (d <= REACH ? 4 : d <= 1.6 ? 3 : d <= 3 ? 2 : d <= 5 ? 1 : 0); // 香味等級
export const smellOf = d => (d >= 5.4 ? 0 : d > 1.6 ? lerp(0.62, 0, (d - 1.6) / 3.8) : d > REACH ? lerp(0.84, 0.62, (d - REACH) / (1.6 - REACH)) : 1); // 香味表：遠的時候每半格變一點，最後 1.6 格變得很快；挖得到的時候一定是滿格，差一點點時最多八成、還是黃色（滿格、變紅＝可以挖）
const TAP = [0, 1.05, 0.6, 0.36, 0.25]; // 每一級隔幾秒震一下（最密一秒四下）

export default {
  id: 'truffe', name: '松露獵人', tag: '手機越香就越近', fr: 'La chasse aux truffes', scene: 'fete', kit: 'TF', a: 'none', secs: 62, time: ['golden', { az: -58, el: 34, sun: '#ffe8c8', si: 3.05, ri: 0.34, top: '#5b93c4', mid: '#dcc6a0', hor: '#ffdf9c', gnd: '#b98a5a', env: 0.66, fog: '#f0cd95', fd: 0.0066, ex: 1.0, hi: [1.0, 1.0, 0.97], glow: [-150, 12] }], music: 'balade', noB: true, clockAt: 'right', sayAt: 'left', /* 正上方留給山谷裡的村莊 */
  how: '看手機的香味表：越滿就是越近，滿了就挖！',
  keys: ['挖', '香味滿了就挖，挖的時候不能動'], stick: '走走看香味變強還是變弱',
  legend: [['nose', '香味表越滿越近'], ['truffle', '松露 +4，黑鑽 +8'], ['boar', '野豬會撞人，也會拱出松露']],
  awards: [
    { k: 'truf', t: '松露之鼻', w: v => `找到 ${v} 顆松露`, min: 6 },
    { k: 'diamant', t: '黑鑽獵人', w: v => `找到 ${v} 顆黑鑽松露`, min: 1 },
    { k: 'boot', t: '舊靴收藏家', w: v => `挖到 ${v} 隻舊靴子`, min: 2 },
  ],
  hits: { boar: ['被野豬撞飛', 'bonk'], nudge: ['被撞，沒挖成', 'bump'] },
  ev: {
    tfsniff(e, H) { H.fx(e.p, 'tap'); if (e.up) H.play('sniff', { p: e.lv > 3 ? 1.25 : 1, v: 0.5 }); },
    tfdig(e, H) { H.fx(e.p, 'tap'); },
    tfscr(e, H) { H.play('digloop', { v: 0.75, p: 0.94 + 0.05 * (e.p % 3) }); }, // 刨地聲很短，挖的時候重複叫
    tffind(e, H) { H.play('found', { p: e.kd === 'noir' ? 1 : 1.12 }); H.fx(e.p, 'good', e.kd === 'geant' ? '特大松露！+12' : e.kd === 'diamant' ? '黑鑽！+8' : '松露！+4'); if (e.kd !== 'noir') { H.flash(0.24, [1, 0.85, 0.35]); H.shake(0.25); } },
    tfempty(e, H) { H.play('back', { v: 0.45 }); H.fx(e.p, 'tap'); },
    tfboot(e, H) { H.play('boot'); H.fx(e.p, 'item', '一隻舊靴子…'); },
    tfwarn(e, H) { H.play('boar'); },
    tfcharge(e, H) { H.play('charge'); H.shake(0.12); },
    tfroot(e, H) { H.play('pop', { v: 0.6, p: 0.8 }); },
    tfgeant(e, H) { H.play('found', { p: 0.75, v: 0.6 }); },
  },
  radius: RAD, obstacles, bush: BUSH,
  cam: n => { const k = (RAD(n) / 6.6) * (n > 6 ? 1.04 : 1); return { p: [0, 12.6 * k, 17.0 * k], l: [0, 0, n > 6 ? 0.75 : -0.3 * k] /* 8 人的計分卡佔滿下緣：場地再往上挪，最南邊的人才不會被蓋住 */, f: 34, focus: 21 * k, range: 21 * k, dof: 0.4 }; },
  cam0: n => { const k = RAD(n) / 6.6; return { p: [-9 * k, 4.6 * k, 15 * k], l: [0, 0.4, -5], f: 38, focus: 17 * k, range: 26, dof: 0.35 }; },
  arena: () => ({ shape: 'none' }),
  lineup: { shape: 'rect', hw: 8, hd: 4.8, floor: 'stone', edge: 'fence' },
  make(env) {
    const n = env.ps.length, mod = this, r = env.rng, R = RAD(n), OB = obstacles(R); let g, sim, st;
    const want = () => 2 + Math.ceil(n / 2) + (st.fin ? 2 : 0), zero = () => env.ps.map(() => 0);
    const off = (x, z, m) => OB.every(o => hyp(o[1] - x, o[2] - z) > o[3] + m); // 離障礙物夠遠
    // ── 松露 ──
    const eff = (t, x, z) => { const d = hyp(t.x - x, t.z - z); return t.k === 'geant' ? d * 0.5 + 0.25 : d; }; // 特大松露的香味範圍加倍（1.1 格內就挖得到）
    const near = (x, z) => { let b = null, bd = 99; for (const t of g.tr) { const d = eff(t, x, z); if (d < bd) { bd = d; b = t; } } return [b, bd]; };
    const bury = kd => { // 埋一顆：比較常在橡樹、樹樁的根旁邊；彼此隔 3 格，不要剛好在人的腳下或剛挖過的洞
      for (let k = 0; k < 60; k++) {
        const ease = k / 60; let x, z; if (r() < 0.55) { const o = OB[Math.floor(r() * 5)], a = r() * TAU, d = o[3] + 0.6 + r() * 1.0; x = o[1] + Math.cos(a) * d; z = o[2] + Math.sin(a) * d; } else { const a = r() * TAU, d = Math.sqrt(r()) * (R - 0.95); x = Math.cos(a) * d; z = Math.sin(a) * d; }
        if (hyp(x, z) > R - 0.9 || !off(x, z, 0.5)) continue; if (g.tr.some(t => hyp(t.x - x, t.z - z) < 3 - ease * 1.6) || st.ps.some(p => hyp(p.x - x, p.z - z) < (kd ? 4.6 : 2.3) - ease * (kd ? 3 : 1.6)) || g.holes.some(h => hyp(h.x - x, h.z - z) < 1.1)) continue;
        const t = { id: st.n++, k: kd || (r() < 0.1 ? 'diamant' : 'noir'), x, z, t: 0 }; g.tr.push(t); return t;
      } return null;
    };
    const pay = (p, kd) => { const v = KIND[kd].v; g.truf[p.i]++; if (kd === 'diamant') g.dia[p.i]++; if (kd === 'noir') sim.give(p, v, 'truffe'); else { p.coins += v; p.got += v; } /* 黑鑽和特大的：畫面自己跳一行字，不走 sim.give */ return v; };
    const dug = p => { // 挖完了
      const [t] = near(p.x, p.z), hit = t && eff(t, p.x, p.z) <= REACH && st.live, hx = hit ? t.x : p.x + Math.sin(p.yaw) * 0.5, hz = hit ? t.z : p.z + Math.cos(p.yaw) * 0.5; p.act = null; g.cd[p.i] = 0.22;
      g.holes.push({ id: st.n++, x: hx, z: hz, t: 0, ok: hit ? 1 : 0 }); if (g.holes.length > 26) g.holes.shift();
      if (hit) { g.tr.splice(g.tr.indexOf(t), 1); g.wait.push(2 + r() * 2); const v = pay(p, t.k); sim.ev('tffind', { p: p.i, x: hx, z: hz, kd: t.k, v }); }
      else if (st.live && r() < 0.12) { g.boot[p.i]++; sim.ev('tfboot', { p: p.i, x: hx, z: hz }); } else sim.ev('tfempty', { p: p.i, x: hx, z: hz });
    };
    // ── 野豬 ──
    const gap = (x0, z0, dx, dz, x, z) => Math.abs((x - x0) * dz - (z - z0) * dx); // 點到直線多遠
    const callBoar = () => { // 從樹叢衝出來，直線穿過場地；盡量往埋著松露的地方衝，繞開樹樁
      let best = null, bs = -1; for (let k = 0; k < 30; k++) { const b = Math.floor(r() * BUSH.length), x0 = Math.cos(BUSH[b]) * (R + 1.7), z0 = Math.sin(BUSH[b]) * (R + 1.7), q = g.tr.length && r() < 0.8 ? g.tr[Math.floor(r() * g.tr.length)] : { x: (r() - 0.5) * R, z: (r() - 0.5) * R }, d = hyp(q.x - x0, q.z - z0); if (d < 3) continue; const dx = (q.x - x0) / d, dz = (q.z - z0) / d; let c = 9; for (const o of OB) c = Math.min(c, gap(x0, z0, dx, dz, o[1], o[2]) - o[3]); if (Math.abs(x0 * dz - z0 * dx) > R * 0.72) continue; const s = Math.min(c, 0.8) + r() * 0.2; if (s > bs) { bs = s; best = { b, x0, z0, dx, dz }; } }
      if (!best) return; const { x0, z0, dx, dz } = best, B = -(x0 * dx + z0 * dz), len = B + Math.sqrt(Math.max(0, B * B - (x0 * x0 + z0 * z0 - (R + 3) ** 2))); g.boar = { id: st.n++, ...best, x: x0, z: z0, len, s: 0, w: 1, v: 0, hit: 0, n: 0 }; sim.ev('tfwarn', { x: x0, z: z0, b: best.b });
    };
    const loose = (t, dx, dz) => { const sd = r() < 0.5 ? 1 : -1, a = Math.atan2(dx, dz) + sd * (0.9 + r() * 0.6), v = 2 + r() * 1.6; g.loose.push({ id: st.n++, k: t.k, x: t.x, z: t.z, y: 0.3, vx: Math.sin(a) * v, vz: Math.cos(a) * v, vy: 6.4, t: 0 }); g.holes.push({ id: st.n++, x: t.x, z: t.z, t: 0, ok: 1 }); sim.ev('tfroot', { x: t.x, z: t.z, kd: t.k }); };
    const boar = (dt, L) => {
      const b = g.boar; if (!b) { g.bt -= dt; if (g.bt <= 0 && st.secs - st.t > 4) { callBoar(); g.bt = 1; } return; }
      if (b.w > 0) { b.w -= dt; if (b.w <= 0) sim.ev('tfcharge', { x: b.x, z: b.z }); return; }
      b.v += (BV - b.v) * (1 - Math.exp(-7 * dt)); b.s += b.v * dt; b.x = b.x0 + b.dx * b.s; b.z = b.z0 + b.dz * b.s;
      for (const p of L) if (g.safe[p.i] <= 0 && hyp(p.x - b.x, p.z - b.z) < 1.12 && p.y < 1) { const sd = (p.x - b.x) * b.dz - (p.z - b.z) * b.dx >= 0 ? 1 : -1; if (sim.hit(p, null, 'boar', { drop: 3, dx: b.dx * 0.8 + b.dz * sd * 0.8, dz: b.dz * 0.8 - b.dx * sd * 0.8, kb: 8, up: 7.2 })) { b.n++; p.inv = 3.6; g.safe[p.i] = 14; } /* 被撞過：站起來後還有兩秒多無敵（會閃），下一隻野豬也不會再撞到同一個人 */ }
      for (let i = g.tr.length - 1; i >= 0; i--) { const t = g.tr[i]; if (hyp(t.x - b.x, t.z - b.z) < 0.95 && hyp(t.x, t.z) < R) { g.tr.splice(i, 1); g.wait.push(3 + r() * 2); loose(t, b.dx, b.dz); } }
      if (b.s > b.len) { g.boar = null; g.bt = (st.fin ? 7.6 : 8.2) + r() * 2.6; }
    };
    const danger = (p, m = 1.7) => { const b = g.boar; if (!b) return 0; const f = (p.x - b.x) * b.dx + (p.z - b.z) * b.dz; return f > -0.6 && gap(b.x0, b.z0, b.dx, b.dz, p.x, p.z) < m ? 1 : 0; }; // 站在野豬要衝過來的線上
    // ── 每一格 ──
    const solid = () => { for (const p of st.ps) { if (p.out) continue; for (const o of OB) { const dx = p.x - o[1], dz = p.z - o[2], m = o[3] + 0.36, d = hyp(dx, dz); if (d < m) { const nx = d > 1e-3 ? dx / d : 0, nz = d > 1e-3 ? dz / d : 1, vn = p.vx * nx + p.vz * nz; p.x = o[1] + nx * m; p.z = o[2] + nz * m; if (vn < 0) { const k = p.stun > 0 ? 1.5 : 1; p.vx -= nx * vn * k; p.vz -= nz * vn * k; } } } const e = hyp(p.x, p.z); if (e > R - 0.4) { p.x *= (R - 0.4) / e; p.z *= (R - 0.4) / e; } } };
    const step = dt => {
      solid(); g.tick++; const L = st.ps.map((_, i) => st.ps[(i + g.tick) % n]); /* 誰先判定：每一格輪流 */
      for (const p of L) { const i = p.i; g.cd[i] = Math.max(0, g.cd[i] - dt); g.safe[i] = Math.max(0, g.safe[i] - dt); if (g.dig[i] > 0) { if (p.stun > 0) { g.dig[i] = 0; sim.ev('tfbreak', { p: i, x: p.x, z: p.z }); continue; } g.scr[i] -= dt; if (g.scr[i] <= 0) { g.scr[i] = 0.16; sim.ev('tfscr', { p: i }); } g.dig[i] -= dt; if (g.dig[i] <= 0) { g.dig[i] = 0; dug(p); } } }
      let w = 0; for (const h of g.holes) { h.t += dt; if (h.t < HOLE) g.holes[w++] = h; } g.holes.length = w;
      return L;
    };
    const smell = dt => { // 每個人現在聞到多少；等級變了、香味表動了就通知手機
      let chg = false; for (const p of st.ps) { const i = p.i, [t, d] = near(p.x, p.z), lv = levelOf(d), old = g.lv[i]; g.src[i] = t ? t.k : ''; g.sm[i] = smellOf(d); g.lv[i] = lv; const q = Math.round(g.sm[i] * 10); if (q !== g.mq[i]) { g.mq[i] = q; chg = true; } g.tap[i] -= dt; if (g.dig[i] > 0 || p.stun > 0) continue; if (lv > old && lv >= 2) g.tap[i] = Math.min(g.tap[i], 0.05); if (lv && g.tap[i] <= 0) { g.tap[i] = TAP[lv]; sim.ev('tfsniff', { p: i, lv, up: lv > (g.top[i] || 0) && lv >= 3 ? 1 : 0 }); g.top[i] = lv; } if (lv < g.top[i]) g.top[i] = lv; }
      g.pc -= dt; if (chg) g.pend = 1; if (g.pend && g.pc <= 0) { g.pend = 0; g.pc = 0.09; env.pads?.(); } /* 主機平常 0.2 秒才更新一次手機：香味表動了就馬上送（只有內容變了的那支會送） */
    };
    const game = makeGame(env, mod, { shape: 'round', r: R, edge: 'wall', a: 'none', items: false, boxes: 0, hitDrop: 1, stun: 0.9 }, {
      init(s) { sim = s; st = s.st; g = { tr: [], loose: [], holes: [], wait: [], boar: null, bt: 9, dig: zero(), cd: zero(), lv: zero(), sm: zero(), mq: zero(), tap: zero(), top: zero(), src: env.ps.map(() => ''), truf: zero(), dia: zero(), boot: zero(), scr: zero(), safe: zero(), tick: 0, pc: 0, pend: 0, big: 0, r: R }; return g; },
      warm: step,
      start() { Object.assign(g, { tr: [], loose: [], holes: [], wait: [], boar: null, bt: 7.5 + r() * 2, big: 0 }); for (const k of ['dig', 'cd', 'lv', 'sm', 'mq', 'tap', 'top', 'truf', 'dia', 'boot', 'scr', 'safe']) g[k].fill(0); for (let k = want(); k > 0; k--) bury(); },
      update(dt) {
        const L = step(dt); if (!st.live) return; for (const t of g.tr) t.t += dt;
        if (st.fin && !g.big) { g.big = 1; const t = bury('geant'); if (t) sim.ev('tfgeant', { x: t.x, z: t.z }); g.wait.push(0.3, 0.8); g.bt = Math.min(g.bt, 5); }
        for (let i = g.wait.length - 1; i >= 0; i--) { g.wait[i] -= dt; if (g.wait[i] <= 0) { g.wait.splice(i, 1); if (g.tr.filter(t => t.k !== 'geant').length < want()) bury(); } }
        boar(dt, L);
        for (let i = g.loose.length - 1; i >= 0; i--) { // 被拱出來的松露：先飛一下，落地後碰到就是你的
          const q = g.loose[i]; q.t += dt; if (q.y > 0 || q.vy > 0) { q.vy -= 18 * dt; q.y += q.vy * dt; if (q.y <= 0) { q.y = 0; q.vy = q.vy < -3 ? q.vy * -0.4 : 0; } } q.x += q.vx * dt; q.z += q.vz * dt; const f = Math.exp(-(q.y > 0 ? 0.8 : 5) * dt); q.vx *= f; q.vz *= f; const e = hyp(q.x, q.z); if (e > R - 0.8) { q.x *= (R - 0.8) / e; q.z *= (R - 0.8) / e; } for (const o of OB) { const dx = q.x - o[1], dz = q.z - o[2], d = hyp(dx, dz) || 1, m = o[3] + 0.5; if (d < m) { q.x = o[1] + (dx / d) * m; q.z = o[2] + (dz / d) * m; } }
          if (q.t > 0.45) for (const p of L) if (p.stun <= 0 && !p.out && q.y < 0.9 && hyp(p.x - q.x, p.z - q.z) < 0.85) { const v = pay(p, q.k); sim.ev('tffind', { p: p.i, x: q.x, z: q.z, kd: q.k, v, up: 1 }); g.loose.splice(i, 1); break; }
        }
        smell(dt);
      },
      end() { g.boar = null; },
      on: {
        mod: () => WALK,
        move(p) { if (!(g.dig[p.i] > 0)) return false; p.vx *= 0.7; p.vz *= 0.7; return true; }, // 挖的時候不能動
        act(p) { const i = p.i; if (g.dig[i] > 0) return true; if (g.cd[i] > 0) return 'wait'; g.dig[i] = DIG; g.scr[i] = 0; p.act = 'dig'; p.actT = 0; p.actD = DIG + 0.3; sim.ev('tfdig', { p: i, x: p.x, z: p.z }); return true; },
        touch(a, b) { // 用跑的撞到正在挖的人：打斷他
          for (const [v, q, s] of [[a, b, 1], [b, a, -1]]) { if (!(g.dig[v.i] > 0) || q.stun > 0 || g.dig[q.i] > 0) continue; const dx = (v.x - q.x), dz = (v.z - q.z), d = hyp(dx, dz) || 1; if ((q.vx * dx + q.vz * dz) / d > 2.6) sim.hit(v, q, 'nudge', { drop: 1, dx, dz, kb: 5.4, up: 3.6, stun: 0.55 }) && (v.inv = 2.8); /* 剛被打斷的人有兩秒可以安心挖 */ }
        },
        botTick(p, b, dt) {
          const i = p.i, I = p.in; if (!st.live || g.dig[i] > 0 || b.ram != null) return; const lv = g.lv[i];
          if (lv >= 4) { b.on = (b.on || 0) + dt; if (b.on > 0.06 + (1 - b.skill) * 0.2) { I.x *= 0.15; I.y *= 0.15; } /* 到了：停下來 */ if (b.on > b.rt && !danger(p, 1.3)) { I.pa = 1; b.on = 0; b.rt = 0.22 + r() * 0.4 + (1 - b.skill) * 0.7; } } else { b.on = 0; b.rt ??= 0.3; if (r() < dt * (lv === 3 ? 0.9 : lv === 2 ? 0.16 : 0.03) * (1.25 - b.skill)) I.pa = 1; } // 還差一點就急著挖、手癢亂挖
        },
      },
      goal(p, b) {
        const i = p.i, B = g.boar; b.ram = null; if (!st.live) return null; if (g.dig[i] > 0) return { x: p.x, z: p.z };
        if (B && danger(p)) { if (b.bo !== B.id) { b.bo = B.id; b.dodge = r() < 0.35 + b.skill * 0.6; } if (b.dodge) { const sd = (p.x - B.x0) * B.dz - (p.z - B.z0) * B.dx >= 0 ? 1 : -1, x = p.x + B.dz * sd * 2.4, z = p.z - B.dx * sd * 2.4; return hyp(x, z) < R - 0.4 ? { x, z } : { x: p.x - B.dz * sd * 2.6, z: p.z + B.dx * sd * 2.6 }; } }
        let q = null, bv = 0.12; for (const t of g.loose) { const d = hyp(t.x - p.x, t.z - p.z), v = KIND[t.k].v / (d + 1.5) ** 2; if (v > bv) { bv = v; q = t; } } if (q) return { x: q.x, z: q.z }; // 地上有拱出來的松露：搶
        for (const c of st.coins) { const d = hyp(c.x - p.x, c.z - p.z); if (d < 2.4 && c.y < 1.5 && !(c.own === i && c.lock > -0.7) && 1 / (d + 0.6) > bv * 2) { bv = 0.5 / (d + 0.6); q = c; } } if (q && g.lv[i] < 3) return { x: q.x, z: q.z };
        // 看到別人在挖：過去撞他
        b.rc = (b.rc || 0) - b.t - 0.05; for (const o of st.ps) if (o !== p && g.dig[o.i] > 0 && o.inv <= 0) { const d = hyp(o.x - p.x, o.z - p.z); if (d < 3.4 && g.lv[i] < 4 && b.rc <= 0) { if (r() < 0.1 + b.agg * 0.6) { b.ram = o.i; return { x: o.x + (o.x - p.x) / d, z: o.z + (o.z - p.z) / d }; } b.rc = 1.8; } }
        // 照香味走：方向大致對，但是會歪、會繞；越淡歪得越多
        b.wob = clamp((b.wob || 0) * 0.86 + (r() - 0.5) * 1.5, -1.9, 1.9); let T0 = null, bd = 99; for (const t of g.tr) { let d = eff(t, p.x, p.z); if (d > 5.2) continue; if (b.skip === t.id) d += 2.5; for (const o of st.ps) if (o !== p && hyp(o.x - t.x, o.z - t.z) < Math.min(1.6, hyp(p.x - t.x, p.z - t.z) - 0.3)) d += 1.1; if (d < bd) { bd = d; T0 = t; } }
        if (T0) { if (bd > 2.6 && r() < 0.05) b.skip = T0.id; const dx = T0.x - p.x, dz = T0.z - p.z, d = hyp(dx, dz) || 1, s = smellOf(eff(T0, p.x, p.z)), a = Math.atan2(dx, dz) + b.wob * lerp(2.5, 0.6, s) * (1.6 - b.skill), m = Math.min(1.8, d + 0.25 * (1 - b.skill)); return { x: p.x + Math.sin(a) * m, z: p.z + Math.cos(a) * m }; }
        for (const o of st.ps) if (o !== p && g.lv[o.i] >= 3 && hyp(o.x - p.x, o.z - p.z) < 4.5 && r() < 0.12 * b.agg) { b.ex = [o.x, o.z]; b.et = 1.4; } // 別人頭上冒 !!：跟過去看看
        b.et = (b.et || 0) - 0.25; if (!b.ex || b.et <= 0 || hyp(b.ex[0] - p.x, b.ex[1] - p.z) < 0.7) { let best = null, bs = -9; for (let k = 0; k < 7; k++) { const c = sim.randSpot(1.1); if (!off(c[0], c[1], 0.6)) continue; let s = r() * 2.5 + Math.min(4, hyp(c[0] - p.x, c[1] - p.z)); for (const o of st.ps) if (o !== p) s -= Math.max(0, 3 - hyp(o.x - c[0], o.z - c[1])) * 0.9; for (const h of g.holes) s -= Math.max(0, 2 - hyp(h.x - c[0], h.z - c[1])); if (s > bs) { bs = s; best = c; } } b.ex = best || [0, 0]; b.et = 2.6 + r(); }
        return { x: b.ex[0], z: b.ex[1] };
      },
      hud() {
        const extra = g.truf.map(v => `{truffle}${v}`), ft = st.t - (st.secs - 15); if (g.boar && g.boar.s < 1) return { say: '野豬來了！', pic: 'boar', tone: 'warn', extra };
        if (st.fin && ft < 3.2) return { say: '特大松露出現！', pic: 'truffle', tone: 'gold', extra }; return { say: st.t < 6.5 ? '看手機的香味表，找松露！' : '', pic: st.t < 6.5 ? 'nose' : '', extra };
      },
      pad(p) {
        const i = p.i, lv = g.lv[i], o = { a: '挖', ai: 'dig', meter: g.sm[i] }; if (p.stun > 0) return { ...o, tone: 'danger', note: '哎呀！' };
        if (danger(p, 1.5) && g.boar) return { ...o, tone: 'warn', pic: 'boar', note: '野豬衝過來了，快躲！' }; if (g.dig[i] > 0) return { ...o, pic: 'dig', tone: lv >= 4 ? 'gold' : '', note: '挖挖挖…' };
        if (lv >= 4) return { ...o, big: '挖！', pic: 'truffle', tone: 'gold', note: LV[4] }; return { ...o, pic: lv >= 3 ? 'nose' : '', note: lv && g.src[i] === 'geant' ? '特大松露的香味！' : g.loose.length && lv < 3 ? '野豬拱出松露了，快撿！' : LV[lv] };
      },
      score() { return { truf: g.truf.slice(), diamant: g.dia.slice(), boot: g.boot.slice() }; },
    });
    return game;
  },
  // 選單上的樣子：一小塊樹林的模型，野豬繞著跑、松露跳出來
  preview(V) {
    const TF = V.TF; if (!TF?.Forest) return null; const R = 5.6, f = new TF.Forest({ r: R, ob: obstacles(R), bush: [], mini: true }), tr = new TF.Truffles(6), bo = new TF.Boar(), ho = new TF.Holes(8), sg = new TF.Signs(8), fx = new TF.Fx(), all = [f, tr, bo, ho, sg, fx], P = [[-2.4, 3.1], [1.2, 1.2], [3.6, -0.6], [-0.6, -0.2]]; for (const o of all) V.root.add(o.g); let k0 = -1;
    return { update(dt, t) { const u = t / 1.6, k = Math.floor(u), q = P[k % 4], w = u - k; if (k !== k0) { k0 = k; fx.burst(q[0], q[1], 0.8); fx.gold(q[0], 1.4, q[1], 8); } tr.begin(); sg.begin(); ho.begin(); P.forEach((h, i) => ho.add(h[0], h[1], i === k % 4 || (i + 1) % 4 === k % 4 ? 1 : 0.7, i, 0.3)); const y = 1.1 + 1.5 * Math.sin(Math.min(1, w * 1.6) * PI * 0.5), s = w > 0.85 ? (1 - w) / 0.15 : 1; tr.add(k % 3 === 2 ? 'diamant' : 'noir', q[0], y, q[1], 0.3, t * 5, 2 * s); sg.add(5, q[0], y, q[1] - 0.2, 1.7 * s, 0.8); tr.end(); sg.end(); ho.end(); const a = -t * 0.9, br = R - 1.2; bo.g.position.set(Math.cos(a) * br, 0.3, Math.sin(a) * br * 0.95); bo.g.rotation.y = Math.atan2(Math.sin(a), -Math.cos(a)); bo.update(dt, t, { k: 1, run: 1 }); if (Math.random() < dt * 22) fx.leaves(bo.g.position.x, bo.g.position.z, 1, 1.4); fx.update(dt); f.update(dt, t); }, dispose() { for (const o of all) o.dispose(); } };
  },
  view(V, game) {
    const TF = V.TF; if (!TF?.Forest) return null; const U = V.U, S0 = game.st, n = S0.ps.length, R = S0.r; V.park.show(false); // 整個換成自己的樹林：樂園背景藏起來，dispose 時放回去
    const f = new TF.Forest({ r: R, ob: obstacles(R), bush: BUSH }), tr = new TF.Truffles(24), ho = new TF.Holes(44), bo = new TF.Boar(), bt = new TF.Boot(), sg = new TF.Signs(48), fx = new TF.Fx(), all = [f, tr, ho, bo, bt, sg, fx]; for (const o of all) V.root.add(o.g); f.g.updateMatrixWorld(true);
    const me = S0.ps.map(() => ({ sn: 0, dg: 0, sk: -1, sT: 9, off: 0 })), pops = []; let bk = 0, boot = null, lt = 0, lb = null, by = 0;
    return {
      update(st, dt, ph, evs) {
        const g = st.g, t = V.time(); if (!g) return;
        for (const e of evs || []) {
          if (e.k === 'tffind') { const c = V.actor(e.p); if (!e.up) fx.burst(e.x, e.z, e.kd === 'noir' ? 1 : 1.6); fx.gold(e.x, 1.3, e.z, e.kd === 'noir' ? 12 : 26, e.kd === 'noir' ? 3 : 4); if (e.kd === 'diamant') fx.gem(e.x, 1.4, e.z, 14); V.fx.ring(e.x, e.z, '#ffcf33', e.kd === 'noir' ? 1.6 : 2.6); pops.push({ p: e.p, x: e.x, z: e.z, k: e.kd, t: 0, d: e.kd === 'noir' ? 0.95 : 1.35 }); if (e.kd !== 'noir') { V.pop(e.x, e.kd === 'geant' ? 4.3 : 3.5, e.z, e.kd === 'geant' ? '特大松露！+12' : '黑鑽！+8', 'big'); V.fx.confetti(e.x, 3, e.z, 34, 2.4, { c: ['#ffc61a', '#f2ae35', '#fff0a8', '#e8872c'] }); } if (c) me[e.p].joy = 0.9; }
          else if (e.k === 'tfempty') { fx.leaves(e.x, e.z, 3, 1.2); me[e.p].sad = 0.45; }
          else if (e.k === 'tfboot') { fx.burst(e.x, e.z, 0.7); boot = { x: e.x, z: e.z, t: 0 }; V.pop(e.x, 2.7, e.z, '舊靴子…', 'zh'); }
          else if (e.k === 'tfwarn') f.shake(e.b); else if (e.k === 'tfcharge') { fx.leaves(e.x, e.z, 26, 3.4, { up: 4.2, r: 0.7 }); by = 0; }
          else if (e.k === 'tfroot') { fx.burst(e.x, e.z, 1.2); fx.gold(e.x, 0.6, e.z, 6, 2.4); }
          else if (e.k === 'tfbreak') fx.leaves(e.x, e.z, 6, 2);
          else if (e.k === 'hit' && e.how === 'boar') { fx.leaves(e.x, e.z, 14, 3.2, { up: 5 }); V.fx.ring(e.x, e.z, '#fff8ea', 1.7); }
          else if (e.k === 'tfgeant') { V.fx.ring(0, 0, '#ffcf33', R, 0.08, 1.1); }
        }
        tr.begin(); sg.begin(); ho.begin();
        st.ps.forEach((p, i) => { // 毛孩：鼻子貼地聞、刨地、頭上的記號
          const a = V.actor(i), o = me[i]; if (!a) return; const lv = g.lv[i], dig = g.dig[i] > 0, on = st.live && p.stun <= 0 && !p.out, tgt = on && !dig ? [0.3, 0.55, 0.72, 0.9, 1][lv] : 0; o.sn = U.damp(o.sn, tgt, 9, dt); const X = { sniff: o.sn }; if (!dig && p.stun <= 0) X.speed = p.spd * (1 - 0.35 * o.sn); if (dig) { X.sniff = 0; X.act = 'dig'; X.actT = p.actT; } o.joy = Math.max(0, (o.joy || 0) - dt); o.sad = Math.max(0, (o.sad || 0) - dt); if (!dig && p.spd < 0.15 && p.stun <= 0) { if (o.joy > 0) { X.mood = 'cheer'; X.sniff = 0; } else if (o.sad > 0) { X.mood = 'sad'; X.sniff = 0; } } a.ext = X;
          if (dig) { o.dg += dt; while (o.dg > 0.06) { o.dg -= 0.06; fx.dig(p.x + Math.sin(p.yaw) * 0.62, p.z + Math.cos(p.yaw) * 0.62, p.yaw); } const k = 1 - g.dig[i] / DIG; ho.add(p.x + Math.sin(p.yaw) * 0.55, p.z + Math.cos(p.yaw) * 0.55, 0.15 + k * 0.7, i); } else o.dg = 0;
          const show = on && ph === 'play' && !dig && o.joy <= 0 ? lv : -1; if (show !== o.sk) { o.sk = show; o.sT = 0; } o.sT += dt; a.lift = U.damp(a.lift || 0, show > 0 ? 0.62 : show === 0 ? 0.4 : 0, 12, dt);
          if (show >= 0) { const s = [0.24, 0.31, 0.35, 0.4, 0.45][show], pop = U.back(Math.min(1, o.sT * 5)), beat = show >= 3 ? 1 + 0.12 * Math.abs(Math.sin(t * (show > 3 ? 11 : 7))) : 1; sg.add(show, a.top.x, a.top.y + 0.16 + s + (show === 1 ? 0.05 * Math.sin(t * 5 + i) : 0), a.top.z, s * pop * beat, show ? 1 : 0.75, show >= 3 ? 0.13 * Math.sin(t * 17) : 0.07 * Math.sin(t * 3 + i)); }
        });
        for (const h of g.holes) ho.add(h.x, h.z, Math.min(1, h.t * 9 + 0.6) * (1 - U.smooth(HOLE - 0.9, HOLE, h.t)), h.id);
        for (const q of g.loose) { const s = Math.min(1, q.t * 6 + 0.3), hop = q.y > 0 ? 0 : 0.06 + 0.06 * Math.sin(t * 5 + q.id); if (q.y <= 0.1) sg.add(6, q.x, 0.05, q.z, 0.85 + (q.k === 'geant' ? 0.5 : 0), 0.9); tr.add(q.k, q.x, 0.36 + q.y + hop + (q.k === 'noir' ? 0 : 0.18), q.z, q.y > 0 ? t * 9 : 0.1, q.y > 0 ? t * 7 : t * 1.6, 1.15 * s); }
        for (let i = pops.length - 1; i >= 0; i--) { // 挖到的松露：從土裡跳出來、在頭上轉一圈、再鑽進那隻毛孩身上
          const q = pops[i], p = st.ps[q.p]; q.t += dt; const u = q.t / q.d; if (u >= 1) { pops.splice(i, 1); fx.gold(p.x, 1.2, p.z, 5, 1.8); continue; } const up = U.easeOut(Math.min(1, u / 0.35)), inn = U.smooth(0.74, 1, u), H = 2.35 + TF.sizeOf(q.k) * 0.9, x = U.lerp(U.lerp(q.x, p.x, up), p.x, inn), z = U.lerp(U.lerp(q.z, p.z, up), p.z, inn), y = U.lerp(U.lerp(0.1, H, U.back(Math.min(1, u / 0.35))), 0.9, inn), s = 1.35 * (1 - 0.8 * inn); sg.add(5, x, y, z, (q.k === 'noir' ? 1.15 : 1.9) * up * (1 - inn), 0.95); tr.add(q.k, x, y, z, 0.35, -0.5 + U.easeOut(u / 0.75) * 7.2, s); }
        if (boot) { boot.t += dt; const u = boot.t / 1.5; if (u >= 1) { boot = null; bt.g.visible = false; } else { bt.g.visible = true; bt.g.position.set(boot.x, u < 0.55 ? 0.1 + 2.0 * Math.sin(Math.min(1, u / 0.55) * PI) : 0.1 + 0.25 * Math.max(0, Math.sin((u - 0.55) * 14)) * (1 - u), boot.z); bt.g.rotation.set(u < 0.55 ? u * 11.4 : 0, 0.7 + u * 2, 0); bt.g.scale.setScalar(1.05 * Math.min(1, u * 8) * (u > 0.88 ? (1 - u) / 0.12 : 1)); } }
        const B = g.boar || lb; if (g.boar) lb = { ...g.boar }; if (B) { const go = B.w <= 0; bk = U.damp(bk, g.boar && go ? 1 : 0, g.boar ? 16 : 10, dt); bo.g.position.set(B.x, 0, B.z); bo.g.rotation.y = Math.atan2(B.dx, B.dz); bo.update(dt, t, { k: bk, run: Math.min(1, B.v / BV) }); if (g.boar && go) { lt += dt; while (lt > 0.022) { lt -= 0.022; fx.leaves(B.x - B.dx * 0.6, B.z - B.dz * 0.6, 1, 2.4, { up: 3.6, r: 0.55, vx: B.dx * 2.6, vz: B.dz * 2.6, sw: 3.4, life: 1.35 }); } by += dt; if (by > 0.11) { by = 0; V.fx.dust(B.x - B.dx * 0.9, 0.1, B.z - B.dz * 0.9, 3, { s: 0.24, v: 1.2, c: '#e2c08c' }); } } if (!g.boar && bk < 0.02) { lb = null; bo.g.visible = false; } } else bo.g.visible = false;
        fx.flies(st.live ? g.tr.filter(q => q.t > FLY) : [], t); tr.end(); sg.end(); ho.end(); f.update(dt, t, { warn: g.boar }); fx.update(dt);
      },
      dispose() { for (const o of all) o.dispose(); for (let i = 0; i < n; i++) { const a = V.actor(i); if (a) { a.ext = null; a.lift = 0; } } V.park.show(true); },
    };
  },
};
