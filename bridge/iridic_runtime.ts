import {
  AnchorFlags,
  BackendMode,
  GPU_INSTANCE_BYTES,
  GPU_INSTANCE_WORDS,
  INVALID_NODE,
  IridicBootOptions,
  IridicFrameStats,
  IridicWasmExports,
  NodeFlags,
  SceneSoAViews,
} from "./iridic_types.js";

const dynamicImport = new Function(
  "specifier",
  "return import(specifier)"
) as (specifier: string) => Promise<Record<string, unknown>>;

function decodeBase64ToUint8Array(base64: string): Uint8Array {
  const binaryStr = atob(base64);
  const len = binaryStr.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryStr.charCodeAt(i);
  }
  return bytes;
}

async function resolveDefaultKernelFactory(): Promise<
  (moduleArg?: Record<string, unknown>) => Promise<IridicWasmExports>
> {
  const candidates = ["../iridic_kernel.mjs", "../../kernel/dist/iridic_kernel.mjs"];
  let lastErr: unknown;

  for (const path of candidates) {
    try {
      const mod = await dynamicImport(path);
      if (typeof mod.default === "function") {
        return mod.default as (
          moduleArg?: Record<string, unknown>
        ) => Promise<IridicWasmExports>;
      }
    } catch (err) {
      lastErr = err;
    }
  }

  throw new Error(
    `[IridicKernel] Failed to load compiled WASM glue module (checked ${candidates.join(", ")}): ${String(lastErr)}`
  );
}

export class IridicKernel {
  public readonly raw: IridicWasmExports;
  public readonly soa: SceneSoAViews;
  public readonly capacity: number;
  private activeBackend: BackendMode;
  private viewportW: number;
  private viewportH: number;

  private constructor(
    raw: IridicWasmExports,
    soa: SceneSoAViews,
    backend: BackendMode,
    viewportW: number,
    viewportH: number
  ) {
    this.raw = raw;
    this.soa = soa;
    this.capacity = soa.capacity;
    this.activeBackend = backend;
    this.viewportW = viewportW;
    this.viewportH = viewportH;
  }

  /**
   * Boots the C++20 / WASM SIMD128 kernel and maps its 112 MB static arena
   * into zero-copy TypedArray views.
   */
  public static async boot(options: IridicBootOptions = {}): Promise<IridicKernel> {
    const maxNodes = options.maxNodes ?? 262_144;
    const requestedBackend = options.backend ?? BackendMode.AUTO;
    const viewportW =
      options.viewportWidth ??
      (typeof window !== "undefined" ? window.innerWidth : 1920);
    const viewportH =
      options.viewportHeight ??
      (typeof window !== "undefined" ? window.innerHeight : 1080);

    const factory = options.kernelFactory ?? (await resolveDefaultKernelFactory());
    const moduleArg: Record<string, unknown> = {};

    if (options.wasmBinary) {
      moduleArg.wasmBinary =
        options.wasmBinary instanceof Uint8Array
          ? options.wasmBinary
          : new Uint8Array(options.wasmBinary);
    } else if (options.embeddedWasmBase64) {
      moduleArg.wasmBinary = decodeBase64ToUint8Array(options.embeddedWasmBase64);
    } else if (options.wasmUrl) {
      const targetUrl = options.wasmUrl;
      moduleArg.locateFile = (file: string) =>
        file.endsWith(".wasm") ? targetUrl : file;
    }

    const raw = await factory(moduleArg);
    const resolvedBackend = raw._iridic_init(
      maxNodes,
      requestedBackend,
      viewportW,
      viewportH
    ) as BackendMode;

    if (resolvedBackend === 0) {
      throw new Error(
        `[IridicKernel] Arena budget exceeded for maxNodes=${maxNodes} (112 MB static limit).`
      );
    }

    const mapPtr = raw._iridic_get_memory_map();
    const soa = IridicKernel.bindMemoryMap(
      raw.wasmMemory.buffer as ArrayBuffer,
      mapPtr
    );

    return new IridicKernel(raw, soa, resolvedBackend, viewportW, viewportH);
  }

  /**
   * Reads MemoryMapDescriptor from WASM linear memory and constructs aligned
   * Float32Array / Uint32Array views over every SoA channel.
   */
  private static bindMemoryMap(
    buffer: ArrayBuffer,
    mapPtr: number
  ): SceneSoAViews {
    // 20 uintptr_t (32-bit in wasm32) + 1 uint32 capacity = 21 uint32s
    const descU32 = new Uint32Array(buffer, mapPtr, 21);
    const capacity = descU32[20];

    const posX = new Float32Array(buffer, descU32[0], capacity);
    const posY = new Float32Array(buffer, descU32[1], capacity);
    const width = new Float32Array(buffer, descU32[2], capacity);
    const height = new Float32Array(buffer, descU32[3], capacity);
    const targetX = new Float32Array(buffer, descU32[4], capacity);
    const targetY = new Float32Array(buffer, descU32[5], capacity);
    const velX = new Float32Array(buffer, descU32[6], capacity);
    const velY = new Float32Array(buffer, descU32[7], capacity);
    const stiffness = new Float32Array(buffer, descU32[8], capacity);
    const damping = new Float32Array(buffer, descU32[9], capacity);
    const parentId = new Uint32Array(buffer, descU32[10], capacity);
    const anchorFlags = new Uint32Array(buffer, descU32[11], capacity);
    const offsetX = new Float32Array(buffer, descU32[12], capacity);
    const offsetY = new Float32Array(buffer, descU32[13], capacity);
    const flexGap = new Float32Array(buffer, descU32[14], capacity);
    const cornerRadius = new Float32Array(buffer, descU32[15], capacity);
    const blurStrength = new Float32Array(buffer, descU32[16], capacity);
    const rgba = new Uint32Array(buffer, descU32[17], capacity);
    const flags = new Uint32Array(buffer, descU32[18], capacity);

    const gpuPtr = descU32[19];
    const gpuInstancesF32 = new Float32Array(
      buffer,
      gpuPtr,
      capacity * GPU_INSTANCE_WORDS
    );
    const gpuInstancesU32 = new Uint32Array(
      buffer,
      gpuPtr,
      capacity * GPU_INSTANCE_WORDS
    );
    const gpuInstancesRaw = new Uint8Array(
      buffer,
      gpuPtr,
      capacity * GPU_INSTANCE_BYTES
    );

    return {
      capacity,
      posX,
      posY,
      width,
      height,
      targetX,
      targetY,
      velX,
      velY,
      stiffness,
      damping,
      parentId,
      anchorFlags,
      offsetX,
      offsetY,
      flexGap,
      cornerRadius,
      blurStrength,
      rgba,
      flags,
      gpuInstancesF32,
      gpuInstancesU32,
      gpuInstancesRaw,
    };
  }

  public get backend(): BackendMode {
    return this.activeBackend;
  }

  public get viewport(): { width: number; height: number } {
    return { width: this.viewportW, height: this.viewportH };
  }

  public setBackend(mode: BackendMode): void {
    this.activeBackend = mode;
    this.raw._iridic_set_backend(mode);
  }

  public resize(width: number, height: number): void {
    this.viewportW = width;
    this.viewportH = height;
    this.raw._iridic_resize(width, height);
    this.raw._iridic_solve_layout();
  }

  /** Allocates a UI node directly inside the deterministic SoA arena. */
  public spawnNode(params: {
    parentId?: number;
    anchor?: AnchorFlags | number;
    x?: number;
    y?: number;
    width: number;
    height: number;
    radius?: number;
    blur?: number;
    rgba: number;
    flags?: NodeFlags | number;
  }): number {
    const id = this.raw._iridic_spawn_node(
      params.parentId ?? INVALID_NODE,
      params.anchor ?? AnchorFlags.NONE,
      params.x ?? 0,
      params.y ?? 0,
      params.width,
      params.height,
      params.radius ?? 0,
      params.blur ?? 0,
      params.rgba >>> 0,
      params.flags ?? NodeFlags.VISIBLE
    );
    if (id === INVALID_NODE) {
      throw new Error(
        `[IridicKernel] Node capacity (${this.capacity}) exhausted.`
      );
    }
    return id;
  }

  /** Direct zero-FFI spring target write in L1 cache. */
  public animateTo(
    id: number,
    tx: number,
    ty: number,
    stiffness?: number,
    damping?: number
  ): void {
    const { targetX, targetY, flags, stiffness: kArr, damping: dArr } = this.soa;
    targetX[id] = tx;
    targetY[id] = ty;
    if (stiffness !== undefined) kArr[id] = stiffness;
    if (damping !== undefined) dArr[id] = damping;
    flags[id] |= NodeFlags.SPRING_ACTIVE | NodeFlags.DIRTY;
  }

  /** Direct zero-FFI transform update without crossing WASM boundary. */
  public setTransformFast(
    id: number,
    x: number,
    y: number,
    w: number,
    h: number
  ): void {
    const { posX, posY, targetX, targetY, offsetX, offsetY, width, height, flags } =
      this.soa;
    offsetX[id] = x;
    offsetY[id] = y;
    posX[id] = x;
    posY[id] = y;
    targetX[id] = x;
    targetY[id] = y;
    width[id] = w;
    height[id] = h;
    flags[id] |= NodeFlags.DIRTY;
  }

  /** Direct zero-FFI style update without crossing WASM boundary. */
  public setStyleFast(
    id: number,
    rgba: number,
    radius?: number,
    blur?: number
  ): void {
    const { rgba: cArr, cornerRadius, blurStrength, flags } = this.soa;
    cArr[id] = rgba >>> 0;
    if (radius !== undefined) cornerRadius[id] = radius;
    if (blur !== undefined) blurStrength[id] = blur;
    flags[id] |= NodeFlags.DIRTY;
  }

  public setLayout(
    id: number,
    anchorFlags: AnchorFlags | number,
    offsetX: number,
    offsetY: number,
    flexGap = 0
  ): void {
    this.raw._iridic_set_node_layout(id, anchorFlags, offsetX, offsetY, flexGap);
  }

  /** Runs O(N) flat DOD constraint & flex solver in WASM. */
  public solveLayout(): void {
    this.raw._iridic_solve_layout();
  }

  /**
   * Advances 4-wide WASM SIMD128 spring physics, compacts visible draw instances,
   * and returns the exact visible GPUInstance count for the current frame.
   */
  public stepFrame(dtSeconds: number, runLayout = false): number {
    if (runLayout) {
      this.raw._iridic_solve_layout();
    }
    this.raw._iridic_tick(dtSeconds);
    return this.raw._iridic_compact_visible();
  }

  /** 4-wide SIMD AABB + exact rounded-box SDF spatial pointer hit-test (back-to-front). */
  public hitTest(px: number, py: number): number {
    return this.raw._iridic_hit_test(px, py);
  }

  public getStats(): IridicFrameStats {
    return {
      activeNodes: this.raw._iridic_get_active_count(),
      visibleInstances: this.raw._iridic_get_visible_count(),
      arenaBytesUsed: this.raw._iridic_get_arena_bytes_used(),
      backend: this.activeBackend,
    };
  }
}