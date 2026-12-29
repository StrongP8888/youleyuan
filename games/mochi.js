// 麻糬碰碰（もちもち合体）：大木臼裡一直掉麻糬，兩顆一樣的碰在一起就「啵」地合體成大一號。
// 誰最後碰過那顆麻糬，合體的金幣就給誰——別人辛苦推了半天，最後一下被你撞進去就是你的。最大的是鏡餅：發光之後炸開噴金幣。
// 麻糬的物理由這個檔自己管（圓對圓）。原則：毛孩只給麻糬「速度」，不直接搬動它；位置重疊一律慢慢推開，所以不會抖、不會瞬間移動。
import { makeGame, K } from '../core/game.js';

const hyp = Math.hypot, TAU = Math.PI * 2, clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const RAD = [0, 0.34, 0.45, 0.57, 0.71, 0.87, 1.04, 1.25], TOP = 7;   // 七級的半徑
const COIN = [0, 0, 1, 1, 2, 3, 4, 7];                                   // 合成第幾級得幾枚
const PUSH = [0, 1, 0.97, 0.9, 0.8, 0.66, 0.5, 0.12];                  // 走路推得動多少（毛孩速度的幾成）
const KICK = [0, 14, 13, 11.5, 9.6, 7.6, 5.6, 0.8];                    // 衝刺踢出去的速度
const DRAG = [0, 1.55, 1.6, 1.75, 1.95, 2.2, 2.5, 5];                  // 滑行的阻力：大的很快停下來
const NONE = {}, OWN = 5, FALL = 9, VMAX = 16;                                     // 碰過之後幾秒內算你的、從多高掉下來、最快多快
const ROOM = n => (n <= 4 ? 5.6 : n <= 6 ? 6.2 : 6.8), CAP = n => 14 + 3 * n, mass = m => m.rad * m.rad * (m.lv === TOP ? 5 : 1);

export default {
  id: 'mochi', name: '麻糬碰碰', jp: 'もちもち合体', tag: '一樣的撞在一起會變大', a: 'dash', secs: 65, time: 'afternoon', scene: 'matsuri', music: 'matsuri', noB: true, sayAt: 'left',
  how: '兩顆一樣的撞在一起就變大，最後碰到的人得分',
  keys: ['踢', '衝刺，把麻糬踢飛'], stick: '推著麻糬走', legend: [['mochi', '一樣的兩顆會合體'], ['coin', '越大顆金幣越多'], ['kagami', '最大的鏡餅會噴金幣']],
  awards: [{ k: 'merge', t: '麻糬師傅', w: v => `合體 ${v} 次`, min: 15 }, { k: 'kagami', t: '鏡餅職人', w: v => `做出 ${v} 個鏡餅`, min: 1 }, { k: 'snatch', t: '半路殺出獎', w: v => `搶走別人的麻糬 ${v} 次`, min: 5 }],
  hits: { mochi: ['被麻糬打到', 'mochihit'] },
  ev: {
    merge(e, H) { H.play('merge', { p: 1.5 - e.lv * 0.13 + Math.min(3, e.ch - 1) * 0.12 }); if (e.n) H.play('coin', { p: 1.2, v: 0.6 }); if (e.p >= 0) H.fx(e.p, 'good', e.ch > 1 ? `${e.ch} 連鎖 +${e.n}` : `合體 +${e.n}`); if (e.from >= 0) H.fx(e.from, 'hit', '麻糬被搶走了'); if (e.lv >= 5) H.shake(0.08 + (e.lv - 4) * 0.05); },
    mkick(e, H) { H.play('mochihit', { p: 1.35 - e.lv * 0.09 }); H.fx(e.p, 'tap'); }, mbonk(e, H) { H.play('mochihit', { p: 1.1, v: 0.35 }); }, mland(e, H) { H.play('mochiland', { p: 1.25 - e.lv * 0.08, v: 0.5 }); },
    kagami(e, H) { H.play('kagami'); H.shake(0.3); H.flash(0.22, [1, 0.93, 0.7]); if (e.p >= 0) H.fx(e.p, 'good', '鏡餅完成！'); }, kpop(e, H) { H.play('kagamipop'); H.shake(0.45); H.flash(0.3, [1, 0.85, 0.35]); },
  },
  arena: n => { const r = ROOM(n), k = r + 1.95; return { shape: 'round', r, floor: 'none', edge: 'fence', clear: [-1, 1].flatMap(s => [[s * k * 0.8, -k * 0.6, 1], [s * (k * 0.8 + 1.7), -k * 0.6 - 0.4, 0.8]]) }; } /* 觀眾讓開兩組小木臼和木杵 */, lineup: { shape: 'rect', hw: 8, hd: 4.8, floor: 'stone', edge: 'fence' },
  cam: n => { const k = ROOM(n) / 6; return { p: [0, 13.6 * k, 17.5 * k], l: [0, 0, 0.1 * k], f: 33.6, focus: 22 * k, range: 17 * k, dof: 0.45 }; }, /* 比圓形場地的標準鏡頭高一點：大麻糬後面的毛孩才看得到 */
  RAD, room: ROOM,
  make(env) {
    const n = env.ps.length, mod = this, r = env.rng, R0 = ROOM(n), cap = CAP(n); let g, sim, st;
    const add = (lv, x, z, o = {}) => { const m = { id: st.n++, lv, x, z, y: 0, vx: 0, vz: 0, vy: 0, rad: RAD[lv], last: -1, lastT: -99, prev: -1, prevT: -99, t: 0, ch: 0, kc: 0, fall: 0, glow: 0, dead: 0, ...o }; g.m.push(m); return m; };
    const free = (m, d) => m.fall === 0 && !m.dead && m.y < (d ?? 0.7);
    const spot = lv => { // 找空的地方掉：離別的麻糬遠一點，跟同級的再遠一點（不要一掉下來就自己合體）
      let best = null, bs = -1e9; for (let i = 0; i < 9; i++) { const q = sim.randSpot(RAD[lv] + 0.5); let s = r() * 0.4; for (const m of g.m) { const d = hyp(m.x - q[0], m.z - q[1]) - m.rad - RAD[lv]; s = Math.min(s, m.lv === lv ? d - 0.9 : d - 0.1); } if (s > bs) { bs = s; best = q; } } return best; };
    const roll = () => { const v = r(); return st.fin ? (v < 0.35 ? 1 : v < 0.7 ? 2 : 3) : v < 0.6 ? 1 : v < 0.9 ? 2 : 3; };
    const drop = (lv = roll()) => { const q = spot(lv); return add(lv, q[0], q[1], { y: FALL, fall: 1 }); };
    const touch = (m, i) => { if (m.last !== i) { m.prev = m.last; m.prevT = m.lastT; m.last = i; } m.lastT = st.t; };
    const deal = () => { g.m.length = 0; const L = [1, 1, 1, 1, 2, 2, 2, 3, 3, 4]; for (let i = 0, k = 8 + n; i < k; i++) { const lv = L[i % L.length], q = spot(lv); add(lv, q[0], q[1]); } };

    function merge(a, b) {
      const lv = a.lv + 1, now = st.t, src = a.lastT >= b.lastT ? a : b, oth = src === a ? b : a, own = src.last >= 0 && now - src.lastT <= OWN ? src.last : -1, x = (a.x + b.x) / 2, z = (a.z + b.z) / 2, ch = 1 + Math.max(a.t < 1.1 ? a.ch : 0, b.t < 1.1 ? b.ch : 0); // ch：連鎖，剛合好的馬上又合
      a.dead = b.dead = 1; const m = add(lv, x, z, { vx: (a.vx + b.vx) * 0.25, vz: (a.vz + b.vz) * 0.25, vy: 2.6, rad: RAD[a.lv] * 1.05, ch, last: own, lastT: own >= 0 ? now : -99 }); m.t = 0;
      let v = 0, from = -1; if (own >= 0 && st.live) {
        v = COIN[lv] * (st.fin ? 2 : 1) + Math.min(2, ch - 1); st.ps[own].coins += v; st.ps[own].got += v; /* 不用 sim.give：「+N」跳在合體的地方就好，不要跳兩次 */ g.merge[own]++; if (lv === TOP) g.kagami[own]++;
        for (const [q, t] of [[src.prev, src.prevT], [oth.last, oth.lastT]]) if (q >= 0 && q !== own && now - t < 1.6) from = q; if (from >= 0) g.snatch[own]++; // 別人一秒多之前還在推：算搶走
      }
      sim.ev('merge', { p: own, lv, n: v, ch, from, x, z, x1: a.x, z1: a.z, x2: b.x, z2: b.z, id: m.id });
      if (lv === TOP) { m.glow = 1.2; m.vx = m.vz = 0; sim.ev('kagami', { p: own, x, z }); }
    }
    function burst(m) { // 鏡餅炸開：噴金幣，把旁邊的麻糬和毛孩震開
      m.dead = 1; if (st.live) sim.spill(m.x, m.z, st.fin ? 12 : 8, { v: 4.6, lock: 0.45, life: 9 }); sim.ev('kpop', { x: m.x, z: m.z });
      for (const o of g.m) { if (o === m || !free(o, 2)) continue; const dx = o.x - m.x, dz = o.z - m.z, d = hyp(dx, dz) || 1, f = clamp(1 - (d - m.rad) / 4.2, 0, 1); if (f > 0) { const v = (4 + 9 * f) * (1.15 - o.rad * 0.55); o.vx += (dx / d) * v; o.vz += (dz / d) * v; o.vy = 2 + 4 * f * (1.2 - o.rad * 0.6); } }
      for (const p of st.ps) { const dx = p.x - m.x, dz = p.z - m.z, d = hyp(dx, dz) || 1; if (!p.out && p.stun <= 0 && d < 3.4) { p.vx += (dx / d) * 9; p.vz += (dz / d) * 9; } }
    }
    function pets(dt) { // 毛孩推麻糬、踢麻糬。每一格從不同的人開始算，同時碰到時才公平
      for (let k = 0; k < n; k++) {
        const p = st.ps[(k + g.tick) % n], q = g.p[p.i]; if (p.out) continue; const ix = p.in.x, iz = p.in.y, im = Math.min(1, hyp(ix, iz)), pv = hyp(p.vx, p.vz), pr = sim.rad(p) * (1 - 0.35 * q.sq); let hit = false;
        for (const m of g.m) {
          if (!free(m, 0.9) || p.y > m.rad * 1.1) continue; const dx = m.x - p.x, dz = m.z - p.z, R = m.rad + pr, d = hyp(dx, dz); if (d >= R) continue; hit = true;
          const nx = d > 1e-4 ? dx / d : 1, nz = d > 1e-4 ? dz / d : 0, pn = p.vx * nx + p.vz * nz, mn = m.vx * nx + m.vz * nz, ok = p.stun <= 0;
          if (ok && p.dash > 0 && pn > 5 && m.kc <= 0) { // 踢飛：大致照跑的方向；前面差不多的方向有同一級的，就稍微幫忙瞄準
            let hx = (p.vx / pv) * 0.72 + nx * 0.28, hz = (p.vz / pv) * 0.72 + nz * 0.28, h = hyp(hx, hz) || 1; hx /= h; hz /= h; let bs = 0.93, tx = 0, tz = 0; for (const o of g.m) if (o !== m && o.lv === m.lv && free(o)) { const ex = o.x - m.x, ez = o.z - m.z, e = hyp(ex, ez), c = (ex * hx + ez * hz) / (e || 1); if (e < 6 && c > bs) { bs = c; tx = ex / e; tz = ez / e; } } if (tx || tz) { hx = hx * 0.35 + tx * 0.65; hz = hz * 0.35 + tz * 0.65; h = hyp(hx, hz) || 1; hx /= h; hz /= h; }
            m.vx = hx * KICK[m.lv]; m.vz = hz * KICK[m.lv]; if (m.lv < 6) m.vy = 2.6 - m.lv * 0.25; m.kc = 0.22; touch(m, p.i); g.kicks[p.i]++; const f = m.lv < 3 ? 0.45 : m.lv < 6 ? 0.2 : -0.25; p.vx *= f; p.vz *= f; p.dash = 0; sim.ev('mkick', { p: p.i, lv: m.lv, id: m.id, x: m.x - nx * m.rad, z: m.z - nz * m.rad, dx: hx, dz: hz });
          } else if (pn - mn < -8 && m.last !== p.i && m.last >= 0 && m.lv > 1 && ok && p.inv <= 0 && st.live && st.t - m.lastT < 2) { // 被別人踢過來的麻糬打到：絆一下
            if (sim.hit(p, st.ps[m.last], 'mochi', { drop: 1, dx: -nx, dz: -nz, kb: 4.5, up: 3, stun: 0.45 })) { m.vx -= mn * nx * 1.5; m.vz -= mn * nz * 1.5; }
          } else {
            const w = Math.max(PUSH[m.lv], m.lv < TOP ? 0.55 * q.sq : 0), al = pv > 0.3 ? (p.vx * nx + p.vz * nz) / pv : 0;
            if (ok && im > 0.15 && al > 0.45) { // 推著走：順著毛孩跑的方向，左右歪掉的慢慢帶回正中間（不然圓的東西很難推直）
              const ux = p.vx / pv, uz = p.vz / pv, side = dx * -uz + dz * ux, want = pv * w, fw = Math.max(want, m.vx * ux + m.vz * uz), c = clamp(-side * 5, -2.4, 2.4) * w * im, a = 1 - Math.exp(-16 * dt); m.vx += (ux * fw - uz * c - m.vx) * a; m.vz += (uz * fw + ux * c - m.vz) * a; const vn = m.vx * nx + m.vz * nz; if (vn < pn * w) { m.vx += (pn * w - vn) * nx; m.vz += (pn * w - vn) * nz; }
            } else if (pn > mn) { const j = pn * w - mn; if (j > 0) { m.vx += j * nx; m.vz += j * nz; } else if (mn < 0) { m.vx -= mn * nx * 1.15; m.vz -= mn * nz * 1.15; } }
            if (ok) touch(m, p.i);
          }
          const o = Math.min(R - d, 0.13); p.x -= nx * o; p.z -= nz * o; // 重疊：退的是毛孩，麻糬只吃速度
          const e = hyp(p.x, p.z), lim = R0 - K.R * 0.9; if (e > lim) { const s = Math.min(e - lim, 0.05); p.x *= lim / e; p.z *= lim / e; m.x += nx * s; m.z += nz * s; } // 後面就是牆：換麻糬慢慢讓開
        }
        // 想走卻走不動（被一堆大麻糬圍住）：身體慢慢擠扁、力氣變大，擠得過去
        const mv = hyp(p.x - q.x, p.z - q.z) / dt; q.x = p.x; q.z = p.z; q.sq = clamp(q.sq + (hit && im > 0.4 && p.stun <= 0 && mv < 1.6 ? dt * 1.8 : -dt * (hit ? 0.7 : 4)), 0, 1);
      }
    }
    function mochis(dt) {
      const M = g.m; for (const m of M) { m.t += dt; m.kc -= dt; const t = RAD[m.lv]; if (m.rad < t) m.rad = Math.min(t, m.rad + (t * dt) / 0.7); // 長大是漸漸的，旁邊的才不會被彈開
        if (m.y > 0 || m.vy) { m.vy -= (m.fall ? 17 : 22) * dt; m.y += m.vy * dt; if (m.y <= 0) { m.y = 0; if (m.fall) { m.fall = 0; sim.ev('mland', { x: m.x, z: m.z, lv: m.lv, id: m.id }); m.vy = 2.4; } else m.vy = m.vy < -2.4 ? -m.vy * 0.35 : 0; } }
        if (m.fall) continue; const f = Math.exp(-DRAG[m.lv] * dt); m.vx *= f; m.vz *= f; const s = hyp(m.vx, m.vz); if (s > VMAX) { m.vx *= VMAX / s; m.vz *= VMAX / s; } else if (s < 0.06) m.vx = m.vz = 0; m.x += m.vx * dt; m.z += m.vz * dt; }
      const L = M.filter(m => free(m, 1.2));
      for (let it = 0; it < 4; it++) for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
        const a = L[i], b = L[j]; if (a.dead || b.dead) continue; const dx = b.x - a.x, dz = b.z - a.z, d = hyp(dx, dz), R = a.rad + b.rad, same = a.lv === b.lv && a.lv < TOP, nx = d > 1e-4 ? dx / d : 1, nz = d > 1e-4 ? dz / d : 0;
        if (same && d < R + 0.03) { merge(a, b); continue; }
        if (same && !it && d < R + 0.42 && st.t - Math.max(a.lastT, b.lastT) < 2) { const k = 13 * dt; a.vx += nx * k; a.vz += nz * k; b.vx -= nx * k; b.vz -= nz * k; } // 快碰到了：互相黏過去
        if (d >= R) continue; const ma = mass(a), mb = mass(b), wa = mb / (ma + mb), o = Math.max(0, R - d - 0.004) * 0.6, cap2 = Math.min(o, 0.09); a.x -= nx * cap2 * wa; a.z -= nz * cap2 * wa; b.x += nx * cap2 * (1 - wa); b.z += nz * cap2 * (1 - wa);
        const rv = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz; if (rv < 0) { const e = rv < -2 ? 1.45 : 1; a.vx += nx * rv * wa * e; a.vz += nz * rv * wa * e; b.vx -= nx * rv * (1 - wa) * e; b.vz -= nz * rv * (1 - wa) * e;
          if (rv < -3) { const [s, t] = a.lastT > b.lastT ? [a, b] : [b, a]; if (s.last >= 0 && st.t - s.lastT < 1.5) touch(t, s.last); if (rv < -4) sim.ev('mbonk', { x: a.x + nx * a.rad, z: a.z + nz * a.rad, a: a.id, b: b.id }); } } // 撞球：被你踢的麻糬撞到的，也算你碰過
      }
      for (const m of M) { if (m.fall || m.dead) continue; const d = hyp(m.x, m.z), lim = R0 - m.rad; if (d > lim) { const nx = m.x / d, nz = m.z / d, vn = m.vx * nx + m.vz * nz; m.x = nx * lim; m.z = nz * lim; if (vn > 0) { const e = vn > 1.5 ? 1.72 : 1; m.vx -= vn * nx * e; m.vz -= vn * nz * e; if (vn > 4) sim.ev('mbonk', { x: nx * R0, z: nz * R0, a: m.id, b: -1, wall: 1 }); } } }
      for (const m of M) if (m.glow > 0) { m.glow -= dt; if (m.glow <= 0) burst(m); }
      let w = 0; for (const m of M) if (!m.dead) M[w++] = m; M.length = w;
    }

    // ───────── 電腦 ─────────
    // 挑一對同級的 [要推的, 目標]：值錢、近、中間沒擋住、後面站得下、別的電腦沒在搶的優先，再乘上亂數
    function pick(p, b) {
      let best = null, bs = 0; const M = g.m, taken = new Map(); for (const q of st.ps) if (q !== p && q.bot?.job) for (const id of [q.bot.job.a, q.bot.job.b]) taken.set(id, (taken.get(id) || 0) + 1);
      for (const a of M) { if (!free(a) || a.lv >= TOP) continue; for (const o of M) {
        if (o === a || o.lv !== a.lv || !free(o)) continue; const ex = o.x - a.x, ez = o.z - a.z, e = hyp(ex, ez) || 1, ux = ex / e, uz = ez / e, bx = a.x - ux * (a.rad + 0.6), bz = a.z - uz * (a.rad + 0.6), way = hyp(bx - p.x, bz - p.z), gap = e - a.rad * 2;
        let s = (COIN[a.lv + 1] + 0.7) / (0.9 + way * 0.32 + (gap * 0.3) / PUSH[a.lv]); if (hyp(bx, bz) > R0 - 0.35) s *= 0.25; for (const c of M) if (c !== a && c !== o && free(c)) { const t = clamp((c.x - a.x) * ux + (c.z - a.z) * uz, 0, e), k = hyp(a.x + ux * t - c.x, a.z + uz * t - c.z); if (k < c.rad + a.rad * 0.7) s *= 0.55; }
        for (const q of st.ps) if (q !== p && hyp(q.x - a.x, q.z - a.z) < 2) s *= 0.72; /* 人多的地方少去，才不會擠成一團 */
        s *= Math.pow(b.thief ? 0.85 : 0.35, (taken.get(a.id) || 0) + (taken.get(o.id) || 0)) * (0.55 + r() * 0.9); if (s > bs) { bs = s; best = { a: a.id, b: o.id }; }
      } }
      if (best) { best.t = 3.5 + r() * 2.5; best.err = (r() + r() - 1) * (1 - b.skill) * 1.1; best.stuck = 0; } return best;
    }
    const game = makeGame(env, mod, { shape: 'round', r: R0, edge: 'wall', a: 'dash', items: false, boxes: 0, hitDrop: 2, kb: 7 }, {
      init(s) { sim = s; st = s.st; const z = () => st.ps.map(() => 0); g = { m: [], p: st.ps.map(p => ({ x: p.x, z: p.z, sq: 0 })), merge: z(), kagami: z(), snatch: z(), kicks: z(), dt: 0.5, tick: 0 }; deal(); return g; },
      warm(dt) { g.tick++; pets(dt); mochis(dt); if (!st.live && st.t < 60 && g.m.length < 8) drop(); },
      start() { deal(); g.dt = 0.4; for (const k of ['merge', 'kagami', 'snatch', 'kicks']) g[k].fill(0); },
      update(dt) {
        g.tick++; pets(dt); mochis(dt);
        g.dt -= dt; if (g.dt <= 0) { g.dt = (1.6 / (0.5 + 0.25 * n)) * (0.75 + r() * 0.5) * (st.fin ? 0.62 : 1); if (g.m.length < cap) drop(); else g.dt = 0.3; }
      },
      on: {
        botTick(p, b, dt) { // 每一格重算走位：先繞到麻糬後面，對準了再往前推；夠近、夠準就踢
          const J = b.job; if (!J) return; const a = g.m.find(m => m.id === J.a), o = g.m.find(m => m.id === J.b); J.t -= dt; if (!a || !o || J.t <= 0 || a.lv !== o.lv || J.stuck > 0.9) { b.job = null; b.t = Math.min(b.t, 0.05 + (1 - b.skill) * 0.3); return; } if (b.lazy > 0) return;
          const e0 = hyp(o.x - a.x, o.z - a.z) || 1, an = Math.atan2(o.x - a.x, o.z - a.z) + J.err * Math.min(1, e0 / 3), ux = Math.sin(an), uz = Math.cos(an), R = a.rad + K.R, dx = p.x - a.x, dz = p.z - a.z, rel = dx * ux + dz * uz, side = dx * -uz + dz * ux, sg = side >= 0 ? 1 : -1, sx = -uz, sz = ux; let tx, tz;
          const push = rel < -R * 0.55 && Math.abs(side) < R * (0.34 + 0.25 * (1 - b.skill));
          if (push) { const k = clamp(-side * 2.6, -0.8, 0.8); tx = ux + sx * k; tz = uz + sz * k; if (p.dashCd <= 0 && st.live && Math.abs(side) < R * 0.3 && -rel < R + 0.9 && -rel > R - 0.1 && e0 - a.rad * 2 > 0.5 && r() < dt * (1.2 + b.agg * 5)) { p.in.pa = 1; } }
          else if (rel > -R * 0.8) { const w = R + 0.28, out = Math.abs(side) < w * 0.9; tx = a.x + sx * sg * w - ux * (out ? Math.min(0, rel) * -0.3 : R + 0.3) - p.x; tz = a.z + sz * sg * w - uz * (out ? Math.min(0, rel) * -0.3 : R + 0.3) - p.z; } // 在前面或旁邊：先往旁邊讓開再往後繞
          else { tx = a.x - ux * (R + 0.18) - p.x; tz = a.z - uz * (R + 0.18) - p.z; if (Math.abs(side) < R * 0.6) { tx = sx * -sg + ux * -0.15; tz = sz * -sg + uz * -0.15; } }
          const l = hyp(tx, tz) || 1, gx = tx / l, gz = tz / l; p.in.x = gx; p.in.y = gz; J.stuck = p.spd < 0.15 ? J.stuck + dt : Math.max(0, J.stuck - dt * 2);
          if (!push) for (const c of g.m) if (c !== a && free(c)) { const ex = c.x - p.x, ez = c.z - p.z, e = hyp(ex, ez), q = c.rad + K.R + 0.35; if (e < q && ex * gx + ez * gz > 0) { const s = ex * -gz + ez * gx > 0 ? -1 : 1, f = (1 - (e - c.rad - K.R) / 0.35) * 0.9; p.in.x += -gz * s * f; p.in.y += gx * s * f; } } // 路上有別的麻糬：從旁邊繞
          const m = hyp(p.in.x, p.in.y); if (m > 1) { p.in.x /= m; p.in.y /= m; }
        },
        botHit: (p, q) => q.bot?.job && p.bot?.thief && q.coins > 1,
      },
      goal(p, b) {
        if (b.thief == null) b.thief = r() < 0.3; let c = null, bd = 2.2; for (const q of st.coins) { const d = hyp(q.x - p.x, q.z - p.z); if (d < bd && q.y < 1.5 && q.lock <= 0) { bd = d; c = q; } } if (c && (!b.job || bd < 1.6)) { b.job = null; return { x: c.x, z: c.z }; } // 腳邊有金幣先撿
        if (!b.job) b.job = pick(p, b); const a = b.job && g.m.find(m => m.id === b.job.a); return a ? { x: a.x, z: a.z } : null;
      },
      hud() { const k = g.m.some(m => m.glow > 0), extra = g.merge.map(v => `合體 ${v} 次`); return k ? { say: '鏡餅完成！要噴金幣了', pic: 'kagami', tone: 'gold', extra } : st.fin ? { say: '黃金時間！合體金幣加倍', tone: 'gold', extra } : { say: st.t < 5 ? '把兩顆一樣的撞在一起！' : '', extra }; },
      pad(p) { const k = g.m.some(m => m.glow > 0), b = g.merge[p.i]; return { a: '踢', ai: 'kickmochi', pic: k ? 'kagami' : '', tone: k || st.fin ? 'gold' : '', note: k ? '鏡餅要噴金幣了！' : st.fin ? '合體金幣加倍！' : b ? `合體 ${b} 次` : '把兩顆一樣的撞在一起' }; },
      score() { return { merge: g.merge.slice(), kagami: g.kagami.slice(), snatch: g.snatch.slice() }; },
    });
    return game;
  },
  // 選單上的樣子：木臼裡擺七級麻糬，兩顆小的一直合體
  preview(V) {
    const MC = V.MC; if (!MC?.Usu) return null; const r = ROOM(4), usu = new MC.Usu(r), mo = new MC.Mochis(), de = new MC.Decals(), all = [usu, mo, de]; for (const o of all) V.root.add(o.g);
    const L = [[1, -3.9, 0.6], [2, -2.6, 2.2], [3, -1.0, 3.2], [4, 1.1, 3.0], [5, 3.0, 1.6], [6, 3.1, -1.4], [7, 0, -1.8]].map(([lv, x, z], i) => ({ id: i + 1, lv, x, z, y: 0, vx: 0, vz: 0, vy: 0, rad: RAD[lv], glow: 0, fall: 0 }));
    return { update(dt, t) { usu.update(dt, t, NONE); L.forEach((m, i) => { const u = (t * 0.5 + i * 0.29) % 1, w = m.lv === TOP ? 0 : u < 0.3 ? u / 0.3 : 0; m.vy = w > 0 ? 3.6 * (1 - 2 * w) : 0; m.y = 0.75 * 4 * w * (1 - w); }); mo.update(dt, t, L); de.begin(); de.end(dt); }, dispose() { for (const o of all) { V.root.remove(o.g); o.dispose(); } } };
  },
  // 畫面：木臼、麻糬、地上的圈（誰碰過）、從你推的那顆連到另一顆的虛線
  view(V, game) {
    const MC = V.MC; if (!MC?.Usu) return null; const U = V.U, usu = new MC.Usu(game.st.r), mo = new MC.Mochis(), de = new MC.Decals(), fx = new MC.Fx(), all = [usu, mo, de, fx], near = new Set(), own = new Map(); for (const o of all) V.root.add(o.g); V.lite(true); const link = game.st.ps.map(() => ({ id: -1, to: -1, k: 0 }));
    return {
      update(st, dt, ph, evs) {
        const g = st.g, t = V.time(), M = g.m, S = V.stage; usu.update(dt, t, { fin: st.fin && ph === 'play' }); de.begin(); near.clear();
        for (const e of evs || []) {
          if (e.k === 'merge') { const c = e.p >= 0 ? V.colorOf(e.p) : null, R = RAD[e.lv]; mo.merge(e); fx.merge(e.x, e.z, e.lv, c); de.wave(e.x, e.z, R * 2.3 + 0.7, c || '#fff3dc', 0.42 + e.lv * 0.05, c ? 1 : 0.6); if (c && e.n) V.pop(e.x, R * 1.3 + (e.z < -2.5 ? -0.3 : 0.7), e.z + (e.z < -2.5 ? 0.5 : 0), /* 最北邊的跳低一點，才不會鑽到計時器後面 */ (e.lv === TOP ? '鏡餅！' : e.from >= 0 ? '搶到！' : e.ch > 1 ? e.ch + ' 連鎖！' : '') + '+' + e.n, e.lv === TOP || e.from >= 0 || e.ch > 1 ? 'zh' : 'big'); }
          else if (e.k === 'mkick') { mo.bump(e.id, -4); V.fx.dust(e.x, 0.2, e.z, 7, { v: 1.8, vx: e.dx * 2, vz: e.dz * 2, c: '#fff6e8' }); fx.burst(e.x, e.z, 0.2, ['#fffaf0', MC.TINT[e.lv]], 5, 2.4, { s: 0.055, y: 0.35 }); de.wave(e.x, e.z, 0.8, '#fff3dc', 0.26); }
          else if (e.k === 'mland') { V.fx.dust(e.x, 0.06, e.z, 5 + e.lv * 2, { v: 1.7, c: '#fff6e8' }); de.wave(e.x, e.z, RAD[e.lv] * 2.4, '#fff3dc', 0.32, 0.7); }
          else if (e.k === 'mbonk') { mo.bump(e.a, -2.5); if (e.b >= 0) mo.bump(e.b, -2.5); if (e.wall) V.fx.dust(e.x * 0.97, 0.3, e.z * 0.97, 4, { v: 1.2, c: '#fff6e8' }); }
          else if (e.k === 'kagami') { de.wave(e.x, e.z, 5, '#ffd23f', 0.8); fx.stars(e.x, 1.4, e.z, ['#ffd23f', '#fff3dc'], 14, 4.5, 0.17); V.park.cheer = 1; }
          else if (e.k === 'kpop') { fx.boom(e.x, e.z); de.wave(e.x, e.z, 5.6, '#ffc61a', 0.7); de.wave(e.x, e.z, 3.2, '#fff8ea', 0.4); V.fx.confetti(e.x, 1.4, e.z, 46, 1.2, { up: 7, c: ['#ffc61a', '#e8304a', '#fffaf0', '#ff9fc0'] }); V.fx.dust(e.x, 0.3, e.z, 18, { v: 4.5, s: 0.24, c: '#fff6e8' }); }
        }
        // 每隻毛孩正在推的那顆：找最近的另一半，用玩家色的虛線連過去
        if (ph === 'play') st.ps.forEach((p, i) => {
          const L = link[i]; let a = null, at = 0.9; for (const m of M) if (m.last === i && m.lv < TOP && !m.fall && st.t - m.lastT < at) { at = st.t - m.lastT; a = m; } let b = null, bd = 1e9; if (a) for (const m of M) if (m !== a && m.lv === a.lv && !m.fall) { const d = hyp(m.x - a.x, m.z - a.z) - (m.id === L.to ? 0.8 : 0); if (d < bd) { bd = d; b = m; } }
          if (!a || !b) { L.k = Math.max(0, L.k - dt * 6); if (!L.k) L.to = -1; return; } L.id = a.id; L.to = b.id; L.k = Math.min(1, L.k + dt * 7); const dx = b.x - a.x, dz = b.z - a.z, d = hyp(dx, dz) || 1, ux = dx / d, uz = dz / d, c = V.colorOf(i), s0 = a.rad * 1.36 + 0.16, s1 = d - b.rad * 1.3 - 0.22, f = (t * 1.5) % 0.52; if (d < a.rad * 2 + 0.9) { near.add(a.id); near.add(b.id); }
          for (let s = s0 + f; s < s1; s += 0.52) de.add(2, a.x + ux * s, a.z + uz * s, 0.135, c, L.k * U.sat((s - s0) * 5 + 0.2) * U.sat((s1 - s) * 5)); de.add(3, b.x, b.z, b.rad * (1.42 + 0.07 * Math.sin(t * 9)) + 0.1, c, L.k * 0.95);
        });
        for (const m of M) { // 誰碰過：腳下玩家色的圈，五秒內慢慢淡掉
          if (m.fall) { const u = U.sat(1 - m.y / FALL); de.add(0, m.x, m.z, m.rad * (0.55 + 0.6 * u), '#000000', 0.35 + 0.65 * u); de.add(4, m.x, m.z, m.rad * (2.1 - 1.0 * u), '#fff3dc', 0.55 * u, 0.7); continue; }
          let o = own.get(m.id); if (!o) own.set(m.id, (o = { k: 0, c: '#ffffff', on: 1 })); const age = st.t - m.lastT, on = m.last >= 0 && age < OWN && m.lv < TOP; if (on) o.c = V.colorOf(m.last); o.k = U.damp(o.k, on ? 1 - 0.75 * U.smooth(0.8, OWN, age) : 0, 12, dt); o.on = 1; if (m.y > 0.15) de.add(0, m.x, m.z, m.rad * 1.05, '#000000', 0.7); if (m.t > 0.1) de.add(1, m.x, m.z, m.rad * 1.34 + 0.05, o.c, o.k);
          if (m.glow > 0) { const u = 1 - m.glow / 1.2; de.add(5, m.x, m.z, 3 + 2.6 * U.easeOut(u * 1.6), '#ffc940', 0.9 * U.sat(u * 6)); fx.kagami(m.x, m.z, m.rad * (1.05 + 0.1 * u), 0.5 + 0.8 * u); if (Math.random() < dt * 22) fx.stars(m.x + (Math.random() - 0.5) * 2, 0.4, m.z + (Math.random() - 0.5) * 2, ['#ffd23f'], 1, 0.8, 0.1); S.dir.shake(0.06 + 0.1 * u); }
        }
        for (const [id, o] of own) { if (!o.on) own.delete(id); o.on = 0; } de.end(dt); mo.update(dt, t, M, near); fx.update(dt);
      },
      dispose() { for (const o of all) { V.root.remove(o.g); o.dispose(); } },
    };
  },
};
