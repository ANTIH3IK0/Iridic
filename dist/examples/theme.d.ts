import { IridicApp, IridicTheme } from "../ui/index.js";
export type ExampleMode = "light" | "dark";
export type ExampleThemeColors = typeof IridicTheme.colors;
export declare const DARK_COLORS: ExampleThemeColors;
export declare const LIGHT_COLORS: ExampleThemeColors;
export declare function createExampleTheme(initial?: ExampleMode): {
    mode: import("../ui/signals.js").Signal<ExampleMode>;
    colors: import("../ui/signals.js").ReadonlySignal<import("../ui/app.js").IridicThemeColors>;
    toggle: (app: IridicApp) => void;
    themeButton: (app: IridicApp) => import("../ui/node.js").IridicNode;
};
