import * as THREE from "three";
import * as IndexMod from "./index.js";
import { IridicNode } from "./node.js";
import { computed, effect, signal, untrack, } from "./signals.js";
import { loadAsset, loadFont, loadScript, useAsyncResource, } from "./assets.js";
/* ============================================================================
 * INTERNAL SYMBOLS & CONTEXT REGISTRY
 * ========================================================================== */
const COMPONENT_DEF_SYM = Symbol("iridic.component.def");
const NODE_CONTEXT_SYM = Symbol("iridic.node.context");
const NODE_HANDLE_SYM = Symbol("iridic.node.handle");
let cachedKernel = null;
export function createContextKey(description, defaultValue) {
    return { id: Symbol(description), description, defaultValue };
}
export function defineBehavior(hook) {
    return hook;
}
export function isComponentDefinition(val) {
    return (typeof val === "function" &&
        Boolean(val[COMPONENT_DEF_SYM]));
}
/** Retrieve the imperative handle exposed by a component instance, if any */
export function getComponentHandle(node) {
    return node[NODE_HANDLE_SYM];
}
/* ============================================================================
 * INTERNAL RUNTIME CONTROLLER PER COMPONENT INSTANCE
 * ========================================================================== */
function flattenChildren(input, out = []) {
    if (!input)
        return out;
    if (Array.isArray(input)) {
        for (const item of input) {
            flattenChildren(item, out);
        }
    }
    else if (input instanceof IridicNode) {
        out.push(input);
    }
    return out;
}
function getUi() {
    return IndexMod.ui;
}
class ComponentInstanceController {
    props;
    baseCtx;
    kernel;
    soa;
    rootNode = null;
    exposedHandle = undefined;
    superHandle = undefined;
    ownedSoAProxies = new Map();
    cleanups = [];
    mountHooks = [];
    frameHooks = [];
    beforeLayoutHooks = [];
    afterLayoutHooks = [];
    resizeHooks = [];
    providedValues = new Map();
    mounted = false;
    disposed = false;
    lastW = Number.NaN;
    lastH = Number.NaN;
    activeThreeCamera = null;
    activeThreeTarget = null;
    constructor(kernel, props, baseCtx) {
        this.props = props;
        this.baseCtx = baseCtx;
        this.kernel = kernel;
        this.soa = kernel.soa;
    }
    createContext() {
        const self = this;
        const u = getUi();
        const ctx = {
            kernel: this.kernel,
            soa: this.soa,
            get root() {
                if (!self.rootNode) {
                    self.rootNode = u.box({ width: 0, height: 0, bg: "#00000000" });
                }
                return self.rootNode;
            },
            get superHandle() {
                return self.superHandle;
            },
            props: this.props,
            setRoot(node) {
                self.rootNode = node;
                node[NODE_CONTEXT_SYM] = self;
                return node;
            },
            expose(handle) {
                self.exposedHandle = handle;
                if (self.rootNode) {
                    self.rootNode[NODE_HANDLE_SYM] = handle;
                }
                return handle;
            },
            slot(children, container) {
                const list = flattenChildren(children ?? self.props?.children);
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
            spawnSoANode(config) {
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
                if (config.width !== undefined)
                    soa.width[id] = config.width;
                if (config.height !== undefined)
                    soa.height[id] = config.height;
                if (config.radius !== undefined)
                    soa.cornerRadius[id] = config.radius;
                if (config.rgba !== undefined)
                    soa.rgba[id] = config.rgba;
                if (config.flags !== undefined)
                    soa.flags[id] = config.flags;
                self.ownedSoAProxies.set(id, proxy);
                return id;
            },
            spawnSoABatch(count, init) {
                const ids = new Uint32Array(count);
                const parentId = self.rootNode ? self.rootNode.id : 0;
                for (let i = 0; i < count; i++) {
                    const id = ctx.spawnSoANode({
                        parentId,
                        x: 0,
                        y: 0,
                        width: 2,
                        height: 2,
                        flags: 1 /* NodeFlags.VISIBLE */,
                    });
                    ids[i] = id;
                    init(i, id, self.soa);
                }
                return ids;
            },
            freeSoANode(nodeId) {
                const proxy = self.ownedSoAProxies.get(nodeId);
                if (proxy) {
                    self.ownedSoAProxies.delete(nodeId);
                    proxy.dispose();
                }
            },
            setSpring(nodeId, opts) {
                const { soa } = self;
                if (opts.targetX !== undefined)
                    soa.targetX[nodeId] = opts.targetX;
                if (opts.targetY !== undefined)
                    soa.targetY[nodeId] = opts.targetY;
                if (opts.stiffness !== undefined)
                    soa.stiffness[nodeId] = opts.stiffness;
                if (opts.damping !== undefined)
                    soa.damping[nodeId] = opts.damping;
                if (opts.wake !== false) {
                    soa.flags[nodeId] |= 4 /* NodeFlags.SPRING_ACTIVE */;
                }
            },
            impulse(nodeId, vx, vy) {
                self.soa.velX[nodeId] += vx;
                self.soa.velY[nodeId] += vy;
                self.soa.flags[nodeId] |= 4 /* NodeFlags.SPRING_ACTIVE */;
            },
            // Direct WebGPU Hook
            mountWebGPU(spec) {
                const target = spec.target ?? ctx.root;
                const appAny = self.kernel.__iridicApp;
                const gpuPipeline = appAny?.gpuPipeline;
                if (!gpuPipeline || !gpuPipeline.device) {
                    return;
                }
                const gpuCtx = {
                    device: gpuPipeline.device,
                    queue: gpuPipeline.device.queue,
                    format: (gpuPipeline.format ?? "bgra8unorm"),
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
            mountThree(spec) {
                const target = spec.target ?? ctx.root;
                self.activeThreeTarget = target;
                const wrappedSpec = {
                    target,
                    fov: spec.fov ?? 45,
                    near: spec.near ?? 0.1,
                    far: spec.far ?? 1000,
                    setup: (threeCtx) => {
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
                }
                else {
                    target.threeViewport = wrappedSpec;
                    target.threeMount = wrappedSpec;
                    target.three = wrappedSpec;
                }
            },
            raycastThree(localX, localY, objects, recursive = false) {
                const cam = self.activeThreeCamera;
                const target = self.activeThreeTarget ?? self.rootNode;
                if (!cam || !target)
                    return [];
                const b = target.getBounds();
                const ndc = new THREE.Vector2((localX / Math.max(1, b.w)) * 2 - 1, -(localY / Math.max(1, b.h)) * 2 + 1);
                const raycaster = new THREE.Raycaster();
                raycaster.setFromCamera(ndc, cam);
                return raycaster.intersectObjects(objects, recursive);
            },
            // Layered Canvas2D Painters
            onCanvasDraw(painter, target, layer = "over") {
                const node = target ?? ctx.root;
                const existing = node.canvasPainter;
                if (!existing) {
                    node.canvasPainter = painter;
                }
                else if (layer === "under") {
                    node.canvasPainter = (c, b, t) => {
                        painter(c, b, t);
                        existing(c, b, t);
                    };
                }
                else {
                    node.canvasPainter = (c, b, t) => {
                        existing(c, b, t);
                        painter(c, b, t);
                    };
                }
            },
            // Zero-Reflow DOM Portal Mount
            mountDom(elementOrHtml, options) {
                let el;
                if (typeof elementOrHtml === "string") {
                    const wrapper = document.createElement("div");
                    wrapper.innerHTML = elementOrHtml.trim();
                    el = wrapper.firstElementChild ?? wrapper;
                }
                else if (typeof elementOrHtml === "function") {
                    el = elementOrHtml(ctx);
                }
                else {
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
            loadFont(family, source, options) {
                return useAsyncResource(() => loadFont(family, source, options));
            },
            loadAsset(url, kind, wasmImports) {
                return useAsyncResource(() => loadAsset(url, kind, wasmImports));
            },
            loadScript(url, globalName) {
                return useAsyncResource(() => loadScript(url, globalName));
            },
            // Composable Behavior Mixins
            use(behavior, options) {
                return behavior(ctx, options);
            },
            // Hierarchical Context DI
            provide(key, value) {
                self.providedValues.set(key.id, value);
            },
            inject(key, fallback) {
                if (self.providedValues.has(key.id)) {
                    return self.providedValues.get(key.id);
                }
                let cursor = self.rootNode?.parent ?? null;
                while (cursor) {
                    const parentCtrl = cursor[NODE_CONTEXT_SYM];
                    if (parentCtrl && parentCtrl.providedValues.has(key.id)) {
                        return parentCtrl.providedValues.get(key.id);
                    }
                    cursor = cursor.parent;
                }
                return fallback !== undefined ? fallback : key.defaultValue;
            },
            // Component-Scoped Signals & Effects
            signal(initialValue) {
                return signal(initialValue);
            },
            computed(fn) {
                return computed(fn);
            },
            effect(fn) {
                const stop = effect(fn);
                self.cleanups.push(stop);
                return stop;
            },
            watch(source, callback, options) {
                let prev = undefined;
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
            onMount(fn) {
                self.mountHooks.push(fn);
            },
            onFrame(fn) {
                self.frameHooks.push(fn);
            },
            onBeforeLayout(fn) {
                self.beforeLayoutHooks.push(fn);
            },
            onAfterLayout(fn) {
                self.afterLayoutHooks.push(fn);
            },
            onResize(fn) {
                self.resizeHooks.push(fn);
            },
            onDispose(fn) {
                self.cleanups.push(fn);
            },
        };
        return ctx;
    }
    finalizeRoot(result) {
        if (result &&
            typeof result === "object" &&
            "root" in result &&
            !("id" in result)) {
            const structured = result;
            if (structured.handle !== undefined) {
                this.exposedHandle = structured.handle;
            }
            if (structured.onMount)
                this.mountHooks.push(structured.onMount);
            if (structured.onFrame)
                this.frameHooks.push(structured.onFrame);
            if (structured.onResize)
                this.resizeHooks.push(structured.onResize);
            if (structured.onDispose)
                this.cleanups.push(structured.onDispose);
            const resolved = Array.isArray(structured.root)
                ? this.wrapNodeList(structured.root)
                : structured.root;
            this.rootNode = resolved;
        }
        else if (Array.isArray(result)) {
            this.rootNode = this.wrapNodeList(result);
        }
        else if (result instanceof IridicNode) {
            this.rootNode = result;
        }
        else if (!this.rootNode) {
            this.rootNode = getUi().box({ width: 0, height: 0, bg: "#00000000" });
        }
        const root = this.rootNode;
        root[NODE_CONTEXT_SYM] = this;
        if (this.exposedHandle !== undefined) {
            root[NODE_HANDLE_SYM] = this.exposedHandle;
        }
        if (this.frameHooks.length > 0 || this.mountHooks.length > 0) {
            const runTick = (dt, elapsed) => {
                if (!this.mounted) {
                    this.mounted = true;
                    for (const m of this.mountHooks) {
                        const ret = m();
                        if (typeof ret === "function")
                            this.cleanups.push(ret);
                    }
                }
                for (const fn of this.frameHooks) {
                    fn(dt, elapsed);
                }
            };
            if (typeof root.addFrameHook === "function") {
                root.addFrameHook(runTick);
            }
            else {
                const prevOnFrame = root.onFrame;
                root.onFrame = (dt, elapsed) => {
                    if (prevOnFrame)
                        prevOnFrame(dt, elapsed);
                    runTick(dt, elapsed);
                };
            }
        }
        if (this.beforeLayoutHooks.length > 0) {
            const prevBefore = root.onBeforeLayout;
            root.onBeforeLayout = () => {
                if (prevBefore)
                    prevBefore();
                for (const fn of this.beforeLayoutHooks)
                    fn();
            };
        }
        if (this.afterLayoutHooks.length > 0 || this.resizeHooks.length > 0) {
            const prevAfter = root.onAfterLayout;
            root.onAfterLayout = () => {
                if (prevAfter)
                    prevAfter();
                for (const fn of this.afterLayoutHooks)
                    fn();
                if (this.resizeHooks.length > 0) {
                    const b = root.getBounds();
                    if (b.w !== this.lastW || b.h !== this.lastH) {
                        this.lastW = b.w;
                        this.lastH = b.h;
                        for (const rFn of this.resizeHooks)
                            rFn(b);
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
    wrapNodeList(nodes) {
        return getUi().box({ width: 0, height: 0, bg: "#00000000" }, nodes);
    }
    dispose() {
        if (this.disposed)
            return;
        this.disposed = true;
        for (let i = this.cleanups.length - 1; i >= 0; i--) {
            try {
                this.cleanups[i]();
            }
            catch (err) {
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
function resolveActiveKernel(baseCtx) {
    if (baseCtx && baseCtx.kernel) {
        cachedKernel = baseCtx.kernel;
        return cachedKernel;
    }
    const u = getUi();
    if (u?.__activeKernel) {
        cachedKernel = u.__activeKernel;
        return cachedKernel;
    }
    if (u?._kernel) {
        cachedKernel = u._kernel;
        return cachedKernel;
    }
    if (globalThis.__iridicKernel) {
        cachedKernel = globalThis.__iridicKernel;
        return cachedKernel;
    }
    return cachedKernel;
}
function buildComponentDefinition(setup, displayName, defaults) {
    const instantiate = (rawProps, secondArg) => {
        const isRuntimeCtx = secondArg !== null &&
            typeof secondArg === "object" &&
            "kernel" in secondArg;
        const mergedProps = {
            ...defaults,
            ...rawProps,
        };
        if (!isRuntimeCtx && secondArg !== undefined) {
            mergedProps.children = secondArg;
        }
        const baseCtx = isRuntimeCtx ? secondArg : undefined;
        const kernel = resolveActiveKernel(baseCtx);
        if (!kernel) {
            throw new Error(`[${displayName}] Cannot instantiate component before IridicApp.create().`);
        }
        const controller = new ComponentInstanceController(kernel, mergedProps, baseCtx);
        const ctx = controller.createContext();
        const result = setup(mergedProps, ctx);
        return controller.finalizeRoot(result);
    };
    const def = instantiate;
    def[COMPONENT_DEF_SYM] = true;
    Object.defineProperty(def, "displayName", {
        value: displayName,
        enumerable: true,
    });
    Object.defineProperty(def, "setup", {
        value: setup,
        enumerable: true,
    });
    def.extend = (extender, extName) => {
        const childName = extName ?? `${displayName}.Extended`;
        const extendedSetup = (fullProps, ctx) => {
            const ctrl = ctx.root[NODE_CONTEXT_SYM];
            const superRender = (overrideProps) => {
                const baseProps = {
                    ...fullProps,
                    ...overrideProps,
                };
                const baseRes = setup(baseProps, ctx);
                if (baseRes &&
                    typeof baseRes === "object" &&
                    "root" in baseRes &&
                    !("id" in baseRes)) {
                    const st = baseRes;
                    if (ctrl) {
                        ctrl.superHandle = st.handle;
                        if (st.onMount)
                            ctx.onMount(st.onMount);
                        if (st.onFrame)
                            ctx.onFrame(st.onFrame);
                        if (st.onResize)
                            ctx.onResize(st.onResize);
                        if (st.onDispose)
                            ctx.onDispose(st.onDispose);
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
            return extender(fullProps, ctx, superRender);
        };
        return buildComponentDefinition(extendedSetup, childName, defaults);
    };
    def.withDefaults = (nextDefaults, variantName) => {
        return buildComponentDefinition(setup, variantName ?? `${displayName}.Variant`, { ...defaults, ...nextDefaults });
    };
    return def;
}
export function defineComponent(arg1, arg2) {
    if (typeof arg1 === "string" && typeof arg2 === "function") {
        return buildComponentDefinition(arg2, arg1);
    }
    if (typeof arg1 === "function") {
        return buildComponentDefinition(arg1, typeof arg2 === "string" ? arg2 : arg1.name || "CustomComponent");
    }
    if (arg1 && typeof arg1 === "object" && typeof arg1.setup === "function") {
        return buildComponentDefinition(arg1.setup, arg1.name ?? "CustomComponent", arg1.defaults);
    }
    throw new TypeError("[defineComponent] Invalid component definition arguments.");
}
export function extendComponent(base, extender, displayName) {
    return base.extend(extender, displayName);
}
