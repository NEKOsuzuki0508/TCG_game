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
// 敵強化は編成別（勝率帯の繰り返しをシミュレーション較正。HP係数は指数 hpRate^(周-1)、
// こうげき加算は attack×s + attackAccel×s(s-1)/2（s=周-1。味方ぼうぎょ成長への対抗で逓増））
const TOWER_ENEMY_SCALING = {
  counter: { hpRate: 1.35, attack: 8, attackAccel: 0, defense: 6, speed: 4 },
  burn:    { hpRate: 1.30, attack: 8, attackAccel: 0, defense: 6, speed: 4 },
  status:  { hpRate: 1.28, attack: 7, attackAccel: 0, defense: 6, speed: 3 },
  combo:   { hpRate: 1.22, attack: 4, attackAccel: 10, defense: 3, defenseAccel: 5, speed: 2 },
  spread:  { hpRate: 1.15, attack: 3, attackAccel: 4, defense: 2, speed: 1 },
  mag:     { hpRate: 1.02, attack: 2, attackAccel: 0, defense: 2, speed: 1 },
};
const TOWER_STAGE_LABELS = ['反撃', '燃焼', '状態異常', '連撃', '拡散', '磁気'];
let towerRunCycle = null;
let towerDraft = null, towerQuery = '', towerPoolFilter = 'all';

function towerDefaultState() {
  return { cycle: 1, stage: 0, clearedCycles: 0, bestCycle: 1, bestStage: 0, pointsTotal: 0, alloc: { H: 0, A: 0, B: 0, S: 0 }, formation: null, deck: null, initialized: false };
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
  if (Array.isArray(raw.formation) && raw.formation.length === 6 && new Set(raw.formation).size === 6 && raw.formation.every(id => Number.isSafeInteger(id) && HERO_MAP[id])) d.formation = raw.formation.slice();
  if (typeof validateDeckArray === 'function' && validateDeckArray(raw.deck)) d.deck = raw.deck.slice();
  d.initialized = raw.initialized === true;
  return d;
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
  const next = ['1周クリアで1100番台2体まで解放', '2周クリアで1200番台1体まで解放', '3周クリアで同名禁止を解除', '4周クリアで1100/1200番台合計4体まで解放', '5周クリアで番台・同名の制限をすべて解除'];
  return clearedCycles < next.length ? `次回解放: ${next[clearedCycles]}` : '制限はすべて解除済みです';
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
  return CARD_DATA.filter(c => c.userAdded || (c.id >= 1 && c.id <= 99) || (c.id >= 1000 && c.id <= 1035) || isInitialTierId(c.id) || (clearedCycles >= 2 && isEnhancedTierId(c.id)));
}
function towerFormationIds() {
  const state = ensureTowerState();
  return (state.formation || challengeDefaultFormation()).slice();
}
function validTowerFormation(ids, clearedCycles = ensureTowerState().clearedCycles) {
  if (!Array.isArray(ids) || ids.length !== 6 || new Set(ids).size !== 6) return false;
  const pool = new Set(towerPool(clearedCycles).map(c => c.id));
  // 保存済み編成が未解放の1200番台を含む場合は違反理由で弾く（保持はする）。
  const storable = ids.every(id => pool.has(id) || isEnhancedTierId(id));
  return storable && ids.every(id => pool.has(id)) && !towerRestrictionViolation(ids, clearedCycles);
}
function towerFormationUsable() { return validTowerFormation(towerFormationIds()); }
function towerEnemyScaling(cycle, formation) {
  const steps = Math.max(0, cycle - 1);
  const s = TOWER_ENEMY_SCALING[formation] || TOWER_ENEMY_SCALING.counter;
  return {
    hpFactor: Math.pow(s.hpRate, steps),
    attack: s.attack * steps + (s.attackAccel || 0) * steps * (steps - 1) / 2,
    defense: s.defense * steps + (s.defenseAccel || 0) * steps * (steps - 1) / 2,
    speed: s.speed * steps,
  };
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
  for (const h of game.players[0].team) {
    h.maxHp += bonus.H; h.hp += bonus.H; h.turnStartHp = h.hp;
    h.baseA += bonus.A; h.baseD += bonus.B; h.baseS += bonus.S;
  }
  log(`無限塔 ${cycle}周目：敵HP×${mult.toFixed(3)}（Lv.2補正×${baseMult}×周回係数×${scaling.hpFactor.toFixed(3)}）、敵こうげき+${scaling.attack}／ぼうぎょ+${scaling.defense}／すばやさ+${scaling.speed}。味方HABS加算 H+${bonus.H}／A+${bonus.A}／B+${bonus.B}／S+${bonus.S}（編成全員）`);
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
      cycleBonus = TOWER_REWARD_CYCLE_BONUS;
      const before = state.clearedCycles;
      state.clearedCycles = Math.max(state.clearedCycles, cycle);
      state.cycle = cycle + 1;
      state.stage = 0;
      if (state.clearedCycles > before && state.clearedCycles <= 5) {
        unlockedText = ['1100番台が2体まで使用可能になりました', '1200番台が1体まで使用可能になりました', '同名キャラクターの重複編成が可能になりました', '1100/1200番台が合計4体まで使用可能になりました', '番台・同名の制限がすべて解除されました'][state.clearedCycles - 1] || '';
      }
    } else {
      state.stage = stage + 1;
    }
    if (state.cycle > state.bestCycle || (state.cycle === state.bestCycle && state.stage > state.bestStage)) {
      state.bestCycle = state.cycle; state.bestStage = state.stage;
    }
  } else if (winner !== 0 && frontier) {
    reward = Math.min(TOWER_REWARD_DEFEAT_CAP, kills);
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
  const ids = towerFormationIds();
  if (!validTowerFormation(ids, state.clearedCycles)) {
    const violation = towerRestrictionViolation(ids, state.clearedCycles);
    alert(violation ? `無限塔編成が制限に違反しています。${violation}編成を選び直してください（保存済み編成は保持されます）。` : '無限塔編成に使用できないキャラクターが含まれています。編成を選び直してください。');
    openTowerBuilder();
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
  return `<div class="mode-tabs"><button data-act="challengeLevel" data-level="1" class="${active === 1 ? 'on' : ''}"><b>Lv.1</b><small>通常編成</small></button><button data-act="challengeLevel" data-level="2" class="${active === 2 ? 'on' : ''}"><b>Lv.2</b><small>強化編成</small></button><button data-act="challengeLevel" data-level="3" class="${active === 3 ? 'on' : ''}"><b>無限塔</b><small>エンドコンテンツ</small></button></div>`;
}
function renderTowerHabsPanel(state) {
  const unspent = towerUnspent(state);
  const rows = [['H', 'HP'], ['A', 'こうげき'], ['B', 'ぼうぎょ'], ['S', 'すばやさ']].map(([k, label]) => {
    const pts = state.alloc[k], gain = pts * TOWER_HABS_PER_POINT[k];
    return `<div class="tower-habs-row"><b>${k}</b><span>${label}</span><span class="tower-habs-value">${pts}pt（編成全員 ${label}+${gain}）</span><button class="small-outline" data-act="towerAlloc" data-stat="${k}" ${unspent > 0 ? '' : 'disabled'}>＋1pt</button></div>`;
  }).join('');
  return `<section class="panel"><div class="section-top"><div><p class="eyebrow">GROWTH</p><h2>HABS強化ポイント</h2></div><div class="challenge-formation-actions"><button class="small-outline" data-act="towerRespec" ${towerAllocated(state) > 0 ? '' : 'disabled'}>振り直し（全リセット・1ptロス）</button></div></div><p class="muted">所持ポイント <b>${state.pointsTotal}pt</b>／未振り分け <b>${unspent}pt</b>。1ptで H:HP+${TOWER_HABS_PER_POINT.H}／A:こうげき+${TOWER_HABS_PER_POINT.A}／B:ぼうぎょ+${TOWER_HABS_PER_POINT.B}／S:すばやさ+${TOWER_HABS_PER_POINT.S} を編成全員に加算します（上限なし、無限塔内のみ）。振り直しは全リセットで、ペナルティとして総ポイントが1pt減ります。</p><div class="tower-habs-list">${rows}</div></section>`;
}
function renderTowerFormationPanel(state) {
  const ids = towerFormationIds();
  const usable = validTowerFormation(ids, state.clearedCycles);
  const violation = towerRestrictionViolation(ids, state.clearedCycles);
  const message = usable
    ? `無限塔専用の編成です（通常対戦・Lv.1・Lv.2とは独立）。現在の制限: ${towerRestrictionSummary(state.clearedCycles)}。${towerNextUnlockText(state.clearedCycles)}。`
    : `保存済みの無限塔編成は現在の制限に違反しています。${violation || ''}「編成を変更」で選び直してください（編成は保持されます）。`;
  const customDeck = validateDeckArray(state.deck);
  return `<section class="panel"><div class="section-top"><div><p class="eyebrow">YOUR FORMATION</p><h2>挑戦する自分の編成（無限塔専用）</h2></div><div class="challenge-formation-actions"><button class="small-outline" data-act="towerBuilderOpen">編成を変更</button><button class="small-outline" data-act="towerDeckOpen">デッキを編成</button></div></div><div class="roster-preview">${ids.map(id => `<span class="roster-mini" data-act="detail" data-id="${id}">${escapeHTML(HERO_MAP[id]?.name || `No.${id}`)}</span>`).join('')}</div><p class="muted">${message}</p><p class="muted">無限塔専用デッキ: ${customDeck ? 'カスタム60枚デッキ' : '編成からの自動作成'}（敵側は自動作成です）。</p></section>`;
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
    return `<article class="panel challenge-stage ${done ? 'is-cleared' : ''} ${!unlocked || i > state.stage ? 'is-locked' : ''}"><div class="challenge-stage-number">${done ? '✓' : String(i + 1).padStart(2, '0')}</div><div class="challenge-stage-info"><p class="eyebrow">${state.cycle}周目 STAGE ${i + 1} · ${f?.name || ''}</p><h2>${name}編成</h2><p>敵HP×${(baseMult * scaling.hpFactor).toFixed(3)}／こうげき+${scaling.attack}／ぼうぎょ+${scaling.defense}／すばやさ+${scaling.speed}${isFrontier ? `。初回勝利で${TOWER_REWARD_WIN}pt${i === 5 ? `＋周回ボーナス${TOWER_REWARD_CYCLE_BONUS}pt` : ''}` : done ? '（突破済み・再挑戦可、報酬なし）' : ''}</p></div><div class="challenge-stage-action">${!unlocked ? '<span class="locked-label">未解放</span>' : done ? `<span class="clear-label">突破済み</span><button class="line-btn" data-act="towerStart" data-cycle="${state.cycle}" data-stage="${i}">再挑戦</button>` : isFrontier ? `<button class="primary-btn" data-act="towerStart" data-cycle="${state.cycle}" data-stage="${i}">挑戦する</button>` : '<span class="locked-label">未解放</span>'}</div></article>`;
  }).join('');
  const prevCycle = state.cycle > 1 ? `<div class="challenge-footer"><span>前周回への再挑戦（報酬なし）:</span>${TOWER_STAGE_LABELS.map((name, i) => `<button class="line-btn" data-act="towerStart" data-cycle="${state.cycle - 1}" data-stage="${i}" ${unlocked ? '' : 'disabled'}>${state.cycle - 1}周目 ${name}</button>`).join('')}</div>` : '';
  return `${towerTabs(3)}<section class="pagehead"><p class="eyebrow">ENDLESS TOWER</p><h1>無限塔 <span>${state.cycle}周目</span></h1><p>6編成を1周とし、周回ごとに敵が強化されます（強化量は編成ごとに異なります。各ステージに表示）。勝利報酬のポイントをHABSに振り分け、節目で編成制限も解除して追いつきましょう。負けても進行・育成・解放は保持され、倒した敵1体につき1pt（上限${TOWER_REWARD_DEFEAT_CAP}pt）もらえます。</p><p>${unlocked ? `到達記録: ${state.bestCycle}周目 ステージ${state.bestStage + 1}／クリア済み周回: ${state.clearedCycles}周` : `解放条件: チャレンジLv.2全ステージ突破（現在 ${lv2Done}/6）`}</p></section>
  ${renderTowerFormationPanel(state)}${renderTowerHabsPanel(state)}
  <div class="challenge-stage-list">${stages}</div>${prevCycle}
  <div class="challenge-footer"><span>現在 <b>${state.cycle}周目 ステージ${state.stage + 1}</b></span><button class="line-btn" data-act="towerReset">無限塔の進行・育成をリセット</button></div>`;
}
function towerSelectedChips() {
  const chips = towerDraft.map(id => `<button type="button" class="roster-mini challenge-chip" data-act="towerToggle" data-id="${id}" title="外す">${escapeHTML(HERO_MAP[id]?.name || `No.${id}`)} <span aria-hidden="true">×</span></button>`);
  for (let i = towerDraft.length; i < 6; i++) chips.push('<span class="roster-mini challenge-chip-empty">空き</span>');
  return chips.join('');
}
function openTowerBuilder() {
  const state = ensureTowerState();
  const pool = new Set(towerPool(state.clearedCycles).map(c => c.id));
  towerDraft = towerFormationIds().filter(id => pool.has(id));
  towerQuery = ''; towerPoolFilter = 'all';
  render();
}
function renderTowerBuilder() {
  if (!towerDraft) return '';
  const state = ensureTowerState();
  const cleared = state.clearedCycles;
  const inPool = c => towerPoolFilter === 'official' ? (!c.userAdded && c.id >= 1 && c.id <= 99) : towerPoolFilter === 'extra' ? (!c.userAdded && c.id >= 1000 && c.id <= 1035) : towerPoolFilter === 'initial' ? (!c.userAdded && isInitialTierId(c.id)) : towerPoolFilter === 'enhanced' ? (!c.userAdded && isEnhancedTierId(c.id)) : towerPoolFilter === 'added' ? !!c.userAdded : true;
  const cards = towerPool(cleared).filter(c => inPool(c) && (!towerQuery || c.name.includes(towerQuery) || (c.role || '').includes(towerQuery) || (c.archetype || '').includes(towerQuery)));
  const hasAdded = CARD_DATA.some(c => c.userAdded);
  const violation = towerRestrictionViolation(towerDraft, cleared);
  return `<div class="veil"><section class="modal roster-editor challenge-builder"><div class="modal-title"><div><p class="eyebrow">ENDLESS TOWER FORMATION</p><h2>無限塔編成</h2></div><button class="close-btn" data-act="towerBuilderCancel" aria-label="キャンセル">×</button></div><p class="muted">公式ロスター（No.1〜99）、1000番台（調整版）、1100番台（初期版）${cleared >= 2 ? '、1200番台（強化版）' : ''}${hasAdded ? '、追加登録カード' : ''}から6人選択します。残り <b>${6 - towerDraft.length}</b> 人。現在の制限: ${towerRestrictionSummary(cleared)}。${towerNextUnlockText(cleared)}。</p><p class="muted challenge-violation" ${violation ? '' : 'hidden'}>${violation ? escapeHTML(violation) : ''}</p><div class="challenge-selected">${towerSelectedChips()}</div><div class="roster-filters"><input id="towerSearch" data-act="towerSearch" placeholder="キャラクターを検索" value="${escapeHTML(towerQuery)}"><select id="towerFilter" data-act="towerFilter"><option value="all" ${towerPoolFilter === 'all' ? 'selected' : ''}>すべて</option><option value="official" ${towerPoolFilter === 'official' ? 'selected' : ''}>公式ロスター</option><option value="extra" ${towerPoolFilter === 'extra' ? 'selected' : ''}>1000番台（調整版）</option><option value="initial" ${towerPoolFilter === 'initial' ? 'selected' : ''}>1100番台（初期版）</option>${cleared >= 2 ? `<option value="enhanced" ${towerPoolFilter === 'enhanced' ? 'selected' : ''}>1200番台（強化版）</option>` : `<option value="enhanced" disabled>1200番台（強化版）🔒 2周クリアで解放</option>`}${hasAdded ? `<option value="added" ${towerPoolFilter === 'added' ? 'selected' : ''}>追加登録カード</option>` : ''}</select></div><div class="roster-grid">${cards.map(c => { const checked = towerDraft.includes(c.id); return `<button class="roster-card ${checked ? 'checked' : ''}" data-act="towerToggle" data-id="${c.id}" type="button"><span class="roster-id">No.${c.id}</span><b>${escapeHTML(c.name)}</b><small>${escapeHTML(c.archetype)}</small><span class="roster-check">${checked ? '✓' : '＋'}</span></button>` }).join('') || '<p class="muted">該当するキャラクターがいません。</p>'}</div><div class="challenge-builder-actions"><button class="line-btn" data-act="towerBuilderCancel">キャンセル</button><button class="line-btn" data-act="towerDraftClear">全て外す</button><button class="primary-btn" data-act="towerBuilderConfirm" ${towerDraft.length !== 6 || violation ? 'disabled' : ''}>この編成を決定 (${towerDraft.length}/6)</button></div></section></div>`;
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
  return `<section class="victory"><p class="eyebrow">ENDLESS TOWER ${cycle}周目 ${cleared ? 'CLEARED' : 'FAILED'}</p><div class="victory-icon">${cleared ? '◇' : '◆'}</div><h1>${cleared ? 'ステージ突破' : 'ステージ失敗'}</h1><p>${escapeHTML(CHALLENGE2_FORMATIONS.find(f => f.key === game.challenge.formation)?.name || '')}との対戦結果：${cleared ? '勝利' : win < 0 ? '引き分け' : '敗北'}${reward.reward || reward.cycleBonus ? `。強化ポイント +${reward.reward + reward.cycleBonus}pt（所持合計 ${state.pointsTotal}pt）` : reward.frontier && !cleared ? `。倒した敵${reward.kills}体、報酬なし` : ''}${reward.unlockedText ? `。${escapeHTML(reward.unlockedText)}` : ''}</p><div class="victory-actions"><button class="primary-btn" data-act="challengeHome">無限塔画面へ戻る</button>${nextButton}</div></section><div class="log-panel"><div class="boxheading"><h3>対戦ログ</h3></div><div class="log-list">${game.log.slice(0, 65).map(v => `<p>${escapeHTML(v)}</p>`).join('')}</div></div>`;
}
// ui.js handleAction から呼ばれる。処理したら true。
function towerHandleAction(el) {
  const a = el.dataset.act;
  switch (a) {
    case 'towerStart': towerStartBattle(Number(el.dataset.cycle), Number(el.dataset.stage)); return true;
    case 'towerBuilderOpen': openTowerBuilder(); return true;
    case 'towerBuilderCancel': towerDraft = null; render(); return true;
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
      state.formation = towerDraft.slice();
      towerDraft = null;
      saveTowerState(state); render(); return true;
    }
    case 'towerDeckOpen': openTowerDeckEditor(); render(); return true;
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
      if (!confirm(`HABSの振り分けをすべてリセットしますか？ペナルティとして総ポイントが1pt減ります（${state.pointsTotal}pt → ${Math.max(0, state.pointsTotal - 1)}pt）。`)) return true;
      state.alloc = { H: 0, A: 0, B: 0, S: 0 };
      state.pointsTotal = Math.max(0, state.pointsTotal - 1);
      saveTowerState(state); render(); return true;
    }
    case 'towerReset': {
      if (!confirm('無限塔の進行・育成・制限解除・専用編成/デッキをすべてリセットしますか？')) return true;
      const fresh = towerDefaultState();
      fresh.initialized = true;
      fresh.formation = typeof challengeFormationIds === 'function' ? challengeFormationIds(2) : null;
      fresh.deck = typeof challengeDeck !== 'undefined' && validateDeckArray(challengeDeck) ? challengeDeck.slice() : null;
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
