import * as THREE from "three";
export class IridicThreeLayer {
    canvas;
    renderer;
    entries = new Map();
    constructor(container) {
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
        this.renderer.setPixelRatio(typeof window !== "undefined" ? Math.min(window.devicePixelRatio || 1, 2) : 1);
        this.renderer.setScissorTest(true);
        this.renderer.autoClear = false;
    }
    registerViewport(node, scene, camera) {
        this.entries.set(node.id, {
            node,
            scene,
            camera,
            lastW: -1,
            lastH: -1,
        });
    }
    unregisterViewport(nodeId) {
        this.entries.delete(nodeId);
    }
    render(kernel, dtSeconds, elapsedSeconds) {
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
            if ((flags[id] & 1 /* NodeFlags.VISIBLE */) === 0)
                continue;
            const x = posX[id];
            const y = posY[id];
            const w = width[id];
            const h = height[id];
            if (w <= 1 || h <= 1)
                continue;
            if (x + w < 0 || x > vw || y + h < 0 || y > vh)
                continue;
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
    dispose() {
        this.entries.clear();
        this.renderer.dispose();
        this.canvas.remove();
    }
}
