#pragma once
#include <cstdint>
#include <cstddef>

namespace iridic {

constexpr uint32_t INVALID_NODE = 0xFFFFFFFFu;

enum class BackendMode : uint8_t {
    AUTO         = 0,
    CPU_SIMD     = 1, // WASM 128-bit SIMD or Native UCRT64 AVX2/SSE
    GPU_WEBGPU   = 2, // Zero-copy linear heap -> WebGPU Compute/Render
    GPU_CUDA_PTX = 3  // Node.js Desktop native CUDA/PTX kernel
};

enum NodeFlags : uint32_t {
    FLAG_NONE          = 0,
    FLAG_VISIBLE       = 1u << 0,
    FLAG_DIRTY         = 1u << 1,
    FLAG_SPRING_ACTIVE = 1u << 2,
    FLAG_GLASS_BLUR    = 1u << 3,
    FLAG_SDF_SHADOW    = 1u << 4,
    FLAG_INTERACTIVE   = 1u << 5, // Eligible for SIMD/SDF pointer hit-testing
    FLAG_LAYOUT_DIRTY  = 1u << 6
};

enum AnchorFlags : uint32_t {
    ANCHOR_NONE     = 0,
    ANCHOR_LEFT     = 1u << 0,
    ANCHOR_RIGHT    = 1u << 1,
    ANCHOR_TOP      = 1u << 2,
    ANCHOR_BOTTOM   = 1u << 3,
    ANCHOR_CENTER_X = 1u << 4,
    ANCHOR_CENTER_Y = 1u << 5,
    LAYOUT_FLEX_ROW = 1u << 6,
    LAYOUT_FLEX_COL = 1u << 7
};

// Packed 32-byte GPU Instance payload (two 128-bit SIMD/float4 vectors)
struct alignas(32) GPUInstance {
    float x, y;           // 0..7   : Screen-space position
    float w, h;           // 8..15  : Dimensions
    float corner_radius;  // 16..19 : SDF rounded corner radius
    float blur_strength;  // 20..23 : Backdrop/shader effect intensity
    uint32_t rgba;        // 24..27 : Packed 8-bit RGBA color
    uint32_t flags;       // 28..31 : Effect & shader bitmask
};

// Pure Structure-of-Arrays (SoA) layout (pointee buffers are 64-byte aligned in LinearArena)
struct SceneSoA {
    uint32_t capacity;
    uint32_t active_count;
    uint32_t visible_instance_count;

    // Viewport dimensions for frustum culling & root layout anchoring
    float viewport_w;
    float viewport_h;

    // Current positions & dimensions
    float* pos_x;
    float* pos_y;
    float* width;
    float* height;

    // Target positions for spring animations
    float* target_x;
    float* target_y;

    // Velocities & spring physics constants
    float* vel_x;
    float* vel_y;
    float* stiffness;
    float* damping;

    // Flat DOD Layout & Constraint fields
    uint32_t* parent_id;
    uint32_t* anchor_flags;
    float* offset_x;     // Margin / local offset X
    float* offset_y;     // Margin / local offset Y
    float* flex_gap;     // Child spacing if container
    float* flex_cursor;  // Scratch accumulator for O(N) flex pass

    // Visual & shader properties
    float* corner_radius;
    float* blur_strength;
    uint32_t* rgba;
    uint32_t* flags;

    // Compacted output instance buffer mapped directly to GPU vertex/instance stage
    GPUInstance* gpu_instances;
};

// Exported descriptor so TS/JS/CUDA can map raw WASM/Native memory pointers directly
struct MemoryMapDescriptor {
    uintptr_t pos_x_ptr;
    uintptr_t pos_y_ptr;
    uintptr_t width_ptr;
    uintptr_t height_ptr;
    uintptr_t target_x_ptr;
    uintptr_t target_y_ptr;
    uintptr_t vel_x_ptr;
    uintptr_t vel_y_ptr;
    uintptr_t stiffness_ptr;
    uintptr_t damping_ptr;
    uintptr_t parent_id_ptr;
    uintptr_t anchor_flags_ptr;
    uintptr_t offset_x_ptr;
    uintptr_t offset_y_ptr;
    uintptr_t flex_gap_ptr;
    uintptr_t corner_radius_ptr;
    uintptr_t blur_strength_ptr;
    uintptr_t rgba_ptr;
    uintptr_t flags_ptr;
    uintptr_t gpu_instances_ptr;
    uint32_t capacity;
    uint8_t active_backend;
};

} // namespace iridic