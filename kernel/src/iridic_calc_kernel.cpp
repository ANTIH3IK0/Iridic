#include "../include/iridic_calc.hpp"
#include <cmath>
#include <algorithm>

#if defined(__wasm_simd128__)
#include <wasm_simd128.h>
#endif

namespace iridic {

// Exact Signed Distance Field (SDF) evaluation for a rounded rectangle
static inline bool sdf_rounded_box_contains(
    float px, float py,
    float bx, float by, float bw, float bh,
    float radius
) noexcept {
    const float hw = bw * 0.5f;
    const float hh = bh * 0.5f;
    const float r  = std::min(radius, std::min(hw, hh));

    const float dx = std::fabs(px - (bx + hw)) - (hw - r);
    const float dy = std::fabs(py - (by + hh)) - (hh - r);

    const float ox = (dx > 0.0f) ? dx : 0.0f;
    const float oy = (dy > 0.0f) ? dy : 0.0f;
    const float outside_dist = std::sqrt(ox * ox + oy * oy);
    const float inside_dist  = std::min(std::max(dx, dy), 0.0f);

    return (outside_dist + inside_dist - r) <= 0.0f;
}

// 1. O(N) Topological Flat DOD Constraint & Flex-Row/Column Solver
void solve_dod_layout(SceneSoA& scene) noexcept {
    const uint32_t count = scene.active_count;
    if (count == 0) [[unlikely]] return;

    float* __restrict__ target_x       = scene.target_x;
    float* __restrict__ target_y       = scene.target_y;
    float* __restrict__ pos_x          = scene.pos_x;
    float* __restrict__ pos_y          = scene.pos_y;
    float* __restrict__ width          = scene.width;
    float* __restrict__ height         = scene.height;
    const uint32_t* __restrict__ parent= scene.parent_id;
    const uint32_t* __restrict__ anchor= scene.anchor_flags;
    const float* __restrict__ off_x    = scene.offset_x;
    const float* __restrict__ off_y    = scene.offset_y;
    const float* __restrict__ gap      = scene.flex_gap;
    float* __restrict__ cursor         = scene.flex_cursor;
    uint32_t* __restrict__ flags       = scene.flags;

    constexpr uint32_t FLAG_LAYOUT_VISITED = 0x80000000u;

    // Reset flex cursors and visited markers
    for (uint32_t i = 0; i < count; ++i) {
        cursor[i] = 0.0f;
        flags[i] &= ~FLAG_LAYOUT_VISITED;
    }

    // Resolve any node in topological parent-first order (works even when child.id < parent.id)
    auto resolve_node = [&](auto& self, uint32_t i) -> void {
        if (flags[i] & FLAG_LAYOUT_VISITED) return;
        flags[i] |= FLAG_LAYOUT_VISITED;

        const uint32_t af  = anchor[i];
        const uint32_t pid = parent[i];

        float p_x = 0.0f;
        float p_y = 0.0f;
        float p_w = scene.viewport_w;
        float p_h = scene.viewport_h;
        uint32_t p_anchor = ANCHOR_NONE;

        if (pid != INVALID_NODE && pid < count && pid != i) {
            if ((flags[pid] & FLAG_LAYOUT_VISITED) == 0) {
                self(self, pid);
            }
            p_x = target_x[pid];
            p_y = target_y[pid];
            p_w = width[pid];
            p_h = height[pid];
            p_anchor = anchor[pid];
        }

        float nx = p_x + off_x[i];
        float ny = p_y + off_y[i];
        float nw = width[i];
        float nh = height[i];

        const bool parent_is_flex =
            (pid != INVALID_NODE && pid < count && pid != i) &&
            ((p_anchor & (LAYOUT_FLEX_ROW | LAYOUT_FLEX_COL)) != 0);

        if (parent_is_flex) {
            if (p_anchor & LAYOUT_FLEX_ROW) {
                nx = p_x + off_x[i] + cursor[pid];
                cursor[pid] += nw + gap[pid];

                // Cross-axis vertical constraints inside Flex Row
                if ((af & ANCHOR_TOP) && (af & ANCHOR_BOTTOM)) {
                    ny = p_y + off_y[i];
                    nh = std::max(0.0f, p_h - (off_y[i] * 2.0f));
                } else if (af & ANCHOR_BOTTOM) {
                    ny = (p_y + p_h) - nh - off_y[i];
                } else if (af & ANCHOR_CENTER_Y) {
                    ny = p_y + (p_h - nh) * 0.5f + off_y[i];
                } else {
                    ny = p_y + off_y[i];
                }
            } else {
                ny = p_y + off_y[i] + cursor[pid];
                cursor[pid] += nh + gap[pid];

                // Cross-axis horizontal constraints inside Flex Column
                if ((af & ANCHOR_LEFT) && (af & ANCHOR_RIGHT)) {
                    nx = p_x + off_x[i];
                    nw = std::max(0.0f, p_w - (off_x[i] * 2.0f));
                } else if (af & ANCHOR_RIGHT) {
                    nx = (p_x + p_w) - nw - off_x[i];
                } else if (af & ANCHOR_CENTER_X) {
                    nx = p_x + (p_w - nw) * 0.5f + off_x[i];
                } else {
                    nx = p_x + off_x[i];
                }
            }
        } else if (af != ANCHOR_NONE) {
            // Horizontal constraints & stretching
            if ((af & ANCHOR_LEFT) && (af & ANCHOR_RIGHT)) {
                nx = p_x + off_x[i];
                nw = std::max(0.0f, p_w - (off_x[i] * 2.0f));
            } else if (af & ANCHOR_LEFT) {
                nx = p_x + off_x[i];
            } else if (af & ANCHOR_RIGHT) {
                nx = (p_x + p_w) - nw - off_x[i];
            } else if (af & ANCHOR_CENTER_X) {
                nx = p_x + (p_w - nw) * 0.5f + off_x[i];
            }

            // Vertical constraints & stretching
            if ((af & ANCHOR_TOP) && (af & ANCHOR_BOTTOM)) {
                ny = p_y + off_y[i];
                nh = std::max(0.0f, p_h - (off_y[i] * 2.0f));
            } else if (af & ANCHOR_TOP) {
                ny = p_y + off_y[i];
            } else if (af & ANCHOR_BOTTOM) {
                ny = (p_y + p_h) - nh - off_y[i];
            } else if (af & ANCHOR_CENTER_Y) {
                ny = p_y + (p_h - nh) * 0.5f + off_y[i];
            }
        }

        width[i]  = nw;
        height[i] = nh;

        if (flags[i] & FLAG_SPRING_ACTIVE) {
            target_x[i] = nx;
            target_y[i] = ny;
        } else {
            target_x[i] = nx;
            target_y[i] = ny;
            pos_x[i]    = nx;
            pos_y[i]    = ny;
        }
    };

    for (uint32_t i = 0; i < count; ++i) {
        resolve_node(resolve_node, i);
    }

    for (uint32_t i = 0; i < count; ++i) {
        flags[i] &= ~FLAG_LAYOUT_VISITED;
    }
}

// 2. 4-Wide SIMD AABB + SDF Rounded-Corner Spatial Hit-Test (Back-to-Front Z-Order)
uint32_t simd_hit_test_point(const SceneSoA& scene, float px, float py) noexcept {
    const uint32_t count = scene.active_count;
    if (count == 0) [[unlikely]] return INVALID_NODE;

    const float* __restrict__ x      = scene.pos_x;
    const float* __restrict__ y      = scene.pos_y;
    const float* __restrict__ w      = scene.width;
    const float* __restrict__ h      = scene.height;
    const float* __restrict__ rad    = scene.corner_radius;
    const uint32_t* __restrict__ flags = scene.flags;

    const uint32_t req_mask = FLAG_VISIBLE | FLAG_INTERACTIVE;

#if defined(__wasm_simd128__)
    const v128_t v_px  = wasm_f32x4_splat(px);
    const v128_t v_py  = wasm_f32x4_splat(py);
    const v128_t v_req = wasm_i32x4_splat(req_mask);

    int32_t i = static_cast<int32_t>(count) - 4;
    for (; i >= 0; i -= 4) {
        v128_t vf = wasm_v128_load(&flags[i]);
        v128_t eligible = wasm_i32x4_eq(wasm_v128_and(vf, v_req), v_req);
        if (!wasm_v128_any_true(eligible)) continue;

        v128_t vx0 = wasm_v128_load(&x[i]);
        v128_t vy0 = wasm_v128_load(&y[i]);
        v128_t vx1 = wasm_f32x4_add(vx0, wasm_v128_load(&w[i]));
        v128_t vy1 = wasm_f32x4_add(vy0, wasm_v128_load(&h[i]));

        v128_t hit_x = wasm_v128_and(wasm_f32x4_ge(v_px, vx0), wasm_f32x4_le(v_px, vx1));
        v128_t hit_y = wasm_v128_and(wasm_f32x4_ge(v_py, vy0), wasm_f32x4_le(v_py, vy1));
        v128_t hits  = wasm_v128_and(eligible, wasm_v128_and(hit_x, hit_y));

        int32_t bitmask = wasm_i32x4_bitmask(hits);
        if (bitmask != 0) {
            for (int lane = 3; lane >= 0; --lane) {
                if (bitmask & (1 << lane)) {
                    const uint32_t idx = static_cast<uint32_t>(i + lane);
                    if (sdf_rounded_box_contains(px, py, x[idx], y[idx], w[idx], h[idx], rad[idx])) {
                        return idx;
                    }
                }
            }
        }
    }

    for (int32_t tail = i + 3; tail >= 0; --tail) {
        const uint32_t idx = static_cast<uint32_t>(tail);
        if ((flags[idx] & req_mask) == req_mask) {
            if (px >= x[idx] && px <= x[idx] + w[idx] &&
                py >= y[idx] && py <= y[idx] + h[idx]) {
                if (sdf_rounded_box_contains(px, py, x[idx], y[idx], w[idx], h[idx], rad[idx])) {
                    return idx;
                }
            }
        }
    }
#else
    for (int32_t idx = static_cast<int32_t>(count) - 1; idx >= 0; --idx) {
        if ((flags[idx] & req_mask) == req_mask) {
            if (px >= x[idx] && px <= x[idx] + w[idx] &&
                py >= y[idx] && py <= y[idx] + h[idx]) {
                if (sdf_rounded_box_contains(px, py, x[idx], y[idx], w[idx], h[idx], rad[idx])) {
                    return static_cast<uint32_t>(idx);
                }
            }
        }
    }
#endif

    return INVALID_NODE;
}

// 3. Viewport Frustum Culling & Draw-List Stream Compaction
uint32_t compact_visible_instances(SceneSoA& scene) noexcept {
    const uint32_t count = scene.active_count;
    const float vw = scene.viewport_w;
    const float vh = scene.viewport_h;

    const float* __restrict__ x      = scene.pos_x;
    const float* __restrict__ y      = scene.pos_y;
    const float* __restrict__ w      = scene.width;
    const float* __restrict__ h      = scene.height;
    const float* __restrict__ rad    = scene.corner_radius;
    const float* __restrict__ blur   = scene.blur_strength;
    const uint32_t* __restrict__ rgba= scene.rgba;
    const uint32_t* __restrict__ flags=scene.flags;
    GPUInstance* __restrict__ out    = scene.gpu_instances;

    uint32_t write_idx = 0;

    for (uint32_t i = 0; i < count; ++i) {
        const uint32_t f = flags[i];
        if (!(f & FLAG_VISIBLE)) continue;

        const float nx = x[i];
        const float ny = y[i];
        const float nw = w[i];
        const float nh = h[i];

        if (nx + nw < 0.0f || nx > vw || ny + nh < 0.0f || ny > vh) {
            continue;
        }

        GPUInstance& inst = out[write_idx++];
        inst.x = nx;
        inst.y = ny;
        inst.w = nw;
        inst.h = nh;
        inst.corner_radius = rad[i];
        inst.blur_strength = blur[i];
        inst.rgba  = rgba[i];
        inst.flags = f;
    }

    scene.visible_instance_count = write_idx;
    return write_idx;
}

} // namespace iridic