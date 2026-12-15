/* 無限塔（エンドコンテンツ）: Lv.2全クリ後に解放される周回塔。
   敵は周回ごとに強化され、味方はHABSポイント育成＋節目の制限解除で追いつく。
   進行・育成・専用編成/デッキは通常対戦・Lv.1・Lv.2とは独立に保存する。 */
'use strict';
const TOWER_STORAGE_KEY = 'tcg_tower_v1';
// 数値（シミュレーション較正で確定。設計: tcg-opt/endless-tower-design.md）
const TOWER_REWARD_WIN = 5;        // 初回勝利（フロンティア突破）ポイント
const TOWER_REWARD_CYCLE_BONUS = 10; // 周回クリアボーナス
const TOWER_REWARD_DEFEAT_CAP = 3; // 敗北時: 倒した敵1体につき1pt、上限3pt
const TOWER_HABS_PER_POINT = { H: 2, A: 1, B: 1, S: 1 }; // 1ptあたりの上昇量（編成全員）
// 敵スケーリング（2026-12-14 再較正＋2026-12-15 11〜15周実測較正・V字/戦闘長平準化:
// 現行エンジン、決勝N=2,000/周。均衡配分成長・制限解除/節目報酬/周内pt未算入で
// 15周目まで勝率帯を維持する形。詳細: tcg-opt/tower-recalib/*-1115.md）。
// s = 周-1。hpFactorはLv.2倍率への乗算係数。
const TOWER_COMBO_TABLE = [ // [HP合計倍率(×0.8込み), A加算, B加算] 周1〜15
  [0.8, 0, 0], [0.89, 2, 1], [1.1907, 18, 11], [1.3812, 34, 19], [1.69, 56, 30],
  [1.9, 67, 35], [2.2, 81, 42], [2.37, 93, 48], [2.45, 98, 50], [2.81, 115, 58],
  [2.85, 126, 63], [3.28, 145, 68], [3.68, 151, 73], [3.78, 159, 78], [4.46, 176, 83],
];
function towerScalingFor(formation, s) {
  switch (formation) {
    case 'burn': { // HP段倍率 1.20,1.20,1.16,1.16,1.10,1.10,1.03…（7段目以降は戦闘長平準化で逓減）
      const rates = [1.2, 1.2, 1.16, 1.16, 1.1, 1.1];
      let hp = 1;
      for (let i = 0; i < s; i++) hp *= rates[i] || 1.03;
      const extra = Math.max(0, s - 2);
      const aExtra = Math.max(0, s - 6) + (s >= 10 ? 6 : 0); // 8周目から+1/段、11周目から一律+6
      return { hpFactor: hp, attack: 10 * s + extra + aExtra, defense: 8 * s + extra, speed: 6 * s + extra };
    }
    case 'status': { // 8周以降HP逓減（実効×1.053/周）＋敵A段階上乗せで戦闘長平準化
      const hpFactor = Math.pow(1.28, Math.min(s, 2))
        * Math.pow(1.17, Math.max(0, s - 2))
        * Math.pow(0.90, Math.max(0, s - 6));
      const attack = 7 * s
        + Math.min(30, 10 * Math.max(0, s - 6))
        + Math.min(30, 5 * Math.max(0, s - 9))
        + 3 * Math.max(0, s - 15);
      return { hpFactor, attack, defense: 6 * s, speed: 3 * s };
    }
    case 'combo': {
      if (s < TOWER_COMBO_TABLE.length) {
        const [total, a, b] = TOWER_COMBO_TABLE[s];
        return { hpFactor: total / 0.8, attack: a, defense: b, speed: 2 * s };
      }
      const over = s - 14; // 16周目以降の暫定外挿（実測では16周で崩壊。要再較正）
      return { hpFactor: (4.46 / 0.8) * Math.pow(1.08, over), attack: 176 + 11 * over, defense: 83 + 5 * over, speed: 2 * s };
    }
    case 'spread':
      if (s <= 4) return { hpFactor: Math.pow(1.15, s), attack: 3 * s + 2 * s * (s - 1), defense: 2 * s, speed: s };
      if (s <= 10) return { hpFactor: Math.pow(1.15, 4) * Math.pow(1.06, s - 4), attack: 36 + 11 * (s - 4), defense: 2 * s, speed: s };
      // 12周目に小段差＋以降HP×1.07/A+12/B+3/S+1（易化ドリフト是正）
      return { hpFactor: Math.pow(1.15, 4) * Math.pow(1.06, 7) * 1.04 * Math.pow(1.07, s - 11), attack: 12 * s - 14, defense: 3 * s - 6, speed: s + 2 };
    case 'mag':
      if (s === 2) return { hpFactor: 1, attack: 1, defense: 1, speed: 0 }; // 3周目の谷を易化のみで埋めるV字平準化
      if (s <= 4) return { hpFactor: Math.pow(1.02, s), attack: 2 * s, defense: 2 * s, speed: s };
      if (s <= 17) return { hpFactor: Math.pow(1.02, 4) * Math.pow(1.12, s - 4), attack: 8 + 5 * (s - 4), defense: 8 + 5 * (s - 4), speed: 4 + 2 * (s - 4) };
      // 19周目以降はHP率・A/B増分を逓減（20周の壁を先送り、射程22周）
      return { hpFactor: Math.pow(1.02, 4) * Math.pow(1.12, 13) * Math.pow(1.06, s - 17), attack: 73 + 4 * (s - 17), defense: 73 + 4 * (s - 17), speed: 30 + 2 * (s - 17) };
    case 'counter':
    default:
      // 10→11周のHP増分率のみ×1.14→×1.04（11周の谷を易化で埋める）
      return { hpFactor: Math.pow(1.27, Math.min(s, 3)) * (s >= 4 ? 1.15 : 1)
          * Math.pow(1.14, Math.max(0, Math.min(s, 9) - 5))
          * (s >= 10 ? 1.04 * Math.pow(1.14, s - 10) : 1),
        attack: 8 * s, defense: 6 * s, speed: 4 * s };
  }
}
const TOWER_STAGE_LABELS = ['反撃', '燃焼', '状態異常', '連撃', '拡散', '磁気'];
let towerRunCycle = null;
let towerDraft = null, towerDraftStage = null, towerFormationStage = null, towerQuery = '', towerPoolFilter = 'all';
// 節目報酬テーブル（クリア周→解禁）。解放案内・解放通知はこの表を駆動する。
// 16周以降は5周ごと（20,25…）に称号＋選択報酬が繰り返される。
const TOWER_MILESTONES = [
  { cycle: 1, label: '1100番台2体まで解放', unlocked: '1100番台が2体まで使用可能になりました' },
  { cycle: 2, label: '1200番台1体まで解放', unlocked: '1200番台が1体まで使用可能になりました' },
  { cycle: 3, label: '同名禁止を解除', unlocked: '同名キャラクターの重複編成が可能になりました' },
  { cycle: 4, label: '1100/1200番台合計4体まで解放', unlocked: '1100/1200番台が合計4体まで使用可能になりました' },
  { cycle: 5, label: '番台・同名の制限をすべて解除', unlocked: '番台・同名の制限がすべて解除されました' },
  { cycle: 6, label: '振り直し無料化＋称号「無限塔6周到達」', unlocked: 'HABSの振り直しが無料になりました。称号「無限塔6周到達」を獲得しました' },
  { cycle: 7, label: 'ステージ別編成の保存を解放', unlocked: 'ステージごとに編成を保存できるようになりました' },
  { cycle: 8, label: '敗北報酬の上限5pt＋3ターン以上戦って敗北で最低1pt', unlocked: '敗北報酬の上限が5ptになり、3ターン以上戦って敗北した場合は最低1ptもらえるようになりました' },
  { cycle: 9, label: '補助カードの初期手札保証', unlocked: '初期手札に補助カード1枚が確定で含まれるようになりました（デッキに補助カードがある場合）' },
  { cycle: 10, label: 'エース指定（HABS加算1.5倍・追加分キャップ40pt相当）＋称号「無限塔10周到達」', unlocked: 'エース指定が解放されました（HABS加算1.5倍、追加分は40pt相当まで）。称号「無限塔10周到達」を獲得しました' },
  { cycle: 11, label: '初期手札+1枚', unlocked: '初期手札が1枚増えました' },
  { cycle: 12, label: '塔デッキのMP単調制約撤廃＋まほうの甲冑2枚まで', unlocked: '無限塔デッキのみ、MP単調制約（1MP≧2MP≧3MP）が撤廃され、まほうの甲冑を2枚まで入れられるようになりました' },
  { cycle: 13, label: 'ステージ別デッキの保存を解放', unlocked: 'ステージごとにデッキを保存できるようになりました' },
  { cycle: 14, label: 'エース追加分キャップを80pt相当へ拡張', unlocked: 'エースの追加分キャップが80pt相当へ拡張されました' },
  { cycle: 15, label: '称号「無限塔15周到達」＋選択報酬の解禁', unlocked: '称号「無限塔15周到達」を獲得しました。以降5周クリアごとに選択報酬を選べるようになりました' },
];
const TOWER_CHOICE_KINDS = ['bonus', 'defeatCap', 'aceCap'];
function towerMilestone(cycle) {
  const found = TOWER_MILESTONES.find(m => m.cycle === cycle);
  if (found) return found;
  if (cycle > 15 && cycle % 5 === 0) return { cycle, label: `称号「無限塔${cycle}周到達」＋選択報酬`, unlocked: `称号「無限塔${cycle}周到達」を獲得しました。選択報酬を選べます` };
  return null;
}
function towerNextMilestone(clearedCycles) {
  for (const m of TOWER_MILESTONES) if (m.cycle > clearedCycles) return m;
  const cycle = Math.max(20, (Math.floor(clearedCycles / 5) + 1) * 5);
  return towerMilestone(cycle);
}

function towerDefaultState() {
  return { cycle: 1, stage: 0, clearedCycles: 0, bestCycle: 1, bestStage: 0, pointsTotal: 0, alloc: { H: 0, A: 0, B: 0, S: 0 }, formation: null, deck: null, formationsByStage: [null, null, null, null, null, null], decksByStage: [null, null, null, null, null, null], aceId: null, choiceRewards: [], initialized: false };
}
function towerValidFormationArray(ids) {
  return Array.isArray(ids) && ids.length === 6 && new Set(ids).size === 6 && ids.every(id => Number.isSafeInteger(id) && HERO_MAP[id]);
}
// 旧formation/deckへ「現在フロンティアのステージ編成/デッキ」を二重書きする（旧クライアント互換）。
function towerSyncLegacy(state) {
  if (state.clearedCycles >= 7 && towerValidFormationArray(state.formationsByStage?.[state.stage])) state.formation = state.formationsByStage[state.stage].slice();
  if (state.clearedCycles >= 13 && Array.isArray(state.decksByStage?.[state.stage])) state.deck = state.decksByStage[state.stage].slice();
  return state;
}
function cleanTowerState(raw) {
  const d = towerDefaultState();
  if (!raw || typeof raw !== 'object') return d;
  const int = (v, min, max, fb) => Number.isSafeInteger(v) && v >= min && v <= max ? v : fb;
  d.cycle = int(raw.cycle, 1, 9999, 1);
  d.stage = int(raw.stage, 0, 5, 0);
  d.clearedCycles = int(raw.clearedCycles, 0, 9999, Math.max(0, d.cycle - 1));
  if (d.clearedCycles < d.cycle - 1) d.clearedCycles = d.cycle - 1;
  d.bestCycle = Math.max(d.cycle, int(raw.bestCycle, 1, 9999, d.cycle));
  d.bestStage = int(raw.bestStage, 0, 5, d.stage);
  d.pointsTotal = int(raw.pointsTotal, 0, 1000000, 0);
  for (const k of ['H', 'A', 'B', 'S']) d.alloc[k] = int(raw.alloc?.[k], 0, 1000000, 0);
  const allocated = d.alloc.H + d.alloc.A + d.alloc.B + d.alloc.S;
  if (allocated > d.pointsTotal) d.pointsTotal = allocated;
  if (towerValidFormationArray(raw.formation)) d.formation = raw.formation.slice();
  const deckOptions = towerDeckOptions(d);
  if (typeof validateDeckArray === 'function' && validateDeckArray(raw.deck, deckOptions)) d.deck = raw.deck.slice();
  if (Array.isArray(raw.formationsByStage)) for (let i = 0; i < 6; i++) if (towerValidFormationArray(raw.formationsByStage[i])) d.formationsByStage[i] = raw.formationsByStage[i].slice();
  if (Array.isArray(raw.decksByStage) && typeof validateDeckArray === 'function') for (let i = 0; i < 6; i++) if (validateDeckArray(raw.decksByStage[i], deckOptions)) d.decksByStage[i] = raw.decksByStage[i].slice();
  if (Number.isSafeInteger(raw.aceId) && HERO_MAP[raw.aceId]) d.aceId = raw.aceId;
  if (Array.isArray(raw.choiceRewards)) {
    const seen = new Set();
    for (const entry of raw.choiceRewards.slice(0, 200)) {
      const cycle = entry?.cycle, choice = entry?.choice;
      if (Number.isSafeInteger(cycle) && cycle >= 15 && cycle % 5 === 0 && cycle <= d.clearedCycles && TOWER_CHOICE_KINDS.includes(choice) && !seen.has(cycle)) { seen.add(cycle); d.choiceRewards.push({ cycle, choice }); }
    }
    d.choiceRewards.sort((a, b) => a.cycle - b.cycle);
  }
  d.initialized = raw.initialized === true;
  return towerSyncLegacy(d);
}
function getTowerState() {
  try { return cleanTowerState(JSON.parse(localStorage.getItem(TOWER_STORAGE_KEY) || 'null')); }
  catch (_) { return towerDefaultState(); }
}
function writeTowerStateLocal(state) {
  const clean = cleanTowerState(state);
  try { localStorage.setItem(TOWER_STORAGE_KEY, JSON.stringify(clean)); } catch (_) {}
  return clean;
}
function saveTowerState(state) {
  const clean = writeTowerStateLocal(state);
  queueTowerCloudSave(clean);
  return clean;
}
// 初期編成・デッキはLv.2編成／チャレンジ専用デッキのコピーから始める。
function ensureTowerState() {
  let state = getTowerState();
  if (!state.initialized) {
    state.initialized = true;
    if (!state.formation && typeof challengeFormationIds === 'function') state.formation = challengeFormationIds(2);
    if (!state.deck && typeof challengeDeck !== 'undefined' && validateDeckArray(challengeDeck)) state.deck = challengeDeck.slice();
    state = writeTowerStateLocal(state);
  }
  return state;
}
function towerUnlocked() {
  const done = getChallenge2Progress().completed;
  return CHALLENGE2_ORDER.every((_, i) => done.includes(i));
}
function towerAllocated(state) { return state.alloc.H + state.alloc.A + state.alloc.B + state.alloc.S; }
function towerUnspent(state) { return Math.max(0, state.pointsTotal - towerAllocated(state)); }
// --- 節目報酬の派生判定（clearedCycles と選択履歴から導出。保存追加は選択履歴のみ） ---
function towerChoiceCount(state, kind) { return (state.choiceRewards || []).filter(e => e.choice === kind).length; }
function towerFreeRespec(state) { return state.clearedCycles >= 6; }
function towerStageFormationsUnlocked(state) { return state.clearedCycles >= 7; }
function towerDefeatCap(state) { return (state.clearedCycles >= 8 ? 5 : TOWER_REWARD_DEFEAT_CAP) + towerChoiceCount(state, 'defeatCap'); }
function towerDefeatFloor(state) { return state.clearedCycles >= 8; }
function towerAssistGuarantee(state) { return state.clearedCycles >= 9; }
function towerAceUnlocked(state) { return state.clearedCycles >= 10; }
function towerAceCapPoints(state) {
  if (state.clearedCycles < 10) return 0;
  return (state.clearedCycles >= 14 ? 80 : 40) + towerChoiceCount(state, 'aceCap') * 20;
}
function towerInitialHandBonus(state) { return state.clearedCycles >= 11 ? 1 : 0; }
function towerDeckOptions(state) { return state && state.clearedCycles >= 12 ? { relaxed: true } : undefined; }
function towerStageDecksUnlocked(state) { return state.clearedCycles >= 13; }
function towerCycleBonus(state) { return TOWER_REWARD_CYCLE_BONUS + towerChoiceCount(state, 'bonus') * 10; }
function towerTitleCycle(clearedCycles) {
  if (clearedCycles < 6) return null;
  if (clearedCycles < 10) return 6;
  return Math.floor(clearedCycles / 5) * 5;
}
function towerTitle(state) {
  const cycle = towerTitleCycle(state.clearedCycles);
  return cycle ? `無限塔${cycle}周到達` : null;
}
function towerPendingChoices(state) {
  const chosen = new Set((state.choiceRewards || []).map(e => e.cycle));
  const pending = [];
  for (let cycle = 15; cycle <= state.clearedCycles; cycle += 5) if (!chosen.has(cycle)) pending.push(cycle);
  return pending;
}
// エース追加分: 通常加算の50%（端数切り捨て）を、均衡配分capPoints分（各ステータス capPoints/4 pt分）で頭打ちにする。
function towerAceBonus(bonus, capPoints) {
  const extra = {};
  for (const k of ['H', 'A', 'B', 'S']) extra[k] = Math.min(Math.floor((bonus[k] || 0) / 2), Math.floor(capPoints / 4) * TOWER_HABS_PER_POINT[k]);
  return extra;
}
function towerDeckForStage(state, stage) {
  if (state && towerStageDecksUnlocked(state) && Number.isInteger(stage) && stage >= 0 && stage <= 5 && Array.isArray(state.decksByStage?.[stage])) return state.decksByStage[stage];
  return state ? state.deck : null;
}
function isEnhancedTierId(id) { return id >= 1200 && id <= 1235; }
// 制限解除の節目（clearedCycles = クリア済み周回数）
function towerRestrictionSummary(clearedCycles) {
  if (clearedCycles >= 5) return '番台・同名の制限なし';
  const parts = [];
  if (clearedCycles < 3) parts.push('同名重複禁止');
  if (clearedCycles === 0) parts.push('1100番台1体まで・1200番台使用不可');
  else if (clearedCycles === 1) parts.push('1100番台2体まで・1200番台使用不可');
  else if (clearedCycles <= 3) parts.push('1100番台2体まで・1200番台1体まで');
  else parts.push('1100/1200番台合計4体まで');
  return parts.join('、');
}
function towerNextUnlockText(clearedCycles) {
  const next = towerNextMilestone(clearedCycles);
  return `次回解放: ${next.cycle}周クリアで${next.label}`;
}
function towerRestrictionViolation(ids, clearedCycles = ensureTowerState().clearedCycles) {
  if (!Array.isArray(ids)) return null;
  if (clearedCycles < 3) {
    const names = ids.map(id => HERO_MAP[id]?.name).filter(Boolean);
    const dup = names.find((n, i) => names.indexOf(n) !== i);
    if (dup) return `無限塔では同名キャラクター（${dup}）の重複編成はできません（3周クリアで解除）。`;
  }
  const initial = ids.filter(isInitialTierId).length;
  const enhanced = ids.filter(isEnhancedTierId).length;
  if (clearedCycles === 0) {
    if (enhanced > 0) return '1200番台（強化版）は2周クリアまで使用できません。';
    if (initial > 1) return '1100番台（初期版）は1体までです（1周クリアで2体まで解放）。';
  } else if (clearedCycles === 1) {
    if (enhanced > 0) return '1200番台（強化版）は2周クリアまで使用できません。';
    if (initial > 2) return '1100番台（初期版）は2体までです。';
  } else if (clearedCycles <= 3) {
    if (initial > 2) return '1100番台（初期版）は2体までです（4周クリアで緩和）。';
    if (enhanced > 1) return '1200番台（強化版）は1体までです（4周クリアで緩和）。';
  } else if (clearedCycles === 4) {
    if (initial + enhanced > 4) return '1100/1200番台は合計4体までです（5周クリアで制限解除）。';
  }
  return null;
}
function towerPool(clearedCycles = ensureTowerState().clearedCycles) {
  return CARD_DATA.filter(c => c.userAdded || (c.id >= 1 && c.id <= 101) || (c.id >= 1000 && c.id <= 1035) || isInitialTierId(c.id) || (clearedCycles >= 2 && isEnhancedTierId(c.id)));
}
function towerFormationIds(stage) {
  const state = ensureTowerState();
  const target = Number.isInteger(stage) && stage >= 0 && stage <= 5 ? stage : state.stage;
  if (towerStageFormationsUnlocked(state) && towerValidFormationArray(state.formationsByStage[target])) return state.formationsByStage[target].slice();
  return (state.formation || challengeDefaultFormation()).slice();
}
function validTowerFormation(ids, clearedCycles = ensureTowerState().clearedCycles) {
  if (!Array.isArray(ids) || ids.length !== 6 || new Set(ids).size !== 6) return false;
  const pool = new Set(towerPool(clearedCycles).map(c => c.id));
  // 保存済み編成が未解放の1200番台を含む場合は違反理由で弾く（保持はする）。
  const storable = ids.every(id => pool.has(id) || isEnhancedTierId(id));
  return storable && ids.every(id => pool.has(id)) && !towerRestrictionViolation(ids, clearedCycles);
}
function towerFormationUsable(stage) { return validTowerFormation(towerFormationIds(stage)); }
function towerEnemyScaling(cycle, formation) {
  return towerScalingFor(formation, Math.max(0, cycle - 1));
}
// バトル生成直後（開幕処理後）に敵強化と味方HABS加算を適用する。無限塔以外では呼ばれない。
function towerApplyBattleScaling() {
  if (!game || game.challenge?.id !== 'tower') return;
  const cycle = game.challenge.cycle || 1;
  const formation = game.challenge.formation;
  const scaling = towerEnemyScaling(cycle, formation);
  const baseMult = CHALLENGE2_ENEMY_HP_MULTIPLIER[formation] || 1;
  const mult = baseMult * scaling.hpFactor;
  for (const h of game.players[1].team) {
    h.hp = Math.max(1, Math.round(h.hp * mult));
    h.maxHp = Math.max(1, Math.round(h.maxHp * mult));
    h.turnStartHp = h.hp;
    h.baseA += scaling.attack;
    h.baseD += scaling.defense;
    h.baseS += scaling.speed;
  }
  const alloc = game.challenge.alloc || { H: 0, A: 0, B: 0, S: 0 };
  const bonus = {
    H: alloc.H * TOWER_HABS_PER_POINT.H,
    A: alloc.A * TOWER_HABS_PER_POINT.A,
    B: alloc.B * TOWER_HABS_PER_POINT.B,
    S: alloc.S * TOWER_HABS_PER_POINT.S,
  };
  const state = ensureTowerState();
  const ace = towerAceUnlocked(state) && state.aceId !== null ? game.players[0].team.find(h => h.id === state.aceId) : null;
  const aceExtra = ace ? towerAceBonus(bonus, towerAceCapPoints(state)) : null;
  for (const h of game.players[0].team) {
    const extra = h === ace ? aceExtra : { H: 0, A: 0, B: 0, S: 0 };
    h.maxHp += bonus.H + extra.H; h.hp += bonus.H + extra.H; h.turnStartHp = h.hp;
    h.baseA += bonus.A + extra.A; h.baseD += bonus.B + extra.B; h.baseS += bonus.S + extra.S;
    if (h === ace) h.towerAce = true;
  }
  // 初期手札報酬（9周: 補助保証／11周: +1枚）。開幕ドロー後・1ターン目ドロー前に適用する。
  const player = game.players[0];
  if (towerAssistGuarantee(state)) {
    const assistNames = SUPPORTS.filter(name => name !== EXCEED_CARD);
    if (!player.hand.some(card => assistNames.includes(card))) {
      const deckIndex = player.deck.findIndex(card => assistNames.includes(card));
      if (deckIndex >= 0 && player.hand.length) {
        let handIndex = player.hand.findIndex(card => !SUPPORTS.includes(card));
        if (handIndex < 0) handIndex = player.hand.length - 1;
        [player.hand[handIndex], player.deck[deckIndex]] = [player.deck[deckIndex], player.hand[handIndex]];
        log(`無限塔報酬：初期手札に補助カード「${player.hand[handIndex]}」を確定しました（9周クリア報酬）`);
      }
    }
  }
  const handBonus = towerInitialHandBonus(state);
  if (handBonus > 0 && typeof draw === 'function') { draw(0, handBonus); log(`無限塔報酬：初期手札+${handBonus}枚（11周クリア報酬）`); }
  log(`無限塔 ${cycle}周目：敵HP×${mult.toFixed(3)}（Lv.2補正×${baseMult}×周回係数×${scaling.hpFactor.toFixed(3)}）、敵こうげき+${scaling.attack}／ぼうぎょ+${scaling.defense}／すばやさ+${scaling.speed}。味方HABS加算 H+${bonus.H}／A+${bonus.A}／B+${bonus.B}／S+${bonus.S}（編成全員）${ace ? `。エース「${ace.name}」は追加で H+${aceExtra.H}／A+${aceExtra.A}／B+${aceExtra.B}／S+${aceExtra.S}（加算1.5倍・追加分キャップ${towerAceCapPoints(state)}pt相当）` : ''}`);
}
function towerIsFrontier(state, cycle, stage) { return cycle === state.cycle && stage === state.stage; }
function towerStageOpen(state, cycle, stage) {
  if (cycle < 1 || stage < 0 || stage > 5) return false;
  if (cycle < state.cycle) return true;
  return cycle === state.cycle && stage <= state.stage;
}
// バトル終了時の進行・報酬処理。engine.js finish() から呼ばれる。
function towerOnBattleEnd(winner) {
  const state = ensureTowerState();
  const cycle = game.challenge.cycle || 1;
  const stage = game.challenge.stage;
  const frontier = towerIsFrontier(state, cycle, stage);
  const kills = game.players[1].team.filter(h => h.hp <= 0).length;
  let reward = 0, cycleBonus = 0, unlockedText = '';
  if (winner === 0 && frontier) {
    reward = TOWER_REWARD_WIN;
    if (stage === 5) {
      cycleBonus = towerCycleBonus(state);
      const before = state.clearedCycles;
      state.clearedCycles = Math.max(state.clearedCycles, cycle);
      state.cycle = cycle + 1;
      state.stage = 0;
      if (state.clearedCycles > before) unlockedText = towerMilestone(state.clearedCycles)?.unlocked || '';
    } else {
      state.stage = stage + 1;
    }
    if (state.cycle > state.bestCycle || (state.cycle === state.bestCycle && state.stage > state.bestStage)) {
      state.bestCycle = state.cycle; state.bestStage = state.stage;
    }
  } else if (winner !== 0 && frontier) {
    reward = Math.min(towerDefeatCap(state), kills);
    // 8周クリア報酬: 3ターン以上戦って敗北（引き分け含む）した場合は最低1pt。即敗北は従来どおり。
    if (towerDefeatFloor(state) && (game.turn || 0) >= 3) reward = Math.max(reward, 1);
  }
  state.pointsTotal += reward + cycleBonus;
  saveTowerState(state);
  game.challenge.towerReward = { reward, cycleBonus, kills, frontier, unlockedText, pointsTotal: state.pointsTotal };
  if (reward || cycleBonus) log(`無限塔報酬：強化ポイント +${reward + cycleBonus}pt${cycleBonus ? `（周回クリアボーナス${cycleBonus}pt含む）` : ''}（所持合計 ${state.pointsTotal}pt）`);
  if (unlockedText) log(`無限塔解放：${unlockedText}`);
}
function towerStartBattle(cycle, stage) {
  if (!towerUnlocked()) { alert('無限塔はチャレンジLv.2を全ステージ突破すると解放されます。'); return; }
  const state = ensureTowerState();
  if (!towerStageOpen(state, cycle, stage)) { alert('このステージはまだ解放されていません。'); return; }
  const ids = towerFormationIds(stage);
  if (!validTowerFormation(ids, state.clearedCycles)) {
    const violation = towerRestrictionViolation(ids, state.clearedCycles);
    alert(violation ? `無限塔編成が制限に違反しています。${violation}編成を選び直してください（保存済み編成は保持されます）。` : '無限塔編成に使用できないキャラクターが含まれています。編成を選び直してください。');
    openTowerBuilder(stage);
    return;
  }
  const formation = CHALLENGE2_FORMATIONS.find(f => f.key === CHALLENGE2_ORDER[stage]);
  if (!formation) return;
  const previous = { mode: config.mode, aiDifficulty: config.aiDifficulty, enemyPicks: config.picks[1].slice(), playerPicks: config.picks[0].slice() };
  config.mode = 'ai'; config.aiDifficulty = 'hard';
  config.picks[0] = ids; config.picks[1] = formation.ids.slice();
  config.challengeLevel = 3;
  challengeRunLevel = 'tower'; challengeRunStage = stage; towerRunCycle = cycle;
  plannedChoices = [];
  startMatch();
  challengeRunStage = null; challengeRunLevel = 'challenge1'; towerRunCycle = null;
  config.mode = previous.mode; config.aiDifficulty = previous.aiDifficulty;
  config.picks[1] = previous.enemyPicks; config.picks[0] = previous.playerPicks;
  saveConfig();
}
// --- クラウド同期（既存 challenge-progress API を challengeId='tower' で利用） ---
let towerCloudRevision = null, towerCloudReady = false, towerCloudQueue = Promise.resolve();
function towerProgressScore(s) { return s.clearedCycles * 100000 + s.cycle * 100 + s.stage; }
async function syncTowerFromCloud() {
  if (!accountUser || typeof accountGetChallengeProgress !== 'function') return;
  towerCloudReady = false;
  try {
    const remote = await accountGetChallengeProgress('tower');
    towerCloudRevision = Number.isSafeInteger(remote.revision) ? remote.revision : 0;
    const local = ensureTowerState();
    if (remote.data && typeof remote.data === 'object') {
      const remoteState = cleanTowerState(remote.data);
      // 進行が進んでいる方を採用する（端末間の巻き戻り防止）。
      if (towerProgressScore(remoteState) >= towerProgressScore(local)) {
        writeTowerStateLocal(remoteState);
      } else {
        const saved = await accountSaveChallengeProgress('tower', local, towerCloudRevision);
        towerCloudRevision = saved.revision;
      }
    } else if (local.clearedCycles > 0 || local.cycle > 1 || local.stage > 0 || local.pointsTotal > 0) {
      const saved = await accountSaveChallengeProgress('tower', local, towerCloudRevision);
      towerCloudRevision = saved.revision;
    }
    towerCloudReady = true;
  } catch (error) {
    towerCloudReady = false;
    console.warn('無限塔進行状況のクラウド取得に失敗しました。', error);
    if (typeof accountNotice !== 'undefined') accountNotice = '無限塔進行状況をクラウドから取得できませんでした：' + error.message;
  }
}
function queueTowerCloudSave(state) {
  if (!accountUser || !towerCloudReady || typeof accountSaveChallengeProgress !== 'function') return;
  const snapshot = cleanTowerState(state);
  towerCloudQueue = towerCloudQueue.then(async () => {
    try {
      if (towerCloudRevision === null) {
        const current = await accountGetChallengeProgress('tower');
        towerCloudRevision = current.revision || 0;
      }
      try {
        const saved = await accountSaveChallengeProgress('tower', snapshot, towerCloudRevision);
        towerCloudRevision = saved.revision;
      } catch (error) {
        if (error.status !== 409) throw error;
        const latest = await accountGetChallengeProgress('tower');
        towerCloudRevision = latest.revision || 0;
        const latestState = cleanTowerState(latest.data);
        const merged = towerProgressScore(snapshot) >= towerProgressScore(latestState) ? snapshot : latestState;
        writeTowerStateLocal(merged);
        const saved = await accountSaveChallengeProgress('tower', merged, towerCloudRevision);
        towerCloudRevision = saved.revision;
      }
    } catch (error) {
      console.warn('無限塔進行状況のクラウド保存に失敗しました。', error);
      if (typeof accountNotice !== 'undefined') accountNotice = '無限塔進行状況をクラウドに保存できませんでした：' + error.message;
    }
  });
}
// --- UI ---
function towerTabs(active) {
  return `<div class="mode-tabs challenge-tabs"><button data-act="challengeLevel" data-level="1" class="${active === 1 ? 'on' : ''}"><b>Lv.1</b><small>通常編成</small></button><button data-act="challengeLevel" data-level="2" class="${active === 2 ? 'on' : ''}"><b>Lv.2</b><small>強化編成</small></button><button data-act="challengeLevel" data-level="3" class="${active === 3 ? 'on' : ''}"><b>無限塔</b><small>エンドコンテンツ</small></button><button data-act="challengeLevel" data-level="4" class="${active === 4 ? 'on' : ''}"><b>変異塔</b><small>混成編成</small></button></div>`;
}
function renderTowerHabsPanel(state) {
  const unspent = towerUnspent(state);
  const free = towerFreeRespec(state);
  const rows = [['H', 'HP'], ['A', 'こうげき'], ['B', 'ぼうぎょ'], ['S', 'すばやさ']].map(([k, label]) => {
    const pts = state.alloc[k], gain = pts * TOWER_HABS_PER_POINT[k];
    return `<div class="tower-habs-row"><b>${k}</b><span>${label}</span><span class="tower-habs-value">${pts}pt（編成全員 ${label}+${gain}）</span><button class="small-outline" data-act="towerAlloc" data-stat="${k}" ${unspent > 0 ? '' : 'disabled'}>＋1pt</button></div>`;
  }).join('');
  let aceText = '';
  if (towerAceUnlocked(state)) {
    const bonus = { H: state.alloc.H * TOWER_HABS_PER_POINT.H, A: state.alloc.A * TOWER_HABS_PER_POINT.A, B: state.alloc.B * TOWER_HABS_PER_POINT.B, S: state.alloc.S * TOWER_HABS_PER_POINT.S };
    const extra = towerAceBonus(bonus, towerAceCapPoints(state));
    aceText = state.aceId !== null
      ? `<p class="muted">エース: <b>★${escapeHTML(HERO_MAP[state.aceId]?.name || `No.${state.aceId}`)}</b>（HABS加算1.5倍、追加分は${towerAceCapPoints(state)}pt相当まで。現在の追加分 H+${extra.H}／A+${extra.A}／B+${extra.B}／S+${extra.S}。エースが編成に含まれないステージでは適用されません）</p>`
      : `<p class="muted">エース未指定です。編成パネルから1体指定すると、そのキャラクターだけHABS加算が1.5倍になります（追加分は${towerAceCapPoints(state)}pt相当まで）。</p>`;
  }
  return `<section class="panel"><div class="section-top"><div><p class="eyebrow">GROWTH</p><h2>HABS強化ポイント</h2></div><div class="challenge-formation-actions"><button class="small-outline" data-act="towerRespec" ${towerAllocated(state) > 0 ? '' : 'disabled'}>${free ? '振り直し（全リセット・無料）' : '振り直し（全リセット・1ptロス）'}</button></div></div><p class="muted">所持ポイント <b>${state.pointsTotal}pt</b>／未振り分け <b>${unspent}pt</b>。1ptで H:HP+${TOWER_HABS_PER_POINT.H}／A:こうげき+${TOWER_HABS_PER_POINT.A}／B:ぼうぎょ+${TOWER_HABS_PER_POINT.B}／S:すばやさ+${TOWER_HABS_PER_POINT.S} を編成全員に加算します（上限なし、無限塔内のみ）。振り直しは全リセットで、${free ? '6周クリア報酬により無料です' : 'ペナルティとして総ポイントが1pt減ります'}。</p>${aceText}<div class="tower-habs-list">${rows}</div></section>`;
}
function towerSelectedStage(state) {
  if (!towerStageFormationsUnlocked(state) && !towerStageDecksUnlocked(state)) return state.stage;
  return Number.isInteger(towerFormationStage) && towerFormationStage >= 0 && towerFormationStage <= 5 ? towerFormationStage : state.stage;
}
function renderTowerFormationPanel(state) {
  const stage = towerSelectedStage(state);
  const ids = towerFormationIds(stage);
  const usable = validTowerFormation(ids, state.clearedCycles);
  const violation = towerRestrictionViolation(ids, state.clearedCycles);
  const stageFormations = towerStageFormationsUnlocked(state);
  const stageDecks = towerStageDecksUnlocked(state);
  const message = usable
    ? `無限塔専用の編成です（通常対戦・Lv.1・Lv.2とは独立）。現在の制限: ${towerRestrictionSummary(state.clearedCycles)}。${towerNextUnlockText(state.clearedCycles)}。`
    : `保存済みの無限塔編成は現在の制限に違反しています。${violation || ''}「編成を変更」で選び直してください（編成は保持されます）。`;
  const stageTabs = (stageFormations || stageDecks)
    ? `<div class="tower-stage-tabs" role="tablist" aria-label="ステージ切替">${TOWER_STAGE_LABELS.map((name, i) => `<button type="button" data-act="towerFormationStage" data-stage="${i}" class="${stage === i ? 'active' : ''}">${name}${i === state.stage ? '（挑戦中）' : ''}<small>${stageFormations ? (state.formationsByStage[i] ? '専用編成' : '共通編成') : ''}${stageFormations && stageDecks ? '／' : ''}${stageDecks ? (state.decksByStage[i] ? '専用デッキ' : '共通デッキ') : ''}</small></button>`).join('')}</div>`
    : '';
  const aceUnlocked = towerAceUnlocked(state);
  const aceControls = aceUnlocked
    ? `<div class="tower-ace-controls"><span>エース指定（全体で1体）:</span>${ids.map(id => `<button type="button" class="small-outline ${state.aceId === id ? 'active' : ''}" data-act="towerAce" data-id="${id}">${state.aceId === id ? '★' : ''}${escapeHTML(HERO_MAP[id]?.name || `No.${id}`)}</button>`).join('')}<button type="button" class="small-outline" data-act="towerAceClear" ${state.aceId === null ? 'disabled' : ''}>未指定にする</button>${state.aceId !== null && !ids.includes(state.aceId) ? `<span class="muted">現在のエース「${escapeHTML(HERO_MAP[state.aceId]?.name || `No.${state.aceId}`)}」はこのステージ編成に含まれていないため、このステージでは適用されません。</span>` : ''}</div>`
    : '';
  const deck = towerDeckForStage(state, stage);
  const customDeck = typeof validateDeckArray === 'function' && validateDeckArray(deck, towerDeckOptions(state));
  const deckLabel = stageDecks
    ? `無限塔デッキ（${TOWER_STAGE_LABELS[stage]}ステージ）: ${state.decksByStage[stage] ? 'ステージ専用60枚デッキ' : customDeck ? '共通60枚デッキ' : '編成からの自動作成'}`
    : `無限塔専用デッキ: ${customDeck ? 'カスタム60枚デッキ' : '編成からの自動作成'}`;
  return `<section class="panel"><div class="section-top"><div><p class="eyebrow">YOUR FORMATION</p><h2>挑戦する自分の編成（無限塔専用${stageFormations || stageDecks ? `・${TOWER_STAGE_LABELS[stage]}ステージ` : ''}）</h2></div><div class="challenge-formation-actions"><button class="small-outline" data-act="towerBuilderOpen" data-stage="${stage}">編成を変更</button>${stageFormations ? `<button class="small-outline" data-act="towerFormationCopyAll" data-stage="${stage}">この編成を全ステージへコピー</button>` : ''}<button class="small-outline" data-act="towerDeckOpen" data-stage="${stage}">デッキを編成</button></div></div>${stageTabs}<div class="roster-preview">${ids.map(id => `<span class="roster-mini" data-act="detail" data-id="${id}">${aceUnlocked && state.aceId === id ? '★' : ''}${escapeHTML(HERO_MAP[id]?.name || `No.${id}`)}</span>`).join('')}</div>${aceControls}${typeof momoBuildButton === 'function' ? momoBuildButton(0, ids) : ''}<p class="muted">${message}</p><p class="muted">${deckLabel}（敵側は自動作成です）。${state.clearedCycles >= 12 ? '塔デッキはMP単調制約なし・まほうの甲冑2枚まで（12周報酬）。' : ''}</p></section>`;
}
function renderTowerChoicePanel(state) {
  const pending = towerPendingChoices(state);
  const chosen = state.choiceRewards || [];
  if (!pending.length && !chosen.length) return '';
  const summary = chosen.length
    ? `<p class="muted">選択済みの恒常効果: 周回ボーナス+${towerChoiceCount(state, 'bonus') * 10}pt（現在${towerCycleBonus(state)}pt）／敗北報酬上限+${towerChoiceCount(state, 'defeatCap')}pt（現在${towerDefeatCap(state)}pt）／エースキャップ+${towerChoiceCount(state, 'aceCap') * 20}pt相当（現在${towerAceCapPoints(state)}pt相当）</p>`
    : '';
  const blocks = pending.map(cycle => `<div class="tower-choice-block"><p><b>${cycle}周クリア選択報酬</b>：次のうち1つを選んでください（恒常効果、変更不可）。</p><div class="tower-choice-options"><button type="button" class="line-btn" data-act="towerChoice" data-cycle="${cycle}" data-choice="bonus">周回ボーナス+10pt（現在${towerCycleBonus(state)}pt→${towerCycleBonus(state) + 10}pt）</button><button type="button" class="line-btn" data-act="towerChoice" data-cycle="${cycle}" data-choice="defeatCap">敗北報酬上限+1pt（現在${towerDefeatCap(state)}pt→${towerDefeatCap(state) + 1}pt）</button><button type="button" class="line-btn" data-act="towerChoice" data-cycle="${cycle}" data-choice="aceCap">エースキャップ+20pt相当（現在${towerAceCapPoints(state)}pt相当→${towerAceCapPoints(state) + 20}pt相当）</button></div></div>`).join('');
  return `<section class="panel tower-choice-panel"><div class="section-top"><div><p class="eyebrow">CHOICE REWARD</p><h2>選択報酬</h2></div></div>${blocks}${summary}</section>`;
}
function renderTower() {
  const state = ensureTowerState();
  const unlocked = towerUnlocked();
  const lv2Done = getChallenge2Progress().completed.length;
  const stages = TOWER_STAGE_LABELS.map((name, i) => {
    const f = CHALLENGE2_FORMATIONS.find(x => x.key === CHALLENGE2_ORDER[i]);
    const baseMult = CHALLENGE2_ENEMY_HP_MULTIPLIER[CHALLENGE2_ORDER[i]] || 1;
    const scaling = towerEnemyScaling(state.cycle, CHALLENGE2_ORDER[i]);
    const isFrontier = i === state.stage;
    const done = i < state.stage;
    return `<article class="panel challenge-stage ${done ? 'is-cleared' : ''} ${!unlocked || i > state.stage ? 'is-locked' : ''}"><div class="challenge-stage-number">${done ? '✓' : String(i + 1).padStart(2, '0')}</div><div class="challenge-stage-info"><p class="eyebrow">${state.cycle}周目 STAGE ${i + 1} · ${f?.name || ''}</p><h2>${name}編成</h2><p class="formation-catchphrase">${FORMATION_CATCHPHRASES[CHALLENGE2_ORDER[i]]}</p><p>敵HP×${(baseMult * scaling.hpFactor).toFixed(3)}／こうげき+${scaling.attack}／ぼうぎょ+${scaling.defense}／すばやさ+${scaling.speed}${isFrontier ? `。初回勝利で${TOWER_REWARD_WIN}pt${i === 5 ? `＋周回ボーナス${towerCycleBonus(state)}pt` : ''}` : done ? '（突破済み・再挑戦可、報酬なし）' : ''}</p></div><div class="challenge-stage-action">${!unlocked ? '<span class="locked-label">未解放</span>' : done ? `<span class="clear-label">突破済み</span><button class="line-btn" data-act="towerStart" data-cycle="${state.cycle}" data-stage="${i}">再挑戦</button>` : isFrontier ? `<button class="primary-btn" data-act="towerStart" data-cycle="${state.cycle}" data-stage="${i}">挑戦する</button>` : '<span class="locked-label">未解放</span>'}</div></article>`;
  }).join('');
  const prevCycle = state.cycle > 1 ? `<div class="challenge-footer"><span>前周回への再挑戦（報酬なし）:</span>${TOWER_STAGE_LABELS.map((name, i) => `<button class="line-btn" data-act="towerStart" data-cycle="${state.cycle - 1}" data-stage="${i}" ${unlocked ? '' : 'disabled'}>${state.cycle - 1}周目 ${name}</button>`).join('')}</div>` : '';
  const title = towerTitle(state);
  return `${towerTabs(3)}<section class="pagehead"><p class="eyebrow">ENDLESS TOWER</p><h1>無限塔 <span>${state.cycle}周目</span>${title ? ` <span class="tower-title${state.clearedCycles >= 15 ? ' tower-title-large' : ''}">称号「${title}」</span>` : ''}</h1><p>6編成を1周とし、周回ごとに敵が強化されます（強化量は編成ごとに異なります。各ステージに表示）。勝利報酬のポイントをHABSに振り分け、節目で編成制限も解除して追いつきましょう。負けても進行・育成・解放は保持され、倒した敵1体につき1pt（上限${towerDefeatCap(state)}pt${towerDefeatFloor(state) ? '、3ターン以上戦って敗北した場合は最低1pt' : ''}）もらえます。${towerNextUnlockText(state.clearedCycles)}。</p><p>${unlocked ? `到達記録: ${state.bestCycle}周目 ステージ${state.bestStage + 1}／クリア済み周回: ${state.clearedCycles}周` : `解放条件: チャレンジLv.2全ステージ突破（現在 ${lv2Done}/6）`}</p></section>
  ${renderTowerChoicePanel(state)}${renderTowerFormationPanel(state)}${renderTowerHabsPanel(state)}
  <div class="challenge-stage-list">${stages}</div>${prevCycle}
  <div class="challenge-footer"><span>現在 <b>${state.cycle}周目 ステージ${state.stage + 1}</b></span><button class="line-btn" data-act="towerReset">無限塔の進行・育成をリセット</button></div>`;
}
function towerSelectedChips() {
  const chips = towerDraft.map(id => `<button type="button" class="roster-mini challenge-chip" data-act="towerToggle" data-id="${id}" title="外す">${escapeHTML(HERO_MAP[id]?.name || `No.${id}`)} <span aria-hidden="true">×</span></button>`);
  for (let i = towerDraft.length; i < 6; i++) chips.push('<span class="roster-mini challenge-chip-empty">空き</span>');
  return chips.join('');
}
function openTowerBuilder(stage) {
  const state = ensureTowerState();
  towerDraftStage = Number.isInteger(stage) && stage >= 0 && stage <= 5 ? stage : towerSelectedStage(state);
  const pool = new Set(towerPool(state.clearedCycles).map(c => c.id));
  towerDraft = towerFormationIds(towerDraftStage).filter(id => pool.has(id));
  towerQuery = ''; towerPoolFilter = 'all';
  render();
}
function renderTowerBuilder() {
  if (!towerDraft) return '';
  const state = ensureTowerState();
  const cleared = state.clearedCycles;
  const inPool = c => towerPoolFilter === 'official' ? (!c.userAdded && c.id >= 1 && c.id <= 101) : towerPoolFilter === 'extra' ? (!c.userAdded && c.id >= 1000 && c.id <= 1035) : towerPoolFilter === 'initial' ? (!c.userAdded && isInitialTierId(c.id)) : towerPoolFilter === 'enhanced' ? (!c.userAdded && isEnhancedTierId(c.id)) : towerPoolFilter === 'added' ? !!c.userAdded : true;
  const cards = towerPool(cleared).filter(c => inPool(c) && (!towerQuery || c.name.includes(towerQuery) || (c.role || '').includes(towerQuery) || (c.archetype || '').includes(towerQuery)));
  const hasAdded = CARD_DATA.some(c => c.userAdded);
  const violation = towerRestrictionViolation(towerDraft, cleared);
  return `<div class="veil"><section class="modal roster-editor challenge-builder"><div class="modal-title"><div><p class="eyebrow">ENDLESS TOWER FORMATION</p><h2>無限塔編成${towerStageFormationsUnlocked(state) && Number.isInteger(towerDraftStage) ? `（${TOWER_STAGE_LABELS[towerDraftStage]}ステージ用）` : ''}</h2></div><button class="close-btn" data-act="towerBuilderCancel" aria-label="キャンセル">×</button></div><p class="muted">公式ロスター（No.1〜101）、1000番台（調整版）、1100番台（初期版）${cleared >= 2 ? '、1200番台（強化版）' : ''}${hasAdded ? '、追加登録カード' : ''}から6人選択します。残り <b>${6 - towerDraft.length}</b> 人。現在の制限: ${towerRestrictionSummary(cleared)}。${towerNextUnlockText(cleared)}。</p><p class="muted challenge-violation" ${violation ? '' : 'hidden'}>${violation ? escapeHTML(violation) : ''}</p><div class="challenge-selected">${towerSelectedChips()}</div>${typeof momoBuildButton === 'function' ? momoBuildButton(0, towerDraft) : ''}<div class="roster-filters"><input id="towerSearch" data-act="towerSearch" placeholder="キャラクターを検索" value="${escapeHTML(towerQuery)}"><select id="towerFilter" data-act="towerFilter"><option value="all" ${towerPoolFilter === 'all' ? 'selected' : ''}>すべて</option><option value="official" ${towerPoolFilter === 'official' ? 'selected' : ''}>公式ロスター</option><option value="extra" ${towerPoolFilter === 'extra' ? 'selected' : ''}>1000番台（調整版）</option><option value="initial" ${towerPoolFilter === 'initial' ? 'selected' : ''}>1100番台（初期版）</option>${cleared >= 2 ? `<option value="enhanced" ${towerPoolFilter === 'enhanced' ? 'selected' : ''}>1200番台（強化版）</option>` : `<option value="enhanced" disabled>1200番台（強化版）🔒 2周クリアで解放</option>`}${hasAdded ? `<option value="added" ${towerPoolFilter === 'added' ? 'selected' : ''}>追加登録カード</option>` : ''}</select></div><div class="roster-grid">${cards.map(c => { const checked = towerDraft.includes(c.id); return `<button class="roster-card ${checked ? 'checked' : ''}" data-act="towerToggle" data-id="${c.id}" type="button"><span class="roster-id">No.${c.id}</span><b>${escapeHTML(c.name)}</b><small>${escapeHTML(c.archetype)}</small><span class="roster-check">${checked ? '✓' : '＋'}</span></button>` }).join('') || '<p class="muted">該当するキャラクターがいません。</p>'}</div><div class="challenge-builder-actions"><button class="line-btn" data-act="towerBuilderCancel">キャンセル</button><button class="line-btn" data-act="towerDraftClear">全て外す</button><button class="primary-btn" data-act="towerBuilderConfirm" ${towerDraft.length !== 6 || violation ? 'disabled' : ''}>この編成を決定 (${towerDraft.length}/6)</button></div></section></div>`;
}
function refreshTowerBuilderDom() {
  const modal = document.querySelector('.challenge-builder'); if (!modal || !towerDraft) return;
  modal.querySelectorAll('.roster-card[data-id]').forEach(card => { const checked = towerDraft.includes(Number(card.dataset.id)); card.classList.toggle('checked', checked); const mark = card.querySelector('.roster-check'); if (mark) mark.textContent = checked ? '✓' : '＋'; });
  const selected = modal.querySelector('.challenge-selected'); if (selected) selected.innerHTML = towerSelectedChips();
  const remaining = modal.querySelector('.muted b'); if (remaining) remaining.textContent = String(6 - towerDraft.length);
  const violation = towerRestrictionViolation(towerDraft, ensureTowerState().clearedCycles);
  const violationEl = modal.querySelector('.challenge-violation');
  if (violationEl) { violationEl.hidden = !violation; violationEl.textContent = violation || ''; }
  const confirmButton = modal.querySelector('button.primary-btn[data-act="towerBuilderConfirm"]');
  if (confirmButton) { confirmButton.disabled = towerDraft.length !== 6 || !!violation; confirmButton.textContent = `この編成を決定 (${towerDraft.length}/6)`; }
}
function renderTowerVictory() {
  const win = game.winner;
  const cleared = win === 0;
  const cycle = game.challenge.cycle || 1;
  const stage = game.challenge.stage;
  const reward = game.challenge.towerReward || { reward: 0, cycleBonus: 0, kills: 0, frontier: false, unlockedText: '' };
  const state = ensureTowerState();
  const nextButton = cleared && reward.frontier
    ? `<button class="line-btn" data-act="towerStart" data-cycle="${state.cycle}" data-stage="${state.stage}">次のステージへ →（${state.cycle}周目 ${TOWER_STAGE_LABELS[state.stage]}）</button>`
    : !cleared && reward.frontier
      ? `<button class="line-btn" data-act="towerStart" data-cycle="${cycle}" data-stage="${stage}">再挑戦する</button>`
      : '';
  const title = towerTitle(state);
  const pendingChoices = towerPendingChoices(state);
  return `<section class="victory"><p class="eyebrow">ENDLESS TOWER ${cycle}周目 ${cleared ? 'CLEARED' : 'FAILED'}</p><div class="victory-icon">${cleared ? '◇' : '◆'}</div><h1>${cleared ? 'ステージ突破' : 'ステージ失敗'}</h1>${title ? `<p><span class="tower-title${state.clearedCycles >= 15 ? ' tower-title-large' : ''}">称号「${title}」</span></p>` : ''}<p>${escapeHTML(CHALLENGE2_FORMATIONS.find(f => f.key === game.challenge.formation)?.name || '')}との対戦結果：${cleared ? '勝利' : win < 0 ? '引き分け' : '敗北'}${reward.reward || reward.cycleBonus ? `。強化ポイント +${reward.reward + reward.cycleBonus}pt（所持合計 ${state.pointsTotal}pt）` : reward.frontier && !cleared ? `。倒した敵${reward.kills}体、報酬なし` : ''}${reward.unlockedText ? `。${escapeHTML(reward.unlockedText)}` : ''}${pendingChoices.length ? `。未選択の選択報酬（${pendingChoices.join('・')}周分）があります。無限塔画面で選んでください` : ''}</p><div class="victory-actions"><button class="primary-btn" data-act="challengeHome">無限塔画面へ戻る</button>${nextButton}</div></section>${typeof dailyResultHtml === 'function' ? dailyResultHtml() : ''}<div class="log-panel"><div class="boxheading"><h3>対戦ログ</h3></div><div class="log-list">${game.log.slice(0, 65).map(v => `<p>${escapeHTML(v)}</p>`).join('')}</div></div>`;
}
// ui.js handleAction から呼ばれる。処理したら true。
function towerHandleAction(el) {
  const a = el.dataset.act;
  switch (a) {
    case 'towerStart': towerStartBattle(Number(el.dataset.cycle), Number(el.dataset.stage)); return true;
    case 'towerBuilderOpen': openTowerBuilder(Number(el.dataset.stage)); return true;
    case 'towerFormationStage': { const stage = Number(el.dataset.stage); if (Number.isInteger(stage) && stage >= 0 && stage <= 5) towerFormationStage = stage; render(); return true; }
    case 'towerFormationCopyAll': {
      const state = ensureTowerState();
      if (!towerStageFormationsUnlocked(state)) return true;
      const stage = Number(el.dataset.stage);
      const ids = towerFormationIds(Number.isInteger(stage) ? stage : state.stage);
      if (!confirm(`現在の編成を全ステージの編成としてコピーしますか？（各ステージの専用編成は上書きされます）`)) return true;
      state.formationsByStage = state.formationsByStage.map(() => ids.slice());
      saveTowerState(state); render(); return true;
    }
    case 'towerAce': {
      const state = ensureTowerState();
      const id = Number(el.dataset.id);
      if (!towerAceUnlocked(state) || !HERO_MAP[id]) return true;
      state.aceId = id;
      saveTowerState(state); render(); return true;
    }
    case 'towerAceClear': {
      const state = ensureTowerState();
      state.aceId = null;
      saveTowerState(state); render(); return true;
    }
    case 'towerChoice': {
      const state = ensureTowerState();
      const cycle = Number(el.dataset.cycle), choice = el.dataset.choice;
      if (!TOWER_CHOICE_KINDS.includes(choice) || !towerPendingChoices(state).includes(cycle)) return true;
      const label = choice === 'bonus' ? '周回ボーナス+10pt' : choice === 'defeatCap' ? '敗北報酬上限+1pt' : 'エースキャップ+20pt相当';
      if (!confirm(`${cycle}周クリア選択報酬として「${label}」を選びますか？（恒常効果、変更できません）`)) return true;
      state.choiceRewards = [...state.choiceRewards, { cycle, choice }];
      saveTowerState(state); render(); return true;
    }
    case 'towerBuilderCancel': towerDraft = null; towerDraftStage = null; render(); return true;
    case 'towerDraftClear': if (towerDraft) { towerDraft = []; refreshTowerBuilderDom(); } return true;
    case 'towerToggle': {
      if (!towerDraft) return true;
      const id = Number(el.dataset.id);
      if (towerDraft.includes(id)) towerDraft = towerDraft.filter(x => x !== id);
      else if (!towerPool().some(c => c.id === id)) return true;
      else if (towerDraft.length >= 6) { alert('無限塔編成は6人までです。外してから選んでください'); return true; }
      else {
        const violation = towerRestrictionViolation(towerDraft.concat(id));
        if (violation) { alert(violation); return true; }
        towerDraft.push(id);
      }
      refreshTowerBuilderDom(); return true;
    }
    case 'towerBuilderConfirm': {
      const state = ensureTowerState();
      if (!validTowerFormation(towerDraft, state.clearedCycles)) return true;
      if (towerStageFormationsUnlocked(state) && Number.isInteger(towerDraftStage)) {
        state.formationsByStage[towerDraftStage] = towerDraft.slice();
        towerFormationStage = towerDraftStage;
      } else {
        state.formation = towerDraft.slice();
      }
      towerDraft = null; towerDraftStage = null;
      saveTowerState(state); render(); return true;
    }
    case 'towerDeckOpen': openTowerDeckEditor(Number(el.dataset.stage)); render(); return true;
    case 'towerAlloc': {
      const state = ensureTowerState();
      const stat = el.dataset.stat;
      if (!['H', 'A', 'B', 'S'].includes(stat) || towerUnspent(state) <= 0) return true;
      state.alloc[stat]++;
      saveTowerState(state); render(); return true;
    }
    case 'towerRespec': {
      const state = ensureTowerState();
      if (towerAllocated(state) <= 0) return true;
      const free = towerFreeRespec(state);
      if (!confirm(free
        ? `HABSの振り分けをすべてリセットしますか？6周クリア報酬により無料です（総ポイント ${state.pointsTotal}pt のまま）。`
        : `HABSの振り分けをすべてリセットしますか？ペナルティとして総ポイントが1pt減ります（${state.pointsTotal}pt → ${Math.max(0, state.pointsTotal - 1)}pt）。`)) return true;
      state.alloc = { H: 0, A: 0, B: 0, S: 0 };
      if (!free) state.pointsTotal = Math.max(0, state.pointsTotal - 1);
      saveTowerState(state); render(); return true;
    }
    case 'towerReset': {
      if (!confirm('無限塔の進行・育成・制限解除・専用編成/デッキをすべてリセットしますか？')) return true;
      const fresh = towerDefaultState();
      fresh.initialized = true;
      fresh.formation = typeof challengeFormationIds === 'function' ? challengeFormationIds(2) : null;
      fresh.deck = typeof challengeDeck !== 'undefined' && validateDeckArray(challengeDeck) ? challengeDeck.slice() : null;
      towerFormationStage = null; towerDraft = null; towerDraftStage = null;
      saveTowerState(fresh); render(); return true;
    }
    default: return false;
  }
}
function towerHandleForm(el) {
  const a = el.dataset.act;
  if (a === 'towerSearch') {
    const pos = el.selectionStart;
    towerQuery = el.value;
    render();
    const input = $('#towerSearch');
    if (input) { input.focus(); input.setSelectionRange(pos, pos); }
    return true;
  }
  if (a === 'towerFilter') { towerPoolFilter = el.value; render(); return true; }
  return false;
}
