import { GPU_INSTANCE_BYTES } from "./iridic_types.js";
const IRIDIC_WGSL_SHADER = /* wgsl */ `
struct Globals {
  viewport: vec2<f32>,
  time: f32,
  _pad: f32,
};

struct GPUInstance {
  pos: vec2<f32>,
  size: vec2<f32>,
  corner_radius: f32,
  blur_strength: f32,
  rgba: u32,
  flags: u32,
};

@group(0) @binding(0) var<uniform> globals: Globals;
@group(0) @binding(1) var<storage, read> instances: array<GPUInstance>;

struct VSOut {
  @builtin(position) clip_pos: vec4<f32>,
  @location(0) local_pos: vec2<f32>,
  @location(1) half_size: vec2<f32>,
  @location(2) corner_radius: f32,
  @location(3) blur_strength: f32,
  @location(4) color: vec4<f32>,
  @location(5) @interpolate(flat) flags: u32,
};

const FLAG_GLASS_BLUR: u32 = 8u;
const FLAG_SDF_SHADOW: u32 = 16u;

@vertex
fn vs_main(
  @builtin(vertex_index) vid: u32,
  @builtin(instance_index) iid: u32
) -> VSOut {
  // Two triangles (6 vertices) covering [-1, 1] quad
  var corners = array<vec2<f32>, 6>(
    vec2<f32>(-1.0, -1.0),
    vec2<f32>( 1.0, -1.0),
    vec2<f32>(-1.0,  1.0),
    vec2<f32>(-1.0,  1.0),
    vec2<f32>( 1.0, -1.0),
    vec2<f32>( 1.0,  1.0)
  );

  let inst = instances[iid];
  let half_sz = inst.size * 0.5;
  let center = inst.pos + half_sz;

  // Expand quad margin when shadow or outer glow is enabled so falloff never clips
  var margin = 2.0;
  if ((inst.flags & FLAG_SDF_SHADOW) != 0u) {
    margin = max(margin, 28.0);
  }
  if ((inst.flags & FLAG_GLASS_BLUR) != 0u) {
    margin = max(margin, inst.blur_strength * 1.5 + 4.0);
  }

  let unit = corners[vid];
  let local = unit * (half_sz + vec2<f32>(margin, margin));
  let world = center + local;

  let ndc_x = (world.x / globals.viewport.x) * 2.0 - 1.0;
  let ndc_y = 1.0 - (world.y / globals.viewport.y) * 2.0;

  var out: VSOut;
  out.clip_pos = vec4<f32>(ndc_x, ndc_y, 0.0, 1.0);
  out.local_pos = local;
  out.half_size = half_sz;
  out.corner_radius = inst.corner_radius;
  out.blur_strength = inst.blur_strength;
  out.color = unpack4x8unorm(inst.rgba);
  out.flags = inst.flags;
  return out;
}

fn sd_rounded_box(p: vec2<f32>, b: vec2<f32>, r: f32) -> f32 {
  let cr = min(r, min(b.x, b.y));
  let q = abs(p) - b + vec2<f32>(cr, cr);
  return length(max(q, vec2<f32>(0.0, 0.0))) + min(max(q.x, q.y), 0.0) - cr;
}

@fragment
fn fs_main(in: VSOut) -> @location(0) vec4<f32> {
  let dist = sd_rounded_box(in.local_pos, in.half_size, in.corner_radius);
  let body_alpha = 1.0 - smoothstep(-0.75, 0.75, dist);

  var out_rgb = in.color.rgb;
  var out_a = in.color.a * body_alpha;

  // Analytical SDF drop shadow outside box boundary
  if ((in.flags & FLAG_SDF_SHADOW) != 0u && dist > -1.0) {
    let shadow_d = sd_rounded_box(in.local_pos - vec2<f32>(0.0, 6.0), in.half_size, in.corner_radius);
    let shadow_a = exp(-max(shadow_d, 0.0) * 0.14) * 0.55 * (1.0 - body_alpha);
    out_a = max(out_a, shadow_a);
    out_rgb = mix(vec3<f32>(0.01, 0.012, 0.02), out_rgb, body_alpha);
  }

  // Stark glass micro-specular rim & frosted refraction sheen
  if ((in.flags & FLAG_GLASS_BLUR) != 0u && body_alpha > 0.001) {
    let rim = smoothstep(-2.0, 0.0, dist) * body_alpha;
    let diag_sheen = clamp(
      0.5 + 0.5 * ((in.local_pos.x + in.local_pos.y) / max(in.half_size.x + in.half_size.y, 1.0)),
      0.0,
      1.0
    );
    let glass_tint = mix(vec3<f32>(0.08, 0.11, 0.16), vec3<f32>(0.24, 0.34, 0.46), diag_sheen);
    out_rgb = mix(out_rgb, glass_tint, clamp(in.blur_strength * 0.03, 0.0, 0.55));
    out_rgb += vec3<f32>(0.32, 0.42, 0.56) * rim * 0.55;
  }

  if (out_a <= 0.001) {
    discard;
  }

  return vec4<f32>(out_rgb * out_a, out_a);
}
`;
export class IridicWebGPUPipeline {
    canvas;
    clearColor;
    device = null;
    context = null;
    pipeline = null;
    bindGroup = null;
    globalsBuffer = null;
    instanceBuffer = null;
    instanceCapacityBytes = 0;
    ctx2d = null;
    globalsData = new Float32Array(4);
    startTime = performance.now();
    constructor(canvas, clearColor) {
        this.canvas = canvas;
        this.clearColor = clearColor ?? { r: 0.018, g: 0.022, b: 0.03, a: 1.0 };
    }
    static async create(options) {
        const renderer = new IridicWebGPUPipeline(options.canvas, options.clearColor);
        await renderer.initDevice(options.powerPreference ?? "high-performance");
        return renderer;
    }
    get isWebGPUActive() {
        return this.device !== null && this.pipeline !== null;
    }
    async initDevice(powerPreference) {
        if (typeof navigator !== "undefined" && "gpu" in navigator) {
            try {
                const adapter = await navigator.gpu.requestAdapter({ powerPreference });
                if (adapter) {
                    this.device = await adapter.requestDevice();
                    this.context = this.canvas.getContext("webgpu");
                    if (this.context) {
                        const format = navigator.gpu.getPreferredCanvasFormat();
                        this.context.configure({
                            device: this.device,
                            format,
                            alphaMode: "premultiplied",
                        });
                        this.buildRenderPipeline(format);
                        return;
                    }
                }
            }
            catch {
                // Fall through to Canvas2D fallback
            }
        }
        this.ctx2d = this.canvas.getContext("2d");
    }
    buildRenderPipeline(format) {
        const device = this.device;
        const shaderModule = device.createShaderModule({
            label: "IridicSDFGlassShader",
            code: IRIDIC_WGSL_SHADER,
        });
        const bindGroupLayout = device.createBindGroupLayout({
            entries: [
                {
                    binding: 0,
                    visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT,
                    buffer: { type: "uniform" },
                },
                {
                    binding: 1,
                    visibility: GPUShaderStage.VERTEX,
                    buffer: { type: "read-only-storage" },
                },
            ],
        });
        this.pipeline = device.createRenderPipeline({
            layout: device.createPipelineLayout({
                bindGroupLayouts: [bindGroupLayout],
            }),
            vertex: {
                module: shaderModule,
                entryPoint: "vs_main",
            },
            fragment: {
                module: shaderModule,
                entryPoint: "fs_main",
                targets: [
                    {
                        format,
                        blend: {
                            color: {
                                srcFactor: "one",
                                dstFactor: "one-minus-src-alpha",
                                operation: "add",
                            },
                            alpha: {
                                srcFactor: "one",
                                dstFactor: "one-minus-src-alpha",
                                operation: "add",
                            },
                        },
                    },
                ],
            },
            primitive: {
                topology: "triangle-list",
            },
        });
        this.globalsBuffer = device.createBuffer({
            size: 16,
            usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
        });
        this.ensureInstanceBuffer(65_536 * GPU_INSTANCE_BYTES, bindGroupLayout);
    }
    ensureInstanceBuffer(requiredBytes, explicitLayout) {
        const device = this.device;
        if (requiredBytes <= this.instanceCapacityBytes && this.instanceBuffer) {
            return;
        }
        this.instanceBuffer?.destroy();
        const allocBytes = Math.max(requiredBytes, 65_536 * GPU_INSTANCE_BYTES);
        this.instanceCapacityBytes = allocBytes;
        this.instanceBuffer = device.createBuffer({
            size: allocBytes,
            usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
        });
        const layout = explicitLayout ?? this.pipeline.getBindGroupLayout(0);
        this.bindGroup = device.createBindGroup({
            layout,
            entries: [
                { binding: 0, resource: { buffer: this.globalsBuffer } },
                { binding: 1, resource: { buffer: this.instanceBuffer } },
            ],
        });
    }
    /**
     * Uploads compacted GPUInstances in one DMA write and draws all visible UI primitives.
     */
    render(kernel, visibleCount) {
        const { width: vw, height: vh } = kernel.viewport;
        const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
        const targetPixelW = Math.max(1, Math.floor(vw * dpr));
        const targetPixelH = Math.max(1, Math.floor(vh * dpr));
        if (this.canvas.width !== targetPixelW ||
            this.canvas.height !== targetPixelH) {
            this.canvas.width = targetPixelW;
            this.canvas.height = targetPixelH;
        }
        if (this.device && this.context && this.pipeline && this.globalsBuffer) {
            const byteLength = visibleCount * GPU_INSTANCE_BYTES;
            if (byteLength > this.instanceCapacityBytes) {
                this.ensureInstanceBuffer(byteLength * 2);
            }
            this.globalsData[0] = vw;
            this.globalsData[1] = vh;
            this.globalsData[2] = (performance.now() - this.startTime) * 0.001;
            this.globalsData[3] = 0;
            this.device.queue.writeBuffer(this.globalsBuffer, 0, this.globalsData);
            if (visibleCount > 0 && this.instanceBuffer) {
                this.device.queue.writeBuffer(this.instanceBuffer, 0, kernel.soa.gpuInstancesRaw, 0, byteLength);
            }
            const encoder = this.device.createCommandEncoder();
            const pass = encoder.beginRenderPass({
                colorAttachments: [
                    {
                        view: this.context.getCurrentTexture().createView(),
                        clearValue: this.clearColor,
                        loadOp: "clear",
                        storeOp: "store",
                    },
                ],
            });
            if (visibleCount > 0 && this.bindGroup) {
                pass.setPipeline(this.pipeline);
                pass.setBindGroup(0, this.bindGroup);
                pass.draw(6, visibleCount, 0, 0);
            }
            pass.end();
            this.device.queue.submit([encoder.finish()]);
            return;
        }
        this.renderFallback2D(kernel, visibleCount, dpr);
    }
    renderFallback2D(kernel, visibleCount, dpr) {
        const ctx = this.ctx2d;
        if (!ctx)
            return;
        ctx.save();
        ctx.scale(dpr, dpr);
        ctx.fillStyle = "#050608";
        ctx.fillRect(0, 0, kernel.viewport.width, kernel.viewport.height);
        const f32 = kernel.soa.gpuInstancesF32;
        const u32 = kernel.soa.gpuInstancesU32;
        for (let i = 0; i < visibleCount; i++) {
            const base = i * 8;
            const x = f32[base];
            const y = f32[base + 1];
            const w = f32[base + 2];
            const h = f32[base + 3];
            const r = f32[base + 4];
            const rgba = u32[base + 6];
            const flags = u32[base + 7];
            const cr = rgba & 0xff;
            const cg = (rgba >>> 8) & 0xff;
            const cb = (rgba >>> 16) & 0xff;
            const ca = ((rgba >>> 24) & 0xff) / 255;
            if (flags & 16 /* NodeFlags.SDF_SHADOW */) {
                ctx.shadowColor = "rgba(0, 0, 0, 0.5)";
                ctx.shadowBlur = 16;
                ctx.shadowOffsetY = 6;
            }
            else {
                ctx.shadowColor = "transparent";
                ctx.shadowBlur = 0;
                ctx.shadowOffsetY = 0;
            }
            ctx.fillStyle = `rgba(${cr},${cg},${cb},${ca})`;
            ctx.beginPath();
            ctx.roundRect(x, y, w, h, r);
            ctx.fill();
        }
        ctx.restore();
    }
}
