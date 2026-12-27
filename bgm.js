// BGM。曲はCC0（出典は music/CREDITS.txt）、勝利曲だけ自作。1曲を全部読み込んでから、メモリの上でくり返すので、通信が遅れても途切れない
(function (root) {
  'use strict';
  const LEN = { home: 44.651179, poker: 55.639841, blackjack: 11.294127, hilo: 44.444467, daifugo: 121.52644, bomb: 81.89576, market: 177.598299, gravity: 92.844331, gomoku: 236.19229 }; // くり返す長さ（秒）。曲を替えたら必ず直す
  const SAME = { secret: 'gomoku', wolf: 'market' }; let quiet = 1; // 話して遊ぶゲームは、ほかのゲームの曲を小さめに流す
  const VOL = [.4, .45, .5], HEAD = .5; // ピンチのとき（1・2）は少し大きくする。ファイルの頭0.5秒は、つなぎ目用の余り
  let on = true, name = null, hot = 0, cur = null, ready = false, err = null; const songs = {}, slow = {};
  const wanted = () => on && !document.hidden && name ? name : null;
  // 読み込みが固まったら、あきらめて取り直す。遅い回線でも終わるよう、待つ時間は15秒から2倍ずつ延ばす
  const limit = (n, f) => new Promise((ok, no) => { const a = new AbortController(), ms = slow[n] || 15000, t = setTimeout(() => { slow[n] = Math.min(ms * 2, 240000); no(new Error('timeout')); a.abort(); }, ms); f(a.signal).then(ok, no).finally(() => clearTimeout(t)); });
  const load = (c, n) => songs[n] = songs[n] || limit(n, signal => fetch(`music/${n}.mp3`, { signal }).then(x => { if (!x.ok) throw new Error(x.status); return x.arrayBuffer(); }).then(b => new Promise((ok, no) => c.decodeAudioData(b, ok, no)))).then(b => { err = null; return songs[n].buf = b; }).catch(e => { delete songs[n]; err = String(e && e.message || e); });
  // iPhoneの消音モードでも鳴らす。その間はほかのアプリの音楽が止まるので、BGMがオフのときと、画面を離れている間は元に戻す
  function session() { const a = navigator.audioSession, t = on && !document.hidden ? 'playback' : 'auto'; try { if (a && a.type !== t) a.type = t; } catch { /* 対応していない端末では、消音モードに従う */ } }
  const live = () => !!cur && cur.c === FX.audio() && cur.c.state === 'running'; // 本当に流れているか。作り直す前の装置の曲は、流れていないとみなす
  function sync() { // いま流すべき曲と、実際に流れている曲を合わせる
    session(); if (!ready) return; const c = FX.wake(), want = wanted(); if (cur && cur.c !== c) cur = null; if (cur && cur.n !== want) stop(c); if (!want || cur) return;
    for (const k in songs) if (k !== 'home' && k !== 'win' && k !== want && songs[k].buf) delete songs[k]; // メモリをためない
    const p = load(c, want); if (!p.buf) { p.then(b => { if (b && wanted() === want) sync(); }); return; }
    const s = c.createBufferSource(), g = c.createGain(); s.buffer = p.buf; s.loop = true; s.loopStart = HEAD; s.loopEnd = HEAD + LEN[want]; g.gain.value = 0; s.connect(g); g.connect(FX.out()); s.start(0, HEAD); cur = { n: want, c, s, g, t: c.currentTime }; s.onended = () => { if (cur && cur.s === s) { cur = null; sync(); } }; // 止めていないのに曲が終わったら、流し直す
    fade(VOL[hot] * quiet, .5);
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
  let tried = 0; // 押しても音が動き出さなかった時刻。2秒たっても止まったままなら、次に押したときに装置を作り直す
  function revive() { const c = FX.audio(); if (!ready || !c) return; if (c.state === 'running') { tried = 0; return; } if (!tried) tried = Date.now(); else if (Date.now() - tried > 2000) { tried = 0; FX.renew(); } }
  for (const n of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) document.addEventListener(n, () => { open(); revive(); if (!live()) sync(); }, true);
  document.addEventListener('visibilitychange', sync);
  let was = -1, still = 0; // 「再生中」なのに時計が進まない回数
  setInterval(() => {
    const c = FX.audio(); if (ready && c && wanted() && c.state === 'running' && c.currentTime === was) still++; else still = 0; was = c ? c.currentTime : -1; if (still >= 2) { still = 0; FX.renew(); sync(); }
    if (ready && wanted() && !live()) sync();
  }, 1500); // 読み込みに失敗した曲や、中断された音をもう一度試す
  root.BGM = { jingle,
    play(x) { const n = SAME[x] || x; if (n === name) return; quiet = SAME[x] ? .7 : 1; name = n; if (n && n !== 'home') hush(); hot = 0; if (on) open(); sync(); }, on(v) { on = v; if (v && name) open(); sync(); },
    heat(h) { if (h === hot) return; hot = h; if (cur && cur.n === name) fade(VOL[h] * quiet, 1.5); },
    state: () => ({ on, name, now: cur && cur.n, hot, playing: live(), at: cur ? FX.audio().currentTime - cur.t : 0, vol: cur ? cur.g.gain.value : 0, err })
  };
})(window);
