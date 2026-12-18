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
  local input="$1" name="$2" compress="$3"
  npx gltf-transform optimize "$input" "public/models/$name.glb" \
    --compress "$compress" \
    --flatten false --join false --instance false --palette false --simplify false \
    --texture-compress webp --texture-size 1024
}

# The avatar first gets the Mixamo clips in models-src/clips/ retargeted onto it.
node scripts/build-avatar-clips.mjs
optimize models-src/build/avatar.glb avatar meshopt
optimize models-src/nblocks.glb nblocks draco
optimize models-src/northwhistle.glb northwhistle draco

ls -la public/models
