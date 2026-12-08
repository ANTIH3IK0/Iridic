#include <cuda_runtime.h>
#include "../include/iridic_types.hpp"

extern "C" __global__ void cuda_solve_ui_nodes(
    float* __restrict__ pos_x,
    float* __restrict__ pos_y,
    const float* __restrict__ width,
    const float* __restrict__ height,
    const float* __restrict__ target_x,
    const float* __restrict__ target_y,
    float* __restrict__ vel_x,
    float* __restrict__ vel_y,
    const float* __restrict__ stiffness,
    const float* __restrict__ damping,
    const float* __restrict__ corner_radius,
    const float* __restrict__ blur_strength,
    const uint32_t* __restrict__ rgba,
    uint32_t* __restrict__ flags,
    iridic::GPUInstance* __restrict__ out_instances,
    uint32_t count,
    float dt
) {
    const uint32_t i = blockIdx.x * blockDim.x + threadIdx.x;
    if (i >= count) return;

    uint32_t f = flags[i];
    if (!(f & iridic::FLAG_VISIBLE)) return;

    float px = pos_x[i];
    float py = pos_y[i];

    if (f & iridic::FLAG_SPRING_ACTIVE) {
        const float safe_dt = fminf(dt, 0.033f);
        const float dx = target_x[i] - px;
        const float dy = target_y[i] - py;
        const float damp = fmaxf(0.0f, 1.0f - damping[i] * safe_dt);

        float vx = (vel_x[i] + dx * stiffness[i] * safe_dt) * damp;
        float vy = (vel_y[i] + dy * stiffness[i] * safe_dt) * damp;
        px += vx * safe_dt;
        py += vy * safe_dt;

        if (fabsf(dx) + fabsf(dy) + fabsf(vx) + fabsf(vy) < 0.005f) {
            px = target_x[i];
            py = target_y[i];
            vx = 0.0f;
            vy = 0.0f;
            f &= ~iridic::FLAG_SPRING_ACTIVE;
            flags[i] = f;
        }

        vel_x[i] = vx;
        vel_y[i] = vy;
        pos_x[i] = px;
        pos_y[i] = py;
    }

    // Coalesced 128-bit (float4) vectorized global memory writes (STG.E.128 in PTX)
    float4* __restrict__ out_vec = reinterpret_cast<float4*>(&out_instances[i]);
    out_vec[0] = make_float4(px, py, width[i], height[i]);
    out_vec[1] = make_float4(
        corner_radius[i],
        blur_strength[i],
        __uint_as_float(rgba[i]),
        __uint_as_float(f)
    );
}