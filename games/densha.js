// 趕電車（のりおくれるな！）：車站的島式月台，北側是 1 番線、南側是 2 番線。電車一班一班進站，但是位子比人少——看清楚哪一側、哪幾個門會開，門關之前擠上去。
// 上車 +4，這班車第一個上車再 +2。門關的時候才衝進去會被夾到、彈回月台坐在地上。看板寫「通過」的那一班不停車：站在黃線外面的人會被風吹倒。最後 15 秒是金色電車，兩側同時來。
// 每一側各有一個自己的流程 g.T[0]（北）、g.T[1]（南）：idle → announce 廣播 → arrive 進站 → open 開門 → close 關門 → depart 開走 → idle；通過列車是 announce → pass → idle。
// 上車的人放在 g.ride[i]：in（在車上）→ gone（車開走了）→ back（從月台中間的樓梯走回來）。這段時間模擬裡把他抬到 y = 3，別人撞不到也吃不到金幣，畫面另外擺。
import { makeGame } from '../core/game.js';

const hyp = Math.hypot, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), CIR = '①②③④⑤⑥';
const SIZE = n => (n <= 4 ? { hw: 9.5, hd: 2.7 } : n <= 6 ? { hw: 10.5, hd: 3 } : { hw: 11.5, hd: 3.3 });
export const ND = 6, TIME = { announce: 2.2, arrive: 1.3, open: 3.3, close: 0.6, depart: 1.2, warn: 2.4, pass: 1.7 }, STAIR = { x: 1.3, z: 0.55 }; // 每側六個門；各階段幾秒（open 要比發車旋律的 3.2 秒長一點：旋律響完才關門）；月台中間樓梯口的半寬、半深
const gapOf = hw => (hw - 0.5) / 3, doorX = (i, hw) => (i - (ND - 1) / 2) * gapOf(hw); // 門跟門的距離；第 i 個門的 x
const seatsOf = n => Math.max(1, n <= 3 ? n - 1 : n <= 6 ? n - 2 : n - 3), LINE = 1.15; // LINE：黃線離月台邊緣多遠（通過列車的危險範圍）
const PAY = 4, FIRST = 2, WIND = 2, DW = 0.62, DZ = 0.85, AWAY = 0.8, WALK = 0.6; // DW、DZ：門區的半寬、深度；AWAY：車開走後幾秒從樓梯回來；WALK：走上樓梯幾秒

export default {
  id: 'densha', name: '趕電車', tag: '門關之前擠上車', jp: 'のりおくれるな！', scene: 'matsuri', kit: 'DS', a: 'dash', secs: 65, music: 'matsuri', noB: true, sayAt: 'left', clockAt: 'right',
  time: ['late', { az: -36, el: 46, sun: '#fff0d6', si: 3.0, env: 0.6 }], // 主光改從鏡頭左前方打：北側的電車和毛孩的臉才亮
  how: '位子比人少！看好哪一側、哪個門會開，門關之前擠上車',
  keys: ['衝', '把別人撞開'], stick: '跑', legend: [['train', `上車 +${PAY}，第一個再 +${FIRST}`], ['door', '關門時硬衝會被夾'], ['yellowline', '通過列車：退到黃線後面']],
  size: SIZE, doorX, gapOf, stair: STAIR, times: TIME,
  arena: n => { const { hw, hd } = SIZE(n), far = hd + 5.2, clear = []; for (const s of [-1, 1]) for (let z = -far; z < far + 1; z += 1.2) clear.push([s * (hw + 1.8), z, 1.7]); return { shape: 'rect', hw, hd: far, floor: 'none', edge: 'fence', clear }; }, // 觀眾只站在北邊鐵軌的後面，兩側是電車要走的地方
  cam: n => { const { hw, hd } = SIZE(n), k = hw / 9.5; return { p: [0, 17.6 * k, 18.6 * k], l: [0, 0, -0.75 * k], f: 32.5, focus: 25.5 * k, range: 34 * k, dof: 0.35 }; },
  lineup: { shape: 'rect', hw: 8, hd: 4.8, floor: 'stone', edge: 'fence' },
  hits: { dash: ['被撞開', 'bump'], wind: ['被風吹倒了', 'whoosh2', true], door: ['被門夾到了', 'doorclose', true] },
  ev: {
    tann(e, H) { if (e.kind === 'pass') { H.play('doorchime', { p: 1.25 }); H.all('tap'); } else { H.play('arrive', { p: e.kind === 'gold' ? 1.12 : 1 }); H.all('tap'); } },
    topen(e, H) { H.play('depart', { v: 0.8 }); H.all('tap'); },
    tclose(e, H) { H.play('doorchime', { v: 0.55 }); H.play('doorclose'); },
    tstop(e, H) { H.shake(0.08); },
    tpass(e, H) { H.play('trainpass'); H.shake(0.35); },
    tride(e, H) { H.play('coin', { p: 1.2, v: 0.5 }); H.play('board', { p: e.first ? 1.15 : 1 }); H.fx(e.p, 'good', (e.first ? '一番乗り！+' : '上車了！+') + e.n); },
  },
  awards: [{ k: 'ride', t: '通勤達人', w: v => `趕上 ${v} 班電車`, min: 5 }, { k: 'first', t: '一番乗り', w: v => `第一個上車 ${v} 次`, min: 3 }, { k: 'pinch', t: '夾心餅乾', w: v => `被車門夾到 ${v} 次`, min: 2 }],
  make(env) {
    const n = env.ps.length, mod = this, r = env.rng, { hw, hd } = SIZE(n), X = i => doorX(i, hw), seats = seatsOf(n), CAP = n >= 7 ? 2 : 1; let g, sim, st;
    const pads = () => env.pads?.(), sgn = s => (s ? 1 : -1), svc = () => ({ ph: 'idle', pt: 0, pT: 0, kind: 'norm', doors: [], first: -1, no: 0 }), go = (T, ph, d) => { T.ph = ph; T.pt = 0; T.pT = d; pads(); };
    const free = p => !g.ride[p.i], fullDoor = d => d.n >= d.cap;
    // 開一班車：挑幾個門、每個門幾個位子（盡量分散，不要連號）
    const begin = (s, kind, quick = 1) => {
      const T = g.T[s]; T.kind = kind; T.first = -1; T.no = ++g.no; T.doors = [];
      if (kind !== 'pass') { let left = kind === 'gold' ? Math.max(1, Math.ceil(seats / 2)) : seats; const m = Math.min(ND, Math.ceil(left / CAP)); let pick = null, bs = -1; for (let t = 0; t < 8; t++) { const L = Array.from({ length: ND }, (_, i) => i).sort(() => r() - 0.5).slice(0, m).sort((a, b) => a - b); let q = 9; for (let i = 1; i < m; i++) q = Math.min(q, L[i] - L[i - 1]); q += r() * 0.9; if (q > bs) { bs = q; pick = L; } } for (const i of pick) { const c = Math.min(CAP, left); left -= c; T.doors.push({ i, x: X(i), cap: c, n: 0, pin: 0 }); } }
      else for (let i = 0; i < 2; i++) sim.coin((r() * 2 - 1) * (hw - 1.5), sgn(s) * (hd - 0.6), { y: 5 + r(), vy: -1, life: 7 }); // 通過列車那一側的黃線外面掉兩枚金幣：貪心的人會站出去
      go(T, 'announce', kind === 'pass' ? TIME.warn : TIME.announce * quick); sim.ev('tann', { s, kind, no: T.no });
    };
    const board = (p, T, s, d) => { // 上車
      const first = T.first < 0, slot = d.n++, gold = T.kind === 'gold', v = (PAY + (first ? FIRST : 0)) * (gold ? 2 : 1); if (first) T.first = p.i; g.ride[p.i] = { ph: 'in', t: 0, s, d: d.i, slot, x0: p.x, z0: p.z, no: T.no, yaw: p.yaw };
      Object.assign(p, { vx: 0, vz: 0, vy: 0, y: 3, air: false, dash: 0, bufA: 0, stun: 0, stunK: null, act: null, x: d.x, z: sgn(s) * (hd - 0.5) }); if (st.live) { g.rides[p.i]++; if (first) g.first[p.i]++; p.coins += v; p.got += v; /* 不用 sim.give()：字由 view 自己跳一行（一番乗り和「+N」寫在一起），不要跳兩次 */ } sim.ev('tride', { p: p.i, s, d: d.i, x: d.x, z: sgn(s) * hd, n: v, first: first ? 1 : 0, gold: gold ? 1 : 0 }); pads();
    };
    const atDoor = (p, s, d, w = DW) => Math.abs(p.x - d.x) < w && sgn(s) * p.z > hd - DZ;
    const passX = T => -hw - 16 + (T.pt / T.pT) * (hw * 2 + 50); // 通過列車的車頭現在在哪
    function rail(dt) {
      for (let s = 0; s < 2; s++) {
        const T = g.T[s]; if (T.ph === 'idle') continue; T.pt += dt; for (const d of T.doors) d.pin = Math.max(0, d.pin - dt);
        if (T.ph === 'open') for (const d of T.doors) { if (fullDoor(d)) continue; const L = []; for (const p of st.ps) if (free(p) && p.stun <= 0 && p.y < 0.6 && atDoor(p, s, d)) L.push([Math.abs(p.x - d.x) + r() * 0.12, p]); L.sort((a, b) => a[0] - b[0]); for (const [, p] of L) if (!fullDoor(d)) board(p, T, s, d); } /* 好幾個人同時站在門口：最靠近門中間的先上（差不多近就抽籤），不照座位順序 */
        else if (T.ph === 'close') { const o = Math.floor(r() * n); for (let j = 0; j < n; j++) { const p = st.ps[(j + o) % n]; if (!free(p) || p.stun > 0 || p.inv > 0) continue; const d = T.doors.find(q => !fullDoor(q) && q.pin <= 0 && atDoor(p, s, q)); if (!d) continue; d.pin = 0.5; if (!T.re) { T.re = 1; T.pT += 0.35; } /* 夾到人：門彈開一下再關 */ if (st.live) g.pinch[p.i]++; sim.hit(p, null, 'door', { drop: 0, kind: 'slip', stun: 0.7, dx: (r() - 0.5) * 0.6, dz: -sgn(s), kb: 5.5 }); sim.ev('tpinch', { p: p.i, s, d: d.i, x: d.x, z: sgn(s) * hd }); } }
        else if (T.ph === 'pass') { const x = passX(T); for (const p of st.ps) { if (!free(p) || g.blown[p.i] === T.no || p.x > x || sgn(s) * p.z < hd - LINE) continue; g.blown[p.i] = T.no; if (sim.hit(p, null, 'wind', { drop: WIND, dx: 0.5, dz: -sgn(s), kb: 6.5, up: 4, stun: 0.8 })) sim.ev('twind', { p: p.i, x: p.x, z: p.z }); } }
        if (T.pt < T.pT) continue;
        if (T.ph === 'announce') { if (T.kind === 'pass') { go(T, 'pass', TIME.pass); sim.ev('tpass', { s }); } else go(T, 'arrive', TIME.arrive); }
        else if (T.ph === 'arrive') { T.re = 0; go(T, 'open', TIME.open); sim.ev('tstop', { s }); sim.ev('topen', { s, kind: T.kind }); }
        else if (T.ph === 'open') { go(T, 'close', TIME.close); sim.ev('tclose', { s }); }
        else if (T.ph === 'close') { go(T, 'depart', TIME.depart); sim.ev('tdep', { s }); for (const q of g.ride) if (q && q.no === T.no) { q.ph = 'gone'; q.t = 0; } }
        else go(T, 'idle', 0);
      }
      // 坐車的人：車開走之後從樓梯走回來（同時好幾個人就左右兩邊輪流、一個一個上來）
      for (const p of st.ps) { const q = g.ride[p.i]; if (!q) continue; q.t += dt; if (q.ph === 'gone' && q.t > TIME.depart + AWAY) { q.ph = 'back'; q.t = -0.28 * Math.floor(g.ex % 4 / 2); q.e = g.ex++ % 2 ? 1 : -1; } else if (q.ph === 'back' && q.t >= WALK) { g.ride[p.i] = null; Object.assign(p, { x: q.e * (STAIR.x + 0.55), z: (r() - 0.5) * 0.3, y: 0, vx: q.e * 3, vz: 0, yaw: q.e * Math.PI / 2, inv: 0 }); pads(); } }
      if (g.T.some(T => T.ph !== 'idle')) return; if (g.over) return; g.wait -= dt; if (g.wait > 0) return;
      const left = st.live ? st.secs - st.t : 99, FULL = 8.6, PASS = 4.6;
      if (st.fin) { if (left > 5.4) { begin(0, 'gold', g.golds ? 0.55 : 0.9); begin(1, 'gold', g.golds ? 0.55 : 0.9); g.golds++; g.wait = 0.4; } return; }
      const can = left - 15; if (can > FULL + PASS || (can > FULL && g.passes > 0) || !st.live) { if (st.live && g.cnt > 0 && g.passes < 1 && r() < 0.35 && can > FULL + PASS + 2) return pass(); g.cnt++; let s = r() < 0.5 ? 0 : 1; if (s === g.lastS && g.same > 0) s = 1 - s; g.same = s === g.lastS ? g.same + 1 : 0; g.lastS = s; begin(s, 'norm'); g.wait = 0.7 + r() * 0.6; } else if (can > PASS) pass(); // 停靠的車排不下了：補一班通過列車，剛好接到最後 15 秒
    }
    const pass = () => { g.passes++; const s = r() < 0.5 ? 0 : 1; begin(s, 'pass'); g.wait = 0.4; };
    const avoid = o => { const ex = STAIR.x + 0.32 - Math.abs(o.x), ez = STAIR.z + 0.36 - Math.abs(o.z); if (ex <= 0 || ez <= 0) return; if (ex < ez) { o.x += Math.sign(o.x || 1) * ex; if (o.vx * o.x < 0) o.vx = 0; } else { o.z += Math.sign(o.z || 1) * ez; if (o.vz * o.z < 0) o.vz = 0; } }; // 樓梯口有欄杆：繞過去
    const coins = dt => { // 平常的金幣：常常掉在離會開的門最遠的地方
      g.ct -= dt; if (g.ct > 0 || st.coins.length >= 2 + n / 2) return; g.ct = 0.5 + r() * 0.7; const D = []; g.T.forEach((T, s) => { for (const d of T.doors) if (T.ph !== 'idle' && T.ph !== 'depart') D.push([d.x, sgn(s) * hd]); });
      let b = null, bs = -1; for (let i = 0; i < 6; i++) { const x = (r() * 2 - 1) * (hw - 0.8), z = (r() * 2 - 1) * (hd - 0.7); if (Math.abs(x) < STAIR.x + 0.6 && Math.abs(z) < STAIR.z + 0.6) continue; let q = 6; for (const d of D) q = Math.min(q, hyp(d[0] - x, d[1] - z)); q += r() * 3; if (q > bs) { bs = q; b = [x, z]; } } if (b) sim.coin(b[0], b[1], { y: 6 + r() * 2, vy: -1, life: 11 });
    };
    const reset = () => { Object.assign(g, { T: [svc(), svc()], no: 0, cnt: 0, wait: 0.5, passes: 0, golds: 0, lastS: -1, same: 0, ct: 0.3, over: false, ex: 0 }); g.ride.fill(null); g.blown.fill(0); };
    const place = () => { const ord = st.ps.map((_, i) => i).sort(() => r() - 0.5); st.ps.forEach((p, k) => { const i = ord[k], /* 站的位置抽籤：照座位排的話，第一個加入的人永遠離中間最近 */ a = Math.floor(i / 2), sx = i % 2 ? 1 : -1; Object.assign(p, { x: sx * (3 + a * ((hw - 4) / Math.max(1, Math.ceil(n / 2) - 1 || 1))), z: ((i * 7) % 3 - 1) * 0.7, y: 0, vx: 0, vz: 0, vy: 0, air: false, stun: 0, stunK: null, inv: 0, dash: 0 }); p.sx = p.x; p.sz = p.z; }); };
    const game = makeGame(env, mod, { shape: 'rect', hw, hd, edge: 'wall', a: 'dash', items: false, boxes: 0, hitDrop: 1, kb: 7, hitUp: 4, stun: 0.7, dashV: 11.5, dashT: 0.18, dashCd: 1.1 }, {
      init(s) { sim = s; st = s.st; g = { ride: st.ps.map(() => null), blown: st.ps.map(() => 0), rides: st.ps.map(() => 0), first: st.ps.map(() => 0), pinch: st.ps.map(() => 0), hw, hd, seats }; reset(); place(); return g; },
      start() { reset(); place(); for (const k of ['rides', 'first', 'pinch']) g[k].fill(0); pads(); },
      warm(dt) { rail(dt); for (const p of st.ps) if (free(p)) avoid(p); }, // 開場說明的時候電車照樣來，可以先試坐（不加錢）
      update(dt) { rail(dt); for (const p of st.ps) if (free(p)) avoid(p); for (const c of st.coins) if (c.y < 0.3) avoid(c); coins(dt); },
      end() { g.over = true; },
      on: {
        can: free, move(p) { if (free(p)) return false; p.vx = p.vz = 0; return true; },
        botTick(p, b) { // 樓梯口擋在路上：從旁邊繞；門要開了就不要亂衝
          const I = p.in; if (Math.abs(p.x) < STAIR.x + 0.7 && Math.abs(p.z) < STAIR.z + 0.75 && Math.abs(I.y) > 0.3 && b.tz * p.z < 0) { I.x = (b.tx || p.x) > 0 ? 1 : -1; I.y *= 0.2; } else if (Math.abs(p.z) < STAIR.z + 0.5 && Math.abs(p.x) < STAIR.x + 0.9 && b.tx * p.x < 0) { I.y = b.tz > 0 ? 1 : -1; I.x *= 0.2; }
          if (b.door) { let foe = null; for (const q of st.ps) if (q !== p && free(q) && q.inv <= 0 && atDoor(q, b.door.s, b.door.d, 0.9)) { const ex = q.x - p.x, ez = q.z - p.z, e = hyp(ex, ez); if (e < 1.7 && e > 0.5) foe = [ex / e, ez / e]; } b.aT = Math.max(b.aT, 0.3); if (foe && p.dashCd <= 0 && b.hot !== b.door.no && r() < 0.04 + b.agg * 0.05) { b.hot = b.door.no; I.pa = 1; I.x = foe[0]; I.y = foe[1]; } } /* 門口被佔了：有的電腦會把人撞開 */
        },
      },
      goal(p, b) { // 電腦：看到廣播才動；挑比較近、比較少人搶的門；貪心的會先去撿金幣
        b.door = null; if (b.rt == null) { b.rt = 0.3 + (1 - b.skill) * 0.75; b.greed = r() * 0.6; } for (let s = 0; s < 2; s++) { const T = g.T[s]; if (T.kind === 'pass' && (T.ph === 'announce' || T.ph === 'pass') && T.pt > b.rt) { if (b.seen !== T.no) { b.seen = T.no; b.dare = r() < 0.3 * (1.2 - b.skill); } if (!b.dare && sgn(s) * p.z > hd - LINE - 0.5) return { x: p.x, z: -sgn(s) * 0.9 }; } }
        let best = null, bs = 1e9; for (let s = 0; s < 2; s++) { const T = g.T[s]; if (T.kind === 'pass' || !['announce', 'arrive', 'open', 'close'].includes(T.ph) || (T.ph === 'announce' && T.pt < b.rt)) continue; if (T.ph === 'close' && b.skill > 0.55) continue; // 厲害的看到關門就放棄
          for (const d of T.doors) { if (fullDoor(d)) continue; const z = sgn(s) * (hd - 0.45), me = hyp(p.x - d.x, p.z - z); let c = me + r() * 1.6; for (const q of st.ps) if (q !== p && free(q) && hyp(q.x - d.x, q.z - z) < Math.min(1.6, me)) c += (3.4 * (0.4 + b.skill)) / d.cap; if (b.want === T.no * 10 + d.i) c -= 1.4; if (c < bs) { bs = c; best = { s, d, no: T.no, T }; } } }
        if (!best) return null; const T = best.T; if (b.last !== T.no) { b.last = T.no; b.lure = r() < b.greed * 0.8 ? 1.4 + r() * 4.6 : 0; } if (b.lure > 0 && T.ph !== 'close' && (T.ph === 'announce' ? T.pt : T.pt + TIME.announce + (T.ph === 'open' ? TIME.arrive : 0)) < b.lure && st.coins.length) return null; // 先貪金幣，再趕過去
        b.want = T.no * 10 + best.d.i; b.door = best; return { x: best.d.x, z: sgn(best.s) * (hd - 0.35) };
      },
      hud() {
        const extra = g.rides.map(v => `上車 ${v} 次`), A = g.T.filter(T => T.ph !== 'idle'), T = A[0], out = (say, tone = '', pic = 'train') => ({ say, tone, pic, extra }); if (!T || g.over) return { say: '', extra };
        if (T.kind === 'pass') return T.ph === 'announce' || T.ph === 'pass' ? out('通過列車！退到黃線後面', 'warn', 'yellowline') : { say: '', extra };
        if (T.ph === 'announce' || T.ph === 'arrive') return T.kind === 'gold' ? out('金色電車！兩側都來', 'gold') : out(`${g.T.indexOf(T) + 1} 番線　${T.doors.map(d => CIR[d.i]).join('')} 號門`);
        if (T.ph === 'open' && A.every(q => q.doors.every(fullDoor))) return T.pt < 2.4 ? out('客滿了，等下一班', '', 'door') : { say: '', extra };
        if (T.ph === 'open') return out(T.pT - T.pt < 0.9 ? '門要關了！' : '快上車！', T.pT - T.pt < 0.9 ? 'warn' : 'gold', 'door'); return { say: '', extra };
      },
      pad(p) {
        const a = { a: '衝', ai: 'bolt' }, q = g.ride[p.i]; if (q) return q.ph === 'back' ? { ...a, pic: 'train', note: '回到月台了' } : { ...a, tone: 'gold', pic: 'train', big: '上車', note: '上車了！' }; if (p.stun > 0 && p.lastHow === 'door') return { ...a, tone: 'danger', pic: 'door', note: '被門夾到了！' };
        const L = g.T.map((T, s) => ({ T, s })).filter(o => o.T.ph !== 'idle' && o.T.ph !== 'depart'); if (!L.length) return { ...a, note: `上車 ${g.rides[p.i]} 次` }; const o = L[0]; if (o.T.kind === 'pass') return { ...a, tone: 'warn', pic: 'yellowline', note: '退到黃線後面！' };
        const name = ({ T, s }) => `${s + 1} 番線 ${T.doors.filter(d => !fullDoor(d)).map(d => CIR[d.i]).join('') || '客滿'}`; if (L.every(e => e.T.doors.every(fullDoor))) return { ...a, pic: 'train', note: '客滿了，等下一班' }; if (o.T.ph === 'close') return { ...a, tone: 'warn', pic: 'door', note: '門要關了！' };
        return { ...a, tone: o.T.ph === 'open' ? 'gold' : '', pic: o.T.ph === 'open' ? 'door' : 'train', note: L.map(name).join('　') };
      },
      score() { return { ride: g.rides.slice(), first: g.first.slice(), pinch: g.pinch.slice() }; },
    });
    sim.on.hit = (v, by, how) => { v.lastHow = how; };
    return game;
  },
  // 選單上的樣子：北側的電車自己進站、開門、關門、開走
  preview(V) {
    const DS = V.DS; if (!DS?.Scene) return null; const { hw, hd } = SIZE(4), sc = new DS.Scene({ hw, hd, sp: gapOf(hw), park: V.park }); V.root.add(sc.g); const T = [0, 1].map(() => ({ ph: 'idle', pt: 0, pT: 1, kind: 'norm', doors: [] })), NEXT = { idle: 'announce', announce: 'arrive', arrive: 'open', open: 'close', close: 'depart', depart: 'idle' }; let k = 0;
    const go = (q, ph) => { q.ph = ph; q.pt = 0; q.pT = ph === 'idle' ? 1.6 : ph === 'announce' ? 1.2 : TIME[ph]; if (ph === 'announce') { k++; q.doors = [(k * 2) % 6, (k * 2 + 3) % 6].map(i => ({ i, x: doorX(i, hw), cap: 1, n: 0, pin: 0 })); } }; go(T[0], 'arrive'); T[0].doors = [1, 4].map(i => ({ i, x: doorX(i, hw), cap: 1, n: 0, pin: 0 })); T[0].pt = 0.3;
    return { update(dt, t) { for (const q of T) { q.pt += dt; if (q.pt >= q.pT) go(q, q === T[1] && k % 2 && q.ph === 'idle' ? 'idle' : NEXT[q.ph]); } sc.update(dt, t, { T }); }, dispose() { V.root.remove(sc.g); sc.dispose(); } };
  },
  // 畫面：車站、兩側的電車、站長；上車的毛孩站在車廂裡揮手，跟著車開走，再從樓梯走回來
  view(V, game) {
    const DS = V.DS; if (!DS?.Scene) return null; const g0 = game.st.g, U = V.U, { hw, hd } = g0, sp = gapOf(hw), sc = new DS.Scene({ hw, hd, sp, park: V.park, who: game.st.ps.map((_, i) => ({ color: V.colorOf(i), svg: V.avatarOf?.(i) })) }); V.root.add(sc.g); const EXT = game.st.ps.map(() => ({})), pose = (e, o) => { for (const k in e) delete e[k]; return Object.assign(e, o); };
    return {
      update(st, dt, ph, evs) {
        const g = st.g, t = V.time(); sc.update(dt, t, { T: g.T, fin: st.fin });
        for (const e of evs || []) {
          if (e.k === 'tride') { const z = e.z; V.fx.ring(e.x, z * 0.86, e.gold ? '#ffd23f' : V.colorOf(e.p), e.first ? 1.7 : 1.2); if (e.first) { V.pop(e.x, 4.1, z, '一番乗り！+' + e.n, 'big'); V.sparks.stars?.(e.x, 1.5, z * 0.9, 7, '#ffe27a'); } else V.pop(e.x, 3.9, z, '+' + e.n); if (e.gold) V.fx.confetti(e.x, 1.4, z * 0.8, 22, 1.4, { up: 1.2 }); }
          else if (e.k === 'tpinch') { V.pop(e.x, 2.2, e.z * 0.7, '夾到了！', 'bad'); V.sparks.pop(e.x, 0.9, e.z * 0.96, '#ffd23f'); }
          else if (e.k === 'twind') V.fx.dust(e.x, 0.2, e.z, 10, { v: 3, s: 0.16, c: '#ffffff' });
          else if (e.k === 'tstop') { const z = (e.s ? 1 : -1) * (hd + 0.2); for (let i = 0; i < 5; i++) V.fx.dust((i - 2) * hw * 0.45, 0.05, z, 2, { s: 0.14, v: 1.1, up: 0.4 }); }
        }
        st.ps.forEach((p, i) => {
          const a = V.actor(i), q = g.ride[i], e = EXT[i]; if (!a) return; if (!q) { sc.bd.put(i, dt, null); a.ext = null; return; } const sg = q.s ? 1 : -1, dx = doorX(q.d, hw), off = sc.off[q.s];
          if (q.ph === 'back') { sc.bd.put(i, dt, null); const u = U.clamp(q.t / WALK, 0, 1); if (q.t < 0) { a.ext = pose(e, { hide: true }); return; } a.ext = pose(e, { x: q.e * U.lerp(0.15, STAIR.x + 0.5, u), z: 0, y: -1.15 * (1 - u) ** 0.9, yaw: (q.e * Math.PI) / 2, speed: 0.9, ring: false, tag: u > 0.5, blink: 0, air: false }); return; } // 走上樓梯
          const side = q.d === 2 || q.d === 5 ? -1 : 1, X = dx + (q.slot ? side * sp * 0.5 : 0), Z = sg * (hd + 0.32) + (q.s ? DS.RIDE.z2 : -DS.RIDE.z + 0.3), u = q.ph === 'in' ? U.clamp(q.t / 0.42, 0, 1) : 1, k = u * u * (3 - 2 * u); /* 先走進車門，再轉過來對著月台揮手 */ if (off == null && q.ph === 'gone') sc.bd.put(i, dt, null); else sc.bd.put(i, dt, q.s, X + (off || 0)); /* 車上掛出他的頭像牌（名牌收起來，不要疊在一起） */ if (q.ph === 'gone' && off == null) { a.ext = pose(e, { hide: true }); return; }
          a.ext = pose(e, { x: U.lerp(q.x0, X, k) + (off || 0), z: U.lerp(q.z0, Z, Math.min(1, k * 1.15)), y: 0, yaw: u < 0.75 ? (q.s ? 0 : Math.PI) : 0, speed: u < 1 ? 1 : 0, ring: false, air: false, stun: null, blink: 0, mood: u < 1 ? null : q.ph === 'in' && q.t < 1.1 ? 'cheer' : 'wave', tag: false });
        });
      },
      dispose() { for (let i = 0; i < game.st.ps.length; i++) { const a = V.actor(i); if (a) a.ext = null; } V.root.remove(sc.g); sc.dispose(); },
    };
  },
};
