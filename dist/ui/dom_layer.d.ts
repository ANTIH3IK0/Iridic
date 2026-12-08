import { IridicKernel } from "../bridge/index.js";
import { IridicNode } from "./node.js";
export declare class IridicDomLayer {
    readonly host: HTMLDivElement;
    private readonly portals;
    private readonly textNodes;
    constructor(container: HTMLElement);
    mountPortal(node: IridicNode, el: HTMLElement): void;
    unmountPortal(nodeId: number): void;
    sync(kernel: IridicKernel, roots?: readonly IridicNode[]): void;
    dispose(): void;
}
