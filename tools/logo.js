// ロゴ（logo.svg）を作る。文字は線で描いた専用の形。使い方：node tools/logo.js
const fs = require('fs'), path = require('path');
const TO = 'M30 2V100M30 40L78 64', DOTS = 'M60 4L68 26M80 -2L88 20';
const G = { // 文字：[線, 濁点, 幅]
  ド: [TO, DOTS, 90], キ: ['M8 36L88 24M2 70L96 57M39 2L57 100', '', 98], バ: ['M31 30C28 58 20 78 7 95M56 30C62 56 74 78 90 93', 'M62 2L69 21M82 -4L89 15', 98], ト: [TO, '', 82], ル: ['M27 10V46C27 66 20 82 6 94M57 6V84C74 78 86 68 96 52', '', 100] };
const word = [...'ドキドキバトル'], jump = [-9, 7, -9, 7, 0, 0, 0]; let x = 0;
const body = word.map((c, i) => { const [d, dots, w] = G[c], s = `<g transform="translate(${x} ${jump[i]})" stroke="${i < 4 ? '#c6f135' : '#f7f7f2'}"><path d="${d}"/>${dots ? `<path d="${dots}" stroke-width="13"${i < 4 ? ' stroke="#ff8a7a"' : ''}/>` : ''}</g>`; x += w + (i === 3 ? 12 : 4); return s; }).join('');
fs.writeFileSync(path.join(__dirname, '..', 'logo.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -16 ${x + 8} 128" width="${x + 8}" height="128" role="img" aria-label="ドキドキバトル"><g fill="none" stroke-width="21" stroke-linejoin="miter" transform="translate(8 0) skewX(-6)">${body}</g></svg>\n`);
