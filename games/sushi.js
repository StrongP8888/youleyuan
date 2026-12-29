// 迴轉壽司（回転寿司）：場地中間一圈輸送帶，一盤一盤的壽司一直轉。每隻毛孩頭上的泡泡是自己「點」的那一種，按 A 拿面前的盤子。
// 拿到自己點的 +3（再換一個新的點單），拿到別種 +1，金色大腹肉 +6；芥末會辣到原地噴火、掉 2 枚。拿走的空位由圈圈中間的章魚大將丟新的補上。
// 面前沒有盤子時 A 是平常的衝刺（可以撞人）。最後 15 秒帶子變快、金色變多。
import { makeGame } from '../core/game.js';
import { TAU } from '../core/util.js';

// 盤子的種類：0～5 是可以點的六種，6 芥末，7 金色大腹肉。順序跟 core/sushikit.js 的 KINDS 一樣
const KINDS = [['tuna', '鮪魚'], ['salmon', '鮭魚'], ['egg', '玉子燒'], ['shrimp', '蝦子'], ['roe', '鮭魚卵'], ['roll', '小黃瓜卷'], ['wasabi', '芥末'], ['toro', '大腹肉']], NK = 6, WASABI = 6, TORO = 7;
const R = 2.2, BELT = 0.5, BODY = 0.43, KEEP = R + BELT + BODY; // 中心線的半徑、帶子半寬、毛孩身體；毛孩最近只能站到離中軸 KEEP 的地方
const REACH = 1.32, EAT = 2.3, CHEW = 3.3, TTL = 12, FLY = 0.62, SPICY = 1.3; // 伸手多遠、吃掉一盤要幾秒（自己點的、別種的：嘴巴塞滿的時候不能再拿，站在原地亂按才不會比認真找還賺）、點單幾秒會自動換、師傅丟出去飛多久、辣多久
const hyp = Math.hypot, SIZE = n => (n <= 4 ? { hw: 8.5, hd: 5 } : n <= 6 ? { hw: 9.5, hd: 5.5 } : { hw: 10.5, hd: 6 }), HALF = n => SIZE(n).hw - 5.2; // HALF：直線段的半長
const loop = L => 4 * L + TAU * R;
// 輸送帶中心線（俯視順時針）：s 是從北邊直線的左端開始走了多遠。回傳 [x, z, 往外的法線 x, z]
function at(L, s) {
  const P = loop(L), A = Math.PI * R; s = ((s % P) + P) % P; if (s < 2 * L) return [-L + s, -R, 0, -1]; s -= 2 * L; if (s < A) { const a = s / R; return [L + Math.sin(a) * R, -Math.cos(a) * R, Math.sin(a), -Math.cos(a)]; } s -= A;
  if (s < 2 * L) return [L - s, R, 0, 1]; s -= 2 * L; const a = s / R; return [-L - Math.sin(a) * R, Math.cos(a) * R, -Math.sin(a), Math.cos(a)];
}
// 反過來：場上一點對到中心線的哪裡，離中軸多遠
function near(L, x, z) {
  const cx = Math.max(-L, Math.min(L, x)); let nx = x - cx, nz = z, d = hyp(nx, nz); if (d < 1e-4) { nx = 0; nz = z < 0 ? -1 : 1; d = 1e-4; } else { nx /= d; nz /= d; } const A = Math.PI * R;
  const s = x > L ? 2 * L + R * Math.atan2(nx, -nz) : x < -L ? 4 * L + A + R * Math.atan2(-nx, nz) : z < 0 ? x + L : 2 * L + A + (L - x); return { s, d, nx, nz, cx };
}

export default {
  id: 'sushi', name: '迴轉壽司', jp: '回転寿司', tag: '搶你點的那一盤', a: 'dash', secs: 65, time: 'dusk', scene: 'matsuri', music: 'matsuri',
  how: '按 A 拿跟頭上泡泡一樣的壽司，芥末千萬別碰',
  keys: ['拿', '拿面前的盤子'], stick: '在輸送帶外圈走', noB: true, sayAt: 'left', clockAt: 'right', legend: [['tuna', '自己點的 +3'], ['egg', '別種 +1'], ['toro', '金色 +6'], ['wasabi', '芥末：辣！−2']],
  size: SIZE, half: HALF, at, loop, kinds: KINDS,
  arena: n => ({ shape: 'rect', ...SIZE(n), floor: 'none', edge: 'fence' }),
  cam: n => { const { hw, hd } = SIZE(n), k = Math.max(hw / 10, hd / 6), a = 0.82, D = 28.6 * k; return { p: [0, D * Math.sin(a), 0.1 * k + D * Math.cos(a)], l: [0, 0, 0.1 * k], f: 32, focus: 28 * k, range: 15 * k, dof: 0.6 }; }, // 比一般設施陡（俯角 47 度）：站在南邊的毛孩和泡泡才不會擋住牠面前的盤子
  lineup: { shape: 'rect', hw: 8, hd: 4.8, floor: 'stone', edge: 'fence' },
  hits: { wasabi: ['好辣！', 'wasabi', true] }, /* 第三項 true：不放撞擊的爆炸星（會蓋住噴火的毛孩） */
  awards: [{ k: 'order', t: '熟客獎', w: v => `拿到自己點的 ${v} 盤`, min: 8 }, { k: 'spicy', t: '芥末受害者', w: v => `吃到芥末 ${v} 次`, min: 3 }],
  ev: {
    plate(e, H) { if (e.kd === TORO) { H.play('toro'); H.fx(e.p, 'good', '大腹肉 +6'); H.flash(0.18, [1, 0.85, 0.3]); } else if (e.own) { H.play('plate'); H.play('order', { p: 1 + Math.min(e.st, 6) * 0.06 }); H.fx(e.p, 'good', '+' + e.n); } else if (e.kd !== WASABI) { H.play('plate'); H.fx(e.p, 'tap', '+1'); } },
    neworder(e, H) { H.play('neworder', { v: 0.45 }); H.fx(e.p, 'tap'); },
    stoss(e, H) { H.play('toss', { v: 0.35 }); },
  },
  make(env) {
    const n = env.ps.length, mod = this, r = env.rng, { hw, hd } = SIZE(n), L = HALF(n), P = loop(L), NS = Math.round(P / 1.25), GAP = P / NS;
    let g, sim, st; const slotS = i => i * GAP + g.off, pos = i => at(L, slotS(i)), wrapS = d => { d = ((d % P) + P) % P; return d > P / 2 ? d - P : d; };
    const count = k => { let c = 0; for (const s of g.slots) if (s.k === k || s.fk === k) c++; return c; };
    // 師傅要補哪一種：有人點、帶子上卻不夠的優先；另外固定混一些芥末和金色
    const cook = () => {
      const fin = st.fin, u = r(); if (count(TORO) < (fin ? 2 : 1) && u < (fin ? 0.16 : 0.02)) return TORO; if (count(WASABI) < Math.round(NS * 0.12) && r() < 0.16) return WASABI;
      const w = []; let tot = 0; for (let k = 0; k < NK; k++) { const want = g.order.reduce((a, o) => a + (o === k ? 1 : 0), 0), v = Math.max(0.12, 1 + want * 1.1 - count(k) * 0.33); w.push(v); tot += v; } let v = r() * tot; for (let k = 0; k < NK; k++) { v -= w[k]; if (v <= 0) return k; } return 0;
    };
    const newOrder = (p, why) => { const old = g.order[p.i] >= 0 ? g.order[p.i] : g.last[p.i]; const m = near(L, p.x, p.z).s, w = []; let tot = 0; /* 不要點到就在面前的那種：要跑一段路去找（太遠的也少一點） */
      for (let q = 0; q < NK; q++) { let d = 9; for (let i = 0; i < NS; i++) if (g.slots[i].k === q) d = Math.min(d, Math.abs(wrapS(slotS(i) - m))); const v = q === old ? 0 : d < 2.5 ? 0.15 : d < 4.5 ? 0.6 : 1; w.push(v); tot += v; } let k = 0, u = r() * tot; for (; k < NK - 1; k++) { u -= w[k]; if (u < 0) break; } g.order[p.i] = k; g.ot[p.i] = 0; if (st.live) sim.ev('neworder', { p: p.i, kd: k, why }); };
    // 這隻毛孩現在按 A 會拿到哪一盤（−1＝沒有）。面前的優先、自己點的優先一點點；背對輸送帶就不算
    const pick = p => {
      let best = -1, bs = 1e9; const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw); for (let i = 0; i < NS; i++) { const s = g.slots[i]; if (s.k < 0) continue; const q = pos(i), dx = q[0] - p.x, dz = q[1] - p.z, d = hyp(dx, dz); if (d > REACH) continue; const c = (dx * fx + dz * fz) / (d || 1); if (c < -0.2) continue; const v = d - c * 0.35 - (s.k === g.order[p.i] ? 0.3 : 0); if (v < bs) { bs = v; best = i; } } return best;
    };
    const grab = (p, i) => {
      const s = g.slots[i], k = s.k, q = pos(i); s.k = -1;  p.yaw = Math.atan2(q[0] - p.x, q[1] - p.z); p.lock = 0.2; p.act = 'grab'; p.actT = 0; p.actD = 0.3; const own = k === g.order[p.i], nn = k === TORO ? 6 : k === WASABI ? 0 : own ? 3 : 1; g.eat[p.i] = g.cd[p.i] = own || k === TORO ? EAT : k === WASABI ? SPICY + 0.3 : CHEW; if (own) g.streak[p.i]++;
      sim.ev('plate', { p: p.i, slot: i, kd: k, own: own ? 1 : 0, n: nn, st: g.streak[p.i], x: q[0], z: q[1] });
      if (k === WASABI) { p.inv = 0; g.spicy[p.i]++; g.streak[p.i] = 0; sim.hit(p, null, 'wasabi', { kind: 'spicy', stun: SPICY, drop: 2, kb: 0, up: 0 }); return; }
      g.ate[p.i]++; g.stack[p.i].push(k); if (g.stack[p.i].length > 12) g.stack[p.i].shift(); sim.give(p, nn, own ? 'order' : k === TORO ? 'toro' : 'plate'); if (own) { g.own[p.i]++; g.last[p.i] = k; g.order[p.i] = -1; } /* 吃完才點下一盤（run 裡） */
    };
    // 毛孩和金幣都不能停在輸送帶上或圈圈裡：往最近的外側推
    const keepOut = dt => {
      for (const p of st.ps) { if (p.out) continue; const m = KEEP, q = near(L, p.x, p.z); if (q.d >= m) continue; p.x = q.cx + q.nx * m; p.z = q.nz * m; const vn = p.vx * q.nx + p.vz * q.nz; if (vn < 0) { const e = p.stun > 0 ? 1.5 : 1; p.vx -= q.nx * vn * e; p.vz -= q.nz * vn * e; } }
      for (const c of st.coins) { const m = R + BELT + 0.25; if (c.y > 1) continue; const q = near(L, c.x, c.z); if (q.d < m) { const k = Math.min(m - q.d, 7 * dt); c.x += q.nx * k; c.z += q.nz * k; const vn = c.vx * q.nx + c.vz * q.nz; if (vn < 0) { c.vx -= q.nx * vn * 1.5; c.vz -= q.nz * vn * 1.5; } } } /* 滾到帶子上的金幣會滑下來 */
    };
    const run = dt => { g.sp += ((st.fin ? 2.3 : 1.5) - g.sp) * Math.min(1, dt * 2); g.off = (g.off + g.sp * dt) % P; for (const s of g.slots) if (s.fk >= 0) { s.ft -= dt; if (s.ft <= 0) { s.k = s.fk; s.fk = -1; } } for (let i = 0; i < n; i++) g.cd[i] = Math.max(0, g.cd[i] - dt); keepOut(dt); };
    const game = makeGame(env, mod, { shape: 'rect', hw, hd, edge: 'wall', a: 'dash', items: false, boxes: 0, hitDrop: 3, kb: 7 }, {
      init(s) {
        sim = s; st = s.st; const z = () => st.ps.map(() => 0); g = { L, R, NS, GAP, P, off: 0, sp: 1.5, slots: Array.from({ length: NS }, () => ({ k: -1, fk: -1, ft: 0 })), order: st.ps.map(() => -1), last: st.ps.map(() => -1), eat: z(), ot: z(), cd: z(), ate: z(), own: z(), spicy: z(), streak: z(), stack: st.ps.map(() => []), tossT: 0.5 };
        const base = Math.floor(r() * n); st.ps.forEach((p, i) => { const q = at(L, ((i + base + 0.5) / n) * P); p.x = q[0] + q[2] * 1.75; p.z = q[1] + q[3] * 1.75; p.yaw = Math.atan2(-q[2], -q[3]); p.sx = p.x; p.sz = p.z; newOrder(p, 'first'); }); // 出生點沿著帶子外圍平均分，誰在哪一格每場抽籤
        for (let i = 0; i < NS; i++) { const e = r() < 0.14; if (!e) g.slots[i].k = cook(); } return g;
      },
      warm(dt) { run(dt); }, start() { for (const a of [g.ate, g.own, g.spicy, g.streak, g.ot, g.cd]) a.fill(0); g.stack.forEach(a => { a.length = 0; }); },
      on: { act(p) { if (!st.live) return false; const i = pick(p); if (i < 0) return false; if (g.cd[p.i] > 0) return g.cd[p.i] < 0.2 ? 'wait' : g.eat[p.i] - g.cd[p.i] < 0.5; /* 剛拿完連按：吃掉這一下，不要突然衝出去 */ grab(p, i); return true; }, hit(v, by, how) { if (how !== 'wasabi') g.streak[v.i] = 0; } },
      update(dt) {
        run(dt); if (!st.live) return; if (st.fin && !g.gold) { g.gold = true; let k = 0; for (let i = Math.floor(r() * NS), q = 0; q < NS && k < 2; q++, i = (i + 7) % NS) if (g.slots[i].k < 0 && g.slots[i].fk < 0) { const s = g.slots[i], e = at(L, slotS(i) + g.sp * FLY); s.fk = TORO; s.ft = FLY; k++; sim.ev('stoss', { slot: i, kd: TORO, x: e[0], z: e[1] }); } } /* 黃金時間一開始：師傅先丟兩盤金色的出來 */
        for (const p of st.ps) { if (g.order[p.i] < 0) { if (g.cd[p.i] <= 0.35) newOrder(p, 'got'); continue; } if (p.stun <= 0) g.ot[p.i] += dt; if (g.ot[p.i] > TTL) { g.streak[p.i] = 0; newOrder(p, 'late'); } }
        g.tossT -= dt; if (g.tossT <= 0) { const E = []; for (let i = 0; i < NS; i++) if (g.slots[i].k < 0 && g.slots[i].fk < 0) E.push(i); const full = 1 - E.length / NS; g.tossT = (st.fin ? 0.2 : 0.42) * (full > 0.9 ? 2.5 : 1) * (n > 4 ? 0.62 : 1) * (0.7 + r() * 0.6); if (E.length > 1) { const i = E[Math.floor(r() * E.length)], s = g.slots[i]; s.fk = cook(); s.ft = FLY; const q = at(L, slotS(i) + g.sp * FLY); sim.ev('stoss', { slot: i, kd: s.fk, x: q[0], z: q[1] }); } }
      },
      bot(p, dt, pre) { think(p, dt, pre); },
      hud() { const extra = g.order.map(k => (k >= 0 ? `{${KINDS[k][0]}}` : '')); if (st.fin && st.secs - st.t > 12.2) return { say: '金色壽司來了！', tone: 'gold', pic: 'toro', extra }; /* 只出現不到三秒：左上角的提示會蓋到站在那邊的人的點單 */ return { say: st.t < 5 ? '拿頭上泡泡裡的那一種！' : '', extra }; },
      pad(p) { const k = g.order[p.i], o = { a: '拿', ai: 'grab' }; if (p.stun > 0 && p.stunK === 'spicy') return { ...o, tone: 'danger', big: '好辣！', pic: 'wasabi', note: '辣到動不了' }; return { ...o, pic: KINDS[k]?.[0] || '', note: k < 0 ? '嚼嚼嚼…' : `你點的是「${KINDS[k][1]}」` }; },
      score() { return { ate: g.ate.slice(), order: g.own.slice(), spicy: g.spicy.slice() }; },
    });
    game.pick = pick; // 畫面用：標出這一盤按下去會被誰拿走

    // ───────── 電腦：算哪一盤幾秒後會到哪裡，沿著帶子外圍去攔 ─────────
    function think(p, dt, pre) {
      const I = p.in, b = (p.bot ||= { t: r() * 0.3, skill: 0.15 + r() * 0.8, slot: -1, aim: 0, press: 0, hold: 0, dash: 2 + r() * 4, look: 1, side: 0, kd: -1 }); I.x = I.y = 0; b.t -= dt; b.dash -= dt; b.press -= dt; if (p.stun > 0) { b.slot = -1; return; }
      const me = near(L, p.x, p.z), v = 4.6, go = (ds, out) => { const k = Math.max(-1.6, Math.min(1.6, ds)), q = at(L, me.s + k), tx = q[0] + q[2] * out, tz = q[1] + q[3] * out, dx = tx - p.x, dz = tz - p.z, d = hyp(dx, dz); if (d > 0.1) { const m = Math.min(1, d / 0.5) / d; I.x = dx * m; I.y = dz * m; } };
      if (pre || !st.live) { if (b.t <= 0) { b.t = 0.6 + r() * 1.2; b.side = r() < 0.4 ? 0 : (r() - 0.5) * 3; } if (b.side) go(b.side, 1.5); return; }
      if (b.t <= 0 || b.slot >= 0 && g.slots[b.slot].k !== b.kd) { // 重新挑目標
        b.t = 0.35 + r() * 0.35 + (1 - b.skill) * 0.5; b.coin = null; b.slot = -1; let bv = 0; const sp = g.sp, find = g.order[p.i] < 0 ? 0 : g.ot[p.i] - b.look; if (g.ot[p.i] < 0.4) b.look = 0.5 + (1 - b.skill) * 4.6 + r() * 0.8; /* 換了新點單：要花一點時間在帶子上找 */
        for (let i = 0; i < NS; i++) {
          const s = g.slots[i]; if (s.k < 0) continue; let val = s.k === TORO ? 6 : s.k === WASABI ? 0 : s.k === g.order[p.i] && find > 0 ? 3.4 : g.order[p.i] < 0 ? 0 : 0.42; if (s.k === WASABI && r() < (1 - b.skill) * 0.035) val = 2; /* 看錯了 */ if (!val) continue;
          const d0 = wrapS(slotS(i) - me.s), t = d0 >= 0 ? d0 / Math.max(0.5, v - sp) : -d0 / (v + sp); let rival = 0; for (const q of st.ps) if (q !== p && q.stun <= 0) { const e = pos(i); if (hyp(q.x - e[0], q.z - e[1]) < 1.3 && s.k >= NK) rival = 1; }
          const sc = (val * (1 - rival * 0.4)) / (Math.max(t, g.cd[p.i]) + 0.55) * (0.85 + r() * 0.3); if (sc > bv) { bv = sc; b.slot = i; }
        }
        for (const c of st.coins) { if (c.y > 1.5 || c.lock > 0) continue; const d = hyp(c.x - p.x, c.z - p.z); if (d > 4) continue; const sc = (c.k * 1.1) / (d / 5 + 0.5); if (sc > bv) { bv = sc; b.coin = c; b.slot = -1; } }
        b.kd = b.slot >= 0 ? g.slots[b.slot].k : -1; b.aim = (r() - 0.5) * (1 - b.skill) * 0.9; b.miss = 0.05 + (1 - b.skill) * 0.25 * r();
      }
      if (b.coin) { const c = near(L, b.coin.x, b.coin.z), ds = wrapS(c.s - me.s); if (Math.abs(ds) < 1.5) { const dx = b.coin.x - p.x, dz = b.coin.z - p.z, d = hyp(dx, dz) || 1; I.x = dx / d; I.y = dz / d; } else go(ds, 1.2); return; }
      if (b.slot >= 0) {
        const ds = wrapS(slotS(b.slot) + g.sp * 0.12 - me.s) + b.aim; go(ds, Math.abs(ds) > 2.5 ? 1.5 : BELT + BODY + 0.02);
        const i = pick(p); if (i === b.slot && g.cd[p.i] <= 0) { b.wait = (b.wait || 0) + dt; if (b.wait > b.miss && b.press <= 0) { I.pa = 1; b.press = 0.3; b.wait = 0; b.t = Math.min(b.t, 0.15 + r() * 0.2); } } else { b.wait = 0; if (i >= 0 && g.slots[i].k === WASABI && b.press <= 0 && r() < (1 - b.skill) * 0.008) { I.pa = 1; b.press = 0.6; } } /* 手滑拿到芥末 */
      }
      if (b.dash <= 0 && p.dashCd <= 0 && pick(p) < 0) for (const q of st.ps) { // 前面有有錢人擋路：撞下去
        if (q === p || q.stun > 0 || q.inv > 0 || q.coins < 3) continue; const dx = q.x - p.x, dz = q.z - p.z, d = hyp(dx, dz); if (d > 2.4 || d < 0.5 || (dx * Math.sin(p.yaw) + dz * Math.cos(p.yaw)) / d < 0.8) continue; I.x = dx / d; I.y = dz / d; I.pa = 1; b.dash = 4 + r() * 7; break;
      }
    }
    return game;
  },
  // 選單上的樣子：帶子慢慢轉、章魚大將在捏
  preview(V) {
    const SU = V.SU; if (!SU?.Stall) return null; const { hw, hd } = SIZE(4), L = HALF(4), P = loop(L), NS = Math.round(P / 1.25), stall = new SU.Stall({ hw, hd, L, R }), dish = new SU.Plates(), chef = new SU.Chef(), aura = new SU.Auras(); let off = 0; chef.g.position.set(0, 0, 0.25); V.root.add(stall.g, dish.g, chef.g, aura.g);
    return {
      update(dt, t) { off += dt * 1.5; stall.update(dt, t, { off }); chef.update(dt, t); const au = []; dish.begin(); chef.held(dish, t); for (let i = 0; i < NS; i++) { if (i % 8 === 5) continue; const q = at(L, (i * P) / NS + off), k = i === 6 ? WASABI : i === 13 ? TORO : (i * 5 + Math.floor(i / 6)) % NK; dish.add(k, q[0], SU.BELT_Y, q[1]); if (k >= NK) au.push({ x: q[0], y: SU.BELT_Y + 0.1, z: q[1], k: k - NK, ph: i }); } dish.end(); aura.draw(au); },
      dispose() { for (const o of [stall, dish, chef, aura]) o.dispose(); },
    };
  },
  // 畫面：攤子、帶子上的盤子、章魚大將丟壽司、頭上的泡泡和盤子塔
  view(V, game, env) {
    const SU = V.SU; if (!SU?.Stall) return null; const g0 = game.st.g, U = V.U, n = game.st.ps.length, { hw, hd } = SIZE(n), { L, GAP, NS } = g0, Y = SU.BELT_Y, stall = new SU.Stall({ hw, hd, L, R }), dish = new SU.Plates(), chef = new SU.Chef(), aura = new SU.Auras(), marks = new SU.Marks(), bub = new SU.Bubbles(), parts = [stall, dish, chef, aura, marks, bub]; chef.g.position.set(0, 0, 0.25); for (const o of parts) V.root.add(o.g);
    const tower = game.st.ps.map(() => new SU.Tower()), pop = game.st.ps.map(() => 0), kind = game.st.ps.map(() => -2), box = game.st.ps.map(() => ({ off: 0 })), row = [], land = new Float32Array(NS).fill(9), fly = new Map(), took = [], v = new V.T.Vector3(), c = new V.T.Vector3(), au = [], bl = [], mk = [], BS = n <= 4 ? 0.54 : 0.5, side = (p, text, tone, y = 0.75) => V.pop(p.x + (p.x > hw - 1.6 ? -1.05 : 1.05), y, p.z, text, tone); /* 得分的字跳在身體旁邊，不要壓到頭上的泡泡 */
    return {
      update(st, dt, ph, evs) {
        const g = st.g, t = V.time(), live = ph === 'play'; au.length = bl.length = mk.length = 0;
        for (const e of evs || []) {
          if (e.k === 'stoss') fly.set(e.slot, { h: chef.toss(e.kd, e.x, e.z), f: null });
          else if (e.k === 'plate') took.push({ p: e.p, kd: e.kd, slot: e.slot, own: e.own, t: 0, x: e.x, z: e.z, f: null });
          else if (e.k === 'give') side(st.ps[e.p], '+' + e.n, e.why === 'toro' || e.why === 'order' ? 'big' : '');
          else if (e.k === 'hit') { const q = st.ps[e.by]; if (tower[e.p]) tower[e.p].kick(q ? Math.sign(e.x - q.x) * 5 : (Math.random() - 0.5) * 6, 3); if (e.how === 'wasabi') { side(e, '辣！', 'zh', 1.7); V.fx.dust(e.x, 1.1, e.z, 7, { c: '#a8f03c', v: 1.6, up: 1.4, s: 0.2 }); } }
        }
        stall.update(dt, t, { off: g.off, fin: st.fin }); chef.update(dt, t, { busy: st.fin }); chef.g.updateMatrixWorld(); dish.begin(); chef.held(dish, t);
        for (let i = 0; i < NS; i++) { // 帶子上的每一格
          const s = g.slots[i], q = at(L, i * GAP + g.off); land[i] += dt;
          if (s.fk >= 0) { // 還在空中：從手上飛到「落地那一刻這一格會在的位置」
            const F = fly.get(i), u = 1 - s.ft / FLY; if (!F) continue; if (u < 0.16) continue; if (!F.f) F.f = chef.hand(F.h, v).clone(); const w = (u - 0.16) / 0.84, z = at(L, i * GAP + g.off + g.sp * s.ft); dish.add(s.fk, U.lerp(F.f.x, z[0], w), U.lerp(F.f.y, Y, w) + 5.6 * w * (1 - w), U.lerp(F.f.z, z[1], w), U.lerp(0.75, 1, w), { rz: Math.sin(w * Math.PI) * 0.5 * (i % 2 ? 1 : -1), ry: 0.22 + w * Math.PI * 2 }); land[i] = 0; continue;
          }
          if (fly.has(i)) { fly.delete(i); V.fx.dust(q[0], Y + 0.1, q[1], 4, { v: 1.1, s: 0.08, up: 0.3 }); } if (s.k < 0) continue; const a = land[i], b = a < 0.6 ? Math.exp(-a * 8) : 0; dish.add(s.k, q[0], Y + Math.abs(Math.sin(a * 13)) * 0.22 * b, q[1], 1, { sq: 0.34 * b * Math.cos(a * 26) }); if (s.k >= NK) au.push({ x: q[0], y: Y + 0.1, z: q[1], k: s.k - NK, ph: i * 1.7 });
        }
        for (let i = took.length - 1; i >= 0; i--) { // 被拿走的：手伸到了才離開帶子，飛到頭上（芥末飛進嘴裡）
          const o = took[i], a = V.actor(o.p); o.t += dt; if (!a) { took.splice(i, 1); continue; } a.pet.anchor('crown', c); const hot = o.kd === WASABI, D = hot ? 0.16 : 0.26; if (o.t < 0.1) { const q = at(L, o.slot * GAP + g.off); o.x = q[0]; o.z = q[1]; dish.add(o.kd, q[0], Y + o.t * 0.8, q[1]); continue; }
          const w = Math.min(1, (o.t - 0.1) / D), H = c.y + (hot ? -0.35 : tower[o.p].h + 0.02); dish.add(o.kd, U.lerp(o.x, c.x, w), U.lerp(Y + 0.08, H, w) + (hot ? 0.8 : 2.6) * w * (1 - w), U.lerp(o.z, c.z, w), U.lerp(1, 0.74, w), { fs: 1 - U.smooth(0.55, 1, w), rx: hot ? 0 : -w * Math.PI * 2 }); if (o.kd === TORO) au.push({ x: U.lerp(o.x, c.x, w), y: H, z: U.lerp(o.z, c.z, w), k: 1, ph: 1 });
          if (w >= 1) { took.splice(i, 1); if (!hot) { tower[o.p].pop = 1; if (o.own || o.kd === TORO) { V.fx.pop(c.x, H + 0.2, c.z, o.kd === TORO ? '#ffc61a' : '#ffe27a', o.kd === TORO ? 22 : 10, { v: 2.6 }); V.fx.ring(c.x, c.z, o.kd === TORO ? '#ffc61a' : V.colorOf(o.p), o.kd === TORO ? 2 : 1.3); } } }
        }
        row.length = 0; st.ps.forEach((p, i) => {
          const a = V.actor(i); if (!a || !a.on) return; if (a.gain > 0 && a.gainT < 0.12) { if (a.gain >= 2) side(p, '+' + a.gain, ''); a.gain = 0; } /* 撿金幣的「+N」也搬到旁邊 */
          a.pet.anchor('crown', c); let wait = 0; for (const o of took) if (o.p === i && o.kd !== WASABI) wait++; const T1 = tower[i], N1 = Math.max(0, g.ate[i] - wait), h = (T1.h = T1.draw(dish, wait ? g.stack[i].slice(0, -wait) : g.stack[i], N1, c.x, c.y - 0.02, c.z, dt, t)); if (N1 > (T1.n || 0) && N1 % 5 === 0) V.fx.pop(c.x, c.y + h, c.z, '#ffc61a', 14, { v: 2.4 }); T1.n = N1; /* 滿 5 盤換成金盤：閃一下 */
          const hot = p.stun > 0 && p.stunK === 'spicy', k = hot ? -1 : g.order[i]; if (hot) au.push({ x: c.x, y: c.y - 0.35, z: c.z - 0.12, k: 2, ph: i * 1.3 }); /* 辣到：頭上冒火 */ if (k !== kind[i]) { kind[i] = k; pop[i] = 0; } pop[i] = Math.min(1, pop[i] + dt * 3.4); /* 嘴裡有東西、辣到的時候沒有泡泡；新點單出來時「啵」一下 */
          const b = box[i]; b.i = i; b.a = a; b.on = k >= 0; b.x = c.x; b.y = Math.max(c.y + h + 0.04, a.top.y + 0.02); b.z = c.z; b.w = b.on ? 1.06 * BS : 0.42; b.h = b.on ? 2.25 * BS + 0.45 : 0.45; row.push(b);
          if (live && p.stun <= 0 && g.cd[i] <= 0 && !env?.ps?.[i]?.bot) { const j = game.pick(p); if (j >= 0) { const q = at(L, j * GAP + g.off); mk.push({ x: q[0], y: Y + 0.035, z: q[1], color: V.colorOf(i) }); } }
        });
        bub.spread(row, V.stage.dir.cam, dt);
        for (const b of row) { const i = b.i, a = b.a; if (b.on) bl.push({ x: b.x + b.off, y: b.y, z: b.z, s: BS * Math.max(0.05, U.back(pop[i])), kind: kind[i], left: live ? 1 - g.ot[i] / TTL : 1, color: V.colorOf(i), dx: -b.off }); a.lift = b.y - a.top.y + (b.on ? 2.1 * BS + 0.02 : 0.05); a.top.x += b.off; } /* 名牌跟著泡泡一起讓開（top 每一格都會重算） */
        dish.end(); aura.draw(au); marks.draw(mk); bub.draw(bl);
      },
      dispose() { for (const o of parts) o.dispose(); for (let i = 0; i < n; i++) { const a = V.actor(i); if (a) a.lift = 0; } },
    };
  },
};
