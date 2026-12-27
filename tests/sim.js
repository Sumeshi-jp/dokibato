// 単純な作戦で勝ち続けられないかを調べる（1勝負あたりの平均増減。賭け=1）
const { rng, poker: O, bomb: B, market: M, blackjack: J, hilo: H } = require('../engine.js'); const N = 20000, out = [];
const assert = require('assert'), C = s => s.split(' ').map(x => O.RANK.indexOf(x.slice(0, -1)) * 4 + 'shdc'.indexOf(x.slice(-1))), V = s => O.evaluate(C(s));
[['2s 9h Jd Kc As', 0], ['7s 7h Jd Kc As', 1], ['7s 7h Jd Jc As', 2], ['7s 7h 7d Jc As', 3], ['10s Jh Qd Kc As', 4], ['As 2h 3d 4c 5s', 4], ['7s 9s Js Ks As', 5], ['7s 7h 7d Jc Js', 6], ['7s 7h 7d 7c As', 7], ['10s Js Qs Ks As', 8], ['As 2s 3s 4s 5s', 8],
  ['2s 2h 3d 3c 4s 4h 9d', 2], ['5s 6h 7d 8c 9s 9h 9d', 4], ['2s 4s 6s 8s 10s Ah Ad', 5], ['8s 8h 8d Kc Ks Qh Qd', 6], ['As Kh', 0], ['As Ah', 1], ['As Ah Kd Kc 2s 3h', 2]].forEach(([s, v]) => assert.strictEqual(V(s).type, v, s));
const gt = (a, b) => assert(V(a).score > V(b).score, a + ' > ' + b); gt('As Ah 7d 8c 9s', 'Ks Kh Ad Qc Js'); gt('2s 3h 4d 5c 6s', 'As 2h 3d 4c 5s'); gt('8s 8h 8d Kc Ks Qh Qd', '8s 8h 8d Qc Qs Jh 2d'); gt('As Ah Kd 3c 2s', 'Ad Ac Qd Jc 10s');
assert.strictEqual(V('As Ks Qh Jd 9c 2h 3d').score, V('As Ks Qh Jd 9c 4h 5d').score);
[['As Kh Kd 9c 2s 3h 7d', 'Kのワンペア', 2], ['As Kh Kd 9c 9s 3h 7d', 'Kと9のツーペア', 4], ['As 2h 3d 4c 5s Kd Kh', 'A〜5のストレート', 5], ['10s Jh Qd Kc As 2h 3d', '10〜Aのストレート', 5], ['2h 9h Jh Kh 4h As Ad', '♥のフラッシュ', 5], ['Qs Qh Qd 8c 8s 2h 3d', 'Qと8のフルハウス', 5], ['9s 9h 9d 9c As 2h 3d', '9のフォーカード', 4], ['As Jh 8d 6c 2s', '役なし A', 1], ['7s 7h', '7のワンペア', 2]].forEach(([s, text, k]) => { const e = O.explain(C(s)); assert.strictEqual(e.text, text); assert.strictEqual(e.core.length, k, s); });
function poker(name, f, only, sk = 1, N = 2500) {
  const r = rng(11), types = new Array(9).fill(0); let sum = 0, win = 0, folds = 0, big = 0;
  for (let n = 0; n < N; n++) {
    const g = O.deal(r), style = O.STYLES[only ?? n % 4], put = [1, 1], bets = [0, 0]; let res = null;
    for (let st = 0; st <= 3 && res === null && put[0] < O.MAX; st++) {
      let turn = Math.floor(n / 4) % 2, checks = 0, raises = 0; const b = g.board.slice(0, O.OPEN[st]);
      for (;;) {
        const can = raises < 2 && Math.max(...put) < O.MAX, a = turn ? O.act(r, O.winProb(r, g.bot, b, bets[0] * O.TRUST, 40), put[1], put[0], can, style, sk) : f(() => O.winProb(r, g.me, b, bets[1], 40), put[0], put[1], can, r);
        if (a === 'fold') { res = turn ? put[1] : -put[0]; folds++; break; } if (a === 'call') { put[turn] = put[1 - turn]; break; }
        if (a === 'raise') { put[turn] = put[1 - turn] + 1; bets[turn]++; raises++; } else if (++checks === 2) break; turn = 1 - turn;
      }
    }
    const x = O.evaluate(g.me.concat(g.board)), y = O.evaluate(g.bot.concat(g.board)); types[x.type]++;
    if (res === null) res = Math.sign(x.score - y.score) * put[0]; sum += res; if (res > 0) win++; if (Math.abs(res) >= 3) big++;
  }
  out.push({ ゲーム: 'ポーカー', 作戦: name, 勝率: (win / N * 100).toFixed(1) + '%', 平均増減: (sum / N).toFixed(3), 降り: (folds / N * 100).toFixed(0) + '%', 大勝負: (big / N * 100).toFixed(0) + '%' }); return types.map((v, i) => O.HAND[i] + (v / N * 100).toFixed(1) + '%').join(' ');
}
poker('でたらめ', (w, a, b, c, r) => b > a ? (r() < .4 ? 'fold' : 'call') : c && r() < .4 ? 'raise' : 'check');
poker('毎回レイズ', (w, a, b, c) => c ? 'raise' : b > a ? 'call' : 'check'); poker('降りない', (w, a, b) => b > a ? 'call' : 'check');
const think = (w, a, b, c) => { const p = w(); return b > a ? (p < (b - a) / (2 * b) ? 'fold' : c && p > .72 ? 'raise' : 'call') : c && p > .57 ? 'raise' : 'check'; };
console.log(poker('よく考える', think)); O.STYLES.forEach((s, i) => poker('よく考える 対 ' + s.name, think, i));

function bomb(name, hold, sk = 1) {
  const r = rng(5); let sum = 0, win = 0, dur = 0;
  for (let n = 0; n < N; n++) {
    const f = B.fuse(r), g = [0, 0]; let t = 0, turn = n % 2, res = null;
    while (res === null) {
      const h = Math.min(turn ? B.hold(r, t, g[1], g[0], sk) : Math.max(B.MIN, hold(t, g[0], g[1], r)), B.GOAL - g[turn]);
      if (t + h >= f) { t = f; res = turn ? 1 : -1; } else { t += h; g[turn] += h; if (g[turn] >= B.GOAL - 1e-9) res = turn ? -1 : 1; turn = 1 - turn; }
    }
    sum += res * B.mult(t); dur += t; if (res > 0) win++;
  }
  out.push({ ゲーム: '爆弾', 作戦: name, 勝率: (win / N * 100).toFixed(1) + '%', 平均増減: (sum / N).toFixed(3), 秒: (dur / N).toFixed(1) });
}
bomb('すぐ渡す', () => .8); bomb('ずっと持つ', () => 99); bomb('2秒ずつ', () => 2);
bomb('序盤だけ長く', t => t < 1 ? 5 : t < 9 ? 2 : .8); bomb('一番得な持ち方', (t, a, b, r) => B.hold(r, t, a, b));
for (const x of [600, 1000, 1600, 2200, 2800]) { const s = require('../engine.js').skill(x); poker(`よく考える（相手${x}）`, think, undefined, s); bomb(`一番得な持ち方（相手${x}）`, (t, a, b, r) => B.hold(r, t, a, b), s); bomb(`2秒ずつ（相手${x}）`, () => 2, s); }
{ const r = rng(7), P = require('../engine.js').people; assert.strictEqual(new Set(P.names()).size, P.N); { const n = P.names().filter(s => /\d/.test(s)).length / P.N; assert(P.names().every(s => s.length <= 8) && n > .1 && n < .2); } for (const g of P.GAMES) { let last = 1e9; for (const x of [-9000, -800, 0, 1000, 2500, 9000]) { const k = P.rank(g, x); assert(k <= last && k >= 1 && k <= P.N + 1); last = k; for (let n = 0; n < 200; n++) { const f = P.find(r, g, x); assert(f.name && f.win >= 0 && f.lose >= 0 && (Math.abs(x) > 1000 || Math.abs(f.rate - x) <= 50)); } } } }
{ const P = require('../engine.js').people, { rate, order } = P.table('total'), x = P.get('total', order[0]); assert.strictEqual(x.rate, P.GAMES.reduce((a, g) => a + P.get(g, order[0]).rate, 0)); for (let i = 1; i < P.N; i++) assert(rate[order[i - 1]] >= rate[order[i]]); assert.strictEqual(P.rank('total', x.rate), 1); } // 総合は全ゲームの合計

function market(name, f, rate = 1000) {
  const r = rng(3), K = 6000; let sum = 0, win = 0; const all = [];
  for (let n = 0; n < K; n++) {
    const p = M.path(r, M.ease(rate)); let pl = 0, pos = 0;
    for (let i = M.PRE; i < p.length - 1; i++) {
      const v = f(p, i, pos, r, pl); if (v === 'end') break; if (v !== pos) { if (Math.abs(v) > Math.abs(pos) || v * pos < 0) pl -= M.FEE * (v * pos < 0 ? Math.abs(v) : Math.abs(v - pos)); pos = v; }
      pl += pos * (p[i + 1] - p[i]);
    }
    const g = M.gain(pl); sum += g; if (g > 0) win++; all.push(g * 60);
  }
  out.push({ ゲーム: '相場', 作戦: name + '（レート' + rate + '）', 勝率: (win / K * 100).toFixed(1) + '%', 平均増減: (sum / K).toFixed(3), '1倍での増減（下位5%〜上位5%）': (all.sort((a, b) => a - b), `${all[K * .05].toFixed(0)}〜${all[K * .95].toFixed(0)}`) });
}
const follow = (w, th) => (p, i, q) => { if (i % 8) return q; const d = p[i] - p[i - w]; return d > th ? 1 : d < -th ? -1 : q; };
market('ずっと買い', () => 1); market('でたらめ', (p, i, q, r) => i % 20 ? q : Math.floor(r() * 3) - 1);
market('少し勝ったらやめる', (p, i, q, r, pl) => pl > 10 ? 'end' : q || (r() < .5 ? 1 : -1));
for (const x of [1000, 1400, 1800, 2200]) { market('流れに乗る', follow(20, 6), x); market('遅れて乗る', follow(45, 12), x); }
const T = s => J.total(C(s)); [['As Kh', 21, true], ['As Ah', 12, true], ['As 6h Kd', 17, false], ['As Ah Ad 8c', 21, true], ['Ks Qh 2d', 22, false]].forEach(([s, n, soft]) => assert.deepStrictEqual(T(s), { n, soft }, s));
[['As Kh', '7d 7c 7s', '2c 3c', [0]], ['As Kh', 'Ad Qc', '2c 3c', [0, 1]], ['Ks Qh 2d', 'Kd 6c 9s', 'Kc 5c 9d', []], ['Ks Qh 2d', '2d 3c', 'Kc 5c 9d', [1]], ['Ks 7h', 'Kd 9c', 'Kc 9h', [1, 2]], ['Ks 7h', 'Kd 7c', 'Kc 7d', [0, 1, 2]], ['Ks 9h', 'Kd 6c', 'Kc 6h', [0]]].forEach(([a, b, c, u]) => assert.deepStrictEqual(J.winners([C(a), C(b), C(c)]), u, a));
assert.deepStrictEqual([[[0], 0, 4], [[0, 1], 0, 4], [[0, 1, 2], 0, 4], [[1], 0, 4], [[0, 1, 2, 3], 0, 4], [[], 0, 4]].map(a => J.share(...a)), [3, 1, 1 / 3, -1, 0, 0]);
const D = require('../engine.js').daifugo;
{ // 大富豪のルール
  const c = (n, k = 0) => ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'].indexOf(n) * 4 + k, J1 = 52, on = (...a) => ({ ...D.BASE, ...Object.fromEntries(a.map(k => [k, 1])) });
  const g = (h, rule = D.BASE, turn = 0, champ = -1) => D.blank(h, turn, rule, champ), f = (cards, rev = false, rule = D.BASE) => { const x = g([[], [], [], []], rule); x.rev = rev; x.field = cards ? D.kind(cards, x) : null; x.cards = cards || []; return x; }, ok = (a, b, rev, rule) => D.beats(a, f(b, rev, rule));
  assert(ok([c('2')], [c('A')])); assert(!ok([c('3')], [c('4')])); assert(ok([c('3')], [c('4')], true)); assert(!ok([c('2')], [c('A')], true)); assert(ok([J1], [c('2')])); assert(ok([J1], [c('3')], true)); assert(!ok([c('2')], [J1]));
  assert(!ok([c('K')], [c('9'), c('9', 1)])); assert(ok([c('K'), J1], [c('9'), c('9', 1)])); assert(!ok([c('5'), c('6')], null)); assert(!ok([c('9')], [c('9', 1)]));
  let x = g([[c('8'), c('3')], [c('9')], [c('9', 1)], [c('9', 2)]]), e = D.apply(x, [c('8')]); assert(e.eight && e.clear && x.turn === 0);
  x = g([[c('8'), c('3')], [c('9')], [c('9', 1)], [c('9', 2)]], { ...D.BASE, eight: 0 }); e = D.apply(x, [c('8')]); assert(!e.eight && x.turn === 1);
  const four = [0, 1, 2, 3].map(k => c('5', k)); x = g([[...four, c('3')], [c('4'), c('4', 1)], [c('K'), c('K', 1)], [c('A'), c('A', 1)]]); e = D.apply(x, four); assert(e.rev && x.rev && x.turn === 1); [1, 2, 3].forEach(() => e = D.apply(x, null)); assert(e.clear && x.turn === 0);
  x = g([[c('K')], [c('3'), c('4')], [c('3', 1), c('4', 1)], [c('3', 2), c('4', 2)]]); e = D.apply(x, [c('K')]); assert(e.done && x.turn === 1); [1, 2, 3].forEach(() => e = D.apply(x, null)); assert(e.clear && x.turn === 1); // 上がった人の次から
  // 11バック：Jのあとは弱い札が勝ち、流れると戻る
  x = g([[c('J'), c('3')], [c('4'), c('K')], [c('Q'), c('5')], [c('A'), c('6')]], on('back')); e = D.apply(x, [c('J')]); assert(e.back && D.beats([c('4')], x) && !D.beats([c('K')], x)); [1, 2, 3].forEach(() => D.apply(x, null)); assert(!x.back);
  // しばり：同じマークが2回続くと、そのマークだけ
  x = g([[c('4'), c('3')], [c('6'), c('K')], [c('Q'), c('Q', 1), J1], [c('A'), c('6', 2)]], on('lock')); D.apply(x, [c('4')]); e = D.apply(x, [c('6')]); assert(e.lock && D.beats([c('Q')], x) && !D.beats([c('Q', 1)], x) && D.beats([J1], x));
  // 階段
  assert(ok([c('4'), c('5'), c('6')], null, false, on('run'))); assert(!ok([c('4'), c('5'), c('6')], null)); assert(!ok([c('4'), c('5', 1), c('6')], null, false, on('run'))); assert(ok([c('4'), J1, c('6')], null, false, on('run')));
  assert(ok([c('5'), c('6'), c('7')], [c('4'), c('5'), c('6')], false, on('run'))); assert(!ok([c('4', 1), c('5', 1), c('6', 1)], [c('4'), c('5'), c('6')], false, on('run'))); assert(!ok([c('K'), c('K', 1), c('K', 2)], [c('4'), c('5'), c('6')], false, on('run'))); assert(!ok([c('K'), c('A'), c('2'), c('3')], null, false, on('run')));
  // スペ3返し
  assert(ok([c('3')], [J1], false, on('spade'))); assert(!ok([c('3', 1)], [J1], false, on('spade'))); x = g([[J1, c('4')], [c('3'), c('9')], [c('5')], [c('6')]], on('spade')); D.apply(x, [J1]); e = D.apply(x, [c('3')]); assert(e.spade && e.clear && x.turn === 1);
  // 都落ち：前の大富豪は、ほかの人が先に上がると最下位
  x = g([[c('K')], [c('3'), c('4')], [c('3', 1), c('A', 1)], [c('3', 2), c('4', 2)]], on('fall'), 0, 2); e = D.apply(x, [c('K')]); assert(e.fall === 2 && !x.hands[2].length); D.apply(x, null); D.apply(x, null); assert(x.turn === 1); D.apply(x, [c('3')]); D.apply(x, [c('4', 2)]); D.apply(x, null); D.apply(x, [c('3', 2)]); assert.deepStrictEqual(x.out, [0, 3, 1, 2]);
  // 数字縛り・激シバ
  x = g([[c('4'), c('3')], [c('5', 1), c('K')], [c('6', 2), c('9'), J1], [c('A'), c('6', 3)]], on('num')); D.apply(x, [c('4')]); e = D.apply(x, [c('5', 1)]); assert(e.lock && x.num && D.beats([c('6', 2)], x) && !D.beats([c('9')], x) && D.beats([J1], x));
  x = g([[c('4'), c('3')], [c('5', 1), c('5')], [c('6'), c('6', 2)], [c('A'), c('K')]], on('geki')); D.apply(x, [c('4')]); e = D.apply(x, [c('5', 1)]); assert(!e.lock); x = g([[c('4'), c('3')], [c('5', 1), c('5')], [c('6'), c('6', 2), c('7')], [c('A'), c('K')]], on('geki')); D.apply(x, [c('4')]); e = D.apply(x, [c('5')]); assert(e.words[0] === '激シバ' && D.beats([c('6')], x) && !D.beats([c('6', 2)], x) && !D.beats([c('7')], x));
  // 7渡し・10捨て：出した枚数だけ選ぶ。それで手札がなくなれば上がり
  x = g([[c('7'), c('7', 1), c('3'), c('4'), c('5')], [c('K')], [c('K', 1)], [c('K', 2)]], on('seven')); e = D.apply(x, [c('7'), c('7', 1)]); assert(x.wait.t === 'give' && x.wait.n === 2 && x.turn === 0 && !D.legal(x, [c('3')]) && !D.legal(x, null) && D.legal(x, [c('3'), c('4')])); D.apply(x, [c('3'), c('4')]); assert(x.hands[1].length === 3 && x.hands[0].length === 1 && x.turn === 1);
  x = g([[c('10'), c('3')], [c('K')], [c('K', 1)], [c('K', 2)]], on('ten')); D.apply(x, [c('10')]); e = D.apply(x, [c('3')]); assert(e.done && x.out[0] === 0 && x.turn === 1);
  // 12ボンバー：全員が捨てる。なくなった人は、出した人から順に上がる
  x = g([[c('Q'), c('3'), c('9')], [c('9', 1), c('4')], [c('9', 2)], [c('9', 3), J1]], on('bomb')); D.apply(x, [c('Q')]); assert(D.legal(x, [6]) && !D.legal(x, [6, 7]) && !D.legal(x, [13])); e = D.apply(x, [6]); assert.deepStrictEqual([x.hands.map(h => h.length), x.out, x.turn], [[1, 1, 0, 1], [2], 1]);
  // 禁止上がり：下から順位が決まる。効果で手札がなくなったときは反則にならない
  x = g([[c('2')], [c('4'), c('5')], [c('6')], [c('7'), c('9')]], { ...D.BASE, ban: 7 }); e = D.apply(x, [c('2')]); assert(e.foul === 0 && x.low[0] === 0); for (const a of [null, null, null]) e = D.apply(x, a); assert(e.clear && x.turn === 1); D.apply(x, [c('4')]); D.apply(x, [c('6')]); D.apply(x, [c('7')]); D.apply(x, null); D.apply(x, [c('9')]); assert.deepStrictEqual(x.out, [2, 3, 1, 0]);
  assert(D.foul([J1], { rule: { ban: 1 } }) && D.foul([c('8')], { rule: { ban: 8 } }) && D.foul([c('J', 2)], { rule: { ban: 16 } }) && D.foul([c('3')], { rule: { ban: 32 } }) && !D.foul([c('3', 1)], { rule: { ban: 32 } }) && !D.foul([c('2')], { rule: { ban: 0 } }));
  // 追加ルール
  const four4 = () => [[c('5'), c('5', 1), c('9'), c('9', 1), c('6'), c('6', 1), c('K'), c('A')], [c('K', 1), c('A', 1)], [c('K', 2), c('A', 2)], [c('K', 3), c('A', 3)]];
  x = g(four4(), on('skip5')); D.apply(x, [c('5')]); assert(x.turn === 2); x = g(four4(), on('skip5')); D.apply(x, [c('5'), c('5', 1)]); assert(x.turn === 3); x = g(four4(), on('skip13')); D.apply(x, [c('K')]); assert(x.turn === 2); x = g(four4(), on('turn')); D.apply(x, [c('9')]); assert(x.turn === 3);
  x = g(four4(), on('roku')); e = D.apply(x, [c('6'), c('6', 1)]); assert(e.clear && x.turn === 0); x = g(four4(), on('kyu')); e = D.apply(x, [c('9'), c('9', 1)]); assert(e.clear && x.turn === 0);
  const san = [c('3'), c('3', 1), c('3', 2)]; x = g([[c('A'), c('A', 1), c('A', 2), c('4')], [...san, c('5')], [c('6')], [c('7')]], on('suna')); D.apply(x, [c('A'), c('A', 1), c('A', 2)]); e = D.apply(x, san); assert(e.clear && x.turn === 1);
  x = g([[c('8'), c('3')], [c('5'), c('K')], [c('4'), c('9')], [c('6')]], on('stop4')); e = D.apply(x, [c('8')]); assert(!e.clear && x.turn === 2 && x.wait.t === 'stop' && D.legal(x, null) && !D.legal(x, [c('9')])); D.apply(x, [c('4')]); assert(x.turn === 3 && x.owner === 2 && x.field.v === 5); x = g([[c('8'), c('3')], [c('5'), c('K')], [c('4'), c('9')], [c('6')]], on('stop4')); D.apply(x, [c('8')]); e = D.apply(x, null); assert(e.clear && x.turn === 0);
  x = g([[c('3'), c('9')], [c('4'), c('K')], [c('5')], [c('6')]], on('revive')); D.apply(x, [c('3')]); D.apply(x, [c('4')]); assert(x.hands[1].includes(c('3')) && x.hands[1].length === 2);
  // 片縛り・3枚の革命・♦3スタート・カード交換
  x = g([[c('4'), c('4', 1), c('3')], [c('6'), c('6', 2), c('3', 1)], [c('9'), c('9', 3), c('9', 1), J1], [c('A')]], on('kata', 'lock')); D.apply(x, [c('4'), c('4', 1)]); e = D.apply(x, [c('6'), c('6', 2)]); assert(e.words.includes('片縛り') && x.part.join() === '0' && !x.lock); assert(D.beats([c('9'), c('9', 3)], x) && D.beats([c('9', 1), J1], x) && !D.beats([c('9', 1), c('9', 3)], x));
  const tri = (n, o, k) => { const y = g([[c(n), c(n, 1), c(n, 2), c('3'), c('3', 1), c('3', 2), c('3', 3), c('K')], [c('A')], [c('A', 1)], [c('A', 2)]], on(k)); return [D.apply(y, [c(n), c(n, 1), c(n, 2)]), y]; };
  for (const [n, k, word] of [['7', 'nana', 'ナナサン革命'], ['9', 'coup', 'クーデター'], ['6', 'omen', 'オーメン']]) { const [e1, y] = tri(n, 0, k); assert(e1.words.includes(word) && y.rev); [1, 2, 3].forEach(() => D.apply(y, null)); D.apply(y, [0, 1, 2, 3].map(i => c('3', i))); assert(y.rev === (k === 'omen')); }
  { const q = rng(3); for (let i = 0; i < 300; i++) { const last = [2, 0, 3, 1], y = D.start(q, D.clean({ ...D.ROOM, swap: 1, dia3: 1, joker: i % 3 }), 2, last); assert(y.hands[y.turn].includes(6)); assert.deepStrictEqual(y.hands.flat().sort((a, b) => a - b), Array.from({ length: 52 + i % 3 }, (_, k) => k)); assert(y.got[2].length === 2 && y.got[1].length === 2 && y.got[0].length === 1 && y.got[3].length === 1 && y.got.every((l, k) => l.every(z => y.hands[k].includes(z)))); assert(Math.min(...y.got[2].map(D.str)) >= Math.max(...y.hands[1].filter(z => !y.got[1].includes(z)).map(D.str))); } assert(!D.start(q, D.clean({ ...D.ROOM, swap: 1 })).got); }
  // ジョーカーの効果：なしなら、ジョーカーは枚数に数えない
  for (const jk of [1, 0]) { const R = { ...D.BASE, seven: 1, skip5: 1, bomb: 1, jk }; x = g([[c('7'), J1, c('3'), c('4'), c('9')], [c('K')], [c('K', 1)], [c('K', 2)]], R); D.apply(x, [c('7'), J1]); assert(x.wait.n === 1 + jk); x = g([[c('5'), J1, c('3')], [c('K')], [c('K', 1)], [c('K', 2)]], R); D.apply(x, [c('5'), J1]); assert(x.turn === 2 + jk); x = g([[c('9'), c('9', 1), c('9', 2), J1, c('3')], [c('K')], [c('K', 1)], [c('K', 2)]], R); D.apply(x, [c('9'), c('9', 1), c('9', 2), J1]); assert(x.rev === !!jk); }
  // 設定の送り方：短くしても元に戻る。知らないものは初期値
  for (let i = 0; i < 200; i++) { const z = { joker: i % 3, ban: i % 64 }; D.RULES.forEach(([k], j) => z[k] = (i * 7919 >> j % 13) & 1); assert.deepStrictEqual(D.clean(JSON.parse(JSON.stringify(D.pack(z)))), D.clean(z)); } assert.deepStrictEqual(D.clean(null), D.clean(D.ROOM)); assert(D.clean({ ban: 'x', joker: 9 }).ban === 7);
  // どの組み合わせでも最後まで進み、ほかの人の札が見えない友達の端末（3人分）でも同じ順位になるか
  const r = rng(5); let longest = 0, fouls = 0, sum = 0, big = 0; for (let n = 0; n < 1500; n++) {
    let rule = { ...D.ROOM, joker: n % 3, ban: n % 64 }; if (n % 3) D.RULES.forEach(([k]) => rule[k] = r() < .5 ? 1 : 0); const y = D.start(r, D.clean(rule), n % 5 - 1); let turns = 0;
    const see = [1, 2, 3].map(m => ({ m, g: D.blank([0, 1, 2, 3].map(i => i ? Array(y.hands[(i + m) % 4].length).fill(-1) : y.hands[m].slice()), (y.turn - m + 4) % 4, y.rule, y.champ < 0 ? -1 : (y.champ - m + 4) % 4) }));
    while (!y.over) {
      const w = y.wait, from = y.turn, a = r() < .05 ? D.late(y) || (y.wait || y.field ? null : D.choose(r, y)) : D.choose(r, y, r()); assert(D.legal(y, a)); const e = D.apply(y, a); if (e.foul >= 0) fouls++; if (e.lost) big = Math.max(big, JSON.stringify(e.lost).length);
      for (const { m, g: v } of see) { const at = i => (i - m + 4) % 4, back = i => (i + m) % 4, hide = w && w.t === 'give' && from !== m && w.to !== m; assert(v.turn === at(from)); const e2 = D.apply(v, hide ? Array(a.length).fill(-1) : a, { q: e.q ? e.q.map(at) : [], b: e.lost && [0, 1, 2, 3].map(i => e.lost[back(i)]) }); assert.deepStrictEqual([v.hands.map(h => h.length), v.hands[0].slice().sort(), v.out, v.field, v.over, e2.words], [[0, 1, 2, 3].map(i => y.hands[back(i)].length), y.hands[m].slice().sort(), y.out.map(at), y.field, y.over, e.words]); }
      assert(++turns < 600);
    } longest = Math.max(longest, turns); sum += turns; assert.deepStrictEqual([...y.out].sort(), [0, 1, 2, 3]);
  }
  console.log(`大富豪のルール：OK（切り替え1500戦、平均${(sum / 1500).toFixed(0)}手、最長${longest}手、反則上がり${fouls}回、捨て札の最大${big}文字）`);
  for (const sk of [.25, .6, 1]) { const q = rng(9), pos = [0, 0, 0, 0]; let bad = 0; for (let n = 0; n < 1500; n++) { const y = D.start(q, D.clean(null)); while (!y.over) { const e = D.apply(y, D.choose(q, y, y.turn ? sk : 1)); if (e.foul >= 0) bad++; } pos[y.out.indexOf(0)]++; } console.log(`部屋の初期ルール　よく考える 対 強さ${sk}：順位 ${pos.map(v => (v / 15).toFixed(0) + '%').join(' ')}　反則 ${(bad / 15).toFixed(0)}%`); }
}
function daifugo(name, f, sk = 1, N = 3000) { // f が自分の出し方。相手3人の強さは sk
  const r = rng(17), place = [0, 0, 0, 0]; let sum = 0, turns = 0, revs = 0, stuck = 0;
  for (let k = 0; k < N; k++) {
    const g = D.start(r); let n = 0; while (!g.over) { const before = g.hands.reduce((a, h) => a + h.length, 0), c = g.turn ? D.choose(r, g, sk) : f(g, r); assert(c ? D.beats(c, g) && c.every(z => g.hands[g.turn].includes(z)) : g.field); const e = D.apply(g, c); assert.strictEqual(g.hands.reduce((a, h) => a + h.length, 0), before - (c ? c.length : 0)); if (e.rev) revs++; if (!g.out.includes(0)) turns++; if (++n > 400) { stuck++; break; } }
    assert.deepStrictEqual([...g.out].sort(), [0, 1, 2, 3]); const p = g.out.indexOf(0); place[p]++; sum += D.PAY[p];
  }
  out.push({ ゲーム: '大富豪', 作戦: name, 平均増減: (sum / N).toFixed(3), 順位: place.map(v => (v / N * 100).toFixed(0) + '%').join(' '), 手数: (turns / N).toFixed(0), 革命: (revs / N * 100).toFixed(0) + '%', 止まる: stuck });
}
const dRandom = (g, r) => { const l = D.moves(g.hands[0], g); return l.length ? l[Math.floor(r() * l.length)] : null; }, dWeak = g => D.moves(g.hands[0], g).sort((a, b) => (D.kind(a, g).v - D.kind(b, g).v) * (g.rev ? -1 : 1) || b.length - a.length)[0] || null, dThink = (g, r) => D.choose(r, g, 1);
for (const sk of [.25, .6, 1]) { daifugo('でたらめ 対 強さ' + sk, dRandom, sk); daifugo('弱い順に出す 対 強さ' + sk, dWeak, sk); daifugo('よく考える 対 強さ' + sk, dThink, sk); }

function blackjack(name, f, sk = 1, N = 200000) { // 4人勝負。f(合計, 乱数) がもう1枚もらうか。同点なら負けた人の賭けを山分け
  const r = rng(5); let sum = 0, win = 0, push = 0;
  for (let k = 0; k < N; k++) {
    const d = J.deck(r), field = d.pop(), h = [0, 1, 2, 3].map(() => [field, d.pop()]), on = [true, true, true, true];
    while (on.some(x => x)) for (let i = 0; i < 4; i++) if (on[i] && (on[i] = i ? J.wants(r, h[i], sk) : J.total(h[0]).n < 21 && f(J.total(h[0]), r))) h[i].push(d.pop());
    const u = J.share(J.winners(h), 0, 4); sum += u; if (u > 0) win++; if (!u) push++;
  }
  out.push({ ゲーム: 'ブラックジャック', 作戦: name, 勝率: (win / N * 100).toFixed(1) + '%', 平均増減: (sum / N).toFixed(3), 引き分け: (push / N * 100).toFixed(0) + '%' });
}
const upto = k => ({ n, soft }) => n < k + (soft ? 2 : 0); blackjack('でたらめ', (t, r) => r() < .5); for (const k of [15, 16, 17, 18, 19]) blackjack(k + 'まで引く', upto(k));
for (const x of [600, 1000, 1600, 2800]) blackjack(`一番得な引き方（相手${x}）`, upto(J.BEST), require('../engine.js').skill(x));
assert.strictEqual(H.judge(C('Ks')[0], C('Ah')[0], true), 1); assert.strictEqual(H.judge(C('Ks')[0], C('Kh')[0], true), 0); assert.strictEqual(H.judge(C('5s')[0], C('9h')[0], false), -1); assert.strictEqual(H.step(C('As')[0], true), 0); assert.strictEqual(H.step(C('As')[0], false), 1); assert.strictEqual(H.step(C('8s')[0], true, 1400), 2); assert.strictEqual(H.step(C('8s')[0], true, 1000), 2.12); // 1000付近は多め
assert.deepStrictEqual([...Array(13).keys()].filter(k => H.mid(k * 4)), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]); // 引き直すのは 2 と A だけ
function hilo(name, f, rate = 1000, N = 200000) { // f は 1：上、-1：下、0：降りる
  const r = rng(9); let sum = 0, win = 0, len = 0;
  for (let k = 0; k < N; k++) {
    const d = H.deck(r); let i = 0, v = 1; for (;;) { while (i < 51 && !H.mid(d[i])) i++; const up = i >= 51 ? 0 : f(d, i, v, r, rate); if (!up) break; const s = H.step(d[i], up > 0, rate), j = s ? H.judge(d[i], d[i + 1], up > 0) : -1; i++; if (j < 0) { v = 0; break; } if (j) v = Math.min(H.MAX, v * s); if (v >= H.MAX) break; }
    sum += v - 1; len += i; if (v > 1) win++;
  }
  out.push({ ゲーム: 'ハイ＆ロー', 作戦: `${name}（レート${rate}）`, 勝率: (win / N * 100).toFixed(1) + '%', 平均増減: (sum / N).toFixed(3), 枚数: (len / N).toFixed(1) });
}
const likely = d => O.rank(d) < 6 ? 1 : -1, count = (d, i) => { let up = 0, dn = 0; for (let j = i + 1; j < 52; j++) { const x = O.rank(d[j]) - O.rank(d[i]); if (x > 0) up++; else if (x < 0) dn++; } return [up / (up + dn), dn / (up + dn)]; };
hilo('でたらめ', (d, i, v, r) => v > 1.9 ? 0 : O.rank(d[i]) === 12 ? -1 : O.rank(d[i]) === 0 ? 1 : r() < .5 ? 1 : -1); hilo('出やすい方・2倍で降りる', (d, i, v) => v >= 2 ? 0 : likely(d[i])); hilo('出やすい方・5倍まで', (d, i, v) => v >= 5 ? 0 : likely(d[i])); hilo('大穴だけ', (d, i, v) => i && v > 1 ? 0 : O.rank(d[i]) === 12 || O.rank(d[i]) === 0 ? likely(d[i]) : -likely(d[i]));
for (const x of [1000, 1900, 2800]) hilo('残りを数える', (d, i, v, r, q) => { const p = count(d, i), g = [true, false].map((up, k) => p[k] * Math.min(H.MAX, v * H.step(d[i], up, q)) / v - (1 - p[k]) * .02), m = Math.max(...g); return v > 1 && m < 1 ? 0 : g[0] >= g[1] ? 1 : -1; }, x);
for (const n of M.LEVS) { assert.strictEqual(M.gain(30, n), .5 * n); assert.strictEqual(M.gain(-120, n), -2 * n); }
console.table(out);

// 今日のお題（daily.js）
{
  const A = require('assert'), Y = require('../daily.js'), D0 = '2026-12-31', D1 = '2027-01-01', mk = () => Object.fromEntries(['poker', 'daifugo', 'blackjack', 'hilo', 'bomb', 'market', 'gomoku', 'gravity'].map(k => [k, {}]));
  for (let i = 0; i < 400; i++) { const d = Y.day(new Date(2026, 0, 1 + i)), t = Y.tasks(d); A.equal(new Set(t.map(x => x.text)).size, 3); A.notEqual(t[0].text.split('で')[0], t[1].text.split('で')[0]); }
  const x = mk(), all = d => { for (let n = 0; n < 2; n++) for (const k in mk()) Y.record(x, k, 1, d); }; all(D0); A.ok(Y.list(x, D0).every(t => t.now === t.need)); A.equal(Y.days(x, D0), 1); all(D1); A.equal(Y.days(x, D1), 2); A.equal(Y.days(x, '2027-01-03'), 0);
  A.equal(x.poker.run, 4); Y.record(x, 'poker', 0, D1); A.equal(x.poker.run, 4); Y.record(x, 'poker', -1, D1); A.equal(x.poker.run, 0); A.equal(x.poker.best, 4); console.log('今日のお題：OK');
}
