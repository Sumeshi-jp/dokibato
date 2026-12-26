// BGM。music/ の曲を場面ごとに流す（出典は music/CREDITS.txt）。曲は、流すときに1つずつ読み込む
(function (root) {
  'use strict';
  const SAME = { daifugo: 'poker' }; // 専用の曲が決まるまで、同じ曲を使う
  const RATE = [1, 1.05, 1.1], VOL = .4; // ピンチのとき（1・2）は少し速くなる
  const el = new Audio(); el.loop = true; el.preload = 'none';
  let on = true, name = null, now = null, hot = 0, gain = null, ready = false, timer = 0;
  const fade = (v, sec) => { if (gain) gain.gain.setTargetAtTime(v, gain.context.currentTime, sec / 3); };
  function sync() { // いま流すべき曲と、実際に流れている曲を合わせる。曲を変えるときは一度小さくする
    clearTimeout(timer); if (!ready) return; const want = on && !document.hidden ? name : null;
    if (want !== now && !el.paused) { fade(0, .25); timer = setTimeout(() => { el.pause(); sync(); }, 280); return; }
    if (!want) return; if (want !== now) { now = want; el.src = `music/${SAME[want] || want}.mp3`; }
    el.defaultPlaybackRate = el.playbackRate = RATE[hot]; if (el.paused) el.play().catch(() => { /* 次に押したときにもう一度試す */ }); fade(VOL, .5);
  }
  // 音は、画面を一度押すまで鳴らせない決まりになっている
  document.addEventListener('pointerdown', () => {
    const c = FX.audio(); if (!c) return;
    if (!ready) { ready = true; gain = c.createGain(); gain.gain.value = 0; c.createMediaElementSource(el).connect(gain); gain.connect(c.destination); }
    if (el.paused) sync();
  }, true);
  document.addEventListener('visibilitychange', sync);
  root.BGM = {
    play(n) { if (n === name) return; name = n; hot = 0; sync(); }, on(v) { on = v; sync(); },
    heat(h) { if (h === hot) return; hot = h; if (now === name) el.playbackRate = RATE[h]; },
    state: () => ({ on, name, now, hot, playing: !el.paused, at: el.currentTime, rate: el.playbackRate, vol: gain ? gain.gain.value : 0, err: el.error && el.error.message })
  };
})(window);
