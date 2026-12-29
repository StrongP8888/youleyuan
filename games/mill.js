// 大風車跳跳：圓形舞台上橫桿一直掃過來，跳過去 +1；被掃到飛出場外。後面多一根高的橫桿（不能跳）、越轉越快、還會反轉。
import { makeGame, K, wrapAng } from '../core/game.js';
import { ARENA } from '../core/theme.js';
const hyp = Math.hypot, TAU = Math.PI * 2, HUB = 0.85, LOW = 0.55, HIGH = 0.62; // 中柱半徑；低桿要跳多高才過；高桿底下的安全高度
const side = (phi, a) => Math.sin(phi - a) >= 0 ? 1 : -1; // 在橫桿（一條過圓心的直線）的哪一側
const jumpY = t => K.JUMP_V * t - 0.5 * K.GRAV * t * t;

export default {
  id: 'mill', name: '大風車跳跳', tag: '跳過橫桿', a: 'jump', secs: 60, time: 'noon',
  how: '橫桿掃過來就跳。紅色的高桿不能跳，要乖乖站著',
  arena: n => ({ shape: 'round', ...ARENA.round(n), floor: 'candy', edge: 'pit' }),
  make(env) {
    const n = env.ps.length, A = ARENA.round(n), mod = this;
    const game = makeGame(env, mod, { shape: 'round', r: A.r, edge: 'fall', a: 'jump', fallLoss: 0.2, hitDrop: 0, boxes: 2, boxEvery: 7, items: ['jelly', 'popper', 'splash', 'pie', 'hand', 'cloud', 'gum', 'magnet', 'rainbow', 'x2', 'jackpot', 'giant'] }, {
      init: () => ({ a: 0.5, w: 0, dir: 1, brake: 0, rev: 9 + env.rng() * 4, hi: false, a2: 2.2, w2: 0, k2: 0, sd: env.ps.map(() => 0), sd2: env.ps.map(() => 0), hops: env.ps.map(() => 0), ct: 3, hub: HUB, low: LOW, high: HIGH }),
      warm(dt) { const g = game.st.g; g.w += (1.1 - g.w) * Math.min(1, dt * 2); g.a = wrapAng(g.a + g.w * dt); bars(dt, false); },
      update(dt, left) {
        const st = game.st, g = st.g, sim = game.sim, r = env.rng, u = st.t / st.secs, target = (1.45 + 1.75 * u) * g.dir;
        g.rev -= dt; if (g.rev <= 0 && g.brake <= 0 && left > 6) { g.brake = 0.9; sim.ev('rev', {}); } // 反轉前會先煞車 0.9 秒（橫桿閃爍）
        if (g.brake > 0) { g.brake -= dt; g.w += (0 - g.w) * Math.min(1, dt * 7); if (g.brake <= 0) { g.dir *= -1; g.rev = 7 + r() * 6; } } else g.w += (target - g.w) * Math.min(1, dt * 2.2);
        g.a = wrapAng(g.a + g.w * dt);
        if (!g.hi && st.t > 20) { g.hi = true; g.a2 = wrapAng(g.a + Math.PI / 2); sim.ev('hibar', {}); } // 20 秒後多一根高桿，反方向慢慢轉
        if (g.hi) { g.k2 = Math.min(1, g.k2 + dt * 0.7); g.w2 = -(0.75 + 0.9 * u) * (g.k2 >= 1 ? 1 : 0); g.a2 = wrapAng(g.a2 + g.w2 * dt); }
        bars(dt, true);
        g.ct -= dt; if (g.ct <= 0) { g.ct = 4.5 + r() * 2; const a0 = r() * TAU, R = A.r * (0.5 + r() * 0.32), k = 4 + Math.floor(r() * 3); for (let i = 0; i < k; i++) { const a = a0 + i * 0.3; sim.coin(Math.cos(a) * R, Math.sin(a) * R, { y: 7 + i * 0.4, vy: -1, life: 8 }); } } // 偶爾掉一排金幣引誘大家移動
      },
      on: {
        botTick(p, b) { // 電腦每格算一次：低桿還要幾秒掃到我，快到了就跳；高桿也快到的話，厲害的電腦會忍住不跳
          const g = game.st.g, I = p.in, phi = Math.atan2(p.z, p.x), rho = hyp(p.x, p.z); if (p.air || Math.abs(g.w) < 0.3 || rho <= HUB) return;
          let d = wrapAng(phi - g.a); if (d < 0) d += Math.PI; const ta = (g.w > 0 ? d : Math.PI - d) / Math.abs(g.w); if (ta > 0.3 + (b.j ?? 0) || ta < 0.1) return;
          if (g.hi && g.k2 >= 1 && Math.abs(g.w2) > 0.1 && b.skill > 0.6) { let d2 = wrapAng(phi - g.a2); if (d2 < 0) d2 += Math.PI; const t2 = (g.w2 > 0 ? d2 : Math.PI - d2) / Math.abs(g.w2); if (t2 < 0.78 && t2 > ta && ta > 0.16) return; if (t2 <= ta && t2 > 0.03) return; } // 高桿會在我滯空時掃到：先等（低桿快到了才硬跳）
          if (env.rng() < 0.82 + b.skill * 0.18) I.pa = 1; b.j = (env.rng() - 0.5) * 0.18 * (1.3 - b.skill);
        },
        spawn: p => { const g = game.st.g, a = g.a + Math.PI / 2 + (env.rng() - 0.5) * 0.8 + (env.rng() < 0.5 ? Math.PI : 0), R = A.r * 0.55; return [Math.cos(a) * R, Math.sin(a) * R]; }, // 重生在離橫桿最遠的地方
      },
      goal(p, b) { // 電腦：待在舞台中段，算好時間跳
        const st = game.st, phi = Math.atan2(p.z, p.x), rho = hyp(p.x, p.z), R = A.r * 0.6;
        let best = null, bd = 1e9; for (const c of st.coins) { if (c.y > 2) continue; const d = hyp(c.x - p.x, c.z - p.z); if (d < bd && hyp(c.x, c.z) < A.r - 0.9) { bd = d; best = c; } } if (best && bd < 3.2) return { x: best.x, z: best.z };
        if (!p.item && !p.roll) for (const x of st.boxes) if (hyp(x.x - p.x, x.z - p.z) < 3 && hyp(x.x, x.z) < A.r - 0.9) return { x: x.x, z: x.z };
        const k = R / (rho || 1); return { x: p.x * k + Math.cos(phi + 1.2) * 0.4, z: p.z * k + Math.sin(phi + 1.2) * 0.4 };
      },
      hud() { const st = game.st, g = st.g; return { say: g.brake > 0 ? '要反轉了！' : st.fin ? '最後衝刺！跳過去 +2' : g.hi && st.t < 24 ? '紅色高桿來了，不能跳！' : '', tone: g.brake > 0 ? 'warn' : st.fin ? 'gold' : g.hi && st.t < 24 ? 'warn' : '' }; },
      score() { return { hops: game.st.g.hops.slice() }; },
    });
    // 橫桿掃過每一隻：在地上的被低桿打飛、跳起來的被高桿打飛；安全通過低桿就加分
    function bars(dt, live) {
      const st = game.st, g = st.g, sim = game.sim;
      for (const p of st.ps) {
        if (p.out) { g.sd[p.i] = g.sd2[p.i] = 0; continue; } let rho = hyp(p.x, p.z); const phi = Math.atan2(p.z, p.x);
        if (rho < HUB + K.R * 0.8) { const m = HUB + K.R * 0.8, k = m / (rho || 0.01); p.x = (p.x || 0.01) * k; p.z *= k; rho = m; } // 中柱是實心的
        const s1 = side(phi, g.a), d1 = rho * Math.abs(Math.sin(phi - g.a));
        if (d1 < 0.45 && p.y < LOW && p.stun <= 0 && p.inv <= 0) whack(p, g.a, g.w, 'bar');
        else if (g.sd[p.i] && s1 !== g.sd[p.i] && p.stun <= 0 && live && p.y >= LOW * 0.6) { const v = st.fin ? 2 : 1; g.hops[p.i]++; sim.give(p, v, 'hop'); sim.ev('hop', { p: p.i, x: p.x, z: p.z, v }); }
        g.sd[p.i] = s1;
        if (g.hi && g.k2 >= 1) { const d2 = rho * Math.abs(Math.sin(phi - g.a2)); if (d2 < 0.45 && p.y > HIGH && p.stun <= 0 && p.inv <= 0) whack(p, g.a2, g.w2, 'hibar'); }
      }
    }
    function whack(p, a, w, how) { const sim = game.sim, phi = Math.atan2(p.z, p.x), rho = hyp(p.x, p.z) || 1, s = Math.sign(w) || 1, tx = -Math.sin(phi) * s, tz = Math.cos(phi) * s, ox = p.x / rho, oz = p.z / rho; // 往橫桿前進的方向＋往外飛
      if (sim.hit(p, null, how, { dx: tx * 0.6 + ox, dz: tz * 0.6 + oz, kb: 9.5 + Math.abs(w) * 1.3, up: 6.5, drop: 0, stun: 1.2 })) sim.ev('bonk', { p: p.i, x: p.x, z: p.z }); }
    return game;
  },
  // 畫面：中柱和兩根橫桿
  view(V) {
    if (!V.PR.Mill) return null; const mill = new V.PR.Mill({ r: V.A.r, hub: HUB }); V.root.add(mill.g); let brake = 0;
    return {
      update(st, dt) { const g = st.g; brake = V.U.damp(brake, g.brake > 0 ? 1 : 0, 12, dt); mill.update(dt, V.time(), { a: g.a, a2: g.a2, hi: g.hi ? g.k2 : 0, brake, fin: st.fin }); },
      dispose() { V.root.remove(mill.g); mill.dispose?.(); },
    };
  },
};
