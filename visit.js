// 来た日の記録。運営ダッシュボードで「翌日も来た人」の割合を出すために使う。日付は日本時間で数える
const Visit = (function () {
  'use strict';
  const KEY = 'rate-battle-visit', GAME = 'rate-battle-v1', SPAN = 30; // 最初の日から30日後まで
  const day = (t = Date.now()) => Math.floor((t + 324e5) / 864e5);
  // v＝前の記録（なければ null）。seen は、最初の日から k 日後に来たら 2の k 乗を足した数
  function next(v, today, old) {
    if (!v || !Number.isInteger(v.first) || !Number.isInteger(v.seen) || today < v.first) return { first: today, seen: 1, old: !!old };
    const k = today - v.first; return { first: v.first, seen: k > SPAN ? v.seen : v.seen | 1 << k, old: !!v.old };
  }
  const came = (v, k) => !!(v.seen & 1 << k);
  // k 日後も来た人の割合。その日が終わった人だけで出す。list は記録の配列
  function rate(list, today, k = 1) {
    const all = list.filter(v => !v.old), done = all.filter(v => v.first < today - k), back = done.filter(v => came(v, k)).length;
    const days = Array.from({ length: 14 }, (_, i) => { const d = today - 13 + i, l = all.filter(v => v.first === d); return { d, n: l.length, back: l.filter(v => came(v, k)).length, open: d >= today - k }; });
    return { n: done.length, back, pct: done.length ? Math.round(back / done.length * 100) : null, days };
  }
  const on = (v, d) => d >= v.first && d - v.first <= SPAN && came(v, d - v.first); // d の日に来たか
  // 日ごとの来た人数。fresh＝その日が初めての人。記録を始める前からの人（old）は、いつも「戻ってきた人」
  const daily = (list, today, len = 14) => Array.from({ length: len }, (_, i) => { const d = today - len + 1 + i, l = list.filter(v => on(v, d)), fresh = l.filter(v => v.first === d && !v.old).length; return { d, n: l.length, fresh, back: l.length - fresh }; });
  // from から to までに1日でも来た人の数
  const within = (list, from, to) => list.filter(v => { for (let d = from; d <= to; d++) if (on(v, d)) return true; return false; }).length;
  // ゲームを開いたとき、日付が変わって戻ってきたときに呼ぶ。同じ日は1回だけ送り、送れなければ次に開いたときにまとめて送る
  function mark(send) {
    let v = null, old = false; try { old = !!localStorage.getItem(GAME); v = JSON.parse(localStorage.getItem(KEY)); } catch { /* 読めなければ最初から */ }
    const x = next(v, day(), old), key = `${x.first}.${x.seen}`, sent = v && v.sent; const put = s => { try { localStorage.setItem(KEY, JSON.stringify({ ...x, sent: s })); } catch { /* 残せなくても遊べる */ } };
    if (sent === key) return Promise.resolve(false); put(sent); return send(x).then(() => { put(key); return true; }, () => false);
  }
  return { day, next, came, on, rate, daily, within, mark };
})();
if (typeof module !== 'undefined') module.exports = Visit;
