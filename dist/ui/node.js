import { INVALID_NODE, } from "../bridge/index.js";
export class IridicNode {
    id;
    kernel;
    tag;
    parent = null;
    children = [];
    clipChildren = false;
    scrollX = 0;
    scrollY = 0;
    maxScrollY = 0;
    borderColor = null;
    borderWidth = 1;
    textSpec = null;
    canvasPainter = null;
    threeViewport = null;
    domElement = null;
    /** Executed right after solveLayout() so composite controls stay locked to parent bounds. */
    onAfterLayout;
    /** Executed every animation frame with delta time, elapsed seconds, and current SoA bounds. */
    onFrame;
    onClick;
    onPointerEnter;
    onPointerLeave;
    onPointerDown;
    onPointerMove;
    onPointerUp;
    onWheel;
    disposers = [];
    disposed = false;
    wantsInteractive = false;
    constructor(kernel, id, tag = "box") {
        this.kernel = kernel;
        this.id = id;
        this.tag = tag;
    }
    addDisposer(fn) {
        if (fn)
            this.disposers.push(fn);
    }
    add(...children) {
        for (const child of children) {
            if (!child)
                continue;
            child.parent = this;
            this.children.push(child);
            this.kernel.soa.parentId[child.id] = this.id;
            this.kernel.soa.flags[child.id] |= 64 /* NodeFlags.LAYOUT_DIRTY */;
        }
        return this;
    }
    runAfterLayout() {
        this.onAfterLayout?.();
        for (const child of this.children) {
            child.runAfterLayout();
        }
    }
    runFrame(dt, elapsed) {
        if ((this.kernel.soa.flags[this.id] & 1 /* NodeFlags.VISIBLE */) === 0)
            return;
        if (this.onFrame) {
            this.onFrame(dt, elapsed, this.getBounds());
        }
        for (const child of this.children) {
            child.runFrame(dt, elapsed);
        }
    }
    setVisible(visible) {
        const flags = this.kernel.soa.flags;
        if (visible) {
            flags[this.id] |= 1 /* NodeFlags.VISIBLE */ | 2 /* NodeFlags.DIRTY */;
            if (this.wantsInteractive) {
                flags[this.id] |= 32 /* NodeFlags.INTERACTIVE */;
            }
        }
        else {
            flags[this.id] &= ~(1 /* NodeFlags.VISIBLE */ | 32 /* NodeFlags.INTERACTIVE */);
            flags[this.id] |= 2 /* NodeFlags.DIRTY */;
        }
        for (const child of this.children) {
            child.setVisible(visible);
        }
        return this;
    }
    setInteractive(interactive) {
        this.wantsInteractive = interactive;
        const isVisible = (this.kernel.soa.flags[this.id] & 1 /* NodeFlags.VISIBLE */) !== 0;
        if (interactive && isVisible) {
            this.kernel.soa.flags[this.id] |= 32 /* NodeFlags.INTERACTIVE */;
        }
        else {
            this.kernel.soa.flags[this.id] &= ~32 /* NodeFlags.INTERACTIVE */;
        }
        return this;
    }
    setAnchor(anchor, offX, offY, flexGap) {
        const { soa } = this.kernel;
        soa.anchorFlags[this.id] = anchor;
        if (offX !== undefined)
            soa.offsetX[this.id] = offX;
        if (offY !== undefined)
            soa.offsetY[this.id] = offY;
        if (flexGap !== undefined)
            soa.flexGap[this.id] = flexGap;
        soa.flags[this.id] |= 64 /* NodeFlags.LAYOUT_DIRTY */;
        return this;
    }
    springTo(tx, ty, stiffness, damping) {
        this.kernel.animateTo(this.id, tx, ty, stiffness, damping);
        return this;
    }
    getBounds() {
        const { posX, posY, width, height } = this.kernel.soa;
        return {
            x: posX[this.id],
            y: posY[this.id],
            w: width[this.id],
            h: height[this.id],
        };
    }
    dispose() {
        if (this.disposed)
            return;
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
        this.kernel.soa.flags[this.id] = 0 /* NodeFlags.NONE */;
        this.kernel.soa.parentId[this.id] = INVALID_NODE;
    }
}
