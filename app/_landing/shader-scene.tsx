import { ShaderGradientCanvas } from "@shadergradient/react";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo } from "react";
import { Color, Vector2 } from "three";
import { fragmentShader, silk, vertexShader } from "./silk.ts";

type Props = {
  color1: string;
  color2: string;
  color3: string;
  speed: number;
  ambient: boolean;
  onFailure: (failed: boolean) => void;
};

function SilkPlane({ color1, color2, color3, speed, ambient, onFailure }: Props) {
  const gl = useThree((state) => state.gl);
  const uniforms = useMemo(() => ({
    time: { value: 0 }, aspect: { value: 1 },
    strength: { value: silk.distortionStrength }, radius: { value: silk.interactionRadius },
    pointer: { value: new Vector2() }, trail: { value: new Vector2() },
    flow: { value: new Vector2() },
    ivory: { value: new Color(color1) }, coral: { value: new Color(color2) },
    peach: { value: new Color(color3) }, forest: { value: new Color(silk.palette.forest) },
    mint: { value: new Color(silk.palette.mint) }, sage: { value: new Color(silk.palette.sage) },
  }), [color1, color2, color3]);
  const input = useMemo(() => ({ target: new Vector2(), velocity: new Vector2() }), []);

  useLayoutEffect(() => {
    const previous = gl.debug.onShaderError;
    gl.debug.onShaderError = () => onFailure(true);
    return () => { gl.debug.onShaderError = previous; };
  }, [gl, onFailure]);

  useEffect(() => {
    const canvas = gl.domElement;
    const hero = canvas.closest<HTMLElement>(".hero");
    if (!hero || ambient) return;
    const { target, velocity } = input;
    let last = 0;
    function move(event: PointerEvent) {
      if (event.pointerType !== "mouse") return;
      // Map the hero's events into the oversized, masked canvas, including after scroll.
      const box = canvas.getBoundingClientRect();
      if (!box.width || !box.height) return;
      const x = (event.clientX - box.left) / box.width;
      const y = 1 - (event.clientY - box.top) / box.height;
      const dt = (event.timeStamp - last) / 1000;
      if (!last || dt > 0.25) {
        uniforms.pointer.value.set(x, y);
        uniforms.trail.value.set(x, y);
        velocity.set(0, 0);
      } else {
        velocity.set((x - target.x) * box.width / box.height, y - target.y)
          .multiplyScalar(silk.velocitySensitivity / Math.max(dt, 0.004))
          .clampLength(0, 1);
      }
      target.set(x, y);
      last = event.timeStamp;
    }
    function release() {
      last = 0;
      velocity.set(0, 0);
    }
    hero.addEventListener("pointermove", move, { passive: true });
    hero.addEventListener("pointerleave", release);
    hero.addEventListener("pointercancel", release);
    window.addEventListener("blur", release);
    return () => {
      hero.removeEventListener("pointermove", move);
      hero.removeEventListener("pointerleave", release);
      hero.removeEventListener("pointercancel", release);
      window.removeEventListener("blur", release);
    };
  }, [ambient, gl, input, uniforms]);

  useFrame(({ size }, delta) => {
    const dt = Math.min(delta, 0.05);
    const follow = 1 - Math.exp(-silk.pointerSmoothing * dt);
    uniforms.aspect.value = size.width / Math.max(1, size.height);
    uniforms.time.value += dt * speed * (ambient ? 0.5 : 1);
    uniforms.pointer.value.lerp(input.target, follow);
    uniforms.trail.value.lerp(uniforms.pointer.value, 1 - Math.exp(-6 * dt));
    uniforms.flow.value.lerp(input.velocity, follow);
    input.velocity.multiplyScalar(Math.exp(-silk.dissipationSpeed * dt));
  });

  return (
    <mesh frustumCulled={false}>
      <planeGeometry args={[2, 2]} />
      <shaderMaterial uniforms={uniforms} vertexShader={vertexShader} fragmentShader={fragmentShader}
        depthTest={false} depthWrite={false} />
    </mesh>
  );
}

export default function ShaderScene(props: Props) {
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  return (
    <ShaderGradientCanvas lazyLoad={false} pixelDensity={coarse || props.ambient ? 0.5 : 0.8}
      pointerEvents="none" powerPreference="low-power">
      <SilkPlane {...props} />
    </ShaderGradientCanvas>
  );
}
