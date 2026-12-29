// 夾娃娃大戰（クレーンゲーム）：大家都在一台巨大的夾娃娃機裡，每隻毛孩開一個會飛的小座艙，下面掛著夾子。
// 飛到獎品正上方按 A：座艙定住，夾子降下去、合起來、升回來。夾到之後送進地上的出口才算分。
// 出口：5 人以下正中間一個，6 人以上左右各一個（EXITS），免得大家全部疊在一起看不出誰是誰。
// 吊著獎品飛得比較慢，被別人撞到（靠近的速度超過 BUMP）獎品就掉在原地，0.6 秒後誰都可以夾。最後 15 秒每個獎品多 2 枚，金色獎盃變多。
// 模擬的座標就是「座艙正下方的地面」＝瞄準圈的位置；座艙畫在上空 FLY 的高度（看 view）。
import { makeGame } from '../core/game.js';
import { ARENA, gameCam } from '../core/theme.js';

const hyp = Math.hypot, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), TAU = Math.PI * 2;
// 五種獎品：v 值幾枚、r 半徑（夾的判定和堆放的間距）、slow 吊著時的速度倍率、w 平常出現的比重、wf 最後 15 秒的比重、n 名字
export const PRIZES = [
  { id: 'ball', v: 1, r: 0.33, slow: 1, w: 28, wf: 10, n: '扭蛋' },
  { id: 'toy', v: 2, r: 0.42, slow: 0.95, w: 28, wf: 24, n: '小公仔' },
  { id: 'bear', v: 3, r: 0.58, slow: 0.88, w: 23, wf: 24, n: '熊布偶' },
  { id: 'big', v: 5, r: 0.86, slow: 0.78, w: 14, wf: 16, n: '大布偶' },
  { id: 'cup', v: 10, r: 0.58, slow: 0.65, w: 3, wf: 6, n: '金獎盃' },
];
export const HOLE = 1.25, DOWN = 0.4, GRAB = 0.16, UP = 0.4; // 出口半徑；夾子下降、合起來、升回來各幾秒
const FALL = 0.3, IN = 0.9, VMAX = 5.2, ACC = 15, DEC = 23, BUMP = 3, FIN = 2; // FALL：放開到掉進洞裡幾秒（之後才給金幣）；IN：離洞中心多近會自動放下去；FIN：最後 15 秒每個多幾枚
const EXITS = (n, hw) => (n >= 6 ? [-hw * 0.42, hw * 0.42] : [0]); // 出口的 x（z 都是 0）
const reach = q => 0.45 + PRIZES[q.k].r * 0.5; // 夾得到的距離

export default {
  id: 'crane', name: '夾娃娃大戰', jp: 'クレーンゲーム', tag: '夾到獎品送進出口', a: 'none', secs: 70, time: ['noon', { el: 72 }], music: 'arcade', noB: true,
  /* 太陽放高一點：座艙的影子才會落在自己腳下，不會跟瞄準圈搶位置 */
  how: '飛到獎品上面按 A 夾起來，送進出口才算分',
  keys: ['夾', '放下夾子'], stick: '開座艙',
  legend: [['claw', '停穩再夾'], ['prize', '越大越值錢'], ['chute', '送進出口得分'], ['fist', '被撞到獎品會掉']],
  ev: {
    clawdown(e, H) { H.play('clawdown', { v: 0.7 }); H.fx(e.p, 'tap'); },
    clawgrab(e, H) { H.play('clawgrab'); H.fx(e.p, 'good', '夾到了'); },
    clawmiss(e, H) { H.play('clawmiss', { v: 0.8 }); H.fx(e.p, 'tap'); },
    prizedrop(e, H) { H.play('prizedrop'); H.fx(e.p, 'hit', '獎品掉了'); if (e.by >= 0) H.fx(e.by, 'good', '撞掉了'); },
    deliver(e, H) { H.play('coin', { p: 1.2, v: 0.5 }); H.play('deliver', { p: e.kind === 4 ? 1.12 : 1 }); H.fx(e.p, 'good', '+' + e.n); if (e.kind === 4) { H.play('gold', { v: 0.6 }); H.shake(0.25); H.flash(0.22, [1, 0.85, 0.3]); } },
    podbump(e, H) { H.play('podbump', { v: Math.min(1, 0.45 + e.f * 0.07) }); H.fx(e.a, 'tap'); H.fx(e.b, 'tap'); },
  },
  awards: [
    { k: 'deliver', t: '夾娃娃高手', w: v => `送出 ${v} 個獎品`, min: 8 },
    { k: 'miss', t: '空氣收藏家', w: v => `夾到空氣 ${v} 次`, min: 8 },
    { k: 'steal', t: '攔路虎', w: v => `撞掉別人的獎品 ${v} 次`, min: 5 },
  ],
  cam: n => { const A = ARENA.rect(n), c = gameCam(A.hw * 1.08, A.hd * 1.08); return { ...c, l: [0, 0, c.l[2] - 1.05], focus: c.focus * 0.93, range: c.range * 1.7, dof: 0.4 }; }, /* 座艙在半空中，畫面上會往北邊偏：鏡頭退一點、看高一點，最北邊的人才不會頂到計時器；景深也淡一點 */
  sayAt: 'left',
  arena: n => ({ shape: 'rect', ...ARENA.rect(n), floor: 'none', edge: 'fence' }),
  lineup: { shape: 'rect', hw: 8, hd: 4.8, floor: 'candy', edge: 'fence' },
  make(env) {
    const n = env.ps.length, A = ARENA.rect(n), mod = this, r = env.rng, MAX = 10 + 3 * n, HX = EXITS(n, A.hw), exit = x => (HX.length > 1 && x > 0 ? HX[1] : HX[0]), away = (x, z) => hyp(x - exit(x), z); /* exit：離 x 最近的出口；away：離最近的出口多遠 */
    let sim, st, g;
    // ───────── 獎品：s 是狀態 'lie' 在地上（y > 0 是還在掉）｜'held' 被 by 吊著｜'in' 掉進出口 ─────────
    const roll = () => { const f = st.fin, cups = g.pz.filter(q => q.k === 4).length, W = PRIZES.map((t, k) => (k === 4 && cups >= (f ? 1 + Math.ceil(n / 3) : 1) ? 0 : f ? t.wf : t.w)); let u = r() * W.reduce((a, b) => a + b, 0); for (let k = 0; k < W.length; k++) { u -= W[k]; if (u < 0) return k; } return 0; };
    const spot = k => { // 找空一點的地方：可以跟旁邊的稍微重疊，但中心要分得開；離出口遠一點
      const R = PRIZES[k].r; let best = null, bs = -1e9;
      for (let i = 0; i < 14; i++) { const x = (r() * 2 - 1) * (A.hw - R - 0.25), z = (r() * 2 - 1) * (A.hd - R - 0.25), d0 = away(x, z) - HOLE - R - 0.7; if (d0 < 0) continue; let m = 1.2; for (const q of g.pz) if (q.s === 'lie') m = Math.min(m, hyp(q.x - x, q.z - z) - (PRIZES[q.k].r + R) * 0.92); if (m > bs) { bs = m; best = [x, z]; } if (m > 0.25) break; }
      return best || [A.hw * 0.6 * (r() < 0.5 ? -1 : 1), (r() * 2 - 1) * A.hd * 0.6];
    };
    const add = (y, kind) => { const k = kind ?? roll(), [x, z] = spot(k), q = { id: st.n++, k, x, z, y, vx: 0, vz: 0, vy: 0, s: 'lie', by: -1, lock: 0, t: 0, c: Math.floor(r() * 6), a: (r() - 0.5) * 1.1 }; g.pz.push(q); return q; };
    const fill = () => { g.pz.length = 0; for (let i = 0; i < MAX; i++) add(0); };
    const near = p => { let b = null, bd = 1e9; for (const q of g.pz) { if (q.s !== 'lie' || q.lock > 0 || q.y > 0.4) continue; const d = hyp(q.x - p.x, q.z - p.z); if (d < reach(q) && d < bd) { bd = d; b = q; } } return b; };
    const worth = q => PRIZES[q.k].v + (st.fin ? FIN : 0);
    const lose = (p, by, nx, nz) => { // 吊著的獎品被撞掉：落在原地彈兩下
      const q = p.hold; if (!q) return; p.hold = null; q.s = 'lie'; q.by = -1; q.lock = 0.6; q.y = 0.55; q.vy = 3.4; q.x = p.x; q.z = p.z; q.vx = nx * 1.1; q.vz = nz * 1.1; q.t = 0;
      if (by && st.live) g.steal[by.i]++; sim.ev('prizedrop', { p: p.i, by: by ? by.i : -1, x: p.x, z: p.z, kind: q.k });
    };
    const pay = q => { const p = st.ps[q.by]; if (st.live) { const v = worth(q); p.coins += v; p.got += v; /* 不用 sim.give()：毛孩掛在座艙底下，內建的「+N」會跳在錯的地方，改由 view 收到 deliver 時自己跳 */ g.deliver[p.i]++; sim.ev('deliver', { p: p.i, n: v, kind: q.k, x: q.hx, z: 0 }); } q.dead = 1; };
    const game = makeGame(env, mod, { shape: 'rect', hw: A.hw, hd: A.hd, edge: 'wall', a: 'none', items: false, boxes: 0, rad: 1.6 }, {
      init(s) { sim = s; st = s.st; g = { pz: [], deliver: st.ps.map(() => 0), miss: st.ps.map(() => 0), steal: st.ps.map(() => 0), addT: 1, max: MAX, gold: 0, holes: HX }; for (const p of st.ps) Object.assign(p, { cp: '', ct: 0, hold: null, aim: 0, bt: 0, sad: 0 }); fill(); return g; },
      start() { for (const p of st.ps) { p.cp = ''; p.ct = 0; p.hold = null; p.sad = 0; p.bt = 0; } st.fin = false; g.gold = 0; fill(); g.addT = 1; for (const k of ['deliver', 'miss', 'steal']) g[k].fill(0); },
      warm(dt) { tick(dt); },
      update(dt) { if (st.fin && !g.gold) { g.gold = 1; for (let i = 0; i < Math.ceil(n / 3); i++) add(8 + i * 1.6, 4).vy = -1; } tick(dt); }, /* 最後衝刺一開始：從天上掉幾座金獎盃下來 */
      end() { for (const q of g.pz) if (q.s === 'in' && !q.dead) pay(q); g.pz = g.pz.filter(q => !q.dead); }, /* 哨音響的時候已經放開的獎品照算 */
      on: {
        // 開座艙：有一點慣性，放開搖桿大約 0.23 秒停住。夾的時候定住（還有速度就按，會滑一小段才停，所以停穩再夾比較準）
        move(p, dt, ctl, ix, iz) {
          p.bt = Math.max(0, p.bt - dt); p.sad = Math.max(0, p.sad - dt); const slow = p.hold ? PRIZES[p.hold.k].slow : 1, on = !p.cp && ctl, k = p.bt > 0 ? 0.35 : 1, tx = on ? ix * VMAX * slow : 0, tz = on ? iz * VMAX * slow : 0, ex = tx - p.vx, ez = tz - p.vz, e = hyp(ex, ez), a = (on && hyp(ix, iz) > 0.05 ? ACC : DEC) * k * dt;
          if (e <= a) { p.vx = tx; p.vz = tz; } else { p.vx += (ex / e) * a; p.vz += (ez / e) * a; } return true;
        },
        act(p) { if (p.cp) return 'wait'; if (p.hold) return true; p.cp = 'down'; p.ct = 0; sim.ev('clawdown', { p: p.i, x: p.x, z: p.z }); return true; },
        touch(a, b) { // 兩個座艙相撞：夠快就彈開，吊著的獎品會掉
          const dx = b.x - a.x, dz = b.z - a.z, d = hyp(dx, dz) || 1, nx = dx / d, nz = dz / d, rv = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz; if (rv <= BUMP) return;
          const va = a.vx * nx + a.vz * nz, vb = b.vx * nx + b.vz * nz, k = Math.max(rv * 0.55, 2.6), m = (va + vb) / 2; a.vx += nx * (m - k - va); a.vz += nz * (m - k - va); b.vx += nx * (m + k - vb); b.vz += nz * (m + k - vb); a.bt = b.bt = 0.22;
          sim.ev('podbump', { a: a.i, b: b.i, x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, f: rv }); const ha = a.hold, hb = b.hold; if (ha) lose(a, b, -nx, -nz); if (hb) lose(b, a, nx, nz); if (ha || hb) { a.hits += hb ? 1 : 0; b.hits += ha ? 1 : 0; }
        },
      },
      bot(p, dt, pre) { pilot(p, dt, pre); const k = 0.52 + 0.48 * p.bot.skill; p.in.x *= k; p.in.y *= k; }, /* 技術差的電腦飛得也比較慢 */
      hud() { return { say: st.fin ? `最後衝刺！每個獎品多 ${FIN} 枚` : '', tone: st.fin ? 'gold' : '', extra: g.deliver.map(v => `送了 ${v} 個`) }; },
      pad(p) {
        if (p.hold) return { a: '夾', ai: 'claw', tone: 'gold', pic: 'chute', note: `送進發光的出口！${PRIZES[p.hold.k].n} +${worth(p.hold)}` };
        return { a: '夾', ai: 'claw', note: p.aim && !p.cp ? '就是現在，按「夾」！' : `送了 ${g.deliver[p.i]} 個` };
      },
      score() { return { deliver: g.deliver.slice(), miss: g.miss.slice(), steal: g.steal.slice() }; },
    });
    // ───────── 每一格：夾子的三個階段、送貨、獎品落下 ─────────
    function tick(dt) {
      const o = Math.floor(r() * n); // 每格從不同的人開始算：兩個人同時夾同一個時才公平
      for (let j = 0; j < n; j++) {
        const p = st.ps[(j + o) % n]; if (p.cp) {
          p.ct += dt;
          if (p.cp === 'down' && p.ct >= DOWN) { p.cp = 'grab'; p.ct = 0; const q = near(p); if (q) { q.s = 'held'; q.by = p.i; q.y = 0; p.hold = q; sim.ev('clawgrab', { p: p.i, x: q.x, z: q.z, kind: q.k }); } else { if (st.live) g.miss[p.i]++; p.sad = 1.15; sim.ev('clawmiss', { p: p.i, x: p.x, z: p.z }); } }
          else if (p.cp === 'grab' && p.ct >= GRAB) { p.cp = 'up'; p.ct = 0; } else if (p.cp === 'up' && p.ct >= UP) { p.cp = ''; p.ct = 0; }
        }
        const t = p.hold || p.cp ? null : near(p); p.aim = t ? t.id : 0; // 正下方夾得到哪一個（瞄準圈鎖定、獎品發亮）
        if (p.hold) { p.hold.x = p.x; p.hold.z = p.z; if (!p.cp && away(p.x, p.z) < IN) { const q = p.hold; q.hx = exit(p.x); p.hold = null; q.s = 'in'; q.t = 0; q.x = p.x; q.z = p.z; sim.ev('chute', { p: p.i, x: p.x, z: p.z, kind: q.k }); } }
      }
      let lie = 0;
      for (const q of g.pz) {
        q.t += dt; q.lock = Math.max(0, q.lock - dt); if (q.s === 'in') { if (q.t >= FALL && !q.dead) pay(q); continue; } if (q.s !== 'lie') continue; lie++;
        if (q.y > 0 || q.vy) { q.vy -= 22 * dt; q.y += q.vy * dt; if (q.y <= 0) { if (q.vy < -2.4) { q.y = 0.001; if (q.vy < -5) sim.ev('prizeland', { x: q.x, z: q.z, kind: q.k }); q.vy *= -0.36; } else { q.y = 0; q.vy = 0; } } }
        const R = PRIZES[q.k].r, hx = exit(q.x), d = away(q.x, q.z), m = HOLE + 0.35 + R * 0.75; if (d < m) { const nx = d > 0.01 ? (q.x - hx) / d : 1, nz = d > 0.01 ? q.z / d : 0, e = Math.min(m - d, 3.2 * dt); q.x += nx * e; q.z += nz * e; } // 掉在洞口邊的滾到旁邊去
        if (q.vx || q.vz) { q.x += q.vx * dt; q.z += q.vz * dt; const f = Math.exp(-3.5 * dt); q.vx *= f; q.vz *= f; if (hyp(q.vx, q.vz) < 0.05) q.vx = q.vz = 0; }
        q.x = clamp(q.x, -A.hw + R + 0.1, A.hw - R - 0.1); q.z = clamp(q.z, -A.hd + R + 0.1, A.hd - R - 0.1);
      }
      let w = 0; for (const q of g.pz) if (!q.dead) g.pz[w++] = q; g.pz.length = w;
      g.addT -= dt; if (g.addT <= 0 && lie < MAX) { g.addT = (n >= 6 ? (lie < MAX * 0.5 ? 0.8 : 1.3) : lie < MAX * 0.7 ? 0.25 : 0.6) /* 兩個出口送貨快很多：6 人以上補貨放慢，金幣才不會太多 */ * (0.8 + r() * 0.4); const q = add(8.5); q.vy = -1; }
    }
    // ───────── 電腦：挑「價值÷距離」最好的獎品，停穩再夾（技術差的沒停穩就按），夾到就送出口；手上沒東西時偶爾去撞吊著大獎的人 ─────────
    function pilot(p, dt, pre) {
      const I = p.in, b = (p.bot ||= { t: r() * 0.4, skill: 0.08 + r() * 0.87, agg: r(), id: 0, foe: -1, ft: 0, cool: 3 + r() * 6, ox: 0, oz: 0, lag: 0, bad: 0, go: 0, jt: 0, ja: 0, side: r() < 0.5 ? -1 : 1 }); I.x = I.y = 0; if (pre && !st.live) b.t = Math.min(b.t, 0.4); if (p.cp) { b.lag = 0.1 + r() * 0.75 * (1.1 - b.skill); b.go = 0; b.was = 1; return; }
      if (b.was) { b.was = 0; if (!p.hold) { b.ox *= 0.3; b.oz *= 0.3; if (r() < 0.5) { b.id = 0; b.t = 0; } } } /* 夾空了：修正一下再夾，或是換一個 */ b.t -= dt; b.cool -= dt; b.ft -= dt; b.lag -= dt; b.go += dt;
      if (b.jt > 0) { b.jt -= dt; I.x = Math.cos(b.ja) * 0.8; I.y = Math.sin(b.ja) * 0.8; return; } /* 兩個人頂在一起動不了：各自隨便讓開一下 */
      if (b.go > 3.2) { b.go = 0; b.bad = b.id; b.id = 0; b.t = 0; b.jt = 0.25 + r() * 0.35; b.ja = r() * TAU; return; }
      let gx, gz, brake = 0.17;
      if (p.hold) { // 送貨：往出口飛，繞開擋在前面的人
        if (b.hid !== p.hold.id) { b.hid = p.hold.id; let bd = 1e9; for (const x of HX) { let c = hyp(p.x - x, p.z) * (0.8 + r() * 0.4); for (const q of st.ps) if (q !== p && hyp(q.x - x, q.z) < 2.2) c += 0.9 * b.skill; if (c < bd) { bd = c; b.ex = x; } } } /* 挑近的出口，人多的那個扣一點分 */
        b.id = 0; b.foe = -1; const rx = p.x - b.ex, d = hyp(rx, p.z) || 1; let ax = 0, az = 0;
        for (const q of st.ps) { if (q === p) continue; const ex = p.x - q.x, ez = p.z - q.z, e = hyp(ex, ez) || 1, cl = -((p.vx - q.vx) * ex + (p.vz - q.vz) * ez) / e; if (e > 3 || (cl < 1 && e > 1.7)) continue; const w = ((3 - e) / 3) * (0.5 + b.skill) * (q.hold ? 1 : 1.3), sd = (rx * ez - p.z * ex) > 0 ? 1 : -1; ax += (ex / e) * w * 0.8 + (-p.z / d) * w * 0.7 * sd; az += (ez / e) * w * 0.8 + (rx / d) * w * 0.7 * sd; }
        const crowd = d < 3.2 && d > 1.7 && st.ps.some(q => q !== p && hyp(q.x - b.ex, q.z) < 1.1); let ix = -rx / d, iz = -p.z / d; if (crowd && b.skill > 0.45) { ix *= 0.25; iz *= 0.25; } ix += ax; iz += az; const m = hyp(ix, iz); if (m > 1) { ix /= m; iz /= m; } I.x = ix; I.y = iz; return;
      }
      // 去撞人
      if (b.foe >= 0) { const q = st.ps[b.foe]; if (!q.hold || b.ft <= 0) { b.foe = -1; b.cool = (5 + r() * 9 * (1.3 - b.agg)) * Math.max(1, n / 4); } else { const T = 0.25 * b.skill, ex = q.x + q.vx * T - p.x, ez = q.z + q.vz * T - p.z, e = hyp(ex, ez) || 1; I.x = ex / e; I.y = ez / e; return; } }
      if (b.cool <= 0 && st.live && !pre) { b.cool = 0.6 + r(); let f = -1, fs = 0.25; for (const q of st.ps) { if (q === p || !q.hold || q.cp) continue; const e = hyp(q.x - p.x, q.z - p.z), dq = away(q.x, q.z); if (e > 4.5 || dq < 1.6) continue; const s = (worth(q.hold) / 5) * (0.35 + b.agg) * (0.7 + r() * 0.6) - e * 0.1; if (s > fs) { fs = s; f = q.i; } } if (f >= 0) { b.foe = f; b.ft = 1.6; return; } }
      // 挑獎品
      let q = g.pz.find(x => x.id === b.id && x.s === 'lie'); if (!q || b.t <= 0) {
        b.t = 0.7 + r() * 0.6; let best = null, bs = 0; for (const x of g.pz) { if (x.id === b.bad || x.s !== 'lie' || x.lock > 0.35 || x.y > 3) continue; const e = hyp(x.x - p.x, x.z - p.z); let s = worth(x) ** 0.85 / (1.5 + e * 0.36 + (away(x.x, x.z) * 0.2) / PRIZES[x.k].slow); for (const o of st.ps) if (o !== p && !o.hold && hyp(o.x - x.x, o.z - x.z) < Math.min(e, 1.8)) s *= 0.45; s *= x === q ? 1.35 : 0.75 + r() * 0.5 * (1.4 - b.skill); if (s > bs) { bs = s; best = x; } }
        if (best && best !== q) { b.go = 0; const er = 0.1 + (1 - b.skill) * (r() < 0.5 ? 1.75 : 0.5), a = r() * TAU; b.ox = Math.cos(a) * er * r(); b.oz = Math.sin(a) * er * r(); } q = best; b.id = q ? q.id : 0;
      }
      if (!q) { gx = p.sx * 0.6; gz = p.sz * 0.6; } else { gx = q.x + b.ox; gz = q.z + b.oz; }
      const ex = gx - p.x - p.vx * brake * (0.45 + 0.55 * b.skill), ez = gz - p.z - p.vz * brake * (0.45 + 0.55 * b.skill), e = hyp(ex, ez); if (e > 0.05) { const k = Math.min(1, e / 0.75) / e; I.x = ex * k; I.y = ez * k; }
      for (const o of st.ps) { if (o === p) continue; const ux = p.x - o.x, uz = p.z - o.z, u = hyp(ux, uz) || 1; if (u < 2.1) { const w = (2.1 - u) * 0.55 * b.skill; I.x += (ux / u) * w - (uz / u) * w * 0.5 * b.side; I.y += (uz / u) * w + (ux / u) * w * 0.5 * b.side; } } /* 路上閃一下別人 */
      const im = hyp(I.x, I.y); if (im > 1) { I.x /= im; I.y /= im; }
      const d = hyp(gx - p.x, gz - p.z), v = hyp(p.vx, p.vz); if (q && q.y <= 0 && b.lag <= 0 && d < 0.14 + (1 - b.skill) * 0.3 && v < 0.5 + (1 - b.skill) * 2.4) { I.pa = 1; I.x = I.y = 0; b.t = Math.min(b.t, 0.1); }
    }
    return game;
  },
  // 選單上的樣子：擺滿獎品的機台，兩台座艙慢慢飛
  preview(V) {
    const CR = V.CR; if (!CR?.Machine) return null; const { hw, hd } = ARENA.rect(4), mc = new CR.Machine({ hw, hd }), pz = new CR.Prizes(40), pods = [0, 2, 1].map(i => new CR.Pod(V.colorOf(i))), ln = new CR.Lines(3), am = new CR.Aims(3), all = [mc, pz, ln, am, ...pods], P = []; for (const o of all) V.root.add(o.g);
    for (let i = 0; i < 26; i++) { const a = i * 2.39996, d = 0.36 + 0.6 * Math.sqrt((i + 0.5) / 26); P.push([[0, 1, 2, 3, 1, 0, 2, 4, 0, 1, 2, 3, 0][i % 13], i % 6, Math.cos(a) * d * (hw - 0.7), Math.sin(a) * d * (hd - 0.5), Math.sin(i * 5) * 0.5]); }
    return { update(dt, t) { mc.update(dt, t); pz.begin(); for (const [k, c, x, z, a] of P) if (hyp(x, z) > HOLE + 0.9) pz.put(k, c, x, 0, z, a); ln.begin(); am.begin(); pods.forEach((o, i) => { const a = t * 0.5 + i * 2.1, x = Math.cos(a) * hw * 0.6, z = Math.sin(a) * hd * 0.55, vx = -Math.sin(a) * hw * 0.3, vz = Math.cos(a) * hd * 0.27; o.update(dt, t, { x, z, vx, vz, yaw: Math.atan2(vx, vz), cp: '', u: 0, hold: -1 }); ln.put(o.top, o.tip, x, z, V.colorOf([0, 2, 1][i])); am.put(dt, x, z, V.colorOf([0, 2, 1][i]), 0, 0); }); pz.end(); ln.end(); am.end(); }, dispose() { for (const o of all) o.dispose(); } };
  },
  // 畫面：機台、獎品、每人一台座艙（毛孩坐在上面）、繩子、瞄準圈
  view(V, game) {
    const CR = V.CR; if (!CR?.Machine) return null; const U = V.U, n = game.st.ps.length, mc = new CR.Machine({ hw: game.st.hw, hd: game.st.hd, holes: game.st.g.holes }), pz = new CR.Prizes(56), ln = new CR.Lines(n), am = new CR.Aims(n), pods = game.st.ps.map((p, i) => new CR.Pod(V.colorOf(i))), all = [mc, pz, ln, am, ...pods]; for (const o of all) V.root.add(o.g);
    const EXT = pods.map(k => ({ x: k.seat.x, y: k.seat.y, z: k.seat.z, yaw: 0, scale: 1.14, sit: 1, lean: 0, speed: 0, air: false, vy: 0, ring: false })), H = pods.map(() => ({})), joy = pods.map(() => 0), S = {}, vis = new Map(), D = { down: DOWN, grab: GRAB, up: UP }; let gl = 0;
    const shadows = new Map(), cast = (pet, on) => pet.g.traverse(m => { if (!m.isMesh) return; if (!on) { if (m.castShadow) { shadows.set(m, 1); m.castShadow = false; } } else if (shadows.has(m)) m.castShadow = true; }); /* 毛孩坐在座艙裡：影子改用替身，離場時還原 */
    return {
      update(st, dt, ph, evs) {
        const g = st.g, t = V.time(); const HX = g.holes, exit = x => (HX.length > 1 && x > 0 ? 1 : 0); ln.begin(); am.begin(); pz.begin();
        for (const e of evs || []) {
          if (e.k === 'podbump') { const A = st.ps[e.a], B = st.ps[e.b], dx = B.x - A.x, dz = B.z - A.z, d = hyp(dx, dz) || 1, f = Math.min(1.4, e.f / 6); pods[e.a].bump(-dx / d, -dz / d, f); pods[e.b].bump(dx / d, dz / d, f); V.sparks.hit(e.x, CR.FLY + 0.6, e.z, '#ffd23f', 0.3 + f * 0.2); }
          else if (e.k === 'clawgrab') { V.sparks.stars?.(e.x, 0.9, e.z, 6, '#fff0a0'); V.fx.ring(e.x, e.z, V.colorOf(e.p), 1.3); }
          else if (e.k === 'clawmiss') { V.fx.dust(e.x, 0.08, e.z, 6, { s: 0.12, v: 1.6, up: 0.5 }); V.pop(e.x, 3.5, e.z, '夾空…', 'zh'); }
          else if (e.k === 'prizedrop') { V.pop(e.x, 3.5, e.z, '掉了！', 'bad'); V.sparks.pop(e.x, 0.9, e.z, '#ff9838'); }
          else if (e.k === 'prizeland') V.fx.dust(e.x, 0.06, e.z, 4, { s: 0.12, v: 1.3, up: 0.4 });
          else if (e.k === 'deliver') { const o = st.ps[e.p]; mc.flash(exit(e.x)); V.pop(o.x, pods[e.p].top.y + 2.1, o.z, '+' + e.n, e.kind >= 3 ? 'big' : ''); joy[e.p] = 0.9; const big = e.kind === 4; V.sparks.coin(e.x, 0.7, 0, e.n); V.fx.confetti(e.x, 0.5, 0, big ? 70 : 8 + e.n * 3, big ? 3 : 1.4, { up: 1.3 }); V.fx.ring(e.x, 0, big ? '#ffd23f' : V.colorOf(e.p), big ? 3.2 : 2.1); }
        }
        st.ps.forEach((p, i) => {
          const a = V.actor(i), k = pods[i], c = V.colorOf(i); if (!a) return; if (a.pet.g.parent !== k.body) { k.body.add(a.pet.g); cast(a.pet, false); } /* 毛孩坐進座艙，跟著一起傾斜 */ joy[i] = Math.max(0, joy[i] - dt); const ex = exit(p.x), tg = p.aim && ph !== 'outro' ? g.pz.find(q => q.id === p.aim) : null;
          S.x = p.x; S.z = p.z; S.vx = p.vx; S.vz = p.vz; S.yaw = p.yaw; S.cp = p.cp; S.u = p.cp ? p.ct / D[p.cp] : 0; S.hold = p.hold ? p.hold.k : -1; S.aim = tg ? tg.k : -1; k.update(dt, t, S); pz.blob(p.x, k.top.y + 0.4, p.z, 0.72, 0.32); pz.blob(p.x, k.top.y + 1.3, p.z, 0.45, 0.6); ln.put(k.top, k.tip, p.x, p.z, c, p.hold && !p.cp ? HX[ex] : null); am.put(dt, p.x, p.z, c, !!tg, !!p.hold && !p.cp, p.cp === 'down' || p.cp === 'grab' ? 1 : 0, HX[ex], tg ? Math.max(1.1, PRIZES[tg.k].r * 1.55) : 1.1); if (p.hold) k.prize(p.hold.k, H[i]);
          const e = EXT[i]; e.speed = Math.min(1.1, p.spd); e.lean = U.clamp(-(p.vx * Math.cos(p.yaw) - p.vz * Math.sin(p.yaw)) * 0.12, -1, 1); if (ph !== 'outro' && p.sad > 0) e.mood = 'sad'; else if (ph !== 'outro' && joy[i] > 0) e.mood = 'cheer'; else delete e.mood; a.ext = e; a.ring.g.visible = false; /* 只給 ext.ring = false 不夠：圓環自己的 update 會再打開，跟瞄準圈疊成兩圈 */
        });
        for (const v of vis.values()) v.on = false;
        for (const q of g.pz) { // 獎品：躺著、吊著、掉進洞裡
          let v = vis.get(q.id); if (!v) { v = { x: q.x, z: q.z, y: q.y, rx: 0, rz: 0, s: 1, sq: 0, vy: 0, lit: 0, on: true }; vis.set(q.id, v); } v.on = true; let lit = 0;
          if (q.s === 'held' && H[q.by]) { const o = H[q.by], f = 1 - Math.exp(-30 * dt); v.x += (o.x - v.x) * f; v.z += (o.z - v.z) * f; v.y = o.y; v.rx = o.rx; v.rz = o.rz; v.s = U.damp(v.s, o.s, 14, dt); if (q.t !== v.h) v.h = q.t; }
          else if (q.s === 'in') { const u = Math.min(1, q.t / FALL); v.y -= dt * (2.5 + 9 * u); v.x = U.damp(v.x, q.hx, 7, dt); v.z = U.damp(v.z, 0, 7, dt); v.rx += dt * 3; v.s = U.damp(v.s, 0.72, 8, dt); }
          else { v.x = U.damp(v.x, q.x, 30, dt); v.z = U.damp(v.z, q.z, 30, dt); if (q.vy > 0 && v.vy <= 0 && q.y < 0.3) v.sq = 1; v.vy = q.vy; v.y = q.y; v.rx = U.damp(v.rx, 0, 12, dt); v.rz = U.damp(v.rz, 0, 12, dt); v.s = U.damp(v.s, 1, 12, dt); for (const p of st.ps) if (p.aim === q.id) lit = 1; }
          v.lit = U.damp(v.lit, lit && ph !== 'outro' ? 1 : 0, 18, dt); v.sq = Math.max(0, v.sq - dt * 4); const w = Math.sin(v.sq * Math.PI) * 0.22, br = v.lit * 0.05 * (1 + Math.sin(t * 13)), hop = v.lit * 0.16 * Math.abs(Math.sin(t * 9)); /* 被鎖定：亮邊＋在原地一直跳，「現在按就夾得到」 */ pz.put(q.k, q.c, v.x, v.y + hop, v.z, q.a, v.rx, v.rz, v.s * (1 + w * 0.6 + br), v.s * (1 - w + br), v.lit, q.s !== 'lie' ? 1 : 0);
        }
        for (const [id, v] of vis) if (!v.on) vis.delete(id); gl -= dt; if (gl <= 0) { gl = 0.35; for (const q of g.pz) if (q.k === 4 && q.s === 'lie') { const v = vis.get(q.id); if (v) V.sparks.stars?.(v.x + (Math.random() - 0.5) * 0.6, v.y + 0.9, v.z + 0.2, 1, '#fff2a8'); } } /* 金獎盃一直閃 */
        pz.end(); ln.end(); am.end(); mc.update(dt, t, { fin: st.fin });
      },
      dispose() { game.st.ps.forEach((p, i) => { const a = V.actor(i); if (a) { cast(a.pet, true); a.home(); a.ring.g.visible = a.on; } }); for (const o of all) o.dispose(); },
    };
  },
};
