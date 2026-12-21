/* チャレンジ編成・画面 — ui.js から切り出し（2026-12-21 分割案A） */
function challengeDefaultFormation() { return FORMATIONS.find(f => f.key === 'counter').ids.slice() }
function challenge1AllCleared() { const done = getChallenge1Progress().completed; return CHALLENGE1_ORDER.every((_, i) => done.includes(i)) }
function challengeCurrentLevel() { return config.challengeLevel === 2 ? 2 : 1 }
function challengeInitialUnlocked(level) { return level === 2 && challenge1AllCleared() }
function isInitialTierId(id) { return id >= 1100 && id <= 1135 }
function challengePool(level = challengeCurrentLevel()) { return CARD_DATA.filter(c => c.userAdded || (c.id >= 1 && c.id <= 101) || (c.id >= 1000 && c.id <= 1035) || (challengeInitialUnlocked(level) && isInitialTierId(c.id))) }
// そのレベルで「保存しておける」候補（Lv.2は未解放でも1100番台入り編成を保持できる）。
function challengeStorablePool(level) { return CARD_DATA.filter(c => c.userAdded || (c.id >= 1 && c.id <= 101) || (c.id >= 1000 && c.id <= 1035) || (level === 2 && isInitialTierId(c.id))) }
// Lv.2編成制限: 同名キャラクターの重複禁止（1000+iと1100+iは同名、追加登録カードも名前で判定）と
// 1100番台（初期版）は1体まで。違反理由を文字列で返し、問題なければ null。
function challengeLv2RestrictionViolation(ids) {
    if (!Array.isArray(ids)) return null;
    const names = ids.map(id => HERO_MAP[id]?.name).filter(Boolean);
    const dup = names.find((n, i) => names.indexOf(n) !== i);
    if (dup) return `Lv.2では同名キャラクター（${dup}）の重複編成はできません。`;
    if (ids.filter(isInitialTierId).length > 1) return 'Lv.2では1100番台（初期版）は1体までです。';
    return null;
}
function validChallengeFormation(ids, level = challengeCurrentLevel()) { if (!Array.isArray(ids) || ids.length !== 6 || new Set(ids).size !== 6) return false; const pool = new Set(challengePool(level).map(c => c.id)); if (!ids.every(id => pool.has(id))) return false; return level !== 2 || !challengeLv2RestrictionViolation(ids) }
function normalizeChallengeFormation(ids, level) {
    const pool = new Set(challengeStorablePool(level).map(c => c.id));
    const kept = [...new Set((Array.isArray(ids) ? ids : []).filter(id => pool.has(id)))].slice(0, 6);
    for (const id of challengeDefaultFormation()) { if (kept.length >= 6) break; if (!kept.includes(id)) kept.push(id) }
    return kept;
}
function ensureChallengeFormationState() {
    const raw = config.challengePicks;
    let next;
    if (Array.isArray(raw)) {
        // 旧形式（Lv共通の単一編成）: 1100番台入りはLv.2へ、Lv.1は初期編成で補完。
        next = { 1: normalizeChallengeFormation(raw.some(isInitialTierId) ? null : raw, 1), 2: normalizeChallengeFormation(raw, 2) };
    } else if (raw && typeof raw === 'object') {
        next = { 1: normalizeChallengeFormation(raw[1], 1), 2: normalizeChallengeFormation(raw[2] ?? raw[1], 2) };
    } else {
        next = { 1: challengeDefaultFormation(), 2: challengeDefaultFormation() };
    }
    const changed = JSON.stringify(raw) !== JSON.stringify(next);
    config.challengePicks = next;
    if (changed) saveConfig();
    return next;
}
function challengeFormationIds(level = challengeCurrentLevel()) { return ensureChallengeFormationState()[level].slice() }
function challengeFormationUsable(level = challengeCurrentLevel()) { return validChallengeFormation(challengeFormationIds(level), level) }
function openChallengeBuilder() { const level = challengeCurrentLevel(); const pool = new Set(challengePool(level).map(c => c.id)); challengeDraft = challengeFormationIds(level).filter(id => pool.has(id)); challengeQuery = ''; challengePoolFilter = 'all'; render() }
function applyChallengeFormation(level = challengeCurrentLevel()) { const previous = config.picks[0]; config.picks[0] = challengeFormationIds(level); return () => { config.picks[0] = previous } }
// 開始直前の編成チェック。編成がそのレベルで使えない（1100番台入りで未解放等）場合は
// 通常対戦の編成へは戻さず、開始を止めてチャレンジ編成ビルダーを開く。
function challengeStartFormationCheck(level) {
    if (challengeFormationUsable(level)) return true;
    const ids = challengeFormationIds(level);
    const violation = level === 2 ? challengeLv2RestrictionViolation(ids) : null;
    alert(level === 2 && ids.some(isInitialTierId) && !challenge1AllCleared()
        ? 'チャレンジLv.2編成には1100番台（初期版）が含まれますが、Lv.1を全ステージ突破していないため使用できません。編成を選び直してください（1100番台入り編成は解放後にそのまま使えます）。'
        : violation
        ? `チャレンジLv.2編成が制限に違反しています。${violation}編成を選び直してください（保存済み編成は保持されます）。`
        : `チャレンジLv.${level}編成に使用できないキャラクターが含まれています。編成を選び直してください。`);
    openChallengeBuilder();
    return false;
}
function renderChallengeFormationPanel(note, level = challengeCurrentLevel()) {
    const ids = challengeFormationIds(level), usable = challengeFormationUsable(level);
    const cleared = challenge1AllCleared();
    const unlockNote = level === 2
        ? (cleared ? 'Lv.1全クリ特典として、1100番台（初期版）もチャレンジ編成で使用できます（Lv.2のみ）。' : `1100番台（初期版）は、Lv.1を全ステージ突破するとLv.2のチャレンジ編成でのみ使用できるようになります（Lv.1突破状況 ${getChallenge1Progress().completed.length}/6）。`)
        : (cleared ? '1100番台（初期版）はLv.2のチャレンジ編成でのみ使用できます（Lv.1では使用できません）。' : `Lv.1を全ステージ突破すると、Lv.2のチャレンジ編成で1100番台（初期版）が使用できるようになります（突破状況 ${getChallenge1Progress().completed.length}/6）。`);
    const violation = level === 2 ? challengeLv2RestrictionViolation(ids) : null;
    const message = usable
        ? `チャレンジLv.${level}専用の編成です（通常対戦の青チーム編成とは独立に、このブラウザに保存されます）。`
        : violation
        ? `保存済みのチャレンジ編成はLv.2制限に違反しています。${violation}「編成を変更」で選び直してください（編成は保持されます）。`
        : '保存済みのチャレンジ編成は現在の条件では使用できません。「編成を変更」で選び直してください。';
    return `<section class="panel"><div class="section-top"><div><p class="eyebrow">YOUR FORMATION</p><h2>挑戦する自分の編成（Lv.${level}専用）</h2></div><div class="challenge-formation-actions"><button class="small-outline" data-act="challengeCustomOpen">編成を変更</button><button class="small-outline" data-act="challengeFormationReset">初期編成に戻す</button></div></div><div class="roster-preview">${ids.map(id => `<span class="roster-mini" data-act="detail" data-id="${id}">${escapeHTML(HERO_MAP[id]?.name || `No.${id}`)}</span>`).join('')}</div>${momoBuildButton(0, ids)}<p class="muted">${message}${unlockNote}${note}</p></section>`;
}
function renderChallengeDeckPanel(level = challengeCurrentLevel()) {
    const custom = typeof challengeDeck !== 'undefined' && validateDeckArray(challengeDeck);
    const counts = custom ? deckToCounts(challengeDeck) : null;
    const summary = custom
        ? `MP ${counts['1MP']} / ${counts['2MP']} / ${counts['3MP']}・補助 ${DECK_SUPPORT_CARDS.reduce((sum, n) => sum + counts[n], 0)}枚・超過機構 ${counts[EXCEED_CARD] || 0}枚`
        : 'チャレンジ編成の持ち技から自動作成します';
    return `<section class="panel"><div class="section-top"><div><p class="eyebrow">YOUR DECK</p><h2>チャレンジ専用デッキ</h2></div><div class="challenge-formation-actions"><button class="small-outline" data-act="challengeDeckOpen">デッキを編成</button></div></div><div class="setup-deck-summary"><div><strong>${custom ? 'カスタム60枚デッキ' : '自動作成デッキ'}</strong><small>${summary}</small></div></div><p class="muted">通常対戦の青・赤チームのデッキとは独立に保存され、チャレンジの味方側でのみ使用します（敵側は編成からの自動作成です）。Lv.1・Lv.2共通です。</p></section>`;
}
function challengeSelectedChips() {
    const chips = challengeDraft.map(id => `<button type="button" class="roster-mini challenge-chip" data-act="challengeToggle" data-id="${id}" title="外す">${escapeHTML(HERO_MAP[id]?.name || `No.${id}`)} <span aria-hidden="true">×</span></button>`);
    for (let i = challengeDraft.length; i < 6; i++) chips.push('<span class="roster-mini challenge-chip-empty">空き</span>');
    return chips.join('');
}
function renderChallengeBuilder() {
    if (!challengeDraft) return '';
    const level = challengeCurrentLevel(), initialUnlocked = challengeInitialUnlocked(level), cleared = challenge1AllCleared();
    const inPool = c => challengePoolFilter === 'official' ? (!c.userAdded && c.id >= 1 && c.id <= 101) : challengePoolFilter === 'extra' ? (!c.userAdded && c.id >= 1000 && c.id <= 1035) : challengePoolFilter === 'initial' ? (!c.userAdded && isInitialTierId(c.id)) : challengePoolFilter === 'added' ? !!c.userAdded : true;
    const cards = challengePool(level).filter(c => inPool(c) && (!challengeQuery || c.name.includes(challengeQuery) || (c.role || '').includes(challengeQuery) || (c.archetype || '').includes(challengeQuery)));
    const hasAdded = CARD_DATA.some(c => c.userAdded);
    const unlockHint = initialUnlocked ? '（1100番台はLv.2のみ使用可）' : level === 2 ? ' 1100番台（初期版）はLv.1を全ステージ突破するとLv.2でのみ解放されます。' : cleared ? ' 1100番台（初期版）はLv.2でのみ使用できます。' : ' Lv.1を全ステージ突破するとLv.2のみ1100番台（初期版）が解放されます。';
    const lv2Rule = level === 2 ? ' Lv.2では同名キャラクターの重複編成はできず、1100番台は1体までです。' : '';
    const violation = level === 2 ? challengeLv2RestrictionViolation(challengeDraft) : null;
    return `<div class="veil"><section class="modal roster-editor challenge-builder"><div class="modal-title"><div><p class="eyebrow">CHALLENGE FORMATION · LV.${level}</p><h2>チャレンジ編成（Lv.${level}専用）</h2></div><button class="close-btn" data-act="challengeCustomCancel" aria-label="キャンセル">×</button></div><p class="muted">公式ロスター（No.1〜101）と1000番台（調整版）${initialUnlocked ? '、1100番台（初期版）' : ''}${hasAdded ? '、追加登録カード' : ''}から6人選択します。残り <b>${6 - challengeDraft.length}</b> 人${unlockHint}${lv2Rule}</p><p class="muted challenge-violation" ${violation ? '' : 'hidden'}>${violation ? escapeHTML(violation) : ''}</p><div class="challenge-selected">${challengeSelectedChips()}</div>${momoBuildButton(0, challengeDraft)}<div class="roster-filters"><input id="challengeSearch" data-act="challengeSearch" placeholder="キャラクターを検索" value="${escapeHTML(challengeQuery)}"><select id="challengeFilter" data-act="challengeFilter"><option value="all" ${challengePoolFilter === 'all' ? 'selected' : ''}>すべて</option><option value="official" ${challengePoolFilter === 'official' ? 'selected' : ''}>公式ロスター</option><option value="extra" ${challengePoolFilter === 'extra' ? 'selected' : ''}>1000番台（調整版）</option>${initialUnlocked ? `<option value="initial" ${challengePoolFilter === 'initial' ? 'selected' : ''}>1100番台（初期版）</option>` : `<option value="initial" disabled>1100番台（初期版）🔒 ${level === 2 ? 'Lv.1全クリで解放' : 'Lv.2のみ'}</option>`}${hasAdded ? `<option value="added" ${challengePoolFilter === 'added' ? 'selected' : ''}>追加登録カード</option>` : ''}</select></div><div class="roster-grid">${cards.map(c => { const checked = challengeDraft.includes(c.id); return `<button class="roster-card ${checked ? 'checked' : ''}" data-act="challengeToggle" data-id="${c.id}" type="button"><span class="roster-id">No.${c.id}</span><b>${escapeHTML(c.name)}</b><small>${escapeHTML(c.archetype)}</small><span class="roster-check">${checked ? '✓' : '＋'}</span></button>` }).join('') || '<p class="muted">該当するキャラクターがいません。</p>'}</div><div class="challenge-builder-actions"><button class="line-btn" data-act="challengeCustomCancel">キャンセル</button><button class="line-btn" data-act="challengeDraftClear">全て外す</button><button class="primary-btn" data-act="challengeCustomConfirm" ${challengeDraft.length !== 6 || violation ? 'disabled' : ''}>この編成を決定 (${challengeDraft.length}/6)</button></div></section></div>`;
}
function refreshChallengeBuilderDom() {
    const modal = document.querySelector('.challenge-builder'); if (!modal || !challengeDraft) return;
    modal.querySelectorAll('.roster-card[data-id]').forEach(card => { const checked = challengeDraft.includes(Number(card.dataset.id)); card.classList.toggle('checked', checked); const mark = card.querySelector('.roster-check'); if (mark) mark.textContent = checked ? '✓' : '＋' });
    const selected = modal.querySelector('.challenge-selected'); if (selected) selected.innerHTML = challengeSelectedChips();
    const remaining = modal.querySelector('.muted b'); if (remaining) remaining.textContent = String(6 - challengeDraft.length);
    const violation = challengeCurrentLevel() === 2 ? challengeLv2RestrictionViolation(challengeDraft) : null;
    const violationEl = modal.querySelector('.challenge-violation');
    if (violationEl) { violationEl.hidden = !violation; violationEl.textContent = violation || '' }
    const confirmButton = modal.querySelector('button.primary-btn[data-act="challengeCustomConfirm"]');
    if (confirmButton) { confirmButton.disabled = challengeDraft.length !== 6 || !!violation; confirmButton.textContent = `この編成を決定 (${challengeDraft.length}/6)` }
}
function renderChallenge1() {
    const progress = getChallenge1Progress();
    const labels = ['燃焼', '反撃', '状態異常', '拡散', '連撃', '磁気'];
    const desc = ['燃焼編成との対戦', '反撃編成との対戦', '状態異常編成との対戦', '拡散編成との対戦', '連撃編成との対戦', '磁気波動編成との対戦'];
    const unlocked = i => i === 0 || progress.completed.includes(i - 1);
    const next = labels.findIndex((_, i) => unlocked(i) && !progress.completed.includes(i));
    return `${towerTabs(1)}<section class="pagehead"><p class="eyebrow">CHALLENGE QUEST · LEVEL 1</p><h1>チャレンジクエスト <span>Lv.1</span></h1><p>6つの編成と順番に対戦します。勝利すると次の編成が解放され、ログイン中は進行状況をクラウドに同期し、未ログイン時はこのブラウザに保存します。</p></section>
    ${renderChallengeFormationPanel('対戦相手は各ステージで固定です。', 1)}${renderChallengeDeckPanel(1)}
    <div class="challenge-stage-list">${labels.map((name, i) => { const done = progress.completed.includes(i), open = unlocked(i), f = FORMATIONS.find(x => x.key === CHALLENGE1_ORDER[i]); return `<article class="panel challenge-stage ${done ? 'is-cleared' : ''} ${!open ? 'is-locked' : ''}"><div class="challenge-stage-number">${done ? '✓' : String(i + 1).padStart(2, '0')}</div><div class="challenge-stage-info"><p class="eyebrow">STAGE ${i + 1} · ${f?.name || ''}</p><h2>${name}編成</h2><p class="formation-catchphrase">${FORMATION_CATCHPHRASES[CHALLENGE1_ORDER[i]]}</p><p>${desc[i]}</p></div><div class="challenge-stage-action">${done ? `<span class="clear-label">突破済み</span><button class="line-btn" data-act="challengeStart" data-stage="${i}">再挑戦</button>` : open ? `<button class="primary-btn" data-act="challengeStart" data-stage="${i}">${i === next ? '挑戦する' : '再挑戦する'}</button>` : '<span class="locked-label">未解放</span>'}</div></article>` }).join('')}</div>
    <div class="challenge-footer"><span>突破状況 <b>${progress.completed.length}/6</b></span><button class="line-btn" data-act="challengeReset">進行状況をリセット</button></div>`;
}
function renderChallenge2() {
    const progress=getChallenge2Progress();
    const labels=['反撃','燃焼','状態異常','連撃','拡散','磁気'];
    const desc=['強化された反撃編成との対戦（敵HP×1.045）','強化された燃焼編成との対戦（敵HP×2.6875）','強化された状態異常編成との対戦（敵HP×1.6875）','強化された連撃編成との対戦（敵HP×0.8）','強化された拡散編成との対戦（敵HP×1.25）','強化された磁気波動編成との対戦（敵HP×0.28）'];
    const unlocked=i=>i===0||progress.completed.includes(i-1);
    const next=labels.findIndex((_,i)=>unlocked(i)&&!progress.completed.includes(i));
    return `${towerTabs(2)}<section class="pagehead"><p class="eyebrow">CHALLENGE QUEST · LEVEL 2</p><h1>チャレンジクエスト <span>Lv.2</span></h1><p>強化編成6チームとの連戦です。Lv.1とは別に突破状況を保存します。勝利すると次の編成が解放されます。</p><p>Lv.2では同名キャラクターの重複編成はできず、1100番台は1体までです。敵はステージ専用の思考ルーチンで行動し、HPはステージごとに補正されます（反撃×1.045／燃焼×2.6875／状態異常×1.6875／連撃×0.8／拡散×1.25／磁気×0.28）。</p></section>
    ${renderChallengeFormationPanel('相手は強化版カード No.1200〜1235 で固定されています。', 2)}${renderChallengeDeckPanel(2)}
    <div class="challenge-stage-list">${labels.map((name,i)=>{const done=progress.completed.includes(i),open=unlocked(i),f=CHALLENGE2_FORMATIONS.find(x=>x.key===CHALLENGE2_ORDER[i]);return `<article class="panel challenge-stage ${done?'is-cleared':''} ${!open?'is-locked':''}"><div class="challenge-stage-number">${done?'✓':String(i+1).padStart(2,'0')}</div><div class="challenge-stage-info"><p class="eyebrow">STAGE ${i+1} · ${f?.name||''}</p><h2>${name}編成</h2><p class="formation-catchphrase">${FORMATION_CATCHPHRASES[CHALLENGE2_ORDER[i]]}</p><p>${desc[i]}</p></div><div class="challenge-stage-action">${done?`<span class="clear-label">突破済み</span><button class="line-btn" data-act="challenge2Start" data-stage="${i}">再挑戦</button>`:open?`<button class="primary-btn" data-act="challenge2Start" data-stage="${i}">${i===next?'挑戦する':'再挑戦する'}</button>`:'<span class="locked-label">未解放</span>'}</div></article>`}).join('')}</div>
    <div class="challenge-footer"><span>突破状況 <b>${progress.completed.length}/6</b></span><button class="line-btn" data-act="challenge2Reset">進行状況をリセット</button></div>`;
}
