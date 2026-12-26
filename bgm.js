// BGM。音源ファイルは使わず、その場で音を鳴らして曲にする（すべて自作）
(function (root) {
  'use strict';
  const hz = n => 440 * 2 ** ((n - 69) / 12);
  // 1小節＝16きざみ。chords は［一番下の音, 和音］。bass・lead の数字は和音の何番目の音か、x は鳴らす印
  const m7 = [0, 3, 7, 10], M7 = [0, 4, 7, 11], d7 = [0, 4, 7, 10], m9 = [0, 3, 7, 14], sus = [0, 5, 7, 10];
  // 楽器：low＝ベース、mid＝和音、top＝メロディ。［音色, 明るさ（Hz）, 大きさ, 長さ］。drum は太鼓の種類
  const TRACKS = {
    // 選択画面：ゆったりしたローファイ
    home: { bpm: 84, swing: .16, drum: 'soft', low: ['sine', 500, .24, 3], mid: ['triangle', 900, .05, 7], top: ['sine', 2500, .06, 3], oct: 24, chords: [[45, m9], [41, M7], [48, M7], [43, d7]], kick: 'x.....x.x.......', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.xx', comp: 'x.....x.........', bass: '0.....0.2.....1.', lead: '..3...2...1...2.' },
    // ポーカー：夜のジャズ。太鼓は軽く、ベースが歩く
    poker: { bpm: 96, swing: .33, drum: 'brush', low: ['triangle', 420, .34, 3.6], mid: ['sine', 1800, .05, 2.5], top: ['triangle', 1500, .07, 3], oct: 24, chords: [[38, m9], [43, d7], [48, M7], [45, d7]], kick: '................', snare: '....x.......x...', hat: 'x...x..xx...x..x', comp: '...x......x.....', bass: '0...1...2...3...', lead: '...3..2....1..2.' },
    // ブラックジャック：はねるファンク。手拍子と切れのいい和音
    blackjack: { bpm: 106, swing: .08, drum: 'clap', low: ['sawtooth', 420, .2, 1.3], mid: ['square', 1500, .026, .8], top: ['sawtooth', 1300, .05, 1.4], oct: 24, chords: [[40, m7], [40, m7], [45, m7], [47, d7]], kick: 'x..x..x...x..x..', snare: '....x.......x...', hat: 'xxx.xxx.xxx.xxxx', comp: '..x..x....x..x..', bass: '0..0..3.0.02.3..', lead: '........3.2.1.0.' },
    // ハイ＆ロー：昔のゲーム機風。階段のように上がって下がる
    hilo: { bpm: 126, swing: 0, drum: 'chip', low: ['square', 900, .1, 1.6], mid: ['square', 3000, 0, 1], top: ['square', 5000, .085, .9], oct: 24, always: true, chords: [[48, M7], [45, m7], [41, M7], [43, d7]], kick: 'x...x...x...x...', snare: '....x.......x...', hat: '..x...x...x...x.', comp: '................', bass: '0...0...2...0...', lead: '0123321001233210' },
    // 爆弾チキン：時計の音と低いうなりだけ
    bomb: { bpm: 100, swing: 0, drum: 'clock', low: ['sawtooth', 210, .26, 1.7], mid: ['sawtooth', 380, .035, 15], top: ['sine', 4000, .05, 5], oct: 36, chords: [[40, [0, 3, 6, 9]], [40, [0, 3, 6, 9]], [41, [0, 3, 6, 9]], [39, [0, 3, 6, 9]]], kick: 'x..x............', snare: '................', hat: 'x...x...x...x...', comp: 'x...............', bass: '0.0.0.0.0.0.0.0.', lead: '........3.......' },
    // ひとり相場：四つ打ちのテクノ
    market: { bpm: 128, swing: 0, drum: 'house', low: ['sawtooth', 600, .16, 1.1], mid: ['sawtooth', 1100, .022, 2.4], top: ['sawtooth', 2200, .032, 1], oct: 24, chords: [[45, m7], [45, m7], [41, M7], [43, d7]], kick: 'x...x...x...x...', snare: '....x.......x...', hat: '..x...x...x...x.', comp: '..x..x..x..x..x.', bass: '..00..00..00..02', lead: '0.2.3.2.1.2.3.2.' }
  };
  const TEMPO = [1, 1.1, 1.24]; // ピンチのとき（1・2）は速くなり、刻みと警告の音が増える
  const noise = new WeakMap();
  const env = (c, out, t, dur, vol) => { const g = c.createGain(); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(vol, t + .006); g.gain.exponentialRampToValueAtTime(.0001, t + dur); g.connect(out); return g; };
  function osc(c, out, f, t, dur, vol, type = 'sine', to, cut) {
    const o = c.createOscillator(); if (cut) { const q = c.createBiquadFilter(); q.type = 'lowpass'; q.frequency.value = cut; q.connect(out); out = q; } o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur); o.connect(env(c, out, t, dur, vol)); o.start(t); o.stop(t + dur + .02); }
  function hiss(c, out, f, t, dur, vol, type) {
    if (!noise.has(c)) { const b = c.createBuffer(1, c.sampleRate / 2, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; noise.set(c, b); }
    const s = c.createBufferSource(), q = c.createBiquadFilter(); s.buffer = noise.get(c); q.type = type; q.frequency.value = f; s.connect(q); q.connect(env(c, out, t, dur, vol)); s.start(t); s.stop(t + dur + .02);
  }
  function step(c, out, k, i, t, len, heat) { // 1きざみ分の音を予約する
    const s = i % 16, [low, notes] = k.chords[Math.floor(i / 16) % k.chords.length], on = p => p[s] !== '.', tone = n => low + notes[+n];
    const play = (p, f, to = 1) => osc(c, out, hz(f), t, len * p[3], p[2] * to, p[0], 0, p[1]), d = k.drum, hat = on(k.hat) || (heat && s % 2 === 0) || heat > 1;
    if (on(k.kick)) d === 'chip' ? osc(c, out, 220, t, .07, .12, 'square', 60) : d === 'clock' ? osc(c, out, 62, t, .22, .34, 'sine', 40) : osc(c, out, d === 'house' ? 165 : 120, t, .17, d === 'house' ? .4 : .28, 'sine', 45);
    if (on(k.snare)) d === 'clap' ? [0, .012, .026].forEach(x => hiss(c, out, 1500, t + x, .08, .11, 'bandpass')) : d === 'brush' ? hiss(c, out, 3200, t, .2, .05, 'bandpass') : d === 'chip' ? hiss(c, out, 3000, t, .05, .07, 'highpass') : hiss(c, out, 1800, t, .12, .1, 'bandpass');
    if (hat) d === 'clock' ? osc(c, out, s % 8 ? 1500 : 2000, t, .035, .07, 'square', 0, 3500) : d === 'house' ? hiss(c, out, 8000, t, .07, .05, 'highpass') : d === 'brush' ? hiss(c, out, 6000, t, .09, .03, 'highpass') : hiss(c, out, 7500, t, .035, s % 4 ? .025 : .04, 'highpass');
    if (on(k.bass)) play(k.low, tone(k.bass[s]));
    if (on(k.comp)) notes.forEach(n => play(k.mid, low + 12 + n));
    if (on(k.lead) && (k.always || Math.floor(i / 64) % 2 || heat)) play(k.top, tone(k.lead[s]) + k.oct); // メロディは4小節ごとに出たり休んだり
    if (heat > 1 && s % 8 === 0) osc(c, out, hz(low + 36 + (s ? 1 : 0)), t, len * 1.6, .035, 'square');
  }
  const lenOf = (k, heat) => 15 / (k.bpm * TEMPO[heat]), late = (k, i, len) => i % 2 ? k.swing * len : 0;

  let on = true, name = null, bus = null, at = 0, next = 0, hot = 0;
  function drop() { if (!bus) return; const b = bus, c = b.context; bus = null; b.gain.cancelScheduledValues(c.currentTime); b.gain.setTargetAtTime(0, c.currentTime, .08); setTimeout(() => b.disconnect(), 600); }
  function tick() {
    const c = root.FX && FX.audio(); if (!c || c.state !== 'running') return; if (!on || !name || document.hidden) return drop();
    if (!bus) { bus = c.createGain(); bus.gain.value = .55; bus.connect(c.destination); next = c.currentTime + .08; }
    if (next < c.currentTime) next = c.currentTime + .03;
    const k = TRACKS[name]; while (next < c.currentTime + .25) { const len = lenOf(k, hot); step(c, bus, k, at, next + late(k, at, len), len, hot); at++; next += len; }
  }
  if (root.document) { setInterval(tick, 60); document.addEventListener('visibilitychange', tick); }
  root.BGM = {
    play(n) { if (n === name) return; drop(); name = n; at = 0; hot = 0; }, heat(h) { hot = h; }, on(v) { on = v; tick(); }, state: () => ({ on, name, hot, at, playing: !!bus }),
    TRACKS, render(c, n, heat, bars) { const k = TRACKS[n], len = lenOf(k, heat), g = c.createGain(); g.gain.value = .55; g.connect(c.destination); for (let i = 0; i < bars * 16; i++) step(c, g, k, i, i * len + late(k, i, len), len, heat); return len * bars * 16; }
  };
})(window);
