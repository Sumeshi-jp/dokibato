// BGM。曲はすべて自作（tools/music.js で作る）。1曲を全部読み込んでから、メモリの上でくり返すので、通信が遅れても途切れない
(function (root) {
  'use strict';
  const SAME = { blackjack: 'poker', hilo: 'poker', gomoku: 'poker', gravity: 'daifugo' }; // ほかのゲームと同じ曲を使うゲーム
  const BPM = { home: 78, poker: 104, bomb: 138, market: 116, daifugo: 126 }; // どの曲も4拍×16小節
  const VOL = [.4, .45, .5], HEAD = .5; // ピンチのとき（1・2）は少し大きくする。ファイルの頭0.5秒は、つなぎ目用の余り
  let on = true, name = null, hot = 0, cur = null, ready = false, err = null; const songs = {};
  const song = n => SAME[n] || n, wanted = () => on && !document.hidden && name ? song(name) : null;
  const load = (c, n) => songs[n] = songs[n] || fetch(`music/${n}.mp3`).then(x => { if (!x.ok) throw new Error(x.status); return x.arrayBuffer(); }).then(b => new Promise((ok, no) => c.decodeAudioData(b, ok, no))).then(b => { err = null; return songs[n].buf = b; }).catch(e => { delete songs[n]; err = String(e && e.message || e); });
  function sync() { // いま流すべき曲と、実際に流れている曲を合わせる
    if (!ready) return; const c = FX.wake(), want = wanted(); if (cur && cur.n !== want) stop(c); if (!want || cur) return;
    for (const k in songs) if (k !== 'home' && k !== 'win' && k !== want && songs[k].buf) delete songs[k]; // メモリをためない
    const p = load(c, want); if (!p.buf) { p.then(b => { if (b && wanted() === want) sync(); }); return; }
    const s = c.createBufferSource(), g = c.createGain(); s.buffer = p.buf; s.loop = true; s.loopStart = HEAD; s.loopEnd = HEAD + 3840 / BPM[want]; g.gain.value = 0; s.connect(g); g.connect(FX.out()); s.start(0, HEAD); cur = { n: want, s, g, t: c.currentTime }; fade(VOL[hot], .5);
  }
  const fade = (v, sec) => { const c = FX.audio(); cur.g.gain.cancelScheduledValues(c.currentTime); cur.g.gain.setTargetAtTime(v, c.currentTime, sec / 3); };
  function stop(c) { fade(0, .25); cur.s.stop(c.currentTime + .4); cur = null; }
  // 勝利曲。どのゲームで勝っても同じ曲を1回だけ鳴らす。長さ（ミリ秒）を返し、鳴らせないときは 0
  let win = null;
  function jingle() {
    const c = FX.audio(), b = songs.win && songs.win.buf; if (!ready || !c || c.state !== 'running' || !b || FX.muted) return 0;
    const s = c.createBufferSource(), g = c.createGain(); s.buffer = b; g.gain.value = .6; s.connect(g); g.connect(FX.out()); s.start(); win = { s, g }; s.onended = () => { if (win && win.s === s) win = null; }; return b.duration * 1000;
  }
  function hush() { if (!win) return; const c = FX.audio(); win.g.gain.setTargetAtTime(0, c.currentTime, .06); win.s.stop(c.currentTime + .3); win = null; }
  function open() { if (ready || !FX.wake()) return; ready = true; load(FX.audio(), 'win'); } // 開いたときに曲を読み込んでおく。すぐ鳴らせるブラウザなら、その場で鳴る
  // 鳴らしてよくなるのは、画面を一度押してから。スマホは指を離したときに許可が出るので、両方で試す。電話などで中断されたときの復帰も兼ねる
  for (const n of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) document.addEventListener(n, () => { open(); if (!cur || FX.audio().state !== 'running') sync(); }, true);
  document.addEventListener('visibilitychange', sync);
  setInterval(() => { if (ready && wanted() && (!cur || FX.audio().state !== 'running')) sync(); }, 1500); // 読み込みに失敗した曲や、中断された音をもう一度試す
  root.BGM = { jingle,
    play(n) { if (n === name) return; name = n; if (n && n !== 'home') hush(); hot = 0; if (on) open(); sync(); }, on(v) { on = v; if (v && name) open(); sync(); },
    heat(h) { if (h === hot) return; hot = h; if (cur && cur.n === song(name)) fade(VOL[h], 1.5); },
    state: () => ({ on, name, now: cur && cur.n, hot, playing: !!cur && FX.audio().state === 'running', at: cur ? FX.audio().currentTime - cur.t : 0, vol: cur ? cur.g.gain.value : 0, err })
  };
})(window);
