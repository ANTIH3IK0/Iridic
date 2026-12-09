import {
  signal,
  computed,
  ui,
  IridicApp,
  IridicTheme,
} from "../ui/index.js";

export type ExampleMode = "light" | "dark";
export type ExampleThemeColors = typeof IridicTheme.colors;

export const DARK_COLORS: ExampleThemeColors = {
  bg: "#000000",
  surface: "#000000",
  border: "#8d8d8d",
  text: "#8d8d8d",
  accent: "#8d8d8d",
};

export const LIGHT_COLORS: ExampleThemeColors = {
  bg: "#8d8d8d",
  surface: "#8d8d8d",
  border: "#000000",
  text: "#000000",
  accent: "#000000",
};

export function createExampleTheme(initial: ExampleMode = "dark") {
  const mode = signal<ExampleMode>(initial);
  const colors = computed(() =>
    mode.value === "dark" ? DARK_COLORS : LIGHT_COLORS
  );

  const toggle = (app: IridicApp) => {
    const next: ExampleMode = mode.peek() === "dark" ? "light" : "dark";
    mode.set(next);
    const palette = next === "dark" ? DARK_COLORS : LIGHT_COLORS;
    app.setTheme(palette);
    app.setClearColor(palette.bg);
  };

  const themeButton = (app: IridicApp) =>
    ui.button({
      width: 112,
      height: 24,
      radius: 0,
      label: () => (mode.value === "dark" ? "MODE: DARK" : "MODE: LIGHT"),
      bg: () => colors.value.surface,
      color: () => colors.value.text,
      borderColor: () => colors.value.border,
      onClick: () => toggle(app),
    });

  return { mode, colors, toggle, themeButton };
}