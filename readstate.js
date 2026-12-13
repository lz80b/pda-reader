'use strict';
// Reading state (v0.4): a grow-only set of article rids kept in localStorage.
// A rid is a short integer assigned once per article (data/rids.json); it is
// never changed or reused. Pure functions are shared by index.html,
// reading-state.html and the Node tests (test/readstate.test.js).
// Nothing here writes to the repository or a server.
(function(root){
  const KEY = 'pda-reader:reading-state:v1';
  const VERSION = 1;
  const PLACEHOLDER = '<<READ_STATE>>';   // replaced in ai/init-prompt-*.txt at launch
  const MAX_LINK_RIDS = 1000;
  const RID_RE = /^[1-9][0-9]{0,8}$/;     // positive integer, no sign, no leading zero

  const fail = (error, extra = {}) => ({ ok: false, error, ...extra });
  const isRid = x => Number.isSafeInteger(x) && x >= 1;
  const sortedRids = set => [...set].sort((a, b) => a - b);

  // Parse the stored JSON. Corrupt data is reported, never treated as empty
  // for the purpose of writing, so that a save cannot destroy it.
  function parseStored(raw) {
    if (raw === null || raw === undefined || raw === '') return { ok: true, rids: new Set() };
    let obj;
    try { obj = JSON.parse(raw); } catch { return fail('保存データの形式が壊れています。'); }
    if (!obj || typeof obj !== 'object' || obj.version !== VERSION ||
        !Array.isArray(obj.readRids) || !obj.readRids.every(isRid)) {
      return fail('保存データの形式が未対応です。');
    }
    return { ok: true, rids: new Set(obj.readRids) };
  }

  // Read the stored state. Never throws (localStorage may be blocked).
  function readStored(storage) {
    try {
      return parseStored(storage.getItem(KEY));
    } catch {
      return fail('この端末・ブラウザの保存領域を読み出せませんでした。');
    }
  }

  function serialize(rids) {
    return JSON.stringify({ version: VERSION, readRids: sortedRids(rids) });
  }

  // Link format (AI -> Web):
  //   reading-state.html#v=1&action=merge-read&rid=1&rid=2
  // Values are plain decimal integers, so they are never decoded or escaped.
  // Unknown keys and malformed values are rejected.
  function parseAbsanHash(hash, validRids) {
    const raw = String(hash || '').replace(/^#/, '');
    if (!raw) return fail('リンクに既読情報が含まれていません。');
    let version = null, action = null;
    const rids = [];
    for (const part of raw.split('&')) {
      const i = part.indexOf('=');
      if (i < 0) return fail('リンクの形式が不正です。');
      const key = part.slice(0, i), value = part.slice(i + 1);
      if (key === 'v') version = value;
      else if (key === 'action') action = value;
      else if (key === 'rid') {
        if (!RID_RE.test(value)) return fail(`不正な記事番号（rid）が含まれています：${value}`);
        rids.push(Number(value));
      } else return fail(`リンクに未対応の項目があります：${key}`);
    }
    if (version !== '1') return fail('未対応のバージョンのリンクです。');
    if (action !== 'merge-read') return fail('未対応の操作のリンクです。');
    if (rids.length > MAX_LINK_RIDS) return fail(`記事番号が多すぎます（上限${MAX_LINK_RIDS}件）。`);
    const set = new Set(rids);
    if (validRids) {
      const unknown = sortedRids(set).filter(r => !validRids.has(r));
      if (unknown.length) {
        return fail('このサイトに存在しない記事番号（rid）が含まれているため、保存しませんでした。', { unknown });
      }
    }
    return { ok: true, rids: set, duplicates: rids.length - set.size };
  }

  // Union (OR-merge) of the stored set and the incoming set, then write and read back.
  // Returns counts for display. On any failure nothing is written.
  function saveMerge(storage, incoming, validRids) {
    const cur = readStored(storage);
    if (!cur.ok) return fail(cur.error);
    const unknown = sortedRids(incoming).filter(r => !validRids.has(r));
    if (unknown.length) return fail('このサイトに存在しない記事番号（rid）が含まれているため、保存しませんでした。', { unknown });
    const before = cur.rids.size;
    const merged = new Set([...cur.rids, ...incoming]);
    const text = serialize(merged);
    try {
      storage.setItem(KEY, text);
      if (storage.getItem(KEY) !== text) return fail('保存結果を読み戻して確認できませんでした。');
    } catch {
      return fail('保存に失敗しました。この端末・ブラウザの保存領域に書き込めません。');
    }
    return { ok: true, before, incoming: incoming.size, added: merged.size - before, after: merged.size };
  }

  // Text inserted into the init prompt at launch time (ChatGPT/Claude).
  function readBlock(rids) {
    const list = JSON.stringify(sortedRids(rids));
    return [
      '## 利用者の既読情報',
      '',
      'version: 1',
      `readRids: ${list}`,
      '',
      '上記の既読情報をセッション内の既読集合にORマージしてください。',
      '以後の記事一覧、記事推薦、既読登録では、この既読集合を使用してください。',
    ].join('\n');
  }

  // Fill the placeholder. Throws if the template does not contain it exactly once.
  function fillLaunchPrompt(template, rids) {
    const n = template.split(PLACEHOLDER).length - 1;
    if (n !== 1) throw Error(`launch template must contain ${PLACEHOLDER} once (found ${n})`);
    return template.replace(PLACEHOLDER, () => readBlock(rids));
  }

  // Message to paste into an existing ChatGPT session (Web -> AI import).
  function importMessage(rids) {
    return [
      'PDA Reader：以下の既読情報を取り込んでください。',
      '既存のセッション内の既読集合は消去せず、ORマージしてください。',
      '',
      'version: 1',
      `readRids: ${JSON.stringify(sortedRids(rids))}`,
    ].join('\n');
  }

  const api = { KEY, VERSION, PLACEHOLDER, MAX_LINK_RIDS, parseStored, readStored, serialize,
    parseAbsanHash, saveMerge, readBlock, fillLaunchPrompt, importMessage };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ReadState = api;
})(typeof window !== 'undefined' ? window : globalThis);
