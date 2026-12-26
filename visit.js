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
  // 翌日が終わった人だけで割合を出す。list は記録の配列
  function rate(list, today) {
    const all = list.filter(v => !v.old), done = all.filter(v => v.first <= today - 2), back = done.filter(v => came(v, 1)).length;
    const days = Array.from({ length: 14 }, (_, i) => { const d = today - 13 + i, l = all.filter(v => v.first === d); return { d, n: l.length, back: l.filter(v => came(v, 1)).length, open: d > today - 2 }; });
    return { n: done.length, back, pct: done.length ? Math.round(back / done.length * 100) : null, days };
  }
  // ゲームを開いたとき、日付が変わって戻ってきたときに呼ぶ。同じ日は1回だけ送り、送れなければ次に開いたときにまとめて送る
  function mark(send) {
    let v = null, old = false; try { old = !!localStorage.getItem(GAME); v = JSON.parse(localStorage.getItem(KEY)); } catch { /* 読めなければ最初から */ }
    const x = next(v, day(), old), key = `${x.first}.${x.seen}`, sent = v && v.sent; const put = s => { try { localStorage.setItem(KEY, JSON.stringify({ ...x, sent: s })); } catch { /* 残せなくても遊べる */ } };
    if (sent === key) return Promise.resolve(false); put(sent); return send(x).then(() => { put(key); return true; }, () => false);
  }
  return { day, next, came, rate, mark };
})();
if (typeof module !== 'undefined') module.exports = Visit;
