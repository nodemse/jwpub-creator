"""Génère traduction.html (version réduite à la traduction) à partir de index.html.
Usage : python3 tools/build_translate_page.py   — à relancer après toute modification de index.html."""
import re, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
s = (root / 'index.html').read_text(encoding='utf-8')

def sub(a, b, count=1):
    global s
    assert a in s, a[:60]
    s = s.replace(a, b, count)

sub('<title>JWPUB Creator — créer des publications .jwpub</title>', '<title>JWPUB Traduction — traduire des publications .jwpub</title>')
sub('<body class="cc-theme--light jw-new-design">', '<body class="cc-theme--light jw-new-design" data-mode="translate">')
sub('<b>JWPUB Creator</b>', '<b>JWPUB Traduction</b>')
s = re.sub(r'  <a id="btnInterl"[^\n]*\n', '', s)
s = re.sub(r'  <a id="btnTrPage"[^\n]*\n', '  <a id="btnFull" class="btn" href="index.html" title="Éditeur complet" style="text-decoration:none"><span>Éditeur complet</span></a>\n', s)
sub('<div id="layout">', '<div id="layout">\n  <div id="welcome"></div>')
(root / 'traduction.html').write_text(s, encoding='utf-8')
print('traduction.html généré')
