// Googleログインの画面。したい人だけが使う。ログインしなくても全部遊べる
const Login = (function () {
  'use strict';
  const inApp = /Line\/|Instagram|FBAN|FBAV|FB_IAB|; wv\)/i.test(navigator.userAgent); // アプリの中の画面では、Googleがログインを止めている
  let user = null; const on = () => !!RateNet.google;
  function open(done = () => {}) {
    const G = RateNet.google, d = document.createElement('dialog'), el = s => d.querySelector(s); d.className = 'help carry login'; d.setAttribute('aria-label', 'Googleログイン'); let busy = false;
    const say = x => { el('.msg').textContent = x; }, draw = html => { d.innerHTML = `<h2>Googleログイン</h2><div class="in">${html}</div><p class="msg" role="status"></p><button class="x">閉じる</button>`; };
    const ask = (text, ...yes) => new Promise(ok => { const was = el('.in'), box = document.createElement('div'); box.className = 'in'; box.innerHTML = `<p>${text}</p>${yes.map(([v, x]) => `<button data-y="${v}">${x}</button>`).join('')}<button data-y="">やめる</button>`; was.hidden = true; was.after(box); say(''); const end = v => { box.remove(); was.hidden = false; ok(v); }; box.onclick = e => { const b = e.target.closest('button'); if (b) { e.stopPropagation(); end(b.dataset.y); } }; d.addEventListener('close', () => ok(''), { once: true }); });
    const view = () => draw(inApp ? '<p>LINEなどのアプリの中ではログインできません。SafariかChromeで開いてください。</p><button data-a="copy">URLをコピー</button>'
      : user ? '<p>ログイン中です。同じGoogleでログインすれば、どの端末でも続きから遊べます。</p><button data-a="out">ログアウト</button><button data-a="erase" class="bad">登録を消す</button>'
      : '<p>スマホでもパソコンでも、レートと戦績の続きから遊べます。</p><button data-a="in" class="lime">Googleでログイン</button><p class="sub">Googleの名前やメールアドレスは、ほかの人には見えません。</p>');
    const fresh = () => { localStorage.removeItem('rate-battle-v1'); location.replace(location.pathname + location.search); };
    const act = {
      copy: async () => { const url = location.origin + location.pathname; try { await navigator.clipboard.writeText(url); say('コピーしました'); } catch { prompt('このURLを開いてください', url); } },
      in: async () => { say('Googleの画面を開いています'); const x = await G.open(() => ask('このGoogleには、別の端末の記録があります。どちらを使いますか？選ばなかった方のレートと戦績は消えます。', ['mine', 'この端末の記録'], ['google', 'Googleの記録'])); if (x !== 'ok') return say(''); user = await G.user(); view(); say('ログインしました'); done(); },
      out: async () => { if (!await ask('この端末からは記録が消えます。もう一度ログインすれば戻ります。', ['1', 'ログアウトする'])) return; await G.out(); fresh(); },
      erase: async () => { if (!await ask('レート・戦績・順位と、Googleとのつながりを全部消します。元には戻せません。', ['1', '全部消す'])) return; await G.erase(); fresh(); }
    };
    view(); document.body.append(d);
    d.onclick = async e => {
      const b = e.target.closest('button'); if (e.target === d || b && b.className === 'x') return d.close(); if (!b || busy || !act[b.dataset.a]) return; busy = true; FX.S.tap();
      try { await act[b.dataset.a](); } catch (x) { say(x && x.code === 'auth/popup-blocked' ? '窓が開けませんでした。もう一度押してください' : 'つながりませんでした。少し待って、もう一度押してください'); } busy = false;
    };
    d.onclose = () => d.remove(); d.showModal(); d.querySelector('.x').focus({ focusVisible: false }); if (!inApp) G.user().then(u => { if (!!u !== !!user) { user = u; if (d.open && !busy) view(); } }).catch(() => {});
  }
  // 5試合遊んだら、結果画面に「Googleでレートを保存」を出す。3回出して使われなければ、もう出さない
  function offer(data, played) { if (!on() || inApp || user || data.offered >= 3 || played < 5) return ''; data.offered = (data.offered || 0) + 1; return '<button class="text save" data-a="login">Googleでレートを保存</button>'; }
  const check = () => on() && RateNet.google.user().then(u => { user = u; }).catch(() => {});
  return { open, offer, check, on, get user() { return user; } };
})();
