// 聲音：音效、觀眾聲、音樂全部用 Web Audio 即時合成，沒有任何音檔。
// 十一首音樂（lobby 旋轉木馬圓舞曲、play 樂園波卡、race 卡丁車、arcade 水球迷宮、matsuri 夏日祭典、yoru 祭典的夜晚、ondo 盆舞、shinobi 忍者、musette 手風琴圓舞曲、balade 法國鄉間、final 夜間頒獎進行曲）都是為這個遊戲原創的。
// 試聽：tools/sfx.html；客觀檢查（削波、長度、頻率、響度、樂理）：tools/sfx.mjs。

// ───────────────────────── 記譜 ─────────────────────────
// 時間單位都是八分音符。mel：「音名:長度」，- 是休止，| 只是小節線。chords：一格一小節，「Am,D7」是一小節兩個和弦。
// parts：依序的段落。n 小節數；lead 主奏音色、art 音符的斷連（0.5 很跳、0.95 連音）；harm 自動配在旋律下方的和弦音聲部；
//   bass 低音型（1 根音、5 五音、3 三音、. 空；多個就逐小節輪流）；comp 和弦型；arp 高音分散和弦（x 輪流往上爬）；
//   dr 鼓（K 大鼓、S 小鼓、H 銅鈸、T 鈴鼓、W 木魚、C 大鈸；祭典：O 大太鼓、R 敲鼓邊、M 締太鼓、N 鉦、P 拍手、Q 鈴蟲、D 對拍用的大太鼓、X 對拍用的鼓邊），給陣列就逐小節輪流；cv、bv 伴奏與低音改用的音色；pick 吉他分解和弦（數字是由低到高第幾個和弦音）；lead、harm 也可以給陣列；fill 這一段最後一小節改用的鼓（A 是改用的分散和弦，在句尾的空拍回一聲）。鼓型的字數平分一小節；x 重 o 輕。
const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const acc = c => (c === '#' ? 1 : c === 'b' ? -1 : 0);
export const midi = s => { const m = /^([A-G])(#|b)?(\d)$/.exec(s); return PC[m[1]] + acc(m[2]) + (+m[3] + 1) * 12; };
const hz = n => 440 * 2 ** ((n - 69) / 12);
export const seq = s => s.trim().split(/\s+/).filter(x => x !== '|').map(x => { const [n, d] = x.split(':'); return [n === '-' ? null : n, +(d || 1)]; });
// 和弦名 → { r 根音音級, pcs 組成音 }
export const chord = s => { const m = /^([A-G])(#|b)?(m)?(7)?$/.exec(s), r = (PC[m[1]] + acc(m[2]) + 12) % 12, iv = [0, m[3] ? 3 : 4, 7]; if (m[4]) iv.push(10); return { r, iv, pcs: iv.map(i => (r + i) % 12) }; };

export const SONG = {
  // 旋轉木馬：F 大調、3/4。記憶點是每句尾巴「噗噗」兩個重複音。A A' B A''
  lobby: {
    bpm: 108, bar: 6, key: 'F', wet: 0.3, gain: 0.85,
    chords: 'F Dm Gm C7 F Bb Gm C7 | F Dm Gm C7 F Bb C7 F | Bb F Gm Dm Gm C7 G7 C7 | F Dm Gm C7 F Bb C7 F',
    mel: `A5:3 Bb5 A5:2 | F5:2 D5:2 D5:2 | G5:3 A5 G5:2 | E5:2 C5:2 C5:2 | F5:2 A5:2 C6:2 | D6:4 Bb5:2 | Bb5:3 A5 G5:2 | G5:4 -:2 |
      A5:3 Bb5 A5:2 | F5:2 D5:2 D5:2 | G5:3 A5 G5:2 | E5:2 C5:2 C5:2 | F5:2 A5:2 C6:2 | D6:3 C6 Bb5:2 | G5:2 E5:2 G5:2 | F5:4 -:2 |
      D6:4 C6 Bb5 | C6:4 A5:2 | Bb5:4 A5 G5 | A5:4 F5:2 | G5:2 A5:2 Bb5:2 | C6:2 Bb5:2 G5:2 | G5:2 B5:2 D6:2 | C6:4 -:2 |
      A5:3 Bb5 A5:2 | F5:2 D5:2 D5:2 | G5:3 A5 G5:2 | E5:2 C5:2 C5:2 | F5 G5 A5 Bb5 C6:2 | D6:3 Bb5 D6:2 | C6:3 Bb5 G5 E5 | F5:2 F5:2 -:2`,
    parts: [
      { n: 8, lead: 'calliope', art: 0.8, bass: ['1.....', '5.....'], comp: '..x.o.', dr: { K: 'o.....', H: '..o.o.' }, fill: { K: 'o.....', H: '..o.o.', A: '...xxx' } },
      { n: 8, lead: 'calliope', art: 0.8, harm: 'flute', bass: ['1.....', '5.....'], comp: '..x.o.', arp: '...o.o', dr: { K: 'o.....', H: '..o.o.', T: '..o.o.' }, fill: { K: 'o.....', T: '..xooo', A: '..oxxx' } },
      { n: 8, lead: 'flute', art: 0.95, harm: 'flute', bass: ['1...5.', '1...3.'], comp: '..o.o.', arp: 'xoooxo', dr: { K: 'o.....', T: '..o.o.' }, fill: { K: 'o.....', T: 'x.xxxx' } },
      { n: 8, lead: 'calliope', art: 0.8, harm: 'calliope', bass: ['1.....', '5.....'], comp: '..x.x.', arp: '...o.o', dr: { K: 'x.....', H: '..x.x.', T: '..o.o.', C: '' }, fill: { K: 'x.x...', H: '..x...' } },
    ],
  },
  // 比賽：G 大調、4/4 波卡（A 段蹦恰蹦恰、B 段 3+3+2 的長音配 ska 反拍）。A A' B A''
  play: {
    bpm: 150, bar: 8, key: 'G', wet: 0.12,
    chords: 'G Em C D G Em D7 G | G Em C D G Em D7 G | C D Bm Em C D7 Am D7 | G Em C D G C D7 G',
    mel: `B5 - B5 D6 - B5 G5:2 | G5 - G5 B5 - G5 E5:2 | C6 B5 A5 G5 E5:2 G5:2 | A5:2 F#5:2 D5:2 -:2 | B5 - B5 D6 - B5 G5:2 | G5 - G5 B5 - G5 E5:2 | A5 C6 - A5 F#5:2 A5:2 | G5 - D5 D5 G5:2 -:2 |
      B5 - B5 D6 - B5 G5:2 | G5 - G5 B5 - G5 E5:2 | E6 D6 C6 G5 E5:2 G5:2 | A5:2 D6:2 A5:2 -:2 | B5 - B5 D6 - B5 G5:2 | G5 - G5 B5 - G5 E5:2 | A5 C6 - A5 F#5:2 A5:2 | G5 - D5 D5 G5:2 -:2 |
      E5:3 G5:3 C6:2 | D6:4 A5:2 F#5:2 | F#5:3 B5:3 D6:2 | B5:4 G5:2 E5:2 | E5:3 G5:3 C6:2 | D6:3 C6:3 A5:2 | C6:2 B5:2 A5:2 E5:2 | F#5 A5 C6 A5 D6:2 -:2 |
      B5 - B5 D6 - B5 G5:2 | G5 - G5 B5 - G5 E5:2 | E6 D6 C6 G5 E5:2 G5:2 | A5:2 D6:2 A5:2 -:2 | B5 - B5 D6 - B5 G5:2 | C6 - C6 E6 - C6 G5:2 | D6 C6 A5 F#5 A5:2 D5:2 | G5 - D5 D5 G5:2 -:2`,
    parts: [
      { n: 8, lead: 'toy', art: 0.72, bass: ['1...5...'], comp: '..x...x.', dr: { K: 'x...x...', S: '..x...x.', H: '.o.o.o.o' }, fill: { K: 'x..xx...', S: '..xxx...', A: '.....xxx' } },
      { n: 8, lead: 'toy', art: 0.72, harm: 'reed', bass: ['1...5...', '1...5.3.'], comp: '..x...x.', dr: { K: 'x...x...', S: '..x...x.', H: '.x.x.x.x', W: 'o..o..o.' }, fill: { K: 'x..xx...', S: '..xxx.xx' } },
      { n: 8, lead: 'brass', art: 0.92, harm: 'reed', bass: ['1.3.5.3.'], comp: '.x.x.x.x', arp: 'x.ox.ox.', dr: { K: 'x...x...', S: '....x...', H: 'o.o.o.o.', T: '.x.x.x.x', C: 'o' }, fill: { K: 'x...x...', S: 'o.o.oooooxxxxxxx' } },
      { n: 8, lead: 'toy', art: 0.72, harm: 'brass', bass: ['1...5...', '1...5.3.'], comp: '..x...x.', arp: '.o.o.o.o', dr: { K: 'x...x...', S: '..x...x.', H: '.x.x.x.x', T: '..x...x.', C: 'x' }, fill: { K: 'x..xx...', S: '..xxx...' } },
    ],
  },
  // 卡丁車：D 大調、4/4，168。大鼓每拍都踩、十六分銅鈸一路推；旋律是「連跳八分音符→3+3+2 往上衝」。A A' B（長音飛馳）C（小調、一問一答）A''
  race: {
    bpm: 168, bar: 8, key: 'D', wet: 0.1, gain: 0.85,
    chords: 'D D G A Bm G Em A | D D G A Bm G A7 D | G A F#m Bm Em A D A7 | Bm G D A Bm G Em A7 | D D G A Bm G A7 D',
    mel: `F#5 F#5 A5 F#5 D5 - D5 E5 | F#5:3 A5:3 D6:2 | B5 B5 D6 B5 G5 - G5 A5 | C#6:3 A5:3 E5:2 | D6 D6 C#6 B5 F#5 - F#5 A5 | B5:3 A5:3 G5:2 | E5 G5 B5 G5 E5 G5 B5 C#6 | C#6 B5 A5 G5 E5:2 -:2 |
      F#5 F#5 A5 F#5 D5 - D5 E5 | F#5:3 A5:3 D6:2 | B5 B5 D6 B5 G5 - G5 A5 | C#6:3 A5:3 E5:2 | D6 D6 C#6 B5 F#5 - F#5 A5 | B5:3 A5:3 G5:2 | C#6 - C#6 B5 A5 - G5 E5 | D5 E5 F#5 A5 D6:2 -:2 |
      D6:3 B5:3 G5:2 | E6:3 C#6:3 A5:2 | C#6:3 A5:3 F#5:2 | B5:6 -:2 | B5:3 G5:3 E5:2 | A5:3 C#6:3 E6:2 | D6:4 A5:2 F#5:2 | G5 A5 B5 C#6 E6:2 -:2 |
      F#5 F#5 - F#5 B5:2 D6:2 | D6 B5 - B5 G5:4 | F#5 F#5 - F#5 A5:2 D6:2 | C#6 A5 - A5 E5:2 -:2 | F#5 F#5 - F#5 B5:2 D6:2 | D6 B5 - D6 G5:2 B5:2 | E5:2 G5:2 B5:2 E6:2 | C#6 C#6 B5 B5 A5:2 -:2 |
      F#5 F#5 A5 F#5 D5 - D5 E5 | F#5:3 A5:3 D6:2 | B5 B5 D6 B5 G5 - G5 A5 | C#6:3 A5:3 E5:2 | D6 D6 C#6 B5 F#5 - F#5 A5 | B5:3 A5:3 G5:2 | C#6 D6 E6 C#6 A5 B5 C#6 A5 | D6 - D6 A5 D6:2 -:2`,
    parts: [
      { n: 8, lead: 'zip', art: 0.75, bass: ['1.111.15'], comp: '..x...x.', dr: { K: 'x.x.x.x.', S: '..x...x.', H: 'o.xoo.xoo.xoo.xo', C: 'x' }, fill: { K: 'x.x.x.x.', S: '..x.oxxx', A: '.....xxx' } },
      { n: 8, lead: 'zip', art: 0.75, harm: 'reed', bass: ['1.111.15', '1.115.31'], comp: '.x.x.x.x', dr: { K: 'x.x.x.x.', S: '..x...x.', H: 'o.xoo.xoo.xoo.xo', W: 'o..o..o.' }, fill: { K: 'x.x.x.x.', S: '....x...ooxxxxxx' } },
      { n: 8, lead: 'brass', art: 0.94, harm: 'reed', bass: ['11111151'], comp: '.x.x.x.x', arp: 'xoxoxoxo', dr: { K: 'x.x.x.x.', S: '..x...x.', H: 'o.xoo.xoo.xoo.xo', T: '.x.x.x.x', C: 'x' }, fill: { K: 'x.x.x.x.', S: 'o.o.o.o.xxxxxxxx' } },
      { n: 8, lead: 'toy', art: 0.7, harm: 'flute', bass: ['1..1..1.'], comp: 'x..x..x.', arp: '..o..o.o', dr: { K: 'x..x..x.', S: '....x...', T: 'oxoxoxox', W: '..x..x..' }, fill: { K: 'x.x.xxxx', S: 'o.o.o.o.x.xxxxxx' } },
      { n: 8, lead: 'zip', art: 0.75, harm: 'brass', bass: ['1.111.15', '1.115.31'], comp: '.x.x.x.x', arp: '.o.o.o.o', dr: { K: 'x.x.x.x.', S: '..x...x.', H: 'o.xoo.xoo.xoo.xo', T: '..x...x.', C: 'x' }, fill: { K: 'x.xxx.x.', S: '..x.x.xx' } },
    ],
  },
  // 水球迷宮：C 大調、4/4，八位元小遊樂器的感覺。記憶點是「蹦上去、空一拍、再蹦一次」。A A' B A''
  arcade: {
    bpm: 140, bar: 8, key: 'C', wet: 0.08, gain: 0.9,
    chords: 'C Am F G C F G7 C | C Am F G C F G7 C | F G Em Am F G Dm7 G7 | C Am F G C F G7 C',
    mel: `C5 G5 - G5 E5 G5 C6:2 | E5 A5 - A5 E5 A5 C6:2 | A5 C6 - C6 A5 F5 A5:2 | G5 D5 - D5 B4:2 -:2 | C5 G5 - G5 E5 G5 C6:2 | A5 C6 - C6 A5 F5 C5:2 | D5 F5 - F5 D5 F5 B5:2 | C6 - G5 E5 C5:2 -:2 |
      C5 G5 - G5 E5 G5 C6:2 | E5 A5 - A5 E5 A5 C6:2 | A5 C6 - C6 A5 F5 A5:2 | B5 D6 - D6 B5:2 -:2 | E5 G5 - G5 E5 G5 C6:2 | A5 C6 - C6 A5 F5 C5:2 | D5 F5 - F5 D5 F5 B5:2 | C6 - G5 E5 C6:2 -:2 |
      A5:2 - A5 C6:2 A5 F5 | B5:2 - B5 D6:2 B5 G5 | G5:2 - G5 B5:2 G5 E5 | A5:4 E5:2 -:2 | F5:2 A5:2 C6:2 A5:2 | B5:2 G5:2 B5:2 D6:2 | D6 C6 A5 F5 D5:2 F5:2 | G5 B5 D6 B5 G5:2 -:2 |
      E5 G5 - G5 E5 G5 C6:2 | E5 A5 - A5 E5 A5 C6:2 | A5 C6 - C6 A5 F5 A5:2 | G5 D5 - D5 B4:2 -:2 | C5 G5 - G5 E5 G5 C6:2 | A5 C6 - C6 A5 F5 A5:2 | D5 F5 G5 B5 D6 B5 G5 F5 | E5 - G5 E5 C5:2 -:2`,
    parts: [
      { n: 8, lead: 'chip', art: 0.7, bass: ['1..1..5.'], comp: '..x...x.', dr: { K: 'x...x...', S: '..x...x.', H: 'o.o.o.o.' }, fill: { K: 'x...x...', S: '..x..xxx', A: '.....xxx' } },
      { n: 8, lead: 'chip', art: 0.7, harm: 'reed', bass: ['1..1..5.', '1.5.3.5.'], comp: '..x...x.', arp: 'o..o..o.', dr: { K: 'x..x..x.', S: '..x...x.', H: 'oooooooo', W: 'o..o..o.' }, fill: { K: 'x...x...', S: '....x.x.xxxxxxxx' } },
      { n: 8, lead: 'bells', art: 0.8, harm: 'flute', bass: ['1.5.1.5.', '1.3.5.3.'], comp: '.x.x.x.x', arp: 'oooooooo', dr: { K: 'x...x...', H: '.x.x.x.x', W: '..o..o.o' }, fill: { K: 'x.x.x.x.', S: 'o.o.o.o.xxxxxxxx' } },
      { n: 8, lead: 'chip', art: 0.7, harm: 'toy', bass: ['1..1..5.', '1.5.3.5.'], comp: '..x...x.', arp: '.o.o.o.o', dr: { K: 'x..x..x.', S: '..x...x.', H: 'oooooooo', T: '..x...x.', C: 'o' }, fill: { K: 'x.x.x...', S: '..x.xx..' } },
    ],
  },
  // 夏日祭典：旋律只用陽音階的五個音（D E G A B），笛子主奏、三味線伴奏、太鼓打底，八分音符帶一點搖擺；句尾空下來拍手「啪、啪」。A A' B（往上喊）A''
  matsuri: {
    bpm: 132, bar: 8, key: 'G', wet: 0.16, swing: 1.22,
    chords: 'G G Em D G Em D G | G G Em D G Em D G | C G Am D C Em Am D | G G Em D G Em D G',
    mel: `D5 G5 A5 G5 B5:2 A5 G5 | D6:2 B5 D6 B5 -:3 | E5 G5 A5 G5 B5 A5 G5 E5 | A5:2 D5 E5 D5 -:3 | D5 G5 A5 G5 B5:2 A5 B5 | E6:2 D6 B5 G5 A5 B5:2 | A5 B5 A5 G5 D5 E5 G5 A5 | G5:2 G5 A5 G5 -:3 |
      D5 G5 A5 G5 B5:2 A5 G5 | D6:2 B5 D6 B5 -:3 | E5 G5 A5 G5 B5 A5 G5 E5 | A5:2 B5 A5 D6 -:3 | D5 G5 A5 G5 B5:2 A5 B5 | E6:2 D6 B5 G5 A5 B5:2 | A5 B5 A5 G5 D5 E5 G5 A5 | G5 B5 D6 B5 G5 -:3 |
      G5:3 A5 E6:4 | D6:3 B5 G5:2 -:2 | A5:3 B5 E6:4 | D6:3 B5 A5 -:3 | G5 A5 G5 E5 G5 A5 G5 E5 | B5 D6 B5 G5 B5 D6 B5 G5 | A5 B5 D6 B5 E6 D6 B5 A5 | D6 D6 - D6 A5 -:3 |
      D5 G5 A5 G5 B5:2 A5 G5 | D6:2 B5 D6 B5 -:3 | E5 G5 A5 G5 B5 A5 G5 E5 | A5:2 B5 A5 D6 -:3 | D5 G5 A5 G5 B5:2 A5 B5 | E6:2 D6 B5 G5 A5 B5:2 | A5 B5 D6 B5 A5 G5 E5 G5 | G5:2 D6 B5 G5 -:3`,
    parts: [
      { n: 8, lead: 'fue', art: 0.85, bass: ['1...5...'], comp: '..x...x.', cv: 'shami', dr: { O: ['x..x..x.', 'x..xx...'], R: ['..o..o.o', '..o.....'], N: 'o.oxo.ox', P: ['', '.....x.x'] }, fill: { O: 'x..xx...', P: '.....x.x' } },
      { n: 8, lead: 'fue', art: 0.85, harm: 'shami', bass: ['1...5...', '1...5.3.'], comp: '.x.x.x.x', cv: 'shami', dr: { O: ['x..x..x.', 'x..xx...'], R: ['..o..o.o', '..o.....'], N: 'o.oxo.ox', M: 'x.oox.oo', P: ['', '.....x.x'] }, fill: { O: 'x.x.x.xx', M: 'x.oox...', P: '.....x.x' } },
      { n: 8, lead: 'fue', art: 0.92, harm: 'fue', bass: ['1..1..1.'], comp: 'x..x..x.', cv: 'shami', dr: { O: ['x...x...', 'x..x..x.'], M: 'xoooxooo', N: 'x...x...', P: ['', '......x.'] }, fill: { O: 'xx.xx.xx', M: 'xoooxxxx', P: '.....x.x' } },
      { n: 8, lead: 'fue', art: 0.85, harm: 'fue', bass: ['1...5...', '1...5.3.'], comp: '.x.x.x.x', cv: 'shami', arp: '..o...o.', dr: { O: ['x..x..x.', 'x..xx.x.'], R: ['..o..o.o', '..o.....'], N: 'o.oxo.ox', M: 'x.oox.oo', P: ['', '.....x.x'] }, fill: { O: 'x.x.x.xx', M: 'x.x.x...', P: '.....x.x' } },
    ],
  },
  // 祭典的夜晚：A 為主音，用帶半音的陰音階（A B C E F），神祕但不陰森。琴撥兩三個音就停下來，遠遠的笛子、很輕的大太鼓、鈴蟲。故意不用木魚那個音域的敲擊聲
  yoru: {
    bpm: 84, bar: 8, key: 'C', wet: 0.6,
    chords: 'Am Am F Em Am F Em Am | Dm Am F Em Dm Am Em Am | Am Am F Em Am F Em Am',
    mel: `E5:3 F5 E5:2 -:2 | C5 B4 A4:4 -:2 | A4:2 C5:2 F5:3 E5 | B4:5 -:3 | E5:3 F5 A5:2 -:2 | F5:2 E5 C5 A4:3 - | B4:2 E5:2 B4:2 C5:2 | A4:5 -:3 |
      A5:4 F5:2 -:2 | E5:3 F5 E5:2 C5:2 | A5:2 C6:3 B5 A5:2 | B5:5 -:3 | A5:4 F5:2 E5:2 | C5:2 E5:2 A4:2 -:2 | B4 C5 E5 F5 E5:2 B4:2 | A4:5 -:3 |
      E5:3 F5 E5:2 -:2 | C5 B4 A4:4 -:2 | A4:2 C5:2 F5:2 A5:2 | E5:5 -:3 | C6:3 B5 A5:2 -:2 | F5:2 E5 C5 A4:3 - | B4:2 E5:2 E5:2 B4:2 | A4:5 -:3`,
    parts: [
      { n: 8, lead: 'koto', art: 1, bass: ['1.......'], comp: '......o.', cv: 'koto', dr: { Q: ['', '....o...'], O: ['o.......', ''] }, fill: { Q: '....o...', A: '.....o.o' } },
      { n: 8, lead: 'yfue', art: 0.95, bass: ['1.......', '1...5...'], comp: '..o...o.', cv: 'koto', dr: { O: ['o.......', 'o.....o.'], Q: ['', '', '', '....o...'] }, fill: { O: 'o.......', A: '.....o.o' } },
      { n: 8, lead: 'koto', art: 1, harm: 'yfue', bass: ['1.......', '1...5...'], comp: '......o.', cv: 'koto', arp: ['', '......oo'], dr: { O: ['o.......', ''], Q: ['', '....o...'] }, fill: { O: 'o.......', A: '....o.o.' } },
    ],
  },
  // 盆舞音頭：固定 116、16 小節（節奏遊戲靠它對拍，不要改速度和長度）。陽音階 D E F# A B。每兩小節一句：
  // 前一小節笛子帶、鼓清楚地打「咚、咚、喀、喀」；後一小節大家跟，加拍手和鉦。四拍的頭都落在整拍上，搖擺只動後半拍
  ondo: {
    bpm: 116, bar: 8, key: 'D', wet: 0.12, swing: 1.28,
    chords: 'D D Bm A | D Bm A D | G D G A | D Bm A D',
    mel: `A5 A5 B5 A5 F#5:2 E5 F#5 | A5:2 B5 A5 F#5:2 -:2 | B5 B5 D6 B5 F#5:2 A5 B5 | A5:2 E5 F#5 E5:2 -:2 |
      D5:2 F#5 A5 A5:2 B5 D6 | B5:2 D6 B5 F#5:2 -:2 | E5 F#5 A5 B5 A5 F#5 E5:2 | F#5:2 E5 F#5 D5:2 -:2 |
      B5:3 D6 D6:2 B5 D6 | A5:2 B5 A5 F#5:2 -:2 | B5:3 D6 B5:2 A5 B5 | E6:2 D6 B5 A5:2 -:2 |
      A5 A5 B5 A5 F#5:2 E5 F#5 | F#5:2 A5 B5 D6:2 -:2 | E6 D6 B5 A5 E5:2 F#5 A5 | F#5:2 E5 F#5 D5:2 -:2`,
    parts: [
      { n: 8, lead: 'fue', art: 0.85, harm: ['', 'shami'], bass: ['1...5...'], comp: '.x.x.x.x', cv: 'shami', dr: { D: 'x.x.....', X: '....x.x.', R: ['', '...o...o'], N: ['', 'o.o.x.x.'], P: ['', 'x.x.x.x.'] } },
      { n: 8, lead: 'fue', art: 0.85, harm: ['shami', 'fue'], bass: ['1...5...'], comp: '.x.x.x.x', cv: 'shami', dr: { D: 'x.x.....', X: '....x.x.', R: ['...o...o', '.o.o.o.o'], N: ['', 'o.oox.ox'], P: ['', 'x.x.x.x.'] } },
    ],
  },
  // 忍者：96，D 為主音的陰音階（D Eb G A Bb）。撥一個低音、停、木魚叩兩下，像踮著腳走路；中段是尺八風的長音。A B A'
  shinobi: {
    bpm: 96, bar: 8, key: 'Bb', wet: 0.4, gain: 1.55,
    chords: 'Gm Gm Eb D Gm Cm D7 Gm | Eb Cm Gm D Eb Cm D7 Gm | Gm Gm Eb D Gm Cm D7 Gm',
    mel: `G5 - A5 G5 D5 -:3 | -:2 Bb4 D5 G5 -:3 | G5 - Bb5 A5 G5 - Eb5 - | D5:2 Eb5 D5 A4 -:3 | G5 - A5 G5 D5 -:3 | Eb5 - D5 Eb5 G5 -:3 | A5 - Bb5 A5 D5 - Eb5 - | D5:2 Bb4 - G5:2 -:2 |
      Bb5:6 A5 G5 | G5:5 -:3 | D5:3 G5 Bb5:4 | A5:5 -:3 | G5:3 A5 Bb5:4 | C6:4 G5:2 Eb5:2 | D5:6 Eb5 D5 | G5:5 -:3 |
      G5 - A5 G5 D5 -:3 | -:2 Bb4 D5 G5 -:3 | G5 - Bb5 A5 G5 - Eb5 - | D5:2 Eb5 D5 A4 -:3 | G5 - A5 G5 D5 -:3 | Eb5 - D5 Eb5 G5 -:3 | A5 - Bb5 A5 D5 - Eb5 - | D5:2 Bb4 - D5:2 -:2`,
    parts: [
      { n: 8, lead: 'shami', art: 0.8, bass: ['1..1..5.', '1..1..3.'], bv: 'pluck', comp: '........', dr: { W: ['......oo', '...o..o.'], O: ['o.......', ''] }, fill: { W: 'o..o....', O: 'o.....o.' } },
      { n: 8, lead: 'shaku', art: 0.95, bass: ['1..1..5.', '1.....5.'], bv: 'pluck', comp: '....o...', cv: 'shami', dr: { W: ['......oo', '..o...o.'], M: ['', '.......o'] }, fill: { W: 'o..o....', O: 'o...o...' } },
      { n: 8, lead: 'shami', art: 0.8, harm: ['', 'shami'], bass: ['1..1..5.', '1..1..3.'], bv: 'pluck', comp: ['......o.', '..o.....'], cv: 'shami', dr: { W: ['......oo', '...o..o.'], O: ['o.......', '....o...'], M: ['', '.....o.o'] }, fill: { W: 'o..o....', O: 'o.....o.' } },
    ],
  },
  // 手風琴圓舞曲：A 小調轉 C 大調，3/4，168。三片簧微微走音的顫音＋左手「蹦恰恰」。A A' B B' A A'
  musette: {
    bpm: 168, bar: 6, key: 'C', wet: 0.16, gain: 1.35,
    chords: 'Am Am Dm Am E7 E7 Am E7 | Am Am Dm Am E7 E7 Am Am | C C G7 G7 G7 G7 C C | F F C Am Dm E7 Am E7 | Am Am Dm Am E7 E7 Am E7 | Am Am Dm Am E7 E7 Am Am',
    mel: `E5 A5 C6 B5 A5 E5 | C5:4 E5:2 | F5 A5 D6 C6 A5 F5 | E5:4 -:2 | E5 G#5 B5 D6 B5 G#5 | D5:4 E5:2 | C5 E5 A5 C6 B5 A5 | B5:4 -:2 |
      E5 A5 C6 B5 A5 E5 | C5:4 E5:2 | F5 A5 D6 C6 A5 F5 | E5:4 -:2 | E5 G#5 B5 D6 C6 B5 | D6:2 B5:2 G#5:2 | A5 B5 C6 B5 A5 E5 | A5:4 -:2 |
      G5:3 A5 G5:2 | E5:4 G5:2 | F5:3 G5 F5:2 | D5:4 -:2 | D5 G5 B5 A5 G5 F5 | D6:4 B5:2 | C6 B5 C6 D6 C6 A5 | G5:4 -:2 |
      A5:3 B5 C6:2 | A5:4 F5:2 | G5:3 A5 G5:2 | E5:4 -:2 | F5 A5 D6 C6 B5 A5 | G#5:4 B5:2 | A5 C6 B5 A5 G#5 A5 | E5:4 -:2 |
      E5 A5 C6 B5 A5 E5 | C5:4 E5:2 | F5 A5 D6 C6 A5 F5 | E5:4 -:2 | E5 G#5 B5 D6 B5 G#5 | D5:4 E5:2 | C5 E5 A5 C6 B5 A5 | B5:4 -:2 |
      E5 A5 C6 B5 A5 E5 | C5:4 E5:2 | F5 A5 D6 C6 A5 F5 | E5:4 -:2 | E5 G#5 B5 D6 C6 B5 | D6:2 B5:2 G#5:2 | A5 C6 E6 C6 A5 E5 | A5:4 -:2`,
    parts: [
      { n: 8, lead: 'accord', art: 0.9, bass: ['1.....', '5.....'], comp: '..x.x.', cv: 'reeds', dr: { H: '..o.o.' } },
      { n: 8, lead: 'accord', art: 0.9, harm: 'reeds', bass: ['1.....', '5.....'], comp: '..x.x.', cv: 'reeds', dr: { H: '..o.o.', K: 'o.....' }, fill: { K: 'o.....', A: '..o.o.' } },
      { n: 8, lead: 'accord', art: 0.94, harm: 'accord', bass: ['1.....', '5.....'], comp: '..x.x.', cv: 'reeds', dr: { H: '..o.o.', K: 'o.....', T: '..o.o.' } },
      { n: 8, lead: 'accord', art: 0.94, harm: 'accord', bass: ['1.....', '5.....'], comp: '..x.x.', cv: 'reeds', dr: { H: '..o.o.', K: 'o.....', T: '..o.o.' }, fill: { K: 'o.....', S: '..o.o.' } },
      { n: 8, lead: 'accord', art: 0.9, bass: ['1.....', '5.....'], comp: '..x.x.', cv: 'reeds', arp: ['', '..o.o.'], dr: { H: '..o.o.', K: 'o.....' } },
      { n: 8, lead: 'accord', art: 0.9, harm: 'accord', bass: ['1.....', '5.....'], comp: '..x.x.', cv: 'reeds', arp: ['', '..o.o.'], dr: { H: '..o.o.', K: 'x.....', T: '..o.o.' }, fill: { K: 'x...x.' } },
    ],
  },
  // 法國鄉間：G 大調、4/4，84。吉他分解和弦，前後段吹口哨、中段手風琴。A B A'
  balade: {
    bpm: 84, bar: 8, key: 'G', wet: 0.3,
    chords: 'G Bm C D Em C D G | C G Am Em C G Am D7 | G Bm C D Em C D G',
    mel: `D5:2 G5 A5 B5:3 A5 | F#5:5 -:3 | E5:2 G5 A5 G5:3 E5 | A5:5 -:3 | B5:3 A5 G5:2 E5:2 | G5:3 E5 C5:4 | D5:2 E5 F#5 A5:2 F#5:2 | G5:5 -:3 |
      E5:3 G5 C6:3 B5 | B5:4 G5:2 -:2 | A5:3 B5 C6:2 A5:2 | B5:5 -:3 | C6:3 B5 G5:2 E5:2 | D5:3 G5 B5:4 | C6:2 B5 A5 E5:2 G5:2 | A5:5 -:3 |
      D5:2 G5 A5 B5:3 A5 | F#5:5 -:3 | E5:2 G5 A5 G5:3 E5 | A5:5 -:3 | B5:3 A5 G5:2 E5:2 | G5:3 E5 C5:4 | D5:2 F#5 A5 D6:3 C6 | B5:3 A5 G5:2 -:2`,
    parts: [
      { n: 8, lead: 'whis', art: 0.95, bass: ['1...5...'], bv: 'pluck', comp: '........', pick: '.1231232', dr: {} },
      { n: 8, lead: 'accord', art: 0.96, harm: 'reeds', bass: ['1...5...'], bv: 'pluck', comp: '........', pick: '.1232123', dr: { T: '..o...o.', K: 'o...o...' } },
      { n: 8, lead: 'whis', art: 0.95, harm: 'reeds', bass: ['1...5...', '1...5.3.'], bv: 'pluck', comp: '........', pick: '.1231232', arp: ['', '....o.o.'], dr: { T: '..o...o.', K: 'o...o...' } },
    ],
  },
  // 頒獎：降 B 大調、4/4 進行曲。A（號角）B（鐘琴與木管，俏皮）A'
  final: {
    bpm: 116, bar: 8, key: 'Bb', wet: 0.35, gain: 1.1,
    chords: 'Bb Eb F Bb Gm Eb F7 Bb | Eb Bb Eb Bb Gm Cm C7 F7 | Bb Eb F Bb Eb Bb F7 Bb',
    mel: `D5:3 Eb5 F5:2 D5:2 | G5:4 Eb5:2 G5:2 | F5:3 G5 A5:2 F5:2 | Bb5:6 -:2 | Bb5:3 A5 G5:2 D5:2 | G5:4 Bb5:2 G5:2 | Eb5:3 D5 C5:2 F5:2 | D5:4 F5:2 -:2 |
      G5:2 G5 A5 Bb5:2 G5:2 | F5:2 F5 G5 F5:2 D5:2 | G5:2 G5 A5 Bb5:2 Eb6:2 | D6:4 Bb5:2 -:2 | D6:3 C6 Bb5:2 G5:2 | C6:3 Bb5 G5:2 Eb5:2 | E5:2 G5:2 C6:2 Bb5:2 | A5:3 G5 F5:2 -:2 |
      D5:3 Eb5 F5:2 D5:2 | G5:4 Eb5:2 G5:2 | F5:3 G5 A5:2 F5:2 | Bb5:6 -:2 | Bb5:3 C6 Bb5:2 G5:2 | D6:4 Bb5:2 F5:2 | C6:3 Bb5 A5:2 F5:2 | Bb5:2 F5 F5 Bb5:2 -:2`,
    parts: [
      { n: 8, lead: 'brass', art: 0.9, harm: 'reed', bass: ['1...5...'], comp: '..x...x.', dr: { K: 'x...x...', S: '....x...o...x.xx', C: 'x' }, fill: { K: 'x...x...', S: 'x...x...x.xxxxxx' } },
      { n: 8, lead: 'bells', art: 0.7, harm: 'flute', bass: ['1...5...', '1.3.5...'], comp: '..o...o.', arp: '.o.o.o.o', dr: { K: 'o...o...', H: '..o...o.', T: '..o...o.' }, fill: { K: 'x...x...', S: 'ooooooooxxxxxxxx' } },
      { n: 8, lead: 'brass', art: 0.92, harm: 'brass', bass: ['1...5...', '1...5.3.'], comp: '..x...x.', arp: 'x.o.x.o.', dr: { K: 'x...x...', S: '....x...o...x.xx', T: '..x...x.', C: 'x' }, fill: { K: 'x.xxx...', S: 'x...xxxxx.......', C: '....x...' } },
    ],
  },
};

// 把一首歌展開成依時間排好的事件 [拍點, 音色, 音高（MIDI）或 null, 長度, 力度]
export function arrange(s) {
  const bars = s.chords.split(/[\s|]+/).filter(Boolean).map(b => b.split(',').map(chord)), len = bars.length * s.bar, mel = seq(s.mel), ev = [];
  const at = t => { const b = bars[Math.floor(t / s.bar)]; return b[Math.floor((t % s.bar) / s.bar * b.length)]; };
  const near = (c, lo) => c.pcs.map(p => lo + ((p - lo) % 12 + 12) % 12); // 把和弦音放進從 lo 起的一個八度
  const each = (pat, t0, f) => { for (let i = 0; i < pat.length; i++) if (pat[i] !== '.') f(t0 + i * s.bar / pat.length, pat[i], i); };
  let p = 0, bar0 = 0; const partAt = t => { let b = 0; for (const q of s.parts) { b += q.n * s.bar; if (t < b) return q; } };
  for (const [n, d] of mel) {
    if (n) { const q0 = partAt(p), one = x => (Array.isArray(x) ? x[Math.floor(p / s.bar) % x.length] : x), q = { ...q0, lead: one(q0.lead), harm: one(q0.harm) }, m = midi(n), acct = p % s.bar === 0 ? 1.08 : 1; ev.push([p, q.lead, m, d * q.art, acct]); if (q.harm) { let h = m - 3; const c = at(p); while (!c.pcs.includes(h % 12)) h--; ev.push([p, q.harm, h, d * q.art, 0.5]); } }
    p += d;
  }
  for (const q of s.parts) {
    let k = 0;
    for (let b = 0; b < q.n; b++) {
      const t0 = (bar0 + b) * s.bar, dr = q.fill && b === q.n - 1 ? q.fill : q.dr;
      const bp = q.bass[b % q.bass.length], gap = s.bar / bp.length;
      each(bp, t0, (t, ch) => { const c = at(t), r = 41 + (c.r - 5 + 12) % 12, m = ch === '1' ? r : r + c.iv[ch === '3' ? 1 : 2]; ev.push([t, q.bv || 'bass', m > 54 ? m - 12 : m, bp[(t - t0) / gap + 1] === '.' ? 1.7 : 0.9, ch === '1' ? 1 : 0.85]); });
      const turn = x => (Array.isArray(x) ? x[b % x.length] : x); each(turn(q.comp), t0, (t, ch) => { const c = at(t), v = near(c, 57); if (v.length > 3) v.splice(2, 1); for (const m of v) ev.push([t, q.cv || 'comp', m, q.cv === 'koto' ? 3 : 0.75, ch === 'x' ? 1 : 0.7]); }); // 七和弦省略五音，保持三個聲部
      if (q.pick) each(q.pick, t0, (t, ch) => { const v = near(at(t), 55).sort((x, y) => x - y); ev.push([t, 'gtr', v[(ch - 1) % v.length], 1, ch === '1' ? 0.85 : 1]); });
      if (dr.A || q.arp) each(turn(dr.A || q.arp), t0, (t, ch) => { const v = near(at(t), 84).sort((x, y) => x - y); ev.push([t, 'glock', v[k++ % v.length], 1.5, ch === 'x' ? 0.8 : 0.5]); });
      for (const i in dr) if (i !== 'A' && (i !== 'C' || b === 0 || dr === q.fill)) each(turn(dr[i]), t0, (t, ch) => ev.push([t, i, null, 0, ch === 'x' ? 1 : 0.55]));
    }
    bar0 += q.n;
  }
  if (s.swing) for (const e of ev) { const b = Math.floor(e[0] / 2) * 2, x = e[0] - b; e[0] = b + (x < 1 ? x * s.swing : s.swing + (x - 1) * (2 - s.swing)); } // 搖擺：每一拍的後半拍晚一點
  return { len, bars: bars.length, mel, ev: ev.map((e, i) => [e, i]).sort((x, y) => x[0][0] - y[0][0] || x[1] - y[1]).map(x => x[0]) };
}

// ───────────────────────── 音效 ─────────────────────────
// 每個音效是一個 (T, Z, B, c) => {} ：T 樂音、Z 雜訊、B 小鐘（亮亮的泛音）。at 是延遲秒數。
const BEND = { duang: [1, 0.72, 1.3, 0.82, 1.2, 0.89, 1.11, 0.95, 1.04, 1], squeak: [1, 1.45, 1.3, 0.8] };
const thud = (T, Z, f, v = 1, at = 0) => { T(f, 0.2, { type: 'sine', to: f * 0.42, v: 0.5 * v, at, a: 0.004 }); T(f * 2.1, 0.06, { to: f, v: 0.2 * v, at, a: 0.003 }); Z(0.05, { ft: 'lowpass', f: 700, v: 0.25 * v, at }); };
const horn = (T, f, d, at, v = 0.12) => { for (const x of [-6, 6]) T(f, d, { type: 'sawtooth', v, at, det: x, lp: 2600, lp2: 1300, sus: 0.75, a: 0.015 }); T(f, d, { v: v * 1.2, at, sus: 0.8 }); };
export const SOUNDS = {
  // 介面
  flip: (T, Z) => { T(620, 0.06, { to: 830, v: 0.2 }); Z(0.025, { f: 2600, v: 0.1 }); },
  ok: (T, Z, B) => { T(659, 0.08, { v: 0.2 }); B(988, 0.24, 0.22, 0.065); },
  back: T => { T(659, 0.08, { v: 0.2 }); T(440, 0.15, { v: 0.2, at: 0.065 }); },
  join: (T, Z, B) => { T(300, 0.09, { type: 'sine', to: 800, v: 0.25 }); [587, 784, 1175].forEach((f, i) => B(f, i === 2 ? 0.32 : 0.12, 0.2, 0.06 + i * 0.075)); },
  leave: T => { [784, 587, 440].forEach((f, i) => T(f, i === 2 ? 0.2 : 0.1, { to: f * 0.94, v: 0.2, at: i * 0.085 })); },
  // 流程（倒數和開始用 G 大調的音，直接接上比賽音樂）
  count: T => { T(587, 0.2, { v: 0.3, sus: 0.7 }); T(1175, 0.16, { type: 'sine', v: 0.1 }); T(294, 0.14, { type: 'sine', v: 0.2 }); },
  go: (T, Z, B) => { T(1175, 0.55, { v: 0.26, sus: 0.7, vib: 8 }); T(2349, 0.4, { type: 'sine', v: 0.06 }); horn(T, 392, 0.09, 0, 0.09); for (const f of [392, 494, 587, 784]) horn(T, f, 0.42, 0.11, 0.07); B(1568, 0.5, 0.12, 0.11); thud(T, Z, 170, 0.8); },
  whistle: (T, Z) => { for (const [at, d] of [[0, 0.16], [0.22, 0.62]]) { for (const f of [2050, 2170]) T(f, d, { type: 'sine', v: 0.11, at, sus: 0.9, a: 0.012, trill: 1 }); Z(d, { f: 2300, q: 4, v: 0.1, at, a: 0.015 }); } },
  tick: (T, Z, B) => { B(1397, 0.16, 0.26); T(698, 0.06, { v: 0.2 }); Z(0.015, { f: 3600, v: 0.1 }); },
  gold: (T, Z, B) => { Z(0.55, { f: 900, to: 6500, q: 1.4, v: 0.16, a: 0.3 }); [587, 784, 988, 1175, 1568].forEach((f, i) => B(f, 0.3, 0.17, i * 0.07)); for (const f of [784, 988, 1175]) horn(T, f, 0.6, 0.38, 0.045); [1976, 2349, 3136].forEach((f, i) => B(f, 0.5, 0.07, 0.42 + i * 0.09)); },
  win: (T, Z, B) => { [[523, 0, 0.1], [523, 0.13, 0.1], [659, 0.26, 0.1], [784, 0.39, 0.22], [698, 0.63, 0.1], [784, 0.76, 0.1], [1047, 0.89, 0.6]].forEach(([f, at, d], i) => { horn(T, f, d, at, 0.085); horn(T, [330, 330, 392, 523, 440, 523, 659][i], d, at, 0.06); if (i > 5) { horn(T, 392, d, at, 0.05); B(2093, 0.55, 0.1, at); } }); thud(T, Z, 150, 0.6); thud(T, Z, 150, 0.6, 0.39); thud(T, Z, 180, 0.75, 0.89); Z(0.6, { ft: 'highpass', f: 4500, v: 0.09, at: 0.89 }); },
  clap: (T, Z) => { for (let i = 0; i < 46; i++) { const at = Math.random() ** 1.25 * 1.35; Z(0.035, { f: 1000 + Math.random() * 1400, q: 1.6, v: (0.12 + Math.random() * 0.1) * (1 - at / 2), at, a: 0.002 }); } },
  drum: (T, Z) => { T(165, 0.32, { type: 'sine', to: 72, v: 0.6, a: 0.004 }); T(330, 0.08, { to: 165, v: 0.18, a: 0.003 }); Z(0.05, { f: 800, v: 0.2 }); },
  boost: (T, Z) => { Z(0.5, { f: 450, to: 3400, q: 1.3, v: 0.4, a: 0.16 }); T(262, 0.42, { to: 1047, v: 0.16, a: 0.05 }); T(393, 0.42, { type: 'sine', to: 1571, v: 0.1, a: 0.08 }); },
  medal: (T, Z, B) => { thud(T, Z, 190, 0.4); [1047, 1319, 1568, 2093].forEach((f, i) => B(f, 0.75 - i * 0.05, 0.17, 0.03 + i * 0.045)); T(523, 0.5, { v: 0.12, at: 0.03 }); },
  // 金幣與道具
  coin: (T, Z, B) => { T(880, 0.055, { v: 0.2, a: 0.003 }); T(1760, 0.03, { type: 'sine', v: 0.06, a: 0.002 }); T(1319, 0.1, { v: 0.2, at: 0.042, a: 0.003 }); T(2637, 0.07, { type: 'sine', v: 0.07, at: 0.042, a: 0.003 }); },
  coin5: (T, Z, B) => { [880, 1109, 1319].forEach((f, i) => B(f, 0.12, 0.2, i * 0.048)); B(1760, 0.42, 0.24, 0.144); T(440, 0.12, { v: 0.12 }); [2217, 2637, 3520].forEach((f, i) => T(f, 0.2, { type: 'sine', v: 0.05, at: 0.2 + i * 0.055 })); },
  drop: (T, Z) => { Z(0.1, { f: 900, to: 2200, v: 0.18 }); [[1760, 0.01], [1480, 0.06], [1568, 0.115], [1175, 0.18], [1319, 0.25], [988, 0.33]].forEach(([f, at], i) => { T(f, 0.075, { v: 0.17 - i * 0.015, at, a: 0.002 }); T(f * 2.01, 0.05, { type: 'sine', v: 0.05, at, a: 0.002 }); }); },
  item: (T, Z, B) => { T(420, 0.07, { type: 'sine', to: 1300, v: 0.4, a: 0.003 }); Z(0.03, { f: 3000, v: 0.2 }); [784, 988, 1175, 1568].forEach((f, i) => B(f, i === 3 ? 0.32 : 0.12, 0.17, 0.06 + i * 0.05)); },
  roulette: (T, Z) => { T(988, 0.045, { v: 0.24, a: 0.002 }); T(1976, 0.025, { type: 'sine', v: 0.1, a: 0.002 }); Z(0.012, { f: 3000, v: 0.12, a: 0.002 }); },
  cookie: (T, Z) => { [[0, 1900, 0.5], [0.04, 2700, 0.4], [0.085, 1500, 0.45]].forEach(([at, f, v]) => { Z(0.035, { f, q: 1.1, v, at, a: 0.002 }); T(f / 7, 0.03, { v: 0.16, at, a: 0.002 }); }); Z(0.36, { f: 500, to: 3600, q: 1.3, v: 0.32, at: 0.14, a: 0.12 }); T(330, 0.3, { to: 1047, v: 0.2, at: 0.14, a: 0.03 }); },
  jelly: (T, Z) => { T(208, 0.55, { bend: BEND.duang, v: 0.42, a: 0.005, lp: 2600, lp2: 700 }); T(416, 0.42, { type: 'sine', bend: BEND.duang, v: 0.18, a: 0.005 }); T(624, 0.2, { type: 'sine', bend: [1, 0.72, 1.3, 0.9], v: 0.1 }); T(120, 0.08, { type: 'sine', to: 260, v: 0.35, a: 0.004 }); },
  yarn: (T, Z) => { Z(0.18, { f: 600, to: 2600, q: 1.5, v: 0.34, a: 0.05 }); T(420, 0.13, { to: 760, v: 0.18 }); for (let i = 0; i < 6; i++) { const at = 0.17 + i * 0.062, v = 1 - i * 0.13; T(250 + (i % 2) * 70, 0.055, { type: 'sine', to: 170, v: 0.36 * v, at, a: 0.004 }); Z(0.03, { ft: 'lowpass', f: 900, v: 0.16 * v, at }); } },
  gum: (T, Z) => { T(230, 0.36, { type: 'sine', bend: [1, 1.18, 1.1, 1.5, 1.42, 2, 1.92, 2.9], v: 0.32, a: 0.03, sus: 0.95 }); T(460, 0.36, { bend: [1, 1.18, 1.1, 1.5, 1.42, 2, 1.92, 2.9], v: 0.07, a: 0.05, sus: 1 }); Z(0.34, { f: 700, to: 1900, q: 2, v: 0.1, a: 0.1 }); T(840, 0.16, { type: 'sine', to: 1180, v: 0.26, at: 0.37 }); },
  magnet: T => { for (const x of [-14, 14]) T(147, 0.6, { type: 'sawtooth', to: 294, v: 0.16, a: 0.06, lp: 700, lp2: 1500, det: x, sus: 0.8, trill: 1 }); T(294, 0.6, { type: 'sine', to: 588, v: 0.22, a: 0.06, sus: 0.8, trill: 1 }); T(588, 0.5, { type: 'sine', to: 1176, v: 0.08, at: 0.08, a: 0.1, trill: 1 }); },
  popper: (T, Z) => { thud(T, Z, 210, 0.7); T(1397, 0.13, { v: 0.24, at: 0.09, sus: 0.7, a: 0.004 }); T(2794, 0.09, { type: 'sine', v: 0.06, at: 0.09 }); },
  cloud: (T, Z) => { Z(1.1, { ft: 'lowpass', f: 800, to: 240, q: 0.7, v: 0.5, a: 0.12 }); [[0.05, 1], [0.26, 0.7], [0.4, 0.85], [0.68, 0.5]].forEach(([at, v]) => { Z(0.26, { ft: 'lowpass', f: 620, to: 200, v: 0.6 * v, at, a: 0.03 }); T(130, 0.24, { to: 78, v: 0.32 * v, at, a: 0.02 }); T(260, 0.2, { to: 150, v: 0.16 * v, at, a: 0.02 }); }); },
  rainbow: (T, Z, B) => { [523, 659, 784, 1047, 1319, 1568, 2093, 2637].forEach((f, i) => B(f, i === 7 ? 0.45 : 0.15, 0.2 - i * 0.012, i * 0.05)); [3136, 2637, 3136].forEach((f, i) => T(f, 0.14, { type: 'sine', v: 0.045, at: 0.45 + i * 0.07 })); Z(0.4, { f: 2500, to: 7500, q: 1.5, v: 0.07, a: 0.2 }); },
  gumpop: (T, Z) => { T(330, 0.075, { type: 'sine', to: 1150, v: 0.5, a: 0.003 }); Z(0.03, { f: 2200, v: 0.3, a: 0.002 }); Z(0.2, { f: 1800, to: 700, q: 1, v: 0.1, at: 0.07, a: 0.02 }); T(700, 0.2, { type: 'sine', bend: [1, 0.85, 0.9, 0.55], v: 0.16, at: 0.09 }); },
  boom: (T, Z, B) => { T(190, 0.6, { type: 'sine', to: 48, v: 0.7, a: 0.004 }); T(285, 0.22, { to: 80, v: 0.3, a: 0.003 }); Z(0.75, { ft: 'lowpass', f: 1500, to: 130, v: 0.75, a: 0.004 }); Z(0.05, { f: 1800, v: 0.35, a: 0.002 }); T(196, 0.5, { bend: BEND.duang, v: 0.12, at: 0.16, a: 0.03, lp: 1500 }); [1568, 1319, 1760, 1175, 1397, 988].forEach((f, i) => T(f, 0.09, { type: 'sine', v: 0.055, at: 0.3 + i * 0.095, a: 0.003 })); Z(0.8, { ft: 'highpass', f: 4000, v: 0.035, at: 0.15, a: 0.15 }); },
  zap: (T, Z) => { const j = [1, 1.5, 0.95, 1.4, 1, 1.55, 0.9, 1.45, 1, 1.35, 0.9, 1.3, 0.8]; T(196, 0.42, { type: 'square', bend: j, v: 0.17, lp: 2000, lp2: 1100, sus: 0.8 }); T(392, 0.42, { bend: j, v: 0.14, sus: 0.8 }); for (let i = 0; i < 9; i++) Z(0.03, { f: 3000 + (i % 3) * 600, q: 1.5, v: 0.14, at: i * 0.045, a: 0.003 }); T(880, 0.2, { type: 'sine', to: 260, v: 0.24, at: 0.4 }); },
  bounce: (T, Z) => { T(260, 0.16, { bend: [1, 1.7, 1.35, 1.55], v: 0.34, a: 0.004 }); T(170, 0.08, { type: 'sine', to: 90, v: 0.35, a: 0.004 }); Z(0.03, { ft: 'lowpass', f: 900, v: 0.2 }); },
  // 動作
  dash: (T, Z) => { Z(0.22, { f: 550, to: 2600, q: 1.3, v: 0.36, a: 0.05 }); T(260, 0.17, { type: 'sine', to: 640, v: 0.22, a: 0.02 }); },
  bump: (T, Z) => { thud(T, Z, 230, 1); T(880, 0.15, { type: 'sine', bend: BEND.squeak, v: 0.15, at: 0.045 }); T(1760, 0.12, { type: 'sine', bend: BEND.squeak, v: 0.04, at: 0.045 }); },
  clash: (T, Z) => { thud(T, Z, 280, 0.9); T(415, 0.1, { to: 260, v: 0.24, a: 0.003 }); T(300, 0.28, { bend: [1, 1.9, 1.5, 2.3, 1.95, 2.5], v: 0.24, at: 0.05, a: 0.01 }); T(622, 0.12, { type: 'sine', v: 0.1, a: 0.003 }); },
  jump: T => { T(290, 0.16, { to: 740, v: 0.26, a: 0.008 }); T(580, 0.12, { type: 'sine', to: 1480, v: 0.07 }); },
  land: (T, Z) => { T(190, 0.09, { type: 'sine', to: 95, v: 0.36, a: 0.004 }); Z(0.05, { ft: 'lowpass', f: 800, v: 0.22 }); },
  slip: (T, Z) => { T(520, 0.4, { type: 'sine', bend: [1, 1.7, 2.5, 2.7, 2.1, 1.3, 0.75], v: 0.26, a: 0.015, sus: 0.9, vib: 25 }); T(1040, 0.38, { type: 'sine', bend: [1, 1.7, 2.5, 2.7, 2.1, 1.3, 0.75], v: 0.045, a: 0.02 }); Z(0.09, { f: 1300, q: 0.7, v: 0.5, at: 0.4, a: 0.002 }); thud(T, Z, 200, 0.8, 0.4); },
  splash: (T, Z) => { T(240, 0.1, { type: 'sine', to: 760, v: 0.42, a: 0.005 }); Z(0.42, { f: 2600, to: 650, q: 0.6, v: 0.42, at: 0.05, a: 0.02 }); [[0.24, 420], [0.33, 560], [0.41, 480], [0.5, 700]].forEach(([at, f], i) => T(f, 0.065, { type: 'sine', to: f * 1.8, v: 0.2 - i * 0.03, at, a: 0.006 })); },
  respawn: (T, Z, B) => { Z(0.22, { f: 700, to: 3000, q: 1.4, v: 0.14, a: 0.08 }); [392, 587, 784, 1175].forEach((f, i) => B(f, i === 3 ? 0.34 : 0.13, 0.19, 0.04 + i * 0.06)); },
  bonk: (T, Z) => { T(560, 0.14, { to: 410, v: 0.4, a: 0.003 }); T(840, 0.05, { type: 'sine', v: 0.18, a: 0.002 }); T(205, 0.18, { type: 'sine', to: 120, v: 0.4, a: 0.004 }); Z(0.02, { f: 1600, v: 0.25, a: 0.002 }); T(330, 0.36, { type: 'sine', bend: BEND.duang, v: 0.16, at: 0.09 }); },
  hop: (T, Z, B) => { T(440, 0.1, { to: 880, v: 0.2 }); B(1319, 0.2, 0.16, 0.07); },
  crown: (T, Z, B) => { [[587, 0], [784, 0.08], [988, 0.16], [1175, 0.24]].forEach(([f, at], i) => { const d = i === 3 ? 0.42 : 0.1; horn(T, f, d, at, 0.06); B(f * 2, d + 0.08, 0.09, at); }); horn(T, 784, 0.4, 0.24, 0.045); },
  crownloss: (T, Z) => { [[784, 0, 0.13], [659, 0.14, 0.13], [523, 0.28, 0.3]].forEach(([f, at, d]) => { T(f, d, { bend: [1, 1, 0.88], v: 0.24, at, sus: 0.8, vib: 20 }); T(f / 2, d, { type: 'square', bend: [1, 1, 0.88], v: 0.06, at, lp: 900 }); }); [[1865, 0.05], [1661, 0.21], [1976, 0.33]].forEach(([f, at]) => T(f, 0.08, { type: 'sine', v: 0.07, at, a: 0.002 })); },
  tock: (T, Z) => { T(784, 0.04, { to: 700, v: 0.3, a: 0.002 }); T(1890, 0.02, { type: 'sine', v: 0.1, a: 0.002 }); Z(0.012, { f: 2400, v: 0.14, a: 0.002 }); },
  pop: (T, Z) => { Z(0.07, { f: 1500, q: 0.5, v: 0.75, a: 0.002 }); T(620, 0.1, { type: 'sine', to: 150, v: 0.5, a: 0.003 }); T(1300, 0.24, { type: 'sine', bend: [1, 0.8, 0.95, 0.65, 0.75, 0.42], v: 0.1, at: 0.07 }); },
  paint: T => { T(523, 0.075, { type: 'sine', v: 0.2, a: 0.004 }); T(1046, 0.045, { v: 0.05, a: 0.003 }); },
  // 寶箱與新道具
  chest: (T, Z, B) => { Z(0.03, { f: 1100, q: 1.2, v: 0.35, a: 0.002 }); T(240, 0.06, { to: 170, v: 0.3, a: 0.003 }); T(330, 0.15, { type: 'sine', bend: [1, 1.12, 1.35, 1.9, 2.6], v: 0.24, at: 0.05 }); B(784, 0.12, 0.2, 0.18); B(1175, 0.3, 0.2, 0.25); },
  chestgold: (T, Z, B) => { Z(0.03, { f: 1300, q: 1.2, v: 0.25, a: 0.002 }); [[698, 0.03, 0.07], [698, 0.13, 0.07], [880, 0.23, 0.08], [1047, 0.33, 0.5]].forEach(([f, at, d], i) => { horn(T, f, d, at, 0.075); horn(T, [523, 523, 698, 880][i], d, at, 0.05); if (i === 3) horn(T, 698, d, at, 0.045); }); thud(T, Z, 175, 0.6, 0.33); [1397, 1760, 2093, 2794].forEach((f, i) => B(f, 0.42, 0.11, 0.36 + i * 0.065)); Z(0.5, { f: 3000, to: 8000, q: 1.4, v: 0.07, at: 0.33, a: 0.2 }); },
  throw: (T, Z) => { Z(0.2, { f: 700, to: 2300, q: 1.6, v: 0.34, a: 0.05 }); T(370, 0.2, { type: 'sine', bend: [1, 1.7, 2.1, 1.9], v: 0.22, a: 0.015 }); },
  sploosh: (T, Z) => { T(420, 0.12, { type: 'sine', to: 130, v: 0.5, a: 0.003 }); Z(0.05, { f: 1100, q: 0.6, v: 0.5, a: 0.002 }); Z(0.5, { f: 1900, to: 500, q: 0.5, v: 0.5, at: 0.02, a: 0.015 }); [[0.16, 380], [0.23, 620], [0.29, 460], [0.37, 780], [0.45, 560]].forEach(([at, f], i) => T(f, 0.06, { type: 'sine', to: f * 1.9, v: 0.22 - i * 0.03, at, a: 0.005 })); },
  pie: (T, Z) => { Z(0.08, { f: 1000, q: 0.5, v: 0.6, a: 0.002 }); thud(T, Z, 220, 0.9); Z(0.24, { ft: 'lowpass', f: 1500, to: 300, q: 2, v: 0.35, at: 0.05, a: 0.03 }); T(300, 0.3, { bend: [1, 0.7, 0.95, 0.6, 0.8, 0.5], v: 0.2, at: 0.08, a: 0.02, lp: 1200 }); },
  hand: (T, Z) => { T(300, 0.26, { type: 'sine', bend: [1, 1.25, 1.9, 2.8, 3.3], v: 0.28, a: 0.01, sus: 0.9, vib: 30 }); T(600, 0.24, { bend: [1, 1.25, 1.9, 2.8, 3.3], v: 0.05, a: 0.02 }); T(520, 0.07, { type: 'sine', to: 210, v: 0.45, at: 0.26, a: 0.003 }); Z(0.035, { f: 1500, v: 0.35, at: 0.26, a: 0.002 }); },
  steal: (T, Z, B) => { Z(0.12, { f: 2400, to: 900, q: 1.5, v: 0.25, a: 0.03 }); [1319, 1175, 1480, 1760].forEach((f, i) => B(f, i === 3 ? 0.26 : 0.07, 0.19, 0.06 + i * 0.055)); },
  giant: (T, Z) => { const b = [1, 1.25, 1.15, 1.6, 1.45, 2.05, 1.9, 2.7]; T(110, 0.55, { type: 'sawtooth', bend: b, v: 0.2, a: 0.03, sus: 0.95, lp: 700, lp2: 2000 }); T(220, 0.55, { bend: b, v: 0.24, a: 0.03, sus: 0.95 }); thud(T, Z, 150, 1.2, 0.56); horn(T, 294, 0.26, 0.56, 0.08); horn(T, 440, 0.26, 0.56, 0.06); },
  x2: (T, Z, B) => { for (const at of [0, 0.17]) { B(at ? 1319 : 988, 0.1, 0.19, at); B(at ? 1976 : 1480, at ? 0.38 : 0.1, 0.19, at + 0.065); } },
  jackpot: (T, Z, B) => { T(160, 0.22, { type: 'sine', to: 640, v: 0.14, a: 0.01 }); [784, 988, 1175, 1319, 1568, 1319, 1568, 1976, 2349].forEach((f, i) => B(f, i === 8 ? 0.42 : 0.1, 0.17, 0.09 + i * 0.062)); for (let i = 0; i < 9; i++) T([2637, 2349, 3136][i % 3], 0.06, { type: 'sine', v: 0.05, at: 0.3 + i * 0.07, a: 0.002 }); Z(0.7, { f: 2200, to: 6500, q: 1.3, v: 0.08, at: 0.05, a: 0.35 }); },
  // 玩具武器
  pickup: (T, Z, B) => { Z(0.02, { f: 2000, v: 0.25, a: 0.002 }); T(392, 0.07, { to: 587, v: 0.26, a: 0.004 }); B(880, 0.22, 0.2, 0.07); T(587, 0.12, { v: 0.12, at: 0.07 }); },
  hammer: (T, Z) => { thud(T, Z, 210, 0.45); const b = [1, 1.75, 1.9, 1.3, 0.8]; T(780, 0.17, { type: 'sine', bend: b, v: 0.32, at: 0.02, a: 0.008, sus: 0.8 }); T(1560, 0.15, { type: 'sine', bend: b, v: 0.07, at: 0.02, a: 0.01 }); Z(0.12, { f: 1700, q: 2, v: 0.12, at: 0.02, a: 0.02 }); T(620, 0.1, { type: 'sine', bend: [1, 1.5, 1.7], v: 0.12, at: 0.21, a: 0.02 }); }, // 壓下去「啾」，彈回來再小小一聲
  swish: (T, Z) => { Z(0.18, { f: 800, to: 2000, q: 1.8, v: 0.3, a: 0.07 }); T(330, 0.14, { type: 'sine', to: 250, v: 0.06, a: 0.05 }); },
  squirt: (T, Z) => { Z(0.26, { f: 2100, to: 1500, q: 1, v: 0.3, a: 0.02, sus: 0.6 }); T(620, 0.24, { type: 'sine', bend: [1, 1.5, 1.35, 1.5, 1.2, 0.9], v: 0.14, a: 0.01, sus: 0.7 }); },
  glove: (T, Z) => { thud(T, Z, 200, 1.1); const b = [1, 1.5, 0.9, 1.38, 0.94, 1.28, 0.97, 1.18, 1, 1.1, 1]; T(247, 0.62, { bend: b, v: 0.3, at: 0.03, a: 0.006, lp: 2600, lp2: 900 }); T(494, 0.5, { type: 'sine', bend: b, v: 0.14, at: 0.03, a: 0.006 }); },
  empty: (T, Z) => { Z(0.18, { f: 1300, to: 500, q: 0.8, v: 0.3, a: 0.01 }); T(587, 0.24, { type: 'sine', bend: [1, 0.85, 0.9, 0.55], v: 0.24, at: 0.02 }); },
  // 卡丁車。大小：nitro（長、低頻一踹再一路往上衝）＞ turbo ＞ pad
  nitro: (T, Z, B) => { T(170, 0.3, { type: 'sine', to: 55, v: 0.6, a: 0.004 }); Z(1.05, { f: 380, to: 3200, q: 0.8, v: 0.6, a: 0.12, sus: 0.45 }); Z(0.6, { ft: 'lowpass', f: 900, to: 250, v: 0.4, a: 0.02 }); for (const x of [-9, 9]) T(131, 0.95, { type: 'sawtooth', bend: [1, 1.7, 2.4, 2.9, 3.2, 3.3], v: 0.16, a: 0.03, sus: 0.6, lp: 900, lp2: 2600, det: x }); T(262, 0.95, { bend: [1, 1.7, 2.4, 2.9, 3.2, 3.3], v: 0.2, a: 0.03, sus: 0.6 }); [1175, 1480, 1760].forEach((f, i) => B(f, 0.3, 0.08, 0.1 + i * 0.07)); },
  turbo: (T, Z) => { Z(0.42, { f: 600, to: 2900, q: 1, v: 0.45, a: 0.04, sus: 0.4 }); T(220, 0.36, { bend: [1, 1.8, 2.4, 2.7], v: 0.26, a: 0.012 }); T(140, 0.12, { type: 'sine', to: 70, v: 0.35, a: 0.004 }); },
  pad: (T, Z) => { [440, 587, 880].forEach((f, i) => T(f, 0.1, { to: f * 1.25, v: 0.2, at: i * 0.055, a: 0.005 })); Z(0.24, { f: 900, to: 3000, q: 1.5, v: 0.16, a: 0.08 }); },
  drift: (T, Z) => { const k = 0.94 + Math.random() * 0.12; Z(0.34, { f: 1150 * k, to: 1000 * k, q: 2.2, v: 0.4, win: 1 }); Z(0.34, { f: 420, q: 0.8, v: 0.2, win: 1 }); T(760 * k, 0.34, { to: 720 * k, v: 0.045, win: 1, vib: 30 }); }, // 圓弧淡入淡出：每 0.15 秒疊一次剛好接成連續的輪胎聲
  scrape: (T, Z) => { Z(0.24, { f: 1500, to: 800, q: 1.4, v: 0.32, a: 0.015, sus: 0.4 }); thud(T, Z, 180, 0.5); for (let i = 0; i < 5; i++) { T(360 + (i % 2) * 90, 0.04, { to: 260, v: 0.18 - i * 0.025, at: 0.01 + i * 0.043, a: 0.003 }); } },
  spin: (T, Z) => { const b = [1.5, 2.1, 1.35, 1.9, 1.15, 1.6, 0.95, 1.3, 0.75, 0.9, 0.55]; T(400, 0.8, { type: 'sine', bend: b, v: 0.28, a: 0.02, sus: 0.7 }); T(800, 0.7, { bend: b, v: 0.04, a: 0.02 }); Z(0.45, { f: 1200, to: 700, q: 2, v: 0.22, a: 0.03, sus: 0.4 }); },
  cone: (T, Z) => { T(480, 0.1, { to: 330, v: 0.36, a: 0.003 }); T(960, 0.04, { type: 'sine', v: 0.12, a: 0.002 }); Z(0.03, { f: 1200, v: 0.3, a: 0.002 }); [[0.13, 560], [0.23, 500], [0.3, 590]].forEach(([at, f], i) => { T(f, 0.055, { to: f * 0.75, v: 0.2 - i * 0.05, at, a: 0.003 }); }); },
  lap: (T, Z, B) => { Z(0.25, { f: 800, to: 2600, q: 1.5, v: 0.12, a: 0.1 }); B(880, 0.12, 0.2); B(1175, 0.12, 0.2, 0.09); B(1480, 0.42, 0.2, 0.18); horn(T, 587, 0.3, 0.18, 0.05); horn(T, 740, 0.3, 0.18, 0.04); },
  tow: (T, Z, B) => { T(262, 0.55, { type: 'sine', bend: [1, 1.3, 1.22, 1.65, 1.55, 2.1, 2, 2.6], v: 0.28, a: 0.03, sus: 0.85 }); T(524, 0.5, { bend: [1, 1.3, 1.22, 1.65, 1.55, 2.1, 2, 2.6], v: 0.05, a: 0.03 }); Z(0.02, { f: 2000, v: 0.2, a: 0.002 }); B(1175, 0.12, 0.15, 0.55); B(1568, 0.28, 0.15, 0.63); },
  revv: (T, Z) => { const b = [1, 1.35, 2.3, 2.5, 1.7, 1.35, 1.9, 2.7, 2.9, 1.9, 1.2]; for (const x of [-10, 10]) T(82, 0.85, { type: 'sawtooth', bend: b, v: 0.24, a: 0.03, sus: 0.6, det: x, lp: 1000, trill: 1 }); T(164, 0.85, { bend: b, v: 0.24, a: 0.03, sus: 0.6, trill: 1 }); Z(0.8, { f: 500, to: 900, q: 0.8, v: 0.12, a: 0.1, sus: 0.5 }); },
  // 闖關
  gate: (T, Z, B) => { [784, 988, 1319].forEach((f, i) => B(f, 0.1, 0.19, i * 0.065)); B(1568, 0.45, 0.2, 0.195); T(784, 0.36, { v: 0.12, at: 0.195 }); T(988, 0.36, { v: 0.1, at: 0.195 }); thud(T, Z, 200, 0.4, 0.195); },
  munch: (T, Z) => { [[0, 1], [0.075, 0.8]].forEach(([at, v]) => { Z(0.045, { f: 1700, q: 0.9, v: 0.42 * v, at, a: 0.003 }); T(at ? 494 : 392, 0.06, { to: at ? 740 : 494, v: 0.24 * v, at, a: 0.004 }); }); },
  grow: (T, Z, B) => { const b = [1, 1.3, 1.2, 1.65, 1.5, 2.2]; T(294, 0.36, { bend: b, v: 0.26, a: 0.015, sus: 0.9 }); T(147, 0.36, { type: 'sine', bend: b, v: 0.2, a: 0.015, sus: 0.9 }); B(1175, 0.22, 0.12, 0.33); },
  shrink: T => { const b = [2.6, 1.9, 2.1, 1.45, 1.6, 1, 1.12, 0.8]; T(294, 0.46, { bend: b, v: 0.26, a: 0.01, sus: 0.7 }); T(588, 0.4, { type: 'sine', bend: b, v: 0.07, a: 0.01 }); },
  boing: (T, Z) => { T(110, 0.1, { type: 'sine', to: 75, v: 0.4, a: 0.004 }); const b = [1, 2, 1.55, 2.35, 1.85, 2.65, 2.2, 2.85, 2.55, 2.9]; T(196, 0.5, { bend: b, v: 0.34, at: 0.02, a: 0.008 }); T(392, 0.4, { type: 'sine', bend: b, v: 0.12, at: 0.02, a: 0.008 }); },
  thud: (T, Z) => { thud(T, Z, 170, 1.1); Z(0.09, { ft: 'lowpass', f: 1100, to: 300, v: 0.35, a: 0.003 }); T(300, 0.14, { bend: [1, 0.75, 0.9, 0.6], v: 0.14, at: 0.05 }); },
  stage: (T, Z, B) => { [0, 0.07, 0.14].forEach((at, i) => { Z(0.05, { f: 1900, q: 0.7, v: 0.16 + i * 0.05, at, a: 0.002 }); }); thud(T, Z, 160, 0.8, 0.22); [[440, 587, 0.22, 0.12], [587, 880, 0.38, 0.4]].forEach(([a, b, at, d]) => { horn(T, a, d, at, 0.07); horn(T, b, d, at, 0.08); }); B(1760, 0.4, 0.1, 0.38); },
  // 水球迷宮
  place: (T, Z) => { T(300, 0.09, { type: 'sine', bend: [1, 0.7, 1.3], v: 0.34, a: 0.005 }); T(380, 0.1, { type: 'sine', bend: [1, 0.75, 1.7], v: 0.3, at: 0.085, a: 0.006 }); Z(0.1, { ft: 'lowpass', f: 900, to: 400, v: 0.16, a: 0.01 }); },
  burst: (T, Z, B, c = 0) => { const k = 0.9 + Math.random() * 0.25; T(640 * k, 0.075, { type: 'sine', to: 170 * k, v: 0.46, a: 0.005 }); Z(0.04, { f: 1700 * k, q: 0.6, v: 0.36, a: 0.004 }); Z(c ? 0.13 : 0.3, { f: 2500 * k, to: 700, q: 0.7, v: c ? 0.24 : 0.34, at: 0.02, a: 0.012 }); T(520 * k, 0.06, { type: 'sine', to: 980 * k, v: 0.16, at: 0.09 + Math.random() * 0.03, a: 0.005 }); if (!c) T(430 * k, 0.07, { type: 'sine', to: 760 * k, v: 0.12, at: 0.18, a: 0.006 }); }, // c 是連環爆的第幾顆：第二顆起水聲縮短，每一聲「啪」才分得開
  crate: (T, Z, B) => { [[0, 1300, 0.45], [0.035, 2100, 0.3], [0.08, 950, 0.32]].forEach(([at, f, v]) => { Z(0.04, { f, q: 1.1, v, at, a: 0.002 }); T(f / 5, 0.045, { to: f / 7, v: v * 0.6, at, a: 0.002 }); }); B(1760, 0.14, 0.08, 0.1); B(2217, 0.2, 0.08, 0.15); },
  power: (T, Z, B) => { T(330, 0.16, { type: 'sine', to: 660, v: 0.16, a: 0.01 }); [[659, 0], [880, 0.07], [1319, 0.14]].forEach(([f, at], i) => { B(f, i === 2 ? 0.34 : 0.1, 0.2, at); T(f / 2, i === 2 ? 0.22 : 0.08, { type: 'square', v: 0.05, at, lp: 1800 }); }); },
  trap: (T, Z) => { T(260, 0.07, { type: 'sine', to: 900, v: 0.5, a: 0.003 }); Z(0.03, { f: 1600, v: 0.2, a: 0.002 }); const b = [1, 0.85, 1.1, 1.35, 1.7, 2.1, 2.5]; T(370, 0.6, { type: 'sine', bend: b, v: 0.28, at: 0.09, a: 0.05, sus: 0.6, vib: 45 }); T(740, 0.5, { bend: b, v: 0.045, at: 0.1, a: 0.06, sus: 0.6, vib: 45 }); },
  bubblepop: (T, Z, B) => { T(460, 0.06, { type: 'sine', to: 1500, v: 0.5, a: 0.002 }); Z(0.025, { f: 2600, v: 0.28, a: 0.002 }); [[0.07, 900], [0.12, 1250], [0.17, 1050]].forEach(([at, f], i) => T(f, 0.05, { type: 'sine', to: f * 1.5, v: 0.17 - i * 0.04, at, a: 0.004 })); },
  airdrop: (T, Z) => { T(1500, 0.36, { type: 'sine', to: 480, v: 0.2, a: 0.04, sus: 0.9, vib: 18 }); Z(0.34, { f: 2200, to: 800, q: 1.8, v: 0.12, a: 0.08 }); thud(T, Z, 210, 1.1, 0.37); T(330, 0.1, { to: 240, v: 0.16, at: 0.37, a: 0.003 }); },
  // 水果地板
  call: (T, Z, B) => { B(1319, 0.22, 0.24); B(1047, 0.26, 0.24, 0.16); for (const f of [523, 784, 1047]) horn(T, f, 0.3, 0.34, 0.055); B(1568, 0.4, 0.24, 0.34); thud(T, Z, 180, 0.45, 0.34); },
  shake: (T, Z) => { Z(0.8, { ft: 'lowpass', f: 380, to: 620, v: 0.4, a: 0.15, sus: 1 }); for (let i = 0; i < 12; i++) { const at = 0.02 + i * 0.062, v = 0.5 + i * 0.045; T(i % 2 ? 118 : 98, 0.075, { to: i % 2 ? 90 : 76, v: 0.42 * v, at, a: 0.006 }); T(i % 2 ? 290 : 245, 0.04, { to: 200, v: 0.12 * v, at, a: 0.003 }); } },
  sink: (T, Z) => { T(200, 0.45, { type: 'sine', to: 48, v: 0.65, a: 0.004 }); T(420, 0.42, { to: 105, v: 0.2, a: 0.01 }); Z(0.07, { f: 900, q: 0.5, v: 0.5, a: 0.002 }); Z(1.05, { f: 1700, to: 420, q: 0.45, v: 0.62, at: 0.05, a: 0.05, sus: 0.3 }); Z(0.7, { f: 3400, to: 1500, q: 0.6, v: 0.26, at: 0.16, a: 0.12 }); [[0.42, 300], [0.53, 420], [0.62, 340], [0.74, 520], [0.86, 400], [0.98, 620]].forEach(([at, f], i) => T(f, 0.08, { type: 'sine', to: f * 1.8, v: 0.22 - i * 0.02, at, a: 0.007 })); },
  rise: (T, Z, B) => { [240, 330, 290, 420, 370, 540, 480, 700].forEach((f, i) => T(f, 0.075, { type: 'sine', to: f * 1.7, v: 0.3 - i * 0.012, at: i * 0.06, a: 0.007 })); Z(0.6, { f: 500, to: 2200, q: 0.8, v: 0.26, a: 0.35 }); Z(0.2, { f: 2400, to: 1300, q: 0.8, v: 0.2, at: 0.5, a: 0.02 }); },
  safe: (T, Z, B) => { B(1175, 0.09, 0.2); B(1568, 0.26, 0.22, 0.07); },
  cards: (T, Z) => { for (let i = 0; i < 5; i++) { const at = i * 0.07; Z(0.06, { f: 1500 + i * 180, to: 2700 + i * 180, q: 1, v: 0.3, at, a: 0.03 }); T(420 + i * 45, 0.028, { to: 330 + i * 45, v: 0.16, at: at + 0.045, a: 0.002 }); } }, // 蓋牌「刷刷刷」。規格寫 flip，但那是選單換選項的聲音，所以另取名字
  // 彈珠足球
  kick: (T, Z) => { T(250, 0.2, { type: 'sine', to: 88, v: 0.6, a: 0.003 }); T(430, 0.1, { bend: [1, 0.7, 0.85], v: 0.24, a: 0.003 }); Z(0.05, { f: 1000, q: 0.6, v: 0.4, a: 0.002 }); Z(0.16, { f: 700, to: 1800, q: 1.3, v: 0.12, at: 0.03, a: 0.03 }); },
  rim: (T, Z) => { T(175, 0.17, { bend: [1, 1.35, 1.1, 1.2], v: 0.36, a: 0.004 }); T(350, 0.08, { type: 'sine', to: 270, v: 0.16, a: 0.003 }); Z(0.03, { ft: 'lowpass', f: 700, v: 0.22, a: 0.002 }); },
  goal: (T, Z, B) => {
    thud(T, Z, 165, 0.7); [[587, 0, 0.09], [784, 0.11, 0.09], [988, 0.22, 0.5]].forEach(([f, at, d], i) => { horn(T, f, d, at, 0.085); horn(T, [392, 587, 784][i], d, at, 0.06); if (i === 2) { horn(T, 587, d, at, 0.05); B(1976, 0.5, 0.1, at); } }); thud(T, Z, 180, 0.7, 0.22);
    [[330, 0], [392, 0.03], [440, 0.07], [523, 0.02], [587, 0.1], [698, 0.06]].forEach(([f, x], i) => T(f, 1.05 - x, { type: 'sawtooth', bend: [1, 1.25, 1.42, 1.48, 1.42, 1.2], v: 0.05, at: 0.24 + x, a: 0.18, sus: 0.7, lp: 1500, lp2: 1000, vib: 25 + i * 6, det: i * 17 - 40 })); /* 一群人「喔～」往上喊 */
    Z(1.15, { f: 900, to: 1300, q: 0.9, v: 0.3, at: 0.2, a: 0.25, sus: 0.6 }); for (let i = 0; i < 16; i++) Z(0.035, { f: 1100 + Math.random() * 1200, q: 1.5, v: 0.14, at: 0.45 + Math.random() * 0.75, a: 0.002 });
  },
  owngoal: (T, Z) => { [[415, 0, 0.15, [1, 1, 0.93]], [349, 0.19, 0.15, [1, 1, 0.93]], [294, 0.38, 0.66, [1, 1.03, 0.97, 1.02, 0.9, 0.82, 0.7, 0.55]]].forEach(([f, at, d, b]) => { for (const x of [-7, 7]) T(f, d, { type: 'sawtooth', bend: b, v: 0.12, at, det: x, a: 0.02, sus: 0.8, lp: 1700, lp2: 700, vib: 20 }); T(f, d, { bend: b, v: 0.2, at, a: 0.02, sus: 0.8, vib: 20 }); }); thud(T, Z, 150, 0.6, 1.04); },
  kickoff: (T, Z) => { for (const f of [2093, 2217]) T(f, 0.34, { type: 'sine', bend: [0.92, 1, 1, 1.04], v: 0.11, sus: 0.9, a: 0.01, trill: 1 }); Z(0.34, { f: 2300, q: 4, v: 0.1, a: 0.012 }); }, // 開球：短短一聲。規格寫 whistle，但那是「時間到」的哨音，所以另取名字
  ballhit: (T, Z) => { Z(0.045, { f: 1300, q: 0.6, v: 0.5, a: 0.002 }); T(320, 0.12, { type: 'sine', to: 130, v: 0.5, a: 0.003 }); T(520, 0.24, { type: 'sine', bend: [1, 1.8, 1.2, 1.6, 1.1], v: 0.2, at: 0.05, a: 0.01 }); },
  // 達摩木頭人。chant 是木魚：乾淨、只有一個音高，不加殘響以外的東西；turn 是「咻、喀！」然後全部停住
  chant: (T, Z) => { T(587, 0.12, { type: 'sine', to: 540, v: 0.42, a: 0.002 }); T(587, 0.05, { to: 550, v: 0.2, a: 0.002 }); T(1560, 0.028, { type: 'sine', v: 0.13, a: 0.002 }); Z(0.012, { f: 1700, q: 1, v: 0.16, a: 0.002 }); },
  turn: (T, Z) => { Z(0.17, { f: 500, to: 2600, q: 1.5, v: 0.32, a: 0.11 }); T(210, 0.17, { type: 'sine', to: 620, v: 0.18, a: 0.08 }); for (const [f, d, v] of [[1245, 0.07, 0.34], [2090, 0.045, 0.2], [3050, 0.03, 0.08]]) T(f, d, { type: 'sine', v, at: 0.18, a: 0.002 }); Z(0.022, { f: 2100, q: 0.8, v: 0.4, at: 0.18, a: 0.002 }); T(150, 0.24, { type: 'sine', to: 70, v: 0.5, at: 0.18, a: 0.004 }); },
  glare: T => { for (const x of [1, 1.06]) T(233 * x, 0.5, { bend: [0.8, 1.15, 1.1, 1.04, 1], v: 0.17, a: 0.05, sus: 0.7, trill: 1, lp: 1500 }); T(1480, 0.36, { type: 'sine', bend: [1, 1.12, 1.06], v: 0.06, at: 0.05, a: 0.05, vib: 60 }); },
  caught: (T, Z) => { T(700, 0.1, { type: 'sine', to: 1500, v: 0.32, a: 0.003 }); Z(0.02, { f: 2000, v: 0.22, a: 0.002 }); T(1250, 0.44, { type: 'sine', bend: [1, 0.72, 0.85, 0.55, 0.62, 0.32], v: 0.28, at: 0.12, a: 0.015, sus: 0.7 }); Z(0.42, { f: 2200, to: 500, q: 1.1, v: 0.26, at: 0.12, a: 0.08 }); },
  touch: (T, Z, B) => { T(196, 0.28, { type: 'sine', bend: [1.7, 1, 1.12, 1.06], v: 0.5, a: 0.003 }); Z(0.03, { f: 900, v: 0.3, a: 0.002 }); [587, 784, 880, 1175].forEach((f, i) => B(f, i === 3 ? 0.4 : 0.12, 0.19, 0.07 + i * 0.065)); T(294, 0.36, { bend: BEND.duang, v: 0.12, at: 0.08 }); },
  // 撈金魚
  scoop: (T, Z) => { Z(0.26, { f: 700, to: 2300, q: 0.8, v: 0.4, a: 0.05 }); T(300, 0.09, { type: 'sine', to: 620, v: 0.28, a: 0.005 }); [[0.13, 760], [0.19, 980], [0.25, 860]].forEach(([at, f], i) => T(f, 0.045, { type: 'sine', to: f * 1.6, v: 0.18 - i * 0.04, at, a: 0.004 })); },
  scoopmiss: (T, Z) => { Z(0.2, { f: 1500, to: 600, q: 0.8, v: 0.28, a: 0.02 }); T(420, 0.12, { type: 'sine', to: 220, v: 0.3, at: 0.03, a: 0.005 }); T(330, 0.09, { type: 'sine', to: 190, v: 0.18, at: 0.17, a: 0.005 }); },
  fishget: (T, Z, B) => { [0, 0.045, 0.085].forEach((at, i) => { Z(0.022, { f: 1900 + i * 300, q: 1.2, v: 0.32 - i * 0.07, at, a: 0.002 }); T(520 + i * 90, 0.03, { type: 'sine', to: 380, v: 0.2, at, a: 0.002 }); }); B(988, 0.07, 0.17, 0.05); B(1319, 0.17, 0.19, 0.11); },
  tear: (T, Z) => { for (let i = 0; i < 11; i++) Z(0.026, { f: 1300 + i * 170 + Math.random() * 300, q: 1.1, v: 0.24 + (i % 3) * 0.08, at: i * 0.021, a: 0.002 }); T(700, 0.2, { type: 'sine', bend: [1, 0.8, 0.85, 0.5], v: 0.2, at: 0.2, a: 0.01 }); },
  newpoi: (T, Z, B) => { Z(0.04, { f: 1300, q: 0.9, v: 0.34, a: 0.003 }); T(330, 0.06, { to: 440, v: 0.2, a: 0.004 }); B(784, 0.09, 0.18, 0.07); B(1175, 0.24, 0.19, 0.14); },
  koi: (T, Z, B) => { T(150, 0.22, { type: 'sine', to: 420, v: 0.45, a: 0.006 }); Z(0.5, { f: 900, to: 2800, q: 0.7, v: 0.42, a: 0.05 }); [587, 659, 784, 880, 988, 1175, 1568].forEach((f, i) => B(f, i === 6 ? 0.55 : 0.14, 0.18, 0.12 + i * 0.058)); for (const f of [392, 587, 784]) horn(T, f, 0.45, 0.47, 0.05); [2349, 2637, 3136].forEach((f, i) => T(f, 0.16, { type: 'sine', v: 0.045, at: 0.58 + i * 0.08, a: 0.003 })); },
  pour: (T, Z) => { Z(0.85, { f: 1300, to: 700, q: 0.5, v: 0.4, a: 0.12, sus: 0.6 }); Z(0.7, { f: 3000, to: 1800, q: 0.8, v: 0.12, at: 0.08, a: 0.15 }); for (let i = 0; i < 11; i++) { const f = 300 + ((i * 7) % 5) * 95; T(f, 0.06, { type: 'sine', to: f * 1.75, v: 0.24 - i * 0.012, at: 0.04 + i * 0.072, a: 0.005 }); } },
  // 迴轉壽司
  plate: (T, Z) => { [[0, 1], [0.05, 0.6]].forEach(([at, v]) => { T(1710, 0.075, { type: 'sine', v: 0.24 * v, at, a: 0.002 }); T(2630, 0.05, { type: 'sine', v: 0.12 * v, at, a: 0.002 }); T(3890, 0.03, { type: 'sine', v: 0.05 * v, at, a: 0.002 }); Z(0.014, { f: 2400, v: 0.2 * v, at, a: 0.002 }); }); T(410, 0.05, { to: 330, v: 0.16, a: 0.003 }); },
  order: (T, Z, B) => { T(1710, 0.05, { type: 'sine', v: 0.14, a: 0.002 }); Z(0.014, { f: 2400, v: 0.18, a: 0.002 }); [659, 784, 988].forEach((f, i) => B(f, 0.09, 0.18, 0.03 + i * 0.05)); B(1319, 0.32, 0.22, 0.18); T(659, 0.22, { v: 0.12, at: 0.18 }); },
  wasabi: (T, Z) => { const b = [1, 1.2, 1.15, 1.5, 1.4, 1.9, 1.8, 2.5]; T(380, 0.36, { bend: b, v: 0.28, a: 0.02, sus: 0.95, trill: 1 }); T(760, 0.36, { type: 'sine', bend: b, v: 0.08, a: 0.03, sus: 0.95, trill: 1 }); Z(0.42, { f: 1600, to: 3400, q: 0.7, v: 0.5, at: 0.35, a: 0.03, sus: 0.4 }); [0.4, 0.5, 0.6].forEach((at, i) => T(900 - i * 90, 0.08, { type: 'sine', to: 1250 - i * 90, v: 0.22 - i * 0.04, at, a: 0.005 })); },
  toss: (T, Z) => { T(330, 0.2, { type: 'sine', bend: [1, 1.8, 2.2, 1.9, 1.4], v: 0.24, a: 0.01 }); Z(0.17, { f: 800, to: 2100, q: 1.6, v: 0.24, a: 0.05 }); T(520, 0.05, { to: 390, v: 0.22, at: 0.2, a: 0.003 }); Z(0.014, { f: 1800, v: 0.18, at: 0.2, a: 0.002 }); },
  toro: (T, Z, B) => { T(196, 0.5, { type: 'sine', v: 0.24, a: 0.004 }); T(523, 0.45, { type: 'sine', v: 0.14, a: 0.004 }); [784, 988, 1175, 1568, 1976].forEach((f, i) => B(f, i === 4 ? 0.5 : 0.13, 0.18, i * 0.055)); for (const f of [587, 784, 988]) horn(T, f, 0.32, 0.22, 0.04); Z(0.45, { f: 3000, to: 7500, q: 1.4, v: 0.08, at: 0.1, a: 0.2 }); [3136, 2637, 3136, 3520].forEach((f, i) => T(f, 0.1, { type: 'sine', v: 0.045, at: 0.32 + i * 0.07, a: 0.003 })); },
  neworder: T => { T(740, 0.06, { type: 'sine', to: 880, v: 0.26, a: 0.004 }); T(988, 0.11, { type: 'sine', to: 1109, v: 0.26, at: 0.08, a: 0.004 }); T(1976, 0.05, { type: 'sine', v: 0.05, at: 0.08, a: 0.003 }); },
  // 煙火大會。c 是最近疊了幾發：後面的尾音縮短、沙沙聲變少，「砰」還是分得開
  launch: (T, Z) => { const k = 0.93 + Math.random() * 0.14; T(560 * k, 0.55, { type: 'sine', bend: [1, 1.5, 2, 2.5, 2.9, 3.1], v: 0.2, a: 0.06, sus: 0.45, vib: 22 }); Z(0.5, { f: 1000, to: 2800, q: 1.6, v: 0.12, a: 0.06, sus: 0.5 }); T(170, 0.09, { type: 'sine', to: 85, v: 0.4, a: 0.004 }); Z(0.05, { ft: 'lowpass', f: 900, v: 0.26, a: 0.003 }); },
  fwburst: (T, Z, B, c = 0) => { const k = 0.88 + Math.random() * 0.24; T(175 * k, 0.26, { type: 'sine', to: 58 * k, v: 0.5, a: 0.004 }); T(350 * k, 0.07, { to: 150 * k, v: 0.18, a: 0.003 }); Z(c ? 0.16 : 0.26, { ft: 'lowpass', f: 1500 * k, to: 260, v: 0.42, a: 0.004 }); Z(c ? 0.25 : 0.45, { f: 3600, to: 2100, q: 0.8, v: c ? 0.06 : 0.1, at: 0.1, a: 0.06 }); const n = c > 2 ? 3 : c ? 5 : 9; for (let i = 0; i < n; i++) { const at = 0.13 + (i + Math.random()) / n * (c ? 0.26 : 0.42); Z(0.014, { f: 2600 + Math.random() * 1800, q: 1.4, v: 0.26 * (1.1 - at * 1.5), at, a: 0.002 }); } },
  fwbig: (T, Z, B) => { T(150, 0.5, { type: 'sine', to: 46, v: 0.66, a: 0.004 }); T(300, 0.12, { to: 110, v: 0.24, a: 0.003 }); Z(0.55, { ft: 'lowpass', f: 1700, to: 200, v: 0.6, a: 0.004 }); [784, 988, 1175, 1568, 1976].forEach((f, i) => B(f, 0.42, 0.12, 0.12 + i * 0.06)); Z(0.95, { f: 4200, to: 2200, q: 0.7, v: 0.13, at: 0.15, a: 0.12 }); for (let i = 0; i < 20; i++) { const at = 0.22 + (i + Math.random()) / 20 * 0.9; Z(0.014, { f: 2500 + Math.random() * 2200, q: 1.4, v: 0.26 * (1.25 - at), at, a: 0.002 }); } },
  fizzle: (T, Z) => { Z(0.32, { f: 2400, to: 700, q: 1, v: 0.32, a: 0.015, sus: 0.3 }); T(520, 0.3, { type: 'sine', bend: [1, 0.8, 0.86, 0.6, 0.45], v: 0.22, a: 0.01 }); T(240, 0.08, { type: 'sine', to: 130, v: 0.36, at: 0.31, a: 0.004 }); },
  crow: (T, Z) => { [[0, 1], [0.27, 0.92]].forEach(([at, k]) => { const b = [0.85, 1.12, 1.08, 0.98, 0.8]; for (const x of [-16, 16]) T(466 * k, 0.21, { type: 'sawtooth', bend: b, v: 0.15, at, a: 0.02, sus: 0.8, lp: 2100, lp2: 1200, det: x, trill: 1 }); T(932 * k, 0.2, { bend: b, v: 0.14, at, a: 0.02, sus: 0.8 }); Z(0.17, { f: 1500, q: 1.6, v: 0.12, at, a: 0.03 }); }); },
  skycoin: (T, Z, B) => { T(1175, 0.045, { v: 0.18, a: 0.003 }); T(1568, 0.13, { v: 0.18, at: 0.035, a: 0.003 }); T(3136, 0.09, { type: 'sine', v: 0.06, at: 0.035, a: 0.003 }); T(2349, 0.12, { type: 'sine', v: 0.04, at: 0.08, a: 0.004 }); },
  // 麻糬碰碰。merge 的 p 越低越大顆：基音加上高兩個八度的「啵」，壓低之後小喇叭也聽得到
  merge: (T, Z) => { T(392, 0.26, { type: 'sine', bend: [0.6, 1.5, 0.92, 1.22, 0.98, 1.08, 1], v: 0.42, a: 0.005 }); T(784, 0.2, { bend: [0.6, 1.5, 0.92, 1.22, 0.98, 1.08, 1], v: 0.13, a: 0.005 }); T(900, 0.05, { type: 'sine', to: 1900, v: 0.24, at: 0.015, a: 0.003 }); Z(0.02, { f: 1500, v: 0.18, at: 0.01, a: 0.002 }); },
  mochihit: (T, Z) => { Z(0.035, { f: 1100, q: 0.7, v: 0.34, a: 0.002 }); T(300, 0.12, { type: 'sine', bend: [1, 0.62, 0.8, 0.6], v: 0.42, a: 0.004 }); T(600, 0.05, { to: 420, v: 0.12, a: 0.003 }); },
  mochiland: (T, Z) => { T(185, 0.22, { type: 'sine', bend: [1, 0.7, 1.3, 0.95, 1.12, 1], v: 0.4, a: 0.005 }); T(370, 0.14, { bend: [1, 0.7, 1.3, 0.95], v: 0.12, a: 0.005 }); Z(0.05, { ft: 'lowpass', f: 700, v: 0.22, a: 0.004 }); },
  kagami: (T, Z, B) => { T(130, 0.32, { type: 'sine', bend: [1.3, 1, 0.75], v: 0.55, a: 0.004 }); T(392, 0.24, { type: 'sine', bend: [0.6, 1.5, 0.92, 1.2, 1], v: 0.24, a: 0.005 }); [587, 784, 880, 1175].forEach((f, i) => B(f, 0.2, 0.17, 0.12 + i * 0.09)); for (const f of [392, 587, 784, 1175]) T(f, 0.62, { v: 0.12, at: 0.48, a: 0.012, sus: 0.6 }); B(1568, 0.6, 0.18, 0.48); T(130, 0.3, { type: 'sine', to: 78, v: 0.45, at: 0.48, a: 0.004 }); },
  kagamipop: (T, Z, B) => { T(260, 0.09, { type: 'sine', to: 900, v: 0.5, a: 0.003 }); T(180, 0.3, { type: 'sine', to: 62, v: 0.55, at: 0.03, a: 0.004 }); Z(0.05, { f: 1300, q: 0.6, v: 0.45, at: 0.02, a: 0.003 }); Z(0.24, { ft: 'lowpass', f: 1500, to: 300, v: 0.34, at: 0.03, a: 0.006 }); [1175, 1568, 1319, 1760, 1480, 1976, 1760, 2349].forEach((f, i) => B(f, 0.1, 0.15 - i * 0.008, 0.12 + i * 0.062)); },
  // 夾娃娃大戰
  clawdown: (T, Z) => { for (const x of [-8, 8]) T(330, 0.4, { type: 'sawtooth', to: 196, v: 0.1, a: 0.03, sus: 0.8, lp: 1300, det: x, trill: 1 }); T(330, 0.4, { to: 196, v: 0.2, a: 0.03, sus: 0.8 }); for (let i = 0; i < 6; i++) Z(0.014, { f: 1700, q: 1.4, v: 0.16, at: 0.02 + i * 0.065, a: 0.002 }); T(180, 0.07, { type: 'sine', to: 110, v: 0.3, at: 0.38, a: 0.004 }); },
  clawgrab: (T, Z, B) => { [0, 0.045].forEach((at, i) => { T(1245 - i * 200, 0.05, { type: 'sine', v: 0.2, at, a: 0.002 }); Z(0.02, { f: 1900 - i * 500, v: 0.3, at, a: 0.002 }); }); T(220, 0.08, { type: 'sine', to: 150, v: 0.34, at: 0.045, a: 0.003 }); T(440, 0.16, { to: 784, v: 0.2, at: 0.1, a: 0.01 }); B(1175, 0.22, 0.15, 0.2); },
  clawmiss: (T, Z) => { T(1245, 0.05, { type: 'sine', v: 0.2, a: 0.002 }); Z(0.02, { f: 1900, v: 0.3, a: 0.002 }); Z(0.14, { f: 1700, to: 800, q: 1.2, v: 0.2, at: 0.05, a: 0.03 }); T(587, 0.42, { bend: [1, 0.94, 0.98, 0.8, 0.84, 0.62, 0.45], v: 0.26, at: 0.12, a: 0.02, sus: 0.7, vib: 35 }); },
  prizedrop: (T, Z) => { T(1100, 0.24, { type: 'sine', to: 330, v: 0.24, a: 0.012, sus: 0.8 }); [[0.24, 1], [0.38, 0.6], [0.47, 0.35]].forEach(([at, v]) => { T(240, 0.1, { bend: [1, 0.75, 1.15, 0.9], v: 0.38 * v, at, a: 0.004 }); Z(0.03, { ft: 'lowpass', f: 900, v: 0.3 * v, at, a: 0.003 }); }); },
  deliver: (T, Z, B) => { [[0, 420], [0.06, 350], [0.12, 290]].forEach(([at, f], i) => { T(f, 0.06, { to: f * 0.75, v: 0.26 - i * 0.03, at, a: 0.003 }); }); T(175, 0.14, { type: 'sine', to: 90, v: 0.4, at: 0.18, a: 0.004 }); [880, 1109, 1319].forEach((f, i) => B(f, 0.1, 0.19, 0.22 + i * 0.06)); B(1760, 0.42, 0.2, 0.4); T(880, 0.3, { v: 0.12, at: 0.4 }); T(1109, 0.3, { v: 0.1, at: 0.4 }); },
  podbump: (T, Z) => { T(260, 0.2, { bend: [1, 0.7, 1.05, 0.85], v: 0.36, a: 0.004 }); T(130, 0.14, { type: 'sine', to: 80, v: 0.4, a: 0.004 }); T(698, 0.22, { type: 'sine', v: 0.12, a: 0.003 }); T(1130, 0.14, { type: 'sine', v: 0.07, a: 0.003 }); Z(0.035, { f: 1000, q: 0.7, v: 0.3, a: 0.002 }); },
  // ── 第五輪 ── 盆舞：跟 ondo 的鼓同一家族，起音都在 2～3 毫秒內（節奏遊戲要準）
  don: (T, Z) => { T(155, 0.32, { type: 'sine', bend: [1.35, 0.82, 0.6], v: 0.62, a: 0.002 }); T(235, 0.1, { to: 150, v: 0.24, a: 0.002 }); Z(0.03, { ft: 'lowpass', f: 1400, v: 0.34, a: 0.002 }); },
  ka: (T, Z) => { T(880, 0.055, { to: 820, v: 0.3, a: 0.002 }); T(1760, 0.03, { type: 'sine', v: 0.13, a: 0.002 }); Z(0.026, { f: 2000, q: 0.9, v: 0.24, a: 0.002 }); },
  clapp: (T, Z) => { const k = 0.92 + Math.random() * 0.16; [[0, 0.5], [0.009, 0.36], [0.017, 0.42]].forEach(([at, v], i) => Z(i === 2 ? 0.085 : 0.02, { f: (1250 + i * 180) * k, q: 1.2, v, at, a: 0.002 })); T(420 * k, 0.03, { to: 330 * k, v: 0.1, a: 0.002 }); },
  bonok: (T, Z, B) => { B(1175, 0.09, 0.2); B(1760, 0.2, 0.2, 0.05); },
  bonmiss: T => { T(392, 0.14, { type: 'sine', bend: [1, 0.96, 0.78], v: 0.26, a: 0.006 }); T(294, 0.13, { type: 'sine', bend: [1, 0.9, 0.82], v: 0.2, at: 0.1, a: 0.008 }); },
  bonall: (T, Z, B) => { [587, 740, 880, 1175].forEach((f, i) => B(f, i === 3 ? 0.42 : 0.1, 0.18, i * 0.055)); [[392, 0], [494, 0.03], [587, 0.05]].forEach(([f, x], i) => T(f, 0.46 - x, { type: 'sawtooth', bend: [1, 1.25, 1.42, 1.5, 1.3], v: 0.07, at: 0.12 + x, a: 0.06, sus: 0.7, lp: 1600, lp2: 1000, vib: 25, det: i * 19 - 19 })); [0.2, 0.32].forEach(at => Z(0.06, { f: 1400, q: 1.2, v: 0.28, at, a: 0.002 })); },
  // 忍者
  slash: (T, Z) => { Z(0.13, { f: 1100, to: 4200, q: 1.5, v: 0.46, a: 0.06 }); T(2350, 0.26, { type: 'sine', to: 2250, v: 0.09, at: 0.08, a: 0.003 }); T(3520, 0.16, { type: 'sine', v: 0.045, at: 0.08, a: 0.003 }); T(520, 0.11, { type: 'sine', to: 1250, v: 0.16, a: 0.04 }); },
  poof: (T, Z) => { T(196, 0.16, { type: 'sine', to: 78, v: 0.5, a: 0.003 }); Z(0.05, { f: 900, q: 0.6, v: 0.4, a: 0.002 }); Z(0.42, { f: 1500, to: 480, q: 0.6, v: 0.38, at: 0.02, a: 0.03 }); T(330, 0.26, { type: 'sine', bend: [1, 1.7, 1.4, 2.3], v: 0.18, at: 0.05, a: 0.02 }); },
  logthud: (T, Z) => { T(330, 0.12, { type: 'sine', to: 290, v: 0.5, a: 0.002 }); T(700, 0.05, { to: 610, v: 0.24, a: 0.002 }); Z(0.02, { f: 1200, v: 0.36, a: 0.002 }); [[0.16, 0.5], [0.25, 0.28]].forEach(([at, v]) => { T(270, 0.08, { type: 'sine', to: 235, v: 0.5 * v, at, a: 0.003 }); T(560, 0.04, { v: 0.2 * v, at, a: 0.002 }); }); },
  reveal: (T, Z, B) => { T(294, 0.09, { type: 'sine', to: 1175, v: 0.36, a: 0.004 }); for (const [f, v] of [[784, 0.13], [932, 0.1], [1175, 0.13]]) { T(f, 0.34, { v, at: 0.08, a: 0.004, sus: 0.4, vib: 30 }); } T(1175, 0.05, { v: 0.22, at: 0.08, a: 0.002 }); Z(0.025, { f: 2200, v: 0.32, at: 0.08, a: 0.002 }); },
  cloudmoon: (T, Z) => { Z(0.95, { f: 900, to: 380, q: 1.1, v: 0.3, a: 0.28, sus: 0.6 }); [[587, 0], [466, 0.17], [392, 0.34], [311, 0.51]].forEach(([f, at]) => { T(f, 0.5, { type: 'sine', v: 0.2, at, a: 0.012 }); T(f * 2, 0.22, { v: 0.05, at, a: 0.006 }); }); },
  // 歌牌
  hyoshigi: (T, Z) => { for (const [f, d, v] of [[1320, 0.13, 0.34], [2230, 0.09, 0.24], [3380, 0.05, 0.09]]) T(f, d, { type: 'sine', to: f * 0.985, v, a: 0.0015 }); T(1320, 0.03, { v: 0.16, a: 0.0015 }); Z(0.014, { f: 2400, q: 0.8, v: 0.4, a: 0.0015 }); },
  slapcard: (T, Z) => { Z(0.055, { f: 1500, q: 0.55, v: 0.55, a: 0.003 }); Z(0.09, { ft: 'lowpass', f: 1000, to: 350, v: 0.4, a: 0.003 }); T(240, 0.09, { type: 'sine', to: 110, v: 0.45, a: 0.002 }); },
  otetsuki: T => { [[330, 0, 0.13], [262, 0.16, 0.3]].forEach(([f, at, d]) => { T(f, d, { type: 'square', bend: [1, 1, 0.92], v: 0.12, at, a: 0.008, sus: 0.8, lp: 1300 }); T(f, d, { bend: [1, 1, 0.92], v: 0.24, at, a: 0.008, sus: 0.8 }); }); },
  cardfly: (T, Z) => { for (let i = 0; i < 6; i++) Z(0.034, { f: 1500 + i * 260, q: 1.2, v: 0.3 - i * 0.02, at: i * 0.042, a: 0.012 }); T(440, 0.24, { type: 'sine', bend: [1, 1.4, 1.9, 2.3], v: 0.18, a: 0.02 }); T(1480, 0.1, { type: 'sine', v: 0.12, at: 0.25, a: 0.003 }); },
  // 電車。進站兩小節、發車四小節都是原創的短旋律（電子鈴的音色）
  arrive: (T, Z, B) => { [[1175, 0], [880, 0.2], [988, 0.4], [740, 0.6], [784, 0.8], [880, 1], [1175, 1.2]].forEach(([f, at], i) => { const d = i === 6 ? 0.6 : 0.3; T(f, d, { v: 0.2, at, a: 0.004 }); T(f * 2, d * 0.6, { type: 'sine', v: 0.06, at, a: 0.004 }); if (i % 2 === 0) T([294, 0, 247, 0, 196, 0, 294][i], 0.42, { type: 'sine', v: 0.09, at, a: 0.006 }); }); },
  depart: (T, Z, B) => {
    [[659, 0], [880, 1], [1109, 2], [988, 3], [740, 4], [880, 5], [988, 6], [831, 8], [988, 9], [1319, 10], [1175, 11], [1109, 12], [988, 13], [880, 14]].forEach(([f, n], i) => { const at = n * 0.205, d = i === 13 ? 0.55 : n === 6 ? 0.42 : 0.28; T(f, d, { v: 0.2, at, a: 0.004 }); T(f * 2, d * 0.6, { type: 'sine', v: 0.065, at, a: 0.004 }); });
    [[220, 0], [277, 2], [185, 4], [247, 6], [165, 8], [208, 10], [220, 12], [165, 13], [220, 14]].forEach(([f, n]) => T(f, 0.36, { type: 'sine', v: 0.09, at: n * 0.205, a: 0.006 }));
  },
  doorchime: T => { for (const o of [0, 0.62]) [[1047, 0, 0.3], [831, 0.24, 0.4]].forEach(([f, at, d]) => { T(f, d, { v: 0.2, at: o + at, a: 0.004, sus: 0.35 }); T(f * 2, d * 0.5, { type: 'sine', v: 0.06, at: o + at, a: 0.004 }); }); },
  doorclose: (T, Z) => { Z(0.42, { f: 2700, to: 1300, q: 0.7, v: 0.4, a: 0.02, sus: 0.5 }); T(180, 0.1, { type: 'sine', to: 82, v: 0.55, at: 0.4, a: 0.003 }); T(360, 0.05, { to: 240, v: 0.2, at: 0.4, a: 0.003 }); Z(0.04, { ft: 'lowpass', f: 1000, v: 0.4, at: 0.4, a: 0.003 }); },
  trainpass: (T, Z) => { Z(1.35, { f: 500, to: 900, q: 0.5, v: 0.5, a: 0.45, sus: 0.7 }); Z(1.2, { ft: 'lowpass', f: 420, to: 240, v: 0.5, at: 0.1, a: 0.35, sus: 0.7 }); for (const f of [415, 523]) for (const x of [-7, 7]) T(f, 0.85, { type: 'sawtooth', bend: [1.08, 1.08, 1.05, 0.93, 0.9], v: 0.075, at: 0.12, a: 0.12, sus: 0.6, lp: 1700, det: x }); for (let i = 0; i < 7; i++) { const at = 0.3 + i * 0.13; T(130, 0.07, { type: 'sine', to: 80, v: 0.32, at, a: 0.004 }); T(130, 0.06, { type: 'sine', to: 80, v: 0.24, at: at + 0.045, a: 0.004 }); } },
  whoosh2: (T, Z) => { Z(0.55, { f: 420, to: 2100, q: 1, v: 0.55, a: 0.2, sus: 0.3 }); Z(0.4, { ft: 'lowpass', f: 500, to: 180, v: 0.35, at: 0.08, a: 0.12 }); T(260, 0.42, { type: 'sine', bend: [1, 1.8, 2.3, 1.3], v: 0.12, a: 0.12 }); },
  board: (T, Z, B) => { T(196, 0.08, { type: 'sine', to: 120, v: 0.36, a: 0.003 }); T(220, 0.08, { type: 'sine', to: 130, v: 0.3, at: 0.09, a: 0.003 }); B(880, 0.09, 0.18, 0.12); B(1109, 0.09, 0.18, 0.18); B(1319, 0.28, 0.2, 0.24); },
  // 節分
  beanthrow: (T, Z) => { Z(0.12, { f: 900, to: 2200, q: 1.5, v: 0.24, a: 0.04 }); for (let i = 0; i < 9; i++) { const at = 0.06 + i * 0.024 + Math.random() * 0.012, f = 1050 + Math.random() * 800; Z(0.014, { f: f * 1.8, q: 1.3, v: 0.34 * (1 - i * 0.07), at, a: 0.0015 }); T(f, 0.022, { type: 'sine', v: 0.14 * (1 - i * 0.07), at, a: 0.0015 }); } },
  beanhit: (T, Z) => { const k = 0.9 + Math.random() * 0.25; T(780 * k, 0.04, { type: 'sine', to: 560 * k, v: 0.34, a: 0.002 }); Z(0.016, { f: 2100 * k, q: 1, v: 0.3, a: 0.0015 }); T(300 * k, 0.05, { type: 'sine', to: 190 * k, v: 0.26, a: 0.002 }); },
  onicry: T => { const b = [1, 1.25, 1.02, 1.2, 0.95, 1.12, 0.86, 1, 0.74, 0.62]; for (const x of [-9, 9]) T(330, 0.72, { type: 'sawtooth', bend: b, v: 0.11, a: 0.03, sus: 0.7, lp: 1500, lp2: 800, det: x }); T(330, 0.72, { bend: b, v: 0.2, a: 0.03, sus: 0.7 }); T(660, 0.6, { type: 'sine', bend: b, v: 0.09, a: 0.03, sus: 0.6 }); },
  onirun: (T, Z) => { for (let i = 0; i < 8; i++) { const v = 1 - i * 0.09, at = i * 0.075; T(i % 2 ? 260 : 210, 0.06, { type: 'sine', to: 120, v: 0.42 * v, at, a: 0.003 }); Z(0.03, { ft: 'lowpass', f: 1100, v: 0.28 * v, at, a: 0.002 }); T((i % 2 ? 700 : 600) + i * 45, 0.045, { type: 'sine', to: 900 + i * 45, v: 0.1 * v, at: at + 0.02, a: 0.006 }); } },
  bossroar: (T, Z) => { const b = [0.7, 1.15, 1.25, 1.1, 1.18, 1, 0.8, 0.6]; for (const x of [-14, 0, 14]) T(98, 1.05, { type: 'sawtooth', bend: b, v: 0.17, a: 0.08, sus: 0.7, lp: 900, lp2: 500, det: x, trill: 1 }); T(196, 1.05, { bend: b, v: 0.32, a: 0.08, sus: 0.7, trill: 1 }); T(392, 0.9, { type: 'sine', bend: b, v: 0.1, a: 0.1, sus: 0.6, trill: 1 }); Z(0.9, { f: 500, to: 330, q: 0.8, v: 0.2, a: 0.12, sus: 0.5 }); T(130, 0.35, { type: 'sine', to: 50, v: 0.6, at: 0.02, a: 0.004 }); [0.55, 0.75].forEach(at => T(140, 0.2, { type: 'sine', to: 60, v: 0.4, at, a: 0.004 })); },
  fukubell: (T, Z) => { for (let i = 0; i < 9; i++) { const at = i * 0.055 + (i % 2) * 0.008, v = (i < 5 ? 0.6 + i * 0.1 : 1.35 - i * 0.09), f = [2349, 2637, 2489, 2794][i % 4]; T(f, 0.13, { type: 'sine', v: 0.13 * v, at, a: 0.002 }); T(f * 1.51, 0.08, { type: 'sine', v: 0.05 * v, at, a: 0.002 }); } T(1175, 0.5, { type: 'sine', v: 0.14, at: 0.12, a: 0.005 }); T(1568, 0.45, { type: 'sine', v: 0.12, at: 0.26, a: 0.005 }); },
  masu: (T, Z, B) => { for (let i = 0; i < 10; i++) { const f = 700 + i * 45 + Math.random() * 160, at = i * 0.028; T(f, 0.024, { type: 'sine', v: 0.18, at, a: 0.0015 }); Z(0.014, { f: f * 2.2, q: 1.2, v: 0.26, at, a: 0.0015 }); } T(330, 0.08, { to: 270, v: 0.3, at: 0.31, a: 0.003 }); Z(0.016, { f: 1300, v: 0.22, at: 0.31, a: 0.002 }); B(1175, 0.2, 0.16, 0.34); },
  // 棉花糖。whirr 是連續用的（圓弧淡入淡出），約 0.2 秒叫一次、p 跟著轉速
  whirr: (T, Z) => { for (const [f, v, x] of [[196, 0.2, 0], [394, 0.1, 9]]) T(f, 0.42, { v, win: 1, vib: 14, det: x + Math.random() * 12 - 6 }); T(588, 0.42, { type: 'sine', v: 0.04, win: 1, vib: 14 }); Z(0.42, { f: 1100, q: 0.8, v: 0.2, win: 1 }); },
  fluff: (T, Z) => { T(440, 0.1, { type: 'sine', bend: [1, 1.35, 1.25], v: 0.3, a: 0.012 }); T(880, 0.06, { type: 'sine', bend: [1, 1.35], v: 0.07, a: 0.01 }); Z(0.1, { f: 1900, q: 0.8, v: 0.12, a: 0.03 }); },
  sell: (T, Z, B) => { B(1568, 0.36, 0.24); T(2093, 0.3, { type: 'sine', v: 0.08, a: 0.002 }); [[0.15, 1319], [0.21, 1175], [0.27, 1480], [0.33, 1760]].forEach(([at, f], i) => { T(f, 0.07, { v: 0.18, at, a: 0.002 }); T(f * 2.02, 0.05, { type: 'sine', v: 0.06, at, a: 0.002 }); }); },
  collapse: (T, Z) => { T(620, 0.62, { type: 'sine', bend: [1, 0.86, 0.94, 0.68, 0.74, 0.5, 0.52, 0.3], v: 0.3, a: 0.015, sus: 0.8 }); T(1240, 0.4, { bend: [1, 0.86, 0.94, 0.68, 0.6], v: 0.04, a: 0.02 }); Z(0.3, { f: 1300, to: 420, q: 0.6, v: 0.34, at: 0.5, a: 0.03 }); T(150, 0.18, { type: 'sine', to: 75, v: 0.42, at: 0.58, a: 0.005 }); },
  gust: (T, Z) => { Z(1.15, { f: 480, to: 1250, q: 1.2, v: 0.42, a: 0.4, sus: 0.6 }); Z(0.8, { f: 1700, to: 900, q: 1.6, v: 0.14, at: 0.2, a: 0.25 }); [[0.1, 2637], [0.27, 3136], [0.4, 2349], [0.62, 2794], [0.78, 3136]].forEach(([at, f], i) => { T(f, 0.5, { type: 'sine', v: 0.13 - i * 0.012, at, a: 0.002 }); T(f * 2.41, 0.1, { type: 'sine', v: 0.02, at, a: 0.002 }); }); }, // 風鈴：玻璃的「叮鈴」
  reverse: (T, Z) => { for (const [at, b] of [[0, [1, 1.12]], [0.19, [1.12, 0.84]]]) { for (const f of [1760, 1865]) T(f, 0.16, { type: 'sine', bend: b, v: 0.13, at, a: 0.01, sus: 0.9, trill: 1 }); Z(0.15, { f: 2000, q: 4, v: 0.09, at, a: 0.012 }); } },
  // 法式滾球。clack 是靈魂：兩顆空心鋼球，幾個不成倍數的泛音、起音極短、尾巴一點點
  boulethrow: (T, Z) => { Z(0.26, { f: 450, to: 1500, q: 1.4, v: 0.36, a: 0.09 }); T(247, 0.24, { type: 'sine', bend: [1, 1.5, 1.7, 1.55], v: 0.24, a: 0.03 }); },
  bouleland: (T, Z) => { T(150, 0.13, { type: 'sine', to: 66, v: 0.6, a: 0.003 }); Z(0.04, { f: 700, q: 0.6, v: 0.36, a: 0.002 }); for (let i = 0; i < 10; i++) { const at = 0.015 + i * 0.026 + Math.random() * 0.014; Z(0.02, { f: 1700 + Math.random() * 1700, q: 1.1, v: 0.3 * (1 - i * 0.085), at, a: 0.002 }); } },
  clack: (T, Z) => { const k = 0.97 + Math.random() * 0.06; for (const [f, d, v] of [[1180, 0.1, 0.2], [2090, 0.17, 0.26], [3270, 0.13, 0.17], [4760, 0.07, 0.07]]) T(f * k, d, { type: 'sine', v, a: 0.001 }); Z(0.009, { f: 3000, q: 0.7, v: 0.5, a: 0.001 }); T(420 * k, 0.03, { to: 330 * k, v: 0.22, a: 0.0015 }); T(2090 * k, 0.05, { type: 'sine', v: 0.08, at: 0.06, a: 0.0015 }); },
  cochon: (T, Z, B) => { T(1050, 0.06, { type: 'sine', to: 960, v: 0.38, a: 0.0015 }); T(1050, 0.03, { v: 0.16, a: 0.0015 }); Z(0.012, { f: 2300, v: 0.34, a: 0.0015 }); [[0.085, 0.5], [0.145, 0.3], [0.185, 0.18]].forEach(([at, v]) => T(1120, 0.035, { type: 'sine', to: 1040, v: 0.34 * v, at, a: 0.0015 })); },
  tape: (T, Z) => { for (let i = 0; i < 16; i++) { Z(0.015, { f: 1900 + i * 70, q: 1.6, v: 0.26, at: i * 0.031, a: 0.002 }); T(520 + i * 28, 0.018, { v: 0.09, at: i * 0.031, a: 0.002 }); } T(1175, 0.06, { type: 'sine', v: 0.22, at: 0.53, a: 0.002 }); Z(0.02, { f: 1700, v: 0.34, at: 0.53, a: 0.002 }); },
  mene: (T, Z, B) => { [[587, 0, 0.12], [784, 0.14, 0.12], [740, 0.28, 0.12], [988, 0.42, 0.42]].forEach(([f, at, d], i) => { horn(T, f, d, at, 0.09); horn(T, [392, 494, 587, 587][i], d, at, 0.06); if (i === 3) { horn(T, 784, d, at, 0.05); B(1976, 0.4, 0.08, at); } }); thud(T, Z, 160, 0.6, 0.42); },
  // 咖啡廳
  trayload: (T, Z) => { [[0, 1480, 330], [0.12, 1760, 370], [0.24, 2093, 415]].forEach(([at, f, w]) => { T(f, 0.1, { type: 'sine', v: 0.17, at, a: 0.0015 }); T(f * 1.53, 0.06, { type: 'sine', v: 0.08, at, a: 0.0015 }); T(w, 0.05, { type: 'sine', to: w * 0.8, v: 0.28, at, a: 0.002 }); Z(0.012, { f: 2400, v: 0.2, at, a: 0.0015 }); }); },
  clink: (T, Z) => { const k = 0.94 + Math.random() * 0.12; [[0, 2637, 1], [0.045, 2960, 0.7], [0.1, 2637, 0.55]].forEach(([at, f, v]) => { T(f * k, 0.09, { type: 'sine', v: 0.2 * v, at, a: 0.0015 }); T(f * k * 1.47, 0.05, { type: 'sine', v: 0.07 * v, at, a: 0.0015 }); }); },
  crash: (T, Z) => { Z(0.06, { f: 2100, q: 0.5, v: 0.62, a: 0.0015 }); T(260, 0.08, { type: 'sine', to: 120, v: 0.4, a: 0.002 }); for (let i = 0; i < 13; i++) { const at = 0.012 + i * 0.03 + Math.random() * 0.02, f = 1700 + Math.random() * 2300, v = 1 - i * 0.065; T(f, 0.07, { type: 'sine', v: 0.17 * v, at, a: 0.0015 }); Z(0.014, { f: f * 1.3, q: 1.1, v: 0.24 * v, at, a: 0.0015 }); } T(1480, 0.2, { type: 'sine', bend: [1, 0.96, 1.02, 0.95, 1], v: 0.07, at: 0.36, a: 0.004 }); },
  serve: (T, Z, B) => { T(1976, 0.07, { type: 'sine', v: 0.14, a: 0.0015 }); T(370, 0.05, { type: 'sine', to: 300, v: 0.28, a: 0.002 }); [784, 1047, 1319].forEach((f, i) => B(f, 0.1, 0.18, 0.05 + i * 0.06)); B(1568, 0.36, 0.2, 0.23); T(784, 0.26, { v: 0.1, at: 0.23 }); T(1047, 0.26, { v: 0.09, at: 0.23 }); },
  bell2: (T, Z) => { for (const at of [0, 0.15]) { T(2217, at ? 0.55 : 0.2, { type: 'sine', v: 0.24, at, a: 0.0015 }); T(4470, 0.14, { type: 'sine', v: 0.06, at, a: 0.0015 }); T(3330, 0.1, { type: 'sine', v: 0.05, at, a: 0.0015 }); Z(0.008, { f: 3000, v: 0.2, at, a: 0.001 }); } }, // 櫃台上按一下「叮」的服務鈴
  // 熱氣球。burner 是連續用的（圓弧淡入淡出），按住時約 0.25 秒叫一次
  burner: (T, Z) => { const k = 0.92 + Math.random() * 0.16; Z(0.52, { f: 620 * k, to: 760 * k, q: 0.5, v: 0.5, win: 1 }); Z(0.52, { ft: 'lowpass', f: 260, v: 0.4, win: 1 }); Z(0.52, { f: 2100 * k, q: 0.8, v: 0.08, win: 1 }); },
  thermal: (T, Z) => { Z(0.75, { f: 420, to: 1700, q: 1.3, v: 0.36, a: 0.25, sus: 0.6 }); [392, 494, 587, 784, 988].forEach((f, i) => T(f, 0.3, { type: 'sine', to: f * 1.12, v: 0.15, at: 0.05 + i * 0.09, a: 0.05 })); },
  thunder: (T, Z) => { Z(0.05, { f: 2300, q: 0.6, v: 0.6, a: 0.0015 }); const j = [1.6, 0.9, 1.5, 0.85, 1.35, 0.8, 1.2, 0.7]; T(294, 0.26, { type: 'square', bend: j, v: 0.15, lp: 2200, lp2: 1000, sus: 0.7 }); T(588, 0.24, { bend: j, v: 0.12, sus: 0.6 }); Z(0.7, { ft: 'lowpass', f: 900, to: 220, v: 0.6, at: 0.05, a: 0.02, sus: 0.45 }); T(120, 0.5, { type: 'sine', to: 52, v: 0.5, at: 0.05, a: 0.01 }); T(240, 0.26, { to: 110, v: 0.18, at: 0.08, a: 0.01 }); },
  honk: T => { for (const [at, k] of [[0, 1], [0.2, 1.12], [0.4, 0.96]]) { const b = [0.82, 1.18, 1.12, 0.92]; for (const x of [-10, 10]) T(392 * k, 0.14, { type: 'sawtooth', bend: b, v: 0.14, at, a: 0.012, sus: 0.8, lp: 1900, lp2: 1100, det: x }); T(784 * k, 0.13, { bend: b, v: 0.16, at, a: 0.012, sus: 0.7 }); } },
  ringpass: (T, Z, B) => { Z(0.22, { f: 1100, to: 4200, q: 1.5, v: 0.16, a: 0.09 }); [784, 1175, 1568, 2349].forEach((f, i) => B(f, i === 3 ? 0.46 : 0.12, 0.17, i * 0.045)); T(3520, 0.2, { type: 'sine', v: 0.04, at: 0.24, a: 0.003 }); },
  // 國王餅
  shuffle: (T, Z) => { Z(0.24, { f: 750, to: 1500, q: 1.1, v: 0.4, a: 0.1 }); T(196, 0.2, { type: 'sine', bend: [1, 1.35, 1.15], v: 0.2, a: 0.05 }); T(880, 0.04, { type: 'sine', to: 700, v: 0.2, at: 0.2, a: 0.002 }); Z(0.014, { f: 1500, v: 0.22, at: 0.2, a: 0.002 }); },
  drumroll: (T, Z) => { for (let i = 0; i < 36; i++) { const at = i * 0.04, v = 0.35 + 0.65 * (i / 35) ** 1.4, a = i % 2 ? 0.85 : 1; Z(0.05, { f: 1700, q: 0.6, v: 0.3 * v * a, at, a: 0.002 }); T(190, 0.045, { to: 150, v: 0.16 * v * a, at, a: 0.002 }); } T(130, 0.2, { type: 'sine', to: 58, v: 0.6, at: 1.46, a: 0.003 }); Z(0.09, { f: 1800, q: 0.6, v: 0.4, at: 1.46, a: 0.002 }); },
  tada2: (T, Z, B) => { [[392, 0], [494, 0], [587, 0]].forEach(([f]) => horn(T, f, 0.1, 0, 0.07)); [392, 587, 784, 988].forEach((f, i) => horn(T, f, 0.72, 0.15, 0.065 + (i === 3 ? 0.02 : 0))); thud(T, Z, 170, 0.6); thud(T, Z, 160, 0.8, 0.15); [1568, 1976, 2349, 3136].forEach((f, i) => B(f, 0.4, 0.1, 0.2 + i * 0.075)); Z(0.6, { ft: 'highpass', f: 4800, v: 0.07, at: 0.15 }); },
  crownon: (T, Z, B) => { for (let i = 0; i < 4; i++) Z(0.022, { f: 2100 + i * 300, q: 1, v: 0.22, at: i * 0.028, a: 0.003 }); T(330, 0.06, { type: 'sine', to: 250, v: 0.26, at: 0.12, a: 0.003 }); [[988, 0.14], [1319, 0.21], [1661, 0.28]].forEach(([f, at], i) => B(f, i === 2 ? 0.42 : 0.12, 0.18, at)); T(659, 0.3, { v: 0.1, at: 0.28 }); },
  cut: (T, Z) => { for (let i = 0; i < 7; i++) { const at = i * 0.024 + Math.random() * 0.01; Z(0.022, { f: 1500 + Math.random() * 1500, q: 0.9, v: 0.42 * (1 - i * 0.08), at, a: 0.002 }); T(330 + Math.random() * 180, 0.02, { v: 0.14, at, a: 0.002 }); } T(270, 0.07, { type: 'sine', to: 160, v: 0.36, at: 0.2, a: 0.003 }); T(1865, 0.09, { type: 'sine', v: 0.1, at: 0.2, a: 0.0015 }); },
  // 松露
  sniff: (T, Z) => { [[0, 0.09, 1], [0.14, 0.13, 1.25]].forEach(([at, d, k]) => { Z(d, { f: 1050 * k, to: 1900 * k, q: 2.2, v: 0.5, at, a: d * 0.6 }); T(310 * k, d, { type: 'sine', to: 470 * k, v: 0.1, at, a: d * 0.5 }); }); },
  digloop: (T, Z) => { const k = 0.9 + Math.random() * 0.2; Z(0.1, { f: 750 * k, to: 1500 * k, q: 0.8, v: 0.5, a: 0.025 }); T(150 * k, 0.07, { type: 'sine', to: 90 * k, v: 0.36, a: 0.004 }); for (let i = 0; i < 4; i++) Z(0.016, { f: 1300 + Math.random() * 1200, q: 1.2, v: 0.24 - i * 0.04, at: 0.09 + i * 0.022, a: 0.002 }); },
  found: (T, Z, B) => { T(240, 0.09, { type: 'sine', to: 760, v: 0.44, a: 0.003 }); Z(0.05, { f: 1000, v: 0.26, a: 0.003 }); [[659, 0.09], [831, 0.15], [988, 0.21], [1319, 0.27]].forEach(([f, at], i) => B(f, i === 3 ? 0.46 : 0.11, 0.19, at)); T(659, 0.36, { v: 0.12, at: 0.27 }); T(831, 0.36, { v: 0.1, at: 0.27 }); },
  boot: (T, Z) => { T(200, 0.11, { type: 'sine', to: 95, v: 0.5, a: 0.003 }); Z(0.05, { ft: 'lowpass', f: 900, v: 0.36, a: 0.003 }); T(311, 0.34, { bend: [1, 0.94, 1.02, 0.8, 0.84, 0.58], v: 0.28, at: 0.14, a: 0.02, sus: 0.7, lp: 1500 }); Z(0.12, { f: 600, to: 320, q: 1.5, v: 0.3, at: 0.14, a: 0.03 }); },
  boar: (T, Z) => { [[0, 0.13], [0.18, 0.13], [0.36, 0.24]].forEach(([at, d], i) => { const b = i === 2 ? [0.9, 1.25, 1, 0.8] : [0.9, 1.15, 0.85]; for (const x of [-12, 12]) T(123, d, { type: 'sawtooth', bend: b, v: 0.2, at, a: 0.02, sus: 0.8, lp: 900, det: x, trill: 1 }); T(246, d, { bend: b, v: 0.22, at, a: 0.02, sus: 0.8, trill: 1 }); Z(d, { f: 700, q: 1.6, v: 0.3, at, a: 0.03 }); }); },
  charge: (T, Z) => { for (let i = 0; i < 12; i++) { const at = i * 0.068, v = 0.55 + 0.45 * Math.sin(Math.PI * (i + 1) / 13); T(i % 3 ? 150 : 180, 0.07, { type: 'sine', to: 74, v: 0.55 * v, at, a: 0.003 }); Z(0.035, { ft: 'lowpass', f: 1000, v: 0.36 * v, at, a: 0.002 }); } Z(0.8, { f: 600, to: 1000, q: 0.8, v: 0.24, a: 0.35 }); T(311, 0.3, { bend: [0.9, 1.4, 1.2, 0.9], v: 0.16, a: 0.03, lp: 1500, trill: 1 }); },
  // 大潮
  abbeybell: T => { for (const [k, d, v] of [[1, 2, 0.26], [2, 1.5, 0.2], [2.4, 1.1, 0.13], [3, 0.8, 0.11], [4.02, 0.5, 0.08], [5.4, 0.25, 0.04]]) { T(220 * k, d, { type: 'sine', v, a: 0.003 }); T(220 * k, d * 0.55, { type: 'sine', v: v * 0.75, at: 0.62, a: 0.003 }); } T(440, 0.05, { v: 0.14, a: 0.002 }); T(440, 0.05, { v: 0.1, at: 0.62, a: 0.002 }); },
  gulls: T => { [[0, 1], [0.24, 1.1], [0.46, 1.02], [0.66, 0.92]].forEach(([at, k], i) => { const b = [0.8, 1.3, 1.22, 1, 0.78]; T(1047 * k, 0.19, { type: 'sine', bend: b, v: 0.24 - i * 0.03, at, a: 0.02, sus: 0.7 }); T(1047 * k, 0.18, { type: 'sawtooth', bend: b, v: 0.05, at, a: 0.02, sus: 0.7, lp: 2600 }); T(2094 * k, 0.16, { type: 'sine', bend: b, v: 0.05, at, a: 0.02 }); }); },
  tiderush: (T, Z) => { Z(1.4, { f: 380, to: 1300, q: 0.5, v: 0.6, a: 0.5, sus: 0.7 }); Z(1.2, { ft: 'lowpass', f: 320, to: 520, v: 0.5, a: 0.35, sus: 0.7 }); Z(0.7, { f: 2900, to: 1700, q: 0.7, v: 0.2, at: 0.6, a: 0.2 }); T(98, 0.9, { type: 'sine', to: 165, v: 0.2, a: 0.3, sus: 0.7 }); },
  splash3: (T, Z) => { T(190, 0.28, { type: 'sine', to: 62, v: 0.6, a: 0.003 }); Z(0.06, { f: 1000, q: 0.5, v: 0.5, a: 0.002 }); Z(0.62, { f: 1800, to: 480, q: 0.5, v: 0.55, at: 0.03, a: 0.03 }); T(620, 0.36, { type: 'sine', bend: [1, 1.5, 0.95, 1.25, 0.7, 0.45], v: 0.22, at: 0.05, a: 0.015, sus: 0.7 }); [[0.42, 420], [0.52, 560], [0.6, 470]].forEach(([at, f]) => T(f, 0.06, { type: 'sine', to: f * 1.8, v: 0.16, at, a: 0.005 })); },
  bank: (T, Z, B) => { T(280, 0.06, { type: 'sine', to: 200, v: 0.34, a: 0.002 }); [1319, 1480, 1319, 1760, 1976].forEach((f, i) => { T(f, i === 4 ? 0.3 : 0.07, { v: 0.18, at: 0.04 + i * 0.055, a: 0.002 }); T(f * 2.01, 0.06, { type: 'sine', v: 0.06, at: 0.04 + i * 0.055, a: 0.002 }); }); T(988, 0.26, { v: 0.12, at: 0.26 }); },
  swept: (T, Z) => { [330, 290, 420, 350, 270, 390, 300, 240].forEach((f, i) => T(f, 0.085, { type: 'sine', bend: [1, 0.85, 1.7], v: 0.32 - i * 0.02, at: i * 0.088, a: 0.008 })); Z(0.7, { ft: 'lowpass', f: 700, to: 300, v: 0.3, a: 0.05, sus: 0.6 }); },
  quicksand: (T, Z) => { [[0, 165], [0.13, 208], [0.29, 147]].forEach(([at, f], i) => { T(f, 0.14, { type: 'sine', bend: [1, 0.8, 1.9], v: 0.42, at, a: 0.012 }); T(f * 2, 0.1, { bend: [1, 0.8, 1.9], v: 0.08, at, a: 0.012 }); Z(0.022, { f: 800 + i * 150, q: 1.2, v: 0.24, at: at + 0.12, a: 0.002 }); }); },
};
// 每個音效的響度校正（由 tools/sfx.mjs --level 量出來的倍率；要改大小聲請改那邊的目標表再重算）
const LV = { flip: 0.68, ok: 0.52, back: 0.63, join: 0.63, leave: 0.68, count: 0.35, go: 0.4, whistle: 0.51, tick: 0.68, gold: 0.82, win: 0.56, clap: 3.21, drum: 0.44, boost: 0.72, medal: 0.49, coin: 0.8, coin5: 0.51, drop: 1.01, item: 0.77, roulette: 1.01, cookie: 0.94, jelly: 0.4, yarn: 0.81, gum: 0.24, magnet: 0.26, popper: 0.38, cloud: 0.78, rainbow: 1.07, gumpop: 0.75, boom: 0.43, zap: 0.42, bounce: 0.56, chest: 0.73, chestgold: 0.66, throw: 0.6, sploosh: 0.54, pie: 0.65, hand: 0.27, steal: 0.7, giant: 0.43, x2: 0.6, jackpot: 0.92, pickup: 0.67, hammer: 0.33, swish: 0.94, squirt: 0.35, glove: 0.46, empty: 0.48, nitro: 0.57, turbo: 0.6, pad: 0.91, drift: 0.43, scrape: 0.48, spin: 0.29, cone: 0.92, lap: 0.48, tow: 0.26, revv: 0.31, gate: 0.57, munch: 0.93, grow: 0.28, shrink: 0.35, boing: 0.52, thud: 0.54, stage: 0.57, place: 0.49, burst: 0.67, crate: 1.18, power: 0.71, trap: 0.32, bubblepop: 0.74, airdrop: 0.41, call: 0.48, shake: 0.8, sink: 0.48, rise: 0.83, safe: 0.61, cards: 0.69, kick: 0.55, rim: 0.63, goal: 0.67, owngoal: 0.42, kickoff: 0.42, ballhit: 0.59, chant: 0.52, turn: 0.49, glare: 0.32, caught: 0.3, touch: 0.45, scoop: 0.69, scoopmiss: 0.49, fishget: 0.75, tear: 0.76, newpoi: 0.81, koi: 0.69, pour: 0.46, plate: 0.53, order: 0.67, wasabi: 0.4, toss: 0.56, toro: 0.65, neworder: 0.56, launch: 0.28, fwburst: 0.51, fwbig: 0.47, fizzle: 0.39, crow: 0.44, skycoin: 0.82, merge: 0.5, mochihit: 0.53, mochiland: 0.33, kagami: 0.46, kagamipop: 0.5, clawdown: 0.24, clawgrab: 0.72, clawmiss: 0.36, prizedrop: 0.32, deliver: 0.71, podbump: 0.57, don: 0.36, ka: 1.21, clapp: 1.88, bonok: 0.58, bonmiss: 0.49, bonall: 0.84, slash: 0.73, poof: 0.56, logthud: 0.76, reveal: 0.62, cloudmoon: 0.59, hyoshigi: 0.78, slapcard: 0.91, otetsuki: 0.25, cardfly: 0.63, arrive: 0.63, depart: 0.71, doorchime: 0.58, doorclose: 0.48, trainpass: 0.78, whoosh2: 0.9, board: 0.8, beanthrow: 1.23, beanhit: 0.71, onicry: 0.36, onirun: 0.65, bossroar: 0.52, fukubell: 0.61, masu: 0.84, whirr: 0.17, fluff: 0.42, sell: 0.66, collapse: 0.31, gust: 0.7, reverse: 0.36, boulethrow: 0.48, bouleland: 0.53, clack: 0.73, cochon: 0.92, tape: 0.99, mene: 0.55, trayload: 0.68, clink: 0.49, crash: 0.76, serve: 0.71, bell2: 0.42, burner: 0.3, thermal: 0.62, thunder: 0.41, honk: 0.56, ringpass: 0.73, shuffle: 0.48, drumroll: 0.51, tada2: 0.51, crownon: 0.71, cut: 0.83, sniff: 0.69, digloop: 0.64, found: 0.82, boot: 0.42, boar: 0.34, charge: 0.71, abbeybell: 0.39, gulls: 0.32, tiderush: 0.54, splash3: 0.41, bank: 0.82, swept: 0.74, quicksand: 0.46, dash: 0.6, bump: 0.53, clash: 0.56, jump: 0.65, land: 0.39, slip: 0.31, splash: 0.59, respawn: 0.73, bonk: 0.61, hop: 0.75, crown: 0.88, crownloss: 0.48, tock: 1.06, pop: 0.76, paint: 0.63 };
// 常常疊在一起的音效 [幾秒內算「連著來」, 每多一個小聲多少, 同一瞬間最多幾個]
const DENSE = { burst: [0.3, 0.45, 3], fwburst: [0.35, 0.4, 3], fwbig: [0.5, 0.6, 2], launch: [0.25, 0.3, 4], fishget: [0.12, 0.25, 4], skycoin: [0.1, 0.15, 5], plate: [0.12, 0.25, 4], merge: [0.15, 0.25, 4], mochihit: [0.15, 0.3, 4], mochiland: [0.15, 0.3, 4],
  don: [0.1, 0.35, 3], ka: [0.1, 0.35, 3], clapp: [0.12, 0.3, 4], bonok: [0.12, 0.3, 4], bonmiss: [0.15, 0.5, 3], poof: [0.2, 0.35, 4], slapcard: [0.12, 0.3, 4], beanthrow: [0.15, 0.3, 4], beanhit: [0.12, 0.2, 4], onicry: [0.3, 0.5, 2], whirr: [0.12, 0.4, 4], fluff: [0.1, 0.25, 4], boulethrow: [0.15, 0.3, 4],
  bouleland: [0.15, 0.25, 4], clack: [0.1, 0.25, 4], clink: [0.12, 0.35, 3], crash: [0.2, 0.35, 3], burner: [0.15, 0.4, 4], sniff: [0.2, 0.4, 3], digloop: [0.1, 0.3, 4], swept: [0.25, 0.4, 3], splash3: [0.25, 0.4, 3], bank: [0.15, 0.3, 4], shuffle: [0.08, 0.3, 3], cut: [0.12, 0.3, 4] };
const PMAX = { coin: 2, coin5: 1.6, paint: 3, munch: 2.2, safe: 2, chant: 2.2, fishget: 2, order: 1.8, skycoin: 2, bonok: 2, whirr: 2.6, fluff: 2.2, bank: 1.6, clink: 1.4, clack: 1.4, beanhit: 1.6 }; // 連吃時音高一直往上加也不會變成刺耳的尖叫

// ───────────────────────── 播放 ─────────────────────────
const VOL = 2.1; // 總音量，後面有限幅器擋著不會破
const MUS = 0.6; // 音樂相對音效的比例：讓小聲又常出現的音效（金幣、塗地板）在音樂上面還聽得清楚
const ENG = 0.024; // 引擎聲的音量（墊在音樂底下）
const WIN = Float32Array.from({ length: 65 }, (_, i) => Math.sin(Math.PI * i / 64)); // 圓弧淡入淡出
const AHEAD = 0.28; // 音樂提前排多少秒（遊戲畫面卡一下也不會斷）
export class Sfx {
  // ctx：可以從外面傳入（例如 OfflineAudioContext，這時要自己呼叫 tick()）；平常不用給
  constructor(ctx = null) { this.ac = null; this.ext = ctx; this.mute = false; this.song = null; this.want = null; this.last = {}; this.dense = {}; this.cache = {}; }
  unlock() {
    try {
      if (!this.ac) { const C = globalThis.AudioContext || globalThis.webkitAudioContext; if (!this.ext && !C) return; this.setup(this.ext || new C()); if (!this.ext) setInterval(() => this.tick(), 60); if (this.want) this.music(this.want, this.mv); if (this.ev) this.engine(this.ev); if (!this.ext) globalThis.document?.addEventListener('visibilitychange', () => this.engGate()); }
      if (this.ext) return; if (this.ac.state !== 'running') this.ac.resume?.(); globalThis.speechSynthesis?.getVoices();
    } catch (e) { /* 沒聲音也能玩 */ }
  }
  setup(ac) {
    this.ac = ac; const G = (v, to) => { const g = ac.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
    // 出口：總音量 → 限幅器 → 柔性削頂（0.8 以下完全不動，再大也不會超過 0.98）→ 喇叭
    const sc = (this.sc = ac.createWaveShaper()), cv = new Float32Array(8193); for (let i = 0; i < 8193; i++) { const x = (i - 4096) / 2048, a = Math.abs(x); cv[i] = Math.sign(x) * (a < 0.8 ? a : 0.8 + 0.18 * Math.tanh((a - 0.8) / 0.18)); } sc.curve = cv; sc.connect(ac.destination);
    const half = G(0.5, sc), cp = (this.cp = ac.createDynamicsCompressor()); cp.threshold.value = -9; cp.ratio.value = 12; cp.attack.value = 0.002; cp.release.value = 0.12; cp.connect(half);
    this.out = G(this.mute ? 0 : VOL, cp); this.mus = G(0.3, G(MUS, this.out));
    // 雜訊與一個小小的戶外殘響（音樂用得多、音效只沾一點）
    const n = ac.sampleRate * 2, b = (this.nb = ac.createBuffer(1, n, ac.sampleRate)), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    const m = Math.floor(ac.sampleRate * 1.1), ir = ac.createBuffer(2, m, ac.sampleRate); for (let c = 0; c < 2; c++) { const x = ir.getChannelData(c); let lp = 0; for (let i = 0; i < m; i++) { lp += ((Math.random() * 2 - 1) - lp) * (0.55 - 0.4 * i / m); x[i] = i < ac.sampleRate * 0.012 ? 0 : lp * Math.exp(-6.5 * i / m) * (1 - i / m); } }
    const rv = (this.rv = ac.createConvolver()); rv.buffer = ir; rv.connect(this.out); this.fx = G(1, this.out); this.fx.connect(G(0.1, rv));
    this.mrv = G(0, rv); this.mus.connect(G(MUS, this.mrv)); this.lfo = {};
    // 觀眾
    const s = ac.createBufferSource(), f = (this.cf = ac.createBiquadFilter()), g = (this.cg = G(0, this.out)); s.buffer = b; s.loop = true; f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 0.5; s.connect(f).connect(g); s.start();
  }
  toggle() { this.mute = !this.mute; if (this.out) this.out.gain.setTargetAtTime(this.mute ? 0 : VOL, this.ac.currentTime, 0.05); if (this.mute) globalThis.speechSynthesis?.cancel(); return this.mute; }
  crowd(v) { if (this.cg) { const t = this.ac.currentTime; this.cg.gain.setTargetAtTime(0.012 + v * v * 0.1, t, 0.25); this.cf.frequency.setTargetAtTime(650 + v * 900, t, 0.3); } }

  // 卡丁車引擎：全場共用一個持續的聲音。v 是平均車速：0 淡出關掉、0.3 怠速、1 正常、1.5 開氮氣；每一格都呼叫也沒關係
  engine(v) {
    v = Math.min(1.5, Math.max(0, +v || 0)); this.ev = v; const ac = this.ac; if (!ac) return; const t = ac.currentTime; let q = this.eng;
    if (!v) { if (q) { q.g.gain.setTargetAtTime(0, t, 0.12); for (const s of q.src) s.stop(t + 1.2); this.eng = null; } return; }
    if (q && Math.abs(q.v - v) < 0.015) return;
    if (!q) {
      const G = (x, to) => { const g = ac.createGain(); g.gain.value = x; g.connect(to); return g; }, src = [], O = (type, f) => { const o = ac.createOscillator(); o.type = type; o.frequency.value = f; src.push(o); return o; };
      q = this.eng = { src, gate: G(globalThis.document?.hidden && !this.ext ? 0 : 1, this.out) }; q.g = G(0, q.gate); const put = G(0.75, q.g); q.lp = ac.createBiquadFilter(); q.lp.type = 'lowpass'; q.lp.Q.value = 0.5; q.lp.connect(put);
      q.osc = [['triangle', 1, 0.5], ['sawtooth', 1.006, 0.24], ['triangle', 2.01, 0.3], ['square', 3.02, 0.05]].map(([type, k, a]) => { const o = O(type, 60 * k); o.connect(G(a, q.lp)); return [o.frequency, k]; });
      q.put = O('sine', 8); q.pd = G(0.22, put.gain); q.put.connect(q.pd); // 噗噗噗的起伏
      for (const [f, d] of [[0.31, 38], [0.83, 24], [2.3, 12]]) { const l = O('sine', f), g = ac.createGain(); g.gain.value = d; l.connect(g); for (const o of src.slice(0, 4)) g.connect(o.detune); } // 音高一直慢慢飄，才不會變成固定的嗡嗡聲
      const n = ac.createBufferSource(); n.buffer = this.nb; n.loop = true; q.bp = ac.createBiquadFilter(); q.bp.type = 'bandpass'; q.bp.Q.value = 0.7; q.air = G(0, put); n.connect(q.bp).connect(q.air); src.push(n); for (const s of src) s.start(t);
    }
    const k = q.v == null ? 0.001 : 0.16, S = (p, x) => p.setTargetAtTime(x, t, k), f = 72 * 2 ** (v * 1.15); q.v = v;
    for (const [p, m] of q.osc) S(p, f * m); S(q.lp.frequency, 380 + v * 850); S(q.put.frequency, 6 + v * 9); S(q.pd.gain, 0.26 - v * 0.1); S(q.bp.frequency, 350 + v * 750); S(q.air.gain, 0.05 + v * 0.16);
    q.g.gain.setTargetAtTime(ENG * (0.55 + v * 0.45), t, 0.16);
  }
  engGate() { if (this.eng) this.eng.gate.gain.setTargetAtTime(globalThis.document?.hidden ? 0 : 1, this.ac.currentTime, 0.05); } // 分頁切走時引擎也要安靜

  // 顫音共用振盪器：每秒 rate 次、上下 depth 音分
  wob(rate, depth) { const k = rate + ':' + depth; if (!this.lfo[k]) { const o = this.ac.createOscillator(), g = this.ac.createGain(); o.frequency.value = rate; g.gain.value = depth; o.connect(g); o.start(); this.lfo[k] = g; } return this.lfo[k]; }
  // 樂音。f 頻率、d 秒數；o：type 波形、v 音量、a 起音、sus 持續音量比例（不給就是撥弦式衰減）、to 滑到的頻率、bend 頻率倍率折線、
  //   lp→lp2 低通、det 失諧、win 用圓弧淡入淡出（給會連續觸發的聲音）、vib 顫音深度、trill 快速抖音、at 延遲或 when 絕對時間、bus 出口
  tone(f, d, o = {}) {
    const ac = this.ac; if (!ac || this.mute) return; const t = o.when ?? ac.currentTime + (o.at || 0), s = ac.createOscillator(), g = ac.createGain(), v = o.v ?? 0.14, a = Math.min(o.a ?? 0.008, d * 0.4);
    s.type = o.type || 'triangle'; s.frequency.setValueAtTime(f * (o.bend ? o.bend[0] : 1), t); if (o.to) s.frequency.exponentialRampToValueAtTime(o.to, t + d); if (o.bend) o.bend.forEach((k, i) => { if (i) s.frequency.exponentialRampToValueAtTime(f * k, t + d * i / (o.bend.length - 1)); });
    if (o.det) s.detune.value = o.det; if (o.vib) this.wob(5.6, o.vib).connect(s.detune); if (o.trill) this.wob(24, 90).connect(s.detune);
    if (o.win) g.gain.setValueCurveAtTime(WIN.map(x => x * v), t, d); else { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + a); if (o.sus) g.gain.linearRampToValueAtTime(v * o.sus, t + Math.max(a, d - Math.min(0.07, d * 0.35))); g.gain.exponentialRampToValueAtTime(0.0001, t + d); g.gain.linearRampToValueAtTime(0, t + d + 0.01); }
    let n = s; if (o.lp) { const q = ac.createBiquadFilter(); q.type = 'lowpass'; q.frequency.setValueAtTime(o.lp, t); if (o.lp2) q.frequency.exponentialRampToValueAtTime(o.lp2, t + d); n = s.connect(q); } n.connect(g).connect(o.bus || this.fx); s.start(t); s.stop(t + d + 0.03);
  }
  // 濾過的雜訊。o：ft 濾波種類、f→to 中心頻率、q、v、a、at／when、bus
  noise(d, o = {}) { const ac = this.ac; if (!ac || this.mute) return; const t = o.when ?? ac.currentTime + (o.at || 0), s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = this.nb; s.loop = true; f.type = o.ft || 'bandpass'; f.frequency.setValueAtTime(o.f || 1200, t); if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, t + d); f.Q.value = o.q || 0.8; if (o.win) g.gain.setValueCurveAtTime(WIN.map(x => x * o.v), t, d); else { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(o.v ?? 0.2, t + Math.min(o.a ?? 0.006, d * 0.7)); if (o.sus) g.gain.linearRampToValueAtTime(o.v * o.sus, t + d * 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t + d); g.gain.linearRampToValueAtTime(0, t + d + 0.01); } s.connect(f).connect(g).connect(o.bus || this.fx); s.start(t, Math.random() * 1.9); s.stop(t + d + 0.03); }
  // 小鐘：基音＋很快消失的泛音
  bell(f, d, v = 0.2, o = {}) { this.tone(f, d, { ...o, v, a: 0.003 }); this.tone(f * 2, d * 0.7, { ...o, type: 'sine', v: v * 0.35, a: 0.003 }); if (f < 2600) this.tone(f * 3.01, d * 0.3, { ...o, type: 'sine', v: v * 0.16, a: 0.002 }); }

  // 播一個音效。o.p 音高倍率、o.v 音量倍率。同一瞬間（50 毫秒內）疊了好幾個同名的，會自動變小聲，超過 8 個就不再加
  play(name, o = {}) {
    const S = SOUNDS[name], ac = this.ac; if (!S || !ac || this.mute) return; const now = ac.currentTime, l = this.last[name]; let n = 1; if (l && now - l.t < 0.05) { n = ++l.n; if (n > (DENSE[name]?.[2] ?? 8)) return; } else this.last[name] = { t: now, n: 1 };
    let c = 0; const D = DENSE[name]; if (D) { const h = (this.dense[name] = (this.dense[name] || []).filter(t => now - t < D[0])); c = h.length; h.push(now); } /* 最近已經響了幾個，越多越小聲 */
    const p = Math.min(PMAX[name] || 4, Math.max(0.25, o.p || 1)), k = (o.v ?? 1) * (LV[name] || 1) * (n > 1 ? 0.6 / n : 1) / (1 + c * (D ? D[1] : 0)); if (!(k > 0)) return;
    const X = (q, v) => { const r = { ...q, v: (q.v ?? v) * k }; if (p !== 1) for (const i of ['to', 'lp', 'lp2']) if (r[i]) r[i] *= p; return r; };
    S((f, d, q = {}) => this.tone(f * p, d, X(q, 0.14)), (d, q = {}) => this.noise(d, { ...X(q, 0.2), f: (q.f || 1200) * p }), (f, d, v = 0.2, at = 0) => this.bell(f * p, d, v * k, { at }), c);
  }

  // 音樂先停（true）、接著放（false）、'dip' 假裝要停（頓一下）
  hold(s) {
    const ac = this.ac; if (!ac) return; const t = ac.currentTime, g = this.mus.gain, v = this.mv ?? 0.3;
    if (s === 'dip') { if (this.hd == null) { g.cancelScheduledValues(t); g.setTargetAtTime(v * 0.1, t, 0.03); g.setTargetAtTime(v, t + 0.32, 0.05); } return; }
    const q = this.song, was = this.pos(); if (s && this.hd == null) { this.hd = t; if (q) this.cut(q, 0.02); } else if (!s && this.hd != null) { if (q) { while (q.i + q.loop > 0 && this.time(q, -1) >= this.hd) if (--q.i < 0) { q.i = q.ev.length - 1; q.loop--; } q.t0 += t - this.hd + 0.03; q.old = null; q.min = was ?? 0; q.bus = this.bus(); } this.hd = null; }
  }
  // 用瀏覽器內建的語音念出來（有中文語音才念；沒有就算了，畫面上本來就有字）
  say(text) { try { const S = globalThis.speechSynthesis; if (!S || this.mute || !globalThis.SpeechSynthesisUtterance) return; const vs = S.getVoices(), v = vs.find(x => /zh[-_]TW/i.test(x.lang)) || vs.find(x => /^zh/i.test(x.lang)); if (!v) return; const u = new SpeechSynthesisUtterance(text); u.voice = v; u.lang = v.lang; u.rate = 1.25; u.pitch = 1.15; S.cancel(); S.speak(u); } catch (e) { /* 沒有語音也能玩 */ } }
  bus() { const g = this.ac.createGain(); g.gain.value = SONG[this.want]?.gain ?? 1; g.connect(this.mus); return g; } // 每首歌一條自己的線路，換歌時舊的音可以乾淨地收掉
  cut(q, k) { q.bus.gain.setTargetAtTime(0, this.ac.currentTime, k); }
  // 換音樂；name 給 null 就停。同一首只改音量
  music(name, vol = 0.3) {
    name = SONG[name] ? name : null; this.want = name; this.mv = vol; if (!this.ac) return; if (this.hd != null) this.hold(false); const t = this.ac.currentTime, g = this.mus.gain;
    if (name === (this.song?.name ?? null)) { if (name) g.setTargetAtTime(vol, t, 0.2); return; }
    if (this.song) this.cut(this.song, name ? 0.05 : 0.15); this.song = null; if (!name) return;
    const s = SONG[name], a = (this.cache[name] ||= arrange(s)); g.cancelScheduledValues(t); g.setTargetAtTime(vol, t, 0.05); this.mrv.gain.setTargetAtTime(s.wet, t, 0.05);
    this.song = { name, s, len: a.len, ev: a.ev, i: 0, loop: 0, t0: t + 0.12, sp: 1, bus: this.bus() };
  }
  // 節奏用的時鐘 ───
  // restart()：現在這首立刻從第 0 拍開始（0.03 秒後出第一聲）。pos()：從第 0 拍到現在幾秒，第 0 拍的那一瞬間就是 0；
  // 循環不歸零、只會往前。用的是「曲子裡的位置」：tempo(1.15) 時會走得比時鐘快 1.15 倍，所以 pos × bpm ÷ 60 永遠是現在第幾拍。
  // hold(true) 時停住；沒有音樂、還沒解鎖（context 不是 running）時回傳 null
  restart() {
    const q = this.song, ac = this.ac; if (!q || !ac) return; const t = ac.currentTime, g = this.mus.gain; this.cut(q, 0.008); this.hd = null; g.cancelScheduledValues(t); g.setValueAtTime(this.mv ?? 0.3, t);
    this.song = { ...q, i: 0, loop: 0, t0: t + 0.03, min: 0, old: null, bus: this.bus() }; this.tick();
  }
  pos() {
    const q = this.song, ac = this.ac; if (!q || !ac || (!this.ext && ac.state !== 'running')) return null; const t = this.hd ?? ac.currentTime, o = q.old && t < q.old.until ? q.old : q;
    const next = (q.loop * q.len + q.ev[q.i][0]) * 30 / q.s.bpm; return Math.max(q.min || 0, Math.min((t - o.t0) * o.sp, next)); // 不會超過下一個還沒排出去的音：卡住時跟著音樂一起停
  }
  latency() { const ac = this.ac; return ac ? (ac.baseLatency || 0) + (ac.outputLatency || 0) : 0; } // 聲音從排程到喇叭大約晚幾秒（瀏覽器估的，不含電視本身的延遲）
  time(q, off = 0) { let i = q.i + off, l = q.loop; if (i < 0) { i += q.ev.length; l--; } return q.t0 + (l * q.len + q.ev[i][0]) * 30 / q.s.bpm / q.sp; }
  // 變速：從「下一個還沒排出去的音」開始變，已經排好的不動，所以不會搶拍也不會重疊
  tempo(k) { const q = this.song; if (!q || !this.ac || q.sp === k || !(k > 0)) return; const w = this.time(q), old = { t0: q.t0, sp: q.sp, until: w }; q.sp = k; q.t0 += w - this.time(q); q.old = old; }
  tick() {
    const q = this.song, ac = this.ac; if (!q || this.hd != null || (!this.ext && ac.state !== 'running') || globalThis.document?.hidden && !this.ext) return;
    const late = ac.currentTime - this.time(q); if (late > 0.03) { q.min = this.pos() ?? 0; q.t0 += late + 0.05; q.old = null; } // 分頁切走或卡住再回來：從停下的地方接著放（靜音時照樣往前走，只是不出聲，這樣時鐘不會停）
    for (let n = 0; n < 200; n++) { const w = this.time(q); if (w > ac.currentTime + AHEAD) break; this.note(q.ev[q.i], w, 30 / q.s.bpm / q.sp, q.bus); if (++q.i >= q.ev.length) { q.i = 0; q.loop++; } }
  }
  note([, k, m, len, v], when, e, bus) {
    const f = m && hz(m), d = Math.max(0.07, len * e), o = { when, bus }, T = (x, y, z) => this.tone(x, y, { ...o, ...z, v: z.v * v }), Z = (y, z) => this.noise(y, { ...o, ...z, v: z.v * v });
    switch (k) {
      case 'calliope': T(f, d, { type: 'square', v: 0.075, a: 0.018, sus: 0.85, lp: 2800, vib: 11 }); T(f, d, { v: 0.2, a: 0.022, sus: 0.85, vib: 11 }); T(f * 2, d, { type: 'sine', v: 0.05, a: 0.03, sus: 0.7, vib: 11 }); Z(0.05, { f: f * 2, q: 2, v: 0.05 }); break; // 汽笛風琴
      case 'flute': T(f, d, { v: 0.17, a: 0.03, sus: 0.85, vib: 9 }); T(f * 2, d, { type: 'sine', v: 0.035, a: 0.04, sus: 0.7, vib: 9 }); Z(0.06, { f: f * 2, q: 2, v: 0.03, a: 0.02 }); break;
      case 'toy': T(f, d, { type: 'square', v: 0.115, a: 0.008, sus: 0.65, lp: 3400, lp2: 1500 }); T(f, d, { v: 0.21, a: 0.006, sus: 0.65 }); T(f * 2, Math.min(d, 0.12), { type: 'sine', v: 0.09, a: 0.003 }); Z(0.015, { f: 3000, v: 0.05, a: 0.002 }); break; // 玩具小號＋木琴的敲擊頭
      case 'zip': T(f, d, { type: 'square', v: 0.12, a: 0.006, sus: 0.7, lp: 3600, lp2: 1800, vib: 7 }); T(f, d, { v: 0.2, a: 0.006, sus: 0.7, vib: 7 }); T(f / 2, d, { type: 'sawtooth', v: 0.05, a: 0.008, sus: 0.6, lp: 1500 }); Z(0.012, { f: 3200, v: 0.05, a: 0.002 }); break; // 玩具電子琴（race 主奏）
      case 'chip': T(f, d, { type: 'square', v: 0.115, a: 0.004, sus: 0.55, lp: 4200, lp2: 2400 }); T(f, d, { v: 0.16, a: 0.004, sus: 0.6 }); this.tone(f, d * 0.8, { bus, when: when + e * 1.5, type: 'square', v: 0.028 * v, a: 0.004, lp: 2600 }); break; // 八位元主奏＋一聲小小的回音
      case 'fue': T(f, d, { v: 0.19, a: 0.014, sus: 0.85, vib: 14, bend: [0.955, 1, 1, 1, 1, 1, 1, 1] }); T(f * 2, d, { type: 'sine', v: 0.075, a: 0.02, sus: 0.7, vib: 14 }); T(f * 3, d * 0.6, { type: 'sine', v: 0.018, a: 0.015 }); Z(Math.min(d, 0.16), { f: f * 2, q: 1.6, v: 0.07, a: 0.01 }); break; // 祭典的笛子：一點氣音、從下面滑上來
      case 'yfue': T(f, d, { type: 'sine', v: 0.17, a: 0.09, sus: 0.75, vib: 16, bend: [0.97, 1, 1, 1, 1, 1] }); T(f * 2, d, { v: 0.022, a: 0.12, sus: 0.6, vib: 16 }); Z(d * 0.8, { f: f * 2, q: 1.4, v: 0.03, a: 0.08 }); break; // 遠遠的笛子
      case 'koto': { const l = Math.min(1.9, Math.max(0.9, d * 1.5)); T(f, l, { v: 0.29, a: 0.003, lp: 3600, lp2: 900 }); T(f * 2, l * 0.5, { type: 'sine', v: 0.075, a: 0.002 }); T(f * 3, l * 0.22, { type: 'sine', v: 0.035, a: 0.002 }); Z(0.012, { f: 2600, v: 0.05, a: 0.002 }); break; }
      case 'shami': { const l = Math.min(0.24, Math.max(0.14, d)); T(f, l, { type: 'sawtooth', v: 0.085, a: 0.002, lp: 3200, lp2: 700 }); T(f, l * 1.1, { v: 0.1, a: 0.002 }); Z(0.014, { f: 1900, q: 0.8, v: 0.13, a: 0.002 }); break; } // 三味線：撥子打在皮上「叮」
      case 'O': T(128, 0.32, { type: 'sine', bend: [1.25, 0.8, 0.62], v: 0.52, a: 0.003 }); T(196, 0.12, { to: 128, v: 0.15, a: 0.003 }); Z(0.05, { ft: 'lowpass', f: 700, v: 0.2, a: 0.003 }); break;
      case 'pluck': T(f, 0.62, { v: 0.34, a: 0.003, lp: 1500, lp2: 380 }); T(f, 0.5, { type: 'sine', v: 0.16, a: 0.004 }); T(f * 2, 0.24, { type: 'sine', v: 0.11, a: 0.002 }); T(f * 3, 0.1, { type: 'sine', v: 0.05, a: 0.002 }); Z(0.012, { f: 1300, v: 0.08, a: 0.002 }); break; // 撥弦低音
      case 'gtr': T(f, 0.85, { v: 0.15, a: 0.003, lp: 2600, lp2: 700 }); T(f * 2, 0.4, { type: 'sine', v: 0.05, a: 0.002 }); T(f * 3, 0.16, { type: 'sine', v: 0.025, a: 0.002 }); Z(0.01, { f: 2300, v: 0.04, a: 0.002 }); break; // 尼龍弦吉他
      case 'shaku': T(f, d, { type: 'sine', v: 0.115, a: 0.1, sus: 0.8, vib: 20, bend: [0.94, 0.99, 1, 1, 1, 1, 1, 0.99] }); T(f * 2, d, { type: 'sine', v: 0.04, a: 0.14, sus: 0.7, vib: 20 }); T(f, d, { v: 0.03, a: 0.12, sus: 0.7 }); Z(d * 0.9, { f, q: 2.2, v: 0.1, a: 0.06, sus: 0.6 }); Z(0.09, { f: f * 2.4, q: 1, v: 0.08, a: 0.02 }); break; // 尺八：氣音很多，音從下面慢慢上來
      case 'whis': T(f, d, { type: 'sine', v: 0.21, a: 0.045, sus: 0.8, vib: 15, bend: [0.97, 1, 1, 1, 1, 1] }); T(f * 2, d, { type: 'sine', v: 0.012, a: 0.06, sus: 0.7 }); Z(d * 0.8, { f, q: 5, v: 0.05, a: 0.04 }); break; // 口哨
      case 'accord': for (const [x, y] of [[-15, 0.055], [0, 0.07], [15, 0.055]]) T(f, d, { type: 'sawtooth', v: y, a: 0.028, sus: 0.9, lp: 3000, lp2: 2300, det: x }); T(f, d, { type: 'square', v: 0.035, a: 0.03, sus: 0.9, lp: 1600 }); T(f / 2, d, { v: 0.04, a: 0.03, sus: 0.85 }); Z(0.035, { f: 1900, q: 1, v: 0.03, a: 0.01 }); break; // 手風琴：三片簧各差一點點音準，自己打出顫音；開頭一點風箱和按鍵聲
      case 'reeds': for (const x of [-10, 10]) T(f, d, { type: 'sawtooth', v: 0.032, a: 0.018, sus: 0.75, lp: 1700, det: x }); T(f, d, { v: 0.055, a: 0.018, sus: 0.7 }); break; // 手風琴左手的和弦
      case 'D': T(150, 0.3, { type: 'sine', bend: [1.3, 0.8, 0.6], v: 0.66, a: 0.002 }); T(230, 0.1, { to: 150, v: 0.24, a: 0.002 }); Z(0.03, { ft: 'lowpass', f: 1300, v: 0.34, a: 0.002 }); break;
      case 'X': T(830, 0.05, { to: 780, v: 0.26, a: 0.002 }); T(1660, 0.03, { type: 'sine', v: 0.12, a: 0.002 }); Z(0.026, { f: 1900, q: 0.9, v: 0.42, a: 0.002 }); break;
      case 'R': T(880, 0.035, { v: 0.09, a: 0.002 }); Z(0.022, { f: 1700, q: 1, v: 0.16, a: 0.002 }); break;
      case 'M': T(392, 0.06, { to: 340, v: 0.12, a: 0.002 }); Z(0.05, { f: 1500, q: 0.8, v: 0.15, a: 0.002 }); break;
      case 'N': { const l = v > 0.8 ? 0.16 : 0.05; T(2090, l, { type: 'sine', v: 0.055, a: 0.002 }); T(3190, l * 0.8, { type: 'sine', v: 0.032, a: 0.002 }); Z(0.014, { f: 4500, v: 0.05, a: 0.002 }); break; }
      case 'P': for (const x of [0, 0.011, 0.02]) this.noise(0.06, { ...o, when: when + x, f: 1250 + x * 22000, q: 1.3, v: 0.2 * v, a: 0.002 }); break;
      case 'Q': for (let i = 0; i < 2; i++) this.tone(4180, 0.42, { ...o, when: when + i * 0.6, type: 'sine', v: 0.03 * v, a: 0.12, sus: 0.7, trill: 1 }); break;
      case 'brass': for (const x of [-7, 7]) T(f, d, { type: 'sawtooth', v: 0.105, a: 0.02, det: x, lp: 2900, lp2: 1500, sus: 0.8 }); T(f, d, { v: 0.1, a: 0.02, sus: 0.8, vib: 6 }); break;
      case 'reed': T(f, d, { type: 'square', v: 0.075, a: 0.015, sus: 0.8, lp: 1800 }); T(f, d, { type: 'sine', v: 0.1, a: 0.015, sus: 0.8 }); break;
      case 'bells': this.bell(f, Math.max(0.35, d), 0.2 * v, o); T(f, d, { type: 'sine', v: 0.08, a: 0.02, sus: 0.8 }); break;
      case 'glock': this.bell(f, 0.42, 0.17 * v, o); break;
      case 'bass': T(f, d, { v: 0.24, a: 0.008, sus: 0.55 }); T(f * 2, d * 0.7, { type: 'square', v: 0.045, a: 0.006, lp: 700 }); T(f, d, { type: 'sine', v: 0.1, a: 0.008, sus: 0.6 }); break;
      case 'comp': T(f, d, { v: 0.15, a: 0.006, sus: 0.45 }); T(f, d * 0.8, { type: 'square', v: 0.06, a: 0.006, lp: 2100, sus: 0.4 }); break;
      case 'K': T(135, 0.15, { type: 'sine', to: 52, v: 0.55, a: 0.003 }); Z(0.015, { f: 1500, v: 0.06, a: 0.002 }); break;
      case 'S': Z(0.1, { f: 2100, q: 0.6, v: 0.36, a: 0.002 }); T(210, 0.06, { to: 160, v: 0.1, a: 0.002 }); break;
      case 'H': Z(0.035, { ft: 'highpass', f: 7000, v: 0.1, a: 0.002 }); break;
      case 'T': Z(0.07, { f: 8200, q: 1.6, v: 0.16, a: 0.004 }); break;
      case 'W': T(1050, 0.045, { type: 'sine', to: 930, v: 0.09, a: 0.002 }); break;
      case 'C': Z(1.1, { ft: 'highpass', f: 5000, v: 0.07, a: 0.004 }); break;
    }
  }
}
