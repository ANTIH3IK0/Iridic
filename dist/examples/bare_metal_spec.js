import { IridicApp, ui, signal, computed, IridicTheme, } from "../ui/index.js";
import { createExampleTheme, DARK_COLORS } from "./theme.js";
const SOA_FIELDS = [
    {
        name: "posX / posY",
        type: "Float32x2",
        offsetBytes: 0,
        sizeBytes: 8,
        desc: "Interpolated screen-space coordinates written by SIMD128 solver",
        readLive: (soa, id) => `[${(soa.posX?.[id] ?? 0).toFixed(1)}, ${(soa.posY?.[id] ?? 0).toFixed(1)}]`,
    },
    {
        name: "targetX / targetY",
        type: "Float32x2",
        offsetBytes: 8,
        sizeBytes: 8,
        desc: "C++20 O(N) DAG layout target coordinates for spring convergence",
        readLive: (soa, id) => `[${(soa.targetX?.[id] ?? 0).toFixed(1)}, ${(soa.targetY?.[id] ?? 0).toFixed(1)}]`,
    },
    {
        name: "velX / velY",
        type: "Float32x2",
        offsetBytes: 16,
        sizeBytes: 8,
        desc: "4-wide WASM SIMD128 velocity state vectors (px/s)",
        readLive: (soa, id) => `[${(soa.velX?.[id] ?? 0).toFixed(2)}, ${(soa.velY?.[id] ?? 0).toFixed(2)}]`,
    },
    {
        name: "width / height",
        type: "Float32x2",
        offsetBytes: 24,
        sizeBytes: 8,
        desc: "Resolved bounding box dimensions after anchor & flex pass",
        readLive: (soa, id) => `${(soa.width?.[id] ?? 0).toFixed(0)} x ${(soa.height?.[id] ?? 0).toFixed(0)} px`,
    },
    {
        name: "offsetX / offsetY",
        type: "Float32x2",
        offsetBytes: 32,
        sizeBytes: 8,
        desc: "Local parent-relative layout offsets prior to tree accumulation",
        readLive: (soa, id) => `[${(soa.offsetX?.[id] ?? 0).toFixed(1)}, ${(soa.offsetY?.[id] ?? 0).toFixed(1)}]`,
    },
    {
        name: "rgba",
        type: "Uint32",
        offsetBytes: 40,
        sizeBytes: 4,
        desc: "Packed little-endian ABGR color payload uploaded to WebGPU SSBO",
        readLive: (soa, id) => `0x${((soa.rgba?.[id] ?? 0) >>> 0).toString(16).toUpperCase().padStart(8, "0")}`,
    },
    {
        name: "flags",
        type: "Uint32",
        offsetBytes: 44,
        sizeBytes: 4,
        desc: "Bitmask: VISIBLE (0x01), SPRING_ACTIVE (0x02), DIRTY (0x04), CLIP (0x08)",
        readLive: (soa, id) => {
            const f = (soa.flags?.[id] ?? 0) >>> 0;
            return `0x${f.toString(16).toUpperCase().padStart(2, "0")} (0b${f.toString(2).padStart(4, "0")})`;
        },
    },
    {
        name: "cornerRadius",
        type: "Float32",
        offsetBytes: 48,
        sizeBytes: 4,
        desc: "SDF corner radius in logical pixels (0.0 = sharp CAD edge)",
        readLive: (soa, id) => `${(soa.cornerRadius?.[id] ?? 0).toFixed(1)} px`,
    },
];
export async function mountBareMetalSpec() {
    const theme = createExampleTheme("dark");
    const { colors } = theme;
    const app = await IridicApp.create({
        maxNodes: 65536,
        clearColor: DARK_COLORS.bg,
        theme: DARK_COLORS,
        seo: {
            title: "Iridic — Bare-Metal SoA Kernel & SIMD128 Lab",
            description: "Live Structure-of-Arrays memory inspector and WASM SIMD128 spring solver benchmark.",
            selectionBg: "rgba(141, 141, 141, 0.35)",
            selectionColor: "#000000",
        },
    });
    const selectedFieldIdx = signal(0);
    const inspectedNodeId = signal(1);
    const inspectedLiveReadout = signal("");
    const inspectedFlags = signal(1);
    const particleCount = signal(512);
    const stiffness = signal(140);
    const damping = signal(10);
    const simPaused = signal(false);
    const leftW = signal(470);
    const rightW = signal(560);
    const paneH = signal(560);
    let particles = [];
    let pointerActive = false;
    let pointerX = 0;
    let pointerY = 0;
    let lastBounds = { x: 0, y: 0, w: 500, h: 400 };
    const rebuildParticles = (count) => {
        const next = [];
        const cols = Math.ceil(Math.sqrt(count * 1.4));
        const rows = Math.ceil(count / cols);
        for (let i = 0; i < count; i++) {
            const c = i % cols;
            const r = Math.floor(i / cols);
            const nx = (c + 0.5) / cols;
            const ny = (r + 0.5) / rows;
            next.push({
                x: lastBounds.x + nx * lastBounds.w,
                y: lastBounds.y + ny * lastBounds.h,
                vx: (Math.random() - 0.5) * 180,
                vy: (Math.random() - 0.5) * 180,
                nx,
                ny,
            });
        }
        particles = next;
    };
    const applyShockwave = (cx, cy, strength = 680) => {
        for (let i = 0; i < particles.length; i++) {
            const p = particles[i];
            const dx = p.x - cx;
            const dy = p.y - cy;
            const dist = Math.max(18, Math.hypot(dx, dy));
            const falloff = Math.min(1, 220 / dist);
            p.vx += (dx / dist) * strength * falloff;
            p.vy += (dy / dist) * strength * falloff;
        }
    };
    const stepSim = (dt) => {
        const k = stiffness.peek();
        const d = damping.peek();
        const b = lastBounds;
        if (b.w <= 10 || b.h <= 10)
            return;
        for (let i = 0; i < particles.length; i++) {
            const p = particles[i];
            const tx = b.x + 20 + p.nx * (b.w - 40);
            const ty = b.y + 56 + p.ny * (b.h - 76);
            let ax = (tx - p.x) * k - p.vx * d;
            let ay = (ty - p.y) * k - p.vy * d;
            if (pointerActive) {
                const dx = pointerX - p.x;
                const dy = pointerY - p.y;
                const distSq = dx * dx + dy * dy;
                if (distSq < 180 * 180 && distSq > 4) {
                    const dist = Math.sqrt(distSq);
                    const pull = (1 - dist / 180) * 2400;
                    ax += (dx / dist) * pull;
                    ay += (dy / dist) * pull;
                }
            }
            p.vx += ax * dt;
            p.vy += ay * dt;
            p.x += p.vx * dt;
            p.y += p.vy * dt;
        }
    };
    const syncInspectorSnapshot = () => {
        const id = inspectedNodeId.peek();
        const field = SOA_FIELDS[selectedFieldIdx.peek()] ?? SOA_FIELDS[0];
        inspectedLiveReadout.set(field.readLive(app.kernel.soa, id));
        inspectedFlags.set((app.kernel.soa.flags?.[id] ?? 0) >>> 0);
    };
    const telemetryLine = computed(() => {
        const s = app.stats.value;
        const kb = (s.arenaBytesUsed / 1024).toFixed(1);
        return `BACKEND ${s.backend} | FPS ${app.fps.value} | CPU ${app.frameTimeMs.value}ms | KERNEL NODES ${s.activeNodes} | ARENA ${kb} KB`;
    });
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
                    text: "SPEC // 01",
                    accent: () => colors.value.accent,
                    textColor: () => colors.value.bg,
                }),
                ui.heading({
                    level: 1,
                    size: 13,
                    mono: true,
                    text: "BARE-METAL SOA KERNEL & SIMD128 STRESS LAB",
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
        const clampNodeId = (next) => {
            const maxId = Math.max(1, app.stats.peek().activeNodes);
            inspectedNodeId.set(Math.max(1, Math.min(maxId, next)));
            syncInspectorSnapshot();
        };
        const toggleNodeFlag = (flagBit) => {
            const id = inspectedNodeId.peek();
            if (id <= 0)
                return;
            app.kernel.soa.flags[id] ^= flagBit;
            app.markSeoDirty();
            syncInspectorSnapshot();
        };
        const nodeInspectorBox = ui.box({
            width: () => Math.max(240, leftW.value - 24),
            height: 98,
            radius: 0,
            bg: () => colors.value.surface,
            borderColor: () => colors.value.border,
            borderWidth: 1,
        }, [
            ui.col({ x: 8, y: 8, gap: 6 }, [
                ui.row({ gap: 6 }, [
                    ui.text({
                        size: 10,
                        weight: 700,
                        mono: true,
                        width: 102,
                        text: () => `SOA NODE #${inspectedNodeId.value}`,
                        color: () => colors.value.text,
                    }),
                    ui.button({
                        width: 28,
                        height: 20,
                        radius: 0,
                        label: "-1",
                        bg: () => colors.value.surface,
                        color: () => colors.value.text,
                        borderColor: () => colors.value.border,
                        onClick: () => clampNodeId(inspectedNodeId.peek() - 1),
                    }),
                    ui.button({
                        width: 28,
                        height: 20,
                        radius: 0,
                        label: "+1",
                        bg: () => colors.value.surface,
                        color: () => colors.value.text,
                        borderColor: () => colors.value.border,
                        onClick: () => clampNodeId(inspectedNodeId.peek() + 1),
                    }),
                    ui.button({
                        width: 40,
                        height: 20,
                        radius: 0,
                        label: "RND",
                        bg: () => colors.value.surface,
                        color: () => colors.value.text,
                        borderColor: () => colors.value.border,
                        onClick: () => {
                            const maxId = Math.max(2, app.stats.peek().activeNodes);
                            clampNodeId(1 + Math.floor(Math.random() * maxId));
                        },
                    }),
                    ui.button({
                        width: 60,
                        height: 20,
                        radius: 0,
                        label: () => (inspectedFlags.value & 1 /* NodeFlags.VISIBLE */) !== 0
                            ? "VIS:ON"
                            : "VIS:OFF",
                        bg: () => (inspectedFlags.value & 1 /* NodeFlags.VISIBLE */) !== 0
                            ? colors.value.accent
                            : colors.value.surface,
                        color: () => (inspectedFlags.value & 1 /* NodeFlags.VISIBLE */) !== 0
                            ? colors.value.bg
                            : colors.value.text,
                        borderColor: () => colors.value.border,
                        onClick: () => toggleNodeFlag(1 /* NodeFlags.VISIBLE */),
                    }),
                    ui.button({
                        width: 62,
                        height: 20,
                        radius: 0,
                        label: () => (inspectedFlags.value & 4 /* NodeFlags.SPRING_ACTIVE */) !== 0
                            ? "SPR:ON"
                            : "SPR:OFF",
                        bg: () => (inspectedFlags.value & 4 /* NodeFlags.SPRING_ACTIVE */) !== 0
                            ? colors.value.accent
                            : colors.value.surface,
                        color: () => (inspectedFlags.value & 4 /* NodeFlags.SPRING_ACTIVE */) !== 0
                            ? colors.value.bg
                            : colors.value.text,
                        borderColor: () => colors.value.border,
                        onClick: () => toggleNodeFlag(4 /* NodeFlags.SPRING_ACTIVE */),
                    }),
                ]),
                ui.text({
                    size: 11,
                    weight: 700,
                    mono: true,
                    width: () => Math.max(220, leftW.value - 40),
                    text: () => {
                        const f = SOA_FIELDS[selectedFieldIdx.value] ?? SOA_FIELDS[0];
                        return `FIELD [${f.name}] @ +0x${f.offsetBytes.toString(16).padStart(2, "0")} => ${inspectedLiveReadout.value}`;
                    },
                    color: () => colors.value.text,
                }),
                ui.text({
                    size: 10,
                    mono: true,
                    wrap: true,
                    width: () => Math.max(220, leftW.value - 40),
                    text: () => (SOA_FIELDS[selectedFieldIdx.value] ?? SOA_FIELDS[0]).desc,
                    color: () => colors.value.text,
                }),
            ]),
        ]);
        const fieldRows = SOA_FIELDS.map((field, idx) => ui.box({
            width: () => Math.max(240, leftW.value - 24),
            height: 28,
            radius: 0,
            interactive: true,
            bg: () => selectedFieldIdx.value === idx
                ? colors.value.accent
                : colors.value.surface,
            borderColor: () => colors.value.border,
            borderWidth: 1,
            onClick: () => {
                selectedFieldIdx.set(idx);
                syncInspectorSnapshot();
            },
        }, [
            ui.row({ x: 8, y: 5, gap: 6 }, [
                ui.text({
                    size: 10,
                    weight: 700,
                    mono: true,
                    width: 130,
                    selectable: false,
                    text: field.name,
                    color: () => selectedFieldIdx.value === idx
                        ? colors.value.bg
                        : colors.value.text,
                }),
                ui.text({
                    size: 10,
                    mono: true,
                    width: 74,
                    selectable: false,
                    text: field.type,
                    color: () => selectedFieldIdx.value === idx
                        ? colors.value.bg
                        : colors.value.text,
                }),
                ui.text({
                    size: 10,
                    mono: true,
                    width: 72,
                    selectable: false,
                    text: `+0x${field.offsetBytes.toString(16).padStart(2, "0")} (${field.sizeBytes}B)`,
                    color: () => selectedFieldIdx.value === idx
                        ? colors.value.bg
                        : colors.value.text,
                }),
                ui.text({
                    size: 10,
                    mono: true,
                    width: 112,
                    selectable: false,
                    text: () => field.readLive(app.kernel.soa, inspectedNodeId.value),
                    color: () => selectedFieldIdx.value === idx
                        ? colors.value.bg
                        : colors.value.text,
                }),
            ]),
        ]));
        const leftPane = ui.box({
            radius: 0,
            bg: () => colors.value.surface,
            borderColor: () => colors.value.border,
            borderWidth: 1,
        }, [
            ui.col({ x: 12, y: 12, gap: 7 }, [
                ui.heading({
                    level: 2,
                    size: 12,
                    mono: true,
                    text: "128-BYTE CACHE-LINE SOA ARENA INSPECTOR (CLICK ROW)",
                    color: () => colors.value.text,
                }),
                nodeInspectorBox,
                ui.divider({
                    width: () => Math.max(240, leftW.value - 24),
                    color: () => colors.value.border,
                }),
                ...fieldRows,
            ]),
        ]);
        const stressCanvas = ui.canvas({
            width: () => Math.max(240, rightW.value - 24),
            height: () => Math.max(220, paneH.value - 104),
            radius: 0,
            interactive: true,
            borderColor: () => colors.value.border,
            borderWidth: 1,
            onPointerDown: (ev) => {
                pointerActive = true;
                pointerX = ev.x;
                pointerY = ev.y;
                applyShockwave(ev.x, ev.y, 760);
            },
            onPointerMove: (ev) => {
                pointerActive = true;
                pointerX = ev.x;
                pointerY = ev.y;
            },
            onPointerLeave: () => {
                pointerActive = false;
            },
            draw: (ctx, b) => {
                lastBounds = b;
                if (particles.length !== particleCount.peek()) {
                    rebuildParticles(particleCount.peek());
                }
                const ink = colors.value.text;
                const bg = colors.value.bg;
                ctx.save();
                // Top 128-byte Cache-Line Map Strip
                const barX = b.x + 12;
                const barY = b.y + 10;
                const barW = b.w - 24;
                const barH = 22;
                ctx.strokeStyle = ink;
                ctx.lineWidth = 1;
                ctx.strokeRect(barX, barY, barW, barH);
                const selField = SOA_FIELDS[selectedFieldIdx.peek()] ?? SOA_FIELDS[0];
                for (const f of SOA_FIELDS) {
                    const fx = barX + (f.offsetBytes / 64) * barW;
                    const fw = Math.max(2, (f.sizeBytes / 64) * barW);
                    if (f === selField) {
                        ctx.fillStyle = ink;
                        ctx.fillRect(fx, barY, fw, barH);
                        ctx.fillStyle = bg;
                    }
                    else {
                        ctx.strokeStyle = ink;
                        ctx.strokeRect(fx, barY, fw, barH);
                        ctx.fillStyle = ink;
                    }
                    ctx.font = `700 9px ${IridicTheme.fonts.mono}`;
                    ctx.fillText(f.name.split(" ")[0], fx + 4, barY + 14);
                }
                // Subtle CAD grid
                ctx.strokeStyle = ink;
                ctx.globalAlpha = 0.16;
                for (let gx = b.x + 32; gx < b.x + b.w; gx += 32) {
                    ctx.beginPath();
                    ctx.moveTo(gx, b.y + 42);
                    ctx.lineTo(gx, b.y + b.h);
                    ctx.stroke();
                }
                for (let gy = b.y + 42; gy < b.y + b.h; gy += 32) {
                    ctx.beginPath();
                    ctx.moveTo(b.x, gy);
                    ctx.lineTo(b.x + b.w, gy);
                    ctx.stroke();
                }
                // Render SIMD128 Spring Particles
                ctx.globalAlpha = 1;
                ctx.fillStyle = ink;
                const pSize = particles.length > 1000 ? 2 : 3;
                for (let i = 0; i < particles.length; i++) {
                    const p = particles[i];
                    ctx.fillRect(p.x - pSize * 0.5, p.y - pSize * 0.5, pSize, pSize);
                }
                // Pointer Force-Well Reticle
                if (pointerActive) {
                    ctx.strokeStyle = ink;
                    ctx.lineWidth = 1;
                    ctx.strokeRect(pointerX - 18, pointerY - 18, 36, 36);
                    ctx.beginPath();
                    ctx.moveTo(pointerX - 26, pointerY);
                    ctx.lineTo(pointerX + 26, pointerY);
                    ctx.moveTo(pointerX, pointerY - 26);
                    ctx.lineTo(pointerX, pointerY + 26);
                    ctx.stroke();
                }
                ctx.fillStyle = ink;
                ctx.font = `700 10px ${IridicTheme.fonts.mono}`;
                ctx.fillText(`LANES: ${particles.length} (${Math.ceil(particles.length / 4)} SIMD128 VECTORS) | CLICK/DRAG VIEWPORT FOR FORCE WELL`, b.x + 12, b.y + b.h - 10);
                ctx.restore();
            },
        });
        let frameCounter = 0;
        stressCanvas.onFrame = (dt) => {
            if (!simPaused.peek()) {
                stepSim(dt);
            }
            frameCounter += 1;
            if (frameCounter % 6 === 0) {
                syncInspectorSnapshot();
            }
        };
        const countChoices = [128, 512, 2048];
        const countButtons = countChoices.map((cnt) => ui.button({
            width: 44,
            height: 22,
            radius: 0,
            label: String(cnt),
            bg: () => particleCount.value === cnt
                ? colors.value.accent
                : colors.value.surface,
            color: () => particleCount.value === cnt ? colors.value.bg : colors.value.text,
            borderColor: () => colors.value.border,
            onClick: () => {
                particleCount.set(cnt);
                rebuildParticles(cnt);
            },
        }));
        const rightPane = ui.box({
            radius: 0,
            bg: () => colors.value.surface,
            borderColor: () => colors.value.border,
            borderWidth: 1,
        }, [
            ui.col({ x: 12, y: 12, gap: 8 }, [
                ui.row({ gap: 6 }, [
                    ui.heading({
                        level: 2,
                        size: 12,
                        mono: true,
                        width: 176,
                        text: "SIMD128 SPRING SANDBOX",
                        color: () => colors.value.text,
                    }),
                    ...countButtons,
                    ui.button({
                        width: 64,
                        height: 22,
                        radius: 0,
                        label: "IMPULSE",
                        bg: () => colors.value.accent,
                        color: () => colors.value.bg,
                        borderColor: () => colors.value.border,
                        onClick: () => applyShockwave(lastBounds.x + lastBounds.w * 0.5, lastBounds.y + lastBounds.h * 0.5, 840),
                    }),
                    ui.button({
                        width: 56,
                        height: 22,
                        radius: 0,
                        label: () => (simPaused.value ? "RESUME" : "PAUSE"),
                        bg: () => colors.value.surface,
                        color: () => colors.value.text,
                        borderColor: () => colors.value.border,
                        onClick: () => simPaused.update((v) => !v),
                    }),
                    ui.button({
                        width: 48,
                        height: 22,
                        radius: 0,
                        label: "STEP",
                        bg: () => colors.value.surface,
                        color: () => colors.value.text,
                        borderColor: () => colors.value.border,
                        onClick: () => {
                            simPaused.set(true);
                            stepSim(1 / 60);
                        },
                    }),
                ]),
                ui.row({ gap: 12 }, [
                    ui.text({
                        size: 10,
                        mono: true,
                        width: 112,
                        text: () => `STIFFNESS: ${stiffness.value.toFixed(0)}`,
                        color: () => colors.value.text,
                    }),
                    ui.slider({
                        width: 120,
                        height: 20,
                        min: 30,
                        max: 320,
                        step: 5,
                        value: stiffness,
                        accent: () => colors.value.accent,
                    }),
                    ui.text({
                        size: 10,
                        mono: true,
                        width: 104,
                        text: () => `DAMPING: ${damping.value.toFixed(1)}`,
                        color: () => colors.value.text,
                    }),
                    ui.slider({
                        width: 110,
                        height: 20,
                        min: 2,
                        max: 28,
                        step: 0.5,
                        value: damping,
                        accent: () => colors.value.accent,
                    }),
                ]),
                stressCanvas,
            ]),
        ]);
        const workspace = ui.splitPane({
            x: 14,
            y: 56,
            ratio: signal(0.45),
            onPaneResize: (w1, w2, h) => {
                leftW.set(w1);
                rightW.set(w2);
                paneH.set(h);
            },
        }, leftPane, rightPane);
        syncInspectorSnapshot();
        return [header, workspace];
    });
    return app;
}
if (typeof window !== "undefined") {
    mountBareMetalSpec();
}
