import * as THREE from "three";
import { NodeFlags } from "../bridge/index.js";
import { IridicDomLayer } from "./dom_layer.js";
import { CanvasPaintFn, IridicNode, NodeBounds } from "./node.js";
import { BoxProps, createBox, NodeSpawner } from "./primitives.js";
import { IridicTheme, resolveColor } from "./theme.js";
import { IridicThreeLayer } from "./three_layer.js";

export interface CanvasViewProps extends BoxProps {
  draw: CanvasPaintFn;
}

export function createCanvasView(
  spawner: NodeSpawner,
  props: CanvasViewProps
): IridicNode {
  const node = createBox(spawner, "canvas-view", {
    width: 320,
    height: 180,
    radius: IridicTheme.radii.md,
    bg: IridicTheme.colors.surface0,
    clip: true,
    ...props,
  });
  node.canvasPainter = props.draw;
  return node;
}

export interface ThreeSceneContext {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera | THREE.OrthographicCamera;
  readonly node: IridicNode;
}

export interface ThreeViewProps extends BoxProps {
  fov?: number;
  setup: (ctx: ThreeSceneContext) => void | (() => void);
  onFrame?: (
    ctx: ThreeSceneContext,
    dt: number,
    elapsed: number,
    bounds: NodeBounds
  ) => void;
}

export function createThreeView(
  spawner: NodeSpawner,
  threeLayer: IridicThreeLayer,
  props: ThreeViewProps
): IridicNode {
  const node = createBox(spawner, "three-view", {
    width: 480,
    height: 320,
    radius: IridicTheme.radii.md,
    bg: resolveColor("#070a0f", 0.72),
    glass: true,
    shadow: true,
    ...props,
  });

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(props.fov ?? 50, 16 / 9, 0.1, 1000);
  camera.position.set(0, 0, 5);

  const ctx: ThreeSceneContext = { scene, camera, node };
  const userDispose = props.setup(ctx);

  node.threeViewport = {
    id: node.id,
    onFrame: props.onFrame
      ? (dt, elapsed, bounds) => props.onFrame!(ctx, dt, elapsed, bounds)
      : undefined,
    dispose: () => {
      threeLayer.unregisterViewport(node.id);
      if (typeof userDispose === "function") userDispose();
    },
  };

  threeLayer.registerViewport(node, scene, camera);
  return node;
}

export interface DomPortalProps extends BoxProps {
  element: HTMLElement;
}

export function createDomPortal(
  spawner: NodeSpawner,
  domLayer: IridicDomLayer,
  props: DomPortalProps
): IridicNode {
  const node = createBox(spawner, "dom-portal", {
    width: 300,
    height: 120,
    bg: "#00000000",
    ...props,
  });

  node.domElement = props.element;
  domLayer.mountPortal(node, props.element);
  node.addDisposer(() => domLayer.unmountPortal(node.id));
  return node;
}

export interface ParticleFieldProps extends BoxProps {
  count: number;
  particleSize?: number;
  palette?: string[];
}

export interface ParticleFieldHandle {
  readonly container: IridicNode;
  readonly nodeIds: Uint32Array;
  scatter(centerX?: number, centerY?: number, radius?: number): void;
  formGrid(cols?: number, spacing?: number, offsetX?: number, offsetY?: number): void;
}

export function createParticleField(
  spawner: NodeSpawner,
  props: ParticleFieldProps
): ParticleFieldHandle {
  const size = props.particleSize ?? 5;
  const initW = typeof props.width === "number" ? props.width : 540;
  const initH = typeof props.height === "number" ? props.height : 250;
  const palette = props.palette ?? [
    IridicTheme.colors.accentCyan,
    IridicTheme.colors.accentViolet,
    IridicTheme.colors.accentEmerald,
  ];
  const packedColors = palette.map((c) => resolveColor(c, 0.92));

  const container = createBox(spawner, "particle-field", {
    width: initW,
    height: initH,
    bg: IridicTheme.colors.surface0,
    radius: IridicTheme.radii.md,
    clip: true,
    ...props,
  });

  const kernel = container.kernel;
  const nodeIds = new Uint32Array(props.count);
  let lastMode: "grid" | "scatter" = "grid";

  for (let i = 0; i < props.count; i++) {
    const px = Math.random() * Math.max(1, initW - size);
    const py = Math.random() * Math.max(1, initH - size);
    const id = kernel.spawnNode({
      parentId: container.id,
      x: px,
      y: py,
      width: size,
      height: size,
      radius: size * 0.5,
      rgba: packedColors[i % packedColors.length],
      flags: NodeFlags.VISIBLE,
    });
    nodeIds[i] = id;
  }

  const formGrid = (
    explicitCols?: number,
    explicitSpacing?: number,
    offsetX = 16,
    offsetY = 16
  ) => {
    lastMode = "grid";
    const { soa } = kernel;
    const baseX = soa.posX[container.id];
    const baseY = soa.posY[container.id];
    const cw = Math.max(64, soa.width[container.id] - offsetX * 2);
    const spacing = explicitSpacing ?? 9;
    const cols = explicitCols ?? Math.max(8, Math.floor(cw / spacing));

    for (let i = 0; i < nodeIds.length; i++) {
      const id = nodeIds[i];
      const c = i % cols;
      const r = Math.floor(i / cols);
      soa.targetX[id] = baseX + offsetX + c * spacing;
      soa.targetY[id] = baseY + offsetY + r * spacing;
      soa.stiffness[id] = 240;
      soa.damping[id] = 18;
      soa.flags[id] |= NodeFlags.SPRING_ACTIVE | NodeFlags.DIRTY;
    }
  };

  const scatter = (centerX?: number, centerY?: number, radius?: number) => {
    lastMode = "scatter";
    const { soa } = kernel;
    const baseX = soa.posX[container.id];
    const baseY = soa.posY[container.id];
    const cw = soa.width[container.id] || initW;
    const ch = soa.height[container.id] || initH;
    const cx = centerX ?? cw * 0.5;
    const cy = centerY ?? ch * 0.5;
    const maxR = radius ?? Math.min(cw, ch) * 0.44;

    for (let i = 0; i < nodeIds.length; i++) {
      const id = nodeIds[i];
      const angle = (i / nodeIds.length) * Math.PI * 2 + Math.random() * 0.5;
      const r = Math.sqrt(Math.random()) * maxR;
      soa.targetX[id] = baseX + cx + Math.cos(angle) * r;
      soa.targetY[id] = baseY + cy + Math.sin(angle) * r;
      soa.stiffness[id] = 190 + (i % 60);
      soa.damping[id] = 14;
      soa.flags[id] |= NodeFlags.SPRING_ACTIVE | NodeFlags.DIRTY;
    }
  };

  let lastBoxW = -1;
  let lastBoxH = -1;
  container.onAfterLayout = () => {
    const bw = kernel.soa.width[container.id];
    const bh = kernel.soa.height[container.id];
    if (bw !== lastBoxW || bh !== lastBoxH) {
      lastBoxW = bw;
      lastBoxH = bh;
      if (lastMode === "grid") formGrid();
      else scatter();
    }
  };

  return {
    container,
    nodeIds,
    scatter,
    formGrid,
  };
}