import { IridicApp, ui, signal, computed, effect, } from "../ui/index.js";
import { createExampleTheme, DARK_COLORS } from "./theme.js";
const DOC_SECTIONS = [
    {
        id: "compositor",
        tag: "CORE",
        title: "01. 4-Plane Zero-VDOM Compositor",
        summary: "Iridic eliminates virtual DOM diffing by compositing four synchronized planes: Plane 0 (WebGPU / Retained SoA), Plane 1 (Three.js Scissored 3D Stage), Plane 2 (HiDPI Canvas2D CAD Overlay), and Plane 3/4 (Zero-Reflow DOM Portals & Selectable SEO Text).",
        code: "const app = await IridicApp.create({ maxNodes: 65536, clearColor: '#000000' });",
    },
    {
        id: "soa-kernel",
        tag: "MEMORY",
        title: "02. C++20 Structure-of-Arrays (SoA) Kernel",
        summary: "Every UI node is an integer index into contiguous TypedArrays (posX, posY, targetX, targetY, velX, velY, width, height, rgba, flags). Cache-aligned 128-byte lanes allow linear SIMD sweeps with zero pointer chasing.",
        code: "kernel.soa.flags[node.id] |= NodeFlags.VISIBLE | NodeFlags.SPRING_ACTIVE;",
    },
    {
        id: "signals",
        tag: "REACTIVITY",
        title: "03. Fine-Grained Reactive Signals",
        summary: "Signals and computed derivations subscribe directly to SoA node properties and Canvas2D painters. Mutating a signal updates only the target typed-array slot in O(1) time without re-running component factories.",
        code: "const count = signal(1);\nconst doubled = computed(() => count.value * 2);",
    },
    {
        id: "simd-springs",
        tag: "PHYSICS",
        title: "04. 4-Wide WASM SIMD128 Spring Integrator",
        summary: "Layout targets solved by the C++20 O(N) DAG pass feed a 4-wide SIMD128 damped harmonic oscillator, animating thousands of sharp-edged panels and nodes simultaneously at 120-240Hz.",
        code: "kernel.stepFrame(dt, viewportWidth, viewportHeight);",
    },
    {
        id: "seo-plane",
        tag: "DOM / SEO",
        title: "05. Selectable Semantic Text Overlay",
        summary: "ui.text(), ui.heading(), and ui.badge() project aligned transparent-background HTML tags (<h1..h4>, <p>, <code>) onto Plane 4 so users can highlight, copy, and index GPU-rendered interfaces natively.",
        code: "ui.heading({ level: 1, text: 'SELECTABLE GPU TEXT', selectable: true });",
    },
    {
        id: "theming",
        tag: "TOKENS",
        title: "06. Polarity-Reversible Monochrome Tokens",
        summary: "IridicTheme exposes runtime color tokens (#000000 and #8d8d8d) with sharp 0px geometry. Calling app.setTheme() and app.setClearColor() flips dark and light polarity instantaneously.",
        code: "app.setTheme({ bg: '#000000', surface: '#000000', border: '#8d8d8d', text: '#8d8d8d', accent: '#8d8d8d' });",
    },
];
export async function mountIridicDocsLite() {
    const theme = createExampleTheme("dark");
    const { colors } = theme;
    const app = await IridicApp.create({
        maxNodes: 16384,
        clearColor: DARK_COLORS.bg,
        theme: DARK_COLORS,
        seo: {
            title: "Iridic Docs Lite — Interactive Architecture & API Guide",
            description: "Searchable documentation with selectable GPU typography and live signal/spring sandboxes.",
            selectionBg: "rgba(141, 141, 141, 0.35)",
            selectionColor: "#000000",
        },
    });
    const searchQuery = signal("");
    const activeSectionIdx = signal(0);
    const scrollY = signal(0);
    const seoCharCount = signal(0);
    // Interactive Sandbox Signals
    const sandboxCount = signal(4);
    const sandboxComputed = computed(() => `COUNT = ${sandboxCount.value} | SIMD LANES = ${Math.ceil(sandboxCount.value / 4)} | BYTES = ${sandboxCount.value * 128} B`);
    const sandboxSpringFreq = signal(12);
    let impulsePhase = 1.0;
    const navW = signal(290);
    const bodyW = signal(680);
    const paneH = signal(560);
    const filteredSections = computed(() => {
        const q = searchQuery.value.trim().toLowerCase();
        if (!q)
            return DOC_SECTIONS;
        return DOC_SECTIONS.filter((s) => s.title.toLowerCase().includes(q) ||
            s.tag.toLowerCase().includes(q) ||
            s.summary.toLowerCase().includes(q) ||
            s.code.toLowerCase().includes(q));
    });
    const refreshSeoStats = () => {
        seoCharCount.set(app.getSeoText().length);
    };
    app.mount(() => {
        const header = ui.box({
            x: 14,
            y: 12,
            width: Math.max(680, window.innerWidth - 28),
            height: 36,
            radius: 0,
            anchor: 1 /* AnchorFlags.LEFT */ | 2 /* AnchorFlags.RIGHT */ | 4 /* AnchorFlags.TOP */,
            bg: () => colors.value.surface,
            borderColor: () => colors.value.border,
            borderWidth: 1,
        }, [
            ui.row({ x: 10, y: 6, gap: 10 }, [
                ui.badge({
                    radius: 0,
                    text: "DOCS // 03",
                    accent: () => colors.value.accent,
                    textColor: () => colors.value.bg,
                }),
                ui.heading({
                    level: 1,
                    size: 13,
                    mono: true,
                    text: "IRIDIC FRAMEWORK REFERENCE & INTERACTIVE SANDBOX",
                    color: () => colors.value.text,
                }),
                ui.text({
                    size: 10,
                    mono: true,
                    seoPriority: "live",
                    text: () => `CHAPTER ${activeSectionIdx.value + 1}/${DOC_SECTIONS.length} | INDEXED SEO CHARS: ${seoCharCount.value}`,
                    color: () => colors.value.text,
                }),
                theme.themeButton(app),
            ]),
        ]);
        const searchInput = ui.input({
            width: () => Math.max(150, navW.value - 84),
            height: 26,
            radius: 0,
            value: searchQuery,
            placeholder: "Filter docs...",
            bg: () => colors.value.surface,
            color: () => colors.value.text,
            borderColor: () => colors.value.border,
        });
        effect(() => {
            const c = colors.value;
            if (searchInput.domElement instanceof HTMLInputElement) {
                searchInput.domElement.style.backgroundColor = c.surface;
                searchInput.domElement.style.color = c.text;
                searchInput.domElement.style.borderColor = c.border;
            }
        });
        const cardStride = 186;
        const maxScroll = 860;
        const selectChapter = (idx) => {
            const clamped = Math.max(0, Math.min(DOC_SECTIONS.length - 1, idx));
            activeSectionIdx.set(clamped);
            scrollY.set(-clamped * cardStride);
            setTimeout(refreshSeoStats, 30);
        };
        const navButtons = DOC_SECTIONS.map((sec, idx) => ui.button({
            width: () => Math.max(200, navW.value - 24),
            height: 28,
            radius: 0,
            label: () => {
                const matches = filteredSections.value.some((m) => m.id === sec.id);
                return matches ? sec.title : `[FILTERED] ${sec.title}`;
            },
            bg: () => activeSectionIdx.value === idx
                ? colors.value.accent
                : colors.value.surface,
            color: () => activeSectionIdx.value === idx
                ? colors.value.bg
                : colors.value.text,
            borderColor: () => colors.value.border,
            onClick: () => selectChapter(idx),
        }));
        const sidebar = ui.box({
            seoTag: "nav",
            radius: 0,
            bg: () => colors.value.surface,
            borderColor: () => colors.value.border,
            borderWidth: 1,
        }, [
            ui.col({ x: 12, y: 12, gap: 8 }, [
                ui.heading({
                    level: 2,
                    size: 11,
                    mono: true,
                    text: "SEARCH & CHAPTER INDEX",
                    color: () => colors.value.text,
                }),
                ui.row({ gap: 6 }, [
                    searchInput,
                    ui.button({
                        width: 54,
                        height: 26,
                        radius: 0,
                        label: "CLEAR",
                        bg: () => colors.value.surface,
                        color: () => colors.value.text,
                        borderColor: () => colors.value.border,
                        onClick: () => {
                            searchQuery.set("");
                            selectChapter(0);
                        },
                    }),
                ]),
                ui.divider({
                    width: () => Math.max(200, navW.value - 24),
                    color: () => colors.value.border,
                }),
                ...navButtons,
                ui.divider({
                    width: () => Math.max(200, navW.value - 24),
                    color: () => colors.value.border,
                }),
                ui.row({ gap: 6 }, [
                    ui.button({
                        width: () => Math.max(96, Math.floor((navW.value - 30) * 0.5)),
                        height: 26,
                        radius: 0,
                        label: "< PREV",
                        bg: () => colors.value.surface,
                        color: () => colors.value.text,
                        borderColor: () => colors.value.border,
                        onClick: () => selectChapter(activeSectionIdx.peek() - 1),
                    }),
                    ui.button({
                        width: () => Math.max(96, Math.floor((navW.value - 30) * 0.5)),
                        height: 26,
                        radius: 0,
                        label: "NEXT >",
                        bg: () => colors.value.accent,
                        color: () => colors.value.bg,
                        borderColor: () => colors.value.border,
                        onClick: () => selectChapter(activeSectionIdx.peek() + 1),
                    }),
                ]),
                ui.text({
                    size: 10,
                    mono: true,
                    wrap: true,
                    width: () => Math.max(200, navW.value - 24),
                    text: "TIP: Highlight any text in the right-hand reader to copy directly from Plane 4.",
                    color: () => colors.value.text,
                }),
            ]),
        ]);
        const articleCards = DOC_SECTIONS.map((sec, idx) => ui.box({
            seoTag: "article",
            width: () => Math.max(280, bodyW.value - 42),
            height: 174,
            radius: 0,
            bg: () => colors.value.surface,
            borderColor: () => colors.value.border,
            borderWidth: 1,
        }, [
            ui.col({ x: 14, y: 12, gap: 8 }, [
                ui.row({ gap: 8 }, [
                    ui.badge({
                        radius: 0,
                        text: sec.tag,
                        accent: () => activeSectionIdx.value === idx
                            ? colors.value.accent
                            : colors.value.surface,
                        borderColor: () => colors.value.border,
                        textColor: () => activeSectionIdx.value === idx
                            ? colors.value.bg
                            : colors.value.text,
                    }),
                    ui.heading({
                        level: 2,
                        size: 13,
                        mono: true,
                        selectable: true,
                        text: sec.title,
                        color: () => colors.value.text,
                    }),
                ]),
                ui.text({
                    size: 11,
                    wrap: true,
                    selectable: true,
                    width: () => Math.max(250, bodyW.value - 70),
                    text: sec.summary,
                    color: () => colors.value.text,
                }),
                ui.box({
                    width: () => Math.max(250, bodyW.value - 70),
                    height: 38,
                    radius: 0,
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
                        width: () => Math.max(230, bodyW.value - 86),
                        text: sec.code,
                        color: () => colors.value.text,
                    }),
                ]),
            ]),
        ]));
        // Embedded Live Interactive Playground inside the Reader
        const liveSandboxCard = ui.box({
            width: () => Math.max(280, bodyW.value - 42),
            height: 196,
            radius: 0,
            bg: () => colors.value.surface,
            borderColor: () => colors.value.border,
            borderWidth: 1,
        }, [
            ui.col({ x: 14, y: 12, gap: 8 }, [
                ui.row({ gap: 8 }, [
                    ui.badge({
                        radius: 0,
                        text: "LIVE SANDBOX",
                        accent: () => colors.value.accent,
                        textColor: () => colors.value.bg,
                    }),
                    ui.heading({
                        level: 3,
                        size: 12,
                        mono: true,
                        text: "INTERACTIVE SIGNAL & SIMD128 HARMONIC TESTER",
                        color: () => colors.value.text,
                    }),
                ]),
                ui.row({ gap: 8 }, [
                    ui.button({
                        width: 34,
                        height: 24,
                        radius: 0,
                        label: "-1",
                        bg: () => colors.value.surface,
                        color: () => colors.value.text,
                        borderColor: () => colors.value.border,
                        onClick: () => sandboxCount.update((n) => Math.max(1, n - 1)),
                    }),
                    ui.button({
                        width: 34,
                        height: 24,
                        radius: 0,
                        label: "+1",
                        bg: () => colors.value.surface,
                        color: () => colors.value.text,
                        borderColor: () => colors.value.border,
                        onClick: () => sandboxCount.update((n) => n + 1),
                    }),
                    ui.button({
                        width: 44,
                        height: 24,
                        radius: 0,
                        label: "+16",
                        bg: () => colors.value.surface,
                        color: () => colors.value.text,
                        borderColor: () => colors.value.border,
                        onClick: () => sandboxCount.update((n) => n + 16),
                    }),
                    ui.button({
                        width: 56,
                        height: 24,
                        radius: 0,
                        label: "RESET",
                        bg: () => colors.value.surface,
                        color: () => colors.value.text,
                        borderColor: () => colors.value.border,
                        onClick: () => sandboxCount.set(4),
                    }),
                    ui.text({
                        size: 10,
                        weight: 700,
                        mono: true,
                        text: sandboxComputed,
                        color: () => colors.value.text,
                    }),
                ]),
                ui.row({ gap: 10 }, [
                    ui.button({
                        width: 118,
                        height: 24,
                        radius: 0,
                        label: "TRIGGER IMPULSE",
                        bg: () => colors.value.accent,
                        color: () => colors.value.bg,
                        borderColor: () => colors.value.border,
                        onClick: () => {
                            impulsePhase = 1.0;
                        },
                    }),
                    ui.text({
                        size: 10,
                        mono: true,
                        width: 96,
                        text: () => `OMEGA: ${sandboxSpringFreq.value.toFixed(0)} rad/s`,
                        color: () => colors.value.text,
                    }),
                    ui.slider({
                        width: 130,
                        height: 20,
                        min: 4,
                        max: 28,
                        step: 1,
                        value: sandboxSpringFreq,
                        accent: () => colors.value.accent,
                    }),
                ]),
                ui.canvas({
                    width: () => Math.max(250, bodyW.value - 70),
                    height: 58,
                    radius: 0,
                    borderColor: () => colors.value.border,
                    borderWidth: 1,
                    draw: (ctx, b, t) => {
                        const ink = colors.value.text;
                        const freq = sandboxSpringFreq.peek();
                        impulsePhase = Math.max(0.08, impulsePhase * 0.985);
                        ctx.save();
                        ctx.strokeStyle = ink;
                        ctx.globalAlpha = 0.25;
                        ctx.beginPath();
                        ctx.moveTo(b.x, b.y + b.h * 0.5);
                        ctx.lineTo(b.x + b.w, b.y + b.h * 0.5);
                        ctx.stroke();
                        ctx.globalAlpha = 1;
                        ctx.lineWidth = 1.5;
                        ctx.beginPath();
                        for (let px = 0; px <= b.w; px += 3) {
                            const u = px / Math.max(1, b.w);
                            const env = Math.exp(-u * 2.8) * impulsePhase;
                            const y = b.y +
                                b.h * 0.5 -
                                Math.cos(u * freq - t * 6) * env * (b.h * 0.42);
                            if (px === 0)
                                ctx.moveTo(b.x + px, y);
                            else
                                ctx.lineTo(b.x + px, y);
                        }
                        ctx.stroke();
                        ctx.restore();
                    },
                }),
            ]),
        ]);
        const scrollbarTrack = ui.canvas({
            x: () => Math.max(20, bodyW.value - 14),
            y: 12,
            width: 6,
            height: () => Math.max(120, paneH.value - 24),
            radius: 0,
            draw: (ctx, b) => {
                const ink = colors.value.text;
                ctx.save();
                ctx.strokeStyle = ink;
                ctx.lineWidth = 1;
                ctx.strokeRect(b.x, b.y, b.w, b.h);
                const progress = Math.min(1, Math.max(0, -scrollY.peek() / maxScroll));
                const thumbH = Math.max(28, b.h * 0.24);
                const thumbY = b.y + progress * (b.h - thumbH);
                ctx.fillStyle = ink;
                ctx.fillRect(b.x, thumbY, b.w, thumbH);
                ctx.restore();
            },
        });
        const readerViewport = ui.box({
            clip: true,
            interactive: true,
            radius: 0,
            bg: () => colors.value.surface,
            borderColor: () => colors.value.border,
            borderWidth: 1,
            onWheel: (ev) => {
                scrollY.update((y) => {
                    const next = Math.max(-maxScroll, Math.min(0, y - ev.deltaY * 0.65));
                    const approxIdx = Math.min(DOC_SECTIONS.length - 1, Math.max(0, Math.round(-next / cardStride)));
                    if (approxIdx !== activeSectionIdx.peek()) {
                        activeSectionIdx.set(approxIdx);
                    }
                    return next;
                });
            },
        }, [
            ui.col({
                x: 16,
                y: () => 16 + scrollY.value,
                gap: 12,
            }, [...articleCards, liveSandboxCard]),
            scrollbarTrack,
        ]);
        const workspace = ui.splitPane({
            x: 14,
            y: 56,
            ratio: signal(0.3),
            onPaneResize: (w1, w2, h) => {
                navW.set(w1);
                bodyW.set(w2);
                paneH.set(h);
            },
        }, sidebar, readerViewport);
        setTimeout(refreshSeoStats, 60);
        return [header, workspace];
    });
    return app;
}
if (typeof window !== "undefined") {
    mountIridicDocsLite();
}
