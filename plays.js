// 遊んだ回数の記録。運営ダッシュボードで、登録した人と遊んだ形跡を見るために使う。レートとは別の場所（plays）に置くので、失敗してもゲームには影響しない
const Plays = (function () {
  'use strict';
  const KEY = 'rate-battle-plays', KINDS = ['rate', 'free', 'room', 'share'], KEEP = 31, MAX = 1e6; // rate＝レート戦、free＝フリー、room＝友達の部屋、share＝「送る」を押した回数。日ごとの分は31日残す
  const int = v => Number.isFinite(+v) ? Math.min(MAX, Math.max(0, Math.trunc(+v))) : 0, obj = v => v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  // 届いた記録を、知っている形だけにする。days は 日付→[レート戦, フリー, 友達の部屋, 送る]
  function clean(x) {
    x = obj(x); const r = { games: {}, days: {}, last: typeof x.last === 'string' && /^[a-z]{1,12}$/.test(x.last) ? x.last : '' }; for (const k of KINDS) r[k] = int(x[k]);
    for (const [k, v] of Object.entries(obj(x.games))) if (/^[a-z]{1,12}$/.test(k) && int(v)) r.games[k] = int(v);
    for (const [d, v] of Object.entries(obj(x.days))) if (/^\d{5}$/.test(d) && Array.isArray(v)) r.days[d] = KINDS.map((_, i) => int(v[i])); return r;
  }
  function mix(a, b, s) { // b を足す（s＝1）か引く（s＝−1）
    a = clean(a); b = clean(b); const r = { ...a, games: { ...a.games }, days: { ...a.days }, last: s > 0 && b.last || a.last }; for (const k of KINDS) r[k] = int(a[k] + s * b[k]);
    for (const k in b.games) { r.games[k] = int((a.games[k] || 0) + s * b.games[k]); if (!r.games[k]) delete r.games[k]; }
    for (const d in b.days) { r.days[d] = b.days[d].map((v, i) => int((a.days[d] ? a.days[d][i] : 0) + s * v)); if (!r.days[d].some(Boolean)) delete r.days[d]; }
    r.days = Object.fromEntries(Object.entries(r.days).sort((x, y) => x[0] - y[0]).slice(-KEEP)); return r;
  }
  const add = (a, b) => mix(a, b, 1), minus = (a, b) => mix(a, b, -1), empty = x => !KINDS.some(k => x[k]);
  const one = (kind, game, day) => clean({ [kind]: 1, last: kind === 'share' ? '' : game, games: kind === 'share' ? {} : { [game]: 1 }, days: { [day]: KINDS.map(k => +(k === kind)) } });
  // まだ送っていない分は端末に置く。reg＝登録済みと送ったアカウント
  const read = () => { let s = null; try { s = JSON.parse(localStorage.getItem(KEY)); } catch { /* 読めなければ最初から */ } s = obj(s); return { n: clean(s.n), reg: typeof s.reg === 'string' ? s.reg : '' }; };
  const put = s => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* 残せなくても遊べる */ } };
  const lock = f => typeof navigator !== 'undefined' && navigator.locks ? navigator.locks.request(KEY, f) : f(); // 2つのタブで同じ分を送らない
  let chain = Promise.resolve();
  async function send() {
    const s = read(), { user } = await RateNet.account(), reg = user.isAnonymous ? '' : user.uid; if (empty(s.n) && (!reg || s.reg === reg)) return;
    await RateNet.played(s.n, !!reg); const now = read(); put({ n: minus(now.n, s.n), reg: reg || now.reg }); // 送っている間に増えた分は残す
  }
  // 送る。失敗した分は端末に残り、次に遊んだときか、開いたときに送る
  const flush = () => RateNet.use ? chain = chain.then(() => lock(send)).catch(() => {}) : Promise.resolve();
  const give = x => { if (!RateNet.use || !x) return; const s = read(); put({ ...s, n: add(s.n, x) }); return flush(); };
  const note = (kind, game) => give(one(kind, game, Visit.day())), forget = () => { try { localStorage.removeItem(KEY); } catch { /* 消せなくてもよい */ } };
  return { KINDS, clean, add, minus, one, empty, give, note, flush, forget };
})();
if (typeof module !== 'undefined') module.exports = Plays;
