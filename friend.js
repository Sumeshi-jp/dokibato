// 友達と遊ぶ部屋（レートなし）。Firebase の Realtime Database で手の動きを伝え合う。決まりは database.rules.json
// 札を配って進めるのは、部屋を作った人の端末。友達には自分の手札だけが届く
const Friend = (function () {
  'use strict';
  const SDK = 'https://www.gstatic.com/firebasejs/13.5.1/firebase-database.js', URL_DB = 'https://rate-battle-default-rtdb.asia-southeast1.firebasedatabase.app';
  const D = RateEngine.daifugo, RKEY = 'rate-battle-rule', OLD = 'rate-battle-room', LIMIT = 25000, AWAY = 8000;
  let d = null, db = null, uid = '', s = null, T = null, tell = () => {};
  async function connect() { const [x, me] = await Promise.all([import(SDK), RateNet.account()]); d = x; uid = me.user.uid; db = db || d.getDatabase(me.app, URL_DB); d.goOnline(db); }
  const at = (p = '') => d.ref(db, `rooms/${s.code}${p && '/' + p}`), read = v => { try { return JSON.parse(v); } catch { return null; } };
  const newCode = () => [...crypto.getRandomValues(new Uint8Array(6))].map(v => 'abcdefghjkmnpqrstuvwxyz23456789'[v % 31]).join('');

  const clean = v => { const o = { joker: [0, 1, 2].includes(v && v.joker) ? v.joker : D.BASE.joker }; D.RULES.forEach(([k]) => { o[k] = v && k in v ? +!!v[k] : D.BASE[k]; }); return o; }; // 届いた設定は、知っている項目だけ使う
  async function make(name) {
    await connect(); const last = localStorage.getItem(OLD); s = { code: newCode(), name };
    if (last) d.remove(d.ref(db, 'rooms/' + last)).catch(() => {}); // 前に作った部屋を片づける
    await d.set(at(), { host: uid, at: d.serverTimestamp(), rule: JSON.stringify(clean(read(localStorage.getItem(RKEY)))) }); localStorage.setItem(OLD, s.code); await enter(); return s.code;
  }
  async function join(code, name) { await connect(); s = { code, name }; await enter(); }
  async function enter() {
    const me = s; Object.assign(s, { guests: {}, logs: {}, hand: null, game: null, rule: clean(null), moves: {}, off: [] });
    const host = (await d.get(at('host'))).val(); if (s !== me) return; if (!host) { s = null; d.goOffline(db); throw new Error('none'); }
    s.host = host; s.mine = host === uid; const was = (await d.get(at('guests/' + uid))).val(); if (s !== me) return;
    await d.set(at('guests/' + uid), { name: s.name, at: was ? was.at : d.serverTimestamp(), on: true });
    const on = (p, f) => s.off.push(d.onValue(at(p), v => s === me && f(v.val())));
    s.off.push(d.onValue(d.ref(db, '.info/connected'), v => { if (s !== me) return; s.online = v.val(); if (!s.online) return tell('room'); const g = at('guests/' + uid + '/on'); d.onDisconnect(g).set(false).then(() => s === me && d.set(g, true)).catch(() => {}); tell('room'); }));
    on('host', v => { if (!v) { close(); tell('closed'); } });
    s.off.push(d.onChildAdded(at('log'), v => { if (s !== me) return; const e = read(v.val()); if (!e) return; (s.logs[e.k] = s.logs[e.k] || {})[v.key] = e; tell('log'); }));
    on('hand/' + uid, v => { s.hand = read(v); ready(); });
    on('guests', v => { s.guests = v || {}; tell('room'); if (T) watch(); });
    on('rule', v => { s.rule = clean(read(v)); tell('rule'); });
    on('game', v => { s.game = read(v); ready(); });
    if (s.mine) { on('move', v => { s.moves = v || {}; if (T) watch(); }); await resume(); }
  }
  function ready() { const g = s.game; if (!g || s.shown === g.k) return; const seat = g.seats.findIndex(p => p.u === uid); if (seat >= 0 && (!s.hand || s.hand.k !== g.k)) return; s.shown = g.k; tell('game', { ...g, rule: clean(g.rule), me: seat, hand: seat >= 0 ? s.hand.h : null }); }
  function close() { if (!s) return; s.off.forEach(f => f()); s = null; if (T) clearTimeout(T.timer); T = null; }
  async function leave() { // 部屋を作った人が抜けると、部屋ごと終わる
    if (!s) return; const p = s.mine ? at() : at('guests/' + uid), g = s.mine ? null : at('guests/' + uid + '/on'); if (s.mine) localStorage.removeItem(OLD); close();
    try { if (g) await d.onDisconnect(g).cancel(); await d.remove(p); } catch { /* 切れていれば何もしない */ } if (!s) d.goOffline(db);
  }
  const people = () => Object.entries(s.guests).map(([u, p]) => ({ u, ...p })).sort((a, b) => (b.u === s.host) - (a.u === s.host) || a.at - b.at);

  // ---- ここから下は、部屋を作った人の端末だけで動く ----
  async function start(bots) {
    if (!s || !s.mine) return; const k = (s.game ? s.game.k : 0) + 1, old = T && T.g.over ? T : null, seats = people().filter(p => p.on).slice(0, 4).map(p => ({ u: p.u, name: p.name }));
    for (let i = 0; seats.length < 4; i++) seats.push(old && old.seats.filter(p => !p.u)[i] || { name: bots[i] });
    const top = old && old.seats[old.g.out[0]], champ = top ? seats.findIndex(p => top.u ? p.u === top.u : !p.u && p.name === top.name) : -1, g = D.start(Math.random, s.rule, champ); // 都落ち用に、前の大富豪を覚えておく
    const up = { log: null, move: null, hand: null, deal: JSON.stringify({ k, hands: g.hands, turn: g.turn }), game: JSON.stringify({ k, seats, rule: g.rule, champ, turn: g.turn, counts: g.hands.map(h => h.length) }) };
    const hand = {}; seats.forEach((p, i) => { if (p.u) hand[p.u] = JSON.stringify({ k, h: g.hands[i] }); }); up.hand = hand;
    if (T) clearTimeout(T.timer); s.moves = {}; T = { g, k, n: 0, seats, after: 1300 }; await d.update(at(), up); step();
  }
  async function resume() { // 読み込み直しても、続きから進められるようにする
    const me = s, room = (await d.get(at())).val(); if (s !== me || !room || !room.deal || !room.game) return; const deal = read(room.deal), game = read(room.game);
    const g = D.blank(deal.hands, deal.turn, clean(game.rule), game.champ); let n = 0;
    const log = room.log || {}; for (; log[n] && !g.over; n++) D.apply(g, read(log[n]).c); T = { g, k: deal.k, n, seats: game.seats, after: 1500 }; step();
  }
  const here = i => { const p = T.seats[i]; return p.u && s.guests[p.u] && s.guests[p.u].on; };
  function step() { const t = T; clearTimeout(t.timer); t.wait = 0; if (t.g.over) return; t.at = Date.now() + t.after; watch(); }
  function watch() { // 今の番の人の手を待つ。人がいない席はボットが代わる
    const t = T, g = t.g; if (g.over) return; clearTimeout(t.timer); const seat = g.turn, p = t.seats[seat], left = Math.max(0, t.at - Date.now()), run = (ms, f) => { t.timer = setTimeout(() => T === t && f(), ms); };
    if (!D.moves(g.hands[seat], g).length) return run(left + 500, () => commit(null, 1));
    const bot = () => commit(D.choose(Math.random, g, .6)); if (!p.u) return run(left + 450 + Math.random() * 450, bot);
    const v = read(s.moves[p.u]); if (v && v.k === t.k && v.n === t.n && (v.c ? v.c.every(c => g.hands[seat].includes(c)) && new Set(v.c).size === v.c.length && D.beats(v.c, g) : g.field)) return commit(v.c || null);
    const low = () => commit(g.field ? null : D.moves(g.hands[seat], g).filter(x => x.length === 1).sort((a, b) => (D.str(a[0]) - D.str(b[0])) * (D.way(g) ? -1 : 1))[0]);
    const gone = t.gone = t.gone || {}; if (here(seat)) { delete gone[p.u]; return run(Math.max(0, t.at + LIMIT + 2500 - Date.now()), low); }
    gone[p.u] = gone[p.u] || Date.now(); run(Math.max(left + 700, s.guests[p.u] ? gone[p.u] + AWAY - Date.now() : 0), bot); // 切れてすぐは戻るのを待つ。そのあとはボットがすぐ出す
  }
  function commit(cards, none = 0) {
    const t = T, g = t.g, e = { k: t.k, s: g.turn, c: cards }; if (none) e.p = 1; const ev = D.apply(g, cards); d.set(at('log/' + t.n), JSON.stringify(e)).catch(() => {}); t.n++;
    t.after = D.pause(ev, cards) + (ev.clear ? 600 : 0); step(); // 画面の動きが終わるのを待ってから次へ
  }

  return {
    make, join, leave, start, people, on: f => { tell = f; },
    log: (k, n) => s && s.logs[k] ? s.logs[k][n] : null, move: (k, n, c) => { if (s) d.set(at('move/' + uid), JSON.stringify({ k, n, c })).catch(() => {}); },
    setRule: (k, v) => { if (!s || !s.mine) return; s.rule = clean({ ...s.rule, [k]: v }); const j = JSON.stringify(s.rule); localStorage.setItem(RKEY, j); d.set(at('rule'), j).catch(() => {}); tell('rule'); },
    rename: name => { if (s) { s.name = name; d.set(at('guests/' + uid + '/name'), name).catch(() => {}); } },
    get room() { return s && { code: s.code, mine: s.mine, uid, host: s.host, guests: s.guests, online: s.online, rule: s.rule, game: s.game }; }
  };
})();
