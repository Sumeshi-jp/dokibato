// BGM。音源ファイルは使わず、その場で音を鳴らして曲にする（すべて自作）
(function (root) {
  'use strict';
  const hz = n => 440 * 2 ** ((n - 69) / 12);
  // 1小節＝16きざみ。chords は［一番下の音, 和音］。bass・lead の数字は和音の何番目の音か、x は鳴らす印
  const m7 = [0, 3, 7, 10], M7 = [0, 4, 7, 11], d7 = [0, 4, 7, 10], m9 = [0, 3, 7, 14], sus = [0, 5, 7, 10];
  const TRACKS = {
    home: { bpm: 88, swing: .14, wave: 'triangle', chords: [[45, m9], [41, M7], [48, M7], [43, d7]], kick: 'x.....x.x.......', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.xx', comp: 'x.....x.........', bass: '0.....0.2.....1.', lead: '..3...2...1...2.' },
    poker: { bpm: 82, swing: .24, wave: 'sine', chords: [[38, m9], [43, d7], [48, M7], [45, d7]], kick: 'x.........x.....', snare: '............x...', hat: 'x...x.xxx...x.xx', comp: '......x.......x.', bass: '0...1...2...3...', lead: '....3.2.......1.' },
    blackjack: { bpm: 102, swing: .1, wave: 'triangle', chords: [[40, m7], [40, m7], [45, m7], [47, d7]], kick: 'x..x..x...x.....', snare: '....x.......x..x', hat: 'x.xxx.xxx.xxx.xx', comp: '..x.......x..x..', bass: '0..0..3.0.2.3...', lead: '........3.2.1.0.' },
    hilo: { bpm: 112, swing: 0, wave: 'triangle', chords: [[45, m7], [47, m7], [48, M7], [50, sus]], kick: 'x...x...x...x...', snare: '....x.......x...', hat: '..x...x...x...x.', comp: 'x...............', bass: '0.0...0.0.0...2.', lead: '0.1.2.3.3.2.1.2.' },
    bomb: { bpm: 104, swing: 0, wave: 'square', chords: [[40, m7], [40, m7], [41, M7], [39, d7]], kick: 'x.......x.......', snare: '............x...', hat: 'x...x...x...x...', comp: '................', bass: '0.0.0.0.0.0.0.1.', lead: '....2.......1...' },
    market: { bpm: 122, swing: 0, wave: 'triangle', chords: [[45, m7], [41, M7], [43, d7], [40, m7]], kick: 'x...x...x...x...', snare: '....x.......x...', hat: '..x...x...x...xx', comp: 'x.....x.....x...', bass: '..0...0...0...2.', lead: '0.2.3.2.1.2.3.2.' }
  };
  const TEMPO = [1, 1.1, 1.24]; // ピンチのとき（1・2）は速くなり、刻みと警告の音が増える
  const noise = new WeakMap();
  const env = (c, out, t, dur, vol) => { const g = c.createGain(); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(vol, t + .006); g.gain.exponentialRampToValueAtTime(.0001, t + dur); g.connect(out); return g; };
  function osc(c, out, f, t, dur, vol, type = 'sine', to) { const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur); o.connect(env(c, out, t, dur, vol)); o.start(t); o.stop(t + dur + .02); }
  function hiss(c, out, f, t, dur, vol, type) {
    if (!noise.has(c)) { const b = c.createBuffer(1, c.sampleRate / 2, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; noise.set(c, b); }
    const s = c.createBufferSource(), q = c.createBiquadFilter(); s.buffer = noise.get(c); q.type = type; q.frequency.value = f; s.connect(q); q.connect(env(c, out, t, dur, vol)); s.start(t); s.stop(t + dur + .02);
  }
  function step(c, out, k, i, t, len, heat) { // 1きざみ分の音を予約する
    const s = i % 16, [low, notes] = k.chords[Math.floor(i / 16) % k.chords.length], on = p => p[s] !== '.', tone = n => low + notes[+n];
    if (on(k.kick)) osc(c, out, 130, t, .16, .3, 'sine', 45);
    if (on(k.snare)) hiss(c, out, 1800, t, .11, .1, 'bandpass');
    if (on(k.hat) || (heat && s % 2 === 0) || heat > 1) hiss(c, out, 7500, t, .035, s % 4 ? .03 : .045, 'highpass');
    if (on(k.bass)) osc(c, out, hz(tone(k.bass[s])), t, len * 2.6, .2, 'triangle');
    if (on(k.comp)) notes.forEach(n => osc(c, out, hz(low + 12 + n), t, len * 5, .035, 'triangle'));
    if (on(k.lead) && (Math.floor(i / 64) % 2 || heat)) osc(c, out, hz(tone(k.lead[s]) + 24), t, len * 2.4, k.wave === 'square' ? .028 : .06, k.wave); // メロディは4小節ごとに出たり休んだり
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
