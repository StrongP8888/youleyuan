// 熱氣球之旅（Les montgolfières）：側面看的橫向飛行。按住 A 點火上升、放開慢慢下降，搖桿左右微調，順著風撿從右邊飄進來的金幣。
// 模擬裡的座標：x 是畫面左右、z 是高低（z 越小越高）。世界座標 X = x、Y = SKY − z、Z = 0（一個直立的平面）。
// 氣球不往前跑，是整個世界用 g.v 的速度往左捲；g.sky 裡的東西（金幣、金環、烏雲、雁群、上升氣流、樹梢與山頂）跟著捲。
import { makeGame } from '../core/game.js';
import { clamp, lerp, TAU } from '../core/util.js';

const hyp = Math.hypot, SKY = 8.4, HD = 5.4, LO = SKY - HD + 0.4, HI = SKY + HD - 0.4, C0 = LO + 3, C1 = HI - 2.5, MID = (C0 + C1) / 2, OUT = 19.5; // LO～HI：氣球中心飛得到的高度（LO 是籃子拖在草地上）；C0～C1：金幣線的高度——貼著地面或一直頂在最上面都撿不太到，要自己操作才有；OUT：東西從畫面右邊外面多遠進來
const HW = n => (n <= 4 ? 12.4 : n <= 6 ? 12.8 : 13.4), SIZE = n => (n <= 2 ? 1.06 : n <= 4 ? 1 : n <= 6 ? 0.9 : 0.82); // SIZE：人多氣球小一點
const WIND = 3.3, WIND2 = 4.1, UP = 4.1, DOWN = 2.9, SIDE = 2.9, WARN = 1.4, FALL = 1.9;
const GEESE = [[0, 0], [1.45, 0.95], [1.45, -0.95], [2.9, 1.9], [2.9, -1.9]]; // 雁群的人字形（跟 core/ballonkit.js 的 GEESE 一樣）
const MSG = { zap: ['觸電了！', 'danger'], goose: ['被大雁撞到！', 'danger'], tree: ['撞到樹梢！', 'danger'], hill: ['撞到山頂！', 'danger'], ring: ['穿過金環！', 'gold'] };
// 樹梢、山頂在橫向 dx 處有多高
const top = (o, dx) => { const u = Math.abs(dx) / o.w; return u >= 1 ? -9 : o.k === 'hill' ? o.h * (0.5 + 0.5 * Math.cos(u * Math.PI)) : o.h - o.w * 0.9 * (1 - Math.sqrt(1 - u * u)); };

export default {
  id: 'ballon', name: '熱氣球之旅', tag: '按住升空撿金幣', fr: 'Les montgolfières', scene: 'fete', kit: 'BL', a: 'none', secs: 60, music: 'balade', noB: true,
  time: ['golden', { az: -42, el: 30, si: 2.8, sun: '#ffd3a0', glow: [-157, 3.4], top: '#3f78c8', mid: '#86a6e0', hor: '#ffd9a0', gnd: '#b79a62', env: 0.6, fog: '#f6c690', fd: 0.0042, rim: '#ffd9a0', ri: 0.55, ex: 0.97 }], // 太陽畫在左後方的山邊，照亮氣球的光從鏡頭左前方來，毛孩和條紋才不會背光
  how: '按住 A 升空、放開下降，順著風撿金幣', keys: ['點火', '按住上升，放開下降'], stick: '左右微調',
  legend: [['coin', '撿金幣'], ['goldring', '穿金環 +3'], ['stormcloud', '觸電 −2'], ['wind', '上升氣流']],
  clockAt: 'right', sayAt: 'left',
  arena: () => ({ shape: 'none' }), lineup: { shape: 'rect', hw: 8, hd: 4.8, floor: 'stone', edge: 'fence' },
  cam: () => ({ p: [0, 7.6, 32], l: [0, 8.1, 0], f: 34, focus: 32, range: 120, dof: 0.35 }),
  cam0: () => ({ p: [-5, 5.2, 25], l: [-1.5, 9, 0], f: 34, focus: 23, range: 120, dof: 0.35 }),
  awards: [{ k: 'ring', t: '王牌飛行員', w: v => `穿過 ${v} 個金環`, min: 3 }, { k: 'zap', t: '避雷針', w: v => `被雷電到 ${v} 次`, min: 3 }],
  ev: {
    blburn(e, H) { H.play('burner', { v: 0.35 }); }, blcoin(e, H) { H.play(e.v >= 5 ? 'coin5' : 'coin', { p: 1 + Math.min(e.c, 10) * 0.06, v: 0.8 }); H.fx(e.p, 'coin'); },
    blring(e, H) { H.play('ringpass'); H.fx(e.p, 'good', '金環 +' + e.v); }, blzap(e, H) { H.play('thunder'); H.fx(e.p, 'hit', '觸電'); H.shake(0.22); }, blgoose(e, H) { H.play('honk'); H.fx(e.p, 'hit', '嘎！'); },
    bltree(e, H) { H.play('boing'); H.fx(e.p, 'hit', '彈起來'); }, blwarn(e, H) { H.play(e.kind === 'geese' ? 'honk' : 'tick', { v: 0.35 }); }, blthermal(e, H) { H.play('thermal'); H.fx(e.p, 'tap', '上升氣流'); }, blbump(e, H) { H.play('rim', { v: 0.35, p: 0.8 }); H.fx(e.p, 'tap'); H.fx(e.q, 'tap'); },
  },
  make(env) {
    const STACK = env.ps.length <= 2 ? 1 : 2; // 人多的時候金幣是一疊兩枚（三、四個人是一半的隊伍）：每隻氣球只拿最上面那一枚，飛在後面的人也有份
    const n = env.ps.length, r = env.rng, mod = this, hw = HW(n), S = SIZE(n); let g, sim, st;
    const pick = L => L[Math.floor(r() * L.length)], Y = p => SKY - p.z, shuf = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    const near = (p, x, y) => { const dx = x - p.x, dy = y - Y(p); return Math.min(hyp(dx, dy - 1.1 * S) - 1.32 * S, hyp(dx, dy + 1.15 * S) - 0.95 * S); }; // 離氣球表面多遠（上面是球、下面是籃子和毛孩）
    // ───── 把東西擺到右邊外面：dx 是比進場線再往右多少 ─────
    const add = (k, dx, y, o = {}) => { const q = { id: st.n++, k, x: OUT + dx, y, y0: y, t: 0, gid: 0, v: 0, ph: r() * TAU, c: 1, got: [], ...o }; g.sky.push(q); return q; };
    const coins = (dx, c, f, o = {}) => { const gid = st.n++, sk = n === 3 || n === 4 ? (r() < 0.5 ? 2 : 1) : STACK; for (let i = 0; i < c; i++) { const [y, k] = f(i / Math.max(1, c - 1), i); add(k || 'coin', dx + i * 1.4, clamp(y, C0, HI + 1.2), { gid, c: k === 'big' ? 1 : sk, ...o }); } return gid; };
    const SHAPES = {
      arc: (dx, y) => { const s = y > MID + 1 ? -1 : y < MID - 1 ? 1 : pick([1, -1]), h = 1.3 + r() * 0.7, c = 5; coins(dx, c, u => [y - s * h * 0.4 + s * h * Math.sin(u * Math.PI)]); },
      wave: (dx, y) => { const a = 0.8 + r() * 0.5, f = 1 + r() * 0.5, h = r() * TAU; coins(dx, 5 + Math.floor(r() * 2), u => [y + a * Math.sin(u * f * TAU + h)]); },
      diag: (dx, y) => { const s = (y > MID ? -1 : 1) * (1.4 + r() * 0.8); coins(dx, 4 + Math.floor(r() * 2), u => [y + s * (u * 2 - 1) * 0.9]); },
      row: (dx, y) => { const c = 4 + Math.floor(r() * 2), b = r() < 0.16 ? Math.floor(c / 2) : -1; coins(dx, c, (u, i) => [y, i === b ? 'big' : '']); },
    };
    const LANES = [C0 + 0.5, MID, C1], shape = (dx, y) => SHAPES[pick(['arc', 'wave', 'diag', 'row'])](dx, y + (r() - 0.5) * 0.9);
    const cloud = (dx, y) => add('cloud', dx, y, { v: 0.25, cd: 0 }), ring = (dx, y) => { y = clamp(y, C0, C1 + 0.4); add('ring', dx, y); if (r() < 0.6) coins(dx + 1.6, 4, () => [y]); };
    const tree = dx => { const k = pick(['poplar', 'poplar', 'oak', 'hill']); return add(k, dx, 0, k === 'poplar' ? { w: 1.5, h: 5 + r() * 1.5 } : k === 'oak' ? { w: 2.3, h: 4.4 + r() * 0.9 } : { w: 6.4, h: 4.6 + r() * 0.8 }); };
    function scene() { // 一段路：大約 9～11 單位長，回傳多長
      const u = r(), many = n > 6, two = n > 2;
      if (u < 0.2 && g.seg > 1) { coins(1, 4, (q, i) => [HI - 0.2, i === 2 ? 'big' : 'coin']); cloud(3 + r(), HI - 3); if (many) cloud(-1, HI - 2.6); coins(0.5, 5, () => [C0 + 0.3]); if (r() < 0.4) SHAPES.row(1, MID); return 10; } // 高低抉擇：上面有大金幣但是有烏雲，下面安全但是少
      if (u < 0.35) { const o = tree(2.5); coins(-0.4, 5, q => [o.h + 1 + 1.3 * Math.sin(q * Math.PI)]); if (two) shape(0, C1); return 10; } // 樹梢上面一道弧線
      if (u < 0.5) { add('thermal', 1.5, 0, { w: 1.5 }); coins(1.2, 3, (q, i) => [HI - 0.4, i === 1 ? 'big' : 'coin']); if (two) shape(0.5, C0 + 0.6); if (many) coins(5, 4, () => [MID]); return 10; } // 上升氣流：搭順風車到最高
      if (u < 0.68) { const y = pick([C0 + 0.8, MID, C1]); ring(2, y); if (two) shape(1, y > MID ? C0 + 0.4 : C1); return 9; }
      const L = shuf([0, 1, 2]), c = many ? 3 : two ? 2 : 1 + (r() < 0.4 ? 1 : 0); for (let i = 0; i < c; i++) shape(r() * 2.5, LANES[L[i]]); if (c < 3 && r() < 0.45 && g.seg > 1) cloud(3 + r() * 3, LANES[L[2]] + (r() - 0.5)); return 9.5;
    }
    const edges = L => { if (r() < 0.45) tree(L * (0.3 + r() * 0.6) + 3); if (r() < 0.36 && g.seg > 1) cloud(L * r(), HI + 0.7); return L; }; // 兩個極端都有代價：貼地會撞樹，頂在最上面會遇到烏雲
    // ───── 受傷 ─────
    const lose = (p, m) => { if (!st.live) return 0; m = Math.min(m, p.coins); p.coins -= m; return m; }, ok = p => g.inv[p.i] <= 0, hurt = (p, k, t = 1.7) => { g.inv[p.i] = t; g.msg[p.i] = [k, 1.4]; g.combo[p.i] = 0; };
    const gain = (p, o, v, ev) => { const i = p.i; if (st.fin) v *= 2; if (st.live) { p.coins += v; p.got += v; } g.combo[i] = Math.min(12, g.combo[i] + 1); g.ct[i] = 0.9; sim.ev(ev, { p: i, x: o.x, y: o.y, v: st.live ? v : 0, c: g.combo[i], kind: o.k, fall: o.fall ? 1 : 0 }); };
    function touch(p, o) { // 這一格氣球 p 碰到 o 了嗎。回傳 true＝o 被吃掉
      const i = p.i, y = Y(p);
      if (o.k === 'coin' || o.k === 'big') { if (g.zap[i] > 0 || o.got.includes(i) || near(p, o.x, o.y) > (o.k === 'big' ? 0.4 : 0.22)) return false; gain(p, o, o.k === 'big' ? 5 : 1, 'blcoin'); o.got.push(i); return --o.c <= 0; }
      if (o.k === 'ring') { if (!o.got.includes(i) && Math.abs(o.x - p.x) < 0.35 && Math.abs(o.y - y) < 1.45 && g.zap[i] <= 0) { o.got.push(i); if (st.live) g.ring[i]++; g.msg[i] = ['ring', 1]; gain(p, o, 3, 'blring'); } return false; }
      if (o.k === 'thermal') { if (Math.abs(o.x - p.x) < o.w && y > LO + 0.5) { /* 籃子還拖在草地上就吹不起來：要先自己點火離地 */ g.lift[i] = 0.12; if (!o.got.includes(i)) { o.got.push(i); sim.ev('blthermal', { p: i, x: o.x }); } } return false; }
      if (!ok(p)) return false;
      if (o.k === 'cloud') { if (o.cd <= 0 && near(p, o.x, o.y) < 0.75) { o.cd = 0.9; g.zap[i] = 0.95; g.heat[i] = 0; p.vz = 1; if (st.live) g.zaps[i]++; hurt(p, 'zap', 2.2); sim.ev('blzap', { p: i, x: o.x, y: o.y, n: lose(p, 2) }); } return false; }
      if (o.k === 'geese') { if (!o.got.includes(i)) for (const [gx, gy] of GEESE) if (near(p, o.x + gx, o.y + gy) < 0.25) { o.got.push(i); p.vx = -6; g.knock[i] = 0.5; hurt(p, 'goose'); sim.ev('blgoose', { p: i, x: p.x, y, n: lose(p, 1) }); break; } return false; }
      const h = top(o, p.x - o.x); if (y - 1.95 * S < h) { p.vz = -5; p.z -= Math.max(0, h - y + 1.95 * S) * 0.5; hurt(p, o.k === 'hill' ? 'hill' : 'tree'); sim.ev('bltree', { p: i, x: p.x, y: y - 1.9 * S, n: lose(p, 1), kind: o.k, o: o.id }); } return false;
    }
    function tick(dt) {
      g.t += dt; g.f++; g.v = lerp(g.v, st.fin && st.live ? WIND2 : WIND, Math.min(1, dt * 1.5)); g.scroll += g.v * dt; g.next -= g.v * dt; if (g.next <= 0 && !g.over) { g.next = edges(scene()) / (g.dens * (st.fin ? 0.62 : 1)); g.seg++; }
      g.gs -= dt; if (g.gs <= 0 && st.live && !g.over) { g.gs = 9 + r() * 5; const y = LO + 2 + r() * (HI - LO - 2.5); g.warn.push({ t: WARN, y, k: 'geese' }); sim.ev('blwarn', { y, kind: 'geese' }); }
      for (const w of g.warn) if ((w.t -= dt) <= 0) add('geese', -1.5, w.y, { v: -5.6 }); if (g.warn.length) g.warn = g.warn.filter(w => w.t > 0);
      if (!g.over && (g.rain -= dt) <= 0) { g.rain = (st.fin ? 2.4 : 5.4) * (0.7 + r() * 0.6) / (0.2 + n * 0.3); const q = add('coin', 0, HI + 4.6, { fall: 1 }); q.x = (r() * 2 - 1) * hw + 2; if (n > 1 && r() < 0.5) { let w = null, m = 1e9; for (let k = 0; k < n; k++) { const p = st.ps[(k + g.f) % n]; if (g.t - g.act[p.i] < 3 && p.coins < m) { m = p.coins; w = p; } } if (w) q.x = clamp(w.x + 4 + (r() - 0.5) * 3, -hw + 1, hw + 2); } } // 掛著小降落傘的金幣：整片天空都會掉，飛在後面的人也有得撿，有一半會掉在金幣最少、而且最近 3 秒有在操作的那個人前面；黃金時間變成金幣雨
      for (const o of g.sky) { o.t += dt; o.x -= (o.fall ? 1.1 : g.v - (o.v || 0)) * dt; if (o.fall) o.y -= FALL * dt; if (o.cd > 0) o.cd -= dt; if (o.k === 'cloud') o.y = o.y0 + 0.35 * Math.sin(o.t * 1.1 + o.ph); if (o.x < -OUT - (o.w || 0) - 3 || (o.fall && o.y < 1.6)) o.dead = 1; }
      for (let i = 0; i < n; i++) { for (const k of ['zap', 'inv', 'knock', 'lift']) g[k][i] = Math.max(0, g[k][i] - dt); if ((g.ct[i] -= dt) <= 0) g.combo[i] = 0; if (g.msg[i] && (g.msg[i][1] -= dt) <= 0) g.msg[i] = null; }
      // 互撞：輕輕彈開。每格輪流從不同的人、不同的一對開始算
      for (let a = 0; a < n; a++) for (let c = a + 1; c < n; c++) { const p = st.ps[(a + g.f) % n], q = st.ps[(c + g.f) % n], dx = q.x - p.x, dy = Y(q) - Y(p), d = hyp(dx, dy * 0.8), R = 2.25 * S; if (d >= R) continue; const nx = d > 1e-3 ? dx / d : 1, ny = d > 1e-3 ? (dy * 0.8) / d : 0, w = (R - d) * 14 * dt; p.vx -= nx * w * 2.4; q.vx += nx * w * 2.4; p.vz += ny * w * 1.6; q.vz -= ny * w * 1.6; const key = Math.min(p.i, q.i) * 8 + Math.max(p.i, q.i); if ((g.bp[key] || 0) < g.t) sim.ev('blbump', { p: p.i, q: q.i, x: (p.x + q.x) / 2, y: (Y(p) + Y(q)) / 2 + S }); g.bp[key] = g.t + 1.2; }
      for (const o of g.sky) if (!o.dead && Math.abs(o.x) < hw + 6) for (let k = 0; k < n; k++) if (touch(st.ps[(k + g.f) % n], o)) { o.dead = 1; break; }
      g.sky = g.sky.filter(o => !o.dead);
    }
    // ───── 電腦：挑前面一串最值得的，算好高度提早點火；會躲烏雲、樹梢，技術差的反應慢 ─────
    function think(p, b) {
      let best = null, bs = 0.3; const y = Y(p); for (const o of g.sky) {
        if (o.k !== 'coin' && o.k !== 'big' && o.k !== 'ring' || o.x > 18.5) continue; const ta = (o.x - p.x) / (o.fall ? 1.1 : g.v); if (ta < 0.15 || ta > 3.6 || o.got.includes(p.i)) continue; const oy = o.fall ? o.y - FALL * ta : o.y; if (oy < LO) continue; const dy = Math.abs(oy - y), reach = dy / 3.3 - 0.35; if (reach > ta) continue;
        let v = o.k === 'big' ? 5 : o.k === 'ring' ? 4 : 1; if (o.gid) for (const q of g.sky) if (q.gid === o.gid && q !== o && q.x > o.x) v += q.k === 'big' ? 4 : 0.7; for (const q of g.sky) if (q.k === 'cloud' && Math.abs(q.x - o.x) < 2.6 && Math.abs(q.y - oy) < 3) v *= 1 - 0.65 * b.care;
        for (const q of st.ps) if (q !== p && Math.abs(q.x - p.x) < 9 && q.x > p.x - 1 && q.bot && Math.abs(q.bot.ty - oy) < 1.7) v *= 0.55; const s = (v * (0.7 + r() * 0.6)) / (1.3 + ta * 0.7 + dy * 0.12); if (s > bs) { bs = s; best = o; }
      } return best;
    }
    function bot(p, dt, pre) {
      const I = p.in, b = (p.bot ||= { skill: 0.05 + r() * 0.92, care: 0.35 + r() * 0.65, t: r() * 0.6, ty: SKY, id: 0, gid: 0, px: (r() * 1.5 - 0.75) * hw, er: 0, on: false, rt: 0 }), y = Y(p); b.t -= dt; b.rt -= dt; I.x = I.y = 0;
      let o = g.sky.find(q => q.id === b.id && q.x > p.x - 0.4 && !q.got.includes(p.i)); if (!o && b.gid) { let m = 1e9; for (const q of g.sky) if (q.gid === b.gid && !q.got.includes(p.i) && q.x > p.x - 0.2 && q.x < m) { m = q.x; o = q; } if (o) b.id = o.id; }
      if (!o || b.t <= 0) { b.t = 0.9 + r() * 0.8 + (1 - b.skill) * 0.8; const q = think(p, b); if (q) { o = q; b.id = q.id; b.gid = q.gid; } b.er = (r() - 0.5) * (1.05 - b.skill) * 4.6; if (r() < 0.25) b.px = clamp(b.px + (r() - 0.5) * 9, -hw + 1.5, hw - 2.5); }
      let ty = o ? (o.fall ? o.y - FALL * Math.max(0, (o.x - p.x) / 1.1) * 0.5 : o.y) + (o.k === 'ring' ? 0 : -0.4 * S) + b.er * (o.k === 'ring' ? 0.45 : 0.6) : SKY + Math.sin(g.t * 0.5 + p.i * 2) * 2; let tx = b.px;
      if (o?.fall) tx = o.x - 0.5; /* 躲：前面一小段路會撞到的東西 */ const see = 0.5 + b.skill * 1.3; for (const q of g.sky) { const d = (q.x - p.x) / (g.v - (q.v || 0)); if (d < -0.5 || d > see) continue; if (q.k === 'cloud' && Math.abs(q.y - ty) < 2.9 * S + 0.6 && r() < 0.9) ty = q.y + (y > q.y && q.y < HI - 2.6 ? 1 : -1) * (3.3 * S + 0.6) * b.care; else if (q.h && ty - 2.2 * S < q.h) ty = q.h + 2.4 * S; else if (q.k === 'geese' && Math.abs(q.y - ty) < 2.6) ty = q.y + (y > q.y ? 3 : -3); }
      b.ty = ty = clamp(ty, LO, HI); if (b.rt <= 0) { b.rt = 0.03 + (1 - b.skill) * 0.16; b.on = y - p.vz * (0.2 + 0.2 * b.skill) < ty - 0.05; } /* 估一下慣性會再飄多遠 */ I.a = b.on; if (pre) I.a = y + -p.vz * 0.3 < SKY + Math.sin(g.t * 0.9 + p.i * 1.9) * 1.8; const ex = tx - p.x; I.x = Math.abs(ex) > 0.5 ? clamp(ex / 2.5, -1, 1) * 0.85 : 0;
    }
    const game = makeGame(env, mod, { shape: 'rect', hw, hd: HD, edge: 'wall', a: 'none', ghost: true, items: false, boxes: 0 }, {
      init(s) {
        sim = s; st = s.st; const z = () => st.ps.map(() => 0), X = shuf(st.ps.map((_, i) => (n === 1 ? -3 : -hw * 0.55 + (i * hw * 0.95) / (n - 1)))); st.ps.forEach((p, i) => { p.x = p.sx = X[i]; p.z = p.sz = (r() - 0.5) * 4; }); // 誰站前面用抽的
        g = { t: 0, f: 0, n, S, v: WIND, scroll: 0, sky: [], warn: [], next: 2, seg: 0, gs: 7, rain: 0, dens: n <= 2 ? 0.46 : n <= 3 ? 0.36 : n <= 4 ? 0.4 : n <= 6 ? 0.44 : 0.44, zap: z(), inv: z(), knock: z(), lift: z(), heat: z(), combo: z(), ct: z(), ring: z(), zaps: z(), msg: st.ps.map(() => null), bp: {}, bots: [], botF: -1, burn: z(), act: st.ps.map(() => -9), was: z(), over: false }; return g;
      },
      start() { for (const k of ['ring', 'zaps', 'zap', 'inv']) g[k].fill(0); g.sky = g.sky.filter(o => o.x > hw - 1); g.gs = 7 + r() * 3; },
      warm: dt => tick(dt), update: dt => tick(dt), end() { g.over = true; },
      bot(p, dt, pre) { if (g.botF !== g.f) { g.botF = g.f; const L = g.bots; g.bots = []; for (let k = 0; k < L.length; k++) bot(L[(k + g.f) % L.length], dt, pre); } g.bots.push(p); }, // 主機照座位順序叫電腦：改成每格輪流從不同的人先想，後面的座位才不會吃虧
      hud: () => ({ say: st.live && st.t < 3.5 ? '按住 A 升空，放開下降！' : st.fin && st.live && st.secs - st.t > 12 ? '黃金時間！金幣 ×2' : '', tone: st.fin ? 'gold' : '', extra: st.ps.map(p => (g.ring[p.i] ? `金環 ${g.ring[p.i]}` : '')) }),
      pad(p) { const m = g.msg[p.i], M = m && MSG[m[0]], y = Y(p); let w = ''; if (!M) for (const o of g.sky) { const d = (o.x - p.x) / g.v; if (d > 0 && d < 1.5) { if (o.k === 'cloud' && Math.abs(o.y - y) < 2.8) w = '前面有烏雲！'; else if (o.h && y - 2.4 * S < o.h) w = '太低了，快點火！'; } } return { a: '點火', ai: 'burner', pic: g.zap[p.i] > 0 ? 'stormcloud' : 'hotair', note: M ? M[0] : w || (st.fin ? '金幣 ×2！' : p.in.a ? '上升中…' : '按住點火升空'), tone: M ? M[1] : w ? 'warn' : st.fin ? 'gold' : '' }; },
      score: () => ({ ring: g.ring.slice(), zap: g.zaps.slice() }),
      on: {
        act: () => true,
        move(p, dt, ctl, ix) { // 熱氣球的手感：火要一下子才熱起來（heat），熱了才往上推；放開之後還會再飄一下
          const i = p.i, on = p.in.a && g.zap[i] <= 0, a = p.in.a ? 1 : 0; if (a !== g.was[i] || Math.abs(ix) > 0.3) g.act[i] = g.t; g.was[i] = a; /* act：最近一次有操作是什麼時候（一直按著不放不算） */ g.heat[i] = clamp(g.heat[i] + (on ? dt / 0.16 : -dt / 0.18), 0, 1); if (on && (g.burn[i] -= dt) <= 0) { g.burn[i] = 0.25; sim.ev('blburn', { p: i }); } else if (!on) g.burn[i] = 0;
          let vy = -p.vz; if (g.zap[i] > 0) vy = Math.max(-3.9, vy - 12 * dt); else if (g.lift[i] > 0) vy = Math.min(6, vy + 17 * dt); else { vy += lerp(-9, 11.5, g.heat[i]) * dt; if (vy > UP) vy = Math.max(UP, vy - 20 * dt); if (vy < -DOWN) vy = Math.min(-DOWN, vy + 20 * dt); } p.vz = -vy;
          const k = 1 - Math.exp(-(g.knock[i] > 0 ? 1.5 : 3.6) * dt); p.vx += ((g.zap[i] > 0 || g.knock[i] > 0 ? 0 : Math.abs(ix) > 0.05 ? ix * SIDE : clamp((p.sx - p.x) * 0.25, -0.8, 0.8)) - p.vx) * k; return true; // 沒推搖桿：慢慢飄回自己原來的位置，被撞到後面的新手才不會一直卡在最左邊
        },
      },
    });
    return game;
  },
  // ───── 畫面 ─────
  view(V, game) {
    const BL = V.BL; if (!BL?.Balloon) return null; const st = game.st, g = st.g, n = st.ps.length, S = g.S, U = V.U, col = st.ps.map((_, i) => V.colorOf(i)), land = BL.land(V.stage), air = new BL.Air(), B = col.map(c => new BL.Balloon(c, S)); V.park.show(false); V.root.add(land.g, air.g, ...B.map(b => b.g)); V.stage.shade(0, 5, -9, 27);
    const EXT = B.map(b => ({ x: 0, y: b.seatY, z: BL.SEAT.z, yaw: 0.45, scale: 1, speed: 0, dash: 0, lean: 0, ring: false })), acc = col.map(() => [0, 0]), joy = col.map(() => 0), sad = col.map(() => 0), wob = new Map(), bolts = [], born = new Map(), shadows = new Map(), LIFT = 3.15 * S;
    const cast = (pet, on) => pet.g.traverse(m => { if (!m.isMesh) return; if (!on) { if (m.castShadow) { shadows.set(m, 1); m.castShadow = false; } } else if (shadows.has(m)) m.castShadow = true; }), pop = (x, y, text, tone) => V.pop(x + 1.75 * S, y, 0.8, text, tone) /* 跳在氣球右邊，不要蓋住名牌 */;
    return {
      update(s, dt, ph, evs) {
        const t = V.time(); for (const e of evs || []) {
          const p = e.p != null ? s.ps[e.p] : null, y = p ? SKY - p.z : 0;
          if (e.k === 'blcoin') { V.sparks.coin(e.x, e.y, 0.3, e.v || 1); acc[e.p][0] += e.v; if (acc[e.p][1] <= 0) acc[e.p][1] = 0.5; if (e.v >= 5) joy[e.p] = 0.9; }
          else if (e.k === 'blring') { joy[e.p] = 1.1; if (e.v) pop(p.x, y + 2.1 * S, '+' + e.v, 'big'); V.sparks.stars?.(e.x, y, 0.4, 12, '#fff0a0'); V.fx.confetti(e.x, y, 0.4, 22, 2, { up: 1, d: 1 }); }
          else if (e.k === 'blzap') { sad[e.p] = 1.2; bolts.push({ x: (e.x + p.x) / 2, y: (e.y + y + 2 * S) / 2, t: 0 }); V.stage.flash(0.12, [1, 0.97, 0.8]); V.sparks.hit(p.x, y + 1.4 * S, 1.2, '#ffd62e', 1); V.sparks.poof(p.x, y + 0.6, 1); pop(p.x, y + 2.1 * S, e.n ? `觸電 −${e.n}` : '觸電！', 'bad'); }
          else if (e.k === 'blgoose') { sad[e.p] = 0.9; B[e.p].puff(1); V.fx.confetti(p.x, y + 0.6, 0.6, 16, 1.4, { up: 1.1, d: 0.6, c: ['#ffffff', '#e8ecf4', '#c9ccd8'] }); pop(p.x, y + 2.1 * S, e.n ? `嘎！−${e.n}` : '嘎！', 'bad'); }
          else if (e.k === 'bltree') { sad[e.p] = 0.8; B[e.p].puff(-1.2); wob.set(e.o, 1); V.fx.confetti(e.x, e.y, 0.6, 18, 1.6, { up: 1.2, d: 0.8, c: ['#4fb83f', '#a4dc4a', '#2f9a3a'] }); pop(p.x, y + 2.1 * S, e.n ? `彈！−${e.n}` : '彈！', 'bad'); }
          else if (e.k === 'blbump') { B[e.p].puff(0.8); B[e.q].puff(0.8); }
          else if (e.k === 'blthermal') joy[e.p] = 0.8;
        }
        acc.forEach((a, i) => { if (a[1] > 0 && (a[1] -= dt) <= 0) { if (a[0]) pop(s.ps[i].x, SKY - s.ps[i].z + 2.1 * S, '+' + a[0], a[0] >= 8 ? 'big' : ''); a[0] = 0; } });
        s.ps.forEach((p, i) => {
          const a = V.actor(i), b = B[i], E = EXT[i], z = s.g.zap[i]; if (!a) return; if (a.pet.g.parent !== b.body) { b.body.add(a.pet.g); cast(a.pet, false); } joy[i] = Math.max(0, joy[i] - dt); sad[i] = Math.max(0, sad[i] - dt);
          b.pose(dt, t, { x: p.x, y: SKY - p.z, z: (i % 2) * -0.5, heat: s.g.heat[i], tilt: -p.vx * 0.05, zap: z, ph: i * 1.7 }); E.yaw = 0.45 + 0.12 * Math.sin(t * 0.7 + i); E.stun = z > 0 ? 'shock' : null; E.stunT = 0.95 - z; E.y = b.seatY - (z > 0 ? 0.4 : 0); if (ph !== 'outro') { E.mood = z > 0 ? null : joy[i] > 0 ? 'cheer' : sad[i] > 0 ? 'sad' : null; } else delete E.mood; a.ext = E; a.ring.g.visible = false; a.lift = LIFT;
        });
        air.begin(t); for (const o of s.g.sky) {
          let k = born.get(o.id) ?? (o.x > 17 ? 1 : 0); k = Math.min(1, k + dt * 4); born.set(o.id, k); let w = wob.get(o.id) || 0; if (w) { w = Math.max(0, w - dt * 1.6); wob.set(o.id, w); }
          if (o.fall) air.chute(o.x, o.y, o.ph); else if (o.k === 'coin' || o.k === 'big') air.coin(o.x, o.y + 0.08 * Math.sin(t * 2.6 + o.x * 0.6), o.k, o.x * 0.35, k * 1.2, o.c);
          else if (o.k === 'ring') air.put('ring', o.x, o.y, 0, 0, 0.95 + 0.1 * Math.sin(t * 1.4 + o.ph), 0); else if (o.k === 'cloud') air.put('storm', o.x, o.y, 0.1, 0, 0.12 * Math.sin(t * 1.7 + o.ph), o.cd > 0 ? 0.14 * Math.sin(t * 50) : 0.03 * Math.sin(t * 9), 1 + 0.04 * Math.sin(t * 5 + o.ph));
          else if (o.k === 'geese') GEESE.forEach(([x, y], j) => air.goose(o.x + x, o.y + y, j * 1.3)); else if (o.k === 'thermal') air.thermal(o.x, o.w); else if (o.h) air.put(o.k, o.x, 0, 0, 0, 0, (o.k === 'hill' ? 0.01 : 0.03) * Math.sin(t * 1.5 + o.ph) + w * 0.13 * Math.sin(w * 22), 1, o.h / (o.k === 'poplar' ? 6 : 5));
        }
        for (const w of s.g.warn) if (Math.sin(w.t * 13) > -0.45) air.put('warn', 15.6, w.y, 1, 0, 0, 0, 0.95 + 0.1 * Math.sin(w.t * 13)); // 雁群要來了：畫面右邊、牠們會飛過的高度亮一塊牌子
        for (const q of bolts) { q.t += dt; if (Math.sin(q.t * 70) > -0.5) air.put('bolt', q.x, q.y, 1.2, 0, 0, 0.1, 2.6); } for (let i = bolts.length - 1; i >= 0; i--) if (bolts[i].t > 0.28) bolts.splice(i, 1); air.end(); if (born.size > 300) for (const id of born.keys()) if (!s.g.sky.some(o => o.id === id)) { born.delete(id); wob.delete(id); }
        land.update(dt, t, s.g.scroll);
      },
      dispose() { st.ps.forEach((p, i) => { const a = V.actor(i); if (a) { cast(a.pet, true); a.lift = 0; a.home(); a.ring.g.visible = a.on; } }); V.root.remove(land.g, air.g, ...B.map(b => b.g)); air.dispose(); for (const b of B) b.dispose(); V.park.show(true); },
    };
  },
  preview(V) { // 選單：四顆氣球在小鎮廣場上空起起落落，繞著一圈金幣和一個大金環
    const BL = V.BL; if (!BL?.Balloon) return null; const S = 1.5, B = [0, 1, 2, 3].map(i => new BL.Balloon(V.colorOf(i), S)), air = new BL.Air(), X = [[-7.5, 1], [-2.4, 4.5], [3, 1.5], [8.2, 4]]; V.root.add(air.g, ...B.map(b => b.g));
    return {
      update(dt, t) { B.forEach((b, i) => { const a = t * 0.8 + i * 1.7, v = Math.cos(a); b.pose(dt, t, { x: X[i][0] + Math.sin(t * 0.3 + i) * 0.6, y: 6.4 + Math.sin(a) * 1.6, z: X[i][1], heat: v > 0.1 ? 1 : 0, tilt: 0.05 * Math.sin(t * 0.6 + i), zap: 0, ph: i }); }); air.begin(t); for (let i = 0; i < 9; i++) air.coin(-10 + i * 2.5, 3.2 + 1.3 * Math.sin(i * 0.8 - t * 1.4), i === 4 ? 'big' : 'coin', i, 1.7); B.forEach((b, i) => { for (let j = 0; j < 3; j++) air.put(j === 1 ? 'big' : 'coin', b.g.position.x + (j - 1) * 0.55, b.g.position.y - 1.35 + (j === 1 ? 0.25 : 0), b.g.position.z - 7, 0, 0.3 * (j - 1), 0, 1.15); }); air.end(); air.g.position.z = 7; },
      dispose() { V.root.remove(air.g, ...B.map(b => b.g)); air.dispose(); for (const b of B) b.dispose(); },
    };
  },
};
