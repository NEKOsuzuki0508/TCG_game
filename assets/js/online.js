/* オンライン対戦（リアルタイム・部屋コード方式・最小構成）
 * ホスト権威型: 部屋を作った側（青）のブラウザがエンジンを実行し、
 * ゲスト（赤）は操作意図だけを送って秘匿済みスナップショットを描画する。
 * 設計: ~/workspace/tcg-opt/online-battle-design.md
 * 既存モード（AI戦・2人対戦・チャレンジ系）の挙動は変えない。 */
'use strict';

const online = {
    active: false, role: null, mySide: 0, code: null, ws: null,
    name: '', peerName: '', status: 'idle', notice: '',
    chat: [], rematchMine: false, rematchPeer: false,
    seq: 0, lastSeq: -1, ruleMode: 'official',
    hostSetup: null, guestSetup: null, savedConfig: null,
    disconnectWin: false, ended: false, pingTimer: null,
    broadcastTimer: null, intentQueue: Promise.resolve(),
    selectKey: null, barEl: null, reconnectToken: null, reconnectTimer: null,
    handshakeTimer: null, reconnectDeadline: 0, reconnectAttempts: 0,
    reconnecting: false, connectedOnce: false, peerOffline: false
};

function onlineIsActive() { return online.active }
function onlineMySide() { return online.mySide }
function onlineApiBase() { return String(window.TCG_CONFIG?.apiBaseUrl || '').replace(/\/$/, '') }
function onlineWsUrl(code) {
    const base = onlineApiBase();
    return base.replace(/^http/, 'ws') + '/api/online/rooms/' + encodeURIComponent(code) + '/ws';
}
function onlineSetNotice(text) { online.notice = text || ''; onlineUpdateBar(); if (!game) render(); }

function onlineOwnSetup() {
    const casual = config.ruleMode === 'casual';
    const picks = (casual ? (config.casualPicks?.[0] || config.picks[0].slice(0, 3)) : config.picks[0]).slice();
    const customCards = picks
        .map(id => HERO_MAP[id])
        .filter(c => c && (c.userAdded || c.publicApproved))
        .map(c => JSON.parse(JSON.stringify(c)));
    return {
        picks,
        deck: validateDeckArray(deckSlots[0]) ? deckSlots[0].slice() : null,
        momoBuild: cleanMomoBuild(config.momoBuilds?.[0]),
        customCards
    };
}

/* 相手の追加カードを一時的にカードDBへ取り込む。ID衝突（同IDで内容違い）は拒否。 */
function onlineMergeCustomCards(cards) {
    if (!Array.isArray(cards)) return '追加カード情報が不正です';
    if (cards.length > 6) return '追加カードが多すぎます';
    for (const c of cards) {
        if (!c || !Number.isInteger(c.id) || c.id < 1 || c.id > 99999 || typeof c.name !== 'string' || !c.name.trim() || c.name.length > 90) return '追加カード情報が不正です';
        for (const k of ['hp', 'attack', 'defense', 'speed']) if (!Number.isInteger(c[k]) || c[k] < 0 || c[k] > 9999 || (k === 'hp' && c[k] === 0)) return '追加カード情報が不正です';
        if (!Array.isArray(c.skills) || c.skills.length > 12) return '追加カード情報が不正です';
        const existing = HERO_MAP[c.id];
        if (existing) {
            const strip = x => {
                const y = { ...x }; delete y.userAdded; delete y.publicApproved;
                const ordered = v => Array.isArray(v) ? v.map(ordered)
                    : v && typeof v === 'object'
                        ? Object.fromEntries(Object.keys(v).sort().map(k => [k, ordered(v[k])])) : v;
                return JSON.stringify(ordered(y));
            };
            if (strip(existing) !== strip(c)) return `カードNo.${c.id}が相手と食い違っています（同じ番号で内容が違うカードがあります）`;
        }
    }
    for (const c of cards) {
        if (!HERO_MAP[c.id]) {
            const card = { ...JSON.parse(JSON.stringify(c)), userAdded: true };
            CARD_DATA.push(card);
            HERO_MAP[c.id] = card;
        }
    }
    CARD_DATA.sort((a, b) => a.id - b.id);
    return null;
}

function onlineValidateSetup(setup, ruleMode) {
    if (!setup || typeof setup !== 'object') return '編成情報が不正です';
    const size = ruleMode === 'casual' ? 3 : 6;
    if (!Array.isArray(setup.picks) || setup.picks.length !== size || new Set(setup.picks).size !== size ||
        !setup.picks.every(id => Number.isSafeInteger(id) && id > 0)) return `編成は${size}人で送ってください`;
    if (setup.picks.some(id => isChallengeOnlyCardId(id))) return '1100番台以降のキャラクターはオンライン対戦では使用できません';
    if (setup.deck !== null && setup.deck !== undefined && !validateDeckArray(setup.deck)) return 'デッキが不正です（60枚の有効なデッキが必要です）';
    const mergeError = onlineMergeCustomCards(setup.customCards || []);
    if (mergeError) return mergeError;
    if (setup.picks.some(id => !HERO_MAP[id])) return '編成に不明なキャラクターが含まれています';
    return null;
}

function onlineSend(obj) {
    if (online.ws && online.ws.readyState === WebSocket.OPEN) {
        try { online.ws.send(JSON.stringify(obj)) } catch (e) { /* 切断処理はclose側 */ }
    }
}

async function onlineCreateRoom() {
    if (online.active || online.status === 'connecting') return;
    const name = (document.querySelector('#onlineName')?.value || '').trim() || accountUser?.username || 'ホスト';
    online.name = name.slice(0, 20);
    online.status = 'connecting'; online.notice = '部屋を作成しています…'; render();
    try {
        const res = await fetch(onlineApiBase() + '/api/online/rooms', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ruleMode: config.ruleMode === 'casual' ? 'casual' : 'official' })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw Error(data.error || '部屋を作成できませんでした');
        online.role = 'host'; online.mySide = 0; online.code = data.code;
        online.ruleMode = data.ruleMode;
        online.hostSetup = onlineOwnSetup();
        onlineConnect({ token: data.hostToken });
    } catch (e) {
        online.status = 'error';
        online.notice = '部屋を作成できませんでした：' + e.message + '（サーバー側のオンライン対戦設定が未反映の可能性があります）';
        render();
    }
}

function onlineJoinRoom() {
    if (online.active || online.status === 'connecting') return;
    const code = (document.querySelector('#onlineCode')?.value || '').trim().toUpperCase();
    const name = (document.querySelector('#onlineName')?.value || '').trim() || accountUser?.username || 'ゲスト';
    if (!/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/.test(code)) {
        online.status = 'error'; online.notice = '部屋コードは6文字で入力してください'; render(); return;
    }
    online.name = name.slice(0, 20);
    online.role = 'guest'; online.mySide = 1; online.code = code;
    online.status = 'connecting'; online.notice = '部屋に参加しています…'; render();
    onlineConnect({});
}

function onlineConnect(helloExtra) {
    online.active = true; online.ended = false; online.disconnectWin = false;
    online.chat = []; online.rematchMine = false; online.rematchPeer = false;
    online.seq = 0; online.lastSeq = -1; online.selectKey = null;
    online.reconnectToken = helloExtra?.token || null;
    online.reconnecting = false; online.connectedOnce = false; online.peerOffline = false;
    online.reconnectAttempts = 0; online.reconnectDeadline = 0;
    onlineOpenSocket();
}

function onlineOpenSocket() {
    const ws = new WebSocket(onlineWsUrl(online.code));
    online.ws = ws;
    ws.addEventListener('open', () => {
        if (online.ws !== ws) return;
        onlineSend({ type: 'hello', role: online.role, name: online.name, token: online.reconnectToken });
        online.pingTimer = setInterval(() => onlineSend({ type: 'ping' }), 30000);
    });
    ws.addEventListener('message', ev => {
        if (online.ws !== ws) return;
        let msg; try { msg = JSON.parse(ev.data) } catch (e) { return }
        onlineOnMessage(msg);
    });
    ws.addEventListener('close', () => {
        if (online.ws !== ws) return;
        if (online.pingTimer) clearInterval(online.pingTimer);
        if (online.handshakeTimer) clearTimeout(online.handshakeTimer);
        if (online.active && !online.ended) {
            if (online.connectedOnce && online.reconnectToken) onlineScheduleReconnect();
            else onlineOnDisconnect('接続が切れました');
        }
    });
    ws.addEventListener('error', () => {
        if (online.ws !== ws) return;
        if (online.reconnecting) return; // close で再試行する
        if (online.status === 'connecting') {
            online.status = 'error';
            online.notice = '接続できませんでした。部屋コードとサーバー設定を確認してください';
            online.active = false;
            render();
        }
    });
    online.handshakeTimer = setTimeout(() => {
        if (online.ws === ws && (!online.connectedOnce || online.reconnecting)) {
            try { ws.close() } catch (_) {}
        }
    }, 8000);
}

function onlineScheduleReconnect() {
    if (!online.active || online.ended || online.reconnectTimer) return;
    if (!online.reconnecting) {
        online.reconnecting = true;
        online.reconnectDeadline = Date.now() + 55000;
        online.reconnectAttempts = 0;
    }
    if (Date.now() >= online.reconnectDeadline) {
        online.reconnecting = false;
        onlineOnDisconnect('再接続できませんでした');
        if (online.ws) try { online.ws.close() } catch (_) {}
        return;
    }
    online.status = 'reconnecting';
    online.notice = '接続が切れました。再接続しています…';
    const delay = Math.min(1000 * 2 ** Math.min(online.reconnectAttempts++, 3), 8000,
        Math.max(0, online.reconnectDeadline - Date.now()));
    online.reconnectTimer = setTimeout(() => {
        online.reconnectTimer = null;
        if (!online.active || !online.reconnecting) return;
        if (Date.now() >= online.reconnectDeadline) onlineScheduleReconnect();
        else onlineOpenSocket();
    }, delay);
    render();
}

function onlineOnMessage(msg) {
    switch (msg.type) {
        case 'room': {
            if (msg.guestToken) online.reconnectToken = msg.guestToken;
            if (online.handshakeTimer) clearTimeout(online.handshakeTimer);
            const resumed = online.reconnecting || msg.reconnecting;
            online.connectedOnce = true; online.reconnecting = false;
            online.peerOffline = !!msg.peerOffline;
            online.reconnectAttempts = 0; online.reconnectDeadline = 0;
            online.ruleMode = msg.ruleMode === 'casual' ? 'casual' : 'official';
            if (resumed) {
                online.status = game ? 'battle' : 'waiting';
                online.notice = online.peerOffline ? '相手の再接続を待っています…' : '再接続しました';
                if (online.role === 'host' && game) onlineBroadcastState();
                if (online.role === 'guest' && !game && online.guestSetup && !online.peerOffline)
                    onlineSend({ type: 'setup', setup: online.guestSetup });
                render(); return;
            }
            if (online.role === 'host') {
                online.status = 'waiting';
                online.notice = `部屋コード ${online.code} を相手に伝えてください。参加を待っています…`;
                render();
            } else {
                online.peerName = msg.hostName || 'ホスト';
                // ホストのルールに合わせて自分の編成を送る
                const prevRule = config.ruleMode;
                config.ruleMode = online.ruleMode;
                const setup = onlineOwnSetup();
                config.ruleMode = prevRule;
                online.guestSetup = setup;
                online.status = 'setup';
                online.notice = '編成を送信しました。対戦開始を待っています…';
                onlineSend({ type: 'setup', setup });
                render();
            }
            return;
        }
        case 'peerJoined': {
            online.peerName = msg.name || 'ゲスト';
            online.notice = `${online.peerName} が参加しました。編成の受信を待っています…`;
            // ホスト編成内のカスタムカードをゲスト側でも表示・参照できるよう先に渡す
            if (online.hostSetup) onlineSend({ type: 'hostSetup', setup: online.hostSetup });
            onlineUpdateBar(); if (!game) render();
            return;
        }
        case 'peerDisconnected': {
            online.peerOffline = true;
            online.notice = '相手の再接続を待っています…';
            render(); return;
        }
        case 'peerReconnected': {
            online.peerOffline = false;
            online.peerName = msg.name || online.peerName;
            online.notice = '相手が再接続しました';
            if (online.role === 'host') {
                if (online.hostSetup) onlineSend({ type: 'hostSetup', setup: online.hostSetup });
                if (game) onlineBroadcastState();
            } else if (!game && online.guestSetup) {
                onlineSend({ type: 'setup', setup: online.guestSetup });
            }
            render(); return;
        }
        case 'hostSetup': { // ゲストがホスト編成（カスタムカード含む）を受信
            if (online.role !== 'guest') return;
            const error = onlineValidateSetup(msg.setup, online.ruleMode);
            if (error) {
                online.notice = '相手の編成を受け付けられませんでした：' + error;
                onlineLeave(false);
                render();
                return;
            }
            online.hostSetup = msg.setup;
            return;
        }
        case 'setup': { // ホストがゲスト編成を受信
            if (online.role !== 'host') return;
            const error = onlineValidateSetup(msg.setup, online.ruleMode);
            if (error) {
                onlineSend({ type: 'setupError', message: error });
                online.notice = '相手の編成を受け付けられませんでした：' + error;
                onlineUpdateBar(); if (!game) render();
                return;
            }
            online.guestSetup = msg.setup;
            if (game) {
                if (online.hostSetup) onlineSend({ type: 'hostSetup', setup: online.hostSetup });
                onlineBroadcastState();
                return;
            }
            onlineStartBattle();
            return;
        }
        case 'setupError': {
            online.status = 'error';
            online.notice = '編成が受け付けられませんでした：' + (msg.message || '') + ' 編成を直してから、もう一度参加してください';
            onlineLeave(false);
            render();
            return;
        }
        case 'notice': {
            online.notice = String(msg.message || '');
            onlineUpdateBar(); render();
            return;
        }
        case 'state': {
            if (online.role !== 'guest') return;
            onlineApplyState(msg);
            return;
        }
        case 'intent': {
            if (online.role !== 'host') return;
            online.intentQueue = online.intentQueue.then(() => onlineApplyIntent(msg)).catch(e => console.error(e));
            return;
        }
        case 'chat': {
            online.chat.push({ name: online.peerName || '相手', text: String(msg.text || '').slice(0, 200) });
            if (online.chat.length > 50) online.chat.shift();
            onlineUpdateBar();
            return;
        }
        case 'rematch': {
            online.rematchPeer = true;
            online.notice = '相手が再戦を希望しています';
            onlineUpdateBar(); render();
            onlineMaybeRematch();
            return;
        }
        case 'peerLeft': {
            onlineOnDisconnect('相手が退出しました');
            return;
        }
        case 'error': {
            if (online.reconnecting) {
                online.reconnecting = false;
                if (online.handshakeTimer) clearTimeout(online.handshakeTimer);
                onlineOnDisconnect(msg.message || '再接続できませんでした');
                if (online.ws) try { online.ws.close() } catch (e) {}
                return;
            }
            online.status = 'error';
            online.notice = msg.message || 'エラーが発生しました';
            online.active = false;
            if (online.ws) try { online.ws.close() } catch (e) { }
            render();
            return;
        }
        case 'pong': return;
    }
}

/* オンライン対戦で上書きする設定を、退出時に戻せるよう対戦開始前に保存する（ホスト・ゲスト共通） */
function onlineSaveConfig() {
    if (online.savedConfig) return;
    online.savedConfig = {
        mode: config.mode, ruleMode: config.ruleMode,
        picks1: config.picks[1].slice(), casualPicks1: (config.casualPicks?.[1] || []).slice(),
        deck1: deckSlots[1] ? deckSlots[1].slice() : null,
        momo1: cleanMomoBuild(config.momoBuilds?.[1])
    };
}

function onlineStartBattle() {
    // ホスト: 自分の編成（青）とゲスト編成（赤）で既存エンジンを開始する
    onlineSaveConfig();
    config.mode = 'online';
    config.ruleMode = online.ruleMode;
    if (online.ruleMode === 'casual') config.casualPicks[1] = online.guestSetup.picks.slice();
    else config.picks[1] = online.guestSetup.picks.slice();
    deckSlots[1] = online.guestSetup.deck ? online.guestSetup.deck.slice() : null;
    config.momoBuilds = [cleanMomoBuild(config.momoBuilds?.[0]), cleanMomoBuild(online.guestSetup.momoBuild)];
    online.status = 'battle'; online.ended = false;
    online.rematchMine = false; online.rematchPeer = false;
    plannedChoices = []; selected = null;
    startMatch();
    onlineBroadcastState();
    onlineUpdateBar();
}

function onlineMaybeRematch() {
    if (online.role === 'host' && online.rematchMine && online.rematchPeer && game?.phase === 'ended') {
        onlineStartBattle();
    }
}

function onlineRequestRematch() {
    if (!online.active || online.ended) return;
    online.rematchMine = true;
    onlineSend({ type: 'rematch', ready: true });
    online.notice = online.rematchPeer ? '再戦を開始します…' : '再戦を申し込みました。相手の返答を待っています…';
    onlineUpdateBar(); render();
    onlineMaybeRematch();
}

function onlineOnDisconnect(reason) {
    if (online.ended) return;
    online.ended = true;
    online.status = 'ended';
    if (game && game.phase !== 'ended') {
        online.disconnectWin = true;
        game.phase = 'ended';
        game.winner = online.mySide;
        log(`${reason}ため、${sideLabel(online.mySide)}の勝利として対戦を終了しました`);
        online.notice = `${reason}。あなたの勝利です`;
    } else {
        online.notice = reason;
    }
    onlineUpdateBar();
    render();
}

function onlineLeave(notify = true) {
    if (notify) onlineSend({ type: 'leave' });
    if (online.pingTimer) clearInterval(online.pingTimer);
    if (online.reconnectTimer) clearTimeout(online.reconnectTimer);
    if (online.handshakeTimer) clearTimeout(online.handshakeTimer);
    online.reconnectTimer = null; online.handshakeTimer = null;
    online.reconnectToken = null; online.reconnecting = false; online.connectedOnce = false; online.peerOffline = false;
    if (online.ws) try { online.ws.close() } catch (e) { }
    online.ws = null; online.active = false; online.role = null; online.code = null;
    online.status = 'idle'; online.ended = false; online.disconnectWin = false;
    online.rematchMine = false; online.rematchPeer = false;
    if (online.savedConfig) {
        config.mode = online.savedConfig.mode === 'online' ? 'ai' : online.savedConfig.mode;
        config.ruleMode = online.savedConfig.ruleMode;
        config.picks[1] = online.savedConfig.picks1;
        if (config.casualPicks) config.casualPicks[1] = online.savedConfig.casualPicks1;
        deckSlots[1] = online.savedConfig.deck1;
        config.momoBuilds = [cleanMomoBuild(config.momoBuilds?.[0]), online.savedConfig.momo1];
        online.savedConfig = null;
        saveConfig();
    } else if (config.mode === 'online') {
        config.mode = 'ai';
    }
    if (typeof syncCardDatabase === 'function') syncCardDatabase();
    game = null; selected = null; plannedChoices = []; passPending = false;
    config.view = 'battle';
    onlineRemoveBar();
    render();
}

/* ===== スナップショット秘匿（ホスト→ゲスト） ===== */
function onlineRedactState(source) {
    const g = JSON.parse(JSON.stringify(source));
    const viewer = 1; // ゲスト視点
    const foe = g.players[1 - viewer];
    foe.hand = foe.hand.map(() => '？');
    foe.deck = foe.deck.map(() => '？');
    if (g.phase === 'select' || g.phase === 'handoff') g.planned[1 - viewer] = [null, null, null];
    for (const key of ['supportPrompt', 'exceedPrompt', 'declarePrompt']) {
        const q = g[key];
        if (q && q.side !== viewer) {
            if ('cardName' in q) q.cardName = null;
            if ('discardName' in q) q.discardName = null;
            if ('targetUid' in q) q.targetUid = null;
            if ('cardSource' in q) q.cardSource = null;
            if ('selectedUid' in q) q.selectedUid = null;
            if ('selectedIndex' in q) q.selectedIndex = null;
            if ('choice' in q) q.choice = null;
        }
    }
    if (g.manualPending) {
        const actor = g.players.flatMap(p => p.team).find(h => h.uid === g.manualPending.actorUid);
        if (actor && actor.side !== viewer) {
            g.manualPending.variableCardName = null;
            g.manualPending.variableTargetUid = null;
            g.manualPending.variableDiscardName = null;
            g.manualPending.variableMode = null;
        }
    }
    for (const h of foe.team) delete h.sateMark;
    return g;
}

function onlineBroadcastState() {
    if (online.role !== 'host' || !online.active || !game) return;
    online.seq++;
    onlineSend({ type: 'state', seq: online.seq, waiting: !!waiting, game: onlineRedactState(game) });
}

function onlineAfterRender() {
    onlineUpdateBar();
    if (online.role !== 'host' || !online.active || !game) return;
    if (online.broadcastTimer) return;
    online.broadcastTimer = setTimeout(() => { online.broadcastTimer = null; onlineBroadcastState(); }, 50);
}

function onlineApplyState(msg) {
    if (!msg.game || typeof msg.seq !== 'number' || msg.seq <= online.lastSeq) return;
    online.lastSeq = msg.seq;
    const first = !game;
    // 自分の配置選択の下書きはスナップショットで消さない
    const selectKey = msg.game.phase === 'select' && msg.game.currentSelectSide === online.mySide
        ? msg.game.turn + ':' + msg.game.currentSelectSide : null;
    if (selectKey !== online.selectKey) { plannedChoices = []; online.selectKey = selectKey; }
    if (msg.game.phase !== 'acting' || msg.game.current?.side !== online.mySide) selected = null;
    const prevPhase = game?.phase;
    game = msg.game;
    waiting = !!msg.waiting;
    onlineSaveConfig(); // ホストのルール等で上書きする前に参加前の設定を保存（退出時に復元）
    config.mode = 'online';
    config.ruleMode = game.ruleMode;
    if (first) { config.view = 'battle'; online.status = 'battle'; online.notice = ''; }
    // 新しい対戦が始まったら（終了→非終了）再戦フラグを両方リセットする
    if (prevPhase === 'ended' && game.phase !== 'ended') { online.rematchMine = false; online.rematchPeer = false; online.notice = ''; }
    render();
}

/* ===== 操作意図 ===== */
const ONLINE_INTENT_ACTS = new Set([
    'confirmLineup', 'supportCard', 'supportDiscard', 'supportTarget', 'supportDeclare',
    'supportDeclareHimeNow', 'himeTrigger', 'supportSkip',
    'exceedCard', 'exceedTarget', 'exceedMode', 'exceedSkip',
    'declarePick', 'declareChoice', 'declareTarget', 'declareConfirm', 'declareSkip',
    'moveField', 'passAction', 'target', 'chooseNormal', 'chooseSkill', 'chooseAssist',
    'activateTrait', 'choiceSkill', 'autoChoice', 'allyChoiceToggle', 'allyChoiceConfirm',
    'copySkill', 'copySkillSkip', 'sacrifice', 'manualEffect', 'manualDone',
    'riyohoCard', 'riyohoDiscard', 'riyohoTarget', 'riyohoMode', 'riyohoApply', 'riyohoCancel',
    'openManualTools'
]);

function onlineActSubjectSide(act, dataset) {
    if (!game) return null;
    const actorSide = prompt => {
        const actor = prompt?.actorUid ? unitByUid(prompt.actorUid) : null;
        return actor ? ownerOf(actor) : null;
    };
    switch (act) {
        case 'confirmLineup': return game.currentSelectSide;
        case 'supportCard': case 'supportDiscard': case 'supportTarget': case 'supportDeclare':
        case 'supportDeclareHimeNow': case 'himeTrigger': case 'supportSkip':
            return game.supportPrompt?.side ?? null;
        case 'exceedCard': case 'exceedTarget': case 'exceedMode': case 'exceedSkip':
            return game.exceedPrompt?.side ?? null;
        case 'declarePick': case 'declareChoice': case 'declareTarget': case 'declareConfirm': case 'declareSkip':
            return game.declarePrompt?.side ?? null;
        case 'moveField': return Number(dataset?.side);
        case 'activateTrait': { const h = unitByUid(dataset?.uid); return h ? ownerOf(h) : null; }
        case 'choiceSkill': return actorSide(game.choiceSkillPrompt);
        case 'autoChoice': return actorSide(game.autoChoicePrompt);
        case 'allyChoiceToggle': case 'allyChoiceConfirm': return actorSide(game.allyChoicePrompt);
        case 'copySkill': case 'copySkillSkip': return actorSide(game.copySkillPrompt);
        case 'sacrifice': { const v = game.pendingSacrifice ? unitByUid(game.pendingSacrifice.victimUid) : null; return v ? ownerOf(v) : null; }
        case 'manualEffect': case 'manualDone':
        case 'riyohoCard': case 'riyohoDiscard': case 'riyohoTarget': case 'riyohoMode':
        case 'riyohoApply': case 'riyohoCancel':
            return actorSide(game.manualPending);
        default: return game.current?.side ?? null;
    }
}

function onlineLineupError(side, chosen) {
    const slots = normalizeFieldSlots(chosen), picked = slots.filter(Boolean);
    if (picked.length < 1 || new Set(picked).size !== picked.length) return '1〜3人を選択してください。';
    if (picked.some(uid => !alive(side).some(h => h.uid === uid))) return '選択に誤りがあります';
    const team = game.players[side].team;
    if (team.some(h => h.hp > 0 && h.exceedPenaltyTurn === game.turn && !picked.includes(h.uid)))
        return '超過機構の共通効果により、このターンは対象キャラクターを必ず出場させてください。';
    if (team.some(h => h.hp > 0 && ((h.mustFieldUntilTurn || 0) >= game.turn || (h.fieldLockUntilTurn || 0) >= game.turn) && !picked.includes(h.uid)))
        return '効果により、このターンは対象キャラクターを必ず出場させてください。';
    if (team.some(h => h.hp > 0 && (h.fieldBanUntilTurn || 0) >= game.turn && picked.includes(h.uid)))
        return '「フーセンガム」の効果により、そのキャラクターはフィールドに出られません。';
    return null;
}

async function onlineApplyIntent(msg) {
    if (!game || game.phase === 'ended' || online.ended) return;
    const act = msg.act;
    if (!ONLINE_INTENT_ACTS.has(act)) return;
    const dataset = (msg.dataset && typeof msg.dataset === 'object') ? msg.dataset : {};
    if (onlineActSubjectSide(act, dataset) !== 1) return; // ゲスト（赤）の操作だけ受け付ける
    if (act === 'confirmLineup') {
        const chosen = Array.isArray(msg.chosen) ? msg.chosen.slice(0, 3) : [];
        const error = onlineLineupError(1, chosen);
        if (error) onlineSend({ type: 'notice', message: error });
        else commitSelection(1, chosen);
        onlineBroadcastState();
        return;
    }
    if (act === 'target' && msg.req && game.current?.side === 1) {
        const actor = game.players[1].team.find(h => h.uid === game.current.uid);
        if (!actor) return;
        const kind = ['normal', 'skill', 'assist'].includes(msg.req.kind) ? msg.req.kind : null;
        if (!kind) return;
        const skillIndex = Number(msg.req.skill);
        const targetType = kind === 'normal' ? 'enemy'
            : kind === 'assist' ? targetOfAssist(String(msg.req.label || ''))
            : skillTargetType(actor, battleSkill(actor, skillIndex), skillIndex);
        selected = { kind, source: actor, side: 1, skill: skillIndex, targetType, label: String(msg.req.label || '') };
    }
    if (act === 'manualEffect' && msg.manual) {
        // 手動裁定の入力値はホスト画面のDOMではなく意図の値を使う
        applyManualChange(dataset.op, msg.manual.targetUid, msg.manual.amount);
        onlineBroadcastState();
        return;
    }
    await onlineOrigHandleAction({ dataset: { ...dataset, act } });
    onlineBroadcastState();
}

/* ゲスト側: 対象選択が要る操作はローカルで selected を作り、確定だけ送る */
function onlineGuestChoose(el) {
    const act = el.dataset.act;
    const actor = game?.current?.side === 1 ? game.players[1].team.find(h => h.uid === game.current.uid) : null;
    if (!actor || waiting) return true;
    let req = null;
    if (act === 'chooseNormal') req = { kind: 'normal', source: actor, side: 1, targetType: 'enemy', label: '通常攻撃' };
    else if (act === 'chooseSkill') {
        const i = Number(el.dataset.skill), sk = battleSkill(actor, i);
        if (!sk || !getPayment(1, sk, actor) || skillExhausted(actor, sk, i)) return true;
        req = { kind: 'skill', source: actor, side: 1, skill: i, targetType: skillTargetType(actor, sk, i), label: sk.name };
    } else if (act === 'chooseAssist') {
        req = { kind: 'assist', side: 1, label: el.dataset.name, targetType: targetOfAssist(el.dataset.name) };
    }
    if (!req) return false;
    const forced = req.targetType === 'none' || req.targetType === 'self' ||
        (req.source && req.source.doronuma && game.turn <= req.source.doronuma.untilTurn &&
            (req.kind === 'normal' || (req.kind === 'skill' && isAttackSkill(battleSkill(req.source, req.skill))))) ||
        ((req.kind === 'normal' || (req.kind === 'skill' && isAttackSkill(battleSkill(req.source, req.skill)))) &&
            (activeTaunts(1).length > 0 || (typeof activeKakaekomi === 'function' && activeKakaekomi(1))));
    if (forced) {
        onlineSend({ type: 'intent', act, dataset: { ...el.dataset } });
    } else {
        selected = req;
        render();
    }
    return true;
}

/* ===== 画面部品 ===== */
function onlinePromptGate(ownerSide, label) {
    if (!online.active || ownerSide === online.mySide) return '';
    return `<div class="veil high"><section class="modal online-wait-modal"><p class="eyebrow">ONLINE BATTLE</p><h2>${escapeHTML(label || '相手の操作を待っています')}</h2><p>${escapeHTML(online.peerName || '相手')} が操作中です。そのままお待ちください。</p></section></div>`;
}

function renderOnlinePanel() {
    const nameValue = escapeHTML(online.name || accountUser?.username || '');
    if (online.active) {
        return `<section class="panel online-panel"><div class="section-top"><div><p class="eyebrow">ONLINE BATTLE</p><h2>オンライン対戦</h2></div></div>
        <p>部屋コード <b class="online-code">${escapeHTML(online.code || '')}</b>（${online.role === 'host' ? 'ホスト・青' : 'ゲスト・赤'}）</p>
        <p class="muted">${escapeHTML(online.notice || '')}</p>
        <div class="online-actions"><button type="button" class="line-btn" data-act="onlineLeave">部屋を出る</button></div></section>`;
    }
    return `<section class="panel online-panel"><div class="section-top"><div><p class="eyebrow">ONLINE BATTLE</p><h2>オンライン対戦</h2></div></div>
    <p class="muted">部屋を作ってコードを相手に伝えるか、相手のコードを入力して参加してください。編成は左の青チーム設定（デッキは青チーム用）が使われます。アカウントは不要です。</p>
    <label class="field-label">表示名</label>
    <input id="onlineName" class="online-input" maxlength="20" value="${nameValue}" placeholder="表示名">
    <div class="online-actions"><button type="button" class="primary-btn" data-act="onlineCreate">部屋を作る</button></div>
    <label class="field-label">部屋コード</label>
    <input id="onlineCode" class="online-input online-code-input" maxlength="6" placeholder="ABC234" autocapitalize="characters">
    <div class="online-actions"><button type="button" class="primary-btn" data-act="onlineJoin">コードで参加する</button></div>
    ${online.notice ? `<p class="notice" role="status">${escapeHTML(online.notice)}</p>` : ''}
    </section>`;
}

function onlineEnsureBar() {
    if (online.barEl && document.body.contains(online.barEl)) return online.barEl;
    const bar = document.createElement('section');
    bar.className = 'online-bar';
    bar.innerHTML = `<div class="online-bar-head"><b class="online-bar-title"></b><span class="online-bar-status"></span>
      <button type="button" class="small-outline online-rematch" data-act="again" hidden>再戦を申し込む</button>
      <button type="button" class="small-outline" data-act="onlineLeave">部屋を出る</button></div>
      <div class="online-chat-log" aria-live="polite"></div>
      <div class="online-chat-row"><input class="online-chat-input" maxlength="200" placeholder="チャット（みぬき等の回答にも使えます）">
      <button type="button" class="small-outline" data-act="onlineChatSend">送信</button></div>`;
    bar.querySelector('.online-chat-input').addEventListener('keydown', ev => {
        if (ev.key === 'Enter' && !ev.isComposing) { ev.preventDefault(); onlineSendChat(); }
    });
    online.barEl = bar;
    return bar;
}

function onlineRemoveBar() {
    if (online.barEl) { online.barEl.remove(); online.barEl = null; }
}

function onlineUpdateBar() {
    if (!online.active) { onlineRemoveBar(); return; }
    const main = document.querySelector('main.main-content');
    if (!main) return;
    const bar = onlineEnsureBar();
    if (bar.parentElement !== main) main.prepend(bar);
    bar.querySelector('.online-bar-title').textContent =
        `オンライン対戦 ${online.code || ''}｜あなた：${online.role === 'host' ? '青（ホスト）' : '赤（ゲスト）'}${online.peerName ? '／相手：' + online.peerName : ''}`;
    bar.querySelector('.online-bar-status').textContent = online.notice || '';
    const rematchBtn = bar.querySelector('.online-rematch');
    const canRematch = game?.phase === 'ended' && !online.ended;
    rematchBtn.hidden = !canRematch;
    rematchBtn.disabled = online.rematchMine;
    rematchBtn.textContent = online.rematchMine ? '再戦申込済み' : '再戦を申し込む';
    const logEl = bar.querySelector('.online-chat-log');
    logEl.innerHTML = online.chat.slice(-20).map(m =>
        `<p><b>${escapeHTML(m.name)}</b> ${escapeHTML(m.text)}</p>`).join('');
    logEl.scrollTop = logEl.scrollHeight;
}

function onlineSendChat() {
    const input = online.barEl?.querySelector('.online-chat-input');
    const text = (input?.value || '').trim().slice(0, 200);
    if (!text || !online.active) return;
    input.value = '';
    online.chat.push({ name: online.name || 'あなた', text });
    if (online.chat.length > 50) online.chat.shift();
    onlineSend({ type: 'chat', text });
    onlineUpdateBar();
}

/* ===== 既存関数への割り込み ===== */
const onlineOrigHandleAction = handleAction;
handleAction = async function (el) {
    const act = el?.dataset?.act;
    if (act === 'onlineCreate') { await onlineCreateRoom(); return; }
    if (act === 'onlineJoin') { onlineJoinRoom(); return; }
    if (act === 'onlineLeave') { onlineLeave(true); return; }
    if (act === 'onlineChatSend') { onlineSendChat(); return; }
    if (online.active && (online.reconnecting || online.peerOffline) && act !== 'mode') return;
    if (online.active && act === 'mode' && el.dataset.val !== 'online') {
        if (!confirm('オンライン対戦の部屋を出ますか？')) return;
        onlineLeave(true);
        return onlineOrigHandleAction(el);
    }
    if (online.active && game) {
        if (act === 'again') { onlineRequestRematch(); return; }
        if (act === 'new') {
            if (!confirm('部屋を出て新規対戦に戻りますか？（対戦は終了します）')) return;
            onlineLeave(true);
            return;
        }
        if (online.role === 'guest' && ONLINE_INTENT_ACTS.has(act)) {
            if (act === 'chooseNormal' || act === 'chooseSkill' || act === 'chooseAssist') {
                onlineGuestChoose(el);
                return;
            }
            if (act === 'target') {
                if (!selected || waiting) return;
                onlineSend({
                    type: 'intent', act, dataset: { ...el.dataset },
                    req: { kind: selected.kind, skill: selected.skill ?? null, label: selected.label }
                });
                selected = null;
                render();
                return;
            }
            if (onlineActSubjectSide(act, el.dataset) !== 1) return;
            if (act === 'confirmLineup') {
                const error = onlineLineupError(1, plannedChoices.slice());
                if (error) { alert(error); return; }
            }
            const intent = { type: 'intent', act, dataset: { ...el.dataset } };
            if (act === 'confirmLineup') intent.chosen = plannedChoices.slice();
            if (act === 'manualEffect') {
                intent.manual = {
                    targetUid: document.querySelector('#manualTarget')?.value || null,
                    amount: document.querySelector('#manualAmount')?.value || null
                };
            }
            onlineSend(intent);
            if (act === 'confirmLineup') plannedChoices = [];
            return;
        }
        if (online.role === 'host' && ONLINE_INTENT_ACTS.has(act)) {
            if (onlineActSubjectSide(act, el.dataset) !== 0) return; // 相手の操作は意図経由のみ
        }
    }
    return onlineOrigHandleAction(el);
};

const onlineOrigRender = render;
render = function () {
    onlineOrigRender();
    onlineAfterRender();
};
