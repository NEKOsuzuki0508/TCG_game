// plannedChoices は出場配置の下書き。空配列=未初期化、それ以外は長さ3のスロット配列
// （uid または null=空きスロット。中央 null で中央空け配置になる）。
let plannedChoices = [], prevViewSide = null, queryText = '', heroFilter = 'all', fieldDragUid = null, fieldDragSide = null;
let challengeDraft = null, challengeQuery = '', challengePoolFilter = 'all';
let momoDraft = null, momoSkillQuery = '';
const SUPPORT_SET = new Set(SUPPORTS);
function sideLabel(s) { return s === 0 ? '青チーム' : '赤チーム' }
// HABS実効値表示：値はエンジンの stat() をそのまま使い、基礎値との差分を併記する。
// 上昇は緑、低下は赤で色分けする（超過ペナルティの0や賦活醒の2倍も差分として出る）。
function statDeltaHtml(eff, base) { const d = eff - base; return d ? ` <small class="stat-delta ${d > 0 ? 'up' : 'down'}">(${d > 0 ? '+' : ''}${d})</small>` : '' }
function effectiveStatHtml(h, label, key, base) { const v = stat(h, key), d = v - base; return `<span class="stat-eff" title="${label} 実効値 ${v}（基礎 ${base}）">${label} <b class="stat-val${d > 0 ? ' up' : d < 0 ? ' down' : ''}">${v}</b>${statDeltaHtml(v, base)}</span>` }
function statBadge(h) { return withFieldMemo(() => { const baseHp = HERO_MAP[h.id]?.hp ?? h.maxHp; return `<span class="stat-eff" title="HP 現在 ${h.hp} / 最大 ${h.maxHp}（基礎最大 ${baseHp}）">HP <b class="stat-val${h.maxHp > baseHp ? ' up' : h.maxHp < baseHp ? ' down' : ''}">${h.hp}/${h.maxHp}</b>${statDeltaHtml(h.maxHp, baseHp)}</span>` + effectiveStatHtml(h, '攻', 'attack', h.baseA) + effectiveStatHtml(h, '防', 'defense', h.baseD) + effectiveStatHtml(h, '速', 'speed', h.baseS) }) }
// シールド等の防御効果表示。状態はエンジンのフィールドをそのまま参照する。
// nextBarrier=次の攻撃を無効化するシールド（1100/1200番台の開戦シールド、葉っぱカード等、残り回数）、
// nextCommercialBarrier=市販結界装置の結界（残り回数）、shieldTurn=まほうの甲冑（このターン）、
// immuneTurn=このターン敵の攻撃を受けない状態。
function shieldStatusList(h) {
    const r = [];
    if ((h.nextBarrier || 0) > 0) r.push({ label: `シールド ${h.nextBarrier}`, title: `シールド：次の攻撃を${h.nextBarrier}回無効化（残り${h.nextBarrier}回）`, cls: 'shield' });
    if ((h.nextBarrierHostile || 0) > 0) r.push({ label: `敵攻撃シールド ${h.nextBarrierHostile}`, title: `シールド：次に受ける敵の攻撃を${h.nextBarrierHostile}回無効化（味方攻撃では消費されません）`, cls: 'shield' });
    if ((h.nextCommercialBarrier || 0) > 0) r.push({ label: `結界 ${h.nextCommercialBarrier}`, title: `市販結界装置：次の攻撃を${h.nextCommercialBarrier}回防ぐ（確定ダメージ技のダメージも防ぐ。状態異常は防がない。やみカード攻撃は半減、残り${h.nextCommercialBarrier}回）`, cls: 'barrier' });
    if (h.shieldTurn === game.turn) r.push({ label: '甲冑', title: 'まほうの甲冑：このターン、敵の攻撃を無効化（確定ダメージ技のダメージも防ぐ。状態異常は防がない）', cls: 'armor' });
    if (h.immuneTurn === game.turn) r.push({ label: '攻撃無効', title: 'このターン、敵の攻撃を受けない', cls: 'armor' });
    return r;
}
function shieldBadges(h) { return shieldStatusList(h).map(s => `<span class="mini-tag ${s.cls}" title="${s.title}">${s.label}</span>`).join('') }
// 状態異常・制限・一時効果のタグ一覧（シールド系は shieldStatusList が担当）。
// フィールドタイル・ベンチ・詳細モーダルで共通に使う。
function statusTagList(h) {
    const r = [];
    const add = (label, cls = 'status', title = label) => r.push({ label, cls, title });
    if (h.tauntTurn >= game.turn) add('みがわり', 'status', 'みがわり：敵の攻撃対象がこのキャラクターに固定される');
    if (h.declaredSkill?.turn === game.turn) add(`宣言「${h.declaredSkill.name}」`, 'status', `手順6宣言済み：このターンの行動は「${h.declaredSkill.name}」として消費される`);
    if (h.declarePriorityTurn === game.turn && h.declarePriority === 'first') add('確定先手', 'status', '手順6宣言：このターン、確定先手で行動する');
    if (h.declarePriorityTurn === game.turn && h.declarePriority === 'last') add('確定後手', 'status', '手順6宣言：このターン、確定後手で行動する');
    if (h.declareUntargetableTurn === game.turn) add('攻撃対象外', 'armor', `${h.declareUntargetableReason || '宣言効果'}：このターン、敵の攻撃対象にならない（全体攻撃も受けない）`);
    if (h.declareOrderSpeed?.turn === game.turn) add(`行動順すばやさ${orderSpeed(h)}`, 'status', `${h.declareOrderSpeed.source}：このターンの行動順決定ではすばやさを${orderSpeed(h)}として扱う（ステータス自体は変わらない）`);
    if (h.declareOrderDelta?.turn === game.turn && h.declareOrderSpeed?.turn !== game.turn) add('すばやさ-10（いかく）', 'status', 'いかく：このターン、すばやさ-10');
    if (h.kakaekomi && h.hp > 0 && game.turn <= h.kakaekomi.untilTurn) add('かかえこみ', 'status', 'かかえこみ：次に攻撃する敵1人はこのキャラクターしか攻撃できない（ぼうぎょ+10）');
    if (h.guardBody && game.turn <= h.guardBody.untilTurn) add(h.guardBody.kind === 'shitsuji' ? 'しつじのつとめ' : 'みんなのためなら', 'shield', h.guardBody.kind === 'shitsuji' ? 'しつじのつとめ：隣のキャラクターのHPが最大HPの20%以下になったとき、そのキャラクターが受ける攻撃を身代わりする（翌ターン終了まで）' : 'みんなのためなら：次に味方が攻撃を受けたとき身代わりになる（翌ターン終了まで）');
    if (h.doronuma && game.turn <= h.doronuma.untilTurn) add('どろぬま', 'status', 'どろぬま：このキャラクターの攻撃は、選ばれた味方1人にのみ当たる（翌ターン終了まで）');
    if (h.reflectNext && game.turn <= h.reflectNext.untilTurn) add('からっかぜ', 'shield', 'からっかぜ：次に受ける敵からの攻撃をそのまま跳ね返す（翌ターン終了まで）');
    if (h.magicMirror && game.turn <= h.magicMirror.untilTurn) add('マジックミラー', 'shield', 'マジックミラー：次に受けるダメージ+こうげきを指定した敵に与える（翌ターン終了まで）');
    if (game.nonHumanGuardTurn?.[h.side] === game.turn + 1) add('人でない攻撃無効（次ターン）', 'shield', 'ヒトじゃないからわかること：次のターン、敵の人でないキャラクターの攻撃を防ぐ');
    if (game.nonHumanGuardTurn?.[h.side] === game.turn) add('人でない攻撃無効', 'shield', 'ヒトじゃないからわかること：このターン、敵の人でないキャラクターの攻撃を防ぐ');
    if (h.marks) add(`磁気 ${h.marks}`, 'mark', `磁気波動 ${h.marks}枚（行動終了時に炸裂）`);
    if (h.burn) add(`やけど ${h.burn}`, 'fire', `やけど ${h.burn}段階（毎ターン確定${h.burn * 5}ダメージ、こうげき-${h.burn * 10}）`);
    if (h.poison) add(`どく ${h.poison}`, 'poison', `どく ${h.poison}段階（毎ターン確定${h.poison * 5}ダメージ、行動成功率${Math.round(Math.pow(.9, h.poison) * 100)}%）`);
    if (h.confusion) add(`こんらん 残${h.confusion}${(h.confusionStacks || 1) > 1 ? `・${h.confusionStacks}重ね` : ''}`, 'status', `こんらん：残り${h.confusion}ターン、${h.confusionStacks || 1}重ね（毎ターン確定${10 * (h.confusionStacks || 1)}ダメージ）`);
    if (h.charm) add('みりょう', 'status', 'みりょう：付与者が受けたダメージの一部を受ける');
    if (h.sleep) add(`ねむり ${h.sleep}`, 'sleep', `ねむり：残り${h.sleep}ターン行動不能（攻撃を受けると解除）`);
    if (h.combustion) add(`燃焼 ${h.combustionDamage || 10}`, 'fire', `燃焼：次の行動直前に確定${h.combustionDamage || 10}ダメージ`);
    if (h.banSkills) add('技封印', 'status', '技封印：次の行動で持ち技を使えない');
    if (h.banSkillsTurn !== undefined && h.banSkillsTurn >= game.turn) add(h.banSkillsTurn > game.turn ? '技封印（次ターン）' : '技封印', 'status', h.banSkillsTurn > game.turn ? '次のターン、持ち技を使えない' : 'このターン、持ち技を使えない');
    if (h.variableBanTrait) add('とくせい封印', 'status', 'とくせい封印：次の行動までとくせいを使えない');
    if (h.banFireUntilAction) add('ほのお封じ', 'status', 'ほのお封じ：次の行動までほのおカードの技を使えない');
    if (h.banAttackTurn >= game.turn) add(h.banAttackTurn > game.turn ? '攻撃不可（次ターン）' : '攻撃不可', 'status', h.banAttackTurn > game.turn ? '次のターン、通常攻撃と攻撃技を使えない（非攻撃技は可）' : 'このターン、通常攻撃と攻撃技を使えない（非攻撃技は可）');
    if (h.banAttackNextAction) add('攻撃不可（次の行動）', 'status', '次の行動順のとき、通常攻撃と攻撃技を使えない（非攻撃技は可）');
    if (h.banAttackAgainstUid && (h.banAttackAgainstTurn == null || h.banAttackAgainstTurn >= game.turn)) add('攻撃不可（相手指定）', 'status', `${h.banAttackAgainstTurn == null ? '次の行動順のとき' : h.banAttackAgainstTurn > game.turn ? '次のターン' : 'このターン'}、指定のキャラクターを攻撃できない`);
    if ((h.mustFieldUntilTurn || 0) >= game.turn) add('出場必須', 'status', '「とりつき」の効果でフィールドに出続けなければならない');
    if (h.actionBanFromTurn !== undefined && h.actionBanFromTurn <= game.turn && game.turn <= (h.actionBanUntilTurn || 0)) add('行動不可（とりつき）', 'status', '「とりつき」の効果で行動できない');
    if (h.skipNextAction > 0) add(`行動不能 残${h.skipNextAction}`, 'status', `行動不能：あと${h.skipNextAction}回行動を休む`);
    if (h.exceedPenaltyTurn !== undefined && h.exceedPenaltyTurn >= game.turn) add(h.exceedPenaltyTurn > game.turn ? '超過共通効果（次のターン）' : '超過共通効果（今ターン）', 'status', h.exceedPenaltyTurn > game.turn ? '超過機構の共通効果は次のターンに発動：HP以外のステータス0・行動不可・ベンチへ戻れない（今ターンは効いていない）' : '超過機構の共通効果（今ターン）：HP以外のステータス0・行動不可・ベンチへ戻れない');
    if (h.exceedRejectTurn === game.turn) add('超排撃', 'status', '超排撃（リジェクト）：このターン、持ち技の効果を2回解決');
    if (h.exceedConvertTurn === game.turn) add('吸転換', 'status', '吸転換（コンバート）：このターンのHPダメージを無効化して回復に変換');
    if (h.exceedLiberate?.turn === game.turn) add('賦活醒', 'status', '賦活醒（リベレト）：発動時の実効ステータスを2倍にして固定（その後のバフ・デバフは反映されない）');
    if ((h.halfDamageUntil || 0) >= game.turn || (h.sourceHalfUntil || 0) >= game.turn) add('被ダメージ半減', 'shield', '受けるダメージが半減する');
    if ((h.skillDamageReduceUntil || -1) >= game.turn) add('被ダメージ-10', 'shield', '受けるダメージが10軽減される');
    if ((game.darkSkillDamageReduceUntil?.[h.side] || 0) >= game.turn) add('やみ技-10', 'shield', `かがりび／てらす：${game.darkSkillDamageReduceUntil[h.side] > game.turn ? '次のターン終了まで' : 'このターン終了まで'}、やみカードを使用する敵の技のダメージ-10（重ねがけしても-10のまま）`);
    if (h.nextHalf > 0) add(`次ダメージ半減 ${h.nextHalf}`, 'shield', `次の被ダメージを半減（残り${h.nextHalf}回）`);
    if (h.nextIn?.length) add(`次ダメージ-${h.nextIn[0]}`, 'shield', `次の被ダメージを${h.nextIn[0]}軽減`);
    if (h.nextActionGuaranteed) add('行動保証', 'status', '次の行動がどく判定で失敗しない');
    if (typeof luckActive === 'function' && luckActive(h.side) && isOnField(h)) add('ランダム成功', 'status', 'イカサマ／こううんのめがみ：使用者の次の行動順までの間、味方全てのランダム効果（成功率判定）を成功扱いする');
    if ((h.kumogakureTurn || 0) >= game.turn) add(h.kumogakureTurn > game.turn ? 'くもがくれ（次ターン）' : 'くもがくれ', 'shield', 'くもがくれ：このキャラクターが受ける攻撃の成功率がそれぞれ50%になる');
    if ((h.effectImmuneUntilTurn || 0) >= game.turn) add('効果無効（おとしあな）', 'status', 'おとしあな：次のターン終了時までどんな技・とくせいの効果も受けられない（ダメージ自体は受ける）');
    if (game.players[h.side]?.timeSaleTurn === game.turn && isOnField(h)) add('タイムセール', 'status', 'タイムセール：このターン、味方キャラクターが発動する技の必要MP-1（下限0MP）');
    if (typeof kyoufuActive === 'function' && kyoufuActive(h.side) && isOnField(h)) add(`きょうふう 残${game.kyoufuUntilTurn[h.side] - game.turn + 1}`, 'status', `きょうふう：ほのおカードを使用する攻撃で必要なほのおカードが2枚になる（第${game.kyoufuUntilTurn[h.side]}ターン終了まで）`);
    if (h.sateMark?.turn === game.turn && !(typeof onlineIsActive === 'function' && onlineIsActive() && h.side !== onlineMySide())) add('「さて―」指定', 'status', '「さて―」：このターン、とくせいを発動しようとすると防がれ、発動しなければターン終了時に左隣（いなければ右隣）へ40ダメージ');
    if (h.loveLetterTurn !== undefined) add('ラブレター...？', 'status', 'ラブレター...？：ありっちの効果で味方になったキャラクター（奪われたターンはベンチ）');
    if (h.predictedAction && game.turn <= h.predictedAction.untilTurn) add(`予測「${h.predictedAction.name}」`, 'status', `${h.predictedAction.skillName}の予測：このキャラクターは次に「${h.predictedAction.name}」を使う見込み${h.predictedAction.targetName ? `（対象は${h.predictedAction.targetName}の見込み）` : ''}。盤面が変わると外れることがあります`);
    if (h.sakasazuriNextAction && h.hp > 0) add('さかさづり', 'status', 'さかさづり：次に行動するとき、水カードを規定枚数-1枚で使用できる（水技を使わずに行動を終えると失効）');
    if (h.buffs.some(b => b.amount > 0 && buffActive(b))) add('強化', 'status', 'ステータス上昇効果を受けている');
    if (h.buffs.some(b => b.amount > 0 && (b.from || 0) > game.turn)) add('強化（次のターン）', 'status', '次のターンにステータス上昇効果が発動する');
    if (h.buffs.some(b => b.amount < 0 && buffActive(b))) add('弱体', 'status', 'ステータス減少効果を受けている');
    if (h.vulnerableBonus) add(`被ダメージ+${h.vulnerableBonus}`, 'status', `きゃくよせ／しょほうせん：今後バトル中、このキャラクターに攻撃するとき、そのダメージ+${h.vulnerableBonus}`);
    if (h.attackDamagePenalty) add(`攻撃ダメージ-${h.attackDamagePenalty}`, 'status', `くうそうせかい：このキャラクターの攻撃のダメージを以後-${h.attackDamagePenalty}`);
    if (h.defenseZeroNextHit) add('次被攻撃ぼうぎょ0', 'status', 'しりこだま：次に攻撃を受けるとき、一時的にぼうぎょが0になる');
    if ((h.fieldBanUntilTurn || 0) >= game.turn) add(`出場不可 残${h.fieldBanUntilTurn - game.turn + 1}`, 'status', 'フーセンガム：フィールドに出られない');
    if ((h.fieldLockUntilTurn || 0) >= game.turn) add('移動不可', 'status', 'とじこみ：次のターン終了時までフィールド以外の場所に移動できない');
    if (game.nextAllyAttackBonus?.[h.side]?.length && isOnField(h)) add('次の味方攻撃+10', 'status', 'すわりこみ／おくりだし：次に攻撃する味方の与えるダメージ+10');
    if (h.lostSkills?.length) add('技喪失', 'status', 'かいとり：買い取られた技を今後使えない');
    if (Object.values(h.skillCooldownUntil || {}).some(v => v >= game.turn)) add('再使用不可', 'status', 'きょうしむけフォーラム：5ターン以内に再度使うことができない');
    return r;
}
function statusBadges(h) { return statusTagList(h).map(s => `<span class="mini-tag ${s.cls}" title="${s.title}">${s.label}</span>`).join('') }
function badges(h) { return shieldBadges(h) + statusBadges(h) }
function iconFor(h) { const text = h.name.replace(/（.*?）/g, ''); return escapeHTML(text.length > 3 ? text.slice(0, 2) : text.slice(0, 2)) }
function battleTile(h, side, zone = 'field') {
    const playable = !!selected && game.phase === 'acting' && selected.targetType !== 'none' && (selected.targetType === 'enemy' && side !== selected.side && validEnemyTarget(selected.side, h) || selected.targetType === 'ally' && side === selected.side || selected.targetType === 'self' && selected.uid === h.uid || selected.targetType === 'any') && h.hp > 0;
    const active = game.phase === 'acting' && game.current?.uid === h.uid;
    const chosenSlot = game.phase === 'select' && game.currentSelectSide === side ? plannedChoices.indexOf(h.uid) : -1;
    const chosen = chosenSlot >= 0;
    let tag = HERO_MAP[h.id].archetype;
    return `<div class="unit ${zone === 'bench' ? 'unit-bench' : ''} ${h.hp === 0 ? 'dead' : ''} ${active ? 'is-active' : ''} ${playable ? 'selectable' : ''} ${chosen ? 'is-picked' : ''}" ${playable ? `data-act="target" data-uid="${h.uid}"` : ''}>
  <div class="unit-head"><span class="unit-no">NO.${h.id}</span><button class="tiny-icon" type="button" aria-label="詳細を表示" data-act="detail" data-id="${h.id}" data-uid="${h.uid}">ⓘ</button></div>
  <div class="unit-portrait" aria-hidden="true">${iconFor(h)}</div>
  <strong class="unit-name">${escapeHTML(h.name)}</strong><span class="unit-role">${escapeHTML(HERO_MAP[h.id].role)}</span>
  <div class="hp-label"><small>HP</small><b>${h.hp}<em> / ${h.maxHp}</em></b>${statDeltaHtml(h.maxHp, HERO_MAP[h.id]?.hp ?? h.maxHp)}</div>
  <div class="hp-track"><div style="width:${100 * h.hp / h.maxHp}%" class="hp-fill"></div></div>
  <div class="stats">${statBadge(h)}</div><div class="badges">${badges(h)}</div>
  ${zone === 'bench' ? '<div class="bench-label">BENCH</div>' : ''}
  ${playable ? '<div class="target-overlay">対象にする ＋</div>' : ''}${chosen ? `<div class="picked-indicator">選択中（${FIELD_SLOT_LABELS[chosenSlot]}）</div>` : ''}
 </div>`}
function activeRoster(side) { return config.ruleMode === 'casual' ? (config.casualPicks?.[side] || config.picks[side].slice(0, 3)) : config.picks[side] }
// 通常対戦（対戦タブ）では1100番台以降（初期版・強化版）を使用できない。チャレンジは対象外で、
// チャレンジ編成（config.challengePicks、通常対戦とは独立）には触れない。判定は preset_manager.js の isChallengeOnlyCardId。
let normalBattleNotice = '';
function normalBattlePool() { return CARD_DATA.filter(c => !isChallengeOnlyCardId(c.id)) }
function sanitizeNormalBattlePicks() {
    const removed = [];
    const fill = (ids, size, side) => {
        const kept = (Array.isArray(ids) ? ids : []).filter(id => { if (isChallengeOnlyCardId(id)) { removed.push(id); return false } return true });
        const defaults = FORMATIONS.find(f => f.key === (side === 0 ? 'counter' : 'mag')).ids;
        for (const id of defaults) { if (kept.length >= size) break; if (!kept.includes(id)) kept.push(id) }
        return kept.slice(0, size);
    };
    if (Array.isArray(config.picks)) config.picks = [0, 1].map(side => fill(config.picks[side], 6, side));
    if (Array.isArray(config.casualPicks)) config.casualPicks = [0, 1].map(side => fill(config.casualPicks[side], 3, side));
    if (removed.length) {
        normalBattleNotice = `通常対戦では1100番台以降のキャラクターを使用できないため、保存済み編成から ${[...new Set(removed)].map(id => 'No.' + id + ' ' + (HERO_MAP[id]?.name || '')).join('、')} を外し、代わりのキャラクターを補充しました。チャレンジ独自編成は保持されています。`;
        saveConfig();
    }
    return removed;
}
function normalBattleStartCheck() {
    const forbidden = [0, 1].flatMap(side => activeRoster(side).filter(isChallengeOnlyCardId));
    if (!forbidden.length) return true;
    sanitizeNormalBattlePicks();
    alert('通常対戦では1100番台以降のキャラクターを使用できません。編成から外して補充しました。');
    render();
    return false;
}
function renderSetup() {
    sanitizeNormalBattlePicks();
    let choices = FORMATIONS.map(f => `<option value="${f.key}">${escapeHTML(f.name)}</option>`).join(''); let p = [activeRoster(0), activeRoster(1)];
    let combo = side => { let match = FORMATIONS.find(f => f.ids.join() === p[side].join()); return match?.key || 'custom' };
    let select = side => `<select data-act="formation" data-side="${side}"><option value="custom" ${combo(side) === 'custom' ? 'selected' : ''}>カスタム編成</option>${FORMATIONS.map(f => `<option value="${f.key}" ${combo(side) === f.key ? 'selected' : ''}>${escapeHTML(f.name)}</option>`).join('')}</select>`;
    return `<section class="hero-banner"><p class="eyebrow">TACTICAL CARD ARENA · CUSTOM CARDS · 6 FORMATIONS</p><h1>カードを組んで、<br><span>盤面を制圧せよ。</span></h1><p>No.1〜101とNo.1000〜1035のキャラクターを収録し、カードを自由に登録できるTCGブラウザゲーム。6人で編成し、毎ターン3人まで出場させて対戦します。</p><div class="banner-pills"><span>${CARD_DATA.length}キャラクター</span><span>追加カード編集</span><span>60枚デッキ自由編成</span><span>AI / 同端末対戦</span></div></section>
 <div class="setup-grid"><section class="panel"><div class="section-top"><div><p class="eyebrow">MODE SELECT</p><h2>対戦形式</h2></div></div><div class="mode-tabs"><button data-act="mode" data-val="ai" class="${config.mode === 'ai' ? 'on' : ''}"><b>AI対戦</b><small>相手が自動で行動</small></button><button data-act="mode" data-val="local" class="${config.mode === 'local' ? 'on' : ''}"><b>2人対戦</b><small>同じ端末で交互操作</small></button><button data-act="mode" data-val="online" class="${config.mode === 'online' ? 'on' : ''}"><b>オンライン対戦</b><small>部屋コードで離れた相手と対戦</small></button></div><label class="field-label">ルール</label><div class="mode-tabs"><button data-act="ruleMode" data-val="official" class="${config.ruleMode !== 'casual' ? 'on' : ''}"><b>本格ルール</b><small>6人・2枚ドロー・補助あり</small></button><button data-act="ruleMode" data-val="casual" class="${config.ruleMode === 'casual' ? 'on' : ''}"><b>気軽ルール（案）</b><small>3人・1枚ドロー・補助なし</small></button></div>${config.ruleMode === 'casual' ? '<p class="muted">気軽ルールは両プレイヤーの合意で選ぶ任意ルール案です。公式大会では使用しません。各チームは編成の先頭3人で対戦します。</p>' : ''}
 ${config.mode === 'ai' ? `<div class="ai-difficulty"><label class="field-label">AI難易度</label><div class="mode-tabs difficulty-tabs"><button type="button" data-act="difficulty" data-val="easy" class="${(config.aiDifficulty || 'easy') === 'easy' ? 'on' : ''}"><b>EASY</b><small>現行AI</small></button><button type="button" data-act="difficulty" data-val="normal" class="${config.aiDifficulty === 'normal' ? 'on' : ''}"><b>NORMAL</b><small>状態異常を考慮</small></button><button type="button" data-act="difficulty" data-val="hard" class="${config.aiDifficulty === 'hard' ? 'on' : ''}"><b>HARD</b><small>状態異常＋技の脅威度を評価</small></button></div></div>` : ''}<div class="rules-mini"><b>バトルの流れ</b><p>編成 → フィールドに出す3人を決定 → すばやさ順に行動 → 技のMPを手札から支払う。敵6人を倒すか、敵の出場者をターン終了時に全滅させれば勝利。</p></div></section>
 ${(config.mode === 'online' ? [0] : [0, 1]).map(s => `<section class="panel roster-config side${s}"><div class="section-top"><div><p class="eyebrow">${s === 0 ? 'PLAYER 01' : 'PLAYER 02'}</p><h2>${s === 0 ? '青チーム' : config.mode === 'ai' ? 'AIチーム' : '赤チーム'}</h2></div><span class="side-chip ${s ? 'red' : 'blue'}">${s ? 'RED' : 'BLUE'}</span></div><label class="field-label">編成を選択</label>${select(s)}<div class="roster-preview">${p[s].map(id => `<span class="roster-mini" data-act="detail" data-id="${id}">${escapeHTML(HERO_MAP[id].name)}</span>`).join('')}</div><button class="line-btn" data-act="editor" data-side="${s}"><span>キャラクター${config.ruleMode === 'casual' ? '3' : '6'}人を編集</span><span>→</span></button>${momoBuildButton(s, p[s])}<div class="setup-preset-tools"><select data-act="presetPick" data-side="${s}" aria-label="保存した編成を呼び出す"><option value="">保存済みの編成を呼び出す…</option>${currentPresetNames().map(x => `<option value="${escapeHTML(x.id)}" ${presetAvailable(x) ? '' : 'disabled'}>${escapeHTML(x.name)}</option>`).join('')}</select><button class="small-outline" data-act="presetQuick" data-side="${s}">この${config.ruleMode === 'casual' ? '3' : '6'}人に名前を付ける</button></div><div class="setup-deck-summary"><div><strong>${deckSlots[s] ? 'カスタム60枚デッキ' : '自動作成デッキ'}</strong><small>${deckSlots[s] ? '保存したカード構成で対戦' : 'チームの技に応じて自動生成'} </small></div><button class="small-outline" data-act="deckOpen" data-side="${s}">デッキ編成 →</button></div></section>`).join('')}
 </div>${normalBattleNotice ? `<div class="notice" role="status">${escapeHTML(normalBattleNotice)}</div>` : ''}${config.mode === 'online' && typeof renderOnlinePanel === 'function' ? renderOnlinePanel() : ''}<div class="start-area">${config.mode === 'online' ? '' : '<button class="primary-btn big" data-act="start">対戦を開始する <span>↗</span></button>'}<p>インストール不要・オフライン動作。戦況はこのブラウザに自動保存されます。1100番台以降のキャラクターはチャレンジ専用で、通常対戦では使用できません。</p></div>`}
function rosterCheckCard(c, side) { let checked = activeRoster(side).includes(c.id); return `<button class="roster-card ${checked ? 'checked' : ''}" data-act="toggleHero" data-id="${c.id}" data-side="${side}" type="button"><span class="roster-id">No.${c.id}</span><b>${escapeHTML(c.name)}</b><small>${escapeHTML(c.archetype)}</small><span class="roster-check">${checked ? '✓' : '＋'}</span></button>` }
function renderEditor() { let side = config.editorSide; if (side === null) return ''; let roster = activeRoster(side), limit = config.ruleMode === 'casual' ? 3 : 6; const filterIds = heroFilter === 'all' ? null : new Set(FORMATIONS.find(f => f.key === heroFilter).ids); return `<div class="veil"><section class="modal roster-editor"><div class="modal-title"><div><p class="eyebrow">CUSTOM FORMATION</p><h2>${sideLabel(side)}の編成変更</h2></div><button class="close-btn" data-act="closeEditor">×</button></div><p class="muted">任意のキャラクターを${limit}人選択します。残り <b>${limit - roster.length}</b> 人（1100番台以降はチャレンジ専用のため表示されません）</p><div class="roster-filters"><input id="heroSearch" data-act="search" placeholder="キャラクターを検索" value="${escapeHTML(queryText)}"><select id="heroFilter" data-act="filter"><option value="all">すべての編成</option>${FORMATIONS.map(f => `<option value="${f.key}" ${heroFilter === f.key ? 'selected' : ''}>${escapeHTML(f.name)}</option>`).join('')}</select></div>${momoBuildButton(side, roster)}<div class="roster-grid">${normalBattlePool().filter(h => (!filterIds || filterIds.has(h.id)) && (!queryText || h.name.includes(queryText) || h.role.includes(queryText))).map(c => rosterCheckCard(c, side)).join('')}</div><button class="primary-btn" data-act="closeEditor" ${roster.length !== limit ? 'disabled' : ''}>編成を決定 (${roster.length}/${limit})</button></section></div>` }
function momoBuildSummary(side) {
    const b = momoBuildForSide(side);
    const skill = b.skill ? HERO_MAP[b.skill.cardId]?.skills?.[b.skill.skillIndex] : null;
    return `HP${b.hp}・攻${b.attack}・防${b.defense}・速${b.speed}（合計${b.hp + b.attack + b.defense + b.speed}）／追加技：${skill ? `${escapeHTML(skill.name)}（${escapeHTML(HERO_MAP[b.skill.cardId].name)}）` : 'なし'}`;
}
function momoBuildButton(side, ids) {
    if (!Array.isArray(ids) || !ids.includes(100)) return '';
    return `<div class="momo-build-row"><button type="button" class="small-outline" data-act="momoBuildOpen" data-side="${side}">モモの設定</button><span class="muted">${momoBuildSummary(side)}</span></div>`;
}
function momoDraftError(d) {
    if (!d) return '設定がありません';
    for (const [k, label] of [['hp', 'HP'], ['attack', 'こうげき'], ['defense', 'ぼうぎょ'], ['speed', 'すばやさ']]) {
        if (!Number.isInteger(d[k]) || d[k] < 0 || d[k] > 360 || d[k] % 5 !== 0) return `${label}は0〜360の5の倍数で入力してください`;
    }
    if (d.hp <= 0) return 'HPを0にはできません';
    const total = d.hp + d.attack + d.defense + d.speed;
    if (total > 360) return `合計${total}は360を超えています`;
    return null;
}
function renderMomoBuilder() {
    if (!momoDraft) return '';
    const d = momoDraft, error = momoDraftError(d), total = d.hp + d.attack + d.defense + d.speed;
    const q = momoSkillQuery.trim();
    const pool = momoSkillPool().filter(x => !q || x.skill.name.includes(q) || x.cardName.includes(q) || (x.skill.desc || '').includes(q));
    const shown = pool.slice(0, 60);
    const selectedSkill = d.skill ? HERO_MAP[d.skill.cardId]?.skills?.[d.skill.skillIndex] : null;
    return `<div class="veil high"><section class="modal roster-editor momo-builder" role="dialog" aria-label="モモの設定"><div class="modal-title"><div><p class="eyebrow">NO.100 MOMO BUILD</p><h2>モモの設定（${sideLabel(d.side)}）</h2></div><button class="close-btn" data-act="momoBuildCancel" aria-label="キャンセル">×</button></div>
    <p class="muted">とくせい「たくさんあそんでね」：ステータスを合計360以下の5の倍数で自由に決められます（HPは0不可）。設定は編成時に保存され、通常対戦・チャレンジ・無限塔で共通に使われます（青／赤で別々に保存）。追加技は全キャラクターの技から1つ選べます（コピー技も可、なしも可）。</p>
    <div class="momo-stat-grid">${[['hp', 'HP'], ['attack', 'こうげき'], ['defense', 'ぼうぎょ'], ['speed', 'すばやさ']].map(([k, label]) => `<label>${label}<input type="number" data-act="momoStat" data-momo-stat="${k}" min="0" max="360" step="5" inputmode="numeric" value="${d[k]}"></label>`).join('')}</div>
    <p class="momo-total ${error ? 'is-error' : 'is-ok'}" role="status">合計 ${total} / 360${error ? `　${escapeHTML(error)}` : '　配分できます'}</p>
    <h3>追加技</h3>
    <p class="muted">現在：<b>${selectedSkill ? `${escapeHTML(selectedSkill.name)}（No.${d.skill.cardId} ${escapeHTML(HERO_MAP[d.skill.cardId].name)}）` : 'なし'}</b></p>
    <div class="roster-filters"><input id="momoSkillSearch" data-act="momoSkillSearch" placeholder="技名・キャラクター名で検索" value="${escapeHTML(momoSkillQuery)}" aria-label="追加技を検索"><button type="button" class="small-outline" data-act="momoSkillNone">追加技なし</button></div>
    <div class="copy-skill-list momo-skill-list">${shown.map(x => `<button type="button" class="small-outline ${d.skill?.cardId === x.cardId && d.skill?.skillIndex === x.skillIndex ? 'selected' : ''}" data-act="momoSkillPick" data-card="${x.cardId}" data-index="${x.skillIndex}"><b>No.${x.cardId} ${escapeHTML(x.cardName)}｜${escapeHTML(x.skill.name)}</b><span>${escapeHTML(x.skill.costText || `${x.skill.cost}MP${x.skill.special?.length ? ' + ' + x.skill.special.join('＋') + 'カード' : ''}`)} · ${escapeHTML(x.skill.desc || '')}</span></button>`).join('') || '<p class="muted">該当する技がありません。</p>'}</div>
    ${pool.length > shown.length ? `<p class="muted">候補${pool.length}件中${shown.length}件を表示中。検索で絞り込んでください。</p>` : ''}
    <div class="challenge-builder-actions"><button type="button" class="line-btn" data-act="momoBuildReset">デフォルト配分に戻す</button><button type="button" class="line-btn" data-act="momoBuildCancel">キャンセル</button><button type="button" class="primary-btn" data-act="momoBuildSave" ${error ? 'disabled' : ''}>この設定を保存</button></div></section></div>`;
}
function renderChoiceSkillPanel() {
    const prompt = game?.choiceSkillPrompt; if (!prompt) return '';
    if (typeof onlinePromptGate === 'function') { const gate = onlinePromptGate(unitByUid(prompt.actorUid)?.side ?? -1, '相手が効果を選んでいます'); if (gate) return gate; }
    const actor = unitByUid(prompt.actorUid);
    const target = unitByUid(prompt.targetUid);
    const options = [[0, `このキャラクターに対する【みりょう】にする`], [1, '【こんらん】にする'], [2, '行動できなくさせる']];
    return `<div class="veil high"><section class="modal manual-modal" role="dialog" aria-label="おとめのいのりの効果選択"><p class="eyebrow">OTOME NO INORI</p><h2>${escapeHTML(actor?.name || 'ふうか')}「おとめのいのり」</h2><p>${escapeHTML(target?.name || '対象')}への効果を1つ選んでください。</p><div class="copy-skill-list">${options.map(([i, label]) => `<button type="button" class="small-outline" data-act="choiceSkill" data-index="${i}"><b>${i + 1}. ${escapeHTML(label)}</b></button>`).join('')}</div></section></div>`;
}
function pickDefault() { if (!game) return []; const s = game.currentSelectSide; const prev = normalizeFieldSlots(game.players[s].field).map(u => game.players[s].team.some(h => h.uid === u && h.hp > 0) ? u : null); return prev.some(Boolean) ? prev : normalizeFieldSlots(alive(s).slice(0, 3).map(h => h.uid)) }
function renderSelection() {
    if (typeof onlineIsActive === 'function' && onlineIsActive() && game.currentSelectSide !== onlineMySide()) {
        return `<section class="victory"><p class="eyebrow">ONLINE BATTLE · TURN ${game.turn}</p><h2>相手が出場キャラクターを選んでいます</h2><p>${escapeHTML(typeof online !== 'undefined' ? (online.peerName || '相手') : '相手')} の配置決定を待っています。あなたの手札は相手に見えていません。</p></section>`;
    }
    let side = game.currentSelectSide; if (!plannedChoices.length) plannedChoices = pickDefault(); let team = game.players[side].team; let traitButtons = team.filter(h => game.players[side].field.includes(h.uid) && (selectableTrait(h) || (sateSealed(h) && selectableTraitIgnoringSate(h))) && !traitExhausted(h)).map(h => `<button class="small-outline" data-act="activateTrait" data-uid="${h.uid}"><b>${escapeHTML(h.name)}</b>：とくせい「${escapeHTML(HERO_MAP[h.id].traitName)}」を発動</button>`).join('');
    const chosenCount = plannedChoices.filter(Boolean).length;
    const slotPreview = plannedChoices.map((uid, i) => { const h = uid ? team.find(x => x.uid === uid) : null; return `<div class="slot-preview-cell ${h ? 'filled' : 'empty'}"><small>${FIELD_SLOT_LABELS[i]}</small><b>${h ? escapeHTML(h.name) : '空き'}</b><div class="slot-preview-controls"><button type="button" data-act="movePick" data-index="${i}" data-dir="-1" aria-label="${FIELD_SLOT_LABELS[i]}のキャラクターを左へ移動" ${i === 0 || !h ? 'disabled' : ''}>← 左へ</button><button type="button" data-act="movePick" data-index="${i}" data-dir="1" aria-label="${FIELD_SLOT_LABELS[i]}のキャラクターを右へ移動" ${i === 2 || !h ? 'disabled' : ''}>右へ →</button></div></div>` }).join('');
    return `<div class="battle-topbar"><div><p class="eyebrow">TURN ${game.turn} · DEPLOYMENT PHASE</p><h2>出場するキャラクターを選択</h2></div><span class="turnbadge">第${game.turn}ターン</span></div>
 <div class="notice"><strong>${sideLabel(side)}の配置</strong><p>HPが残っているキャラクターを1～3人選択してください。左右ボタンで出場位置（左・中央・右）を変更できます。中央を空けると左と右は隣接しません（両隣への拡散ダメージが空きを越えて届かなくなります）。両者の配置決定後、ターン開始の状態異常処理と行動順の決定が行われます。</p></div>${traitButtons ? `<div class="trait-activation-row"><b>発動タイミングを選べるとくせい</b>${traitButtons}</div>` : ''}
 <div class="slot-preview" aria-label="出場位置">${slotPreview}</div>
 <div class="selection-grid">${team.map(h => { const slot = plannedChoices.indexOf(h.uid); return `<div class="pick-wrap">${battleTile(h, side, 'field')}<button class="pick-button ${slot >= 0 ? 'selected' : ''}" ${h.hp === 0 || (h.fieldBanUntilTurn || 0) >= game.turn ? 'disabled' : ''} data-act="pick" data-uid="${h.uid}">${(h.fieldBanUntilTurn || 0) >= game.turn ? 'フーセンガムで出場不可' : slot >= 0 ? `✓ ${FIELD_SLOT_LABELS[slot]}に出場` : '＋ 出場させる'}</button></div>` }).join('')}</div><div class="select-actions"><span>出場予定 <b>${chosenCount}/3</b></span><button class="primary-btn" data-act="confirmLineup" ${!chosenCount ? 'disabled' : ''}>この配置で確定 →</button></div>`
}
function aliveCountLabel(side) { const team = game.players[side].team; return `生存 ${team.filter(h => h.hp > 0).length}/${team.length}` }
function handCount(side) { let p = game.players[side]; return `<span>手札 ${p.hand.length}枚</span><span>山札 ${p.deck.length}枚</span><span>捨て札 ${p.discard.length}枚</span>` }
function canReorderField(side) { return !!game && game.phase === 'acting' && !selected && !waiting && (game.mode === 'ai' ? side === 0 : game.mode === 'online' ? (typeof onlineIsActive === 'function' && onlineIsActive() && side === onlineMySide() && game.current?.side === side) : game.current?.side === side) }
function renderFieldSlot(h, side, index, enabled) {
    if (!h) return `<div class="field-slot empty-field-slot" data-field-slot="" data-field-index="${index}" data-field-side="${side}"><div class="empty-slot"><span>${FIELD_SLOT_LABELS[index]}</span>EMPTY</div></div>`;
    const controls = enabled ? `<div class="field-order-controls" aria-label="${escapeHTML(h.name)}の位置変更"><button type="button" data-act="moveField" data-side="${side}" data-uid="${h.uid}" data-dir="-1" aria-label="左へ移動" ${index === 0 ? 'disabled' : ''}>← 左</button><span>${FIELD_SLOT_LABELS[index]}</span><button type="button" data-act="moveField" data-side="${side}" data-uid="${h.uid}" data-dir="1" aria-label="右へ移動" ${index === 2 ? 'disabled' : ''}>右 →</button></div>` : '';
    return `<div class="field-slot ${enabled ? 'field-slot-reorderable' : ''}" data-field-slot="${h.uid}" data-field-index="${index}" data-field-side="${side}" draggable="${enabled ? 'true' : 'false'}">${battleTile(h, side)}${controls}</div>`
}
function handCardGroup(card) { if (/^\d+MP$/.test(card)) return 0; if (!SUPPORT_SET.has(card) && String(card).endsWith('カード')) return 1; if (SUPPORT_SET.has(card)) return 2; return 3 }
function sortedHand(hand, sort, direction = 'asc') { const items = hand.map((card, index) => { const m = card.match(/^(\d+)MP$/); return { card, index, group: handCardGroup(card), mp: m ? Number(m[1]) : null } }); if (sort === 'mp') return items.sort((a, b) => { const am = a.mp, bm = b.mp; if (am !== null && bm !== null) return (direction === 'desc' ? bm - am : am - bm) || (direction === 'desc' ? b.index - a.index : a.index - b.index); if (am !== null) return -1; if (bm !== null) return 1; const groups = a.group - b.group; if (groups) return groups; const names = a.card.localeCompare(b.card, 'ja'); return direction === 'desc' ? -names || b.index - a.index : names || a.index - b.index }); const compare = (a, b) => sort === 'type' ? a.group - b.group || a.card.localeCompare(b.card, 'ja') || a.index - b.index : a.index - b.index; return items.sort((a, b) => { const result = compare(a, b); return direction === 'desc' ? -result : result }) }
function renderActionBanner() { const a = game?.actionBanner; if (!a) return ''; const result = (a.resultLines || []).slice(-6).map(x => `<li>${escapeHTML(x)}</li>`).join(''); return `<section class="action-banner ${a.side === 1 ? 'action-banner-red' : 'action-banner-blue'}"><div class="action-banner-top"><span>${escapeHTML(sideLabel(a.side ?? 0))} · ${escapeHTML(a.status || '発動中')}</span><span>TURN ${game.turn}</span></div><h3>${escapeHTML(a.actorName || 'キャラクター')}「${escapeHTML(a.skillName || '技')}」</h3><p class="action-banner-effect">${escapeHTML(a.description || '効果説明なし')}</p>${result ? `<ul class="action-banner-results">${result}</ul>` : ''}</section>` }
function renderDelayedEffects() { const effects = (game?.delayedEffects || []).slice().sort((a, b) => a.dueTurn - b.dueTurn); const ongoing = (game?.ongoingEffects || []); if (!effects.length && !ongoing.length) return ''; const ongoingHtml = ongoing.map(x => { const src = unitByUid(x.sourceUid); const tgt = unitByUid(x.targetUid); return `<span>継続中：${escapeHTML(x.kind === 'tanemaki' ? 'たねまき' : x.kind === 'shoyu' ? 'しょうゆ漬け' : x.kind)}（${escapeHTML(src?.name || '')}→${escapeHTML(tgt?.name || '')}、残り${x.remaining}回）</span>` }).join(''); if (!effects.length) return `<section class="delayed-effects"><b>継続中の効果</b>${ongoingHtml}</section>`; return `<section class="delayed-effects"><b>予約中の効果</b>${effects.map(x => `<span>あと${Math.max(0, x.dueTurn - game.turn)}ターン：${escapeHTML(x.skillName)}（ターン終了時に解決）</span>`).join('')}${ongoingHtml}</section>` }
function assistStatusLabel(side) {
    const hime = Array.isArray(game.players[side].himeField) && game.players[side].himeField.length ? `／ヒメアオホノカ場に${game.players[side].himeField.length}枚` : '';
    if (game.ruleMode === 'casual') return '気軽ルール：補助カード使用なし' + hime;
    if (game.players[side].assistUsed) return '補助 使用済み / ターン' + hime;
    if (game.supportPrompt?.side === side) return '補助 各ターン1枚まで使用可能' + hime;
    if (game.supportFlow && game.supportFlow.sides.slice(game.supportFlow.index).includes(side)) return '補助 宣言ステップで各ターン1枚まで使用可能' + hime;
    return '補助 使用不可（宣言終了） / ターン' + hime;
}
function renderBattle() {
    let side = (typeof onlineIsActive === 'function' && onlineIsActive()) ? onlineMySide() : (game.declarePrompt?.side ?? (game.mode === 'ai' ? 0 : (game.current?.side ?? 0))), enemy = 1 - side; let h = game.current?.side === side ? game.players[side].team.find(x => x.uid === game.current?.uid) : null; let f0 = fieldSlots(side), f1 = fieldSlots(enemy), reorderEnabled = canReorderField(side);
    let overlay = '';
    let sacrificeOverlay = game.pendingSacrifice && !(typeof onlineIsActive === 'function' && onlineIsActive() && (unitByUid(game.pendingSacrifice.victimUid)?.side ?? 0) !== onlineMySide()) ? `<div class="veil high"><section class="modal defense-dialog"><p class="eyebrow">TRAIT RESPONSE</p><h2>「きせきのきずな」を発動しますか？</h2><p>${sideLabel(unitByUid(game.pendingSacrifice.victimUid)?.side ?? 0)}の対象が瀕死になる見込みです。発動するキャラクターを選ぶと、その攻撃を引き受けます。</p><div class="armor-options">${game.pendingSacrifice.candidates.map(x => `<button data-act="sacrifice" data-uid="${x.uid}"><b>${escapeHTML(x.name)}</b><span>攻撃を引き受ける</span></button>`).join('')}<button data-act="sacrifice" data-uid=""><b>発動しない</b><span>元の対象に攻撃を続ける</span></button></div></section></div>` : '';
    let htm = `<div class="battle-topbar"><div><p class="eyebrow">TACTICAL BATTLE · TURN ${game.turn}</p><h2>${sideLabel(side)}が行動中</h2></div><span class="turnbadge">第${game.turn}ターン</span></div>
 <div class="board-area"><div class="board-heading enemy"><div><small>OPPONENT</small><h3>${sideLabel(enemy)} <b class="alive-count">${aliveCountLabel(enemy)}</b></h3></div><span>${handCount(enemy)}</span></div><div class="battle-row enemy-row">${f1.map((x, i) => x ? battleTile(x, enemy) : `<div class="empty-slot"><span>${FIELD_SLOT_LABELS[i]}</span>EMPTY</div>`).join('')}</div>
 <div class="middle-strip"><span>▼ 戦闘エリア ▼</span><span>すばやさ順・1人ずつ行動</span></div>${renderActionBanner()}${renderDelayedEffects()}${reorderEnabled ? '<p class="field-reorder-hint">自分のフィールド：カードをドラッグして並べ替えできます（スマホは左右ボタン）</p>' : ''}
 <div class="battle-row friendly-row">${f0.map((x, i) => renderFieldSlot(x, side, i, reorderEnabled)).join('')}</div><div class="board-heading friendly"><div><small>CURRENT PLAYER</small><h3>${sideLabel(side)} <b class="alive-count">${aliveCountLabel(side)}</b></h3></div><span>${handCount(side)}</span></div>
 </div>
 <div class="underboard"><div class="bench-box"><div class="boxheading"><h3>ベンチ</h3><span>次のターンに交代可能</span></div><div class="bench-list">${bench(side).map(x => `<span data-act="detail" data-id="${x.id}" data-uid="${x.uid}">${escapeHTML(x.name)}${badges(x)}<small class="bench-stats">${statBadge(x)}</small></span>`).join('') || '<em>待機者なし</em>'}</div><div class="boxheading grave"><h3>墓場</h3><span>${game.players[side].team.filter(x => x.hp <= 0).map(x => escapeHTML(x.name) + (x.tauntTurn >= game.turn ? '（みがわり）' : '')).join('、') || 'なし'}</span></div></div>
 <div class="action-box"><div class="boxheading"><h3>${h ? '行動：' + escapeHTML(h.name) : '相手の行動を処理中'}</h3><span>攻撃回数 ${game.players[side].attacks}</span></div>
 ${selected ? `<div class="choose-target">${escapeHTML(selected.label)}：<strong>${selected.targetType === 'enemy' ? '上側の敵' : selected.targetType === 'any' ? '上下どちらかのキャラクター' : '下側の味方'}をクリックして対象を指定してください</strong><button data-act="cancelTarget">取消</button></div>` : ''}
 <div class="action-row"><button class="attack-btn" data-act="chooseNormal" ${!h || waiting || attackBanned(h) ? 'disabled' : ''}><b>通常攻撃</b><small>${h && ((h.id >= 1030 && h.id <= 1035) || HERO_MAP[h.id]?.traitEffect === 'triple35') ? '35% × 3回' : 'MP不要 / 単体'}</small></button>${h ? battleSkills(h).map((sk, i) => { let exhausted = skillExhausted(h, sk, i), attackBlocked = !!h && attackBanned(h) && isAttackSkill(sk) && !(h.banAttackYamiHalf && (sk.special || []).includes('やみ')), declareOnly = isMandatoryDeclareSkill(h, sk), avail = !!getPayment(side, sk, h) && !skillBanned(h) && !exhausted && !attackBlocked && !declareOnly; return `<button class="skill-btn" data-act="chooseSkill" data-skill="${i}" ${avail && !waiting ? '' : 'disabled'}><b>${escapeHTML(sk.name)}${sk.copiedFrom ? sk.momoExtra ? `（追加技：${escapeHTML(sk.copiedFrom)}）` : `（${escapeHTML(sk.copiedFrom)}からコピー）` : ""}</b><small>${escapeHTML(effectiveSkillCostText(side, sk, h))} ${declareOnly ? '· 手順6宣言専用' : exhausted ? '· 使用済み' : avail ? '' : '· コスト不足'}</small></button>` }).join('') : ''}</div><div class="pass-line">${h && selectableTraitAtAction(h) && !traitExhausted(h) ? `<button data-act="activateTrait" data-uid="${h.uid}" ${waiting ? 'disabled' : ''}>とくせい「${escapeHTML(HERO_MAP[h.id].traitName)}」を発動</button>` : ''}<button data-act="openManualTools" ${!h || waiting ? 'disabled' : ''}>HP・状態異常などを手動調整</button><button data-act="passAction" ${!h || waiting ? 'disabled' : ''}>このキャラクターは行動しない（パス）</button></div>
 </div></div>
 <div class="hand-panel"><div class="boxheading"><h3>あなたの手札</h3><div class="hand-toolbar"><span>${assistStatusLabel(side)}</span><label>並べ替え <select data-act="handSort" data-side="${side}" aria-label="手札の並べ替え"><option value="drawn" ${game.players[side].handSort === 'drawn' ? 'selected' : ''}>引いた順</option><option value="type" ${game.players[side].handSort === 'type' ? 'selected' : ''}>種類別</option><option value="mp" ${game.players[side].handSort === 'mp' ? 'selected' : ''}>MP順</option></select></label><label>順序 <select data-act="handSortOrder" data-side="${side}" aria-label="手札の昇順・降順"><option value="asc" ${(game.players[side].handSortOrder || 'asc') === 'asc' ? 'selected' : ''}>昇順</option><option value="desc" ${game.players[side].handSortOrder === 'desc' ? 'selected' : ''}>降順</option></select></label></div></div><div class="hand-list">${sortedHand(game.players[side].hand, game.players[side].handSort || 'drawn', game.players[side].handSortOrder || 'asc').map(({ card: c }) => { let support = SUPPORT_SET.has(c), exceed = c === EXCEED_CARD, disabled = support || exceed || game.players[side].assistUsed || waiting || game.current?.side !== side || (c === 'まほうの甲冑' && game.players[side].usedMagicArmor); return `<button class="hand-card ${support ? 'support-card' : 'cost-card'}" ${support && !disabled ? `data-act="chooseAssist" data-name="${escapeHTML(c)}"` : ''} ${support && disabled ? 'disabled' : ''}><span>${exceed ? '特殊' : support ? '補助' : 'コスト'}</span><b>${escapeHTML(c)}</b>${support ? `<small>${escapeHTML(HELP[c])}</small>` : `<small>${c.includes('MP') ? '技の支払いに使用' : '属性カード'}</small>`}</button>` }).join('') || '<div class="no-units">手札がありません</div>'}</div><p class="hand-footnote">手札の並べ替えは表示順のみを変更します。技の支払い・カードの消費順には影響しません。${game.ruleMode === 'casual' ? '気軽ルールでは補助カードを使用できません。' : '補助カードは編成確定後、行動開始前の使用宣言ステップで各プレイヤーが各ターンに1枚まで使用できます。使用しない選択も可能です。'} 超過機構は補助カードの宣言後に発動し、手順6宣言技はその後の宣言ステップで宣言します。</p></div>
 <div class="log-panel"><div class="boxheading"><h3>対戦ログ</h3><span>最新30件</span></div><div class="log-list">${game.log.slice(0, 30).map(v => `<p>${escapeHTML(v)}</p>`).join('')}</div></div>`;
    return htm + overlay + (passPending && game.mode === 'local' && !game.supportPrompt && !game.exceedPrompt && !game.declarePrompt ? `<div class="veil high"><div class="modal handoff-modal"><span class="handoff-icon">⇄</span><p class="eyebrow">PASS THE DEVICE</p><h2>${sideLabel(side)}の番です</h2><p>端末を次のプレイヤーに渡してから表示してください。手札は次のプレイヤーだけが確認できます。</p><button class="primary-btn" data-act="resume">手札を表示して続ける</button></div></div>` : '') + sacrificeOverlay
}

// チャレンジ編成は通常対戦の青チーム編成とは完全に独立し、Lv.1/Lv.2別に保持する
// （config.challengePicks = { 1: [6人], 2: [6人] }、tcg_vivid_config に保存）。
// 候補は公式ロスター + 1000番台（調整版）+ 追加登録カード。Lv.1を全ステージ突破すると、
// Lv.2でのみ1100番台（初期版）も候補に加わる（1200番台は常に不可）。
// 未設定・旧形式（単一配列）・使用不可カード混入時は、青チームへは戻さず、
// チャレンジ専用の初期編成（反撃プリセット）で補完して保存し直す。
function enterTarget(req) { selected = req; if (req.targetType === 'none') { if (req.kind === 'assist') startAssist(req.side, req.label, null); else actSkill(req.source, req.skill, null); return } if (req.targetType === 'self') { if (req.kind === 'assist') startAssist(req.side, req.label, req.source); else actSkill(req.source, req.skill, req.source); return } if (req.kind === 'normal' || req.targetType === 'enemy' && req.kind === 'skill') { const doroFixed = req.source.doronuma && game.turn <= req.source.doronuma.untilTurn && (req.kind === 'normal' || isAttackSkill(battleSkill(req.source, req.skill))) ? unitByUid(req.source.doronuma.targetUid) : null; if (doroFixed && !declareUntargetable(doroFixed)) { selected = null; if (req.kind === 'normal') actNormal(req.source, doroFixed); else actSkill(req.source, req.skill, doroFixed); return } const taunts = activeTaunts(req.side); const absorber = !taunts.length && (req.kind === 'normal' || isAttackSkill(battleSkill(req.source, req.skill))) && typeof activeKakaekomi === 'function' ? activeKakaekomi(req.side) : null; const kakaekomiTarget = absorber && (!absorber.kakaekomi.attackerUid || absorber.kakaekomi.attackerUid === req.source.uid) ? absorber : null; if (taunts.length || kakaekomiTarget) { selected = null; const target = kakaekomiTarget || (taunts.length === 1 ? taunts[0] : taunts[rand(taunts.length)]); if (req.kind === 'normal') actNormal(req.source, target); else actSkill(req.source, req.skill, target); return } } render() }
async function handleAction(el) {
    let a = el.dataset.act; if (!a) return;
    if (a.startsWith('mutation') && typeof mutationHandleAction === 'function' && mutationHandleAction(el)) return;
    if (a.startsWith('tower') && typeof towerHandleAction === 'function' && towerHandleAction(el)) return;
    switch (a) {
        case 'accountMode': accountMode = el.dataset.mode === 'register' ? 'register' : 'login'; accountNotice = ''; render(); return;
        case 'accountPull': await accountDownload(); return;
        case 'accountPush': await accountUpload(); return;
        case 'accountLogout': await accountLogout(); return;
        case 'nav': config.view = el.dataset.view; if (config.view === 'deck') openDeckEditor(deckEditSide, false); manageNotice = ''; render(); return;
        case 'home': config.view = 'battle'; render(); return;
        case 'challengeHome': config.view = 'challenge'; plannedChoices = []; render(); return;
        case 'challengeLevel': config.challengeLevel=[2,3,4].includes(Number(el.dataset.level))?Number(el.dataset.level):1; render(); return;
        case 'challengeFormation': game = null; config.view = 'battle'; render(); return;
        case 'challengeCustomOpen': openChallengeBuilder(); return;
        case 'challengeCustomCancel': challengeDraft = null; render(); return;
        case 'challengeCustomConfirm': { const level = challengeCurrentLevel(); if (!validChallengeFormation(challengeDraft, level)) return; ensureChallengeFormationState()[level] = challengeDraft.slice(); challengeDraft = null; saveConfig(); render(); return; }
        case 'challengeFormationReset': { const level = challengeCurrentLevel(); if (!confirm(`チャレンジLv.${level}編成を初期編成（反撃プリセット）に戻しますか？通常対戦の編成には影響しません。`)) return; ensureChallengeFormationState()[level] = challengeDefaultFormation(); saveConfig(); render(); return; }
        case 'challengeDeckOpen': openChallengeDeckEditor(); render(); return;
        case 'challengeDraftClear': if (!challengeDraft) return; challengeDraft = []; refreshChallengeBuilderDom(); return;
        case 'challengeToggle': { if (!challengeDraft) return; const id = Number(el.dataset.id); if (challengeDraft.includes(id)) challengeDraft = challengeDraft.filter(x => x !== id); else if (!challengePool().some(c => c.id === id)) return; else if (challengeDraft.length >= 6) { alert('チャレンジ編成は6人までです。外してから選んでください'); return } else { const violation = challengeCurrentLevel() === 2 ? challengeLv2RestrictionViolation(challengeDraft.concat(id)) : null; if (violation) { alert(violation); return } challengeDraft.push(id) } refreshChallengeBuilderDom(); return }
        case 'challengeStart': {
            challengeRunLevel='challenge1';
            const stage = Number(el.dataset.stage);
            const progress = getChallenge1Progress();
            if (!Number.isInteger(stage) || stage < 0 || stage >= CHALLENGE1_ORDER.length || (stage > 0 && !progress.completed.includes(stage - 1))) { alert('このステージはまだ解放されていません。'); return; }
            config.challengeLevel = 1;
            if (!challengeStartFormationCheck(1)) return;
            const formation = FORMATIONS.find(f => f.key === CHALLENGE1_ORDER[stage]);
            if (!formation) return;
            const previous = { mode: config.mode, aiDifficulty: config.aiDifficulty, enemyPicks: config.picks[1].slice() };
            config.mode = 'ai'; config.picks[1] = formation.ids.map(id => id + 100); config.aiDifficulty = 'hard'; const restoreFormation = applyChallengeFormation(1);
            challengeRunStage = stage; plannedChoices = []; startMatch(); challengeRunStage = null;
            config.mode = previous.mode; config.aiDifficulty = previous.aiDifficulty; config.picks[1] = previous.enemyPicks; restoreFormation(); saveConfig(); return;
        }
        case 'challenge2Start': {
            const stage=Number(el.dataset.stage),progress=getChallenge2Progress();
            if(!Number.isInteger(stage)||stage<0||stage>=CHALLENGE2_ORDER.length||(stage>0&&!progress.completed.includes(stage-1))){alert('このステージはまだ解放されていません。');return;}
            config.challengeLevel=2;
            if(!challengeStartFormationCheck(2))return;
            const formation=CHALLENGE2_FORMATIONS.find(f=>f.key===CHALLENGE2_ORDER[stage]);if(!formation)return;
            const previous={mode:config.mode,aiDifficulty:config.aiDifficulty,enemyPicks:config.picks[1].slice()};
            config.mode='ai';config.picks[1]=formation.ids.slice();config.aiDifficulty='hard';const restoreFormation=applyChallengeFormation(2);challengeRunLevel='challenge2';challengeRunStage=stage;plannedChoices=[];startMatch();challengeRunStage=null;challengeRunLevel='challenge1';
            config.mode=previous.mode;config.aiDifficulty=previous.aiDifficulty;config.picks[1]=previous.enemyPicks;restoreFormation();saveConfig();return;
        }
        case 'challenge2Reset': if(confirm('チャレンジLv.2の突破状況をすべてリセットしますか？')){saveChallenge2Progress({completed:[]},true);render();}return;
        case 'challengeReset': if (confirm('チャレンジLv.1の突破状況をすべてリセットしますか？')) { saveChallenge1Progress({ completed: [] }, { replace: true }); render(); } return;
        case 'new': if (game && game.phase !== 'ended' && !confirm('進行中の対戦を終了し、新規対戦を作成しますか？')) return; game = null; localStorage.removeItem(LSKEY); config.view = 'battle'; selected = null; plannedChoices = []; passPending = false; config.showDetails = null; config.editorSide = null; momoDraft = null; render(); return;
        case 'again': if (!normalBattleStartCheck()) return; plannedChoices = []; startMatch(); return;
        case 'presetQuick': presetSide = Number(el.dataset.side); presetEditingId = null; config.view = 'presets'; presetNotice = '名前を入力して保存できます。'; render(); return;
        case 'presetSide': presetSide = Number(el.dataset.side); presetEditingId = null; render(); return;
        case 'presetSave': { let nm = $('#presetName')?.value || '', include = !!$('#presetWithDeck')?.checked; let x = saveNamedFormation(nm, presetSide, include, presetEditingId); presetNotice = `「${x.name}」を保存しました。青・赤どちらのチームにも呼び出せます。`; render(); return }
        case 'presetUse': { useNamedFormation(el.dataset.id, Number(el.dataset.side)); render(); return }
        case 'presetEdit': { let p = savedFormations.find(x => x.id === el.dataset.id); if (!p) return; presetEditingId = p.id; presetNotice = `「${p.name}」を現在の${sideLabel(presetSide)}の6人で上書きします。必要なら「6人を選び直す」で変更してください。`; render(); document.querySelector('#presetName')?.focus(); return }
        case 'presetCancelEdit': presetEditingId = null; presetNotice = '新しい編成を登録できます。'; render(); return;
        case 'presetRename': { let p = savedFormations.find(x => x.id === el.dataset.id); if (!p) return; let n = prompt('新しい編成名を入力してください（60文字まで）', p.name); if (n === null) return; n = n.trim(); if (!n || n.length > 60) { alert('編成名は1〜60文字で入力してください'); return } p.name = n; p.updatedAt = Date.now(); saveFormations(); presetNotice = '編成名を変更しました。'; render(); return }
        case 'presetDelete': { let p = savedFormations.find(x => x.id === el.dataset.id); if (!p) return; if (!confirm(`「${p.name}」を削除しますか？（GitHub側には次回の保存時に反映されます）`)) return; savedFormations = savedFormations.filter(x => x.id !== p.id); if (presetEditingId === p.id) presetEditingId = null; saveFormations(); presetNotice = '編成を削除しました。'; render(); return }
        case 'presetExport': exportNamedFormations(); return;
        case 'cloudConfig': captureCloudSettings(); cloudNotice = '保存先の設定をこのブラウザに記憶しました。トークンは保存していません。'; render(); return;
        case 'cloudPull': await performGithubSync('pull'); return;
        case 'cloudPush': await performGithubSync('push'); return;
        case 'mode': config.mode = el.dataset.val; saveConfig(); render(); return;
        case 'ruleMode': config.ruleMode = el.dataset.val === 'casual' ? 'casual' : 'official'; saveConfig(); render(); return;
        case 'difficulty': config.aiDifficulty = ['easy', 'normal', 'hard'].includes(el.dataset.val) ? el.dataset.val : 'easy'; saveConfig(); render(); return;
        case 'deckOpen': openDeckEditor(Number(el.dataset.side), true); render(); return;
        case 'deckSide': openDeckEditor(Number(el.dataset.side), true); render(); return;
        case 'deckStep': changeDeckCount(el.dataset.card, Number(el.dataset.delta)); render(); return;
        case 'deckAuto': deckDraft = deckRecommended(deckEditFormationIds()); deckNotice = (deckEditTarget === 'mutation' ? '変異塔編成' : deckEditTarget === 'tower' ? '無限塔編成' : deckEditTarget === 'challenge' ? 'チャレンジ編成' : 'チーム') + 'に合わせて自動配分しました。保存すると次の対戦で使用されます。'; render(); return;
        case 'deckZero': if (!confirm('すべてのカード枚数を0枚にしますか？')) return; deckDraft = Object.fromEntries(DECK_CARD_TYPES.map(x => [x, 0])); deckNotice = '枚数をリセットしました。'; render(); return;
        case 'deckTowerStage': openTowerDeckEditor(Number(el.dataset.stage)); render(); return;
        case 'deckMutationStage': openMutationDeckEditor(Number(el.dataset.stage)); render(); return;
        case 'deckSave': { let report = validateDeckCounts(deckDraft, deckEditOptions()); if (!report.valid) { deckNotice = '保存できません：' + report.errors.join('／'); render(); return; } if (deckEditTarget === 'mutation') { const state = ensureMutationState(); state.decksByStage[deckEditTowerStage] = deckExpand(deckDraft); deckNotice = `保存しました。次の変異塔「${MUTATION_STAGE_LABELS[deckEditTowerStage]}」ステージからこの60枚デッキを使用します（通常対戦・チャレンジ・無限塔には影響しません）。`; saveMutationState(state); } else if (deckEditTarget === 'tower') { const state = ensureTowerState(); if (towerStageDecksUnlocked(state)) { state.decksByStage[deckEditTowerStage] = deckExpand(deckDraft); deckNotice = `保存しました。次の無限塔「${TOWER_STAGE_LABELS[deckEditTowerStage]}」ステージからこの60枚デッキを使用します（通常対戦・チャレンジには影響しません）。`; } else { state.deck = deckExpand(deckDraft); deckNotice = '保存しました。次の無限塔からこの60枚デッキを使用します（通常対戦・チャレンジには影響しません）。'; } saveTowerState(state); } else if (deckEditTarget === 'challenge') { challengeDeck = deckExpand(deckDraft); saveChallengeDeck(); deckNotice = '保存しました。次のチャレンジからこの60枚デッキを使用します（通常対戦には影響しません）。'; } else { deckSlots[deckEditSide] = deckExpand(deckDraft); saveDeckSlots(); deckNotice = '保存しました。次の新規対戦からこの60枚デッキを使用します。'; } render(); return }
        case 'deckReset': { if (deckEditTarget === 'mutation') { const state = ensureMutationState(); if (!confirm(`「${MUTATION_STAGE_LABELS[deckEditTowerStage]}」ステージ専用デッキを解除しますか？（共通デッキ、無ければ自動作成に戻ります${deckEditTowerStage === state.stage ? '。挑戦中ステージのため共通デッキも解除されます' : ''}）`)) return; state.decksByStage[deckEditTowerStage] = null; if (deckEditTowerStage === state.stage) state.deck = null; saveMutationState(state); } else if (deckEditTarget === 'tower') { const state = ensureTowerState(); const stageDecks = towerStageDecksUnlocked(state); if (!confirm(stageDecks ? `「${TOWER_STAGE_LABELS[deckEditTowerStage]}」ステージ専用デッキを解除しますか？（共通デッキ、無ければ自動作成に戻ります${deckEditTowerStage === state.stage ? '。挑戦中ステージのため共通デッキも解除されます' : ''}）` : '無限塔専用デッキを解除し、自動作成に戻しますか？')) return; if (stageDecks) { state.decksByStage[deckEditTowerStage] = null; if (deckEditTowerStage === state.stage) state.deck = null; } else state.deck = null; saveTowerState(state); } else if (deckEditTarget === 'challenge') { if (!confirm('チャレンジ専用デッキを解除し、自動作成に戻しますか？')) return; challengeDeck = null; saveChallengeDeck(); } else { if (!confirm('このチームのカスタムデッキを解除し、自動編成に戻しますか？')) return; deckSlots[deckEditSide] = null; saveDeckSlots(); } deckDraft = deckRecommended(deckEditFormationIds()); deckNotice = '自動編成に戻しました。'; render(); return }
        case 'deckCopy': { let target = 1 - deckEditSide, report = validateDeckCounts(deckDraft); if (!report.valid) { deckNotice = '60枚の有効なデッキを作成してからコピーしてください。'; render(); return; } deckSlots[target] = deckExpand(deckDraft); saveDeckSlots(); deckNotice = sideLabel(target) + 'へ60枚の構成をコピーしました。'; render(); return }
        case 'deckExport': downloadData('うちのTCG_保存デッキ.json', JSON.stringify({ format: 'uttenai-tcg-decks-v1', decks: deckSlots, challengeDeck: validateDeckArray(challengeDeck) ? challengeDeck : null }, null, 2)); return;
        case 'editor': config.editorSide = Number(el.dataset.side); queryText = ''; heroFilter = 'all'; render(); return;
        case 'closeEditor': if (activeRoster(config.editorSide)?.length !== (config.ruleMode === 'casual' ? 3 : 6)) return; config.editorSide = null; saveConfig(); render(); return;
        case 'toggleHero': {
            let s = Number(el.dataset.side), id = Number(el.dataset.id), arr = activeRoster(s), limit = config.ruleMode === 'casual' ? 3 : 6, key = config.ruleMode === 'casual' ? 'casualPicks' : 'picks';
            if (isChallengeOnlyCardId(id) && !arr.includes(id)) { alert('1100番台以降のキャラクターは通常対戦では使用できません（チャレンジ専用です）'); return }
            if (arr.includes(id)) config[key][s] = arr.filter(x => x !== id);
            else if (arr.length < limit) arr.push(id);
            else { alert(`1チーム${limit}人までです。外してから選んでください`); return }
            saveConfig();
            // カード選択時は画面全体を再描画しない。再描画でモーダルのスクロール位置が失われるため、該当箇所だけ更新する。
            const currentRoster = activeRoster(s), isChecked = currentRoster.includes(id);
            const card = el.closest('.roster-card');
            if (card) {
                card.classList.toggle('checked', isChecked);
                const mark = card.querySelector('.roster-check');
                if (mark) mark.textContent = isChecked ? '✓' : '＋';
            }
            const remaining = document.querySelector('.roster-editor .muted b');
            if (remaining) remaining.textContent = String(limit - currentRoster.length);
            const confirmButton = document.querySelector('.roster-editor button.primary-btn[data-act="closeEditor"]');
            if (confirmButton) {
                confirmButton.disabled = currentRoster.length !== limit;
                confirmButton.textContent = `編成を決定 (${currentRoster.length}/${limit})`;
            }
            return
        }
        case 'momoBuildOpen': { const side = Number(el.dataset.side) === 1 ? 1 : 0; const b = momoBuildForSide(side); momoDraft = { side, ...b, skill: b.skill ? { ...b.skill } : null }; momoSkillQuery = ''; render(); return }
        case 'momoBuildCancel': momoDraft = null; render(); return;
        case 'momoBuildReset': if (momoDraft) { const side = momoDraft.side; momoDraft = { side, ...cleanMomoBuild(null) }; render(); } return;
        case 'momoSkillNone': if (momoDraft) { momoDraft.skill = null; render(); } return;
        case 'momoSkillPick': if (momoDraft) { momoDraft.skill = { cardId: Number(el.dataset.card), skillIndex: Number(el.dataset.index) }; render(); } return;
        case 'momoBuildSave': { if (!momoDraft || momoDraftError(momoDraft)) return; config.momoBuilds = [0, 1].map(s => cleanMomoBuild(config.momoBuilds?.[s])); config.momoBuilds[momoDraft.side] = cleanMomoBuild(momoDraft); momoDraft = null; saveConfig(); render(); return }
        case 'choiceSkill': await finishChoiceSkillPrompt(Number(el.dataset.index)); return;
        case 'detail': config.showDetails = Number(el.dataset.id); config.showDetailsUid = el.dataset.uid || null; render(); return;
        case 'closeDetail': config.showDetails = null; config.showDetailsUid = null; render(); return;
        case 'start': if (!normalBattleStartCheck()) return; if ([0, 1].some(s => activeRoster(s).length !== (config.ruleMode === 'casual' ? 3 : 6))) { alert(config.ruleMode === 'casual' ? '両チーム3人ずつ選択してください' : '両チーム6人ずつ選択してください'); return } plannedChoices = []; startMatch(); return;
        case 'pick': { let uid = el.dataset.uid; if (plannedChoices.length !== 3) plannedChoices = normalizeFieldSlots(plannedChoices); const at = plannedChoices.indexOf(uid); if (at >= 0) plannedChoices[at] = null; else { const empty = plannedChoices.indexOf(null); if (empty >= 0) plannedChoices[empty] = uid; else alert('出場できるのは3人までです') } render(); return }
        case 'movePick': { const i = Number(el.dataset.index), to = i + Number(el.dataset.dir); if (plannedChoices.length === 3 && plannedChoices[i] && to >= 0 && to <= 2) { [plannedChoices[i], plannedChoices[to]] = [plannedChoices[to], plannedChoices[i]] } render(); return }
        case 'confirmLineup': { let chosen = plannedChoices.slice(); plannedChoices = []; commitSelection(game.currentSelectSide, chosen); return }
        case 'startP2': game.phase = 'select'; game.currentSelectSide = 1; plannedChoices = []; render(); return;
        case 'resume': passPending = false; render(); return;
        case 'supportResume': if (game?.supportPrompt) { game.supportPrompt.ready = true; renderPersist(); } return;
        case 'supportCard': if (game?.supportPrompt && game.players[game.supportPrompt.side].hand.includes(el.dataset.name) && SUPPORTS.includes(el.dataset.name) && el.dataset.name !== EXCEED_CARD && supportAvailable(game.supportPrompt.side, el.dataset.name) && !(el.dataset.name === 'まほうの甲冑' && game.players[game.supportPrompt.side].usedMagicArmor)) { game.supportPrompt.cardName = el.dataset.name; game.supportPrompt.targetUid = null; game.supportPrompt.discardName = null; renderPersist(); } return;
        case 'supportDiscard': if (game?.supportPrompt?.cardName === 'ひらめきの一手') { game.supportPrompt.discardName = el.dataset.name; renderPersist(); } return;
        case 'supportTarget': if (game?.supportPrompt && game.supportPrompt.cardName && targetOfAssist(game.supportPrompt.cardName) === 'ally') { const side = game.supportPrompt.side, target = game.players[side].team.find(x => x.uid === el.dataset.uid); if (target && target.hp > 0 && field(side).some(x => x.uid === target.uid)) { game.supportPrompt.targetUid = target.uid; renderPersist(); } } return;
        case 'supportDeclare': if (game?.supportPrompt?.cardName) { const q = game.supportPrompt, target = q.targetUid ? game.players[q.side].team.find(x => x.uid === q.targetUid) : null; if (targetOfAssist(q.cardName) === 'ally' && !target) return; startAssist(q.side, q.cardName, target, q.discardName || null); } return;
        case 'supportDeclareHimeNow': if (game?.supportPrompt?.cardName === 'ヒメアオホノカ') { const q = game.supportPrompt; startAssist(q.side, q.cardName, null, null, { himeImmediate: true }); } return;
        case 'himeTrigger': if (game?.supportPrompt && triggerHime(game.supportPrompt.side)) { renderPersist(); } return;
        case 'supportSkip': finishSupportPrompt(); return;
        case 'exceedResume': if (game?.exceedPrompt) { game.exceedPrompt.ready = true; renderPersist(); } return;
        case 'exceedCard': if (game?.exceedPrompt && ['hand', 'discard'].includes(el.dataset.source)) { const p = game.players[game.exceedPrompt.side], pile = el.dataset.source === 'hand' ? p.hand : p.discard; if (pile.includes(EXCEED_CARD)) { game.exceedPrompt.cardSource = el.dataset.source; renderPersist(); } } return;
        case 'exceedTarget': if (game?.exceedPrompt) { const side = game.exceedPrompt.side, p = game.players[side], target = p.team.find(x => x.uid === el.dataset.uid); if (target && target.hp > 0 && field(side).some(x => x.uid === target.uid) && !(game.exceedUsedTargets?.[side] || []).includes(target.uid)) { game.exceedPrompt.targetUid = target.uid; renderPersist(); } } return;
        case 'exceedMode': if (game?.exceedPrompt) activateExceedCard(game.exceedPrompt.cardSource, game.exceedPrompt.targetUid, el.dataset.mode); return;
        case 'exceedSkip': finishExceedPrompt(); return;
        case 'declareResume': if (game?.declarePrompt) { game.declarePrompt.ready = true; renderPersist(); } return;
        case 'declarePick': if (game?.declarePrompt) { const q = game.declarePrompt, entry = declarableSkills(q.side).find(x => x.uid === el.dataset.uid && x.index === Number(el.dataset.index) && !x.reason); if (entry) { q.selectedUid = entry.uid; q.selectedIndex = entry.index; q.targetUid = null; q.choice = null; renderPersist(); } } return;
        case 'declareChoice': if (game?.declarePrompt && ['first', 'back'].includes(el.dataset.choice)) { game.declarePrompt.choice = el.dataset.choice; if (el.dataset.choice === 'back') game.declarePrompt.targetUid = null; renderPersist(); } return;
        case 'declareTarget': if (game?.declarePrompt) { const q = game.declarePrompt, entry = declarableSkills(q.side).find(x => x.uid === q.selectedUid && x.index === q.selectedIndex && !x.reason), actor = entry && game.players[q.side].team.find(h => h.uid === entry.uid); if (actor && declareTargetPool(actor, entry.info).some(h => h.uid === el.dataset.uid)) { q.targetUid = el.dataset.uid; renderPersist(); } } return;
        case 'declareConfirm': if (game?.declarePrompt) { const q = game.declarePrompt; declareFromPrompt(q.selectedUid, q.selectedIndex, q.targetUid, q.choice); } return;
        case 'declareSkip': finishDeclarePrompt(); return;
        case 'moveField': { shiftFieldUnit(Number(el.dataset.side), el.dataset.uid, Number(el.dataset.dir)); render(); return }
        case 'chooseNormal': { let h = game.players[game.current.side].team.find(x => x.uid === game.current.uid); enterTarget({ kind: 'normal', source: h, side: game.current.side, targetType: 'enemy', label: '通常攻撃' }); return }
        case 'chooseSkill': { let h = game.players[game.current.side].team.find(x => x.uid === game.current.uid); let i = Number(el.dataset.skill), sk = battleSkill(h, i); if (!getPayment(game.current.side, sk, h) || skillExhausted(h, sk, i)) return; enterTarget({ kind: 'skill', source: h, side: game.current.side, skill: i, targetType: skillTargetType(h, sk, i), label: sk.name }); return }
        case 'activateTrait': { let h = unitByUid(el.dataset.uid); if (h) activateTrait(h); return }
        case 'chooseAssist': { let s = game.current.side, name = el.dataset.name; enterTarget({ kind: 'assist', side: s, label: name, targetType: targetOfAssist(name) }); return }
        case 'target': {
            if (!selected || waiting) return; let target = unitByUid(el.dataset.uid); if (!target || target.hp <= 0) return; let req = selected;
            let okay = req.targetType === 'enemy' && ownerOf(target) !== req.side && validEnemyTarget(req.side, target) || req.targetType === 'ally' && ownerOf(target) === req.side || req.targetType === 'self' && req.source.uid === target.uid || req.targetType === 'any' && target.hp > 0;
            if (!okay) return; if (req.kind === 'normal') await actNormal(req.source, target); else if (req.kind === 'skill') await actSkill(req.source, req.skill, target); else startAssist(req.side, req.label, target); return
        }
        case 'cancelTarget': selected = null; render(); return;
        case 'passAction': { if (!game.current || waiting) return; let h = game.players[game.current.side].team.find(x => x.uid === game.current.uid); if (h) { selected = null; log(`${h.name}は行動をパス`); endAction(h) } return }
        case 'submitCardReview': {
            if (!accountUser) { alert('全体公開の申請にはアカウントへのログインが必要です。'); return }
            try { const card = cleanCard(captureManageForm()); if (!confirm('このカードを全プレイヤー向けに公開申請します。承認されるまでは公開されません。')) return; const result = await accountSubmitCardForReview(card); manageNotice = '公開申請を受け付けました。管理者の承認待ちです（申請ID：' + result.id + '）。'; render() } catch (e) { alert('公開申請に失敗しました：' + e.message) } return
        }
        case 'manageTab': managePanel = el.dataset.val; if (managePanel === 'edit' && !editingCard) editingCard = makeBlankCard(); render(); return;
        case 'newCard': editingCard = makeBlankCard(); managePanel = 'edit'; manageNotice = ''; render(); return;
        case 'editUser': editingCard = JSON.parse(JSON.stringify(USER_CARDS.find(c => c.id === Number(el.dataset.id)))); managePanel = 'edit'; render(); return;
        case 'deleteUser': { let id = Number(el.dataset.id); if (!confirm('No.' + id + ' の追加カードを削除しますか？')) return; deleteUserCard(id); render(); return }
        case 'addSkill': { let rows = $('#manageSkillRows'); if (rows) { rows.insertAdjacentHTML('beforeend', manageSkillRow({ name: '', cost: 2, special: [], desc: '', target: 'enemy', effect: { type: 'damage', value: 60 } }, rows.children.length)); } return }
        case 'removeSkill': { let item = el.closest('.skill-edit'); if (item) item.remove(); document.querySelectorAll('.skill-order').forEach((n, i) => n.textContent = i + 1); return }
        case 'importOfficial': config.view = 'cards'; render(); return;
        case 'importText': { try { pasteDraft = $('#pasteCardText')?.value || ''; let { cards, warnings } = parseOfficialText(pasteDraft); if (!confirm(cards.length + '枚を登録します。技の複雑な効果は手動裁定になります。続けますか？')) return; commitUserCards(cards); manageNotice += ' ' + (warnings.length ? warnings.slice(0, 4).join('／') : ''); render() } catch (e) { alert(e.message) } return }
        case 'exportCards': downloadData('うちのTCG_追加カード.json', JSON.stringify(USER_CARDS, null, 2)); return;
        case 'openManualTools': { if (!game.current || waiting) return; let h = game.players[game.current.side].team.find(x => x.uid === game.current.uid); game.manualPending = { actorUid: h.uid, skillName: 'カード効果の手動裁定', description: HERO_MAP[h.id].trait || '必要に応じて効果を画面で反映してください。', targetUid: h.uid, consumeAction: false }; render(); return }
        case 'manualEffect': { let id = $('#manualTarget')?.value, amt = $('#manualAmount')?.value; applyManualChange(el.dataset.op, id, amt); return }
        case 'riyohoCard': { const q = game?.manualPending, actor = q && unitByUid(q.actorUid), card = actor && game.players[ownerOf(actor)].hand[Number(el.dataset.index)]; if (q?.variableCard && card) { q.variableCardName = card; q.variableTargetUid = null; q.variableMode = null; q.variableDiscardName = null; renderPersist() } return }
        case 'riyohoDiscard': if (game?.manualPending?.variableCardName === 'ひらめきの一手') { game.manualPending.variableDiscardName = el.dataset.name; renderPersist() } return;
        case 'riyohoTarget': if (game?.manualPending?.variableCardName) { game.manualPending.variableTargetUid = el.dataset.uid; renderPersist() } return;
        case 'riyohoMode': if (game?.manualPending?.variableCardName === EXCEED_CARD) { game.manualPending.variableMode = el.dataset.mode; renderPersist() } return;
        case 'riyohoApply': if (game?.manualPending?.variableCardName) await resolveRiyohoCard(game.manualPending.variableCardName, game.manualPending.variableTargetUid, game.manualPending.variableDiscardName || null); return;
        case 'riyohoCancel': if (game?.manualPending?.variableCard) { game.manualPending.variableCardName = null; game.manualPending.variableTargetUid = null; game.manualPending.variableDiscardName = null; renderPersist() } return;
        case 'allyChoiceToggle': { const q = game?.allyChoicePrompt; if (q) { const uid = el.dataset.uid; q.selected = q.selected.includes(uid) ? q.selected.filter(x => x !== uid) : q.selected.length < 2 ? [...q.selected, uid] : q.selected; renderPersist(); } return }
        case 'allyChoiceConfirm': if (game?.allyChoicePrompt) await finishAllyChoicePrompt(game.allyChoicePrompt.selected); return;
        case 'autoChoice': await finishAutoChoicePrompt(Number(el.dataset.index)); return;
        case 'manualDone': finishManual(); return;
        case 'copySkill': await finishCopySkillPrompt(Number(el.dataset.index)); return;
        case 'copySkillSkip': await finishCopySkillPrompt(); return;
        case 'sacrifice': { let fn = sacrificeResolver; sacrificeResolver = null; if (game) game.pendingSacrifice = null; render(); if (fn) fn(el.dataset.uid || null); return }
    }
}
function handleForm(el) {
    let a = el.dataset.act; if (a === 'handSort' || a === 'handSortOrder') { let side = Number(el.dataset.side); if (game?.players?.[side]) { if (a === 'handSort') game.players[side].handSort = ['drawn', 'type', 'mp'].includes(el.value) ? el.value : 'drawn'; else game.players[side].handSortOrder = ['asc', 'desc'].includes(el.value) ? el.value : 'asc'; persist(); render() } return; } if (a === 'deckCount') { changeDeckAbsolute(el.dataset.card, el.value); render(); return; } if (a === 'formation') { let f = FORMATIONS.find(x => x.key === el.value), side = Number(el.dataset.side); if (f) { config.picks[side] = f.ids.slice(); config.casualPicks[side] = f.ids.slice(0, 3); saveConfig(); render() } }
    if (a === 'manageSearch') { manageSearch = el.value; render(); let e = document.querySelector('[data-act=manageSearch]'); if (e) { e.focus(); e.setSelectionRange(manageSearch.length, manageSearch.length) } }
    if (a === 'search') { let pos = el.selectionStart; queryText = el.value; render(); let input = $('#heroSearch'); if (input) { input.focus(); input.setSelectionRange(pos, pos) } }
    if (a === 'filter') { heroFilter = el.value; render() }
    if (a === 'challengeSearch') { let pos = el.selectionStart; challengeQuery = el.value; render(); let input = $('#challengeSearch'); if (input) { input.focus(); input.setSelectionRange(pos, pos) } }
    if (a === 'challengeFilter') { challengePoolFilter = el.value; render() }
    if ((a === 'mutationSearch' || a === 'mutationFilter') && typeof mutationHandleForm === 'function') mutationHandleForm(el);
    if ((a === 'towerSearch' || a === 'towerFilter') && typeof towerHandleForm === 'function') towerHandleForm(el);
    if (a === 'momoSkillSearch') { let pos = el.selectionStart; momoSkillQuery = el.value; render(); let input = $('#momoSkillSearch'); if (input) { input.focus(); input.setSelectionRange(pos, pos) } }
    if (a === 'momoStat' && momoDraft) { momoDraft[el.dataset.momoStat] = Number(el.value); render(); }
    if (a === 'presetPick') { if (el.value) { useNamedFormation(el.value, Number(el.dataset.side)); render() } }
}
const oldNextActor = nextActor; nextActor = function () { let prev = game?.current?.side; oldNextActor(); let now = game?.current?.side; if (game?.mode === 'local' && game.phase === 'acting' && now !== null && now !== prev && prev !== undefined) { passPending = true; render() } };
document.addEventListener('click', ev => { let e = ev.target.closest('[data-act]'); if (!e) return; if (['search', 'filter', 'formation', 'challengeSearch', 'challengeFilter', 'towerSearch', 'towerFilter', 'mutationSearch', 'mutationFilter', 'momoSkillSearch', 'momoStat'].includes(e.dataset.act)) return; handleAction(e).catch(err => { console.error(err); alert('処理中にエラーが発生しました：' + err.message); waiting = false; render() }) });
document.addEventListener('input', ev => { if (ev.isComposing) return; if (['search', 'manageSearch', 'challengeSearch', 'towerSearch', 'mutationSearch', 'momoSkillSearch'].includes(ev.target.dataset.act)) handleForm(ev.target) });
document.addEventListener('compositionend', ev => { if (['search', 'manageSearch', 'challengeSearch', 'towerSearch', 'mutationSearch', 'momoSkillSearch'].includes(ev.target.dataset.act)) handleForm(ev.target) });
document.addEventListener('change', ev => { if (['filter', 'formation', 'deckCount', 'handSort', 'handSortOrder', 'challengeFilter', 'towerFilter', 'mutationFilter', 'momoStat'].includes(ev.target.dataset.act)) handleForm(ev.target) });
document.addEventListener('submit', ev => { if (ev.target.matches('#accountForm')) { ev.preventDefault(); accountSubmit(ev.target).catch(err => { accountNotice = 'エラー：' + err.message; render() }); return } if (!ev.target.matches('#cardManageForm')) return; ev.preventDefault(); try { let c = captureManageForm(); commitUserCards([c]); editingCard = null; managePanel = 'list'; render() } catch (e) { alert('登録できません：' + e.message) } });
document.addEventListener('change', async ev => { let a = ev.target.dataset.act; if (a === 'importTextFile') { let file = ev.target.files?.[0]; if (file) { pasteDraft = await file.text(); managePanel = 'import'; manageNotice = 'TXTファイルを読み込みました。内容を確認して「本文から取り込む」を押してください。'; render() } } else if (a === 'presetImportFile') { let file = ev.target.files?.[0]; if (file) try { let txt = await file.text(); if (txt.length > 750000) throw Error('JSONが大きすぎます'); let data = JSON.parse(txt); importNamedFormations(data); render() } catch (e) { presetNotice = '取り込み失敗：' + e.message; render() } } else if (a === 'deckImportFile') { let file = ev.target.files?.[0]; if (file) try { let parsed = JSON.parse(await file.text()); importDeckFile(parsed); render() } catch (e) { deckNotice = '取り込み失敗：' + e.message; render() } } else if (a === 'importJsonFile') { let file = ev.target.files?.[0]; if (file) try { let data = JSON.parse(await file.text()); let cards = Array.isArray(data) ? data : data.cards; if (!Array.isArray(cards)) throw Error('JSON配列または {cards: [...]} の形式で指定してください'); if (!confirm(cards.length + '枚のJSONカードを登録しますか？')) return; commitUserCards(cards); managePanel = 'list'; render() } catch (e) { alert('JSON取り込み失敗：' + e.message) } } });
document.addEventListener('dragstart', ev => { const slot = ev.target.closest('[data-field-slot]'); if (!slot || slot.getAttribute('draggable') !== 'true') return; fieldDragUid = slot.dataset.fieldSlot; fieldDragSide = slot.dataset.fieldSide; slot.classList.add('is-dragging'); if (ev.dataTransfer) { ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/plain', fieldDragUid) } });
document.addEventListener('dragover', ev => { const slot = ev.target.closest('[data-field-slot]'); if (!slot || !fieldDragUid || slot.dataset.fieldSide !== fieldDragSide) return; ev.preventDefault(); if (ev.dataTransfer) ev.dataTransfer.dropEffect = 'move'; document.querySelectorAll('.field-slot.drop-target').forEach(x => x.classList.remove('drop-target')); slot.classList.add('drop-target') });
document.addEventListener('drop', ev => { const slot = ev.target.closest('[data-field-slot]'); if (!slot || !fieldDragUid) return; ev.preventDefault(); const from = fieldDragUid, side = Number(slot.dataset.fieldSide); if (slot.dataset.fieldSide === fieldDragSide) moveFieldUnitToSlot(side, from, Number(slot.dataset.fieldIndex)); fieldDragUid = null; fieldDragSide = null; render() });
document.addEventListener('dragend', () => { fieldDragUid = null; fieldDragSide = null; document.querySelectorAll('.field-slot.is-dragging,.field-slot.drop-target').forEach(x => x.classList.remove('is-dragging', 'drop-target')) });
initDeckBuilder(); initializeFormations(); restore(); render(); accountRestoreSession();
