# JWPUB Creator

Éditeur complet (100 % dans le navigateur, sans serveur) pour créer des publications `.jwpub`.
Le rendu de l'éditeur utilise `collector.css`, comme le lecteur.

**Tester :** https://nodemse.github.io/jwpub-creator/

## Fonctions
- **Éditeur visuel** : barre d'outils avec état actif (gras, italique, style du bloc courant), barre d'état avec fil d'Ariane, recherche/remplacement (Ctrl+F).
- **Base MEPS intégrée** (`assets/mepsunit.jwdat`) : 1453 langues, noms de livres bibliques, calcul des identifiants de versets.
- **Menu de la publication** : onglets › groupes › documents, renommage, glisser-déposer, indentation.
- **Liens** : versets (validés), documents de la publication, extraits de publication, vidéo/audio, web ; détection automatique des versets.
- **Extraits** : bibliothèque d'extraits (publication ou Bible), insérables comme liens.
- **Images** : légende, crédit, catégorie, contrainte de taille, zoom, remplacement.
- **Propriétés** complètes de la publication et des documents (catégorie, attributs, classe de document, pages, identifiant MEPS…).
- **Index de recherche** plein texte généré.
- **Import** d'un `.jwpub` existant (menu, extraits, médias, propriétés), projets sauvegardés dans le navigateur (IndexedDB), sauvegarde/restauration en `.zip`.

## Limites
- Index de recherche non identique octet pour octet à l'officiel ; compatibilité avec Everary non testée sur appareil.
- Pas de textes du jour (DatedText).
- Interface en français uniquement.

Format décrit dans [JWPUB_FORMAT.md](JWPUB_FORMAT.md). Bibliothèques : fflate, sql.js (dossier `vendor/`).
