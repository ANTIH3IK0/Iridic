import * as THREE from "three";
import { IridicKernel } from "../bridge/index.js";
import { IridicNode } from "./node.js";
export interface ThreeViewportEntry {
    node: IridicNode;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera | THREE.OrthographicCamera;
    lastW: number;
    lastH: number;
}
export declare class IridicThreeLayer {
    readonly canvas: HTMLCanvasElement;
    private readonly renderer;
    private readonly entries;
    constructor(container: HTMLElement);
    registerViewport(node: IridicNode, scene: THREE.Scene, camera: THREE.PerspectiveCamera | THREE.OrthographicCamera): void;
    unregisterViewport(nodeId: number): void;
    render(kernel: IridicKernel, dtSeconds: number, elapsedSeconds: number): void;
    dispose(): void;
}
