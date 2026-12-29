// 全遊戲共用的設定：角色、玩家色、道具、介面色。大螢幕、手機、美術模組都從這裡拿，不要各自寫一份。
// 這個檔不碰瀏覽器，Node 測試也用得到。

// 八種毛孩。id 用在程式與連線；name 顯示給玩家看。
export const SPECIES = [
  { id: 'corgi', name: '柯基' },
  { id: 'samoyed', name: '薩摩耶' },
  { id: 'cat', name: '三花貓' },
  { id: 'bunny', name: '兔子' },
  { id: 'duck', name: '小鴨' },
  { id: 'penguin', name: '企鵝' },
  { id: 'panda', name: '熊貓' },
  { id: 'frog', name: '青蛙' },
];
export const SPECIES_IDS = SPECIES.map(s => s.id);
export const speciesName = id => SPECIES.find(s => s.id === id)?.name || '毛孩';

// 八個玩家色：領巾、腳下圓環、名牌、手機底色都用這個。hex 是主色，deep 是壓暗（文字底、陰影），soft 是淡色（手機背景漸層）。
export const PCOLORS = [
  { id: 'red', name: '紅', hex: '#ff4d4d', deep: '#b3202a', soft: '#ffb3ad' },
  { id: 'blue', name: '藍', hex: '#3d8bff', deep: '#1d4fb8', soft: '#b5d3ff' },
  { id: 'yellow', name: '黃', hex: '#ffc928', deep: '#b87a00', soft: '#ffe9a1' },
  { id: 'green', name: '綠', hex: '#3fcf6e', deep: '#1c8442', soft: '#b4efc5' },
  { id: 'purple', name: '紫', hex: '#a26bff', deep: '#5b2fc0', soft: '#d9c6ff' },
  { id: 'orange', name: '橘', hex: '#ff8a2b', deep: '#b4500a', soft: '#ffd0a6' },
  { id: 'pink', name: '粉', hex: '#ff6fb5', deep: '#b82e77', soft: '#ffc6e1' },
  { id: 'teal', name: '青', hex: '#1fc8c0', deep: '#0d7f7a', soft: '#a9ece8' },
];
export const MAXP = 8; // 一場最多八隻

// 道具。kind：'toy' 玩具箱開出來的，拿在手上按 B 丟出去｜'buff' 金寶箱開出來的，一碰到當場生效。
// w0／w1：領先者／墊底者抽到的權重（中間名次線性內插）——落後的人抽到的比較強。secs：Buff 持續幾秒。
export const ITEMS = [
  { id: 'yarn', kind: 'toy', name: '毛線球', say: '往前滾，撞飛對手', w0: 3, w1: 3 },
  { id: 'splash', kind: 'toy', name: '水球', say: '丟出去炸開，被潑到跑不快', w0: 3, w1: 3 },
  { id: 'pie', kind: 'toy', name: '奶油派', say: '砸到臉，左右顛倒', w0: 3, w1: 3 },
  { id: 'popper', kind: 'toy', name: '彩紙炸彈', say: '丟出去，馬上爆炸', w0: 2, w1: 3 },
  { id: 'hand', kind: 'toy', name: '黏黏手', say: '黏到人就搶他的金幣', w0: 1.5, w1: 3 },
  { id: 'jelly', kind: 'toy', name: '果凍', say: '放在身後當陷阱', w0: 3.5, w1: 1.2 },
  { id: 'cloud', kind: 'toy', name: '打雷雲', say: '電到其他所有人', w0: 0, w1: 2.2 },
  { id: 'cookie', kind: 'buff', name: '肉球餅乾', say: '加速！撞到人就撞飛', w0: 3, w1: 3, secs: 4 },
  { id: 'gum', kind: 'buff', name: '泡泡糖護罩', say: '擋下一次攻擊', w0: 4, w1: 1.5, secs: 10 },
  { id: 'magnet', kind: 'buff', name: '磁鐵', say: '吸附近的金幣', w0: 3, w1: 2.5, secs: 7 },
  { id: 'giant', kind: 'buff', name: '巨大罐罐', say: '變大！碰到誰誰飛', w0: 1, w1: 3, secs: 6 },
  { id: 'x2', kind: 'buff', name: '幸運草', say: '撿到的金幣算兩倍', w0: 2, w1: 3, secs: 8 },
  { id: 'jackpot', kind: 'buff', name: '金幣噴泉', say: '當場 +5', w0: 2.5, w1: 2.5 },
  { id: 'rainbow', kind: 'buff', name: '彩虹星', say: '無敵！', w0: 0, w1: 2.5, secs: 5 },
];
// 玩具大亂鬥的武器。n：可以用幾次
export const WEAPONS = [
  { id: 'hammer', name: '充氣槌', say: '把人打扁', n: 5 },
  { id: 'gun', name: '水槍', say: '遠遠噴人', n: 8 },
  { id: 'glove', name: '彈簧拳', say: '一拳打飛', n: 4 },
  { id: 'gold', name: '黃金槌', say: '打到就噴一堆金幣', n: 5 },
];
export const weaponOf = id => WEAPONS.find(w => w.id === id) || null;
// 水果地板的六種水果（顏色＝那塊地板的顏色；圖示在 icons.js 的 icon(id)）
export const FRUITS = [
  { id: 'apple', name: '蘋果', color: '#ff5a4f' },
  { id: 'orange', name: '橘子', color: '#ff9838' },
  { id: 'banana', name: '香蕉', color: '#ffd23f' },
  { id: 'pear', name: '梨子', color: '#57cc5a' },
  { id: 'berry', name: '藍莓', color: '#4cb8ff' },
  { id: 'grape', name: '葡萄', color: '#8f6bff' },
];
// 水球迷宮的強化（炸開禮物箱會掉出來）。max：最多疊到幾
export const MAZE_UPS = [
  { id: 'plus', name: '水球 +1', say: '可以多放一顆', w: 4 },
  { id: 'long', name: '水柱 +1', say: '水柱噴得更遠', w: 4 },
  { id: 'skate', name: '溜冰鞋', say: '跑得更快', w: 2.2 },
];
export const upOf = id => MAZE_UPS.find(u => u.id === id) || null, fruitOf = id => FRUITS.find(f => f.id === id) || null;
export const ITEM_IDS = ITEMS.map(i => i.id);
export const itemOf = id => ITEMS.find(i => i.id === id) || null;

// 介面用色（跟《爪速全開》同一家：深藍底、黃色重點）
export const UI = {
  navy: '#102449', ink: '#0a1733', cream: '#fff8ea', white: '#fffdf7', yellow: '#ffcf33', gold: '#ffc61a',
  red: '#ff5a4f', teal: '#19c3b1', sky: '#4cc3ff', grape: '#8f6bff', pink: '#ff7eb6', green: '#57cc5a', orange: '#ff9838',
};

// 場景用的糖果色（遊樂園的帳篷、旗子、氣球、燈泡）
export const CANDY = ['#ff4d5e', '#ff9838', '#ffd23f', '#5fd6b7', '#4cb8ff', '#8f6bff', '#ff7eb6', '#fff3dc'];

// ───────── 場地與鏡頭 ─────────
// 場地大小跟人數走：4 人以下用小場地（毛孩在畫面上比較大），5 人以上用大場地。hw／hd 是半寬（X）與半深（Z）。
export const ARENA = {
  rect: n => (n <= 4 ? { hw: 8, hd: 4.8 } : n <= 6 ? { hw: 9, hd: 5.4 } : { hw: 10, hd: 6 }),
  round: n => (n <= 4 ? { r: 5 } : n <= 6 ? { r: 5.5 } : { r: 6 }),
};
// 比賽鏡頭：固定從南邊斜上方往北看（俯角約 39 度），整個場地剛好入鏡，下面 17% 留給計分卡，上面三分之一是場地後方的樂園。
// 高的東西在比賽鏡頭裡只看得到下半截：離場地後緣越遠，能入鏡的高度越低（z = -8 約 5.7、z = -12 約 4、z = -16 約 2.3，大場地）。
export function gameCam(hw = 10, hd = 6) { const k = Math.max(hw / 10, hd / 6); return { p: [0, 18 * k, 21.5 * k], l: [0, 0, -1 * k], f: 32, focus: 28.8 * k, range: 15 * k, dof: 0.7 }; }
// 圓形場地的比賽鏡頭：俯角低一點（約 33 度），舞台在畫面上比較大，也比較看得出跳多高
export function roundCam(r = 6) { const k = r / 6; return { p: [0, 12 * k, 18.5 * k], l: [0, 0, 0], f: 34, focus: 22 * k, range: 13 * k, dof: 0.7 }; }
export const CAM = {
  lobby: { p: [0, 3.2, 13.5], l: [0, 1.9, 0], f: 34, focus: 14.5, range: 17, dof: 0.42 }, // 大廳：低角度，前景一排毛孩，後面是樂園大門與天際線
  wide: { p: [-20, 15, 32], l: [0, 3, -8], f: 38, focus: 42, range: 40, dof: 0.35 }, // 空拍整座樂園（開場、選單背景）
  podium: { p: [0, 2.7, 9.5], l: [0, 1.7, 0], f: 30, focus: 9.5, range: 9, dof: 0.6 }, // 頒獎台特寫
};
