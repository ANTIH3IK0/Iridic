import { AnchorFlags, NodeFlags } from "../bridge/index.js";
import { IridicNode, IridicPointerEvent, IridicWheelEvent } from "./node.js";
import { bindProp, ReactiveProp } from "./signals.js";
import { ColorInput, IridicTheme, resolveColor, SpringPreset } from "./theme.js";

let measureCtx: CanvasRenderingContext2D | null = null;

function measureTextWidth(
  text: string,
  fontWeight: number,
  fontSize: number,
  fontFamily: string
): number {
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

// Inside BoxProps in ui/primitives.ts:
export interface BoxProps {
  x?: ReactiveProp<number>;
  y?: ReactiveProp<number>;
  width?: ReactiveProp<number>;
  height?: ReactiveProp<number>;
  anchor?: AnchorFlags | number;
  gap?: ReactiveProp<number>;
  bg?: ReactiveProp<ColorInput>;
  alpha?: number;
  borderColor?: ReactiveProp<string>;
  borderWidth?: number;
  radius?: ReactiveProp<number>;
  blur?: ReactiveProp<number>;
  glass?: boolean;
  shadow?: boolean;
  interactive?: boolean;
  visible?: ReactiveProp<boolean>;
  clip?: boolean;
  spring?: SpringPreset;
  onClick?: (ev: IridicPointerEvent) => void;
  onPointerEnter?: (ev: IridicPointerEvent) => void;
  onPointerLeave?: (ev: IridicPointerEvent) => void;
  onPointerDown?: (ev: IridicPointerEvent) => void;
  onPointerMove?: (ev: IridicPointerEvent) => void;
  onPointerUp?: (ev: IridicPointerEvent) => void;
  onWheel?: (ev: IridicWheelEvent) => void;
}

export type ChildList = (IridicNode | null | undefined | false)[];

export interface NodeSpawner {
  createRawNode(
    tag: string,
    params: {
      anchor?: AnchorFlags | number;
      x?: number;
      y?: number;
      width: number;
      height: number;
      radius?: number;
      blur?: number;
      rgba: number;
      flags?: NodeFlags | number;
    }
  ): IridicNode;
}

export function createBox(
  spawner: NodeSpawner,
  tag: string,
  props: BoxProps = {},
  children: ChildList = []
): IridicNode {
  let flags = NodeFlags.VISIBLE;
  if (props.glass) flags |= NodeFlags.GLASS_BLUR;
  if (props.shadow) flags |= NodeFlags.SDF_SHADOW;
  if (props.interactive || props.onClick || props.onPointerEnter || props.onPointerDown) {
    flags |= NodeFlags.INTERACTIVE;
  }

  const node = spawner.createRawNode(tag, {
    anchor: props.anchor ?? AnchorFlags.NONE,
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

  node.addDisposer(
    bindProp(props.x, (v) => {
      soa.offsetX[node.id] = v;
      soa.posX[node.id] = v;
      soa.targetX[node.id] = v;
      soa.flags[node.id] |= NodeFlags.LAYOUT_DIRTY;
    })
  );
  node.addDisposer(
    bindProp(props.y, (v) => {
      soa.offsetY[node.id] = v;
      soa.posY[node.id] = v;
      soa.targetY[node.id] = v;
      soa.flags[node.id] |= NodeFlags.LAYOUT_DIRTY;
    })
  );
  node.addDisposer(
    bindProp(props.width, (v) => {
      soa.width[node.id] = v;
      soa.flags[node.id] |= NodeFlags.LAYOUT_DIRTY;
    })
  );
  node.addDisposer(
    bindProp(props.height, (v) => {
      soa.height[node.id] = v;
      soa.flags[node.id] |= NodeFlags.LAYOUT_DIRTY;
    })
  );
  node.addDisposer(
    bindProp(props.gap, (v) => {
      soa.flexGap[node.id] = v;
      soa.flags[node.id] |= NodeFlags.LAYOUT_DIRTY;
    })
  );
  node.addDisposer(
    bindProp(props.bg, (c) => {
      soa.rgba[node.id] = resolveColor(c, props.alpha);
      soa.flags[node.id] |= NodeFlags.DIRTY;
    })
  );
  node.addDisposer(
    bindProp(props.radius, (r) => {
      soa.cornerRadius[node.id] = r;
      soa.flags[node.id] |= NodeFlags.DIRTY;
    })
  );
  node.addDisposer(
    bindProp(props.blur, (b) => {
      soa.blurStrength[node.id] = b;
      soa.flags[node.id] |= NodeFlags.DIRTY;
    })
  );
  node.addDisposer(
    bindProp(props.visible, (vis) => {
      node.setVisible(vis);
    })
  );
  node.borderWidth = props.borderWidth ?? 1;
  node.addDisposer(
    bindProp(props.borderColor, (bc) => {
      node.borderColor = bc;
    })
  );

  if (children.length > 0) {
    node.add(...children);
  }

  return node;
}

export function createRow(
  spawner: NodeSpawner,
  props: BoxProps = {},
  children: ChildList = []
): IridicNode {
  return createBox(
    spawner,
    "row",
    {
      bg: "#00000000",
      gap: 12,
      ...props,
      anchor: (props.anchor ?? AnchorFlags.NONE) | AnchorFlags.FLEX_ROW,
    },
    children
  );
}

export function createCol(
  spawner: NodeSpawner,
  props: BoxProps = {},
  children: ChildList = []
): IridicNode {
  return createBox(
    spawner,
    "col",
    {
      bg: "#00000000",
      gap: 12,
      ...props,
      anchor: (props.anchor ?? AnchorFlags.NONE) | AnchorFlags.FLEX_COL,
    },
    children
  );
}

export function createStack(
  spawner: NodeSpawner,
  props: BoxProps = {},
  children: ChildList = []
): IridicNode {
  return createBox(
    spawner,
    "stack",
    {
      bg: "#00000000",
      ...props,
    },
    children
  );
}

export interface ScrollBoxProps extends BoxProps {
  contentHeight?: ReactiveProp<number>;
  scrollSpeed?: number;
}

export function createScrollBox(
  spawner: NodeSpawner,
  props: ScrollBoxProps = {},
  children: ChildList = []
): IridicNode {
  const speed = props.scrollSpeed ?? 36;
  const gap = props.gap ?? 10;
  const viewport = createBox(spawner, "scroll-box", {
    bg: IridicTheme.colors.surface0,
    radius: IridicTheme.radii.md,
    clip: true,
    interactive: true,
    ...props,
  });

  const inner = createCol(
    spawner,
    {
      x: 12,
      y: 12,
      width: props.width,
      height: props.contentHeight ?? 800,
      gap,
      bg: "#00000000",
    },
    children
  );

  viewport.add(inner);

  const computeContentHeight = () => {
    if (props.contentHeight !== undefined) return inner.getBounds().h;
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
    viewport.scrollY = Math.max(
      0,
      Math.min(maxScroll, viewport.scrollY + Math.sign(ev.deltaY) * speed)
    );
    const { soa } = viewport.kernel;
    soa.offsetY[inner.id] = 12 - viewport.scrollY;
    soa.flags[inner.id] |= NodeFlags.LAYOUT_DIRTY;
    viewport.kernel.solveLayout();
    ev.stopPropagation();
  };

  return viewport;
}

export interface TextProps extends Omit<BoxProps, "bg"> {
  text: ReactiveProp<string>;
  color?: ReactiveProp<string>;
  size?: number;
  weight?: number;
  mono?: boolean;
  align?: "left" | "center" | "right";
  paddingX?: number;
  paddingY?: number;
}

export function createText(
  spawner: NodeSpawner,
  props: TextProps
): IridicNode {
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

  node.addDisposer(
    bindProp(props.text, (val) => {
      if (node.textSpec) {
        node.textSpec.content = val;
        if (node.textSpec.autoWidth) {
          node.kernel.soa.width[node.id] =
            measureTextWidth(val, weight, size, fontFamily) + paddingX * 2 + 4;
        }
      }
    })
  );
  node.addDisposer(
    bindProp(props.color, (c) => {
      if (node.textSpec) node.textSpec.color = c;
    })
  );

  return node;
}

export function createHeading(
  spawner: NodeSpawner,
  props: TextProps
): IridicNode {
  return createText(spawner, {
    size: 20,
    weight: 700,
    color: IridicTheme.colors.textPrimary,
    ...props,
  });
}

export interface BadgeProps extends BoxProps {
  text: ReactiveProp<string>;
  accent?: ReactiveProp<ColorInput>;
  textColor?: string;
}

export function createBadge(
  spawner: NodeSpawner,
  props: BadgeProps
): IridicNode {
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

  badge.addDisposer(
    bindProp(props.text, (v) => {
      if (badge.textSpec) {
        badge.textSpec.content = v;
        if (autoWidth) {
          badge.kernel.soa.width[badge.id] =
            measureTextWidth(v, 700, 11, IridicTheme.fonts.mono) + 24;
        }
      }
    })
  );

  return badge;
}

export interface DividerProps extends BoxProps {
  color?: ReactiveProp<ColorInput>;
}

export function createDivider(
  spawner: NodeSpawner,
  props: DividerProps = {}
): IridicNode {
  return createBox(spawner, "divider", {
    width: 240,
    height: 1,
    bg: props.color ?? IridicTheme.colors.borderSubtle,
    ...props,
  });
}