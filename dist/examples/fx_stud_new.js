import * as THREE from "three";
import { IridicApp, ui, signal, computed, IridicTheme, } from "../ui/index.js";
import { createExampleTheme, LIGHT_COLORS } from "./theme.js";
export async function mountVisualFxStudio() {
    const theme = createExampleTheme("light");
    const { colors } = theme;
    const app = await IridicApp.create({
        maxNodes: 32768,
        clearColor: LIGHT_COLORS.bg,
        theme: LIGHT_COLORS,
        seo: {
            title: "Iridic — Visual FX Multi-Plane Studio",
            description: "Scissored Three.js 3D stage composited with Canvas2D vector reticles and SoA UI.",
            selectionBg: "rgba(0, 0, 0, 0.25)",
            selectionColor: "#8d8d8d",
        },
    });
    const spinSpeed = signal(0.65);
    const particleSpread = signal(1.0);
    const showHudOverlay = signal(true);
    const ctrlW = signal(300);
    const stageW = signal(660);
    const stageH = signal(540);
    const hudTelemetry = computed(() => `PLANE 1: WEBGL/THREE | PLANE 2: CANVAS2D | FPS ${app.fps.value} (${app.frameTimeMs.value}ms)`);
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
                    text: "FX // 04",
                    accent: () => colors.value.accent,
                    textColor: () => colors.value.bg,
                }),
                ui.heading({
                    level: 1,
                    size: 13,
                    mono: true,
                    text: "MULTI-PLANE 3D & VECTOR COMPOSITOR STUDIO",
                    color: () => colors.value.text,
                }),
                ui.text({
                    size: 10,
                    mono: true,
                    seoPriority: "live",
                    text: hudTelemetry,
                    color: () => colors.value.text,
                }),
                theme.themeButton(app),
            ]),
        ]);
        const controlPane = ui.box({
            bg: () => colors.value.surface,
            borderColor: () => colors.value.border,
            borderWidth: 1,
        }, [
            ui.col({ x: 12, y: 12, gap: 10 }, [
                ui.heading({
                    level: 2,
                    size: 12,
                    mono: true,
                    text: "SHADER & STAGE PARAMETERS",
                    color: () => colors.value.text,
                }),
                ui.divider({
                    width: () => Math.max(180, ctrlW.value - 24),
                    color: () => colors.value.border,
                }),
                ui.text({
                    size: 10,
                    mono: true,
                    text: () => `ANGULAR VELOCITY: ${spinSpeed.value.toFixed(2)} rad/s`,
                    color: () => colors.value.text,
                }),
                ui.slider({
                    width: () => Math.max(180, ctrlW.value - 24),
                    min: 0.0,
                    max: 2.5,
                    value: spinSpeed,
                    accent: () => colors.value.accent,
                }),
                ui.text({
                    size: 10,
                    mono: true,
                    text: () => `PARTICLE FIELD SCALE: ${particleSpread.value.toFixed(2)}x`,
                    color: () => colors.value.text,
                }),
                ui.slider({
                    width: () => Math.max(180, ctrlW.value - 24),
                    min: 0.4,
                    max: 1.8,
                    value: particleSpread,
                    accent: () => colors.value.accent,
                }),
                ui.toggle({
                    checked: showHudOverlay,
                    label: "PLANE-2 VECTOR HUD",
                    accent: () => colors.value.accent,
                }),
                ui.divider({
                    width: () => Math.max(180, ctrlW.value - 24),
                    color: () => colors.value.border,
                }),
                ui.text({
                    size: 11,
                    wrap: true,
                    width: () => Math.max(180, ctrlW.value - 24),
                    text: "Three.js renders into a scissored viewport synced to the SoA layout box while Canvas2D draws crisp vector reticles directly on top.",
                    color: () => colors.value.text,
                }),
            ]),
        ]);
        // Plane 1: Scissored Three.js 3D Stage
        const threeViewportNode = ui.box({
            x: 12,
            y: 12,
            width: () => Math.max(220, stageW.value - 24),
            height: () => Math.max(220, stageH.value - 24),
            bg: "#00000000",
        });
        let wireMat = null;
        let ringMat = null;
        let pointsMat = null;
        let icosaMesh = null;
        let orbitalRing = null;
        let particleCloud = null;
        threeViewportNode.threeViewport = {
            fov: 45,
            near: 0.1,
            far: 100,
            setup: ({ scene, camera }) => {
                camera.position.set(0, 0.4, 4.4);
                camera.lookAt(0, 0, 0);
                const initPalette = colors.peek();
                scene.background = new THREE.Color(initPalette.bg);
                wireMat = new THREE.MeshBasicMaterial({
                    color: new THREE.Color(initPalette.text),
                    wireframe: true,
                });
                icosaMesh = new THREE.Mesh(new THREE.IcosahedronGeometry(1.15, 1), wireMat);
                scene.add(icosaMesh);
                const ringPts = [];
                for (let i = 0; i < 64; i++) {
                    const a = (i / 64) * Math.PI * 2;
                    ringPts.push(new THREE.Vector3(Math.cos(a) * 1.85, 0, Math.sin(a) * 1.85));
                }
                ringMat = new THREE.LineBasicMaterial({
                    color: new THREE.Color(initPalette.text),
                });
                orbitalRing = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(ringPts), ringMat);
                orbitalRing.rotation.x = 0.48;
                scene.add(orbitalRing);
                const count = 240;
                const positions = new Float32Array(count * 3);
                for (let i = 0; i < count; i++) {
                    const theta = i * 2.39996;
                    const r = 1.4 + (i / count) * 1.3;
                    positions[i * 3] = Math.cos(theta) * r;
                    positions[i * 3 + 1] = ((i % 19) - 9) * 0.14;
                    positions[i * 3 + 2] = Math.sin(theta) * r;
                }
                const pGeo = new THREE.BufferGeometry();
                pGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
                pointsMat = new THREE.PointsMaterial({
                    color: new THREE.Color(initPalette.text),
                    size: 0.045,
                });
                particleCloud = new THREE.Points(pGeo, pointsMat);
                scene.add(particleCloud);
                return () => {
                    icosaMesh?.geometry.dispose();
                    wireMat?.dispose();
                    orbitalRing?.geometry.dispose();
                    ringMat?.dispose();
                    particleCloud?.geometry.dispose();
                    pointsMat?.dispose();
                };
            },
            onFrame: ({ scene }, dt) => {
                const pal = colors.peek();
                if (scene.background instanceof THREE.Color) {
                    scene.background.set(pal.bg);
                }
                wireMat?.color.set(pal.text);
                ringMat?.color.set(pal.text);
                pointsMat?.color.set(pal.text);
                const spd = spinSpeed.peek();
                const spread = particleSpread.peek();
                if (icosaMesh) {
                    icosaMesh.rotation.y += dt * spd;
                    icosaMesh.rotation.x += dt * spd * 0.45;
                }
                if (orbitalRing) {
                    orbitalRing.rotation.z -= dt * spd * 0.6;
                }
                if (particleCloud) {
                    particleCloud.rotation.y -= dt * spd * 0.35;
                    particleCloud.scale.setScalar(spread);
                }
            },
        };
        // Plane 2: HiDPI Canvas2D CAD Reticle Overlay
        const vectorHudOverlay = ui.canvas({
            x: 12,
            y: 12,
            width: () => Math.max(220, stageW.value - 24),
            height: () => Math.max(220, stageH.value - 24),
            borderColor: () => colors.value.border,
            borderWidth: 1,
            draw: (ctx, b, t) => {
                if (!showHudOverlay.peek())
                    return;
                const ink = colors.value.text;
                ctx.save();
                ctx.strokeStyle = ink;
                ctx.lineWidth = 1;
                // Corner calibration brackets
                const m = 14;
                const len = 18;
                ctx.beginPath();
                ctx.moveTo(b.x + m, b.y + m + len);
                ctx.lineTo(b.x + m, b.y + m);
                ctx.lineTo(b.x + m + len, b.y + m);
                ctx.moveTo(b.x + b.w - m - len, b.y + m);
                ctx.lineTo(b.x + b.w - m, b.y + m);
                ctx.lineTo(b.x + b.w - m, b.y + m + len);
                ctx.moveTo(b.x + m, b.y + b.h - m - len);
                ctx.lineTo(b.x + m, b.y + b.h - m);
                ctx.lineTo(b.x + m + len, b.y + b.h - m);
                ctx.moveTo(b.x + b.w - m - len, b.y + b.h - m);
                ctx.lineTo(b.x + b.w - m, b.y + b.h - m);
                ctx.lineTo(b.x + b.w - m, b.y + b.h - m - len);
                ctx.stroke();
                // Bottom live harmonic waveform strip
                const waveY = b.y + b.h - 28;
                const spd = spinSpeed.peek();
                ctx.beginPath();
                for (let x = b.x + 48; x < b.x + b.w - 48; x += 4) {
                    const norm = (x - b.x) / Math.max(1, b.w);
                    const y = waveY + Math.sin(norm * 18 + t * (2 + spd * 4)) * 6;
                    if (x === b.x + 48)
                        ctx.moveTo(x, y);
                    else
                        ctx.lineTo(x, y);
                }
                ctx.stroke();
                ctx.fillStyle = ink;
                ctx.font = `700 10px ${IridicTheme.fonts.mono}`;
                ctx.fillText("PLANE-1 THREE.JS // PLANE-2 VECTOR HUD", b.x + 42, b.y + 22);
                ctx.restore();
            },
        });
        const stagePane = ui.box({
            bg: () => colors.value.surface,
            borderColor: () => colors.value.border,
            borderWidth: 1,
        }, [threeViewportNode, vectorHudOverlay]);
        const workspace = ui.splitPane({
            x: 14,
            y: 56,
            ratio: signal(0.31),
            onPaneResize: (w1, w2, h) => {
                ctrlW.set(w1);
                stageW.set(w2);
                stageH.set(h);
            },
        }, controlPane, stagePane);
        return [header, workspace];
    });
    return app;
}
if (typeof window !== "undefined") {
    mountVisualFxStudio();
}
