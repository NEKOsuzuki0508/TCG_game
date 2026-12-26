const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const js = path.join(__dirname, '..', 'assets', 'js');

function onlineContext(extra = {}) {
  const ctx = {
    handleAction() {}, render() {}, accountUser: null, config: { ruleMode: 'official' },
    document: { querySelector: () => null },
    window: { TCG_CONFIG: { apiBaseUrl: 'https://example.test' } },
    HERO_MAP: {}, CARD_DATA: [], ...extra
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(js, 'online.js'), 'utf8'), ctx);
  return ctx;
}

test('online cards compare independently of JSON property order', () => {
  const card = { id: 1036, name: 'test', hp: 10, attack: 1, defense: 1, speed: 1,
    skills: [{ name: 'skill', cost: 1, effect: { type: 'damage', value: 2 } }], userAdded: true };
  const ctx = onlineContext({ HERO_MAP: { 1036: card }, CARD_DATA: [card] });
  const reordered = { speed: 1, defense: 1, attack: 1, hp: 10, name: 'test', id: 1036,
    skills: [{ effect: { value: 2, type: 'damage' }, cost: 1, name: 'skill' }] };
  assert.equal(ctx.onlineMergeCustomCards([reordered]), null);
  assert.match(ctx.onlineMergeCustomCards([{ ...reordered, hp: 11 }]), /食い違/);
});

test('repeated room creation while connecting sends one request', async () => {
  let requests = 0;
  let finish;
  const ctx = onlineContext({ fetch: () => { requests++; return new Promise(r => { finish = r; }); } });
  const first = ctx.onlineCreateRoom();
  await ctx.onlineCreateRoom();
  assert.equal(requests, 1);
  finish({ ok: false, json: async () => ({ error: 'test' }) });
  await first;
});

test('online socket reconnects with the host token and resumes its room', () => {
  const sockets = [], timers = new Map();
  let timerId = 0;
  class FakeSocket {
    static OPEN = 1;
    constructor() { this.readyState = 0; this.listeners = {}; this.sent = []; sockets.push(this); }
    addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
    send(value) { this.sent.push(JSON.parse(value)); }
    emit(type, data) { for (const fn of this.listeners[type] || []) fn(data); }
    open() { this.readyState = 1; this.emit('open'); }
    close() { this.readyState = 3; this.emit('close'); }
  }
  const ctx = onlineContext({
    WebSocket: FakeSocket,
    game: null,
    config: { ruleMode: 'official', picks: [[], []], view: 'battle' },
    setTimeout: (fn, ms) => { const id = ++timerId; timers.set(id, { fn, ms }); return id; },
    clearTimeout: id => timers.delete(id),
    setInterval: () => 1, clearInterval: () => {}
  });
  const run = expression => vm.runInContext(expression, ctx);
  run("online.role = 'host'; online.code = 'ABC234'");
  ctx.onlineConnect({ token: 'host-token' });
  sockets[0].open();
  assert.equal(sockets[0].sent[0].token, 'host-token');
  sockets[0].emit('message', { data: JSON.stringify({ type: 'room', role: 'host', ruleMode: 'official' }) });
  sockets[0].close();
  assert.equal(run('online.reconnecting'), true);
  const retry = [...timers.values()].find(t => t.ms === 1000);
  assert.ok(retry);
  retry.fn();
  assert.equal(sockets.length, 2);
  sockets[1].open();
  assert.equal(sockets[1].sent[0].token, 'host-token');
  sockets[1].emit('message', { data: JSON.stringify({ type: 'room', role: 'host', ruleMode: 'official', reconnecting: true }) });
  assert.equal(run('online.reconnecting'), false);
  assert.equal(run('online.connectedOnce'), true);
});

test('expired admin session returns to login', async () => {
  const elements = Object.fromEntries(['#adminLogin','#login','#dashboard','#status','#loginStatus','#refresh','#logout','#pending']
    .map(k => [k, { hidden: false, addEventListener() {} }]));
  const storage = new Map([['tcg_admin_session_v1', 'expired']]);
  const ctx = {
    window: { TCG_CONFIG: { apiBaseUrl: 'https://example.test' } },
    document: { querySelector: k => elements[k] },
    sessionStorage: { getItem: k => storage.get(k), removeItem: k => storage.delete(k) },
    fetch: async () => ({ ok: false, status: 401, json: async () => ({ error: 'expired' }) })
  };
  vm.runInNewContext(fs.readFileSync(path.join(js, 'admin.js'), 'utf8'), ctx);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(elements['#login'].hidden, false);
  assert.equal(elements['#dashboard'].hidden, true);
  assert.equal(storage.has('tcg_admin_session_v1'), false);
});
