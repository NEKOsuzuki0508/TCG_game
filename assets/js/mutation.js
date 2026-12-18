/* 変異塔（第1段階）: 無限塔5周クリアで解放される並列の別塔。
   固定混成6ステージ（隣接ペア3+3、全36体登場）＋周回変異ルール1つ。
   HABS育成・進行・称号は無限塔と独立。制限なし・節目QoL全部入り。
   設計: tcg-opt/mutation-tower-plan.md（検討書 mutation-tower-design.md §8/§9） */
'use strict';
const MUTATION_STORAGE_KEY = 'tcg_mutation_v1';
const MUTATION_REWARD_WIN = 5;         // 初回勝利（フロンティア突破）ポイント
const MUTATION_REWARD_CYCLE_BONUS = 10; // 周回クリアボーナス（選択報酬で+10ずつ）
const MUTATION_DEFEAT_CAP = 5;         // 敗北時: 倒した敵1体1pt、上限5pt（開始時から）
const MUTATION_UNLOCK_TOWER_CYCLES = 5; // 解放条件: 無限塔5周クリア
// 混成ステージ（Lv.2順序の隣接ペア。各編成の6体をA/B組に分け全36体登場）
const MUTATION_STAGES = [
  { key: 'counter-burn', label: '反撃×燃焼', origins: ['counter', 'burn'], ids: [1207, 1210, 1209, 1224, 1227, 1228], aceId: 1207 },
  { key: 'burn-status', label: '燃焼×状態異常', origins: ['burn', 'status'], ids: [1225, 1226, 1229, 1218, 1220, 1222], aceId: 1225 },
  { key: 'status-combo', label: '状態異常×連撃', origins: ['status', 'combo'], ids: [1219, 1221, 1223, 1232, 1234, 1235], aceId: 1219 },
  { key: 'combo-spread', label: '連撃×拡散', origins: ['combo', 'spread'], ids: [1230, 1231, 1233, 1212, 1214, 1217], aceId: 1231 },
  { key: 'spread-mag', label: '拡散×磁気', origins: ['spread', 'mag'], ids: [1213, 1215, 1216, 1202, 1204, 1205], aceId: 1213 },
  { key: 'mag-counter', label: '磁気×反撃', origins: ['mag', 'counter'], ids: [1200, 1201, 1203, 1206, 1208, 1211], aceId: 1200 },
];
const MUTATION_STAGE_LABELS = MUTATION_STAGES.map(s => s.label);
// キャッチフレーズ案（既存6編成の作法に合わせた案。文言差し替えはこの定数のみ）
const MUTATION_CATCHPHRASES = {
  'counter-burn': '殴れば殴るほど焼け焦げる！反撃燃焼編成！',
  'burn-status': 'じわじわ焼いて弱らせる！燃焼状態異常編成！',
  'status-combo': '弱らせてから止まらない連撃！状態異常連撃編成！',
  'combo-spread': '止まらない連撃が隣まで届く！連撃拡散編成！',
  'spread-mag': '隣にいるだけで爆殺！拡散磁気編成！',
  'mag-counter': '爆殺を殴り返す！磁気反撃編成！',
};
// ステージ全体係数（較正調整はこの1つに絞る。制限なし編成の味方に合わせ、
// 適用: 出身編成の区分式をround(2(c-1))周先で評価＋敵HP倍率×(1+0.5(c-1))、
// A+round(15(c-1))/B+round(10(c-1))/S+round(7(c-1)) の平坦追加）
const MUTATION_STAGE_COEFFICIENTS = [3.6, 3.7, 3.2, 3.2, 4.7, 3.2];
// 変異塔専用の周回強度テーブル（ステージ×周回、1〜20周）。
// 無限塔区分式の逓減と味方+40pt/周の閾値で勝率が跳ねるため、単一の成長率では
// 帯に入らない。強度pはHP倍率へ×p、A/B/Sへ平坦追加として適用する。
// 21周目以降は18〜20周目の幾何平均から周回ごとに×1.02で外挿する。
const MUTATION_CYCLE_POWER = [
  [1.0155, 1.0558, 1.0703, 1.0749, 1.1826, 1.2056, 1.2282, 1.3147, 1.1600, 1.3258, 1.5979, 1.6287, 1.6001, 1.6256, 1.2858, 1.4427, 1.5661, 1.7001, 1.6781, 1.6563],
  [1.0108, 1.0661, 1.0727, 1.0876, 1.2425, 1.2575, 1.3000, 1.3417, 1.0798, 1.2844, 1.4147, 1.4559, 1.4164, 1.4467, 1.0927, 1.2663, 1.3614, 1.4637, 1.4800, 1.4964],
  [0.9037, 0.9223, 0.9366, 0.9648, 1.0769, 1.1179, 1.1833, 1.1417, 1.1975, 1.1337, 1.2233, 1.1866, 1.1926, 1.1902, 1.2536, 1.0811, 1.1576, 1.2396, 1.2379, 1.2363],
  [0.9688, 1.0251, 0.9864, 1.0422, 1.3825, 1.2832, 1.2762, 1.3554, 1.2238, 1.3198, 1.4681, 1.2979, 1.2866, 1.3034, 1.3195, 1.2540, 1.3011, 1.3500, 1.3674, 1.3850],
  [1.0800, 1.1395, 1.1601, 1.1733, 1.2824, 1.3296, 1.3208, 1.4744, 1.2026, 1.4109, 1.6213, 1.3545, 1.2990, 1.3167, 1.0935, 1.3600, 1.4187, 1.4799, 1.4949, 1.5100],
  [1.0457, 1.0718, 1.1068, 1.1257, 1.2270, 1.3205, 1.3831, 1.2123, 1.3471, 1.1781, 1.2858, 1.3289, 1.3066, 1.2992, 1.1952, 1.1915, 1.2550, 1.3218, 1.3382, 1.3548],
];
// 平坦追加の整数丸めで勝率が跳ねるセルだけ、HP倍率で細調整する（キー: ステージ-周回）。
const MUTATION_CYCLE_HP_ADJUST = { '0-1': 1.15, '0-2': 1.15, '0-7': 1.03, '1-5': 1.05, '3-5': 1.05 };
const MUTATION_CYCLE_STAT_ADJUST = { '0-1': { b: 4, s: 3 }, '0-2': { b: 4, s: 3 } };
function mutationCyclePower(stage, cycle) {
  const row = MUTATION_CYCLE_POWER[stage] || MUTATION_CYCLE_POWER[0];
  const c = Math.max(1, cycle || 1);
  if (c <= row.length) return row[c - 1];
  const base = Math.pow(row[17] * row[18] * row[19], 1 / 3);
  return base * Math.pow(1.02, c - row.length);
}
// 変異ルール（敵強化型・環境型のみ。周回ローテーションで1つ、全ステージ共通）
const MUTATION_RULES = [
  { key: 'shield', label: '開幕シールド', desc: '敵全員にシールド+1で開始' },
  { key: 'hand', label: '敵の初期手札+2', desc: '敵の初期手札が2枚多い' },
  { key: 'ace', label: '敵エース強化', desc: '敵エースのHP×1.2、こうげき/ぼうぎょ/すばやさ加算が2倍分追加' },
  { key: 'attack', label: '敵のこうげき+10%', desc: '敵全員のこうげきが10%高い' },
  { key: 'regen', label: '敵の再生', desc: '毎ターン開始時、敵の生存者全員がHP+5回復' },
  { key: 'time', label: '時間制限40ターン', desc: '40ターン終了時点で決着しなければ敵の勝利' },
];
function mutationRuleForCycle(cycle) {
  if (mutationRuleOverride) return MUTATION_RULES.find(r => r.key === mutationRuleOverride) || MUTATION_RULES[0];
  return MUTATION_RULES[((Math.max(1, cycle || 1) - 1) % MUTATION_RULES.length + MUTATION_RULES.length) % MUTATION_RULES.length];
}
function mutationOriginOf(id) {
  if (id >= 1200 && id <= 1205) return 'mag';
  if (id >= 1206 && id <= 1211) return 'counter';
  if (id >= 1212 && id <= 1217) return 'spread';
  if (id >= 1218 && id <= 1223) return 'status';
  if (id >= 1224 && id <= 1229) return 'burn';
  if (id >= 1230 && id <= 1235) return 'combo';
  return null;
}
let mutationRunCycle = null;
let mutationQolOverride = null; // 較正測定用（節目QoL未算入）。通常プレイではnullのまま
let mutationAiMode = 'mixed'; // スパイク検証用（'generic'で汎用AIのみ）。通常プレイでは'mixed'のまま
let mutationCoefMapping = null; // 較正測定用（係数の適用式比較）。通常プレイではnullのまま
let mutationRuleOverride = null; // 較正測定用（変異ルール強さ比較）。通常プレイではnullのまま
let mutationDraft = null, mutationDraftStage = null, mutationFormationStage = null, mutationQuery = '', mutationPoolFilter = 'all';

function mutationDefaultState() {
  return { cycle: 1, stage: 0, clearedCycles: 0, bestCycle: 1, bestStage: 0, pointsTotal: 0, alloc: { H: 0, A: 0, B: 0, S: 0 }, formation: null, deck: null, formationsByStage: [null, null, null, null, null, null], decksByStage: [null, null, null, null, null, null], aceId: null, choiceRewards: [], initialized: false };
}
function mutationDeckOptions() { return { relaxed: true }; } // デッキ緩和は開始時から（変異塔デッキのみ）
// 旧formation/deckへ「現在フロンティアのステージ編成/デッキ」を二重書きする（旧クライアント互換）。
function mutationSyncLegacy(state) {
  if (towerValidFormationArray(state.formationsByStage?.[state.stage])) state.formation = state.formationsByStage[state.stage].slice();
  if (Array.isArray(state.decksByStage?.[state.stage])) state.deck = state.decksByStage[state.stage].slice();
  return state;
}
function cleanMutationState(raw) {
  const d = mutationDefaultState();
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
  if (typeof validateDeckArray === 'function' && validateDeckArray(raw.deck, mutationDeckOptions())) d.deck = raw.deck.slice();
  if (Array.isArray(raw.formationsByStage)) for (let i = 0; i < 6; i++) if (towerValidFormationArray(raw.formationsByStage[i])) d.formationsByStage[i] = raw.formationsByStage[i].slice();
  if (Array.isArray(raw.decksByStage) && typeof validateDeckArray === 'function') for (let i = 0; i < 6; i++) if (validateDeckArray(raw.decksByStage[i], mutationDeckOptions())) d.decksByStage[i] = raw.decksByStage[i].slice();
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
  return mutationSyncLegacy(d);
}
function getMutationState() {
  try { return cleanMutationState(JSON.parse(localStorage.getItem(MUTATION_STORAGE_KEY) || 'null')); }
  catch (_) { return mutationDefaultState(); }
}
function writeMutationStateLocal(state) {
  const clean = cleanMutationState(state);
  try { localStorage.setItem(MUTATION_STORAGE_KEY, JSON.stringify(clean)); } catch (_) {}
  return clean;
}
function saveMutationState(state) {
  const clean = writeMutationStateLocal(state);
  queueMutationCloudSave(clean);
  return clean;
}
// 初期編成・デッキ・エースは無限塔のコピーから始める（育成ptはゼロから独立）。
function ensureMutationState() {
  let state = getMutationState();
  if (!state.initialized) {
    state.initialized = true;
    if (typeof ensureTowerState === 'function') {
      const tower = ensureTowerState();
      if (!state.formation && tower.formation) state.formation = tower.formation.slice();
      for (let i = 0; i < 6; i++) {
        if (!state.formationsByStage[i] && tower.formationsByStage?.[i]) state.formationsByStage[i] = tower.formationsByStage[i].slice();
        if (!state.decksByStage[i] && tower.decksByStage?.[i]) state.decksByStage[i] = tower.decksByStage[i].slice();
      }
      if (!state.deck && tower.deck) state.deck = tower.deck.slice();
      if (state.aceId === null && tower.aceId !== null) state.aceId = tower.aceId;
    }
    if (!state.formation && typeof challengeFormationIds === 'function') state.formation = challengeFormationIds(2);
    state = writeMutationStateLocal(state);
  }
  return state;
}
function mutationUnlocked() {
  return typeof ensureTowerState === 'function' && ensureTowerState().clearedCycles >= MUTATION_UNLOCK_TOWER_CYCLES;
}
function mutationAllocated(state) { return state.alloc.H + state.alloc.A + state.alloc.B + state.alloc.S; }
function mutationUnspent(state) { return Math.max(0, state.pointsTotal - mutationAllocated(state)); }
// --- QoL全部入り＋成長連動（エースキャップ・選択報酬・称号） ---
function mutationChoiceCount(state, kind) { return (state.choiceRewards || []).filter(e => e.choice === kind).length; }
function mutationDefeatCap(state) { return MUTATION_DEFEAT_CAP + mutationChoiceCount(state, 'defeatCap'); }
function mutationAceCapPoints(state) {
  return (state.clearedCycles >= 14 ? 80 : 40) + mutationChoiceCount(state, 'aceCap') * 20;
}
function mutationCycleBonus(state) { return MUTATION_REWARD_CYCLE_BONUS + mutationChoiceCount(state, 'bonus') * 10; }
function mutationTitleCycle(clearedCycles) {
  if (clearedCycles < 6) return null;
  if (clearedCycles < 10) return 6;
  return Math.floor(clearedCycles / 5) * 5;
}
function mutationTitle(state) {
  const cycle = mutationTitleCycle(state.clearedCycles);
  return cycle ? `変異塔${cycle}周到達` : null;
}
function mutationPendingChoices(state) {
  const chosen = new Set((state.choiceRewards || []).map(e => e.cycle));
  const pending = [];
  for (let cycle = 15; cycle <= state.clearedCycles; cycle += 5) if (!chosen.has(cycle)) pending.push(cycle);
  return pending;
}
function mutationMilestone(cycle) {
  if (cycle === 6 || cycle === 10) return { cycle, label: `称号「変異塔${cycle}周到達」`, unlocked: `称号「変異塔${cycle}周到達」を獲得しました` };
  if (cycle === 14) return { cycle, label: 'エース追加分キャップを80pt相当へ拡張', unlocked: 'エースの追加分キャップが80pt相当へ拡張されました' };
  if (cycle === 15) return { cycle, label: '称号「変異塔15周到達」＋選択報酬の解禁', unlocked: '称号「変異塔15周到達」を獲得しました。以降5周クリアごとに選択報酬を選べるようになりました' };
  if (cycle > 15 && cycle % 5 === 0) return { cycle, label: `称号「変異塔${cycle}周到達」＋選択報酬`, unlocked: `称号「変異塔${cycle}周到達」を獲得しました。選択報酬を選べます` };
  return null;
}
function mutationNextMilestone(clearedCycles) {
  for (const cycle of [6, 10, 14, 15]) if (cycle > clearedCycles) return mutationMilestone(cycle);
  return mutationMilestone(Math.max(20, (Math.floor(clearedCycles / 5) + 1) * 5));
}
function mutationDeckForStage(state, stage) {
  if (state && Number.isInteger(stage) && stage >= 0 && stage <= 5 && Array.isArray(state.decksByStage?.[stage])) return state.decksByStage[stage];
  return state ? state.deck : null;
}
function mutationPool() { return towerPool(99); } // 制限なし（1200番台含む全候補）
function mutationFormationIds(stage) {
  const state = ensureMutationState();
  const target = Number.isInteger(stage) && stage >= 0 && stage <= 5 ? stage : state.stage;
  if (towerValidFormationArray(state.formationsByStage[target])) return state.formationsByStage[target].slice();
  return (state.formation || challengeDefaultFormation()).slice();
}
function validMutationFormation(ids) {
  if (!towerValidFormationArray(ids)) return false;
  const pool = new Set(mutationPool().map(c => c.id));
  return ids.every(id => pool.has(id));
}
// キャラ別敵強化: 出身編成のLv.2 HP倍率 × 無限塔区分式 × ステージ係数 × 周回強度。
function mutationEnemyScalingFor(id, cycle, stage) {
  const origin = mutationOriginOf(id);
  const coef0 = MUTATION_STAGE_COEFFICIENTS[stage] ?? 1;
  const offset = mutationCoefMapping?.mode === 'offset' ? Math.round(coef0)
    : (!mutationCoefMapping || mutationCoefMapping.mode === 'combo') ? Math.round(2 * (coef0 - 1)) : 0;
  const scaling = towerScalingFor(origin, Math.max(0, cycle - 1 + offset));
  const coef = MUTATION_STAGE_COEFFICIENTS[stage] ?? 1;
  const m = mutationCoefMapping?.mode === 'offset' ? { hp: 0, a: 0, b: 0, s: 0, decay: 1 }
    : (!mutationCoefMapping || mutationCoefMapping.mode === 'combo') ? { hp: 0.5, a: 15, b: 10, s: 7, decay: 1 }
    : mutationCoefMapping;
  const eff = 1 + (coef - 1) * Math.pow(m.decay ?? 1, Math.max(0, cycle - 1));
  const power = mutationCoefMapping && Number.isFinite(mutationCoefMapping.power)
    ? mutationCoefMapping.power : mutationCyclePower(stage, cycle);
  const hpAdjust = mutationCoefMapping && Number.isFinite(mutationCoefMapping.hpAdjust)
    ? mutationCoefMapping.hpAdjust : (MUTATION_CYCLE_HP_ADJUST[stage + '-' + cycle] || 1);
  const statAdjust = mutationCoefMapping?.statAdjust || MUTATION_CYCLE_STAT_ADJUST[stage + '-' + cycle] || {};
  return {
    origin,
    hpMult: (CHALLENGE2_ENEMY_HP_MULTIPLIER[origin] || 1) * scaling.hpFactor * (1 + (eff - 1) * m.hp) * power * hpAdjust,
    attack: scaling.attack + Math.round(m.a * (eff - 1)) + Math.round(150 * (power - 1)),
    defense: scaling.defense + Math.round(m.b * (eff - 1)) + Math.round(120 * (power - 1)) + (statAdjust.b || 0),
    speed: scaling.speed + Math.round(m.s * (eff - 1)) + Math.round(60 * (power - 1)) + (statAdjust.s || 0),
    scaling, coef, power, hpAdjust,
  };
}
// バトル生成直後（開幕処理後）に敵強化・変異ルール・味方HABS加算を適用する。変異塔以外では呼ばれない。
function mutationApplyBattleScaling() {
  if (!game || game.challenge?.id !== 'mutation') return;
  const cycle = game.challenge.cycle || 1;
  const stage = game.challenge.stage;
  const def = MUTATION_STAGES[stage];
  const rule = mutationRuleForCycle(cycle);
  game.challenge.rule = rule.key;
  for (const h of game.players[1].team) {
    const s = mutationEnemyScalingFor(h.id, cycle, stage);
    h.hp = Math.max(1, Math.round(h.hp * s.hpMult));
    h.maxHp = Math.max(1, Math.round(h.maxHp * s.hpMult));
    h.turnStartHp = h.hp;
    h.baseA += s.attack;
    h.baseD += s.defense;
    h.baseS += s.speed;
    if (rule.key === 'shield') h.nextBarrierHostile = (h.nextBarrierHostile || 0) + 1;
    if (rule.key === 'attack') h.baseA = Math.round(h.baseA * 1.1);
    if (rule.key === 'ace' && h.id === def.aceId) {
      h.hp = Math.max(1, Math.round(h.hp * 1.2));
      h.maxHp = Math.max(1, Math.round(h.maxHp * 1.2));
      h.turnStartHp = h.hp;
      h.baseA += s.scaling.attack;
      h.baseD += s.scaling.defense;
      h.baseS += s.scaling.speed;
      h.mutationAce = true;
    }
  }
  if (rule.key === 'hand' && typeof draw === 'function') draw(1, 2);
  const alloc = game.challenge.alloc || { H: 0, A: 0, B: 0, S: 0 };
  const bonus = {
    H: alloc.H * TOWER_HABS_PER_POINT.H,
    A: alloc.A * TOWER_HABS_PER_POINT.A,
    B: alloc.B * TOWER_HABS_PER_POINT.B,
    S: alloc.S * TOWER_HABS_PER_POINT.S,
  };
  const state = ensureMutationState();
  const qol = mutationQolOverride !== null ? mutationQolOverride : game.challenge.mutationQol !== false;
  const ace = qol && state.aceId !== null ? game.players[0].team.find(h => h.id === state.aceId) : null;
  const aceExtra = ace ? towerAceBonus(bonus, mutationAceCapPoints(state)) : null;
  for (const h of game.players[0].team) {
    const extra = h === ace ? aceExtra : { H: 0, A: 0, B: 0, S: 0 };
    h.maxHp += bonus.H + extra.H; h.hp += bonus.H + extra.H; h.turnStartHp = h.hp;
    h.baseA += bonus.A + extra.A; h.baseD += bonus.B + extra.B; h.baseS += bonus.S + extra.S;
    if (h === ace) h.towerAce = true;
  }
  if (qol) {
    // 補助初期手札保証＋初期手札+1（開始時から有効）。開幕ドロー後・1ターン目ドロー前に適用する。
    const player = game.players[0];
    const assistNames = SUPPORTS.filter(name => name !== EXCEED_CARD);
    if (!player.hand.some(card => assistNames.includes(card))) {
      const deckIndex = player.deck.findIndex(card => assistNames.includes(card));
      if (deckIndex >= 0 && player.hand.length) {
        let handIndex = player.hand.findIndex(card => !SUPPORTS.includes(card));
        if (handIndex < 0) handIndex = player.hand.length - 1;
        [player.hand[handIndex], player.deck[deckIndex]] = [player.deck[deckIndex], player.hand[handIndex]];
        log(`変異塔報酬：初期手札に補助カード「${player.hand[handIndex]}」を確定しました`);
      }
    }
    if (typeof draw === 'function') { draw(0, 1); log('変異塔報酬：初期手札+1枚'); }
  }
  log(`変異塔 ${cycle}周目 ${def.label}：敵は出身編成のLv.2補正×周回係数×ステージ係数${MUTATION_STAGE_COEFFICIENTS[stage]}×周回強度${mutationCyclePower(stage, cycle).toFixed(2)}で強化（キャラごとに異なる）。変異ルール「${rule.label}」：${rule.desc}。味方HABS加算 H+${bonus.H}／A+${bonus.A}／B+${bonus.B}／S+${bonus.S}（編成全員）${ace ? `。エース「${ace.name}」は追加で H+${aceExtra.H}／A+${aceExtra.A}／B+${aceExtra.B}／S+${aceExtra.S}（加算1.5倍・追加分キャップ${mutationAceCapPoints(state)}pt相当）` : ''}`);
}
// ターン開始フック（engine beginRound から呼ばれる）。再生・時間制限のみ。
function mutationOnTurnStart() {
  if (!game || game.challenge?.id !== 'mutation' || game.phase === 'ended') return;
  const rule = mutationRuleForCycle(game.challenge.cycle || 1);
  if (rule.key === 'time' && game.turn > 40) {
    log('変異ルール「時間制限40ターン」：40ターンで決着しなかったため敵の勝利です');
    finish(1);
    return;
  }
  if (rule.key === 'regen' && game.turn > 1) {
    let healed = 0;
    for (const h of game.players[1].team) {
      if (h.hp > 0 && h.hp < h.maxHp) { const before = h.hp; h.hp = Math.min(h.maxHp, h.hp + 5); healed += h.hp - before; }
    }
    if (healed > 0) log(`変異ルール「敵の再生」：敵の生存者全員がHP+5回復（合計${healed}）`);
  }
}
function mutationIsFrontier(state, cycle, stage) { return cycle === state.cycle && stage === state.stage; }
function mutationStageOpen(state, cycle, stage) {
  if (cycle < 1 || stage < 0 || stage > 5) return false;
  if (cycle < state.cycle) return true;
  return cycle === state.cycle && stage <= state.stage;
}
// バトル終了時の進行・報酬処理。engine.js finish() から呼ばれる。
function mutationOnBattleEnd(winner) {
  const state = ensureMutationState();
  const cycle = game.challenge.cycle || 1;
  const stage = game.challenge.stage;
  const frontier = mutationIsFrontier(state, cycle, stage);
  const kills = game.players[1].team.filter(h => h.hp <= 0).length;
  let reward = 0, cycleBonus = 0, unlockedText = '';
  if (winner === 0 && frontier) {
    reward = MUTATION_REWARD_WIN;
    if (stage === 5) {
      cycleBonus = mutationCycleBonus(state);
      const before = state.clearedCycles;
      state.clearedCycles = Math.max(state.clearedCycles, cycle);
      state.cycle = cycle + 1;
      state.stage = 0;
      if (state.clearedCycles > before) unlockedText = mutationMilestone(state.clearedCycles)?.unlocked || '';
    } else {
      state.stage = stage + 1;
    }
    if (state.cycle > state.bestCycle || (state.cycle === state.bestCycle && state.stage > state.bestStage)) {
      state.bestCycle = state.cycle; state.bestStage = state.stage;
    }
  } else if (winner !== 0 && frontier) {
    reward = Math.min(mutationDefeatCap(state), kills);
    if ((game.turn || 0) >= 3) reward = Math.max(reward, 1);
  }
  state.pointsTotal += reward + cycleBonus;
  saveMutationState(state);
  game.challenge.mutationReward = { reward, cycleBonus, kills, frontier, unlockedText, pointsTotal: state.pointsTotal };
  if (reward || cycleBonus) log(`変異塔報酬：強化ポイント +${reward + cycleBonus}pt${cycleBonus ? `（周回クリアボーナス${cycleBonus}pt含む）` : ''}（所持合計 ${state.pointsTotal}pt）`);
  if (unlockedText) log(`変異塔解放：${unlockedText}`);
}
function mutationStartBattle(cycle, stage) {
  if (!mutationUnlocked()) { alert(`変異塔は無限塔を${MUTATION_UNLOCK_TOWER_CYCLES}周クリアすると解放されます。`); return; }
  const state = ensureMutationState();
  if (!mutationStageOpen(state, cycle, stage)) { alert('このステージはまだ解放されていません。'); return; }
  const ids = mutationFormationIds(stage);
  if (!validMutationFormation(ids)) {
    alert('変異塔編成に使用できないキャラクターが含まれています。編成を選び直してください。');
    openMutationBuilder(stage);
    return;
  }
  const previous = { mode: config.mode, aiDifficulty: config.aiDifficulty, enemyPicks: config.picks[1].slice(), playerPicks: config.picks[0].slice() };
  config.mode = 'ai'; config.aiDifficulty = 'hard';
  config.picks[0] = ids; config.picks[1] = MUTATION_STAGES[stage].ids.slice();
  config.challengeLevel = 4;
  challengeRunLevel = 'mutation'; challengeRunStage = stage; mutationRunCycle = cycle;
  plannedChoices = [];
  startMatch();
  challengeRunStage = null; challengeRunLevel = 'challenge1'; mutationRunCycle = null;
  config.mode = previous.mode; config.aiDifficulty = previous.aiDifficulty;
  config.picks[1] = previous.enemyPicks; config.picks[0] = previous.playerPicks;
  saveConfig();
}
// --- クラウド同期（既存 challenge-progress API を challengeId='mutation' で利用） ---
let mutationCloudRevision = null, mutationCloudReady = false, mutationCloudQueue = Promise.resolve();
function mutationProgressScore(s) { return s.clearedCycles * 100000 + s.cycle * 100 + s.stage; }
async function syncMutationFromCloud() {
  if (!accountUser || typeof accountGetChallengeProgress !== 'function') return;
  mutationCloudReady = false;
  try {
    const remote = await accountGetChallengeProgress('mutation');
    mutationCloudRevision = Number.isSafeInteger(remote.revision) ? remote.revision : 0;
    const local = ensureMutationState();
    if (remote.data && typeof remote.data === 'object') {
      const remoteState = cleanMutationState(remote.data);
      if (mutationProgressScore(remoteState) >= mutationProgressScore(local)) {
        writeMutationStateLocal(remoteState);
      } else {
        const saved = await accountSaveChallengeProgress('mutation', local, mutationCloudRevision);
        mutationCloudRevision = saved.revision;
      }
    } else if (local.clearedCycles > 0 || local.cycle > 1 || local.stage > 0 || local.pointsTotal > 0) {
      const saved = await accountSaveChallengeProgress('mutation', local, mutationCloudRevision);
      mutationCloudRevision = saved.revision;
    }
    mutationCloudReady = true;
  } catch (error) {
    mutationCloudReady = false;
    console.warn('変異塔進行状況のクラウド取得に失敗しました。', error);
    if (typeof accountNotice !== 'undefined') accountNotice = '変異塔進行状況をクラウドから取得できませんでした：' + error.message;
  }
}
function queueMutationCloudSave(state) {
  if (!accountUser || !mutationCloudReady || typeof accountSaveChallengeProgress !== 'function') return;
  const snapshot = cleanMutationState(state);
  mutationCloudQueue = mutationCloudQueue.then(async () => {
    try {
      if (mutationCloudRevision === null) {
        const current = await accountGetChallengeProgress('mutation');
        mutationCloudRevision = current.revision || 0;
      }
      try {
        const saved = await accountSaveChallengeProgress('mutation', snapshot, mutationCloudRevision);
        mutationCloudRevision = saved.revision;
      } catch (error) {
        if (error.status !== 409) throw error;
        const latest = await accountGetChallengeProgress('mutation');
        mutationCloudRevision = latest.revision || 0;
        const latestState = cleanMutationState(latest.data);
        const merged = mutationProgressScore(snapshot) >= mutationProgressScore(latestState) ? snapshot : latestState;
        writeMutationStateLocal(merged);
        const saved = await accountSaveChallengeProgress('mutation', merged, mutationCloudRevision);
        mutationCloudRevision = saved.revision;
      }
    } catch (error) {
      console.warn('変異塔進行状況のクラウド保存に失敗しました。', error);
      if (typeof accountNotice !== 'undefined') accountNotice = '変異塔進行状況をクラウドに保存できませんでした：' + error.message;
    }
  });
}
// --- 混成lineup AI ---
// 出場必須寄り（在場で味方全体が強くなる/初出場効果）とベンチ核（温存で働く）の調整値。
const MUTATION_DEPLOY_BONUS = {
  1201: 70, 1209: 55, 1231: 60, 1230: 45, 1233: 40, 1234: 35, 1216: 40, 1218: 35, 1205: 25, 1227: 25, 1235: 20,
  1206: 30, 1224: 30, // 初出場の被ダメージ半減
};
const MUTATION_BENCH_CORE = {
  1213: 70, 1210: 60, 1225: 55, 1219: 50, 1200: 45, 1203: 40, 1204: 40, 1226: 40, 1228: 35, 1212: 35, 1202: 35, 1222: 30, 1208: 30,
};
function mutationDeployScore(h) {
  const hpFrac = h.maxHp > 0 ? h.hp / h.maxHp : 0;
  let v = h.hp * 0.08 + h.baseA * 0.55 + h.baseD * 0.45 + h.baseS * 0.28;
  v += MUTATION_DEPLOY_BONUS[h.id] || 0;
  // ベンチ核は満タン時は温存し、傷んだら回復待ちで下げる（出場は最後の手段に寄せる）
  v -= (MUTATION_BENCH_CORE[h.id] || 0) * (0.45 + 0.55 * (1 - hpFrac));
  v -= (1 - hpFrac) * 55; // 負傷ローテーション
  return v;
}
function mutationLineup(side = 1) {
  const team = game.players[side].team.filter(h => h.hp > 0);
  if (!team.length) return [];
  const chosen = [];
  const origins = new Set();
  const rest = team.slice();
  while (chosen.length < Math.min(3, team.length) && rest.length) {
    let best = null, bestScore = -Infinity;
    for (const h of rest) {
      let score = mutationDeployScore(h);
      // 起源多様性: まだ出ていない編成のキャラを優先し、混成3+3の両方を出場させる
      if (chosen.length && !origins.has(mutationOriginOf(h.id))) score += 42;
      if (score > bestScore) { bestScore = score; best = h; }
    }
    chosen.push(best);
    origins.add(mutationOriginOf(best.id));
    rest.splice(rest.indexOf(best), 1);
  }
  // 配置: 耐久の高いキャラを中央、核は端（隣接拡散・連鎖の受けを分散）
  const centerScore = h => h.hp + h.baseD * 1.4 - (MUTATION_BENCH_CORE[h.id] || 0) * 0.5;
  const center = chosen.slice().sort((a, b) => centerScore(b) - centerScore(a))[0];
  const edges = chosen.filter(h => h !== center);
  return [edges[0], center, edges[1]].filter(Boolean).map(h => h.uid);
}
// --- UI ---
function renderMutationHabsPanel(state) {
  const unspent = mutationUnspent(state);
  const rows = [['H', 'HP'], ['A', 'こうげき'], ['B', 'ぼうぎょ'], ['S', 'すばやさ']].map(([k, label]) => {
    const pts = state.alloc[k], gain = pts * TOWER_HABS_PER_POINT[k];
    return `<div class="tower-habs-row"><b>${k}</b><span>${label}</span><span class="tower-habs-value">${pts}pt（編成全員 ${label}+${gain}）</span><button class="small-outline" data-act="mutationAlloc" data-stat="${k}" ${unspent > 0 ? '' : 'disabled'}>＋1pt</button></div>`;
  }).join('');
  const bonus = { H: state.alloc.H * TOWER_HABS_PER_POINT.H, A: state.alloc.A * TOWER_HABS_PER_POINT.A, B: state.alloc.B * TOWER_HABS_PER_POINT.B, S: state.alloc.S * TOWER_HABS_PER_POINT.S };
  const extra = towerAceBonus(bonus, mutationAceCapPoints(state));
  const aceText = state.aceId !== null
    ? `<p class="muted">エース: <b>★${escapeHTML(HERO_MAP[state.aceId]?.name || `No.${state.aceId}`)}</b>（HABS加算1.5倍、追加分は${mutationAceCapPoints(state)}pt相当まで。現在の追加分 H+${extra.H}／A+${extra.A}／B+${extra.B}／S+${extra.S}。エースが編成に含まれないステージでは適用されません）</p>`
    : `<p class="muted">エース未指定です。編成パネルから1体指定すると、そのキャラクターだけHABS加算が1.5倍になります（追加分は${mutationAceCapPoints(state)}pt相当まで）。</p>`;
  return `<section class="panel"><div class="section-top"><div><p class="eyebrow">GROWTH</p><h2>HABS強化ポイント（変異塔専用）</h2></div><div class="challenge-formation-actions"><button class="small-outline" data-act="mutationRespec" ${mutationAllocated(state) > 0 ? '' : 'disabled'}>振り直し（全リセット・無料）</button></div></div><p class="muted">所持ポイント <b>${state.pointsTotal}pt</b>／未振り分け <b>${unspent}pt</b>。1ptで H:HP+${TOWER_HABS_PER_POINT.H}／A:こうげき+${TOWER_HABS_PER_POINT.A}／B:ぼうぎょ+${TOWER_HABS_PER_POINT.B}／S:すばやさ+${TOWER_HABS_PER_POINT.S} を編成全員に加算します（上限なし、変異塔内のみ。無限塔の育成とは独立で、振り直しは無料です）。</p>${aceText}<div class="tower-habs-list">${rows}</div></section>`;
}
function mutationSelectedStage(state) {
  return Number.isInteger(mutationFormationStage) && mutationFormationStage >= 0 && mutationFormationStage <= 5 ? mutationFormationStage : state.stage;
}
function renderMutationFormationPanel(state) {
  const stage = mutationSelectedStage(state);
  const ids = mutationFormationIds(stage);
  const stageTabs = `<div class="tower-stage-tabs" role="tablist" aria-label="ステージ切替">${MUTATION_STAGE_LABELS.map((name, i) => `<button type="button" data-act="mutationFormationStage" data-stage="${i}" class="${stage === i ? 'active' : ''}">${name}${i === state.stage ? '（挑戦中）' : ''}<small>${state.formationsByStage[i] ? '専用編成' : '共通編成'}／${state.decksByStage[i] ? '専用デッキ' : '共通デッキ'}</small></button>`).join('')}</div>`;
  const aceControls = `<div class="tower-ace-controls"><span>エース指定（全体で1体）:</span>${ids.map(id => `<button type="button" class="small-outline ${state.aceId === id ? 'active' : ''}" data-act="mutationAce" data-id="${id}">${state.aceId === id ? '★' : ''}${escapeHTML(HERO_MAP[id]?.name || `No.${id}`)}</button>`).join('')}<button type="button" class="small-outline" data-act="mutationAceClear" ${state.aceId === null ? 'disabled' : ''}>未指定にする</button>${state.aceId !== null && !ids.includes(state.aceId) ? `<span class="muted">現在のエース「${escapeHTML(HERO_MAP[state.aceId]?.name || `No.${state.aceId}`)}」はこのステージ編成に含まれていないため、このステージでは適用されません。</span>` : ''}</div>`;
  const deck = mutationDeckForStage(state, stage);
  const customDeck = typeof validateDeckArray === 'function' && validateDeckArray(deck, mutationDeckOptions());
  const deckLabel = `変異塔デッキ（${MUTATION_STAGE_LABELS[stage]}ステージ）: ${state.decksByStage[stage] ? 'ステージ専用60枚デッキ' : customDeck ? '共通60枚デッキ' : '編成からの自動作成'}`;
  return `<section class="panel"><div class="section-top"><div><p class="eyebrow">YOUR FORMATION</p><h2>挑戦する自分の編成（変異塔専用・${MUTATION_STAGE_LABELS[stage]}ステージ）</h2></div><div class="challenge-formation-actions"><button class="small-outline" data-act="mutationBuilderOpen" data-stage="${stage}">編成を変更</button><button class="small-outline" data-act="mutationFormationCopyAll" data-stage="${stage}">この編成を全ステージへコピー</button><button class="small-outline" data-act="mutationDeckOpen" data-stage="${stage}">デッキを編成</button></div></div>${stageTabs}<div class="roster-preview">${ids.map(id => `<span class="roster-mini" data-act="detail" data-id="${id}">${state.aceId === id ? '★' : ''}${escapeHTML(HERO_MAP[id]?.name || `No.${id}`)}</span>`).join('')}</div>${aceControls}${typeof momoBuildButton === 'function' ? momoBuildButton(0, ids) : ''}<p class="muted">変異塔専用の編成です（通常対戦・Lv.1・Lv.2・無限塔とは独立）。編成制限はありません（同名可、1100/1200番台無制限）。ステージ別編成・デッキ、補助初期手札保証、初期手札+1、デッキ緩和（MP単調制約なし・まほうの甲冑2枚）は最初から有効です。</p><p class="muted">${deckLabel}（敵側は自動作成です）。</p></section>`;
}
function renderMutationChoicePanel(state) {
  const pending = mutationPendingChoices(state);
  const chosen = state.choiceRewards || [];
  if (!pending.length && !chosen.length) return '';
  const summary = chosen.length
    ? `<p class="muted">選択済みの恒常効果: 周回ボーナス+${mutationChoiceCount(state, 'bonus') * 10}pt（現在${mutationCycleBonus(state)}pt）／敗北報酬上限+${mutationChoiceCount(state, 'defeatCap')}pt（現在${mutationDefeatCap(state)}pt）／エースキャップ+${mutationChoiceCount(state, 'aceCap') * 20}pt相当（現在${mutationAceCapPoints(state)}pt相当）</p>`
    : '';
  const blocks = pending.map(cycle => `<div class="tower-choice-block"><p><b>${cycle}周クリア選択報酬</b>：次のうち1つを選んでください（恒常効果、変更不可）。</p><div class="tower-choice-options"><button type="button" class="line-btn" data-act="mutationChoice" data-cycle="${cycle}" data-choice="bonus">周回ボーナス+10pt（現在${mutationCycleBonus(state)}pt→${mutationCycleBonus(state) + 10}pt）</button><button type="button" class="line-btn" data-act="mutationChoice" data-cycle="${cycle}" data-choice="defeatCap">敗北報酬上限+1pt（現在${mutationDefeatCap(state)}pt→${mutationDefeatCap(state) + 1}pt）</button><button type="button" class="line-btn" data-act="mutationChoice" data-cycle="${cycle}" data-choice="aceCap">エースキャップ+20pt相当（現在${mutationAceCapPoints(state)}pt相当→${mutationAceCapPoints(state) + 20}pt相当）</button></div></div>`).join('');
  return `<section class="panel tower-choice-panel"><div class="section-top"><div><p class="eyebrow">CHOICE REWARD</p><h2>選択報酬</h2></div></div>${blocks}${summary}</section>`;
}
function renderMutation() {
  const state = ensureMutationState();
  const unlocked = mutationUnlocked();
  const towerCleared = typeof ensureTowerState === 'function' ? ensureTowerState().clearedCycles : 0;
  const rule = mutationRuleForCycle(state.cycle);
  const nextRule = mutationRuleForCycle(state.cycle + 1);
  const stages = MUTATION_STAGES.map((def, i) => {
    const isFrontier = i === state.stage;
    const done = i < state.stage;
    const enemyNames = def.ids.map(id => escapeHTML(HERO_MAP[id]?.name || `No.${id}`)).join('／');
    return `<article class="panel challenge-stage ${done ? 'is-cleared' : ''} ${!unlocked || i > state.stage ? 'is-locked' : ''}"><div class="challenge-stage-number">${done ? '✓' : String(i + 1).padStart(2, '0')}</div><div class="challenge-stage-info"><p class="eyebrow">${state.cycle}周目 STAGE ${i + 1} · 混成編成</p><h2>${def.label}編成</h2><p class="formation-catchphrase">${MUTATION_CATCHPHRASES[def.key]}</p><p>敵: ${enemyNames}（エース: ${escapeHTML(HERO_MAP[def.aceId]?.name || '')}）。敵は出身編成の補正×周回係数×ステージ係数${MUTATION_STAGE_COEFFICIENTS[i]}×周回強度${mutationCyclePower(i, state.cycle).toFixed(2)}で強化されます。</p><p class="mutation-rule">変異ルール（${state.cycle}周目）: <b>${rule.label}</b> — ${rule.desc}${isFrontier ? `。初回勝利で${MUTATION_REWARD_WIN}pt${i === 5 ? `＋周回ボーナス${mutationCycleBonus(state)}pt` : ''}` : done ? '（突破済み・再挑戦可、報酬なし）' : ''}</p></div><div class="challenge-stage-action">${!unlocked ? '<span class="locked-label">未解放</span>' : done ? `<span class="clear-label">突破済み</span><button class="line-btn" data-act="mutationStart" data-cycle="${state.cycle}" data-stage="${i}">再挑戦</button>` : isFrontier ? `<button class="primary-btn" data-act="mutationStart" data-cycle="${state.cycle}" data-stage="${i}">挑戦する</button>` : '<span class="locked-label">未解放</span>'}</div></article>`;
  }).join('');
  const prevCycle = state.cycle > 1 ? `<div class="challenge-footer"><span>前周回への再挑戦（報酬なし、変異ルールは${mutationRuleForCycle(state.cycle - 1).label}）:</span>${MUTATION_STAGE_LABELS.map((name, i) => `<button class="line-btn" data-act="mutationStart" data-cycle="${state.cycle - 1}" data-stage="${i}" ${unlocked ? '' : 'disabled'}>${state.cycle - 1}周目 ${name}</button>`).join('')}</div>` : '';
  const title = mutationTitle(state);
  const next = mutationNextMilestone(state.clearedCycles);
  return `${towerTabs(4)}<section class="pagehead"><p class="eyebrow">MUTATION TOWER</p><h1>変異塔 <span>${state.cycle}周目</span>${title ? ` <span class="tower-title${state.clearedCycles >= 15 ? ' tower-title-large' : ''}">称号「${title}」</span>` : ''}</h1><p>2編成を3+3で混成した6ステージを1周とし、周回ごとに敵が強化され、変異ルールが1つ付きます（${state.cycle}周目は「${rule.label}」、次周は「${nextRule.label}」）。勝利報酬のポイントをHABSに振り分けて追いつきましょう。編成制限はなく、節目QoLは最初から全部入りです。負けても進行・育成は保持され、倒した敵1体につき1pt（上限${mutationDefeatCap(state)}pt、3ターン以上戦って敗北した場合は最低1pt）もらえます。次回解放: ${next.cycle}周クリアで${next.label}。</p><p>${unlocked ? `到達記録: ${state.bestCycle}周目 ステージ${state.bestStage + 1}／クリア済み周回: ${state.clearedCycles}周` : `解放条件: 無限塔${MUTATION_UNLOCK_TOWER_CYCLES}周クリア（現在 ${towerCleared}/${MUTATION_UNLOCK_TOWER_CYCLES}周）`}</p></section>
  ${renderMutationChoicePanel(state)}${renderMutationFormationPanel(state)}${renderMutationHabsPanel(state)}
  <div class="challenge-stage-list">${stages}</div>${prevCycle}
  <div class="challenge-footer"><span>現在 <b>${state.cycle}周目 ステージ${state.stage + 1}</b></span><button class="line-btn" data-act="mutationReset">変異塔の進行・育成をリセット</button></div>`;
}
function mutationSelectedChips() {
  const chips = mutationDraft.map(id => `<button type="button" class="roster-mini challenge-chip" data-act="mutationToggle" data-id="${id}" title="外す">${escapeHTML(HERO_MAP[id]?.name || `No.${id}`)} <span aria-hidden="true">×</span></button>`);
  for (let i = mutationDraft.length; i < 6; i++) chips.push('<span class="roster-mini challenge-chip-empty">空き</span>');
  return chips.join('');
}
function openMutationBuilder(stage) {
  const state = ensureMutationState();
  mutationDraftStage = Number.isInteger(stage) && stage >= 0 && stage <= 5 ? stage : mutationSelectedStage(state);
  const pool = new Set(mutationPool().map(c => c.id));
  mutationDraft = mutationFormationIds(mutationDraftStage).filter(id => pool.has(id));
  mutationQuery = ''; mutationPoolFilter = 'all';
  render();
}
function renderMutationBuilder() {
  if (!mutationDraft) return '';
  const inPool = c => mutationPoolFilter === 'official' ? (!c.userAdded && c.id >= 1 && c.id <= 101) : mutationPoolFilter === 'extra' ? (!c.userAdded && c.id >= 1000 && c.id <= 1035) : mutationPoolFilter === 'initial' ? (!c.userAdded && isInitialTierId(c.id)) : mutationPoolFilter === 'enhanced' ? (!c.userAdded && isEnhancedTierId(c.id)) : mutationPoolFilter === 'added' ? !!c.userAdded : true;
  const cards = mutationPool().filter(c => inPool(c) && (!mutationQuery || c.name.includes(mutationQuery) || (c.role || '').includes(mutationQuery) || (c.archetype || '').includes(mutationQuery)));
  const hasAdded = CARD_DATA.some(c => c.userAdded);
  return `<div class="veil"><section class="modal roster-editor challenge-builder"><div class="modal-title"><div><p class="eyebrow">MUTATION TOWER FORMATION</p><h2>変異塔編成${Number.isInteger(mutationDraftStage) ? `（${MUTATION_STAGE_LABELS[mutationDraftStage]}ステージ用）` : ''}</h2></div><button class="close-btn" data-act="mutationBuilderCancel" aria-label="キャンセル">×</button></div><p class="muted">公式ロスター（No.1〜101）、1000番台（調整版）、1100番台（初期版）、1200番台（強化版）${hasAdded ? '、追加登録カード' : ''}から6人選択します。残り <b>${6 - mutationDraft.length}</b> 人。編成制限はありません（同名可）。</p><div class="challenge-selected">${mutationSelectedChips()}</div>${typeof momoBuildButton === 'function' ? momoBuildButton(0, mutationDraft) : ''}<div class="roster-filters"><input id="mutationSearch" data-act="mutationSearch" placeholder="キャラクターを検索" value="${escapeHTML(mutationQuery)}"><select id="mutationFilter" data-act="mutationFilter"><option value="all" ${mutationPoolFilter === 'all' ? 'selected' : ''}>すべて</option><option value="official" ${mutationPoolFilter === 'official' ? 'selected' : ''}>公式ロスター</option><option value="extra" ${mutationPoolFilter === 'extra' ? 'selected' : ''}>1000番台（調整版）</option><option value="initial" ${mutationPoolFilter === 'initial' ? 'selected' : ''}>1100番台（初期版）</option><option value="enhanced" ${mutationPoolFilter === 'enhanced' ? 'selected' : ''}>1200番台（強化版）</option>${hasAdded ? `<option value="added" ${mutationPoolFilter === 'added' ? 'selected' : ''}>追加登録カード</option>` : ''}</select></div><div class="roster-grid">${cards.map(c => { const checked = mutationDraft.includes(c.id); return `<button class="roster-card ${checked ? 'checked' : ''}" data-act="mutationToggle" data-id="${c.id}" type="button"><span class="roster-id">No.${c.id}</span><b>${escapeHTML(c.name)}</b><small>${escapeHTML(c.archetype)}</small><span class="roster-check">${checked ? '✓' : '＋'}</span></button>` }).join('') || '<p class="muted">該当するキャラクターがいません。</p>'}</div><div class="challenge-builder-actions"><button class="line-btn" data-act="mutationBuilderCancel">キャンセル</button><button class="line-btn" data-act="mutationDraftClear">全て外す</button><button class="primary-btn" data-act="mutationBuilderConfirm" ${mutationDraft.length !== 6 ? 'disabled' : ''}>この編成を決定 (${mutationDraft.length}/6)</button></div></section></div>`;
}
function refreshMutationBuilderDom() {
  const modal = document.querySelector('.challenge-builder'); if (!modal || !mutationDraft) return;
  modal.querySelectorAll('.roster-card[data-id]').forEach(card => { const checked = mutationDraft.includes(Number(card.dataset.id)); card.classList.toggle('checked', checked); const mark = card.querySelector('.roster-check'); if (mark) mark.textContent = checked ? '✓' : '＋'; });
  const selected = modal.querySelector('.challenge-selected'); if (selected) selected.innerHTML = mutationSelectedChips();
  const remaining = modal.querySelector('.muted b'); if (remaining) remaining.textContent = String(6 - mutationDraft.length);
  const confirmButton = modal.querySelector('button.primary-btn[data-act="mutationBuilderConfirm"]');
  if (confirmButton) { confirmButton.disabled = mutationDraft.length !== 6; confirmButton.textContent = `この編成を決定 (${mutationDraft.length}/6)`; }
}
function renderMutationVictory() {
  const win = game.winner;
  const cleared = win === 0;
  const cycle = game.challenge.cycle || 1;
  const stage = game.challenge.stage;
  const reward = game.challenge.mutationReward || { reward: 0, cycleBonus: 0, kills: 0, frontier: false, unlockedText: '' };
  const state = ensureMutationState();
  const rule = mutationRuleForCycle(cycle);
  const nextButton = cleared && reward.frontier
    ? `<button class="line-btn" data-act="mutationStart" data-cycle="${state.cycle}" data-stage="${state.stage}">次のステージへ →（${state.cycle}周目 ${MUTATION_STAGE_LABELS[state.stage]}）</button>`
    : !cleared && reward.frontier
      ? `<button class="line-btn" data-act="mutationStart" data-cycle="${cycle}" data-stage="${stage}">再挑戦する</button>`
      : '';
  const title = mutationTitle(state);
  const pendingChoices = mutationPendingChoices(state);
  return `<section class="victory"><p class="eyebrow">MUTATION TOWER ${cycle}周目 ${cleared ? 'CLEARED' : 'FAILED'}</p><div class="victory-icon">${cleared ? '◇' : '◆'}</div><h1>${cleared ? 'ステージ突破' : 'ステージ失敗'}</h1>${title ? `<p><span class="tower-title${state.clearedCycles >= 15 ? ' tower-title-large' : ''}">称号「${title}」</span></p>` : ''}<p>${escapeHTML(MUTATION_STAGE_LABELS[stage])}編成（変異ルール「${rule.label}」）との対戦結果：${cleared ? '勝利' : win < 0 ? '引き分け' : '敗北'}${reward.reward || reward.cycleBonus ? `。強化ポイント +${reward.reward + reward.cycleBonus}pt（所持合計 ${state.pointsTotal}pt）` : reward.frontier && !cleared ? `。倒した敵${reward.kills}体、報酬なし` : ''}${reward.unlockedText ? `。${escapeHTML(reward.unlockedText)}` : ''}${pendingChoices.length ? `。未選択の選択報酬（${pendingChoices.join('・')}周分）があります。変異塔画面で選んでください` : ''}</p><div class="victory-actions"><button class="primary-btn" data-act="challengeHome">変異塔画面へ戻る</button>${nextButton}</div></section>${typeof dailyResultHtml === 'function' ? dailyResultHtml() : ''}<div class="log-panel"><div class="boxheading"><h3>対戦ログ</h3></div><div class="log-list">${game.log.slice(0, 65).map(v => `<p>${escapeHTML(v)}</p>`).join('')}</div></div>`;
}
// ui.js handleAction から呼ばれる。処理したら true。
function mutationHandleAction(el) {
  const a = el.dataset.act;
  switch (a) {
    case 'mutationStart': mutationStartBattle(Number(el.dataset.cycle), Number(el.dataset.stage)); return true;
    case 'mutationBuilderOpen': openMutationBuilder(Number(el.dataset.stage)); return true;
    case 'mutationFormationStage': { const stage = Number(el.dataset.stage); if (Number.isInteger(stage) && stage >= 0 && stage <= 5) mutationFormationStage = stage; render(); return true; }
    case 'mutationFormationCopyAll': {
      const state = ensureMutationState();
      const stage = Number(el.dataset.stage);
      const ids = mutationFormationIds(Number.isInteger(stage) ? stage : state.stage);
      if (!confirm('現在の編成を全ステージの編成としてコピーしますか？（各ステージの専用編成は上書きされます）')) return true;
      state.formationsByStage = state.formationsByStage.map(() => ids.slice());
      saveMutationState(state); render(); return true;
    }
    case 'mutationAce': {
      const state = ensureMutationState();
      const id = Number(el.dataset.id);
      if (!HERO_MAP[id]) return true;
      state.aceId = id;
      saveMutationState(state); render(); return true;
    }
    case 'mutationAceClear': {
      const state = ensureMutationState();
      state.aceId = null;
      saveMutationState(state); render(); return true;
    }
    case 'mutationChoice': {
      const state = ensureMutationState();
      const cycle = Number(el.dataset.cycle), choice = el.dataset.choice;
      if (!TOWER_CHOICE_KINDS.includes(choice) || !mutationPendingChoices(state).includes(cycle)) return true;
      const label = choice === 'bonus' ? '周回ボーナス+10pt' : choice === 'defeatCap' ? '敗北報酬上限+1pt' : 'エースキャップ+20pt相当';
      if (!confirm(`${cycle}周クリア選択報酬として「${label}」を選びますか？（恒常効果、変更できません）`)) return true;
      state.choiceRewards = [...state.choiceRewards, { cycle, choice }];
      saveMutationState(state); render(); return true;
    }
    case 'mutationBuilderCancel': mutationDraft = null; mutationDraftStage = null; render(); return true;
    case 'mutationDraftClear': if (mutationDraft) { mutationDraft = []; refreshMutationBuilderDom(); } return true;
    case 'mutationToggle': {
      if (!mutationDraft) return true;
      const id = Number(el.dataset.id);
      if (mutationDraft.includes(id)) mutationDraft = mutationDraft.filter(x => x !== id);
      else if (!mutationPool().some(c => c.id === id)) return true;
      else if (mutationDraft.length >= 6) { alert('変異塔編成は6人までです。外してから選んでください'); return true; }
      else mutationDraft.push(id);
      refreshMutationBuilderDom(); return true;
    }
    case 'mutationBuilderConfirm': {
      const state = ensureMutationState();
      if (!validMutationFormation(mutationDraft)) return true;
      if (Number.isInteger(mutationDraftStage)) {
        state.formationsByStage[mutationDraftStage] = mutationDraft.slice();
        mutationFormationStage = mutationDraftStage;
      } else {
        state.formation = mutationDraft.slice();
      }
      mutationDraft = null; mutationDraftStage = null;
      saveMutationState(state); render(); return true;
    }
    case 'mutationDeckOpen': openMutationDeckEditor(Number(el.dataset.stage)); render(); return true;
    case 'mutationAlloc': {
      const state = ensureMutationState();
      const stat = el.dataset.stat;
      if (!['H', 'A', 'B', 'S'].includes(stat) || mutationUnspent(state) <= 0) return true;
      state.alloc[stat]++;
      saveMutationState(state); render(); return true;
    }
    case 'mutationRespec': {
      const state = ensureMutationState();
      if (mutationAllocated(state) <= 0) return true;
      if (!confirm(`HABSの振り分けをすべてリセットしますか？変異塔では無料です（総ポイント ${state.pointsTotal}pt のまま）。`)) return true;
      state.alloc = { H: 0, A: 0, B: 0, S: 0 };
      saveMutationState(state); render(); return true;
    }
    case 'mutationReset': {
      if (!confirm('変異塔の進行・育成・称号・専用編成/デッキをすべてリセットしますか？（無限塔には影響しません）')) return true;
      const fresh = mutationDefaultState();
      fresh.initialized = true;
      if (typeof ensureTowerState === 'function') {
        const tower = ensureTowerState();
        fresh.formation = tower.formation ? tower.formation.slice() : null;
        fresh.formationsByStage = tower.formationsByStage.map(x => x ? x.slice() : null);
        fresh.deck = tower.deck ? tower.deck.slice() : null;
        fresh.decksByStage = tower.decksByStage.map(x => x ? x.slice() : null);
        fresh.aceId = tower.aceId;
      }
      if (!fresh.formation && typeof challengeFormationIds === 'function') fresh.formation = challengeFormationIds(2);
      mutationFormationStage = null; mutationDraft = null; mutationDraftStage = null;
      saveMutationState(fresh); render(); return true;
    }
    default: return false;
  }
}
function mutationHandleForm(el) {
  const a = el.dataset.act;
  if (a === 'mutationSearch') {
    const pos = el.selectionStart;
    mutationQuery = el.value;
    render();
    const input = $('#mutationSearch');
    if (input) { input.focus(); input.setSelectionRange(pos, pos); }
    return true;
  }
  if (a === 'mutationFilter') { mutationPoolFilter = el.value; render(); return true; }
  return false;
}
