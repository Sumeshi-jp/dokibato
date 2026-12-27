// 人とボットの対戦の結果を、ボットのレートと勝敗に反映する。全員で同じ順位になるよう、増減だけを Firebase の Realtime Database に置く。決まりは database.rules.json
// bots/ゲーム/番号：{ r: レートの増減, w: 勝ち, l: 負け }　botsBy/人：最後に送った試合（同じ試合を2回数えない・続けて送れないようにするため）
// レートの保存（net.js）とは別の場所なので、ここが失敗しても、人のレートの保存や対戦には影響しない
const RateBots = (function () {
  'use strict';
  const P = RateEngine.people, KEY = 'rate-battle-bots', URL_DB = 'https://rate-battle-default-rtdb.asia-southeast1.firebasedatabase.app';
  const FRESH = 6e5, GAP = 9000, KEEP = 3 * 864e5, MOST = 3000, GAMES = ['poker', 'blackjack', 'bomb', 'daifugo', 'gomoku', 'gravity']; // 読み直す間隔、送る間隔、送れない分を残す期間、1試合で動かす上限
  let chain = Promise.resolve(), rest = 0, tell = () => {}, make = null;
  const int = v => Number.isFinite(+v) ? Math.trunc(+v) : 0, wait = ms => new Promise(ok => setTimeout(ok, ms));
  // 端末に残す分。all＝最後に読んだ全員分の増減、at＝読んだ時刻、due＝まだ送れていない試合
  const load = () => { let s = null; try { s = JSON.parse(localStorage.getItem(KEY)); } catch { /* 読めなければ空から */ } return { all: s && s.all || {}, at: s && s.at || 0, due: s && Array.isArray(s.due) ? s.due : [] }; };
  const save = s => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* 残せなくても遊べる */ } };
  const add = (all, x) => { const g = all[x.g] = all[x.g] || {}; for (const [id, r, res] of x.list) { const v = g[id] || [0, 0, 0]; g[id] = [v[0] + r, v[1] + (res > 0 ? 1 : 0), v[2] + (res < 0 ? 1 : 0)]; } return all; };
  // 読んだ分に、まだ送れていない自分の分を足して、順位表に入れる。変わったボットだけを動かす
  function show(s = load()) {
    const all = JSON.parse(JSON.stringify(s.all)); s.due.forEach(x => add(all, x)); let n = 0;
    for (const g of GAMES) for (const id of new Set([...Object.keys(P.moves[g] || {}), ...Object.keys(all[g] || {})])) { const a = P.moved(g, id), b = all[g] && all[g][id] || [0, 0, 0], d = b.map((v, i) => v - a[i]); if (d.some(v => v)) { P.move(g, +id, d); n++; } }
    if (n) tell(); return n;
  }
  const clean = v => { const all = {}; for (const g of GAMES) if (v && v[g]) { all[g] = {}; for (const [id, x] of Object.entries(v[g])) if (x && +id >= 0 && +id < P.N) all[g][+id] = [int(x.r), int(x.w), int(x.l)]; } return all; };

  // SDKを使わず1回ずつ読み書きする。つなぎっぱなしにしないので、同時接続の上限（100）に数えられない
  async function open() {
    const { user } = await RateNet.account(); return { uid: user.uid, ask: async (path, body) => { const r = await fetch(`${URL_DB}/${path}.json?auth=${await user.getIdToken()}`, body ? { method: 'PATCH', body: JSON.stringify(body) } : undefined); if (r.ok) return r.json(); throw Object.assign(new Error('bots ' + r.status), { no: r.status === 401 || r.status === 403 }); } };
  }
  const pack = (uid, x) => { // 1試合分。増減はサーバーの側で足すので、同時に送っても消えない
    const up = { [`botsBy/${uid}`]: { n: x.n, g: x.g, at: { '.sv': 'timestamp' }, ...Object.fromEntries(x.list.map(([id], i) => ['abc'[i], String(id)])) } }, inc = v => ({ '.sv': { increment: v } });
    for (const [id, r, res] of x.list) Object.assign(up, { [`bots/${x.g}/${id}/r`]: inc(r), [`bots/${x.g}/${id}/w`]: inc(res > 0 ? 1 : 0), [`bots/${x.g}/${id}/l`]: inc(res < 0 ? 1 : 0) }); return up;
  };
  async function flush(net) { // 残っている試合を古い順に送る。送れたら読んだ分へ移す
    for (;;) {
      const s = load(), x = s.due[0]; if (!x) return; if (Date.now() - x.at > KEEP) { s.due.shift(); save(s); continue; }
      let done = false; for (let k = 0; k < 2 && !done; k++) {
        try { await net.ask('', pack(net.uid, x)); done = true; } catch (e) {
          if (!e.no) throw e; const was = await net.ask(`botsBy/${net.uid}`); if (was && was.n === x.n) done = true; // 届いていたのに返事だけ切れていた
          else if (was && !k) await wait(GAP); else done = 'drop'; // 前の試合から間がなければ、待ってもう一度。それでも断られる記録は捨てる（決まりが反映されていないときは、上の読み取りで止まり、ここまで来ない）
        }
      }
      const t = load(), i = t.due.findIndex(v => v.n === x.n); if (i >= 0) { if (done !== 'drop') add(t.all, t.due[i]); t.due.splice(i, 1); save(t); } if (t.due.length) await wait(GAP);
    }
  }
  async function turn(force) { // 送ってから読む。順番に行うので、同じ試合を二重に数えない
    if (Date.now() < rest) return; const s = load(); if (!s.due.length && !force && Date.now() - s.at < FRESH) return;
    try { const net = await (make || open)(); await flush(net); const v = clean(await net.ask('bots')), t = load(); t.all = v; t.at = Date.now(); save(t); show(t); }
    catch { rest = Date.now() + 3e5; } // つながらない、または決まりがまだ反映されていない。5分は試さず、残りは次に送る
  }
  function sync(force) { // 何枚開いていても、送るのは1つのタブだけ
    if (!RateNet.use && !make) return Promise.resolve(); return chain = chain.then(() => navigator.locks ? navigator.locks.request(KEY, { ifAvailable: true }, l => l ? turn(force) : undefined) : turn(force)).catch(() => {});
  }
  // 試合が終わった。list は [[番号, レートの増減, 勝ち=1・負け=-1・数えない=0], …]
  function report(g, list) {
    list = list.filter(x => Number.isInteger(x[0]) && x[0] >= 0 && x[0] < P.N).slice(0, 3).map(([id, r, res]) => [id, Math.max(-MOST, Math.min(MOST, Math.round(r) || 0)), Math.sign(res)]).filter(x => x[1] || x[2]); if (!GAMES.includes(g) || !list.length) return;
    const s = load(), x = { n: Date.now().toString(36) + Math.random().toString(36).slice(2, 8), g, at: Date.now(), list }; if (RateNet.use || make) s.due = [...s.due, x].slice(-50); else add(s.all, x); // 手元の動作テストでは、送らずにこの端末だけで動かす
    save(s); show(s); sync();
  }
  show();
  return { report, sync, show, on: f => { tell = f; }, test: { load, pack, clean, KEY, net: f => { make = f; rest = 0; } } };
})();
