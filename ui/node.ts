import {
  AnchorFlags,
  INVALID_NODE,
  IridicKernel,
  NodeFlags,
} from "../bridge/index.js";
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

export type CanvasPaintFn = (
  ctx: CanvasRenderingContext2D,
  bounds: NodeBounds,
  timeSeconds: number
) => void;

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

export class IridicNode {
  public readonly id: number;
  public readonly kernel: IridicKernel;
  public readonly tag: string;
  public parent: IridicNode | null = null;
  public readonly children: IridicNode[] = [];

  public clipChildren = false;
  public scrollX = 0;
  public scrollY = 0;
  public maxScrollY = 0;

  public borderColor: string | null = null;
  public borderWidth = 1;

  public textSpec: TextRenderSpec | null = null;
  public canvasPainter: CanvasPaintFn | null = null;
  public threeViewport: ThreeViewportSpec | null = null;
  public domElement: HTMLElement | null = null;

  /** Executed right after solveLayout() so composite controls stay locked to parent bounds. */
  public onAfterLayout?: () => void;

  /** Executed every animation frame with delta time, elapsed seconds, and current SoA bounds. */
  public onFrame?: (dt: number, elapsed: number, bounds: NodeBounds) => void;

  public onClick?: (ev: IridicPointerEvent) => void;
  public onPointerEnter?: (ev: IridicPointerEvent) => void;
  public onPointerLeave?: (ev: IridicPointerEvent) => void;
  public onPointerDown?: (ev: IridicPointerEvent) => void;
  public onPointerMove?: (ev: IridicPointerEvent) => void;
  public onPointerUp?: (ev: IridicPointerEvent) => void;
  public onWheel?: (ev: IridicWheelEvent) => void;

  private readonly disposers: DisposeFn[] = [];
  private disposed = false;
  private wantsInteractive = false;

  constructor(kernel: IridicKernel, id: number, tag = "box") {
    this.kernel = kernel;
    this.id = id;
    this.tag = tag;
  }

  public addDisposer(fn: DisposeFn | null): void {
    if (fn) this.disposers.push(fn);
  }

  public add(...children: (IridicNode | null | undefined | false)[]): this {
    for (const child of children) {
      if (!child) continue;
      child.parent = this;
      this.children.push(child);
      this.kernel.soa.parentId[child.id] = this.id;
      this.kernel.soa.flags[child.id] |= NodeFlags.LAYOUT_DIRTY;
    }
    return this;
  }

  public runAfterLayout(): void {
    this.onAfterLayout?.();
    for (const child of this.children) {
      child.runAfterLayout();
    }
  }

  public runFrame(dt: number, elapsed: number): void {
    if ((this.kernel.soa.flags[this.id] & NodeFlags.VISIBLE) === 0) return;
    if (this.onFrame) {
      this.onFrame(dt, elapsed, this.getBounds());
    }
    for (const child of this.children) {
      child.runFrame(dt, elapsed);
    }
  }

  public setVisible(visible: boolean): this {
    const flags = this.kernel.soa.flags;
    if (visible) {
      flags[this.id] |= NodeFlags.VISIBLE | NodeFlags.DIRTY;
      if (this.wantsInteractive) {
        flags[this.id] |= NodeFlags.INTERACTIVE;
      }
    } else {
      flags[this.id] &= ~(NodeFlags.VISIBLE | NodeFlags.INTERACTIVE);
      flags[this.id] |= NodeFlags.DIRTY;
    }
    for (const child of this.children) {
      child.setVisible(visible);
    }
    return this;
  }

  public setInteractive(interactive: boolean): this {
    this.wantsInteractive = interactive;
    const isVisible = (this.kernel.soa.flags[this.id] & NodeFlags.VISIBLE) !== 0;
    if (interactive && isVisible) {
      this.kernel.soa.flags[this.id] |= NodeFlags.INTERACTIVE;
    } else {
      this.kernel.soa.flags[this.id] &= ~NodeFlags.INTERACTIVE;
    }
    return this;
  }

  public setAnchor(
    anchor: AnchorFlags | number,
    offX?: number,
    offY?: number,
    flexGap?: number
  ): this {
    const { soa } = this.kernel;
    soa.anchorFlags[this.id] = anchor;
    if (offX !== undefined) soa.offsetX[this.id] = offX;
    if (offY !== undefined) soa.offsetY[this.id] = offY;
    if (flexGap !== undefined) soa.flexGap[this.id] = flexGap;
    soa.flags[this.id] |= NodeFlags.LAYOUT_DIRTY;
    return this;
  }

  public springTo(
    tx: number,
    ty: number,
    stiffness?: number,
    damping?: number
  ): this {
    this.kernel.animateTo(this.id, tx, ty, stiffness, damping);
    return this;
  }

  public getBounds(): NodeBounds {
    const { posX, posY, width, height } = this.kernel.soa;
    return {
      x: posX[this.id],
      y: posY[this.id],
      w: width[this.id],
      h: height[this.id],
    };
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    for (const child of this.children) {
      child.dispose();
    }
    this.children.length = 0;

    for (const fn of this.disposers) {
      fn();
    }
    this.disposers.length = 0;

    if (this.threeViewport?.dispose) {
      this.threeViewport.dispose();
    }
    if (this.domElement && this.domElement.parentNode) {
      this.domElement.parentNode.removeChild(this.domElement);
    }

    this.kernel.soa.flags[this.id] = NodeFlags.NONE;
    this.kernel.soa.parentId[this.id] = INVALID_NODE;
  }
}