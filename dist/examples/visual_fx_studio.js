import * as THREE from "three";
import { IridicApp, ui } from "../ui/app.js";
import { signal } from "../ui/signals.js";
const FX_PRESETS = [
    {
        name: "LAMINAR FIELD",
        turbulence: 0.55,
        speed: 1.0,
        luminance: 0.85,
        ribbons: true,
        core3d: true,
    },
    {
        name: "VORTEX STORM",
        turbulence: 1.25,
        speed: 1.65,
        luminance: 1.0,
        ribbons: true,
        core3d: true,
    },
    {
        name: "HARMONIC WAVE",
        turbulence: 0.35,
        speed: 0.85,
        luminance: 0.75,
        ribbons: true,
        core3d: false,
    },
    {
        name: "CAD MONOLITH",
        turbulence: 0.2,
        speed: 0.6,
        luminance: 0.65,
        ribbons: false,
        core3d: true,
    },
];
async function bootVisualFxStudio() {
    const app = await IridicApp.create({
        clearColor: "#000000",
        seo: {
            title: "Iridic Visual FX Studio — Generative Particle & Wireframe Compositor",
            description: "Real-time multi-layer visual effects showcase built with Iridic: flow-field particles, harmonic ribbons, toggleable 3D wireframe geometry, and highlightable text.",
            keywords: ["Iridic", "Visual Effects", "Particles", "Canvas2D", "Three.js", "WebGPU"],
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
    // Reactive FX Parameters (Pure #000000 & #8d8d8d brand palette)
    const activePreset = signal("LAMINAR FIELD");
    const turbulence = signal(0.55);
    const flowSpeed = signal(1.0);
    const luminanceGain = signal(0.85);
    const particleDensity = signal(1.0);
    const enable3dCore = signal(true);
    const enableRibbons = signal(true);
    const gridOverlay = signal(true);
    // Pointer attractor & shockwave state
    let pointerX = -9999;
    let pointerY = -9999;
    let pointerActive = false;
    let shockwaveTime = -10;
    let shockwaveX = 0;
    let shockwaveY = 0;
    const applyPreset = (p) => {
        activePreset.set(p.name);
        turbulence.set(p.turbulence);
        flowSpeed.set(p.speed);
        luminanceGain.set(p.luminance);
        enableRibbons.set(p.ribbons);
        enable3dCore.set(p.core3d);
    };
    // Pre-allocated Particle Pool
    const MAX_PARTICLES = 420;
    const particles = Array.from({ length: MAX_PARTICLES }, (_, i) => ({
        x: Math.random() * 1200,
        y: Math.random() * 800,
        vx: 0,
        vy: 0,
        life: Math.random() * 4,
        maxLife: 2.5 + (i % 5) * 0.65,
        size: 1.0 + (i % 3) * 0.55,
        luminance: 0.45 + ((i * 29) % 55) / 100,
    }));
    const respawnParticle = (p, w, h) => {
        p.x = Math.random() * Math.max(10, w);
        p.y = Math.random() * Math.max(10, h);
        p.vx = 0;
        p.vy = 0;
        p.life = 0;
        p.maxLife = 2.4 + Math.random() * 2.6;
    };
    // Top Header Bar (Explicit non-overlapping widths & pure #000000 / #8d8d8d brand styling)
    const headerBar = ui.box({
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
            width: 126,
            height: 22,
            text: "VISUAL FX STUDIO",
            accent: "#8d8d8d",
            textColor: "#000000",
            radius: 0,
        }),
        ui.heading({
            x: 148,
            y: 6,
            width: 400,
            height: 24,
            text: "MULTI-PLANE PARTICLE & WIREFRAME COMPOSITOR",
            level: 1,
            size: 12,
            mono: true,
            color: "#d4d4d4",
        }),
        ui.text({
            x: () => Math.max(558, winW.value - 300),
            y: 9,
            width: 260,
            height: 18,
            text: () => `${app.fps.value} FPS // ${app.frameTimeMs.value} ms // ${app.stats.value.backend}`,
            size: 10,
            mono: true,
            align: "right",
            color: "#8d8d8d",
            seoPriority: "live",
        }),
    ]);
    // Left FX Stage
    const stageWidth = () => Math.max(360, Math.floor((winW.value - 36) * 0.68));
    const stageHeight = () => Math.max(380, winH.value - 66);
    // Optional 3D Geodesic Core Node (Monochrome #8d8d8d & #ffffff wireframe)
    const threeCoreNode = ui.box({
        x: 0,
        y: 0,
        width: stageWidth,
        height: stageHeight,
        bg: "#00000000",
        visible: () => enable3dCore.value,
    });
    let wireframeMesh = null;
    let corePoints = null;
    threeCoreNode.threeViewport = {
        fov: 46,
        setup: ({ scene, camera }) => {
            camera.position.set(0, 0, 5.4);
            const ico = new THREE.IcosahedronGeometry(1.65, 2);
            const edges = new THREE.EdgesGeometry(ico);
            const lineMat = new THREE.LineBasicMaterial({
                color: 0x8d8d8d,
                transparent: true,
                opacity: 0.48,
            });
            wireframeMesh = new THREE.LineSegments(edges, lineMat);
            scene.add(wireframeMesh);
            const ptsMat = new THREE.PointsMaterial({
                color: 0xd4d4d4,
                size: 0.04,
                transparent: true,
                opacity: 0.85,
            });
            corePoints = new THREE.Points(ico, ptsMat);
            scene.add(corePoints);
            return () => {
                ico.dispose();
                edges.dispose();
                lineMat.dispose();
                ptsMat.dispose();
            };
        },
        onFrame: (_ctx, dt, elapsed) => {
            if (!wireframeMesh || !corePoints)
                return;
            const spd = flowSpeed.peek();
            const turb = turbulence.peek();
            const lum = luminanceGain.peek();
            wireframeMesh.rotation.y += dt * 0.36 * spd;
            wireframeMesh.rotation.x += dt * 0.2 * spd;
            const pulse = 1 + Math.sin(elapsed * 2.2 * spd) * 0.07 * turb;
            wireframeMesh.scale.setScalar(pulse);
            corePoints.rotation.copy(wireframeMesh.rotation);
            corePoints.scale.setScalar(pulse * 1.02);
            const mat = wireframeMesh.material;
            mat.opacity = 0.22 + lum * 0.42;
        },
    };
    // Canvas2D Monochrome CAD Grid, Harmonic Ribbons, Flow Particles & Shockwave Layer
    const fxCanvasNode = ui.canvas({
        x: 0,
        y: 0,
        width: stageWidth,
        height: stageHeight,
        clip: true,
        draw: (ctx, b, t) => {
            const turb = turbulence.peek();
            const spd = flowSpeed.peek();
            const lum = luminanceGain.peek();
            const activeCount = Math.floor(MAX_PARTICLES * particleDensity.peek());
            ctx.save();
            ctx.translate(b.x, b.y);
            // CAD Crosshair & Subtle Architectural Grid
            if (gridOverlay.peek()) {
                ctx.strokeStyle = "rgba(141, 141, 141, 0.10)";
                ctx.lineWidth = 1;
                const step = 48;
                ctx.beginPath();
                for (let gx = step; gx < b.w; gx += step) {
                    ctx.moveTo(gx, 0);
                    ctx.lineTo(gx, b.h);
                }
                for (let gy = step; gy < b.h; gy += step) {
                    ctx.moveTo(0, gy);
                    ctx.lineTo(b.w, gy);
                }
                ctx.stroke();
                // Center reticle
                const cx = b.w * 0.5;
                const cy = b.h * 0.5;
                ctx.strokeStyle = "rgba(141, 141, 141, 0.25)";
                ctx.beginPath();
                ctx.moveTo(cx - 14, cy);
                ctx.lineTo(cx + 14, cy);
                ctx.moveTo(cx, cy - 14);
                ctx.lineTo(cx, cy + 14);
                ctx.stroke();
            }
            // Harmonic Wave Ribbons (#8d8d8d / #d4d4d4)
            if (enableRibbons.peek()) {
                for (let r = 0; r < 4; r++) {
                    const alpha = (0.14 + lum * 0.22) * (1 - r * 0.14);
                    ctx.strokeStyle =
                        r === 0
                            ? `rgba(220, 220, 220, ${alpha.toFixed(3)})`
                            : `rgba(141, 141, 141, ${alpha.toFixed(3)})`;
                    ctx.lineWidth = r === 0 ? 1.5 : 1.0;
                    ctx.beginPath();
                    const steps = 64;
                    for (let s = 0; s <= steps; s++) {
                        const u = s / steps;
                        const px = u * b.w;
                        const wave1 = Math.sin(u * 5.0 + t * spd * 1.4 + r * 1.1) * (28 * turb + 8);
                        const wave2 = Math.cos(u * 9.0 - t * spd * 0.9 + r * 0.7) * (16 * turb);
                        const py = b.h * 0.5 + wave1 + wave2 + (r - 1.5) * 14;
                        if (s === 0)
                            ctx.moveTo(px, py);
                        else
                            ctx.lineTo(px, py);
                    }
                    ctx.stroke();
                }
            }
            // Flow-Field Particles with Cursor Vortex & Click Shockwave
            const dtSim = 0.016 * spd;
            const shockAge = t - shockwaveTime;
            for (let i = 0; i < activeCount; i++) {
                const p = particles[i];
                p.life += 0.016;
                if (p.life >= p.maxLife || p.x < -20 || p.x > b.w + 20 || p.y < -20 || p.y > b.h + 20) {
                    respawnParticle(p, b.w, b.h);
                }
                const angle = (Math.sin(p.x * 0.0045 + t * 0.6) + Math.cos(p.y * 0.0045 - t * 0.5)) *
                    Math.PI *
                    (0.6 + turb * 1.4);
                p.vx = p.vx * 0.92 + Math.cos(angle) * 28 * dtSim;
                p.vy = p.vy * 0.92 + Math.sin(angle) * 28 * dtSim;
                if (pointerActive) {
                    const dx = pointerX - p.x;
                    const dy = pointerY - p.y;
                    const distSq = dx * dx + dy * dy;
                    if (distSq > 25 && distSq < 48000) {
                        const inv = 1 / Math.sqrt(distSq);
                        p.vx += (dx * inv * 18 - dy * inv * 14) * dtSim;
                        p.vy += (dy * inv * 18 + dx * inv * 14) * dtSim;
                    }
                }
                if (shockAge >= 0 && shockAge < 0.75) {
                    const sdx = p.x - shockwaveX;
                    const sdy = p.y - shockwaveY;
                    const sdist = Math.sqrt(sdx * sdx + sdy * sdy) + 1;
                    const ringRadius = shockAge * 480;
                    if (Math.abs(sdist - ringRadius) < 42) {
                        p.vx += (sdx / sdist) * 14;
                        p.vy += (sdy / sdist) * 14;
                    }
                }
                const prevX = p.x;
                const prevY = p.y;
                p.x += p.vx;
                p.y += p.vy;
                const lifeAlpha = Math.sin((p.life / p.maxLife) * Math.PI);
                const alpha = Math.max(0, Math.min(1, lifeAlpha * p.luminance * (0.35 + lum * 0.65)));
                const gray = Math.round(141 + p.luminance * 114);
                ctx.strokeStyle = `rgba(${gray}, ${gray}, ${gray}, ${alpha.toFixed(3)})`;
                ctx.lineWidth = p.size;
                ctx.beginPath();
                ctx.moveTo(prevX, prevY);
                ctx.lineTo(p.x, p.y);
                ctx.stroke();
            }
            // Render expanding click shockwave ring
            if (shockAge >= 0 && shockAge < 0.75) {
                const ringR = shockAge * 480;
                const ringAlpha = (1 - shockAge / 0.75) * 0.65;
                ctx.strokeStyle = `rgba(212, 212, 212, ${ringAlpha.toFixed(3)})`;
                ctx.lineWidth = 1.5;
                ctx.beginPath();
                ctx.arc(shockwaveX, shockwaveY, ringR, 0, Math.PI * 2);
                ctx.stroke();
            }
            ctx.restore();
        },
    });
    // Highlightable Info Overlay Card pinned to bottom-left of FX Stage
    const stageCaptionCard = ui.box({
        x: 16,
        y: () => stageHeight() - 102,
        width: () => Math.min(440, stageWidth() - 32),
        height: 86,
        bg: "#000000e6",
        borderColor: "#8d8d8d",
        borderWidth: 1,
        radius: 0,
    }, [
        ui.heading({
            x: 12,
            y: 10,
            text: () => `PRESET // ${activePreset.value}`,
            level: 2,
            size: 12,
            mono: true,
            color: "#d4d4d4",
        }),
        ui.text({
            x: 12,
            y: 34,
            width: () => Math.min(414, stageWidth() - 56),
            height: 42,
            text: "Move cursor across the stage for vortex attraction, or click anywhere to emit a shockwave. All text remains highlightable.",
            size: 11.5,
            color: "#8d8d8d",
            wrap: true,
        }),
    ]);
    const fxStageBox = ui.box({
        width: stageWidth,
        height: stageHeight,
        bg: "#000000",
        borderColor: "#8d8d8d",
        borderWidth: 1,
        radius: 0,
        clip: true,
        onPointerMove: (ev) => {
            pointerX = ev.localX;
            pointerY = ev.localY;
            pointerActive = true;
        },
        onPointerLeave: () => {
            pointerActive = false;
        },
        onPointerDown: (ev) => {
            shockwaveX = ev.localX;
            shockwaveY = ev.localY;
            shockwaveTime = performance.now() / 1000 - app.startTime / 1000;
        },
    }, [threeCoreNode, fxCanvasNode, stageCaptionCard]);
    // Right Control Deck (Pure #000000 & #8d8d8d Brand Palette)
    const deckWidth = () => Math.max(260, winW.value - 36 - stageWidth());
    const controlDeck = ui.box({
        width: deckWidth,
        height: stageHeight,
        bg: "#000000",
        borderColor: "#8d8d8d",
        borderWidth: 1,
        radius: 0,
        clip: true,
        seoTag: "aside",
    }, [
        ui.col({ x: 18, y: 18, width: () => deckWidth() - 36, gap: 11 }, [
            ui.heading({
                text: "FX PRESETS & PARAMETERS",
                level: 2,
                size: 12,
                mono: true,
                color: "#d4d4d4",
            }),
            ui.row({ width: () => deckWidth() - 36, height: 28, gap: 6 }, [
                ui.button({
                    width: 114,
                    height: 26,
                    label: "LAMINAR FIELD",
                    bg: () => (activePreset.value === "LAMINAR FIELD" ? "#8d8d8d" : "#000000"),
                    borderColor: "#8d8d8d",
                    color: () => (activePreset.value === "LAMINAR FIELD" ? "#000000" : "#8d8d8d"),
                    radius: 0,
                    onClick: () => applyPreset(FX_PRESETS[0]),
                }),
                ui.button({
                    width: 114,
                    height: 26,
                    label: "VORTEX STORM",
                    bg: () => (activePreset.value === "VORTEX STORM" ? "#8d8d8d" : "#000000"),
                    borderColor: "#8d8d8d",
                    color: () => (activePreset.value === "VORTEX STORM" ? "#000000" : "#8d8d8d"),
                    radius: 0,
                    onClick: () => applyPreset(FX_PRESETS[1]),
                }),
            ]),
            ui.row({ width: () => deckWidth() - 36, height: 28, gap: 6 }, [
                ui.button({
                    width: 114,
                    height: 26,
                    label: "HARMONIC WAVE",
                    bg: () => (activePreset.value === "HARMONIC WAVE" ? "#8d8d8d" : "#000000"),
                    borderColor: "#8d8d8d",
                    color: () => (activePreset.value === "HARMONIC WAVE" ? "#000000" : "#8d8d8d"),
                    radius: 0,
                    onClick: () => applyPreset(FX_PRESETS[2]),
                }),
                ui.button({
                    width: 114,
                    height: 26,
                    label: "CAD MONOLITH",
                    bg: () => (activePreset.value === "CAD MONOLITH" ? "#8d8d8d" : "#000000"),
                    borderColor: "#8d8d8d",
                    color: () => (activePreset.value === "CAD MONOLITH" ? "#000000" : "#8d8d8d"),
                    radius: 0,
                    onClick: () => applyPreset(FX_PRESETS[3]),
                }),
            ]),
            ui.divider({ width: () => deckWidth() - 36, color: "#333333" }),
            ui.text({
                text: () => `TURBULENCE: ${turbulence.value.toFixed(2)}`,
                size: 10.5,
                mono: true,
                color: "#8d8d8d",
            }),
            ui.slider({
                value: turbulence,
                min: 0,
                max: 1.5,
                step: 0.02,
                width: () => deckWidth() - 36,
                accent: "#8d8d8d",
            }),
            ui.text({
                text: () => `FLOW VELOCITY: ${flowSpeed.value.toFixed(2)}x`,
                size: 10.5,
                mono: true,
                color: "#8d8d8d",
            }),
            ui.slider({
                value: flowSpeed,
                min: 0.1,
                max: 2.5,
                step: 0.05,
                width: () => deckWidth() - 36,
                accent: "#8d8d8d",
            }),
            ui.text({
                text: () => `LUMINANCE GAIN: ${Math.round(luminanceGain.value * 100)}%`,
                size: 10.5,
                mono: true,
                color: "#8d8d8d",
            }),
            ui.slider({
                value: luminanceGain,
                min: 0.15,
                max: 1.2,
                step: 0.02,
                width: () => deckWidth() - 36,
                accent: "#8d8d8d",
            }),
            ui.text({
                text: () => `PARTICLE DENSITY: ${Math.round(particleDensity.value * MAX_PARTICLES)} NODES`,
                size: 10.5,
                mono: true,
                color: "#8d8d8d",
            }),
            ui.slider({
                value: particleDensity,
                min: 0.1,
                max: 1.0,
                step: 0.02,
                width: () => deckWidth() - 36,
                accent: "#8d8d8d",
            }),
            ui.divider({ width: () => deckWidth() - 36, color: "#333333" }),
            ui.toggle({
                checked: enableRibbons,
                label: "HARMONIC WAVE RIBBONS",
                width: () => deckWidth() - 36,
                accent: "#8d8d8d",
            }),
            ui.toggle({
                checked: enable3dCore,
                label: "THREE.JS GEODESIC CORE",
                width: () => deckWidth() - 36,
                accent: "#8d8d8d",
            }),
            ui.toggle({
                checked: gridOverlay,
                label: "ARCHITECTURAL CAD GRID",
                width: () => deckWidth() - 36,
                accent: "#8d8d8d",
            }),
            ui.button({
                width: () => deckWidth() - 36,
                height: 30,
                label: "TRIGGER SHOCKWAVE IMPULSE",
                bg: "#000000",
                borderColor: "#8d8d8d",
                color: "#d4d4d4",
                radius: 0,
                onClick: () => {
                    shockwaveX = stageWidth() * 0.5;
                    shockwaveY = stageHeight() * 0.5;
                    shockwaveTime = performance.now() / 1000 - app.startTime / 1000;
                },
            }),
        ]),
    ]);
    const mainSplit = ui.splitPane({
        x: 14,
        y: 54,
        ratio: signal(0.68),
        minRatio: 0.5,
        maxRatio: 0.8,
    }, fxStageBox, controlDeck);
    app.mount(() => [headerBar, mainSplit]);
}
bootVisualFxStudio().catch(console.error);
