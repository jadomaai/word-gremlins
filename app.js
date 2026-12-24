(() => {
'use strict';
const KEY = 'wordgremlins.v1';
const NAMES = ['Peek & build', 'Ghost letters', 'Spot the saboteur', 'Listen & write'];
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const dayDiff = (a, b) => Math.round((new Date(b + 'T00:00') - new Date(a + 'T00:00')) / 864e5);
const rnd = n => Math.floor(Math.random() * n);
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1);[a[i], a[j]] = [a[j], a[i]]; } return a; };
function seeded(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function shuffleSeed(a, seed) { const r = seeded(seed); a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1));[a[i], a[j]] = [a[j], a[i]]; } return a; }

/* ---------- state ---------- */
let S, LIST = [], BY = {}, view = 'home', sess = null, boss = null, curQ = null, installEvt = null;
const defaults = () => ({ v: 1, settings: { batch: 6, speak: true, rate: 0.85, sound: true, custom: '', extra: [], checks: 3 }, unlocked: 6, batchStart: 0, bossReady: false, champion: false, words: {}, rules: {}, tests: [], streak: { last: '', count: 0 }, stars: 0 });
function load() {
  try { const r = localStorage.getItem(KEY); S = Object.assign(defaults(), r ? JSON.parse(r) : {}); } catch (e) { S = defaults(); }
  S.settings = Object.assign(defaults().settings, S.settings || {});
}
function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { } }

/* ---------- word list ---------- */
function parseEntry(raw) {
  let s = String(raw).replace(/\*/g, '').trim(), hint = '', m;
  if (s.includes('|')) { [s, hint] = s.split('|'); s = s.trim(); hint = hint.trim(); }
  else if ((m = s.match(/^(\S+)\s+\((.+)\)$/))) { s = m[1]; hint = m[2]; }
  else if ((m = s.match(/^([^\s\[\]]+)\(ly\)$/))) { s = m[1]; hint = 'also: ' + m[1] + 'ly'; }
  let word = '', marks = [], on = false;
  for (const ch of s) { if (ch === '[') { on = true; continue; } if (ch === ']') { on = false; continue; } word += ch.toLowerCase(); marks.push(on); }
  if (!marks.some(Boolean)) { for (let i = 0; i < word.length; i++) if (word[i] === word[i + 1]) { marks[i] = marks[i + 1] = true; } }
  return { word, marks, hint };
}
function buildList() {
  BY = {};
  const custom = S.settings.custom && S.settings.custom.trim();
  const entries = custom ? S.settings.custom.split('\n').map(s => s.trim()).filter(Boolean).map(parseEntry) : shuffleSeed(BUILTIN.map(parseEntry), 7);
  (S.settings.extra || []).forEach(x => entries.push(parseEntry(x)));
  const seen = new Set();
  LIST = entries.filter(e => e.word && !seen.has(e.word) && seen.add(e.word));
  LIST.forEach((w, i) => {
    w.emoji = EMOJI[i % EMOJI.length]; BY[w.word] = w;
    if (!S.words[w.word]) S.words[w.word] = { stage: 0, days: [], mastered: false, lastCredit: '', lastSeen: '', lastStageDay: '', misses: 0 };
  });
  try { localStorage.setItem('wordgremlins.catalog', JSON.stringify(LIST.map((w, i) => ({ w: w.word, e: w.emoji, h: w.hint, i })))); } catch (e) { }
  S.unlocked = Math.min(LIST.length, Math.max(S.unlocked, Math.min(S.settings.batch, LIST.length)));
  S.batchStart = Math.min(S.batchStart, S.unlocked);
}
const P = w => S.words[w.word];
const unlockedWords = () => LIST.slice(0, S.unlocked);
const active = () => LIST.filter((w, i) => !P(w).mastered && (i < S.unlocked || P(w).flash));
const masteredCount = () => LIST.filter(w => P(w).mastered).length;
function updateBoss() { if (!S.champion && S.unlocked > 0 && active().length === 0) S.bossReady = true; }
const wordMarked = w => [...w.word].map((c, i) => w.marks[i] ? `<span class="hl">${esc(c)}</span>` : esc(c)).join('');
function measureTabs() { const t = document.querySelector('.tabs'); if (t) document.documentElement.style.setProperty('--tabh', t.offsetHeight + 'px'); }
window.addEventListener('resize', measureTabs);
const pips = w => '●'.repeat(Math.min(3, P(w).days.length)) + '○'.repeat(3 - Math.min(3, P(w).days.length));

/* ---------- speech & sound ---------- */
let voice = null;
function pickVoice() { if (!('speechSynthesis' in window)) return; const v = speechSynthesis.getVoices(); voice = v.find(x => /en-GB/i.test(x.lang)) || v.find(x => /^en/i.test(x.lang)) || null; }
if ('speechSynthesis' in window) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }
const canSpeak = () => S.settings.speak && 'speechSynthesis' in window;
function speak(text, slow) {
  if (!canSpeak()) return;
  try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.lang = 'en-GB'; u.rate = slow ? 0.5 : S.settings.rate; if (voice) u.voice = voice; speechSynthesis.speak(u); } catch (e) { }
}
let ac;
function beep(ok) {
  if (!S.settings.sound) return;
  try {
    ac = ac || new (window.AudioContext || window.webkitAudioContext)();
    const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime; o.connect(g); g.connect(ac.destination);
    if (ok) { o.frequency.setValueAtTime(660, t); o.frequency.setValueAtTime(880, t + .1); } else { o.frequency.setValueAtTime(230, t); }
    g.gain.setValueAtTime(.12, t); g.gain.exponentialRampToValueAtTime(.001, t + .3); o.start(t); o.stop(t + .3);
  } catch (e) { }
}
function confetti(list) {
  document.querySelectorAll('.fx').forEach(x => x.remove());
  const f = document.createElement('div'); f.className = 'fx';
  for (let i = 0; i < 14; i++) { const s = document.createElement('span'); s.textContent = list[i % list.length]; s.style.left = rnd(96) + '%'; s.style.animationDelay = (Math.random() * .6) + 's'; f.appendChild(s); }
  document.body.appendChild(f); setTimeout(() => f.remove(), 2600);
}

/* ---------- shell ---------- */
function shell(inner, tab) {
  app.innerHTML = `<main>${inner}</main><nav class="tabs">${TABS.map(([k, l]) => `<button data-go="${k}" class="${k === tab ? 'on' : ''}"><span class="ti">${l.split(' ')[0]}</span>${l.split(' ').slice(1).join(' ')}</button>`).join('')}</nav>`;
  app.querySelectorAll('[data-go]').forEach(b => b.onclick = () => go(b.dataset.go));
  showGlow(tab === 'glow'); measureTabs();
}
const TABS = [['home', '🎮 Play'], ['lab', '🧪 Lab'], ['glow', '✨ Sentences'], ['shelf', '🏆 Shelf'], ['settings', '⚙️ Settings']];
let glowFrame = null;
function go(v) {
  if (view === 'voice') voiceStop();
  if (view === 'glow' && v !== 'glow') { load(); buildList(); updateBoss(); } // pick up stars and check-ups earned in Sentences
  if (v !== 'glow') save();
  view = v; render();
}
function showGlow(on) {
  if (on && !glowFrame) { glowFrame = document.createElement('iframe'); glowFrame.className = 'glowframe'; glowFrame.title = 'Sentence Glow-Up'; glowFrame.src = 'glowup.html'; document.body.appendChild(glowFrame); }
  if (glowFrame) glowFrame.style.display = on ? 'block' : 'none';
}
function glowView() { shell('', 'glow'); }
function render() { ({ home, shelf, settings, lab: labView, glow: glowView, wtest: wtSetup, voice: voiceView, cross: crossView })[view](); window.scrollTo(0, 0); }
const app = document.getElementById('app');

/* ---------- home ---------- */
function gremlinTile(w) {
  const p = P(w);
  return `<div class="gremlin"><div class="e ${p.mastered || p.days.length || p.stage ? '' : 'egg'}">${w.emoji}</div><div class="n">${p.mastered ? esc(w.word) : `<span class="q">${'?'.repeat(Math.min(w.word.length, 8))}</span>`}</div><div class="pips">${pips(w)}</div></div>`;
}
function home() {
  const total = LIST.length, m = masteredCount(), t = today();
  const batchWords = LIST.slice(S.batchStart, S.unlocked);
  const extra = active().filter(w => !batchWords.includes(w));
  const tiles = batchWords.concat(extra);
  const todo = active().filter(w => P(w).lastCredit !== t).length;
  let cta;
  if (S.champion && dueChecks().length) cta = `<div class="card center"><div class="stat">🏆</div><h2>You tamed every gremlin!</h2></div><button class="btn primary" data-a="checkup">👻 Today's check-up</button><button class="btn" data-a="practice">Practice mix</button>`;
  else if (S.champion) cta = `<div class="card center"><div class="stat">🏆</div><h2>You tamed every gremlin!</h2><p class="mute">Add your own words in Settings, or keep sharp with some practice.</p></div><button class="btn primary" data-a="practice">Practice mix</button>`;
  else if (S.bossReady) cta = `<button class="btn boss" data-a="boss">⚔️ Boss battle!</button><p class="center mute">All ${tiles.length} gremlins are tamed. Beat the boss to unlock the next batch.</p>`;
  else if (todo === 0 && dueChecks().length) cta = `<button class="btn primary" data-a="checkup">👻 Today's check-up (${Math.min(S.settings.checks, dueChecks().length)} tamed word${Math.min(S.settings.checks, dueChecks().length) > 1 ? 's' : ''})</button><p class="center mute">Making sure tamed words are still tamed.</p>`;
  else if (todo > 0) cta = `<button class="btn primary" data-a="daily">▶ Today's training (${todo} gremlin${todo > 1 ? 's' : ''})</button>`;
  else cta = `<div class="card center"><div class="stat">✔</div><b>Today's training is done!</b><p class="mute">Come back tomorrow. Each gremlin needs to be spelled correctly on 3 different days.</p></div><button class="btn" data-a="practice">Extra practice</button>`;
  const note = S.allNote ? `<div class="card"><b>🃏 ${S.allNote} words marked as tamed</b><p class="sub" style="margin:6px 0">She has learned the whole list with flashcards, so every word is now tamed and will come up in check-ups. To learn what the words mean, try the <b>Word meanings</b> gremlins in the 🧪 Lab, or tap any word on the 🏆 Shelf.</p><button class="btn small" data-a="okNote">Got it</button></div>` : '';
  shell(`<div class="row sp"><h1>Word Gremlins</h1></div>${note}
   <div class="row"><span class="chip">🔥 ${S.streak.count} day${S.streak.count === 1 ? '' : 's'}</span><span class="chip">⭐ ${S.stars}</span><span class="chip">🏆 ${m}/${total}</span></div>
   <div class="card"><div class="bar"><i style="width:${total ? Math.round(100 * m / total) : 0}%"></i></div><p class="sub" style="margin:8px 0 0">${m} of ${total} words mastered</p></div>
   ${tiles.length ? `<h3>This batch</h3><div class="grid">${tiles.map(gremlinTile).join('')}</div>
   <p class="mute center" style="margin:8px 0 0">●●● = 3 days correct = tamed</p>` : ''}
   ${cta}
   ${(() => { const due = rulesDue(); return due.length ? `<button class="btn" data-go="lab">👻 Lab: ${due.length} rule check-up${due.length > 1 ? 's' : ''} due</button>` : `<button class="btn" data-go="lab">🧪 Lab: spelling, punctuation &amp; grammar</button>`; })()}
   <button class="btn" data-a="cross">🧩 Crossword${S.cross && S.cross.p ? ' (carry on)' : ''}</button>
   <button class="btn" data-a="wtest">📝 Written test (for a grown-up)</button>
   <details class="card"><summary>How it works</summary>
    <p>Each gremlin is a word. Train it through four rounds: <b>peek &amp; build</b>, <b>ghost letters</b>, <b>spot the saboteur</b>, and <b>listen &amp; write</b>.</p>
    <p>Spell it right from memory on <b>3 different days</b> and it's tamed. Tame the whole batch, beat the boss, and the next batch unlocks. Tamed gremlins sometimes ambush you later to check you still know them!</p><p>In <b>✨ Sentences</b>, use gremlin words in your own sentences, spelled from memory, for bonus stars. A tamed word spelled right there counts as a check-up.</p><p>Words learned with <b>flashcards</b> can be added in Settings. They count as tamed and join the check-ups.</p></details>`, 'home');
  app.querySelectorAll('[data-a]').forEach(b => b.onclick = () => ({ cross: () => { view = 'cross'; render(); }, okNote: () => { delete S.allNote; save(); render(); }, wtest: () => { view = 'wtest'; render(); }, daily: () => startSession('daily'), checkup: () => startSession('checkup'), practice: () => startSession('practice'), boss: startBoss })[b.dataset.a]());
}

/* ---------- shelf ---------- */
function shelf() {
  const rulesTamed = PACKS.filter(p => RP(p.id).mastered);
  shell(`<h1>Trophy shelf</h1><p class="sub">${masteredCount()} of ${LIST.length} gremlins tamed. Tap a tamed one to see what it means and hear it. 🃏 = tamed with flashcards.</p>
   <div class="grid shelf">${LIST.map((w, i) => { const p = P(w); return p.mastered ? `<div class="gremlin" data-say="${esc(w.word)}"><div class="e">${w.emoji}</div><div class="n">${esc(w.word)}</div>${p.flash ? '<div class="pips">🃏</div>' : ''}</div>` : `<div class="gremlin"><div class="e egg">${i < S.unlocked ? w.emoji : '🥚'}</div><div class="n"><span class="q">?</span></div></div>`; }).join('')}</div>
   <h3>Rule gremlins</h3><p class="sub">${rulesTamed.length} of ${PACKS.length} rules tamed in the Lab.</p>
   <div class="grid shelf">${PACKS.map(p => RP(p.id).mastered ? `<div class="gremlin"><div class="e">${p.emoji}</div><div class="n" style="word-break:normal">${esc(p.name)}</div></div>` : `<div class="gremlin"><div class="e egg">${p.emoji}</div><div class="n"><span class="q">?</span></div></div>`).join('')}</div>`, 'shelf');
  app.querySelectorAll('[data-say]').forEach(e => e.onclick = () => wordCard(e.dataset.say));
}

/* ---------- settings ---------- */
function settings() {
  const s = S.settings;
  shell(`<h1>Settings</h1>
   <div class="card">
    <div class="field"><label>Speak words aloud</label><input type="checkbox" id="sSpeak" ${s.speak ? 'checked' : ''}></div>
    <div class="field"><label>Speaking speed</label><input type="range" id="sRate" min="0.5" max="1.1" step="0.05" value="${s.rate}"></div>
    <div class="field"><label>Sound effects</label><input type="checkbox" id="sSound" ${s.sound ? 'checked' : ''}></div>
    <div class="field"><label>Words per batch</label><input type="number" id="sBatch" min="3" max="12" value="${s.batch}"></div>
    <button class="btn small" id="testVoice">🔊 Test voice</button>
    ${installEvt ? '<button class="btn small primary" id="inst">Install app</button>' : ''}</div>
   <h3>🃏 Flashcard words</h3>
   <div class="card"><p class="sub">Words already learned with flashcards. They count as tamed straight away and turn up in check-ups to make sure they stick. Type or paste them (one per line, or separated by commas), or upload a text or CSV file. Words that aren't on the list are added to it.</p>
    <textarea id="flashIn" placeholder="necessary, rhythm, yacht" spellcheck="false"></textarea>
    <div class="row"><button class="btn small primary" id="flashAdd">Add as tamed</button><button class="btn small" id="voiceGo">🎤 Say them</button><label class="btn small" style="text-align:center">📄 Upload file<input type="file" id="flashFile" accept=".txt,.csv,text/plain,text/csv" hidden></label></div>
    <div id="flashMsg" class="note" style="font-weight:700;margin:6px 0"></div>
    <button class="btn small" id="flashAll">🃏 Mark every word on the list as tamed</button>
    <div class="field"><label for="sChecks">Check-ups per day</label><input type="number" id="sChecks" min="0" max="10" value="${s.checks}"></div>
    ${flashList()}</div>
   <h3>Your own word list</h3>
   <div class="card"><p class="sub">One word per line. Optional: put <b>[brackets]</b> round the tricky letters (<code>ne[c]e[ss]ary</code>) and add a hint after <b>|</b> (<code>equip|equipped, equipment</code>). Plain lists work too.</p>
    <textarea id="custom" placeholder="necessary&#10;rhythm&#10;..." spellcheck="false">${esc(s.custom)}</textarea>
    <button class="btn small primary" id="saveList">Use this list</button> <button class="btn small" id="builtin">Use the built-in list (${BUILTIN.length} words)</button></div>
   <h3>Progress</h3>
   <div class="card"><p class="sub">Progress is saved on this device only. To move it to another device, copy the backup code and paste it there. The code includes Sentences progress and finished sentences too.</p>
    <textarea id="backup" spellcheck="false">${esc(backupText())}</textarea>
    <button class="btn small" id="copyB">Copy backup</button> <button class="btn small" id="restoreB">Restore from the box above</button>
    <button class="btn small ghost" id="reset">Reset all progress…</button></div>
   <p class="mute center">Word Gremlins · version 10 · works offline once installed</p>`, 'settings');
  $('#sSpeak').onchange = e => { s.speak = e.target.checked; save(); };
  $('#sRate').onchange = e => { s.rate = +e.target.value; save(); };
  $('#sSound').onchange = e => { s.sound = e.target.checked; save(); };
  $('#sBatch').onchange = e => { s.batch = Math.max(3, Math.min(12, +e.target.value || 6)); if (!Object.values(S.words).some(p => p.days.length || p.stage)) S.unlocked = Math.min(LIST.length, s.batch); save(); };
  $('#sChecks').onchange = e => { s.checks = Math.max(0, Math.min(10, Math.round(+e.target.value) || 0)); save(); };
  $('#flashAdd').onclick = () => { const r = importFlash($('#flashIn').value); $('#flashIn').value = ''; showFlash(r); };
  $('#flashFile').onchange = e => { const f = e.target.files[0]; if (!f) return; f.text().then(txt => showFlash(importFlash(txt))); };
  wireFlashList();
  $('#voiceGo').onclick = () => { view = 'voice'; render(); };
  $('#flashAll').onclick = () => { const b = $('#flashAll'); if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Tap again to mark all of them as tamed'; return; } const n = markAllFlash('allFlash100'); delete S.allNote; save(); settings(); $('#flashMsg').textContent = n ? `✔ ${n} more words marked as tamed` : '✔ Every word on the list was already tamed'; };
  $('#testVoice').onclick = () => speak('necessary');
  if ($('#inst')) $('#inst').onclick = () => installEvt.prompt();
  $('#saveList').onclick = () => { s.custom = $('#custom').value; resetBatches(); save(); view = 'home'; render(); };
  $('#builtin').onclick = () => { s.custom = ''; resetBatches(); save(); view = 'home'; render(); };
  $('#copyB').onclick = () => { $('#backup').select(); try { navigator.clipboard.writeText($('#backup').value); } catch (e) { document.execCommand('copy'); } };
  $('#restoreB').onclick = () => { try { const o = JSON.parse($('#backup').value); if (!o || !o.words || !o.settings) throw 0; if (o._glow) { try { localStorage.setItem(GLOWKEY, JSON.stringify(o._glow)); } catch (e) { } if (glowFrame) { glowFrame.remove(); glowFrame = null; } } delete o._glow; S = Object.assign(defaults(), o); buildList(); updateBoss(); save(); view = 'home'; render(); } catch (e) { $('#restoreB').textContent = 'That backup code did not look right'; setTimeout(() => { const b = $('#restoreB'); if (b) b.textContent = 'Restore from the box above'; }, 2500); } };
  $('#reset').onclick = () => { const r = $('#reset'); if (!r.dataset.sure) { r.dataset.sure = '1'; r.textContent = 'Tap again to erase all progress'; r.style.color = 'var(--bad)'; setTimeout(() => { if (r.isConnected) { delete r.dataset.sure; r.textContent = 'Reset all progress…'; r.style.color = ''; } }, 4000); return; } { const keep = S.settings; S = defaults(); S.settings = keep; buildList(); save(); view = 'home'; render(); } };
}
function flashList() {
  const fl = LIST.filter(w => P(w).flash);
  if (!fl.length) return '';
  return `<details><summary>${fl.length} flashcard word${fl.length > 1 ? 's' : ''}</summary><p class="sub">Tap ✕ to take a word off the flashcard list. It goes back to normal training.</p><div class="reveal">${fl.map(w => `<span class="chip">${P(w).mastered ? '' : '🏃 '}${esc(w.word)} <button class="x" style="width:26px;height:26px;font-size:13px;box-shadow:none" data-unflash="${esc(w.word)}" aria-label="Remove ${esc(w.word)}">✕</button></span>`).join('')}</div><p class="sub" style="margin-top:8px">🏃 = escaped in a check-up and back in training.</p></details>`;
}
function wireFlashList() {
  app.querySelectorAll('[data-unflash]').forEach(b => b.onclick = () => {
    const p = S.words[b.dataset.unflash]; if (!p) return;
    Object.assign(p, { flash: false, mastered: false, days: [], stage: 0, lastCredit: '', lastSeen: '', lastStageDay: '' });
    S.champion = false; S.bossReady = false; updateBoss(); save(); settings();
    const d = document.querySelector('details'); if (d) d.open = true;
  });
}
function importFlash(text) {
  const t = today(), r = { tamed: [], added: [], already: [], bad: [] };
  const items = String(text).split(/[\n\r,;\t]+/).map(x => x.trim()).filter(Boolean);
  const seen = new Set();
  for (const raw of items) {
    const e = parseEntry(raw); const w0 = e.word.replace(/[^a-z'-]/g, '');
    if (!w0 || w0.length < 2 || w0 !== e.word || seen.has(w0)) { if (raw && !seen.has(w0)) r.bad.push(raw); continue; }
    seen.add(w0);
    if (!BY[w0]) { S.settings.extra = (S.settings.extra || []).concat(raw); r.added.push(w0); }
  }
  buildList();
  for (const w0 of seen) {
    const p = S.words[w0]; if (!p) continue;
    if (p.mastered) { if (!r.added.includes(w0)) r.already.push(w0); continue; }
    Object.assign(p, { flash: true, mastered: true, days: [t, t, t], stage: 3, lastCredit: t, lastSeen: '', lastStageDay: t });
    if (!r.added.includes(w0)) r.tamed.push(w0);
  }
  S.champion = false; updateBoss();
  if (LIST.every(w => P(w).mastered) && !S.bossReady) S.champion = S.unlocked >= LIST.length;
  save(); return r;
}
function showFlash(r) {
  const parts = [];
  if (r.tamed.length) parts.push(`${r.tamed.length} marked as tamed`);
  if (r.added.length) parts.push(`${r.added.length} new word${r.added.length > 1 ? 's' : ''} added (${r.added.join(', ')})`);
  if (r.already.length) parts.push(`${r.already.length} already tamed`);
  if (r.bad.length) parts.push(`skipped: ${r.bad.slice(0, 5).join(', ')}`);
  settings();
  $('#flashMsg').textContent = parts.length ? '✔ ' + parts.join(' · ') : 'No words found.';
  $('#flashMsg').scrollIntoView({ block: 'center' });
}
const GLOWKEY = 'sentence-glow-up-v1';
function backupText() { let g = null; try { g = JSON.parse(localStorage.getItem(GLOWKEY) || 'null'); } catch (e) { } return JSON.stringify(g ? Object.assign({}, S, { _glow: g }) : S); }
function resetBatches() { S.unlocked = S.settings.batch; S.batchStart = 0; S.bossReady = false; S.champion = false; buildList(); updateBoss(); }

/* ---------- question scaffolding ---------- */
function qScreen(ctx, body) {
  app.innerHTML = `<main class="q"><div class="top"><button class="x" id="quit" aria-label="Quit">✕</button><div class="meta">${ctx.meta}<br>${ctx.sub || ''}</div><div class="chip">⭐ ${S.stars}</div></div>
   <div class="gr">${ctx.w.emoji}</div><h2 class="prompt">${ctx.prompt}</h2><div id="body">${body}</div><div id="fb"></div></main>`;
  $('#quit').onclick = () => { try { speechSynthesis.cancel(); } catch (e) { } view = 'home'; sess = boss = null; render(); };
}
function typeBox(ctx, placeholder) {
  return `<input id="ans" type="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="done" placeholder="${placeholder}"><button class="btn primary" id="check">Check</button>`;
}
function wireType(ctx) {
  const go = () => { const v = $('#ans').value.trim().toLowerCase(); if (!v) return; answered(ctx, v === ctx.w.word, v); };
  $('#check').onclick = go; $('#ans').onkeydown = e => { if (e.key === 'Enter') go(); }; $('#ans').focus();
}
function answered(ctx, ok, typed) {
  beep(ok);
  const msg = ctx.onAnswer(ok);
  const body = $('#body'); body.classList.add('dim'); body.querySelectorAll('input,button').forEach(e => e.disabled = true);
  const fb = $('#fb'), w = ctx.w;
  if (ok || ctx.gentle) {
    fb.innerHTML = `<div class="fb ok"><div class="big">${ok ? '✔ ' + (ctx.okText || 'Correct!') : 'Nearly there! We\'ll go again.'}</div><div class="word">${wordMarked(w)}</div>${w.hint ? `<div class="note">${esc(w.hint)}</div>` : ''}${meanNote(w.word)}<div class="note">${msg || ''}</div><button class="btn primary" id="next">Next →</button></div>`;
    $('#next').onclick = ctx.next; $('#next').focus();
    if (ok && msg && /Tamed/.test(msg)) confetti([w.emoji, '⭐', '🎉']);
  } else {
    const d = typed ? diffHTML(w.word, typed) : { a: wordMarked(w), b: '' };
    fb.innerHTML = `<div class="fb bad"><div class="big">Not quite</div><div class="word">${d.a}</div>${typed ? `<div class="you">You wrote: ${d.b}</div>` : ''}${w.hint ? `<div class="note">${esc(w.hint)}</div>` : ''}${meanNote(w.word)}<div class="note">${msg || ''}</div>
     <label for="fix">Now type it correctly:</label><input id="fix" type="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"><button class="btn primary" id="next" disabled>Next →</button></div>`;
    const fix = $('#fix'), nx = $('#next');
    fix.oninput = () => { nx.disabled = fix.value.trim().toLowerCase() !== w.word; };
    fix.onkeydown = e => { if (e.key === 'Enter' && !nx.disabled) ctx.next(); };
    nx.onclick = ctx.next; fix.focus();
  }
  fb.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}
function diffHTML(a, b) {
  const n = a.length, m = b.length, dp = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const ma = new Array(n).fill(false), mb = new Array(m).fill(false); let i = 0, j = 0;
  while (i < n && j < m) { if (a[i] === b[j]) { ma[i] = mb[j] = true; i++; j++; } else if (dp[i + 1][j] >= dp[i][j + 1]) i++; else j++; }
  return { a: [...a].map((c, k) => ma[k] ? esc(c) : `<span class="miss">${esc(c)}</span>`).join(''), b: [...b].map((c, k) => mb[k] ? esc(c) : `<span class="extra">${esc(c)}</span>`).join('') };
}
const hearBtns = w => `<div class="row" style="justify-content:center"><button class="btn small" id="hear">🔊 Hear it</button><button class="btn small ghost" id="slow">🐢 Slowly</button></div>`;
function wireHear(w) { const h = $('#hear'); if (!h) return; if (!canSpeak()) { h.style.display = 'none'; $('#slow').style.display = 'none'; return; } h.onclick = () => speak(w.word); $('#slow').onclick = () => speak(w.word, true); }

/* ---------- the four rounds ---------- */
function qBuild(ctx) {
  const w = ctx.w, L = [...w.word]; ctx.prompt = 'Look closely, then build it';
  qScreen(ctx, `<div id="peek"><div class="bigword">${wordMarked(w)}</div>${meanNote(w.word)}<div class="bar"><i id="fill" style="transition:width 5s linear"></i></div><button class="btn" id="ready">I've got it →</button>${hearBtns(w)}</div>`);
  wireHear(w); speak(w.word);
  requestAnimationFrame(() => requestAnimationFrame(() => { const f = $('#fill'); if (f) f.style.width = '100%'; }));
  const timer = setTimeout(build, 5000); $('#ready').onclick = () => { clearTimeout(timer); build(); };
  function build() {
    if (!$('#peek')) return;
    let tiles = shuffle(L); if (L.length > 1) while (tiles.join('') === w.word) tiles = shuffle(L);
    let pos = 0, wrong = 0;
    $('.prompt').textContent = 'Tap the letters in order';
    $('#body').innerHTML = `<div class="slots">${L.map(() => '<span class="slot"></span>').join('')}</div><div class="tiles">${tiles.map((c, i) => `<button class="tile" data-i="${i}">${esc(c)}</button>`).join('')}</div><div id="peekshow" class="bigword" style="display:none">${wordMarked(w)}</div><div class="row" style="justify-content:center"><button class="btn small ghost" id="again">👀 Peek again (costs a point)</button></div>${hearBtns(w)}`;
    wireHear(w);
    const slots = [...document.querySelectorAll('.slot')];
    $('#again').onclick = () => { wrong++; const s = $('#peekshow'); s.style.display = 'block'; setTimeout(() => s.style.display = 'none', 2500); };
    document.querySelectorAll('.tile').forEach(t => t.onclick = () => {
      if (t.textContent === L[pos]) { slots[pos].textContent = t.textContent; t.disabled = true; pos++; if (pos === L.length) setTimeout(() => answered(ctx, wrong <= 2, null), 250); }
      else { wrong++; t.classList.remove('shake'); void t.offsetWidth; t.classList.add('shake'); beep(false); }
    });
  }
}
function qGhost(ctx) {
  const w = ctx.w, L = [...w.word], p = P(w); ctx.prompt = 'Fill in the ghost letters';
  const want = Math.min(L.length - 1, Math.max(2, Math.round(L.length * (0.35 + 0.1 * p.days.length))));
  const tricky = shuffle(L.map((_, i) => i).filter(i => w.marks[i])), rest = shuffle(L.map((_, i) => i).filter(i => !w.marks[i]));
  const hid = new Set(tricky.concat(rest).slice(0, want));
  qScreen(ctx, `<div class="slots">${L.map((c, i) => hid.has(i) ? '<span class="slot blank"></span>' : `<span class="slot">${esc(c)}</span>`).join('')}</div>${hearBtns(w)}${typeBox(ctx, 'Type the whole word')}`);
  wireHear(w); wireType(ctx);
}
function mutants(w) {
  const L = w.word, out = new Set(), idx = L.split('').map((_, i) => i).filter(i => w.marks[i]); const pool = idx.length ? idx : L.split('').map((_, i) => i);
  const V = 'aeiou', cons = c => /[a-z]/.test(c) && !V.includes(c);
  const tries = [
    i => L[i] === L[i + 1] ? L.slice(0, i) + L.slice(i + 1) : null,
    i => i > 0 && cons(L[i]) && L[i] !== L[i + 1] && L[i] !== L[i - 1] ? L.slice(0, i + 1) + L[i] + L.slice(i + 1) : null,
    i => L.slice(i, i + 2) === 'ei' ? L.slice(0, i) + 'ie' + L.slice(i + 2) : L.slice(i, i + 2) === 'ie' ? L.slice(0, i) + 'ei' + L.slice(i + 2) : null,
    i => i < L.length - 1 && L[i] !== L[i + 1] ? L.slice(0, i) + L[i + 1] + L[i] + L.slice(i + 2) : null,
    i => V.includes(L[i]) ? L.slice(0, i) + shuffle(V.split('').filter(v => v !== L[i]))[0] + L.slice(i + 1) : null,
    i => L.length > 3 ? L.slice(0, i) + L.slice(i + 1) : null,
    i => L[i] === 'c' ? L.slice(0, i) + 's' + L.slice(i + 1) : L[i] === 's' ? L.slice(0, i) + 'c' + L.slice(i + 1) : null,
  ];
  for (const i of shuffle(pool)) for (const t of shuffle(tries)) { const r = t(i); if (r && r !== L) out.add(r); }
  if (out.size < 2) for (let i = 1; i < L.length - 1 && out.size < 4; i++) out.add(L.slice(0, i) + L[i + 1] + L[i] + L.slice(i + 2));
  out.delete(L); return shuffle([...out]).slice(0, 2);
}
function qSpot(ctx) {
  const w = ctx.w; ctx.prompt = 'Which spelling is right?';
  const opts = shuffle([w.word, ...mutants(w)]);
  qScreen(ctx, `<div class="opts">${opts.map(o => `<button class="opt" data-v="${esc(o)}">${esc(o)}</button>`).join('')}</div>`);
  document.querySelectorAll('.opt').forEach(b => b.onclick = () => { const ok = b.dataset.v === w.word; document.querySelectorAll('.opt').forEach(x => { if (x.dataset.v === w.word) x.classList.add('right'); }); if (!ok) b.classList.add('wrong'); answered(ctx, ok, ok ? null : b.dataset.v); });
}
function qWrite(ctx) {
  const w = ctx.w; ctx.prompt = canSpeak() ? 'Listen, then write it' : 'Write the word';
  const hintTxt = canSpeak() ? '' : `<div class="slots">${[...w.word].map((c, i) => i === 0 ? `<span class="slot">${esc(c)}</span>` : '<span class="slot blank"></span>').join('')}</div><p class="center mute">Speech isn't available here, so here's the first letter.</p>`;
  qScreen(ctx, `${hintTxt}${hearBtns(w)}${typeBox(ctx, 'Type the word')}`);
  wireHear(w); wireType(ctx); speak(w.word);
}

/* ---------- training session ---------- */
function newDayPrep(w) { const p = P(w), t = today(); if (p.lastStageDay !== t) { p.stage = p.days.length > 0 ? 2 : Math.min(p.stage, 2); p.lastStageDay = t; } }
function dueChecks() {
  const t = today();
  const due = shuffle(LIST.filter(w => { const p = P(w); return p.mastered && p.lastSeen !== t && ((p.flash && !p.lastSeen) || (p.days[p.days.length - 1] !== t && (!p.lastSeen || dayDiff(p.lastSeen, t) >= 2))); }));
  return due.sort((a, b) => (P(a).lastSeen || '').localeCompare(P(b).lastSeen || ''));
}
function pickAmbush() {
  const t = today();
  return dueChecks().slice(0, S.settings.checks);
}
function startSession(mode) {
  const t = today(); let queue, amb = [];
  if (mode === 'checkup') { queue = []; amb = pickAmbush(); }
  else if (mode === 'daily') { queue = shuffle(active().filter(w => P(w).lastCredit !== t)); queue.forEach(newDayPrep); if (!S.bossReady) amb = pickAmbush(); }
  else { queue = shuffle(unlockedWords().filter(w => !P(w).mastered)).concat(shuffle(unlockedWords().filter(w => P(w).mastered)).slice(0, 4)).slice(0, 8); }
  sess = { mode, queue, ambush: amb, asked: {}, last: '', ans: 0, stats: { stars: 0, credited: [], mastered: [], escaped: [], parked: [] }, startStars: S.stars };
  save(); nextQ();
}
function nextQ() {
  let w, amb = false;
  if (sess.queue.length) { const i = sess.queue.length > 1 && sess.queue[0].word === sess.last ? 1 : 0; w = sess.queue.splice(i, 1)[0]; }
  else if (sess.ambush.length) { w = sess.ambush.shift(); amb = true; }
  else return finishSession();
  sess.last = w.word;
  const stage = amb ? 3 : sess.mode === 'practice' ? 2 + rnd(2) : P(w).stage;
  const left = sess.queue.length + 1;
  const ctx = {
    w, stage, amb, gentle: stage === 0 && !amb && sess.mode !== 'practice',
    meta: amb ? '👻 Ambush! A tamed gremlin is back' : sess.mode === 'practice' ? 'Practice' : `Round ${stage + 1} of 4 · ${NAMES[stage]}`,
    sub: amb ? '' : `${left} to go`,
    onAnswer: ok => grade(w, stage, ok, amb),
    next: () => { afterAnswer(w, amb); nextQ(); }
  };
  curQ = { w, stage }; [qBuild, qGhost, qSpot, qWrite][stage](ctx);
}
function grade(w, stage, ok, amb) {
  const p = P(w), t = today(); sess.ans++; let msg = '', stars = 0;
  if (sess.mode === 'practice') { if (ok) stars = 2; S.stars += stars; sess.stats.stars += stars; save(); return ok ? '+2 ⭐' : ''; }
  if (amb) {
    if (ok) { p.lastSeen = t; stars = 5; msg = 'Still tamed! +5 ⭐'; (sess.checked = sess.checked || []).push(w); }
    else { p.mastered = false; p.days = p.days.slice(0, 2); p.stage = 2; p.lastStageDay = t; S.bossReady = false; sess.stats.escaped.push(w); msg = 'It escaped! It needs a bit more training.'; }
  } else {
    sess.asked[w.word] = (sess.asked[w.word] || 0) + 1;
    if (ok) {
      stars = [2, 4, 6, 10][stage];
      if (stage < 3) p.stage = stage + 1;
      else if (p.lastCredit !== t) {
        p.lastCredit = t; p.days.push(t); sess.stats.credited.push(w);
        if (p.days.length >= 3) { p.mastered = true; p.lastSeen = t; sess.stats.mastered.push(w); msg = 'Tamed for good! 🎉'; }
        else msg = `Day ${p.days.length} of 3 ✔`;
      }
      msg += (msg ? ' · ' : '') + `+${stars} ⭐`;
    } else { p.misses++; p.stage = Math.max(0, stage - 1); msg = stage === 0 ? '' : 'Back one round to build it up again.'; }
  }
  S.stars += stars; sess.stats.stars += stars; updateBoss(); save(); return msg;
}
function afterAnswer(w, amb) {
  if (sess.mode !== 'daily' || amb) return;
  const p = P(w);
  if (!p.mastered && p.lastCredit !== today()) { if ((sess.asked[w.word] || 0) < 8) sess.queue.push(w); else if (!sess.stats.parked.includes(w)) sess.stats.parked.push(w); }
}
function finishSession() {
  const st = sess.stats, t = today();
  if (sess.ans > 0 && sess.mode !== 'practice') { const last = S.streak.last; if (last !== t) { S.streak.count = last && dayDiff(last, t) === 1 ? S.streak.count + 1 : 1; S.streak.last = t; } }
  updateBoss(); save();
  const chips = l => `<div class="reveal">${l.map(w => `<span class="chip">${w.emoji} ${esc(w.word)}</span>`).join('')}</div>`;
  if (sess.ans === 0) { app.innerHTML = `<main class="center"><div class="gr">😴</div><h2>Nothing to train right now</h2><p class="mute">Come back tomorrow, or try some extra practice.</p><button class="btn primary" id="hm">Back</button></main>`; $('#hm').onclick = () => { view = 'home'; render(); }; sess = null; return; }
  app.innerHTML = `<main class="center"><div class="gr">🎉</div><h1>${sess.mode === 'practice' ? 'Practice done!' : sess.mode === 'checkup' ? 'Check-up done!' : 'Training complete!'}</h1>
   <div class="card"><div class="stat">+${st.stars} ⭐</div><div class="mute">🔥 ${S.streak.count}-day streak</div></div>
   ${st.mastered.length ? `<div class="card"><b>Tamed today!</b>${chips(st.mastered)}</div>` : ''}
   ${st.credited.length && !st.mastered.length ? `<div class="card"><b>${st.credited.length} word${st.credited.length > 1 ? 's' : ''} got a day ticked off</b></div>` : ''}
   ${st.escaped.length ? `<div class="card"><b>Escaped gremlins</b> (back in training)${chips(st.escaped)}</div>` : ''}
   ${sess.checked && sess.checked.length ? `<div class="card"><b>Still tamed</b>${chips(sess.checked)}</div>` : ''}
   ${st.parked.length ? `<div class="card"><b>Tricky ones: we'll try again tomorrow</b>${chips(st.parked)}</div>` : ''}
   ${S.bossReady ? '<button class="btn boss" id="bb">⚔️ Boss battle unlocked!</button>' : ''}<button class="btn ${S.bossReady ? '' : 'primary'}" id="hm">Done</button></main>`;
  if (st.mastered.length) confetti(['🎉', '⭐', ...st.mastered.map(w => w.emoji)]);
  $('#hm').onclick = () => { view = 'home'; render(); }; if ($('#bb')) $('#bb').onclick = startBoss; sess = null;
}

/* ---------- boss ---------- */
function startBoss() {
  const words = shuffle(LIST.slice(S.batchStart, S.unlocked));
  boss = { words, i: 0, hearts: 3, missed: [] }; bossNext();
}
function bossNext() {
  if (boss.hearts <= 0) return bossEnd(false);
  if (boss.i >= boss.words.length) return bossEnd(true);
  const w = boss.words[boss.i];
  const ctx = {
    w, stage: 3, okText: 'Direct hit!', meta: `👹 Boss battle · ${'❤️'.repeat(boss.hearts)}${'🖤'.repeat(3 - boss.hearts)}`,
    sub: `Boss health: ${'█'.repeat(boss.words.length - boss.i)}${'░'.repeat(boss.i)}`,
    onAnswer: ok => { if (ok) { P(w).lastSeen = today(); S.stars += 10; return 'The boss staggers! +10 ⭐'; } boss.hearts--; boss.missed.push(w); return 'Ouch! You lost a heart.'; },
    next: () => { boss.i++; bossNext(); }
  };
  curQ = { w, stage: 3 }; qWrite(ctx);
}
function bossEnd(win) {
  const b = boss; boss = null;
  if (win) {
    S.stars += 50; S.bossReady = false;
    if (S.unlocked >= LIST.length) S.champion = true; else { S.batchStart = S.unlocked; S.unlocked = Math.min(LIST.length, S.unlocked + S.settings.batch); }
    save(); confetti(['🏆', '⭐', '🎉', '👹']);
    app.innerHTML = `<main class="center"><div class="gr">🏆</div><h1>Boss defeated!</h1><p>+50 ⭐</p><p class="mute">${S.champion ? 'You have tamed every gremlin!' : 'A new batch of gremlins has appeared.'}</p><button class="btn primary" id="hm">Meet the new gremlins</button></main>`;
  } else {
    b.missed.forEach(w => { const p = P(w); p.mastered = false; p.days = p.days.slice(0, 2); p.stage = 2; p.lastStageDay = today(); });
    S.bossReady = false; save();
    app.innerHTML = `<main class="center"><div class="gr">💥</div><h1>The boss got away!</h1><p class="mute">These gremlins need another day of training:</p><div class="reveal">${b.missed.map(w => `<span class="chip">${w.emoji} ${esc(w.word)}</span>`).join('')}</div><button class="btn primary" id="hm">Back to training</button></main>`;
  }
  $('#hm').onclick = () => { view = 'home'; render(); };
}

/* ---------- spelling lab: rule & homophone gremlins ---------- */
const pick = a => a[rnd(a.length)];
const yied = b => /[^aeiou]y$/.test(b) ? b.slice(0, -1) + 'ied' : b + 'ed';
const norm = s => String(s).trim().toLowerCase().replace(/[‘’`´]/g, "'");
const RULE_ADD_ED = 'Just add -ed', RULE_ADD_D = 'Just add -d', RULE_DBL = 'Double the last letter, add -ed', RULE_Y = 'Change y to i, add -ed';

const Y_CONS = ['cry', 'dry', 'try', 'fry', 'spy', 'carry', 'hurry', 'worry', 'copy', 'marry', 'bury', 'study', 'empty', 'deny', 'reply', 'apply', 'rely', 'supply', 'envy', 'multiply', 'tidy', 'pity'];
const Y_VOW = ['play', 'stay', 'enjoy', 'obey', 'destroy', 'delay', 'annoy', 'pray', 'spray', 'employ', 'sway'];
const ED = {
  plain: ['jump', 'walk', 'look', 'help', 'crash', 'laugh', 'rain', 'kick', 'wish', 'paint', 'climb', 'shout', 'visit', 'open', 'happen', 'enter', 'offer', 'order', 'listen', 'gather', 'answer', 'remember', 'garden', 'fix', 'mix', 'relax', 'snow', 'show', 'allow'],
  e: ['bake', 'smile', 'hope', 'dance', 'decide', 'arrive', 'change', 'chase', 'invite', 'like', 'rescue', 'believe', 'scare', 'wave', 'close', 'share', 'tape', 'race'],
  dbl: ['stop', 'hop', 'plan', 'drop', 'clap', 'grab', 'skip', 'rob', 'chat', 'beg', 'nod', 'shop', 'slip', 'trip', 'hug', 'jog', 'tap', 'wag', 'admit', 'prefer', 'occur', 'refer', 'regret'],
  ukl: ['travel', 'cancel', 'label', 'marvel', 'signal', 'quarrel', 'level', 'model'],
  y: ['cry', 'carry', 'hurry', 'worry', 'copy', 'study', 'reply', 'tidy', 'play', 'enjoy', 'stay', 'destroy']
};
const ED_NOTE = {
  visit: 'VIS-it: the beat is at the start, so don\'t double the t.', open: 'O-pen: the beat is at the start, so don\'t double the n.',
  happen: 'HAP-pen: the beat is at the start, so don\'t double the n.', enter: 'EN-ter: the beat is at the start, so don\'t double the r.',
  offer: 'OF-fer: the beat is at the start, so don\'t double the r.', order: 'OR-der: the beat is at the start, so don\'t double the r.',
  listen: 'LIS-ten: the beat is at the start, so don\'t double the n.', gather: 'GATH-er: the beat is at the start, so don\'t double the r.',
  answer: 'AN-swer: the beat is at the start, so don\'t double the r.', remember: 're-MEM-ber: the beat isn\'t on the end, so don\'t double the r.',
  garden: 'GAR-den: the beat is at the start, so don\'t double the n.',
  fix: 'Never double w, x or y.', mix: 'Never double w, x or y.', relax: 'Never double w, x or y.', snow: 'Never double w, x or y.', show: 'Never double w, x or y.', allow: 'Never double w, x or y.',
  admit: 'ad-MIT: the beat is on the end, so double the t.', prefer: 'pre-FER: the beat is on the end, so double the r.',
  occur: 'oc-CUR: the beat is on the end, so double the r.', refer: 're-FER: the beat is on the end, so double the r.', regret: 're-GRET: the beat is on the end, so double the t.'
};
function edForm(cat, b) { return cat === 'plain' ? b + 'ed' : cat === 'e' ? b + 'd' : cat === 'dbl' ? b + b.slice(-1) + 'ed' : cat === 'ukl' ? b + 'led' : yied(b); }
function edRule(cat, b) { return cat === 'plain' ? RULE_ADD_ED : cat === 'e' ? RULE_ADD_D : cat === 'dbl' || cat === 'ukl' ? RULE_DBL : /[^aeiou]y$/.test(b) ? RULE_Y : RULE_ADD_ED; }
function edExplain(cat, b) {
  const f = edForm(cat, b);
  if (cat === 'y') return yExplain(b);
  const base = { plain: 'Just add <b>-ed</b>.', e: `<b>${b}</b> already ends in <b>e</b>, so just add <b>-d</b>.`, dbl: `Short vowel + one consonant at the end, so double it: <b>${f}</b>.`, ukl: `In British spelling, an <b>l</b> after one vowel doubles: <b>${f}</b>.` }[cat];
  const extra = ED_NOTE[b] || (b === 'hope' ? 'Compare: hop → hopped (short o), hope → hoped (long o).' : b === 'hop' ? 'Compare: hope → hoped (long o), hop → hopped (short o).' : '');
  return base + (extra ? '<br>' + extra : '');
}
function yExplain(b) {
  const prev = b[b.length - 2];
  return /[^aeiou]y$/.test(b)
    ? `<b>${prev}</b>y: y comes after a consonant, so change <b>y</b> to <b>i</b> and add <b>-ed</b>: ${b} → <b>${yied(b)}</b>.`
    : `<b>${prev}</b>y: y comes after a vowel, so keep the y and just add <b>-ed</b>: ${b} → <b>${yied(b)}</b>.`;
}
function wrongEds(b, right) {
  const c = [b + 'ed', b + 'd', b + b.slice(-1) + 'ed', b.slice(0, -1) + 'ied', b.slice(0, -1) + 'ed', b.endsWith('e') ? b.slice(0, -1) + 'ed' : null, b.endsWith('e') ? b + 'ed' : null];
  return shuffle([...new Set(c.filter(x => x && x !== right && !(x.endsWith('ied') && !b.endsWith('y'))))]).slice(0, 2);
}

const CIOUS = [
  { w: 'spacious', root: 'space', clue: 'having lots of room' }, { w: 'gracious', root: 'grace', clue: 'kind and polite' },
  { w: 'vicious', root: 'vice', clue: 'fierce and cruel' }, { w: 'malicious', root: 'malice', clue: 'meaning to cause harm' },
  { w: 'suspicious', root: 'suspicion', clue: 'not trusting someone' }, { w: 'precious', clue: 'worth a lot; much loved' },
  { w: 'delicious', clue: 'tasting very good' }, { w: 'conscious', clue: 'awake and aware', note: 'Watch the <b>sc</b>: con-<b>sc</b>ious.' },
  { w: 'ferocious', clue: 'fierce and wild' }, { w: 'atrocious', clue: 'very bad' },
  { w: 'ambitious', root: 'ambition', clue: 'wanting to succeed' }, { w: 'cautious', root: 'caution', clue: 'careful to avoid danger' },
  { w: 'fictitious', root: 'fiction', clue: 'made up, not real' }, { w: 'infectious', root: 'infection', clue: 'easily spread' },
  { w: 'nutritious', root: 'nutrition', clue: 'full of goodness to eat' }, { w: 'superstitious', root: 'superstition', clue: 'believing in luck and omens' },
  { w: 'anxious', clue: 'worried', note: 'The odd one out: <b>anxious</b> ends in <b>-xious</b>.' }
];
const sufOf = w => w.endsWith('xious') ? '-xious' : w.endsWith('tious') ? '-tious' : '-cious';
function ciousExplain(it) {
  const s = sufOf(it.w), stem = it.w.slice(0, -5);
  let t = it.root
    ? (/ce$/.test(it.root) ? `<b>${it.root}</b> ends in <b>-ce</b>, so it's ${stem}<b>cious</b>.` : /cion$/.test(it.root) ? `<b>${it.root}</b> has a <b>c</b>, so it's ${stem}<b>cious</b>.` : `<b>${it.root}</b> ends in <b>-tion</b>, so it's ${stem}<b>tious</b>.`)
    : (s === '-xious' ? '' : `No root word to help with this one. Just learn it: ${stem}<b>${s.slice(1)}</b>.`);
  return t + (it.note ? (t ? '<br>' : '') + it.note : '');
}

const HOMO = {
  there: {
    words: ['there', 'their', "they're"],
    tips: { there: '<b>there</b> is a place. It has <b>here</b> inside it: t<b>here</b>.', their: '<b>their</b> means it belongs to them. It has <b>heir</b> inside it, and an heir owns things.', "they're": "<b>they're</b> = <b>they are</b>. The apostrophe takes the place of the missing <b>a</b>." },
    s: [['Put the box over ___.', 'there'], ['___ is a fox in the garden.', 'there'], ['Is anybody ___?', 'there'], ['___ were three cakes left.', 'there'], ['We left our bikes over ___ by the gate.', 'there'],
      ['The children grabbed ___ coats.', 'their'], ['The twins forgot ___ lunchboxes.', 'their'], ['Birds build ___ nests in spring.', 'their'], ['My neighbours painted ___ door red.', 'their'], ['The players cheered for ___ captain.', 'their'],
      ["___ going to the park after school.", "they're"], ["I think ___ late again.", "they're"], ["Look at those puppies. ___ so tiny!", "they're"], ["___ not allowed to run in the corridor.", "they're"], ["Ask them if ___ coming to the party.", "they're"]]
  },
  your: {
    words: ['your', "you're"],
    tips: { your: '<b>your</b> means it belongs to you.', "you're": "<b>you're</b> = <b>you are</b>. Say \"you are\" in the gap. If it makes sense, use <b>you're</b>." },
    s: [['Don\'t forget ___ coat.', 'your'], ['Is this ___ pencil case?', 'your'], ['Please wash ___ hands.', 'your'], ['___ brother is at the door.', 'your'], ['I like ___ new haircut.', 'your'], ['Tidy ___ bedroom before tea.', 'your'],
      ["___ going to love this book.", "you're"], ["I think ___ right.", "you're"], ["If ___ hungry, have an apple.", "you're"], ["___ the best goalkeeper in the team.", "you're"], ["Tell me when ___ ready.", "you're"], ["___ welcome to join us.", "you're"]]
  },
  of: {
    words: ['of', 'off'],
    tips: { of: '<b>of</b> sounds like "ov": a cup <b>of</b> tea, made <b>of</b> wood.', off: '<b>off</b> is the opposite of <b>on</b>. It sounds like "awf" and has a double <b>f</b>.' },
    s: [['Can I have a glass ___ water?', 'of'], ['She is the tallest ___ the three.', 'of'], ['A bunch ___ flowers sat on the table.', 'of'], ['The chair is made ___ wood.', 'of'], ['Most ___ the class went on the trip.', 'of'], ['I\'m tired ___ waiting.', 'of'],
      ['Please turn ___ the lights.', 'off'], ['The cat jumped ___ the wall.', 'off'], ['Take ___ your muddy boots.', 'off'], ['The rocket blasted ___ at noon.', 'off'], ['My hat blew ___ in the wind.', 'off'], ['He fell ___ his bike.', 'off']]
  },
  to: {
    words: ['to', 'too', 'two'],
    tips: { to: '<b>to</b> is for going somewhere or doing something: go <b>to</b> school, want <b>to</b> play.', too: '<b>too</b> means "also" or "more than enough". It has one <b>o</b> too many!', two: '<b>two</b> is the number 2. It starts with <b>tw</b>, like <b>tw</b>ins and <b>tw</b>elve.' },
    s: [['We walked ___ the shops.', 'to'], ['I want ___ go home.', 'to'], ['Give the book ___ me.', 'to'], ['My dog likes ___ chase balls.', 'to'],
      ['This soup is ___ hot.', 'too'], ['Can I come ___?', 'too'], ['There were ___ many people on the bus.', 'too'], ['I like apples and pears ___.', 'too'],
      ['I have ___ sisters.', 'two'], ['The film starts at ___ o\'clock.', 'two'], ['She ate ___ slices of pizza.', 'two'], ['A bicycle has ___ wheels.', 'two']]
  },
  its: {
    words: ['its', "it's"],
    tips: { its: '<b>its</b> means it belongs to it. Like <b>his</b> and <b>hers</b>, it has no apostrophe.', "it's": "<b>it's</b> = <b>it is</b> or <b>it has</b>. The apostrophe takes the place of the missing letters." },
    s: [['The dog wagged ___ tail.', 'its'], ['The tree lost ___ leaves.', 'its'], ['The school changed ___ uniform.', 'its'], ['Every bird has ___ own song.', 'its'], ['The rabbit hid in ___ burrow.', 'its'],
      ["___ raining again.", "it's"], ["I think ___ time for bed.", "it's"], ["___ been a long day.", "it's"], ["Look, ___ snowing!", "it's"], ["___ my turn next.", "it's"]]
  }
};
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

function homoQ(key, typed) {
  const h = HOMO[key], [sent, ans] = pick(h.s), start = sent.startsWith('___');
  const show = x => start ? cap(x) : x;
  const html = `<div class="sentence">${esc(sent).replace('___', '<span class="gap">?</span>')}</div>`;
  const filled = sent.replace('___', `<b>${esc(show(ans))}</b>`);
  return {
    kind: typed ? 'type' : 'choice', prompt: typed ? 'Type the missing word' : 'Which word fits?', html, answer: ans, options: h.words.map(show), shown: show(ans),
    explain: `${filled}<br>${h.tips[ans]}`, placeholder: 'Type the missing word'
  };
}
function yQ(level) {
  const b = rnd(10) < 7 ? pick(Y_CONS) : pick(Y_VOW), f = yied(b), r = rnd(10);
  if (r < 3 + level * 2) return { kind: 'type', prompt: 'Add <b>-ed</b>', html: `<div class="bigword">${b} + ed</div>`, answer: f, say: f, explain: yExplain(b) };
  return { kind: 'choice', prompt: `Which is the right spelling of <b>${b}</b> + ed?`, html: '', answer: f, options: shuffle([f, ...wrongEds(b, f)]), explain: yExplain(b) };
}
function edQ(level) {
  const cats = ['plain', 'e', 'e', 'dbl', 'dbl', 'dbl', 'ukl', 'y', 'plain'], cat = pick(cats), b = pick(ED[cat]), f = edForm(cat, b), r = rnd(10);
  const ex = edExplain(cat, b);
  if (r < 2) return { kind: 'choice', prompt: `How do you add <b>-ed</b> to <b>${b}</b>?`, html: '', answer: edRule(cat, b), options: [RULE_ADD_ED, RULE_ADD_D, RULE_DBL, RULE_Y], small: true, review: f, explain: `${b} → <b>${f}</b><br>${ex}` };
  if (r < 4 - level) return { kind: 'choice', prompt: `Which is the right spelling of <b>${b}</b> + ed?`, html: '', answer: f, options: shuffle([f, ...wrongEds(b, f)]), explain: ex };
  return { kind: 'type', prompt: 'Add <b>-ed</b>', html: `<div class="bigword">${b} + ed</div>`, answer: f, say: f, explain: ex };
}
function ciousQ(level) {
  const it = pick(CIOUS), stem = it.w.slice(0, -5), s = sufOf(it.w), r = rnd(10);
  const rootLine = it.root ? `<p class="center mute">Root word: <b>${it.root}</b></p>` : '';
  if (r < 6 - level * 2) return { kind: 'choice', prompt: `Which ending? <span class="mute">(${it.clue})</span>`, html: `<div class="bigword">${stem}______</div>${rootLine}`, answer: s, options: s === '-xious' ? ['-cious', '-tious', '-xious'] : ['-cious', '-tious'], review: it.w, explain: `<b>${it.w}</b><br>${ciousExplain(it)}`, say: it.w };
  return { kind: 'type', prompt: `Write the word that means <b>${it.clue}</b>`, html: `${rootLine}<p class="center mute">It ends in -cious, -tious or -xious.</p>`, answer: it.w, say: it.w, explain: ciousExplain(it), placeholder: 'Type the word' };
}

const PACKS = [
  { id: 'yied', group: 'Word endings', name: 'y → ied', emoji: '🦎', eg: 'cry → cried · play → played', gen: (lv) => yQ(lv),
    intro: '<p>When a word ends in <b>y</b>, look at the letter before it.</p><p><b>Consonant + y</b>: change the y to <b>i</b> and add <b>-ed</b>.<br>cry → cr<b>ied</b>, carry → carr<b>ied</b>, hurry → hurr<b>ied</b></p><p><b>Vowel + y</b>: keep the y and add <b>-ed</b>.<br>play → play<b>ed</b>, enjoy → enjoy<b>ed</b></p>' },
  { id: 'ed', group: 'Word endings', name: '-ed endings', emoji: '🐊', eg: 'hope → hoped · hop → hopped', gen: (lv) => edQ(lv),
    intro: '<p><b>Most words</b>: just add -ed. jump → jump<b>ed</b></p><p><b>Ends in e</b>: just add -d. bake → bake<b>d</b></p><p><b>Short vowel + one consonant</b>: double the last letter. stop → sto<b>pp</b>ed<br>For longer words, only double if the beat is on the end: ad-MIT → admi<b>tt</b>ed, but VIS-it → visi<b>t</b>ed.<br>Never double w, x or y: snow → snowed.</p><p><b>British l</b>: travel → trave<b>ll</b>ed</p><p><b>Consonant + y</b>: change y to i. cry → cr<b>ied</b></p>' },
  { id: 'cious', group: 'Word endings', name: '-cious & -tious', emoji: '🦑', eg: 'space → spacious · caution → cautious', gen: (lv) => ciousQ(lv),
    intro: '<p>Look for the <b>root word</b>.</p><p>Root ends in <b>-ce</b> → <b>-cious</b>: space → spa<b>cious</b>, grace → gra<b>cious</b>, malice → mali<b>cious</b></p><p>Root ends in <b>-tion</b> → <b>-tious</b>: caution → cau<b>tious</b>, ambition → ambi<b>tious</b></p><p>No root word? These just need learning: pre<b>cious</b>, deli<b>cious</b>, con<b>scious</b>, fero<b>cious</b>.</p><p>The odd one out: an<b>xious</b>.</p>' },
  { id: 'there', group: 'Homophones', name: 'there · their · they\'re', emoji: '🦉', eg: 'They\'re in their car over there.', gen: (lv) => homoQ('there', rnd(10) < 2 + lv * 2), intro: () => tipsIntro('there') },
  { id: 'your', group: 'Homophones', name: 'your · you\'re', emoji: '🦊', eg: 'You\'re wearing your hat.', gen: (lv) => homoQ('your', rnd(10) < 2 + lv * 2), intro: () => tipsIntro('your') },
  { id: 'of', group: 'Homophones', name: 'of · off', emoji: '🐸', eg: 'A box of toys fell off the shelf.', gen: (lv) => homoQ('of', rnd(10) < 2 + lv * 2), intro: () => tipsIntro('of') },
  { id: 'to', group: 'Homophones', name: 'to · too · two', emoji: '🐝', eg: 'Two of us went to the park too.', gen: (lv) => homoQ('to', rnd(10) < 2 + lv * 2), intro: () => tipsIntro('to') },
  { id: 'its', group: 'Homophones', name: 'its · it\'s', emoji: '🐢', eg: 'It\'s wagging its tail.', gen: (lv) => homoQ('its', rnd(10) < 2 + lv * 2), intro: () => tipsIntro('its') }
];
function tipsIntro(k) { return Object.values(HOMO[k].tips).map(t => `<p>${t}</p>`).join(''); }
/* ---------- punctuation & grammar gremlins ---------- */
const P_LIST = [
  'We need eggs^ flour^ sugar and butter for the cake.', 'I packed a torch^ a map^ some snacks and a warm coat.', 'The flag was red^ white and blue.',
  'Tom^ Priya^ Leo and Grace sat at the front.', 'At the zoo we saw lions^ zebras^ penguins and a giraffe.', 'She ran^ jumped^ skipped and danced across the playground.',
  'My favourite fruits are mangoes^ grapes and strawberries.', 'The old house was dark^ dusty^ cold and silent.', 'Bring your swimming costume^ a towel and some goggles.',
  'We visited Paris^ Rome^ Madrid and Lisbon.', 'For breakfast I had toast^ yoghurt and orange juice.', 'The dragon was huge^ scaly and terrifying.'
];
const P_FRONT = [
  'After lunch^ we played football.', 'Slowly^ the tortoise crossed the road.', 'In the middle of the night^ the dog began to bark.', 'Without a sound^ the cat crept closer.',
  'As the sun set^ the sky turned pink.', 'Every Saturday^ we visit Grandma.', 'Before the match^ the players warmed up.', 'Carefully^ she lifted the lid.',
  'Under the bridge^ a troll was waiting.', 'When the bell rang^ everyone rushed outside.', 'Later that day^ it started to snow.', 'With a loud crash^ the shelf fell down.'
];
const P_EXTRA = [
  'My sister^ who loves horses^ rides every Saturday.', 'The cake^ which was still warm^ smelled delicious.', 'Mr Patel^ our head teacher^ gave a speech.',
  'London^ the capital of England^ is very busy.', 'Our dog^ a scruffy terrier^ loves chasing squirrels.', 'The castle^ which was built long ago^ stood on a hill.',
  'My best friend^ Ava^ lives next door.', 'The film^ although quite long^ was brilliant.', 'Jack^ who was very tired^ fell asleep on the sofa.', 'The river^ swollen with rain^ burst its banks.'
];
const P_SPEECH = [
  ['Can we go to the park', '?', 'asked Mia', 'after'], ['I love this song', '!', 'shouted Sam', 'after'], ["It's time for bed", '.', 'said Dad', 'after'],
  ['Where are my shoes', '?', 'asked Leo', 'after'], ['Watch out', '!', 'cried Grace', 'after'], ['The bus is late again', '.', 'sighed Mum', 'after'],
  ["Let's build a den", '.', 'Priya said', 'before'], ['Is anyone there', '?', 'Tom whispered', 'before'], ['We won the match', '!', 'the captain cheered', 'before'],
  ['Please close the door', '.', 'the teacher said', 'before'], ['I can see the sea', '!', 'yelled Ava', 'after'], ['Have you finished your homework', '?', 'asked Grandpa', 'after']
];
const P_APOS = [
  ['The ___ tail was wagging.', "dog's", ['dogs'], 'One dog owns the tail, so add <b>\'s</b>: dog\'s.'],
  ['All the ___ coats were on the pegs.', "children's", ["childrens'", 'childrens'], '<b>Children</b> is already plural without an s, so add <b>\'s</b>: children\'s.'],
  ['The two ___ bikes were outside.', "girls'", ["girl's", 'girls'], 'More than one girl, and <b>girls</b> ends in s, so the apostrophe goes after the s: girls\'.'],
  ['There are three ___ in the field.', 'horses', ["horse's", "horses'"], 'Just more than one horse, and nothing belongs to them, so no apostrophe.'],
  ['I ___ find my pencil.', "can't", ['cant', "ca'nt"], '<b>can\'t</b> = cannot. The apostrophe goes where letters are missing.'],
  ['___ going to be late!', "We're", ['Were', "Wer'e"], '<b>we\'re</b> = we are. The apostrophe replaces the <b>a</b>.'],
  ['She ___ like spiders.', "doesn't", ["does'nt", 'doesnt'], '<b>doesn\'t</b> = does not. The apostrophe replaces the <b>o</b>.'],
  ['The ___ hat blew away.', "teacher's", ['teachers', "teachers'"], 'One teacher owns the hat, so add <b>\'s</b>: teacher\'s.'],
  ['The ___ changing room was messy.', "boys'", ["boy's", 'boys'], 'The changing room belongs to lots of boys, so the apostrophe goes after the s: boys\'.'],
  ['I ___ been to Scotland.', "haven't", ["have'nt", 'havent'], '<b>haven\'t</b> = have not. The apostrophe replaces the <b>o</b>.'],
  ['James ate three ___.', 'apples', ["apple's", "apples'"], 'Just more than one apple, so no apostrophe.'],
  ['Both of my ___ cars are blue.', "parents'", ["parent's", 'parents'], 'Two parents, and <b>parents</b> ends in s, so the apostrophe goes after the s: parents\'.'],
  ['The ___ whiskers twitched.', "mouse's", ['mouses', "mouses'"], 'One mouse owns the whiskers, so add <b>\'s</b>: mouse\'s.'],
  ['___ raining again.', "It's", ['Its', "Its'"], '<b>it\'s</b> = it is.'],
  ['The five ___ toys were everywhere.', "puppies'", ["puppy's", 'puppies'], 'Five puppies, and <b>puppies</b> ends in s, so the apostrophe goes after the s: puppies\'.'],
  ['We ___ finished yet.', "haven't", ['havent', "havn't"], '<b>haven\'t</b> = have not.']
];
const WC_TIP = {
  noun: 'A <b>noun</b> names a person, place, thing or idea (castle, brother, happiness).',
  verb: 'A <b>verb</b> is a doing or being word (run, shouted, is).',
  adjective: 'An <b>adjective</b> describes a noun (tiny, freezing, ancient).',
  adverb: 'An <b>adverb</b> tells you how, when, where or how often something happens (slowly, tomorrow, often).',
  preposition: 'A <b>preposition</b> shows where or when one thing is compared with another (under, across, before).',
  conjunction: 'A <b>conjunction</b> joins words or clauses (and, because, although).',
  pronoun: 'A <b>pronoun</b> stands in for a noun (she, them, yours).'
};
const P_WC = [
  ['The [castle] stood on a hill.', 'noun'], ['My [brother] loves football.', 'noun'], ['We saw a [rainbow] after the storm.', 'noun'], ['The [happiness] on her face was clear.', 'noun'], ['Our [school] has a big field.', 'noun'],
  ['The children [shouted] loudly.', 'verb'], ['She [is] my best friend.', 'verb'], ['Birds [fly] south in winter.', 'verb'], ['He [crept] up the stairs.', 'verb'], ['The dog [chewed] my slipper.', 'verb'],
  ['The [tiny] mouse squeaked.', 'adjective'], ['It was a [freezing] morning.', 'adjective'], ['The soup tasted [delicious].', 'adjective'], ['We explored an [ancient] castle.', 'adjective'], ['The [enormous] wave crashed down.', 'adjective'],
  ['The tortoise moved [slowly].', 'adverb'], ['She [carefully] opened the box.', 'adverb'], ['We will go swimming [tomorrow].', 'adverb'], ['He [often] forgets his bag.', 'adverb'], ['The rain fell [heavily].', 'adverb'],
  ['The cat hid [under] the table.', 'preposition'], ['We walked [across] the field.', 'preposition'], ['The book is [on] the shelf.', 'preposition'], ['Wash your hands [before] lunch.', 'preposition'],
  ['I was hungry [so] I made a sandwich.', 'conjunction'], ['We stayed inside [because] it was raining.', 'conjunction'], ['She smiled [although] she was sad.', 'conjunction'], ['You can have juice [or] milk.', 'conjunction'],
  ['[She] gave the book to Sam.', 'pronoun'], ['The teacher thanked [them].', 'pronoun'], ['Is this pen [yours]?', 'pronoun'], ['Dad said [we] could stay up late.', 'pronoun']
];
/* sentence with ^ marks → tokens + comma positions */
function caretSent(s) {
  const raw = s.split(' '), toks = [], ans = [];
  raw.forEach((t, i) => { if (t.endsWith('^')) { toks.push(t.slice(0, -1)); ans.push(i); } else toks.push(t); });
  return { toks, ans, text: s.replace(/\^/g, ',') };
}
function gapQ(list, tip, prompt) {
  const { toks, ans, text } = caretSent(pick(list));
  return { kind: 'gaps', prompt, toks, gaps: ans, answer: ans.join(','), shown: text, long: true, explain: tip, html: '' };
}
function gapChoiceQ(list, tip) {
  const { toks, ans, text } = caretSent(pick(list));
  const join = set => toks.map((t, i) => t + (set.includes(i) ? ',' : '')).join(' ');
  const wrong = new Set();
  if (ans.length > 1) wrong.add(join(ans.slice(0, -1)));
  wrong.add(join([]));
  const spare = toks.map((_, i) => i).filter(i => i < toks.length - 1 && !ans.includes(i) && !/,$/.test(toks[i]));
  if (spare.length) wrong.add(join(ans.concat(pick(spare)).sort((a, b) => a - b)));
  wrong.delete(text);
  return { kind: 'choice', exact: true, small: true, long: true, prompt: 'Which sentence has the commas right?', html: '', answer: text, options: shuffle([text, ...shuffle([...wrong]).slice(0, 2)]), explain: tip };
}
function speechQ() {
  const [sp, p, who, pos] = pick(P_SPEECH), O = '“', C = '”', lc = sp.charAt(0).toLowerCase() + sp.slice(1);
  let right, wrongs, tip;
  if (pos === 'after') {
    const inner = p === '.' ? ',' : p;
    right = `${O}${sp}${inner}${C} ${who}.`;
    wrongs = [`${O}${sp}${C}${inner} ${who}.`, `${O}${sp}${C} ${who}.`, `${O}${sp}${inner} ${who}.${C}`, `${O}${lc}${inner}${C} ${who}.`];
    tip = `The spoken words go inside the inverted commas, and so does their punctuation${p === '.' ? '. A full stop becomes a comma because the sentence carries on' : ''}.`;
  } else {
    const W = cap(who);
    right = `${W}, ${O}${sp}${p}${C}`;
    wrongs = [`${W} ${O}${sp}${p}${C}`, `${W}, ${sp}${p}`, `${W}, ${O}${lc}${p}${C}`, `${W}, ${O}${sp}${C}${p}`];
    tip = 'Put a comma after the speaker, then open the inverted commas. The speech starts with a capital letter, and its punctuation goes inside.';
  }
  return { kind: 'choice', exact: true, small: true, long: true, prompt: 'Which is punctuated correctly?', html: '', answer: right, options: shuffle([right, ...shuffle(wrongs).slice(0, 2)]), explain: tip };
}
function aposQ() {
  const [s, ans, wrong, tip] = pick(P_APOS);
  const html = `<div class="sentence">${esc(s).replace('___', '<span class="gap">?</span>')}</div>`;
  return { kind: 'choice', exact: true, prompt: 'Which word fits?', html, answer: ans, options: shuffle([ans, ...wrong]), explain: `${s.replace('___', '<b>' + esc(ans) + '</b>')}<br>${tip}` };
}
function wcQ(level) {
  const core = ['noun', 'verb', 'adjective'], all = Object.keys(WC_TIP);
  const allowed = level === 0 ? core : level === 1 ? core.concat('adverb') : all;
  const [s, cls] = pick(P_WC.filter(x => allowed.includes(x[1])));
  const word = s.match(/\[(.+?)\]/)[1];
  const opts = new Set([cls]); shuffle(level < 2 ? allowed : core.concat('adverb')).forEach(o => { if (opts.size < Math.min(4, allowed.length)) opts.add(o); });
  const html = `<div class="sentence">${esc(s).replace(/\[(.+?)\]/, '<span class="hlw">$1</span>')}</div>`;
  return { kind: 'choice', prompt: `What kind of word is <b>${esc(word)}</b>?`, html, answer: cls, options: shuffle([...opts]), explain: `<b>${esc(word)}</b> is a ${cls}.<br>${WC_TIP[cls]}` };
}
const T_LIST = 'Put a comma between the items in a list. Before the last item, use <b>and</b> instead of a comma.';
const T_FRONT = 'When a sentence starts with a fronted adverbial (saying when, where or how), put a comma straight after it.';
const T_EXTRA = 'Extra information in the middle of a sentence goes between <b>two</b> commas. Read the sentence without it: it should still make sense.';
PACKS.push(
  { id: 'clist', group: 'Punctuation', name: 'Commas in lists', emoji: '🦚', eg: 'eggs, flour, sugar and butter', gen: lv => rnd(10) < 3 - lv ? gapChoiceQ(P_LIST, T_LIST) : gapQ(P_LIST, T_LIST, 'Tap where the commas go'),
    intro: `<p>${T_LIST}</p><p>We need eggs<b>,</b> flour<b>,</b> sugar and butter.</p><p>In this game, tap the gap after a word to put a comma there. Tap again to take it away.</p>` },
  { id: 'cfront', group: 'Punctuation', name: 'Commas after openers', emoji: '🐿️', eg: 'After lunch, we played football.', gen: lv => rnd(10) < 3 - lv ? gapChoiceQ(P_FRONT, T_FRONT) : gapQ(P_FRONT, T_FRONT, 'Tap where the comma goes'),
    intro: `<p>${T_FRONT}</p><p>Slowly<b>,</b> the tortoise crossed the road.<br>When the bell rang<b>,</b> everyone rushed outside.</p>` },
  { id: 'cextra', group: 'Punctuation', name: 'Commas for extra information', emoji: '🦔', eg: 'My sister, who loves horses, rides.', gen: lv => rnd(10) < 3 - lv ? gapChoiceQ(P_EXTRA, T_EXTRA) : gapQ(P_EXTRA, T_EXTRA, 'Tap where the commas go'),
    intro: `<p>${T_EXTRA}</p><p>My sister<b>,</b> who loves horses<b>,</b> rides every Saturday.<br>Mr Patel<b>,</b> our head teacher<b>,</b> gave a speech.</p>` },
  { id: 'speech', group: 'Punctuation', name: 'Inverted commas', emoji: '🦜', eg: '“Watch out!” cried Grace.', gen: () => speechQ(),
    intro: '<p>Inverted commas (speech marks) go around the words someone actually says.</p><p><b>Speech first:</b> “It’s time for bed<b>,</b>” said Dad.<br>The full stop becomes a comma inside the inverted commas. A <b>?</b> or <b>!</b> stays as it is: “Where are my shoes<b>?</b>” asked Leo.</p><p><b>Speaker first:</b> Priya said<b>,</b> “<b>L</b>et’s build a den.”<br>Comma after the speaker, and the speech starts with a capital letter.</p>' },
  { id: 'apos', group: 'Punctuation', name: 'Apostrophes', emoji: '🦀', eg: "the dog's tail · the girls' bikes · can't", gen: () => aposQ(),
    intro: "<p><b>Missing letters:</b> the apostrophe goes where the letters were. can not → can<b>'</b>t, we are → we<b>'</b>re</p><p><b>Belonging to one:</b> add <b>'s</b>. the dog<b>'s</b> tail</p><p><b>Belonging to more than one, ending in s:</b> add <b>'</b> after the s. the girls<b>'</b> bikes</p><p><b>Plurals not ending in s:</b> add <b>'s</b>. the children<b>'s</b> coats</p><p><b>Just more than one</b> (nothing belongs to them): no apostrophe. three horses</p>" },
  { id: 'wclass', group: 'Grammar', name: 'Word classes', emoji: '🐙', eg: 'noun · verb · adjective · adverb', gen: lv => wcQ(lv),
    intro: '<p>Every word in a sentence has a job.</p>' + Object.values(WC_TIP).map(t => `<p>${t}</p>`).join('') + '<p>It starts with nouns, verbs and adjectives, then adds adverbs, and then the rest as the days go on.</p>' }
);
const PK = id => PACKS.find(p => p.id === id);
const RP = id => { S.rules = S.rules || {}; return S.rules[id] || (S.rules[id] = { days: [], mastered: false, lastCredit: '', lastSeen: '', best: 0 }); };
const TRAIN_N = 8, TRAIN_PASS = 7, CHECK_N = 5, CHECK_PASS = 4, CHECK_GAP = 3;
const ruleDue = id => { const r = RP(id); return r.mastered && r.lastSeen && dayDiff(r.lastSeen, today()) >= CHECK_GAP; };
const rulesDue = () => PACKS.filter(p => ruleDue(p.id));
const rulePips = id => { const n = Math.min(3, RP(id).days.length); return '●'.repeat(n) + '○'.repeat(3 - n); };
function bumpStreak() { const t = today(), last = S.streak.last; if (last !== t) { S.streak.count = last && dayDiff(last, t) === 1 ? S.streak.count + 1 : 1; S.streak.last = t; } }

let lab = null;
function labView() {
  const t = today(), groups = [...new Set(PACKS.map(p => p.group))];
  const tamed = PACKS.filter(p => RP(p.id).mastered).length;
  const card = p => {
    const r = RP(p.id), due = ruleDue(p.id), doneToday = r.lastCredit === t;
    const status = due ? '<b style="color:var(--bad)">👻 Check-up due</b>' : r.mastered ? '<b style="color:var(--ok)">Tamed</b>' : doneToday ? 'Done for today ✔' : r.days.length ? `Day ${r.days.length} of 3` : 'New';
    return `<button class="pack" data-pack="${p.id}"><span class="pe">${p.emoji}</span><span class="pt"><b>${p.name}</b><span class="mute">${esc(p.eg)}</span><span class="ps"><span class="pips">${rulePips(p.id)}</span> ${status}</span></span></button>`;
  };
  shell(`<h1>🧪 Lab</h1><p class="sub">Spelling, punctuation and grammar. Each rule is a gremlin. Score ${TRAIN_PASS} out of ${TRAIN_N} on 3 different days to tame it. Tamed rules come back for check-ups.</p>
   <div class="row"><span class="chip">🔥 ${S.streak.count} day${S.streak.count === 1 ? '' : 's'}</span><span class="chip">⭐ ${S.stars}</span><span class="chip">🧪 ${tamed}/${PACKS.length} rules</span></div>
   ${groups.map(g => `<h3>${g}</h3>${PACKS.filter(p => p.group === g).map(card).join('')}`).join('')}`, 'lab');
  app.querySelectorAll('[data-pack]').forEach(b => b.onclick = () => packIntro(b.dataset.pack));
}
function packIntro(id) {
  const p = PK(id), r = RP(id), due = ruleDue(id), t = today();
  const intro = typeof p.intro === 'function' ? p.intro() : p.intro;
  const btn = due ? `<button class="btn primary" id="go">👻 Check-up (${CHECK_N} questions)</button>`
    : r.mastered ? `<button class="btn primary" id="go">Practise anyway</button>`
      : r.lastCredit === t ? `<button class="btn primary" id="go">Practise again</button><p class="center mute">Today's day is already ticked off. Come back tomorrow for the next one.</p>`
        : `<button class="btn primary" id="go">▶ Train (${TRAIN_N} questions)</button>`;
  app.innerHTML = `<main><div class="top"><button class="x" id="quit" aria-label="Back">←</button><div class="meta">${p.group}</div><div class="chip">⭐ ${S.stars}</div></div>
   <div class="gr">${p.emoji}</div><h2 class="center">${p.name}</h2><div class="pips center" style="font-size:18px">${rulePips(id)}</div>
   <div class="card rule">${intro}</div>${btn}</main>`;
  window.scrollTo(0, 0);
  $('#quit').onclick = () => { view = 'lab'; render(); };
  $('#go').onclick = () => startLab(id, due ? 'check' : (r.mastered || r.lastCredit === t) ? 'practice' : 'train');
}
function startLab(id, mode) {
  const r = RP(id), lv = Math.min(2, r.days.length), n = mode === 'check' ? CHECK_N : TRAIN_N, qs = [], seen = new Set();
  for (let i = 0, tries = 0; qs.length < n && tries < 200; tries++) { const q = PK(id).gen(mode === 'check' ? 2 : lv); const k = q.kind + q.prompt + q.html + q.answer; if (!seen.has(k) || tries > 100) { seen.add(k); qs.push(q); } }
  lab = { id, mode, qs, i: 0, score: 0, stars: 0, missed: [] };
  labQ();
}
function labQ() {
  const p = PK(lab.id), q = lab.qs[lab.i];
  const meta = `${p.name}<br>${lab.mode === 'check' ? '👻 Check-up · ' : lab.mode === 'practice' ? 'Practice · ' : ''}${lab.i + 1} of ${lab.qs.length}`;
  const body = q.kind === 'gaps'
    ? `<div class="gapsent">${q.toks.map((t, i) => `<span class="gw">${esc(t)}</span>${i < q.toks.length - 1 ? `<button class="gb" data-g="${i}" aria-label="Comma after ${esc(t)}"></button>` : ''}`).join('')}</div><button class="btn primary" id="check">Check</button>`
    : q.kind === 'choice'
    ? `${q.html}<div class="opts${q.small ? ' small' : ''}">${q.options.map(o => `<button class="opt" data-v="${esc(o)}">${esc(o)}</button>`).join('')}</div>`
    : `${q.html}${q.say && canSpeak() ? `<div class="row" style="justify-content:center"><button class="btn small" id="hear">🔊 Hear it</button><button class="btn small ghost" id="slow">🐢 Slowly</button></div>` : ''}<input id="ans" type="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="done" placeholder="${q.placeholder || 'Type the word'}"><button class="btn primary" id="check">Check</button>`;
  app.innerHTML = `<main class="q"><div class="top"><button class="x" id="quit" aria-label="Quit">✕</button><div class="meta">${meta}</div><div class="chip">⭐ ${S.stars}</div></div>
   <div class="gr">${p.emoji}</div><h2 class="prompt">${q.prompt}</h2><div id="body">${body}</div><div id="fb"></div></main>`;
  window.scrollTo(0, 0);
  $('#quit').onclick = () => { try { speechSynthesis.cancel(); } catch (e) { } lab = null; view = 'lab'; render(); };
  const eq = (a, b) => q.exact ? a === b : norm(a) === norm(b);
  if (q.kind === 'gaps') {
    const on = new Set();
    document.querySelectorAll('.gb').forEach(b => b.onclick = () => { const g = +b.dataset.g; on.has(g) ? on.delete(g) : on.add(g); b.classList.toggle('on', on.has(g)); b.textContent = on.has(g) ? ',' : ''; });
    $('#check').onclick = () => {
      const want = new Set(q.gaps);
      document.querySelectorAll('.gb').forEach(b => { const g = +b.dataset.g; if (want.has(g) && on.has(g)) b.classList.add('gok'); else if (want.has(g)) { b.classList.add('gmiss'); b.textContent = ','; } else if (on.has(g)) b.classList.add('gext'); });
      labAnswered(q, on.size === want.size && [...on].every(g => want.has(g)), null);
    };
  } else if (q.kind === 'choice') {
    document.querySelectorAll('.opt').forEach(b => b.onclick = () => {
      const ok = eq(b.dataset.v, q.answer);
      document.querySelectorAll('.opt').forEach(x => { if (eq(x.dataset.v, q.answer)) x.classList.add('right'); });
      if (!ok) b.classList.add('wrong');
      labAnswered(q, ok, null);
    });
  } else {
    if ($('#hear')) { $('#hear').onclick = () => speak(q.say); $('#slow').onclick = () => speak(q.say, true); }
    const go = () => { const v = norm($('#ans').value); if (!v) return; labAnswered(q, v === norm(q.answer), v); };
    $('#check').onclick = go; $('#ans').onkeydown = e => { if (e.key === 'Enter') go(); }; $('#ans').focus();
  }
}
function labAnswered(q, ok, typed) {
  beep(ok);
  if (ok) { lab.score++; lab.stars += 2; S.stars += 2; save(); } else lab.missed.push(q);
  const body = $('#body'); body.classList.add('dim'); body.querySelectorAll('input,button').forEach(e => e.disabled = true);
  const fb = $('#fb'), right = q.shown || q.answer;
  const next = () => { lab.i++; lab.i < lab.qs.length ? labQ() : labEnd(); };
  if (ok) {
    fb.innerHTML = `<div class="fb ok"><div class="big">✔ Correct! +2 ⭐</div><div class="note rulenote">${q.explain}</div><button class="btn primary" id="next">${lab.i + 1 < lab.qs.length ? 'Next →' : 'Finish'}</button></div>`;
    $('#next').onclick = next; $('#next').focus();
  } else {
    const d = typed ? diffHTML(norm(right), typed) : null;
    const isWord = q.kind === 'type' || !/\s/.test(right);
    fb.innerHTML = `<div class="fb bad"><div class="big">Not quite</div><div class="${q.long ? 'sentence' : 'word'}">${d ? d.a : esc(right)}</div>${d ? `<div class="you">You wrote: ${d.b}</div>` : ''}<div class="note rulenote">${q.explain}</div>
     ${isWord && q.kind === 'type' ? `<label for="fix">Now type it correctly:</label><input id="fix" type="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false">` : ''}<button class="btn primary" id="next" ${isWord && q.kind === 'type' ? 'disabled' : ''}>${lab.i + 1 < lab.qs.length ? 'Next →' : 'Finish'}</button></div>`;
    const fix = $('#fix'), nx = $('#next');
    nx.onclick = next;
    if (fix) { fix.oninput = () => { nx.disabled = norm(fix.value) !== norm(right); }; fix.onkeydown = e => { if (e.key === 'Enter' && !nx.disabled) next(); }; fix.focus(); } else nx.focus();
  }
  fb.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}
function labEnd() {
  const p = PK(lab.id), r = RP(lab.id), t = today(), L = lab; lab = null;
  let head = '', msg = '', icon = '🎉', fx = false;
  r.best = Math.max(r.best || 0, L.score);
  if (L.mode === 'train') {
    if (L.score >= TRAIN_PASS && r.lastCredit !== t) {
      r.lastCredit = t; r.days.push(t); S.stars += 10; L.stars += 10;
      if (r.days.length >= 3) { r.mastered = true; r.lastSeen = t; head = 'Rule tamed! 🎉'; msg = `${p.name} is tamed for good. It will come back for a check-up in a few days.`; fx = true; }
      else { head = `Day ${r.days.length} of 3 ✔`; msg = 'Brilliant! Come back tomorrow for the next day.'; }
    } else if (L.score >= TRAIN_PASS) { head = 'Well done!'; msg = 'Today is already ticked off.'; }
    else { icon = '💪'; head = 'Nearly!'; msg = `You need ${TRAIN_PASS} out of ${TRAIN_N} to tick off a day. Have another go!`; }
  } else if (L.mode === 'check') {
    if (L.score >= CHECK_PASS) { r.lastSeen = t; S.stars += 5; L.stars += 5; head = 'Still tamed! 👍'; msg = 'This rule has stuck.'; }
    else { r.mastered = false; r.days = r.days.slice(0, 2); r.lastCredit = ''; icon = '🏃'; head = 'It escaped!'; msg = 'Train it again on one more day to tame it again.'; }
  } else { head = 'Practice done!'; }
  if (L.mode !== 'practice') bumpStreak();
  save();
  const missed = [...new Map(L.missed.map(q => [q.review || q.shown || q.answer, q])).keys()];
  app.innerHTML = `<main class="center"><div class="gr">${icon}</div><h1>${head}</h1><p class="mute">${msg}</p>
   <div class="card"><div class="stat">${L.score} / ${L.qs.length}</div><div class="mute">+${L.stars} ⭐ · 🔥 ${S.streak.count}-day streak</div></div>
   ${missed.length ? `<div class="card"><b>Ones to look at again</b><div class="reveal">${missed.map(m => `<span class="chip">${esc(m)}</span>`).join('')}</div></div>` : ''}
   <button class="btn primary" id="again">${L.mode === 'train' && L.score < TRAIN_PASS ? 'Try again' : 'Back to the rule'}</button><button class="btn" id="hm">Back to the Lab</button></main>`;
  if (fx) confetti([p.emoji, '⭐', '🎉']);
  $('#again').onclick = () => L.mode === 'train' && L.score < TRAIN_PASS ? startLab(p.id, 'train') : packIntro(p.id);
  $('#hm').onclick = () => { view = 'lab'; render(); };
}

/* ---------- written test: dictation & own-sentence prompts ---------- */
const DICT1 = {
  accommodate: 'The hotel can [accommodate] forty guests.', accompany: 'Will you [accompany] me to the shop?', according: '[According] to the map, the cave is close by.',
  achieve: 'You can [achieve] a lot if you keep practising.', aggressive: 'The [aggressive] goose chased us across the field.', amateur: 'My uncle is an [amateur] photographer.',
  ancient: 'We explored an [ancient] temple.', apparent: 'It was [apparent] that the dog had eaten the cake.', appreciate: 'I really [appreciate] your help.',
  attached: 'A label was [attached] to the parcel.', available: 'Tickets are [available] at the door.', average: 'The [average] score was seven.',
  awkward: 'There was an [awkward] silence.', bargain: 'The jacket was a real [bargain].', bruise: 'She had a purple [bruise] on her knee.',
  category: 'Which [category] does a whale belong to?', cemetery: 'An old [cemetery] lay behind the church.', committee: 'The school council is a kind of [committee].',
  communicate: 'Dolphins [communicate] with clicks and whistles.', community: 'Our [community] planted trees in the park.', competition: 'She won first prize in the [competition].',
  conscience: 'My [conscience] told me to own up.', conscious: 'He was [conscious] of everyone staring at him.', controversy: 'The new rule caused a lot of [controversy].',
  convenience: 'Please reply at your [convenience].', correspond: 'Pen pals [correspond] by letter.', criticise: 'It is easy to [criticise] other people.',
  curiosity: 'The kitten’s [curiosity] got it into trouble.', definite: 'We need a [definite] answer by Friday.', desperate: 'The [desperate] explorers searched for water.',
  determined: 'She was [determined] to finish the race.', develop: 'Tadpoles [develop] into frogs.', dictionary: 'Look up the word in a [dictionary].',
  disastrous: 'The picnic was [disastrous] because of the rain.', embarrass: 'Please don’t [embarrass] me in front of my friends.', environment: 'We must look after the [environment].',
  equip: 'The coach will [equip] the team with new kit.', especially: 'I love fruit, [especially] mangoes.', exaggerate: 'Don’t [exaggerate] the size of the fish!',
  excellent: 'That was an [excellent] story.', existence: 'Dinosaurs went out of [existence] long ago.', explanation: 'The teacher gave a clear [explanation].',
  familiar: 'The song sounded [familiar].', foreign: 'Can you speak a [foreign] language?', forty: 'There are [forty] children in the choir.',
  frequently: 'It [frequently] rains in November.', government: 'The [government] announced a new law.', guarantee: 'I [guarantee] you will enjoy this book.',
  harass: 'Please don’t [harass] the ducks.', hindrance: 'The heavy bag was a [hindrance] on the walk.', identity: 'The spy kept his real [identity] secret.',
  immediate: 'We need an [immediate] reply.', individual: 'Every [individual] gets a vote.', interfere: 'Please don’t [interfere] with my experiment.',
  interrupt: 'It is rude to [interrupt] someone.', language: 'French is a beautiful [language].', leisure: 'Reading is my favourite [leisure] activity.',
  lightning: '[Lightning] flashed across the sky.', marvellous: 'We had a [marvellous] holiday.', mischievous: 'The [mischievous] monkey stole a banana.',
  muscle: 'He pulled a [muscle] in his leg.', necessary: 'Is it [necessary] to bring a coat?', neighbour: 'Our [neighbour] has a noisy parrot.',
  nuisance: 'The wasp was a real [nuisance].', occupy: 'This puzzle will [occupy] us for hours.', occur: 'Storms often [occur] in autumn.',
  opportunity: 'This is a great [opportunity] to learn.', parliament: 'Laws are made in [parliament].', persuade: 'I tried to [persuade] Mum to buy a puppy.',
  physical: 'Rugby is a very [physical] sport.', prejudice: 'We should never judge people with [prejudice].', privilege: 'It is a [privilege] to meet the author.',
  profession: 'Nursing is a caring [profession].', programme: 'My favourite [programme] is on tonight.', pronunciation: 'Check the [pronunciation] of the word.',
  queue: 'We waited in a long [queue].', recognise: 'I didn’t [recognise] you in that hat!', recommend: 'I [recommend] the chocolate cake.',
  relevant: 'Only include the [relevant] facts.', restaurant: 'We ate pizza at a [restaurant].', rhyme: 'Can you think of a word that will [rhyme] with cat?',
  rhythm: 'Clap along to the [rhythm].', sacrifice: 'The knight made a brave [sacrifice].', secretary: 'The [secretary] answered the phone.',
  shoulder: 'The parrot sat on his [shoulder].', signature: 'Write your [signature] at the bottom.', sincere: 'Please accept my [sincere] apology.',
  soldier: 'The [soldier] marched in the parade.', stomach: 'My [stomach] rumbled loudly.', sufficient: 'We have [sufficient] food for the trip.',
  suggest: 'Can I [suggest] a better idea?', symbol: 'A heart is a [symbol] of love.', system: 'The solar [system] has eight planets.',
  temperature: 'The [temperature] dropped below zero.', thorough: 'Give your room a [thorough] tidy.', twelfth: 'It was her [twelfth] birthday.',
  variety: 'The shop sells a [variety] of sweets.', vegetable: 'A carrot is a [vegetable].', vehicle: 'A tractor is a farm [vehicle].', yacht: 'The [yacht] sailed into the harbour.'
};
const DICT_MULTI = [
  'The [ancient] [cemetery] was [especially] spooky at night.', 'Our [neighbour] was [determined] to win the [competition].', 'The [mischievous] puppy was a real [nuisance].',
  'It is [necessary] to check the [temperature] every day.', '[Lightning] struck the [yacht] during the storm.', 'The [restaurant] was [excellent] and a real [bargain].',
  'Can you [recommend] a good [dictionary]?', 'The [soldier] hurt his [shoulder].', 'I [appreciate] your [sincere] [explanation].',
  'The [committee] tried to [persuade] the [government].', 'The band kept a steady [rhythm] for the whole [programme].', 'A [foreign] [vehicle] was parked outside.',
  'She wrote her [signature] with a [marvellous] golden pen.', 'The [aggressive] dog gave me a nasty [bruise].', 'The menu had a [variety] of food, [especially] pasta.',
  '[According] to the [secretary], the meeting will [occur] at noon.', 'The [individual] with the best [pronunciation] wins.', 'It was [apparent] that the [amateur] was nervous.',
  'Please don’t [interrupt] or [interfere]!', 'Every [vegetable] is good for your [stomach].', 'This is our [twelfth] trip to the castle.',
  'We did a [thorough] survey of the school [environment].', 'It would [embarrass] me if you [exaggerate].', 'A fallen tree was a [hindrance] to the [desperate] explorers.',
  'The [community] has a [definite] plan.', '[Forty] people took part in the [physical] challenge.', 'I [frequently] feel [awkward] at parties.',
  'A trailer was [attached] to the farm [vehicle].', 'Please [accompany] me to [parliament].', 'It is a [privilege] to have so much [leisure] time.',
  'The [familiar] [symbol] was painted on the door.', 'My [conscience] made me [suggest] a fairer plan.', 'Is the new [system] [available] yet?',
  'What is the [average] [temperature] in July?', 'We need to [develop] a better [system].', 'Can you [recognise] the [rhyme]?',
  'I felt an [immediate] pain in my [muscle].', 'The hotel can [accommodate] every [individual].', 'The [controversy] was [disastrous] for the team.',
  'Who will [occupy] the [twelfth] seat?', 'This is your [opportunity] to [achieve] something [marvellous].', 'The [sacrifice] made by the [soldier] was remembered.',
  'We [guarantee] you will [appreciate] this [bargain].', 'I [correspond] with a pen pal in a [foreign] country.', 'He was [conscious] of the [prejudice] against him.',
  'The thief’s [identity] was a mystery to the whole [community].', 'It is [necessary] to [equip] the team properly.', 'It is wrong to [harass] anyone.',
  'Our [neighbour] works for the [government].', 'The [category] with the most entries was [relevant] to science.', 'My [curiosity] about [ancient] Egypt keeps growing.',
  'Dolphins [communicate] in a [language] of clicks.', 'The [cemetery] is beside the [restaurant].', 'Is it [sufficient] to [criticise] without an [explanation]?',
  'The [existence] of the [queue] surprised us.', 'A doctor is a [profession] that needs [sufficient] training.'
];
const wtTargets = s => [...s.matchAll(/\[(.+?)\]/g)].map(m => m[1].toLowerCase());
const wtPlain = s => s.replace(/[\[\]]/g, '');
const wtBold = s => esc(s).replace(/\[(.+?)\]/g, '<b>$1</b>');
const WT_MODES = {
  dict1: { name: 'Dictation: one word per sentence', short: 'Dictation ×1', note: 'Read each sentence aloud. She writes the whole sentence.' },
  dict2: { name: 'Dictation: 2 or 3 words per sentence', short: 'Dictation ×2–3', note: 'Harder: two or three gremlin words in each sentence.' },
  own: { name: 'Her own sentences', short: 'Own sentences', note: 'Say the words (not the spelling). She writes her own sentence using all of them.' }
};
let wt = null;
function wtPool() { return LIST.filter((w, i) => i < S.unlocked || P(w).mastered || P(w).flash); }
function wtPick(n) {
  const pool = wtPool(), tamed = shuffle(pool.filter(w => P(w).mastered)).sort((a, b) => (P(a).lastSeen || '').localeCompare(P(b).lastSeen || '')), training = shuffle(pool.filter(w => !P(w).mastered));
  const half = Math.ceil(n / 2), out = tamed.slice(0, half).concat(training.slice(0, n - Math.min(half, tamed.length)));
  shuffle(pool).forEach(w => { if (out.length < n && !out.includes(w)) out.push(w); });
  return out.slice(0, n).map(w => w.word);
}
function wtBuild(mode, n, group) {
  const pool = new Set(wtPool().map(w => w.word)), items = [];
  if (mode === 'dict1') {
    wtPick(n).forEach(w => items.push({ s: DICT1[w] || `[${w}]`, t: [w], bare: !DICT1[w] }));
  } else if (mode === 'dict2') {
    const want = new Set(wtPick(n)), ok = DICT_MULTI.filter(s => wtTargets(s).every(t => pool.has(t)));
    const used = new Set(), ranked = shuffle(ok).sort((a, b) => wtTargets(b).filter(t => want.has(t)).length - wtTargets(a).filter(t => want.has(t)).length);
    for (const s of ranked) { if (used.size >= n) break; const t = wtTargets(s); if (t.some(x => used.has(x))) continue; t.forEach(x => used.add(x)); items.push({ s, t }); }
    if (used.size < n) wtPick(n * 2).filter(w => !used.has(w)).slice(0, n - used.size).forEach(w => { used.add(w); items.push({ s: DICT1[w] || `[${w}]`, t: [w], bare: !DICT1[w] }); });
  } else {
    const words = wtPick(n);
    for (let i = 0; i < words.length; i += group) { const t = words.slice(i, i + group); items.push({ s: t.map(w => `[${w}]`).join(' · '), t, own: true }); }
  }
  return shuffle(items);
}
function wtWords() { return [...new Set(wt.items.flatMap(it => it.t))]; }
function wtSay(it) {
  if (it.own) return it.t.join('. ');
  return wtPlain(it.s);
}
function wtSetup() {
  const pool = wtPool(), last = (S.tests || []).slice(-3).reverse();
  const m = (wt && wt.mode) || 'dict1', n = (wt && wt.n) || 10, g = (wt && wt.group) || 2;
  shell(`<h1>📝 Written test</h1><p class="sub">For a grown-up to run. She writes on paper; you mark it here, and any missed words go back into training.</p>
   <div class="card"><b>Type of test</b>
    ${Object.entries(WT_MODES).map(([k, v]) => `<label class="wtopt"><input type="radio" name="wtm" value="${k}" ${k === m ? 'checked' : ''}><span><b>${v.name}</b><br><span class="mute">${v.note}</span></span></label>`).join('')}
    <div class="field" id="grpRow" style="display:${m === 'own' ? 'flex' : 'none'}"><label for="wtG">Words per sentence</label><select id="wtG">${[1, 2, 3].map(x => `<option ${x === g ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
    <div class="field"><label for="wtN">Number of words</label><select id="wtN">${[5, 8, 10, 12, 15].map(x => `<option ${x === n ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
    <p class="sub" style="margin:4px 0 0">Words come from her current batch, words still in training and tamed words, with tamed words that haven't been checked for a while first. ${pool.length} words available.</p></div>
   <button class="btn primary" id="wtGo" ${pool.length ? '' : 'disabled'}>Make the test</button>
   ${last.length ? `<h3>Recent tests</h3>${last.map(r => `<div class="card"><b>${r.date}</b> · ${esc(WT_MODES[r.mode] ? WT_MODES[r.mode].short : r.mode)} · ${r.total - r.wrong.length}/${r.total} right${r.wrong.length ? `<div class="reveal" style="margin-top:6px">${r.wrong.map(w => `<span class="chip">✗ ${esc(w)}</span>`).join('')}</div>` : ''}</div>`).join('')}` : ''}`, 'home');
  document.querySelectorAll('[name=wtm]').forEach(r => r.onchange = () => { $('#grpRow').style.display = document.querySelector('[name=wtm]:checked').value === 'own' ? 'flex' : 'none'; });
  $('#wtGo').onclick = () => {
    const mode = document.querySelector('[name=wtm]:checked').value, n2 = +$('#wtN').value, g2 = +$('#wtG').value;
    wt = { mode, n: n2, group: g2, items: wtBuild(mode, n2, g2), i: 0, hide: false };
    wtPreview();
  };
}
function wtPreview() {
  const M = WT_MODES[wt.mode];
  app.innerHTML = `<main><div class="top"><button class="x" id="back" aria-label="Back">←</button><div class="meta">📝 ${M.short}<br>${wt.items.length} ${wt.mode === 'own' ? 'prompts' : 'sentences'} · ${wtWords().length} words</div><div></div></div>
   <div class="card wtlist"><p class="sub">${M.note} Only the <b>bold</b> words are marked for spelling.</p><ol>${wt.items.map(it => `<li>${wtBold(it.s)}</li>`).join('')}</ol></div>
   <button class="btn primary" id="run">▶ Run it on screen</button>
   <button class="btn" id="print">🖨 Print her sheet and the answer key</button>
   <p class="mute center" style="font-size:14px;margin:-4px 0 6px">If nothing happens, printing is blocked here. It works in the installed app, or copy the answer key instead.</p>
   <button class="btn" id="copy">📋 Copy the answer key</button>
   <button class="btn" id="mark">✔ Mark the test</button>
   <button class="btn ghost" id="redo">🔄 Different words</button>
   <textarea id="copyBox" hidden readonly></textarea>
   <div id="printArea" class="printonly">${wtPrintHTML()}</div></main>`;
  window.scrollTo(0, 0);
  $('#back').onclick = () => wtSetup();
  $('#redo').onclick = () => { wt.items = wtBuild(wt.mode, wt.n, wt.group); wtPreview(); };
  $('#run').onclick = () => { wt.i = 0; wtRun(); };
  $('#mark').onclick = wtMark;
  $('#print').onclick = () => { try { window.print(); } catch (e) { } };
  $('#copy').onclick = () => {
    const txt = `Written test (${M.short}), ${today()}\n` + wt.items.map((it, k) => `${k + 1}. ${wtPlain(it.s)}`).join('\n') + `\n\nWords marked: ${wtWords().join(', ')}`;
    const box = $('#copyBox'); box.hidden = false; box.value = txt; box.select();
    try { navigator.clipboard.writeText(txt).then(() => { $('#copy').textContent = '✔ Copied'; }); } catch (e) { }
  };
}
function wtPrintHTML() {
  const M = WT_MODES[wt.mode];
  return `<div class="sheet"><h2>Spelling test · ${M.short}</h2><p>Name: ______________________ &nbsp; Date: ____________</p>
    ${wt.items.map((it, k) => `<div class="pline"><span>${k + 1}.</span><i></i></div>${wt.mode === 'own' || it.t.length > 1 ? `<div class="pline"><span></span><i></i></div>` : ''}`).join('')}</div>
   <div class="sheet key"><h2>Answer key · ${M.short} · ${today()}</h2><p>${M.note}</p><ol>${wt.items.map(it => `<li>${wtBold(it.s)}</li>`).join('')}</ol><p><b>Words marked:</b> ${wtWords().map(esc).join(', ')}</p></div>`;
}
function wtRun() {
  const it = wt.items[wt.i], last = wt.i === wt.items.length - 1;
  app.innerHTML = `<main class="q"><div class="top"><button class="x" id="back" aria-label="Back">←</button><div class="meta">📝 ${WT_MODES[wt.mode].short}<br>${wt.i + 1} of ${wt.items.length}</div><div></div></div>
   <div class="gr">${wt.mode === 'own' ? '✏️' : '🗣️'}</div>
   <h2 class="prompt">${wt.mode === 'own' ? 'Write a sentence using ' + (it.t.length > 1 ? 'all of these words' : 'this word') : 'Write this sentence'}</h2>
   <div class="card center wtshow">${wt.hide ? '<p class="mute">Words hidden. Tap 🔊 to hear them.</p>' : `<div class="sentence">${wtBold(it.s)}</div>`}</div>
   <div class="row" style="justify-content:center"><button class="btn small" id="say" ${canSpeak() ? '' : 'hidden'}>🔊 Read it out</button><button class="btn small ghost" id="slow" ${canSpeak() ? '' : 'hidden'}>🐢 Slowly</button><button class="btn small ghost" id="hide">${wt.hide ? '👀 Show words' : '🙈 Hide words'}</button></div>
   <p class="mute center" style="font-size:14px">${wt.hide ? 'She can use the app on her own: it reads each one aloud.' : 'Keep the screen away from her, or hide the words and let the app read them out.'}</p>
   <div class="row" style="justify-content:space-between;margin-top:16px"><button class="btn small" id="prev" ${wt.i ? '' : 'disabled'}>← Back</button><button class="btn small primary" id="nx">${last ? 'Finish → mark it' : 'Next →'}</button></div></main>`;
  window.scrollTo(0, 0);
  $('#back').onclick = () => { try { speechSynthesis.cancel(); } catch (e) { } wtPreview(); };
  $('#say').onclick = () => speak(wtSay(it), false);
  $('#slow').onclick = () => speak(wtSay(it), true);
  $('#hide').onclick = () => { wt.hide = !wt.hide; wtRun(); };
  $('#prev').onclick = () => { wt.i--; wtRun(); };
  $('#nx').onclick = () => { if (last) wtMark(); else { wt.i++; wtRun(); } };
  if (wt.hide) speak(wtSay(it), false);
}
function wtMark() {
  try { speechSynthesis.cancel(); } catch (e) { }
  const words = wtWords(), wrong = new Set();
  const draw = () => {
    app.innerHTML = `<main><div class="top"><button class="x" id="back" aria-label="Back">←</button><div class="meta">📝 Mark the test</div><div></div></div>
     <h2 class="center">Tap any word she spelled wrong</h2><p class="sub center">Only the target words count. Other mistakes are worth chatting about, but they don't change her progress.</p>
     <div class="wtmark">${words.map(w => { const p = BY[w] ? P(BY[w]) : {}; return `<button class="wtw ${wrong.has(w) ? 'x' : ''}" data-w="${esc(w)}">${wrong.has(w) ? '✗' : '✓'} ${esc(w)}${p.mastered ? ' <span class="mute">(tamed)</span>' : ''}</button>`; }).join('')}</div>
     <p class="center"><b>${words.length - wrong.size} / ${words.length}</b> right</p>
     <button class="btn primary" id="save">Save results</button></main>`;
    window.scrollTo(0, 0);
    $('#back').onclick = () => wtPreview();
    document.querySelectorAll('.wtw').forEach(b => b.onclick = () => { const w = b.dataset.w; wrong.has(w) ? wrong.delete(w) : wrong.add(w); draw(); });
    $('#save').onclick = () => wtSave(words, [...wrong]);
  };
  draw();
}
function wtSave(words, wrong) {
  const t = today(), escaped = [], checked = [], practise = [];
  words.forEach(w => {
    const W = BY[w]; if (!W) return; const p = P(W);
    if (wrong.includes(w)) {
      p.misses = (p.misses || 0) + 1;
      if (p.mastered) { p.mastered = false; p.days = p.days.slice(0, 2); p.stage = 2; p.lastStageDay = t; S.bossReady = false; S.champion = false; escaped.push(W); }
      else { p.stage = Math.max(0, (p.stage || 0) - 1); practise.push(W); }
    } else if (p.mastered) { p.lastSeen = t; checked.push(W); }
  });
  S.tests = (S.tests || []).concat({ date: t, mode: wt.mode, total: words.length, wrong }).slice(-20);
  const right = words.length - wrong.length; S.stars += right * 2;
  updateBoss(); save();
  const chips = l => `<div class="reveal">${l.map(w => `<span class="chip">${w.emoji} ${esc(w.word)}</span>`).join('')}</div>`;
  app.innerHTML = `<main class="center"><div class="gr">${wrong.length ? '📝' : '🏆'}</div><h1>${right} / ${words.length}</h1><p class="mute">+${right * 2} ⭐ for the words she got right</p>
   ${checked.length ? `<div class="card"><b>Still tamed</b> (counts as a check-up)${chips(checked)}</div>` : ''}
   ${escaped.length ? `<div class="card"><b>Escaped</b>: back in training for one more day${chips(escaped)}</div>` : ''}
   ${practise.length ? `<div class="card"><b>Still in training</b>: moved back a round${chips(practise)}</div>` : ''}
   <button class="btn primary" id="hm">Done</button><button class="btn" id="again">Another test</button></main>`;
  if (!wrong.length) confetti(['🏆', '⭐', '📝']);
  $('#hm').onclick = () => { wt = null; view = 'home'; render(); };
  $('#again').onclick = () => wtSetup();
}

/* ---------- add flashcard words by voice ---------- */
let dictNS = null, dictTried = false, voiceRec = null, voiceOn = false, voiceWant = false, voicePick = {}, voiceErr = '';
const inFrame = (() => { try { return window.self !== window.top; } catch (e) { return true; } })();
(function acquireDict(n) { // Claude's dictation: window.claude can appear after this script first runs, so keep looking for a while
  try {
    if (window.claude && typeof window.claude.use === 'function') {
      window.claude.use('dictation').then(d => { dictNS = d || null; dictTried = true; if (view === 'voice') voiceButtons(); }).catch(() => { dictTried = true; if (view === 'voice') voiceButtons(); });
      return;
    }
  } catch (e) { }
  if (n < 40) setTimeout(() => acquireDict(n + 1), 500); else { dictTried = true; if (view === 'voice') voiceButtons(); }
})(0);
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const VOICE_STOP = new Set('the a an and um umm er erm uh ah next word words okay ok then also so comma full stop period is it its that this and then right yes no oh please'.split(' '));
const VOICE_ALIAS = { '40': 'forty', fourty: 'forty', '12th': 'twelfth', twelveth: 'twelfth', q: 'queue', cue: 'queue', rime: 'rhyme', yot: 'yacht', yaught: 'yacht', lightening: 'lightning', program: 'programme', neighbor: 'neighbour', marvelous: 'marvellous', liesure: 'leisure', sincerly: 'sincere', stomache: 'stomach' };
function lev(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...new Array(b.length).fill(0)]); for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) { d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1); }
  return d[a.length][b.length];
}
function sound(w) {
  let s = w.replace(/ph/g, 'f').replace(/ck|q/g, 'k').replace(/c(?=[eiy])/g, 's').replace(/c/g, 'k').replace(/x/g, 'ks').replace(/z/g, 's');
  s = s[0] + s.slice(1).replace(/[aeiouyhw]/g, '');
  return s.replace(/(.)\1+/g, '$1');
}
function voiceFind(tok) {
  if (BY[tok]) return { w: tok, sure: true };
  if (VOICE_ALIAS[tok] && BY[VOICE_ALIAS[tok]]) return { w: VOICE_ALIAS[tok], sure: true };
  if (/ize$/.test(tok) && BY[tok.replace(/ize$/, 'ise')]) return { w: tok.replace(/ize$/, 'ise'), sure: true };
  for (const [suf, add] of [['ies', 'y'], ['es', ''], ['s', ''], ['ed', ''], ['d', ''], ['ing', ''], ['ing', 'e'], ['ly', '']]) {
    if (tok.endsWith(suf) && BY[tok.slice(0, -suf.length) + add]) return { w: tok.slice(0, -suf.length) + add, sure: true };
  }
  if (tok.length < 3) return null;
  let best = null, bd = 9;
  LIST.forEach(W => { const w = W.word, d = lev(tok, w), lim = w.length <= 5 ? 1 : 2; if ((d <= lim || (sound(tok) === sound(w) && d <= 3)) && d < bd) { bd = d; best = w; } });
  return best ? { w: best, sure: false } : null;
}
function voiceMatch(text) {
  const toks = String(text).toLowerCase().replace(/[‘’]/g, "'").split(/[^a-z0-9']+/).map(t => t.replace(/^'+|'+$/g, '')).filter(Boolean);
  const found = new Map(), maybe = new Map(), unknown = new Set();
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (VOICE_STOP.has(t)) continue;
    let m = voiceFind(t);
    if ((!m || !m.sure) && toks[i + 1] && BY[t + toks[i + 1]]) { m = { w: t + toks[i + 1], sure: true }; i++; }
    if (m && m.sure) found.set(m.w, t);
    else if (m) { if (!found.has(m.w)) maybe.set(m.w, t); }
    else unknown.add(t);
  }
  found.forEach((_, w) => maybe.delete(w));
  return { found, maybe, unknown };
}
function voiceView() {
  shell(`<div class="top"><button class="x" id="vBack" aria-label="Back">←</button><div class="meta">🃏 Flashcard words</div><div></div></div>
   <h1>🎤 Say them</h1><p class="sub">Say each flashcard word she knows, with a short pause between words. Only words on the word list are kept. Anything else is set aside so it can't be added by mistake.</p>
   <div class="card center"><button class="mic" id="vMic" aria-label="Start listening">🎤</button><div id="vState" class="mute" style="font-weight:700;margin-top:8px"></div><div id="vPartial" class="vpart"></div></div>
   <label for="vText" style="font-weight:800">What it heard</label>
   <textarea id="vText" spellcheck="false" placeholder="Words you say appear here. You can also type, paste, or use your keyboard's microphone button."></textarea>
   <div id="vReview"></div>
   <button class="btn primary" id="vAdd" disabled>Add as tamed</button>
   <div class="row"><button class="btn small" id="vCopy">📋 Copy the words</button><button class="btn small ghost" id="vClear">Clear</button></div>`, 'settings');
  $('#vBack').onclick = () => { voiceStop(); view = 'settings'; render(); };
  $('#vText').oninput = voiceReview;
  $('#vClear').onclick = () => { $('#vText').value = ''; voicePick = {}; voiceReview(); };
  $('#vCopy').onclick = () => { const w = voiceChosen().join('\n'); try { navigator.clipboard.writeText(w).then(() => { $('#vCopy').textContent = '✔ Copied'; }); } catch (e) { } };
  $('#vAdd').onclick = () => { const w = voiceChosen(); if (!w.length) return; voiceStop(); const r = importFlash(w.join('\n')); voicePick = {}; view = 'settings'; showFlash(r); };
  $('#vMic').onclick = voiceToggle;
  voiceButtons(); voiceReview();
}
function voiceEngine() { return dictNS ? 'claude' : (!inFrame && SR) ? 'browser' : null; } // the browser's own recogniser is always blocked inside the Claude viewer
function voiceButtons() {
  const mic = $('#vMic'), st = $('#vState'); if (!mic) return;
  const eng = voiceEngine();
  mic.disabled = !eng; mic.classList.toggle('on', voiceOn);
  st.textContent = voiceErr ? voiceErr
    : eng ? (voiceOn ? 'Listening… tap to stop' : 'Tap the microphone to start')
    : inFrame && !dictTried ? 'Connecting the microphone…'
    : inFrame ? 'Voice input isn’t available here. In the Claude version it needs Chrome or Edge, or the Claude desktop app. You can still use your keyboard’s microphone button in the box below.'
    : 'Voice input isn’t available in this browser. Use your keyboard’s microphone button in the box below instead.';
}
function voiceAppend(text) {
  const box = $('#vText'); if (!box || !text) return;
  box.value = (box.value.trim() ? box.value.trim() + '\n' : '') + text.trim(); voiceReview();
}
function voiceToggle() {
  if (voiceOn) { voiceStop(); return; }
  const eng = voiceEngine(); if (!eng) return;
  voiceWant = true; voiceErr = '';
  if (eng === 'claude') {
    const d = dictNS;
    let p;
    try { p = d.start(); } catch (e) { p = Promise.reject(e); }
    voiceOn = true; voiceButtons();
    Promise.resolve(p).catch(err => {
      const code = String(err && (err.code || err.reason || err.message || err));
      voiceOn = false; voiceWant = false;
      voiceErr = code.includes('not_granted') ? 'The microphone was turned down for this page. You can still type, or use your keyboard’s microphone. To allow it again, check the microphone setting for claude.ai in your browser.'
        : code.includes('dismissed') ? 'The microphone request was closed. Tap the microphone to try again.'
        : `Couldn’t start listening (${code.slice(0, 60)}). Tap to try again.`;
      voiceButtons(); setTimeout(() => { if (voiceErr && !code.includes('not_granted')) { voiceErr = ''; voiceButtons(); } }, 6000);
    });
    if (!d._wgWired) {
      d._wgWired = true;
      d.onPartial(({ text }) => { const el = $('#vPartial'); if (el) el.textContent = text || ''; });
      d.onFinal(({ text }) => { const el = $('#vPartial'); if (el) el.textContent = ''; voiceAppend(text); });
      d.onState(({ state }) => { voiceOn = state === 'listening'; voiceButtons(); });
    }
  } else {
    try {
      voiceRec = new SR(); voiceRec.lang = 'en-GB'; voiceRec.continuous = true; voiceRec.interimResults = true;
      voiceRec.onresult = e => { let part = ''; for (let i = e.resultIndex; i < e.results.length; i++) { const r = e.results[i]; if (r.isFinal) voiceAppend(r[0].transcript); else part += r[0].transcript; } const el = $('#vPartial'); if (el) el.textContent = part; };
      voiceRec.onerror = e => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { voiceWant = false; voiceErr = 'Microphone not allowed. Check the microphone permission for this site in your browser, or use your keyboard’s microphone.'; voiceButtons(); } };
      voiceRec.onend = () => { if (voiceWant && view === 'voice') { try { voiceRec.start(); return; } catch (e) { } } voiceOn = false; voiceButtons(); };
      voiceRec.start(); voiceOn = true; voiceButtons();
    } catch (e) { voiceOn = false; voiceButtons(); }
  }
}
function voiceStop() {
  voiceWant = false;
  try { if (dictNS && voiceOn) dictNS.stop().catch(() => { }); } catch (e) { }
  try { if (voiceRec) voiceRec.stop(); } catch (e) { }
  voiceOn = false; voiceButtons();
}
function voiceChosen() {
  const r = voiceMatch(($('#vText') || {}).value || '');
  return [...r.found.keys()].filter(w => voicePick[w] !== false && !P(BY[w]).mastered).concat([...r.maybe.keys()].filter(w => voicePick[w] === true && !P(BY[w]).mastered));
}
function voiceReview() {
  const box = $('#vReview'); if (!box) return;
  const r = voiceMatch($('#vText').value), chip = (w, heard, isMaybe) => {
    const tamed = P(BY[w]).mastered, on = isMaybe ? voicePick[w] === true : voicePick[w] !== false;
    return `<button class="vchip ${tamed ? 'tamed' : on ? 'on' : ''}" data-vw="${esc(w)}" data-maybe="${isMaybe ? 1 : 0}" ${tamed ? 'disabled' : ''}>${tamed ? '🏆' : on ? '✓' : '○'} ${esc(w)}${isMaybe ? ` <span class="mute">(heard “${esc(heard)}”)</span>` : ''}${tamed ? ' <span class="mute">already tamed</span>' : ''}</button>`;
  };
  box.innerHTML = (r.found.size ? `<h3>On the list</h3><p class="sub">Tap a word to leave it out.</p><div class="vchips">${[...r.found].map(([w, h]) => chip(w, h, false)).join('')}</div>` : '')
    + (r.maybe.size ? `<h3>Did you mean…?</h3><p class="sub">These sounded close to a list word. Tap the right ones to include them.</p><div class="vchips">${[...r.maybe].map(([w, h]) => chip(w, h, true)).join('')}</div>` : '')
    + (r.unknown.size ? `<h3>Not on the list</h3><p class="sub">Ignored. If one was misheard, correct it in the box above.</p><div class="vchips">${[...r.unknown].map(t => `<span class="vchip off">${esc(t)}</span>`).join('')}</div>` : '');
  box.querySelectorAll('[data-vw]').forEach(b => b.onclick = () => { const w = b.dataset.vw, isMaybe = b.dataset.maybe === '1'; voicePick[w] = isMaybe ? !(voicePick[w] === true) : voicePick[w] === false; voiceReview(); });
  const n = voiceChosen().length, add = $('#vAdd');
  add.disabled = !n; add.textContent = n ? `Add ${n} word${n > 1 ? 's' : ''} as tamed` : 'Add as tamed';
}

// Child-friendly meanings for the 100 words. Used as clues (spelling never shown) and in the Lab's word-meaning gremlins.
const MEANINGS = {"accommodate": "have enough room for someone, or give them a place to stay","accompany": "go somewhere with someone","according": "as said or shown by (“___ to the map…”)","achieve": "succeed in doing something","aggressive": "ready to attack or argue in an angry way","amateur": "someone who does something for fun, not as their paid job","ancient": "very, very old","apparent": "clear or obvious; easy to see or understand","appreciate": "be thankful for something, or understand how good it is","attached": "fixed or joined to something","available": "free to be used or bought","average": "normal or typical; also the middle amount when a total is shared out","awkward": "clumsy or uncomfortable","bargain": "something bought cheaply","bruise": "a purple mark on the skin after a knock","category": "a group of things that are alike in some way","cemetery": "a place where people are buried","committee": "a small group of people chosen to plan or decide things for a bigger group","communicate": "share information or feelings with others","community": "the people who live in one area, or who share something in common","competition": "a contest to find a winner","conscience": "the feeling inside you that tells you what is right and wrong","conscious": "awake and aware of what is happening around you","controversy": "a big disagreement, often in public, about something people feel strongly about","convenience": "something that makes life easier or saves time","correspond": "write letters or messages to each other; or match up with something","criticise": "say what you think is wrong with someone or something","curiosity": "wanting to find things out","definite": "certain and fixed; not going to change","desperate": "feeling there is little hope, and willing to try anything","determined": "having made up your mind, and not giving up","develop": "grow or change gradually","dictionary": "a book of word meanings","disastrous": "terribly bad","embarrass": "make someone feel awkward or silly in front of others","environment": "the natural world around us: land, air, water, plants and animals","equip": "give someone the things they need","especially": "more than usual; particularly","exaggerate": "make something sound bigger or better than it really is","excellent": "very good indeed","existence": "being real or being alive","explanation": "words that make something clear","familiar": "well known to you","foreign": "from or belonging to another country","forty": "the number 40","frequently": "often; many times","government": "the group of people who run a country and make its big decisions","guarantee": "a firm promise that something will happen or will work","harass": "keep bothering or pestering someone in a way that upsets them","hindrance": "something that gets in the way and makes a task harder","identity": "who someone is: their name and what makes them themselves","immediate": "happening straight away, with no waiting","individual": "one single person, rather than a group","interfere": "get involved in something that isn't your business","interrupt": "stop someone while they are speaking","language": "the words people speak and write","leisure": "free time when you can relax or do what you enjoy","lightning": "a flash of light in a storm","marvellous": "wonderful","mischievous": "playfully naughty","muscle": "a body part that helps you move","necessary": "needed","neighbour": "someone who lives next door","nuisance": "a person or thing that is annoying","occupy": "fill up a space or a time, or live in a place","occur": "happen","opportunity": "a good chance to do something","parliament": "the group of elected people who make a country's laws","persuade": "get someone to do or believe something by giving good reasons","physical": "to do with the body, or with real things you can touch","prejudice": "an unfair opinion about someone, formed before you know the facts","privilege": "a special right or advantage that only some people have","profession": "a job that needs special training, like teaching or nursing","programme": "a show on TV or radio","pronunciation": "the way a word is said out loud","queue": "a line of people waiting","recognise": "know someone or something from before","recommend": "say that something is good and suggest someone tries it","relevant": "connected to what is being talked about","restaurant": "a place to buy and eat meals","rhyme": "words that end with the same sound","rhythm": "a regular beat","sacrifice": "give up something you value to help someone or something else","secretary": "a person who organises letters, records and meetings for others","shoulder": "where your arm joins your body","signature": "your name, written by you","sincere": "honest; really meaning what you say","soldier": "a member of an army","stomach": "where food goes after you swallow","sufficient": "enough for what is needed","suggest": "put forward an idea","symbol": "a sign or picture that stands for something else","system": "a set of parts or steps that work together","temperature": "how hot or cold something is","thorough": "careful and complete, missing nothing out","twelfth": "number 12 in a list","variety": "lots of different kinds of something","vegetable": "a plant you eat, like a carrot","vehicle": "a car, bus, lorry or van","yacht": "a sailing boat"
};
/* ---------- word meanings: definitions everywhere + Lab vocabulary gremlins ---------- */
const meaningOf = w => MEANINGS[w] || '';
const exampleOf = w => (typeof DICT1 !== 'undefined' && DICT1[w]) || '';
const meanNote = w => meaningOf(w) ? `<div class="note mean">📖 <b>Meaning:</b> ${esc(meaningOf(w))}</div>` : '';
function wordCard(w) {
  const W = BY[w]; if (!W) return;
  document.querySelectorAll('.wcard').forEach(x => x.remove());
  const d = document.createElement('div'); d.className = 'wcard';
  d.innerHTML = `<div class="wcbox" role="dialog" aria-label="${esc(w)}"><div class="gr">${W.emoji}</div><div class="bigword">${wordMarked(W)}</div>
    ${meaningOf(w) ? `<p class="wcm">${esc(meaningOf(w))}</p>` : '<p class="mute">No meaning saved for this word.</p>'}
    ${exampleOf(w) ? `<p class="wce">\u201c${wtBold(exampleOf(w))}\u201d</p>` : ''}
    <div class="row" style="justify-content:center">${canSpeak() ? '<button class="btn small" data-wcsay>🔊 Hear it</button>' : ''}<button class="btn small primary" data-wcclose>Close</button></div></div>`;
  document.body.appendChild(d);
  d.onclick = e => { if (e.target === d || e.target.closest('[data-wcclose]')) d.remove(); if (e.target.closest('[data-wcsay]')) speak(w); };
  speak(w);
}
/* Lab: 4 vocabulary gremlins of 25 words each, in alphabetical order */
const VOCAB_WORDS = BUILTIN.map(s => s.split('|')[0].replace(/[\[\]]/g, '')).filter(w => MEANINGS[w]).sort();
const VOCAB_EMOJI = ['🦒', '🐳', '🦩', '🦥'];
function vocabQ(words, lv) {
  const w = pick(words), others = n => shuffle(words.filter(x => x !== w)).slice(0, n);
  const ex = exampleOf(w), explain = `<b>${esc(w)}</b>: ${esc(meaningOf(w))}${ex ? `<br><i>\u201c${wtBold(ex)}\u201d</i>` : ''}`;
  const r = rnd(100), cut = [[50, 80, 100, 100], [25, 55, 85, 100], [15, 40, 70, 100]][Math.min(2, lv)];
  if (r < cut[0]) return { kind: 'choice', small: true, prompt: `What does <b>${esc(w)}</b> mean?`, html: '', answer: meaningOf(w), options: shuffle([meaningOf(w), ...others(3).map(meaningOf)]), explain, review: w };
  if (r < cut[1]) return { kind: 'choice', prompt: 'Which word means\u2026', html: `<div class="sentence">${esc(meaningOf(w))}</div>`, answer: w, options: shuffle([w, ...others(3)]), explain };
  if (r < cut[2] && ex) {
    const start = /^\[/.test(ex), show = x => start ? cap(x) : x;
    return { kind: 'choice', prompt: 'Which word fits the gap?', html: `<div class="sentence">${esc(ex).replace(/\[.+?\]/, '<span class="gap">?</span>')}</div>`, answer: show(w), options: shuffle([w, ...others(3)]).map(show), explain, review: w };
  }
  return { kind: 'type', prompt: 'Write the word that means\u2026', html: `<div class="sentence">${esc(meaningOf(w))}</div>`, answer: w, say: w, explain, placeholder: 'Type the word' };
}
for (let k = 0; k < 4; k++) {
  const words = VOCAB_WORDS.slice(k * 25, k === 3 ? undefined : (k + 1) * 25);
  if (!words.length) continue;
  PACKS.push({
    id: 'mean' + (k + 1), group: 'Word meanings', name: `Meanings ${k + 1}: ${words[0]} to ${words[words.length - 1]}`, emoji: VOCAB_EMOJI[k], eg: words.slice(0, 3).join(' · ') + ' \u2026', gen: lv => vocabQ(words, lv),
    intro: '<p>Knowing what a word means makes it much easier to use it in your own sentences. Read through these, then train to tame them.</p><table class="gloss">' + words.map(w => `<tr><td><b>${esc(w)}</b></td><td>${esc(meaningOf(w))}</td></tr>`).join('') + '</table>'
  });
}
/* one-off: every word on the built-in list has been learned with flashcards, so mark them all tamed */
function markAllFlash(stamp) {
  const t = today(); let n = 0;
  LIST.forEach(W => { if (!VOCAB_WORDS.includes(W.word)) return; const p = P(W); if (p.mastered) return; Object.assign(p, { flash: true, mastered: true, days: [t, t, t], stage: 3, lastCredit: t, lastSeen: '', lastStageDay: t }); n++; });
  S.unlocked = LIST.length; S.bossReady = false; S.batchStart = LIST.length;
  S.champion = LIST.every(W => P(W).mastered);
  S.settings.checks = Math.max(S.settings.checks || 0, 5);
  S[stamp] = true; if (n) S.allNote = n;
  updateBoss(); save(); return n;
}

/* ---------- crossword: puzzles built from her words, meanings as clues ---------- */
let CW_MAX = 13; // widest/tallest grid that stays readable on a phone (15 for large)
const CW_SIZES = { small: 8, medium: 12, large: 16 };
function cwCandidates() {
  const pool = LIST.filter((w, i) => (i < S.unlocked || P(w).mastered || P(w).flash) && /^[a-z]+$/.test(w.word) && w.word.length >= 3);
  const due = new Set(dueChecks().map(w => w.word));
  const score = w => { const p = P(w); return (due.has(w.word) ? 3 : 0) + (!p.mastered ? 2 : 0) + (p.misses ? 1 : 0) + Math.random() * 2.5; };
  return pool.map(w => [w.word, score(w)]).sort((a, b) => b[1] - a[1]).map(x => x[0]);
}
function cwAttempt(order, target) {
  const grid = new Map(), dirs = new Map(), placed = [];
  const K = (r, c) => r + ',' + c;
  const bbox = () => { let a = 1e9, b = -1e9, c = 1e9, d = -1e9; grid.forEach((_, k) => { const [r, cc] = k.split(',').map(Number); a = Math.min(a, r); b = Math.max(b, r); c = Math.min(c, cc); d = Math.max(d, cc); }); return { r0: a, r1: b, c0: c, c1: d }; };
  const put = (w, r, c, dir) => { const [dr, dc] = dir === 'a' ? [0, 1] : [1, 0]; for (let i = 0; i < w.length; i++) { const k = K(r + dr * i, c + dc * i); grid.set(k, w[i]); if (!dirs.has(k)) dirs.set(k, new Set()); dirs.get(k).add(dir); } placed.push({ w, r, c, dir }); };
  const fits = (w, r, c, dir) => {
    const [dr, dc] = dir === 'a' ? [0, 1] : [1, 0];
    if (grid.has(K(r - dr, c - dc)) || grid.has(K(r + dr * w.length, c + dc * w.length))) return -1;
    let cross = 0;
    for (let i = 0; i < w.length; i++) {
      const rr = r + dr * i, cc = c + dc * i, k = K(rr, cc), ch = grid.get(k);
      if (ch !== undefined) { if (ch !== w[i] || dirs.get(k).has(dir)) return -1; cross++; }
      else if (grid.has(K(rr + dc, cc + dr)) || grid.has(K(rr - dc, cc - dr))) return -1;
    }
    if (!cross) return -1;
    const b = bbox(), r0 = Math.min(b.r0, r), c0 = Math.min(b.c0, c), r1 = Math.max(b.r1, r + dr * (w.length - 1)), c1 = Math.max(b.c1, c + dc * (w.length - 1));
    if (r1 - r0 + 1 > CW_MAX || c1 - c0 + 1 > CW_MAX) return -1;
    return cross;
  };
  const first = order.find(w => w.length <= CW_MAX); if (!first) return null;
  put(first, 0, 0, 'a');
  for (let pass = 0; pass < 2 && placed.length < target; pass++) {
    for (const w of order) {
      if (placed.length >= target) break;
      if (w.length > CW_MAX || placed.some(p => p.w === w)) continue;
      const opts = [];
      grid.forEach((ch, k) => {
        const [cr, cc] = k.split(',').map(Number);
        for (let i = 0; i < w.length; i++) if (w[i] === ch) for (const dir of ['a', 'd']) {
          if (dirs.get(k).has(dir)) continue;
          const r = dir === 'd' ? cr - i : cr, c = dir === 'a' ? cc - i : cc, x = fits(w, r, c, dir);
          if (x > 0) opts.push({ r, c, dir, x: x + Math.random() * 0.5 });
        }
      });
      if (opts.length) { opts.sort((a, b) => b.x - a.x); const o = opts[0]; put(w, o.r, o.c, o.dir); }
    }
  }
  const b = bbox();
  return { words: placed.map(p => ({ ...p, r: p.r - b.r0, c: p.c - b.c0 })), rows: b.r1 - b.r0 + 1, cols: b.c1 - b.c0 + 1 };
}
function cwBuild(size) {
  const target = CW_SIZES[size] || 12, cands = cwCandidates(); CW_MAX = size === 'large' ? 15 : size === 'small' ? 11 : 13;
  if (cands.length < 3) return null;
  let best = null;
  for (let t = 0; t < 60; t++) {
    const head = cands.slice(0, Math.min(cands.length, target * 3)), order = t < 30 ? head.slice() : shuffle(head);
    if (t % 3 === 0) order.sort((a, b) => b.length - a.length + (Math.random() - 0.5) * 6);
    const res = cwAttempt(order, target); if (!res) continue;
    const sc = res.words.length * 1000 - res.rows * res.cols - Math.abs(res.rows - res.cols) * 4;
    if (!best || sc > best.sc) best = { ...res, sc };
    if (res.words.length >= target && t > 12) break;
  }
  if (!best) return null;
  // number the starts in reading order
  const starts = [...new Set(best.words.map(w => w.r * 100 + w.c))].sort((a, b) => a - b);
  best.words.forEach(w => { w.num = starts.indexOf(w.r * 100 + w.c) + 1; });
  best.words.sort((a, b) => a.num - b.num || (a.dir < b.dir ? -1 : 1));
  delete best.sc;
  return best;
}
const cwCells = w => { const [dr, dc] = w.dir === 'a' ? [0, 1] : [1, 0]; return [...w.w].map((ch, i) => (w.r + dr * i) + ',' + (w.c + dc * i)); };
const cwClue = w => MEANINGS[w.w] ? MEANINGS[w.w] : (BY[w.w] && BY[w.w].hint) || `Listen to the word (it starts with ${w.w[0]})`;
let cw = null; // { p, e: entries, h: helped word indexes, cur: {k, i} }
function cwNew(size) {
  const p = cwBuild(size); if (!p) return false;
  cw = { p, e: {}, h: [], size, cur: null, done: false };
  S.cross = { p, e: {}, h: [], size }; save(); return true;
}
function crossView() {
  if (!cw && S.cross && S.cross.p && !S.cross.done) cw = { p: S.cross.p, e: S.cross.e || {}, h: S.cross.h || [], size: S.cross.size || 'medium', cur: null, done: false };
  if (!cw) return crossSetup();
  crossPlay();
}
function crossSetup() {
  const n = cwCandidates().length;
  shell(`<h1>🧩 Crossword</h1><p class="sub">A new puzzle every time, made from her gremlin words. The clues are the words' meanings, so she has to work out the word and spell it from memory.</p>
   <div class="card"><b>Size</b>
    ${Object.entries(CW_SIZES).map(([k, v], i) => `<label class="wtopt"><input type="radio" name="cws" value="${k}" ${k === ((cw && cw.size) || 'medium') ? 'checked' : ''}><span><b>${cap(k)}</b> · about ${v} words</span></label>`).join('')}
    <p class="sub" style="margin:4px 0 0">Words that are due a check-up or still in training are picked first. ${n} words available.</p></div>
   <button class="btn primary" id="cwGo" ${n >= 3 ? '' : 'disabled'}>Make a crossword</button>`, 'home');
  $('#cwGo').onclick = () => { if (cwNew(document.querySelector('[name=cws]:checked').value)) crossPlay(); };
}
function cwSave() { S.cross = { p: cw.p, e: cw.e, h: cw.h, size: cw.size, done: cw.done }; save(); }
function cwWordsAt(k) { return cw.p.words.map((w, i) => cwCells(w).includes(k) ? i : -1).filter(i => i >= 0); }
function crossPlay() {
  const p = cw.p, letters = {}, nums = {};
  p.words.forEach(w => { cwCells(w).forEach((k, i) => { letters[k] = w.w[i]; }); nums[w.r + ',' + w.c] = w.num; });
  const clues = d => p.words.map((w, i) => [w, i]).filter(([w]) => w.dir === d).map(([w, i]) => `<li data-ci="${i}"><b>${w.num}</b> ${esc(cwClue(w))} <span class="mute">(${w.w.length})</span></li>`).join('');
  let cells = '';
  for (let r = 0; r < p.rows; r++) for (let c = 0; c < p.cols; c++) {
    const k = r + ',' + c;
    cells += letters[k] ? `<div class="cwc">${nums[k] ? `<span class="cwn">${nums[k]}</span>` : ''}<input data-k="${k}" maxlength="2" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" aria-label="Square ${r + 1}, ${c + 1}" value="${esc((cw.e[k] || '').toUpperCase())}"></div>` : '<div class="cwx"></div>';
  }
  app.innerHTML = `<main class="cwmain"><div class="top"><button class="x" id="cwBack" aria-label="Back">←</button><div class="meta">🧩 Crossword · ${p.words.length} words</div><div class="chip">⭐ ${S.stars}</div></div>
   <div class="cwbar" id="cwBar"><span id="cwClue">Tap a square or a clue to start.</span>${canSpeak() ? '<button class="btn small" id="cwSay" aria-label="Hear the word">🔊</button>' : ''}</div>
   <div class="cwgrid" style="--cols:${p.cols}">${cells}</div>
   <div class="row cwtools"><button class="btn small" id="cwCheck">✔ Check</button><button class="btn small" id="cwHint">💡 Reveal a letter</button><button class="btn small ghost" id="cwReveal">Show answers</button></div>
   <p class="mute" style="font-size:14px;margin:2px 0 10px">Check marks wrong letters in red. Words she needed help with come back for a check-up.</p>
   <div class="cwclues"><div><h3>Across</h3><ol>${clues('a')}</ol></div><div><h3>Down</h3><ol>${clues('d')}</ol></div></div>
   <button class="btn" id="cwPrint">🖨 Print the puzzle and answers</button>
   <button class="btn" id="cwCopy">📋 Copy the clues and answers</button>
   <button class="btn ghost" id="cwNewBtn">🔄 A different crossword</button>
   <textarea id="cwBox" hidden readonly></textarea>
   <div class="printonly">${cwPrintHTML(letters, nums)}</div></main>`;
  window.scrollTo(0, 0);
  const inp = k => document.querySelector(`.cwgrid input[data-k="${k}"]`);
  const select = (k, wi) => {
    const ws = cwWordsAt(k); if (!ws.length) return;
    if (wi === undefined || !ws.includes(wi)) wi = cw.cur && ws.includes(cw.cur.i) ? cw.cur.i : ws[0];
    cw.cur = { k, i: wi };
    document.querySelectorAll('.cwc').forEach(x => x.classList.remove('on', 'at'));
    cwCells(p.words[wi]).forEach(kk => inp(kk).parentNode.classList.add('on'));
    inp(k).parentNode.classList.add('at');
    document.querySelectorAll('.cwclues li').forEach(li => li.classList.toggle('on', +li.dataset.ci === wi));
    const w = p.words[wi];
    $('#cwClue').innerHTML = `<b>${w.num} ${w.dir === 'a' ? 'across' : 'down'}</b> · ${esc(cwClue(w))} <span class="mute">(${w.w.length})</span>`;
  };
  const move = step => { const cs = cwCells(p.words[cw.cur.i]), j = cs.indexOf(cw.cur.k) + step; if (j >= 0 && j < cs.length) { inp(cs[j]).focus(); select(cs[j], cw.cur.i); } };
  document.querySelectorAll('.cwgrid input').forEach(el => {
    const k = el.dataset.k;
    el.onfocus = () => { if (!cw.cur || cw.cur.k !== k) select(k); el.select(); };
    el.onclick = () => { if (cw.cur && cw.cur.k === k) { const ws = cwWordsAt(k); if (ws.length > 1) select(k, ws.find(i => i !== cw.cur.i)); } setTimeout(() => el.select(), 0); };
    const setLetter = ch => {
      el.value = ch.toUpperCase(); el.parentNode.classList.remove('bad');
      if (ch) { cw.e[k] = ch.toLowerCase(); cwSave(); if (cw.cur) move(1); cwComplete(); } else { delete cw.e[k]; cwSave(); }
    };
    el.oninput = () => { // phone keyboards: work out which letter is new, wherever the cursor was
      const old = (cw.e[k] || '').toUpperCase(), v = el.value.toUpperCase().replace(/[^A-Z]/g, '');
      const fresh = old && v.length > 1 ? v.replace(old, '') : v;
      setLetter((fresh.slice(-1) || v.slice(-1) || '').toLowerCase());
    };
    el.onkeydown = e => {
      if (/^[a-z]$/i.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); setLetter(e.key.toLowerCase()); return; }
      if (e.key === 'Backspace' && !el.value && cw.cur) { e.preventDefault(); const cs = cwCells(p.words[cw.cur.i]), j = cs.indexOf(k); if (j > 0) { const kk = cs[j - 1]; delete cw.e[kk]; inp(kk).value = ''; cwSave(); inp(kk).focus(); select(kk, cw.cur.i); } }
      const arrows = { ArrowRight: [0, 1], ArrowLeft: [0, -1], ArrowDown: [1, 0], ArrowUp: [-1, 0] };
      if (arrows[e.key]) { e.preventDefault(); const [r, c] = k.split(',').map(Number), [dr, dc] = arrows[e.key], kk = (r + dr) + ',' + (c + dc); if (inp(kk)) { inp(kk).focus(); const want = cwWordsAt(kk).find(i => p.words[i].dir === (dr ? 'd' : 'a')); select(kk, want); } }
    };
  });
  document.querySelectorAll('.cwclues li').forEach(li => li.onclick = () => { const w = p.words[+li.dataset.ci], cs = cwCells(w), k = cs.find(kk => !cw.e[kk]) || cs[0]; inp(k).focus(); select(k, +li.dataset.ci); });
  if ($('#cwSay')) $('#cwSay').onclick = () => { if (cw.cur) speak(p.words[cw.cur.i].w); };
  $('#cwCheck').onclick = () => {
    let wrong = 0;
    Object.entries(cw.e).forEach(([k, v]) => { if (v !== letters[k]) { inp(k).parentNode.classList.add('bad'); wrong++; cwWordsAt(k).forEach(i => { if (!cw.h.includes(i)) cw.h.push(i); }); } });
    cwSave(); $('#cwCheck').textContent = wrong ? `✔ Check (${wrong} to fix)` : '✔ All correct so far';
  };
  $('#cwHint').onclick = () => {
    if (!cw.cur) return; const cs = cwCells(p.words[cw.cur.i]), k = cs.find(kk => cw.e[kk] !== letters[kk]) || cw.cur.k;
    cw.e[k] = letters[k]; inp(k).value = letters[k].toUpperCase(); inp(k).parentNode.classList.remove('bad'); inp(k).parentNode.classList.add('rev');
    cwWordsAt(k).forEach(i => { if (!cw.h.includes(i)) cw.h.push(i); }); cwSave(); cwComplete();
  };
  $('#cwReveal').onclick = () => {
    const b = $('#cwReveal'); if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Tap again to show all the answers'; return; }
    p.words.forEach((w, i) => { if (cwCells(w).some(k => cw.e[k] !== letters[k]) && !cw.h.includes(i)) cw.h.push(i); });
    Object.keys(letters).forEach(k => { cw.e[k] = letters[k]; }); cwFinish();
  };
  $('#cwBack').onclick = () => { view = 'home'; render(); };
  $('#cwNewBtn').onclick = () => { cw = null; S.cross = null; save(); crossSetup(); };
  $('#cwPrint').onclick = () => { try { window.print(); } catch (e) { } };
  $('#cwCopy').onclick = () => {
    const list = d => p.words.filter(w => w.dir === d).map(w => `${w.num}. ${cwClue(w)} (${w.w.length})`).join('\n');
    const txt = `Crossword, ${today()}\n\nACROSS\n${list('a')}\n\nDOWN\n${list('d')}\n\nANSWERS\n` + p.words.map(w => `${w.num} ${w.dir === 'a' ? 'across' : 'down'}: ${w.w}`).join('\n');
    const box = $('#cwBox'); box.hidden = false; box.value = txt; box.select();
    try { navigator.clipboard.writeText(txt).then(() => { $('#cwCopy').textContent = '✔ Copied'; }); } catch (e) { }
  };
}
function cwPrintHTML(letters, nums) {
  const p = cw.p, grid = fill => { let h = `<div class="pgrid" style="--cols:${p.cols}">`; for (let r = 0; r < p.rows; r++) for (let c = 0; c < p.cols; c++) { const k = r + ',' + c; h += letters[k] ? `<div class="pc">${nums[k] ? `<span>${nums[k]}</span>` : ''}${fill ? letters[k].toUpperCase() : ''}</div>` : '<div class="px"></div>'; } return h + '</div>'; };
  const list = d => p.words.filter(w => w.dir === d).map(w => `<li><b>${w.num}</b> ${esc(cwClue(w))} (${w.w.length})</li>`).join('');
  return `<div class="sheet"><h2>Crossword</h2><p>Name: ______________________ &nbsp; Date: ____________</p>${grid(false)}<div class="pclues"><div><h3>Across</h3><ol>${list('a')}</ol></div><div><h3>Down</h3><ol>${list('d')}</ol></div></div></div>
   <div class="sheet key"><h2>Answers</h2>${grid(true)}</div>`;
}
function cwComplete() {
  const p = cw.p; let all = true;
  p.words.forEach(w => cwCells(w).forEach((k, i) => { if (cw.e[k] !== w.w[i]) all = false; }));
  if (all) setTimeout(cwFinish, 300);
}
function cwFinish() {
  if (cw.done) return; cw.done = true;
  const t = today(), solo = [], helped = [];
  cw.p.words.forEach((w, i) => {
    const W = BY[w.w]; if (!W) return; const p = P(W);
    if (cw.h.includes(i)) { helped.push(W); p.misses = (p.misses || 0) + 1; if (p.mastered) p.lastSeen = ''; }
    else { solo.push(W); if (p.mastered) p.lastSeen = t; }
  });
  const stars = solo.length * 2 + (helped.length ? 0 : 10); S.stars += stars;
  S.cross = null; updateBoss(); save();
  const chips = l => `<div class="reveal">${l.map(w => `<span class="chip">${w.emoji} ${esc(w.word)}</span>`).join('')}</div>`;
  app.innerHTML = `<main class="center"><div class="gr">${helped.length ? '🧩' : '🏆'}</div><h1>${helped.length ? 'Crossword finished!' : 'Solved with no help!'}</h1><p class="mute">+${stars} ⭐${helped.length ? '' : ' (including a 10-star bonus)'}</p>
   ${solo.length ? `<div class="card"><b>Solved on her own</b>: tamed words count as a check-up${chips(solo)}</div>` : ''}
   ${helped.length ? `<div class="card"><b>Needed some help</b>: these will come back for a check-up soon${chips(helped)}</div>` : ''}
   <button class="btn primary" id="cwMore">Another crossword</button><button class="btn" id="cwHome">Done</button></main>`;
  if (!helped.length) confetti(['🧩', '⭐', '🏆']);
  $('#cwMore').onclick = () => { const s = cw.size; cw = null; if (cwNew(s)) crossPlay(); else crossSetup(); };
  $('#cwHome').onclick = () => { cw = null; view = 'home'; render(); };
}

/* ---------- boot ---------- */
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; });
load(); buildList(); updateBoss(); if (!S.allFlash100) markAllFlash('allFlash100'); save(); render();
window.SG = { state: () => S, cur: () => curQ, list: () => LIST, lab: () => lab, packs: PACKS, cw: () => cw, cwBuild };
if ('serviceWorker' in navigator) {
  // When a new version takes over, reload once so it shows straight away.
  let reloaded = false;
  if (navigator.serviceWorker.controller) navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloaded) { reloaded = true; location.reload(); } });
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then(r => r.update()).catch(() => { }));
}
})();
