// 盆舞大會（盆踊り）：大家圍著櫓台跳盆舞。每 8 拍一段——前 4 拍太鼓手示範四個動作（燈籠板一拍亮一格），後 4 拍換大家照順序、跟著拍子做。
// 動作四種：搖桿左、右、上、A 拍手；後面的段落偶爾有「休止」（那一拍不動才對）。最後兩段是黃金時間：金幣 ×2，示範完燈籠板會蓋起來，要用記的。
// 時鐘：全部（燈籠、太鼓手、跳動的球、判定、電腦）都看同一個 g.tb（玩家現在聽到音樂的第幾秒），不要直接用 st.t。
// 方向：一律是「畫面上的」左右。箭頭往左＝搖桿往左＝太鼓手和毛孩的手往畫面左邊擺（view 依毛孩面對哪裡換成牠自己的左手或右手）。
import { makeGame } from '../core/game.js';
import { ICON_NAMES } from '../core/icons.js';

const BPM = 116, SPB = 60 / BPM, SEG = 15, GOLD = 13, TAU = Math.PI * 2, PI = Math.PI, hyp = Math.hypot; // SPB：一拍幾秒；SEG：一共幾段；GOLD：第幾段開始是黃金時間（從 0 算）
const L = 1, R = 2, UP = 3, CLAP = 4, REST = 5, PIC = ['', 'arrowl', 'arrowr', 'arrowu', 'clap', 'rest'], QM = ICON_NAMES.includes('question') ? 'question' : ''; /* QM：蓋牌時手機中間的問號圖示（圖示檔有了就自動出現） */
const WIN = 0.19, PERF = 0.085; // 判定的寬限：前後幾秒內都算；PERF 以內是「ぴったり！」
const RAD = n => (n <= 4 ? 6.2 : n <= 6 ? 6.8 : 7.4), ringR = r => r - 1.45;
// 站位：以正南（鏡頭這邊）為 0 度，排成左右對稱的弧形，正北（櫓台後面）空出來——每個人從頭到尾都看得到自己。從畫面左邊到右邊的順序跟下面的計分卡一樣。
const HALF = [0, 0, 45, 85, 105, 110, 115, 118, 120], SWAY = 10, slotA = (n, i) => (n < 2 ? 0 : -HALF[n] + (i * 2 * HALF[n]) / (n - 1)); // HALF：弧形往左右各張開幾度；SWAY：示範時整排往旁邊走幾度，下一段再走回來
// 成績點的位置。四個人以下：腳前面的地上（兩側的往外挪）。五個人以上會擠到隔壁的名牌：前排放在自己腳前正下方，兩側的貼在自己身體外側（下面緊接著就是隔壁的名牌，只有旁邊是空的）。sideOf：-1 放左邊、1 放右邊、0 放腳下，照固定的站位決定
export const sideOf = (n, i) => { const a = slotA(n, i); return n < 5 || Math.abs(a) < 75 ? 0 : Math.sign(a); };
export const footAt = (n, i, p, out) => { const s = sideOf(n, i); return n < 5 ? out.set(p.x + (p.x / ringR(RAD(n))) * 1.5, 0.12, p.z + 0.8) : s ? out.set(p.x + s * (n < 7 ? 1.98 : 2), n < 8 ? 1.25 : 1.35, p.z) : out.set(p.x * 1.06, 0.12, Math.min(p.z + 1.0, RAD(n) * 0.87)); /* 最前面的不要再往下，會碰到下面計分卡的小標 */ };
const EASY = [[L, R, L, CLAP], [CLAP, CLAP, L, R], [R, L, R, CLAP], [L, L, R, CLAP], [CLAP, L, CLAP, R], [L, R, CLAP, CLAP], [R, R, L, L]];

export default {
  id: 'bon', name: '盆舞大會', tag: '跟著太鼓跳', jp: '盆踊り', scene: 'matsuri', kit: 'BN', a: 'none', secs: 63, time: ['night', { si: 2.55 }], music: 'ondo', noB: true, sync: true, fin: false, sayAt: 'left', clockAt: 'right',
  how: '看太鼓手示範四個動作，輪到你就跟著拍子照做！',
  keys: ['拍手', '跟著拍子拍一下'], stick: '左、右、上', legend: [['arrowl', '搖桿往左'], ['arrowr', '搖桿往右'], ['arrowu', '搖桿往上'], ['clap', '按 A 拍手']],
  rad: RAD, bpm: BPM,
  arena: n => ({ shape: 'round', r: RAD(n), floor: 'none', edge: 'fence' }),
  cam: n => { const k = RAD(n) / 6.2; return { p: [0, 12.9 * k, 19.6 * k], l: [0, 0.95 * k, -0.45 * k], f: 34.5, focus: 23 * k, range: 26 * k, dof: 0.45 }; },
  lineup: { shape: 'rect', hw: 8, hd: 4.8, floor: 'stone', edge: 'fence' },
  ev: {
    bsnd(e, H) { /* 示範的鼓聲：排好時間的，提早 songLag 秒叫，聽到的時候剛好在拍子上 */ if (e.a === CLAP) H.play('clapp'); else if (e.a === REST) H.play('ka', { v: 0.7 }); else H.play('don', { p: e.a === L ? 0.9 : e.a === R ? 1.05 : 1.25 }); },
    bturn(e, H) { H.all('tap'); },
    bjudge(e, H) { // 自己打出來的鼓聲和拍手聲：玩家的大聲、電腦的小聲
      if (e.ok) { if (e.a !== REST) H.play(e.a === CLAP ? 'clapp' : 'don', { p: e.a === L ? 0.9 : e.a === R ? 1.05 : e.a === UP ? 1.25 : 1, v: e.bot ? 0.3 : 1 }); if (!e.bot) { H.play('bonok', { p: e.ok === 2 ? 1.25 : 1, v: 0.7 }); H.fx(e.p, 'good', e.a === REST ? '忍住了！' : e.ok === 2 ? 'ぴったり！' : 'いいね！'); } }
      else if (!e.bot) { H.play('bonmiss'); H.fx(e.p, 'hit', 'あれ？'); }
    },
    ball4(e, H) { if (!e.bot || e.first) H.play('bonall', { v: e.bot ? 0.45 : 1 }); if (!e.bot) H.fx(e.p, 'good', e.perf ? '全部ぴったり！' : '四拍全對！'); },
    beveryone(e, H) { H.play('bonall', { p: 1.12 }); H.flash(0.3, [1, 0.8, 0.45]); H.shake(0.2); },
  },
  awards: [{ k: 'all', t: '舞林高手', w: v => `四拍全對 ${v} 段`, min: 6 }, { k: 'combo', t: '節奏大師', w: v => `連續 ${v} 段全對`, min: 4, max: true }],
  make(env) {
    const n = env.ps.length, rnd = env.rng, r = RAD(n), RR = ringR(r); let sim, st, g; const pads = () => env.pads?.(), lag = i => env.lag?.(i) || 0, isBot = i => !!env.ps[i].bot;
    const mk = s => { // 第 s 段的四個動作：前三段只有拍手和左右；之後加上「往上」；第九段起偶爾有休止
      let a; if (s < 3) { do a = EASY[Math.floor(rnd() * EASY.length)]; while (a === g.lastE); g.lastE = a; return a.slice(); }
      do { a = [0, 0, 0, 0].map(() => 1 + Math.floor(rnd() * 4)); if (rnd() < 0.55) a[3] = CLAP; } while (new Set(a).size < (s < 6 ? 2 : 3) || !a.includes(UP) || (a[0] === a[1] && a[1] === a[2]) || (a[1] === a[2] && a[2] === a[3])); if (s >= 8 && (s % 2 === 0 || rnd() < 0.3)) a[1 + Math.floor(rnd() * 2)] = REST; return a;
    };
    // 盆舞的步子：示範的四拍整排往旁邊走四小步，下一段再走回來（中 → 右 → 中 → 左 → 中…）；換大家跳的時候停住
    const POS = [0, 1, 0, -1], place = () => { const b = g.tb / SPB, k = Math.max(0, b), s = Math.min(SEG, Math.floor(k / 8)), q = Math.min(4, k - s * 8), f = Math.floor(q), u = q - f, w = f >= 4 || s >= SEG ? 1 : (f + (u < 0.62 ? 0.5 - 0.5 * Math.cos((u / 0.62) * PI) : 1)) / 4, run = st.live || g.over, c0 = POS[s % 4], c1 = POS[(s + 1) % 4], sw = !run ? 0 : (s >= SEG ? c0 : c0 + (c1 - c0) * w) * SWAY; g.walk = st.live && s < SEG && q < 4 && u < 0.62 ? 1 : 0;
      st.ps.forEach((p, i) => { const a0 = slotA(n, i), a = ((a0 + sw) * PI) / 180, x = Math.sin(a) * RR, z = Math.cos(a) * RR; p.x = x; p.z = z; p.vx = p.vz = 0; const c = Math.max(-0.62, Math.min(0.62, x / RR)); p.yaw = Math.abs(a0) < 90 ? PI + c : -c; }); }; // 前面的背對鏡頭、後面的面對鏡頭（照固定的站位決定，走動時不會突然轉身），都稍微轉向櫓台：手往左右擺才看得清楚
    const judge = (i, k, ok) => { const s = g.seg, a = s.seq[k]; g.mark[i][k] = ok ? (ok === 2 ? 3 : 2) : 1; sim.ev('bjudge', { p: i, i: k, a, ok, bot: isBot(i), x: st.ps[i].x, z: st.ps[i].z }); };
    const input = (p, a) => { // 一次輸入：先讓毛孩動起來，再看有沒有對到拍子
      const i = p.i; g.act[i] = a; g.actT[i] = 0; g.actN[i]++; if (!st.live || g.over) return; const s = g.seg; if (!s) return; const lg = lag(i); let best = -1, be = 9; // 有延遲的玩家：扣掉延遲或不扣，哪個比較準就算哪個
      for (const t of [g.tb - lg, g.tb]) { const k = Math.round(t / SPB) - s.b0 - 4, e = Math.abs(t - (s.b0 + 4 + k) * SPB); if (k >= 0 && k < 4 && e <= WIN && e < be && g.mark[i][k] === 0) { be = e; best = k; } }
      if (best < 0) return; const want = s.seq[best]; judge(i, best, want === a ? (be <= PERF ? 2 : 1) : 0);
    };
    const settle = () => { // 一段結束：結算
      const s = g.seg, hit = []; if (!s || s.paid) return; s.paid = true; let first = 1;
      st.ps.forEach((p, i) => { const m = g.mark[i], ok = m.filter(v => v > 1).length, perf = m.every(v => v === 3), all = ok === 4; hit.push(all); g.run[i] = all ? g.run[i] + 1 : 0; if (all) { g.all[i]++; g.combo[i] = Math.max(g.combo[i], g.run[i]); } let v = [0, 0, 1, 2, 3][ok]; if (all) v += Math.min(2, g.run[i] - 1) + (perf ? 1 : 0); if (s.gold) v *= 2; if (v) sim.give(p, v, 'bon'); if (all) { sim.ev('ball4', { p: i, bot: isBot(i), first, perf: perf ? 1 : 0, x: p.x, z: p.z }); first = 0; } });
      if (n > 1 && hit.every(Boolean)) { g.every++; for (const p of st.ps) sim.give(p, s.gold ? 2 : 1, 'every'); sim.ev('beveryone', {}); }
    };
    const seqOf = s => (g.seqs[s] ||= mk(s)); // 每一段的動作（示範的鼓聲要提早叫，所以可能比拍子早一點點就先決定）
    const beat = b => { // 每一拍剛到的時候
      const k = ((b % 8) + 8) % 8, s = Math.floor(b / 8); if (s >= SEG) return;
      if (k === 0) { settle(); const gold = s >= GOLD; g.seg = { s, b0: s * 8, seq: seqOf(s), gold, paid: false }; for (const m of g.mark) m.fill(0); for (const t of st.ps) if (t.bot) t.bot.plan = null; if (gold && !st.fin) { st.fin = true; sim.ev('gold', {}); } }
      if (k < 4) { g.shown = k + 1; sim.ev('bdemo', { i: k, a: g.seg.seq[k] }); } else sim.ev('bbeat', { i: k - 4 }); pads();
    };
    const step = () => {
      const m = env.songT?.(), raw = m == null ? null : m - st.t; if (raw != null) g.off = g.off == null || Math.abs(raw - g.off) > 0.12 ? raw : g.off + (raw - g.off) * 0.08; const tb = st.t + (g.off || 0); g.tb = g.tb > tb && g.tb - tb < 0.1 ? g.tb : tb; // 音訊時鐘一格一格跳，稍微磨平；不倒退
      const sb = Math.floor((g.tb + (env.songLag?.() || 0)) / SPB); while (g.ns <= sb) { const q = g.ns++; if (q >= 0 && q % 8 < 4 && q < SEG * 8) sim.ev('bsnd', { a: seqOf(Math.floor(q / 8))[q % 8] }); }
      const b = Math.floor(g.tb / SPB); while (g.nb <= b) { if (g.nb >= 0) beat(g.nb); g.nb++; }
      const s = g.seg, bb = g.tb / SPB, h = Math.floor(bb + 0.5); if (s) { for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) if (g.mark[i][k] === 0 && g.tb > (s.b0 + 4 + k) * SPB + WIN + lag(i) * 1.02) judge(i, k, s.seq[k] === REST ? 2 : 0); /* 過了寬限還沒動：休止是對的，其他算漏掉 */ if (g.mark.every(m => m.every(v => v > 0))) settle(); } // 大家都做完就馬上結算，不用等下一段
      if (h !== g.half) { g.half = h; if (s && h === s.b0 + 4) sim.ev('bturn', {}); pads(); }
    };
    const game = makeGame(env, this, { shape: 'round', r, edge: 'wall', a: 'none', items: false, boxes: 0, ghost: true }, {
      init(s) { sim = s; st = s.st; g = { tb: 0, off: null, nb: 0, ns: 0, seqs: [], half: -9, seg: null, shown: 0, walk: 0, over: false, every: 0, act: Array(n).fill(0), actT: Array(n).fill(9), actN: Array(n).fill(0), arm: Array(n).fill(true), mark: Array.from({ length: n }, () => [0, 0, 0, 0]), run: Array(n).fill(0), all: Array(n).fill(0), combo: Array(n).fill(0) }; place(); return g; },
      start() { Object.assign(g, { tb: 0, off: null, nb: 0, ns: 0, seqs: [], half: -9, seg: null, shown: 0, over: false, every: 0 }); for (const k of ['run', 'all', 'combo']) g[k].fill(0); for (const m of g.mark) m.fill(0); place(); },
      warm(dt) { for (let i = 0; i < n; i++) g.actT[i] += dt; if (!g.over) g.tb = st.t; place(); }, // 開場說明的時候可以先試動作
      update(dt) { if (!st.live) return; for (let i = 0; i < n; i++) g.actT[i] += dt; step(); place(); },
      end() { settle(); g.over = true; },
      on: {
        move(p, dt, ctl, ix, iz) { // 搖桿：推出去算一次，要回到中間才能再算下一次
          p.vx = p.vz = 0; const m = hyp(ix, iz), i = p.i; if (m < 0.35) g.arm[i] = true; else if (m > 0.6 && g.arm[i]) { const a = Math.abs(ix) >= Math.abs(iz) ? (ix < 0 ? L : R) : iz < 0 ? UP : 0; if (a) { g.arm[i] = false; input(p, a); } } return true;
        },
        act(p) { input(p, CLAP); return true; },
      },
      bot(p, dt) { // 電腦：每一拍照自己的節奏感決定對不對、早晚多少
        const I = p.in, b = (p.bot ||= { skill: 0.3 + rnd() * 0.7, plan: null, up: 0, idle: rnd() * 2 }); b.up -= dt; if (b.up <= 0) I.x = I.y = 0; const hit = a => { if (a === CLAP) I.pa = 1; else { I.x = a === L ? -1 : a === R ? 1 : 0; I.y = a === UP ? -1 : 0; b.up = 0.16; } };
        if (!st.live) { b.idle -= dt; if (b.idle <= 0 && !g.over) { b.idle = 0.9 + rnd() * 2.2; hit(1 + Math.floor(rnd() * 4)); } return; }
        const s = g.seg; if (!s) return; if (b.sn !== s.s) { b.sn = s.s; const good = Math.min(0.98, (0.47 + b.skill * 0.44) - (s.gold ? 0.05 : 0) - (s.s > 7 ? 0.03 : 0) + (rnd() - 0.5) * 0.12), sd = 0.115 - b.skill * 0.075; b.plan = s.seq.map((a, k) => { const ok = rnd() < good, off = (rnd() + rnd() + rnd() - 1.5) * sd * 1.6 + 0.01, w = a === REST ? (ok ? 0 : 1 + Math.floor(rnd() * 4)) : ok ? a : rnd() < 0.3 ? 0 : 1 + ((a + Math.floor(rnd() * 3)) % 4); return { t: (s.b0 + 4 + k) * SPB + off, a: w }; }).filter(q => q.a); }
        while (b.plan?.length && g.tb >= b.plan[0].t) hit(b.plan.shift().a);
      },
      hud() {
        const s = g.seg, extra = g.run.map((v, i) => (v > 1 ? `連續 ${v} 段` : `全對 ${g.all[i]} 段`)); if (!s || g.over) return { extra }; const d = g.tb / SPB - s.b0 < 3.5; if (d) return { say: s.gold ? '兩倍！要記住' : '看好！', pic: 'lantern', tone: s.gold ? 'gold' : '', extra }; const k = Math.max(0, Math.min(3, Math.round(g.tb / SPB - s.b0) - 4)); return { say: '換你！', pic: s.gold ? QM || 'lantern' : PIC[s.seq[k]], tone: 'gold', extra }; /* 圖示是「現在這一拍」要做的動作 */
      },
      pad(p) {
        const s = g.seg, base = { a: '拍手', ai: 'clap' }; if (!s || g.over) return base; const b = g.tb / SPB - s.b0, k = Math.round(b) - 4; if (b < 3.5) return { ...base, pic: PIC[s.seq[Math.max(0, Math.min(3, Math.floor(b)))]], note: `看好順序 ${Math.min(4, Math.floor(b) + 1)}／4` };
        return k < 4 ? { ...base, pic: s.gold ? QM : PIC[s.seq[k]], tone: 'gold', note: s.gold ? `第 ${k + 1} 拍：？照記住的做` : `第 ${k + 1} 拍！` } : { ...base, note: '準備看下一段' };
      },
      score() { return { all: g.all.slice(), combo: g.combo.slice() }; },
    });
    return game;
  },
  // 選單上的樣子：櫓台、燈籠板和太鼓手自己輪流示範
  preview(V) {
    const BN = V.BN; if (!BN?.Scene) return null; const sc = new BN.Scene({ r: RAD(4), stage: V.stage }); V.root.add(sc.g); let b = 0, last = -1, seq = EASY[0], s = 0;
    return { update(dt, t) { b += dt / SPB; const f = Math.floor(b), k = f % 8; if (f !== last) { last = f; if (k === 0) seq = [[L, R, UP, CLAP], [CLAP, UP, L, R], [R, L, UP, CLAP]][s++ % 3]; if (k < 4) sc.demo(seq[k], k); } sc.update(dt, t, { b, sb: b % 8, seq, shown: k < 4 ? k + 1 : 4, live: true, gold: false }); }, dispose() { V.root.remove(sc.g); sc.dispose(); } };
  },
  // 畫面：櫓台、燈籠板、太鼓手；毛孩的舞步
  view(V, game) {
    const BN = V.BN; if (!BN?.Scene) return null; const st0 = game.st, U = V.U, sc = new BN.Scene({ r: st0.r, stage: V.stage, fx: V.fx }); V.root.add(sc.g); const ext = st0.ps.map(() => ({ act: null, actT: 0, y: 0, lean: 0, speed: 0, stun: null, stunT: 0, ring: undefined })), hurt = st0.ps.map(() => 9), pose = st0.ps.map(() => null), seen = st0.ps.map(() => 0);
    const n = st0.ps.length, foot = (i, out) => footAt(n, i, st0.ps[i], out), box = n > 4 ? { tint: V.colorOf, tail: i => sideOf(n, i), k: n < 7 ? 1 : 0.9 } : null; // box：五個人以上，成績點外面加玩家色的小框
    return {
      update(st, dt, ph, evs) {
        const g = st.g, t = V.time(), live = st.live && !g.over, b = live ? g.tb / SPB : t / SPB, s = g.seg, f = b - Math.floor(b), odd = Math.floor(b) & 1 ? 1 : -1;
        for (const e of evs || []) {
          if (e.k === 'bdemo') sc.demo(e.a, e.i);
          else if (e.k === 'bjudge') { if (!e.ok) hurt[e.p] = 0; else { V.fx.ring(e.x, e.z, e.ok === 2 ? '#ffd23f' : '#7be08a', e.ok === 2 ? 1.35 : 1.0, 0.06, 0.4); if (e.ok === 2) V.fx.pop(e.x, 1.5, e.z, '#ffd23f', 7, { v: 2.4, s: 0.06, hdr: 2.4 }); } }
          else if (e.k === 'ball4') sc.firework(e.x, e.z, V.colorOf(e.p), e.z < 0 ? 3.0 : 3.4, e.perf ? 1.3 : 1); else if (e.k === 'beveryone') for (let i = 0; i < 6; i++) { const a = -1.2 + i * 0.48; sc.firework(Math.sin(a) * (st.r + 1), -Math.cos(a) * (st.r + 1), i % 2 ? '#ffc61a' : '#ff9bd0', 5, 1.6); }
        }
        st.ps.forEach((p, i) => {
          const a = V.actor(i), x = ext[i]; if (!a) return; if (seen[i] !== g.actN[i]) { seen[i] = g.actN[i]; const own = Math.cos(p.yaw) < 0, q = g.act[i]; pose[i] = q === L ? (own ? 'bonL' : 'bonR') : q === R ? (own ? 'bonR' : 'bonL') : q === UP ? 'bonUp' : 'clap'; } /* 畫面上的左右換成毛孩自己的左右手（背對鏡頭的左右相同、面對鏡頭的相反） */
          hurt[i] += dt; const acting = g.actT[i] < 0.46 && pose[i], bad = hurt[i] < 0.36; x.act = acting && !bad ? pose[i] : null; x.actT = g.actT[i]; x.stun = bad ? 'dizzy' : null; x.stunT = hurt[i]; x.speed = live && g.walk && !acting ? 0.42 : 0; x.y = live || g.over ? Math.sin(PI * Math.min(1, f / 0.55)) * (g.over ? 0.3 : 0.085) : 0; x.lean = acting || bad ? 0 : odd * 0.16 * Math.sin(PI * f); a.ext = x;
        });
        sc.update(dt, t, { b, sb: s ? b - s.b0 : -1, seq: live ? s?.seq : null, shown: g.shown, gold: !!s?.gold && live, live, over: g.over, marks: g.mark, foot, box });
      },
      dispose() { V.root.remove(sc.g); sc.dispose(); st0.ps.forEach((_, i) => { const a = V.actor(i); if (a) { a.ext = null; a.lift = 0; } }); },
    };
  },
};
