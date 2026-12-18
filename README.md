# JWPUB Creator

Éditeur complet (100 % dans le navigateur, sans serveur) pour créer des publications `.jwpub`.
Le rendu de l'éditeur utilise `collector.css`, comme le lecteur.

**Tester :** https://nodemse.github.io/jwpub-creator/

## Un type de publication = une interface
À la création, on choisit un type ; il détermine la structure de départ, les blocs du menu **Insérer** et l'onglet **Structure** :

| Type | Structure de départ | Spécifique |
|---|---|---|
| Livre / Brochure / Tract | couverture, page de titre, chapitres ou leçons | chapitres numérotés, encadrés, questions |
| La Tour de Garde | couverture, sommaire, articles d'étude par semaine du mois | texte thème, cantique, question d'étude, révision |
| Cahier Vie et ministère | une semaine = un document (classe 106) avec les 3 sections | sections Joyaux / Applique-toi / Vie chrétienne, parties (n°, durée), génération des semaines de la période |
| Réveillez-vous ! | couverture, sommaire, articles | |
| Bible | grille des 66 livres → un document par chapitre | versets numérotés d'après la base MEPS, tables `BibleBook` / `BibleChapter` / `BibleVerse` générées |

Le fichier produit porte le nom officiel (`w_F_202701.jwpub`, `mwb_F_202701.jwpub`…).

## Catalogue jw.org (onglet « Catalogue »)
- **Publications** : toutes les publications, dans 883 langues (catalogue officiel du jour, fichiers `catalog/<langue>.json.gz`, mis à jour chaque semaine par `.github/workflows/catalog.yml` ou à la main avec `python3 tools/build_catalog.py`). Liens de téléchargement toujours à jour (.jwpub, PDF, EPUB, MP3, MP4).
- **Extraits** : téléchargez le `.jwpub`, ouvrez-le ici, sélectionnez des paragraphes (ou des versets d'une Bible) → *Créer l'extrait*, *Insérer en citation* ou *Nouveau document*. Les publications ouvertes sont gardées sur l'appareil.
- **Vidéos** : médiathèque de jw.org (catégories, filtre), insertion d'un lien `webpubvid://`, téléchargement dans toutes les qualités.
- **Audio** : Bible audio (livre + chapitre) et audios d'une publication.

> jw.org n'autorise pas la lecture directe des fichiers (.jwpub, vidéos) par une page web : on les télécharge avec un lien normal, puis on ouvre le .jwpub depuis l'ordinateur.

## Éditeur
- Barre d'outils avec état actif (gras, italique, style courant), fil d'Ariane, recherche/remplacement (Ctrl+F).
- **Menu** de la publication : onglets › groupes › documents, titres lisibles, glisser-déposer, panneau redimensionnable.
- **Médias** : images avec description, légende, crédit, catégorie, zoom ; insertion d'un clic, double-clic ou glisser-déposer dans le texte ; liste des vidéos/audios ajoutés.
- **Liens** : versets (validés avec la base MEPS), documents, extraits, vidéo/audio, web ; détection automatique des versets.
- Base **MEPS** intégrée (1453 langues, noms de livres, identifiants de versets), index de recherche plein texte généré, import d'un `.jwpub` existant.

## Limites connues
- Les tables Bible sont générées mais n'ont pas été vérifiées dans l'app officielle.
- L'index de recherche n'est pas identique octet pour octet à l'officiel.
- Pas de textes du jour (`DatedText`). Interface en français uniquement.

Format décrit dans [JWPUB_FORMAT.md](JWPUB_FORMAT.md). Bibliothèques : fflate, sql.js (dossier `vendor/`).

## Nouveautés (v4)

- **Extraits de publications** : panneau ancré à droite (l’éditeur reste utilisable). Les liens (versets, documents) sont **conservés** ; les notes de bas de page citées sont ajoutées **sous l’extrait** ; **aucun paragraphe sélectionné = tout le document** (Bible : versets vides = tout le chapitre).
- **Glisser-déposer** : passage (bouton « Glisser dans le document » ou paragraphes en surbrillance), extraits et vidéos/audios du panneau latéral, images — directement dans le texte.
- **Styles par publication** (`js/styles.js`) : le menu « Style… » propose un jeu adapté au type (livre, brochure, tract, Tour de Garde, Réveillez-vous !, cahier Vie et ministère, Bible) + variantes colorées, avec les classes des vraies publications.
- **Bible** : un document par livre (Type 2) + `BibleChapter` / `BibleVerse` / `BibleChapterParagraph`, comme `nwtsty`.

## Interlinéaire (page `interlinear.html`)

Fabrique `nwtstyi_F.jwpub` (Bible d’étude TMN + ligne interlinéaire française sous chaque verset traduit, chaque mot renvoyant à un extrait du dictionnaire de Strong) et `Str_F.jwpub` (dictionnaire de Strong en français) à partir de `nwtsty_F.jwpub`, de l’interlinéaire KJV avec Strong et de `Str_E.jwpub`.

- Traductions : `i18n/fr/strong.json` (définitions) et `i18n/fr/align_<n° de livre>.json` (texte TMN dont les mots portent leurs numéros de Strong : `[mot]{1234}`) ; la liste des livres est dans `i18n/fr/index.json`.
- En ligne de commande : `node tools/build_interlinear.mjs nwtsty_F.jwpub KJS.jwpub Str_E.jwpub sortie/`.

## Applications Windows et Android
Les mêmes écrans que la version web, avec en plus le **téléchargement automatique** des publications jw.org (Bible d'étude, cantiques, livres…) vers la bibliothèque locale : plus besoin de les télécharger puis de les rouvrir à la main.

- **Windows** (`desktop/`, Electron) : installateur `JWPUB-Creator-Setup.exe`. Menu *Fichier* : éditeur complet ou traduction seule.
- **Android** (`mobile/`, Capacitor) : `JWPUB-Creator.apk` (signé avec la clé de débogage : autoriser « sources inconnues » pour l'installer). Les fichiers produits sont envoyés vers le partage Android (Fichiers, Drive…).
- Construction : **uniquement par GitHub Actions** (workflow *Applications*), automatique à chaque modification de l'application sur `main` → publié dans *Releases › Dernière version*. Aucune construction en local. Localement : `cd desktop && npm install && npm start`.
- Les projets et la bibliothèque restent sur l'appareil (IndexedDB), comme dans le navigateur.
