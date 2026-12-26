// BGMを作る道具。使い方：node tools/music.js 出力フォルダ [曲名…]（WAVを書き出す。mp3への変換は tools/music.sh）
// 曲は前後に0.5秒ずつ、つながる続きを付けて書き出す。鳴らす側（bgm.js）は 0.5秒〜0.5秒+長さ をくり返す
const fs = require('fs'), path = require('path'), R = 44100, TAU = Math.PI * 2;
let seed = 1; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }, hz = n => 440 * 2 ** ((n - 69) / 12);
const NOTE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }, midi = s => { const m = /^([A-G])([#b]?)(-?\d)$/.exec(s); return NOTE[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12 * (+m[3] + 1); };

// ---- 楽器。どれも［音の列］を返す。v は強さ（0〜1） ----
const make = (sec, f) => { const n = Math.floor(sec * R), a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = f(i / R, i); const k = Math.min(n, 400); for (let i = 0; i < k; i++) a[n - 1 - i] *= i / k; return a; };
function string(f, sec, v, { soft = .5, damp = .996, pos = .18 } = {}) { // はじいた弦（Karplus-Strong）
  const p = R / f - .5, n = Math.floor(p), fr = p - n, b = new Float32Array(n); let l = 0; for (let i = 0; i < n; i++) { l += (rnd() * 2 - 1 - l) * (1 - soft); b[i] = l; } const c = b.slice(), q = Math.max(1, Math.floor(n * pos)); let mean = 0; for (let i = 0; i < n; i++) { b[i] = c[i] - c[(i + n - q) % n]; mean += b[i]; } mean /= n; let pk = 0; for (let i = 0; i < n; i++) { b[i] -= mean; pk = Math.max(pk, Math.abs(b[i])); }
  let i = 0, prev = 0, ap = 0, apx = 0; const g = (1 - fr) / (1 + fr); return make(sec, t => { const x = b[i], y = (x + prev) * .5 * damp; prev = x; const z = g * y + apx - g * ap; apx = y; ap = z; b[i] = z; i = (i + 1) % n; return x / pk * v * Math.min(1, t * 900) * Math.min(1, (sec - t) * 14); });
}
const I = {
  epiano: (f, d, v) => make(d + .5, t => { const e = Math.exp(-t * (1.1 + f / 900)) * Math.min(1, t * 350) * (t > d ? Math.exp(-(t - d) * 12) : 1); return v * e * (.8 * Math.sin(TAU * f * t + (.35 + 1.1 * v) * Math.exp(-t * 3.2) * Math.sin(TAU * f * t)) + .09 * Math.exp(-t * 9) * Math.sin(TAU * f * 7 * t) + .12 * Math.sin(TAU * f * 2 * t) * Math.exp(-t * 2)); }),
  guitar: (f, d, v) => string(f, d + .25, v, { soft: .62, damp: .9965 }), mute: (f, d, v) => string(f, Math.min(d, .16) + .05, v, { soft: .45, damp: .95 }),
  bass: (f, d, v) => { const s = string(f, d + .08, v, { soft: .86, damp: .994, pos: .3 }); return s.map((x, i) => { const t = i / R; return x * .55 + v * .5 * Math.sin(TAU * f * t) * Math.exp(-t * 1.6) * Math.min(1, t * 200) * Math.min(1, Math.max(0, d + .08 - t) * 20); }); },
  mallet: (f, d, v) => make(.9, t => v * Math.min(1, t * 700) * (Math.sin(TAU * f * t) * Math.exp(-t * 5.5) + .22 * Math.sin(TAU * f * 3.93 * t) * Math.exp(-t * 16) + .05 * Math.sin(TAU * f * 9.2 * t) * Math.exp(-t * 34))),
  reed: (f, d, v) => { let ph = 0, l = 0; return make(d + .06, t => { ph += TAU * f * (1 + .004 * Math.min(1, t * 3) * Math.sin(TAU * 5.1 * t)) / R; const s = Math.sin(ph) + .34 * Math.sin(3 * ph) + .13 * Math.sin(5 * ph) + .06 * Math.sin(2 * ph) + .02 * (rnd() * 2 - 1); l += (s - l) * .35; return v * .62 * l * Math.min(1, t * 28) * Math.min(1, Math.max(0, d + .06 - t) * 18) * (.86 + .14 * Math.exp(-t * 4)); }); },
  pad: (f, d, v) => make(d + .8, t => { const e = Math.min(1, t / .5) * Math.min(1, Math.max(0, d + .8 - t) / .8); return v * e * .33 * [-.0035, 0, .004].reduce((a, x) => a + Math.sin(TAU * f * (1 + x) * t + x * 900) + .28 * Math.sin(TAU * 2 * f * (1 + x) * t) + .1 * Math.sin(TAU * 3 * f * (1 + x) * t), 0); }),
  kick: (f, d, v) => { let p = 0; return make(.34, t => { p += TAU * (46 + 74 * Math.exp(-t * 34)) / R; return v * Math.sin(p) * Math.exp(-t * 11) * Math.min(1, t * 700); }); },
  snare: (f, d, v) => { let a = 0, b = 0; return make(.24, t => { const n = rnd() * 2 - 1; a += (n - a) * .42; b += (a - b) * .1; return v * ((a - b) * .55 * Math.exp(-t * 19) + .4 * Math.sin(TAU * 185 * t) * Math.exp(-t * 26)) * Math.min(1, t * 500); }); },
  brush: (f, d, v) => { let a = 0, b = 0; return make(.3, t => { const n = rnd() * 2 - 1; a += (n - a) * .34; b += (a - b) * .12; return v * .5 * (a - b) * Math.min(1, t * 45) * Math.exp(-t * 13); }); },
  hat: (f, d, v) => { let a = 0, l = 0; return make(.09, t => { const n = rnd() * 2 - 1; a += (n - a) * .4; l += (n - a - l) * .55; return v * .3 * l * Math.exp(-t * 58) * Math.min(1, t * 900); }); },
  ride: (f, d, v) => { let a = 0; return make(.5, t => { const n = rnd() * 2 - 1; a += (n - a) * .5; return v * .2 * ((n - a) * .35 * Math.exp(-t * 12) + .16 * (Math.sin(TAU * 3170 * t) + Math.sin(TAU * 4310 * t) * .7) * Math.exp(-t * 9)) * Math.min(1, t * 900); }); },
  clock: (f, d, v) => make(.12, t => v * .5 * (Math.sin(TAU * f * t) + .4 * Math.sin(TAU * f * 2.7 * t)) * Math.exp(-t * 60) * Math.min(1, t * 900))
};
// ---- 曲を組み立てる。拍の位置は4分音符が1 ----
function song({ bpm, bars, beats = 4, swing = 0, room = .2, lp = 7000 }, write) {
  const spb = 60 / bpm, len = Math.round(bars * beats * spb * R), L = new Float32Array(len * 2 + R * 4), W = new Float32Array(L.length), Q = new Float32Array(L.length), ev = [];
  const at = b => { const w = Math.floor(b), x = b - w; return w + (x < .5 ? x * (1 + swing) : .5 + swing / 2 + (x - .5) * (1 - swing)); }; // はねるリズム
  const put = (ins, b, note, d, v, { pan = 0, send = 1, loose = .006 } = {}) => { const n = typeof note === 'string' ? midi(note) : note, s = I[ins](n ? hz(n) : note || 0, d * spb, v * (.9 + rnd() * .2)), o = rnd() * loose; if (n && !/clock/.test(ins)) ev.push({ ins, b, d, n }); const l = Math.cos((pan + 1) * Math.PI / 4), r = Math.sin((pan + 1) * Math.PI / 4);
    for (const lap of [0, 1]) { let i = Math.round((at(b) * spb + o) * R) + lap * len; for (let k = 0; k < s.length && i < L.length; k++, i++) { L[i] += s[k] * l; W[i] += s[k] * r; Q[i] += s[k] * send; } } };
  write(put); reverb(Q, L, W, room);
  // 2周目を取り出すと、1周目の残響が頭に重なって、つなぎ目が自然になる
  const a = L.slice(len, len * 2), b = W.slice(len, len * 2); for (const x of [a, b]) { let y = 0, z = 0; const k = 1 - Math.exp(-TAU * lp / R); for (let w = 0; w < 2; w++) for (let i = 0; i < len; i++) { y += ((x[i] || 0) - y) * k; if (w) { z = y; x[i] = z; } } }
  return { a, b, len, ev, spb };
}
function reverb(q, L, W, amt) { // 小さな部屋の残響
  const D = [1557, 1783, 1999, 2311, 2609, 2903], B = D.map(n => new Float32Array(n)), P = D.map(() => 0), F = D.map(() => 0);
  for (let i = 0; i < q.length; i++) { const o = B.map((b, k) => b[P[k]]), s = o.reduce((a, x) => a + x, 0) / 3; for (let k = 0; k < 6; k++) { const x = o[k] - s; F[k] += (x - F[k]) * .38; B[k][P[k]] = q[i] * .3 + F[k] * .8; P[k] = (P[k] + 1) % D[k]; } L[i] += amt * (o[0] + o[2] - o[4]); W[i] += amt * (o[1] + o[3] - o[5]); }
}
// 和音を拍に置くのための短い書き方
const chord = (put, ins, b, notes, d, v, o) => notes.split(' ').forEach((n, i) => put(ins, b + i * .012, n, d, v, o));
// くり返す決めフレーズ：リズム（休みは負の数）と、小節ごとの音
const hook = (put, ins, bar, rhythm, bars, v, o) => bars.forEach((x, m) => { if (!x) return; const n = x.split(' '); let b = (bar + m) * 4, k = 0; for (const d of rhythm) { if (d > 0) put(ins, b, n[k++], d * .9, v, o); b += Math.abs(d); } });
const SONGS = {
  home: () => song({ bpm: 78, bars: 16, swing: .22, room: .26, lp: 5200 }, p => {
    const C = [['D3 A3 C4 F4', 'D2', 'A2'], ['G3 B3 F4 A4', 'G1', 'D2'], ['C3 G3 B3 E4', 'C2', 'G2'], ['A3 C4 E4 G4', 'A1', 'E2'], ['F3 A3 C4 E4', 'F2', 'C2'], ['G3 B3 D4 F4', 'G1', 'D2'], ['E3 G3 B3 D4', 'E2', 'B1'], ['A3 C4 E4 G4', 'A1', 'E2']];
    for (let m = 0; m < 16; m++) { const [c, r, f] = C[m % 8], b = m * 4; chord(p, 'epiano', b, c, 2.3, .2, { pan: -.2 }); chord(p, 'epiano', b + 2.5, c, 1.2, .13, { pan: -.2 }); p('bass', b, r, 1.6, .5, { send: .2 }); p('bass', b + 2.5, f, 1.2, .38, { send: .2 }); for (const x of [0, 2.5]) p('kick', b + x, 0, 1, .5, { send: .1 }); for (const x of [1, 3]) p('brush', b + x, 0, 1, .55); for (let x = 0; x < 4; x += .5) p('hat', b + x, 0, 1, x % 1 ? .14 : .22, { pan: .3, send: .3 }); }
    const M = ['A4 C5 A4 D4 F4', 'B4 D5 B4 F4 G4', 'G4 B4 G4 E4 D4', 'C5 E5 C5 A4 G4', 'A4 C5 A4 F4 E4', 'B4 D5 B4 G4 F4', 'G4 B4 D5 B4 G4', 'A4 C5 A4 E4 A4'], S = [.5, .5, .5, -.5, .5, 1.5];
    hook(p, 'guitar', 0, S, M, .27, { pan: .25 }); hook(p, 'guitar', 8, S, M, .27, { pan: .25 }); hook(p, 'mallet', 8, S, M.map((x, i) => i % 2 ? x : ''), .12, { pan: -.3 });
  }),
  poker: () => song({ bpm: 104, bars: 16, swing: .33, room: .24, lp: 5600 }, p => {
    const C = [['F3 A3 C4 E4', 'D2 F2 A2 Ab2'], ['F3 A3 B3 E4', 'G2 F2 D2 Db2'], ['E3 G3 B3 D4', 'C2 E2 G2 Bb2'], ['G3 C4 E4 G4', 'A2 G2 E2 Eb2'], ['F3 A3 C4 E4', 'D2 E2 F2 Gb2'], ['F3 B3 D4 A4', 'G2 D2 F2 B1'], ['E3 G3 B3 D4', 'C2 D2 E2 G2'], ['E3 G3 B3 D4', 'C2 G2 E2 Eb2']];
    for (let m = 0; m < 16; m++) { const [c, w] = C[m % 8], b = m * 4; w.split(' ').forEach((n, i) => p('bass', b + i, n, .95, .46, { send: .2 })); chord(p, 'epiano', b + [.5, 1.5, 0, 1.5][m % 4], c, .8, .16, { pan: -.25 }); if (m % 2) chord(p, 'epiano', b + 3.5, c, .4, .1, { pan: -.25 }); for (const x of [0, 1, 1.5, 2, 3, 3.5]) p('ride', b + x, 0, 1, x % 1 ? .3 : .45, { pan: .35, send: .4 }); for (const x of [1, 3]) p('brush', b + x, 0, 1, .4); p('kick', b, 0, 1, .2); }
    const M = ['A3 C4 A3 D4 C4', 'B3 D4 B3 E4 D4', 'G3 B3 G3 D4 B3', 'A3 C4 E4 D4 C4', 'A3 C4 A3 E4 C4', 'B3 D4 B3 E4 D4', 'G3 B3 D4 E4 D4', 'G3 B3 G3 E3 G3'], S = [-.5, .5, .5, .5, .5, 1.5];
    hook(p, 'reed', 0, S, M, .2, { pan: .12 }); hook(p, 'reed', 8, S, M, .2, { pan: .12 }); hook(p, 'guitar', 8, S, M.map((x, i) => i % 2 ? x.replace(/\d/g, d => +d + 1) : ''), .16, { pan: -.4 });
  }),
  blackjack: () => song({ bpm: 98, bars: 16, swing: .12, room: .15, lp: 6200 }, p => {
    for (let m = 0; m < 16; m++) { const b = m * 4, A = m % 4 > 1, c = A ? 'G3 C#4 E4 A4' : 'G3 B3 D4 F#4', r = A ? ['A1', 'A2', 'E2', 'G2'] : ['E2', 'E2', 'B1', 'D2']; [[0, 0, .6], [.75, 1, .3], [1.5, 0, .4], [2.25, 2, .4], [2.75, 3, .4], [3.5, 2, .35]].forEach(([x, i, d]) => p('bass', b + x, r[i], d, .52, { send: .1 }));
      [0, .5, .75, 1.5, 2, 2.5, 2.75, 3.5].forEach((x, i) => p('mute', b + x, A ? ['A3', 'E4', 'G4', 'A3'][i % 4] : ['E3', 'B3', 'D4', 'E4'][i % 4], .2, .34, { pan: .4 })); chord(p, 'epiano', b + .5, c, .35, .15, { pan: -.3 }); chord(p, 'epiano', b + 2, c, .9, .15, { pan: -.3 }); for (const x of [0, 1.75, 2.5]) p('kick', b + x, 0, 1, .55, { send: .1 }); for (const x of [1, 3]) p('snare', b + x, 0, 1, .4); for (let x = 0; x < 4; x += .5) p('hat', b + x, 0, 1, x % 1 ? .3 : .2, { pan: .25, send: .2 }); }
    const E = 'E5 D5 E5 B4 D5 B4', A = 'E5 C#5 E5 C#5 A4 G4', S = [.5, .25, .25, -.5, .5, .5, 1.5];
    hook(p, 'guitar', 0, S, [E, '', A, '', E, E, A, A], .25, { pan: .1 }); hook(p, 'guitar', 8, S, [E, E, A, A, E, E, A, A], .25, { pan: .1 }); hook(p, 'mallet', 8, S, [E, '', A, '', E, '', A, ''], .13, { pan: -.35 });
  }),
  hilo: () => song({ bpm: 112, bars: 16, room: .22, lp: 7000 }, p => {
    const C = [['C4 E4 G4', 'C2'], ['B3 D4 G4', 'G1'], ['C4 E4 A4', 'A1'], ['C4 F4 A4', 'F1'], ['C4 E4 G4', 'C2'], ['B3 D4 G4', 'G1'], ['C4 F4 A4', 'F1'], ['B3 D4 G4', 'G1']];
    for (let m = 0; m < 16; m++) { const [c, r] = C[m % 8], b = m * 4, n = c.split(' '); [0, 1.5, 2.5].forEach(x => p('bass', b + x, midi(r) + 12, .8, .42, { send: .15 })); for (let x = 0; x < 8; x++) p('mallet', b + x / 2, n[[0, 1, 2, 1, 0, 2, 1, 2][x]], .4, x % 2 ? .13 : .18, { pan: -.3 }); for (const x of [1, 3]) chord(p, 'guitar', b + x, c, .5, .12, { pan: .35 }); for (const x of [0, 2]) p('kick', b + x, 0, 1, .4, { send: .1 }); for (const x of [1, 3]) p('brush', b + x, 0, 1, .5); for (let x = .5; x < 4; x++) p('hat', b + x, 0, 1, .22, { pan: .3 }); }
    const M = ['E5 G5 C6 G5 E5 G5', 'D5 G5 B5 G5 D5 G5', 'C5 E5 A5 E5 C5 E5', 'C5 F5 A5 F5 C5 A4', 'E5 G5 C6 G5 E5 G5', 'D5 G5 B5 G5 D5 G5', 'A5 F5 C5 F5 A5 C6', 'B5 G5 D5 G5 B5 G5'], S = [.5, .5, 1, .5, .5, 1];
    hook(p, 'mallet', 0, S, M, .22, { pan: .1 }); hook(p, 'mallet', 8, S, M, .24, { pan: .1 });
  }),
  bomb: () => song({ bpm: 92, bars: 16, room: .34, lp: 5000 }, p => {
    const C = [['D3 A3 F4', 'D2'], ['D3 Bb3 F4', 'Bb1'], ['D3 G3 Bb3', 'G1'], ['C#3 A3 E4', 'A1']];
    for (let m = 0; m < 16; m++) { const [c, r] = C[m >> 1 & 3], b = m * 4; if (!(m % 2)) chord(p, 'pad', b, c, 7.6, .085, { pan: -.1 }); for (const x of [0, .5, 1.5, 2, 2.5, 3.5]) p('bass', b + x, r, .4, x % 2 ? .3 : .42, { send: .3 }); for (let x = 0; x < 4; x++) p('clock', b + x, x % 2 ? 88 : 93, 1, .16, { pan: x % 2 ? .4 : -.4, loose: 0 }); p('kick', b, 0, 1, .5); p('kick', b + .5, 0, 1, .28); if (m % 2) p('brush', b + 3, 0, 1, .4); }
    const M = ['D4 F4 A4 F4', 'D4 F4 A4 D4', 'D4 F4 Bb4 F4', 'D4 F4 Bb4 D4', 'D4 G4 Bb4 G4', 'D4 G4 Bb4 D4', 'C#4 E4 A4 E4', 'C#4 E4 G4 E4'], S = [.5, .5, -.5, .5, 1, -1];
    hook(p, 'epiano', 0, S, M.map((x, i) => i % 2 ? '' : x), .2, { pan: .3 }); hook(p, 'epiano', 8, S, M, .22, { pan: .3 }); hook(p, 'mallet', 8, S, M.map(x => x.replace(/\d/g, d => +d + 1)), .09, { pan: -.35 });
  }),
  market: () => song({ bpm: 116, bars: 16, room: .24, lp: 6000 }, p => {
    const C = [['A3 C4 E4', 'A1'], ['A3 C4 F4', 'F1'], ['G3 C4 E4', 'C2'], ['G3 B3 D4', 'G1']];
    for (let m = 0; m < 16; m++) { const [c, r] = C[m & 3], b = m * 4, n = c.split(' ').map(midi); chord(p, 'pad', b, c, 3.7, .06); for (let x = 0; x < 4; x++) { p('kick', b + x, 0, 1, .5, { send: .05, loose: 0 }); p('bass', b + x + .5, midi(r) + 12, .42, .4, { send: .1 }); p('hat', b + x + .5, 0, 1, .28, { pan: .2 }); } for (const x of [1, 3]) p('brush', b + x, 0, 1, .5); for (let x = 0; x < 16; x++) if (![3, 7, 10, 15].includes(x)) p('mute', b + x / 4, n[[0, 1, 2, 1, 2, 0, 1, 2][x % 8]] + 12, .2, x % 4 ? .18 : .26, { pan: x % 2 ? .45 : -.45 }); }
    const M = ['E5 E5 C5 A4 C5', 'F5 F5 C5 A4 C5', 'E5 E5 C5 G4 C5', 'D5 D5 B4 G4 B4'], S = [.75, .75, .5, .75, 1.25];
    for (const b of [4, 8, 12]) hook(p, 'epiano', b, S, M, .24, { pan: .1 }); hook(p, 'mallet', 12, S, M, .14, { pan: -.3 });
  }),
  daifugo: () => song({ bpm: 126, bars: 16, swing: .28, room: .18, lp: 6400 }, p => {
    const C = [['A3 C4 E4', 'A1', 'E2'], ['A3 C4 E4', 'A1', 'E2'], ['A3 D4 F4', 'D2', 'A1'], ['A3 C4 E4', 'A1', 'E2'], ['A3 D4 F4', 'D2', 'A1'], ['A3 C4 E4', 'A1', 'E2'], ['G#3 B3 E4', 'E2', 'B1'], ['A3 C4 E4', 'A1', 'E2']];
    for (let m = 0; m < 16; m++) { const [c, r, f] = C[m % 8], b = m * 4; p('bass', b, r, .9, .52, { send: .15 }); p('bass', b + 2, f, .9, .46, { send: .15 }); for (const x of [1, 3]) { chord(p, 'guitar', b + x, c, .28, .17, { pan: -.35 }); p('brush', b + x, 0, 1, .5); } if (m % 2) chord(p, 'guitar', b + 3.5, c, .2, .1, { pan: -.35 }); p('kick', b, 0, 1, .32); p('kick', b + 2, 0, 1, .26); for (let x = 0; x < 4; x += .5) p('hat', b + x, 0, 1, x % 1 ? .13 : .2, { pan: .35, send: .3 }); }
    const M = ['E4 E4 A4 B4 C5 B4 A4', 'E4 E4 A4 B4 C5 E5 C5', 'F4 F4 A4 D5 F5 D5 A4', 'E4 E4 A4 B4 C5 B4 A4', 'F4 F4 A4 D5 F5 D5 A4', 'E4 E4 A4 C5 E5 C5 A4', 'E4 E4 G#4 B4 D5 B4 G#4', 'A4 A4 E4 A4 C5 B4 A4'], S = [.5, .5, .5, .5, .5, .5, 1];
    hook(p, 'reed', 0, S, M, .21, { pan: .1 }); hook(p, 'mallet', 8, S, M.map(x => x.replace(/\d/g, d => +d + 1)), .2, { pan: .2 }); hook(p, 'reed', 8, S, M.map((x, i) => i % 2 ? x : ''), .15, { pan: -.2 });
  })
};
function check(s) { // 旋律と和音が半音でぶつかり続けていないか
  const mel = s.ev.filter(e => /reed|mallet|guitar|epiano/.test(e.ins)), all = s.ev.filter(e => e.ins !== 'mute'); let bad = 0; for (const e of mel) for (const x of all) if (x !== e && e.n > x.n && [1, 13].includes(e.n - x.n) && Math.min(e.b + e.d, x.b + x.d) - Math.max(e.b, x.b) > .3) bad++; return bad;
}
const out = process.argv[2]; for (const n of process.argv.length > 3 ? process.argv.slice(3) : Object.keys(SONGS)) {
  seed = 20261227 + n.length; const s = SONGS[n](); let e = 0; for (let i = 0; i < s.len; i++) e += s.a[i] ** 2 + s.b[i] ** 2; const g = .084 / Math.sqrt(e / s.len / 2), sat = x => { x *= g; return Math.tanh(x * 1.15) / 1.15; }, pre = R / 2, N = s.len + R, buf = Buffer.alloc(44 + N * 4); let pk = 0;
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + N * 4, 4); buf.write('WAVEfmt ', 8); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22); buf.writeUInt32LE(R, 24); buf.writeUInt32LE(R * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(N * 4, 40);
  for (let i = 0; i < N; i++) { const k = (i - pre + s.len) % s.len, l = sat(s.a[k]), r = sat(s.b[k]); pk = Math.max(pk, Math.abs(l), Math.abs(r)); buf.writeInt16LE(Math.round(l * 32000), 44 + i * 4); buf.writeInt16LE(Math.round(r * 32000), 46 + i * 4); }
  fs.writeFileSync(path.join(out, n + '.wav'), buf); console.log(n, '長さ', (s.len / R).toFixed(4), '最大', pk.toFixed(2), '半音のぶつかり', check(s));
}
