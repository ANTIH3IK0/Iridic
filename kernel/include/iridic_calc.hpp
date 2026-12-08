#pragma once
#include "iridic_types.hpp"

namespace iridic {

// 1. O(N) Flat DOD Constraint & Flex Layout Pass
void solve_dod_layout(SceneSoA& scene) noexcept;

// 2. 4-Wide SIMD AABB + Exact Rounded-Corner SDF Spatial Hit-Test
uint32_t simd_hit_test_point(const SceneSoA& scene, float px, float py) noexcept;

// 3. Viewport Frustum Culling & Draw-List Stream Compaction
uint32_t compact_visible_instances(SceneSoA& scene) noexcept;

} // namespace iridic