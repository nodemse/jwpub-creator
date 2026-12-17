# Structure d'une publication `.jwpub`

> Document de travail, rédigé en analysant `gwt_F.jwpub` (*La Parole de Dieu est vérité. Guide du lecteur de la Bible*, langue F, 18 documents).
> Tout ce qui est marqué ✅ a été **vérifié sur le fichier réel**. Ce qui est marqué ❓ est une hypothèse ou une zone que je n'ai pas pu confirmer : **c'est à toi de compléter / corriger**.
> Objectif : servir de cahier des charges pour un **encodeur** (`DOCX → .jwpub`), l'inverse du décodeur d'Everary.

---

## 1. Vue d'ensemble

```
gwt_F.jwpub                         ← archive ZIP (extension .jwpub)
├── manifest.json                   ← métadonnées JSON (texte clair)
└── contents                        ← SANS extension : c'est une 2e archive ZIP
    ├── gwt_F.db                    ← base SQLite (le cœur de la publication)
    ├── 1102026500_F_cvr.jpg        ← images (jpg, svg…) référencées par la base
    ├── 1102026500_univ_sqr.jpg
    └── …
```

| Niveau | Nom | Nature |
|---|---|---|
| 1 | `NomPublication_Langue.jwpub` | ZIP |
| 2 | `manifest.json` | JSON UTF-8 |
| 2 | `contents` | ZIP (dans le ZIP) |
| 3 | `<Symbole>_<Langue>.db` | SQLite 3 |
| 3 | images | fichiers à plat (pas de sous-dossier) |

✅ Nom du fichier : `{symbol}_{langue}.jwpub` (ex. `gwt_F.jwpub`). La base porte le même nom en `.db` — c'est la valeur `publication.fileName` du manifeste.

Everary (`lib/data/jwpub/jwpub_import.dart`) lit : `manifest.json` → `contents` (dé-zippé) → écrit tout dans `publications/<name>/`.

---

## 2. `manifest.json`

Exemple réel (champs essentiels) :

```json
{
  "name": "gwt_F.jwpub",
  "hash": "64d5bf21…",                 // ✅ SHA-256 (hex) du fichier `contents`
  "timestamp": "2026-12-04T13:49:24Z",
  "version": 1,
  "expandedSize": 52274120,            // ✅ somme des tailles décompressées des fichiers de `contents`
  "contentFormat": "z-a",
  "htmlValidated": true,
  "mepsPlatformVersion": "2.10",
  "mepsBuildNumber": 14563,
  "publication": {
    "fileName": "gwt_F.db",
    "type": 1,
    "title": "La Parole de Dieu est vérité. Guide du lecteur de la Bible",
    "shortTitle": "Guide du lecteur de la Bible",
    "displayTitle": "Guide du lecteur de la Bible  (gwt)",
    "referenceTitle": "…", "undatedReferenceTitle": "…",
    "titleRich": "…", "displayTitleRich": "…", "referenceTitleRich": "…", "undatedReferenceTitleRich": "…",
    "symbol": "gwt", "uniqueEnglishSymbol": "gwt", "uniqueSymbol": "gwt",
    "undatedSymbol": "gwt", "englishSymbol": "gwt",
    "language": 3,                     // index de langue MEPS (3 = français)
    "hash": "08230c04…",               // ✅ SHA-1 (hex) du fichier .db ; images[].signature = SHA-1 du fichier + ":largeur:hauteur"
    "timestamp": "2026-12-04T13:49:24Z",
    "minPlatformVersion": 1,
    "schemaVersion": 9,                // = Publication.VersionNumber dans la base
    "year": 2026, "issueId": 0, "issueNumber": 0, "variation": "",
    "publicationType": "Book",
    "rootSymbol": "gwt", "rootYear": 2026, "rootLanguage": 0,
    "images": [ { "signature": "<sha1>:<l>:<h>", "fileName": "…", "type": "c|t|lsr|pnr", "attribute": "r", "width": 1200, "height": 1543 } ],
    "categories": ["bk"],
    "attributes": [], "issueAttributes": [],
    "issueProperties": { "title": "", "undatedTitle": "", "coverTitle": "", "symbol": "", "undatedSymbol": "", "…Rich": "" }
  }
}
```

Champs réellement utilisés par Everary à l'import : `name`, `timestamp`, `publication.language`, `.symbol`, `.issueId`, `.undatedSymbol`.

**Types d'images du manifeste** (`images[].type`) ✅ :

| type | Rôle | Fichier |
|---|---|---|
| `c` | couverture | `<id>_F_cvr.jpg` (1200×1543) |
| `t` | vignette carrée | `<id>_univ_sqr-120x120.jpg`, `-270x270`, `-600x600` |
| `lsr` | bandeau 2:1 | `<id>_univ_lsr-240x120.jpg`, `-560x280`, `-1200x600` |
| `pnr` | panorama 3:1 | `<id>_univ_pnr-360x120.jpg`, `-810x270`, `-1800x600` |

Ces fichiers du manifeste sont ceux du **catalogue/bibliothèque** (jaquettes). ❓ Ils ne figurent pas forcément dans `contents` (à vérifier sur ton archive).

❓ **À décider pour l'encodeur** : calcul exact de `hash` (manifeste) et `publication.hash`. Everary ne les vérifie pas, donc on pourra les calculer (SHA-256 de `contents` / SHA-1 du `.db`) ou les laisser tels quels.

---

## 3. Chiffrement du contenu (LA clé de l'encodeur)

Toutes les colonnes `BLOB` de contenu (`Document.Content`, `Footnote.Content`, `Question.Content`, `Extract.Content`, `Multimedia.CaptionContent`, `Multimedia.CreditLineContent`, …) sont **compressées puis chiffrées**. Le reste de la base est en clair.

### Dérivation de la clé et de l'IV ✅

```
carte   = "{MepsLanguageIndex}_{Symbol}_{Year}"          ex. "3_gwt_2026"
          (+ "_{IssueTagNumber}" seulement si IssueTagNumber ≠ 0)
sha     = SHA-256(carte en UTF-8)                        32 octets
h       = sha XOR C                                      32 octets
clé     = h[0:16]    (AES-128)
IV      = h[16:32]
```

Constante `C` (32 octets, identique pour toutes les publications) :

```
11 cb b5 58 7e 32 84 6d 4c 26 79 0c 63 3d a2 89
f6 6f e5 84 2a 3a 58 5c e1 bc 3a 29 4a f5 ad a7
```

Les valeurs viennent de la table `Publication` (`MepsLanguageIndex`, `Symbol`, `Year`, `IssueTagNumber`).

### Décodage (blob → HTML) ✅

```
HTML = UTF-8( zlib_decompress( AES-128-CBC-decrypt(blob, clé, IV) ) )   # padding PKCS7
```

### Encodage (HTML → blob) ✅ — vérifié par aller-retour

```
blob = AES-128-CBC-encrypt( zlib_compress( UTF-8(HTML) ), clé, IV )     # padding PKCS7
```

⚠️ **Ordre : compresser D'ABORD, chiffrer ENSUITE.** (Un en-tête zlib `78 9c` apparaît après déchiffrement.)

> 🐞 **Bug dans Everary actuel** : `encryptContent()` dans `lib/data/jwpub/jwpub_decode.dart` fait *chiffrer puis compresser* — c'est l'inverse de ce que fait le format réel, le résultat ne serait pas relu par JW Library. Il n'est probablement appelé nulle part. L'encodeur utilisera la bonne fonction.

### Positions des paragraphes ✅

`DocumentParagraph.BeginPosition` / `EndPosition` = **offsets en octets UTF-8** dans le HTML **déchiffré** (début inclus, fin exclue), pour chaque `<p data-pid="N">`. Donc : tout changement dans le HTML ⇒ recalculer ces positions (et celles de `SearchTextRangeDocument` ❓).

---

## 4. Le HTML d'un document

### 4.1 Squelette ✅

Un document (chapitre/livre/article) est un fragment HTML **sans `<html>`/`<body>`** :

```html
<header>
  <p class="contextTtl" id="p1" data-pid="1"><strong>LIVRE DE LA BIBLE N<sup>o</sup> 39</strong></p>
  <h1 id="p2" data-pid="2"><strong>Malachie</strong></h1>
</header>
<div class="bodyTxt">
  <p id="p3" data-pid="3" class="si">Texte…</p>
  …
</div>
<div class="groupFootnote">
  <div id="footnote1" data-fnid="1" class="fn-ref"><p id="p43" data-pid="43"><a href="#footnotesource1" class="fn-symbol">a</a> Texte de la note…</p></div>
</div>
```

### 4.2 Règles ✅

| Élément | Règle |
|---|---|
| Paragraphe | `<p id="pN" data-pid="N" class="…">` — **`N` unique et croissant** dans le document (1, 2, 3…). Les titres `<h1>`, `<h2>` portent aussi `id/data-pid`. |
| Ordinal | `data-pid` = « ordinal de paragraphe » utilisé par toutes les tables (`ParagraphOrdinal`, `BeginParagraphOrdinal`, `DocumentParagraph.ParagraphIndex`, …). |
| Images | `<img src="jwpub-media://<fichier>" alt="…" width="…" height="…">` dans `<figure>` ; légende en `<figcaption>`. |
| Verset biblique | `<a href="jwpub://b/NWTR/39:2:13-39:2:16" data-bid="36-1" class="b">Malachie 2:13-16</a>` — format `livre:chapitre:verset-livre:chapitre:verset`. `data-bid="<bloc>-<élément>"` = `BibleCitation.BlockNumber-ElementNumber`. |
| Lien interne | `<a href="jwpub://p/F:1102026577/11">` — `p/<Langue>:<MepsDocumentId>/<paragraphe>`. |
| Lien externe | `https://www…` |
| Note de bas de page | appel `<a href="#footnotesource1" class="fn-symbol">a</a>` + bloc `groupFootnote` en fin de document. |
| Question d'étude | `<p class="qu" id="p64" data-pid="64"><strong>1-2.</strong> Question…</p>` |
| Zone de réponse | `<div class="gen-field"><label for="ttN" …>Tes réponses</label><textarea id="ttN" name="textarea-6"></textarea></div>` |
| Encadré | `<div class="boxSupplement …"><aside>…</aside></div>`, avec `<details>` repliable pour le texte de l'infographie. |
| Style | classes utilitaires (`du-color--orange-700`, `du-fontSize--…`, `dc-…`). Les feuilles CSS sont **fournies par l'application**, pas par la publication. |
| Fond d'en-tête | `style="background-image: url('jwpub-media://…')"` + `data-bg-image="jwpub-media://…"`. |

### 4.3 Types de documents (`Document.Class`) ✅

| Class | Rôle dans `gwt` | Exemple |
|---|---|---|
| `39` | **Couverture** (DocumentId 0) | `<h1 class="coverTtl">` + image `_cvr.jpg` |
| `18` | **Page de titre / éditeurs** | copyright, mention de non-vente |
| `11` | **Article / page libre** | « Pour bien utiliser cet ouvrage », liste des encadrés |
| `13` | **Chapitre / livre biblique** | Ézéchiel…Malachie (`ChapterNumber`/`SectionNumber` = n° du livre) |

❓ Autres classes MEPS existantes (cantiques, programmes de réunion, etc.) : à lister selon ce que tu veux produire.

---

## 5. La base SQLite — tables

Schéma complet : **51 tables** (+ `sqlite_stat1`, facultative) et 22 index. Le schéma est identique d'une publication à l'autre (`Publication.VersionNumber = 9`). **L'encodeur doit recopier le schéma tel quel** (gabarit `CREATE TABLE`), puis remplir uniquement les tables ci-dessous.

### 5.1 Tables obligatoires (remplies dans `gwt`)

| Table | Lignes | Rôle | Lien |
|---|---|---|---|
| `Publication` | 1 | Identité de la publication (titre, symbole, langue, année) — doit correspondre au manifeste. | — |
| `PublicationCategory` | 1 | Catégorie (`bk`). | → Publication |
| `PublicationYear` | 1 | Année. | → Publication |
| `RefPublication` | 2 | Publications citées (`nwt`, `nwtsty`) — cibles des `Extract`. Même colonnes que `Publication`. | |
| `Document` | 18 | **Un enregistrement par document**, avec `Content` = blob chiffré. | |
| `DocumentMetadata` | 102 | Clés `MEPS:Title`, `WEB:URLSegment`, `WEB:MetaTitle`, … par document. | → Document |
| `DocumentParagraph` | 1507 | Position (octets) de chaque `<p>` dans le HTML déchiffré. | → Document |
| `TextUnit` | 18 | Une ligne par document : `('Document', DocumentId)`. Sert à la recherche. | |
| `PublicationView` | 1 | Vue unique : `('JW App Publication', 'jwpub')`. | |
| `PublicationViewSchema` | 1 | `(SchemaType 0, DataType 'name')`. | |
| `PublicationViewItem` | 19 | **La table des matières** (arbre). | |
| `PublicationViewItemField` | 19 | Libellé de chaque nœud de la TDM (`Type='name'`). | → ViewItem |
| `PublicationViewItemDocument` | 17 | Relie un nœud feuille à un `DocumentId`. | |
| `android_metadata` | 1 | `('en_US')`. | |

### 5.2 Tables facultatives (présentes dans `gwt`)

| Table | Lignes | Rôle |
|---|---|---|
| `Footnote` | 19 | Notes de bas de page (`Content` chiffré, `ParagraphOrdinal` = paragraphe qui porte l'appel). |
| `Question` | 167 | Questions d'étude (`Content` chiffré ; `ParagraphOrdinal` = paragraphe de la question, `TargetParagraphOrdinal` = paragraphe étudié). |
| `Multimedia` / `DocumentMultimedia` | 134 / 178 | Images et SVG ; `FilePath` = nom du fichier dans `contents`. |
| `Hyperlink` / `DocumentHyperlink` | 1015 / 1284 | Table centrale des liens (clé de `Link`). |
| `BibleCitation` | 1188 | Un enregistrement par verset cité (voir §5.5). |
| `InternalLink` / `DocumentInternalLink` | 83 / 83 | Liens vers un autre document de la publication. |
| `Extract` / `DocumentExtract` | 12 / 16 | Aperçus (popups) tirés d'une autre publication (`RefPublication`). `Content` chiffré. |
| `Word` / `SearchIndexDocument` / `SearchTextRangeDocument` | 3701 / 3701 / 18 | **Index de recherche** (voir §5.6). |

### 5.3 Tables laissées vides dans `gwt` (⚠️ vérifier au besoin)
`Endnote`, `DocumentEndnote`, `RelatedDocument`, `Topic`, `TopicDocument`, `DatedText`, `Asset`, `ExtractMultimedia`, `ParagraphCommentary(+Map)`, `VerseCommentary(+Map)`, `VerseMultimediaMap`, `VideoMarker*`, `ExtractVideoMarker*`, `SearchIndexBibleVerse`, `SearchTextRangeBibleVerse`, `PublicationAttribute`, `PublicationIssueAttribute/Property`.
❓ Les cas d'une publication **Bible**, d'un **texte du jour** (`DatedText`) ou d'une **revue** (`IssueTagNumber`) utilisent ces tables : non couverts ici.

### 5.4 Détail des colonnes importantes

**`Publication`** ✅ (ligne unique)
`PublicationId=1`, `VersionNumber=9`, `Type=1`, `Title`, `ShortTitle`, `DisplayTitle`, `ReferenceTitle`, `UndatedReferenceTitle`, `Symbol`, `UndatedSymbol`, `UniqueSymbol`, `EnglishSymbol`, `UniqueEnglishSymbol` (tous = `gwt`), `IssueTagNumber='0'`, `IssueNumber=0`, `Variation=''`, `Year=2026`, `VolumeNumber=0`, `MepsLanguageIndex=3`, `PublicationType='Book'`, `PublicationCategorySymbol='bk'`, `BibleVersionForCitations='NWTR'`, `HasPublicationChapterNumbers=1`, `HasPublicationSectionNumbers=0`, `FirstDatedTextDateOffset=LastDatedTextDateOffset=19691231`, `MepsBuildNumber=14563`, `RootSymbol='gwt'`, `RootYear=2026`, `RootMepsLanguageIndex=0`. Les colonnes `*Rich` sont `NULL`.
> `Symbol` + `Year` + `MepsLanguageIndex` + `IssueTagNumber` = **entrée de la clé AES** (§3). Ne pas les changer après avoir chiffré.

**`Document`** ✅

| Colonne | Valeur observée |
|---|---|
| `DocumentId` | 0, 1, 2… (consécutifs, **commence à 0**) |
| `PublicationId` | 1 |
| `MepsDocumentId` | `1102026570`… identifiant global MEPS (ici `1`+`10`+`2026`+`5xx`) ; cible des liens `jwpub://p/F:<id>/…` |
| `MepsLanguageIndex` | 3 |
| `Class` | `'39'`, `'18'`, `'11'`, `'13'` (texte !) |
| `Type` | 1 (page) ou 0 (livre) ❓ |
| `SectionNumber` / `ChapterNumber` | 0 / numéro du livre (livres bibliques) ou `NULL` |
| `Title`, `TocTitle` | titre affiché + titre de la TDM |
| `ContextTitle` | sur-titre (« LIVRE DE LA BIBLE No 39 ») |
| `FeatureTitle`, `Subtitle`, … | souvent `NULL` |
| `Content` | **BLOB chiffré** (§3) |
| `FirstFootnoteId` / `LastFootnoteId` | plage d'ids `Footnote` du document (`NULL` si aucune) |
| `FirstBibleCitationId` / `LastBibleCitationId` | idem pour `BibleCitation` |
| `ParagraphCount` | nombre de `data-pid` |
| `HasMediaLinks`, `HasLinks` | 0 / 1 |
| `ContentLength` | ✅ longueur **en octets UTF-8** du HTML déchiffré (ex. doc 1 : 1231 octets pour 1211 caractères) |
| `PreferredPresentation` | `'texte'` / `'text'` |

**`PublicationViewItem`** (arbre de la TDM) ✅

```
Id  Parent  Titre                           DefaultDocumentId
1   -1      INTRODUCTION                    -1   ← nœud de regroupement (racine)
2   1       La Parole de Dieu est vérité…    0   ← feuille  → DocumentId 0
3   1       Liste des encadrés informatifs   2
4   1       Pour bien utiliser cet ouvrage   3
5   -1      LA BIBLIOTHÈQUE DIVINE          -1
6   5       26. Ézéchiel                     4
…
```
`ParentPublicationViewItemId = -1` = racine. `SchemaType=0`. Chaque nœud a un `PublicationViewItemField` (`Type='name'`, `Value`=titre) ; chaque feuille a une ligne dans `PublicationViewItemDocument`.

**`DocumentMetadata`** ✅ — clés observées : `MEPS:Title`, `MEPS:PreferredPresentation`, `WEB:URLSegment`, `WEB:MetaTitle`, `WEB:MetaKeywords`, `WEB:MetaDescription`, `WEB:OnPageTitle`, `WEB:OnSiteAdTitle`, `WEB:OnSiteAdDescription`, `WEB:SecondLevelNavTitle`. ❓ Probablement facultatives pour l'affichage dans l'app ; à tester.

**`Multimedia`** ✅

| Colonne | Image JPEG | SVG de page |
|---|---|---|
| `DataType` | 0 | 0 |
| `MajorType` / `MinorType` | 1 / 1 | 3 / 4 |
| `MimeType` | `image/jpeg` | `image/svg+xml` |
| `CategoryType` | 8, 9, 15, 25 (selon le rôle : couverture 15, vignette 9, contenu 8/25) | 4 / 6 |
| `FilePath` | `1102026539_univ_cnt_2.jpg` | `1102026568_F_seg_01.svg` |
| `Width` / `Height` | pixels | `NULL` |
| `Label` / `Caption` / `CaptionRich` / `CaptionContent` | légende (+ version chiffrée) | |
| `MepsLanguageIndex` | `NULL` (image universelle) ou 3 (texte intégré à l'image) | 3 |

**Conventions de noms d'images** ✅ `<MepsDocumentId>_<univ|F>_<type>_<n>.<ext>` :
`univ` = image sans texte (universelle) ; `F` = texte français dans l'image ; `cnt` = contenu, `cbg` = fond d'en-tête, `cvr` = couverture, `sqr` = carré, `seg` = segment SVG.
`DocumentMultimedia` (`DocumentId`, `MultimediaId`, `Begin/EndParagraphOrdinal`) place l'image dans le document.

**`Hyperlink`** ✅ — `Link` : `jwpub://b/NWTR/L:C:V-L:C:V`, `jwpub://p/F:<MepsDocId>/<para>`, `p/F:<id>/<a>-<b>` (extraits), `https://…`. `MajorType` 3 pour les liens jwpub.

### 5.5 Versets bibliques
`BibleCitation` (une ligne par verset cité) :
`DocumentId`, `BlockNumber`/`ElementNumber` (= `data-bid="B-E"` du HTML), `FirstBibleVerseId`/`LastBibleVerseId` (ids dans la Bible `NWTR`, ex. Malachie 2:13 → 23216 ✅), `ParagraphOrdinal`, `SortPosition`, `HyperlinkId`.
Les **BibleVerseId** ne sont pas dans cette base : ils proviennent de la base de la Bible (`nwtr`). ❓ Il faudra une **table de conversion livre:chapitre:verset → BibleVerseId** (Everary la connaît probablement via `bible_verse_queries.dart`).

### 5.6 Index de recherche ❓
`Word` (mot normalisé), `SearchIndexDocument` (`WordId`, `TextUnitCount`, `WordOccurrenceCount`, `TextUnitIndices`, `PositionalList`, `PositionalListIndex` en BLOB, codage compact à entiers variables), `SearchTextRangeDocument` (`TextPositions`, `TextLengths`, `ScopeParagraphData`). **Format binaire non documenté — je ne l'ai pas encore décodé.**
👉 Choix pour l'encodeur : (a) laisser ces tables **vides** (la publication s'ouvre, la recherche plein texte ne la trouve pas), (b) décoder le format et le générer. Je propose (a) au départ.

### 5.7 Liens `Extract` (aperçus de publications tierces)
`Extract` : `Link` (`p/F:<MepsDocId>/<a>-<b>`), `Caption` (HTML `<span class="eloc">nwt p. 40</span> <span class="etitle">…</span>`), `Content` (**chiffré**, texte de l'extrait), `RefPublicationId`, `RefMepsDocumentId`, `RefMepsDocumentClass`, `RefBegin/EndParagraphOrdinal`. Seulement utile si on veut des popups vers `nwt`/`nwtsty`.

---

## 6. Identifiants à générer (règles d'intégrité)

| Quoi | Règle |
|---|---|
| `Document.DocumentId` | 0..N-1, consécutifs |
| `Document.MepsDocumentId` | unique ; format de `gwt` = `1` + `10` + `année` + `5xx` ❓ (règle MEPS exacte inconnue : on peut choisir une plage libre) |
| `data-pid` / `id="pN"` | unique **par document**, croissant |
| `FirstFootnoteId`/`Last…` | plage contiguë dans `Footnote` (ids globaux, croissants par document) |
| `FirstBibleCitationId`/`Last…` | idem pour `BibleCitation` |
| `TextUnit` | `(TextUnitId = DocumentId, 'Document', DocumentId)` |
| `PublicationViewItem.DefaultDocumentId` | `DocumentId` pour une feuille, `-1` pour un regroupement |
| Positions `DocumentParagraph` | octets UTF-8 dans le HTML **déchiffré** |
| Clé AES | `{lang}_{symbol}_{year}` — identique entre la base et le manifeste |

---

## 7. Algorithme de l'encodeur (cible)

```
ENTRÉE : fichier .docx  +  métadonnées (symbole, langue, année, titre) + images
1. Lire le .docx → arbre : titres (H1/H2…), paragraphes, listes, gras/italique, images,
   notes de bas de page, références bibliques.
2. Découper en documents (ex. : 1 document par titre de niveau 1) ; classer (couverture/page/article).
3. Pour chaque document → HTML « format jwpub » (§4) avec data-pid croissants.
4. Détecter les références bibliques (« Jean 17:17 ») → <a class="b" href="jwpub://b/NWTR/…"> + BibleCitation.
5. Calculer les positions d'octets des paragraphes → DocumentParagraph.
6. Chiffrer chaque HTML (§3) → Document.Content ; idem notes, questions, légendes.
7. Remplir Publication, Document, TDM (PublicationView*), Multimedia, TextUnit… (§5).
8. Créer le .db SQLite à partir du schéma de référence (51 tables + index).
9. ZIP des fichiers du .db + images → `contents` (sans extension).
10. Générer manifest.json (hash, tailles, timestamp, images).
11. ZIP (manifest.json + contents) → `{symbole}_{langue}.jwpub`.
SORTIE : fichier .jwpub installable via « Importer une publication » dans Everary.
```

---

## 8. ❓ Points à compléter par toi

1. **Autres types de publications** que tu veux créer (livre, brochure, revue, programme de réunion, Bible…). Ça change les classes de documents et les tables utilisées.
2. **Règle exacte de `MepsDocumentId`** et de `Class` pour les autres types de documents.
3. **Comment cartographier le `.docx`** : quel style Word = quel type de document ? (ex. « Titre 1 » = nouveau document, « Titre 2 » = intertitre, style « Question » = `class="qu"`, etc.)
4. **Références bibliques** : détecter automatiquement (« Jean 17:17 ») ou balisage manuel dans le `.docx` ?
5. **Recherche plein texte** : OK de la laisser vide dans un premier temps ?
6. **Versification/langue** : seulement le français (langue 3) ou toutes les langues MEPS (déjà dans `meps_languages.dart`) ?
7. **Images** : le `.docx` contient-il les images, ou en fournis-tu à part ? Tailles/rôles (couverture, en-tête, contenu) ?
8. **Hashs du manifeste** : à calculer vraiment (SHA-256 / SHA-1) ou à ignorer ?
9. **Compatibilité visée** : uniquement l'import dans **Everary**, ou aussi dans l'app officielle ?
10. Ce que tu sais déjà sur le format et que je n'ai pas vu (ex. tables vides dans `gwt` mais utilisées ailleurs).

---

## 9. Plan de l'app (à valider après relecture de ce document)

Application **Flutter** intégrée à Everary (réutilise `archive`, `encrypt`, `crypto`, `sqflite_common_ffi`, `html`, `file_picker`) :

```
lib/features/jwpub_builder/
  models/        PublicationDraft, DocumentDraft, ParagraphNode…
  services/
    docx_reader.dart        DOCX (zip + word/document.xml) → arbre
    html_builder.dart       arbre → HTML jwpub + data-pid
    bible_ref_parser.dart   détection « Livre c:v »
    db_builder.dart         création du .db (schéma de référence + remplissage)
    jwpub_crypto.dart       dérivation clé/IV + compress→AES-CBC (correct)
    jwpub_packer.dart       manifest.json + contents → .jwpub
  pages/         assistant : choisir .docx → métadonnées → aperçu → exporter .jwpub
assets/jwpub_schema.sql      schéma des 51 tables extrait de gwt_F.db
```

Un test d'intégration rouvrira le `.jwpub` généré avec le décodeur d'Everary (`jwpubUnzip` + `decodeBlobContent`) pour vérifier l'aller-retour.


---

## 10. Vérifications complémentaires (✅ confirmées sur `w_F_202610.jwpub`)

- `manifest.hash` = SHA-256 de `contents` ; `publication.hash` = SHA-1 du `.db` ; `expandedSize` = somme des tailles décompressées.
- Dans `contents`, les entrées du zip sont **stockées sans compression** (méthode 0).
- `Multimedia.CategoryType` : 8 = image de contenu (`_cnt_`), 9 = vignette carrée (`_sqr`), 15 = couverture (`_cvr`).
- `Document.Type` vaut 0 dans les revues ; `Document.ContentLength` = octets UTF-8 du HTML déchiffré.
- Les `<span class="parNum">` sont **vides** dans les publications officielles (le numéro est affiché par le lecteur). L'éditeur Everary y écrit le numéro pour qu'il s'affiche partout.
- Le chiffrement d'une publication à numéro (`IssueTagNumber ≠ 0`, ex. `w26`, `20261000`) ajoute `_<IssueTagNumber>` à la carte de clé : `3_w26_2026_20261000`.
- Classes de documents d'une Tour de Garde : `39` couverture, `68` sommaire, `10` chronique, `40` article d'étude, `79` article de fin.
- Tables **non** générées par l'encodeur (voir `PUBLICATION_EDITOR.md`) : index de recherche, `Extract`, `InternalLink`, `DatedText`, vidéos.
