# Question du jour sur Discord

- **Chaque matin à 8 h (heure de Paris)**, Supabase lance `andiamo.publier_question()` avec le minuteur `andiamo-question` (pg_cron).
- Les questions envoyées sont dans la table `andiamo.questions`. `questions.json` en est la copie pour l'envoi à la main : en cas de changement, modifier les deux.
- Le lien Discord est dans le coffre-fort Supabase (`andiamo_discord_webhook`) et dans le secret GitHub `DISCORD_WEBHOOK`.
- Pour publier à la main : onglet Actions > « Question du jour sur Discord » > Run workflow.
