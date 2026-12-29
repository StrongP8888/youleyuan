// 忍者捉迷藏（忍者かくれんぼ）：月夜的忍者屋敷，全場的小忍者長得一模一樣——有些是玩家，大部分是假人，連自己是哪一個都要推搖桿找。
// 撿金幣（假人也會撿走）、找出誰是真人，一刀砍下去：砍到真人他現形、他的 3 枚直接給你再 +3；砍到假人只剩一截木頭（変わり身の術），換你現形 2.5 秒、−1。
// 每隔十幾秒「月が雲に隠れた」，暗下來的那一下全部的人重新洗牌。最後 15 秒場中央出現巻物，拿著的人每秒 +1，但是頭上會發金光。
// 最重要的規矩：不能洩漏誰是真人。真人和假人放在同一個陣列 g.b（前 n 個是玩家），走路、揮刀、撿金幣、互相推擠都走同一段程式、丟同一種事件，畫面只看 g.b。
// 所以這個檔不用模擬內建的金幣、衝刺和衝撞（那些只有玩家會有特效）；加減金幣也直接改 p.coins，不丟 give／drop／hit 事件。
import { makeGame } from '../core/game.js';

const hyp = Math.hypot, PI = Math.PI, TAU = PI * 2, SIZE = n => (n <= 4 ? { hw: 8.5, hd: 5.4 } : n <= 6 ? { hw: 9.5, hd: 5.8 } : { hw: 10.5, hd: 6.2 });
const WALK = 3, RUN = 3.6, ACC = 20, BODY = 0.42, EDGE = 0.45 * 0.9; // 走路的速度（全部的公仔都一樣，不管搖桿推多深）、現形的人跑的速度、加速度、公仔的半徑、離牆多遠
const LUNGE = 0.25, SWING = 0.44, DASH = 1.1 / LUNGE, REACH = 1.2, CONE = 1.15, CD = 1.6; // 斬：突進幾秒、整個動作幾秒、突進速度、打得到多遠、左右幾弧度、冷卻
const STUN = 1.4, SHOWN = 2.5, LOGT = 1.5, STEAL = 3, PAY = 3, FINE = 1, OPEN = 1.3, CLOUD = 1.5; // 被砍暈多久、砍到木頭現形多久、木頭留多久、被砍掉幾枚、再加幾枚、砍到木頭扣幾枚、開場洗牌、月亮被遮住多久
const LAMPS = [[-0.56, -0.38], [0.5, -0.52], [-0.4, 0.5], [0.6, 0.4]], LR = 0.56; // 石燈籠（障礙物）的位置，乘上場地的半寬半深；半徑
const wrap = a => { a = (a + PI) % TAU; if (a < 0) a += TAU; return a - PI; };

export default {
  id: 'ninja', name: '忍者捉迷藏', tag: '找出誰是真人', jp: '忍者かくれんぼ', scene: 'matsuri', kit: 'NJ', a: 'none', secs: 60, music: 'shinobi', noB: true, noDust: true, pops: false, sayAt: 'left', clockAt: 'right', endShow: 4.4, // endShow：時間到之後留 4.4 秒對答案
  time: ['night', { az: -38, el: 47, sun: '#f0ecff', si: 2.9, mid: '#2f3f95', hor: '#5a62c0', gnd: '#464c78', env: 0.8, rim: '#cfd6ff', ri: 0.6 }], // 月光：主光比祭典的夜晚冷一點、亮一點，深藍的公仔在白砂上輪廓才清楚
  how: '先找出哪個是你，再把真人找出來',
  keys: ['斬', '識破真人 +6，砍到木頭會現形'], stick: '推推看，哪個是你', legend: [['ninja', '哪一個是你？'], ['coin', '金幣 +1'], ['slash', `識破真人 +${STEAL + PAY}`], ['log', `砍到木頭 −${FINE}`]],
  size: SIZE, lamps: n => { const { hw, hd } = SIZE(n); return LAMPS.map(([x, z]) => [x * hw, z * hd, LR]); }, dummies: n => 8 + 2 * n, T: { LUNGE, SWING, OPEN, CLOUD },
  arena: n => { const { hw, hd } = SIZE(n); return { shape: 'rect', hw, hd, floor: 'none', edge: 'fence', clear: Array.from({ length: 9 }, (_, i) => [(i - 4) * hw * 0.3, -hd - 2.6, 2.6]) }; }, // clear：北邊是屋敷，觀眾讓開
  cam: n => { const { hw, hd } = SIZE(n), k = Math.max(hw / 10, hd / 6) * 1.02; return { p: [0, 17.8 * k, 21.4 * k], l: [0, 0, -1.25 * k], f: 32.5, focus: 28.4 * k, range: 18 * k, dof: 0.55 }; },
  lineup: { shape: 'rect', hw: 8, hd: 4.8, floor: 'stone', edge: 'fence' },
  // 聲音：真人和假人做同一件事，發出來的事件和聲音完全一樣；只有自己的手機會多震一下（mine）
  ev: {
    njpick(e, H) { H.play('coin', { p: 1.1, v: 0.55 }); if (e.p >= 0) H.fx(e.p, 'coin'); },
    njslash(e, H) { H.play('slash', { p: 0.95 + e.u * 0.12, v: 0.7 }); if (e.p >= 0) H.fx(e.p, 'tap'); },
    njopen(e, H) { H.play('poof'); H.shake(0.15); H.all('tap'); },
    njmix(e, H) { H.play('poof', { p: 1.1 }); },
    njhit(e, H) { H.play('reveal'); H.play('coin5', { v: 0.7 }); H.shake(0.25); H.fx(e.v, 'hit', e.n ? `被識破 −${e.n}` : '被識破'); H.fx(e.p, 'good', `識破了 +${e.n + PAY}`); },
    njlog(e, H) { H.play('logthud'); H.play('poof', { v: 0.7 }); H.fx(e.p, 'hit', '是木頭'); },
    njback(e, H) { H.play('poof', { p: 1.15, v: 0.6 }); if (e.p >= 0) H.fx(e.p, 'tap'); },
    njcloud(e, H) { H.play('cloudmoon'); H.all('tap'); },
    njscroll(e, H) { H.play('gold', { v: 0.8 }); },
    njtake(e, H) { H.play('crown'); H.fx(e.p, 'good', '拿到卷軸'); },
    njtick(e, H) { H.play('coin', { p: 1.35, v: 0.6 }); H.fx(e.p, 'coin'); },
    njend(e, H) { H.play('drum'); },
    njfall(e, H) { if (e.o % 3 === 0) H.play('logthud', { p: 0.9 + e.o * 0.018, v: 0.55 }); },
    njreal(e, H) { H.play('reveal', { p: 0.9 + e.o * 0.06, v: 0.75 }); H.fx(e.p, 'good', '你在這裡'); },
  },
  awards: [{ k: 'hitp', t: '火眼金睛', w: v => `識破 ${v} 個真人`, min: 3 }, { k: 'logs', t: '木頭殺手', w: v => `砍到 ${v} 截木頭`, min: 4 }],
  make(env) {
    const n = env.ps.length, mod = this, r = env.rng, { hw, hd } = SIZE(n), D = mod.dummies(n), N = n + D, lamps = mod.lamps(n); let g, sim, st, turn = 0;
    const real = i => i < n, pads = () => env.pads?.(), rnd = (a, b) => a + r() * (b - a), nin = b => b.form === 'nin';
    // ───────── 位置 ─────────
    const clear = (x, z, m) => { for (const l of lamps) if (hyp(x - l[0], z - l[1]) < l[2] + m) return false; return true; };
    const spot = (list, want = 1.5) => { let best = null, bd = -1; for (let k = 0; k < 24; k++) { const x = rnd(-hw + 0.7, hw - 0.7), z = rnd(-hd + 0.7, hd - 0.7); if (!clear(x, z, 0.5)) continue; let d = 1e9; for (const q of list) d = Math.min(d, hyp(q.x - x, q.z - z)); if (d > want) return [x, z]; if (d > bd) { bd = d; best = [x, z]; } } return best || [0, 0]; };
    const put = (b, x, z) => { b.x = x; b.z = z; b.vx = b.vz = 0; b.yaw = rnd(-PI, PI); b.w.m = ''; b.w.t = 0; b.fresh = 0; b.sw = -1; if (real(b.i)) { const p = st.ps[b.i]; Object.assign(p, { x, z, vx: 0, vz: 0, yaw: b.yaw }); } for (const q of g.b) if (q.sus) q.sus[b.i] = 0; };
    const poof = (b, k = 1) => g.pf.push([b.x, b.z, k]); // 這一格要冒煙的地方（畫面每格拿走）。真人假人都用這一個
    const mix = () => { const pos = []; for (const b of g.b) { poof(b); if (b.form !== 'nin') { b.form = 'nin'; if (real(b.i)) { const p = st.ps[b.i]; p.stun = 0; p.stunK = null; p.inv = 0; } } } for (let i = 0; i < N; i++) { const q = spot(pos, 1.7); pos.push({ x: q[0], z: q[1] }); } for (let i = N - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [pos[i], pos[j]] = [pos[j], pos[i]]; } g.b.forEach((b, i) => { put(b, pos[i].x, pos[i].z); poof(b); }); sim.ev('njmix', {}); }; // 全場洗牌：現形的、變成木頭的也一起變回來
    // 一個人換到隨機的地方，同時兩三個假人也換（掩護：看到冒煙的有好幾個，不知道哪一個才是）
    const vanish = b => { const L = [b], pool = g.b.filter(q => !real(q.i) && nin(q) && q !== b && q.sw < 0); for (let k = 2 + Math.floor(r() * 2); k > 0 && pool.length; k--) L.push(pool.splice(Math.floor(r() * pool.length), 1)[0]); for (const q of L) if (nin(q)) poof(q); b.form = 'nin'; for (const q of L) { const s = spot(g.b.filter(o => o !== q), 1.6); put(q, s[0], s[1]); poof(q); } sim.ev('njback', { p: real(b.i) ? b.i : -1 }); };
    // ───────── 走路與揮刀：真人假人同一段 ─────────
    // 搖桿只看方向、不看推多深：推半格也是同一個速度，不然慢慢走的一定是真人
    const drive = (q, b, ix, iz, dt) => {
      if (g.lock > 0) { q.vx = q.vz = 0; return; }
      if (b.sw >= 0) { const v = b.sw < LUNGE && !b.hit ? DASH : 0; q.vx = Math.sin(b.dir) * v; q.vz = Math.cos(b.dir) * v; return; }
      const m = hyp(ix, iz), v = m > 0.25 ? (b.form === 'pet' ? RUN : WALK) / m : 0, ex = ix * v - q.vx, ez = iz * v - q.vz, e = hyp(ex, ez), a = ACC * dt; if (e <= a) { q.vx = ix * v; q.vz = iz * v; } else { q.vx += (ex / e) * a; q.vz += (ez / e) * a; }
    };
    const slash = (b, q, ix, iz) => { const m = hyp(ix, iz); b.dir = m > 0.25 ? Math.atan2(ix, iz) : q.yaw; q.yaw = b.dir; b.sw = 0; b.hit = 0; b.cd = CD; sim.ev('njslash', { p: real(b.i) ? b.i : -1, u: r() }); for (const o of g.b) if (o.sus && o !== b) o.sus[b.i] += 0.22; };
    const show = (b, T, why) => { b.form = 'pet'; b.ft = T; b.why = why; b.sw = -1; poof(b, 1.2); };
    const dropScroll = b => { const s = g.scroll; if (s && s.on === b.i) { s.on = -1; s.x = b.x; s.z = b.z; s.lock = 0.7; } };
    const strike = b => { // 刀揮出去的那一小段：碰到最近的一個就算
      const p = st.ps[b.i], fx = Math.sin(b.dir), fz = Math.cos(b.dir); let v = null, bd = REACH; for (const o of g.b) { if (o === b || (o.form !== 'nin' && !(o.form === 'pet' && o.why === 'log'))) continue; const ex = o.x - b.x, ez = o.z - b.z, e = hyp(ex, ez); if (e < bd && (e < 0.3 || Math.acos(Math.max(-1, Math.min(1, (ex * fx + ez * fz) / e))) < CONE)) { bd = e; v = o; } } if (!v) return; b.hit = 1;
      if (real(v.i)) { const q = st.ps[v.i], k = Math.min(STEAL, q.coins); q.coins -= k; q.hurt++; p.coins += k + PAY; p.got += k + PAY; g.hitp[b.i]++; dropScroll(v); show(v, STUN, 'cut'); Object.assign(q, { stun: STUN + 0.1, stunK: 'dizzy', stunT: 0, vx: fx * 4, vz: fz * 4 }); for (const o of g.b) if (o.sus && o !== b) o.sus[b.i] += 0.6; sim.ev('njhit', { p: b.i, v: v.i, n: k, x: v.x, z: v.z }); }
      else { const k = Math.min(FINE, p.coins); p.coins -= k; g.logs[b.i]++; v.form = 'log'; v.ft = LOGT; v.vx = fx; v.vz = fz; poof(v, 1.2); show(b, SHOWN, 'log'); sim.ev('njlog', { p: b.i, n: k, x: v.x, z: v.z, dx: fx, dz: fz }); }
      pads();
    };
    // ───────── 腦袋：假人和補位的電腦共用同一套走法（輸出的是假的搖桿）。sty 1＝像用鍵盤的人只走八個方向 ─────────
    const near = b => { let e = 1e9; const fx = Math.sin(b.yaw), fz = Math.cos(b.yaw); for (const o of g.b) if (o !== b && o.form !== 'gone') { const ex = o.x - b.x, ez = o.z - b.z, d = hyp(ex, ez); if (d < 0.9 || (ex * fx + ez * fz) / d > 0.25) e = Math.min(e, d); } return e; };
    const coinFor = (b, far) => { let best = null, bs = 1e9; for (const c of g.c) { if (c.t < 0) continue; const e = hyp(c.x - b.x, c.z - b.z) * rnd(0.8, 1.25); let cut = 0; for (const o of g.b) if (o !== b && hyp(c.x - o.x, c.z - o.z) < e * 0.5) cut = 2; if (e < far && e + cut < bs) { bs = e + cut; best = c; } } return best; };
    const pick = b => { // 接下來做什麼
      const w = b.w, u = r(), bot = real(b.i); w.sty = r() < 0.3 ? 1 : 0; w.re = 0; w.wob = rnd(-0.25, 0.25);
      if (b.fresh < 3.2 && u < (bot ? 0.62 : 0.5)) { const a = r() < 0.6 ? 0 : r() < 0.6 ? PI / 2 : rnd(0, TAU); w.m = r() < 0.18 ? 'spin' : 'wig'; w.t = rnd(0.7, 1.7); w.a = a + (r() < 0.5 ? PI : 0); w.f = rnd(0.17, 0.36); w.k = 0; return; } // 左右推推看哪個是自己
      if (u < (bot ? 0.12 : 0.21)) { w.m = 'stop'; w.t = !bot && r() < 0.1 ? rnd(2.5, 7) : rnd(0.25, bot ? 0.8 : 1.4); return; } /* 偶爾站很久：放下手機發呆的真人才不會一眼被看出來 */ if (u < (bot ? 0.15 : 0.27)) { w.m = 'wig'; w.t = rnd(0.4, 0.9); w.a = rnd(0, TAU); w.f = rnd(0.18, 0.34); w.k = 0; return; }
      const c = r() < (bot ? 0.95 : 0.3) ? coinFor(b, bot ? 30 : 4) : null; if (c) { w.m = 'coin'; w.id = c.id; w.x = c.x; w.z = c.z; w.t = rnd(2.5, 4.5); return; }
      let bx = b.x, bz = b.z, bs = -1; for (let k = 0; k < 7; k++) { const a = rnd(0, TAU), d = rnd(1.8, 6.5), x = b.x + Math.cos(a) * d, z = b.z + Math.sin(a) * d * 0.8; if (Math.abs(x) > hw - 0.6 || Math.abs(z) > hd - 0.6 || !clear(x, z, 0.4)) continue; let e = 2.2; for (const o of g.b) if (o !== b) e = Math.min(e, hyp(o.x - x, o.z - z)); if (e > bs) { bs = e; bx = x; bz = z; } } w.x = bx; w.z = bz; /* 往比較空的地方走，不要全部擠成一團 */ w.x = Math.max(-hw + 0.6, Math.min(hw - 0.6, w.x)); w.z = Math.max(-hd + 0.6, Math.min(hd - 0.6, w.z)); w.m = 'walk'; w.t = rnd(1.2, 3.6);
    };
    const steer = (b, dt) => {
      const w = b.w; w.t -= dt; b.ix = b.iz = 0; if (w.t <= 0 || !w.m) pick(b);
      if (w.m === 'stop') return; if (w.m === 'spin') { w.a += dt * 7; b.ix = Math.cos(w.a); b.iz = Math.sin(w.a); return; } if (w.m === 'wig') { w.k += dt; const s = Math.floor(w.k / w.f) % 2 ? -1 : 1; b.ix = Math.cos(w.a) * s; b.iz = Math.sin(w.a) * s; return; }
      if (w.m === 'coin' && !g.c.some(c => c.id === w.id && c.t >= 0)) { w.t = Math.min(w.t, rnd(0.05, 0.3)); }
      w.re -= dt; if (w.re <= 0) { w.re = rnd(0.12, 0.4); let dx = w.x - b.x, dz = w.z - b.z; const d = hyp(dx, dz) || 1; if (d < 0.35 && w.m !== 'hunt') { w.t = 0; return; } dx /= d; dz /= d;
        for (const l of lamps) { const ex = b.x - l[0], ez = b.z - l[1], e = hyp(ex, ez); if (e < l[2] + 0.9 && (ex * dx + ez * dz) < 0) { const s = ex * dz - ez * dx > 0 ? 1 : -1; dx += dz * s * 0.9; dz += -dx * s * 0.9; } } // 繞過石燈籠
        const s = g.scroll; if (!real(b.i) && s && s.on < 0) { const ex = b.x - s.x, ez = b.z - s.z, e = hyp(ex, ez) || 1; if (e < 2.2) { dx += (ex / e) * 1.6; dz += (ez / e) * 1.6; } } // 假人不碰卷軸，自然地繞開
        w.d = Math.atan2(dz, dx) + w.wob * Math.min(1, d / 3) + rnd(-0.08, 0.08); if (w.sty) w.d = Math.round(w.d / (PI / 4)) * (PI / 4); }
      b.ix = Math.cos(w.d); b.iz = Math.sin(w.d);
    };
    // 補位的電腦：同樣的走法，多了「懷疑誰」和「去砍」
    const botThink = (b, dt) => {
      const w = b.w, p = st.ps[b.i], B = b.bot; B.t -= dt; const s = g.scroll, mine = s && s.on === b.i;
      if (B.t <= 0) { B.t = rnd(0.3, 0.6); for (let i = 0; i < N; i++) b.sus[i] *= 0.95;
        if (b.fresh > B.find) { let best = null, bs = 0.62 + (1 - B.agg) * 0.5; if (b.form === 'nin' && b.cd <= 0.4 && !(mine && r() < 0.7)) for (const o of g.b) { if (o === b || (o.form !== 'nin' && o.why !== 'log')) continue; let v = b.sus[o.i] * rnd(0.6, 1.25) - hyp(o.x - b.x, o.z - b.z) * 0.07 + (o.form === 'pet' && o.why === 'log' ? 1 : 0) + (s && s.on === o.i ? 1.5 : 0); if (v > bs) { bs = v; best = o; } }
          if (!best && b.form === 'nin' && b.cd <= 0 && r() < 0.012 + 0.03 * (1 - B.skill)) { let e = 3; for (const o of g.b) if (o !== b && nin(o)) { const d = hyp(o.x - b.x, o.z - b.z); if (d < e) { e = d; best = o; } } } // 看走眼
          if (best) { w.m = 'hunt'; w.v = best.i; w.t = rnd(2, 4); w.sty = 0; w.re = 0; }
          else if (s && s.on < 0 && b.form === 'nin' && w.m !== 'hunt' && r() < 0.75) { w.m = 'walk'; w.x = s.x; w.z = s.z; w.t = 2; w.wob = 0; }
          else if (mine && w.m !== 'walk') { const q = spot(g.b.filter(o => real(o.i) && o !== b), 3); w.m = 'walk'; w.x = q[0]; w.z = q[1]; w.t = 2; } } }
      if (w.m === 'hunt') { const o = g.b[w.v]; if (o.form === 'log' || o.form === 'gone' || (o.form === 'pet' && o.why !== 'log')) { w.t = 0; w.m = ''; } else { w.x = o.x; w.z = o.z; const ex = o.x - b.x, ez = o.z - b.z, e = hyp(ex, ez); if (e < B.near && b.cd <= 0 && b.form === 'nin' && r() < dt * 9) { p.in.pa = 1; const a = Math.atan2(ez, ex) + rnd(-0.3, 0.3); steer(b, dt); b.ix = Math.cos(a); b.iz = Math.sin(a); w.m = ''; w.t = 0; B.near = rnd(1.2, 2); return; } } }
      if (b.form === 'nin' && b.cd <= 0 && (b.next -= dt) < 0) { b.next = rnd(14, 32); if (near(b) > 2.6) p.in.pa = 1; } // 偶爾也對空揮一刀
      steer(b, dt);
    };
    const notice = (b, k) => { for (const o of g.b) if (o.sus && o !== b && r() < o.bot.eye) o.sus[b.i] += k; }; // 有人撿了金幣：看計分卡有沒有跳，猜猜是不是真人
    // ───────── 每一格 ─────────
    const sync = i => { const p = st.ps[i], b = g.b[i]; b.x = p.x; b.z = p.z; b.vx = p.vx; b.vz = p.vz; b.yaw = p.yaw; };
    const finale = dt => { // 對答案的每一格（時間到之後主機還會叫 warm）
      const f = g.fin; f.t += dt; for (const b of g.b) { const p = real(b.i) ? st.ps[b.i] : b; if (b.form !== 'log') { p.yaw += wrap(0 - p.yaw) * (1 - Math.exp(-9 * dt)); b.yaw = p.yaw; } if (real(b.i)) { b.x = p.x; b.z = p.z; b.vx = b.vz = 0; if (f.lit[b.i] >= 0) f.lit[b.i] += dt; } }
      if (f.t > 0.3 && f.t < 1.7) for (let i = 0; i < n; i++) { const a = g.b[i]; let dx = 0, dz = 0; const off = (x, z, m) => { const ex = a.x - x, ez = a.z - z, e = hyp(ex, ez); if (e < m) { dx += e > 0.01 ? ex / e : Math.cos(i); dz += e > 0.01 ? ez / e : Math.sin(i); } }; for (let j = 0; j < n; j++) if (j !== i) off(g.b[j].x, g.b[j].z, 1.9); for (const l of lamps) off(l[0], l[1], l[2] + 0.75); const m = hyp(dx, dz); if (m < 0.05) continue; const p = st.ps[i], v = 1.6; a.vx = (dx / m) * v; a.vz = (dz / m) * v; p.x = Math.max(-hw + 0.7, Math.min(hw - 0.7, p.x + a.vx * dt)); p.z = Math.max(-hd + 0.7, Math.min(hd - 0.7, p.z + a.vz * dt)); a.x = p.x; a.z = p.z; } // 真人擠在一起的話先往旁邊挪開，等一下現形才不會疊成一團
      f.q = f.q.filter(e => { if (f.t < e.at) return true; const b = g.b[e.i]; if (real(e.i)) { if (b.form !== 'pet') g.pf.push([b.x, b.z, 0.85, 5]); b.form = 'pet'; b.why = 'end'; f.lit[e.i] = 0; sim.ev('njreal', { p: e.i, x: b.x, z: b.z, o: e.k }); } else { b.form = 'log'; b.ft = 99; g.pf.push([b.x, b.z, 0.62, 3]); sim.ev('njfall', { o: e.k }); } return false; });
    };
    const world = dt => {
      if (g.fin) return finale(dt);
      const live = st.live; g.lock = Math.max(0, g.lock - dt); turn = (turn + 1) % N; for (let i = 0; i < n; i++) sync(i);
      for (let i = n; i < N; i++) { const b = g.b[i]; if (b.form === 'log') { const f = Math.exp(-4 * dt); b.vx *= f; b.vz *= f; b.x += b.vx * dt; b.z += b.vz * dt; continue; } if (b.form !== 'nin') continue;
        steer(b, dt); if (live && b.sw < 0 && b.cd <= 0 && (b.next -= dt) < 0) { if (near(b) > 2.6) { b.next = rnd(6, 16); slash(b, b, b.ix, b.iz); } else b.next = rnd(0.4, 1.5); }
        drive(b, b, b.ix, b.iz, dt); b.x += b.vx * dt; b.z += b.vz * dt; if (hyp(b.vx, b.vz) > 0.6) b.yaw += wrap(Math.atan2(b.vx, b.vz) - b.yaw) * (1 - Math.exp(-16 * dt)); } // 跟模擬裡玩家的轉身公式一樣
      for (let i = 0; i < N; i++) { const b = g.b[i]; if (b.form === 'gone') continue; for (let j = i + 1; j < N; j++) { const o = g.b[j]; if (o.form === 'gone' || b.form === 'log' || o.form === 'log') continue; const ex = o.x - b.x, ez = o.z - b.z, e = hyp(ex, ez); if (e < BODY * 2) { const k = (BODY * 2 - e) / 2 / (e || 1), kx = e ? ex * k : 0.01, kz = ez * k; b.x -= kx; b.z -= kz; o.x += kx; o.z += kz; } } }
      for (const b of g.b) { for (const l of lamps) { const ex = b.x - l[0], ez = b.z - l[1], e = hyp(ex, ez), m = l[2] + BODY * 0.8; if (e < m) { b.x = l[0] + (ex / (e || 1)) * m; b.z = l[1] + (ez / (e || 1)) * m; } } const p = real(b.i) ? st.ps[b.i] : b; if (Math.abs(b.x) > hw - EDGE) { b.x = Math.sign(b.x) * (hw - EDGE); if (p.vx * b.x > 0) p.vx = b.vx = 0; } if (Math.abs(b.z) > hd - EDGE) { b.z = Math.sign(b.z) * (hd - EDGE); if (p.vz * b.z > 0) p.vz = b.vz = 0; } /* 頂著牆走：速度歸零的樣子真人假人要一樣（模擬會把玩家的歸零） */ if (p !== b) { p.x = b.x; p.z = b.z; } } if (g.pf.length > 400) g.pf.length = 0;
      for (let k = 0; k < N; k++) { const b = g.b[(k + turn) % N]; b.fresh += dt; b.cd = Math.max(0, b.cd - dt); if (b.sw >= 0) { b.sw += dt; if (live && real(b.i) && !b.hit && b.sw > 0.05 && b.sw < LUNGE + 0.03) strike(b); if (b.sw >= SWING) b.sw = -1; }
        if (!live || b.form === 'nin') continue; b.ft -= dt; if (b.ft > 0) continue; if (b.form === 'log' || b.why === 'cut') { if (b.form === 'log') poof(b, 0.8); if (real(b.i)) { const p = st.ps[b.i]; p.stun = 0; p.stunK = null; p.inv = 0; } vanish(b); } else { b.form = 'nin'; const q = st.ps[b.i]; q.vx *= WALK / RUN; q.vz *= WALK / RUN; b.fresh = Math.max(b.fresh, 4); poof(b, 1.2); sim.ev('njback', { p: b.i }); } pads(); }
      if (!live) return;
      // 金幣：誰碰到都撿走，發生的事一模一樣；只有計分卡（和自己的手機）知道那是不是真人
      for (const c of g.c) { c.t += dt; if (c.t < 0) { if (c.t + dt >= 0) { const q = spot(g.b.concat(g.c.filter(o => o !== c && o.t >= 0)), 1.9); c.x = q[0]; c.z = q[1]; c.id = ++g.cid; } continue; } if (c.t < 0.25 || g.lock > 0) continue; let b = null, bd = 0.72; for (let k = 0; k < N; k++) { const o = g.b[(k + turn) % N]; if (o.form === 'log' || o.form === 'gone' || (o.form === 'pet' && o.why === 'cut')) continue; const e = hyp(o.x - c.x, o.z - c.z); if (e < bd) { bd = e; b = o; } } if (!b) continue; c.t = -rnd(0.2, 0.7) * (st.fin ? 0.6 : 1); if (real(b.i)) { const p = st.ps[b.i]; p.coins++; p.got++; } notice(b, real(b.i) ? 0.3 : 0.1); sim.ev('njpick', { p: real(b.i) ? b.i : -1, x: c.x, z: c.z }); }
      const s = g.scroll; if (s) { s.t += dt; s.lock = Math.max(0, s.lock - dt); if (s.on < 0) { if (s.lock <= 0 && s.t > 0.5 && g.lock <= 0) for (let k = 0; k < n; k++) { const b = g.b[(k + turn) % n]; if ((nin(b) || b.why === 'log') && hyp(b.x - s.x, b.z - s.z) < 0.9) { s.on = b.i; s.tick = 1; sim.ev('njtake', { p: b.i, x: b.x, z: b.z }); pads(); break; } } } else { const b = g.b[s.on]; s.x = b.x; s.z = b.z; s.tick -= dt; if (s.tick <= 0) { s.tick += 1; const p = st.ps[s.on]; p.coins++; p.got++; g.held[s.on]++; sim.ev('njtick', { p: s.on, x: b.x, z: b.z }); } } }
    };
    const setup = () => { g.c = Array.from({ length: Math.round(6 + 1.75 * n) }, (_, i) => ({ id: i + 1, x: 0, z: 0, t: -OPEN - 0.2 - i * 0.08 })); g.cid = g.c.length; g.scroll = null; g.fin = null; g.over = false; g.cloud = -1; g.cn = 0; g.op = -1; g.lock = 0; for (const b of g.b) { b.form = real(b.i) ? 'pet' : 'nin'; b.why = 'pre'; b.ft = 0; b.sw = -1; b.cd = 0; b.next = rnd(2, 18); if (b.sus) b.sus.fill(0); } };
    const CT = [12.5, 24, 34.5, 44.2]; // 月亮被雲遮住的時間：最後一次剛好在黃金時間前，月亮再出來的時候卷軸就在場中央
    const game = makeGame(env, mod, { shape: 'rect', hw, hd, edge: 'wall', a: 'none', items: false, boxes: 0, ghost: true }, {
      init(s) {
        sim = s; st = s.st; g = { hw, hd, n, b: [], c: [], cid: 0, pf: [], scroll: null, fin: null, cloud: -1, cn: 0, op: -1, lock: 0, over: false, hitp: st.ps.map(() => 0), logs: st.ps.map(() => 0), held: st.ps.map(() => 0) };
        for (let i = 0; i < N; i++) g.b.push({ i, x: 0, z: 0, vx: 0, vz: 0, yaw: 0, form: 'nin', why: '', ft: 0, sw: -1, dir: 0, hit: 0, cd: 0, next: 5, fresh: 9, ix: 0, iz: 0, sd: r(), w: { m: '', t: 0, x: 0, z: 0, sty: 0, re: 0, wob: 0, a: 0, f: 0.3, k: 0, d: 0, id: 0, v: 0 }, sus: real(i) ? new Array(N).fill(0) : null, bot: real(i) ? { t: 1, skill: r(), agg: r(), eye: rnd(0.35, 0.8), find: rnd(1.2, 3), near: 1.6 } : null });
        st.ps.forEach((p, i) => { p.x = p.sx = (i - (n - 1) / 2) * Math.min(1.9, (hw * 2 - 3) / n); p.z = p.sz = hd - 1.6 - (i % 2) * 0.5; p.yaw = 0; }); const L = st.ps.map(p => ({ x: p.x, z: p.z })); for (let i = n; i < N; i++) { const q = spot(L, 1.6), b = g.b[i]; b.x = q[0]; b.z = q[1]; b.yaw = rnd(-PI, PI); L.push(b); } setup(); return g;
      },
      warm(dt) { world(dt); }, // 開場說明的時候：假人已經在院子裡走來走去，毛孩還是毛孩
      start() { setup(); g.hitp.fill(0); g.logs.fill(0); g.held.fill(0); g.pf.length = 0; g.op = 0; g.lock = OPEN; for (const b of g.b) { b.form = 'nin'; poof(b, 1.3); } for (const p of st.ps) Object.assign(p, { stun: 0, stunK: null, inv: 0, vx: 0, vz: 0 }); sim.ev('njopen', {}); pads(); },
      update(dt) {
        if (!st.live) return; const t = st.t;
        if (g.op >= 0) { const o = g.op; g.op += dt; for (const T of [0.55, 0.92]) if (o < T && g.op >= T) mix(); if (g.op >= OPEN) { g.op = -1; pads(); } } // 開場：變身 → 洗兩次牌 → 開始
        if (g.cloud < 0 && g.cn < CT.length && t >= CT[g.cn] && st.secs - t > 6) { g.cn++; g.cloud = 0; sim.ev('njcloud', {}); pads(); }
        if (g.cloud >= 0) { const o = g.cloud; g.cloud += dt; if (o < 0.72 && g.cloud >= 0.72) { mix(); g.lock = 0.35; } if (g.cloud >= CLOUD) { g.cloud = -1; pads(); } }
        if (st.fin && !g.scroll && g.cloud < 0) { g.scroll = { x: 0, z: 0, on: -1, t: 0, lock: 0, tick: 1 }; for (let i = 0; i < 2 + Math.ceil(n / 2); i++) g.c.push({ id: ++g.cid, x: 0, z: 0, t: -0.2 - i * 0.15 }); sim.ev('njscroll', {}); pads(); }
        world(dt);
      },
      // 時間到：對答案。全場先定住、轉過來面對鏡頭；假人從左到右像骨牌一樣變回木頭，只剩真人站在那裡；再照分數從低到高一個一個現形，打一道光
      end() {
        g.over = true; g.cloud = -1; g.lock = 0; g.c.length = 0; g.scroll = null; const q = [], D0 = 0.45, D1 = 1.35, L = g.b.filter(b => !real(b.i)).sort((a, b) => a.x - b.x), P = g.b.filter(b => real(b.i)).sort((a, b) => st.ps[a.i].coins - st.ps[b.i].coins || a.i - b.i), gap = Math.min(0.26, 1.25 / n);
        for (const b of g.b) { b.sw = -1; b.vx = b.vz = 0; if (b.form === 'pet') b.why = 'end'; if (b.form === 'log') b.ft = 99; } for (const p of st.ps) Object.assign(p, { stun: 0, stunK: null, inv: 0, vx: 0, vz: 0 });
        L.forEach((b, k) => { if (b.form !== 'log') q.push({ i: b.i, at: D0 + (k / Math.max(1, L.length - 1)) * (D1 - D0), k }); }); P.forEach((b, k) => q.push({ i: b.i, at: D1 + 0.4 + k * gap, k })); g.fin = { t: 0, q, lit: st.ps.map(() => -1) }; sim.ev('njend', {});
      },
      on: {
        can: p => g.b[p.i].form !== 'pet' && g.lock <= 0,
        act(p, ix, iz) { const b = g.b[p.i]; if (!st.live) return true; if (b.sw >= 0 || b.cd > 0.15) return true; if (b.cd > 0) return 'wait'; slash(b, p, ix, iz); return true; },
        move(p, dt, ctl, ix, iz) { const b = g.b[p.i]; if (!ctl) { const f = Math.exp(-4 * dt); p.vx *= f; p.vz *= f; return true; } if (g.over) { p.vx = p.vz = 0; return true; } drive(p, b, ix, iz, dt); return true; },
      },
      bot(p, dt) { const I = p.in, b = g.b[p.i]; if (!st.live) { const dx = p.sx - p.x, dz = p.sz - p.z, d = hyp(dx, dz); I.x = d > 0.2 ? dx / d : 0; I.y = d > 0.2 ? dz / d : 0; return; } if (p.stun > 0 || g.lock > 0) { I.x = I.y = 0; return; } botThink(b, dt); I.x = b.ix; I.y = b.iz; },
      hud() { const t = st.t; if (g.over) return g.fin && g.fin.t < 1.6 ? { say: '對答案！', pic: 'log' } : { say: '真人在這裡！', pic: 'ninja', tone: 'gold' }; if (g.cloud >= 0) return { say: '月亮躲起來了！大風吹', tone: 'warn' }; if (t < 5.2) return { say: '推搖桿，找出哪個是你', pic: 'ninja' }; if (g.scroll && g.scroll.t < 3.2) return { say: '搶卷軸！拿著每秒 +1', pic: 'scroll', tone: 'gold' }; return { say: '' }; },
      pad(p) {
        const b = g.b[p.i], A = { a: '斬', ai: 'slash' }; if (!st.live) return A; if (g.op >= 0) return { ...A, pic: 'ninja', note: '等一下找出哪個是你' }; if (b.form === 'pet') return b.why === 'cut' ? { a: '露餡', ai: 'ninja', tone: 'danger', pic: 'slash', note: '被識破了！' } : { a: '現形', ai: 'ninja', tone: 'danger', pic: 'log', note: '是木頭！快躲進人群' };
        if (g.cloud >= 0) return { ...A, tone: 'warn', pic: 'ninja', note: '大家換位置了！' }; if (g.scroll?.on === p.i) return { ...A, tone: 'gold', pic: 'scroll', note: '卷軸在你身上，每秒 +1，快逃！' }; if (b.fresh < 4) return { ...A, pic: 'ninja', note: '推搖桿，找出哪個是你' }; return { ...A, note: st.fin ? '搶卷軸，拿著每秒 +1' : '撿金幣，看看誰像真人' };
      },
      score() { return { hitp: g.hitp.slice(), logs: g.logs.slice() }; },
    });
    return game;
  },
  // 選單上的樣子：真的跑一場電腦對電腦（現形的毛孩這裡畫成小忍者），跑一陣子就重來
  preview(V) {
    const NJ = V.NJ; if (!NJ?.Scene) return null; const { hw, hd } = SIZE(4), rng = V.U.rng32(Math.floor(Math.random() * 1e6)), ps = [0, 1, 2, 3].map(i => ({ i, bot: true })), sc = new NJ.Scene({ hw, hd, lamps: this.lamps(4), stage: V.stage, fx: V.fx }); V.root.add(sc.g); let G0 = null, acc = 0;
    const boot = () => { G0 = this.make({ ps, rng, secs: 60 }); for (let k = 0; k < 30; k++) G0.warm(1 / 60); G0.start(); }, step = 1 / 60; boot();
    return { update(dt, t) { acc = Math.min(acc + dt, 0.1); while (acc >= step) { acc -= step; for (const p of ps) G0.bot(p, step); G0.update(step); for (const e of G0.st.ev) if (e.k === 'njlog') sc.leaves(e.x, e.z); G0.st.ev.length = 0; if (G0.st.t > 43) boot(); } const g = G0.st.g; sc.update(dt, t, { ...g, b: g.b.map(b => (b.form === 'pet' ? { ...b, form: 'nin' } : b)) }); }, dispose() { sc.dispose(); } };
  },
  view(V, game) {
    const NJ = V.NJ; if (!NJ?.Scene) return null; const st0 = game.st, g0 = st0.g, n = st0.ps.length, sc = new NJ.Scene({ hw: g0.hw, hd: g0.hd, lamps: this.lamps(n), stage: V.stage, fx: V.fx, max: g0.b.length }), ext = st0.ps.map(() => ({ hide: false })), beams = []; V.root.add(sc.g);
    return {
      update(st, dt, ph, evs) {
        const g = st.g; let top = 1.66;
        for (let i = 0; i < n; i++) { const a = V.actor(i); if (!a) continue; ext[i].hide = g.b[i].form !== 'pet'; a.ext = ext[i]; if (g.scroll?.on === i && !ext[i].hide) top = 2.35; } // 平常藏起來，現形才看得到毛孩、圓環和名牌
        for (const e of evs || []) { // 真人和假人的事件畫的東西一模一樣
          if (e.k === 'njpick') V.sparks.coin(e.x, 0.5, e.z, 1); else if (e.k === 'njlog') { sc.leaves(e.x, e.z); V.fx.ring(e.x, e.z, '#ffe2b0', 1.5); V.pop(e.x, 1.9, e.z, e.n ? `是木頭！−${e.n}` : '是木頭！', 'bad'); }
          else if (e.k === 'njhit') { V.sparks.hit(e.x, 0.8, e.z, '#fff3dc', 0.8); V.fx.ring(e.x, e.z, '#ffffff', 2); V.pop(e.x, 2.3, e.z, `識破！+${e.n + PAY}`, 'big'); }
          else if (e.k === 'njreal') V.fx.pop(e.x, 1.5, e.z, '#ffe9a8', 10); else if (e.k === 'njtake') { V.fx.ring(e.x, e.z, '#ffcf33', 1.8); V.fx.pop(e.x, 1.7, e.z, '#ffcf33', 16); } else if (e.k === 'njtick') V.pop(e.x, 2.3, e.z, '+1');
        }
        beams.length = 0; if (g.fin) g.fin.lit.forEach((t, i) => { if (t >= 0) beams.push({ x: g.b[i].x, z: g.b[i].z, t, c: V.colorOf(i) }); });
        sc.update(dt, V.time(), g, top, beams);
      },
      dispose() { sc.dispose(); for (let i = 0; i < n; i++) { const a = V.actor(i); if (a) a.ext = null; } },
    };
  },
};
