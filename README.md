# Andiamo · challenge italien ASM

Site du challenge : https://xorragon.github.io/challenge-italien/

- `data.js` : les 300 mots, les 50 jours, les leçons, les thèmes et les vidéos
- `app.js` : le parcours, les leçons et le vocabulaire
- `voix.js` : le bouton « écouter »
- `mobile.css` : la mise en page sur téléphone (sous 600 px)
- `bot/` : la question du jour envoyée sur Discord chaque matin (secret GitHub `DISCORD_WEBHOOK`)
- `cartes.js` : les cartes mémoire et la répétition espacée
- `sauvegarde.js` : les comptes (pseudo et mot de passe) et la sauvegarde en ligne (Supabase)

La date du jour 1 est dans `app.js` (`START_DATE`).

Pour l'installer sur asmemoire.com, copier tous les fichiers dans `challenges/italien/`.
Après chaque modification d'un fichier `.js` ou `.css`, changer le `?v=…` dans `index.html`.
