import { IridicKernel, NodeFlags } from "../bridge/index.js";
import { IridicNode } from "./node.js";

function strokeRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.max(0, Math.min(r, w * 0.5, h * 0.5));
  ctx.beginPath();
  if (typeof ctx.roundRect === "function") {
    ctx.roundRect(x, y, w, h, radius);
  } else {
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }
  ctx.stroke();
}

export class IridicCanvasLayer {
  public readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;

  constructor(container: HTMLElement) {
    this.canvas = document.createElement("canvas");
    this.canvas.style.cssText =
      "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;";
    container.appendChild(this.canvas);

    const ctx = this.canvas.getContext("2d");
    if (!ctx) {
      throw new Error(
        "[IridicCanvasLayer] Failed to initialize 2D overlay context."
      );
    }
    this.ctx = ctx;
  }

  public render(
    kernel: IridicKernel,
    roots: readonly IridicNode[],
    timeSeconds: number
  ): void {
    const { width: vw, height: vh } = kernel.viewport;
    const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
    const targetW = Math.max(1, Math.floor(vw * dpr));
    const targetH = Math.max(1, Math.floor(vh * dpr));

    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
    }

    const ctx = this.ctx;
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, vw, vh);

    const { posX, posY, width, height, cornerRadius, flags } = kernel.soa;

    const visit = (node: IridicNode): void => {
      const id = node.id;
      if ((flags[id] & NodeFlags.VISIBLE) === 0) return;

      const x = posX[id];
      const y = posY[id];
      const w = width[id];
      const h = height[id];

      if (x + w < 0 || x > vw || y + h < 0 || y > vh) return;

      const needsClip = node.clipChildren;
      if (needsClip) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(x, y, w, h);
        ctx.clip();
      }

      if (node.canvasPainter) {
        ctx.save();
        node.canvasPainter(ctx, { x, y, w, h }, timeSeconds);
        ctx.restore();
      }

      if (node.borderColor && w > 1 && h > 1) {
        ctx.save();
        const bw = node.borderWidth || 1;
        const inset = bw * 0.5;
        ctx.strokeStyle = node.borderColor;
        ctx.lineWidth = bw;
        strokeRoundedRect(
          ctx,
          x + inset,
          y + inset,
          w - bw,
          h - bw,
          cornerRadius[id]
        );
        ctx.restore();
      }

      for (const child of node.children) {
        visit(child);
      }

      if (needsClip) {
        ctx.restore();
      }
    };

    for (const root of roots) {
      visit(root);
    }

    ctx.restore();
  }

  public dispose(): void {
    this.canvas.remove();
  }
}