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
  const KIT = { home: ['triangle', 520, [523, 659, 784, 1047]], poker: ['sine', 390, [392, 494, 587, 740]], blackjack: ['sawtooth', 330, [330, 392, 494, 659]], hilo: ['square', 660, [523, 659, 784, 1047, 1319, 1568]], daifugo: ['triangle', 440, [440, 554, 659, 880]], bomb: ['square', 220, [196, 294, 392, 587]], market: ['sawtooth', 880, [440, 880, 1320]] };
  let kit = KIT.home; const loud = { sine: .16, triangle: .12, square: .05, sawtooth: .06 };
  const S = {
    tap: () => tone(kit[1], .07, { to: kit[1] * 1.46, type: kit[0], vol: loud[kit[0]] }), off: () => tone(170, .09, { type: 'square', vol: .05 }),
    flip: () => tone(2600, .12, { noise: 1, to: 500, vol: .16 }), say: () => { tone(330, .07); tone(440, .08, { at: .07 }); },
    raise: () => kit[2].slice(0, 3).forEach((f, i) => tone(f, .16, { at: i * .07, type: kit[0], vol: loud[kit[0]] * 1.1 })),
    roll: () => { for (let i = 0; i < 12; i++) tone(150, .05, { at: i * .07, noise: 1, vol: .1 + i * .012 }); },
    whoosh: () => tone(500, .18, { noise: 1, to: 2600, vol: .16 }), tick: hot => tone(hot ? 1250 : 850, .035, { type: 'square', vol: .05 }),
    boom: () => { tone(900, .9, { noise: 1, to: 50, vol: .5 }); tone(110, .7, { to: 30, type: 'sine', vol: .4 }); },
    buy: () => { tone(440, .08); tone(660, .12, { at: .06 }); }, sell: () => { tone(660, .08); tone(440, .12, { at: .06 }); }, close: () => { tone(880, .07); tone(1175, .16, { at: .06 }); },
    win: () => kit[2].forEach((f, i) => tone(f, .28, { at: i * .1, type: kit[0], vol: loud[kit[0]] })), lose: () => [330, 277, 220].forEach((f, i) => tone(f, .3, { at: i * .15, vol: .12 }))
  };
  const buzz = p => { if (!muted && navigator.vibrate) try { navigator.vibrate(p); } catch { /* 使えない端末もある */ } };
  const anim = (el, k, o) => el && !calm && el.animate ? el.animate(k, o) : null;
  const pop = (el, s = 1.18) => anim(el, [{ transform: 'scale(1)' }, { transform: `scale(${s})` }, { transform: 'scale(1)' }], { duration: 260, easing: 'ease-out' });
  const shake = (el, n = 8) => anim(el, [0, -n, n, -n * .6, n * .6, 0].map(x => ({ transform: `translateX(${x}px)` })), { duration: 380 });
  function burst(text, cls = '') { // 画面の真ん中に大きく出す言葉
    const e = document.createElement('p'); e.className = 'burst ' + cls; e.textContent = text; document.body.append(e);
    anim(e, [{ transform: 'translateY(-50%) scale(.8)', opacity: 0 }, { transform: 'translateY(-50%)', opacity: 1, offset: .15 }, { transform: 'translateY(-50%)', opacity: 1, offset: .88 }, { transform: 'translateY(-50%) scale(.96)', opacity: 0 }], { duration: 900, fill: 'forwards' });
    setTimeout(() => e.remove(), 900);
  }
  function flash(color) { const e = document.createElement('div'); e.className = 'flash'; e.style.background = color; document.body.append(e); anim(e, [{ opacity: .45 }, { opacity: 0 }], { duration: 320, fill: 'forwards' }); setTimeout(() => e.remove(), calm ? 60 : 320); }
  const bomb = '<svg viewBox="0 0 100 110" aria-hidden="true"><path d="M58 28q4-20 22-16" fill="none" stroke="#f2f2f2" stroke-width="5" stroke-linecap="round"/><circle cx="82" cy="12" r="8" fill="#ff8a7a" class="spark"/><rect x="42" y="22" width="24" height="14" rx="3" fill="#f2f2f2"/><circle cx="50" cy="68" r="38" fill="#28282e" stroke="#f2f2f2" stroke-width="5"/><path d="M28 60q4-14 17-18" fill="none" stroke="#a8a8b0" stroke-width="5" stroke-linecap="round"/></svg>';
  // 音の準備。ブラウザは、画面を一度押すまで音を止めていることが多い
  function wake() { const A = root.AudioContext || root.webkitAudioContext; if (!ctx && A) ctx = new A({ latencyHint: 'balanced' }); if (ctx && ctx.state !== 'running') ctx.resume().catch(() => {}); return ctx; }
  // 押した瞬間に必ず反応する
  document.addEventListener('pointerdown', e => {
    wake();
    const b = e.target.closest && e.target.closest('button'); if (!b) return;
    if (b.disabled || b.getAttribute('aria-disabled') === 'true') { S.off(); shake(b, 4); return; }
    buzz(12); b.classList.add('hit'); setTimeout(() => b.classList.remove('hit'), 130);
  }, true);
  root.FX = { audio: () => ctx, wake, out, kit: n => { kit = KIT[n] || KIT.home; }, S, buzz, anim, pop, shake, burst, flash, bomb, calm, mute: v => { muted = v; } };
})(window);
