import * as THREE from "three";
import {
  IridicKernel,
  NodeFlags,
} from "../bridge/index.js";
import * as IndexMod from "./index.js";
import { IridicNode } from "./node.js";
import {
  computed,
  effect,
  ReadonlySignal,
  Signal,
  signal,
  untrack,
} from "./signals.js";
import {
  loadAsset,
  loadFont,
  loadScript,
  useAsyncResource,
  type AssetKind,
  type AssetKindMap,
  type CustomFontOptions,
} from "./assets.js";

/* ============================================================================
 * INTERNAL SYMBOLS & CONTEXT REGISTRY
 * ========================================================================== */
const COMPONENT_DEF_SYM = Symbol("iridic.component.def");
const NODE_CONTEXT_SYM = Symbol("iridic.node.context");
const NODE_HANDLE_SYM = Symbol("iridic.node.handle");

let cachedKernel: IridicKernel | null = null;

export type IridicSoAViews = IridicKernel["soa"];

export interface SoANodeConfig {
  parentId?: number;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  radius?: number;
  rgba?: number;
  flags?: number;
}

export interface ContextKey<T> {
  readonly id: symbol;
  readonly description: string;
  readonly defaultValue?: T;
}

export function createContextKey<T>(
  description: string,
  defaultValue?: T
): ContextKey<T> {
  return { id: Symbol(description), description, defaultValue };
}

/* ============================================================================
 * COMPONENT TYPES, LIFECYCLE & MULTI-BACKEND INTERFACES
 * ========================================================================== */
export type ComponentChild =
  | IridicNode
  | readonly IridicNode[]
  | null
  | undefined
  | false;

export type ComponentChildren = ComponentChild | readonly ComponentChild[];

export interface BaseComponentProps {
  children?: ComponentChildren;
  slots?: Record<string, ComponentChildren>;
}

export interface NodeBounds {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ThreeMountContext {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  target: IridicNode;
}

export interface ThreeMountSpec {
  target?: IridicNode;
  fov?: number;
  near?: number;
  far?: number;
  setup: (three: ThreeMountContext) => void | (() => void);
  onFrame?: (three: ThreeMountContext, dt: number, elapsed: number) => void;
}

/** Backward-compatible alias exported by ui/index.ts */
export type ThreeMountOptions = ThreeMountSpec;

export interface WebGPUMountContext {
  device: GPUDevice;
  queue: GPUQueue;
  format: GPUTextureFormat;
  target: IridicNode;
}

export interface WebGPUMountSpec {
  target?: IridicNode;
  setup: (gpu: WebGPUMountContext) => void | (() => void);
  onFrame?: (
    gpu: WebGPUMountContext,
    bounds: NodeBounds,
    dt: number,
    elapsed: number
  ) => void;
}

export interface DomMountOptions {
  width?: number | Signal<number> | ReadonlySignal<number>;
  height?: number | Signal<number> | ReadonlySignal<number>;
  x?: number | Signal<number> | ReadonlySignal<number>;
  y?: number | Signal<number> | ReadonlySignal<number>;
  className?: string;
  style?: Partial<CSSStyleDeclaration>;
}

export interface SpringOptions {
  targetX?: number;
  targetY?: number;
  stiffness?: number;
  damping?: number;
  wake?: boolean;
}

export interface StructuredComponentResult<H = unknown> {
  root: IridicNode | IridicNode[];
  handle?: H;
  onMount?: () => void | (() => void);
  onFrame?: (dt: number, elapsed: number) => void;
  onResize?: (bounds: NodeBounds) => void;
  onDispose?: () => void;
}

export type ComponentReturn<H = unknown> =
  | IridicNode
  | IridicNode[]
  | StructuredComponentResult<H>
  | void;

export type BehaviorHook<Options = void, Result = void> = (
  ctx: ComponentContext<any>,
  options: Options
) => Result;

export function defineBehavior<Options = void, Result = void>(
  hook: BehaviorHook<Options, Result>
): BehaviorHook<Options, Result> {
  return hook;
}

type UiBuilder = typeof IndexMod.ui;

/* ============================================================================
 * COMPONENT CONTEXT (Unlimited Hardware, Layout, Reactive & Composition SDK)
 * ========================================================================== */
export interface ComponentContext<
  Props = any,
  SuperHandle = unknown,
> {
  /** Direct access to the underlying C++20/WASM kernel */
  readonly kernel: IridicKernel;
  /** Zero-copy Float32Array / Uint32Array views over the 112 MB LinearArena */
  readonly soa: IridicSoAViews;
  /** Current root node of the component */
  readonly root: IridicNode;
  /** Handle exposed by the parent component when inside `.extend()` */
  readonly superHandle: SuperHandle | undefined;
  /** Resolved props passed to this component instance */
  readonly props: Props;

  /* --- Root & Slot Management --- */
  setRoot<T extends IridicNode>(node: T): T;
  expose<H>(handle: H): H;
  slot(
    children?: ComponentChildren,
    container?: IridicNode
  ): IridicNode[];

  /* --- Built-in Primitives & Sub-Component Instantiation --- */
  box: UiBuilder["box"];
  row: UiBuilder["row"];
  col: UiBuilder["col"];
  text: UiBuilder["text"];
  heading: UiBuilder["heading"];
  badge: UiBuilder["badge"];
  divider: UiBuilder["divider"];
  button: UiBuilder["button"];
  toggle: UiBuilder["toggle"];
  slider: UiBuilder["slider"];
  input: UiBuilder["input"];
  canvas: UiBuilder["canvas"];
  dom: UiBuilder["dom"];
  modal: UiBuilder["modal"];
  splitPane: UiBuilder["splitPane"];
  component: UiBuilder["component"];

  /* --- Plane 0: Raw C++20 WASM SoA & SIMD128 Spring Physics --- */
  spawnSoANode(config: SoANodeConfig): number;
  spawnSoABatch(
    count: number,
    init: (index: number, nodeId: number, soa: IridicSoAViews) => void
  ): Uint32Array;
  freeSoANode(nodeId: number): void;
  setSpring(nodeId: number, opts: SpringOptions): void;
  impulse(nodeId: number, vx: number, vy: number): void;

  /* --- Plane 1: Direct WebGPU Compute / Render Hook --- */
  mountWebGPU(spec: WebGPUMountSpec): void;

  /* --- Plane 2: Unrestricted Three.js 3D Stage + Raycaster --- */
  mountThree(spec: ThreeMountSpec): void;
  raycastThree(
    localX: number,
    localY: number,
    objects: THREE.Object3D[],
    recursive?: boolean
  ): THREE.Intersection[];

  /* --- Plane 3: Multi-Layer HiDPI Canvas2D Painters --- */
  onCanvasDraw(
    painter: (
      ctx: CanvasRenderingContext2D,
      bounds: NodeBounds,
      timeSeconds: number
    ) => void,
    target?: IridicNode,
    layer?: "under" | "over"
  ): void;

  /* --- Plane 4: Zero-Reflow DOM / Web Component Portal --- */
  mountDom(
    elementOrHtml:
      | HTMLElement
      | string
      | ((ctx: ComponentContext<Props>) => HTMLElement),
    options?: DomMountOptions
  ): IridicNode;

  /* --- Custom Fonts, External JS Scripts & Typed Assets --- */
  loadFont(
    family: string,
    source: string | BufferSource,
    options?: CustomFontOptions
  ): ReturnType<typeof useAsyncResource<FontFace>>;
  loadAsset<K extends AssetKind>(
    url: string,
    kind: K,
    wasmImports?: WebAssembly.Imports
  ): ReturnType<typeof useAsyncResource<AssetKindMap[K]>>;
  loadScript<T = unknown>(
    url: string,
    globalName?: string
  ): ReturnType<typeof useAsyncResource<T>>;

  /* --- Composable Behaviors & Hierarchical Context DI --- */
  use<Options, Result>(
    behavior: BehaviorHook<Options, Result>,
    options?: Options
  ): Result;
  provide<T>(key: ContextKey<T>, value: T): void;
  inject<T>(key: ContextKey<T>, fallback?: T): T | undefined;

  /* --- Component-Scoped Reactive Signals (Auto-Disposed) --- */
  signal<T>(initialValue: T): Signal<T>;
  computed<T>(fn: () => T): ReadonlySignal<T>;
  effect(fn: () => void | (() => void)): () => void;
  watch<T>(
    source: () => T,
    callback: (next: T, prev: T | undefined) => void,
    options?: { immediate?: boolean }
  ): () => void;

  /* --- Deterministic Lifecycle & Layout Hooks --- */
  onMount(fn: () => void | (() => void)): void;
  onFrame(fn: (dt: number, elapsed: number) => void): void;
  onBeforeLayout(fn: () => void): void;
  onAfterLayout(fn: () => void): void;
  onResize(fn: (bounds: NodeBounds) => void): void;
  onDispose(fn: () => void): void;
}

/** Backward-compatible alias exported by ui/index.ts */
export type IridicComponentContext<
  Props = any,
  SuperHandle = unknown,
> = ComponentContext<Props, SuperHandle>;

/* ============================================================================
 * COMPONENT DEFINITION & .extend() INHERITANCE CONTRACT
 * ========================================================================== */
export type ComponentSetupFn<
  Props = any,
  Handle = unknown,
  SuperHandle = unknown,
> = (
  props: Props,
  ctx: ComponentContext<Props, SuperHandle>
) => ComponentReturn<Handle>;

export type ComponentExtendFn<
  BaseProps = any,
  ExtProps = any,
  Handle = unknown,
  BaseHandle = unknown,
> = (
  props: BaseProps & ExtProps,
  ctx: ComponentContext<BaseProps & ExtProps, BaseHandle>,
  superRender: (overrideProps?: Partial<BaseProps>) => IridicNode
) => ComponentReturn<Handle>;

export interface DefineComponentOptions<
  Props = any,
  Handle = unknown,
> {
  name?: string;
  defaults?: Partial<Props>;
  setup: ComponentSetupFn<Props, Handle>;
}

export interface ComponentDefinition<
  Props = any,
  Handle = unknown,
> {
  /** Direct functional invocation: `MyComponent(props, children)` */
  (props?: Props, children?: ComponentChildren): IridicNode;

  readonly [COMPONENT_DEF_SYM]: true;
  readonly displayName: string;
  readonly setup: ComponentSetupFn<Props, Handle>;

  /**
   * Extend this component with new props, wrapped/augmented layout trees,
   * extra WebGPU/Three.js/Canvas2D/DOM layers, or extended imperative handles.
   */
  extend<
    ExtProps = {},
    NewHandle = Handle,
  >(
    extender: ComponentExtendFn<Props, ExtProps, NewHandle, Handle>,
    displayName?: string
  ): ComponentDefinition<Props & ExtProps, NewHandle>;

  /** Create a specialized variant with pre-bound default props */
  withDefaults(
    defaults: Partial<Props>,
    displayName?: string
  ): ComponentDefinition<Props, Handle>;
}

/** Backward-compatible alias exported by ui/index.ts */
export type IridicComponent<
  Props = any,
  Handle = unknown,
> = ComponentDefinition<Props, Handle>;

export function isComponentDefinition(
  val: unknown
): val is ComponentDefinition<any, any> {
  return (
    typeof val === "function" &&
    Boolean((val as any)[COMPONENT_DEF_SYM])
  );
}

/** Retrieve the imperative handle exposed by a component instance, if any */
export function getComponentHandle<H = unknown>(
  node: IridicNode
): H | undefined {
  return (node as any)[NODE_HANDLE_SYM] as H | undefined;
}

/* ============================================================================
 * INTERNAL RUNTIME CONTROLLER PER COMPONENT INSTANCE
 * ========================================================================== */
function flattenChildren(
  input: ComponentChildren,
  out: IridicNode[] = []
): IridicNode[] {
  if (!input) return out;
  if (Array.isArray(input)) {
    for (const item of input) {
      flattenChildren(item, out);
    }
  } else if (input instanceof IridicNode) {
    out.push(input);
  }
  return out;
}

function getUi(): UiBuilder {
  return IndexMod.ui;
}

class ComponentInstanceController<Props = any> {
  public readonly kernel: IridicKernel;
  public readonly soa: IridicSoAViews;
  public rootNode: IridicNode | null = null;
  public exposedHandle: unknown = undefined;
  public superHandle: unknown = undefined;

  private readonly ownedSoAProxies = new Map<number, IridicNode>();
  private readonly cleanups: Array<() => void> = [];
  private readonly mountHooks: Array<() => void | (() => void)> = [];
  private readonly frameHooks: Array<(dt: number, elapsed: number) => void> = [];
  private readonly beforeLayoutHooks: Array<() => void> = [];
  private readonly afterLayoutHooks: Array<() => void> = [];
  private readonly resizeHooks: Array<(bounds: NodeBounds) => void> = [];
  private readonly providedValues = new Map<symbol, unknown>();

  private mounted = false;
  private disposed = false;
  private lastW = Number.NaN;
  private lastH = Number.NaN;

  private activeThreeCamera: THREE.PerspectiveCamera | null = null;
  private activeThreeTarget: IridicNode | null = null;

  constructor(
    kernel: IridicKernel,
    private readonly props: Props,
    private readonly baseCtx?: any
  ) {
    this.kernel = kernel;
    this.soa = kernel.soa;
  }

  public createContext(): ComponentContext<Props, any> {
    const self = this;
    const u = getUi();

    const ctx: ComponentContext<Props, any> = {
      kernel: this.kernel,
      soa: this.soa,
      get root(): IridicNode {
        if (!self.rootNode) {
          self.rootNode = u.box({ width: 0, height: 0, bg: "#00000000" });
        }
        return self.rootNode;
      },
      get superHandle(): unknown {
        return self.superHandle;
      },
      props: this.props,

      setRoot<T extends IridicNode>(node: T): T {
        self.rootNode = node;
        (node as any)[NODE_CONTEXT_SYM] = self;
        return node;
      },

      expose<H>(handle: H): H {
        self.exposedHandle = handle;
        if (self.rootNode) {
          (self.rootNode as any)[NODE_HANDLE_SYM] = handle;
        }
        return handle;
      },

      slot(
        children?: ComponentChildren,
        container?: IridicNode
      ): IridicNode[] {
        const list = flattenChildren(children ?? (self.props as any)?.children);
        const target = container ?? self.rootNode;
        if (target) {
          for (const child of list) {
            target.add(child);
          }
        }
        return list;
      },

      // Primitives
      box: u.box,
      row: u.row,
      col: u.col,
      text: u.text,
      heading: u.heading,
      badge: u.badge,
      divider: u.divider,
      button: u.button,
      toggle: u.toggle,
      slider: u.slider,
      input: u.input,
      canvas: u.canvas,
      dom: u.dom,
      modal: u.modal,
      splitPane: u.splitPane,
      component: u.component,

      // SoA & SIMD128 Physics
      spawnSoANode(config: SoANodeConfig): number {
        const proxy = u.box({
          x: config.x ?? 0,
          y: config.y ?? 0,
          width: config.width ?? 0,
          height: config.height ?? 0,
          radius: config.radius ?? 0,
          bg: "#00000000",
        });
        const id = proxy.id;
        const { soa } = self;

        if (config.parentId !== undefined) {
          if (self.rootNode && config.parentId === self.rootNode.id) {
            self.rootNode.add(proxy);
          }
          soa.parentId[id] = config.parentId;
        }
        if (config.x !== undefined) {
          soa.offsetX[id] = config.x;
          soa.posX[id] = config.x;
          soa.targetX[id] = config.x;
        }
        if (config.y !== undefined) {
          soa.offsetY[id] = config.y;
          soa.posY[id] = config.y;
          soa.targetY[id] = config.y;
        }
        if (config.width !== undefined) soa.width[id] = config.width;
        if (config.height !== undefined) soa.height[id] = config.height;
        if (config.radius !== undefined) soa.cornerRadius[id] = config.radius;
        if (config.rgba !== undefined) soa.rgba[id] = config.rgba;
        if (config.flags !== undefined) soa.flags[id] = config.flags;

        self.ownedSoAProxies.set(id, proxy);
        return id;
      },

      spawnSoABatch(
        count: number,
        init: (index: number, nodeId: number, soa: IridicSoAViews) => void
      ): Uint32Array {
        const ids = new Uint32Array(count);
        const parentId = self.rootNode ? self.rootNode.id : 0;
        for (let i = 0; i < count; i++) {
          const id = ctx.spawnSoANode({
            parentId,
            x: 0,
            y: 0,
            width: 2,
            height: 2,
            flags: NodeFlags.VISIBLE,
          });
          ids[i] = id;
          init(i, id, self.soa);
        }
        return ids;
      },

      freeSoANode(nodeId: number): void {
        const proxy = self.ownedSoAProxies.get(nodeId);
        if (proxy) {
          self.ownedSoAProxies.delete(nodeId);
          proxy.dispose();
        }
      },

      setSpring(nodeId: number, opts: SpringOptions): void {
        const { soa } = self;
        if (opts.targetX !== undefined) soa.targetX[nodeId] = opts.targetX;
        if (opts.targetY !== undefined) soa.targetY[nodeId] = opts.targetY;
        if (opts.stiffness !== undefined) soa.stiffness[nodeId] = opts.stiffness;
        if (opts.damping !== undefined) soa.damping[nodeId] = opts.damping;
        if (opts.wake !== false) {
          soa.flags[nodeId] |= NodeFlags.SPRING_ACTIVE;
        }
      },

      impulse(nodeId: number, vx: number, vy: number): void {
        self.soa.velX[nodeId] += vx;
        self.soa.velY[nodeId] += vy;
        self.soa.flags[nodeId] |= NodeFlags.SPRING_ACTIVE;
      },

      // Direct WebGPU Hook
      mountWebGPU(spec: WebGPUMountSpec): void {
        const target = spec.target ?? ctx.root;
        const appAny = (self.kernel as any).__iridicApp;
        const gpuPipeline = appAny?.gpuPipeline;
        if (!gpuPipeline || !gpuPipeline.device) {
          return;
        }
        const gpuCtx: WebGPUMountContext = {
          device: gpuPipeline.device as GPUDevice,
          queue: gpuPipeline.device.queue as GPUQueue,
          format: (gpuPipeline.format ?? "bgra8unorm") as GPUTextureFormat,
          target,
        };
        const cleanup = spec.setup(gpuCtx);
        if (typeof cleanup === "function") {
          self.cleanups.push(cleanup);
        }
        if (spec.onFrame) {
          const onFrameFn = spec.onFrame;
          self.frameHooks.push((dt, elapsed) => {
            onFrameFn(gpuCtx, target.getBounds(), dt, elapsed);
          });
        }
      },

      // Three.js Viewport Mount
      mountThree(spec: ThreeMountSpec): void {
        const target = spec.target ?? ctx.root;
        self.activeThreeTarget = target;

        const wrappedSpec: ThreeMountSpec = {
          target,
          fov: spec.fov ?? 45,
          near: spec.near ?? 0.1,
          far: spec.far ?? 1000,
          setup: (threeCtx: ThreeMountContext) => {
            self.activeThreeCamera = threeCtx.camera;
            const cleanup = spec.setup(threeCtx);
            if (typeof cleanup === "function") {
              self.cleanups.push(cleanup);
            }
          },
          onFrame: spec.onFrame,
        };

        if (self.baseCtx && typeof self.baseCtx.mountThree === "function") {
          self.baseCtx.mountThree(wrappedSpec);
        } else {
          (target as any).threeViewport = wrappedSpec;
          (target as any).threeMount = wrappedSpec;
          (target as any).three = wrappedSpec;
        }
      },

      raycastThree(
        localX: number,
        localY: number,
        objects: THREE.Object3D[],
        recursive = false
      ): THREE.Intersection[] {
        const cam = self.activeThreeCamera;
        const target = self.activeThreeTarget ?? self.rootNode;
        if (!cam || !target) return [];
        const b = target.getBounds();
        const ndc = new THREE.Vector2(
          (localX / Math.max(1, b.w)) * 2 - 1,
          -(localY / Math.max(1, b.h)) * 2 + 1
        );
        const raycaster = new THREE.Raycaster();
        raycaster.setFromCamera(ndc, cam);
        return raycaster.intersectObjects(objects, recursive);
      },

      // Layered Canvas2D Painters
      onCanvasDraw(
        painter: (
          ctx2d: CanvasRenderingContext2D,
          bounds: NodeBounds,
          timeSeconds: number
        ) => void,
        target?: IridicNode,
        layer: "under" | "over" = "over"
      ): void {
        const node = target ?? ctx.root;
        const existing = node.canvasPainter;
        if (!existing) {
          node.canvasPainter = painter;
        } else if (layer === "under") {
          node.canvasPainter = (c, b, t) => {
            painter(c, b, t);
            existing(c, b, t);
          };
        } else {
          node.canvasPainter = (c, b, t) => {
            existing(c, b, t);
            painter(c, b, t);
          };
        }
      },

      // Zero-Reflow DOM Portal Mount
      mountDom(
        elementOrHtml:
          | HTMLElement
          | string
          | ((c: ComponentContext<Props>) => HTMLElement),
        options?: DomMountOptions
      ): IridicNode {
        let el: HTMLElement;
        if (typeof elementOrHtml === "string") {
          const wrapper = document.createElement("div");
          wrapper.innerHTML = elementOrHtml.trim();
          el = (wrapper.firstElementChild as HTMLElement) ?? wrapper;
        } else if (typeof elementOrHtml === "function") {
          el = elementOrHtml(ctx);
        } else {
          el = elementOrHtml;
        }

        if (options?.className) {
          el.className = options.className;
        }
        if (options?.style) {
          Object.assign(el.style, options.style);
        }

        const portalNode = u.dom({
          element: el,
          x: options?.x,
          y: options?.y,
          width: options?.width,
          height: options?.height,
        });

        self.cleanups.push(() => {
          el.remove();
        });

        return portalNode;
      },

      // Custom Fonts, External JS Scripts & Typed Assets
      loadFont(
        family: string,
        source: string | BufferSource,
        options?: CustomFontOptions
      ) {
        return useAsyncResource(() => loadFont(family, source, options));
      },

      loadAsset<K extends AssetKind>(
        url: string,
        kind: K,
        wasmImports?: WebAssembly.Imports
      ) {
        return useAsyncResource<AssetKindMap[K]>(() =>
          loadAsset(url, kind, wasmImports)
        );
      },

      loadScript<T = unknown>(url: string, globalName?: string) {
        return useAsyncResource<T>(() => loadScript<T>(url, globalName));
      },

      // Composable Behavior Mixins
      use<Options, Result>(
        behavior: BehaviorHook<Options, Result>,
        options?: Options
      ): Result {
        return behavior(ctx, options as Options);
      },

      // Hierarchical Context DI
      provide<T>(key: ContextKey<T>, value: T): void {
        self.providedValues.set(key.id, value);
      },

      inject<T>(key: ContextKey<T>, fallback?: T): T | undefined {
        if (self.providedValues.has(key.id)) {
          return self.providedValues.get(key.id) as T;
        }
        let cursor: IridicNode | null = self.rootNode?.parent ?? null;
        while (cursor) {
          const parentCtrl = (cursor as any)[NODE_CONTEXT_SYM] as
            | ComponentInstanceController
            | undefined;
          if (parentCtrl && parentCtrl.providedValues.has(key.id)) {
            return parentCtrl.providedValues.get(key.id) as T;
          }
          cursor = cursor.parent;
        }
        return fallback !== undefined ? fallback : key.defaultValue;
      },

      // Component-Scoped Signals & Effects
      signal<T>(initialValue: T): Signal<T> {
        return signal(initialValue);
      },

      computed<T>(fn: () => T): ReadonlySignal<T> {
        return computed(fn);
      },

      effect(fn: () => void | (() => void)): () => void {
        const stop = effect(fn);
        self.cleanups.push(stop);
        return stop;
      },

      watch<T>(
        source: () => T,
        callback: (next: T, prev: T | undefined) => void,
        options?: { immediate?: boolean }
      ): () => void {
        let prev: T | undefined = undefined;
        let first = true;
        const stop = effect(() => {
          const next = source();
          if (first) {
            first = false;
            prev = next;
            if (options?.immediate) {
              untrack(() => callback(next, undefined));
            }
            return;
          }
          if (!Object.is(next, prev)) {
            const old = prev;
            prev = next;
            untrack(() => callback(next, old));
          }
        });
        self.cleanups.push(stop);
        return stop;
      },

      // Lifecycle Hooks
      onMount(fn: () => void | (() => void)): void {
        self.mountHooks.push(fn);
      },

      onFrame(fn: (dt: number, elapsed: number) => void): void {
        self.frameHooks.push(fn);
      },

      onBeforeLayout(fn: () => void): void {
        self.beforeLayoutHooks.push(fn);
      },

      onAfterLayout(fn: () => void): void {
        self.afterLayoutHooks.push(fn);
      },

      onResize(fn: (bounds: NodeBounds) => void): void {
        self.resizeHooks.push(fn);
      },

      onDispose(fn: () => void): void {
        self.cleanups.push(fn);
      },
    };

    return ctx;
  }

  public finalizeRoot(result: ComponentReturn<any>): IridicNode {
    if (
      result &&
      typeof result === "object" &&
      "root" in result &&
      !("id" in result)
    ) {
      const structured = result as StructuredComponentResult<any>;
      if (structured.handle !== undefined) {
        this.exposedHandle = structured.handle;
      }
      if (structured.onMount) this.mountHooks.push(structured.onMount);
      if (structured.onFrame) this.frameHooks.push(structured.onFrame);
      if (structured.onResize) this.resizeHooks.push(structured.onResize);
      if (structured.onDispose) this.cleanups.push(structured.onDispose);

      const resolved = Array.isArray(structured.root)
        ? this.wrapNodeList(structured.root)
        : structured.root;
      this.rootNode = resolved;
    } else if (Array.isArray(result)) {
      this.rootNode = this.wrapNodeList(result);
    } else if (result instanceof IridicNode) {
      this.rootNode = result;
    } else if (!this.rootNode) {
      this.rootNode = getUi().box({ width: 0, height: 0, bg: "#00000000" });
    }

    const root: IridicNode = this.rootNode!;
    (root as any)[NODE_CONTEXT_SYM] = this;
    if (this.exposedHandle !== undefined) {
      (root as any)[NODE_HANDLE_SYM] = this.exposedHandle;
    }

    if (this.frameHooks.length > 0 || this.mountHooks.length > 0) {
      const runTick = (dt: number, elapsed: number) => {
        if (!this.mounted) {
          this.mounted = true;
          for (const m of this.mountHooks) {
            const ret = m();
            if (typeof ret === "function") this.cleanups.push(ret);
          }
        }
        for (const fn of this.frameHooks) {
          fn(dt, elapsed);
        }
      };

      if (typeof (root as any).addFrameHook === "function") {
        (root as any).addFrameHook(runTick);
      } else {
        const prevOnFrame = (root as any).onFrame as
          | ((dt: number, elapsed: number) => void)
          | undefined;
        (root as any).onFrame = (dt: number, elapsed: number) => {
          if (prevOnFrame) prevOnFrame(dt, elapsed);
          runTick(dt, elapsed);
        };
      }
    }

    if (this.beforeLayoutHooks.length > 0) {
      const prevBefore = (root as any).onBeforeLayout as
        | (() => void)
        | undefined;
      (root as any).onBeforeLayout = () => {
        if (prevBefore) prevBefore();
        for (const fn of this.beforeLayoutHooks) fn();
      };
    }

    if (this.afterLayoutHooks.length > 0 || this.resizeHooks.length > 0) {
      const prevAfter = root.onAfterLayout;
      root.onAfterLayout = () => {
        if (prevAfter) prevAfter();
        for (const fn of this.afterLayoutHooks) fn();
        if (this.resizeHooks.length > 0) {
          const b = root.getBounds();
          if (b.w !== this.lastW || b.h !== this.lastH) {
            this.lastW = b.w;
            this.lastH = b.h;
            for (const rFn of this.resizeHooks) rFn(b);
          }
        }
      };
    }

    const prevDispose = root.dispose.bind(root);
    root.dispose = () => {
      this.dispose();
      prevDispose();
    };

    return root;
  }

  private wrapNodeList(nodes: IridicNode[]): IridicNode {
    return getUi().box({ width: 0, height: 0, bg: "#00000000" }, nodes);
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    for (let i = this.cleanups.length - 1; i >= 0; i--) {
      try {
        this.cleanups[i]();
      } catch (err) {
        console.error("[IridicComponent] Cleanup error:", err);
      }
    }
    this.cleanups.length = 0;

    for (const [, proxy] of this.ownedSoAProxies) {
      proxy.dispose();
    }
    this.ownedSoAProxies.clear();
  }
}

/* ============================================================================
 * FACTORY: defineComponent & extendComponent
 * ========================================================================== */
function resolveActiveKernel(baseCtx?: any): IridicKernel | null {
  if (baseCtx && baseCtx.kernel) {
    cachedKernel = baseCtx.kernel as IridicKernel;
    return cachedKernel;
  }
  const u = getUi() as any;
  if (u?.__activeKernel) {
    cachedKernel = u.__activeKernel as IridicKernel;
    return cachedKernel;
  }
  if (u?._kernel) {
    cachedKernel = u._kernel as IridicKernel;
    return cachedKernel;
  }
  if ((globalThis as any).__iridicKernel) {
    cachedKernel = (globalThis as any).__iridicKernel as IridicKernel;
    return cachedKernel;
  }
  return cachedKernel;
}

function buildComponentDefinition<Props = any, Handle = unknown>(
  setup: ComponentSetupFn<Props, Handle>,
  displayName: string,
  defaults?: Partial<Props>
): ComponentDefinition<Props, Handle> {
  const instantiate = (
    rawProps?: Props,
    secondArg?: ComponentChildren | any
  ): IridicNode => {
    const isRuntimeCtx =
      secondArg !== null &&
      typeof secondArg === "object" &&
      "kernel" in secondArg;

    const mergedProps = {
      ...(defaults as any),
      ...(rawProps as any),
    } as Props;

    if (!isRuntimeCtx && secondArg !== undefined) {
      (mergedProps as any).children = secondArg;
    }

    const baseCtx = isRuntimeCtx ? secondArg : undefined;
    const kernel = resolveActiveKernel(baseCtx);
    if (!kernel) {
      throw new Error(
        `[${displayName}] Cannot instantiate component before IridicApp.create().`
      );
    }

    const controller = new ComponentInstanceController<Props>(
      kernel,
      mergedProps,
      baseCtx
    );
    const ctx = controller.createContext();
    const result = setup(mergedProps, ctx);
    return controller.finalizeRoot(result);
  };

  const def = instantiate as unknown as ComponentDefinition<Props, Handle>;
  (def as any)[COMPONENT_DEF_SYM] = true;
  Object.defineProperty(def, "displayName", {
    value: displayName,
    enumerable: true,
  });
  Object.defineProperty(def, "setup", {
    value: setup,
    enumerable: true,
  });

  def.extend = <
    ExtProps = {},
    NewHandle = Handle,
  >(
    extender: ComponentExtendFn<Props, ExtProps, NewHandle, Handle>,
    extName?: string
  ): ComponentDefinition<Props & ExtProps, NewHandle> => {
    const childName = extName ?? `${displayName}.Extended`;

    const extendedSetup: ComponentSetupFn<Props & ExtProps, NewHandle> = (
      fullProps,
      ctx
    ) => {
      const ctrl = (ctx.root as any)[NODE_CONTEXT_SYM] as
        | ComponentInstanceController<Props & ExtProps>
        | undefined;

      const superRender = (overrideProps?: Partial<Props>): IridicNode => {
        const baseProps = {
          ...(fullProps as any),
          ...(overrideProps as any),
        } as Props;
        const baseRes = setup(
          baseProps,
          ctx as unknown as ComponentContext<Props>
        );
        if (
          baseRes &&
          typeof baseRes === "object" &&
          "root" in baseRes &&
          !("id" in baseRes)
        ) {
          const st = baseRes as StructuredComponentResult<Handle>;
          if (ctrl) {
            ctrl.superHandle = st.handle;
            if (st.onMount) ctx.onMount(st.onMount);
            if (st.onFrame) ctx.onFrame(st.onFrame);
            if (st.onResize) ctx.onResize(st.onResize);
            if (st.onDispose) ctx.onDispose(st.onDispose);
          }
          const r = Array.isArray(st.root) ? getUi().box({}, st.root) : st.root;
          return ctx.setRoot(r);
        }
        if (Array.isArray(baseRes)) {
          return ctx.setRoot(getUi().box({}, baseRes));
        }
        if (baseRes instanceof IridicNode) {
          return ctx.setRoot(baseRes);
        }
        return ctx.root;
      };

      return extender(
        fullProps,
        ctx as unknown as ComponentContext<Props & ExtProps, Handle>,
        superRender
      );
    };

    return buildComponentDefinition<Props & ExtProps, NewHandle>(
      extendedSetup,
      childName,
      defaults as Partial<Props & ExtProps> | undefined
    );
  };

  def.withDefaults = (
    nextDefaults: Partial<Props>,
    variantName?: string
  ): ComponentDefinition<Props, Handle> => {
    return buildComponentDefinition<Props, Handle>(
      setup,
      variantName ?? `${displayName}.Variant`,
      { ...(defaults as any), ...(nextDefaults as any) }
    );
  };

  return def;
}

export function defineComponent<Props = any, Handle = unknown>(
  setup: ComponentSetupFn<Props, Handle>,
  displayName?: string
): ComponentDefinition<Props, Handle>;
export function defineComponent<Props = any, Handle = unknown>(
  displayName: string,
  setup: ComponentSetupFn<Props, Handle>
): ComponentDefinition<Props, Handle>;
export function defineComponent<Props = any, Handle = unknown>(
  options: DefineComponentOptions<Props, Handle>
): ComponentDefinition<Props, Handle>;
export function defineComponent<Props = any, Handle = unknown>(
  arg1:
    | ComponentSetupFn<Props, Handle>
    | string
    | DefineComponentOptions<Props, Handle>,
  arg2?: string | ComponentSetupFn<Props, Handle>
): ComponentDefinition<Props, Handle> {
  if (typeof arg1 === "string" && typeof arg2 === "function") {
    return buildComponentDefinition(arg2, arg1);
  }
  if (typeof arg1 === "function") {
    return buildComponentDefinition(
      arg1,
      typeof arg2 === "string" ? arg2 : arg1.name || "CustomComponent"
    );
  }
  if (arg1 && typeof arg1 === "object" && typeof arg1.setup === "function") {
    return buildComponentDefinition(
      arg1.setup,
      arg1.name ?? "CustomComponent",
      arg1.defaults
    );
  }
  throw new TypeError("[defineComponent] Invalid component definition arguments.");
}

export function extendComponent<
  BaseProps = any,
  ExtProps = {},
  NewHandle = unknown,
  BaseHandle = unknown,
>(
  base: ComponentDefinition<BaseProps, BaseHandle>,
  extender: ComponentExtendFn<BaseProps, ExtProps, NewHandle, BaseHandle>,
  displayName?: string
): ComponentDefinition<BaseProps & ExtProps, NewHandle> {
  return base.extend(extender, displayName);
}