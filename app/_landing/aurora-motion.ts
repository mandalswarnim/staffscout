export const UNIT = 820;

// Organic Silk's pointer response, with a slightly longer, spreading wake.
export const auroraMotion = {
  follow: 11,
  speedLimit: 3,
  impulse: 0.085,
  interval: 1 / 30,
  fadeTime: 1.25,
  slowTime: 1.5,
  drift: 1.48,
};

export const motionKey = "staffscout:forest-aurora:motion";

export function createFlow(count: number) {
  const config = auroraMotion;
  const points = new Float32Array(count * 4);
  const strengths = new Float32Array(count);
  let next = 0, remainder = 0;
  let sampled = false, x = 0, y = 0, centreX = 0, centreY = 0;

  function sample(px: number, py: number) {
    if (!sampled) {
      centreX = px;
      centreY = py;
      sampled = true;
    }
    x = px;
    y = py;
  }

  function advance(dt: number) {
    if (dt <= 0) return;
    const slow = Math.exp(-dt / config.slowTime);
    const fade = Math.exp(-dt / config.fadeTime);
    const travel = config.drift * config.slowTime * (1 - slow);
    for (let i = 0; i < count; i++) {
      if (strengths[i] < 0.002) { strengths[i] = 0; continue; }
      const j = i * 4;
      strengths[i] *= fade;
      points[j] += points[j + 2] * travel;
      points[j + 1] += points[j + 3] * travel;
      points[j + 2] *= slow;
      points[j + 3] *= slow;
    }
    if (!sampled) return;

    // Sample the same exponential curve at fixed intervals on all displays.
    const dx = x - centreX, dy = y - centreY;
    const distance = Math.hypot(dx, dy);
    remainder += dt;
    while (remainder >= config.interval) {
      remainder -= config.interval;
      const lag = Math.exp(-config.follow * (dt - remainder));
      const speed = Math.min(config.speedLimit, distance * lag * config.follow);
      if (speed < 0.03) continue;
      const scale = speed * config.impulse / distance;
      const j = next * 4;
      points[j] = x - dx * lag;
      points[j + 1] = y - dy * lag;
      points[j + 2] = dx * scale;
      points[j + 3] = dy * scale;
      strengths[next] = 1;
      next = (next + 1) % count;
    }
    const follow = -Math.expm1(-config.follow * dt);
    centreX += dx * follow;
    centreY += dy * follow;
  }

  return { points, strengths, sample, advance, release() { sampled = false; remainder = 0; } };
}

export function createAurora(count: number) {
  return { flow: createFlow(count), time: 40 };
}

export function runAurora(
  canvas: HTMLCanvasElement,
  simulation: ReturnType<typeof createAurora>,
  render: () => void,
  resize: () => void,
  setPaused: (paused: boolean) => void,
) {
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let preference: string | null = null;
  try { preference = localStorage.getItem(motionKey); } catch { /* Storage may be blocked. */ }
  let paused = preference === "paused" || (preference !== "running" && motion.matches);
  let visible = false, raf = 0, last = 0;
  const { flow } = simulation;
  let disposed = false;

  function tick(now: number) {
    const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
    last = now;
    simulation.time += dt;
    flow.advance(dt);
    render();
    raf = requestAnimationFrame(tick);
  }

  function sync() {
    if (disposed || paused || !visible || document.hidden) {
      cancelAnimationFrame(raf);
      raf = 0;
      flow.release();
    } else if (!raf) {
      last = performance.now();
      raf = requestAnimationFrame(tick);
    }
  }

  function toggle() {
    paused = !paused;
    // Also hold the canvas opacity if the user clicks during its first fade.
    for (const animation of canvas.getAnimations()) {
      if (paused) animation.pause();
      else animation.play();
    }
    preference = paused ? "paused" : "running";
    sync();
    setPaused(paused);
    try { localStorage.setItem(motionKey, preference); } catch { /* Session only. */ }
  }

  function onMotion() {
    if (preference !== null) return;
    paused = motion.matches;
    sync();
    setPaused(paused);
  }

  function move(event: PointerEvent) {
    if (!raf) return;
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left, y = rect.bottom - event.clientY;
    if (x < 0 || y < 0 || x > rect.width || y > rect.height) return flow.release();
    flow.sample(x / UNIT, y / UNIT);
  }

  // Resize and restoration repaint the stored uniforms without stepping the clock.
  const ro = new ResizeObserver(() => {
    flow.release();
    resize();
    render();
  });
  const io = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    sync();
  });
  ro.observe(canvas);
  io.observe(canvas);
  motion.addEventListener("change", onMotion);
  document.addEventListener("visibilitychange", sync);
  window.addEventListener("pointermove", move, { passive: true });
  window.addEventListener("pointercancel", flow.release);
  window.addEventListener("blur", flow.release);
  document.documentElement.addEventListener("pointerleave", flow.release);
  setPaused(paused);
  render();

  return {
    toggle,
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      flow.release();
      ro.disconnect();
      io.disconnect();
      motion.removeEventListener("change", onMotion);
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointercancel", flow.release);
      window.removeEventListener("blur", flow.release);
      document.documentElement.removeEventListener("pointerleave", flow.release);
    },
  };
}
