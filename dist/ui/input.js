import { INVALID_NODE } from "../bridge/index.js";
export class IridicInputRouter {
    kernel;
    container;
    eventTarget;
    registry;
    hoveredNode = null;
    capturedNode = null;
    downNode = null;
    constructor(kernel, container, registry) {
        this.kernel = kernel;
        this.container = container;
        this.eventTarget = container === document.body ? window : container;
        this.registry = registry;
        this.eventTarget.addEventListener("pointerdown", this.handlePointerDown);
        this.eventTarget.addEventListener("pointermove", this.handlePointerMove);
        this.eventTarget.addEventListener("pointerup", this.handlePointerUp);
        this.eventTarget.addEventListener("wheel", this.handleWheel, { passive: false });
    }
    getViewportCoords(clientX, clientY) {
        if (this.container === document.body) {
            return { x: clientX, y: clientY };
        }
        const rect = this.container.getBoundingClientRect();
        return {
            x: clientX - rect.left,
            y: clientY - rect.top,
        };
    }
    isNodeTreeVisible(node) {
        const flags = this.kernel.soa.flags;
        let cur = node;
        while (cur) {
            if ((flags[cur.id] & 1 /* NodeFlags.VISIBLE */) === 0)
                return false;
            cur = cur.parent;
        }
        return true;
    }
    hasHandlers(node) {
        return Boolean(node.onClick ||
            node.onPointerDown ||
            node.onPointerMove ||
            node.onPointerUp ||
            node.onPointerEnter ||
            node.onPointerLeave ||
            node.onWheel ||
            (this.kernel.soa.flags[node.id] & 32 /* NodeFlags.INTERACTIVE */) !== 0);
    }
    isPointInsideNode(node, x, y) {
        const { posX, posY, width, height } = this.kernel.soa;
        const id = node.id;
        const nx = posX[id];
        const ny = posY[id];
        const nw = width[id];
        const nh = height[id];
        if (nw <= 0 || nh <= 0)
            return false;
        if (x < nx || x > nx + nw || y < ny || y > ny + nh)
            return false;
        // Respect ancestor clip bounds (e.g. ScrollBox or KineticMatrixPad)
        let p = node.parent;
        while (p) {
            if (p.clipChildren) {
                const px = posX[p.id];
                const py = posY[p.id];
                const pw = width[p.id];
                const ph = height[p.id];
                if (x < px || x > px + pw || y < py || y > py + ph)
                    return false;
            }
            p = p.parent;
        }
        return true;
    }
    hitTestNode(x, y) {
        // 1. Fast path via C++ WASM SIMD128 SDF hit-test
        const wasmHitId = this.kernel.hitTest(x, y);
        if (wasmHitId !== INVALID_NODE) {
            const candidate = this.registry.get(wasmHitId);
            if (candidate &&
                this.isNodeTreeVisible(candidate) &&
                this.isPointInsideNode(candidate, x, y)) {
                return candidate;
            }
        }
        // 2. Fallback reverse-paint-order scan across registered nodes
        const nodes = Array.from(this.registry.values());
        for (let i = nodes.length - 1; i >= 0; i--) {
            const node = nodes[i];
            if (!this.hasHandlers(node))
                continue;
            if (!this.isNodeTreeVisible(node))
                continue;
            if (this.isPointInsideNode(node, x, y)) {
                return node;
            }
        }
        return null;
    }
    dispatchPointer(target, x, y, button, buttons, pickHandler) {
        const { posX, posY } = this.kernel.soa;
        let stopped = false;
        let cur = target;
        while (cur && !stopped) {
            const fn = pickHandler(cur);
            if (fn) {
                const id = cur.id;
                const ev = {
                    nodeId: id,
                    target,
                    x,
                    y,
                    localX: x - posX[id],
                    localY: y - posY[id],
                    button,
                    buttons,
                    stopPropagation() {
                        stopped = true;
                    },
                };
                fn(ev);
            }
            cur = cur.parent;
        }
    }
    isNativeFormElement(target) {
        if (!(target instanceof HTMLElement))
            return false;
        const tag = target.tagName;
        return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
    }
    handlePointerDown = (e) => {
        if (this.isNativeFormElement(e.target))
            return;
        const { x, y } = this.getViewportCoords(e.clientX, e.clientY);
        const hit = this.hitTestNode(x, y);
        this.downNode = hit;
        this.capturedNode = hit;
        if (hit) {
            this.dispatchPointer(hit, x, y, e.button, e.buttons, (n) => n.onPointerDown);
        }
    };
    handlePointerMove = (e) => {
        const { x, y } = this.getViewportCoords(e.clientX, e.clientY);
        const hoverHit = this.hitTestNode(x, y);
        if (hoverHit !== this.hoveredNode) {
            if (this.hoveredNode) {
                this.dispatchPointer(this.hoveredNode, x, y, e.button, e.buttons, (n) => n.onPointerLeave);
            }
            this.hoveredNode = hoverHit;
            if (this.hoveredNode) {
                this.dispatchPointer(this.hoveredNode, x, y, e.button, e.buttons, (n) => n.onPointerEnter);
            }
        }
        const activeTarget = this.capturedNode ?? hoverHit;
        if (activeTarget) {
            this.container.style.cursor =
                activeTarget.tag === "split-divider"
                    ? "ew-resize"
                    : activeTarget.tag === "input"
                        ? "text"
                        : "pointer";
            this.dispatchPointer(activeTarget, x, y, e.button, e.buttons, (n) => n.onPointerMove);
        }
        else {
            this.container.style.cursor = "default";
        }
    };
    handlePointerUp = (e) => {
        const { x, y } = this.getViewportCoords(e.clientX, e.clientY);
        const upHit = this.hitTestNode(x, y);
        const activeTarget = this.capturedNode ?? upHit;
        if (activeTarget) {
            this.dispatchPointer(activeTarget, x, y, e.button, e.buttons, (n) => n.onPointerUp);
        }
        if (this.downNode && upHit) {
            // Fire onClick if pointer was released on the same node or inside it
            let isSameOrDescendant = false;
            let cur = upHit;
            while (cur) {
                if (cur === this.downNode) {
                    isSameOrDescendant = true;
                    break;
                }
                cur = cur.parent;
            }
            if (isSameOrDescendant) {
                this.dispatchPointer(this.downNode, x, y, e.button, e.buttons, (n) => n.onClick);
            }
        }
        this.downNode = null;
        this.capturedNode = null;
    };
    handleWheel = (e) => {
        const { x, y } = this.getViewportCoords(e.clientX, e.clientY);
        const hit = this.hitTestNode(x, y);
        if (!hit)
            return;
        let stopped = false;
        let cur = hit;
        while (cur && !stopped) {
            if (cur.onWheel) {
                e.preventDefault();
                const ev = {
                    nodeId: cur.id,
                    target: hit,
                    x,
                    y,
                    deltaX: e.deltaX,
                    deltaY: e.deltaY,
                    stopPropagation() {
                        stopped = true;
                    },
                };
                cur.onWheel(ev);
            }
            cur = cur.parent;
        }
    };
    dispose() {
        this.eventTarget.removeEventListener("pointerdown", this.handlePointerDown);
        this.eventTarget.removeEventListener("pointermove", this.handlePointerMove);
        this.eventTarget.removeEventListener("pointerup", this.handlePointerUp);
        this.eventTarget.removeEventListener("wheel", this.handleWheel);
    }
}
