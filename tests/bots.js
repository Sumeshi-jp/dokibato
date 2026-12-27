// ボットのレートの動きと、対戦結果の反映（bots.js）を確かめる。本番にはつながない。使い方：node tests/bots.js
const fs = require('fs'), path = require('path'), A = require('assert'), P = require('../engine.js').people, src = fs.readFileSync(path.join(__dirname, '../bots.js'), 'utf8');
const seat = (g, id) => [...P.table(g).order].indexOf(id), sorted = g => { const { rate, order } = P.table(g); A.equal(new Set(order).size, P.N); for (let i = 1; i < P.N; i++) A(rate[order[i - 1]] > rate[order[i]] || rate[order[i - 1]] === rate[order[i]] && order[i - 1] < order[i]); };
{ // 時間がたつと動く。試合をしていないボットは動かず、勝ち負けは減らない
  let now = 240; P.slot = () => now; const ids = Array.from({ length: 400 }, (_, i) => i * 125), a = ids.map(i => [P.get('poker', i), P.played(i, 'poker', now)]), top = [...P.table('poker').order.slice(0, 100)]; now += 72; let still = 0, moved = 0;
  ids.forEach((i, k) => { const b = P.get('poker', i), n = P.played(i, 'poker', now) - a[k][1]; A(b.win >= a[k][0].win && b.lose >= a[k][0].lose); A.equal(b.win + b.lose - a[k][0].win - a[k][0].lose, n); if (!n) { A.equal(b.rate, a[k][0].rate); still++; } else if (b.rate !== a[k][0].rate) moved++; }); A(still > 40 && moved > 150);
  const week = [...P.table('poker').order.slice(0, 100)], out = top.filter(i => !week.includes(i)).length; A(out >= 5 && out <= 40); console.log(`時間で動く：OK（3日で、上位100人のうち${out}人が入れ替わる）`);
  for (const s of [0, 24 * 30, 24 * 400]) { now = s; const { rate, order } = P.table('poker'); A(rate[order[0]] > 4200 && rate[order[0]] < 6000 && Math.abs(rate[order[9999]] - 1500) < 40 && Math.abs(rate[order[24999]] - 1000) < 40); } now = 240; console.log('1年たっても、レートの広がりは同じ：OK');
}
{ // 1体だけ動かしても、全部並べ直したのと同じ並びになる
  P.table('total'); const o = P.table('bomb').order; for (const [k, d] of [[0, -900], [5, 3000], [30000, 700], [49999, 5000], [200, -1], [200, 1], [49999, -3000], [7, 0]]) { const id = o[k], was = P.get('bomb', id); P.move('bomb', id, [d, 1, 0]); const x = P.get('bomb', id); A.equal(x.rate, was.rate + d); A.equal(x.win, was.win + 1); A.equal(x.lose, was.lose); }
  sorted('bomb'); sorted('total'); const keep = [...P.table('bomb').order]; P.cache = {}; A.deepEqual([...P.table('bomb').order], keep); console.log('1体だけの移動：OK');
}
// 模擬のサーバー。増減の足し算と、同じ試合・続けて送るのを断る決まりだけをまねる
const db = { bots: {}, by: {} }; let mode = 'ok', clock = 0;
const net = uid => async () => ({ uid, ask: async (p, body) => {
  if (mode === 'off') throw new Error('切断'); if (mode === 'none') throw Object.assign(new Error(), { no: true });
  if (!body) return JSON.parse(JSON.stringify(p === 'bots' ? db.bots : db.by[uid] || null)); const me = body['botsBy/' + uid], was = db.by[uid]; if (was && (was.n === me.n || clock - was.at < 8000)) throw Object.assign(new Error(), { no: true });
  db.by[uid] = { ...me, at: clock }; for (const [k, v] of Object.entries(body)) if (k.startsWith('bots/')) { const [, g, id, f] = k.split('/'), x = (db.bots[g] = db.bots[g] || {})[id] = db.bots[g][id] || { r: 0, w: 0, l: 0 }; x[f] += v['.sv'].increment; }
  if (mode === 'lost') { mode = 'ok'; throw new Error('返事だけ切れた'); } return {};
} });
function device(uid) { const box = {}, B = new Function('RateEngine', 'RateNet', 'localStorage', 'navigator', 'setTimeout', src + ';return RateBots')({ people: Object.assign(Object.create(P), { moves: {}, cache: {} }) }, { use: false }, { getItem: k => k in box ? box[k] : null, setItem: (k, v) => { box[k] = v; } }, {}, (f, ms) => { clock += ms; setImmediate(f); }); B.test.net(net(uid)); return B; }
(async () => {
  const a = device('a'), b = device('b'); clock = 1e6; a.report('poker', [[7, -60, -1]]); b.report('poker', [[7, -40, -1]]); await a.sync(true); await b.sync(true); A.deepEqual(db.bots.poker[7], { r: -100, w: 0, l: 2 }); await a.sync(true); A.deepEqual(a.test.load().all.poker[7], [-100, 0, 2]); A.equal(a.test.load().due.length, 0); console.log('2人が同じボットと対戦：OK');
  mode = 'lost'; clock += 9000; a.report('poker', [[8, 50, 1]]); await a.sync(true); A.equal(a.test.load().due.length, 1); a.test.net(net('a')); await a.sync(true); A.deepEqual(db.bots.poker[8], { r: 50, w: 1, l: 0 }); A.equal(a.test.load().due.length, 0); console.log('返事だけ切れても、二重に数えない：OK');
  a.report('bomb', [[1, 10, 1]]); a.report('bomb', [[1, 10, 1]]); a.report('blackjack', [[1, 130, 1], [2, -130, -1], [3, -130, -1]]); await a.sync(true); A.deepEqual(db.bots.bomb[1], { r: 20, w: 2, l: 0 }); A.deepEqual(db.bots.blackjack[2], { r: -130, w: 0, l: 1 }); console.log('続けて遊んでも、全部届く：OK');
  mode = 'off'; clock += 9000; a.report('gomoku', [[4, 99999, 1]]); await a.sync(true); A.equal(a.test.load().due[0].list[0][1], 3000); mode = 'none'; a.test.net(net('a')); await a.sync(true); A.equal(a.test.load().due.length, 1); mode = 'ok'; a.test.net(net('a')); await a.sync(true); A.equal(db.bots.gomoku[4].r, 3000); console.log('切断中・決まりの反映前は端末に残り、あとで届く：OK');
  a.report('hilo', [[1, 5, 1]]); a.report('poker', [[-1, 5, 1], [50000, 5, 1], ['x', 1, 1]]); A.equal(a.test.load().due.length, 0); console.log('ボットの反映：問題なし');
})().catch(e => { console.error(e); process.exit(1); });
