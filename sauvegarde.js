'use strict';
/* Compte (pseudo + mot de passe) et sauvegarde en ligne.
   Le navigateur garde toujours sa copie : sans compte, ou hors ligne, le site marche quand même.
   Avec un compte, les cartes, les associations et les jours terminés sont recopiés en ligne,
   puis fusionnés quand on se connecte sur un autre appareil ou sur une autre adresse du site.

   Base Supabase : andiamo_signup et andiamo_login rendent un code secret, propre à chaque compte ;
   andiamo_load et andiamo_save lisent et écrivent la sauvegarde liée à ce code.
   La clé ci-dessous est la clé publique, prévue pour être visible. Le mot de passe ne quitte jamais
   le navigateur : seule une clé dérivée est envoyée. */
const Sauvegarde = (() => {
  const API = 'https://phbfcctqqabqpngoqafc.supabase.co/rest/v1/rpc/';
  const CLE_PUBLIQUE = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBoYmZjY3RxcWFicXBuZ29xYWZjIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTE0NTI1NTUsImV4cCI6MjA2NzAyODU1NX0.4XarLR_wF0-smz-2S2j0F7YNRZ12ywuB0_nHypO5hDo';
  const KEY = 'andiamo-code', NAME = 'andiamo-compte', LOCAL = [KEY, NAME, 'andiamo-cartes', 'andiamo-progress'], ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ', LENGTH = 10;
  const root = document.querySelector('#view');
  const SAVED = 'Cartes sauvegardées';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  let code = '', name = '', rev = 0, pulled = false, sent = '', status = '', timer = 0, retry = 0, running = false, again = false;
  const valid = c => c.length === LENGTH && [...c].every(x => ALPHABET.includes(x));
  function readCode() { try { const c = localStorage.getItem(KEY) || ''; return valid(c) ? c : ''; } catch { return ''; } }
  function readName() { try { return code ? localStorage.getItem(NAME) || '' : ''; } catch { return ''; } }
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
      status = SAVED;
    } catch { status = 'En attente de connexion'; retry = setTimeout(sync, 30000); }
    running = false; paint();
  }

  // À appeler après chaque changement (carte, association, jour terminé)
  function touch() { if (!code) return; clearTimeout(timer); timer = setTimeout(sync, 1200); }

  /* ---------- Compte ---------- */
  const tidyName = p => p.normalize('NFC').trim().replace(/\s+/g, ' ');
  async function secret(pseudo, password) {
    const e = new TextEncoder(), key = await crypto.subtle.importKey('raw', e.encode(password.normalize('NFC')), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({name: 'PBKDF2', hash: 'SHA-256', salt: e.encode('andiamo:' + pseudo.toLowerCase()), iterations: 300000}, key, 256);
    return btoa(String.fromCharCode(...new Uint8Array(bits)));
  }
  const REASONS = {
    pseudo: 'Choisissez un pseudo de 2 à 24 caractères : lettres, chiffres, espaces, points ou tirets.',
    pris: 'Ce pseudo est déjà pris.',
    faux: 'Pseudo ou mot de passe incorrect.',
    attente: 'Trop d’essais. Réessayez dans 5 minutes.'
  };
  async function enter(creating, input, password) {
    const pseudo = tidyName(input);
    let r;
    try {
      const key = await secret(pseudo, password);
      if (creating) {
        r = await rpc('andiamo_signup', {p_pseudo: pseudo, p_secret: key, p_code: code || newCode()});
        if (r.reason === 'code') r = await rpc('andiamo_signup', {p_pseudo: pseudo, p_secret: key, p_code: newCode()});
      } else r = await rpc('andiamo_login', {p_pseudo: pseudo, p_secret: key});
    } catch { return 'Connexion impossible pour le moment. Réessayez.'; }
    if (!r.ok) return REASONS[r.reason] || 'Connexion impossible pour le moment. Réessayez.';
    if (r.code !== code) setCode(r.code);
    name = r.pseudo; try { localStorage.setItem(NAME, name); } catch {}
    paint(); await sync(); Cartes.refresh(true);
    return '';
  }
  // On n'efface les cartes de cet appareil qu'une fois la sauvegarde en ligne confirmée
  async function leave() {
    status = ''; await sync();
    if (status !== SAVED) return 'Vos dernières cartes ne sont pas encore sauvegardées. Réessayez avec une connexion.';
    code = ''; try { LOCAL.forEach(k => localStorage.removeItem(k)); } catch {}
    location.reload(); return '';
  }

  /* ---------- Fenêtre de connexion ---------- */
  const dialog = document.createElement('dialog'); dialog.className = 'account'; dialog.setAttribute('aria-labelledby', 'account-title'); document.body.append(dialog);
  let creating = false;
  function form(pseudo = '') {
    dialog.innerHTML = `<button type="button" class="account-close" data-close aria-label="Fermer">✕</button>` + (name
      ? `<h2 id="account-title">${esc(name)}</h2><p class="account-status" role="status">${status}</p><p class="account-error" role="alert"></p><button type="button" class="step" data-leave>Se déconnecter</button>`
      : `<h2 id="account-title">${creating ? 'Créer un compte' : 'Se connecter'}</h2><form>
        <label for="account-name">Pseudo</label><input id="account-name" name="username" type="text" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="24" required value="${esc(pseudo)}">
        <label for="account-password">Mot de passe</label><input id="account-password" name="password" type="password" autocomplete="${creating ? 'new-password' : 'current-password'}" ${creating ? 'minlength="8" aria-describedby="account-hint"' : ''} required>
        ${creating ? '<p id="account-hint">8 caractères minimum. Notez-le : il ne peut pas être renvoyé par email.</p>' : ''}
        <p class="account-error" role="alert"></p><button class="primary">${creating ? 'Créer mon compte' : 'Se connecter'}</button></form>
        <button type="button" class="fc-link" data-switch>${creating ? 'J’ai déjà un compte' : 'Créer un compte'}</button>`);
  }
  function open(create) { creating = create; form(); dialog.showModal(); dialog.querySelector('input')?.focus(); }
  const fail = text => { const p = dialog.querySelector('.account-error'); if (p) p.textContent = text; };
  document.addEventListener('click', e => { const b = e.target.closest('[data-account]'); if (b) open(b.dataset.account === 'new'); });
  dialog.addEventListener('click', async e => {
    if (e.target === dialog || e.target.closest('[data-close]')) dialog.close();
    else if (e.target.closest('[data-switch]')) { const p = dialog.querySelector('#account-name').value; creating = !creating; form(p); dialog.querySelector(p ? '#account-password' : '#account-name').focus(); }
    else if (e.target.closest('[data-leave]')) { const b = e.target.closest('button'); b.disabled = true; const error = await leave(); b.disabled = false; fail(error); }
  });
  dialog.addEventListener('submit', async e => {
    e.preventDefault(); const f = e.target, b = f.querySelector('.primary'); b.disabled = true; fail('');
    const error = await enter(creating, f.username.value, f.password.value);
    b.disabled = false; if (error) fail(error); else dialog.close();
  });

  // Invitation dans « Mes cartes », tant qu'on n'a pas de compte
  const html = () => name ? '' : '<div class="fc-code"><p>Créez un compte pour retrouver vos cartes sur tous vos appareils.</p><button type="button" class="step" data-account="new">Créer un compte</button></div>';
  function paint() {
    const b = document.querySelector('header [data-account]'); if (b) { b.textContent = name || 'Se connecter'; b.setAttribute('aria-label', name ? 'Mon compte : ' + name : 'Se connecter'); }
    if (name) root.querySelector('.fc-code')?.remove();
    const p = dialog.querySelector('.account-status'); if (p) p.textContent = status;
  }

  function start() {
    code = readCode(); name = readName(); paint(); sync();
    document.addEventListener('visibilitychange', () => { if (!code) return; if (!document.hidden) pulled = false; sync(); });
    window.addEventListener('online', sync);
    window.addEventListener('storage', e => { if (e.key === KEY && e.newValue !== code) location.reload(); });   // connexion ou déconnexion dans un autre onglet
  }
  return {start, touch, html};
})();
