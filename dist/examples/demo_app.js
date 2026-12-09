import { IridicApp, ui, signal, computed, effect, IridicTheme, } from "../ui/index.js";
import { createExampleTheme, DARK_COLORS } from "./theme.js";
export async function mountDemoApp() {
    const theme = createExampleTheme("dark");
    const { colors } = theme;
    const app = await IridicApp.create({
        maxNodes: 32768,
        clearColor: DARK_COLORS.bg,
        theme: DARK_COLORS,
        seo: {
            title: "Iridic — Interactive CAD Node-Graph Workbench",
            description: "Zero-VDOM spatial node editor with orthogonal CAD routing, spring scatter physics, and sharp monochrome styling.",
            selectionBg: "rgba(141, 141, 141, 0.35)",
            selectionColor: "#000000",
        },
    });
    let nextEntityId = 5;
    const nodes = [
        { id: 1, label: "KERNEL_SOA", x: 140, y: 120, tx: 140, ty: 120, vx: 0, vy: 0, w: 132, h: 48 },
        { id: 2, label: "DAG_LAYOUT", x: 360, y: 96, tx: 360, ty: 96, vx: 0, vy: 0, w: 132, h: 48 },
        { id: 3, label: "SIMD_SPRING", x: 360, y: 240, tx: 360, ty: 240, vx: 0, vy: 0, w: 132, h: 48 },
        { id: 4, label: "WEBGPU_SSBO", x: 140, y: 264, tx: 140, ty: 264, vx: 0, vy: 0, w: 132, h: 48 },
    ];
    const edges = [
        { from: 1, to: 2 },
        { from: 2, to: 3 },
        { from: 3, to: 4 },
        { from: 4, to: 1 },
    ];
    const selectedId = signal(1);
    const selectedLabel = signal("KERNEL_SOA");
    const selectedCoords = signal("X: 140 | Y: 120");
    const nodeCountSig = signal(nodes.length);
    const edgeCountSig = signal(edges.length);
    const springStiffness = signal(160);
    const gridSnap = signal(true);
    const wireMode = signal(false);
    const showVectors = signal(true);
    const modalOpen = signal(false);
    const copiedFlag = signal(false);
    const leftW = signal(340);
    const rightW = signal(640);
    const paneH = signal(560);
    let draggingNode = null;
    let dragOffsetX = 0;
    let dragOffsetY = 0;
    let stageBounds = { x: 0, y: 0, w: 600, h: 500 };
    const syncSelectedReadout = () => {
        const sel = nodes.find((n) => n.id === selectedId.peek());
        if (sel) {
            selectedLabel.set(sel.label);
            selectedCoords.set(`X: ${Math.round(sel.tx)} | Y: ${Math.round(sel.ty)}`);
        }
        else {
            selectedLabel.set("NONE");
            selectedCoords.set("X: -- | Y: --");
        }
        nodeCountSig.set(nodes.length);
        edgeCountSig.set(edges.length);
    };
    const snapVal = (v) => (gridSnap.peek() ? Math.round(v / 24) * 24 : Math.round(v));
    const spawnNodeAt = (localX, localY) => {
        const id = nextEntityId++;
        const tx = snapVal(Math.max(16, Math.min(stageBounds.w - 148, localX - 66)));
        const ty = snapVal(Math.max(36, Math.min(stageBounds.h - 64, localY - 24)));
        const created = {
            id,
            label: `NODE_${String(id).padStart(2, "0")}`,
            x: tx,
            y: ty - 40,
            tx,
            ty,
            vx: 0,
            vy: 0,
            w: 132,
            h: 48,
        };
        const prevSel = selectedId.peek();
        nodes.push(created);
        if (prevSel && nodes.some((n) => n.id === prevSel)) {
            edges.push({ from: prevSel, to: id });
        }
        selectedId.set(id);
        syncSelectedReadout();
    };
    const triggerSpringScatter = () => {
        for (const n of nodes) {
            const angle = Math.random() * Math.PI * 2;
            const spd = 420 + Math.random() * 380;
            n.vx += Math.cos(angle) * spd;
            n.vy += Math.sin(angle) * spd;
        }
    };
    const statusText = computed(() => `FPS ${app.fps.value} | NODES ${nodeCountSig.value} | EDGES ${edgeCountSig.value} | ${wireMode.value ? "MODE: WIRE" : "MODE: SELECT/SPAWN"}`);
    app.mount(() => {
        const topBar = ui.box({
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
                    text: "CAD // 02",
                    accent: () => colors.value.accent,
                    textColor: () => colors.value.bg,
                }),
                ui.heading({
                    level: 1,
                    size: 13,
                    mono: true,
                    text: "IRIDIC SPATIAL NODE-GRAPH & CAD WORKBENCH",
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
            radius: 0,
            value: selectedLabel,
            placeholder: "Node label...",
            bg: () => colors.value.surface,
            color: () => colors.value.text,
            borderColor: () => colors.value.border,
        });
        effect(() => {
            const nextName = selectedLabel.value;
            const sel = nodes.find((n) => n.id === selectedId.peek());
            if (sel && sel.label !== nextName) {
                sel.label = nextName;
            }
        });
        effect(() => {
            const c = colors.value;
            if (nameInput.domElement instanceof HTMLInputElement) {
                nameInput.domElement.style.backgroundColor = c.surface;
                nameInput.domElement.style.color = c.text;
                nameInput.domElement.style.borderColor = c.border;
            }
        });
        const nudgeSelected = (dx, dy) => {
            const sel = nodes.find((n) => n.id === selectedId.peek());
            if (!sel)
                return;
            sel.tx = Math.max(12, Math.min(stageBounds.w - sel.w - 12, sel.tx + dx));
            sel.ty = Math.max(32, Math.min(stageBounds.h - sel.h - 12, sel.ty + dy));
            syncSelectedReadout();
        };
        const deleteSelected = () => {
            const id = selectedId.peek();
            const idx = nodes.findIndex((n) => n.id === id);
            if (idx === -1)
                return;
            nodes.splice(idx, 1);
            for (let i = edges.length - 1; i >= 0; i--) {
                if (edges[i].from === id || edges[i].to === id) {
                    edges.splice(i, 1);
                }
            }
            selectedId.set(nodes[0]?.id ?? 0);
            syncSelectedReadout();
        };
        const inspectorPane = ui.box({
            radius: 0,
            bg: () => colors.value.surface,
            borderColor: () => colors.value.border,
            borderWidth: 1,
        }, [
            ui.col({ x: 12, y: 12, gap: 9 }, [
                ui.heading({
                    level: 2,
                    size: 12,
                    mono: true,
                    text: "SELECTED ENTITY INSPECTOR",
                    color: () => colors.value.text,
                }),
                ui.divider({
                    width: () => Math.max(180, leftW.value - 24),
                    color: () => colors.value.border,
                }),
                ui.row({ gap: 8 }, [
                    ui.badge({
                        radius: 0,
                        text: () => `ID #${selectedId.value || "--"}`,
                        accent: () => colors.value.accent,
                        textColor: () => colors.value.bg,
                    }),
                    ui.text({
                        size: 10,
                        mono: true,
                        text: selectedCoords,
                        color: () => colors.value.text,
                    }),
                ]),
                nameInput,
                ui.row({ gap: 6 }, [
                    ui.button({
                        width: 56,
                        height: 24,
                        radius: 0,
                        label: "X -24",
                        bg: () => colors.value.surface,
                        color: () => colors.value.text,
                        borderColor: () => colors.value.border,
                        onClick: () => nudgeSelected(-24, 0),
                    }),
                    ui.button({
                        width: 56,
                        height: 24,
                        radius: 0,
                        label: "X +24",
                        bg: () => colors.value.surface,
                        color: () => colors.value.text,
                        borderColor: () => colors.value.border,
                        onClick: () => nudgeSelected(24, 0),
                    }),
                    ui.button({
                        width: 56,
                        height: 24,
                        radius: 0,
                        label: "Y -24",
                        bg: () => colors.value.surface,
                        color: () => colors.value.text,
                        borderColor: () => colors.value.border,
                        onClick: () => nudgeSelected(0, -24),
                    }),
                    ui.button({
                        width: 56,
                        height: 24,
                        radius: 0,
                        label: "Y +24",
                        bg: () => colors.value.surface,
                        color: () => colors.value.text,
                        borderColor: () => colors.value.border,
                        onClick: () => nudgeSelected(0, 24),
                    }),
                ]),
                ui.divider({
                    width: () => Math.max(180, leftW.value - 24),
                    color: () => colors.value.border,
                }),
                ui.text({
                    size: 10,
                    mono: true,
                    text: () => `SPRING STIFFNESS: ${springStiffness.value.toFixed(0)} N/m`,
                    color: () => colors.value.text,
                }),
                ui.slider({
                    width: () => Math.max(180, leftW.value - 24),
                    min: 40,
                    max: 360,
                    step: 5,
                    value: springStiffness,
                    accent: () => colors.value.accent,
                }),
                ui.toggle({
                    checked: gridSnap,
                    label: "24PX CAD GRID SNAP",
                    accent: () => colors.value.accent,
                }),
                ui.toggle({
                    checked: wireMode,
                    label: "WIRE CONNECTION MODE",
                    accent: () => colors.value.accent,
                }),
                ui.toggle({
                    checked: showVectors,
                    label: "SPRING VELOCITY VECTORS",
                    accent: () => colors.value.accent,
                }),
                ui.row({ gap: 6 }, [
                    ui.button({
                        width: 106,
                        height: 26,
                        radius: 0,
                        label: "+ SPAWN NODE",
                        bg: () => colors.value.surface,
                        color: () => colors.value.text,
                        borderColor: () => colors.value.border,
                        onClick: () => spawnNodeAt(stageBounds.w * 0.35 + Math.random() * 140, stageBounds.h * 0.35 + Math.random() * 120),
                    }),
                    ui.button({
                        width: 118,
                        height: 26,
                        radius: 0,
                        label: "SPRING SCATTER",
                        bg: () => colors.value.accent,
                        color: () => colors.value.bg,
                        borderColor: () => colors.value.border,
                        onClick: triggerSpringScatter,
                    }),
                ]),
                ui.row({ gap: 6 }, [
                    ui.button({
                        width: 106,
                        height: 26,
                        radius: 0,
                        label: "DELETE NODE",
                        bg: () => colors.value.surface,
                        color: () => colors.value.text,
                        borderColor: () => colors.value.border,
                        onClick: deleteSelected,
                    }),
                    ui.button({
                        width: 118,
                        height: 26,
                        radius: 0,
                        label: "EXPORT GRAPH",
                        bg: () => colors.value.surface,
                        color: () => colors.value.text,
                        borderColor: () => colors.value.border,
                        onClick: () => {
                            copiedFlag.set(false);
                            modalOpen.set(true);
                        },
                    }),
                ]),
            ]),
        ]);
        const cadCanvas = ui.canvas({
            x: 12,
            y: 12,
            width: () => Math.max(240, rightW.value - 24),
            height: () => Math.max(240, paneH.value - 24),
            radius: 0,
            interactive: true,
            borderColor: () => colors.value.border,
            borderWidth: 1,
            onPointerDown: (ev) => {
                const lx = ev.localX;
                const ly = ev.localY;
                for (let i = nodes.length - 1; i >= 0; i--) {
                    const n = nodes[i];
                    if (lx >= n.x && lx <= n.x + n.w && ly >= n.y && ly <= n.y + n.h) {
                        const prevId = selectedId.peek();
                        if (wireMode.peek() && prevId && prevId !== n.id) {
                            const exists = edges.some((e) => (e.from === prevId && e.to === n.id) ||
                                (e.from === n.id && e.to === prevId));
                            if (!exists) {
                                edges.push({ from: prevId, to: n.id });
                            }
                        }
                        selectedId.set(n.id);
                        syncSelectedReadout();
                        draggingNode = n;
                        dragOffsetX = lx - n.x;
                        dragOffsetY = ly - n.y;
                        return;
                    }
                }
                // Empty canvas click spawns a new node at cursor
                spawnNodeAt(lx, ly);
            },
            onPointerMove: (ev) => {
                if (!draggingNode || (ev.buttons & 1) === 0) {
                    draggingNode = null;
                    return;
                }
                const rawX = ev.localX - dragOffsetX;
                const rawY = ev.localY - dragOffsetY;
                draggingNode.tx = snapVal(Math.max(12, Math.min(stageBounds.w - draggingNode.w - 12, rawX)));
                draggingNode.ty = snapVal(Math.max(32, Math.min(stageBounds.h - draggingNode.h - 12, rawY)));
                draggingNode.x = draggingNode.tx;
                draggingNode.y = draggingNode.ty;
                draggingNode.vx = 0;
                draggingNode.vy = 0;
                syncSelectedReadout();
            },
            onPointerUp: () => {
                draggingNode = null;
            },
            draw: (ctx, b) => {
                stageBounds = b;
                const ink = colors.value.text;
                const bg = colors.value.bg;
                const sel = selectedId.peek();
                ctx.save();
                // 24px CAD Grid
                ctx.strokeStyle = ink;
                ctx.globalAlpha = 0.16;
                ctx.lineWidth = 1;
                for (let gx = b.x + 24; gx < b.x + b.w; gx += 24) {
                    ctx.beginPath();
                    ctx.moveTo(gx, b.y);
                    ctx.lineTo(gx, b.y + b.h);
                    ctx.stroke();
                }
                for (let gy = b.y + 24; gy < b.y + b.h; gy += 24) {
                    ctx.beginPath();
                    ctx.moveTo(b.x, gy);
                    ctx.lineTo(b.x + b.w, gy);
                    ctx.stroke();
                }
                // Orthogonal Manhattan CAD Edges
                ctx.globalAlpha = 1;
                ctx.strokeStyle = ink;
                ctx.lineWidth = 1.25;
                for (const edge of edges) {
                    const a = nodes.find((n) => n.id === edge.from);
                    const c = nodes.find((n) => n.id === edge.to);
                    if (!a || !c)
                        continue;
                    const ax = b.x + a.x + a.w * 0.5;
                    const ay = b.y + a.y + a.h * 0.5;
                    const cx = b.x + c.x + c.w * 0.5;
                    const cy = b.y + c.y + c.h * 0.5;
                    const midX = (ax + cx) * 0.5;
                    ctx.beginPath();
                    ctx.moveTo(ax, ay);
                    ctx.lineTo(midX, ay);
                    ctx.lineTo(midX, cy);
                    ctx.lineTo(cx, cy);
                    ctx.stroke();
                    // Junction terminal square
                    ctx.fillStyle = ink;
                    ctx.fillRect(midX - 2.5, ay - 2.5, 5, 5);
                    ctx.fillRect(midX - 2.5, cy - 2.5, 5, 5);
                }
                // Nodes
                for (const n of nodes) {
                    const nx = b.x + n.x;
                    const ny = b.y + n.y;
                    const isSel = n.id === sel;
                    // Target anchor ghost box if displaced by spring scatter
                    if (Math.hypot(n.x - n.tx, n.y - n.ty) > 2) {
                        ctx.strokeStyle = ink;
                        ctx.globalAlpha = 0.4;
                        ctx.strokeRect(b.x + n.tx, b.y + n.ty, n.w, n.h);
                        ctx.beginPath();
                        ctx.moveTo(nx + n.w * 0.5, ny + n.h * 0.5);
                        ctx.lineTo(b.x + n.tx + n.w * 0.5, b.y + n.ty + n.h * 0.5);
                        ctx.stroke();
                        ctx.globalAlpha = 1;
                    }
                    ctx.fillStyle = isSel ? ink : bg;
                    ctx.fillRect(nx, ny, n.w, n.h);
                    ctx.strokeStyle = ink;
                    ctx.lineWidth = isSel ? 2 : 1;
                    ctx.strokeRect(nx, ny, n.w, n.h);
                    // Top header rule inside node
                    ctx.beginPath();
                    ctx.moveTo(nx, ny + 16);
                    ctx.lineTo(nx + n.w, ny + 16);
                    ctx.stroke();
                    ctx.fillStyle = isSel ? bg : ink;
                    ctx.font = `700 9px ${IridicTheme.fonts.mono}`;
                    ctx.textAlign = "left";
                    ctx.fillText(`#${n.id} // ${Math.round(n.tx)},${Math.round(n.ty)}`, nx + 6, ny + 11);
                    ctx.font = `700 11px ${IridicTheme.fonts.mono}`;
                    ctx.fillText(n.label || "NODE", nx + 6, ny + 35);
                    if (showVectors.peek() && Math.hypot(n.vx, n.vy) > 8) {
                        ctx.strokeStyle = ink;
                        ctx.beginPath();
                        ctx.moveTo(nx + n.w * 0.5, ny + n.h * 0.5);
                        ctx.lineTo(nx + n.w * 0.5 + n.vx * 0.12, ny + n.h * 0.5 + n.vy * 0.12);
                        ctx.stroke();
                    }
                }
                ctx.fillStyle = ink;
                ctx.font = `700 10px ${IridicTheme.fonts.mono}`;
                ctx.textAlign = "left";
                ctx.fillText("CLICK NODE TO DRAG | CLICK EMPTY SPACE TO SPAWN | ENABLE WIRE MODE TO CONNECT", b.x + 12, b.y + 18);
                ctx.restore();
            },
        });
        cadCanvas.onFrame = (dt) => {
            const k = springStiffness.peek();
            const d = 14;
            for (const n of nodes) {
                if (n === draggingNode)
                    continue;
                const ax = (n.tx - n.x) * k - n.vx * d;
                const ay = (n.ty - n.y) * k - n.vy * d;
                n.vx += ax * dt;
                n.vy += ay * dt;
                n.x += n.vx * dt;
                n.y += n.vy * dt;
            }
        };
        const stagePane = ui.box({
            radius: 0,
            bg: () => colors.value.surface,
            borderColor: () => colors.value.border,
            borderWidth: 1,
        }, [cadCanvas]);
        const workspace = ui.splitPane({
            x: 14,
            y: 56,
            ratio: signal(0.32),
            onPaneResize: (w1, w2, h) => {
                leftW.set(w1);
                rightW.set(w2);
                paneH.set(h);
            },
        }, inspectorPane, stagePane);
        const dialog = ui.modal({
            open: modalOpen,
            width: 440,
            height: 220,
            radius: 0,
            bg: () => colors.value.surface,
            borderColor: () => colors.value.border,
        }, [
            ui.col({ x: 16, y: 16, gap: 10 }, [
                ui.heading({
                    level: 3,
                    size: 13,
                    mono: true,
                    text: "SERIALIZED CAD SCENE GRAPH",
                    color: () => colors.value.text,
                }),
                ui.text({
                    size: 10,
                    mono: true,
                    wrap: true,
                    selectable: true,
                    width: 408,
                    text: () => JSON.stringify({
                        nodes: nodes.map((n) => ({ id: n.id, label: n.label, x: n.tx, y: n.ty })),
                        edges,
                    }),
                    color: () => colors.value.text,
                }),
                ui.row({ gap: 8 }, [
                    ui.button({
                        width: 110,
                        height: 26,
                        radius: 0,
                        label: () => (copiedFlag.value ? "COPIED!" : "COPY JSON"),
                        bg: () => colors.value.accent,
                        color: () => colors.value.bg,
                        borderColor: () => colors.value.border,
                        onClick: () => {
                            const payload = JSON.stringify({ nodes, edges }, null, 2);
                            navigator.clipboard?.writeText(payload);
                            copiedFlag.set(true);
                        },
                    }),
                    ui.button({
                        width: 96,
                        height: 26,
                        radius: 0,
                        label: "CLOSE",
                        bg: () => colors.value.surface,
                        color: () => colors.value.text,
                        borderColor: () => colors.value.border,
                        onClick: () => modalOpen.set(false),
                    }),
                ]),
            ]),
        ]);
        return [topBar, workspace, dialog];
    });
    return app;
}
if (typeof window !== "undefined") {
    mountDemoApp();
}
