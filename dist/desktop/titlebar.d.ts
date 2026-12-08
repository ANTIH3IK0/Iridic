import { ReactiveProp } from "../ui/signals.js";
export interface DesktopTitleBarProps {
    title?: ReactiveProp<string>;
    subtitle?: ReactiveProp<string>;
}
export declare const DesktopTitleBar: import("../ui/component.js").ComponentDefinition<DesktopTitleBarProps, unknown>;
