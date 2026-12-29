// 玩具大亂鬥：地墊上會掉下玩具武器，撿起來按 A 打人。打中 +1，對方的金幣噴出來、手上的武器也會被打掉。
// 三種武器：充氣槌（近、把人打扁）、水槍（遠、把人噴退）、彈簧拳（中、一拳打飛）。最後 15 秒中央出現黃金槌。
// 沒武器的時候 A 還是衝撞；寶箱照常出，所以 B 可以丟東西。
import { makeGame } from '../core/game.js';
import { ARENA, weaponOf } from '../core/theme.js';
const hyp = Math.hypot, TAU = Math.PI * 2;
// 每種武器：動作多久、冷卻、手伸多遠、瞄準範圍與角度、打中掉幾枚
const W = {
  hammer: { dur: 0.5, cd: 0.62, at: 0.2, reach: 1.9, cone: 1.1, aim: [2.4, 0.6], drop: 3, pose: 'swing' },
  gold: { dur: 0.55, cd: 0.7, at: 0.2, reach: 2.6, cone: 1.3, aim: [3, 0.7], drop: 6, pose: 'swing' },
  gun: { dur: 0.34, cd: 0.3, range: 7, aim: [7.5, 0.3], drop: 1, pose: 'shoot' },
  glove: { dur: 0.42, cd: 0.7, ext: 3.6, aim: [4.4, 0.45], drop: 3, pose: 'punch' },
};
export const gloveExt = t => (t < 0.12 ? (t / 0.12) * 3.6 : t < 0.22 ? 3.6 : Math.max(0, 3.6 * (1 - (t - 0.22) / 0.18))); // 彈簧拳彈出多長

export default {
  id: 'brawl', name: '玩具大亂鬥', tag: '撿武器打人', a: 'dash', secs: 70, time: 'afternoon', keys: ['打', '用武器（沒武器就衝撞）'],
  how: '撿起地上的玩具武器，按 A 打人！打中 +1，對方的金幣噴出來',
  arena: n => ({ shape: 'rect', ...ARENA.rect(n), floor: 'mat', edge: 'fence' }),
  make(env) {
    const n = env.ps.length, A = ARENA.rect(n), mod = this, r = env.rng;
    const game = makeGame(env, mod, { shape: 'rect', hw: A.hw, hd: A.hd, edge: 'wall', a: 'dash', hitDrop: 2, boxes: n <= 4 ? 2 : 3, boxEvery: 6.5 }, {
      init: sim => { for (const p of sim.st.ps) Object.assign(p, { wpn: null, ammo: 0, atk: null, atkCd: 0 }); return { picks: [], pt: 1.2, ct: 1, gt: 0, bonks: env.ps.map(() => 0), max: Math.min(5, Math.ceil(n / 2) + 1) }; },
      start() { for (const p of game.st.ps) Object.assign(p, { wpn: null, ammo: 0, atk: null, atkCd: 0 }); const g = game.st.g; g.picks.length = 0; g.pt = 0.6; for (let i = 0; i < Math.min(g.max, Math.max(2, Math.ceil(n / 2))); i++) spawn(); },
      on: {
        // A 鍵：手上有武器就用武器，沒有就照原本的衝撞
        act(p) {
          const w = p.wpn; if (!w) return false; if (p.atk || p.atkCd > 0) return 'wait'; const c = W[w], sim = game.sim, a = sim.aim(p, c.aim[0], c.aim[1]);
          p.yaw = Math.atan2(a.dx, a.dz); p.atk = { w, t: 0, done: false, dx: a.dx, dz: a.dz, len: 0, hit: [] }; p.ammo--; p.lock = c.dur; p.act = c.pose; p.actT = 0; p.actD = c.dur + 0.12; p.dash = 0; sim.ev('attack', { p: p.i, w, x: p.x, z: p.z }); return true;
        },
        mod: p => (p.atk ? (p.atk.w === 'gun' ? 0.55 : 0.3) : 1), // 出手的時候腳步慢下來
        hit(v, by, how) { v.atk = null; if (v.wpn && ['hammer', 'gold', 'glove', 'dash', 'cookie', 'giant', 'rainbow', 'yarn', 'popper'].includes(how)) fling(v); }, // 被打到：手上的武器飛出去
        fall(p) { p.wpn = null; p.atk = null; },
        botHit: (p, q) => !p.wpn && (q.wpn || q.coins > 1),
        botTick(p, b) { // 電腦：手上有武器、前面打得到人就出手
          const w = p.wpn; if (!w || p.atk || p.atkCd > 0 || !game.st.live) return; b.wT = (b.wT ?? 0) - 1 / 60; if (b.wT > 0) return; const c = W[w], fx = Math.sin(p.yaw), fz = Math.cos(p.yaw), range = w === 'gun' ? 6.2 : w === 'glove' ? 3.7 : c.reach - 0.2, cos = Math.cos(w === 'gun' ? 0.2 : w === 'glove' ? 0.3 : 0.7);
          for (const q of game.st.ps) { if (q === p || q.out || q.inv > 0 || q.rainbow > 0 || q.giant > 0 || q.stun > 0.3) continue; const ex = q.x - p.x, ez = q.z - p.z, e = hyp(ex, ez); if (e > range || e < 0.3) continue; if ((ex * fx + ez * fz) / e < cos) continue; if (r() < 0.3 + b.skill * 0.45) p.in.pa = 1; b.wT = 0.25 + r() * 0.6 * (1.5 - b.skill); return; }
        },
      },
      update(dt, left) {
        const st = game.st, g = st.g, sim = game.sim;
        // 武器掉落：場上維持幾把等人撿
        g.pt -= dt; if (g.pt <= 0) { g.pt = (3.6 + r() * 2.2) * (4 / Math.max(3, n)); if (g.picks.filter(k => k.k !== 'gold').length < g.max) spawn(); }
        if (st.fin) { g.gt -= dt; if (g.gt <= 0 && !g.picks.some(k => k.k === 'gold') && !st.ps.some(p => p.wpn === 'gold')) { g.gt = 5; g.picks.push({ id: st.n++, k: 'gold', x: 0, z: 0, t: 0, y: 9, ammo: weaponOf('gold').n }); sim.ev('goldhammer', { x: 0, z: 0 }); } }
        let w = 0; for (const k of g.picks) { k.t += dt; if (k.y > 0) k.y = Math.max(0, k.y - dt * 14); let took = false; if (k.t > 0.5 && k.y <= 0) for (const p of st.ps) { if (p.out || p.stun > 0 || p.wpn || k.no === p.i && k.t < 1.2) continue; if (hyp(p.x - k.x, p.z - k.z) < 0.95 + sim.rad(p) - 0.45) { p.wpn = k.k; p.ammo = k.ammo; p.atkCd = 0.25; p.dash = 0; sim.ev('pickup', { p: p.i, w: k.k, x: k.x, z: k.z }); took = true; break; } } if (!took && k.t < 30) g.picks[w++] = k; } g.picks.length = w;
        // 出手中的武器
        for (const p of st.ps) {
          if (p.atkCd > 0) p.atkCd -= dt; const a = p.atk; if (!a) continue; if (p.out || p.stun > 0) { p.atk = null; continue; } const c = W[a.w]; a.t += dt;
          if (a.w === 'hammer' || a.w === 'gold') { if (!a.done && a.t >= c.at) { a.done = true; smash(p, a, c); } }
          else if (a.w === 'gun') { if (a.t > 0.05 && a.t < 0.3) jet(p, a, c); else a.len = a.t >= 0.3 ? 0 : a.len; }
          else if (a.w === 'glove') { const e = gloveExt(a.t); a.len = e; if (a.t < 0.22 && !a.done) punch(p, a, e, c); }
          if (a.t >= c.dur) { p.atk = null; p.atkCd = c.cd - c.dur > 0 ? c.cd - c.dur : 0.05; if (p.ammo <= 0) { sim.ev('empty', { p: p.i, w: p.wpn, x: p.x, z: p.z }); p.wpn = null; } }
        }
        g.ct -= dt; if (g.ct <= 0) { g.ct = (1 / (0.34 * n)) * (0.7 + r() * 0.6); const q = sim.randSpot(1); sim.coin(q[0], q[1], { y: 8, vy: -1, life: 9, k: st.fin && r() < 0.25 ? 5 : 1 }); } // 金幣零星掉下來
      },
      goal(p, b) { // 電腦：沒武器先去撿（黃金槌優先）；有武器就追著人打
        const st = game.st, g = st.g;
        if (!p.wpn) { let best = null, bs = 1e9; for (const k of g.picks) { if (k.y > 2) continue; const d = hyp(k.x - p.x, k.z - p.z) - (k.k === 'gold' ? 6 : 0); if (d < bs) { bs = d; best = k; } } if (best && (bs < 7 || b.agg > 0.4)) return { x: best.x, z: best.z }; const foe = st.ps.find(q => q !== p && !q.out && q.wpn && hyp(q.x - p.x, q.z - p.z) < 2.6); if (foe && b.skill > 0.6) return { flee: [foe.x, foe.z] }; return null; }
        let t = null, ts = -1; for (const q of st.ps) { if (q === p || q.out || q.inv > 0 || q.rainbow > 0 || q.giant > 0) continue; const d = hyp(q.x - p.x, q.z - p.z) + 1, v = (2 + Math.min(q.coins, 10) * 0.5 + (q.wpn ? 1 : 0)) / d; if (v > ts) { ts = v; t = q; } } if (!t) return null;
        const keep = p.wpn === 'gun' ? 4.2 : p.wpn === 'glove' ? 2.6 : 0.9, d = hyp(t.x - p.x, t.z - p.z) || 1; return { x: t.x - ((t.x - p.x) / d) * keep + t.vx * 0.2, z: t.z - ((t.z - p.z) / d) * keep + t.vz * 0.2, atk: t.i };
      },
      hud() { const st = game.st; return { say: st.fin ? '黃金槌出現了！打中噴更多' : '', tone: st.fin ? 'gold' : '', extra: st.ps.map(p => (p.wpn && p.ammo > 0 ? `${weaponOf(p.wpn).name} ×${p.ammo}` : '')), wpn: st.ps.map(p => p.wpn) }; },
      pad(p) { const w = p.wpn && weaponOf(p.wpn); return w ? { a: w.name, an: Math.max(0, p.ammo), ai: p.wpn === 'gold' ? 'goldhammer' : p.wpn, tone: p.wpn === 'gold' ? 'gold' : '' } : { a: '撞', ai: 'fist' }; },
      score() { return { bonks: game.st.g.bonks.slice() }; },
    });
    const st = game.st, sim = game.sim;
    function spawn() { const g = st.g, q = sim.farSpot(1.5, 6), u = r(); g.picks.push({ id: st.n++, k: u < 0.4 ? 'hammer' : u < 0.7 ? 'gun' : 'glove', x: q[0], z: q[1], t: 0, y: 8, ammo: 0 }); const k = g.picks[g.picks.length - 1]; k.ammo = weaponOf(k.k).n; }
    function fling(v) { const g = st.g, a = r() * TAU, d = 1.6 + r() * 1.2, x = Math.max(-A.hw + 1, Math.min(A.hw - 1, v.x + Math.cos(a) * d)), z = Math.max(-A.hd + 1, Math.min(A.hd - 1, v.z + Math.sin(a) * d)); if (v.ammo > 0) g.picks.push({ id: st.n++, k: v.wpn, x, z, t: 0, y: 2.5, ammo: v.ammo, no: v.i, fx: v.x, fz: v.z }); sim.ev('disarm', { p: v.i, w: v.wpn, x: v.x, z: v.z }); v.wpn = null; v.ammo = 0; }
    const paid = (p, k) => { st.g.bonks[p.i] += k; if (st.live && k > 0) sim.give(p, k, 'bonk'); };
    function smash(p, a, c) { // 槌子砸下去：面前扇形裡的人都被打扁
      const gold = a.w === 'gold', fx = a.dx, fz = a.dz, cos = Math.cos(c.cone); let k = 0;
      for (const q of st.ps) { if (q === p || q.out || q.y > 1.6) continue; const ex = q.x - p.x, ez = q.z - p.z, e = hyp(ex, ez); if (e > c.reach + sim.rad(q) - 0.45 || (e > 0.5 && (ex * fx + ez * fz) / e < cos)) continue; if (sim.hit(q, p, a.w, { kind: 'flat', drop: c.drop, dx: ex || fx, dz: ez || fz, kb: 2.5, stun: gold ? 1.35 : 1.05 })) k++; }
      sim.ev('bonk', { p: p.i, x: p.x + fx * 1.25, z: p.z + fz * 1.25, gold: gold ? 1 : 0, n: k }); paid(p, k * (gold ? 2 : 1));
    }
    function jet(p, a, c) { // 水槍：一道水柱，噴到的第一個人被推開
      const fx = a.dx, fz = a.dz; let len = c.range; const mx = A.hw - 0.2, mz = A.hd - 0.2; if (fx > 1e-3) len = Math.min(len, (mx - p.x) / fx); else if (fx < -1e-3) len = Math.min(len, (-mx - p.x) / fx); if (fz > 1e-3) len = Math.min(len, (mz - p.z) / fz); else if (fz < -1e-3) len = Math.min(len, (-mz - p.z) / fz);
      let best = null, bd = len; for (const q of st.ps) { if (q === p || q.out || q.y > 1.5) continue; const ex = q.x - p.x, ez = q.z - p.z, al = ex * fx + ez * fz; if (al < 0.4 || al > bd) continue; if (Math.abs(ex * fz - ez * fx) < 0.3 + sim.rad(q)) { bd = al; best = q; } }
      a.len = Math.max(0.5, bd); if (best && !a.hit.includes(best.i)) { a.hit.push(best.i); if (sim.hit(best, p, 'gun', { drop: c.drop, dx: fx, dz: fz, kb: 7.5, up: 2.6, stun: 0.42 })) { paid(p, 1); sim.ev('squirt', { p: p.i, x: best.x, z: best.z }); } }
    }
    function punch(p, a, e, c) { // 彈簧拳：拳頭碰到的第一個人飛出去
      const x = p.x + a.dx * (0.6 + e), z = p.z + a.dz * (0.6 + e); for (const q of st.ps) { if (q === p || q.out || q.y > 1.5) continue; const ex = q.x - p.x, ez = q.z - p.z, al = ex * a.dx + ez * a.dz; if (al < 0.2 || al > 0.9 + e + sim.rad(q)) continue; if (Math.abs(ex * a.dz - ez * a.dx) > 0.42 + sim.rad(q)) continue; a.done = true; if (sim.hit(q, p, 'glove', { drop: c.drop, dx: a.dx, dz: a.dz, kb: 13, up: 6.5 })) { paid(p, 1); sim.ev('pow', { p: p.i, x: q.x, z: q.z }); } return; }
      if (Math.abs(x) > A.hw - 0.3 || Math.abs(z) > A.hd - 0.3) a.done = true;
    }
    return game;
  },
  // 畫面：地上的武器、手上的武器、水柱與彈簧
  view(V) {
    const P2 = V.P2; if (!P2?.Pickup) return null; const picks = new Map(), held = new Map(), M = new V.T.Matrix4(), V3 = new V.T.Vector3(), mk = { hammer: () => new P2.Hammer({}), gold: () => new P2.Hammer({ gold: true }), gun: () => new P2.WaterGun(), glove: () => new P2.Glove() };
    const drop = h => { V.root.remove(h.o.g); h.o.dispose?.(); };
    return {
      update(st, dt, ph, evs) {
        const g = st.g, t = V.time();
        for (const o of picks.values()) o.live = false;
        for (const k of g.picks) { let o = picks.get(k.id); if (!o) { o = new P2.Pickup(k.k); V.root.add(o.g); picks.set(k.id, o); } o.live = true; const u = k.fx != null ? Math.min(1, k.t * 2.2) : 1; o.g.position.set(k.fx != null ? V.U.lerp(k.fx, k.x, u) : k.x, k.y + (k.fx != null ? Math.sin(u * Math.PI) * 1.6 : 0), k.fx != null ? V.U.lerp(k.fz, k.z, u) : k.z); o.update(dt, t, { k: Math.min(1, k.t * 4) * Math.min(1, (30 - k.t) * 2) }); }
        for (const [id, o] of picks) if (!o.live) { V.root.remove(o.g); o.dispose?.(); picks.delete(id); }
        st.ps.forEach((p, i) => {
          const a = V.actor(i); if (!a) return; let h = held.get(i); const w = !p.out && a.on ? p.wpn : null; if (h && h.w !== w) { drop(h); held.delete(i); h = null; }
          if (w && !h) { h = { w, o: mk[w](), k: 0, sq: 0 }; h.o.g.matrixAutoUpdate = false; V.root.add(h.o.g); held.set(i, h); }
          const at = p.atk; a.ext = w ? { hold: true, act: at ? (at.w === 'gun' ? 'shoot' : at.w === 'glove' ? 'punch' : 'swing') : p.act, actT: at ? at.t : p.actT } : null; if (!h) return;
          h.k = Math.min(1, h.k + dt * 6); a.pet.grip(M); const s = (p.giant > 0 ? 1.55 : 1) * (0.4 + 0.6 * h.k) * 1.32; /* 手上的武器畫大一點，比賽鏡頭才認得出拿的是什麼 */ h.o.g.matrix.copy(M).scale(V3.set(s, s, s)); h.o.g.matrixWorldNeedsUpdate = true;
          h.sq = Math.max(0, h.sq - dt * 5); if (at && at.done && (w === 'hammer' || w === 'gold') && at.t < 0.3) h.sq = 1;
          h.o.update(dt, t, w === 'gun' ? { k: 1, fire: at && at.t > 0.05 && at.t < 0.3 ? 1 : 0, len: at ? at.len / s : 0 } : w === 'glove' ? { k: 1, ext: at ? at.len / s : 0 } : { k: 1, squash: h.sq });
        });
        for (const e of evs || []) {
          if (e.k === 'bonk') { V.sparks.bonk?.(e.x, 0.3, e.z, !!e.gold); if (e.n) V.stage.dir.shake(e.gold ? 0.45 : 0.25); }
          else if (e.k === 'squirt') V.sparks.splat?.(e.x, 1, e.z, '#7fd4ff');
          else if (e.k === 'pickup') { V.sparks.buff?.(e.x, 0.4, e.z, e.w === 'gold' ? '#ffd23f' : '#ffffff'); V.pop(e.x, 2.3, e.z, { hammer: '充氣槌！', gun: '水槍！', glove: '彈簧拳！', gold: '黃金槌！' }[e.w], 'zh'); }
          else if (e.k === 'empty' || e.k === 'disarm') V.sparks.poof(e.x, 1, e.z, '#ffffff'); else if (e.k === 'goldhammer') { V.stage.flash(0.35, [1, 0.85, 0.3]); V.pop(0, 3, 0, '黃金槌！', 'zh'); }
        }
      },
      dispose() { for (const o of picks.values()) { V.root.remove(o.g); o.dispose?.(); } for (const h of held.values()) drop(h); for (let i = 0; i < 8; i++) { const a = V.actor(i); if (a) a.ext = null; } },
    };
  },
};
