import { bindProp } from "./signals.js";
import { IridicTheme, resolveColor } from "./theme.js";
let measureCtx = null;
function measureTextWidth(text, fontWeight, fontSize, fontFamily) {
    if (typeof document === "undefined") {
        return Math.ceil(text.length * fontSize * 0.6);
    }
    if (!measureCtx) {
        measureCtx = document.createElement("canvas").getContext("2d");
    }
    if (!measureCtx) {
        return Math.ceil(text.length * fontSize * 0.6);
    }
    measureCtx.font = `${fontWeight} ${fontSize}px ${fontFamily}`;
    return Math.ceil(measureCtx.measureText(text).width);
}
export function createBox(spawner, tag, props = {}, children = []) {
    let flags = 1 /* NodeFlags.VISIBLE */;
    if (props.glass)
        flags |= 8 /* NodeFlags.GLASS_BLUR */;
    if (props.shadow)
        flags |= 16 /* NodeFlags.SDF_SHADOW */;
    if (props.interactive || props.onClick || props.onPointerEnter || props.onPointerDown) {
        flags |= 32 /* NodeFlags.INTERACTIVE */;
    }
    const node = spawner.createRawNode(tag, {
        anchor: props.anchor ?? 0 /* AnchorFlags.NONE */,
        x: 0,
        y: 0,
        width: 120,
        height: 40,
        radius: 0,
        blur: props.glass ? 14 : 0,
        rgba: resolveColor(IridicTheme.colors.surface1, props.alpha),
        flags,
    });
    const { soa } = node.kernel;
    if (props.spring) {
        soa.stiffness[node.id] = props.spring.stiffness;
        soa.damping[node.id] = props.spring.damping;
    }
    node.clipChildren = props.clip ?? false;
    node.onClick = props.onClick;
    node.onPointerEnter = props.onPointerEnter;
    node.onPointerLeave = props.onPointerLeave;
    node.onPointerDown = props.onPointerDown;
    node.onPointerMove = props.onPointerMove;
    node.onPointerUp = props.onPointerUp;
    node.onWheel = props.onWheel;
    node.addDisposer(bindProp(props.x, (v) => {
        soa.offsetX[node.id] = v;
        soa.posX[node.id] = v;
        soa.targetX[node.id] = v;
        soa.flags[node.id] |= 64 /* NodeFlags.LAYOUT_DIRTY */;
    }));
    node.addDisposer(bindProp(props.y, (v) => {
        soa.offsetY[node.id] = v;
        soa.posY[node.id] = v;
        soa.targetY[node.id] = v;
        soa.flags[node.id] |= 64 /* NodeFlags.LAYOUT_DIRTY */;
    }));
    node.addDisposer(bindProp(props.width, (v) => {
        soa.width[node.id] = v;
        soa.flags[node.id] |= 64 /* NodeFlags.LAYOUT_DIRTY */;
    }));
    node.addDisposer(bindProp(props.height, (v) => {
        soa.height[node.id] = v;
        soa.flags[node.id] |= 64 /* NodeFlags.LAYOUT_DIRTY */;
    }));
    node.addDisposer(bindProp(props.gap, (v) => {
        soa.flexGap[node.id] = v;
        soa.flags[node.id] |= 64 /* NodeFlags.LAYOUT_DIRTY */;
    }));
    node.addDisposer(bindProp(props.bg, (c) => {
        soa.rgba[node.id] = resolveColor(c, props.alpha);
        soa.flags[node.id] |= 2 /* NodeFlags.DIRTY */;
    }));
    node.addDisposer(bindProp(props.radius, (r) => {
        soa.cornerRadius[node.id] = r;
        soa.flags[node.id] |= 2 /* NodeFlags.DIRTY */;
    }));
    node.addDisposer(bindProp(props.blur, (b) => {
        soa.blurStrength[node.id] = b;
        soa.flags[node.id] |= 2 /* NodeFlags.DIRTY */;
    }));
    node.addDisposer(bindProp(props.visible, (vis) => {
        node.setVisible(vis);
    }));
    node.borderWidth = props.borderWidth ?? 1;
    node.addDisposer(bindProp(props.borderColor, (bc) => {
        node.borderColor = bc;
    }));
    if (children.length > 0) {
        node.add(...children);
    }
    return node;
}
export function createRow(spawner, props = {}, children = []) {
    return createBox(spawner, "row", {
        bg: "#00000000",
        gap: 12,
        ...props,
        anchor: (props.anchor ?? 0 /* AnchorFlags.NONE */) | 64 /* AnchorFlags.FLEX_ROW */,
    }, children);
}
export function createCol(spawner, props = {}, children = []) {
    return createBox(spawner, "col", {
        bg: "#00000000",
        gap: 12,
        ...props,
        anchor: (props.anchor ?? 0 /* AnchorFlags.NONE */) | 128 /* AnchorFlags.FLEX_COL */,
    }, children);
}
export function createStack(spawner, props = {}, children = []) {
    return createBox(spawner, "stack", {
        bg: "#00000000",
        ...props,
    }, children);
}
export function createScrollBox(spawner, props = {}, children = []) {
    const speed = props.scrollSpeed ?? 36;
    const gap = props.gap ?? 10;
    const viewport = createBox(spawner, "scroll-box", {
        bg: IridicTheme.colors.surface0,
        radius: IridicTheme.radii.md,
        clip: true,
        interactive: true,
        ...props,
    });
    const inner = createCol(spawner, {
        x: 12,
        y: 12,
        width: props.width,
        height: props.contentHeight ?? 800,
        gap,
        bg: "#00000000",
    }, children);
    viewport.add(inner);
    const computeContentHeight = () => {
        if (props.contentHeight !== undefined)
            return inner.getBounds().h;
        const { soa } = inner.kernel;
        let total = 24;
        const g = soa.flexGap[inner.id];
        for (let i = 0; i < inner.children.length; i++) {
            total += soa.height[inner.children[i].id] + (i > 0 ? g : 0);
        }
        soa.height[inner.id] = total;
        return total;
    };
    viewport.onAfterLayout = () => {
        const viewB = viewport.getBounds();
        const { soa } = viewport.kernel;
        soa.width[inner.id] = Math.max(0, viewB.w - 24);
        computeContentHeight();
    };
    viewport.onWheel = (ev) => {
        const viewH = viewport.getBounds().h;
        const innerH = computeContentHeight();
        const maxScroll = Math.max(0, innerH - viewH);
        viewport.scrollY = Math.max(0, Math.min(maxScroll, viewport.scrollY + Math.sign(ev.deltaY) * speed));
        const { soa } = viewport.kernel;
        soa.offsetY[inner.id] = 12 - viewport.scrollY;
        soa.flags[inner.id] |= 64 /* NodeFlags.LAYOUT_DIRTY */;
        viewport.kernel.solveLayout();
        ev.stopPropagation();
    };
    return viewport;
}
export function createText(spawner, props) {
    const size = props.size ?? 14;
    const weight = props.weight ?? 400;
    const fontFamily = props.mono ? IridicTheme.fonts.mono : IridicTheme.fonts.sans;
    const paddingX = props.paddingX ?? 0;
    const autoWidth = props.width === undefined;
    const node = createBox(spawner, "text", {
        bg: "#00000000",
        height: size + 8,
        width: 120,
        ...props,
    });
    node.textSpec = {
        content: "",
        color: IridicTheme.colors.textPrimary,
        fontSize: size,
        fontFamily,
        fontWeight: weight,
        align: props.align ?? "left",
        baseline: "middle",
        paddingX,
        paddingY: props.paddingY ?? 0,
        autoWidth,
    };
    node.addDisposer(bindProp(props.text, (val) => {
        if (node.textSpec) {
            node.textSpec.content = val;
            if (node.textSpec.autoWidth) {
                node.kernel.soa.width[node.id] =
                    measureTextWidth(val, weight, size, fontFamily) + paddingX * 2 + 4;
            }
        }
    }));
    node.addDisposer(bindProp(props.color, (c) => {
        if (node.textSpec)
            node.textSpec.color = c;
    }));
    return node;
}
export function createHeading(spawner, props) {
    return createText(spawner, {
        size: 20,
        weight: 700,
        color: IridicTheme.colors.textPrimary,
        ...props,
    });
}
export function createBadge(spawner, props) {
    const autoWidth = props.width === undefined;
    const badge = createBox(spawner, "badge", {
        width: 120,
        height: 26,
        radius: IridicTheme.radii.pill,
        bg: props.accent ?? IridicTheme.colors.surface2,
        ...props,
    });
    badge.textSpec = {
        content: "",
        color: props.textColor ?? IridicTheme.colors.accentCyan,
        fontSize: 11,
        fontFamily: IridicTheme.fonts.mono,
        fontWeight: 700,
        align: "center",
        baseline: "middle",
        paddingX: 12,
        paddingY: 0,
        autoWidth,
    };
    badge.addDisposer(bindProp(props.text, (v) => {
        if (badge.textSpec) {
            badge.textSpec.content = v;
            if (autoWidth) {
                badge.kernel.soa.width[badge.id] =
                    measureTextWidth(v, 700, 11, IridicTheme.fonts.mono) + 24;
            }
        }
    }));
    return badge;
}
export function createDivider(spawner, props = {}) {
    return createBox(spawner, "divider", {
        width: 240,
        height: 1,
        bg: props.color ?? IridicTheme.colors.borderSubtle,
        ...props,
    });
}
