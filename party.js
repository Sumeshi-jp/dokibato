// 大人数で遊ぶ2つのゲームの進め方と、お題。画面は game.js、通信は friend.js
// 部屋を作った人の端末が next で次の出来事を1つずつ決めて送り、全員が apply で同じ順に受け取る。数字・お題の答え・人狼が誰かは、終わるまで本人と部屋の主にしか届かない
const Party = (function () {
  'use strict';
  // 数字ならべのお題：［お題, 1の側, 100の側］
  const TOPICS = [
    ['朝ごはんに出てきたらうれしいもの', 'がっかり', '最高'], ['無人島に持っていきたいもの', 'いらない', '絶対いる'], ['もらって困るおみやげ', '困らない', 'すごく困る'], ['強そうな動物', '弱そう', '強そう'], ['大きな音がするもの', '静か', 'うるさい'],
    ['冷蔵庫にあると安心するもの', 'なくていい', 'ないと不安'], ['小学生に人気がありそうなもの', '人気なし', '大人気'], ['告白されたい場所', '絶対いや', '理想'], ['夏に食べたいもの', '食べたくない', '食べたい'], ['冬に行きたい場所', '行きたくない', '行きたい'],
    ['1万円で買えたら得だと思うもの', '損', 'お得'], ['怒られたらこわい人', 'こわくない', 'こわい'], ['徹夜のおともにしたいもの', '役に立たない', '頼れる'], ['生まれ変わったらなりたいもの', 'なりたくない', 'なりたい'], ['かばんに入っていたら驚くもの', 'ふつう', '大事件'],
    ['ゾンビから逃げるときに使えるもの', '使えない', '最強'], ['かっこいい職業', 'ふつう', 'かっこいい'], ['モテそうな特技', 'モテない', 'モテる'], ['カレーに入れたい具', 'なし', '絶対入れる'], ['遠足のおやつ', 'うれしくない', '主役'],
    ['ひとりで行くのに勇気がいる場所', '平気', '無理'], ['言われてうれしい言葉', 'うれしくない', '泣くほど'], ['雨の日にしたいこと', 'したくない', 'したい'], ['お金持ちが持っていそうなもの', '誰でも持つ', '大富豪だけ'], ['すべすべしているもの', 'ざらざら', 'すべすべ'],
    ['初デートの行き先', 'なし', '完ぺき'], ['寝起きにされたらいやなこと', '平気', '最悪'], ['部屋にほしいもの', 'いらない', 'ほしい'], ['人生で一度はやりたいこと', 'やらなくていい', '絶対やる'], ['重いもの', '軽い', '重い'],
    ['きれいな景色', 'ふつう', '絶景'], ['おにぎりの具', 'ハズレ', '大当たり'], ['なくしたら立ち直れないもの', '気にしない', '立ち直れない'], ['速いもの', '遅い', '速い'], ['給食で人気のメニュー', '残される', '取り合い'],
    ['宇宙人に見せたい地球のもの', '見せない', '自慢'], ['におうもの', '無臭', '強烈'], ['100年後も残っていそうなもの', '消える', '残る'], ['コンビニでつい買うもの', '買わない', '毎回買う'], ['笑ってはいけない場面', '笑ってよし', '絶対だめ'],
    ['旅行で忘れたら終わるもの', '平気', '終わり'], ['やわらかいもの', 'かたい', 'やわらかい'], ['こわい夢', 'こわくない', '飛び起きる'], ['友達の家で出てきたら驚く飲みもの', 'ふつう', '驚く'], ['休みの日の過ごし方', 'もったいない', '最高の休日'],
    ['高いところ', '低い', '高い'], ['運がいいと思う出来事', '小さな幸運', '奇跡'], ['ペットにしたい生きもの', 'したくない', 'したい'], ['スーツに合わない持ちもの', '合う', '合わない'], ['ピザにのせたいもの', 'なし', '最高'],
    ['ヒーローの必殺技に向いている言葉', '弱い', '最強'], ['お祭りの屋台', '素通り', '必ず並ぶ'], ['親に見られたくないもの', '見せられる', '絶対無理'], ['世界からなくなったら困るもの', '困らない', '困る'], ['熱いもの', '冷たい', '熱い'],
    ['遅刻の言い訳', '許されない', '許される'], ['鍋に入れたいもの', 'なし', '主役'], ['無口な人が急に言ったら驚く一言', 'ふつう', '衝撃'], ['まぶしいもの', '暗い', 'まぶしい'], ['打ち上げで盛り上がること', 'しらける', '大盛り上がり']
  ];
  // ことば人狼のお題。似ているけれど、話すうちにずれが出る2つ
  const PAIRS = [
    ['カレー', 'シチュー'], ['うどん', 'そば'], ['海', 'プール'], ['犬', '猫'], ['コーヒー', '紅茶'], ['電車', 'バス'], ['クリスマス', 'お正月'], ['映画館', '水族館'], ['おにぎり', 'サンドイッチ'], ['温泉', 'サウナ'],
    ['ラーメン', '焼きそば'], ['花火', 'イルミネーション'], ['遊園地', '動物園'], ['めがね', 'サングラス'], ['ケーキ', 'アイス'], ['野球', 'サッカー'], ['スキー', 'スケート'], ['図書館', '本屋'], ['傘', 'レインコート'], ['ピアノ', 'ギター'],
    ['たこ焼き', 'お好み焼き'], ['誕生日', '結婚式'], ['修学旅行', '家族旅行'], ['先生', '医者'], ['チョコレート', 'クッキー'], ['ハンバーグ', 'ステーキ'], ['キャンプ', 'バーベキュー'], ['エレベーター', 'エスカレーター'], ['ひまわり', 'さくら'], ['飛行機', '新幹線'],
    ['マフラー', '手袋'], ['ソファ', 'ベッド'], ['みかん', 'りんご'], ['パンダ', 'コアラ'], ['お化け屋敷', 'ジェットコースター'], ['日記', '手紙'], ['カラオケ', 'ライブ'], ['おでん', '鍋'], ['冷蔵庫', '自動販売機'], ['月', '太陽'],
    ['歯みがき', 'お風呂'], ['腕時計', '指輪'], ['すし', '刺身'], ['コンビニ', 'スーパー'], ['初恋', '片思い'], ['運動会', '文化祭'], ['宝くじ', 'じゃんけん'], ['ホテル', '旅館'], ['餃子', 'しゅうまい'], ['テスト', '面接'],
    ['自転車', 'バイク'], ['枕', '毛布'], ['ポップコーン', 'ポテトチップス'], ['雪だるま', '砂の城'], ['掃除', '洗濯'], ['ライオン', 'トラ'], ['美容院', '歯医者'], ['牛乳', '豆乳'], ['卒業式', '入学式'], ['忍者', '侍']
  ];
  const LONG = 12, VOTE = 45, GUESS = 60, LATE = 1500, TALK = [2, 3, 5]; // 言葉の長さ、投票と答えの秒数、遅れて届く分を待つミリ秒、話す時間（分）
  const tidy = v => typeof v === 'string' ? [...v.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, '')].slice(0, LONG).join('').trim() : '';
  const plain = v => v.normalize('NFKC').toLowerCase().replace(/[\u30a1-\u30f6]/g, c => String.fromCharCode(c.charCodeAt(0) - 96)).replace(/[\s・･ー\-‐—–〜~、。.,!?]/g, ''); // 答え合わせ：カタカナとひらがな、記号の違いは同じとみなす
  const int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
  const shuffle = (rnd, a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const pick = (rnd, n, skip) => { const l = Array.from({ length: n }, (_, i) => i).filter(i => !skip.includes(i)); return l[Math.floor(rnd() * l.length)]; }; // skip＝最近出たお題

  // ---- 数字ならべ：数字を言わずに言葉で伝え合い、小さい順に並べてから開く。全員の協力 ----
  const secret = {
    min: 2, max: 10, count: TOPICS.length,
    deal(rnd, n, skip = []) { const t = pick(rnd, TOPICS.length, skip), x = shuffle(rnd, Array.from({ length: 100 }, (_, i) => i + 1)).slice(0, n); return { id: t, d: { x }, hands: x.map(v => ({ n: v, t: TOPICS[t] })) }; },
    load: n => ({ n, order: [], words: Array(n).fill(''), q: Array(n).fill(0), x: null, over: false }),
    // io：host＝部屋の主の席、move(i)＝席 i が最後に送ったもの、here(i)＝つながっているか、now＝サーバーの時刻
    next(g, d, io) {
      if (g.over) return null;
      for (let i = 0; i < g.n; i++) {
        const c = io.move(i); if (!c) continue;
        if (typeof c.w === 'string' && tidy(c.w) !== g.words[i]) return { t: 'w', s: i, c: tidy(c.w) };
        if (int(c.q, 1, 1e6) && c.q > g.q[i] && int(c.p, -1, g.n)) { const o = g.order.filter(s => s !== i); if (c.p >= 0) o.splice(c.p, 0, i); return { t: 'o', s: i, q: c.q, o }; } // p＝置く場所（-1 は手元に戻す）。q は何回目の移動か
      }
      const h = io.move(io.host); return h && h.open === 1 && g.order.length > 1 ? { t: 'r', x: d.x, z: 1 } : null;
    },
    apply(g, e) { if (e.t === 'w') g.words[e.s] = e.c; else if (e.t === 'o') { g.order = e.o; g.q[e.s] = e.q; } else if (e.t === 'r') { g.x = e.x; g.over = true; } },
    misses(g) { let top = 0; return g.order.filter(s => { const bad = g.x[s] < top; top = Math.max(top, g.x[s]); return bad; }); } // 前に、もっと大きい数字が出ていた席
  };

  // ---- ことば人狼：1人（7人からは2人）だけお題が違う。話して、投票で見つける ----
  const wolf = {
    min: 3, max: 10, count: PAIRS.length, wolves: n => n >= 7 ? 2 : 1,
    deal(rnd, n, skip = []) { const p = pick(rnd, PAIRS.length, skip), [a, b] = shuffle(rnd, PAIRS[p].slice()), w = shuffle(rnd, Array.from({ length: n }, (_, i) => i)).slice(0, this.wolves(n)).sort((x, y) => x - y); return { id: p, d: { a, b, w }, hands: Array.from({ length: n }, (_, i) => ({ w: w.includes(i) ? b : a })) }; }, // a＝みんなの言葉、b＝人狼の言葉
    load: (n, end) => ({ n, ph: 'talk', end, round: 0, cand: null, voted: [], hung: -1, v: null, say: '', win: 0, w: null, over: false }),
    can: (g, i, to) => int(to, 0, g.n - 1) && to !== i && (!g.cand || g.cand.includes(to)),
    next(g, d, io) {
      if (g.over) return null; const c = io.move(io.host) || {}, done = (win, v = g.v) => ({ t: 'end', win, w: d.w, a: d.a, b: d.b, v, z: 1 });
      const judge = () => { const l = [io.host, ...Array.from({ length: g.n }, (_, i) => i)].filter(i => !d.w.includes(i)); return l.find(i => io.here(i)) ?? l[0]; }; // 人狼が自分たちの答えを判定しないように、市民から選ぶ（部屋の主が市民なら主）
      if (g.ph === 'talk') return io.now >= g.end || c.go === 1 ? { t: 'vote', r: 1, e: io.now + VOTE * 1000 } : null;
      if (g.ph === 'vote') {
        const good = i => { const x = io.move(i); return x && x.r === g.round && this.can(g, i, x.v) ? x.v : -1; }, all = Array.from({ length: g.n }, (_, i) => i);
        for (const i of all) if (!g.voted.includes(i) && good(i) >= 0) return { t: 'd', s: i };
        if (!(g.voted.length && all.every(i => g.voted.includes(i) || !io.here(i))) && io.now < g.end + LATE) return null;
        const v = all.map(good), n = all.map(i => v.filter(x => x === i).length), top = Math.max(...n), l = all.filter(i => n[i] === top); if (!top) return done(1, v);
        if (l.length > 1) return g.round < 2 ? { t: 'vote', r: 2, c: l, e: io.now + VOTE * 1000 } : done(1, v); // 同票なら1回だけ決選投票。それでも決まらなければ人狼の勝ち
        return d.w.includes(l[0]) ? { t: 'hang', s: l[0], v, e: io.now + GUESS * 1000 } : done(1, v);
      }
      if (g.ph === 'guess') { const x = io.move(g.hung), a = x && tidy(x.a); if (a) return plain(a) === plain(d.a) ? { ...done(1), y: a } : { t: 'say', c: a, a: d.a, j: judge() }; return io.now >= g.end + LATE ? done(0) : null; } // 見つかった人狼は、みんなの言葉を当てれば逆転
      const y = (io.move(g.judge) || {}).j; if (y === 1 || y === 0) return { ...done(y), y: g.say }; const to = judge(); return to !== g.judge && !io.here(g.judge) ? { t: 'say', c: g.say, a: d.a, j: to } : null; // 書き方が違うだけかもしれないので、同じ言葉かどうかは人が決める。その人が抜けたら次の人
    },
    apply(g, e) {
      if (e.t === 'vote') Object.assign(g, { ph: 'vote', round: e.r, cand: e.c || null, voted: [], end: e.e }); else if (e.t === 'd') g.voted.push(e.s);
      else if (e.t === 'hang') Object.assign(g, { ph: 'guess', hung: e.s, v: e.v, end: e.e }); else if (e.t === 'say') Object.assign(g, { ph: 'judge', say: e.c, a: e.a, judge: e.j });
      else if (e.t === 'end') Object.assign(g, { ph: 'end', win: e.win, w: e.w, a: e.a, b: e.b, v: e.v, say: e.y || '', over: true });
    }
  };
  return { secret, wolf, TALK, LONG, tidy, plain, TOPICS, PAIRS };
})();
if (typeof module !== 'undefined') module.exports = Party;
