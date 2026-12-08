import { AnchorFlags, BackendMode, IridicBootOptions, IridicFrameStats, IridicWasmExports, NodeFlags, SceneSoAViews } from "./iridic_types.js";
export declare class IridicKernel {
    readonly raw: IridicWasmExports;
    readonly soa: SceneSoAViews;
    readonly capacity: number;
    private activeBackend;
    private viewportW;
    private viewportH;
    private constructor();
    /**
     * Boots the C++20 / WASM SIMD128 kernel and maps its 112 MB static arena
     * into zero-copy TypedArray views.
     */
    static boot(options?: IridicBootOptions): Promise<IridicKernel>;
    /**
     * Reads MemoryMapDescriptor from WASM linear memory and constructs aligned
     * Float32Array / Uint32Array views over every SoA channel.
     */
    private static bindMemoryMap;
    get backend(): BackendMode;
    get viewport(): {
        width: number;
        height: number;
    };
    setBackend(mode: BackendMode): void;
    resize(width: number, height: number): void;
    /** Allocates a UI node directly inside the deterministic SoA arena. */
    spawnNode(params: {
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
    }): number;
    /** Direct zero-FFI spring target write in L1 cache. */
    animateTo(id: number, tx: number, ty: number, stiffness?: number, damping?: number): void;
    /** Direct zero-FFI transform update without crossing WASM boundary. */
    setTransformFast(id: number, x: number, y: number, w: number, h: number): void;
    /** Direct zero-FFI style update without crossing WASM boundary. */
    setStyleFast(id: number, rgba: number, radius?: number, blur?: number): void;
    setLayout(id: number, anchorFlags: AnchorFlags | number, offsetX: number, offsetY: number, flexGap?: number): void;
    /** Runs O(N) flat DOD constraint & flex solver in WASM. */
    solveLayout(): void;
    /**
     * Advances 4-wide WASM SIMD128 spring physics, compacts visible draw instances,
     * and returns the exact visible GPUInstance count for the current frame.
     */
    stepFrame(dtSeconds: number, runLayout?: boolean): number;
    /** 4-wide SIMD AABB + exact rounded-box SDF spatial pointer hit-test (back-to-front). */
    hitTest(px: number, py: number): number;
    getStats(): IridicFrameStats;
}
