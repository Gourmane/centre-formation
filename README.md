# Forma — Centre de formation

Application en français pour consulter les formations, gérer les formateurs et les programmes, organiser les séances et suivre les apprenants. Le cahier des charges original se trouve dans `Web_Centre_de_Formation.html`.

## Installation sous Windows

Installer [Node.js 24 LTS](https://nodejs.org/) et [MongoDB Community Server](https://www.mongodb.com/try/download/community) avec le service Windows MongoDB. Ouvrir le dossier du projet dans VS Code, puis un terminal PowerShell.

```powershell
Get-Service MongoDB
npm.cmd ci
npm.cmd run seed
npm.cmd start
```

Si le service est arrêté, exécuter `Start-Service MongoDB` dans PowerShell en tant qu’administrateur. Ouvrir [Forma](http://127.0.0.1:3100). Arrêter le serveur avec Ctrl+C.

### Configuration

Les valeurs locales fonctionnent directement. Pour les modifier, copier `.env.example` dans `.env` avec `Copy-Item .env.example .env` si ce fichier est absent, puis ouvrir `.env` dans VS Code.

- `PORT` définit le port HTTP, 3100 par défaut.
- `MONGODB_URI` désigne la base, par défaut `mongodb://127.0.0.1:27017/centre_formation`. Pour Atlas, récupérer l’URI dans **Connect → Drivers**, renseigner les identifiants de l’utilisateur de la base et le nom de la base avant les options de l’URI. Autoriser l’adresse IP du poste dans Atlas. Exécuter ensuite `npm.cmd run seed` puis `npm.cmd start`.

Les sessions de connexion utilisent un jeton aléatoire par connexion, transmis par cookie HttpOnly. MongoDB conserve son empreinte pendant 24 heures. Les mots de passe sont hachés avec scrypt et un sel individuel.

## Démonstration locale

Mot de passe commun aux comptes fictifs **Demo2027!**.

| Rôle | Adresse |
| --- | --- |
| Administratrice | admin@centre.test |
| Formateurs validés | amine@centre.test, sara@centre.test, lina@centre.test |
| Formateur en attente | attente@centre.test |
| Apprenants | aya@centre.test, adam@centre.test |

Le script crée les comptes, domaines, modules, séances, inscriptions et QCM. Un deuxième lancement ordinaire conserve les données. Les dates sont calculées au premier lancement. Les horaires sont en UTC.

Une séance JavaScript à distance reste ouverte pendant trois heures. Pour en ajouter une nouvelle avec Amine, Aya et Adam, lancer `npm.cmd run seed -- --presence` dans un second terminal. Actualiser les deux tableaux de bord. Pour refaire toute la démonstration avec des comptes vierges, choisir un nouveau nom de base dans `.env` puis relancer les commandes d’initialisation et de démarrage.

## Structure et règles

- `public/` contient le HTML5, le CSS3 adaptatif et le JavaScript natif avec Fetch. La photo de classe vient du sujet. Les illustrations des formations ont été générées pour ce projet.
- `server.js` démarre Express et connecte MongoDB. `routes.js`, `middleware.js` et `controllers/` définissent l’API REST, les droits et les règles métier.
- `models.js` définit les modèles Mongoose. Les chapitres et éléments sont intégrés au module. La séance référence les éléments sélectionnés et contient les inscriptions, QCM, résultats, avis et contrôles de présence.
- `seed.js` initialise les exemples. `test/api.test.js` teste l’API.

Un module modifié repasse en attente. Ses séances disparaissent du catalogue jusqu’à validation. Les éléments déjà planifiés conservent leurs identifiants. La durée pédagogique additionne les éléments. La durée de séance correspond aux horaires.

Une mise à jour atomique réserve la place et empêche les doublons. Le QCM est accessible aux inscrits dès le début de la séance, avec une seule soumission. L’avis est possible après la fin pour les participants. En présentiel, le formateur marque la présence. À distance, une réponse à un contrôle suffit. Les navigateurs interrogent le serveur toutes les deux secondes. La fenêtre de réponse dure 30 secondes au maximum et se termine au plus tard à la fin de la séance.

## Tests

Avec MongoDB local démarré, lancer `npm.cmd test`. Les tests créent une base temporaire unique sur `127.0.0.1:27017` et la suppriment après les vérifications. Ils couvrent les droits, les validations, le catalogue, les inscriptions simultanées, les QCM, les présences, les avis et la reconnexion.

## Vidéo en binôme — 4 min 45 s

Préparer trois profils de navigateur distincts pour l’administratrice, Amine et Aya. Vérifier que la séance à distance est en cours.

1. **0:00–0:45** — En visiteur, chercher JavaScript, filtrer par mode, ouvrir le programme et choisir une séance à venir. Se connecter comme Aya et confirmer l’inscription.
2. **0:45–1:35** — Montrer les statistiques, valider Youssef, consulter les domaines et examiner le module « Créer un site responsive ». Vérifier les durées et valider le contenu.
3. **1:35–2:35** — Comme Amine, montrer les chapitres et le total de 3 h 10 de JavaScript. Planifier une séance du module validé avec une sélection d’éléments, un horaire, un tarif et des places. Montrer les inscrits.
4. **2:35–3:40** — Dans Présences, lancer le contrôle de la séance JavaScript en cours. Comme Aya, cliquer sur « Je suis présent ». Montrer les réponses, l’heure et les taux chez Amine.
5. **3:40–4:45** — Comme Aya, répondre au QCM et consulter le score. Dans Historique, évaluer la séance terminée. Montrer les résultats côté formateur.

Remise avant le 3 janvier 2027. [Formulaire de remise du professeur](https://forms.gle/zmuausyj97sK3NkM6).

<details>
<summary>Illustrations de public/cours.png — instruction utilisée avec ImageGen intégré</summary>

> Use case: stylized-concept. One wide 2:1 image sheet containing a perfectly aligned 2 by 2 grid of four equal rectangular premium 3D illustration course covers, edge-to-edge, absolutely no gaps, borders, margins, type or words. Each quadrant has its own distinct solid pastel background, with a single large, tactile, polished, chunky 3D object placed centrally in its quadrant, soft ambient occlusion and gentle studio light. Leave clearance above and below each object for wide crop. Top left: a floating tilted deep indigo browser window with white coding angle bracket symbols on a pastel lavender background, little blue and white accent blocks. Top right: an elegant 3D mint and teal bar chart with rising arrow on pale mint green. Bottom left: a cobalt and sky blue shield with a white padlock on pale sky blue. Bottom right: a bright tangerine and cream 3D megaphone on a pale peach background. Crisp stylized designer iconography, consistent perspective. No written text.

</details>
