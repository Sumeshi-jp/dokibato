// Firebase（無料プラン）に名前とレートを保存し、ほかの人の分を順位に使う。つながらなくてもゲームは遊べる。
// firebaseConfig は公開してよい値。守っているのは firestore.rules
const RateNet = (function () {
  'use strict';
  const SDK = 'https://www.gstatic.com/firebasejs/13.5.1/firebase-', GAMES = RateEngine.people.GAMES;
  const CONFIG = { apiKey: 'AIzaSyBHDJ5j5-UyXrnVh4kP-UFHOC4A0E0-pA8', authDomain: 'rate-battle.firebaseapp.com', projectId: 'rate-battle', appId: '1:297738563761:web:451d915b3ac19914ff3290' };
  // 手元のパソコン（127.0.0.1 と localhost）は動作テスト用なので、?net を付けたときだけつなぐ
  const LOCAL = ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname), use = !LOCAL || new URLSearchParams(location.search).has('net');
  // Googleログイン。困ったときは false にすると、登録なしで遊べる形に戻る
  const GOOGLE = true;
  let ready = null, timer = null, sent = '', last = 0, mine = null, sdk = null, pulled = false, onPull = () => {};
  const above = {}, seen = {}, cache = {};
  // 匿名ログイン。友達と遊ぶ部屋（friend.js）と同じアカウントを使う。?who= は、1台で何人分も試すテスト用
  const who = LOCAL && new URLSearchParams(location.search).get('who'); let login = null;
  const account = () => login = login || (async () => {
    const [a, u] = sdk = await Promise.all(['app', 'auth'].map(n => import(`${SDK}${n}.js`))), app = who ? a.initializeApp(CONFIG, who) : a.initializeApp(CONFIG), auth = u.getAuth(app); await auth.authStateReady();
    return { app, user: auth.currentUser || (await u.signInAnonymously(auth)).user };
  })().catch(e => { login = null; throw e; });
  function connect() {
    if (!use) return Promise.reject(new Error('off'));
    return ready = ready || (async () => {
      const [{ app, user }, f] = await Promise.all([account(), import(`${SDK}firestore-lite.js`)]), db = f.getFirestore(app);
      if (GOOGLE && !user.isAnonymous && !pulled && mine) { const s = await f.getDoc(f.doc(db, 'players', user.uid)); if (s.exists() && newer(mine, s.data())) take(s.data()); pulled = true; } // 別の端末で遊んだ続きを受け取る
      return { f, uid: user.uid, db, all: f.collection(db, 'players') };
    })().catch(e => { ready = null; throw e; });
  }
  const int = v => Number.isFinite(+v) ? Math.trunc(+v) : 0;
  const person = (d, game) => { const x = d.data(), i = GAMES.indexOf(game) * 2, rec = Array.isArray(x.rec) ? x.rec : [], n = j => game === 'total' ? total(rec.filter((_, k) => k % 2 === j)) : int(rec[i + j]); return { real: 1, id: d.id, name: String(x.name || '').slice(0, 8), rate: int(x[game]), win: n(0), lose: n(1) }; };
  const pack = data => { const doc = { name: data.name, rec: GAMES.flatMap(k => [data[k].win, data[k].lose]) }; for (const k of GAMES) doc[k] = data[k].rate; doc.total = GAMES.reduce((a, k) => a + data[k].rate, 0); return doc; }; // total＝総合順位用の合計
  const mark = x => JSON.stringify([x.name, x.rec, GAMES.map(k => x[k])]), total = rec => (Array.isArray(rec) ? rec : []).reduce((a, b) => a + int(b), 0);
  // サーバーの記録が、この端末から最後に送ったものと違えば、別の端末で遊んだということ。試合数が多い方を残す
  const newer = (data, x) => mark(x) !== data.sent && total(x.rec) >= total(pack(data).rec) && mark(x) !== mark(pack(data));
  function take(x) { const rec = Array.isArray(x.rec) ? x.rec : []; GAMES.forEach((k, i) => Object.assign(mine[k], { rate: k in x ? int(x[k]) : 1000, win: int(rec[i * 2]), lose: int(rec[i * 2 + 1]) })); mine.name = String(x.name || '').slice(0, 8) || mine.name; mine.sent = mark(x); onPull(); }
  // 続けて呼ばれても、4秒に1回だけまとめて送る。変わっていなければ送らない
  function push(data) {
    if (!use) return; mine = data; clearTimeout(timer); if (mark(pack(data)) === sent) return;
    timer = setTimeout(async () => { try { const c = await connect(), doc = pack(data), k = mark(doc); if (k === sent) return; last = Date.now(); await c.f.setDoc(c.f.doc(c.all, c.uid), { ...doc, at: c.f.serverTimestamp() }); sent = data.sent = k; onPull(1); } catch { /* 次に変わったときにまた送る */ } }, Math.max(300, last + 4000 - Date.now()));
  }
  const provider = u => { const p = new u.GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' }); return p; };
  const google = {
    user: async () => { const { user } = await account(); await connect(); return user.isAnonymous ? null : user; }, // 先に読み込んでおくと、押した瞬間に窓が開く
    // つなぐ。そのGoogleに別の記録があれば、どちらを残すか ask で聞く（'google'＝Googleの記録、'mine'＝この端末の記録、空＝やめる）
    async open(ask) {
      const c = await connect(), { app } = await account(), u = sdk[1], au = u.getAuth(app);
      try { const { user } = await u.linkWithPopup(au.currentUser, provider(u)); login = Promise.resolve({ app, user }); Plays.flush(); return 'ok'; }
      catch (e) {
        if (['auth/popup-closed-by-user', 'auth/cancelled-popup-request', 'auth/user-cancelled'].includes(e.code)) return 'cancel'; if (e.code !== 'auth/credential-already-in-use') throw e;
        const cred = u.GoogleAuthProvider.credentialFromError(e), old = au.currentUser, [visited, played] = ['visits', 'plays'].map(n => c.f.getDoc(c.f.doc(c.db, n, old.uid)).then(s => s.exists() ? s.data() : null, () => null)); // 選んでもらう間に読んでおく
        const keep = await ask(); if (!keep) return 'cancel';
        clearTimeout(timer); sent = ''; const came = await visited, did = await played;
        await Promise.all([c.f.deleteDoc(c.f.doc(c.all, old.uid)), ...['visits', 'plays'].map(n => c.f.deleteDoc(c.f.doc(c.db, n, old.uid)).catch(() => {}))]); // この端末の古い記録は、順位と人数から外す
        // 古い匿名アカウントは old.delete() で消さない。Firebase の delete() は最後にログアウトするので、いま入ったGoogleのログインまで外れる
        const { user } = await u.signInWithCredential(au, cred); login = Promise.resolve({ app, user }); ready = null; pulled = true; sent = ''; for (const o of [cache, seen]) for (const k in o) delete o[k];
        const n = await connect(), s = await n.f.getDoc(n.f.doc(n.all, n.uid)); if (came) visit({ first: came.first, seen: came.seen, old: came.old }).catch(() => {}); Plays.give(did || {}); // 遊んだ回数も、Googleの記録に足す
        if (s.exists() && keep !== 'mine') { for (const k of GAMES) Object.assign(mine[k], { run: 0, best: 0, hist: [] }); mine.log = []; take(s.data()); } else { mine.sent = ''; push(mine); } return 'ok';
      }
    },
    async out() { const { app } = await account(); clearTimeout(timer); await sdk[1].signOut(sdk[1].getAuth(app)); },
    async erase() { // 順位の記録と、Googleとのつながりを消す
      const c = await connect(), { app } = await account(), u = sdk[1], me = u.getAuth(app).currentUser; clearTimeout(timer); await Promise.all([c.f.deleteDoc(c.f.doc(c.all, c.uid)), ...['visits', 'plays'].map(n => c.f.deleteDoc(c.f.doc(c.db, n, c.uid)).catch(() => {}))]); Plays.forget();
      try { await me.delete(); } catch (e) { if (e.code !== 'auth/requires-recent-login') throw e; await u.reauthenticateWithPopup(me, provider(u)); await me.delete(); }
    }
  };
  // サーバーに残っている自分のレート（最後に送ったもの）。まだ送っていなければ null
  const posted = game => { try { const v = JSON.parse(mine.sent)[2]; return game === 'total' ? v.reduce((a, b) => a + b, 0) : v[GAMES.indexOf(game)]; } catch { return null; } };
  // 自分よりレートが高い本物の人の数。負けた直後は、サーバーに残る自分の古いレートも数えてしまうので、その分を引く。5分間は同じ答えを使い、読み取り回数を抑える
  async function count(game, rate) {
    const key = `${game}${rate}`; if (seen[game] && seen[game].key === key && Date.now() - seen[game].at < 3e5) return above[game];
    const c = await connect(), own = posted(game), s = await c.f.getCount(c.f.query(c.all, c.f.where(game, '>', rate))); seen[game] = { key, at: Date.now() }; return above[game] = Math.max(0, s.data().count - (own !== null && own > rate ? 1 : 0));
  }
  // 上位 n 人（自分は除く）。floor＝ボットだけで並べたときの n 位のレート。届かない人は載らないので読まない。自分より上の人数も数えておく
  async function around(game, rate, floor, n) {
    if (cache[game] && Date.now() - cache[game].at < 3e5) { await count(game, rate); return cache[game].v; }
    const c = await connect(), { query, where, orderBy, limit, getDocs } = c.f, [s] = await Promise.all([getDocs(query(c.all, where(game, '>=', floor), orderBy(game, 'desc'), limit(n + 1))), count(game, rate)]);
    return (cache[game] = { at: Date.now(), v: s.docs.filter(d => d.id !== c.uid).map(d => person(d, game)) }).v;
  }
  // 来た日の記録（visit.js）。レートとは別の場所に置くので、失敗してもレートの保存には影響しない
  // 同じGoogleで何台かで遊ぶ人は、来た日を合わせて1人分にする（最初の日はサーバーの分。あとから変えられない決まり）
  function join(v, was) { if (!was) return v; let seen = was.seen; for (let k = 0; k <= 30; k++) { const d = v.first + k - was.first; if (v.seen & 1 << k && d >= 0 && d <= 30) seen |= 1 << d; } return { first: was.first, seen, old: was.old }; }
  async function visit(v) { if (!use) throw new Error('off'); const c = await connect(), at = c.f.doc(c.db, 'visits', c.uid), s = await c.f.getDoc(at); await c.f.setDoc(at, { ...join(v, s.exists() ? s.data() : null), at: c.f.serverTimestamp() }); }
  async function visits() { // 決まりが反映される前は読めないので null
    try { const c = await connect(), { query, collection, orderBy, limit, getDocs } = c.f; return (await getDocs(query(collection(c.db, 'visits'), orderBy('first', 'desc'), limit(1000)))).docs.map(d => { const x = d.data(); return { id: d.id, first: int(x.first), seen: int(x.seen), old: !!x.old, at: x.at && x.at.toMillis ? x.at.toMillis() : 0 }; }); } catch { return null; }
  }
  // 遊んだ回数（plays.js）。サーバーの分に足して保存する。reg＝Googleで登録しているのを最初に確かめた日（0は未登録）
  async function played(x, google) { const c = await connect(), at = c.f.doc(c.db, 'plays', c.uid), s = await c.f.getDoc(at), was = s.exists() ? s.data() : {}; await c.f.setDoc(at, { ...Plays.add(was, x), reg: google ? int(was.reg) || Visit.day() : 0, at: c.f.serverTimestamp() }); }
  async function plays() { // 決まりが反映される前は読めないので null
    try { const c = await connect(), { query, collection, orderBy, limit, getDocs } = c.f; return (await getDocs(query(collection(c.db, 'plays'), orderBy('at', 'desc'), limit(1000)))).docs.map(d => { const x = d.data(); return { ...Plays.clean(x), id: d.id, reg: int(x.reg), at: x.at && x.at.toMillis ? x.at.toMillis() : 0 }; }); } catch { return null; }
  }
  // 運営ダッシュボード（people.html）用。名前はランキングに出ているものと同じ。読み取り回数を抑えるため、最近開いた1000人まで
  async function everyone() {
    const c = await connect(), { query, orderBy, limit, getDocs, getCount } = c.f, [all, docs] = await Promise.all([getCount(c.all), getDocs(query(c.all, orderBy('at', 'desc'), limit(1000)))]);
    return { me: c.uid, all: all.data().count, list: docs.docs.map(d => { const x = d.data(), rec = Array.isArray(x.rec) ? x.rec.map(int) : []; return { id: d.id, name: String(x.name || '').slice(0, 8), named: !!x.name, at: x.at && x.at.toMillis ? x.at.toMillis() : 0, games: GAMES.map((g, i) => ({ n: (rec[i * 2] || 0) + (rec[i * 2 + 1] || 0), rate: int(x[g]) })) }; }) };
  }
  return { use, account, google: use && GOOGLE ? google : null, onPull: (f, data) => { onPull = f; mine = data; }, test: { mark, newer, pack, join }, visit, visits, played, plays, push, count, around, everyone, above: game => above[game] || 0 };
})();
