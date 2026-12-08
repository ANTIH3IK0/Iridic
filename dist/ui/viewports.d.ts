import * as THREE from "three";
import { IridicDomLayer } from "./dom_layer.js";
import { CanvasPaintFn, IridicNode, NodeBounds } from "./node.js";
import { BoxProps, NodeSpawner } from "./primitives.js";
import { IridicThreeLayer } from "./three_layer.js";
export interface CanvasViewProps extends BoxProps {
    draw: CanvasPaintFn;
}
export declare function createCanvasView(spawner: NodeSpawner, props: CanvasViewProps): IridicNode;
export interface ThreeSceneContext {
    readonly scene: THREE.Scene;
    readonly camera: THREE.PerspectiveCamera | THREE.OrthographicCamera;
    readonly node: IridicNode;
}
export interface ThreeViewProps extends BoxProps {
    fov?: number;
    setup: (ctx: ThreeSceneContext) => void | (() => void);
    onFrame?: (ctx: ThreeSceneContext, dt: number, elapsed: number, bounds: NodeBounds) => void;
}
export declare function createThreeView(spawner: NodeSpawner, threeLayer: IridicThreeLayer, props: ThreeViewProps): IridicNode;
export interface DomPortalProps extends BoxProps {
    element: HTMLElement;
}
export declare function createDomPortal(spawner: NodeSpawner, domLayer: IridicDomLayer, props: DomPortalProps): IridicNode;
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
export declare function createParticleField(spawner: NodeSpawner, props: ParticleFieldProps): ParticleFieldHandle;
