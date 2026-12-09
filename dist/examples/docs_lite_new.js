import { IridicApp, ui, signal, } from "../ui/index.js";
import { createExampleTheme, LIGHT_COLORS } from "./theme.js";
const DOC_SECTIONS = [
    {
        id: "architecture",
        title: "01. 4-Plane Zero-VDOM Compositor",
        summary: "Iridic separates rendering into four synchronized planes: Plane 0 (WebGPU / Retained SoA), Plane 1 (Three.js Scissored 3D Stage), Plane 2 (HiDPI Canvas2D Vector Overlay), and Plane 3/4 (Zero-Reflow DOM Portals & Selectable SEO Text).",
        code: "const app = await IridicApp.create({ clearColor: '#8d8d8d', theme: LIGHT_COLORS });",
    },
    {
        id: "signals",
        title: "02. Fine-Grained Reactive Signals",
        summary: "Signals write directly into C++20 Structure-of-Arrays typed buffers without virtual DOM reconciliation, component tree re-execution, or garbage collection spikes.",
        code: "const count = signal(0);\nconst label = computed(() => `COUNT: ${count.value}`);",
    },
    {
        id: "seo-plane",
        title: "03. Native Text Selection & Semantic SEO",
        summary: "Every ui.text() and ui.heading() projects an aligned transparent-background semantic HTML element (<h1..h4>, <p>, <code>) so users can highlight, copy, and index GPU-rendered interfaces natively.",
        code: "ui.heading({ level: 1, text: 'SELECTABLE GPU TYPOGRAPHY', selectable: true });",
    },
    {
        id: "theming",
        title: "04. Polarity-Reversible Monochrome Tokens",
        summary: "Light Mode pairs #8d8d8d matte surfaces with #000000 ink, borders, and wireframes. Dark Mode reverses both values cleanly via app.setTheme() and app.setClearColor().",
        code: "app.setTheme({ bg: '#8d8d8d', surface: '#8d8d8d', border: '#000000', text: '#000000', accent: '#000000' });",
    },
];
export async function mountIridicDocsLite() {
    const theme = createExampleTheme("light");
    const { colors } = theme;
    const app = await IridicApp.create({
        maxNodes: 16384,
        clearColor: LIGHT_COLORS.bg,
        theme: LIGHT_COLORS,
        seo: {
            title: "Iridic Docs Lite — Architecture & API Guide",
            description: "Selectable GPU typography and 4-plane compositor documentation.",
            selectionBg: "rgba(0, 0, 0, 0.25)",
            selectionColor: "#8d8d8d",
        },
    });
    const activeSection = signal(0);
    const scrollY = signal(0);
    const navW = signal(260);
    const bodyW = signal(680);
    app.mount(() => {
        const header = ui.box({
            x: 14,
            y: 12,
            width: Math.max(640, window.innerWidth - 28),
            height: 36,
            anchor: 1 /* AnchorFlags.LEFT */ | 2 /* AnchorFlags.RIGHT */ | 4 /* AnchorFlags.TOP */,
            bg: () => colors.value.surface,
            borderColor: () => colors.value.border,
            borderWidth: 1,
        }, [
            ui.row({ x: 10, y: 6, gap: 10 }, [
                ui.badge({
                    text: "DOCS // 03",
                    accent: () => colors.value.accent,
                    textColor: () => colors.value.bg,
                }),
                ui.heading({
                    level: 1,
                    size: 13,
                    mono: true,
                    text: "IRIDIC FRAMEWORK DOCUMENTATION (SELECTABLE SEO PLANE)",
                    color: () => colors.value.text,
                }),
                theme.themeButton(app),
            ]),
        ]);
        const navButtons = DOC_SECTIONS.map((sec, idx) => ui.button({
            width: () => Math.max(180, navW.value - 24),
            height: 30,
            label: sec.title,
            bg: () => activeSection.value === idx ? colors.value.accent : colors.value.surface,
            color: () => activeSection.value === idx ? colors.value.bg : colors.value.text,
            borderColor: () => colors.value.border,
            onClick: () => {
                activeSection.set(idx);
                scrollY.set(-idx * 135);
            },
        }));
        const sidebar = ui.box({
            seoTag: "nav",
            bg: () => colors.value.surface,
            borderColor: () => colors.value.border,
            borderWidth: 1,
        }, [
            ui.col({ x: 12, y: 12, gap: 8 }, [
                ui.heading({
                    level: 2,
                    size: 11,
                    mono: true,
                    text: "CONTENTS",
                    color: () => colors.value.text,
                }),
                ui.divider({
                    width: () => Math.max(180, navW.value - 24),
                    color: () => colors.value.border,
                }),
                ...navButtons,
            ]),
        ]);
        const articleCards = DOC_SECTIONS.map((sec) => ui.box({
            seoTag: "article",
            width: () => Math.max(260, bodyW.value - 32),
            height: 148,
            bg: () => colors.value.surface,
            borderColor: () => colors.value.border,
            borderWidth: 1,
        }, [
            ui.col({ x: 14, y: 12, gap: 8 }, [
                ui.heading({
                    level: 2,
                    size: 14,
                    mono: true,
                    selectable: true,
                    text: sec.title,
                    color: () => colors.value.text,
                }),
                ui.text({
                    size: 12,
                    wrap: true,
                    selectable: true,
                    width: () => Math.max(230, bodyW.value - 60),
                    text: sec.summary,
                    color: () => colors.value.text,
                }),
                ui.box({
                    width: () => Math.max(230, bodyW.value - 60),
                    height: 36,
                    bg: () => colors.value.surface,
                    borderColor: () => colors.value.border,
                    borderWidth: 1,
                }, [
                    ui.text({
                        x: 8,
                        y: 6,
                        size: 10,
                        mono: true,
                        wrap: true,
                        selectable: true,
                        width: () => Math.max(210, bodyW.value - 76),
                        text: sec.code,
                        color: () => colors.value.text,
                    }),
                ]),
            ]),
        ]));
        const readerViewport = ui.box({
            clip: true,
            interactive: true,
            bg: () => colors.value.surface,
            borderColor: () => colors.value.border,
            borderWidth: 1,
            onWheel: (ev) => {
                scrollY.update((y) => Math.max(-280, Math.min(0, y - ev.deltaY * 0.5)));
            },
        }, [
            ui.col({
                x: 16,
                y: () => 16 + scrollY.value,
                gap: 12,
            }, articleCards),
        ]);
        const workspace = ui.splitPane({
            x: 14,
            y: 56,
            ratio: signal(0.28),
            onPaneResize: (w1, w2) => {
                navW.set(w1);
                bodyW.set(w2);
            },
        }, sidebar, readerViewport);
        return [header, workspace];
    });
    return app;
}
if (typeof window !== "undefined") {
    mountIridicDocsLite();
}
