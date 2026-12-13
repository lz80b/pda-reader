'use strict';
const $ = id => document.getElementById(id);

// ---------- Short glossary embedded in every prompt (same as v0.1) ----------
const shortGlossary = `PDA=病的要求回避
Burnout=バーンアウト（心身の消耗状態。子どもと親で区別）
Accommodation=環境調整・配慮
Threat response/perception=脅威反応/脅威認知
Autonomy=自律性・自己決定権
Acceptance/Radical acceptance=受容/根本的受容
Surrender=コントロールを手放すこと
Felt safety=主観的な安心感
Co-regulation=共同調整
Capacity=余力・対処能力
Splitting the kids=子どもたちの生活分離（完全別居とは限らない）
Advocacy=必要な配慮を求める働きかけ
Boundaries=境界線
Fawn response=迎合反応
Meltdown=メルトダウン（急性反応）
Shutdown=シャットダウン
Dropping/Lowering demands=要求を取り除く/減らす
Equalizing=対等性を取り戻す行動
Masking=マスキング`;

const rules = `以下の記事を日本語で読むための支援をしてください。

【重要な方針】

私は記事の短い要約を求めているのではありません。著者の考え方、論理展開、具体的な経験談、実践例、心理的な葛藤などを詳しく理解したいと考えています。

- 私が原文を貼り付けた場合は、要約せず、本文を省略せずに全文を日本語に翻訳してください。
- URLのみを指定した場合は、記事を取得し、著作権上許容される範囲で、その内容をできるだけ詳しく日本語で解説してください。
- 解説の場合も、単なる結論や重要ポイントの箇条書きに終始せず、著者の主張、背景、具体例、論理展開を十分に理解できるようにしてください。
- 著者の経験談や具体的なエピソードを重視してください。
- 全文翻訳ができない場合は、その旨を明示してください。必要に応じて、私に原文の貼り付けを求めてください。
- 記事を取得できない場合は、タイトルなどから内容を推測せず、原文の貼り付けを求めてください。
- 以下のPDA専用用語集と翻訳ガイドラインに従ってください。
- 著者の経験談、仮説、独自の説明概念と、医学的に確立された事実を区別してください。
- AI自身による補足や考察は、記事の内容とは明確に分離してください。

回答は日本語で行ってください。`;

function articleUrl(){const raw=$('article').value.trim();if(!raw)return '';try{const u=new URL(raw);return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password?u.href:null;}catch{return null;}}
function refs(){return location.protocol==='https:'||location.protocol==='http:'?`\n詳細用語集（取得可能なら参照）：${new URL('glossary.md',location.href)}\n翻訳方針：${new URL('translation.md',location.href)}`:'';}
function target(){const u=articleUrl();return u?`\n対象記事：${u}`:'\nこれから記事URLまたは原文を送ります。準備ができたらそう伝えてください。';}
function shortPrompt(){return `${rules}\n\n${shortGlossary}${target()}${refs()}`;}

// ---------- Article index ----------
let articles=[];        // all articles from data/articles.json
let activeTag=null;     // currently selected tag filter
let themes=[];         // theme definitions from data/themes.json (generated from build-ai.py THEMES)
let activeTheme=null;   // currently selected theme slug
let startedOnRecommended=false;
let sortOrder='desc';   // 'desc' or 'asc'
let searchTerm='';      // lowercase search string

// ---------- Reading state (v0.4) ----------
// Read rids (article numbers, data/rids.json) are kept by readstate.js in localStorage of this browser only.
let readRids=new Set();
let readError=null;
let readFilter='all';   // 'all' | 'unread' | 'read'
function localStore(){try{return window.localStorage;}catch{return null;}}
function refreshReadState(){
  const r=ReadState.readStored(localStore());
  readRids=r.ok?r.rids:new Set();
  readError=r.ok?null:r.error;
}

async function loadArticles(){
  try{
    const res=await fetch('data/articles.json',{cache:'no-store'});
    if(!res.ok)throw Error('articles.json load failed');
    articles=await res.json();
  }catch(e){
    $('status').textContent='記事一覧の読み込みに失敗しました。';
    console.error(e);
  }
  renderIndex();
}

async function loadThemes(){
  try{
    const res=await fetch('data/themes.json',{cache:'no-store'});
    if(!res.ok)throw Error('themes.json load failed');
    themes=await res.json();
  }catch(e){
    console.error(e);
  }
  // Start on the recommended view when that theme exists (first load only).
  if(!startedOnRecommended&&themes.some(t=>t.slug==='recommended')){
    activeTheme='recommended';
  }
  startedOnRecommended=true;
  renderIndex();
}

function renderThemeChips(){
  const list=$('theme-list');
  list.innerHTML='';
  const all=document.createElement('button');
  all.type='button';all.className='chip'+(activeTheme===null?' active':'');
  all.textContent='すべての記事';
  all.addEventListener('click',()=>{activeTheme=null;renderIndex();});
  list.appendChild(all);
  for(const th of themes){
    const b=document.createElement('button');
    b.type='button';b.className='chip'+(activeTheme===th.slug?' active':'');
    b.textContent=th.title;
    b.addEventListener('click',()=>{activeTheme=(activeTheme===th.slug)?null:th.slug;renderIndex();});
    list.appendChild(b);
  }
}

function inTheme(a){
  const th=themes.find(t=>t.slug===activeTheme);
  if(!th)return true;
  if(th.flag)return !!a[th.flag];
  const mapped=new Set(th.tags.map(t=>t.toLowerCase()));
  return a.tags.some(t=>mapped.has(t.toLowerCase()));
}

function allTags(){
  const set=new Set();
  for(const a of articles)for(const t of a.tags)set.add(t);
  return [...set].sort();
}

function renderChips(){
  const list=$('chip-list');
  list.innerHTML='';
  const all=document.createElement('button');
  all.type='button';all.className='chip'+(activeTag===null?' active':'');
  all.textContent='すべて';
  all.addEventListener('click',()=>{activeTag=null;renderIndex();});
  list.appendChild(all);
  for(const tag of allTags()){
    const b=document.createElement('button');
    b.type='button';b.className='chip'+(activeTag===tag?' active':'');
    b.textContent=tag;
    b.addEventListener('click',()=>{activeTag=(activeTag===tag)?null:tag;renderIndex();});
    list.appendChild(b);
  }
}

function matches(a){
  if(activeTheme&&!inTheme(a))return false;
  const isRead=readRids.has(a.rid);
  if(readFilter==='unread'&&isRead)return false;
  if(readFilter==='read'&&!isRead)return false;
  if(activeTag&&!a.tags.includes(activeTag))return false;
  if(searchTerm){
    const hay=(a.title_ja+' '+a.title_en+' '+a.summary_ja+' '+a.tags.join(' ')).toLowerCase();
    if(!hay.includes(searchTerm))return false;
  }
  return true;
}

const byFeaturedOrder=(a,b)=>(a.featured_order??9999)-(b.featured_order??9999);

function filtered(){
  const arr=articles.filter(matches);
  const th=themes.find(t=>t.slug===activeTheme);
  // Curated themes keep the list order they were given in.
  if(th&&th.flag==='featured')return arr.sort(byFeaturedOrder);
  return arr.sort((a,b)=>{
    const da=new Date(a.published_at),db=new Date(b.published_at);
    return sortOrder==='desc'?db-da:da-db;
  });
}

function dateStr(iso){
  const d=new Date(iso);
  if(isNaN(d))return '';
  return d.toLocaleDateString('ja-JP',{year:'numeric',month:'long',day:'numeric'});
}

function buildPrompt(a){
  const refsBlock=refs();
  const tagsLine=a.tags.length?`\n【この記事のタグ】\n${a.tags.join('、')}`:'';
  return `${rules}

【対象記事】
タイトル（原文）：${a.title_en}
URL：${a.url}
公開日：${a.published_at}
著者：${a.author}

【PDA専用用語集（短縮版）】
${shortGlossary}

【完全版用語集・翻訳ガイドライン（取得可能なら参照）】
${refsBlock.replace(/^\n/,'')}

【著者の経験談と医学的事実の区別】
著者の経験談・仮説・独自の説明概念と、医学的に確立された事実を明確に区別し、補足は本文と分けてください。個別の診断・治療を断定しないでください。${tagsLine}`;
}

function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":"&#39;"}[c]));}

function card(a){
  const el=document.createElement('article');
  el.className='card';
  const readBadge=readRids.has(a.rid)?'<span class="badge read">✓ 既読</span> ':'';
  const meta=`${escapeHtml(a.author)}　${dateStr(a.published_at)}`;
  const tagsHtml=a.tags.map(t=>`<span>${escapeHtml(t)}</span>`).join('');
  const prompt=buildPrompt(a);
  const q=encodeURIComponent(prompt);
  const badge='<span class="badge ja">日本語の索引用概要（原文未照合）</span>';
  el.innerHTML=`
    <div class="kicker">${escapeHtml(a.source)}</div>
    ${readBadge}${badge}
    <h3>${escapeHtml(a.title_ja)}</h3>
    <div class="title-en">${escapeHtml(a.title_en)}</div>
    <div class="meta">${meta}</div>
    <p>${a.summary_ja?escapeHtml(a.summary_ja):'<span class="small">概要は未作成です。原文を開いて内容を確認してください。</span>'}</p>
    <div class="tags">${tagsHtml}</div>
    <div class="actions airow">
      <a class="linkbutton" href="https://chatgpt.com/?q=${q}" target="_blank" rel="noopener noreferrer">ChatGPTで読む</a>
      <a class="linkbutton" href="https://claude.ai/new?q=${q}" target="_blank" rel="noopener noreferrer">Claudeで読む</a>
      <button type="button" class="linkbutton ai-gemini">Geminiで読む</button>
      <button type="button" class="linkbutton ai-copy">指示をコピー</button>
      <a class="linkbutton" href="${escapeHtml(a.url)}" target="_blank" rel="noopener noreferrer">原文を開く</a>
    </div>`;
  const gem=el.querySelector('.ai-gemini');
  gem.addEventListener('click',()=>{
    $('preview').value=prompt;$('preview').closest('details').open=true;
    navigator.clipboard.writeText(prompt).then(()=>{
      $('status').textContent='Gemini用の指示をコピーしました。gemini.google.com で貼り付けて送信してください。';
    },()=>{$('status').textContent='自動コピーできませんでした。表示した指示を手動でコピーして gemini.google.com に貼り付けてください。';});
    window.open('https://gemini.google.com/app','_blank','noopener,noreferrer');
  });
  const cp=el.querySelector('.ai-copy');
  cp.addEventListener('click',()=>{
    navigator.clipboard.writeText(prompt).then(()=>{
      $('status').textContent='コピーしました。AIの入力欄に貼り付けてください。';
    },()=>{
      $('preview').value=prompt;$('preview').closest('details').open=true;$('preview').focus();$('preview').select();
      try{document.execCommand('copy');}catch{}
      $('status').textContent='自動コピーできませんでした。表示した指示を手動でコピーしてください。';
    });
  });
  return el;
}

function renderIndex(){
  const arr=filtered();
  $('result-count').textContent=`${arr.length} 件の記事`;
  const readCount=articles.filter(a=>readRids.has(a.rid)).length;
  $('read-count').textContent=readError?readError:`既読 ${readCount} / 全 ${articles.length} 件`;
  renderThemeChips();
  renderChips();

  const feat=$('featured-list');
  feat.innerHTML='';
  const showFeatured=activeTheme===null;
  $('featured-label').hidden=!showFeatured;
  feat.hidden=!showFeatured;
  const featured=articles.filter(a=>a.featured&&matches(a)).sort(byFeaturedOrder);
  if(showFeatured){
    if(featured.length){
      for(const a of featured)feat.appendChild(card(a));
    }else{
      feat.innerHTML='<p class="small">おすすめ記事はありません。</p>';
    }
  }

  const grid=$('article-grid');
  grid.innerHTML='';
  const empty=$('empty-msg');
  // おすすめセクションで既に表示済みの featured 記事は、グリッドから除外して重複を避ける
  const gridItems=showFeatured?arr.filter(a=>!a.featured):arr;
  if(gridItems.length===0){empty.hidden=false;grid.hidden=true;}
  else{empty.hidden=true;grid.hidden=false;for(const a of gridItems)grid.appendChild(card(a));}
}

// ---------- AI session launcher (generated init prompt) ----------
// ai/init-prompt-chatgpt.txt and ai/init-prompt-claude.txt are generated by
// scripts/build-ai.py. Each holds its own user note (where to press send) and a
// placeholder for the reading state. The placeholder is filled at launch time
// with the latest stored read rids (v0.4). The copy button copies the ChatGPT version.
let initTemplates=null;
let initTemplatesLoading=null;
function loadInitPrompt(){
  if(initTemplates!==null)return Promise.resolve(initTemplates);
  if(!initTemplatesLoading){
    const get=f=>fetch(f,{cache:'no-store'}).then(r=>{
      if(!r.ok)throw Error('init prompt load failed');
      return r.text();
    });
    initTemplatesLoading=Promise.all([get('ai/init-prompt-chatgpt.txt'),get('ai/init-prompt-claude.txt')]).then(([gpt,cl])=>{
      initTemplates={chatgpt:gpt,claude:cl};
      return initTemplates;
    }).catch(e=>{
      initTemplatesLoading=null;
      throw e;
    });
  }
  return initTemplatesLoading;
}
// Latest state at the moment of launch.
function currentLaunchPrompts(){
  refreshReadState();
  return {
    chatgpt:ReadState.fillLaunchPrompt(initTemplates.chatgpt,readRids),
    claude:ReadState.fillLaunchPrompt(initTemplates.claude,readRids),
  };
}
function launchStatusText(){
  return readError?'既読情報を読み出せなかったため、既読情報なしで開きます。':'';
}
for(const [id,key,base] of [['launch-chatgpt','chatgpt','https://chatgpt.com/?q='],['launch-claude','claude','https://claude.ai/new?q=']]){
  $(id).addEventListener('click',e=>{
    if(!initTemplates){e.preventDefault();$('launch-status').textContent='初期化プロンプトを読み込めませんでした。ページを再読み込みしてください。';return;}
    const p=currentLaunchPrompts();
    e.currentTarget.href=base+encodeURIComponent(p[key]);
    $('launch-status').textContent=launchStatusText();
  });
}
$('launch-copy').addEventListener('click',async()=>{
  try{
    await loadInitPrompt();
    const p=currentLaunchPrompts();
    await copyFeedback(p.chatgpt,'launch-status');
    if(readError)$('launch-status').textContent+=' '+launchStatusText();
  }catch(e){
    $('launch-status').textContent='初期化プロンプトを読み込めませんでした。ページを再読み込みしてください。';
  }
});
loadInitPrompt().catch(()=>{
  $('launch-status').textContent='初期化プロンプトを読み込めませんでした。ページを再読み込みしてください。';
});

// ---------- Reading state actions (v0.4) ----------
$('copy-save-request').addEventListener('click',()=>{
  copyFeedback('既読情報を保存する（保存用リンクを作ってください）','reading-status');
});
$('read-filter').addEventListener('change',e=>{readFilter=e.target.value;renderIndex();});

// ---------- existing arbitrary-URL flow ----------
let full=null;
function refresh(){
  const valid=articleUrl()!==null;
  $('article').setCustomValidity(valid?'':'httpまたはhttpsの記事URLを入力してください');
  const p=shortPrompt();$('preview').value=p;
  for(const [id,base] of [['chatgpt','https://chatgpt.com/?q='],['claude','https://claude.ai/new?q=']]){
    $(id).href=base+encodeURIComponent(p);$(id).setAttribute('aria-disabled',String(!valid));
  }
  $('widget').hidden=!valid;
  for(const id of ['gemini','copy'])$(id).disabled=!valid;
  $('copyfull').disabled=!valid||!full;
}
async function copy(text){if(navigator.clipboard&&window.isSecureContext){try{await navigator.clipboard.writeText(text);return true;}catch{}}const t=$('preview');t.closest('details').open=true;t.value=text;t.focus();t.select();try{return document.execCommand('copy');}catch{return false;}}
async function copyFeedback(text,statusId='status'){const ok=await copy(text);$(statusId).textContent=ok?'コピーしました。AIの入力欄に貼り付けてください。':'自動コピーできませんでした。表示した指示を手動でコピーしてください。';}
function check(){return $('article').reportValidity();}

$('article').addEventListener('input',refresh);
for(const id of ['chatgpt','claude'])$(id).addEventListener('click',e=>{if(!check())e.preventDefault();});
$('copy').addEventListener('click',()=>{if(check())copyFeedback(shortPrompt());});
$('copyfull').addEventListener('click',()=>{if(check()&&full)copyFeedback(`${rules}${target()}\n\n${full}`);});
$('gemini').addEventListener('click',()=>{if(!check())return;copyFeedback(shortPrompt());window.open('https://gemini.google.com/app','_blank','noopener,noreferrer');});

$('sort').addEventListener('change',e=>{sortOrder=e.target.value;renderIndex();});
$('search').addEventListener('input',e=>{searchTerm=e.target.value.toLowerCase();renderIndex();});

customElements.whenDefined('ask-ai').then(()=>{const w=$('widget');w.options={services:['chatgpt','claude','gemini'],label:'AIを選ぶ',showLabels:true,context:false,prompt:()=>shortPrompt(),maxLength:4000};$('fallback').hidden=true;});
Promise.all(['glossary.md','translation.md'].map(async p=>{const r=await fetch(p);if(!r.ok)throw Error(p);return r.text();})).then(parts=>{full=parts.join('\n\n');refresh();}).catch(()=>{$('status').textContent='完全版の取得にはHTTP(S)での公開またはローカルサーバーが必要です。短縮版は利用できます。';});
refresh();

refreshReadState();
loadThemes();
loadArticles();
