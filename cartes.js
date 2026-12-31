'use strict';
/* Mes cartes : flashcards avec associations personnelles et répétition espacée.
   Conservé dans le navigateur (localStorage, clé « andiamo-cartes ») et recopié en ligne par sauvegarde.js.

   Rythme : une carte réussie redevient verte, puis tire vers le rouge jusqu'à sa prochaine révision.
   Intervalles : 1, 2, 4, 8, 16, 32, 64 jours, soit J+1, J+3, J+7, J+15 après l'apprentissage,
   comme les colonnes R1 à R4 du carnet Excel. Une carte oubliée repart à 1 jour. */
const Cartes = (() => {
  const KEY = 'andiamo-cartes', DAY = 864e5, NEW_DAY_HOUR = 4, MAX_INTERVAL = 64;
  const root = document.querySelector('#view');
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  /* ---------- Mots et sauvegarde ---------- */
  const base = window.COURSE.base;
  // Identifiant d'une carte, stable même si l'ordre des mots change. Si une traduction est corrigée,
  // ajouter au mot "id": "ancien italien|ancien français" dans data.js : chacun garde sa carte.
  const idOf = w => w.id || w.it + '|' + w.fr;
  const words = new Map();
  base.forEach((w, i) => { if (!words.has(idOf(w))) words.set(idOf(w), {...w, id: idOf(w), day: Math.floor(i / 6) + 1}); });
  // Mots des thèmes : cartes facultatives, créées seulement si on choisit de les apprendre
  const themes = window.COURSE.themes;
  themes.forEach(t => t.words.forEach(w => { if (!words.has(idOf(w))) words.set(idOf(w), {...w, id: idOf(w), day: t.day}); }));
  const dayIds = day => [...new Set(base.slice((day - 1) * 6, day * 6).map(idOf))];

  // store.cards[id] = {a: association, at: date de l'association, l: nombre de réussites espacées, t: date de la dernière réponse}
  let store, saved = true;
  function load() {
    let s = {};
    try { s = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch {}
    store = {cards: s.cards && typeof s.cards === 'object' ? s.cards : {}, dir: s.dir === 'fr' ? 'fr' : 'it', assoc: s.assoc !== false, sort: ['heat', 'day', 'az'].includes(s.sort) ? s.sort : 'heat'};
  }
  // changed = une carte a changé (à recopier en ligne), pas seulement un réglage d'affichage
  function save(changed = false) { if (changed) Sauvegarde.touch(); try { localStorage.setItem(KEY, JSON.stringify(store)); saved = true; } catch { saved = false; } badge(); }
  load();
  const card = id => store.cards[id] || {};
  const learned = id => Number.isFinite(card(id).t);
  function setAssociation(id, text) {
    const a = text.trim().slice(0, 160), c = {...card(id)};
    if (a === (c.a || '')) return;
    if (a) c.a = a; else delete c.a;
    c.at = Date.now(); store.cards[id] = c; save(true);
  }

  // Fusion avec la sauvegarde en ligne : la réponse et l'association les plus récentes gagnent
  function merge(remote) {
    let changed = false;
    for (const [id, r] of Object.entries(remote)) {
      if (!r || typeof r !== 'object' || id.length > 200) continue;
      const c = {...card(id)}, at = Number.isFinite(r.at) ? r.at : 0, a = typeof r.a === 'string' ? r.a.slice(0, 160) : '';
      let touched = false;
      if (Number.isFinite(r.t) && r.t > (c.t || 0)) { c.t = r.t; c.l = Number.isInteger(r.l) && r.l >= 0 ? Math.min(r.l, 30) : 0; touched = true; }
      if (at > (c.at || 0) || (a && !c.a && at >= (c.at || 0))) { if (a) c.a = a; else delete c.a; if (at) c.at = at; touched = true; }
      if (touched) { store.cards[id] = c; changed = true; }
    }
    if (changed) save();
    return changed;
  }

  /* ---------- Répétition espacée ---------- */
  const startOfDay = (ms, add = 0) => { const d = new Date(ms - NEW_DAY_HOUR * 36e5); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + add, NEW_DAY_HOUR).getTime(); };
  const interval = level => Math.min(MAX_INTERVAL, 2 ** (level - 1));
  const dueAt = c => c.l > 0 ? startOfDay(c.t, interval(c.l)) : c.t;
  const isDue = id => learned(id) && Date.now() >= dueAt(card(id));
  // 0 = tout juste révisée (verte), 1 = à revoir (rouge), au-delà = en retard
  function heat(id) { const c = card(id); return c.l > 0 ? Math.max(0, (Date.now() - c.t) / Math.max(1, dueAt(c) - c.t)) : 99; }
  const daysLeft = id => Math.round((dueAt(card(id)) - startOfDay(Date.now())) / DAY);
  const inDays = n => n <= 0 ? 'aujourd’hui' : n === 1 ? 'demain' : `dans ${n} jours`;

  function answer(id, known) {
    const c = {...card(id)}, now = Date.now();
    if (!known) c.l = 0;
    else if (!(c.l > 0)) c.l = 1;
    // Une révision trop rapprochée reverdit la carte sans allonger le délai
    else if (startOfDay(now) > startOfDay(c.t) && heat(id) >= .5) c.l += 1;
    c.t = now; store.cards[id] = c; save(true);
  }

  const STOPS = [[0, [143, 194, 138]], [.45, [240, 214, 118]], [.75, [240, 172, 104]], [1, [232, 134, 114]]];
  function color(id) {
    if (!learned(id)) return '';
    const h = Math.min(1, heat(id)); let i = 1; while (STOPS[i][0] < h) i++;
    const [p, a] = STOPS[i - 1], [q, b] = STOPS[i], k = (h - p) / (q - p);
    return `background:rgb(${a.map((x, n) => Math.round(x + (b[n] - x) * k)).join(',')})`;
  }

  const allCards = () => [...words.keys()].filter(learned);
  const byHeat = (a, b) => heat(b) - heat(a);
  const sorted = ids => store.sort === 'day' ? ids.sort((a, b) => words.get(a).day - words.get(b).day)
    : store.sort === 'az' ? ids.sort((a, b) => words.get(a).it.localeCompare(words.get(b).it, 'it')) : ids.sort(byHeat);

  /* ---------- Morceaux d'interface ---------- */
  // L'association n'apparaît que si elle existe ; on l'ajoute avec le crayon ou à l'étape « j'associe »
  const assocHtml = id => !store.assoc ? '' : `<div class="fc-assoc" data-assoc="${esc(id)}">${card(id).a ? `<button type="button" class="fc-assoc-text" data-edit title="Modifier mon association">${esc(card(id).a)}</button>` : ''}</div>`;
  const pron = w => w.pronunciation ? `<span class="fc-pron">${esc(w.pronunciation)}</span>` : '';
  const face = (id, side) => { const w = words.get(id); return side === 'it'
    ? `<b class="fc-word" lang="it">${esc(w.it)}</b>${pron(w)}${assocHtml(id)}${Voix.button(w.it)}`
    : `<b class="fc-word">${esc(w.fr)}</b>`; };
  const other = side => side === 'it' ? 'fr' : 'it';
  const settings = () => `<div class="fc-seg" role="group" aria-label="Sens de révision"><button type="button" data-dir="it" aria-pressed="${store.dir === 'it'}">Italien → Français</button><button type="button" data-dir="fr" aria-pressed="${store.dir === 'fr'}">Français → Italien</button></div><button type="button" class="fc-toggle" data-toggle-assoc aria-pressed="${store.assoc}">${store.assoc ? 'Masquer' : 'Afficher'} mes associations</button>`;
  const storageNote = () => saved ? '' : '<p class="small-note" role="status">Le navigateur ne permet pas de conserver vos cartes.</p>';

  /* ---------- Écrans ---------- */
  let screen = 'home', learnDay = 1, learnTheme = null, pendingDay = null, pendingTheme = null, session = null, flipped = new Set();

  function draw() { root.innerHTML = {home, learn, session: play, done}[screen](); badge(); }

  function tile(id) {
    const side = flipped.has(id) ? other(store.dir) : store.dir, n = daysLeft(id);
    return `<li class="fc-tile" data-tile="${esc(id)}" style="${color(id)}">${face(id, side)}<div class="fc-foot"><button type="button" class="fc-flip" data-flip aria-label="Retourner la carte ${esc(words.get(id)[side])}">${isDue(id) ? 'À revoir' : `À revoir ${inDays(n)}`}</button>${side === 'it' && store.assoc ? `<button type="button" class="fc-pen" data-pen title="Mon association" aria-label="Mon association pour ${esc(words.get(id).it)}">✎</button>` : ''}</div></li>`;
  }

  function home() {
    const ids = sorted(allCards()), due = ids.filter(isDue).length, next = ids.length ? Math.min(...ids.map(daysLeft)) : 0;
    const dayWords = dayIds(learnDay), known = dayWords.filter(learned).length;
    return `<div class="section-head"><div><h2>Mes cartes mémoire.</h2></div></div>
    <div class="fc-panels ${ids.length ? '' : 'fc-one'}">
      ${ids.length ? `<article class="card"><h3>À revoir</h3><p class="fc-count"><b>${due}</b> ${due > 1 ? 'cartes rouges' : 'carte rouge'}</p>
        ${ids.length && !due ? `<p>Prochaine révision ${inDays(next)}</p>` : ''}
        <div class="fc-actions">${due ? '<button type="button" class="primary" data-review="due">Réviser les cartes rouges</button>' : ''}${ids.length > due ? '<button type="button" class="step" data-review="all">Réviser toutes mes cartes</button>' : ''}</div></article>` : ''}
      <article class="card"><h3>Apprendre les mots du jour</h3>
        <label class="fc-day">Jour <select id="fc-day">${window.COURSE.days.map(d => `<option value="${d.day}" ${d.day === learnDay ? 'selected' : ''}>${d.day}</option>`).join('')}</select></label>
        <p lang="it">${dayWords.map(id => esc(words.get(id).it)).join(' · ')}</p>
        <div class="fc-actions"><button type="button" class="${due ? 'step' : 'primary'}" data-learn-day>${known === dayWords.length ? 'Revoir ces mots' : `Apprendre ces ${dayWords.length} mots`}</button></div></article>
    </div>
    ${ids.length ? `${Sauvegarde.html()}<div class="fc-bar">${settings()}</div>
    <div class="fc-list-head"><h3>Toutes mes cartes (${ids.length})</h3><label>Trier <select id="fc-sort"><option value="heat" ${store.sort === 'heat' ? 'selected' : ''}>de la plus rouge à la plus verte</option><option value="day" ${store.sort === 'day' ? 'selected' : ''}>par jour du challenge</option><option value="az" ${store.sort === 'az' ? 'selected' : ''}>par ordre alphabétique</option></select></label></div>
    <ul class="fc-grid">${ids.map(tile).join('')}</ul>` : ''}
    ${storageNote()}`;
  }

  const learnIds = () => learnTheme ? learnTheme.words.map(idOf) : dayIds(learnDay);
  function learn() {
    return `<button type="button" class="step" data-home>← Mes cartes</button>
    <div class="fc-title"><h2>${learnTheme ? esc(learnTheme.title) : `Jour ${learnDay}`} : j’associe.</h2></div>
    <ul class="fc-learn">${learnIds().map((id, i) => { const w = words.get(id); return `<li class="fc-tile" style="${color(id)}">${Voix.button(w.it)}<b class="fc-word" lang="it">${esc(w.it)}</b>${pron(w)}<span class="fc-fr">${esc(w.fr)}</span><input id="fc-a${i}" type="text" maxlength="160" autocomplete="off" data-assoc-input="${esc(id)}" value="${esc(card(id).a || '')}" aria-label="Mon association pour ${esc(w.it)}" placeholder="Association (facultatif)"></li>`; }).join('')}</ul>
    <button type="button" class="primary" data-test-day>Me tester sur ces mots →</button>${storageNote()}`;
  }

  // Chaque carte passe une fois : ✓ la met au vert, ✕ la laisse rouge
  const toTop = () => { if (matchMedia('(max-width:600px)').matches) scrollTo(0, 0); };
  function start(ids) { session = {ids: [...ids], at: 0, missed: [], back: false, busy: false}; screen = 'session'; draw(); toTop(); focusMain(); }
  function play() {
    const id = session.ids[session.at], side = store.dir, total = session.ids.length;
    return `<div class="fc-top"><button type="button" class="step" data-home>← Mes cartes</button><span>${session.at + 1} / ${total}</span></div>
    <div class="fc-stage"><div class="fc-card ${session.back ? 'is-back' : ''}" data-card>
      <div class="fc-face" style="${color(id)}" ${session.back ? 'inert' : ''}>${face(id, side)}</div>
      <div class="fc-face fc-back" style="${color(id)}" ${session.back ? '' : 'inert'}>${face(id, other(side))}</div></div></div>
    <div class="fc-answers">${answers()}</div>
    <div class="fc-bar fc-bar-center">${settings()}</div>`;
  }
  const answers = () => session.back
    ? '<button type="button" class="fc-no" data-answer="no" aria-label="Je ne savais pas" title="Je ne savais pas">✕</button><button type="button" class="fc-yes" data-answer="yes" aria-label="Je savais" title="Je savais">✓</button>'
    : '<button type="button" class="primary" data-turn>Retourner la carte</button>';
  function turn() {
    session.back = !session.back;
    const el = root.querySelector('[data-card]'); el.classList.toggle('is-back', session.back);
    const [front, back] = el.children; front.inert = session.back; back.inert = !session.back;
    root.querySelector('.fc-answers').innerHTML = answers(); focusMain();
  }
  function reply(known) {
    if (session.busy) return;
    const id = session.ids[session.at], current = session;
    answer(id, known); if (!known) session.missed.push(id);
    // La carte prend sa nouvelle couleur un court instant avant la suivante
    session.busy = true; root.querySelectorAll('.fc-face').forEach(f => { f.style.cssText = color(id); });
    setTimeout(() => {
      if (session !== current) return;
      session.at++; session.back = false; session.busy = false;
      if (session.at >= session.ids.length) screen = 'done';
      draw(); focusMain();
    }, 420);
  }
  function done() {
    const m = session.missed.length, ok = session.ids.length - m;
    return `<div class="card fc-done"><h2>${m ? 'Séance terminée.' : 'Bravo, tout est au vert !'}</h2><p class="fc-score"><span class="fc-yes">✓ ${ok}</span>${m ? `<span class="fc-no">✕ ${m}</span>` : ''}</p>${m ? `<p lang="it">${session.missed.map(id => esc(words.get(id).it)).join(' · ')}</p>` : ''}<div class="fc-actions">${m ? `<button type="button" class="primary" data-again>Revoir ${m > 1 ? `les ${m} cartes rouges` : 'la carte rouge'}</button>` : ''}<button type="button" class="${m ? 'step' : 'primary'}" data-home>Voir mes cartes</button></div></div>${Sauvegarde.html()}`;
  }
  function focusMain() { root.querySelector('[data-answer="yes"],[data-turn],.fc-done .primary')?.focus({preventScroll: true}); }

  /* ---------- Modifier une association sur la carte ---------- */
  function edit(box) {
    const id = box.dataset.assoc; let over = false;
    box.innerHTML = `<input type="text" maxlength="160" autocomplete="off" aria-label="Mon association" value="${esc(card(id).a || '')}" placeholder="Mon association">`;
    const input = box.firstElementChild; input.focus();
    const close = keep => { if (over) return; over = true; if (keep) setAssociation(id, input.value); if (box.isConnected) box.outerHTML = assocHtml(id); };
    input.addEventListener('blur', () => close(true));
    input.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') close(true); if (e.key === 'Escape') close(false); });
  }

  /* ---------- Actions ---------- */
  root.addEventListener('click', e => {
    const hit = s => e.target.closest(s); let el;
    if (el = hit('[data-learn]')) { pendingDay = +el.dataset.learn; return; }   // lien depuis la page du jour
    if (el = hit('[data-learn-theme]')) { pendingTheme = themes.find(t => t.id === el.dataset.learnTheme); return; }   // lien depuis un thème
    if (!location.hash.startsWith('#cartes') || hit('[data-say]')) return;
    if (el = hit('[data-edit]')) edit(el.closest('[data-assoc]'));
    else if (el = hit('[data-pen]')) edit(el.closest('[data-tile]').querySelector('[data-assoc]'));
    else if (hit('input,select,label')) return;
    else if (hit('[data-home]')) show('home');
    else if (hit('[data-learn-day]')) { learnTheme = null; show('learn'); }
    else if (hit('[data-test-day]')) start(learnIds());
    else if (hit('[data-again]')) start(session.missed);
    else if (el = hit('[data-review]')) start(allCards().filter(id => el.dataset.review === 'all' || isDue(id)).sort(byHeat));
    else if (el = hit('[data-dir]')) { store.dir = el.dataset.dir; flipped.clear(); if (session && !session.busy) session.back = false; save(); draw(); root.querySelector(`[data-dir="${store.dir}"]`)?.focus({preventScroll: true}); }
    else if (hit('[data-toggle-assoc]')) { store.assoc = !store.assoc; save(); draw(); root.querySelector('[data-toggle-assoc]')?.focus({preventScroll: true}); }
    else if (el = hit('[data-answer]')) reply(el.dataset.answer === 'yes');
    else if (hit('[data-turn]') || hit('[data-card]')) { if (!session.busy) turn(); }
    else if (el = hit('[data-tile]')) { const id = el.dataset.tile; flipped.has(id) ? flipped.delete(id) : flipped.add(id); el.outerHTML = tile(id); [...root.querySelectorAll('[data-tile]')].find(t => t.dataset.tile === id)?.querySelector('[data-flip]').focus({preventScroll: true}); }
  });
  root.addEventListener('input', e => { if (e.target.dataset.assocInput) setAssociation(e.target.dataset.assocInput, e.target.value); });
  root.addEventListener('change', e => {
    if (e.target.id === 'fc-day') { learnDay = +e.target.value; draw(); root.querySelector('#fc-day').focus(); }
    if (e.target.id === 'fc-sort') { store.sort = e.target.value; save(); draw(); root.querySelector('#fc-sort').focus(); }
  });
  document.addEventListener('keydown', e => {
    if (screen !== 'session' || !root.querySelector('[data-card]') || e.target.matches('input,select') || e.ctrlKey || e.metaKey || e.altKey) return;
    if (session.back && e.key === 'ArrowLeft') reply(false);
    else if (session.back && e.key === 'ArrowRight') reply(true);
    else if (e.key === ' ' && !e.target.matches('button,a')) { e.preventDefault(); if (!session.busy) turn(); }
  });
  document.querySelector('[data-tab="cartes"]').addEventListener('click', () => { if (location.hash === '#cartes') show('home'); });
  // Retour sur l'onglet du navigateur le lendemain : couleurs et compteur à jour
  document.addEventListener('visibilitychange', () => { if (document.hidden) return; badge(); if (screen === 'home' && root.querySelector('.fc-panels') && !root.querySelector('.fc-assoc input')) draw(); });
  window.addEventListener('storage', e => { if (e.key !== KEY) return; load(); badge(); if (screen === 'home' && root.querySelector('.fc-panels')) draw(); });

  function show(name) { screen = name; if (name !== 'session') session = null; draw(); if (matchMedia('(max-width:600px)').matches) toTop(); else root.scrollIntoView({block: 'start'}); }
  function badge() { const n = allCards().filter(isDue).length, b = document.querySelector('#fc-badge'); if (!b) return; b.textContent = n ? `(${n} à revoir)` : ''; if (n) b.dataset.n = n; else delete b.dataset.n; }

  // Appelé par app.js quand l'onglet s'ouvre ; day = jour choisi dans le parcours
  function open(day) { session = null; flipped.clear(); screen = pendingDay || pendingTheme ? 'learn' : 'home'; learnDay = pendingDay || day || 1; learnTheme = pendingTheme; pendingDay = pendingTheme = null; draw(); if (screen === 'learn') root.scrollIntoView({block: 'start'}); }
  const data = () => store.cards;
  // Après une fusion : on redessine la liste, jamais au milieu d'une séance ou d'une saisie
  function refresh(force = false) { badge(); if (location.hash.startsWith('#cartes') && screen === 'home' && (force || !root.querySelector('input:focus'))) draw(); }
  return {open, badge, data, merge, refresh};
})();
