// 画面と試合の進行。レートはゲームごとに別々に持つ。
(function () {
  'use strict';
  const E = RateEngine, { S } = FX, app = document.getElementById('app'), live = document.getElementById('live');
  const $ = s => app.querySelector(s), KEY = 'rate-battle-v1', clamp = E.clamp;
  const GAMES = { poker: ['ポーカー'], daifugo: ['大富豪'], blackjack: ['ブラックジャック'], hilo: ['ハイ＆ロー'], bomb: ['爆弾チキン'], market: ['ひとり相場'], gomoku: ['五目ならべ'], gravity: ['グラビティ'] };
  const ROOM = { secret: ['数字ならべ'], wolf: ['ことば人狼'] }, nameOf = k => (GAMES[k] || ROOM[k])[0]; // 友達の部屋だけで遊ぶ、大人数のゲーム。レートも戦績もない
  const P = E.people, N = RateNet, TOP = 10000, SHOW = 100; // 順位が出るのは1万位以内。ランキングに並べるのは上位100人
  // 試合中のタブは、抜けたときの負け分を自分専用の場所（PLAY＋番号）に置き、同じ名前のロックを閉じるまで持つ。ロックが空いているのに負け分が残っていれば、途中で抜けたということ
  const PLAY = 'rate-battle-play-', ME = PLAY + Math.random().toString(36).slice(2); let held = false, still = false; // still＝ほかのタブの記録を映している間は保存しない
  let data = load(), last = null, m = null, r = null, clock = null, limit = null; FX.mute(data.muted); BGM.on(data.bgm);

  function read() { // 保存してある記録
    const d = {}; for (const k in GAMES) d[k] = { rate: 1000, win: 0, lose: 0, bet: 1 }; d.muted = false; d.bgm = true; d.sel = 'poker'; d.name = '';
    try { const s = JSON.parse(localStorage.getItem(KEY)); if (s) { if (s.odeko && !s.poker) s.poker = s.odeko; if (s.pending && s.pending.game === 'odeko') s.pending.game = 'poker'; for (const k in GAMES) Object.assign(d[k], s[k]); d.muted = !!s.muted; d.bgm = typeof s.bgm === 'boolean' ? s.bgm : !s.muted; if (GAMES[s.sel]) d.sel = s.sel; if (typeof s.name === 'string') d.name = s.name.slice(0, 8); d.pending = s.pending; d.today = s.today; d.days = s.days; d.log = Stats.clean(s.log); d.sent = s.sent; d.played = !!s.played; d.quits = +s.quits || 0; } } catch { /* 読めなければ最初から */ }
    return d;
  }
  function load() { const d = read(); if (d.pending) { quit(d, d.pending); d.pending = null; } return d; } // pending は、前の版が残した負け分
  function quit(d, x) { // 途中で抜けた試合を負けにする
    const g = GAMES[x.game] && d[x.game]; if (!g || !Number.isFinite(x.loss)) return; g.rate -= x.loss; g.lose++; g.run = 0; d.quits = (d.quits || 0) + 1; Plays.note('rate', x.game); if (Array.isArray(x.foes) && x.foes.length) RateBots.report(x.game, x.foes.map(id => [id, x.loss / x.foes.length, x.foes.length > 1 ? 0 : 1])); Daily.quit(d); Stats.track(d, x.game, -x.loss, -1, true); d.notice = `途中で抜けたので負け　${GAMES[x.game][0]} −${x.loss}`;
  }
  function settle() { // 残っている負け分を片づける。ほかのタブで続いている試合は、そのタブが閉じるまで待つ
    let keys = []; try { keys = Object.keys(localStorage).filter(k => k.startsWith(PLAY) && k !== ME); } catch { return; }
    const pay = k => { let x = null; try { x = JSON.parse(localStorage.getItem(k)); localStorage.removeItem(k); } catch { /* 読めなければ捨てる */ } if (!x) return; adopt(); quit(data, x); save(); N.push(data); redraw(); };
    for (const k of keys) if (navigator.locks) { const t = Date.now(); navigator.locks.request(k, () => { if (Date.now() - t > 500) { setTimeout(settle, 2000); return; } pay(k); return new Promise(ok => setTimeout(ok, 300)); }).catch(() => {}); } else pay(k); // 待っていたタブは、少し後で見直す。読み込み直しただけなら、そのタブが先に片づけて案内を出す
  }
  function adopt() { // ほかのタブが保存した新しい記録を、このタブにも入れる
    const { notice, muted, bgm } = data; Object.assign(data, read(), { notice, pending: null }); if (data.muted !== muted) FX.mute(data.muted); if (data.bgm !== bgm) BGM.on(data.bgm);
  }
  let old = false; // 画面の数字が古い
  function redraw() { // 選択画面を見ているときだけ描き直す。隠れているタブは、次に見たときに直す
    old = true; if (document.hidden || m || app.className !== 'home' || document.querySelector('dialog') || $('.sheet') || document.activeElement && document.activeElement.tagName === 'INPUT') return;
    old = false; still = true; try { at(); } finally { still = false; }
  }
  const rename = v => { v = v.trim().slice(0, 8); if (v) data.name = v; }; // 名前は必須。空にしたら前のまま
  const save = () => { if (still) return; try { const { notice, ...s } = data; localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* 保存できなくても遊べる */ } };
  // 賭けは持ちレートの約3・5・10%。途中で賭けが増えない大富豪・ブラックジャック・五目ならべ・グラビティは、約5・10・20%。少ないときやマイナスのときは 10・20・30（20・40・60）
  const BIG = ['daifugo', 'blackjack', 'gomoku', 'gravity'], bets = (rate, big) => (big ? [.05, .1, .2] : [.03, .05, .1]).map((p, i) => Math.max((big ? 20 : 10) * (i + 1), Math.floor(rate * p / 10) * 10));
  const num = n => n < 0 ? '−' + -n : String(n);
  // 選択画面の3つのボタン。相場だけは賭け額ではなく倍率
  const picks = k => k === 'market' ? E.market.LEVS : bets(data[k].rate, BIG.includes(k));
  const esc = s => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`), myName = () => esc(data.name) || 'あなた';
  const late = () => m && m.friend && m.friend.k && Friend.log(m.friend.k, m.friend.n + 2); // 友達戦で、届いている手が2つ以上たまっている
  const later = (ms, f) => { const id = m; setTimeout(() => { if (m === id) f(); }, late() ? ms * .05 : ms); }; // たまっていたら早送りで追いつく
  const sign = n => { n = Math.round(n); return (n > 0 ? '+' : n < 0 ? '−' : '±') + Math.abs(n); };
  const stop = () => { clearInterval(clock); clock = null; clearInterval(limit); };
  // 選ぶ番の制限時間（秒）。残り5秒で色と音が変わり、0になったら代わりに選ぶ
  const LIMIT = { poker: 25, daifugo: 25, blackjack: 20, hilo: 20, gomoku: 25, gravity: 25 };
  const reading = () => m && m.play && document.querySelector('dialog[open]'); // フリーでは、ルールを読んでいる間は時間が止まる
  function timed(f) {
    clearInterval(limit); if (m.play) return; // フリーは制限時間なし
    const sec = LIMIT[m.game], end = Date.now() + sec * 1000, e = document.createElement('i'); e.className = 'time'; e.innerHTML = '<i></i>'; $('#acts').append(e); let last = 6;
    limit = setInterval(() => {
      const left = (end - Date.now()) / 1000, n = Math.ceil(left); e.firstChild.style.transform = `scaleX(${clamp(left / sec, 0, 1)})`;
      if (n < last && n > 0) { last = n; e.classList.add('hurry'); S.tick(true); BGM.heat(2); if (n === 5) live.textContent = '残り5秒'; }
      if (left <= 0) { clearInterval(limit); FX.burst('時間切れ'); f(); }
    }, 100);
  }
  function mood() { // 今どれくらいピンチか（0〜2）。BGMの速さと音の数が変わる
    let h = 0; if (!m) return;
    if (m.game === 'poker') h = Math.max(m.put.me, m.put.bot) >= 3 ? 1 : 0;
    if (m.game === 'blackjack') h = E.blackjack.total([...m.field, ...m.mine]).n >= 17 ? 1 : 0;
    if (m.game === 'daifugo') h = m.g.hands[0].length <= 2 || m.g.hands.some(x => x.length === 1) ? 2 : m.g.hands.some(x => x.length <= 4) ? 1 : 0;
    if (m.game === 'hilo') h = m.val >= 8 ? 2 : m.val >= 3 ? 1 : 0;
    if (m.game === 'bomb') h = m.t >= 11 ? 2 : m.t >= 6 || Math.max(m.me, m.bot) >= 7 ? 1 : 0;
    if (DUEL.includes(m.game) && m.b) h = E[m.game].ready(m.b, 1) || E[m.game].ready(m.b, 2) ? 1 : 0;
    if (m.game === 'market') h = m.t >= 50 ? 2 : m.pl <= -25 ? 1 : 0;
    BGM.heat(h);
  }
  function loop(f) { stop(); let last = performance.now(); clock = setInterval(() => { const n = performance.now(), dt = (n - last) / 1000; last = n; if (!reading()) f(dt); }, 33); }
  const off = (b, v) => b.setAttribute('aria-disabled', v ? 'true' : 'false');

  const paint = (x, y, a, rank, suit, red) => `<g transform="translate(${x} ${y}) rotate(${a})"><rect width="74" height="104" rx="7" fill="#fff" stroke="#0d0d0f" stroke-width="4"/><g fill="${red ? '#d4321f' : '#0d0d0f'}"><text x="8" y="31" font-size="30" font-weight="800">${rank}</text><text x="37" y="90" font-size="52" text-anchor="middle">${suit}</text></g></g>`;
  const pic = (body, box) => `<svg class="pic" viewBox="${box}" preserveAspectRatio="xMaxYMax meet" aria-hidden="true">${body}</svg>`;
  const pip = (x, y, a, dots) => `<g transform="translate(${x} ${y}) rotate(${a})"><rect width="84" height="84" rx="16" fill="#fff" stroke="#0d0d0f" stroke-width="5"/>${dots.map(([u, v]) => `<circle cx="${u}" cy="${v}" r="8.5" fill="${dots.length === 1 ? '#d4321f' : '#0d0d0f'}"/>`).join('')}</g>`;
  const ART = {
    poker: pic(paint(14, 62, -20, 'Q', '♥', 1) + paint(56, 42, -3, 'K', '♠') + paint(104, 40, 15, 'A', '♦', 1), '13.8 36.5 162.3 123.8'),
    blackjack: pic(paint(28, 52, -12, 'J', '♣') + paint(88, 38, 9, 'A', '♥', 1), '27.3 35.8 135 118.8'),
    daifugo: pic(paint(20, 74, -16, '2', '♠') + paint(66, 58, -2, '2', '♥', 1) + paint(114, 62, 13, '2', '♣') + '<path d="M62 48V8l22 18L103 0l19 26 22-18v40z" fill="#0d0d0f"/>', '19.5 0 167.3 180.8'),
    hilo: pic(paint(22, 48, -8, '7', '♠') + paint(92, 48, 8, '?', '') + '<g fill="#0d0d0f"><path d="M60 34l14-22 14 22z"/><path d="M92 12l14 22 14-22z"/></g>', '20.8 12 145.8 150.5'),
    bomb: `<div class="pic">${FX.bomb.replace('viewBox="0 0 100 110"', 'viewBox="9.5 4 81 104.5" preserveAspectRatio="xMaxYMax meet"')}</div>`,
    gomoku: pic('<g stroke="#0d0d0f" stroke-width="3">' + [0, 1, 2, 3, 4].map(k => `<path d="M${20 + k * 30} 4v152M4 ${20 + k * 30}h152"/>`).join('') + '</g>' + [[20, 140, 1], [50, 110, 1], [80, 80, 1], [110, 50, 1], [140, 20, 1], [80, 110], [110, 80], [50, 80], [110, 110]].map(([x, y, a]) => `<circle cx="${x}" cy="${y}" r="13" fill="${a ? '#0d0d0f' : '#fff'}" stroke="#0d0d0f" stroke-width="3"/>`).join(''), '4 4 152 152'),
    gravity: pic('<rect x="2" y="46" width="156" height="122" rx="14" fill="#0d0d0f"/>' + [0, 1, 2].flatMap(y => [0, 1, 2, 3].map(x => `<circle cx="${25 + x * 37}" cy="${70 + y * 37}" r="14" fill="${['f...', 'ffm.', 'mmmf'][y][x] === 'm' ? '#c6f135' : ['f...', 'ffm.', 'mmmf'][y][x] === 'f' ? '#ff8a7a' : '#f7f7f2'}"/>`)).join('') + '<circle cx="136" cy="18" r="15" fill="#87a81b" stroke="#0d0d0f" stroke-width="3"/>', '0 0 160 170'),
    secret: pic([[6, 60, -12, '7'], [80, 46, 10, '?']].map(([x, y, a, n]) => `<g transform="translate(${x} ${y}) rotate(${a})"><rect width="74" height="104" rx="7" fill="#fff" stroke="#0d0d0f" stroke-width="4"/><text x="37" y="73" font-size="60" font-weight="800" text-anchor="middle" fill="#0d0d0f">${n}</text></g>`).join(''), '4 40 152 122'),
    wolf: pic('<path d="M22 6h116a16 16 0 0 1 16 16v66a16 16 0 0 1-16 16H74l-32 28v-28H22A16 16 0 0 1 6 88V22A16 16 0 0 1 22 6z" fill="#0d0d0f"/><path d="M50 82V28l19 16h22l19-16v54l-19 12H69z" fill="#ff8a7a"/><path d="M62 58l13 6-11 5zM98 58l-13 6 11 5z" fill="#0d0d0f"/>', '6 6 148 126'),
    market: pic([[8, 104, 22, 1], [32, 88, 26, 1], [56, 94, 30, 0], [80, 72, 34, 1], [104, 78, 26, 0], [128, 44, 44, 1], [152, 18, 40, 1]].map(([x, y, h, up]) => `<g fill="${up ? '#c6f135' : '#ff8a7a'}"><rect x="${x + 6}" y="${y - 12}" width="3" height="${h + 24}"/><rect x="${x}" y="${y}" width="15" height="${h}"/></g>`).join(''), '8 6 159 132')
  };
  function picker(k) { // 賭ける数（相場は倍率）を選ぶボタン。選択画面と結果画面で使う
    const g = data[k], b = picks(k); g.bet = Math.min(g.bet, b.length - 1);
    return `<div class="bets row" role="group" aria-label="${k === 'market' ? '倍率' : '賭けるレート'}">${b.map((v, i) => `<button data-a="bet" data-g="${k}" data-i="${i}" class="num ${i === g.bet ? 'on' : ''}" aria-pressed="${i === g.bet}">${v}${k === 'market' ? '<small>倍</small>' : ''}</button>`).join('')}</div>`;
  }
  // 引き継ぎ。前の端末でコードを出し、新しい端末で入れる
  const packed = () => ({ name: data.name, days: data.days, today: data.today, g: Object.fromEntries(Object.keys(GAMES).map(k => [k, ['rate', 'win', 'lose', 'run', 'best'].map(x => data[k][x] || 0)])) });
  function unpack(v) { // 届いた記録は、数字と形を確かめてから使う
    const n = (x, lo) => Number.isFinite(x) ? Math.max(lo, Math.min(1e6, Math.trunc(x))) : null; if (!v || typeof v !== 'object' || !v.g) return false; const g = {};
    for (const k in GAMES) { const a = v.g[k]; if (!Array.isArray(a)) continue; const [rate, win, lose, run, best] = a.map((x, i) => n(x, i ? 0 : -1e6)); if ([rate, win, lose].some(x => x === null || x === undefined)) return false; g[k] = { rate, win, lose, run: run || 0, best: best || 0, hist: [] }; }
    if (!Object.keys(g).length) return false; for (const k in g) Object.assign(data[k], g[k]); data.log = []; data.name = String(v.name || '').slice(0, 8) || data.name;
    data.days = v.days && typeof v.days.last === 'string' && Number.isFinite(v.days.n) ? { last: v.days.last, n: n(v.days.n, 0) } : undefined; data.today = undefined; save(); N.push(data); return true;
  }
  function carry(done) {
    const d = document.createElement('dialog'), el = s => d.querySelector(s), used = Object.keys(GAMES).some(k => data[k].win + data[k].lose); d.className = 'help carry'; let sure = false, busy = false;
    d.innerHTML = `<h2>記録の引き継ぎ</h2><h3>前の端末</h3><p class="code num" hidden></p><button id="out">コードを出す</button><h3>新しい端末</h3><input id="code" maxlength="14" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="done" aria-label="引き継ぎコード" placeholder="コードを入れる"><button id="in">引き継ぐ</button><p class="msg" role="status"></p><button class="x">閉じる</button>`;
    document.body.append(d); const msg = x => { el('.msg').textContent = x; }, box = el('#code'); box.oninput = () => { sure = false; el('#in').textContent = '引き継ぐ'; };
    d.onclick = async e => {
      const b = e.target.closest('button'); if (e.target === d || b && b.classList.contains('x')) return d.close(); if (!b || busy) return; S.tap(); msg('');
      if (b.id === 'out') {
        if (b.dataset.c) { try { await navigator.clipboard.writeText(b.dataset.c); msg('コピーしました'); } catch { msg('コピーできませんでした'); } return; }
        busy = true; msg('コードを作っています'); try { const c = (await Friend.carryOut(packed())).match(/.{4}/g).join('-'); el('.code').textContent = c; el('.code').hidden = false; b.dataset.c = c; b.textContent = 'コードをコピー'; msg('24時間以内に、1回だけ使えます'); } catch { msg('コードを作れませんでした。電波を確かめてください'); } busy = false;
      } else if (b.id === 'in') {
        const c = box.value.toLowerCase().replace(/[^a-z0-9]/g, ''); if (c.length !== 12) return msg('コードは12文字です'); if (used && !sure) { sure = true; b.textContent = '置き換える'; return msg('この端末の今の記録は消えます'); }
        busy = true; msg('探しています'); try { const v = await Friend.carryIn(c); if (!d.open) return; if (!unpack(v)) msg('コードが違うか、期限が切れています'); else { Friend.carryDone(c).catch(() => {}); d.close(); done(); } } catch { msg('つながりませんでした。もう一度押してください'); } busy = false;
      }
    };
    d.onclose = () => d.remove(); d.showModal(); el('.x').focus({ focusVisible: false });
  }
  function today() { // 今日のお題と、ゲームごとの最高連勝
    const d = document.createElement('dialog'), best = Object.keys(GAMES).filter(k => data[k].best > 1); d.className = 'help daily';
    d.innerHTML = `<h2>今日のお題</h2><ol>${Daily.list(data).map(x => `<li class="${x.now === x.need ? 'here' : ''}"><span>${x.text}</span><b class="num">${x.now}/${x.need}</b></li>`).join('')}</ol>${best.length ? `<h2>最高連勝</h2><ol>${best.map(k => `<li><span>${GAMES[k][0]}</span><b class="num">${data[k].best}</b></li>`).join('')}</ol>` : ''}<button>閉じる</button>`;
    document.body.append(d); d.onclick = e => { if (e.target === d || e.target.closest('button')) d.close(); }; d.onclose = () => d.remove(); d.showModal();
  }
  function rankList(k, box, foot) { // ランキングの中身。上位100人を一続きに並べ、自分は下に固定する。ボットと本物の人を合わせて並べる。foot＝自分の行を外に置くとき（横に滑らせる画面）
    const g = mine(k), { order } = P.table(k), a = P.above(k, g.rate), bots = [...order.slice(0, SHOW)].map(id => P.get(k, id)), self = { me: 1, name: data.name || 'あなた', rate: g.rate, win: g.win, lose: g.lose }; let real = [];
    const cells = (p, n) => `<b class="num">${n}</b><span>${esc(p.name) || '名無し'}<small>${p.win}勝 ${p.lose}敗</small></span><b class="num">${num(p.rate)}</b>`;
    const el = s => box.querySelector(s); box.innerHTML = `<ol></ol>${foot ? '' : '<div class="self here"></div>'}`;
    const mineRow = () => { const e = foot || el('.self'), me = a + N.above(k) + 1; if (!foot || foot.dataset.g === k) e.innerHTML = cells(self, me > TOP ? '圏外' : me); };
    const draw = () => {
      const me = a + N.above(k) + 1, l = [...bots, ...real, ...(me <= SHOW ? [self] : [])].sort((x, y) => y.rate - x.rate || !!y.me - !!x.me).slice(0, SHOW);
      el('ol').innerHTML = l.map((p, i) => `<li class="${p.me ? 'here' : ''}">${cells(p, i + 1)}</li>`).join(''); mineRow();
    };
    const ask = () => N.around(k, g.rate, bots[SHOW - 1].rate, SHOW).then(top => { real = top; if (box.isConnected) draw(); }).catch(() => {});
    draw(); if (!foot) ask(); return { mineRow, ask };
  }
  function ranking(k) { // 賭けの画面と戦績から、1つのゲームのランキングを下から出す
    const d = document.createElement('dialog'); d.className = 'help ranks'; d.innerHTML = `<h2>${k === 'total' ? '総合' : GAMES[k][0]}</h2><div class="in"></div><button class="x">閉じる</button>`;
    document.body.append(d); rankList(k, d.querySelector('.in')); const done = layer(() => d.close()); d.onclose = () => { done(); d.remove(); }; d.showModal(); d.onclick = e => { if (e.target === d || e.target.closest('.x')) d.close(); };
  }
  function choose(k) { // タイルを押すと、下から賭ける数（倍率）と「勝負」が出る。フリーは選ぶものがないので、すぐ始まる
    if (waits()) { calm = false; return signup(); } if (play) return start(k);
    const d = document.createElement('dialog'); d.className = `choose ${k}`; d.setAttribute('aria-label', GAMES[k][0]);
    d.innerHTML = `<div class="who"><h2>${GAMES[k][0]}</h2><b class="num">${num(data[k].rate)}</b></div><button class="rank" data-a="rank" data-g="${k}"><span>ランキング</span><b class="num">${place(k)}</b></button>${picker(k)}<button class="lime go" data-a="start" data-g="${k}">勝負</button>`;
    app.append(d); d.addEventListener('click', e => { if (e.target !== d) return; const q = d.getBoundingClientRect(); if (e.clientY < q.top || e.clientX < q.left || e.clientX > q.right) { e.stopPropagation(); d.close(); d.remove(); } }); d.onclose = () => d.remove(); d.showModal(); d.querySelector('.go').focus(); N.count(k, data[k].rate).then(() => { if (d.open) d.querySelector('.rank .num').textContent = place(k); }).catch(() => {});
  }
  const topBar = () => '<div class="top"><h1><img class="logo-h" src="logo.svg" alt="ドキドキバトルアーケード" width="154" height="46"></h1><button class="burger" data-a="menu" aria-label="メニュー" aria-haspopup="dialog"><i></i><i></i><i></i></button></div>';
  let at = home, play = false, calm = true; // at＝今の画面、play＝フリー（レート・ランキング・戦績・お題が動かない）、calm＝見ているだけなので、登録の案内を出さない
  // 下に固定のタブ。対戦中と部屋の中では隠す（footer.css と同じく、main が home でないとき）
  const icon = x => `<svg viewBox="0 0 24 24" aria-hidden="true">${x}</svg>`, TABS = {
    friend: ['友達と', icon('<circle cx="8.5" cy="8" r="3.5"/><path d="M2 20c0-4 2.6-6.5 6.5-6.5S15 16 15 20"/><path d="M15.5 4.8a3.5 3.5 0 0 1 0 6.4M18 14.2c2.5.9 4 2.9 4 5.8"/>'), friends],
    free: ['フリー', icon('<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M9 9h.01M15 15h.01M15 9h.01M9 15h.01" stroke-width="3"/>'), () => { play = true; home(); }],
    rate: ['レート', icon('<path d="M3 17l6-6 4 4 8-9"/><path d="M15 6h6v6"/>'), () => { play = false; home(); }],
    rank: ['ランキング', icon('<path d="M7 4h10v6a5 5 0 0 1-10 0zM7 6H3.5c0 3 1.5 5 4 5M17 6h3.5c0 3-1.5 5-4 5M12 15v4M8 20h8"/>'), () => ranks()],
    me: ['アカウント', icon('<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.5 3.2-7 8-7s8 2.5 8 7"/>'), () => account()]
  };
  const tabs = document.createElement('nav'); tabs.className = 'tabs'; tabs.setAttribute('aria-label', '画面の切り替え');
  tabs.innerHTML = Object.entries(TABS).map(([k, [name, svg]]) => `<button data-t="${k}">${svg}<span>${name}</span></button>`).join(''); app.parentNode.append(tabs);
  tabs.onclick = e => { const b = e.target.closest('button'); if (!b) return; S.tap(); calm = true; TABS[b.dataset.t][2](); scrollTo(0, 0); };
  function screen(tab, f) { // タブの画面に切り替えるときの共通の準備
    release(); stop(); m = null; at = f; app.className = 'home'; BGM.play('home'); FX.kit('home');
    tabs.querySelectorAll('button').forEach(b => { if (b.dataset.t === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  }
  const notice = () => { const x = data.notice; data.notice = null; return x ? `<p class="down">${x}</p>` : ''; };
  function friends() { // 友達と遊ぶ。トランプ2枚を横に滑らせて「作る」か「入る」を選ぶ。端に見えている札を押してもよい
    screen('friend', friends);
    const card = (a, c, s, t, sub, say) => `<button class="${c}" data-a="${a}" aria-label="${say}"><span><b>${t}</b><small>${sub}</small></span><i>${s}</i><em>${s}</em></button>`;
    app.innerHTML = `${topBar()}${notice()}<div class="deal">${card('friend', 'mk', '♠', '作る', '2〜10人', '部屋を作る')}${card('key', 'in', '♥', '入る', '合言葉', '合言葉で部屋に入る')}</div><div class="pager" aria-hidden="true"><i></i><i></i></div>`;
    const box = $('.deal'), l = [...$('.pager').children], turn = () => { const n = box.scrollLeft * 2 > box.scrollWidth - box.clientWidth ? 1 : 0; l.forEach((e, k) => e.classList.toggle('on', k === n)); }; box.onscroll = turn; turn(); save(); N.push(data);
  }
  function keyIn(why = '') { // 合言葉の入力。6つ入れると、そのまま部屋に入る
    const d = document.createElement('dialog'); d.className = 'key'; d.setAttribute('aria-label', '合言葉');
    d.innerHTML = `<h2>合言葉</h2><button class="text x">閉じる</button><label class="cells"><input inputmode="numeric" autocomplete="off" aria-label="合言葉（数字6つ）">${'<b class="num"></b>'.repeat(6)}</label><p role="alert">${why}</p>`;
    app.append(d); const i = d.querySelector('input'), l = [...d.querySelectorAll('.cells b')], draw = () => l.forEach((b, n) => { b.textContent = i.value[n] || ''; b.classList.toggle('on', n === Math.min(i.value.length, 5)); });
    i.oninput = () => { const v = i.value.normalize('NFKC'), url = /room-([a-z0-9]{6})/.exec(v); i.value = url ? url[1] : v.replace(/\D/g, '').slice(0, 6); draw(); d.querySelector('p').textContent = ''; if (i.value.length === 6) { const c = i.value; i.blur(); d.close(); frOpen(c, true); } };
    d.onclose = () => d.remove(); d.onclick = e => { if (e.target === d || e.target.closest('.x')) { e.stopPropagation(); d.close(); } }; draw(); d.showModal(); i.focus();
  }
  let ranked = 'total'; // ランキングのタブで見ているゲーム
  let turnTo = () => {}; // ランキングのゲームを切り替える（上のボタン用）
  function ranks() { // ゲームごとの一覧を横に並べ、滑らせて切り替える。隣の一覧は先に並べておき、サーバーには止まったゲームの分だけ聞く
    screen('rank', ranks); const all = ['total', ...Object.keys(GAMES)], made = {};
    app.innerHTML = `${topBar()}<div class="chips" role="group" aria-label="ゲーム">${all.map(x => `<button data-a="rk" data-g="${x}">${x === 'total' ? '総合' : GAMES[x][0]}</button>`).join('')}</div><section class="ranks board" aria-label="ランキング"><div class="pages">${'<div></div>'.repeat(all.length)}</div><div class="self here"></div></section>`;
    const c = $('.chips'), box = $('.pages'), foot = $('.board .self'), still = matchMedia('(prefers-reduced-motion: reduce)').matches; let wait = 0;
    const fill = i => { const k = all[i]; if (k && !made[k]) made[k] = rankList(k, box.children[i], foot); return made[k]; };
    const settle = () => { clearTimeout(wait); wait = setTimeout(() => { if (!box.isConnected) return; const i = all.indexOf(ranked); fill(i).ask(); fill(i - 1); fill(i + 1); }, 160); };
    const show = (i, how) => { // 上のボタンと自分の行を、いま見えているゲームに合わせる
      ranked = foot.dataset.g = all[i]; [...c.children].forEach((e, n) => e.setAttribute('aria-pressed', n === i)); [...box.children].forEach((e, n) => e.setAttribute('aria-hidden', n !== i));
      const on = c.children[i]; c.scrollTo({ left: on.offsetLeft - (c.clientWidth - on.offsetWidth) / 2, behavior: still ? 'auto' : how }); if (made[ranked]) made[ranked].mineRow();
    };
    turnTo = k => { const i = all.indexOf(k), near = Math.abs(i - all.indexOf(ranked)) === 1; fill(i); scrollTo(0, 0); if (near && !still) return box.scrollTo({ left: i * box.clientWidth, behavior: 'smooth' }); box.scrollLeft = i * box.clientWidth; show(i, 'smooth'); settle(); };
    const at0 = all.indexOf(ranked); box.scrollLeft = at0 * box.clientWidth; show(at0, 'auto'); save(); setTimeout(() => { if (box.isConnected) { fill(at0); settle(); } }, 30); // 計算が重いので、画面を出してから並べる
    box.onscroll = () => { const i = Math.max(0, Math.min(all.length - 1, Math.round(box.scrollLeft / box.clientWidth))); if (all[i] !== ranked) { fill(i); show(i, 'smooth'); } settle(); };
  }
  const HOW = { poker: '強い役を作れば勝ち', daifugo: '手札を先になくせば勝ち', blackjack: '21に一番近い人が勝ち', hilo: '次の札は上か下か', bomb: '爆発する前に渡す', market: '60秒で買って売る', gomoku: '先に5つ並べれば勝ち', gravity: '落として4つ並べれば勝ち' };
  const heads = k => `<i class="heads">${['hilo', 'market'].includes(k) ? 1 : SEATS[k] || 2}人</i>`; // ゲーム選択のカード右上に出す人数（自分を含む）
  function lounge() { // フリーのゲーム選択。行を押すとすぐ始まり、「ルール」で説明が開く
    screen('free', home);
    app.innerHTML = `${topBar()}${notice()}<ul class="lounge">${Object.keys(GAMES).map(k => `<li><button data-a="start" data-g="${k}"><span class="tile ${k}">${ART[k]}</span><span class="name"><b>${GAMES[k][0]}</b><small>${HOW[k]}</small></span>${heads(k)}</button><a class="text" href="rules/${k}.html" aria-label="${GAMES[k][0]}のルール">ルール</a></li>`).join('')}</ul>`;
    save(); N.push(data); setTimeout(signup);
  }
  // 1回目のゲーム（友達の部屋も含む）が終わったら、選択画面に戻ったときか、次に遊ぼうとしたときにGoogle登録をしてもらう。タブを見ているだけなら出さない（友達の部屋は登録なしで遊べるため）
  const signup = () => { if (calm || !waits() || m || !data.name || document.querySelector('dialog[open]') || !$('.tiles, .lounge') || $('.sheet')) return; Login.open(() => at(), true); };
  // 登録を求めるのは、1試合を最後まで遊んだ人だけ。途中で抜けた負け（quits）しかなければ求めない
  const waits = () => Login.need() && (data.played || Object.keys(GAMES).reduce((a, k) => a + data[k].win + data[k].lose, 0) > (data.quits || 0));
  function home() { // ゲームを選ぶ画面。レートとフリーのタブ
    if (play) return lounge(); screen('rate', home);
    app.innerHTML = `${topBar()}${notice()}
      <button class="today" data-a="today" aria-haspopup="dialog"><b>今日のお題</b><span class="dots">${Daily.list(data).map(x => `<i class="${x.now === x.need ? 'on' : ''}"></i>`).join('')}</span>${Daily.days(data) ? `<span class="num">${Daily.days(data)}日連続</span>` : ''}</button>
      <div class="tiles">${Object.keys(GAMES).map(k => `<button class="tile ${k}" data-a="pick" data-g="${k}" aria-haspopup="dialog">${ART[k]}<b>${GAMES[k][0]}</b><span class="num${num(data[k].rate).length > 4 ? ' long' : ''}">${num(data[k].rate)}</span>${heads(k)}</button>`).join('')}${Object.keys(ROOM).map(k => `<button class="tile ${k}" data-a="with">${ART[k]}<b>${nameOf(k)}</b><span class="with">友達とならできます</span><i class="heads">${frSeats(k)}</i></button>`).join('')}</div>`; // 最後の2つは友達の部屋だけのゲーム。押すと「友達と」へ
    save(); N.push(data); RateBots.sync(); setTimeout(signup); setTimeout(ribbons, 30);
  }
  // カードの左下の黒い帯。1万位以内のときだけ順位を出す。計算が重いので、画面を出してから1枚ずつ付ける
  function ribbons() {
    const box = $('.tiles:not(.frt)'), put = k => { const e = box.querySelector(`[data-g="${k}"]`), n = P.rank(k, data[k].rate) + N.above(k); let i = e.querySelector('.rib'); if (n > TOP) { if (i) i.remove(); e.classList.remove('ranked'); return; } if (!i) { i = document.createElement('span'); i.className = 'rib'; e.append(i); e.classList.add('ranked'); } i.textContent = `${num(n)}位`; };
    const next = l => { if (!l.length || !box.isConnected) return; put(l[0]); N.count(l[0], data[l[0]].rate).then(() => { if (box.isConnected) put(l[0]); }).catch(() => {}); setTimeout(next, 0, l.slice(1)); }; if (box) next(Object.keys(GAMES));
  }
  // 重ねた画面を、端末やブラウザの「戻る」でも1枚ずつ閉じられるようにする。返す関数は、画面の中のボタンで閉じたときに履歴を元へ戻す
  const layers = []; let skip = 0, gone = 0;
  const layer = back => {
    layers.push(back); history.pushState({ doc: 1 }, '');
    return () => { const i = layers.indexOf(back); if (i < 0) return; layers.splice(i, 1); if (!gone++) queueMicrotask(() => { skip++; history.go(-gone); gone = 0; }); };
  };
  addEventListener('popstate', () => {
    if (!skip) { const back = layers.pop(); if (back) back(); return; }
    skip--; if (!Friend.room && /^#room-/.test(location.hash)) history.replaceState(null, '', location.pathname + location.search); // 重ねている間に部屋が終わった。古い部屋に入り直さない
  });
  // ルールとサイト紹介を、ゲームの上に重ねて開く。別のページへ移らないので、BGMが止まらない
  function doc(href) {
    const d = document.createElement('dialog'), f = document.createElement('iframe'), under = document.querySelector('.menu'); d.className = 'doc'; d.setAttribute('aria-label', 'ルール'); d.innerHTML = '<div class="top"><button class="nav">戻る</button></div>'; f.title = 'ルール'; f.src = href; d.append(f); document.body.append(d);
    let then = null; const shut = g => { if (!d.open) return; then = g; d.close(); };
    f.onload = () => {
      const x = f.contentDocument; if (!x || !x.body) return; const css = x.createElement('style'); css.textContent = 'body > header { display: none } h1 { margin-top: 4px }'; x.head.append(css); f.title = x.title;
      x.addEventListener('keydown', e => { if (e.key === 'Escape') shut(); });
      x.addEventListener('click', e => { const a = e.target.closest('a[href]'); if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return; const u = new URL(a.href); if (u.origin !== location.origin) { a.target = '_blank'; a.rel = 'noopener'; return; } if (u.pathname === x.location.pathname && u.hash) return; e.preventDefault(); S.tap(); if (/\.html$/.test(u.pathname)) return f.contentWindow.location.replace(u.href); shut(u.hash.slice(1) || 'home'); });
    };
    d.querySelector('.nav').onclick = () => { S.tap(); shut(); }; const done = layer(() => shut());
    d.onclose = () => { done(); d.remove(); if (!then) return; if (under && under.open) under.close(); setTimeout(() => { if (GAMES[then]) { home(); choose(then); } else if (ROOM[then] && !Friend.room) friends(); }, 80); }; d.tabIndex = -1; d.showModal();
  }
  document.addEventListener('click', e => { const a = e.target.closest('a[href^="rules/"], a[href="about.html"]'); if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return; e.preventDefault(); S.tap(); doc(a.getAttribute('href')); });
  // 戦績の中身。k なしは全体（アカウントのタブ）、k ありはそのゲームだけ（右から重なる画面）
  function stats(k) {
    const keys = Object.keys(GAMES), a = Stats.sum(k ? [data[k]] : keys.map(x => data[x])), log = (data.log || []).filter(x => GAMES[x.g] && (!k || x.g === k)).slice(0, k ? 50 : 10), hist = k && data[k].hist || [];
    const pct = x => `${x.pct}<small>%</small>`, tone = x => x.d > 0 ? 'up' : x.d < 0 ? 'down' : '';
    const rows = () => keys.map(x => { const q = Stats.sum([data[x]]); return `<button class="line more" data-k="${x}"><span>${GAMES[x][0]}<small>${q.n ? `${q.win}勝 ${q.lose}敗　勝率${q.pct}%` : 'まだ対戦なし'}</small></span><em class="num">${num(data[x].rate)}</em></button>`; }).join('');
    const games = log.map(x => `<div class="line"><span>${k ? (x.q ? '途中で抜けた' : x.r > 0 ? '勝ち' : x.r < 0 ? '負け' : '引き分け') : GAMES[x.g][0]}<small>${Stats.when(x.t)}${!k && x.q ? '　途中で抜けた' : ''}</small></span><em class="num ${tone(x)}">${sign(x.d)}</em></div>`).join('');
    return `${a.n ? `<div class="rate"><p><b class="num">${pct(a)}</b><span>勝率</span></p><div><i style="width:${a.pct || 0}%"></i></div><p class="wl"><span>${a.win}勝</span><span>${a.lose}敗</span></p></div>` : '<p class="yet">まだ対戦なし</p>'}
      <div class="group"><div class="line"><span>最高連勝</span><em class="num">${a.best}</em></div><button class="line more" data-rank="${k || 'total'}"><span>${k ? 'ランキング' : '総合ランキング'}</span><em class="num">${place(k || 'total')}</em></button>${k ? '' : `<div class="line"><span>お題の連続クリア</span><em class="num">${Daily.days(data)}日</em></div>`}</div>
      ${k ? `<h3>レートの推移</h3><div class="graph">${hist.length > 1 ? '' : `<p class="none">次の対戦から記録します<b class="num">${num(data[k].rate)}</b></p>`}</div>` : `<h3>ゲーム別</h3><div class="group">${rows()}</div>`}
      <h3>最近の試合</h3>${games ? `<div class="group">${games}</div>` : '<p class="none">まだ記録がありません</p>'}`;
  }
  function record(k) {
    const d = document.createElement('dialog'), hist = data[k].hist || []; d.className = 'menu stat'; d.setAttribute('aria-label', `${GAMES[k][0]}の戦績`);
    d.innerHTML = `<div class="top"><button class="nav">戻る</button></div><h2>${GAMES[k][0]}</h2>${stats(k)}`; document.body.append(d); if (hist.length > 1) Stats.chart(d.querySelector('.graph'), hist, num);
    d.onclick = e => { const b = e.target.closest('button'); if (!b) return; S.tap(); if (b.classList.contains('nav')) d.close(); else if (b.dataset.rank) ranking(b.dataset.rank); };
    const done = layer(() => d.close()); d.onclose = () => { done(); d.remove(); }; d.showModal(); d.querySelector('.nav').focus({ focusVisible: false }); placed(d, k);
  }
  const placed = (box, k) => N.count(k, mine(k).rate).then(() => { if (box.isConnected) box.querySelector('[data-rank] em').textContent = place(k); }).catch(() => {}); // 本物の人を数え終わったら、何位かを直す
  function account() { // アカウントのタブ。戦績と、名前・ログイン・引き継ぎ・リセット
    screen('me', account);
    app.innerHTML = `${topBar()}<section class="acct stat"><h2>${myName()}</h2>${stats()}<h3>アカウント</h3><div class="group"><label class="line"><span>名前</span><input id="name" maxlength="8" autocomplete="nickname" enterkeyhint="done" placeholder="あなた" value="${esc(data.name)}"></label>${Login.on() ? `<button class="line more" id="goo"><span>Googleログイン</span><em>${Login.user ? 'ログイン中' : ''}</em></button>` : ''}<button class="line more" id="carry"><span>記録の引き継ぎ</span></button></div><div class="group"><button id="wipe" class="line">レートを全部1000に戻す</button></div></section>`;
    const box = $('.acct'), again = () => { if (box.isConnected) account(); }, i = $('#name'); let sure = false; save(); N.push(data); placed(box, 'total');
    i.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) i.blur(); }; i.onchange = () => { rename(i.value); i.value = data.name; box.querySelector('h2').innerHTML = myName(); save(); N.push(data); };
    box.onclick = e => {
      const b = e.target.closest('button'); if (!b) return; S.tap(); if (b.dataset.k) return record(b.dataset.k); if (b.dataset.rank) return ranking(b.dataset.rank);
      if (b.id === 'goo') return Login.open(again); if (b.id === 'carry') return carry(again);
      if (b.id === 'wipe') { if (!sure) { sure = true; b.textContent = 'もう一度押すと、レートと成績が消えます'; return; } for (const k in GAMES) Object.assign(data[k], { rate: 1000, win: 0, lose: 0, run: 0, best: 0, hist: [] }); data.log = []; again(); scrollTo(0, 0); }
    };
  }
  function menu() { // 右から出るメニュー。音とルール
    const d = document.createElement('dialog'); d.className = 'menu'; d.setAttribute('aria-label', 'メニュー');
    d.innerHTML = `<div class="top"><button class="x">完了</button></div><h2>メニュー</h2><div class="group"><button class="line" id="snd" role="switch" aria-checked="${!data.muted}"><span>効果音</span><i class="sw"></i></button><button class="line" id="bgm" role="switch" aria-checked="${data.bgm}"><span>BGM</span><i class="sw"></i></button></div><h3>ルール</h3><nav class="group">${Object.keys(GAMES).map(k => `<a class="line" href="rules/${k}.html">${GAMES[k][0]}</a>`).join('')}<a class="line" href="about.html">このサイトについて</a></nav><p class="sub">対戦相手とランキングにはボットを含みます</p>`;
    document.body.append(d);
    d.onclick = e => {
      if (e.target === d || e.target.closest('.x')) return d.close(); const b = e.target.closest('button'); if (!b) return;
      if (b.id === 'snd') { data.muted = !data.muted; FX.mute(data.muted); save(); S.tap(); b.setAttribute('aria-checked', !data.muted); }
      if (b.id === 'bgm') { data.bgm = !data.bgm; BGM.on(data.bgm); save(); S.tap(); b.setAttribute('aria-checked', data.bgm); }
    };
    d.onclose = () => d.remove(); d.showModal(); d.querySelector('.x').focus({ focusVisible: false });
  }
  function hello() { // ニックネームは必須。決めるまで閉じない
    const d = document.createElement('dialog'); d.className = 'choose hello'; d.setAttribute('aria-label', 'ニックネーム');
    d.innerHTML = '<form method="dialog"><h2>ニックネーム</h2><input id="nick" maxlength="8" autocomplete="nickname" enterkeyhint="done" aria-label="ニックネーム" placeholder="8文字まで"><p class="sub">ランキングに出ます。本名は入れないでください</p><button class="lime go">決定</button></form>';
    document.body.append(d); const i = d.querySelector('#nick'), go = d.querySelector('.go'), on = () => { go.disabled = !i.value.trim(); }; i.oninput = on; on(); d.setAttribute('closedby', 'none'); d.addEventListener('cancel', e => e.preventDefault());
    d.querySelector('form').onsubmit = () => { rename(i.value); S.tap(); };
    d.onclose = () => { d.remove(); if (!data.name) return hello(); save(); { N.push(data); if (Friend.room) Friend.rename(data.name); const f = $('#frname'); if (f) f.value = data.name; } if (m && m.lobby) frRoom(); signup(); }; d.showModal();
  }
  let lastFoe = -1;
  // 'total' は総合（全ゲームのレートと勝敗の合計）
  const mine = k => k === 'total' ? Object.keys(GAMES).reduce((a, x) => ({ rate: a.rate + data[x].rate, win: a.win + data[x].win, lose: a.lose + data[x].lose }), { rate: 0, win: 0, lose: 0 }) : data[k];
  const place = k => { const n = P.rank(k, mine(k).rate) + N.above(k); return n <= TOP ? `${num(n)}位` : '圏外'; };
  function start(game) {
    release();
    if (waits()) { calm = false; return home(); }
    scrollTo(0, 0);
    stop(); r = E.rng((Date.now() ^ Math.random() * 1e9) >>> 0);
    const g = data[game], b = picks(game), v = b[Math.min(g.bet, b.length - 1)], lev = game === 'market' && v;
    m = { game, play, stake: lev ? E.market.UNIT : play ? 100 : v, mult: play ? 1 : lev || 1, foe: P.find(r, game, g.rate, lastFoe) };
    lastFoe = m.foe.id; m.sk = E.skill(m.foe.rate, game); app.className = 'play'; BGM.play(game); FX.kit(game); if (!play && battle()) return seek(); alone(); }
  function alone() { const game = m.game; risk(); ({ gomoku: boardStart, gravity: boardStart, poker: pokerStart, blackjack: bjStart, daifugo: dfStart, hilo: hiloStart, bomb: bombStart, market: marketStart })[game]();
  }
  const robots = () => m.play || m.friend || m.rated || m.net || !battle() ? [] : (m.rivals || [m.foe]).map(p => p.id); // この端末だけで進めている試合の、ボットの相手。人と同じ部屋のボットは、進行役の端末が記録する（friend.js）
  function risk(mult = m.mult) { if (m.play) return; if (!held && navigator.locks) { held = true; navigator.locks.request(ME, () => new Promise(() => {})).catch(() => {}); } try { localStorage.setItem(ME, JSON.stringify({ game: m.game, loss: m.stake * mult, foes: robots() })); } catch { /* 保存できなくても遊べる */ } save(); }
  // バトルは、自分の賭けを先に出し、勝つと相手の賭けと合わせて受け取る。相場は倍率だけを見せる
  const battle = () => !['market', 'hilo'].includes(m.game), paid = () => battle() ? m.stake * m.mult : 0;
  const pot = () => m.game === 'hilo' ? m.stake : !battle() ? m.mult + '倍' : Math.round(m.stake * (m.game === 'daifugo' ? 2 : m.game === 'poker' ? m.put.me + m.put.bot : m.game === 'blackjack' ? 4 / (m.split || 1) : 2 * m.mult));
  const bar = link => m.play ? `<div class="bar easy"><button class="nav" data-a="home">やめる</button><b>${GAMES[m.game][0]}</b>${link ? `<button class="text" data-a="help">${link}</button>` : `<a class="text" href="rules/${m.game}.html">ルール</a>`}</div>` : `<div class="bar"><span class="sub">レート <b id="now" class="num">${num(data[m.game].rate - paid())}</b></span>${link ? `<button class="text" data-a="help">${link}</button>` : ''}<span class="sub">${battle() ? '勝てば ' : m.game === 'hilo' ? '賭け ' : ''}<b id="pot" class="num">${pot()}</b></span></div>`;
  function bumpPot() { if (m.play) return; $('#now').textContent = num(data[m.game].rate - paid()); if ($('#pot').textContent === String(pot())) return; $('#pot').textContent = pot(); FX.pop($('#pot'), 1.6); }
  // units：賭けの何倍の増減か
  const victory = () => { const ms = BGM.jingle(); if (!ms) S.win(); return ms; }; // 勝利曲がまだ読み込めていなければ、短い音で代わり
  const NEXT = '<button class="again" data-a="home">ゲーム選択へ</button>'; // 登録がまだの人は、続けて遊ばずに選択画面へ戻る
  function playEnd(units, title, note) { // フリーの結果。レートも戦績も動かない（遊んだ回数だけ plays.js で数える）
    const game = m.game, d = Math.round(units * m.stake), score = game === 'hilo' || game === 'market'; m = null; BGM.play(null); const tune = units > 0 ? victory() : 0; later(tune || 700, () => BGM.play('home'));
    const e = document.createElement('section'); e.className = 'sheet easy ' + (units > 0 ? 'won' : units < 0 ? 'lost' : 'even'); e.innerHTML = `<h1>${title}</h1>${score ? `<p class="delta num">${sign(d)}<small>点</small></p>` : ''}<div class="note2 ${score ? '' : 'big'}">${note}</div><div class="row">${waits() ? NEXT : `<button data-a="home">戻る</button><a class="btn" href="rules/${game}.html">ルール</a><button class="again" data-a="start" data-g="${game}">もう1回</button>`}</div>`;
    app.append(e); live.textContent = title; e.querySelector('.again').focus({ preventScroll: true }); if (units > 0) FX.buzz([30, 40, 60]); else if (units < 0) { S.lose(); FX.buzz(120); }
  }
  function finish(units, title, note) {
    stop(); data.played = true; Plays.note(m.play ? 'free' : 'rate', m.game); if (m.play) { save(); return playEnd(units, title, note); } if (m.rated) { if (m.fixed) Friend.stay(m.friend.k); else Friend.leave(); } const g = data[m.game], before = g.rate, game = m.game, own = paid(), foes = robots(), pays = m.pays || (foes.length === 1 ? [-units] : []), stake = m.stake;
    if (foes.length && pays.length) RateBots.report(game, foes.map((id, i) => [id, pays[i] * stake, Math.sign(pays[i])]));
    g.rate += Math.round(units * m.stake);
    if (units > 0) g.win++; if (units < 0) g.lose++; const news = Daily.record(data, game, units);
    const d = g.rate - before; Stats.track(data, game, d, Math.sign(units)); try { localStorage.removeItem(ME); } catch { /* 保存できなくても遊べる */ } save(); N.push(data); m = null; BGM.play(null); const tune = d > 0 ? victory() : 0; later(tune || 700, () => BGM.play('home')); // 勝利曲が終わってから、選択画面の曲へ
    const four = game === 'daifugo', won = own && d > 0 && !four, shown = won ? own + d : d; // 勝ち：自分の賭け＋相手の賭け。大富豪は順位で分けるので、どの順位でも実際の増減を出し、内訳を添える
    const e = document.createElement('section'); e.className = 'sheet ' + (d > 0 ? 'won' : d < 0 ? 'lost' : 'even');
    last = { name: GAMES[game][0], d, rate: g.rate, place: place(game) === '圏外' ? '' : place(game), run: d > 0 ? g.run : 0 };
    e.innerHTML = `<h1>${title}${d > 0 && g.run > 1 ? `　${g.run}連勝` : ''}</h1><p class="delta num">±0</p>${won ? `<p class="sub num">相手 ${d} ＋ 自分 ${own}</p>` : four ? `<p class="sub num">賭け ${own} → 受け取り ${own + d}</p>` : ''}<div class="note2">${note}</div>${news.map(x => `<p class="clear">お題クリア　${x}</p>`).join('')}<p class="num">${num(won ? before - own : before)} → <b>${num(g.rate)}</b>${place(game) === '圏外' ? '' : `　${place(game)}`}</p>${waits() ? `<div class="row"><button data-a="share">送る</button>${NEXT}</div>` : `${picker(game)}<div class="row"><button data-a="home">戻る</button><button data-a="share">送る</button><button class="again" data-a="start" data-g="${game}">もう1回</button></div>`}`;
    app.append(e); save(); live.textContent = `${title}。レート${num(g.rate)}`; e.querySelector('.again').focus({ preventScroll: true });
    const t0 = performance.now(), el = e.querySelector('.delta'), up = setInterval(() => { const k = Math.min(1, (performance.now() - t0) / 500); el.textContent = sign(shown * k); if (k === 1) { clearInterval(up); FX.pop(el, 1.2); } }, 30);
    if (d > 0) { FX.buzz([30, 40, 60]); } else if (d < 0) { S.lose(); FX.buzz(120); }
  }

  // ---- 1. ポーカー ----
  const O = E.poker;
  const cardHtml = key => `<div class="flip" data-c="${key}"><div><span class="bk"></span><span class="fr"></span></div></div>`;
  const cardOf = key => m[{ b: 'board', m: 'meC', f: 'botC', d: 'foeC', e: 'foeD', g: 'foeE', p: 'mine', c: 'field', h: 'deck' }[key[0]]][+key.slice(1)];
  function openCard(key) { const e = $(`[data-c="${key}"]`); if (e.classList.contains('open')) return; const c = cardOf(key), f = e.querySelector('.fr'); f.innerHTML = `<b>${O.RANK[O.rank(c)]}</b><em>${O.SUIT[O.suit(c)]}</em>`; if ([1, 2].includes(O.suit(c))) f.classList.add('red'); e.classList.add('open'); S.flip(); }
  const have = () => m.have === undefined ? '' : ` <b class="num fr8">${num(m.have)}</b>`; // 友達の部屋での自分の持ち分
  const seat = (me, name, note, cards) => `<div class="seat ${me ? 'me' : 'foe'}"><div><p class="nm">${name}${me ? have() : m.foe.rate === undefined || m.play ? '' : ` <b class="num fr8">${num(m.foe.rate)}</b>`}</p><p class="note">${note}</p><p class="did"></p></div><div class="hand">${cards}</div></div>`;
  function pokerStart() {
    const g = O.deal(r), style = O.STYLES[m.foe.style]; Object.assign(m, { meC: g.me, botC: g.bot, board: g.board, style, first: r() < .5 ? 'me' : 'bot', st: -1, put: { me: 1, bot: 1 }, bets: { me: 0, bot: 0 } });
    pokerBoard(bar('役'), style.name);
  }
  function pokerBoard(top, note) {
    app.innerHTML = `${top}<div class="table">${seat(0, m.foe.name, note, cardHtml('f0') + cardHtml('f1'))}<div class="felt"><div class="pay bot"></div><div class="board">${[0, 1, 2, 3, 4].map(k => cardHtml('b' + k)).join('')}</div><div class="pay mine"></div></div>${seat(1, myName(), '', cardHtml('m0') + cardHtml('m1'))}</div><div class="row bottom" id="acts"></div>`;
    chips();
    app.querySelectorAll('.hand .flip').forEach((e, i) => FX.anim(e, [{ transform: 'translateY(-300px) rotate(30deg)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 320, delay: i * 110, fill: 'backwards', easing: 'ease-out' })); S.flip();
    later(800, () => { openCard('m0'); openCard('m1'); later(700, street); });
  }
  // ボタンは1つずつ動かす（入れ物ごと動かすと、押せなくなることがある）
  const acts = h => { clearInterval(limit); mood(); $('#acts').innerHTML = h; for (const b of $('#acts').children) FX.anim(b, [{ opacity: 0 }, { opacity: 1 }], 120); };
  const did = (who, t, tell = '') => { const e = $(`.${who} .did`); e.innerHTML = `${t}${tell ? `<small>${tell}</small>` : ''}`; FX.anim(e, [{ transform: 'translateX(-12px)', opacity: 0 }, { transform: 'none', opacity: 1 }], 140); };
  const amount = n => m.stake && !m.play ? ` ${n * m.stake}` : ''; // 文字だけ（中央の大きな文字用）
  const money = n => m.stake && !m.play ? `<small class="num">${n * m.stake}</small>` : '';
  for (const n of ['me', 'foe']) new Image().src = `chip-${n}.png`; // 初めて賭けるときに遅れて出ないよう、先に読み込む
  function chips() {
    for (const [c, n] of [['.pay.bot', m.put.bot], ['.pay.mine', m.put.me]]) { const e = $(c), was = +e.dataset.n || 0; if (n === was) continue; e.dataset.n = n; e.innerHTML = `<span>${'<i></i>'.repeat(n)}</span>${m.stake && !m.play ? `<b class="num">${n * m.stake}</b>` : ''}`; e.querySelectorAll('i').forEach((x, i) => i >= was && FX.anim(x, [{ transform: `translateY(${c === '.pay.bot' ? -60 : 60}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 200, easing: 'ease-out' })); }
    m.mult = m.put.me; if (m.friend && !m.rated) { const e = $('#pot'), v = String(m.stake * m.mult); if (e && e.textContent !== v) { e.textContent = v; FX.pop(e, 1.6); } return; } bumpPot(); risk(); }
  const allIn = () => m.put.me >= O.MAX && m.put.bot >= O.MAX;
  function street() { // 次の札を開いて、賭けの番を始める
    if (m.st === 3) return showdown(); m.st++; m.turn = m.first; m.checks = 0; m.raises = 0; acts(''); for (const e of app.querySelectorAll('.did')) e.textContent = '';
    const from = m.st ? O.OPEN[m.st - 1] : 0, to = O.OPEN[m.st]; for (let k = from; k < to; k++) later((k - from) * 180, () => openCard('b' + k));
    later((to - from) * 180 + (m.st ? 700 : 300), () => { showNow(to); if (allIn()) later(500, street); else pokerTurn(); });
  }
  const lit = (cards, cls) => app.querySelectorAll('.flip').forEach(e => { const k = e.dataset.c; e.classList.toggle(cls, k[0] !== 'f' && e.classList.contains('open') && cards.includes(cardOf(k))); });
  function showNow(n) { // 今の役と、それを作っている札を見せる
    const x = O.explain(m.meC.concat(m.board.slice(0, n))), e = $('.me .note'); if (e.textContent === x.text) return;
    e.textContent = x.text; lit(x.type ? x.core : [], 'now'); if (x.type > (m.now || 0)) S.say(); m.now = x.type;
  }
  const mini = (c, on) => `<i class="mc ${[1, 2].includes(O.suit(c)) ? 'red' : ''} ${on ? 'on' : ''}">${O.RANK[O.rank(c)]}<br>${O.SUIT[O.suit(c)]}</i>`;
  const minis = (x, key) => `<span class="mcs">${x.five.map(c => mini(c, (key || x.core).includes(c))).join('')}</span>`;
  // 結果：2人の役を並べ、同じ役なら何で決まったかを書く
  function compare(x, y, d, fold) {
    const row = (who, v, win) => `<div class="cmp ${win ? 'win' : ''}"><span>${who}</span><b>${v.text}</b>${minis(v, key && [key[v === x ? 0 : 1]])}</div>`; let why = '', key = null;
    // 同じ役どうしは、最初に差がついた札だけを光らせて理由を書く。ストレートは一番上の札で比べる
    if (d && x.type === y.type) {
      const i = x.type === 4 || x.type === 8 ? 4 : x.five.findIndex((c, k) => O.rank(c) !== O.rank(y.five[k])), a = O.RANK[O.rank(x.five[i])], b = O.RANK[O.rank(y.five[i])];
      key = [x.five[i], y.five[i]]; why = `<p class="why">${x.type ? `同じ${x.text === y.text ? '役' : x.name}` : '2人とも役なし'} → <b>${d > 0 ? b : a}</b>より<b>${d > 0 ? a : b}</b>が強い${fold ? '' : d > 0 ? 'ので勝ち' : 'ので負け'}</p>`;
    }
    return `${row('あなた', x, d > 0)}${row('相手', y, d < 0)}${why}`;
  }
  const canRaise = () => m.raises < 2 && Math.max(m.put.me, m.put.bot) < O.MAX;
  function pokerTurn() {
    const mine = m.turn === 'me'; $('.seat.me').classList.toggle('act', mine); $('.seat.foe').classList.toggle('act', !mine);
    if (m.friend && (pokerNet() || !mine)) return; // 友達戦では、相手の手が届くまで待つ
    if (mine) {
      const need = m.put.bot - m.put.me, up = canRaise();
      acts(need ? `<button data-a="fold">フォールド</button><button class="lime" data-a="call">コール${money(need)}</button>${up ? `<button class="white" data-a="raise">レイズ${money(need + 1)}</button>` : ''}`
        : `<button data-a="check">チェック</button>${up ? `<button class="lime" data-a="raise">ベット${money(1)}</button>` : ''}`);
      timed(() => m.friend ? acts('') : pokerAct(need ? 'fold' : 'check')); return;
    }
    acts('');
    later(900 + r() * 1300, () => { m.p = O.winProb(r, m.botC, m.board.slice(0, O.OPEN[m.st]), m.bets.me); pokerAct(O.act(r, m.p, m.put.bot, m.put.me, canRaise(), m.style, m.sk)); });
  }
  function pokerAct(a) {
    const me = m.turn, foe = me === 'me' ? 'bot' : 'me', mine = me === 'me', who = mine ? 'me' : 'foe', cls = mine ? 'up' : 'down';
    if (a === 'raise' && !canRaise()) return; acts('');
    if (a === 'fold') { did(who, 'フォールド'); return reveal(mine ? -1 : 1, true); }
    if (a === 'raise') { const t = m.put[foe] > m.put[me] ? 'レイズ' : 'ベット'; m.put[me] = m.put[foe] + 1; m.bets[me]++; m.raises++; FX.burst(t + amount(m.put[me]), cls); const tell = mine || m.friend ? '' : { sweat: '手が震えてる', grin: 'ニヤけてる', flat: '' }[O.mood(r, m.p, m.sk)]; did(who, t, tell); S.raise(); FX.buzz(40); FX.shake($('.board')); }
    else if (a === 'call') { m.put[me] = m.put[foe]; did(who, 'コール'); S.buy(); chips(); return later(900, street); }
    else { did(who, 'チェック'); S.say(); if (++m.checks === 2) return later(800, street); }
    chips(); m.turn = foe; later(mine ? 350 : 750, pokerTurn);
  }
  function pokerNet() { // 届いた手を1つ進める。場の札と相手の手札は、開くときに初めて届く
    const F = m.friend, e = Friend.log(F.k, F.n); m.waiting = !e; if (!e) return false; F.n++; clearInterval(limit);
    if (e.b) m.board.push(...e.b); if (e.h) m.botC = e.h[1 - m.seat]; pokerAct(e.c); return true;
  }
  function showdown() { S.roll(); later(1000, () => reveal(0, false)); }
  // 相手の札 → 相手の役 → 自分の役 → ひと呼吸 → 結果、の順に見せる。役の紹介では勝ち負けを匂わせない
  function reveal(res, fold) {
    app.querySelectorAll('.seat').forEach(e => e.classList.remove('act')); lit([], 'now');
    const seen = m.board.slice(0, O.OPEN[m.st]), x = O.explain(m.meC.concat(seen)), y = O.explain(m.botC.concat(seen)), d = Math.sign(x.score - y.score), units = fold ? (res > 0 ? m.put.bot : -m.put.me) : d * m.put.me; if (!fold) res = d;
    const mark = (v, mine) => app.querySelectorAll('.flip.open').forEach(e => { const k = e.dataset.c, other = k[0] === (mine ? 'f' : 'm'), on = !other && v.core.includes(cardOf(k)); e.classList.toggle('show', on); e.classList.toggle('dim', !on); });
    const call = (v, mine) => { mark(v, mine); const e = $(mine ? '.pay.mine' : '.pay.bot'); e.innerHTML = `<strong>${v.text}</strong>`; FX.pop(e, 1.12); S.say(); FX.buzz(20); };
    const steps = [[fold ? 900 : 200, () => openCard('f0')], [350, () => openCard('f1')], [800, () => call(y, false)], [1500, () => call(x, true)],
      [1600, () => { if (!d) { app.querySelectorAll('.flip').forEach(e => e.classList.remove('dim', 'show')); return FX.burst('引き分け'); } mark(d > 0 ? x : y, d > 0);
        if (x.text === y.text) { const i = x.five.findIndex((c, k) => O.rank(c) !== O.rank(y.five[k])); for (const [s, v] of [['.pay.mine', x], ['.pay.bot', y]]) $(s).innerHTML = `<strong>${v.text}＋${O.RANK[O.rank(v.five[i])]}</strong>`; const k = [...app.querySelectorAll('.flip.open')].find(e => cardOf(e.dataset.c) === (d > 0 ? x : y).five[i]); k.classList.remove('dim'); k.classList.add('show'); } // 同じ役は、決め手の札を添える
        app.querySelectorAll('.flip.show').forEach(e => e.classList.add('win')); $(d > 0 ? '.pay.bot' : '.pay.mine').classList.add('lose'); }],
      [d ? (x.text === y.text ? 1500 : 700) : 1300, () => (m.friend && !m.rated ? frEnd : finish)(units, fold ? (res > 0 ? (d >= 0 ? '相手が降りた' : 'ブラフ成功') : (d > 0 ? '降りて損した' : '降りて正解')) : d > 0 ? '勝ち' : d < 0 ? '負け' : '引き分け', compare(x, y, d, fold))]];
    let at = 0; for (const [wait, f] of steps) later(at += wait, f);
  }
  function help() {
    const ex = ['As Jh 8d 6c 3s', 'Ks Kh Ad 9c 4s', 'Ks Kd 9h 9c As', 'Qs Qh Qd Ac 8s', '6s 7h 8d 9c 10s', 'Kh Jh 9h 6h 2h', 'Js Jh Jd 8c 8s', '9s 9h 9d 9c Ks', '5h 6h 7h 8h 9h'], now = m.now ?? -1;
    const card = s => O.RANK.indexOf(s.slice(0, -1)) * 4 + 'shdc'.indexOf(s.slice(-1)), d = document.createElement('dialog');
    const RULE = { gomoku: [['5つ以上', '縦・横・ななめに並べると勝ち'], ['禁じ手', 'なし'], ['盤が埋まる', '引き分け'], ['25秒', '自動で置く']], gravity: [['列を押す', '一番下まで落ちる'], ['4つ', '縦・横・ななめに並べると勝ち'], ['盤が埋まる', '引き分け'], ['25秒', '自動で落とす']], hilo: [['A', '一番上'], ['2', '一番下'], ['同じ数字', 'そのまま続く'], ['はずれ', m.play ? '負け' : '賭けを失う'], ['使った札', 'もう出ない'], ['2 A', '引き直す'], ['20倍', '自動で降りる']], blackjack: [['J Q K', '10'], ['A', '1か11'], ['場の札', '全員が使う'], ['21に一番近い人', '総取り'], ['21を超える', 'バースト'], ['全員バースト', '引き分け'], ['1位が同点', '負けた人の賭けを山分け'], ['2枚で21', '3枚以上の21に勝つ']] };
    if (m.game === 'daifugo') { const R = m.g ? m.g.rule : m.friend ? Friend.room.rule : D.clean(D.ROOM), ban = D.BANS.filter((b, i) => R.ban >> i & 1).map(b => b[0]); RULE.daifugo = [['強さ', '2 A K Q J 10 … 4 3'], ['同じ数字', '2枚以上まとめて出せる'], ['出し方', '場と同じ枚数で、より強く'], ['パス', '場が流れるまで出せない'], ['ジョーカー', R.joker ? `${R.joker}枚。どの数字にもなる` : 'なし'], ...D.RULES.filter(([k]) => R[k]).map(([, a, b]) => [a, b]), ...(ban.length ? [['禁止上がり', `最後に ${ban.join('・')} を出すと最下位`]] : []), ...(m.play || !m.stake ? [] : [['1位・2位', '賭けの1倍・半分をもらう'], ['3位・4位', '賭けの半分・全部を失う']])]; }
    if (m.play || !m.stake) RULE.blackjack = RULE.blackjack.map(([a, b]) => [a, a === '21に一番近い人' ? '勝ち' : a === '1位が同点' ? '引き分けた人どうしで勝ち' : b]);
    RULE.secret = [['お題', '全員同じ'], ['数字', '1〜100。自分だけに見える'], ['話し方', '数字は言わず、言葉でたとえる'], ['出す', '小さい順に並べる'], ['開く', 'ホストが、上から順に開く'], ['成功', '全部が小さい順'], ['ミス', '前より小さい数字']];
    RULE.wolf = [['言葉', '人狼だけ少し違う'], ['人狼', `${Party.wolf.min}〜6人は1人、7人からは2人`], ['自分が人狼か', '話して見きわめる'], ['話題', '全員同じ。話に困ったら使う'], ['投票', '45秒。一番多い人が選ばれる'], ['同票', '1回だけ決選投票'], ['人狼が選ばれた', '市民の言葉を当てると逆転'], ['人狼の勝ち', '逃げ切るか、言葉を当てる']];
    const rows = RULE[m.game] ? RULE[m.game].map(([a, b]) => `<li><b>${a}</b><span>${b}</span></li>`)
      : O.HAND.map((h, i) => `<li class="${i === now ? 'here' : ''}"><b>${i ? h : '役なし'}</b>${minis(O.explain(ex[i].split(' ').map(card)))}</li>`).reverse();
    d.className = 'help'; d.innerHTML = `<ol>${rows.join('')}</ol>${m.play ? `<a class="btn" href="rules/${m.game}.html">くわしいルール</a>` : ''}<button>閉じる</button>`;
    document.body.append(d); d.onclick = e => { if (e.target === d || e.target.closest('button')) d.close(); }; d.onclose = () => d.remove(); d.showModal();
  }

  // ---- 4. ブラックジャック（4人で、21に一番近い人が負けた人の賭けをもらう。同点なら山分け。場の1枚は全員が使う。相手の手札は最後まで伏せる） ----
  const J = E.blackjack, NAT = 'ブラックジャック', full = list => m.field.concat(list);
  function bjStart() {
    const all = m.rivals || rivals();
    const foes = all.map((p, i) => ({ ...p, key: 'deg'[i], at: 'f' + i, cards: [], done: false, sk: E.skill(p.rate) }));
    Object.assign(m, { deck: J.deck(r), field: [], mine: [], foes, foeC: foes[0].cards, foeD: foes[1].cards, foeE: foes[2].cards, turn: false, done: false });
    bjBoard(bar('ルール')); later(1600, () => { if (J.natural(full(m.mine))) { m.done = true; FX.burst(NAT, 'up'); return later(900, () => bjFoe(0)); } bjTurn(); });
  }
  function bjBoard(top) {
    app.innerHTML = `${top}<div class="table bj"><div class="foes">${m.foes.map(p => `<div class="seat foe ${p.at}"><p class="nm">${p.name}</p><b class="num fr8">${p.rate === undefined || m.play ? '' : num(p.rate)}</b><div class="hand"></div><p class="did"></p><p class="tot num"></p></div>`).join('')}</div><div class="felt"><div class="board field"></div></div>${seat(1, myName(), '', '')}</div><div class="row bottom" id="acts"></div>`;
    $('.me .note').className = 'tot num';
    ['c', 'd', 'e', 'g', 'p'].forEach((w, i) => later(150 + i * 200, () => bjDraw(w)));
  }
  function bjDraw(w) { // 親が札を1枚配る。c：場、p：自分、d・e・g：相手（伏せたまま）
    const list = m[{ c: 'field', p: 'mine', d: 'foeC', e: 'foeD', g: 'foeE' }[w]], hand = $({ c: '.field', p: '.me .hand', d: '.f0 .hand', e: '.f1 .hand', g: '.f2 .hand' }[w]), key = w + list.length; list.push(m.deck.pop());
    hand.insertAdjacentHTML('beforeend', cardHtml(key)); hand.classList.toggle('many', list.length > 3); S.flip();
    FX.anim(hand.lastElementChild, [{ transform: 'translate(60px,-120px) rotate(25deg)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 240, easing: 'ease-out' });
    if (w === 'c' || w === 'p') later(180, () => { openCard(key); if (w === 'p') bjTotal('me', m.mine); });
  }
  function bjTotal(who, list) { // 場の札を足した合計
    const t = J.total(full(list)), e = $(`.${who} .tot`); const two = t.soft && t.n < 21 && who === 'me' && !m.done; e.textContent = two ? `${t.n - 10}/${t.n}` : t.n; e.classList.toggle('two', two); e.classList.toggle('down', t.n > 21); FX.pop(e, 1.3);
  }
  const bjMark = who => app.querySelectorAll('.seat').forEach(e => e.classList.toggle('act', e.classList.contains(who || '-')));
  function bjTurn() { if (m.done) return m.foes.every(p => p.done) ? later(500, bjEnd) : bjFoe(0); m.turn = true; bjMark('me'); acts('<button class="lime" data-a="hit">もらう</button><button data-a="stand">止める</button>'); timed(() => bjAct('stand')); }
  function bjAct(a) {
    if (!m.turn) return; m.turn = false; acts(''); FX.buzz(30); if (m.friend) return Friend.move(m.friend.k, m.friend.n, a);
    if (a === 'stand') { m.done = true; did('me', '止めた'); S.buy(); return later(400, () => bjFoe(0)); }
    bjDraw('p'); later(800, () => { const n = J.total(full(m.mine)).n; if (n >= 21) m.done = true; if (n > 21) { FX.burst('バースト', 'down'); FX.shake(app, 10); } later(n > 21 ? 900 : 0, () => bjFoe(0)); });
  }
  function bjFoe(i) { // 相手の番。もらったか止めたかだけがわかる
    const p = m.foes[i]; if (!p) return bjTurn(); if (p.done) return bjFoe(i + 1); bjMark(p.at);
    later(350 + r() * 350, () => { if (J.wants(r, full(p.cards), p.sk)) { did(p.at, 'もらった'); bjDraw(p.key); } else { p.done = true; did(p.at, '止めた'); S.say(); } later(250, () => bjFoe(i + 1)); });
  }
  const bjAt = ['me', 'f0', 'f1', 'f2'];
  function bjNet() { // 友達戦：届いた手を1つ進める。なければ待つ。自分の番ならボタンを出す
    const F = m.friend, s = m.now4, e = Friend.log(F.k, F.n), p = m.foes[s - 1], next = ms => later(ms, bjNet); bjMark(bjAt[s]); m.waiting = !e;
    if (!e) { if (!s && !m.turn && J.total(full(m.mine)).n < 21) { m.turn = true; acts('<button class="lime" data-a="hit">もらう</button><button data-a="stand">止める</button>'); timed(() => { m.turn = false; acts(''); }); } return; }
    if (!s && e.c === 'hit') { const c = Friend.hand(F.k)[m.mine.length]; if (c === undefined) { m.waiting = true; return; } m.deck = [c]; } // 引いた札が届くまで待つ
    F.n++; m.turn = false; acts(''); const hit = e.c === 'hit'; if (!hit) { m.out[s] = true; did(bjAt[s], '止めた'); if (s) S.say(); else { m.done = true; S.buy(); } }
    if (e.h) { m.foes.forEach((q, i) => q.cards.splice(0, 52, ...e.h[(m.seat + i + 1) % 4])); return later(600, bjEnd); }
    do m.now4 = (m.now4 + 1) % 4; while (m.out[m.now4]);
    if (!hit) return next(400); if (s) { did(p.at, 'もらった'); m.deck = [-1]; bjDraw(p.key); return next(450); }
    bjDraw('p'); later(700, () => { const over = J.total(full(m.mine)).n > 21; if (over) { FX.burst('バースト', 'down'); FX.shake(app, 10); } next(over ? 700 : 0); });
  }
  function bjEnd() { // 相手を1人ずつめくる → 自分の合計 → ひと呼吸 → 結果
    bjMark(''); const hands = [m.mine, ...m.foes.map(p => p.cards)].map(full), win = J.winners(hands), units = J.share(win, 0, 4); m.pays = [1, 2, 3].map(i => J.share(win, i, 4)); const show = c => { const n = J.total(c).n; return J.natural(c) ? NAT : n > 21 ? `${n} バースト` : n; };
    let at = 0; m.foes.forEach(p => { p.cards.forEach((_, k) => later(at += 200, () => openCard(p.key + k))); later(at += 300, () => { did(p.at, ''); bjTotal(p.at, p.cards); S.say(); }); at += 500; });
    later(at += 100, () => { FX.pop($('.me .tot'), 1.3); S.say(); });
    later(at += 1200, () => { if (win.length > 1 && (!m.friend || m.rated)) { m.split = win.length; bumpPot(); } if (!units) return FX.burst('引き分け'); // 同点なら、上の「勝てば」を1人分の受け取りに直す
      app.querySelectorAll('.seat .flip').forEach(e => e.classList.add(win.some(i => e.closest(['.me', '.f0', '.f1', '.f2'][i])) ? 'win' : 'dim')); app.querySelectorAll('.field .flip').forEach(e => e.classList.add('win')); if (win.length > 1) FX.burst(m.play ? '同点' : `${win.length}人で山分け`); });
    later(at += units && win.length < 2 ? 900 : 1300, () => (m.friend && !m.rated ? frEnd : finish)(units, !units ? '引き分け' : units < 0 ? '負け' : win.length > 1 ? m.play ? '同点で勝ち' : '山分け' : '勝ち', [myName(), ...m.foes.map(p => p.name)].map((n, i) => `<div class="cmp trio ${units && win.includes(i) ? 'win' : ''}"><span>${n}</span><b>${show(hands[i])}</b></div>`).join('')));
  }

  // ---- 6. 大富豪（4人）。席は 0＝自分、1〜3＝相手 ----
  const D = E.daifugo, dfAt = ['me', 'f0', 'f1', 'f2'];
  const face = c => D.isJ(c) ? '<b class="jk">JOKER</b>' : `<b>${O.RANK[O.rank(c)]}</b><em>${O.SUIT[O.suit(c)]}</em>`, isRed = c => !D.isJ(c) && [1, 2].includes(O.suit(c)) ? ' red' : '';
  const cardName = c => D.isJ(c) ? 'ジョーカー' : ['スペード', 'ハート', 'ダイヤ', 'クラブ'][O.suit(c)] + 'の' + O.RANK[O.rank(c)];
  function dfStart() {
    const all = m.rivals || rivals();
    Object.assign(m, { g: D.start(r, D.clean(D.ROOM)), foes: all.map(p => ({ ...p, sk: E.skill(p.rate) })), sel: [], mine: false });
    dfBoard(bar('ルール')); dfFirst(700);
  }
  function dfFirst(ms) { // 誰の番から始まるかを大きく出してから、最初の番に入る
    later(ms, () => { const s = m.g.turn, e = document.createElement('i'); e.innerHTML = s ? m.foes[s - 1].name : 'あなた'; bjMark(dfAt[s]); FX.burst(`${e.textContent.replace(/\s+/g, '')} の番から！`, s ? '' : 'up'); live.textContent = `${e.textContent}の番から`; later(1000, dfTurn); });
  }
  function dfBoard(top) {
    app.innerHTML = `${top}<div class="table df"><div class="foes">${m.foes.map((p, i) => `<div class="seat foe f${i}"><p class="nm">${p.name}</p><b class="num fr8">${p.rate === undefined || m.play ? '' : num(p.rate)}</b><p class="left"><i></i><b class="num"></b></p><p class="did"></p></div>`).join('')}</div><div class="felt"><p class="revo" hidden>革命中</p><div class="heap"><div class="past" role="group" aria-label="前に出た札"></div><div class="pile"></div></div></div><div class="seat me"><div><p class="nm">${myName()}${have()}</p></div><p class="did"></p></div><div class="deck" role="group" aria-label="手札"></div></div><div class="row bottom" id="acts"></div>`;
    dfHand(); dfLook(); app.querySelectorAll('.deck .cd').forEach((e, i) => FX.anim(e, [{ transform: 'translateY(-200px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 240, delay: i * 35, fill: 'backwards', easing: 'ease-out' })); S.flip();
  }
  function dfLook(pile = m.g.cards) { // 相手の残り枚数、場の札、革命や縛り
    const g = m.g; m.foes.forEach((p, i) => { const n = g.hands[i + 1].length; $(`.f${i} .left b`).textContent = n || ''; $(`.f${i} .left`).className = 'left' + (n ? n <= 3 ? ' few' : '' : ' none'); });
    const now = [g.omen && 'オーメン', g.rev && '革命中', g.back && 'Jバック', g.lock && '縛り ' + [...new Set(g.lock)].map(s => O.SUIT[s]).join(''), g.part && '片縛り ' + g.part.map(s => O.SUIT[s]).join(''), g.num && '数字縛り', g.dir < 0 && '逆回り'].filter(Boolean); $('.revo').hidden = !now.length; $('.revo').textContent = now.join('・'); $('.pile').innerHTML = pile.map(c => `<span class="cd${isRed(c)}">${face(c)}</span>`).join(''); dfPast(pile); mood();
  }
  function dfPast(pile) { // 場が流れるまでに出た札を、いまの札の後ろに古い順で並べる。流れたら消す。数字が隠れない間隔を保ち、入りきらなければ横に滑らせる（最初は新しい札の側を見せる）
    if (!pile.length) m.trail = []; const old = (m.trail || []).slice(0, -1), box = $('.past'), n = old.flat().length; box.style.setProperty('--n', Math.max(1, n - 1)); box.style.setProperty('--k', Math.max(0, old.length - 1));
    box.innerHTML = old.map(l => l.map((c, i) => `<span class="cd${isRed(c)}${i ? '' : ' top'}">${face(c)}</span>`).join('')).join(''); box.scrollLeft = box.scrollWidth;
  }
  function dfHand() { // 自分の手札。強い順に右へ。出せない札は暗くする
    const g = m.g, w = m.mine && g.wait, ok = new Set(m.mine && !w ? D.moves(g.hands[0], g, 1).flat() : []), can = c => w ? w.t !== 'stop' || D.str(c) === 1 : ok.has(c) || D.isJ(c) && ok.has(D.JOKER), way = D.way(g) ? -1 : 1;
    $('.deck').innerHTML = g.hands[0].slice().sort((a, b) => D.isJ(a) - D.isJ(b) || (D.str(a) - D.str(b)) * way || a - b).map(c => `<button class="cd${isRed(c)}${m.sel.includes(c) ? ' on' : ''}${m.mine && !can(c) ? ' no' : ''}${m.got && m.got.includes(c) ? ' got' : ''}" data-a="card" data-c="${c}" aria-pressed="${m.sel.includes(c)}" aria-label="${cardName(c)}">${face(c)}</button>`).join('');
  }
  function dfPut2() { // 「出す」ボタン。反則になる上がり方のときは、押す前にわかるようにする
    const g = m.g, b = $('[data-a=put]'); if (!b) return; off(b, !D.legal(g, m.sel)); if (g.wait) return; const bad = m.sel.length === g.hands[0].length && D.foul(m.sel, g); b.textContent = bad ? '反則で上がる' : '出す'; b.className = bad ? 'coral' : 'lime';
  }
  function dfPick(c) { // 1枚押すと、必要な枚数だけ同じ数字を選ぶ。もう一度押すと外す
    if (!m.mine) return; const w = m.g.wait;
    if (w) { // 渡す札・捨てる札・4止めの4を選ぶ
      if (w.t === 'bomb' || w.t === 'stop' && D.str(c) !== 1) return; m.sel = m.sel.includes(c) ? m.sel.filter(x => x !== c) : [...m.sel, c].slice(-w.n);
      for (const b of $('.deck').children) { const on = m.sel.includes(+b.dataset.c); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); } return dfPut2();
    }
    const g = m.g, hand = g.hands[0], js = hand.filter(D.isJ), same = [c, ...hand.filter(x => x !== c && D.str(x) === D.str(c))], old = m.sel.filter(x => !D.isJ(x)), sj = m.sel.filter(D.isJ), n = g.field && g.field.n;
    const near = () => { const v = old.map(D.str), s = D.str(c), gap = js.length + 1, mates = old.filter(x => (x & 3) === (c & 3)); return g.rule.run && !n && mates.length && !v.includes(s) && s >= Math.min(...v) - gap && s <= Math.max(...v) + gap ? mates : null; }; // 階段：同じマークの近い数字なら、足していく
    if (m.sel.includes(c)) m.sel = m.sel.filter(x => x !== c);
    else if (n && (g.lock || g.part || g.field.run)) { const l = D.moves(hand, g, 1).filter(x => x.includes(D.isJ(c) ? D.JOKER : c) || D.isJ(c) && x.some(D.isJ)); m.sel = l.sort((a, b) => a.filter(D.isJ).length - b.filter(D.isJ).length)[0] || [c]; }
    else if (D.isJ(c)) m.sel = n && m.sel.length >= n ? [...m.sel.slice(0, n - 1), c] : [...m.sel, c];
    else if (old.length && D.str(old[0]) === D.str(c) && new Set(old.map(D.str)).size === 1) m.sel = n && m.sel.length >= n ? [...m.sel.slice(1), c] : [...m.sel, c];
    else if (near()) m.sel = [...near(), c, ...sj];
    else { m.sel = n ? [...same.slice(0, n), ...sj, ...js.filter(x => !sj.includes(x))].slice(0, n) : [...same, ...sj]; }
    for (const b of $('.deck').children) { const on = m.sel.includes(+b.dataset.c); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }
    dfPut2();
  }
  function dfTurn() {
    const g = m.g, s = g.turn; bjMark(dfAt[s]); if (m.friend && (frNext() || s)) return; // 友達戦では、相手の手が届くまで待つ
    if (s) return later(450 + r() * 450, () => dfPut(D.choose(r, g, m.foes[s - 1].sk)));
    if (g.wait) return dfAsk(); if (!D.moves(g.hands[0], g).length) return m.friend || later(500, () => dfPut(null, '出せない'));
    m.mine = true; m.sel = []; dfHand(); acts(`<button data-a="skip" aria-disabled="${!g.field}">パス</button><button class="lime" data-a="put" aria-disabled="true">出す</button>`);
    timed(() => { if (m.friend) { m.mine = false; m.sel = []; dfHand(); return acts(''); } dfPut(D.late(g)); });
  }
  function dfAsk() { // 7渡し・10捨て・12ボンバー・4止めで、自分が選ぶ番
    const g = m.g, w = g.wait; m.mine = true; m.sel = w.t === 'stop' ? g.hands[0].filter(c => D.str(c) === 1).slice(0, w.n) : []; dfHand();
    if (w.t === 'bomb') { m.nums = []; $('.df').classList.add('asking'); acts(`<div class="pad" role="group" aria-label="捨てる数字">${Array.from({ length: 13 }, (_, v) => { const n = g.hands[0].filter(c => D.str(c) === v).length; return `<button data-a="num" data-v="${v}" aria-pressed="false">${O.RANK[(v + 1) % 13]}<small>${n ? '×' + n : ''}</small></button>`; }).join('')}</div><button class="lime" data-a="bomb" aria-disabled="true">${w.n > 1 ? `数字を${w.n}つ捨てさせる` : 'この数字を捨てさせる'}</button>`); }
    else acts(w.t === 'stop' ? '<button data-a="skip">止めない</button><button class="lime" data-a="put">4で止める</button>' : `<button class="lime" data-a="put" aria-disabled="true">${w.t === 'give' ? `${m.foes[w.to - 1].name}に${w.n}枚渡す` : `${w.n}枚捨てる`}</button>`);
    timed(() => { if (!m.friend) return dfPut(D.late(g)); m.mine = false; m.sel = []; dfHand(); acts(''); });
  }
  function dfNum(v) { // 12ボンバーの数字を選ぶ
    const w = m.g.wait; if (!m.mine || !w || w.t !== 'bomb') return; m.nums = m.nums.includes(v) ? m.nums.filter(x => x !== v) : [...m.nums, v].slice(-w.n);
    app.querySelectorAll('.pad button').forEach(b => { const on = m.nums.includes(+b.dataset.v); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); off($('[data-a=bomb]'), m.nums.length !== w.n);
  }
  function dfPlay(cards) { // 自分が選んだ手。友達戦では、部屋を作った人の端末に送って返事を待つ
    if (!m.friend) return dfPut(cards); m.mine = false; acts(''); Friend.move(m.friend.k, m.friend.n, cards);
  }
  function dfPut(cards, word = 'パス', x) {
    const g = m.g, s = g.turn, who = dfAt[s], w = g.wait, pile = g.cards; m.mine = false; m.sel = []; m.got = null; if (!m.watch) acts(''); $('.df').classList.remove('asking'); if (!s) FX.buzz(30);
    const e = D.apply(g, cards, x), wait = D.pause(e, cards), play = cards && (!w || w.t === 'stop');
    if (play) { S.flip(); did(who, ''); m.trail = [...(m.trail || []), cards]; dfLook(cards); $('.pile').classList.toggle('mine', !s); for (const c of $('.pile').children) FX.anim(c, [{ transform: `translateY(${s ? -90 : 90}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 200, easing: 'ease-out' }); }
    else if (!w) { did(who, word); S.say(); }
    else if (cards) {
      dfLook(pile); if (w.t === 'give') { did(who, `${cards.length}枚渡した`); did(dfAt[w.to], `${cards.length}枚もらった`); if (!w.to) m.got = cards; S.flip(); if (!late()) FX.pass($(`.seat.${who}`), $(`.seat.${dfAt[w.to]}`), cards.length); }
      else if (w.t === 'drop') { did(who, `${cards.length}枚捨てた`); S.flip(); if (!late()) FX.drop($(`.seat.${who}`), cards.length); } else { FX.burst(cards.map(v => O.RANK[(v + 1) % 13]).join('・') + 'を捨てる'); S.cut(); e.lost.forEach((l, i) => { if (l.length) { did(dfAt[i], `${l.length}枚捨てた`); if (!late()) FX.drop($(`.seat.${dfAt[i]}`), l.length); } }); }
    }
    if (!s || m.got || e.lost || e.rev || e.back) dfHand();
    if (e.words.length) FX.burst(e.words.slice(0, 2).join(' '), e.rev ? 'rev' : e.foul >= 0 ? 'down' : undefined); if (e.words.length && !late()) e.words.slice(0, 2).forEach((k, i) => later(i * 160, () => FX.role(k, $('.felt'))));
    if (e.fall >= 0) { did(dfAt[e.fall], '都落ち'); if (!e.fall) dfHand(); later(wait - 850, () => FX.burst('都落ち', 'down')); }
    for (const i of e.outs) { did(dfAt[i], e.foul === i ? '反則上がり' : `${g.out.indexOf(i) + 1}位`); if (i && e.foul !== i) { FX.pop($(`.seat.${dfAt[i]}`), 1.08); S.close(); } } if (e.outs.includes(0) && (!m.friend || m.rated)) return later(wait, dfEnd); if (g.over) return later(wait + 400, dfEnd);
    if (e.clear) return later(wait + 350, () => { dfLook(); dfHand(); app.querySelectorAll('.did').forEach(x => { const i = dfAt.indexOf([...x.closest('.seat').classList].find(c => dfAt.includes(c))); if (!g.out.includes(i) && !g.low.includes(i)) x.textContent = ''; }); later(250, dfTurn); });
    later(wait, dfTurn);
  }
  function dfEnd() { // 自分の順位が決まったら結果を出す。ほかの人の順位は出さず、勝負が残っていれば「続きを見る」を付ける。友達の部屋だけは、最後まで見てから全員の順位を出す
    if (m.watch) return m.g.over && dfDue(), bjMark(''), m.g.out.forEach((s, i) => did(dfAt[s], `${i + 1}位`)), S.say(); const g = m.g, room = m.friend && !m.rated, low = g.low.indexOf(0), p = g.out.includes(0) ? g.out.indexOf(0) : 3 - low, names = [myName(), ...m.foes.map(x => x.name)]; bjMark(''); seen = m; if (m.rated) { m.fixed = true; m.waiting = false; } // 反則上がりの人は下から決まる
    const note = room ? g.out.map((s, i) => `<div class="cmp trio ${s ? '' : 'win'}"><span>${names[s]}</span><b>${D.NAMES[i]}</b></div>`).join('') : g.over ? '' : '<button data-a="watch">続きを見る</button>';
    did('me', `${p + 1}位`); S.say(); later(700, () => { const ms = FX.goal(p, D.NAMES[p]); later(ms - 60, () => { const due = room ? null : { foes: robots(), stake: m.stake }; (room ? frEnd : finish)(D.PAY[p], D.NAMES[p], note); if (!room) { seen.due = due; if (g.over) dfDue(); dfHold(); } }); });
  }
  let seen = null; // 結果を出したあとも、続きを見られる試合
  function dfDue() { // ボット3人の結果を記録する。続きを最後まで見なかったときは、残りを写しで一気に進めて順位を決める
    const x = seen && seen.due; if (!x || x.done || !x.foes.length) return; x.done = true; const g = structuredClone(seen.g); for (let n = 0; !g.over && n < 1000; n++) D.apply(g, D.choose(r, g, seen.foes[g.turn - 1] ? seen.foes[g.turn - 1].sk : 1));
    if (g.over) RateBots.report('daifugo', x.foes.map((id, i) => { const p = D.PAY[g.out.includes(i + 1) ? g.out.indexOf(i + 1) : 3 - g.low.indexOf(i + 1)]; return [id, p * x.stake, Math.sign(p)]; }));
  }
  addEventListener('pagehide', dfDue);
  function dfWatch() { // 残りの人の勝負を見る。レートはもう決まっている。写しを使うので、出入りしても前の進行と重ならない
    const e = $('.sheet'); if (!e || !seen) return; if (seen.friend && !Friend.room && !Friend.ended(seen.friend.k)) { e.querySelector('.note2').innerHTML = '<p>部屋が切れたので、続きは見られません</p>'; return; } e.style.display = 'none'; m = seen = { ...seen, watch: true, mine: false, sel: [] }; BGM.play('daifugo');
    $('.bar').innerHTML = '<span class="sub">観戦中</span><button class="text" data-a="help">ルール</button>'; acts('<button class="lime" data-a="unwatch">結果に戻る</button>'); $('#acts button').focus({ preventScroll: true }); live.textContent = '続きを見ています'; dfLook(); dfHand(); later(500, dfTurn); if (m.rated && Friend.room) guard(Friend.room.host);
  }
  function dfBack() { // 結果に戻る。勝負が終わっていたら「続きを見る」は消す
    const e = $('.sheet'); if (!e || !m || !m.watch) return; if (m.g.over || m.cut) e.querySelector('.note2').innerHTML = ''; if (m.cut) Friend.leave(); m = null; BGM.play('home'); e.style.display = ''; e.querySelector('.again').focus({ preventScroll: true });
  }

  // ---- 友達と遊ぶ（レートは動かず、部屋の中だけの持ち分を賭ける）。部屋と札の進行は friend.js ----
  const frGameName = () => Friend.room ? Friend.room.rule.g : 'daifugo';
  const frBar = (help = 'ルール') => `<div class="bar"><button class="text" data-a="stamps" ${Friend.room && Friend.room.say ? '' : 'hidden'} aria-expanded="false">スタンプ</button><span class="sub">${m && m.stake ? `賭け <b id="pot" class="num">${m.stake * m.mult}</b>` : ''}</span>${help ? `<button class="text" data-a="help">${help}</button>` : ''}<button class="text" data-a="leave">抜ける</button></div>`;
  const frLink = () => `${location.origin}${location.pathname}#room-${Friend.room.code}`;
  async function frOpen(code, typed) { // code がなければ部屋を作る。typed は、合言葉を打って入るとき
    stop(); scrollTo(0, 0); const me = m = { game: 'daifugo', friend: {}, lobby: true }; app.className = 'play'; BGM.play('home'); app.innerHTML = '<p class="wait">つないでいます</p>'; const name = data.name || '名無し';
    try { if (code) await Friend.join(code, name); else code = await Friend.make(name); if (m !== me && !(m && m.friend)) return Friend.leave(); history.replaceState(null, '', location.pathname + location.search + '#room-' + code); if (m === me) frLobby(); }
    catch (e) { if (m !== me) return; Friend.leave(); const none = e.message === 'none'; if (none && typed) { frOut(); return keyIn('この合言葉の部屋はありません'); } frOut(none ? '部屋が見つかりません' : 'つながりませんでした'); }
  }
  function frOut(why) { history.replaceState(null, '', location.pathname + location.search); data.notice = why || null; friends(); }
  const COPY = '<svg viewBox="0 0 24 24" aria-hidden="true"><g><rect x="8" y="8" width="12" height="13" rx="2.5"/><path d="M16 8V5.5A2.5 2.5 0 0 0 13.5 3h-7A2.5 2.5 0 0 0 4 5.5v8A2.5 2.5 0 0 0 6.5 16H8"/></g><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  const FRIEND = ['daifugo', 'secret', 'wolf', 'blackjack', 'poker']; // 部屋で選べるゲーム
  const FULL = 10, frSeats = k => ROOM[k] ? `${Friend.min(k)}〜${Friend.seats(k)}人` : `${Friend.seats(k)}人`; // FULL＝1つの部屋で遊べる人数
  function frLobby() { // 部屋。友達が入るまでは待つ画面、入ったらゲームを選ぶ画面に変わる。選ぶのはホスト（部屋を作った人）
    stop(); const R = Friend.room; if (!R) return frOut(); const typed = $('#frname'), name = typed ? typed.value : data.name, ready = Friend.people().filter(p => p.on).length > 1; m = { game: R.rule.g, friend: {}, lobby: true, ready }; app.className = 'play'; BGM.play('home'); // 結果からすぐ戻ると、曲を戻す予約（later）が消えるので、ここでも流す
    const games = `<div class="tiles frt">${FRIEND.map(k => `<button class="tile ${k}" data-a="frpick" data-g="${k}" aria-haspopup="dialog">${ART[k]}<b>${nameOf(k)}</b><span>${frSeats(k)}</span></button>`).join('')}</div>`, set = '<div class="group ruler"><button class="line set more" data-a="rules" aria-haspopup="dialog"><span>大富豪のルール</span><em></em></button></div>', who = `<ol class="seats group"></ol><div class="group"><label class="line me-name"><span>名前</span><input id="frname" maxlength="8" autocomplete="nickname" enterkeyhint="done" placeholder="名無し" value="${esc(name)}"></label></div>`, pass = /^\d{6}$/.test(R.code) && `${R.code.slice(0, 3)} ${R.code.slice(3)}`, invite = `<div class="inv">${pass ? `<div class="group"><button class="line pass" data-a="word" aria-label="合言葉 ${[...R.code].join(' ')} をコピー"><span>合言葉</span><b class="num">${pass}</b>${COPY}</button></div>` : ''}<button class="go${ready ? '' : ' lime'}" data-a="invite">URLを送る</button></div>`;
    app.innerHTML = `${frBar('')}<h2 class="lob">${!ready ? '友達を待っています' : R.mine ? 'ゲームを選ぶ' : 'ホストが選んでいます'}</h2><p class="wait cut" hidden></p>${ready ? games + (R.mine ? '' : set) + who + invite : invite + who + games}`; live.textContent = $('.lob').textContent;
    const i = $('#frname'); i.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) i.blur(); }; i.onchange = () => { rename(i.value); save(); Friend.rename(data.name || '名無し'); }; if (name !== data.name) i.onchange(); frRoom(); frRule();
  }
  function frPick(k) { // ホストがゲームを押すと、下から「始める」が出る。大富豪はここでルールも選べる
    Friend.setRule('g', k); const d = document.createElement('dialog'), need = Friend.seats(k), n = Friend.people().filter(p => p.on).length; d.className = `choose ${k}`; d.setAttribute('aria-label', nameOf(k));
    d.innerHTML = `<div class="who"><h2>${nameOf(k)}</h2></div>${k === 'daifugo' ? '<button class="rank set" data-a="rules" aria-haspopup="dialog"><span>ルールを選ぶ</span><em></em></button>' : ''}${k === 'secret' ? '' : k === 'wolf' ? `<div class="bets row" role="group" aria-label="話す時間">${Party.TALK.map((v, i) => `<button data-tk="${i}"><span class="num">${v}</span><small>分</small></button>`).join('')}</div>` : `<div class="bets row" role="group" aria-label="賭ける持ち分">${Friend.STAKES.map((v, i) => `<button data-bt="${i}"><span class="num">${v}</span></button>`).join('')}</div>`}${n < need && !ROOM[k] ? `<p class="sub">空いた${need - n}席にはボットが入ります</p>` : ''}<button class="lime go" data-a="frstart">始める</button>`;
    app.append(d); d.addEventListener('click', e => { if (e.target !== d) return; const q = d.getBoundingClientRect(); if (e.clientY < q.top || e.clientX < q.left || e.clientX > q.right) { e.stopPropagation(); d.close(); } }); d.onclose = () => { d.remove(); frRoom(); }; if (d.querySelector('.bets')) d.querySelector('.bets').onclick = e => { const b = e.target.closest('button'); if (!b) return; e.stopPropagation(); S.tap(); if (b.dataset.tk) Friend.setRule('t', +b.dataset.tk); else Friend.setRule('b', +b.dataset.bt); }; frRule(); d.showModal(); d.querySelector('.go').focus({ focusVisible: false });
  }
  function frRules() { // ルール設定。右から重なる1枚の画面で、「禁止上がり」はさらに奥へ進む。変えられるのは部屋を作った人だけ
    const d = document.createElement('dialog'), sw = ([k, name]) => `<button class="cell" role="switch" data-k="${k}"><span>${name}</span><i class="sw"></i></button>`, nav = (x, name) => `<div class="top"><button class="nav" data-x="${x}">${name}</button></div>`; d.className = 'page'; d.setAttribute('aria-label', 'ルール設定');
    d.innerHTML = `<section class="pane">${nav('close', '戻る')}<h1>ルール設定</h1><h2>カード</h2><div class="group"><div class="cell"><span>ジョーカー</span><span class="seg" role="group" aria-label="ジョーカー">${[0, 1, 2].map(v => `<button data-k="joker" data-v="${v}">${v}枚</button>`).join('')}</span></div>${sw(D.RULES.find(x => x[0] === 'jk'))}</div>${D.SECTIONS.map(([name, a, b]) => `<h2>${name}</h2><div class="group">${D.RULES.slice(a, b).map(sw).join('')}</div>`).join('')}<h2>上がり</h2><div class="group"><button class="cell more" data-x="ban"><span>禁止上がり</span><em></em></button></div></section>
      <section class="pane" hidden>${nav('back', 'ルール設定')}<h1>禁止上がり</h1><h2>上がれない札</h2><div class="group">${D.BANS.map(([name], i) => `<button class="cell check" role="checkbox" data-b="${i}"><span>${name}</span></button>`).join('')}</div></section>`;
    app.append(d); const [main, ban] = d.querySelectorAll('.pane'); let at = 0, busy = false, undo = null;
    const go = x => { S.tap(); if (x) { at = d.scrollTop; undo = layer(() => go(false)); } else undo(); main.hidden = x; ban.hidden = !x; d.scrollTop = x ? 0 : at; d.setAttribute('aria-label', x ? '禁止上がり' : 'ルール設定'); d.querySelector(x ? '[data-x=back]' : '[data-x=ban]').focus({ focusVisible: false, preventScroll: true }); }, shut = () => { if (busy) return; busy = true; d.classList.add('out'); setTimeout(() => d.close(), 180); };
    d.onclick = e => {
      const b = e.target.closest('button'), R = Friend.room; if (!b || !R) return; e.stopPropagation(); const { x, k, v } = b.dataset; if (x === 'close') return shut(); if (x) return go(x === 'ban'); if (!R.mine) return; S.tap();
      if (b.dataset.b) Friend.setRule('ban', R.rule.ban ^ 1 << b.dataset.b); else Friend.setRule(k, k === 'joker' ? +v : R.rule[k] ? 0 : 1);
    };
    d.oncancel = e => { e.preventDefault(); if (ban.hidden) shut(); else go(false); }; d.onclose = () => d.remove(); const done = layer(shut), gone = new MutationObserver(() => { if (d.isConnected) return; gone.disconnect(); if (undo) undo(); done(); }); gone.observe(app, { childList: true }); // 試合が始まって画面ごと消えたときも、履歴を元へ戻す
    frRule(); d.showModal(); d.querySelector('.nav').focus({ focusVisible: false, preventScroll: true }); d.scrollTop = 0;
  }
  function frRule() { // 今の設定を画面に出す
    const R = Friend.room; if (!R || !m || !m.lobby) return; const on = D.RULES.filter(([k]) => R.rule[k]).length, ban = D.BANS.filter((_, i) => R.rule.ban >> i & 1).length;
    m.game = R.rule.g; app.querySelectorAll('[data-bt]').forEach(b => { const y = +b.dataset.bt === R.rule.b; b.classList.toggle('on', y); b.setAttribute('aria-pressed', y); }); app.querySelectorAll('[data-tk]').forEach(b => { const y = +b.dataset.tk === R.rule.t; b.classList.toggle('on', y); b.setAttribute('aria-pressed', y); }); app.querySelectorAll('.set em').forEach(e => { e.textContent = on + '種類'; }); if ($('.ruler')) $('.ruler').hidden = m.game !== 'daifugo'; frRoom();
    app.querySelectorAll('.page [role=switch]').forEach(b => { b.setAttribute('aria-checked', !!R.rule[b.dataset.k]); b.disabled = !R.mine; }); app.querySelectorAll('.page .seg button').forEach(b => { const y = R.rule.joker === +b.dataset.v; b.classList.toggle('on', y); b.setAttribute('aria-pressed', y); b.disabled = !R.mine; });
    app.querySelectorAll('.page .check').forEach(b => { b.setAttribute('aria-checked', !!(R.rule.ban >> b.dataset.b & 1)); b.disabled = !R.mine; }); if ($('.page .more em')) $('.page .more em').textContent = ban ? ban + '種類' : 'なし';
  }
  // スタンプは、ひとことを縦書きした札。送った人の席に投げ込まれる
  const stampCard = i => `<i>${'♥♠♦♣'[i % 4]}</i><b${Friend.WORDS[i].length > 3 ? ' class="long"' : ''}>${Friend.WORDS[i]}</b>`;
  function frStamps(b) { // 押すと6つの言葉が開く。もう一度押すと閉じる
    const old = $('.stamps'); b.setAttribute('aria-expanded', !old); if (old) return old.remove(); const p = document.createElement('div'); p.className = 'stamps'; p.setAttribute('role', 'group'); p.setAttribute('aria-label', 'スタンプ');
    p.innerHTML = Friend.WORDS.map((x, i) => `<button class="sc${i % 2 ? '' : ' red'}" data-i="${i}" aria-label="${x}">${stampCard(i)}</button>`).join(''); p.onclick = e => { const x = e.target.closest('button'); if (!x) return; e.stopPropagation(); S.tap(); Friend.say(+x.dataset.i); p.remove(); b.setAttribute('aria-expanded', false); }; b.closest('.bar').after(p); p.querySelector('button').focus({ focusVisible: false });
  }
  function frSaid({ name, i, me, u }) { // 誰かがスタンプを送った。その人の席へ札を投げ、2秒ほどで消す
    const all = Friend.people().filter(p => p.on).slice(0, FULL), who = me ? Friend.uid() : u, at = m.party ? null : m.lobby ? app.querySelectorAll('.seats li')[all.findIndex(p => p.u === who)] : me ? $('.seat.me') : app.querySelectorAll('.seat.foe')[m.foes ? m.foes.findIndex(f => f.u === who) : 0];
    let box = document.querySelector('.said'); if (!box) { box = document.createElement('div'); box.className = 'said'; box.setAttribute('role', 'status'); document.body.append(box); }
    const p = document.createElement('p'), q = (at || app).getBoundingClientRect(), W = 88, H = 126, x = clamp(m.lobby ? q.left + q.width * .62 : me ? q.left + q.width * .5 : q.left + q.width / 2, W / 2 + 10, innerWidth - W / 2 - 10), y = clamp(m.lobby ? q.top + q.height / 2 : me ? q.top - 30 : q.top + q.height * .75, H / 2 + 10, innerHeight - H / 2 - 10), a = (Math.random() < .5 ? -1 : 1) * (5 + Math.random() * 7);
    p.className = 'sc' + (i % 2 ? '' : ' red'); p.innerHTML = `${stampCard(i)}<small>${esc(String(name))}</small>`; Object.assign(p.style, { left: x - W / 2 + 'px', top: y - H / 2 + 'px', rotate: a + 'deg' }); box.append(p); S.flip(); if (!me) FX.buzz(20);
    FX.anim(p, [{ transform: `translateY(${me ? 420 : -420}px) rotate(${me ? 200 : -200}deg)` }, { transform: 'scale(1.12)', offset: .8 }, { transform: 'none' }], { duration: 340, easing: 'ease-out' });
    while (box.children.length > 4) box.firstChild.remove(); setTimeout(() => { FX.anim(p, [{ opacity: 1 }, { opacity: 0 }], { duration: 180, fill: 'forwards' }); setTimeout(() => { p.remove(); if (!box.children.length) box.remove(); }, 180); }, 2100);
  }
  function frRoom() { // 誰がいるか、つながっているかを画面に出す
    const R = Friend.room; if (!R || !m || !m.friend) return; if ($('[data-a=stamps]')) { $('[data-a=stamps]').hidden = !R.say; } const hostOn = R.guests[R.host] && R.guests[R.host].on, lost = R.online === false ? '電波が切れています' : hostOn === false ? '部屋を作った人を待っています' : '';
    if (m.lobby && $('.seats')) {
      const l = Friend.people().filter(p => p.on).slice(0, FULL), ready = l.length > 1; if (m.ready !== ready && !$('dialog[open]')) return frLobby();
      app.querySelectorAll('.frt .tile').forEach(b => { const k = b.dataset.g, many = l.length > Friend.seats(k), few = l.length < Friend.min(k); b.disabled = !ready || !R.mine || many || few; b.classList.toggle('on', ready && !R.mine && k === R.rule.g); b.querySelector('span').textContent = many ? `${Friend.seats(k)}人まで` : few && ready ? `${Friend.min(k)}人から` : frSeats(k); });
      $('.seats').innerHTML = l.map(p => `<li><b>${esc(String(p.name))} <small>${[p.u === R.host && 'ホスト', p.u === R.uid && '自分'].filter(Boolean).join('・')}</small></b><span>持ち分 <b class="num">${num(Friend.chips(p.u))}</b></span></li>`).join(''); $('.inv').hidden = l.length >= FULL; const G = R.game, late = G && G.seats && !G.st && !G.seats.some(p => p.u === R.uid) && !Friend.ended(G.k) ? '対戦中です。次の回から入れます' : '', say = lost || late; $('.cut').hidden = !say; $('.cut').textContent = say;
    } else if (m.party) { if ($('.offline')) $('.offline').textContent = lost; const k = m.who.map((_, i) => ptGone(i) ? 1 : 0).join(''); if (m.gone !== k) { m.gone = k; ptDraw(); } } else if (m.foes && $('.offline')) { $('.offline').textContent = lost; m.foes.forEach((p, i) => $(m.game === 'poker' ? '.seat.foe' : `.f${i}`).classList.toggle('away', !!p.u && !(R.guests[p.u] && R.guests[p.u].on))); }
  }
  function frGame(x, go) { // 配られた。席は、自分が 0 になるように回す
    if (x.me < 0) { if (!m || !m.lobby) frLobby(); return; }
    if (x.st && !go && m && m.seek) { if (m.met) return; m.met = true; return versus(x.seats.map((_, i) => x.seats[(i + x.me) % x.seats.length]).slice(1).map(p => ({ name: esc(String(p.name)), rate: Math.trunc(+p.r) || 0, u: p.u })), () => { if (Friend.room) frGame(x, true); }); } // 相手を見せてから始める。その間に届いた手は、始まってから順に進む
    stop(); app.querySelectorAll('dialog').forEach(e => e.remove()); document.querySelectorAll('dialog.help').forEach(e => e.remove()); scrollTo(0, 0); if (ROOM[x.g]) return ptStart(x); r = Math.random; const N4 = x.seats.length, at = i => (i + x.me) % N4;
    const foes = x.seats.slice(1).map((_, i) => ({ name: esc(String(x.seats[at(i + 1)].name)), u: x.seats[at(i + 1)].u })), turn = (x.turn - x.me + N4) % N4; m = { game: x.g, friend: { k: x.k, n: 0 }, seat: x.me, foes }; if (!x.st && x.bt) { const c = p => p.u ? Math.trunc(+p.c) || 0 : undefined; Object.assign(m, { stake: Math.max(1, Math.trunc(+x.bt) || 1), mult: 1, have: c(x.seats[x.me]) }); foes.forEach((p, i) => { p.rate = c(x.seats[at(i + 1)]); }); } const top = (link, own = link) => x.st ? bar(own) : frBar(link); if (x.st) { foes.forEach((p, i) => { p.rate = Math.trunc(+x.seats[at(i + 1)].r) || 0; }); Object.assign(m, { rated: true, stake: Math.max(1, Math.trunc(+x.st) || 1), mult: 1 }); risk(); guard(x.seats[0].u); } app.className = 'play'; BGM.play(x.g); FX.kit(x.g);
    if (x.g === 'bomb') { Object.assign(m, { foe: foes[0], net: true, waiting: true }); return bombStart(turn ? 'bot' : 'me'); }
    if (x.g === 'poker') { Object.assign(m, { foe: foes[0], meC: x.hand.slice(), botC: [-1, -1], board: [], first: turn ? 'bot' : 'me', st: -1, put: { me: 1, bot: 1 }, bets: { me: 0, bot: 0 } }); pokerBoard(top('役'), ''); }
    else if (x.g === 'blackjack') { foes.forEach((p, i) => Object.assign(p, { key: 'deg'[i], at: 'f' + i, cards: [] })); Object.assign(m, { deck: [x.hand[0], -1, -1, -1, x.field[0]], field: [], mine: [], foeC: foes[0].cards, foeD: foes[1].cards, foeE: foes[2].cards, turn: false, done: false, now4: turn, out: [false, false, false, false] }); bjBoard(top('ルール')); later(1600, () => { const nat = J.natural(full(m.mine)); if (nat) FX.burst(NAT, 'up'); later(nat ? 900 : 0, bjNet); }); }
    else { Object.assign(m, { sel: [], mine: false, g: D.blank([0, 1, 2, 3].map(i => i ? Array(x.counts[at(i)]).fill(-1) : x.hand.slice()), turn, x.rule, x.champ >= 0 ? (x.champ - x.me + 4) % 4 : -1) }); if (x.got) m.got = x.got; dfBoard(top('ルール')); if (x.got) { did('me', `${x.got.length}枚もらった`); FX.burst('カード交換'); } dfFirst(x.got ? 1900 : 700); }
    $('.felt').insertAdjacentHTML('beforeend', '<p class="offline"></p>'); frRoom();
  }
  const frSeat = i => (i - m.seat + 4) % 4;
  function frMove(n) { // 届いた手を、この端末の席の並びに直す。7渡しの中身がまだ届いていなければ undefined
    const F = m.friend, e = Friend.log(F.k, n), w = m.g.wait; if (!e) return undefined; const x = { q: (e.q || []).map(frSeat), b: e.b && [0, 1, 2, 3].map(i => e.b[(i + m.seat) % 4]) };
    if (!w || w.t !== 'give') return { c: e.c || null, p: e.p, x }; const c = m.g.turn && w.to ? Array(e.c).fill(-1) : Friend.given(F.k, n); return c && { c, x };
  }
  function frNext() { // 届いている手を1つ進める。遅れているときは、まとめて追いつく
    const F = m.friend, g = m.g; let e = frMove(F.n), skip = false; m.waiting = !e; if (!e) return false;
    while (e && Friend.log(F.k, F.n + 2) && !g.over) { D.apply(g, e.c, e.x); F.n++; e = g.over ? null : frMove(F.n); skip = true; }
    if (skip) { dfLook(); dfHand(); [...g.out.map((s, i) => [s, `${i + 1}位`]), ...g.low.map(s => [s, s === g.fallen ? '都落ち' : '反則上がり'])].forEach(([s, x]) => did(dfAt[s], x)); if (!g.over) bjMark(dfAt[g.turn]); } if (g.over || m.rated && !m.watch && (g.out.includes(0) || g.low.includes(0))) { dfEnd(); return true; }
    if (!e) { m.waiting = true; return false; } F.n++; dfPut(e.c, e.p ? '出せない' : 'パス', e.x); return true;
  }
  function frEnd(pay, title, note) {
    const d = Math.round(pay * (m.stake || 0)), was = m.have; stop(); data.played = true; Plays.note('room', m.game); save(); m = { game: m.game, friend: {}, lobby: true }; BGM.play(null); later((pay > 0 && victory()) || 700, () => BGM.play('home')); const e = document.createElement('section'), R = Friend.room; e.className = 'sheet ' + (pay > 0 ? 'won' : pay < 0 ? 'lost' : 'even');
    e.innerHTML = `<h1>${title}</h1>${was === undefined ? '' : `<p class="delta num">${sign(d)}</p><p class="num">持ち分 ${num(was)} → <b>${num(was + d)}</b></p>`}<div class="note2 big">${note}</div><div class="row"><button data-a="lobby">${R && R.mine ? 'ゲームを選ぶ' : '部屋に戻る'}</button>${R && R.mine ? '<button class="again" data-a="frstart">もう1回</button>' : ''}</div>`; app.append(e); live.textContent = title; if (pay < 0) S.lose(); if (R && !R.mine) later(9000, () => { if (Friend.room) frLobby(); }); // 友達は、少したつと部屋の画面へ自動で戻る
  }
  // ---- 大人数のゲーム（友達の部屋だけ。進め方は party.js）。届いた記録を順に受け取り、画面を描き直す ----
  const ptName = i => i === m.seat ? `${m.who[i].name}<small>自分</small>` : m.who[i].name, ptActs = h => { if (m.html !== h) { m.html = h; acts(h); } };
  const ptSend = c => { Object.assign(m.send, c); if (m.g.tv) m.send.tv = m.g.tv; const me = m; Friend.party(m.send).catch(() => { if (m !== me || m.g.over) return; m.voted = false; ptDraw(); }); }; // 届かなかったら、もう一度押せるように戻す
  const ptAgain = () => { const R = Friend.room; return `<button data-a="lobby">${R && R.mine ? 'ゲームを選ぶ' : '部屋に戻る'}</button>${R && R.mine ? '<button class="lime" data-a="frstart">もう1回</button>' : ''}`; };
  function ptStart(x) {
    const P = Party[x.g], h = x.hand || {}; m = { game: x.g, party: true, friend: { k: x.k, n: 0 }, seat: x.me, who: x.seats.map(p => ({ name: esc(String(p.name)), ch: esc([...String(p.name)][0] || '?'), u: p.u })), g: P.load(x.seats.length, x.e), hand: h, send: {}, q: 0, sel: -1, shown: 0, rev: 2 }; app.className = 'play'; BGM.play(x.g); FX.kit(x.g);
    const low = `<p class="offline"></p>`;
    if (x.g === 'secret') { const t = Array.isArray(h.t) ? h.t.map(v => esc(String(v))) : ['', '', '']; app.innerHTML = `${frBar()}<div class="pt"><div class="askb"><h2 class="ask">${t[0]}</h2><button class="text" data-a="ptask">お題を変える</button></div><div class="own"><div class="pc big"><b class="num">${Math.trunc(+h.n) || ''}</b></div><label><span>自分の数字を言葉にすると</span><input id="ptword" maxlength="${Party.LONG}" autocomplete="off" enterkeyhint="done" placeholder="言葉"></label></div><div class="tb"><div class="ends"><span><b class="num">1</b><i>${t[1]}</i></span><span><i>${t[2]}</i><b class="num">100</b></span></div><div class="ptl"></div></div>${low}</div><div class="row bottom" id="acts"></div>`; const i = $('#ptword'); i.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) i.blur(); }; i.onchange = () => { i.value = Party.tidy(i.value); ptSend({ w: i.value }); }; }
    else app.innerHTML = `${frBar()}<div class="pt"><div class="word"><small>あなたの言葉</small><b>${esc(String(h.w || ''))}</b></div><p class="clk"><span></span><b class="num"></b></p>${low}<div class="ptl"></div></div><div class="row bottom" id="acts"></div>`;
    live.textContent = x.g === 'secret' ? `お題、${h.t && h.t[0]}。あなたの数字は${h.n}` : `あなたの言葉は${h.w}`; S.flip(); FX.pop($('.pc.big, .word'), 1.08); ptLog(true); if (x.g === 'wolf' && !m.g.over) ptClock(); frRoom();
  }
  function ptLog(first) { // 届いた記録を全部受け取る。途中から読み込み直したときは、演出を出さずに追いつく
    const P = Party[m.game], g = m.g; let e, n = 0; for (; !g.over && (e = Friend.log(m.friend.k, m.friend.n)); n++) { P.apply(g, e); m.friend.n++; if (!first) ptEvent(e); }
    if (first && n) { ptTopic(); m.q = g.q ? g.q[m.seat] : 0; const i = $('#ptword'); if (i) i.value = g.words[m.seat]; if (g.over) { m.shown = 99; ptOver(true); } } if (n || first) ptDraw();
  }
  function ptTopic() { const t = m.g.t; if (!t || !$('.ask')) return; $('.ask').textContent = t[0]; const l = app.querySelectorAll('.ends i'); l[0].textContent = t[1]; l[1].textContent = t[2]; } // 途中で変えたお題を出す
  function ptAsk() { // お題を自分たちで決める。部屋の誰でも変えられる
    const d = document.createElement('dialog'), now = m.g.t || m.hand.t || [], row = (k, name, n, ph) => `<label><span>${name}</span><input name="${k}" maxlength="${n}" autocomplete="off" placeholder="${ph}"></label>`; d.className = 'help topic'; d.setAttribute('aria-label', 'お題を変える');
    d.innerHTML = `<h2>お題を変える</h2><form>${row('a', 'お題', Party.ASK[0], '例：先生に言われたい言葉')}<div class="two">${row('b', '1の側', Party.ASK[1], '小さい')}${row('c', '100の側', Party.ASK[2], '大きい')}</div>${m.g.order.length ? '<p class="sub">出した札は全員の手元に戻ります</p>' : ''}<button class="lime">このお題にする</button><button type="button" class="rnd">おまかせで選ぶ</button></form><button class="x">閉じる</button>`;
    document.body.append(d); const f = d.querySelector('form'), me = m, send = t => { d.close(); if (m === me && !m.g.over) { ptSend({ tp: t }); delete m.send.tp; } };
    f.onsubmit = e => { e.preventDefault(); const t = Party.topic([f.a.value, f.b.value, f.c.value]); if (t) send(t); else { f.a.focus(); FX.shake(f.a); } }; d.querySelector('.rnd').onclick = () => { const l = Party.TOPICS.filter(t => t[0] !== now[0]); send(l[Math.floor(Math.random() * l.length)]); };
    d.onclick = e => { if (e.target === d || e.target.closest('.x')) d.close(); }; d.onclose = () => d.remove(); d.showModal(); f.a.focus();
  }
  function ptEvent(e) {
    const g = m.g, me = m.seat; if (e.t === 't') { delete m.send.w; m.sure = false; closeAll(); ptTopic(); const i = $('#ptword'); if (i) i.value = ''; S.raise(); FX.buzz(30); FX.pop($('.ask'), 1.06); live.textContent = `${m.who[e.s].name}がお題を変えました。${g.t[0]}`; } else if (e.t === 'o') { if (e.s !== me) S.flip(); } else if (e.t === 'r') ptOpen();
    else if (e.t === 'vote') { m.sel = -1; m.voted = false; closeAll(); S.raise(); FX.buzz([30, 40, 30]); FX.burst(e.r > 1 ? '決選投票' : '投票'); live.textContent = e.r > 1 ? '同票なので決選投票' : '投票の時間'; } else if (e.t === 'd') S.tick();
    else if (e.t === 'hang') ptCount(true);
    else if (e.t === 'end') { if (g.hung < 0 && g.v && g.v.some(x => x >= 0)) ptCount(false); else later(200, () => ptOver()); }
  }
  const ptTop = () => { const n = m.who.map((_, i) => m.g.v ? m.g.v.filter(x => x === i).length : 0), t = Math.max(...n), l = n.map((x, i) => x === t ? i : -1).filter(i => i >= 0); return t && l.length === 1 ? l[0] : -1; }; // 票がいちばん多い人。同票なら -1
  function ptCount(caught) { // 票を1枚ずつ開き、いちばん多い人の札を裏返す
    const g = m.g, v = g.v.filter(x => x >= 0), top = ptTop(); m.rev = 0; m.cnt = 0; closeAll(); live.textContent = '開票';
    const flip = () => { m.rev = 2; ptWolf(); const c = $(`.fc[data-s="${top}"]`); FX.anim(c, [{ transform: 'scaleX(0) scale(1.15)' }, { transform: 'scale(1.15)', offset: .6 }, { transform: 'none' }], 420); if (caught) { S.thud(); FX.buzz(60); FX.burst('人狼だった', 'up'); } else { S.lose(); FX.shake(c); FX.burst('市民だった', 'down'); } live.textContent = `${m.who[top].name}は${caught ? '人狼' : '市民'}だった`; };
    const step = () => { m.cnt++; ptWolf(); const s = v[m.cnt - 1]; S.flip(); FX.pop($(`.fc[data-s="${s}"]`), 1.08); if (m.cnt < v.length) return later(Math.max(160, 420 - v.length * 25), step); later(900, () => { if (top >= 0) flip(); else m.rev = 2; if (!caught) later(top >= 0 ? 1500 : 300, () => ptOver()); }); };
    later(500, step);
  }
  const closeAll = () => document.querySelectorAll('dialog.help').forEach(d => d.close());
  let press = false; // 指で押している間に札を描き直すと、その押しが無効になる。離すまで待ってから描く
  document.addEventListener('pointerdown', () => { press = true; }, true);
  for (const n of ['pointerup', 'pointercancel']) document.addEventListener(n, () => { press = false; setTimeout(() => { if (m && m.party && m.late && !press) ptDraw(); }, 80); }, true);
  function ptDraw() { m.late = press && !m.g.over; if (m.late) return; if (m.game === 'secret') ptLine(); else ptWolf(); }
  const ptGone = i => { const R = Friend.room, p = R && R.guests[m.who[i].u]; return i !== m.seat && !!R && !(p && p.on); }; // いま部屋にいない人。待つ人数に入れない
  function ptLine() { // 台に並べた札（左上が小さい）。ほかの札を押すと、自分の札がその場所に入る
    const g = m.g, bad = g.over ? Party.secret.misses(g) : [], at = g.order.indexOf(m.seat), rest = m.who.map((_, i) => i).filter(i => !g.order.includes(i)), wait = rest.filter(i => !ptGone(i)), R = Friend.room, host = R && R.mine;
    const card = (s, i) => { const open = g.over && i < m.shown, w = g.words[s], me = s === m.seat, tag = g.over || me ? 'div' : 'button'; return `<${tag} class="tc${me ? ' mine' : ''}${open ? ' open' : ''}${open && bad.includes(s) ? ' miss' : ''}" data-s="${s}"${tag === 'button' ? ` data-a="ptto" data-v="${i}" aria-label="${m.who[s].name}の${esc(w) || '札'}の場所に自分の札を入れる"` : ''}>${open ? `<strong class="num">${g.x[s]}</strong>` : ''}<b class="${[...w].length > 4 ? 'long' : ''}">${esc(w) || (open ? '' : '？')}</b><small>${m.who[s].name}</small></${tag}>`; };
    $('.ptl').innerHTML = `<div class="tcs" style="--c:${g.n > 6 ? 4 : 3}">${g.order.map(card).join('')}${g.over ? '' : wait.map(() => '<i class="slot"></i>').join('')}</div>${rest.length ? `<p class="rest">${g.over ? '出していない' : wait.length ? '考え中' : '抜けた人'}<b>${(wait.length && !g.over ? wait : rest).map(i => m.who[i].name + (m.done ? ` <span class="num">${g.x[i]}</span>` : '')).join('　')}</b></p>` : ''}`; $('.own').hidden = g.over; $('[data-a=ptask]').hidden = g.over;
    if (g.over) return ptActs(m.done ? ptAgain() : ''); const all = !wait.length, open = host && g.order.length > 1 ? `<button class="wide${all || m.sure ? ' lime' : ''}" data-a="ptopen">${m.sure && !all ? '待たずに開く' : '開く'}</button>` : '';
    ptActs(at < 0 ? `${open}<button class="wide${open && all ? '' : ' lime'}" data-a="ptput">札を出す</button>` : `${open}<button data-a="ptup" aria-label="小さい方へ動かす" aria-disabled="${at === 0}">←</button><button data-a="ptdown" aria-label="大きい方へ動かす" aria-disabled="${at === g.order.length - 1}">→</button><button data-a="ptback">戻す</button>`);
  }
  const ptSure = () => { m.sure = true; ptDraw(); clearTimeout(m.sureT); m.sureT = later(4000, () => { if (m.sure && !m.g.over) { m.sure = false; ptDraw(); } }); }; // もう一度押すと実行。4秒たったら元に戻す
  const ptMove = p => { m.sure = false; m.q = Math.max(m.q, m.g.q[m.seat]) + 1; FX.buzz(20); ptSend({ p, q: m.q }); };
  function ptOpen() { // 上から1枚ずつ開く。前より小さい数字が出たら、そこがミス
    const g = m.g, n = g.order.length, bad = Party.secret.misses(g); closeAll(); ptActs(''); live.textContent = '開きます'; const step = () => {
      const s = g.order[m.shown++], miss = bad.includes(s); ptLine(); const li = $(`.tc[data-s="${s}"]`); li.scrollIntoView({ block: 'nearest', behavior: FX.calm ? 'auto' : 'smooth' }); FX.anim(li, [{ transform: 'scaleX(0) scale(1.12)' }, { transform: 'scale(1.12)', offset: .6 }, { transform: 'none' }], 300); S.flip(); live.textContent = `${m.who[s].name}、${g.x[s]}`; if (miss) { S.thud(); FX.buzz(60); FX.shake(li); }
      if (m.shown < n) later(m.shown > n - 3 ? 1100 : 750, step); else later(900, () => ptOver());
    }; later(700, step);
  }
  function ptOver(quiet) { // 結果。答えを見ながら話せるように、上に重ねず、その場に出す
    const g = m.g, bad = m.game === 'secret' ? Party.secret.misses(g).length : 0, good = m.game === 'secret' ? !bad : !!g.win === g.w.includes(m.seat), text = m.game === 'secret' ? bad ? '失敗' : '成功' : g.win ? '人狼の勝ち' : '市民の勝ち'; m.done = true; clearInterval(clock); if (m.game === 'secret') { const a = $('.ask'); if (!$('.verdict')) a.insertAdjacentHTML('beforebegin', `<p class="verdict ${good ? 'up' : 'down'}">${text}${bad ? `<small>ミス ${bad}枚</small>` : ''}</p>`); } ptDraw(); if (quiet) return;
    closeAll(); data.played = true; Plays.note('room', m.game); save(); live.textContent = text; FX.burst(text, good ? 'up' : 'down'); scrollTo({ top: 0, behavior: FX.calm ? 'auto' : 'smooth' }); BGM.play(null); let ms = 0; if (good) ms = victory(); else S.lose(); later(ms || 900, () => BGM.play('home'));
  }
  function ptClock() { let last = 11; const tick = () => { const g = m.g, e = $('.clk b'); if (!e || !['talk', 'vote', 'guess'].includes(g.ph)) return; const left = Math.max(0, Math.ceil((g.end - Friend.now()) / 1000)), t = Math.min(left, g.ph === 'talk' ? m.max : 99); e.textContent = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; e.classList.toggle('down', left <= 10); if (left > 10) last = 11; else if (left < last && left) { last = left; S.tick(true); } }; m.max = Math.ceil((m.g.end - Friend.now()) / 1000 / 60) * 60; m.max = Math.max(...Party.TALK.map(v => v * 60).filter(v => v <= m.max), 60); tick(); clock = setInterval(tick, 200); }
  const ptBox = (c, t, w) => `<div class="word ${c}"><small>${t}</small><b style="--n:${[...String(w)].length}">${esc(String(w))}</b></div>`;
  const WOLF = '<svg viewBox="46 24 68 74" aria-hidden="true"><path d="M50 82V28l19 16h22l19-16v54l-19 12H69z" fill="#0d0d0f"/><path d="M62 58l13 6-11 5zM98 58l-13 6 11 5z" fill="#ff8a7a"/></svg>';
  function ptWolf() {
    const g = m.g, R = Friend.room, host = R && R.mine, me = m.seat, all = m.who.map((_, i) => i), P = Party.wolf, vote = g.ph === 'vote', votes = i => g.v ? g.v.filter(x => x === i).length : 0, own = $('.clk').previousElementSibling;
    $('.clk').hidden = !['talk', 'vote', 'guess'].includes(g.ph) || m.rev < 2; $('.clk span').textContent = { talk: `${m.who.length}人の中に、人狼が${P.wolves(m.who.length)}人`, vote: g.round > 1 ? '同票。もう一度、人狼は？' : '人狼は？', guess: g.hung === me ? 'みんなの言葉は？' : '人狼が答えを考えています' }[g.ph] || '';
    if (g.over && m.done && !$('.verdict')) { own.outerHTML = `<div class="ans"><p class="verdict ${g.win ? 'down' : 'up'}">${g.win ? '人狼の勝ち' : '市民の勝ち'}</p><div class="two">${ptBox('', '市民', g.a)}${ptBox('bad', '人狼', g.b)}</div>${g.say ? `<p class="said1">人狼の答え<b>${esc(g.say)}</b></p>` : ''}</div>`; }
    const can = i => vote && !m.voted && !g.voted.includes(me) && P.can(g, me, i), v = g.v ? g.v.filter(x => x >= 0) : [], seen = m.rev < 2 ? v.slice(0, m.cnt) : v, top = m.rev < 2 ? -1 : ptTop();
    const card = i => { // 1人が1枚の札。票が集まった札は裏返って、市民か人狼かが出る
      const w = g.hung === i && m.rev > 1 || m.done && g.w.includes(i), safe = !w && g.over && top === i, n = seen.filter(x => x === i).length, off = vote && g.cand && !g.cand.includes(i) || !g.over && ptGone(i), tag = can(i) ? 'button' : 'div';
      return `<${tag} class="fc f${i % 4}${w ? ' wolf' : ''}${safe ? ' safe' : ''}${off ? ' dim' : ''}${can(i) && m.sel === i ? ' on' : ''}" data-s="${i}"${can(i) ? ` data-a="ptpick" data-v="${i}" aria-pressed="${m.sel === i}"` : ''}><b>${w ? WOLF : safe ? '市民' : m.who[i].ch}</b><span>${m.who[i].name}</span>${vote && g.voted.includes(i) ? '<em>投票済み</em>' : !g.over && ptGone(i) ? '<em>不在</em>' : i === me ? '<em>自分</em>' : w ? '<em>人狼</em>' : ''}${n ? `<u class="num" aria-label="${n}票">${n}</u>` : ''}</${tag}>`;
    };
    if (g.ph === 'guess' && g.hung === me && m.rev > 1) { if (!$('#ptguess')) { $('.ptl').innerHTML = `<label class="gs"><span>当てれば逆転</span><input id="ptguess" maxlength="${Party.LONG}" autocomplete="off" enterkeyhint="done" placeholder="みんなの言葉"></label>`; $('#ptguess').onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) ptGuess(); }; } }
    else $('.ptl').innerHTML = `${g.ph === 'judge' ? `<div class="two">${ptBox('', '市民の言葉', g.a)}${ptBox('bad', '人狼の答え', g.say)}</div>` : ''}${g.ph === 'talk' && Array.isArray(m.hand.q) ? `<div class="asks"><h3>話題</h3>${m.hand.q.slice(0, 3).map(q => `<p>${esc(String(q))}</p>`).join('')}</div>` : ''}<div class="fcs" style="--c:${all.length > 9 ? 4 : all.length > 4 ? 3 : 2}">${all.map(card).join('')}</div>`;
    if (g.ph === 'judge') own.hidden = true;
    ptActs(g.over ? m.done ? ptAgain() : '' : m.rev < 2 ? '' : g.ph === 'talk' ? host ? `<button class="${m.sure ? 'lime' : ''}" data-a="ptgo">${m.sure ? '話を終えて投票する' : '投票へ'}</button>` : '' : vote ? g.voted.includes(me) || m.voted ? '<p class="wait">ほかの人を待っています</p>' : `<button class="lime" data-a="ptvote" aria-disabled="${m.sel < 0}">投票する</button>` : g.ph === 'guess' ? g.hung === me ? '<button class="lime" data-a="ptguess">答える</button>' : '' : g.judge === me ? '<button data-a="ptjudge" data-v="0">はずれ</button><button data-a="ptjudge" data-v="1">正解</button>' : `<p class="wait">${m.who[g.judge].name}が判定しています</p>`);
  }
  function ptGuess() { const i = $('#ptguess'), a = i && Party.tidy(i.value); if (!a) { if (i) i.focus(); return; } off($('#acts button'), true); i.disabled = true; ptSend({ a }); }
  function ptAct(a, b) {
    const g = m.g, at = g.order ? g.order.indexOf(m.seat) : -1; if (g.over) return;
    if (a === 'ptask') ptAsk(); else if (a === 'ptput') ptMove(g.order.length); else if (a === 'ptup') ptMove(at - 1); else if (a === 'ptdown') ptMove(at + 1); else if (a === 'ptback') ptMove(-1); else if (a === 'ptto') ptMove(+b.dataset.v);
    else if (a === 'ptopen') { if (m.who.some((_, i) => !g.order.includes(i) && !ptGone(i)) && !m.sure) return ptSure(); ptSend({ open: 1 }); }
    else if (a === 'ptgo') { if (!m.sure) return ptSure(); m.sure = false; ptSend({ go: 1 }); }
    else if (a === 'ptpick') { m.sel = +b.dataset.v; ptWolf(); $(`[data-a=ptpick][data-v="${m.sel}"]`).focus({ focusVisible: false, preventScroll: true }); } else if (a === 'ptvote') { if (m.sel < 0) return; m.voted = true; FX.buzz(30); ptSend({ v: m.sel, r: g.round }); ptWolf(); }
    else if (a === 'ptguess') ptGuess(); else if (a === 'ptjudge') ptSend({ j: +b.dataset.v });
  }

  const release = () => { dfDue(); if (seen && seen.friend && seen.rated) Friend.leave(); seen = null; }; // 結果の画面から離れる
  let lost = 0; // 進行役の通信が切れた時刻
  const holding = () => { const R = Friend.room; lost = R && R.online === false ? lost || Date.now() : 0; return Friend.hosting && !(lost && Date.now() - lost > AWAY); };
  function dfHold() { // 進行役は、残りの人の勝負が終わるまで結果の画面から離れられない。切れて10秒たったら、試合は強制終了なので待たない
    const e = $('.sheet'), b = e && e.querySelector('.again'); if (!b || !holding()) return; const l = [...e.querySelectorAll('[data-a=home], [data-a=start]')], word = b.textContent; l.forEach(x => off(x, true)); b.textContent = '対戦中';
    const t = setInterval(() => { if (e.isConnected && holding()) return; clearInterval(t); l.forEach(x => off(x, false)); b.textContent = word; }, 300);
  }
  addEventListener('beforeunload', e => { if (Friend.hosting) e.preventDefault(); }); // 進行役がページを閉じる前に、ブラウザの確認を出す
  Friend.on(frTell); function frTell(type, x) {
    if (type === 'closed') return m && m.rated ? roomGone() : m && m.friend && frOut('部屋が終わりました'); if (type === 'game') return frGame(x); if (type === 'say') return m && m.friend && frSaid(x); if (type === 'room') return frRoom(); if (type === 'rule') return frRule();
    if (type === 'log' && m && m.party) return m.g.over ? undefined : ptLog();
    if (type !== 'log' || !m || !m.friend || !m.waiting || !Friend.log(m.friend.k, m.friend.n)) return;
    if (m.game === 'bomb') return bombNet(); clearInterval(limit); if (m.game === 'poker') { acts(''); pokerNet(); } else if (m.game === 'blackjack') bjNet(); else { if (m.mine) { m.mine = false; acts(''); } frNext(); }
  }

  // ---- 5. ハイ＆ロー ----
  const L = E.hilo;
  function hiloStart() {
    Object.assign(m, { deck: L.deck(r), at: 0, val: 1, busy: true }); while (!L.mid(m.deck[m.at])) m.at++; m.deck.splice(0, m.at); m.at = 0; // 最初の札も 2 と A は出さない
    app.innerHTML = `${bar('ルール')}<div class="live"><b class="num" id="gain">±0</b></div><div class="felt"><div class="board pair">${cardHtml('h0')}${cardHtml('h1')}</div></div><div class="used" aria-label="使った札"></div><div class="row" id="acts"></div><button class="bottom" data-a="bank" id="bank" aria-disabled="true">降りる</button>`;
    later(250, () => { openCard('h0'); m.busy = false; hiloTurn(); });
  }
  const times = n => '×' + (n < 10 ? n.toFixed(2).replace(/0$/, '') : n.toFixed(1));
  function hiloTurn() { // 上か下かを選ぶ番。倍率は、当たったときに今の額が何倍になるか
    const c = m.deck[m.at], btn = (v, t, cls) => { const s = L.step(c, v > 0, data.hilo.rate); return `<button class="huge ${cls}" data-a="hilo" data-v="${v}" aria-disabled="${!s}">${t}<small class="num">${s ? times(s) : '−'}</small></button>`; };
    acts(btn(1, '▲ 上', 'lime') + btn(-1, '▼ 下', 'coral')); off($('#bank'), m.val <= 1);
    const up = L.step(c, true, data.hilo.rate), down = L.step(c, false, data.hilo.rate); timed(() => m.val > 1 ? hiloBank() : hiloPick(down && (!up || down < up) ? -1 : 1)); // 時間切れ：当てていれば降りる。1回目なら当たりやすい方を選ぶ
    $('.used').innerHTML = m.deck.slice(0, m.at).slice().sort((a, b) => a - b).map(x => mini(x, true)).join('');
  }
  const hiloGain = () => Math.round(m.stake * (m.val - 1));
  function hiloPick(v) {
    if (m.busy || !L.step(m.deck[m.at], v > 0)) return; m.busy = true; clearInterval(limit); FX.buzz(30); off($('#bank'), true); for (const b of $('#acts').children) { off(b, true); if (+b.dataset.v === v) b.classList.add('chosen'); }
    const c = m.deck[m.at], res = L.judge(c, m.deck[m.at + 1], v > 0); if (res > 0) m.val = Math.min(L.MAX, m.val * L.step(c, v > 0, data.hilo.rate)); if (res < 0) m.val = 0;
    openCard('h' + (m.at + 1));
    later(800, () => { // 札を見て当たりかわかるまで待ってから、額を動かす
      const e = $('#gain'), n = hiloGain(); e.textContent = sign(n); e.className = 'num ' + (n > 0 ? 'up' : n < 0 ? 'down' : ''); $(`[data-c="h${m.at + 1}"]`).classList.add(res < 0 ? 'dim' : 'win');
      if (res < 0) { FX.burst('はずれ', 'down'); FX.shake(app, 10); return later(1000, () => finish(-1, '負け', `<p>${m.hit || 0}回当てた</p>`)); }
      if (res) { m.hit = (m.hit || 0) + 1; S.raise(); FX.pop(e, 1.15); } else { S.say(); FX.burst('同じ数字'); }
      if (m.val >= L.MAX) { FX.burst(L.MAX + '倍', 'up'); return later(1000, hiloBank); }
      later(res ? 450 : 900, () => { // めくった札を左へずらし、次の札を置く
        m.at++; if (m.at >= 51) return hiloBank(); const p = $('.pair'); p.firstElementChild.remove(); p.firstElementChild.classList.remove('win'); p.insertAdjacentHTML('beforeend', cardHtml('h' + (m.at + 1)));
        FX.anim(p.firstElementChild, [{ transform: 'translateX(110%)' }, { transform: 'none' }], { duration: 180, easing: 'ease-out' }); FX.anim(p.lastElementChild, [{ transform: 'translateX(60px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 180, easing: 'ease-out' }); hiloNext();
      });
    });
  }
  function hiloNext() { // 端の札なら引き直してから、選ぶ番にする
    if (m.at >= 51) return hiloBank(); if (L.mid(m.deck[m.at])) { m.busy = false; return hiloTurn(); }
    later(250, () => { FX.burst('引き直し'); S.flip(); $('.pair').firstElementChild.classList.add('dim'); later(550, () => { m.at++; if (m.at >= 51) return hiloBank(); $('.pair').innerHTML = cardHtml('h' + m.at) + cardHtml('h' + (m.at + 1)); later(60, () => openCard('h' + m.at)); later(450, hiloNext); }); });
  }
  function hiloBank() { m.busy = true; S.close(); finish(m.val - 1, m.val > 1 ? '勝ち' : '変わらず', `<p>${m.hit || 0}回当てた</p>`); }

  // ---- 2. 爆弾チキン ----
  function bombStart(first) { // first があれば人どうし。爆発の時刻は、最後の知らせで届く
    Object.assign(m, { fuse: m.net ? 1e9 : E.bomb.fuse(r), t: 0, held: 0, me: 0, bot: 0, turn: first || (r() < .5 ? 'me' : 'bot'), wait: 2.4, tick: 0 }); m.plan = E.bomb.hold(r, 0, 0, 0, m.sk); m.heart = 0;
    const half = (me, name) => `<div class="half ${me ? 'me' : 'foe'}"><i class="fill"></i><p class="nm">${name}</p><p class="num"><b class="sec">0.0</b><small> / ${E.bomb.GOAL}</small></p>${me || m.play ? '' : `<p class="num fr8">レート ${num(m.foe.rate)}</p>`}</div>`;
    app.innerHTML = `${bar()}<div class="arena">${half(1, myName())}${half(0, m.foe.name)}<div class="fly mid"><div class="in">${FX.bomb}</div></div><i class="beat"></i><p class="say num"></p></div><button class="lime huge bottom" id="pass" data-a="pass" aria-disabled="true">渡す</button>`;
    loop(bombTick); bombTick(0);
  }
  function bombSide(first) {
    const mine = m.turn === 'me'; $('.fly').className = 'fly ' + (mine ? 'me' : 'foe'); $('.half.me').classList.toggle('hold', mine); $('.half.foe').classList.toggle('hold', !mine); $('.say').textContent = '';
    if (!first) { S.whoosh(); FX.buzz(mine ? [20, 20, 20] : 20); }
  }
  function bombNet() { // 届いた「渡した」を1つ進める。秒数は届いた値に合わせる
    const F = m.friend, e = Friend.log(F.k, F.n); if (!e || m.over) return; if (m.wait > 0) { m.wait = 0; bombSide(true); } F.n++; const k = m.turn, own = m[k] - m.held; m.t -= m.held;
    if (e.z) { m.fuse = e.f; const left = E.bomb.GOAL - own, boom = e.f - m.t <= left; m.t += Math.min(left, e.f - m.t); m[k] = boom ? own + e.f - (m.t - Math.min(left, e.f - m.t)) : E.bomb.GOAL; m.mult = E.bomb.mult(m.t); risk(); bumpPot(); return bombEnd((k === 'me') === boom ? -1 : 1, boom); }
    m.t += e.c; m[k] = own + e.c; m.held = 0; m.sent = false; m.turn = k === 'me' ? 'bot' : 'me'; bombSide(); later(0, bombNet);
  }
  function pass() { if (m.net) { if (m.sent) return; m.sent = true; off($('#pass'), true); return Friend.move(m.friend.k, m.friend.n, Math.round(m.held * 1000) / 1000); } m.turn = m.turn === 'me' ? 'bot' : 'me'; m.held = 0; m.plan = E.bomb.hold(r, m.t, m.bot, m.me, m.sk); bombSide(); }
  function bombTick(dt) {
    if (m.over) return; const b = $('#pass');
    if (m.wait > 0) {
      const n = Math.ceil(m.wait / .8); m.wait -= dt; if (n !== m.n) { m.n = n; S.tick(); $('.say').textContent = n; }
      if (m.wait <= 0) bombSide(true); return;
    }
    if (m.net && (m.sent || m[m.turn] >= E.bomb.GOAL)) dt = 0; // 渡したあとと、9秒たまったあとは、知らせが届くまで止める
    while (dt > 0 && !m.over) { // 画面が止まっていた分も順に進める
      const d = Math.min(dt, .04); dt -= d; m.t += d; m.held += d; m[m.turn] += d;
      const mult = E.bomb.mult(m.t); if (mult !== m.mult) { m.mult = mult; risk(); bumpPot(); if (!m.play) { FX.burst(`賭け${mult}倍`); S.raise(); } }
      if (m.net) { if (m[m.turn] >= E.bomb.GOAL) break; } else if (m.t >= m.fuse) bombEnd(m.turn === 'me' ? -1 : 1, true); else if (m[m.turn] >= E.bomb.GOAL) bombEnd(m.turn === 'me' ? 1 : -1, false); else if (m.turn === 'bot' && m.held >= m.plan) pass();
    }
    for (const [c, k] of [['me', 'me'], ['foe', 'bot']]) { $(`.${c} .fill`).style.transform = `scaleY(${clamp(m[k] / E.bomb.GOAL, 0, 1)})`; $(`.${c} .sec`).textContent = Math.min(m[k], E.bomb.GOAL).toFixed(1); }
    mood(); if (m.over) return; const mine = m.turn === 'me';
    m.tick -= .033; if (m.tick <= 0) { S.tick(mine); m.tick = Math.max(.1, .55 - m.t * .03); }
    // 心臓の音。時間がたつほど速く大きくなり、自分が持っている間はさらに強くなる
    if (m.t >= m.heart) { const k = clamp(m.t / 15, 0, 1), v = (mine ? .75 : .45) + k * .5; m.heart = m.t + 1 - k * .62; S.heart(v); if (mine) FX.buzz([20, 110, 16]); FX.anim($('.beat'), [{ opacity: 0 }, { opacity: .25 + k * .6, offset: .18 }, { opacity: 0 }], 380); }
    if (!FX.calm) { const s = 2 + m.t * .4; $('.fly .in').style.transform = `translate(${(Math.random() - .5) * s}px,${(Math.random() - .5) * s}px) scale(${1 + m.t * .02})`; }
    off(b, !mine || m.sent || m.held < E.bomb.MIN); 
  }
  function bombEnd(res, boom) {
    m.over = true; stop(); off($('#pass'), true); const left = m.fuse - m.t;
    if (boom) { $('.fly').classList.add('gone'); FX.burst('ドカン'); FX.flash('#ff8a7a'); S.boom(); FX.buzz([200, 50, 200]); FX.shake(app, 16); } else S.raise();
    later(boom ? 900 : 200, () => { const e = $('.say'); e.innerHTML = boom ? `${res > 0 ? m.foe.name : myName()}が爆発` : `${res > 0 ? myName() : m.foe.name}が${E.bomb.GOAL}秒たまった`; e.classList.add('word'); FX.pop(e, 1.1); });
    later(2400, () => finish(res * m.mult, res > 0 ? '勝ち' : '負け', `<p>${boom ? `${m.fuse.toFixed(1)}秒で爆発` : `爆発まであと${left.toFixed(1)}秒だった`}</p>`));
  }

  // ---- 3. ひとり相場 ----
  function marketStart() {
    const M = E.market; Object.assign(m, { price: M.path(r, M.ease(data.market.rate)), t: 0, i: M.PRE, wait: 3, pl: 0, pos: 0, entry: 0, view: null, marks: [], n: 0 });
    app.innerHTML = `${bar()}<div class="live"><b class="num" id="gain">±0</b></div><div><div class="meter"><i id="fill"></i></div><p class="ends"><b id="sec">60</b>秒</p></div>
      <div class="chart"><canvas id="cv" aria-label="値動きのチャート"></canvas><p class="state"></p><p class="count num" hidden></p></div>
      <div class="row" id="entry"></div><button class="bottom" data-a="cash" id="cash">終わる</button>`;
    loop(marketTick); marketTick(0);
  }
  function marketTick(dt) {
    const M = E.market; if (m.over) return;
    if (m.wait > 0) { m.wait -= dt; const n = Math.ceil(m.wait), c = $('.count'); if (n !== m.n) { m.n = n; c.textContent = n > 0 ? n : ''; FX.pop(c, 1.1); S.tick(); } c.hidden = m.wait <= 0; if (m.wait <= 0) { S.buy(); } }
    else {
      m.t += dt; const end = M.PRE + M.SEC * M.TPS;
      while (m.i < Math.min(end, M.PRE + Math.floor(m.t * M.TPS))) { m.pl += m.pos * (m.price[m.i + 1] - m.price[m.i]); m.i++; }
      if (m.i >= end) return marketEnd('時間切れ');
      mood(); const left = Math.ceil(M.SEC - m.t); if (left <= 5 && left !== m.n) { m.n = left; S.tick(true); FX.pop($('#sec'), 1.8); }
    }
    marketDraw();
  }
  function marketDraw() {
    const M = E.market, unit = m.stake || 1, g = M.gain(m.pl), go = m.wait <= 0, e = $('#gain'), v = m.stake ? g * unit : g * 100;
    e.textContent = m.stake ? sign(v) : (g > 0 ? 'プラス' : g < 0 ? 'マイナス' : '±0'); e.className = 'num ' + (g > .01 ? 'up' : g < -.01 ? 'down' : ''); $('#sec').textContent = Math.max(0, Math.ceil(M.SEC - m.t));
    $('#fill').style.transform = `scaleX(${clamp(1 - m.t / M.SEC, 0, 1)})`;
    // 持っていないときは買い・売り、持っているときは決済
    const side = Math.sign(m.pos), open = m.pos * (m.price[m.i] - m.entry), openV = m.stake ? sign(open / M.UNIT * unit) : (open >= 0 ? 'プラス' : 'マイナス'), key = [m.pos, go].join();
    if (m.view !== key) {
      m.view = key; const o = go ? 'false' : 'true';
      $('#entry').innerHTML = side ? `<button class="huge close" data-a="pos" data-v="0">決済<small id="open" class="num"></small></button>`
        : `<button class="huge lime" data-a="pos" data-v="1" aria-disabled="${o}">▲ 買う</button><button class="huge coral" data-a="pos" data-v="-1" aria-disabled="${o}">▼ 売る</button>`;
      for (const b of $('#entry').children) FX.pop(b, 1.03);
    }
    if (side) { $('#open').textContent = openV; $('.close').className = 'huge close ' + (open >= 0 ? 'good' : 'bad'); } off($('#cash'), !go);
    const cv = $('#cv'), W = cv.clientWidth, H = cv.clientHeight, q = Math.min(devicePixelRatio || 1, 2), c = cv.getContext('2d'); if (cv.width !== Math.round(W * q) || cv.height !== Math.round(H * q)) { cv.width = Math.round(W * q); cv.height = Math.round(H * q); }
    c.setTransform(q, 0, 0, q, 0, 0); c.clearRect(0, 0, W, H);
    const from = m.i - M.PRE, s = m.price.slice(from, m.i + 1), all = m.pos ? s.concat(m.entry) : s, lo = Math.min(...all), hi = Math.max(...all), pad = Math.max(6, (hi - lo) * .16), R = W - 72, X = i => (i - from) / M.PRE * R, Y = p => 36 + (hi + pad - p) / (hi - lo + pad * 2) * (H - 50), now = m.price[m.i], good = m.pos ? m.pos * (now - m.entry) >= 0 : now >= s[s.length - 21], col = good ? '#c6f135' : '#ff8a7a';
    if (m.pos) { const y = Y(m.entry), k = Math.max(0, m.marks[m.marks.length - 1].i - from); c.fillStyle = good ? '#c6f13530' : '#ff8a7a30'; c.beginPath(); c.moveTo(X(from + k), y); for (let j = k; j < s.length; j++) c.lineTo(X(from + j), Y(s[j])); c.lineTo(X(m.i), y); c.fill(); c.strokeStyle = '#f2f2f2'; c.lineWidth = 2; c.setLineDash([6, 6]); c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); c.setLineDash([]); }
    c.strokeStyle = col; c.lineWidth = 4; c.lineJoin = 'round'; c.beginPath(); s.forEach((p, k) => k ? c.lineTo(X(from + k), Y(p)) : c.moveTo(X(from), Y(p))); c.stroke();
    c.fillStyle = col; c.beginPath(); c.arc(X(m.i), Y(now), 7, 0, 7); c.fill(); c.font = '600 15px -apple-system, "Hiragino Sans", system-ui, sans-serif'; c.fillText(now.toFixed(0), R + 13, Y(now) + 6); c.textAlign = 'center'; c.fillStyle = '#f2f2f2';
    for (const k of m.marks) if (k.i > from) c.fillText(k.v > 0 ? '▲' : k.v < 0 ? '▼' : '■', X(k.i), clamp(Y(m.price[k.i]) + (k.v > 0 ? 26 : -14), 16, H - 6)); c.textAlign = 'left';
  }
  function position(v) { // 1：買い、-1：売り、0：決済
    const M = E.market; if (m.over || m.wait > 0 || !v === !m.pos) return;
    const now = m.price[m.i], st = $('.state'), got = m.pos * (now - m.entry);
    if (v) { m.entry = now; m.pl -= M.FEE; } m.pos = v; m.marks.push({ i: m.i, v });
    if (v) { const up = v > 0;  (up ? S.buy : S.sell)(); FX.flash(up ? '#c6f135' : '#ff8a7a'); st.textContent = up ? '▲ 買い中' : '▼ 売り中'; st.className = 'state ' + (up ? 'up' : 'down'); }
    else { const g = m.stake ? ' ' + sign(got / M.UNIT * m.stake) : ''; FX.burst((got >= 0 ? '利確' : '損切り') + g, got >= 0 ? 'up' : 'down'); S.close(); st.textContent = ''; st.className = 'state'; }
    FX.buzz(35); FX.pop(st, 1.12); marketDraw();
  }
  function marketEnd(t) { // 60秒の損益を出してから、最初に選んだ倍率を掛ける
    m.over = true; stop(); const idle = !m.marks.length, k = m.mult; if (idle) m.pl = -E.market.IDLE * E.market.UNIT; marketDraw(); const raw = Math.round(E.market.gain(m.pl) * m.stake), sum = raw * k; FX.burst(idle ? '売買なし' : t); S.close();
    later(1050, () => later(raw && k > 1 ? FX.times(sign(raw), k, sign(sum), sum > 0) : 250, () => { const n = m.marks.filter(x => x.v).length; finish(sum / m.stake, sum > 0 ? '勝ち' : sum < 0 ? '負け' : '変わらず', `<p>${m.play ? '' : `${sign(raw)} × ${k}倍`}${n ? `${m.play ? '' : '　'}${n}回　${Math.min(60, Math.round(m.t))}秒` : `${m.play ? '' : '　'}売買なし`}</p>`); }));
  }

  // ---- 五目ならべとグラビティ。盤は 0＝空き、1＝自分、2＝相手。レート戦は人どうし（match.js）、相手がいなければボット ----
  const DUEL = ['gomoku', 'gravity'], SEEK = 10, SEATS = { poker: 2, bomb: 2, blackjack: 4, daifugo: 4 }; // SEEK：相手を探す秒数
  // レートの近い人を探す画面（稲妻VS）。上が自分、下が相手。見つかるまでは、賭けていないので抜けても負けにならない
  function seek() {
    const me = m, k = m.game, g = data[k]; m.seek = true; let left = SEEK; const self = () => vsOne({ name: myName(), rate: g.rate }, P.rank(k, g.rate) + N.above(k));
    app.innerHTML = `<div class="vs"><div class="a"><div class="in">${self()}</div></div><div class="b"><div class="in"><p class="rk">?</p><p class="wait"><span>相手を探しています</span> <b class="num">${SEEK}</b></p></div></div><button class="bottom" data-a="unseek">やめる</button></div>`; live.textContent = '相手を探しています';
    N.count(k, g.rate).then(() => { if (m === me && $('.vs')) $('.vs .a .in').innerHTML = self(); }).catch(() => {});
    clock = setInterval(() => { left = Math.max(0, left - 1); $('.vs .wait .num').textContent = left; S.tick(); }, 1000);
    if (SEATS[k]) { pool(me).catch(() => null).then(ok => { if (m !== me || ok) return; if (Friend.room) Friend.leave(); versus(SEATS[k] > 2 ? rivals() : [m.foe], alone); }); return; }
    Match.find(k, { name: data.name, rate: g.rate, stake: m.stake }, SEEK * 1000, (t, v) => { if (m === me) boardNet(t, v); }).then(x => {
      if (m !== me) return; if (x) Object.assign(m, { net: true, stake: x.stake, foe: { id: -1, u: 1, name: esc(x.foe.name), rate: x.foe.rate }, turn: x.first ? 1 : 2 }); versus([m.foe], boardStart);
    });
  }
  const vsOne = (p, n) => `<p class="nm">${p.name}</p>${n <= TOP ? `<p class="rk">${num(n)}<small>位</small></p><p class="rt">レート ${num(p.rate)}</p>` : `<p class="rk no"><small>レート</small>${num(p.rate)}</p>`}`;
  // 相手の順位。自分より上の人数をもとに数える（自分より下なら自分の分を足し、上にいる本物の人は、その人自身を引く）。u があれば本物の人
  const foeRank = (k, p) => Math.max(1, P.rank(k, p.rate) + N.above(k) + (p.rate <= data[k].rate ? 1 : p.u ? -1 : 0));
  function versus(foes, then) { // 相手が決まった。「?」を相手の名前と順位に変え、少し見せてから始める
    const k = m.game, box = $('.vs .b .in'); stop(); $('.vs > .bottom').hidden = true; foes = foes.map(p => ({ ...p, n: foeRank(k, p) }));
    box.innerHTML = foes.length === 1 ? vsOne(foes[0], foes[0].n) : `<ul>${foes.map(p => `<li><span class="nm">${p.name}<small>レート ${num(p.rate)}</small></span>${p.n <= TOP ? `<b class="rk">${num(p.n)}<small>位</small></b>` : ''}</li>`).join('')}</ul>`; box.parentNode.classList.add('hit');
    const say = document.createElement('i'); say.innerHTML = `相手は${foes.map(p => p.name + (p.n <= TOP ? `、${p.n}位` : '')).join('。')}`; live.textContent = say.textContent; S.raise(); FX.buzz([30, 40, 30]); app.querySelectorAll('.vs .in').forEach(e => FX.shake(e)); later(1600, then);
  }
  function rivals() { const all = [m.foe]; while (all.length < 3) { const p = P.find(r, m.game, data[m.game].rate, m.foe.id); if (!all.some(x => x.id === p.id)) all.push(p); } return m.rivals = all; } // 4人のゲームの、ボットの相手3人
  async function pool(me) { // 2〜4人の部屋に入る。試合が始まると frGame が画面を切り替える。始まらなければ false（ボットと対戦）
    const k = me.game, need = SEATS[k], z = ms => new Promise(ok => setTimeout(ok, ms)), rate = data[k].rate; if (Friend.room) await Friend.leave(); if (m !== me) return true;
    const x = await Match.gather(k, { name: data.name || '名無し', rate, stake: me.stake }, SEEK * 1000, need, { ...D.ROOM, g: k }); if (m !== me) { if (x && Friend.room) Friend.leave(); return true; } if (!x) return false;
    me.found = true; $('.vs .wait span').textContent = '相手が見つかりました'; $('.vs .wait .num').hidden = true; if (!x.host) { await Friend.join(x.code, data.name || '名無し'); if (m !== me && !(m && m.rated)) { Friend.leave(); return true; } for (let i = 0; i < 40 && m === me && Friend.room; i++) await z(300); return m !== me; }
    const want = Object.keys(x.list), here = () => Friend.room ? Friend.people().filter(p => p.on && (p.u === Friend.uid() || x.list[p.u])) : []; for (let i = 0; i < 20 && m === me && here().length <= want.length; i++) await z(300); if (m !== me) { Friend.leave(); return true; }
    const all = here().filter(p => p.u !== Friend.uid()); if (!all.length) return false; const bots = []; while (bots.length < need - 1) { const p = P.find(r, k, rate, -1); if (!bots.some(q => q.name === p.name)) bots.push({ name: p.name, r: p.rate, id: p.id }); }
    await Friend.start(bots, { stake: Math.min(me.stake, ...all.map(p => x.list[p.u].stake)), rates: { [Friend.uid()]: rate, ...Object.fromEntries(all.map(p => [p.u, x.list[p.u].rate])) } }); for (let i = 0; i < 20 && m === me; i++) await z(300); return m !== me;
  }
  // 試合中に人が抜けたとき。2人のゲームは残った人の勝ち。4人のゲームは、抜けた席をボットが代わる。部屋の主が抜けたら引き分け（主は、次に開いたときに負けになる）
  const AWAY = 10000; let watch = null;
  function guard(host) {
    const me = m, two = m.foes.length === 1; clearInterval(watch); let since = 0; me.offAt = 0; me.backAt = 0;
    watch = setInterval(() => {
      if (m !== me || me.over || me.fixed && !me.watch) return clearInterval(watch); const R = Friend.room; if (!R || Friend.ended(me.friend.k)) return; const t = Date.now();
      if (R.online === false) { me.offAt = me.offAt || t; since = 0; if (t - me.offAt > (two || Friend.uid() === R.host ? AWAY : 30000)) me.watch ? roomGone() : roomEnd(-1, '通信が切れた'); return; } if (me.offAt) { me.offAt = 0; me.backAt = t; }
      const u = two ? me.foes[0].u : Friend.uid() === R.host ? null : R.host, p = u && R.guests[u]; if (!u || p && p.on) { since = 0; return; } since = since || t; if (!p || t - since > AWAY) roomGone();
    }, 500);
  }
  function roomGone() { // 相手（または部屋）がいなくなった。自分の通信が切れていた間のことなら、抜けたのは自分
    if (m && m.watch && !m.cut && !Friend.ended(m.friend.k)) { m.cut = true; FX.burst('部屋が切れた'); return later(1300, dfBack); }
    if (!m || !m.rated || m.fixed || m.done2 || Friend.ended(m.friend.k)) return; const mine = m.offAt || Date.now() - m.backAt < 5000; if (m.foes.length > 1) return roomEnd(0, '部屋が切れた'); roomEnd(mine ? -1 : 1, mine ? '通信が切れた' : '相手が抜けた');
  }
  function roomEnd(res, why) { // ポーカーで勝ったときは、降りたときと同じく、相手が出した分をもらう。 それまでの演出を止めて、結果を出す
    const old = m; m = { ...old, done2: true, over: true, friend: null, rated: true }; stop(); clearInterval(watch); const box = $('#acts'); if (box) box.innerHTML = ''; FX.burst(why, res > 0 ? 'up' : res < 0 ? 'down' : ''); later(1300, () => finish(res * (res > 0 && m.game === 'poker' ? m.put.bot : m.mult), res > 0 ? '勝ち' : res < 0 ? '負け' : '無効試合', `<p>${why}</p>`));
  }
  const dot = p => `<i class="st s${p}"></i>`;
  function boardStart() {
    const G = E[m.game], wide = m.game === 'gravity'; Object.assign(m, { b: G.fresh(), n: 0, sel: -1, mine: false, turn: m.turn || (r() < .5 ? 1 : 2) }); risk(); const first = m.turn === 1;
    const cells = m.b.map((_, i) => wide ? '<span class="hole"></span>' : `<button data-a="cell" data-v="${i}" tabindex="-1" aria-label="横${i % G.W + 1} 縦${Math.floor(i / G.W) + 1}"></button>`).join(''), cols = wide ? Array.from({ length: G.W }, (_, x) => `<button class="col" style="left:${x / G.W * 100}%" data-a="col" data-v="${x}" aria-label="${x + 1}列目に落とす"></button>`).join('') : '';
    app.innerHTML = `${bar(m.play ? '' : 'ルール')}<div class="table duel">${seat(0, m.foe.name, first ? '後手' : '先手', dot(2))}<div class="bd ${m.game}">${cells}${cols}</div>${seat(1, myName(), first ? '先手' : '後手', dot(1))}</div><div class="row bottom" id="acts"></div>`;
    boardActs(); later(500, () => { FX.burst(first ? '先手' : '後手', first ? 'up' : ''); live.textContent = first ? 'あなたが先手' : 'あなたが後手'; later(1000, boardTurn); });
  }
  const boardActs = () => acts(m.game === 'gomoku' ? '<button class="lime" id="put" data-a="set" aria-disabled="true">置く</button>' : '');
  function boardTurn() {
    if (m.late && !m.end) { const t = m.late; m.late = null; return boardNet(t); } // 相手を見せている間に、相手が抜けていた
    if (m.end) return; const mine = m.mine = m.turn === 1; $('.seat.me').classList.toggle('act', mine); $('.seat.foe').classList.toggle('act', !mine); $('.bd').classList.toggle('go1', mine); boardActs();
    if (mine) return timed(() => boardPick(m.sel >= 0 ? m.sel : E[m.game].act(r, m.b, 1, m.sk))); // 時間切れ：選んであればそこ、なければ同じくらいのレートのボットと同じ手
    if (m.net) return boardIn(); later(700 + r() * 900, () => boardPut(E[m.game].act(r, m.b, 2, m.sk)));
  }
  function boardSel(i) { // 五目：1回目で場所を選び、同じ場所をもう一度押すか「置く」で決める
    if (!m.mine || E.gomoku.cell(m.b, i) < 0) return; if (m.sel === i) return boardPick(i);
    const at = k => $(`.bd [data-v="${k}"]`); if (m.sel >= 0) at(m.sel).classList.remove('sel'); m.sel = i; at(i).classList.add('sel'); off($('#put'), false); S.tap();
  }
  function boardPick(v) { if (!m.mine || m.end || E[m.game].cell(m.b, v) < 0) return; if (m.net) Match.move(m.n, v); FX.buzz(25); boardPut(v); }
  function boardIn() { // 届いた相手の手を打つ。置けない手が届いたら、相手の反則で勝ち
    const x = m.inbox; if (!x || m.end || m.mine || m.turn !== 2 || x.n !== m.n || !$('.seat.foe.act')) return; m.inbox = null; if (E[m.game].cell(m.b, x.c) < 0) return boardEnd(1, '相手の反則'); boardPut(x.c);
  }
  function boardNet(t, v) { // match.js からの知らせ
    if (t === 'net') { const me = m; clearTimeout(m.cutAt); if (!v) m.cutAt = setTimeout(() => { if (m === me && !me.sure) boardEnd(-1, '通信が切れた'); }, 30000); }
    if (t === 'move') { m.inbox = v; if (m.b) boardIn(); } else if (m.end || !m.b) { if (t === 'won' || t === 'lost') m.late = t; }
    else if (t === 'won') boardEnd(1, '相手が抜けた'); else if (t === 'lost') boardEnd(-1, '通信が切れた');
    else if (t === 'net' || t === 'away') { m[t] = v; if (t === 'net') { m.net = true; m.cut = !v; } did('foe', m.cut ? '電波が切れています' : m.away ? '戻るのを待っています' : ''); }
  }
  function boardPut(v) {
    const G = E[m.game], i = G.cell(m.b, v), p = m.turn, drop = m.game === 'gravity', e = app.querySelectorAll(drop ? '.bd .hole' : '.bd [data-a="cell"]')[i]; if (i < 0) return; clearInterval(limit); m.mine = false; m.sel = -1; m.b[i] = p; m.n++;
    app.querySelectorAll('.bd .last, .bd .sel').forEach(x => x.classList.remove('last', 'sel')); e.innerHTML = dot(p); e.classList.add('last'); const row = Math.floor(i / G.W), ms = drop ? 140 + row * 45 : 0;
    if (drop) { FX.anim(e.firstChild, [{ transform: `translateY(${-(row + 1) * 100}%)` }, { transform: 'none' }], { duration: ms, easing: 'cubic-bezier(.5,0,1,.6)' }); later(ms, () => { S.thud(); if (p === 2) FX.buzz(15); }); } else { FX.pop(e.firstChild, 1.35); S.stone(); if (p === 2) FX.buzz(15); }
    if (!drop) e.setAttribute('aria-label', `${e.getAttribute('aria-label').replace(/　.*/, '')}　${p === 1 ? '自分' : '相手'}の石`); if (p === 2) live.textContent = drop ? `相手は${v + 1}列目` : `相手は横${i % G.W + 1} 縦${row + 1}`;
    const line = G.won(m.b, i), done = line || !m.b.includes(0); boardActs(); $('.bd').classList.remove('go1');
    if (!done) { m.turn = 3 - p; return later(ms + 250, boardTurn); }
    m.end = true; later(ms + 250, () => { if (line) { $('.bd').classList.add('done'); line.forEach((k, n) => later(n * 70, () => { const x = app.querySelectorAll(drop ? '.bd .hole' : '.bd [data-a="cell"]')[k]; x.classList.add('win'); FX.pop(x.firstChild, 1.25); })); S.raise(); FX.burst(drop ? '4つ並んだ' : '五目', p === 1 ? 'up' : 'down'); } else FX.burst('引き分け'); });
    const me = m; later(ms + 1900, () => (m.net && p === 1 ? Match.sent() : Promise.resolve(true)).then(ok => { // 自分の手で決まったときは、その手がサーバーに届いてから結果を出す
      if (m !== me || me.sure) return; me.sure = true; clearTimeout(me.cutAt); boardOver(ok ? line ? p === 1 ? 1 : -1 : 0 : -1, ok ? `${m.n}手` : '通信が切れた');
    }));
  }
  function boardEnd(res, why) {
    clearTimeout(m.cutAt); m.sure = true; m.end = true; m.mine = false; stop(); boardActs(); FX.burst(why, res > 0 ? 'up' : 'down'); later(1300, () => boardOver(res, why)); }
  function boardOver(res, note) { Match.quit(); finish(res, res > 0 ? '勝ち' : res < 0 ? '負け' : '引き分け', `<p>${note}</p>`); }

  // ---- 操作 ----
  app.addEventListener('click', e => {
    // ブラウザがボタンを取りこぼしても、押した位置にあるボタンを探して反応させる
    const b = e.target.closest('button[data-a]') || [...e.target.querySelectorAll('button[data-a]')].find(x => { const q = x.getBoundingClientRect(); return e.clientX >= q.left && e.clientX <= q.right && e.clientY >= q.top && e.clientY <= q.bottom; });
    if (!b || b.getAttribute('aria-disabled') === 'true') return; const a = b.dataset.a;
    if (!['raise', 'pass', 'pos', 'cell', 'col', 'set'].includes(a)) S.tap();
    if (a === 'home') { calm = false; home(); scrollTo(0, 0); } else if (a === 'rk') turnTo(b.dataset.g); else if (a === 'menu') menu(); else if (a === 'start') start(b.dataset.g);
    else if (a === 'friend') frOpen(); else if (a === 'key') keyIn(); else if (a === 'word') { const c = Friend.room.code; navigator.clipboard.writeText(c).then(() => { b.classList.add('ok'); live.textContent = 'コピーしました'; setTimeout(() => b.classList.remove('ok'), 1500); }, () => prompt('合言葉', c)); } else if (a === 'rules') frRules(); else if (a === 'frpick') frPick(b.dataset.g); else if (a === 'lobby') { if (Friend.room) frLobby(); else frOut(); }
    else if (a === 'frstart') { if (b.dataset.busy) return; const R = Friend.room; const n = R ? Friend.people().filter(p => p.on).length : 0, k = R && R.rule.g; if (R && (n > Friend.seats(k) || n < Friend.min(k) && ROOM[k])) { frLobby(); return FX.burst(n < Friend.min(k) ? `${Friend.min(k)}人から` : `${Friend.seats(k)}人まで`); } b.dataset.busy = 1; Friend.start([0, 1, 2].map(() => P.names()[Math.floor(Math.random() * P.N)])).catch(() => { delete b.dataset.busy; }); }
    else if (a === 'leave') { if (Friend.room && Friend.room.mine && !b.dataset.sure) { b.dataset.sure = 1; b.textContent = '部屋を終わる'; b.classList.add('sure'); return; } Friend.leave(); frOut(); }
    else if (a === 'invite') { const url = frLink(), done = () => { b.textContent = 'コピーしました'; setTimeout(() => { b.textContent = 'URLを送る'; }, 1800); }; if (navigator.share && matchMedia('(pointer: coarse)').matches) navigator.share({ title: 'ドキドキバトルアーケード', text: /^\d{6}$/.test(Friend.room.code) ? `一緒に遊ぼう。合言葉は ${Friend.room.code}` : '一緒に遊ぼう', url }).catch(() => {}); else navigator.clipboard.writeText(url).then(done, () => prompt('このURLを送ってください', url)); }
    else if (a === 'share') { if (last && !b.dataset.busy) { b.dataset.busy = 1; Plays.note('share'); Share.open(last).catch(() => {}).finally(() => { delete b.dataset.busy; }); } } else if (a === 'today') today(); else if (a === 'stamps') frStamps(b);
    else if (a === 'with') { friends(); scrollTo(0, 0); }
    else if (a === 'pick') choose(b.dataset.g); else if (a === 'rank') ranking(b.dataset.g);
    else if (a === 'bet') { data[b.dataset.g].bet = +b.dataset.i; save(); const c = b.closest('.bets'); c.querySelectorAll('[data-a="bet"]').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); }); }
    else if (a === 'watch') dfWatch(); else if (a === 'unwatch') dfBack();
    else if (!m) return; else if (a === 'help') help(); else if (m.party && a.startsWith('pt')) ptAct(a, b);
    else if (a === 'unseek') { m = null; Match.quit(); if (Friend.room) Friend.leave(); home(); } else if (a === 'cell') boardSel(+b.dataset.v); else if (a === 'col') boardPick(+b.dataset.v); else if (a === 'set') boardPick(m.sel);
    else if (['fold', 'call', 'raise', 'check'].includes(a)) { if (m.turn === 'me') { if (m.friend) { if (m.waiting) { acts(''); FX.buzz(30); Friend.move(m.friend.k, m.friend.n, a); } } else pokerAct(a); } }
    else if (['hit', 'stand'].includes(a)) bjAct(a);
    else if (a === 'card') dfPick(+b.dataset.c); else if (a === 'skip') { if (m.mine && D.legal(m.g, null)) dfPlay(null); } else if (a === 'put') { if (m.mine && D.legal(m.g, m.sel)) dfPlay(m.sel); } else if (a === 'num') dfNum(+b.dataset.v); else if (a === 'bomb') { if (m.mine && D.legal(m.g, m.nums)) dfPlay(m.nums); }
    else if (a === 'hilo') hiloPick(+b.dataset.v); else if (a === 'bank') { if (!m.busy && m.val > 1) hiloBank(); }
    else if (a === 'pass') { if (!m.over && m.turn === 'me' && m.held >= E.bomb.MIN) pass(); } else if (a === 'pos') position(+b.dataset.v); else if (a === 'cash' && !m.over && m.wait <= 0) marketEnd('確定');
  });
  addEventListener('keydown', e => {
    if (m && m.mine && !document.querySelector('dialog[open]')) { // 五目は矢印で選んで Enter、グラビティは 1〜7
      const g = E.gomoku, d = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
      if (m.game === 'gravity' && /^[1-7]$/.test(e.key) && !e.repeat) return boardPick(+e.key - 1);
      if (m.game === 'gomoku' && d) { e.preventDefault(); let x = m.sel < 0 ? 6 : m.sel % g.W, y = m.sel < 0 ? 6 : Math.floor(m.sel / g.W), first = m.sel < 0; do { if (!first) { x += d[0]; y += d[1]; } first = false; } while (x >= 0 && x < g.W && y >= 0 && y < g.H && m.b[y * g.W + x]); if (x >= 0 && x < g.W && y >= 0 && y < g.H) { boardSel(y * g.W + x); $('#put').focus(); } return; }
    }
    if (!m || e.repeat || document.querySelector('dialog[open]')) return; if (m.game === 'hilo') { const d = { ArrowUp: 1, ArrowDown: -1 }[e.key]; if (d) { e.preventDefault(); hiloPick(d); } } else if (m.game === 'market') { const d = { ArrowUp: 1, ArrowDown: -1, ArrowLeft: 0 }[e.key]; if (d !== undefined) { e.preventDefault(); position(d); } } else if (m.game === 'bomb' && e.code === 'Space' && $('#pass')) { e.preventDefault(); $('#pass').click(); } });
  N.onPull(quiet => { save(); if (!quiet && !m && !document.querySelector('dialog') && !$('.sheet')) at(); }, data); Login.check(signup);
  RateBots.on(redraw); home(); settle();
  addEventListener('storage', e => { // ほかのタブで記録が変わった
    if (e.key !== KEY && e.key !== null) return; if (localStorage.getItem(KEY) === null) { if (!m && app.className === 'home') location.reload(); return; } // ログアウトや登録の削除
    adopt(); redraw();
  });
  addEventListener('pageshow', e => { if (e.persisted && localStorage.getItem(KEY) !== null) { adopt(); redraw(); } }); document.addEventListener('visibilitychange', () => { if (old) redraw(); });
  const room = () => { const c = /^#room-([a-z0-9]{6})$/.exec(location.hash); if (c && !Friend.hosting && !(Friend.room && Friend.room.code === c[1])) { release(); Friend.leave(); frOpen(c[1]); } return !!c; }; addEventListener('hashchange', room); room(); if (!data.name) setTimeout(hello);
  const want = location.hash.slice(1); if (GAMES[want]) { history.replaceState(null, '', location.pathname + location.search); home(); choose(want); } else if (ROOM[want]) { history.replaceState(null, '', location.pathname + location.search); friends(); } // ルールのページの「遊ぶ」から来たとき
})();
