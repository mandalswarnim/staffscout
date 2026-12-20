// Speeds are per second. Radius and displacement are fractions of canvas height.
export const silk = {
  ambientSpeed: 0.15,
  distortionStrength: 0.092,
  interactionRadius: 0.22,
  pointerSmoothing: 14,
  velocitySensitivity: 1.25,
  dissipationSpeed: 4.2,
  palette: {
    ivory: "#F8F7F4", forest: "#3B6B3D", sage: "#B8D5BC",
    mint: "#DFF1E5", peach: "#FFD5B8", coral: "#F5A695",
  },
};

export const vertexShader = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0., 1.);
  }
`;

export const fragmentShader = `
  varying vec2 vUv;
  uniform float time, aspect, radius, strength;
  uniform vec2 pointer, trail, flow;
  uniform vec3 ivory, forest, sage, mint, peach, coral;

  // Stretch along the stroke and curl the two edges back into the wake.
  vec2 wake(vec2 offset) {
    float r2 = dot(offset, offset);
    return (flow - 1.45 * offset * dot(offset, flow)) * exp(-1.6 * r2);
  }

  void main() {
    vec2 scale = vec2(aspect, 1.);
    vec2 p = vUv;
    vec2 drag = wake((p - pointer) * scale / radius);
    drag += 0.55 * wake((p - trail) * scale / (radius * 1.2));
    p -= strength * drag / scale;

    // Broad folds with different wavelengths, warped before colour mixing.
    float x = p.x + .055 * sin(6. * p.y + time);
    float y = p.y + .10 * sin(7. * x - .65 * time)
                  + .045 * sin(12. * x + 4. * p.y + time);
    float fold = sin(13. * y - 4. * x + time);
    float ribbon = smoothstep(-.95, .95, fold);
    vec3 green = mix(mint, sage, ribbon);
    green = mix(green, forest, .48 * smoothstep(.4, 1., fold));
    vec3 warm = mix(peach, coral, smoothstep(-.6, 1., sin(11. * y + 3. * x)));
    float seam = x + .105 * sin(7. * y + .5 * time);
    vec3 colour = mix(green, warm, smoothstep(.35, .68, seam));
    colour = mix(colour, ivory, .60 * smoothstep(.68, .94, p.y));
    gl_FragColor = vec4(colour, 1.);
    // ShaderGradientCanvas uses linear output. Encode the final mix for display.
    gl_FragColor = sRGBTransferOETF(gl_FragColor);
  }
`;
