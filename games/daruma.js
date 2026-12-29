// 達摩木頭人（だるまさんがころんだ）：達摩背對大家一個字一個字地數「だ・る・ま・さ・ん・が・こ・ろ・ん・だ」，數的時候可以往前走；
// 數完牠會突然轉過來盯著看，這時候還在推搖桿（或正在衝刺）的人會被彈回起點、掉 3 枚金幣。越過最北邊的注連繩就是摸到達摩：拿金幣、彈回起點再來一次。最後 15 秒達摩發火，數得更快、摸到 +8。
// 節奏 g.ph：chant 數數 → turn 轉身 → watch 盯著看 → back 轉回去（已經可以走了）→ chant…；g.at 是這一次每個字幾秒的時候亮。
import { makeGame } from '../core/game.js';

const KANA = [...'だるまさんがころんだ'], NK = KANA.length, hyp = Math.hypot, PI = Math.PI;
const SIZE = n => (n <= 4 ? { hw: 8, hd: 5.2 } : n <= 6 ? { hw: 9, hd: 5.6 } : { hw: 10, hd: 6 });
const WALK = 0.35, GRACE = 0.3, TURN = 0.22, BACK = 0.3, SHOCK = 0.35, LOSS = 3, PAY = 5, PAYFIN = 8;

export default {
  id: 'daruma', name: '達摩木頭人', jp: 'だるまさんがころんだ', tag: '達摩回頭就不能動', a: 'dash', secs: 65, scene: 'matsuri', music: 'yoru', noB: true, sayAt: 'left', clockAt: 'right',
  time: ['golden', { az: -40, el: 36, sun: '#ffd9ae', si: 2.4, env: 0.46, mid: '#b58fb4', hor: '#ffb878', fog: '#c08a9a', fd: 0.003, rim: '#ffd0a0', ex: 1.0, lo: [0.95, 0.96, 1.1], hi: [1.04, 1.0, 0.95] }], // 主光改從鏡頭左前方打：達摩的臉朝鏡頭，照原本的夕陽角度會整張背光
  how: '達摩數數時趕快往前走，牠一回頭就不能動！摸到達摩拿金幣',
  keys: ['衝', '往前衝一小段，但是收不住'], stick: '躡手躡腳往前走', legend: [['walk', '數數時：走'], ['stop', '回頭時：不要動'], ['daruma', `摸到達摩 +${PAY}`]],
  size: SIZE, kana: KANA,
  arena: n => { const { hw, hd } = SIZE(n); return { shape: 'rect', hw, hd, floor: 'none', edge: 'fence', clear: [-5, -2.5, 0, 2.5, 5].map(x => [x, -hd - 2, 2.1]).concat([-1, 1].flatMap(s => [0, 1, 2, 3].map(i => [s * (hw + 0.62), -hd + 0.6 + (i / 3) * (hd * 2 - 1.8), 0.35]))) }; }, // clear：北邊正中間是達摩和燈籠架，觀眾讓開
  cam: n => { const { hw, hd } = SIZE(n), k = Math.max(hw / 8, hd / 5.2); return { p: [0, 15.7 * k, 19.9 * k], l: [0, 0, -1.6 * k], f: 33, focus: 23.5 * k, range: 30 * k, dof: 0.4 }; },
  lineup: { shape: 'rect', hw: 8, hd: 4.8, floor: 'stone', edge: 'fence' },
  hits: { dash: ['被撞開', 'bump'] },
  ev: {
    dchant(e, H) { H.play('chant', { p: 1 + e.i * 0.035 + (e.i > 6 ? (e.i - 6) * 0.09 : 0) + (e.fin ? 0.12 : 0), v: 0.85 + e.i * 0.03 }); },
    dturn(e, H) { H.play('turn'); H.all('tap'); H.hold(true); /* 回頭的那一下音樂停住：全場一靜 */ },
    dwatch(e, H) { H.play('glare'); H.shake(0.12); },
    dback(e, H) { H.hold(false); },
    dcaught(e, H) { H.play('caught'); H.fx(e.p, 'hit', '被抓到了'); },
    dtouch(e, H) { H.play('touch'); H.fx(e.p, 'good', '摸到了 +' + e.n); H.shake(0.16); if (e.n > PAY) H.flash(0.2, [1, 0.8, 0.4]); },
    dfire(e, H) { H.shake(0.35); },
  },
  awards: [{ k: 'touch', t: '木頭人大師', w: v => `摸到達摩 ${v} 次`, min: 5 }, { k: 'caught', t: '忍不住獎', w: v => `被達摩抓到 ${v} 次`, min: 5 }],
  make(env) {
    const n = env.ps.length, mod = this, r = env.rng, { hw, hd } = SIZE(n), Z0 = hd - 0.75, Z1 = -hd + 1, ZT = Z1 + 0.6; let g, sim, st; // Z0：起點（站的位置）；Z1：注連繩；ZT：走到繩子前面這裡就伸手摸到（不會穿過繩子）
    const lag = i => env.lag?.(i) || 0, seat = i => (i - (n - 1) / 2) * Math.min(1.7, (hw * 2 - 2) / n), pads = () => env.pads?.();
    const warned = () => g.ph === 'chant' && g.lit >= NK - 3 && g.kind !== 'quick'; // 最後三個燈籠亮了：快回頭了（一口氣數完的那種不預警）
    const danger = () => g.ph === 'turn' || g.ph === 'watch', push = p => hyp(p.in.x, p.in.y) > 0.3 || p.dash > 0;
    const go = (ph, T) => { g.ph = ph; g.pt = 0; g.pT = T; };
    // 這一次怎麼數：穩穩的、越來越快、最後四個字突然衝、「が」之後停一拍、偶爾一口氣數完
    const plan = () => {
      const k = g.round, L = ['even', 'accel', 'rush', 'pause'], quick = k > 2 && g.kind !== 'quick' && r() < 0.13; let kind = quick ? 'quick' : L[Math.floor(r() * 4)]; if (k === 0) kind = 'even'; else if (kind === g.kind) kind = L[(L.indexOf(kind) + 1) % 4];
      const T = quick ? 0.85 : Math.max(1.3, (2.6 - 0.07 * k) * (0.84 + r() * 0.3) * (st.fin ? 0.78 : 1)); g.kind = kind;
      const f = { even: u => u, quick: u => u, accel: u => 1 - (1 - u) ** 1.75, rush: u => (u <= 0.6 ? u * 1.25 : 0.75 + (u - 0.6) * 0.625), pause: u => (u <= 0.6 ? u * 0.78 : 0.76 + (u - 0.6) * 0.6) }[kind];
      g.at = KANA.map((_, i) => f((i + 1) / NK) * T); g.lit = 0; go('chant', T);
    };
    const reset = () => { Object.assign(g, { round: 0, kind: '', lit: 0, ct: 0.5 }); for (let i = 0; i < n; i++) { g.fly[i] = null; g.gr[i] = 0; } go('back', 0.5); };
    const sprinkle = (k, y = 6) => { for (let i = 0; i < k; i++) { const u = r() ** 0.72; sim.coin((r() * 2 - 1) * (hw - 1), Z0 - 1.3 - u * (Z0 - Z1 - 1.8), { y: y + r() * 2, vy: -1, life: 13, k: r() < (st.fin ? 0.14 : 0.05) && u > 0.45 ? 5 : 1 }); } }; // 越靠北越多；大金幣只在北半邊
    // 飛回起點線：d 是先停多久（被抓到要先嚇一跳），T 是飛幾秒
    const home = p => { let best = p.x, bs = -1e9; for (let i = 0; i < 5; i++) { const x = Math.max(-hw + 0.9, Math.min(hw - 0.9, p.x + (r() - 0.5) * 9)); let s = -Math.abs(x - p.x) * 0.12 + r() * 0.8; for (const q of st.ps) { if (q === p) continue; const f = g.fly[q.i], qx = f ? f.x1 : q.x, qz = f ? f.z1 : q.z; s -= Math.max(0, 2.2 - hyp(qx - x, qz - Z0)); } if (s > bs) { bs = s; best = x; } } return best; }; // 落在起點線上比較空的地方
    const flyHome = (p, k, d, T) => { g.fly[p.i] = { k, t: 0, d, T, go: false, x1: home(p), z1: Z0 + (r() - 0.5) * 0.3 }; Object.assign(p, { vx: 0, vz: 0, dash: 0, bufA: 0, act: null }); };
    const pay3 = p => { const c = st.live ? Math.min(LOSS, p.coins) : 0; if (!c) return; p.coins -= c; sim.spill(p.x, p.z - 0.4, c, { own: p.i, v: 5, dir: -PI / 2, spread: 1.7, lock: 0.8 }); sim.ev('drop', { p: p.i, n: c, x: p.x, z: p.z }); }; // 飛回起點、落地的那一下才掉金幣（往前灑，誰都可以撿）
    const catchP = p => { if (st.live) g.caught[p.i]++; p.stun = 9; p.stunK = 'shock'; p.stunT = 0; flyHome(p, 'caught', SHOCK, 0.78); sim.ev('dcaught', { p: p.i, x: p.x, z: p.z }); };
    const touchP = p => { const v = st.fin ? PAYFIN : PAY; if (st.live) { g.touch[p.i]++; sim.give(p, v, 'touch'); } p.inv = 1.1; sim.ev('dtouch', { p: p.i, x: p.x, z: p.z, n: v }); p.yaw = PI; flyHome(p, 'touch', 0.2, 0.7); };
    const cycle = dt => {
      if (g.over) return; g.pt += dt; const ph = g.ph;
      if (ph === 'chant') { while (g.lit < NK && g.pt >= g.at[g.lit] - 1e-6) { g.lit++; sim.ev('dchant', { i: g.lit - 1, fin: st.fin ? 1 : 0 }); if (g.lit === NK - 3) pads(); } if (g.lit >= NK) { go('turn', TURN); sim.ev('dturn', {}); pads(); } }
      else if (ph === 'turn' && g.pt >= TURN) { go('watch', (st.fin ? 1 : 1.25) + r() * (st.fin ? 0.8 : 1.15)); sim.ev('dwatch', {}); }
      else if (ph === 'watch' && g.pt >= g.pT) { g.round++; g.lit = 0; go('back', BACK); sim.ev('dback', {}); pads(); }
      else if (ph === 'back' && g.pt >= g.pT) plan();
      for (const p of st.ps) { const i = p.i; if (g.fly[i]) { g.gr[i] = 0.45; continue; } if (p.stun > 0) { g.gr[i] = 0.35; continue; } g.gr[i] = Math.max(0, g.gr[i] - dt); /* 剛落地、剛被撞完：多給一點時間放開搖桿 */
        if (p.z < ZT && !p.air) touchP(p); else if (g.ph === 'watch' && g.pt > GRACE + lag(i) && g.gr[i] <= 0 && push(p)) catchP(p); }
    };
    const game = makeGame(env, mod, { shape: 'rect', hw, hd, edge: 'wall', a: 'dash', items: false, boxes: 0, dashV: 8, dashT: 0.2, dashCd: 1.5, kb: 6.5, hitUp: 4.2, stun: 0.7, hitDrop: 2 }, {
      init(s) { sim = s; st = s.st; g = { hw, hd, z0: hd - 1, z1: Z1, ph: 'back', pt: 0, pT: 0.8, round: 0, kind: '', at: [], lit: 0, over: false, ct: 0.5, fireT: 0, fly: st.ps.map(() => null), gr: st.ps.map(() => 0), touch: st.ps.map(() => 0), caught: st.ps.map(() => 0) }; st.ps.forEach((p, i) => { p.x = p.sx = seat(i); p.z = p.sz = Z0; p.yaw = PI; }); return g; },
      start() { reset(); g.touch.fill(0); g.caught.fill(0); st.ps.forEach((p, i) => { Object.assign(p, { x: seat(i), z: Z0, y: 0, vx: 0, vz: 0, vy: 0, air: false, stun: 0, stunK: null, inv: 0, dash: 0, yaw: PI }); if (p.bot) p.bot.go = 0; }); sprinkle(n + 3, 4); pads(); }, // 開場暖身時亂跑的人：開始的閃光那一下回到起點線
      warm(dt) { cycle(dt); }, // 開場說明的時候達摩就照樣數，可以先試試看（不扣錢也不加錢）
      update(dt) { if (!st.live) return; if (st.fin && !g.fire) { g.fire = true; g.fireT = 1.5; sim.ev('dfire', {}); } g.fireT = Math.max(0, g.fireT - dt); cycle(dt); g.ct -= dt; if (g.ct <= 0) { g.ct = (1 / (0.1 + 0.135 * n)) * (0.7 + r() * 0.6); if (st.coins.length < 8 + 5 * n) sprinkle(1); } },
      end() { g.over = true; g.ph = 'end'; for (const p of st.ps) if (g.fly[p.i]) { p.stun = Math.min(p.stun, 1); } },
      on: {
        mod: p => (g.ph === 'watch' && g.pt > GRACE + lag(p.i) && !push(p) ? 0 : WALK), // 盯著看的時候輕推（不到 0.3）不算動，但也不會前進，免得有人用蹭的
        can: p => !g.fly[p.i],
        move(p, dt) { // 飛回起點
          const f = g.fly[p.i]; if (!f) return false; f.t += dt; if (f.t < f.d) { p.vx = p.vz = 0; return true; }
          if (!f.go) { f.go = true; p.vx = (f.x1 - p.x) / f.T; p.vz = (f.z1 - p.z) / f.T; p.vy = 13 * f.T; p.air = true; if (f.k === 'caught') { p.stunK = 'tumble'; p.stunT = 0; } sim.ev('dfly', { p: p.i, x: p.x, z: p.z, caught: f.k === 'caught' ? 1 : 0 }); }
          else if (!p.air) { g.fly[p.i] = null; if (f.k === 'caught') pay3(p); p.vx = p.vz = 0; p.yaw = PI; if (p.stun > 0) p.stun = 0.16; } return true;
        },
      },
      bot(p, dt) {
        const I = p.in, b = (p.bot ||= { skill: 0.05 + r() * 0.95, greed: 0.35 + r() * 0.5, agg: r(), go: 0, stop: 9, tx: 0, t: 0, dT: 1 + r() * 2, seen: '' }), rush = b.greed; b.t -= dt; b.dT -= dt;
        if (b.seen !== g.ph + g.round) { b.seen = g.ph + g.round; // 每換一個階段想一次：什麼時候起步、什麼時候收腳
          if (g.ph === 'back') { b.go = 0.08 + r() * 0.3 + (1 - b.skill) * r() * 0.9; b.stop = 99; }
          else if (g.ph === 'chant') { const k = r(), gut = 0.35 + rush * 0.4; b.stop = k < gut ? 99 : g.at[Math.round(9 - r() * (1.4 + (1 - b.skill) * 3.4))] - r() * 0.1 + (r() < 0.3 ? 0.1 : 0); /* 一部分人賭到最後，一部分人先停（膽小的停得更早） */ }
          else if (g.ph === 'turn') b.late = 0.14 + r() * 0.16 + (1 - b.skill) * r() * 0.2 + (r() < 0.05 + (1 - b.skill) * 0.36 ? 0.2 + r() * 0.3 : 0); // 反應時間：有快有慢，偶爾恍神
          else if (g.ph === 'watch') b.early = r() < 0.03 + (1 - b.skill) * 0.07 ? g.pT - 0.1 - r() * 0.35 : 99; } // 偶爾忍不住偷跑
        let move = true; if (g.ph === 'end') move = false; else if (g.ph === 'back') move = g.pt > b.go; else if (g.ph === 'chant') move = g.pt + BACK > b.go && g.pt < b.stop; else { const T = g.ph === 'turn' ? g.pt : TURN + g.pt; move = b.stop > 90 && !b.held && T < b.late ? true : g.ph === 'watch' && g.pt > b.early; }
        b.held = g.ph === 'turn' || g.ph === 'watch' ? b.held || !move : false; if (p.stun > 0 || g.fly[p.i] || !move) { I.x = I.y = 0; return; }
        if (b.t <= 0) { b.t = 0.15 + r() * 0.2; let bv = 0.16 + 0.1 * (p.z < 0 ? 1 : 0), tx = null, tz = 0; if (b.lane == null || r() < 0.04) b.lane = Math.max(-hw + 1, Math.min(hw - 1, p.x + (r() - 0.5) * 5)); // 順路撿金幣：附近、不用回頭走太多的
          for (const c of st.coins) { if (c.y > 2 || (c.own === p.i && c.lock > -0.7)) continue; const ex = c.x - p.x, ez = c.z - p.z, e = hyp(ex, ez) + (ez > 0 ? ez * 1.5 : 0) + 0.5, v = ((c.k > 1 ? 3.2 : 1) * (0.7 + r() * 0.6)) / (e * e); if (v > bv) { bv = v; tx = c.x; tz = c.z; } }
          if (tx == null) { tx = b.lane; tz = Z1 - 1; const dz = p.z - tz; tx = p.x + (tx - p.x) * Math.min(1, 1.6 / Math.max(1, dz)); } b.tx = tx; b.tz = tz; }
        let dx = b.tx - p.x, dz = b.tz - p.z; const d = hyp(dx, dz) || 1; dx /= d; dz /= d; for (const q of st.ps) { if (q === p || g.fly[q.i]) continue; const ex = p.x - q.x, ez = p.z - q.z, e = hyp(ex, ez); if (e < 1.25) { dx += (ex / (e || 1)) * (1.25 - e) * 1.3; dz += (ez / (e || 1)) * (1.25 - e) * 0.5; } } // 不要擠成一坨
        const m = hyp(dx, dz) || 1, sp = d < 0.2 ? 0 : 1; I.x = (dx / m) * sp; I.y = (dz / m) * sp;
        if (st.live && p.dashCd <= 0 && b.dT <= 0 && (g.ph === 'chant' || g.ph === 'back')) { const safe = g.ph === 'back' || g.lit < 7 || (g.lit < 9 && r() < rush * 0.3); let foe = null; if (b.agg > 0.55) for (const q of st.ps) { if (q === p || q.inv > 0 || g.fly[q.i]) continue; const ex = q.x - p.x, ez = q.z - p.z, e = hyp(ex, ez); if (e < 2 && e > 0.6 && ez < 0.2) foe = [ex / e, ez / e]; }
          if (safe && (foe ? r() < 0.6 : dz / m < -0.8 && r() < 0.3 + rush * 0.4)) { if (foe) { I.x = foe[0]; I.y = foe[1]; } I.pa = 1; b.dT = (foe ? 5 : 1.4) + r() * 3 * (1.3 - rush); } else b.dT = 0.25 + r() * 0.4; }
      },
      hud() {
        const extra = g.touch.map(v => `摸到 ${v} 次`); if (g.ph === 'end') return { extra };
        if (danger()) return { say: '不要動！', pic: 'stop', tone: 'warn', extra }; if (warned()) return { say: '要回頭了！', pic: 'daruma', tone: 'gold', extra }; /* 黃色＝準備停、紅色＝不要動，兩種不會搞混 */ if (g.fireT > 0) return { say: '達摩發火了！', pic: 'daruma', tone: 'warn', extra }; return { say: '往前走！', pic: 'walk', tone: '', extra };
      },
      pad(p) {
        const f = g.fly[p.i], pay = st.fin ? PAYFIN : PAY; if (f?.k === 'touch') return { a: '衝', big: '摸到', pic: 'daruma', tone: 'gold', note: `摸到達摩 +${pay}` };
        if (f) return { a: '衝', big: '飛', pic: 'stop', tone: 'danger', note: '動了！彈回起點' }; if (danger()) return { a: '衝', ai: 'bolt', pic: 'stop', tone: 'stop', note: '不要動！' }; /* stop：整支手機換成深藍底紅白斜紋框，搖桿和按鍵變灰打上禁止記號（紅色玩家平常就是紅底，只變紅看不出來） */
        if (g.ph === 'end') return { a: '衝' }; if (warned()) return { a: '衝', ai: 'bolt', pic: 'daruma', tone: 'warn', note: '要回頭了！準備停' }; /* warn：橘紅色的框。金色留給好事 */ return { a: '衝', ai: 'bolt', pic: 'walk', note: st.fin ? `達摩發火了！摸到 +${pay}` : `往上推搖桿，摸到達摩 +${pay}` };
      },
      score() { return { touch: g.touch.slice(), caught: g.caught.slice() }; },
    });
    return game;
  },
  // 選單上的樣子：達摩自己數、自己回頭
  preview(V) {
    const DR = V.DR; if (!DR?.Scene) return null; const { hw, hd } = SIZE(4), sc = new DR.Scene({ hw, hd, z0: hd - 1, z1: -hd + 1, stage: V.stage }); V.root.add(sc.g); let ph = 'back', pt = 0, pT = 0.6, lit = 0;
    return { update(dt, t) { pt += dt; if (ph === 'chant') { const k = Math.min(NK, Math.floor((pt / pT) * NK)); while (lit < k) sc.beat(lit++); } if (pt >= pT) { pt = 0; if (ph === 'chant') { ph = 'turn'; pT = TURN; sc.turn(); } else if (ph === 'turn') { ph = 'watch'; pT = 1.8; } else if (ph === 'watch') { ph = 'back'; pT = BACK; } else { ph = 'chant'; pT = 2.6; lit = 0; } } if (ph === 'back') lit = 0; sc.update(dt, t, { ph, pt, pT, lit, warn: 1, fin: false }); }, dispose() { V.root.remove(sc.g); sc.dispose(); } };
  },
  // 畫面：參道、達摩、假名燈籠；毛孩的躡手躡腳和木頭人姿勢
  view(V, game) {
    const DR = V.DR; if (!DR?.Scene) return null; const g0 = game.st.g, U = V.U, st0 = game.st, sc = new DR.Scene({ hw: g0.hw, hd: g0.hd, z0: g0.z0, z1: g0.z1, stage: V.stage, fx: V.fx }); V.root.add(sc.g); const F = this.cam(st0.ps.length).f, ext = st0.ps.map(() => ({ sneak: 0, freeze: 0 })), cheer = st0.ps.map(() => ({ mood: 'cheer', blink: 0 })), reach = st0.ps.map(() => ({ act: 'grab', actT: 0, blink: 0, yaw: PI })), still = st0.ps.map(() => 0); let zoom = 0;
    const at = (i, out) => { const a = V.actor(i); if (a?.on) a.pet.anchor('top', out); else out.set(0, -9, 0); };
    return {
      update(st, dt, ph, evs) {
        const g = st.g, t = V.time(), w = g.ph === 'watch', w2 = w || g.ph === 'turn';
        for (const e of evs || []) {
          if (e.k === 'dchant') sc.beat(e.i); else if (e.k === 'dturn') { sc.turn(); zoom = 1; } else if (e.k === 'dcaught') sc.caught(e.p, e.x, e.z);
          else if (e.k === 'dfly') { V.fx.dust(e.x, 0.1, e.z, e.caught ? 12 : 6, { v: 2.6, s: 0.2 }); if (e.caught) V.fx.ring(e.x, e.z, '#ff5a4f', 1.5); }
          else if (e.k === 'dtouch') { sc.touch(e.x, e.n); V.pop(e.x + (e.x > g.hw - 2 ? -0.95 : 0.95), 0.75, e.z + 0.2, '+' + e.n); } /* 加分跳在毛孩的頭旁邊（注連繩南邊），不要疊到達摩和繪馬 */
        }
        st.ps.forEach((p, i) => { // 毛孩的姿勢：盯著看的時候沒在動的整隻僵住，平常躡手躡腳
          const a = V.actor(i), f = g.fly[i]; if (!a) return; if (f?.k === 'touch') { a.lift = 0; still[i] = 0; if (f.go) a.ext = cheer[i]; else { reach[i].actT = f.t; a.ext = reach[i]; } return; } /* 先伸手摸一下，再歡呼著彈回去 */ if (f?.go && dt > 0) V.fx.dust(p.x, p.y + 0.5, p.z, 1, { s: 0.16, v: 0.3, up: 0.3, c: '#ffffff' });
          const x = ext[i], push = Math.hypot(p.in.x, p.in.y) > 0.3 || p.dash > 0, hold = w2 && !push && p.stun <= 0 && !p.air && !f; still[i] = hold ? still[i] + dt : 0; x.tag = !(f?.k === 'caught'); /* 被抓到到落地：收起名牌，只看驚嘆號 */
          // 憋住：先用 0.16 秒跨出一個誇張的大步，再整隻凍在那裡發抖
          const s0 = still[i], step = hold && s0 < 0.16; if (hold) a.pet.ph = (i % 2 ? PI : 0) - 0.55; x.freeze = hold && !step ? 1 : 0; x.lean = hold ? (i % 2 ? 0.5 : -0.5) : 0; x.yaw = hold ? PI + (i % 2 ? -0.6 : 0.6) * Math.min(1, s0 / 0.12) : p.yaw; /* 稍微側過身，從背後才看得到腳跨多開 */ x.speed = step ? 1.4 : hold ? 0 : p.spd; x.x = p.x + (hold && !step ? Math.sin(t * 52 + i * 2) * 0.03 : 0); x.sneak = hold || f || p.air || p.dash > 0 || p.stun > 0 ? 0 : p.spd > 0.05 ? 1 : 0.45; a.ext = x;
        });
        sc.update(dt, t, { ph: g.ph, pt: g.pt, pT: g.pT, lit: g.lit, warn: g.kind !== 'quick', fin: st.fin && g.ph !== 'end', at, hold: i => still[i] > 0.16 });
        // 定格：回頭的瞬間鏡頭往前一頓、整個畫面壓一層紅
        zoom = w2 ? Math.max(0.45, zoom - dt * 1.2) : U.damp(zoom, 0, 7, dt); const d = V.stage.dir; if (!d.a) d.f = F * (1 - 0.045 * zoom); V.stage.tint(w2 ? 0.26 : 0, [0.95, 0.62, 0.66]);
      },
      dispose() { V.stage.tint(0); V.root.remove(sc.g); sc.dispose(); st0.ps.forEach((_, i) => { const a = V.actor(i); if (a) { a.ext = null; a.lift = 0; } }); },
    };
  },
};
