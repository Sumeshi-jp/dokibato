// 結果を1枚の画像にして送る。スマホは共有画面、パソコンは画像と文を出す
const Share = (function () {
  'use strict';
  const HOME = 'https://sumeshi-jp.github.io/dokibato/', JP = '"Hiragino Sans", "Noto Sans JP", sans-serif', NUM = '"DIN Condensed", "Roboto Condensed", "Arial Narrow", sans-serif';
  const logo = new Image(); logo.src = 'logo.svg';
  const num = n => n < 0 ? '−' + -n : String(n), sign = n => (n > 0 ? '+' : n < 0 ? '−' : '±') + Math.abs(n);
  const text = x => `ドキドキバトルアーケードの${x.name}で${sign(x.d)}。レート${num(x.rate)}${x.place ? `、${x.place}` : ''}${x.run > 1 ? `、${x.run}連勝中` : ''}`;
  async function image(x) {
    try { await logo.decode(); } catch { /* ロゴがなくても作る */ }
    const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = 1200; c.height = 630;
    const put = (s, X, Y, font, max) => { g.font = font; g.fillText(s, X, Y, max); };
    g.fillStyle = x.d > 0 ? '#c6f135' : x.d < 0 ? '#ff8a7a' : '#f7f7f2'; g.fillRect(0, 0, 1200, 630); g.fillStyle = '#0d0d0f'; g.fillRect(0, 0, 1200, 118); if (logo.naturalWidth) g.drawImage(logo, 44, 12, 94 * logo.naturalWidth / logo.naturalHeight, 94);
    put(x.name + (x.run > 1 ? `　${x.run}連勝` : ''), 56, 204, `900 58px ${JP}`, 1080); put(sign(x.d), 48, 470, `700 310px ${NUM}`, 1090);
    put('レート', 56, 578, `800 38px ${JP}`); put(num(x.rate), 190, 584, `700 84px ${NUM}`);
    if (x.place) { g.textAlign = 'right'; put(x.place, 1144, 578, `900 64px ${JP}`); put('ランキングはボットを含みます', 1144, 612, `600 20px ${JP}`); }
    return new Promise((ok, ng) => c.toBlob(b => b ? ok(b) : ng(new Error('image')), 'image/png'));
  }
  async function open(x) {
    const blob = await image(x), file = new File([blob], 'dokidoki-battle.png', { type: 'image/png' }), words = `${text(x)}\n${HOME}`;
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare && navigator.canShare({ files: [file] })) { try { return await navigator.share({ files: [file], text: words }); } catch (e) { if (e.name === 'AbortError') return; } } // 送れなかったときは、下の画面を出す
    const d = document.createElement('dialog'), url = URL.createObjectURL(blob); d.className = 'help send'; d.setAttribute('aria-label', '結果を送る');
    d.innerHTML = `<img src="${url}" width="1200" height="630" alt=""><a class="btn" href="${url}" download="dokidoki-battle.png">画像を保存</a><a class="btn" href="https://x.com/intent/post?text=${encodeURIComponent(words)}" target="_blank" rel="noopener">Xに投稿</a><button data-copy>文をコピー</button><button class="x">閉じる</button>`; d.querySelector('img').alt = text(x);
    document.body.append(d); d.onclick = e => { const b = e.target.closest('button'); if (e.target === d || b && b.classList.contains('x')) return d.close(); if (b) navigator.clipboard.writeText(words).then(() => { b.textContent = 'コピーしました'; }, () => prompt('この文を送ってください', words)); };
    d.onclose = () => { d.remove(); URL.revokeObjectURL(url); }; d.showModal();
  }
  return { open, image, text };
})();
