#!/usr/bin/env bash
# Builds the web-ready 3D models in public/models/ from the source files in models-src/.
#
# Scene-graph rewrites (flatten/join/instance/palette) and mesh simplification are
# disabled on purpose: the scene code looks up nodes and bones by name.
# Compression is picked per model: Meshopt also compresses animation (avatar),
# Draco is much smaller for the static product models.
set -euo pipefail
cd "$(dirname "$0")/.."

optimize() {
  local name="$1" compress="$2"
  npx gltf-transform optimize "models-src/$name.glb" "public/models/$name.glb" \
    --compress "$compress" \
    --flatten false --join false --instance false --palette false --simplify false \
    --texture-compress webp --texture-size 1024
}

optimize avatar meshopt
optimize nblocks draco
optimize northwhistle draco

ls -la public/models
