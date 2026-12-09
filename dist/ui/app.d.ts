import { BackendMode, IridicKernel } from "../bridge/index.js";
import { type AssetKind, type AssetKindMap, type CustomFontOptions, type IridicPlugin } from "./assets.js";
import type { IridicComponent } from "./component.js";
import { IridicNode } from "./node.js";
import { ReactiveProp, Signal } from "./signals.js";
export type ThemeFontRole = "sans" | "mono" | "display";
export interface IridicThemeColors {
    bg: string;
    surface: string;
    border: string;
    text: string;
    accent: string;
    [key: string]: string;
}
export declare const IridicTheme: {
    colors: IridicThemeColors;
    fonts: {
        sans: string;
        mono: string;
        display?: string;
    };
    setFont: (role: ThemeFontRole, family: string, fallback?: string) => void;
};
export declare const resolveColor: (color: string, opacity?: number) => number;
export type SeoTag = "h1" | "h2" | "h3" | "h4" | "p" | "span" | "code" | "pre" | "button" | "label" | "header" | "nav" | "main" | "section" | "article" | "aside" | "footer" | "div";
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
    draw?: (ctx: CanvasRenderingContext2D, bounds: {
        x: number;
        y: number;
        w: number;
        h: number;
    }, timeSeconds: number) => void;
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
export declare function getActiveIridicApp(): IridicApp | null;
export declare const ui: {
    __activeKernel: IridicKernel | null;
    box(props?: BaseBoxProps, children?: IridicNode[]): IridicNode;
    row(props?: BaseBoxProps, children?: IridicNode[]): IridicNode;
    col(props?: BaseBoxProps, children?: IridicNode[]): IridicNode;
    text(props: TextProps): IridicNode;
    heading(props: HeadingProps): IridicNode;
    badge(props: BadgeProps): IridicNode;
    divider(props?: DividerProps): IridicNode;
    button(props: ButtonProps): IridicNode;
    toggle(props: ToggleProps): IridicNode;
    slider(props: SliderProps): IridicNode;
    input(props: InputProps): IridicNode;
    canvas(props: CanvasProps): IridicNode;
    dom(props: DomProps): IridicNode;
    modal(props: ModalProps, children?: IridicNode[]): IridicNode;
    splitPane(props: SplitPaneProps, first: IridicNode, second: IridicNode): IridicNode;
    component: <P>(comp: IridicComponent<P>, props: P) => IridicNode;
};
export declare class IridicApp {
    readonly kernel: IridicKernel;
    gpuPipeline: any;
    readonly fps: Signal<number>;
    readonly frameTimeMs: Signal<string>;
    readonly stats: Signal<IridicStats>;
    private readonly host;
    private readonly seoLayer;
    private readonly gpuCanvas;
    private readonly threeCanvas;
    private readonly canvas2d;
    private readonly ctx2d;
    private readonly domLayer;
    private clearColor;
    private threeRenderer;
    private readonly threeEntries;
    private readonly beforeFrameHooks;
    private readonly afterFrameHooks;
    private readonly pluginCleanups;
    private rootNodes;
    private hoveredNode;
    private rafId;
    private startTime;
    private lastFrameTime;
    private fpsAccumTime;
    private fpsAccumFrames;
    private disposed;
    private activeBackendName;
    private lastVisibleNodeCount;
    private readonly seoEnabled;
    private seoDirty;
    private lastKnownNodeCount;
    private constructor();
    /**
     * Registers a runtime plugin with pre-frame and post-frame lifecycle hooks.
     */
    use(plugin: IridicPlugin): this;
    /**
     * Loads a custom font (.woff2, .ttf, .otf) into `document.fonts` and refreshes
     * Canvas2D and selectable DOM text metrics immediately.
     */
    loadFont(family: string, source: string | BufferSource, options?: CustomFontOptions): Promise<FontFace>;
    /**
     * Dynamically loads an external UMD/IIFE JS library and resolves `window[globalName]`.
     */
    loadScript<T = unknown>(url: string, globalName?: string): Promise<T>;
    /**
     * Loads and caches custom assets (`image`, `bitmap`, `text`/WGSL, `json`, `arrayBuffer`, `wasm`).
     */
    loadAsset<K extends AssetKind>(url: string, kind: K, wasmImports?: WebAssembly.Imports): Promise<AssetKindMap[K]>;
    /**
     * Forces selectable DOM text layers to recalculate glyph bounds after custom fonts load.
     */
    refreshFonts(): void;
    setClearColor(color: string): void;
    setTheme(colors: Partial<IridicThemeColors>): void;
    private ensureSelectionStyles;
    isSeoEnabled(): boolean;
    markSeoDirty(): void;
    setSeoMeta(meta: SeoMetaOptions): void;
    getSeoText(): string;
    getSeoHtml(): string;
    static create(options?: IridicAppOptions): Promise<IridicApp>;
    mount(factory: () => IridicNode | IridicNode[]): void;
    unmount(): void;
    dispose(): void;
    private syncSelectableDomTree;
    private readonly handleResize;
    private hitTest;
    private dispatchPointerEvent;
    private bindInputListeners;
    private startLoop;
    private shiftSubtree;
    private runTreePrePass;
    private runTreePostLayout;
    private renderSoAPlane;
    private renderThreePlane;
    private renderCanvas2DPlane;
    private syncDomPortals;
}
