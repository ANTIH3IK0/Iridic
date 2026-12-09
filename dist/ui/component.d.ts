import * as THREE from "three";
import { IridicKernel } from "../bridge/index.js";
import * as IndexMod from "./index.js";
import { IridicNode } from "./node.js";
import { ReadonlySignal, Signal } from "./signals.js";
import { useAsyncResource, type AssetKind, type AssetKindMap, type CustomFontOptions } from "./assets.js";
declare const COMPONENT_DEF_SYM: unique symbol;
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
export declare function createContextKey<T>(description: string, defaultValue?: T): ContextKey<T>;
export type ComponentChild = IridicNode | readonly IridicNode[] | null | undefined | false;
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
    onFrame?: (gpu: WebGPUMountContext, bounds: NodeBounds, dt: number, elapsed: number) => void;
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
export type ComponentReturn<H = unknown> = IridicNode | IridicNode[] | StructuredComponentResult<H> | void;
export type BehaviorHook<Options = void, Result = void> = (ctx: ComponentContext<any>, options: Options) => Result;
export declare function defineBehavior<Options = void, Result = void>(hook: BehaviorHook<Options, Result>): BehaviorHook<Options, Result>;
type UiBuilder = typeof IndexMod.ui;
export interface ComponentContext<Props = any, SuperHandle = unknown> {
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
    setRoot<T extends IridicNode>(node: T): T;
    expose<H>(handle: H): H;
    slot(children?: ComponentChildren, container?: IridicNode): IridicNode[];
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
    spawnSoANode(config: SoANodeConfig): number;
    spawnSoABatch(count: number, init: (index: number, nodeId: number, soa: IridicSoAViews) => void): Uint32Array;
    freeSoANode(nodeId: number): void;
    setSpring(nodeId: number, opts: SpringOptions): void;
    impulse(nodeId: number, vx: number, vy: number): void;
    mountWebGPU(spec: WebGPUMountSpec): void;
    mountThree(spec: ThreeMountSpec): void;
    raycastThree(localX: number, localY: number, objects: THREE.Object3D[], recursive?: boolean): THREE.Intersection[];
    onCanvasDraw(painter: (ctx: CanvasRenderingContext2D, bounds: NodeBounds, timeSeconds: number) => void, target?: IridicNode, layer?: "under" | "over"): void;
    mountDom(elementOrHtml: HTMLElement | string | ((ctx: ComponentContext<Props>) => HTMLElement), options?: DomMountOptions): IridicNode;
    loadFont(family: string, source: string | BufferSource, options?: CustomFontOptions): ReturnType<typeof useAsyncResource<FontFace>>;
    loadAsset<K extends AssetKind>(url: string, kind: K, wasmImports?: WebAssembly.Imports): ReturnType<typeof useAsyncResource<AssetKindMap[K]>>;
    loadScript<T = unknown>(url: string, globalName?: string): ReturnType<typeof useAsyncResource<T>>;
    use<Options, Result>(behavior: BehaviorHook<Options, Result>, options?: Options): Result;
    provide<T>(key: ContextKey<T>, value: T): void;
    inject<T>(key: ContextKey<T>, fallback?: T): T | undefined;
    signal<T>(initialValue: T): Signal<T>;
    computed<T>(fn: () => T): ReadonlySignal<T>;
    effect(fn: () => void | (() => void)): () => void;
    watch<T>(source: () => T, callback: (next: T, prev: T | undefined) => void, options?: {
        immediate?: boolean;
    }): () => void;
    onMount(fn: () => void | (() => void)): void;
    onFrame(fn: (dt: number, elapsed: number) => void): void;
    onBeforeLayout(fn: () => void): void;
    onAfterLayout(fn: () => void): void;
    onResize(fn: (bounds: NodeBounds) => void): void;
    onDispose(fn: () => void): void;
}
/** Backward-compatible alias exported by ui/index.ts */
export type IridicComponentContext<Props = any, SuperHandle = unknown> = ComponentContext<Props, SuperHandle>;
export type ComponentSetupFn<Props = any, Handle = unknown, SuperHandle = unknown> = (props: Props, ctx: ComponentContext<Props, SuperHandle>) => ComponentReturn<Handle>;
export type ComponentExtendFn<BaseProps = any, ExtProps = any, Handle = unknown, BaseHandle = unknown> = (props: BaseProps & ExtProps, ctx: ComponentContext<BaseProps & ExtProps, BaseHandle>, superRender: (overrideProps?: Partial<BaseProps>) => IridicNode) => ComponentReturn<Handle>;
export interface DefineComponentOptions<Props = any, Handle = unknown> {
    name?: string;
    defaults?: Partial<Props>;
    setup: ComponentSetupFn<Props, Handle>;
}
export interface ComponentDefinition<Props = any, Handle = unknown> {
    /** Direct functional invocation: `MyComponent(props, children)` */
    (props?: Props, children?: ComponentChildren): IridicNode;
    readonly [COMPONENT_DEF_SYM]: true;
    readonly displayName: string;
    readonly setup: ComponentSetupFn<Props, Handle>;
    /**
     * Extend this component with new props, wrapped/augmented layout trees,
     * extra WebGPU/Three.js/Canvas2D/DOM layers, or extended imperative handles.
     */
    extend<ExtProps = {}, NewHandle = Handle>(extender: ComponentExtendFn<Props, ExtProps, NewHandle, Handle>, displayName?: string): ComponentDefinition<Props & ExtProps, NewHandle>;
    /** Create a specialized variant with pre-bound default props */
    withDefaults(defaults: Partial<Props>, displayName?: string): ComponentDefinition<Props, Handle>;
}
/** Backward-compatible alias exported by ui/index.ts */
export type IridicComponent<Props = any, Handle = unknown> = ComponentDefinition<Props, Handle>;
export declare function isComponentDefinition(val: unknown): val is ComponentDefinition<any, any>;
/** Retrieve the imperative handle exposed by a component instance, if any */
export declare function getComponentHandle<H = unknown>(node: IridicNode): H | undefined;
export declare function defineComponent<Props = any, Handle = unknown>(setup: ComponentSetupFn<Props, Handle>, displayName?: string): ComponentDefinition<Props, Handle>;
export declare function defineComponent<Props = any, Handle = unknown>(displayName: string, setup: ComponentSetupFn<Props, Handle>): ComponentDefinition<Props, Handle>;
export declare function defineComponent<Props = any, Handle = unknown>(options: DefineComponentOptions<Props, Handle>): ComponentDefinition<Props, Handle>;
export declare function extendComponent<BaseProps = any, ExtProps = {}, NewHandle = unknown, BaseHandle = unknown>(base: ComponentDefinition<BaseProps, BaseHandle>, extender: ComponentExtendFn<BaseProps, ExtProps, NewHandle, BaseHandle>, displayName?: string): ComponentDefinition<BaseProps & ExtProps, NewHandle>;
export {};
