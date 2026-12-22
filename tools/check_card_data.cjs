/* カードデータの整合確認（node tools/check_card_data.cjs）。
 * 定義元は data.js（公式1-101）/ challenge1_cards.js（1000・1100番台）/
 * challenge2_cards.js（1200番台）の手編集。official_cards.json は公式の控え。 */
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.join(__dirname, '..');
const ctx = { console }; vm.createContext(ctx);
let code = ['data.js', 'challenge1_cards.js', 'challenge2_cards.js']
  .map(f => fs.readFileSync(path.join(root, 'assets/js', f), 'utf8')).join('\n');
code += '\n;globalThis.__x = { CARD_DATA, OFFICIAL_SEED };';
vm.runInContext(code, ctx);
const { CARD_DATA, OFFICIAL_SEED } = ctx.__x;
let ok = true;
const check = (name, cond) => { console.log((cond ? 'OK  ' : 'NG  ') + name); if (!cond) ok = false; };
check('全209枚', CARD_DATA.length === 209);
check('id重複なし', new Set(CARD_DATA.map(c => c.id)).size === CARD_DATA.length);
for (const [lo, hi, n] of [[1, 101, 101], [1000, 1035, 36], [1100, 1135, 36], [1200, 1235, 36]])
  check(`${lo}-${hi} が${n}枚`, CARD_DATA.filter(c => c.id >= lo && c.id <= hi).length === n);
const officialJson = JSON.parse(fs.readFileSync(path.join(root, 'assets/data/official_cards.json'), 'utf8'));
check('official_cards.json が OFFICIAL_SEED と一致', JSON.stringify(officialJson) === JSON.stringify(OFFICIAL_SEED));
process.exit(ok ? 0 : 1);
