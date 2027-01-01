"""Publie la question du jour sur Discord (lancé chaque matin par .github/workflows/question-discord.yml).

Le lien du webhook n'est jamais écrit ici : il est lu dans le secret GitHub DISCORD_WEBHOOK.
Essai sans rien envoyer : ESSAI=true JOUR=1 python3 bot/publier.py
"""
import datetime, json, os, re, sys, urllib.error, urllib.parse, urllib.request
from pathlib import Path
from zoneinfo import ZoneInfo

RACINE = Path(__file__).resolve().parent.parent
SITE = 'https://xorragon.github.io/challenge-italien/'
AGENT = f'AndiamoBot ({SITE}, 1.0)'


def aujourd_hui():
    return datetime.datetime.now(ZoneInfo('Europe/Paris')).date()


def jour_du_challenge():
    debut = re.search(r"START_DATE='([\d-]+)'", (RACINE / 'app.js').read_text('utf8'))[1]
    return (aujourd_hui() - datetime.date.fromisoformat(debut)).days + 1


def message(jour):
    cours = json.loads((RACINE / 'data.js').read_text('utf8').split('=', 1)[1].rsplit(';', 1)[0])
    question = json.loads((RACINE / 'bot/questions.json').read_text('utf8'))[jour - 1]
    mots = ' · '.join(m['it'] for m in cours['base'][(jour - 1) * 6:jour * 6])
    groupe = cours['days'][jour - 1]['group']
    return '\n'.join([
        f'## Jour {jour} / 50',
        f"**{question['it']}**",
        question['fr'],
        '',
        f'Mots du jour : {mots}',
        *([f'Activité de groupe : {groupe}'] if groupe else []),
        f'Répondez ici avec vos 2 phrases ! [Ouvrir le site](<{SITE}>)',
    ])


def deja_publie():
    """Le 2e passage du matin ne sert que si le 1er n'a pas marché."""
    if os.environ.get('GITHUB_EVENT_NAME') != 'schedule':
        return False
    url = (f"https://api.github.com/repos/{os.environ['GITHUB_REPOSITORY']}/actions/workflows/question-discord.yml/runs?"
           + urllib.parse.urlencode({'event': 'schedule', 'status': 'success', 'created': f'>={aujourd_hui()}'}))
    demande = urllib.request.Request(url, headers={'Authorization': f"Bearer {os.environ['GITHUB_TOKEN']}", 'User-Agent': AGENT})
    with urllib.request.urlopen(demande, timeout=30) as r:
        return json.load(r)['total_count'] > 0


def envoyer(webhook, texte):
    lien = urllib.parse.urlsplit(webhook)
    suite = urllib.parse.urlencode([*urllib.parse.parse_qsl(lien.query), ('wait', 'true')])
    # L'image du bot se règle dans Discord (Intégrations > Webhooks)
    corps = {'username': 'Andiamo Bot', 'content': texte, 'allowed_mentions': {'parse': []}}
    demande = urllib.request.Request(urllib.parse.urlunsplit(lien._replace(query=suite)), json.dumps(corps).encode(),
                                     {'Content-Type': 'application/json', 'User-Agent': AGENT})
    try:
        urllib.request.urlopen(demande, timeout=30).close()
    except urllib.error.HTTPError as e:
        sys.exit(f'Discord a refusé le message (erreur {e.code}).')
    except OSError:
        sys.exit('Envoi impossible : Discord ne répond pas.')


def main():
    choix = os.environ.get('JOUR', '').strip()
    jour = int(choix) if choix else jour_du_challenge()
    if not 1 <= jour <= 50:
        return print(f'Jour {jour} : hors du challenge, rien à publier.')
    texte = message(jour)
    print(texte)
    if os.environ.get('ESSAI') == 'true':
        return print('\n(Essai : rien n’a été envoyé.)')
    webhook = os.environ.get('DISCORD_WEBHOOK', '').strip()
    if not webhook:
        absent = 'Rien envoyé : le secret DISCORD_WEBHOOK n’est pas encore enregistré dans GitHub.'
        if os.environ.get('GITHUB_EVENT_NAME') == 'schedule':
            return print('\n' + absent)   # pas d'alerte par email chaque matin tant que rien n'est branché
        sys.exit(absent)
    if not re.fullmatch(r'https://(\w+\.)?discord(app)?\.com/api/webhooks/\d+/[\w-]+(\?\S*)?', webhook):
        sys.exit('Le secret DISCORD_WEBHOOK n’est pas un lien de webhook Discord.')
    if deja_publie():
        return print('\n(Déjà publié ce matin.)')
    envoyer(webhook, texte)
    print('\n(Publié sur Discord.)')


if __name__ == '__main__':
    main()
