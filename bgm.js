// BGM。music/ の曲を場面ごとに流す（出典は music/CREDITS.txt）。曲は、流すときに1つずつ読み込む
(function (root) {
  'use strict';
  const SAME = {}; // 専用の曲がないゲームは { ゲーム: 借りる曲 } と書く
  const RATE = [1, 1.05, 1.1], VOL = .4; // ピンチのとき（1・2）は少し速くなる
  const el = new Audio(); el.loop = true; el.preload = 'auto'; el.preservesPitch = el.webkitPreservesPitch = false; // 音の高さを保ったまま速くすると、音がざらつく
  let on = true, name = null, now = null, got = null, hot = 0, gain = null, ready = false, timer = 0, last = -1, still = 0; const files = {};
  const fade = (v, sec) => { if (gain) gain.gain.setTargetAtTime(v, gain.context.currentTime, sec / 3); };
  const wanted = () => on && !document.hidden ? name : null;
  // 曲は読み込みながら鳴らす。途中で止まった曲（broken）だけ、全部読み込んでから鳴らし直す
  const broken = {};
  const file = n => files[n] = files[n] || fetch(`music/${n}.mp3`).then(x => { if (!x.ok) throw new Error(x.status); return x.blob(); }).then(b => URL.createObjectURL(b)).catch(e => { delete files[n]; throw e; });
  function sync() { // いま流すべき曲と、実際に流れている曲を合わせる。曲を変えるときは一度小さくする
    clearTimeout(timer); if (!ready) return; const want = wanted();
    if (want !== now && !el.paused) { fade(0, .25); timer = setTimeout(() => { el.pause(); sync(); }, 280); return; }
    if (!want) return; now = want; if (got === want) return start(); const n = SAME[want] || want;
    if (!broken[n]) { got = want; el.src = `music/${n}.mp3`; return start(); }
    file(n).then(url => { if (now !== want || got === want || wanted() !== want) return; got = want; el.src = url; start(); }).catch(() => { /* 下の見張りがもう一度試す */ });
  }
  function start() { const c = gain.context; if (c.state !== 'running') c.resume().catch(() => {}); el.defaultPlaybackRate = el.playbackRate = RATE[hot]; if (el.paused) el.play().catch(() => {}); fade(VOL, 1); }
  // 見張り。流れているはずなのに止まっていたら、鳴らし直す
  setInterval(() => {
    const want = wanted(); if (!ready || !want) { last = -1; still = 0; return; } if (want !== now || got !== want) return sync();
    if (gain.context.state !== 'running') return start(); // まだ許可が出ていない、または電話などで中断された
    still = !el.paused && el.currentTime !== last ? 0 : still + 1; last = el.currentTime; if (!still) return;
    if (el.error || still > (el.networkState === 2 ? 10 : 3)) { broken[SAME[want] || want] = 1; got = null; still = 0; el.pause(); sync(); } else start();
  }, 1000);
  function open() { // 開いたときに曲を読み込んでおく。すぐ鳴らせるブラウザなら、その場で鳴る
    const c = FX.wake(); if (!c || ready) return; ready = true; gain = c.createGain(); gain.gain.value = 0; c.createMediaElementSource(el).connect(gain); gain.connect(FX.out());
  }
  // 鳴らしてよくなるのは、画面を一度押してから。スマホは指を離したときに許可が出るので、両方で試す
  for (const n of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) document.addEventListener(n, () => { open(); if (ready && (el.paused || FX.wake().state !== 'running')) sync(); }, true);
  document.addEventListener('visibilitychange', sync);
  root.BGM = {
    play(n) { if (n === name) return; name = n; hot = 0; if (on) open(); sync(); }, on(v) { on = v; if (v && name) open(); sync(); },
    heat(h) { if (h === hot) return; hot = h; if (now === name) el.playbackRate = RATE[h]; },
    state: () => ({ on, name, now, hot, playing: !el.paused, at: el.currentTime, rate: el.playbackRate, vol: gain ? gain.gain.value : 0, err: el.error && el.error.message })
  };
})(window);
