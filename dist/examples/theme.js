import { signal, computed, ui, } from "../ui/index.js";
export const DARK_COLORS = {
    bg: "#000000",
    surface: "#000000",
    border: "#8d8d8d",
    text: "#8d8d8d",
    accent: "#8d8d8d",
};
export const LIGHT_COLORS = {
    bg: "#8d8d8d",
    surface: "#8d8d8d",
    border: "#000000",
    text: "#000000",
    accent: "#000000",
};
export function createExampleTheme(initial = "dark") {
    const mode = signal(initial);
    const colors = computed(() => mode.value === "dark" ? DARK_COLORS : LIGHT_COLORS);
    const toggle = (app) => {
        const next = mode.peek() === "dark" ? "light" : "dark";
        mode.set(next);
        const palette = next === "dark" ? DARK_COLORS : LIGHT_COLORS;
        app.setTheme(palette);
        app.setClearColor(palette.bg);
    };
    const themeButton = (app) => ui.button({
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
