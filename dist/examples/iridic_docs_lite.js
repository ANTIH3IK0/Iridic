import { IridicApp, ui } from "../ui/app.js";
import { signal } from "../ui/signals.js";
const DOC_SECTIONS = [
    {
        id: "overview",
        badge: "01 // INTRO",
        title: "What is Iridic?",
        summary: "Iridic is a bare-metal web UI runtime combining GPU/Canvas rendering with natively highlightable, SEO-indexable DOM text. Build interfaces with direct TypeScript primitives instead of virtual-DOM diffing.",
        bullets: [
            "Zero Virtual DOM: UI nodes write directly into flat Structure-of-Arrays (SoA) memory buffers.",
            "Native Text Selection: Headings, paragraphs, and code blocks remain selectable, copyable (Ctrl+C), and searchable (Ctrl+F).",
            "Hybrid Compositing: Mix crisp 2D layouts, custom Canvas2D graphics, and optional 3D viewports in one tree.",
        ],
        codeTitle: "ARCHITECTURE // 4-PLANE COMPOSITOR",
        code: `// Plane 0: WebGPU / Retained SoA Surfaces
// Plane 1: Optional Three.js 3D Stage (disabled on lite pages)
// Plane 2: HiDPI Canvas2D Vector & Control Layer
// Plane 3: Native Form Inputs & Portals
// Plane 4: Selectable & SEO-Indexed Semantic Text Layer`,
        tip: "NOTE: Drag your cursor across any paragraph or code block on this page to highlight and copy text normally.",
    },
    {
        id: "quickstart",
        badge: "02 // SETUP",
        title: "Quick Start in 15 Lines",
        summary: "Boot an Iridic application with IridicApp.create(), configure optional SEO metadata, and mount a tree of ui.col(), ui.row(), ui.heading(), and ui.button() primitives.",
        bullets: [
            "Call IridicApp.create() once to initialize the layout kernel and compositing layers.",
            "Pass seo metadata (title, description, keywords) to populate document <head> tags automatically.",
            "Return a root IridicNode from app.mount(() => ...) to start the deterministic render loop.",
        ],
        codeTitle: "examples/hello_iridic.ts",
        code: `import { IridicApp, ui } from "../ui/app.js";
import { signal } from "../ui/signals.js";

const app = await IridicApp.create({
  clearColor: "#000000",
  seo: {
    title: "Hello Iridic",
    description: "Fast, highlightable web apps without Virtual DOM overhead.",
  },
});

const count = signal(0);

app.mount(() =>
  ui.col({ x: 24, y: 24, gap: 12 }, [
    ui.heading({ text: "Hello, Iridic", level: 1, color: "#d4d4d4" }),
    ui.text({ text: () => \`Clicked \${count.value} times\`, color: "#8d8d8d" }),
    ui.button({ label: "INCREMENT", onClick: () => count.update((n) => n + 1) }),
  ])
);`,
        tip: "NOTE: Functions passed to props like text: () => ... re-run only when referenced signals change.",
    },
    {
        id: "signals",
        badge: "03 // STATE",
        title: "Fine-Grained Reactive Signals",
        summary: "Iridic uses lightweight signals (signal, effect) so state updates target individual properties in O(1) time without re-evaluating your component tree.",
        bullets: [
            "signal(initial): Holds reactive state; read via .value and update via .set() or .update().",
            "Reactive Props: Pass () => expr to text, bg, width, or visible to bind directly to a signal.",
            "Zero Component Re-renders: Layout nodes stay mounted in memory while only changed values update.",
        ],
        codeTitle: "REACTIVE BINDING PATTERN",
        code: `const userName = signal("Developer");
const inverted = signal(false);

const greeting = ui.text({
  text: () => \`Welcome back, \${userName.value}!\`,
  color: () => (inverted.value ? "#000000" : "#8d8d8d"),
  size: 14,
});`,
        tip: "NOTE: Use .peek() inside canvas draw callbacks or event handlers when reading a signal without subscribing.",
    },
    {
        id: "layout",
        badge: "04 // LAYOUT",
        title: "Containers & Built-in Controls",
        summary: "Compose responsive interfaces using ui.row(), ui.col(), ui.box(), and ui.splitPane(), paired with built-in interactive controls that work out of the box.",
        bullets: [
            "ui.row({ gap }) & ui.col({ gap }): Automatic horizontal and vertical stacking with configurable spacing.",
            "ui.splitPane({ ratio }, left, right): Draggable two-column split layout with resize callbacks.",
            "Controls: ui.button(), ui.toggle(), ui.slider(), and ui.input() handle pointer & keyboard events cleanly.",
        ],
        codeTitle: "COMPOSITION EXAMPLE",
        code: `ui.row({ width: 420, height: 36, gap: 10 }, [
  ui.badge({ text: "READY", accent: "#8d8d8d", textColor: "#000000" }),
  ui.button({ label: "RUN TASK", width: 110, onClick: () => runTask() }),
  ui.toggle({ checked: isEnabled, label: "AUTO-SYNC" }),
]);`,
        tip: "NOTE: Set clip: true on any container box to clip overflowing children and enable smooth wheel scrolling.",
    },
    {
        id: "seo",
        badge: "05 // DOM & SEO",
        title: "Highlightable Text & Search Indexing",
        summary: "Unlike pure-canvas frameworks where text is trapped inside pixels, Iridic mirrors typography into a GPU-composited semantic HTML layer.",
        bullets: [
            "Semantic Tags: ui.heading() emits <h1>–<h4>, ui.text() emits <p> or <code>, and ui.badge() emits <span>.",
            "Zero Layout Thrash: Coordinates sync via translate3d() only when a node actually moves or resizes.",
            "Button Safety: Labels inside buttons automatically pass clicks through while standalone text stays selectable.",
        ],
        codeTitle: "SEO & SELECTION OPTIONS",
        code: `ui.heading({
  text: "API Reference",
  level: 2,
  seoTag: "h2",      // Semantic HTML tag
  selectable: true,  // Default: true for headings, text & badges
});`,
        tip: "NOTE: Press Ctrl+F (or Cmd+F) and search for 'translate3d' to test native browser find-in-page.",
    },
];
function estimateWrappedHeight(text, widthPx, fontSize) {
    const safeWidth = Math.max(180, widthPx);
    const avgCharW = fontSize * 0.56;
    const charsPerLine = Math.max(18, Math.floor(safeWidth / avgCharW));
    const rawLines = text.split("\n");
    let totalLines = 0;
    for (const line of rawLines) {
        totalLines += Math.max(1, Math.ceil(line.length / charsPerLine));
    }
    return totalLines * Math.ceil(fontSize * 1.48) + 6;
}
async function bootDocsLite() {
    const app = await IridicApp.create({
        clearColor: "#000000",
        seo: {
            title: "Iridic Docs (Lite) — Developer Introduction & Guide",
            description: "Lightweight, zero-3D developer documentation for Iridic UI: reactive signals, layouts, controls, and natively highlightable text.",
            keywords: ["Iridic", "UI framework", "TypeScript", "Signals", "WebGPU", "SEO"],
            selectionBg: "rgba(141, 141, 141, 0.38)",
            selectionColor: "#ffffff",
        },
    });
    const winW = signal(window.innerWidth);
    const winH = signal(window.innerHeight);
    window.addEventListener("resize", () => {
        winW.set(window.innerWidth);
        winH.set(window.innerHeight);
    });
    // Navigation & Scroll State
    const activeSectionIdx = signal(0);
    const scrollY = signal(0);
    const maxScrollY = signal(0);
    const copiedToast = signal(false);
    // Interactive Sandbox State (Right Pane)
    const demoCounter = signal(3);
    const demoProgress = signal(0.65);
    const demoInvertedCard = signal(false);
    const demoTagline = signal("BUILD FAST UIS WITH ZERO VDOM");
    const selectSection = (idx) => {
        activeSectionIdx.set(idx);
        scrollY.set(0);
        app.markSeoDirty();
    };
    const copyActiveCode = async () => {
        const sec = DOC_SECTIONS[activeSectionIdx.peek()];
        try {
            await navigator.clipboard.writeText(sec.code);
            copiedToast.set(true);
            window.setTimeout(() => copiedToast.set(false), 1600);
        }
        catch {
            // Clipboard fallback
        }
    };
    // Top Header Bar (Explicit non-overlapping widths & pure #000000 / #8d8d8d brand styling)
    const topBar = ui.box({
        x: 14,
        y: 10,
        width: () => winW.value - 28,
        height: 36,
        bg: "#000000",
        borderColor: "#8d8d8d",
        borderWidth: 1,
        radius: 0,
        seoTag: "header",
    }, [
        ui.badge({
            x: 10,
            y: 7,
            width: 96,
            height: 22,
            text: "IRIDIC DOCS",
            accent: "#8d8d8d",
            textColor: "#000000",
            radius: 0,
        }),
        ui.heading({
            x: 118,
            y: 6,
            width: 340,
            height: 24,
            text: "DEVELOPER GUIDE & INTRO (2D LITE)",
            level: 1,
            size: 12,
            mono: true,
            color: "#d4d4d4",
        }),
        ui.text({
            x: () => Math.max(468, winW.value - 360),
            y: 9,
            width: 320,
            height: 18,
            text: "ZERO-3D // HIGHLIGHTABLE DOM // SIGNALS",
            size: 10,
            mono: true,
            align: "right",
            color: "#8d8d8d",
        }),
    ]);
    // Chapter Tab Bar
    const chapterBar = ui.row({
        x: 14,
        y: 54,
        width: () => winW.value - 28,
        height: 30,
        gap: 8,
        seoTag: "nav",
    }, DOC_SECTIONS.map((sec, idx) => ui.button({
        width: 132,
        height: 28,
        label: sec.badge,
        bg: () => (activeSectionIdx.value === idx ? "#8d8d8d" : "#000000"),
        borderColor: "#8d8d8d",
        color: () => (activeSectionIdx.value === idx ? "#000000" : "#8d8d8d"),
        radius: 0,
        onClick: () => selectSection(idx),
    })));
    // Left Pane: Scrollable, Highlightable Documentation Reader
    const leftPaneWidth = () => Math.max(360, Math.floor((winW.value - 36) * 0.62));
    const paneHeight = () => Math.max(360, winH.value - 104);
    const buildDocContentNodes = (sec, contentW) => {
        const innerW = Math.max(260, contentW - 44);
        const summaryH = estimateWrappedHeight(sec.summary, innerW, 13);
        const codeLines = sec.code.split("\n").length;
        const codeBoxH = codeLines * 20 + 24;
        const tipH = estimateWrappedHeight(sec.tip, innerW - 24, 12);
        const nodes = [
            ui.badge({
                x: 22,
                width: 112,
                height: 20,
                text: sec.badge,
                accent: "#8d8d8d",
                textColor: "#000000",
                radius: 0,
            }),
            ui.heading({
                x: 22,
                text: sec.title,
                level: 2,
                size: 19,
                height: 26,
                color: "#e5e5e5",
            }),
            ui.text({
                x: 22,
                text: sec.summary,
                width: innerW,
                height: summaryH,
                size: 13,
                color: "#b8b8b8",
                wrap: true,
            }),
            ui.divider({ x: 22, width: innerW, color: "#333333" }),
            ui.heading({
                x: 22,
                text: "KEY HIGHLIGHTS",
                level: 3,
                size: 11,
                mono: true,
                height: 18,
                color: "#8d8d8d",
            }),
        ];
        for (const bullet of sec.bullets) {
            const bText = `•  ${bullet}`;
            nodes.push(ui.text({
                x: 24,
                text: bText,
                width: innerW - 6,
                height: estimateWrappedHeight(bText, innerW - 6, 12.5),
                size: 12.5,
                color: "#a8a8a8",
                wrap: true,
            }));
        }
        // Code Card Header + Copy Button
        nodes.push(ui.row({ x: 22, width: innerW, height: 28, gap: 10 }, [
            ui.text({
                y: 5,
                width: innerW - 118,
                text: sec.codeTitle,
                size: 10.5,
                mono: true,
                color: "#8d8d8d",
            }),
            ui.button({
                width: 108,
                height: 26,
                label: () => (copiedToast.value ? "COPIED" : "COPY SNIPPET"),
                bg: () => (copiedToast.value ? "#8d8d8d" : "#000000"),
                borderColor: "#8d8d8d",
                color: () => (copiedToast.value ? "#000000" : "#8d8d8d"),
                radius: 0,
                onClick: copyActiveCode,
            }),
        ]));
        // Code Block Surface + Highlightable Monospace Code
        nodes.push(ui.box({
            x: 22,
            width: innerW,
            height: codeBoxH,
            bg: "#000000",
            borderColor: "#8d8d8d",
            borderWidth: 1,
            radius: 0,
        }, [
            ui.text({
                x: 14,
                y: 12,
                width: innerW - 28,
                height: codeBoxH - 20,
                text: sec.code,
                size: 11.5,
                mono: true,
                color: "#d4d4d4",
                wrap: true,
                seoTag: "pre",
            }),
        ]));
        // Callout Tip Box
        nodes.push(ui.box({
            x: 22,
            width: innerW,
            height: tipH + 18,
            bg: "#000000",
            borderColor: "#404040",
            borderWidth: 1,
            radius: 0,
        }, [
            ui.text({
                x: 12,
                y: 9,
                width: innerW - 24,
                height: tipH,
                text: sec.tip,
                size: 11.5,
                mono: true,
                color: "#8d8d8d",
                wrap: true,
            }),
        ]));
        // Prev / Next Chapter Footer Buttons
        nodes.push(ui.row({ x: 22, width: innerW, height: 34, gap: 10 }, [
            ui.button({
                width: 124,
                height: 28,
                label: "<- PREV TOPIC",
                bg: "#000000",
                borderColor: "#8d8d8d",
                color: "#8d8d8d",
                radius: 0,
                onClick: () => selectSection((activeSectionIdx.peek() - 1 + DOC_SECTIONS.length) % DOC_SECTIONS.length),
            }),
            ui.button({
                width: 124,
                height: 28,
                label: "NEXT TOPIC ->",
                bg: "#8d8d8d",
                borderColor: "#8d8d8d",
                color: "#000000",
                radius: 0,
                onClick: () => selectSection((activeSectionIdx.peek() + 1) % DOC_SECTIONS.length),
            }),
        ]));
        return nodes;
    };
    const sectionContainers = DOC_SECTIONS.map((sec, idx) => {
        const col = ui.col({
            x: 0,
            y: () => 18 - scrollY.value,
            width: leftPaneWidth,
            gap: 14,
            visible: () => activeSectionIdx.value === idx,
            seoTag: "article",
        }, buildDocContentNodes(sec, Math.max(480, Math.floor((window.innerWidth - 36) * 0.62))));
        col.onAfterLayout = () => {
            if (activeSectionIdx.peek() !== idx)
                return;
            let totalH = 36;
            for (const child of col.children) {
                totalH += child.getBounds().h + 14;
            }
            const maxS = Math.max(0, totalH - paneHeight());
            if (Math.abs(maxScrollY.peek() - maxS) > 1) {
                maxScrollY.set(maxS);
            }
        };
        return col;
    });
    const leftDocPane = ui.box({
        width: leftPaneWidth,
        height: paneHeight,
        bg: "#000000",
        borderColor: "#8d8d8d",
        borderWidth: 1,
        radius: 0,
        clip: true,
        onWheel: (ev) => {
            scrollY.update((s) => Math.max(0, Math.min(maxScrollY.peek(), s + ev.deltaY * 0.7)));
        },
    }, sectionContainers);
    // Right Pane: Interactive Live Playground (Pure #000000 & #8d8d8d Brand Style)
    const rightPaneWidth = () => Math.max(280, winW.value - 36 - leftPaneWidth());
    const rightSandboxPane = ui.box({
        width: rightPaneWidth,
        height: paneHeight,
        bg: "#000000",
        borderColor: "#8d8d8d",
        borderWidth: 1,
        radius: 0,
        clip: true,
        seoTag: "aside",
    }, [
        ui.col({ x: 18, y: 18, width: () => rightPaneWidth() - 36, gap: 12 }, [
            ui.row({ width: () => rightPaneWidth() - 36, height: 22, gap: 10 }, [
                ui.badge({
                    width: 98,
                    height: 20,
                    text: "LIVE SANDBOX",
                    accent: "#8d8d8d",
                    textColor: "#000000",
                    radius: 0,
                }),
                ui.text({
                    y: 2,
                    width: () => Math.max(120, rightPaneWidth() - 144),
                    text: "SIGNAL PLAYGROUND",
                    size: 11,
                    weight: 700,
                    mono: true,
                    color: "#d4d4d4",
                }),
            ]),
            ui.text({
                width: () => rightPaneWidth() - 36,
                height: 36,
                text: "Test reactive signals, inputs, sliders, and toggles in real time with zero 3D GPU overhead.",
                size: 12,
                color: "#8d8d8d",
                wrap: true,
            }),
            ui.divider({ width: () => rightPaneWidth() - 36, color: "#333333" }),
            // Live Preview Card bound to signals
            ui.box({
                width: () => rightPaneWidth() - 36,
                height: 110,
                bg: () => (demoInvertedCard.value ? "#8d8d8d" : "#000000"),
                borderColor: "#8d8d8d",
                borderWidth: 1,
                radius: 0,
            }, [
                ui.badge({
                    x: 12,
                    y: 12,
                    width: 86,
                    height: 20,
                    text: () => `COUNT: ${demoCounter.value}`,
                    accent: () => (demoInvertedCard.value ? "#000000" : "#8d8d8d"),
                    textColor: () => (demoInvertedCard.value ? "#8d8d8d" : "#000000"),
                    radius: 0,
                }),
                ui.heading({
                    x: 12,
                    y: 42,
                    width: () => rightPaneWidth() - 60,
                    height: 22,
                    text: () => demoTagline.value || "TYPE BELOW TO UPDATE...",
                    size: 13,
                    mono: true,
                    color: () => (demoInvertedCard.value ? "#000000" : "#e5e5e5"),
                }),
                ui.text({
                    x: 12,
                    y: 72,
                    width: () => rightPaneWidth() - 60,
                    height: 20,
                    text: () => `PROGRESS: ${Math.round(demoProgress.value * 100)}% // MODE: ${demoInvertedCard.value ? "INVERTED" : "OBSIDIAN"}`,
                    size: 10.5,
                    mono: true,
                    color: () => (demoInvertedCard.value ? "#000000" : "#8d8d8d"),
                }),
            ]),
            // Counter Buttons
            ui.row({ width: () => rightPaneWidth() - 36, height: 30, gap: 8 }, [
                ui.button({
                    width: 84,
                    height: 28,
                    label: "-1",
                    bg: "#000000",
                    borderColor: "#8d8d8d",
                    color: "#8d8d8d",
                    radius: 0,
                    onClick: () => demoCounter.update((c) => c - 1),
                }),
                ui.button({
                    width: 84,
                    height: 28,
                    label: "+1",
                    bg: "#000000",
                    borderColor: "#8d8d8d",
                    color: "#8d8d8d",
                    radius: 0,
                    onClick: () => demoCounter.update((c) => c + 1),
                }),
                ui.button({
                    width: 84,
                    height: 28,
                    label: "RESET",
                    bg: "#000000",
                    borderColor: "#8d8d8d",
                    color: "#8d8d8d",
                    radius: 0,
                    onClick: () => demoCounter.set(0),
                }),
            ]),
            // Live Text Input
            ui.text({
                text: "LIVE CARD HEADLINE:",
                size: 10.5,
                mono: true,
                color: "#8d8d8d",
            }),
            ui.input({
                value: demoTagline,
                width: () => rightPaneWidth() - 36,
                height: 30,
                bg: "#000000",
                borderColor: "#8d8d8d",
                color: "#d4d4d4",
                radius: 0,
                placeholder: "ENTER HEADLINE...",
            }),
            // Slider Control
            ui.text({
                text: () => `COMPLETION RATIO (${Math.round(demoProgress.value * 100)}%):`,
                size: 10.5,
                mono: true,
                color: "#8d8d8d",
            }),
            ui.slider({
                value: demoProgress,
                min: 0,
                max: 1,
                step: 0.01,
                width: () => rightPaneWidth() - 36,
                height: 24,
                accent: "#8d8d8d",
            }),
            // Toggle Control
            ui.toggle({
                checked: demoInvertedCard,
                label: "INVERT PREVIEW CONTRAST",
                width: () => rightPaneWidth() - 36,
                height: 28,
                accent: "#8d8d8d",
            }),
            ui.divider({ width: () => rightPaneWidth() - 36, color: "#333333" }),
            // Runtime Performance Telemetry
            ui.text({
                text: () => `RUNTIME: ${app.fps.value} FPS (${app.frameTimeMs.value} ms) // ${app.stats.value.backend}`,
                size: 10.5,
                mono: true,
                color: "#8d8d8d",
                seoPriority: "live",
            }),
        ]),
    ]);
    // Main Split Workspace
    const workspace = ui.splitPane({
        x: 14,
        y: 92,
        ratio: signal(0.62),
        minRatio: 0.45,
        maxRatio: 0.78,
    }, leftDocPane, rightSandboxPane);
    app.mount(() => [topBar, chapterBar, workspace]);
}
bootDocsLite().catch(console.error);
