// 手応えの部品：音・振動・動き
(function (root) {
  'use strict';
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches; let ctx = null, master = null, muted = false;
  function tone(f, dur, o = {}) {
    if (muted || !ctx) return; const t = ctx.currentTime + (o.at || 0), g = ctx.createGain(), v = o.vol || .12;
    g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(v, t + .005); g.gain.exponentialRampToValueAtTime(.0001, t + dur); g.connect(out()); // いきなり鳴らすとプチッと鳴るので、少しだけかけて大きくする
    let s;
    if (o.noise) { const b = ctx.createBuffer(1, ctx.sampleRate * dur, ctx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; s = ctx.createBufferSource(); s.buffer = b; const q = ctx.createBiquadFilter(); q.type = 'lowpass'; q.frequency.setValueAtTime(f, t); q.frequency.exponentialRampToValueAtTime(o.to || f, t + dur); s.connect(q); q.connect(g); }
    else { s = ctx.createOscillator(); s.type = o.type || 'triangle'; s.frequency.setValueAtTime(f, t); if (o.to) s.frequency.exponentialRampToValueAtTime(o.to, t + dur); if (/sq|saw/.test(s.type)) { const q = ctx.createBiquadFilter(); q.type = 'lowpass'; q.frequency.value = 2200; s.connect(q); q.connect(g); } else s.connect(g); } // とがった音色は、耳ざわりな高い音を削る
    s.start(t); s.stop(t + dur + .01);
  }
  // BGMと効果音の共通の出口。重なって大きくなりすぎたら、音割れする前に抑える
  function out() {
    if (master) return master; const c = ctx.createDynamicsCompressor(), g = ctx.createGain(); c.threshold.value = -8; c.knee.value = 0; c.ratio.value = 20; c.attack.value = .002; c.release.value = .15;
    g.gain.value = .59; c.connect(g); g.connect(ctx.destination); return master = c; // 抑える部品が自動で上げる音量を、元に戻す
  }
  // ゲームごとの効果音。［音色, 押した音の高さ, 勝ったときの音階］
  const KIT = { home: ['triangle', 520, [523, 659, 784, 1047]], poker: ['sine', 390, [392, 494, 587, 740]], blackjack: ['sawtooth', 330, [330, 392, 494, 659]], hilo: ['square', 660, [523, 659, 784, 1047, 1319, 1568]], daifugo: ['triangle', 440, [440, 554, 659, 880]], bomb: ['square', 220, [196, 294, 392, 587]], market: ['sawtooth', 880, [440, 880, 1320]], gomoku: ['sine', 330, [330, 440, 554, 659]], gravity: ['triangle', 294, [294, 370, 440, 587]], secret: ['sine', 440, [440, 554, 659, 880]], wolf: ['triangle', 262, [262, 311, 392, 523]] };
  let kit = KIT.home; const loud = { sine: .16, triangle: .12, square: .05, sawtooth: .06 };
  const S = {
    tap: () => tone(kit[1], .07, { to: kit[1] * 1.46, type: kit[0], vol: loud[kit[0]] }), off: () => tone(170, .09, { type: 'square', vol: .05 }),
    flip: () => tone(2600, .12, { noise: 1, to: 500, vol: .16 }), say: () => { tone(330, .07); tone(440, .08, { at: .07 }); },
    raise: () => kit[2].slice(0, 3).forEach((f, i) => tone(f, .16, { at: i * .07, type: kit[0], vol: loud[kit[0]] * 1.1 })),
    roll: () => { for (let i = 0; i < 12; i++) tone(150, .05, { at: i * .07, noise: 1, vol: .1 + i * .012 }); },
    whoosh: () => tone(500, .18, { noise: 1, to: 2600, vol: .16 }), tick: hot => tone(hot ? 1250 : 850, .035, { type: 'square', vol: .05 }),
    stone: () => { tone(1500, .05, { noise: 1, to: 500, vol: .3 }); tone(310, .08, { to: 190, type: 'sine', vol: .2 }); }, thud: () => { tone(420, .1, { noise: 1, to: 120, vol: .28 }); tone(170, .13, { to: 90, type: 'sine', vol: .28 }); },
    cut: () => tone(5200, .2, { noise: 1, to: 300, vol: .3 }), blast: () => { tone(700, .45, { noise: 1, to: 60, vol: .3 }); tone(120, .4, { to: 40, type: 'sine', vol: .25 }); },
    turn: () => { tone(110, .7, { to: 440, type: 'sine', vol: .2 }); tone(300, .6, { noise: 1, to: 3200, vol: .14 }); },
    fall: () => [392, 330, 262].forEach((f, i) => tone(f, .28, { at: i * .16, vol: .11 })),
    heart: v => { tone(150, .16, { to: 58, type: 'sine', vol: .34 * v }); tone(120, .2, { at: .15, to: 48, type: 'sine', vol: .26 * v }); },
    boom: () => { tone(900, .9, { noise: 1, to: 50, vol: .5 }); tone(110, .7, { to: 30, type: 'sine', vol: .4 }); },
    buy: () => { tone(440, .08); tone(660, .12, { at: .06 }); }, sell: () => { tone(660, .08); tone(440, .12, { at: .06 }); }, close: () => { tone(880, .07); tone(1175, .16, { at: .06 }); },
    win: () => kit[2].forEach((f, i) => tone(f, .28, { at: i * .1, type: kit[0], vol: loud[kit[0]] })), lose: () => [330, 277, 220].forEach((f, i) => tone(f, .3, { at: i * .15, vol: .12 }))
  };
  const buzz = p => { if (!muted && navigator.vibrate) try { navigator.vibrate(p); } catch { /* 使えない端末もある */ } };
  const anim = (el, k, o) => el && !calm && el.animate ? el.animate(k, o) : null;
  const pop = (el, s = 1.18) => anim(el, [{ transform: 'scale(1)' }, { transform: `scale(${s})` }, { transform: 'scale(1)' }], { duration: 260, easing: 'ease-out' });
  const shake = (el, n = 8) => anim(el, [0, -n, n, -n * .6, n * .6, 0].map(x => ({ transform: `translateX(${x}px)` })), { duration: 380 });
  // 大きな文字を1文字ずつ叩きつける。空白で行を分け、長い言葉は画面に収まる大きさにする
  function letters(box, text, max) {
    const lines = text.split(' '); let k = 0; box.style.fontSize = `min(${max}px, ${(88 / Math.max(...lines.map(l => [...l].reduce((a, c) => a + (/[ -~±−]/.test(c) ? .66 : 1.04), 0)))).toFixed(1)}vw)`; box.setAttribute('aria-label', text);
    lines.forEach((l, i) => { if (i) box.append(' '); const p = document.createElement('span'); p.className = 'ln'; box.append(p); for (const c of l) { const s = document.createElement('span'); s.className = 'ch'; s.textContent = s.dataset.c = c; p.append(s); anim(s, [{ transform: 'scale(2.6)', opacity: 0 }, { transform: 'scale(.92)', opacity: 1, offset: .7 }, { transform: 'scale(1)', opacity: 1 }], { duration: 190, delay: Math.min(k++ * 34, 240), fill: 'backwards', easing: 'ease-in' }); } });
  }
  function burst(text, cls = '') { // 画面の真ん中に大きく出す言葉
    const e = document.createElement('p'); e.className = 'burst ' + cls; letters(e, text, 76); document.body.append(e);
    anim(e, [{ opacity: 1 }, { opacity: 1, offset: .86 }, { opacity: 0 }], { duration: 950, fill: 'forwards' });
    setTimeout(() => e.remove(), 950);
  }
  function flash(color) { const e = document.createElement('div'); e.className = 'flash'; e.style.background = color; document.body.append(e); anim(e, [{ opacity: .45 }, { opacity: 0 }], { duration: 320, fill: 'forwards' }); setTimeout(() => e.remove(), calm ? 60 : 320); }
  // ---- 大富豪の演出。画面の上に重ねるだけで、押す操作はじゃましない ----
  const LIME = '#c6f135', CORAL = '#ff8a7a', WHITE = '#f7f7f2';
  function over(host, ms) { // host と同じ場所に重ねる入れ物。host がなければ画面全体
    const e = document.createElement('div'), b = host ? host.getBoundingClientRect() : { left: 0, top: 0, width: innerWidth, height: innerHeight }; e.className = 'fx';
    Object.assign(e.style, { left: b.left + 'px', top: b.top + 'px', width: b.width + 'px', height: b.height + 'px' }); document.body.append(e); setTimeout(() => e.remove(), ms); return e;
  }
  function bit(box, cls, css, k, o) { const e = document.createElement('i'); e.className = cls; Object.assign(e.style, css); box.append(e); anim(e, k, { easing: 'ease-out', fill: 'both', ...o }); return e; }
  function rays(box, n, far, colors, ms = 600) { // 真ん中から四方へ散る
    for (let i = 0; i < n; i++) { const a = i / n * 6.283 + Math.random() * .4, d = far * (.6 + Math.random() * .5); bit(box, 'dot', { background: colors[i % colors.length] }, [{ transform: 'translate(0,0) scale(1.4)', opacity: 1 }, { transform: `translate(${Math.cos(a) * d}px,${Math.sin(a) * d}px) scale(.4)`, opacity: 0 }], { duration: ms * (.7 + Math.random() * .3) }); }
  }
  const ring = (box, color, delay = 0) => bit(box, 'ring', { borderColor: color }, [{ transform: 'scale(.2)', opacity: 1 }, { transform: 'scale(2.6)', opacity: 0 }], { duration: 560, delay });
  const slash = (box, color) => [-1, 1].forEach((d, i) => bit(box, 'slash', { background: i ? color : WHITE, marginTop: d * 5 + 'px' }, [{ transform: 'rotate(-24deg) translateX(-110%)' }, { transform: 'rotate(-24deg) translateX(0)', offset: .4 }, { transform: 'rotate(-24deg) translateX(110%)' }], { duration: 420, delay: i * 50 }));
  const cards = (box, n, k, o) => { for (let i = 0; i < Math.min(n, 4); i++) bit(box, 'back', {}, k(i), { ...o, delay: i * 70 }); };
  const ROLE = {
    革命: f => { const e = over(null, 950); [[LIME, -1], [CORAL, 1]].forEach(([c, d], i) => bit(e, 'band', { background: c, top: i ? '50%' : '0' }, [{ transform: `translateX(${d * 110}%)` }, { transform: 'translateX(0)', offset: .3 }, { transform: 'translateX(0)', offset: .55 }, { transform: `translateX(${-d * 110}%)` }], { duration: 850 })); S.turn(); shake(f, 12); },
    縛り: f => { bit(over(f, 800), 'lockin', {}, [{ transform: 'scale(1.25)', opacity: 0 }, { transform: 'scale(1)', opacity: 1, offset: .3 }, { transform: 'scale(1)', opacity: 1, offset: .7 }, { transform: 'scale(1)', opacity: 0 }], { duration: 750 }); S.close(); },
    '8切り': f => { slash(over(f, 520), LIME); S.cut(); shake(f, 6); }, スペ3返し: f => { slash(over(f, 520), CORAL); S.cut(); shake(f, 10); },
    Jバック: f => { for (const c of f.querySelectorAll('.pile .cd')) anim(c, [{ transform: 'rotate(0)' }, { transform: 'rotate(-360deg)' }], { duration: 480, delay: 120, easing: 'ease-out' }); ring(over(f, 620), CORAL); S.whoosh(); },
    '10捨て': f => { ring(over(f, 620), WHITE); S.whoosh(); }, '7渡し': f => { ring(over(f, 620), LIME); S.whoosh(); },
    '12ボンバー': f => { const e = over(f, 760); ring(e, CORAL); ring(e, WHITE, 90); rays(e, 14, 150, [CORAL, WHITE, LIME]); S.blast(); shake(f, 12); },
    反則上がり: f => { flash(CORAL); S.fall(); shake(f, 12); }
  };
  ROLE.革命返し = ROLE.ナナサン革命 = ROLE.クーデター = ROLE.オーメン = ROLE.革命; ROLE.片縛り = ROLE.縛り; ROLE.激シバ = ROLE.マーク縛り = ROLE.数字縛り = ROLE.縛り; ROLE.ろくろ首 = ROLE.救急車 = ROLE.砂嵐 = ROLE['4止め'] = ROLE['8切り']; ROLE['5スキップ'] = ROLE['13スキップ'] = ROLE.リバース = ROLE.死者蘇生 = ROLE['10捨て'];
  function role(word, felt) { if (ROLE[word]) ROLE[word](felt); else S.raise(); }
  function pass(from, to, n) { // 7渡し：渡した人から、もらった人へ札が飛ぶ
    const a = from.getBoundingClientRect(), b = to.getBoundingClientRect(), x = q => q.left + q.width / 2 - innerWidth / 2, y = q => q.top + q.height / 2 - innerHeight / 2;
    cards(over(null, 900), n, i => [{ transform: `translate(${x(a)}px,${y(a)}px) scale(.8)`, opacity: 0 }, { transform: `translate(${x(a)}px,${y(a)}px) scale(1)`, opacity: 1, offset: .15 }, { transform: `translate(${x(b) + i * 8}px,${y(b)}px) scale(.8) rotate(200deg)`, opacity: 1, offset: .85 }, { transform: `translate(${x(b) + i * 8}px,${y(b)}px) scale(.6) rotate(200deg)`, opacity: 0 }], { duration: 620 });
  }
  function drop(from, n) { // 10捨て・12ボンバー：札が下へ落ちて消える
    const a = from.getBoundingClientRect(), x = a.left + a.width / 2 - innerWidth / 2, y = a.top + a.height / 2 - innerHeight / 2;
    cards(over(null, 900), n, i => [{ transform: `translate(${x + i * 14}px,${y}px)`, opacity: 1 }, { transform: `translate(${x + i * 26 - 30}px,${y + 170}px) rotate(${i % 2 ? 120 : -120}deg)`, opacity: 0 }], { duration: 560, easing: 'ease-in' });
  }
  function goal(p, name) { // 上がったとき：1位は王冠と紙吹雪、2位は小さめ、3位と4位は静かに落ちる
    const ms = p ? 1300 : 2000, e = over(null, ms), t = document.createElement('div'); e.classList.add('goal', 'g' + p); t.className = 'gt';
    t.innerHTML = (p ? '' : '<svg viewBox="0 0 100 60" aria-hidden="true"><path d="M6 56V14l24 20L50 4l20 30 24-20v42z" fill="#0d0d0f"/></svg>') ; const w = document.createElement('b'); t.append(w); letters(w, name, p ? 104 : 116); e.append(t);
    if (p === 3) anim(t, [{ transform: 'none' }, { transform: 'none', offset: .55 }, { transform: 'translateY(26px) rotate(7deg)' }], { duration: 800, fill: 'forwards', easing: 'ease-in' });
    if (p === 0) { const s = t.querySelector('svg'); anim(s, [{ transform: 'translateY(-300px) rotate(-30deg)' }, { transform: 'translateY(8px) rotate(4deg)', offset: .7 }, { transform: 'none' }], { duration: 620, delay: 200, fill: 'backwards', easing: 'ease-in' }); flash(LIME); S.raise(); buzz([40, 60, 40, 60, 120]);
      for (let i = 0; i < 36; i++) { const x = (Math.random() - .5) * innerWidth; bit(e, 'paper', { background: ['#0d0d0f', WHITE, CORAL][i % 3], left: `calc(50% + ${x}px)` }, [{ transform: 'translateY(-20px) rotate(0)' }, { transform: `translateY(${innerHeight + 40}px) rotate(${360 + Math.random() * 540}deg)` }], { duration: 1100 + Math.random() * 800, delay: Math.random() * 500, easing: 'linear' }); } }
    else if (p === 1) { rays(e, 16, 190, [LIME, WHITE], 900); S.raise(); buzz(60); } else { S.fall(); buzz(80); }
    anim(e, [{ opacity: 1 }, { opacity: 1, offset: .88 }, { opacity: 0 }], { duration: ms, fill: 'forwards' }); return ms;
  }
  // 相場の最後：損益 → 倍率 → 合計の順に叩きつける。終わるまでのミリ秒を返す
  function times(raw, mult, total, up) {
    const e = over(null, 2900); e.classList.add('goal', 'times'); const put = (at, cls, text, max, f) => setTimeout(() => { const b = document.createElement('b'); b.className = cls; letters(b, text, max); e.append(b); f(); }, at);
    put(0, 'a', raw, 84, () => S.flip()); put(650, 'x', `×${mult}倍`, 104, () => { S.cut(); buzz(40); shake(e, 8); }); put(1450, 'sum ' + (up ? 'up' : 'down'), total, 128, () => { flash(up ? LIME : CORAL); (up ? S.raise : S.blast)(); buzz([40, 40, 80]); if (up) rays(e, 16, 220, [LIME, WHITE], 900); });
    return 2800;
  }
  const bomb = '<svg viewBox="0 0 100 110" aria-hidden="true"><path d="M58 28q4-20 22-16" fill="none" stroke="#f2f2f2" stroke-width="5" stroke-linecap="round"/><circle cx="82" cy="12" r="8" fill="#ff8a7a" class="spark"/><rect x="42" y="22" width="24" height="14" rx="3" fill="#f2f2f2"/><circle cx="50" cy="68" r="38" fill="#28282e" stroke="#f2f2f2" stroke-width="5"/><path d="M28 60q4-14 17-18" fill="none" stroke="#a8a8b0" stroke-width="5" stroke-linecap="round"/></svg>';
  // 音の準備。ブラウザは、画面を一度押すまで音を止めていることが多い
  function renew() { const c = ctx; ctx = master = null; if (c && c.state !== 'closed') c.close().catch(() => {}); return wake(); } // 音の装置が壊れたとき、作り直す
  function wake() { const A = root.AudioContext || root.webkitAudioContext; if (ctx && ctx.state === 'closed') ctx = master = null; if (!ctx && A) ctx = new A({ latencyHint: 'balanced' }); if (ctx && ctx.state !== 'running') ctx.resume().catch(() => {}); return ctx; }
  // Safari は、開いた画面の先頭のボタン（戻る など）に選択の枠を付ける。枠はキーボードで動かしているときだけ出す
  const hand = document.documentElement.classList; hand.add('tap');
  document.addEventListener('pointerdown', () => hand.add('tap'), true);
  document.addEventListener('keydown', e => { if (e.key === 'Tab' || /^Arrow/.test(e.key) && !e.target.closest('input')) hand.remove('tap'); }, true);
  // 押した瞬間に必ず反応する
  document.addEventListener('pointerdown', e => {
    wake();
    const b = e.target.closest && e.target.closest('button'); if (!b) return;
    if (b.disabled || b.getAttribute('aria-disabled') === 'true') { S.off(); shake(b, 4); return; }
    buzz(12); b.classList.add('hit'); setTimeout(() => b.classList.remove('hit'), 130);
  }, true);
  root.FX = { audio: () => ctx, wake, renew, out, kit: n => { kit = KIT[n] || KIT.home; }, S, buzz, anim, pop, shake, burst, flash, role, pass, drop, goal, times, bomb, calm, mute: v => { muted = v; }, get muted() { return muted; } };
})(window);
