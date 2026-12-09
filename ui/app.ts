import * as THREE from "three";
import * as Bridge from "../bridge/index.js";
import {
  AnchorFlags,
  BackendMode,
  IridicKernel,
  NodeFlags,
} from "../bridge/index.js";
import {
  loadAsset,
  loadFont,
  loadScript,
  type AssetKind,
  type AssetKindMap,
  type CustomFontOptions,
  type IridicPlugin,
} from "./assets.js";
import type { IridicComponent, ThreeMountSpec } from "./component.js";
import { IridicNode } from "./node.js";
import * as PrimitivesMod from "./primitives.js";
import {
  effect,
  ReactiveProp,
  Signal,
  signal,
} from "./signals.js";

/* ============================================================================
 * THEME & COLOR HELPERS
 * ========================================================================== */
export type ThemeFontRole = "sans" | "mono" | "display";

export interface IridicThemeColors {
  bg: string;
  surface: string;
  border: string;
  text: string;
  accent: string;
  [key: string]: string;
}

const themeFontVersion = signal(0);

const rawTheme = (PrimitivesMod as any).IridicTheme ?? {
  colors: {
    bg: "#000000",
    surface: "#000000",
    border: "#8d8d8d",
    text: "#8d8d8d",
    accent: "#8d8d8d",
  },
  fonts: {
    sans: "system-ui, -apple-system, sans-serif",
    mono: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
    display: "system-ui, -apple-system, sans-serif",
  },
};

const baseSetFont =
  typeof rawTheme.setFont === "function"
    ? rawTheme.setFont.bind(rawTheme)
    : (role: ThemeFontRole, family: string, fallback?: string): void => {
        const quoted =
          family.includes(" ") && !family.startsWith('"')
            ? `"${family}"`
            : family;
        const stack =
          fallback ??
          (role === "mono"
            ? "ui-monospace, monospace"
            : "system-ui, sans-serif");
        const full = `${quoted}, ${stack}`;
        if (rawTheme.fonts) {
          rawTheme.fonts[role] = full;
        }
      };

rawTheme.setFont = (
  role: ThemeFontRole,
  family: string,
  fallback?: string
): void => {
  baseSetFont(role, family, fallback);
  themeFontVersion.update((v) => v + 1);
  activeAppInstance?.refreshFonts();
};

export const IridicTheme: {
  colors: IridicThemeColors;
  fonts: { sans: string; mono: string; display?: string };
  setFont: (role: ThemeFontRole, family: string, fallback?: string) => void;
} = rawTheme;

function resolveNodeFontFamily(
  fontFamily?: ReactiveProp<string>,
  mono?: boolean,
  fontRole?: ThemeFontRole
): string {
  const explicit = peekProp(fontFamily, "");
  if (explicit && explicit.trim()) return explicit;
  if (mono || fontRole === "mono") return IridicTheme.fonts.mono;
  if (fontRole === "display") {
    return IridicTheme.fonts.display ?? IridicTheme.fonts.sans;
  }
  return IridicTheme.fonts.sans;
}

function getDefaultTextColor(): string {
  const c = IridicTheme?.colors ?? {};
  return c.text || c.fg || c.foreground || c.textPrimary || c.primary || "#8d8d8d";
}

function getDefaultAccentColor(): string {
  const c = IridicTheme?.colors ?? {};
  return c.accent || c.primary || c.border || "#8d8d8d";
}

function getDefaultSurfaceColor(): string {
  const c = IridicTheme?.colors ?? {};
  return c.surface || c.bg || "#000000";
}

function getDefaultBorderColor(): string {
  const c = IridicTheme?.colors ?? {};
  return c.border || c.accent || "#8d8d8d";
}

function isDarkOrTransparentHex(color: string): boolean {
  const hex = color.trim().replace(/^#/, "");
  if (hex.length !== 6 && hex.length !== 8) return false;
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  const a = hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1;
  if (a < 0.35) return true;
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum < 0.35;
}

export const resolveColor: (color: string, opacity?: number) => number =
  (PrimitivesMod as any).resolveColor ??
  ((color: string, opacity = 1): number => {
    const hex = color.trim().replace(/^#/, "");
    if (hex.length === 8) {
      const r = parseInt(hex.slice(0, 2), 16);
      const g = parseInt(hex.slice(2, 4), 16);
      const b = parseInt(hex.slice(4, 6), 16);
      const a = Math.round((parseInt(hex.slice(6, 8), 16) / 255) * opacity * 255);
      return ((a << 24) | (b << 16) | (g << 8) | r) >>> 0;
    }
    if (hex.length === 6) {
      const r = parseInt(hex.slice(0, 2), 16);
      const g = parseInt(hex.slice(2, 4), 16);
      const b = parseInt(hex.slice(4, 6), 16);
      const a = Math.round(opacity * 255);
      return ((a << 24) | (b << 16) | (g << 8) | r) >>> 0;
    }
    return 0;
  });

/* ============================================================================
 * APP, RUNTIME & SEO / SELECTABLE DOM TYPES
 * ========================================================================== */
export type SeoTag =
  | "h1"
  | "h2"
  | "h3"
  | "h4"
  | "p"
  | "span"
  | "code"
  | "pre"
  | "button"
  | "label"
  | "header"
  | "nav"
  | "main"
  | "section"
  | "article"
  | "aside"
  | "footer"
  | "div";

export interface SeoMetaOptions {
  enabled?: boolean;
  title?: string;
  description?: string;
  keywords?: string[];
  canonicalUrl?: string;
  jsonLd?: Record<string, unknown>;
  selectionBg?: string;
  selectionColor?: string;
}

export interface IridicAppOptions {
  maxNodes?: number;
  backend?: BackendMode;
  container?: HTMLElement;
  clearColor?: string;
  theme?: Partial<IridicThemeColors>;
  fonts?: Partial<Record<ThemeFontRole, string>>;
  seo?: SeoMetaOptions;
}

export interface IridicStats {
  activeNodes: number;
  visibleNodes: number;
  arenaBytesUsed: number;
  arenaBytesTotal: number;
  backend: string;
}

export interface PointerEventPayload {
  x: number;
  y: number;
  localX: number;
  localY: number;
  buttons: number;
  button: number;
  stopPropagation: () => void;
}

export interface WheelEventPayload extends PointerEventPayload {
  deltaX: number;
  deltaY: number;
}

export interface BaseBoxProps {
  id?: string;
  x?: ReactiveProp<number>;
  y?: ReactiveProp<number>;
  width?: ReactiveProp<number>;
  height?: ReactiveProp<number>;
  minWidth?: number;
  minHeight?: number;
  maxWidth?: number;
  maxHeight?: number;
  flex?: number;
  gap?: number;
  padding?: number;
  anchor?: number;
  bg?: ReactiveProp<string>;
  borderColor?: ReactiveProp<string>;
  borderWidth?: ReactiveProp<number>;
  radius?: ReactiveProp<number>;
  blur?: ReactiveProp<number>;
  opacity?: ReactiveProp<number>;
  clip?: boolean;
  interactive?: boolean;
  visible?: ReactiveProp<boolean>;
  selectable?: boolean;
  seo?: boolean;
  seoTag?: SeoTag;
  seoText?: ReactiveProp<string>;
  seoPriority?: "high" | "normal" | "live";
  onClick?: (ev: PointerEventPayload) => void;
  onPointerDown?: (ev: PointerEventPayload) => void;
  onPointerMove?: (ev: PointerEventPayload) => void;
  onPointerUp?: (ev: PointerEventPayload) => void;
  onPointerLeave?: (ev: PointerEventPayload) => void;
  onWheel?: (ev: WheelEventPayload) => void;
}

export interface TextProps extends BaseBoxProps {
  text: ReactiveProp<string>;
  color?: ReactiveProp<string>;
  size?: number;
  weight?: number;
  mono?: boolean;
  fontFamily?: ReactiveProp<string>;
  fontRole?: ThemeFontRole;
  align?: "left" | "center" | "right";
  wrap?: boolean;
}

export interface HeadingProps extends TextProps {
  level?: 1 | 2 | 3 | 4;
}

export interface BadgeProps extends BaseBoxProps {
  text: ReactiveProp<string>;
  accent?: ReactiveProp<string>;
  textColor?: ReactiveProp<string>;
  fontFamily?: ReactiveProp<string>;
}

export interface DividerProps extends BaseBoxProps {
  color?: ReactiveProp<string>;
  vertical?: boolean;
}

export interface ButtonProps extends BaseBoxProps {
  label?: ReactiveProp<string>;
  text?: ReactiveProp<string>;
  color?: ReactiveProp<string>;
  accent?: ReactiveProp<string>;
  fontFamily?: ReactiveProp<string>;
  variant?: string;
}

export interface ToggleProps extends BaseBoxProps {
  checked: Signal<boolean>;
  label?: ReactiveProp<string>;
  accent?: ReactiveProp<string>;
  fontFamily?: ReactiveProp<string>;
}

export interface SliderProps extends BaseBoxProps {
  value: Signal<number>;
  min?: number;
  max?: number;
  step?: number;
  accent?: ReactiveProp<string>;
}

export interface InputProps extends BaseBoxProps {
  value: Signal<string>;
  placeholder?: string;
  color?: ReactiveProp<string>;
  fontFamily?: ReactiveProp<string>;
}

export interface CanvasProps extends BaseBoxProps {
  draw?: (
    ctx: CanvasRenderingContext2D,
    bounds: { x: number; y: number; w: number; h: number },
    timeSeconds: number
  ) => void;
}

export interface DomProps extends BaseBoxProps {
  element: HTMLElement;
}

export interface ModalProps extends BaseBoxProps {
  open: Signal<boolean>;
}

export interface SplitPaneProps extends BaseBoxProps {
  ratio?: Signal<number>;
  minRatio?: number;
  maxRatio?: number;
  vertical?: boolean;
  onPaneResize?: (firstSize: number, secondSize: number, crossSize: number) => void;
}

/* ============================================================================
 * INTERNAL HELPERS
 * ========================================================================== */
function readProp<T>(prop: ReactiveProp<T> | undefined, fallback: T): T {
  if (prop === undefined) return fallback;
  if (typeof prop === "function") return (prop as () => T)();
  if (prop !== null && typeof prop === "object" && "value" in prop) {
    return (prop as unknown as Signal<T>).value;
  }
  return prop as T;
}

function peekProp<T>(prop: ReactiveProp<T> | undefined, fallback: T): T {
  if (prop === undefined) return fallback;
  if (typeof prop === "function") return (prop as () => T)();
  if (prop !== null && typeof prop === "object") {
    if ("peek" in prop && typeof (prop as any).peek === "function") {
      return (prop as unknown as Signal<T>).peek();
    }
    if ("value" in prop) {
      return (prop as unknown as Signal<T>).value;
    }
  }
  return prop as T;
}

function bindProp<T>(
  node: IridicNode,
  prop: ReactiveProp<T> | undefined,
  fallback: T,
  apply: (val: T) => void
): void {
  if (prop === undefined) {
    apply(fallback);
    return;
  }
  if (
    typeof prop === "function" ||
    (prop !== null && typeof prop === "object" && "value" in prop)
  ) {
    const stop = effect(() => {
      apply(readProp(prop, fallback));
    });
    const prevDispose = node.dispose.bind(node);
    node.dispose = () => {
      stop();
      prevDispose();
    };
  } else {
    apply(prop as T);
  }
}

function unpackABGR(rgba: number): string {
  const r = rgba & 0xff;
  const g = (rgba >>> 8) & 0xff;
  const b = (rgba >>> 16) & 0xff;
  const a = ((rgba >>> 24) & 0xff) / 255;
  return `rgba(${r}, ${g}, ${b}, ${a.toFixed(3)})`;
}

function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.max(0, Math.min(r, w * 0.5, h * 0.5));
  ctx.beginPath();
  if (radius <= 0.01) {
    ctx.rect(x, y, w, h);
    return;
  }
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function isLeafInteractiveControl(node: IridicNode): boolean {
  const n = node as any;
  if (n.__isLayoutContainer) return false;
  return Boolean(n.__isInteractiveControl || n.onClick);
}

function hasInteractiveControlAncestor(node: IridicNode): boolean {
  let cur: IridicNode | null = node.parent;
  while (cur) {
    if (isLeafInteractiveControl(cur)) return true;
    cur = cur.parent;
  }
  return false;
}

function pinRootOrigin(kernel: IridicKernel): void {
  const soa = kernel.soa as Record<string, any>;
  if (!soa) return;
  if (soa.offsetX) soa.offsetX[0] = 0;
  if (soa.offsetY) soa.offsetY[0] = 0;
  if (soa.posX) soa.posX[0] = 0;
  if (soa.posY) soa.posY[0] = 0;
  if (soa.targetX) soa.targetX[0] = 0;
  if (soa.targetY) soa.targetY[0] = 0;
  if (soa.velX) soa.velX[0] = 0;
  if (soa.velY) soa.velY[0] = 0;
  if (soa.width) soa.width[0] = 0;
  if (soa.height) soa.height[0] = 0;
  if (soa.rgba) soa.rgba[0] = 0;
  if (soa.flags) soa.flags[0] = 0;
  if (soa.cornerRadius) soa.cornerRadius[0] = 0;
  if (soa.blur) soa.blur[0] = 0;
  if (soa.shadowBlur) soa.shadowBlur[0] = 0;
  if (soa.shadowColor) soa.shadowColor[0] = 0;
}

/* ============================================================================
 * KERNEL & WEBGPU BRIDGE RESOLVERS
 * ========================================================================== */
async function createKernelInstance(maxNodes: number): Promise<IridicKernel> {
  const K = Bridge.IridicKernel as any;
  const modExports = Bridge as Record<string, any>;

  const isValidKernel = (obj: any): obj is IridicKernel =>
    Boolean(obj && typeof obj === "object" && obj.soa && obj.soa.posX);

  if (K) {
    for (const method of [
      "init",
      "create",
      "boot",
      "load",
      "instantiate",
      "createAsync",
    ]) {
      if (typeof K[method] === "function") {
        const argVariants: any[][] = [
          [undefined, maxNodes],
          [{ maxNodes }],
          [maxNodes],
          [],
          ["../iridic_kernel.mjs", maxNodes],
          ["/dist/iridic_kernel.mjs", maxNodes],
        ];
        for (const args of argVariants) {
          try {
            const inst = await K[method](...args);
            if (isValidKernel(inst)) return inst;
          } catch {
            // Try next signature
          }
        }
      }
    }
  }

  for (const fnName of [
    "createIridicKernel",
    "initIridicKernel",
    "bootIridicKernel",
    "createKernel",
    "initKernel",
  ]) {
    if (typeof modExports[fnName] === "function") {
      for (const args of [
        [{ maxNodes }],
        [maxNodes],
        [undefined, maxNodes],
        [],
      ]) {
        try {
          const inst = await modExports[fnName](...args);
          if (isValidKernel(inst)) return inst;
        } catch {
          // Try next signature
        }
      }
    }
  }

  if (typeof K === "function") {
    for (const ctorArgs of [[{ maxNodes }], [maxNodes], []]) {
      try {
        const inst = new K(...ctorArgs);
        if (isValidKernel(inst)) return inst;
        for (const initMethod of ["init", "initialize", "load", "boot"]) {
          if (typeof inst?.[initMethod] === "function") {
            for (const initArgs of [
              [undefined, maxNodes],
              [{ maxNodes }],
              [maxNodes],
              [],
            ]) {
              try {
                await inst[initMethod](...initArgs);
                if (isValidKernel(inst)) return inst;
              } catch {
                // Try next init signature
              }
            }
          }
        }
      } catch {
        // Try next constructor signature
      }
    }

    for (const wasmPath of ["../iridic_kernel.mjs", "/dist/iridic_kernel.mjs"]) {
      try {
        const wasmModFactory = await import(/* @vite-ignore */ wasmPath);
        const factory = wasmModFactory.default ?? wasmModFactory;
        if (typeof factory === "function") {
          const wasmMod = await factory();
          for (const args of [
            [wasmMod, maxNodes],
            [wasmMod, { maxNodes }],
            [wasmMod],
          ]) {
            try {
              const inst = new K(...args);
              if (isValidKernel(inst)) return inst;
            } catch {
              // continue
            }
          }
        }
      } catch {
        // continue
      }
    }
  }

  throw new Error(
    `[IridicApp] Unable to initialize IridicKernel. Bridge exports: ${Object.keys(modExports).join(", ")}`
  );
}

async function createWebGPUPipelineInstance(
  canvas: HTMLCanvasElement,
  kernel: IridicKernel
): Promise<any | null> {
  const Pipeline = (Bridge as any).WebGPUPipeline;
  if (!Pipeline) return null;

  for (const method of ["create", "init", "initialize"]) {
    if (typeof Pipeline[method] === "function") {
      for (const args of [
        [canvas, kernel],
        [kernel, canvas],
        [{ canvas, kernel }],
      ]) {
        try {
          const p = await Pipeline[method](...args);
          if (p) return p;
        } catch {
          // continue
        }
      }
    }
  }

  if (typeof Pipeline === "function") {
    for (const ctorArgs of [
      [canvas, kernel],
      [kernel, canvas],
      [{ canvas, kernel }],
      [canvas],
      [],
    ]) {
      try {
        const p = new Pipeline(...ctorArgs);
        if (typeof p?.init === "function") {
          for (const initArgs of [[canvas, kernel], [canvas], [kernel], []]) {
            try {
              await p.init(...initArgs);
              return p;
            } catch {
              // continue
            }
          }
        }
        if (p) return p;
      } catch {
        // continue
      }
    }
  }

  return null;
}

/* ============================================================================
 * ACTIVE KERNEL, APP SINGLETON & SELECTABLE / SEO TEXT OVERLAY
 * ========================================================================== */
let activeKernel: IridicKernel | null = null;
let activeAppInstance: IridicApp | null = null;
let highestAllocatedNodeId = 0;

const STRUCTURAL_SEO_TAGS = new Set<SeoTag>([
  "header",
  "nav",
  "main",
  "section",
  "article",
  "aside",
  "footer",
  "div",
]);

interface AttachedTextDomOptions {
  enabled?: boolean;
  selectable: boolean;
  tag: SeoTag;
  text?: ReactiveProp<string>;
  color?: ReactiveProp<string>;
  size?: number;
  weight?: number;
  mono?: boolean;
  fontFamily?: ReactiveProp<string>;
  fontRole?: ThemeFontRole;
  align?: "left" | "center" | "right";
  wrap?: boolean;
  priority?: "high" | "normal" | "live";
  role?: string;
}

export function getActiveIridicApp(): IridicApp | null {
  return activeAppInstance;
}

function requireKernel(): IridicKernel {
  if (!activeKernel) {
    throw new Error(
      "[Iridic] UI primitives cannot be called before IridicApp.create()."
    );
  }
  return activeKernel;
}

function attachTextDomLayer(
  node: IridicNode,
  options: AttachedTextDomOptions
): void {
  if (options.enabled === false) return;
  if (activeAppInstance && !activeAppInstance.isSeoEnabled()) return;

  const existing = (node as any).__seoElement as HTMLElement | undefined;
  if (existing) existing.remove();

  const isContainer = STRUCTURAL_SEO_TAGS.has(options.tag);
  const el = document.createElement(options.tag);
  el.style.margin = "0";
  el.style.padding = "0";
  el.style.boxSizing = "border-box";
  el.style.background = "transparent";
  el.style.boxShadow = "none";

  if (options.role) {
    el.setAttribute("role", options.role);
  }

  const effectiveSelectable =
    options.selectable &&
    !isLeafInteractiveControl(node) &&
    !hasInteractiveControlAncestor(node);

  const fallbackTextColor = getDefaultTextColor();

  if (isContainer && !effectiveSelectable) {
    el.style.display = "contents";
    el.style.pointerEvents = "none";
  } else if (effectiveSelectable) {
    const size = options.size ?? 12;
    const weight = options.weight ?? 500;
    const align = options.align ?? "left";

    el.style.position = "absolute";
    el.style.left = "0px";
    el.style.top = "0px";
    el.style.fontFamily = resolveNodeFontFamily(
      options.fontFamily,
      options.mono,
      options.fontRole
    );
    el.style.fontSize = `${size}px`;
    el.style.fontWeight = String(weight);
    el.style.textAlign = align;
    el.style.color = fallbackTextColor;
    el.style.pointerEvents = "auto";
    el.style.userSelect = "text";
    (el.style as any).webkitUserSelect = "text";
    el.style.cursor = "text";
    el.style.overflow = "visible";
    el.style.whiteSpace = options.wrap ? "pre-wrap" : "nowrap";
    el.style.willChange = "transform";

    const stopFontEffect = effect(() => {
      void themeFontVersion.value;
      const explicit = readProp(options.fontFamily, "");
      if (explicit && explicit.trim()) {
        el.style.fontFamily = explicit;
      } else if (options.mono || options.fontRole === "mono") {
        el.style.fontFamily = IridicTheme.fonts.mono;
      } else if (options.fontRole === "display") {
        el.style.fontFamily =
          IridicTheme.fonts.display ?? IridicTheme.fonts.sans;
      } else {
        el.style.fontFamily = IridicTheme.fonts.sans;
      }
      (node as any).__lastGeo = null;
    });
    const prevFontDispose = node.dispose.bind(node);
    node.dispose = () => {
      stopFontEffect();
      prevFontDispose();
    };

    bindProp(node, options.color, fallbackTextColor, (col) => {
      if ((node as any).__seoSelectable) {
        el.style.color = col && col.trim() ? col : getDefaultTextColor();
      }
    });
  } else {
    el.style.position = "absolute";
    el.style.left = "0px";
    el.style.top = "0px";
    el.style.color = "transparent";
    el.style.pointerEvents = "none";
    el.style.userSelect = "none";
    (el.style as any).webkitUserSelect = "none";
    el.style.overflow = "hidden";
    el.style.whiteSpace = "nowrap";
    el.setAttribute("tabindex", "-1");
  }

  (node as any).__seoElement = el;
  (node as any).__seoIsContainer = isContainer && !effectiveSelectable;
  (node as any).__seoSelectable = effectiveSelectable;
  (node as any).__seoAlign = options.align ?? "left";
  (node as any).__seoMultiline = Boolean(options.wrap);
  (node as any).__lastGeo = null;

  (node as any).__demoteToInteractiveLabel = () => {
    if (!(node as any).__seoSelectable) return;
    (node as any).__seoSelectable = false;
    el.style.pointerEvents = "none";
    el.style.userSelect = "none";
    (el.style as any).webkitUserSelect = "none";
    el.style.cursor = "default";
    el.style.color = "transparent";
    el.setAttribute("tabindex", "-1");
    if (typeof (node as any).__restoreCanvasTextPainter === "function") {
      (node as any).__restoreCanvasTextPainter();
    }
  };

  if (options.text !== undefined) {
    let lastApplied = "\0";
    let lastWriteTs = 0;
    let rapidWrites = 0;
    let pendingTimer: number | null = null;

    const commitText = (val: string) => {
      if (val === lastApplied) return;
      lastApplied = val;
      el.textContent = val;
      if (!options.wrap && val.includes("\n")) {
        el.style.whiteSpace = "pre-wrap";
        (node as any).__seoMultiline = true;
        (node as any).__lastGeo = null;
      }
      lastWriteTs = performance.now();
    };

    bindProp(node, options.text, "", (raw) => {
      const next = String(raw ?? "");
      if (next === lastApplied) return;

      const now = performance.now();
      const isLive = options.priority === "live";

      if (!(node as any).__seoSelectable && !isLive && now - lastWriteTs < 180) {
        rapidWrites += 1;
      } else if (now - lastWriteTs > 1000) {
        rapidWrites = 0;
      }

      if (!(node as any).__seoSelectable && (isLive || rapidWrites >= 4)) {
        if (pendingTimer === null) {
          const delay = Math.max(250, 1000 - (now - lastWriteTs));
          pendingTimer = window.setTimeout(() => {
            pendingTimer = null;
            commitText(peekProp(options.text, ""));
          }, delay);
        }
        return;
      }

      commitText(next);
    });

    const prevDisposeBeforeTimer = node.dispose.bind(node);
    node.dispose = () => {
      if (pendingTimer !== null) {
        clearTimeout(pendingTimer);
        pendingTimer = null;
      }
      prevDisposeBeforeTimer();
    };
  }

  const prevDispose = node.dispose.bind(node);
  node.dispose = () => {
    el.remove();
    prevDispose();
  };

  activeAppInstance?.markSeoDirty();
}

function allocRawNodeId(kernel: IridicKernel): number {
  const k = kernel as any;
  let id: number | undefined;

  if (typeof k.spawnNode === "function") {
    const res = k.spawnNode({ parentId: 0 });
    id = typeof res === "number" ? res : res?.id;
    if (id === 0) {
      pinRootOrigin(kernel);
      const res2 = k.spawnNode({ parentId: 0 });
      id = typeof res2 === "number" ? res2 : res2?.id;
    }
  } else {
    for (const fn of [
      "createNode",
      "allocNode",
      "allocateNode",
      "addNode",
      "newNode",
    ]) {
      if (typeof k[fn] === "function") {
        const res = k[fn]({ parentId: 0 });
        id = typeof res === "number" ? res : res?.id;
        if (id === 0) {
          pinRootOrigin(kernel);
          const res2 = k[fn]({ parentId: 0 });
          id = typeof res2 === "number" ? res2 : res2?.id;
        }
        break;
      }
    }
  }

  if (id === undefined || id === 0) {
    const next = Math.max(1, (k.__nextNodeId ?? 1) as number);
    k.__nextNodeId = next + 1;
    id = next;
  }

  if (id > highestAllocatedNodeId) {
    highestAllocatedNodeId = id;
  }
  return id;
}

function createStyledNode(
  props: BaseBoxProps = {},
  children?: IridicNode[],
  layoutMode: "none" | "row" | "col" = "none"
): IridicNode {
  const kernel = requireKernel();
  const id = allocRawNodeId(kernel);
  const node = new IridicNode(kernel, id);
  const { soa } = kernel;

  soa.flags[id] |= NodeFlags.VISIBLE;
  if ((soa as any).blur) (soa as any).blur[id] = 0;

  if (props.anchor !== undefined) {
    (node as any).__anchor = props.anchor;
    if ((soa as any).anchor) {
      (soa as any).anchor[id] = props.anchor;
    }
  }

  bindProp(node, props.x, 0, (v) => {
    soa.offsetX[id] = v;
    soa.posX[id] = v;
    soa.targetX[id] = v;
  });
  bindProp(node, props.y, 0, (v) => {
    soa.offsetY[id] = v;
    soa.posY[id] = v;
    soa.targetY[id] = v;
  });
  bindProp(node, props.width, 0, (v) => {
    soa.width[id] = v;
  });
  bindProp(node, props.height, 0, (v) => {
    soa.height[id] = v;
  });
  bindProp(node, props.radius, 0, (v) => {
    soa.cornerRadius[id] = v;
  });
  if ((soa as any).blur) {
    bindProp(node, props.blur, 0, (v) => {
      (soa as any).blur[id] = v;
    });
  }

  bindProp(node, props.bg, "#00000000", (bgVal) => {
    const op = peekProp(props.opacity, 1);
    soa.rgba[id] = resolveColor(bgVal, op);
  });

  bindProp(node, props.visible, true, (vis) => {
    if (vis) soa.flags[id] |= NodeFlags.VISIBLE;
    else soa.flags[id] &= ~NodeFlags.VISIBLE;
    activeAppInstance?.markSeoDirty();
  });

  if (props.borderColor !== undefined || props.borderWidth !== undefined) {
    const prevPainter = node.canvasPainter;
    node.canvasPainter = (c, b, t) => {
      if (prevPainter) prevPainter(c, b, t);
      const bw = peekProp(props.borderWidth, 1);
      const bc = peekProp(props.borderColor, getDefaultBorderColor());
      const rad = peekProp(props.radius, 0);
      if (bw > 0 && b.w > 0 && b.h > 0) {
        c.save();
        c.strokeStyle = bc;
        c.lineWidth = bw;
        const half = bw * 0.5;
        traceRoundedRect(c, b.x + half, b.y + half, b.w - bw, b.h - bw, rad);
        c.stroke();
        c.restore();
      }
    };
  }

  if (props.clip !== undefined) (node as any).clip = props.clip;
  if (props.interactive !== undefined) (node as any).interactive = props.interactive;
  if (props.onClick) {
    (node as any).onClick = props.onClick;
    if (props.selectable !== true) {
      (node as any).__isInteractiveControl = true;
    }
  }
  if (props.onPointerDown) (node as any).onPointerDown = props.onPointerDown;
  if (props.onPointerMove) (node as any).onPointerMove = props.onPointerMove;
  if (props.onPointerUp) (node as any).onPointerUp = props.onPointerUp;
  if (props.onPointerLeave) (node as any).onPointerLeave = props.onPointerLeave;
  if (props.onWheel) (node as any).onWheel = props.onWheel;

  if (layoutMode !== "none") {
    (node as any).__layoutMode = layoutMode;
    (node as any).__layoutGap = props.gap ?? 0;
    (node as any).__hasExplicitW = props.width !== undefined;
    (node as any).__hasExplicitH = props.height !== undefined;
    (node as any).__isLayoutContainer = true;
  }

  if (children) {
    for (const child of children) {
      if (child) node.add(child);
    }
  }

  if (props.seo !== false && (props.seoTag !== undefined || props.seoText !== undefined)) {
    attachTextDomLayer(node, {
      enabled: props.seo,
      selectable: props.selectable ?? false,
      tag: props.seoTag ?? (props.seoText !== undefined ? "p" : "section"),
      text: props.seoText,
      priority: props.seoPriority,
    });
  }

  return node;
}

function bindTextPainterIfNeeded(
  node: IridicNode,
  props: TextProps,
  isSelectable: boolean
): void {
  const drawText = (c: CanvasRenderingContext2D, b: { x: number; y: number; w: number; h: number }) => {
    const txt = peekProp(props.text, "");
    if (!txt) return;
    const color = peekProp(props.color, getDefaultTextColor());
    const size = props.size ?? 12;
    const weight = props.weight ?? 500;
    const family = resolveNodeFontFamily(
      props.fontFamily,
      props.mono,
      props.fontRole
    );
    const align = props.align ?? "left";
    c.save();
    c.fillStyle = color;
    c.font = `${weight} ${size}px ${family}`;
    c.textBaseline = "middle";
    c.textAlign = align;
    const drawX =
      align === "center"
        ? b.x + b.w * 0.5
        : align === "right"
          ? b.x + b.w
          : b.x;
    c.fillText(txt, drawX, b.y + b.h * 0.5);
    c.restore();
  };

  (node as any).__restoreCanvasTextPainter = () => {
    node.canvasPainter = drawText;
  };

  if (isSelectable && (!activeAppInstance || activeAppInstance.isSeoEnabled())) {
    node.canvasPainter = null;
    return;
  }

  node.canvasPainter = drawText;
}

export const ui = {
  __activeKernel: null as IridicKernel | null,

  box(props: BaseBoxProps = {}, children?: IridicNode[]): IridicNode {
    return createStyledNode(props, children, "none");
  },

  row(props: BaseBoxProps = {}, children?: IridicNode[]): IridicNode {
    return createStyledNode(props, children, "row");
  },

  col(props: BaseBoxProps = {}, children?: IridicNode[]): IridicNode {
    return createStyledNode(props, children, "col");
  },

  text(props: TextProps): IridicNode {
    const isSelectable = props.selectable ?? (props.seoPriority !== "live");
    const defaultCol = getDefaultTextColor();
    const size = props.size ?? 12;
    const initialStr = peekProp(props.text, "");
    const estWidth = props.width ?? Math.max(24, Math.ceil(initialStr.length * size * 0.62) + 8);
    const node = createStyledNode({
      width: estWidth,
      height: 18,
      ...props,
      seoTag: undefined,
      seoText: undefined,
      bg: props.bg ?? "#00000000",
    });

    if (props.wrap && props.height === undefined) {
      const kernel = requireKernel();
      const charW = props.mono ? size * 0.61 : size * 0.54;
      const lineH = Math.ceil(size * 1.45);
      const stopWrapMeasure = effect(() => {
        const txt = String(readProp(props.text, ""));
        const w = Math.max(48, readProp(props.width, 260));
        const charsPerLine = Math.max(8, Math.floor(w / Math.max(4, charW)));
        const paragraphs = txt.split("\n");
        let lines = 0;
        for (const p of paragraphs) {
          lines += Math.max(1, Math.ceil(p.length / charsPerLine));
        }
        kernel.soa.height[node.id] = Math.max(18, lines * lineH);
      });
      const prevDispose = node.dispose.bind(node);
      node.dispose = () => {
        stopWrapMeasure();
        prevDispose();
      };
    }

    attachTextDomLayer(node, {
      enabled: props.seo,
      selectable: isSelectable,
      tag: props.seoTag ?? (props.mono ? "code" : "p"),
      text: props.seoText ?? props.text,
      color: props.color ?? defaultCol,
      size,
      weight: props.weight ?? 500,
      mono: props.mono,
      fontFamily: props.fontFamily,
      fontRole: props.fontRole,
      align: props.align ?? "left",
      wrap: props.wrap,
      priority: props.seoPriority,
    });

    bindTextPainterIfNeeded(node, props, Boolean((node as any).__seoSelectable));
    return node;
  },

  heading(props: HeadingProps): IridicNode {
    const lvl = props.level ?? 2;
    const defaultHeadingTag = (`h${Math.max(1, Math.min(4, lvl))}`) as SeoTag;
    const defaultCol = getDefaultTextColor();
    const size = props.size ?? 16;
    const initialStr = peekProp(props.text, "");
    const estWidth = props.width ?? Math.max(40, Math.ceil(initialStr.length * size * 0.64) + 12);
    const merged: TextProps = {
      width: estWidth,
      size,
      weight: props.weight ?? 700,
      height: props.height ?? 24,
      fontRole: props.fontRole ?? "display",
      seoTag: props.seoTag ?? defaultHeadingTag,
      selectable: props.selectable ?? true,
      color: props.color ?? defaultCol,
      ...props,
    };
    return ui.text(merged);
  },

  badge(props: BadgeProps): IridicNode {
    const labelStr = peekProp(props.text, "");
    const estWidth = props.width ?? Math.max(48, labelStr.length * 7 + 16);
    const isSelectable = props.selectable ?? true;
    const resolvedAccent = peekProp(props.accent, getDefaultAccentColor());
    const autoTextColor =
      props.textColor ??
      (isDarkOrTransparentHex(resolvedAccent) ? "#e6e6e6" : "#000000");

    const node = createStyledNode({
      width: estWidth,
      height: props.height ?? 22,
      bg: props.accent ?? resolvedAccent,
      borderColor: props.borderColor,
      borderWidth: props.borderColor ? 1 : 0,
      radius: props.radius ?? 0,
      ...props,
      seoTag: undefined,
      seoText: undefined,
    });

    attachTextDomLayer(node, {
      enabled: props.seo,
      selectable: isSelectable,
      tag: props.seoTag ?? "span",
      text: props.seoText ?? props.text,
      color: autoTextColor,
      size: 9,
      weight: 800,
      mono: true,
      fontFamily: props.fontFamily,
      align: "center",
      priority: props.seoPriority,
    });

    const prevPainter = node.canvasPainter;
    const drawBadgeText = (
      c: CanvasRenderingContext2D,
      b: { x: number; y: number; w: number; h: number },
      t: number
    ) => {
      if (prevPainter) prevPainter(c, b, t);
      const txt = peekProp(props.text, "");
      c.save();
      c.fillStyle = peekProp(autoTextColor, "#000000");
      c.font = `800 9px ${resolveNodeFontFamily(props.fontFamily, true)}`;
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText(txt, b.x + b.w * 0.5, b.y + b.h * 0.5);
      c.restore();
    };

    (node as any).__restoreCanvasTextPainter = () => {
      node.canvasPainter = drawBadgeText;
    };

    if (!(node as any).__seoSelectable) {
      node.canvasPainter = drawBadgeText;
    } else {
      node.canvasPainter = null;
    }
    return node;
  },

  divider(props: DividerProps = {}): IridicNode {
    return createStyledNode({
      width: props.vertical ? 1 : (props.width ?? 100),
      height: props.vertical ? (props.height ?? 100) : 1,
      bg: props.color ?? getDefaultBorderColor(),
      radius: 0,
      ...props,
    });
  },

  button(props: ButtonProps): IridicNode {
    const isSelectable = props.selectable ?? false;
    const defaultCol = getDefaultTextColor();
    const node = createStyledNode({
      width: props.width ?? 96,
      height: props.height ?? 30,
      bg: props.bg ?? getDefaultSurfaceColor(),
      borderColor: props.borderColor ?? getDefaultBorderColor(),
      borderWidth: props.borderWidth ?? 1,
      interactive: true,
      ...props,
      seoTag: undefined,
      seoText: undefined,
    });

    (node as any).__isInteractiveControl = true;
    (node as any).interactive = true;

    attachTextDomLayer(node, {
      enabled: props.seo,
      selectable: isSelectable,
      tag: props.seoTag ?? "button",
      text: props.seoText ?? props.label ?? props.text,
      color: props.color ?? defaultCol,
      size: 10,
      weight: 700,
      mono: true,
      fontFamily: props.fontFamily,
      align: "center",
      priority: props.seoPriority,
    });

    if (!isSelectable) {
      const prevPainter = node.canvasPainter;
      node.canvasPainter = (c, b, t) => {
        if (prevPainter) prevPainter(c, b, t);
        const txt = peekProp(props.label ?? props.text, "");
        c.save();
        c.fillStyle = peekProp(props.color, getDefaultTextColor());
        c.font = `700 10px ${resolveNodeFontFamily(props.fontFamily, true)}`;
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.fillText(txt, b.x + b.w * 0.5, b.y + b.h * 0.5);
        c.restore();
      };
    }
    return node;
  },

  toggle(props: ToggleProps): IridicNode {
    const isSelectable = props.selectable ?? false;
    const defaultAccent = getDefaultAccentColor();
    const node = createStyledNode({
      width: props.width ?? 180,
      height: props.height ?? 26,
      bg: "#00000000",
      interactive: true,
      onClick: (ev) => {
        props.checked.update((v) => !v);
        ev.stopPropagation();
      },
      ...props,
      seoTag: undefined,
      seoText: undefined,
    });

    (node as any).__isInteractiveControl = true;
    (node as any).interactive = true;

    attachTextDomLayer(node, {
      enabled: props.seo,
      selectable: isSelectable,
      tag: props.seoTag ?? "label",
      text: props.seoText ?? props.label,
      color: props.accent ?? defaultAccent,
      size: 10,
      weight: 700,
      mono: true,
      fontFamily: props.fontFamily,
      align: "left",
      priority: props.seoPriority,
      role: "switch",
    });

    node.canvasPainter = (c, b) => {
      const on = props.checked.peek();
      const accent = peekProp(props.accent, getDefaultAccentColor());
      const bg = getDefaultSurfaceColor();
      c.save();
      c.fillStyle = on ? accent : bg;
      c.fillRect(b.x, b.y + 3, 36, 20);
      c.strokeStyle = accent;
      c.lineWidth = 1;
      c.strokeRect(b.x, b.y + 3, 36, 20);
      c.fillStyle = on ? bg : accent;
      c.fillRect(on ? b.x + 20 : b.x + 4, b.y + 7, 12, 12);
      const lbl = peekProp(props.label, "");
      if (lbl) {
        c.fillStyle = accent;
        c.font = `700 10px ${resolveNodeFontFamily(props.fontFamily, true)}`;
        c.textBaseline = "middle";
        c.fillText(lbl, b.x + 44, b.y + b.h * 0.5);
      }
      c.restore();
    };
    return node;
  },

  slider(props: SliderProps): IridicNode {
    const defaultAccent = getDefaultAccentColor();
    const min = props.min ?? 0;
    const max = props.max ?? 1;
    const step = props.step ?? 0.01;
    let dragging = false;

    const updateFromX = (localX: number, w: number) => {
      const t = Math.max(0, Math.min(1, localX / Math.max(1, w)));
      let next = min + t * (max - min);
      if (step > 0) next = Math.round(next / step) * step;
      props.value.set(Math.max(min, Math.min(max, next)));
    };

    const node = createStyledNode({
      width: props.width ?? 120,
      height: props.height ?? 24,
      bg: "#00000000",
      interactive: true,
      onPointerDown: (ev) => {
        dragging = true;
        updateFromX(ev.localX, node.getBounds().w);
        ev.stopPropagation();
      },
      onPointerMove: (ev) => {
        if (!dragging || (ev.buttons & 1) === 0) {
          dragging = false;
          return;
        }
        updateFromX(ev.localX, node.getBounds().w);
      },
      onPointerUp: () => {
        dragging = false;
      },
      ...props,
    });
    (node as any).__isInteractiveControl = true;

    node.canvasPainter = (c, b) => {
      const accent = peekProp(props.accent, getDefaultAccentColor());
      const norm = (props.value.peek() - min) / Math.max(1e-6, max - min);
      const trackY = b.y + b.h * 0.5 - 2;
      c.save();
      c.strokeStyle = accent;
      c.lineWidth = 1;
      c.strokeRect(b.x, trackY, b.w, 4);
      c.fillStyle = accent;
      c.fillRect(b.x, trackY, b.w * norm, 4);
      const thumbX = b.x + norm * Math.max(0, b.w - 8);
      c.fillRect(thumbX, b.y + b.h * 0.5 - 7, 8, 14);
      c.restore();
    };
    return node;
  },

  input(props: InputProps): IridicNode {
    const el = document.createElement("input");
    el.type = "text";
    el.value = props.value.peek();
    el.placeholder = props.placeholder ?? "";
    if (props.placeholder) {
      el.setAttribute("aria-label", props.placeholder);
    }
    el.style.boxSizing = "border-box";
    el.style.outline = "none";
    el.style.padding = "0 8px";
    el.style.fontFamily = resolveNodeFontFamily(props.fontFamily, true);
    el.style.fontSize = "11px";
    el.style.backgroundColor = peekProp(props.bg, getDefaultSurfaceColor());
    el.style.color = peekProp(props.color, getDefaultTextColor());
    el.style.border = `1px solid ${peekProp(props.borderColor, getDefaultBorderColor())}`;
    el.style.borderRadius = `${peekProp(props.radius, 0)}px`;
    el.addEventListener("input", () => {
      props.value.set(el.value);
    });

    const node = createStyledNode({
      width: props.width ?? 180,
      height: props.height ?? 30,
      bg: props.bg ?? getDefaultSurfaceColor(),
      borderColor: props.borderColor ?? getDefaultBorderColor(),
      borderWidth: 1,
      ...props,
    });
    node.domElement = el;

    const stopFont = effect(() => {
      void themeFontVersion.value;
      const explicit = readProp(props.fontFamily, "");
      el.style.fontFamily =
        explicit && explicit.trim() ? explicit : IridicTheme.fonts.mono;
    });

    const stop = effect(() => {
      const v = props.value.value;
      if (el.value !== v) el.value = v;
    });
    const prevDispose = node.dispose.bind(node);
    node.dispose = () => {
      stopFont();
      stop();
      el.remove();
      prevDispose();
    };
    return node;
  },

  canvas(props: CanvasProps): IridicNode {
    const node = createStyledNode(props);
    if (props.draw) {
      const prevPainter = node.canvasPainter;
      const drawFn = props.draw;
      node.canvasPainter = (c, b, t) => {
        if (prevPainter) prevPainter(c, b, t);
        drawFn(c, b, t);
      };
    }
    return node;
  },

  dom(props: DomProps): IridicNode {
    const node = createStyledNode({
      bg: "#00000000",
      ...props,
    });
    node.domElement = props.element;
    return node;
  },

  modal(props: ModalProps, children?: IridicNode[]): IridicNode {
    const node = createStyledNode(
      {
        width: props.width ?? 420,
        height: props.height ?? 240,
        bg: props.bg ?? getDefaultSurfaceColor(),
        borderColor: props.borderColor ?? getDefaultBorderColor(),
        borderWidth: 1,
        visible: props.open,
        seoTag: props.seoTag ?? "aside",
        ...props,
      },
      children,
      "col"
    );
    (node as any).__isModal = true;
    return node;
  },

  splitPane(
    props: SplitPaneProps,
    first: IridicNode,
    second: IridicNode
  ): IridicNode {
    const ratioSig = props.ratio ?? signal(0.5);
    const minR = props.minRatio ?? 0.2;
    const maxR = props.maxRatio ?? 0.8;
    const gap = 8;
    let dragging = false;
    let lastW = -1;
    let lastH = -1;
    let lastR = -1;

    const anchorFlags =
      props.anchor ??
      (AnchorFlags.LEFT |
        AnchorFlags.RIGHT |
        AnchorFlags.TOP |
        AnchorFlags.BOTTOM);

    const container = createStyledNode(
      {
        anchor: anchorFlags,
        x: props.x ?? 0,
        y: props.y ?? 0,
        width: props.width ?? Math.max(640, window.innerWidth - 28),
        height: props.height ?? Math.max(480, window.innerHeight - 62),
        bg: "#00000000",
        onPointerDown: (ev) => {
          const b = container.getBounds();
          const splitX = b.w * ratioSig.peek();
          if (Math.abs(ev.localX - splitX) <= 10) {
            dragging = true;
            ev.stopPropagation();
          }
        },
        onPointerMove: (ev) => {
          if (!dragging || (ev.buttons & 1) === 0) {
            dragging = false;
            return;
          }
          const b = container.getBounds();
          const next = Math.max(minR, Math.min(maxR, ev.localX / Math.max(1, b.w)));
          ratioSig.set(next);
        },
        onPointerUp: () => {
          dragging = false;
        },
      },
      [first, second]
    );
    (container as any).__isRootStretch = true;
    (container as any).__isLayoutContainer = true;

    const prevBefore = (container as any).onBeforeLayout as (() => void) | undefined;
    (container as any).onBeforeLayout = () => {
      if (prevBefore) prevBefore();
      const kernel = requireKernel();
      const { soa } = kernel;

      const ox = soa.offsetX[container.id] || 0;
      const oy = soa.offsetY[container.id] || 0;
      let totalW = Math.max(480, window.innerWidth - ox * 2);
      let totalH = Math.max(360, window.innerHeight - oy - 14);

      if (container.parent) {
        const pb = container.parent.getBounds();
        if (pb.w > 10) totalW = Math.max(480, pb.w - ox * 2);
        if (pb.h > 10) totalH = Math.max(360, pb.h - oy - 14);
      }

      soa.width[container.id] = totalW;
      soa.height[container.id] = totalH;

      const r = ratioSig.peek();
      const w1 = Math.max(240, Math.floor(totalW * r - gap * 0.5));
      const w2 = Math.max(240, totalW - w1 - gap);

      soa.offsetX[first.id] = 0;
      soa.offsetY[first.id] = 0;
      soa.width[first.id] = w1;
      soa.height[first.id] = totalH;

      soa.offsetX[second.id] = w1 + gap;
      soa.offsetY[second.id] = 0;
      soa.width[second.id] = w2;
      soa.height[second.id] = totalH;

      if (
        props.onPaneResize &&
        (w1 !== lastW || totalH !== lastH || r !== lastR)
      ) {
        lastW = w1;
        lastH = totalH;
        lastR = r;
        props.onPaneResize(w1, w2, totalH);
      }
    };

    return container;
  },

  component: <P>(comp: IridicComponent<P>, props: P): IridicNode => comp(props),
};

/* ============================================================================
 * THREE.JS VIEWPORT ENTRY
 * ========================================================================== */
interface ActiveThreeEntry {
  node: IridicNode;
  spec: ThreeMountSpec;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  cleanup?: () => void;
}

/* ============================================================================
 * IRIDIC APPLICATION RUNTIME (4-PLANE ZERO-VDOM COMPOSITOR + SELECTABLE DOM)
 * ========================================================================== */
export class IridicApp {
  public readonly kernel: IridicKernel;
  public gpuPipeline: any = null;
  public readonly fps: Signal<number> = signal(60);
  public readonly frameTimeMs: Signal<string> = signal("0.0");
  public readonly stats: Signal<IridicStats>;

  private readonly host: HTMLElement;
  private readonly seoLayer: HTMLElement;
  private readonly gpuCanvas: HTMLCanvasElement;
  private readonly threeCanvas: HTMLCanvasElement;
  private readonly canvas2d: HTMLCanvasElement;
  private readonly ctx2d: CanvasRenderingContext2D;
  private readonly domLayer: HTMLDivElement;
  private clearColor: string;

  private threeRenderer: THREE.WebGLRenderer | null = null;
  private readonly threeEntries = new Map<number, ActiveThreeEntry>();
  private readonly beforeFrameHooks = new Set<
    (dt: number, elapsed: number) => void
  >();
  private readonly afterFrameHooks = new Set<
    (dt: number, elapsed: number) => void
  >();
  private readonly pluginCleanups: Array<() => void> = [];

  private rootNodes: IridicNode[] = [];
  private hoveredNode: IridicNode | null = null;
  private rafId = 0;
  private startTime = performance.now();
  private lastFrameTime = performance.now();
  private fpsAccumTime = 0;
  private fpsAccumFrames = 0;
  private disposed = false;
  private activeBackendName = "CANVAS2D";
  private lastVisibleNodeCount = 0;
  private readonly seoEnabled: boolean;
  private seoDirty = true;
  private lastKnownNodeCount = 0;

  private constructor(
    kernel: IridicKernel,
    options: IridicAppOptions
  ) {
    this.kernel = kernel;
    (kernel as any).__iridicApp = this;
    activeAppInstance = this;
    this.seoEnabled = options.seo?.enabled !== false;

    if (options.theme) {
      Object.assign(IridicTheme.colors, options.theme);
    }
    if (options.fonts) {
      if (options.fonts.sans) IridicTheme.setFont("sans", options.fonts.sans);
      if (options.fonts.mono) IridicTheme.setFont("mono", options.fonts.mono);
      if (options.fonts.display) {
        IridicTheme.setFont("display", options.fonts.display);
      }
    }
    this.clearColor = options.clearColor ?? getDefaultSurfaceColor();

    pinRootOrigin(this.kernel);

    this.stats = signal<IridicStats>({
      activeNodes: 0,
      visibleNodes: 0,
      arenaBytesUsed: 0,
      arenaBytesTotal: 112 * 1024 * 1024,
      backend: this.activeBackendName,
    });

    this.host = options.container ?? document.body;
    if (!options.container) {
      document.documentElement.style.margin = "0";
      document.documentElement.style.padding = "0";
      document.documentElement.style.width = "100%";
      document.documentElement.style.height = "100%";
      document.documentElement.style.overflow = "hidden";
      document.body.style.margin = "0";
      document.body.style.padding = "0";
      document.body.style.width = "100%";
      document.body.style.height = "100%";
      document.body.style.overflow = "hidden";
      document.body.style.background = this.clearColor;
    }

    const createLayerCanvas = (zIndex: number, pointerEvents: string) => {
      const c = document.createElement("canvas");
      c.style.position = "fixed";
      c.style.left = "0";
      c.style.top = "0";
      c.style.width = "100%";
      c.style.height = "100%";
      c.style.zIndex = String(zIndex);
      c.style.pointerEvents = pointerEvents;
      this.host.appendChild(c);
      return c;
    };

    // Plane 0: WebGPU / Retained SoA Canvas
    this.gpuCanvas = createLayerCanvas(1, "auto");
    // Plane 1: Three.js 3D Stage Canvas
    this.threeCanvas = createLayerCanvas(2, "none");
    // Plane 2: HiDPI Canvas2D CAD & Vector Canvas
    this.canvas2d = createLayerCanvas(3, "none");
    const ctx = this.canvas2d.getContext("2d");
    if (!ctx) throw new Error("[IridicApp] Failed to acquire 2D context.");
    this.ctx2d = ctx;

    // Plane 3: Zero-Reflow DOM Portal Layer (inputs & custom HTML elements)
    this.domLayer = document.createElement("div");
    this.domLayer.style.position = "fixed";
    this.domLayer.style.left = "0";
    this.domLayer.style.top = "0";
    this.domLayer.style.width = "100%";
    this.domLayer.style.height = "100%";
    this.domLayer.style.zIndex = "4";
    this.domLayer.style.pointerEvents = "none";
    this.host.appendChild(this.domLayer);

    // Plane 4: Selectable & SEO Semantic Text Layer (z-index: 5)
    this.ensureSelectionStyles(
      options.seo?.selectionBg ?? "rgba(141, 141, 141, 0.35)",
      options.seo?.selectionColor ?? "#ffffff"
    );
    this.seoLayer = document.createElement("main");
    this.seoLayer.id = "iridic-seo-content";
    this.seoLayer.style.position = "fixed";
    this.seoLayer.style.left = "0";
    this.seoLayer.style.top = "0";
    this.seoLayer.style.width = "100%";
    this.seoLayer.style.height = "100%";
    this.seoLayer.style.zIndex = "5";
    this.seoLayer.style.pointerEvents = "none";
    this.seoLayer.style.overflow = "hidden";
    this.seoLayer.style.color = getDefaultTextColor();
    this.host.appendChild(this.seoLayer);

    if (options.seo) {
      this.setSeoMeta(options.seo);
    }

    this.bindInputListeners();
    this.handleResize();
    window.addEventListener("resize", this.handleResize);
  }

  /**
   * Registers a runtime plugin with pre-frame and post-frame lifecycle hooks.
   */
  public use(plugin: IridicPlugin): this {
    const dispose = plugin.setup({
      onBeforeFrame: (fn) => {
        this.beforeFrameHooks.add(fn);
        return () => this.beforeFrameHooks.delete(fn);
      },
      onAfterFrame: (fn) => {
        this.afterFrameHooks.add(fn);
        return () => this.afterFrameHooks.delete(fn);
      },
    });
    if (typeof dispose === "function") {
      this.pluginCleanups.push(dispose);
    }
    return this;
  }

  /**
   * Loads a custom font (.woff2, .ttf, .otf) into `document.fonts` and refreshes
   * Canvas2D and selectable DOM text metrics immediately.
   */
  public async loadFont(
    family: string,
    source: string | BufferSource,
    options?: CustomFontOptions
  ): Promise<FontFace> {
    const face = await loadFont(family, source, options);
    this.refreshFonts();
    return face;
  }

  /**
   * Dynamically loads an external UMD/IIFE JS library and resolves `window[globalName]`.
   */
  public loadScript<T = unknown>(
    url: string,
    globalName?: string
  ): Promise<T> {
    return loadScript<T>(url, globalName);
  }

  /**
   * Loads and caches custom assets (`image`, `bitmap`, `text`/WGSL, `json`, `arrayBuffer`, `wasm`).
   */
  public loadAsset<K extends AssetKind>(
    url: string,
    kind: K,
    wasmImports?: WebAssembly.Imports
  ): Promise<AssetKindMap[K]> {
    return loadAsset(url, kind, wasmImports);
  }

  /**
   * Forces selectable DOM text layers to recalculate glyph bounds after custom fonts load.
   */
  public refreshFonts(): void {
    themeFontVersion.update((v) => v + 1);
    this.seoDirty = true;
    const clearGeo = (node: IridicNode) => {
      (node as any).__lastGeo = null;
      for (const child of node.children) {
        clearGeo(child);
      }
    };
    for (const root of this.rootNodes) {
      clearGeo(root);
    }
  }

  public setClearColor(color: string): void {
    this.clearColor = color;
    if (this.host === document.body) {
      document.body.style.background = color;
    }
  }

  public setTheme(colors: Partial<IridicThemeColors>): void {
    Object.assign(IridicTheme.colors, colors);
    this.seoLayer.style.color = getDefaultTextColor();
    if (colors.bg) {
      this.setClearColor(colors.bg);
    }
  }

  private ensureSelectionStyles(bg: string, color: string): void {
    const styleId = "iridic-selection-style";
    let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement("style");
      styleEl.id = styleId;
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = `
      #iridic-seo-content,
      #iridic-seo-content * {
        background: transparent !important;
        box-shadow: none !important;
        border: none !important;
        outline: none !important;
      }
      #iridic-seo-content ::selection {
        background: ${bg};
        color: ${color};
      }
      #iridic-seo-content ::-moz-selection {
        background: ${bg};
        color: ${color};
      }
    `;
  }

  public isSeoEnabled(): boolean {
    return this.seoEnabled;
  }

  public markSeoDirty(): void {
    this.seoDirty = true;
  }

  public setSeoMeta(meta: SeoMetaOptions): void {
    if (meta.selectionBg || meta.selectionColor) {
      this.ensureSelectionStyles(
        meta.selectionBg ?? "rgba(141, 141, 141, 0.35)",
        meta.selectionColor ?? "#ffffff"
      );
    }
    if (meta.title) {
      document.title = meta.title;
      this.seoLayer.setAttribute("aria-label", meta.title);
    }

    const upsertMeta = (attr: "name" | "property", key: string, content: string) => {
      let tag = document.head.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
      if (!tag) {
        tag = document.createElement("meta");
        tag.setAttribute(attr, key);
        document.head.appendChild(tag);
      }
      tag.content = content;
    };

    if (meta.description) {
      upsertMeta("name", "description", meta.description);
      upsertMeta("property", "og:description", meta.description);
    }
    if (meta.title) {
      upsertMeta("property", "og:title", meta.title);
    }
    if (meta.keywords && meta.keywords.length > 0) {
      upsertMeta("name", "keywords", meta.keywords.join(", "));
    }
    if (meta.canonicalUrl) {
      let link = document.head.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
      if (!link) {
        link = document.createElement("link");
        link.rel = "canonical";
        document.head.appendChild(link);
      }
      link.href = meta.canonicalUrl;
    }
    if (meta.jsonLd) {
      let script = document.head.querySelector(
        'script[data-iridic-jsonld="true"]'
      ) as HTMLScriptElement | null;
      if (!script) {
        script = document.createElement("script");
        script.type = "application/ld+json";
        script.dataset.iridicJsonld = "true";
        document.head.appendChild(script);
      }
      script.textContent = JSON.stringify(meta.jsonLd);
    }
  }

  public getSeoText(): string {
    this.syncSelectableDomTree();
    return (this.seoLayer.innerText || this.seoLayer.textContent || "").trim();
  }

  public getSeoHtml(): string {
    this.syncSelectableDomTree();
    return this.seoLayer.outerHTML;
  }

  public static async create(
    options: IridicAppOptions = {}
  ): Promise<IridicApp> {
    const maxNodes = options.maxNodes ?? 262_144;
    const kernel = await createKernelInstance(maxNodes);

    activeKernel = kernel;
    ui.__activeKernel = kernel;
    (globalThis as any).__iridicKernel = kernel;

    const app = new IridicApp(kernel, options);

    const requestedBackend =
      options.backend !== undefined ? String(options.backend) : "AUTO";
    const isCanvasForced =
      requestedBackend === "CANVAS2D" ||
      requestedBackend === "CANVAS_2D" ||
      requestedBackend === "2";

    if (!isCanvasForced) {
      const pipeline = await createWebGPUPipelineInstance(app.gpuCanvas, kernel);
      if (pipeline) {
        app.gpuPipeline = pipeline;
        app.activeBackendName = "WEBGPU";
        app.stats.update((s) => ({ ...s, backend: "WEBGPU" }));
      }
    }

    return app;
  }

  public mount(factory: () => IridicNode | IridicNode[]): void {
    this.unmount();
    const res = factory();
    this.rootNodes = Array.isArray(res) ? res : [res];
    this.seoDirty = true;
    this.syncSelectableDomTree();
    this.startLoop();
  }

  public unmount(): void {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    for (const [, entry] of this.threeEntries) {
      entry.cleanup?.();
    }
    this.threeEntries.clear();

    for (const root of this.rootNodes) {
      root.dispose();
    }
    this.rootNodes = [];
    this.domLayer.innerHTML = "";
    this.seoLayer.innerHTML = "";
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (activeAppInstance === this) {
      activeAppInstance = null;
    }
    this.unmount();

    for (const cleanup of this.pluginCleanups) {
      try {
        cleanup();
      } catch (err) {
        console.error("[IridicApp] Plugin cleanup error:", err);
      }
    }
    this.pluginCleanups.length = 0;
    this.beforeFrameHooks.clear();
    this.afterFrameHooks.clear();

    window.removeEventListener("resize", this.handleResize);
    this.threeRenderer?.dispose();
    this.seoLayer.remove();
    this.gpuCanvas.remove();
    this.threeCanvas.remove();
    this.canvas2d.remove();
    this.domLayer.remove();
  }

  /* ==========================================================================
   * SELECTABLE & SEO DOM TREE SYNC
   * ======================================================================== */
  private syncSelectableDomTree(): void {
    if (!this.seoEnabled) return;
    if (highestAllocatedNodeId !== this.lastKnownNodeCount) {
      this.lastKnownNodeCount = highestAllocatedNodeId;
      this.seoDirty = true;
    }

    const { soa } = this.kernel;

    if (this.seoDirty) {
      this.seoDirty = false;
      const desiredTopLevel: HTMLElement[] = [];

      const buildHierarchy = (
        node: IridicNode,
        parentContainer: HTMLElement | null,
        insideControl: boolean
      ) => {
        const visible = (soa.flags[node.id] & NodeFlags.VISIBLE) !== 0;
        const n = node as any;
        const seoEl = n.__seoElement as HTMLElement | undefined;
        const isContainer = Boolean(n.__seoIsContainer);
        const nowControl = insideControl || isLeafInteractiveControl(node);

        if (!visible) {
          if (seoEl && seoEl.parentElement) {
            seoEl.remove();
          }
          return;
        }

        if (nowControl && n.__seoSelectable) {
          n.__demoteToInteractiveLabel?.();
        }

        let nextContainer = parentContainer;
        if (seoEl) {
          if (parentContainer) {
            if (seoEl.parentElement !== parentContainer) {
              parentContainer.appendChild(seoEl);
            }
          } else {
            desiredTopLevel.push(seoEl);
          }
          if (isContainer) {
            nextContainer = seoEl;
          }
        }

        for (const child of node.children) {
          buildHierarchy(child, nextContainer, nowControl);
        }
      };

      for (const root of this.rootNodes) {
        buildHierarchy(root, null, false);
      }

      const currentChildren = this.seoLayer.children;
      let needsSync = currentChildren.length !== desiredTopLevel.length;
      if (!needsSync) {
        for (let i = 0; i < desiredTopLevel.length; i++) {
          if (currentChildren[i] !== desiredTopLevel[i]) {
            needsSync = true;
            break;
          }
        }
      }
      if (needsSync) {
        this.seoLayer.replaceChildren(...desiredTopLevel);
      }
    }

    type ClipRect = { x: number; y: number; w: number; h: number };

    const intersectClip = (a: ClipRect | null, b: ClipRect): ClipRect => {
      if (!a) return b;
      const x1 = Math.max(a.x, b.x);
      const y1 = Math.max(a.y, b.y);
      const x2 = Math.min(a.x + a.w, b.x + b.w);
      const y2 = Math.min(a.y + a.h, b.y + b.h);
      return { x: x1, y: y1, w: Math.max(0, x2 - x1), h: Math.max(0, y2 - y1) };
    };

    const syncCoords = (
      node: IridicNode,
      insideControl: boolean,
      activeClip: ClipRect | null
    ) => {
      if ((soa.flags[node.id] & NodeFlags.VISIBLE) === 0) return;
      const n = node as any;
      const nowControl = insideControl || isLeafInteractiveControl(node);

      if (nowControl && n.__seoSelectable) {
        n.__demoteToInteractiveLabel?.();
      }

      const nextClip = n.clip ? intersectClip(activeClip, node.getBounds()) : activeClip;
      const seoEl = n.__seoElement as HTMLElement | undefined;

      if (seoEl && n.__seoSelectable) {
        const b = node.getBounds();
        const cx = nextClip ? nextClip.x : -1;
        const cy = nextClip ? nextClip.y : -1;
        const cw = nextClip ? nextClip.w : -1;
        const ch = nextClip ? nextClip.h : -1;

        const last = n.__lastGeo as
          | { x: number; y: number; w: number; h: number; cx: number; cy: number; cw: number; ch: number }
          | null;

        if (
          !last ||
          Math.abs(last.x - b.x) >= 0.1 ||
          Math.abs(last.y - b.y) >= 0.1 ||
          Math.abs(last.w - b.w) >= 0.1 ||
          Math.abs(last.h - b.h) >= 0.1 ||
          Math.abs(last.cx - cx) >= 0.1 ||
          Math.abs(last.cy - cy) >= 0.1 ||
          Math.abs(last.cw - cw) >= 0.1 ||
          Math.abs(last.ch - ch) >= 0.1
        ) {
          n.__lastGeo = { x: b.x, y: b.y, w: b.w, h: b.h, cx, cy, cw, ch };
          const align = (n.__seoAlign as string) ?? "left";
          const isMultiline = Boolean(n.__seoMultiline);

          if (isMultiline) {
            seoEl.style.width = b.w > 0 ? `${b.w.toFixed(1)}px` : "auto";
            seoEl.style.maxWidth = b.w > 0 ? `${b.w.toFixed(1)}px` : "none";
            seoEl.style.height = "auto";
            seoEl.style.lineHeight = "1.45";
          } else {
            seoEl.style.width =
              align === "left"
                ? "max-content"
                : b.w > 0
                  ? `${b.w.toFixed(1)}px`
                  : "max-content";
            seoEl.style.maxWidth = b.w > 0 ? `${b.w.toFixed(1)}px` : "none";
            seoEl.style.height = b.h > 0 ? `${b.h.toFixed(1)}px` : "auto";
            seoEl.style.lineHeight = b.h > 0 ? `${b.h.toFixed(1)}px` : "normal";
          }
          seoEl.style.transform = `translate3d(${b.x.toFixed(1)}px, ${b.y.toFixed(1)}px, 0)`;

          if (nextClip) {
            const effW = Math.max(1, b.w);
            const effH = Math.max(1, b.h);
            const outOfView =
              b.x + effW <= nextClip.x ||
              b.x >= nextClip.x + nextClip.w ||
              b.y + effH <= nextClip.y ||
              b.y >= nextClip.y + nextClip.h;

            if (outOfView) {
              seoEl.style.visibility = "hidden";
              seoEl.style.pointerEvents = "none";
            } else {
              seoEl.style.visibility = "visible";
              seoEl.style.pointerEvents = "auto";
              const top = Math.max(0, nextClip.y - b.y);
              const left = Math.max(0, nextClip.x - b.x);
              const bottom = Math.max(0, b.y + effH - (nextClip.y + nextClip.h));
              const right = Math.max(0, b.x + effW - (nextClip.x + nextClip.w));
              if (top > 0.5 || right > 0.5 || bottom > 0.5 || left > 0.5) {
                seoEl.style.clipPath = `inset(${top.toFixed(1)}px ${right.toFixed(1)}px ${bottom.toFixed(1)}px ${left.toFixed(1)}px)`;
              } else {
                seoEl.style.clipPath = "none";
              }
            }
          } else {
            seoEl.style.visibility = "visible";
            seoEl.style.pointerEvents = "auto";
            seoEl.style.clipPath = "none";
          }
        }
      }

      for (const child of node.children) {
        syncCoords(child, nowControl, nextClip);
      }
    };

    for (const root of this.rootNodes) {
      syncCoords(root, false, null);
    }
  }

  /* ==========================================================================
   * VIEWPORT RESIZE & HIT-TEST EVENT DISPATCH
   * ======================================================================== */
  private readonly handleResize = (): void => {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    const dpr = Math.min(2, window.devicePixelRatio || 1);

    this.gpuCanvas.width = Math.floor(w * dpr);
    this.gpuCanvas.height = Math.floor(h * dpr);
    if (this.gpuPipeline) {
      if (typeof this.gpuPipeline.resize === "function") {
        this.gpuPipeline.resize(w, h, dpr);
      } else if (typeof this.gpuPipeline.setViewport === "function") {
        this.gpuPipeline.setViewport(w, h, dpr);
      }
    }

    this.threeCanvas.width = Math.floor(w * dpr);
    this.threeCanvas.height = Math.floor(h * dpr);
    if (this.threeRenderer) {
      this.threeRenderer.setPixelRatio(dpr);
      this.threeRenderer.setSize(w, h, false);
    }

    this.canvas2d.width = Math.floor(w * dpr);
    this.canvas2d.height = Math.floor(h * dpr);

    pinRootOrigin(this.kernel);
    const k = this.kernel as any;
    if (typeof k.setViewport === "function") {
      k.setViewport(w, h, dpr);
    } else if (typeof k.resize === "function") {
      k.resize(w, h, dpr);
    }
  };

  private hitTest(x: number, y: number): IridicNode | null {
    const { soa } = this.kernel;

    const visit = (node: IridicNode): IridicNode | null => {
      if ((soa.flags[node.id] & NodeFlags.VISIBLE) === 0) return null;

      for (let i = node.children.length - 1; i >= 0; i--) {
        const hit = visit(node.children[i]);
        if (hit) return hit;
      }

      const b = node.getBounds();
      const inside =
        x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
      if (!inside) return null;

      const n = node as any;
      if (
        isLeafInteractiveControl(node) ||
        n.interactive ||
        n.onPointerDown ||
        n.onPointerMove ||
        n.onPointerUp ||
        n.onWheel
      ) {
        return node;
      }
      return null;
    };

    for (let i = this.rootNodes.length - 1; i >= 0; i--) {
      const hit = visit(this.rootNodes[i]);
      if (hit) return hit;
    }
    return null;
  }

  private dispatchPointerEvent(
    type: "down" | "move" | "up" | "click" | "wheel",
    e: MouseEvent | WheelEvent
  ): void {
    const x = e.clientX;
    const y = e.clientY;
    const hit = this.hitTest(x, y);

    if (type === "move") {
      if (hit && isLeafInteractiveControl(hit)) {
        this.gpuCanvas.style.cursor = "pointer";
      } else {
        this.gpuCanvas.style.cursor = "default";
      }

      if (hit !== this.hoveredNode) {
        if (this.hoveredNode && (this.hoveredNode as any).onPointerLeave) {
          const pb = this.hoveredNode.getBounds();
          (this.hoveredNode as any).onPointerLeave({
            x,
            y,
            localX: x - pb.x,
            localY: y - pb.y,
            buttons: e.buttons,
            button: e.button,
            stopPropagation: () => {},
          });
        }
        this.hoveredNode = hit;
      }
    }

    let stopped = false;
    let cursor: IridicNode | null = hit;
    while (cursor && !stopped) {
      const b = cursor.getBounds();
      const payload: WheelEventPayload = {
        x,
        y,
        localX: x - b.x,
        localY: y - b.y,
        buttons: e.buttons,
        button: e.button,
        deltaX: (e as WheelEvent).deltaX ?? 0,
        deltaY: (e as WheelEvent).deltaY ?? 0,
        stopPropagation: () => {
          stopped = true;
        },
      };

      const c = cursor as any;
      if (type === "down" && c.onPointerDown) c.onPointerDown(payload);
      else if (type === "move" && c.onPointerMove) c.onPointerMove(payload);
      else if (type === "up" && c.onPointerUp) c.onPointerUp(payload);
      else if (type === "click" && c.onClick) c.onClick(payload);
      else if (type === "wheel" && c.onWheel) {
        e.preventDefault();
        c.onWheel(payload);
      }

      cursor = cursor.parent;
    }
  }

  private bindInputListeners(): void {
    const target = this.gpuCanvas;
    target.addEventListener("pointerdown", (e) => {
      const hit = this.hitTest(e.clientX, e.clientY);
      if (hit && isLeafInteractiveControl(hit)) {
        window.getSelection()?.removeAllRanges();
      }
      this.dispatchPointerEvent("down", e);
    });
    window.addEventListener("pointermove", (e) =>
      this.dispatchPointerEvent("move", e)
    );
    window.addEventListener("pointerup", (e) =>
      this.dispatchPointerEvent("up", e)
    );
    target.addEventListener("click", (e) =>
      this.dispatchPointerEvent("click", e)
    );
    target.addEventListener(
      "wheel",
      (e) => this.dispatchPointerEvent("wheel", e),
      { passive: false }
    );

    this.seoLayer.addEventListener(
      "wheel",
      (e) => this.dispatchPointerEvent("wheel", e),
      { passive: false }
    );
  }

  /* ==========================================================================
   * MAIN 60-240HZ DETERMINISTIC FRAME LOOP
   * ======================================================================== */
  private startLoop(): void {
    this.startTime = performance.now();
    this.lastFrameTime = this.startTime;

    const tick = (now: number) => {
      if (this.disposed) return;
      this.rafId = requestAnimationFrame(tick);

      const frameStart = performance.now();
      const dt = Math.min(0.05, Math.max(0.0001, (now - this.lastFrameTime) / 1000));
      const elapsed = (now - this.startTime) / 1000;
      this.lastFrameTime = now;

      // 0. Plugin pre-frame hooks
      for (const fn of this.beforeFrameHooks) {
        fn(dt, elapsed);
      }

      const viewW = Math.max(1, window.innerWidth);
      const viewH = Math.max(1, window.innerHeight);

      const k = this.kernel as any;
      const { soa } = this.kernel;
      pinRootOrigin(this.kernel);

      for (const root of this.rootNodes) {
        const anch =
          ((root as any).__anchor as number | undefined) ??
          ((soa as any).anchor ? (soa as any).anchor[root.id] : 0);
        if (
          (anch & AnchorFlags.LEFT) !== 0 &&
          (anch & AnchorFlags.RIGHT) !== 0
        ) {
          const ox = soa.offsetX[root.id] || 0;
          soa.width[root.id] = Math.max(100, viewW - ox * 2);
        }
        if (
          (anch & AnchorFlags.TOP) !== 0 &&
          (anch & AnchorFlags.BOTTOM) !== 0
        ) {
          const oy = soa.offsetY[root.id] || 0;
          soa.height[root.id] = Math.max(100, viewH - oy - 14);
        }
      }

      // 1. Component per-frame controllers & bottom-up container layout pass
      this.runTreePrePass(dt, elapsed);

      // 2. C++20 O(N) DAG Layout Pass
      if (typeof k.solveLayout === "function") k.solveLayout(viewW, viewH);
      else if (typeof k.computeLayout === "function") k.computeLayout(viewW, viewH);
      else if (typeof k.layout === "function") k.layout(viewW, viewH);

      pinRootOrigin(this.kernel);
      for (const root of this.rootNodes) {
        if ((root as any).__isModal) continue;
        const rx = soa.offsetX[root.id] || 0;
        const ry = soa.offsetY[root.id] || 0;
        if (
          Math.abs(soa.targetX[root.id] - rx) > 1 ||
          Math.abs(soa.targetY[root.id] - ry) > 1
        ) {
          const dx = rx - soa.targetX[root.id];
          const dy = ry - soa.targetY[root.id];
          this.shiftSubtree(root, dx, dy);
        }
      }

      // 3. Post-layout hooks & modal centering
      this.runTreePostLayout();

      // 4. 4-wide WASM SIMD128 Spring Integrator + Frustum Culling
      let stepVis: number | undefined;
      if (typeof k.stepFrame === "function") stepVis = k.stepFrame(dt, viewW, viewH);
      else if (typeof k.step === "function") stepVis = k.step(dt, viewW, viewH);
      else if (typeof k.update === "function") stepVis = k.update(dt, viewW, viewH);
      else if (typeof k.tick === "function") stepVis = k.tick(dt, viewW, viewH);

      if (typeof stepVis === "number" && Number.isFinite(stepVis) && stepVis > 0) {
        this.lastVisibleNodeCount = stepVis;
      }

      pinRootOrigin(this.kernel);

      // 5. Render Plane 0 (WebGPU / SoA), Plane 1 (Three.js), Plane 2 (Canvas2D), Plane 3 (DOM), Plane 4 (Selectable Text)
      this.renderSoAPlane();
      this.renderThreePlane(dt, elapsed);
      this.renderCanvas2DPlane(elapsed);
      this.syncDomPortals();
      this.syncSelectableDomTree();

      // 5.5. Plugin post-frame hooks
      for (const fn of this.afterFrameHooks) {
        fn(dt, elapsed);
      }

      // 6. Telemetry update
      const cpuMs = performance.now() - frameStart;
      this.frameTimeMs.set(cpuMs.toFixed(1));
      this.fpsAccumTime += dt;
      this.fpsAccumFrames += 1;
      if (this.fpsAccumTime >= 0.4) {
        this.fps.set(Math.round(this.fpsAccumFrames / this.fpsAccumTime));
        this.fpsAccumTime = 0;
        this.fpsAccumFrames = 0;

        const reportedActive =
          typeof k.getActiveNodeCount === "function"
            ? k.getActiveNodeCount()
            : (k.activeNodeCount ?? 0);
        const activeNodes = Math.max(
          Number.isFinite(reportedActive) ? reportedActive : 0,
          highestAllocatedNodeId
        );
        const reportedVisible =
          typeof k.getVisibleNodeCount === "function"
            ? k.getVisibleNodeCount()
            : (k.visibleCount ?? 0);
        const visibleNodes = Math.max(
          Number.isFinite(reportedVisible) ? reportedVisible : 0,
          this.lastVisibleNodeCount,
          activeNodes
        );

        this.stats.set({
          activeNodes,
          visibleNodes,
          arenaBytesUsed: activeNodes * 128,
          arenaBytesTotal: 112 * 1024 * 1024,
          backend: this.activeBackendName,
        });
      }
    };

    this.rafId = requestAnimationFrame(tick);
  }

  private shiftSubtree(node: IridicNode, dx: number, dy: number): void {
    const { soa } = this.kernel;
    const id = node.id;
    soa.targetX[id] += dx;
    soa.targetY[id] += dy;
    if ((soa.flags[id] & NodeFlags.SPRING_ACTIVE) === 0) {
      soa.posX[id] += dx;
      soa.posY[id] += dy;
    }
    for (const child of node.children) {
      this.shiftSubtree(child, dx, dy);
    }
  }

  private runTreePrePass(dt: number, elapsed: number): void {
    const { soa } = this.kernel;

    const visit = (node: IridicNode) => {
      const n = node as any;
      if (typeof n.runFrame === "function") n.runFrame(dt, elapsed);
      else if (typeof n.onFrame === "function") n.onFrame(dt, elapsed);

      if (typeof n.onBeforeLayout === "function") n.onBeforeLayout();

      // Measure & position children bottom-up so nested rows/cols report exact bounds
      for (const child of node.children) {
        visit(child);
      }

      const mode = n.__layoutMode as "row" | "col" | undefined;
      if (mode) {
        const gap = (n.__layoutGap as number) ?? 0;
        let cursor = 0;
        let maxCross = 0;
        let count = 0;

        for (const child of node.children) {
          const cid = child.id;
          if ((soa.flags[cid] & NodeFlags.VISIBLE) === 0) continue;

          if (mode === "row") {
            soa.offsetX[cid] = cursor;
            const cw = Math.max(0, soa.width[cid] || 0);
            const ch = Math.max(0, soa.height[cid] || 0);
            cursor += cw + gap;
            if (ch > maxCross) maxCross = ch;
          } else {
            soa.offsetY[cid] = cursor;
            const cw = Math.max(0, soa.width[cid] || 0);
            const ch = Math.max(0, soa.height[cid] || 0);
            cursor += ch + gap;
            if (cw > maxCross) maxCross = cw;
          }
          count += 1;
        }

        const mainSpan = count > 0 ? Math.max(0, cursor - gap) : 0;
        if (mode === "row") {
          if (!n.__hasExplicitW) soa.width[node.id] = mainSpan;
          if (!n.__hasExplicitH) soa.height[node.id] = maxCross;
        } else {
          if (!n.__hasExplicitW) soa.width[node.id] = maxCross;
          if (!n.__hasExplicitH) soa.height[node.id] = mainSpan;
        }
      }
    };

    for (const root of this.rootNodes) visit(root);
  }

  private runTreePostLayout(): void {
    const { soa } = this.kernel;
    const visit = (node: IridicNode) => {
      if ((node as any).__isModal && (soa.flags[node.id] & NodeFlags.VISIBLE) !== 0) {
        const w = soa.width[node.id] || 420;
        const h = soa.height[node.id] || 240;
        const cx = Math.max(0, (window.innerWidth - w) * 0.5);
        const cy = Math.max(0, (window.innerHeight - h) * 0.5);
        soa.posX[node.id] = cx;
        soa.posY[node.id] = cy;
      }

      // Keep row/col children strictly aligned to parent screen position
      const mode = (node as any).__layoutMode as "row" | "col" | undefined;
      if (mode) {
        const px = soa.posX[node.id];
        const py = soa.posY[node.id];
        for (const child of node.children) {
          const cid = child.id;
          if ((soa.flags[cid] & NodeFlags.SPRING_ACTIVE) === 0) {
            soa.posX[cid] = px + (soa.offsetX[cid] || 0);
            soa.posY[cid] = py + (soa.offsetY[cid] || 0);
            soa.targetX[cid] = soa.posX[cid];
            soa.targetY[cid] = soa.posY[cid];
          }
        }
      }

      if (node.onAfterLayout) node.onAfterLayout();
      for (const child of node.children) visit(child);
    };
    for (const root of this.rootNodes) visit(root);
  }

  private renderSoAPlane(): void {
    if (this.gpuPipeline && typeof this.gpuPipeline.render === "function") {
      const k = this.kernel as any;
      const reportedVisible =
        typeof k.getVisibleNodeCount === "function"
          ? k.getVisibleNodeCount()
          : (k.visibleCount ?? 0);
      const visibleCount = Math.max(
        Number.isFinite(reportedVisible) ? reportedVisible : 0,
        this.lastVisibleNodeCount,
        highestAllocatedNodeId
      );
      this.gpuPipeline.render(this.kernel, visibleCount);
      return;
    }

    const ctx = this.gpuCanvas.getContext("2d");
    if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = this.gpuCanvas.width / dpr;
    const h = this.gpuCanvas.height / dpr;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.fillStyle = this.clearColor;
    ctx.fillRect(0, 0, w, h);

    const { soa } = this.kernel;
    const maxId = Math.min(
      soa.posX.length,
      Math.max(highestAllocatedNodeId + 64, 4096)
    );

    for (let id = 1; id < maxId; id++) {
      if ((soa.flags[id] & NodeFlags.VISIBLE) === 0) continue;
      const rgba = soa.rgba[id];
      if ((rgba >>> 24) === 0) continue;
      const nw = soa.width[id];
      const nh = soa.height[id];
      if (nw <= 0 || nh <= 0) continue;

      ctx.fillStyle = unpackABGR(rgba);
      const rad = soa.cornerRadius[id];
      if (rad > 0.01) {
        traceRoundedRect(ctx, soa.posX[id], soa.posY[id], nw, nh, rad);
        ctx.fill();
      } else {
        ctx.fillRect(soa.posX[id], soa.posY[id], nw, nh);
      }
    }
    ctx.restore();
  }

  private renderThreePlane(dt: number, elapsed: number): void {
    const activeSpecs: Array<{ node: IridicNode; spec: ThreeMountSpec }> = [];
    const { soa } = this.kernel;

    const collect = (node: IridicNode) => {
      if ((soa.flags[node.id] & NodeFlags.VISIBLE) === 0) return;
      const n = node as any;
      const spec = (n.threeViewport ?? n.threeMount ?? n.three) as
        | ThreeMountSpec
        | undefined;
      if (spec) activeSpecs.push({ node, spec });
      for (const child of node.children) collect(child);
    };
    for (const root of this.rootNodes) collect(root);

    if (activeSpecs.length === 0) {
      if (this.threeRenderer) {
        this.threeRenderer.clear();
      }
      return;
    }

    if (!this.threeRenderer) {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      this.threeRenderer = new THREE.WebGLRenderer({
        canvas: this.threeCanvas,
        alpha: true,
        antialias: true,
        powerPreference: "high-performance",
      });
      this.threeRenderer.setPixelRatio(dpr);
      this.threeRenderer.setSize(window.innerWidth, window.innerHeight, false);
      this.threeRenderer.setScissorTest(true);
      this.threeRenderer.autoClear = false;
    }

    const renderer = this.threeRenderer;
    renderer.setScissor(0, 0, window.innerWidth, window.innerHeight);
    renderer.clearColor();
    renderer.clearDepth();

    const winH = window.innerHeight;

    for (const { node, spec } of activeSpecs) {
      const b = node.getBounds();
      if (b.w < 2 || b.h < 2) continue;

      let entry = this.threeEntries.get(node.id);
      if (!entry) {
        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(
          spec.fov ?? 45,
          b.w / Math.max(1, b.h),
          spec.near ?? 0.1,
          spec.far ?? 1000
        );
        const cleanup = spec.setup({ scene, camera, renderer, target: node }) || undefined;
        entry = { node, spec, scene, camera, cleanup };
        this.threeEntries.set(node.id, entry);
      }

      const nextAspect = b.w / Math.max(1, b.h);
      if (Math.abs(entry.camera.aspect - nextAspect) > 1e-4) {
        entry.camera.aspect = nextAspect;
        entry.camera.updateProjectionMatrix();
      }

      spec.onFrame?.(
        {
          scene: entry.scene,
          camera: entry.camera,
          renderer,
          target: node,
        },
        dt,
        elapsed
      );

      const glY = winH - (b.y + b.h);
      renderer.setViewport(b.x, glY, b.w, b.h);
      renderer.setScissor(b.x, glY, b.w, b.h);
      renderer.clearDepth();
      renderer.render(entry.scene, entry.camera);
    }
  }

  private renderCanvas2DPlane(elapsed: number): void {
    const c = this.ctx2d;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = this.canvas2d.width / dpr;
    const h = this.canvas2d.height / dpr;

    c.save();
    c.scale(dpr, dpr);
    c.clearRect(0, 0, w, h);
    c.shadowBlur = 0;
    c.shadowColor = "transparent";

    const { soa } = this.kernel;
    const paintNode = (node: IridicNode) => {
      if (node.id === 0) return;
      if ((soa.flags[node.id] & NodeFlags.VISIBLE) === 0) return;
      const b = node.getBounds();
      const clipped = Boolean((node as any).clip);

      if (clipped) {
        c.save();
        c.beginPath();
        c.rect(b.x, b.y, b.w, b.h);
        c.clip();
      }

      if (node.canvasPainter && b.w > 0 && b.h > 0) {
        node.canvasPainter(c, b, elapsed);
      }

      for (const child of node.children) {
        paintNode(child);
      }

      if (clipped) {
        c.restore();
      }
    };

    for (const root of this.rootNodes) {
      paintNode(root);
    }
    c.restore();
  }

  private syncDomPortals(): void {
    const { soa } = this.kernel;
    const visit = (node: IridicNode) => {
      const visible = (soa.flags[node.id] & NodeFlags.VISIBLE) !== 0;
      const n = node as any;
      const el = (node.domElement ?? n._domElement ?? n.element) as
        | HTMLElement
        | undefined;
      if (el instanceof HTMLElement) {
        if (!el.parentElement) {
          el.style.position = "absolute";
          el.style.left = "0px";
          el.style.top = "0px";
          el.style.pointerEvents = "auto";
          this.domLayer.appendChild(el);
        }
        const b = node.getBounds();
        if (!visible || b.w <= 0 || b.h <= 0) {
          el.style.display = "none";
        } else {
          el.style.display = "block";
          el.style.width = `${Math.max(0, b.w)}px`;
          el.style.height = `${Math.max(0, b.h)}px`;
          el.style.transform = `translate3d(${b.x.toFixed(1)}px, ${b.y.toFixed(1)}px, 0)`;
        }
      }
      for (const child of node.children) visit(child);
    };
    for (const root of this.rootNodes) visit(root);
  }
}