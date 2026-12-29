// 貪吃闖關：水池上的巨型跑步機，障礙一關一關捲過來。毛孩自己會跟著皮帶跑，搖桿是在畫面上移動、A 是跳。
// 吃點心會長大（最多 5 級），每過一道關卡拱門領金幣：體型 0 領 1 枚、1～2 領 2 枚、3～4 領 3 枚、5 領 4 枚（最前面的再 +1）；被障礙撞到會縮水、往後飛，掉出皮帶尾端或掉進缺口就落水。
// 模擬用「長條場地」：關卡擺在一條往 -z 延伸的直線上，st.g.zc 是畫面原點現在對到哪裡（畫面座標 z = 模擬座標 z - zc）。
import { makeGame, K } from '../core/game.js';
const hyp = Math.hypot, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const HW = 5.2, FRONT = -9.8, BACK = 6.3, LV = 5; // 皮帶半寬；畫面上最前、最後能站的地方；體型上限
const TINT = ['#ffd23f', '#ff9838', '#5fd6b7', '#ff7eb6', '#8f6bff', '#4cb8ff', '#ff4d5e'];
const NAMES = { hurdles: '跨欄', logs: '滾木', gaps: '斷橋', pends: '大擺槌', walls: '推牆', springs: '彈簧床', mix: '大亂鬥' };

export default {
  id: 'run', name: '貪吃闖關', tag: '邊跑邊吃闖關去', a: 'jump', secs: 65, time: 'noon',
  how: '障礙來了就閃、就跳。吃點心會長大，每過一關，體型越大領越多',
  arena: () => ({ shape: 'rect', hw: HW, hd: 9, floor: 'none', edge: 'water' }),
  cam: () => ({ p: [0, 15.5, 19], l: [0, 0, -3.2], f: 34, focus: 25, range: 14, dof: 0.6 }),
  lineup: { shape: 'rect', hw: 8, hd: 4.8, floor: 'plaza', edge: 'fence' }, // 排名畫面站的地方
  make(env) {
    const n = env.ps.length, mod = this, r = env.rng, pick = a => a[Math.floor(r() * a.length)];
    const game = makeGame(env, mod, { shape: 'strip', hw: HW, zf: FRONT, zb: BACK, edge: 'wall', a: 'jump', fallLoss: 0.2, hitDrop: 2, boxes: 0, outT: 1.2, carry: 1 }, {
      init: sim => { sim.st.ps.forEach((p, i) => { p.lv = 0; p.x = ((i % 4) - 1.5) * 2.3 + (Math.floor(i / 4) ? 1.1 : 0); p.z = 1.5 + Math.floor(i / 4) * 2.2; p.sx = p.x; p.sz = p.z; }); return { zc: 0, speed: 2.6, cz: -14, stage: 0, obs: [], bands: [{ id: 1, z0: 12, z1: -14, solid: [[-HW, HW]], tint: 0 }], food: [], lv: env.ps.map(() => 0), gates: env.ps.map(() => 0), ate: env.ps.map(() => 0), say: '', sayT: 0, water: true, kinds: [], hw: HW }; },
      warm(dt) { const g = game.st.g; scroll(dt, 2.6); while (g.cz > g.zc + FRONT - 3) { band(g.cz, g.cz - 6, FULL, 0); g.cz -= 6; } }, // 開場：皮帶先慢慢轉，前面一直補平地
      start() { const g = game.st.g; for (const p of game.st.ps) { p.lv = 0; p.size = 1; } extend(g.cz - 2); },
      on: {
        // 自己跟著皮帶跑：搖桿是相對於畫面的移動
        move(p, dt, ctl, ix, iz) { if (!ctl) return false; const g = game.st.g, m = game.sim.vmul(p), tx = ix * K.SPEED * m, tz = -g.speed + iz * (iz < 0 ? 3.6 : 4.4) * m, ex = tx - p.vx, ez = tz - p.vz, e = hyp(ex, ez), a = K.ACC * (p.air ? 0.55 : 1) * dt; if (e <= a) { p.vx = tx; p.vz = tz; } else { p.vx += (ex / e) * a; p.vz += (ez / e) * a; } return true; },
        behind(p) { if (!p.out) { shrink(p, 2); game.sim.fall(p); } }, // 被皮帶帶到尾端：落水
        spawn(p) { const g = game.st.g, z = g.zc - 2.5; for (const x of [p.x * 0.5, 0, -1.6, 1.6, -3.2, 3.2, -4.3, 4.3]) if (solidAt(x, z) && solidAt(x, z - 1.5) && !g.obs.some(o => o.k !== 'gate' && Math.abs(o.z - z) < 2.2 && Math.abs(o.x - x) < (o.w || 1.7) / 2 + 1)) return [x, z]; return [0, z]; },
      },
      update(dt, left) {
        const st = game.st, g = st.g, sim = game.sim, u = st.t / st.secs; scroll(dt, (3.7 + 1.7 * u) * (st.fin ? 1.08 : 1)); if (g.cz > g.zc + FRONT - 10) extend(g.cz - 2); g.sayT -= dt;
        // 會動的障礙、掃到人的判定
        let w = 0;
        for (const o of g.obs) {
          if (o.k === 'log') { o.z += o.v * dt; o.roll += (o.v + g.speed) * dt / 0.42; } else if (o.k === 'pend') o.hx = o.x + o.A * Math.sin(o.om * st.t + o.ph);
          if (o.z > g.zc + BACK + 4) continue; g.obs[w++] = o; if (o.z < g.zc + FRONT - 1.5) continue; // 還沒進畫面的不判定
          for (const p of st.ps) {
            if (p.out) continue; const R = sim.rad(p);
            if (o.k === 'gate') { if (!o.said) { o.said = 1; g.say = `第 ${o.no} 關　${o.name}`; g.sayT = 1.7; sim.ev('stage', { no: o.no }); } if (!o.done[p.i] && p.z < o.z) { o.done[p.i] = 1; const first = !o.n++, v = (1 + Math.floor((p.lv + 1) / 2) + (first && n > 1 ? 1 : 0)) * (st.fin ? 2 : 1); g.gates[p.i]++; if (st.live) { sim.give(p, v, 'gate'); sim.ev('gate', { p: p.i, x: p.x, z: p.z, v, first, no: o.no }); } } continue; }
            if (o.k === 'spring') { if (!p.air && p.stun <= 0 && Math.abs(p.x - o.x) < 0.85 + R * 0.4 && Math.abs(p.z - o.z) < 0.85 + R * 0.4) { p.vy = 13.2; p.air = true; o.fire = 1; sim.ev('boing', { p: p.i, x: o.x, z: o.z }); } continue; }
            if (o.k === 'wall') { const ox = Math.abs(p.x - o.x) - (o.w / 2 + R * 0.85), oz = Math.abs(p.z - o.z) - (0.4 + R * 0.85); if (ox < 0 && oz < 0 && p.y < 1.6) { if (oz > ox) { p.z = o.z + Math.sign(p.z - o.z || 1) * (0.4 + R * 0.85); if (p.z > o.z && p.vz < 0) p.vz = 0; } else { p.x = o.x + Math.sign(p.x - o.x || 1) * (o.w / 2 + R * 0.85); p.vx = 0; } } continue; }
            if (p.stun > 0 || p.inv > 0) continue;
            if (o.k === 'hurdle' || o.k === 'log') { const h = o.k === 'log' ? 0.8 : 0.5; if (p.y < h && Math.abs(p.x - o.x) < o.w / 2 + R * 0.55 && Math.abs(p.z - o.z) < (o.k === 'log' ? 0.42 : 0.2) + R * 0.7) bump(p, o.k, 0, 1, o.k === 'log' ? 8 : 6); }
            else if (o.k === 'pend') { if (p.y < 1.5 && hyp(p.x - o.hx, p.z - o.z) < 0.85 + R * 0.7) bump(p, 'pend', Math.cos(o.om * st.t + o.ph) * o.A > 0 ? 1 : -1, 0.5, 9.5); }
          }
          if (o.fire > 0) o.fire = Math.max(0, o.fire - dt * 3);
        }
        g.obs.length = w;
        // 點心、缺口
        w = 0; for (const f of g.food) { if (f.z > g.zc + BACK + 3) continue; let eaten = false; for (const p of st.ps) { if (p.out || p.stun > 0) continue; if (hyp(p.x - f.x, p.z - f.z) < 0.5 + sim.rad(p) && p.y < 1.4) { eaten = true; g.ate[p.i]++; if (p.lv < LV) { p.lv++; p.size = 1 + p.lv * 0.09; g.lv[p.i] = p.lv; sim.ev('munch', { p: p.i, x: f.x, z: f.z, lv: p.lv }); } else if (st.live) { sim.give(p, 1, 'food'); sim.ev('munch', { p: p.i, x: f.x, z: f.z, lv: LV, full: 1 }); } break; } } if (!eaten) g.food[w++] = f; } g.food.length = w;
        while (g.bands.length > 1 && g.bands[0].z1 > g.zc + BACK + 6) g.bands.shift();
        for (const p of st.ps) if (!p.out && !p.air && p.y <= 0 && !solidAt(p.x, p.z, 0.12)) { shrink(p, 1); sim.fall(p); }
      },
      bot(p, dt, pre) { drive(p, dt, pre); },
      hud() { const st = game.st, g = st.g; return { say: st.fin && g.sayT <= 0 ? '最後衝刺！過關獎金加倍' : g.sayT > 0 ? g.say : '', tone: st.fin ? 'gold' : g.sayT > 0 ? 'stage' : '', extra: st.ps.map(p => (p.lv > 0 ? `體型 ${p.lv}` : '')) }; },
      pad(p) { return { a: '跳', note: p.lv >= LV ? '吃飽了！體型 5' : `體型 ${p.lv}／${LV}` }; },
      score() { const g = game.st.g; return { gates: g.gates.slice(), ate: g.ate.slice() }; },
      // 畫面用的狀態：模擬座標減掉 zc 就是畫面座標
      vst() { return view(); }, vev(e) { const zc = game.st.g.zc; if (e.z == null) return e; const o = { ...e, z: e.z - zc }; if (e.z1 != null) o.z1 = e.z1 - zc; return o; },
    });
    const st = game.st, sim = game.sim;
    function scroll(dt, target) { const g = st.g; g.speed += (target - g.speed) * Math.min(1, dt * 1.5); g.zc -= g.speed * dt; st.zf = g.zc + FRONT; st.zb = g.zc + BACK; }
    function bandAt(z) { const B = st.g.bands; for (let i = B.length - 1; i >= 0; i--) if (z <= B[i].z0 && z > B[i].z1) return B[i]; return null; }
    function solidAt(x, z, m = 0) { const b = bandAt(z); return !b || b.solid.some(([a, c]) => x > a - m && x < c + m); }
    function shrink(p, k) { if (p.lv > 0) { p.lv = Math.max(0, p.lv - k); p.size = 1 + p.lv * 0.09; st.g.lv[p.i] = p.lv; sim.ev('shrink', { p: p.i, x: p.x, z: p.z, lv: p.lv }); } }
    function bump(p, how, dx, dz, kb) { if (sim.hit(p, null, how, { dx, dz, kb, up: 5.2, drop: 2, stun: 0.75 })) { shrink(p, 1); sim.ev('thud', { p: p.i, x: p.x, z: p.z }); } }
    // ───────── 關卡產生 ─────────
    const add = o => { const x = { id: st.n++, ...o }; st.g.obs.push(x); return x; }, food = (x, z) => st.g.food.push({ id: st.n++, x, z, kind: pick(['donut', 'drum', 'apple']) }), coin = (x, z, y = 0) => sim.coin(x, z, { y, fl: y > 0, life: 99 });
    const band = (z0, z1, solid, tint) => { const B = st.g.bands, last = B[B.length - 1]; if (last && last.solid.length === 1 && solid.length === 1 && last.solid[0][0] === solid[0][0] && last.solid[0][1] === solid[0][1] && last.tint === tint && last.z0 - z1 <= 6.5) last.z1 = z1; else B.push({ id: st.n++, z0, z1, solid, tint }); };
    const FULL = [[-HW, HW]], line = (x, z, k, dz = 1.1) => { for (let i = 0; i < k; i++) coin(x, z - i * dz); };
    function extend(until) { const g = st.g; while (g.cz > until) stage(); }
    function stage() {
      const g = st.g, no = ++g.stage, tint = (no - 1) % TINT.length, hard = Math.min(1, (no - 1) / 6), jump = Math.max(1.7, Math.min(2.6, g.speed * 0.5)); let z = g.cz; const flat = d => { band(z, z - d, FULL, tint); z -= d; };
      if (!g.kinds.length) g.kinds = no === 1 ? ['hurdles', 'logs', 'gaps', 'pends', 'walls', 'springs'] : ['hurdles', 'logs', 'gaps', 'pends', 'walls', 'springs', 'mix'].sort(() => r() - 0.5); const kind = g.kinds.shift();
      flat(2.5); add({ k: 'gate', x: 0, z: z + 1.2, no, name: NAMES[kind], done: env.ps.map(() => 0), n: 0, tint }); flat(3.5);
      const rows = 3 + (hard > 0.5 ? 1 : 0), gapz = 6.2 - hard * 0.8;
      const hurdleRow = () => { const t = Math.floor(r() * 4), full = hard > 0.3 && r() < 0.3; if (full) { add({ k: 'hurdle', x: 0, z, w: HW * 2 - 0.6 }); for (let i = -2; i <= 2; i++) coin(i * 1.8, z, 1.7); } else if (t === 0) { add({ k: 'hurdle', x: -2.9, z, w: 4 }); add({ k: 'hurdle', x: 2.9, z, w: 4 }); food(0, z); } else if (t === 1) { add({ k: 'hurdle', x: 0, z, w: 5.4 }); coin(-0.9, z, 1.7); coin(0.9, z, 1.7); line(-4.1, z + 1, 3); line(4.1, z + 1, 3); } else if (t === 2) { add({ k: 'hurdle', x: -2.2, z, w: 5.6 }); food(3.6, z); coin(-2.2, z, 1.7); } else { add({ k: 'hurdle', x: 2.2, z, w: 5.6 }); food(-3.6, z); coin(2.2, z, 1.7); } };
      const logRow = () => { const wide = r() < 0.35 + hard * 0.3, w = wide ? HW * 2 - 0.8 : 5.2 + r() * 1.6, x = wide ? 0 : (r() < 0.5 ? -1 : 1) * (HW - w / 2 - 0.2); add({ k: 'log', x, z: z - 3, w, v: 2.2 + r() * 1.6 + hard, roll: 0 }); line((wide ? (r() - 0.5) * 6 : -Math.sign(x) * 3.4), z, 3); if (r() < 0.6) food((r() - 0.5) * 8, z - 1.5); };
      const gapRow = () => { const d = jump, t = Math.floor(r() * 3); band(z, z - 1.2, FULL, tint); z -= 1.2; if (t === 0 && n > 4) { band(z, z - d, [[-3.5, -1.5], [1.5, 3.5]], tint); coin(-2.5, z - d / 2); coin(2.5, z - d / 2); coin(0, z - d / 2, 1.6); } /* 人多：窄橋給兩條，才不會全部擠在一起 */ else if (t === 0) { band(z, z - d, [[-0.9, 0.9]], tint); coin(0, z - d / 2); coin(-2.8, z - d / 2, 1.6); coin(2.8, z - d / 2, 1.6); } else if (t === 1) { band(z, z - d, [[-HW, -2.6], [2.6, HW]], tint); coin(0, z - d / 2, 1.6); line(-3.9, z, 2); line(3.9, z, 2); } else { const s = r() < 0.5 ? -1 : 1; band(z, z - d, s < 0 ? [[-HW, -0.6]] : [[0.6, HW]], tint); coin(-s * 2.9, z - d / 2, 1.6); food(s * 2.9, z - d - 1.2); } z -= d; band(z, z - 1.4, FULL, tint); z -= 1.4; if (r() < 0.5) food((r() - 0.5) * 7, z + 0.6); };
      const pendRow = i => { const A = 3.2 + hard * 0.5; add({ k: 'pend', x: 0, z, A, om: 1.7 + hard * 0.7 + r() * 0.3, ph: i * 2.1 + r(), hx: 0 }); food(0, z - 0.2); line(-4.3, z + 1.2, 3); line(4.3, z + 1.2, 3); };
      const wallRow = i => { const t = (i + (no % 2)) % 3; if (t === 0) { add({ k: 'wall', x: -1.9, z, w: 6.6 }); line(3.6, z + 1.5, 3); } else if (t === 1) { add({ k: 'wall', x: 1.9, z, w: 6.6 }); line(-3.6, z + 1.5, 3); } else { add({ k: 'wall', x: 0, z, w: 5 }); food(-3.9, z); food(3.9, z); } };
      const springRow = () => { const d = 4.6 + hard; band(z, z - 2.4, FULL, tint); for (const x of [-3.2, 0, 3.2]) add({ k: 'spring', x, z: z - 1.5, fire: 0 }); z -= 2.4; band(z, z - d, [[-HW, -4.1], [4.1, HW]], tint); for (const x of [-3.2, 0, 3.2]) for (let i = 0; i < 3; i++) coin(x, z - 0.4 - i * (d - 0.8) / 2, 2.6 + (i === 1 ? 0.9 : 0)); z -= d; band(z, z - 2, FULL, tint); food(-1.6, z - 1); food(1.6, z - 1); z -= 2; };
      for (let i = 0; i < rows; i++) {
        const k = kind === 'mix' ? pick(['hurdles', 'logs', 'gaps', 'pends', 'walls']) : kind, z0 = z;
        if (k === 'hurdles') { hurdleRow(); flat(gapz); } else if (k === 'logs') { logRow(); flat(gapz + 0.6); } else if (k === 'gaps') { gapRow(); flat(gapz - 2.4); } else if (k === 'pends') { pendRow(i); flat(gapz); } else if (k === 'walls') { wallRow(i); flat(gapz + 0.4); } else if (k === 'springs') { if (i === 1) springRow(); else { hurdleRow(); flat(gapz - 1); } }
        if (z === z0) flat(gapz);
      }
      { const x = (r() - 0.5) * 5; sim.box(x, z + 2.2, no % 2 ? 'toy' : 'buff'); if (n > 3) sim.box(x + (x > 0 ? -4 : 4), z + 2.2, no % 2 ? 'buff' : 'toy'); }
      flat(2); g.cz = z;
    }
    // ───────── 電腦毛孩：看前面哪一條路安全、有東西吃，算好時間跳 ─────────
    function drive(p, dt, pre) {
      const I = p.in, g = st.g, b = (p.bot ||= { t: r() * 0.2, skill: 0.5 + r() * 0.45, home: -1 - r() * 5.5, lane: p.x, bT: 1 + r() * 2 }); I.x = I.y = 0; if (p.out || p.stun > 0 || pre) return; b.t -= dt; b.hT = (b.hT ?? 3 + r() * 4) - dt; if (b.hT <= 0) { b.hT = 4 + r() * 5; b.home = -1 - r() * 5.5; } /* 每隔幾秒換一個想待的前後位置 */ const v = g.speed, R = sim.rad(p);
      if (b.t <= 0) {
        b.t = 0.09 + r() * 0.1 + (1 - b.skill) * 0.14; let best = p.x, bs = 1e9;
        for (let k = 0; k < 9; k++) {
          const x = -4.4 + k * 1.1; let c = Math.abs(x - p.x) * 0.4 + Math.abs(x - b.lane) * 0.15 + r() * 0.35 * (1.2 - b.skill);
          for (const o of g.obs) { const dz = p.z - o.z; if (dz < -1 || dz > 9 || o.k === 'gate') continue; const wt = 1 / (1 + Math.max(0, dz) * 0.3), half = (o.w || 0) / 2; if (o.k === 'wall') { if (Math.abs(x - o.x) < half + 0.8) c += 14 * wt; } else if (o.k === 'hurdle') { if (Math.abs(x - o.x) < half + 0.6) c += (1 + (1 - b.skill) * 2.5) * wt; } else if (o.k === 'log') { if (Math.abs(x - o.x) < half + 0.6) c += (1.4 + (1 - b.skill) * 2.5) * wt; } else if (o.k === 'pend') { if (dz < 6) { const ta = Math.max(0, dz - 0.5) / (v + 0.5), hx = o.x + o.A * Math.sin(o.om * (st.t + ta) + o.ph); if (Math.abs(x - hx) < 2.1) c += 9 * wt; } } else if (o.k === 'spring') { if (Math.abs(x - o.x) < 0.7) c -= 3 * wt; } }
          for (const B of g.bands) { if (B.solid.length === 1 && B.solid[0][0] <= -HW && B.solid[0][1] >= HW) continue; const dz = p.z - B.z0; if (dz < -1.5 || dz > 8) continue; if (!B.solid.some(([a, e]) => x > a + 0.35 && x < e - 0.35)) { const wt = 1 / (1 + Math.max(0, dz) * 0.3), d = B.z0 - B.z1; c += (d <= v * 0.62 ? 2.2 + (1 - b.skill) * 3 : 12) * wt; } }
          for (const f of g.food) { const dz = p.z - f.z; if (dz > -0.5 && dz < 7 && Math.abs(x - f.x) < 0.75) c -= (p.lv < LV ? 2.2 : 0.6) / (1 + dz * 0.25); }
          for (const co of st.coins) { const dz = p.z - co.z; if (dz > -0.5 && dz < 6 && Math.abs(x - co.x) < 0.7) c -= 0.4 / (1 + dz * 0.3); }
          for (const bx of st.boxes) { const dz = p.z - bx.z; if (dz > -0.5 && dz < 7 && Math.abs(x - bx.x) < 0.8 && (bx.kind === 'buff' || !p.item)) c -= 2 / (1 + dz * 0.25); }
          for (const q of st.ps) if (q !== p && !q.out && Math.abs(q.z - p.z) < 1.2 && Math.abs(q.x - x) < 0.9) c += 0.5;
          if (c < bs) { bs = c; best = x; }
        }
        b.lane = best;
      }
      I.x = clamp((b.lane - p.x) * 1.7, -1, 1); I.y = clamp((b.home - (p.z - g.zc)) * 0.6, -1, 1);
      if (!p.air) { // 該跳了嗎：腳下這一條前面有跨欄、滾木、缺口
        const close = -p.vz; let jump = false;
        for (const o of g.obs) { if (o.k !== 'hurdle' && o.k !== 'log') continue; if (Math.abs(p.x - o.x) > o.w / 2 + R * 0.6) continue; const dz = p.z - o.z - (o.k === 'log' ? 0.42 : 0.2) - R * 0.7, c = close + (o.v || 0); if (dz > -0.2 && dz < c * (0.2 + (b.j ?? 0))) jump = true; }
        const d0 = 0.15 + Math.max(0, close) * 0.06; if (!solidAt(p.x, p.z - d0 - 0.25, -0.1) && solidAt(p.x, p.z, 0.1)) jump = true;
        if (jump && r() < 0.8 + b.skill * 0.2) { I.pa = 1; b.j = (r() - 0.3) * 0.12 * (1.3 - b.skill); I.y = -1; }
      } else if (!solidAt(p.x, p.z - 0.6, 0)) I.y = -1; // 在缺口上空：往前推，跳遠一點
      sim.botItem(p, b);
    }
    // ───────── 畫面用的狀態 ─────────
    const VP = st.ps.map(p => Object.create(p)), vm = new WeakMap(), V = Object.create(st); V.ps = VP; const shift = (list, out) => { const zc = st.g.zc; out.length = 0; for (const c of list) { let o = vm.get(c); if (!o) { o = Object.create(c); vm.set(c, o); } o.z = c.z - zc; if (c.z0 != null) { o.z0 = c.z0 - zc; if (c.tz != null) o.tz = c.tz - zc; else o.z1 = c.z1 - zc; } if (c.oz != null) o.oz = c.oz - zc; out.push(o); } return out; };
    const vc = [], vb = [], vt = [], vo = [], vf = [], vbd = []; let vg = null;
    function view() { const zc = st.g.zc; st.ps.forEach((p, i) => { VP[i].z = p.z - zc; }); V.coins = shift(st.coins, vc); V.boxes = shift(st.boxes, vb); V.things = shift(st.things, vt); vg = vg || Object.create(st.g); vg.obs = shift(st.g.obs, vo); vg.food = shift(st.g.food, vf); vg.bands = shift(st.g.bands, vbd); V.g = vg; return V; }
    return game;
  },
  // 畫面：機台、皮帶、障礙、拱門、點心
  view(V, game) {
    const C = V.CO; if (!C?.Frame) return null; const T = V.T, frame = new C.Frame({ hw: HW, z0: -15, z1: 7.5 }); V.root.add(frame.g);
    const pools = { band: new Map(), obs: new Map(), food: new Map(), line: new Map() }, grow = new Map();
    const sync = (map, list, key, mk, upd) => { for (const o of map.values()) o.live = false; for (const it of list) { const id = key(it); let o = map.get(id); if (!o) { o = mk(it); if (!o) continue; V.root.add(o.g); map.set(id, o); } o.live = true; upd(o, it); } for (const [id, o] of map) if (!o.live) { V.root.remove(o.g); o.dispose?.(); map.delete(id); } };
    const fadeZ = z => Math.min(1, Math.max(0, (z + 14.6) * 1.2)) * Math.min(1, Math.max(0, (8.2 - z) * 1.5)); // 從機房出來才出現；到鏡頭前收掉
    return {
      update(st, dt, ph, evs) {
        const g = st.g, t = V.time(); frame.update(dt, t, { speed: g.speed, fin: st.fin });
        // 皮帶：每一段實心的地方一塊
        const slabs = [], B = g.bands, cover = (nb, a, c) => !!nb && nb.solid.some(([x0, x1]) => x0 <= a + 0.01 && x1 >= c - 0.01); for (let j = 0; j < B.length; j++) { const b = B[j]; if (b.z1 > 8.6 || b.z0 < -21.5) continue; const d = +(b.z0 - b.z1).toFixed(2); b.solid.forEach(([a, c], i) => slabs.push({ id: b.id + ':' + i + ':' + d, x: (a + c) / 2, w: +(c - a).toFixed(2), d, z: (b.z0 + b.z1) / 2, tint: b.tint, near: cover(B[j - 1], a, c) ? 0 : 1, far: cover(B[j + 1], a, c) || !B[j + 1] ? 0 : 1 })); }
        sync(pools.band, slabs, s => s.id, s => { const o = new C.Slab(s.w, s.d, s.w < 2.4 ? 'plank' : 'belt'); o.tint?.(TINT[s.tint % TINT.length]); o.edge?.(s.near, s.far); return o; }, (o, s) => { o.g.position.set(s.x, 0, s.z); o.update(dt, t, { k: 1 }); }); // 皮帶照實際大小建、不裁切：超出遠端的在機房裡、超出近端的在畫面外
        sync(pools.obs, g.obs, o => o.id, o => { const m = o.k === 'gate' ? new C.Gate({ hw: HW }) : o.k === 'hurdle' ? new C.Hurdle(o.w) : o.k === 'log' ? new C.Log(o.w) : o.k === 'pend' ? new C.Pendulum({ hw: HW }) : o.k === 'wall' ? new C.Wall(o.w) : o.k === 'spring' ? new C.Spring() : null; if (m && o.k === 'gate') { m.set?.(o.no); m.tint?.(TINT[o.tint % TINT.length]); m.pass = 0; } return m; },
          (m, o) => { const k = fadeZ(o.z); m.g.position.set(o.k === 'pend' || o.k === 'gate' ? 0 : o.x, o.k === 'log' ? 0.42 : 0, o.z); if (o.k === 'gate') { m.pass = Math.max(0, (m.pass || 0) - dt * 2); m.update(dt, t, { k: Math.min(k, Math.min(1, Math.max(0, (-4.6 - o.z) / 1.4))), pass: m.pass, board: Math.min(1, Math.max(0, (-7.4 - o.z) / 1.6)) }); /* 拱門只在遠端亮相：進到毛孩跑的範圍就整個收掉（留一條關卡線），才不會擋住後面的人 */ } else if (o.k === 'log') m.update(dt, t, { k, roll: o.roll }); else if (o.k === 'pend') m.update(dt, t, { k, x: o.hx }); else if (o.k === 'spring') m.update(dt, t, { k, fire: o.fire }); else m.update(dt, t, { k }); });
        if (C.Line) sync(pools.line, g.obs.filter(o => o.k === 'gate'), o => o.id, o => { const m = new C.Line({ hw: HW }); m.tint?.(TINT[o.tint % TINT.length]); m.pass = 0; return m; }, (m, o) => { const gt = pools.obs.get(o.id); m.pass = Math.max(gt?.pass || 0, (m.pass || 0) - dt * 2); m.g.position.set(0, 0, o.z); m.update(dt, t, { k: fadeZ(o.z), pass: m.pass }); }); /* 關卡線：過了這條就領獎金 */
        sync(pools.food, g.food, f => f.id, f => new C.Food(f.kind), (m, f) => { m.g.position.set(f.x, 0.75, f.z); m.update(dt, t, { k: fadeZ(f.z) }); });
        // 體型：吃到點心就長大
        st.ps.forEach((p, i) => { const a = V.actor(i); if (!a) return; const cur = grow.get(i) ?? 1, k = V.U.damp(cur, 1 + p.lv * 0.09, 8, dt); grow.set(i, k); a.grow = k; });
        for (const e of evs || []) {
          if (e.k === 'gate') { for (const [id, m] of pools.obs) if (m.set) m.pass = 1; V.pop(e.x, 2.4, e.z, '+' + e.v, e.first ? 'big' : ''); }
          else if (e.k === 'munch') { V.sparks.buff?.(e.x, 0.7, e.z, '#ff9cc4'); if (!e.full) V.pop(e.x, 2.2, e.z, '長大！', 'zh'); }
          else if (e.k === 'shrink') V.sparks.poof(e.x, 0.8, e.z, '#ffffff'); else if (e.k === 'boing') V.fx.dust(e.x, 0.1, e.z, 8, { v: 2.4 }); else if (e.k === 'thud') V.stage.dir.shake(0.22);
        }
      },
      dispose() { V.root.remove(frame.g); frame.dispose?.(); for (const m of Object.values(pools)) for (const o of m.values()) { V.root.remove(o.g); o.dispose?.(); } for (let i = 0; i < 8; i++) { const a = V.actor(i); if (a) a.grow = 1; } },
    };
  },
};
