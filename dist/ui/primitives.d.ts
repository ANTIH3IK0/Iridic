import { AnchorFlags, NodeFlags } from "../bridge/index.js";
import { IridicNode, IridicPointerEvent, IridicWheelEvent } from "./node.js";
import { ReactiveProp } from "./signals.js";
import { ColorInput, SpringPreset } from "./theme.js";
export interface BoxProps {
    x?: ReactiveProp<number>;
    y?: ReactiveProp<number>;
    width?: ReactiveProp<number>;
    height?: ReactiveProp<number>;
    anchor?: AnchorFlags | number;
    gap?: ReactiveProp<number>;
    bg?: ReactiveProp<ColorInput>;
    alpha?: number;
    borderColor?: ReactiveProp<string>;
    borderWidth?: number;
    radius?: ReactiveProp<number>;
    blur?: ReactiveProp<number>;
    glass?: boolean;
    shadow?: boolean;
    interactive?: boolean;
    visible?: ReactiveProp<boolean>;
    clip?: boolean;
    spring?: SpringPreset;
    onClick?: (ev: IridicPointerEvent) => void;
    onPointerEnter?: (ev: IridicPointerEvent) => void;
    onPointerLeave?: (ev: IridicPointerEvent) => void;
    onPointerDown?: (ev: IridicPointerEvent) => void;
    onPointerMove?: (ev: IridicPointerEvent) => void;
    onPointerUp?: (ev: IridicPointerEvent) => void;
    onWheel?: (ev: IridicWheelEvent) => void;
}
export type ChildList = (IridicNode | null | undefined | false)[];
export interface NodeSpawner {
    createRawNode(tag: string, params: {
        anchor?: AnchorFlags | number;
        x?: number;
        y?: number;
        width: number;
        height: number;
        radius?: number;
        blur?: number;
        rgba: number;
        flags?: NodeFlags | number;
    }): IridicNode;
}
export declare function createBox(spawner: NodeSpawner, tag: string, props?: BoxProps, children?: ChildList): IridicNode;
export declare function createRow(spawner: NodeSpawner, props?: BoxProps, children?: ChildList): IridicNode;
export declare function createCol(spawner: NodeSpawner, props?: BoxProps, children?: ChildList): IridicNode;
export declare function createStack(spawner: NodeSpawner, props?: BoxProps, children?: ChildList): IridicNode;
export interface ScrollBoxProps extends BoxProps {
    contentHeight?: ReactiveProp<number>;
    scrollSpeed?: number;
}
export declare function createScrollBox(spawner: NodeSpawner, props?: ScrollBoxProps, children?: ChildList): IridicNode;
export interface TextProps extends Omit<BoxProps, "bg"> {
    text: ReactiveProp<string>;
    color?: ReactiveProp<string>;
    size?: number;
    weight?: number;
    mono?: boolean;
    align?: "left" | "center" | "right";
    paddingX?: number;
    paddingY?: number;
}
export declare function createText(spawner: NodeSpawner, props: TextProps): IridicNode;
export declare function createHeading(spawner: NodeSpawner, props: TextProps): IridicNode;
export interface BadgeProps extends BoxProps {
    text: ReactiveProp<string>;
    accent?: ReactiveProp<ColorInput>;
    textColor?: string;
}
export declare function createBadge(spawner: NodeSpawner, props: BadgeProps): IridicNode;
export interface DividerProps extends BoxProps {
    color?: ReactiveProp<ColorInput>;
}
export declare function createDivider(spawner: NodeSpawner, props?: DividerProps): IridicNode;
