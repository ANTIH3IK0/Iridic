#include "../include/iridic_types.hpp"
#include "../include/iridic_arena.hpp"
#include "../include/iridic_calc.hpp"

#ifdef __EMSCRIPTEN__
#include <emscripten/emscripten.h>
#define IRIDIC_EXPORT extern "C" EMSCRIPTEN_KEEPALIVE
#elif defined(_WIN32)
#define IRIDIC_EXPORT extern "C" __declspec(dllexport)
#else
#define IRIDIC_EXPORT extern "C" __attribute__((visibility("default")))
#endif

namespace iridic {

void solve_cpu_simd_step(SceneSoA& scene, float dt) noexcept;

#ifdef IRIDIC_HAS_CUDA
extern "C" void launch_cuda_ui_step(SceneSoA* scene, float dt);
#endif

namespace {
  // 112 MB deterministic static memory arena (zero runtime malloc/free)
  constexpr size_t STATIC_HEAP_BYTES = 112 * 1024 * 1024;
  alignas(64) uint8_t g_static_memory[STATIC_HEAP_BYTES];

  LinearArena g_arena;
  SceneSoA g_scene{};
  MemoryMapDescriptor g_mem_map{};
  BackendMode g_backend = BackendMode::CPU_SIMD;
  bool g_initialized = false;
}

} // namespace iridic

using namespace iridic;

IRIDIC_EXPORT uint8_t iridic_init(uint32_t max_nodes, uint8_t requested_backend, float viewport_w, float viewport_h) {
  g_arena.init(g_static_memory, STATIC_HEAP_BYTES);

  g_scene.capacity = max_nodes;
  g_scene.active_count = 0;
  g_scene.visible_instance_count = 0;
  g_scene.viewport_w = viewport_w;
  g_scene.viewport_h = viewport_h;

  g_scene.pos_x         = g_arena.alloc_aligned<float>(max_nodes);
  g_scene.pos_y         = g_arena.alloc_aligned<float>(max_nodes);
  g_scene.width         = g_arena.alloc_aligned<float>(max_nodes);
  g_scene.height        = g_arena.alloc_aligned<float>(max_nodes);
  g_scene.target_x      = g_arena.alloc_aligned<float>(max_nodes);
  g_scene.target_y      = g_arena.alloc_aligned<float>(max_nodes);
  g_scene.vel_x         = g_arena.alloc_aligned<float>(max_nodes);
  g_scene.vel_y         = g_arena.alloc_aligned<float>(max_nodes);
  g_scene.stiffness     = g_arena.alloc_aligned<float>(max_nodes);
  g_scene.damping       = g_arena.alloc_aligned<float>(max_nodes);
  g_scene.parent_id     = g_arena.alloc_aligned<uint32_t>(max_nodes);
  g_scene.anchor_flags  = g_arena.alloc_aligned<uint32_t>(max_nodes);
  g_scene.offset_x      = g_arena.alloc_aligned<float>(max_nodes);
  g_scene.offset_y      = g_arena.alloc_aligned<float>(max_nodes);
  g_scene.flex_gap      = g_arena.alloc_aligned<float>(max_nodes);
  g_scene.flex_cursor   = g_arena.alloc_aligned<float>(max_nodes);
  g_scene.corner_radius = g_arena.alloc_aligned<float>(max_nodes);
  g_scene.blur_strength = g_arena.alloc_aligned<float>(max_nodes);
  g_scene.rgba          = g_arena.alloc_aligned<uint32_t>(max_nodes);
  g_scene.flags         = g_arena.alloc_aligned<uint32_t>(max_nodes);
  g_scene.gpu_instances = g_arena.alloc_aligned<GPUInstance>(max_nodes);

  if (!g_scene.gpu_instances) return 0;

  BackendMode mode = static_cast<BackendMode>(requested_backend);
  if (mode == BackendMode::AUTO) {
#ifdef IRIDIC_HAS_CUDA
    g_backend = BackendMode::GPU_CUDA_PTX;
#else
    g_backend = BackendMode::CPU_SIMD;
#endif
  } else {
    g_backend = mode;
  }

  g_mem_map.pos_x_ptr         = reinterpret_cast<uintptr_t>(g_scene.pos_x);
  g_mem_map.pos_y_ptr         = reinterpret_cast<uintptr_t>(g_scene.pos_y);
  g_mem_map.width_ptr         = reinterpret_cast<uintptr_t>(g_scene.width);
  g_mem_map.height_ptr        = reinterpret_cast<uintptr_t>(g_scene.height);
  g_mem_map.target_x_ptr      = reinterpret_cast<uintptr_t>(g_scene.target_x);
  g_mem_map.target_y_ptr      = reinterpret_cast<uintptr_t>(g_scene.target_y);
  g_mem_map.vel_x_ptr         = reinterpret_cast<uintptr_t>(g_scene.vel_x);
  g_mem_map.vel_y_ptr         = reinterpret_cast<uintptr_t>(g_scene.vel_y);
  g_mem_map.stiffness_ptr     = reinterpret_cast<uintptr_t>(g_scene.stiffness);
  g_mem_map.damping_ptr       = reinterpret_cast<uintptr_t>(g_scene.damping);
  g_mem_map.parent_id_ptr     = reinterpret_cast<uintptr_t>(g_scene.parent_id);
  g_mem_map.anchor_flags_ptr  = reinterpret_cast<uintptr_t>(g_scene.anchor_flags);
  g_mem_map.offset_x_ptr      = reinterpret_cast<uintptr_t>(g_scene.offset_x);
  g_mem_map.offset_y_ptr      = reinterpret_cast<uintptr_t>(g_scene.offset_y);
  g_mem_map.flex_gap_ptr      = reinterpret_cast<uintptr_t>(g_scene.flex_gap);
  g_mem_map.corner_radius_ptr = reinterpret_cast<uintptr_t>(g_scene.corner_radius);
  g_mem_map.blur_strength_ptr = reinterpret_cast<uintptr_t>(g_scene.blur_strength);
  g_mem_map.rgba_ptr          = reinterpret_cast<uintptr_t>(g_scene.rgba);
  g_mem_map.flags_ptr         = reinterpret_cast<uintptr_t>(g_scene.flags);
  g_mem_map.gpu_instances_ptr = reinterpret_cast<uintptr_t>(g_scene.gpu_instances);
  g_mem_map.capacity          = max_nodes;
  g_mem_map.active_backend    = static_cast<uint8_t>(g_backend);

  g_initialized = true;
  return static_cast<uint8_t>(g_backend);
}

IRIDIC_EXPORT void iridic_set_backend(uint8_t backend_mode) {
  g_backend = static_cast<BackendMode>(backend_mode);
  g_mem_map.active_backend = backend_mode;
}

IRIDIC_EXPORT void iridic_set_viewport(float w, float h) {
  g_scene.viewport_w = w;
  g_scene.viewport_h = h;
}

IRIDIC_EXPORT void iridic_resize(float w, float h) {
  iridic_set_viewport(w, h);
}

IRIDIC_EXPORT uintptr_t iridic_get_memory_map() {
  return reinterpret_cast<uintptr_t>(&g_mem_map);
}

IRIDIC_EXPORT uint32_t iridic_spawn_node(
  uint32_t parent_id, uint32_t anchor_flags,
  float x, float y, float w, float h,
  float radius, float blur, uint32_t rgba, uint32_t flags
) {
  if (!g_initialized || g_scene.active_count >= g_scene.capacity) {
    return INVALID_NODE;
  }

  const uint32_t id = g_scene.active_count++;
  g_scene.parent_id[id]     = parent_id;
  g_scene.anchor_flags[id]  = anchor_flags;
  g_scene.offset_x[id]      = x;
  g_scene.offset_y[id]      = y;
  g_scene.flex_gap[id]      = 0.0f;
  g_scene.pos_x[id]         = x;
  g_scene.pos_y[id]         = y;
  g_scene.target_x[id]      = x;
  g_scene.target_y[id]      = y;
  g_scene.width[id]         = w;
  g_scene.height[id]        = h;
  g_scene.vel_x[id]         = 0.0f;
  g_scene.vel_y[id]         = 0.0f;
  g_scene.stiffness[id]     = 220.0f;
  g_scene.damping[id]       = 20.0f;
  g_scene.corner_radius[id] = radius;
  g_scene.blur_strength[id] = blur;
  g_scene.rgba[id]          = rgba;
  g_scene.flags[id]         = flags | FLAG_VISIBLE | FLAG_DIRTY;

  return id;
}

IRIDIC_EXPORT void iridic_set_node_transform(uint32_t id, float x, float y, float w, float h) {
  if (id >= g_scene.active_count) return;
  g_scene.offset_x[id] = x;
  g_scene.offset_y[id] = y;
  g_scene.pos_x[id]    = x;
  g_scene.pos_y[id]    = y;
  g_scene.target_x[id] = x;
  g_scene.target_y[id] = y;
  g_scene.width[id]    = w;
  g_scene.height[id]   = h;
  g_scene.flags[id]   |= FLAG_DIRTY;
}

IRIDIC_EXPORT void iridic_set_node_target(uint32_t id, float tx, float ty) {
  if (id >= g_scene.active_count) return;
  g_scene.target_x[id] = tx;
  g_scene.target_y[id] = ty;
  g_scene.flags[id]   |= (FLAG_SPRING_ACTIVE | FLAG_DIRTY);
}

IRIDIC_EXPORT void iridic_set_node_layout(uint32_t id, uint32_t anchor_flags, float off_x, float off_y, float flex_gap) {
  if (id >= g_scene.active_count) return;
  g_scene.anchor_flags[id] = anchor_flags;
  g_scene.offset_x[id]     = off_x;
  g_scene.offset_y[id]     = off_y;
  g_scene.flex_gap[id]     = flex_gap;
  g_scene.flags[id]       |= FLAG_LAYOUT_DIRTY;
}

IRIDIC_EXPORT void iridic_set_node_spring(uint32_t id, float stiffness, float damping) {
  if (id >= g_scene.active_count) return;
  g_scene.stiffness[id] = stiffness;
  g_scene.damping[id]   = damping;
}

IRIDIC_EXPORT void iridic_set_node_style(uint32_t id, float radius, float blur, uint32_t rgba, uint32_t flags) {
  if (id >= g_scene.active_count) return;
  g_scene.corner_radius[id] = radius;
  g_scene.blur_strength[id] = blur;
  g_scene.rgba[id]          = rgba;
  g_scene.flags[id]         = flags | FLAG_DIRTY;
}

IRIDIC_EXPORT void iridic_solve_layout() {
  if (!g_initialized) return;
  solve_dod_layout(g_scene);
}

IRIDIC_EXPORT uint32_t iridic_hit_test(float px, float py) {
  if (!g_initialized) return INVALID_NODE;
  return simd_hit_test_point(g_scene, px, py);
}

IRIDIC_EXPORT uint32_t iridic_compact_visible() {
  if (!g_initialized) return 0;
  return compact_visible_instances(g_scene);
}

IRIDIC_EXPORT uint32_t iridic_pack_gpu_instances(uintptr_t out_ptr) {
  if (!g_initialized) return 0;
  const uint32_t count = compact_visible_instances(g_scene);
  if (out_ptr != 0 && count > 0) {
    std::memcpy(reinterpret_cast<void*>(out_ptr), g_scene.gpu_instances, sizeof(GPUInstance) * count);
  }
  return count;
}

IRIDIC_EXPORT void iridic_tick(float dt) {
  if (!g_initialized || g_scene.active_count == 0) return;

  switch (g_backend) {
    case BackendMode::CPU_SIMD:
      solve_cpu_simd_step(g_scene, dt);
      break;
    case BackendMode::GPU_WEBGPU:
      break;
    case BackendMode::GPU_CUDA_PTX:
#ifdef IRIDIC_HAS_CUDA
      launch_cuda_ui_step(&g_scene, dt);
#else
      solve_cpu_simd_step(g_scene, dt);
#endif
      break;
    default:
      break;
  }
}

IRIDIC_EXPORT void iridic_step_physics(float dt) {
  iridic_tick(dt);
}

IRIDIC_EXPORT uint32_t iridic_get_active_count() {
  return g_scene.active_count;
}

IRIDIC_EXPORT uint32_t iridic_get_node_count() {
  return g_scene.active_count;
}

IRIDIC_EXPORT uint32_t iridic_get_max_nodes() {
  return g_scene.capacity;
}

IRIDIC_EXPORT uint32_t iridic_get_visible_count() {
  return g_scene.visible_instance_count;
}

IRIDIC_EXPORT uint32_t iridic_get_arena_bytes_used() {
  return static_cast<uint32_t>(g_arena.bytes_used());
}