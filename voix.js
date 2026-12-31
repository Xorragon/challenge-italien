'use strict';
/* Bouton « écouter » : lit l'italien avec la voix du navigateur (gratuit, sans fichier audio).
   La qualité dépend de l'appareil. Sans voix italienne, on prévient au lieu de lire avec un accent français. */
const Voix = (() => {
  const synth = window.speechSynthesis, ready = !!synth && 'SpeechSynthesisUtterance' in window;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const ICON = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="currentColor"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6M18.3 6.3a8 8 0 0 1 0 11.4"/></svg>';
  let voices = [], playing = null, current = null, toast = null;
  const isItalian = v => /^it([-_]|$)/i.test(v.lang);
  // Les voix en ligne et « naturelles » sont nettement meilleures que les anciennes voix installées
  const score = v => (/natural|neural|premium|enhanced|siri/i.test(v.name) ? 4 : 0) + (/google/i.test(v.name) ? 3 : 0) + (/alice|federica|elsa|isabella/i.test(v.name) ? 1 : 0);
  function load() { voices = synth.getVoices(); }
  if (ready) { load(); synth.addEventListener?.('voiceschanged', load); }

  // « benvenuto/a » se lit « benvenuto », « tu / Lei » se lit « tu, Lei »
  const spoken = t => t.replace(/\s+\/\s+/g, ', ').replace(/\/[a-z]+\b/g, '').replace(/[«»…]/g, '').replace(/\s+/g, ' ').trim();
  function stop() { playing?.classList.remove('is-playing'); playing = null; }
  function warn(text) {
    toast?.remove(); toast = document.createElement('div'); toast.className = 'say-toast'; toast.setAttribute('role', 'status'); toast.textContent = text;
    document.body.append(toast); const t = toast; setTimeout(() => t.remove(), 6000);
  }
  function say(text, button) {
    const same = playing === button; if (synth.speaking || synth.pending) synth.cancel(); stop(); if (same) return;
    if (!voices.length) load();
    const voice = voices.filter(isItalian).sort((a, b) => score(b) - score(a))[0];
    if (voices.length && !voice) return warn('Pas de voix italienne sur cet appareil. Essayez avec Chrome, Edge ou un téléphone.');
    const u = current = new SpeechSynthesisUtterance(spoken(text));   // gardé en mémoire, sinon Chrome peut couper la lecture
    u.lang = 'it-IT'; if (voice) u.voice = voice; u.rate = .9;
    playing = button; button.classList.add('is-playing');
    u.onend = () => { if (current === u) stop(); };
    u.onerror = e => { if (current !== u) return; stop(); if (!/interrupted|canceled/.test(e.error)) warn('Le son ne marche pas sur ce navigateur.'); };
    synth.speak(u);
  }
  document.addEventListener('click', e => { const b = e.target.closest('[data-say]'); if (b) say(b.dataset.say, b); });
  const button = text => ready ? `<button type="button" class="say" data-say="${esc(text)}" aria-label="Écouter : ${esc(spoken(text))}" title="Écouter">${ICON}</button>` : '';
  return {button};
})();
