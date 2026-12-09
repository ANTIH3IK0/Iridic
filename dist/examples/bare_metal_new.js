import { IridicApp, ui, signal, computed, IridicTheme, } from "../ui/index.js";
import { createExampleTheme, LIGHT_COLORS } from "./theme.js";
const SOA_FIELDS = [
    { name: "posX / posY", type: "Float32Array", bytes: "8 B", desc: "Current interpolated screen-space coordinates" },
    { name: "targetX / targetY", type: "Float32Array", bytes: "8 B", desc: "DAG layout target coordinates for SIMD spring solver" },
    { name: "velX / velY", type: "Float32Array", bytes: "8 B", desc: "4-wide WASM SIMD128 velocity state vectors" },
    { name: "width / height", type: "Float32Array", bytes: "8 B", desc: "Resolved bounding box dimensions" },
    { name: "rgba", type: "Uint32Array", bytes: "4 B", desc: "Packed little-endian ABGR color payload" },
    { name: "flags", type: "Uint32Array", bytes: "4 B", desc: "Bitmask: VISIBLE, SPRING_ACTIVE, DIRTY, CLIP" },
    { name: "cornerRadius", type: "Float32Array", bytes: "4 B", desc: "SDF rounded-rectangle radius in logical pixels" },
];
export async function mountBareMetalSpec() {
    const theme = createExampleTheme("light");
    const { colors } = theme;
    const app = await IridicApp.create({
        maxNodes: 65536,
        clearColor: LIGHT_COLORS.bg,
        theme: LIGHT_COLORS,
        seo: {
            title: "Iridic — Bare-Metal SoA & SIMD128 Specification",
            description: "Zero-VDOM Structure-of-Arrays memory layout and WASM SIMD128 spring telemetry.",
            selectionBg: "rgba(0, 0, 0, 0.25)",
            selectionColor: "#8d8d8d",
        },
    });
    const pulseAmplitude = signal(0.65);
    const simPaused = signal(false);
    const leftW = signal(460);
    const rightW = signal(460);
    const paneH = signal(540);
    const telemetryLine = computed(() => {
        const s = app.stats.value;
        const kb = (s.arenaBytesUsed / 1024).toFixed(1);
        return `BACKEND: ${s.backend} | FPS: ${app.fps.value} | CPU: ${app.frameTimeMs.value}ms | NODES: ${s.activeNodes} | ARENA: ${kb} KB`;
    });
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
                    text: "SPEC // 01",
                    accent: () => colors.value.accent,
                    textColor: () => colors.value.bg,
                }),
                ui.heading({
                    level: 1,
                    size: 13,
                    mono: true,
                    text: "BARE-METAL SOA KERNEL & SIMD128 SPECIFICATION",
                    color: () => colors.value.text,
                }),
                ui.text({
                    size: 10,
                    mono: true,
                    seoPriority: "live",
                    text: telemetryLine,
                    color: () => colors.value.text,
                }),
                theme.themeButton(app),
            ]),
        ]);
        const specRows = SOA_FIELDS.map((field) => ui.box({
            width: () => Math.max(220, leftW.value - 24),
            height: 44,
            bg: () => colors.value.surface,
            borderColor: () => colors.value.border,
            borderWidth: 1,
        }, [
            ui.row({ x: 8, y: 5, gap: 8 }, [
                ui.text({
                    size: 11,
                    weight: 700,
                    mono: true,
                    width: 140,
                    text: field.name,
                    color: () => colors.value.text,
                }),
                ui.badge({
                    text: `${field.type} (${field.bytes})`,
                    accent: () => colors.value.surface,
                    borderColor: () => colors.value.border,
                    textColor: () => colors.value.text,
                }),
            ]),
            ui.text({
                x: 8,
                y: 23,
                size: 10,
                mono: true,
                width: () => Math.max(200, leftW.value - 40),
                text: field.desc,
                color: () => colors.value.text,
            }),
        ]));
        const leftPane = ui.box({
            bg: () => colors.value.surface,
            borderColor: () => colors.value.border,
            borderWidth: 1,
        }, [
            ui.col({ x: 12, y: 12, gap: 8 }, [
                ui.heading({
                    level: 2,
                    size: 12,
                    mono: true,
                    text: "128-BYTE CACHE-ALIGNED SOA ARENA LAYOUT",
                    color: () => colors.value.text,
                }),
                ui.divider({
                    width: () => Math.max(220, leftW.value - 24),
                    color: () => colors.value.border,
                }),
                ...specRows,
            ]),
        ]);
        const benchmarkCanvas = ui.canvas({
            width: () => Math.max(220, rightW.value - 24),
            height: () => Math.max(220, paneH.value - 96),
            borderColor: () => colors.value.border,
            borderWidth: 1,
            draw: (ctx, b, t) => {
                const ink = colors.value.text;
                const step = 24;
                ctx.save();
                ctx.strokeStyle = ink;
                ctx.globalAlpha = 0.22;
                ctx.lineWidth = 1;
                for (let gx = b.x + step; gx < b.x + b.w; gx += step) {
                    ctx.beginPath();
                    ctx.moveTo(gx, b.y);
                    ctx.lineTo(gx, b.y + b.h);
                    ctx.stroke();
                }
                for (let gy = b.y + step; gy < b.y + b.h; gy += step) {
                    ctx.beginPath();
                    ctx.moveTo(b.x, gy);
                    ctx.lineTo(b.x + b.w, gy);
                    ctx.stroke();
                }
                ctx.globalAlpha = 1;
                const cols = 16;
                const rows = 12;
                const cellW = (b.w - 32) / cols;
                const cellH = (b.h - 48) / rows;
                const phase = simPaused.peek() ? 0 : t * 2.8;
                const amp = pulseAmplitude.peek();
                for (let r = 0; r < rows; r++) {
                    for (let c = 0; c < cols; c++) {
                        const wave = Math.sin(c * 0.45 + r * 0.35 + phase) * 0.5 + 0.5;
                        const scale = 0.25 + wave * amp * 0.7;
                        const cx = b.x + 16 + c * cellW + cellW * 0.5;
                        const cy = b.y + 32 + r * cellH + cellH * 0.5;
                        const rw = Math.max(2, (cellW - 4) * scale);
                        const rh = Math.max(2, (cellH - 4) * scale);
                        ctx.strokeStyle = ink;
                        ctx.strokeRect(cx - rw * 0.5, cy - rh * 0.5, rw, rh);
                        if (wave > 0.72) {
                            ctx.fillStyle = ink;
                            ctx.fillRect(cx - rw * 0.25, cy - rh * 0.25, rw * 0.5, rh * 0.5);
                        }
                    }
                }
                ctx.fillStyle = ink;
                ctx.font = `700 10px ${IridicTheme.fonts.mono}`;
                ctx.fillText(`SIMD128 LANE HARMONIC // AMP ${(amp * 100).toFixed(0)}%`, b.x + 12, b.y + 18);
                ctx.restore();
            },
        });
        const rightPane = ui.box({
            bg: () => colors.value.surface,
            borderColor: () => colors.value.border,
            borderWidth: 1,
        }, [
            ui.col({ x: 12, y: 12, gap: 10 }, [
                ui.row({ gap: 12 }, [
                    ui.heading({
                        level: 2,
                        size: 12,
                        mono: true,
                        text: "4-WIDE SIMD128 LANE TELEMETRY",
                        color: () => colors.value.text,
                    }),
                    ui.toggle({
                        checked: simPaused,
                        label: "PAUSE",
                        accent: () => colors.value.accent,
                    }),
                    ui.slider({
                        width: 120,
                        min: 0.1,
                        max: 1.0,
                        value: pulseAmplitude,
                        accent: () => colors.value.accent,
                    }),
                ]),
                benchmarkCanvas,
            ]),
        ]);
        const workspace = ui.splitPane({
            x: 14,
            y: 56,
            ratio: signal(0.46),
            onPaneResize: (w1, w2, h) => {
                leftW.set(w1);
                rightW.set(w2);
                paneH.set(h);
            },
        }, leftPane, rightPane);
        // Ensure root node flags stay active
        app.kernel.soa.flags[workspace.id] |= 1 /* NodeFlags.VISIBLE */;
        return [header, workspace];
    });
    return app;
}
if (typeof window !== "undefined") {
    mountBareMetalSpec();
}
