/* 手動裁定の自動化（A/B）・手順6宣言ステップ — engine.js から切り出し（2026-12-21 分割案A） */
'use strict';
// ===== 手動裁定の自動化（2026-12-17、A:既存機構 / B:選択UI） =====
// 原文は data.js の desc（控え: assets/data/official_cards.json）を正とする。判断事項は CHANGELOG 参照。
const AUTO_OFFICIAL_SKILLS = new Set(['はりねずみのジレンマ', 'さくしゃの都合', 'ぬすみどり', '「仲間」のけはい', 'ゆめあるき', 'こもり', 'すわりこみ', 'じっけんのきろく', 'とくをつむ', '電子レンジでゆでたまご', 'おそなえもの', 'ねこのおどりば', 'なつまつり', 'じゆうけんきゅう', 'かんさつにっき', 'むしくいどんぐり', 'めもちょう', 'おにほめ！', 'きゃくよせ', 'しりこだま', 'はっぱのうちわ', 'どくをもって', 'しょほうせん', 'ふぶき', 'きょうしむけフォーラム', '4かいきくなら', 'アンコール', 'ぼうけんしん', 'おくりだし', 'くうそうせかい', 'くるみわりにんぎょう', 'なにがでるかな', 'うそつき', 'ひつじがいっぴき', 'おおかみしょうねん', 'フーセンガム', 'ざいこかくにん', 'けいえいじゅつ', 'おいうち', 'かみふぶき', 'とじこみ', 'デッサン', 'リユース', 'かいとり', 'ふなたび', 'むばんそうチェロくみきょく', 'しょうじきもの', 'かんがえごと', 'かじばのばかぢから', 'どろぬま', 'みんなのためなら', 'ぎたい', 'からっかぜ', 'そうぞう', 'ヒトじゃないからわかること', 'しつじのつとめ', 'マジックミラー', '「食事」として見るまものがく', 'だいこんせん', 'かやくだま', 'なかよくなる', 'イカサマ', 'こううんのめがみ', 'くもがくれ', 'おとしあな', 'タイムセール', 'きょうふう', 'さかさづり', 'ラブレター...？']);
// ===== 手順6宣言ステップ（2026-12-18、群1 17件＋アオバ1件） =====
// 処理順: 状態異常ダメージ → 補助申告 → 超過宣言 → 手順6宣言 → 行動順決定・行動。
// 補助（かみなりのたねのすばやさ+30、流れる魔力のMP-1等）と超過（賦活醒の
// ステータス2倍・共通効果の行動不可）が確定した後に宣言するため、宣言可否・
// コスト・行動順すばやさはそれらを反映した値で判定する。
// 宣言した技はそのターンのそのキャラクターの行動として消費し、コストは宣言時に
// 支払う。行動順に効く効果（確定先手/後手、攻撃対象外、銀の弾丸の行動不可、
// まほうのわなの攻撃不可、いかくのすばやさ-10、トリックスターの全員50、
// ミズゴケ70・しろい山ぎわ90）は宣言時に適用し、ダメージはそのキャラクターの
// 行動順（確定先手/後手・行動順すばやさで決まる位置）で解決する。
// 確定先手同士・確定後手同士は行動順すばやさの高い順（同値はランダム）。
// トリックスター/ミズゴケ/しろい山ぎわのすばやさ設定は行動順決定にのみ効き、
// ステータス自体は変えない。設定同士・いかくとの競合は宣言順（後の宣言が優先）。
// No.82アオバ「きれいな花には」は原文に手順6文がないため、宣言ステップでも
// 宣言でき（確定先手30）、通常行動でも使える（30ダメージのみ、先手なし）。
// 「さて―」も宣言技（AI戦のみ自動化。対人戦は秘匿が成立するため手動裁定）。
const DECLARE_SKILL_NAMES = new Set(['かくれんぼ', 'きれいな花には', 'シータを求めよ', 'トリックスター', '銀の弾丸', 'ミズゴケのいわ', 'いあいぎり', 'まほうのわな', 'いかく', 'マダケ', 'しろい山ぎわ', '「さて―」']);
const DECLARE_DAMAGE = { 'かくれんぼ': 80, 'きれいな花には': 30, 'ミズゴケのいわ': 60, 'いあいぎり': 70, 'マダケ': 70 };
function declareSkillInfo(h, skill) {
  if (!skill || !DECLARE_SKILL_NAMES.has(skill.name)) return null;
  if (skill.name === '「さて―」' && game?.mode === 'local') return null; // 対人戦は手動裁定
  const sourceId = skill.sourceId ?? h?.id;
  const mandatory = /手順6/.test(String(skill.desc || ''));
  const optional = !mandatory && skill.name === 'きれいな花には' && sourceId === 82;
  if (!mandatory && !optional) return null;
  const kind = skill.name === 'かくれんぼ' ? 'choice'
    : skill.name === '銀の弾丸' || skill.name === '「さて―」' ? 'target'
    : ['まほうのわな', 'いかく'].includes(skill.name) ? 'opposite'
    : ['シータを求めよ', 'トリックスター', 'しろい山ぎわ'].includes(skill.name) ? 'none'
    : 'damage';
  return { name: skill.name, kind, mandatory, optional, amount: DECLARE_DAMAGE[skill.name] || 0, sourceId };
}
function isDeclareSkill(h, skill) { return !!declareSkillInfo(h, skill) }
function isMandatoryDeclareSkill(h, skill) { return !!declareSkillInfo(h, skill)?.mandatory }
function oppositeUnit(h) {
  if (!h || !game) return null;
  const side = ownerOf(h), slot = fieldSlotIndex(side, h.uid);
  return slot >= 0 ? fieldSlots(1 - side)[slot] : null;
}
function orderSpeed(h) {
  if (!h || !game) return 0;
  const eff = h.declareOrderSpeed?.turn === game.turn ? h.declareOrderSpeed : null;
  let base = eff ? eff.value : stat(h, 'speed');
  const delta = h.declareOrderDelta?.turn === game.turn ? h.declareOrderDelta : null;
  // いかくの-10はステータスにも入るため、設定値（50/70/90）が後から宣言された
  // 場合は二重に引かない。設定より後に宣言されたいかくだけ設定値から引く。
  if (eff && delta && delta.seq > eff.seq) base += delta.amount;
  return Math.max(0, base);
}
function declareBlockReason(h, skill, index) {
  const info = declareSkillInfo(h, skill);
  if (!info) return '宣言技ではない';
  const side = ownerOf(h);
  if (!h || h.hp <= 0 || !isOnField(h)) return 'フィールドにいない';
  if (h.acted) return '行動済み';
  if (h.declaredSkill?.turn === game.turn) return '宣言済み';
  if (h.exceedPenaltyTurn === game.turn) return '超過共通効果で行動不可';
  if ((h.skipNextAction || 0) > 0) return '行動不能';
  if (h.actionBanFromTurn !== undefined && h.actionBanFromTurn <= game.turn && game.turn <= (h.actionBanUntilTurn || 0)) return '行動不可';
  if (h.sleep && !['ねむりひめ', 'そろそろ起きなきゃ'].includes(traitNameOf(h))) return 'ねむり中';
  if (skillBanned(h)) return '技封印中';
  if (skillExhausted(h, skill, index)) return '使用回数上限';
  if (h.banFireUntilAction && (skill.special || []).includes('ほのお')) return 'ほのお封じ中';
  if (attackBanned(h) && info.kind === 'damage') return '攻撃不可';
  if (!getPayment(side, skill, h)) return 'コスト不足';
  if (info.kind === 'opposite' && !oppositeUnit(h)) return '向かいに敵がいない';
  if ((info.kind === 'damage' || info.kind === 'target' || info.kind === 'choice') && !field(1 - side).length) return '敵がいない';
  if (info.kind === 'damage' && field(1 - side).every(f => declareUntargetable(f))) return '攻撃できる敵がいない';
  return null;
}
function declarableSkills(side) {
  const out = [];
  for (const h of field(side)) {
    battleSkills(h).forEach((skill, index) => {
      const info = declareSkillInfo(h, skill);
      if (!info) return;
      out.push({ uid: h.uid, charName: h.name, index, skill, info, reason: declareBlockReason(h, skill, index) });
    });
  }
  return out;
}
function declareTargetPool(h, info) {
  const side = ownerOf(h);
  let pool = field(1 - side).filter(x => x.hp > 0);
  if (info.kind === 'damage' || info.kind === 'choice') {
    const taunts = activeTaunts(side);
    if (taunts.length) pool = pool.filter(x => taunts.some(t => t.uid === x.uid));
    pool = pool.filter(x => !declareUntargetable(x));
  }
  return pool;
}
function applyDeclaration(side, uid, index, targetUid = null, choice = null) {
  const h = game.players[side]?.team.find(x => x.uid === uid);
  if (!h) return false;
  const skill = battleSkill(h, index), info = declareSkillInfo(h, skill);
  if (!info || declareBlockReason(h, skill, index)) return false;
  let target = targetUid ? unitByUid(targetUid) : null;
  if (info.kind === 'opposite') target = oppositeUnit(h);
  if (info.kind === 'damage' || info.kind === 'target' || (info.kind === 'choice' && choice === 'first')) {
    if (!target || !declareTargetPool(h, info).some(x => x.uid === target.uid)) return false;
  }
  if (info.kind === 'choice') {
    if (choice !== 'first' && choice !== 'back') return false;
    if (choice === 'first' && attackBanned(h)) return false;
  }
  const payment = getPayment(side, skill, h);
  if (!payment) return false;
  consume(side, payment); consumeSakasazuri(h, skill);
  if (skillUseLimit(skill) !== null) { h.usedSkills = h.usedSkills || {}; h.usedSkills[index] = Number(h.usedSkills[index] || 0) + 1 }
  game.declareSeq = (game.declareSeq || 0) + 1;
  const seq = game.declareSeq;
  h.declaredSkill = { turn: game.turn, name: skill.name, index, targetUid: target?.uid || null, choice, sourceId: info.sourceId, seq };
  const setPriority = (priority) => { h.declarePriority = priority; h.declarePriorityTurn = game.turn; };
  const setUntargetable = (reason) => { h.declareUntargetableTurn = game.turn; h.declareUntargetableReason = reason; h.immuneTurn = game.turn; };
  log(`${side ? '赤' : '青'} ${h.name}：手順6宣言「${skill.name}」${info.kind === 'choice' ? (choice === 'first' ? '（確定先手で敵に80ダメージ）' : '（確定後手で攻撃を受けない）') : ''}（${payment.length}枚消費）`);
  switch (skill.name) {
    case 'かくれんぼ':
      if (choice === 'first') setPriority('first');
      else { setPriority('last'); setUntargetable('かくれんぼ'); log(`かくれんぼ：${h.name}は確定後手となり、このターン敵の攻撃対象にならない（全体攻撃も受けない）`); }
      break;
    case 'きれいな花には': case 'いあいぎり': case 'マダケ':
      setPriority('first'); log(`${skill.name}：${h.name}は確定先手を取り、${target.name}に${info.amount}ダメージを与える`); break;
    case 'シータを求めよ':
      setPriority('first'); setUntargetable('シータを求めよ'); log(`シータを求めよ：${h.name}は必ず先手を取り、このターン敵は${h.name}に攻撃できない`); break;
    case 'トリックスター':
      for (const x of [...field(0), ...field(1)]) x.declareOrderSpeed = { turn: game.turn, value: 50, seq, source: 'トリックスター' };
      log('トリックスター：このターンの行動順決定では、フィールド上の全キャラクターのすばやさを50として扱う（ステータス自体は変わらない）'); break;
    case '銀の弾丸':
      target.skipNextAction = Math.max(target.skipNextAction || 0, 1);
      log(`銀の弾丸：${target.name}はこのターン行動できない`); break;
    case '「さて―」':
      setSateMark(h, target); break;
    case 'ミズゴケのいわ': {
      const value = Math.max(70, stat(h, 'speed'));
      h.declareOrderSpeed = { turn: game.turn, value, seq, source: 'ミズゴケのいわ' };
      log(`ミズゴケのいわ：${h.name}の行動順すばやさを${value}まで上げ、${target.name}に60ダメージを与える`); break;
    }
    case 'しろい山ぎわ':
      h.declareOrderSpeed = { turn: game.turn, value: 90, seq, source: 'しろい山ぎわ' };
      log(`しろい山ぎわ：${h.name}のこのターンの行動順すばやさを90にし、ランダムな敵1人に確定30ダメージを与える`); break;
    case 'まほうのわな':
      target.banAttackTurn = Math.max(target.banAttackTurn || -1, game.turn);
      log(`まほうのわな：向かいの${target.name}はこのターン攻撃できない`); break;
    case 'いかく':
      buff(target, 'speed', -10, 0);
      target.declareOrderDelta = { turn: game.turn, amount: -10, seq };
      log(`いかく：向かいの${target.name}のすばやさ-10（このターン、行動順すばやさ${orderSpeed(target)}）`); break;
  }
  return true;
}
function noteDeclaredFizzle(h) {
  if (h?.declaredSkill?.turn === game.turn) { log(`${h.name}の宣言技「${h.declaredSkill.name}」は行動できなかったため不発（宣言時の効果とコスト消費は戻らない）`); h.declaredSkill = null; }
}
async function resolveDeclaredDamage(h, decl, skill) {
  const info = declareSkillInfo(h, skill) || { name: decl.name, amount: DECLARE_DAMAGE[decl.name] || 0 };
  if (decl.name === 'しろい山ぎわ') {
    const pool = field(1 - ownerOf(h)).filter(x => x.hp > 0 && !declareUntargetable(x));
    if (!pool.length) { log('しろい山ぎわ：攻撃できる敵がいないため不発'); return false }
    const victim = pool[rand(pool.length)];
    log(`しろい山ぎわ：ランダムな敵${victim.name}に確定30ダメージ`);
    await damage(h, victim, 0, 30, { trueOnly: true, name: decl.name });
    return true;
  }
  if (info.amount && !(decl.name === 'かくれんぼ' && decl.choice !== 'first')) {
    const target = decl.targetUid ? unitByUid(decl.targetUid) : null;
    if (!target || target.hp <= 0 || !field(ownerOf(target)).some(x => x.uid === target.uid)) { log(`${decl.name}：対象がいないため不発`); return false }
    if (declareUntargetable(target)) { log(`${decl.name}：${target.name}は宣言効果で攻撃対象にならないため不発`); return false }
    await damage(h, target, info.amount, 0, { name: decl.name });
    return true;
  }
  if (decl.name === '「さて―」') { log('「さて―」：指定は適用済み。とくせいを防がなければターン終了時に隣へ40ダメージ'); return false; }
  log(`${decl.name}：宣言時の効果は適用済みのため、この行動順では追加効果なし`);
  return false;
}
async function executeDeclaredAction(h, side) {
  const decl = h.declaredSkill;
  if (!decl) return;
  const skill = battleSkill(h, decl.index) || { name: decl.name, desc: '', special: [] };
  game.current = { side, uid: h.uid }; selected = null; waiting = true;
  game.actionBanner = { side, actorUid: h.uid, actorName: h.name, skillName: decl.name, description: skill.desc || '手順6宣言技', status: '宣言技を解決中', resultLines: [] };
  game.currentSkillSpecial = skill.special || []; game.currentSkillActorUid = h.uid;
  game.actionNameCharLog = game.actionNameCharLog || []; game.actionNameCharLog.push({ side, length: kanaCount(decl.name) });
  if ((skill.special || []).includes('やみ')) game.lastDarkSkillUsed = true;
  log(`${side ? '赤' : '青'} ${h.name}：宣言技「${decl.name}」を解決`);
  renderPersist();
  await pause(ACTION_REVEAL_DELAY_MS);
  try {
    const dealt = await resolveDeclaredDamage(h, decl, skill);
    // 超排撃: ダメージ部分だけ2回解決する（宣言時のターン効果は重ねない）
    if (dealt && game.phase !== 'ended' && h.hp > 0 && h.exceedRejectTurn === game.turn) {
      log(`超排撃（リジェクト）：宣言技「${decl.name}」のダメージを2回目として解決`);
      await resolveDeclaredDamage(h, decl, skill);
    }
  } catch (e) { console.error(e); log('宣言技の効果処理にエラーが発生：' + e.message) }
  const target = decl.targetUid ? unitByUid(decl.targetUid) : null;
  rememberLastSkillUse(side, skill, h, decl.index, target);
  h.declaredSkill = null;
  if (game.actionBanner?.actorUid === h.uid) { game.actionBanner.status = '処理完了'; game.actionBanner.resultLines = game.log.slice(0, 6).reverse(); renderPersist(); await pause(ACTION_RESULT_DELAY_MS) }
  waiting = false;
  if (game.phase !== 'ended') endAction(h); else { renderPersist() }
}
// AI宣言: 条件を満たせば自動宣言する（手動待ちを作らない）
function aiDeclareDecision(h, entry) {
  const side = ownerOf(h), info = entry.info, foes = declareTargetPool(h, info);
  const weakest = foes.slice().sort((a, b) => a.hp - b.hp)[0] || null;
  switch (info.name) {
    case 'かくれんぼ':
      if (weakest && weakest.hp <= 70 && !attackBanned(h)) return { targetUid: weakest.uid, choice: 'first' };
      if (h.hp <= h.maxHp * 0.5) return { targetUid: null, choice: 'back' };
      return weakest && !attackBanned(h) ? { targetUid: weakest.uid, choice: 'first' } : { targetUid: null, choice: 'back' };
    case 'きれいな花には': case 'いあいぎり': case 'マダケ': case 'ミズゴケのいわ':
      return weakest ? { targetUid: weakest.uid } : null;
    case 'シータを求めよ':
      return (h.hp <= h.maxHp * 0.65 || field(1 - side).some(f => stat(f, 'attack') >= 70)) ? {} : null;
    case 'トリックスター': {
      const avg = list => list.length ? list.reduce((a, x) => a + orderSpeed(x), 0) / list.length : 0;
      return avg(field(1 - side)) > avg(field(side)) + 5 ? {} : null;
    }
    case '銀の弾丸': {
      const target = foes.slice().sort((a, b) => orderSpeed(b) - orderSpeed(a) || stat(b, 'attack') - stat(a, 'attack'))[0];
      return target ? { targetUid: target.uid } : null;
    }
    case 'まほうのわな': {
      const foe = oppositeUnit(h);
      return foe && stat(foe, 'attack') >= 50 ? {} : null;
    }
    case 'いかく': {
      const foe = oppositeUnit(h);
      return foe && orderSpeed(foe) >= 50 ? {} : null;
    }
    case 'しろい山ぎわ':
      return (field(1 - side).some(f => f.hp <= 30 && !declareUntargetable(f)) || h.hp <= h.maxHp * 0.4) ? {} : null;
    case '「さて―」': {
      if (!foes.length) return null;
      const traitFoe = foes.find(f => selectableTrait(f) || ['ラッキー！', 'マジシャン', 'こねこのひとみ', 'こねこ'].includes(traitNameOf(f)));
      if (traitFoe) return { targetUid: traitFoe.uid };
      const withNeighbor = foes.filter(f => adjacentUnits(f).length);
      const pick = (withNeighbor.length ? withNeighbor : foes).slice().sort((a, b) => Math.min(...adjacentUnits(a).map(x => x.hp), 9999) - Math.min(...adjacentUnits(b).map(x => x.hp), 9999))[0];
      return pick ? { targetUid: pick.uid } : null;
    }
    default: return null;
  }
}
const AI_DECLARE_PRIORITY = ['銀の弾丸', 'いあいぎり', 'マダケ', 'かくれんぼ', 'きれいな花には', 'ミズゴケのいわ', 'シータを求めよ', 'まほうのわな', 'トリックスター', 'いかく', 'しろい山ぎわ', '「さて―」'];
function aiDeclareStep(side) {
  for (const h of field(side).slice()) {
    if (h.declaredSkill?.turn === game.turn) continue;
    const candidates = declarableSkills(side)
      .filter(x => x.uid === h.uid && !x.reason)
      .sort((a, b) => AI_DECLARE_PRIORITY.indexOf(a.info.name) - AI_DECLARE_PRIORITY.indexOf(b.info.name));
    for (const entry of candidates) {
      const decision = aiDeclareDecision(h, entry);
      if (decision && applyDeclaration(side, h.uid, entry.index, decision.targetUid || null, decision.choice || null)) break;
    }
  }
}
function beginDeclareStep() {
  if (!game || game.phase === 'ended') return;
  game.declareFlow = { sides: [0, 1], index: 0 };
  if (!advanceDeclarePrompt()) { game.declareFlow = null; nextActor(); }
}
function advanceDeclarePrompt() {
  if (!game || !game.declareFlow) return false;
  while (game.declareFlow.index < game.declareFlow.sides.length) {
    const side = game.declareFlow.sides[game.declareFlow.index];
    if (aiControlledSide(side)) { aiDeclareStep(side); game.declareFlow.index++; continue; }
    if (!declarableSkills(side).some(x => !x.reason)) { game.declareFlow.index++; continue; }
    game.declarePrompt = { side, ready: !(game.mode === 'local' && side === 1), selectedUid: null, selectedIndex: null, targetUid: null, choice: null };
    log((side ? '赤' : '青') + '側：手順6宣言ステップ（宣言技を宣言できます）');
    renderPersist(); return true;
  }
  game.declarePrompt = null; return false;
}
function finishDeclarePrompt() {
  if (!game || !game.declarePrompt || !game.declareFlow) return;
  game.declarePrompt = null; game.declareFlow.index++;
  if (!advanceDeclarePrompt()) { game.declareFlow = null; nextActor(); } else { renderPersist(); }
}
function declareFromPrompt(uid, index, targetUid = null, choice = null) {
  const prompt = game?.declarePrompt;
  if (!prompt) return false;
  if (!applyDeclaration(prompt.side, uid, index, targetUid, choice)) return false;
  prompt.selectedUid = null; prompt.selectedIndex = null; prompt.targetUid = null; prompt.choice = null;
  if (!declarableSkills(prompt.side).some(x => !x.reason)) finishDeclarePrompt();
  else { renderPersist(); }
  return true;
}
// 宣言ステップ外（コピー技・ぬすみどり・再発動等）で使われた場合:
// 先手/後手・行動順の意味はないため、効果部分だけを即時解決する。
async function executeDeclareSkillImmediate(h, index, target, sk, id) {
  const side = ownerOf(h), info = declareSkillInfo(h, sk) || { name: sk.name, amount: DECLARE_DAMAGE[sk.name] || 0 };
  game.declareSeq = (game.declareSeq || 0) + 1;
  const seq = game.declareSeq;
  const foeAlive = target && target.hp > 0 && ownerOf(target) !== side;
  switch (sk.name) {
    case 'かくれんぼ': {
      const ctx = { skillName: sk.name, index, copiedSkill: null, targetUid: target?.uid || null, repeatLeft: h.exceedRejectTurn === game.turn && game._autoRepeatGuard !== h.uid + ':' + game.turn ? 1 : 0 };
      const aiIdx = foeAlive && target.hp <= 70 ? 0 : h.hp <= h.maxHp * 0.5 ? 1 : 0;
      return await autoChoice(h, ctx, 'kakurenboChoice', 'かくれんぼ', '効果を選んでください（宣言ステップ外のため先手/後手は付きません）',
        [{ value: 'first', label: `敵に80ダメージ${foeAlive ? `（対象：${target.name}）` : ''}` }, { value: 'back', label: 'このターン攻撃を受けない' }],
        { targetUid: target?.uid || null }, aiIdx);
    }
    case 'きれいな花には': case 'いあいぎり': case 'マダケ':
      if (!foeAlive) { log(`${sk.name}：対象がいないため不発`); return false }
      log(`${sk.name}：宣言ステップ外のため確定先手は付かず、${target.name}に${info.amount}ダメージ`);
      await damage(h, target, info.amount, 0, { name: sk.name }); return false;
    case 'ミズゴケのいわ': {
      const value = Math.max(70, stat(h, 'speed'));
      h.declareOrderSpeed = { turn: game.turn, value, seq, source: 'ミズゴケのいわ' };
      if (!foeAlive) { log('ミズゴケのいわ：対象がいないためダメージは不発'); return false }
      await damage(h, target, 60, 0, { name: sk.name }); return false;
    }
    case 'シータを求めよ':
      h.declareUntargetableTurn = game.turn; h.declareUntargetableReason = 'シータを求めよ'; h.immuneTurn = game.turn;
      log(`シータを求めよ：宣言ステップ外のため先手は付かないが、このターン敵は${h.name}に攻撃できない`); return false;
    case 'トリックスター':
      for (const x of [...field(0), ...field(1)]) x.declareOrderSpeed = { turn: game.turn, value: 50, seq, source: 'トリックスター' };
      log('トリックスター：このターンの残りの行動順決定では、フィールド上の全キャラクターのすばやさを50として扱う'); return false;
    case '「さて―」':
      if (game.mode === 'local') { setManualPending(h, sk, target?.uid || h.uid); log(`手動裁定が必要：${h.name}「${sk.name}」（対人戦では審判にのみ伝える）`); return true; }
      if (!foeAlive) { log('「さて―」：対象がいないため不発'); return false }
      setSateMark(h, target);
      return false;
    case '銀の弾丸':
      if (!foeAlive) { log('銀の弾丸：対象がいないため不発'); return false }
      if (target.acted) { log(`銀の弾丸：${target.name}は行動済みのため不発`); return false }
      target.skipNextAction = Math.max(target.skipNextAction || 0, 1);
      log(`銀の弾丸：${target.name}はこのターン行動できない`); return false;
    case 'まほうのわな': {
      const foe = oppositeUnit(h);
      if (!foe) { log('まほうのわな：向かいに敵がいないため不発'); return false }
      foe.banAttackTurn = Math.max(foe.banAttackTurn || -1, game.turn);
      log(`まほうのわな：向かいの${foe.name}はこのターン攻撃できない`); return false;
    }
    case 'いかく': {
      const foe = oppositeUnit(h);
      if (!foe) { log('いかく：向かいに敵がいないため不発'); return false }
      buff(foe, 'speed', -10, 0); foe.declareOrderDelta = { turn: game.turn, amount: -10, seq };
      log(`いかく：向かいの${foe.name}のすばやさ-10（このターン）`); return false;
    }
    case 'しろい山ぎわ': {
      h.declareOrderSpeed = { turn: game.turn, value: 90, seq, source: 'しろい山ぎわ' };
      const pool = field(1 - side).filter(x => x.hp > 0 && !declareUntargetable(x));
      if (!pool.length) { log('しろい山ぎわ：攻撃できる敵がいないため不発'); return false }
      const victim = pool[rand(pool.length)];
      log(`しろい山ぎわ：ランダムな敵${victim.name}に確定30ダメージ`);
      await damage(h, victim, 0, 30, { trueOnly: true, name: sk.name }); return false;
    }
  }
  return false;
}
// 再発動・コピー系は無限ループ防止のため、再発動／ぬすみどりの候補から除く
