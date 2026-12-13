'use strict';
// Page logic for reading-state.html (v0.4). Pure rules live in readstate.js.
const $ = id => document.getElementById(id);
const RS = window.ReadState;

function storage() {
  try { return window.localStorage; } catch { return null; }
}

let validRids = null;     // Set of article rids from data/articles.json
let pending = null;       // parsed ABSA'n link waiting for the user's save click
let chatgptTemplate = null;
let claudeTemplate = null;

async function loadArticleIds() {
  const res = await fetch('data/articles.json', { cache: 'no-store' });
  if (!res.ok) throw Error('articles.json load failed');
  const arr = await res.json();
  validRids = new Set(arr.map(a => a.rid));
}

function loadTemplates() {
  const get = f => fetch(f, { cache: 'no-store' }).then(r => {
    if (!r.ok) throw Error(f);
    return r.text();
  });
  return Promise.all([get('ai/init-prompt-chatgpt.txt'), get('ai/init-prompt-claude.txt')])
    .then(([g, c]) => { chatgptTemplate = g; claudeTemplate = c; })
    .catch(() => {
      $('open-status').textContent = '初期化プロンプトを読み込めませんでした。ページを再読み込みしてください。';
    });
}

// ---------- Save link (ABSA'n) ----------
function handleSaveLink() {
  if (!location.hash) return;
  $('receive').hidden = false;
  if (!validRids) {
    $('receive-msg').textContent = '記事データを読み込めなかったため、保存できません。ページを再読み込みしてください。';
    $('receive-msg').className = 'status warn';
    return;
  }
  const parsed = RS.parseAbsanHash(location.hash, validRids);
  if (!parsed.ok) {
    let msg = parsed.error;
    if (parsed.unknown) msg += `（${parsed.unknown.length}件：${parsed.unknown.join('、')}）`;
    $('receive-msg').textContent = msg;
    $('receive-msg').className = 'status warn';
    return;
  }
  pending = parsed;
  $('receive-msg').textContent = '';
  const dup = parsed.duplicates ? `（重複${parsed.duplicates}件を除く）` : '';
  $('receive-count').textContent = `受け取った既読：${parsed.rids.size}件${dup}`;
  $('receive-ok').hidden = false;
}

$('save-merge').addEventListener('click', () => {
  if (!pending || !validRids) return;
  const r = RS.saveMerge(storage(), pending.rids, validRids);
  $('receive-ok').hidden = true;
  $('save-result').hidden = false;
  if (!r.ok) {
    $('save-msg').textContent = '保存できませんでした：' + r.error + ' 既存の既読情報は変更していません。';
    $('save-msg').className = 'status warn';
  } else {
    $('r-before').textContent = `${r.before}件`;
    $('r-incoming').textContent = `${r.incoming}件`;
    $('r-added').textContent = `${r.added}件`;
    $('r-after').textContent = `${r.after}件`;
    $('save-msg').textContent = 'この端末に保存しました。';
    $('save-msg').className = 'status ok';
    // The link is no longer needed; remove it from the address bar.
    try {
      history.replaceState(null, '', location.pathname + location.search);
    } catch {
      // Address bar cleanup is optional; the save itself already succeeded.
    }
    pending = null;
  }
  refreshStored();
});

// ---------- Stored state (this browser only) ----------
function storedIds() {
  return RS.readStored(storage());
}

function refreshStored() {
  const r = storedIds();
  const area = $('stored-json');
  if (!r.ok) {
    $('stored-summary').textContent = r.error;
    $('stored-summary').className = 'status warn';
    area.value = '';
    $('copy-import').disabled = true;
    $('import-text').value = '';
    return;
  }
  const rids = [...r.rids].sort((a, b) => a - b);
  const known = validRids ? rids.filter(x => validRids.has(x)).length : null;
  const knownText = known === null ? '' : `（現在の記事データに存在する記事：${known}件）`;
  $('stored-summary').textContent = `この端末に保存されている既読：${rids.length}件${knownText}`;
  $('stored-summary').className = 'status';
  area.value = RS.serialize(r.rids);
  $('copy-import').disabled = false;
  $('import-text').value = RS.importMessage(r.rids);
}

$('copy-import').addEventListener('click', async () => {
  const text = $('import-text').value;
  try {
    await navigator.clipboard.writeText(text);
    $('import-status').textContent = 'コピーしました。既存のチャットの入力欄に貼り付けてください。';
  } catch {
    $('import-text').focus();
    $('import-text').select();
    $('import-status').textContent = '自動コピーできませんでした。下の文章を選んでコピーしてください。';
  }
});

// Open a new chat with the stored state. The href is set synchronously in the
// click handler (after the templates were loaded), so the popup is not blocked.
function openWith(key, base) {
  return e => {
    const r = storedIds();
    const tpl = key === 'chatgpt' ? chatgptTemplate : claudeTemplate;
    if (!tpl) { e.preventDefault(); $('open-status').textContent = '初期化プロンプトを読み込めませんでした。'; return; }
    if (!r.ok) {
      $('open-status').textContent = '既読情報を読み出せなかったため、既読情報なしで開きます。';
    } else {
      $('open-status').textContent = '';
    }
    e.currentTarget.href = base + encodeURIComponent(RS.fillLaunchPrompt(tpl, r.ok ? r.rids : new Set()));
  };
}
$('open-chatgpt').addEventListener('click', openWith('chatgpt', 'https://chatgpt.com/?q='));
$('open-claude').addEventListener('click', openWith('claude', 'https://claude.ai/new?q='));

// ---------- start ----------
refreshStored();
loadTemplates();
loadArticleIds()
  .catch(() => { validRids = null; })
  .finally(() => {
    handleSaveLink();
    refreshStored();
  });
