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
{ const r = rng(7), P = require('../engine.js').people; assert.strictEqual(new Set(P.names()).size, P.N); for (const g of P.GAMES) { let last = 1e9; for (const x of [-9000, -800, 0, 1000, 2500, 9000]) { const k = P.rank(g, x); assert(k <= last && k >= 1 && k <= P.N + 1); last = k; for (let n = 0; n < 200; n++) { const f = P.find(r, g, x); assert(f.name && f.win >= 0 && f.lose >= 0 && (Math.abs(x) > 1000 || Math.abs(f.rate - x) <= 50)); } } } }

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
assert.strictEqual(H.judge(C('Ks')[0], C('Ah')[0], true), 1); assert.strictEqual(H.judge(C('Ks')[0], C('Kh')[0], true), 0); assert.strictEqual(H.judge(C('5s')[0], C('9h')[0], false), -1); assert.strictEqual(H.step(C('As')[0], true), 0); assert.strictEqual(H.step(C('As')[0], false), 1); assert.strictEqual(H.step(C('8s')[0], true), 2);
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
