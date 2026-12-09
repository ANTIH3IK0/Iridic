import * as THREE from "three";
import { AnchorFlags, BackendMode, NodeFlags } from "../bridge/index.js";
import {
  iridicDesktop,
  type SystemTelemetry,
} from "../desktop/desktop_api.js";
import { DesktopTitleBar } from "../desktop/titlebar.js";
import {
  computed,
  createContextKey,
  defineBehavior,
  defineComponent,
  getComponentHandle,
  IridicApp,
  IridicTheme,
  ReactiveProp,
  ReadonlySignal,
  resolveColor,
  Signal,
  signal,
} from "../ui/index.js";

/* ============================================================================
 * STRICT TWO-COLOR SYSTEM (#000000 & #8d8d8d ONLY) + DARK/LIGHT POLARITY
 * ========================================================================== */
const lightMode = signal(false);

const C = {
  get black() {
    return lightMode.value ? "#8d8d8d" : "#000000";
  },
  get grey() {
    return lightMode.value ? "#000000" : "#8d8d8d";
  },
  clear: "#00000000",
  get greyAlpha12() {
    return lightMode.value
      ? "rgba(0, 0, 0, 0.12)"
      : "rgba(141, 141, 141, 0.12)";
  },
  get greyAlpha25() {
    return lightMode.value
      ? "rgba(0, 0, 0, 0.25)"
      : "rgba(141, 141, 141, 0.25)";
  },
  get greyAlpha45() {
    return lightMode.value
      ? "rgba(0, 0, 0, 0.45)"
      : "rgba(141, 141, 141, 0.45)";
  },
  get hexBlack() {
    return lightMode.value ? 0x8d8d8d : 0x000000;
  },
  get hexGrey() {
    return lightMode.value ? 0x000000 : 0x8d8d8d;
  },
};

const themeBg = computed(() => C.black);
const themeFg = computed(() => C.grey);

type SwarmMode = "LATTICE" | "HELIX" | "VORTEX" | "SINGULARITY";
type MeshKind = "MONOLITH" | "KNOT" | "GYRO" | "CRYSTAL";
type CameraPreset = "FREE" | "ISO" | "TOP" | "MACRO";

/* ============================================================================
 * HIERARCHICAL CONTEXT DI & COMPOSABLE BEHAVIORS
 * ========================================================================== */
interface WorkstationBus {
  shockPulse: Signal<number>;
  vecX: Signal<number>;
  vecY: Signal<number>;
}

const WorkstationBusKey = createContextKey<WorkstationBus>("WorkstationBus");

/** Reusable behavior: exponential decay of a pulse signal on every frame */
const usePulseDecay = defineBehavior<{
  pulse: Signal<number>;
  rate?: number;
}>((ctx, opts) => {
  const rate = opts.rate ?? 1.8;
  ctx.onFrame((dt) => {
    const cur = opts.pulse.peek();
    if (cur > 0.001) {
      opts.pulse.set(Math.max(0, cur - dt * rate));
    }
  });
});

interface InertialOrbitState {
  yaw: number;
  pitch: number;
  velYaw: number;
  velPitch: number;
  zoom: number;
  dragging: boolean;
  downX: number;
  downY: number;
  lastX: number;
  lastY: number;
}

/* ============================================================================
 * COMPONENT 1: SquareActuator (Classified by Polarity, Border & Hatching)
 * ========================================================================== */
type ActuatorClass = "mode" | "action" | "utility";

interface SquareActuatorProps {
  label: string | (() => string);
  active?: () => boolean;
  classification?: ActuatorClass;
  width: ReactiveProp<number>;
  height?: number;
  onClick: () => void;
}

const SquareActuator = defineComponent<SquareActuatorProps>((props, ctx) => {
  const h = props.height ?? 30;
  const cls = props.classification ?? "mode";
  const hovered = ctx.signal(false);
  const isActive = () => (props.active ? props.active() : false);

  const bgSig = computed(() => (isActive() ? C.grey : C.black));
  const fgSig = computed(() => (isActive() ? C.black : C.grey));
  const labelProp =
    typeof props.label === "function" ? computed(props.label) : props.label;

  const root = ctx.setRoot(
    ctx.box({
      width: props.width,
      height: h,
      radius: 0,
      bg: bgSig,
      borderColor: themeFg,
      borderWidth: cls === "action" ? 2 : 1,
      interactive: true,
      onClick: (ev) => {
        props.onClick();
        ev.stopPropagation();
      },
      onPointerMove: () => hovered.set(true),
      onPointerLeave: () => hovered.set(false),
    })
  );

  ctx.onCanvasDraw((c, b) => {
    const active = isActive();
    if (cls === "action") {
      c.strokeStyle = active ? C.black : C.grey;
      c.lineWidth = 1;
      c.strokeRect(b.x + 3.5, b.y + 3.5, b.w - 7, b.h - 7);
    } else if (cls === "utility") {
      c.strokeStyle = active ? C.black : C.greyAlpha45;
      c.lineWidth = 1;
      c.beginPath();
      c.moveTo(b.x + 1, b.y + 7);
      c.lineTo(b.x + 7, b.y + 1);
      c.moveTo(b.x + b.w - 7, b.y + b.h - 1);
      c.lineTo(b.x + b.w - 1, b.y + b.h - 7);
      c.stroke();
    }

    if (hovered.peek() && !active) {
      c.strokeStyle = C.grey;
      c.lineWidth = 2;
      c.strokeRect(b.x + 1, b.y + 1, b.w - 2, b.h - 2);
    }
  }, root);

  const labelNode = ctx.text({
    width: props.width,
    height: h,
    text: labelProp,
    color: fgSig,
    size: cls === "action" ? 10 : 9,
    weight: cls === "action" ? 800 : 700,
    mono: true,
    align: "center",
  });

  root.add(labelNode);
  return root;
}, "SquareActuator");

/** Specialized variant via .withDefaults() */
const PrimaryActionButton = SquareActuator.withDefaults(
  { classification: "action", height: 30 },
  "PrimaryActionButton"
);

/* ============================================================================
 * COMPONENT 2: SquareVernierDial + .extend() OverdriveVernierDial
 * ========================================================================== */
interface VernierDialProps {
  label: string;
  unit: string;
  value: Signal<number>;
  defaultValue: number;
  min: number;
  max: number;
  step?: number;
  width: ReactiveProp<number>;
}

const SquareVernierDial = defineComponent<VernierDialProps>((props, ctx) => {
  const totalH = 104;
  const dialH = 64;
  let dragging = false;
  let startY = 0;
  let startVal = props.value.peek();
  let lastClickTime = 0;

  const root = ctx.setRoot(
    ctx.col(
      {
        width: props.width,
        height: totalH,
        bg: themeBg,
        borderColor: themeFg,
        borderWidth: 1,
        radius: 0,
        gap: 2,
        interactive: true,
        onPointerDown: (ev) => {
          const now = performance.now();
          if (now - lastClickTime < 260) {
            props.value.set(props.defaultValue);
            lastClickTime = 0;
            return;
          }
          lastClickTime = now;
          dragging = true;
          startY = ev.y;
          startVal = props.value.peek();
          ev.stopPropagation();
        },
        onPointerMove: (ev) => {
          if (!dragging || (ev.buttons & 1) === 0) {
            dragging = false;
            return;
          }
          const delta = (startY - ev.y) / 135;
          const span = props.max - props.min;
          let next = startVal + delta * span;
          if (props.step && props.step > 0) {
            next = Math.round(next / props.step) * props.step;
          }
          props.value.set(Math.max(props.min, Math.min(props.max, next)));
        },
        onPointerUp: () => {
          dragging = false;
        },
        onWheel: (ev) => {
          const span = props.max - props.min;
          const inc = props.step && props.step > 0 ? props.step : span * 0.025;
          const next = props.value.peek() - Math.sign(ev.deltaY) * inc;
          props.value.set(Math.max(props.min, Math.min(props.max, next)));
          ev.stopPropagation();
        },
      },
      [
        ctx.text({
          y: 7,
          width: props.width,
          height: 13,
          text: props.label,
          color: themeFg,
          size: 9,
          weight: 800,
          mono: true,
          align: "center",
        }),
        ctx.canvas({
          width: props.width,
          height: dialH,
          bg: C.clear,
          radius: 0,
          draw: (c, b) => {
            const cx = b.x + b.w * 0.5;
            const cy = b.y + b.h * 0.5;
            const r = Math.min(b.w, b.h) * 0.34;
            const norm =
              (props.value.peek() - props.min) /
              Math.max(1e-6, props.max - props.min);

            const startAng = Math.PI * 0.75;
            const endAng = Math.PI * 2.25;
            const activeAng = startAng + norm * (endAng - startAng);

            for (let i = 0; i <= 24; i++) {
              const t = i / 24;
              const ang = startAng + t * (endAng - startAng);
              const lit = t <= norm + 0.001;
              c.beginPath();
              c.strokeStyle = lit ? C.grey : C.greyAlpha25;
              c.lineWidth = i % 6 === 0 ? 2 : 1;
              const r0 = r + 4;
              const r1 = r + (i % 6 === 0 ? 9 : 6);
              c.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0);
              c.lineTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
              c.stroke();
            }

            const boxR = r * 0.88;
            c.fillStyle = C.black;
            c.fillRect(cx - boxR, cy - boxR, boxR * 2, boxR * 2);
            c.strokeStyle = C.grey;
            c.lineWidth = dragging ? 2 : 1;
            c.strokeRect(cx - boxR, cy - boxR, boxR * 2, boxR * 2);

            c.fillStyle = C.grey;
            c.fillRect(cx - 2, cy - 2, 4, 4);

            c.beginPath();
            c.strokeStyle = C.grey;
            c.lineWidth = 2;
            c.moveTo(cx, cy);
            c.lineTo(
              cx + Math.cos(activeAng) * (boxR * 0.85),
              cy + Math.sin(activeAng) * (boxR * 0.85)
            );
            c.stroke();
          },
        }),
        ctx.text({
          width: props.width,
          height: 14,
          text: computed(() => `${props.value.value.toFixed(2)}${props.unit}`),
          color: themeFg,
          size: 10,
          weight: 700,
          mono: true,
          align: "center",
        }),
      ]
    )
  );

  return root;
}, "SquareVernierDial");

/** Extended via .extend(): adds threshold overdrive double-frame + imperative pulse handle */
const OverdriveVernierDial = SquareVernierDial.extend<
  { threshold: number },
  { pulse: () => void }
>((props, ctx, superRender) => {
  const root = superRender(props);
  const flash = ctx.signal(0);
  ctx.use(usePulseDecay, { pulse: flash, rate: 2.2 });

  ctx.onCanvasDraw((c, b) => {
    const over = props.value.peek() >= props.threshold;
    const f = flash.peek();
    if (over || f > 0.01) {
      c.strokeStyle = C.grey;
      c.lineWidth = 2;
      c.strokeRect(b.x + 2, b.y + 2, b.w - 4, b.h - 4);
      c.fillStyle = C.grey;
      c.fillRect(b.x + b.w - 9, b.y + 3, 6, 6);
    }
  }, root, "over");

  ctx.expose({
    pulse: () => flash.set(1.0),
  });

  return root;
}, "OverdriveVernierDial");

/* ============================================================================
 * COMPONENT 3: SquareRockerSwitch (Zero Rounding, Polarity Inversion)
 * ========================================================================== */
interface RockerSwitchProps {
  checked: Signal<boolean>;
  label: string;
  width: ReactiveProp<number>;
}

const SquareRockerSwitch = defineComponent<RockerSwitchProps>((props, ctx) => {
  const trackW = 40;
  const trackH = 20;
  const knobSize = 12;

  const resolveNum = (p: ReactiveProp<number>): number =>
    typeof p === "number" ? p : typeof p === "function" ? p() : p.value;

  const root = ctx.setRoot(
    ctx.row({
      width: props.width,
      height: 30,
      bg: themeBg,
      borderColor: themeFg,
      borderWidth: 1,
      radius: 0,
      gap: 10,
      interactive: true,
      onClick: (ev) => {
        props.checked.update((v) => !v);
        ev.stopPropagation();
      },
    })
  );

  const track = ctx.box({
    x: 8,
    y: 5,
    width: trackW,
    height: trackH,
    radius: 0,
    bg: computed(() => (props.checked.value ? C.grey : C.black)),
    borderColor: themeFg,
    borderWidth: 1,
  });

  const knob = ctx.box({
    x: 3,
    y: 3,
    width: knobSize,
    height: knobSize,
    radius: 0,
    bg: computed(() => (props.checked.value ? C.black : C.grey)),
  });

  const lbl = ctx.text({
    y: 5,
    width: computed(() => Math.max(60, resolveNum(props.width) - trackW - 24)),
    height: 20,
    text: computed(() => `${props.checked.value ? "[ON]" : "[OFF]"} ${props.label}`),
    color: themeFg,
    size: 9,
    weight: 700,
    mono: true,
  });

  track.add(knob);
  root.add(track, lbl);

  ctx.onAfterLayout(() => {
    const isOn = props.checked.peek();
    const { soa } = ctx;
    const tx = soa.posX[track.id];
    const ty = soa.posY[track.id];
    const offX = isOn ? trackW - knobSize - 3 : 3;
    const targetX = tx + offX;
    soa.offsetX[knob.id] = offX;
    soa.offsetY[knob.id] = 3;
    soa.posX[knob.id] = targetX;
    soa.posY[knob.id] = ty + 3;
    soa.targetX[knob.id] = targetX;
    soa.targetY[knob.id] = ty + 3;
  });

  return root;
}, "SquareRockerSwitch");

/* ============================================================================
 * COMPONENT 4: SquareVectorPad (2D Gravimetric & Studio Lighting Vector)
 * ========================================================================== */
interface VectorPadProps {
  vecX: Signal<number>;
  vecY: Signal<number>;
  width: number;
  height: number;
}

const SquareVectorPad = defineComponent<VectorPadProps>((props, ctx) => {
  let dragging = false;

  const updateVec = (localX: number, localY: number, bw: number, bh: number) => {
    const nx = Math.max(-1, Math.min(1, (localX / Math.max(1, bw)) * 2 - 1));
    const ny = Math.max(-1, Math.min(1, (localY / Math.max(1, bh)) * 2 - 1));
    props.vecX.set(nx);
    props.vecY.set(ny);
  };

  const root = ctx.setRoot(
    ctx.canvas({
      width: props.width,
      height: props.height,
      bg: themeBg,
      borderColor: themeFg,
      borderWidth: 1,
      radius: 0,
      interactive: true,
      onPointerDown: (ev) => {
        dragging = true;
        const b = root.getBounds();
        updateVec(ev.localX, ev.localY, b.w, b.h);
        ev.stopPropagation();
      },
      onPointerMove: (ev) => {
        if (!dragging || (ev.buttons & 1) === 0) {
          dragging = false;
          return;
        }
        const b = root.getBounds();
        updateVec(ev.localX, ev.localY, b.w, b.h);
      },
      onPointerUp: () => {
        dragging = false;
      },
      draw: (c, b) => {
        const cx = b.x + b.w * 0.5;
        const cy = b.y + b.h * 0.5;

        c.strokeStyle = C.greyAlpha25;
        c.lineWidth = 1;
        c.beginPath();
        c.moveTo(cx, b.y + 8);
        c.lineTo(cx, b.y + b.h - 8);
        c.moveTo(b.x + 8, cy);
        c.lineTo(b.x + b.w - 8, cy);
        c.stroke();

        const s1 = Math.min(b.w, b.h) * 0.22;
        const s2 = Math.min(b.w, b.h) * 0.4;
        c.strokeRect(cx - s1, cy - s1, s1 * 2, s1 * 2);
        c.strokeRect(cx - s2, cy - s2, s2 * 2, s2 * 2);

        const vx = props.vecX.peek();
        const vy = props.vecY.peek();
        const px = cx + vx * (b.w * 0.4);
        const py = cy + vy * (b.h * 0.4);

        c.beginPath();
        c.strokeStyle = C.greyAlpha45;
        c.lineWidth = 1;
        c.moveTo(cx, cy);
        c.lineTo(px, py);
        c.stroke();

        c.strokeStyle = C.grey;
        c.lineWidth = 1.5;
        c.strokeRect(px - 6, py - 6, 12, 12);
        c.fillStyle = C.grey;
        c.fillRect(px - 2, py - 2, 4, 4);

        c.fillStyle = C.grey;
        c.font = `700 8px ${IridicTheme.fonts.mono}`;
        c.fillText("XY VECTOR", b.x + 8, b.y + 12);
        c.fillText(
          `${vx >= 0 ? "+" : ""}${vx.toFixed(2)} ${vy >= 0 ? "+" : ""}${vy.toFixed(2)}`,
          b.x + 8,
          b.y + b.h - 7
        );
      },
    })
  );

  return root;
}, "SquareVectorPad");

/* ============================================================================
 * COMPONENT 5: SquareHarmonicScope (44-Band FFT + Carrier Trace)
 * ========================================================================== */
interface HarmonicScopeProps {
  width: ReactiveProp<number>;
  height: number;
  spinSpeed: Signal<number>;
  morphAmp: Signal<number>;
}

const SquareHarmonicScope = defineComponent<HarmonicScopeProps>((props, ctx) => {
  const peaks = new Float32Array(44);
  const bus = ctx.inject(WorkstationBusKey);

  const root = ctx.setRoot(
    ctx.canvas({
      width: props.width,
      height: props.height,
      bg: themeBg,
      borderColor: themeFg,
      borderWidth: 1,
      radius: 0,
      interactive: true,
      onPointerDown: (ev) => {
        bus?.shockPulse.set(1.0);
        ev.stopPropagation();
      },
      draw: (c, b, t) => {
        c.strokeStyle = C.greyAlpha12;
        c.lineWidth = 1;
        for (let gx = 32; gx < b.w; gx += 32) {
          c.beginPath();
          c.moveTo(b.x + gx, b.y);
          c.lineTo(b.x + gx, b.y + b.h);
          c.stroke();
        }
        c.beginPath();
        c.moveTo(b.x, b.y + b.h * 0.54);
        c.lineTo(b.x + b.w, b.y + b.h * 0.54);
        c.stroke();

        const bars = peaks.length;
        const barSlot = (b.w - 20) / bars;
        const speed = props.spinSpeed.peek();
        const amp = props.morphAmp.peek();
        const shock = bus?.shockPulse.peek() ?? 0;

        for (let i = 0; i < bars; i++) {
          const norm = i / bars;
          const energy = Math.min(
            1,
            Math.max(
              0.05,
              Math.abs(
                Math.sin(norm * 9.0 + t * (2.5 + speed)) *
                  Math.cos(norm * 4.5 - t * 1.9)
              ) *
                (0.38 + amp * 0.58) *
                (1 - norm * 0.4) +
                shock * 0.48 * Math.sin(norm * Math.PI)
            )
          );
          const barH = energy * (b.h - 30);
          if (barH > peaks[i]) peaks[i] = barH;
          else peaks[i] = Math.max(0, peaks[i] - 0.55);

          const bx = b.x + 10 + i * barSlot;
          const by = b.y + b.h - 7 - barH;
          c.fillStyle = C.greyAlpha25;
          c.fillRect(bx, by, Math.max(2, barSlot - 2), barH);

          c.fillStyle = C.grey;
          c.fillRect(
            bx,
            b.y + b.h - 8 - peaks[i],
            Math.max(2, barSlot - 2),
            1.5
          );
        }

        c.beginPath();
        c.strokeStyle = C.grey;
        c.lineWidth = 1.75;
        for (let px = 10; px < b.w - 10; px += 2) {
          const u = px / Math.max(1, b.w);
          const envelope = Math.sin(u * Math.PI);
          const yOff =
            Math.sin(px * 0.052 + t * (3.0 + speed * 2.5)) *
            (b.h * 0.28) *
            (0.35 + amp * 0.65 + shock * 0.5) *
            envelope;
          const py = b.y + b.h * 0.55 + yOff;
          if (px === 10) c.moveTo(b.x + px, py);
          else c.lineTo(b.x + px, py);
        }
        c.stroke();

        c.fillStyle = C.grey;
        c.font = `700 8px ${IridicTheme.fonts.mono}`;
        c.fillText("SPECTRAL BUS // CLICK TO PULSE", b.x + 10, b.y + 12);
      },
    })
  );

  return root;
}, "SquareHarmonicScope");

/* ============================================================================
 * COMPONENT 6: 3,600-Node WASM SIMD128 Square Kinetic Particle Chamber
 * ========================================================================== */
interface KineticChamberProps {
  width: ReactiveProp<number>;
  height: ReactiveProp<number>;
  mode: Signal<SwarmMode>;
  gravity: Signal<number>;
}

const KineticChamber = defineComponent<KineticChamberProps>((props, ctx) => {
  const COUNT = 3_600;
  const HEADER_H = 22;
  const bus = ctx.inject(WorkstationBusKey);
  const baseOffsetsX = new Float32Array(COUNT);
  const baseOffsetsY = new Float32Array(COUNT);

  let pointerLocalX = -9999;
  let pointerLocalY = -9999;
  let pointerActive = false;
  let vortexPull = false;
  let fieldScale = 1.0;

  const root = ctx.setRoot(
    ctx.box({
      width: props.width,
      height: props.height,
      bg: themeBg,
      borderColor: themeFg,
      borderWidth: 1,
      radius: 0,
      clip: true,
      interactive: true,
      onPointerMove: (ev) => {
        pointerLocalX = ev.localX;
        pointerLocalY = ev.localY;
        pointerActive = true;
        vortexPull = (ev.buttons & 1) !== 0;
      },
      onPointerLeave: () => {
        pointerActive = false;
        vortexPull = false;
      },
      onPointerDown: (ev) => {
        pointerLocalX = ev.localX;
        pointerLocalY = ev.localY;
        pointerActive = true;
        vortexPull = true;
        ev.stopPropagation();
      },
      onPointerUp: () => {
        vortexPull = false;
      },
      onWheel: (ev) => {
        fieldScale = Math.max(
          0.45,
          Math.min(2.2, fieldScale - Math.sign(ev.deltaY) * 0.14)
        );
        ev.stopPropagation();
      },
    })
  );

  const nodeIds = ctx.spawnSoABatch(COUNT, (i, id, soa) => {
    const isHero = i % 24 === 0;
    const sz = isHero ? 4 : 2;
    soa.offsetX[id] = Math.random() * 520;
    soa.offsetY[id] = HEADER_H + Math.random() * 200;
    soa.width[id] = sz;
    soa.height[id] = sz;
    soa.cornerRadius[id] = 0;
    soa.rgba[id] = resolveColor(C.grey, isHero ? 1.0 : i % 2 === 0 ? 0.65 : 0.35);
    soa.flags[id] = NodeFlags.VISIBLE | NodeFlags.SPRING_ACTIVE;
  });

  ctx.effect(() => {
    const fg = C.grey;
    const { soa } = ctx;
    for (let i = 0; i < COUNT; i++) {
      const id = nodeIds[i];
      const isHero = i % 24 === 0;
      soa.rgba[id] = resolveColor(fg, isHero ? 1.0 : i % 2 === 0 ? 0.65 : 0.35);
    }
  });

  ctx.onFrame((_dt, elapsed) => {
    const b = root.getBounds();
    if (b.w < 16 || b.h < 40) return;

    const chamberTop = HEADER_H + 8;
    const chamberH = Math.max(40, b.h - chamberTop - 8);
    const mode = props.mode.peek();
    const grav = props.gravity.peek() * fieldScale;
    const biasX = (bus?.vecX.peek() ?? 0) * 32;
    const biasY = (bus?.vecY.peek() ?? 0) * 22;
    const shock = bus?.shockPulse.peek() ?? 0;
    const cx = b.w * 0.5 + biasX;
    const cy = chamberTop + chamberH * 0.5 + biasY;
    const { soa } = ctx;

    if (mode === "LATTICE") {
      const cols = 90;
      const rows = Math.ceil(COUNT / cols);
      const padX = 14;
      const stepX = Math.max(3, (b.w - padX * 2) / Math.max(1, cols - 1));
      const stepY = Math.max(2.5, chamberH / Math.max(1, rows - 1));
      for (let i = 0; i < COUNT; i++) {
        baseOffsetsX[i] = padX + (i % cols) * stepX + biasX * 0.3;
        baseOffsetsY[i] = chamberTop + Math.floor(i / cols) * stepY + biasY * 0.3;
      }
    } else if (mode === "HELIX") {
      for (let i = 0; i < COUNT; i++) {
        const t = i / COUNT;
        const strand = i % 2 === 0 ? 1 : -1;
        const x = 16 + t * (b.w - 32);
        const phase = t * Math.PI * 6 + elapsed * 2.1;
        const amp = chamberH * 0.42 * strand * Math.sin(phase);
        const thickness = ((i % 15) - 7) * 1.9;
        baseOffsetsX[i] = x;
        baseOffsetsY[i] = cy + amp + thickness;
      }
    } else if (mode === "VORTEX") {
      for (let i = 0; i < COUNT; i++) {
        const t = i / COUNT;
        const spiralAngle = t * Math.PI * 18 + elapsed * 1.4;
        const radius = 10 + t * Math.min(b.w * 0.45, chamberH * 0.48);
        baseOffsetsX[i] = cx + Math.cos(spiralAngle) * radius * 1.45;
        baseOffsetsY[i] = cy + Math.sin(spiralAngle) * radius * 0.92;
      }
    } else {
      for (let i = 0; i < COUNT; i++) {
        const angle = (i / COUNT) * Math.PI * 2 + elapsed * 0.9;
        const band = 20 + (i % 9) * 8.5 + Math.sin(elapsed * 2.5 + i * 0.04) * 5;
        baseOffsetsX[i] = cx + Math.cos(angle) * band * 1.75;
        baseOffsetsY[i] = cy + Math.sin(angle) * band * 0.88;
      }
    }

    const radius = 84 * grav;
    const radiusSq = radius * radius;

    for (let i = 0; i < COUNT; i++) {
      const id = nodeIds[i];
      let lx = baseOffsetsX[i];
      let ly = baseOffsetsY[i];

      if (shock > 0.01) {
        const sdx = lx - cx;
        const sdy = ly - cy;
        const sd = Math.sqrt(sdx * sdx + sdy * sdy) + 1;
        lx += (sdx / sd) * shock * 52;
        ly += (sdy / sd) * shock * 52;
      }

      if (pointerActive && radius > 2) {
        const dx = lx - pointerLocalX;
        const dy = ly - pointerLocalY;
        const d2 = dx * dx + dy * dy;
        if (d2 < radiusSq && d2 > 0.01) {
          const dist = Math.sqrt(d2);
          const falloff = (radius - dist) / radius;
          if (vortexPull) {
            const swirlAng = falloff * 1.55;
            const cosA = Math.cos(swirlAng);
            const sinA = Math.sin(swirlAng);
            const pull = 1 - falloff * 0.76;
            const rx = dx * pull;
            const ry = dy * pull;
            lx = pointerLocalX + (rx * cosA - ry * sinA);
            ly = pointerLocalY + (rx * sinA + ry * cosA);
          } else {
            const force = falloff * 46 * grav;
            lx += (dx / dist) * force;
            ly += (dy / dist) * force;
          }
        }
      }

      const wx = b.x + lx;
      const wy = b.y + ly;
      soa.offsetX[id] = lx;
      soa.offsetY[id] = ly;
      soa.targetX[id] = wx;
      soa.targetY[id] = wy;
      soa.stiffness[id] = vortexPull ? 330 : 225;
      soa.damping[id] = vortexPull ? 21 : 17;
      soa.flags[id] |= NodeFlags.VISIBLE | NodeFlags.SPRING_ACTIVE;
    }
  });

  ctx.onCanvasDraw((c, b) => {
    c.fillStyle = C.grey;
    c.fillRect(b.x, b.y, b.w, HEADER_H);

    c.fillStyle = C.black;
    c.font = `800 8px ${IridicTheme.fonts.mono}`;
    c.fillText(
      `SIMD128 KINETIC CHAMBER :: ${COUNT.toLocaleString()} NODES :: ${props.mode.peek()}`,
      b.x + 10,
      b.y + 14
    );

    c.textAlign = "right";
    c.fillText(
      vortexPull ? "[VORTEX LOCK]" : "HOVER REPEL · HOLD VORTEX",
      b.x + b.w - 10,
      b.y + 14
    );
    c.textAlign = "left";

    if (pointerActive && pointerLocalY > HEADER_H) {
      const r = 42 * props.gravity.peek() * fieldScale;
      c.strokeStyle = vortexPull ? C.grey : C.greyAlpha45;
      c.lineWidth = vortexPull ? 1.5 : 1;
      c.strokeRect(
        b.x + pointerLocalX - r,
        b.y + pointerLocalY - r,
        r * 2,
        r * 2
      );
    }
  }, root);

  return root;
}, "KineticChamber");

/* ============================================================================
 * COMPONENT 7: AtelierStage3D + .extend() TelemetryStage3D
 * ========================================================================== */
interface AtelierStage3DProps {
  spinSpeed: Signal<number>;
  morphAmp: Signal<number>;
  exposure: Signal<number>;
  wireframe: Signal<boolean>;
  meshKind: Signal<MeshKind>;
  cameraPreset: Signal<CameraPreset>;
}

const AtelierStage3D = defineComponent<AtelierStage3DProps>((props, ctx) => {
  const orbit: InertialOrbitState = {
    yaw: 0.65,
    pitch: 0.34,
    velYaw: 0,
    velPitch: 0,
    zoom: 4.7,
    dragging: false,
    downX: 0,
    downY: 0,
    lastX: 0,
    lastY: 0,
  };
  const bus = ctx.inject(WorkstationBusKey);
  let meshHovered = false;
  let coreMesh: THREE.Mesh | null = null;

  const updateHoverRaycast = (localX: number, localY: number) => {
    if (!coreMesh) return;
    meshHovered = ctx.raycastThree(localX, localY, [coreMesh], false).length > 0;
  };

  const root = ctx.setRoot(
    ctx.box({
      width: 640,
      height: 760,
      bg: themeBg,
      borderColor: themeFg,
      borderWidth: 1,
      radius: 0,
      interactive: true,
      onPointerDown: (ev) => {
        orbit.dragging = true;
        orbit.downX = ev.x;
        orbit.downY = ev.y;
        orbit.lastX = ev.x;
        orbit.lastY = ev.y;
        props.cameraPreset.set("FREE");
        ev.stopPropagation();
      },
      onPointerMove: (ev) => {
        updateHoverRaycast(ev.localX, ev.localY);
        if (!orbit.dragging || (ev.buttons & 1) === 0) {
          orbit.dragging = false;
          return;
        }
        const dx = ev.x - orbit.lastX;
        const dy = ev.y - orbit.lastY;
        orbit.lastX = ev.x;
        orbit.lastY = ev.y;
        orbit.velYaw = dx * 0.0085;
        orbit.velPitch = dy * 0.0085;
        orbit.yaw += orbit.velYaw;
        orbit.pitch = Math.max(-1.35, Math.min(1.35, orbit.pitch + orbit.velPitch));
      },
      onPointerUp: (ev) => {
        const moved = Math.hypot(ev.x - orbit.downX, ev.y - orbit.downY);
        orbit.dragging = false;
        if (moved < 5) {
          bus?.shockPulse.set(1.0);
          orbit.velYaw += 0.05;
        }
      },
      onWheel: (ev) => {
        props.cameraPreset.set("FREE");
        orbit.zoom = Math.max(
          2.2,
          Math.min(8.5, orbit.zoom + Math.sign(ev.deltaY) * 0.34)
        );
        ev.stopPropagation();
      },
    })
  );

  let cageMesh: THREE.Mesh;
  let ringInner: THREE.Mesh;
  let ringOuter: THREE.Mesh;
  let satInstanced: THREE.InstancedMesh;
  const SAT_COUNT = 240;
  const dummy = new THREE.Object3D();
  let basePositions: Float32Array;
  let currentMeshKind: MeshKind = "MONOLITH";
  let keyLight: THREE.DirectionalLight;
  let rimLight: THREE.PointLight;
  let backRimLight: THREE.PointLight;

  const buildGeometryForKind = (kind: MeshKind): THREE.BufferGeometry => {
    if (kind === "KNOT") return new THREE.TorusKnotGeometry(0.9, 0.28, 160, 28);
    if (kind === "GYRO") return new THREE.TorusGeometry(1.14, 0.34, 36, 96);
    if (kind === "CRYSTAL") return new THREE.OctahedronGeometry(1.36, 3);
    return new THREE.IcosahedronGeometry(1.2, 4);
  };

  ctx.mountThree({
    target: root,
    fov: 40,
    setup: ({ scene, camera }) => {
      camera.position.set(0, 0.5, orbit.zoom);

      const coreGeo = buildGeometryForKind(props.meshKind.peek());
      basePositions = new Float32Array(coreGeo.attributes.position.array);

      const coreMat = new THREE.MeshStandardMaterial({
        color: C.hexGrey,
        emissive: C.hexBlack,
        metalness: 0.85,
        roughness: 0.28,
        flatShading: true,
      });
      coreMesh = new THREE.Mesh(coreGeo, coreMat);
      scene.add(coreMesh);

      const cageGeo = new THREE.IcosahedronGeometry(1.66, 1);
      const cageMat = new THREE.MeshBasicMaterial({
        color: C.hexGrey,
        wireframe: true,
        transparent: true,
        opacity: 0.22,
      });
      cageMesh = new THREE.Mesh(cageGeo, cageMat);
      scene.add(cageMesh);

      const r1Geo = new THREE.TorusGeometry(2.04, 0.008, 12, 144);
      const r1Mat = new THREE.MeshBasicMaterial({
        color: C.hexGrey,
        transparent: true,
        opacity: 0.45,
      });
      ringInner = new THREE.Mesh(r1Geo, r1Mat);
      ringInner.rotation.x = Math.PI * 0.38;
      scene.add(ringInner);

      const r2Geo = new THREE.TorusGeometry(2.38, 0.006, 12, 144);
      const r2Mat = new THREE.MeshBasicMaterial({
        color: C.hexGrey,
        transparent: true,
        opacity: 0.25,
      });
      ringOuter = new THREE.Mesh(r2Geo, r2Mat);
      ringOuter.rotation.y = Math.PI * 0.28;
      scene.add(ringOuter);

      const satGeo = new THREE.BoxGeometry(0.028, 0.028, 0.028);
      const satMat = new THREE.MeshBasicMaterial({ color: C.hexGrey });
      satInstanced = new THREE.InstancedMesh(satGeo, satMat, SAT_COUNT);
      scene.add(satInstanced);

      keyLight = new THREE.DirectionalLight(0x8d8d8d, 3.2);
      keyLight.position.set(4, 6, 5);
      rimLight = new THREE.PointLight(0x8d8d8d, 22, 24);
      rimLight.position.set(-4, 2, 3);
      backRimLight = new THREE.PointLight(0x8d8d8d, 14, 24);
      backRimLight.position.set(3, -4, -3);
      const fillLight = new THREE.AmbientLight(0x000000, 1.0);
      scene.add(keyLight, rimLight, backRimLight, fillLight);

      return () => {
        coreMesh?.geometry.dispose();
        coreMat.dispose();
        cageGeo.dispose();
        cageMat.dispose();
        r1Geo.dispose();
        r1Mat.dispose();
        r2Geo.dispose();
        r2Mat.dispose();
        satGeo.dispose();
        satMat.dispose();
      };
    },
    onFrame: ({ camera }, dt, elapsed) => {
      if (!coreMesh) return;

      const desiredKind = props.meshKind.peek();
      if (desiredKind !== currentMeshKind) {
        currentMeshKind = desiredKind;
        const nextGeo = buildGeometryForKind(desiredKind);
        coreMesh.geometry.dispose();
        coreMesh.geometry = nextGeo;
        basePositions = new Float32Array(nextGeo.attributes.position.array);
        bus?.shockPulse.set(0.8);
      }

      const shock = bus?.shockPulse.peek() ?? 0;
      const preset = props.cameraPreset.peek();
      if (preset === "MACRO") {
        orbit.zoom += (2.55 - orbit.zoom) * Math.min(1, dt * 8);
      } else if (preset === "TOP") {
        orbit.zoom += (5.1 - orbit.zoom) * Math.min(1, dt * 8);
        orbit.pitch += (1.24 - orbit.pitch) * Math.min(1, dt * 8);
      } else if (preset === "ISO") {
        orbit.zoom += (4.7 - orbit.zoom) * Math.min(1, dt * 8);
        orbit.pitch += (0.34 - orbit.pitch) * Math.min(1, dt * 8);
      }

      const speed = props.spinSpeed.peek();
      if (!orbit.dragging) {
        orbit.yaw += dt * speed * 0.45 + orbit.velYaw;
        orbit.pitch = Math.max(-1.35, Math.min(1.35, orbit.pitch + orbit.velPitch));
        orbit.velYaw *= 0.92;
        orbit.velPitch *= 0.92;
      }

      const vx = bus?.vecX.peek() ?? 0;
      const vy = bus?.vecY.peek() ?? 0;
      const finalPitch = Math.max(-1.35, Math.min(1.35, orbit.pitch + vy * 0.25));
      const finalYaw = orbit.yaw + vx * 0.35;

      camera.position.x = Math.sin(finalYaw) * Math.cos(finalPitch) * orbit.zoom;
      camera.position.y = Math.sin(finalPitch) * orbit.zoom;
      camera.position.z = Math.cos(finalYaw) * Math.cos(finalPitch) * orbit.zoom;
      camera.lookAt(0, 0, 0);

      const amp = props.morphAmp.peek() + shock * 0.85;
      const posAttr = coreMesh.geometry.attributes.position as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      for (let i = 0; i < arr.length; i += 3) {
        const bx = basePositions[i];
        const by = basePositions[i + 1];
        const bz = basePositions[i + 2];
        const wave =
          1 +
          amp *
            0.2 *
            Math.sin(bx * 3.6 + elapsed * 2.6) *
            Math.cos(by * 3.6 - elapsed * 2.0);
        arr[i] = bx * wave;
        arr[i + 1] = by * wave;
        arr[i + 2] = bz * wave;
      }
      posAttr.needsUpdate = true;
      coreMesh.geometry.computeVertexNormals();

      for (let i = 0; i < SAT_COUNT; i++) {
        const t = i / SAT_COUNT;
        const ang = t * Math.PI * 2 + elapsed * (0.28 + speed * 0.22);
        const r =
          2.12 +
          (i % 5) * 0.065 +
          Math.sin(t * 24 + elapsed * 2.0) * 0.08 * amp +
          shock * 0.42;
        const tilt = 0.42;
        const sx = Math.cos(ang) * r;
        const sz = Math.sin(ang) * r;
        const sy = sz * Math.sin(tilt) + Math.cos(ang * 3 + elapsed) * 0.05;
        dummy.position.set(sx, sy, sz * Math.cos(tilt));
        dummy.rotation.set(ang, elapsed, 0);
        dummy.scale.setScalar(i % 12 === 0 ? 1.5 : 0.75);
        dummy.updateMatrix();
        satInstanced.setMatrixAt(i, dummy.matrix);
      }
      satInstanced.instanceMatrix.needsUpdate = true;

      const coreMat = coreMesh.material as THREE.MeshStandardMaterial;
      coreMat.wireframe = props.wireframe.peek();
      coreMat.color.setHex(C.hexGrey);

      const cageMat = cageMesh.material as THREE.MeshBasicMaterial;
      cageMat.color.setHex(C.hexGrey);
      cageMat.opacity = meshHovered ? 0.52 : 0.2;

      (ringInner.material as THREE.MeshBasicMaterial).color.setHex(C.hexGrey);
      (ringOuter.material as THREE.MeshBasicMaterial).color.setHex(C.hexGrey);
      (satInstanced.material as THREE.MeshBasicMaterial).color.setHex(C.hexGrey);

      cageMesh.rotation.y = -elapsed * 0.2;
      ringInner.rotation.z = elapsed * 0.35;
      ringOuter.rotation.x = -elapsed * 0.18;

      const exp = props.exposure.peek();
      keyLight.position.set(4 + vx * 4, 6 - vy * 4, 5);
      keyLight.intensity = 1.2 + exp * 3.2 + shock * 2.6;
      rimLight.intensity = 10 + exp * 22 + shock * 18;
    },
  });

  ctx.expose({
    getState: () => ({
      yaw: orbit.yaw,
      pitch: orbit.pitch,
      zoom: orbit.zoom,
      hovered: meshHovered,
    }),
  });

  return root;
}, "AtelierStage3D");

/** Extended via .extend(): adds CAD reticle HUD + camera telemetry bar */
const TelemetryStage3D = AtelierStage3D.extend<
  { telemetryText: ReadonlySignal<string> },
  { yaw: number; pitch: number; zoom: number; hovered: boolean }
>((props, ctx, superRender) => {
  const root = superRender(props);
  const superHandle = ctx.superHandle as
    | { getState: () => { yaw: number; pitch: number; zoom: number; hovered: boolean } }
    | undefined;

  ctx.onCanvasDraw((c, b) => {
    const st = superHandle?.getState() ?? {
      yaw: 0,
      pitch: 0,
      zoom: 4.7,
      hovered: false,
    };
    const pad = 16;
    const len = 12;

    c.strokeStyle = C.grey;
    c.lineWidth = st.hovered ? 2 : 1;

    c.beginPath();
    c.moveTo(b.x + pad, b.y + pad + len);
    c.lineTo(b.x + pad, b.y + pad);
    c.lineTo(b.x + pad + len, b.y + pad);

    c.moveTo(b.x + b.w - pad - len, b.y + pad);
    c.lineTo(b.x + b.w - pad, b.y + pad);
    c.lineTo(b.x + b.w - pad, b.y + pad + len);

    c.moveTo(b.x + pad, b.y + b.h - pad - len);
    c.lineTo(b.x + pad, b.y + b.h - pad);
    c.lineTo(b.x + pad + len, b.y + b.h - pad);

    c.moveTo(b.x + b.w - pad - len, b.y + b.h - pad);
    c.lineTo(b.x + b.w - pad, b.y + b.h - pad);
    c.lineTo(b.x + b.w - pad, b.y + b.h - pad - len);
    c.stroke();

    c.fillStyle = C.grey;
    c.font = `800 9px ${IridicTheme.fonts.mono}`;
    c.fillText(
      `THREE.JS STAGE :: ${props.meshKind.peek()} :: ${st.hovered ? "[CLICK FOR SHOCKWAVE]" : "DRAG ORBIT · SCROLL ZOOM"}`,
      b.x + pad + 16,
      b.y + pad + 9
    );

    c.font = `700 9px ${IridicTheme.fonts.mono}`;
    c.fillText(
      `YAW ${(st.yaw % (Math.PI * 2)).toFixed(2)}  ::  PITCH ${st.pitch.toFixed(2)}  ::  DIST ${st.zoom.toFixed(2)}M  ::  ${props.telemetryText.peek()}`,
      b.x + pad + 16,
      b.y + b.h - pad - 3
    );
  }, root, "over");

  return root;
}, "TelemetryStage3D");

/* ============================================================================
 * ROOT WORKSTATION COMPOSITION
 * ========================================================================== */
const WorkstationRoot = defineComponent<{
  app: IridicApp;
  sysTelemetry: Signal<SystemTelemetry>;
}>((props, ctx) => {
  const { app, sysTelemetry } = props;

  const spinSpeed = ctx.signal(1.35);
  const morphAmp = ctx.signal(0.5);
  const fieldGravity = ctx.signal(1.0);
  const exposure = ctx.signal(0.75);
  const wireframe = ctx.signal(false);
  const swarmMode = ctx.signal<SwarmMode>("LATTICE");
  const meshKind = ctx.signal<MeshKind>("MONOLITH");
  const cameraPreset = ctx.signal<CameraPreset>("ISO");
  const vecX = ctx.signal(0.0);
  const vecY = ctx.signal(0.0);
  const shockPulse = ctx.signal(0.0);
  const commandInput = ctx.signal("LATTICE // LOCKED");
  const inspectorOpen = ctx.signal(false);

  const leftPaneW = ctx.signal(Math.max(480, Math.floor((window.innerWidth - 36) * 0.44)));
  const workspaceH = ctx.signal(Math.max(600, window.innerHeight - 62));

  ctx.provide(WorkstationBusKey, { shockPulse, vecX, vecY });
  ctx.use(usePulseDecay, { pulse: shockPulse, rate: 1.85 });

  const telemetryText = ctx.computed(
    () =>
      `${app.fps.value} FPS · ${app.stats.value.activeNodes} NODES · ${app.frameTimeMs.value}ms`
  );

  const PAD = 16;
  const innerW = ctx.computed(() => Math.max(360, leftPaneW.value - PAD * 2));
  const col4W = ctx.computed(() => Math.floor((innerW.value - 24) / 4));
  const col4LastW = ctx.computed(() => innerW.value - (col4W.value * 3 + 24));
  const headerLabelW = ctx.computed(() => Math.max(110, innerW.value - 266));
  const switchW = ctx.computed(() => Math.max(130, innerW.value - 196));
  const cmdInputW = ctx.computed(() => Math.max(120, innerW.value - 236));
  const specW = ctx.computed(() => Math.max(170, innerW.value - 156));
  const chamberH = ctx.computed(() => Math.max(150, workspaceH.value - 495));

  const executeCommand = (rawCmd: string) => {
    const cmd = rawCmd.trim().toUpperCase();
    if (!cmd) return;
    if (cmd.includes("HELIX")) swarmMode.set("HELIX");
    else if (cmd.includes("VORTEX")) swarmMode.set("VORTEX");
    else if (cmd.includes("SINGULARITY") || cmd.includes("IMPLODE")) {
      swarmMode.set("SINGULARITY");
    } else if (cmd.includes("LATTICE") || cmd.includes("MATRIX")) {
      swarmMode.set("LATTICE");
    } else if (cmd.includes("WIRE")) wireframe.update((v) => !v);
    else if (cmd.includes("SHOCK") || cmd.includes("PULSE")) shockPulse.set(1.0);
    else if (cmd.includes("KNOT")) meshKind.set("KNOT");
    else if (cmd.includes("GYRO")) meshKind.set("GYRO");
    else if (cmd.includes("CRYSTAL")) meshKind.set("CRYSTAL");
    else if (cmd.includes("MONOLITH")) meshKind.set("MONOLITH");
    else if (cmd.includes("LIGHT")) lightMode.set(true);
    else if (cmd.includes("DARK")) lightMode.set(false);
    else if (cmd.includes("RESET")) {
      spinSpeed.set(1.35);
      morphAmp.set(0.5);
      fieldGravity.set(1.0);
      exposure.set(0.75);
      wireframe.set(false);
      swarmMode.set("LATTICE");
      meshKind.set("MONOLITH");
      cameraPreset.set("ISO");
      vecX.set(0);
      vecY.set(0);
      shockPulse.set(0.9);
    }
  };

  const exportPresetToDisk = async () => {
    const payload = JSON.stringify(
      {
        engine: "IRIDIC",
        timestamp: new Date().toISOString(),
        state: {
          spinSpeed: spinSpeed.peek(),
          morphAmp: morphAmp.peek(),
          fieldGravity: fieldGravity.peek(),
          exposure: exposure.peek(),
          wireframe: wireframe.peek(),
          swarmMode: swarmMode.peek(),
          meshKind: meshKind.peek(),
          cameraPreset: cameraPreset.peek(),
          vecX: vecX.peek(),
          vecY: vecY.peek(),
          lightMode: lightMode.peek(),
        },
      },
      null,
      2
    );
    const saved = await iridicDesktop.saveFileDialog({
      title: "Export Iridic Atelier Preset",
      defaultPath: "iridic-atelier-preset.json",
      filters: [{ name: "Iridic Preset", extensions: ["json"] }],
      content: payload,
    });
    if (saved) {
      commandInput.set(`SAVED // ${saved.split(/[\\/]/).pop()}`);
    }
  };

  const importPresetFromDisk = async () => {
    const files = await iridicDesktop.openFileDialog({
      title: "Load Iridic Atelier Preset",
      filters: [{ name: "Iridic Preset", extensions: ["json"] }],
      readContent: true,
    });
    if (files.length === 0 || !files[0].content) return;
    try {
      const parsed = JSON.parse(files[0].content);
      const st = parsed.state ?? parsed;
      if (typeof st.spinSpeed === "number") spinSpeed.set(st.spinSpeed);
      if (typeof st.morphAmp === "number") morphAmp.set(st.morphAmp);
      if (typeof st.fieldGravity === "number") fieldGravity.set(st.fieldGravity);
      if (typeof st.exposure === "number") exposure.set(st.exposure);
      if (typeof st.wireframe === "boolean") wireframe.set(st.wireframe);
      if (st.swarmMode) swarmMode.set(st.swarmMode);
      if (st.meshKind) meshKind.set(st.meshKind);
      if (st.cameraPreset) cameraPreset.set(st.cameraPreset);
      if (typeof st.vecX === "number") vecX.set(st.vecX);
      if (typeof st.vecY === "number") vecY.set(st.vecY);
      if (typeof st.lightMode === "boolean") lightMode.set(st.lightMode);
      shockPulse.set(1.0);
      commandInput.set(`LOADED // ${files[0].name}`);
    } catch {
      commandInput.set("ERR // INVALID JSON");
    }
  };

  const omegaDialNode = ctx.component(OverdriveVernierDial, {
    label: "OMEGA",
    unit: " r/s",
    value: spinSpeed,
    defaultValue: 1.35,
    min: 0,
    max: 4.5,
    step: 0.05,
    threshold: 3.2,
    width: col4W,
  });

  const titleBar = ctx.component(DesktopTitleBar, {
    title: "IRIDIC // ATELIER",
    subtitle: telemetryText,
  });

  const cmdInputNode = ctx.input({
    value: commandInput,
    width: cmdInputW,
    height: 32,
    placeholder: "LATTICE / HELIX / VORTEX / PULSE / RESET",
  });
  if (cmdInputNode.domElement instanceof HTMLInputElement) {
    const inp = cmdInputNode.domElement;
    inp.style.background = C.black;
    inp.style.color = C.grey;
    inp.style.border = `1px solid ${C.grey}`;
    inp.style.borderRadius = "0px";
    inp.style.fontSize = "10px";
    inp.addEventListener("keydown", (e) => {
      if (e.key === "Enter") executeCommand(inp.value);
    });
  }

  const domPortalNode = ctx.mountDom(
    `<div style="display:flex;align-items:center;justify-content:space-between;padding:0 10px;background:#000000;border:1px solid #8d8d8d;border-radius:0px;color:#8d8d8d;font:800 9px ${IridicTheme.fonts.mono};"><span>DOM PORTAL</span><span>[SYNC]</span></div>`,
    { width: 152, height: 32 }
  );

  ctx.effect(() => {
    const bg = C.black;
    const fg = C.grey;
    document.body.style.background = bg;
    if (cmdInputNode.domElement instanceof HTMLInputElement) {
      cmdInputNode.domElement.style.background = bg;
      cmdInputNode.domElement.style.color = fg;
      cmdInputNode.domElement.style.borderColor = fg;
    }
    const portalBox = domPortalNode.domElement?.firstElementChild as HTMLElement | null;
    if (portalBox) {
      portalBox.style.background = bg;
      portalBox.style.color = fg;
      portalBox.style.borderColor = fg;
    }
  });

  const controlDeck = ctx.col(
    {
      width: leftPaneW,
      height: workspaceH,
      bg: themeBg,
      borderColor: themeFg,
      borderWidth: 1,
      radius: 0,
      gap: 10,
    },
    [
      ctx.row({ x: PAD, y: PAD, width: innerW, height: 26, gap: 6 }, [
        ctx.text({
          y: 3,
          width: headerLabelW,
          height: 20,
          text: "01 // HARMONIC & FIELD INSTRUMENTATION",
          color: themeFg,
          size: 10,
          weight: 800,
          mono: true,
        }),
        ctx.component(SquareActuator, {
          label: () => (lightMode.value ? "DARK" : "LIGHT"),
          active: () => lightMode.value,
          classification: "utility",
          width: 58,
          height: 26,
          onClick: () => lightMode.update((v) => !v),
        }),
        ctx.component(SquareActuator, {
          label: "SAVE",
          classification: "utility",
          width: 58,
          height: 26,
          onClick: () => void exportPresetToDisk(),
        }),
        ctx.component(SquareActuator, {
          label: "LOAD",
          classification: "utility",
          width: 58,
          height: 26,
          onClick: () => void importPresetFromDisk(),
        }),
        ctx.component(SquareActuator, {
          label: "ARENA",
          classification: "utility",
          width: 68,
          height: 26,
          onClick: () => inspectorOpen.set(true),
        }),
      ]),

      ctx.row({ x: PAD, width: innerW, height: 104, gap: 8 }, [
        omegaDialNode,
        ctx.component(SquareVernierDial, {
          label: "HARMONIC",
          unit: "",
          value: morphAmp,
          defaultValue: 0.5,
          min: 0,
          max: 1.5,
          step: 0.02,
          width: col4W,
        }),
        ctx.component(SquareVernierDial, {
          label: "FIELD",
          unit: " G",
          value: fieldGravity,
          defaultValue: 1.0,
          min: 0,
          max: 2.2,
          step: 0.05,
          width: col4W,
        }),
        ctx.component(SquareVernierDial, {
          label: "LUMEN",
          unit: " EV",
          value: exposure,
          defaultValue: 0.75,
          min: 0.1,
          max: 1.5,
          step: 0.02,
          width: col4LastW,
        }),
      ]),

      ctx.row({ x: PAD, width: innerW, height: 30, gap: 8 }, [
        ctx.component(SquareActuator, {
          label: () => (swarmMode.value === "LATTICE" ? "[■] LATTICE" : "LATTICE"),
          active: () => swarmMode.value === "LATTICE",
          width: col4W,
          onClick: () => swarmMode.set("LATTICE"),
        }),
        ctx.component(SquareActuator, {
          label: () => (swarmMode.value === "HELIX" ? "[■] HELIX" : "HELIX"),
          active: () => swarmMode.value === "HELIX",
          width: col4W,
          onClick: () => swarmMode.set("HELIX"),
        }),
        ctx.component(SquareActuator, {
          label: () => (swarmMode.value === "VORTEX" ? "[■] VORTEX" : "VORTEX"),
          active: () => swarmMode.value === "VORTEX",
          width: col4W,
          onClick: () => swarmMode.set("VORTEX"),
        }),
        ctx.component(SquareActuator, {
          label: () =>
            swarmMode.value === "SINGULARITY" ? "[■] SINGULARITY" : "SINGULARITY",
          active: () => swarmMode.value === "SINGULARITY",
          width: col4LastW,
          onClick: () => swarmMode.set("SINGULARITY"),
        }),
      ]),

      ctx.row({ x: PAD, width: innerW, height: 30, gap: 8 }, [
        ctx.component(SquareActuator, {
          label: () => (meshKind.value === "MONOLITH" ? "[■] MONOLITH" : "MONOLITH"),
          active: () => meshKind.value === "MONOLITH",
          width: col4W,
          onClick: () => meshKind.set("MONOLITH"),
        }),
        ctx.component(SquareActuator, {
          label: () => (meshKind.value === "KNOT" ? "[■] KNOT" : "KNOT"),
          active: () => meshKind.value === "KNOT",
          width: col4W,
          onClick: () => meshKind.set("KNOT"),
        }),
        ctx.component(SquareActuator, {
          label: () => (meshKind.value === "GYRO" ? "[■] GYRO" : "GYRO"),
          active: () => meshKind.value === "GYRO",
          width: col4W,
          onClick: () => meshKind.set("GYRO"),
        }),
        ctx.component(SquareActuator, {
          label: () => (meshKind.value === "CRYSTAL" ? "[■] CRYSTAL" : "CRYSTAL"),
          active: () => meshKind.value === "CRYSTAL",
          width: col4LastW,
          onClick: () => meshKind.set("CRYSTAL"),
        }),
      ]),

      ctx.divider({ x: PAD, width: innerW, color: themeFg }),

      ctx.row({ x: PAD, width: innerW, height: 30, gap: 8 }, [
        ctx.component(SquareRockerSwitch, {
          checked: wireframe,
          label: "WIREFRAME MESH",
          width: switchW,
        }),
        ctx.component(PrimaryActionButton, {
          label: "SHOCKWAVE",
          width: 104,
          onClick: () => {
            shockPulse.set(1.0);
            getComponentHandle<{ pulse: () => void }>(omegaDialNode)?.pulse();
          },
        }),
        ctx.component(SquareActuator, {
          label: "RESET",
          classification: "utility",
          width: 76,
          onClick: () => executeCommand("RESET"),
        }),
      ]),

      ctx.row({ x: PAD, width: innerW, height: 32, gap: 8 }, [
        cmdInputNode,
        ctx.component(PrimaryActionButton, {
          label: "EXEC",
          width: 68,
          height: 32,
          onClick: () => executeCommand(commandInput.peek()),
        }),
        domPortalNode,
      ]),

      ctx.row({ x: PAD, width: innerW, height: 118, gap: 8 }, [
        ctx.component(SquareHarmonicScope, {
          width: specW,
          height: 118,
          spinSpeed,
          morphAmp,
        }),
        ctx.component(SquareVectorPad, {
          vecX,
          vecY,
          width: 148,
          height: 118,
        }),
      ]),

      ctx.box({ x: PAD, width: innerW, height: chamberH, bg: C.clear, radius: 0 }, [
        ctx.component(KineticChamber, {
          width: innerW,
          height: chamberH,
          mode: swarmMode,
          gravity: fieldGravity,
        }),
      ]),
    ]
  );

  const stage3D = ctx.component(TelemetryStage3D, {
    spinSpeed,
    morphAmp,
    exposure,
    wireframe,
    meshKind,
    cameraPreset,
    telemetryText,
  });

  const workspace = ctx.splitPane(
    {
      anchor:
        AnchorFlags.LEFT |
        AnchorFlags.RIGHT |
        AnchorFlags.TOP |
        AnchorFlags.BOTTOM,
      x: 14,
      y: 48,
      ratio: signal(0.44),
      onPaneResize: (leftW, _rightW, h) => {
        leftPaneW.set(leftW);
        workspaceH.set(h);
      },
    },
    controlDeck,
    stage3D
  );

  const modal = ctx.modal(
    {
      open: inspectorOpen,
      width: 460,
      height: 256,
      radius: 0,
      bg: themeBg,
      borderColor: themeFg,
    },
    [
      ctx.heading({
        x: 24,
        y: 22,
        text: "LINEAR ARENA & HOST HARDWARE TELEMETRY",
        size: 13,
        color: themeFg,
      }),
      ctx.divider({ x: 24, width: 412, color: themeFg }),
      ctx.text({
        x: 24,
        text: ctx.computed(
          () =>
            `ACTIVE NODES :: ${app.stats.value.activeNodes.toLocaleString()} / 262,144`
        ),
        mono: true,
        color: themeFg,
        width: 412,
      }),
      ctx.text({
        x: 24,
        text: ctx.computed(
          () =>
            `ARENA MEMORY :: ${(app.stats.value.arenaBytesUsed / 1024).toFixed(1)} KB / 112.0 MB`
        ),
        mono: true,
        color: themeFg,
        width: 412,
      }),
      ctx.text({
        x: 24,
        text: ctx.computed(
          () =>
            `HOST RUNTIME :: ${sysTelemetry.value.runtime.toUpperCase()} (${sysTelemetry.value.platform})`
        ),
        mono: true,
        color: themeFg,
        width: 412,
      }),
      ctx.text({
        x: 24,
        text: ctx.computed(
          () =>
            `HOST SILICON :: ${sysTelemetry.value.cpuCores} CORES · ${sysTelemetry.value.freeMemoryMB} / ${sysTelemetry.value.totalMemoryMB} MB RAM`
        ),
        mono: true,
        color: themeFg,
        width: 412,
      }),
      ctx.component(PrimaryActionButton, {
        x: 24,
        label: "DISMISS",
        width: 128,
        onClick: () => inspectorOpen.set(false),
      } as any),
    ]
  );

  return [titleBar, workspace, modal];
}, "WorkstationRoot");

/* ============================================================================
 * MAIN ENTRYPOINT
 * ========================================================================== */
async function main(): Promise<void> {
  const app = await IridicApp.create({
    maxNodes: 262_144,
    backend: BackendMode.AUTO,
    seo: {
      title: "IRIDIC // Zero-VDOM 4-Plane WebGPU & WASM SIMD128 Architecture",
      description:
        "Deterministic 112 MB C++20 LinearArena, 4-wide WASM SIMD128 spring physics, and single-draw WGSL SDF UI runtime.",
      keywords: ["WebGPU UI", "WASM SIMD128", "Zero-VDOM", "Iridic"],
    },
  });

  const sysTelemetry = signal<SystemTelemetry>({
    runtime: iridicDesktop.isDesktop.peek() ? "electron" : "web",
    platform: "Detecting...",
    arch: "wasm32-simd128",
    cpuModel: "Detecting...",
    cpuCores: 0,
    totalMemoryMB: 0,
    freeMemoryMB: 0,
  });
  void iridicDesktop
    .getSystemTelemetry()
    .then((hw: SystemTelemetry) => sysTelemetry.set(hw));

  app.mount(() => WorkstationRoot({ app, sysTelemetry }));
}

main();