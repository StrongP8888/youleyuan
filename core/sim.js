// 對戰模擬：所有設施共用的規則——移動、衝撞、跳、金幣、道具、掉出場外、電腦毛孩。
// 純邏輯，不碰畫面也不碰瀏覽器（Node 測試直接跑）。狀態全部放在 this.st，只有數字、字串、布林、陣列、物件。
// 座標：X 往右、Z 往鏡頭（南），場地中心在原點。玩家站在 y = 0。
import { clamp, lerp, TAU } from './util.js';
import { ITEMS } from './theme.js';

export const K = {
  R: 0.45, // 毛孩的碰撞半徑
  SPEED: 5.6, ACC: 38, DEC: 30, // 跑速與加減速
  DASH_V: 13.5, DASH_T: 0.2, DASH_CD: 0.85, // 衝撞：速度、持續、冷卻
  JUMP_V: 9.2, GRAV: 26, // 跳：最高約 1.6、滯空約 0.7 秒
  STUN: 0.95, INV: 1.2, KB: 8.5, // 被撞：暈多久、之後無敵多久、被撞飛的速度
  PICK: 0.8, // 吃金幣的距離
  BOX: 0.95, // 打開寶箱的距離
  COIN_MAX: 240, // 場上金幣上限
};
const hyp = Math.hypot;
const wrap = a => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };
const TIMERS = ['boost', 'gum', 'magnet', 'rainbow', 'tiny', 'giant', 'x2', 'wet', 'dizzy', 'ram', 'lock']; // 會倒數的狀態（秒）

export class Sim {
  // env：{ ps 選手清單（p.i 是編號）, rng() }；cfg：{ shape: 'rect'|'round'|'strip', hw, hd, r, edge: 'wall'|'fall', a: 'dash'|'jump', items: true 或可以出的道具 id 清單, boxes: 3, boxEvery: 5, buff: 金寶箱的比例, fallLoss: 0.3, hitDrop: 3, ghost: 毛孩互相穿過去 }
  // shape 'strip'：一條往 -z 無限延伸的長條（卡丁車、闖關用）。左右是牆（±hw），前後是一個會移動的視窗 st.zf（最前面）～st.zb（最後面），由設施每格更新；跑出後面會呼叫 on.behind(p)。
  constructor(env, cfg = {}) {
    this.env = env; this.rng = env.rng; this.cfg = { shape: 'rect', hw: 10, hd: 6, r: 6, edge: 'wall', a: 'dash', items: true, boxes: 3, boxEvery: 5, buff: 0.4, fallLoss: 0.3, hitDrop: 3, rad: 1, carry: 0, zf: -14, zb: 6, outT: 1.7, hitUp: 5.5, stun: K.STUN, dashV: K.DASH_V, dashT: K.DASH_T, dashCd: K.DASH_CD, ...cfg };
    const c = this.cfg, n = env.ps.length; this.on = {}; // 給設施掛的回呼：hit(v, by, how)、fall(p, by)、coin(p, coin)、mod(p) → 速度倍率、can(p)、spawn(p)、touch(a, b)、act(p, ix, iz) 自訂 A 鍵（回傳 true＝處理掉了）、move(p, dt, ctl, ix, iz) 自訂操控（回傳 true＝不用預設的）、behind(p)、botHit、botTick
    this.st = { t: 0, live: false, shape: c.shape, hw: c.hw, hd: c.hd, r: c.r, zf: c.zf, zb: c.zb, edge: c.edge, a: c.a, ps: [], coins: [], boxes: [], things: [], clouds: [], ev: [], n: 1, boxT: 2.5 };
    env.ps.forEach((p, i) => { const a = (i / n) * TAU + Math.PI / 2, R = c.shape === 'round' ? c.r * 0.62 : 1, strip = c.shape === 'strip', x = strip ? ((i % 4) - 1.5) * (c.hw / 2.3) * (Math.floor(i / 4) % 2 ? -1 : 1) : c.shape === 'round' ? Math.cos(a) * R : Math.cos(a) * c.hw * 0.62, z = strip ? c.zb - 3.5 - Math.floor(i / 4) * 2.6 : c.shape === 'round' ? Math.sin(a) * R : Math.sin(a) * c.hd * 0.6;
      this.st.ps.push({ i, x, z, y: 0, vx: 0, vz: 0, vy: 0, yaw: strip ? Math.PI : Math.atan2(-x, -z), coins: 0, item: null, roll: 0, next: null, dash: 0, dashCd: 0, stun: 0, stunK: null, stunT: 0, inv: 0, out: 0, boost: 0, gum: 0, magnet: 0, rainbow: 0, tiny: 0, giant: 0, x2: 0, wet: 0, dizzy: 0, ram: 0, lock: 0, size: 1, act: null, actT: 0, air: false, spd: 0, bufA: 0, bufB: 0, combo: 0, comboT: 0, lastHit: -1, lastHitT: -9, hits: 0, hurt: 0, got: 0, falls: 0, used: 0, opened: 0, sx: x, sz: z, in: { x: 0, y: 0, a: false, pa: 0, pb: 0 }, bot: null }); });
  }
  ev(k, o) { const e = { ...o, k }; this.st.ev.push(e); return e; } // 事件：這一格發生了什麼（主機拿去放音效、震手機；畫面拿去放特效）。主機每格收走
  // ───────── 場地 ─────────
  rad(p) { return K.R * this.cfg.rad * p.size * (p.tiny > 0 ? 0.7 : 1) * (p.giant > 0 ? 1.5 : 1); } // 這一隻現在的碰撞半徑
  vmul(p) { return (p.boost > 0 ? 1.5 : 1) * (p.rainbow > 0 ? 1.3 : 1) * (p.tiny > 0 ? 0.6 : 1) * (p.giant > 0 ? 0.92 : 1) * (p.wet > 0 ? 0.62 : 1) * (this.on.mod?.(p) ?? 1); } // 各種狀態加起來的速度倍率
  inside(x, z, m = 0) { const s = this.st; return s.shape === 'round' ? hyp(x, z) <= s.r - m : s.shape === 'strip' ? Math.abs(x) <= s.hw - m && z <= s.zb + 3 && z >= s.zf - 60 : Math.abs(x) <= s.hw - m && Math.abs(z) <= s.hd - m; }
  randSpot(m = 1) { const s = this.st, r = this.rng; if (s.shape === 'round') { const a = r() * TAU, d = Math.sqrt(r()) * (s.r - m); return [Math.cos(a) * d, Math.sin(a) * d]; } if (s.shape === 'strip') return [(r() * 2 - 1) * (s.hw - m), s.zf + m + r() * Math.max(0.1, s.zb - s.zf - m * 2)]; return [(r() * 2 - 1) * (s.hw - m), (r() * 2 - 1) * (s.hd - m)]; }
  farSpot(m = 1.2, tries = 6) { let best = null, bd = -1; for (let i = 0; i < tries; i++) { const q = this.randSpot(m); let d = 1e9; for (const p of this.st.ps) if (!p.out) d = Math.min(d, hyp(p.x - q[0], p.z - q[1])); if (d > bd) { bd = d; best = q; } } return best; } // 離大家最遠的隨機點（重生、放東西用）
  // ───────── 金幣 ─────────
  // own：誰掉的；lock：還要幾秒才能被吃（掉出來的金幣先飛一下；掉的人自己要再多等 0.7 秒）
  coin(x, z, o = {}) { const s = this.st; if (s.coins.length >= K.COIN_MAX) return null; const c = { id: s.n++, x, z, y: o.y ?? 0, vx: o.vx || 0, vz: o.vz || 0, vy: o.vy || 0, k: o.k || 1, t: 0, life: o.life ?? 12, own: o.own ?? -1, lock: o.lock ?? 0, fl: o.fl ? 1 : 0 }; /* fl：浮在半空不會掉（要跳起來吃） */ s.coins.push(c); return c; }
  // 從某一點噴出 n 枚金幣（被撞、爆炸、落水）
  spill(x, z, n, o = {}) { const r = this.rng; for (let i = 0; i < n; i++) { const a = (o.dir ?? r() * TAU) + (o.dir == null ? 0 : (r() - 0.5) * (o.spread ?? 2.4)), v = (o.v ?? 4.2) * (0.55 + r() * 0.7); this.coin(x, z, { y: 0.7, vx: Math.cos(a) * v, vz: Math.sin(a) * v, vy: 5 + r() * 3.5, life: o.life ?? 8, own: o.own ?? -1, lock: o.lock ?? 0.3 }); } }
  give(p, n, why = '') { if (n <= 0) return; p.coins += n; p.got += n; this.ev('give', { p: p.i, n, why }); }
  // ───────── 被打 ─────────
  // how：dash cookie rainbow giant yarn pie splash popper jelly zap bar hammer…；o：{ drop, kb 擊飛速度, dx dz 方向, up, stun, kind：'tumble' 撞飛｜'slip' 滑倒｜'zap' 被電｜'flat' 被打扁 }
  hit(v, by, how, o = {}) {
    if (v.out || v.inv > 0 || v.rainbow > 0 || v.giant > 0) return false;
    if (v.gum > 0 && how !== 'fall') { v.gum = 0; v.inv = 0.7; this.ev('block', { p: v.i, x: v.x, z: v.z }); return false; }
    const s = this.st, live = s.live, kind = o.kind || (how === 'jelly' ? 'slip' : how === 'zap' ? 'zap' : 'tumble'); let dx = o.dx ?? 0, dz = o.dz ?? 0; const d = hyp(dx, dz) || 1; dx /= d; dz /= d;
    v.stun = o.stun ?? (kind === 'slip' ? 1.15 : kind === 'zap' ? 0.75 : kind === 'flat' ? 1.05 : this.cfg.stun); v.stunK = kind; v.stunT = 0; v.dash = 0; v.boost = 0; v.ram = 0; v.act = null; v.bufA = v.bufB = 0;
    if (kind === 'zap') { v.vx *= 0.2; v.vz *= 0.2; v.tiny = 3; } else if (kind === 'flat') { const kb = o.kb ?? 2.5; v.vx = dx * kb; v.vz = dz * kb; } else { const kb = o.kb ?? (kind === 'slip' ? 5 : K.KB); if (kind === 'slip' && !o.dx && !o.dz) { const m = hyp(v.vx, v.vz) || 1; dx = v.vx / m; dz = v.vz / m; } v.vx = dx * kb; v.vz = dz * kb; if (kind === 'tumble') { v.vy = o.up ?? this.cfg.hitUp; v.air = v.vy > 0; } }
    const n = live ? Math.min(v.coins, o.drop ?? this.cfg.hitDrop) : 0; if (n > 0) { v.coins -= n; this.spill(v.x, v.z, n, { own: v.i }); this.ev('drop', { p: v.i, n, x: v.x, z: v.z }); }
    v.hurt++; if (by && by !== v) { by.hits++; v.lastHit = by.i; v.lastHitT = s.t; }
    this.ev('hit', { p: v.i, by: by ? by.i : -1, how, x: v.x, z: v.z, n }); this.on.hit?.(v, by, how); return true;
  }
  // ───────── 寶箱與道具 ─────────
  // 寶箱兩種：'toy' 玩具箱（開出可以丟的東西，拿在手上按 B 用）｜'buff' 金寶箱（碰到當場生效）。沒指定就看場上缺哪一種
  box(x, z, kind) { const s = this.st; if (!kind) { const nt = s.boxes.filter(b => b.kind === 'toy').length, nb = s.boxes.length - nt; kind = nt === 0 && nb > 0 ? 'toy' : nb === 0 && nt > 0 ? 'buff' : this.rng() < this.cfg.buff ? 'buff' : 'toy'; } const b = { id: s.n++, x, z, t: 0, kind }; s.boxes.push(b); return b; }
  pickItem(p, kind = 'toy') { // 名次越後面，抽到強道具的機會越高
    const ps = this.st.ps, n = ps.length, rank = ps.filter(q => q.coins > p.coins).length, pos = n > 1 ? rank / (n - 1) : 0.5, allow = this.cfg.items === true ? null : this.cfg.items; let L = ITEMS.filter(it => it.kind === kind && (!allow || allow.includes(it.id))); if (!L.length) L = ITEMS.filter(it => it.kind === kind);
    let tot = 0; const w = L.map(it => { const v = lerp(it.w0, it.w1, pos); tot += v; return v; }); let r = this.rng() * tot; for (let i = 0; i < w.length; i++) { r -= w[i]; if (r <= 0) return L[i].id; } return L[0].id;
  }
  buff(p, id) { // 當場生效的 Buff
    if (id === 'cookie') p.boost = 4; else if (id === 'gum') p.gum = 10; else if (id === 'magnet') p.magnet = 7; else if (id === 'x2') p.x2 = 8; else if (id === 'giant') { p.giant = 6; p.tiny = 0; p.wet = 0; }
    else if (id === 'rainbow') { p.rainbow = 5; p.tiny = 0; p.wet = 0; p.dizzy = 0; p.stun = 0; p.stunK = null; } else if (id === 'jackpot') { if (this.st.live) this.give(p, 5, 'chest'); }
    this.ev('buff', { p: p.i, item: id, x: p.x, z: p.z });
  }
  // 丟東西會稍微幫忙瞄準：面向前方 cone 弧度以內、range 以內最順手的那一隻
  aim(p, range, cone) { const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw); let best = null, bs = 1e9; for (const q of this.st.ps) { if (q === p || q.out) continue; const ex = q.x - p.x, ez = q.z - p.z, e = hyp(ex, ez); if (e > range || e < 0.3) continue; const a = Math.acos(clamp((ex * fx + ez * fz) / e, -1, 1)); if (a > cone) continue; const sc = a * 4 + e * 0.15; if (sc < bs) { bs = sc; best = q; } } if (!best) return { dx: fx, dz: fz, d: 0, q: null }; const ex = best.x - p.x, ez = best.z - p.z, e = hyp(ex, ez); return { dx: ex / e, dz: ez / e, d: e, q: best }; }
  use(p) {
    const id = p.item, s = this.st, cv = this.cfg.carry, cx = p.vx * cv, cz = p.vz * cv; let fx = Math.sin(p.yaw), fz = Math.cos(p.yaw); if (!id) return; p.item = null; p.used++;
    const add = o => { const t = { id: s.n++, t: 0, own: p.i, vx: 0, vz: 0, ...o }; s.things.push(t); return t; };
    if (id === 'jelly') { const mine = s.things.filter(t => t.k === 'jelly' && t.own === p.i); if (mine.length >= 3) s.things.splice(s.things.indexOf(mine[0]), 1); add({ k: 'jelly', x: p.x - fx * 1.0, z: p.z - fz * 1.0, life: 16 }); }
    else if (id === 'cloud') s.clouds.push({ id: s.n++, t: 0, by: p.i, at: 0.9 });
    else {
      const A = this.aim(p, id === 'pie' ? 10 : id === 'hand' ? 7 : id === 'splash' ? 8.5 : id === 'yarn' ? 9 : 6, id === 'yarn' ? 0.3 : 0.5); fx = A.dx; fz = A.dz; if (!cv) p.yaw = Math.atan2(fx, fz); p.act = 'throw'; p.actT = 0;
      if (id === 'yarn') add({ k: 'yarn', x: p.x + fx * 0.95, z: p.z + fz * 0.95, vx: fx * 11 + cx, vz: fz * 11 + cz, life: 5, n: 3, roll: 0 });
      else if (id === 'pie') add({ k: 'pie', x: p.x + fx * 0.8, z: p.z + fz * 0.8, vx: fx * 17 + cx, vz: fz * 17 + cz, life: 0.62 });
      else if (id === 'hand') add({ k: 'hand', x: p.x, z: p.z, dx: fx, dz: fz, len: 0.6, back: false, life: 2 });
      else if (id === 'popper') add({ k: 'popper', x: p.x + fx * 0.9, z: p.z + fz * 0.9, vx: fx * 7.5 + cx, vz: fz * 7.5 + cz, life: 1.4 });
      else if (id === 'splash') { const q = A.q, d = q ? clamp(A.d, 2.5, 8.5) : 5.5, T = 0.5 + d * 0.035, tx = q ? q.x + q.vx * T * 0.8 : p.x + fx * d + cx * T, tz = q ? q.z + q.vz * T * 0.8 : p.z + fz * d + cz * T; add({ k: 'splash', x: p.x, z: p.z, y: 1, x0: p.x + fx * 0.5, z0: p.z + fz * 0.5, tx, tz, T, h: 1.6 + d * 0.16, life: T + 0.2 }); }
    }
    this.ev('use', { p: p.i, item: id, x: p.x, z: p.z });
  }
  boom(x, z, r, by, o = {}) { // 範圍爆炸：把人炸飛、把金幣和道具往外推
    const s = this.st; for (const q of s.ps) { if (q.out) continue; const d = hyp(q.x - x, q.z - z); if (d < r + K.R * 0.5) this.hit(q, by, o.how || 'popper', { drop: o.drop ?? 4, dx: q.x - x || 0.01, dz: q.z - z, kb: (o.kb ?? 10) * (1 - (d / (r + 1)) * 0.5), up: 7 }); }
    for (const c of s.coins) { const d = hyp(c.x - x, c.z - z); if (d < r && c.y < 1) { const k = (1 - d / r) * 7 / (d || 1); c.vx += (c.x - x) * k; c.vz += (c.z - z) * k; c.vy = 3.5 + this.rng() * 2; c.lock = Math.max(c.lock, 0.15); } }
    s.things = s.things.filter(t => !(t.k === 'jelly' && hyp(t.x - x, t.z - z) < r)); this.ev('boom', { x, z, r, by: by ? by.i : -1 });
  }
  soak(x, z, r, by) { // 水球炸開：潑到的人滑一下、濕答答跑不快
    for (const q of this.st.ps) { if (q.out) continue; const d = hyp(q.x - x, q.z - z); if (d < r + this.rad(q) * 0.5 && q.y < 1.6) { if (this.hit(q, by, 'splash', { drop: 3, dx: q.x - x || 0.01, dz: q.z - z, kb: 5.5, up: 3.5, stun: 0.55 })) q.wet = 3; } } this.ev('water', { x, z, r });
  }
  // ───────── 一格 ─────────
  // live = false 是開場的暖身：可以跑、可以撞，但不掉幣、不出金幣和泡泡（由設施決定什麼時候 live）
  step(dt) {
    const s = this.st, c = this.cfg, ps = s.ps; s.t += dt;
    for (const p of ps) this.move(p, dt);
    { const n = ps.length, o = (s.k = ((s.k || 0) + 1) % 840) % n; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { const a = ps[(i + o) % n], b = ps[(j + o) % n]; if (a.i < b.i) this.touch(a, b); else this.touch(b, a); } } /* 每一格從不同的人開始算碰撞：一個人同時撞到好幾個人時只有先算到的那個會被撞飛，固定從 0 號開始的話前面的座位比較常被撞（第五輪國王餅量到：8 人時被撞次數從 4.8 遞減到 3.3）。touch(a, b) 還是保持 a 的編號比較小 */
    for (const p of ps) this.bound(p, dt);
    this.stepCoins(dt); this.stepThings(dt);
    if (s.live && c.items && c.boxes > 0) { const n = ps.length, max = c.boxes + (n > 6 ? 2 : n > 4 ? 1 : 0); s.boxT -= dt; if (s.boxT <= 0 && s.boxes.length < max) { s.boxT = c.boxEvery * (n > 4 ? 0.8 : 1) * (0.7 + this.rng() * 0.6); /* 人多：寶箱多一點、來得快一點 */ const q = this.farSpot(1.4, 5); this.box(q[0], q[1]); } else if (s.boxT <= 0) s.boxT = 1; }
    for (const b of s.boxes) b.t += dt;
    if (s.shape === 'strip') { const zb = s.zb + 3; s.coins = s.coins.filter(c => c.z <= zb); s.boxes = s.boxes.filter(b => b.z <= zb); s.things = s.things.filter(t => t.k === 'hand' || t.k === 'splash' || (t.z <= zb + 2 && t.z >= s.zf - 30)); } // 長條場地：落到視窗後面的東西收掉
  }
  move(p, dt) {
    const s = this.st, I = p.in; p.stunT += dt; p.inv = Math.max(0, p.inv - dt); p.dashCd = Math.max(0, p.dashCd - dt); p.bufA = Math.max(0, p.bufA - dt); p.bufB = Math.max(0, p.bufB - dt); p.comboT -= dt; if (p.comboT <= 0) p.combo = 0;
    for (const k of TIMERS) if (p[k] > 0) p[k] = Math.max(0, p[k] - dt); if (p.act) { p.actT += dt; if (p.actT > (p.actD || 0.45)) { p.act = null; p.actD = 0; } }
    if (I.pa > 0) { I.pa = 0; p.bufA = 0.2; } if (I.pb > 0) { I.pb = 0; p.bufB = 0.25; }
    if (p.out > 0) { p.out -= dt; if (p.out <= 0) this.respawn(p); return; }
    if (p.roll > 0) { p.roll -= dt; if (p.roll <= 0) { p.roll = 0; p.item = p.next; p.next = null; this.ev('got', { p: p.i, item: p.item }); } }
    const ctl = p.stun <= 0;
    if (!ctl) { p.stun -= dt; if (!this.on.move?.(p, dt, false, 0, 0)) { const f = Math.exp(-(p.stunK === 'slip' ? 1.1 : p.air ? 0.6 : 4.5) * dt); p.vx *= f; p.vz *= f; } if (p.stun <= 0) { p.stun = 0; p.stunK = null; p.inv = Math.max(p.inv, K.INV); } }
    else {
      let ix = I.x, iz = I.y; const m = hyp(ix, iz); if (m > 1) { ix /= m; iz /= m; } if (p.dizzy > 0) { ix = -ix; iz = -iz; } /* 被奶油派砸到：左右前後顛倒 */
      const vmax = K.SPEED * this.vmul(p);
      if (this.on.move?.(p, dt, true, ix, iz)) { /* 設施自己管怎麼動（卡丁車、跑步機） */ }
      else if (p.dash > 0) { p.dash -= dt; if (p.dash <= 0) { p.dash = 0; const k = Math.min(1, K.SPEED / this.cfg.dashV); p.vx *= k; p.vz *= k; } }
      else { const tx = ix * vmax, tz = iz * vmax, ex = tx - p.vx, ez = tz - p.vz, e = hyp(ex, ez), a = (m > 0.05 ? K.ACC : K.DEC) * (p.air ? 0.55 : 1) * dt; if (e <= a) { p.vx = tx; p.vz = tz; } else { p.vx += (ex / e) * a; p.vz += (ez / e) * a; } }
      const act = p.bufA > 0 && this.canAct(p) ? this.on.act?.(p, ix, iz, m) : null; /* 設施自訂的 A 鍵：true＝用掉了、'wait'＝先留著等一下再試、其他＝照預設（衝或跳） */
      if (act === true) p.bufA = 0; else if (act === 'wait') { /* 等 */ } else if (p.bufA > 0 && this.canAct(p)) { if (s.a === 'none') p.bufA = 0; else if (s.a === 'jump') { if (!p.air) { p.bufA = 0; p.vy = K.JUMP_V; p.air = true; this.ev('jump', { p: p.i, x: p.x, z: p.z }); } } else if (p.dashCd <= 0 && p.dash <= 0) { p.bufA = 0; const dx = m > 0.25 ? ix / (m > 1 ? 1 : m) : Math.sin(p.yaw), dz = m > 0.25 ? iz / (m > 1 ? 1 : m) : Math.cos(p.yaw), d = hyp(dx, dz) || 1; p.vx = (dx / d) * this.cfg.dashV; p.vz = (dz / d) * this.cfg.dashV; p.yaw = Math.atan2(dx, dz); p.dash = this.cfg.dashT; p.dashCd = p.boost > 0 ? 0.35 : this.cfg.dashCd; this.ev('dash', { p: p.i, x: p.x, z: p.z, yaw: p.yaw }); } }
      if (p.bufB > 0 && p.item && s.live) { p.bufB = 0; this.use(p); }
    }
    p.x += p.vx * dt; p.z += p.vz * dt;
    if (p.air) { p.vy -= K.GRAV * dt; p.y += p.vy * dt; if (p.y <= 0 && p.vy < 0) { p.y = 0; p.vy = 0; p.air = false; if (s.edge !== 'fall' || this.inside(p.x, p.z, -0.12)) this.ev('land', { p: p.i, x: p.x, z: p.z }); } }
    const sp = hyp(p.vx, p.vz); p.spd = sp / K.SPEED; if (sp > 0.6 && p.lock <= 0 && (ctl || p.stunK === 'slip')) { const w = Math.atan2(p.vx, p.vz); p.yaw += wrap(w - p.yaw) * (1 - Math.exp(-(p.stunK === 'slip' ? 3 : 16) * dt)); }
  }
  canAct(p) { return p.stun <= 0 && !p.out && (this.on.can?.(p) ?? true); }
  // 兩隻碰在一起：誰在衝、誰無敵
  touch(a, b) {
    if (a.out || b.out || this.cfg.ghost) return; /* ghost：毛孩互相穿過去、不能衝撞（水球迷宮） */ const dx = b.x - a.x, dz = b.z - a.z, d = hyp(dx, dz), R = this.rad(a) + this.rad(b); if (d >= R || Math.abs(a.y - b.y) > 0.95 * Math.max(a.size, b.size)) return;
    const nx = d > 1e-4 ? dx / d : 1, nz = d > 1e-4 ? dz / d : 0, how = p => (p.rainbow > 0 ? 'rainbow' : p.giant > 0 ? 'giant' : p.boost > 0 ? 'cookie' : 'dash'), atk = (p, q, sx, sz) => (p.stun > 0 ? 0 : p.rainbow > 0 || p.giant > 0 ? 3 : (p.dash > 0 || p.boost > 0 || p.ram > 0) && (p.vx - q.vx) * sx + (p.vz - q.vz) * sz > 2.5 ? (p.boost > 0 ? 2 : 1) : 0), A = atk(a, b, nx, nz), B = atk(b, a, -nx, -nz);
    this.on.touch?.(a, b);
    if (A && B && A === B && A < 3) { if (a.dash > 0 || b.dash > 0) { for (const [p, s] of [[a, -1], [b, 1]]) { p.vx = nx * s * 6.5; p.vz = nz * s * 6.5; p.dash = 0; p.stun = Math.max(p.stun, 0.28); p.stunK = p.stunK || 'dizzy'; p.stunT = 0; p.inv = Math.max(p.inv, 0.3); } this.ev('clash', { a: a.i, b: b.i, x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }); } }
    else if (A > B && b.stun <= 0) { if (this.hit(b, a, how(a), { dx: nx, dz: nz, kb: this.cfg.kb })) { if (a.dash > 0) { a.vx *= 0.35; a.vz *= 0.35; a.dash = 0; } } else if (a.dash > 0 && !b.rainbow && !b.giant) { a.vx = -nx * 5; a.vz = -nz * 5; a.dash = 0; } }
    else if (B > A && a.stun <= 0) { if (this.hit(a, b, how(b), { dx: -nx, dz: -nz, kb: this.cfg.kb })) { if (b.dash > 0) { b.vx *= 0.35; b.vz *= 0.35; b.dash = 0; } } else if (b.dash > 0 && !a.rainbow && !a.giant) { b.vx = nx * 5; b.vz = nz * 5; b.dash = 0; } }
    // 不管誰撞誰，都要推開，不能疊在一起
    const push = (R - d) / 2 + 0.001, ka = (a.stun > 0 && a.air ? 0.3 : 1) * (a.giant > 0 ? 0.2 : 1), kb = (b.stun > 0 && b.air ? 0.3 : 1) * (b.giant > 0 ? 0.2 : 1); a.x -= nx * push * ka; a.z -= nz * push * ka; b.x += nx * push * kb; b.z += nz * push * kb;
    const rv = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz; if (rv < 0 && !A && !B) { const j = rv * 0.5; a.vx += nx * j; a.vz += nz * j; b.vx -= nx * j; b.vz -= nz * j; }
  }
  bound(p, dt) {
    if (p.out) return; const s = this.st, R = K.R * 0.9;
    if (s.shape === 'strip') { const mx = s.hw - this.rad(p) * 0.9, e = p.stun > 0 ? -0.5 : 0; if (p.x > mx) { p.x = mx; if (p.vx > 0) { this.on.wall?.(p, 1); p.vx *= e; } } else if (p.x < -mx) { p.x = -mx; if (p.vx < 0) { this.on.wall?.(p, -1); p.vx *= e; } } if (p.z < s.zf) p.z = s.zf; if (p.z > s.zb) this.on.behind?.(p); return; }
    if (s.edge === 'fall') { if (!p.air && !this.inside(p.x, p.z, -0.12)) this.fall(p); return; } // 在空中可以飛出去，落下來的地方不在台上就掉下去
    if (s.shape === 'round') { const d = hyp(p.x, p.z), m = s.r - R; if (d > m) { const nx = p.x / d, nz = p.z / d, vn = p.vx * nx + p.vz * nz; p.x = nx * m; p.z = nz * m; if (vn > 0) { const e = p.stun > 0 ? 1.5 : 1; p.vx -= nx * vn * e; p.vz -= nz * vn * e; } } }
    else { const mx = s.hw - R, mz = s.hd - R, e = p.stun > 0 ? -0.5 : 0; if (p.x > mx) { p.x = mx; if (p.vx > 0) p.vx *= e; } else if (p.x < -mx) { p.x = -mx; if (p.vx < 0) p.vx *= e; } if (p.z > mz) { p.z = mz; if (p.vz > 0) p.vz *= e; } else if (p.z < -mz) { p.z = -mz; if (p.vz < 0) p.vz *= e; } }
  }
  fall(p) { // 掉出場外：掉一部分金幣（噴回場上），過一會兒從天上掉回來
    const s = this.st, by = s.t - p.lastHitT < 3.2 && p.lastHit >= 0 ? s.ps[p.lastHit] : null, n = s.live ? Math.min(p.coins, Math.ceil(p.coins * this.cfg.fallLoss)) : 0, d = hyp(p.x, p.z) || 1, ex = (p.x / d), ez = (p.z / d);
    this.ev('fall', { p: p.i, x: p.x, z: p.z, by: by ? by.i : -1, n });
    if (n > 0) { p.coins -= n; const strip = s.shape === 'strip', m = s.shape === 'round' ? s.r - 1.1 : 0, bx = s.shape === 'round' ? ex * m : clamp(p.x, -s.hw + 1.1, s.hw - 1.1), bz = strip ? clamp(p.z, s.zf + 2, s.zb - 3) : s.shape === 'round' ? ez * m : clamp(p.z, -s.hd + 1.1, s.hd - 1.1); this.spill(bx, bz, n, { own: p.i, dir: strip ? -Math.PI / 2 : Math.atan2(-bz, -bx), spread: 2.2, v: 3.4, lock: 0.5 }); }
    Object.assign(p, { out: this.cfg.outT, falls: p.falls + 1, vx: 0, vz: 0, vy: 0, y: 0, air: false, dash: 0, stun: 0, stunK: null, boost: 0, gum: 0, magnet: 0, rainbow: 0, tiny: 0, giant: 0, x2: 0, wet: 0, dizzy: 0, ram: 0, act: null }); this.on.fall?.(p, by);
  }
  respawn(p) { p.vx = p.vz = 0; const q = this.on.spawn?.(p) || this.farSpot(this.st.shape === 'round' ? this.st.r * 0.45 + 0.5 : 2, 6); p.out = 0; p.x = q[0]; p.z = q[1]; p.y = 7; p.vy = -2; p.air = true; p.inv = 1.8; p.yaw = this.st.shape === 'strip' ? Math.PI : Math.atan2(-p.x, -p.z); this.ev('respawn', { p: p.i, x: p.x, z: p.z }); }
  stepCoins(dt) {
    const s = this.st, ps = s.ps, wall = s.edge !== 'fall'; let w = 0;
    for (let i = 0; i < s.coins.length; i++) {
      const c = s.coins[i]; c.t += dt; c.lock -= dt; let dead = c.t > c.life;
      if (!c.fl && (c.y > 0 || c.vy !== 0)) { c.vy -= 20 * dt; c.y += c.vy * dt; if (c.y <= 0) { if (!this.inside(c.x, c.z, 0)) dead = true; else if (c.vy < -3) { c.y = 0.001; c.vy *= -0.42; c.vx *= 0.6; c.vz *= 0.6; } else { c.y = 0; c.vy = 0; } } }
      if (c.vx || c.vz) { c.x += c.vx * dt; c.z += c.vz * dt; if (c.y <= 0) { const f = Math.exp(-5 * dt); c.vx *= f; c.vz *= f; if (hyp(c.vx, c.vz) < 0.15) c.vx = c.vz = 0; }
        if (wall) { if (s.shape === 'strip') { const mx = s.hw - 0.35; if (Math.abs(c.x) > mx) { c.x = Math.sign(c.x) * mx; c.vx *= -0.6; } } else if (s.shape === 'round') { const d = hyp(c.x, c.z), m = s.r - 0.35; if (d > m) { const nx = c.x / d, nz = c.z / d, vn = c.vx * nx + c.vz * nz; c.x = nx * m; c.z = nz * m; c.vx -= 1.6 * vn * nx; c.vz -= 1.6 * vn * nz; } } else { const mx = s.hw - 0.35, mz = s.hd - 0.35; if (Math.abs(c.x) > mx) { c.x = Math.sign(c.x) * mx; c.vx *= -0.6; } if (Math.abs(c.z) > mz) { c.z = Math.sign(c.z) * mz; c.vz *= -0.6; } } }
        else if (c.y <= 0 && c.vy === 0 && !this.inside(c.x, c.z, 0)) dead = true; }
      if (!dead && c.y < 1.15) { // 吃金幣（磁鐵會把附近的吸過來）
        let best = null, bd = 1e9; if (c.lock <= 0) for (const p of ps) { if (p.out || p.stun > 0 || (c.own === p.i && c.lock > -0.7)) continue; const d = hyp(p.x - c.x, p.z - c.z); if (p.magnet > 0 && d < 3.4 && d > 0.2) { const k = (14 * dt) / d; c.x += (p.x - c.x) * k * 0.9; c.z += (p.z - c.z) * k * 0.9; c.vx = c.vz = 0; } const e = d - (this.rad(p) - K.R); if (e < bd && Math.abs(p.y - c.y) < 1.2 * Math.max(1, p.size)) { bd = e; best = p; } }
        if (best && bd < K.PICK * (best.tiny > 0 ? 0.8 : 1) + (c.k > 1 ? 0.2 : 0) && s.live) { const v = c.k * (best.x2 > 0 ? 2 : 1); best.coins += v; best.got += v; best.combo = Math.min(12, best.combo + 1); best.comboT = 0.7; this.ev('coin', { p: best.i, v, x: c.x, y: c.y, z: c.z, c: best.combo, x2: best.x2 > 0 ? 1 : 0 }); this.on.coin?.(best, c); dead = true; }
      }
      if (!dead) s.coins[w++] = c;
    }
    s.coins.length = w;
  }
  stepThings(dt) {
    const s = this.st, ps = s.ps; let w = 0;
    for (let i = 0; i < s.boxes.length; i++) { const b = s.boxes[i], toy = b.kind !== 'buff'; let gone = false; if (b.t > 0.35) for (const p of ps) { if (p.out || p.stun > 0 || (toy && (p.item || p.roll > 0))) continue; if (hyp(p.x - b.x, p.z - b.z) < K.BOX + this.rad(p) - K.R && p.y < 1.2) { p.opened++; this.ev('box', { p: p.i, x: b.x, z: b.z, kind: b.kind }); if (toy) { p.next = this.pickItem(p, 'toy'); p.roll = 0.7; } else this.buff(p, this.pickItem(p, 'buff')); gone = true; break; } } if (!gone) s.boxes[w++] = b; } s.boxes.length = w; w = 0;
    for (let i = 0; i < s.things.length; i++) {
      const t = s.things[i], own = ps[t.own]; t.t += dt; let dead = t.t > t.life;
      if (t.k === 'jelly') { for (const p of ps) { if (p.out || p.y > 0.6 || (p.i === t.own && t.t < 1.1)) continue; if (hyp(p.x - t.x, p.z - t.z) < 0.78) { if (p.rainbow > 0) { dead = true; this.ev('squish', { x: t.x, z: t.z }); break; } if (p.inv > 0) continue; this.hit(p, own, 'jelly', { drop: 3 }); this.ev('squish', { x: t.x, z: t.z, p: p.i }); dead = true; break; } } }
      else if (t.k === 'yarn') {
        t.x += t.vx * dt; t.z += t.vz * dt; t.roll += hyp(t.vx, t.vz) * dt / 0.35;
        if (s.edge === 'fall') { if (!this.inside(t.x, t.z, -0.3)) dead = true; } else { let hitW = false; if (s.shape === 'strip') { const mx = s.hw - 0.4; if (Math.abs(t.x) > mx) { t.x = Math.sign(t.x) * mx; t.vx *= -1; hitW = true; } } else if (s.shape === 'round') { const d = hyp(t.x, t.z), m = s.r - 0.4; if (d > m) { const nx = t.x / d, nz = t.z / d, vn = t.vx * nx + t.vz * nz; t.x = nx * m; t.z = nz * m; t.vx -= 2 * vn * nx; t.vz -= 2 * vn * nz; hitW = true; } } else { const mx = s.hw - 0.4, mz = s.hd - 0.4; if (Math.abs(t.x) > mx) { t.x = Math.sign(t.x) * mx; t.vx *= -1; hitW = true; } if (Math.abs(t.z) > mz) { t.z = Math.sign(t.z) * mz; t.vz *= -1; hitW = true; } } if (hitW) { t.n--; this.ev('bounce', { x: t.x, z: t.z }); if (t.n < 0) dead = true; } }
        if (!dead) for (const p of ps) { if (p.out || (p.i === t.own && t.t < 0.4) || p.y > 0.9) continue; if (hyp(p.x - t.x, p.z - t.z) < 0.41 + this.rad(p)) { if (p.inv > 0 && p.rainbow <= 0 && p.giant <= 0) continue; this.hit(p, own, 'yarn', { drop: 4, dx: t.vx - p.vx * this.cfg.carry, dz: t.vz - p.vz * this.cfg.carry, kb: 9.5 }); dead = true; break; } }
        if (dead) this.ev('poof', { x: t.x, z: t.z });
      } else if (t.k === 'popper') { const f = Math.exp(-3.2 * dt); t.vx *= f; t.vz *= f; t.x += t.vx * dt; t.z += t.vz * dt; if (s.edge !== 'fall') { if (s.shape === 'round') { const d = hyp(t.x, t.z), m = s.r - 0.45; if (d > m) { t.x *= m / d; t.z *= m / d; t.vx = t.vz = 0; } } else { t.x = clamp(t.x, -s.hw + 0.45, s.hw - 0.45); if (s.shape !== 'strip') t.z = clamp(t.z, -s.hd + 0.45, s.hd - 0.45); } } if (dead) this.boom(t.x, t.z, 2.7, own); }
      else if (t.k === 'pie') { // 奶油派：直直飛，砸到第一個人
        t.x += t.vx * dt; t.z += t.vz * dt; if (!this.inside(t.x, t.z, -0.2)) { dead = true; if (s.edge !== 'fall') this.ev('splat', { x: t.x, z: t.z, y: 0.8 }); }
        if (!dead) for (const p of ps) { if (p.out || p.i === t.own || p.y > 1.4) continue; if (hyp(p.x - t.x, p.z - t.z) < 0.36 + this.rad(p)) { if (p.inv > 0 && p.rainbow <= 0 && p.giant <= 0) continue; if (this.hit(p, own, 'pie', { drop: 3, dx: t.vx - p.vx * this.cfg.carry, dz: t.vz - p.vz * this.cfg.carry, kb: 4.5, up: 3, stun: 0.6 })) p.dizzy = 3.5; this.ev('splat', { x: p.x, z: p.z, y: 1.1, p: p.i }); dead = true; break; } }
      } else if (t.k === 'hand') { // 黏黏手：彈出去再縮回來，黏到人就搶錢
        t.len += (t.back ? -30 : 24) * dt; if (!t.back && t.len >= 7) t.back = true; if ((t.back && t.len <= 0.3) || !own || own.out) dead = true; else { t.x = own.x + t.dx * t.len; t.z = own.z + t.dz * t.len; t.ox = own.x; t.oz = own.z; }
        if (!dead && !t.back) for (const p of ps) { if (p === own || p.out || p.y > 1.4) continue; if (hyp(p.x - t.x, p.z - t.z) < 0.3 + this.rad(p)) { t.back = true; if (p.inv > 0 || p.rainbow > 0 || p.giant > 0) break; if (p.gum > 0) { p.gum = 0; p.inv = 0.7; this.ev('block', { p: p.i, x: p.x, z: p.z }); break; }
          const n = s.live ? Math.min(4, p.coins) : 0; p.coins -= n; own.coins += n; own.got += n; own.hits++; p.hurt++; p.stun = Math.max(p.stun, 0.45); p.stunK = p.stunK || 'dizzy'; p.stunT = 0; p.lastHit = own.i; p.lastHitT = s.t; this.ev('steal', { p: own.i, v: p.i, n, x: p.x, z: p.z, x1: own.x, z1: own.z }); this.on.hit?.(p, own, 'hand'); break; } }
      } else if (t.k === 'splash') { const u = Math.min(1, t.t / t.T); t.x = lerp(t.x0, t.tx, u); t.z = lerp(t.z0, t.tz, u); t.y = 1 - u + 4 * t.h * u * (1 - u); if (u >= 1) { dead = true; if (this.inside(t.tx, t.tz, -0.5)) this.soak(t.tx, t.tz, 1.9, own); else this.ev('water', { x: t.tx, z: t.tz, r: 1.2, out: 1 }); } } // 水球：拋物線，落地炸開
      if (!dead) s.things[w++] = t;
    }
    s.things.length = w; w = 0;
    for (let i = 0; i < s.clouds.length; i++) { const c = s.clouds[i]; c.t += dt; if (c.t >= c.at) { const by = ps[c.by]; for (const p of ps) if (p !== by && !p.out) { if (p.giant > 0) continue; if (this.hit(p, by, 'zap', { drop: 3 })) this.ev('zap', { p: p.i, x: p.x, z: p.z }); else this.ev('zap', { p: p.i, x: p.x, z: p.z, miss: 1 }); } } else s.clouds[w++] = c; } s.clouds.length = w;
  }
  // ───────── 電腦毛孩 ─────────
  // goal(p) 由設施提供（選填）：回傳 { x, z, w } 想去的地方，或 { flee: [x, z] } 想逃離的地方，或 null 用預設（撿金幣、撿道具、撞有錢人）
  bot(p, dt, goal) {
    const s = this.st, I = p.in, r = this.rng, b = (p.bot ||= { t: r() * 0.3, tx: 0, tz: 0, skill: 0.55 + r() * 0.4, mood: r(), agg: 0.2 + r() * 0.5, aT: 1 + r() * 2, bT: 1 + r() * 2, lazy: 0 }); b.t -= dt; b.aT -= dt; b.lazy -= dt;
    if (p.out || p.stun > 0) { I.x = I.y = 0; return; }
    if (b.t <= 0) {
      b.t = 0.12 + r() * 0.16 + (1 - b.skill) * 0.2; let g = goal ? goal(p, b) : null; b.atk = null;
      if (!g) { let bv = 0; for (const c of s.coins) { if (c.y > 2.5 || (c.lock > 0 && c.own === p.i)) continue; const d = hyp(c.x - p.x, c.z - p.z) + 0.6, v = (c.k * (1 + (c.k > 1 ? 0.5 : 0))) / (d * d) * (c.life - c.t < 1 ? 0.3 : 1); if (v > bv) { bv = v; g = { x: c.x, z: c.z }; } }
        for (const x of s.boxes) { if (x.kind !== 'buff' && (p.item || p.roll)) continue; const d = hyp(x.x - p.x, x.z - p.z) + 0.6, v = (x.kind === 'buff' ? 4.2 : 3.2) / (d * d); if (v > bv) { bv = v; g = { x: x.x, z: x.z }; } }
        if (s.a === 'dash' && s.live) for (const q of s.ps) { if (q === p || q.out || q.inv > 0 || q.rainbow > 0 || q.giant > 0 || q.coins < 4) continue; const d = hyp(q.x - p.x, q.z - p.z) + 0.6, v = (Math.min(q.coins, 12) * 0.16 * b.agg) / (d * d); if (v > bv) { bv = v; g = { x: q.x + q.vx * 0.15, z: q.z + q.vz * 0.15 }; b.atk = q.i; } } }
      if (!g) g = { x: p.sx * 0.5 + (r() - 0.5) * 3, z: p.sz * 0.5 + (r() - 0.5) * 3 };
      if (g.flee) { let bs = -1e9; for (let k = 0; k < 12; k++) { const a = (k / 12) * TAU; let cx = p.x + Math.cos(a) * 3.6, cz = p.z + Math.sin(a) * 3.6, wall; if (s.shape === 'round') { const d = hyp(cx, cz), m = s.r - 0.9; if (d > m) { cx *= m / d; cz *= m / d; } wall = m - Math.min(m, d); } else if (s.shape === 'strip') { cx = clamp(cx, -s.hw + 0.8, s.hw - 0.8); cz = clamp(cz, s.zf + 0.8, s.zb - 1.5); wall = Math.min(s.hw - Math.abs(cx), cz - s.zf, s.zb - cz); } else { cx = clamp(cx, -s.hw + 0.8, s.hw - 0.8); cz = clamp(cz, -s.hd + 0.8, s.hd - 0.8); wall = Math.min(s.hw - Math.abs(cx), s.hd - Math.abs(cz)); } const sc = hyp(cx - g.flee[0], cz - g.flee[1]) + Math.min(wall, 2.5) * 0.7 + hyp(cx - p.x, cz - p.z) * 0.5 + r() * 0.3; if (sc > bs) { bs = sc; b.tx = cx; b.tz = cz; } } } /* 逃：十二個方向裡挑離威脅最遠、又不會把自己卡在牆角的 */ else { b.tx = g.x + (r() - 0.5) * (1 - b.skill) * 1.6; b.tz = g.z + (r() - 0.5) * (1 - b.skill) * 1.6; } if (g.atk != null) b.atk = g.atk;
      if (r() < 0.03 * (1 - b.skill)) b.lazy = 0.3 + r() * 0.5; // 偶爾發呆
    }
    let dx = b.tx - p.x, dz = b.tz - p.z; const d = hyp(dx, dz);
    // 閃開危險：快爆的彩紙炸彈、快落地的水球、無敵或巨大的人、場地邊緣
    for (const t of s.things) { if (t.k === 'popper') { const ex = p.x - t.x, ez = p.z - t.z, e = hyp(ex, ez); if (e < 3.6) { dx += (ex / (e || 1)) * 9; dz += (ez / (e || 1)) * 9; } } else if (t.k === 'splash' && t.own !== p.i && b.skill > 0.5) { const ex = p.x - t.tx, ez = p.z - t.tz, e = hyp(ex, ez); if (e < 2.6) { dx += (ex / (e || 1)) * 8; dz += (ez / (e || 1)) * 8; } } else if (t.k === 'jelly' && !(t.own === p.i && t.t < 1.1)) { const ex = p.x - t.x, ez = p.z - t.z, e = hyp(ex, ez); if (e < 1.5 && b.skill > 0.6) { dx += (ex / (e || 1)) * 3; dz += (ez / (e || 1)) * 3; } } }
    if (p.giant <= 0) for (const q of s.ps) if (q !== p && !q.out && (q.rainbow > 0 || q.giant > 0 || (q.boost > 0 && p.rainbow <= 0))) { const ex = p.x - q.x, ez = p.z - q.z, e = hyp(ex, ez); if (e < 3.5) { dx += (ex / (e || 1)) * 7; dz += (ez / (e || 1)) * 7; } }
    if (s.edge === 'fall') { const lim = (s.shape === 'round' ? s.r : Math.min(s.hw, s.hd)) - 1.0, e = hyp(p.x, p.z); if (s.shape === 'round' && e > lim) { const k = (e - lim) * 6; dx -= (p.x / e) * k; dz -= (p.z / e) * k; } }
    const m = hyp(dx, dz); if (b.lazy > 0 || m < 0.12) { I.x = I.y = 0; } else { const k = Math.min(1, m / 0.6) / m; I.x = dx * k; I.y = dz * k; }
    this.on.botTick?.(p, b, dt); // 設施自己每格要判斷的事（例如算時間跳）
    if (s.a === 'dash' && b.aT <= 0 && p.dashCd <= 0 && s.live) { // 衝：前面有人而且值得撞
      for (const q of s.ps) { if (q === p || q.out || q.inv > 0 || q.rainbow > 0 || q.giant > 0) continue; const ex = q.x - p.x, ez = q.z - p.z, e = hyp(ex, ez); if (e > 2.6 || e < 0.5) continue; const al = (ex * Math.sin(p.yaw) + ez * Math.cos(p.yaw)) / e; if (al > 0.86 && (q.coins > 2 || b.atk === q.i || this.on.botHit?.(p, q)) && r() < 0.35 + b.skill * 0.4) { const ax = p.x + (ex / e) * 2.7, az = p.z + (ez / e) * 2.7; if (s.edge !== 'fall' || this.inside(ax, az, 0.5)) { I.pa = 1; I.x = ex / e; I.y = ez / e; b.aT = (this.on.botHit ? 1.1 : 2.4) + r() * (this.on.botHit ? 2.4 : 5) * (1.1 - b.agg); break; } } }
    }
    this.botItem(p, b);
  }
  botItem(p, b) { // 手上的玩具：前面有人、打得到才丟
    const s = this.st, I = p.in, r = this.rng; b.bT = (b.bT ?? 1) - 1 / 60; if (p.item && b.bT <= 0 && s.live) {
      const id = p.item, fx = Math.sin(p.yaw), fz = Math.cos(p.yaw), near = s.ps.filter(q => q !== p && !q.out && hyp(q.x - p.x, q.z - p.z) < 3.2), ahead = (range, cone, min = 0) => s.ps.some(q => { if (q === p || q.out || q.inv > 0 || q.rainbow > 0 || q.giant > 0 || q.coins < min) return false; const ex = q.x - p.x, ez = q.z - p.z, e = hyp(ex, ez); return e < range && e > 0.8 && (ex * fx + ez * fz) / e > Math.cos(cone); }); let go = false;
      if (id === 'cloud') go = r() < 0.5; else if (id === 'jelly') go = near.some(q => (q.x - p.x) * fx + (q.z - p.z) * fz < 0) || r() < 0.12;
      else if (id === 'yarn') go = ahead(7, 0.36) || r() < 0.05; else if (id === 'pie') go = ahead(8.5, 0.42) || r() < 0.03; else if (id === 'hand') go = ahead(6.3, 0.42, 2); else if (id === 'splash') go = ahead(8, 0.5) && !ahead(2.2, 1.5) || r() < 0.03; else if (id === 'popper') go = near.length > 0 && near.some(q => (q.x - p.x) * fx + (q.z - p.z) * fz > 0);
      if (go) { I.pb = 1; b.bT = 0.8 + r() * 1.5; } else b.bT = 0.25 + r() * 0.3;
    }
  }
}

// 設施常用的小工具
export const rankOf = (ps, f = p => p.coins) => { const o = ps.map((p, i) => [f(p), i]).sort((a, b) => b[0] - a[0]), out = new Array(ps.length); let r = 0; o.forEach(([v, i], k) => { if (k && v < o[k - 1][0]) r = k; out[i] = r; }); return out; }; // 名次（0 是第一名，同分同名次）
export const wrapAng = wrap;
