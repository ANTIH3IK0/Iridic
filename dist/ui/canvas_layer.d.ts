import { IridicKernel } from "../bridge/index.js";
import { IridicNode } from "./node.js";
export declare class IridicCanvasLayer {
    readonly canvas: HTMLCanvasElement;
    private readonly ctx;
    constructor(container: HTMLElement);
    render(kernel: IridicKernel, roots: readonly IridicNode[], timeSeconds: number): void;
    dispose(): void;
}
