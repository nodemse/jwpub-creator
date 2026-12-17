#!/usr/bin/env python3
"""Génère catalog/<langId>.json.gz (+ index.json) à partir du catalogue officiel des publications.
Usage : python3 tools/build_catalog.py [chemin/catalog.db]   (télécharge le catalogue s'il n'est pas fourni)
Le catalogue officiel : https://app.jw-cdn.org/catalogs/publications/v4/manifest.json
"""
import gzip, json, os, sqlite3, sys, time, urllib.request, tempfile, shutil
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'catalog')
def fetch():
    base = 'https://app.jw-cdn.org/catalogs/publications/v4/'
    cur = json.load(urllib.request.urlopen(base + 'manifest.json'))['current']
    tmp = tempfile.mkdtemp(); gz = os.path.join(tmp, 'c.gz'); db = os.path.join(tmp, 'c.db')
    with urllib.request.urlopen(f'{base}{cur}/catalog.db.gz') as r, open(gz, 'wb') as f: shutil.copyfileobj(r, f)
    with gzip.open(gz) as r, open(db, 'wb') as f: shutil.copyfileobj(r, f)
    return db, cur
db, cur = (sys.argv[1], 'local') if len(sys.argv) > 1 else fetch()
c = sqlite3.connect(db)
os.makedirs(OUT, exist_ok=True)
for f in os.listdir(OUT): os.remove(os.path.join(OUT, f))
langs = {}
rows = c.execute("""SELECT MepsLanguageId, KeySymbol, Symbol, IssueTagNumber, Title, IssueTitle, Year, PublicationTypeId FROM Publication
                    WHERE Title IS NOT NULL AND Title != '' ORDER BY MepsLanguageId, Year DESC, KeySymbol, IssueTagNumber DESC""")
cur_l, buf = None, []
def flush():
    if cur_l is None: return
    with gzip.open(os.path.join(OUT, f'{cur_l}.json.gz'), 'wt', encoding='utf-8', compresslevel=9) as f: json.dump(buf, f, ensure_ascii=False, separators=(',', ':'))
    langs[cur_l] = len(buf)
for lang, key, sym, issue, title, ititle, year, typ in rows:
    if lang != cur_l: flush(); cur_l, buf = lang, []
    # [clé de téléchargement, n° d'édition AAAAMM (0 si aucun), titre, titre d'édition, année, type, symbole exact]
    buf.append([key or sym, int(issue or 0), title.strip(), (ititle or '').strip(), year or 0, typ or 0, sym])
flush()
json.dump({'generated': time.strftime('%Y-%m-%d'), 'source': cur, 'languages': langs}, open(os.path.join(OUT, 'index.json'), 'w'), separators=(',', ':'))
print(len(langs), 'langues,', sum(langs.values()), 'publications')
