"use client";

import { Pause, Play } from "lucide-react";
import { UNIT, createAurora, runAurora } from "./aurora-motion.ts";
import { useEffect, useRef, useState } from "react";
const palette = ["#FFFFFF", "#D3EEDF", "#A6CDB0", "#3E9A74", "#3B6B3D"];

const N = 24; // wake points


const VERT = `attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}`;

const FRAG = `
precision highp float;
uniform vec2 uRes;
uniform float uUnit, uTime, uCalm, uDrag;

uniform vec3 uBg, uP0, uP1, uP2, uP3, uP4;
uniform vec4 uPts[${N}];
uniform float uStr[${N}];

float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); vec2 u=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),u.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),u.x),u.y); }
float fbm(vec2 p){ float v=0.,a=.5; mat2 m=mat2(1.6,1.2,-1.2,1.6);
  for(int i=0;i<4;i++){ v+=a*noise(p); p=m*p; a*=.5; } return v; }
vec3 aurora(vec2 q,float t){
  float H=uRes.y/uUnit;                       // field height in units: ribbons sit by proportion
  float wv=fbm(vec2(q.x*.5+t*.03,t*.02));
  vec3 c=uP0;
  for(int k=0;k<3;k++){
    float fk=float(k);
    float yc=H*(.2+.17*fk)+.14*sin(q.x*(1.0+.35*fk)+t*(.11+.04*fk)+fk*2.1)+.24*(wv-.5);
    // A slow travelling breath, strongest in the emerald ribbon.
    // Use the simulation clock so pausing holds the exact shape.
    float breath=sin(t*.86-q.x*1.8+fk*.65)*(1.-.25*fk);
    yc+=.036*breath;
    float d=(q.y-yc)/((.1+.05*fk)*(1.+.15*breath));
    float band=exp(-d*d);
    float rays=.78+.22*sin(q.x*6.5+fbm(q*1.8+vec2(t*.05,0.))*6.);
    float veil=exp(-max(q.y-yc,0.)*2.6)*smoothstep(-.04,.06,q.y-yc)*.3;   // curtain rising off it
    vec3 col=k==0?uP3:(k==1?uP2:uP1);
    float a=k==0?.5:(k==1?.7:.85);
    c=mix(c,col,clamp((band*rays+veil)*a,0.,1.));
    if(k==0) c=mix(c,uP4,pow(band,5.)*.22);
  }
  return c;
}

void main(){
  vec2 p=gl_FragCoord.xy/uUnit;
  vec2 disp=vec2(0.);
  for(int i=0;i<${N};i++){
    vec4 k=uPts[i]; float s=uStr[i];
    if(s <= 0.) continue;
    vec2 d=p-k.xy;
    // Like pigment in water, old strokes spread out as they lose intensity.
    float width=mix(.16,.06,s);
    float w=s*exp(-dot(d,d)/width);
    vec2 v=k.zw;
    float sp=length(v);
    vec2 side=sp>1e-4?vec2(-v.y,v.x)/sp:vec2(0.);
    disp+=v*w+side*dot(d,side)*sp*w*1.6;   // drag along the stroke, part to either side
  }
  // Keep overlapping strokes from folding the narrow green ribbons over.
  disp *= .5 * inversesqrt(1. + 1.95 * dot(disp,disp));
  vec2 q=p-disp*uDrag;
  float t=uTime;
  vec3 c=aurora(q,t);
  // Calm behind the headline, fullest around the demo, gone again at the very bottom.
  float y=1.-gl_FragCoord.y/uRes.y;
  float k=mix(uCalm,1.,smoothstep(.06,.62,y));
  c=mix(uBg,c,k);
  c+=(hash(gl_FragCoord.xy+fract(t))-.5)/255.*1.5;   // dither: no banding in soft gradients
  gl_FragColor=vec4(c,1.);
}`;

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export default function AuroraField() {
  const ref = useRef<HTMLCanvasElement>(null);

  const [paused, setPaused] = useState<boolean | null>(null);
  const [generation, restore] = useState(0);
  const simulation = useRef<ReturnType<typeof createAurora> | null>(null);
  const toggle = useRef<(() => void) | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const gl = canvas.getContext("webgl", { antialias: false, alpha: false, powerPreference: "low-power", preserveDrawingBuffer: false });
    if (!gl) return; // the CSS gradient behind the canvas stays as the fallback

    const shader = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? "shader");
      return s;
    };
    let prog: WebGLProgram;
    try {
      prog = gl.createProgram()!;
      gl.attachShader(prog, shader(gl.VERTEX_SHADER, VERT));
      gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FRAG));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) ?? "link");
    } catch (err) {
      console.warn("[aurora-field]", err);
      return;
    }
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "a");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    const u = (name: string) => gl.getUniformLocation(prog, name);
    const uRes = u("uRes"), uUnit = u("uUnit"), uTime = u("uTime"), uPts = u("uPts"), uStr = u("uStr");
    gl.uniform1f(u("uCalm"), 0.16);
    gl.uniform1f(u("uDrag"), 0.85);
    gl.uniform3fv(u("uBg"), rgb(palette[0]));
    palette.forEach((hex, i) => gl.uniform3fv(u(`uP${i}`), rgb(hex)));

    // Render at about half the device resolution: the field is soft, and this keeps it cheap.
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = canvas.clientWidth, h = canvas.clientHeight;
      const scale = Math.min(dpr * 0.5, Math.sqrt(1_100_000 / Math.max(1, w * h)));
      canvas.width = Math.max(1, Math.round(w * scale));
      canvas.height = Math.max(1, Math.round(h * scale));
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uUnit, UNIT * scale);
    };
    resize();
    const state = simulation.current ??= createAurora(N);
    const render = () => {
      gl.uniform4fv(uPts, state.flow.points);
      gl.uniform1fv(uStr, state.flow.strengths);
      gl.uniform1f(uTime, state.time);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (!canvas.dataset.live) canvas.dataset.live = "true";
    };
    const controller = runAurora(canvas, state, render, resize, setPaused);
    toggle.current = controller.toggle;
    const lost = (event: Event) => {
      event.preventDefault();
      controller.dispose();
      toggle.current = null;
      setPaused(null);
      delete canvas.dataset.live;
    };
    const restored = () => restore((value) => value + 1);
    canvas.addEventListener("webglcontextlost", lost);
    canvas.addEventListener("webglcontextrestored", restored);
    return () => {
      controller.dispose();
      toggle.current = null;
      canvas.removeEventListener("webglcontextlost", lost);
      canvas.removeEventListener("webglcontextrestored", restored);
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
      delete canvas.dataset.live;
    };
  }, [generation]);

  const label = paused ? "Resume motion" : "Pause motion";
  return (
    <>
      <div className="aurora-field" aria-hidden="true">
        <canvas ref={ref} className="aurora-field__canvas" aria-hidden="true" />
      </div>
      {paused !== null && (
        <button type="button" className="aurora-motion" role="switch" aria-checked={!paused}
          aria-label="Motion" title={label}
          onClick={() => toggle.current?.()}>
          <span className="aurora-motion__icon" aria-hidden="true">
            <Pause size={14} />
            <Play size={14} />
          </span>
          <span>Motion <span className="aurora-motion__state">
            <span>on</span><span>off</span>
          </span></span>
        </button>
      )}
    </>
  );
}
