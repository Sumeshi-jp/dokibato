// ゲームのルールとボット。画面には触らない。
(function (root) {
  'use strict';
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  function rng(seed) { // 種が同じなら同じ乱数になる
    let a = seed >>> 0;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  const gauss = r => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(6.283185 * r());

  // 相手はレート±50から選ぶ（マイナスでも同じ）。強さ（0〜1）はレートで決まり、400で0、2800で最大
  // 五目ならべとグラビティは運で勝てないので、1300からはゆっくり強くし、1位のあたり（5000）でも慣れた人が五分に戦える強さで止める
  const PEAK = { gomoku: .65, gravity: .52 }, skill = (rate, game) => { const s = clamp((rate - 400) / 2400, 0, 1), top = PEAK[game]; return top && s > .375 ? .375 + (top - .375) * clamp((rate - 1300) / 3700, 0, 1) : s; };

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
    mid: card => rank(card) >= 1 && rank(card) <= 11, // 3〜K。2 と A は片方しか選べず必ず当たるので、引き直す。3 と K は大穴を狙える
    deck: r => { const d = Array.from({ length: 52 }, (_, i) => i); for (let i = 51; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; } return d; },
    // 当たったときに何倍になるか。使った札は計算に入れないので、残りの札を数えると得になる。1000付近は多め、1400からは少しずつ渋くなる
    step(card, up, rate = 1000) { const k = rank(card), n = up ? 12 - k : k; return n ? 1 + (12 / n - 1) * (rate < 1400 ? 1.12 - 0.12 * clamp((rate - 1000) / 400, 0, 1) : 1 - 0.1 * clamp((rate - 1400) / 1400, 0, 1)) : 0; },
    judge(card, next, up) { const d = rank(next) - rank(card); return d ? ((d > 0) === up ? 1 : -1) : 0; } // 1：当たり、-1：はずれ、0：同じ数字
  };

  // ---- ボット5万体。種が決まった乱数と時刻から作るので、どの端末でも同じ顔ぶれ・同じレートになる。保存するのは、人と対戦した分だけ（bots.js） ----
  // ---- 6. 大富豪（4人）。レート戦は ROOM のルールで固定。友達の部屋も ROOM から始めて、RULES と BANS を切り替えられる。BASE はテスト用の最小のルール ----
  const daifugo = {
    JOKER: 52, // 2枚目のジョーカーは53
    PAY: [1, .5, -.5, -1], NAMES: ['大富豪', '富豪', '貧民', '大貧民'],
    BASE: { joker: 1, eight: 1, rev: 1, jk: 1, ban: 0 },
    ROOM: { joker: 1, run: 1, lock: 1, num: 1, geki: 1, eight: 1, back: 1, rev: 1, spade: 1, seven: 1, ten: 1, bomb: 1, skip5: 1, jk: 1, ban: 7 },
    // 並び順は保存の形（rulePack）に使うので、足すときは最後に足す
    RULES: [['run', '階段', '同じマークの続き数字を3枚以上'], ['lock', 'マーク縛り', '同じマークが続くと、そのマークだけ'], ['num', '数字縛り', '数字が続くと、次の数字だけ'], ['geki', '激シバ', 'マークと数字の両方で縛る'],
      ['eight', '8切り', '場が流れる'], ['back', 'Jバック', '流れるまで強さが逆'], ['rev', '革命', '4枚以上で強さが逆'], ['spade', 'スペ3返し', '♠3が1枚のジョーカーに勝つ'], ['seven', '7渡し', '出した枚数を次の人に渡す'], ['ten', '10捨て', '出した枚数を捨てる'], ['bomb', '12ボンバー', 'Qの枚数だけ数字を選び、全員が捨てる'],
      ['skip5', '5スキップ', '出した枚数の人を飛ばす'], ['skip13', '13スキップ', 'Kの枚数の人を飛ばす'], ['turn', 'リバース', '9で回る向きが逆'], ['roku', 'ろくろ首', '6を2枚で場が流れる'], ['kyu', '救急車', '9を2枚で場が流れる'], ['suna', '砂嵐', '3を3枚はどの3枚にも勝ち、場が流れる'], ['stop4', '4止め', '8切りを同じ枚数の4で止める'], ['revive', '死者蘇生', '4を出すと、下の札をもらう'], ['fall', '都落ち', '大富豪が次に1位を逃すと最下位'],
      ['kata', '片縛り', '2枚以上で、同じだったマークだけを縛る'], ['nana', 'ナナサン革命', '7を3枚で革命'], ['coup', 'クーデター', '9を3枚で革命'], ['omen', 'オーメン', '6を3枚で革命。そのあと革命は起きない'], ['dia3', '♦3スタート', '♦3を持つ人から始める'], ['swap', 'カード交換', '次の試合から、大貧民と大富豪が2枚、貧民と富豪が1枚を交換'], ['jk', 'ジョーカーの効果', '革命や7渡しなどの枚数に、ジョーカーも数える']],
    SECTIONS: [['出し方', 0, 4], ['効果', 4, 11], ['追加ルール', 11, 21], ['革命と配り方', 21, 26]],
    BANS: [['ジョーカー', c => c >= 52], ['2', c => c >= 0 && c < 52 && ((c >> 2) + 12) % 13 === 12], ['3', c => c >> 2 === 1], ['8', c => c >> 2 === 6], ['J', c => c >> 2 === 9], ['スペードの3', c => c === 4]],
    pack(rule) { return { joker: rule.joker, on: this.RULES.reduce((a, [k], i) => a | (rule[k] ? 1 << i : 0), 0), ban: rule.ban }; }, // 送るときの短い形
    clean(v) { // 届いた設定は、知っている項目だけ使う
      const o = v && typeof v === 'object' ? v : {}, bits = Number.isInteger(o.on), r = { joker: [0, 1, 2].includes(o.joker) ? o.joker : this.ROOM.joker, ban: Number.isInteger(o.ban) ? o.ban & 63 : this.ROOM.ban };
      this.RULES.forEach(([k], i) => { r[k] = bits ? o.on >> i & 1 : k in o ? +!!o[k] : this.ROOM[k] || 0; }); return r;
    },
    isJ: c => c >= 52, str: c => c >= 52 ? 13 : ((c >> 2) + 12) % 13, // 強さ。3が0、2が12、ジョーカーは13
    way: g => !!g.rev !== !!g.back, // 今、強さが逆か（革命とJバックが重なると元に戻る）
    isBan(c, g) { return this.BANS.some(([, f], i) => g.rule.ban >> i & 1 && f(c)); },
    foul(cards, g) { return !!g.rule.ban && cards.some(c => this.isBan(c, g)); }, // この札で上がると反則か
    set(cards) { const v = [...new Set(cards.map(this.str))].filter(x => x < 13); return !cards.length || v.length > 1 ? null : { n: cards.length, v: v.length ? v[0] : 13 }; },
    stair(cards, down) { // 階段。ジョーカーは間を埋めるか、端につなぐ
      const a = cards.filter(c => c < 52), n = cards.length, v = a.map(this.str); if (n < 3 || a.length < 2 || new Set(a.map(c => c & 3)).size > 1 || new Set(v).size < v.length) return null;
      const lo = Math.min(...v), hi = Math.max(...v), extra = n - (hi - lo + 1); if (extra < 0) return null; return { n, v: down ? Math.max(0, lo - extra) : lo - Math.max(0, hi + extra - 12), run: 1 };
    },
    kind(cards, g) { const s = g.field && g.field.run ? null : this.set(cards); return s || (g.rule.run && !(g.field && !g.field.run) ? this.stair(cards, this.way(g)) : null); }, // 出せる形か。だめなら null
    storm(cards, g) { return !!g.rule.suna && cards.length === 3 && cards.every(c => c < 52 && this.str(c) === 0); },
    beats(cards, g) {
      const k = this.kind(cards, g), f = g.field; if (!k) return false; if (!f) return true; if (k.n !== f.n) return false; if (this.storm(cards, g)) return true;
      if (f.v === 13) return !!g.rule.spade && k.n === 1 && cards[0] === 4; // ジョーカーに勝てるのは♠3だけ
      if (g.lock) { const s = cards.filter(c => c < 52).map(c => c & 3); if (!s.every(x => g.lock.includes(x))) return false; }
      if (g.part) { const s = cards.filter(c => c < 52).map(c => c & 3); if (g.part.filter(x => !s.includes(x)).length > cards.length - s.length) return false; } // 片縛り：決まったマークを必ず入れる（ジョーカーで代用できる）
      if (g.num && !k.run && k.v < 13 && k.v !== f.v + (this.way(g) ? -1 : 1)) return false;
      return k.v === 13 || (this.way(g) ? k.v < f.v : k.v > f.v);
    },
    power: (cards, g) => g.rule.jk ? cards.length : cards.filter(c => c < 52).length, // 効果に数える枚数
    flips(cards, k, g) { // 革命が起きるなら、その名前
      const R = g.rule, n = this.power(cards, g), three = k.run || n !== 3 || k.n !== 3 ? '' : R.omen && k.v === 3 ? 'オーメン' : R.nana && k.v === 4 ? 'ナナサン革命' : R.coup && k.v === 6 ? 'クーデター' : '';
      return g.omen ? '' : three || (R.rev && n >= 4 ? g.rev ? '革命返し' : '革命' : '');
    },
    // 今の番の人の手として正しいか。g.wait があるときは、7渡しなどで選ぶもの（bomb は数字、ほかは札）
    legal(g, c) {
      const w = g.wait, hand = g.hands[g.turn]; if (!c) return w ? w.t === 'stop' : !!g.field; if (!Array.isArray(c) || !c.length || new Set(c).size !== c.length) return false;
      if (w && w.t === 'bomb') return c.length === w.n && c.every(v => Number.isInteger(v) && v >= 0 && v < 13);
      if (!c.every(x => hand.includes(x))) return false; return w ? c.length === w.n && (w.t !== 'stop' || c.every(x => this.str(x) === 1)) : this.beats(c, g);
    },
    // 今出せる組をすべて。all でなければ、マーク違いは1つにまとめる（縛りがあるときは分ける）
    moves(hand, g, all) {
      const f = g.field, by = new Map(), js = hand.filter(c => c >= 52), out = []; all = all || g.rule.lock || g.rule.geki || g.rule.kata; for (const c of hand) if (c < 52) { const v = this.str(c); by.has(v) ? by.get(v).push(c) : by.set(v, [c]); }
      if (!(f && f.run)) {
        for (const a of by.values()) for (let b = 1; b < 1 << a.length; b++) { const p = a.filter((c, i) => b >> i & 1); if (!all && p[p.length - 1] !== a[p.length - 1]) continue; for (let j = 0; j <= js.length; j++) if (!f || p.length + j === f.n) out.push([...p, ...js.slice(0, j)]); }
        for (let j = 1; j <= js.length; j++) if (!f || j === f.n) out.push(js.slice(0, j));
      }
      if (g.rule.run && !(f && !f.run)) for (let s = 0; s < 4; s++) { const at = {}; for (const c of hand) if (c < 52 && (c & 3) === s) at[this.str(c)] = c; for (let n = f ? f.n : 3; n <= (f ? f.n : 13); n++) for (let v = 0; v + n <= 13; v++) { const p = []; for (let i = 0; i < n; i++) if (at[v + i] !== undefined) p.push(at[v + i]); if (p.length > 1 && n - p.length <= js.length) out.push([...p, ...js.slice(0, n - p.length)]); } }
      return out.filter(x => this.beats(x, g));
    },
    // dir＝回る向き、low＝下から決まった人（反則・都落ち）、wait＝7渡しなどで選んでいる途中
    blank: (hands, turn, rule, champ = -1) => ({ hands, rule, champ, fallen: -1, field: null, cards: [], lock: null, part: null, omen: false, num: false, back: false, owner: -1, turn, dir: 1, rev: false, passed: [false, false, false, false], out: [], low: [], wait: null, over: false }),
    // last＝前の試合の順位（席の番号を1位から）。カード交換で使う
    start(r, rule = this.BASE, champ = -1, last = null) {
      const n = 52 + rule.joker, d = Array.from({ length: n }, (_, i) => i); for (let i = n - 1; i > 0; i--) { const k = Math.floor(r() * (i + 1)); [d[i], d[k]] = [d[k], d[i]]; }
      const hands = [[], [], [], []], from = Math.floor(r() * 4); d.forEach((c, i) => hands[(i + from) % 4].push(c)); const tidy = () => { for (const h of hands) h.sort((a, b) => this.str(a) - this.str(b) || a - b); }; tidy(); let got = null;
      if (rule.swap && last && last.length === 4) { got = [[], [], [], []]; for (const [up, down, n] of [[last[0], last[3], 2], [last[1], last[2], 1]]) { got[up] = hands[down].splice(-n); got[down] = hands[up].splice(0, n); hands[up].push(...got[up]); hands[down].push(...got[down]); } tidy(); } // 下の人は強い札を、上の人は弱い札を渡す
      const g = this.blank(hands, rule.dia3 ? hands.findIndex(h => h.includes(6)) : Math.floor(r() * 4), rule, champ); if (got) g.got = got; return g;
    },
    // 今の番の人の手を進める（null はパス）。何が起きたかを返す
    // x は友達戦で部屋の主から届くもの：q＝4止めを聞く席、b＝12ボンバーで捨てた札。友達の端末では、ほかの人の札は -1
    apply(g, cards, x = {}) {
      const s = g.turn, R = g.rule, live = i => g.hands[i].length > 0, at = k => (s + g.dir * k + 8) % 4;
      const ev = { seat: s, cards, rev: false, eight: false, back: false, lock: false, spade: false, fall: -1, foul: -1, clear: false, done: false, outs: [], words: [] };
      const take = (i, l) => { // 友達の端末では、相手の札が見えないので、枚数だけ合わせる
        const h = g.hands[i].slice(); for (const c of l) { let k = h.indexOf(c); if (k < 0) k = h.indexOf(-1); h.splice(k, 1); } g.hands[i] = h; };
      const gone = (i, foul) => { // 手札がなくなった人の順位を決める
        if (live(i) || g.out.includes(i) || g.low.includes(i)) return; ev.outs.push(i); if (i === s) ev.done = true; if (foul) { ev.foul = i; g.low.push(i); return; }
        g.out.push(i); if (R.fall && g.out.length === 1 && g.champ >= 0 && g.champ !== i && live(g.champ)) { ev.fall = g.fallen = g.champ; g.hands[g.champ] = []; g.low.push(g.champ); }
      };
      const over = () => { const l = [0, 1, 2, 3].filter(live); if (l.length > 1) return false; g.out.push(...l, ...g.low.slice().reverse()); g.wait = null; g.over = true; return true; };
      const go = (clear, skip) => { // 次の番の人へ。誰も出せなければ場を流す
        let to = -1; if (!clear) for (let k = 1; k <= 4; k++) { const i = at(k); if (i === g.owner) break; if (live(i) && !g.passed[i]) { if (skip-- > 0) continue; to = i; break; } }
        if (to < 0) { ev.clear = true; g.field = g.lock = g.part = null; g.num = g.back = false; g.cards = []; g.passed = [false, false, false, false]; to = g.owner; while (!live(to)) to = (to + g.dir + 4) % 4; }
        g.turn = to; return ev;
      };
      if (g.wait) {
        const w = g.wait; ev.wait = w.t;
        if (w.t === 'stop') {
          if (!cards) { w.seats = w.seats.slice(1); if (w.seats.length) { g.turn = w.seats[0]; return ev; } g.wait = null; return go(true, 0); }
          take(s, cards); g.cards = cards; g.owner = s; g.wait = null; ev.words.push('4止め'); gone(s); return over() ? ev : go(false, 0);
        }
        if (w.t === 'bomb') { ev.lost = x.b || g.hands.map(h => h.filter(c => c >= 0 && c < 52 && cards.includes(this.str(c)))); ev.lost.forEach((l, i) => take(i, l)); for (let k = 0; k < 4; k++) gone(at(k)); }
        else { take(s, cards); if (w.t === 'give') { g.hands[w.to] = g.hands[w.to].concat(cards); ev.to = w.to; } gone(s); }
        g.wait = null; return over() ? ev : go(w.clear, w.skip);
      }
      if (!cards) { g.passed[s] = true; return go(false, 0); }
      const k = this.kind(cards, g), f = g.field, old = g.cards, down = this.way(g), suits = a => a.some(c => c >= 52) ? '' : a.map(c => c & 3).sort().join(), storm = this.storm(cards, g), v = k.run ? -1 : k.v;
      ev.spade = !!f && f.v === 13;
      if (f && !ev.spade && !storm) { // 縛り
        const a = !!suits(cards) && suits(cards) === suits(old), b = v >= 0 && v < 13 && v === f.v + (down ? -1 : 1), both = R.geki && a && b, was = [g.lock, g.num];
        if ((R.lock && a || both) && !g.lock) g.lock = cards.map(c => c & 3); if ((R.num && b || both) && !g.num) g.num = true;
        if (g.lock !== was[0] || g.num !== was[1]) { ev.lock = true; ev.words.push(both ? '激シバ' : g.lock !== was[0] ? 'マーク縛り' : '数字縛り'); }
        if (R.kata && !g.lock && !g.part && !k.run && k.n > 1 && suits(cards) && suits(old)) { const p = cards.map(c => c & 3).filter(x => old.some(c => (c & 3) === x)); if (p.length) { g.part = p; ev.lock = true; ev.words.push('片縛り'); } }
      }
      const bad = this.foul(cards, g); g.field = k; g.cards = cards; g.owner = s; take(s, cards); let skip = 0, clear = ev.spade; const pw = this.power(cards, g);
      if (ev.spade) ev.words.push('スペ3返し'); const flip = this.flips(cards, k, g); if (flip) { g.rev = !g.rev; ev.rev = true; ev.words.unshift(flip); if (flip === 'オーメン') g.omen = true; }
      if (R.back && v === 8) { g.back = !g.back; ev.back = true; ev.words.push('Jバック'); } if (R.eight && v === 5) { ev.eight = clear = true; ev.words.push('8切り'); }
      if (storm && v === 0) { clear = true; ev.words.push('砂嵐'); } if (R.roku && v === 3 && k.n === 2 && pw === 2) { clear = true; ev.words.push('ろくろ首'); } if (R.kyu && v === 6 && k.n === 2 && pw === 2) { clear = true; ev.words.push('救急車'); }
      if (R.turn && v === 6) { g.dir = -g.dir; ev.words.push('リバース'); } if (R.skip5 && v === 2) { skip = pw; ev.words.push('5スキップ'); } if (R.skip13 && v === 10) { skip = pw; ev.words.push('13スキップ'); }
      if (!live(s)) { gone(s, bad); if (bad) ev.words.unshift('反則上がり'); return over() ? ev : go(clear, skip); } // 上がったときは、7渡しなどは働かない
      if (R.revive && v === 1 && old.length) { g.hands[s] = g.hands[s].concat(old); ev.words.push('死者蘇生'); }
      const t = R.seven && v === 4 ? 'give' : R.ten && v === 7 ? 'drop' : R.bomb && v === 9 ? 'bomb' : '';
      if (t) { let to = s; do to = (to + g.dir + 4) % 4; while (!live(to)); g.wait = { t, n: t === 'bomb' ? pw : Math.min(pw, g.hands[s].length), to, clear, skip }; ev.words.push({ give: '7渡し', drop: '10捨て', bomb: '12ボンバー' }[t]); return ev; }
      if (ev.eight && R.stop4) { const q = x.q || [1, 2, 3].map(at).filter(i => g.hands[i].filter(c => c >= 0 && this.str(c) === 1).length >= k.n); if (q.length) { ev.q = q; g.wait = { t: 'stop', n: k.n, seats: q }; g.turn = q[0]; return ev; } }
      return go(clear, skip);
    },
    pause: (ev, cards) => (ev.wait ? (cards ? 900 : 150) : cards ? 500 : 250) + (ev.fall >= 0 ? 900 : 0) + (ev.rev ? 900 : ev.words.length ? 800 : 0), // 画面で見せる時間（ミリ秒）
    // 手札の良さ。残りの組が少なく、強い組が多いほど高い
    worth(hand, rev, eight = 1) { const by = {}; for (const c of hand) { const v = this.str(c); by[v] = (by[v] || 0) + 1; } let s = 0; for (const v in by) { const x = +v === 13 ? 1 : (rev ? 12 - v : +v) / 12; s -= 1 - .9 * Math.max(x ** 3, eight && +v === 5 ? .75 : 0); } return s; },
    spare(g, n) { // 手放すと一番よい札を n 枚。上がれない札は先に手放す
      let h = g.hands[g.turn].slice(); const o = []; while (o.length < n) { let best = h[0], top = -99; for (const c of h) { const x = this.worth(h.filter(z => z !== c), g.rev, g.rule.eight) + (this.isBan(c, g) && h.length < 6 ? .5 : 0); if (x > top) { top = x; best = c; } } o.push(best); h = h.filter(z => z !== best); } return o;
    },
    numbers(g, n) { // 12ボンバーで選ぶ数字。自分のいらない札と、相手が持っていそうな強い札をねらう
      const h = g.hands[g.turn], now = this.worth(h, g.rev, g.rule.eight), x = v => (g.rev ? 12 - v : v) / 12;
      return Array.from({ length: 13 }, (_, v) => { const mine = h.filter(c => this.str(c) === v).length; return [v, (this.worth(h.filter(c => this.str(c) !== v), g.rev, g.rule.eight) - now) * 1.5 + (4 - mine) * (x(v) - .5) * .3]; }).sort((a, b) => b[1] - a[1]).slice(0, n).map(a => a[0]);
    },
    late(g) { // 時間切れ：パス。最初に出す番なら一番弱い1枚
      const w = g.wait; if (w) return w.t === 'stop' ? null : w.t === 'bomb' ? this.numbers(g, w.n) : this.spare(g, w.n);
      return g.field ? null : this.moves(g.hands[g.turn], g).filter(x => x.length === 1).sort((a, b) => (this.str(a[0]) - this.str(b[0])) * (this.way(g) ? -1 : 1))[0];
    },
    choose(r, g, sk = 1) {
      const s = g.turn, hand = g.hands[s], w = g.wait;
      if (w) { if (w.t === 'stop') { const l = hand.filter(c => this.str(c) === 1).slice(0, w.n); return hand.length === w.n || r() < .3 + .4 * sk ? l : null; } return w.t === 'bomb' ? this.numbers(g, w.n) : this.spare(g, w.n); }
      const every = this.moves(hand, g), list = every.filter(c => c.length < hand.length || !this.foul(c, g)); if (!list.length) return g.field || !every.length ? null : every[0]; // 反則上がりは、ほかに出せる札がないときだけ
      if (r() > .5 + .5 * sk) return g.field && r() < .3 ? null : list[Math.floor(r() * list.length)]; // 弱い相手は、ときどき適当に出す
      const R = g.rule, down = this.way(g), now = this.worth(hand, g.rev, R.eight), foes = g.hands.filter((h, i) => i !== s && h.length).map(h => h.length), near = Math.min(...foes); let best = null, top = -9;
      for (const c of list) {
        const rest = hand.filter(x => !c.includes(x)); if (!rest.length) return c;
        const k = this.kind(c, g), rev = this.flips(c, k, g) ? !g.rev : g.rev, x = k.v === 13 ? 1 : (down ? 12 - k.v : k.v) / 12, groups = new Set(rest.map(this.str)).size;
        let v = this.worth(rest, rev, R.eight) - now + .04 * c.length; if (groups === 1 && (x > .9 || (R.eight && !k.run && k.v === 5))) v += 2; // 次で上がれるなら、強い札で場を取る
        if (R.ban && rest.every(z => this.isBan(z, g))) v -= 3; // 上がれない札だけを残さない
        if (!k.run && (R.seven && k.v === 4 || R.ten && k.v === 7)) v += .5 * c.length;
        if (!g.field && near <= 2 && c.length <= near && x < .7) v -= .5; if (v > top) { top = v; best = c; }
      }
      return g.field && top < (near <= 3 || hand.length <= 5 ? .02 : .22) ? null : best;
    }
  };
  // ---- 五目ならべとグラビティ ----
  // 盤は1列の配列。0＝空き、1と2＝それぞれの石。i に置いた石を含む need 個以上の並びを返す（なければ null）
  function run(b, W, H, i, need) {
    const x0 = i % W, y0 = Math.floor(i / W);
    for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
      const l = [i]; for (const d of [1, -1]) for (let x = x0 + dx * d, y = y0 + dy * d; x >= 0 && x < W && y >= 0 && y < H && b[y * W + x] === b[i]; x += dx * d, y += dy * d) l.push(y * W + x);
      if (l.length >= need) return l;
    }
    return null;
  }
  const gomoku = { // 13×13。先に5つ以上並べたら勝ち。禁じ手はなし
    W: 13, H: 13, NEED: 5, memo: new Int8Array(3 << 18).fill(-1),
    fresh() { return Array(this.W * this.H).fill(0); },
    cell(b, i) { return Number.isInteger(i) && i >= 0 && i < b.length && !b[i] ? i : -1; }, // 置けないなら -1
    won(b, i) { return run(b, this.W, this.H, i, this.NEED); },
    // 真ん中に置いたあとの、1方向9マスの形。6＝五、5＝次に五にできる場所が2つ、4＝1つ、3＝次に5になれる、2＝次に4になれる、1＝次に3になれる、0＝何もない
    grade(l, deep = 2) {
      let key = deep; for (const v of l) key = key * 4 + v; const old = this.memo[key]; if (old >= 0) return old; let n = 1, v = 0; // 同じ形は一度だけ調べる
      for (const d of [1, -1]) for (let k = 4 + d; l[k] === 1; k += d) n++;
      if (n >= 5) v = 6;
      else {
        const tryAll = f => { for (let k = 0; k < 9; k++) if (l[k] === 0) { l[k] = 1; f(); l[k] = 0; } };
        let fives = 0; tryAll(() => { let c = 1; for (const d of [1, -1]) for (let k = 4 + d; l[k] === 1; k += d) c++; if (c >= 5) fives++; });
        if (fives) v = fives > 1 ? 5 : 4; else if (deep) { let top = 0; tryAll(() => { top = Math.max(top, this.grade(l, deep - 1)); }); v = top === 5 ? 3 : top === 4 ? 2 : top === 3 ? 1 : 0; }
      }
      return this.memo[key] = v;
    },
    shape(b, i, p) { // i に p が置いたときの、4方向の形
      const W = this.W, x0 = i % W, y0 = Math.floor(i / W), out = [0, 0, 0, 0];
      for (let d = 0; d < 4; d++) {
        const dx = d === 1 ? 0 : 1, dy = d === 0 ? 0 : d === 3 ? -1 : 1; let key = 2;
        for (let k = -4; k <= 4; k++) { const x = x0 + dx * k, y = y0 + dy * k, c = x < 0 || x >= W || y < 0 || y >= this.H ? 9 : b[y * W + x]; key = key * 4 + (!k || c === p ? 1 : c ? 2 : 0); }
        out[d] = this.memo[key] >= 0 ? this.memo[key] : this.grade(Array.from({ length: 9 }, (_, k) => key >> (8 - k) * 2 & 3));
      }
      return out;
    },
    worth(g) { // 形の点数。1手で2つの脅しになる形は、四が1つの形より高い
      const n = k => g.filter(v => v === k).length; if (n(6)) return 1e6; if (n(5) || n(4) > 1) return 1e5; if (n(4) && n(3)) return 5e4; if (n(3) > 1) return 1e4;
      return g.reduce((a, v) => a + [0, 12, 40, 400, 500][v], 0);
    },
    near(b) { // 石から2マス以内の空き
      const W = this.W, out = []; for (let i = 0; i < b.length; i++) { if (b[i]) continue; const x = i % W, y = Math.floor(i / W); let hit = false; for (let v = Math.max(0, y - 2); v <= Math.min(this.H - 1, y + 2) && !hit; v++) for (let u = Math.max(0, x - 2); u <= Math.min(W - 1, x + 2); u++) if (b[v * W + u]) { hit = true; break; } if (hit) out.push(i); }
      return out;
    },
    // 四を打ち続けて勝てるか。勝てるなら最初の手、なければ -1
    chase(b, p, left = { n: 250 }, deep = 6) {
      const near = this.near(b), l = near.map(i => [i, this.shape(b, i, p)]).filter(([, g]) => Math.max(...g) >= 4); if (!l.length) return -1; const now = l.find(([, g]) => g.includes(6)); if (now) return now[0];
      if (near.some(i => this.shape(b, i, 3 - p).includes(6))) return -1; // 相手が先に五になる
      const win = l.find(([, g]) => this.worth(g) >= 1e5); if (win) return win[0]; if (!deep) return -1;
      for (const [i] of l) {
        if (--left.n < 0) return -1; b[i] = p; const y0 = Math.floor(i / this.W), x0 = i % this.W, stop = near.find(j => j !== i && Math.abs(j % this.W - x0) < 5 && Math.abs(Math.floor(j / this.W) - y0) < 5 && this.shape(b, j, p).includes(6)); let ok = false;
        if (stop !== undefined) { b[stop] = 3 - p; ok = this.chase(b, p, left, deep - 1) >= 0; b[stop] = 0; } b[i] = 0; if (ok) return i;
      }
      return -1;
    },
    act(r, b, p, sk = 1) { // 弱いほど、四や三を見落とし、2つの脅しを狙わず、形の良し悪しもぶれる。先読みは強さ0.35（レート1240）から
      const all = this.near(b); if (!all.length) return b.findIndex((v, i) => !v && i === (b.length - 1) / 2);
      const low = 1 - sk, stops = r() < 1 - .1 * low - .2 * low * low, sees = r() < 1 - .7 * low, plans = r() < 1 - low * low, blur = .85 * low, list = all.map(i => {
        const me = this.worth(this.shape(b, i, p)), foe = this.worth(this.shape(b, i, 3 - p)); if (me >= 1e6) return [i, 1e9]; if (foe >= 1e6 && stops) return [i, 1e8]; if (foe >= 1e6) return [i, 0]; // 五と、五を止める手
        return [i, ((plans ? me : Math.min(me, 500)) * 1.15 + (sees ? foe : Math.min(foe, 60))) * (1 - blur * r()) + r()];
      }).sort((x, y) => y[1] - x[1]);
      if (list[0][1] >= 1e8 || r() > (sk - .35) / .65) return list[0][0];
      const go = this.chase(b, p); if (go >= 0) return go;
      for (const [i] of list.slice(0, 8)) { b[i] = p; const bad = this.chase(b, 3 - p, { n: 60 }, 4) >= 0; b[i] = 0; if (!bad) return i; } // 打ったあとに、四の連続で負けない手を選ぶ
      return list[0][0];
    }
  };
  const gravity = { // 横7×縦6。列を選ぶと一番下まで落ちる。先に4つ並べたら勝ち。0〜6が一番上の段
    W: 7, H: 6, NEED: 4, ORDER: [3, 2, 4, 1, 5, 0, 6],
    fresh() { return Array(this.W * this.H).fill(0); },
    cell(b, x) { if (!Number.isInteger(x) || x < 0 || x >= this.W) return -1; for (let y = this.H - 1; y >= 0; y--) if (!b[y * this.W + x]) return y * this.W + x; return -1; }, // 落ちる場所。いっぱいなら -1
    won(b, i) { return run(b, this.W, this.H, i, this.NEED); },
    lines() { // 4つ並びの場所69通り
      if (this.all) return this.all; const out = []; for (let y = 0; y < this.H; y++) for (let x = 0; x < this.W; x++) for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [1, -1]]) { const u = x + dx * 3, v = y + dy * 3; if (u < this.W && v >= 0 && v < this.H) out.push([0, 1, 2, 3].map(k => (y + dy * k) * this.W + x + dx * k)); } return this.all = out;
    },
    through(i) { this.by = this.by || Array.from({ length: 42 }, (_, k) => this.lines().filter(l => l.includes(k))); return this.by[i]; }, // i を通る4つ並び
    four(b, i) { const p = b[i]; for (const l of this.through(i)) if (b[l[0]] === p && b[l[1]] === p && b[l[2]] === p && b[l[3]] === p) return true; return false; },
    PT: [0, 1, 6, 30, 0], value(b, p) { let s = 0; for (const l of this.lines()) { let me = 0, foe = 0; for (const i of l) if (b[i] === p) me++; else if (b[i]) foe++; if (!foe) s += this.PT[me]; else if (!me) s -= this.PT[foe]; } return s; },
    // i に p が置くと、盤の点数（p から見た）がどれだけ増えるか。先読みでは、全部を数え直さずこの差だけを足す
    gain(b, i, p) { let s = 0; const T = this.PT; for (const l of this.through(i)) { let me = 0, foe = 0; for (let k = 0; k < 4; k++) { const v = b[l[k]]; if (v === p) me++; else if (v) foe++; } if (!foe) s += T[me + 1] - T[me]; else if (!me) s += T[foe]; } return s; },
    search(b, p, deep, lo, hi, now = 0) { // 先読み。now は p から見た今の盤の点数。勝ちは早いほど高い点
      let any = false; for (const x of this.ORDER) { const i = this.cell(b, x); if (i < 0) continue; any = true; const next = now + this.gain(b, i, p); b[i] = p; const v = this.four(b, i) ? 1e4 + deep : deep ? -this.search(b, 3 - p, deep - 1, -hi, -lo, -next) : next; b[i] = 0; if (v > lo) lo = v; if (lo >= hi) return lo; }
      return any ? lo : 0;
    },
    act(r, b, p, sk = 1) { // 強いほど先まで読む。弱いと、相手の三を見落とし、ときどき読まずに落とす
      const open = this.ORDER.filter(x => this.cell(b, x) >= 0), low = (1 - sk) ** 1.5, wins = q => open.find(x => { const i = this.cell(b, x); b[i] = q; const w = this.won(b, i); b[i] = 0; return w; });
      const me = wins(p), foe = wins(3 - p); if (me !== undefined) return me; if (foe !== undefined) { if (open.length < 2 || r() < 1 - .28 * low) return foe; open.splice(open.indexOf(foe), 1); } // 見落としたら、そこには落とさない
      if (r() < .45 * low) return open[Math.floor(r() * open.length)];
      const deep = Math.round(6 * sk ** 1.6), noise = 30 * low; let best = open[0], top = -1e9;
      const now = this.value(b, p); for (const x of open) { const i = this.cell(b, x), next = now + this.gain(b, i, p); b[i] = p; const v = -this.search(b, 3 - p, deep, -1e9, noise + 1 - top, -next) + r() * (noise + .5); b[i] = 0; if (v > top) { top = v; best = x; } }
      return best;
    }
  };
  for (const g of [gomoku, gravity]) g.ready = function (b, p) { for (let k = 0; k < (this === gravity ? this.W : b.length); k++) { const i = this.cell(b, k); if (i < 0) continue; b[i] = p; const w = this.won(b, i); b[i] = 0; if (w) return true; } return false; }; // 次の1手で勝てるか

  const people = {
    N: 50000, GAMES: ['poker', 'blackjack', 'hilo', 'bomb', 'market', 'daifugo', 'gomoku', 'gravity'], cache: {},
    T0: Date.UTC(2026, 11, 27), slot() { return Math.max(0, Math.floor((Date.now() - this.T0) / 36e5)); }, // ボットの勝負は1時間ごとに進む。数え始めは日本の 2026-12-27 9:00
    names() { // 8文字まで（人の名前と同じ）。ことばの組み合わせで5万個を重ならないように作り、数字が付くのは1〜2割だけ
      if (this.list) return this.list; const r = rng(20261226), w = s => s.split(' '), pick = a => a[Math.floor(r() * a.length)], seen = new Set(), out = [];
      const kana = w('ゆうた さとけん たくみ なな りく あおい そうた ひなた れん ゆい かず まさ とも しん けんた みさき はる はるか ゆき そら りん たく なお れお けい じゅん ひな めい あき しゅん りこ もえ こう だい しょう つばさ かい みなと あさひ いつき ゆうと はやと りょう たける ひろ よし のぶ てつ あや まい えり さき ちひろ かな みく ゆうな さくら ほのか みお つむぎ いろは すず ゆず こはる ひまり まお あんな のあ るな しおり まゆ なつき ちなつ こゆき わか みゆ かんな ゆずき かえで あかね すばる けいた しゅう がく じん たいが りゅう こうき なつ ふみ みつ やす とし あゆ あゆみ いくみ えみ えみり かおる かな子 きょう くみ けいこ ここな ことね さやか さゆ しずく すみれ せいや せな たまき ちえ ちか てる とうま ともや なお子 なぎ なるみ のりこ はじめ はづき ひかり ひさ ふうか ふうた ほたる まこと まな まりな まりん みう みさ みずき みほ もとき ゆうき ゆうじ ゆか ゆめ よしき らん りつ りな りほ るい るか れいな れな わたる ようた ようこ やまと むつみ まさき まさや たかし たくや だいち だいき そうま しんじ しょうた しおん こうた けんじ かずき かいと おさむ えいじ あつし');
      const thing = w('ねこ いぬ クマ たぬき きつね パンダ ペンギン うさぎ カピバラ サメ タコ カニ カラス ハト ゴリラ ひつじ やぎ りす ラッコ アザラシ イルカ くじら フグ メダカ カメ とかげ もぐら ハリネズミ フクロウ インコ すずめ あひる 侍 忍者 店長 部長 先輩 博士 船長 係長 大家 おにぎり ラーメン カレー 餃子 寿司 焼肉 たい焼き 豆腐 納豆 こたつ 布団 自転車 だいふく きなこ あんこ わさび しらす いくら まぐろ さば ねぎ ごま みそ むぎ くるみ れもん りんご みかん ぶどう めろん バナナ プリン ラムネ ソーダ ココア もなか カヌレ マカロン クッキー ラテ モカ うどん そば からあげ コロッケ とんかつ たまご 牛乳 チーズ パン ポテト せんべい どら焼き 羊羹 抹茶 麦茶 コーヒー 枕 毛布 くつした めがね 消しゴム えんぴつ 電車 バス 灯台 銭湯 縁側 満月 三日月 流れ星 夕焼け 入道雲 雪だるま どんぐり サボテン たんぽぽ ひまわり きのこ');
      const head = w('眠い 無敗の 夜の 朝の 週末 深夜の 本気の 元 暴走 謎の 赤い 青い 黒い 白い 最強 最弱 流浪の 孤高の 腹ペコ 強気な 弱気な 笑う 踊る 走る 二代目 自称 隣の 伝説の 省エネ 丸い 小さい でかい 迷子の 寝坊 休日の 雨の日 冬の 夏の 静かな 陽気な 旅する 歌う 泳ぐ 飛べない 見習い 気まぐれ のんびり 焦げた 冷えた ただの'), tail = w('さん くん ちゃん 丸 太郎 姫 王 改 っち たん ぴ りん まる 氏 殿 ぽん のすけ 坊 兄 吉');
      const spot = w('森 里 国 丘 家 夢 空 歌 海 町 庭 友 弟子 親分 神 王 民 星 朝 夜 旅 国王 手 味 しっぽ 気持ち 恩返し 逆襲 休日 秘密 ひとりごと');
      const at = w('休止中 初心者 復帰勢 眠い 無言 練習中 修行中 社会人 学生 主婦 夜勤 通勤中 昼休み 札幌 仙台 東京 横浜 名古屋 京都 大阪 神戸 広島 福岡 沖縄 猫派 犬派 筋トレ 禁酒中 育児中 低浮上 エンジョイ まったり 本気 負け越し');
      const en = w('haru ryo kaito yuki sora rin taku nao leo kei jun ren hina mei aki shun riku momo koko luna noa kuro shiro tama yuma sena toma mio rei kai ken dai go mi yu to saku nagi umi yama kaze hoshi tsuki neko inu kuma tori moka mocha latte milk mint lime plum fuji nori sato mori kawa ito abe ono'), en2 = w('chan kun san pon maru cat dog fox bear bird moon star sky sea rain snow neko inu kuma tea rice soda pan man boy ta to ya ki mi na ne no ri ka ko x zz jp games play');
      const two = n => String(n).padStart(2, '0'), digits = () => { const k = r(), n = m => 1 + Math.floor(r() * m); return k < .3 ? n(9) : k < .62 ? two(n(99)) : k < .72 ? n(899) + 100 : k < .92 ? two(n(12)) + two(n(28)) : 1985 + n(30); }; // 1けた・2けた・3けた・誕生日・年
      let numbered = r() < .15; // この人に数字を付けるか。重なって引き直しても変えない
      while (out.length < this.N) {
        const k = r(), s = numbered ? pick(r() < .6 ? en : r() < .7 ? kana : thing) + digits() : k < .06 ? pick(kana) : k < .1 ? pick(thing) : k < .13 ? pick(en) : k < .3 ? pick(kana) + pick(tail) : k < .38 ? pick(thing) + pick(tail) : k < .54 ? pick(kana) + pick(thing) : k < .68 ? pick(head) + pick(thing) : k < .78 ? pick(kana) + '@' + pick(at) : k < .86 ? pick(thing) + 'の' + pick(spot) : pick(en) + pick(['', '', '_', '.']) + pick(r() < .7 ? en2 : en);
        if (s.length > 8 || seen.has(s)) continue; seen.add(s); out.push(s); numbered = r() < .15;
      }
      return this.list = out;
    },
    // そのゲームの全員の、もとのレートと1日の試合数。真ん中は1000。1万位が1500くらい、1位が5000くらいになるように上だけ遠くまで広げる
    base(game) {
      const key = 'base' + game; if (this.cache[key]) return this.cache[key]; const g = this.GAMES.indexOf(game) + 1, r = rng(7919 * g), rate = new Float64Array(this.N), pace = new Float64Array(this.N), zs = new Float64Array(this.N);
      let hi = 0; for (let i = 0; i < this.N; i++) { zs[i] = Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(6.283185 * r()); hi = Math.max(hi, zs[i]); }
      const q = .8416, b = (4000 / hi - 500 / q) / (hi * hi - q * q), a = 500 / q - b * q * q; // 上から2割（q）で+500、いちばん上（hi）で+4000を通る曲線
      for (let i = 0; i < this.N; i++) { const z = zs[i], u = this.dice(i, g, -1); rate[i] = 1000 + (z > 0 ? z * (a + b * z * z) : 450 * (z - .15 * z * z)); pace[i] = Math.max(.1 + 9 * u * u * u, z > 2 ? 3 + 7 * u : 0); } // 3人に1人は、ほとんど遊ばない。上位はよく遊ぶ
      return this.cache[key] = { rate, pace };
    },
    dice(i, g, k) { let h = Math.imul(i + 1, 0x9E3779B1) ^ Math.imul(g, 0x85EBCA6B) ^ Math.imul(k + 2, 0xC2B2AE35); h = Math.imul(h ^ h >>> 15, 0x2C1B3C6D); h = Math.imul(h ^ h >>> 12, 0x297A2D39); return ((h ^ h >>> 15) >>> 0) / 4294967296; }, // 番号から決まる 0〜1 の数。どの端末でも同じ
    played(i, game, slot) { return Math.floor(this.base(game).pace[i] * slot / 24 + this.dice(i, this.GAMES.indexOf(game) + 1, -2)); }, // 数え始めてからの試合数
    // 調子の波（-1〜1くらい）。n 試合目の値。長さの違う3つの波を重ねるので、同じ形には戻らない
    WAVES: [[9, .2], [45, .5], [240, .45]],
    form(i, g, n) { let s = 0; for (let w = 0; w < 3; w++) { const [len, size] = this.WAVES[w], x = n / len, k = Math.floor(x), t = x - k, a = this.dice(i, g * 31 + w, k), b = this.dice(i, g * 31 + w, k + 1); s += size * (2 * (a + (b - a) * t * t * (3 - 2 * t)) - 1); } return s; },
    // 人との対戦で増減した分。{ ゲーム: { 番号: [レート, 勝ち, 負け] } }。bots.js が入れる
    moves: {}, moved(game, id) { return this.moves[game] && this.moves[game][id] || [0, 0, 0]; },
    // いまのレートと並び順。試合をした分だけ調子の波が進み、レートが動く。幅は、レートが高い人ほど大きい
    table(game, slot = this.slot()) {
      const old = this.cache[game]; if (old && old.slot === slot) return old; if (game === 'total') return this.cache[game] = this.sum(slot);
      const { rate: from } = this.base(game), g = this.GAMES.indexOf(game) + 1, rate = new Int32Array(this.N), mv = this.moves[game] || {};
      for (let i = 0; i < this.N; i++) rate[i] = Math.round(from[i] + (40 + .2 * Math.max(0, from[i] - 1000)) * this.form(i, g, this.played(i, game, slot)));
      for (const i in mv) rate[i] += mv[i][0]; return this.cache[game] = { slot, rate, order: this.sort(rate) };
    },
    sort(rate) { return new Uint32Array(this.N).map((_, i) => i).sort((a, b) => rate[b] - rate[a] || a - b); },
    sum(slot) { // 総合。全ゲームのレートの合計で並べる
      const all = this.GAMES.map(g => this.table(g, slot).rate), rate = new Int32Array(this.N); for (const v of all) for (let i = 0; i < this.N; i++) rate[i] += v[i]; return { slot, rate, order: this.sort(rate) };
    },
    // 人との対戦の結果を入れる。5万体を並べ直さず、その1体だけを正しい場所へ移す
    move(game, id, [d, win, lose]) {
      const x = this.moved(game, id); (this.moves[game] = this.moves[game] || {})[id] = [x[0] + d, x[1] + win, x[2] + lose]; if (!d) return;
      for (const t of [this.cache[game], this.cache.total]) if (t) {
        const { rate, order } = t, seat = v => { let a = 0, b = this.N; while (a < b) { const c = (a + b) >> 1, o = order[c], y = o === id ? rate[id] : rate[o]; if (y > v || y === v && o < id) a = c + 1; else b = c; } return a; };
        const was = seat(rate[id]), to = seat(rate[id] + d); if (to > was) order.copyWithin(was, was + 1, to); else order.copyWithin(to + 1, to, was); order[to > was ? to - 1 : to] = id; rate[id] += d;
      }
    },
    above(game, rate) { const { rate: v, order: o } = this.table(game); let a = 0, b = this.N; while (a < b) { const c = (a + b) >> 1; if (v[o[c]] > rate) a = c + 1; else b = c; } return a; }, // 自分より上の人数
    rank(game, rate) { return this.above(game, rate) + 1; },
    get(game, id) { // 名前・レート・戦績・性格。勝率はレートが高いほど少し高い
      if (game === 'total') return this.GAMES.map(g => this.get(g, id)).reduce((a, x) => ({ ...a, rate: a.rate + x.rate, win: a.win + x.win, lose: a.lose + x.lose }));
      const from = this.base(game).rate[id], q = rng(id * 5 + this.GAMES.indexOf(game) + 11), n = Math.round(12 + 900 * q() ** 3 + Math.abs(from - 1000) / 8), p = clamp(.5 + (from - 1000) / 14000 + (q() - .5) * .06, .2, .8);
      const t = this.table(game), all = n + this.played(id, game, t.slot), win = Math.round(all * p), x = this.moved(game, id); return { id, name: this.names()[id], rate: t.rate[id], win: win + x[1], lose: all - win + x[2], style: id % 4 }; // 試合が進むほど、勝ちと負けが増える。減ることはない
    },
    // レートの近い相手（±50）。少なければ、いちばん近い10人から選ぶ
    find(r, game, rate, not = -1) {
      const o = this.table(game).order; let a = this.above(game, rate + 50), b = this.above(game, rate - 51); if (b - a < 10) { a = clamp(this.above(game, rate) - 5, 0, this.N - 10); b = a + 10; }
      let id; do id = o[a + Math.floor(r() * (b - a))]; while (id === not); return this.get(game, id);
    }
  };

  root.RateEngine = { skill, rng, clamp, poker, bomb, market, blackjack, hilo, daifugo, gomoku, gravity, people };
  if (typeof module !== 'undefined') module.exports = root.RateEngine;
})(typeof globalThis !== 'undefined' ? globalThis : this);
