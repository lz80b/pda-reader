'use strict';
// Automated tests for readstate.js (v0.4, rid-based).
// Run from the repository root:  node --test test/readstate.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const RS = require('../readstate.js');

const KEY = RS.KEY;
// Small fixture: rid -> article (only the rids matter for read state).
const VALID = new Set([1, 2, 3, 4, 5, 6, 7]);

// In-memory localStorage stand-in.
function memStore(init = {}) {
  const m = new Map(Object.entries(init));
  return {
    getItem: k => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    raw: () => m.get(KEY),
    _map: m,
  };
}
const failingWrite = () => ({
  getItem: () => null,
  setItem: () => { throw Object.assign(new Error('quota'), { name: 'QuotaExceededError' }); },
});
const blockedStore = () => ({
  getItem: () => { throw Object.assign(new Error('denied'), { name: 'SecurityError' }); },
  setItem: () => { throw Object.assign(new Error('denied'), { name: 'SecurityError' }); },
});
const set = s => new Set(s);
const storedRids = st => [...JSON.parse(st.raw()).readRids];
const stored = list => JSON.stringify({ version: 1, readRids: list });

test('first save writes the incoming set and reports counts', () => {
  const st = memStore();
  const r = RS.saveMerge(st, set([1, 2]), VALID);
  assert.equal(r.ok, true);
  assert.deepEqual([r.before, r.incoming, r.added, r.after], [0, 2, 2, 2]);
  assert.deepEqual(storedRids(st), [1, 2]);
  assert.equal(JSON.parse(st.raw()).version, 1);
});

test('stored format uses the readRids key with sorted integers', () => {
  const st = memStore();
  RS.saveMerge(st, set([7, 2, 5]), VALID);
  assert.equal(st.raw(), '{"version":1,"readRids":[2,5,7]}');
});

test('merge keeps existing reads (OR), counts only new rids', () => {
  const st = memStore({ [KEY]: stored([1, 2]) });
  const r = RS.saveMerge(st, set([2, 3, 4]), VALID);
  assert.deepEqual([r.before, r.incoming, r.added, r.after], [2, 3, 2, 4]);
  assert.deepEqual(storedRids(st), [1, 2, 3, 4]);
});

test('idempotent: saving the same set twice changes nothing', () => {
  const st = memStore();
  RS.saveMerge(st, set([1, 3]), VALID);
  const first = st.raw();
  const r = RS.saveMerge(st, set([1, 3]), VALID);
  assert.equal(st.raw(), first);
  assert.equal(r.added, 0);
});

test('an older, smaller set never removes existing reads', () => {
  const st = memStore({ [KEY]: stored([1, 2, 3]) });
  RS.saveMerge(st, set([1]), VALID);
  assert.deepEqual(storedRids(st), [1, 2, 3]);
});

test('an empty incoming set succeeds and keeps existing reads', () => {
  const st = memStore({ [KEY]: stored([2]) });
  const r = RS.saveMerge(st, set([]), VALID);
  assert.equal(r.ok, true);
  assert.equal(r.added, 0);
  assert.deepEqual(storedRids(st), [2]);
});

test('unknown rids are rejected and nothing is written', () => {
  const st = memStore({ [KEY]: stored([1]) });
  const before = st.raw();
  const r = RS.saveMerge(st, set([1, 99]), VALID);
  assert.equal(r.ok, false);
  assert.deepEqual(r.unknown, [99]);
  assert.equal(st.raw(), before);
});

test('link parsing: valid link, duplicates removed', () => {
  const p = RS.parseAbsanHash('#v=1&action=merge-read&rid=1&rid=2&rid=1&rid=7', VALID);
  assert.equal(p.ok, true);
  assert.deepEqual([...p.rids].sort((a, b) => a - b), [1, 2, 7]);
  assert.equal(p.duplicates, 1);
});

test('link parsing: empty set link is valid', () => {
  const p = RS.parseAbsanHash('#v=1&action=merge-read', VALID);
  assert.equal(p.ok, true);
  assert.equal(p.rids.size, 0);
});

test('link parsing: unknown rid is reported, not treated as normal', () => {
  const p = RS.parseAbsanHash('#v=1&action=merge-read&rid=2&rid=40', VALID);
  assert.equal(p.ok, false);
  assert.deepEqual(p.unknown, [40]);
});

test('link parsing: malformed and unsupported inputs are rejected', () => {
  const bad = [
    '',
    '#',
    '#v=1&action=merge-read&broken',
    '#v=2&action=merge-read&rid=1',
    '#action=merge-read&rid=1',
    '#v=1&action=delete&rid=1',
    '#v=1&action=merge-read&rid=',
    '#v=1&action=merge-read&rid=1&extra=1',
    '#v=1&action=merge-read&rid=<script>',
    '#v=1&action=merge-read&rid=0',
    '#v=1&action=merge-read&rid=-1',
    '#v=1&action=merge-read&rid=01',
    '#v=1&action=merge-read&rid=1.5',
    '#v=1&action=merge-read&rid=1e3',
    '#v=1&action=merge-read&rid=9999999999',
    '#v=1&action=merge-read&id=alpha',
  ];
  for (const h of bad) assert.equal(RS.parseAbsanHash(h, VALID).ok, false, `should reject ${h}`);
});

test('link parsing: too many rids is rejected', () => {
  const many = Array.from({ length: RS.MAX_LINK_RIDS + 1 }, (_, i) => `rid=${i + 1}`).join('&');
  assert.equal(RS.parseAbsanHash('#v=1&action=merge-read&' + many, null).ok, false);
});

test('corrupt stored data is reported and never overwritten', () => {
  const st = memStore({ [KEY]: '{not json' });
  const before = st.raw();
  const r = RS.saveMerge(st, set([1]), VALID);
  assert.equal(r.ok, false);
  assert.equal(st.raw(), before);
  assert.equal(RS.readStored(st).ok, false);
});

test('unsupported stored version is reported', () => {
  const st = memStore({ [KEY]: JSON.stringify({ version: 2, readRids: [] }) });
  assert.equal(RS.readStored(st).ok, false);
  assert.equal(RS.saveMerge(st, set([1]), VALID).ok, false);
});

test('stored data with non-integer or zero rids is rejected', () => {
  for (const bad of [['1'], [0], [-3], [1.5], [null]]) {
    assert.equal(RS.parseStored(stored(bad)).ok, false, JSON.stringify(bad));
  }
  assert.equal(RS.parseStored(stored([1, 2])).ok, true);
});

test('write failure: reported, existing data untouched', () => {
  const st = failingWrite();
  const r = RS.saveMerge(st, set([1]), VALID);
  assert.equal(r.ok, false);
  assert.match(r.error, /保存に失敗/);
});

test('blocked storage (no access) never throws', () => {
  const st = blockedStore();
  assert.equal(RS.readStored(st).ok, false);
  assert.equal(RS.saveMerge(st, set([1]), VALID).ok, false);
  assert.equal(RS.readStored(null).ok, false);
});

test('read-back mismatch is reported as failure', () => {
  const st = memStore();
  st.getItem = () => stored([]);   // read-back differs from what was written
  const r = RS.saveMerge(st, set([1]), VALID);
  assert.equal(r.ok, false);
  assert.match(r.error, /読み戻して/);
});

test('all rids read: export link, then import into an empty browser', () => {
  const all = [...VALID];
  const link = '#v=1&action=merge-read' + all.map(r => `&rid=${r}`).join('');
  const parsed = RS.parseAbsanHash(link, VALID);
  assert.equal(parsed.ok, true);
  const st = memStore();
  const r = RS.saveMerge(st, parsed.rids, VALID);
  assert.equal(r.after, all.length);
  assert.deepEqual(storedRids(st), all.slice().sort((a, b) => a - b));
});

test('cross-device example: A,B,C in the session, B,D stored -> A,B,C,D (as rids 1..4)', () => {
  const v = set([1, 2, 3, 4]);
  const st = memStore({ [KEY]: stored([2, 4]) });   // B=2, D=4
  const r = RS.saveMerge(st, set([1, 2, 3]), v);     // A=1, B=2, C=3
  assert.deepEqual(storedRids(st), [1, 2, 3, 4]);
  assert.equal(r.added, 2);
});

test('launch prompt: placeholder is filled with a readRids list', () => {
  const tpl = 'before\n<<READ_STATE>>\nafter';
  const out = RS.fillLaunchPrompt(tpl, set([5, 2]));
  assert.ok(!out.includes('<<READ_STATE>>'));
  assert.ok(out.includes('readRids: [2,5]'));
  assert.ok(!out.includes('readIds'));
  assert.ok(out.includes('ORマージ'));
});

test('launch prompt: empty state gives an empty list', () => {
  assert.ok(RS.fillLaunchPrompt('x <<READ_STATE>> y', set([])).includes('readRids: []'));
});

test('launch prompt: template without exactly one placeholder is an error', () => {
  assert.throws(() => RS.fillLaunchPrompt('no marker', set([])));
  assert.throws(() => RS.fillLaunchPrompt('<<READ_STATE>> <<READ_STATE>>', set([])));
});

test('import message names the version and the rid list', () => {
  const m = RS.importMessage(set([5, 2]));
  assert.ok(m.startsWith('PDA Reader：以下の既読情報を取り込んでください。'));
  assert.ok(m.includes('version: 1'));
  assert.ok(m.includes('readRids: [2,5]'));
});

// ---- generated data, prompt files and measurements ----
const repo = path.join(__dirname, '..');
const articles = JSON.parse(fs.readFileSync(path.join(repo, 'data', 'articles.json'), 'utf8'));
const registry = JSON.parse(fs.readFileSync(path.join(repo, 'data', 'rids.json'), 'utf8'));
const realRids = new Set(articles.map(a => a.rid));

test('every article has a rid that matches the registry; rids are unique positive integers', () => {
  assert.equal(realRids.size, articles.length);
  for (const a of articles) {
    assert.equal(registry[a.id], a.rid, a.id);
    assert.ok(Number.isSafeInteger(a.rid) && a.rid >= 1, a.id);
  }
  const values = Object.values(registry);
  assert.equal(new Set(values).size, values.length, 'registry rids must be unique');
});

test('generated prompts contain exactly one placeholder and fill cleanly', () => {
  for (const f of ['ai/init-prompt-chatgpt.txt', 'ai/init-prompt-claude.txt']) {
    const text = fs.readFileSync(path.join(repo, f), 'utf8');
    assert.equal(text.split(RS.PLACEHOLDER).length - 1, 1, f);
    const filled = RS.fillLaunchPrompt(text, realRids);
    assert.ok(!filled.includes('<<READ_STATE>>'), f);
    assert.ok(!filled.includes('{{'), f);
  }
});

test('ABSA\'n link for all real rids: round trip and length', () => {
  const link = '#v=1&action=merge-read' + [...realRids].map(r => `&rid=${r}`).join('');
  const parsed = RS.parseAbsanHash(link, realRids);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.rids.size, realRids.size);
  const url = 'https://lz80b.github.io/pda-reader/reading-state.html' + link;
  console.log(`# ABSA'n link (all ${realRids.size} rids): ${url.length} chars`);
});

test('prompt length with all rids read is measured', () => {
  const tpl = fs.readFileSync(path.join(repo, 'ai/init-prompt-chatgpt.txt'), 'utf8');
  const empty = RS.fillLaunchPrompt(tpl, new Set());
  const full = RS.fillLaunchPrompt(tpl, realRids);
  console.log(`# ChatGPT prompt: empty ${empty.length} chars, all read ${full.length} chars; URL-encoded all read ${encodeURIComponent(full).length} chars`);
  assert.ok(full.length > empty.length);
});
