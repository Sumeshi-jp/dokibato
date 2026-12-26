// 3つのゲームのルールとボット。画面には触らない。
(function (root) {
  'use strict';
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  function rng(seed) { // 種が同じなら同じ乱数になる
    let a = seed >>> 0;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  const gauss = r => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(6.283185 * r());

  // 相手はレート±50から選ぶ（マイナスでも同じ）。強さ（0〜1）はレートで決まり、400で0、2800で最大
  const skill = rate => clamp((rate - 400) / 2400, 0, 1);

  // ---- 1. ポーカー（テキサスホールデム、1対1） ----
  // 札は 0〜51。4で割った商が数字（0=2 … 12=A）、余りがマーク
  const RANK = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'], SUIT = ['♠', '♥', '♦', '♣'];
  const HAND = ['ハイカード', 'ワンペア', 'ツーペア', 'スリーカード', 'ストレート', 'フラッシュ', 'フルハウス', 'フォーカード', 'ストレートフラッシュ'];
  const rank = c => c >> 2, suit = c => c & 3;
  function score5(cards) { // 5枚以下の強さ。大きいほど強い
    const n = new Array(13).fill(0); for (const c of cards) n[rank(c)]++;
    const g = []; for (let k = 4; k > 0; k--) for (let v = 12; v >= 0; v--) if (n[v] === k) g.push(v);
    const a = n[g[0]], b = g.length > 1 ? n[g[1]] : 0, five = cards.length === 5, flush = five && cards.every(c => suit(c) === suit(cards[0]));
    let straight = five && g.length === 5 && g[0] - g[4] === 4; if (five && g.length === 5 && g[0] === 12 && g[1] === 3) { straight = true; g.push(g.shift()); g[4] = -1; } // A2345
    const type = straight && flush ? 8 : a === 4 ? 7 : a === 3 && b === 2 ? 6 : flush ? 5 : straight ? 4 : a === 3 ? 3 : a === 2 && b === 2 ? 2 : a === 2 ? 1 : 0;
    let s = type; for (let k = 0; k < 5; k++) s = s * 14 + (k < g.length ? g[k] + 1 : 0); return s;
  }
  const typeOf = s => Math.floor(s / 537824); // 14の5乗
  function evaluate(cards) { // 7枚までから一番強い5枚を選ぶ
    let best = -1, five = cards;
    if (cards.length <= 5) best = score5(cards);
    else { const n = cards.length, skip = n - 5; for (let a = 0; a < n; a++) for (let b = skip === 2 ? a + 1 : n; b < (skip === 2 ? n : n + 1); b++) { const h = cards.filter((_, i) => i !== a && i !== b), s = score5(h); if (s > best) { best = s; five = h; } } }
    return { score: best, type: typeOf(best), name: HAND[typeOf(best)], cards: five };
  }
  // どの札で何の役になったか。core＝役を作っている札、rest＝残りの札（同じ役のときの比べ合いに使う）
  function explain(cards) {
    const e = evaluate(cards), n = {}, R = c => RANK[rank(c)]; e.cards.forEach(c => { n[rank(c)] = (n[rank(c)] || 0) + 1; });
    const five = e.cards.slice().sort((a, b) => n[rank(b)] - n[rank(a)] || rank(b) - rank(a)), run = e.type === 4 || e.type === 8;
    if (run) { five.reverse(); if (rank(five[4]) === 12 && rank(five[0]) === 0 && rank(five[3]) === 3) five.unshift(five.pop()); }
    const core = e.type >= 4 && e.type !== 7 ? five : e.type ? five.filter(c => n[rank(c)] > 1) : five.slice(0, 1), rest = five.filter(c => !core.includes(c)), a = R(five[0]);
    const text = [`役なし ${a}`, `${a}のワンペア`, `${a}と${R(five[2] ?? five[0])}のツーペア`, `${a}のスリーカード`, `${a}〜${R(five[4] ?? five[0])}のストレート`, `${SUIT[suit(five[0])]}のフラッシュ`, `${a}と${R(five[3] ?? five[0])}のフルハウス`, `${a}のフォーカード`, `${a}〜${R(five[4] ?? five[0])}のストレートフラッシュ`][e.type];
    return { score: e.score, type: e.type, name: e.name, core, rest, five, text };
  }
  const poker = {
    explain,
    RANK, SUIT, HAND, rank, suit, evaluate, MAX: 4, OPEN: [0, 3, 4, 5],
    // 性格：bluff=弱くても賭ける割合、bet=自分から賭ける目安、tight=降りやすさ
    STYLES: [{ name: '堅実', bluff: .12, bet: .58, tight: .04 }, { name: '慎重', bluff: .04, bet: .64, tight: .09 }, { name: '強気', bluff: .22, bet: .52, tight: .01 }, { name: 'ブラフ好き', bluff: .34, bet: .58, tight: .03 }],
    deal(r) { const d = Array.from({ length: 52 }, (_, i) => i); for (let i = 0; i < 9; i++) { const j = i + Math.floor(r() * (52 - i)); [d[i], d[j]] = [d[j], d[i]]; } return { me: d.slice(0, 2), bot: d.slice(2, 4), board: d.slice(4, 9) }; },
    // 自分の手札と場の札だけから勝つ確率を見積もる。相手が賭けてきたほど、強い手を持っていると考える
    winProb(r, hole, board, foeBets, n = 220) {
      const left = []; for (let i = 0; i < 52; i++) if (!hole.includes(i) && !board.includes(i)) left.push(i);
      let win = 0, all = 0; const need = 5 - board.length;
      for (let k = 0; k < n; k++) {
        for (let i = 0; i < 2 + need; i++) { const j = i + Math.floor(r() * (left.length - i)); [left[i], left[j]] = [left[j], left[i]]; }
        const b = board.concat(left.slice(2, 2 + need)), foe = [left[0], left[1]], x = evaluate(hole.concat(b)).score, y = evaluate(foe.concat(b)).score; let w = 1;
        if (foeBets) w += foeBets * (board.length ? 0.6 * Math.min(3, evaluate(foe.concat(board)).type) : (rank(foe[0]) === rank(foe[1]) ? 1.2 : 0) + (rank(foe[0]) + rank(foe[1])) / 24);
        all += w; win += x > y ? w : x === y ? w / 2 : 0;
      }
      return win / all;
    },
    // mine / foe：それぞれが出した額（賭けの何倍か）
    TRUST: 0.3, // 相手の賭けをどれだけ「強い手だ」と受け取るか
    act(r, p, mine, foe, canRaise, style, sk = 1) { // 弱い相手ほど、自分から賭けず、降りずについてくる
      if (r() < (1 - sk) * 0.9) return foe > mine ? (p < 0.15 ? 'fold' : 'call') : canRaise && p > 0.85 ? 'raise' : 'check';
      p += (r() - 0.5) * 0.08;
      if (foe > mine) { if (p < (foe - mine) / (2 * foe) + style.tight - 0.03) return 'fold'; return canRaise && (p > 0.62 ? r() < 0.8 : r() < style.bluff * 0.3) ? 'raise' : 'call'; }
      return canRaise && (p > style.bet ? r() < 0.8 : r() < style.bluff) ? 'raise' : 'check';
    },
    mood(r, p, sk = 1) { return r() < (p < 0.5 ? 0.7 - 0.35 * sk : 0.1 + 0.25 * sk) ? // 強い相手ほど表情に出ない
       'sweat' : r() < 0.5 ? 'grin' : 'flat'; }
  };

  // ---- 2. 爆弾チキン ----
  const bomb = {
    GOAL: 9, MIN: 0.8,
    fuse: r => 2 + r() * 15,
    mult: t => t < 7 ? 1 : t < 13 ? 2 : 3,
    // 一番得な持ち時間の表。state＝自分がためた時間×相手がためた時間（0.2秒きざみ）。終盤から逆算する
    plan() {
      if (this.table) return this.table; const D = 0.2, G = Math.round(this.GOAL / D), L = Math.round(this.MIN / D), V = [], H = [];
      const alive = t => t <= 2 ? 1 : Math.max(0, (17 - t) / 15); for (let a = 0; a <= G; a++) { V.push([]); H.push([]); }
      for (let sum = 2 * G - 2; sum >= 0; sum--) for (let a = Math.max(0, sum - G + 1); a <= Math.min(G - 1, sum); a++) {
        const b = sum - a, s0 = alive(sum * D); if (!s0) { V[a][b] = -3; H[a][b] = L; continue; }
        let best = -9, hold = L, lost = 0;
        for (let h = 1; a + h <= G; h++) {
          lost += (alive((sum + h - 1) * D) - alive((sum + h) * D)) / s0 * this.mult((sum + h - 0.5) * D); if (h < L && a + h < G) continue;
          const v = alive((sum + h) * D) / s0 * (a + h === G ? this.mult((sum + h) * D) : -V[b][a + h]) - lost; if (v > best) { best = v; hold = h; }
        }
        V[a][b] = best; H[a][b] = hold;
      }
      return this.table = { V, H, D, G };
    },
    hold(r, t, mine, foe, sk = 1) { // ボットが何秒持つか。強いほど、得な持ち方を選ぶ
      if (r() > sk) return this.MIN + r() * 5; const p = this.plan(), k = x => Math.min(p.G - 1, Math.max(0, Math.round(x / p.D))), h = p.H[k(mine)][k(foe)] * p.D;
      return mine + h >= this.GOAL - 0.3 ? 99 : Math.max(this.MIN, h + (r() - 0.5) * 0.4);
    }
  };

  // ---- 3. ひとり相場（相手なし。賭けたレートが値動きで増減する） ----
  const market = {
    SEC: 60, TPS: 10, PRE: 150, UNIT: 60, FEE: 1.5, LEVS: [1, 2, 3], IDLE: 0.2,
    // レートが高いほど流れが弱く、ダマシが多い
    ease(rate) { return clamp(1.1 - (rate - 1000) / 1400, 0.2, 1.3); },
    path(r, ease = 1) {
      const n = this.PRE + this.SEC * this.TPS + 1, price = [1000], trend = 0.3 + 0.3 * ease; let left = 0, drift = 0, anchor = 1000, fake = 0;
      for (let i = 1; i < n; i++) {
        if (left-- <= 0) {
          left = 30 + Math.floor(r() * 70); const k = r(); anchor = price[i - 1]; fake = 0; drift = 0;
          if (k < trend) drift = (r() < 0.5 ? -1 : 1) * (0.2 + r() * 0.34) * (0.5 + 0.5 * ease);
          else if (k > trend + (1 - trend) * 0.45) fake = (r() < 0.5 ? -1 : 1) * 1.1;
        }
        let d = drift + gauss(r) * 1.1;
        if (!drift) d += (anchor - price[i - 1]) * 0.05;
        if (fake) { d += fake; if (Math.abs(price[i - 1] - anchor) > 10) fake = 0; }
        price.push(Math.max(100, price[i - 1] + d));
      }
      return price;
    },
    // 60秒間で取った値幅×倍率が、そのままレートの増減になる（UNIT で割って単位をそろえる。上限・下限なし）
    gain(points, mult = 1) { return points / this.UNIT * mult; }
  };

  // ---- 4. ブラックジャック（毎回52枚を切り直す。札番号はポーカーと同じ） ----
  const blackjack = {
    deck(r) { const d = Array.from({ length: 52 }, (_, i) => i); for (let i = 51; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; } return d; },
    total(cards) { // soft：Aを11として数えている
      let n = 0, a = 0; for (const c of cards) { const v = rank(c); if (v === 12) { a++; n += 11; } else n += Math.min(10, v + 2); }
      while (n > 21 && a) { n -= 10; a--; } return { n, soft: a > 0 };
    },
    natural(cards) { return cards.length === 2 && blackjack.total(cards).n === 21; },
    // 相手がもう1枚もらうか。cards は場の札＋手札。弱い相手ほど、やめどきがぶれる
    BEST: 18,
    wants(r, cards, sk = 1) { const { n, soft } = blackjack.total(cards); return n < 21 && n < (r() < sk ? blackjack.BEST + (soft ? 2 : 0) : 12 + Math.floor(r() * 8)); },
    // 21に一番近い人の番号。同点なら全員。同じ21なら2枚の方が強い。全員バーストなら空
    winners(hands) {
      const v = hands.map(c => { const n = blackjack.total(c).n; return n > 21 ? 0 : n * 2 + blackjack.natural(c); }), top = Math.max(...v);
      return top ? v.flatMap((x, i) => x === top ? [i] : []) : [];
    },
    // i番の人の差し引き（賭けの何倍か）。負けた人の賭けを、勝った人で山分けする
    share: (win, i, n) => !win.length || win.length === n ? 0 : win.includes(i) ? (n - win.length) / win.length : -1
  };

  // ---- 5. ハイ＆ロー（相手なし。次の札が上か下かを当て続け、好きなところで降りる） ----
  const hilo = {
    MAX: 20, // 20倍になったら自動で降りる
    mid: card => rank(card) >= 3 && rank(card) <= 9, // 5〜J。端の札はほとんど当たって増えないので、引き直す
    deck: r => { const d = Array.from({ length: 52 }, (_, i) => i); for (let i = 51; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; } return d; },
    // 当たったときに何倍になるか。使った札は計算に入れないので、残りの札を数えると得になる。1000付近は多め、1400からは少しずつ渋くなる
    step(card, up, rate = 1000) { const k = rank(card), n = up ? 12 - k : k; return n ? 1 + (12 / n - 1) * (rate < 1400 ? 1.12 - 0.12 * clamp((rate - 1000) / 400, 0, 1) : 1 - 0.1 * clamp((rate - 1400) / 1400, 0, 1)) : 0; },
    judge(card, next, up) { const d = rank(next) - rank(card); return d ? ((d > 0) === up ? 1 : -1) : 0; } // 1：当たり、-1：はずれ、0：同じ数字
  };

  // ---- ボット5万体。種が決まった乱数から作るので、どの端末でも同じ顔ぶれになり、保存もいらない ----
  // ---- 6. 大富豪（4人）。レート戦は BASE のルールで固定。友達の部屋では RULES を切り替えられる ----
  const daifugo = {
    JOKER: 52, // 2枚目のジョーカーは53
    PAY: [1, .5, -.5, -1], NAMES: ['大富豪', '富豪', '貧民', '大貧民'],
    BASE: { joker: 1, eight: 1, rev: 1, back: 0, lock: 0, run: 0, spade: 0, fall: 0 },
    RULES: [['eight', '8切り', '8を出すと場が流れる'], ['rev', '革命', '4枚以上で強さが逆になる'], ['back', '11バック', 'Jを出すと、流れるまで強さが逆'], ['lock', 'しばり', '続いたマークしか出せない'], ['run', '階段', '同じマークの続き数字を3枚以上'], ['spade', 'スペ3返し', '♠3が1枚のジョーカーに勝つ'], ['fall', '都落ち', '大富豪が次に1位を逃すと最下位']],
    isJ: c => c >= 52, str: c => c >= 52 ? 13 : ((c >> 2) + 12) % 13, // 強さ。3が0、2が12、ジョーカーは13
    way: g => !!g.rev !== !!g.back, // 今、強さが逆か（革命と11バックが重なると元に戻る）
    set(cards) { const v = [...new Set(cards.map(this.str))].filter(x => x < 13); return !cards.length || v.length > 1 ? null : { n: cards.length, v: v.length ? v[0] : 13 }; },
    stair(cards, down) { // 階段。ジョーカーは間を埋めるか、端につなぐ
      const a = cards.filter(c => c < 52), n = cards.length, v = a.map(this.str); if (n < 3 || a.length < 2 || new Set(a.map(c => c & 3)).size > 1 || new Set(v).size < v.length) return null;
      const lo = Math.min(...v), hi = Math.max(...v), extra = n - (hi - lo + 1); if (extra < 0) return null; return { n, v: down ? Math.max(0, lo - extra) : lo - Math.max(0, hi + extra - 12), run: 1 };
    },
    kind(cards, g) { const s = g.field && g.field.run ? null : this.set(cards); return s || (g.rule.run && !(g.field && !g.field.run) ? this.stair(cards, this.way(g)) : null); }, // 出せる形か。だめなら null
    beats(cards, g) {
      const k = this.kind(cards, g), f = g.field; if (!k) return false; if (!f) return true; if (k.n !== f.n) return false;
      if (f.v === 13) return !!g.rule.spade && k.n === 1 && cards[0] === 4; // ジョーカーに勝てるのは♠3だけ
      if (g.lock) { const s = cards.filter(c => c < 52).map(c => c & 3); if (!s.every(x => g.lock.includes(x))) return false; }
      return k.v === 13 || (this.way(g) ? k.v < f.v : k.v > f.v);
    },
    // 今出せる組をすべて。all でなければ、マーク違いは1つにまとめる（しばりがあるときは分ける）
    moves(hand, g, all) {
      const f = g.field, by = new Map(), js = hand.filter(c => c >= 52), out = []; all = all || g.rule.lock; for (const c of hand) if (c < 52) { const v = this.str(c); by.has(v) ? by.get(v).push(c) : by.set(v, [c]); }
      if (!(f && f.run)) {
        for (const a of by.values()) for (let b = 1; b < 1 << a.length; b++) { const p = a.filter((c, i) => b >> i & 1); if (!all && p[p.length - 1] !== a[p.length - 1]) continue; for (let j = 0; j <= js.length; j++) if (!f || p.length + j === f.n) out.push([...p, ...js.slice(0, j)]); }
        for (let j = 1; j <= js.length; j++) if (!f || j === f.n) out.push(js.slice(0, j));
      }
      if (g.rule.run && !(f && !f.run)) for (let s = 0; s < 4; s++) { const at = {}; for (const c of hand) if (c < 52 && (c & 3) === s) at[this.str(c)] = c; for (let n = f ? f.n : 3; n <= (f ? f.n : 13); n++) for (let v = 0; v + n <= 13; v++) { const p = []; for (let i = 0; i < n; i++) if (at[v + i] !== undefined) p.push(at[v + i]); if (p.length > 1 && n - p.length <= js.length) out.push([...p, ...js.slice(0, n - p.length)]); } }
      return out.filter(x => this.beats(x, g));
    },
    blank: (hands, turn, rule, champ = -1) => ({ hands, rule, champ, fallen: -1, field: null, cards: [], lock: null, back: false, owner: -1, turn, rev: false, passed: [false, false, false, false], out: [], over: false }),
    start(r, rule = this.BASE, champ = -1) {
      const n = 52 + rule.joker, d = Array.from({ length: n }, (_, i) => i); for (let i = n - 1; i > 0; i--) { const k = Math.floor(r() * (i + 1)); [d[i], d[k]] = [d[k], d[i]]; }
      const hands = [[], [], [], []], from = Math.floor(r() * 4); d.forEach((c, i) => hands[(i + from) % 4].push(c)); for (const h of hands) h.sort((a, b) => this.str(a) - this.str(b) || a - b);
      return this.blank(hands, Math.floor(r() * 4), rule, champ);
    },
    // 今の番の人が出す（null はパス）。何が起きたかを返す
    apply(g, cards) {
      const s = g.turn, R = g.rule, ev = { seat: s, cards, rev: false, eight: false, back: false, lock: false, spade: false, fall: -1, clear: false, done: false }, next = i => { do i = (i + 1) % 4; while (!g.hands[i].length); return i; };
      if (cards) {
        const k = this.kind(cards, g), old = g.cards, suits = a => a.some(c => c >= 52) ? '' : a.map(c => c & 3).sort().join(); ev.spade = !!g.field && g.field.v === 13;
        if (R.lock && !g.lock && g.field && suits(cards) && suits(cards) === suits(old)) { g.lock = cards.map(c => c & 3); ev.lock = true; }
        g.field = k; g.cards = cards; g.owner = s; g.hands[s] = g.hands[s].filter(c => !cards.includes(c));
        if (R.rev && cards.length >= 4) { g.rev = !g.rev; ev.rev = true; } if (R.back && !k.run && k.v === 8) { g.back = !g.back; ev.back = true; } ev.eight = !!R.eight && !k.run && k.v === 5;
        if (!g.hands[s].length) { g.out.push(s); ev.done = true; if (R.fall && g.out.length === 1 && g.champ >= 0 && g.champ !== s) { ev.fall = g.fallen = g.champ; g.hands[g.champ] = []; } }
        if (g.hands.filter(h => h.length).length === 1) { g.out.push(g.hands.findIndex(h => h.length)); if (g.fallen >= 0) g.out.push(g.fallen); g.over = true; return ev; }
      } else g.passed[s] = true;
      let to = -1; if (!ev.eight && !ev.spade) for (let k = 1; k <= 4; k++) { const i = (s + k) % 4; if (i === g.owner) break; if (g.hands[i].length && !g.passed[i]) { to = i; break; } }
      if (to < 0) { ev.clear = true; g.field = g.lock = null; g.back = false; g.cards = []; g.passed = [false, false, false, false]; to = g.hands[g.owner].length ? g.owner : next(g.owner); }
      g.turn = to; return ev;
    },
    pause: (ev, cards) => (cards ? 500 : 250) + (ev.fall >= 0 ? 900 : 0) + (ev.rev ? 900 : ev.eight || ev.back || ev.spade || ev.lock ? 800 : 0), // 画面で見せる時間（ミリ秒）
    // 手札の良さ。残りの組が少なく、強い組が多いほど高い
    worth(hand, rev, eight = 1) { const by = {}; for (const c of hand) { const v = this.str(c); by[v] = (by[v] || 0) + 1; } let s = 0; for (const v in by) { const x = +v === 13 ? 1 : (rev ? 12 - v : +v) / 12; s -= 1 - .9 * Math.max(x ** 3, eight && +v === 5 ? .75 : 0); } return s; },
    choose(r, g, sk = 1) {
      const s = g.turn, hand = g.hands[s], list = this.moves(hand, g); if (!list.length) return null;
      if (r() > .5 + .5 * sk) return g.field && r() < .3 ? null : list[Math.floor(r() * list.length)]; // 弱い相手は、ときどき適当に出す
      const R = g.rule, down = this.way(g), now = this.worth(hand, g.rev, R.eight), foes = g.hands.filter((h, i) => i !== s && h.length).map(h => h.length), near = Math.min(...foes); let best = null, top = -9;
      for (const c of list) {
        const rest = hand.filter(x => !c.includes(x)); if (!rest.length) return c;
        const rev = R.rev && c.length >= 4 ? !g.rev : g.rev, k = this.kind(c, g), x = k.v === 13 ? 1 : (down ? 12 - k.v : k.v) / 12, groups = new Set(rest.map(this.str)).size;
        let v = this.worth(rest, rev, R.eight) - now + .04 * c.length; if (groups === 1 && (x > .9 || (R.eight && !k.run && k.v === 5))) v += 2; // 次で上がれるなら、強い札で場を取る
        if (!g.field && near <= 2 && c.length <= near && x < .7) v -= .5; if (v > top) { top = v; best = c; }
      }
      return g.field && top < (near <= 3 || hand.length <= 5 ? .02 : .22) ? null : best;
    }
  };
  const people = {
    N: 50000, GAMES: ['poker', 'blackjack', 'hilo', 'bomb', 'market', 'daifugo'], cache: {},
    day: () => Math.floor(Date.now() / 864e5),
    names() {
      if (this.list) return this.list; const r = rng(20261226), pick = a => a[Math.floor(r() * a.length)], seen = new Set(), out = [];
      const nick = 'haru ゆうた さとけん mimi たくみ なな りく あおい そうた ひなた れん ゆい かず まさ とも しん けんた みさき ryo kaito yuki sora rin taku nao leo kei jun ren hina mei aki shun riku momo koko moka luna noa kuro shiro tama ぽち みけ ちび もち おもち だいふく きなこ あんこ わさび しらす たこ いくら まぐろ さば ねぎ ごま みそ むぎ つむぎ こむぎ くるみ すず ゆず れもん もも りんご みかん ぶどう めろん バナナ プリン ラムネ ソーダ ココア もなか カヌレ マカロン クッキー ラテ モカ'.split(' ');
      const head = '眠い 無敗の 夜の 朝の 週末 深夜の 本気の 元 暴走 謎の 通りすがり 赤い 青い 黒い 白い 最強 最弱 流浪の 孤高の 腹ペコ 強気な 弱気な 笑う 踊る 走る 二代目 自称 隣の 伝説の 省エネ'.split(' '), tail = 'ねこ いぬ クマ たぬき きつね パンダ ペンギン うさぎ カピバラ サメ タコ カニ カラス ハト ゴリラ 侍 忍者 店長 部長 先輩 後輩 博士 船長 係長 大家 おにぎり ラーメン カレー 餃子 寿司 焼肉 たい焼き 豆腐 納豆 こたつ 布団 自転車'.split(' ');
      while (out.length < this.N) {
        const k = r(); let s = k < .05 ? pick(nick) : k < .62 ? pick(nick) + Math.floor(r() * 1000) : k < .84 ? pick(nick) + '_' + pick('abcdefghijklmnopqrstuvwxyz'.split('')) + Math.floor(r() * 100) : k < .92 ? pick(nick) + pick(['さん', 'くん', '丸', '太郎', '姫', '王', '改', '@休止中']) : pick(head) + pick(tail);
        if (seen.has(s)) s += Math.floor(r() * 1e4); if (s.length > 10 || seen.has(s)) continue; seen.add(s); out.push(s);
      }
      return this.list = out;
    },
    // そのゲームの全員のレート。多くは1000前後で、上も下も少しだけ遠くまで広がる。日ごとに少し動く
    table(game, day = this.day()) {
      const key = game + day; if (this.cache[key]) return this.cache[key]; const r = rng(7919 * (this.GAMES.indexOf(game) + 1)), rate = new Int32Array(this.N), order = new Uint32Array(this.N);
      for (let i = 0; i < this.N; i++) { const z = Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(6.283185 * r()); rate[i] = Math.round(1000 + 450 * (z + .15 * z * Math.abs(z)) + 30 * Math.sin(i * 1.7 + day * .9)); order[i] = i; }
      order.sort((a, b) => rate[b] - rate[a] || a - b); return this.cache[key] = { rate, order };
    },
    above(game, rate) { const { rate: v, order: o } = this.table(game); let a = 0, b = this.N; while (a < b) { const c = (a + b) >> 1; if (v[o[c]] > rate) a = c + 1; else b = c; } return a; }, // 自分より上の人数
    rank(game, rate) { return this.above(game, rate) + 1; },
    get(game, id) { // 名前・レート・戦績・性格。勝率はレートが高いほど少し高い
      const rate = this.table(game).rate[id], q = rng(id * 5 + this.GAMES.indexOf(game) + 11), n = Math.round(12 + 900 * q() ** 3 + Math.abs(rate - 1000) / 8), win = Math.round(n * clamp(.5 + (rate - 1000) / 14000 + (q() - .5) * .06, .2, .8)); return { id, name: this.names()[id], rate, win, lose: n - win, style: id % 4 };
    },
    // レートの近い相手（±50）。少なければ、いちばん近い10人から選ぶ
    find(r, game, rate, not = -1) {
      const o = this.table(game).order; let a = this.above(game, rate + 50), b = this.above(game, rate - 51); if (b - a < 10) { a = clamp(this.above(game, rate) - 5, 0, this.N - 10); b = a + 10; }
      let id; do id = o[a + Math.floor(r() * (b - a))]; while (id === not); return this.get(game, id);
    }
  };

  root.RateEngine = { skill, rng, clamp, poker, bomb, market, blackjack, hilo, daifugo, people };
  if (typeof module !== 'undefined') module.exports = root.RateEngine;
})(typeof globalThis !== 'undefined' ? globalThis : this);
