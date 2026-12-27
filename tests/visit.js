// 来た日の記録と、翌日の割合の計算を確かめる。使い方：node tests/visit.js
const A = require('assert'), V = require('../visit.js'), T = 21000;
A.equal(V.day(Date.UTC(2026, 11, 26, 14, 59)) + 1, V.day(Date.UTC(2026, 11, 26, 15))); // 日本の0時で日付が変わる
let v = V.next(null, T, false); A.deepEqual(v, { first: T, seen: 1, old: false }); A.deepEqual(V.next(v, T, true), v); // 同じ日は変わらず、あとから「前からの人」にもならない
v = V.next(v, T + 1); A(V.came(v, 1)); v = V.next(v, T + 30); A(V.came(v, 30) && !V.came(v, 7) && v.seen > 0 && v.seen < 2 ** 31); A.equal(V.next(v, T + 31).seen, v.seen);
A.equal(V.next({ first: T, seen: 1 }, T - 1).first, T - 1); A.equal(V.next({ first: 'x' }, T).first, T);
const p = (first, seen, old = false) => ({ first, seen, old }), r = V.rate([p(T - 2, 3), p(T - 2, 1), p(T - 3, 5), p(T - 5, 2 + 1), p(T - 1, 3), p(T, 1), p(T - 4, 3, true)], T);
A.deepEqual([r.n, r.back, r.pct], [4, 2, 50]); A.equal(r.days[13].d, T); A(r.days[12].open && r.days[13].open && !r.days[11].open); A.equal(r.days[11].n, 2); A.equal(V.rate([], T).pct, null);
const r3 = V.rate([p(T - 4, 9), p(T - 4, 1), p(T - 3, 9)], T, 3); A.deepEqual([r3.n, r3.back, r3.pct], [2, 1, 50]); A(r3.days[10].open && !r3.days[9].open); // 3日後は、その日が終わった人だけ
const few = [p(T, 1), p(T - 1, 3), p(T - 1, 1), p(T - 2, 5, true), p(T - 40, 2 ** 30)], dd = V.daily(few, T); A.equal(dd.length, 14); A.deepEqual(dd[13], { d: T, n: 3, fresh: 1, back: 2 }); A.deepEqual(dd[12], { d: T - 1, n: 2, fresh: 2, back: 0 }); A.deepEqual(dd[11], { d: T - 2, n: 1, fresh: 0, back: 1 }); // 前からの人は、最初の記録の日も「戻ってきた人」
A.equal(V.daily([p(T - 32, 1)], T).reduce((a, x) => a + x.n, 0), 0); A.equal(V.within(few, T - 6, T), 4); A.equal(V.within(few, T - 13, T - 7), 1); // 30日より先は数えない。同じ人は1回だけ
(async () => {
  const box = {}; global.localStorage = { getItem: k => k in box ? box[k] : null, setItem: (k, x) => { box[k] = x; } }; const sent = [], ok = async x => { sent.push(x); }, ng = async () => { throw new Error('x'); };
  A.equal(await V.mark(ng), false); A.equal(await V.mark(ok), true); A.equal(await V.mark(ok), false); A.equal(sent.length, 1); A.equal(sent[0].old, false); A(!('sent' in sent[0])); // 失敗したら次に送り、送れたら同じ日は送らない
  delete box['rate-battle-visit']; box['rate-battle-v1'] = '{}'; await V.mark(ok); A.equal(sent[1].old, true); console.log('来た日の記録：問題なし');
})().catch(e => { console.error(e); process.exit(1); });
