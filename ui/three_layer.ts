import * as THREE from "three";
import { IridicKernel, NodeFlags } from "../bridge/index.js";
import { IridicNode } from "./node.js";

export interface ThreeViewportEntry {
  node: IridicNode;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera | THREE.OrthographicCamera;
  lastW: number;
  lastH: number;
}

export class IridicThreeLayer {
  public readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly entries = new Map<number, ThreeViewportEntry>();

  constructor(container: HTMLElement) {
    this.canvas = document.createElement("canvas");
    this.canvas.style.cssText =
      "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:1;";
    container.appendChild(this.canvas);

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      alpha: true,
      antialias: true,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(
      typeof window !== "undefined" ? Math.min(window.devicePixelRatio || 1, 2) : 1
    );
    this.renderer.setScissorTest(true);
    this.renderer.autoClear = false;
  }

  public registerViewport(
    node: IridicNode,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera | THREE.OrthographicCamera
  ): void {
    this.entries.set(node.id, {
      node,
      scene,
      camera,
      lastW: -1,
      lastH: -1,
    });
  }

  public unregisterViewport(nodeId: number): void {
    this.entries.delete(nodeId);
  }

  public render(
    kernel: IridicKernel,
    dtSeconds: number,
    elapsedSeconds: number
  ): void {
    const { width: vw, height: vh } = kernel.viewport;
    if (this.entries.size === 0) {
      if (this.canvas.style.display !== "none") {
        this.canvas.style.display = "none";
      }
      return;
    }
    if (this.canvas.style.display === "none") {
      this.canvas.style.display = "block";
    }

    this.renderer.setSize(vw, vh, false);
    this.renderer.setScissorTest(false);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.clear(true, true, true);
    this.renderer.setScissorTest(true);

    const { posX, posY, width, height, flags } = kernel.soa;

    for (const [id, entry] of this.entries) {
      if ((flags[id] & NodeFlags.VISIBLE) === 0) continue;

      const x = posX[id];
      const y = posY[id];
      const w = width[id];
      const h = height[id];

      if (w <= 1 || h <= 1) continue;
      if (x + w < 0 || x > vw || y + h < 0 || y > vh) continue;

      if (w !== entry.lastW || h !== entry.lastH) {
        entry.lastW = w;
        entry.lastH = h;
        if (entry.camera instanceof THREE.PerspectiveCamera) {
          entry.camera.aspect = w / h;
          entry.camera.updateProjectionMatrix();
        }
        entry.node.threeViewport?.onResize?.(w, h);
      }

      entry.node.threeViewport?.onFrame?.(dtSeconds, elapsedSeconds, {
        x,
        y,
        w,
        h,
      });

      // Convert top-left UI coordinates to bottom-left WebGL viewport coordinates
      const glY = vh - (y + h);
      this.renderer.setViewport(x, glY, w, h);
      this.renderer.setScissor(x, glY, w, h);
      this.renderer.render(entry.scene, entry.camera);
    }
  }

  public dispose(): void {
    this.entries.clear();
    this.renderer.dispose();
    this.canvas.remove();
  }
}