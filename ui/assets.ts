import { signal, type Signal } from "./signals.js";
import { IridicTheme, type FontRole } from "./theme.js";

/* ============================================================================
 * 1. CUSTOM FONT LOADER (FontFace API + Reactive Theme Binding)
 * ========================================================================== */
export interface CustomFontOptions {
  weight?: string;
  style?: string;
  unicodeRange?: string;
  /** Optional: automatically assign this font as the active theme font for a role */
  bindRole?: FontRole;
}

const loadedFonts = new Map<string, Promise<FontFace>>();

/**
 * Loads a custom font (.woff2, .ttf, .otf) into `document.fonts` so both
 * Canvas2D (`ctx.text`, `ctx.onCanvasDraw`) and DOM (`ctx.input`, `ctx.mountDom`)
 * render with accurate glyph metrics immediately.
 */
export async function loadFont(
  family: string,
  source: string | BufferSource,
  options: CustomFontOptions = {}
): Promise<FontFace> {
  const weight = options.weight ?? "400";
  const style = options.style ?? "normal";
  const cacheKey = `${family}::${weight}::${style}`;

  let pending = loadedFonts.get(cacheKey);
  if (!pending) {
    pending = (async () => {
      const src =
        typeof source === "string"
          ? source.startsWith("url(")
            ? source
            : `url(${JSON.stringify(source)})`
          : source;

      const face = new FontFace(family, src, {
        weight,
        style,
        unicodeRange: options.unicodeRange,
      });

      const loaded = await face.load();
      document.fonts.add(loaded);
      await document.fonts.ready;
      return loaded;
    })();
    loadedFonts.set(cacheKey, pending);
  }

  const face = await pending;
  if (options.bindRole) {
    IridicTheme.setFont(options.bindRole, family);
  }
  return face;
}

/* ============================================================================
 * 2. CUSTOM JS / CDN SCRIPT LOADER
 * ========================================================================== */
const loadedScripts = new Map<string, Promise<unknown>>();

/**
 * Dynamically loads an external UMD/IIFE JS library and resolves an optional
 * `window[globalName]` export with deduplication.
 */
export function loadScript<T = unknown>(
  url: string,
  globalName?: string
): Promise<T> {
  const existing = loadedScripts.get(url);
  if (existing) return existing as Promise<T>;

  const task = new Promise<T>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = url;
    script.async = true;
    script.onload = () => {
      const exported = globalName
        ? (window as unknown as Record<string, unknown>)[globalName]
        : undefined;
      resolve(exported as T);
    };
    script.onerror = () => {
      loadedScripts.delete(url);
      reject(new Error(`[Iridic] Failed to load external script: ${url}`));
    };
    document.head.appendChild(script);
  });

  loadedScripts.set(url, task);
  return task;
}

/* ============================================================================
 * 3. UNIFIED ASSET LOADER (Images, Bitmaps, WGSL Shaders, JSON, WASM)
 * ========================================================================== */
export type AssetKind =
  | "image"
  | "bitmap"
  | "text"
  | "json"
  | "arrayBuffer"
  | "wasm";

export interface AssetKindMap {
  image: HTMLImageElement;
  bitmap: ImageBitmap;
  text: string;
  json: unknown;
  arrayBuffer: ArrayBuffer;
  wasm: WebAssembly.WebAssemblyInstantiatedSource;
}

const assetCache = new Map<string, Promise<unknown>>();

/**
 * Fetches, decodes, and caches custom assets (textures, `.wgsl` shaders,
 * JSON configs, binary buffers, or custom `.wasm` modules).
 */
export function loadAsset<K extends AssetKind>(
  url: string,
  kind: K,
  wasmImports?: WebAssembly.Imports
): Promise<AssetKindMap[K]> {
  const key = `${kind}::${url}`;
  const cached = assetCache.get(key);
  if (cached) return cached as Promise<AssetKindMap[K]>;

  const task = (async (): Promise<unknown> => {
    if (kind === "image") {
      return new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.onload = () => resolve(img);
        img.onerror = () =>
          reject(new Error(`[Iridic] Failed to load image: ${url}`));
        img.src = url;
      });
    }

    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`[Iridic] HTTP ${res.status} loading asset: ${url}`);
    }

    if (kind === "bitmap") {
      const blob = await res.blob();
      return createImageBitmap(blob);
    }
    if (kind === "text") return res.text();
    if (kind === "json") return res.json();
    if (kind === "arrayBuffer") return res.arrayBuffer();
    if (kind === "wasm") {
      if (typeof WebAssembly.instantiateStreaming === "function") {
        try {
          return await WebAssembly.instantiateStreaming(
            res.clone(),
            wasmImports
          );
        } catch {
          // Fallback if server MIME type is not application/wasm
        }
      }
      const bytes = await res.arrayBuffer();
      return WebAssembly.instantiate(bytes, wasmImports);
    }

    throw new Error(`[Iridic] Unsupported asset kind: ${String(kind)}`);
  })();

  assetCache.set(key, task);
  return task as Promise<AssetKindMap[K]>;
}

/** Reactive helper that tracks async asset/font readiness inside components */
export function useAsyncResource<T>(
  loader: () => Promise<T>
): { data: Signal<T | null>; ready: Signal<boolean>; error: Signal<Error | null> } {
  const data = signal<T | null>(null);
  const ready = signal(false);
  const error = signal<Error | null>(null);

  loader()
    .then((res) => {
      data.set(res);
      ready.set(true);
    })
    .catch((err: unknown) => {
      error.set(err instanceof Error ? err : new Error(String(err)));
    });

  return { data, ready, error };
}

export function clearAssetCache(): void {
  assetCache.clear();
  loadedScripts.clear();
}

/* ============================================================================
 * 4. PLUGIN EXTENSION CONTRACT (app.use(plugin))
 * ========================================================================== */
export interface IridicPluginHost {
  onBeforeFrame: (fn: (dt: number, elapsed: number) => void) => () => void;
  onAfterFrame: (fn: (dt: number, elapsed: number) => void) => () => void;
}

export interface IridicPlugin {
  readonly name: string;
  setup: (host: IridicPluginHost) => void | (() => void);
}

export function definePlugin(plugin: IridicPlugin): IridicPlugin {
  return plugin;
}