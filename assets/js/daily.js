// デイリーミッション（2026-12-15）
// 日本時間の日付シードで全プレイヤー共通の3件を生成する。報酬は称号・記録のみ。
// 進捗は青チーム視点（2P対戦は青側のみ）。保存は localStorage + 既存
// challenge-progress API（challengeId='daily'、Worker変更なし）。
const DAILY_STORAGE_KEY = 'tcg_daily_v1';
const DAILY_FORMATION_LABELS = { mag: '磁気', counter: '反撃', spread: '拡散', status: '状態異常', burn: '燃焼', combo: '連撃' };
const DAILY_TITLES_TOTAL = [
  { need: 1, name: '初めてのデイリー' }, { need: 10, name: '日課の始まり' },
  { need: 30, name: '継続は力なり' }, { need: 100, name: 'デイリーマスター' },
  { need: 300, name: '皆勤の証' }
];
const DAILY_TITLES_STREAK = [
  { need: 3, name: '三日坊主卒業' }, { need: 7, name: '一週間皆勤' }, { need: 30, name: '一ヶ月皆勤' }
];
let dailyDateOverride = null; // E2E用（通常はnull）

function dailyToday() {
  if (dailyDateOverride) return dailyDateOverride;
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  } catch (_) {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
}
function dailyShiftDate(dateStr, days) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}
function dailySeededRng(seedText) {
  let h = 2166136261;
  for (let i = 0; i < seedText.length; i++) h = Math.imul(h ^ seedText.charCodeAt(i), 16777619);
  let a = h >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ミッション定義。progress(summary) がその対戦で進んだ量を返す。
// summary: { win, turn, support, exceed, kills, allyDeaths, teamIds, challengeId, formation }
const DAILY_POOL_LIGHT = [
  { type: 'win1', label: '対戦に1回勝利する', goal: 1, progress: s => (s.win ? 1 : 0) },
  { type: 'play2', label: '対戦を2回終える（勝敗不問）', goal: 2, progress: () => 1 },
  { type: 'support2', label: '補助カードを合計2回使用する', goal: 2, progress: s => s.support },
  { type: 'exceed1', label: '超過機構を1回発動する', goal: 1, progress: s => s.exceed },
  { type: 'kills6', label: '敵を合計6体倒す', goal: 6, progress: s => s.kills }
];
const DAILY_POOL_MEDIUM = [
  { type: 'win2', label: '対戦に2回勝利する', goal: 2, progress: s => (s.win ? 1 : 0) },
  { type: 'fastWin', label: '8ターン以内に勝利する', goal: 1, progress: s => (s.win && s.turn <= 8 ? 1 : 0) },
  { type: 'flawlessWin', label: '味方が誰も倒されずに勝利する', goal: 1, progress: s => (s.win && s.allyDeaths === 0 ? 1 : 0) },
  { type: 'support4', label: '補助カードを合計4回使用する', goal: 4, progress: s => s.support },
  { type: 'exceedWin', label: '超過機構を発動して勝利する', goal: 1, progress: s => (s.win && s.exceed >= 1 ? 1 : 0) },
  { type: 'kills12', label: '敵を合計12体倒す', goal: 12, progress: s => s.kills },
  {
    type: 'charWin', goal: 1, needsChar: true,
    label: m => `「${HERO_MAP[m.charId]?.name || `No.${m.charId}`}」（No.${m.charId}）を編成に入れて勝利する`,
    progress: (s, m) => (s.win && s.teamIds.includes(m.charId) ? 1 : 0)
  }
];
const DAILY_POOL_CHALLENGE = [
  { type: 'challengeWin', label: 'チャレンジ・塔で1回勝利する', goal: 1, progress: s => (s.challengeId && s.win ? 1 : 0) },
  {
    type: 'formationWin', goal: 1, needsFormation: true,
    label: m => `チャレンジ・塔で「${DAILY_FORMATION_LABELS[m.formation]}編成」に勝利する`,
    progress: s => 0, // 下の progressWithMission で判定する
    progressWithMission: (s, m) => (s.challengeId && s.win && (s.formation === m.formation || (Array.isArray(s.formations) && s.formations.includes(m.formation))) ? 1 : 0)
  },
  { type: 'challengeFastWin', label: 'チャレンジ・塔で12ターン以内に勝利する', goal: 1, progress: s => (s.challengeId && s.win && s.turn <= 12 ? 1 : 0) },
  { type: 'challengeFlawlessWin', label: 'チャレンジ・塔で味方が誰も倒されずに勝利する', goal: 1, progress: s => (s.challengeId && s.win && s.allyDeaths === 0 ? 1 : 0) }
];

function dailyMissionsFor(dateStr) {
  const rng = dailySeededRng('daily:' + dateStr);
  const pick = pool => pool[Math.floor(rng() * pool.length)];
  const defs = [pick(DAILY_POOL_LIGHT), pick(DAILY_POOL_MEDIUM), pick(DAILY_POOL_CHALLENGE)];
  return defs.map((def, slot) => {
    const mission = { slot, type: def.type, goal: def.goal, def };
    if (def.needsChar) mission.charId = 1 + Math.floor(rng() * 101);
    if (def.needsFormation) mission.formation = Object.keys(DAILY_FORMATION_LABELS)[Math.floor(rng() * 6)];
    mission.id = `${slot}:${def.type}${mission.charId ? ':' + mission.charId : ''}${mission.formation ? ':' + mission.formation : ''}`;
    mission.label = typeof def.label === 'function' ? def.label(mission) : def.label;
    return mission;
  });
}

function cleanDailyState(raw) {
  const num = v => (Number.isSafeInteger(v) && v >= 0 ? v : 0);
  const state = {
    date: typeof raw?.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.date) ? raw.date : null,
    progress: {}, done: {},
    totalDone: num(raw?.totalDone), streak: num(raw?.streak), bestStreak: num(raw?.bestStreak),
    allClearDays: num(raw?.allClearDays),
    lastDoneDate: typeof raw?.lastDoneDate === 'string' ? raw.lastDoneDate : null,
    lastAllClearDate: typeof raw?.lastAllClearDate === 'string' ? raw.lastAllClearDate : null
  };
  if (raw?.progress && typeof raw.progress === 'object') {
    for (const [k, v] of Object.entries(raw.progress)) if (typeof k === 'string' && k.length <= 60) state.progress[k] = num(v);
  }
  if (raw?.done && typeof raw.done === 'object') {
    for (const [k, v] of Object.entries(raw.done)) if (typeof k === 'string' && k.length <= 60 && v === true) state.done[k] = true;
  }
  return state;
}
function writeDailyStateLocal(state) {
  try { localStorage.setItem(DAILY_STORAGE_KEY, JSON.stringify(state)) } catch (_) { }
}
function ensureDailyState() {
  let state;
  try { state = cleanDailyState(JSON.parse(localStorage.getItem(DAILY_STORAGE_KEY) || 'null')) }
  catch (_) { state = cleanDailyState(null) }
  const today = dailyToday();
  if (state.date !== today) {
    // 日付が変わったら今日の進捗だけリセット（記録・称号は保持）。
    state.date = today;
    state.progress = {};
    state.done = {};
    writeDailyStateLocal(state);
  }
  return state;
}
function saveDailyState(state) {
  writeDailyStateLocal(state);
  queueDailyCloudSave(state);
}
function dailyEarnedTitles(state) {
  return [
    ...DAILY_TITLES_TOTAL.filter(t => state.totalDone >= t.need).map(t => ({ ...t, kind: '累計達成' })),
    ...DAILY_TITLES_STREAK.filter(t => state.bestStreak >= t.need).map(t => ({ ...t, kind: '連続達成' }))
  ];
}

// バトル終了時に engine.finish() から呼ばれる。結果画面表示用に
// game.dailyResult へ進捗・新規達成・新規称号を入れる。
function dailyOnBattleEnd(winner) {
  if (!game || game.dailyRecorded) return;
  game.dailyRecorded = true;
  const summary = {
    win: winner === 0,
    turn: game.turn,
    support: Number(game.dailyStats?.support?.[0] || 0),
    exceed: (game.exceedUsedTargets?.[0] || []).length,
    kills: game.players[1].team.filter(h => h.hp <= 0).length,
    allyDeaths: game.players[0].team.filter(h => h.hp <= 0).length,
    teamIds: game.players[0].team.map(h => h.id),
    challengeId: game.challenge?.id || null,
    formation: game.challenge?.formation || null,
    formations: Array.isArray(game.challenge?.formations) ? game.challenge.formations.slice() : null
  };
  const state = ensureDailyState();
  const titlesBefore = new Set(dailyEarnedTitles(state).map(t => t.name));
  const missions = dailyMissionsFor(state.date);
  const advanced = [], newlyDone = [];
  for (const mission of missions) {
    if (state.done[mission.id]) continue;
    const gain = mission.def.progressWithMission
      ? mission.def.progressWithMission(summary, mission)
      : mission.def.progress(summary, mission);
    if (!gain) continue;
    const before = state.progress[mission.id] || 0;
    const after = Math.min(mission.goal, before + gain);
    if (after === before) continue;
    state.progress[mission.id] = after;
    advanced.push({ label: mission.label, progress: after, goal: mission.goal });
    if (after >= mission.goal) {
      state.done[mission.id] = true;
      state.totalDone += 1;
      newlyDone.push(mission.label);
      if (state.lastDoneDate !== state.date) {
        state.streak = state.lastDoneDate === dailyShiftDate(state.date, -1) ? state.streak + 1 : 1;
        state.bestStreak = Math.max(state.bestStreak, state.streak);
        state.lastDoneDate = state.date;
      }
    }
  }
  let allClear = false;
  if (missions.every(m => state.done[m.id]) && state.lastAllClearDate !== state.date) {
    state.allClearDays += 1;
    state.lastAllClearDate = state.date;
    allClear = true;
  }
  const newTitles = dailyEarnedTitles(state).filter(t => !titlesBefore.has(t.name)).map(t => t.name);
  saveDailyState(state);
  game.dailyResult = { date: state.date, advanced, newlyDone, newTitles, allClear };
}

// --- クラウド同期（既存 challenge-progress API を challengeId='daily' で利用） ---
let dailyCloudRevision = null, dailyCloudReady = false, dailyCloudQueue = Promise.resolve();
function dailyMergeStates(a, b) {
  // 累計達成数が多い方を土台にし、同日なら進捗・達成をマージする。
  const [base, other] = a.totalDone >= b.totalDone ? [a, b] : [b, a];
  const merged = cleanDailyState(JSON.parse(JSON.stringify(base)));
  merged.bestStreak = Math.max(a.bestStreak, b.bestStreak);
  merged.allClearDays = Math.max(a.allClearDays, b.allClearDays);
  if (a.date === b.date && a.date === merged.date) {
    for (const [k, v] of Object.entries(other.progress)) merged.progress[k] = Math.max(merged.progress[k] || 0, v);
    for (const k of Object.keys(other.done)) merged.done[k] = true;
    merged.totalDone = Math.max(a.totalDone, b.totalDone);
  }
  return merged;
}
async function syncDailyFromCloud() {
  if (!accountUser || typeof accountGetChallengeProgress !== 'function') return;
  dailyCloudReady = false;
  try {
    const remote = await accountGetChallengeProgress('daily');
    dailyCloudRevision = Number.isSafeInteger(remote.revision) ? remote.revision : 0;
    const local = ensureDailyState();
    if (remote.data && typeof remote.data === 'object') {
      const merged = dailyMergeStates(local, cleanDailyState(remote.data));
      writeDailyStateLocal(merged);
      if (JSON.stringify(merged) !== JSON.stringify(cleanDailyState(remote.data))) {
        const saved = await accountSaveChallengeProgress('daily', merged, dailyCloudRevision);
        dailyCloudRevision = saved.revision;
      }
    } else if (local.totalDone > 0) {
      const saved = await accountSaveChallengeProgress('daily', local, dailyCloudRevision);
      dailyCloudRevision = saved.revision;
    }
    dailyCloudReady = true;
  } catch (error) {
    dailyCloudReady = false;
    console.warn('デイリーミッション記録のクラウド取得に失敗しました。', error);
  }
}
function queueDailyCloudSave(state) {
  if (!accountUser || !dailyCloudReady || typeof accountSaveChallengeProgress !== 'function') return;
  const snapshot = cleanDailyState(JSON.parse(JSON.stringify(state)));
  dailyCloudQueue = dailyCloudQueue.then(async () => {
    try {
      if (dailyCloudRevision === null) {
        const current = await accountGetChallengeProgress('daily');
        dailyCloudRevision = current.revision || 0;
      }
      try {
        const saved = await accountSaveChallengeProgress('daily', snapshot, dailyCloudRevision);
        dailyCloudRevision = saved.revision;
      } catch (error) {
        if (error.status !== 409) throw error;
        const latest = await accountGetChallengeProgress('daily');
        dailyCloudRevision = latest.revision || 0;
        const merged = dailyMergeStates(snapshot, cleanDailyState(latest.data));
        writeDailyStateLocal(merged);
        const saved = await accountSaveChallengeProgress('daily', merged, dailyCloudRevision);
        dailyCloudRevision = saved.revision;
      }
    } catch (error) {
      console.warn('デイリーミッション記録のクラウド保存に失敗しました。', error);
    }
  });
}

// --- UI ---
function dailyRemainingCount() {
  const state = ensureDailyState();
  return dailyMissionsFor(state.date).filter(m => !state.done[m.id]).length;
}
function renderDaily() {
  const state = ensureDailyState();
  const missions = dailyMissionsFor(state.date);
  const slotLabels = ['軽いミッション', '中ミッション', 'チャレンジ・塔ミッション'];
  const missionHtml = missions.map(m => {
    const progress = Math.min(m.goal, state.progress[m.id] || 0);
    const done = !!state.done[m.id];
    const pct = Math.round((progress / m.goal) * 100);
    return `<article class="daily-mission${done ? ' daily-mission-done' : ''}">
      <div class="daily-mission-top"><span class="daily-slot">${slotLabels[m.slot]}</span><span class="daily-status">${done ? '達成済み' : `${progress} / ${m.goal}`}</span></div>
      <p class="daily-mission-label">${escapeHTML(m.label)}</p>
      <div class="daily-progress" role="progressbar" aria-valuenow="${progress}" aria-valuemin="0" aria-valuemax="${m.goal}" aria-label="${escapeHTML(m.label)}の進捗"><span style="width:${pct}%"></span></div>
    </article>`;
  }).join('');
  const earned = dailyEarnedTitles(state);
  const titleRows = [
    ...DAILY_TITLES_TOTAL.map(t => ({ ...t, kind: '累計達成', unit: '件', current: state.totalDone })),
    ...DAILY_TITLES_STREAK.map(t => ({ ...t, kind: '連続達成', unit: '日', current: state.bestStreak }))
  ].map(t => {
    const got = t.current >= t.need;
    return `<li class="${got ? 'daily-title-got' : 'daily-title-locked'}"><span class="tower-title">称号「${escapeHTML(t.name)}」</span><span>${t.kind} ${t.need}${t.unit}（現在 ${t.current}${t.unit}）${got ? '・獲得済み' : ''}</span></li>`;
  }).join('');
  const allDone = missions.every(m => state.done[m.id]);
  return `<section class="pagehead"><p class="eyebrow">DAILY MISSIONS</p><h1>デイリーミッション <span>${escapeHTML(state.date)}</span></h1><p>日本時間の日付で決まる3件のミッションです。通常対戦・チャレンジ・無限塔・変異塔のすべてで進められます（青チーム視点、2P対戦は青側のみ）。報酬は称号と記録のみで、育成やバランスには影響しません。日付が変わると新しいミッションになります。</p></section>
  ${allDone ? '<div class="notice" role="status">今日のミッションは全達成です。また明日どうぞ。</div>' : ''}
  <section class="daily-mission-list">${missionHtml}</section>
  <section class="panel"><div class="section-top"><div><p class="eyebrow">RECORD</p><h2>記録</h2></div></div>
  <div class="daily-record-grid">
    <div><b>${state.totalDone}件</b><span>累計達成</span></div>
    <div><b>${state.streak}日</b><span>連続達成中</span></div>
    <div><b>${state.bestStreak}日</b><span>最長連続達成</span></div>
    <div><b>${state.allClearDays}日</b><span>全達成した日</span></div>
  </div>
  <p class="muted">獲得済み称号: ${earned.length ? earned.map(t => `「${escapeHTML(t.name)}」`).join('・') : 'まだありません'}。記録はこの端末に保存され、ログイン中はクラウドにも同期されます。</p>
  <ul class="daily-title-list">${titleRows}</ul></section>`;
}
function dailyResultHtml() {
  const r = game?.dailyResult;
  if (!r || (!r.advanced.length && !r.newTitles.length)) return '';
  const lines = r.advanced.map(a => {
    const done = r.newlyDone.includes(a.label);
    return `<li>${done ? '達成' : '進捗'}：${escapeHTML(a.label)}（${a.progress} / ${a.goal}）</li>`;
  }).join('');
  const titles = r.newTitles.map(t => `<li>称号「${escapeHTML(t)}」を獲得しました</li>`).join('');
  const allClear = r.allClear ? '<li>今日のデイリーミッション全達成！</li>' : '';
  return `<section class="daily-result"><h3>デイリーミッション</h3><ul>${lines}${allClear}${titles}</ul></section>`;
}
