// 設施清單。要加新設施：在 games/ 多一個檔，這裡 import 並放進 GAMES（順序就是樂園巡迴的順序，最後一項金幣加倍）。
import rain from './rain.js';
import crown from './crown.js';
import mill from './mill.js';
import paint from './paint.js';
import bomb from './bomb.js';
import ring from './ring.js';
import brawl from './brawl.js';
import run from './run.js';
import kart from './kart.js';
import maze from './maze.js';
import fruit from './fruit.js';
import ball from './ball.js';
import daruma from './daruma.js';
import kingyo from './kingyo.js';
import sushi from './sushi.js';
import hanabi from './hanabi.js';
import mochi from './mochi.js';
import crane from './crane.js';
import bon from './bon.js';
import ninja from './ninja.js';
import karuta from './karuta.js';
import densha from './densha.js';
import setsubun from './setsubun.js';
import wataame from './wataame.js';
import petanque from './petanque.js';
import garcon from './garcon.js';
import ballon from './ballon.js';
import galette from './galette.js';
import truffe from './truffe.js';
import maree from './maree.js';

// 三區：遊樂園（前十二個）、日本祭典（設施檔有 jp 的）、法國小鎮（設施檔有 fr 的）
export const GAMES = [rain, crown, mill, paint, bomb, ring, brawl, run, kart, maze, fruit, ball, daruma, kingyo, sushi, hanabi, mochi, crane, bon, ninja, karuta, densha, setsubun, wataame, petanque, garcon, ballon, galette, truffe, maree];
export const LANDS = [{ id: 'park', name: '遊樂園', sub: '', icon: 'tour' }, { id: 'jp', name: '日本祭典', sub: 'お祭り', icon: 'lantern' }, { id: 'fr', name: '法國小鎮', sub: 'La fête du village', icon: 'fanion' }];
export const landOf = g => (g.jp ? 'jp' : g.fr ? 'fr' : 'park'), subOf = g => g.jp || g.fr || ''; // 這個設施在哪一區、名字後面的小標
export const gameOf = id => GAMES.find(g => g.id === id) || null;
// 名次獎金：這一項結束時，第 1、2、3 名多拿的金幣
export const BONUS = [10, 6, 3];
