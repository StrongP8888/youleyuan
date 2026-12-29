// 飆速卡丁：繞樂園外圈的賽道，八台車同一個畫面，鏡頭在車陣後面追。車子自己會加速，搖桿左右是方向盤，A 是氮氣。
// 過彎有離心力：壓住方向往彎裡切就是甩尾，甩越久出彎噴越遠（藍→橘→紫）。路上有加速帶、氮氣瓶、金幣、寶箱，也有三角錐和果醬。
// 每過一道拱門（一圈四道）照通過順序領 3／2／1 枚，第四名以後也有 1 枚；落後太多會被救援氣球拖著衝回車陣（不扣金幣，那一小段無敵）。
// 模擬用「長條場地」：把賽道拉直，x 是離中心線多遠（右邊為正），往前是 -z（s = -z 是跑了多遠）；畫面再用 road.map() 彎回真正的賽道。
import { makeGame } from '../core/game.js';
import { makeRoad } from '../core/road.js';
import { KART_PATH } from '../core/tracks.js';
const hyp = Math.hypot, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const HW = KART_PATH.hw, V0 = 17, SPAN = 19; // 路面半寬；一般極速；車陣最多拉多長（再落後就吊回來）
const LAT = 8.5, CF = 0.3, PAY = [3, 2, 1], NITRO = 1.5; // 橫移速度；離心力係數；拱門獎金；氮氣持續秒數
let ROAD = null; export const road = () => (ROAD ||= makeRoad(KART_PATH.pts));

export default {
  id: 'kart', name: '飆速卡丁', tag: '甩尾、氮氣、衝！', a: 'none', secs: 70, time: 'noon', music: 'race', keys: ['氮氣', '加速衝刺'], stick: '左右轉',
  how: '左右轉方向。過彎壓住方向會甩尾，出彎自動噴射。按 A 開氮氣！每過一道拱門，前面的領得多',
  arena: () => ({ shape: 'none' }),
  cam: () => ({ p: [2, 6, 44], l: [2, 1, 31], f: 44, focus: 14, range: 40, dof: 0.2 }),
  make(env) {
    const n = env.ps.length, mod = this, r = env.rng, R = road(), L = R.L, AR = KART_PATH.arches || [0, L / 3, (L * 2) / 3], GRID = KART_PATH.grid, MID = AR.map((a, i) => (a + (i + 1 < AR.length ? AR[i + 1] : L)) / 2); // AR：一圈裡拱門的位置；MID：兩道拱門的正中間（放寶箱）
    const game = makeGame(env, mod, { shape: 'strip', hw: HW, zf: -60, zb: 30, edge: 'wall', a: 'none', fallLoss: 0.1, hitDrop: 2, hitUp: 3.4, kb: 5, stun: 0.55, boxes: 0, outT: 0.7, carry: 1, rad: 1.4 }, {
      init: sim => { const key = env.ps.map((_, i) => (env.bank?.[i] || 0) + r() * 0.9), slot = env.ps.map((_, i) => i).sort((a, b) => key[a] - key[b]); /* 起跑順序：巡迴賽裡金幣少的排前面（領先的人從後面追），一樣多就抽籤；不照座位排，不然第一個加入的人永遠排頭 */ sim.st.ps.forEach((p, i) => { const k = slot.indexOf(i), gr = GRID?.[k]; Object.assign(p, { x: gr ? gr[0] : (k % 2 ? 1 : -1) * 2.2, z: gr ? -gr[1] : 3.7 + k * 2.4, yaw: Math.PI, kv: 0, nit: 1, nT: 0, mT: 0, pT: 0, dT: 0, dr: 0, tier: 0, wT: 0, resc: 0, lap: 0, pos: k, steer: 0 }); p.sx = p.x; p.sz = p.z; }); return { fs: [], arches: [], slot: 1, an: 0, lead: 0, last: 0, rear: 0, gap2: 0, laps: env.ps.map(() => 0), firsts: env.ps.map(() => 0), L, hw: HW }; },
      warm() { window(); },
      start() { for (const p of game.st.ps) Object.assign(p, { nit: 1, nT: 0, mT: 0, pT: 0, dT: 0, resc: 0, lap: 0 }); extend(80); },
      on: {
        // 開車：自動加速；左右轉；離心力；甩尾與噴射
        move(p, dt, ctl, ix) {
          const st = game.st, g = st.g, sim = game.sim, kap = R.curve(-p.z); p.kv = clamp(-p.vz, 0, 40); for (const k of ['nT', 'mT', 'pT', 'wT', 'resc']) if (p[k] > 0) p[k] = Math.max(0, p[k] - dt);
          if (p.resc > 0) { if (p.z < g.lead + SPAN * 0.55) p.resc = 0; else { p.kv += clamp(V0 * 2.2 - p.kv, 0, 60 * dt); p.vx += clamp(-p.x * 0.6 - p.vx, -20 * dt, 20 * dt); p.vz = -p.kv; p.inv = Math.max(p.inv, 0.3); p.stun = 0; p.steer *= Math.exp(-6 * dt); p.dT = 0; p.tier = 0; return true; } } /* 救援氣球拖著衝回車陣 */
          if (!ctl) { p.kv *= Math.exp(-0.9 * dt); p.vx *= Math.exp(-3 * dt); p.vz = -p.kv; p.dT = 0; p.tier = 0; p.steer *= Math.exp(-6 * dt); return true; } // 打滑、被撞：慢慢失速
          if (!st.live) { p.kv = Math.max(0, p.kv - 30 * dt); p.vx *= Math.exp(-8 * dt); p.vz = -p.kv; p.steer += (ix - p.steer) * Math.min(1, dt * 10); return true; } // 還沒開始：停在起跑格
          p.nit = Math.min(3, p.nit + dt / 11); const back = p.z - g.lead, cu = p.pos === 0 ? (g.gap2 > 6 ? -0.06 : 0) : clamp(back / 13, 0, 1) * 0.3 + (p.pos === n - 1 && n > 2 && p.z - g.rear > 4 ? 0.16 : 0), /* 落後越多追得越快；一個人掉隊更快 */ m = sim.vmul(p), bst = p.nT > 0 ? 1.36 : p.pT > 0 ? 1.28 : p.mT > 0 ? 1.2 : 1, top = V0 * (1 + cu) * (1 + (m - 1) * 0.5) * bst * (p.wT > 0.2 ? 0.8 : 1); /* 貼著護欄磨：跑不快 */
          p.kv += clamp(top - p.kv, -7 * dt, (bst > 1 ? 34 : 10) * dt); if (p.nT > 0) p.ram = 0.12;
          const grip = 0.45 + 0.55 * Math.min(1, p.kv / V0), vxT = ix * LAT * grip + kap * p.kv * p.kv * CF; p.vx += clamp(vxT - p.vx, -34 * dt, 34 * dt); p.vz = -p.kv; p.steer += (ix - p.steer) * Math.min(1, dt * 10);
          const into = -ix * Math.sign(kap); // 往彎裡打多少
          if (Math.abs(kap) > 0.028 && into > 0.42 && p.kv > 11 && p.wT <= 0) { if (p.dT <= 0) p.dr = Math.sign(ix); p.dT += dt; const t = p.dT > 2.1 ? 3 : p.dT > 1.3 ? 2 : p.dT > 0.6 ? 1 : 0; if (t > p.tier) { p.tier = t; sim.ev('drift', { p: p.i, x: p.x, z: p.z, tier: t }); } }
          else { if (p.tier > 0) { p.mT = [0, 0.7, 1.15, 1.7][p.tier]; sim.ev('turbo', { p: p.i, x: p.x, z: p.z, tier: p.tier }); } p.dT = 0; p.tier = 0; }
          return true;
        },
        act(p) { if (!game.st.live) return true; if (p.nit >= 1 && p.nT <= 0) { p.nit -= 1; p.nT = NITRO; p.ram = 0.2; game.sim.ev('nitro', { p: p.i, x: p.x, z: p.z }); } return true; }, // A：氮氣
        wall(p) { if (p.wT <= 0) { p.vz *= 0.86; game.sim.ev('scrape', { p: p.i, x: p.x, z: p.z }); } p.wT = 0.35; p.dT = 0; p.tier = 0; }, // 擦到護欄：掉速、甩尾中斷
        hit(v, by, how) { v.vz = -Math.max(8, v.kv * (how === 'jelly' ? 0.72 : 0.66)); v.kv = -v.vz; v.nT = v.mT = v.pT = v.dT = 0; v.tier = 0; },
        behind(p) { const st = game.st; if (p.out) return; if (!st.live) { p.z = Math.min(p.z, st.zb); return; } if (p.z > st.zb + 8) p.z = st.zb + 8; if (p.resc <= 0) { p.resc = 1.6; game.sim.ev('tow', { p: p.i, x: p.x, z: p.z }); } }, // 落後太多：救援氣球拖回車陣
        spawn(p) { const g = game.st.g, z = g.lead + SPAN * 0.55; let x = clamp(p.x, -HW + 1.5, HW - 1.5); for (const c of [x, 0, -2.6, 2.6, -4, 4]) if (!game.st.ps.some(q => q !== p && !q.out && Math.abs(q.z - z) < 3 && Math.abs(q.x - c) < 1.8)) { x = c; break; } p.kv = V0 * 0.95; p.vz = -p.kv; return [x, z]; },
      },
      update(dt, left) {
        const st = game.st, g = st.g, sim = game.sim; window(); extend(-g.lead + 70);
        // 名次：誰在前面
        const order = st.ps.map(p => p.i).sort((a, b) => st.ps[a].z - st.ps[b].z); order.forEach((i, k) => { st.ps[i].pos = k; }); g.gap2 = order.length > 1 ? st.ps[order[1]].z - st.ps[order[0]].z : 0; g.rear = order.length > 1 ? st.ps[order[order.length - 2]].z : 0; /* 倒數第二台在哪 */
        // 拱門
        for (const a of g.arches) { for (const p of st.ps) { if (a.done[p.i] || p.out || p.z > a.z) continue; a.done[p.i] = 1; const k = a.n++, v = (PAY[k] || 1) + (st.fin ? 1 : 0); if (k === 0) g.firsts[p.i]++; if (a.kind === 'start') { p.lap++; g.laps[p.i] = p.lap; } if (st.live) { sim.give(p, v, 'arch'); sim.ev('arch', { p: p.i, x: p.x, z: p.z, v, rk: k, no: a.no, lap: a.kind === 'start' ? p.lap : 0 }); } } }
        while (g.arches.length && g.arches[0].z > st.zb + 8) g.arches.shift();
        // 路上的東西
        let w = 0; for (const f of g.fs) {
          if (f.z > st.zb + 3) continue; let gone = false;
          for (const p of st.ps) {
            if (p.out) continue; const dx = Math.abs(p.x - f.x), dz = Math.abs(p.z - f.z), Rk = sim.rad(p);
            if (f.k === 'pad') { if (dx < 1.2 + Rk * 0.5 && dz < 1.7 && p.y < 0.5 && p.stun <= 0) { if (p.pT <= 0.25) sim.ev('pad', { p: p.i, x: f.x, z: f.z }); p.pT = 1.0; } }
            else if (f.k === 'nitro') { if (hyp(dx, dz) < 0.6 + Rk && p.stun <= 0) { p.nit = Math.min(3, p.nit + 1); sim.ev('nitroget', { p: p.i, x: f.x, z: f.z }); gone = true; break; } }
            else if (f.k === 'cone') { if (hyp(dx, dz) < 0.32 + Rk && p.y < 0.6) { if (p.giant <= 0 && p.rainbow <= 0) p.vz *= 0.8; sim.ev('cone', { p: p.i, x: f.x, z: f.z, vx: p.vx, vz: p.vz }); gone = true; break; } }
            else if (f.k === 'jam') { if (hyp(dx, dz) < 0.75 + Rk * 0.5 && p.y < 0.3 && p.stun <= 0 && p.inv <= 0) { if (sim.hit(p, null, 'jelly', { kind: 'slip', drop: 1, stun: 0.85 })) sim.ev('squish', { x: f.x, z: f.z, p: p.i }); } }
          }
          if (!gone) g.fs[w++] = f;
        } g.fs.length = w;
      },
      bot(p, dt, pre) { drive(p, dt, pre); },
      hud() { const st = game.st; return { say: st.fin ? '最後衝刺！每道拱門多 1 枚' : '', tone: st.fin ? 'gold' : '', extra: st.ps.map(p => `跑第 ${p.pos + 1}`), pos: st.ps.map(p => p.pos) }; },
      pad(p) { return { a: '氮氣', an: Math.floor(p.nit + 1e-6), ai: 'nitro', rl: '金幣', note: p.resc > 0 ? '救援氣球拖你回去' : `賽道上跑第 ${p.pos + 1}`, tone: p.nT > 0 ? 'gold' : '' }; },
      score() { const g = game.st.g; return { laps: g.laps.slice(), firsts: g.firsts.slice() }; },
      vst() { return view(); }, vev(e) { if (e.x == null || e.z == null) return e; const o = { ...e }; R.map(e.x, e.z, M); o.x = M.x; o.z = M.z; if (e.yaw != null) o.yaw = R.yaw(e.yaw, M.th); if (e.x1 != null) { R.map(e.x1, e.z1, M); o.x1 = M.x; o.z1 = M.z; } return o; },
    });
    const st = game.st, sim = game.sim, M = {};
    function window() { const g = st.g; let lead = 1e9, last = -1e9; for (const p of st.ps) if (!p.out) { lead = Math.min(lead, p.z); last = Math.max(last, p.z); } if (lead > 1e8) { lead = g.lead; last = g.last; } g.lead = lead; g.last = Math.min(last, lead + SPAN); st.zf = lead - 60; st.zb = lead + SPAN; }
    // ───────── 賽道上擺什麼：每 12 格一段，照那一段是直線還是彎道決定 ─────────
    const put = (k, x, s) => st.g.fs.push({ id: st.n++, k, x, z: -s }), cm = 0.2 + n / 6.5, coin = (x, s) => { if (r() < cm * 0.5) sim.coin(x, -s, { life: 99 }); }; // 金幣量跟人數走
    function extend(until) {
      const g = st.g;
      for (;;) { const k = g.an, a = AR[k % AR.length], s = Math.floor(k / AR.length) * L + a; if (s > until + 50) break; g.an++; g.arches.push({ id: st.n++, z: -s, no: k, kind: a === 0 ? 'start' : 'check', done: env.ps.map(() => (k === 0 ? 1 : 0)), n: 0 }); } // 第一道就是起跑線，不算獎金
      while (g.slot * 12 < until) {
        const i = g.slot++, s = i * 12, k0 = R.curve(s), k1 = R.curve(s + 6), kk = Math.abs(k0) > Math.abs(k1) ? k0 : k1, curve = Math.abs(kk) > 0.018, sl = s % L, u = r(), ins = -Math.sign(kk) * HW * 0.5;
        if (MID.some(m => m >= sl && m < sl + 12)) { const o = i % 2; for (const [j, x] of [-4, -1.35, 1.35, 4].entries()) sim.box(x, -s, (j + o) % 2 ? 'buff' : 'toy'); continue; } // 每兩道拱門中間一排寶箱
        if (curve) { if (u > 0.45) for (let j = 0; j < 4; j++) coin(ins + (r() - 0.5) * 0.6, s + j * 2.4); if (u < 0.3) put('jam', -ins * 0.9 + (r() - 0.5), s + 5); else if (u < 0.5) put('nitro', ins * 0.3, s + 8); }
        else if (u < 0.42) { const x = (r() - 0.5) * (HW * 2 - 3.4); put('pad', x, s + 3); for (let j = 0; j < 2; j++) coin(x, s + 6.5 + j * 2); if (n > 3 && r() < 0.6) put('pad', clamp(x + (x > 0 ? -1 : 1) * (3.2 + r() * 2), -HW + 1.7, HW - 1.7), s + 3); }
        else if (u < 0.62) { const x = (r() - 0.5) * (HW * 2 - 3); for (let j = 0; j < 3; j++) put('cone', x + (j - 1) * 1.1, s + 4 + Math.abs(j - 1) * 0.9); for (let j = 0; j < 3; j++) coin(clamp(x + (x > 0 ? -3.4 : 3.4), -HW + 1, HW - 1), s + 2 + j * 2); }
        else if (u < 0.78) { put('nitro', (r() - 0.5) * (HW * 2 - 2.4), s + 5); }
        else { const x = (r() < 0.5 ? -1 : 1) * (1.5 + r() * 2.5); for (let j = 0; j < 5; j++) coin(x + Math.sin(j * 0.9) * 1.2, s + 1 + j * 2); if (r() < 0.4) put('jam', -x, s + 6); }
      }
    }
    // ───────── 電腦車手：走內線、吃加速帶和氮氣、閃三角錐和果醬，直線才開氮氣 ─────────
    function drive(p, dt, pre) {
      const I = p.in, g = st.g, b = (p.bot ||= { t: r() * 0.2, skill: 0.5 + r() * 0.45, tx: p.x, nT: 1.5 + r() * 3, bT: 1 + r() * 2 }); I.x = I.y = 0; if (p.out || pre || p.stun > 0 || !st.live) return; b.t -= dt; b.nT -= dt; const s = -p.z, kap = R.curve(s);
      if (b.t <= 0) {
        b.t = 0.1 + r() * 0.12 + (1 - b.skill) * 0.12; const kA = R.curve(s + 9), line = -Math.sign(kA) * Math.min(1, Math.abs(kA) / 0.045) * HW * 0.5; let best = p.x, bs = 1e9;
        for (let k = 0; k < 9; k++) {
          const x = -HW + 1.2 + k * ((HW * 2 - 2.4) / 8); let c = Math.abs(x - line) * 0.22 + Math.abs(x - p.x) * 0.3 + r() * 0.4 * (1.2 - b.skill);
          for (const f of g.fs) { const dz = p.z - f.z; if (dz < 1 || dz > 24) continue; const wt = 1 / (1 + dz * 0.12), dx = Math.abs(x - f.x); if (f.k === 'pad') { if (dx < 1.1) c -= 3 * wt; } else if (f.k === 'nitro') { if (dx < 0.8 && p.nit < 2.5) c -= 2.6 * wt; } else if (f.k === 'cone') { if (dx < 1.1) c += 3 * wt; } else if (f.k === 'jam') { if (dx < 1.5) c += 6 * wt * (p.gum > 0 ? 0.2 : 1); } }
          for (const co of st.coins) { const dz = p.z - co.z; if (dz > 1 && dz < 16 && Math.abs(x - co.x) < 0.9) c -= 0.45 / (1 + dz * 0.15); }
          for (const bx of st.boxes) { const dz = p.z - bx.z; if (dz > 1 && dz < 20 && Math.abs(x - bx.x) < 1.1 && (bx.kind === 'buff' || !p.item)) c -= 2.4 / (1 + dz * 0.12); }
          for (const t of st.things) { if (t.k !== 'jelly') continue; const dz = p.z - t.z; if (dz > 0.5 && dz < 14 && Math.abs(x - t.x) < 1.4) c += 5 / (1 + dz * 0.15); }
          for (const q of st.ps) { if (q === p || q.out) continue; const dz = p.z - q.z; if (dz > 0.5 && dz < 5 && Math.abs(x - q.x) < 1.5) c += (p.nT > 0 || p.boost > 0 ? -0.8 : 1.2) / (1 + dz * 0.3); }
          if (c < bs) { bs = c; best = x; }
        }
        b.tx = best;
      }
      const grip = 0.45 + 0.55 * Math.min(1, p.kv / V0); I.x = clamp((b.tx - p.x) * 1.3 - (kap * p.kv * p.kv * CF) / (LAT * grip), -1, 1); if (p.dizzy > 0 && b.skill > 0.75) I.x = -I.x; // 厲害的電腦被砸派還是開得直
      if (p.nit >= 1 && p.nT <= 0 && b.nT <= 0) { const kA = R.curve(s + 10), kB = R.curve(s + 22); if (Math.abs(kap) < 0.014 && Math.abs(kA) < 0.014 && Math.abs(kB) < 0.03 && (p.pos > 0 || r() < 0.3)) { I.pa = 1; b.nT = 1.2 + r() * 2.5 * (1.3 - b.skill); } else b.nT = 0.3; }
      sim.botItem(p, b);
    }
    // ───────── 畫面用的狀態：拉直的座標彎回賽道上 ─────────
    const VP = st.ps.map(p => Object.create(p)), vm = new WeakMap(), V = Object.create(st); V.ps = VP;
    const bend = (list, out) => { out.length = 0; for (const c of list) { let o = vm.get(c); if (!o) { o = Object.create(c); vm.set(c, o); } R.map(c.x, c.z, M); o.x = M.x; o.z = M.z; o.th = M.th; if (c.vx || c.vz) { const y = R.yaw(Math.atan2(c.vx, c.vz), M.th), v = hyp(c.vx, c.vz); o.vx = Math.sin(y) * v; o.vz = Math.cos(y) * v; } if (c.ox != null) { R.map(c.ox, c.oz, M); o.ox = M.x; o.oz = M.z; } if (c.tx != null) { R.map(c.tx, c.tz, M); o.tx = M.x; o.tz = M.z; } out.push(o); } return out; };
    const vc = [], vb = [], vt = [], vf = [], va = []; let vg = null;
    function view() { st.ps.forEach((p, i) => { const o = VP[i]; R.map(p.x, p.z, M); o.x = M.x; o.z = M.z; o.yaw = R.yaw(p.yaw, M.th); o.th = M.th; o.lx = p.x; o.lz = p.z; }); V.coins = bend(st.coins, vc); V.boxes = bend(st.boxes, vb); V.things = bend(st.things, vt); vg = vg || Object.create(st.g); vg.fs = bend(st.g.fs, vf); va.length = 0; for (const a of st.g.arches) { let o = vm.get(a); if (!o) { o = Object.create(a); vm.set(a, o); R.map(0, a.z, M); o.x = M.x; o.z = M.z; o.th = M.th; o.lz = a.z; } va.push(o); } vg.arches = va; V.g = vg; return V; }
    return game;
  },
  // 畫面：賽道、卡丁車（毛孩坐在車上）、路上的東西、拱門、追車鏡頭
  view(V, game) {
    const KK = V.KK; if (!KK?.Kart) return null; const U = V.U, R = road(), track = V.TR?.Track ? new V.TR.Track(V.stage, V.park, R) : null, n = game.st.ps.length;
    const karts = game.st.ps.map((p, i) => { const k = new KK.Kart(V.colorOf(i)); V.root.add(k.g); return k; }), KS = karts.map(() => ({ sc: 1, spin: 0, was: false, far: 1 })), EXT = karts.map(k => ({ x: k.seat.x, y: k.seat.y, z: k.seat.z, yaw: 0, scale: 1.14, sit: 1, lean: 0, speed: 0, dash: 0, stun: null, air: false, vy: 0 }));
    V.lite(true); /* 車陣很擠：開寶箱、拿 Buff 的特效用小的 */ const speed = new KK.SpeedFx(); V.root.add(speed.g); const fs = new Map(), arches = new Map(), tows = new Map(), P = {}, Q = {}, W = V.T.MathUtils; let zLead = null, zLast = null, kS = 0, fov = 44, it = 0;
    const mk = f => (f.k === 'pad' ? new KK.Pad() : f.k === 'cone' ? new KK.Cone() : f.k === 'jam' ? new KK.Jam() : new KK.Nitro());
    const sync = (map, list, make, upd) => { for (const o of map.values()) o.live = false; for (const x of list) { let o = map.get(x.id); if (!o) { o = make(x); V.root.add(o.g); map.set(x.id, o); } o.live = true; upd(o, x); } for (const [id, o] of map) if (!o.live) { V.root.remove(o.g); o.dispose?.(); map.delete(id); } };
    return {
      update(st, dt, ph, evs) {
        const g = st.g, t = V.time(), zs = []; let lead = 1e9, last = -1e9, vs = 0, vm = 0, cnt = 0;
        st.ps.forEach((p, i) => {
          const a = V.actor(i), k = karts[i], s = KS[i]; if (!a) return; if (p.out > 0) { k.g.visible = false; s.was = false; return; }
          if (a.pet.g.parent !== k.body) k.body.add(a.pet.g); a.ring.g.visible = false; if (!s.was) { s.was = true; s.spin = 0; } // 毛孩坐進車裡，跟著車身一起傾
          s.sc = U.damp(s.sc, (p.tiny > 0 ? 0.62 : 1) * (p.giant > 0 ? 1.5 : 1), 9, dt); if (p.stun > 0 && p.stunK !== 'zap') s.spin += dt * 12.5; else { s.spin = Math.atan2(Math.sin(s.spin), Math.cos(s.spin)); s.spin = U.damp(s.spin, 0, 9, dt); } // 打滑、被撞：整台車轉圈
          const bl = p.nT > 0 ? 1 : p.pT > 0 ? 0.75 : p.resc > 0 ? 0.6 : p.mT > 0 ? 0.55 : p.boost > 0 ? 0.6 : 0, v = p.kv / V0; s.far = U.damp(s.far, zLast == null ? 1 : 1 + 0.36 * U.clamp((zLast - p.lz - 3) / 10, 0, 1), 6, dt); /* 離鏡頭遠的車畫大一點，才看得到自己（碰撞大小不變） */ k.g.visible = true; k.g.position.set(p.x, p.y, p.z); k.g.rotation.y = p.yaw + s.spin; k.g.scale.setScalar(s.sc * s.far); k.update(dt, t, { speed: v, steer: p.steer, boost: bl, drift: p.tier, side: p.dr || 1, k: 1 });
          const e = EXT[i]; e.lean = p.steer * 0.8; e.speed = Math.min(1.6, v); e.dash = bl; e.stun = p.stun > 0 ? (p.stunK === 'zap' ? 'zap' : 'dizzy') : null; a.ext = e;
          lead = Math.min(lead, p.lz); zs.push(p.lz); vs += v; vm = Math.max(vm, v); cnt++;
        });
        // 追車鏡頭：最後一台的後上方，看向車陣前面；車陣拉得越長鏡頭越高越遠。開場先從車頭前面繞一圈到車尾
        if (lead < 1e8) { zs.sort((a, b) => a - b); last = zs[zs.length - 1]; if (zs.length > 2 && last - zs[zs.length - 2] > 6) last = zs[zs.length - 2] + 4; /* 只有一台掉隊：鏡頭不等它，它會加速追上來或被吊回來 */ last = Math.min(last, lead + SPAN); const dz = cnt ? (vs / cnt) * V0 * dt : 0; zLead = zLead == null ? lead : U.damp(zLead - dz, lead, 5, dt); zLast = zLast == null ? last : U.damp(zLast - dz, last, 3, dt); } /* 先照車陣的平均速度往前推再追，鏡頭才不會一直落後一截 */
        if (zLead != null) {
          const spread = Math.max(0, zLast - zLead), back = (8 + spread * 0.3) * (1 - 0.14 * kS), h = Math.min(8.6, (4.6 + spread * 0.26) * (1 - 0.1 * kS)); /* 車陣擠在一起時鏡頭貼近；噴射時視角拉寬、鏡頭再往前貼（車不會變小，但背景衝得更快） */ it = ph === 'intro' ? it + dt : ph === 'ready' ? Math.max(it, 3.2) + dt : 99; const orbit = (1 - U.smooth(0, 1, U.clamp(it / 4.2, 0, 1))) * 2.7;
          R.at(-zLast + spread * 0.6 + 6.5, Q); R.at(-zLast - back, P); let cx = P.x, cz = P.z, ch = h;
          if (orbit > 0.001) { R.at(-(zLead + zLast) / 2, P); const dx = cx - P.x, dz = cz - P.z, c = Math.cos(orbit), sn = Math.sin(orbit), k = 1 - orbit * 0.12; cx = P.x + (dx * c - dz * sn) * k; cz = P.z + (dx * sn + dz * c) * k; ch = h - orbit * 0.9; Q.x = U.lerp(Q.x, P.x, Math.min(1, orbit)); Q.z = U.lerp(Q.z, P.z, Math.min(1, orbit)); }
          kS = U.damp(kS, cnt && ph === 'play' ? U.clamp(0.2 + (Math.max(vs / cnt, vm * 0.9) - 0.98) * 2.6, 0, 1) : 0, 4, dt); fov = U.damp(fov, 44 + 10 * kS, 4, dt); /* 平常就有一點速度線；有人噴射時視角拉寬、鏡頭壓低 */
          V.stage.dir.lift = 0.13 + 0.09 * U.clamp((spread - 6) / 12, 0, 1); /* 畫面往上挪一點：最後一台才不會被下面的計分卡蓋住；車陣拉得越長最後一台越靠下，就挪多一點 */ V.cam({ p: [cx, ch, cz], l: [Q.x, 0.9, Q.z], f: fov, focus: Math.hypot(cx - Q.x, cz - Q.z, ch), range: 46, dof: 0.18 }); V.stage.shade(Q.x, 0, Q.z, 36); V.face(Math.atan2(cx - Q.x, cz - Q.z));
        }
        speed.update(dt, t, { k: kS }); track?.update(dt, t, { s: -(zLead || 0), fin: st.fin });
        sync(fs, g.fs, mk, (o, f) => { o.g.position.set(f.x, f.k === 'nitro' ? 0.75 : 0, f.z); o.g.rotation.y = f.th; o.update(dt, t, { k: 1, gold: st.fin }); });
        sync(arches, g.arches, a => { const o = new KK.Arch({ w: HW * 2 + 0.5, kind: a.kind }); o.pass = 0; o.no = a.no; return o; }, (o, a) => { const gone = zLast != null && a.lz > zLast + 2.5; o.kk = U.damp(o.kk ?? 1, gone ? 0 : 1, 14, dt); if (gone && !o.pop) { o.pop = 1; V.fx.confetti(a.x, 4.6, a.z, 50, 6, { up: 0.8, d: 3 }); } /* 最後一台也過了：拱門收掉，才不會擋在鏡頭前面 */ o.pass = Math.max(0, o.pass - dt * 1.8); o.g.position.set(a.x, 0, a.z); o.g.rotation.y = a.th; o.update(dt, t, { k: o.kk, gold: st.fin, pass: o.pass }); });
        // 救援氣球：把車吊回來，落地就放開
        for (const [i, w] of tows) { const p = st.ps[i]; w.t += dt; const on = p.resc > 0 && !(p.out > 0); w.k = U.damp(w.k, on ? 1 : 0, on ? 12 : 7, dt); w.o.g.position.set(p.x, p.y, p.z); w.o.g.rotation.y = p.yaw; w.o.g.scale.setScalar(KS[i].far * 0.72); w.o.g.visible = !(p.out > 0); w.o.update(dt, t, { k: w.k }); if (!on && w.k < 0.02) { V.root.remove(w.o.g); w.o.dispose?.(); tows.delete(i); } }
        for (const e of evs || []) {
          if (e.k === 'arch') { for (const o of arches.values()) if (o.no === e.no) o.pass = Math.max(o.pass, e.rk === 0 ? 0.7 : 0.3); V.pop(e.x, 2.6, e.z, '+' + e.v, e.rk === 0 ? 'big' : ''); if (e.lap) V.pop(e.x, 3.4, e.z, `第 ${e.lap + 1} 圈`, 'zh'); }
          else if (e.k === 'nitro') V.stage.dir.shake(0.14); else if (e.k === 'tow') { if (!tows.has(e.p)) { const o = new KK.Tow(); V.root.add(o.g); o.g.visible = false; tows.set(e.p, { o, t: 0, k: 0 }); } else tows.get(e.p).t = 0; }
          else if (e.k === 'cone') V.sparks.pop(e.x, 0.4, e.z, '#ff9838'); else if (e.k === 'scrape') V.sparks.hit(e.x, 0.5, e.z, '#ffd23f'); else if (e.k === 'nitroget') V.sparks.buff?.(e.x, 0.7, e.z, '#4cc3ff'); else if (e.k === 'turbo') V.pop(e.x, 2.2, e.z, ['', '噴射！', '大噴射！', '超級噴射！'][e.tier], 'zh');
        }
      },
      dispose() {
        karts.forEach((k, i) => { const a = V.actor(i); if (a) { a.home(); a.ring.g.visible = a.on; } V.root.remove(k.g); k.dispose?.(); }); for (const m of [fs, arches]) for (const o of m.values()) { V.root.remove(o.g); o.dispose?.(); } for (const w of tows.values()) { V.root.remove(w.o.g); w.o.dispose?.(); }
        V.root.remove(speed.g); speed.dispose?.(); track?.dispose(); V.face(0); V.stage.dir.lift = 0;
      },
    };
  },
};