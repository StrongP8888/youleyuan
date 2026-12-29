// 搶歌牌（かるた取り）：緋毛氈上排滿畫著圖案的歌牌。讀牌的貓頭鷹老爺爺敲一下拍子木，北邊的大看板翻出一張（圖案＋大大的假名），
// 大家衝過去站在那張牌上按 A 拍下去，最快的人把牌拿走。拍錯叫「お手つき」：手痛暈一下、−1。偶爾會喊場上沒有的牌（空札），這時候拍什麼都算錯。
// 節奏 g.ph：gap 看板蓋著 → call 翻開（g.calls 是這一次喊的一到三張）→ show 收場（空札在這裡揭曉）→ gap…
import { makeGame } from '../core/game.js';

// 四十二張牌：[假名, 日文, 中文]。每個假名只有一張，日文的第一個字就是那個假名。順序跟 core/karutakit.js 的圖案表無關（那邊用假名查）
const WORDS = [['あ', 'あめ', '糖果'], ['い', 'いちご', '草莓'], ['う', 'うし', '乳牛'], ['え', 'えび', '蝦子'], ['お', 'おにぎり', '飯糰'], ['か', 'かさ', '紙傘'], ['き', 'きつね', '狐狸'], ['く', 'くま', '熊'], ['け', 'けいと', '毛線球'], ['こ', 'こま', '陀螺'],
  ['さ', 'さかな', '魚'], ['し', 'しろ', '城堡'], ['す', 'すいか', '西瓜'], ['せ', 'せんす', '扇子'], ['そ', 'そろばん', '算盤'], ['た', 'たこ', '章魚'], ['ち', 'ちょうちょ', '蝴蝶'], ['つ', 'つき', '月亮'], ['て', 'てぶくろ', '手套'], ['と', 'とけい', '時鐘'],
  ['な', 'なす', '茄子'], ['に', 'にじ', '彩虹'], ['ね', 'ねぎ', '大蔥'], ['の', 'のこぎり', '鋸子'], ['は', 'はな', '花'], ['ひ', 'ひまわり', '向日葵'], ['ふ', 'ふじさん', '富士山'], ['へ', 'へび', '蛇'], ['ほ', 'ほし', '星星'], ['ま', 'まつ', '松樹'],
  ['み', 'みかん', '橘子'], ['む', 'むぎわらぼうし', '草帽'], ['め', 'めがね', '眼鏡'], ['も', 'もも', '桃子'], ['や', 'やかん', '水壺'], ['ゆ', 'ゆきだるま', '雪人'], ['よ', 'ヨット', '帆船'], ['ら', 'らっぱ', '喇叭'], ['り', 'りんご', '蘋果'], ['れ', 'レモン', '檸檬'], ['ろ', 'ろうそく', '蠟燭'], ['わ', 'わに', '鱷魚']];
const NW = WORDS.length, hyp = Math.hypot, PI = Math.PI;
const SIZE = n => (n <= 4 ? { hw: 8, hd: 5 } : n <= 6 ? { hw: 9, hd: 5.4 } : { hw: 10, hd: 5.8 }), COLS = n => (n <= 4 ? 5 : n <= 6 ? 6 : 7), ROWS = 4, DX = 2.75, DZ = n => (n <= 4 ? 2.32 : n <= 6 ? 2.42 : 2.5);
const CW = 1.6, CH = 1.96, REACH = 0.16; // 牌的寬、高；腳踩到牌邊外面一點點也算
const PAY = 5, QUICK = 1, NEAR = 0.7, LATE = n => (n >= 7 ? 2 : 1), FAST = 1.5, LIMIT = 6, KARA = 2.5, HINT = 2.7; // 拿到幾枚、手快多幾枚、被搶走之後幾秒內也拍到同一格算「可惜」、可惜給幾枚（人多 +2）、幾秒內算手快、幾秒沒人拿就收掉、空札幾秒揭曉、幾秒開始發光提示
const COUNT = (n, fin) => Math.min(3, (n >= 7 ? 3 : n >= 6 ? 2 : 1) + (fin ? 1 : 0)); // 一次喊幾張：7 人以上一直是三張，不然最後面的人整場碰不到牌
const STUN = 0.9, FALL = 0.62, RECOVER = 0.3; // 拍錯暈多久、新牌飄下來多久、拍一下之後多久才能再動

export default {
  id: 'karuta', name: '搶歌牌', tag: '看誰手最快', jp: 'かるた取り', scene: 'matsuri', kit: 'KT', a: 'none', secs: 62, time: 'afternoon', music: 'matsuri', noB: true, sayAt: 'left', clockAt: 'right', pops: false,
  how: '看板翻出哪一張，就衝過去站在那張牌上拍下去！',
  keys: ['拍', '拍腳下的那張牌'], stick: '跑到牌上', legend: [['card', `最快拍到 +${PAY}`], ['bolt', `手特別快 +${PAY + QUICK}`], ['slap', '拍錯：手痛 −1']],
  words: WORDS, size: SIZE, card: [CW, CH],
  slots: n => { const c = COLS(n), dz = DZ(n), L = []; for (let j = 0; j < ROWS; j++) for (let i = 0; i < c; i++) L.push([(i - (c - 1) / 2) * DX, (j - (ROWS - 1) / 2) * dz]); return L; },
  boards: n => (n >= 6 ? 3 : 2), // 看板最多同時幾塊
  arena: n => { const { hw, hd } = SIZE(n), L = []; for (let x = -hw; x <= hw; x += 1.5) L.push([x, -hd - 1.6, 1.7]); L.push([-hw - 1.75, -hd - 0.9, 0.7], [hw + 1.75, -hd - 0.9, 0.7]); return { shape: 'rect', hw, hd, floor: 'none', edge: 'fence', clear: L }; }, // clear：北邊是看板和讀牌的人
  cam: n => { const { hw, hd } = SIZE(n), k = Math.max(hw / 8, hd / 5); return { p: [0, 16.4 * k, 18.7 * k], l: [0, 0, -1.55 * k], f: 33, focus: 23.5 * k, range: 30 * k, dof: 0.35 }; },
  lineup: { shape: 'rect', hw: 8, hd: 4.8, floor: 'stone', edge: 'fence' },
  ev: {
    kland(e, H) { if (e.how === 'take') { H.play('slapcard', { p: e.fast ? 1.12 : 1 }); H.play('cardfly', { v: 0.7 }); H.shake(e.fast ? 0.2 : 0.13); if (e.n > PAY + QUICK) H.flash(0.12, [1, 0.88, 0.45]); } else if (e.how === 'ote') H.play('otetsuki'); else H.play('slapcard', { v: 0.35, p: 0.85 }); }, // 手真的拍到地上的那一刻（按下去 0.16 秒後）
    kcall(e, H) { H.play('hyoshigi'); H.all('tap'); }, kswing(e, H) { H.fx(e.p, 'tap'); },
    ktake(e, H) { H.fx(e.p, 'good', (e.fast ? '好快！+' : '拿到了 +') + e.n); },
    kote(e, H) { H.fx(e.p, 'hit', '拍錯了！'); }, klate(e, H) { H.fx(e.p, 'tap', '可惜！+' + e.n); },
    kkara(e, H) { H.play('hyoshigi', { p: 0.72, v: 0.7 }); H.all('tap'); }, kdeal(e, H) { if (e.i === 0) H.play('cards', { v: 0.5 }); },
  },
  awards: [{ k: 'take', t: '歌牌名人', w: v => `搶到 ${v} 張歌牌`, min: 5 }, { k: 'miss', t: '手滑王', w: v => `拍錯 ${v} 次`, min: 3 }],
  make(env) {
    const n = env.ps.length, mod = this, r = env.rng, { hw, hd } = SIZE(n), SL = this.slots(n), NS = SL.length, FULL = Math.min(NS, 12 + 2 * n); let g, sim, st;
    const pads = () => env.pads?.(), lag = i => env.lag?.(i) || 0, pick = L => L[Math.floor(r() * L.length)];
    const lying = c => c && c.t >= FALL, taken = kd => g.cards.some(c => c && c.kd === kd) || g.calls.some(c => c.kd === kd);
    // 發牌：空的格子裡隨機挑，圖案不跟場上重複；一張一張錯開飄下來
    const deal = k => { const E = []; SL.forEach((_, i) => { if (!g.cards[i]) E.push(i); }); for (let j = 0; j < k && E.length; j++) { const i = E.splice(Math.floor(r() * E.length), 1)[0], L = []; for (let q = 0; q < NW; q++) if (!taken(q) && !g.seen.includes(q)) L.push(q); if (!L.length) for (let q = 0; q < NW; q++) if (!taken(q)) L.push(q); g.cards[i] = { id: g.nid++, kd: pick(L), t: -0.05 * j, rot: (r() - 0.5) * 0.14 }; sim.ev('kdeal', { i: j, slot: i }); } };
    const under = p => { let b = -1, bd = 1e9; SL.forEach(([x, z], i) => { if (!lying(g.cards[i])) return; const dx = Math.abs(p.x - x), dz = Math.abs(p.z - z); if (dx > CW / 2 + REACH || dz > CH / 2 + REACH) return; const d = hyp(dx, dz); if (d < bd) { bd = d; b = i; } }); return b; }; // 腳下的那一格（−1＝沒踩到牌）
    const near = p => g.just.find(q => q.t < NEAR && !q.got.includes(p.i) && Math.abs(p.x - SL[q.slot][0]) < CW / 2 + 0.45 && Math.abs(p.z - SL[q.slot][1]) < CH / 2 + 0.45); // 剛剛才被別人搶走的那一格
    const late = p => { if (st.live) sim.give(p, LATE(n), 'near'); sim.ev('klate', { p: p.i, x: p.x, z: p.z, n: LATE(n) }); };
    const open = c => c.st === 'open';
    const count = () => COUNT(n, st.fin);
    const call = () => {
      const K = count(), on = []; g.cards.forEach((c, i) => { if (lying(c)) on.push(i); }); g.no++; g.calls = []; g.toKara--; const kara = g.toKara <= 0; if (kara) g.toKara = 5 + Math.floor(r() * 3);
      for (let j = 0; j < K; j++) { // 不要連續喊同一塊地方：離上一張近的少抽一點，大家才要跑起來
        if (kara && j === g.no % K) { const L = []; for (let q = 0; q < NW; q++) if (!taken(q)) L.push(q); g.calls.push({ kd: pick(L), slot: -1, st: 'open', by: -1, t: 0 }); continue; }
        if (!on.length) break; let b = -1, bs = -1; for (let q = 0; q < 3; q++) { const i = pick(on); let s = r() * 2; for (const c of g.calls) if (c.slot >= 0) s += Math.min(6, hyp(SL[i][0] - SL[c.slot][0], SL[i][1] - SL[c.slot][1])) * 0.4; if (g.lastSlot >= 0) s += Math.min(6, hyp(SL[i][0] - SL[g.lastSlot][0], SL[i][1] - SL[g.lastSlot][1])) * 0.35; if (s > bs) { bs = s; b = i; } }
        on.splice(on.indexOf(b), 1); g.calls.push({ kd: g.cards[b].kd, slot: b, st: 'open', by: -1, t: 0 }); }
      g.ph = 'call'; g.pt = 0; g.claims.length = 0; sim.ev('kcall', { no: g.no, kara: kara ? 1 : 0, n: g.calls.length }); pads();
    };
    const close = () => { g.ph = 'gap'; g.pt = 0; g.gap = (0.9 + r() * 0.6) * (st.fin ? 0.75 : 1); const left = g.cards.filter(Boolean).length; if (left <= FULL / 2 + (st.fin ? 2 : 0)) { deal(FULL - left); g.gap = Math.max(g.gap, 1.5); } sim.ev('kclose', {}); pads(); };
    const take = (p, c, tm) => {
      const i = c.slot, o = g.cards[i], fast = tm <= FAST, v = (PAY + (fast ? QUICK : 0)) * (st.fin ? 2 : 1); c.st = 'took'; c.by = p.i; c.t = 0; g.cards[i] = null; g.lastSlot = i; g.just.push({ slot: i, t: 0, got: [p.i] }); g.seen.push(c.kd); if (g.seen.length > 6) g.seen.shift();
      if (st.live) { g.take[p.i]++; if (fast) g.quick[p.i]++; sim.give(p, v, 'card'); g.pile[p.i].push(o.kd); } g.joy[p.i] = 1; sim.ev('ktake', { p: p.i, slot: i, kd: o.kd, rot: o.rot, x: SL[i][0], z: SL[i][1], n: v, fast: fast ? 1 : 0, at: g.sl[p.i] }); land(p, 'take', { n: v, fast: fast ? 1 : 0 }); pads();
    };
    const land = (p, how, o) => { g.land[p.i] = { how, p: p.i, ...o }; };
    const wrong = (p, i) => { const v = st.live ? Math.min(1, p.coins) : 0; p.coins -= v; if (st.live) g.miss[p.i]++; g.joy[p.i] = 0; Object.assign(p, { stun: STUN + 0.16, stunK: 'dizzy', stunT: -0.16, vx: 0, vz: 0, bufA: 0 }); sim.ev('kote', { p: p.i, slot: i, x: p.x, z: p.z, n: v }); land(p, 'ote'); pads(); };
    // 按下 A：馬上揮手。拍到喊的那一張先「登記」，等一小段時間（比手拍到地上還短）再看誰最快——扣掉各自的連線延遲，同一瞬間的抽籤決定
    const slap = p => {
      if (g.sl[p.i] < RECOVER) return g.sl[p.i] > RECOVER - 0.12 ? 'wait' : true; const i = under(p), nr = near(p); g.sl[p.i] = 0; p.act = 'slap'; p.actT = 0; p.actD = 0.4; p.lock = 0.3; g.on[p.i] = i; land(p, 'dry');
      if (i >= 0) { const dx = SL[i][0] - p.x, dz = SL[i][1] - p.z; if (hyp(dx, dz) > 0.35) p.yaw = Math.atan2(dx, dz); }
      if (nr) { nr.got.push(p.i); late(p); return true; } // 慢了一點點：安慰獎
      if (i < 0 || g.ph !== 'call') { sim.ev('kswing', { p: p.i, slot: i, x: p.x, z: p.z }); return true; } // 看板蓋著的時候拍牌：沒事
      const c = g.calls.find(q => q.slot === i && open(q)); if (!c) { wrong(p, i); return true; }
      g.claims.push({ p: p.i, c: g.calls.indexOf(c), e: g.pt - lag(p.i), u: r(), t: 0 }); return true;
    };
    const settle = dt => {
      if (!g.claims.length) return; for (const q of g.claims) q.t += dt; let W = 0.03; for (let i = 0; i < n; i++) W = Math.max(W, Math.min(0.14, lag(i)));
      for (let j = 0; j < g.calls.length; j++) { const L = g.claims.filter(q => q.c === j); if (!L.length || Math.max(...L.map(q => q.t)) < W) continue; L.sort((a, b) => a.e - b.e || a.u - b.u); const c = g.calls[j]; take(st.ps[L[0].p], c, Math.max(0, L[0].e)); const J = g.just[g.just.length - 1]; for (const q of L.slice(1)) { J.got.push(q.p); late(st.ps[q.p]); } g.claims = g.claims.filter(q => q.c !== j); }
    };
    // 三四隻擠在同一張牌上：沒在推搖桿的人自己往牌邊讓（還踩得到、拍得到），中間的圖案才露得出來
    const shove = (p, x, z, v) => { let dx = p.x - x, dz = p.z - z; const d = hyp(dx, dz); if (d < 0.05) { dx = Math.cos(p.i * 2.4); dz = Math.sin(p.i * 2.4); } else { dx /= d; dz /= d; } p.x += dx * v; p.z += dz * v; };
    const spread = dt => { const U2 = st.ps.map(under); st.ps.forEach((p, i) => { const s = U2[i]; if (s < 0 || p.stun > 0 || g.sl[i] < RECOVER || hyp(p.in.x, p.in.y) > 0.2 || U2.filter(q => q === s).length < 2) return; if (hyp(p.x - SL[s][0], p.z - SL[s][1]) < 0.8) shove(p, SL[s][0], SL[s][1], 2.2 * dt); }); };
    // 牌一被拿走，圍在那一格的人（拿到牌的、暈的、正在推搖桿的真人不算）很快往外散開
    const idle = p => hyp(p.in.x, p.in.y) < 0.2;
    const part = dt => { for (const q of g.just) if (q.t > 0.16 && q.t < 0.6) for (const p of st.ps) if (p.i !== q.got[0] && p.stun <= 0 && g.sl[p.i] > RECOVER && (p.bot || idle(p)) && hyp(p.x - SL[q.slot][0], p.z - SL[q.slot][1]) < 1.7) shove(p, SL[q.slot][0], SL[q.slot][1], 4.2 * dt); };
    // 看板蓋著的時候還站在牌上、又沒在推搖桿的真人：自己慢慢走到旁邊的走道（最多一步多），不要擋著牌。回傳要往左還是往右，0＝不用讓
    const aside = p => { if (p.bot || (g.ph !== 'gap' && g.ph !== 'show') || g.joy[p.i] > 0.4 || !idle(p)) return 0; for (let i = 0; i < NS; i++) { const dx = p.x - SL[i][0]; if (g.cards[i] && Math.abs(dx) < DX / 2 - 0.1 && Math.abs(p.z - SL[i][1]) < CH / 2 + 0.2) return dx < 0 ? -1 : 1; } return 0; };
    // 直的走道（牌跟牌中間）：等牌的電腦站這裡，身體剛好塞在兩張牌中間，一張都不擋
    const AISLE = []; for (let i = 0; i < COLS(n) - 1; i++) for (let j = 0; j < ROWS; j++) AISLE.push([(i + 1 - (COLS(n) - 1) / 2) * DX - DX / 2, (j - (ROWS - 1) / 2) * DZ(n)]);
    const cycle = dt => {
      if (g.over) return; g.pt += dt; for (const c of g.cards) if (c) c.t += dt; for (let i = 0; i < n; i++) { g.sl[i] += dt; if (g.land[i] && g.sl[i] >= 0.155) { sim.ev('kland', g.land[i]); g.land[i] = null; } g.joy[i] = Math.max(0, g.joy[i] - dt); st.ps[i].inv = 0; }
      for (const c of g.calls) c.t += dt; for (const q of g.just) q.t += dt; g.just = g.just.filter(q => q.t < 1); part(dt);
      if (g.ph === 'gap') { if (g.pt >= g.gap && g.cards.every(c => !c || lying(c))) call(); return; }
      if (g.ph === 'show') { if (g.pt >= g.gap) close(); return; }
      spread(dt); settle(dt); const real = g.calls.filter(c => c.slot >= 0), left = real.some(open), kara = g.calls.find(c => c.slot < 0 && open(c));
      if (g.pt >= LIMIT && !g.claims.length) for (const c of real) if (open(c)) { const o = g.cards[c.slot]; c.st = 'gone'; g.cards[c.slot] = null; sim.ev('kgone', { slot: c.slot, kd: o.kd, rot: o.rot, x: SL[c.slot][0], z: SL[c.slot][1] }); } // 沒人拿：收掉
      if (!g.calls.some(q => q.slot >= 0 && open(q))) { if (kara && g.pt < KARA) return; g.ph = 'show'; g.pt = 0; g.gap = 0.55; if (kara) { kara.st = 'kara'; g.gap = 1.15; sim.ev('kkara', {}); } pads(); }
    };
    const reset = () => { Object.assign(g, { ph: 'gap', pt: 0, gap: 1.5, no: 0, calls: [], claims: [], just: [], toKara: 4 + Math.floor(r() * 3), lastSlot: -1, seen: [], over: false }); g.cards.fill(null); g.sl.fill(9); g.joy.fill(0); deal(FULL); };
    const game = makeGame(env, mod, { shape: 'rect', hw, hd, edge: 'wall', a: 'none', items: false, boxes: 0 }, {
      init(s) {
        sim = s; st = s.st; const z = () => st.ps.map(() => 0); g = { cards: SL.map(() => null), nid: 1, sl: z(), joy: z(), on: z(), land: st.ps.map(() => null), take: z(), quick: z(), miss: z(), pile: st.ps.map(() => []), hint: HINT, limit: LIMIT }; reset(); for (const c of g.cards) if (c) c.t = 9; /* 開場說明的時候牌已經鋪好；正式開始才從天上飄下來 */
        const base = Math.floor(r() * n); st.ps.forEach((p, i) => { const a = ((i + base + 0.5) / n) * PI * 2; p.x = p.sx = Math.cos(a) * hw * 0.55; p.z = p.sz = Math.sin(a) * hd * 0.55; p.yaw = 0; }); return g; // 圍一圈，誰站哪裡抽籤
      },
      start() { reset(); for (const a of [g.take, g.quick, g.miss]) a.fill(0); g.pile.forEach(a => { a.length = 0; }); for (const p of st.ps) { p.stun = 0; p.stunK = null; } },
      warm(dt) { cycle(dt); }, // 開場說明的時候就照樣喊，可以先試拍（不算分）
      update(dt) { cycle(dt); }, end() { g.over = true; g.ph = 'end'; g.calls = []; },
      on: {
        act(p) { return g.ph === 'end' ? true : slap(p); },
        move(p, dt, ctl) { if (!ctl) return false; if (g.sl[p.i] > RECOVER) { const s = aside(p); if (!s) return false; const f = 1 - Math.exp(-9 * dt); p.vx += (s * 1.9 - p.vx) * f; p.vz -= p.vz * f; return true; } const f = Math.exp(-16 * dt); p.vx *= f; p.vz *= f; return true; }, // 拍的時候釘在原地
      },
      bot(p, dt, pre) { think(p, dt, pre); },
      hud() {
        const extra = g.take.map(v => (v ? `${v} 張` : '')), C = g.calls; if (g.ph === 'show' && C.some(c => c.st === 'kara')) return { say: '空札！場上沒有', tone: 'warn', extra };
        if (g.ph === 'call') { const L = C.filter(open); return { say: L.length > 1 ? `找這${L.length > 2 ? '三' : '兩'}張！` : L.length ? `找「${WORDS[L[0].kd][2]}」` : '', tone: 'gold', extra }; } if (st.fin && st.secs - st.t > 12) return { say: '每張牌 ×2！', tone: 'gold', extra }; if (st.t < 3) return { say: '注意看板…', extra }; return { say: '', extra };
      },
      pad(p) {
        const o = { a: '拍', ai: 'slap' }, L = g.calls.filter(open); if (p.stun > 0) return { ...o, big: '痛', tone: 'danger', note: '拍錯了，手好痛！' };
        if (g.ph === 'call' && L.length) return { a: '拍', ai: 'slap', /* 喊牌時按鍵上保留「拍」的圖示，假名寫在圖示下面：只有假名的話不懂日文的人不知道那是什麼（第五輪第二次審查） */ big: L.map(c => WORDS[c.kd][0]).join(' '), tone: 'gold', note: '搶' + L.map(c => `「${WORDS[c.kd][2]}」`).join('') + '！' };
        if (g.joy[p.i] > 0) return { ...o, tone: 'gold', pic: 'card', note: `搶到了！一共 ${g.take[p.i]} 張` }; if (g.ph === 'show' && g.calls.some(c => c.st === 'kara')) return { ...o, tone: 'warn', note: '是空札！場上沒有這張' };
        return { ...o, note: st.fin ? '每張牌 ×2！看好看板' : '看好看板，馬上要翻了' };
      },
      score() { return { take: g.take.slice(), miss: g.miss.slice(), quick: g.quick.slice() }; },
    });
    Object.assign(game, { slots: SL, under });

    // ───────── 電腦：看板一翻先「找牌」（每個人快慢不同，記得位置的馬上知道），找到才跑；偶爾看錯、偶爾被空札騙 ─────────
    // 有真人在玩的時候電腦找牌慢一點，真人落後越多就越慢（最多慢到兩倍出頭）：新手也搶得到幾張
    const human = env.ps.map(q => !q.bot), easy = () => { if (!human.includes(true) || !human.includes(false)) return 1; let h = 0, c = 0, m = 0; g.take.forEach((v, i) => { if (human[i]) h = Math.max(h, v); else { c += v; m++; } }); return 1.25 + Math.max(0, Math.min(0.95, (c / m + 1 - h) * 0.35)); };
    function think(p, dt) {
      const I = p.in, b = (p.bot ||= { skill: 0.15 + r() * 0.7, no: -1, hx: p.x, hz: p.z, ht: 0, know: [], go: null, press: 0, fool: 99 }); I.x = I.y = 0; b.press -= dt; b.ht -= dt; if (p.stun > 0 || g.ph === 'end') { b.go = null; return; }
      const run = (x, z, near = 0.1, k = 1) => { let dx = x - p.x, dz = z - p.z; const d = hyp(dx, dz); if (d < near) return d; dx /= d; dz /= d; for (const q of st.ps) { if (q === p) continue; const ex = p.x - q.x, ez = p.z - q.z, e = hyp(ex, ez), R = k < 1 ? 1.5 : 1.1; if (e < R && e > 0.01 && d > (k < 1 ? 0.5 : 1.3)) { dx += (ex / e) * (R - e) * 0.9; dz += (ez / e) * (R - e) * 0.9; } } const m = hyp(dx, dz) || 1, v = Math.min(1, d / 0.45) * k; I.x = (dx / m) * v; I.y = (dz / m) * v; return d; };
      // 等牌、找牌：挑一格附近沒人要去的走道站著
      const rest = (hold, k) => { if (b.ht <= 0) { b.ht = hold * (0.8 + r() * 0.8); let bs = 1e9; for (const [x, z] of AISLE) { let s = hyp(x - p.x, z - p.z) * 0.8 + hyp(x / hw, z / hd) * 2 + r() * 1.6; for (const q of st.ps) if (q !== p) s += Math.max(0, 2.6 - hyp((q.bot ? q.bot.hx : q.x) - x, (q.bot ? q.bot.hz : q.z) - z)) * 2.4; if (s < bs) { bs = s; b.hx = x; b.hz = z; } } } run(b.hx, b.hz, 0.12, k); };
      if (g.ph === 'call') {
        if (b.no !== g.no) { b.no = g.no; b.go = null; const E = easy(); b.know = g.calls.map(() => { const mem = r() < 0.14 + b.skill * 0.16; return E * (mem ? 0.4 + r() * 0.35 : 0.7 + (1 - b.skill) * 0.95 + r() ** 1.3 * 1.75); }); b.fool = r() < 0.06 + (1 - b.skill) * 0.22 ? 1.2 + r() * 1.3 : 99; b.slip = r() < 0.06 + (1 - b.skill) * 0.14; b.late = 0.05 + r() * 0.12 + (1 - b.skill) * 0.14; }
        if (b.go && !b.go.w && b.press <= 0 && near(p) && r() < 0.12) { I.pa = 1; b.press = 0.5; } /* 差一點點：順手也拍下去 */ const alive = b.go && (b.go.w || g.calls.some(c => open(c) && c.slot === b.go.s)); if (!alive) { if (b.go) b.ht = 0; b.go = null; }
        if (!b.go || !b.go.w) { let bs = 1e9, best = -1; g.calls.forEach((c, j) => { if (!open(c) || c.slot < 0 || (g.pt < b.know[j] && g.pt < HINT + 0.9)) return; let s = hyp(SL[c.slot][0] - p.x, SL[c.slot][1] - p.z); for (const q of st.ps) if (q !== p && hyp(SL[c.slot][0] - q.x, SL[c.slot][1] - q.z) < s - 1) s += 1.2; if (b.go && b.go.s === c.slot) s -= 1.5; if (s < bs) { bs = s; best = c.slot; } });
          if (best >= 0 && b.slip) { b.slip = false; const L = SL.map((_, i) => i).filter(i => lying(g.cards[i]) && i !== best && hyp(SL[i][0] - SL[best][0], SL[i][1] - SL[best][1]) < 3.8); if (L.length) { b.go = { s: pick(L), w: true }; } else b.go = { s: best }; } else if (best >= 0) { if (!b.go || b.go.s !== best) { const ex = p.x - SL[best][0], ez = p.z - SL[best][1], e = hyp(ex, ez) || 1, k = Math.min(e, 0.62 + r() * 0.12); b.go = { s: best, ox: (ex / e) * k, oz: (ez / e) * k }; } } // slip：看成旁邊那張。從哪邊來就停在牌的哪一邊，不要全部擠到正中間
          else if (!b.go && g.pt > b.fool && g.calls.some(c => c.slot < 0 && open(c))) { const L = SL.map((_, i) => i).filter(i => lying(g.cards[i]) && hyp(SL[i][0] - p.x, SL[i][1] - p.z) < 4); b.fool = 99; if (L.length) b.go = { s: pick(L), w: true }; } } // 找不到就亂拍：被空札騙了
        if (b.go) { const [x, z] = SL[b.go.s]; if (b.go.w && !lying(g.cards[b.go.s])) { b.go = null; return; } run(x + (b.go.ox || 0), z + (b.go.oz || 0)); if (under(p) === b.go.s) { b.dw = (b.dw || 0) + dt; if (b.dw > b.late && b.press <= 0) { I.pa = 1; b.press = 0.4; b.dw = 0; if (b.go.w) b.go = null; } } else b.dw = 0; return; }
        rest(1.6, 0.6); return; // 還在找：在走道上邊走邊看
      }
      if (b.go) { b.go = null; b.ht = 0; } if (g.joy[p.i] > 0.45) return; /* 剛拿到牌：先站著高興一下 */ rest(3, 0.85); // 等下一張
    }
    return game;
  },
  // 選單上的樣子：滿場的牌、看板自己翻、貓頭鷹敲拍子木，被喊到的那張跳起來
  preview(V) {
    const KT = V.KT; if (!KT?.Cards) return null; const sc = stageSet(V, 4), SL = this.slots(4), cards = new KT.Cards(40), spr = new KT.Spr(8), P = [sc, cards, spr]; V.root.add(cards.g, spr.g); let t0 = 0, k = 7, calls = [{ kd: 7, st: 'open' }];
    return {
      update(dt, t) { t0 += dt; if (t0 > 3.2) { t0 = 0; k = (k + 7) % SL.length; calls = [{ kd: (k * 2 + 1) % NW, st: 'open' }]; sc.owl.hit(); } const show = t0 < 2.4; cards.begin(); SL.forEach(([x, z], i) => { const u = i === k && t0 > 0.9 && t0 < 2.4 ? t0 - 0.9 : 0, h = u ? Math.abs(Math.sin(u * 6)) * 0.7 * Math.exp(-u * 0.8) : 0; cards.add((i * 2 + 1) % NW, x, 0.036 + h, z, h * 0.3, Math.sin(i * 7.3) * 0.07, 0, 1, 1, u ? { hint: 1 } : null); }); cards.end(); spr.begin(); sc.update(dt, t, { list: calls, show, count: 1, spr }); spr.end(); },
      dispose() { for (const o of P) o.dispose(); },
    };
  },
  // 畫面：場上的牌（飄下來、跳一下、飛走）、看板、貓頭鷹、撲下去拍的毛孩、南邊坐墊上越攤越多的牌
  view(V, game) {
    const KT = V.KT; if (!KT?.Cards) return null; const { T: T3, U } = V, S0 = game.st, n = S0.ps.length, PS = (SIZE(n).hw * 2 - 0.4) / n, PW = Math.min(4.2, PS - 0.3), /* 毛氈南邊每個人一塊長坐墊：間隔、寬度 */ SL = game.slots, { hw, hd } = SIZE(n), sc = stageSet(V, n), cards = new KT.Cards(300), marks = new KT.Marks(40), spr = new KT.Spr(90), pads = new KT.Pads(n, PW), parts = [sc, cards, marks, spr, pads], Y0 = 0.036, SM = 0.46, A3 = new T3.Vector3(); for (const o of [cards, marks, spr, pads]) V.root.add(o.g); cards.gold(0);
    const vis = SL.map((_, i) => ({ id: 0, y: 0, v: 0, tw: 0, red: 0, hint: 0, ph: i * 2.1, dn: false })), fly = [], waves = [], pain = [], late = [], ext = S0.ps.map(() => ({ blink: 0 })), me = S0.ps.map((p, i) => { pads.color(i, V.colorOf(i)); return { x: (i - (n - 1) / 2) * PS, z: hd + (n > 6 ? 0.36 : 0.1), /* 人少的時候鏡頭近，再往南會被計分卡蓋住 */ k: 0, pile: [], sq: 0, up: 0 }; }); let gold = 0, look = 0, kan = 9;
    const hop = (x, z, pw) => SL.forEach(([a, b], i) => { const d = hyp(a - x, b - z); if (d < 4.4 && d > 0.3) { vis[i].v += pw * Math.exp(-d * 0.55); vis[i].tw += (i % 2 ? 1 : -1) * pw * 0.3 * Math.exp(-d * 0.6); } }); // 拍下去：旁邊的牌跟著跳起來
    // 拿到的牌在坐墊上從左到右攤開，後拿的壓在上面；N 張的時候第 j 張放哪裡。少的時候靠左排，排滿了才擠
    const LX = PW - 0.88, seat = (m, j, N) => [m.x - LX / 2 + j * Math.min(0.42, LX / Math.max(1, N - 1)), 0.22 + j * 0.02];
    return {
      update(st, dt, ph, evs) {
        const g = st.g, t = V.time(), h = Math.min(dt, 0.04); if (!g) return; kan += dt;
        for (const e of evs || []) {
          if (e.k === 'kcall') { sc.owl.hit(); kan = 0; } else if (e.k === 'kkara') sc.owl.hit();
          else if (e.k === 'ktake') fly.push({ p: e.p, kd: e.kd, slot: e.slot, rot: e.rot, x: e.x, z: e.z, n: e.n, fast: e.fast, t: Math.min(0.12, e.at || 0) - 0.16, hit: false, pay: st.live });
          else if (e.k === 'kgone') fly.push({ p: -1, kd: e.kd, slot: e.slot, rot: e.rot, x: e.x, z: e.z, t: 0, hit: true });
          else if (e.k === 'kote') pain.push({ p: e.p, slot: e.slot, n: e.n, t: -0.16 }); else if (e.k === 'klate') late.push({ p: e.p, t: -0.15, n: e.n }); else if (e.k === 'kswing') late.push({ p: e.p, t: -0.15, dry: true, slot: e.slot });
        }
        gold = U.damp(gold, st.fin && ph === 'play' ? 1 : 0, 3, dt); cards.gold(gold); cards.begin(); marks.begin(); spr.begin();
        // 場上的牌
        const hinted = g.ph === 'call' && g.pt > g.hint ? U.sat((g.pt - g.hint) / (g.limit - g.hint)) : 0;
        SL.forEach(([x, z], i) => {
          const c = g.cards[i], q = vis[i]; if (!c) { q.id = 0; return; } if (q.id !== c.id) Object.assign(q, { id: c.id, y: 0, v: 0, tw: 0, red: 0, hint: 0, dn: c.t > FALL + 0.2 }); if (c.t < 0) return; const want = hinted > 0 && g.calls.some(k => k.slot === i && k.st === 'open') ? 0.3 + 0.7 * hinted : 0; q.hint = U.damp(q.hint, want, 8, dt); q.red = Math.max(0, q.red - dt * 1.8);
          if (c.t < FALL) { const u = c.t / FALL, w = 1 - u, s = Math.sin(u * 7 + q.ph); cards.add(c.kd, x + s * 0.55 * w, Y0 + 6.5 * w * w + 0.4 * w, z + Math.cos(u * 6 + q.ph) * 0.35 * w, s * 0.5 * w, c.rot + w * 2.2 * (i % 2 ? 1 : -1), Math.cos(u * 7 + q.ph) * 0.6 * w, 1, 1, null); return; } if (!q.dn) { q.dn = true; q.v = 0.9; V.fx.dust(x, 0.05, z + 0.8, 2, { v: 1, s: 0.08, up: 0.2 }); }
          q.v -= 24 * h; q.y += q.v * h; if (q.y < 0) { q.y = 0; q.v = q.v < -1.4 ? -q.v * 0.32 : 0; } q.tw = U.damp(q.tw, 0, 7, dt); const sh = q.red > 0 ? Math.sin(t * 60) * 0.05 * q.red : 0, beat = q.hint > 0 ? Math.max(0, Math.sin(t * 11)) * 0.05 * q.hint : 0; cards.add(c.kd, x + sh, Y0 + q.y + beat, z, q.y > 0.01 ? q.tw * 0.25 : 0, c.rot, q.y > 0.01 ? q.tw * 0.3 : 0, 1, 1, { hint: q.hint, red: q.red }); if (q.hint > 0.01) marks.add(1, x, z, c.rot, '#ffc61a', q.hint);
        });
        // 毛孩：站在牌上墊高一點、撲下去拍、拍到的歡呼、拍錯的甩手
        st.ps.forEach((p, i) => {
          const a = V.actor(i), m = me[i], X = ext[i]; if (!a) return; const s = g.sl[i], sl = game.under(p), on = sl >= 0; m.up = U.damp(m.up, on ? KT.TOP : 0, 18, dt); for (const k in X) delete X[k]; X.blink = 0; X.y = p.y + m.up; X.ring = true;
          if (s < 0.44 && g.on[i] >= 0) { const [tx, tz] = SL[g.on[i]], k = s < 0.16 ? U.smooth(0, 0.14, s) : 1 - U.smooth(0.28, 0.44, s), cs = Math.cos(p.yaw), sn = Math.sin(p.yaw), ox = -0.15 * cs + 0.6 * sn, oz = 0.15 * sn + 0.6 * cs; X.x = U.lerp(p.x, tx - ox, k * 0.85); X.z = U.lerp(p.z, tz - oz, k * 0.85); X.y += s < 0.16 ? Math.sin((s / 0.16) * PI) * 0.42 : 0; X.speed = 0; } // 手剛好拍在牌的正中間
          if (p.stun > 0 && p.stunT < 0) { X.stun = null; X.speed = 0; } else if (g.joy[i] > 0 && s > 0.4 && p.spd < 0.25) X.mood = 'cheer'; else if (ph === 'play' && g.ph === 'call' && p.spd < 0.05 && s > 0.5) X.look = { x: 0, z: -hd - 1 }; a.ext = X; a.ring.g.position.y = m.up;
          if (on && ph !== 'outro') { let mine = true; for (const q of st.ps) if (q !== p && game.under(q) === sl && hyp(q.x - SL[sl][0], q.z - SL[sl][1]) < hyp(p.x - SL[sl][0], p.z - SL[sl][1])) mine = false; if (mine) marks.add(0, SL[sl][0], SL[sl][1], g.cards[sl].rot, V.colorOf(i), 1); }
          // 拿到的牌：不跟著人走，攤在毛氈南邊自己顏色的坐墊上（順序跟下面的計分卡一樣），場上的牌才不會被擋住
          m.k = U.damp(m.k, ph === 'play' || m.pile.length ? 1 : 0, 8, dt); m.sq = Math.max(0, m.sq - dt * 4.5); pads.set(i, m.x, m.z, 0, m.k); const N = m.pile.length;
          m.pile.forEach((kd, j) => { const [x, y] = seat(m, j, N); cards.add(kd, x, y + (j === N - 1 ? Math.sin(m.sq * PI) * 0.16 : 0), m.z, 0, Math.sin(j * 5.1 + i) * 0.07, 0, SM, 0.6, null); });
        });
        if (st.t < 0.05 && ph === 'play') { for (const m of me) m.pile.length = 0; fly.length = 0; }
        // 飛走的牌：手拍到 → 彈起來翻一圈（正面朝鏡頭）→ 飛到南邊那個人的坐墊上
        for (let i = fly.length - 1; i >= 0; i--) {
          const f = fly[i]; f.t += dt; if (f.t < 0) { cards.add(f.kd, f.x, Y0, f.z, 0, f.rot, 0); continue; }
          if (!f.hit) { f.hit = true; const c = V.colorOf(f.p), big = f.n > PAY + QUICK; waves.push({ x: f.x, z: f.z, r: f.rot, c, t: 0 }); hop(f.x, f.z, f.fast ? 5.4 : 4.2); V.fx.pop(f.x, 0.4, f.z, '#ffd23f', f.fast ? 26 : 16, { v: f.fast ? 4.4 : 3.4 }); V.fx.dust(f.x, 0.08, f.z, 9, { v: 2.8, s: 0.16, up: 0.3 }); if (f.pay) V.pop(f.x + (f.x > hw - 3 ? -1.5 : 1.5), 1.2, f.z, (f.fast ? 'はやい！+' : '+') + f.n, f.fast || big ? 'big' : ''); }
          if (f.p < 0) { const u = f.t / 0.7; if (u >= 1) { fly.splice(i, 1); continue; } cards.add(f.kd, f.x * (1 - u * 0.4), Y0 + 7 * u * u + u, U.lerp(f.z, -hd - 2, u * u), u * 2, f.rot + u * 5, 0, 1 - 0.6 * u, 1, { gray: 0.5 }); continue; } // 沒人拿：飄回讀牌的人那邊
          const m = me[f.p], [ex, ey] = seat(m, m.pile.length, m.pile.length + 1), A = 0.34, B = 0.5, o = { mark: V.colorOf(f.p), mk: 1 }; if (f.t < A) { const u = f.t / A, e = U.easeOut(u); cards.add(f.kd, f.x, Y0 + 2.5 * e, f.z - 0.3 * e, 0.62 * e + (1 - e) * PI * 2, f.rot * (1 - e), 0, 1 + 0.12 * Math.sin(u * PI), 1, o); }
          else if (f.t < A + B) { const u = (f.t - A) / B, w = u * u * (3 - 2 * u); cards.add(f.kd, U.lerp(f.x, ex, w), U.lerp(Y0 + 2.5, ey, u * u), U.lerp(f.z - 0.3, m.z, w), 0.62 * (1 - w), w * PI * 2, 0, U.lerp(1, SM, w), 1, o); }
          else { if (f.pay) { m.pile.push(f.kd); m.sq = 1; V.fx.pop(ex, ey + 0.15, m.z, V.colorOf(f.p), 8, { v: 2 }); } fly.splice(i, 1); }
        }
        for (let i = waves.length - 1; i >= 0; i--) { const w = waves[i]; w.t += dt; const u = w.t / 0.42; if (u >= 1) { waves.splice(i, 1); continue; } marks.add(2, w.x, w.z, w.r, w.c, 1 - u); }
        // お手つき：牌動也不動、手上冒紅星、頭上轉星星
        for (let i = pain.length - 1; i >= 0; i--) { const q = pain[i], p = st.ps[q.p], a = V.actor(q.p), was = q.t; q.t += dt; if (q.t < 0) continue; if (was < 0) { if (vis[q.slot]) vis[q.slot].red = 1; V.fx.dust(SL[q.slot][0], 0.1, SL[q.slot][1], 4, { v: 1.4, s: 0.1 }); V.pop(p.x, 2.15, p.z, q.n ? 'お手つき！−1' : 'お手つき！', 'bad'); } if (q.t > STUN || !a) { pain.splice(i, 1); continue; }
          a.pet.anchor('handR', A3); const k = Math.min(1, q.t * 12) * U.sat((STUN - q.t) * 6); spr.add(KT.SP.pain, A3.x, A3.y + 0.05, A3.z, (0.3 + 0.08 * Math.abs(Math.sin(q.t * 14))) * k, q.t * 3); a.pet.anchor('crown', A3); for (let j = 0; j < 3; j++) { const b = q.t * 6 + (j * PI * 2) / 3; spr.add(KT.SP.star, A3.x + Math.cos(b) * 0.5, A3.y + 0.12 + Math.sin(b) * 0.13, A3.z + Math.sin(b) * 0.3, 0.17 * k, b); } spr.add(KT.SP.sweat, A3.x + 0.55 + q.t * 0.3, A3.y - 0.1 + Math.sin(U.sat(q.t * 1.6) * PI) * 0.4, A3.z, 0.13 * k, -0.6); }
        for (let i = late.length - 1; i >= 0; i--) { const q = late[i], p = st.ps[q.p]; q.t += dt; if (q.t < 0) continue; V.fx.dust(p.x + Math.sin(p.yaw) * 0.5, 0.06, p.z + Math.cos(p.yaw) * 0.5, 4, { v: 1.5, s: 0.1, up: 0.2 }); if (q.slot >= 0) { vis[q.slot].v += 1.6; } if (!q.dry && st.live) V.pop(p.x, 1.95, p.z, '+' + q.n, ''); late.splice(i, 1); }
        // 看板、貓頭鷹、「カン！」
        const L = g.calls.map(c => ((c.color = c.by >= 0 ? V.colorOf(c.by) : ''), c)), want = g.calls.find(c => c.slot >= 0 && c.st === 'open'); look = g.ph === 'call' ? U.clamp((want ? 0 : 0) + Math.sin(t * 1.7) * 0.5, -1, 1) : 0.5; sc.update(dt, t, { list: L, show: g.ph === 'call' || g.ph === 'show', count: L.length && g.ph !== 'gap' ? L.length : COUNT(n, st.fin), spr, look, ready: g.ph === 'gap' && g.gap - g.pt < 0.5 ? 1 : 0 });
        if (kan < 0.62) { sc.owl.sticks(A3); const u = kan / 0.62; spr.add(KT.SP.kan, A3.x + 0.5, A3.y + 0.75 + u * 0.2, A3.z, 0.95 * U.back(Math.min(1, u * 6)) * U.sat((1 - u) * 5), -0.06); }
        cards.end(); marks.end(); spr.end();
      },
      dispose() { for (const o of parts) o.dispose(); S0.ps.forEach((_, i) => { const a = V.actor(i); if (a) { a.ext = null; a.lift = 0; } }); },
    };
  },
};
// 場地＋看板＋貓頭鷹（選單預覽和比賽共用）。6 人以上看板最多三塊，整排往左挪、貓頭鷹坐最左邊
function stageSet(V, n) {
  const KT = V.KT, { hw, hd } = SIZE(n), big = n >= 6, K = big ? 1.32 : 1.42, x0 = big ? -KT.BGAP * K + 1 : -0.9, st = new KT.Stagey({ hw, hd, x0: big ? 0 : 0.9, bw: big ? 23 : 15.5 }), bd = new KT.Board({ n: big ? 3 : 2, x0, z: -hd - 2.1, k: K }), owl = new KT.Owl(); owl.g.position.set(x0 - 3.52 * K, 0, -hd - 1.6); owl.g.rotation.y = 0.22; owl.g.scale.setScalar(1.3); V.root.add(st.g, bd.g, owl.g);
  return { owl, bd, update(dt, t, o) { bd.update(dt, t, o); owl.update(dt, t, o); }, dispose() { st.dispose(); bd.dispose(); owl.dispose(); } };
}
