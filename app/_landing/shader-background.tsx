"use client";

import { Component, lazy, memo, Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { silk } from "./silk.ts";
import "./shader-background.css";

const ShaderScene = lazy(() => import("./shader-scene.tsx"));

type Props = {
  color1?: string;
  color2?: string;
  color3?: string;
  speed?: number;
  variant?: "hero" | "ambient";
  className?: string;
};

class ShaderBoundary extends Component<{ children: ReactNode }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

function ShaderBackground({
  color1 = silk.palette.ivory,
  color2 = silk.palette.coral,
  color3 = silk.palette.peach,
  speed = silk.ambientSpeed,
  variant = "hero",
  className = "",
}: Props) {
  const host = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const element = host.current;
    if (!element || failed || !window.IntersectionObserver || !window.WebGL2RenderingContext) return;
    // The canvas doubles the page's JavaScript and keeps the GPU busy. Phones and tablets,
    // data saver and low-memory devices keep the still CSS painting (gradient-scene.css), which
    // looks nearly the same, and never download three.js.
    const nav = navigator as Navigator & { connection?: { saveData?: boolean }; deviceMemory?: number };
    if (!window.matchMedia("(min-width: 861px)").matches || nav.connection?.saveData || (nav.deviceMemory ?? 8) < 4) return;

    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let visible = false;
    const update = () => setActive(visible && !document.hidden && !motion.matches);
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      update();
    });
    observer.observe(element);
    motion.addEventListener("change", update);
    document.addEventListener("visibilitychange", update);

    // WebGL events don't bubble. Capture them on the wrapper even during canvas creation.
    const fallback = () => setFailed(true);
    element.addEventListener("webglcontextlost", fallback, true);
    element.addEventListener("webglcontextcreationerror", fallback, true);
    return () => {
      observer.disconnect();
      motion.removeEventListener("change", update);
      document.removeEventListener("visibilitychange", update);
      element.removeEventListener("webglcontextlost", fallback, true);
      element.removeEventListener("webglcontextcreationerror", fallback, true);
    };
  }, [failed]);

  return (
    <div ref={host} aria-hidden="true" className={`shader-background ${className}`} data-variant={variant}>
      {active && !failed && (
        <ShaderBoundary>
          <Suspense fallback={null}>
            <ShaderScene color1={color1} color2={color2} color3={color3}
              speed={speed} ambient={variant === "ambient"} onFailure={setFailed} />
          </Suspense>
        </ShaderBoundary>
      )}
    </div>
  );
}

export default memo(ShaderBackground);
