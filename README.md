# Jad & Lily — invitation aux fiançailles

Site statique (HTML / CSS / JS, sans framework ni build) pour GitHub Pages.
Spec : https://claude.ai/artifact/Gd2kUqtx13jN7RHHJorkFU · Maquette : https://claude.ai/artifact/YR1DP8uWDEJXP3U8Tx7Rjs

```
index.html          la page (scène 360 × 720, mise à l'échelle avec zoom)
404.html            /invite/<slug> → /?g=<slug> (GitHub Pages)
css/style.css       couleurs figées (variables), keyframes de la maquette
js/app.js           états 0→4, poussière d'or, RSVP, musique  ← réglages en haut du fichier
js/i18n.js          textes EN / FR / AR
data/monogram-points.json
assets/             carte, sceaux, lin, musique
apps-script/Code.gs à coller dans le Google Sheet
```

## Réglages (en haut de `js/app.js`)

- `RSVP_URL` : URL `/exec` de l'Apps Script. Vide = les réponses sont seulement écrites dans la console.
- `EVENT_DATE` : cible du compte à rebours (vendredi 16 avril 2027 à 17h, heure de Paris).
  Lieu et adresse : `venue` et `addr` dans `js/i18n.js`, lien Google Maps dans `index.html` (`.c-addr` / `.g-addr`).

## Invités : aucune liste à gérer

Il suffit d'envoyer un lien avec le nom de l'invité (« Dear Sarah Khoury ») :

| Lien | Nom affiché | Clé dans le Sheet |
| --- | --- | --- |
| `https://<domaine>/?g=sarahKhoury` | Sarah Khoury | `sarah-khoury` |
| `https://<domaine>/?g=tom-and-emma` | Tom and Emma | `tom-and-emma` |
| `https://<domaine>/invite/Famille%20Haddad` | Famille Haddad | `famille-haddad` |

- Une majuscule au milieu du nom ajoute un espace (`sarahKhoury` → « Sarah Khoury »), et les tirets, `_` et `+` deviennent des espaces. La première lettre de chaque mot passe en majuscule.
- La ligne de l'invité est créée dans le Google Sheet **dès qu'il ouvre le lien** (réponse « Opened »),
  puis passe à « Yes » / « No » quand il répond. S'il change d'avis, même sur un autre téléphone,
  **la même ligne est mise à jour** (colonne « Changes » +1). Rouvrir le lien n'efface jamais une réponse.
- Sans `?g=` : page générique, avec un champ « Your name » au-dessus des boutons (la ligne est alors identifiée par le nom tapé).
- Attention : deux invités avec le même nom dans le lien partagent la même ligne → mettre un nom de famille ou une initiale (`?g=sarah-m`).

**Langue** : `?lang=fr|ar|en` dans le lien (pour forcer) → langue du navigateur / de l'appareil → anglais.

**Musique** : lecture tentée dès l'ouverture de la page. Si le navigateur la bloque (toujours sur iPhone, souvent ailleurs), elle démarre au premier toucher sur la page. Un bouton rond en bas à droite coupe ou remet le son.
Morceau : Haydn, Quatuor op. 64 n° 5 « L'Alouette », 1er mouvement, par le Musopen String Quartet (domaine public, via Wikimedia Commons). `assets/haydn-lark.ogg`, avec `assets/haydn-lark.mp3` pour les navigateurs qui ne lisent pas l'Ogg.

## Google Sheet (RSVP)

1. Créer un Google Sheet, puis Extensions › Apps Script, coller `apps-script/Code.gs`, enregistrer.
2. Déployer › Nouveau déploiement › Application Web ; exécuter en tant que « Moi » ; accès « Tout le monde ».
3. Copier l'URL `/exec` dans `RSVP_URL`.
4. Après chaque modification du script : Gérer les déploiements › modifier › nouvelle version.

## Tester en local (Laragon)

1. Ouvrir Laragon › **Démarrer tout** (Apache doit être vert).
2. Ouvrir **http://localhost/J%26L/?g=sarahKhoury** dans Chrome (`%26` = le `&` du nom du dossier).
   - Autres exemples : `http://localhost/J%26L/?g=sarahKhoury&lang=ar`, `http://localhost/J%26L/` (page générique).
3. Pour voir la version téléphone : F12 › icône téléphone (Ctrl+Shift+M) › iPhone 12 Pro.
4. Pour rejouer l'arrivée de l'invitation : F5. Pour effacer la réponse mémorisée : F12 › Application › Local storage › supprimer `jl-rsvp:…`.

Ne pas ouvrir `index.html` en double-cliquant dessus : le site charge des données et ne marche que via `http://`.
En local, la forme `/invite/<nom>` ne marche pas (c'est GitHub Pages qui la gère) : utiliser `?g=<nom>`.
Les réponses n'arrivent dans le Google Sheet que si `RSVP_URL` est rempli (ça marche aussi depuis localhost).

## Mise en ligne

Pousser sur `main`, puis Settings › Pages › Deploy from a branch › `main` / racine.
Domaine : le vérifier dans les paramètres du compte, le saisir dans Settings › Pages › Custom domain (GitHub crée `CNAME`),
puis DNS : 4 enregistrements A `@` → 185.199.108.153 / .109.153 / .110.153 / .111.153, CNAME `www` → `<utilisateur>.github.io`.
Cocher « Enforce HTTPS » une fois disponible.
