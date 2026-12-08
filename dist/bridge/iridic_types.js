export const INVALID_NODE = 0xffffffff;
/** Byte stride of struct alignas(32) GPUInstance in iridic_types.hpp */
export const GPU_INSTANCE_BYTES = 32;
export const GPU_INSTANCE_WORDS = 8;
/** Packs 8-bit [R, G, B, A] channels into little-endian uint32 for WGSL unpack4x8unorm */
export function packRGBA(r, g, b, a = 255) {
    return ((((a & 0xff) << 24) |
        ((b & 0xff) << 16) |
        ((g & 0xff) << 8) |
        (r & 0xff)) >>>
        0);
}
/** Converts CSS hex (#RGB, #RRGGBB, #RRGGBBAA) into packed little-endian RGBA uint32 */
export function packHexColor(hex, alphaOverride) {
    const clean = hex.charCodeAt(0) === 35 ? hex.slice(1) : hex;
    let r = 0;
    let g = 0;
    let b = 0;
    let a = 255;
    if (clean.length === 3 || clean.length === 4) {
        r = parseInt(clean[0] + clean[0], 16);
        g = parseInt(clean[1] + clean[1], 16);
        b = parseInt(clean[2] + clean[2], 16);
        if (clean.length === 4)
            a = parseInt(clean[3] + clean[3], 16);
    }
    else if (clean.length >= 6) {
        r = parseInt(clean.slice(0, 2), 16);
        g = parseInt(clean.slice(2, 4), 16);
        b = parseInt(clean.slice(4, 6), 16);
        if (clean.length === 8)
            a = parseInt(clean.slice(6, 8), 16);
    }
    if (alphaOverride !== undefined) {
        a = Math.max(0, Math.min(255, Math.round(alphaOverride * 255)));
    }
    return packRGBA(r, g, b, a);
}
