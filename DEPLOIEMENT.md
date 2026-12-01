# Déploiement (gratuit)

## État actuel

**Le jeu n'est pas encore en ligne.** L'environnement de développement n'a de compte chez aucun hébergeur : la mise en ligne demande une action de votre part (5 minutes, gratuit) — Netlify, Cloudflare Pages ou GitHub Pages. Tout le reste est prêt et vérifié : `npm run build` produit `dist/` (≈ 94 Mo, 7 160 fichiers en phase 3).

## Vérification des quotas

| Hébergeur gratuit | Limite | GTM phase 1 |
| --- | --- | --- |
| Cloudflare Pages | 20 000 fichiers, 25 Mio par fichier, bande passante non facturée | 7 160 fichiers, aucun > 25 Mio (le plus gros chunk : 72 Ko) ✅ |
| GitHub Pages | site ≤ 1 Go, ~100 Go/mois de bande passante (limite souple) | 94 Mo ✅ |

Avec la commune entière (phase 3), on reste sous la limite de 20 000 fichiers de Cloudflare Pages ; une emprise plus large demanderait de regrouper les chunks par paquets.

## Option N — Netlify

Configuration fournie : `netlify.toml` (build `npm run build`, dossier publié `dist`, Node 22, en-têtes de cache). Quotas Netlify gratuits : 7 160 fichiers et ≈ 95 Mo, aucun fichier > 3 Mo, bien sous les limites.

**N1. Glisser-déposer (le plus simple, aucun outil)** : décompressez `GTM-netlify-dist.zip`, ouvrez app.netlify.com/drop et déposez le dossier `dist` obtenu (le dossier, pas l'archive). Le site est en ligne en une à deux minutes ; pour mettre à jour, redéposez un nouveau `dist` dans « Deploys » du même site.

**N2. Depuis GitHub (mises à jour automatiques)** : Netlify → Add new site → Import an existing project → GitHub → dépôt `GTM`, branche `claude/gtm-marseille-game-8y09w5` (ou votre branche principale après fusion). Netlify lit `netlify.toml` : rien d'autre à régler.

**N3. En ligne de commande** : `npm install`, `npm run build`, puis `npx netlify-cli deploy --prod --dir=dist` (connexion à votre compte demandée au premier lancement).

Après publication, le jeu se lance à l'adresse fournie par Netlify ; le premier chargement télécharge ≈ 5 à 15 Mo selon la zone, le reste arrive au fil des déplacements.

## Option A — Cloudflare Pages

1. Créez un compte gratuit sur dash.cloudflare.com → Workers & Pages → Créer → Pages → « Connecter à Git ».
2. Choisissez le dépôt `GTM`, branche de production au choix.
3. Commande de build : `npm run build` ; dossier de sortie : `dist`.

Ou, en ligne de commande : `npx wrangler pages deploy dist --project-name=gtm-marseille` (configuration dans `wrangler.toml`), ou le workflow `.github/workflows/deploy-cloudflare.yml` après avoir ajouté les secrets `CLOUDFLARE_API_TOKEN` et `CLOUDFLARE_ACCOUNT_ID`.

## Option B — GitHub Pages

Settings → Pages → Source : « GitHub Actions », puis lancez le workflow « Déploiement GitHub Pages » (onglet Actions). Le jeu utilise des chemins relatifs (`base: './'`) et fonctionne dans un sous-dossier. Sur un dépôt privé, GitHub Pages peut nécessiter une offre payante : préférez alors Cloudflare Pages.

## Intégration continue

`.github/workflows/ci.yml` exécute les tests, le build et vérifie les limites de Cloudflare Pages à chaque push.
