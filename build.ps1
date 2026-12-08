$ErrorActionPreference = "Stop"

Write-Host "=== [1/2] Building Iridic C++/WASM Kernel ===" -ForegroundColor Cyan

$msysBin = "C:\msys64\ucrt64\bin"
if ((Test-Path $msysBin) -and ($env:PATH -notlike "*$msysBin*")) {
    $env:PATH = "$msysBin;$env:PATH"
    Write-Host "[INFO] Added MSYS2 UCRT64 to PATH: $msysBin"
}

$emcc = Get-Command emcc.bat -ErrorAction SilentlyContinue
if (-not $emcc) { $emcc = Get-Command emcc -ErrorAction SilentlyContinue }
if (-not $emcc) {
    throw "emcc not found. Install Emscripten (e.g. pacman -S mingw-w64-ucrt-x86_64-emscripten) and add it to PATH."
}

New-Item -ItemType Directory -Force -Path "dist" | Out-Null

$cppSources = @(Get-ChildItem -Path "kernel\src" -Filter "*.cpp" | ForEach-Object { $_.FullName })
if ($cppSources.Count -eq 0) {
    throw "No .cpp files found in kernel\src\"
}

$exportedFuncs = '["_iridic_init","_iridic_set_backend","_iridic_set_viewport","_iridic_resize","_iridic_get_memory_map","_iridic_get_node_count","_iridic_get_active_count","_iridic_get_max_nodes","_iridic_get_visible_count","_iridic_get_arena_bytes_used","_iridic_spawn_node","_iridic_set_node_transform","_iridic_set_node_layout","_iridic_set_node_target","_iridic_set_node_spring","_iridic_set_node_style","_iridic_solve_layout","_iridic_step_physics","_iridic_tick","_iridic_hit_test","_iridic_compact_visible","_iridic_pack_gpu_instances","_malloc","_free"]'

$emccArgs = @(
    "-std=c++20",
    "-O3",
    "-msimd128",
    "-Ikernel/include",
    "-sMODULARIZE=1",
    "-sEXPORT_ES6=1",
    "-sEXPORT_NAME=createIridicKernel",
    "-sENVIRONMENT=web,worker",
    "-sINITIAL_MEMORY=134217728",
    "-sALLOW_MEMORY_GROWTH=0",
    "-sEXPORTED_RUNTIME_METHODS=HEAPU8,wasmMemory",
    "-sEXPORTED_FUNCTIONS=$exportedFuncs"
) + $cppSources + @("-o", "dist/iridic_kernel.mjs")

& $emcc.Source @emccArgs
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "[OK] Built dist/iridic_kernel.mjs + dist/iridic_kernel.wasm" -ForegroundColor Green

Write-Host "=== [2/2] Compiling TypeScript Zero-Copy Bridge & WebGPU Pipeline ===" -ForegroundColor Cyan
npm run build:ts
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "[DONE] Full build succeeded." -ForegroundColor Green