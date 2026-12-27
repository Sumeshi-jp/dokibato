// Googleログインの画面。1回目のゲームが終わったら、選択画面で登録してもらう（must）。アカウントのタブからはいつでも開ける
const Login = (function () {
  'use strict';
  const inApp = /Line\/|Instagram|FBAN|FBAV|FB_IAB|; wv\)/i.test(navigator.userAgent); // アプリの中の画面では、Googleがログインを止めている
  let user = null, known = false, skip = false; const on = () => !!RateNet.google;
  function open(done = () => {}, must = false) {
    const G = RateNet.google, d = document.createElement('dialog'), el = s => d.querySelector(s); d.className = 'help carry login'; d.setAttribute('aria-label', 'Googleログイン'); let busy = false; const name = must ? 'Googleで登録' : 'Googleログイン';
    const say = (x, wait = false) => { el('.msg').textContent = x; d.classList.toggle('wait', wait); }, // wait＝通信を待っている間。印を回し、ボタンを薄くする
      draw = html => { d.innerHTML = `<h2>${name}</h2><div class="in">${html}</div><p class="msg" role="status"></p><button class="x"${must && !inApp ? ' hidden' : ''}>${must ? 'あとで' : '閉じる'}</button>`; };
    const ask = (text, ...yes) => new Promise(ok => { const was = el('.in'), box = document.createElement('div'); box.className = 'in'; box.innerHTML = `<p>${text}</p>${yes.map(([v, x]) => `<button data-y="${v}">${x}</button>`).join('')}<button data-y="">やめる</button>`; was.hidden = true; was.after(box); say(''); const end = v => { box.remove(); was.hidden = false; ok(v); }; box.onclick = e => { const b = e.target.closest('button'); if (b) { e.stopPropagation(); end(b.dataset.y); } }; d.addEventListener('close', () => ok(''), { once: true }); });
    const view = () => draw(inApp ? '<p>LINEなどのアプリの中ではログインできません。SafariかChromeで開いてください。</p><button data-a="copy">URLをコピー</button>'
      : user ? '<p>ログイン中です。同じGoogleでログインすれば、どの端末でも続きから遊べます。</p><button data-a="out">ログアウト</button><button data-a="erase" class="bad">登録を消す</button>'
      : `<p>${must ? '続けて遊ぶには登録してください。レートが残り、ほかの端末でも続きから遊べます。' : 'スマホでもパソコンでも、レートの続きから遊べます。'}</p><button data-a="in" class="lime">${must ? 'Googleで登録' : 'Googleでログイン'}</button><p class="sub">Googleの名前やメールアドレスは、ほかの人には見えません。</p>`);
    const fresh = () => { localStorage.removeItem('rate-battle-v1'); location.replace(location.pathname + location.search); };
    const act = {
      copy: async () => { const url = location.origin + location.pathname; try { await navigator.clipboard.writeText(url); say('コピーしました'); } catch { prompt('このURLを開いてください', url); } },
      in: async () => {
        say('Googleの画面を開いています', true); const back = () => { if (d.classList.contains('wait')) say('登録を確認しています', true); }; addEventListener('focus', back); // Googleの窓が閉じて戻ってきたとき
        const x = await G.open(() => ask('このGoogleには、別の端末の記録があります。どちらを使いますか？選ばなかった方のレートと戦績は消えます。', ['mine', 'この端末の記録'], ['google', 'Googleの記録']).then(v => { if (v) say('記録を切り替えています', true); return v; })).finally(() => removeEventListener('focus', back)); if (x !== 'ok') return say(must ? '登録がまだ終わっていません' : ''); user = await G.user(); if (must) { d.close(); return done(); } view(); say('ログインしました'); done();
      },
      out: async () => { if (!await ask('この端末からは記録が消えます。もう一度ログインすれば戻ります。', ['1', 'ログアウトする'])) return; say('ログアウトしています', true); await G.out(); fresh(); },
      erase: async () => { if (!await ask('レート・戦績・ランキングと、Googleとのつながりを全部消します。元には戻せません。', ['1', '全部消す'])) return; say('消しています', true); await G.erase(); fresh(); }
    };
    view(); document.body.append(d);
    d.onclick = async e => {
      const b = e.target.closest('button'); if (b && b.classList.contains('x')) { if (must) skip = true; return d.close(); } if (e.target === d) { if (!must) d.close(); return; } if (!b || busy || !act[b.dataset.a]) return; busy = true; FX.S.tap();
      try { await act[b.dataset.a](); } catch (x) { say(x && x.code === 'auth/popup-blocked' ? '窓が開けませんでした。もう一度押してください' : 'つながりませんでした。少し待って、もう一度押してください'); if (must) el('.x').hidden = false; } busy = false;
    };
    if (must) { d.setAttribute('closedby', 'none'); d.addEventListener('cancel', e => e.preventDefault()); } d.onclose = () => d.remove(); d.showModal(); (d.querySelector('.x:not([hidden])') || d.querySelector('button')).focus({ focusVisible: false }); if (!inApp) G.user().then(u => { if (!!u !== !!user) { user = u; if (d.open && !busy) view(); } }).catch(() => {});
  }
  // ログインしているか分かるまで（電波がないときも）は、登録を求めない。つながらないときの「あとで」は、開き直すまで効く
  const check = then => on() && RateNet.google.user().then(u => { user = u; known = true; then(); }).catch(() => {});
  const need = () => on() && known && !user && !skip;
  return { open, need, check, on, get user() { return user; } };
})();
