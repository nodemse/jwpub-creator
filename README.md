# JWPUB Creator

Éditeur visuel (100 % dans le navigateur, sans serveur) pour créer des publications `.jwpub`.
Le rendu de l'éditeur utilise `collector.css`, comme le lecteur.

**Tester :** https://nodemse.github.io/jwpub-creator/

## Utilisation
1. **Nouveau** : symbole, année, langue et titre de la publication. Ils sont verrouillés ensuite (ils servent à chiffrer).
2. Écrivez dans l'éditeur ; ajoutez des documents avec **+ Ajouter** (panneau ☰).
3. **Bible…** (facultatif) : chargez un `.jwpub` de Bible (ex. `nwtsty_F.jwpub`) pour que les références (« Jean 17:17 ») reçoivent leurs identifiants de versets.
4. **⬇ Générer le .jwpub** télécharge le fichier.
5. **Ouvrir…** relit un `.jwpub` existant ; **Sauvegarder le projet** crée une archive de projet.

Les projets sont enregistrés dans le navigateur (IndexedDB).

## Limites
- Pas d'index de recherche plein texte (la publication s'ouvre, mais n'est pas trouvée par la recherche).
- Pas de vidéo, audio, textes du jour ni liens entre publications.
- Interface en français uniquement.

Format décrit dans [JWPUB_FORMAT.md](JWPUB_FORMAT.md). Bibliothèques : fflate, sql.js (dossier `vendor/`).
