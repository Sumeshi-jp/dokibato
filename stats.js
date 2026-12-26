// 戦績。レートの推移と最近の試合をこの端末に残し、集計とグラフを作る
const Stats = (function () {
  'use strict';
  const HIST = 100, LOG = 50; // 残す数。推移はゲームごと、試合は全ゲーム合わせて
  // レートが動いた後に呼ぶ。d＝増減、res＝勝ち1・負け−1・引き分け0、quit＝途中で抜けた
  function track(data, game, d, res, quit) {
    const g = data[game]; if (!Array.isArray(g.hist) || !g.hist.length) g.hist = [g.rate - d]; g.hist = [...g.hist, g.rate].slice(-HIST - 1);
    data.log = [{ g: game, d, r: res, t: Date.now(), ...(quit ? { q: 1 } : {}) }, ...(Array.isArray(data.log) ? data.log : [])].slice(0, LOG);
  }
  const clean = log => (Array.isArray(log) ? log : []).filter(x => x && typeof x.g === 'string' && Number.isFinite(x.d) && Number.isFinite(x.t)).slice(0, LOG);
  function sum(list) { // 勝率は引き分けを除く
    const win = list.reduce((a, g) => a + g.win, 0), lose = list.reduce((a, g) => a + g.lose, 0), n = win + lose;
    return { win, lose, n, pct: n ? Math.round(win / n * 100) : null, best: Math.max(0, ...list.map(g => g.best || 0)) };
  }
  const when = (t, now = new Date()) => { const d = new Date(t), hm = `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; return d.toDateString() === now.toDateString() ? `今日 ${hm}` : `${d.getMonth() + 1}/${d.getDate()} ${hm}`; };
  // 1本線のグラフ。なぞると（矢印キーでも）その時点のレートが出る
  function chart(box, v, num) {
    const W = 340, H = 150, L = 8, R = 332, T = 14, B = 136, lo = Math.min(...v), hi = Math.max(...v), span = hi - lo || 1, n = v.length - 1;
    const x = i => L + (R - L) * i / n, y = a => hi === lo ? (T + B) / 2 : B - (B - T) * (a - lo) / span, dot = i => `cx="${x(i).toFixed(1)}" cy="${y(v[i]).toFixed(1)}"`;
    box.innerHTML = `<p class="read"><span></span><b class="num"></b></p><svg viewBox="0 0 ${W} ${H}" tabindex="0" role="img" aria-label="レートの推移。最高${num(hi)}、最低${num(lo)}、今${num(v[n])}"><g class="grid"><path d="M${L} ${T}H${R}M${L} ${B}H${R}"/></g><path class="cross"/><path class="trend" d="M${v.map((a, i) => `${x(i).toFixed(1)} ${y(a).toFixed(1)}`).join('L')}"/><circle r="5" ${dot(n)}/></svg><p class="ends num"><span>最高 ${num(hi)}</span><span>最低 ${num(lo)}</span></p>`;
    const s = box.querySelector('svg'), c = s.querySelector('circle'), cross = s.querySelector('.cross'), [name, val] = box.querySelector('.read').children; let at = n;
    const show = i => { at = Math.max(0, Math.min(n, i)); c.setAttribute('cx', x(at)); c.setAttribute('cy', y(v[at])); cross.setAttribute('d', at === n ? '' : `M${x(at)} ${T}V${B}`); name.textContent = at === n ? '今' : `${n - at}試合前`; val.textContent = num(v[at]); };
    const move = e => { const q = s.getBoundingClientRect(); show(Math.round(((e.clientX - q.left) / q.width * W - L) / (R - L) * n)); };
    s.onpointerdown = s.onpointermove = move; s.onpointerleave = s.onpointercancel = () => show(n);
    s.onkeydown = e => { const k = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (k) { e.preventDefault(); show(at + k); } }; s.onblur = () => show(n); show(n);
  }
  return { track, clean, sum, when, chart };
})();
if (typeof module !== 'undefined') module.exports = Stats;
