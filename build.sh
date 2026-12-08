#!/usr/bin/env bash
set -euo pipefail

echo "=== [1/2] Building Iridic C++/WASM Kernel ==="
mkdir -p dist

EXPORTED_FUNCS="_iridic_init,_iridic_set_backend,_iridic_set_viewport,_iridic_resize,_iridic_get_memory_map,_iridic_get_node_count,_iridic_get_active_count,_iridic_get_max_nodes,_iridic_get_visible_count,_iridic_get_arena_bytes_used,_iridic_spawn_node,_iridic_set_node_transform,_iridic_set_node_layout,_iridic_set_node_target,_iridic_set_node_spring,_iridic_set_node_style,_iridic_solve_layout,_iridic_step_physics,_iridic_tick,_iridic_hit_test,_iridic_compact_visible,_iridic_pack_gpu_instances,_malloc,_free"

emcc -std=c++20 -O3 -msimd128 \
  -Ikernel/include \
  -sMODULARIZE=1 \
  -sEXPORT_ES6=1 \
  -sEXPORT_NAME=createIridicKernel \
  -sENVIRONMENT=web,worker \
  -sINITIAL_MEMORY=134217728 \
  -sALLOW_MEMORY_GROWTH=0 \
  -sEXPORTED_RUNTIME_METHODS=HEAPU8,wasmMemory \
  -sEXPORTED_FUNCTIONS="$EXPORTED_FUNCS" \
  kernel/src/*.cpp \
  -o dist/iridic_kernel.mjs

echo "[OK] Built dist/iridic_kernel.mjs + dist/iridic_kernel.wasm"

echo "=== [2/2] Compiling TypeScript Zero-Copy Bridge & WebGPU Pipeline ==="
npm run build:ts
echo "[DONE] Full build succeeded."