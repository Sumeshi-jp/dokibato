# レート戦

自分のレートを賭けて遊ぶ、ブラウザのミニゲーム集です。レートはゲームごとに別々で、お金は一切使いません。

遊ぶ: https://sumeshi-jp.github.io/rate-battle/

- ポーカー / ブラックジャック / 爆弾チキン: レートの近い相手と対戦（ブラックジャックは3人。今の相手はすべてボットで「BOT」と表示）
- ハイ＆ロー / ひとり相場: 1人用

HTML・CSS・JavaScript だけで動きます。`index.html` を開くか、`python3 -m http.server` で起動してください。テストは `node tests/sim.js`（数分かかります）。

名前・レート・勝敗は Firebase に匿名で保存し、順位に表示します。
