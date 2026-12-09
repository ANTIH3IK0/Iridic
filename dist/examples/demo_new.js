import { IridicApp, ui, signal, computed, effect, IridicTheme, } from "../ui/index.js";
import { createExampleTheme, LIGHT_COLORS } from "./theme.js";
export async function mountDemoApp() {
    const theme = createExampleTheme("light");
    const { colors } = theme;
    const app = await IridicApp.create({
        maxNodes: 32768,
        clearColor: LIGHT_COLORS.bg,
        theme: LIGHT_COLORS,
        seo: {
            title: "Iridic — Interactive Retained-Mode Workbench",
            description: "Zero-VDOM primitives, signals, split panes, and modals in Light and Dark modes.",
            selectionBg: "rgba(0, 0, 0, 0.25)",
            selectionColor: "#8d8d8d",
        },
    });
    const nodeLabel = signal("NODE_ALPHA_01");
    const springStiffness = signal(0.72);
    const gridOverlay = signal(true);
    const modalOpen = signal(false);
    const clickCount = signal(0);
    const leftW = signal(340);
    const rightW = signal(600);
    const paneH = signal(540);
    const statusText = computed(() => `FPS ${app.fps.value} | STIFFNESS ${springStiffness.value.toFixed(2)} | ACTIONS ${clickCount.value}`);
    app.mount(() => {
        const topBar = ui.box({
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
                    text: "DEMO // 02",
                    accent: () => colors.value.accent,
                    textColor: () => colors.value.bg,
                }),
                ui.heading({
                    level: 1,
                    size: 13,
                    mono: true,
                    text: "IRIDIC RETAINED-MODE UI WORKBENCH",
                    color: () => colors.value.text,
                }),
                ui.text({
                    size: 10,
                    mono: true,
                    seoPriority: "live",
                    text: statusText,
                    color: () => colors.value.text,
                }),
                theme.themeButton(app),
            ]),
        ]);
        const nameInput = ui.input({
            width: () => Math.max(180, leftW.value - 24),
            height: 28,
            value: nodeLabel,
            placeholder: "Entity identifier...",
            bg: () => colors.value.surface,
            color: () => colors.value.text,
            borderColor: () => colors.value.border,
        });
        // Keep native DOM <input> colors synced when toggling Light/Dark mode
        effect(() => {
            const c = colors.value;
            if (nameInput.domElement instanceof HTMLInputElement) {
                nameInput.domElement.style.backgroundColor = c.surface;
                nameInput.domElement.style.color = c.text;
                nameInput.domElement.style.borderColor = c.border;
            }
        });
        const inspectorPane = ui.box({
            bg: () => colors.value.surface,
            borderColor: () => colors.value.border,
            borderWidth: 1,
        }, [
            ui.col({ x: 12, y: 12, gap: 10 }, [
                ui.heading({
                    level: 2,
                    size: 12,
                    mono: true,
                    text: "INSPECTOR & REACTIVE CONTROLS",
                    color: () => colors.value.text,
                }),
                ui.divider({
                    width: () => Math.max(180, leftW.value - 24),
                    color: () => colors.value.border,
                }),
                ui.text({
                    size: 10,
                    mono: true,
                    text: "ENTITY IDENTIFIER",
                    color: () => colors.value.text,
                }),
                nameInput,
                ui.text({
                    size: 10,
                    mono: true,
                    text: () => `SPRING STIFFNESS: ${springStiffness.value.toFixed(2)}`,
                    color: () => colors.value.text,
                }),
                ui.slider({
                    width: () => Math.max(180, leftW.value - 24),
                    min: 0.1,
                    max: 1.0,
                    value: springStiffness,
                    accent: () => colors.value.accent,
                }),
                ui.toggle({
                    checked: gridOverlay,
                    label: "CAD RETICLE GRID",
                    accent: () => colors.value.accent,
                }),
                ui.row({ gap: 8 }, [
                    ui.button({
                        width: 112,
                        height: 28,
                        label: "PULSE NODE",
                        bg: () => colors.value.surface,
                        color: () => colors.value.text,
                        borderColor: () => colors.value.border,
                        onClick: () => clickCount.update((n) => n + 1),
                    }),
                    ui.button({
                        width: 112,
                        height: 28,
                        label: "OPEN MODAL",
                        bg: () => colors.value.accent,
                        color: () => colors.value.bg,
                        borderColor: () => colors.value.border,
                        onClick: () => modalOpen.set(true),
                    }),
                ]),
                ui.divider({
                    width: () => Math.max(180, leftW.value - 24),
                    color: () => colors.value.border,
                }),
                ui.text({
                    size: 11,
                    wrap: true,
                    width: () => Math.max(180, leftW.value - 24),
                    text: "All widgets bind directly to fine-grained signals without virtual DOM diffing. Drag the center divider to resize panes at 120Hz+.",
                    color: () => colors.value.text,
                }),
            ]),
        ]);
        const stagePane = ui.box({
            bg: () => colors.value.surface,
            borderColor: () => colors.value.border,
            borderWidth: 1,
        }, [
            ui.canvas({
                x: 12,
                y: 12,
                width: () => Math.max(220, rightW.value - 24),
                height: () => Math.max(220, paneH.value - 24),
                borderColor: () => colors.value.border,
                borderWidth: 1,
                draw: (ctx, b, t) => {
                    const ink = colors.value.text;
                    ctx.save();
                    if (gridOverlay.peek()) {
                        ctx.strokeStyle = ink;
                        ctx.globalAlpha = 0.2;
                        ctx.lineWidth = 1;
                        for (let gx = b.x + 32; gx < b.x + b.w; gx += 32) {
                            ctx.beginPath();
                            ctx.moveTo(gx, b.y);
                            ctx.lineTo(gx, b.y + b.h);
                            ctx.stroke();
                        }
                        for (let gy = b.y + 32; gy < b.y + b.h; gy += 32) {
                            ctx.beginPath();
                            ctx.moveTo(b.x, gy);
                            ctx.lineTo(b.x + b.w, gy);
                            ctx.stroke();
                        }
                    }
                    ctx.globalAlpha = 1;
                    const cx = b.x + b.w * 0.5;
                    const cy = b.y + b.h * 0.5;
                    const k = springStiffness.peek();
                    const pulse = 1 + Math.sin(t * 3.0) * 0.12 * k + (clickCount.peek() % 5) * 0.04;
                    const rx = Math.min(b.w, b.h) * 0.26 * pulse;
                    const ry = rx * 0.62;
                    ctx.strokeStyle = ink;
                    ctx.lineWidth = 1.5;
                    ctx.strokeRect(cx - rx, cy - ry, rx * 2, ry * 2);
                    // Crosshair diagonals
                    ctx.beginPath();
                    ctx.moveTo(cx - rx, cy - ry);
                    ctx.lineTo(cx + rx, cy + ry);
                    ctx.moveTo(cx + rx, cy - ry);
                    ctx.lineTo(cx - rx, cy + ry);
                    ctx.stroke();
                    ctx.fillStyle = ink;
                    ctx.font = `700 11px ${IridicTheme.fonts.mono}`;
                    ctx.textAlign = "center";
                    ctx.fillText(nodeLabel.peek() || "UNNAMED_NODE", cx, cy - ry - 10);
                    ctx.restore();
                },
            }),
        ]);
        const workspace = ui.splitPane({
            x: 14,
            y: 56,
            ratio: signal(0.35),
            onPaneResize: (w1, w2, h) => {
                leftW.set(w1);
                rightW.set(w2);
                paneH.set(h);
            },
        }, inspectorPane, stagePane);
        const dialog = ui.modal({
            open: modalOpen,
            width: 380,
            height: 180,
            bg: () => colors.value.surface,
            borderColor: () => colors.value.border,
        }, [
            ui.col({ x: 16, y: 16, gap: 12 }, [
                ui.heading({
                    level: 3,
                    size: 13,
                    mono: true,
                    text: "COMPOSITOR MODAL OVERLAY",
                    color: () => colors.value.text,
                }),
                ui.text({
                    size: 11,
                    wrap: true,
                    width: 348,
                    text: "Centered automatically in post-layout using current Light/Dark palette tokens.",
                    color: () => colors.value.text,
                }),
                ui.button({
                    width: 96,
                    height: 26,
                    label: "DISMISS",
                    bg: () => colors.value.accent,
                    color: () => colors.value.bg,
                    borderColor: () => colors.value.border,
                    onClick: () => modalOpen.set(false),
                }),
            ]),
        ]);
        return [topBar, workspace, dialog];
    });
    return app;
}
if (typeof window !== "undefined") {
    mountDemoApp();
}
