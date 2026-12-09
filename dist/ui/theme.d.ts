export type FontRole = "sans" | "mono" | "display";
export type ColorInput = number | string;
export interface SpringPreset {
    readonly stiffness: number;
    readonly damping: number;
}
export declare const Springs: {
    readonly snappy: {
        readonly stiffness: 380;
        readonly damping: 25;
    };
    readonly tactile: {
        readonly stiffness: 290;
        readonly damping: 21;
    };
    readonly fluid: {
        readonly stiffness: 175;
        readonly damping: 18;
    };
    readonly heavy: {
        readonly stiffness: 120;
        readonly damping: 22;
    };
};
export declare const IridicTheme: {
    readonly colors: {
        readonly void: "#040405";
        readonly obsidian: "#08090B";
        readonly carbon: "#0E1013";
        readonly graphite: "#14171C";
        readonly slate: "#1D2128";
        readonly steel: "#2C313A";
        readonly pewter: "#6E7683";
        readonly ash: "#98A1AE";
        readonly silver: "#D4DAE3";
        readonly alabaster: "#F2F4F8";
        readonly pureWhite: "#FFFFFF";
        readonly surface0: "#08090B";
        readonly surface1: "#0E1013";
        readonly surface2: "#16191F";
        readonly surfaceHover: "#1F232B";
        readonly surfaceActive: "#292E38";
        readonly glassPanel: "#0B0C0F";
        readonly borderSubtle: "#1F232A";
        readonly borderStrong: "#343A46";
        readonly accentCyan: "#F2F4F8";
        readonly accentCyanDim: "#98A1AE";
        readonly accentViolet: "#B8C0CC";
        readonly accentAmber: "#D4DAE3";
        readonly accentEmerald: "#FFFFFF";
        readonly accentCrimson: "#7E8694";
        readonly textPrimary: "#F5F7FA";
        readonly textSecondary: "#9AA2AF";
        readonly textMuted: "#5E6572";
        readonly textInverse: "#050506";
    };
    readonly radii: {
        readonly none: 0;
        readonly xs: 3;
        readonly sm: 6;
        readonly md: 10;
        readonly lg: 14;
        readonly pill: 999;
    };
    readonly fonts: {
        readonly sans: string;
        readonly mono: string;
        readonly display: string;
        readonly signals: {
            readonly sans: import("./signals.js").Signal<string>;
            readonly mono: import("./signals.js").Signal<string>;
            readonly display: import("./signals.js").Signal<string>;
        };
    };
    readonly setFont: (role: FontRole, family: string, fallback?: string) => void;
};
export declare function resolveColor(input: ColorInput, alphaOverride?: number): number;
