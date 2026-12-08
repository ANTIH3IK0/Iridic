import { AnchorFlags, IridicKernel } from "../bridge/index.js";
import { DisposeFn } from "./signals.js";
export interface NodeBounds {
    x: number;
    y: number;
    w: number;
    h: number;
}
export interface IridicPointerEvent {
    readonly nodeId: number;
    readonly target: IridicNode;
    readonly x: number;
    readonly y: number;
    readonly localX: number;
    readonly localY: number;
    readonly button: number;
    readonly buttons: number;
    stopPropagation(): void;
}
export interface IridicWheelEvent {
    readonly nodeId: number;
    readonly target: IridicNode;
    readonly x: number;
    readonly y: number;
    readonly deltaX: number;
    readonly deltaY: number;
    stopPropagation(): void;
}
export type CanvasPaintFn = (ctx: CanvasRenderingContext2D, bounds: NodeBounds, timeSeconds: number) => void;
export interface TextRenderSpec {
    content: string;
    color: string;
    fontSize: number;
    fontFamily: string;
    fontWeight: number;
    align: "left" | "center" | "right";
    baseline: "top" | "middle";
    paddingX: number;
    paddingY: number;
    autoWidth: boolean;
}
export interface ThreeViewportSpec {
    id: number;
    onFrame?: (dt: number, elapsed: number, bounds: NodeBounds) => void;
    onResize?: (width: number, height: number) => void;
    dispose?: () => void;
}
export declare class IridicNode {
    readonly id: number;
    readonly kernel: IridicKernel;
    readonly tag: string;
    parent: IridicNode | null;
    readonly children: IridicNode[];
    clipChildren: boolean;
    scrollX: number;
    scrollY: number;
    maxScrollY: number;
    borderColor: string | null;
    borderWidth: number;
    textSpec: TextRenderSpec | null;
    canvasPainter: CanvasPaintFn | null;
    threeViewport: ThreeViewportSpec | null;
    domElement: HTMLElement | null;
    /** Executed right after solveLayout() so composite controls stay locked to parent bounds. */
    onAfterLayout?: () => void;
    /** Executed every animation frame with delta time, elapsed seconds, and current SoA bounds. */
    onFrame?: (dt: number, elapsed: number, bounds: NodeBounds) => void;
    onClick?: (ev: IridicPointerEvent) => void;
    onPointerEnter?: (ev: IridicPointerEvent) => void;
    onPointerLeave?: (ev: IridicPointerEvent) => void;
    onPointerDown?: (ev: IridicPointerEvent) => void;
    onPointerMove?: (ev: IridicPointerEvent) => void;
    onPointerUp?: (ev: IridicPointerEvent) => void;
    onWheel?: (ev: IridicWheelEvent) => void;
    private readonly disposers;
    private disposed;
    private wantsInteractive;
    constructor(kernel: IridicKernel, id: number, tag?: string);
    addDisposer(fn: DisposeFn | null): void;
    add(...children: (IridicNode | null | undefined | false)[]): this;
    runAfterLayout(): void;
    runFrame(dt: number, elapsed: number): void;
    setVisible(visible: boolean): this;
    setInteractive(interactive: boolean): this;
    setAnchor(anchor: AnchorFlags | number, offX?: number, offY?: number, flexGap?: number): this;
    springTo(tx: number, ty: number, stiffness?: number, damping?: number): this;
    getBounds(): NodeBounds;
    dispose(): void;
}
