import { AnchorFlags } from "../bridge/index.js";
import { defineComponent } from "../ui/component.js";
import { ReactiveProp } from "../ui/signals.js";
import { IridicTheme } from "../ui/theme.js";
import { iridicDesktop } from "./desktop_api.js";

export interface DesktopTitleBarProps {
  title?: ReactiveProp<string>;
  subtitle?: ReactiveProp<string>;
}

export const DesktopTitleBar = defineComponent<DesktopTitleBarProps>(
  (props, ctx) => {
    const barH = 34;

    const root = ctx.setRoot(
      ctx.box({
        anchor: AnchorFlags.LEFT | AnchorFlags.RIGHT | AnchorFlags.TOP,
        x: 14,
        y: 8,
        height: barH,
        bg: "#08090C",
        borderColor: "#1F232B",
        radius: 8,
      })
    );

    // Zero-reflow DOM drag region (-webkit-app-region: drag) for Electron window dragging
    const dragSurface = document.createElement("div");
    dragSurface.style.cssText = [
      "width:100%",
      "height:100%",
      "background:transparent",
      "-webkit-app-region:drag",
      "user-select:none",
    ].join(";");
    dragSurface.addEventListener("dblclick", () => {
      void iridicDesktop.toggleMaximize();
    });

    const dragNode = ctx.dom({
      anchor: AnchorFlags.LEFT | AnchorFlags.RIGHT | AnchorFlags.TOP,
      x: 10,
      y: 0,
      height: barH,
      element: dragSurface,
    });

    const brandText = ctx.text({
      x: 14,
      y: 6,
      width: 240,
      height: 22,
      text: props.title ?? "IRIDIC // MONOLITH",
      color: "#FFFFFF",
      size: 12,
      weight: 800,
      mono: true,
    });

    const runtimeBadge = ctx.badge({
      x: 210,
      y: 6,
      height: 22,
      text: () =>
        iridicDesktop.isDesktop.value
          ? "ELECTRON DESKTOP // NATIVE IPC"
          : "WEB RUNTIME // WASM SIMD128",
      accent: "#13151A",
      textColor: "#8E97A6",
      borderColor: "#2E3440",
    });

    const subText = ctx.text({
      x: 455,
      y: 7,
      width: 340,
      height: 20,
      text: props.subtitle ?? "",
      color: "#5A6270",
      size: 10,
      weight: 600,
      mono: true,
    });

    // Right-aligned window controls
    const controlsRow = ctx.row(
      {
        anchor: AnchorFlags.RIGHT | AnchorFlags.TOP,
        x: 6,
        y: 4,
        width: 214,
        height: 26,
        gap: 6,
      },
      [
        ctx.button({
          label: () =>
            iridicDesktop.isDesktop.value
              ? iridicDesktop.isAlwaysOnTop.value
                ? "PINNED"
                : "PIN"
              : "WEB",
          variant: "stark",
          width: 66,
          height: 26,
          bg: () =>
            iridicDesktop.isAlwaysOnTop.value ? "#232832" : "#0C0D10",
          borderColor: () =>
            iridicDesktop.isAlwaysOnTop.value ? "#6E7683" : "#1F232B",
          onClick: () => {
            void iridicDesktop.toggleAlwaysOnTop();
          },
        }),
        ctx.button({
          label: "—",
          variant: "stark",
          width: 42,
          height: 26,
          bg: "#0C0D10",
          borderColor: "#1F232B",
          onClick: () => {
            void iridicDesktop.minimize();
          },
        }),
        ctx.button({
          label: () => (iridicDesktop.isMaximized.value ? "❐" : "□"),
          variant: "stark",
          width: 42,
          height: 26,
          bg: "#0C0D10",
          borderColor: "#1F232B",
          onClick: () => {
            void iridicDesktop.toggleMaximize();
          },
        }),
        ctx.button({
          label: "×",
          variant: "stark",
          width: 42,
          height: 26,
          bg: "#13151A",
          borderColor: "#2E3440",
          onClick: () => {
            void iridicDesktop.close();
          },
        }),
      ]
    );

    // Keep right-aligned controls locked flush to the right edge of the bar
    ctx.onAfterLayout(() => {
      const { soa } = ctx;
      const rx = soa.posX[root.id];
      const rw = soa.width[root.id];
      const cw = soa.width[controlsRow.id];
      const targetX = rx + rw - cw - 8;
      soa.offsetX[controlsRow.id] = rw - cw - 8;
      soa.posX[controlsRow.id] = targetX;
      soa.targetX[controlsRow.id] = targetX;

      // Keep DOM drag surface narrower than right button cluster so buttons remain clickable
      const dragW = Math.max(80, rw - cw - 24);
      soa.width[dragNode.id] = dragW;
    });

    root.add(dragNode, brandText, runtimeBadge, subText, controlsRow);
    return root;
  },
  "DesktopTitleBar"
);