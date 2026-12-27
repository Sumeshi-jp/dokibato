// 友達と遊ぶ部屋。レートは動かず、部屋の中だけの持ち分を賭ける。Firebase の Realtime Database で手の動きを伝え合う。決まりは database.rules.json
// 札を配って進めるのは、部屋を作った人の端末。友達には自分の手札だけが届く
const Friend = (function () {
  'use strict';
  const SDK = 'https://www.gstatic.com/firebasejs/13.5.1/firebase-database.js', URL_DB = 'https://rate-battle-default-rtdb.asia-southeast1.firebasedatabase.app';
  const D = RateEngine.daifugo, RKEY = 'rate-battle-rule3', OLD = 'rate-battle-room', AWAY = 8000;
  const START = 1000, STAKES = [60, 120, 300]; // 持ち分は部屋ごとに START から。賭けは、半分や3人の山分けでも割り切れる数にする
  const WORDS = ['ナイス', 'うまい', 'まじか', 'やられた', 'はやく', 'もう1回'];
  let d = null, db = null, uid = '', s = null, T = null, tell = () => {};
  async function connect() { const [x, me] = await Promise.all([import(SDK), RateNet.account()]); d = x; uid = me.user.uid; db = db || d.getDatabase(me.app, URL_DB); d.goOnline(db); }
  const at = (p = '') => d.ref(db, `rooms/${s.code}${p && '/' + p}`), read = v => { try { return JSON.parse(v); } catch { return null; } };
  const newCode = () => [...crypto.getRandomValues(new Uint8Array(6))].map(v => 'abcdefghjkmnpqrstuvwxyz23456789'[v % 31]).join('');

  const newPass = () => String(crypto.getRandomValues(new Uint32Array(1))[0] % 1e6).padStart(6, '0'); // 友達の部屋の番号は、そのまま合言葉になる数字6桁
  const clean = v => ({ g: v && Object.hasOwn(G, v.g) ? v.g : 'daifugo', b: v && STAKES[v.b] ? +v.b : 1, t: v && Party.TALK[v.t] ? +v.t : 1, ...D.clean(v) }), pack = v => ({ g: v.g, b: v.b, t: v.t, ...D.pack(v) }); // 届いた設定は、知っている項目だけ使う
  async function make(name, rule) { // rule があるとき（レート戦）は、保存してある部屋の設定を使わない
    await connect(); const last = localStorage.getItem(OLD); let code = rule ? newCode() : newPass(); for (let i = 0; !rule && i < 5 && (await d.get(d.ref(db, `rooms/${code}/host`))).exists(); i++) code = newPass(); s = { code, name }; // 使われている合言葉は避ける
    if (last) d.remove(d.ref(db, 'rooms/' + last)).catch(() => {}); // 前に作った部屋を片づける
    await d.set(at(), { host: uid, at: d.serverTimestamp(), rule: JSON.stringify(pack(clean(rule || read(localStorage.getItem(RKEY))))) }); localStorage.setItem(OLD, s.code); await enter(); return s.code;
  }
  async function join(code, name) { await connect(); s = { code, name }; await enter(); }
  async function enter() {
    const me = s; Object.assign(s, { guests: {}, logs: {}, hand: null, game: null, rule: clean(null), moves: {}, hold: new Set(), off: [], off1: {}, say: false, skew: 0 }); awake();
    const host = (await d.get(at('host'))).val(); if (s !== me) return; if (!host) { s = null; d.goOffline(db); throw new Error('none'); }
    s.host = host; s.mine = host === uid; const was = (await d.get(at('guests/' + uid))).val(); if (s !== me) return;
    await d.set(at('guests/' + uid), { name: s.name, at: was ? was.at : d.serverTimestamp(), on: true });
    const on = (p, f) => s.off.push(d.onValue(at(p), v => s === me && f(v.val())));
    s.off.push(d.onValue(d.ref(db, '.info/connected'), v => { if (s !== me) return; s.online = v.val(); if (!s.online) return tell('room'); if (s.mine) fresh(); const g = at('guests/' + uid + '/on'); d.onDisconnect(g).set(false).then(() => s === me && d.set(g, true)).catch(() => {}); tell('room'); }));
    on('host', v => { if (!v) { close(); tell('closed'); idle(); } });
    s.off.push(d.onChildAdded(at('log'), v => { if (s !== me) return; const e = read(v.val()); if (!e || me.hold.has(e.k + '/' + v.key)) return; (s.logs[e.k] = s.logs[e.k] || {})[v.key] = e; tell('log'); if (e.z) bye(me); }));
    s.off.push(d.onValue(d.ref(db, '.info/serverTimeOffset'), v => { me.skew = v.val() || 0; }));
    const said = v => { const x = v.val(), p = me.guests[v.key]; if (s === me && v.key !== uid && p && x && WORDS[x.i] && Math.abs(Date.now() + me.skew - x.at) < 8000) tell('say', { name: p.name, i: x.i, u: v.key }); }; // 入る前の古いスタンプは出さない
    s.off.push(d.onChildAdded(at('say'), said, () => {}), d.onChildChanged(at('say'), said, () => {})); d.get(at('say')).then(() => { if (s === me) { me.say = true; tell('room'); } }).catch(() => {}); // 決まりがまだ反映されていない間は、ボタンを出さない
    on('hand/' + uid, v => { s.hand = read(v); ready(); tell('log'); });
    on('guests', v => { s.guests = v || {}; for (const [u, p] of Object.entries(s.guests)) if (p.on) delete me.off1[u]; else me.off1[u] = me.off1[u] || Date.now(); const mine = s.guests[uid]; if (mine && !mine.on && s.online) d.set(at('guests/' + uid + '/on'), true).catch(() => {}); /* 前のつなぎの後始末が遅れて届くと、いるのに「いない」になる。自分で戻す */ tell('room'); if (T) watch(); });
    on('rule', v => { s.rule = clean(read(v)); tell('rule'); });
    on('game', v => { s.game = unfold(read(v)); ready(); if (s && s.game && s.game.bank) tell('room'); });
    if (s.mine) { on('move', v => { s.moves = v || {}; s.heard = true; if (T) watch(); }); await resume(); }
  }
  // スマホが自動で眠ると通信が切れ、部屋の主なら全員が止まる。部屋にいる間は画面を眠らせない。使えないブラウザでは何もしない
  let lock = null, hid = 0, nap = 0; const loose = () => s && !Match.busy && !(s.game && s.game.st); // レート戦の部屋は、切れたときの決まりが別なので触らない
  function awake() { if (!s || lock || typeof document === 'undefined' || document.hidden || !navigator.wakeLock) return; lock = navigator.wakeLock.request('screen').then(l => { l.addEventListener('release', () => { lock = null; }); if (!s) l.release(); else lock = l; }).catch(() => { lock = null; }); }
  const sleepy = () => { if (lock && lock.release) lock.release().catch(() => {}); };
  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('pointerup', awake);
    document.addEventListener('visibilitychange', () => { clearTimeout(nap); if (document.hidden) { hid = Date.now(); if (loose() && !s.mine && matchMedia('(pointer: coarse)').matches) nap = setTimeout(() => { if (document.hidden && loose()) d.goOffline(db); }, 3000); return; } awake(); if (loose() && hid && Date.now() - hid > 3000) { d.goOffline(db); d.goOnline(db); } hid = 0; }); // 戻ったときは、切れているのに気づかないつなぎを待たず、すぐつなぎ直す
  }
  if (typeof addEventListener === 'function') addEventListener('pagehide', () => { if (loose()) d.goOffline(db); }); // ページを閉じた人が、いつまでも部屋に残らないように
  if (typeof addEventListener === 'function') addEventListener('pageshow', e => { if (e.persisted && loose()) d.goOnline(db); });
  function fresh() { const me = s; me.heard = false; d.get(at('move')).then(v => { if (s !== me) return; me.moves = v.val() || {}; me.heard = true; if (T) watch(); }).catch(() => { if (s === me) setTimeout(() => s === me && !me.heard && s.online !== false && fresh(), 1500); }); } // 部屋の主が戻ったとき、留守の間に届いた票を読んでから先へ進む
  const unfold = x => { if (x && Array.isArray(x.sq)) x.seats = x.sq.map(([u, name]) => ({ u, name })); return x; }; // 大人数のゲームは、文字数の決まりに収まるよう席を短い形で送る
  function ready() { const g = s.game; if (!g || s.shown === g.k) return; const seat = g.seats.findIndex(p => p.u === uid); if (seat >= 0 && (!s.hand || s.hand.k !== g.k)) return; s.shown = g.k; tell('game', { ...g, g: Object.hasOwn(G, g.g) ? g.g : 'daifugo', rule: clean(g.rule), me: seat, hand: seat >= 0 ? s.hand.h : null, got: seat >= 0 && s.hand.s || null }); }
  let past = null; // 部屋が閉じても、最後まで届いていた試合は結果まで見られるように残す
  function close() { if (!s) return; past = { logs: s.logs, hand: s.hand }; s.off.forEach(f => f()); s = null; sleepy(); if (T) clearTimeout(T.timer); T = null; }
  async function leave() { // 部屋を作った人が抜けると、部屋ごと終わる
    if (!s) return; const p = s.mine ? at() : at('guests/' + uid), g = s.mine ? null : at('guests/' + uid + '/on'); if (s.mine) localStorage.removeItem(OLD); close();
    try { if (g) await d.onDisconnect(g).cancel(); await d.remove(p); } catch { /* 切れていれば何もしない */ } idle();
  }
  const idle = () => { if (!s && !Match.busy) d.goOffline(db); }; // どの部屋も使っていなければ、つなぐのをやめる
  const others = () => people().some(p => p.on && p.u !== uid);
  function bye(me) { if (me.stay) setTimeout(() => { if (s === me) leave(); }, 3000); } // 最後の手がみんなに届くのを待ってから片づける
  function stay(k) { if (!s) return; s.stay = true; if (Object.values(s.logs[k] || {}).some(e => e.z)) bye(s); } // 自分の結果が出たあとも、試合が終わるまで部屋に残る
  const people = () => Object.entries(s.guests).map(([u, p]) => ({ u, ...p })).sort((a, b) => (b.u === s.host) - (a.u === s.host) || a.at - b.at);

  // ---- 引き継ぎコード。メールもログインも使わない。24時間以内に1回だけ使える ----
  const CKEY = 'rate-battle-carry', carry = c => d.ref(db, 'carry/' + c);
  async function carryOut(v) { // 記録を預けて、12文字のコードを返す
    await connect(); const last = localStorage.getItem(CKEY), c = newCode() + newCode();
    try { if (last) await d.remove(carry(last)).catch(() => {}); await d.set(carry(c), { v: JSON.stringify(v), at: d.serverTimestamp() }); localStorage.setItem(CKEY, c); return c; } finally { idle(); }
  }
  async function carryIn(c) { // コードの記録を受け取る。なければ null。done を呼ぶとコードは使えなくなる
    await connect(); try { const x = (await d.get(carry(c)).catch(e => { if (/permission/i.test(e.message)) return null; throw e; })); return x && x.exists() ? read(x.val().v) : null; } finally { idle(); }
  }
  async function carryDone(c) { await connect(); try { await d.remove(carry(c)); } finally { idle(); } }

  // ---- ゲームごとの進め方（部屋を作った人の端末で使う）。seats＝人数、sec＝制限時間 ----
  // pay は、終わったときの席 i の増減（賭けの何倍か）。友達の部屋の持ち分に使う
  // apply は { after: 次の番までのミリ秒, x: 全員に見せるもの, draw: 札を引いた席 } を返す
  const O = RateEngine.poker, J = RateEngine.blackjack, B = RateEngine.bomb, rnd = Math.random; let SK = .6; // SK：代わりに打つボットの強さ。レート戦では、その席のレートで決まる
  const bjAll = (g, i) => g.field.concat(g.hands[i]), pkUp = g => g.raises < 2 && Math.max(...g.put) < O.MAX;
  const G = {
    daifugo: {
      seats: 4, sec: 25, first: 1300, think: () => 450 + rnd() * 450,
      // 配った札の控え（hands）は写しにする。同じ配列だと、試合が進むと控えまで変わり、読み込み直したときに手札が壊れる
      deal(rule, champ, last) { const g = D.start(rnd, rule, champ, last); return [g, { hands: g.hands.slice(), turn: g.turn }, { rule: pack(rule), champ, turn: g.turn, counts: g.hands.map(h => h.length) }]; },
      load: (deal, game) => D.blank(deal.hands.slice(), deal.turn, clean(game.rule), game.champ),
      auto: g => g.wait || D.moves(g.hands[g.turn], g).length ? undefined : null,
      ok: (g, c) => D.legal(g, c), bot: g => D.choose(rnd, g, SK), late: g => D.late(g),
      pay: (g, i) => D.PAY[g.out.includes(i) ? g.out.indexOf(i) : 3 - g.low.indexOf(i)],
      apply(g, c) { // 7渡しの札は、渡した人ともらった人だけに届ける
        const w = g.wait, s = g.turn, ev = D.apply(g, c), x = {}; if (ev.q) x.q = ev.q; if (ev.lost) x.b = ev.lost;
        return { after: D.pause(ev, c) + (ev.clear ? 600 : 0), x, priv: w && w.t === 'give' ? [s, w.to] : null };
      }
    },
    blackjack: { // 21以上になったら自動で「止めた」にする。ほかの人には、バーストしたことがわからない
      seats: 4, sec: 20, first: 1900, think: () => 700 + rnd() * 700,
      deal() { const deck = J.deck(rnd), field = [deck.pop()], hands = [0, 1, 2, 3].map(() => [deck.pop()]), turn = Math.floor(rnd() * 4), a = { deck, field, hands, turn }; return [this.load(a), a, { field, turn }]; },
      load: a => ({ deck: a.deck.slice(), field: a.field, hands: a.hands.map(h => h.slice()), done: [false, false, false, false], turn: a.turn, over: false }),
      auto: g => J.total(bjAll(g, g.turn)).n >= 21 ? 'stand' : undefined,
      ok: (g, c) => c === 'hit' || c === 'stand', bot: g => J.wants(rnd, bjAll(g, g.turn), SK) ? 'hit' : 'stand', late: () => 'stand',
      pay: (g, i) => J.share(J.winners(g.hands.map((_, k) => bjAll(g, k))), i, 4),
      apply(g, c) {
        const s = g.turn; if (c === 'hit') g.hands[s].push(g.deck.pop()); else g.done[s] = true; if (g.done.every(Boolean)) { g.over = true; return { after: 0, x: { h: g.hands } }; }
        do g.turn = (g.turn + 1) % 4; while (g.done[g.turn]); return { after: c === 'hit' ? 1000 : 600, draw: c === 'hit' ? s : -1 };
      }
    },
    bomb: { // 持っていた秒数を、渡した人の端末が送る。通信の遅れは、どちらの秒数にも入らない。爆発の時刻は、部屋の主の端末だけが知っている
      seats: 2, first: 2500, think: () => 0, auto: () => undefined,
      deal() { const a = { fuse: B.fuse(rnd), turn: Math.floor(rnd() * 2), hands: [[], []] }; return [this.load(a), a, { turn: a.turn }]; },
      load: a => ({ fuse: a.fuse, turn: a.turn, hands: a.hands, t: 0, sum: [0, 0], over: false }),
      due: g => Math.min(g.fuse - g.t, B.GOAL - g.sum[g.turn]), // この番が、渡さないまま終わるまでの秒数
      ok: (g, c) => Number.isFinite(c) && c >= B.MIN - .05 && c <= 20,
      apply(g, c) { const end = this.due(g); if (c === null || c >= end) { g.over = true; return { after: 0, x: { f: g.fuse } }; } g.t += c; g.sum[g.turn] += c; g.turn = 1 - g.turn; return { after: 0 }; }
    },
    poker: {
      seats: 2, sec: 25, first: 1900, think: () => 900 + rnd() * 1300,
      deal() { const c = O.deal(rnd), turn = Math.floor(rnd() * 2), a = { hands: [c.me, c.bot], board: c.board, turn, style: Math.floor(rnd() * 4) }; return [this.load(a), a, { turn }]; },
      load: a => ({ hands: a.hands, board: a.board, style: O.STYLES[a.style], first: a.turn, turn: a.turn, st: 0, put: [1, 1], bets: [0, 0], checks: 0, raises: 0, over: false }),
      auto: () => undefined,
      ok(g, c) { const need = g.put[1 - g.turn] > g.put[g.turn]; return c === 'raise' ? pkUp(g) : need ? c === 'call' || c === 'fold' : c === 'check'; },
      bot(g) { const s = g.turn, p = O.winProb(rnd, g.hands[s], g.board.slice(0, O.OPEN[g.st]), g.bets[1 - s]); return O.act(rnd, p, g.put[s], g.put[1 - s], pkUp(g), g.style, SK); },
      late: g => g.put[1 - g.turn] > g.put[g.turn] ? 'fold' : 'check',
      pay(g, i) { if (g.fold !== undefined) return (i === g.fold ? -1 : 1) * g.put[g.fold]; const v = g.hands.map(h => O.explain(h.concat(g.board)).score); return Math.sign(v[i] - v[1 - i]) * g.put[i]; },
      apply(g, c) { // 賭けの番が終わったら、次に開く場の札を一緒に送る。勝負が決まったら2人の手札も送る
        const s = g.turn, f = 1 - s, x = {}; let after = 900;
        if (c === 'fold') { g.over = true; g.fold = s; x.h = g.hands; return { after, x }; }
        if (c === 'raise') { g.put[s] = g.put[f] + 1; g.bets[s]++; g.raises++; g.turn = f; return { after }; }
        if (c === 'call') g.put[s] = g.put[f]; else if (++g.checks < 2) { g.turn = f; return { after }; }
        const b = []; do { if (g.st === 3) { g.over = true; x.h = g.hands; break; } g.st++; const n = g.board.slice(O.OPEN[g.st - 1], O.OPEN[g.st]); b.push(...n); after += 750 + n.length * 180; } while (Math.min(...g.put) >= O.MAX);
        if (b.length) x.b = b; g.turn = g.first; g.checks = g.raises = 0; return { after, x };
      }
    },
    secret: { party: true, seats: Party.secret.max, min: Party.secret.min }, wolf: { party: true, seats: Party.wolf.max, min: Party.wolf.min } // 大人数のゲーム。進め方は party.js、下の startParty と drive で動かす
  };

  // ---- ここから下は、部屋を作った人の端末だけで動く ----
  async function start(bots, rated) { // rated（レート戦）：{ stake, rates: { 人: レート } }。bots は { name, r, id }
    if (!s || !s.mine) return; const name = s.rule.g, A = G[name], here = people().filter(p => p.on); if (A.party) return startParty(name); if (here.length > A.seats && A.seats === 2) return;
    const k = (s.game ? s.game.k : 0) + 1, old = T && T.g.over ? T : null, seats = here.slice(0, A.seats).map(p => ({ u: p.u, name: p.name, ...(rated ? { r: rated.rates[p.u] } : { c: chips(p.u) }) }));
    for (let i = 0; seats.length < A.seats; i++) seats.push(old && old.seats.filter(p => !p.u)[i] || (rated ? bots[i] : { name: bots[i] }));
    const top = old && old.name === 'daifugo' && name === 'daifugo' && old.seats[old.g.out[0]], champ = top ? seats.findIndex(p => top.u ? p.u === top.u : !p.u && p.name === top.name) : -1; // 都落ち用に、前の大富豪を覚えておく
    const last = top ? old.g.out.map(i => seats.findIndex(p => old.seats[i].u ? p.u === old.seats[i].u : !p.u && p.name === old.seats[i].name)) : null; // カード交換用に、前の順位を今の席に直す。人が入れ替わっていたら交換しない
    const [g, deal, open] = A.deal(s.rule, champ, last && !last.includes(-1) ? last : null), hand = {}; seats.forEach((p, i) => { if (p.u) hand[p.u] = JSON.stringify({ k, h: g.hands[i], ...(g.got ? { s: g.got[i] } : {}) }); });
    const up = { log: null, move: null, hand, deal: JSON.stringify({ k, ...deal }), game: JSON.stringify({ k, g: name, seats, ...(rated ? { st: rated.stake } : { bt: STAKES[s.rule.b], bank: s.game && s.game.bank || {} }), ...open }) };
    if (T) clearTimeout(T.timer); s.moves = {}; T = { name, g, k, n: 0, seats, rated: !!rated, after: A.first + (name === 'daifugo' ? g.got ? 1800 : 600 : 0), first: g.hands.map(h => h.slice()), deal, a: {} }; await d.update(at(), up); step();
  }
  async function resume() { // 読み込み直しても、続きから進められるようにする
    const me = s, room = (await d.get(at())).val(); if (s !== me || !room || !room.deal || !room.game) return; const deal = read(room.deal), game = unfold(read(room.game)), A = G[game.g];
    if (A && A.party) { const P = Party[game.g], g = P.load(game.seats.length, game.e), log = room.log || {}; let n = 0; for (; log[n] && !g.over; n++) P.apply(g, read(log[n])); T = { party: true, name: game.g, g, k: deal.k, n, seats: game.seats, deal: deal.d, gone: {} }; return drive(); }
    const g = A.load(deal, game), log = room.log || {}, a = deal.a || {}; let n = 0; for (; log[n] && !g.over; n++) A.apply(g, a[n] ? a[n].c : read(log[n]).c); T = { name: game.g, g, k: deal.k, n, seats: game.seats, rated: !!game.st, after: 1500, first: deal.hands, deal, a }; step();
  }
  // ---- 大人数のゲーム。順番はなく、全員がいつでも送れる。届いたものを見て、起きたことを1つずつ記録に足す ----
  const now = () => Date.now() + (s ? s.skew : 0), USED = 'rate-battle-used'; // now＝サーバーの時刻。残り時間を全員でそろえる
  async function startParty(name) {
    const P = Party[name], here = people().filter(p => p.on || Date.now() - (s.off1[p.u] || 0) < 3000).slice(0, P.max); if (here.filter(p => p.on).length < P.min) return; /* 始まる瞬間だけ切れていた人も席に入れる。長く待つと、抜けた人まで席に入る */ let used = {}; try { used = read(localStorage.getItem(USED)) || {}; } catch { /* 読めなければ気にしない */ }
    const skip = (Array.isArray(used[name]) ? used[name] : []).slice(-Math.floor(P.count * .7)), { id, d: secret, hands } = P.deal(rnd, here.length, skip), k = (s.game ? s.game.k : 0) + 1, e = name === 'wolf' ? now() + 3000 + Party.TALK[s.rule.t] * 60000 : 0, g = P.load(here.length, e), hand = {}; here.forEach((p, i) => { hand[p.u] = JSON.stringify({ k, h: hands[i] }); });
    try { localStorage.setItem(USED, JSON.stringify({ ...used, [name]: [...skip, id] })); } catch { /* 保存できなくても遊べる */ }
    if (T) clearTimeout(T.timer); s.moves = {}; T = { party: true, name, g, k, n: 0, seats: here.map(p => ({ u: p.u, name: p.name })), deal: secret, gone: {} };
    await d.update(at(), { log: null, move: null, hand, deal: JSON.stringify({ k, d: secret }), game: JSON.stringify({ k, g: name, sq: here.map(p => [p.u, p.name]), e, bank: s.game && s.game.bank || {} }) }); if (s) drive();
  }
  function drive() { // 時間切れと、切れた人が戻らないことを見るため、1秒ごとにも確かめる
    const t = T; if (!t || !s) return; clearTimeout(t.timer); if (t.g.over) return; const gap = Date.now() - (t.beat || Date.now()); t.beat = Date.now(); if (gap > 5000 && s.heard) { fresh(); t.timer = setTimeout(() => T === t && drive(), 1000); return; } const P = Party[t.name], u = i => t.seats[i].u;
    const io = { host: t.seats.findIndex(p => p.u === uid), now: now(), move: i => { const v = read(s.moves[u(i)]); return v && v.k === t.k && v.c && typeof v.c === 'object' ? v.c : null; }, here: i => { const p = s.guests[u(i)]; if (p && p.on) { delete t.gone[i]; return true; } t.gone[i] = t.gone[i] || Date.now(); return !!p && Date.now() - t.gone[i] < AWAY; } };
    for (let e; s.heard && s.online !== false && (e = P.next(t.g, t.deal, io));) { P.apply(t.g, e); d.update(at(), { ['log/' + t.n++]: JSON.stringify({ k: t.k, ...e }) }).catch(() => {}); if (T !== t || !s) return; }
    if (!t.g.over) t.timer = setTimeout(() => T === t && drive(), 1000);
  }
  const chips = u => { const b = s && s.game && s.game.bank, v = b && Object.hasOwn(b, u) ? Math.trunc(+b[u]) : NaN; return Number.isFinite(v) ? v : START; }; // その人の持ち分
  function settle(t, game) { // 試合のあとの全員の持ち分。ボットの分は数えない。今回いなかった人の分も残す（文字数の決まりがあるので8人まで）
    const now = t.seats.flatMap((p, i) => p.u ? [[p.u, chips(p.u) + Math.round(G[t.name].pay(t.g, i) * game.bt)]] : []), rest = Object.entries(game.bank || {}).filter(([u]) => !now.some(x => x[0] === u));
    return Object.fromEntries([...now, ...rest].slice(0, 8));
  }
  const here = i => { const p = T.seats[i]; return p.u && s.guests[p.u] && s.guests[p.u].on; };
  function step() { const t = T; clearTimeout(t.timer); if (t.g.over) return; t.at = Date.now() + t.after; watch(); }
  function watch() { // 今の番の人の手を待つ。人がいない席はボットが代わる
    if (T.party) return drive(); const t = T, g = t.g, A = G[t.name]; if (g.over) return; clearTimeout(t.timer); const p = t.seats[g.turn], left = Math.max(0, t.at - Date.now()), run = (ms, f) => { t.timer = setTimeout(() => T === t && f(), ms); };
    if (A.due) { // 爆弾：遅れて届く分を少し待ってから、時間切れにする
      const v = p.u && read(s.moves[p.u]); if (v && v.k === t.k && v.n === t.n && A.ok(g, v.c)) return commit(Math.max(v.c, (Date.now() - t.at) / 1000 - 2.5)); return run(left + (Date.now() > t.at ? t.at - Date.now() : 0) + A.due(g) * 1000 + 700, () => commit(null));
    }
    SK = p.r === undefined ? .6 : RateEngine.skill(p.r); const auto = A.auto(g); if (auto !== undefined) return run(left + (t.name === 'daifugo' ? 500 : A.think()), () => commit(auto, 1));
    const bot = () => commit(A.bot(g)); if (!p.u) return run(left + A.think(), bot);
    const v = read(s.moves[p.u]); if (v && v.k === t.k && v.n === t.n && A.ok(g, v.c)) return commit(v.c || null);
    const gone = t.gone = t.gone || {}; if (here(g.turn)) { delete gone[p.u]; return run(Math.max(0, t.at + A.sec * 1000 + 2500 - Date.now()), () => commit(A.late(g))); }
    gone[p.u] = gone[p.u] || Date.now(); run(Math.max(left + 700, s.guests[p.u] ? gone[p.u] + AWAY - Date.now() : 0), bot); // 切れてすぐは戻るのを待つ。そのあとはボットがすぐ出す
  }
  function commit(c, none = 0) {
    const t = T, g = t.g, e = { k: t.k, s: g.turn, c }; if (none) e.p = 1; const o = G[t.name].apply(g, c), up = {}, p = t.seats[o.draw]; Object.assign(e, o.x); if (g.over) e.z = 1; // z：これが最後の手
    if (g.over && s.game && s.game.k === t.k && s.game.bt) up.game = JSON.stringify({ ...s.game, bank: settle(t, s.game) }); // 持ち分の精算は、最後の手と一緒に送る
    up['log/' + t.n] = JSON.stringify(e); if (p && p.u) up['hand/' + p.u] = JSON.stringify({ k: t.k, h: g.hands[o.draw] }); // 引いた札は、本人にだけ届く
    if (o.priv) { // 誰が何枚渡したかだけを全員に見せる。中身は2人の手札と、部屋の主の控えに書く
      e.c = c.length; up['log/' + t.n] = JSON.stringify(e); t.a[t.n] = { p: o.priv, c }; up.deal = JSON.stringify({ k: t.k, ...t.deal, a: t.a });
      for (const i of o.priv) if (t.seats[i].u) { const l = Object.entries(t.a).filter(([, v]) => v.p.includes(i)).map(([n, v]) => [n, v.c]); let j; do j = JSON.stringify({ k: t.k, h: t.first[i], a: Object.fromEntries(l) }); while (j.length > 290 && l.shift()); up['hand/' + t.seats[i].u] = j; }
    }
    const me = s, n = t.n, key = t.k + '/' + n; if (t.rated) me.hold.add(key); const sent = d.update(at(), up); // レート戦では、サーバーに届いてから自分の画面に出す。通信を切った進行役だけが先に進んで勝つのを防ぐ
    if (t.rated && e.z && me.game && me.game.st) { const list = t.seats.flatMap((p, i) => { if (p.u || !Number.isInteger(p.id)) return []; const v = G[t.name].pay(g, i); return [[p.id, v * me.game.st, Math.sign(v)]]; }); sent.then(() => RateBots.report(t.name, list)).catch(() => {}); } // 人と同じ部屋で戦ったボットの分。最後の手が届いてから、進行役が1回だけ記録する
    if (t.rated) sent.then(() => { me.hold.delete(key); (me.logs[t.k] = me.logs[t.k] || {})[n] = read(up['log/' + n]); if (s === me) tell('log'); if (e.z) bye(me); }).catch(() => {}); else sent.catch(() => {});
    t.n++; t.after = o.after; step(); // 画面の動きが終わるのを待ってから次へ
  }

  return {
    WORDS, say: i => { if (!s || !s.say || Date.now() - (s.last || 0) < 1200) return; s.last = Date.now(); const me = s; d.set(at('say/' + uid), { i, at: d.serverTimestamp() }).then(() => { if (s === me) tell('say', { name: me.name, i, me: true }); }, () => { me.say = false; if (s === me) tell('room'); }); },
    carryOut, carryIn, carryDone, make, join, leave, stay, start, people, chips, START, STAKES, uid: () => uid, on: f => { tell = f; },
    seats: g => G[g].seats, min: g => G[g].min || 2, now, given: (k, n) => { const x = s || past; return x && x.hand && x.hand.k === k && x.hand.a ? x.hand.a[n] : undefined; }, hand: k => { const x = s || past; return x && x.hand && x.hand.k === k ? x.hand.h : []; },
    log: (k, n) => { const x = s || past; return x && x.logs[k] ? x.logs[k][n] : null; }, ended: k => { const x = s || past; return !!x && Object.values(x.logs[k] || {}).some(e => e.z); }, move: (k, n, c) => { if (s) d.set(at('move/' + uid), JSON.stringify({ k, n, c })).catch(() => {}); },
    setRule: (k, v) => { if (!s || !s.mine) return; s.rule = clean({ ...s.rule, [k]: v }); const j = JSON.stringify(pack(s.rule)); localStorage.setItem(RKEY, j); d.set(at('rule'), j).catch(() => {}); tell('rule'); },
    party: c => s && s.game ? d.set(at('move/' + uid), JSON.stringify({ k: s.game.k, c })) : Promise.resolve(), // 大人数のゲームで、自分の今の状態をまるごと送る
    rename: name => { if (s) { s.name = name; d.set(at('guests/' + uid + '/name'), name).catch(() => {}); } },
    get hosting() { const g = s && s.mine && s.game; return !!g && !!g.st && others() && !Object.values(s.logs[g.k] || {}).some(e => e.z); }, // レート戦の進行役で、まだ終わっておらず、ほかの人もいる
    get room() { return s && { code: s.code, mine: s.mine, uid, host: s.host, guests: s.guests, online: s.online, say: s.say, rule: s.rule, game: s.game }; }
  };
})();
