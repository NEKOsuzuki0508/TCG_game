/* 公式技の自動実行 — engine.js から切り出し（2026-12-21 分割案A） */
'use strict';
const REPEAT_EXCLUDED_SKILLS = new Set(['じっけんのきろく', 'かんさつにっき', 'めもちょう', 'アンコール', 'ぬすみどり', 'かいとり', 'なかよくなる', 'りようほう', 'みがわり']);
function consumeNextAllyBonus(actor) {
  if (!actor || !game?.nextAllyAttackBonus) return 0;
  const side = ownerOf(actor), q = game.nextAllyAttackBonus[side];
  if (!q?.length) return 0;
  const v = q.shift();
  log(`すわりこみ／おくりだし：次に攻撃する味方${actor.name}の与えるダメージ+${v}`);
  return v;
}
function round5Value(v) { const base = Math.floor(v / 10) * 10, r = v - base; return base + (r <= 2 ? 0 : r <= 7 ? 5 : 10) }
function allUnits() { return game.players.flatMap(p => p.team) }
function unitByUid(uid) { return allUnits().find(x => x.uid === uid) || null }
// フィールド上（生存・スロット内）にいるか。field() は死亡者を除く。
function isOnField(h) { return !!h && field(ownerOf(h)).some(x => x.uid === h.uid) }
// 手動裁定待ちの生成（技名・説明・対象・行動消費の共通形）。
function setManualPending(h, skill, targetUid, extra = {}) {
  game.manualPending = { actorUid: h.uid, skillName: skill.name, description: skill.desc, targetUid, consumeAction: true, ...extra };
  return game.manualPending;
}
function aiControlledSide(side) { return game.mode === 'ai' && side === 1 }
// 汎用選択プロンプト。AI側は aiIndex の選択肢を即時適用し、人間はモーダルで選ぶ。
// 戻り値 true=選択待ち（行動未終了）、false=解決済み。
async function autoChoice(h, ctx, kind, title, text, options, params = {}, aiIndex = 0) {
  const side = ownerOf(h);
  const prompt = { actorUid: h.uid, skillName: ctx.skillName, kind, title, text, options, params, ctx };
  if (aiControlledSide(side)) return await applyAutoChoice(prompt, options[Math.min(aiIndex, options.length - 1)]?.value);
  game.autoChoicePrompt = prompt;
  log(`${h.name}「${ctx.skillName}」：${text}`);
  return true;
}
async function finishAutoChoicePrompt(index) {
  const prompt = game?.autoChoicePrompt; if (!prompt) return;
  game.autoChoicePrompt = null;
  const actor = unitByUid(prompt.actorUid);
  if (!actor) { renderPersist(); return }
  const opt = prompt.options[index];
  const pending = await applyAutoChoice(prompt, opt?.value);
  if (pending || game.autoChoicePrompt || game.manualPending) { renderPersist(); return }
  // 超排撃（リジェクト）：選択を伴う技も2回目を解決する
  if (prompt.ctx.repeatLeft > 0 && game.phase === 'acting' && actor.hp > 0) {
    game._autoRepeatGuard = actor.uid + ':' + game.turn;
    log(`超排撃（リジェクト）：「${prompt.skillName}」の効果を2回目として解決`);
    const target = prompt.ctx.targetUid ? unitByUid(prompt.ctx.targetUid) : null;
    const again = await executeOfficialSkill(actor, prompt.ctx.index, target, prompt.ctx.copiedSkill);
    if (again || game.autoChoicePrompt || game.manualPending) { renderPersist(); return }
  }
  if (game.actionBanner) { game.actionBanner.status = '処理完了'; game.actionBanner.resultLines = game.log.slice(0, 6).reverse() }
  renderPersist(); await pause(ACTION_RESULT_DELAY_MS); if (game?.phase === 'acting') endAction(actor);
}
function statChoiceOptions() { return [['attack', 'こうげき'], ['defense', 'ぼうぎょ'], ['speed', 'すばやさ']].map(([v, label]) => ({ value: v, label })) }
function charOptions(list, extra = () => '') { return list.map(x => ({ value: x.uid, label: `${x.name}（HP ${x.hp}/${x.maxHp}）${extra(x)}` })) }
// 技の出所（公式/1000/1100/1200）に応じて実行する（再発動・ぬすみどり用）
async function executeSkillBySource(h, sourceId, skillIndex, target) {
  if (sourceId >= 1100 && sourceId <= 1135 && typeof enemy1100SkillEffect === 'function') return await enemy1100SkillEffect(h, skillIndex, target, sourceId);
  if (sourceId >= 1200 && sourceId <= 1235 && typeof challenge2SkillEffect === 'function') return await challenge2SkillEffect(h, skillIndex, target, sourceId);
  if (sourceId >= 1000 && sourceId <= 1035 && typeof restoredSkillEffect === 'function') return await restoredSkillEffect(h, skillIndex, target, sourceId);
  const sk = HERO_MAP[sourceId]?.skills?.[skillIndex];
  if (!sk) { log('再発動：技が見つからないため不発'); return false }
  return await executeOfficialSkill(h, skillIndex, target, { ...sk, copiedFrom: HERO_MAP[sourceId].name, sourceId, skillIndex });
}
// 再発動対象の解決：元の対象が有効ならそのまま、無効なら選択（AIは自動）
async function repeatSkillWithTarget(h, ctx, entry) {
  const side = ownerOf(h);
  const sk = HERO_MAP[entry.sourceId]?.skills?.[entry.skillIndex];
  if (!sk) { log(`${ctx.skillName}：再発動する技が見つからないため不発`); return false }
  const type = skillTargetType(h, { ...sk, sourceId: entry.sourceId, skillIndex: entry.skillIndex }, entry.skillIndex);
  const orig = entry.targetUid ? unitByUid(entry.targetUid) : null;
  const validOrig = orig && orig.hp > 0 && field(ownerOf(orig)).some(x => x.uid === orig.uid) &&
    (type === 'enemy' ? ownerOf(orig) !== side : type === 'ally' ? ownerOf(orig) === side : true);
  log(`${h.name}「${ctx.skillName}」：${HERO_MAP[entry.sourceId].name}「${sk.name}」をもう一度発動`);
  if (type === 'none' || type === 'self') return await executeSkillBySource(h, entry.sourceId, entry.skillIndex, type === 'self' ? h : null);
  if (validOrig) return await executeSkillBySource(h, entry.sourceId, entry.skillIndex, orig);
  const pool = type === 'ally' ? field(side) : type === 'any' ? [...field(0), ...field(1)] : field(1 - side);
  if (!pool.length) { log(`${ctx.skillName}：対象がいないため不発`); return false }
  const aiIdx = Math.max(0, pool.findIndex(x => ownerOf(x) !== side));
  return await autoChoice(h, ctx, 'repeatTarget', `「${sk.name}」の対象を選択`, '対象を選んでください', charOptions(pool), { entry }, aiIdx);
}
async function applyAutoChoice(prompt, value) {
  const h = unitByUid(prompt.actorUid); if (!h) return false;
  const side = ownerOf(h), ctx = prompt.ctx, p = prompt.params || {};
  switch (prompt.kind) {
    case 'doronumaTarget': {
      const ally = unitByUid(value); if (!ally) return false;
      const foes = field(1 - side).filter(x => x.hp > 0);
      const shuffledFoes = foes.slice();
      for (let i = shuffledFoes.length - 1; i > 0; i--) { const j = rand(i + 1); [shuffledFoes[i], shuffledFoes[j]] = [shuffledFoes[j], shuffledFoes[i]]; }
      const picked = shuffledFoes.slice(0, 2);
      for (const foe of picked) foe.doronuma = { targetUid: ally.uid, untilTurn: game.turn + 1 };
      log(`どろぬま：ランダムで選ばれた${picked.map(x => x.name).join('と')}の攻撃は、翌ターン終了まで${ally.name}にのみ当たる`);
      return false;
    }
    case 'mamonoTarget': {
      const t = unitByUid(value); if (!t || t.hp <= 0) return false;
      const before = t.hp; updateHp(t, -30);
      log(`「食事」として見るまものがく：人でない${t.name}のHP ${before} → ${t.hp}`);
      return false;
    }
    case 'kakurenboChoice': {
      if (value === 'back') { h.declareUntargetableTurn = game.turn; h.declareUntargetableReason = 'かくれんぼ'; h.immuneTurn = game.turn; log(`かくれんぼ：${h.name}はこのターン敵の攻撃対象にならない（全体攻撃も受けない）`); return false }
      const t = unitByUid(p.targetUid);
      if (t && t.hp > 0) await damage(h, t, 80, 0, { name: 'かくれんぼ' });
      else log('かくれんぼ：対象がいないため不発');
      return false;
    }
    case 'dilemma': {
      if (value === 'guard') { h.nextBarrier = (h.nextBarrier || 0) + 1; log(`はりねずみのジレンマ：${h.name}は次に受ける攻撃を防ぐ`); return false }
      const t = unitByUid(p.targetUid);
      if (t && t.hp > 0) await damage(h, t, 70, 0, { name: 'はりねずみのジレンマ' });
      return false;
    }
    case 'statChoice': {
      const t = unitByUid(p.targetUid) || h;
      buff(t, value, p.amount, 0);
      log(`${ctx.skillName}：${t.name}の${{ attack: 'こうげき', defense: 'ぼうぎょ', speed: 'すばやさ' }[value]}+${p.amount}（このターン）`);
      if (p.cooldown) { h.skillCooldownUntil = h.skillCooldownUntil || {}; h.skillCooldownUntil[ctx.index] = game.turn + 5; log(`きょうしむけフォーラム：${h.name}は5ターン以内に再度使うことができない`); }
      return false;
    }
    case 'sakushaTarget': {
      const t = unitByUid(value); if (!t) return false;
      const opts = [-40, -30, -20, -10, 10, 20, 30, 40].map(v => ({ value: v, label: `HP ${v > 0 ? '+' : ''}${v}` }));
      return await autoChoice(h, ctx, 'sakushaAmount', 'さくしゃの都合', `${t.name}のHPをどれだけ変えますか（±40まで）`, opts, { targetUid: t.uid }, ownerOf(t) === side ? 7 : 0);
    }
    case 'sakushaAmount': {
      const t = unitByUid(p.targetUid); if (!t || t.hp <= 0) return false;
      const before = t.hp; updateHp(t, value);
      log(`さくしゃの都合：${t.name}のHP ${before} → ${t.hp}`);
      return false;
    }
    case 'natsumatsuri': {
      if (value === 2) { draw(side, 2); log(`なつまつり：${side ? '赤' : '青'}は山札からカードを2枚引いた`); return false }
      const allies = field(side).filter(x => x.hp > 0);
      if (!allies.length) { log('なつまつり：味方がいないため不発'); return false }
      const aiIdx = Math.max(0, allies.findIndex(x => x.uid === h.uid));
      return await autoChoice(h, ctx, 'natsumatsuriAlly', 'なつまつり', value === 1 ? 'ステータス+10する味方を選んでください' : 'HPを10回復し次のターンこうげき+10する味方を選んでください', charOptions(allies), { mode: value }, aiIdx);
    }
    case 'natsumatsuriAlly': {
      const t = unitByUid(value); if (!t || t.hp <= 0) return false;
      if (p.mode === 3) { heal(t, 10); buff(t, 'attack', 10, 1, 1); log(`なつまつり：${t.name}のHPを10回復し、次のターンこうげき+10`); return false }
      return await autoChoice(h, ctx, 'statChoice', 'なつまつり', `${t.name}の好きなステータス+10`, statChoiceOptions(), { targetUid: t.uid, amount: 10 }, 0);
    }
    case 'deckPick': {
      const deck = game.players[side].deck;
      const card = p.cards[value];
      const idx = deck.lastIndexOf(card);
      if (idx >= 0) { deck.splice(idx, 1); game.players[side].hand.push(card); log(`${ctx.skillName}：山札から${card}を手札に加えた`); }
      if (p.restOrder) {
        const rest = p.cards.filter((_, i) => i !== value);
        // 残りは山札の上から順に選んで戻す（先に選んだものが上）
        for (const c of rest) { const j = deck.lastIndexOf(c); if (j >= 0) deck.splice(j, 1); }
        if (rest.length > 1) return await autoChoice(h, ctx, 'deckOrder', 'ざいこかくにん', '残りを山札に戻す順に選んでください（先に選んだものが上）', rest.map((c, i) => ({ value: i, label: c })), { rest, ordered: [] }, 0);
        for (const c of rest) deck.push(c);
      }
      return false;
    }
    case 'deckOrder': {
      const rest = p.rest.slice(), ordered = p.ordered.slice();
      ordered.push(rest.splice(value, 1)[0]);
      if (rest.length > 1) return await autoChoice(h, ctx, 'deckOrder', 'ざいこかくにん', '次に山札に戻すカードを選んでください', rest.map((c, i) => ({ value: i, label: c })), { rest, ordered }, 0);
      ordered.push(...rest);
      const deck = game.players[side].deck;
      for (let i = ordered.length - 1; i >= 0; i--) deck.push(ordered[i]);
      log(`ざいこかくにん：残り${ordered.length}枚を山札に戻した（上から${ordered.join('、')}）`);
      return false;
    }
    case 'stealHand': {
      const foe = game.players[1 - side], idx = foe.hand.indexOf(value);
      if (idx < 0) { log('おそなえもの：相手の手札にそのカードがないため不発'); return false }
      foe.hand.splice(idx, 1); game.players[side].hand.push(value);
      log(`おそなえもの：相手の手札から${value}を奪った`);
      return false;
    }
    case 'nusumitoriSkill': {
      const cand = p.candidates[value]; if (!cand) return false;
      const sk = HERO_MAP[cand.sourceId]?.skills?.[cand.skillIndex];
      if (!sk) return false;
      log(`ぬすみどり：${cand.sourceName}「${sk.name}」を発動する`);
      const type = skillTargetType(h, { ...sk, sourceId: cand.sourceId, skillIndex: cand.skillIndex }, cand.skillIndex);
      if (type === 'none' || type === 'self') return await executeSkillBySource(h, cand.sourceId, cand.skillIndex, type === 'self' ? h : null);
      const pool = type === 'ally' ? field(side) : type === 'any' ? [...field(0), ...field(1)] : field(1 - side);
      if (!pool.length) { log('ぬすみどり：対象がいないため不発'); return false }
      const aiIdx = Math.max(0, pool.findIndex(x => ownerOf(x) !== side));
      return await autoChoice(h, ctx, 'repeatTarget', `「${sk.name}」の対象を選択`, '対象を選んでください', charOptions(pool), { entry: { sourceId: cand.sourceId, skillIndex: cand.skillIndex } }, aiIdx);
    }
    case 'repeatTarget': {
      const t = unitByUid(value);
      return await executeSkillBySource(h, p.entry.sourceId, p.entry.skillIndex, t);
    }
    case 'kaitoriSkill': {
      const cand = p.candidates[value]; if (!cand) return false;
      const owner = unitByUid(cand.sourceUid), sk = HERO_MAP[cand.sourceId]?.skills?.[cand.skillIndex];
      if (!owner || !sk) return false;
      const payment = getPayment(side, { ...sk, cost: (sk.cost || 0) + 2 }, h);
      if (!payment) { log(`かいとり：「${sk.name}」のコスト（${(sk.cost || 0) + 2}MP${sk.special?.length ? '+' + sk.special.join('＋') + 'カード' : ''}）を払えないため不発`); return false }
      const paid = payment.slice().sort((a, b) => b - a).map(i => game.players[side].hand.splice(i, 1)[0]);
      consumeSakasazuri(h, sk);
      game.players[1 - side].hand.push(...paid);
      h.copiedSkills = h.copiedSkills || [];
      h.copiedSkills.push({ sourceId: cand.sourceId, sourceName: cand.sourceName, skillIndex: cand.skillIndex, skill: cloneJson(sk) });
      owner.lostSkills = owner.lostSkills || [];
      if (!owner.lostSkills.includes(cand.skillIndex)) owner.lostSkills.push(cand.skillIndex);
      log(`かいとり：${h.name}は${cand.sourceName}「${sk.name}」を使えるようになり、${owner.name}は今後使えなくなった（コスト${paid.join('、')}は相手プレイヤーに支払った）`);
      return false;
    }
    case 'swapChar': {
      const t = unitByUid(value); if (!t) return false;
      const tSide = ownerOf(t), slots = fieldSlots(tSide);
      const opts = [0, 1, 2].map(i => ({ value: i, label: `${FIELD_SLOT_LABELS[i]}（${slots[i] ? slots[i].name : '空き'}）と入れ替え` }));
      const cur = fieldSlotIndex(tSide, t.uid);
      return await autoChoice(h, ctx, 'swapSlot', ctx.skillName, `${t.name}をどの位置と入れ替えますか`, opts, { targetUid: t.uid }, cur === 0 ? 2 : 0);
    }
    case 'swapSlot': {
      const t = unitByUid(p.targetUid); if (!t) return false;
      const tSide = ownerOf(t), slots = normalizeFieldSlots(game.players[tSide].field);
      const from = slots.indexOf(t.uid);
      if (from < 0 || value === from) { log(`${ctx.skillName}：位置は変わらなかった`); return false }
      [slots[from], slots[value]] = [slots[value], slots[from]];
      game.players[tSide].field = slots;
      log(`${ctx.skillName}：${t.name}を${FIELD_SLOT_LABELS[from]}から${FIELD_SLOT_LABELS[value]}へ移動（並び替え）`);
      return false;
    }
    case 'ookamiMode': {
      const foes = field(1 - side).filter(x => x.hp > 0 && (x.fieldLockUntilTurn || 0) < game.turn);
      if (value === 'bench') {
        if (!foes.length) { log('おおかみしょうねん：ベンチに戻せる敵がいないため不発'); return false }
        return await autoChoice(h, ctx, 'ookamiBench', 'おおかみしょうねん', 'ベンチに戻す敵を選んでください（2人まで）', charOptions(foes), { chosen: [] }, 0);
      }
      const benchFoes = game.players[1 - side].team.filter(x => x.hp > 0 && !isOnField(x) && (x.fieldBanUntilTurn || 0) < game.turn);
      if (!foes.length || !benchFoes.length) { log('おおかみしょうねん：入れ替えできる敵がいないため不発'); return false }
      return await autoChoice(h, ctx, 'ookamiSwapField', 'おおかみしょうねん', 'ベンチの敵と入れ替えるフィールドの敵を選んでください', charOptions(foes), {}, 0);
    }
    case 'ookamiBench': {
      const chosen = [...p.chosen, value];
      const rest = field(1 - side).filter(x => x.hp > 0 && !chosen.includes(x.uid) && (x.fieldLockUntilTurn || 0) < game.turn);
      if (chosen.length < 2 && rest.length) return await autoChoice(h, ctx, 'ookamiBench', 'おおかみしょうねん', 'もう1人ベンチに戻す敵を選んでください', charOptions(rest), { chosen }, 0);
      for (const uid of chosen) { const t = unitByUid(uid); if (t) { removeFromField(t); log(`おおかみしょうねん：${t.name}をベンチに戻した`); } }
      return false;
    }
    case 'ookamiSwapField': {
      const benchFoes = game.players[1 - side].team.filter(x => x.hp > 0 && !isOnField(x) && (x.fieldBanUntilTurn || 0) < game.turn);
      if (!benchFoes.length) return false;
      return await autoChoice(h, ctx, 'ookamiSwapBench', 'おおかみしょうねん', 'フィールドに出すベンチの敵を選んでください', charOptions(benchFoes), { fieldUid: value }, 0);
    }
    case 'ookamiSwapBench': {
      const out = unitByUid(p.fieldUid), inn = unitByUid(value);
      if (!out || !inn) return false;
      const slots = normalizeFieldSlots(game.players[1 - side].field), idx = slots.indexOf(out.uid);
      if (idx < 0) return false;
      slots[idx] = inn.uid; game.players[1 - side].field = slots;
      inn.entered = true; inn.enteredTurn = game.turn;
      log(`おおかみしょうねん：${out.name}とベンチの${inn.name}を入れ替えた`);
      return false;
    }
    case 'fusenTarget': {
      const t = unitByUid(value); if (!t || t.hp <= 0) return false;
      const wasField = isOnField(t);
      if (wasField) removeFromField(t);
      t.fieldBanUntilTurn = game.turn + p.dice;
      log(`フーセンガム：${t.name}は${p.dice}ターンの間フィールドに出られない${wasField ? '（ベンチに戻した）' : ''}`);
      return false;
    }
    case 'tojikomi': {
      const chosen = [...p.chosen, value];
      const rest = field(1 - side).filter(x => x.hp > 0 && !chosen.includes(x.uid));
      if (chosen.length < 2 && rest.length) return await autoChoice(h, ctx, 'tojikomi', 'とじこみ', 'もう1人選んでください', charOptions(rest), { chosen }, 0);
      for (const uid of chosen) {
        const t = unitByUid(uid); if (!t || t.hp <= 0) continue;
        t.fieldLockUntilTurn = Math.max(t.fieldLockUntilTurn || 0, game.turn + 1);
        t.mustFieldUntilTurn = Math.max(t.mustFieldUntilTurn || 0, game.turn + 1);
        log(`とじこみ：${t.name}は次のターン終了時までフィールド以外の場所に移動できない`);
        const hit = luckRoll(h, .4);
        log(`とじこみ：${t.name}への確定20ダメージ判定 40% → ${hit ? '成功' : '不発'}`);
        if (hit) directDamage(h, t, 20, 'とじこみ', true);
      }
      return false;
    }
    case 'shojikiTarget': {
      const t = unitByUid(value); if (!t || t.hp <= 0) return false;
      const card = HERO_MAP[t.id];
      const momo = t.id === 100 ? (t.momoBuild || cleanMomoBuild(null)) : null;
      t.baseA = momo ? momo.attack : card.attack; t.baseD = momo ? momo.defense : card.defense; t.baseS = momo ? momo.speed : card.speed;
      t.maxHp = momo ? momo.hp : card.hp; t.hp = Math.min(t.hp, t.maxHp);
      t.buffs = [];
      log(`しょうじきもの：${t.name}のステータスをカード記載の値に戻した（最大HP${t.maxHp}・攻${t.baseA}・防${t.baseD}・速${t.baseS}、強化・弱体解除）`);
      return false;
    }
  }
  return false;
}

async function executeOfficialSkill(h, index, target, copiedSkill = null) {
  const sk = copiedSkill || HERO_MAP[h.id].skills[index], d = String(sk.desc || ''), side = ownerOf(h), tn = traitNameOf(target), id = copiedSkill?.sourceId ?? baseCardId(h);
  game.currentSkillSpecial = sk.special || []; game.currentSkillActorUid = h.uid;
  if (sk.name === 'だいこんせん') {
    log(`${h.name}「だいこんせん」：両軍のフィールド全員が、敵からランダムに選んだ1人へ通常攻撃`);
    const attackers = [...field(0), ...field(1)];
    for (const attacker of attackers) {
      if (attacker.hp <= 0 || game.phase === 'ended') continue;
      const enemies = field(1 - ownerOf(attacker)); if (!enemies.length) continue;
      const victim = enemies[rand(enemies.length)];
      const triple = attacker.combo35 || HERO_MAP[attacker.id]?.traitEffect === 'triple35';
      const hits = triple ? 3 : 1, power = triple ? Math.round(stat(attacker, 'attack') * .35 / 10) * 10 : stat(attacker, 'attack');
      log(`だいこんせん：${attacker.name} → ${victim.name}（通常攻撃${hits > 1 ? '3連撃' : ''}）`);
      for (let n = 0; n < hits && victim.hp > 0 && game.phase !== 'ended'; n++) await damage(attacker, victim, power, 0, { normal: true, comboHits: hits, name: `だいこんせん・通常攻撃${hits > 1 ? ` ${n + 1}/${hits}` : ''}` });
    }
    return false;
  }
  if (PREDICT_SKILLS.has(sk.name)) return await executePredictSkill(h, sk, target, side);
  if (sk.name === 'ラブレター...？') return await executeLoveLetter(h, sk, side);
  if (id === 56 && sk.name === 'こうりがし') {
    if (!target || target.hp <= 0) { log('こうりがし：対象がいないため不発'); return false }
    updateHp(h, -10); updateHp(target, 10); scheduleDelayedEffect({ kind: 'haire', side, sourceUid: h.uid, targetUid: target.uid, skillName: sk.name });
    log(`こうりがし：${h.name} HP−10、${target.name} HP＋10。2ターン後、両者のHPが残っていれば追加効果`); return false;
  }
  if ([13, 19, 80, 90, 73].includes(id) && /2ターン後に敵全体に\s*\d+\s*ダメージ/.test(d)) {
    const amount = Number(d.match(/2ターン後に敵全体に\s*(\d+)\s*ダメージ/)[1]);
    scheduleDelayedEffect({ kind: 'blast', side, sourceUid: h.uid, skillName: sk.name, amount, burnChance: id === 73 ? .3 : 0 }); return false;
  }
  if (sk.name === 'ながいはり') {
    if (!target || target.hp <= 0) { log('ながいはり：対象がいないため不発'); return false }
    // 発動回数はバトル中の累計発動回数（この発動を含む）。1回目30%、以降+10%ずつ、上限100%。
    h.nagaihariUses = Number(h.nagaihariUses || 0) + 1;
    const rate = Math.min(100, 30 + (h.nagaihariUses - 1) * 10);
    log(`${h.name}「ながいはり」：${h.nagaihariUses}回目の発動、攻撃1回ごとの成功率${rate}%`);
    for (let n = 1; n <= 10; n++) {
      if (target.hp <= 0 || game.phase === 'ended') { log(`ながいはり：対象が倒れたため${n - 1}回攻撃で終了`); break }
      const hitOk = luckRoll(h, rate / 100);
      log(`ながいはり ${n}回目の判定 成功率${rate}% → ${hitOk ? '成功' : '失敗'}`);
      if (!hitOk) { log(`ながいはり：判定に失敗し、${n - 1}回攻撃で発動終了`); break }
      await damage(h, target, 30, 0, { name: `ながいはり ${n}回目` });
      if (n === 10) log('ながいはり：10回攻撃したため発動終了');
    }
    return false;
  }
  if (sk.name === 'うたたね') {
    let got = 0;
    for (let n = 0; n < 2; n++) if (searchDeck(side, c => /^[123]MP$/.test(c))) got++;
    log(`${h.name}「うたたね」：山札からMPカードを${got}枚引いた${got < 2 ? '（山札にMPカードが不足）' : ''}`);
    return false;
  }
  if (sk.name === 'ねむりのもり') {
    const all = [...field(0), ...field(1)];
    withDebuffEvent(() => { for (const x of all) ailment(x, 'sleep') });
    log(`${h.name}「ねむりのもり」：フィールド上の全キャラクター（${all.map(x => x.name).join('、')}）をねむりにした`);
    return false;
  }
  if (sk.name === 'おとめのいのり') {
    if (!target || target.hp <= 0) { log('おとめのいのり：対象がいないため不発'); return false }
    const aiControlled = aiControlledSide(side);
    if (aiControlled) {
      const choice = !target.acted && target.hp > 40 ? 2 : !(target.charmSources || []).includes(h.uid) ? 0 : 1;
      applyOtomeChoice(h, target, choice);
      return false;
    }
    game.choiceSkillPrompt = { actorUid: h.uid, targetUid: target.uid, skillName: sk.name, repeatLeft: h.exceedRejectTurn === game.turn ? 1 : 0 };
    log(`${h.name}「おとめのいのり」：${target.name}への効果を選んでください`);
    return true;
  }
  if (sk.name === 'なかよくなる') {
    const existing = h.copiedSkills || [];
    if (existing.filter(x => !x.momoExtra).length >= 2) { log(`${h.name}「なかよくなる」：コピーできる技はすでに2つあります`); return false }
    const candidates = field(1 - side).filter(enemy => !/コピーすることができない/.test(traitTextOf(enemy))).flatMap(enemy => (HERO_MAP[enemy.id]?.skills || []).map((skill, skillIndex) => ({ sourceUid: enemy.uid, sourceId: enemy.id, sourceName: enemy.name, skillIndex, skill: cloneJson(skill) })).filter(c => !REPEAT_EXCLUDED_SKILLS.has(c.skill.name)));
    if (!candidates.length) { log(`${h.name}「なかよくなる」：コピーできる敵の技がありません`); return false }
    if (aiControlledSide(side)) { const c = candidates.slice().sort((a, b) => (Number((b.skill.desc.match(/(\d+)\s*ダメージ/) || [])[1] || 0) - Number((a.skill.desc.match(/(\d+)\s*ダメージ/) || [])[1] || 0)))[0]; h.copiedSkills = h.copiedSkills || []; h.copiedSkills.push({ sourceId: c.sourceId, sourceName: c.sourceName, skillIndex: c.skillIndex, skill: c.skill }); log(`${h.name}「なかよくなる」：${c.sourceName}「${c.skill.name}」をコピーした`); return false }
    game.copySkillPrompt = { actorUid: h.uid, candidates };
    log(`${h.name}「なかよくなる」：コピーする敵の技を選んでください`);
    return true;
  }
  if (sk.name === 'ふなよい' && target && traitNameOf(target) === 'ふなのり') { log(`とくせい：${target.name}「ふなのり」で「ふなよい」の効果を受けない`); return false }
  if (id === 97 && sk.name === 'ダンジョンのひみつ') { if (!target || target.hp <= 0) { log('ダンジョンのひみつ：対象がいないため不発'); return false } const seen = h.dungeonTargets || (h.dungeonTargets = []); const amount = seen.includes(target.uid) ? 20 : 60; if (!seen.includes(target.uid)) seen.push(target.uid); await damage(h, target, 0, amount, { trueOnly: true, name: sk.name }); log(`ダンジョンのひみつ：${target.name}に確定${amount}ダメージ${amount === 20 ? '（同じ敵への2回目以降）' : ''}`); return false }
  if (id === 98 && sk.name === 'だいこんおろし') { if (!target || target.hp <= 0) { log('だいこんおろし：対象がいないため不発'); return false } if (ownerOf(target) === side) { extraAttack(target, 10); log(`だいこんおろし：${target.name}のこうげきのダメージ+10（次の攻撃）`) } else { buff(target, 'defense', -10, 0); log(`だいこんおろし：${target.name}のぼうぎょ-10`) } return false }
  if (id === 91 && sk.name === 'りようほう') { game.manualPending = { actorUid: h.uid, skillName: sk.name, description: sk.desc, targetUid: target?.uid || field(1 - side)[0]?.uid || h.uid, consumeAction: true, variableCard: true }; log(`手札からカードを1枚選び「りようほう」の効果として使用してください`); return true }
  // --- 手動裁定の自動化（A/B、2026-12-17） ---
  if (AUTO_OFFICIAL_SKILLS.has(sk.name)) {
    const foeAlive = target && target.hp > 0;
    const ctx = { skillName: sk.name, index, copiedSkill, targetUid: target?.uid || null, repeatLeft: h.exceedRejectTurn === game.turn && game._autoRepeatGuard !== h.uid + ':' + game.turn ? 1 : 0 };
    const ai = aiControlledSide(side);
    switch (sk.name) {
      case 'はりねずみのジレンマ': {
        if (!foeAlive) { log('はりねずみのジレンマ：対象がいないため不発'); return false }
        return await autoChoice(h, ctx, 'dilemma', 'はりねずみのジレンマ', '効果を選んでください',
          [{ value: 'attack', label: `${target.name}に70ダメージ` }, { value: 'guard', label: '次にこのキャラクターが受ける攻撃を防ぐ' }],
          { targetUid: target.uid }, target.hp <= 70 ? 0 : 1);
      }
      case 'さくしゃの都合': {
        const pool = [...field(0), ...field(1)].filter(x => x.hp > 0);
        if (!pool.length) return false;
        const aiIdx = Math.max(0, pool.findIndex(x => ownerOf(x) !== side));
        return await autoChoice(h, ctx, 'sakushaTarget', 'さくしゃの都合', 'HPを変えるキャラクターを選んでください（±40まで）', charOptions(pool), {}, aiIdx);
      }
      case 'ぬすみどり': {
        const candidates = [...field(0), ...field(1)].filter(x => x.hp > 0 && x.uid !== h.uid)
          .flatMap(x => battleSkills(x).map((s, si) => ({ sourceUid: x.uid, sourceId: s.sourceId ?? x.id, sourceName: x.name, skillIndex: s.skillIndex ?? si, skill: s }))
            .filter(c => !REPEAT_EXCLUDED_SKILLS.has(c.skill.name) && !(c.sourceUid === h.uid)));
        if (!candidates.length) { log('ぬすみどり：発動できる技がありません'); return false }
        const opts = candidates.map((c, i) => ({ value: i, label: `${c.sourceName}「${c.skill.name}」`, sub: c.skill.desc }));
        const aiIdx = Math.max(0, candidates.findIndex(c => /\d+\s*ダメージ/.test(c.skill.desc)));
        return await autoChoice(h, ctx, 'nusumitoriSkill', 'ぬすみどり', '発動する技を選んでください', opts, { candidates: candidates.map(({ skill, ...rest }) => rest) }, aiIdx);
      }
      case '「仲間」のけはい': {
        const pool = [...field(0), ...field(1)].filter(x => x.hp > 0 && battleSkills(x).some(s => (s.special || []).includes('やみ')));
        if (!pool.length) { log('「仲間」のけはい：やみカードを必要とする技を持つキャラクターがいないため不発'); return false }
        for (const x of pool) heal(x, 10);
        log(`「仲間」のけはい：${pool.map(x => x.name).join('、')}のHP+10`);
        return false;
      }
      case 'ゆめあるき': {
        const pool = [...field(0), ...field(1)].filter(x => x.hp > 0);
        if (pool.length < 2) { log('ゆめあるき：並び替えできるキャラクターが足りないため不発'); return false }
        return await autoChoice(h, ctx, 'swapChar', 'ゆめあるき', '位置を入れ替えるキャラクターを選んでください', charOptions(pool), {}, 0);
      }
      case 'こもり': {
        let t = target && ownerOf(target) === side && target.hp > 0 && target.hp < h.hp ? target : null;
        if (!t && ai) t = field(side).filter(x => x.hp > 0 && x.hp < h.hp).sort((a, b) => a.hp - b.hp)[0] || null;
        if (!t) { log('こもり：残りHPが自身より少ない味方が対象でないため不発'); return false }
        heal(t, 10); log(`こもり：${t.name}のHP+10`);
        return false;
      }
      case 'すわりこみ': case 'おくりだし': {
        game.nextAllyAttackBonus = game.nextAllyAttackBonus || [[], []];
        game.nextAllyAttackBonus[side].push(10);
        log(`${sk.name}：次に攻撃する味方のキャラクターの与えるダメージ+10`);
        return false;
      }
      case 'じっけんのきろく': case 'かんさつにっき': case 'めもちょう': {
        const logEntries = (game.skillUseLog || []).filter(e => e.sourceId != null && e.skillIndex != null);
        const entry = logEntries[logEntries.length - 1];
        if (!entry || REPEAT_EXCLUDED_SKILLS.has(entry.name)) { log(`${sk.name}：直前に発動された再発動できる技がないため不発`); return false }
        return await repeatSkillWithTarget(h, ctx, entry);
      }
      case 'アンコール': {
        const since = h.prevActionSkillOrder || 0;
        const pool = (game.skillUseLog || []).filter(e => e.order > since && e.sourceId != null && e.skillIndex != null && !REPEAT_EXCLUDED_SKILLS.has(e.name));
        if (!pool.length) { log('アンコール：直前の行動順以降に発動された技がないため不発'); return false }
        const entry = pool[rand(pool.length)];
        log(`アンコール：ランダムで「${entry.name}」が選ばれた`);
        return await repeatSkillWithTarget(h, ctx, entry);
      }
      case 'とくをつむ': {
        for (const x of field(side)) heal(x, 20);
        log('とくをつむ：味方のキャラクター全体のHPを20回復');
        return false;
      }
      case '電子レンジでゆでたまご': {
        if (!foeAlive) return false;
        const hit = luckRoll(h, .5);
        log(`電子レンジでゆでたまご：50%判定 → ${hit ? '成功' : '不発'}`);
        if (hit) await damage(h, target, 100, 0, { name: sk.name });
        return false;
      }
      case 'おそなえもの': {
        const hand = game.players[1 - side].hand;
        if (!hand.length) { log('おそなえもの：相手の手札がないため不発'); return false }
        const uniq = [...new Set(hand)];
        const opts = uniq.map(c => ({ value: c, label: `${c}（${hand.filter(x => x === c).length}枚）` }));
        const aiIdx = Math.max(0, uniq.findIndex(c => SUPPORTS.includes(c)));
        return await autoChoice(h, ctx, 'stealHand', 'おそなえもの', '相手の手札から奪うカードを選んでください', opts, {}, aiIdx);
      }
      case 'ねこのおどりば': {
        const foeDeck = game.players[1 - side].deck;
        const idx = foeDeck.findIndex(c => SUPPORTS.includes(c));
        if (idx < 0) { log('ねこのおどりば：相手の山札に補助カードがないため不発'); return false }
        const card = foeDeck.splice(idx, 1)[0];
        game.players[1 - side].deck = shuffled(foeDeck);
        game.players[side].hand.push(card);
        log(`ねこのおどりば：相手の山札から補助カード「${card}」をもらった`);
        return false;
      }
      case 'なつまつり': {
        return await autoChoice(h, ctx, 'natsumatsuri', 'なつまつり', '好きな効果を1つ選んでください', [
          { value: 1, label: '味方1人の好きなステータス+10' },
          { value: 2, label: '山札からカードを2枚引く' },
          { value: 3, label: '味方1人のHPを10回復し、次のターンそのキャラクターのこうげき+10' }], {}, 2);
      }
      case 'じゆうけんきゅう': {
        if (!foeAlive) return false;
        await damage(h, target, 0, 40, { trueOnly: true, name: sk.name });
        if (target.hp > 0) { const hit = luckRoll(h, .5); log(`じゆうけんきゅう：やけど判定 50% → ${hit ? '成功' : '不発'}`); if (hit) withDebuffEvent(() => ailment(target, 'burn')); }
        return false;
      }
      case 'むしくいどんぐり': {
        if (!foeAlive) return false;
        withDebuffEvent(() => ailment(target, 'poison'));
        const hit = luckRoll(h, .7);
        log(`むしくいどんぐり：確定30ダメージ判定 70% → ${hit ? '成功' : '不発'}`);
        if (hit) for (const x of [target, ...adjacentUnits(target)].filter(x => x.hp > 0)) directDamage(h, x, 30, 'むしくいどんぐり', true);
        return false;
      }
      case 'おにほめ！': {
        const t = target && ownerOf(target) === side && target.hp > 0 ? target : h;
        buff(t, 'attack', 10, 0);
        log(`おにほめ！：${t.name}のこうげき+10（このターン）`);
        return false;
      }
      case 'きゃくよせ': case 'しょほうせん': {
        if (!foeAlive) return false;
        target.vulnerableBonus = (target.vulnerableBonus || 0) + 10;
        log(`${sk.name}：今後バトル中、${target.name}に攻撃するとき、そのダメージ+${target.vulnerableBonus}`);
        return false;
      }
      case 'しりこだま': {
        if (!foeAlive) return false;
        target.defenseZeroNextHit = true;
        log(`しりこだま：${target.name}は次に攻撃を受けるとき、一時的にぼうぎょが0になる`);
        return false;
      }
      case 'はっぱのうちわ': {
        for (const x of field(1 - side).slice()) if (x.hp > 0) await damage(h, x, 40, 0, { name: sk.name });
        const foes = field(1 - side).filter(x => x.hp > 0);
        if (foes.length < 2) return false;
        return await autoChoice(h, ctx, 'swapChar', 'はっぱのうちわ', '並び順を入れ替える敵を選んでください', charOptions(foes), {}, 0);
      }
      case 'どくをもって': {
        let t = target && ownerOf(target) === side && target.hp > 0 ? target : null;
        if (!t || !cure(t)) {
          const alt = field(side).find(x => x.hp > 0 && (x.sleep || x.burn || x.poison || x.confusion || x.charm));
          if (alt && alt !== t && cure(alt)) { log(`どくをもって：${alt.name}の状態異常を1つ解除`); return false }
          log('どくをもって：解除できる状態異常がないため不発');
          return false;
        }
        log(`どくをもって：${t.name}の状態異常を1つ解除`);
        return false;
      }
      case 'ふぶき': {
        for (const x of field(1 - side).slice()) {
          if (x.hp <= 0) continue;
          await damage(h, x, 0, 40, { trueOnly: true, name: sk.name });
          if (x.hp > 0) { const hit = luckRoll(h, .5); log(`ふぶき：${x.name}の攻撃不可判定 50% → ${hit ? '成功' : '不発'}`); if (hit) banAttackNextAction(x); }
        }
        return false;
      }
      case 'きょうしむけフォーラム': case 'ひつじがいっぴき': case 'デッサン': case 'かんがえごと': {
        const amount = sk.name === 'きょうしむけフォーラム' ? 20 : 10;
        return await autoChoice(h, ctx, 'statChoice', sk.name, `${h.name}の好きなステータス+${amount}`, statChoiceOptions(),
          { targetUid: h.uid, amount, cooldown: sk.name === 'きょうしむけフォーラム' }, 0);
      }
      case '4かいきくなら': {
        if (!foeAlive) return false;
        const amount = round5Value(target.maxHp / 4);
        await damage(h, target, 0, amount, { trueOnly: true, name: sk.name });
        log(`4かいきくなら：${target.name}の最大HP${target.maxHp}の1/4 → 確定${amount}ダメージ`);
        return false;
      }
      case 'くるみわりにんぎょう': {
        if (!foeAlive) return false;
        const amount = round5Value(target.hp / 2);
        await damage(h, target, 0, amount, { trueOnly: true, name: sk.name });
        log(`くるみわりにんぎょう：${target.name}の残りHPの1/2 → 確定${amount}ダメージ`);
        return false;
      }
      case 'ぼうけんしん': case 'ざいこかくにん': {
        const n = sk.name === 'ぼうけんしん' ? 3 : 4;
        const deck = game.players[side].deck;
        if (!deck.length) { log(`${sk.name}：山札がないため不発`); return false }
        const cards = deck.slice(-n).reverse();
        log(`${sk.name}：山札の上から${cards.length}枚（${cards.join('、')}）を見た`);
        const opts = cards.map((c, i) => ({ value: i, label: c }));
        const aiIdx = Math.max(0, cards.findIndex(c => SUPPORTS.includes(c) || c === '3MP'));
        return await autoChoice(h, ctx, 'deckPick', sk.name, '手札に加えるカードを選んでください', opts,
          { cards, restOrder: sk.name === 'ざいこかくにん' }, aiIdx);
      }
      case 'くうそうせかい': {
        if (!foeAlive) return false;
        target.attackDamagePenalty = (target.attackDamagePenalty || 0) + 10;
        log(`くうそうせかい：${target.name}の攻撃のダメージを以後-${target.attackDamagePenalty}`);
        return false;
      }
      case 'なにがでるかな': {
        const amount = 10 + rand(7) * 5;
        heal(h, amount);
        log(`なにがでるかな：${h.name}のHPを${amount}回復（10〜40の5刻みランダム）`);
        return false;
      }
      case 'うそつき': {
        const vals = [h.baseA, h.baseD, h.baseS];
        for (let i = vals.length - 1; i > 0; i--) { const j = rand(i + 1); [vals[i], vals[j]] = [vals[j], vals[i]]; }
        [h.baseA, h.baseD, h.baseS] = vals;
        log(`うそつき：${h.name}のこうげき・ぼうぎょ・すばやさをランダムに入れ替えた（攻${h.baseA}・防${h.baseD}・速${h.baseS}）`);
        return false;
      }
      case 'おおかみしょうねん': {
        return await autoChoice(h, ctx, 'ookamiMode', 'おおかみしょうねん', '効果を選んでください', [
          { value: 'bench', label: 'フィールドにいる敵2人をベンチに戻す' },
          { value: 'swap', label: 'フィールドの敵とベンチの敵を入れ替える' }], {}, 0);
      }
      case 'フーセンガム': {
        const dice = 1 + rand(6);
        log(`フーセンガム：サイコロの目は${dice}`);
        const pool = alive(1 - side);
        if (!pool.length) return false;
        const aiIdx = Math.max(0, pool.findIndex(x => field(1 - side).some(f => f.uid === x.uid)));
        return await autoChoice(h, ctx, 'fusenTarget', 'フーセンガム', `${dice}ターンの間フィールドに出られなくする敵を選んでください`, charOptions(pool, x => field(1 - side).some(f => f.uid === x.uid) ? '（フィールド）' : '（ベンチ）'), { dice }, aiIdx);
      }
      case 'けいえいじゅつ': {
        if (!foeAlive) return false;
        const passed = field(1 - side).filter(x => x.hp > 0 && !x.acted).length;
        if (!passed) { log('けいえいじゅつ：先回った敵がいないため不発'); return false }
        const amount = stat(h, 'attack') + 10 * passed;
        await damage(h, target, 0, amount, { trueOnly: true, name: sk.name });
        log(`けいえいじゅつ：先回った人数${passed}人 → 確定${amount}ダメージ`);
        return false;
      }
      case 'おいうち': {
        const t = target && target.hp > 0 ? target : null;
        if (!t) return false;
        const kinds = [['burn', 'やけど'], ['poison', 'どく'], ['confusion', 'こんらん'], ['sleep', 'ねむり'], ['charm', 'みりょう']];
        const present = kinds.filter(([k]) => t[k] > 0);
        if (!present.length) { log('おいうち：対象が状態異常にかかっていないため不発'); return false }
        const stackable = present.find(([k]) => k === 'burn' || k === 'poison' || (k === 'confusion' && (t.confusionStacks || 1) < 2));
        if (stackable) { withDebuffEvent(() => ailment(t, stackable[0], stackable[0] === 'charm' ? h.uid : null)); log(`おいうち：${t.name}に${stackable[1]}を重ね掛けした`); return false }
        const others = kinds.filter(([k]) => !(t[k] > 0));
        const pick = others[rand(others.length)];
        withDebuffEvent(() => ailment(t, pick[0], pick[0] === 'charm' ? h.uid : null));
        log(`おいうち：重ね掛けできないため、ランダムで${pick[1]}をかけた`);
        return false;
      }
      case 'かみふぶき': {
        for (const x of field(1 - side).slice()) {
          if (x.hp <= 0) continue;
          banAttackNextAction(x);
          const hit = luckRoll(h, .4);
          log(`かみふぶき：${x.name}への確定20ダメージ判定 40% → ${hit ? '成功' : '不発'}`);
          if (hit) directDamage(h, x, 20, 'かみふぶき', true);
        }
        log('かみふぶき：今フィールドにいる敵全員は、このキャラクターの次の行動順まで攻撃できない');
        return false;
      }
      case 'とじこみ': {
        const foes = field(1 - side).filter(x => x.hp > 0);
        if (!foes.length) { log('とじこみ：対象がいないため不発'); return false }
        return await autoChoice(h, ctx, 'tojikomi', 'とじこみ', 'フィールド以外の場所に移動できなくさせる敵を選んでください（2人まで）', charOptions(foes), { chosen: [] }, 0);
      }
      case 'リユース': {
        const discard = game.players[side].discard;
        if (!discard.length) { log('リユース：捨て札がないため不発'); return false }
        const card = discard.splice(rand(discard.length), 1)[0];
        game.players[side].hand.push(card);
        log(`リユース：捨て札から裏向きで1枚引き、${card}を手札に加えた`);
        return false;
      }
      case 'かいとり': {
        const candidates = field(1 - side).filter(x => x.hp > 0)
          .flatMap(x => (HERO_MAP[x.id]?.skills || []).map((s, si) => ({ sourceUid: x.uid, sourceId: x.id, sourceName: x.name, skillIndex: si, skill: s }))
            .filter(c => !(x.lostSkills || []).includes(c.skillIndex) && !REPEAT_EXCLUDED_SKILLS.has(c.skill.name) && getPayment(side, { ...c.skill, cost: (c.skill.cost || 0) + 2 }, h)));
        if (!candidates.length) { log('かいとり：コストを払って買い取れる敵の技がありません'); return false }
        const opts = candidates.map((c, i) => ({ value: i, label: `${c.sourceName}「${c.skill.name}」`, sub: `コスト${effectiveSkillCostText(side, { ...c.skill, cost: (c.skill.cost || 0) + 2 }, h)}を相手に支払う · ${c.skill.desc}` }));
        const aiIdx = Math.max(0, candidates.findIndex(c => /\d+\s*ダメージ/.test(c.skill.desc)));
        return await autoChoice(h, ctx, 'kaitoriSkill', 'かいとり', '使えるようになる敵の技を選んでください（コストは相手プレイヤーに支払います）', opts,
          { candidates: candidates.map(({ skill, ...rest }) => rest) }, aiIdx);
      }
      case 'ふなたび': {
        const pool = [...field(0), ...field(1)].filter(x => x.hp > 0);
        for (const x of pool) heal(x, 10);
        log('ふなたび：フィールド上のキャラクター全員のHP+10');
        for (const x of pool) {
          if (x.hp <= 0) continue;
          if (traitNameOf(x) === 'ふなのり') { log(`とくせい：${x.name}「ふなのり」で「ふなよい」の効果を受けない`); continue }
          const rate = ownerOf(x) !== side ? .75 : .25;
          const hit = ownerOf(x) !== side ? luckRoll(h, rate) : roll(rate);
          log(`ふなたび：${x.name}への「ふなよい」追加発動判定 ${rate * 100}% → ${hit ? '成功' : '不発'}`);
          if (hit) { withDebuffEvent(() => ailment(x, 'confusion')); directDamage(h, x, 20, 'ふなよい', true); }
        }
        return false;
      }
      case 'むばんそうチェロくみきょく': {
        if (!foeAlive) return false;
        target.skipNextAction = Math.max(target.skipNextAction || 0, 1);
        log(`むばんそうチェロくみきょく：${target.name}は次の行動を行えない`);
        const hit = luckRoll(h, .7);
        log(`むばんそうチェロくみきょく：みりょう判定 70% → ${hit ? '成功' : '不発'}`);
        if (hit && target.hp > 0) withDebuffEvent(() => ailment(target, 'charm', h.uid));
        return false;
      }
      case 'しょうじきもの': {
        const pool = [...field(0), ...field(1)].filter(x => x.hp > 0);
        if (!pool.length) return false;
        const aiIdx = Math.max(0, pool.findIndex(x => ownerOf(x) !== side && x.buffs.some(b => b.amount > 0 && buffActive(b))));
        return await autoChoice(h, ctx, 'shojikiTarget', 'しょうじきもの', 'ステータスをカード記載の値に戻すキャラクターを選んでください', charOptions(pool), {}, aiIdx);
      }
      // --- 手動裁定C群2「身代わり・防御・跳ね返し系」（2026-12-18） ---
      case 'どろぬま': {
        const foes = field(1 - side).filter(x => x.hp > 0);
        if (foes.length < 2) { log('どろぬま：敵がフィールド上に2人以上いないため不発'); return false }
        const allies = field(side).filter(x => x.hp > 0);
        if (!allies.length) return false;
        const aiIdx = allies.indexOf(allies.slice().sort((a, b) => (b.hp + stat(b, 'defense')) - (a.hp + stat(a, 'defense')))[0]);
        return await autoChoice(h, ctx, 'doronumaTarget', 'どろぬま', 'ランダムな敵2人の攻撃を当てる味方を選んでください', charOptions(allies), {}, aiIdx);
      }
      case 'みんなのためなら': {
        h.guardBody = { kind: 'minna', untilTurn: game.turn + 1, attackerUid: null };
        log(`${h.name}「みんなのためなら」：次に味方が攻撃を受けたとき、身代わりになる（翌ターン終了まで）`);
        return false;
      }
      case 'しつじのつとめ': {
        const slots = fieldSlots(side), si = slots.findIndex(x => x && x.uid === h.uid);
        const neighbor = si > 0 && slots[si - 1] ? slots[si - 1] : (si >= 0 && si < 2 && slots[si + 1] ? slots[si + 1] : null);
        if (!neighbor) { log('しつじのつとめ：隣にキャラクターがいないため不発'); return false }
        h.guardBody = { kind: 'shitsuji', untilTurn: game.turn + 1, attackerUid: null, protectUid: neighbor.uid };
        log(`${h.name}「しつじのつとめ」：${neighbor.name}のHPが最大HPの20%以下になったとき、そのキャラクターが受ける攻撃を身代わりする（翌ターン終了まで）`);
        return false;
      }
      case 'ぎたい': {
        h.nextBarrierHostile = (h.nextBarrierHostile || 0) + 1;
        log(`${h.name}「ぎたい」：次に受ける敵の攻撃を防ぐ`);
        return false;
      }
      case 'からっかぜ': {
        h.reflectNext = { untilTurn: game.turn + 1 };
        log(`${h.name}「からっかぜ」：次に受ける敵からの攻撃をそのまま跳ね返す（翌ターン終了まで）`);
        return false;
      }
      case 'そうぞう': {
        const slots = fieldSlots(side), si = slots.findIndex(x => x && x.uid === h.uid);
        if (si !== 0 && si !== 2) { log('そうぞう：フィールドの端にいないため不発'); return false }
        const neighbor = si === 0 ? slots[1] : slots[1];
        h.immuneTurn = game.turn;
        if (neighbor && neighbor.hp > 0) neighbor.immuneTurn = game.turn;
        log(`${h.name}「そうぞう」：このターン、${h.name}${neighbor && neighbor.hp > 0 ? 'と隣の' + neighbor.name : ''}への敵からの攻撃を防ぐ`);
        return false;
      }
      case 'ヒトじゃないからわかること': {
        game.nonHumanGuardTurn = game.nonHumanGuardTurn || [0, 0];
        game.nonHumanGuardTurn[side] = game.turn + 1;
        log(`${h.name}「ヒトじゃないからわかること」：次のターン、敵の人でないキャラクターの攻撃を防ぐ`);
        return false;
      }
      case 'マジックミラー': {
        if (!foeAlive) { log('マジックミラー：対象がいないため不発'); return false }
        h.magicMirror = { targetUid: target.uid, untilTurn: game.turn + 1 };
        log(`${h.name}「マジックミラー」：次に受けるダメージ+こうげきを${target.name}に与える（翌ターン終了まで）`);
        return false;
      }
      case '「食事」として見るまものがく': {
        const pool = [...field(0), ...field(1)].filter(x => x.hp > 0 && isNonHuman(x));
        if (!pool.length) { log('「食事」として見るまものがく：場に人でないキャラクターがいないため不発'); return false }
        const aiIdx = Math.max(0, pool.findIndex(x => ownerOf(x) !== side));
        return await autoChoice(h, ctx, 'mamonoTarget', '「食事」として見るまものがく', 'HP-30する人でないキャラクターを選んでください', charOptions(pool), {}, aiIdx);
      }
      // --- 手動裁定C群3「ランダム成功・成功率系」（2026-12-18） ---
      case 'イカサマ':
      case 'こううんのめがみ': {
        game.luck = game.luck || [null, null];
        game.luck[side] = { casterUid: h.uid, untilTurn: game.turn + 1, skillName: sk.name };
        log(`${h.name}「${sk.name}」：${h.name}の次の行動順までの間、味方全てのランダム効果（成功率判定）を成功扱いする`);
        return false;
      }
      case 'くもがくれ': {
        h.kumogakureTurn = game.turn + 1;
        log(`${h.name}「くもがくれ」：次のターン、${h.name}が受ける攻撃の成功率をそれぞれ50%にする`);
        return false;
      }
      case 'おとしあな': {
        if (!foeAlive) { log('おとしあな：対象がいないため不発'); return false }
        const hit = luckRoll(h, .75);
        log(`おとしあな：確定30ダメージ判定 75% → ${hit ? '成功' : '不発'}`);
        if (hit) directDamage(h, target, 30, 'おとしあな', true);
        if (target.hp > 0) {
          target.effectImmuneUntilTurn = Math.max(target.effectImmuneUntilTurn || 0, game.turn + 1);
          log(`おとしあな：${target.name}は次のターン終了時までどんな技・とくせいの効果も受けられない`);
        }
        return false;
      }
      // --- 手動裁定C群4「コスト変更系」（2026-12-18） ---
      case 'タイムセール': {
        game.players[side].mpMod = (game.players[side].mpMod || 0) - 1;
        game.players[side].timeSaleTurn = game.turn;
        log(`${h.name}「タイムセール」：このターン、味方キャラクターが発動する技の必要MP-1（下限0MP）`);
        return false;
      }
      case 'きょうふう': {
        game.kyoufuUntilTurn = game.kyoufuUntilTurn || [0, 0];
        game.kyoufuUntilTurn[1 - side] = Math.max(game.kyoufuUntilTurn[1 - side] || 0, game.turn + 2);
        log(`${h.name}「きょうふう」：3ターンの間（第${game.kyoufuUntilTurn[1 - side]}ターン終了まで）、ほのおカードを使用する敵の攻撃で必要なほのおカードの枚数を2にする`);
        return false;
      }
      case 'さかさづり': {
        const allies = field(side).filter(x => x.hp > 0);
        for (const x of allies) x.sakasazuriNextAction = { grantedTurn: game.turn, grantedByUid: h.uid };
        log(`${h.name}「さかさづり」：フィールド上の味方（${allies.map(x => x.name).join('、')}）は、その各々が次に行動するとき、水カードを規定枚数-1枚で使用できる`);
        return false;
      }
    }
  }
  if (isDeclareSkill(h, sk) || (DECLARE_SKILL_NAMES.has(sk.name) && /手順6/.test(d))) return await executeDeclareSkillImmediate(h, index, target, sk, id);
  if (officialSkillNeedsManual(sk)) { setManualPending(h, sk, target?.uid || h.uid); log(`手動裁定が必要：${h.name}「${sk.name}」`); return true }
  if (target && ((sk.special || []).includes('やみ') && tn === 'もんばん' || (sk.special || []).includes('水') && tn === '地に足うまってる')) { log(`とくせい：${target.name}のとくせいが属性カードの効果を無効化`); return false }
  // --- 文言どおりの個別処理（汎用パーサでは主語・対象・持続を取り違える技） ---
  const foeAlive = target && target.hp > 0;
  if (sk.name === 'かかえこみ') {
    clearKakaekomi(h);
    h.kakaekomi = { untilTurn: game.turn + 1, attackerUid: null };
    h.buffs.push({ stat: 'defense', amount: 10, from: game.turn, until: game.turn + 1, kakaekomiBuff: true });
    log(`${h.name}「かかえこみ」：次に攻撃する敵1人はこのキャラクターしか攻撃できない（翌ターン終了まで）。ぼうぎょ+10`);
    return false;
  }
  if (sk.name === '青ののはら' || sk.name === 'しっぽのちから') {
    if (!foeAlive) { log(`${sk.name}：対象がいないため不発`); return false }
    banAttackAgainst(target, h.uid, null);
    await damage(h, target, 0, 70, { trueOnly: true, name: sk.name });
    return false;
  }
  if (sk.name === 'まるもちほっぺ' || sk.name === 'ピアノのねいろ') { if (foeAlive) banAttackNextAction(target); return false }
  if (sk.name === 'ねりあめ') { if (foeAlive) { banAttackNextAction(target); updateHp(target, -10); log(`ねりあめ：${target.name}のHP-10`) } return false }
  if (sk.name === '逆・けっかい') { if (foeAlive) banAttackNextAction(target, { yamiHalf: true }); return false }
  if (sk.name === 'けっかい') {
    const allies = field(side).filter(x => x.hp > 0);
    if (!allies.length) { log('けっかい：味方がいないため不発'); return false }
    if (aiControlledSide(side)) {
      const chosen = allies.slice().sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp).slice(0, 2);
      for (const x of chosen) x.nextCommercialBarrier = (x.nextCommercialBarrier || 0) + 1;
      log(`けっかい：${chosen.map(x => x.name).join('、')}が次に受ける攻撃を防ぐ（やみカード攻撃は半減）`);
      return false;
    }
    game.allyChoicePrompt = { actorUid: h.uid, skillName: sk.name, selected: [], repeatLeft: h.exceedRejectTurn === game.turn ? 1 : 0 };
    log(`けっかい：結界を張る味方を${Math.min(2, allies.length)}人選んでください`);
    return true;
  }
  if (sk.name === 'まほうのなわ' || sk.name === 'ていねいさ') {
    const slot = fieldSlotIndex(side, h.uid);
    const foe = slot >= 0 ? fieldSlots(1 - side)[slot] : null;
    if (!foe || foe.hp <= 0) { log(`${sk.name}：向かいに敵がいないため不発`); return false }
    if (sk.name === 'まほうのなわ') { buff(foe, 'defense', -10, 1); log(`まほうのなわ：向かいの${foe.name}のぼうぎょ-10（次のターン終了時まで）`) }
    else await damage(h, foe, 70, 0, { name: sk.name });
    return false;
  }
  if (sk.name === 'とりつき') {
    if (!foeAlive) { log('とりつき：対象がいないため不発'); return false }
    const defDown = Number((d.match(/ぼうぎょを-(\d+)/) || [])[1] || 10);
    buff(h, 'defense', -defDown, 2); // 3ターンの間（当ターン含む）
    h.mustFieldUntilTurn = game.turn + 2;
    h.actionBanFromTurn = game.turn + 1; h.actionBanUntilTurn = game.turn + 2;
    if (id === 55) target.mustFieldUntilTurn = game.turn + 2;
    log(`とりつき：${h.name}のぼうぎょ-${defDown}（3ターンの間）、フィールドに出続け、行動できない`);
    await damage(h, target, 0, 40, { trueOnly: true, name: sk.name });
    return false;
  }
  if (sk.name === 'たねまき') {
    if (!foeAlive) { log('たねまき：対象がいないため不発'); return false }
    updateHp(target, -10); log(`たねまき：${target.name}のHP-10`); heal(h, 10);
    game.ongoingEffects = game.ongoingEffects || [];
    game.ongoingEffects.push({ kind: 'tanemaki', sourceUid: h.uid, targetUid: target.uid, remaining: 3, createdTurn: game.turn });
    return false;
  }
  if (sk.name === 'しょうゆ漬け') {
    if (!foeAlive) { log('しょうゆ漬け：対象がいないため不発'); return false }
    directDamage(h, target, 10, 'しょうゆ漬け', true);
    game.ongoingEffects = game.ongoingEffects || [];
    game.ongoingEffects.push({ kind: 'shoyu', sourceUid: h.uid, targetUid: target.uid, remaining: 4, createdTurn: game.turn });
    return false;
  }
  if (sk.name === 'すいとり') { if (foeAlive) { updateHp(target, -40); log(`すいとり：${target.name}のHP-40`); heal(h, 40) } return false }
  if (sk.name === 'ねこすい') {
    const cat = [...field(0), ...field(1)].some(x => x.hp > 0 && (baseCardId(x) === 10 || baseCardId(x) === 35));
    heal(h, cat ? 20 : 10); buff(h, 'attack', cat ? 20 : 10, 0);
    log(`ねこすい：${h.name}のHP+${cat ? 20 : 10}、こうげき+${cat ? 20 : 10}${cat ? '（猫がいるため追加+10）' : ''}`);
    return false;
  }
  if (sk.name === 'めざまし止めなきゃ') {
    const pool = field(1 - side).filter(x => x.hp > 0);
    if (!pool.length) { log('めざまし止めなきゃ：対象がいないため不発'); return false }
    const victim = pool[rand(pool.length)];
    const since = h.prevActionSkillOrder || 0;
    const sound = (game.skillUseLog || []).some(e => e.order > since && SOUND_SKILLS.has(e.name));
    const amount = sound ? 90 : 70;
    log(`めざまし止めなきゃ：ランダムな敵${victim.name}に${amount}ダメージ${sound ? '（音に関する技が発動されていたため+20）' : ''}`);
    await damage(h, victim, amount, 0, { name: sk.name });
    return false;
  }
  if (sk.name === 'かがりび' || sk.name === 'てらす') {
    game.darkSkillDamageReduceUntil = game.darkSkillDamageReduceUntil || [0, 0];
    game.darkSkillDamageReduceUntil[side] = Math.max(game.darkSkillDamageReduceUntil[side] || 0, game.turn + 1);
    log(`${h.name}「${sk.name}」：2ターンの間（このターンと次のターン）、やみカードを使用する敵の技のダメージ-10（重ねがけしても-10のまま、持続のみ更新）`);
    return false;
  }
  if (sk.name === 'ゆきげしょう') {
    game.lightDamageBonusUntil = game.lightDamageBonusUntil || [0, 0];
    game.lightDamageBonusUntil[side] = Math.max(game.lightDamageBonusUntil[side] || 0, game.turn + 4);
    log('ゆきげしょう：5ターンの間、味方のひかりカードの技のダメージ+10');
    return false;
  }
  if (sk.name === 'かじばのばかぢから') {
    if (!foeAlive) return false;
    const amount = h.hp < h.maxHp * 0.25 ? 100 : stat(h, 'attack');
    await damage(h, target, amount, 0, { name: sk.name });
    return false;
  }
  if (sk.name === '食べちゃいたい！') {
    if (!foeAlive) return false;
    const amount = (target.charmSources || []).includes(h.uid) ? 70 : 50;
    await damage(h, target, 0, amount, { trueOnly: true, name: sk.name });
    return false;
  }
  if (sk.name === 'おさんぽ' || sk.name === 'さくらふぶき') { if (foeAlive) banAttackAgainst(target, h.uid, game.turn + 1); return false }
  if (sk.name === 'おつきのもの' || sk.name === 'やぶれがさ') {
    const neighbors = adjacentUnits(h).filter(x => x.hp > 0);
    if (!neighbors.length) { log(`${sk.name}：隣に味方がいないため不発`); return false }
    if (sk.name === 'おつきのもの') {
      const slot = fieldSlotIndex(side, h.uid);
      const left = slot > 0 ? fieldSlots(side)[slot - 1] : null;
      const ally = (left && left.hp > 0) ? left : neighbors[0];
      heal(ally, 10); log(`おつきのもの：隣の${ally.name}のHP+10`);
    } else {
      const ally = neighbors.slice().sort((a, b) => (a.acted - b.acted) || stat(b, 'speed') - stat(a, 'speed'))[0];
      ally.nextHalf = (ally.nextHalf || 0) + 1;
      log(`やぶれがさ：隣の${ally.name}が次に受ける攻撃のダメージを半減`);
    }
    return false;
  }
  if (sk.name === 'たかいたか～い') { const foes = field(1 - side); const foe = foes.slice().sort((a, b) => a.hp - b.hp)[0]; if (foe) { const ah = h.hp, th = foe.hp; updateHp(h, -h.hp); updateHp(foe, -foe.hp); log(`${h.name}「${sk.name}」：自身HP ${ah}→0、${foe.name} HP ${th}→0`); return false } }
  const targetType = skillTargetType(h, sk, index), enemyAll = /敵全体|敵全員|敵のキャラクター全員|フィールド上の敵全員|すべての敵|全ての敵/.test(d), allyAll = /味方全員|味方全て|味方キャラクター全員|味方のキャラクター全員|フィールドに出ている味方キャラクター全員|すべての仲間|全ての仲間/.test(d), fieldAll = /フィールド上の全て|フィールド上のすべて|両軍全員/.test(d);
  let targets = enemyAll ? field(1 - side) : allyAll ? field(side) : fieldAll ? [...field(0), ...field(1)] : target ? [target] : (targetType === 'self' ? [h] : []); if (enemyAll && isAttackSkill(sk) && activeTaunts(side).length) targets = activeTaunts(side); if (/ランダムな敵/.test(d) && !enemyAll) { const pool = field(1 - side); targets = pool.length ? [pool[rand(pool.length)]] : [] }
  const originalTargets = targets.slice(); targets = targets.filter(x => !(((sk.special || []).includes('やみ') && traitNameOf(x) === 'もんばん') || ((sk.special || []).includes('水') && traitNameOf(x) === '地に足うまってる'))); for (const x of originalTargets.filter(x => !targets.includes(x))) log(`とくせい：${x.name}が属性カードの効果を無効化`); if (originalTargets.length && !targets.length) return false;
  let applied = false;
  const directHp = d.match(/(?:HP|体力)\s*[-−]\s*(\d+)/); if (directHp && targets.length) { for (const x of targets) updateHp(x, -Number(directHp[1])); log(`${sk.name}：${targets.map(x => x.name).join('、')}のHPを直接減少`); applied = true }
  const damageMatch = d.match(/(?:確定\s*)?(\d+)\s*ダメージ/); if (damageMatch) { const amount = Number(damageMatch[1]), fixed = /確定\s*\d+\s*ダメージ/.test(d); if (targets.length) { for (const x of targets.slice()) { if (x.hp <= 0) continue; if (((sk.special || []).includes('やみ') && traitNameOf(x) === 'もんばん') || ((sk.special || []).includes('水') && traitNameOf(x) === '地に足うまってる')) { log(`とくせい：${x.name}「もんばん」がやみカードの効果を無効化`); continue } if (fixed) await damage(h, x, 0, amount, { trueOnly: true, name: sk.name }); else await damage(h, x, amount, 0, { name: sk.name }) } applied = true } }
  const halfHeal = /HPを最大値の半分まで回復|HPを最大HPの半分まで回復/.test(d); const healMatch = d.match(/HP\s*[+＋]\s*(\d+)|HPを\s*(\d+)\s*回復|HPを(\d+)回復/); if (halfHeal && targets.length) { for (const x of targets) { const before = x.hp; x.hp = Math.max(x.hp, Math.ceil(x.maxHp / 2)); if (x.hp > before) log(`回復：${x.name} HP ${before}→${x.hp}`) } applied = true } else if (healMatch && targets.length) { const amount = Number(healMatch[1] || healMatch[2] || healMatch[3]); if (sk.name === 'きょうじん') { if (targets.some(x => ownerOf(x) === side)) heal(h, amount); } else for (const x of targets) heal(x, amount); applied = true }
  const maxHpMatch = d.match(/最大HP\s*[+＋]\s*(\d+)/); if (maxHpMatch && targets.length) { for (const x of targets) { x.maxHp += Number(maxHpMatch[1]); log(`${x.name}の最大HP＋${maxHpMatch[1]}`) } applied = true }
  const drawMatch = d.match(/山札から\s*(?:MPカードを\s*)?(\d+)\s*枚|カードを\s*(\d+)\s*枚引く/); if (drawMatch) { const count = Number(drawMatch[1] || drawMatch[2] || 1); if (/MPカード/.test(d)) { for (let n = 0; n < count; n++)searchDeck(side, c => /^[123]MP$/.test(c)) } else draw(side, count); applied = true }
  const statRe = /(こうげき|攻撃|ぼうぎょ|防御|すばやさ|素早さ)を?\s*([+＋−-])\s*(\d+)/g; let sm; const applyStatMatches = () => { while ((sm = statRe.exec(d))) { const statName = /こうげき|攻撃/.test(sm[1]) ? 'attack' : /ぼうぎょ|防御/.test(sm[1]) ? 'defense' : 'speed', amount = Number(sm[3]) * (/[−-]/.test(sm[2]) ? -1 : 1);
    // 節（。、で区切った直前の部分）から主語と時期を読む。「次のターンこうげき+10」は
    // 当ターンではなく次のターンだけ有効、「Nターンの間」は当ターン含めNターン有効。
    const prefix = d.slice(0, sm.index), clause = prefix.split(/[。、]/).pop();
    if (clause.includes('[')) continue; // [このキャラクターのこうげき+10×…]等の数式はステータス変化ではない
    const statTargets = /味方全員|味方全て|味方キャラクター全員|味方のキャラクター全員|フィールドに出ている味方キャラクター全員|すべての仲間|全ての仲間/.test(d) ? field(side) : /敵全体|敵全員|敵のキャラクター全員|フィールド上の敵全員|すべての敵|全ての敵/.test(d) ? field(1 - side) : /このキャラクターの/.test(clause) ? [h] : targets.length ? targets : [h];
    let fromOffset = 0, untilNext = 0;
    const nTurn = prefix.match(/(\d+)ターンの間[^。]*$/);
    if (nTurn) untilNext = Math.max(0, Number(nTurn[1]) - 1);
    else if (/次のターン終了時まで|次のターンまで/.test(prefix)) untilNext = 1;
    else if (/次のターン/.test(clause)) { fromOffset = 1; untilNext = 1; }
    for (const x of statTargets) buff(x, statName, amount, untilNext, fromOffset);
    log(`${sk.name}：${statTargets.map(x => x.name).join('、')}の${statName}${amount > 0 ? '+' : ''}${amount}${fromOffset ? '（次のターン）' : untilNext ? `（${untilNext + 1}ターンの間）` : ''}`); applied = true } }; withDebuffEvent(applyStatMatches);
  const statusMap = [['やけど', 'burn'], ['どく', 'poison'], ['ねむり', 'sleep'], ['こんらん', 'confusion'], ['みりょう', 'charm']]; for (const [label, key] of statusMap) { if (new RegExp(label + '】?」?(?:状態|を付与|にする|にさせる|を重ね掛け|を2つ)').test(d) && targets.length) { const times = key === 'confusion' && /こんらん】?を\s*2\s*つ|こんらん】?を\s*2\s*回/.test(d) ? 2 : 1; withDebuffEvent(() => { for (const x of targets) for (let n = 0; n < times; n++) ailment(x, key, key === 'charm' ? h.uid : null) }); applied = true } }
  if (/状態異常を\d*つ?解除|状態異常を治療/.test(d) && targets.length) { for (const x of targets) cure(x); applied = true }
  if (/攻撃できなく/.test(d) && targets.length) { for (const x of targets) { if (/次の行動順|次に行う攻撃/.test(d)) banAttackNextAction(x); else { x.banAttackTurn = Math.max(x.banAttackTurn || -1, game.turn + (/次のターン/.test(d) ? 1 : 0)); log(`${x.name}は${x.banAttackTurn > game.turn ? '次のターン' : 'このターン'}攻撃できない`) } } applied = true }
  if (/行動できなく|行動不能/.test(d) && ! /攻撃できなく/.test(d) && targets.length) { for (const x of targets) { x.skipNextAction = Math.max(x.skipNextAction || 0, 1); log(`${x.name}は次の行動を行えない`) } applied = true }
  if (/次に受ける攻撃.{0,12}(?:防ぐ|無効)/.test(d)) { for (const x of (targets.length ? targets : [h])) { x.nextBarrier = (x.nextBarrier || 0) + 1; log(`${x.name}：次に受ける攻撃を1回防ぐ効果を付与`) } applied = true } else if (/(?:敵|相手)の攻撃を受けない|攻撃を受けない/.test(d)) { for (const x of (targets.length ? targets : [h])) { x.immuneTurn = game.turn; log(`${x.name}：このターン、敵の攻撃を受けない状態になった`) } applied = true }
  const reduceMatch = d.match(/(?:被ダメージ|受けるダメージ|攻撃のダメージ)を?\s*[-−]\s*(\d+)/); if (reduceMatch && targets.length) { const amount = Number(reduceMatch[1]); for (const x of targets) x.nextIn.push(amount); applied = true }
  if (/ベンチに戻す/.test(d) && targets.length) { for (const x of targets) { removeFromField(x); log(`${x.name}をベンチへ戻した`) } applied = true } else if (/このキャラクターはベンチに戻る|自分をベンチに戻る|ベンチに戻る/.test(d)) { removeFromField(h); log(`${h.name}がベンチへ戻る`); applied = true }
  if (!applied) { setManualPending(h, sk, target?.uid || h.uid); log(`自動処理に未対応のため手動裁定：${h.name}「${sk.name}」`); return true }
  log(`公式カード効果を処理：${h.name}「${sk.name}」`); return false
}

async function finishAllyChoicePrompt(uids) {
  const prompt = game?.allyChoicePrompt; if (!prompt) return;
  const actor = unitByUid(prompt.actorUid);
  game.allyChoicePrompt = null;
  if (!actor) { renderPersist(); return }
  const side = ownerOf(actor);
  const chosen = [...new Set(uids || [])].map(uid => game.players[side].team.find(x => x.uid === uid)).filter(x => x && x.hp > 0 && field(side).some(f => f.uid === x.uid)).slice(0, 2);
  for (const x of chosen) x.nextCommercialBarrier = (x.nextCommercialBarrier || 0) + 1;
  log(chosen.length ? `けっかい：${chosen.map(x => x.name).join('、')}が次に受ける攻撃を防ぐ（やみカード攻撃は半減）` : 'けっかい：対象が選ばれなかったため不発');
  if (prompt.repeatLeft > 0 && game.phase === 'acting') {
    game.allyChoicePrompt = { actorUid: actor.uid, skillName: prompt.skillName, selected: [], repeatLeft: prompt.repeatLeft - 1 };
    log('超排撃（リジェクト）：「けっかい」の効果を2回目として解決。もう一度選んでください');
    renderPersist(); return;
  }
  if (game.actionBanner) { game.actionBanner.status = '処理完了'; game.actionBanner.resultLines = game.log.slice(0, 6).reverse() }
  renderPersist(); await pause(ACTION_RESULT_DELAY_MS); if (game?.phase === 'acting') endAction(actor);
}
function applyOtomeChoice(h, target, choice) {
  if (!h || !target || target.hp <= 0) return;
  if (choice === 0) { withDebuffEvent(() => ailment(target, 'charm', h.uid)); log(`おとめのいのり：${target.name}を${h.name}に対するみりょうにした`); }
  else if (choice === 1) { withDebuffEvent(() => ailment(target, 'confusion')); log(`おとめのいのり：${target.name}をこんらんにした`); }
  else { target.skipNextAction = Math.max(target.skipNextAction || 0, 1); log(`おとめのいのり：${target.name}は次の行動を行えない`); }
}
async function finishChoiceSkillPrompt(choice) {
  const prompt = game?.choiceSkillPrompt; if (!prompt) return;
  const actor = unitByUid(prompt.actorUid);
  const target = unitByUid(prompt.targetUid);
  game.choiceSkillPrompt = null;
  if (!actor) { renderPersist(); return }
  if (target && target.hp > 0 && [0, 1, 2].includes(choice)) applyOtomeChoice(actor, target, choice);
  else log(`おとめのいのり：対象が効果を受けられないため不発`);
  if (prompt.repeatLeft > 0 && target && target.hp > 0 && game.phase === 'acting') {
    game.choiceSkillPrompt = { actorUid: actor.uid, targetUid: target.uid, skillName: prompt.skillName, repeatLeft: prompt.repeatLeft - 1 };
    log('超排撃（リジェクト）：「おとめのいのり」の効果を2回目として解決。もう一度選んでください');
    renderPersist(); return;
  }
  if (game.actionBanner) { game.actionBanner.status = '処理完了'; game.actionBanner.resultLines = game.log.slice(0, 6).reverse() }
  renderPersist(); await pause(ACTION_RESULT_DELAY_MS); if (game?.phase === 'acting') endAction(actor);
}
async function finishCopySkillPrompt(candidateIndex = null) {
  const prompt = game?.copySkillPrompt; if (!prompt) return;
  const actor = unitByUid(prompt.actorUid);
  if (!actor) { game.copySkillPrompt = null; renderPersist(); return }
  const candidate = Number.isInteger(candidateIndex) ? prompt.candidates[candidateIndex] : null;
  if (candidate && (actor.copiedSkills || []).filter(x => !x.momoExtra).length < 2) {
    actor.copiedSkills = actor.copiedSkills || [];
    actor.copiedSkills.push({ sourceId: candidate.sourceId, sourceName: candidate.sourceName, skillIndex: candidate.skillIndex, skill: candidate.skill });
    log(`${actor.name}が${candidate.sourceName}「${candidate.skill.name}」をコピー。以後、元のコストで使用できます`);
  } else log(`${actor.name}はコピーを見送った`);
  game.copySkillPrompt = null;
  if (game.actionBanner) { game.actionBanner.status = '処理完了'; game.actionBanner.resultLines = game.log.slice(0, 6).reverse() }
  renderPersist(); await pause(ACTION_RESULT_DELAY_MS); if (game?.phase === 'acting') endAction(actor);
}

// 追加カードは、カード入力画面で指定した自動処理だけを実行する。
// 複雑な能力は必ず手動裁定に移行し、無言で無効化しない。
async function executeImportedSkill(h, i, t, sourceId = null) {
  let sk = HERO_MAP[sourceId ?? h.id].skills[i], effect = sk.effect || { type: 'manual', value: 0 }; let amount = Math.max(0, Math.floor(Number(effect.value) || 0)); let s = ownerOf(h);
  if (sourceId === null && h.id <= 101) return await executeOfficialSkill(h, i, t);
  if (effect.type === 'manual') { setManualPending(h, sk, t?.uid || null); log('手動裁定が必要：' + h.name + '「' + sk.name + '」'); return true }
  if (effect.type === 'draw') { draw(s, Math.max(1, amount)); return false }
  if (!t || t.hp <= 0) { log('この技の対象が存在しません'); return false }
  switch (effect.type) {
    case 'damage': await damage(h, t, amount, 0, { name: sk.name }); break; case 'true_damage': directDamage(h, t, amount, sk.name, true); break;
    case 'heal': heal(t, amount); break; case 'burn': ailment(t, 'burn'); break; case 'poison': ailment(t, 'poison'); break; case 'sleep': ailment(t, 'sleep'); break;
    case 'buff_attack': buff(t, 'attack', amount, 1); break; case 'buff_defense': buff(t, 'defense', amount, 1); break; case 'buff_speed': buff(t, 'speed', amount, 1); break; case 'shield': nextShield(t, amount); break;
    default: setManualPending(h, sk, t.uid); return true
  }
  log(h.name + '「' + sk.name + '」の追加カード効果を適用'); return false
}
function applyManualChange(op, targetUid, amount) {
  let p = game?.manualPending; if (!p) return; let t = unitByUid(targetUid); let h = unitByUid(p.actorUid); if (!t || !h) return;
  amount = Math.max(0, Math.min(9999, Math.floor(Number(amount) || 0))); p.targetUid = t.uid;
  const names = { attack_down: 'こうげき減少', defense_down: 'ぼうぎょ減少', speed_down: 'すばやさ減少', charm: 'みりょう付与', damage: 'HP減少', heal: 'HP回復', attack: 'こうげき増加', defense: 'ぼうぎょ増加', speed: 'すばやさ増加', burn: 'やけど付与', poison: 'どく付与', sleep: 'ねむり付与', confusion: 'こんらん付与', magnet: '磁気波動付与', cure: '状態異常解除', immune: '敵の攻撃を受けない状態', draw: 'カードを引く' };
  const before = { hp: t.hp, maxHp: t.maxHp, immuneTurn: t.immuneTurn, attack: stat(t, 'attack'), defense: stat(t, 'defense'), speed: stat(t, 'speed'), burn: t.burn, poison: t.poison, sleep: t.sleep, confusion: t.confusion, charm: t.charm, marks: t.marks, hand: game.players[ownerOf(h)].hand.length };
  switch (op) { case 'damage': updateHp(t, -amount); break; case 'heal': heal(t, amount); break; case 'attack': case 'defense': case 'speed': buff(t, op, amount, 1); break; case 'attack_down': case 'defense_down': case 'speed_down': buff(t, op.replace('_down', ''), -amount, 1); break; case 'burn': case 'poison': case 'sleep': case 'confusion': ailment(t, op); break; case 'charm': ailment(t, 'charm', h.uid); break; case 'magnet': magnet(t, 1); break; case 'cure': cure(t); break; case 'immune': t.immuneTurn = game.turn; break; case 'draw': draw(ownerOf(h), Math.max(1, amount)); break; default: return }
  const after = { hp: t.hp, maxHp: t.maxHp, immuneTurn: t.immuneTurn, attack: stat(t, 'attack'), defense: stat(t, 'defense'), speed: stat(t, 'speed'), burn: t.burn, poison: t.poison, sleep: t.sleep, confusion: t.confusion, charm: t.charm, marks: t.marks, hand: game.players[ownerOf(h)].hand.length };
  const diffs = []; if (before.immuneTurn !== after.immuneTurn && after.immuneTurn === game.turn) diffs.push('このターン敵の攻撃を受けない'); for (const key of ['hp', 'maxHp', 'attack', 'defense', 'speed']) if (before[key] !== after[key]) diffs.push(`${({ hp: 'HP', maxHp: '最大HP', attack: 'こうげき', defense: 'ぼうぎょ', speed: 'すばやさ' })[key]} ${before[key]}→${after[key]}`); for (const key of ['burn', 'poison', 'sleep', 'confusion', 'charm', 'marks']) if (before[key] !== after[key]) diffs.push(`${({ burn: 'やけど', poison: 'どく', sleep: 'ねむり', confusion: 'こんらん', charm: 'みりょう', marks: '磁気波動' })[key]} ${before[key]}→${after[key]}`); if (before.hand !== after.hand) diffs.push(`操作側の手札 ${before.hand}→${after.hand}`);
  const reason = p.skillName || '手動調整'; log(`手動パラメーター調整［${reason}］${t.name}：${diffs.join('、') || names[op] || op}（操作：${names[op] || op}${['damage', 'heal', 'attack', 'defense', 'speed', 'attack_down', 'defense_down', 'speed_down', 'draw'].includes(op) ? ' ' + amount : ''}）`); if (game.actionBanner) game.actionBanner.resultLines = game.log.slice(0, 6).reverse(); persist(); render()
}
async function resolveRiyohoCard(cardName, targetUid, discardName = null) {
  const q = game?.manualPending, actor = q && unitByUid(q.actorUid);
  if (!q?.variableCard || !actor || q.variableCardUsed) return;
  const side = ownerOf(actor), p = game.players[side], at = p.hand.indexOf(cardName); if (at < 0) return;
  if (cardName === 'まほうの甲冑' && p.usedMagicArmor) { alert('まほうの甲冑は1試合1回です'); return }
  if (cardName === 'ヒメアオホノカ' && !himeRiyohoAvailable(side)) { alert('りようほう経由のヒメアオホノカは、出場から5ターン以内の味方がフィールドにいる場合のみ使用できます'); return }
  let target = targetUid ? unitByUid(targetUid) : null;
  if (cardName === EXCEED_CARD) {
    const used = game.exceedUsedTargets[side] || (game.exceedUsedTargets[side] = []);
    if (!target || target.hp <= 0 || ownerOf(target) !== side || !isOnField(target) || used.includes(target.uid) || !['reject', 'convert', 'liberate'].includes(q.variableMode)) return;
    p.hand.splice(at, 1); p.discard.push(cardName); q.variableCardUsed = true; used.push(target.uid);
    // 共通効果は選択効果によらず必ず発動する
    target.exceedPenaltyTurn = game.turn + 1;
    log('超過機構：' + target.name + 'に共通効果。次のターン、HP以外の全ステータス0・行動不可・ベンチへ戻れない');
    if (q.variableMode === 'reject') target.exceedRejectTurn = game.turn;
    else if (q.variableMode === 'convert') { target.exceedConvertTurn = game.turn; target.exceedConvertDamage = 0 }
    else { target.hp = target.maxHp; target.exceedLiberate = { turn: game.turn, stats: { attack: stat(target, 'attack') * 2, defense: stat(target, 'defense') * 2, speed: stat(target, 'speed') * 2 } } }
    log(`りようほう：${cardName}の${q.variableMode}効果を${target.name}に適用`); persist(); render(); return;
  }
  const type = cardName.match(/^([123])MP$/) ? 'enemy' : ['ほのおカード', 'どくカード'].includes(cardName) ? 'enemy' : ['いずみのみず', 'にがいお茶', 'つちのかたまり', 'かみなりのたね', 'かんぽうゼリー', '市販結界装置'].includes(cardName) ? 'ally' : ['流れる魔力', '止められた魔力', 'まほうの甲冑', 'ひらめきの一手', 'ヒメアオホノカ'].includes(cardName) ? 'none' : 'any';
  const isActiveTaunt = target && activeTaunts(side).some(x => x.uid === target.uid);
  if (type !== 'none' && (!target || target.hp <= 0 && !isActiveTaunt || !field(ownerOf(target)).some(x => x.uid === target.uid) && !isActiveTaunt || type === 'enemy' && ownerOf(target) === side || type === 'ally' && ownerOf(target) !== side)) return;
  p.hand.splice(at, 1); if (cardName !== 'ヒメアオホノカ') p.discard.push(cardName); q.variableCardUsed = true;
  if (target && ownerOf(target) !== side && ['enemy', 'any'].includes(type)) target = forceTauntTarget(actor, target);
  const mp = cardName.match(/^([123])MP$/);
  if (mp) await damage(actor, target, 0, Number(mp[1]) * 10, { trueOnly: true, name: `りようほう（${cardName}）` });
  else switch (cardName) {
    case 'ほのおカード': ailment(target, 'burn'); break;
    case '葉っぱカード': target.nextBarrier = (target.nextBarrier || 0) + 1; log(`${target.name}：次に受ける攻撃を防ぐ`); break;
    case '水カード': if (ownerOf(target) === side) heal(target, 10); else updateHp(target, -10); target.banFireUntilAction = true; log(`${target.name}は次の行動までほのおカードの技・効果を受けられない`); break;
    case 'やみカード': target.buffs.push({ stat: 'attack', amount: 10, until: game.turn + 99, variableDarkBuff: true }); target.banSkills = Math.max(1, target.banSkills || 0); target.variableBanTrait = true; log(`${target.name}：攻撃＋10、次の行動まで技・とくせいを封じる`); break;
    case '風カード': target.nextActionGuaranteed = true; log(`${target.name}：次の行動の成功を保証`); break;
    case 'どくカード': ailment(target, 'poison'); break;
    case 'ひかりカード': game.actionOrderShift = { targetUid: target.uid, casterUid: actor.uid, createdTurn: game.turn }; log(`ひかりカード：${target.name}の次の行動を${actor.name}の次の行動直前へ移す予約`); break;
    case 'いずみのみず': heal(target, 30); break;
    case 'にがいお茶': extraAttack(target, 30, game.turn); break;
    case 'つちのかたまり': buff(target, 'defense', 30, 0); break;
    case 'かみなりのたね': buff(target, 'speed', 30, 0); break;
    case 'かんぽうゼリー': cure(target); break;
    case '流れる魔力': p.mpMod -= 1; break;
    case '止められた魔力': game.players[1 - side].mpMod += 1; break;
    case 'まほうの甲冑': p.usedMagicArmor = true; field(side).forEach(x => x.shieldTurn = game.turn); break;
    case 'ひらめきの一手': { const di = discardName ? p.hand.indexOf(discardName) : (p.hand.length ? rand(p.hand.length) : -1); if (di >= 0) { const dropped = p.hand.splice(di, 1)[0]; p.discard.push(dropped); log(`ひらめきの一手：手札の${dropped}を捨て、カードを2枚引く`) } draw(side, 2); break }
    case 'ヒメアオホノカ': placeHime(side); break;
    case '市販結界装置': target.nextCommercialBarrier = (target.nextCommercialBarrier || 0) + 1; break;
  }
  log(`りようほう：${cardName}を使用（補助カードのターン制限には算入しない）`); if (game.actionBanner) game.actionBanner.resultLines = game.log.slice(0, 6).reverse(); persist(); render()
}
async function finishManual() { let p = game?.manualPending; if (!p) return; if (p.variableCard && !p.variableCardUsed) { alert('「りようほう」は手札からカードを1枚選んで使ってください。'); return } let h = unitByUid(p.actorUid); game.manualPending = null; log('手動裁定完了：' + (p.skillName || '効果処理')); if (game.actionBanner) { game.actionBanner.status = '処理完了'; game.actionBanner.resultLines = game.log.slice(0, 6).reverse() }; if (p.deathTrigger) { renderPersist(); await pause(ACTION_RESULT_DELAY_MS); if (processDeathQueue()) return; if (game._resumeBeginTurnPrompts) { game._resumeBeginTurnPrompts = false; if (!checkVictory()) beginSupportPrompts(); renderPersist(); return } if (!checkVictory() && game.phase === 'acting') nextActor(); renderPersist(); return } if (h && p.exceedRepeat) { const target = p.exceedRepeat.targetUid ? unitByUid(p.exceedRepeat.targetUid) : null; if (p.exceedRepeat.targetUid && (!target || target.hp <= 0 || !field(ownerOf(target)).some(x => x.uid === target.uid))) log('超排撃（リジェクト）：同じ対象が効果を受けられないため、2回目は不発'); else { log('超排撃（リジェクト）：手動処理した技の効果を2回目として解決'); waiting = true; const manual = await skillEffect(h, p.exceedRepeat.skillIndex, target); if (manual) { rememberLastSkillUse(ownerOf(h), battleSkill(h, p.exceedRepeat.skillIndex) || { name: p.skillName, special: [] }); if (game.actionBanner) game.actionBanner.status = '手動処理待ち'; waiting = false; renderPersist(); return; } } } if (h && p.consumeAction) { renderPersist(); waiting = true; await pause(ACTION_RESULT_DELAY_MS); waiting = false; endAction(h) } else if (game.pendingDeathTraits?.length) processDeathQueue(); else { checkVictory(); renderPersist() } }

function startAssist(side, name, target, discardName = null, opts = {}) {
  const declaration = game?.supportPrompt;
  if (waiting || game.phase !== 'acting' || !declaration || declaration.side !== side || declaration.cardName !== name) return; let p = game.players[side]; if (p.assistUsed || !supportAvailable(side, name)) return;
  let idx = p.hand.indexOf(name); if (idx < 0) return;
  if (name === 'まほうの甲冑' && p.usedMagicArmor) { alert('まほうの甲冑は1試合に1回です'); return }
  p.hand.splice(idx, 1); if (name !== 'ヒメアオホノカ') p.discard.push(name); p.assistUsed = true; game.dailyStats = game.dailyStats || { support: [0, 0] }; game.dailyStats.support[side] = (game.dailyStats.support[side] || 0) + 1; selected = null; log(`${side ? '赤' : '青'} 補助：「${name}」`);
  switch (name) { case 'いずみのみず': heal(target, 30); break; case 'にがいお茶': extraAttack(target, 30, game.turn); break; case 'つちのかたまり': buff(target, 'defense', 30, 0); break; case 'かみなりのたね': buff(target, 'speed', 30, 0); break; case 'かんぽうゼリー': cure(target); break; case '流れる魔力': p.mpMod -= 1; break; case '止められた魔力': game.players[1 - side].mpMod += 1; break; case 'まほうの甲冑': p.usedMagicArmor = true; field(side).forEach(x => x.shieldTurn = game.turn); break; case '市販結界装置': if (target) { target.nextCommercialBarrier = (target.nextCommercialBarrier || 0) + 1; log(`市販結界装置：${target.name}に次の攻撃を防ぐ結界を付与（やみカード攻撃は半減）`) } break; case 'ひらめきの一手': { const di = discardName ? p.hand.indexOf(discardName) : (p.hand.length ? rand(p.hand.length) : -1); if (di >= 0) { const dropped = p.hand.splice(di, 1)[0]; p.discard.push(dropped); log(`ひらめきの一手：手札の${dropped}を捨て、カードを2枚引く`) } draw(side, 2); break } case 'ヒメアオホノカ': placeHime(side); if (opts.himeImmediate) triggerHime(side); break; }
  finishSupportPrompt(); renderPersist()
}
