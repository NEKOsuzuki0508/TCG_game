'use strict';
/* Challenge Lv.2 stage-specific enemy AI routines (full routines).
   Each stage module registers globalThis.__lv2EnemyAI.<formation> =
   { lineup, action }. The dispatcher at the end routes pickAiLineup /
   takeAiAction to the routine only during Challenge Lv.2 battles
   (game.challenge.id === 'challenge2' or 'tower'); Lv.1 and normal battles keep
   the generic AI. Routines use public board state + enemy hand MP
   only (no player hand / planned-lineup peeking). */


/* ===== counter ===== */
/* Challenge Lv.2 counter formation (1206-1211) stage-specific enemy AI.
   Production snippet: concatenated into the file loaded after engine.js.
   Registers globalThis.__lv2EnemyAI.counter = { lineup, action }.
   lineup() returns field slots (uid array, same format pickAiLineup
   returns); action() performs the current enemy actor's action (same
   contract as the takeAiAction body). Reads only public board state and
   the enemy's own hand MP; never the player's planned lineup or hand. */
(function () {
  'use strict';
  var ctrCore = {1103:60,1000:55,1113:50,1002:40,1004:35,1019:35,1:35,86:30,10:30,1025:30,1028:30,1100:55,1102:40,1104:35};
  function ctrCombos(arr, k) {
    var out = [];
    (function rec(i, cur) {
      if (cur.length === k) { out.push(cur.slice()); return; }
      for (var j = i; j < arr.length; j++) { cur.push(arr[j]); rec(j + 1, cur); cur.pop(); }
    })(0, []);
    return out;
  }
  function ctrPerms(arr) {
    if (arr.length <= 1) return [arr];
    var out = [];
    arr.forEach(function (x, i) {
      ctrPerms(arr.filter(function (_, j) { return j !== i; })).forEach(function (p) { out.push([x].concat(p)); });
    });
    return out;
  }

  /* ---------- deployment: exhaustive trio + position scoring ---------- */
  function ctrLineup() {
    if (!game || !game.players[1]) return [];
    var team = game.players[1].team;
    var aliveUnits = team.filter(function (h) { return h.hp > 0; });
    if (!aliveUnits.length) return [];
    var grave = team.filter(function (h) { return h.hp <= 0; }).length;
    var turn = game.turn;
    var k = Math.min(3, aliveUnits.length);
    var best = null;
    ctrCombos(aliveUnits, k).forEach(function (trio) {
      var ids = trio.map(function (h) { return h.id; });
      var has = function (id) { return ids.indexOf(id) >= 0; };
      var wounded = trio.filter(function (h) { return h.hp < h.maxHp; }).length;
      var s = 0;
      trio.forEach(function (h) {
        var atk = h.baseA + (has(1207) ? 20 : 0);
        if (h.id === 1211) atk += wounded * 10 + (grave ? 20 : 0);
        s += h.hp * 0.04 + h.baseD * 0.35 + atk * 0.45 + h.baseS * 0.08;
        var frac = h.hp / h.maxHp, key = [1206, 1207, 1209].indexOf(h.id) >= 0;
        if (frac < 0.35) s -= (0.35 - frac) * (key ? 90 : 30); // rotate out fragile members
      });
      if (has(1207)) { var tsu = trio.find(function (x) { return x.id === 1207; }); s += 58 * Math.max(0.35, Math.min(1, tsu.hp / 300)); }
      if (has(1209)) s += 38;
      if (has(1206)) {
        var mie = trio.find(function (x) { return x.id === 1206; });
        s += 26; // skill-cast -10 aura
        if (!mie.entered) s += 34; // first-entry 2-turn halving
      }
      if (has(1210)) {
        // +10 fixed-damage aura works from the bench; fielding exposes it.
        // Only the heal (fielded allies only) and the body justify exposure.
        var healPot = Math.max.apply(null, [0].concat(trio.filter(function (h) { return h.id !== 1210; })
          .map(function (h) { return Math.min(h.maxHp - h.hp, h.lastHitTurn === turn - 1 ? 50 : 30); })));
        s += healPot * 0.5 - 34;
      }
      if (has(1208)) s += 10; // disposable finisher body, no ongoing trait
      if (has(1211)) s += 12 + grave * 14 + wounded * 7 - (turn <= 2 && !grave ? 6 : 0);
      var trioHp = trio.reduce(function (a, h) { return a + h.hp; }, 0);
      if (trioHp < 700) s -= (700 - trioHp) * 0.08; // fielded-wipe risk
      ctrPerms(trio).forEach(function (slots) {
        var ps = s;
        if (k === 3) {
          var center = slots[1];
          ps += (center.hp + center.baseD * 2) * 0.01; // adjacency soak
          if (center.id === 1209) ps += 8;
          if (center.id === 1206) ps += 4;
          if (center.id === 1207) ps -= 10; // protect counter source from chain adjacency
          if (center.id === 1210) ps -= 8;
          if (center.id === 1211) ps -= 5;
        }
        if (!best || ps > best.score) best = {score: ps, slots: slots};
      });
    });
    if (!best) return [];
    return best.slots.map(function (h) { return h.uid; });
  }

  /* ---------- action: expected-value option scoring ---------- */
  function ctrEstHit(target, power) {
    var blocked = ((target.nextBarrier || 0) + (target.nextBarrierHostile || 0)) > 0 || (target.nextCommercialBarrier || 0) > 0
      || target.shieldTurn === game.turn || target.immuneTurn === game.turn;
    if (blocked) return {main: 0, blocked: true};
    var def = stat(target, 'defense');
    var main = power <= def ? 10 : power - def;
    if (target.nextHalf > 0) main = Math.ceil(main / 2);
    if (target.nextIn && target.nextIn.length) main = Math.max(0, main - target.nextIn[0]);
    if (power <= def) main = Math.max(10, main);
    return {main: main, blocked: false};
  }
  function ctrCoreValue(t) {
    return ctrCore[t.id] !== undefined ? ctrCore[t.id] : Math.min(30, stat(t, 'attack') * 0.25);
  }

  async function ctrAction() {
    if (!game || game.phase !== 'acting' || !game.current || game.current.side !== 1 || waiting) return;
    var h = game.players[1].team.find(function (x) { return x.uid === game.current.uid; });
    if (!h || h.hp <= 0) { nextActor(); return; }
    var foes = field(0), allies = field(1);
    var grave = game.players[1].team.filter(function (x) { return x.hp <= 0; }).length;
    var cedricAlive = game.players[1].team.some(function (x) { return x.id === 1210 && x.hp > 0; });
    var handMp = game.players[1].hand.reduce(function (a, c) { return a + (parseInt(c) || 0); }, 0);
    var mpPrice = handMp >= 9 ? 4 : handMp >= 6 ? 7 : handMp >= 4 ? 10 : 14;
    var miecheFielded = allies.some(function (x) { return x.id === 1206; });
    var reduceActive = allies.some(function (x) { return (x.skillDamageReduceUntil || -1) >= game.turn; });
    var foesToAct = foes.filter(function (x) { return !x.acted; }).length;
    var triggerBonus = miecheFielded && !reduceActive && foesToAct > 0 ? 18 : 0;
    var alliesToAct = allies.filter(function (x) { return x.uid !== h.uid && !x.acted; }).length;
    var taunts = activeTaunts(1).filter(function (x) { return x.hp > 0; });
    var targets = taunts.length ? taunts : foes;
    var banned = attackBanned(h);
    var tsumugiPending = allies.some(function (x) { return x.id === 1207 && !x.acted && x.uid !== h.uid; });

    var options = [];
    function attackScore(target, power, fixed, isSkill, cost) {
      var e = ctrEstHit(target, power);
      var raw = e.main + fixed;
      var convert = target.exceedConvertTurn === game.turn;
      var dmgEff = Math.min(raw, target.hp);
      var s = convert ? -Math.min(raw, target.maxHp - target.hp) - 60 : dmgEff;
      var kill = !convert && raw >= target.hp;
      if (kill) {
        s += 70 + ctrCoreValue(target) + (target.acted ? 0 : 25);
        if (foes.length === 1) s += 200; // fielded wipe = win at round end
      } else {
        s += ctrCoreValue(target) * 0.25 + (1 - target.hp / target.maxHp) * 22;
        if (target.lastHitTurn === game.turn) s += 10; // focus fire / secure
        if (tsumugiPending && target.hp >= target.maxHp / 2 && target.hp - raw < target.maxHp / 2) s += 12;
        if (target.sleep > 0) s -= 15;
        if (attackBanned(target)) s -= 10;
      }
      s -= Math.max(0, raw - target.hp) * 0.35; // overkill waste
      if (e.blocked) {
        s -= 18 - (8 + (alliesToAct > 0 && target.hp < 90 ? 25 : 0)); // strip value
        if (isSkill && fixed < 25) s -= 25; // don't spend MP into shield/barrier/armor
      }
      if (isSkill) s += triggerBonus - cost * mpPrice;
      return s;
    }
    if (!banned) targets.forEach(function (t) {
      options.push({score: attackScore(t, stat(h, 'attack'), 0, false, 0),
        run: function () { return actNormal(h, t); }});
    });
    battleSkills(h).forEach(function (sk, i) {
      if (!getPayment(1, sk, h) || skillExhausted(h, sk, i) || !canAiUseSkill(h, sk, i)) return;
      if (banned && isAttackSkill(sk)) return;
      var cost = sk.cost;
      if (h.id === 1210) { // heal: fielded allies only
        allies.forEach(function (t) {
          var amt = t.lastHitTurn === game.turn - 1 ? 50 : 30;
          var eff = Math.min(amt, t.maxHp - t.hp);
          var saveKey = [1207, 1209, 1206].indexOf(t.id) >= 0 && t.hp < 160;
          var s = eff * 0.9 + (saveKey ? 30 : 0) + triggerBonus - cost * mpPrice
            - (eff < 25 && !saveKey ? 40 : 0);
          options.push({score: s, run: function () { return actSkill(h, i, t); }});
        });
        return;
      }
      var power = 0, fixed = 0, pool = targets;
      if (h.id === 1206) power = 90;
      else if (h.id === 1207) power = stat(h, 'attack');
      else if (h.id === 1208) {
        power = 80; fixed = 20 + (cedricAlive ? 10 : 0);
        pool = taunts.length ? taunts : [foes.slice().sort(function (a, b) { return a.hp - b.hp; })[0]].filter(Boolean);
      } else if (h.id === 1209) power = stat(h, 'defense');
      else if (h.id === 1211) { power = stat(h, 'attack'); fixed = grave ? grave * 20 + (cedricAlive ? 10 : 0) : 0; }
      pool.forEach(function (t) {
        var fx = fixed;
        if (h.id === 1207 && t.hp < t.maxHp / 2) fx = 30 + (cedricAlive ? 10 : 0);
        if (h.id === 1209 && h.lastHitTurn === game.turn) fx = 30 + (cedricAlive ? 10 : 0);
        options.push({score: attackScore(t, power, fx, true, cost),
          run: function () { return actSkill(h, i, t); }});
      });
    });
    options.sort(function (a, b) { return b.score - a.score; });
    var best = options[0];
    if (!best || best.score < 2) { // e.g. only convert/taunt feeding available
      log(h.name + 'は行動をパス（反撃AI）'); endAction(h); return;
    }
    await best.run();
  }

  globalThis.__lv2EnemyAI = globalThis.__lv2EnemyAI || {};
  globalThis.__lv2EnemyAI.counter = {lineup: ctrLineup, action: ctrAction};
})();


/* ===== burn ===== */
/* チャレンジLv.2 燃焼ステージ（敵1224〜1229）専用AIルーチン。
 * engine.js の後に読み込むファイルへ連結される前提。IIFE内で完結し、
 * globalThis.__lv2EnemyAI.burn = { lineup, action } のみを登録する。
 *  - lineup(side): pickAiLineup と同じ形式（uid配列、左・中央・右）で出場を返す。
 *  - action(): 現在の行動者（game.current）の行動を1回実行する（async）。
 * 参照するのは公開状態（フィールド・HP・燃焼・結界等）と自軍の手札MP、
 * カード本文（HERO_MAP）のみ。相手の手札・配置予定は参照しない。
 * 設計・測定根拠: tcg-opt/lv2-ai-burn/report.md（行動EV＋コア出場、λ=10）。 */
;(() => {
  'use strict';

  const aliveId = (side, id) => game.players[side].team.some(h => h.id === id && h.hp > 0);

  // ---------- 出場・配置 ----------
  // 特性源（1225リヴィア攻+20/ターン開始燃焼、1226ルチル燃焼+10、1228セラ回復15）は
  // 生存判定でベンチでも働くため、フィールド必須の1227イグナ（追撃）・
  // 1229バルカン（バフ）・1224ノルシュ（タンク/半減）を前に出す。
  // 1228セラ（防御60）は交代タンク。中央は防御最高。
  function lineup(side) {
    if (side === undefined) side = 1;
    const team = game.players[side].team.filter(h => h.hp > 0);
    if (team.length <= 3) {
      const s = team.slice().sort((a, b) => stat(b, 'defense') - stat(a, 'defense'));
      return s.length === 3 ? [s[1].uid, s[0].uid, s[2].uid] : team.map(h => h.uid);
    }
    const role = { 1227: 100, 1229: 95, 1224: 90, 1228: 55, 1225: 40, 1226: 35 };
    const liviaDead = !aliveId(side, 1225);
    const score = (h) => {
      const frac = h.hp / h.maxHp;
      let v = (role[h.id] || 50) + frac * 30 - (h.marks || 0) * 8;
      // 負傷した特性源はベンチへ下げ、特性を働かせたまま優先撃破から守る
      if ([1225, 1226, 1228].includes(h.id) && frac < 0.6) v -= 60 * (0.6 - frac) + 10;
      // 負傷した必須組は交代し、フィールド全滅負けを避ける
      if ([1224, 1227, 1229].includes(h.id) && frac < 0.35) v -= 55;
      if (liviaDead && [1224, 1226, 1228].includes(h.id)) v += 18; // 残りの燃焼源を前に
      if (h.id === 1224 && !h.entered) v += 15; // ノルシュ半減を早めに使う
      if (game.players[side].field.includes(h.uid)) v += 6; // 不要な入れ替えを避ける
      return v;
    };
    const ranked = team.slice().sort((a, b) => score(b) - score(a));
    const chosen = ranked.slice(0, 3);
    const byDef = chosen.slice().sort((a, b) => stat(b, 'defense') - stat(a, 'defense'));
    return [byDef[1].uid, byDef[0].uid, byDef[2].uid];
  }

  // ---------- 行動（通常攻撃/技×対象を全列挙しEV最大を実行） ----------
  // 燃焼1回の価値：発動ダメージ＋1226特性+10（×0.8で割引）＋
  // フィールドに燃焼敵がいなければバフ維持価値26、既にあれば6。
  function burnValue(dmg, burnOn) {
    return (dmg + 10) * 0.8 + (burnOn ? 6 : 26);
  }
  function targetWeight(t) {
    let w = 1;
    const skills = HERO_MAP[t.id]?.skills || [];
    // 残りHP割合ダメージ技（ロイ型）は高HPの自軍への最大の脅威
    if (skills.some(s => /残りHPの|HPの[½半]/.test(s.desc || ''))) w += 0.8;
    if (/回復/.test(HERO_MAP[t.id]?.trait || '')) w += 0.25; // 回復特性持ち
    if (t.hp < 60) w += (60 - t.hp) / 60 * 0.5; // 撃破圏
    return w;
  }
  const blocked = (t) => ((t.nextBarrier || 0) + (t.nextBarrierHostile || 0)) > 0 || (t.nextCommercialBarrier || 0) > 0
    || t.shieldTurn === game.turn || t.immuneTurn === game.turn;
  const poppable = (t) => ((t.nextBarrier || 0) + (t.nextBarrierHostile || 0)) > 0 || (t.nextCommercialBarrier || 0) > 0;

  async function action() {
    if (!game || game.phase !== 'acting' || !game.current || waiting) return;
    const side = game.current.side;
    const h = game.players[side].team.find(x => x.uid === game.current.uid);
    if (!h || h.hp === 0) return nextActor();
    const foes = field(1 - side), allies = field(side);
    if (!foes.length) { endAction(h); return; }
    const burning = foes.filter(x => x.combustion), burnOn = burning.length > 0;
    const foeInfo = new Map(foes.map(t => [t.uid, {
      def: stat(t, 'defense'), w: targetWeight(t), blocked: blocked(t), poppable: poppable(t),
    }]));
    const W = (t) => foeInfo.get(t.uid).w;
    const BL = (t) => foeInfo.get(t.uid).blocked;
    const PO = (t) => foeInfo.get(t.uid).poppable;
    const hitDmg = (power, t, ignoreDef) => {
      const info = foeInfo.get(t.uid);
      if (info ? info.blocked : blocked(t)) return 0;
      let d = ignoreDef ? power : Math.max(10, power - (info ? info.def : stat(t, 'defense')));
      if ((t.nextHalf || 0) > 0) d = Math.ceil(d / 2);
      return Math.min(d, t.hp);
    };
    const atk = stat(h, 'attack');
    const handMp = game.players[side].hand.reduce((a, c) => a + (parseInt(c) || 0), 0);
    // 未行動のバルカンがいて燃焼敵がいる間、ヘルファイア用に4MPを残す
    const vulcanPending = allies.some(x => x.id === 1229 && !x.acted && x.uid !== h.uid) && burnOn;
    let best = null;
    const consider = (score, fn) => { if (!best || score > best.score) best = { score, fn }; };
    const killBonus = (t, dmg) => (dmg >= t.hp ? 70 : 0);

    // 通常攻撃（燃焼バフ下では技より強いことが多い）。攻撃不可中は候補から外し、非攻撃技を優先する。
    for (const t of (attackBanned(h) ? [] : foes)) {
      const dmg = hitDmg(atk, t, false);
      let sc = dmg * W(t) + killBonus(t, dmg);
      if (h.id === 1227 && t.combustion && dmg > 0) sc += 15; // イグナ追撃
      if (BL(t)) sc += PO(t) ? 6 : -25; // 結界は安く割り、甲冑へは振らない
      consider(sc, () => actNormal(h, t));
    }

    // 技（燃焼チームは各1技）。MP機会費用 λ=10/コスト を引く。
    const skills = battleSkills(h);
    skills.forEach((s, i) => {
      const pay = getPayment(side, s, h);
      if (!pay || skillExhausted(h, s, i) || !canAiUseSkill(h, s, i)) return;
      if (attackBanned(h) && isAttackSkill(s)) return;
      let mpPenalty = 10 * s.cost;
      if (vulcanPending && handMp - s.cost < 4) mpPenalty += 25;
      const type = skillTargetType(h, s, i);
      const targets = type === 'ally' ? allies
        : type === 'self' ? [h]
        : type === 'any' ? [...allies, ...foes]
        : type === 'none' ? [null] : foes;
      for (const t of targets) {
        let sc = -mpPenalty;
        if (h.id === 1224) { // ノルシュ：90＋非燃焼相手へ燃焼25（燃焼済は+10のみ）
          const dmg = hitDmg(90, t, false);
          sc += dmg * W(t) + killBonus(t, dmg + (t.combustion ? 10 : 0));
          sc += t.combustion ? 10 : burnValue(25, burnOn);
          if (BL(t) && !PO(t)) sc -= 15;
        } else if (h.id === 1225) { // リヴィア：80＋燃焼相手は起爆20と拡散燃焼25
          const dmg = hitDmg(80, t, false);
          sc += dmg * W(t) + killBonus(t, dmg + (t.combustion ? 20 : 0));
          if (t.combustion) {
            sc += 20;
            const others = foes.filter(x => x.uid !== t.uid && !x.combustion);
            // 最後の燃焼を拡散先なしで消す起爆は割に合わない
            sc += others.length ? burnValue(25, true) * 0.9 : (burning.length === 1 ? -18 : 0);
          }
        } else if (h.id === 1226) { // ルチル：全体40＋非燃焼へ50%で燃焼15／燃焼済へ防御-20相当8
          for (const f of foes) {
            const dmg = hitDmg(40, f, false);
            sc += dmg * foeInfo.get(f.uid).w + killBonus(f, dmg);
            sc += f.combustion ? 8 : 0.5 * burnValue(15, burnOn);
          }
        } else if (h.id === 1227) { // イグナ：90＋追撃15、燃焼相手は起爆で敵全体確定25
          const dmg = hitDmg(90, t, false);
          sc += dmg * W(t) + killBonus(t, dmg + (t.combustion ? 25 : 0));
          if (t.combustion && dmg > 0) sc += 15;
          if (t.combustion) sc += 25 * foes.length - 20; // 素発動の機会費用を差し引く
        } else if (h.id === 1228) { // セラ：回復20はほぼ無視、燃焼拡散15として評価
          sc += Math.min(t.maxHp - t.hp, 20) * 0.25;
          if (foes.some(x => !x.combustion)) sc += burnValue(15, burnOn) * 0.85;
        } else if (h.id === 1229) { // バルカン：100、燃焼相手は防御無視（結界・甲冑は止まる）
          const dmg = hitDmg(100, t, !!t.combustion);
          sc += dmg * W(t) + killBonus(t, dmg);
          if (BL(t)) sc -= 30;
        } else {
          sc += aiSkillScore(h, s, side, t, 'hard');
        }
        consider(sc, () => actSkill(h, i, t));
      }
    });

    if (best) await best.fn(); else { log(h.name + 'は行動をパス（燃焼AI）'); endAction(h); }
  }

  const registry = globalThis.__lv2EnemyAI || (globalThis.__lv2EnemyAI = {});
  registry.burn = { lineup, action };
})();


/* ===== status ===== */
/* Challenge Lv.2 状態異常編成（1218-1223）専用敵AI。
 * 統合側は pickAiLineup(1) / takeAiAction() の冒頭で、敵が状態異常編成のときに
 * globalThis.__lv2EnemyAI.status.lineup(1) / .action() へ振り分ける想定。
 * 参照するのは敵自身の手札と盤面（出場中キャラ・状態）のみ。
 * プレイヤーの出場予定や手札は参照しない。
 * 全ての補助関数はIIFE内に閉じ、グローバル名前空間を汚さない。
 * 重みは設計時チューニング済み既定値（散布ボーナス26・行動阻害重み0.5・MP温存あり）。
 * ヴェインのチップは「1回の効果適用につき対象1人あたり1回」仕様に合わせて
 * 攻/防同時デバフでもチップ1回分で評価する。
 */
(() => {
  'use strict';
  const SPREAD_BONUS = 26;   // 未弱体化対象への初回デバフ散布ボーナス
  const DISABLE_WEIGHT = 0.5; // 行動阻害（沈黙/ねむり/状態異常）の評価重み

  const statusDebilitated = (x) => !!(x && (x.burn || x.poison || x.sleep || x.confusion || x.charm || statDebuff(x)));
  const statusAilmented = (x) => !!(x && (x.burn || x.poison || x.sleep || x.confusion || x.charm));

  // 対象の核価値：ベンチ特性の発生源・回復・コピーを優先して落とす。
  function statusCoreValue(x) {
    const byId = { 1100: 46, 1002: 42, 10: 38, 1004: 36, 1: 24, 39: 20, 75: 26,
                   1000: 44, 1102: 40, 1104: 38, 86: 30, 71: 26, 36: 24, 1034: 28,
                   1017: 26, 1025: 30, 1028: 28 };
    const base = baseCardId(x);
    let v = byId[base] !== undefined ? byId[base] : 16 + stat(x, 'attack') * 0.15;
    const skills = HERO_MAP[x.id]?.skills || [];
    if (skills.some(s => /回復/.test(s.desc || ''))) v += 10;               // 回復役
    if (skills.some(s => s.name === 'みがわり')) v += 8;                   // 挑発役
    if (skills.some(s => /使えるようになる|コピー/.test(s.desc || ''))) v += 10; // コピー役
    return v;
  }

  // 敵自身の手札情報のみ（MP合計と属性カード枚数）。
  function statusHandInfo() {
    const hand = game.players[1].hand;
    return {
      mp: hand.reduce((a, c) => a + (parseInt(c) || 0), 0),
      doku: hand.filter(c => c === 'どくカード').length,
      yami: hand.filter(c => c === 'やみカード').length,
    };
  }

  // MPの価格：手札MPが少ないほど高く、ヴァルター生存時は処刑用に温存する。
  function statusMpPrice() {
    const { mp } = statusHandInfo();
    let p = mp >= 10 ? 3 : mp >= 7 ? 5 : mp >= 5 ? 7 : 10;
    const valter = game.players[1].team.find(h => h.id === 1223 && h.hp > 0);
    if (valter && mp < 9) p += 3; // ソウルハーベスト（4MP）用に温存
    return p;
  }

  // 期待ダメージ：みがわり強制対象・シールド/結界（やみ技は半減）・甲冑・
  // nextIn・半減・最低10・アデル+15（弱体化対象）を織り込む。
  function statusEstHit(actor, target, power, opts = {}) {
    let t = target;
    const taunts = activeTaunts(1);
    if (taunts.length && !taunts.some(x => x.uid === t.uid)) t = taunts[0];
    if (!t || t.hp <= 0) return { t, dmg: 0, blocked: true };
    if (t.immuneTurn === game.turn || t.shieldTurn === game.turn) return { t, dmg: 0, blocked: true, armor: true };
    if ((t.nextCommercialBarrier || 0) > 0 && !opts.yami) return { t, dmg: 0, blocked: true, barrier: true };
    if (((t.nextBarrier || 0) + (t.nextBarrierHostile || 0)) > 0) return { t, dmg: 0, blocked: true, barrier: true };
    let amt;
    if (opts.trueDmg) amt = power;
    else { const p = power - (actor.burn || 0) * 10; amt = p <= stat(t, 'defense') ? 10 : p - stat(t, 'defense'); }
    if (c2Alive(1, 1219) && statusDebilitated(t)) amt += 15;
    if ((t.nextCommercialBarrier || 0) > 0 && opts.yami) amt = Math.ceil(amt / 2);
    if (t.nextIn && t.nextIn.length) amt = Math.max(0, amt - t.nextIn[0]);
    if ((t.halfDamageUntil || 0) >= game.turn && amt > 0) amt = Math.ceil(amt / 10) * 5;
    if ((t.skillDamageReduceUntil || -1) >= game.turn) amt = Math.max(0, amt - 10);
    return { t, dmg: Math.min(amt, t.hp), raw: amt, blocked: false };
  }

  // ヴェイン出場時のチップ期待値（デバフ1回適用あたり。ランダム対象が弱体化していれば+15）。
  function statusChipEV() {
    if (!field(1).some(h => h.id === 1221)) return 0;
    const foes = field(0);
    if (!foes.length) return 0;
    const pDeb = foes.filter(statusDebilitated).length / foes.length;
    return 10 + (c2Alive(1, 1219) ? 15 * pDeb : 0);
  }

  function statusTargetScore(t, dmg) {
    let sc = dmg + statusCoreValue(t) * 0.55;
    if (dmg >= t.hp && dmg > 0) sc += 95 + statusCoreValue(t); // 撃破：特性と行動を消す
    else sc += (1 - t.hp / t.maxHp) * 34;                      // 傷んだ対象へ集中
    if ((t.damageTakenThisTurn || 0) > 0) sc += 10;            // 味方と連携
    if (t.sleep && dmg > 0 && dmg < t.hp) sc -= 75;            // ねむりを起こさない
    if (field(1).some(h => h.id === 1218) && dmg > 0) {        // マゼリア：被弾デバフ
      sc += statusDebilitated(t) ? 9 : SPREAD_BONUS;           // まず散布、次に積み増し
      sc += statusChipEV() * 0.8;                              // 攻/防同時でもチップは1回
    }
    return sc;
  }

  function statusSkillPayable(h) {
    const s = battleSkills(h)[0];
    return s && getPayment(1, s, h) && !skillExhausted(h, s, 0) && canAiUseSkill(h, s, 0)
      && !(attackBanned(h) && isAttackSkill(s));
  }

  // 出場スコア：エンジン役（ヴェイン＝チップ、マゼリア＝被弾デバフ）を常時出場させる。
  function statusDeployScore(h) {
    const { mp, doku, yami } = statusHandInfo();
    const foesAil = game.players[0].team.filter(x => x.hp > 0 && statusAilmented(x)).length;
    const foesDeb = game.players[0].team.filter(x => x.hp > 0 && statusDebilitated(x)).length;
    const playerAlive = game.players[0].team.filter(x => x.hp > 0).length;
    let sc = (h.hp / h.maxHp) * 34 + stat(h, 'speed') * 0.18 + stat(h, 'defense') * 0.12;
    if (h.id === 1221) sc += 40;                                    // チップの要
    if (h.id === 1218) sc += 36;                                    // 被弾デバフの要
    if (h.id === 1222) sc += (yami ? 32 : 8) + foesAil * 7;         // ねむり＋攻-10オーラ
    if (h.id === 1219) sc += 25;                                    // 沈黙（特性はベンチでも発動）
    if (h.id === 1220) sc += 27 + (mp >= 3 ? 6 : 0);                // 弱体化対象への確定追加
    if (h.id === 1223) sc += 16 + foesDeb * 8 + (mp >= 4 ? 13 : 0)
                           + (game.turn >= 6 ? 9 : 0) + (playerAlive <= 3 ? 16 : 0);
    if (h.id === 1221 && doku) sc += 7;
    if (h.hp < 130 && h.id !== 1221 && h.id !== 1218) sc -= 26;     // 傷んだ非エンジン役は温存
    if (h.sleep) sc -= 30;
    return sc;
  }

  // 常に3人出場（生存者が少なければその人数）、最硬を中央に置く。
  // 戻り値は長さ3のスロット配列 [左, 中央, 右]（uid または null）。
  function statusLineup(side = 1) {
    const alive = game.players[side].team.filter(h => h.hp > 0);
    if (!alive.length) return [null, null, null];
    const forced = alive.filter(h => h.exceedPenaltyTurn === game.turn);
    const ranked = alive.slice().sort((a, b) => statusDeployScore(b) - statusDeployScore(a));
    const chosen = [...forced, ...ranked.filter(h => !forced.includes(h))]
      .slice(0, Math.min(3, alive.length));
    chosen.sort((a, b) => (b.hp + stat(b, 'defense') * 2) - (a.hp + stat(a, 'defense') * 2));
    if (chosen.length === 3) return [chosen[1].uid, chosen[0].uid, chosen[2].uid];
    if (chosen.length === 2) return [chosen[1].uid, chosen[0].uid, null];
    return [null, chosen[0].uid, null];
  }

  // 通常攻撃＋持ち技×全対象を列挙し、最大スコアの行動を実行する。
  async function statusAction() {
    if (!game || game.phase !== 'acting' || !game.current || game.current.side !== 1 || waiting) return;
    const h = game.players[1].team.find(x => x.uid === game.current.uid);
    if (!h || h.hp === 0) return nextActor();
    const foes = field(0);
    if (!foes.length) { endAction(h); return; }
    const price = statusMpPrice(), { doku, yami } = statusHandInfo();
    const skill = battleSkills(h)[0];
    // 封じ中は技を選ぶと行動自体を失うため通常攻撃に切り替える。
    const payable = statusSkillPayable(h) && !skillBanned(h);
    let best = null;
    const consider = (score, fn) => { if (!best || score > best.score) best = { score, fn }; };
    for (const t0 of foes) {
      // 通常攻撃（攻撃不可中は候補から外し、非攻撃技だけを検討する）
      if (!attackBanned(h)) {
        const e = statusEstHit(h, t0, stat(h, 'attack'));
        let sc = statusTargetScore(e.t, e.dmg);
        if (e.blocked) sc = e.armor ? -30 : 14 + statusCoreValue(e.t) * 0.2; // 結界は安く割る
        consider(sc, () => actNormal(h, t0));
      }
      if (!payable) continue;
      const special = skill.special || [];
      const cost = skill.cost * price
        + (special.includes('どく') ? (doku > 1 ? 4 : 9) : 0)
        + (special.includes('やみ') ? (yami > 1 ? 5 : 11) : 0);
      if (h.id === 1218) {           // トリプルバリッジ90：通常60との差30がMP価格を上回る時のみ
        const e = statusEstHit(h, t0, 90);
        let sc = statusTargetScore(e.t, e.dmg) - cost;
        if (e.blocked) sc = -40;
        consider(sc, () => actSkill(h, 0, t0));
      } else if (h.id === 1219) {    // サイレンスレイ：ダメージ＋次ターン持ち技封じ
        const e = statusEstHit(h, t0, stat(h, 'attack'));
        let sc = statusTargetScore(e.t, e.dmg) - cost;
        const t = e.t;
        if (!skillBanned(t) && e.dmg < t.hp) {
          sc += DISABLE_WEIGHT * (30 + statusCoreValue(t) * 0.55 + (!t.acted ? 24 : 6));
          if (t.sleep) sc -= 20;     // ダメージで起こすが封じは残る
        }
        if (e.blocked && !e.armor) sc = 20 + DISABLE_WEIGHT * statusCoreValue(t) * 0.4 - cost; // 結界貫通で封じ
        if (e.armor) sc = 26 + DISABLE_WEIGHT * statusCoreValue(t) * 0.45 - cost;             // 甲冑貫通で封じ
        consider(sc, () => actSkill(h, 0, t0));
      } else if (h.id === 1220) {    // チェインキャノン：弱体化対象のみ（確定55、結界・甲冑貫通）
        const e = statusEstHit(h, t0, 80);
        const t = e.t;
        if (statusDebilitated(t)) {
          const fixed = 40 + (c2Alive(1, 1219) ? 15 : 0);
          const total = Math.min(t.hp, e.dmg + fixed);
          let sc = statusTargetScore(t, total) - cost + 6;
          if (e.armor) sc = statusTargetScore(t, Math.min(t.hp, fixed)) - cost;
          consider(sc, () => actSkill(h, 0, t0));
        }
      } else if (h.id === 1221) {    // カオスダガー：どく/こんらん各50%＋チップ
        const e = statusEstHit(h, t0, stat(h, 'attack'));
        const t = e.t;
        let sc = statusTargetScore(e.t, e.dmg) - cost;
        const hasP = t.poison > 0, hasC = t.confusion > 0;
        let ailVal = (!hasP && !hasC) ? 40 : (hasP && hasC) ? 13 : 24;
        if (t.sleep) ailVal += 8;    // 治療はねむりで消費され、下の異常が残る
        sc += DISABLE_WEIGHT * ailVal + statusChipEV() * 0.8; // 異常付与はまとめてチップ1回
        if (t.sleep && e.dmg > 0 && e.dmg < t.hp) sc -= 45;   // 起こす分の割引
        if (e.blocked) sc = DISABLE_WEIGHT * ailVal * 0.85 + statusChipEV() * 0.8 - cost + 8; // 結界・甲冑貫通
        consider(sc, () => actSkill(h, 0, t0));
      } else if (h.id === 1222) {    // ナイトメアミスト：ねむり/みりょう各50%＋防-15、ダメージなし
        const taunts = activeTaunts(1);
        const t = (taunts.length && !taunts.some(x => x.uid === t0.uid)) ? taunts[0] : t0;
        const alreadyCharm = (t.charmSources || []).includes(h.uid);
        const sleepVal = t.sleep ? 16 : (!t.acted ? 58 : 44) + statusCoreValue(t) * 0.6;
        const charmVal = alreadyCharm ? 4 : 27 + statusCoreValue(t) * 0.3;
        let sc = DISABLE_WEIGHT * (0.5 * sleepVal + 0.5 * charmVal) + 15 // 防-15
               + statusChipEV() * 0.8 - cost;                            // 異常＋防低下でチップ1回
        if (t.hp <= 70) sc -= 26;    // 瀕死に制御を浪費しない
        if ((t.damageTakenThisTurn || 0) > 0 && t.hp <= 130) sc -= 14; // 集中対象は起こされる
        consider(sc, () => actSkill(h, 0, t0));
      } else if (h.id === 1223) {    // ソウルハーベスト：弱体化対象へ確定115のみ
        const e = statusEstHit(h, t0, 100, { trueDmg: statusDebilitated(t0) });
        const t = e.t;
        if (statusDebilitated(t) && !e.blocked) {
          let sc = statusTargetScore(t, e.dmg) - cost + 8;
          if (e.dmg >= t.hp) sc += 40;                 // 即処刑
          else if (t.hp > 210 && price >= 8) sc -= 18; // 健全な対象＋MP逼迫時は温存
          consider(sc, () => actSkill(h, 0, t0));
        } else if (!statusDebilitated(t) && e.dmg >= t.hp && !e.blocked) {
          consider(statusTargetScore(t, e.dmg) - cost, () => actSkill(h, 0, t0)); // 撃破できるなら可
        }
      }
    }
    if (best) await best.fn(); else { log(h.name + 'は行動をパス（状態異常AI）'); endAction(h); }
  }

  const registry = globalThis.__lv2EnemyAI || (globalThis.__lv2EnemyAI = {});
  registry.status = { lineup: statusLineup, action: statusAction };
})();


/* ===== combo ===== */
/* Challenge Lv.2 combo formation (1230-1235) enemy AI.
 *
 * Production port of the tuned routine in
 * ~/workspace/tcg-opt/lv2-ai-combo/enemy_ai_src.js (deploy:'score',
 * killScale:1, default MP pricing). Harness gating, presets, parameters
 * and statistics are removed; all helpers live inside this IIFE, so the
 * only global written is globalThis.__lv2EnemyAI.combo.
 *
 * Integration contract (dispatcher side, not done here):
 *   __lv2EnemyAI.combo.lineup(side) -> [uid, uid, uid] slot array
 *     (left/center/right; fewer than 3 when fewer are alive).
 *     `side` defaults to 1 (the enemy side in challenge battles).
 *   __lv2EnemyAI.combo.action() -> Promise; performs the current
 *     actor's action via the engine's actNormal/actSkill/endAction.
 *     Call only when game.current is this formation's actor.
 *
 * Fairness: reads only public board state (HP, stats, shield/barrier/
 * armor, taunt, exceed state, acted flags) and its own hand's MP total.
 * It never inspects the opposing hand or deck.
 *
 * Engine globals used (classic-script lexical globals, read at call
 * time): game, waiting, stat, aiStatusValue, field, fieldSlots,
 * activeTaunts, traitNameOf, battleSkills, getPayment, skillExhausted,
 * canAiUseSkill, actNormal, actSkill, endAction, nextActor.
 */
(() => {
  'use strict';
  /* ---------------- deployment ---------------- */
  function handMp(side) {
    return game.players[side].hand.reduce((a, c) => a + (parseInt(c) || 0), 0);
  }
  function memberScore(side, h) {
    const turn = game.turn, mp = handMp(side);
    let v;
    switch (h.id) {
      case 1231: v = 112; break;                        // +20 atk & +20/hit: always field
      case 1230: v = h.entered ? 52 : (turn <= 2 ? 96 : 84); break; // first-entry halving
      case 1232: v = 84; break;                         // speed 90 setup + extra normal
      case 1233: v = 88; break;                         // chase trait (field only)
      case 1234: v = 80 + (mp >= 4 ? 8 : mp < 3 ? -14 : 0) + (game.players[side].mpMod < 0 ? 6 : 0); break;
      case 1235: v = 74; break;                         // speed 90, speed stacking
      default: v = 50;
    }
    v += h.hp / 14 + stat(h, 'speed') / 7 - aiStatusValue(h) * 0.25;
    if (h.hp < 70) v -= (70 - h.hp) * (h.id === 1231 ? 0.12 : 0.35); // field-wipe / death risk
    if (h.exceedPenaltyTurn === turn) v -= 60;
    return v;
  }
  function trioScore(side, trio) {
    const ids = trio.map(h => h.id);
    let v = trio.reduce((a, h) => a + memberScore(side, h), 0);
    if (ids.includes(1231) && ids.includes(1233)) v += 12;  // bonus hits + chase
    if (ids.includes(1231) && ids.includes(1234)) v += 8;   // bonus + AoE/discount
    if (ids.includes(1233) && ids.includes(1234)) v += 6;
    if (trio.some(h => stat(h, 'speed') >= 90)) v += 7;     // fast setup actor
    if (trio.every(h => stat(h, 'speed') >= 70)) v += 5;    // act before player cores
    if (ids.includes(1234) && !ids.includes(1231)) v -= 6;
    const hpSum = trio.reduce((a, h) => a + h.hp, 0);
    if (hpSum < 330) v -= (330 - hpSum) * 0.12;             // field-wipe risk
    return v;
  }
  function lineup(side) {
    if (side === undefined) side = 1;
    const alive = game.players[side].team.filter(h => h.hp > 0);
    let trio = alive.slice(0, 3), best = -Infinity;
    for (let i = 0; i < alive.length; i++) for (let j = i + 1; j < alive.length; j++)
      for (let k = j + 1; k < alive.length; k++) {
        const t = [alive[i], alive[j], alive[k]], s = trioScore(side, t);
        if (s > best) { best = s; trio = t; }
      }
    if (alive.length <= 3) trio = alive.slice();
    // positioning: tankiest non-Gabby in center (adjacency soak), Gabby on an edge
    const centerPool = trio.filter(h => h.id !== 1231);
    const center = (centerPool.length ? centerPool : trio)
      .slice().sort((a, b) => (b.hp + stat(b, 'defense') * 2) - (a.hp + stat(a, 'defense') * 2))[0];
    const edges = trio.filter(h => h !== center);
    const slots = trio.length === 3 ? [edges[0], center, edges[1]] : trio;
    return slots.map(h => h.uid);
  }

  /* ---------------- action ---------------- */
  function targetPrio(opp, t) {
    const base = { 1113: 70, 1100: 65, 1000: 60, 1030: 55, 1034: 55, 14: 50, 1: 35, 71: 40 }[t.id] || 45;
    let v = base;
    if (t.exceedLiberate && t.exceedLiberate.turn === game.turn) v += 65; // doubled stats: kill now
    if (t.exceedPenaltyTurn === game.turn) v -= 45;                        // stats 0, harmless
    if (!t.acted && field(opp).some(x => x.uid === t.uid)) v += 20;        // deny its action
    return v;
  }
  function killBonus(opp, t) {
    if (t.exceedPenaltyTurn === game.turn) return 25; // easy wipe component, but harmless
    return 55 + targetPrio(opp, t) * 0.9;
  }
  function protectedBySeira(opp, t) {
    const slots = fieldSlots(opp);
    if (!slots.some(x => x && x.uid === t.uid)) return false;
    for (const g of game.players[opp].team) {
      if (g.hp <= 0 || traitNameOf(g) !== 'こいするおとめ') continue;
      const gi = slots.findIndex(x => x && x.uid === g.uid);
      if (gi < 0) continue;
      const prot = gi > 0 ? slots[gi - 1] : slots[gi + 1];
      if (prot && prot.uid === t.uid) return true;
    }
    return false;
  }
  /* Simulate a hit sequence against one target state.
     hits: [{power, combo} | {true:n}]; state is a mutated copy. */
  function simHits(actor, t, hits, st, env) {
    let dmg = 0, counter = 0, stripped = 0;
    const applyTrue = (n) => {
      if (st.hp <= 0 || n <= 0) return;
      let amt = n;
      if ((t.skillDamageReduceUntil || -1) >= game.turn) amt = Math.max(0, amt - 10);
      if (t.exceedConvertTurn === game.turn) { dmg -= Math.min(amt, t.maxHp - st.hp) * 1.2 + 6; return; }
      const dealt = Math.min(amt, st.hp); st.hp -= dealt; dmg += dealt;
    };
    for (const hit of hits) {
      if (st.hp <= 0) break;
      if (hit.true !== undefined) { applyTrue(hit.true); continue; }
      env.attacks++;
      const combo = hit.combo || 1;
      const effDef = combo > 1 ? Math.ceil(st.def / combo) : st.def;
      const minHit = hit.power - effDef <= (combo > 1 ? 10 : 0);
      let amt = minHit ? 10 : hit.power - effDef;
      let blocked = false;
      if (st.commercial > 0) { st.commercial--; blocked = true; stripped++; }
      else if (t.shieldTurn === game.turn || t.immuneTurn === game.turn) blocked = true;
      else if (st.barrier > 0) { st.barrier--; blocked = true; stripped++; }
      if (blocked) amt = 0;
      else {
        if (st.nextHalf > 0) { st.nextHalf--; amt = Math.ceil(amt / 2); }
        if (st.nextIn.length) amt = Math.max(0, amt - st.nextIn.shift());
        if (amt > 0 && (t.halfDamageUntil || 0) >= game.turn) amt = Math.ceil(amt / 10) * 5;
        if (amt > 0 && (t.skillDamageReduceUntil || -1) >= game.turn) amt = Math.max(0, amt - 10);
        if (minHit && amt < 10) amt = 10;
      }
      if (amt > 0) {
        if (t.exceedConvertTurn === game.turn) dmg -= Math.min(amt, t.maxHp - st.hp) * 1.2 + 6;
        else { const dealt = Math.min(amt, st.hp); st.hp -= dealt; dmg += dealt; }
        if (env.seiraProtected) counter += 30;
        if (traitNameOf(t) === 'せんもんかには') counter += 10;
      }
      // Gabby +20 true on 2nd+ attack hit (bypasses barrier/armor/halving)
      if (st.hp > 0 && env.gabby && env.attacks >= 2) applyTrue(20);
      if (env.meimei && env.attacks >= 2 && !env.meimeiDone) { env.meimeiDone = true; env.meimeiNew = true; }
    }
    return { dmg, counter, stripped, killed: st.hp <= 0 };
  }
  function stateOf(t) {
    return { hp: t.hp, def: stat(t, 'defense'), barrier: (t.nextBarrier || 0) + (t.nextBarrierHostile || 0),
             commercial: t.nextCommercialBarrier || 0, nextHalf: t.nextHalf || 0,
             nextIn: (t.nextIn || []).slice() };
  }
  function optionScore(side, opp, actor, targets, mpCost) {
    // targets: [{t, hits}] in resolution order; shared attacks counter / taunt state
    const env = {
      attacks: game.players[side].attacks,
      gabby: field(side).some(h => h.id === 1231),
      meimei: field(side).some(h => h.id === 1233),
      meimeiDone: !!game.players[side].c2MeimeiTriggered, meimeiNew: false,
      seiraProtected: false,
    };
    const attacksStart = env.attacks;
    const states = new Map();
    let score = 0, anyKill = false;
    for (const { t, hits } of targets) {
      if (!states.has(t.uid)) states.set(t.uid, stateOf(t));
      const st = states.get(t.uid);
      env.seiraProtected = protectedBySeira(opp, t);
      const wasAlive = st.hp > 0;
      const r = simHits(actor, t, hits, st, env);
      score += r.dmg * (1 + targetPrio(opp, t) / 250);
      score -= r.counter * 0.75;
      if (r.stripped && game.players[opp].team.some(x => x.id === 1113 && x.hp > 0)
          && (actor.attackDamageBonus || 0) < 15) score -= r.stripped * 3; // feeds Marina (cap +15)
      if (wasAlive && r.killed) { score += killBonus(opp, t); anyKill = true; }
    }
    if (env.meimeiNew) score += 11; // expected 15 true to a random foe
    if (field(side).some(h => h.id === 1234) && attacksStart < 3 && env.attacks >= 3) score += 7; // Olga discount setup
    const mp = handMp(side);
    const mpUnit = game.players[side].mpMod < 0 ? 3 : mp <= 4 ? 11 : mp <= 7 ? 8 : 5;
    score -= (mpCost || 0) * mpUnit;
    return { score, anyKill, attacksEnd: env.attacks };
  }
  async function action() {
    if (!game || game.phase !== 'acting' || !game.current || waiting) return;
    const side = game.current.side, opp = 1 - side;
    const h = game.players[side].team.find(x => x.uid === game.current.uid);
    if (!h || h.hp === 0) return nextActor();
    if (attackBanned(h)) { log(h.name + 'は攻撃不可のため行動をスキップ（連撃AI）'); endAction(h); return; }
    const foes = field(opp);
    if (!foes.length) { endAction(h); return; }
    const taunts = activeTaunts(side).filter(x => x.hp > 0);
    const taunt = taunts.length ? taunts[0] : null;
    const attacks0 = game.players[side].attacks;
    const atk = stat(h, 'attack');
    const normalPower = Math.round(atk * 0.35 / 10) * 10;
    const normalHits = [{ power: normalPower, combo: 3 }, { power: normalPower, combo: 3 }, { power: normalPower, combo: 3 }];
    const remainingActors = field(side).filter(x => !x.acted && x.uid !== h.uid).length;
    const options = [];
    const consider = (score, run, killedTaunt, wipe) => {
      let s = score;
      // Killing the taunt early leaves later attacks redirected to the dead taunt (0 damage).
      if (taunt && killedTaunt && remainingActors > 0 && !wipe) s -= 170;
      options.push({ score: s, run });
    };
    const singleTargets = taunt ? [taunt] : foes;
    for (const t of singleTargets) {
      const r = optionScore(side, opp, h, [{ t, hits: normalHits }], 0);
      let s = r.score;
      if (h.id === 1232) { // 50% extra normal attack
        const r2 = optionScore(side, opp, h, [{ t, hits: normalHits.concat(normalHits) }], 0);
        s = r.score + 0.5 * Math.max(0, r2.score - r.score);
      }
      if (h.id === 1235) s += 6; // 50% +10 true & permanent speed+10
      consider(s, () => actNormal(h, t), taunt && t === taunt && r.anyKill,
               foes.every(x => x === t || x.hp <= 0));
    }
    // skill (each combo char has exactly one)
    const skills = battleSkills(h);
    for (let i = 0; i < skills.length; i++) {
      const s = skills[i];
      if (!getPayment(side, s, h) || skillExhausted(h, s, i) || !canAiUseSkill(h, s, i)) continue;
      const effCost = Math.max(0, s.cost + game.players[side].mpMod);
      if (h.id === 1234) { // AoE; taunt redirects every hit onto the taunt
        const prior = attacks0 > 0;
        const list = taunt ? [taunt, taunt, taunt] : foes;
        const targets = list.map(t => ({ t, hits: prior ? [{ power: 40, combo: 1 }, { true: 20 }] : [{ power: 40, combo: 1 }] }));
        const r = optionScore(side, opp, h, targets, effCost);
        consider(r.score, () => actSkill(h, i, foes[0]), taunt && r.anyKill, false);
      } else {
        for (const t of singleTargets) {
          let hits;
          if (h.id === 1230) hits = [{ power: 30, combo: 3 }, { power: 30, combo: 3 }, { power: 30, combo: 3 }];
          else if (h.id === 1231) hits = [{ power: atk, combo: 1 }].concat(attacks0 >= 1 ? [{ true: 30 }] : []);
          else if (h.id === 1232) hits = [{ power: 40, combo: 3 }, { power: 55, combo: 3 }, { power: 70, combo: 3 }];
          else if (h.id === 1233) hits = [{ power: atk, combo: 1 }, { true: (attacks0 + 1) * 10 }];
          else if (h.id === 1235) { const n = attacks0 >= 3 ? 3 : 2; hits = Array.from({ length: n }, () => ({ power: 40, combo: n })); }
          else hits = [{ power: atk, combo: 1 }];
          const r = optionScore(side, opp, h, [{ t, hits }], effCost);
          consider(r.score, () => actSkill(h, i, t), taunt && t === taunt && r.anyKill,
                   foes.every(x => x === t || x.hp <= 0));
        }
      }
    }
    options.sort((a, b) => b.score - a.score);
    await options[0].run();
  }

  const registry = globalThis.__lv2EnemyAI || (globalThis.__lv2EnemyAI = {});
  registry.combo = { lineup, action };
})();


/* ===== spread ===== */
// Challenge Lv.2 拡散 (enemy 1212-1217) enemy AI — production snippet.
// Registers globalThis.__lv2EnemyAI.spread = { lineup, action }.
// The integrator gates on formation/side; this snippet assumes side 1 is the
// spread team. lineup() returns an array of 3 uids ([left, center, right],
// fewer when fewer are alive) or null when it cannot decide (caller falls
// back to the generic AI). action() is async, performs the current actor's
// action and returns true, or returns false when it cannot act (caller falls
// back to the generic AI). No globals are defined or overwritten besides the
// __lv2EnemyAI.spread registration; all helpers live inside this IIFE.
//
// Design (lv2-ai-spread/report.md): Marina (1213) completes on the bench
// (turn-start defense+10 and the cumulative attack-damage bonus both trigger
// while benched), so she is benched by default and fielded only as a late
// finisher. Iris (1212) and Shelly (1216) traits are field-only, so they are
// kept fielded; Gilbert (1217) / Rio (1215) / Piska (1214) rotate by HP,
// shield and skill affordability. Actions are chosen by expected value,
// including the feed value of casting a skill (Marina +10 cumulative bonus,
// Iris defense stack + attack-10) and taunt convergence of spread/AoE hits.
(() => {
  const SIDE = 1;

  function lineupScore(trio, slots, info) {
    const turn = game.turn;
    const has = id => trio.some(h => h.id === id);
    let sc = 0;
    // Trait presence (field-only traits; Marina's traits work from the bench).
    if (has(1212)) sc += 60;                    // Iris: def+10 all & atk-10 per ally skill
    if (has(1215)) sc += 55;                    // Rio: adjacency chain on fixed damage
    if (has(1216)) sc += 34 + (has(1215) || has(1214) || has(1217) ? 14 : 0); // Shelly +10 spread
    if (has(1214)) sc += 16;                    // Piska splash attacker
    if (has(1217)) {
      sc += 20;                                 // Gilbert AoE
      if (trio.reduce((a, h) => a + info[h.uid].def, 0) >= 150) sc += 14; // def-sum atk+20
    }
    if (has(1213)) {
      // Marina: bench is safe. Field only as late finisher / when the player
      // team is collapsing.
      const pFrac = game.players[0].team.reduce((a, h) => a + h.hp, 0) /
                    game.players[0].team.reduce((a, h) => a + h.maxHp, 0);
      const pen = 78 - Math.max(0, turn - 4) * 9 - (pFrac < 0.45 ? 34 : 0);
      sc -= Math.max(0, pen);
      sc += 18; // her own action value (90+30 skill)
    }
    for (const h of trio) {
      sc += h.hp * 0.07 + info[h.uid].def * 0.14 + info[h.uid].atk * 0.09;
      if (((h.nextBarrier || 0) + (h.nextBarrierHostile || 0)) > 0) sc += 17;   // fresh shield: block + Marina +10 farm
      if (info[h.uid].pay) sc += 11;            // can feed Marina/Iris this turn
      // Death-risk rotation: preserve trait cores, spend Piska/Gilbert HP first.
      const core = [1212, 1215, 1216, 1213].includes(h.id);
      sc -= Math.max(0, 115 - h.hp) * 0.55 * (core ? 1 : 0.35);
      if (h.marks > 0) sc -= h.marks * 7;       // magnetic burst at end of own action
    }
    // Slots: [left, center, right]; center soaks adjacency/center targeting.
    const center = slots[1];
    if (center) sc += info[center.uid].def * 0.22 + center.hp * 0.045 + (((center.nextBarrier || 0) + (center.nextBarrierHostile || 0)) > 0 ? 6 : 0);
    for (const e of [slots[0], slots[2]]) if (e && (e.id === 1215 || e.id === 1216)) sc += 7; // protect chain/+10 at edge
    if (center && center.id === 1213) sc -= 12; // never center Marina
    return sc;
  }

  function lineup() {
    if (!game || !game.players[SIDE]) return null;
    const alive = game.players[SIDE].team.filter(h => h.hp > 0);
    if (!alive.length) return null;
    if (alive.length <= 3) {
      const order = alive.slice().sort((a, b) => (b.hp + stat(b, 'defense')) - (a.hp + stat(a, 'defense')));
      const slots = order.length === 3 ? [order[1], order[0], order[2]] : order;
      return slots.map(h => h.uid);
    }
    const info = {};
    for (const h of alive) {
      const sk = battleSkills(h)[0];
      info[h.uid] = { def: stat(h, 'defense'), atk: stat(h, 'attack'), pay: !!(sk && getPayment(SIDE, sk, h)) };
    }
    let best = null;
    for (let i = 0; i < alive.length; i++)
    for (let j = i + 1; j < alive.length; j++)
    for (let k = j + 1; k < alive.length; k++) {
      const trio = [alive[i], alive[j], alive[k]];
      const perms = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]].map(p => p.map(x => trio[x]));
      for (const slots of perms) {
        const sc = lineupScore(trio, slots, info);
        if (!best || sc > best.sc) best = { sc, slots };
      }
    }
    return best ? best.slots.map(h => h.uid) : null;
  }

  // Expected damage of one attack hit, mirroring engine damage():
  // attackDamageBonus (Marina cumulative) is added once, after the
  // defense subtraction (minimum 10 when power <= defense).
  function estHit(actor, power, t) {
    if (!t || t.hp <= 0) return 0;
    if (((t.nextBarrier || 0) + (t.nextBarrierHostile || 0)) > 0 || (t.nextCommercialBarrier || 0) > 0 || t.shieldTurn === game.turn || t.immuneTurn === game.turn) return 0;
    const def = stat(t, 'defense');
    let amt = (power <= def ? 10 : power - def) + (actor.attackDamageBonus || 0);
    if ((t.halfDamageUntil || 0) >= game.turn) amt = Math.max(5, Math.ceil(amt / 10) * 5);
    return amt;
  }
  const coreW = t => 1 + ({ 1100: .38, 1000: .38, 1002: .32, 1: .28, 71: .28, 23: .28, 86: .16, 1030: .16 }[t.id] || 0);

  function evalOption(h, skill, t, foes) {
    const taunt = activeTaunts(SIDE)[0] || null;
    const tEff = taunt || t;
    const shelly = field(SIDE).some(x => x.id === 1216);
    const rio = field(SIDE).some(x => x.id === 1215);
    const spreadBonus = shelly ? 10 : 0;
    let dmg = 0; const fixedHits = []; // [target, amount]
    const addHit = (target, amt) => { if (target && amt > 0) dmg += Math.min(amt, target.hp) * coreW(target) + (amt >= target.hp ? 65 + 40 * (coreW(target) - 1) : (target.hp - amt <= 45 ? 14 : 0)); };
    if (!skill) { // normal attack
      addHit(tEff, estHit(h, stat(h, 'attack'), tEff));
      return dmg;
    }
    const id = h.id;
    if (id === 1212) addHit(tEff, estHit(h, 90, tEff));
    else if (id === 1213) { addHit(tEff, estHit(h, 90, tEff)); if (stat(h, 'defense') >= 60) fixedHits.push([tEff, 30]); }
    else if (id === 1214 || id === 1215) {
      addHit(tEff, estHit(h, 70, tEff));
      for (const x of enemyAdjacent(tEff)) fixedHits.push([taunt || x, 20 + spreadBonus]);
    } else if (id === 1216) {
      const targets = taunt ? [taunt] : [t, ...enemyAdjacent(t)];
      dmg += targets.length * 7 + 6; // speed-20 debuff + ally def+10
    } else if (id === 1217) {
      for (const x of foes) {
        addHit(taunt || x, estHit(h, 50, taunt || x) + (shelly ? 10 : 0)); // Shelly +10 on Gilbert
        if (foes.length >= 3) fixedHits.push([taunt || x, 20 + spreadBonus]);
      }
      if (foes.length < 3 && !taunt) dmg -= 26; // hold MP for triple/taunt convergence
    } else { // fallback generic estimate
      const m = (skill.desc || '').match(/(\d+)\s*ダメージ/);
      addHit(tEff, estHit(h, m ? +m[1] : stat(h, 'attack'), tEff));
    }
    // Fixed hits + Rio chain (each fixed instance splashes 15+bonus to neighbours).
    for (const [target, amt] of fixedHits) {
      addHit(target, amt);
      if (rio && target && target.hp > 0) for (const x of enemyAdjacent(target)) addHit(taunt || x, 15 + spreadBonus);
    }
    // Feed value: a skill cast triggers Marina +10 cumulative bonus and,
    // if Iris is fielded, team def+10 & target atk-10.
    let feed = 0;
    if (c2Alive(SIDE, 1213)) feed += 42;
    if (field(SIDE).some(x => x.id === 1212)) feed += 19;
    const handMp = game.players[SIDE].hand.reduce((a, c) => a + (parseInt(c) || 0), 0);
    const mpV = 5 * (handMp <= 5 ? 1.7 : handMp <= 9 ? 1.15 : 0.8);
    return dmg + feed - skill.cost * mpV;
  }

  async function action() {
    if (!game || !game.current || game.current.side !== SIDE || waiting) return false;
    const h = game.players[SIDE].team.find(x => x.uid === game.current.uid);
    if (!h || h.hp === 0) return false;
    const foes = field(0);
    if (!foes.length) return false;
    let best = null;
    const consider = (score, fn) => { if (!best || score > best.score) best = { score, fn }; };
    if (!attackBanned(h)) for (const t of foes) consider(evalOption(h, null, t, foes), () => actNormal(h, t));
    battleSkills(h).forEach((s, i) => {
      if (!getPayment(SIDE, s, h) || skillExhausted(h, s, i) || !canAiUseSkill(h, s, i)) return;
      if (attackBanned(h) && isAttackSkill(s)) return;
      for (const t of foes) consider(evalOption(h, s, t, foes), () => actSkill(h, i, t));
    });
    if (!best) { log(h.name + 'は行動をパス（拡散AI）'); endAction(h); return true; }
    await best.fn();
    return true;
  }

  globalThis.__lv2EnemyAI = globalThis.__lv2EnemyAI || {};
  globalThis.__lv2EnemyAI.spread = { lineup, action };
})();


/* ===== mag ===== */
'use strict';
/* Challenge Lv.2 磁気 (enemy 1200-1205) dedicated enemy AI.
   Registers globalThis.__lv2EnemyAI.mag = { lineup, action }.
   lineup(side) mirrors pickAiLineup(side): returns up to 3 uids in slot
   order [left, center, right]. action() mirrors takeAiAction() for the
   current enemy actor. The caller dispatches only for this stage; this
   file performs no team/mode gating of its own.
   Design: keep bench-trait cores (ミヤ/ルネ/エレナ/ヴェロニカ/ガウス) off
   the field where possible, field フランカ (only field-required trait),
   prefer normal attacks (ミヤ mark trigger), value skills by their
   incremental effect over marks bursting at the victim's endAction, and
   pass rather than feed 吸転換 (convert) targets. */
(() => {
  const MP_VALUE = 7;        // score cost per MP spent on a skill
  const ROTATE_HP = 130;     // below this HP, death-risk rotation grows
  const HEAL_WOUND = 120;    // team wound total that makes ヴェロニカ fieldable
  const DEPLOY_FRANCA = 95;  // フランカ field-required trait bonus
  const PASS_THRESHOLD = 4;  // pass when every option scores below this
  const TRAIT_LOSS = { 1200: 190, 1201: 150, 1202: 165, 1203: 95, 1204: 95, 1205: 75 };

  const aliveId = (id) => game.players[1].team.find(h => h.id === id && h.hp > 0) || null;
  const fieldId = (id) => field(1).find(h => h.id === id) || null;
  const isConvert = (h) => h.exceedConvertTurn === game.turn;
  const isPenalty = (h) => h.exceedPenaltyTurn === game.turn;
  const isLiberate = (h) => h.exceedLiberate && h.exceedLiberate.turn === game.turn;

  /* ---------- expected-value primitives ---------- */
  // Direct attack damage after defense/barrier/armor/half; convert turns
  // damage into heal+MP for the target, so it is negative value.
  function directValue(actor, target, power, opts = {}) {
    if (!target || target.hp <= 0) return 0;
    if (target.shieldTurn === game.turn || target.immuneTurn === game.turn) return 0;
    if ((((target.nextBarrier || 0) + (target.nextBarrierHostile || 0)) > 0 || (target.nextCommercialBarrier || 0) > 0) && !opts.barrierStripped) {
      // Attack is blocked but strips the barrier for the next attacker.
      return isConvert(target) ? 6 : 20 + stat(target, 'attack') * 0.12;
    }
    let dmg;
    if (opts.trueDamage) dmg = power;
    else {
      const def = stat(target, 'defense');
      dmg = power <= def ? 10 : power - def;
    }
    if ((target.halfDamageUntil || 0) >= game.turn && dmg > 10) dmg = Math.max(10, Math.ceil(dmg / 10) * 5);
    dmg = Math.min(dmg, target.hp);
    if (isConvert(target)) {
      const heal = Math.min(dmg, target.maxHp - target.hp);
      return -(heal * 0.9 + (dmg / 20) * 16); // heal + 1MP per 20 fed
    }
    let v = dmg;
    if (dmg >= target.hp) v += killBonus(target);
    return v;
  }
  function killBonus(target) {
    const foes = field(0).filter(h => h.hp > 0);
    let v = target.acted ? 55 : 105;               // deny their action
    if (foes.length <= 2 && foes.every(h => h.hp <= 130)) v += 70; // fielded-wipe setup
    if (isLiberate(target)) v += 55;
    v += stat(target, 'attack') * 0.35;
    return v;
  }
  // Timing discount for stored marks: they burst at the victim's endAction.
  function markTiming(target) {
    if (isConvert(target)) return -1.05;           // burst feeds heal+MP
    if (isPenalty(target)) return 0.78;            // no endAction this turn; bursts next turn / detonate
    if (!target.acted) return 1.0;                 // bursts this turn
    return 0.82;                                   // already acted: next turn, may bench (stranded)
  }
  // Expected value of one c2Mark(target,1,power) call incl. ルネ +2 (80%),
  // cap-3 overflow (15, +10 if フランカ fielded), ヴェロニカ team heal, chain.
  function markCallValue(actor, target, power) {
    if (!target || target.hp <= 0) return 0;
    const francaField = !!fieldId(1201);
    const burstPer = power + (francaField ? 10 : 0);
    const overflowPer = 15 + (francaField ? 10 : 0);
    const rene = aliveId(1202);
    const dist = rene ? [[1, 0.2], [3, 0.8]] : [[1, 1]];
    let stored = 0, overflow = 0, events = 0;
    for (const [count, prob] of dist) {
      const room = Math.max(0, 3 - target.marks);
      stored += prob * Math.min(count, room);
      overflow += prob * Math.max(0, count - room);
      events += prob * count;
    }
    const timing = markTiming(target);
    let v = stored * burstPer * timing;
    // Overflow is immediate fixed damage (bypasses barrier/armor), but
    // convert still absorbs it; chain hits adjacent foes (gap blocks it).
    const ov = isConvert(target) ? -(Math.min(overflow * overflowPer, target.maxHp - target.hp) * 0.9 + overflow * overflowPer / 20 * 16)
                                 : overflow * overflowPer;
    v += ov;
    if (overflow > 0 && aliveId(1203) && !isConvert(target)) {
      for (const nb of enemyAdjacent(target)) v += overflow * 0.85 * (10 + markCallValueShallow(nb, 40));
    }
    if (target.marks === 0 && stored > 0 && aliveId(1205) && !isConvert(target)) v += 14; // ガウス def-20/atk-10
    v += veronicaHealValue(events);
    return v;
  }
  function markCallValueShallow(target, power) {
    // one chain mark without recursive chain/overflow explosion
    if (!target || target.hp <= 0) return 0;
    const francaField = !!fieldId(1201);
    if (target.marks >= 3) return isConvert(target) ? -18 : 15 + (francaField ? 10 : 0);
    return (power + (francaField ? 10 : 0)) * markTiming(target);
  }
  function veronicaHealValue(events) {
    if (!aliveId(1204) || events <= 0) return 0;
    const wounded = game.players[1].team.filter(h => h.hp > 0 && h.hp < h.maxHp);
    const heal = wounded.reduce((a, h) => a + Math.min(10 * events, h.maxHp - h.hp), 0);
    return heal * 0.42;
  }
  // Incremental value of bursting target's marks NOW vs letting them burst
  // at the victim's own endAction.
  function burstNowValue(target, opts = {}) {
    if (!target || target.hp <= 0 || !target.marks) return 0;
    const francaField = !!fieldId(1201);
    const powers = (target.c2Marks || []).slice(0, target.marks);
    const total = powers.reduce((a, p) => a + p + (francaField ? 10 : 0), 0) || target.marks * 50;
    if (isConvert(target)) return -(Math.min(total, target.maxHp - target.hp) * 0.9 + total / 20 * 16);
    const lethal = total >= target.hp;
    let frac;
    if (lethal && !target.acted) frac = 1.0;       // kill before they act: full value + denial
    else if (isPenalty(target)) frac = 0.55;       // would not burst this turn
    else if (target.acted) frac = 0.42;            // accelerates by a turn, avoids bench-stranding
    else frac = 0.10;                              // bursts at their endAction anyway
    let v = total * frac;
    if (lethal) v += killBonus(target) * (target.acted ? 0.55 : 1.0);
    // エレナ chain on burst: adjacent foes take a mark + 10 (gap blocks).
    if (aliveId(1203)) for (const nb of enemyAdjacent(target)) v += 0.9 * (10 + markCallValueShallow(nb, 40));
    v += veronicaHealValue(target.marks) * frac;
    if (opts.francaReapply && target.hp > total) v += 0.5 * markCallValue(null, target, 55) * 0.8;
    return v;
  }
  function teamHealValue(per) {
    const team = game.players[1].team.filter(h => h.hp > 0);
    let v = team.reduce((a, h) => a + Math.min(per, h.maxHp - h.hp), 0) * 0.55;
    for (const id of [1201, 1200, 1202]) { const h = aliveId(id); if (h && h.hp <= 90 && h.hp + per > 90) v += 26; }
    return v;
  }

  /* ---------- action evaluation ---------- */
  function evalNormal(actor, target) {
    const foes = field(0).filter(h => h.hp > 0);
    let v = directValue(actor, target, stat(actor, 'attack'));
    // ミヤ trigger: random 2-3 foes (all of them when only 2 fielded).
    if (aliveId(1200)) {
      const power = Math.round(stat(actor, 'attack') * 0.5);
      const pHit = foes.length <= 2 ? 1 : 2.5 / foes.length;
      for (const f of foes) v += pHit * markCallValue(actor, f, power);
    }
    return v;
  }
  function evalSkill(actor, target) {
    const foes = field(0).filter(h => h.hp > 0);
    const power = Math.round(stat(actor, 'attack') * 0.5);
    switch (actor.id) {
      case 1200: { // 80 + 3 random mark calls
        let v = directValue(actor, target, 80);
        for (let k = 0; k < 3; k++) {
          const avg = foes.reduce((a, f) => a + markCallValue(actor, f, power), 0) / Math.max(1, foes.length);
          v += avg * 0.92; // diminishing: stacks fill up
        }
        return v;
      }
      case 1201: { // 2x25 into most-marked, then burst + 50% reapply
        const x = foes.filter(f => f.marks > 0).sort((a, b) => b.marks - a.marks)[0] || target;
        let v = directValue(actor, x, 25) + directValue(actor, x, 25, { barrierStripped: true });
        v += burstNowValue(x, { francaReapply: true });
        return v;
      }
      case 1202: return directValue(actor, target, 90) + markCallValue(actor, target, power);
      case 1203: { // 60 + burst all foes
        let v = directValue(actor, target, 60);
        for (const f of foes) v += burstNowValue(f);
        return v;
      }
      case 1204: return teamHealValue(30) + markCallValue(actor, target, power);
      case 1205: return directValue(actor, target, 100, { trueDamage: target.marks > 0 });
      default: return -999;
    }
  }

  async function action() {
    if (!game || !game.current) return;
    const h = game.players[1].team.find(x => x.uid === game.current.uid);
    if (!h || h.hp === 0) return nextActor();
    const foes = field(0).filter(x => x.hp > 0);
    if (!foes.length) { endAction(h); return; }
    const skill = battleSkills(h)[0];
    const canSkill = skill && getPayment(1, skill, h) && !skillExhausted(h, skill, 0)
      && !(attackBanned(h) && isAttackSkill(skill)) && !skillBanned(h);
    const cands = [];
    if (!attackBanned(h)) for (const t of foes) cands.push({ kind: 'normal', target: t, score: evalNormal(h, t) });
    if (canSkill) {
      for (const t of foes) {
        cands.push({ kind: 'skill', target: t, score: evalSkill(h, t) - skill.cost * MP_VALUE });
      }
    }
    cands.sort((a, b) => b.score - a.score);
    const best = cands[0];
    // Pass rather than feed absorb (convert) / waste into armor when every
    // option is net-negative. ヴェロニカ heal is already scored above.
    if (!best || best.score < PASS_THRESHOLD) {
      log(h.name + 'は行動をパス（磁気AI）'); endAction(h); return;
    }
    if (best.kind === 'skill') await actSkill(h, 0, best.target);
    else await actNormal(h, best.target);
  }

  /* ---------- deployment ---------- */
  function deployScore(h, ctx) {
    const atk = h.baseA + (ctx.francaIn ? 20 : 0);
    let v = atk * 0.95 + h.baseS * 0.38 + h.hp * 0.10 + h.baseD * 0.45;
    if (h.id === 1201) v += DEPLOY_FRANCA;                    // only field-required trait
    if (h.id === 1204 && ctx.teamWound > HEAL_WOUND) v += 46; // heal option
    if (h.id === 1203 && ctx.foeMarks >= 3) v += 34;          // detonation option
    if (h.id === 1205 && ctx.foeMarks >= 1) v += 18;          // true-100 option
    if (h.id === 1200) v += 12;
    // Death-risk rotation: bench traits (all but フランカ) keep working and
    // ヴェロニカ heals the bench, so a wounded core piece is worth resting.
    const shielded = ((h.nextBarrier || 0) + (h.nextBarrierHostile || 0)) > 0;
    const risk = Math.max(0, (ROTATE_HP - h.hp) / ROTATE_HP) * (shielded ? 0.45 : 1);
    v -= risk * (TRAIT_LOSS[h.id] || 60);
    if (ctx.prev.includes(h.uid)) v += 6;                     // mild continuity
    return v;
  }
  function lineup(side = 1) {
    const team = game.players[side].team.filter(h => h.hp > 0);
    const foes = field(0);
    const ctx = {
      prev: game.players[side].field.slice(),
      teamWound: team.reduce((a, h) => a + (h.maxHp - h.hp), 0),
      foeMarks: foes.reduce((a, f) => a + (f.marks || 0), 0),
      francaIn: team.some(h => h.id === 1201),
    };
    const chosen = team.slice()
      .sort((a, b) => deployScore(b, ctx) - deployScore(a, ctx)).slice(0, 3);
    // Positioning: tankiest / least trait-critical in the center (adjacency
    // splash sink); フランカ and wounded pieces on the edges. エレナ's chain
    // does not depend on her own slot, only on victim adjacency.
    const centerScore = h => h.hp + h.baseD * 1.6 - (TRAIT_LOSS[h.id] || 60) * 0.35;
    const center = chosen.slice().sort((a, b) => centerScore(b) - centerScore(a))[0];
    const edges = chosen.filter(h => h !== center);
    const slots = [edges[0], center, edges[1]].filter(Boolean);
    return slots.map(h => h.uid);
  }

  (globalThis.__lv2EnemyAI = globalThis.__lv2EnemyAI || {}).mag = { lineup, action };
})();


/* ===== dispatcher ===== */
(function () {
  const genericPickAiLineup = pickAiLineup;
  const genericTakeAiAction = takeAiAction;
  function lv2Routine() {
    if (!game || !game.challenge || (game.challenge.id !== 'challenge2' && game.challenge.id !== 'tower')) return null;
    const registry = globalThis.__lv2EnemyAI || {};
    return registry[game.challenge.formation] || null;
  }
  // 変異塔: lineupは混成用スコアラ、actionは行動キャラの出身編成ルーチンへ振り分ける。
  function mutationRoutineFor(actor) {
    if (!game || !game.challenge || game.challenge.id !== 'mutation' || !actor) return null;
    if (typeof mutationAiMode !== 'undefined' && mutationAiMode === 'generic') return null;
    const registry = globalThis.__lv2EnemyAI || {};
    const origin = typeof mutationOriginOf === 'function' ? mutationOriginOf(actor.id) : null;
    return origin ? registry[origin] || null : null;
  }
  pickAiLineup = function (side) {
    if (side === 1 && game && game.challenge && game.challenge.id === 'mutation' && typeof mutationLineup === 'function' && (typeof mutationAiMode === 'undefined' || mutationAiMode !== 'generic')) {
      try {
        const slots = mutationLineup(side);
        if (Array.isArray(slots) && slots.filter(Boolean).length) return slots;
      } catch (error) { console.warn('Mutation tower AI lineup failed; using generic AI', error); }
    }
    const routine = side === 1 ? lv2Routine() : null;
    if (routine && typeof routine.lineup === 'function') {
      try {
        const slots = routine.lineup(side);
        if (Array.isArray(slots) && slots.filter(Boolean).length) return slots;
      } catch (error) { console.warn('Lv.2 enemy AI lineup failed; using generic AI', error); }
    }
    return genericPickAiLineup(side);
  };
  takeAiAction = async function () {
    const actorUid = game.current && game.current.side === 1 ? game.current.uid : null;
    const actor = actorUid ? game.players[1].team.find(x => x.uid === actorUid) : null;
    const routine = lv2Routine() || mutationRoutineFor(actor);
    if (routine && typeof routine.action === 'function' && actorUid) {
      try {
        const done = await routine.action();
        if (done !== false) { if (typeof ensureAiActionFinished === 'function') ensureAiActionFinished(actor); return; }
      } catch (error) {
        console.warn('Lv.2 enemy AI action failed; using generic AI', error);
        if (game.manualPending) return;
        waiting = false; // 例外で残った処理中フラグを解除して汎用AI／行動終了へ進める
      }
    }
    await genericTakeAiAction();
    if (typeof ensureAiActionFinished === 'function') ensureAiActionFinished(actor);
  };
})();
