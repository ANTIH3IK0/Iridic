import { IridicKernel } from "./iridic_runtime.js";
export interface WebGPUPipelineOptions {
    canvas: HTMLCanvasElement;
    clearColor?: GPUColorDict;
    powerPreference?: GPUPowerPreference;
}
export declare class IridicWebGPUPipeline {
    private readonly canvas;
    private readonly clearColor;
    private device;
    private context;
    private pipeline;
    private bindGroup;
    private globalsBuffer;
    private instanceBuffer;
    private instanceCapacityBytes;
    private ctx2d;
    private readonly globalsData;
    private startTime;
    private constructor();
    static create(options: WebGPUPipelineOptions): Promise<IridicWebGPUPipeline>;
    get isWebGPUActive(): boolean;
    private initDevice;
    private buildRenderPipeline;
    private ensureInstanceBuffer;
    /**
     * Uploads compacted GPUInstances in one DMA write and draws all visible UI primitives.
     */
    render(kernel: IridicKernel, visibleCount: number): void;
    private renderFallback2D;
}
