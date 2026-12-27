// 五目ならべとグラビティのルールとボットを確かめる。使い方：node tests/board.js
const E = require('../engine.js'), A = require('assert'), { gomoku: K, gravity: V, rng } = E;
{ const b = K.fresh(), at = (x, y) => y * 13 + x; for (let k = 0; k < 4; k++) b[at(3 + k, 5)] = 1; A.equal(K.won(b, at(3, 5)), null); A(K.ready(b, 1) && !K.ready(b, 2)); b[at(7, 5)] = 1; A.equal(K.won(b, at(5, 5)).length, 5); A.equal(K.cell(b, at(3, 5)), -1); A.equal(K.cell(b, 169), -1); A.equal(K.cell(b, '3'), -1);
  const c = K.fresh(); for (const x of [10, 11, 12]) c[at(x, 2)] = 1; c[at(0, 3)] = c[at(1, 3)] = 1; A.equal(K.won(c, at(12, 2)), null); // 端をまたいで並ばない
  const d = K.fresh(); for (let k = 0; k < 5; k++) d[at(8 - k, 2 + k)] = 2; A.equal(K.won(d, at(6, 4)).length, 5);
  const e = K.fresh(); for (let k = 0; k < 4; k++) e[at(3 + k, 5)] = 1; e[at(2, 5)] = 2; for (let n = 0; n < 50; n++) A.equal(K.act(rng(n), e, 2, 1), at(7, 5)); } // 四を止める
{ const b = V.fresh(); A.equal(V.lines().length, 69); A.equal(V.cell(b, 3), 38); for (let k = 0; k < 6; k++) b[V.cell(b, 3)] = 1 + k % 2; A.equal(V.cell(b, 3), -1); A.equal(V.cell(b, 7), -1);
  const c = V.fresh(); for (const x of [0, 1, 2]) c[V.cell(c, x)] = 1; A(V.ready(c, 1)); for (let n = 0; n < 50; n++) A.equal(V.act(rng(n), c, 2, 1), 3); }
// 低いレートのボットは、相手の四（グラビティは三）をときどき見落とす。最強は見落とさない
{ const k = K.fresh(); for (let x = 3; x < 7; x++) k[5 * 13 + x] = 1; k[5 * 13 + 2] = 2; const v = V.fresh(); for (const x of [1, 2, 3]) v[V.cell(v, x)] = 1; v[V.cell(v, 4)] = 2; // 止める場所は左端
  for (const [G, b, stop] of [[K, k, 5 * 13 + 7], [V, v, 0]]) { const miss = sk => { const r = rng(3); let n = 0; for (let i = 0; i < 1000; i++) if (G.act(r, b, 2, sk) !== stop) n++; return n / 1000; }, [low, mid, top] = [0, .25, 1].map(miss); A(low > mid && mid > .08 && low < .45, `${low} ${mid}`); A.equal(top, 0); } }
function match(G, sa, sb, N) { // sa が勝つ割合（引き分けは0.5）。先手は交代
  const r = rng(9); let win = 0, first = 0, draw = 0, moves = 0, slow = 0; for (let n = 0; n < N; n++) { const b = G.fresh(); let p = n % 2 + 1, res = 0; const f = p; while (b.includes(0)) { const t = performance.now(), i = G.cell(b, G.act(r, b, p, p === 1 ? sa : sb)); slow = Math.max(slow, performance.now() - t); A(i >= 0); b[i] = p; moves++; if (G.won(b, i)) { res = p; break; } p = 3 - p; } win += res ? res === 1 : .5; if (!res) draw++; else if (res === f) first++; }
  return { 勝率: (win / N * 100).toFixed(0) + '%', 先手の勝ち: (first / N * 100).toFixed(0) + '%', 引き分け: (draw / N * 100).toFixed(0) + '%', 手数: Math.round(moves / N), 一番長い考え時間ミリ秒: Math.round(slow) };
}
const out = {}; for (const [name, G, k] of [['五目', K, 'gomoku'], ['グラビティ', V, 'gravity']]) { let was = -1; for (let v = 0; v < 6000; v += 50) { const s = E.skill(v, k); A(s >= was && s <= .65); was = s; } A.equal(E.skill(1000, k), E.skill(1000)); // レートが高いほど強く、上限を超えない
  for (const [a, b] of [[1000, 600], [1600, 1000], [3000, 1600], [5000, 3000], [1000, 1000], [5000, 5000]]) out[`${name} ${a}対${b}`] = match(G, E.skill(a, k), E.skill(b, k), 100); }
console.table(out);
