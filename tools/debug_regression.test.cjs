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
