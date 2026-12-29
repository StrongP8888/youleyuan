// 大螢幕主機：開房間、收手機、跑流程、算分。規則在 games/ 與 sim.js，3D 在 show.js，介面在 ui.js。
// 流程：大廳 lobby → 選單 menu →〔開場 intro → 倒數 ready → 比賽 play → 時間到 outro → 排名 result〕× N → 頒獎 final
/* global qrcode */
import { HostNet, PROTO, qparam, hasq, joinUrl, netMode } from './net.js';
import { GAMES, BONUS, LANDS, landOf, subOf } from '../games/index.js';
import { SPECIES_IDS, PCOLORS, MAXP, speciesName, itemOf, weaponOf, upOf } from './theme.js';
import { Sim, rankOf } from './sim.js';
import { Show } from './show.js';
import { UI } from './ui.js';
import { Sfx, SONG } from './sfx.js';
import * as U from './util.js';

export const VERSION = '0.1.0';
const FAST = hasq('fast'), MAN = hasq('manual'); // 測試用。fast：縮短開場、倒數、結果（&hold=秒 可以把結果畫面留久一點）；manual：時鐘停住，由 __yly.run(秒) 推進
const DUR = FAST ? { introMin: 0.4, introMax: 0.9, count: 0.12, outro: 0.3, result: +qparam('hold') || 1.0 } : { introMin: 4.5, introMax: 15, count: 0.8, outro: 2.0, result: 13 };
const FILL = qparam('fill') == null ? 4 : +qparam('fill'); // 人不夠時，電腦毛孩補到幾隻
const $ = s => document.querySelector(s);
// 選單的每一張卡：一個設施，或一輪巡迴
const TOUR_N = Math.min(6, GAMES.length), KIND = { rain: 'coin', paint: 'coin', crown: 'chase', bomb: 'chase', mill: 'jump', run: 'jump', kart: 'race', ring: 'fight', brawl: 'fight' }; /* 沒列在這裡的設施自己一類 */
const BY = Object.fromEntries(LANDS.map(L => [L.id, GAMES.filter(g => landOf(g) === L.id)])), ent = mod => ({ mod, id: mod.id, name: mod.name, tag: mod.tag, how: mod.how, sub: subOf(mod), land: landOf(mod) }); // BY：每一區有哪些設施（遊樂園 park、日本祭典 jp、法國小鎮 fr）
const TOURS = { park: { id: 'tour', name: '樂園巡迴', sub: '', tag: `${TOUR_N} 項連比選冠軍`, how: `從全部 ${GAMES.length} 個設施隨機挑 ${TOUR_N} 項連玩，金幣一路累計。最後一項金幣加倍`, king: '樂園之王', all: '樂園全勤獎', scene: 'park' }, jp: { id: 'fes', name: '祭典巡迴', sub: 'お祭りめぐり', tag: `日本風 ${Math.min(TOUR_N, BY.jp.length)} 項連比`, how: `日本祭典的設施隨機挑 ${Math.min(TOUR_N, BY.jp.length)} 項連玩，金幣一路累計。最後一項金幣加倍`, king: '祭典之王', all: '祭典全勤獎', scene: 'matsuri' }, fr: { id: 'fete', name: '小鎮巡迴', sub: 'Le tour du village', tag: `法國風 ${Math.min(TOUR_N, BY.fr.length)} 項連比`, how: `法國小鎮的 ${Math.min(TOUR_N, BY.fr.length)} 個設施連玩，金幣一路累計。最後一項金幣加倍`, king: '小鎮之王', all: '小鎮全勤獎', scene: 'fete' } };
const MENU = LANDS.flatMap(L => { const l = BY[L.id]; return l.length ? [...(L.id === 'park' || l.length > 2 ? [{ ...TOURS[L.id], land: L.id, tour: l.slice(0, TOUR_N) }] : []), ...l.map(ent)] : []; }); // 選單的順序：一區一區排，每一區是「巡迴賽的卡片＋那一區的設施」。畫面上一次只顯示一區（一頁），左右走到頭就換頁
const PAGE = L => { const a = MENU.findIndex(e => e.land === L); let b = a; while (b + 1 < MENU.length && MENU[b + 1].land === L) b++; return [a, b]; }, shuf = (a, rng) => a.map(v => [rng(), v]).sort((x, y) => x[0] - y[0]).map(v => v[1]), CLOSE = { jp: ['hanabi', 'bon'], fr: ['ballon', 'maree'] }; /* CLOSE：這一區的巡迴優先用哪一項壓軸 */
// 一區自己的巡迴：設施超過六個就新舊各挑一半（日本祭典：第四輪的六個挑三個、第五輪的六個挑三個），順序洗牌，壓軸照 CLOSE
function rollLand(land, rng = Math.random) { const all = BY[land], h = Math.ceil(TOUR_N / 2); let pick = all.length > TOUR_N ? [...shuf(all.slice(0, 6), rng).slice(0, h), ...shuf(all.slice(6), rng).slice(0, TOUR_N - h)] : all.slice(); pick = shuf(pick, rng); const last = (CLOSE[land] || []).map(id => pick.find(g => g.id === id)).find(Boolean) || pick[pick.length - 1]; return [...pick.filter(g => g !== last), last]; }
// 選單上下鍵：一頁裡設施每排六個，巡迴賽的卡片在最左邊一欄；左右是前後一個（走到這一頁的頭尾就翻到隔壁那一區）
function vnav(sel, down) { const e = MENU[sel], [a, b] = PAGE(e.land), has = !!MENU[a].tour, f = has ? a + 1 : a; if (sel < f) return sel; const j = sel + (down ? 6 : -6); return j >= f && j <= b ? j : sel; }
// 巡迴賽的節目單：每一類（撿金幣、追逐、跳躍、賽車、對打）至少一項，再隨機補滿；輕鬆的開場、對打或賽車壓軸
function rollTour(rng = Math.random) {
  const sh = a => a.map(v => [rng(), v]).sort((x, y) => x[0] - y[0]).map(v => v[1]), by = {}; for (const g of sh(GAMES)) (by[KIND[g.id] || g.id] ||= []).push(g);
  let pick = sh(Object.values(by).map(l => l[0])).slice(0, TOUR_N); for (const g of sh(GAMES)) if (pick.length < TOUR_N && !pick.includes(g)) pick.push(g); pick = sh(pick);
  const first = pick.find(g => KIND[g.id] === 'coin') || pick[0], last = pick.find(g => g !== first && KIND[g.id] === 'fight') || pick.find(g => g !== first && KIND[g.id] === 'race') || pick[pick.length - 1]; return [first, ...pick.filter(g => g !== first && g !== last), last];
}
const S = { phase: 'load', code: '', ps: [], sel: 0, queue: [], qi: 0, mod: null, game: null, env: null, roster: [], t: 0, clock: 0, last: 0, secs: 60, res: null, played: 0, count: 0, seed: +(qparam('seed') || Date.now() % 2147483647), auto: new Map(), net: '', busy: false, qr: '', url: '', offline: '', mode: netMode(), lobby: null, evq: [], padT: 0, snd: {} };
const show = new Show($('#cv'), qparam('q')), sfx = new Sfx(), net = new HostNet();
const ui = new UI($('#ui'), { ok: () => capAct('ok'), pick: i => { if (S.sel === i) capAct('ok'); else select(i); }, land: id => capAct('land' + id), bot: () => addBot(), unbot: () => delBot(), back: () => abort(), retry: () => retry(), mute: () => mute(), full: () => full() });
show.onPop = (x, y, text, tone, t) => ui.pop(x, y, text, tone, t); // 畫面上跳的字（+3、搶到！、擋住！）：3D 那邊算好螢幕座標，介面這邊畫。這一行從第一輪就漏了，所以之前這些字都沒有出現過
const humans = () => S.ps.filter(p => !p.bot && p.on), active = () => S.ps.filter(p => p.bot || p.on), cap = () => humans()[0] || null; // 園長＝最早加入、還在線上的人
const cleanName = s => String(s || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 8), lobbyish = () => S.phase === 'lobby' || S.phase === 'menu';
const freeCol = () => { const u = new Set(S.ps.map(p => p.col)); for (let i = 0; i < PCOLORS.length; i++) if (!u.has(i)) return i; return 0; };
const freeSp = () => { const u = new Set(S.ps.map(p => p.sp)); return SPECIES_IDS.find(s => !u.has(s)) || SPECIES_IDS[Math.floor(Math.random() * SPECIES_IDS.length)]; };
const freeNum = () => { const u = new Set(S.ps.map(p => p.num)); let n = 1; while (u.has(n)) n++; return n; };
const blank = () => ({ ix: 0, iy: 0, ia: false, pa: 0, pb: 0, seq: -1, na: null, nb: null, bank: 0, notes: {}, award: null, rtt: null, pad: '', padN: 0 });

// ───────── 連線與玩家 ─────────
net.onStatus = s => { S.net = s === 'open' || !S.code ? '' : '配對服務斷線，重連中。已加入的手機不受影響'; };
net.onLink = link => {
  let p = null; link.onMsg = m => { if (!m || typeof m !== 'object') return; if (m.t === 'hello') p = hello(link, m); else if (p && p.link === link) onMsg(p, m); };
  link.onClose = () => { if (p && p.link === link) { p.on = false; p.off = S.clock; p.ix = p.iy = 0; refreshPads(); } };
};
function hello(link, m) {
  if (m.v !== PROTO) { link.send({ t: 'bye', why: 'ver' }); return null; } const pid = String(m.pid || '').slice(0, 16); let p = S.ps.find(q => !q.bot && q.pid === pid); const back = !!p;
  if (!p) {
    if (S.ps.filter(q => !q.bot).length >= MAXP) { link.send({ t: 'bye', why: 'full' }); return null; }
    while (S.ps.length >= MAXP) { const b = S.ps.findLast(q => q.bot); if (!b) break; S.ps.splice(S.ps.indexOf(b), 1); } // 滿了就讓電腦毛孩讓位
    p = { pid, name: '', bot: false, num: freeNum(), col: PCOLORS[m.col] && !S.ps.some(q => q.col === m.col) ? m.col : freeCol(), sp: SPECIES_IDS.includes(m.sp) && !(m.auto && S.ps.some(q => q.sp === m.sp)) ? m.sp : freeSp(), ...blank() }; S.ps.push(p); sfx.play('join');
  } else if (p.link && p.link !== link) { p.link.onClose = null; p.link.close(); }
  Object.assign(p, { link, on: true, pad: '', seq: -1, na: null, nb: null }); p.name = cleanName(m.name) || p.name || speciesName(p.sp); welcome(p); if (back && p.award && S.phase === 'final') refreshPads(); refreshPads(); return p;
}
const welcome = p => p.link?.send({ t: 'wel', pid: p.pid, name: p.name, sp: p.sp, col: p.col, num: p.num });
function onMsg(p, m) {
  if (m.t === 'pong') { p.rtt = Math.max(0, Math.round(performance.now() - m.ts)); return; }
  if (m.t === 'in') { // 搖桿狀態：每一筆都是完整的，照序號丟掉舊的；按鍵用累計次數，掉封包也不會漏按
    const s = +m.s || 0; if (s <= p.seq && p.seq - s < 1000) return; p.seq = s; p.ix = U.clamp(+m.x || 0, -1, 1); p.iy = U.clamp(+m.y || 0, -1, 1); p.ia = !!m.a;
    for (const [k, c] of [['na', 'pa'], ['nb', 'pb']]) { const v = (+m[k] || 0) & 255; if (p[k] != null) { const d = (v - p[k] + 256) & 255; if (d > 0 && d < 16) p[c] = Math.min(2, p[c] + d); } p[k] = v; }
    if (S.phase === 'intro' && (p.pa || Math.hypot(p.ix, p.iy) > 0.5)) tried(p); return;
  }
  if (m.t === 'tap') { if (p === cap()) capAct(String(m.b)); return; }
  if (m.t === 'cfg' && lobbyish()) {
    if (m.k === 'sp') { const i = SPECIES_IDS.indexOf(p.sp), n = SPECIES_IDS.length; p.sp = SPECIES_IDS[(i + (m.v < 0 ? n - 1 : 1)) % n]; }
    else if (m.k === 'col') { const u = new Set(S.ps.filter(q => q !== p).map(q => q.col)); for (let k = 1; k <= PCOLORS.length; k++) { const c = (p.col + (m.v < 0 ? PCOLORS.length - k : k)) % PCOLORS.length; if (!u.has(c)) { p.col = c; break; } } }
    else if (m.k === 'name') p.name = cleanName(m.v) || p.name; else return; sfx.play('flip'); welcome(p); refreshPads();
  }
}
function tried(p) { if (p.tried) return; p.tried = true; sfx.play('ok'); p.link?.send({ t: 'fx', k: 'good', text: '準備好了' }); }
setInterval(() => { for (const p of S.ps) if (!p.bot && p.on && p.link) p.link.send({ t: 'ping', ts: performance.now(), rtt: p.rtt }); }, 2000);

const mkBot = (id, i) => ({ pid: id, bot: true, num: 90 + i, sp: SPECIES_IDS[(i * 3 + 5) % SPECIES_IDS.length], col: 0, name: '', on: false, ...blank() });
function addBot() { if (!lobbyish() || S.ps.length >= MAXP) return; const i = S.ps.filter(p => p.bot).length, b = mkBot('bot' + Date.now() % 1e6, i); b.col = freeCol(); b.sp = freeSp(); b.num = freeNum(); b.name = speciesName(b.sp); S.ps.push(b); sfx.play('join'); refreshPads(); } // 按 D：加一隻常駐的電腦毛孩
function delBot() { if (!lobbyish()) return; const b = S.ps.findLast(p => p.bot); if (b) { S.ps.splice(S.ps.indexOf(b), 1); sfx.play('back'); refreshPads(); } }
function prune() { if (lobbyish()) S.ps = S.ps.filter(p => p.bot || p.on || S.clock - p.off < 40); } // 大廳裡斷線超過 40 秒的人移掉

// ───────── 鍵盤與手把玩家（一個人在電腦前也能玩）─────────
const KEYS = [{ id: 'kb1', name: '鍵盤一', up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD', a: 'KeyF', b: 'KeyG' }, { id: 'kb2', name: '鍵盤二', up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', a: 'KeyK', b: 'KeyL' }], held = new Set();
function local(id, name) { let p = S.ps.find(q => q.pid === id); if (p) { p.on = true; return p; } if (!lobbyish() || S.ps.filter(q => !q.bot).length >= MAXP) return null; while (S.ps.length >= MAXP) { const b = S.ps.findLast(q => q.bot); if (!b) break; S.ps.splice(S.ps.indexOf(b), 1); } p = { pid: id, name, bot: false, local: true, on: true, num: freeNum(), col: freeCol(), sp: freeSp(), ...blank() }; S.ps.push(p); sfx.play('join'); refreshPads(); return p; }
function pollLocal() {
  for (const k of KEYS) { const p = S.ps.find(q => q.pid === k.id); if (!p) continue; p.ix = (held.has(k.right) ? 1 : 0) - (held.has(k.left) ? 1 : 0); p.iy = (held.has(k.down) ? 1 : 0) - (held.has(k.up) ? 1 : 0); p.ia = held.has(k.a); if (S.phase === 'intro' && (p.ix || p.iy)) tried(p); }
  const gps = navigator.getGamepads ? navigator.getGamepads() : []; for (let i = 0; i < Math.min(4, gps.length); i++) { const g = gps[i]; if (!g || !g.connected) continue; const id = 'gp' + i, dz = v => (Math.abs(v) < 0.2 ? 0 : v), a = !!(g.buttons[0]?.pressed || g.buttons[2]?.pressed), b = !!(g.buttons[1]?.pressed || g.buttons[3]?.pressed); let p = S.ps.find(q => q.pid === id);
    if (!p) { if (a || b) p = local(id, '手把' + (i + 1)); if (!p) continue; p.ga = a; p.gb = b; }
    p.ix = dz(g.axes[0] || 0) + ((g.buttons[15]?.pressed ? 1 : 0) - (g.buttons[14]?.pressed ? 1 : 0)); p.iy = dz(g.axes[1] || 0) + ((g.buttons[13]?.pressed ? 1 : 0) - (g.buttons[12]?.pressed ? 1 : 0)); p.ia = a; if (a && !p.ga) p.pa = 1; if (b && !p.gb) p.pb = 1; p.ga = a; p.gb = b; if (g.buttons[9]?.pressed && !p.gs && p === cap()) capAct('ok'); p.gs = g.buttons[9]?.pressed; if (S.phase === 'intro' && (p.ix || p.iy || a)) tried(p); }
}

// ───────── 手機畫面：主機告訴每支手機現在該顯示什麼 ─────────
function padFor(p) {
  const c = p === cap(), ph = S.phase, capName = c ? '' : cap()?.name || '';
  if (ph === 'lobby') return { mode: 'lobby', cap: c, capName, cnt: active().length };
  if (ph === 'menu') return c ? { mode: 'menu', items: MENU.map(e => [e.id, e.name, e.tag, e.land, e.tour ? 1 : 0]), lands: LANDS.map(L => [L.id, L.name, L.icon]), sel: S.sel } : { mode: 'wait', big: '等', text: `園長 ${capName} 正在選設施` };
  if (ph === 'final') return { mode: 'final', rank: p.frank ?? -1, total: p.bank, award: p.award, cap: c };
  const here = S.roster.includes(p); if (!here) return { mode: 'wait', big: '等', text: '這一項已經開始，下一項換你上場' };
  if (ph === 'result') { const r = S.res, i = p.i; return { mode: 'result', title: S.mod.name, rank: r.rank[i], coins: r.coins[i], bonus: r.bonus[i], mul: r.mul, total: p.bank, tour: S.queue.length > 1, cap: c, last: S.qi + 1 >= S.queue.length, next: S.queue[S.qi + 1]?.name || '' }; }
  const q = S.game.st.ps[p.i], live = ph === 'play'; let x = {}; try { const y = S.game.pad(p) || {}; x = live ? y : { a: y.a, ai: y.ai }; } catch (err) { /* 還沒開始：設施的手機提示拿不到就用預設 */ } /* 開場說明的時候 A 鍵就先換成這個設施的樣子（水球、氮氣…），其他提示等開始再給 */
  const bf = live ? [['boost', 'cookie'], ['gum', 'gum'], ['magnet', 'magnet'], ['giant', 'giant'], ['x2', 'x2'], ['rainbow', 'rainbow']].filter(([k]) => q[k] > 0).map(v => v[1]) : [], bad = live ? (q.dizzy > 0 ? '左右顛倒！' : q.wet > 0 ? '濕答答，跑不快' : q.tiny > 0 ? '被電到縮小了' : '') : '';
  return { mode: 'play', ph, title: S.mod.name, how: S.mod.how, a: x.a ?? (S.mod.a === 'jump' ? '跳' : S.mod.keys?.[0] || '衝'), ai: x.ai || '', an: x.an ?? -1, rl: x.rl || '', item: live ? q.item : null, roll: live && q.roll > 0, bf, bad, coins: live || ph === 'outro' ? q.coins : 0, rank: live ? S.rank?.[p.i] ?? 0 : -1, out: live && q.out > 0, tone: x.tone || '', big: x.big || '', pic: x.pic || '', mt: x.meter == null ? -1 : Math.round(Math.max(0, Math.min(1, x.meter)) * 10) / 10, nob: !!S.mod.noB, note: x.note || '', /* mt：手機中間的量表（0～1，每 0.1 一格才重送） */ ok: !!p.tried, cap: c };
}
function refreshPads() { for (const p of S.ps) { if (p.bot || !p.on || !p.link) continue; const o = padFor(p), s = JSON.stringify(o); if (s !== p.pad) { p.pad = s; p.link.send({ ...o, t: 'pad', n: ++p.padN }); /* t、n 放最後：畫面內容裡就算有同名欄位也蓋不掉序號 */ } } }
const fx = (p, k, text) => { if (p && !p.bot && p.on && p.link) p.link.send({ t: 'fx', k, text }); };

// ───────── 流程 ─────────
const enter = ph => { S.phase = ph; S.t = 0; refreshPads(); };
async function change(ph, build) { if (S.busy) return; S.busy = true; sfx.play('boost'); const go = () => { build(); enter(ph); }; try { if (FAST || MAN) go(); else await ui.wipe(go); } finally { S.busy = false; } }
const goLobby = () => change('lobby', () => { S.lobby = null; syncLobby(); show.open('lobby', {}); ui.lobby(S); sfx.music('lobby'); });
const goMenu = () => change('menu', () => { S.game = null; sfx.engine?.(0); for (const e of MENU) if (e.tour) { if (e.id !== 'tour') e.tour = rollLand(e.land, U.rng32(S.seed + S.played * 137 + 11 + e.land.length)); else if (!qparam('tour')) e.tour = rollTour(U.rng32(S.seed + S.played * 131 + 7)); } show.open('menu', { entry: MENU[S.sel] }); ui.menu({ menu: MENU, lands: LANDS, sel: S.sel }); S.menuSong = menuSong(); S.menuSongT = 0; sfx.music(S.menuSong, 0.22); });
const songOr = (n, d) => (SONG[n] ? n : d), menuSong = () => { const L = MENU[S.sel]?.land; return L === 'jp' ? 'matsuri' : L === 'fr' ? songOr('musette', 'lobby') : 'lobby'; }; // 選單的音樂：翻到日本祭典那一頁換成祭典的曲子，法國小鎮那一頁換成手風琴圓舞曲。songOr：那首歌還沒做好就先用別的
function select(i) { if (S.phase !== 'menu') return; const n = MENU.length; S.sel = (i + n) % n; sfx.play('flip'); ui.u?.({ sel: S.sel }); show.pick?.(MENU[S.sel]); refreshPads(); }
function capAct(b) {
  if (S.busy) return; const ph = S.phase; if (b.startsWith('sel')) { if (ph === 'menu') select(+b.slice(3) || 0); return; } if (ph === 'menu' && (b === 'prev' || b === 'next')) return select(S.sel + (b === 'next' ? 1 : -1)); if (ph === 'menu' && b.startsWith('land')) { const k = LANDS.findIndex(L => L.id === b.slice(4)), cur = LANDS.findIndex(L => L.id === MENU[S.sel].land), to = b === 'land+' ? (cur + 1) % LANDS.length : b === 'land-' ? (cur + LANDS.length - 1) % LANDS.length : k; if (to >= 0 && to !== cur && BY[LANDS[to].id].length) select(PAGE(LANDS[to].id)[0]); return; } /* 直接跳到某一區（手機點分頁、鍵盤 Q／E）：停在那一區的第一張卡 */ if (ph === 'menu' && (b === 'up' || b === 'down')) { const j = vnav(S.sel, b === 'down'); if (j !== S.sel) select(j); return; } /* 設施排成兩排：上下是換排，左右是前後一個；巡迴賽那張卡在最左邊 */ if (b === 'back') return abort(); if (b !== 'ok') return;
  if (ph === 'lobby') { if (lineup(true).length) { sfx.play('ok'); goMenu(); } } /* 還沒有人加入也可以開始：電腦毛孩先示範 */ else if (ph === 'menu') { sfx.play('ok'); const e = MENU[S.sel]; S.tourLand = e.tour ? e.land : ''; startRun(e.mod ? [e.mod] : e.tour.slice()); } else if (ph === 'intro') S.t = Math.max(S.t, DUR.introMax); else if (ph === 'result' && S.t > 1.5) next(); else if (ph === 'final' && S.t > 2) goMenu();
}
function startRun(list) { S.queue = list; S.qi = 0; for (const p of [...S.ps, ...S.auto.values()]) Object.assign(p, { bank: 0, notes: {}, award: null, frank: null }); startGame(); }
function fill(i) { const id = 'auto' + i; if (!S.auto.has(id)) S.auto.set(id, mkBot(id, i)); return S.auto.get(id); }
// 現在開始的話誰上場：已加入的人、常駐的電腦毛孩；不到 FILL 隻就補「候補」電腦毛孩。大廳也用這份名單，所以候補毛孩一開始就在廣場上逛，有人加入牠們就讓位。
// here：只算現在在線的（大廳用）；比賽則把剛斷線 15 秒內的人也算進去，等他連回來
function lineup(here = false) { const roster = S.ps.filter(p => p.bot || p.on || (!here && S.clock - p.off < 15)).slice(0, MAXP); for (let i = 0; roster.length < Math.min(MAXP, FILL); i++) { const b = fill(i), u = new Set(roster.map(p => p.col)), us = new Set(roster.map(p => p.sp)); b.col = PCOLORS.findIndex((_, k) => !u.has(k)); b.sp = SPECIES_IDS.find(s => !us.has(s)) || b.sp; b.name = speciesName(b.sp); roster.push(b); } return roster; }
function startGame() {
  const mod = S.queue[S.qi], roster = lineup();
  roster.forEach((p, i) => { p.i = i; p.tried = false; p.pa = p.pb = 0; }); const last = S.queue.length > 1 && S.qi === S.queue.length - 1;
  const env = { ps: roster, rng: U.rng32(S.seed + S.played * 7919), secs: +qparam('secs') || mod.secs, bank: roster.map(p => p.bank), K: U, sfx: (n, o) => play(n, o), fx: (p, k, text) => fx(p, k, text), say: t => sfx.say(t), pads: refreshPads, lag: i => { const q = roster[i]; return q && !q.bot && !q.local && q.rtt ? Math.min(0.35, q.rtt / 2000) : 0; }, songLag: () => (mod.sync && S.syncOn ? Math.min(0.2, sfx.latency?.() || 0) : 0), /* 聲音從叫 play 到玩家聽到要多久（秒）：示範的鼓聲這種「排好時間」的聲音，請提早這麼多叫，才會跟音樂對在一起；玩家自己按出來的聲音不用 */ songT: () => { if (!mod.sync || !S.syncOn || S.phase !== 'play') return null; const t = sfx.pos?.(); return t == null ? null : t - Math.min(0.2, sfx.latency?.() || 0); } }; /* songT：節奏類的設施（sync: true）用——「玩家現在聽到的」是音樂從頭算起第幾秒（音訊的時鐘減掉輸出延遲；一開始的零點幾秒可能是負的）。開始那一刻沒有聲音就整場都是 null，設施退回用 st.t：中途才開聲音的話兩個時鐘對不上 */ /* lag：這位玩家的連線延遲（秒）。「時間到就不能動」這類判定要把它算進寬限 */
  return change('intro', () => { Object.assign(S, { mod, roster, env, game: mod.make(env), secs: env.secs, res: null, count: 0, rank: roster.map(() => 0), last2x: last, evq: [] }); S.played++; show.open('game', { mod, game: S.game, env, roster }); ui.intro({ mod, no: S.qi + 1, of: S.queue.length, last, roster }); sfx.music(null); setTimeout(() => sfx.play('drum'), 600); });
}
function ready() { ui.ready(); S.count = 3; ui.count(3); sfx.play('count'); enter('ready'); }
function go() { S.game.start(); ui.count(0); ui.play({ mod: S.mod, roster: S.roster, secs: S.secs, last: S.last2x, no: S.qi + 1, of: S.queue.length }); sfx.play('go'); sfx.music(songOr(S.mod.music, 'play'), 0.26); sfx.tempo(1); S.syncOn = false; if (S.mod.sync) { sfx.restart?.(); S.syncOn = sfx.pos?.() != null; } /* 節奏類：這一刻音樂從第 0 拍開始；這時候音訊沒在跑就整場用模擬的時鐘 */ show.stage?.flash(0.35); for (const p of S.roster) fx(p, 'go', '開始'); enter('play'); }
function stop() { S.game.end(); take(); sfx.engine?.(0); sfx.play('whistle'); sfx.music(null); ui.outro('時間到！', S.mod.endShow ? 'top' : ''); for (const p of S.roster) fx(p, 'go', '停'); judge(); enter('outro'); }
const MAXK = new Set(GAMES.flatMap(g => (g.awards || []).filter(a => a.max).map(a => a.k)));
function judge() {
  const sc = S.game.score(), coins = sc.coins, rank = rankOf(coins.map(c => ({ coins: c }))), mul = S.last2x ? 2 : 1, bonus = rank.map(r => BONUS[r] || 0), gain = coins.map((c, i) => (c + bonus[i]) * mul);
  S.roster.forEach((p, i) => { p.bank += gain[i]; const n = p.notes, st = sc.stat[i]; for (const k of ['got', 'hits', 'hurt', 'falls', 'used', 'opened']) n[k] = (n[k] || 0) + (st[k] || 0); for (const k in sc) { const v = sc[k]; if (k === 'coins' || k === 'stat' || !Array.isArray(v) || typeof v[i] !== 'number') continue; n[k] = MAXK.has(k) ? Math.max(n[k] || 0, v[i]) : (n[k] || 0) + v[i]; } /* 設施的 score() 多回傳的統計（每人一個數字的陣列）：巡迴賽一路累加；獎狀標了 max 的取最大 */ if (rank[i] === 0) n.wins = (n.wins || 0) + 1; });
  S.res = { coins, rank, bonus, mul, gain, order: S.roster.map((_, i) => i).sort((a, b) => rank[a] - rank[b] || a - b), bank: S.roster.map(p => p.bank) };
}
function result() { const r = S.res; show.result?.(r); ui.result({ ...r, mod: S.mod, roster: S.roster, tour: S.queue.length > 1, last: S.qi === S.queue.length - 1, no: S.qi + 1, of: S.queue.length, next: S.queue[S.qi + 1] || null }); sfx.play('win'); sfx.play('clap'); show.stage?.flash(0.4); S.roster.forEach((p, i) => fx(p, r.rank[i] === 0 ? 'good' : 'tap')); enter('result'); }
function next() { S.qi++; if (S.qi < S.queue.length) startGame(); else if (S.queue.length > 1) finale(); else goMenu(); }
function finale() {
  const li = new Map(S.roster.map((p, i) => [p, S.res?.rank?.[i] ?? 9])), ps = S.roster.slice().sort((a, b) => b.bank - a.bank || (b.notes?.wins || 0) - (a.notes?.wins || 0) || li.get(a) - li.get(b) || a.i - b.i); ps.forEach((p, i) => { p.frank = i; }); /* 總金幣一樣的時候：贏過比較多項的在前面，再比最後一項的名次。名次一定排出先後——不然兩個人都寫第 2 名，卻有一個站在「3」的台子上 */ const prizes = awards(ps); for (const z of prizes) z.p.award = { title: z.t, why: z.w };
  return change('final', () => { show.open('final', { ps, scene: TOURS[S.tourLand]?.scene || 'park' }); /* 祭典巡迴的頒獎在祭典場地辦，小鎮巡迴在法國小鎮 */ ui.final({ ps, prizes, cap: cap() }); sfx.music('final'); sfx.play('clap'); });
}
// 每隻剛好一個獎：先發有特色的，沒輪到的發安慰獎
function awards(ps) {
  const L = [], left = new Set(ps), n = (p, k) => p.notes[k] || 0, top = (t, w, f, min = 1) => { let b = null, m = min - 1e-9; for (const p of left) { const v = f(p); if (v > m) { m = v; b = p; } } if (b) { left.delete(b); L.push({ p: b, t, w: w(b) }); } };
  top(TOURS[S.tourLand]?.king || '樂園之王', p => `總共 ${p.bank} 枚金幣`, p => (p.frank === 0 ? 1e9 + p.bank : 0)); top('賽道之星', p => `${n(p, 'firsts')} 次第一個衝過拱門`, p => n(p, 'firsts'), 4); top('玩具武器大師', p => `用玩具武器打中 ${n(p, 'bonks')} 下`, p => n(p, 'bonks'), 7); top('大胃王', p => `吃了 ${n(p, 'ate')} 份點心`, p => n(p, 'ate'), 9); top('水球高手', p => `用水球關住別人 ${n(p, 'traps')} 次`, p => n(p, 'traps'), 4); top('射門王', p => `進了 ${n(p, 'goals')} 球`, p => n(p, 'goals'), 4); top('水果達人', p => `水果地板過了 ${n(p, 'safe')} 關`, p => n(p, 'safe'), 6); for (const g of GAMES) for (const a of g.awards || []) top(a.t, p => a.w(Math.round(n(p, a.k))), p => n(p, a.k), a.min ?? 1); /* 各設施自己的獎狀（設施檔的 awards） */ top('寶箱獵人', p => `開了 ${n(p, 'opened')} 個寶箱`, p => n(p, 'opened'), 10); top('碰碰車王', p => `撞飛別人 ${n(p, 'hits')} 次`, p => n(p, 'hits'), 8); top('落水狗獎', p => `掉出場外 ${n(p, 'falls')} 次`, p => n(p, 'falls'), 4); top('皇冠釘子戶', p => `皇冠戴了 ${Math.round(n(p, 'held'))} 秒`, p => n(p, 'held'), 12);
  top('彈簧腿獎', p => `跳過橫桿 ${n(p, 'hops')} 次`, p => n(p, 'hops'), 12); top('油漆大師', p => `塗了 ${n(p, 'tiles')} 塊地磚`, p => n(p, 'tiles'), 20); top('拆彈失敗獎', p => `氣球在身上爆了 ${n(p, 'pops')} 次`, p => n(p, 'pops'), 2); top('拆禮物大王', p => `炸開 ${n(p, 'broke')} 個禮物箱`, p => n(p, 'broke'), 20); top('漏勺獎', p => `球門被攻破 ${n(p, 'lost')} 次`, p => n(p, 'lost'), 5); top('道具狂人', p => `用了 ${n(p, 'used')} 個道具`, p => n(p, 'used'), 8);
  top('人肉沙包獎', p => `被撞飛 ${n(p, 'hurt')} 次`, p => n(p, 'hurt'), 12); top('撿錢高手', p => `撿到 ${n(p, 'got')} 枚金幣`, p => n(p, 'got'), 60); top('和平大使', p => `只撞過別人 ${n(p, 'hits')} 次`, p => 100 - n(p, 'hits'), 96);
  const R = ['最佳氣氛獎', TOURS[S.tourLand]?.all || '樂園全勤獎', '默默努力獎', '笑容滿分獎', '下次會贏獎', '可愛擔當獎', '重在參與獎', '最佳隊友獎']; [...left].forEach((p, i) => L.push({ p, t: R[i % R.length], w: '每一項都有上場' })); return L.sort((a, b) => a.p.frank - b.p.frank);
}
function abort() { if (S.busy) return; if (S.phase === 'menu') goLobby(); else if (!['load', 'lobby'].includes(S.phase)) { sfx.music(null); sfx.engine?.(0); goMenu(); } }

// ───────── 大廳：加入的人可以先自由跑來跑去 ─────────
function syncLobby() {
  const ps = lineup(true), sig = ps.map(p => p.pid).join(','); if (S.lobby?.sig === sig) return; const old = S.lobby, rng = U.rng32(S.seed + ps.length * 31 + S.clock * 60);
  ps.forEach((p, i) => { p.i = i; }); const sim = new Sim({ ps, rng }, { shape: 'rect', hw: 4.9, hd: 2.3, edge: 'wall', a: 'dash', items: false, boxes: 0 } /* 大小配合鏡頭：加入卡右邊看得到的那一塊 */); sim.st.ps.forEach((q, i) => { const o = old?.sim.st.ps[old.ps.indexOf(ps[i])]; if (o) Object.assign(q, { x: o.x, z: o.z, yaw: o.yaw }); else { q.x = (i % 2 ? 1 : -1) * (0.65 + Math.floor(i / 2) * 1.25); q.z = 0.6 + (i % 3) * 0.5; q.yaw = 0; q.y = old ? 5 : 0; q.air = !!old; } });
  S.lobby = { sim, ps, sig }; show.lobby?.(S.lobby);
}
// ───────── 把模擬裡發生的事變成聲音、手機震動、畫面特效 ─────────
const play = (n, o) => { const t = performance.now(), gap = { coin: 45, paint: 60, dash: 60, land: 90, tock: 40, bounce: 60, burst: 50, crate: 60, rim: 70, safe: 60 }[n] || 0; if (gap && t - (S.snd[n] || 0) < gap) return; S.snd[n] = t; sfx.play(n, o); };
const HITFX = { dash: '被撞', cookie: '被撞', rainbow: '被撞', giant: '被撞飛', yarn: '毛線球', popper: '被炸', jelly: '滑倒', zap: '被電', bar: '被掃到', hibar: '被掃到', boom: '爆炸', pie: '被砸派', splash: '被潑濕', hammer: '被打扁', gold: '被打扁', gun: '被噴', glove: '被打飛', hurdle: '絆倒', log: '被撞', pend: '被掃到', blast: '被關進泡泡', ball: '被球打到' };
const HITSND = { zap: 'zap', jelly: 'slip', bar: 'bonk', hibar: 'bonk', pie: 'pie', splash: 'slip', hammer: 'hammer', gold: 'hammer', gun: 'slip', glove: 'bump', hurdle: 'thud', log: 'thud', pend: 'thud', blast: 'trap', ball: 'ballhit' }, USESND = { yarn: 'yarn', popper: 'popper', jelly: 'jelly', cloud: 'cloud', hand: 'hand', pie: 'throw', splash: 'throw' }, BUFFSND = { cookie: 'cookie', gum: 'gum', magnet: 'magnet', rainbow: 'rainbow', giant: 'giant', x2: 'x2', jackpot: 'jackpot' };
const HX = { play: (n, o) => play(n, o), fx: (i, k, text) => fx(S.roster[i], k, text), all: (k, text) => { for (const q of S.roster) fx(q, k, text); }, shake: v => show.stage?.dir.shake(v), flash: (v, c) => show.stage?.flash(v, c), hold: s => sfx.hold(s) /* true：音樂停住；false：從停的地方接下去；'dip'：壓低一下 */ }; // 給設施的 ev 用的小工具
function take() { // 每格收走模擬的事件
  const st = (S.phase === 'lobby' ? S.lobby?.sim : S.game?.sim)?.st; if (!st || !st.ev.length) return; const R = S.phase === 'lobby' ? S.lobby.ps : S.roster;
  for (const e of st.ev) {
    const p = e.p != null ? R[e.p] : null; S.evq.push(S.phase !== 'lobby' && S.game?.vev ? S.game.vev(e) : e); // 畫面用的事件：座標換成畫面上的
    const own = S.phase !== 'lobby' && S.mod?.ev?.[e.k]; if (own) try { own(e, HX); } catch (err) { console.warn('ev', e.k, err); } /* 設施自己的事件：音效、震手機寫在設施檔的 ev */
    switch (e.k) {
      case 'coin': play(e.v > 1 ? 'coin5' : 'coin', { p: 1 + Math.min(e.c, 10) * 0.05 }); fx(p, 'coin'); break;
      case 'give': if (e.why !== 'zone' || 1) play('coin', { p: 1.2, v: 0.7 }); break;
      case 'drop': play('drop'); break; case 'dash': play('dash'); break; case 'jump': play('jump'); break; case 'land': play('land', { v: 0.6 }); break;
      case 'hit': { const hh = S.phase !== 'lobby' && S.mod?.hits?.[e.how]; play(hh?.[1] || HITSND[e.how] || 'bump'); fx(p, 'hit', hh?.[0] || HITFX[e.how] || '被撞'); } if (e.by >= 0) fx(R[e.by], 'good', '打中了'); show.stage?.dir.shake(0.18); break;
      case 'clash': play('clash'); fx(R[e.a], 'tap'); fx(R[e.b], 'tap'); break;
      case 'box': play(e.kind === 'buff' ? 'chestgold' : 'chest'); fx(p, 'tap'); break; case 'got': play('roulette', { p: 1.5 }); fx(p, 'item', itemOf(e.item)?.name); break; case 'use': play(USESND[e.item] || 'throw'); break;
      case 'buff': play(BUFFSND[e.item] || 'item'); fx(p, 'item', itemOf(e.item)?.name); break; case 'water': play('sploosh'); break; case 'splat': play('pie'); break; case 'steal': play('steal'); fx(p, 'good', '搶到 ' + e.n); fx(R[e.v], 'hit', '被搶 ' + e.n); break;
      case 'attack': play(e.w === 'gun' ? 'squirt' : e.w === 'glove' ? 'glove' : 'swish'); break; case 'pickup': play('pickup'); fx(p, 'item', weaponOf(e.w)?.name); break; case 'empty': play('empty'); break; case 'disarm': play('crownloss', { v: 0.6 }); break; case 'goldhammer': play('gold'); break;
      case 'nitro': play('nitro'); fx(p, 'good', '氮氣'); break; case 'turbo': play('turbo', { p: 0.9 + e.tier * 0.1 }); fx(p, 'tap'); break; case 'pad': play('pad'); fx(p, 'tap'); break; case 'drift': play('drift'); break; case 'scrape': play('scrape'); fx(p, 'tap'); break; case 'cone': play('cone'); break; case 'nitroget': play('item', { p: 1.3 }); fx(p, 'item', '氮氣 +1'); break;
      case 'arch': play('lap', { p: e.rk === 0 ? 1.15 : 1 }); fx(p, 'good', '+' + e.v); break; case 'tow': play('tow'); fx(p, 'hit', '救援'); break;
      case 'gate': play('gate', { p: e.first ? 1.15 : 1, v: e.first ? 1 : 0.6 }); fx(p, 'good', '+' + e.v); break; case 'munch': play('munch', { p: 1 + e.lv * 0.07 }); if (!e.full) { play('grow', { v: 0.6 }); fx(p, 'good', '長大'); } break; case 'shrink': play('shrink'); break; case 'boing': play('boing'); break; case 'thud': play('thud'); break; case 'stage': play('stage'); break;
      case 'place': play('place'); fx(p, 'tap'); break; case 'burst': play('burst'); show.stage?.dir.shake(0.1); break; case 'crate': play('crate', { v: 0.7 }); break; case 'power': play('power'); fx(p, 'item', e.full ? '已經滿了：+2 金幣' : upOf(e.id)?.name); break; case 'trap': if (e.by >= 0) fx(R[e.by], 'good', '關住了 +2'); break; case 'bpop': play('bubblepop'); fx(p, 'good', '戳破！搶到 ' + e.n); fx(R[e.v], 'hit', '泡泡被戳破'); break; case 'free': play('bubblepop', { v: 0.5, p: 1.3 }); break; case 'airdrop': play('airdrop', { v: 0.55 }); break; case 'thump': play('land', { v: 0.5 }); break; case 'wiggle': fx(p, 'tap'); break; case 'nope': fx(p, 'tap'); break;
      case 'call': play('call'); if (e.hide) play('cards'); for (const q of R) fx(q, 'tap'); break; case 'quake': play('shake'); break; case 'tsink': play('sink'); show.stage?.dir.shake(0.3); break; case 'trise': play('rise'); break; case 'safe': play('safe', { p: 1 + (e.i || 0) * 0.05 }); fx(p, 'good', '站對了 +' + e.n); break; case 'memo': play('cards', { v: 0.6 }); break;
      case 'kick': play('kick'); fx(p, 'tap'); break; case 'rim': play('rim', { v: 0.6 }); break; case 'ballbounce': play('rim', { v: 0.3, p: 1.35 }); break; case 'whistle': play('kickoff'); break; case 'ballin': play('respawn', { v: 0.4 }); break; case 'goal': if (e.p >= 0) { play('goal'); fx(p, 'good', '進球 +' + e.n); } else play('owngoal'); if (e.v >= 0) fx(R[e.v], 'hit', e.lost ? '被進球 −' + e.lost : '被進球'); show.stage?.dir.shake(0.3); if (e.gold) show.stage?.flash(0.3, [1, 0.85, 0.3]); break;
      case 'block': play('gumpop'); fx(p, 'good', '擋住了'); break; case 'boom': play('boom'); show.stage?.dir.shake(0.4); break; case 'bounce': play('bounce'); break; case 'squish': play('jelly'); break;
      case 'fall': if (st.shape === 'strip' && !st.g?.water) break; play(st.g?.r0 || st.g?.water ? 'splash' : 'bonk'); fx(p, 'hit', st.g?.r0 || st.g?.water ? '落水' : '掉下去'); break; case 'respawn': play('respawn'); break;
      case 'crown': play('crown'); fx(p, 'good', '皇冠'); break; case 'crownloss': play('crownloss'); break; case 'hop': play('hop', { p: e.v > 1 ? 1.25 : 1 }); break; case 'bonk': show.stage?.dir.shake(0.25); break;
      case 'tock': play('tock', { p: 1 + e.u }); break; case 'pop': play('pop'); play('boom'); show.stage?.dir.shake(0.5); show.stage?.flash(0.3); break; case 'pass': play('bump', { p: 1.5, v: 0.6 }); fx(p, 'hit', '氣球'); fx(R[e.from], 'good', '傳出去了'); break; case 'balloon': play('item'); fx(p, 'hit', '氣球'); break;
      case 'paint': play('paint', { p: 1 + ((e.n % 8) / 8) * 0.6, v: 0.5 }); break; case 'splat': play('jelly', { v: 0.7 }); break; case 'pay': play('coin5'); play('gold'); for (let i = 0; i < R.length; i++) if (e.give[i] > 0) fx(R[i], 'good', '+' + e.give[i]); break;
      case 'gold': play('gold'); if (!S.mod?.sync) sfx.tempo(1.15); /* 節奏類不加速：判定的寬限和段數都是照固定的拍子算的 */ show.stage?.flash(0.3, [1, 0.85, 0.3]); break; case 'big': play('gold'); break; case 'ko': play('coin5'); fx(p, 'good', '+' + (e.n || 4)); break; case 'shrink': play('tick'); break; case 'sink': play('splash'); break; case 'rev': play('boost', { v: 0.6 }); break; case 'hibar': play('tick'); break; case 'zap': if (!e.miss) show.stage?.flash(0.25); break;
    }
  }
  st.ev.length = 0;
}
const stroll = (q, b) => { b.wT = (b.wT ?? 0) - 0.25; if (b.wT <= 0 || b.wx == null) { const st = S.lobby.sim.st, r = S.lobby.sim.rng; b.wT = 3 + r() * 4.5; const f = S.lobby.sim.farSpot(0.9, 5); b.wx = f[0]; b.wz = f[1] * 0.85; if (r() < 0.6) b.lazy = 1.5 + r() * 3; } return { x: b.wx, z: b.wz }; }; /* 大廳：電腦毛孩到處逛，走一走、停一停 */
function feed(sim, R, dt) { for (const p of R) { const q = sim.st.ps[p.i]; if (!q) continue; if (p.bot || (!p.on && !p.local)) { sim.bot(q, dt, stroll); continue; } q.in.x = p.ix; q.in.y = p.iy; q.in.a = p.ia; if (p.pa) { q.in.pa = 1; p.pa = 0; } if (p.pb) { q.in.pb = 1; p.pb = 0; } } }
const home = q => ({ x: q.sx, z: q.sz }); // 開場、倒數時電腦毛孩回自己的起點站好（整排亮相），開始後才照設施的打法
function drive(dt) { const pre = S.phase !== 'play'; for (const p of S.roster) { const q = S.game.st.ps[p.i]; if (p.bot || (!p.on && !p.local)) { if (pre && !S.game.ownBot) S.game.sim.bot(q, dt, home); else S.game.bot(p, dt, pre); continue; } q.in.x = p.ix; q.in.y = p.iy; q.in.a = p.ia; if (p.pa) { q.in.pa = 1; p.pa = 0; } if (p.pb) { q.in.pb = 1; p.pb = 0; } } }

function step(dt) {
  if (S.busy) return; const ph = S.phase; pollLocal();
  if (ph === 'lobby') { syncLobby(); if (S.lobby) { feed(S.lobby.sim, S.lobby.ps, dt); S.lobby.sim.step(dt); take(); } }
  else if (ph === 'intro') { drive(dt); S.game.warm(dt); take(); const H = S.roster.filter(p => !p.bot && p.on), all = H.length > 0 && H.every(p => p.tried); if (S.t > DUR.introMax || (!H.length && S.t > DUR.introMin) || (all && S.t > DUR.introMin)) ready(); }
  else if (ph === 'ready') { drive(dt); S.game.warm(dt); take(); const k = 3 - Math.floor(S.t / DUR.count); if (k !== S.count) { S.count = k; if (k > 0) { ui.count(k); sfx.play('count'); } else go(); } }
  else if (ph === 'play') { drive(dt); S.game.update(dt); take(); const left = S.secs - S.game.st.t, k = Math.ceil(left); if (k <= 5 && k > 0 && k !== S.beep) { S.beep = k; sfx.play('tick'); } S.rank = rankOf(S.game.st.ps); if (S.mod.id === 'kart' && sfx.engine) { let v = 0; for (const q of S.game.st.ps) v += q.kv || 0; sfx.engine(Math.max(0.3, v / S.game.st.ps.length / 17)); } if (S.game.over || left <= 0) stop(); }
  else if (ph === 'outro') { S.game.warm(dt); take(); if (S.t > (S.mod.endShow && !FAST ? S.mod.endShow : DUR.outro)) result(); } /* endShow: 秒數——時間到之後設施自己還有一段收尾的演出（忍者的「對答案」）：這一段拉長，「時間到！」的牌子縮小放到上面，不擋畫面 */
  else if (ph === 'result') { if (S.t > DUR.result) next(); }
  else if (ph === 'menu') { const w = menuSong(); if (w === S.menuSong) S.menuSongT = 0; else if ((S.menuSongT += dt) > 0.7) { S.menuSong = w; S.menuSongT = 0; sfx.music(w, 0.22); } } /* 停在那一項超過 0.7 秒才換音樂，快速滑過去不會一直切 */
  S.padT += dt; if (S.padT > 0.2) { S.padT = 0; refreshPads(); prune(); }
}
const list = [];
function render(dt) {
  const ph = S.phase; if (ph === 'load') return; const st = S.game?.st, ev = S.evq; show.frame(dt, ph, { st: ph === 'lobby' ? S.lobby?.sim.st : S.game?.vst ? S.game.vst() : st, ps: ph === 'lobby' ? S.lobby?.ps : S.roster, res: S.res, ev, t: S.t, rank: S.rank }); ev.length = 0;
  if (ph === 'lobby') ui.u?.({ ps: S.lobby?.ps || [], cap: cap(), net: S.net, n: humans().length }); else if (ph === 'play' || ph === 'outro') ui.u?.({ left: Math.max(0, S.secs - st.t), st, hud: S.game.hud(), rank: S.rank, roster: S.roster }); else if (ph === 'intro') ui.u?.({ roster: S.roster, t: S.t });
  ui.labels(show.names(list), cap());
}
const STEP = 1 / 60; let acc = 0;
function run(sec) { const n = Math.max(1, Math.round(sec * 60)); for (let i = 0; i < n; i++) { S.clock += STEP; S.t += STEP; step(STEP); if (i % 3 === 0 || i === n - 1) { show.skip = i < n - 1; render(STEP * 3); } } show.skip = false; } // 測試用：把時間往前推
function frame(now) { // 邏輯固定每秒 60 格；畫面掉格時比賽時間照樣走，不會變慢動作
  requestAnimationFrame(frame); const el = Math.min(1, Math.max(0, now - (S.last || now)) / 1000); S.last = now; acc += el; for (let n = 0; acc >= STEP && n < 64; n++, acc -= STEP) { S.clock += STEP; if (!S.busy) S.t += STEP; step(STEP); } if (acc > STEP) acc = 0; render(Math.min(el, 0.1)); if (!S.busy && el < 0.4 && S.phase !== 'load') show.stage?.meter(el * 1000);
}

// ───────── 啟動與操作 ─────────
function makeQR(url) { const q = qrcode(0, 'M'); q.addData(url); q.make(); const n = q.getModuleCount(), c = document.createElement('canvas'), px = 8, m = 2, x = c.getContext('2d'); c.width = c.height = (n + m * 2) * px; x.fillStyle = '#fffdf7'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = '#102449'; for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (q.isDark(r, k)) x.fillRect((k + m) * px, (r + m) * px, px, px); return c.toDataURL(); }
const hint = s => { const p = $('#load p'); if (p) p.textContent = s; };
const hot = globalThis.claude?.hot; try { hot?.snapshot?.(() => ({ code: S.code })); } catch (e) { /* 沒差 */ } // 作品頁出新版會自動重新整理：把房號交給它保管，手機才連得回來
async function openRoom() { let keep = ''; try { keep = sessionStorage.getItem('yly.code') || ''; } catch (e) { /* 沒差 */ } S.code = await net.open(qparam('code') || hot?.data?.code || keep); try { sessionStorage.setItem('yly.code', S.code); } catch (e) { /* 沒差 */ } S.url = joinUrl(S.code); S.qr = makeQR(S.url); } // 重新整理後沿用同一個房號，手機會自己連回來
const why = e => ({ 'no-room': '這個頁面拿不到多人房間，請確認已經登入 Claude', network: '連不上配對服務，請檢查網路', 'server-error': '連不上配對服務，請檢查網路', 'browser-incompatible': '這個瀏覽器不支援，請改用 Chrome 或 Edge' })[e?.type] || `開不了房間（${e?.type || e?.message || '不明原因'}）`;
async function tryRoom() { try { await openRoom(); S.offline = ''; } catch (e) { S.offline = why(e); } return !S.offline; } // 連不上也讓大螢幕開得起來：用鍵盤和電腦毛孩照樣能玩
let busyRoom = false; async function retry() { if (busyRoom || !S.offline) return; busyRoom = true; if (await tryRoom()) { sfx.play('ok'); if (S.phase === 'lobby') ui.lobby(S); } busyRoom = false; }
setInterval(() => { if (lobbyish()) retry(); }, 15000);
async function boot() {
  hint('打開樂園大門');
  const a = show.load().catch(e => { console.error(e); show.off = true; S.net = '這台電腦開不了 3D 畫面，請用新版 Chrome 並開啟硬體加速'; }); await Promise.all([a, tryRoom()]);
  for (let i = 0; i < +(qparam('demo') || 0); i++) { S.phase = 'lobby'; addBot(); } S.phase = 'load'; syncLobby(); show.open('lobby', {}); show.lobby?.(S.lobby); ui.lobby(S); enter('lobby'); render(0.016); sfx.music('lobby'); if (!MAN) requestAnimationFrame(frame); if (MAN) $('#load')?.remove(); else setTimeout(() => { const l = $('#load'); l?.classList.add('out'); setTimeout(() => l?.remove(), 700); }, 60);
}
const unlock = () => { sfx.unlock(); setTimeout(() => { if (sfx.ac?.state === 'running') ui.sound?.remove(); }, 120); };
const mute = () => ui.muted(sfx.toggle()), full = () => { if (document.fullscreenElement) document.exitFullscreen?.(); else document.documentElement.requestFullscreen?.().catch(() => {}); };
addEventListener('resize', () => show.size()); addEventListener('pointerdown', unlock);
addEventListener('keydown', e => {
  unlock(); const code = e.code, K = KEYS.find(k => [k.up, k.down, k.left, k.right, k.a, k.b].includes(code)), k = e.key, ph = S.phase; if (e.repeat) { if (K) e.preventDefault(); return; } held.add(code);
  if (K && ph !== 'menu' && ph !== 'result' && ph !== 'final') { // 鍵盤玩家：大廳按 A 鍵加入；比賽中這些鍵只給他的毛孩用
    let p = S.ps.find(q => q.pid === K.id); if (!p && ph === 'lobby' && (code === K.a || code === K.b)) { local(K.id, K.name); e.preventDefault(); return; }
    if (p) { if (code === K.a) p.pa = 1; else if (code === K.b) p.pb = 1; if (ph === 'intro') tried(p); e.preventDefault(); return; }
  }
  if (k === 'Enter' || k === ' ') { if (e.target.closest?.('button')) return; e.preventDefault(); capAct('ok'); } else if (ph === 'menu' && ['ArrowLeft', 'KeyA'].includes(code)) capAct('prev'); else if (ph === 'menu' && ['ArrowRight', 'KeyD'].includes(code)) capAct('next'); else if (ph === 'menu' && ['ArrowUp', 'KeyW'].includes(code)) capAct('up'); else if (ph === 'menu' && ['ArrowDown', 'KeyS'].includes(code)) capAct('down'); else if (ph === 'menu' && ['KeyQ', 'PageUp', 'BracketLeft'].includes(code)) capAct('land-'); else if (ph === 'menu' && ['KeyE', 'PageDown', 'BracketRight', 'Tab'].includes(code)) { e.preventDefault(); capAct('land+'); } /* 換區：Q／E、PageUp／PageDown、Tab */ else if (['menu', 'result', 'final'].includes(ph) && (code === 'KeyF' || code === 'KeyK')) capAct('ok');
  else if (k === 'Escape') abort(); else if (/^m$/i.test(k)) mute(); else if (/^b$/i.test(k)) addBot(); else if (/^n$/i.test(k)) delBot(); else if (/^p$/i.test(k)) perf(); else if (/^h$/i.test(k)) full();
});
addEventListener('keyup', e => held.delete(e.code)); addEventListener('blur', () => held.clear());
let pf = null; function perf() { // 按 P：看流暢度（每秒幾格、畫質等級）
  if (pf) { clearInterval(pf.t); pf.e.remove(); pf = null; return; } const e = document.createElement('div'), s = show.stage; e.id = 'perf'; ui.root.append(e); let n = 0, last = performance.now(), worst = 0; const f = t => { if (!pf) return; n++; worst = Math.max(worst, t - (pf.l || t)); pf.l = t; requestAnimationFrame(f); }; pf = { e, t: setInterval(() => { const t = performance.now(), i = s?.r.info.render; e.textContent = `每秒 ${Math.round((n * 1000) / (t - last))} 格，最慢 ${Math.round(worst)} ms｜畫質 ${{ high: '高', mid: '中', low: '低' }[s?.q] || '-'}，解析度 ${s ? s.pipe.w + '×' + s.pipe.h : '-'}｜三角形 ${i ? Math.round(i.triangles / 1000) : '-'}K，${i?.calls} 次繪製`; n = 0; worst = 0; last = t; }, 1000) }; requestAnimationFrame(f);
}
window.__yly = { S, GAMES, MENU, run, VERSION, capAct, show, ui, sfx, abort, select, finale, addBot, local, sel: id => { S.sel = Math.max(0, MENU.findIndex(e => e.id === id)); } }; boot();
