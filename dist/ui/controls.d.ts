import { IridicDomLayer } from "./dom_layer.js";
import { IridicNode } from "./node.js";
import { BoxProps, ChildList, NodeSpawner } from "./primitives.js";
import { ReactiveProp, Signal } from "./signals.js";
import { ColorInput } from "./theme.js";
export interface ButtonProps extends BoxProps {
    label: ReactiveProp<string>;
    variant?: "primary" | "ghost" | "danger" | "stark";
    disabled?: ReactiveProp<boolean>;
}
export declare function createButton(spawner: NodeSpawner, props: ButtonProps): IridicNode;
export interface ToggleProps extends BoxProps {
    checked: Signal<boolean>;
    label?: ReactiveProp<string>;
    accent?: ColorInput;
}
export declare function createToggle(spawner: NodeSpawner, props: ToggleProps): IridicNode;
export interface SliderProps extends BoxProps {
    value: Signal<number>;
    min?: number;
    max?: number;
    step?: number;
    width?: number;
    accent?: ColorInput;
}
export declare function createSlider(spawner: NodeSpawner, props: SliderProps): IridicNode;
export interface ProgressProps extends BoxProps {
    value: ReactiveProp<number>;
    accent?: ColorInput;
}
export declare function createProgress(spawner: NodeSpawner, props: ProgressProps): IridicNode;
export interface InputProps extends BoxProps {
    value: Signal<string>;
    placeholder?: string;
    password?: boolean;
}
export declare function createInput(spawner: NodeSpawner, domLayer: IridicDomLayer, props: InputProps): IridicNode;
export interface ModalProps {
    open: Signal<boolean>;
    width?: number;
    height?: number;
    closeOnBackdrop?: boolean;
}
export declare function createModal(spawner: NodeSpawner, props: ModalProps, children?: ChildList): IridicNode;
export interface SplitPaneProps extends BoxProps {
    ratio?: Signal<number>;
    minRatio?: number;
    maxRatio?: number;
    onPaneResize?: (leftWidth: number, rightWidth: number, height: number) => void;
}
export declare function createSplitPane(spawner: NodeSpawner, props: SplitPaneProps, leftPane: IridicNode, rightPane: IridicNode): IridicNode;
