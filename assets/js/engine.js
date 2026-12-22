/* 売ってないTCG / ブラウザ対戦エンジン */
'use strict';
const FORMATIONS = [
  { key: 'mag', name: '陸軍｜磁気波動', ids: [1000, 1001, 1002, 1003, 1004, 1005], color: '#77e9e5' },
  { key: 'counter', name: '陸軍｜反撃', ids: [1006, 1007, 1008, 1009, 1010, 1011], color: '#ffb880' },
  { key: 'spread', name: '海軍｜拡散', ids: [1012, 1013, 1014, 1015, 1016, 1017], color: '#8da8ff' },
  { key: 'status', name: '海軍｜状態異常', ids: [1018, 1019, 1020, 1021, 1022, 1023], color: '#c6a7fc' },
  { key: 'burn', name: '空軍｜燃焼', ids: [1024, 1025, 1026, 1027, 1028, 1029], color: '#ff8e7b' },
  { key: 'combo', name: '空軍｜通常攻撃・連撃', ids: [1030, 1031, 1032, 1033, 1034, 1035], color: '#f9dc79' }
];
const CHALLENGE2_FORMATIONS = [
  { key:'counter', name:'陸軍｜反撃', ids:[1206,1207,1208,1209,1210,1211] },
  { key:'spread', name:'海軍｜拡散', ids:[1212,1213,1214,1215,1216,1217] },
  { key:'burn', name:'空軍｜燃焼', ids:[1224,1225,1226,1227,1228,1229] },
  { key:'status', name:'海軍｜状態異常', ids:[1218,1219,1220,1221,1222,1223] },
  { key:'mag', name:'陸軍｜磁気波動', ids:[1200,1201,1202,1203,1204,1205] },
  { key:'combo', name:'空軍｜通常攻撃・連撃', ids:[1230,1231,1232,1233,1234,1235] }
];
const EXCEED_CARD = '超過機構（イクシードチャージ）';
const SUPPORTS = ['いずみのみず', 'にがいお茶', 'つちのかたまり', 'かみなりのたね', 'かんぽうゼリー', '流れる魔力', '止められた魔力', 'まほうの甲冑', 'ひらめきの一手', 'ヒメアオホノカ', '市販結界装置', EXCEED_CARD];
const HERO_MAP = Object.fromEntries(CARD_DATA.map(c => [c.id, c]));
const TARG = { 1100:['enemy'],1101:['enemy'],1102:['enemy'],1103:['enemy'],1104:['ally'],1105:['enemy'],1106:['enemy'],1107:['enemy'],1108:['enemy'],1109:['enemy'],1110:['ally'],1111:['enemy'],1112:['enemy'],1113:['enemy'],1114:['enemy'],1115:['enemy'],1116:['enemy'],1117:['none'],1118:['enemy'],1119:['enemy'],1120:['enemy'],1121:['enemy'],1122:['enemy'],1123:['enemy'],1124:['enemy'],1125:['enemy'],1126:['none'],1127:['enemy'],1128:['ally'],1129:['enemy'],1130:['enemy'],1131:['enemy'],1132:['enemy'],1133:['enemy'],1134:['none'],1135:['enemy'], 1000: ['enemy'], 1001: ['enemy'], 1002: ['enemy'], 1003: ['enemy'], 1004: ['ally'], 1005: ['enemy'], 1006: ['enemy'], 1007: ['enemy'], 1008: ['enemy'], 1009: ['enemy'], 1010: ['ally'], 1011: ['enemy'], 1012: ['enemy'], 1013: ['enemy'], 1014: ['enemy'], 1015: ['enemy'], 1016: ['enemy'], 1017: ['none'], 1018: ['enemy'], 1019: ['enemy'], 1020: ['enemy'], 1021: ['enemy'], 1022: ['enemy'], 1023: ['enemy'], 1024: ['enemy'], 1025: ['enemy'], 1026: ['none'], 1027: ['enemy'], 1028: ['ally'], 1029: ['enemy'], 1030: ['enemy'], 1031: ['enemy'], 1032: ['enemy'], 1033: ['enemy'], 1034: ['none'], 1035: ['enemy'] };
// 1200番台（強化）も全員明示する。未登録だと本文の正規表現判定に落ち、
// 「[このキャラクターのこうげき値]ダメージ」等が自己対象、「敵全体」を含む単体技が対象なしになる。
// 1204は本文の「敵1体に磁気波動付与」を対象選択とし、味方全体回復・状態異常解除は自動処理（1104の味方選択とは異なる）。
Object.assign(TARG, { 1200:['enemy'],1201:['enemy'],1202:['enemy'],1203:['enemy'],1204:['enemy'],1205:['enemy'],1206:['enemy'],1207:['enemy'],1208:['enemy'],1209:['enemy'],1210:['ally'],1211:['enemy'],1212:['enemy'],1213:['enemy'],1214:['enemy'],1215:['enemy'],1216:['enemy'],1217:['none'],1218:['enemy'],1219:['enemy'],1220:['enemy'],1221:['enemy'],1222:['enemy'],1223:['enemy'],1224:['enemy'],1225:['enemy'],1226:['none'],1227:['enemy'],1228:['ally'],1229:['enemy'],1230:['enemy'],1231:['enemy'],1232:['enemy'],1233:['enemy'],1234:['none'],1235:['enemy'] });
const HELP = {
  'いずみのみず': 'フィールドの味方1人のHP+30', 'にがいお茶': 'そのターンだけ、フィールドの味方1人の攻撃ダメージ+30（重複時は1回の攻撃で1つずつ消費。全体攻撃では最初の対象への攻撃で消費。確定ダメージ技では消費されるが+30は乗らない）', 'つちのかたまり': 'そのターンだけ、フィールドの味方1人のぼうぎょ+30', 'かみなりのたね': 'そのターンだけ、フィールドの味方1人のすばやさ+30', 'かんぽうゼリー': 'フィールドの味方1人の状態異常を1つ解除', '流れる魔力': 'そのターンだけ、味方の技必要MP−1', '止められた魔力': 'そのターンだけ、敵の技必要MP+1', 'まほうの甲冑': 'そのターンだけ、味方フィールド全員が敵の攻撃を防ぐ（確定ダメージ技のダメージも防ぐ。付随する状態異常は防がない。1戦1回）', 'ひらめきの一手': '手札を1枚捨て、カードを2枚引く', 'ヒメアオホノカ': 'フィールドに出して残り、出してから5ターン以内のどこか（補助宣言ステップ）で発動：その時点でフィールドに出ている味方全員のHP+10。場にある間（出したターン除く）別の補助カードも使用できる', '市販結界装置': 'フィールドの味方1人を選ぶ。そのキャラクターが次に受ける攻撃を防ぐ（確定ダメージ技のダメージも防ぐ。付随する状態異常は防がない）。ただし、その攻撃がやみカードを用いる攻撃の場合、ダメージ半減にとどまる。', [EXCEED_CARD]: 'ターン開始時に手札または捨て札から発動。対象はゲーム中1回まで。超排撃・吸転換・賦活醒（発動時の実効ステータスを2倍にして固定。その後のバフ・デバフは反映されない）から1つを選ぶ。どれを選んでも共通効果（次のターン、HP以外の全ステータス0・行動不可・ベンチへ戻れない）が必ず発動する。'
};
const AI_ACTION_DELAY_MS = 1400;
const ACTION_REVEAL_DELAY_MS = 450;
const ACTION_RESULT_DELAY_MS = 800;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const $ = (q) => document.querySelector(q);
const ESCAPE_HTML_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escapeHTML = t => String(t ?? '').replace(/[&<>"']/g, c => ESCAPE_HTML_MAP[c]);
const rand = n => Math.floor(Math.random() * n);
const roll = p => Math.random() < p;
// ===== 手動裁定C群3「ランダム成功・成功率系」（2026-12-18） =====
// イカサマ（No.15グレイ）／こううんのめがみ（No.77ククル）同文:
// 「このキャラクターのこのターンの行動順から次の行動順までの間、味方の
// キャラクター全てのランダム効果を成功扱いする」。対象は成功率判定
// （○%で〜）のみで、ランダム対象選択・ランダム数値・二択型（運命の
// コイン等）は据え置く。判定単位は既存作法どおり対象／ヒット／行動ごと。
// 期間は使用者の次の行動順が到来した時点で失効し（nextActorで解除）、
// 使用者が次のターン行動しなければそのターン終了まで。
function luckActive(side) { const l = game?.luck?.[side]; return !!l && game.turn <= l.untilTurn }
function luckRoll(owner, p) {
  if (owner && game && luckActive(ownerOf(owner))) { log(`イカサマ／こううんのめがみ：${owner.name}のランダム効果を成功扱い`); return true }
  return roll(p);
}
// おとしあな（No.94リカ）:「次のターン終了時までどんな技・とくせいの効果も
// 受けられない」。状態異常・バフ/デバフ・回復・治療・シールド付与・攻撃不可
// 等の付与を受けない（ダメージ自体は受ける）。超過機構は技・とくせいでは
// ないため対象外。
function effectImmune(h) { return !!h && !!game && (h.effectImmuneUntilTurn || 0) >= game.turn }
function effectImmuneBlock(h) { if (!effectImmune(h)) return false; log(`おとしあな：${h.name}は技・とくせいの効果を受けない`); return true }
const shuffled = a => { let r = a.slice(); for (let i = r.length - 1; i > 0; i--) { const k = rand(i + 1);[r[i], r[k]] = [r[k], r[i]] } return r };
let config = { mode: 'ai', aiDifficulty: 'easy', ruleMode: 'official', picks: [FORMATIONS.find(f => f.key === 'counter').ids.slice(), FORMATIONS.find(f => f.key === 'mag').ids.slice()], casualPicks: [FORMATIONS.find(f => f.key === 'counter').ids.slice(0, 3), FORMATIONS.find(f => f.key === 'mag').ids.slice(0, 3)], activeSide: 0, view: 'battle', showDetails: null, editorSide: null, challengePicks: null, momoBuilds: [null, null] };
let game = null; let selected = null; let waiting = false; let lastOutcome = ''; let sacrificeResolver = null;
const LSKEY = 'tcg_vivid_state_v2';
const CHALLENGE1_PROGRESS_KEY = 'tcg_challenge1_progress_v1';
// Lv.1ステージ順（2026-12-13変更）: 燃焼→反撃→状態異常→拡散→連撃→磁気
// （マリナ/ヴェイン修正・連撃修正後の測定勝率の易しい順）。
// 進行状況はステージ番号で保存されるため、旧順序の記録は編成キー経由で新番号へ移行する。
const CHALLENGE1_ORDER = ['burn', 'counter', 'status', 'spread', 'combo', 'mag'];
const CHALLENGE1_ORDER_V1 = ['counter', 'spread', 'burn', 'status', 'mag', 'combo'];
const CHALLENGE1_ORDER_V2 = ['burn', 'combo', 'counter', 'status', 'spread', 'mag'];
const CHALLENGE1_ORDER_VERSION = 3;
let challengeRunStage = null;
let challengeRunLevel = 'challenge1';
const CHALLENGE2_PROGRESS_KEY = 'tcg_challenge2_progress_v1';
// Lv.2ステージ順（2026-12-13変更）: 反撃→燃焼→状態異常→連撃→拡散→磁気
// （同名禁止＋1100番台1体まで＋敵HP補正での測定勝率の易しい順）。
// 進行状況はステージ番号で保存されるため、旧順序の記録は編成キー経由で新番号へ移行する。
const CHALLENGE2_ORDER = ['counter','burn','status','combo','spread','mag'];
const CHALLENGE2_ORDER_V1 = ['counter','spread','burn','status','mag','combo'];
const CHALLENGE2_ORDER_VERSION = 2;
// 編成キャッチフレーズ（2026-12-11承認文言。チャレンジ/無限塔のステージカードと戦闘開始ログで共通使用）
const FORMATION_CATCHPHRASES = { mag: '相手を爆殺！磁気編成！', counter: '殴れば殴るほど痛い目を見る！反撃編成！', spread: '隣にいるだけで死ぬ！拡散編成！', burn: 'じわじわ焼き尽くす！燃焼編成！', status: '弱らせてから仕留める！状態異常編成！', combo: '止まらない連続攻撃！連撃編成！' };
// Lv.2敵HP補正（編成キー別）。開幕処理後に敵チームのみ hp/maxHp/turnStartHp へ乗算する。
const CHALLENGE2_ENEMY_HP_MULTIPLIER = { counter: 1.045, spread: 1.25, burn: 2.6875, status: 1.6875, mag: 0.28, combo: 0.8 }; // 2026-12-14 攻撃不可修正後の再較正（反撃・燃焼のみ変更）
function getChallenge2Progress(){try{return cleanChallenge2Progress(readJsonStorage(CHALLENGE2_PROGRESS_KEY))}catch(_){return {completed:[],orderVersion:CHALLENGE2_ORDER_VERSION}}}
// クラウド同期（challenge-progress API）の共通キュー。進行状況ごとに
// revision・ready・保存キューを持ち、409競合時は mergeLatest(snapshot, latest)
// が返したデータを書き戻す。保存形式・API仕様は従来どおり。
function makeCloudSync(id, label, notice = true) { return { id, label, notice, revision: null, ready: false, queue: Promise.resolve() }; }
function queueCloudSave(sync, snapshot, mergeLatest) {
  if (!accountUser || !sync.ready || typeof accountSaveChallengeProgress !== 'function') return;
  sync.queue = sync.queue.then(async () => {
    try {
      if (sync.revision === null) {
        const current = await accountGetChallengeProgress(sync.id);
        sync.revision = current.revision || 0;
      }
      let data = snapshot;
      try {
        const saved = await accountSaveChallengeProgress(sync.id, data, sync.revision);
        sync.revision = saved.revision;
      } catch (error) {
        if (error.status !== 409) throw error;
        const latest = await accountGetChallengeProgress(sync.id);
        sync.revision = latest.revision || 0;
        data = mergeLatest(snapshot, latest);
        const saved = await accountSaveChallengeProgress(sync.id, data, sync.revision);
        sync.revision = saved.revision;
      }
    } catch (error) {
      console.warn(`${sync.label}のクラウド保存に失敗しました。`, error);
      if (sync.notice) accountNotice = `${sync.label}をクラウドに保存できませんでした：` + error.message;
    }
  });
}
const challenge2Cloud = makeCloudSync('challenge2', 'チャレンジLv.2進行状況');
function cleanChallenge2Progress(p){let a=Array.isArray(p?.completed)?p.completed.filter(n=>Number.isInteger(n)&&n>=0&&n<6):[];if(p?.orderVersion!==CHALLENGE2_ORDER_VERSION){a=a.map(i=>CHALLENGE2_ORDER.indexOf(CHALLENGE2_ORDER_V1[i])).filter(i=>i>=0)}return {completed:[...new Set(a)].sort((a,b)=>a-b),orderVersion:CHALLENGE2_ORDER_VERSION}}
function writeChallenge2ProgressLocal(p){const clean=cleanChallenge2Progress(p);writeJsonStorage(CHALLENGE2_PROGRESS_KEY,clean);return clean}
async function syncChallenge2ProgressFromCloud(){
 if(!accountUser||typeof accountGetChallengeProgress!=='function')return;
 challenge2Cloud.ready=false;
 try{
  const remote=await accountGetChallengeProgress('challenge2');challenge2Cloud.revision=Number.isSafeInteger(remote.revision)?remote.revision:0;
  if(remote.data&&typeof remote.data==='object'&&Array.isArray(remote.data.completed)){const migrated=writeChallenge2ProgressLocal(remote.data);if(remote.data.orderVersion!==CHALLENGE2_ORDER_VERSION){const saved=await accountSaveChallengeProgress('challenge2',migrated,challenge2Cloud.revision);challenge2Cloud.revision=saved.revision;}}
  else{const local=getChallenge2Progress();if(local.completed.length){const saved=await accountSaveChallengeProgress('challenge2',local,challenge2Cloud.revision);challenge2Cloud.revision=saved.revision;}}
  challenge2Cloud.ready=true;
 }catch(error){challenge2Cloud.ready=false;console.warn('チャレンジLv.2進行状況のクラウド取得に失敗しました。',error);accountNotice='チャレンジLv.2進行状況をクラウドから取得できませんでした：'+error.message;}
}
function queueChallenge2CloudSave(progress,replace=false){
 queueCloudSave(challenge2Cloud, cleanChallenge2Progress(progress), (snapshot, latest) => {
  if(!replace&&Array.isArray(latest.data?.completed)){
   const data=cleanChallenge2Progress({completed:cleanChallenge2Progress(latest.data).completed.concat(snapshot.completed),orderVersion:CHALLENGE2_ORDER_VERSION});
   writeChallenge2ProgressLocal(data); return data;
  }
  return snapshot;
 });
}
function saveChallenge2Progress(p,replace=false){const clean=writeChallenge2ProgressLocal(p);queueChallenge2CloudSave(clean,replace);return clean}
const challenge1Cloud = makeCloudSync('challenge1', 'チャレンジ進行状況');
function cleanChallenge1Progress(progress) {
  let completed = Array.isArray(progress?.completed)
    ? progress.completed.filter(x => Number.isInteger(x) && x >= 0 && x < CHALLENGE1_ORDER.length)
    : [];
  // orderVersion が無い/1の記録は旧ステージ順（反撃→拡散→燃焼→状態異常→磁気→連撃）、
  // 2の記録は前ステージ順（燃焼→連撃→反撃→状態異常→拡散→磁気）の番号なので、
  // 突破済み編成が同じになるよう新順序の番号へ変換する。
  if (progress?.orderVersion !== CHALLENGE1_ORDER_VERSION) {
    const fromOrder = progress?.orderVersion === 2 ? CHALLENGE1_ORDER_V2 : CHALLENGE1_ORDER_V1;
    completed = completed.map(i => CHALLENGE1_ORDER.indexOf(fromOrder[i])).filter(i => i >= 0);
  }
  return { completed: [...new Set(completed)].sort((a,b)=>a-b), updatedAt: Number(progress?.updatedAt || Date.now()), orderVersion: CHALLENGE1_ORDER_VERSION };
}
function getChallenge1Progress() {
  try {
    const saved = readJsonStorage(CHALLENGE1_PROGRESS_KEY);
    return cleanChallenge1Progress(saved);
  } catch (_) { return { completed: [], updatedAt: 0 }; }
}
function writeChallenge1ProgressLocal(progress) {
  const clean = cleanChallenge1Progress(progress);
  writeJsonStorage(CHALLENGE1_PROGRESS_KEY, clean);
  return clean;
}
async function syncChallenge1ProgressFromCloud() {
  if (!accountUser || typeof accountGetChallengeProgress !== 'function') return;
  challenge1Cloud.ready = false;
  try {
    const remote = await accountGetChallengeProgress('challenge1');
    challenge1Cloud.revision = Number.isSafeInteger(remote.revision) ? remote.revision : 0;
    if (remote.data && typeof remote.data === 'object' && Array.isArray(remote.data.completed)) {
      // Once a cloud record exists, it is authoritative across devices.
      const migrated = writeChallenge1ProgressLocal(remote.data);
      if (remote.data.orderVersion !== CHALLENGE1_ORDER_VERSION) {
        // 旧ステージ順のクラウド記録を新番号へ移行して書き戻す。
        const saved = await accountSaveChallengeProgress('challenge1', migrated, challenge1Cloud.revision);
        challenge1Cloud.revision = saved.revision;
      }
    } else {
      // Migrate progress already present in this browser on the first cloud login.
      const local = getChallenge1Progress();
      if (local.completed.length) {
        const saved = await accountSaveChallengeProgress('challenge1', local, challenge1Cloud.revision);
        challenge1Cloud.revision = saved.revision;
      }
    }
    challenge1Cloud.ready = true;
  } catch (error) {
    challenge1Cloud.ready = false;
    console.warn('チャレンジ進行状況のクラウド取得に失敗しました。ローカル保存を継続します。', error);
    accountNotice = 'チャレンジ進行状況をクラウドから取得できませんでした：' + error.message;
  }
}
function queueChallenge1CloudSave(progress, replace = false) {
  queueCloudSave(challenge1Cloud, cleanChallenge1Progress(progress), (snapshot, latest) => {
    if (!replace && Array.isArray(latest.data?.completed)) {
      // latest が旧ステージ順の記録でも正しく合流できるよう、先に移行してから結合する。
      const data = cleanChallenge1Progress({ completed: cleanChallenge1Progress(latest.data).completed.concat(snapshot.completed), orderVersion: CHALLENGE1_ORDER_VERSION });
      writeChallenge1ProgressLocal(data);
      return data;
    }
    return snapshot;
  });
}
function saveChallenge1Progress(progress, options = {}) {
  const clean = writeChallenge1ProgressLocal(progress);
  queueChallenge1CloudSave(clean, options.replace === true);
  return clean;
}

let passPending = false;
function log(line) { if (!game) return; game.log.unshift(line); if (game.log.length > 110) game.log.length = 110 }
function ownerOf(h) { if (h && (h.side === 0 || h.side === 1) && game?.players?.[h.side]) return h.side; return game ? game.players.findIndex(s => s.team.includes(h)) : -1 }
function baseCardId(h) { return Number.isInteger(h?.baseId) ? h.baseId : h?.id }
let __statDepth = 0, __fieldMemo = null;
function field(side) { if (__fieldMemo) { const cached = __fieldMemo[side]; if (cached) return cached } const p = game.players[side], out = []; for (const uid of p.field) { const h = p.team.find(x => x.uid === uid); if (h && h.hp > 0) out.push(h) } if (__fieldMemo) __fieldMemo[side] = out; return out }
// stat() の計算ツリー内（ボーナス関数はすべて読み取り専用）でのみ field() 結果を共有する。
// ツリー外では従来どおり毎回構築するので、状態変更の反映漏れは起きない。
function withFieldMemo(fn) { if (__statDepth === 0) __fieldMemo = [null, null]; __statDepth++; try { return fn() } finally { if (--__statDepth === 0) __fieldMemo = null } }
function bench(side) { return game.players[side].team.filter(h => h.hp > 0 && !game.players[side].field.includes(h.uid)) }
// フィールドは左・中央・右の3スロット。players[side].field と game.planned[side] は
// 長さ3のスロット配列（uid、または null=空きスロット）で保持する。
// 中央が空き（null）の場合、左と右は隣接しない（両隣・隣接効果は空きを越えない）。
// 従来の詰めた uid リスト（null を含まない配列）は左から順に配置したものとして扱う。
const FIELD_SLOT_LABELS = ['左', '中央', '右'];
function normalizeFieldSlots(list) {
  const out = [null, null, null];
  if (!Array.isArray(list)) return out;
  if (list.some(u => u == null)) {
    for (let i = 0; i < 3; i++) out[i] = list[i] ?? null;
  } else {
    for (let i = 0; i < Math.min(3, list.length); i++) out[i] = list[i];
  }
  return out;
}
// スロットごとの生存キャラクター（空き・死亡・未配置は null）。長さは常に3。
function fieldSlots(side) {
  const p = game.players[side];
  return normalizeFieldSlots(p.field).map(uid => { const h = uid ? p.team.find(x => x.uid === uid) : null; return h && h.hp > 0 ? h : null });
}
function fieldSlotIndex(side, uid) { return normalizeFieldSlots(game.players[side].field).indexOf(uid) }
function slotIndexOf(h) { return h && game ? fieldSlotIndex(ownerOf(h), h.uid) : -1 }
// 両隣（左右のスロット）の生存キャラクター。空きスロットの向こう側は含まない。
function adjacentUnits(h) {
  if (!h || !game) return [];
  const side = ownerOf(h); if (side < 0) return [];
  const slots = fieldSlots(side), i = slots.findIndex(x => x && x.uid === h.uid);
  if (i < 0) return [];
  return [slots[i - 1], slots[i + 1]].filter(Boolean);
}
// フィールドから外す（死亡・ベンチ戻り）。従来どおり残りのキャラクターは
// 左へ詰め直される（死亡で中央が空いても左右は隣接する。空きスロットは
// 出場配置・位置変更で意図的に開けた場合にのみ生じる）。
function removeFromField(h) {
  const side = ownerOf(h); if (!game || side < 0) return;
  if (h.hp > 0 && (h.fieldLockUntilTurn || 0) >= game.turn && isOnField(h)) { log(`とじこみ：${h.name}はフィールド以外の場所に移動できない`); return; }
  const p = game.players[side];
  p.field = p.field.filter(u => u && u !== h.uid);
}
// 自分のフィールドの位置を変更する（相手スロットのキャラクター／空きと入れ替え）。
// field配列は隣接攻撃などの位置判定にも使われる。
function moveFieldUnitToSlot(side, uid, slotIndex) {
  if (!game || game.phase !== 'acting' || selected || waiting) return false;
  const activeSide = game.mode === 'ai' ? 0 : (game.current?.side ?? -1);
  if (side !== activeSide || (game.mode === 'local' && game.current?.side !== side)) return false;
  const p = game.players[side], slots = normalizeFieldSlots(p.field), from = slots.indexOf(uid), to = Number(slotIndex);
  if (from < 0 || !Number.isInteger(to) || to < 0 || to > 2 || from === to) return false;
  [slots[from], slots[to]] = [slots[to], slots[from]];
  p.field = slots;
  log(`配置変更：${side ? '赤' : '青'}チームのフィールド位置を変更（${FIELD_SLOT_LABELS[from]}→${FIELD_SLOT_LABELS[to]}）`);
  persist();
  return true;
}
function reorderFieldUnits(side, fromUid, toUid) {
  if (!game || !game.players?.[side]) return false;
  const to = normalizeFieldSlots(game.players[side].field).indexOf(toUid);
  return to >= 0 && moveFieldUnitToSlot(side, fromUid, to);
}
function shiftFieldUnit(side, uid, delta) {
  if (!game || !game.players?.[side]) return false;
  const from = normalizeFieldSlots(game.players[side].field).indexOf(uid);
  return from >= 0 && moveFieldUnitToSlot(side, uid, from + Number(delta));
}
function alive(side) {
  return game.players[side].team.filter(h => h.hp > 0)
}
function others(side) { return field(1 - side) }
function teammate(h) { return field(ownerOf(h)) }
function heroName(h) { return h?.name || '対象' }
// No.100モモ「たくさんあそんでね」: ステータス配分と追加技は編成時に設定して
// config.momoBuilds[side] に保存する（青=通常/チャレンジ/塔、赤=通常対戦の相手側）。
// 未設定・不正値はデフォルト配分（合計360）へフォールバックし、HP0のまま戦闘に入らない。
const MOMO_DEFAULT_BUILD = { hp: 120, attack: 80, defense: 80, speed: 80, skill: { cardId: 24, skillIndex: 0 } };
function cleanMomoBuild(raw) {
  const d = MOMO_DEFAULT_BUILD;
  if (!raw || typeof raw !== 'object') return { ...d, skill: { ...d.skill } };
  const vals = {};
  for (const k of ['hp', 'attack', 'defense', 'speed']) {
    const v = Number(raw[k]);
    if (!Number.isInteger(v) || v < 0 || v > 360 || v % 5 !== 0) return { ...d, skill: { ...d.skill } };
    vals[k] = v;
  }
  if (vals.hp <= 0 || vals.hp + vals.attack + vals.defense + vals.speed > 360) return { ...d, skill: { ...d.skill } };
  let skill = null;
  if (raw.skill && typeof raw.skill === 'object') {
    const card = HERO_MAP[raw.skill.cardId];
    if (card && Number.isInteger(raw.skill.skillIndex) && card.skills?.[raw.skill.skillIndex]) skill = { cardId: raw.skill.cardId, skillIndex: raw.skill.skillIndex };
  }
  return { ...vals, skill };
}
function momoBuildForSide(side) { return cleanMomoBuild(config.momoBuilds?.[side === 1 ? 1 : 0]) }
function momoSkillPool() {
  return CARD_DATA.flatMap(c => (c.skills || []).map((skill, skillIndex) => ({ cardId: c.id, cardName: c.name, skillIndex, skill })));
}
function mkRuntime(id, side) { let c = HERO_MAP[id]; const momo = id === 100 ? momoBuildForSide(side) : null; const stats = momo || c; return { uid: side + '_' + id, id, baseId: Number.isInteger(c.baseId) ? c.baseId : id, name: c.name, maxHp: stats.hp, hp: stats.hp, baseA: stats.attack, baseD: stats.defense, baseS: stats.speed, buffs: [], marks: 0, nextBarrier: 0, nextBarrierHostile: 0, nextCommercialBarrier: 0, burn: 0, poison: 0, sleep: 0, confusion: 0, charm: 0, combustion: 0, banSkills: 0, banAttackTurn: -1, skipNextAction: 0, nextIn: [], nextOut: [], nextHalf: 0, immuneTurn: -1, shieldTurn: -1, tauntTurn: -1, entered: false, enteredTurn: 0, wasInFieldPreviousTurn: false, acted: false, turnStartHp: stats.hp, damageTakenThisTurn: 0, fukutsuUsed: false, actionNameCursor: 0, flags: {}, usedSkills: {}, traitUses: 0, deathProcessed: false, side, ...(momo?.skill ? { momoBuild: momo, copiedSkills: [{ sourceId: momo.skill.cardId, sourceName: HERO_MAP[momo.skill.cardId].name, skillIndex: momo.skill.skillIndex, momoExtra: true, skill: cloneJson(HERO_MAP[momo.skill.cardId].skills[momo.skill.skillIndex]) }] } : momo ? { momoBuild: momo } : {}) } }
function battleSkills(h) { return [...(HERO_MAP[h.id]?.skills || []), ...(h.copiedSkills || []).map(x => ({ ...x.skill, copiedFrom: x.sourceName, sourceId: x.sourceId, skillIndex: x.skillIndex, momoExtra: !!x.momoExtra }))] }
function battleSkill(h, index) { const base = HERO_MAP[h.id]?.skills || []; if (index >= 0 && index < base.length) return base[index]; const copied = (h.copiedSkills || [])[index - base.length]; return copied ? { ...copied.skill, copiedFrom: copied.sourceName, sourceId: copied.sourceId, skillIndex: copied.skillIndex, momoExtra: !!copied.momoExtra } : undefined }
function buildDeck(ids, deckSide = 0) {
  let specials = [...new Set(ids.flatMap(id => HERO_MAP[id].skills.flatMap(s => s.special)))];
  if (ids.includes(100)) for (const side of [deckSide]) { const b = momoBuildForSide(side); const sk = b.skill ? HERO_MAP[b.skill.cardId]?.skills?.[b.skill.skillIndex] : null; for (const sp of sk?.special || []) if (!specials.includes(sp)) specials.push(sp); }
  let cards = [];
  if (specials.length) { cards.push(...Array(14).fill('1MP'), ...Array(9).fill('2MP'), ...Array(5).fill('3MP')); let spec = Array.from({ length: 20 }, (_, i) => specials[i % specials.length] + 'カード'); cards.push(...spec) }
  else cards.push(...Array(21).fill('1MP'), ...Array(16).fill('2MP'), ...Array(11).fill('3MP'));
  // 12補助カード：全種類各1枚。60枚を維持するため3MPカードを調整する。
  cards.push(...SUPPORTS); if (cards.length !== 60) throw Error('deck length ' + cards.length);
  return shuffled(cards)
}
function makePlayer(side) {
  let ids = config.ruleMode === 'casual' && !Number.isInteger(challengeRunStage) ? (config.casualPicks?.[side] || config.picks[side].slice(0, 3)) : config.picks[side];
  // buildDeckForSideが存在すればそれを使い、無ければ engine.js 内の buildDeck を使う安全設計
  let deckBuilder = typeof buildDeckForSide === 'function' ? buildDeckForSide : buildDeck;

  return {
    team: ids.map(id => mkRuntime(id, side)),
    field: [],
    deck: deckBuilder(side, ids),
    discard: [],
    hand: [],
    handSort: 'drawn',
    handSortOrder: 'asc',
    mpMod: 0,
    assistUsed: false,
    himeField: [],
    usedArmor: false,
    attacks: 0
  };
}
function draw(side, n = 1) { let p = game.players[side]; for (let i = 0; i < n; i++) { if (!p.deck.length) { if (!p.discard.length) break; p.deck = shuffled(p.discard); p.discard = []; log(`${side ? '赤' : '青'}：捨て札を山札へシャッフル`) } p.hand.push(p.deck.pop()) } }
function supportAvailable(side, name) { return true }
// りようほう経由のヒメアオホノカだけは前回修正の使用条件（出場から5ターン以内の味方がいる）を維持する。
function himeRiyohoAvailable(side) { return field(side).some(h => h.enteredTurn > 0 && game.turn - h.enteredTurn < 5) }
// ヒメアオホノカ原文: カード自体がフィールドに出て残り、出してから5ターン以内のどこかで
// その時点でフィールドに出ている味方全員のHPを10回復する。場にある間（出したターン除く）
// 別の補助カードを使用しても構わない。発動タイミングは現行の補助宣言ステップに合わせる。
function placeHime(side) {
  const p = game.players[side]; p.himeField = Array.isArray(p.himeField) ? p.himeField : [];
  p.himeField.push({ placedTurn: game.turn, expiresTurn: game.turn + 4 });
  log(`ヒメアオホノカ：フィールドに出た（第${game.turn + 4}ターンの補助宣言まで発動可能。発動は補助1枚に数えず、別の補助カードも使用できる）`);
}
function expireHime() {
  if (!game) return;
  for (let side = 0; side < 2; side++) {
    const p = game.players[side]; if (!Array.isArray(p.himeField)) { p.himeField = []; continue; }
    const rest = [];
    for (const e of p.himeField) {
      if (game.turn > e.expiresTurn) { p.discard.push('ヒメアオホノカ'); log('ヒメアオホノカ：5ターン以内に発動しなかったため場を離れた'); }
      else rest.push(e);
    }
    p.himeField = rest;
  }
}
function triggerHime(side) {
  expireHime();
  const p = game.players[side];
  if (!Array.isArray(p.himeField) || !p.himeField.length) return false;
  p.himeField.shift(); p.discard.push('ヒメアオホノカ');
  log('ヒメアオホノカ発動：フィールドの味方全員のHP+10');
  field(side).forEach(h => heal(h, 10));
  return true;
}
function searchDeck(side, fn) { let deck = game.players[side].deck, idx = deck.findIndex(fn); if (idx < 0) return false; let card = deck.splice(idx, 1)[0]; game.players[side].hand.push(card); game.players[side].deck = shuffled(deck); log(`${side ? '赤' : '青'}：山札から${card}を獲得`); return true }
// ヴェイン「アビサルヴェノム」等の「状態異常・ステータス減少を受けたとき」反応は、
// 1回の効果適用につき対象1人あたり1回だけ発動する（攻-10と防-10を同時に受ける効果で
// 2回発動しない）。複数種を同時に付与する効果は withDebuffEvent で包み、対象ごとに
// まとめて1回だけ通知する。包まない単発付与は従来どおり即時通知する。
let debuffEventDepth = 0, debuffEventTargets = null;
function fireDebuffHooks(h) { if (typeof sourceOnDebuff === 'function') sourceOnDebuff(h); if (typeof enemy1100OnDebuff === 'function') enemy1100OnDebuff(h); if (typeof challenge2OnDebuff === 'function') challenge2OnDebuff(h) }
function notifyDebuff(h) { if (!h) return; if (debuffEventDepth > 0) { debuffEventTargets.set(h.uid, h); return } fireDebuffHooks(h) }
function withDebuffEvent(fn) { if (debuffEventDepth > 0) return fn(); debuffEventDepth++; debuffEventTargets = new Map(); try { return fn() } finally { debuffEventDepth--; const targets = [...debuffEventTargets.values()]; debuffEventTargets = null; for (const t of targets) fireDebuffHooks(t) } }
function buff(h, stat, amount, next = 1, fromOffset = 0) { if (effectImmuneBlock(h)) return; h.buffs.push({ stat, amount, from: game.turn + fromOffset, until: game.turn + next }); if (amount < 0 && fromOffset <= 0) notifyDebuff(h) }
function buffActive(b) { return (b.from ?? 0) <= game.turn && b.until >= game.turn }
// 技封印: banSkills=次の行動1回（やみカード等）、banSkillsTurn=そのターン中（アデル「サイレンスレイ」は次のターン）
function skillBanned(h) { return !!h && (!!h.banSkills || h.banSkillsTurn === game.turn) }
function banSkillsNextTurn(h) { if (!h || h.hp <= 0 || effectImmuneBlock(h)) return; h.banSkillsTurn = game.turn + 1; log(`${h.name}は次のターン、持ち技を使用できない`) }
// 攻撃不可: banAttackTurn=そのターン中、banAttackNextAction=次の行動順1回（行動済みでも失効しない）
function attackBanned(h) { return !!h && (h.banAttackTurn === game.turn || !!h.banAttackNextAction) }
function banAttackNextAction(h, options = {}) { if (!h || h.hp <= 0 || effectImmuneBlock(h)) return; h.banAttackNextAction = true; if (options.yamiHalf) h.banAttackYamiHalf = true; log(`${h.name}は次の行動順のとき攻撃できない`) }
// 特定の相手への攻撃不可: turn=null は次の行動順1回、数値はそのターン中
function banAttackAgainst(h, uid, turn = null) { if (!h || h.hp <= 0 || effectImmuneBlock(h)) return; h.banAttackAgainstUid = uid; h.banAttackAgainstTurn = turn; log(`${h.name}は${turn === null ? '次の行動順のとき' : '次のターン'}、指定のキャラクターを攻撃できない`) }
function attackBannedAgainst(h, targetUid) { return !!h && h.banAttackAgainstUid === targetUid && (h.banAttackAgainstTurn == null || h.banAttackAgainstTurn === game.turn) }
// 行動1回分の制限を、その行動の終了時に消費する
function clearActionBans(h) {
  if (h.banAttackNextAction) { h.banAttackNextAction = false; h.banAttackYamiHalf = false }
  if (h.banAttackAgainstUid && h.banAttackAgainstTurn == null) h.banAttackAgainstUid = null;
  if (h.banSkills > 0) h.banSkills = 0;
}
function stat(h, s) { return withFieldMemo(() => statCompute(h, s)) }
function statCompute(h, s) {
  if (!h) return 0;
  if (h.exceedPenaltyTurn === game.turn) return 0;
  if (h.exceedLiberate?.turn === game.turn && h.exceedLiberate.stats?.[s] !== undefined) return h.exceedLiberate.stats[s];
  let b = s === 'attack' ? h.baseA : s === 'defense' ? h.baseD : h.baseS; for (const x of h.buffs) if (x.stat === s && buffActive(x)) b += x.amount;
  if (typeof sourceStatBonus === 'function') b += (sourceStatBonus(h, s) || 0); if(typeof enemy1100StatBonus==='function')b+=(enemy1100StatBonus(h,s)||0); if(typeof challenge2StatBonus==='function')b+=(challenge2StatBonus(h,s)||0);
  if (s === 'attack') b += officialTraitAttackBonus(h);
  if (s === 'defense') b += officialTraitDefenseBonus(h);
  if (s === 'speed') b += officialTraitSpeedBonus(h);
  return Math.max(0, b)
}
function weakened(h) { return !!(h.burn || h.poison || h.sleep || h.confusion || h.buffs.some(b => b.amount < 0 && buffActive(b))) }
function statDebuff(h) { return h.buffs.some(b => b.amount < 0 && buffActive(b)) }
function sickness(h) { return !!(h.burn || h.poison || h.sleep || h.confusion) }
function mostWounded(side) { let best; for (const h of field(side)) if (!best || (h.maxHp - h.hp) > (best.maxHp - best.hp)) best = h; return best }
// 旧名のまま残す両隣取得（対象と同じ側の左右スロット）。中央が空きなら左と右は含まない。
function enemyAdjacent(t) { return adjacentUnits(t) }
function heal(h, n) { if (!h || h.hp <= 0 || effectImmuneBlock(h)) return; let prev = h.hp; h.hp = Math.min(h.maxHp, h.hp + n); if (h.hp > prev) log(`＋ ${h.name} HP ${prev} → ${h.hp}`) }
function magnet(h, n = 1, skillOrigin = true) { if (!h || h.hp <= 0) return; let count = typeof enemy1100MagnetCount === 'function' ? enemy1100MagnetCount(h,n,skillOrigin) : n; if (typeof hasAlive === 'function' && hasAlive(1 - ownerOf(h), 1002) && luckRoll(game.players[1 - ownerOf(h)].team.find(x => baseCardId(x) === 1002), .6)) { count++; log('ルネ「蒼雷華」：磁気波動を1枚追加'); } for (let i = 0; i < count; i++) { if (h.marks < 3) { h.marks++; log(`⚡ ${h.name}に磁気波動（${h.marks}/3）`); if(typeof enemy1100MagnetApplied==='function')enemy1100MagnetApplied(h) } else { const side = 1 - ownerOf(h), bonus = ((typeof hasField === 'function' && hasField(side, 1001)) ? 5 : 0) + ((typeof hasField === 'function' && hasField(side, 1010)) ? 5 : 0); if(typeof enemy1100TeamHas==='function'&&enemy1100TeamHas(side)&&typeof enemy1100True==='function')enemy1100True(null,h,15,'磁気波動の超過');else directDamage(null,h,15+bonus,'磁気波動の超過',false); if(typeof enemy1100MagnetOverflow==='function')enemy1100MagnetOverflow(h) } } }
function burst(h, n, initiator = null, neighbors = null) { if (!h || h.hp <= 0) return; let amt = Math.min(h.marks, n || h.marks); h.marks -= amt; if (amt) { const adjacent = (neighbors || enemyAdjacent(h).slice()); const side = 1 - ownerOf(h); const level1 = typeof enemy1100TeamHas==='function'&&enemy1100TeamHas(side); const perMark = level1 ? 20 + (typeof enemy1100Has==='function'&&enemy1100Has(side,1101)?10:0) + (typeof enemy1100Alive==='function'&&enemy1100Alive(side,1110)?10:0) : 10 + ((typeof hasField==='function'&&hasField(side,1001))?5:0) + ((typeof hasField==='function'&&hasField(side,1010))?5:0); const adelFlat = level1 && typeof enemy1100Alive==='function' && enemy1100Alive(side,1119) && typeof enemy1100Debilitated==='function' && enemy1100Debilitated(h) ? 10 : 0; log(`⚡ ${h.name}の磁気波動${amt}枚が炸裂`); directDamage(null,h,perMark*amt+adelFlat,'磁気波動の炸裂',false); if(typeof enemy1100MagnetBurst==='function')enemy1100MagnetBurst(h,amt,initiator,adjacent); if (typeof sourceOnMagnet === 'function') sourceOnMagnet(h, 'burst', initiator, adjacent) } }
function ailment(h, kind, sourceUid = null) { if (!h || h.hp <= 0 || effectImmuneBlock(h)) return; if (kind === 'burn' || kind === 'poison') { h[kind]++; log(`状態異常：${h.name}に${kind === 'burn' ? 'やけど' : 'どく'} ${h[kind]}`) } else if (kind === 'charm') { const sources = h.charmSources || (h.charmSources = []); if (sourceUid && sources.includes(sourceUid)) { log(`状態異常：${h.name}はすでに同じキャラクターからみりょうを受けている（重ね掛け不可）`) } else { if (sourceUid) sources.push(sourceUid); h.charm = 1; log(`状態異常：${h.name}にみりょう`) } } else if (kind === 'confusion') { h.confusion = 3; h.confusionStacks = Math.min(2, (h.confusionStacks || 0) + 1); log(`状態異常：${h.name}にこんらん ${h.confusionStacks}重ね（3ターン）`) } else { h[kind] = Math.max(h[kind], 2); log(`状態異常：${h.name}にねむり`) } notifyDebuff(h) }
function noteSleepCleared(h) { if (h && baseCardId(h) === 101 && game) h.sleepClearedTurn = game.turn }
function cure(h) { if (effectImmuneBlock(h)) return false; for (let k of ['sleep', 'burn', 'poison', 'confusion', 'charm']) if (h[k] > 0) { if (k === 'confusion') { h.confusionStacks = Math.max(0, (h.confusionStacks || 1) - 1); if (!h.confusionStacks) h.confusion = 0 } else if (k === 'sleep') { h[k] = 0; noteSleepCleared(h) } else h[k] -= 1; if (k === 'charm' && h.charm <= 0) h.charmSources = []; log(`治療：${h.name}の状態異常を1つ解除`); return true } return false }
function nextShield(h, n) { if (effectImmuneBlock(h)) return; h.nextIn.push(n) }
function extraAttack(h, n, untilTurn) { if (effectImmuneBlock(h)) return; h.nextOut.push(untilTurn == null ? n : { n, until: untilTurn }) }
function wasAttacked(h) { return (h.flags.attackedTurn || 0) === game.turn }
function flagged(h, k) { return h.flags[k] === game.turn }
function claim(h, k) { if (flagged(h, k)) return false; h.flags[k] = game.turn; return true }
function useLimitFromText(text) { let s = String(text || ''); if (/1ターンに1回|1ターンにつき1回|各ターンに1回/.test(s) && !/バトル中|1バトル|ゲーム中/.test(s)) return null; let m = s.match(/1バトルにつき最大\s*(\d+)\s*(?:こ|個|回)まで/); if (m) return Math.max(1, Number(m[1])); m = s.match(/バトル中(?:に)?(\d+)回まで(?:しか使えない)?/); if (m) return Math.max(1, Number(m[1])); m = s.match(/プレイ中に(\d+)回まで/); if (m) return Math.max(1, Number(m[1])); if (/バトル中(?:に)?1(?:回|度)|1バトル(?:につき)?1回|ゲーム中(?:に)?1回|1回しか使えない|一度しか使えない|1回だけ|1度だけ/.test(s)) return 1; return null }
function skillUseLimit(skill) { return useLimitFromText(skill?.desc) }
function skillExhausted(h, skill, index) { if ((h.lostSkills || []).includes(index)) return true; if ((h.skillCooldownUntil?.[index] || 0) >= (game?.turn || 0)) return true; if (skill?.name === 'なかよくなる' && (h.copiedSkills || []).filter(x => !x.momoExtra).length >= 2) return true; let limit = skillUseLimit(skill); return limit !== null && Number(h.usedSkills?.[index] || 0) >= limit }
function traitUseLimit(h) { return useLimitFromText(HERO_MAP[h.id]?.trait) }
function traitExhausted(h) { let limit = traitUseLimit(h); return limit !== null && Number(h.traitUses || 0) >= limit }
// 「さて―」（No.9こはく、手順6宣言）: 宣言ステップで敵1人を指定し、そのターン
// その敵がとくせいを発動しようとしたら既存封印の範囲（手動発動・行動時・攻撃後）
// で防ぐ。1回でも防いだら40ダメージは不発。防がなければターン終了時に指定敵の
// 左隣（いなければ右隣、どちらもいなければ不発）へ40ダメージ。秘匿は再現せず
// 指定は表示する。対人戦（local）は秘匿が成立するため手動裁定のまま。
function sateSealed(h) { return !!h && !!game && h.sateMark?.turn === game.turn }
function setSateMark(caster, target) {
  const prev = target.sateMark?.turn === game.turn ? target.sateMark : null;
  target.sateMark = { turn: game.turn, casterUid: caster.uid, blocked: !!prev?.blocked };
  log(`「さて―」：${target.name}を指定した。このターン、${target.name}がとくせいを発動しようとすると防がれ、発動しなければターン終了時に左隣（いなければ右隣）へ40ダメージ`);
}
function sateBlocksTrait(h) {
  if (!sateSealed(h)) return false;
  if (!h.sateMark.blocked) { h.sateMark.blocked = true; log(`「さて―」：${h.name}のとくせい「${traitNameOf(h)}」の発動を防いだ（40ダメージは不発）`); }
  return true;
}
async function resolveSateMarks() {
  if (!game) return;
  for (const p of game.players) for (const h of p.team.slice()) {
    if (h.sateMark?.turn !== game.turn) continue;
    const mark = h.sateMark; h.sateMark = null;
    if (mark.blocked) continue;
    if (h.hp <= 0) { log(`「さて―」：指定した${h.name}が倒れているため40ダメージは不発`); continue; }
    const slots = fieldSlots(ownerOf(h)), i = slots.findIndex(x => x && x.uid === h.uid);
    if (i < 0) { log(`「さて―」：指定した${h.name}がフィールドにいないため40ダメージは不発`); continue; }
    const left = i > 0 ? slots[i - 1] : null, victim = left || slots[i + 1] || null;
    if (!victim) { log(`「さて―」：${h.name}の隣にキャラクターがいないため40ダメージは不発`); continue; }
    const caster = unitByUid(mark.casterUid);
    log(`「さて―」：${h.name}はとくせいを発動しなかったため、${left ? '左隣' : '右隣'}の${victim.name}に40ダメージ`);
    await damage(caster || h, victim, 40, 0, { name: '「さて―」' });
    if (game.phase === 'ended') return;
  }
}
function selectableTraitIgnoringSate(h) { let t = String(HERO_MAP[h.id]?.trait || ''); return !h?.variableBanTrait && /このとくせいを発動する際には|この特性を発動する際には|とくせいを発動する際には|発動するか選択する|発動するかを選択する/.test(t) && !/仲間が敵から受けた攻撃/.test(t) }
function selectableTrait(h) { return selectableTraitIgnoringSate(h) && !sateSealed(h) }
function selectableTraitAtAction(h) { return selectableTrait(h) && !/ターン開始時/.test(String(HERO_MAP[h.id]?.trait || '')) }
function declareUntargetable(h) { return !!h && !!game && h.declareUntargetableTurn === game.turn }
function activeTaunts(side) { return game.players[1 - side].team.filter(x => x.tauntTurn === game.turn && !declareUntargetable(x)) }
// かかえこみ（72カンナ）原文:「次に攻撃する敵のキャラクターはこのキャラクターしか
// 攻撃できなくする。さらに、このキャラクターのぼうぎょ+10。」
// 次に攻撃した敵1人のその攻撃行動だけを吸い、ぼうぎょ+10は吸収が終わるまで。
// 吸収は翌ターン終了まで有効（それまでに敵が攻撃しなければ失効）。
// 使用者が倒れた・場を離れた場合は即座に解除し、死体へは吸わない。
function clearKakaekomi(h, reason) {
  if (!h?.kakaekomi) return;
  h.kakaekomi = null;
  h.buffs = h.buffs.filter(b => !b.kakaekomiBuff);
  if (reason) log(`かかえこみ：${h.name}の吸収は${reason}`);
}
function activeKakaekomi(attackerSide) {
  const side = 1 - attackerSide;
  for (const h of game.players[side].team) {
    if (!h.kakaekomi) continue;
    if (h.hp <= 0 || !isOnField(h)) { clearKakaekomi(h, '使用者が場にいないため解除された'); continue; }
    if (declareUntargetable(h)) continue; // 攻撃対象外の間は吸収しない（解除はしない）
    if (game.turn > h.kakaekomi.untilTurn) { clearKakaekomi(h, '敵が攻撃しないまま失効した'); continue; }
    return h;
  }
  return null;
}
// ===== 人／人でない内部タグ（2026-12-18） =====
// 根拠は TCG__1.docx の用語定義:「人であるキャラクターとは、キャラクターの
// 紹介文にジェンダーを示す表現（女の子・少女・お姉さん・女性・娘・男の子・
// 少年・お兄さん・青年・息子）や、特質・職業を示す表現（ちびっこ・迷い子・
// メモ魔等）が記されているキャラクター、もしくは客観的に考えてホモ・サピエンス
// であると明白なキャラクター」。人でない＝人でないもの。
// 紹介文で種族自体が人でないと明示されるもの（九尾の狐の男の子等）は、
// ジェンダー表現があっても人でないとして扱う。判定一覧と根拠は
// ~/workspace/tcg-opt/human-tag-20261218.md。1000〜1035・1100〜1135・
// 1200〜1235番台は全員ジェンダー／職業表現があり人。カスタムカードは
// 判定材料がないため暫定で人として扱う。タグは内部用で画面表示しない。
const NON_HUMAN_IDS = new Set([2, 5, 10, 14, 28, 35, 36, 49, 52, 54, 55, 57, 58, 63, 68, 69, 70, 76, 97, 98]);
function isNonHuman(h) { return !!h && NON_HUMAN_IDS.has(baseCardId(h)) }
// ===== 身代わり・対象固定（群2、2026-12-18） =====
// みんなのためなら（27/66）・しつじのつとめ（38）・どろぬま（8）。
// かかえこみと同じく次の敵1人の攻撃行動1回分を吸い（どろぬまは固定された
// 敵の攻撃を翌ターン終了まで対象固定）、翌ターン終了で失効する。
// みがわり死体吸収はユーザー確認済みの仕様（2026-12-18）のため、
// 身代わり使用者・固定対象が死亡した後も吸収は続く（攻撃は死体に強制され
// 無効化される）。ベンチにいても吸収する（みがわりの作法に合わせる）。
// 攻撃対象外（かくれんぼ後手／シータ）の間は吸収しない（かかえこみと同じ）。
function activeGuardBody(attacker, target) {
  const side = ownerOf(target);
  for (const h of game.players[side].team) {
    const g = h.guardBody;
    if (!g || game.turn > g.untilTurn) continue;
    if (h.uid === target.uid) continue;
    if (declareUntargetable(h)) continue;
    if (g.attackerUid && g.attackerUid !== attacker.uid) continue;
    if (g.kind === 'shitsuji') {
      if (g.protectUid !== target.uid) continue;
      if (!(target.hp <= target.maxHp * 0.2)) continue;
    }
    return h;
  }
  return null;
}
function forceTauntTarget(src, target, opts = {}) {
  if (!src || !target || !game || ownerOf(target) === ownerOf(src)) return target;
  if (game._directNoRedirect) return target;
  let forced = activeTaunts(ownerOf(src));
  if (forced.length) {
    if (forced.some(x => x.uid === target.uid)) return target;
    let picked = forced.length === 1 ? forced[0] : forced[rand(forced.length)];
    log(`みがわり：${picked.name}が敵の攻撃対象を引き受けた`); return picked;
  }
  if (opts.attack) {
    // どろぬま: 固定された敵の攻撃は選んだ味方1人のみに当たる
    const doro = src.doronuma;
    if (doro && game.turn <= doro.untilTurn && doro.targetUid !== target.uid) {
      const fixed = unitByUid(doro.targetUid);
      if (fixed && !declareUntargetable(fixed)) { log(`どろぬま：${src.name}の攻撃は${fixed.name}に引き寄せられた`); target = fixed; }
    }
    // みんなのためなら／しつじのつとめ: 次の敵1人の攻撃行動1回分を身代わり
    const guard = activeGuardBody(src, target);
    if (guard) {
      if (!guard.guardBody.attackerUid) guard.guardBody.attackerUid = src.uid;
      log(`${guard.guardBody.kind === 'shitsuji' ? 'しつじのつとめ' : 'みんなのためなら'}：${guard.name}が${target.name}への攻撃を身代わりした`);
      return guard;
    }
  }
  if (opts.kakaekomi !== false) {
    const absorber = activeKakaekomi(ownerOf(src));
    if (absorber && absorber.uid !== target.uid) {
      if (!absorber.kakaekomi.attackerUid) absorber.kakaekomi.attackerUid = src.uid;
      if (absorber.kakaekomi.attackerUid === src.uid) { log(`かかえこみ：${absorber.name}が${src.name}の攻撃を引き受けた`); return absorber; }
    } else if (absorber && absorber.uid === target.uid && !absorber.kakaekomi.attackerUid) {
      absorber.kakaekomi.attackerUid = src.uid;
    }
  }
  return target;
}
// からっかぜ／マジックミラーの反撃ダメージは、みがわり等で逸れず直接届く
function directNoRedirectDamage(attacker, target, amount, reason) {
  game._directNoRedirect = (game._directNoRedirect || 0) + 1;
  try { return directDamage(attacker, target, amount, reason, false); }
  finally { game._directNoRedirect--; }
}
// 攻撃ダメージ確定後の跳ね返し（からっかぜ）と反射（マジックミラー）。
// 戻り値は対象が実際に受けるダメージ。最低10保証分も跳ね返しの対象。
// 甲冑・結界・シールド等で完全無効化された（0になった）攻撃では消費しない。
function applyReflectMirror(attacker, target, amount) {
  if (!(amount > 0) || !attacker || ownerOf(attacker) === ownerOf(target)) return amount;
  if (target.reflectNext && game.turn <= target.reflectNext.untilTurn) {
    target.reflectNext = null;
    log(`からっかぜ：${target.name}が${attacker.name}の攻撃をそのまま跳ね返した（${amount}ダメージ）`);
    directNoRedirectDamage(target, attacker, amount, 'からっかぜ');
    return 0;
  }
  if (target.magicMirror && game.turn <= target.magicMirror.untilTurn) {
    const mirrorTarget = unitByUid(target.magicMirror.targetUid);
    target.magicMirror = null;
    if (mirrorTarget && mirrorTarget.hp > 0) {
      const reflected = amount + stat(target, 'attack');
      log(`マジックミラー：${target.name}が受けたダメージ${amount}+こうげき${stat(target, 'attack')}=${reflected}を${mirrorTarget.name}に与えた`);
      directNoRedirectDamage(target, mirrorTarget, reflected, 'マジックミラー');
    } else log('マジックミラー：指定した敵がいないため不発');
  }
  return amount;
}
function validEnemyTarget(side, target) { let forced = activeTaunts(side); return !forced.length || forced.some(x => x.uid === target.uid) }
function tryRedirect(src, target, options = {}) { if (options.normal) return target; let side = ownerOf(target); for (let body of field(side)) { if (body.uid === target.uid) continue; let chance = 0; if (baseCardId(body) === 1009) chance = .3; else if (baseCardId(body) === 1109 || body.id === 1209) chance = .5; else if (HERO_MAP[body.id]?.traitName === 'せいかん') chance = .25; let redirect; if(body.id===1209){if(src.c2VanessaTauntCheckedTurn!==game.turn){src.c2VanessaTauntCheckedTurn=game.turn;src.c2VanessaTauntTargetUid=luckRoll(body,chance)?body.uid:null;}redirect=src.c2VanessaTauntTargetUid===body.uid;}else redirect=((baseCardId(body)===1109||baseCardId(body)===1009)&&luckRoll(body,chance))||(HERO_MAP[body.id]?.traitName==='せいかん'&&luckRoll(body,chance))||(baseCardId(body)!==1109&&baseCardId(body)!==1009&&HERO_MAP[body.id]?.traitName!=='せいかん'&&claim(body,'redirect')&&luckRoll(body,chance)); if (chance && redirect) { log(`防御：${body.name}が${target.name}への攻撃を引き受けた`); return body } } return target }
function rawAttackBonus(actor, target, side) {
  let b = 0;
  const actorTrait = traitNameOf(actor), allies = field(side);
  if (actorTrait === 'ほのおのとうし' && actor.lastAttackedTurn === game.turn - 1) b += 10;
  for (let h of allies) {
    const tn = HERO_MAP[h.id]?.traitName || ''; if (tn === 'ふくつのしれいとう' && h.hp > 0 && h.hp <= h.maxHp / 2) b += 10; if (tn === 'たよれるしれいとう' && h.hp > h.maxHp / 2) b += 10
  }
  b -= actor.burn * 10;
  if (actor.nextOut.length) { const x = actor.nextOut.shift(); b += typeof x === 'number' ? x : x.n }
  if (typeof sourceAttackBonus === 'function') b += sourceAttackBonus(actor, target, side) || 0; if(typeof enemy1100RawAttackBonus==='function')b+=enemy1100RawAttackBonus(actor);
  if (allies.some(x => traitNameOf(x) === 'ファーストペンギン')) { let maxSpeed = -Infinity; for (const y of allies) { const sp = stat(y, 'speed'); if (sp > maxSpeed) maxSpeed = sp } if (allies.some(x => traitNameOf(x) === 'ファーストペンギン' && stat(x, 'speed') >= maxSpeed)) b += 10 }
  if (target && actorTrait === 'せんりがん') { let lowest; for (const x of field(1 - side)) if (!lowest || stat(x, 'defense') < stat(lowest, 'defense')) lowest = x; if (lowest?.uid === target.uid) b += 10 }
  if (target && traitNameOf(actor) === 'どうぞう' && (game.lastSkillSpecial || []).includes('やみ')) b += 10;
  if (target && allies.some(x => traitNameOf(x) === 'こちふかば') && (game.currentSkillSpecial || []).includes('葉っぱ')) b += 10;
  if (target && traitNameOf(actor) === 'かぜのり' && (game.lastSkillSpecial || []).includes('風')) b += 10;
  if (target && traitNameOf(actor) === 'もえさし' && (game.lastSkillSpecial || []).includes('ほのお')) b += 10;
  if (target && traitNameOf(actor) === '山ぐらし' && (game.lastSkillSpecial || []).includes('葉っぱ')) b += 10;
  if (target && traitNameOf(actor) === 'かわながれ' && (game.lastSkillSpecial || []).includes('水')) b += 10;
  if (target && traitNameOf(actor) === 'はんしゃきょう' && (game.lastSkillSpecial || []).includes('ひかり')) b += 10;
  if (target && traitNameOf(actor) === '穴あけパンチ') { const foes = field(1 - side), idx = foes.findIndex(x => x.uid === target.uid); if (idx === 0 || idx === foes.length - 1) b += 10 }
  if (target && traitNameOf(actor) === 'ホチキス') { const own = game.players[side].field.indexOf(actor.uid), opp = game.players[1 - side].field.indexOf(target.uid); if (own === opp) b += 10 }
  if (target && traitNameOf(actor) === 'エイプリルフール' && !actor.wasInFieldPreviousTurn && actor.enteredTurn === game.turn) b += stat(target, 'attack') - stat(actor, 'attack');
  if (target && traitNameOf(actor) === 'タレビン' && (game.lastSkillSpecial || []).includes('水') && (game.currentSkillSpecial || []).includes('水')) b += 10;
  return b
}
function queueDeathTrait(h) { let c = HERO_MAP[h.id]; if (!c || c.traitName === 'ここにおいで' || !(/死んだとき|HPが0以下になったとき/.test(c.trait || ''))) return; if (!game.pendingDeathTraits) game.pendingDeathTraits = []; game.pendingDeathTraits.push({ actorUid: h.uid, skillName: '死亡時とくせい：' + c.traitName, description: c.trait, targetUid: game.players[ownerOf(h)].team.find(x => x.hp > 0)?.uid || game.players[1 - ownerOf(h)].team.find(x => x.hp > 0)?.uid || null, consumeAction: false, deathTrigger: true }); log(`死亡時効果：${h.name}「${c.traitName}」の処理待ち`) }
function triggerDeathTrait(h) { if (h.deathProcessed) return; h.deathProcessed = true; let c = HERO_MAP[h.id]; if (!c) return; if (c.traitName === 'やみへのさそい') { let side = ownerOf(h), names = new Set((c.skills || []).map(x => x.name)); let targets = field(1 - side).filter(x => x.hp > 0 && (HERO_MAP[x.id]?.skills || []).some(sk => names.has(sk.name))); if (targets.length) { let target = targets[rand(targets.length)]; log(`死亡時効果：${h.name}「やみへのさそい」→ 共通の技を持つ${target.name}を道連れにする`); updateHp(target, -target.hp) } else log(`死亡時効果：${h.name}「やみへのさそい」対象なし`); return } queueDeathTrait(h) }
function updateHp(h, val) { if (!h || !game) return; let wasAlive = h.hp > 0, oldHp = h.hp; if (val < 0 && wasAlive && h.exceedConvertTurn === game.turn) { const prevented = -val; h.exceedConvertDamage = Number(h.exceedConvertDamage || 0) + prevented; const before = h.hp; h.hp = Math.min(h.maxHp, h.hp + prevented); log('吸転換（コンバート）：' + h.name + 'が' + prevented + 'ダメージを無効化し、HPを' + (h.hp - before) + '回復'); return } h.hp = Math.max(0, Math.min(h.maxHp, h.hp + val)); if (val < 0 && wasAlive) { h.damageTakenThisTurn = (h.damageTakenThisTurn || 0) + Math.min(oldHp, -val); const trait = HERO_MAP[h.id]?.traitName; if (trait === 'ふくつのこころ' && !h.fukutsuUsed && h.turnStartHp > 0 && h.hp < h.turnStartHp / 2) { h.fukutsuUsed = true; const recovery = Math.floor((h.damageTakenThisTurn || 0) / 2); if (recovery > 0) { const before = h.hp; h.hp = Math.min(h.maxHp, h.hp + recovery); log(`とくせい：${h.name}「ふくつのこころ」HP ${before} → ${h.hp}（このターンの被ダメージの半分を回復）`) } } } if (val < 0 && wasAlive && game && !game._charmReflect) { const dealt = oldHp - h.hp; if (dealt > 0) { const victims = allUnits().filter(x => x.hp > 0 && x.uid !== h.uid && x.charm > 0 && (x.charmSources || []).includes(h.uid)); if (victims.length) { game._charmReflect = true; for (const x of victims) { const half = dealt / 2, base = Math.floor(half / 10) * 10, frac = half - base, reflected = dealt <= 10 ? dealt : base + (frac <= 2 ? 0 : frac <= 7 ? 5 : 10); if (reflected > 0) directDamage(null, x, reflected, `みりょう：${h.name}が受けたダメージの反射`, false) } game._charmReflect = false } } }
 if (val < 0 && wasAlive) h.flags.lastHitTurn=game.turn; if (wasAlive && h.hp === 0) { const rika = game.players[ownerOf(h)].team.find(x => x.uid !== h.uid && x.hp > 0 && traitNameOf(x) === 'ここにおいで' && !x.kokoUsed && !field(ownerOf(h)).some(y => y.uid === x.uid)); if (rika) { rika.kokoUsed = true; h.hp = 20; h.baseD += 20; log(`とくせい：${rika.name}「ここにおいで」→ ${h.name}のHPとぼうぎょをそれぞれ+20（HP 0→20、ぼうぎょ基礎値+20）`); } else { removeFromField(h); log(`退場：${h.name}が墓場へ`); triggerDeathTrait(h) } } }
// かがりび（No.51かがり）／てらす（No.62ミルラ）:
// 「2ターンの間、やみカードを使用する敵の技が全てダメージ-10」。
// 持続は既存「Nターンの間」型（ゆきげしょう等）と同じく当ターン含む2ターン
// （game.darkSkillDamageReduceUntil[守る側] = 発動ターン+1 まで）。
// 重ねがけは累積せず持続の更新のみ（ゆきげしょうの Math.max と同じ作法）。
// 判定は発動中技の special に「やみ」を含み、かつダメージの発生源がその技の
// 使用者自身であること。通常攻撃・とくせい・継続ダメージ・HP直接減少は対象外。
function darkSkillDamageReduce(actor, target, amount) {
  if (!actor || !target || !(amount > 0)) return amount;
  if (ownerOf(actor) === ownerOf(target)) return amount;
  if (!(game.currentSkillSpecial || []).includes('やみ')) return amount;
  if (game.currentSkillActorUid && game.currentSkillActorUid !== actor.uid) return amount;
  if ((game.darkSkillDamageReduceUntil?.[ownerOf(target)] || 0) < game.turn) return amount;
  const reduced = Math.max(0, amount - 10);
  log(`かがりび／てらす：やみカードを使用する技のダメージ-10（${amount}→${reduced}）`);
  return reduced;
}
// くもがくれ（No.94リカ）:「次のターンにこのキャラクターが受ける攻撃の
// 成功率を、それぞれもとの50%にする」。攻撃ごとに50%で無効化し、最低10
// 保証も残らない。確定ダメージ技も対象、継続ダメージ・とくせい由来・
// 「HP-◯」は対象外。みがわり等で吸われた攻撃（本来の対象でない）には
// 判定しない。付随する状態異常は防がない。攻撃側にイカサマ／こううんの
// めがみが効いている場合は攻撃の成功扱いで無効化しない。
function kumogakureMiss(attacker, target) {
  if (!attacker || !target || ownerOf(attacker) === ownerOf(target)) return false;
  if (target.kumogakureTurn !== game.turn) return false;
  const taunts = activeTaunts(ownerOf(attacker));
  if (taunts.length && !taunts.some(x => x.uid === target.uid)) return false; // みがわりに吸われる攻撃は判定しない
  if (luckActive(ownerOf(attacker))) { log(`くもがくれ：${attacker.name}の攻撃はイカサマ／こううんのめがみで成功扱いのため無効化されない`); return false }
  if (roll(.5)) { log(`くもがくれ：${attacker.name}の攻撃は命中した（成功率50%）`); return false }
  log(`くもがくれ：${target.name}への攻撃は成功率50%判定で外れた`);
  return true;
}
function directDamage(attacker, target, amount, reason = '確定ダメージ', isAttack = false) {
  if (!target || target.hp <= 0) return 0;
  if (isAttack && attacker && ownerOf(attacker) !== ownerOf(target) && declareUntargetable(target)) { log(`${target.name}は宣言効果で攻撃対象にならないため「${reason}」を受けない`); return 0 } if (isAttack && kumogakureMiss(attacker, target)) return 0; if (attacker) target = forceTauntTarget(attacker, target, { kakaekomi: !!isAttack, attack: !!isAttack }); if (!target || target.hp <= 0) return 0; let dmg = amount; if(typeof challenge2FixedDamageBonus==='function')dmg=challenge2FixedDamageBonus(attacker,target,dmg,reason); if(dmg>0&&(target.skillDamageReduceUntil||-1)>=game.turn){dmg=Math.max(0,dmg-10);if(typeof enemy1100DefenseTrigger==='function')enemy1100DefenseTrigger(ownerOf(target));}
  if (isAttack && attacker && ownerOf(attacker) !== ownerOf(target)) { dmg += (target.vulnerableBonus || 0) + consumeNextAllyBonus(attacker) - (attacker.attackDamagePenalty || 0); dmg = Math.max(0, dmg) }
  if (isAttack) { dmg = applyDefencesSync(attacker, target, dmg, reason); dmg = darkSkillDamageReduce(attacker, target, dmg); dmg = applyReflectMirror(attacker, target, dmg) }
  dmg = Math.max(0, dmg); if (dmg) { let hp = target.hp; const adjacentSnapshot=typeof enemyAdjacent==='function'?enemyAdjacent(target).slice():[]; updateHp(target, -dmg); if(!attacker||ownerOf(attacker)!==ownerOf(target))target.lastHitTurn=game.turn; log(`${reason}：${target.name}に${dmg}ダメージ（${hp}→${target.hp}）`); if (isAttack && target.sleep && dmg > 0 && target.hp > 0) { target.sleep = 0; noteSleepCleared(target); log(`${target.name}のねむりが解除された`) } if(typeof enemy1100OnDirectDamage==='function')enemy1100OnDirectDamage(target,dmg,reason,adjacentSnapshot); if(typeof challenge2OnDirectDamage==='function')challenge2OnDirectDamage(target,dmg,reason,adjacentSnapshot) } if (!waiting && !game.pendingDeathTraits?.length) checkVictory(); return dmg
}
function applyDefencesSync(attacker, target, damage, reason) { const hostile = attacker && ownerOf(attacker) !== ownerOf(target); if (hostile && isNonHuman(attacker) && game.nonHumanGuardTurn?.[ownerOf(target)] === game.turn) { log(`ヒトじゃないからわかること：人でない${attacker.name}の攻撃を防いだ`); return 0 } if (hostile && target.immuneTurn === game.turn) { log(`${target.name}は敵の攻撃を受けない状態のため「${reason}」を無効化`); if(typeof enemy1100DefenseTrigger==='function')enemy1100DefenseTrigger(ownerOf(target)); if(typeof challenge2DefenseTrigger==='function')challenge2DefenseTrigger(ownerOf(target)); return 0 } if (hostile && target.shieldTurn === game.turn) { log(`${target.name}は「まほうの甲冑」で無効化`); if(typeof enemy1100DefenseTrigger==='function')enemy1100DefenseTrigger(ownerOf(target)); if(typeof challenge2DefenseTrigger==='function')challenge2DefenseTrigger(ownerOf(target)); return 0 } if ((target.nextCommercialBarrier || 0) > 0) { target.nextCommercialBarrier--; if ((game.currentSkillSpecial || []).includes('やみ')) { damage = Math.ceil(damage / 2); if(typeof enemy1100DefenseTrigger==='function')enemy1100DefenseTrigger(ownerOf(target)); if(typeof challenge2DefenseTrigger==='function')challenge2DefenseTrigger(ownerOf(target)); log(`市販結界装置：${target.name}へのやみカード攻撃を半減（${damage}ダメージ）`) } else { log(`市販結界装置：${target.name}への次の攻撃を防いだ`); if(typeof enemy1100DefenseTrigger==='function')enemy1100DefenseTrigger(ownerOf(target)); if(typeof challenge2DefenseTrigger==='function')challenge2DefenseTrigger(ownerOf(target)); return 0 } } if (hostile && (target.nextBarrierHostile || 0) > 0) { target.nextBarrierHostile--; log(`防御：${target.name}が敵の攻撃をシールドで無効化`); if(typeof enemy1100DefenseTrigger==='function')enemy1100DefenseTrigger(ownerOf(target)); if(typeof challenge2DefenseTrigger==='function')challenge2DefenseTrigger(ownerOf(target)); return 0 } if ((target.nextBarrier || 0) > 0) { target.nextBarrier--; log(`防御：${target.name}が次の攻撃をシールドで無効化`); if(typeof enemy1100DefenseTrigger==='function')enemy1100DefenseTrigger(ownerOf(target)); if(typeof challenge2DefenseTrigger==='function')challenge2DefenseTrigger(ownerOf(target)); return 0 } if (target.nextHalf > 0) { target.nextHalf--; damage = Math.ceil(damage / 2); if(typeof enemy1100DefenseTrigger==='function')enemy1100DefenseTrigger(ownerOf(target)) } if (target.nextIn.length) { damage = Math.max(0, damage - target.nextIn.shift()); if(typeof enemy1100DefenseTrigger==='function')enemy1100DefenseTrigger(ownerOf(target)) } return damage }
function estimateAttackBonus(actor, target, side) { let next = actor.nextOut.slice(); let value = rawAttackBonus(actor, target, side); actor.nextOut = next; return value }
async function maybeUseLifeline(actor, target, power, bonusTrue, options, side) { if (!actor || !target || ownerOf(actor) === ownerOf(target) || target.shieldTurn === game.turn) return target; let victimSide = ownerOf(target); let candidates = field(victimSide).filter(h => h.uid !== target.uid && HERO_MAP[h.id]?.traitName === 'きせきのきずな' && Number(h.traitUses || 0) === 0 && !traitExhausted(h)); if (!candidates.length) return target; let attackPower = power + estimateAttackBonus(actor, target, side), defensePower = stat(target, 'defense'); let predicted = options.trueOnly ? bonusTrue : (attackPower <= defensePower ? 10 : attackPower - defensePower) + bonusTrue; if (target.immuneTurn === game.turn || (target.nextBarrier || 0) > 0 || (target.nextBarrierHostile || 0) > 0) return target; if ((target.nextCommercialBarrier || 0) > 0) predicted = (game.currentSkillSpecial || []).includes('やみ') ? Math.ceil(predicted / 2) : 0; if (target.nextHalf > 0) predicted = Math.ceil(predicted / 2); if (target.nextIn?.length) predicted = Math.max(0, predicted - target.nextIn[0]); if (predicted <= 0) return target; if (target.hp - predicted > target.maxHp * .1) return target; if (game.mode === 'ai' && victimSide === 1) { let rescue = candidates[0]; rescue.traitUses = 1; log(`とくせい：${rescue.name}「きせきのきずな」で${target.name}への攻撃を引き受けた`); return rescue } return await new Promise(resolve => { sacrificeResolver = resolve; game.pendingSacrifice = { victimUid: target.uid, attackerUid: actor.uid, candidates: candidates.map(h => ({ uid: h.uid, name: h.name })), predicted }; render() }).then(uid => { if (!uid) return target; let rescue = candidates.find(h => h.uid === uid); if (!rescue) return target; rescue.traitUses = 1; log(`とくせい：${rescue.name}「きせきのきずな」で${target.name}への攻撃を引き受けた`); return rescue }) }
async function damage(actor, target, power, bonusTrue = 0, options = {}) {
  if (!target || target.hp <= 0) return 0; let side = ownerOf(actor); let originalTarget = target;
  if (ownerOf(target) !== side && declareUntargetable(target)) { log(`${target.name}は宣言効果で攻撃対象にならないため「${options.name || '攻撃'}」を受けない`); return 0 }
  if (ownerOf(target) !== side) { const forcedTarget = forceTauntTarget(actor, target, { attack: true }); if (forcedTarget !== target) target = forcedTarget; else if (options.redirect !== false) target = tryRedirect(actor, target, options); }
  if (!target || target.hp <= 0) return 0; if (target.uid === originalTarget.uid && kumogakureMiss(actor, target)) return 0; target = await maybeUseLifeline(actor, target, power, bonusTrue, options, side); if (!target || target.hp <= 0) return 0;
  if (ownerOf(actor) !== ownerOf(target) && ((game.currentSkillSpecial || []).includes('やみ') && traitNameOf(target) === 'もんばん' || (game.currentSkillSpecial || []).includes('水') && traitNameOf(target) === '地に足うまってる')) { log(`とくせい：${target.name}が属性カードの攻撃効果を無効化`); return 0 }
  let bonus = rawAttackBonus(actor, target, side);
  // 基本ルール：攻撃威力がぼうぎょ値以下なら、ぼうぎょを無視した確定10ダメージ。
  // 攻撃を完全に防ぐ効果がなければ、数値軽減後も最低10を保証する。
  let defensePower = stat(target, 'defense'); if (!options.trueOnly && target.defenseZeroNextHit && ownerOf(actor) !== ownerOf(target)) { defensePower = 0; target.defenseZeroNextHit = false; log(`しりこだま：${target.name}のぼうぎょが一時的に0になった`) }
  if (!options.trueOnly && traitNameOf(actor) === 'きたかぜこぞう' && luckRoll(actor, .2)) { defensePower -= 20; log(`とくせい：${actor.name}「きたかぜこぞう」で${target.name}のぼうぎょ−20（この攻撃のみ。発動後に元に戻る）`) }
  const attackPower = power + bonus;
  // 連撃（35%×3回）は1回の通常攻撃を3分割したもの。ぼうぎょを各発で全額引くと
  // 賦活醒で攻撃が2倍になっても最低10×3に潰れるため、ぼうぎょは3発で1回分として割る。
  // ただし1発あたり最低10の保証は従来どおり残す。
  const comboHits = options.comboHits > 1 ? options.comboHits : 1;
  const effectiveDefense = comboHits > 1 ? Math.ceil(defensePower / comboHits) : defensePower;
  const minimumHit = !options.trueOnly && !options.ignoreDefense && attackPower - effectiveDefense <= (comboHits > 1 ? 10 : 0);
  let base = options.trueOnly ? 0 : options.ignoreDefense ? attackPower : (minimumHit ? 10 : attackPower - effectiveDefense);
  if (minimumHit) log(comboHits > 1 ? `最低ダメージ保証：${actor.name}の連撃1発の威力${attackPower}（ぼうぎょ${defensePower}を${comboHits}発で分割）→ 確定10ダメージ（完全無効化以外は軽減後も保証）` : `最低ダメージ保証：${actor.name}の攻撃威力${attackPower} ≦ ${target.name}のぼうぎょ${defensePower} → 確定10ダメージ（完全無効化以外は軽減後も保証）`);
  if (typeof sourceExtraTrue === 'function') bonusTrue += sourceExtraTrue(actor, target, side, bonusTrue) || 0;
  let amount = base + bonusTrue; if (options.trueOnly) amount = bonusTrue;
  if (ownerOf(actor) !== ownerOf(target) && (game.currentSkillSpecial || []).includes('ひかり') && (game.lightDamageBonusUntil?.[side] || 0) >= game.turn) { amount += 10; log('ゆきげしょう：ひかりカードの技のダメージ+10'); }
  if (actor.attackHalfThisAction && (game.currentSkillSpecial || []).includes('やみ')) amount = Math.ceil(amount / 2); if(options.fixedDamage&&typeof challenge2FixedDamageBonus==='function')amount=challenge2FixedDamageBonus(actor,target,amount,options.name,false); amount+=(actor.attackDamageBonus||0); if (ownerOf(actor) !== ownerOf(target)) amount += (target.vulnerableBonus || 0) + consumeNextAllyBonus(actor) - (actor.attackDamagePenalty || 0); if(typeof enemy1100AttackBonus==='function')amount+=enemy1100AttackBonus(actor,target); if(typeof challenge2DamageBonus==='function')amount+=challenge2DamageBonus(actor,target,options)||0;
  game.players[side].attacks++;
  // 数値軽減を適用した後、攻撃を完全に防ぐ効果がなければ最低10ダメージを保証する。
  const completelyBlocked = (target.immuneTurn === game.turn || target.shieldTurn === game.turn) && ownerOf(actor) !== ownerOf(target) || (target.nextBarrier || 0) > 0 || (ownerOf(actor) !== ownerOf(target) && (target.nextBarrierHostile || 0) > 0) || (target.nextCommercialBarrier || 0) > 0 || (ownerOf(actor) !== ownerOf(target) && isNonHuman(actor) && game.nonHumanGuardTurn?.[ownerOf(target)] === game.turn);
  amount = applyDefencesSync(actor, target, amount, options.name || '攻撃');
  if (typeof sourceDamageReduce === 'function') amount = sourceDamageReduce(actor, target, amount) || 0;
  if(typeof enemy1100DamageReduce==='function')amount=enemy1100DamageReduce(actor,target,amount); if(typeof challenge2DamageReduce==='function')amount=challenge2DamageReduce(actor,target,amount);
  amount = officialTraitDamageReduce(actor, target, amount, options);
  amount = darkSkillDamageReduce(actor, target, amount);
  if (minimumHit && !completelyBlocked && amount < 10) {
    log(`確定10保証：${target.name}への軽減後ダメージ${amount} → 10（完全無効化以外では残る）`);
    amount = 10;
  }
  amount = applyReflectMirror(actor, target, amount);
  if (target.hp <= 0) return 0;
  let before = target.hp; updateHp(target, -amount); if(ownerOf(actor)!==ownerOf(target))target.lastHitTurn=game.turn;
  log(`${actor.name}「${options.name || '攻撃'}」→ ${target.name}：${amount}ダメージ（${before}→${target.hp}）`);
  if (target.sleep && amount > 0) { target.sleep = 0; noteSleepCleared(target); log(`${target.name}のねむりが解除された`) }
  if (amount > 0) {
    target.flags.attackedTurn = game.turn; target.lastAttackedTurn = game.turn;
    if (typeof sourceOnHit === 'function') sourceOnHit(actor, target, amount, options);
    if(typeof enemy1100OnHit==='function')enemy1100OnHit(actor,target,amount,options); if(typeof challenge2OnHit==='function')challenge2OnHit(actor,target,amount,options);
    officialTraitOnHit(actor, target, amount, options);
    // 攻撃から派生する被弾・反撃を処理（追撃が反撃を再誘発しない）
    if (target.flags.counterReady) { target.flags.counterReady = false; counter(target, actor, 20, '反撃の準備') }
  }
  // 多段追撃の実行（ここでのダメージは攻撃回数に含めない）

  if (options.normal && typeof sourceAfterNormal === 'function') await sourceAfterNormal(actor, target);
  if(options.normal && typeof enemy1100AfterNormal==='function')await enemy1100AfterNormal(actor,target); if(options.normal&&typeof challenge2AfterNormal==='function')await challenge2AfterNormal(actor,target);
  if (typeof sourceAfterAttack === 'function') sourceAfterAttack(actor, target, amount, options); if(typeof enemy1100AfterAttack==='function')enemy1100AfterAttack(actor,target,amount,options); if(typeof challenge2AfterAttack==='function')challenge2AfterAttack(actor,target,amount,options); officialTraitAfterAttack(actor, target, options);
  if (target.hp === 0 || originalTarget.hp === 0) checkVictory();
  return amount;
}
function counter(h, enemy, amount, name) {
  if (!enemy || enemy.hp <= 0) return; let dmg = amount + ((typeof hasField === 'function' && hasField(ownerOf(h), 1010)) ? 5 : 0); game.counterThisTurn[ownerOf(h)]++;
  log(`反撃：${h.name}「${name}」`); directDamage(h, enemy, dmg, name, false)
}
function frontSkillCost(side, skill) { let p = game.players[side]; return Math.max(0, skill.cost + (p.mpMod || 0)) }
// ===== 手動裁定C群4「コスト変更系」（2026-12-18） =====
// タイムセール（No.84てんちょー）:「このターン、味方キャラクターが発動する
// 技の必要MPを-1する」。既存の players[side].mpMod（流れる魔力-1／
// 止められた魔力+1／オルガ割引と共通）へ加算する。下限0MPは frontSkillCost
// が保証。mpMod はターン開始（dropRoundFlags）で0に戻るため、宣言ステップ
// （行動前）や翌ターンには効かず、行動済みの味方にも遡らない。コピー技・
// かいとり（コスト+2）・アンコール等の再発動の支払いにも同じ判定が効く
// （流れる魔力の既存挙動と同じ）。補助カード・超過機構はMP支払いがないため
// 対象外。超排撃の2回目解決は支払いなしだが効果は2回分（mpMod-2）になる。
// きょうふう（No.29カンタ／No.57フータ）: 原文（TCG__1.docx）は
// 「3ターンの間、ほのおカードを使用する敵の攻撃で必要なほのおカードの
// 枚数を2にする」（データdescの「3ターンの間」欠落を原文に合わせて修正）。
// 持続は既存「Nターンの間」作法どおり当ターン含む3ターン
// （game.kyoufuUntilTurn[影響を受ける側] = 発動ターン+2 まで）。重ねがけは
// 2枚のままで持続の更新のみ。対象はほのおを含む攻撃技（isAttackSkill判定。
// 攻撃不可封印と同じ精度）のみで、非攻撃ほのお技（かがりび等）・りようほう
// （手札のほのおカード使用は攻撃ではない）・通常攻撃は対象外。もとから
// ほのお2枚以上要求する技は据え置き（減らさない）。宣言技・コピー技・
// かいとり支払いも getPayment 経由で同じ判定になる。
// さかさづり（No.43テル）:「フィールド上の味方キャラクターは、その各々が
// 次に行動するとき、水カードを規定枚数-1枚で使用できる」。使用時点で
// フィールド上の味方各々にフラグを付け（ベンチ・後から出場した味方は対象外）、
// そのキャラクターの次の行動（翌ターンの宣言ステップ含む）で水技を支払う
// ときに水要求を1枚減らす（下限0枚）。getPayment は判定専用で何度も呼ばれる
// ため消費は支払い確定時（actSkill／applyDeclaration／かいとり）に行い、
// 水技を使わずに行動を終えた場合（通常攻撃・非水技・パス・行動不能スキップ）
// は失効する。発動者自身の割引は発動した行動の終了では失効せず、次の行動まで
// 残る。重ねがけは各々1回分のまま（-2枚にならない）。アンコール等の再発動は
// 支払いがないため割引の消費はなく、その行動の終了で失効する。りようほうで
// 水カードを選ぶのは技コストではないため対象外。
function kyoufuActive(side) { return !!game && (game.kyoufuUntilTurn?.[side] || 0) >= game.turn }
function sakasazuriActive(actor) { return !!actor?.sakasazuriNextAction }
// 実効の属性カード要求（重複あり）。フラグ未成立時は skill.special そのまま。
function skillSpecialRequirements(side, skill, actor = null) {
  const req = [...(skill?.special || [])];
  if (kyoufuActive(side) && req.includes('ほのお') && req.filter(x => x === 'ほのお').length < 2 && isAttackSkill(skill)) req.push('ほのお');
  if (sakasazuriActive(actor) && req.includes('水')) req.splice(req.indexOf('水'), 1);
  return req;
}
// 実効コスト表示（MPは mpMod 反映後、属性は増減反映後）。
function effectiveSkillCostText(side, skill, actor = null) {
  const req = skillSpecialRequirements(side, skill, actor);
  const counts = new Map();
  for (const sp of req) counts.set(sp, (counts.get(sp) || 0) + 1);
  const parts = [...counts].map(([sp, n]) => String(sp).replace(/カード$/, '') + 'カード' + (n > 1 ? '×' + n : ''));
  return `${frontSkillCost(side, skill)}MP${parts.length ? ' + ' + parts.join(' + ') : ''}`;
}
// さかさづり割引の消費（支払い確定時のみ呼ぶ）。
function consumeSakasazuri(actor, skill) {
  if (!sakasazuriActive(actor) || !(skill?.special || []).includes('水')) return;
  actor.sakasazuriNextAction = null;
  log(`さかさづり：${actor.name}は水カードを規定枚数-1枚で使用した`);
}
// さかさづり割引の失効（水技を使わずに次の行動を終えた／行動できなかった）。
function expireSakasazuri(actor) {
  if (!sakasazuriActive(actor)) return;
  actor.sakasazuriNextAction = null;
  log(`さかさづり：${actor.name}は水技を使わずに行動を終えたため割引は失効した`);
}
function getPayment(side, skill, actor = null) {
  let hand = game.players[side].hand, usedSpecial = [], usedSet = new Set(); if (skill?.name === 'りようほう' && !hand.length) return null; for (let sp of skillSpecialRequirements(side, skill, actor)) { let idx = hand.findIndex((v, i) => !usedSet.has(i) && v === sp + 'カード'); if (idx === -1) return null; usedSpecial.push(idx); usedSet.add(idx) }
  let need = frontSkillCost(side, skill);
  let mp = []; for (let i = 0; i < hand.length; i++) { const v = parseInt(hand[i]) || 0; if (v > 0 && !usedSet.has(i)) mp.push({ i, v }) }
  let states = new Map([[0, []]]), maxSum = need + 3;
  for (let card of mp) { const snapshot = [...states]; for (let [sum, idx] of snapshot) { let total = sum + card.v; if (total > maxSum) continue; let found = states.get(total); let candidate = idx.concat(card.i); if (!found || candidate.length < found.length) states.set(total, candidate) } }
  let best = null; for (let [sum, idx] of states) { if (sum < need) continue; if (!best || sum < best.sum || (sum === best.sum && idx.length < best.idx.length)) best = { sum, idx } }

  return best ? usedSpecial.concat(best.idx) : null
}
function consume(side, payment) { let p = game.players[side]; payment.slice().sort((a, b) => b - a).forEach(i => p.discard.push(...p.hand.splice(i, 1))); }
function dropRoundFlags() { game.declarePrompt = null; game.declareFlow = null; for (let p of game.players) for (let h of p.team) { delete h.declaredSkill; delete h.declarePriority; delete h.declarePriorityTurn; delete h.declareUntargetableTurn; delete h.declareUntargetableReason; delete h.declareOrderSpeed; delete h.declareOrderDelta; } for (let p of game.players) for (let h of p.team) if (h.kakaekomi && game.turn > h.kakaekomi.untilTurn) clearKakaekomi(h, '敵が攻撃しないまま失効した'); for (let p of game.players) { p.assistUsed = false; p.attacks = 0; p.c2MeimeiTriggered=false; p.mpMod = 0; for (let h of p.team) { h.acted = false; h.flags = {}; h.buffs = h.buffs.filter(x => x.until >= game.turn); h.nextOut = (h.nextOut || []).filter(x => typeof x === 'number' || x.until >= game.turn) } } game.counterThisTurn = [0, 0] }
function checkVictory() {
  if (!game || game.phase === 'ended') return false; if (game.pendingDeathTraits?.length || game.manualPending?.deathTrigger) return false; let a = alive(0).length, b = alive(1).length;
  if (!a || !b) { finish(!a && !b ? -1 : (!a ? 1 : 0)); return true } return false
}
function finish(winner) {
  game.phase = 'ended'; game.winner = winner; selected = null;
  if (game.challenge?.id === 'challenge1' && winner === 0 && !game.challenge.progressRecorded) {
    const progress = getChallenge1Progress();
    progress.completed.push(game.challenge.stage);
    saveChallenge1Progress(progress);
    game.challenge.progressRecorded = true;
    log(`チャレンジ1「${FORMATIONS.find(f => f.key === game.challenge.formation)?.name || '編成戦'}」を突破！`);
  }
  if (game.challenge?.id === 'challenge2' && winner === 0 && !game.challenge.progressRecorded) {
    const progress=getChallenge2Progress(); progress.completed.push(game.challenge.stage); saveChallenge2Progress(progress); game.challenge.progressRecorded=true;
    log(`チャレンジ2「${CHALLENGE2_FORMATIONS.find(f=>f.key===game.challenge.formation)?.name||'強化編成'}」を突破！`);
  }
  if (game.challenge?.id === 'tower' && !game.challenge.progressRecorded && typeof towerOnBattleEnd === 'function') { game.challenge.progressRecorded = true; towerOnBattleEnd(winner); }
  if (game.challenge?.id === 'mutation' && !game.challenge.progressRecorded && typeof mutationOnBattleEnd === 'function') { game.challenge.progressRecorded = true; mutationOnBattleEnd(winner); }
  if (game.mode !== 'online' && typeof dailyOnBattleEnd === 'function') dailyOnBattleEnd(winner);
  log(winner < 0 ? '引き分け' : `${winner === 0 ? '青' : '赤'}側の勝利！`); renderPersist()
}
function startMatch() {
  game = { mode: config.mode, ruleMode: config.ruleMode === 'casual' && !Number.isInteger(challengeRunStage) ? 'casual' : 'official', aiDifficulty: config.aiDifficulty || 'easy', challenge: Number.isInteger(challengeRunStage) ? { id: challengeRunLevel, stage: challengeRunStage, formation: challengeRunLevel==='mutation'&&typeof MUTATION_STAGES!=='undefined'?MUTATION_STAGES[challengeRunStage].key:(challengeRunLevel==='challenge2'||challengeRunLevel==='tower'?CHALLENGE2_ORDER:CHALLENGE1_ORDER)[challengeRunStage], formations: challengeRunLevel==='mutation'&&typeof MUTATION_STAGES!=='undefined'?MUTATION_STAGES[challengeRunStage].origins.slice():null, progressRecorded: false, cycle: challengeRunLevel==='tower'&&typeof towerRunCycle!=='undefined'?towerRunCycle:challengeRunLevel==='mutation'&&typeof mutationRunCycle!=='undefined'?mutationRunCycle:null, alloc: challengeRunLevel==='tower'&&typeof ensureTowerState==='function'?{...ensureTowerState().alloc}:challengeRunLevel==='mutation'&&typeof ensureMutationState==='function'?{...ensureMutationState().alloc}:null } : null, phase: 'select', turn: 0, players: [makePlayer(0), makePlayer(1)], exceedUsedTargets: [[], []], dailyStats: { support: [0, 0] }, delayedEffects: [], log: [], counterThisTurn: [0, 0], planned: [null, null], currentSelectSide: 0, order: [], current: null, winner: null, pendingDeathTraits: [], actionNameCharLog: [], lastSkillSpecial: [], lastSkillNameBySide: [], lastSpecialUsedBySide: [[], []], declarePrompt: null, declareFlow: null, declareSeq: 0 };
  for (let side = 0; side < 2; side++) { if (Number.isInteger(challengeRunStage)) { if (side === 0 && typeof challengeDeck !== 'undefined' && validateDeckArray(challengeDeck)) log('青：チャレンジ専用の60枚カスタムデッキを使用'); } else if (validateDeckArray(deckSlots[side])) log(`${side ? '赤' : '青'}：保存済みの60枚カスタムデッキを使用`); draw(side, 5); }
  for (let side = 0; side < 2; side++)for (let h of game.players[side].team) { let tr = HERO_MAP[h.id]?.traitEffect; if (tr === 'opening_draw') draw(side, 1) }
  if (typeof sourceStartMatch === 'function') sourceStartMatch(); if(typeof enemy1100StartMatch==='function')enemy1100StartMatch(); if(typeof challenge2StartMatch==='function')challenge2StartMatch();
  // Lv.2敵HP補正: 開幕処理（HP+50%等）の後に敵チームのみへ倍率を掛ける。
  if (game.challenge?.id === 'challenge2') { const mult = CHALLENGE2_ENEMY_HP_MULTIPLIER[game.challenge.formation] || 1; if (mult !== 1) { for (const h of game.players[1].team) { h.hp = Math.round(h.hp * mult); h.maxHp = Math.round(h.maxHp * mult); h.turnStartHp = Math.round(h.turnStartHp * mult) } log(`チャレンジLv.2補正：敵のHPが×${mult}になっています`); } }
  if (game.challenge?.id === 'tower' && typeof towerApplyBattleScaling === 'function') towerApplyBattleScaling();
  if (game.challenge?.id === 'mutation' && typeof mutationApplyBattleScaling === 'function') mutationApplyBattleScaling();
  if (game.challenge?.id === 'mutation' && typeof MUTATION_CATCHPHRASES !== 'undefined' && MUTATION_CATCHPHRASES[game.challenge.formation]) log(MUTATION_CATCHPHRASES[game.challenge.formation]);
  else if (game.challenge && FORMATION_CATCHPHRASES[game.challenge.formation]) log(FORMATION_CATCHPHRASES[game.challenge.formation]);
  beginRound(); config.view = 'battle'; render()
}
function beginRound() { if (checkVictory()) return; game.turn++; game.phase = 'select'; game.planned = [null, null]; game.currentSelectSide = 0; game.current = null; selected = null; dropRoundFlags(); for (let p of game.players) for (let h of p.team) { h.turnStartHp = h.hp; h.damageTakenThisTurn = 0; h.acted = false } if (game.challenge?.id === 'mutation' && typeof mutationOnTurnStart === 'function') { mutationOnTurnStart(); if (game.phase === 'ended') return; }
  const drawCount = game.ruleMode === 'casual' ? 1 : 2; for (let side = 0; side < 2; side++)draw(side, drawCount); if (typeof sourceTurnStart === 'function') sourceTurnStart(); officialTraitTurnStart(); if (game.phase === 'ended') return; log(`━━ ターン${game.turn} 開始：各プレイヤー${drawCount}枚ドロー`); persist() }
// 出場配置の確定。uidList は従来どおり詰めた uid リスト（左から順に配置）でも、
// null を含む長さ3のスロット配列（例: [左uid, null, 右uid] で中央空け）でも受け付ける。
// game.planned[side] には正規化した長さ3のスロット配列を保存する。
function commitSelection(side, uidList) {
  if (!Array.isArray(uidList) || uidList.length > 3) return alert('1〜3人を選択してください。');
  const slots = normalizeFieldSlots(uidList), chosen = slots.filter(Boolean);
  if (chosen.length < 1 || new Set(chosen).size !== chosen.length) return alert('1〜3人を選択してください。');
  if (chosen.some(uid => !alive(side).some(h => h.uid === uid))) return alert('選択に誤りがあります');

  let requiredExceed = game.players[side].team.filter(h => h.hp > 0 && h.exceedPenaltyTurn === game.turn);
  if (requiredExceed.some(h => !chosen.includes(h.uid))) { alert('超過機構の共通効果により、このターンは対象キャラクターを必ず出場させてください。'); render(); return; }
  let requiredField = game.players[side].team.filter(h => h.hp > 0 && ((h.mustFieldUntilTurn || 0) >= game.turn || (h.fieldLockUntilTurn || 0) >= game.turn));
  if (requiredField.some(h => !chosen.includes(h.uid))) { alert('効果により、このターンは対象キャラクターを必ず出場させてください。'); render(); return; }
  let bannedField = game.players[side].team.filter(h => h.hp > 0 && (h.fieldBanUntilTurn || 0) >= game.turn);
  if (bannedField.some(h => chosen.includes(h.uid))) { alert('「フーセンガム」の効果により、そのキャラクターはフィールドに出られません。'); render(); return; }

  game.planned[side] = slots;
  selected = null;

  if (side === 0) {
    if (game.mode === 'ai') {
      game.planned[1] = normalizeFieldSlots(pickAiLineup(1));
      beginTurn();
    } else {
      game.currentSelectSide = 1;
      game.phase = game.mode === 'online' ? 'select' : 'handoff';
      render();
    }
  } else {
    passPending = game.mode === 'local'; // strict modeエラー解消
    beginTurn();
  }
}

function onEnter(h) {
  const firstEntry = !h.entered; h.entered = true; h.enteredTurn = game.turn; let side = ownerOf(h); let tr = HERO_MAP[h.id]?.traitEffect;
  if (typeof sourceOnEnter === 'function') sourceOnEnter(h, firstEntry); if(typeof enemy1100OnEnter==='function')enemy1100OnEnter(h,firstEntry); if(typeof challenge2OnEnter==='function')challenge2OnEnter(h,firstEntry); officialTraitOnEnter(h, firstEntry);
  if (firstEntry && tr === 'enter_draw') draw(side, 1); if (firstEntry && tr === 'enter_shield') field(side).forEach(a => nextShield(a, 20)); if (firstEntry && tr === 'enter_heal') field(side).forEach(a => heal(a, 10));
  if ((typeof RESTORED_IDS !== 'undefined' && RESTORED_IDS.has(h.id)) || (baseCardId(h) >= 1000 && baseCardId(h) <= 1035)) return;
  switch (baseCardId(h)) { case 1000: for (let x of field(side)) nextShield(x, 20); log('ルネ：制御装甲、味方の次の被ダメージ−20'); break; case 1003: searchDeck(side, c => /^[123]MP$/.test(c)); break; case 1024: for (let x of field(side)) nextShield(x, 20); log('ノルシュ：灼熱防空が発動'); break; case 1026: h.nextHalf++; log('ルチル：次の被攻撃を半減'); break; case 1030: for (let x of field(side)) nextShield(x, 20); log('フローリア：風の編制が発動'); break; case 1033: draw(side, 1); log('シエンラ：機動通信で1枚引く'); break; }
}
function officialTraitFormation(side) { const f = field(side); if (f.length !== 3) return; for (const h of f) { const tn = traitNameOf(h); if (tn === 'じつはリーダー') for (const x of f) buff(x, 'defense', 10, 0); if (tn === 'じつはサブリーダー') for (const x of f) buff(x, 'attack', 10, 0); if (tn === 'じつはむしょく' && !h.officialMaxHpBoosted) { for (const x of f) { x.maxHp += 10; x.hp = Math.min(x.maxHp, x.hp + 10) } h.officialMaxHpBoosted = true; log('とくせい「じつはむしょく」：味方全員の最大HP＋10') } } }
function beginTurn() {
  game.phase = 'acting';
  for (let s = 0; s < 2; s++) { let p = game.players[s], old = p.field.slice(); for (let h of p.team) h.wasInFieldPreviousTurn = old.includes(h.uid); p.field = game.planned[s].slice(); for (let h of field(s)) if (!old.includes(h.uid)) onEnter(h) }
  // ルールガイド02の処理順: 状態異常ダメージ → 事前申告（補助カード・超過機構） → 行動。
  // 補助回復・賦活醒の全回復が状態異常ダメージより先に効かないよう、ここで先に解決する。
  potionMasterTurnStart();
  applyStatusDamage();
  if (checkVictory()) { renderPersist(); return; }
  if (game.pendingDeathTraits?.length) { game._resumeBeginTurnPrompts = true; if (processDeathQueue()) return; }
  beginSupportPrompts();
}
function beginSupportPrompts() {
  expireHime();
  game.supportFlow = game.ruleMode === 'casual' ? null : { sides: game.mode === 'ai' ? [0] : [0, 1], index: 0 };
  if (game.ruleMode === 'casual') { game.supportPrompt = null; beginExceedPrompts(); return; }
  if (advanceSupportPrompt()) return;
  beginExceedPrompts();
}
// 状態異常の継続ダメージと、毎ターン発動する継続効果（しょうゆ漬け・たねまき）。
function applyStatusDamage() {
  for (let s = 0; s < 2; s++) for (let h of field(s).slice()) { if (h.burn) directDamage(null, h, h.burn * 5, 'やけどの継続ダメージ', false); if (h.poison) directDamage(null, h, h.poison * 5, 'どくの継続ダメージ', false); if (h.confusion) { directDamage(null, h, 10 * (h.confusionStacks || 1), 'こんらんの継続ダメージ', false); h.confusion = Math.max(0, h.confusion - 1); if (!h.confusion) h.confusionStacks = 0 } }
  tickOngoingEffects();
}
function tickOngoingEffects() {
  if (!Array.isArray(game.ongoingEffects) || !game.ongoingEffects.length) return;
  const rest = [];
  for (const e of game.ongoingEffects) {
    if (e.createdTurn >= game.turn) { rest.push(e); continue; }
    const source = unitByUid(e.sourceUid);
    const target = unitByUid(e.targetUid);
    if (!target || target.hp <= 0) continue;
    if (e.kind === 'shoyu') { log(`しょうゆ漬け：${target.name}に確定10ダメージ（残り${e.remaining - 1}ターン）`); directDamage(source && source.hp > 0 ? source : null, target, 10, 'しょうゆ漬け', false); }
    else if (e.kind === 'tanemaki') { updateHp(target, -10); log(`たねまき：${target.name}のHP-10`); if (source && source.hp > 0) heal(source, 10); }
    e.remaining -= 1;
    if (e.remaining > 0 && target.hp > 0) rest.push(e);
  }
  game.ongoingEffects = rest;
}
function advanceSupportPrompt() {
  if (!game || !game.supportFlow) return false;
  while (game.supportFlow.index < game.supportFlow.sides.length) {
    const side = game.supportFlow.sides[game.supportFlow.index], p = game.players[side];
    if (p.assistUsed) { game.supportFlow.index++; continue; }
    game.supportPrompt = { side, cardName: null, targetUid: null, ready: !(game.mode === 'local' && side === 1) };
    log((side ? '赤' : '青') + '側：補助カードの使用宣言');
    renderPersist(); return true;
  }
  game.supportPrompt = null; game.supportFlow = null; return false;
}
function finishSupportPrompt() {
  if (!game || !game.supportPrompt || !game.supportFlow) return;
  game.supportPrompt = null; game.supportFlow.index++;
  if (!advanceSupportPrompt()) beginExceedPrompts(); else { renderPersist(); }
}
function beginExceedPrompts() {
  game.exceedFlow = { sides: game.mode === 'ai' ? [0] : [0, 1], index: 0 };
  if (!advanceExceedPrompt()) resolveBeginTurn();
}
function advanceExceedPrompt() {
  if (!game || !game.exceedFlow) return false;
  while (game.exceedFlow.index < game.exceedFlow.sides.length) {
    const side = game.exceedFlow.sides[game.exceedFlow.index], p = game.players[side];
    const hasCard = p.hand.includes(EXCEED_CARD) || p.discard.includes(EXCEED_CARD);
    const used = game.exceedUsedTargets[side] || [];
    const targets = field(side).filter(h => h.hp > 0 && !used.includes(h.uid));
    if (!hasCard || !targets.length) { game.exceedFlow.index++; continue; }
    game.exceedPrompt = { side: side, cardSource: null, targetUid: null, ready: !(game.mode === 'local' && side === 1) };
    log((side ? '赤' : '青') + '側：超過機構（イクシードチャージ）の発動を選択できます');
    renderPersist(); return true;
  }
  game.exceedPrompt = null; game.exceedFlow = null; return false;
}
function finishExceedPrompt() {
  if (!game || !game.exceedPrompt || !game.exceedFlow) return;
  game.exceedPrompt = null; game.exceedFlow.index++;
  if (!advanceExceedPrompt()) resolveBeginTurn(); else { renderPersist(); }
}
function activateExceedCard(source, targetUid, mode) {
  const prompt = game && game.exceedPrompt;
  if (!prompt || !['hand', 'discard'].includes(source) || !['reject', 'convert', 'liberate'].includes(mode)) return;
  const side = prompt.side, p = game.players[side], target = p.team.find(h => h.uid === targetUid);
  const pile = source === 'hand' ? p.hand : p.discard, idx = pile.indexOf(EXCEED_CARD);
  if (idx < 0 || !target || target.hp <= 0 || !field(side).some(h => h.uid === target.uid)) return;
  const used = game.exceedUsedTargets[side] || (game.exceedUsedTargets[side] = []);
  if (used.includes(target.uid)) return;
  if (source === 'hand') { p.hand.splice(idx, 1); p.discard.push(EXCEED_CARD); }
  used.push(target.uid);
  // 共通効果は選択効果によらず必ず発動する
  target.exceedPenaltyTurn = game.turn + 1;
  log('超過機構：' + target.name + 'に共通効果。次のターン、HP以外の全ステータス0・行動不可・ベンチへ戻れない');
  if (mode === 'reject') {
    target.exceedRejectTurn = game.turn;
    log('超過機構：' + target.name + 'に超排撃（リジェクト）。このターン、持ち技の効果を2回解決する');
  } else if (mode === 'convert') {
    target.exceedConvertTurn = game.turn; target.exceedConvertDamage = 0;
    log('超過機構：' + target.name + 'に吸転換（コンバート）。このターンの被HPダメージを無効化し、同量回復する');
  } else {
    const stats = { attack: stat(target, 'attack') * 2, defense: stat(target, 'defense') * 2, speed: stat(target, 'speed') * 2 };
    target.hp = target.maxHp; target.exceedLiberate = { turn: game.turn, stats: stats };
    log('超過機構：' + target.name + 'に賦活醒（リベレト）。HP全回復、発動時の実効ステータスを2倍にして固定（その後のバフ・デバフは反映されない）');
  }
  game.exceedPrompt = null;
  if (!advanceExceedPrompt()) resolveBeginTurn(); else { renderPersist(); }
}
function resolveBeginTurn() {
  if(typeof enemy1100TurnStart==='function')enemy1100TurnStart(); if(typeof challenge2TurnStart==='function')challenge2TurnStart();
  // マリナ「完全解析」：そのターンの配置確定後、味方の防御が最も低い1人を強化する。
  for (let side = 0; side < 2; side++) {
    const marina = field(side).find(h => baseCardId(h) === 1013 && h.hp > 0);
    if (!marina) continue;
    const target = field(side).slice().sort((a, b) => stat(a, 'defense') - stat(b, 'defense'))[0];
    if (target) {
      buff(target, 'defense', 5, 0);
      log(`とくせい：マリナ「完全解析」：${target.name}のぼうぎょ＋5`);
    }
  }
  for (let s = 0; s < 2; s++)officialTraitFormation(s);
  // 状態異常ダメージは補助申告より前（beginTurn の applyStatusDamage）で解決済み。
  for (let s = 0; s < 2; s++) for (let h of field(s)) if (h.exceedPenaltyTurn === game.turn) { h.acted = true; expireSakasazuri(h); log(h.name + 'は共通効果によりステータス0・行動不能'); }
  if (processDeathQueue()) return; if (checkVictory()) return; log(`両軍の配置が確定。素早さ順に行動`); beginDeclareStep()
}
function availableActors() { return [0, 1].flatMap(s => field(s).filter(h => !h.acted).map(h => ({ side: s, unit: h }))) }
// そのキャラクターに実行可能な行動（通常攻撃／持ち技／手動発動とくせい）があるか。
// 攻撃不可（banAttackTurn）は通常攻撃と攻撃技だけを封じ、非攻撃技は使える。
function hasLegalAction(h, side) {
  if (!h || h.hp <= 0) return false;
  const foes = field(1 - side), allies = field(side);
  if (!attackBanned(h) && foes.some(f => !declareUntargetable(f) && !attackBannedAgainst(h, f.uid))) return true;
  const skillUsable = battleSkills(h).some((sk, i) => {
    if (isMandatoryDeclareSkill(h, sk)) return false; // 手順6宣言技は通常行動では使えない
    if (skillBanned(h) || skillExhausted(h, sk, i) || !getPayment(side, sk, h)) return false;
    if (attackBanned(h) && isAttackSkill(sk) && !(h.banAttackYamiHalf && (sk.special || []).includes('やみ'))) return false;
    if (isAttackSkill(sk) && skillTargetType(h, sk, i) === 'enemy' && foes.length && foes.every(f => declareUntargetable(f) || attackBannedAgainst(h, f.uid))) return false;
    if (h.banFireUntilAction && (sk.special || []).includes('ほのお')) return false;
    if (h.sleep && traitNameOf(h) === 'そろそろ起きなきゃ' && isAttackSkill(sk) && sk.name !== 'めざまし止めなきゃ') return false;
    const type = skillTargetType(h, sk, i);
    return type === 'none' || type === 'self' || (type === 'ally' && allies.length > 0) || (type === 'enemy' && foes.length > 0) || (type === 'any' && foes.length + allies.length > 0);
  });
  if (skillUsable) return true;
  // 手動発動とくせいは人間プレイヤーだけが使える（AIは発動しない）
  const human = !(aiControlledSide(side));
  return human && selectableTraitAtAction(h) && !traitExhausted(h);
}
function nextActor() {
  if (game.phase === 'ended') return; if (checkVictory()) return; let all = availableActors(); if (!all.length) { endRound(); return }
  let chosen; const shift = game.actionOrderShift; if (shift) { const target = all.find(a => a.unit.uid === shift.targetUid), caster = all.find(a => a.unit.uid === shift.casterUid); if (target && caster) { chosen = target; game.actionOrderShift = null; log(`ひかりカード：行動順を変更し、${target.unit.name}を${caster.unit.name}の次の行動直前へ移動`) } else if (game.turn > shift.createdTurn + 4) game.actionOrderShift = null }
  if (!chosen) {
    // 手順6宣言: 確定先手が最優先、確定後手が最後。同順位内は行動順すばやさ
    // （トリックスター50・ミズゴケ70・しろい山ぎわ90・いかく-10を反映）の高い順、同値はランダム。
    const firstTier = all.filter(a => a.unit.declarePriorityTurn === game.turn && a.unit.declarePriority === 'first');
    const nonLast = all.filter(a => !(a.unit.declarePriorityTurn === game.turn && a.unit.declarePriority === 'last'));
    const pool = firstTier.length ? firstTier : nonLast.length ? nonLast : all;
    const maximum = Math.max(...pool.map(a => orderSpeed(a.unit))), high = pool.filter(a => orderSpeed(a.unit) === maximum); chosen = high[rand(high.length)]
  }
  let h = chosen.unit, s = chosen.side;
  if (game.luck?.[s]?.casterUid === h.uid && game.turn >= game.luck[s].untilTurn) { log(`${game.luck[s].skillName}：${h.name}の次の行動順が来たため、味方のランダム効果成功扱いは終了した`); game.luck[s] = null; }
  if (h.actionBanFromTurn !== undefined && h.actionBanFromTurn <= game.turn && game.turn <= (h.actionBanUntilTurn || 0)) { h.acted = true; clearActionBans(h); expireSakasazuri(h); log(`${h.name}は「とりつき」の効果で行動できない`); return nextActor() }
  if (h.skipNextAction > 0) { h.skipNextAction--; h.acted = true; clearActionBans(h); expireSakasazuri(h); log(`${h.name}は効果により行動できない`); noteDeclaredFizzle(h); return nextActor() }
  if (h.combustion > 0) { const burnDamage=h.combustionDamage||10; h.combustion = 0; h.combustionDamage=0; if (typeof sourceOnCombustion === 'function') sourceOnCombustion(h); if(typeof enemy1100Combustion==='function')enemy1100Combustion(h); if(typeof challenge2Combustion==='function')challenge2Combustion(h); directDamage(null, h, burnDamage, '燃焼の継続ダメージ', false); if (h.hp <= 0) { h.acted = true; expireSakasazuri(h); if (processDeathQueue()) return; return nextActor() } }
  if (h.sleep && traitNameOf(h) === 'そろそろ起きなきゃ') { h.sleep = Math.max(0, h.sleep - 1); if (!h.sleep) noteSleepCleared(h) }
  else if (h.sleep && baseCardId(h) === 101 && traitNameOf(h) === 'ねむりひめ') {
    const awake = luckRoll(h, .5);
    h.sleep = Math.max(0, h.sleep - 1); if (!h.sleep) noteSleepCleared(h);
    log(`${h.name}「ねむりひめ」：ねむり中の行動判定 50% → ${awake ? '成功（行動できる）' : '失敗'}`);
    if (!awake) { h.acted = true; expireSakasazuri(h); log(`${h.name}はねむりで行動できない`); return nextActor() }
  }
  else if (h.sleep) { h.sleep = Math.max(0, h.sleep - 1); if (!h.sleep) noteSleepCleared(h); h.acted = true; expireSakasazuri(h); log(`${h.name}はねむりで行動できない`); noteDeclaredFizzle(h); return nextActor() }
  if (h.poison) { const chance = Math.pow(.9, h.poison), success = h.nextActionGuaranteed || luckRoll(h, chance); log(`${h.name}：どくの行動判定 成功率${Math.round(chance * 100)}%${h.nextActionGuaranteed ? '（風カードで保証）' : ''} → ${success ? '成功' : '失敗'}`); if (!success) { h.acted = true; expireSakasazuri(h); log(`${h.name}はどくで行動できない`); noteDeclaredFizzle(h); return nextActor() } }
  officialTraitAtAction(h); if (game.phase === 'ended') return;
  if (h.hp <= 0) { h.acted = true; expireSakasazuri(h); if (processDeathQueue()) return; return nextActor() }
  if (h.declaredSkill?.turn === game.turn) { executeDeclaredAction(h, s); return }
  if (!hasLegalAction(h, s)) { h.acted = true; clearActionBans(h); expireSakasazuri(h); log(`${h.name}は${attackBanned(h) ? '攻撃不可で、使える非攻撃技もない' : '実行可能な行動がない'}ため行動をスキップ`); return nextActor() }
  game.current = { side: s, uid: h.uid }; selected = null;
  if (aiControlledSide(s)) { game.actionBanner = { side: s, actorUid: h.uid, actorName: h.name, skillName: '行動を選択中…', description: 'AIが使用する技と対象を判断しています。', status: '思考中', resultLines: [] }; renderPersist(); setTimeout(() => takeAiAction(), AI_ACTION_DELAY_MS) } else { renderPersist() }
}
function scheduleDelayedEffect(effect) { game.delayedEffects = game.delayedEffects || []; game.delayedEffects.push({ ...effect, dueTurn: game.turn + 2 }); log(`予約効果：${effect.skillName}を第${game.turn + 2}ターン終了時に解決します`) }
async function resolveDelayedEffects() {
  if (!Array.isArray(game.delayedEffects)) game.delayedEffects = [];
  const due = game.delayedEffects.filter(x => x.dueTurn <= game.turn); game.delayedEffects = game.delayedEffects.filter(x => x.dueTurn > game.turn);
  for (const effect of due) {
    const source = game.players[effect.side]?.team.find(x => x.uid === effect.sourceUid);
    if (effect.kind === 'haire') {
      const target = unitByUid(effect.targetUid);
      if (source?.hp > 0 && target?.hp > 0) { updateHp(target, -30); heal(source, 30); log(`予約効果：${effect.skillName}が解決。${target.name}のHP−30、${source.name}のHP＋30`) }
      else log(`予約効果：${effect.skillName}は発動条件を満たさず不発（両者のHPが1以上必要）`);
      continue;
    }
    const targets = field(1 - effect.side).slice();
    log(`予約効果：${effect.skillName}を解決（敵フィールド ${targets.length}人）`);
    for (const target of targets) {
      if (target.hp <= 0 || game.phase === 'ended') continue;
      await damage(source || game.players[effect.side].team[0], target, effect.amount, 0, { name: `予約：${effect.skillName}` });
      if (target.hp > 0 && effect.burnChance) { const burned = luckRoll(source, effect.burnChance); log(`${effect.skillName}：${target.name}へのやけど判定 ${Math.round(effect.burnChance * 100)}% → ${burned ? '成功' : '不発'}`); if (burned) ailment(target, 'burn') }
    }
  }
}
async function endRound() {
  if (typeof sourceEndRound === 'function') sourceEndRound(); if(typeof enemy1100EndRound==='function')enemy1100EndRound(); if(typeof challenge2EndRound==='function')challenge2EndRound();
  await resolveDelayedEffects(); if (game.phase === 'ended') return;
  await resolveSateMarks(); if (game.phase === 'ended') return;
  for (let side = 0; side < 2; side++) for (const h of game.players[side].team) {
    if (h.exceedConvertTurn === game.turn) { const count = Math.floor(Number(h.exceedConvertDamage || 0) / 20); if (count > 0) { game.players[side].hand.push(...Array(count).fill('1MP')); log('吸転換：' + h.name + 'が受け止めたダメージに応じて1MPカードを' + count + '枚獲得'); } }
    if (h.exceedPenaltyTurn !== undefined && h.exceedPenaltyTurn <= game.turn) delete h.exceedPenaltyTurn;
    if (h.exceedRejectTurn !== undefined && h.exceedRejectTurn <= game.turn) delete h.exceedRejectTurn;
    if (h.exceedConvertTurn !== undefined && h.exceedConvertTurn <= game.turn) { delete h.exceedConvertTurn; delete h.exceedConvertDamage; }
    if (h.exceedLiberate && h.exceedLiberate.turn <= game.turn) delete h.exceedLiberate;
  }
  for (let side = 0; side < 2; side++) for (const h of game.players[side].team) {
    if (baseCardId(h) === 101 && h.sleepClearedTurn === game.turn && h.hp > 0 && !h.sleep) {
      const again = roll(.4);
      log(`${h.name}「ねむりひめ」：ねむり解除ターンの再ねむり判定 40% → ${again ? '成功（もう一度ねむり）' : '不発'}`);
      if (again) ailment(h, 'sleep');
    }
    if (h.sleepClearedTurn !== undefined && h.sleepClearedTurn <= game.turn) delete h.sleepClearedTurn;
  }
  for (let s = 0; s < 2; s++) { let p = game.players[s]; for (let h of p.team) h.buffs = h.buffs.filter(b => b.until > game.turn) }
  // 戦闘終了条件：そのターン終了時、フィールド上の味方が全員倒れていた側が敗北。
  const plannedDead = s => { const uids = (game.planned[s] || []).filter(Boolean); return uids.length > 0 && uids.every(uid => game.players[s].team.find(h => h.uid === uid)?.hp <= 0) };
  let lose0 = plannedDead(0), lose1 = plannedDead(1); if (lose0 || lose1) { finish(lose0 && lose1 ? -1 : lose0 ? 1 : 0); return }
  beginRound(); render()
}
async function takeAiAction() {
  if (!game || game.phase !== 'acting' || !game.current || game.current.side !== 1) return;
  if (waiting || game.manualPending) { // 処理中なら少し待って再試行し、取りこぼしで止まらないようにする
    game.__aiRetry = (game.__aiRetry || 0) + 1;
    if (game.__aiRetry <= 40) { setTimeout(() => takeAiAction(), 300); return }
    game.__aiRetry = 0; if (!game.manualPending) waiting = false;
  }
  game.__aiRetry = 0;
  let h = game.players[1].team.find(x => x.uid === game.current.uid); if (!h || h.hp === 0) return nextActor();
  let skills=battleSkills(h),candidates=skills.map((s,i)=>({s,i,p:getPayment(1,s,h)})).filter(x=>x.p&&!skillExhausted(h,x.s,x.i)&&canAiUseSkill(h,x.s,x.i)&&!skillBanned(h)&&!(attackBanned(h)&&isAttackSkill(x.s)));
  const diff=aiDifficulty();let chosen,targ,pool,t;
  if(diff==='easy'){
   let healing=candidates.filter(x=>/(回復|HP\+|HPを.+回復|治療)/.test(x.s.desc+' '+x.s.name));
   chosen=(field(1).some(x=>x.hp<x.maxHp-30)&&healing.length&&roll(.55))?healing[rand(healing.length)]:(candidates.length&&roll(.78)?candidates[rand(candidates.length)]:null);
   targ=chosen?skillTargetType(h,chosen.s,chosen.i):'enemy';pool=targ==='ally'?field(1):targ==='self'?[h]:targ==='any'?[...field(0),...field(1)]:field(0);
   t=targ==='none'?null:targ==='self'?h:targ==='ally'?pool.slice().sort((a,b)=>(b.maxHp-b.hp)-(a.maxHp-a.hp))[0]:targ==='any'?pool[rand(pool.length)]:pool.slice().sort((a,b)=>a.hp-b.hp)[0];
  }else{
   let options=candidates.map(x=>{let type=skillTargetType(h,x.s,x.i),targets=type==='ally'?field(1):type==='self'?[h]:type==='any'?[...field(0),...field(1)]:type==='none'?[]:field(0),target=aiTarget(h,type,targets,diff);return {...x,type,target,score:aiSkillScore(h,x.s,1,target,diff)}});
   options.sort((a,b)=>b.score-a.score);let best=options[0];chosen=best&&best.score>=(diff==='hard'?5:12)?best:null;
   targ=chosen?chosen.type:'enemy';pool=targ==='ally'?field(1):targ==='self'?[h]:targ==='any'?[...field(0),...field(1)]:field(0);
   t=chosen?chosen.target:aiTarget(h,'enemy',pool,diff);
  }
  if (t && h.doronuma && game.turn <= h.doronuma.untilTurn && (!chosen || isAttackSkill(chosen.s))) { const fixed = unitByUid(h.doronuma.targetUid); if (fixed && !declareUntargetable(fixed)) t = fixed; }
  if (t && (attackBannedAgainst(h, t.uid) || declareUntargetable(t))) { const alt = field(0).filter(f => !attackBannedAgainst(h, f.uid) && !declareUntargetable(f)).sort((a, b) => a.hp - b.hp)[0]; if (alt) t = alt; }
  if (!t && targ !== 'none') { chosen = null; t = field(0)[0] }
  if (!chosen && !t) { log(`${h.name}は対象がいないためパス`); endAction(h); return }
  if (chosen) await actSkill(h, chosen.i, t); else await actNormal(h, t);
  ensureAiActionFinished(h);
}
// AIの選択した行動が実行不能で終わらなかった場合に、必ず行動終了へ進める防御。
function ensureAiActionFinished(h) {
  if (!game || game.phase !== 'acting' || !h || h.acted || waiting || game.manualPending) return;
  if (game.current?.uid !== h.uid) return;
  log(`${h.name}は選択した行動を実行できなかったため行動をスキップ`);
  endAction(h);
}
async function actNormal(h, target) {
  if (waiting || h.hp <= 0) return;
  if (!target) { if (aiControlledSide(ownerOf(h))) { log(`${h.name}は通常攻撃の対象がいないため行動をスキップ`); endAction(h) } return }
  h.c2NormalTraitUsed=false;h.c2ExtraNormalActive=false;h.c2EmmaTraitUsed=false;h.c2MiyaMarkTriggered=false;h.c2MiyaExtraMarkTriggered=false; if (attackBanned(h)) { log(`${h.name}は攻撃制限中のため通常攻撃できない`); endAction(h); return }
  if (declareUntargetable(target)) { const alt = aiControlledSide(ownerOf(h)) ? field(1 - ownerOf(h)).filter(f => !declareUntargetable(f) && !attackBannedAgainst(h, f.uid)).sort((a, b) => a.hp - b.hp)[0] : null; if (alt) { log(`${target.name}は宣言効果で攻撃対象にならないため、${alt.name}を攻撃する`); target = alt; } else { log(`${h.name}は${target.name}を攻撃できない（宣言効果で攻撃対象外）`); if (aiControlledSide(ownerOf(h))) endAction(h); else alert(`${target.name}は宣言効果で攻撃対象になりません。別の対象を選んでください。`); return } }
  if (attackBannedAgainst(h, target.uid)) { log(`${h.name}は${target.name}を攻撃できない`); if (aiControlledSide(ownerOf(h))) endAction(h); else alert(`${target.name}は攻撃できない相手です。別の対象を選んでください。`); return } waiting = true; selected = null; let s = ownerOf(h); game.actionBanner = { side: s, actorUid: h.uid, actorName: h.name, skillName: '通常攻撃', description: 'コスト不要。こうげき値と相手のぼうぎょ値をもとにダメージを計算します。', status: '発動中', resultLines: [] }; log(`${s ? '赤' : '青'} ${h.name}：通常攻撃`); game.currentSkillSpecial = []; game.currentSkillActorUid = null; game.actionNameCharLog = game.actionNameCharLog || []; game.actionNameCharLog.push({ side: s, length: kanaCount('通常攻撃') }); renderPersist(); await pause(ACTION_REVEAL_DELAY_MS);
  const normalHit = async () => {
    let count = h.combo35 || HERO_MAP[h.id]?.traitEffect === 'triple35' ? 3 : 1, power = count === 3 ? Math.round(stat(h, 'attack') * .35 / 10) * 10 : stat(h, 'attack');
    for (let i = 0; i < count; i++) { if (target.hp <= 0) break; await damage(h, target, power, 0, { normal: true, comboHits: count, name: '通常攻撃 ' + (count > 1 ? `${i + 1}/${count}` : '') }); if (game.phase === 'ended') break }
  }
  h.normalActionId = (h.normalActionId || 0) + 1; await normalHit(); if (baseCardId(h) === 1032 && claim(h, 'extraNormal') && luckRoll(h, .3) && target.hp > 0 && game.phase !== 'ended') { log('ビスコット：飛翔の連打が追加発動'); h.normalActionId++; await normalHit() }
  if (game.actionBanner?.actorUid === h.uid) { game.actionBanner.status = '処理完了'; game.actionBanner.resultLines = game.log.slice(0, 5).reverse(); renderPersist(); await pause(ACTION_RESULT_DELAY_MS) } waiting = false; endAction(h)
}
async function actSkill(h, index, target) {
  if (waiting || h.hp <= 0) return; let side = ownerOf(h), skill = battleSkill(h, index), payment = getPayment(side, skill, h);
  // 実行不能な技を選んだ場合、人間は選び直せるが、AIは行動終了へ進めて止まらないようにする。
  const aiControlled = aiControlledSide(side);
  const rejectSkill = (message, alertText) => { log(message); if (aiControlled) endAction(h); else if (alertText) alert(alertText); };
  if (isMandatoryDeclareSkill(h, skill)) { rejectSkill(`${h.name}の「${skill.name}」は手順6宣言ステップでのみ宣言できる`, 'この技は手順6宣言専用です。ターン開始時の宣言ステップで宣言してください。'); return }
  if (!payment) { rejectSkill(`${h.name}は「${skill.name}」のコストを支払えない`, '必要なMP・属性カードが手札にありません。'); return }
  if (skillExhausted(h, skill, index)) { rejectSkill(`${h.name}の「${skill.name}」は使用回数上限に達している`, 'この技はゲーム中の使用回数上限に達しています。'); return }
  if (skillBanned(h)) { if (h.banSkills) h.banSkills = 0; log(`${h.name}は技封印により持ち技を使用できない`); endAction(h); return }
  if (h.banFireUntilAction && (skill.special || []).includes('ほのお')) { log(`${h.name}は水カードの効果で、次の行動までほのおカードの技を使えない`); endAction(h); return }
  if (h.sleep && traitNameOf(h) === 'そろそろ起きなきゃ' && isAttackSkill(skill) && skill.name !== 'めざまし止めなきゃ') { rejectSkill(`${h.name}はねむり中、「めざまし止めなきゃ」以外の攻撃技を使えない`); return }
  if (attackBanned(h) && isAttackSkill(skill)) {
    if (h.banAttackYamiHalf && (skill.special || []).includes('やみ')) { h.attackHalfThisAction = true; log(`逆・けっかい：${h.name}のやみカード攻撃はダメージ半減になる`); }
    else { rejectSkill(`${h.name}は攻撃制限中のため「${skill.name}」を使えない`); return }
  }
  if (isAttackSkill(skill) && target && declareUntargetable(target)) {
    const alt = aiControlled ? field(1 - side).filter(f => !declareUntargetable(f) && !attackBannedAgainst(h, f.uid)).sort((a, b) => a.hp - b.hp)[0] : null;
    if (alt) { log(`${target.name}は宣言効果で攻撃対象にならないため、「${skill.name}」の対象を${alt.name}に変更する`); target = alt; }
    else { rejectSkill(`${h.name}は${target.name}を攻撃できない（宣言効果で攻撃対象外）`, `${target.name}は宣言効果で攻撃対象になりません。別の対象を選んでください。`); return }
  }
  if (isAttackSkill(skill) && target && attackBannedAgainst(h, target.uid)) { rejectSkill(`${h.name}は${target.name}を攻撃できない`, `${target.name}は攻撃できない相手です。別の対象を選んでください。`); return }
  waiting = true; selected = null; consume(side, payment); consumeSakasazuri(h, skill); if (skillUseLimit(skill) !== null) { h.usedSkills = h.usedSkills || {}; h.usedSkills[index] = Number(h.usedSkills[index] || 0) + 1 }
  game.actionBanner = { side, actorUid: h.uid, actorName: h.name, skillName: skill.name, description: skill.desc || '効果説明なし', status: '発動中', resultLines: [] }; log(`${side ? '赤' : '青'} ${h.name}：「${skill.name}」を発動（${payment.length}枚消費）`); game.currentSkillSpecial = skill.special || []; game.currentSkillActorUid = h.uid; game.lastSkillNameBySide = game.lastSkillNameBySide || []; game.lastSpecialUsedBySide = game.lastSpecialUsedBySide || [[], []]; game.actionNameCharLog = game.actionNameCharLog || []; game.actionNameCharLog.push({ side, length: kanaCount(skill.name) }); if ((skill.special || []).includes('やみ')) game.lastDarkSkillUsed = true; renderPersist(); await pause(ACTION_REVEAL_DELAY_MS);
  if (skill.name === 'みがわり') { rememberLastSkillUse(side, skill); h.tauntTurn = game.turn + 1; log(`${h.name}「みがわり」：次のターン中、敵の攻撃はフィールド・ベンチ・墓場を問わずこのキャラクターだけを対象にする`); game.actionBanner.status = '処理完了'; game.actionBanner.resultLines = game.log.slice(0, 5).reverse(); waiting = false; endAction(h); return }
  if (target && ownerOf(target) !== side && ['enemy', 'any'].includes(skillTargetType(h, skill, index))) target = forceTauntTarget(h, target, { kakaekomi: isAttackSkill(skill) });
  if (target && skill.special.includes('やみ') && traitNameOf(target) === 'もんばん') { log(`とくせい：${target.name}「もんばん」がやみカードの効果を無効化`); rememberLastSkillUse(side, skill); game.actionBanner.status = '処理完了'; game.actionBanner.resultLines = game.log.slice(0, 6).reverse(); waiting = false; renderPersist(); await pause(ACTION_RESULT_DELAY_MS); endAction(h); return }
  if (target && skill.special.includes('水') && traitNameOf(target) === '地に足うまってる') { log(`とくせい：${target.name}「地に足うまってる」が水カードの効果を無効化`); rememberLastSkillUse(side, skill); game.actionBanner.status = '処理完了'; game.actionBanner.resultLines = game.log.slice(0, 6).reverse(); waiting = false; renderPersist(); await pause(ACTION_RESULT_DELAY_MS); endAction(h); return }
  if (skill.special.length) { for (let x of field(side)) if (baseCardId(x) === 1027 && claim(x, 'flameHeal')) heal(h, 10) }
  if (typeof sourceOnSkillCast === 'function') sourceOnSkillCast(h, target); if(typeof enemy1100OnSkillCast==='function')enemy1100OnSkillCast(h,target); if(typeof challenge2OnSkillCast==='function')challenge2OnSkillCast(h,target);
  try {
    let manual = await skillEffect(h, index, target);
    if (!manual && game.phase !== 'ended' && h.exceedRejectTurn === game.turn) {
      if (target && (target.hp <= 0 || !field(ownerOf(target)).some(x => x.uid === target.uid))) log('超排撃（リジェクト）：同じ対象の' + target.name + 'が効果を受けられないため、2回目は不発');
      else { log('超排撃（リジェクト）：' + h.name + '「' + skill.name + '」の効果を2回目として解決'); manual = await skillEffect(h, index, target); }
    }
  if (manual) { if (h.exceedRejectTurn === game.turn && game.manualPending) game.manualPending.exceedRepeat = { skillIndex: index, targetUid: target?.uid || null }; rememberLastSkillUse(side, skill, h, index, target); if (game.actionBanner) game.actionBanner.status = game.copySkillPrompt ? 'コピー技を選択中' : game.choiceSkillPrompt || game.autoChoicePrompt ? '効果を選択中' : '手動処理待ち'; waiting = false; renderPersist(); return; }
  } catch (e) { console.error(e); log('効果処理にエラーが発生：' + e.message) }
  if (typeof sourceAfterSkill === 'function') sourceAfterSkill(h);
  rememberLastSkillUse(side, skill, h, index, target); if (game.actionBanner?.actorUid === h.uid) { game.actionBanner.status = '処理完了'; game.actionBanner.resultLines = game.log.slice(0, 6).reverse(); renderPersist(); await pause(ACTION_RESULT_DELAY_MS) } waiting = false; endAction(h)
}
const SOUND_SKILLS = new Set(['さそいのうたごえ', 'やまとうたは', 'むしのうた', 'ピアノのねいろ', 'こもりうた', 'むばんそうチェロくみきょく', 'アンコール']);
function rememberLastSkillUse(side, skill, actor = null, index = null, target = null) { game.lastSkillSpecial = skill?.special || []; game.lastSkillSide = side; game.lastSkillName = skill?.name || ''; game.lastSkillNameBySide = game.lastSkillNameBySide || []; game.lastSkillNameBySide[side] = game.lastSkillName; game.lastLeafSkillUsed = (skill?.special || []).includes('葉っぱ'); game.skillUseOrder = (game.skillUseOrder || 0) + 1; game.skillUseLog = game.skillUseLog || []; game.skillUseLog.push({ order: game.skillUseOrder, side, name: skill?.name || '', turn: game.turn, actorUid: actor?.uid || null, sourceId: skill?.sourceId ?? actor?.id ?? null, skillIndex: skill?.skillIndex ?? index, targetUid: target?.uid || null }); if (game.skillUseLog.length > 200) game.skillUseLog.splice(0, game.skillUseLog.length - 200); }
function processDeathQueue() { if (!game || game.phase === 'ended' || game.manualPending || !game.pendingDeathTraits?.length) return false; game.manualPending = game.pendingDeathTraits.shift(); log('死亡時効果を手動裁定で処理：' + game.manualPending.skillName); renderPersist(); return true }
function activateTrait(h) { if (!game || !h || h.hp <= 0 || traitExhausted(h)) return; if (sateSealed(h) && selectableTraitIgnoringSate(h)) { sateBlocksTrait(h); renderPersist(); return } if (!selectableTrait(h)) return; let c = HERO_MAP[h.id]; h.traitUses = Number(h.traitUses || 0) + 1; game.actionBanner = { side: ownerOf(h), actorUid: h.uid, actorName: h.name, skillName: 'とくせい：' + c.traitName, description: c.trait, status: '発動中', resultLines: [] }; game.actionNameCharLog = game.actionNameCharLog || []; game.actionNameCharLog.push({ side: ownerOf(h), length: kanaCount(c.traitName) }); log(`${h.name}：とくせい「${c.traitName}」を発動宣言`); if (h.id === 2) { for (let ally of field(ownerOf(h))) { let old = ally.hp; ally.hp = Math.max(ally.hp, Math.ceil(ally.maxHp / 2)); if (ally.hp > old) log(`とくせい：${ally.name} HP ${old} → ${ally.hp}`) } game.actionBanner.status = '処理完了'; game.actionBanner.resultLines = game.log.slice(0, 6).reverse(); renderPersist(); return } if (h.id === 5) { if (game.phase !== 'select' || !game.players[ownerOf(h)].field.includes(h.uid)) { h.traitUses = Math.max(0, h.traitUses - 1); alert('「いそぎのようじ」はターン開始時、フィールドにいる場合のみ発動できます。'); return } game.players[ownerOf(h)].field = []; if (typeof plannedChoices !== 'undefined') plannedChoices = []; log('いそぎのようじ：フィールドの仲間全員をベンチへ戻した'); game.actionBanner.status = '処理完了'; game.actionBanner.resultLines = game.log.slice(0, 6).reverse(); renderPersist(); return } game.manualPending = { actorUid: h.uid, skillName: 'とくせい：' + c.traitName, description: c.trait, targetUid: field(ownerOf(h))[0]?.uid || game.players[ownerOf(h)].team.find(x => x.hp > 0)?.uid || null, consumeAction: c.traitName === 'やまぶし', traitActivation: true, resumePhase: game.phase }; if (game.actionBanner) game.actionBanner.status = '手動処理待ち'; renderPersist() }
function endAction(h) {
  if (!game || game.phase === 'ended') { renderPersist(); return } h.acted = true;
  if (h.predictedAction) h.predictedAction = null; // 予測対象が行動したら予測タグを消す
  // さかさづり: 水技を使わずに行動を終えたら失効。ただし発動者自身が
  // この行動で得た割引は「次に行動するとき」用なので当行動の終了では消さない。
  if (sakasazuriActive(h) && !(h.sakasazuriNextAction.grantedTurn === game.turn && h.sakasazuriNextAction.grantedByUid === h.uid)) expireSakasazuri(h);
  // かかえこみは吸った敵の攻撃行動が終わったら終了する（多段・全体でもその行動中は吸い続ける）。
  for (const p of game.players) for (const x of p.team) if (x.kakaekomi?.attackerUid === h.uid) clearKakaekomi(x, '攻撃を受け止めて終了した'); for (const p of game.players) for (const x of p.team) if (x.guardBody?.attackerUid === h.uid) { log(`${x.guardBody.kind === 'shitsuji' ? 'しつじのつとめ' : 'みんなのためなら'}：${x.name}の身代わりは攻撃を受け止めて終了した`); x.guardBody = null; } h.actionNameCursor = (game.actionNameCharLog || []).length; if (typeof sourceOnEndAction === 'function') sourceOnEndAction(h);
  if (h.marks > 0) { if(Array.isArray(h.c2Marks)&&h.c2Marks.length)challenge2Burst(h); else burst(h); }
  game.currentSkillSpecial = []; game.currentSkillActorUid = null;
  clearActionBans(h); // 次の行動1回分の制限（技封印・攻撃不可）はこの行動で消費
  h.attackHalfThisAction = false;
  h.prevActionSkillOrder = game.skillUseOrder || 0;
  h.banFireUntilAction = false; h.variableBanTrait = false; h.nextActionGuaranteed = false; h.buffs = h.buffs.filter(b => !b.variableDarkBuff);
  if (processDeathQueue()) return; if (!checkVictory()) nextActor(); renderPersist()
}
const doHit = async (h, t, power, trueDmg = 0, name = '持ち技') => await damage(h, t, power, trueDmg, { name });
async function attackAdjacent(h, t, value) { for (let a of enemyAdjacent(t).slice()) { if (a.hp > 0) await attackSplash(h, a, value) } }
async function attackSplash(h, target, amount) { if (target.hp <= 0) return; target = forceTauntTarget(h, target, { kakaekomi: true }); if (!target || target.hp <= 0) return; let d = applyDefencesSync(h, target, amount, '拡散攻撃'); directDamage(h, target, d, '拡散の確定ダメージ', false) }
function burnGroup(side) { return field(side).filter(h => h.burn > 0) }
function canAttack(h) { return !!h && h.hp > 0 }
// 36人×2技をカード本文に従って解決。
async function skillEffect(h, i, t) {
  let s = ownerOf(h), f = field(s), en = field(1 - s), id = baseCardId(h), shot = async (p, bonus = 0) => { if (t && t.hp > 0) await doHit(h, t, p, bonus, HERO_MAP[id].skills[i].name) };
  const originalSkillCount = HERO_MAP[h.id]?.skills?.length || 0, copied = i >= originalSkillCount ? h.copiedSkills?.[i - originalSkillCount] : null;
  if (copied?.momoExtra) {
    const src = copied.sourceId, si = copied.skillIndex ?? 0;
    if (src >= 1100 && src <= 1135 && typeof enemy1100SkillEffect === 'function') return await enemy1100SkillEffect(h, si, t, src);
    if (src >= 1200 && src <= 1235 && typeof challenge2SkillEffect === 'function') return await challenge2SkillEffect(h, si, t, src);
    if (src >= 1000 && src <= 1035 && typeof restoredSkillEffect === 'function') return await restoredSkillEffect(h, si, t, src);
    if (HERO_MAP[src]?.userAdded) return await executeImportedSkill(h, si, t, src);
    return await executeOfficialSkill(h, si, t, { ...copied.skill, copiedFrom: copied.sourceName, sourceId: src, skillIndex: si, momoExtra: true });
  }
  if (copied) return await executeOfficialSkill(h, i, t, { ...copied.skill, copiedFrom: copied.sourceName, sourceId: copied.sourceId, skillIndex: copied.skillIndex });
  if (id <= 101) return await executeImportedSkill(h, i, t);
  if (id >= 1100 && id <= 1135 && typeof enemy1100SkillEffect === 'function') return await enemy1100SkillEffect(h,i,t);
  if (id >= 1200 && id <= 1235 && typeof challenge2SkillEffect === 'function') return await challenge2SkillEffect(h,i,t);
  if (typeof restoredSkillEffect === 'function' && typeof RESTORED_IDS !== 'undefined' && RESTORED_IDS.has(id)) return await restoredSkillEffect(h, i, t);
  if (id >= 1000 && id <= 1035) return sourceManualSkill(h, i, t);
  if (!TARG[id]) return await executeImportedSkill(h, i, t);
  switch (id) {
    case 1000: if (i === 0) { await shot(60); magnet(t) } else f.forEach(x => buff(x, 'defense', 10, 1)); break;
    case 1001: if (i === 0) { await shot(70); if (t.marks) burst(t, 1) } else { await shot(90); burst(t) } break;
    case 1002: if (i === 0) { await shot(50); magnet(t) } else { magnet(t); let other = en.find(x => x.uid !== t.uid); if (other) magnet(other) } break;
    case 1003: if (i === 0) magnet(t); else if (t.marks) directDamage(h, t, 40, '断層解析', true); break;
    case 1004: if (i === 0) { await shot(60); magnet(t) } else if (t.marks) { await shot(50); t.banSkills = 1; log(`${t.name}の次の持ち技を封印`) } break;
    case 1005: if (i === 0) nextShield(t, 30); else await shot(80, t.marks ? 20 : 0); break;
    case 1006: if (i === 0) nextShield(t, 30); else await shot(70, field(s).some(x => wasAttacked(x)) ? 20 : 0); break;
    case 1007: if (i === 0) await shot(70, wasAttacked(f[0] || h) || en.includes(t) && wasAttacked(t) ? 20 : field(s).some(x => wasAttacked(x)) ? 20 : 0); else await shot(t.hp <= t.maxHp / 2 ? 110 : 90); break;
    case 1008: if (i === 0) { t = en.slice().sort((a, b) => a.hp - b.hp)[0]; await shot(70) } else { nextShield(t, 20); extraAttack(t, 10) } break;
    case 1009: if (i === 0) buff(h, 'defense', 20, 0); else await shot(60, wasAttacked(h) ? 30 : 0); break;
    case 1010: if (i === 0) heal(t, wasAttacked(t) ? 40 : 30); else { t.flags.counterReady = true; log(`${t.name}は反撃の準備をした`) } break;
    case 1011: if (i === 0) await shot(90, game.counterThisTurn[s] > 0 ? 20 : 0); else { await shot(100); heal(h, 10) } break;
    case 1012: if (i === 0) buff(t, 'defense', 10, 1); break;
    case 1013: if (i === 0) await shot(80); else draw(s); break;
    case 1014: if (i === 0) { await shot(60); await attackAdjacent(h, t, 15) } else heal(t, 10); break;
    case 1015: if (i === 0) draw(s); else heal(t, 10); break;
    case 1016: if (i === 0) heal(h, 10); else await shot(70); break;
    case 1017: if (i === 0) { await shot(50); await attackAdjacent(h, t, 20) } else if (en.length > 1) { let a = en[0], b = en[1], p = game.players[1 - s]; let ai = p.field.indexOf(a.uid), bi = p.field.indexOf(b.uid);[p.field[ai], p.field[bi]] = [p.field[bi], p.field[ai]]; log('潮目変更：敵2人の位置を交換') } break;
    case 1018: if (i === 0) { await shot(80); buff(t, 'defense', -10, 1) } else en.forEach(x => buff(x, 'attack', -10, 1)); break;
    case 1019: if (i === 0) { await shot(50); t.banSkills = 1; log(`${t.name}は次の行動順に持ち技を使えない`) } else { buff(t, 'attack', -10, 1); buff(t, 'defense', -10, 1) } break;
    case 1020: if (i === 0) await shot(80, weakened(t) ? 20 : 0); else buff(t, 'defense', -20, 1); break;
    case 1021: if (i === 0) ailment(t, 'poison'); else await shot(70, t.poison ? 10 : 0); break;
    case 1022: if (i === 0) { cure(t); heal(t, 20) } else { f.forEach(x => { for (let key of ['attack', 'defense']) { let debuffs = x.buffs.filter(b => b.stat === key && b.amount < 0 && b.until >= game.turn); if (debuffs.length) buff(x, key, Math.min(10, -debuffs.reduce((a, b) => a + b.amount, 0)), 1) } }) } break;
    case 1023: if (i === 0) await shot(100, sickness(t) && statDebuff(t) ? 30 : 0); else { await shot(60); if (sickness(t)) buff(t, 'defense', -10, 1) } break;
    case 1024: if (i === 0) { await shot(70); ailment(t, 'burn') } else searchDeck(s, c => /^[123]MP$/.test(c)); break;
    case 1025: if (i === 0) { await shot(80); ailment(t, 'burn') } else for (let x of en.slice()) if (x.burn) directDamage(h, x, 15, '残照', true); break;
    case 1026: if (i === 0) { await shot(60); ailment(t, 'burn'); await attackAdjacent(h, t, 20) } else { await shot(50); removeFromField(h); log(`${h.name}がベンチへ戻る`) } break;
    case 1027: if (i === 0) searchDeck(s, c => c === 'ほのおカード'); else heal(t, 30); break;
    case 1028: if (i === 0) await shot(70, t.burn ? 15 : 0); else { await shot(50); if (t.burn) heal(h, 20) } break;
    case 1029: if (i === 0) await shot(100, t.burn ? 20 : 0); else nextShield(t, 30); break;
    case 1030: if (i === 0) { await shot(40); if (t.hp > 0) await shot(40) } else buff(t, 'speed', 20, 1); break;
    case 1031: if (i === 0) await shot(70, game.players[s].attacks > 0 ? 20 : 0); else extraAttack(t, 20); break;
    case 1032: if (i === 0) { for (let n = 0; n < 3 && t.hp > 0; n++)await shot(35) } else { await shot(60); nextShield(h, 20) } break;
    case 1033: if (i === 0) { await shot(40); let ally = f.find(x => x.uid !== h.uid && x.hp > 0); if (ally) extraAttack(ally, 10) } else extraAttack(t, 20); break;
    case 1034: if (i === 0) searchDeck(s, c => /^[123]MP$/.test(c)); else heal(t, 30); break;
    case 1035: if (i === 0) await shot(70, game.players[s].attacks >= 3 ? 30 : 0); else { await shot(100); buff(h, 'defense', -10, 1) } break;
  }
}

// 公式No.1〜101の効果はカード本文を優先して処理する。曖昧な選択・コピー・巻き戻しは手動裁定へ送る。
function kanaCount(value) { const hira = String(value || '').replace(/[ァ-ヶ]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0x60)); return (hira.match(/[ぁ-ゖー]/g) || []).length }
function traitNameOf(h) { return h?.copiedTraitName || HERO_MAP[h?.id]?.traitName || '' }
function traitTextOf(h) { return h?.copiedTraitText || HERO_MAP[h?.id]?.trait || '' }
function officialTraitAttackBonus(h) {
  if (!game || !h || h.hp <= 0) return 0; const side = ownerOf(h), f = field(side), idx = f.findIndex(x => x.uid === h.uid), tn = traitNameOf(h); let b = 0;
  if (tn === 'いっぴきおおかみ' && idx >= 0 && f.length < 3) { const slots = fieldSlots(side), si = slots.findIndex(x => x && x.uid === h.uid); if (si >= 0) b += ((si === 0 || !slots[si - 1]) + (si === 2 || !slots[si + 1])) * 10 }
  if (tn === 'ツンデレ' && f.length >= 2) b += 20;
  if (tn === 'さんばんめ' && idx === 0) b += 10;
  if (tn === 'もう死んだのか？') b += game.players[1 - side].team.filter(x => x.hp <= 0).length * 10;
  if (tn === 'たびびと' && h.enteredTurn === game.turn && !h.wasInFieldPreviousTurn) b += 10;
  { const myIdx = game.players[side].field.indexOf(h.uid), foeUid = game.players[1 - side].field[myIdx], foe = game.players[1 - side].team.find(x => x.uid === foeUid); if (traitNameOf(foe) === '戦わずして') b -= 10 }
  return b
}
function officialTraitDefenseBonus(h) {
  if (!game || !h || h.hp <= 0) return 0; const side = ownerOf(h), f = field(side), tn = traitNameOf(h); let b = 0;
  if (tn === 'ツンデレ' && f.length === 1) b += 10;
  if (tn === 'ガーデニング' && (game.lastSkillSpecial || []).includes('葉っぱ')) b += 10;
  return b
}
function officialTraitSpeedBonus(h) { if (!game || !h || h.hp <= 0) return 0; return 0 }
function officialTraitDamageReduce(actor, target, amount, options = {}) {
  if (!target || !actor) return amount; const tn = traitNameOf(target), name = String(options.name || ''); let reduce = 0;
  if (tn === 'たいいくがよかった') { const n = kanaCount(name); if (n >= 8 && n <= 10) reduce += 10; else if (n > 10) reduce += 20 }
  if (tn === 'しゅっぱんしゃ') { const side = ownerOf(target), events = (game.actionNameCharLog || []).slice(Number(target.actionNameCursor || 0)).filter(x => x.side !== side); const n = events.reduce((a, x) => a + x.length, 0); if (n >= 24 && n <= 30) reduce += 20; else if (n > 30) reduce += 30 }
  if (reduce) { log(`とくせい：${target.name}「${tn}」で被ダメージ−${reduce}`); amount = Math.max(0, amount - reduce) }
  return amount
}
function officialTraitOnHit(actor, target, amount, options = {}) {
  if (!actor || !target || ownerOf(actor) === ownerOf(target)) return; const tn = traitNameOf(target), side = ownerOf(target), f = game.players[side].team, slots = fieldSlots(side);
  if (tn === 'せんもんかには') { directDamage(target, actor, 10, `とくせい：${target.name}「せんもんかには」`, false) }
  if (slots.some(x => x && x.uid === target.uid)) { for (const guard of f) { if (guard.hp <= 0 || traitNameOf(guard) !== 'こいするおとめ') continue; const gi = slots.findIndex(x => x && x.uid === guard.uid); if (gi < 0) continue; const protectedUnit = gi > 0 ? slots[gi - 1] : slots[gi + 1]; if (protectedUnit && protectedUnit.uid === target.uid) { directDamage(guard, actor, 30, `とくせい：${guard.name}「こいするおとめ」`, false); break } } }
}
function officialTraitAfterAttack(actor, target, options = {}) {
  if (!actor || !target || target.hp <= 0 || actor.variableBanTrait) return; const tn = traitNameOf(actor);
  if (['こねこのひとみ', 'こねこ', 'マジシャン', 'ここが〇〇だから、この式がこうなるでしょ？', 'さいようしないでください、たたかいたくありません'].includes(tn) && sateBlocksTrait(actor)) return;
  if (tn === 'こねこのひとみ' || tn === 'こねこ') { if (luckRoll(actor, .2)) { log(`とくせい：${actor.name}「${tn}」が発動`); banAttackNextAction(target) } }
  if (tn === 'マジシャン') { const triggered = luckRoll(actor, .2); log(`とくせい：${actor.name}「マジシャン」20%判定：${triggered ? '成功' : '不発'}`); if (triggered) { ailment(target, 'confusion'); log(`「マジシャン」の効果で${target.name}にこんらんを付与`) } }
  if (tn === 'ここが〇〇だから、この式がこうなるでしょ？') { if (luckRoll(actor, .1)) { ailment(target, 'confusion'); log(`とくせい：${actor.name}「${tn}」で${target.name}にこんらんを付与`) } }
  if (tn === 'さいようしないでください、たたかいたくありません') { if (roll(.5)) { heal(actor, 10); log(`とくせい：${actor.name}「${tn}」で自身のHP+10`) } else { actor.nextIn.push(10); log(`とくせい：${actor.name}「${tn}」で次に受けるダメージ-10`) } }
}
function officialTraitOnEnter(h, firstEntry = false) {
  if (!game || !h || h.hp <= 0) return; const tn = traitNameOf(h), side = ownerOf(h), f = field(side), neighbors = adjacentUnits(h);
  if (tn === 'キャラバン') draw(side, 1);
  if (tn === 'はやおき') searchDeck(side, c => /^[123]MP$/.test(c));
  if (tn === 'フィルン') for (const x of f) heal(x, 10);
  if (tn === 'ふうじんみならい') for (const x of f) buff(x, 'speed', 10, 1);
  if (tn === 'みお' && luckRoll(h, .5)) heal(h, 10);
  if (tn === 'きゅーた' || tn === 'マンジャ') { const pool = neighbors.slice().sort((a, b) => a.hp - b.hp); if (pool[0]) heal(pool[0], 10) }
  if (tn === 'みらい') for (const x of neighbors) if (stat(x, 'defense') <= stat(h, 'defense')) heal(x, 10);
  if (tn === 'あとつぎ' && firstEntry && game.players[side].team.some(x => x.uid !== h.uid && x.hp <= x.maxHp * .1)) { h.baseA += 10; log(`とくせい：${h.name}「あとつぎ」でこうげき＋10（恒久）`) }
  if (tn === 'もうそうへき' && firstEntry) { const cands = field(1 - side).flatMap(e => (HERO_MAP[e.id]?.skills || []).map((skill, skillIndex) => ({ sourceId: e.id, sourceName: e.name, skillIndex, skill })).filter(c => !REPEAT_EXCLUDED_SKILLS.has(c.skill.name))); if (cands.length && (h.copiedSkills || []).filter(x => !x.momoExtra).length < 2) { const c = cands[rand(cands.length)]; h.copiedSkills = h.copiedSkills || []; h.copiedSkills.push({ sourceId: c.sourceId, sourceName: c.sourceName, skillIndex: c.skillIndex, skill: cloneJson(c.skill) }); log(`とくせい：${h.name}「もうそうへき」→ ${c.sourceName}「${c.skill.name}」が使えるようになった`) } else log(`とくせい：${h.name}「もうそうへき」コピーできる敵の技がない`) }
  if (tn === 'なりすまし') { const pool = [...field(0), ...field(1)].filter(x => x.uid !== h.uid); if (pool.length) { const picked = pool[rand(pool.length)]; h.copiedTraitName = traitNameOf(picked); h.copiedTraitText = traitTextOf(picked); log(`とくせい：${h.name}「なりすまし」→ ${picked.name}のとくせい「${h.copiedTraitName || 'なし'}」をコピー`) } }
  if (tn === 'みぃ' && h.maxHp > 0) h.turnStartHp = h.hp;
}
function potionMasterTurnStart() { if (!game) return; for (let side = 0; side < 2; side++) for (const h of field(side)) { if (traitNameOf(h) !== 'ポーションマスター' || h.hp <= 0) continue; const seq = ['attack', 'defense', 'speed'], names = { attack: 'こうげき', defense: 'ぼうぎょ', speed: 'すばやさ' }; const stage = Number(h.potionStage || 0), key = seq[stage]; if (key === 'attack') h.baseA += 10; else if (key === 'defense') h.baseD += 10; else h.baseS += 10; h.potionStage = (stage + 1) % 3; log(`とくせい：${h.name}「ポーションマスター」${names[key]}＋10（攻${stat(h,'attack')}・防${stat(h,'defense')}・速${stat(h,'speed')}）`); const healed = luckRoll(h, .1); log(`ポーションマスター回復判定 10%：${healed ? '成功' : '不発'}`); if (healed) { h.maxHp += 10; heal(h, 10); log(`${h.name}の最大HP＋10`) } } }
function officialTraitTurnStart() {
  if (!game) return; for (let side = 0; side < 2; side++) {
    const f = field(side); for (const h of f) {
      const tn = traitNameOf(h);
      if (tn === '運命のコイン') buff(h, 'attack', roll(.5) ? 20 : -20, 0);
      if (tn === 'ゆめみのささやき') { const neighbor = adjacentUnits(h)[0]; if (neighbor) { const st = ['attack', 'defense', 'speed'][rand(3)]; buff(neighbor, st, 10, 0); log(`とくせい：${h.name}「ゆめみのささやき」→ ${neighbor.name}の${st}＋10`) } }
      if (tn === 'げいじゅつか') { if (roll(.5)) { buff(h, 'attack', 20, 0); buff(h, 'defense', -20, 0) } else { buff(h, 'attack', -20, 0); buff(h, 'defense', 20, 0) } }
    }
  }
  if (game.turn % 2 === 0) { for (let side = 0; side < 2; side++)for (const h of field(side)) { const tn = traitNameOf(h); if (tn === 'しんきろうに魅せられて') { const pool = field(1 - side); if (pool.length) directDamage(null, pool[rand(pool.length)], 10, `とくせい：${h.name}「${tn}」`, false) } if (tn === 'マッドサイエンス') { const pool = [...field(0), ...field(1)]; if (pool.length) directDamage(null, pool[rand(pool.length)], 10, `とくせい：${h.name}「${tn}」`, false) } } }
  for (let side = 0; side < 2; side++)for (const h of field(side)) if (traitNameOf(h) === 'こどものえがお') for (const x of field(side)) if (x.uid !== h.uid && x.maxHp < h.maxHp) heal(x, 10)
}
function officialTraitAtAction(h) { if (!h || h.hp <= 0 || h.variableBanTrait) return; const tn = traitNameOf(h); if (tn === 'ラッキー！') { if (sateBlocksTrait(h)) return; const pool = field(1 - ownerOf(h)); if (pool.length) { const t = pool[rand(pool.length)]; directDamage(h, t, 10, `とくせい：${h.name}「ラッキー！」`, false) } } }
function isAttackSkill(skill) { if (skill?.name === 'マジックミラー') return false; const d = String(skill?.desc || ''); return /\d+\s*ダメージ|\]ダメージ|を敵に与える|HP\s*[-−]\s*\d+|攻撃のダメージ|確定\d+ダメージ/.test(d) || ['damage', 'true_damage'].includes(skill?.effect?.type) }
function skillTargetType(h, skill, index = 0) {
  const d = String(skill?.desc || ''), name = String(skill?.name || ''); if (name === 'みがわり' || name === 'かかえこみ' || name === 'みんなのためなら' || name === 'ぎたい' || name === 'からっかぜ' || name === 'そうぞう' || name === 'ヒトじゃないからわかること' || name === 'しつじのつとめ') return 'self'; if (name === 'どろぬま' || name === '「食事」として見るまものがく') return 'none'; if (name === 'マジックミラー') return 'enemy'; if (name === 'ねむりのもり' || name === 'うたたね') return 'none'; if (name === 'おとめのいのり' || name === 'ながいはり') return 'enemy'; if (skill?.sourceId && TARG[skill.sourceId]?.[skill.skillIndex ?? 0]) return TARG[skill.sourceId][skill.skillIndex ?? 0]; if (!skill?.copiedFrom && baseCardId(h) >= 1000 && TARG[baseCardId(h)]?.[index]) return TARG[baseCardId(h)][index];
  if (name === 'なかよくなる') return 'none';
  if (name === 'けっかい') return 'none'; // 味方2人は発動後に選択する
  if (name === 'かがりび' || name === 'てらす') return 'none'; // 敵全体のやみ技への全体効果で対象選択なし
  if (name === 'まほうのなわ' || name === 'ていねいさ') return 'none'; // 向かいにいる敵が自動対象
  if (['シータを求めよ', 'トリックスター', 'まほうのわな', 'いかく', 'しろい山ぎわ'].includes(name)) return 'none'; // 手順6宣言技（向かい/全体/ランダムが自動対象）
  if (['さくしゃの都合', 'ぬすみどり', '「仲間」のけはい', 'ゆめあるき', 'すわりこみ', 'おくりだし', 'じっけんのきろく', 'かんさつにっき', 'めもちょう', 'アンコール', 'とくをつむ', 'おそなえもの', 'ねこのおどりば', 'なつまつり', 'はっぱのうちわ', 'ふぶき', 'ぼうけんしん', 'ざいこかくにん', 'おおかみしょうねん', 'フーセンガム', 'かみふぶき', 'とじこみ', 'リユース', 'かいとり', 'ふなたび', 'しょうじきもの'].includes(name)) return 'none'; // 発動後に選択／全体効果
  if (['きょうしむけフォーラム', 'ひつじがいっぴき', 'デッサン', 'かんがえごと', 'うそつき', 'なにがでるかな'].includes(name)) return 'self';
  if (name === 'おいうち' || name === 'おひるね同好会') return 'any';
  if (name === 'だいこんせん') return 'none';
  if (name === 'イカサマ' || name === 'こううんのめがみ' || name === 'くもがくれ') return 'none'; // 味方全体／自分への効果で対象選択なし
  if (name === 'おとしあな') return 'enemy';
  if (name === 'みぬき' || name === 'みらいよち') return 'enemy'; // 選択／指定した敵1人
  if (name === '「さて―」') return 'enemy'; // 手順6宣言で敵1人を指定
  if (name === 'ラブレター...？') return 'none'; // 次に行動する敵が自動対象
  if (name === 'タイムセール' || name === 'きょうふう' || name === 'さかさづり') return 'none'; // 陣営／フィールド味方全体への効果で対象選択なし
  if (name === 'こもり' || name === 'どくをもって' || name === 'おにほめ！') return 'ally';
  if (name === 'めざまし止めなきゃ') return 'none'; // ランダムな敵が自動対象
  if (/フィールドにいるキャラクターの中から誰か一人|フィールドにいるキャラクターの中から一人/.test(d)) return 'any';
  if (/敵全体|敵全員|敵のキャラクター全員|フィールド上の敵全員|すべての敵|全ての敵|フィールド上の全て|フィールド上のすべて|味方全員|味方全て|味方キャラクター全員|味方のキャラクター全員|フィールドに出ている味方キャラクター全員|すべての仲間|全ての仲間|両軍全員/.test(d)) return 'none';
  if (/フィールド上(?:にいる|の)キャラクター.{0,12}(?:誰か)?(?:1人|一人|1体|一体)|キャラクター一人/.test(d)) return 'any';
  if (/味方|仲間/.test(d) && !/(敵|相手)/.test(d)) return /(?:1人|一人|1体|一体)/.test(d) ? 'ally' : 'none';
  // 敵へのダメージ・攻撃不可・HP減少が主文の技は、文中に「このキャラクター」への
  // 言及（対象の説明や自分のデメリット等）があっても敵対象。従来は一律 self 判定で、
  // 確定ダメージ等が使用者自身に適用されていた（青ののはら・とりつき・たねまき等）。
  if (/敵を、|敵に確定|敵に\d|敵に\[|敵のHPを?\s*[-−]|敵1人は|敵が、その|その敵のHP/.test(d)) return 'enemy';
  if (/このキャラクター|自分自身|自身/.test(d) && !/(敵|相手|味方|仲間)のキャラクター/.test(d)) return 'self';
  if (/次に受ける(?:攻撃|ダメージ)|敵の攻撃を受けない|攻撃を受けない/.test(d) && !/(敵|相手|味方|仲間)のキャラクター1人/.test(d)) return 'self';
  if (/山札から|カードを引く|手札を/.test(d) && !/(敵|相手|味方|仲間)のキャラクター/.test(d)) return 'none';
  return skill?.target || 'enemy'
}
function officialSkillNeedsManual(skill) { if (PREDICT_SKILLS.has(skill?.name)) return game?.mode === 'local' || game?.mode === 'online'; if (skill?.name === '「さて―」') return game?.mode === 'local'; if (skill?.name === 'ラブレター...？') return false; if (AUTO_OFFICIAL_SKILLS.has(skill?.name)) return false; if (DECLARE_SKILL_NAMES.has(skill?.name) && /手順6/.test(String(skill?.desc || ''))) return false; const d = String(skill?.desc || ''); return /コピー|使えるようになる|同じとくせい|同じ技|状態を.{0,8}戻す|前ターン終了時|好きなステータス|どちらか|いずれかを選択|選択する|入れ替え|手順\d+|相手プレイヤーに宣言|発動するか選択|そのうち\d+枚|確率|%|サイコロ|方位磁針|ふなよい/.test(d) }
function canAutoResolveOfficialSkill(skill) { const d = String(skill?.desc || ''), n = String(skill?.name || ''); if (AUTO_OFFICIAL_SKILLS.has(n)) return true; if (n === 'ラブレター...？') return true; if (DECLARE_SKILL_NAMES.has(n) && /手順6/.test(d)) return !(n === '「さて―」' && game?.mode === 'local'); if (PREDICT_SKILLS.has(n)) return game?.mode !== 'local' && game?.mode !== 'online'; if (n === 'みがわり' || n === 'かがりび' || n === 'てらす' || n === 'かかえこみ' || n === 'たかいたか～い' || n === 'ながいはり' || n === 'うたたね' || n === 'ねむりのもり' || n === 'おとめのいのり') return true; if (officialSkillNeedsManual(skill)) return false; return /\d+\s*ダメージ|HP\s*[+＋−-]\s*\d+|HPを.{0,12}回復|最大値の半分まで回復|(?:こうげき|攻撃|ぼうぎょ|防御|すばやさ|素早さ)\s*[+＋−-]\s*\d+|(?:やけど|どく|ねむり|こんらん|みりょう)】?(?:状態|にする|を付与)|状態異常を\d*つ?解除|山札から.{0,12}枚|カードを\d+枚引く|攻撃できなく|行動できなく|攻撃を受けない|次に受ける攻撃.{0,10}(?:防ぐ|無効)|ベンチに戻る|ベンチに戻す|最大HP\s*[+＋−-]\s*\d+|ダメージ.{0,8}[+＋−-]\s*\d+/.test(d) }
function canAiUseSkill(h, skill, index) { if (PREDICT_SKILLS.has(skill?.name)) return false; // 情報取得技はAIに機械的意味がないため使わない
  if (skill?.name === 'ラブレター...？') return false; // プレイヤーのキャラを奪うためAIは使わない
  if (isMandatoryDeclareSkill(h, skill)) return false; // 通常行動では使わず、宣言ステップでAIが自動宣言する
  if (skill?.momoExtra) return skill.sourceId <= 101 ? canAutoResolveOfficialSkill(skill) : true; if (h.id <= 101) return canAutoResolveOfficialSkill(skill); if (typeof RESTORED_IDS !== 'undefined' && RESTORED_IDS.has(baseCardId(h)) && index === 0) return true; return !!TARG[baseCardId(h)] || skill?.effect?.type !== 'manual' }
function targetOfAssist(name) { return ['いずみのみず', 'にがいお茶', 'つちのかたまり', 'かみなりのたね', 'かんぽうゼリー', '市販結界装置'].includes(name) ? 'ally' : 'none' }
// チャレンジ編成は通常対戦の青チーム編成とは完全に独立し、Lv.1/Lv.2別に保持する。
// 保存形式: challengePicks: { 1: [6人], 2: [6人] }（旧形式の配列は ui.js の
// ensureChallengeFormationState がレベル別へ移行する）。
function saveConfig() { try { localStorage.setItem('tcg_vivid_config', JSON.stringify({ picks: config.picks, casualPicks: config.casualPicks, mode: config.mode, aiDifficulty: config.aiDifficulty || 'easy', ruleMode: config.ruleMode === 'casual' ? 'casual' : 'official', momoBuilds: [0, 1].map(s => cleanMomoBuild(config.momoBuilds?.[s])), challengePicks: config.challengePicks && typeof config.challengePicks === 'object' && !Array.isArray(config.challengePicks) ? { 1: Array.isArray(config.challengePicks[1]) ? config.challengePicks[1].slice() : null, 2: Array.isArray(config.challengePicks[2]) ? config.challengePicks[2].slice() : null } : Array.isArray(config.challengePicks) ? config.challengePicks.slice() : null })) } catch (e) { } if (typeof accountMarkDirty === 'function') accountMarkDirty() }
function persist() { if (!game || game.mode === 'online') return; try { localStorage.setItem(LSKEY, JSON.stringify(game)) } catch (e) { } }
function renderPersist() { render(); persist(); }
function cloneJson(value) { return JSON.parse(JSON.stringify(value)); }
// localStorageのJSON読み書き。読みは壊れた保存で例外を投げる（呼び出し側で
// 捕捉する従来形）、書きは失敗を握りつぶす従来形のみに使う。
function readJsonStorage(key) { return JSON.parse(localStorage.getItem(key) || 'null'); }
function writeJsonStorage(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch (_) {} }
function restore() {
  try {
    let c = JSON.parse(localStorage.getItem('tcg_vivid_config') || 'null');
    if (c && c.picks?.every(p => p.length === 6)) config = { ...config, ...c, casualPicks: c.casualPicks?.every(p => p.length === 3) ? c.casualPicks : c.picks.map(p => p.slice(0, 3)), aiDifficulty: ['easy','normal','hard'].includes(c.aiDifficulty) ? c.aiDifficulty : 'easy', ruleMode: c.ruleMode === 'casual' ? 'casual' : 'official', momoBuilds: [0, 1].map(s => cleanMomoBuild(Array.isArray(c.momoBuilds) ? c.momoBuilds[s] : null)), challengePicks: Array.isArray(c.challengePicks) && c.challengePicks.every(n => Number.isSafeInteger(n) && n > 0) ? c.challengePicks.slice() : c.challengePicks && typeof c.challengePicks === 'object' ? { 1: Array.isArray(c.challengePicks[1]) && c.challengePicks[1].every(n => Number.isSafeInteger(n) && n > 0) ? c.challengePicks[1].slice() : null, 2: Array.isArray(c.challengePicks[2]) && c.challengePicks[2].every(n => Number.isSafeInteger(n) && n > 0) ? c.challengePicks[2].slice() : null } : null };
    let saved = JSON.parse(localStorage.getItem(LSKEY) || 'null');
    if (saved?.players?.length === 2 && saved.mode !== 'online' && ['select', 'acting', 'handoff', 'ended'].includes(saved.phase)) {
      game = saved;
      game.exceedUsedTargets = Array.isArray(game.exceedUsedTargets) ? game.exceedUsedTargets : [[], []];
      delete game.pendingArmor;
      game.pendingDeathTraits = game.pendingDeathTraits || [];
      game.declarePrompt = game.declarePrompt && game.declareFlow ? game.declarePrompt : null;
      game.declareFlow = game.declarePrompt ? game.declareFlow : null;
      game.declareSeq = Number(game.declareSeq || 0);
      game.log = Array.isArray(game.log) ? game.log : [];
      let staleCharacterNames = false;
      // 旧形式（詰めた uid リスト）の保存データもスロット配列へ正規化する。
      if (Array.isArray(game.planned)) game.planned = game.planned.map(x => Array.isArray(x) ? normalizeFieldSlots(x) : x);
      for (let p of game.players) {
        if (Array.isArray(p.field) && p.field.length) p.field = normalizeFieldSlots(p.field);
        p.usedMagicArmor = !!(p.usedMagicArmor ?? p.usedArmor); delete p.usedArmor;
        p.himeField = Array.isArray(p.himeField) ? p.himeField.filter(e => e && Number.isFinite(e.expiresTurn)) : [];
        p.handSort = ['drawn', 'type', 'mp'].includes(p.handSort) ? p.handSort : 'drawn';
        p.handSortOrder = ['asc', 'desc'].includes(p.handSortOrder) ? p.handSortOrder : 'asc';
        for (let h of p.team) {
          delete h.armor; delete h.armorPref;
          const canonicalName = HERO_MAP[h.id]?.name;
          if (canonicalName && h.name !== canonicalName) { h.name = canonicalName; staleCharacterNames = true; }
          h.usedSkills = h.usedSkills || {}; h.traitUses = Number(h.traitUses || 0);
          if (h.tauntTurn === undefined) h.tauntTurn = -1;
          if (h.banAttackTurn === undefined) h.banAttackTurn = -1;
          if (h.skipNextAction === undefined) h.skipNextAction = 0;
          if (h.combustion === undefined) h.combustion = 0;
          if (h.turnStartHp === undefined) h.turnStartHp = h.hp;
          if (h.damageTakenThisTurn === undefined) h.damageTakenThisTurn = 0;
          if (h.fukutsuUsed === undefined) h.fukutsuUsed = false;
          if (h.actionNameCursor === undefined) h.actionNameCursor = 0;
          if (h.wasInFieldPreviousTurn === undefined) h.wasInFieldPreviousTurn = false;
        }
      }
      if (staleCharacterNames) {
        // 保存データに旧ID対応の名前が残っている場合、過去ログも誤表記の可能性があるため消去する。
        game.log = [];
        log('キャラクター名をカードIDに合わせて修正しました。旧名で記録されたログは正確性を保証できないため消去しました。');
        const actor = unitByUid(game.actionBanner?.actorUid);
        if (actor) game.actionBanner.actorName = actor.name;
        if (game.actionBanner) game.actionBanner.resultLines = game.log.slice(0, 6).reverse();
        if (game.pendingSacrifice?.candidates) game.pendingSacrifice.candidates = game.pendingSacrifice.candidates.map(c => { const h = unitByUid(c.uid); return h ? { ...c, name: h.name } : c; });
      }
      waiting = false;
      if (staleCharacterNames) persist();
      if (game.phase === 'acting' && game.current?.side === 1 && game.mode === 'ai' && !game.declarePrompt) setTimeout(takeAiAction, AI_ACTION_DELAY_MS);
      else if (game.phase === 'acting' && !game.declarePrompt && game.current && unitByUid(game.current.uid)?.declaredSkill?.turn === game.turn) setTimeout(() => { if (game?.phase === 'acting' && !waiting) nextActor(); }, 300);
    }
  } catch (e) { console.warn('保存データ復元失敗', e) }
}
