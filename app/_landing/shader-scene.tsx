import { ShaderGradient, ShaderGradientCanvas } from "@shadergradient/react";
import { useThree } from "@react-three/fiber";
import { useLayoutEffect } from "react";

type Props = {
  color1: string;
  color2: string;
  color3: string;
  speed: number;
  ambient: boolean;
  onFailure: (failed: boolean) => void;
};

// Shader compilation failures don't throw through React's error boundary.
function ShaderErrors({ onFailure }: Pick<Props, "onFailure">) {
  const gl = useThree((state) => state.gl);
  useLayoutEffect(() => {
    const previous = gl.debug.onShaderError;
    gl.debug.onShaderError = () => onFailure(true);
    return () => { gl.debug.onShaderError = previous; };
  }, [gl, onFailure]);
  return null;
}

export default function ShaderScene({ color1, color2, color3, speed, ambient, onFailure }: Props) {
  return (
    <ShaderGradientCanvas lazyLoad={false} pixelDensity={ambient ? 0.65 : 1}
      pointerEvents="none" powerPreference="low-power">
      <ShaderErrors onFailure={onFailure} />
      <ShaderGradient
        control="props"
        type="plane"
        animate="on"
        grain="off"
        lightType="3d"
        enableTransition={false}
        color1={color1}
        color2={color2}
        color3={color3}
        uSpeed={ambient ? speed * 0.5 : speed}
        uTime={2}
        uStrength={ambient ? 1.4 : 2.2}
        uFrequency={3.2}
        uDensity={1}
        cDistance={3.6}
        cPolarAngle={90}
        cAzimuthAngle={180}
      />
    </ShaderGradientCanvas>
  );
}
