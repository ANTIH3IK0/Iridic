import { IridicKernel } from "../bridge/index.js";
import { IridicNode } from "./node.js";
export declare class IridicInputRouter {
    private readonly kernel;
    private readonly container;
    private readonly eventTarget;
    private readonly registry;
    private hoveredNode;
    private capturedNode;
    private downNode;
    constructor(kernel: IridicKernel, container: HTMLElement, registry: Map<number, IridicNode>);
    private getViewportCoords;
    private isNodeTreeVisible;
    private hasHandlers;
    private isPointInsideNode;
    private hitTestNode;
    private dispatchPointer;
    private isNativeFormElement;
    private handlePointerDown;
    private handlePointerMove;
    private handlePointerUp;
    private handleWheel;
    dispose(): void;
}
