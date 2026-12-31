'use strict';
/* Sauvegarde en ligne, retrouvée avec un code personnel.
   Le navigateur garde toujours sa copie (le site marche hors ligne) ; ce fichier la recopie en ligne
   et fusionne quand on tape son code sur un autre appareil ou sur une autre adresse du site.

   Base : fonctions Supabase « andiamo_load » et « andiamo_save ». La clé ci-dessous est la clé publique,
   prévue pour être visible ; sans le code d'une personne, elle ne donne accès à aucune sauvegarde. */
const Sauvegarde = (() => {
  const API = 'https://phbfcctqqabqpngoqafc.supabase.co/rest/v1/rpc/';
  const CLE_PUBLIQUE = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBoYmZjY3RxcWFicXBuZ29xYWZjIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTE0NTI1NTUsImV4cCI6MjA2NzAyODU1NX0.4XarLR_wF0-smz-2S2j0F7YNRZ12ywuB0_nHypO5hDo';
  const KEY = 'andiamo-code', ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ', LENGTH = 10;
  const root = document.querySelector('#view');

  let code = '', rev = 0, pulled = false, sent = '', status = '', timer = 0, retry = 0, running = false, again = false, opened = false;
  const valid = c => c.length === LENGTH && [...c].every(x => ALPHABET.includes(x));
  const clean = s => String(s).toUpperCase().replace(/[^0-9A-Z]/g, '');
  const pretty = c => c.slice(0, 5) + '-' + c.slice(5);
  function readCode() { try { const c = localStorage.getItem(KEY) || ''; return valid(c) ? c : ''; } catch { return ''; } }
  function setCode(c) { code = c; rev = 0; pulled = false; sent = ''; try { localStorage.setItem(KEY, c); } catch {} }
  function newCode() {
    let c = ''; const max = 256 - 256 % ALPHABET.length;
    while (c.length < LENGTH) for (const b of crypto.getRandomValues(new Uint8Array(20))) if (b < max && c.length < LENGTH) c += ALPHABET[b % ALPHABET.length];
    return c;
  }

  async function rpc(name, body, keepalive = false) {
    const r = await fetch(API + name, {method: 'POST', keepalive, headers: {apikey: CLE_PUBLIQUE, Authorization: 'Bearer ' + CLE_PUBLIQUE, 'Content-Type': 'application/json'}, body: JSON.stringify(body)});
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }
  // Toujours dans le même ordre, pour savoir si quelque chose a vraiment changé
  function tidy(data) {
    const sorted = (o, f) => Object.fromEntries(Object.entries(o || {}).sort(([a], [b]) => a < b ? -1 : 1).map(([k, v]) => [k, f(v)]));
    return {v: 1, cards: sorted(data.cards, c => ({a: c.a, at: c.at, l: c.l, t: c.t})), days: sorted(data.days, t => t)};
  }
  const read = () => tidy({cards: Cartes.data(), days: Progress.data()});
  function merge(data) {
    if (!data || typeof data !== 'object') return;
    const cards = Cartes.merge(data.cards || {}), days = Progress.merge(data.days || {});
    if (cards || days) { Cartes.refresh(); Progress.refresh(); }
  }

  async function sync() {
    if (!code) return;
    if (running) { again = true; return; }
    running = true; clearTimeout(timer); clearTimeout(retry);
    try {
      do {
        again = false;
        if (!pulled) { const r = await rpc('andiamo_load', {p_code: code}); if (r) { rev = r.rev; merge(r.data); sent = JSON.stringify(tidy(r.data)); } pulled = true; }
        for (let n = 0; n < 5; n++) {
          const doc = read(), text = JSON.stringify(doc);
          if (text === sent) break;
          const r = await rpc('andiamo_save', {p_code: code, p_data: doc, p_rev: rev}, text.length < 50000);
          rev = r.rev;
          if (r.ok) { sent = text; break; }
          merge(r.data);                                      // un autre appareil est passé avant : on fusionne et on recommence
        }
      } while (again);
      status = 'Sauvegardé';
    } catch { status = 'En attente de connexion'; retry = setTimeout(sync, 30000); }
    running = false; paint();
  }

  // À appeler après chaque changement (carte, association, jour terminé)
  function touch() {
    if (!code) setCode(newCode());
    clearTimeout(timer); timer = setTimeout(sync, 1200);
  }

  async function useCode(input) {
    const c = clean(input);
    if (!valid(c)) return 'Ce code n’est pas complet. Il ressemble à K7QXM-4TR9D.';
    let r;
    try { r = await rpc('andiamo_load', {p_code: c}); } catch { return 'Connexion impossible pour le moment. Réessayez.'; }
    if (!r) return 'Aucune sauvegarde avec ce code. Vérifiez les caractères.';
    if (c !== code) setCode(c);
    rev = r.rev; pulled = true; opened = false; merge(r.data); Cartes.refresh(true); sync();
    return '';
  }

  /* ---------- Bandeau dans « Mes cartes » ---------- */
  const inside = () => `${code ? `<div class="fc-code-row"><span>Mon code</span><b>${pretty(code)}</b><button type="button" class="fc-link" data-code-copy>Copier</button><span class="fc-code-status" role="status">${status}</span></div><p>Gardez-le : il vous rend vos cartes sur un autre appareil.</p>` : ''}
    ${opened ? '<form data-code-form><label for="fc-code-input">Entrez votre code</label><div class="fc-code-row"><input id="fc-code-input" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="16" placeholder="K7QXM-4TR9D"><button class="primary">Retrouver mes cartes</button></div><p class="fc-code-error" role="alert"></p></form>' : '<button type="button" class="fc-link" data-code-open>J’ai déjà un code</button>'}`;
  const html = () => `<div class="fc-code">${inside()}</div>`;
  function paint(force = false) { const box = root.querySelector('.fc-code'); if (box && (force || !opened)) box.innerHTML = inside(); else if (box) { const s = box.querySelector('.fc-code-status'); if (s) s.textContent = status; } }

  root.addEventListener('click', async e => {
    if (e.target.closest('[data-code-open]')) { opened = true; paint(true); root.querySelector('#fc-code-input').focus(); }
    const copy = e.target.closest('[data-code-copy]');
    if (copy) {
      try { await navigator.clipboard.writeText(pretty(code)); copy.textContent = 'Copié ✓'; }
      catch { const r = document.createRange(); r.selectNodeContents(copy.parentElement.querySelector('b')); getSelection().removeAllRanges(); getSelection().addRange(r); }
    }
  });
  root.addEventListener('submit', async e => {
    if (!e.target.matches('[data-code-form]')) return;
    e.preventDefault(); const form = e.target, button = form.querySelector('button'); button.disabled = true;
    const error = await useCode(form.querySelector('input').value);
    if (form.isConnected) { button.disabled = false; form.querySelector('.fc-code-error').textContent = error; }
  });

  function start() {
    code = readCode();
    if (!code && (Object.keys(Cartes.data()).length || Object.keys(Progress.data()).length)) setCode(newCode());   // cartes d'avant la sauvegarde en ligne
    paint(); sync();
    document.addEventListener('visibilitychange', () => { if (!code) return; if (document.hidden) { if (timer) sync(); } else { pulled = false; sync(); } });
    window.addEventListener('online', sync);
    window.addEventListener('storage', e => { if (e.key === KEY) { const c = readCode(); if (c && c !== code) { code = c; rev = 0; pulled = false; sent = ''; paint(); } } });
  }
  return {start, touch, html, hasCode: () => !!code};
})();
