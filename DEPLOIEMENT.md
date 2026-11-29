# Déploiement (gratuit)

## État actuel

**Le jeu n'est pas encore en ligne.** L'environnement de développement n'a ni compte Cloudflare ni droit d'administration sur le dépôt GitHub : la mise en ligne demande une action de votre part (5 minutes, gratuit). Tout le reste est prêt et vérifié : `npm run build` produit `dist/` (≈ 33 Mo, 366 fichiers).

## Vérification des quotas

| Hébergeur gratuit | Limite | GTM phase 1 |
| --- | --- | --- |
| Cloudflare Pages | 20 000 fichiers, 25 Mio par fichier, bande passante non facturée | 366 fichiers, plus gros fichier 2,2 Mo (Rapier) ✅ |
| GitHub Pages | site ≤ 1 Go, ~100 Go/mois de bande passante (limite souple) | 33 Mo ✅ |

La Marseille complète (phase 3) représenterait ≈ 7 000 chunks : toujours sous la limite de fichiers de Cloudflare Pages ; au-delà, regrouper les chunks par paquets (déjà prévu dans la feuille de route).

## Option A — Cloudflare Pages (recommandé)

1. Créez un compte gratuit sur dash.cloudflare.com → Workers & Pages → Créer → Pages → « Connecter à Git ».
2. Choisissez le dépôt `GTM`, branche de production au choix.
3. Commande de build : `npm run build` ; dossier de sortie : `dist`.

Ou, en ligne de commande : `npx wrangler pages deploy dist --project-name=gtm-marseille` (configuration dans `wrangler.toml`), ou le workflow `.github/workflows/deploy-cloudflare.yml` après avoir ajouté les secrets `CLOUDFLARE_API_TOKEN` et `CLOUDFLARE_ACCOUNT_ID`.

## Option B — GitHub Pages

Settings → Pages → Source : « GitHub Actions », puis lancez le workflow « Déploiement GitHub Pages » (onglet Actions). Le jeu utilise des chemins relatifs (`base: './'`) et fonctionne dans un sous-dossier. Sur un dépôt privé, GitHub Pages peut nécessiter une offre payante : préférez alors Cloudflare Pages.

## Intégration continue

`.github/workflows/ci.yml` exécute les tests, le build et vérifie les limites de Cloudflare Pages à chaque push.
