// 設施的共用骨架：把「對戰模擬」包成主機要的介面。每個設施只要寫自己特別的規則（games/*.js）。
// 主機會呼叫：warm(dt) 開場暖身 → start() 開始 → update(dt) 每格 → end() 時間到 → score()；另外 bot(p, dt)、hud()、pad(p)。
import { Sim } from './sim.js';
export { K, rankOf, wrapAng } from './sim.js';

// env：主機給的環境 { ps 這一場的選手（p.i 編號、p.bot 是不是電腦）, rng(), secs 這一場幾秒, bank 每人目前的總金幣（巡迴賽用）, sfx(name, o), fx(p, kind, text), pop(p, text, tone), say(text), pads() }
// cfg：場地與規則設定（看 sim.js 的 Sim）
// R：設施自己的規則 { init(sim) → 自己的狀態（會放在 st.g）, start(), update(dt, left), end(), goal(p, b) 電腦想去哪, bot(p, dt) 整個自己開（卡丁車）, hud(), pad(p), on: { hit, fall, coin, touch, mod, can, spawn, act, move, behind, wall, botHit, botTick },
//   vst() 畫面用的狀態（模擬座標跟畫面座標不一樣的設施才要給，例如卡丁車把拉直的賽道彎回去）, vev(e) 同樣把事件的座標換過去 }
export function makeGame(env, mod, cfg, R = {}) {
  const sim = new Sim(env, cfg), st = sim.st; st.secs = env.secs || mod.secs; st.fin = false; st.g = R.init?.(sim) || {}; Object.assign(sim.on, R.on || {});
  const game = {
    sim, st, over: false,
    warm(dt) { sim.step(dt); R.warm?.(dt); },
    vst: R.vst || null, vev: R.vev || null,
    start() { for (const p of st.ps) Object.assign(p, { coins: 0, got: 0, hits: 0, hurt: 0, falls: 0, used: 0, opened: 0, item: null, roll: 0, next: null, combo: 0, boost: 0, gum: 0, magnet: 0, rainbow: 0, tiny: 0, giant: 0, x2: 0, wet: 0, dizzy: 0 }); st.coins.length = 0; st.boxes.length = 0; st.things.length = 0; st.clouds.length = 0; st.t = 0; st.live = true; R.start?.(); },
    update(dt) { const left = st.secs - st.t; if (!st.fin && left <= 15 && mod.fin !== false) { st.fin = true; sim.ev('gold', {}); } sim.step(dt); R.update?.(dt, st.secs - st.t); },
    end() { R.end?.(); st.live = false; },
    ownBot: !!R.bot, bot(p, dt, pre) { if (R.bot) R.bot(st.ps[p.i], dt, pre); else sim.bot(st.ps[p.i], dt, R.goal); }, // pre：開場、倒數中（還沒開始）
    hud() { return R.hud?.() || {}; },
    pad(p) { return R.pad?.(st.ps[p.i]) || null; },
    score() { return { coins: st.ps.map(p => p.coins), stat: st.ps.map(p => ({ got: p.got, hits: p.hits, hurt: p.hurt, falls: p.falls, used: p.used, opened: p.opened })), ...(R.score?.() || {}) }; },
  };
  return game;
}
// 每隔一段時間做一件事的小計時器：const every = ticker(); if (every(dt, 3)) …
export const ticker = (t0 = 0) => { let t = t0; return (dt, period) => { t += dt; if (t >= period) { t -= period; return true; } return false; }; };
