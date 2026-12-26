// Firebase（無料プラン）に名前とレートを保存し、ほかの人の分を順位に使う。つながらなくてもゲームは遊べる。
// firebaseConfig は公開してよい値。守っているのは firestore.rules
const RateNet = (function () {
  'use strict';
  const SDK = 'https://www.gstatic.com/firebasejs/13.5.1/firebase-', GAMES = RateEngine.people.GAMES;
  const CONFIG = { apiKey: 'AIzaSyBHDJ5j5-UyXrnVh4kP-UFHOC4A0E0-pA8', authDomain: 'rate-battle.firebaseapp.com', projectId: 'rate-battle', appId: '1:297738563761:web:451d915b3ac19914ff3290' };
  // 127.0.0.1 は動作テスト用なので、?net を付けたときだけつなぐ
  const use = location.hostname !== '127.0.0.1' || new URLSearchParams(location.search).has('net');
  let ready = null, timer = null, sent = '', last = 0;
  const above = {}, seen = {}, cache = {};
  // 匿名ログイン。友達と遊ぶ部屋（friend.js）と同じアカウントを使う。?who= は、1台で何人分も試すテスト用
  const who = location.hostname === '127.0.0.1' && new URLSearchParams(location.search).get('who'); let login = null;
  const account = () => login = login || (async () => {
    const [a, u] = await Promise.all(['app', 'auth'].map(n => import(`${SDK}${n}.js`))), app = who ? a.initializeApp(CONFIG, who) : a.initializeApp(CONFIG), auth = u.getAuth(app); await auth.authStateReady();
    return { app, user: auth.currentUser || (await u.signInAnonymously(auth)).user };
  })().catch(e => { login = null; throw e; });
  function connect() {
    if (!use) return Promise.reject(new Error('off'));
    return ready = ready || (async () => {
      const [{ app, user }, f] = await Promise.all([account(), import(`${SDK}firestore-lite.js`)]), db = f.getFirestore(app);
      return { f, uid: user.uid, db, all: f.collection(db, 'players') };
    })().catch(e => { ready = null; throw e; });
  }
  const int = v => Number.isFinite(+v) ? Math.trunc(+v) : 0;
  const person = (d, game) => { const x = d.data(), i = GAMES.indexOf(game) * 2, rec = Array.isArray(x.rec) ? x.rec : []; return { real: 1, id: d.id, name: String(x.name || '').slice(0, 8), rate: int(x[game]), win: int(rec[i]), lose: int(rec[i + 1]) }; };
  // 続けて呼ばれても、4秒に1回だけまとめて送る。変わっていなければ送らない
  function push(data) {
    if (!use) return; const doc = { name: data.name, rec: GAMES.flatMap(k => [data[k].win, data[k].lose]) }; for (const k of GAMES) doc[k] = data[k].rate;
    const key = JSON.stringify(doc); clearTimeout(timer); if (key === sent) return;
    timer = setTimeout(async () => { try { const c = await connect(); last = Date.now(); await c.f.setDoc(c.f.doc(c.all, c.uid), { ...doc, at: c.f.serverTimestamp() }); sent = key; } catch { /* 次に変わったときにまた送る */ } }, Math.max(300, last + 4000 - Date.now()));
  }
  // 自分よりレートが高い本物の人の数。5分間は同じ答えを使い、読み取り回数を抑える
  async function count(game, rate) {
    const key = `${game}${rate}`; if (seen[game] && seen[game].key === key && Date.now() - seen[game].at < 3e5) return above[game];
    const c = await connect(), s = await c.f.getCount(c.f.query(c.all, c.f.where(game, '>', rate))); seen[game] = { key, at: Date.now() }; return above[game] = s.data().count;
  }
  // 上位10人と、自分のすぐ上と下の3人ずつ（自分は除く）
  async function around(game, rate) {
    const key = `${game}${rate}`; if (cache[key] && Date.now() - cache[key].at < 3e5) return cache[key].v;
    const c = await connect(), { query, where, orderBy, limit, getDocs } = c.f, get = async (...q) => (await getDocs(query(c.all, ...q))).docs.filter(d => d.id !== c.uid).map(d => person(d, game));
    const [top, up, down] = await Promise.all([get(orderBy(game, 'desc'), limit(11)), get(where(game, '>', rate), orderBy(game), limit(4)), get(where(game, '<=', rate), orderBy(game, 'desc'), limit(4))]);
    await count(game, rate); return (cache[key] = { at: Date.now(), v: { top, up, down } }).v;
  }
  // 来た日の記録（visit.js）。レートとは別の場所に置くので、失敗してもレートの保存には影響しない
  async function visit(v) { if (!use) throw new Error('off'); const c = await connect(); await c.f.setDoc(c.f.doc(c.db, 'visits', c.uid), { ...v, at: c.f.serverTimestamp() }); }
  async function visits() { // 決まりが反映される前は読めないので null
    try { const c = await connect(), { query, collection, orderBy, limit, getDocs } = c.f; return (await getDocs(query(collection(c.db, 'visits'), orderBy('first', 'desc'), limit(1000)))).docs.map(d => { const x = d.data(); return { id: d.id, first: int(x.first), seen: int(x.seen), old: !!x.old }; }); } catch { return null; }
  }
  // 運営ダッシュボード（people.html）用。名前は「決めたかどうか」だけを返す。読み取り回数を抑えるため、最近開いた1000人まで
  async function everyone() {
    const c = await connect(), { query, orderBy, limit, getDocs, getCount } = c.f, [all, docs] = await Promise.all([getCount(c.all), getDocs(query(c.all, orderBy('at', 'desc'), limit(1000)))]);
    return { me: c.uid, all: all.data().count, list: docs.docs.map(d => { const x = d.data(), rec = Array.isArray(x.rec) ? x.rec.map(int) : []; return { id: d.id, named: !!x.name, at: x.at && x.at.toMillis ? x.at.toMillis() : 0, games: GAMES.map((g, i) => ({ n: (rec[i * 2] || 0) + (rec[i * 2 + 1] || 0), rate: int(x[g]) })) }; }) };
  }
  return { use, account, visit, visits, push, count, around, everyone, above: game => above[game] || 0 };
})();
