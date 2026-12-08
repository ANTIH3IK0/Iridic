function createSemanticElement(tag) {
    switch (tag) {
        case "heading":
            return document.createElement("h2");
        case "button": {
            const el = document.createElement("button");
            el.type = "button";
            el.tabIndex = -1;
            return el;
        }
        case "badge": {
            const el = document.createElement("span");
            el.setAttribute("role", "status");
            return el;
        }
        case "toggle-label":
            return document.createElement("label");
        default:
            return document.createElement("span");
    }
}
function isSelectableTextNode(node, flags) {
    if ((flags & 32 /* NodeFlags.INTERACTIVE */) !== 0)
        return false;
    if (node.onClick ||
        node.onPointerDown ||
        node.onPointerMove ||
        node.onPointerUp) {
        return false;
    }
    return node.tag === "text" || node.tag === "heading";
}
export class IridicDomLayer {
    host;
    portals = new Map();
    textNodes = new Map();
    constructor(container) {
        this.host = document.createElement("div");
        this.host.style.cssText =
            "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:3;overflow:hidden;";
        container.appendChild(this.host);
    }
    mountPortal(node, el) {
        el.style.position = "absolute";
        el.style.left = "0px";
        el.style.top = "0px";
        el.style.margin = "0";
        el.style.boxSizing = "border-box";
        el.style.pointerEvents = "auto";
        el.style.willChange = "transform";
        this.host.appendChild(el);
        this.portals.set(node.id, { node, el });
    }
    unmountPortal(nodeId) {
        const entry = this.portals.get(nodeId);
        if (entry) {
            entry.el.remove();
            this.portals.delete(nodeId);
        }
    }
    sync(kernel, roots) {
        const { posX, posY, width, height, flags } = kernel.soa;
        // 1. Sync explicit interactive DOM portals (inputs, drag bars, custom DOM mounts)
        for (const [id, { el }] of this.portals) {
            const visible = (flags[id] & 1 /* NodeFlags.VISIBLE */) !== 0;
            if (!visible) {
                if (el.style.display !== "none")
                    el.style.display = "none";
                continue;
            }
            if (el.style.display !== "block")
                el.style.display = "block";
            el.style.width = `${Math.max(0, width[id])}px`;
            el.style.height = `${Math.max(0, height[id])}px`;
            el.style.transform = `translate3d(${posX[id]}px, ${posY[id]}px, 0)`;
        }
        if (!roots)
            return;
        // Detect if a top-level modal backdrop is open so background DOM text dims cleanly
        let activeModalRootIndex = -1;
        for (let i = 0; i < roots.length; i++) {
            const r = roots[i];
            if (r.tag === "modal-backdrop" &&
                (flags[r.id] & 1 /* NodeFlags.VISIBLE */) !== 0) {
                activeModalRootIndex = i;
            }
        }
        const visitedIds = new Set();
        let paintOrder = 1;
        const vw = kernel.viewport.width;
        const vh = kernel.viewport.height;
        const visit = (node, ancestorVisible, dimmed, clipL, clipT, clipR, clipB) => {
            const id = node.id;
            const isVisible = ancestorVisible && (flags[id] & 1 /* NodeFlags.VISIBLE */) !== 0;
            const x = posX[id];
            const y = posY[id];
            const w = width[id];
            const h = height[id];
            if (node.textSpec) {
                visitedIds.add(id);
                const t = node.textSpec;
                let entry = this.textNodes.get(id);
                if (!entry) {
                    const el = createSemanticElement(node.tag);
                    const selectable = isSelectableTextNode(node, flags[id]);
                    el.style.cssText = [
                        "position:absolute",
                        "left:0px",
                        "top:0px",
                        "margin:0",
                        "background:transparent",
                        "border:none",
                        "outline:none",
                        "box-shadow:none",
                        "appearance:none",
                        "-webkit-appearance:none",
                        "box-sizing:border-box",
                        "display:flex",
                        "overflow:hidden",
                        "will-change:transform",
                        selectable
                            ? "pointer-events:auto;user-select:text;-webkit-user-select:text;cursor:text;"
                            : "pointer-events:none;user-select:none;-webkit-user-select:none;",
                    ].join(";");
                    const span = document.createElement("span");
                    span.style.cssText =
                        "display:block;max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;";
                    el.appendChild(span);
                    this.host.appendChild(el);
                    entry = {
                        el,
                        span,
                        visible: true,
                        content: "",
                        color: "",
                        fontSize: 0,
                        fontFamily: "",
                        fontWeight: 0,
                        align: "left",
                        baseline: "middle",
                        paddingX: -1,
                        paddingY: -1,
                        x: Number.NaN,
                        y: Number.NaN,
                        w: Number.NaN,
                        h: Number.NaN,
                        clipPath: "",
                        zIndex: -1,
                        dimmed: false,
                    };
                    this.textNodes.set(id, entry);
                }
                const withinClip = isVisible &&
                    t.content.length > 0 &&
                    w > 0 &&
                    h > 0 &&
                    x + w > clipL &&
                    x < clipR &&
                    y + h > clipT &&
                    y < clipB;
                if (!withinClip) {
                    if (entry.visible) {
                        entry.el.style.display = "none";
                        entry.visible = false;
                    }
                }
                else {
                    if (!entry.visible) {
                        entry.el.style.display = "flex";
                        entry.visible = true;
                    }
                    if (entry.content !== t.content) {
                        entry.span.textContent = t.content;
                        entry.content = t.content;
                    }
                    if (entry.color !== t.color) {
                        entry.el.style.color = t.color;
                        entry.color = t.color;
                    }
                    if (entry.fontSize !== t.fontSize ||
                        entry.fontFamily !== t.fontFamily ||
                        entry.fontWeight !== t.fontWeight) {
                        entry.el.style.font = `${t.fontWeight} ${t.fontSize}px ${t.fontFamily}`;
                        entry.fontSize = t.fontSize;
                        entry.fontFamily = t.fontFamily;
                        entry.fontWeight = t.fontWeight;
                    }
                    if (entry.align !== t.align ||
                        entry.baseline !== t.baseline ||
                        entry.paddingX !== t.paddingX ||
                        entry.paddingY !== t.paddingY) {
                        entry.el.style.alignItems =
                            t.baseline === "middle" ? "center" : "flex-start";
                        entry.el.style.justifyContent =
                            t.align === "center"
                                ? "center"
                                : t.align === "right"
                                    ? "flex-end"
                                    : "flex-start";
                        entry.el.style.padding =
                            t.baseline === "middle"
                                ? `0 ${t.paddingX}px`
                                : `${t.paddingY}px ${t.paddingX}px`;
                        entry.align = t.align;
                        entry.baseline = t.baseline;
                        entry.paddingX = t.paddingX;
                        entry.paddingY = t.paddingY;
                    }
                    if (entry.x !== x || entry.y !== y) {
                        entry.el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
                        entry.x = x;
                        entry.y = y;
                    }
                    if (entry.w !== w || entry.h !== h) {
                        entry.el.style.width = `${w}px`;
                        entry.el.style.height = `${h}px`;
                        entry.w = w;
                        entry.h = h;
                    }
                    const insT = Math.max(0, clipT - y);
                    const insR = Math.max(0, x + w - clipR);
                    const insB = Math.max(0, y + h - clipB);
                    const insL = Math.max(0, clipL - x);
                    const nextClip = insT > 0 || insR > 0 || insB > 0 || insL > 0
                        ? `inset(${insT}px ${insR}px ${insB}px ${insL}px)`
                        : "";
                    if (entry.clipPath !== nextClip) {
                        entry.el.style.clipPath = nextClip;
                        entry.clipPath = nextClip;
                    }
                    const z = paintOrder++;
                    if (entry.zIndex !== z) {
                        entry.el.style.zIndex = String(z);
                        entry.zIndex = z;
                    }
                    if (entry.dimmed !== dimmed) {
                        entry.el.style.opacity = dimmed ? "0.2" : "1";
                        entry.dimmed = dimmed;
                    }
                }
            }
            let nextClipL = clipL;
            let nextClipT = clipT;
            let nextClipR = clipR;
            let nextClipB = clipB;
            if (node.clipChildren) {
                nextClipL = Math.max(clipL, x);
                nextClipT = Math.max(clipT, y);
                nextClipR = Math.min(clipR, x + w);
                nextClipB = Math.min(clipB, y + h);
            }
            for (const child of node.children) {
                visit(child, isVisible, dimmed, nextClipL, nextClipT, nextClipR, nextClipB);
            }
        };
        for (let i = 0; i < roots.length; i++) {
            const isOccludedByModal = activeModalRootIndex >= 0 && i < activeModalRootIndex;
            visit(roots[i], true, isOccludedByModal, 0, 0, vw, vh);
        }
        // Prune DOM elements belonging to disposed nodes
        for (const [id, entry] of this.textNodes) {
            if (!visitedIds.has(id)) {
                entry.el.remove();
                this.textNodes.delete(id);
            }
        }
    }
    dispose() {
        for (const [, { el }] of this.portals) {
            el.remove();
        }
        this.portals.clear();
        for (const [, entry] of this.textNodes) {
            entry.el.remove();
        }
        this.textNodes.clear();
        this.host.remove();
    }
}
