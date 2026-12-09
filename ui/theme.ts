import { packHexColor } from "../bridge/index.js";
import { signal } from "./signals.js";

export type FontRole = "sans" | "mono" | "display";

const sansFont = signal(
  'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
);
const monoFont = signal(
  '"JetBrains Mono", "Fira Code", ui-monospace, SFMono-Regular, Menlo, monospace'
);
const displayFont = signal(
  'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
);

export type ColorInput = number | string;

export interface SpringPreset {
  readonly stiffness: number;
  readonly damping: number;
}

export const Springs = {
  snappy: { stiffness: 380, damping: 25 },
  tactile: { stiffness: 290, damping: 21 },
  fluid: { stiffness: 175, damping: 18 },
  heavy: { stiffness: 120, damping: 22 },
} as const satisfies Record<string, SpringPreset>;

export const IridicTheme = {
  colors: {
    // Monochrome Hardware Palette (Black -> Grey -> Pure White)
    void: "#040405",
    obsidian: "#08090B",
    carbon: "#0E1013",
    graphite: "#14171C",
    slate: "#1D2128",
    steel: "#2C313A",
    pewter: "#6E7683",
    ash: "#98A1AE",
    silver: "#D4DAE3",
    alabaster: "#F2F4F8",
    pureWhite: "#FFFFFF",

    // Semantic Aliases
    surface0: "#08090B",
    surface1: "#0E1013",
    surface2: "#16191F",
    surfaceHover: "#1F232B",
    surfaceActive: "#292E38",
    glassPanel: "#0B0C0F",
    borderSubtle: "#1F232A",
    borderStrong: "#343A46",
    accentCyan: "#F2F4F8",
    accentCyanDim: "#98A1AE",
    accentViolet: "#B8C0CC",
    accentAmber: "#D4DAE3",
    accentEmerald: "#FFFFFF",
    accentCrimson: "#7E8694",
    textPrimary: "#F5F7FA",
    textSecondary: "#9AA2AF",
    textMuted: "#5E6572",
    textInverse: "#050506",
  },
  radii: {
    none: 0,
    xs: 3,
    sm: 6,
    md: 10,
    lg: 14,
    pill: 999,
  },
  fonts: {
    get sans() {
      return sansFont.value;
    },
    get mono() {
      return monoFont.value;
    },
    get display() {
      return displayFont.value;
    },
    signals: {
      sans: sansFont,
      mono: monoFont,
      display: displayFont,
    },
  },

  setFont(role: FontRole, family: string, fallback?: string): void {
    const quoted = family.includes(" ") && !family.startsWith('"')
      ? `"${family}"`
      : family;
    const stack =
      fallback ??
      (role === "mono"
        ? "ui-monospace, monospace"
        : "system-ui, sans-serif");
    const full = `${quoted}, ${stack}`;

    if (role === "mono") monoFont.set(full);
    else if (role === "display") displayFont.set(full);
    else sansFont.set(full);
  },
} as const;

export function resolveColor(input: ColorInput, alphaOverride?: number): number {
  if (typeof input === "number") {
    if (alphaOverride === undefined) return input >>> 0;
    const a = Math.max(0, Math.min(255, Math.round(alphaOverride * 255)));
    return ((input & 0x00ffffff) | (a << 24)) >>> 0;
  }
  return packHexColor(input, alphaOverride);
}