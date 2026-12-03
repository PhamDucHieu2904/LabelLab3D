"use client";

import { useEffect, useRef, useState } from "react";
import { backgroundConfig } from "@/lib/background-config";
import { backgroundTileUrl } from "@/lib/background-render-state";
import { loadStyleGridTile } from "@/lib/labellab/style-background";
import type { ScenePreferences } from "@/lib/labellab/preferences";
import {
  BackgroundAutodrift,
  backgroundPointerVelocity,
} from "@/lib/background-motion";

const period = backgroundConfig.cellSize * backgroundConfig.iconSpacing;
const tile = backgroundTileUrl("berry", {
  ...backgroundConfig,
  lineOpacity: 0.2,
  iconOpacity: 0.42,
});
export default function MovingGrid({ enabled, style = "pink" }: { enabled: boolean; style?: ScenePreferences["style"] }) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [gridTile, setGridTile] = useState(tile);
  useEffect(() => {
    let alive = true;
    void loadStyleGridTile(style)
      .then((value) => { if (alive) setGridTile(value); })
      .catch(() => {});
    return () => { alive = false; };
  }, [style]);
  useEffect(() => {
    const track = trackRef.current;
    if (!track || !enabled) return;
    const surface = track.closest<HTMLElement>(".creative-space");
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const drift = new BackgroundAutodrift(backgroundConfig);
    const measureTarget = surface ?? track;
    let rectLeft = 0;
    let rectTop = 0;
    let rectHalfW = 1;
    let rectHalfH = 1;
    const updateBounds = () => {
      const rect = measureTarget.getBoundingClientRect();
      rectLeft = rect.left;
      rectTop = rect.top;
      rectHalfW = rect.width * 0.5;
      rectHalfH = rect.height * 0.5;
    };
    updateBounds();
    const boundsObserver = new ResizeObserver(updateBounds);
    boundsObserver.observe(measureTarget);

    let raf = 0,
      last = 0,
      lastPaint = 0,
      elapsed = 0,
      x = 0,
      y = 0,
      angle = 0;
    let pointerAngle: number | undefined;
    const move = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      const velocity = backgroundPointerVelocity(
        event.clientX - rectLeft - rectHalfW,
        event.clientY - rectTop - rectHalfH,
        backgroundConfig.maxSpeed,
      );
      pointerAngle = Math.atan2(velocity.y, velocity.x);
    };
    const release = () => {
      pointerAngle = undefined;
      drift.reset();
    };
    const tick = (now: number) => {
      // Cap ambient grid DOM transform commits to ~30 FPS so backdrop-filter glass panels
      // don't re-composite blurred backgrounds at 60–144 Hz while 3D WebGL renders.
      if (lastPaint > 0 && now - lastPaint < 31) {
        raf = requestAnimationFrame(tick);
        return;
      }
      const dt = Math.min((now - last) / 1000, 0.06);
      last = now;
      lastPaint = now;
      elapsed += dt;
      const target = pointerAngle ?? drift.direction(elapsed);
      angle +=
        Math.atan2(Math.sin(target - angle), Math.cos(target - angle)) *
        (1 - Math.exp(-dt / backgroundConfig.dampingSeconds));
      x = (x + Math.cos(angle) * backgroundConfig.maxSpeed * dt) % period;
      y = (y + Math.sin(angle) * backgroundConfig.maxSpeed * dt) % period;
      track.style.transform = `translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,0)`;
      raf = requestAnimationFrame(tick);
    };
    const sync = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden && !reduced.matches) {
        last = performance.now();
        lastPaint = 0;
        raf = requestAnimationFrame(tick);
      }
    };
    window.addEventListener("scroll", updateBounds, { passive: true });
    surface?.addEventListener("pointermove", move, { passive: true });
    surface?.addEventListener("pointerleave", release);
    document.addEventListener("visibilitychange", sync);
    reduced.addEventListener("change", sync);
    sync();
    return () => {
      cancelAnimationFrame(raf);
      boundsObserver.disconnect();
      window.removeEventListener("scroll", updateBounds);
      surface?.removeEventListener("pointermove", move);
      surface?.removeEventListener("pointerleave", release);
      document.removeEventListener("visibilitychange", sync);
      reduced.removeEventListener("change", sync);
    };
  }, [enabled]);
  return (
    <div className="moving-grid" aria-hidden="true" hidden={!enabled}>
      <div
        ref={trackRef}
        style={{
          inset: -period,
          backgroundImage: `url("${gridTile}")`,
          backgroundSize: `${period}px ${period}px`,
        }}
      />
    </div>
  );
}
