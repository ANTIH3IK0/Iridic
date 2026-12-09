import * as THREE from "three";
import { AnchorFlags, BackendMode, NodeFlags } from "../bridge/index.js";
import {
  iridicDesktop,
  type SystemTelemetry,
} from "../desktop/desktop_api.js";
import { DesktopTitleBar } from "../desktop/titlebar.js";
import {
  computed,
  createContextKey,
  defineBehavior,
  defineComponent,
  IridicApp,
  IridicTheme,
  ReactiveProp,
  resolveColor,
  Signal,
  signal,
} from "../ui/index.js";

/* ============================================================================
 * STRICT TWO-COLOR SYSTEM (#000000 & #8d8d8d ONLY) + DARK/LIGHT POLARITY
 * ========================================================================== */
const lightMode = signal(false);

const M = {
  get black() {
    return lightMode.value ? "#8d8d8d" : "#000000";
  },
  get grey() {
    return lightMode.value ? "#000000" : "#8d8d8d";
  },
  clear: "#00000000",
  get greyAlpha12() {
    return lightMode.value
      ? "rgba(0, 0, 0, 0.12)"
      : "rgba(141, 141, 141, 0.12)";
  },
  get greyAlpha25() {
    return lightMode.value
      ? "rgba(0, 0, 0, 0.25)"
      : "rgba(141, 141, 141, 0.25)";
  },
  get greyAlpha45() {
    return lightMode.value
      ? "rgba(0, 0, 0, 0.45)"
      : "rgba(141, 141, 141, 0.45)";
  },
  get hexBlack() {
    return lightMode.value ? 0x8d8d8d : 0x000000;
  },
  get hexGrey() {
    return lightMode.value ? 0x000000 : 0x8d8d8d;
  },
};

const themeBg = computed(() => M.black);
const themeFg = computed(() => M.grey);

type ChapterId =
  | "PIPELINE"
  | "ARENA"
  | "SIMD"
  | "WEBGPU"
  | "SIGNALS"
  | "DESKTOP";

interface ChapterSpec {
  readonly id: ChapterId;
  readonly index: string;
  readonly code: string;
  readonly title: string;
  readonly subtitle: string;
  readonly layerIndex: number;
  readonly summary: readonly string[];
  readonly metrics: readonly { label: string; value: string }[];
  readonly abiSnippet: readonly string[];
}

const CHAPTERS: readonly ChapterSpec[] = [
  {
    id: "PIPELINE",
    index: "01",
    code: "ARCH_4PLANE",
    title: "ZERO-VDOM 4-PLANE COMPOSITE ENGINE",
    subtitle: "C++20 KERNEL -> TYPEDARRAYS -> WEBGPU + THREE.JS + CANVAS2D + DOM",
    layerIndex: 3,
    summary: [
      "Iridic eliminates Virtual DOM diffing, CSS layout thrashing, and GC pauses.",
      "Every UI widget, particle, and viewport is an index into a flat Structure-of-Arrays",
      "inside a deterministic 112 MB C++20/WASM LinearArena. Four synchronized",
      "rendering planes read the exact same coordinates in one 60-240Hz frame pass.",
    ],
    metrics: [
      { label: "VDOM DIFF COST", value: "0.00 ms" },
      { label: "LAYOUT SOLVER", value: "O(N) DAG" },
      { label: "WEBGPU DRAW CALLS", value: "1 INSTANCED" },
      { label: "DOM REFLOWS", value: "0 / FRAME" },
    ],
    abiSnippet: [
      "// Single Frame Execution Order (ui/app.ts -> tick)",
      "1. root.runFrame(dt, elapsed)      // Custom component controllers",
      "2. kernel.solveLayout()           // O(N) C++ topological flex/anchor",
      "3. kernel.stepFrame(dt)           // 4-wide WASM128 spring + frustum cull",
      "4. gpu.render(kernel, visible)    // 1x WebGPU instanced WGSL SDF draw",
      "5. threeLayer + canvasLayer + dom // Synchronized 3D, text & portals",
    ],
  },
  {
    id: "ARENA",
    index: "02",
    code: "MEM_112MB_SOA",
    title: "112 MB LINEAR ARENA & SoA MEMORY LAYOUT",
    subtitle: "64-BYTE CACHE-LINE ALIGNED HEAP · ZERO MALLOC IN RENDER LOOP",
    layerIndex: 0,
    summary: [
      "Traditional UI frameworks scatter objects across the JS heap, causing cache misses",
      "and stop-the-world garbage collection. Iridic pre-allocates a static 112 MB",
      "LinearArena at boot and exposes raw Float32Array / Uint32Array views directly",
      "over WebAssembly.Memory so TypeScript mutates C++ fields with zero marshalling.",
    ],
    metrics: [
      { label: "ARENA FOOTPRINT", value: "112.0 MB" },
      { label: "MAX NODE CAPACITY", value: "262,144" },
      { label: "CACHE ALIGNMENT", value: "64 BYTES" },
      { label: "INSTANCE STRIDE", value: "32 BYTES" },
    ],
    abiSnippet: [
      "// bridge/iridic_types.ts — Zero-Copy Views Over WASM Linear Memory",
      "posX: Float32Array     // [0x0010000] World X coordinate",
      "posY: Float32Array     // [0x0020000] World Y coordinate",
      "velX: Float32Array     // [0x0030000] SIMD128 velocity X",
      "targetX: Float32Array  // [0x0050000] Spring equilibrium target",
      "rgba: Uint32Array      // [0x0090000] Packed ABGR8888 color",
    ],
  },
  {
    id: "SIMD",
    index: "03",
    code: "WASM_SIMD128",
    title: "4-WIDE WASM SIMD128 SPRING-DAMPER KERNEL",
    subtitle: "VECTORIZED HOOKE'S LAW · 4 NODES PER 128-BIT V128 REGISTER",
    layerIndex: 0,
    summary: [
      "Every interactive node carries native spring physics (stiffness k, damping c).",
      "Compiled with -msimd128, cpu_simd_solver.cpp loads 4 contiguous Float32 nodes",
      "into 128-bit v128 registers, integrates semi-implicit Euler spring forces, checks",
      "sleep thresholds, and packs visible nodes into 32-byte GPUInstance structs.",
    ],
    metrics: [
      { label: "REGISTER WIDTH", value: "4x FLOAT32" },
      { label: "INTEGRATOR", value: "EULER SIMD" },
      { label: "SLEEP EPSILON", value: "0.01 PX" },
      { label: "262K STEP TIME", value: "< 0.45 ms" },
    ],
    abiSnippet: [
      "// kernel/src/cpu_simd_solver.cpp — 4-Wide v128 Spring Integrator",
      "v128_t x  = wasm_v128_load(&pos_x[i]);",
      "v128_t tx = wasm_v128_load(&target_x[i]);",
      "v128_t f  = wasm_f32x4_sub(wasm_f32x4_mul(k, wasm_f32x4_sub(tx, x)),",
      "                           wasm_f32x4_mul(c, vx));",
      "vx = wasm_f32x4_add(vx, wasm_f32x4_mul(f, dt_vec));",
    ],
  },
  {
    id: "WEBGPU",
    index: "04",
    code: "WGSL_SDF_PIPE",
    title: "ZERO-COPY WEBGPU & ANALYTICAL WGSL SDF",
    subtitle: "SINGLE INSTANCED DRAW · SUB-PIXEL ANTI-ALIASED PRIMITIVES",
    layerIndex: 2,
    summary: [
      "Instead of tessellating thousands of triangles per rounded button or glass card,",
      "Iridic renders every UI primitive as a 2-triangle quad evaluated by an analytical",
      "Signed Distance Field (SDF) fragment shader in WGSL. Frustum compaction happens",
      "in C++, uploading only visible 32-byte instances directly from WASM memory.",
    ],
    metrics: [
      { label: "FRAGMENT KERNEL", value: "WGSL SDF" },
      { label: "BUFFER UPLOAD", value: "ZERO-COPY" },
      { label: "FALLBACK PATH", value: "CANVAS2D" },
      { label: "ANTI-ALIASING", value: "FWIDTH SDF" },
    ],
    abiSnippet: [
      "// bridge/webgpu_pipeline.ts — 32-Byte Packed GPUInstance",
      "struct GPUInstance {",
      "  pos: vec2<f32>,    // 8B  Screen XY",
      "  size: vec2<f32>,   // 8B  Width / Height",
      "  radius: f32,       // 4B  Analytical corner radius",
      "  blur: f32,         // 4B  Soft shadow / glow falloff",
      "  rgba: u32,         // 4B  Packed ABGR8888",
      "  flags: u32,        // 4B  Glass / Shadow bitmask",
      "};",
    ],
  },
  {
    id: "SIGNALS",
    index: "05",
    code: "REACTIVE_SDK",
    title: "FINE-GRAINED SIGNALS & defineComponent SDK",
    subtitle: "SURGICAL SoA MUTATIONS · MULTI-BACKEND CUSTOM COMPONENT COMPOSITION",
    layerIndex: 1,
    summary: [
      "Iridic's reactive core (signal, computed, effect, batch) tracks dependencies at",
      "read-time and writes directly into TypedArray slots when state changes—never",
      "re-running component setup functions. Developers wrap WebGPU nodes, Three.js",
      "scenes, Canvas2D painters, and DOM portals into reusable defineComponent() units.",
    ],
    metrics: [
      { label: "MUTATION SCOPE", value: "EXACT FIELD" },
      { label: "COMPONENT SETUP", value: "1x ON MOUNT" },
      { label: "MEMORY CLEANUP", value: "AUTO TREE" },
      { label: "BACKENDS / UNIT", value: "4 UNIFIED" },
    ],
    abiSnippet: [
      "// ui/component.ts — Multi-Backend Custom Component Factory",
      "const Widget = defineComponent<Props>((props, ctx) => {",
      "  const id = ctx.spawnSoANode({ width: 8, height: 8, rgba });",
      "  ctx.mountThree({ setup: ({ scene }) => { ... } });",
      "  ctx.onCanvasDraw((c, bounds, t) => { ... });",
      "  return ctx.root;",
      "});",
    ],
  },
  {
    id: "DESKTOP",
    index: "06",
    code: "IPC_ELECTRON",
    title: "ISOMORPHIC ELECTRON DESKTOP & WEB BRIDGE",
    subtitle: "ONE CODEBASE · CONTEXT-ISOLATED IPC + BROWSER SANDBOX FALLBACKS",
    layerIndex: 3,
    summary: [
      "The exact same Iridic application runs inside a frameless Electron desktop window",
      "with native OS dialogs, disk I/O, global hotkeys, window pinning, and hardware",
      "telemetry—or inside any standard Web browser using automatic Web API fallbacks",
      "(Blob downloads, File System picker, Fullscreen API, and WASM SIMD128).",
    ],
    metrics: [
      { label: "IPC ISOLATION", value: "ENABLED" },
      { label: "WINDOW FRAME", value: "FRAMELESS" },
      { label: "ASSET SERVER", value: "COOP/COEP" },
      { label: "WEB PARITY", value: "100% API" },
    ],
    abiSnippet: [
      "// desktop/desktop_api.ts — Unified Desktop + Web API",
      "iridicDesktop.isDesktop.value       // Reactive runtime signal",
      "await iridicDesktop.saveFileDialog({ defaultPath, content });",
      "await iridicDesktop.registerGlobalShortcut('Ctrl+Shift+P', fn);",
      "const hw = await iridicDesktop.getSystemTelemetry();",
    ],
  },
];

/* ============================================================================
 * CONTEXT DI & COMPOSABLE BEHAVIORS
 * ========================================================================== */
interface SpecBus {
  activeChapter: Signal<ChapterId>;
  pulseTrigger: Signal<number>;
}

const SpecBusKey = createContextKey<SpecBus>("SpecBus");

const useBusPulseDecay = defineBehavior<{ pulse: Signal<number> }>((ctx, opts) => {
  ctx.onFrame((dt) => {
    const cur = opts.pulse.peek();
    if (cur > 0.001) {
      opts.pulse.set(Math.max(0, cur - dt * 1.75));
    }
  });
});

/* ============================================================================
 * COMPONENT 1: SquareSpecButton (Classified by Polarity, Border & Double-Rule)
 * ========================================================================== */
type SpecButtonStyle = "tab" | "toggle" | "action";

interface SquareSpecButtonProps {
  label: string | (() => string);
  active?: () => boolean;
  kind?: SpecButtonStyle;
  width: ReactiveProp<number>;
  height?: number;
  onClick: () => void;
}

const SquareSpecButton = defineComponent<SquareSpecButtonProps>((props, ctx) => {
  const h = props.height ?? 28;
  const kind = props.kind ?? "tab";
  const hovered = ctx.signal(false);
  const isActive = () => (props.active ? props.active() : false);

  const bgSig = computed(() => (isActive() ? M.grey : M.black));
  const fgSig = computed(() => (isActive() ? M.black : M.grey));
  const labelProp =
    typeof props.label === "function" ? computed(props.label) : props.label;

  const root = ctx.setRoot(
    ctx.box({
      width: props.width,
      height: h,
      radius: 0,
      bg: bgSig,
      borderColor: themeFg,
      borderWidth: kind === "action" ? 2 : 1,
      interactive: true,
      onClick: (ev) => {
        props.onClick();
        ev.stopPropagation();
      },
      onPointerMove: () => hovered.set(true),
      onPointerLeave: () => hovered.set(false),
    })
  );

  ctx.onCanvasDraw((c, b) => {
    const active = isActive();
    if (kind === "action") {
      c.strokeStyle = active ? M.black : M.grey;
      c.lineWidth = 1;
      c.strokeRect(b.x + 3.5, b.y + 3.5, b.w - 7, b.h - 7);
    } else if (kind === "toggle") {
      c.fillStyle = active ? M.black : M.greyAlpha25;
      c.fillRect(b.x + 5, b.y + 5, 5, 5);
    }

    if (hovered.peek() && !active) {
      c.strokeStyle = M.grey;
      c.lineWidth = 2;
      c.strokeRect(b.x + 1, b.y + 1, b.w - 2, b.h - 2);
    }
  }, root);

  root.add(
    ctx.text({
      width: props.width,
      height: h,
      text: labelProp,
      color: fgSig,
      size: kind === "action" ? 10 : 9,
      weight: kind === "action" ? 800 : 700,
      mono: true,
      align: "center",
    })
  );

  return root;
}, "SquareSpecButton");

const ActionSpecButton = SquareSpecButton.withDefaults(
  { kind: "action", height: 28 },
  "ActionSpecButton"
);

/* ============================================================================
 * COMPONENT 2: ArchitectureStage3D + .extend() AnnotatedArchitectureStage3D
 * ========================================================================== */
interface ArchitectureStage3DProps {
  activeChapter: Signal<ChapterId>;
  pulseTrigger: Signal<number>;
  explodeAmount: Signal<number>;
  busSpeed: Signal<number>;
  showWebGPU: Signal<boolean>;
  showThree: Signal<boolean>;
  showCanvas: Signal<boolean>;
  showDom: Signal<boolean>;
}

const ArchitectureStage3D = defineComponent<
  ArchitectureStage3DProps,
  { getHoveredIndex: () => number }
>((props, ctx) => {
  const injectedBus = ctx.inject(SpecBusKey);
  const activeChapter = injectedBus?.activeChapter ?? props.activeChapter;
  const pulseTrigger = injectedBus?.pulseTrigger ?? props.pulseTrigger;

  let rotYaw = -0.62;
  let rotPitch = 0.44;
  let velYaw = 0;
  let velPitch = 0;
  let zoomDist = 6.9;
  let dragging = false;
  let downX = 0;
  let downY = 0;
  let lastX = 0;
  let lastY = 0;
  let hoveredLayerIdx = -1;

  interface LayerRig {
    index: number;
    targetChapter: ChapterId;
    group: THREE.Group;
    plateMesh: THREE.Mesh;
    wireMesh: THREE.LineSegments;
    subGrid: THREE.GridHelper;
    baseY: number;
  }

  const layers: LayerRig[] = [];
  const PKT_COUNT = 72;
  let packetInstanced: THREE.InstancedMesh | null = null;
  const dummy = new THREE.Object3D();
  const packetPhases = new Float32Array(PKT_COUNT);
  const packetX = new Float32Array(PKT_COUNT);
  const packetZ = new Float32Array(PKT_COUNT);

  for (let i = 0; i < PKT_COUNT; i++) {
    packetPhases[i] = Math.random();
    const col = (i % 9) - 4;
    const row = (Math.floor(i / 9) % 4) - 1.5;
    packetX[i] = col * 0.36;
    packetZ[i] = row * 0.52;
  }

  const pickHoveredLayer = (localX: number, localY: number): number => {
    if (layers.length === 0) return -1;
    const hits = ctx.raycastThree(
      localX,
      localY,
      layers.map((l) => l.plateMesh),
      false
    );
    if (hits.length === 0) return -1;
    const found = layers.find((l) => l.plateMesh === hits[0].object);
    return found ? found.index : -1;
  };

  const root = ctx.setRoot(
    ctx.box({
      width: 640,
      height: 780,
      bg: themeBg,
      borderColor: themeFg,
      borderWidth: 1,
      radius: 0,
      interactive: true,
      onPointerDown: (ev) => {
        dragging = true;
        downX = ev.x;
        downY = ev.y;
        lastX = ev.x;
        lastY = ev.y;
        ev.stopPropagation();
      },
      onPointerMove: (ev) => {
        hoveredLayerIdx = pickHoveredLayer(ev.localX, ev.localY);
        if (!dragging || (ev.buttons & 1) === 0) {
          dragging = false;
          return;
        }
        const dx = ev.x - lastX;
        const dy = ev.y - lastY;
        lastX = ev.x;
        lastY = ev.y;
        velYaw = dx * 0.008;
        velPitch = dy * 0.008;
        rotYaw += velYaw;
        rotPitch = Math.max(-1.25, Math.min(1.25, rotPitch + velPitch));
      },
      onPointerUp: (ev) => {
        const dist = Math.hypot(ev.x - downX, ev.y - downY);
        dragging = false;
        if (dist < 5) {
          const clickedIdx = pickHoveredLayer(ev.localX, ev.localY);
          if (clickedIdx >= 0 && layers[clickedIdx]) {
            activeChapter.set(layers[clickedIdx].targetChapter);
          }
          pulseTrigger.set(1.0);
        }
      },
      onWheel: (ev) => {
        zoomDist = Math.max(
          3.6,
          Math.min(11.5, zoomDist + Math.sign(ev.deltaY) * 0.42)
        );
        ev.stopPropagation();
      },
    })
  );

  const stratumMeta: Array<{ targetChapter: ChapterId; baseY: number }> = [
    { targetChapter: "ARENA", baseY: -1.35 },
    { targetChapter: "SIGNALS", baseY: -0.45 },
    { targetChapter: "WEBGPU", baseY: 0.45 },
    { targetChapter: "DESKTOP", baseY: 1.35 },
  ];

  let floorGrid: THREE.GridHelper | null = null;
  let busLines: THREE.LineSegments | null = null;
  let pulseSquareFrame: THREE.LineSegments | null = null;
  let lastThemeLight = !lightMode.peek();

  const recolorGridHelper = (grid: THREE.GridHelper, hex: number) => {
    const attr = grid.geometry.attributes.color as THREE.BufferAttribute | undefined;
    if (!attr) return;
    const c = new THREE.Color(hex);
    for (let i = 0; i < attr.count; i++) {
      attr.setXYZ(i, c.r, c.g, c.b);
    }
    attr.needsUpdate = true;
  };

  ctx.mountThree({
    target: root,
    fov: 38,
    setup: ({ scene }) => {
      floorGrid = new THREE.GridHelper(9, 18, M.hexGrey, M.hexGrey);
      (floorGrid.material as THREE.LineBasicMaterial).transparent = true;
      (floorGrid.material as THREE.LineBasicMaterial).opacity = 0.2;
      floorGrid.position.y = -2.35;
      scene.add(floorGrid);

      const plateGeo = new THREE.BoxGeometry(3.5, 0.075, 2.35);
      const edgesGeo = new THREE.EdgesGeometry(plateGeo);

      stratumMeta.forEach((def, idx) => {
        const group = new THREE.Group();
        group.position.y = def.baseY;

        const plateMat = new THREE.MeshStandardMaterial({
          color: M.hexBlack,
          emissive: M.hexBlack,
          metalness: 0.9,
          roughness: 0.25,
          transparent: true,
          opacity: 0.9,
        });
        const plateMesh = new THREE.Mesh(plateGeo, plateMat);

        const wireMat = new THREE.LineBasicMaterial({
          color: M.hexGrey,
          transparent: true,
          opacity: 0.75,
        });
        const wireMesh = new THREE.LineSegments(edgesGeo, wireMat);

        const subGrid = new THREE.GridHelper(2.2, 8, M.hexGrey, M.hexGrey);
        (subGrid.material as THREE.LineBasicMaterial).transparent = true;
        (subGrid.material as THREE.LineBasicMaterial).opacity = 0.22;
        subGrid.scale.set(1.45, 1, 0.98);
        subGrid.position.y = 0.042;

        group.add(plateMesh, wireMesh, subGrid);
        scene.add(group);

        layers.push({
          index: idx,
          targetChapter: def.targetChapter,
          group,
          plateMesh,
          wireMesh,
          subGrid,
          baseY: def.baseY,
        });
      });

      const railPositions: number[] = [];
      for (let ix = -4; ix <= 4; ix++) {
        for (let iz = 0; iz < 4; iz++) {
          const x = ix * 0.36;
          const z = (iz - 1.5) * 0.52;
          railPositions.push(x, -2.1, z, x, 2.1, z);
        }
      }
      const railGeo = new THREE.BufferGeometry();
      railGeo.setAttribute(
        "position",
        new THREE.Float32BufferAttribute(railPositions, 3)
      );
      const railMat = new THREE.LineBasicMaterial({
        color: M.hexGrey,
        transparent: true,
        opacity: 0.2,
      });
      busLines = new THREE.LineSegments(railGeo, railMat);
      scene.add(busLines);

      const pktGeo = new THREE.BoxGeometry(0.045, 0.14, 0.045);
      const pktMat = new THREE.MeshBasicMaterial({ color: M.hexGrey });
      packetInstanced = new THREE.InstancedMesh(pktGeo, pktMat, PKT_COUNT);
      scene.add(packetInstanced);

      const sqPulseGeo = new THREE.EdgesGeometry(
        new THREE.BoxGeometry(3.7, 0.02, 2.55)
      );
      const sqPulseMat = new THREE.LineBasicMaterial({
        color: M.hexGrey,
        transparent: true,
        opacity: 0,
      });
      pulseSquareFrame = new THREE.LineSegments(sqPulseGeo, sqPulseMat);
      scene.add(pulseSquareFrame);

      const keyLight = new THREE.DirectionalLight(0x8d8d8d, 3.0);
      keyLight.position.set(5, 8, 6);
      const rimLight = new THREE.PointLight(0x8d8d8d, 18, 24);
      rimLight.position.set(-5, 2, -4);
      const ambient = new THREE.AmbientLight(0x000000, 1.0);
      scene.add(keyLight, rimLight, ambient);

      return () => {
        plateGeo.dispose();
        edgesGeo.dispose();
        railGeo.dispose();
        railMat.dispose();
        pktGeo.dispose();
        pktMat.dispose();
        sqPulseGeo.dispose();
        sqPulseMat.dispose();
      };
    },
    onFrame: ({ camera }, dt) => {
      if (!layers.length) return;

      const isLight = lightMode.peek();
      if (isLight !== lastThemeLight) {
        lastThemeLight = isLight;
        const fgHex = M.hexGrey;
        if (floorGrid) recolorGridHelper(floorGrid, fgHex);
        for (const layer of layers) {
          recolorGridHelper(layer.subGrid, fgHex);
        }
        if (busLines) {
          (busLines.material as THREE.LineBasicMaterial).color.setHex(fgHex);
        }
        if (packetInstanced) {
          (packetInstanced.material as THREE.MeshBasicMaterial).color.setHex(fgHex);
        }
        if (pulseSquareFrame) {
          (pulseSquareFrame.material as THREE.LineBasicMaterial).color.setHex(fgHex);
        }
      }

      const pulse = pulseTrigger.peek();
      if (!dragging) {
        rotYaw += dt * 0.14 + velYaw;
        rotPitch = Math.max(-1.25, Math.min(1.25, rotPitch + velPitch));
        velYaw *= 0.91;
        velPitch *= 0.91;
      }

      camera.position.x = Math.sin(rotYaw) * Math.cos(rotPitch) * zoomDist;
      camera.position.y = Math.sin(rotPitch) * zoomDist;
      camera.position.z = Math.cos(rotYaw) * Math.cos(rotPitch) * zoomDist;
      camera.lookAt(0, 0, 0);

      const activeSpec =
        CHAPTERS.find((c) => c.id === activeChapter.peek()) ?? CHAPTERS[0];
      const explode = props.explodeAmount.peek();
      const layerVis = [
        true,
        true,
        props.showWebGPU.peek() || props.showThree.peek(),
        props.showCanvas.peek() || props.showDom.peek(),
      ];

      for (const layer of layers) {
        const isSelected = layer.index === activeSpec.layerIndex;
        const isHovered = layer.index === hoveredLayerIdx;
        const targetY = layer.baseY * explode;
        layer.group.position.y +=
          (targetY - layer.group.position.y) * Math.min(1, dt * 12);

        const plateMat = layer.plateMesh.material as THREE.MeshStandardMaterial;
        const wireMat = layer.wireMesh.material as THREE.LineBasicMaterial;

        plateMat.visible = layerVis[layer.index];
        plateMat.color.setHex(isSelected ? M.hexGrey : M.hexBlack);
        plateMat.emissive.setHex(M.hexBlack);
        plateMat.opacity = layerVis[layer.index]
          ? isSelected
            ? 0.28
            : 0.88
          : 0.12;

        wireMat.color.setHex(M.hexGrey);
        wireMat.opacity = layerVis[layer.index]
          ? isSelected
            ? 1.0
            : isHovered
              ? 0.8
              : 0.35
          : 0.15;
      }

      const spanY = 1.68 * explode;
      if (busLines) {
        busLines.scale.y = Math.max(0.25, explode);
      }

      if (pulseSquareFrame) {
        const pMat = pulseSquareFrame.material as THREE.LineBasicMaterial;
        if (pulse > 0.01) {
          const expand = 1 + (1 - pulse) * 0.45;
          pulseSquareFrame.scale.set(expand, 1, expand);
          pulseSquareFrame.position.y =
            layers[activeSpec.layerIndex]?.group.position.y ?? 0;
          pMat.opacity = pulse * 0.9;
        } else {
          pMat.opacity = 0;
        }
      }

      if (packetInstanced) {
        const spd = props.busSpeed.peek() * (0.45 + pulse * 1.5);
        for (let i = 0; i < PKT_COUNT; i++) {
          packetPhases[i] =
            (packetPhases[i] + dt * spd * (0.65 + (i % 6) * 0.1)) % 1;
          const py = -spanY + packetPhases[i] * (spanY * 2);
          dummy.position.set(packetX[i], py, packetZ[i]);
          const s = 0.8 + pulse * 0.6;
          dummy.scale.set(s, s + pulse * 0.85, s);
          dummy.updateMatrix();
          packetInstanced.setMatrixAt(i, dummy.matrix);
        }
        packetInstanced.instanceMatrix.needsUpdate = true;
      }
    },
  });

  ctx.expose({
    getHoveredIndex: () => hoveredLayerIdx,
  });

  return root;
}, "ArchitectureStage3D");

/** Extended via .extend(): adds CAD registration corners + stratum legend overlay */
const AnnotatedArchitectureStage3D = ArchitectureStage3D.extend<
  {},
  { getHoveredIndex: () => number }
>((props, ctx, superRender) => {
  const root = superRender(props);
  const injectedBus = ctx.inject(SpecBusKey);
  const activeChapter = injectedBus?.activeChapter ?? props.activeChapter;
  const superHandle = ctx.superHandle as
    | { getHoveredIndex: () => number }
    | undefined;

  const stratumLegend = [
    "STRATUM 00 :: C++20 WASM SIMD128 & 112MB LINEAR ARENA  [64B V128]",
    "STRATUM 01 :: ZERO-COPY TYPEDARRAY SoA & REACTIVE SIGNALS [F32/U32]",
    "STRATUM 02 :: WEBGPU WGSL SDF (1 DRAW) & THREE.JS STAGE  [32B INST]",
    "STRATUM 03 :: CANVAS2D CAD + ZERO-REFLOW DOM & ELECTRON  [IPC/DOM]",
  ];

  ctx.onCanvasDraw((c, b) => {
    const pad = 16;
    const tick = 12;
    const hov = superHandle?.getHoveredIndex() ?? -1;

    c.strokeStyle = M.grey;
    c.lineWidth = hov >= 0 ? 2 : 1;

    c.beginPath();
    c.moveTo(b.x + pad, b.y + pad + tick);
    c.lineTo(b.x + pad, b.y + pad);
    c.lineTo(b.x + pad + tick, b.y + pad);

    c.moveTo(b.x + b.w - pad - tick, b.y + pad);
    c.lineTo(b.x + b.w - pad, b.y + pad);
    c.lineTo(b.x + b.w - pad, b.y + pad + tick);

    c.moveTo(b.x + pad, b.y + b.h - pad - tick);
    c.lineTo(b.x + pad, b.y + b.h - pad);
    c.lineTo(b.x + pad + tick, b.y + b.h - pad);

    c.moveTo(b.x + b.w - pad - tick, b.y + b.h - pad);
    c.lineTo(b.x + b.w - pad, b.y + b.h - pad);
    c.lineTo(b.x + b.w - pad, b.y + b.h - pad - tick);
    c.stroke();

    c.fillStyle = M.grey;
    c.font = `800 9px ${IridicTheme.fonts.mono}`;
    c.fillText(
      "ARCHITECTURAL TOPOLOGY :: 4-STRATUM ZERO-COPY BUS [DRAG ORBIT · CLICK STRATUM]",
      b.x + pad + 16,
      b.y + pad + 9
    );

    const activeSpec =
      CHAPTERS.find((ch) => ch.id === activeChapter.peek()) ?? CHAPTERS[0];
    let ly = b.y + b.h - pad - 58;
    for (let i = stratumLegend.length - 1; i >= 0; i--) {
      const active = i === activeSpec.layerIndex;
      if (active) {
        c.fillStyle = M.grey;
        c.fillRect(b.x + pad + 10, ly - 9, b.w - pad * 2 - 20, 13);
        c.fillStyle = M.black;
      } else {
        c.fillStyle = M.grey;
      }
      c.font = `${active ? 800 : 600} 9px ${IridicTheme.fonts.mono}`;
      c.fillText(`${active ? "▶" : " "} ${stratumLegend[i]}`, b.x + pad + 14, ly);
      ly += 15;
    }
  }, root, "over");

  return root;
}, "AnnotatedArchitectureStage3D");

/* ============================================================================
 * COMPONENT 3: ChapterInteractiveLab (Square Two-Color Kernel Sandbox)
 * ========================================================================== */
interface ChapterLabProps {
  activeChapter: Signal<ChapterId>;
  width: ReactiveProp<number>;
  height: ReactiveProp<number>;
  selectedBlock: Signal<number>;
  springK: Signal<number>;
  springC: Signal<number>;
  instanceCount: Signal<number>;
  signalCounter: Signal<number>;
  sysTelemetry: Signal<SystemTelemetry>;
}

const ChapterInteractiveLab = defineComponent<ChapterLabProps>((props, ctx) => {
  const HEADER_H = 22;
  const injectedBus = ctx.inject(SpecBusKey);
  const activeChapter = injectedBus?.activeChapter ?? props.activeChapter;
  let simdTargetHigh = false;
  let signalPulseTime = -10;
  let lastSignalCount = props.signalCounter.peek();

  const root = ctx.setRoot(
    ctx.canvas({
      width: props.width,
      height: props.height,
      bg: themeBg,
      borderColor: themeFg,
      borderWidth: 1,
      radius: 0,
      interactive: true,
      onPointerDown: (ev) => {
        const ch = activeChapter.peek();
        const b = root.getBounds();
        if (ch === "ARENA") {
          const relX = Math.max(
            0,
            Math.min(1, (ev.localX - 12) / Math.max(1, b.w - 24))
          );
          props.selectedBlock.set(Math.min(4, Math.floor(relX * 5)));
        } else if (ch === "SIMD") {
          simdTargetHigh = !simdTargetHigh;
        } else if (ch === "WEBGPU") {
          const cur = props.instanceCount.peek();
          props.instanceCount.set(cur >= 16384 ? 256 : cur * 4);
        } else if (ch === "SIGNALS") {
          props.signalCounter.update((n) => n + 1);
        }
        ev.stopPropagation();
      },
      draw: (c, b, t) => {
        const ch = activeChapter.peek();
        const curSig = props.signalCounter.peek();
        if (curSig !== lastSignalCount) {
          lastSignalCount = curSig;
          signalPulseTime = t;
        }

        c.fillStyle = M.grey;
        c.fillRect(b.x, b.y, b.w, HEADER_H);

        const bodyY = b.y + HEADER_H;
        const bodyH = Math.max(40, b.h - HEADER_H);

        c.strokeStyle = M.greyAlpha12;
        c.lineWidth = 1;
        for (let gx = 28; gx < b.w; gx += 28) {
          c.beginPath();
          c.moveTo(b.x + gx, bodyY);
          c.lineTo(b.x + gx, b.y + b.h);
          c.stroke();
        }

        c.fillStyle = M.black;
        c.font = `800 8px ${IridicTheme.fonts.mono}`;

        if (ch === "ARENA") {
          c.fillText(
            "LIVE LINEAR_ARENA MEMORY MAP :: CLICK SEGMENT TO INSPECT BYTE STRIDE",
            b.x + 10,
            b.y + 14
          );

          const segments = [
            { addr: "0x0000000", name: "ABI_HDR", bytes: "256 B", frac: 0.14 },
            { addr: "0x0000100", name: "POS_VEL", bytes: "8.0 MB", frac: 0.22 },
            { addr: "0x0800100", name: "SPRINGS", bytes: "8.0 MB", frac: 0.22 },
            { addr: "0x1000100", name: "SDF_MAT", bytes: "6.0 MB", frac: 0.20 },
            { addr: "0x1600100", name: "GPU_32B", bytes: "8.0 MB", frac: 0.22 },
          ];
          const sel = props.selectedBlock.peek();
          let curX = b.x + 12;
          const totalW = b.w - 24;
          const barY = bodyY + 12;
          const barH = Math.max(32, bodyH - 42);

          segments.forEach((seg, idx) => {
            const sw = Math.floor(totalW * seg.frac) - 4;
            const active = idx === sel;
            c.fillStyle = active ? M.grey : M.black;
            c.fillRect(curX, barY, sw, barH);
            c.strokeStyle = M.grey;
            c.lineWidth = active ? 2 : 1;
            c.strokeRect(curX, barY, sw, barH);

            c.fillStyle = active ? M.black : M.grey;
            c.font = `800 9px ${IridicTheme.fonts.mono}`;
            c.fillText(seg.name, curX + 6, barY + 15);
            c.font = `600 8px ${IridicTheme.fonts.mono}`;
            c.fillText(seg.bytes, curX + 6, barY + 28);
            curX += sw + 4;
          });

          const chosen = segments[sel] ?? segments[0];
          const { soa } = ctx;
          c.fillStyle = M.grey;
          c.font = `700 9px ${IridicTheme.fonts.mono}`;
          c.fillText(
            `INSPECT ${chosen.name} @ ${chosen.addr} :: NODE[0] pos=(${soa.posX[0].toFixed(1)}, ${soa.posY[0].toFixed(1)}) flags=0x${soa.flags[0].toString(16).toUpperCase()}`,
            b.x + 12,
            b.y + b.h - 9
          );
        } else if (ch === "SIMD") {
          const k = props.springK.peek();
          const damp = props.springC.peek();
          c.fillText(
            `LIVE WASM SIMD128 V128 SPRING BENCH (k=${k.toFixed(0)}, c=${damp.toFixed(1)}) :: CLICK TO FIRE IMPULSE`,
            b.x + 10,
            b.y + 14
          );

          const { soa } = ctx;
          const trackX0 = b.x + 20;
          const trackX1 = b.x + b.w - 20;
          const span = Math.max(40, trackX1 - trackX0);
          const stepY = Math.max(12, (bodyH - 28) / 6);

          for (let i = 0; i < 6; i++) {
            const id = simdNodeIds[i];
            const rowY = bodyY + 12 + i * stepY;
            const norm = Math.max(
              0,
              Math.min(1, (soa.posX[id] - b.x - 20) / span)
            );

            c.strokeStyle = M.greyAlpha25;
            c.beginPath();
            c.moveTo(trackX0, rowY);
            c.lineTo(trackX1, rowY);
            c.stroke();

            const px = trackX0 + norm * span;
            c.fillStyle = M.grey;
            c.fillRect(px - 4, rowY - 3, 8, 6);
            if (i >= 4) {
              c.fillStyle = M.black;
              c.fillRect(px - 2, rowY - 1, 4, 2);
            }
          }

          c.fillStyle = M.grey;
          c.font = `700 9px ${IridicTheme.fonts.mono}`;
          c.fillText(
            "LANE[0..3] INTEGRATED IN SINGLE 128-BIT REGISTER :: ZERO HEAP ALLOC",
            b.x + 12,
            b.y + b.h - 8
          );
        } else if (ch === "WEBGPU") {
          const count = props.instanceCount.peek();
          c.fillText(
            `WGSL ANALYTICAL SDF BENCH :: ${count.toLocaleString()} INSTANCES :: 1 DRAW CALL [CLICK TO SCALE]`,
            b.x + 10,
            b.y + 14
          );

          const cols = 32;
          const rows = 4;
          const cellW = (b.w - 24) / cols;
          const cellH = (bodyH - 28) / rows;
          const litCells = Math.max(
            4,
            Math.floor(cols * rows * Math.min(1, count / 16384))
          );

          for (let idx = 0; idx < cols * rows; idx++) {
            const col = idx % cols;
            const row = Math.floor(idx / cols);
            const rx = b.x + 12 + col * cellW + 1.5;
            const ry = bodyY + 8 + row * cellH + 1.5;
            const rw = Math.max(2, cellW - 3);
            const rh = Math.max(2, cellH - 3);
            const active = idx < litCells;

            c.fillStyle = active ? (idx % 8 === 0 ? M.grey : M.greyAlpha25) : M.black;
            c.fillRect(rx, ry, rw, rh);
            c.strokeStyle = active ? M.grey : M.greyAlpha25;
            c.lineWidth = 1;
            c.strokeRect(rx, ry, rw, rh);
          }

          c.fillStyle = M.grey;
          c.font = `700 9px ${IridicTheme.fonts.mono}`;
          c.fillText(
            `DMA BUFFER UPLOAD: ${((count * 32) / 1024).toFixed(1)} KB / FRAME :: C++ FRUSTUM COMPACTED`,
            b.x + 12,
            b.y + b.h - 8
          );
        } else if (ch === "SIGNALS") {
          const age = t - signalPulseTime;
          const prog = age >= 0 && age < 1.1 ? age / 1.1 : -1;

          c.fillText(
            `ZERO-VDOM REACTIVE GRAPH :: MUTATION #${curSig} [CLICK TO PROPAGATE SIGNAL]`,
            b.x + 10,
            b.y + 14
          );

          const nodes = [
            { label: "signal(v)", x: b.x + 56 },
            { label: "computed()", x: b.x + b.w * 0.37 },
            { label: "effect()", x: b.x + b.w * 0.65 },
            { label: "SoA[id]", x: b.x + b.w - 60 },
          ];
          const midY = bodyY + bodyH * 0.5;

          c.strokeStyle = M.grey;
          c.lineWidth = 1.5;
          c.beginPath();
          c.moveTo(nodes[0].x, midY);
          c.lineTo(nodes[3].x, midY);
          c.stroke();

          if (prog >= 0) {
            const px = nodes[0].x + prog * (nodes[3].x - nodes[0].x);
            c.fillStyle = M.grey;
            c.fillRect(px - 5, midY - 5, 10, 10);
          }

          nodes.forEach((n, idx) => {
            const hit = prog >= 0 && Math.abs(prog - idx / 3) < 0.22;
            c.fillStyle = hit ? M.grey : M.black;
            c.fillRect(n.x - 40, midY - 15, 80, 30);
            c.strokeStyle = M.grey;
            c.lineWidth = hit ? 2 : 1;
            c.strokeRect(n.x - 40, midY - 15, 80, 30);

            c.fillStyle = hit ? M.black : M.grey;
            c.font = `800 9px ${IridicTheme.fonts.mono}`;
            c.textAlign = "center";
            c.fillText(n.label, n.x, midY + 3);
            c.textAlign = "left";
          });
        } else if (ch === "DESKTOP") {
          const hw = props.sysTelemetry.peek();
          c.fillText(
            "ISOMORPHIC HOST CAPABILITY MATRIX :: ELECTRON IPC + BROWSER SANDBOX",
            b.x + 10,
            b.y + 14
          );

          const rows = [
            `ACTIVE RUNTIME :: ${hw.runtime.toUpperCase()} (${hw.platform} · ${hw.arch})`,
            `HOST SILICON   :: ${hw.cpuModel} (${hw.cpuCores} CORES)`,
            `HOST MEMORY    :: ${hw.freeMemoryMB} MB FREE / ${hw.totalMemoryMB} MB TOTAL`,
            `IPC CHANNELS   :: WINDOW_CTRL · FS_DIALOG · GLOBAL_HOTKEY · NOTIFY`,
          ];
          const rowGap = Math.max(15, (bodyH - 16) / 4);
          rows.forEach((line, i) => {
            c.fillStyle = M.grey;
            c.font = `${i === 0 ? 800 : 600} 9px ${IridicTheme.fonts.mono}`;
            c.fillText(line, b.x + 12, bodyY + 18 + i * rowGap);
          });
        } else {
          c.fillText(
            "4-PLANE FRAME TIMING TELEMETRY :: DETERMINISTIC ZERO-GC PIPELINE",
            b.x + 10,
            b.y + 14
          );

          const planes = [
            { name: "PLANE 0 :: WEBGPU WGSL SDF", lat: "0.18 ms", fill: 0.24 },
            { name: "PLANE 1 :: THREE.JS WEBGL 3D", lat: "0.42 ms", fill: 0.48 },
            { name: "PLANE 2 :: CANVAS2D CAD", lat: "0.21 ms", fill: 0.28 },
            { name: "PLANE 3 :: DOM TRANSLATE3D", lat: "0.03 ms", fill: 0.08 },
          ];
          const rowGap = Math.max(16, (bodyH - 14) / 4);
          planes.forEach((p, i) => {
            const py = bodyY + 10 + i * rowGap;
            const barMax = Math.max(40, b.w - 235);
            c.fillStyle = M.grey;
            c.font = `${i === 0 ? 800 : 600} 9px ${IridicTheme.fonts.mono}`;
            c.fillText(p.name, b.x + 12, py + 9);

            c.strokeStyle = M.greyAlpha45;
            c.strokeRect(b.x + 182, py + 1, barMax, 9);
            c.fillStyle = M.grey;
            c.fillRect(
              b.x + 182,
              py + 1,
              barMax * (p.fill + Math.sin(t * 3 + i) * 0.03),
              9
            );

            c.fillText(p.lat, b.x + b.w - 46, py + 9);
          });
        }
      },
    })
  );

  const simdNodeIds = ctx.spawnSoABatch(6, (i, id, soa) => {
    soa.offsetX[id] = 20;
    soa.offsetY[id] = 34 + i * 13;
    soa.width[id] = 2;
    soa.height[id] = 2;
    soa.cornerRadius[id] = 0;
    soa.rgba[id] = resolveColor(M.grey, 0.0);
    soa.flags[id] = NodeFlags.SPRING_ACTIVE;
  });

  ctx.onFrame(() => {
    const b = root.getBounds();
    if (b.w < 20) return;
    const { soa } = ctx;
    const k = props.springK.peek();
    const c = props.springC.peek();
    const span = Math.max(40, b.w - 40);

    for (let i = 0; i < 6; i++) {
      const id = simdNodeIds[i];
      const stagger = i * 14;
      const goal = simdTargetHigh
        ? b.x + 20 + span - stagger
        : b.x + 20 + stagger;
      soa.offsetX[id] = goal - b.x;
      soa.offsetY[id] = 34 + i * 13;
      soa.targetX[id] = goal;
      soa.targetY[id] = b.y + 34 + i * 13;
      soa.stiffness[id] = k;
      soa.damping[id] = c;
      soa.flags[id] |= NodeFlags.SPRING_ACTIVE;
    }
  });

  return root;
}, "ChapterInteractiveLab");

/* ============================================================================
 * ROOT MONOGRAPH COMPOSITION
 * ========================================================================== */
const MonographRoot = defineComponent<{
  app: IridicApp;
  sysTelemetry: Signal<SystemTelemetry>;
}>((props, ctx) => {
  const { app, sysTelemetry } = props;

  const activeChapter = ctx.signal<ChapterId>("PIPELINE");
  const explodeAmount = ctx.signal(1.0);
  const busSpeed = ctx.signal(1.0);
  const pulseTrigger = ctx.signal(0.0);

  const showWebGPU = ctx.signal(true);
  const showThree = ctx.signal(true);
  const showCanvas = ctx.signal(true);
  const showDom = ctx.signal(true);

  const selectedBlock = ctx.signal(1);
  const springK = ctx.signal(280);
  const springC = ctx.signal(16);
  const instanceCount = ctx.signal(1024);
  const signalCounter = ctx.signal(1);

  const leftPaneW = ctx.signal(Math.max(480, Math.floor((window.innerWidth - 36) * 0.47)));
  const workspaceH = ctx.signal(Math.max(600, window.innerHeight - 62));

  ctx.provide(SpecBusKey, { activeChapter, pulseTrigger });
  ctx.use(useBusPulseDecay, { pulse: pulseTrigger });

  ctx.effect(() => {
    document.body.style.background = M.black;
  });

  const currentSpec = ctx.computed(
    () => CHAPTERS.find((c) => c.id === activeChapter.value) ?? CHAPTERS[0]
  );

  const telemetryText = ctx.computed(
    () =>
      `${app.fps.value} FPS · ${app.stats.value.activeNodes} NODES · ${app.frameTimeMs.value}ms`
  );

  const PAD = 16;
  const innerW = ctx.computed(() => Math.max(380, leftPaneW.value - PAD * 2));
  const themeBtnW = 68;
  const exportBtnW = 92;
  const tabW = ctx.computed(() =>
    Math.max(32, Math.floor((innerW.value - exportBtnW - themeBtnW - 42) / 6))
  );
  const tabLastW = ctx.computed(() =>
    Math.max(32, innerW.value - exportBtnW - themeBtnW - 42 - tabW.value * 5)
  );
  const col4W = ctx.computed(() => Math.floor((innerW.value - 24) / 4));
  const col4LastW = ctx.computed(() => innerW.value - (col4W.value * 3 + 24));
  const slider1W = ctx.computed(() =>
    Math.max(60, Math.floor((innerW.value - 92 - 74 - 72 - 32) / 2))
  );
  const slider2W = ctx.computed(() =>
    Math.max(60, innerW.value - 92 - 74 - 72 - 32 - slider1W.value)
  );
  const labH = ctx.computed(() => Math.max(136, workspaceH.value - 505));

  const exportMarkdownSpec = async () => {
    const md = [
      "# IRIDIC // BARE-METAL ARCHITECTURE SPECIFICATION",
      "",
      ...CHAPTERS.flatMap((ch) => [
        `## ${ch.index}. ${ch.title} (${ch.code})`,
        `> ${ch.subtitle}`,
        "",
        ...ch.summary,
        "",
        "```cpp",
        ...ch.abiSnippet,
        "```",
        "",
      ]),
    ].join("\n");

    await iridicDesktop.saveFileDialog({
      title: "Export Iridic Bare-Metal Specification",
      defaultPath: "IRIDIC_ARCHITECTURE_SPEC.md",
      filters: [{ name: "Markdown Spec", extensions: ["md"] }],
      content: md,
    });
  };

  const titleBar = ctx.component(DesktopTitleBar, {
    title: "IRIDIC // ARCHITECTURE MONOGRAPH",
    subtitle: telemetryText,
  });

  const chapterTab = (ch: ChapterSpec, w: ReactiveProp<number>) =>
    ctx.component(SquareSpecButton, {
      label: () => (activeChapter.value === ch.id ? `[${ch.index}]` : ch.index),
      active: () => activeChapter.value === ch.id,
      kind: "tab",
      width: w,
      height: 28,
      onClick: () => {
        activeChapter.set(ch.id);
        pulseTrigger.set(0.9);
      },
    });

  const planeToggleBtn = (
    label: string,
    state: Signal<boolean>,
    w: ReactiveProp<number>
  ) =>
    ctx.component(SquareSpecButton, {
      label: () => `${state.value ? "[■]" : "[ ]"} ${label}`,
      active: () => state.value,
      kind: "toggle",
      width: w,
      height: 26,
      onClick: () => state.update((v) => !v),
    });

  const manualDeck = ctx.col(
    {
      width: leftPaneW,
      height: workspaceH,
      bg: themeBg,
      borderColor: themeFg,
      borderWidth: 1,
      radius: 0,
      gap: 10,
    },
    [
      ctx.row({ x: PAD, y: PAD, width: innerW, height: 28, gap: 6 }, [
        ...CHAPTERS.map((ch, i) => chapterTab(ch, i === 5 ? tabLastW : tabW)),
        ctx.component(SquareSpecButton, {
          label: () => (lightMode.value ? "DARK" : "LIGHT"),
          active: () => lightMode.value,
          kind: "toggle",
          width: themeBtnW,
          height: 28,
          onClick: () => lightMode.update((v) => !v),
        }),
        ctx.component(ActionSpecButton, {
          label: "EXPORT .MD",
          width: exportBtnW,
          onClick: () => void exportMarkdownSpec(),
        }),
      ]),

      ctx.divider({ x: PAD, width: innerW, color: themeFg }),

      ctx.row({ x: PAD, width: innerW, height: 24, gap: 10 }, [
        ctx.badge({
          text: ctx.computed(
            () => `SEC ${currentSpec.value.index} :: ${currentSpec.value.code}`
          ),
          accent: themeFg,
          textColor: themeBg,
          borderColor: themeFg,
          radius: 0,
          height: 22,
        }),
        ctx.heading({
          text: ctx.computed(() => currentSpec.value.title),
          size: 13,
          weight: 800,
          color: themeFg,
        }),
      ]),

      ctx.text({
        x: PAD,
        width: innerW,
        height: 16,
        text: ctx.computed(() => currentSpec.value.subtitle),
        color: themeFg,
        size: 9,
        weight: 700,
        mono: true,
      }),

      ctx.col(
        {
          x: PAD,
          width: innerW,
          height: 84,
          bg: themeBg,
          borderColor: themeFg,
          borderWidth: 1,
          radius: 0,
          gap: 2,
        },
        [0, 1, 2, 3].map((lineIdx) =>
          ctx.text({
            x: 12,
            y: lineIdx === 0 ? 7 : 0,
            width: computed(() => innerW.value - 24),
            height: 16,
            text: ctx.computed(() => currentSpec.value.summary[lineIdx] ?? ""),
            color: themeFg,
            size: 10,
            weight: 500,
            mono: true,
          })
        )
      ),

      ctx.row(
        { x: PAD, width: innerW, height: 50, gap: 8 },
        [0, 1, 2, 3].map((mIdx) => {
          const cellW = mIdx === 3 ? col4LastW : col4W;
          return ctx.col(
            {
              width: cellW,
              height: 50,
              bg: themeBg,
              borderColor: themeFg,
              borderWidth: 1,
              radius: 0,
              gap: 2,
            },
            [
              ctx.text({
                x: 8,
                y: 7,
                width: computed(() => cellW.value - 14),
                height: 13,
                text: ctx.computed(
                  () => currentSpec.value.metrics[mIdx]?.label ?? ""
                ),
                color: themeFg,
                size: 8,
                weight: 600,
                mono: true,
              }),
              ctx.text({
                x: 8,
                width: computed(() => cellW.value - 14),
                height: 18,
                text: ctx.computed(
                  () => currentSpec.value.metrics[mIdx]?.value ?? ""
                ),
                color: themeFg,
                size: 11,
                weight: 800,
                mono: true,
              }),
            ]
          );
        })
      ),

      ctx.col(
        {
          x: PAD,
          width: innerW,
          height: 124,
          bg: themeBg,
          borderColor: themeFg,
          borderWidth: 2,
          radius: 0,
          gap: 2,
        },
        [0, 1, 2, 3, 4, 5].map((codeIdx) =>
          ctx.text({
            x: 12,
            y: codeIdx === 0 ? 8 : 0,
            width: computed(() => innerW.value - 24),
            height: 16,
            text: ctx.computed(
              () => currentSpec.value.abiSnippet[codeIdx] ?? ""
            ),
            color: themeFg,
            size: 10,
            weight: codeIdx === 0 ? 800 : 500,
            mono: true,
          })
        )
      ),

      ctx.row({ x: PAD, width: innerW, height: 28, gap: 8 }, [
        ctx.text({
          y: 4,
          width: 92,
          height: 20,
          text: ctx.computed(() => `EXPLODE ${explodeAmount.value.toFixed(2)}x`),
          color: themeFg,
          size: 9,
          weight: 700,
          mono: true,
        }),
        ctx.slider({
          y: 2,
          value: explodeAmount,
          min: 0.25,
          max: 1.65,
          step: 0.05,
          width: slider1W as unknown as number,
          radius: 0,
          accent: themeFg,
          bg: themeBg,
        }),
        ctx.text({
          y: 4,
          width: 74,
          height: 20,
          text: ctx.computed(() => `BUS ${busSpeed.value.toFixed(1)}x`),
          color: themeFg,
          size: 9,
          weight: 700,
          mono: true,
        }),
        ctx.slider({
          y: 2,
          value: busSpeed,
          min: 0.0,
          max: 3.0,
          step: 0.1,
          width: slider2W as unknown as number,
          radius: 0,
          accent: themeFg,
          bg: themeBg,
        }),
        ctx.component(ActionSpecButton, {
          label: "PULSE",
          width: 72,
          onClick: () => pulseTrigger.set(1.0),
        }),
      ]),

      ctx.row({ x: PAD, width: innerW, height: 26, gap: 8 }, [
        planeToggleBtn("WEBGPU", showWebGPU, col4W),
        planeToggleBtn("THREE.JS", showThree, col4W),
        planeToggleBtn("CANVAS2D", showCanvas, col4W),
        planeToggleBtn("DOM PORTAL", showDom, col4LastW),
      ]),

      ctx.box({ x: PAD, width: innerW, height: labH, bg: M.clear, radius: 0 }, [
        ctx.component(ChapterInteractiveLab, {
          activeChapter,
          width: innerW,
          height: labH,
          selectedBlock,
          springK,
          springC,
          instanceCount,
          signalCounter,
          sysTelemetry,
        }),
      ]),
    ]
  );

  const stage3D = ctx.component(AnnotatedArchitectureStage3D, {
    activeChapter,
    pulseTrigger,
    explodeAmount,
    busSpeed,
    showWebGPU,
    showThree,
    showCanvas,
    showDom,
  });

  const workspace = ctx.splitPane(
    {
      anchor:
        AnchorFlags.LEFT |
        AnchorFlags.RIGHT |
        AnchorFlags.TOP |
        AnchorFlags.BOTTOM,
      x: 14,
      y: 48,
      ratio: signal(0.47),
      onPaneResize: (leftW, _rightW, h) => {
        leftPaneW.set(leftW);
        workspaceH.set(h);
      },
    },
    manualDeck,
    stage3D
  );

  return [titleBar, workspace];
}, "MonographRoot");

/* ============================================================================
 * MAIN ENTRYPOINT
 * ========================================================================== */
async function main(): Promise<void> {
  const app = await IridicApp.create({
    maxNodes: 262_144,
    backend: BackendMode.AUTO,
    seo: {
      title: "IRIDIC // Zero-VDOM 4-Plane WebGPU & WASM SIMD128 Architecture",
      description:
        "Deterministic 112 MB C++20 LinearArena, 4-wide WASM SIMD128 spring physics, and single-draw WGSL SDF UI runtime.",
      keywords: ["WebGPU UI", "WASM SIMD128", "Zero-VDOM", "Iridic"],
    },
  });

  const sysTelemetry = signal<SystemTelemetry>({
    runtime: iridicDesktop.isDesktop.peek() ? "electron" : "web",
    platform: "Detecting...",
    arch: "wasm32-simd128",
    cpuModel: "Detecting...",
    cpuCores: 0,
    totalMemoryMB: 0,
    freeMemoryMB: 0,
  });
  void iridicDesktop
    .getSystemTelemetry()
    .then((hw: SystemTelemetry) => sysTelemetry.set(hw));

  app.mount(() => MonographRoot({ app, sysTelemetry }));
}

main();