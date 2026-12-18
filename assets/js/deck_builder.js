/* コスト・補助カード60枚の編成。キャラクター6人のチーム編成とは別に管理する。 */
'use strict';
const DECK_STORAGE_KEY = 'tcg_vivid_decks_v1';
// チャレンジ専用デッキは通常対戦デッキ（青/赤）とは独立に保存する。
// { deck: [60枚] | null, initialized: true }。deck=null はチャレンジ編成からの自動作成。
const CHALLENGE_DECK_STORAGE_KEY = 'tcg_vivid_challenge_deck_v1';
const DECK_ELEMENT_CARDS = ['ほのおカード', '葉っぱカード', '水カード', 'やみカード', '風カード', 'どくカード', 'ひかりカード'];
const DECK_CARD_TYPES = ['1MP', '2MP', '3MP', ...DECK_ELEMENT_CARDS, ...SUPPORTS];
const DECK_SUPPORT_CARDS = SUPPORTS.filter(name => name !== EXCEED_CARD); // 表示分類用。超過機構は特殊カードとして分けて数える（デッキ構成・検証は従来どおり）
const DECK_CARD_TYPE_SET = new Set(DECK_CARD_TYPES);
const DECK_CARD_INFO = {
    '1MP': '1MP分の技コスト', '2MP': '2MP分の技コスト', '3MP': '3MP分の技コスト',
    'ほのおカード': '火属性の技に使用', '葉っぱカード': '葉っぱ属性の技に使用', '水カード': '水属性の技に使用',
    'やみカード': 'やみ属性の技に使用', '風カード': '風属性の技に使用', 'どくカード': 'どく属性の技に使用', 'ひかりカード': 'ひかり属性の技に使用',
    ...HELP
};
let deckSlots = [null, null];
let challengeDeck = null;
let deckEditTarget = 'normal'; // 'normal'（青/赤） | 'challenge'（チャレンジ専用） | 'tower'（無限塔専用） | 'mutation'（変異塔専用）
let deckEditSide = 0;
let deckEditTowerStage = 0; // 無限塔デッキ編集中の対象ステージ（13周クリアでステージ別）
let deckDraft = null;
let deckNotice = '';
function deckRecommended(ids) {
    const list = buildDeck(ids, deckEditTarget === 'normal' ? deckEditSide : 0);
    return deckToCounts(list);
}
function deckToCounts(cards) {
    const counts = Object.fromEntries(DECK_CARD_TYPES.map(name => [name, 0]));
    for (const name of cards) { if (Object.hasOwn(counts, name)) counts[name]++ }
    return counts;
}
function deckExpand(counts) { return DECK_CARD_TYPES.flatMap(name => Array(Number(counts[name]) || 0).fill(name)) }
// options.relaxed は無限塔12周クリア報酬（MP単調制約撤廃＋まほうの甲冑2枚）。塔デッキ以外では渡さない。
function deckCardLimit(name, options) { return name === 'まほうの甲冑' ? (options?.relaxed ? 2 : 1) : 60 }
function deckEditOptions() {
    if (deckEditTarget === 'tower' && typeof towerDeckOptions === 'function' && typeof ensureTowerState === 'function') return towerDeckOptions(ensureTowerState());
    if (deckEditTarget === 'mutation' && typeof mutationDeckOptions === 'function') return mutationDeckOptions();
    return undefined;
}
function validateDeckCounts(counts, options) {
    let errors = [];
    if (!counts || typeof counts !== 'object') return { valid: false, errors: ['カード構成がありません'], total: 0, mp: [0, 0, 0] };
    let total = 0;
    for (const name of DECK_CARD_TYPES) { const qty = counts[name]; if (!Number.isInteger(qty) || qty < 0 || qty > deckCardLimit(name, options)) errors.push(name + (name === 'まほうの甲冑' ? 'は1デッキ' + deckCardLimit(name, options) + '枚までです' : 'の枚数が不正')); else total += qty }
    if (total !== 60) errors.push('合計は60枚（現在' + total + '枚）');
    const mp = [counts['1MP'], counts['2MP'], counts['3MP']];
    if (mp.some(q => !Number.isInteger(q) || q < 0)) errors.push('MPカードの値が不正');
    else if (!options?.relaxed && (mp[0] < mp[1] || mp[1] < mp[2])) errors.push('1MP ≧ 2MP ≧ 3MP の条件を満たしていません');
    return { valid: !errors.length, errors, total, mp };
}
function validateDeckArray(data, options) {
    if (!Array.isArray(data) || data.length !== 60) return false;
    if (!data.every(name => typeof name === 'string' && DECK_CARD_TYPE_SET.has(name))) return false;
    return validateDeckCounts(deckToCounts(data), options).valid;
}
function initDeckBuilder() {
    try {
        const saved = JSON.parse(localStorage.getItem(DECK_STORAGE_KEY) || 'null');
        if (Array.isArray(saved) && saved.length === 2) { deckSlots = saved.map(x => validateDeckArray(x) ? x.slice() : null) }
    } catch (e) { console.warn('デッキ保存の読み込み失敗', e) }
    try {
        const savedChallenge = JSON.parse(localStorage.getItem(CHALLENGE_DECK_STORAGE_KEY) || 'null');
        if (savedChallenge && savedChallenge.initialized) {
            challengeDeck = validateDeckArray(savedChallenge.deck) ? savedChallenge.deck.slice() : null;
        } else {
            // 初回移行: 従来チャレンジで使われていた青チームのカスタムデッキがあれば
            // チャレンジ専用デッキとして引き継ぐ。無ければ自動作成（null）から始める。
            challengeDeck = validateDeckArray(deckSlots[0]) ? deckSlots[0].slice() : null;
            saveChallengeDeck();
        }
    } catch (e) { console.warn('チャレンジデッキ保存の読み込み失敗', e) }
    deckDraft = deckSlots[0] ? deckToCounts(deckSlots[0]) : deckRecommended(config.picks[0]);
}
function saveChallengeDeck() { try { localStorage.setItem(CHALLENGE_DECK_STORAGE_KEY, JSON.stringify({ deck: validateDeckArray(challengeDeck) ? challengeDeck.slice() : null, initialized: true })) } catch (e) { deckNotice = 'ブラウザに保存できませんでした。JSONでバックアップしてください。' } if (typeof accountMarkDirty === 'function') accountMarkDirty() }
function saveDeckSlots() { try { localStorage.setItem(DECK_STORAGE_KEY, JSON.stringify(deckSlots)) } catch (e) { deckNotice = 'ブラウザに保存できませんでした。JSONでバックアップしてください。' } if (typeof accountMarkDirty === 'function') accountMarkDirty() }
function buildDeckForSide(side, ids) {
    // チャレンジ中は味方=チャレンジ専用デッキ、敵=編成からの自動作成デッキ。
    // 通常対戦の青/赤デッキはチャレンジに影響しない（逆も同様）。
    if (typeof challengeRunStage !== 'undefined' && Number.isInteger(challengeRunStage)) {
        if (side === 0 && typeof challengeRunLevel !== 'undefined' && challengeRunLevel === 'tower' && typeof ensureTowerState === 'function') { const towerState = ensureTowerState(); const towerDeck = typeof towerDeckForStage === 'function' ? towerDeckForStage(towerState, challengeRunStage) : towerState.deck; if (validateDeckArray(towerDeck, typeof towerDeckOptions === 'function' ? towerDeckOptions(towerState) : undefined)) return shuffled(towerDeck); return buildDeck(ids, side); }
        if (side === 0 && typeof challengeRunLevel !== 'undefined' && challengeRunLevel === 'mutation' && typeof ensureMutationState === 'function') { const mutationState = ensureMutationState(); const mutationDeck = typeof mutationDeckForStage === 'function' ? mutationDeckForStage(mutationState, challengeRunStage) : mutationState.deck; if (validateDeckArray(mutationDeck, typeof mutationDeckOptions === 'function' ? mutationDeckOptions() : undefined)) return shuffled(mutationDeck); return buildDeck(ids, side); }
        if (side === 0 && !(typeof challengeRunLevel !== 'undefined' && (challengeRunLevel === 'tower' || challengeRunLevel === 'mutation')) && validateDeckArray(challengeDeck)) return shuffled(challengeDeck);
        return buildDeck(ids, side);
    }
    if (validateDeckArray(deckSlots[side])) return shuffled(deckSlots[side]);
    return buildDeck(ids, side);
}
function deckEditFormationIds() {
    // デッキ編集中の対象編成（おすすめ配分・必要カード判定の基準）。
    if (deckEditTarget === 'tower' && typeof towerFormationIds === 'function') return towerFormationIds(deckEditTowerStage);
    if (deckEditTarget === 'mutation' && typeof mutationFormationIds === 'function') return mutationFormationIds(deckEditTowerStage);
    if (deckEditTarget === 'challenge' && typeof challengeFormationIds === 'function') return challengeFormationIds();
    return config.picks[deckEditSide];
}
function openDeckEditor(side, resetDraft) {
    const next = side === 1 ? 1 : 0;
    if (resetDraft || deckDraft === null || deckEditTarget !== 'normal' || deckEditSide !== next) {
        deckEditTarget = 'normal';
        deckEditSide = next;
        deckDraft = deckSlots[next] ? deckToCounts(deckSlots[next]) : deckRecommended(config.picks[next]);
        deckNotice = '';
    }
    config.view = 'deck';
}
function openChallengeDeckEditor() {
    deckEditTarget = 'challenge';
    deckDraft = validateDeckArray(challengeDeck) ? deckToCounts(challengeDeck) : deckRecommended(deckEditFormationIds());
    deckNotice = '';
    config.view = 'deck';
}
function openTowerDeckEditor(stage) {
    deckEditTarget = 'tower';
    const state = typeof ensureTowerState === 'function' ? ensureTowerState() : null;
    deckEditTowerStage = Number.isInteger(stage) && stage >= 0 && stage <= 5 ? stage : (state ? state.stage : 0);
    const deck = state && typeof towerDeckForStage === 'function' ? towerDeckForStage(state, deckEditTowerStage) : state?.deck;
    deckDraft = state && validateDeckArray(deck, deckEditOptions()) ? deckToCounts(deck) : deckRecommended(deckEditFormationIds());
    deckNotice = '';
    config.view = 'deck';
}
function openMutationDeckEditor(stage) {
    deckEditTarget = 'mutation';
    const state = typeof ensureMutationState === 'function' ? ensureMutationState() : null;
    deckEditTowerStage = Number.isInteger(stage) && stage >= 0 && stage <= 5 ? stage : (state ? state.stage : 0);
    const deck = state && typeof mutationDeckForStage === 'function' ? mutationDeckForStage(state, deckEditTowerStage) : state?.deck;
    deckDraft = state && validateDeckArray(deck, deckEditOptions()) ? deckToCounts(deck) : deckRecommended(deckEditFormationIds());
    deckNotice = '';
    config.view = 'deck';
}
function changeDeckCount(name, delta) {
    if (!DECK_CARD_TYPES.includes(name) || !Number.isInteger(delta)) return;
    deckDraft[name] = Math.max(0, Math.min(deckCardLimit(name, deckEditOptions()), (deckDraft[name] || 0) + delta));
    deckNotice = '';
}
function changeDeckAbsolute(name, raw) {
    if (!DECK_CARD_TYPES.includes(name)) return;
    const n = Number(raw);
    if (!Number.isFinite(n)) return;
    deckDraft[name] = Math.max(0, Math.min(deckCardLimit(name, deckEditOptions()), Math.trunc(n)));
    deckNotice = '';
}
function importDeckFile(json) {
    let target;
    if (Array.isArray(json)) target = json;
    else if (json && Array.isArray(json.cards)) target = json.cards;
    else if (json && Array.isArray(json.decks)) {
        const arr = json.decks;
        if (arr.length !== 2) throw Error('デッキの保存形式が不正です');
        let invalid = arr.find(x => x !== null && !validateDeckArray(x));
        if (invalid) throw Error('60枚またはMPの枚数条件が不正なデッキがあります');
        deckSlots = arr.map(x => x ? x.slice() : null);
        saveDeckSlots();
        if ('challengeDeck' in json) {
            if (json.challengeDeck !== null && !validateDeckArray(json.challengeDeck)) throw Error('チャレンジデッキの60枚またはMPの枚数条件が不正です');
            challengeDeck = json.challengeDeck ? json.challengeDeck.slice() : null;
            saveChallengeDeck();
        }
        deckDraft = deckEditTarget === 'tower'
            ? (typeof ensureTowerState === 'function' && validateDeckArray(towerDeckForStage(ensureTowerState(), deckEditTowerStage), deckEditOptions()) ? deckToCounts(towerDeckForStage(ensureTowerState(), deckEditTowerStage)) : deckRecommended(deckEditFormationIds()))
            : deckEditTarget === 'mutation'
            ? (typeof ensureMutationState === 'function' && validateDeckArray(mutationDeckForStage(ensureMutationState(), deckEditTowerStage), deckEditOptions()) ? deckToCounts(mutationDeckForStage(ensureMutationState(), deckEditTowerStage)) : deckRecommended(deckEditFormationIds()))
            : deckEditTarget === 'challenge'
            ? (validateDeckArray(challengeDeck) ? deckToCounts(challengeDeck) : deckRecommended(deckEditFormationIds()))
            : (deckSlots[deckEditSide] ? deckToCounts(deckSlots[deckEditSide]) : deckRecommended(config.picks[deckEditSide]));
        deckNotice = '保存デッキを復元しました。現在の対戦には影響しません。';
        return;
    } else throw Error('デッキJSONの形式が認識できません');
    if (!validateDeckArray(target, deckEditOptions())) throw Error(deckEditOptions()?.relaxed ? '60枚とカード名を確認してください（塔デッキはMP単調制約なし・まほうの甲冑2枚まで）' : '60枚、1MP≧2MP≧3MPの条件、カード名を確認してください');
    deckDraft = deckToCounts(target);
    deckNotice = 'デッキ60枚を読み込みました。「保存する」で次の対戦に適用できます。';
}
function deckTeamRequirements(ids) {
    const specials = [...new Set((ids || []).flatMap(id => HERO_MAP[id]?.skills?.flatMap(s => s.special || []) || []))];
    if ((ids || []).includes(100) && typeof momoBuildForSide === 'function') for (const side of [deckEditTarget === 'normal' ? deckEditSide : 0]) { const b = momoBuildForSide(side); const sk = b.skill ? HERO_MAP[b.skill.cardId]?.skills?.[b.skill.skillIndex] : null; for (const sp of sk?.special || []) if (!specials.includes(sp)) specials.push(sp); }
    return specials.map(x => x + 'カード');
}
function deckItem(name) {
    const count = deckDraft[name] || 0;
    const limit = deckCardLimit(name, deckEditOptions());
    return `<div class="deck-item"><div class="deck-item-label"><b>${escapeHTML(name)}</b><small>${escapeHTML(DECK_CARD_INFO[name] || 'カード')}${limit < 60 ? ` · 1デッキ最大${limit}枚` : ''}</small></div><div class="deck-qty"><button type="button" data-act="deckStep" data-card="${escapeHTML(name)}" data-delta="-1" aria-label="${escapeHTML(name)}を1枚減らす" ${count === 0 ? 'disabled' : ''}>−</button><input type="number" data-act="deckCount" data-card="${escapeHTML(name)}" inputmode="numeric" min="0" max="${limit}" value="${count}" aria-label="${escapeHTML(name)}の枚数"><button type="button" data-act="deckStep" data-card="${escapeHTML(name)}" data-delta="1" aria-label="${escapeHTML(name)}を1枚増やす" ${count >= limit ? 'disabled' : ''}>＋</button></div></div>`;
}
function renderDeckEditor() {
    if (!deckDraft) openDeckEditor(0, true);
    const tower = deckEditTarget === 'tower'; const mutation = deckEditTarget === 'mutation'; const challenge = deckEditTarget === 'challenge' || tower || mutation;
    const deckOptions = deckEditOptions();
    const res = validateDeckCounts(deckDraft, deckOptions), requirements = deckTeamRequirements(deckEditFormationIds());
    const towerState = tower && typeof ensureTowerState === 'function' ? ensureTowerState() : null;
    const towerStageDecks = !!(towerState && towerState.clearedCycles >= 13);
    const mutationState = mutation && typeof ensureMutationState === 'function' ? ensureMutationState() : null;
    const towerStageTabs = towerStageDecks ? `<div class="deck-side-switch tower-deck-stage-tabs">${TOWER_STAGE_LABELS.map((name, i) => `<button type="button" data-act="deckTowerStage" data-stage="${i}" class="${deckEditTowerStage === i ? 'active' : ''}">${name} <small>${towerState.decksByStage?.[i] ? '専用' : '共通'}</small></button>`).join('')}</div>`
      : mutationState ? `<div class="deck-side-switch tower-deck-stage-tabs">${MUTATION_STAGE_LABELS.map((name, i) => `<button type="button" data-act="deckMutationStage" data-stage="${i}" class="${deckEditTowerStage === i ? 'active' : ''}">${name} <small>${mutationState.decksByStage?.[i] ? '専用' : '共通'}</small></button>`).join('')}</div>` : '';
    const missing = requirements.filter(x => !deckDraft[x]);
    const totalStyle = res.total === 60 ? 'okay' : res.total > 60 ? 'too-many' : 'short';
    const outline = `<div class="deck-summary"><div class="deck-number ${totalStyle}"><span>デッキ枚数</span><strong>${res.total}<em> / 60枚</em></strong><div class="deck-progress"><i style="width:${Math.min(res.total / 60 * 100, 100)}%"></i></div></div><div class="deck-summary-stat"><small>MP構成</small><b>${res.mp.join(' / ')}</b><span>1MP / 2MP / 3MP</span></div><div class="deck-summary-stat"><small>属性カード</small><b>${DECK_ELEMENT_CARDS.reduce((sum, n) => sum + deckDraft[n], 0)}枚</b><span>7属性から配分</span></div><div class="deck-summary-stat"><small>補助カード</small><b>${DECK_SUPPORT_CARDS.reduce((sum, n) => sum + deckDraft[n], 0)}枚</b><span>1ターンに1枚使用可能</span></div><div class="deck-summary-stat"><small>特殊カード</small><b>${deckDraft[EXCEED_CARD] || 0}枚</b><span>超過機構（補助枠とは別）</span></div></div>`;
    return `<section class="pagehead"><p class="eyebrow">${mutation ? 'MUTATION TOWER DECK WORKSHOP' : tower ? 'ENDLESS TOWER DECK WORKSHOP' : challenge ? 'CHALLENGE DECK WORKSHOP' : '60-CARD DECK WORKSHOP'}</p><h1>${mutation ? '変異塔デッキ編成' : tower ? '無限塔デッキ編成' : challenge ? 'チャレンジデッキ編成' : 'デッキ編成'} <span>60枚を自由に構築</span></h1><p>${mutation ? `変異塔専用のデッキです（通常対戦・Lv.1・Lv.2・無限塔とは独立）。ステージ別デッキ解禁済み：現在は「${MUTATION_STAGE_LABELS[deckEditTowerStage]}」ステージ用を編集中です（未保存のステージは共通デッキを使用）。変異塔デッキはMP単調制約（1MP≧2MP≧3MP）が撤廃され、まほうの甲冑を2枚まで入れられます。未登録の場合は変異塔編成から自動作成します。` : tower ? `無限塔専用のデッキです（通常対戦・Lv.1・Lv.2とは独立）。${towerStageDecks ? `ステージ別デッキ解禁済み：現在は「${TOWER_STAGE_LABELS[deckEditTowerStage]}」ステージ用を編集中です（未保存のステージは共通デッキを使用）。` : ''}${deckOptions?.relaxed ? '12周クリア報酬により、無限塔デッキのみMP単調制約（1MP≧2MP≧3MP）が撤廃され、まほうの甲冑は2枚まで入れられます。' : ''}未登録の場合は無限塔編成から自動作成します。` : challenge ? 'チャレンジ専用のデッキです。通常対戦の青・赤チームのデッキとは独立に保存され、チャレンジの味方側でのみ使用します。未登録の場合はチャレンジ編成から自動作成します。' : 'キャラクターの6人編成とは別に、技の支払いに使うMP・特殊コストと、補助カード・特殊カード（超過機構）を選びます。作成した構成は次の対戦開始時にシャッフルして使用します。チャレンジ用デッキはチャレンジ画面から別に編成できます。'}</p></section>
 <section class="deck-toolbar panel">${challenge ? `<div class="deck-side-switch"><button type="button" class="active">${mutation ? `変異塔専用（${MUTATION_STAGE_LABELS[deckEditTowerStage]}ステージ）` : tower ? (towerStageDecks ? `無限塔専用（${TOWER_STAGE_LABELS[deckEditTowerStage]}ステージ）` : '無限塔専用') : 'チャレンジ専用'} <small>${validateDeckArray(mutation ? mutationDeckForStage(mutationState, deckEditTowerStage) : tower ? towerDeckForStage(towerState, deckEditTowerStage) : challengeDeck, deckOptions) ? 'カスタム' : '自動'}</small></button><button type="button" data-act="challengeHome">← チャレンジ画面へ戻る</button></div>${towerStageTabs}` : `<div class="deck-side-switch"><button type="button" data-act="deckSide" data-side="0" class="${deckEditSide === 0 ? 'active' : ''}">青チーム <small>${deckSlots[0] ? 'カスタム' : '自動'}</small></button><button type="button" data-act="deckSide" data-side="1" class="${deckEditSide === 1 ? 'active' : ''}">赤 / AIチーム <small>${deckSlots[1] ? 'カスタム' : '自動'}</small></button></div>`}<div class="deck-head-actions"><button type="button" class="small-outline" data-act="deckAuto">おすすめ配分</button><button type="button" class="small-outline" data-act="deckZero">すべて0枚</button></div></section>
 ${outline}
 ${deckNotice ? `<div class="notice" role="status">${escapeHTML(deckNotice)}</div>` : ''}
 ${res.errors.length ? `<div class="deck-invalid" role="alert"><strong>修正が必要</strong>　${escapeHTML(res.errors.join('／'))}</div>` : `<div class="deck-valid"><strong>編成条件を満たしています。</strong> 対戦用デッキとして保存できます。</div>`}
 ${missing.length ? `<div class="deck-warning"><b>技に必要なカードがありません：</b>${escapeHTML(missing.join('、'))}。このままでも保存できますが、該当する持ち技の発動には注意してください。</div>` : ''}
 <div class="deck-layout"><div class="deck-main"><section class="panel deck-section"><div class="section-top"><div><p class="eyebrow">MANA</p><h2>MPカード</h2></div><small>${deckOptions?.relaxed ? (mutation ? 'MP単調制約なし（変異塔）' : 'MP単調制約なし（無限塔12周報酬）') : '1MP ≧ 2MP ≧ 3MP'}</small></div><div class="deck-list">${['1MP', '2MP', '3MP'].map(deckItem).join('')}</div></section>
 <section class="panel deck-section"><div class="section-top"><div><p class="eyebrow">SPECIAL COST</p><h2>特殊コストカード</h2></div><small>技の属性コスト</small></div><div class="deck-list">${DECK_ELEMENT_CARDS.map(deckItem).join('')}</div></section></div>
 <div class="deck-main"><section class="panel deck-section"><div class="section-top"><div><p class="eyebrow">SUPPORT</p><h2>補助カード</h2></div><small>公式ルールの11種類</small></div><div class="deck-list">${DECK_SUPPORT_CARDS.map(deckItem).join('')}</div></section>
 <section class="panel deck-section"><div class="section-top"><div><p class="eyebrow">SPECIAL</p><h2>特殊カード</h2></div><small>補助カードとは別枠</small></div><div class="deck-list">${[EXCEED_CARD].map(deckItem).join('')}</div></section></div></div>
 <section class="panel deck-save-panel"><div class="deck-save-info"><h2>${mutation ? '変異塔に適用' : tower ? '無限塔に適用' : challenge ? 'チャレンジに適用' : sideLabel(deckEditSide) + 'に適用'}</h2><p>「保存する」で、${mutation ? `「${MUTATION_STAGE_LABELS[deckEditTowerStage]}」ステージ用の` : tower && towerStageDecks ? `「${TOWER_STAGE_LABELS[deckEditTowerStage]}」ステージ用の` : challenge ? 'チャレンジ専用の' : 'このチームの'}60枚をブラウザに保存します。現在進行中の対戦にある山札・手札は変更されません。</p><p class="muted">カスタム未登録時は、${challenge ? 'チャレンジ編成' : '選んだキャラクター'}の持ち技から作ったデッキを自動使用します。</p></div><div class="deck-save-actions"><button class="primary-btn" data-act="deckSave" ${res.valid ? '' : 'disabled'}>この60枚を保存する</button>${challenge ? '<button class="small-outline" data-act="challengeHome">チャレンジ画面へ戻る</button>' : `<button class="small-outline" data-act="deckCopy" ${res.valid ? '' : 'disabled'}>もう一方のチームへコピー</button>`}<button class="small-outline" data-act="deckReset">自動編成に戻す</button></div></section>
 <section class="panel deck-transfer"><h2>デッキをバックアップ・復元</h2><p>青・赤両方とチャレンジ専用の保存デッキをJSONとして書き出せます。別のブラウザに移す場合も使用できます。</p><div class="deck-transfer-actions"><button class="small-outline" data-act="deckExport">デッキをJSONで保存</button><label class="file-button">JSONを読み込む<input type="file" accept=".json,application/json" data-act="deckImportFile" hidden></label></div></section>`;
}
