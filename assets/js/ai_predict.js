/* AI評価・行動予測（みぬき/みらいよち）・ラブレター — engine.js から切り出し（2026-12-21 分割案A） */
'use strict';
function aiDifficulty(){return game?.aiDifficulty||config.aiDifficulty||'easy'}
function aiStatusValue(h){return (h.burn||0)*13+(h.poison||0)*16+(h.confusion||0)*17+(h.sleep?42:0)+(h.combustion?30:0)+(h.skipNextAction?38:0)}
function aiSkillText(s){return `${s?.name||''} ${s?.desc||''} ${(s?.special||[]).join(' ')}`}
function aiThreatScore(enemy){
 let best=0;
 for(let i=0;i<(HERO_MAP[enemy.id]?.skills||[]).length;i++){
  const sk=HERO_MAP[enemy.id].skills[i]; if(!getPayment(0,sk,enemy)||skillExhausted(enemy,sk,i))continue;
  const tx=aiSkillText(sk),dm=tx.match(/(\d+)\s*(?:ダメージ|のダメージ)/);
  let v=stat(enemy,'attack')*.28+(dm?Number(dm[1])*.65:0);
  if(/全体|全員|敵全体/.test(tx))v+=25;
  if(/ねむり|みりょう|行動不能|封印|即死|強力/.test(tx))v+=22;
  if(/やけど|どく|こんらん/.test(tx))v+=12;
  best=Math.max(best,v);
 }
 return best+stat(enemy,'speed')*.08+(enemy.hp<=35?8:0)
}
function aiTarget(actor,type,pool,diff){
 if(!pool.length)return null;
 if(type==='enemy' && actor && ((baseCardId(actor)>=1012 && baseCardId(actor)<=1017)||(actor.id>=1212&&actor.id<=1217)) && pool.length===3) return pool[1];
 if(diff==='easy')return type==='self'?actor:type==='ally'?pool.slice().sort((a,b)=>(b.maxHp-b.hp)-(a.maxHp-a.hp))[0]:type==='any'?pool[rand(pool.length)]:pool.slice().sort((a,b)=>a.hp-b.hp)[0];
 const side=ownerOf(actor),ally=type==='ally'||(type==='any'&&pool.some(x=>ownerOf(x)===side));
 if(type==='self')return actor;
 return pool.slice().sort((a,b)=>{
  const score=x=>ally?aiStatusValue(x)*.8+(x.maxHp-x.hp)*.35+(diff==='hard'?aiThreatScore(x)*.2:0):
   (x.hp<=stat(actor,'attack')?55:0)+(diff==='hard'?aiThreatScore(x)*.75:0)+(x.hp<=35?18:0)-x.hp*.18;
  return score(b)-score(a)
 })[0]
}
function aiSkillScore(actor,skill,side,target,diff){
 function c2DebilitatedForAI(x){return !!(x&&(x.burn||x.poison||x.sleep||x.confusion||x.charm||x.combustion||statDebuff(x)))}
 const tx=aiSkillText(skill);let v=0,dm=tx.match(/(\d+)\s*(?:ダメージ|のダメージ)/);
 if(dm)v+=Number(dm[1])*.8;
 if(/攻撃|ダメージ|斬|撃|砲|弾/.test(tx))v+=18+stat(actor,'attack')*.12;
 if(/全体|全員|すべての敵|敵全体/.test(tx))v+=field(1-side).length*12;
 if(/やけど|どく|ねむり|こんらん|みりょう|行動不能|封印/.test(tx))v+=20;
 if(/防御|シールド|軽減|無効化/.test(tx))v+=13;
 if(/強化|攻撃力.*上昇|防御力.*上昇|素早さ.*上昇/.test(tx))v+=12;
 if(target&&ownerOf(target)===side){
  if(/回復|治療|HP\s*[＋+]|HPを.*回復/.test(tx))v+=Math.min(target.maxHp-target.hp,60)*.75-8;
  if(/状態異常.*(回復|解除)|(回復|解除|治療).*(やけど|どく|ねむり|こんらん|みりょう|状態異常)/.test(tx))v+=aiStatusValue(target)*.9;
 }else if(target&&/(即死|撃破|戦闘不能)/.test(tx)&&target.hp<=40)v+=80;
 const id=baseCardId(actor), foes=field(1-side), allies=field(side);
 if(id===1200&&foes.some(x=>x.marks<3))v+=18;
 if(id===1201&&foes.some(x=>x.marks>0))v+=55;
 if(id===1203&&foes.filter(x=>x.marks>0).length>=2)v+=50;
 if(id===1204&&allies.some(x=>x.hp<x.maxHp-35))v+=35;
 if(id===1205&&target?.marks>0)v+=35;
 if(id===1208&&foes.length&&target?.hp<=90)v+=35;
 if(id===1210&&target&&ownerOf(target)===side&&target.hp<target.maxHp-35)v+=30;
 if(id===1213&&stat(actor,'defense')>=60)v+=25;
 if((id===1214||id===1215)&&foes.length>=2)v+=25;
 if(id===1217&&foes.length>=3)v+=35;
 if(id===1219&&target&&HERO_MAP[target.id]?.skills?.length)v+=20;
 if(id===1220&&target&&c2DebilitatedForAI(target))v+=35;
 if(id===1222&&target)v+=20;
 if(id===1223&&target&&c2DebilitatedForAI(target))v+=55;
 if(id===1225&&target?.combustion)v+=35;
 if(id===1226&&foes.length>=2)v+=35;
 if(id===1227&&target?.combustion)v+=50;
 if(id===1234&&game.players[side].attacks>0)v+=35;
 if(['どろぬま','みんなのためなら','ぎたい','からっかぜ','そうぞう','ヒトじゃないからわかること','しつじのつとめ','マジックミラー'].includes(skill.name)){v+=32;
  if(skill.name==='どろぬま'&&foes.length<2)v-=200;
  if(skill.name==='そうぞう'){const slots=fieldSlots(side),si=slots.findIndex(x=>x&&x.uid===actor.uid);if(si!==0&&si!==2)v-=200;}
  if(skill.name==='ヒトじゃないからわかること'&&!foes.some(x=>isNonHuman(x)))v-=200;
  if(skill.name==='しつじのつとめ'){const slots=fieldSlots(side),si=slots.findIndex(x=>x&&x.uid===actor.uid);const nb=si>0&&slots[si-1]?slots[si-1]:(si>=0&&si<2?slots[si+1]:null);if(!nb)v-=200;else if(nb.hp>nb.maxHp*0.2)v-=18;}
  if((skill.name==='みんなのためなら'||skill.name==='しつじのつとめ')&&actor.guardBody&&game.turn<=actor.guardBody.untilTurn)v-=60;
  if(skill.name==='からっかぜ'&&actor.reflectNext&&game.turn<=actor.reflectNext.untilTurn)v-=60;
  if(skill.name==='マジックミラー'&&actor.magicMirror&&game.turn<=actor.magicMirror.untilTurn)v-=60;
 }
 if(['イカサマ','こううんのめがみ','くもがくれ','おとしあな'].includes(skill.name)){v+=32;
  if((skill.name==='イカサマ'||skill.name==='こううんのめがみ')&&luckActive(side))v-=60;
  if(skill.name==='くもがくれ'&&(actor.kumogakureTurn||0)>=game.turn+1)v-=60;
  if(skill.name==='おとしあな'&&target&&effectImmune(target))v-=25;
 }
 if(skill.name==='「食事」として見るまものがく')v+=[...field(0),...field(1)].some(x=>x.hp>0&&isNonHuman(x)&&ownerOf(x)!==side)?45:-200;
 if(['タイムセール','きょうふう','さかさづり'].includes(skill.name)){v+=32;
  if(skill.name==='タイムセール'){const toAct=field(side).filter(x=>x.uid!==actor.uid&&!x.acted&&x.hp>0).length;if(!toAct)v-=200;else v+=8*Math.min(3,toAct);}
  if(skill.name==='きょうふう'){const foeFire=game.players[1-side].team.some(x=>x.hp>0&&battleSkills(x).some(s=>(s.special||[]).includes('ほのお')&&isAttackSkill(s)));if(!foeFire)v-=200;if(kyoufuActive(1-side)&&game.kyoufuUntilTurn[1-side]>game.turn)v-=60;}
  if(skill.name==='さかさづり'){const allies=field(side).filter(x=>x.hp>0);const waterUsers=allies.filter(x=>battleSkills(x).some(s=>(s.special||[]).includes('水'))).length;if(!waterUsers)v-=200;else v+=6*Math.min(3,waterUsers);if(allies.length&&allies.every(x=>sakasazuriActive(x)))v-=60;}
 }
 const pay=getPayment(side,skill,actor);v-=Math.max(0,(pay?.length||0)-1)*3;
 if(diff==='hard'&&target&&ownerOf(target)!==side)v+=aiThreatScore(target)*.08;
 return v
}


// ===== みぬき／みらいよち 予測方式（2026-12-21、群5情報系） =====
// 原文: みぬき4MP「選択した敵のキャラクターが次にどの行動を取るか、
// 相手プレイヤーに聞く。相手プレイヤーは正直に答えること」、
// みらいよち3MP「次に指定した敵のキャラクターが行う行動が90%でわかる」。
// ユーザー提案方式: その時点の盤面でAIが一番選ぶ確率が高い行動を提示する。
// 通常対戦は通常/hard AIのスコア選択を再現し、チャレンジLv.2・無限塔・
// 変異塔はステージ専用AIルーチンをドライラン（盤面スナップショット上で
// actSkill/actNormal/endActionを捕捉）して専用AIの行動条件そのもので予測する。
// 対人戦（local）は相手が正直に答える原文どおり手動裁定のまま。
// 測定: predict-accuracy-report-20261221.md（通常AI近似ではLv.2技名55〜61%）。
const PREDICT_SKILLS = new Set(['みぬき', 'みらいよち']);
function predictGenericAction(foe) {
  const diff = aiDifficulty() === 'easy' ? 'normal' : aiDifficulty();
  const candidates = battleSkills(foe).map((s, i) => ({ s, i, p: getPayment(1, s, foe) }))
    .filter(x => x.p && !skillExhausted(foe, x.s, x.i) && canAiUseSkill(foe, x.s, x.i) && !skillBanned(foe) && !(attackBanned(foe) && isAttackSkill(x.s)));
  const options = candidates.map(x => {
    const type = skillTargetType(foe, x.s, x.i);
    const targets = type === 'ally' ? field(1) : type === 'self' ? [foe] : type === 'any' ? [...field(0), ...field(1)] : type === 'none' ? [] : field(0);
    const target = aiTarget(foe, type, targets, diff);
    return { ...x, type, target, score: aiSkillScore(foe, x.s, 1, target, diff) };
  }).sort((a, b) => b.score - a.score);
  const best = options[0];
  const chosen = best && best.score >= (diff === 'hard' ? 5 : 12) ? best : null;
  let t = chosen ? chosen.target : aiTarget(foe, 'enemy', field(0), diff);
  if (t && foe.doronuma && game.turn <= foe.doronuma.untilTurn && (!chosen || isAttackSkill(chosen.s))) {
    const fixed = unitByUid(foe.doronuma.targetUid);
    if (fixed && !declareUntargetable(fixed)) t = fixed;
  }
  if (t && (attackBannedAgainst(foe, t.uid) || declareUntargetable(t))) {
    const alt = field(0).filter(f => !attackBannedAgainst(foe, f.uid) && !declareUntargetable(f)).sort((a, b) => a.hp - b.hp)[0];
    if (alt) t = alt;
  }
  return { name: chosen ? chosen.s.name : '通常攻撃', targetName: t ? t.name : null, source: 'generic' };
}
function predictRoutineFor(foe) {
  const registry = globalThis.__lv2EnemyAI || {};
  if (!game?.challenge) return null;
  if (game.challenge.id === 'challenge2' || game.challenge.id === 'tower') return registry[game.challenge.formation] || null;
  if (game.challenge.id === 'mutation') {
    if (typeof mutationAiMode !== 'undefined' && mutationAiMode === 'generic') return null;
    const origin = typeof mutationOriginOf === 'function' ? mutationOriginOf(foe.id) : null;
    return origin ? registry[origin] || null : null;
  }
  return null;
}
async function predictStageAction(foe, routine) {
  // 専用AIルーチンを盤面コピー上で実行し、選択だけを捕捉する。
  // 実盤面・手札・ログ・waitingは一切変更しない。
  const savedGame = game, savedWaiting = waiting, savedSelected = selected;
  const origActSkill = actSkill, origActNormal = actNormal, origEndAction = endAction;
  let captured = null;
  try {
    game = cloneJson(savedGame);
    game.current = { side: 1, uid: foe.uid };
    game.manualPending = null;
    waiting = false; selected = null;
    actSkill = async (h, i, t) => { if (!captured) captured = { name: battleSkills(h)[i]?.name || '技', targetName: t ? t.name : null, source: 'stage' }; };
    actNormal = async (h, t) => { if (!captured) captured = { name: '通常攻撃', targetName: t ? t.name : null, source: 'stage' }; };
    endAction = (h) => { if (!captured) captured = { name: 'パス（行動しない）', targetName: null, source: 'stage' }; };
    const done = await routine.action();
    if (done === false && !captured) return null;
    return captured;
  } catch (e) {
    return null;
  } finally {
    game = savedGame; waiting = savedWaiting; selected = savedSelected;
    actSkill = origActSkill; actNormal = origActNormal; endAction = origEndAction;
  }
}
async function predictEnemyAction(foe) {
  if (foe.declaredSkill && foe.declaredSkill.turn === game.turn && !foe.acted)
    return { name: foe.declaredSkill.name, targetName: null, source: 'declared' };
  const routine = predictRoutineFor(foe);
  if (routine && typeof routine.action === 'function') {
    const p = await predictStageAction(foe, routine);
    if (p) return p;
  }
  return predictGenericAction(foe);
}
async function executePredictSkill(h, sk, target, side) {
  if (!target || target.hp <= 0) { log(`${sk.name}：対象がいないため不発`); return false }
  if (game.mode === 'local') {
    setManualPending(h, sk, target.uid);
    log(`手動裁定が必要：${h.name}「${sk.name}」（対人戦では相手プレイヤーが正直に答える）`);
    return true;
  }
  if (side === 1) { // AI使用時は情報に機械的意味がないため内容を表示しない
    log(`${h.name}「${sk.name}」：AIは次の行動の予測情報を得た`);
    return false;
  }
  if (sk.name === 'みらいよち' && !luckRoll(h, .9)) {
    log(`${h.name}「みらいよち」：${target.name}の次の行動はわからなかった（90%判定失敗）`);
    return false;
  }
  const p = await predictEnemyAction(target);
  const targetText = p.targetName ? `（対象は${p.targetName}の見込み）` : '';
  const notes = [];
  if (p.source === 'stage') notes.push('専用AIの行動条件から予測');
  if (p.source === 'declared') notes.push('宣言済みの技');
  if (!game.challenge && aiDifficulty() === 'easy') notes.push('easy AIはランダムに行動するため信頼度は低めです');
  log(`${h.name}「${sk.name}」予測：${target.name}は「${p.name}」を使う見込み${targetText}${notes.length ? `（${notes.join('／')}）` : ''}。盤面が変わると外れることがあります`);
  target.predictedAction = { name: p.name, targetName: p.targetName, turn: game.turn, untilTurn: game.turn + 1, byUid: h.uid, skillName: sk.name };
  return false;
}

// ラブレター...？（No.31ありっち、7MP、バトル中1回）原文:「次に行動する敵の
// キャラクターを、味方のキャラクターにする。ただし、そのキャラクターはその
// ターン中はベンチにいることとする。ただし、バトル中に1回しか使えない。」
// 対象は使用時点で未行動の敵フィールドのうち行動順（確定先手→行動順すばやさ
// 降順→確定後手）で先頭の敵（同速はランダム）。持続はバトル中ずっと味方。
// 付け替えは team所属・h.side・field・planned の4点（uidは変えない）。
// 敵残り1人を奪えばその時点で勝利。AIは使わない（コピー・再発動でAI側が
// 発動しても不発）。対人戦でも自動（秘匿要素なし）。
function nextEnemyActor(side) {
  const foes = field(1 - side).filter(h => h.hp > 0 && !h.acted);
  if (!foes.length) return null;
  const firstTier = foes.filter(h => h.declarePriorityTurn === game.turn && h.declarePriority === 'first');
  const nonLast = foes.filter(h => !(h.declarePriorityTurn === game.turn && h.declarePriority === 'last'));
  const pool = firstTier.length ? firstTier : nonLast.length ? nonLast : foes;
  const maximum = Math.max(...pool.map(h => orderSpeed(h)));
  const high = pool.filter(h => orderSpeed(h) === maximum);
  return high[rand(high.length)];
}
async function executeLoveLetter(h, sk, side) {
  if (aiControlledSide(side)) { log(`${h.name}「ラブレター...？」：AIは使用できないため不発`); return false; }
  if (h.loveLetterUsed) { log(`${h.name}「ラブレター...？」：バトル中に1回しか使えないため不発`); return false; }
  const target = nextEnemyActor(side);
  if (!target) { log(`${h.name}「ラブレター...？」：次に行動する敵がいないため不発`); return false; }
  h.loveLetterUsed = true;
  const from = 1 - side;
  game.players[from].field = normalizeFieldSlots(game.players[from].field).map(u => u === target.uid ? null : u);
  if (Array.isArray(game.planned[from])) game.planned[from] = normalizeFieldSlots(game.planned[from]).map(u => u === target.uid ? null : u);
  game.players[from].team = game.players[from].team.filter(x => x !== target);
  target.side = side;
  target.loveLetterTurn = game.turn;
  target.acted = true; // そのターン中はベンチで行動しない
  if (target.declaredSkill?.turn === game.turn) { log(`ラブレター...？：${target.name}の宣言技「${target.declaredSkill.name}」は取り消された（コストは戻らない）`); target.declaredSkill = null; }
  delete target.declarePriority; delete target.declarePriorityTurn;
  delete target.declareUntargetableTurn; delete target.declareUntargetableReason;
  game.players[side].team.push(target);
  log(`${h.name}「ラブレター...？」：次に行動するはずだった${target.name}が${side ? '赤' : '青'}側の味方になった（そのターン中はベンチ。次ターンから出場できる）`);
  checkVictory();
  return false;
}
function pickAiLineup(side){let p=game.players[side],prev=p.field,c=alive(side).filter(h=>(h.fieldBanUntilTurn||0)<game.turn),forced=c.filter(h=>(h.mustFieldUntilTurn||0)>=game.turn||(h.fieldLockUntilTurn||0)>=game.turn);
 const counterTeam=c.some(h=>baseCardId(h)>=1006&&baseCardId(h)<=1011);
 const challenge2Team=c.some(h=>h.id>=1200&&h.id<=1235);
 const c2Ranks={1200:95,1201:100,1202:90,1203:85,1204:80,1205:75,1206:90,1207:100,1208:95,1209:85,1210:80,1211:75,1212:95,1213:90,1214:85,1215:90,1216:75,1217:80,1218:90,1219:100,1220:95,1221:85,1222:80,1223:90,1224:90,1225:100,1226:90,1227:95,1228:75,1229:85,1230:95,1231:100,1232:90,1233:85,1234:80,1235:85};
 c.sort((a,b)=>{let base=x=>(prev.includes(x.uid)?20:0)+x.hp/8+stat(x,'speed')/3;
 if(aiDifficulty()==='easy'&&!challenge2Team)return base(b)-base(a);
 let score=x=>base(x)-aiStatusValue(x)*.18+(aiDifficulty()==='hard'?aiThreatScore(x)*.25:0);
 if(challenge2Team){score=x=>base(x)-aiStatusValue(x)*.18+(aiDifficulty()==='hard'?aiThreatScore(x)*.25:0)+(c2Ranks[baseCardId(x)]||0);}
 if(counterTeam){
  const rank=x=>({1008:100,1006:90,1009:80,1007:70,1010:60,1011:50}[baseCardId(x)]||0);
  const grave=game.players[side].graveyard?.length||0;
  score=x=>scoreBase(x)+rank(x)+(baseCardId(x)===1011?grave*18:0);
  function scoreBase(x){return base(x)-aiStatusValue(x)*.18+(aiDifficulty()==='hard'?aiThreatScore(x)*.25:0)}
 }
 return score(b)-score(a)});
 return [...forced,...c.filter(h=>!forced.some(x=>x.uid===h.uid))].slice(0,3).map(h=>h.uid)}
