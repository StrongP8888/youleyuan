// 大潮來了（La grande marée）：退潮時從碼頭跑下沙灘撿寶，修道院的鐘一響就要往回跑——踏上碼頭才算數，被潮水追上整桶沖走。
// 座標：碼頭在北邊（z < DOCK，安全），沙灘往南，海在最南邊。水線 g.wl 是「水的最北緣」的 z：z 比它大的地方都是水。
// 一輪潮汐：fall 退潮 → low 露出沙灘 → warn 鐘聲 → rise 漲潮（由南往北推）→ high 滿潮。最後 15 秒是「百年大潮」：退得更遠、漲得更快、最外面多一排金寶箱。
import { makeGame } from '../core/game.js';
import { clamp, lerp, TAU } from '../core/util.js';

const hyp = Math.hypot, HD = 6.8, DOCK = -4.0, HI = -3.9, LO = 5.1, LO2 = 7.35; // DOCK 以北是碼頭；HI 滿潮、LO 平常退到哪、LO2 百年大潮退到哪
const FALL = 2, WARN = 1.6, HIGH = 1.7, V1 = 5.1, V2 = 6.1, GOLDEN = 15; // V1、V2：漲潮的速度（格／秒）——走路大約 4.4，衝刺才跑得贏
const VAL = { shell: 1, star: 2, pearl: 4, chest: 8, gold: 12 }, ZONE = { shell: [-2.8, -0.3], star: [0, 2.2], pearl: [2.5, 4.4], chest: [3.7, 4.5], gold: [5.7, 6.2] }, PICK = { shell: 0.78, star: 0.85, pearl: 0.92, chest: 1.0, gold: 1.1 };
const MUD = 1.15, SLOW = 0.45, WASH = 1.4;
const hwOf = n => (n <= 4 ? 9 : n <= 6 ? 10 : 11);

export default {
  id: 'maree', name: '大潮來了', tag: '漲潮前跑回岸上', fr: 'La grande marée', scene: 'fete', kit: 'MR', a: 'dash', secs: 66, time: ['late', { az: -46, el: 33, si: 3.45, sun: '#ffdfb2', hor: '#ffe6bd', lo: [0.97, 0.99, 1.06], hi: [1.03, 1, 0.965], fog: '#e9e6dc' }], music: 'musette', noB: true,
  how: '退潮時下去撿寶，漲潮前跑回碼頭才算數',
  keys: ['衝', '跑得比潮水快，還能撞人'], stick: '跑', legend: [['shell', '越遠越值錢'], ['bucket', '回碼頭才算數'], ['bell', '鐘響快回頭'], ['wave', '追上全沖走']],
  sayAt: 'left', clockAt: 'right',
  size: hwOf, LINE: { DOCK, HI, LO, LO2, HD },
  arena: () => ({ shape: 'none' }), lineup: { shape: 'rect', hw: 8, hd: 4.8, floor: 'stone', edge: 'fence' },
  cam: n => { const k = n <= 4 ? 1 : n <= 6 ? 1.06 : 1.13; return { p: [0, 16 * k, 20 * k], l: [0, 0, -0.45 * k], f: 35, focus: 25 * k, range: 34, dof: 0 }; },
  cam0: n => ({ p: n > 4 ? [-7.5, 4.0, 17.5] : [-9, 3.4, 15], l: n > 4 ? [1, 3.6, -14] : [2, 3.6, -14], f: n > 4 ? 42 : 40, focus: 26, range: 60, dof: 0 }),
  awards: [{ k: 'haul', t: '趕海達人', w: v => `一趟存進 ${v} 枚`, min: 10, max: true }, { k: 'swept', t: '落湯雞', w: v => `被潮水沖走 ${v} 次`, min: 2 }],
  ev: {
    mrwarn(e, H) { H.play('abbeybell'); H.play('gulls', { v: 0.8 }); H.all('hit', '漲潮了！'); },
    mrrise(e, H) { H.play('tiderush'); H.shake(0.14); },
    mrfall(e, H) { H.play('tiderush', { v: 0.45, p: 0.8 }); if (e.n > 0) H.play('gulls', { v: 0.35 }); },
    mrpick(e, H) { H.play(e.v >= 8 ? 'chestgold' : 'pickup', { p: 1 + Math.min(e.bag, 16) * 0.035, v: e.v >= 4 ? 0.9 : 0.6 }); H.fx(e.p, 'coin'); },
    mrbank(e, H) { H.play('bank', { v: e.n >= 8 ? 1 : 0.75, p: 1 + Math.min(0.5, e.n * 0.03) }); H.fx(e.p, 'good', `存進 +${e.n}`); },
    mrswept(e, H) { H.play('swept'); H.play('splash3'); H.shake(0.24); H.fx(e.p, 'hit', e.n ? `沖走 ${e.n} 枚` : '沖回碼頭'); },
    mrmud(e, H) { H.play('quicksand', { v: 0.7 }); H.fx(e.p, 'tap', '流沙'); },
    mrdrop(e, H) { H.play('drop', { v: 0.8 }); },
  },
  make(env) {
    const n = env.ps.length, r = env.rng, hw = hwOf(n), secs = env.secs || this.secs; let g, sim, st;
    const pick = L => L[Math.floor(r() * L.length)];
    // ───── 潮汐時間表：最後一輪固定從倒數 15 秒開始，而且在時間到之前一定漲完（桶裡的東西不會卡在時間到） ─────
    function plan() {
      const rise = (LO + 0.4 - HI) / V1, c = Math.max(1, Math.round((secs - GOLDEN) / 17)), one = (secs - GOLDEN) / c - FALL - WARN - rise - HIGH, L = []; let owe = 0;
      for (let i = 0; i < c; i++) { const d = i === c - 1 ? 0 : clamp((r() * 2 - 1) * 2 - owe, -2.1, 2.1), low = Math.max(4, one + (i === c - 1 ? -owe : d)); owe += i === c - 1 ? 0 : d; L.push({ low, warn: WARN, v: V1, lo: LO, gold: false }); }
      const v = V2, rs = (LO2 + 0.4 - HI) / v; L.push({ low: GOLDEN - FALL - WARN - rs - 1.2, warn: WARN, v, lo: LO2, gold: true }); return L;
    }
    // ───── 擺寶物、流沙 ─────
    const far = (x, z, L, d) => L.every(o => hyp(o.x - x, o.z - z) > d);
    function lay(cy) {
      g.items.length = 0; g.mud.length = 0; const add = (k, m, zone) => { for (let i = 0; i < m; i++) { const [z0, z1] = zone || ZONE[k]; let x = 0, z = 0; for (let t = 0; t < 14; t++) { x = (r() * 2 - 1) * (hw - 0.9); z = z0 + r() * (z1 - z0); if (far(x, z, g.items, t < 9 ? 1.35 : 0.8)) break; } g.items.push({ id: st.n++, k, x, z, vx: 0, vz: 0, lock: 0, t: 0, loose: 0 }); } };
      const nm = (n > 5 ? 3 : 2) + (r() < 0.5 ? 1 : 0); for (let i = 0; i < nm; i++) for (let t = 0; t < 12; t++) { const x = (r() * 2 - 1) * (hw - 1.6), z = -0.9 + r() * 3.9; if (!far(x, z, g.mud, 4.2)) continue; g.mud.push({ id: st.n++, x, z, r: MUD * (0.9 + r() * 0.25) }); break; }
      const G = cy.gold ? 1 : 0, f = v => { const a = Math.floor(v); return a + (r() < v - a ? 1 : 0); }; add('chest', G ? (n > 5 ? 2 : 1) : r() < 0.4 + n * 0.05 ? 1 : 0); add('pearl', f(0.5 + n * 0.22)); add('star', f(0.9 + n * 0.5)); add('shell', f(2.5 + n * 0.95)); if (G) { add('gold', n > 5 ? 2 : 1); add('pearl', f(0.8 + n * 0.25), [5.1, 6.2]); } g.drift = 0.6;
    }
    function drift(dt) { // 乾潮的時候，海浪一直把新的寶物推上岸——永遠出現在水邊，越晚越想再等一個
      if (g.ph !== 'low' && g.ph !== 'warn') return; g.drift -= dt; if (g.drift > 0) return; g.drift = (g.gold ? 1.5 : 1.9) / (0.4 + n * 0.17) * (0.7 + r() * 0.6); if (g.items.length > 6 + n * 2.5) return;
      const u = r(), k = u < 0.46 ? 'shell' : u < 0.86 ? 'star' : 'pearl', x = (r() * 2 - 1) * (hw - 1), z = g.lo - 0.55 - r() * r() * 3.2; g.items.push({ id: st.n++, k, x, z: g.lo + 0.3, vx: 0, vz: -(g.lo + 0.3 - z) * 5, lock: 0.35, t: 0, loose: 2 }); sim.ev('mrwash', { x, z: g.lo });
    }
    // ───── 潮汐 ─────
    const enter = ph => { g.ph = ph; g.pt = 0; };
    function next() { g.cyc++; const cy = g.plan[Math.min(g.cyc, g.plan.length - 1)]; g.gold = cy.gold; g.lo = cy.lo; g.v = cy.v; g.T = cy; lay(cy); enter('fall'); for (const p of st.ps) if (p.bot) p.bot.cy = -1; sim.ev('mrfall', { n: g.cyc, gold: cy.gold }); }
    function tide(dt) {
      g.pt += dt; g.sea += dt; const lap = Math.sin(g.sea * 1.5) * 0.1;
      if (g.ph === 'high') { g.wl = HI; if (st.live && g.pt >= HIGH && g.cyc + 1 < g.plan.length && st.t >= g.at[g.cyc + 1]) next(); }
      else if (g.ph === 'fall') { const u = clamp(g.pt / FALL, 0, 1); g.wl = lerp(HI, g.lo, u * u * (3 - 2 * u)); if (u >= 1) enter('low'); }
      else if (g.ph === 'low') { g.wl = g.lo + lap * Math.min(1, g.pt); if (g.pt >= g.T.low) { enter('warn'); sim.ev('mrwarn', { gold: g.gold }); } }
      else if (g.ph === 'warn') { g.wl += (g.lo + 0.4 - g.wl) * Math.min(1, dt * 3); if (g.pt >= g.T.warn) { enter('rise'); sim.ev('mrrise', { gold: g.gold }); } } /* 大浪來之前，水會先往外退一點點 */
      else if (g.ph === 'rise') { g.wl -= g.v * dt; if (g.wl <= HI) { g.wl = HI; enter('high'); } }
    }
    const tideOn = () => g.ph === 'warn' || g.ph === 'rise' || g.ph === 'high';
    function sweep(p) { // 被潮水追上
      const lost = g.bag[p.i], pack = g.pack[p.i].slice(); g.bag[p.i] = 0; g.pack[p.i] = []; if (st.live) g.swept[p.i]++; g.wash[p.i] = { x0: p.x, z0: p.z, x1: clamp(p.x + (r() - 0.5) * 2, -hw + 0.8, hw - 0.8), z1: -5.4 + r() * 0.8, t: 0 };
      p.stun = WASH; p.stunK = 'wash'; p.stunT = 0; p.dash = 0; p.vx = p.vz = 0; p.vy = 0; p.air = false; p.y = 1.3; g.msg[p.i] = ['wash', 2.2, lost]; sim.ev('mrswept', { p: p.i, n: lost, x: p.x, z: p.z, pack });
    }
    function loose(p, by) { // 被撞：桶裡掉 2 枚（變成地上的貝殼，誰都能撿）
      const m = Math.min(2, g.bag[p.i]); if (!m || !st.live) return; g.bag[p.i] -= m; const K = g.pack[p.i], at = K.lastIndexOf('shell'); if (at >= 0) K.splice(at, 1); else if (g.bag[p.i] <= 0) K.length = 0; else if (K.length > g.bag[p.i]) K.shift();
      const a0 = by ? Math.atan2(p.z - by.z, p.x - by.x) : r() * TAU; for (let i = 0; i < m; i++) { const a = a0 + (i ? 0.9 : -0.9) + (r() - 0.5) * 0.6, v = 4 + r() * 1.5; g.items.push({ id: st.n++, k: 'shell', x: p.x, z: p.z, vx: Math.cos(a) * v, vz: Math.sin(a) * v, lock: 0.45, t: 0, loose: 1 }); } sim.ev('mrdrop', { p: p.i, n: m, x: p.x, z: p.z });
    }
    const inMud = (x, z) => g.mud.some(m => hyp(m.x - x, m.z - z) < m.r) && z < g.wl;
    function rules(dt) {
      g.f++; const ps = st.ps, on = g.ph === 'rise' || g.ph === 'high';
      for (const o of g.items) { o.t += dt; if (o.lock > 0) o.lock -= dt; if (o.vx || o.vz) { o.x = clamp(o.x + o.vx * dt, -hw + 0.5, hw - 0.5); o.z = clamp(o.z + o.vz * dt, DOCK + 0.5, HD - 0.5); const f = Math.exp(-5 * dt); o.vx *= f; o.vz *= f; if (hyp(o.vx, o.vz) < 0.2) o.vx = o.vz = 0; } if (on && o.z > g.wl + 0.15) { o.gone = 1; sim.ev('mrgone', { kind: o.k, x: o.x, z: o.z }); } }
      for (let k = 0; k < n; k++) { // 每格輪流從不同的人開始算，後面的座位才不會吃虧
        const p = ps[(k + g.f) % n], i = p.i, w = g.wash[i]; if (g.msg[i] && (g.msg[i][1] -= dt) <= 0) g.msg[i] = null;
        if (w) { w.t += dt; const u = clamp(w.t / (WASH - 0.25), 0, 1), e = 1 - (1 - u) ** 2; p.x = lerp(w.x0, w.x1, e); p.z = lerp(w.z0, w.z1, e); p.vx = p.vz = 0; p.y = u >= 1 ? 0 : 1.3; if (p.stun <= 0) { g.wash[i] = null; p.y = 0; } continue; }
        const dry = p.z <= DOCK + 0.02;
        if (on && !dry && p.z > g.wl + 0.2) { sweep(p); continue; }
        const lim = on ? (dry && g.wl < DOCK + 1 ? DOCK : 99) : Math.max(DOCK, g.wl - 0.3); if (p.z > lim) { p.z = lim; if (p.vz > 0) p.vz = 0; } /* 退潮、乾潮時走不進海裡；漲潮時站在碼頭上的人不會掉下去 */
        if (dry && g.bag[i] > 0 && st.live) { const v = g.bag[i]; g.haul[i] = Math.max(g.haul[i], v); g.trips[i]++; g.bag[i] = 0; const pack = g.pack[i]; g.pack[i] = []; sim.give(p, v, 'bank'); g.msg[i] = ['bank', 1.3, v]; sim.ev('mrbank', { p: i, n: v, x: p.x, z: p.z, pack }); }
        const mud = !dry && inMud(p.x, p.z); if (mud && !g.mudIn[i]) sim.ev('mrmud', { p: i, x: p.x, z: p.z }); g.mudIn[i] = mud ? 1 : 0;
        if (p.stun > 0 || !st.live) continue;
        for (const o of g.items) if (!o.gone && o.lock <= 0 && o.z < g.wl - 0.05 && hyp(o.x - p.x, o.z - p.z) < PICK[o.k]) { o.gone = 1; const v = VAL[o.k]; g.bag[i] += v; g.pack[i].push(o.k); if (g.pack[i].length > 14) g.pack[i].shift(); g.got[i]++; sim.ev('mrpick', { p: i, v, kind: o.k, bag: g.bag[i], x: o.x, z: o.z }); }
      }
      g.items = g.items.filter(o => !o.gone);
    }
    const step = dt => { tide(dt); if (st.live) drift(dt); rules(dt); };
    // ───── 電腦毛孩：每一輪抽一次「今天走多遠、撿多少就回頭、鐘響之後拖多久」 ─────
    const walk = p => 4.45 * (1 - Math.min(0.2, g.bag[p.i] * 0.0125));
    function mood(b) { b.cy = g.cyc; b.greed ??= clamp(0.08 + r() * 0.95, 0, 1); const G = b.greed; b.want = 3 + G * 11 * (0.7 + r() * 0.6) + (g.gold ? 4 : 0); b.pat = G > 0.72 ? 99 : 4.5 + G * 6 + r() * 2.5; b.deep = lerp(1.9, 7, clamp(G * 1.25 + (r() - 0.35) * 0.5 + (g.gold ? 0.25 : 0), 0, 1)); b.rt = 0.18 + (1 - b.skill) * 0.7 + r() * 0.25 + (G > 0.75 ? r() * 0.35 : 0); b.slack = lerp(1.1, -0.42, G) + (r() - 0.55) * 0.6; b.back = false; b.it = 0; b.hx = clamp((r() * 2 - 1) * (hw - 1.2), -hw + 1, hw - 1); b.hz = -5.5 + r() * 1.1; }
    function goal(p, b) {
      if (!st.live) return { x: p.sx, z: p.sz }; if (b.cy !== g.cyc) mood(b); const onDock = p.z <= DOCK + 0.1, bag = g.bag[p.i];
      if (g.ph === 'high' || (g.ph === 'rise' && onDock)) return { x: lerp(p.x, b.hx, 0.5), z: b.hz };
      const need = (p.z - DOCK) / walk(p), left = g.ph === 'warn' ? g.T.warn - g.pt + (g.wl - DOCK) / g.v : g.ph === 'rise' ? (g.wl - DOCK) / g.v : 99;
      if (g.ph === 'warn' || g.ph === 'rise') { const el = g.ph === 'warn' ? g.pt : 9; if (el > b.rt && left - need < b.slack + 0.35) b.back = true; if (onDock && left < 2.6 + b.slack) return { x: lerp(p.x, b.hx, 0.5), z: b.hz }; }
      else if (g.ph === 'low') { if (onDock && b.back) b.back = false; if (bag >= b.want || (g.pt > b.pat && bag > 0)) b.back = true; }
      if (onDock && !bag) b.back = false;
      if (b.back) { b.it = 0; return dodge(p, b, { x: lerp(p.x, b.hx, 0.12), z: DOCK - 0.7 }); }
      let o = b.it && g.items.find(q => q.id === b.it && q.z < g.wl + 0.4); if (!o || r() < 0.12) {
        let bs = 0; o = null; const lim = g.ph === 'warn' ? p.z + 1.2 : b.deep; for (const q of g.items) { if (q.z > g.wl + 0.3 || q.z > lim || q.lock > 0.2) continue; const d = hyp(q.x - p.x, q.z - p.z); let s = (VAL[q.k] ** (0.55 + b.greed * 0.6) * (0.75 + r() * 0.5)) / (d + 1.1); for (const e of st.ps) if (e !== p && !e.out) { if (e.bot?.it === q.id) s *= 0.45; else if (hyp(q.x - e.x, q.z - e.z) < d * 0.6) s *= 0.6; } if (s > bs) { bs = s; o = q; } } b.it = o ? o.id : 0;
      }
      if (o) return dodge(p, b, { x: o.x, z: Math.min(o.z, g.wl - 0.35) }); if (bag) { b.back = true; return { x: p.x, z: DOCK - 0.7 }; }
      return { x: b.hx, z: g.ph === 'fall' ? Math.min(g.wl - 0.6, 1) : clamp(b.deep - 1.5, -2, g.wl - 1) };
    }
    function dodge(p, b, t) { // 看得到流沙的人會繞一下
      if (b.skill < 0.66) return t; const dx = t.x - p.x, dz = t.z - p.z, d = hyp(dx, dz); if (d < 1) return t;
      for (const m of g.mud) { const ex = m.x - p.x, ez = m.z - p.z, al = (ex * dx + ez * dz) / d; if (al < 0.3 || al > Math.min(d, 3.4)) continue; const side = (ex * dz - ez * dx) / d; if (Math.abs(side) > m.r + 0.35) continue; const s = side > 0 ? -1 : 1, k = m.r + 0.6; return { x: clamp(m.x + (dz / d) * s * k, -hw + 0.6, hw - 0.6), z: m.z - (dx / d) * s * k }; } return t;
    }
    const game = makeGame(env, this, { shape: 'rect', hw, hd: HD, edge: 'wall', a: 'dash', items: false, boxes: 0, hitDrop: 0, stun: 0.8 }, {
      init(s) {
        sim = s; st = s.st; const z = v => st.ps.map(() => v), slot = st.ps.map((_, i) => i); for (let i = n - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [slot[i], slot[j]] = [slot[j], slot[i]]; }
        const gap = Math.min(2.1, (hw * 2 - 2.4) / n); st.ps.forEach((p, i) => { p.x = p.sx = (slot[i] - (n - 1) / 2) * gap; p.z = p.sz = -5.05 + (slot[i] % 2 ? -0.35 : 0.35); p.yaw = 0; });
        g = { ph: 'high', pt: 0, wl: HI, lo: LO, v: V1, sea: 0, cyc: -1, gold: false, T: null, plan: [], at: [], items: [], mud: [], bag: z(0), pack: st.ps.map(() => []), wash: z(null), mudIn: z(0), msg: z(null), haul: z(0), swept: z(0), trips: z(0), got: z(0), f: 0, n, hw }; g.plan = plan(); let t = 0; for (const c of g.plan) { g.at.push(t); t += FALL + c.low + c.warn + (c.lo + 0.4 - HI) / c.v + HIGH; } g.at[g.at.length - 1] = secs - GOLDEN; return g;
      },
      start() { g.cyc = -1; next(); },
      warm(dt) { step(dt); if (!st.live) for (const p of st.ps) if (p.spd < 0.06 && !g.wash[p.i]) p.yaw *= Math.exp(-5 * dt); }, /* 開場站著的時候面向大海（鏡頭） */
      update(dt) { step(dt); },
      goal,
      hud() {
        const t = g.pt; let say = '', tone = '', pic = ''; if (st.live) { if (g.ph === 'warn' || (g.ph === 'rise' && t < 1.4)) { say = '漲潮了！快回碼頭'; tone = 'warn'; pic = 'bell'; } else if (g.gold && g.ph !== 'rise' && g.ph !== 'high' && t + (g.ph === 'low' ? FALL : 0) < 3.6) { say = '百年大潮！最遠有金寶箱 +12'; tone = 'gold'; } else if (g.cyc === 0 && (g.ph === 'fall' || t < 1.4)) { say = '退潮了！下去撿寶'; pic = 'shell'; } }
        return { say, tone, pic, extra: st.ps.map(p => (g.bag[p.i] ? `{bucket}${g.bag[p.i]}` : '')) };
      },
      pad(p) {
        const i = p.i, m = g.msg[i], bag = g.bag[i], o = { a: '衝', ai: 'bolt', pic: 'shell', note: g.gold ? '最遠有金寶箱 +12' : '越遠越值錢' }, safe = p.z <= DOCK + 0.1; if (bag) o.an = bag;
        if (m?.[0] === 'wash') return { ...o, tone: 'danger', pic: 'wave', note: m[2] ? `被沖走 ${m[2]} 枚！` : '被沖回碼頭了' };
        if (tideOn() && !safe) return { ...o, tone: 'warn', pic: 'bell', note: '漲潮了！快回去' }; if (m?.[0] === 'bank') return { ...o, tone: 'gold', pic: 'bucket', note: `存進 +${m[2]}` };
        if (tideOn() && safe) return { ...o, pic: 'wave', note: '碼頭上很安全' }; if (g.mudIn[i]) return { ...o, pic: 'bucket', note: '流沙！快衝出去' }; if (bag) return { ...o, pic: 'bucket', note: '回碼頭才算數！' }; return o;
      },
      score: () => ({ haul: g.haul.slice(), swept: g.swept.slice() }),
      on: {
        mod(p) { return p.z <= DOCK ? 1 : (4.45 / 5.6) * (1 - Math.min(0.2, g.bag[p.i] * 0.0125)) * (inMud(p.x, p.z) ? SLOW : 1); }, /* 沙灘上跑不快，桶越重越慢 */
        move(p) { return !!g.wash[p.i]; },
        can(p) { return !g.wash[p.i]; },
        hit(v, by) { loose(v, by); },
        botTick(p, b, dt) { if (!st.live) return; const I = p.in; if (b.aT <= 0 && (b.back || b.agg < 0.34 || !st.ps.some(q => q !== p && g.bag[q.i] >= 4 && hyp(q.x - p.x, q.z - p.z) < 2.6))) b.aT = 0.1; /* 只撞桶裡有東西的人 */ if (!tideOn()) { const k = lerp(0.5, 1, clamp((b.skill - 0.52) * 2.6, 0, 1)); I.x *= k; I.y *= k; } if (p.dashCd > 0) return; const m = hyp(I.x, I.y); if (m < 0.5) return; const run = b.back && (g.ph === 'warn' || g.ph === 'rise') && p.z > DOCK + 1.2 && I.y < -0.5; if (run && r() < dt * (2 + b.skill * 9)) I.pa = 1; else if (g.mudIn[p.i] && r() < dt * 3 * b.skill) I.pa = 1; else if (g.ph === 'fall' && g.pt > 1 && p.z < 1 && I.y > 0.6 && r() < dt * 0.7) I.pa = 1; },
      },
    });
    return game;
  },
  // ───── 畫面 ─────
  view(V, game) {
    const MR = V.MR; if (!MR?.Bay) return null; V.park.show(false); const st = game.st, n = st.ps.length, hw = hwOf(n), col = st.ps.map((_, i) => V.colorOf(i)), bay = new MR.Bay(hw), loot = new MR.Loot(), aura = new MR.Aura(), bk = new MR.Buckets(col), ct = new MR.Counts(n), drift = new MR.Drift(), coins = new V.PR.Coins(V.root, 90);
    V.root.add(bay.g, loot.g, aura.g, bk.g, ct.g); const ext = st.ps.map(() => ({ hold: true, y: 0 })), M = new V.T.Matrix4(), P = new V.T.Vector3(), Q = new V.T.Vector3(), born = new Map(), fly = [], bump = st.ps.map(() => 0), kick = st.ps.map(() => 0), sway = st.ps.map(() => 0); let foamT = 0;
    const card = (i, out) => { const c = V.stage.dir.cam, w = Math.min(0.235, 1.8 / n); out.set((i - (n - 1) / 2) * w, -0.86, 0.5).unproject(c).sub(c.position).normalize().multiplyScalar(9).add(c.position); return out; }; // 計分卡大概在畫面的哪裡
    return {
      update(s, dt, ph, evs) {
        const g = s.g, t = V.time(), D = V.stage.dir; D.lift += ((ph === 'intro' ? 0.16 : 0) - D.lift) * Math.min(1, dt * 4); /* 說明卡蓋住畫面下面：先把島往上挪 */
        bay.update(dt, t, { line: g.wl, ph: g.ph, pt: g.pt, gold: g.gold, mud: g.mud, carry: g.bag.some(b => b > 0) });
        for (const e of evs || []) {
          if (e.k === 'mrpick') { const big = e.v >= 8; V.sparks.coin(e.x, 0.7, e.z, big ? 5 : 1); if (big) V.sparks.stars(e.x, 0.7, e.z, 12, ['#ffc61a', '#ffe27a', '#fff3c4'], { v: 3, up: 6, s: 0.2, life: 0.8, r: 0.2, g: 12 }); bump[e.p] = 1; }
          else if (e.k === 'mrbank') { const y = 1.5, m = Math.min(12, Math.max(2, e.n)), z0 = e.z, x0 = e.x; for (let i = 0; i < m; i++) fly.push({ p: e.p, t: -i * 0.055, x: x0, y, z: z0, a: Math.random() * TAU }); V.pop(x0, 2.6, z0, '+' + e.n, e.n >= 8 ? 'big' : ''); V.fx.ring(x0, z0, '#ffd23f', 1.5, MR.QUAY + 0.05); if (e.n >= 10) V.fx.confetti(x0, 2.2, z0, 26, 1.6, { up: 2 }); }
          else if (e.k === 'mrswept') {
            V.sparks.splash(e.x, e.z); V.sparks.water(e.x, e.z, 1.7); V.fx.dust(e.x, 0.5, e.z, 16, { c: '#ffffff', s: 0.3, v: 3, up: 3.4 }); V.sparks.drops(e.x, 0.6, e.z, 18, ['#ffffff', '#bdf3f0', '#58cdd0'], { v: 4, up: 7, s: 0.17, life: 0.9, r: 0.4 });
            if (e.n) V.pop(e.x, 2.3, e.z, '-' + e.n, 'bad'); for (const k of e.pack) drift.add(k, e.x + (Math.random() - 0.5) * 0.8, e.z + 0.3, { v: 2.6, up: 4 + Math.random() * 2.5, y: 0.8, vz: 1.1 });
          }
          else if (e.k === 'mrgone') drift.add(e.kind, e.x, e.z, { v: 0.5, vz: 0.4 });
          else if (e.k === 'mrdrop') { V.pop(e.x - 1.1, 1.3, e.z, '-' + e.n, 'bad'); }
          else if (e.k === 'mrmud') { V.sparks.drops(e.x, 0.15, e.z, 9, ['#6b4e3b', '#8a6749'], { v: 1.8, up: 2.6, s: 0.13, life: 0.55, r: 0.3 }); V.fx.ring(e.x, e.z, '#8a6749', 1.2); }
          else if (e.k === 'mrwash') V.sparks.drops(e.x, 0.1, e.z - 0.2, 6, ['#ffffff', '#bdf3f0'], { v: 1.3, up: 2.2, s: 0.1, life: 0.5, r: 0.3 });
          else if (e.k === 'mrfall' && e.gold && ph === 'play') V.fx.confetti(0, 5, -3, 110, hw * 1.6, { up: 1, d: 3 });
        }
        // 漲潮：浪頭一路噴水花
        if (g.ph === 'rise' && (foamT -= dt) <= 0) { foamT = 0.045; for (let i = 0; i < 2; i++) V.fx.dust((Math.random() * 2 - 1) * (hw + 5), 0.35, g.wl + 0.5, 1, { c: '#ffffff', s: 0.24, v: 0.8, vz: -g.v * 0.75, up: 2.4 }); }
        loot.begin(); aura.begin();
        for (const o of g.items) { // 地上的寶物：水退過去才露出來，一露出來就彈一下
          const see = o.z < g.wl + 0.25 || o.loose; if (!see) continue; let b = born.get(o.id); if (b == null) born.set(o.id, (b = t)); const u = clamp((t - b) / 0.42, 0, 1), y = o.loose === 1 && o.lock > 0 ? Math.sin(clamp(1 - o.lock / 0.45, 0, 1) * Math.PI) * 1.1 : 0, k = V.U.back(u) * MR.SIZE[o.k], rich = o.k === 'chest' || o.k === 'gold', hop = rich ? Math.max(0, Math.sin(t * 2.6 + o.id)) ** 6 * 0.16 : 0;
          loot.add(o.k, o.x, 0.02 + y + hop, o.z, 0, Math.sin(t * 0.9 + o.id * 1.7) * 0.2 + y * 4, rich ? Math.sin(t * 13) * hop * 0.35 : 0, k); if (o.k === 'pearl') aura.add(o.x, 0.03, o.z, u, '#7fe6ff', 0.42); else if (rich) aura.add(o.x, 0.03, o.z, u * (o.k === 'gold' ? 1.9 : 1.35), '#ffc23a', o.k === 'gold' ? 0.5 : 0.42);
        }
        if (born.size > 160) born.clear();
        drift.update(dt, t, g.wl, loot);
        s.ps.forEach((p, i) => {
          const a = V.actor(i), E = ext[i], w = g.wash[i]; if (!a) return; let y = MR.groundY(p.z);
          if (w) { const u = clamp(w.t / (WASH - 0.25), 0, 1), sea = 0.35 + Math.sin(t * 7 + i) * 0.1 + Math.sin(u * Math.PI) * 0.45; y = u < 1 ? Math.max(sea, y) : y; } else y += p.y + (g.mudIn[i] ? -0.13 : 0); E.y = w ? y : V.U.damp(E.y, y, p.air ? 60 : 22, dt); E.hold = !w; E.ring = undefined; if (w) E.ring = false; else delete E.ring; a.ext = E; a.ring.g.position.y = MR.groundY(p.z) + 0.012;
          bump[i] = Math.max(0, bump[i] - dt * 4); a.lift = V.U.damp(a.lift || 0, g.bag[i] > 0 ? 0.62 : 0, 12, dt);
          if (w || p.out) { bk.set(i, null); if (w && w.t < 1.1) { /* 水桶被水沖在旁邊漂 */ M.makeRotationFromEuler(new V.T.Euler(1.2 + Math.sin(t * 3) * 0.3, t * 3, 0.4)).setPosition(p.x + 0.9, 0.55 + Math.sin(t * 6) * 0.08, p.z + 0.5); bk.set(i, M); } }
          else { a.pet.grip(M); if (bump[i] > 0) M.scale(Q.setScalar(1 + 0.22 * Math.sin(bump[i] * Math.PI))); bk.set(i, M); const K = g.pack[i], m = Math.min(4, K.length); for (let c = 0; c < m; c++) { const k = K[K.length - 1 - c], big = k === 'chest' || k === 'gold'; P.set(Math.sin(c * 2.3 + 0.4) * 0.12, -0.31 + c * 0.035, Math.cos(c * 2.3 + 0.4) * 0.12).applyMatrix4(M); loot.add(k, P.x, P.y, P.z, 0, c * 1.3, 0.2, big ? 0.36 : 0.4); } }
          a.pet.anchor('top', P); ct.set(i, w ? 0 : g.bag[i], P.x, P.y + 0.36, P.z, dt); if (g.mudIn[i] && Math.random() < dt * 7) V.sparks.drops(p.x, 0.1, p.z, 2, '#6b4e3b', { v: 1, up: 1.8, s: 0.1, life: 0.4, r: 0.3 });
        });
        loot.end(); aura.end(); const L = [];
        for (let i = fly.length - 1; i >= 0; i--) { const f = fly[i]; f.t += dt; const u = f.t / 0.75; if (u >= 1) { fly.splice(i, 1); continue; } if (u < 0) continue; card(f.p, Q); const e = u * u * (3 - 2 * u), r = Math.sin(u * Math.PI); L.push({ x: V.U.lerp(f.x, Q.x, e) + Math.cos(f.a) * r * 0.5, y: V.U.lerp(f.y, Q.y, e) + r * 1.5, z: V.U.lerp(f.z, Q.z, e), k: 1, a: 1 - 0.72 * e }); } coins.draw(L, t); // 存進去的金幣飛到計分卡
      },
      dispose() { V.stage.dir.lift = 0; V.park.show(true); for (const o of [bay, loot, aura, bk, ct]) { V.root.remove(o.g); o.dispose(); } V.root.remove(coins.g); coins.dispose?.(); for (let i = 0; i < n; i++) { const a = V.actor(i); if (a) { a.ext = null; a.lift = 0; } } },
    };
  },
  preview(V) { // 選單：整座海灣，潮水一直來來去去
    const MR = V.MR; if (!MR?.Bay) return null; V.park.show(false); const bay = new MR.Bay(9), loot = new MR.Loot(24), aura = new MR.Aura(12); V.root.add(bay.g, loot.g, aura.g);
    const IT = [['shell', -6.2, -1.4], ['shell', -1.8, -0.9], ['shell', 2.6, -1.8], ['shell', 6.8, -0.8], ['star', -4.2, 1.2], ['star', 0.6, 1.5], ['star', 5, 1.9], ['pearl', -6.4, 3.4], ['pearl', -1.2, 3.8], ['chest', 3.2, 4], ['pearl', 7, 4.1]], mud = [{ id: 3, x: -2, z: 2.2, r: 1.1 }]; let ph = 'low', pt = 0, line = LO;
    return {
      update(dt, t) { pt += dt; if (ph === 'low' && pt > 4) { ph = 'warn'; pt = 0; } else if (ph === 'warn' && pt > 1.2) { ph = 'rise'; pt = 0; } else if (ph === 'rise') { line -= V1 * dt; if (line <= HI) { line = HI; ph = 'high'; pt = 0; } } else if (ph === 'high' && pt > 1.2) { ph = 'fall'; pt = 0; } else if (ph === 'fall') { const u = clamp(pt / FALL, 0, 1); line = lerp(HI, LO, u * u * (3 - 2 * u)); if (u >= 1) { ph = 'low'; pt = 0; } }
        bay.update(dt, t, { line, ph, pt, gold: false, mud }); bay.edge.g.visible = false; loot.begin(); aura.begin(); for (const [k, x, z] of IT) if (z < line) { const u = Math.min(1, (line - z) * 1.6); loot.add(k, x, 0.02, z, 0, Math.sin(t + x) * 0.2, 0, MR.SIZE[k] * 1.15 * u); if (k === 'pearl' || k === 'chest') aura.add(x, 0.03, z, u * 1.2, k === 'pearl' ? '#7fe6ff' : '#ffc23a', 0.5); } loot.end(); aura.end(); },
      dispose() { for (const o of [bay, loot, aura]) { V.root.remove(o.g); o.dispose(); } V.park.show(true); },
    };
  },
};
