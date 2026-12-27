// 今日のお題と連勝。レートは増えない（遊んだ時間だけで強くならないように）。お題は日付から決まり、全員同じ
const Daily = (function () {
  'use strict';
  const NAMES = { poker: 'ポーカー', daifugo: '大富豪', blackjack: 'ブラックジャック', hilo: 'ハイ＆ロー', bomb: '爆弾チキン', market: 'ひとり相場', gomoku: '五目ならべ', gravity: 'グラビティ' }, KEYS = Object.keys(NAMES), K = KEYS.length;
  const day = (t = new Date()) => `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
  const before = d => { const [y, m, n] = d.split('-').map(Number); return day(new Date(y, m - 1, n - 1)); };
  const sum = o => Object.values(o).reduce((a, b) => a + b, 0);
  function tasks(d) {
    const [y, mo, da] = d.split('-').map(Number), n = Math.round(Date.UTC(y, mo - 1, da) / 864e5), a = KEYS[n % K], b = KEYS[(n + 1 + Math.floor(n / K) % (K - 1)) % K];
    const last = [['3種類のゲームで遊ぶ', 3, s => Object.keys(s.play).length], ['合わせて3回勝つ', 3, s => sum(s.win)], ['2連勝する', 2, s => s.best]][n % 3];
    return [[`${NAMES[a]}で1回勝つ`, 1, s => s.win[a] || 0], [`${NAMES[b]}で2回遊ぶ`, 2, s => s.play[b] || 0], last].map(([text, need, f]) => ({ text, need, now: s => Math.min(need, f(s)) }));
  }
  const state = (data, d = day()) => data.today && data.today.d === d ? data.today : (data.today = { d, win: {}, play: {}, run: 0, best: 0 });
  const list = (data, d = day()) => { const s = state(data, d); return tasks(d).map(t => ({ text: t.text, need: t.need, now: t.now(s) })); };
  const days = (data, d = day()) => { const x = data.days; return x && (x.last === d || x.last === before(d)) ? x.n : 0; }; // 続けて全部クリアした日数
  function record(data, game, units, d = day()) { // 1試合ごとに呼ぶ。新しくクリアしたお題を返す
    const s = state(data, d), g = data[game], old = list(data, d);
    s.play[game] = (s.play[game] || 0) + 1; if (units > 0) { s.win[game] = (s.win[game] || 0) + 1; s.best = Math.max(s.best, ++s.run); g.run = (g.run || 0) + 1; g.best = Math.max(g.best || 0, g.run); } else if (units < 0) s.run = g.run = 0;
    const now = list(data, d), news = now.filter((t, i) => t.now === t.need && old[i].now < t.need).map(t => t.text);
    if (news.length && now.every(t => t.now === t.need)) data.days = { last: d, n: days(data, d) + 1 };
    return news;
  }
  const quit = data => { if (data.today) data.today.run = 0; }; // 途中で抜けた負け。お題の連勝も切れる
  return { day, tasks, list, days, record, quit };
})();
if (typeof module !== 'undefined') module.exports = Daily;
