// レート戦で、レートの近い人どうしをつなぐ。Firebase の Realtime Database を使う。決まりは database.rules.json
// queue/ゲーム/人：相手を待っている人　match/対戦：1試合。最後の1手（mv）だけを置き、交互に書きかえる
// 盤がすべて見えるゲーム用。届いた手が正しいかは、受け取った端末が確かめる
const Match = (function () {
  'use strict';
  const SDK = 'https://www.gstatic.com/firebasejs/13.5.1/firebase-database.js', URL_DB = 'https://rate-battle-default-rtdb.asia-southeast1.firebasedatabase.app';
  const AWAY = 9000, IDLE = 40000, SHOW = 6000; // 切れてから、手が止まってから、画面に来ないときに待つ時間（ミリ秒）
  let d = null, db = null, uid = '', s = null, skew = 0;
  const now = () => Date.now() + skew, ref = p => d.ref(db, p), wait = ms => new Promise(ok => setTimeout(ok, ms));
  async function connect() {
    const [x, me] = await Promise.all([import(SDK), RateNet.account()]); d = x; uid = me.user.uid; if (!db) { db = d.getDatabase(me.app, URL_DB); d.onValue(ref('.info/serverTimeOffset'), v => { skew = v.val() || 0; }); } d.goOnline(db);
  }
  function close(me = s) { if (!me) return; me.off.forEach(f => f()); me.off = []; clearInterval(me.timer); if (s === me) s = null; }
  const int = v => Number.isFinite(v) ? Math.trunc(v) : 0;

  // 相手を探す。見つかれば { first, stake, foe: { name, rate } }、ms ミリ秒たっても見つからなければ null（ボットが相手をする）
  async function find(game, who, ms, tell) {
    quit(); const me = s = { game, off: [], tell, id: null }, t0 = Date.now(); if (!RateNet.use) { await wait(ms); return null; }
    const net = search(me, who, ms).catch(() => null), got = await Promise.race([net, wait(ms + SHOW + 3000).then(() => null)]); // つながらないときも、待たせ続けない
    if (s !== me) return null; if (!got) { quit(); const left = ms - (Date.now() - t0); if (left > 0) await wait(left); return null; } return got;
  }
  async function search(me, who, ms) {
    await connect(); if (s !== me) return null; const box = `queue/${me.game}`, mine = me.wait = `${box}/${uid}`; await d.onDisconnect(ref(mine)).remove();
    await d.set(ref(mine), { name: who.name, rate: who.rate, stake: who.stake, at: d.serverTimestamp() }); if (s !== me) { d.remove(ref(mine)).catch(() => {}); return null; }
    const t0 = Date.now(), bad = new Set(); let list = {}, busy = false, mark = null; // mark：声をかけて、サーバーの返事を待っている試合。断られることがあるので、返事が来るまでは成立とみなさない
    let id = await new Promise(ok => {
      const look = async () => {
        if (s !== me) return ok(null); const x = list[uid]; if (x && x.m && x.m !== mark) return ok(x.m); if (!x || busy) return;
        const wide = 200 + (Date.now() - t0) / 5; // 待つほど、レートの離れた人も選ぶ（1秒で200ずつ）
        const near = Object.entries(list).filter(([u, p]) => u !== uid && !bad.has(u) && !p.m && now() - p.at < 14000 && (p.at < x.at || p.at === x.at && u < uid) && Math.abs(p.rate - x.rate) <= wide).sort((a, b) => Math.abs(a[1].rate - x.rate) - Math.abs(b[1].rate - x.rate))[0];
        if (!near) return; busy = true; const [u, p] = near, key = d.push(ref('match')).key, first = Math.random() < .5, a = first ? uid : u, b = first ? u : uid; // あとから来た人が声をかける。2人が同時に声をかけても、成立するのは1つだけ
        mark = key; try {
          await d.update(ref('/'), { [`match/${key}`]: { g: me.game, a, b, stake: Math.min(x.stake, p.stake), at: d.serverTimestamp(), who: { [uid]: { name: x.name, rate: x.rate }, [u]: { name: p.name, rate: p.rate } }, mv: { n: -1, c: -1, u: b, at: d.serverTimestamp() } }, [`${box}/${u}/m`]: key, [`${mine}/m`]: key }); ok(key);
        } catch { bad.add(u); mark = null; } busy = false; look();
      };
      me.off.push(d.onValue(d.query(ref(box), d.orderByChild('at'), d.limitToLast(40)), v => { list = v.val() || {}; look(); }, () => ok(null)));
      me.timer = setInterval(() => { if (Date.now() - t0 >= ms && !busy) ok(''); else look(); }, 500);
    });
    clearInterval(me.timer); me.off.forEach(f => f()); me.off = [];
    if (id === '') { const x = await d.runTransaction(ref(mine), v => v && v.m ? undefined : null); id = x.committed ? null : x.snapshot.val() && x.snapshot.val().m; } // やめる直前に声がかかっていたら、その人と対戦する
    d.remove(ref(mine)).catch(() => {}); d.onDisconnect(ref(mine)).cancel().catch(() => {}); me.wait = null;
    if (!id || s !== me) return null; return enter(me, id);
  }
  // 2〜4人のゲーム（友達の部屋と同じしくみで進める）。一番長く待っている人が部屋を作り、ほかの人を呼ぶ
  // 返すもの：{ host, code, list }。list は呼んだ人のレートと賭け。だれもいなければ null
  async function gather(game, who, ms, seats, rule) {
    quit(); const me = s = { game, off: [], tell() {}, id: null }, t0 = Date.now(); if (!RateNet.use) { await wait(ms); return null; }
    const got = await Promise.race([pool(me, who, ms, seats, rule).catch(() => null), wait(ms + 12000).then(() => null)]); if (s !== me) return null; quit(); if (got) return got;
    const left = ms - (Date.now() - t0); if (left > 0) await wait(left); return null;
  }
  async function pool(me, who, ms, seats, rule) {
    await connect(); if (s !== me) return null; const box = `queue/${me.game}`, mine = me.wait = `${box}/${uid}`; await d.onDisconnect(ref(mine)).remove();
    await d.set(ref(mine), { name: who.name, rate: who.rate, stake: who.stake, at: d.serverTimestamp() }); if (s !== me) { d.remove(ref(mine)).catch(() => {}); return null; }
    let list = {}, bad = false; const t0 = Date.now(); me.off.push(d.onValue(d.query(ref(box), d.orderByChild('at'), d.limitToLast(40)), v => { list = v.val() || {}; }, () => { bad = true; }));
    for (;;) {
      await wait(250); if (s !== me || bad) return null; const x = list[uid]; if (!x) { if (Date.now() - t0 > ms) return null; continue; } if (x.m) return { host: false, code: x.m };
      const wide = 200 + (Date.now() - t0) / 5, near = Object.entries(list).filter(([u, p]) => u !== uid && !p.m && now() - p.at < ms + 5000 && Math.abs(p.rate - x.rate) <= wide).sort((a, b) => Math.abs(a[1].rate - x.rate) - Math.abs(b[1].rate - x.rate)).slice(0, seats - 1);
      const first = near.every(([u, p]) => p.at > x.at || p.at === x.at && u > uid), over = Date.now() - t0 - ms; if (over < 0 && !(first && near.length === seats - 1)) continue;
      if (!first && over < 3000) continue; // 部屋を作るのは、一番長く待っている人だけ。同時に作ると、お互いを呼べなくなる
      if (!near.length || !first) { const r = await d.runTransaction(ref(mine), v => v && v.m ? undefined : null), m = !r.committed && r.snapshot.val() && r.snapshot.val().m; return m ? { host: false, code: m } : null; }
      const code = await Friend.make(who.name, rule); try { await d.set(ref(mine + '/m'), code); } catch { await Friend.leave(); d.goOnline(db); const m = (await d.get(ref(mine + '/m'))).val(); return m ? { host: false, code: m } : null; } // 部屋を作る間に、ほかの人に呼ばれていた
      if (s !== me) { Friend.leave(); return null; } const ok = await Promise.all(near.map(([u]) => d.set(ref(`${box}/${u}/m`), code).then(() => true, () => false)));
      return { host: true, code, list: Object.fromEntries(near.filter((_, i) => ok[i]).map(([u, p]) => [u, { rate: int(p.rate), stake: Math.max(1, int(p.stake)) }])) };
    }
  }
  async function enter(me, id) { // 2人とも画面に来たら始める。来なければ、なかったことにする
    const at = me.at = p => ref(`match/${id}${p ? '/' + p : ''}`), x = (await d.get(at())).val(); if (!x || s !== me || x.g !== me.game) return null; const u = x.a === uid ? x.b : x.a, w = x.who && x.who[u] || {}; me.id = id; me.foe = u; me.mv = x.mv;
    const here = at('on/' + uid); await d.onDisconnect(here).set(d.serverTimestamp()); await d.set(here, true);
    const come = await new Promise(ok => { const t = setTimeout(() => ok(false), SHOW), f = d.onValue(at('on/' + u), v => { if (v.val() !== null) { clearTimeout(t); ok(true); } }, () => ok(false)); me.off.push(f); }); me.off.forEach(f => f()); me.off = [];
    if (!come) { const gone = await d.remove(at()).then(() => true, () => false); if (gone || s !== me) { d.onDisconnect(here).cancel().catch(() => {}); me.id = null; return null; } }
    if (s !== me) return null; watch(me); return { first: x.a === uid, stake: Math.max(1, int(x.stake)), foe: { name: String(w.name || '').slice(0, 8) || '名無し', rate: int(w.rate) } };
  }
  function watch(me) {
    const { at, foe } = me, on = (p, f) => me.off.push(d.onValue(at(p), v => s === me && f(v.val()), () => {})); let net = true;
    me.off.push(d.onValue(ref('.info/connected'), v => { if (s !== me) return; net = v.val(); me.tell('net', net); if (net) d.onDisconnect(at('on/' + uid)).set(d.serverTimestamp()).then(() => { if (s === me) return d.set(at('on/' + uid), true); }).catch(() => {}); }));
    on('mv', v => { if (!v) return; me.mv = v; if (v.u === foe && v.n >= 0) me.tell('move', { n: v.n, c: v.c }); });
    on('on/' + foe, v => { me.gone = typeof v === 'number' ? v : 0; me.tell('away', !!me.gone); });
    on('over', v => { if (v === foe) me.tell('lost'); });
    me.timer = setInterval(() => { // 相手が切れたまま、または手が止まったままなら、勝ちを申し出る。早すぎる申し出はサーバーが断る
      if (!net || me.busy || !(me.gone && now() - me.gone > AWAY || me.mv.u === uid && now() - me.mv.at > IDLE)) return; me.busy = true;
      d.set(at('over'), uid).then(() => { if (s === me) me.tell('won'); }, () => { me.busy = false; });
    }, 1000);
  }
  function move(n, c) { const me = s; if (!me || !me.id) return; me.mv = { n, c, u: uid, at: now() }; me.sent = d.set(me.at('mv'), { n, c, u: uid, at: d.serverTimestamp() }).then(() => true, () => false); }
  function quit() { // 探すのをやめる、または試合を終える。最後に出た人が片づける
    const me = s; if (!me) return; close(me); if (me.wait && d) { d.onDisconnect(ref(me.wait)).cancel().catch(() => {}); d.remove(ref(me.wait)).catch(() => {}).then(idle); } if (!me.id) return; const { at, foe } = me, here = at('on/' + uid);
    d.onDisconnect(here).cancel().then(() => d.set(here, false)).then(() => d.get(at('on/' + foe))).then(v => v.val() === false ? d.remove(at()) : null).catch(() => {}).then(idle);
  }
  const idle = () => { if (!s && !Friend.room) d.goOffline(db); }; // 使っていない間は、同時につなげる人数（100人）をふさがない
  return { find, gather, move, quit, sent: () => s && s.sent || Promise.resolve(true), // sent：最後に打った手が、サーバーに届いたか
    get busy() { return !!s; } };
})();
