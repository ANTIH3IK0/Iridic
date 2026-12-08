import { AnchorFlags, NodeFlags } from "../bridge/index.js";
import { IridicDomLayer } from "./dom_layer.js";
import { IridicNode, IridicPointerEvent } from "./node.js";
import {
  BoxProps,
  ChildList,
  createBox,
  createCol,
  createRow,
  createStack,
  NodeSpawner,
} from "./primitives.js";
import {
  bindProp,
  effect,
  isReactiveSignal,
  ReactiveProp,
  Signal,
  signal,
} from "./signals.js";
import { ColorInput, IridicTheme, resolveColor, Springs } from "./theme.js";

export interface ButtonProps extends BoxProps {
  label: ReactiveProp<string>;
  variant?: "primary" | "ghost" | "danger" | "stark";
  disabled?: ReactiveProp<boolean>;
}

export function createButton(
  spawner: NodeSpawner,
  props: ButtonProps
): IridicNode {
  const variant = props.variant ?? "stark";
  const hovered = signal(false);
  const pressed = signal(false);

  const palette = {
    primary: {
      base: IridicTheme.colors.accentCyan,
      hover: "#38f6ff",
      active: "#06b6d4",
      text: IridicTheme.colors.textInverse,
    },
    danger: {
      base: IridicTheme.colors.accentCrimson,
      hover: "#f87171",
      active: "#dc2626",
      text: IridicTheme.colors.textPrimary,
    },
    ghost: {
      base: "#00000000",
      hover: IridicTheme.colors.surface2,
      active: IridicTheme.colors.surfaceActive,
      text: IridicTheme.colors.textPrimary,
    },
    stark: {
      base: IridicTheme.colors.surface2,
      hover: IridicTheme.colors.surfaceHover,
      active: IridicTheme.colors.surfaceActive,
      text: IridicTheme.colors.textPrimary,
    },
  }[variant];

  const isDisabled = (): boolean => {
    if (props.disabled === undefined) return false;
    if (isReactiveSignal<boolean>(props.disabled)) return props.disabled.value;
    if (typeof props.disabled === "function") {
      return (props.disabled as () => boolean)();
    }
    return props.disabled;
  };

  const resolveBaseBg = (): ColorInput => {
    if (props.bg === undefined) return palette.base;
    if (isReactiveSignal<ColorInput>(props.bg)) return props.bg.value;
    if (typeof props.bg === "function") {
      return (props.bg as () => ColorInput)();
    }
    return props.bg;
  };

  const btn = createBox(spawner, "button", {
    width: 156,
    height: 38,
    radius: IridicTheme.radii.sm,
    shadow: variant === "primary" || variant === "stark",
    interactive: true,
    spring: Springs.snappy,
    ...props,
    bg: () => {
      if (isDisabled()) return IridicTheme.colors.surface0;
      if (pressed.value) return palette.active;
      if (hovered.value) return palette.hover;
      return resolveBaseBg();
    },
  });

  btn.textSpec = {
    content: "",
    color: palette.text,
    fontSize: 13,
    fontFamily: IridicTheme.fonts.mono,
    fontWeight: 600,
    align: "center",
    baseline: "middle",
    paddingX: 12,
    paddingY: 0,
    autoWidth: false,
  };

  btn.addDisposer(
    bindProp(props.label, (txt) => {
      if (btn.textSpec) btn.textSpec.content = txt;
    })
  );

  const userEnter = props.onPointerEnter;
  const userLeave = props.onPointerLeave;
  const userDown = props.onPointerDown;
  const userUp = props.onPointerUp;
  const userClick = props.onClick;

  btn.onPointerEnter = (ev) => {
    if (isDisabled()) return;
    hovered.value = true;
    userEnter?.(ev);
  };
  btn.onPointerLeave = (ev) => {
    hovered.value = false;
    pressed.value = false;
    userLeave?.(ev);
  };
  btn.onPointerDown = (ev) => {
    if (isDisabled()) return;
    pressed.value = true;
    userDown?.(ev);
  };
  btn.onPointerUp = (ev) => {
    pressed.value = false;
    userUp?.(ev);
  };
  btn.onClick = (ev) => {
    if (isDisabled()) return;
    userClick?.(ev);
  };

  return btn;
}

export interface ToggleProps extends BoxProps {
  checked: Signal<boolean>;
  label?: ReactiveProp<string>;
  accent?: ColorInput;
}

export function createToggle(
  spawner: NodeSpawner,
  props: ToggleProps
): IridicNode {
  const accent = props.accent ?? IridicTheme.colors.accentCyan;
  const trackW = 48;
  const trackH = 26;
  const knobSize = 20;

  const toggleState = (ev: IridicPointerEvent) => {
    props.checked.update((v) => !v);
    ev.stopPropagation();
  };

  const row = createRow(spawner, {
    width: props.label ? 240 : trackW,
    height: trackH,
    gap: 10,
    interactive: true,
    ...props,
    onClick: toggleState,
  });

  const track = createBox(spawner, "toggle-track", {
    width: trackW,
    height: trackH,
    radius: IridicTheme.radii.pill,
    interactive: true,
    bg: () =>
      props.checked.value ? accent : IridicTheme.colors.surface2,
    onClick: toggleState,
  });

  const knob = createBox(spawner, "toggle-knob", {
    x: 3,
    y: 3,
    width: knobSize,
    height: knobSize,
    radius: IridicTheme.radii.pill,
    bg: () =>
      props.checked.value
        ? IridicTheme.colors.textInverse
        : IridicTheme.colors.textSecondary,
    spring: Springs.snappy,
  });

  track.add(knob);
  row.add(track);

  let initialized = false;
  const syncKnob = (animate: boolean) => {
    const isOn = props.checked.peek();
    const { soa } = track.kernel;
    const tx = soa.posX[track.id];
    const ty = soa.posY[track.id];
    const offX = isOn ? trackW - knobSize - 3 : 3;
    const targetX = tx + offX;
    const targetY = ty + 3;

    soa.offsetX[knob.id] = offX;
    soa.offsetY[knob.id] = 3;

    if (animate && initialized) {
      knob.springTo(targetX, targetY, 380, 22);
    } else {
      soa.posX[knob.id] = targetX;
      soa.posY[knob.id] = targetY;
      soa.targetX[knob.id] = targetX;
      soa.targetY[knob.id] = targetY;
      soa.flags[knob.id] &= ~NodeFlags.SPRING_ACTIVE;
    }
  };

  row.onAfterLayout = () => {
    syncKnob(false);
    initialized = true;
  };

  row.addDisposer(
    effect(() => {
      void props.checked.value;
      syncKnob(true);
    })
  );

  if (props.label) {
    const lbl = createBox(spawner, "toggle-label", {
      width: 175,
      height: trackH,
      bg: "#00000000",
    });
    lbl.textSpec = {
      content: "",
      color: IridicTheme.colors.textPrimary,
      fontSize: 13,
      fontFamily: IridicTheme.fonts.sans,
      fontWeight: 500,
      align: "left",
      baseline: "middle",
      paddingX: 2,
      paddingY: 0,
      autoWidth: false,
    };
    lbl.addDisposer(
      bindProp(props.label, (v) => {
        if (lbl.textSpec) lbl.textSpec.content = v;
      })
    );
    row.add(lbl);
  }

  return row;
}

export interface SliderProps extends BoxProps {
  value: Signal<number>;
  min?: number;
  max?: number;
  step?: number;
  width?: number;
  accent?: ColorInput;
}

export function createSlider(
  spawner: NodeSpawner,
  props: SliderProps
): IridicNode {
  const min = props.min ?? 0;
  const max = props.max ?? 100;
  const step = props.step ?? 0;
  const width = props.width ?? 220;
  const height = 24;
  const accent = props.accent ?? IridicTheme.colors.accentCyan;

  const root = createStack(spawner, {
    width,
    height,
    interactive: true,
    ...props,
  });

  const track = createBox(spawner, "slider-track", {
    x: 0,
    y: 9,
    width,
    height: 6,
    radius: 3,
    bg: IridicTheme.colors.surface2,
  });

  const fill = createBox(spawner, "slider-fill", {
    x: 0,
    y: 9,
    width: 0,
    height: 6,
    radius: 3,
    bg: accent,
  });

  const thumb = createBox(spawner, "slider-thumb", {
    x: 0,
    y: 4,
    width: 16,
    height: 16,
    radius: 8,
    bg: IridicTheme.colors.textPrimary,
    shadow: true,
  });

  root.add(track, fill, thumb);

  const syncVisuals = () => {
    const v = props.value.peek();
    const { soa } = root.kernel;
    const baseX = soa.posX[root.id];
    const baseY = soa.posY[root.id];
    const curW = soa.width[root.id] || width;
    const t = Math.max(0, Math.min(1, (v - min) / Math.max(1e-6, max - min)));
    const fillW = t * curW;

    soa.width[track.id] = curW;
    soa.posX[track.id] = baseX;
    soa.posY[track.id] = baseY + 9;
    soa.targetX[track.id] = baseX;
    soa.targetY[track.id] = baseY + 9;

    soa.width[fill.id] = fillW;
    soa.posX[fill.id] = baseX;
    soa.posY[fill.id] = baseY + 9;
    soa.targetX[fill.id] = baseX;
    soa.targetY[fill.id] = baseY + 9;

    const thumbOffX = Math.max(0, Math.min(curW - 16, fillW - 8));
    const thumbX = baseX + thumbOffX;
    soa.offsetX[thumb.id] = thumbOffX;
    soa.offsetY[thumb.id] = 4;
    soa.posX[thumb.id] = thumbX;
    soa.targetX[thumb.id] = thumbX;
    soa.posY[thumb.id] = baseY + 4;
    soa.targetY[thumb.id] = baseY + 4;
  };

  const updateFromPointer = (ev: IridicPointerEvent) => {
    const curW = root.kernel.soa.width[root.id] || width;
    const ratio = Math.max(0, Math.min(1, ev.localX / Math.max(1, curW)));
    let next = min + ratio * (max - min);
    if (step > 0) {
      next = Math.round(next / step) * step;
    }
    props.value.set(Math.max(min, Math.min(max, next)));
  };

  root.onPointerDown = (ev) => {
    updateFromPointer(ev);
    ev.stopPropagation();
  };
  root.onPointerMove = (ev) => {
    if ((ev.buttons & 1) !== 0) {
      updateFromPointer(ev);
    }
  };

  root.onAfterLayout = syncVisuals;
  root.addDisposer(
    effect(() => {
      void props.value.value;
      syncVisuals();
    })
  );

  return root;
}

export interface ProgressProps extends BoxProps {
  value: ReactiveProp<number>; // 0..1
  accent?: ColorInput;
}

export function createProgress(
  spawner: NodeSpawner,
  props: ProgressProps
): IridicNode {
  const height = typeof props.height === "number" ? props.height : 8;
  let lastRatio = 0;

  const track = createBox(spawner, "progress-track", {
    width: 220,
    height,
    radius: height * 0.5,
    bg: IridicTheme.colors.surface2,
    ...props,
  });

  const bar = createBox(spawner, "progress-bar", {
    x: 0,
    y: 0,
    width: 0,
    height,
    radius: height * 0.5,
    bg: props.accent ?? IridicTheme.colors.accentCyan,
  });

  track.add(bar);

  const syncBar = () => {
    const { soa } = track.kernel;
    soa.posX[bar.id] = soa.posX[track.id];
    soa.posY[bar.id] = soa.posY[track.id];
    soa.targetX[bar.id] = soa.posX[track.id];
    soa.targetY[bar.id] = soa.posY[track.id];
    soa.width[bar.id] = soa.width[track.id] * lastRatio;
    soa.height[bar.id] = soa.height[track.id];
    soa.flags[bar.id] |= NodeFlags.DIRTY;
  };

  track.onAfterLayout = syncBar;
  track.addDisposer(
    bindProp(props.value, (ratio) => {
      lastRatio = Math.max(0, Math.min(1, ratio));
      syncBar();
    })
  );

  return track;
}

export interface InputProps extends BoxProps {
  value: Signal<string>;
  placeholder?: string;
  password?: boolean;
}

export function createInput(
  spawner: NodeSpawner,
  domLayer: IridicDomLayer,
  props: InputProps
): IridicNode {
  const height = typeof props.height === "number" ? props.height : 38;
  const host = createBox(spawner, "input", {
    width: 240,
    height,
    radius: IridicTheme.radii.sm,
    bg: IridicTheme.colors.surface0,
    ...props,
  });

  const el = document.createElement("input");
  el.type = props.password ? "password" : "text";
  el.placeholder = props.placeholder ?? "";
  el.value = props.value.peek();
  el.style.cssText = [
    "background:transparent",
    `color:${IridicTheme.colors.textPrimary}`,
    `border:1px solid ${IridicTheme.colors.borderStrong}`,
    `border-radius:${IridicTheme.radii.sm}px`,
    "padding:0 12px",
    `font:500 13px ${IridicTheme.fonts.mono}`,
    "outline:none",
  ].join(";");

  el.addEventListener("focus", () => {
    el.style.borderColor = IridicTheme.colors.accentCyan;
  });
  el.addEventListener("blur", () => {
    el.style.borderColor = IridicTheme.colors.borderStrong;
  });
  el.addEventListener("input", () => {
    props.value.set(el.value);
  });

  host.domElement = el;
  domLayer.mountPortal(host, el);

  host.addDisposer(
    effect(() => {
      const v = props.value.value;
      if (el.value !== v) el.value = v;
    })
  );
  host.addDisposer(() => domLayer.unmountPortal(host.id));

  return host;
}

export interface ModalProps {
  open: Signal<boolean>;
  width?: number;
  height?: number;
  closeOnBackdrop?: boolean;
}

export function createModal(
  spawner: NodeSpawner,
  props: ModalProps,
  children: ChildList = []
): IridicNode {
  const backdrop = createBox(spawner, "modal-backdrop", {
    anchor:
      AnchorFlags.LEFT |
      AnchorFlags.RIGHT |
      AnchorFlags.TOP |
      AnchorFlags.BOTTOM,
    x: 0,
    y: 0,
    width: 0,
    height: 0,
    bg: resolveColor("#020408", 0.78),
    interactive: true,
    onClick: () => {
      if (props.closeOnBackdrop !== false) {
        props.open.set(false);
      }
    },
  });

  const dialog = createCol(
    spawner,
    {
      anchor: AnchorFlags.CENTER_X | AnchorFlags.CENTER_Y,
      width: props.width ?? 460,
      height: props.height ?? 300,
      radius: IridicTheme.radii.lg,
      bg: IridicTheme.colors.glassPanel,
      borderColor: IridicTheme.colors.borderStrong,
      alpha: 0.96,
      glass: true,
      shadow: true,
      interactive: true,
      gap: 14,
      onClick: (ev) => ev.stopPropagation(),
    },
    children
  );

  backdrop.add(dialog);

  backdrop.addDisposer(
    effect(() => {
      backdrop.setVisible(props.open.value);
    })
  );

  return backdrop;
}

export interface SplitPaneProps extends BoxProps {
  ratio?: Signal<number>;
  minRatio?: number;
  maxRatio?: number;
  onPaneResize?: (leftWidth: number, rightWidth: number, height: number) => void;
}

export function createSplitPane(
  spawner: NodeSpawner,
  props: SplitPaneProps,
  leftPane: IridicNode,
  rightPane: IridicNode
): IridicNode {
  const ratio = props.ratio ?? signal(0.46);
  const minR = props.minRatio ?? 0.25;
  const maxR = props.maxRatio ?? 0.75;

  const container = createStack(spawner, {
    width: 800,
    height: 420,
    ...props,
  });

  const divider = createBox(spawner, "split-divider", {
    width: 8,
    height: 420,
    radius: 4,
    bg: IridicTheme.colors.borderStrong,
    interactive: true,
  });

  container.add(leftPane, divider, rightPane);

  const syncPanes = () => {
    const r = ratio.peek();
    const { soa } = container.kernel;
    const cx = soa.posX[container.id];
    const cy = soa.posY[container.id];
    const cw = soa.width[container.id];
    const ch = soa.height[container.id];
    const divW = 8;
    const gap = 8;
    const usableW = Math.max(0, cw - divW - gap * 2);
    const leftW = Math.max(0, Math.floor(usableW * r));
    const rightW = Math.max(0, usableW - leftW);

    soa.offsetX[leftPane.id] = 0;
    soa.offsetY[leftPane.id] = 0;
    soa.posX[leftPane.id] = cx;
    soa.posY[leftPane.id] = cy;
    soa.targetX[leftPane.id] = cx;
    soa.targetY[leftPane.id] = cy;
    soa.width[leftPane.id] = leftW;
    soa.height[leftPane.id] = ch;

    const divX = cx + leftW + gap;
    soa.offsetX[divider.id] = leftW + gap;
    soa.offsetY[divider.id] = 0;
    soa.posX[divider.id] = divX;
    soa.posY[divider.id] = cy;
    soa.targetX[divider.id] = divX;
    soa.targetY[divider.id] = cy;
    soa.width[divider.id] = divW;
    soa.height[divider.id] = ch;

    const rightX = divX + divW + gap;
    soa.offsetX[rightPane.id] = leftW + gap + divW + gap;
    soa.offsetY[rightPane.id] = 0;
    soa.posX[rightPane.id] = rightX;
    soa.posY[rightPane.id] = cy;
    soa.targetX[rightPane.id] = rightX;
    soa.targetY[rightPane.id] = cy;
    soa.width[rightPane.id] = rightW;
    soa.height[rightPane.id] = ch;

    props.onPaneResize?.(leftW, rightW, ch);
  };

  divider.onPointerMove = (ev) => {
    if ((ev.buttons & 1) === 0) return;
    const b = container.getBounds();
    const nextRatio = (ev.x - b.x) / Math.max(1, b.w);
    ratio.set(Math.max(minR, Math.min(maxR, nextRatio)));
  };

  container.onAfterLayout = syncPanes;

  container.addDisposer(
    effect(() => {
      void ratio.value;
      syncPanes();
      container.kernel.solveLayout();
      container.runAfterLayout();
    })
  );

  return container;
}