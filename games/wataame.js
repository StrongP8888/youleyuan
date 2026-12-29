// 棉花糖轉轉（わたあめ）：每人一台棉花糖機，搖桿繞圈圈就是拿竹籤在盆裡捲。照箭頭的方向轉就變大，按 A 賣給旁邊的小客人：越大越貴，捲滿了還不賣就會垮。
// 方向的定義（全檔都一樣）：角速度 w 正值＝順時針。手機、鍵盤送來的 x 往右是正、y 往下是正（core/pad.js 用 clientY 算、host.js 的鍵盤 down＝+1），所以 atan2(y, x) 變大＝右→下→左→上＝看著手機的順時針。
// 畫面上 X 往右、Z 往鏡頭（下），從上往下看一樣是 atan2(z, x) 變大＝順時針。毛孩的 stirV 正值是逆時針，所以給它 −w。三邊同一個方向。
import { makeGame } from '../core/game.js';
import { clamp, lerp, TAU, smooth } from '../core/util.js';

const hyp = Math.hypot, wrap = a => a - TAU * Math.round(a / TAU);
// ───────── 規則的數字 ─────────
const TIERS = [[95, 8], [80, 6], [60, 4], [40, 2], [20, 1]]; // 多大賣多少
const WMAX = 3.2, GROW = 18, CURVE = 0.75, SHRINK = 15; // 一秒長多少＝GROW × (轉速／3.2)^0.75：轉慢的人（鍵盤、新手）不會差太多；轉反了一秒掉多少
const STILL = 0.3, NEWT = 0.6, FULLT = 1.5, FALLT = 1.1; // 停手的門檻；賣掉後換新竹籤；滿了之後多久垮；垮掉之後多久換新的
const REV_WARN = 0.8, REV_FREE = 0.3, WIND_WARN = 1.0, WIND_T = 1.2, KEEP = 50; // 換方向的預告、換了之後不扣的時間；風的預告、吹多久、吹不走的大小
export const tierOf = s => { for (let i = 0; i < 5; i++) if (s >= TIERS[i][0]) return 5 - i; return 0; }; // 0 沒人要｜1～5
export const valueOf = s => { const t = tierOf(s); return t ? TIERS[5 - t][1] : 0; };

// ───────── 從搖桿算角速度（圈／秒，正＝順時針）─────────
// 每一次搖桿換了位置就記一段「從什麼時候到什麼時候轉了幾度」，角速度＝最近 0.25 秒平均。手機一秒送三十次、會抖；鍵盤一格 45 度，兩格之間沒有新資料——所以用「段」來算，不是用「格」。
const WIN = 0.25, MINL = 0.5, GAP = 0.14; // GAP：鍵盤換鍵時會有一瞬間兩個鍵都放開，這麼短的空檔接得回來
export class Spin {
  constructor() { this.t = 0; this.clear(); this.w = 0; }
  clear() { this.seg = []; this.a = null; this.at = 0; this.off = 0; this.gap = 0.04; this.back = 0; }
  step(x, y, dt) {
    this.t += dt; const t = this.t, m = hyp(x, y); if (m < MINL) { this.off += dt; if (this.off > GAP) this.clear(); return (this.w = 0); } /* 手指抬起來：這一格就是 0 */
    const a = Math.atan2(y, x); this.off = 0; if (this.a == null) { this.a = a; this.at = t; return (this.w = 0); }
    let d = wrap(a - this.a);
    if (Math.abs(d) > 0.02) {
      const g = Math.min(0.3, Math.max(dt, t - this.at)), last = this.rate(this.at); if (Math.abs(d) > 2) { const want = last * TAU * g; d = Math.abs(d + TAU - want) < Math.abs(d - want) ? d + TAU : Math.abs(d - TAU - want) < Math.abs(d - want) ? d - TAU : d; if (Math.abs(last) < 0.5 && Math.abs(d) > 2.6) d = 0; } // 一次跳太多：網路卡了一下，照剛剛的轉速猜是往哪邊；沒有在轉就是手指穿過中心，不算
      this.seg.push([t - g, t, d]); this.a = a; this.at = t; this.gap = g; while (this.seg.length && this.seg[0][1] < t - 0.6) this.seg.shift();
      if (last * d < 0 && Math.abs(last) > 0.25) { this.back += Math.abs(d); if (this.back > 0.45) { this.seg = this.seg.filter(s => s[2] * d > 0 && s[1] > t - 0.3); this.back = 0; } } else this.back = 0; // 真的換方向了：把舊方向的丟掉，馬上反應
    }
    const hold = clamp(this.gap * 1.6, 0.06, 0.24); return (this.w = this.rate(Math.max(this.at, t - hold), t - this.at > hold ? t - this.at - hold : 0));
  }
  rate(end, idle = 0) { // [end − WIN, end] 之間轉了多少；idle：已經停住多久（這段時間當作沒轉）
    const b = end - WIN; let s = 0, from = end; for (const [t0, t1, d] of this.seg) { const o = Math.min(t1, end) - Math.max(t0, b); if (o > 0) { s += (d * o) / (t1 - t0); from = Math.min(from, Math.max(t0, b)); } } const span = idle > 0 ? WIN : clamp(end - from, 0.1, WIN); return s / span / TAU;
  }
}

// ───────── 站位：四人以下一排；五人以上兩排交錯（後排站高台），左右順序跟下面的計分卡一樣 ─────────
export function seats(n) {
  const two = n > 4, dx = two ? 1.72 : n > 3 ? 3.05 : 3.3; return Array.from({ length: n }, (_, i) => { const rear = two && i % 2 === 0; return { x: (i - (n - 1) / 2) * dx * (two && !rear ? 0.93 : 1), z: two ? (rear ? -2.45 : 0.75) : 0, y: rear ? 1.35 : 0, rear }; /* 前排往中間收一點：近的東西看起來比較靠外，收了才會剛好站在後排兩台機器的中間，名牌不會壓到價錢牌 */ });
}
const NOTE = { sold: ['賣出去了！', 'gold'], best: ['特大！賣到最高價', 'gold'], fall: ['太貪心，垮掉了', 'danger'], small: ['太小了，沒人要', 'warn'], blown: ['被風吹走一截', 'danger'], safe: ['護住了！', 'gold'] };
const dirName = d => (d > 0 ? '順時針' : '逆時針'), dirPic = d => (d > 0 ? 'spin' : 'spinr');

const wataameCam = n => (n > 4 ? { p: [0, 11.2, 15.6], l: [0, 1.28, -1.1], f: 33, focus: 18.5, range: 24, dof: 0.45 } : { p: [0, 8.6, 13.2], l: [0, 1.05, -0.15], f: 33, focus: 14.8, range: 18, dof: 0.45 });
export default {
  id: 'wataame', name: '棉花糖轉轉', tag: '繞圈圈捲大賣', jp: 'わたあめ', scene: 'matsuri', kit: 'WA', a: 'none', secs: 60, time: 'dusk', music: 'matsuri', noB: true,
  how: '照箭頭繞圈圈捲棉花糖，越大越值錢，太貪心會垮',
  keys: ['賣', '夠大就賣掉'], stick: '一直繞圈圈', legend: [['spin', '粉紅：順時針'], ['spinr', '藍色：逆時針'], ['wind', '風來就停手'], ['cotton', '滿了快賣']],
  sayAt: 'left', clockAt: 'right',
  sign: { name: 'わたあめ' }, // 招牌的立體字（tools/fonts.py 會把 name 的字收進立體字的字庫）
  arena: () => ({ shape: 'none' }), lineup: { shape: 'rect', hw: 8, hd: 4.8, floor: 'stone', edge: 'fence' },
  cam: wataameCam,
  cam0: n => { const c = wataameCam(n); return { ...c, p: [c.p[0], c.p[1] + 0.5, c.p[2] + 0.9] }; }, // 開場就是比賽的鏡頭（只退後一點點），前後排才不會疊在一起
  awards: [{ k: 'big', t: '棉花糖職人', w: v => `賣出 ${v}% 大的棉花糖`, min: 90, max: true }, { k: 'fall', t: '貪心鬼', w: v => `棉花糖捲到垮掉 ${v} 次`, min: 2 }],
  ev: {
    wawhirr(e, H) { H.play('whirr', { p: 1 + Math.min(1, e.w / 3), v: 0.4 }); },
    waup(e, H) { H.play('fluff', { p: 0.8 + e.lv * 0.24, v: 0.7 }); H.fx(e.p, 'tap'); },
    wafull(e, H) { H.fx(e.p, 'item', '滿了！快賣'); },
    wasell(e, H) { H.play('sell', { p: 0.85 + e.lv * 0.09, v: e.lv > 3 ? 1 : 0.75 }); H.fx(e.p, 'good', e.v ? '+' + e.v : '賣掉了'); if (e.lv === 5) H.shake(0.12); },
    wanope(e, H) { H.fx(e.p, 'tap'); },
    wafall(e, H) { H.play('collapse'); H.fx(e.p, 'hit', '垮掉了！'); },
    warevw(e, H) { H.play('reverse', { p: 0.8, v: 0.6 }); H.all('tap'); },
    warev(e, H) { H.play('reverse', { p: e.d > 0 ? 1.15 : 1 }); H.all('go', dirName(e.d) + '！'); },
    wawrong(e, H) { H.fx(e.p, 'hit', '轉反了！'); },
    wawindw(e, H) { H.play('gust', { p: 1.25, v: 0.45 }); H.all('item', '風要來了！停手'); },
    wawind(e, H) { H.play('gust'); H.shake(0.1); },
    wablow(e, H) { H.fx(e.p, 'hit', '被風吹走了！'); },
    wasafe(e, H) { H.fx(e.p, 'good', '護住了'); },
  },
  make(env) {
    const n = env.ps.length, r = env.rng, S = seats(n); let g, sim, st;
    const say = (i, k, t = 1.2) => { g.msg[i] = [k, t]; }, fresh = (c, wait) => Object.assign(c, { s: 0, lv: 0, full: 0, wait, blown: 0, wrong: 0, wsaid: 0 });
    const reset = () => { Object.assign(g, { dir: 1, revT: 6 + r() * 1.5, revW: 0, since: 9, windT: 9.5 + r() * 2.5, wind: 0, windW: 0 }); for (const c of g.c) fresh(c, 0); };
    const ph = () => (g.wind > 0 ? 2 : g.windW > 0 ? 1 : 0); // 風：0 沒有、1 預告、2 正在吹
    // ───── 換方向、風 ─────
    function world(dt) {
      g.since += dt; if (g.windW > 0) { g.windW -= dt; if (g.windW <= 0) { g.wind = WIND_T; for (const c of g.c) { c.had = c.s; c.gt = 0; c.blown = 0; } sim.ev('wawind', { d: g.wd }); } } else if (g.wind > 0) { g.wind -= dt; if (g.wind <= 0) { g.windT = 9 + r() * 5 - WIND_WARN - WIND_T; g.revT = Math.max(g.revT, REV_WARN + 1); for (const [i, c] of g.c.entries()) if (!c.blown && c.had > KEEP + 4 && c.s > KEEP && c.wait <= 0) { say(i, 'safe'); sim.ev('wasafe', { p: i }); } } } else { g.windT -= dt; if (g.windT <= 0 && g.revW <= 0 && g.since > 1.2 && st.secs - st.t > 3.2) { g.windW = WIND_WARN; g.wd = r() < 0.5 ? 1 : -1; sim.ev('wawindw', { d: g.wd }); } }
      if (ph()) return; g.revT -= dt; if (g.revW > 0) { g.revW -= dt; if (g.revW <= 0) { g.dir = -g.dir; g.since = 0; g.revT = 5 + r() * 3; for (const c of g.c) c.wsaid = 0; sim.ev('warev', { d: g.dir }); } } else if (g.revT <= REV_WARN && g.windT > 0.4 && (!st.live || st.secs - st.t > 2.5)) { g.revW = REV_WARN; sim.ev('warevw', { d: -g.dir }); } /* 風和換方向不會疊在一起 */
    }
    function sell(p) { // A：賣掉
      const i = p.i, c = g.c[i]; if (c.wait > 0 || g.done) return; const lv = tierOf(c.s); if (!lv) { if (c.no <= 0) { c.no = 0.5; say(i, 'small', 0.9); sim.ev('wanope', { p: i }); } return; }
      const v = valueOf(c.s) * (st.fin ? 2 : 1), s = c.s; if (st.live) { g.big[i] = Math.max(g.big[i], Math.round(s)); g.sold[i]++; } sim.ev('wasell', { p: i, v: st.live ? v : 0, lv, s, gold: st.fin ? 1 : 0 }); if (st.live) sim.give(p, v, lv >= 4 ? 'ko' : 'sell'); say(i, lv === 5 ? 'best' : 'sold'); g.n[i]++; fresh(c, NEWT);
    }
    function grow(p, dt) {
      const i = p.i, c = g.c[i], w = c.w, sp = Math.min(Math.abs(w), WMAX), lag = env.lag?.(i) || 0; c.no -= dt; c.ph += w * dt;
      if (c.wait > 0) { c.wait -= dt; return; }
      const good = w * g.dir > 0, k = (sp / WMAX) ** CURVE;
      if (ph() === 2 && sp > STILL) { c.gt += dt; if (c.gt > 0.22 + lag && c.s > KEEP) { const a = Math.min(c.s - KEEP, 75 * dt); c.s -= a; if (!c.blown) { c.blown = 1; say(i, 'blown', 1.4); sim.ev('wablow', { p: i, s: c.s + a, d: g.wd }); } c.full = 0; c.lv = tierOf(c.s); } return; } // 風裡還在轉：超過 50 的部分被吹走（一開始的零點幾秒不算）
      if (sp > 0.12) {
        if (good) { c.wrong = Math.max(0, c.wrong - dt * 3); c.s = Math.min(100, c.s + GROW * k * (st.fin ? 1.25 : 1) * dt); }
        else if (g.since > REV_FREE + lag && sp > STILL) { c.wrong += dt; c.s = Math.max(0, c.s - SHRINK * k * smooth(0, 0.6, c.wrong) * dt); if (c.wrong > 0.3 && !c.wsaid) { c.wsaid = 1; sim.ev('wawrong', { p: i }); } } // 轉反了：先慢慢掉，反應過來就沒事
      } else c.wrong = Math.max(0, c.wrong - dt * 2);
      const lv = tierOf(c.s); if (lv > c.lv) sim.ev('waup', { p: i, lv }); c.lv = lv;
      if (c.s >= 100) { if (!c.full) sim.ev('wafull', { p: i }); c.full += dt; if (c.full > FULLT + lag) { if (st.live) g.fall[i]++; sim.ev('wafall', { p: i }); say(i, 'fall', 1.6); g.fallT[i] = g.t; fresh(c, FALLT); } } else c.full = 0;
    }
    function tick(dt) {
      g.t += dt; g.f++; for (let i = 0; i < n; i++) if (g.msg[i] && (g.msg[i][1] -= dt) <= 0) g.msg[i] = null; if (!g.done) world(dt); let top = 0;
      for (const p of st.ps) { const c = g.c[p.i]; c.w = g.done ? 0 : g.auto[p.i] > 0 ? p.bot.w : g.spin[p.i].step(p.in.x, p.in.y, dt); g.auto[p.i]--; top = Math.max(top, Math.abs(c.w)); if (!g.done) grow(p, dt); }
      g.wh -= dt; if (g.wh <= 0 && top > 0.4) { g.wh = 0.2; sim.ev('wawhirr', { w: Math.min(top, WMAX) }); }
    }
    // ───── 電腦毛孩：沒有搖桿，直接模擬手的轉速 ─────
    function plan(b) { const u = r(); b.goal = u < 0.12 + 0.12 * (1 - b.brave) ? 60 + r() * 14 : u < 0.72 - 0.3 * b.brave ? 80 + r() * 9 : 95 + r() * 4; b.dream = r() < 0.05 + 0.07 * b.brave; b.lag = 0.12 + r() * 0.4 * (1.3 - b.skill); }
    function bot(p, dt, pre) {
      const i = p.i, c = g.c[i]; let b = p.bot; if (!b || b.skill == null) { b = p.bot = { skill: 0.08 + 0.9 * r() ** 1.7, brave: r(), care: 0.45 + r() * 0.5, w: 0, d: g.dir, see: 0, stop: 0, nap: r() * 0.5, n: -1, gust: 0 }; b.v = lerp(0.3, 2.8, b.skill); plan(b); } g.auto[i] = 2;
      if (b.n !== g.n[i]) { b.n = g.n[i]; plan(b); } b.nap -= dt; if (b.nap < -2.5 - r() * 9) b.nap = r() * 0.5 * (1.2 - b.skill); /* 偶爾手停一下 */
      if (b.d !== g.dir) { if (b.see <= 0) b.see = (r() < 0.12 ? 0.9 : 0.08) + r() * 0.55 * (1.25 - b.skill); b.see -= dt; if (b.see <= 0) b.d = g.dir; } else b.see = 0; // 換方向的反應
      const W = ph(); if (W && !b.gust) { b.gust = r() < b.care ? 1 : 2; b.gd = 0.25 + r() * 0.9 * (1.2 - b.skill); if (b.gust === 1 && c.s > 58 && r() < 0.4) b.goal = Math.min(b.goal, c.s); } else if (!W) b.gust = 0; if (W) b.gd -= dt; const still = (W && b.gust === 1 && b.gd < 0) || b.nap > 0 || c.wait > 0;
      const to = still ? 0 : b.d * b.v * (0.88 + 0.24 * Math.sin(g.t * (1.1 + b.brave) + i * 2.3)) * (pre ? 0.7 : 1); b.w += clamp(to - b.w, -(still ? 22 : 13) * dt, (still ? 22 : 13) * dt); if (still && Math.abs(b.w) < 0.02) b.w = 0;
      const left = st.live ? st.secs - st.t : 99, ready = c.s >= (b.dream ? 101 : b.goal) || (b.dream && c.full > 0.6 + b.brave * 1.15) || (left < 1.2 && c.s >= 20 && (tierOf(c.s + 14 * left) === c.lv || left < 0.35)); if (c.wait <= 0 && ready) { b.lag -= dt; if (b.lag <= 0 || left < 0.35) { p.in.pa = 1; b.lag = 0.15 + r() * 0.2; } }
    }
    const game = makeGame(env, this, { shape: 'rect', hw: 16, hd: 6, edge: 'wall', a: 'none', ghost: true, items: false, boxes: 0 }, {
      init(s) {
        sim = s; st = s.st; st.ps.forEach((p, i) => { p.x = p.sx = S[i].x; p.z = p.sz = S[i].z; p.yaw = 0; }); const z = () => st.ps.map(() => 0);
        g = { t: 0, f: 0, wh: 0, wd: 1, done: 0, c: st.ps.map(() => ({ s: 0, lv: 0, w: 0, ph: 0, full: 0, wait: 0, no: 0, wrong: 0, wsaid: 0, blown: 0, had: 0, gt: 0 })), n: z(), auto: z(), msg: st.ps.map(() => null), big: z(), sold: z(), fall: z(), fallT: st.ps.map(() => -9), spin: st.ps.map(() => new Spin()) }; reset(); g.windT = 99; return g;
      },
      start() { reset(); g.msg.fill(null); for (const p of st.ps) if (p.bot) plan(p.bot); },
      end() { g.done = 1; g.wind = g.windW = g.revW = 0; },
      warm: dt => tick(dt), update: dt => tick(dt), bot,
      hud: () => {
        const W = ph(), L = st.live, o = W ? { say: W === 1 ? '風來了！停手' : '風！先不要轉', pic: 'wind', tone: 'warn' } : L && (g.revW > 0 || g.since < 1.3) ? { say: g.revW > 0 ? '要換方向了！' : `${dirName(g.dir)}轉！`, pic: dirPic(g.revW > 0 ? -g.dir : g.dir), tone: g.revW > 0 ? 'warn' : '' } : L && st.t < 3.5 ? { say: '照箭頭繞圈圈！', pic: dirPic(g.dir) } : L && st.fin && st.secs - st.t > 12 ? { say: '黃金時間！×2', tone: 'gold' } : { say: '' };
        return { ...o, extra: st.ps.map(p => (g.sold[p.i] ? `${n > 5 ? '' : '賣了 '}${g.sold[p.i]} 支` : '')) };
      },
      pad: p => {
        const i = p.i, c = g.c[i], W = ph(), m = g.msg[i], v = valueOf(c.s) * (st.fin ? 2 : 1), wrong = c.w * g.dir < -STILL && g.since > REV_FREE + 0.2; let note = `${dirName(g.dir)}轉！`, tone = '', pic = dirPic(g.dir);
        if (c.full) { note = '滿了！快賣，要垮了'; tone = 'danger'; pic = 'sell'; } else if (W) { note = W === 1 ? '風要來了！停手' : '風來了！停手'; tone = 'warn'; pic = 'wind'; } else if (g.revW > 0) { note = `要換了！${dirName(-g.dir)}`; tone = 'warn'; pic = dirPic(-g.dir); } else if (m) { note = NOTE[m[0]][0]; tone = NOTE[m[0]][1]; } else if (wrong) { note = `轉反了！要${dirName(g.dir)}`; tone = 'danger'; } else if (c.lv >= 4) { note = c.lv === 5 ? '特大！可以賣了' : '很大了！賣掉或再拚一下'; tone = 'gold'; }
        return { a: '賣', ai: 'sell', an: v, meter: c.s / 100, pic, note, tone };
      },
      score: () => ({ big: g.big.slice(), fall: g.fall.slice(), sold: g.sold.slice() }),
      on: { act(p) { sell(p); return true; }, move(p) { p.vx = p.vz = 0; return true; } },
    });
    return game;
  },
  // ───── 畫面 ─────
  view(V, game) {
    const WA = V.WA; if (!WA?.Booth) return null; const st = game.st, n = st.ps.length, S = seats(n), coins = new V.PR.Coins(V.root, 90), b = new WA.Booth(S, S.map((_, i) => V.colorOf(i)), V.M, { coins }), m4 = new V.T.Matrix4(); V.root.add(b.g);
    const L = S.map(() => ({ s: 0, w: 0, a: 0, full: 0, val: 0, rb: 0, hand: new V.T.Vector3(), bad: false, wait: false, calm: false })), hands = L.map(o => o.hand), E = S.map(s => ({ x: s.x, y: s.y + WA.STEP + 0.05, z: s.z, yaw: 0, ring: false, stir: 1, stirV: 0, freeze: 0 })), joy = S.map(() => 0), sad = S.map(() => 0); let lift = 0;
    return {
      update(s, dt, ph, evs) {
        const g = s.g, t = V.time(), W = g.wind > 0 ? 2 : g.windW > 0 ? 1 : 0, D = V.stage.dir, out = ph === 'outro'; lift += ((ph === 'intro' ? 0.36 : 0) - lift) * Math.min(1, dt * 4); D.lift = lift; /* 開場說明卡在下面：畫面先往上挪 */
        for (const e of evs || []) {
          const i = e.p, q = i != null && S[i], c = q && b.st[i].pos;
          if (e.k === 'wasell') { b.sell(i, e.lv, e.s, e.gold, e.v); joy[i] = e.lv >= 4 ? 1.1 : e.lv >= 2 ? 0.75 : 0; } else if (e.k === 'wafall') { b.fall(i, 100); sad[i] = 1.2; V.pop(c.x, c.y + 0.9, c.z, '垮掉了！', 'bad'); }
          else if (e.k === 'waup') b.up(i, e.lv); else if (e.k === 'wablow') { b.blow(i, e.s, e.d); V.pop(c.x, c.y + 0.9, c.z, '被吹走！', 'bad'); } else if (e.k === 'wanope') { b.nope(i); V.pop(c.x, c.y + 0.7, c.z, '太小了', 'bad'); }
          else if (e.k === 'warev') { b.reverse(); if (s.live) V.pop(0, b.H - 0.55, b.BZ + 0.5, 'ぎゃく！', 'zh'); } else if (e.k === 'wawrong') V.pop(c.x, c.y + 0.9, c.z, '轉反了！', 'bad'); else if (e.k === 'wasafe') V.pop(c.x, c.y + 0.9, c.z, '護住了！', 'zh');
        }
        for (let i = 0; i < n; i++) {
          const c = g.c[i], o = L[i], x = E[i], a = V.actor(i); joy[i] -= dt; sad[i] -= dt; if (a) a.pet.grip(m4), hands[i].setFromMatrixPosition(m4); const still = Math.abs(c.w) < STILL, calm = W === 2 && still && c.wait <= 0 && c.s > 20;
          o.s = c.s; o.w = c.w; o.a = c.ph; o.full = c.full ? 0.3 + 0.7 * clamp(c.full / FULLT, 0, 1) : 0; o.val = valueOf(c.s) * (s.fin ? 2 : 1); o.rb = s.fin && !out ? 1 : 0; o.bad = c.w * g.dir < -STILL && g.since > REV_FREE + 0.1 && !W; o.wait = c.wait > 0; o.calm = calm; o.hand = out || c.wait > 0 ? null : hands[i];
          x.stir = out || (c.wait > 0 && (joy[i] > 0 || sad[i] > 0)) ? 0 : 1; x.stirV = -c.w; x.freeze = calm ? 1 : 0; if (out) delete x.mood; else x.mood = joy[i] > 0 && c.wait > 0 ? 'cheer' : sad[i] > 0 ? 'sad' : null; if (a) a.ext = x;
        }
        b.update(dt, t, { dir: g.dir, warn: g.revW > 0 ? 1 - g.revW / REV_WARN : 0, wind: W, wd: g.wd, list: L });
      },
      dispose() { V.stage.dir.lift = 0; V.root.remove(b.g, coins.g); b.dispose(); coins.dispose?.(); for (let i = 0; i < n; i++) { const a = V.actor(i); if (a) a.ext = null; } },
    };
  },
  preview(V) { // 選單：一整個攤子，四台機器自己在捲，輪流賣掉
    const WA = V.WA; if (!WA?.Booth) return null; const S = seats(4), w = new V.T.Group(), coins = new V.PR.Coins(w, 60), b = new WA.Booth(S, S.map((_, i) => V.colorOf(i)), V.M, { coins }); w.add(b.g); w.scale.setScalar(1.75); w.rotation.y = -0.42; w.position.set(0, 0, 1.5); V.root.add(w); const L = S.map((_, i) => ({ s: 25 + i * 22, w: 1.8, a: i * 0.3, full: 0, val: 0, rb: i === 3 ? 1 : 0, hand: new V.T.Vector3(), wait: 0 })); let dir = 1, tm = 0;
    return {
      update(dt, t) {
        tm += dt; if (tm > 5) { tm = 0; dir = -dir; b.reverse(); }
        L.forEach((o, i) => { if (o.wait > 0) { o.wait = Math.max(0, o.wait - dt); if (!o.wait) o.rb = Math.random() < 0.35 ? 1 : 0; } else { o.s += dt * (13 + i * 2); if (o.s >= 97) { b.sell(i, 5, 97, o.rb, 8); o.s = 0; o.wait = 0.7; } } o.w = 1.8 * dir; o.a += o.w * dt; o.val = valueOf(o.s); const a = o.a * TAU, s = S[i]; o.hand.set(s.x + Math.cos(a) * 0.14, s.y + 1.55, s.z + 0.6 + Math.sin(a) * 0.14); }); b.update(dt, t, { dir, warn: tm > 4.3 ? (tm - 4.3) / 0.7 : 0, wind: 0, wd: 1, list: L });
      },
      dispose() { V.root.remove(w); b.dispose(); coins.dispose?.(); },
    };
  },
};
