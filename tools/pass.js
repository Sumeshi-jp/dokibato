// 運営ダッシュボードのIDとパスワードを、元に戻しにくい値にして people.html に書き込む。元の文字は rate-battle の外のファイルに置く
const fs = require('fs'), path = require('path'), crypto = require('crypto'), root = path.join(__dirname, '..');
const t = fs.readFileSync(path.join(root, '..', 'ダッシュボードのパスワード.txt'), 'utf8'), get = k => new RegExp(`^${k}：(.+)$`, 'm').exec(t)[1].trim();
const salt = crypto.randomBytes(16), key = crypto.pbkdf2Sync(`${get('ID')}\n${get('パスワード')}`, salt, 600000, 32, 'sha256'), file = path.join(root, 'people.html'), html = fs.readFileSync(file, 'utf8');
const next = html.replace(/const SALT = '[0-9a-f]*', HASH = '[0-9a-f]*'/, `const SALT = '${salt.toString('hex')}', HASH = '${key.toString('hex')}'`); if (next === html) throw new Error('people.html に書き込む場所がない');
fs.writeFileSync(file, next); console.log('people.html を書き換えた');
