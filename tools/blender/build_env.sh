#!/usr/bin/env bash
# Rebuild the environment GLBs from scratch (fetches the pinned CC0 sources on first run).
#   BLENDER=/path/to/blender tools/blender/build_env.sh
# Blender 4.5 LTS, Cycles CPU. Not part of npm build or CI.
set -euo pipefail
cd "$(dirname "$0")/../.."
BLENDER="${BLENDER:-/c/Users/Student/Tools/blender-4.5.17-windows-x64/blender.exe}"
run() { "$BLENDER" -b -t 4 --factory-startup --python-exit-code 1 --python "$@"; }

# Cave first (it is also the landing hero). Pass scene names to build a subset; delete out/vista.exr after valley edits.
mkdir -p tools/blender/out
scenes="${*:-cave valley gallery props workshop chamber horizon finale}"
[[ "$scenes" != *cave* ]] || [ -f tools/blender/out/vista.exr ] || run tools/blender/env_valley.py -- --width 1920 --samples 80 --views vista | grep -a "^RENDER"

for scene in $scenes; do
  mkdir -p public/models/env
  run tools/blender/env_export.py -- "$scene" > "tools/blender/out/$scene.log" 2>&1 || { tail -30 "tools/blender/out/$scene.log"; exit 1; }
  grep -a "^ENV" "tools/blender/out/$scene.log"
  # --prune false keeps the named empties; palette/join would rename materials. --instance is essential:
  # without it each tuft and tree is its own node and draw call.
  npx -y @gltf-transform/cli@4.5.1 optimize "tools/blender/out/$scene.raw.glb" "public/models/env/$scene.glb" \
    --compress meshopt --texture-compress webp --simplify false \
    --prune false --palette false --flatten false --join false --instance true --instance-min 2
  ls -l "public/models/env/$scene.glb"
done
