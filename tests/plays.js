// 遊んだ回数の記録（plays.js）を確かめる。本番にはつながない。使い方：node tests/plays.js
const A = require('assert'), P = require('../plays.js'), T = 20815;
const a = P.one('rate', 'poker', T), b = P.one('room', 'wolf', T + 1), s = P.one('share', undefined, T);
let x = P.add(P.add(P.add({}, a), b), s); A.deepEqual([x.rate, x.free, x.room, x.share, x.last], [1, 0, 1, 1, 'wolf']); A.deepEqual(x.games, { poker: 1, wolf: 1 }); A.deepEqual(x.days, { [T]: [1, 0, 0, 1], [T + 1]: [0, 0, 1, 0] });
x = P.minus(x, P.add(a, s)); A.deepEqual(x.games, { wolf: 1 }); A.deepEqual(Object.keys(x.days), [String(T + 1)]); A(P.empty(P.minus(x, b)));
let l = {}; for (let i = 0; i < 40; i++) l = P.add(l, P.one('free', 'hilo', T + i)); A.equal(l.free, 40); A.equal(Object.keys(l.days).length, 31); A(!(T in l.days) && T + 39 in l.days); // 合計は残し、日ごとは新しい31日だけ
const bad = P.clean({ rate: 'x', free: -5, room: 1e99, games: { '<b>': 1, poker: '3' }, days: { 1: [1], [T]: ['<i>', 2] }, last: '<img>' }); A.deepEqual(bad, { games: { poker: 3 }, days: { [T]: [0, 2, 0, 0] }, last: '', rate: 0, free: 0, room: 1e6, share: 0 }); // 変な記録は通さない
(async () => {
  const box = {}; global.localStorage = { getItem: k => k in box ? box[k] : null, setItem: (k, v) => { box[k] = v; }, removeItem: k => { delete box[k]; } }; global.Visit = { day: () => T };
  let mode = 'ng', user = { uid: 'u1', isAnonymous: true }, mid = null; const got = []; global.RateNet = { use: true, account: async () => ({ user }), played: async (v, reg) => { if (mode === 'ng') throw new Error('x'); got.push([v, reg]); if (mid) { const f = mid; mid = null; f(); } } };
  await P.flush(); A.equal(got.length, 0); await P.note('rate', 'poker'); await P.note('rate', 'poker'); A.equal(got.length, 0); mode = 'ok'; await P.flush(); A.equal(got[0][0].rate, 2); A.equal(got[0][1], false); await P.flush(); A.equal(got.length, 1); // 失敗した分は次にまとめて送り、送った分は二度送らない
  mid = () => P.note('free', 'bomb'); await P.note('rate', 'hilo'); await P.flush(); A.deepEqual(got.slice(1).map(g => [g[0].rate, g[0].free]), [[1, 0], [0, 1]]); // 送っている間に遊んだ分も残る
  user = { uid: 'u1', isAnonymous: false }; await P.flush(); await P.flush(); A.equal(got.length, 4); A.equal(got[3][1], true); A(P.empty(got[3][0])); // 登録したら、遊んでいなくても1回だけ知らせる
  global.RateNet.use = false; await P.note('rate', 'poker'); A.equal(got.length, 4); console.log('遊んだ回数の記録：問題なし');
})().catch(e => { console.error(e); process.exit(1); });
