#include "../include/iridic_types.hpp"
#include <cmath>
#include <memory>

#if defined(__wasm_simd128__)
#include <wasm_simd128.h>
#endif

namespace iridic {

// Transposes 4 SoA nodes into 4 packed 32-byte GPUInstances purely in 128-bit registers
#if defined(__wasm_simd128__)
static inline void simd_pack_4_instances(
    v128_t vx, v128_t vy, v128_t vw, v128_t vh,
    v128_t vrad, v128_t vblur, v128_t vrgba, v128_t vflags,
    GPUInstance* __restrict__ dst
) noexcept {
    // Transpose [x, y, w, h] 4x4 matrix
    v128_t t0 = wasm_i32x4_shuffle(vx, vy, 0, 4, 1, 5); // [x0, y0, x1, y1]
    v128_t t1 = wasm_i32x4_shuffle(vw, vh, 0, 4, 1, 5); // [w0, h0, w1, h1]
    v128_t t2 = wasm_i32x4_shuffle(vx, vy, 2, 6, 3, 7); // [x2, y2, x3, y3]
    v128_t t3 = wasm_i32x4_shuffle(vw, vh, 2, 6, 3, 7); // [w2, h2, w3, h3]

    v128_t inst0_lo = wasm_i32x4_shuffle(t0, t1, 0, 1, 4, 5); // [x0, y0, w0, h0]
    v128_t inst1_lo = wasm_i32x4_shuffle(t0, t1, 2, 3, 6, 7); // [x1, y1, w1, h1]
    v128_t inst2_lo = wasm_i32x4_shuffle(t2, t3, 0, 1, 4, 5); // [x2, y2, w2, h2]
    v128_t inst3_lo = wasm_i32x4_shuffle(t2, t3, 2, 3, 6, 7); // [x3, y3, w3, h3]

    // Transpose [corner_radius, blur_strength, rgba, flags] 4x4 matrix
    v128_t u0 = wasm_i32x4_shuffle(vrad, vblur, 0, 4, 1, 5);
    v128_t u1 = wasm_i32x4_shuffle(vrgba, vflags, 0, 4, 1, 5);
    v128_t u2 = wasm_i32x4_shuffle(vrad, vblur, 2, 6, 3, 7);
    v128_t u3 = wasm_i32x4_shuffle(vrgba, vflags, 2, 6, 3, 7);

    v128_t inst0_hi = wasm_i32x4_shuffle(u0, u1, 0, 1, 4, 5);
    v128_t inst1_hi = wasm_i32x4_shuffle(u0, u1, 2, 3, 6, 7);
    v128_t inst2_hi = wasm_i32x4_shuffle(u2, u3, 0, 1, 4, 5);
    v128_t inst3_hi = wasm_i32x4_shuffle(u2, u3, 2, 3, 6, 7);

    // 8 sequential 128-bit stores -> 128 bytes written in a single cache-line burst
    v128_t* __restrict__ out = reinterpret_cast<v128_t*>(dst);
    wasm_v128_store(&out[0], inst0_lo);
    wasm_v128_store(&out[1], inst0_hi);
    wasm_v128_store(&out[2], inst1_lo);
    wasm_v128_store(&out[3], inst1_hi);
    wasm_v128_store(&out[4], inst2_lo);
    wasm_v128_store(&out[5], inst2_hi);
    wasm_v128_store(&out[6], inst3_lo);
    wasm_v128_store(&out[7], inst3_hi);
}
#endif

void solve_cpu_simd_step(SceneSoA& scene, float dt) noexcept {
    const uint32_t count = scene.active_count;
    if (count == 0) [[unlikely]] {
        scene.visible_instance_count = 0;
        return;
    }

    const float safe_dt = (dt > 0.033f) ? 0.033f : dt;

    float* __restrict__ pos_x          = std::assume_aligned<64>(scene.pos_x);
    float* __restrict__ pos_y          = std::assume_aligned<64>(scene.pos_y);
    const float* __restrict__ width    = std::assume_aligned<64>(scene.width);
    const float* __restrict__ height   = std::assume_aligned<64>(scene.height);
    const float* __restrict__ target_x = std::assume_aligned<64>(scene.target_x);
    const float* __restrict__ target_y = std::assume_aligned<64>(scene.target_y);
    float* __restrict__ vel_x          = std::assume_aligned<64>(scene.vel_x);
    float* __restrict__ vel_y          = std::assume_aligned<64>(scene.vel_y);
    const float* __restrict__ stiff    = std::assume_aligned<64>(scene.stiffness);
    const float* __restrict__ damp_arr = std::assume_aligned<64>(scene.damping);
    const float* __restrict__ rad      = std::assume_aligned<64>(scene.corner_radius);
    const float* __restrict__ blur     = std::assume_aligned<64>(scene.blur_strength);
    const uint32_t* __restrict__ rgba  = std::assume_aligned<64>(scene.rgba);
    uint32_t* __restrict__ flags       = std::assume_aligned<64>(scene.flags);
    GPUInstance* __restrict__ out_gpu  = std::assume_aligned<64>(scene.gpu_instances);

#if defined(__wasm_simd128__)
    const v128_t v_dt         = wasm_f32x4_splat(safe_dt);
    const v128_t v_one        = wasm_f32x4_splat(1.0f);
    const v128_t v_zero       = wasm_f32x4_splat(0.0f);
    const v128_t v_eps        = wasm_f32x4_splat(0.005f);
    const v128_t v_vis_mask   = wasm_i32x4_splat(FLAG_VISIBLE);
    const v128_t v_spr_mask   = wasm_i32x4_splat(FLAG_SPRING_ACTIVE);

    uint32_t i = 0;
    for (; i + 4 <= count; i += 4) {
        v128_t vflags = wasm_v128_load(&flags[i]);

        // Fast skip if all 4 nodes are hidden
        if (!wasm_v128_any_true(wasm_v128_and(vflags, v_vis_mask))) {
            continue;
        }

        v128_t px = wasm_v128_load(&pos_x[i]);
        v128_t py = wasm_v128_load(&pos_y[i]);
        v128_t vrgba = wasm_v128_load(&rgba[i]);
        v128_t vw    = wasm_v128_load(&width[i]);
        v128_t vh    = wasm_v128_load(&height[i]);
        v128_t vrad  = wasm_v128_load(&rad[i]);
        v128_t vblur = wasm_v128_load(&blur[i]);

        // Only execute spring solver if at least 1 of the 4 nodes has an active spring
        v128_t active_spr = wasm_i32x4_ne(wasm_v128_and(vflags, v_spr_mask), v_zero);
        if (wasm_v128_any_true(active_spr)) {
            v128_t tx = wasm_v128_load(&target_x[i]);
            v128_t ty = wasm_v128_load(&target_y[i]);
            v128_t vx = wasm_v128_load(&vel_x[i]);
            v128_t vy = wasm_v128_load(&vel_y[i]);
            v128_t k  = wasm_v128_load(&stiff[i]);
            v128_t d  = wasm_v128_load(&damp_arr[i]);

            v128_t dx = wasm_f32x4_sub(tx, px);
            v128_t dy = wasm_f32x4_sub(ty, py);

            v128_t fx = wasm_f32x4_mul(dx, k);
            v128_t fy = wasm_f32x4_mul(dy, k);

            v128_t damp = wasm_f32x4_max(v_zero, wasm_f32x4_sub(v_one, wasm_f32x4_mul(d, v_dt)));

            v128_t next_vx = wasm_f32x4_mul(wasm_f32x4_add(vx, wasm_f32x4_mul(fx, v_dt)), damp);
            v128_t next_vy = wasm_f32x4_mul(wasm_f32x4_add(vy, wasm_f32x4_mul(fy, v_dt)), damp);
            v128_t next_px = wasm_f32x4_add(px, wasm_f32x4_mul(next_vx, v_dt));
            v128_t next_py = wasm_f32x4_add(py, wasm_f32x4_mul(next_vy, v_dt));

            // Branchless auto-sleep: if |dx| + |dy| + |vx| + |vy| < eps, snap to target & sleep
            v128_t energy = wasm_f32x4_add(
                wasm_f32x4_add(wasm_f32x4_abs(dx), wasm_f32x4_abs(dy)),
                wasm_f32x4_add(wasm_f32x4_abs(next_vx), wasm_f32x4_abs(next_vy))
            );
            v128_t settled = wasm_f32x4_lt(energy, v_eps);

            next_px = wasm_v128_bitselect(tx, next_px, settled);
            next_py = wasm_v128_bitselect(ty, next_py, settled);
            next_vx = wasm_v128_bitselect(v_zero, next_vx, settled);
            next_vy = wasm_v128_bitselect(v_zero, next_vy, settled);

            // Apply updates only to lanes where FLAG_SPRING_ACTIVE was set
            px = wasm_v128_bitselect(next_px, px, active_spr);
            py = wasm_v128_bitselect(next_py, py, active_spr);
            vx = wasm_v128_bitselect(next_vx, vx, active_spr);
            vy = wasm_v128_bitselect(next_vy, vy, active_spr);

            // Clear FLAG_SPRING_ACTIVE on settled lanes
            v128_t clear_mask = wasm_v128_and(settled, v_spr_mask);
            vflags = wasm_v128_andnot(vflags, clear_mask);

            wasm_v128_store(&pos_x[i], px);
            wasm_v128_store(&pos_y[i], py);
            wasm_v128_store(&vel_x[i], vx);
            wasm_v128_store(&vel_y[i], vy);
            wasm_v128_store(&flags[i], vflags);
        }

        // Pack 4 GPUInstances in pure SIMD registers
        simd_pack_4_instances(px, py, vw, vh, vrad, vblur, vrgba, vflags, &out_gpu[i]);
    }

    // Scalar tail loop for (count % 4)
    for (; i < count; ++i) {
#else
    for (uint32_t i = 0; i < count; ++i) {
#endif
        uint32_t f = flags[i];
        if (!(f & FLAG_VISIBLE)) continue;

        if (f & FLAG_SPRING_ACTIVE) {
            float dx = target_x[i] - pos_x[i];
            float dy = target_y[i] - pos_y[i];
            float damp = 1.0f - (damp_arr[i] * safe_dt);
            if (damp < 0.0f) damp = 0.0f;

            vel_x[i] = (vel_x[i] + dx * stiff[i] * safe_dt) * damp;
            vel_y[i] = (vel_y[i] + dy * stiff[i] * safe_dt) * damp;
            pos_x[i] += vel_x[i] * safe_dt;
            pos_y[i] += vel_y[i] * safe_dt;

            if (std::fabs(dx) + std::fabs(dy) + std::fabs(vel_x[i]) + std::fabs(vel_y[i]) < 0.005f) {
                pos_x[i] = target_x[i];
                pos_y[i] = target_y[i];
                vel_x[i] = 0.0f;
                vel_y[i] = 0.0f;
                flags[i] = f & ~FLAG_SPRING_ACTIVE;
            }
        }

        GPUInstance& inst = out_gpu[i];
        inst.x = pos_x[i];
        inst.y = pos_y[i];
        inst.w = width[i];
        inst.h = height[i];
        inst.corner_radius = rad[i];
        inst.blur_strength = blur[i];
        inst.rgba = rgba[i];
        inst.flags = flags[i];
    }

    scene.visible_instance_count = count;
}

} // namespace iridic