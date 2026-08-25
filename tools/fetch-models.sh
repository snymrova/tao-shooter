#!/usr/bin/env bash
# Fetch the CC0 source models for the sprite bake (assets/models/ is
# gitignored — run this once, then bake with tools/bake.html).
# All models by Kay Lousberg (kaylousberg.itch.io), CC0 licensed:
#   - KayKit Character Pack: Adventurers 1.0  (player candidates)
#   - KayKit Character Pack: Skeletons 1.0    (enemies)
#   - KayKit Halloween Bits 1.0               (anchor dead trees)
set -euo pipefail
cd "$(dirname "$0")/../assets/models" 2>/dev/null || { mkdir -p "$(dirname "$0")/../assets/models"; cd "$(dirname "$0")/../assets/models"; }
ADV="https://raw.githubusercontent.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0/main/addons/kaykit_character_pack_adventures/Characters/gltf"
SKE="https://raw.githubusercontent.com/KayKit-Game-Assets/KayKit-Character-Pack-Skeletons-1.0/main/addons/kaykit_character_pack_skeletons/Characters/gltf"
DUN="https://raw.githubusercontent.com/KayKit-Game-Assets/KayKit-Dungeon-Remastered-1.0/main/addons/kaykit_dungeon_remastered/Assets/gltf"
curl -sfLO "$ADV/Mage.glb" &
curl -sfLO "$ADV/Knight.glb" &
curl -sfLO "$ADV/Barbarian.glb" &      # guardian boss
curl -sfLO "$ADV/Rogue_Hooded.glb" &   # spitter
curl -sfLO "$SKE/Skeleton_Minion.glb" &
curl -sfLO "$SKE/Skeleton_Warrior.glb" &
curl -sfLO "$SKE/Skeleton_Mage.glb" &
curl -sfLO "$SKE/Skeleton_Rogue.glb" &
HAL="https://raw.githubusercontent.com/KayKit-Game-Assets/KayKit-Halloween-Bits-1.0/main/addons/kaykit_halloween_bits/Assets/gltf"
for f in tree_dead_small tree_dead_medium tree_dead_large coffin bone_A; do
  curl -sfLO "$HAL/$f.gltf" & curl -sfLO "$HAL/$f.bin" &
done
curl -sfLO "$HAL/halloweenbits_texture.png" &
wait
ls -la
