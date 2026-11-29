#!/usr/bin/env bash
# Télécharge les sources des modèles 3D CC0 (hors dépôt) dans data_raw/assets_src.
# Quaternius : personnages modulaires et bateaux (dépôt miroir trebeljahr/quaternius-showcase, LICENSES.md : CC0)
# Quaternius : Universal Animation Library Standard (copie publique GitHub LFS, CC0)
# Kenney : Car Kit (copie publique kidscancode/3d_car_sphere, CC0 — kenney.nl)
set -euo pipefail
D="$(cd "$(dirname "$0")/../.." && pwd)/data_raw/assets_src"
mkdir -p "$D" && cd "$D"
clone() { [ -d "$2" ] || git clone -q --filter=blob:none --no-checkout --depth 1 "https://github.com/$1.git" "$2"; }
clone trebeljahr/quaternius-showcase qs
( cd qs && git checkout HEAD -- LICENSES.md public/glb/modular_men public/glb/modular_women public/glb/ships_pack )
clone kidscancode/3d_car_sphere kck
( cd kck && git checkout HEAD -- assets/kenney_car_kit )
[ -f UAL1_Standard.glb ] || curl -sSL -o UAL1_Standard.glb \
  "https://media.githubusercontent.com/media/aswinkumarks/IONFALL/HEAD/art/characters/ual/UAL1_Standard.glb"
echo "Sources prêtes dans $D"
