// 手機搖桿：加入房間 → 左邊搖桿、右邊 A（主要動作）和 B（道具）。畫面就是狀態：底色是你的玩家色，被打會閃紅、拿到道具 B 鍵會亮。
// 主機用 {t:'pad', mode, …} 告訴手機現在顯示什麼：lobby 大廳｜menu 選設施（園長）｜play 比賽｜wait 等待｜result 這一項的名次｜final 頒獎
// 手機送出 {t:'in', s 序號, x, y 搖桿, a 是否按住, na／nb 累計按了幾次}：每一筆都是完整狀態，掉封包也不怕。
import { PadNet, PROTO, cleanCode, qparam, netMode } from './net.js';
import { h, on } from './parts.js';
import { SPECIES, SPECIES_IDS, PCOLORS, speciesName, itemOf } from './theme.js';
import * as IC from './icons.js';

const NICK = '珍奶 雞排 布丁 麻糬 豆花 芋圓 湯圓 鬆餅 可樂 奶茶 泡芙 餅乾 仙草 愛玉 地瓜 花生 芝麻 栗子 年糕 饅頭 包子 蛋塔 蛋捲 米香 棉花糖 爆米花 甜甜圈 小籠包 蔥油餅 車輪餅'.split(' ');
const store = { get(k, d = '') { try { return localStorage.getItem('yly.' + k) ?? d; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('yly.' + k, v); } catch (e) { /* 無痕模式存不了也沒關係 */ } } };
const S = { view: 'join', pid: qparam('pid') || store.get('pid') || Math.random().toString(36).slice(2, 10), name: store.get('name') || NICK[Math.floor(Math.random() * NICK.length)], sp: SPECIES_IDS.includes(store.get('sp')) ? store.get('sp') : SPECIES_IDS[Math.floor(Math.random() * SPECIES_IDS.length)], auto: !SPECIES_IDS.includes(store.get('sp')), col: +store.get('col', '-1'), code: cleanCode(location.hash), link: null, me: null, pad: { mode: 'join' }, padN: 0, key: '', rtt: null, tries: 0, last: 0, left: false, wake: null, x: 0, y: 0, a: false, na: 0, nb: 0, seq: 0, sent: '', sentT: 0, buzz: store.get('buzz', '1') === '1', lefty: store.get('lefty') === '1', navT: 0, coinT: 0 };
if (!qparam('pid')) store.set('pid', S.pid);
const app = document.getElementById('app'), svg = (s, cls = '') => { const e = h('i.ic' + (cls ? '.' + cls : '')); e.innerHTML = s; return e; }, B = (cls, kids, f) => { const b = on(h('button' + cls, kids), f); b.type = 'button'; return b; };
const who = h('div.who'), netEl = h('span.net'), gear = B('.gear', '設定', () => settings()), main = h('div'), flash = h('div'), toastEl = h('div'), P = h('div', h('div.top', who, netEl, gear), main, flash, toastEl); P.id = 'pad'; main.id = 'main'; flash.id = 'flash'; toastEl.id = 'toast'; app.replaceChildren(P);
const send = o => S.link?.send(o), r2 = v => Math.round(v * 100) / 100, buzz = p => { if (!S.buzz) return; try { navigator.vibrate?.(p); } catch (e) { /* iPhone 不支援震動 */ } };
let ac = null; const blip = (...fs) => { try { if (!ac || ac.state !== 'running') return; fs.forEach((f, i) => { const t = ac.currentTime + i * 0.09, o = ac.createOscillator(), g = ac.createGain(); o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.3, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.13); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + 0.15); }); } catch (e) { /* 沒聲音也能玩 */ } }; // iPhone 不能震動，用短音提醒
const colOf = i => PCOLORS[i] || PCOLORS[0];
function paint() { const c = colOf(S.me?.col ?? S.col); for (const [k, v] of [['--pc', c.hex], ['--pd', c.deep], ['--ps', c.soft]]) P.style.setProperty(k, v); const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = c.hex; }
const avatar = (sp, col) => { const e = h('span.av'); e.style.setProperty('--ps', colOf(col).soft); e.style.setProperty('--pc', colOf(col).hex); e.innerHTML = IC.petAvatar(sp, colOf(col).hex); return e; };

// ───────── 回饋：閃一下、震一下、跳一行字 ─────────
function pop(k, text) { // hit 被打｜good 好事｜go 開始／停｜item 拿到道具｜coin 吃到金幣｜tap 輕震｜note 一行字
  if (k === 'coin') { const t = performance.now(); if (t - S.coinT > 70) { S.coinT = t; buzz(8); } return; } if (k === 'tap') return buzz(18); /* 很短的一下：松露的香味、忍者撿到金幣這類「只有你知道」的提示靠它，太短（12 毫秒）很多手機感覺不到 */
  if (k !== 'note' && k !== 'item') { flash.className = k; flash.getAnimations().forEach(a => a.cancel()); flash.animate([{ opacity: 0.85 }, { opacity: 0 }], { duration: k === 'hit' ? 520 : 380, easing: 'ease-out' }); }
  buzz(k === 'hit' ? [70, 40, 70] : k === 'go' ? 120 : k === 'item' ? [20, 30, 40] : 30); if (k === 'hit') blip(280, 200); else if (k === 'go') blip(880, 1320); else if (k === 'item') blip(990, 1320, 1760); else if (k === 'good') blip(784, 1175);
  if (text) { toastEl.textContent = text; toastEl.className = k; toastEl.getAnimations().forEach(a => a.cancel()); toastEl.animate([{ transform: 'translate(-50%, 40%) scale(.6)', opacity: 0 }, { transform: 'translate(-50%, 0) scale(1.1)', opacity: 1, offset: 0.2 }, { transform: 'translate(-50%, 0) scale(1)', opacity: 1, offset: 0.75 }, { transform: 'translate(-50%, -30%) scale(.95)', opacity: 0 }], { duration: k === 'note' ? 2600 : 900, easing: 'ease-out' }); }
}
async function awake() { try { if (navigator.wakeLock && !S.wake && netMode() !== 'room') { /* 作品頁的框架裡不准用螢幕恆亮，問了只會在主控台留一行錯誤 */ S.wake = await navigator.wakeLock.request('screen'); S.wake.addEventListener('release', () => { S.wake = null; }); } } catch (e) { /* 拿不到就算了，頂多螢幕會自己暗 */ } }
function arm() { try { ac ??= new (globalThis.AudioContext || globalThis.webkitAudioContext)(); ac.resume?.(); } catch (e) { /* 沒聲音也能玩 */ } awake(); } // 要在點擊事件裡呼叫

// ───────── 搖桿與按鍵 ─────────
// 搖桿是「浮動」的：手指按在左半邊哪裡，那裡就是中心。回傳要放進畫面的元素。
function stick() {
  const base = h('i.base'), knob = h('i.knob'), zone = h('div.stick', h('span.hintS', '搖桿'), base, knob); let id = null, ox = 0, oy = 0, R = 60;
  const put = (x, y) => { let dx = x - ox, dy = y - oy; const d = Math.hypot(dx, dy); if (d > R) { ox += (dx / d) * (d - R); oy += (dy / d) * (d - R); dx = x - ox; dy = y - oy; } const m = Math.min(1, Math.hypot(dx, dy) / R), k = m < 0.14 ? 0 : ((m - 0.14) / 0.86) / (m || 1); S.x = (dx / R) * k; S.y = (dy / R) * k; const r = zone.getBoundingClientRect(); base.style.transform = `translate(${ox - r.left}px,${oy - r.top}px)`; knob.style.transform = `translate(${ox - r.left + dx}px,${oy - r.top + dy}px)`; }; // 手指拉太遠，中心會跟著被拖過去
  const end = e => { if (e.pointerId !== id) return; id = null; S.x = S.y = 0; zone.classList.remove('on'); flush(); };
  zone.addEventListener('pointerdown', e => { if (id != null) return; e.preventDefault(); arm(); id = e.pointerId; try { zone.setPointerCapture(id); } catch (x) { /* 沒差 */ } const r = zone.getBoundingClientRect(); R = Math.max(42, Math.min(r.width, r.height) * 0.3); ox = Math.min(r.right - R * 0.6, Math.max(r.left + R * 0.6, e.clientX)); oy = Math.min(r.bottom - R * 0.6, Math.max(r.top + R * 0.6, e.clientY)); zone.classList.add('on'); put(e.clientX, e.clientY); });
  zone.addEventListener('pointermove', e => { if (e.pointerId === id) { e.preventDefault(); put(e.clientX, e.clientY); } }); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) zone.addEventListener(n, end); return zone;
}
function btn(cls, kids, down, up) { const b = h('button.' + cls, kids); b.type = 'button'; let id = null; const end = e => { if (e.pointerId !== id) return; id = null; b.classList.remove('on'); up?.(); }; b.addEventListener('pointerdown', e => { e.preventDefault(); arm(); if (id != null) return; id = e.pointerId; try { b.setPointerCapture(id); } catch (x) { /* 沒差 */ } b.classList.add('on'); down(); }); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(n, end); return b; }
const pressA = () => { const m = S.pad.mode; buzz(14); if (m === 'menu' || ((m === 'result' || m === 'final') && S.pad.cap)) return send({ t: 'tap', b: 'ok' }); S.na = (S.na + 1) & 255; S.a = true; flush(); };
const pressB = () => { const m = S.pad.mode; buzz(14); if (m === 'menu') return send({ t: 'tap', b: 'back' }); S.nb = (S.nb + 1) & 255; flush(); };
function flush() { if (!S.link) return; const s = `${r2(S.x)},${r2(S.y)},${S.a ? 1 : 0},${S.na},${S.nb}`, t = performance.now(); if (s === S.sent && t - S.sentT < 250) return; S.sent = s; S.sentT = t; send({ t: 'in', s: ++S.seq, x: r2(S.x), y: r2(S.y), a: S.a ? 1 : 0, na: S.na, nb: S.nb }); }
setInterval(() => { if (S.view !== 'play' || !S.link) return; if (S.pad.mode === 'menu') { const t = performance.now(), hz = Math.abs(S.x) > Math.abs(S.y), d = hz ? S.x : S.y; if (Math.abs(d) > 0.6) { if (t > S.navT) { S.navT = t + (S.navT ? 280 : 420); send({ t: 'tap', b: hz ? (d > 0 ? 'next' : 'prev') : d > 0 ? 'down' : 'up' }); buzz(8); } } else S.navT = 0; return; } /* 選單：左右換前後一個、上下換排 */ flush(); }, 33); // 一秒 30 次；沒變化就不送（每 0.25 秒送一次保持連線）

// ───────── 畫面 ─────────
function view(v) { S.view = v; P.dataset.view = v; S.key = ''; who.hidden = v !== 'play'; if (v !== 'play') { delete P.dataset.mode; delete P.dataset.tone; } }
const tip = s => { const t = main.querySelector('.tip'); if (t) t.textContent = s || ''; };
function join(msg = '') {
  view('join'); paint(); let code = S.code; const box = h('div.code'), nm = h('input'); nm.id = 'name'; nm.maxLength = 8; nm.value = S.name; nm.autocomplete = 'off'; nm.enterKeyHint = 'done'; nm.setAttribute('aria-label', '名字');
  const type = () => { const i = h('input'); i.id = 'code'; i.maxLength = 4; i.placeholder = 'ABCD'; i.autocapitalize = 'characters'; i.autocomplete = 'off'; i.value = code.length === 4 ? '' : code; i.setAttribute('aria-label', '房號'); i.addEventListener('input', () => { code = i.value = cleanCode(i.value); if (code.length === 4) i.blur(); }); box.replaceChildren(i); return i; };
  if (code.length === 4) box.append(h('div.tiles', [...code].map(c => h('b', c))), B('.sm', '改', () => type().focus())); else type();
  const face = h('div.face'), spn = h('b'), draw = () => { face.replaceChildren(avatar(S.sp, S.col >= 0 ? S.col : SPECIES_IDS.indexOf(S.sp))); spn.textContent = speciesName(S.sp); }, turn = d => { const n = SPECIES_IDS.length; S.sp = SPECIES_IDS[(SPECIES_IDS.indexOf(S.sp) + d + n) % n]; S.auto = false; store.set('sp', S.sp); draw(); buzz(8); }; draw();
  const go = B('.big', '加入', async () => { if (go.disabled) return; if (code.length !== 4) return tip('請輸入大螢幕上的 4 個英文字'); go.disabled = true; S.code = code; S.name = nm.value.trim().slice(0, 8) || S.name; store.set('name', S.name); tip('連線中'); arm(); document.activeElement?.blur?.(); S.left = false; S.tries = 0; await connect(true); go.disabled = false; });
  main.replaceChildren(h('div.form', h('h1', '手機遊樂園'), h('div.pick', B('.arrow', '‹', () => turn(-1)), h('div', face, spn), B('.arrow', '›', () => turn(1))), h('label', h('span', '名字'), h('div.name', nm, B('.sm', '換一個', () => { nm.value = NICK[Math.floor(Math.random() * NICK.length)]; }))), h('label', h('span', '房號'), box), go, h('div.tip', msg || (code.length === 4 ? '' : '先用電腦或電視打開同一個網址當大螢幕，再輸入上面的房號'))));
}
function settings() {
  const seg = (title, opts, cur, fn) => { const s = h('div.seg'), bs = opts.map(([v, t]) => B(v === cur ? '.on' : '', t, () => { bs.forEach(b => b.classList.remove('on')); bs[opts.findIndex(o => o[0] === v)].classList.add('on'); fn(v); })); s.append(...bs); return h('div.rowS', h('span', title), s); }, close = () => sh.remove();
  const sh = h('div.sheet', h('div', h('h2', '設定'), seg('震動', [['1', '開'], ['0', '關']], S.buzz ? '1' : '0', v => { S.buzz = v === '1'; store.set('buzz', v); buzz(30); }), seg('搖桿位置', [['0', '左手'], ['1', '右手']], S.lefty ? '1' : '0', v => { S.lefty = v === '1'; store.set('lefty', v); P.classList.toggle('lefty', S.lefty); }), h('p', S.rtt != null ? `連線延遲約 ${S.rtt} 毫秒` : ''), h('div.two', B('', '全螢幕', () => { try { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.().catch(() => {}); } catch (e) { /* iPhone 沒有 */ } close(); }), S.link ? B('', '離開房間', () => { close(); leave(''); }) : null), B('.big', '好了', close)));
  sh.addEventListener('click', e => { if (e.target === sh) close(); }); P.append(sh);
}
let els = null; // 比賽畫面的元素，結構沒變就只換字
function draw() {
  const m = S.pad, me = S.me || {}, mode = m.mode, k = [mode, me.sp, me.col, me.name, m.cap, mode === 'menu' ? m.items?.length : '', mode === 'final' ? JSON.stringify(m.award) + m.rank : '', mode === 'result' ? [m.rank, m.coins, m.bonus, m.total, m.last, m.next].join() : ''].join('|');
  P.dataset.mode = mode; P.dataset.tone = m.tone || ''; P.classList.toggle('lefty', S.lefty); P.classList.toggle('out', !!m.out); paint();
  if (k !== S.key) { S.key = k; els = {}; build(m, me); }
  if (mode === 'play') { const E = els, al = m.big || m.a || '', ak = al + '|' + (m.ai || '') + '|' + (m.an ?? -1); if (ak !== E.aK) { E.aK = ak; E.a.firstChild.textContent = al; E.a.dataset.len = String(Math.min(4, [...al].length)); E.ai.innerHTML = m.ai ? IC.icon(m.ai) : ''; E.a.classList.toggle('pic', !!m.ai); E.an.textContent = m.an >= 0 ? String(m.an) : ''; E.an.hidden = !(m.an >= 0); E.a.classList.toggle('empty', m.an === 0); } E.a.classList.toggle('off', !m.a && !m.big);
    const pk = m.pic || ''; if (pk !== E.picK) { E.picK = pk; E.pic.innerHTML = pk ? IC.icon(pk) : ''; E.pic.hidden = !pk; if (pk) E.pic.animate([{ transform: 'scale(.4)' }, { transform: 'scale(1.15)' }, { transform: 'scale(1)' }], { duration: 320, easing: 'ease-out' }); } const mt = m.mt ?? -1; if (mt !== E.mtV) { E.mtV = mt; E.mt.hidden = mt < 0; if (mt >= 0) { E.mt.firstChild.style.width = Math.round(mt * 100) + '%'; E.mt.dataset.lv = mt >= 0.85 ? 'hi' : mt >= 0.5 ? 'mid' : 'lo'; } } /* mt：量表 0～1（松露的香味、托盤的晃動、棉花糖的大小） */ if (E.b) E.b.classList.toggle('none', !!m.nob); /* pic：這個設施要你看的大圖示（水果地板喊的水果）；nob：這個設施沒有道具鍵 */
    const bk = (m.bf || []).join(','); if (bk !== E.bfK) { E.bfK = bk; E.bfs.innerHTML = (m.bf || []).map(id => '<b>' + IC.itemIcon(id) + '</b>').join(''); if (bk) E.bfs.animate([{ transform: 'scale(1.4)' }, { transform: 'scale(1)' }], { duration: 300, easing: 'cubic-bezier(.3,1.6,.5,1)' }); } const it = m.roll ? '?' : m.item || ''; if (it !== E.itemK) { E.itemK = it; E.b.classList.toggle('has', !!m.item); E.b.classList.toggle('roll', !!m.roll); E.bi.innerHTML = m.item ? IC.itemIcon(m.item) : ''; E.bn.textContent = m.item ? itemOf(m.item)?.name || '' : m.roll ? '抽道具…' : '道具'; if (m.item) E.b.animate([{ transform: 'scale(1.3)' }, { transform: 'scale(1)' }], { duration: 300, easing: 'cubic-bezier(.3,1.6,.5,1)' }); }
    if (m.coins !== E.coinV) { const up = m.coins > (E.coinV ?? 0); E.coinV = m.coins; E.coin.textContent = String(m.coins); if (up) E.coin.animate([{ transform: 'scale(1.4)' }, { transform: 'scale(1)' }], { duration: 220 }); } E.rank.textContent = m.rank >= 0 ? (m.rl ? `${m.rl}第 ${m.rank + 1}` : `第 ${m.rank + 1} 名`) : ''; E.rank.classList.toggle('first', m.rank === 0);
    const line = m.ph === 'intro' ? (m.ok ? '準備好了！等其他人' : '動一動搖桿、按按看') : m.ph === 'ready' ? '預備…' : m.out ? '馬上回到場上' : m.bad || m.note || ''; if (line !== E.lineK) { E.lineK = line; E.line.textContent = line; } E.line.classList.toggle('bad', !!m.bad && m.ph === 'play' && !m.out); const ttl = m.ph === 'intro' ? m.how : m.title; if (ttl !== E.ttlK) { E.ttlK = ttl; E.ttl.textContent = ttl || ''; E.ttl.classList.toggle('how', m.ph === 'intro'); } E.skip.hidden = !(m.ph === 'intro' && m.cap); }
  else if (mode === 'lobby') { els.start.hidden = !m.cap; els.note.textContent = m.cap ? '人到齊了就按開始' : m.capName ? `等園長 ${m.capName} 按開始` : '先跑一跑熱身'; }
  else if (mode === 'menu') { const L = m.items[m.sel]?.[3] || 'park'; els.items.forEach((b, i) => b.classList.toggle('on', i === m.sel)); els.tabs.forEach(t => t.classList.toggle('on', t.dataset.land === L)); els.lists.forEach(l => { l.hidden = l.dataset.land !== L; }); }
}
function build(m, me) {
  const mode = m.mode, ctl = (aLabel, withB) => { const ai = h('i.ai'), an = h('em.an'), a = btn('a', [h('span', aLabel), ai, an], pressA, () => { S.a = false; flush(); }), bi = h('i.bi'), bn = h('small', '道具'), b = withB ? btn('b', [bi, bn], pressB) : null; an.hidden = true; Object.assign(els, { a, ai, an, b, bi, bn }); return [stick(), h('div.btns', b, a)]; };
  who.replaceChildren(avatar(me.sp, me.col), h('b', me.name || ''));
  if (mode === 'play') { const coin = h('b', '0'), rank = h('span.rank'), line = h('div.line'), ttl = h('div.ttl'), skip = B('.sm.skip', '不用試了，直接開始', () => send({ t: 'tap', b: 'ok' })), bfs = h('div.bfs'), pic = h('div.hpic'), mt = h('div.meter', h('i')); pic.hidden = true; mt.hidden = true; Object.assign(els, { coin, rank, line, ttl, skip, bfs, pic, mt, coinV: undefined, itemK: undefined }); main.replaceChildren(h('div.hud', ttl, h('div.coins', svg(IC.icon('coin')), coin, rank), bfs, pic, mt, line, skip), ...ctl(m.a, true)); }
  else if (mode === 'lobby') { const start = B('.big.start', '全員到齊，開始', () => { send({ t: 'tap', b: 'ok' }); buzz(20); }), note = h('div.line'); Object.assign(els, { start, note }); main.replaceChildren(h('div.hud', h('div.me', B('.arrow', '‹', () => { send({ t: 'cfg', k: 'sp', v: -1 }); buzz(8); }), h('div', avatar(me.sp, me.col), h('b', speciesName(me.sp))), B('.arrow', '›', () => { send({ t: 'cfg', k: 'sp', v: 1 }); buzz(8); })), B('.sm', '換顏色', () => { send({ t: 'cfg', k: 'col', v: 1 }); buzz(8); }), note, start), ...ctl('衝', false)); }
  else if (mode === 'menu') { // 選單分成幾區：上面一排分頁，下面只列這一區的卡片（巡迴賽那一張排第一個）
    const lands = m.lands?.length ? m.lands : [['park', '', 'tour']], lc = L => (L && L !== 'park' ? '.' + L : '');
    const items = m.items.map(([id, name, tag, land, tour], i) => { const b = B('.gi' + lc(land) + (tour ? '.tr' : ''), [svg(id === 'fes' ? IC.icon('lantern') : id === 'fete' ? IC.icon('fanion') : IC.gameIcon ? IC.gameIcon(id) : IC.icon('star')), h('b', name), h('small', tag)], () => { send({ t: 'tap', b: 'sel' + i }); buzz(10); }); b.dataset.land = land || 'park'; b.dataset.id = id; return b; });
    const tabs = lands.map(([id, name, icon]) => { const b = B('.tb' + lc(id), [svg(icon === 'tour' ? IC.gameIcon('tour') : IC.icon(icon)), h('b', name)], () => { send({ t: 'tap', b: 'land' + id }); buzz(10); }); b.dataset.land = id; return b; }), lists = lands.map(([id]) => { const mine = items.filter(b => b.dataset.land === id), l = h('div.list.many' + (mine.length <= 7 ? '.one' : ''), mine); l.dataset.land = id; return l; });
    Object.assign(els, { items, tabs, lists }); main.replaceChildren(h('div.hud.menu', lands.length > 1 ? h('div.tabs', tabs) : h('div.ttl', '園長請選：點一下，大螢幕會跟著換'), lists, B('.big', '就玩這個', () => { send({ t: 'tap', b: 'ok' }); buzz(20); })));
  }
  else if (mode === 'result') { const r = m.rank; main.replaceChildren(h('div.card', h('div.ttl', m.title), h('div.place' + (r === 0 ? '.first' : ''), r < 3 ? svg(IC.icon('medal' + (r + 1))) : null, h('b', `第 ${r + 1} 名`)), h('div.sum', h('span', svg(IC.icon('coin')), String(m.coins)), m.bonus ? h('span.bo', `名次獎金 +${m.bonus}`) : null, m.mul > 1 ? h('span.mu', '加倍 ×' + m.mul) : null), m.tour ? h('div.tot', '累計 ', h('b', String(m.total)), ' 枚') : null, m.cap ? B('.big', m.last ? (m.tour ? '進頒獎典禮' : '回選單') : m.next ? '下一項：' + m.next : '下一項', () => { send({ t: 'tap', b: 'ok' }); buzz(20); }) : h('div.line', m.next ? '下一項：' + m.next : '看大螢幕'))); }
  else if (mode === 'final') { const r = m.rank, a = m.award; main.replaceChildren(h('div.card.final', h('div.ttl', '頒獎典禮'), h('div.bigav', avatar(me.sp, me.col)), h('div.place' + (r === 0 ? '.first' : ''), r >= 0 && r < 3 ? svg(IC.icon('medal' + (r + 1))) : null, h('b', r >= 0 ? `第 ${r + 1} 名` : '')), h('div.sum', h('span', svg(IC.icon('coin')), String(m.total ?? 0))), a ? h('div.award', h('b', a.title), h('small', a.why)) : null, m.cap ? B('.big', '回選單', () => { send({ t: 'tap', b: 'ok' }); buzz(20); }) : h('div.line', '謝謝光臨'))); }
  else main.replaceChildren(h('div.card', h('div.wait', m.big || '等'), h('div.line', m.text || '看大螢幕')));
}

// ───────── 連線 ─────────
const why = e => { const t = e?.type || ''; if (t === 'peer-unavailable') return '找不到這個房號，看一下大螢幕再輸入'; if (t === 'no-room') return '這個頁面連不上多人房間，請確認已登入 Claude'; if (t === 'browser-incompatible') return '這個瀏覽器不支援，請改用 Safari 或 Chrome'; if (['timeout', 'network', 'server-error', 'socket-error', 'socket-closed', 'disconnected'].includes(t)) return '連不上配對服務，檢查網路後再按一次'; return `連線失敗（${t || e?.message || '不明原因'}）`; };
async function connect(first) {
  netEl.textContent = '連線中'; if (first) tip('連線中');
  try {
    const link = await new PadNet().connect(S.code); if (S.left) return link.close(); S.link = link; S.tries = 0; S.last = Date.now(); S.sent = ''; S.padN = 0; /* 新的線重新數：主機重新整理後序號會從頭來 */ link.onMsg = onMsg; link.onClose = lost; link.send({ t: 'hello', v: PROTO, pid: S.pid, name: S.name, sp: S.sp, col: S.col, auto: S.auto ? 1 : 0 }); /* auto＝毛孩是隨機給的，撞到別人就請主機換一隻 */ netEl.textContent = '';
    try { sessionStorage.setItem('yly.room', S.code); } catch (e) { /* 沒差 */ } if (first) { S.pad = { mode: 'wait', big: '等', text: '連上了，請看大螢幕' }; view('play'); draw(); try { history.replaceState(null, '', location.pathname + location.search + '#' + S.code); } catch (e) { /* 不重要 */ } }
  } catch (e) { if (first) { netEl.textContent = ''; tip(why(e)); } else retry(); }
}
function lost() { S.link = null; if (S.left) return; netEl.textContent = '斷線，重連中'; retry(); }
function retry() { if (S.left) return; if (++S.tries > 40) { S.left = true; return join('連不回房間，請重新加入'); } setTimeout(() => connect(false), 1500); }
function leave(msg) { S.left = true; try { sessionStorage.removeItem('yly.room'); } catch (e) { /* 沒差 */ } const l = S.link; S.link = null; if (l) { l.onClose = null; l.close(); } join(msg); }
function onMsg(m) {
  if (!m) return; S.last = Date.now();
  if (m.t === 'ping') { send({ t: 'pong', ts: m.ts }); if (m.rtt != null) { S.rtt = m.rtt; netEl.textContent = m.rtt < 120 ? '' : m.rtt < 260 ? '連線普通' : '連線慢'; } }
  else if (m.t === 'wel') { S.me = m; S.name = m.name; S.sp = m.sp; S.col = m.col; S.auto = false; store.set('sp', m.sp); store.set('col', String(m.col)); paint(); if (S.view === 'play') draw(); }
  else if (m.t === 'pad') { if (m.n <= S.padN && S.padN - m.n < 1000) return; S.padN = m.n; const was = S.pad.mode; S.pad = m; if (m.mode !== was) { S.x = S.y = 0; S.a = false; S.navT = 0; } if (S.view === 'play') draw(); }
  else if (m.t === 'fx') pop(m.k, m.text);
  else if (m.t === 'bye') leave(m.why === 'full' ? '房間滿了（最多 8 隻）' : m.why === 'ver' ? '版本不同，請大螢幕和手機都重新整理' : '已離開房間');
}
setInterval(() => { if (S.link && Date.now() - S.last > 8000) { const l = S.link; l.onClose = null; l.close(); lost(); } }, 2000); // 主機太久沒消息就當作斷線，自己重連
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') awake(); else { S.x = S.y = 0; S.a = false; flush(); } });
addEventListener('hashchange', () => { const c = cleanCode(location.hash); if (c.length === 4 && c !== S.code) { S.code = c; leave(''); } });
for (const n of ['contextmenu', 'gesturestart', 'dblclick']) document.addEventListener(n, e => e.preventDefault());
window.__pad = { S, pop, pressA, pressB, flush }; join();
// 玩到一半不小心重新整理（或瀏覽器把分頁回收再打開）：同一個分頁、同一個房號就直接連回去，不用再按一次加入
try { if (S.code.length === 4 && sessionStorage.getItem('yly.room') === S.code) { tip('連回房間中'); S.left = false; S.tries = 0; connect(true); } } catch (e) { /* 沒差 */ }
