// ロゴ（logo.svg）を作る。文字は線で描いた専用の形。1段目が「ドキドキバトル」、2段目が小さい「アーケード」。使い方：node tools/logo.js
const fs = require('fs'), path = require('path');
const TO = 'M30 2V100M30 40L78 64', DOTS = 'M60 4L68 26M80 -2L88 20', BAR = ['M6 52H82', '', 88];
const G = { // 文字：[線, 濁点, 幅]
  ド: [TO, DOTS, 90], キ: ['M8 36L88 24M2 70L96 57M39 2L57 100', '', 98], バ: ['M31 30C28 58 20 78 7 95M56 30C62 56 74 78 90 93', 'M62 2L69 21M82 -4L89 15', 98], ト: [TO, '', 82], ル: ['M27 10V46C27 66 20 82 6 94M57 6V84C74 78 86 68 96 52', '', 100],
  ア: ['M4 14H86C82 34 70 46 54 54M46 34C46 64 36 84 14 98', '', 92], ー: BAR, ケ: ['M34 2C30 24 20 40 4 52M24 28H92M62 28C62 62 50 84 24 98', '', 96] };
const line = (word, gap, draw) => { let x = 0; const s = [...word].map((c, i) => { const [d, dots, w] = G[c], g = draw(d, dots, x, i); x += w + gap(i); return g; }).join(''); return [s, x]; };
const [top, wide] = line('ドキドキバトル', i => i === 3 ? 8 : 4, (d, dots, x, i) => `<g transform="translate(${x} ${i % 2 ? 7 : -9})" stroke="${i < 4 ? '#c6f135' : '#f7f7f2'}"><path d="${d}"/>${dots ? `<path d="${dots}" stroke-width="13"${i < 4 ? ' stroke="#ff8a7a"' : ''}/>` : ''}</g>`);
const SMALL = 0.58, Y = 126; // 2段目の大きさと位置
const [sub, subWide] = line('アーケード', () => 34, (d, dots, x) => `<g transform="translate(${x} 0)"><path d="${d}"/>${dots ? `<path d="${dots}" stroke-width="13"/>` : ''}</g>`);
const left = Math.round((wide - (subWide - 34) * SMALL) / 2) + 16, W = wide + 8, H = 16 + Y + 66;
fs.writeFileSync(path.join(__dirname, '..', 'logo.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -16 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="ドキドキバトルアーケード"><g fill="none" stroke-width="21" stroke-linejoin="miter" transform="translate(8 0) skewX(-6)">${top}<g transform="translate(${left} ${Y}) scale(${SMALL})" stroke="#ff8a7a">${sub}</g></g></svg>\n`);
