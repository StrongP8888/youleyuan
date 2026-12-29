// 大螢幕介面：疊在 3D 畫面上的 DOM。只負責畫，不管規則；host.js 告訴它現在是哪個畫面、數字是多少。
// 視覺語彙：深藍貼紙卡（玩家色邊框）、黃色按鈕、奶油色紙條；數字用 Lilita One。
import { h, on } from './parts.js';
import { PCOLORS, speciesName, itemOf } from './theme.js';
import * as IC from './icons.js';

const svg = (s, cls = '') => { const e = h('i.ic' + (cls ? '.' + cls : '')); e.innerHTML = s; return e; };
const col = p => PCOLORS[p.col] || PCOLORS[0];
const avatar = (p, cls = '') => { const e = h('span.av' + (cls ? '.' + cls : '')); e.style.setProperty('--pc', col(p).hex); e.style.setProperty('--pd', col(p).deep); e.style.setProperty('--ps', col(p).soft); e.innerHTML = IC.petAvatar(p.sp, col(p).hex); return e; };
const gameIcon = id => (IC.gameIcon ? IC.gameIcon(id) : IC.icon(id === 'crown' ? 'crown' : id === 'rain' ? 'coin' : 'star'));
const rise = (e, d = 0, y = '130%') => { e.animate([{ transform: `translateY(${y})`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 480, delay: d, easing: 'cubic-bezier(.2,1.25,.4,1)', fill: 'backwards' }); return e; };
const drop = (e, d = 0) => { e.animate([{ transform: 'translateY(-140%) rotate(-2deg)' }, { transform: 'translateY(0) rotate(.6deg)', offset: 0.6 }, { transform: 'rotate(-.3deg)', offset: 0.8 }, { transform: 'none' }], { duration: 800, delay: d, easing: 'cubic-bezier(.3,.9,.4,1)', fill: 'backwards' }); return e; };
const pop = (e, d = 0) => { e.animate([{ transform: 'scale(0)' }, { transform: 'scale(1.18)', offset: 0.6 }, { transform: 'scale(1)' }], { duration: 420, delay: d, easing: 'ease-out', fill: 'backwards' }); return e; };
const bump = e => e.animate([{ transform: 'scale(1.35)' }, { transform: 'scale(1)' }], { duration: 260, easing: 'cubic-bezier(.3,1.6,.5,1)' });
const BUFFS = [['boost', 'cookie'], ['gum', 'gum'], ['magnet', 'magnet'], ['giant', 'giant'], ['x2', 'x2'], ['rainbow', 'rainbow']]; // 模擬裡的狀態 → 道具圖示
const RANK = ['第一名', '第二名', '第三名', '第四名', '第五名', '第六名', '第七名', '第八名'];

export class UI {
  constructor(root, act) {
    this.root = root; this.act = act; this.names = h('div'); this.names.id = 'names'; this.pops = h('div'); this.pops.id = 'pops'; this.pool = []; this.sec = null; this.u = null;
    this.wipeEl = h('div', h('i'), h('i'), h('i'), h('i')); this.wipeEl.id = 'wipe';
    const B = (ic, t, f) => { const b = on(h('button', svg(IC.icon(ic)), h('span', t)), f); b.type = 'button'; return b; };
    this.bMute = B('sound', '關聲音 M', act.mute); this.bar = h('div', B('bot', '加電腦毛孩 B', act.bot), on(h('button', h('span', '減一隻 N')), act.unbot), B('back', '返回 Esc', act.back), this.bMute, B('full', '全螢幕 H', act.full)); this.bar.id = 'bar';
    this.sound = h('div', svg(IC.icon('sound')), '按一下畫面打開聲音'); this.sound.id = 'sound'; root.append(this.names, this.pops, this.sound, this.bar, this.wipeEl);
    let to = 0; addEventListener('pointermove', e => { if (e.pointerType === 'touch') return; this.bar.classList.add('on'); clearTimeout(to); to = setTimeout(() => this.bar.classList.remove('on'), 2600); });
  }
  open(id, ...kids) { this.sec?.remove(); this.sec = h('section', ...kids); this.sec.id = id; this.root.insertBefore(this.sec, this.bar); this.u = null; this.cnt?.remove(); this.cnt = null; return this.sec; }
  muted(m) { this.bMute.lastChild.textContent = m ? '開聲音 M' : '關聲音 M'; this.bMute.firstChild.innerHTML = IC.icon(m ? 'mute' : 'sound'); }
  // 轉場：四條糖果色的布幕掃過去，中間換畫面
  wipe(mid) { const el = this.wipeEl, bars = [...el.children]; el.classList.add('on'); const A = bars.map((b, i) => b.animate([{ transform: 'translateX(-105%)' }, { transform: 'translateX(0)' }], { duration: 330, delay: i * 55, easing: 'cubic-bezier(.6,0,.3,1)', fill: 'both' })); return A.at(-1).finished.then(() => { try { mid(); } catch (e) { console.error(e); } return new Promise(r => setTimeout(r, 90)); }).then(() => Promise.all(bars.map((b, i) => b.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(105%)' }], { duration: 330, delay: i * 55, easing: 'cubic-bezier(.6,0,.3,1)', fill: 'both' }).finished))).then(() => { el.classList.remove('on'); for (const b of bars) b.getAnimations().forEach(a => a.cancel()); }).catch(() => { el.classList.remove('on'); }); }

  // ───── 大廳 ─────
  lobby({ code, url, qr, offline, mode }) {
    const img = h('img.qr'); if (qr) img.src = qr; img.alt = '加入用的 QR Code';
    const card = offline ? h('div.join.offline', h('h2', '現在連不上手機'), h('p', offline), h('p', '用鍵盤一樣能玩：按 F 或 K 加入'), on(h('button.btn', '再連一次'), () => this.act.retry())) : h('div.join', h('h2', svg(IC.icon('phone')), '手機掃描加入'), img, h('div.code', h('small', '房號'), h('div.tiles', [...code].map(c => h('b', c)))), mode === 'room' ? h('div.url.rm', h('span', '手機要登入有權限的 Claude 帳號'), document.createElement('claude-share')) : h('div.url', url.replace(/^https?:\/\//, '').replace(/#.*$/, ''))); // 作品頁裡的房間只收登入的人；旁邊放平台自己的分享鈕（沒開放時它會自己藏起來）
    const strip = h('div.strip'), pr = on(h('button.prompt'), () => this.act.ok()), warn = h('div.warn'), tip = h('div.tip', h('b', '沒有手機也能玩'), h('span', '鍵盤按 '), h('kbd', 'F'), h('span', ' 加入（WASD 移動）'), h('br'), h('span', '或按 '), h('kbd', 'K'), h('span', ' 加入（方向鍵移動）')); warn.hidden = true;
    this.open('lobby', drop(card), strip, pr, tip, warn); let key = '', pk = '';
    this.u = ({ ps, cap, net, n }) => {
      const k = ps.map(p => [p.pid, p.sp, p.col, p.name, p.on, p === cap].join(':')).join('|');
      if (k !== key) { const had = new Set(key.split('|').map(s => s.split(':')[0])); key = k; strip.replaceChildren(...ps.map(p => { const c = h('div.pc' + (p.bot ? '.bot' : ''), avatar(p), h('div', h('b', p.name), h('small', p === cap ? '園長' : p.bot ? '電腦' : p.local ? '鍵盤' : speciesName(p.sp)))); c.style.setProperty('--pc', col(p).hex); c.style.setProperty('--pd', col(p).deep); if (p === cap) c.classList.add('cap'); if (!had.has(p.pid)) pop(c); return c; }), ...Array.from({ length: Math.max(0, Math.min(8, Math.max(4, ps.length + 1)) - ps.length) }, () => h('div.pc.empty', h('span.av'), h('div', h('b', '等待加入'))))); strip.classList.toggle('many', strip.children.length > 5); /* 人多：名牌改成直式的小卡，一排放得下 8 隻 */ }
      const ready = n > 0, t = !ps.length ? (offline ? '按 F 或 K 用鍵盤加入' : '等第一支手機加入') : !ready ? (offline ? '按 F 或 K 加入，或按 Enter 看示範' : '手機掃碼加入，或按 Enter 看示範') : cap && !cap.local ? `園長 ${cap.name} 按手機上的「開始」` : '按 Enter 開始'; if (t !== pk) { pk = t; pr.textContent = t; pr.classList.toggle('go', ready); } warn.hidden = !net; if (net) warn.textContent = net;
    };
  }
  // ───── 選單 ─────
  // 選單：設施分成幾區（遊樂園、日本祭典、法國小鎮），一次顯示一區——上面一排分頁，下面是這一區的卡片（巡迴賽在最左邊直的一張，設施每排六個）
  menu({ menu, lands = [], sel }) {
    const ico = e => svg(e.id === 'fes' ? IC.icon('lantern') : e.id === 'fete' ? IC.icon('fanion') : gameIcon(e.id), 'gi'), lc = L => (L && L !== 'park' ? '.' + L : '');
    const cards = menu.map((e, i) => { const b = on(h('button.gc' + (e.tour ? '.tour' : '') + lc(e.land), ico(e), h('b', e.name), h('small', e.tag)), () => this.act.pick(i)); b.type = 'button'; return b; });
    const used = lands.filter(L => menu.some(e => e.land === L.id)), pages = used.map(L => { const idx = menu.map((e, i) => (e.land === L.id ? i : -1)).filter(i => i >= 0), rows = Math.max(1, Math.ceil(idx.filter(i => !menu[i].tour).length / 6)), row = h('div.row.g2', idx.map(i => cards[i])); for (const i of idx) if (menu[i].tour) cards[i].style.gridRow = '1 / span ' + rows; if (rows === 1) row.classList.add('one'); /* 只有一排的區（法國小鎮六個）：卡片拉高成直的，三區的高度才一樣，換區時頁籤不會上下跳 */ row.hidden = true; return row; });
    const tabs = used.map(L => { const b = on(h('button.tb' + lc(L.id), svg(L.icon === 'tour' ? gameIcon('tour') : IC.icon(L.icon)), h('b', L.name), L.sub ? h('small', L.sub) : null), () => this.act.land?.(L.id)); b.type = 'button'; return b; }), bar = h('div.tabs', tabs, used.length > 1 ? h('span.hint', '搖桿推到底換區｜鍵盤 Q、E') : null);
    const list = h('div.tl'), info = h('div.info', h('h2'), h('p'), list), head = h('div.head', h('h1', '今天玩什麼？'), h('p', svg(IC.icon('stick')), '園長用搖桿選、按 A 決定。大螢幕也可以用方向鍵和 Enter'));
    this.open('menu', head, info, rise(h('div.dock', bar, pages), 80)); let cur = -1, page = -1;
    this.u = ({ sel }) => {
      if (sel === cur) return; cur = sel; const e = menu[sel], k = used.findIndex(L => L.id === e.land); cards.forEach((c, i) => c.classList.toggle('on', i === sel));
      if (k !== page) { const dir = k > page ? 1 : -1; pages.forEach((p, i) => { p.hidden = i !== k; }); tabs.forEach((t, i) => t.classList.toggle('on', i === k)); if (page >= 0) pages[k]?.animate([{ transform: `translateX(${dir * 5}rem)`, opacity: 0.2 }, { transform: 'none', opacity: 1 }], { duration: 240, easing: 'cubic-bezier(.2,1.1,.4,1)' }); page = k; } /* 翻到另一區：整頁滑進來 */
      info.dataset.land = e.land || 'park'; info.firstChild.replaceChildren(e.name, e.sub ? h('small', e.sub) : ''); /* 日本、法國的設施：名字後面一行原文小標 */ info.children[1].textContent = e.how; list.replaceChildren(...(e.tour ? e.tour.map((m, i) => h('span', svg(gameIcon(m.id)), m.name, i === e.tour.length - 1 ? h('em', '×2') : null)) : [])); list.hidden = !e.tour; info.animate([{ transform: 'translateY(.8rem)', opacity: 0.3 }, { transform: 'none', opacity: 1 }], { duration: 220, easing: 'ease-out' });
    };
    this.u({ sel });
  }
  // ───── 開場：說明＋試搖桿 ─────
  intro({ mod, no, of, last, roster }) {
    const hum = roster.filter(p => !p.bot), ticks = hum.map(p => { const e = h('div.tk', avatar(p), svg(IC.icon('check'), 'ck')); return e; });
    const K = mod.keys || (mod.a === 'jump' ? ['跳', '跳起來'] : ['衝', '衝撞']), pad = h('div.padpic', h('div.ph', h('i.stk', h('i')), mod.noB ? null : h('i.bb', svg(IC.itemIcon('yarn'))), h('i.ba' + ([...K[0]].length > 1 ? '.w' : ''), K[0])), h('div.lg', h('span', h('b', '搖桿'), mod.stick || '移動'), h('span', h('b.a', K[0]), K[1]), mod.noB ? null : h('span', h('b.b', '道具'), '丟出去'))), legend = mod.legend ? mod.legend.map(([ic, tx]) => h('span', svg(IC.icon(ic)), tx)) : [h('span', svg(IC.icon('chest')), '玩具箱：拿到按道具鍵丟人'), h('span', svg(IC.icon('chestgold')), '金寶箱：碰到就變強')]; /* 沒有寶箱的設施（水球迷宮）：不畫道具鍵，下面那一排換成它自己的說明 */
    const paper = h('div.paper', pad, h('div.how', h('h2', mod.name, mod.jp || mod.fr ? h('small' + (mod.fr ? '.fr' : ''), mod.jp || mod.fr) : null), h('p', mod.how), h('div.chests', legend), last ? h('p.x2', svg(IC.icon('coin')), '最後一項：金幣加倍！') : null), h('div.rdy', h('small', hum.length ? '動一動搖桿就算準備好' : '電腦毛孩示範中'), h('div', ticks)));
    this.open('intro', of > 1 ? drop(h('div.chip', `第 ${no} 項`, h('small', `共 ${of} 項`))) : null, rise(paper));
    this.u = ({ roster }) => { hum.forEach((p, i) => ticks[i].classList.toggle('ok', !!p.tried)); };
  }
  ready() { this.sec?.querySelector('.paper')?.animate([{ transform: 'none' }, { transform: 'translateY(130%)' }], { duration: 300, easing: 'ease-in', fill: 'forwards' }); }
  // 倒數的大數字（3、2、1；0 是「開始！」）
  count(n) { this.cnt?.remove(); const e = (this.cnt = h('div.count' + (n ? '' : '.go'), n ? String(n) : '開始！')); this.root.insertBefore(e, this.bar); e.animate([{ transform: 'scale(2.4)', opacity: 0 }, { transform: 'scale(1)', opacity: 1, offset: 0.25 }, { transform: 'scale(1)', opacity: 1, offset: 0.75 }, { transform: 'scale(.7)', opacity: 0 }], { duration: n ? 780 : 1100, easing: 'cubic-bezier(.2,1.4,.4,1)', fill: 'forwards' }).finished.then(() => { if (this.cnt === e) { e.remove(); this.cnt = null; } }).catch(() => {}); }
  // ───── 比賽中：計時、口令、每隻毛孩的計分卡 ─────
  play({ mod, roster, secs, last, no, of }) {
    const time = h('b', String(Math.ceil(secs))), clock = h('div.clock' + (mod.clockAt ? '.' + mod.clockAt : ''), svg(IC.icon('clock')), time), say = h('div.say'), tag = h('div.tag', h('b', mod.name), of > 1 ? h('small', `第 ${no}／${of} 項`) : null, last ? h('em', '金幣 ×2') : null);
    const cards = roster.map(p => { const n = h('b.n', '0'), it = h('i.it'), rk = h('i.rk'), ex = h('small.ex'), bf = h('i.bf'), c = h('div.sc' + (p.bot ? '.bot' : ''), avatar(p), h('div.nm', p.bot ? svg(IC.icon('bot')) : null, p.name), h('div.cn', svg(IC.icon('coin')), n, ex), it, rk, bf); c.style.setProperty('--pc', col(p).hex); c.style.setProperty('--pd', col(p).deep); return { c, n, it, rk, ex, bf, bfV: '', exV: '', v: 0, item: undefined, r: -1, out: false }; }), row = h('div.cards.n' + roster.length + (mod.noB ? '.noit' : ''), cards.map(x => x.c)); /* noit：這個設施沒有道具，計分卡上不留道具格 */
    this.open('play', drop(clock), tag, say, rise(row)); let lastT = -1, sayK = '';
    this.u = ({ left, st, hud, rank }) => {
      const t = Math.ceil(left); if (t !== lastT) { lastT = t; time.textContent = String(t); clock.classList.toggle('hot', t <= 10); if (t <= 10) bump(time); }
      const k = (hud.say || '') + '|' + (hud.tone || '') + '|' + (hud.pic || ''); if (k !== sayK) { sayK = k; say.replaceChildren(...(hud.pic ? [svg(IC.icon(hud.pic))] : []), hud.say || ''); say.className = 'say ' + (hud.tone || '') + (hud.pic ? ' pic' : '') + (mod.sayAt ? ' ' + mod.sayAt : '') + (hud.say ? ' on' : ''); if (hud.say) pop(say); } /* pic：前面放一個大圖示（水果地板喊水果） */
      let tied = 0; if (rank) for (const v of rank) if (v === 0) tied++; /* 超過兩個人同分領先：等於沒有領先者，先不戴皇冠 */
      st.ps.forEach((q, i) => { const x = cards[i]; if (!x) return; if (q.coins !== x.v) { const up = q.coins > x.v; x.v = q.coins; x.n.textContent = String(q.coins); if (up) bump(x.n); else x.c.animate([{ transform: 'translateX(-.4rem)' }, { transform: 'translateX(.4rem)' }, { transform: 'none' }], { duration: 200 }); }
        const item = q.roll > 0 ? '?' : q.item; if (item !== x.item) { x.item = item; x.it.className = 'it' + (item ? ' on' : '') + (item === '?' ? ' roll' : ''); x.it.innerHTML = item && item !== '?' ? IC.itemIcon(item) : ''; if (item && item !== '?') pop(x.it); }
        const bfV = BUFFS.filter(([k]) => q[k] > 0).map(v => v[1]).join(','); if (bfV !== x.bfV) { x.bfV = bfV; x.bf.innerHTML = bfV ? bfV.split(',').map(id => '<b>' + IC.itemIcon(id) + '</b>').join('') : ''; if (bfV) pop(x.bf); } /* 身上的 Buff：卡片上緣的小圓章 */
        const exV = hud.extra ? String(hud.extra[i] ?? '') : ''; if (exV !== x.exV) { x.exV = exV; if (exV.includes('{')) x.ex.innerHTML = exV.replace(/[<>&]/g, '').replace(/\{(\w+)\}/g, (_, n) => `<i class="xi">${IC.icon(n)}</i>`); else x.ex.textContent = exV; x.ex.classList.toggle('only', /^(\{\w+\})+$/.test(exV)); /* 只有圖示的小標籤（迴轉壽司：現在要的那一種）：放大成一個看得清楚的圓牌 */ } /* 小標籤裡的 {圖示名} 會換成圖示（水球迷宮：水球幾顆、水柱幾格） */ const r = rank && rank[i] === 0 && q.coins >= 3 && tied <= 2 ? 0 : 1; /* 皇冠：領先而且至少 3 枚才戴（開場大家都 0、1 枚不算領先） */ if (r !== x.r) { x.r = r; x.rk.innerHTML = r === 0 ? IC.icon('crown') : ''; x.c.classList.toggle('lead', r === 0); } const out = q.out > 0; if (out !== x.out) { x.out = out; x.c.classList.toggle('out', out); } });
    };
  }
  outro(text, at = '') { const b = h('div.ribbon' + (at ? '.' + at : ''), h('span', text)); this.sec?.append(b); pop(b); }
  // ───── 這一項的排名 ─────
  result({ mod, roster, order, coins, rank, bonus, mul, gain, bank, tour, last, no, of, next }) {
    const rows = order.map((i, k) => { const p = roster[i], r = rank[i], e = h('div.rr.r' + r, h('i.rank', r < 3 ? svg(IC.icon('medal' + (r + 1))) : h('b', String(r + 1))), avatar(p), h('b.nm', p.name), h('span.c', svg(IC.icon('coin')), h('b', String(coins[i]))), h('span.bo', bonus[i] ? `+${bonus[i]}` : ''), mul > 1 ? h('span.mu', '×' + mul) : null, tour ? h('span.tot', h('small', '總金幣'), h('b', String(bank[i]))) : null); e.style.setProperty('--pc', col(p).hex); e.style.setProperty('--pd', col(p).deep); return rise(e, 250 + k * 110, '40%'); });
    const board = h('div.board.n' + rows.length, h('h2', h('b', mod.name), tour ? h('small', `第 ${no}／${of} 項`) : null, mul > 1 ? h('em', '金幣加倍') : null), h('div.cols' + (tour ? '' : '.solo'), h('span'), h('span', '這一項'), h('span', '名次獎金'), tour ? h('span', '累計') : null), ...rows), go = h('div.next', last && tour ? '園長按 A：進頒獎典禮' : last ? '園長按 A：回選單' : next ? ['園長按 A：下一項', h('b', svg(gameIcon(next.id)), next.name)] : '園長按 A：下一項'); /* 預告下一項是什麼 */
    this.open('result', drop(board), rise(go, 1600)).classList.toggle('many', rows.length > 6);
  }
  // ───── 頒獎 ─────
  final({ ps, prizes, cap }) {
    const king = ps[0], head = h('div.king', svg(IC.icon('crown')), h('div', h('small', king.award?.title || '樂園之王'), h('b', king.name)), h('span', svg(IC.icon('coin')), h('b', String(king.bank)))); head.style.setProperty('--pc', col(king).hex);
    const cards = prizes.map((z, k) => { const p = z.p, c = h('div.aw', h('i.rank', p.frank < 3 ? svg(IC.icon('medal' + (p.frank + 1))) : h('b', String(p.frank + 1))), avatar(p), h('div.who', h('b.nm', p.name), h('span.c', svg(IC.icon('coin')), String(p.bank))), h('div.prize', h('em', z.t), h('small', z.w))); c.style.setProperty('--pc', col(p).hex); c.style.setProperty('--pd', col(p).deep); return rise(c, 900 + k * 140); });
    this.open('final', drop(head, 300), h('div.aws.n' + prizes.length, cards), rise(h('div.next', '園長按 A：回選單'), 3000));
  }
  // ───── 毛孩頭上的名字 ─────
  labels(list, cap) {
    const pool = this.pool; while (pool.length < list.length) { const e = h('div.nm'); this.names.append(e); pool.push({ e, k: '' }); }
    const L = []; // 先換字、量大小，再排位置：擠在一起的名牌由下往上疊，不互相蓋住
    for (let i = 0; i < pool.length; i++) { const q = list[i], o = pool[i]; if (!q || !q.on) { if (o.k !== 'x') { o.k = 'x'; o.e.style.display = 'none'; o.dy = 0; } continue; } const p = q.p, k = p.name + '|' + p.col + '|' + (p === cap) + '|' + (q.dim ? 1 : 0) + '|' + (list.length > 5 ? 1 : 0); if (k !== o.k) { o.k = k; o.e.style.display = ''; o.e.textContent = p.name; o.e.style.setProperty('--pc', col(p).hex); o.e.style.setProperty('--pd', col(p).deep); o.e.className = 'nm' + (p === cap ? ' cap' : '') + (q.dim ? ' dim' : '') + (list.length > 5 ? ' mini' : ''); o.w = o.e.offsetWidth; o.h = o.e.offsetHeight; } L.push({ q, o }); }
    L.sort((a, b) => b.q.y - a.q.y); for (let i = 0; i < L.length; i++) { const a = L[i], gap = 3; let y = a.q.y; for (let n = 0; n < 8; n++) { let hit = false; for (let k = 0; k < i; k++) { const b = L[k], hh = Math.max(a.o.h, b.o.h) + gap; if (Math.abs(a.q.x - b.q.x) < (a.o.w + b.o.w) / 2 + gap && Math.abs(y - b.o.y) < hh) { y = b.o.y - hh; hit = true; } } if (!hit) break; } a.o.y = y; a.o.dy = (a.o.dy || 0) + (y - a.q.y - (a.o.dy || 0)) * 0.22; a.o.e.style.transform = `translate(${a.q.x.toFixed(1)}px,${(a.q.y + a.o.dy).toFixed(1)}px) translate(-50%,-100%)`; }
  }
  // 畫面上某一點跳出來的字（+3、皇冠！）
  // 畫面上跳一行字。t 是遊戲時間（秒）：同一個位置 0.45 秒內連續的加分（或連續的扣分）合併成一個數字；跟還在畫面上的字會撞在一起就往上讓一行。
  pop(x, y, text, tone = '', t = performance.now() / 1000) {
    const L = (this.popL ||= []), rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 9, m = /^([+\-−])(\d+)$/.exec(String(text)); for (let i = L.length - 1; i >= 0; i--) if (t - L[i].t > 1.0 || t < L[i].t || !L[i].e.isConnected) L.splice(i, 1);
    if (m) { const o = L.find(o => o.sign === m[1] && t - o.t < 0.45 && Math.abs(o.x - x) < 7 * rem && Math.abs(o.y0 - y) < 7 * rem); if (o) { o.n += +m[2]; o.e.textContent = m[1] + o.n; if (tone === 'big') o.e.classList.add('big'); o.e.animate([{ scale: 1.3 }, { scale: 1 }], { duration: 160, easing: 'ease-out' }); return; } }
    let yy = y; for (let k = 0; k < 5 && L.some(o => Math.abs(o.x - x) < 8.5 * rem && Math.abs(o.yy - yy) < 3 * rem); k++) yy -= 3.3 * rem;
    const e = h('div.pp' + (tone ? '.' + tone : ''), text); e.style.left = x + 'px'; e.style.top = yy + 'px'; this.pops.append(e); L.push({ e, x, y0: y, yy, t, sign: m ? m[1] : '', n: m ? +m[2] : 0 });
    e.animate([{ transform: 'translate(-50%,-50%) scale(.3)', opacity: 0 }, { transform: 'translate(-50%,-120%) scale(1.15)', opacity: 1, offset: 0.2 }, { transform: 'translate(-50%,-160%) scale(1)', opacity: 1, offset: 0.7 }, { transform: 'translate(-50%,-230%) scale(.9)', opacity: 0 }], { duration: 900, easing: 'ease-out' }).finished.then(() => e.remove()).catch(() => e.remove()); if (this.pops.childElementCount > 40) this.pops.firstChild.remove();
  }
}
