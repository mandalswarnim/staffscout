"use client";

import { Pause, Play } from "lucide-react";
import { UNIT, createAurora, runAurora } from "./aurora-motion.ts";
import { useEffect, useRef, useState } from "react";
import type { Concept } from "./concepts.ts";

// A full-bleed gradient that the pointer moves through like a hand through silk or water.
//
// All concepts use the same drag and sideways spread. In each one,
// the pointer is followed with inertia, and every ~25ms it drops a "wake" point carrying its
// velocity. The shader drags the gradient along each point's velocity, parts it sideways a
// little (the two eddies either side of a moving finger), and the points drift on and fade over
// about a second, so the surface trails behind the hand and settles back by itself.
// No spotlight: the pointer only moves colour that is already there.

const N = 24; // wake points


const VERT = `attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}`;

const FRAG = `
precision highp float;
uniform vec2 uRes;
uniform float uUnit, uTime, uCalm, uDrag;
uniform int uMode;
uniform vec3 uBg, uP0, uP1, uP2, uP3, uP4;
uniform vec4 uPts[${N}];
uniform float uStr[${N}];

float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); vec2 u=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),u.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),u.x),u.y); }
float fbm(vec2 p){ float v=0.,a=.5; mat2 m=mat2(1.6,1.2,-1.2,1.6);
  for(int i=0;i<4;i++){ v+=a*noise(p); p=m*p; a*=.5; } return v; }
// fbm crowds around .47; spread it to 0..1 so the palette is actually reached
float st(float v){ return clamp((v-.47)*2.6+.5,0.,1.); }

vec3 silk(vec2 q,float t){
  vec2 w=vec2(st(fbm(q*1.1+vec2(0.,t*.05))),st(fbm(q*1.1+vec2(5.2,1.3)-vec2(t*.04,0.))));
  float n=st(fbm(q*1.4+1.2*w+vec2(t*.02)));
  float fold=sin((q.x*.9-q.y*.5+n*2.6)*3.2);
  vec3 c=mix(uP0,uP1,smoothstep(.25,.68,n));
  c=mix(c,uP2,smoothstep(.5,.8,w.x)*.8);
  c=mix(c,uP3,smoothstep(.46,.76,w.y)*.8);
  c=mix(c,uP4,smoothstep(.6,.82,n)*smoothstep(.5,.72,w.y)*.45);
  c+=pow(.5+.5*fold,8.)*.09;          // light along the crest of each fold
  c*=1.-pow(.5-.5*fold,6.)*.05;        // a breath of shade in the trough
  return c;
}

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

float hgt(vec2 q,float t){ return st(fbm(q*.85+vec2(t*.02,-t*.015)+.7*fbm(q*1.25-t*.02))); }
vec3 porcelain(vec2 q,float t){
  float e=.012, h=hgt(q,t);
  vec2 g=vec2(hgt(q+vec2(e,0.),t)-h,hgt(q+vec2(0.,e),t)-h)/e;
  vec3 nrm=normalize(vec3(-g*.14,1.));
  float m=st(fbm((q+nrm.xy*.14)*1.15+3.1));     // what is seen through the glaze, bent by it
  vec3 c=mix(uP0,uP1,smoothstep(.34,.74,h)*.85);
  c=mix(c,uP2,smoothstep(.44,.78,m)*.8);
  c=mix(c,uP3,smoothstep(.72,.92,m)*smoothstep(.5,.8,h)*.28);
  float spec=pow(max(dot(nrm,normalize(vec3(-.4,.5,.76))),0.),46.);
  c=mix(c,uP4,spec*.55);
  c+=spec*.10;
  return c;
}

void main(){
  vec2 p=gl_FragCoord.xy/uUnit;
  vec2 disp=vec2(0.);
  for(int i=0;i<${N};i++){
    vec4 k=uPts[i]; float s=uStr[i];
    if(s <= 0. || (uMode != 1 && s < .002)) continue;
    vec2 d=p-k.xy;
    // Like pigment in water, old strokes spread out as they lose intensity.
    float width=uMode==1 ? mix(.16,.06,s) : .05;
    float w=s*exp(-dot(d,d)/width);
    vec2 v=k.zw;
    float sp=length(v);
    vec2 side=sp>1e-4?vec2(-v.y,v.x)/sp:vec2(0.);
    disp+=v*w+side*dot(d,side)*sp*w*1.6;   // drag along the stroke, part to either side
  }
  if(uMode==1){
    // Keep overlapping strokes from folding the narrow green ribbons over.
    disp *= .5 * inversesqrt(1. + 1.95 * dot(disp,disp));
  }
  vec2 q=p-disp*uDrag;
  float t=uTime;
  vec3 c=uMode==0?silk(q,t):uMode==1?aurora(q,t):porcelain(q,t);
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

export default function SilkField({ concept }: { concept: Concept }) {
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
      console.warn("[silk-field]", err);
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
    gl.uniform1i(u("uMode"), concept.mode);
    gl.uniform1f(u("uCalm"), concept.calm);
    gl.uniform1f(u("uDrag"), concept.drag);
    gl.uniform3fv(u("uBg"), rgb(concept.bg));
    concept.palette.forEach((hex, i) => gl.uniform3fv(u(`uP${i}`), rgb(hex)));

    const pts = new Float32Array(N * 4);
    const str = new Float32Array(N);
    let head = 0;
    let scale = 1;

    // Render at about half the device resolution: the field is soft, and this keeps it cheap.
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = canvas.clientWidth, h = canvas.clientHeight;
      scale = Math.min(dpr * 0.5, Math.sqrt(1_100_000 / Math.max(1, w * h)));
      canvas.width = Math.max(1, Math.round(w * scale));
      canvas.height = Math.max(1, Math.round(h * scale));
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uUnit, UNIT * scale);
    };
    resize();
    if (concept.id === "aurora") {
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
    }
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    // Pointer, in shader units (y up), followed with inertia.
    const raw = { x: 0, y: 0, on: false };
    const sm = { x: 0, y: 0 }, prev = { x: 0, y: 0 };
    let primed = false;
    const onMove = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      const x = e.clientX - r.left, y = e.clientY - r.top;
      raw.on = x >= 0 && y >= 0 && x <= r.width && y <= r.height;
      raw.x = x / UNIT;
      raw.y = (r.height - y) / UNIT;
      if (!primed && raw.on) { sm.x = prev.x = raw.x; sm.y = prev.y = raw.y; primed = true; }
    };
    const onLeave = () => { raw.on = false; };

    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const t0 = performance.now() - 40_000; // start mid-flow, not at a symmetric first frame
    let visible = true, raf = 0, last = performance.now(), emit = 0;

    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (raw.on && primed) {
        const f = 1 - Math.exp(-dt * 7); // inertia: the surface lags the hand slightly
        sm.x += (raw.x - sm.x) * f;
        sm.y += (raw.y - sm.y) * f;
      }
      let vx = (sm.x - prev.x) / Math.max(dt, 1e-3), vy = (sm.y - prev.y) / Math.max(dt, 1e-3);
      prev.x = sm.x; prev.y = sm.y;
      const sp = Math.hypot(vx, vy), cap = 3;
      if (sp > cap) { vx *= cap / sp; vy *= cap / sp; }
      emit += dt;
      if (raw.on && sp > 0.03 && emit > 0.025) {
        emit = 0;
        pts.set([sm.x, sm.y, vx * 0.085, vy * 0.085], head * 4);
        str[head] = 1;
        head = (head + 1) % N;
      }
      const fade = Math.exp(-dt / 1.1), slow = Math.exp(-dt / 1.4);
      for (let i = 0; i < N; i++) {
        if (str[i] < 0.002) { str[i] = 0; continue; }
        str[i] *= fade;
        pts[i * 4] += pts[i * 4 + 2] * dt * 0.9; // the wake keeps travelling a little
        pts[i * 4 + 1] += pts[i * 4 + 3] * dt * 0.9;
        pts[i * 4 + 2] *= slow;
        pts[i * 4 + 3] *= slow;
      }
      gl.uniform4fv(uPts, pts);
      gl.uniform1fv(uStr, str);
      gl.uniform1f(uTime, motion.matches ? 40 : (now - t0) / 1000);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      canvas.dataset.live = "true"; // fade in only once there is a real frame
    };
    const loop = (now: number) => {
      draw(now);
      raf = visible && !motion.matches ? requestAnimationFrame(loop) : 0;
    };
    const start = () => {
      if (!raf && visible && !motion.matches) { last = performance.now(); raf = requestAnimationFrame(loop); }
      if (motion.matches) draw(performance.now()); // one still frame
    };
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible) start(); else { cancelAnimationFrame(raf); raf = 0; }
    });
    io.observe(canvas);
    const onMotion = () => { cancelAnimationFrame(raf); raf = 0; start(); };
    motion.addEventListener("change", onMotion);
    window.addEventListener("pointermove", onMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    start();

    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      motion.removeEventListener("change", onMotion);
      window.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      // Not loseContext(): Strict Mode remounts on the same canvas and would get a dead context.
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
      delete canvas.dataset.live;
    };
  }, [concept, generation]);

  const label = paused ? "Resume motion" : "Pause motion";
  return (
    <>
      <div className="pv-field" aria-hidden="true">
        <canvas ref={ref} className="pv-field__canvas" aria-hidden="true" />
      </div>
      {concept.id === "aurora" && paused !== null && (
        <button type="button" className="pv-motion" role="switch" aria-checked={!paused}
          aria-label="Motion" title={label}
          onClick={() => toggle.current?.()}>
          <span className="pv-motion__icon" aria-hidden="true">
            <Pause size={14} />
            <Play size={14} />
          </span>
          <span>Motion <span className="pv-motion__state">
            <span>on</span><span>off</span>
          </span></span>
        </button>
      )}
    </>
  );
}
