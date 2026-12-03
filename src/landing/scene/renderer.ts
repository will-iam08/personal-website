/**
 * The hero scene's renderer (v4): two small programs in raw WebGL 1, run in a Web Worker on an OffscreenCanvas when the
 * browser can (./heroWorker.ts), otherwise inline (./heroScene.ts). Driven only by messages (RenderMsg), positions in CSS px.
 *
 * v4 is about restraint: the background is one full-screen pass that paints a soft, out-of-focus view into the lab, and a
 * sparse point pass adds depth.
 *   atrium (default)  the lab atrium seen through a long lens: defocused ceiling light panels, the oculus and its light
 *                     shaft, the pool where it lands, and the lab's strip lights blurred to soft lines in the theme accent
 *   grid   (?bg=grid) a fine blueprint grid that lenses gently toward the cursor, with slow oscilloscope traces
 * Over both: a few hundred dust motes with real depth of field (near and far ones become soft bokeh discs, brightest inside
 * the light shaft), a few distant instrument glows, and the name particles, which pull into focus as they assemble.
 * Film grain, vignette and a slow intro are in the background pass, so the canvas is opaque and owns the look.
 *
 * Interactions are quiet: the cursor bends nearby motes with a soft light falloff; a click sends a faint ripple; holding
 * the button is a gentle gravity well; hovering the lab card lights its edge; clicking it pulls the field out of focus and
 * gathers the light into the button (~1.1 s) before the transit opens from there.
 */
import type { BgId, ScenePalette } from '../theme'

const HEAD = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
`

const BG_VS = `
attribute vec2 aXY;
void main() { gl_Position = vec4(aXY, 0.0, 1.0); }
`

const BG_FS = `${HEAD}
uniform vec2 uRes;
uniform float uTime, uAspect, uScroll, uIntro, uPortal, uHint, uHover, uMode, uGrainT, uLinePx;
uniform vec2 uMouse, uPortalPos, uCard, uTilt;
uniform vec4 uBurst[3];
uniform vec4 uCalm;
uniform vec3 uBg, uLight, uAcc;

float hash(vec2 p) { p = fract(p * vec2(443.897, 441.423)); p += dot(p, p.yx + 19.19); return fract((p.x + p.y) * p.x); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float seg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h); }
float box(vec2 p, vec2 b) { vec2 d = abs(p) - b; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }
float soft(float d, float w) { d = max(d, 0.0); return exp(-d * d / (w * w)); }

void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  vec2 p = vec2((uv.x * 2.0 - 1.0) * uAspect, uv.y * 2.0 - 1.0);
  // the room sits a little behind the page: slow parallax with the cursor, and it rises as the page scrolls
  vec2 q = p - uTilt * vec2(0.035, 0.02) + vec2(sin(uTime * 0.021) * 0.012, uScroll * 0.3);
  vec3 col = uBg;

  if (uMode < 0.5) {
    // ---- atrium ----
    // ceiling bounce: the upper middle is a touch lighter
    col += uLight * 0.022 * smoothstep(-0.3, 1.2, q.y) * exp(-q.x * q.x * 0.5);
    // ceiling light panels, far out of focus: two banks of bars either side of the oculus
    float panels = 0.0;
    for (int i = 0; i < 6; i++) {
      float fi = float(i);
      float y = 0.6 + fi * 0.065;
      float hw = 0.13 + fi * 0.018;
      float cx = 0.36 + fi * 0.035;
      float w = 0.016 + 0.004 * fi;
      panels += soft(box(q - vec2(-cx, y), vec2(hw, 0.003)), w) + soft(box(q - vec2(cx, y), vec2(hw, 0.003)), w);
    }
    col += uLight * panels * 0.055;
    // the oculus: a faint ring
    float rg = abs(length((q - vec2(0.0, 0.84)) * vec2(1.0, 2.2)) - 0.12);
    col += uLight * exp(-rg * rg / 0.0006) * 0.1;
    // the light shaft, oculus to plinth, breathing slowly with drifting density
    float t = clamp((0.84 - q.y) / 1.44, 0.0, 1.0);
    float hw = mix(0.03, 0.2, t);
    float ax = q.x / hw;
    float shaft = exp(-ax * ax * 1.5) * smoothstep(0.0, 0.05, t) * (1.0 - smoothstep(0.82, 1.02, t));
    float dens = 0.75 + 0.25 * vnoise(vec2(q.x * 7.0, q.y * 2.5 - uTime * 0.06)) ;
    float breathe = 0.9 + 0.1 * sin(uTime * 0.25);
    col += uLight * shaft * 0.2 * dens * breathe * (1.0 - 0.5 * t);
    // where it lands: a soft pool on the honed floor
    vec2 fp = (q - vec2(0.0, -0.62)) * vec2(1.0, 4.2);
    col += uLight * exp(-dot(fp, fp) * 2.6) * 0.075;
    // the plinth the light lands on: a thin, softly lit rim
    float pr = abs(length((q - vec2(0.0, -0.6)) * vec2(1.0, 5.5)) - 0.2);
    col += uLight * exp(-pr * pr / 0.00012) * 0.09 * (0.6 + 0.4 * smoothstep(-0.66, -0.56, q.y));
    // the lab's strip lights (mezzanine edges and pillar strips), defocused into soft lines of the accent
    float s1 = seg(q, vec2(-uAspect - 0.4, 0.36), vec2(-0.52, 0.0));
    float s2 = seg(q, vec2(uAspect + 0.4, 0.36), vec2(0.52, 0.0));
    float s3 = seg(q, vec2(-uAspect - 0.4, -0.2), vec2(-0.6, -0.3));
    float s4 = seg(q, vec2(uAspect + 0.4, -0.2), vec2(0.6, -0.3));
    float strips = soft(s1, 0.012) + soft(s2, 0.012) + 0.55 * (soft(s3, 0.016) + soft(s4, 0.016));
    float halo = soft(s1, 0.07) + soft(s2, 0.07) + 0.5 * (soft(s3, 0.08) + soft(s4, 0.08));
    for (int i = 0; i < 3; i++) {
      float x = 0.78 + float(i) * 0.34;
      strips += 0.7 * (soft(seg(q, vec2(-x, -0.52), vec2(-x, -0.36)), 0.01) + soft(seg(q, vec2(x, -0.52), vec2(x, -0.36)), 0.01));
    }
    col += uAcc * (strips * 0.1 + halo * 0.02);
  } else {
    // ---- blueprint grid ----
    vec2 g = q;
    vec2 dm = p - uMouse;
    g -= dm * 0.1 * exp(-dot(dm, dm) / 0.08) * uHover;
    float lw = uLinePx;
    float sp = 0.09;
    vec2 gc = abs(fract(g / sp + 0.5) - 0.5) * sp;
    float minor = max(1.0 - smoothstep(0.0, lw * 1.4, gc.x), 1.0 - smoothstep(0.0, lw * 1.4, gc.y));
    vec2 gm = abs(fract(g / (sp * 4.0) + 0.5) - 0.5) * sp * 4.0;
    float major = max(1.0 - smoothstep(0.0, lw * 1.6, gm.x), 1.0 - smoothstep(0.0, lw * 1.6, gm.y));
    float fade = exp(-dot(q * vec2(0.5, 0.9), q * vec2(0.5, 0.9)) * 0.9);
    col += uLight * (minor * 0.022 + major * 0.04) * fade;
    // slow oscilloscope traces in the lower third
    for (int i = 0; i < 3; i++) {
      float fi = float(i);
      float y0 = -0.42 - fi * 0.13;
      float ph = g.x * (5.0 + fi * 2.0) - uTime * (0.35 + 0.12 * fi) + fi * 2.1;
      float y = y0 + 0.028 * sin(ph) * (0.6 + 0.4 * sin(g.x * 1.3 + fi)) + 0.012 * smoothstep(0.92, 1.0, sin(ph * 0.5 + 1.0));
      float d = abs(g.y - y);
      float env = smoothstep(-uAspect, -uAspect + 0.6, g.x) * (1.0 - smoothstep(uAspect - 0.6, uAspect, g.x));
      col += (fi < 0.5 ? uAcc : uLight * 0.7) * env * (exp(-d * d / (lw * lw * 2.5)) * 0.32 + exp(-d * d / 0.0008) * 0.035);
    }
    vec2 tp = (q - vec2(0.2, 1.0)) * vec2(0.8, 1.4);
    col += uLight * exp(-dot(tp, tp) * 1.4) * 0.05;
  }

  // the cursor: a soft light falloff, no glow sprite
  vec2 dc = p - uMouse;
  col += uLight * 0.03 * exp(-dot(dc, dc) / 0.07) * uHover;
  // clicks: a faint ripple
  for (int i = 0; i < 3; i++) {
    vec4 b = uBurst[i];
    float age = uTime - b.z;
    if (age > 0.0 && age < 2.6) {
      float d = length(p - b.xy) - age * 0.5;
      col += uLight * 0.028 * b.w * exp(-d * d / 0.0012) * exp(-age * 1.3) * smoothstep(0.0, 0.08, age);
    }
  }
  // hovering the lab card: a soft edge light around it
  if (uHint > 0.001) {
    float e = box(p - uPortalPos, uCard);
    col += uAcc * uHint * (soft(e, 0.018) * 0.06 + soft(e, 0.12) * 0.025);
  }
  // text stays quiet: dim behind the copy
  vec2 ndc = vec2(uv.x * 2.0 - 1.0, uv.y * 2.0 - 1.0);
  vec2 cIn = smoothstep(uCalm.xy - 0.1, uCalm.xy + 0.1, ndc) * (1.0 - smoothstep(uCalm.zw - 0.1, uCalm.zw + 0.1, ndc));
  col = mix(col, uBg, 0.35 * cIn.x * cIn.y);
  // the click into the lab: the room falls out of focus and the light gathers where the button is
  if (uPortal > 0.0) {
    float a = smoothstep(0.0, 1.0, uPortal);
    vec2 pd = p - uPortalPos;
    col = mix(col, uBg * 0.7, a * 0.75);
    col += mix(uLight, uAcc, 0.35) * exp(-dot(pd, pd) / (0.004 + 0.12 * a * a)) * smoothstep(0.1, 0.9, uPortal) * 0.55;
  }
  // grade: intro, scroll, vignette, grain
  col = mix(uBg, col, uIntro);
  col = mix(col, uBg, smoothstep(0.15, 1.0, uScroll) * 0.55);
  vec2 vv = (uv - 0.5) * vec2(1.0, 1.15);
  col *= clamp(1.0 - dot(vv, vv) * 0.95, 0.0, 1.0);
  float gr = hash(floor(gl_FragCoord.xy) + uGrainT * vec2(113.0, 71.0)) - 0.5;
  col += gr * 0.026;
  gl_FragColor = vec4(col, 1.0);
}
`

const PT_VS = `
precision highp float;
attribute vec3 aPos;  // home x, y (scene units: y in [-1, 1], x in [-aspect, aspect]), depth z (0 far .. 1 near)
attribute vec4 aData; // kind (0 dust, 1 instrument glow, 2 name), seed, tone (0 light .. 1 accent), size (px)
attribute vec2 aTgt;  // name: glyph target (scene units)
uniform float uTime, uAspect, uScroll, uPortal, uPress, uHover, uPx, uIntro, uAsm, uScatter, uHint, uMaxPt, uMode, uNameVis;
uniform vec2 uMouse, uTilt, uPortalPos, uCard, uNameOff, uNameC;
uniform vec4 uBurst[3];
uniform vec4 uCalm;
uniform vec3 uLight, uAcc;
varying vec4 vCol;
varying float vSoft;

float shaftMask(vec2 q) {
  float t = clamp((0.84 - q.y) / 1.44, 0.0, 1.0);
  float hw = mix(0.03, 0.2, t) * 1.3;
  float ax = q.x / hw;
  return exp(-ax * ax) * smoothstep(0.0, 0.05, t) * (1.0 - smoothstep(0.82, 1.02, t));
}
vec2 cam(vec2 p, float z) {
  return p + uTilt * vec2(0.012 + 0.05 * z, 0.008 + 0.03 * z) + vec2(sin(uTime * 0.031), sin(uTime * 0.023 + 1.3) * 0.5) * 0.02 * z;
}

void main() {
  float k = aData.x;
  float s = aData.y;
  float z = aPos.z;
  vec2 p = aPos.xy;
  float size = aData.w;
  vec3 col = mix(uLight, uAcc, aData.z);
  float alpha = 1.0;
  float coc = abs(z - 0.55) * 1.8;
  float calmable = 1.0;

  if (k < 0.5) {
    // dust: slow eased drift in a flow field, rising a little, wrapped
    p.y = mod(p.y + 1.2 + uTime * (0.004 + 0.008 * s), 2.4) - 1.2;
    p.x += sin(uTime * 0.06 * (0.5 + s) + p.y * 2.3 + s * 6.28) * 0.045 + sin(uTime * 0.035 + p.y * 5.0) * 0.012;
    p = cam(p, z);
    p.y -= uScroll * (0.2 + 0.4 * z);
    float m = uMode < 0.5 ? shaftMask(p + vec2(0.0, uScroll * 0.3)) : 0.25 + 0.5 * exp(-p.y * p.y * 1.2);
    float bright = 0.25 + 0.75 * fract(s * 13.7) * fract(s * 13.7);
    alpha = (0.1 + 1.4 * m) * bright * (0.8 + 0.2 * sin(uTime * (0.3 + s) + s * 30.0));
  } else if (k < 1.5) {
    // distant instrument glows: fixed, breathing very slowly
    p = cam(p, z);
    p.y -= uScroll * 0.2;
    coc = 0.55 + 0.45 * fract(s * 7.0);
    alpha = 0.35 + 0.35 * (0.5 + 0.5 * sin(uTime * (0.12 + 0.3 * s) + s * 40.0));
  } else {
    // name: lifted out of the light shaft, eased into the glyphs, pulled into focus on arrival
    vec2 home = cam(p, z);
    home.y -= uScroll * (0.2 + 0.4 * z);
    vec2 tgt = aTgt + uNameOff;
    float lt = clamp((uAsm - s * 0.35) / 0.65, 0.0, 1.0);
    lt = lt < 0.5 ? 4.0 * lt * lt * lt : 1.0 - pow(-2.0 * lt + 2.0, 3.0) * 0.5;
    float sc = smoothstep(s * 0.3, s * 0.3 + 0.7, uScatter);
    float u = lt * (1.0 - sc);
    vec2 dd = tgt - home;
    p = mix(home, tgt, u) + vec2(-dd.y, dd.x) * (s - 0.5) * 0.35 * sin(3.1416 * u);
    vec2 o = tgt - uNameC;
    p += o / (length(o) + 0.08) * sin(3.1416 * sc) * (0.06 + 0.08 * s) * lt;
    coc = (1.0 - u) * 0.9;
    alpha = mix(0.22, 0.95, u) * uNameVis;
    col = uLight;
    calmable = 0.0;
  }

  // the cursor bends nearby motes away, with a soft light falloff
  vec2 d = p - uMouse;
  float r = length(d) + 1e-4;
  vec2 dir = d / r;
  float f = exp(-(r * r) / 0.03) * uHover * (1.0 - uPress);
  p += dir * f * (0.02 + 0.03 * min(z, 1.0)) * (k > 1.5 ? 0.3 : 1.0);
  alpha *= 1.0 + f * 0.7;
  // holding the button: a gentle gravity well
  float g = uPress * uHover * exp(-(r * r) / 0.2);
  if (k < 1.5) p = mix(p, uMouse + d * 0.5, g * 0.55);
  alpha *= 1.0 + g * 0.5;
  // faint ripples from clicks
  for (int i = 0; i < 3; i++) {
    vec4 b = uBurst[i];
    float age = uTime - b.z;
    if (age > 0.0 && age < 2.6) {
      vec2 bd = p - b.xy;
      float br = length(bd) + 1e-4;
      float w = exp(-(br - age * 0.5) * (br - age * 0.5) / 0.004) * exp(-age * 1.3) * b.w;
      p += bd / br * w * 0.02;
      alpha *= 1.0 + w * 0.8;
    }
  }
  // hovering the lab card: motes near it brighten a little
  if (uHint > 0.001) {
    vec2 cd = (p - uPortalPos) / (uCard + 0.2);
    alpha *= 1.0 + uHint * 0.6 * exp(-dot(cd, cd));
  }
  // the click into the lab: everything falls out of focus, then gathers into the button
  if (uPortal > 0.0) {
    coc = mix(coc, 1.0, smoothstep(0.0, 0.5, uPortal) * 0.85);
    vec2 pd = p - uPortalPos;
    float delay = clamp(length(pd) * 0.1 + s * 0.12, 0.0, 0.3);
    float tt = clamp((uPortal - 0.35 - delay) / 0.6, 0.0, 1.0);
    tt = tt * tt * (3.0 - 2.0 * tt);
    p = uPortalPos + pd * (1.0 - tt);
    alpha *= 1.0 + tt * 0.4;
  }

  vec2 ndc = vec2(p.x / uAspect, p.y);
  vec2 cIn = smoothstep(uCalm.xy - 0.08, uCalm.xy + 0.08, ndc) * (1.0 - smoothstep(uCalm.zw - 0.08, uCalm.zw + 0.08, ndc));
  alpha *= 1.0 - 0.6 * cIn.x * cIn.y * calmable;
  alpha *= k > 1.5 ? 1.0 : 1.0 - smoothstep(0.3, 1.0, uScroll) * 0.8;

  // depth of field: out-of-focus motes grow into soft discs and spread their light
  float grow = 1.0 + coc * coc * 8.0;
  alpha = min(1.0, alpha / pow(grow, 1.15));
  vSoft = coc;
  vCol = vec4(col * alpha * uIntro, alpha * uIntro);
  gl_PointSize = min(size * grow * uPx, uMaxPt);
  gl_Position = vec4(ndc, 0.0, 1.0);
}
`

const PT_FS = `
precision mediump float;
varying vec4 vCol;
varying float vSoft;
void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float r = length(c);
  // in focus: a fine gaussian point; out of focus: a flat bokeh disc with a soft edge and a faint rim
  float gauss = exp(-r * r * 5.0);
  float edge = mix(0.4, 0.18, vSoft);
  float disc = (1.0 - smoothstep(1.0 - edge, 1.0, r)) * (0.8 + 0.3 * smoothstep(0.5, 0.95, r));
  float a = mix(gauss, disc * 0.6, smoothstep(0.15, 0.55, vSoft));
  gl_FragColor = vCol * a;
}
`

function rng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

const STRIDE = 9 // aPos(3) aData(4) aTgt(2)
const K = { dust: 0, glow: 1, name: 2 } as const

export interface Counts {
  dust: number
  glows: number
  name: number
}

/** Dust and instrument glows for a given aspect (x spans ±halfW). */
function build(halfW: number, scale: number, bg: BgId) {
  const r = rng(20261203)
  const nDust = Math.round(340 * scale)
  const dust = new Float32Array(nDust * STRIDE)
  for (let i = 0; i < nDust; i++) {
    // most motes live near the light shaft; the rest anywhere
    const inShaft = bg === 'atrium' && r() < 0.62
    const x = inShaft ? (r() - 0.5) * 0.5 * (0.4 + r()) : (r() * 2 - 1) * halfW
    const z = Math.pow(r(), 0.9)
    const size = 1.1 + r() * 1.6
    dust.set([x, r() * 2.4 - 1.2, z, K.dust, r(), r() < 0.08 ? 0.6 : 0, size, 0, 0], i * STRIDE)
  }
  const nGlow = Math.round(34 * Math.max(0.6, scale))
  const glows = new Float32Array(nGlow * STRIDE)
  for (let i = 0; i < nGlow; i++) {
    // atrium: along the far wall and the floor line, a few on the mezzanines; grid: along the traces
    const side = r() < 0.5 ? -1 : 1
    const x = bg === 'atrium' ? side * (0.25 + r() * (halfW - 0.25)) : (r() * 2 - 1) * halfW
    const y = bg === 'atrium' ? (r() < 0.6 ? -0.34 - r() * 0.24 : 0.02 + r() * 0.3) : -0.4 - r() * 0.4
    glows.set([x, y, 0.08 + r() * 0.12, K.glow, r(), r() < 0.55 ? 1 : 0.15, 3 + r() * 4, 0, 0], i * STRIDE)
  }
  return { dust, nDust, glows, nGlow }
}

/** Name particles: glyph targets (scene units) plus a home in the light shaft for each. */
function buildName(targets: Float32Array) {
  const n = targets.length / 2
  const r = rng(316)
  const out = new Float32Array(n * STRIDE)
  for (let i = 0; i < n; i++) {
    const y = -0.6 + r() * 1.3
    const t = Math.min(1, Math.max(0, (0.84 - y) / 1.44))
    const x = (r() - 0.5) * 2 * (0.03 + 0.17 * t) * 1.2
    out.set([x, y, 0.3 + r() * 0.6, K.name, r(), 0, 1.1 + r() * 0.8, targets[i * 2], targets[i * 2 + 1]], i * STRIDE)
  }
  return out
}

function isWeakGpu(gl: WebGLRenderingContext): boolean {
  let name = ''
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    name = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : ''
  } catch {
    /* ignore */
  }
  if (/swiftshader|llvmpipe|software|mali-[4t]|adreno \(tm\) [345]\d\d|powervr|intel\(r\) hd graphics [2-5]/i.test(name)) return true
  const cores = navigator.hardwareConcurrency || 4
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8
  return cores <= 2 || mem <= 2
}

/** Resolves once the programs have linked, without blocking the main thread where KHR_parallel_shader_compile exists. */
function linked(gl: WebGLRenderingContext, progs: WebGLProgram[], raf: (cb: () => void) => unknown): Promise<void> {
  const ext = gl.getExtension('KHR_parallel_shader_compile') as { COMPLETION_STATUS_KHR: number } | null
  if (!ext) return Promise.resolve()
  return new Promise((done) => {
    const poll = () => (gl.isContextLost() || progs.every((p) => gl.getProgramParameter(p, ext.COMPLETION_STATUS_KHR)) ? done() : raf(poll))
    poll()
  })
}

export interface RenderOpts {
  lite: boolean
  reduced: boolean
  w: number
  h: number
  dpr: number
  pal: ScenePalette
  bg: BgId
  /** freeze the film grain (QA image diffs) */
  stillGrain?: boolean
}

export interface RenderStats {
  frames: number
  /** CPU time spent in the frame callback (EMA, ms) */
  cpuMs: number
  /** time between frames (EMA, ms) */
  dtMs: number
  quality: number
  counts: Counts
  /** name assembly progress 0..1 (1 once done or skipped) */
  asm: number
  /** how long the last assembly took from its first frame to done (ms); -1 before one ran */
  asmMs: number
}

/** Every input the renderer takes (positions in CSS px of the viewport). */
export type RenderMsg =
  | { t: 'resize'; w: number; h: number; dpr: number }
  /** cursor moved: new target; `tilt` also leans the parallax toward it */
  | { t: 'pointer'; x: number; y: number; tilt: boolean }
  /** cursor jumped there (touch start, press): no easing in */
  | { t: 'jump'; x: number; y: number }
  | { t: 'hover'; on: boolean }
  | { t: 'press'; on: boolean }
  | { t: 'tilt'; x: number; y: number }
  | { t: 'scroll'; v: number }
  | { t: 'calm'; r: [number, number, number, number] | null }
  /** hovering the lab button: the card's rect */
  | { t: 'hint'; x: number; y: number; w: number; h: number; on: boolean }
  | { t: 'portal'; x: number; y: number }
  | { t: 'burst'; x: number; y: number; s: number }
  /** glyph points of the name (CSS px, relative to `at`, the name's top-left when sampled); starts the assembly */
  | { t: 'name'; pts: Float32Array; at: [number, number]; assemble: boolean }
  /** the name moved (scroll, layout): its top-left now */
  | { t: 'nameAt'; x: number; y: number }
  | { t: 'scatter'; on: boolean }
  /** finish the assembly now (scroll, key) */
  | { t: 'skip' }
  | { t: 'active'; on: boolean }
  | { t: 'destroy' }

export interface Renderer {
  handle(m: RenderMsg): void
}

type AnyCanvas = HTMLCanvasElement | OffscreenCanvas

const scheduler = () => {
  const g = globalThis as unknown as { requestAnimationFrame?: (cb: (t: number) => void) => number; cancelAnimationFrame?: (id: number) => void }
  if (typeof g.requestAnimationFrame === 'function') {
    return { raf: (cb: (t: number) => void) => g.requestAnimationFrame!(cb), caf: (id: number) => g.cancelAnimationFrame!(id) }
  }
  return { raf: (cb: (t: number) => void) => setTimeout(() => cb(performance.now()), 16) as unknown as number, caf: (id: number) => clearTimeout(id) }
}

/** seconds the name takes to assemble (slow and eased) */
const ASM_S = 1.75
/** seconds the click into the lab takes (focus pull, then the gather) */
const PORTAL_S = 1.1

function program(gl: WebGLRenderingContext, vs: string, fs: string): WebGLProgram {
  const prog = gl.createProgram()!
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
    const s = gl.createShader(type)!
    gl.shaderSource(s, src)
    gl.compileShader(s)
    gl.attachShader(prog, s)
  }
  gl.linkProgram(prog)
  return prog
}

/**
 * Create the context, link both programs (without blocking where KHR_parallel_shader_compile exists) and build the field.
 * Resolves null when WebGL is missing, software-only or a program fails.
 */
export async function createRenderer(canvas: AnyCanvas, opts: RenderOpts, onStats: (s: RenderStats, running: boolean) => void, onLost: () => void): Promise<Renderer | null> {
  const ctx = canvas.getContext('webgl', {
    alpha: false,
    premultipliedAlpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    preserveDrawingBuffer: false,
    powerPreference: opts.lite ? 'low-power' : 'default',
    // software WebGL (no usable GPU, e.g. SwiftShader) returns null: the static CSS backdrop is the better experience there
    failIfMajorPerformanceCaveat: true,
  }) as WebGLRenderingContext | null
  if (!ctx) return null
  const gl: WebGLRenderingContext = ctx
  const { raf, caf } = scheduler()
  const bgProg = program(gl, BG_VS, BG_FS)
  const ptProg = program(gl, PT_VS, PT_FS)
  await linked(gl, [bgProg, ptProg], raf)
  if (gl.isContextLost()) return null
  for (const prog of [bgProg, ptProg]) {
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      const logs = gl.getAttachedShaders(prog)?.map((s) => gl.getShaderInfoLog(s)).join(' ') ?? ''
      console.warn('[hero] WebGL scene unavailable', gl.getProgramInfoLog(prog), logs)
      return null
    }
  }

  const uniforms = (prog: WebGLProgram, names: string[]) => Object.fromEntries(names.map((n) => [n, gl.getUniformLocation(prog, n)])) as Record<string, WebGLUniformLocation | null>
  const SHARED = ['uTime', 'uAspect', 'uScroll', 'uPortal', 'uHint', 'uHover', 'uMode', 'uMouse', 'uPortalPos', 'uCard', 'uTilt', 'uBurst', 'uCalm', 'uLight', 'uAcc']
  const ub = uniforms(bgProg, [...SHARED, 'uRes', 'uIntro', 'uGrainT', 'uLinePx', 'uBg'])
  const up = uniforms(ptProg, [...SHARED, 'uPress', 'uPx', 'uIntro', 'uAsm', 'uScatter', 'uMaxPt', 'uNameOff', 'uNameC', 'uNameVis'])
  const aXY = gl.getAttribLocation(bgProg, 'aXY')
  const aPos = gl.getAttribLocation(ptProg, 'aPos')
  const aData = gl.getAttribLocation(ptProg, 'aData')
  const aTgt = gl.getAttribLocation(ptProg, 'aTgt')
  gl.disable(gl.DEPTH_TEST)
  const ptRange = gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE) as Float32Array | null
  const maxPt = ptRange ? ptRange[1] : 64
  const mode = opts.bg === 'grid' ? 1 : 0

  const weak = isWeakGpu(gl)
  const scale = (opts.lite ? 0.5 : 1) * (weak ? 0.6 : 1)
  let quality = 1
  const counts: Counts = { dust: 0, glows: 0, name: 0 }
  const mkBuf = (data: Float32Array) => {
    const buf = gl.createBuffer()!
    gl.bindBuffer(gl.ARRAY_BUFFER, buf)
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW)
    return buf
  }
  const quad = mkBuf(new Float32Array([-1, -1, 3, -1, -1, 3]))
  let dustBuf: WebGLBuffer | null = null
  let glowBuf: WebGLBuffer | null = null
  let nameBuf: WebGLBuffer | null = null
  let builtFor = 0
  const upload = (aspect: number) => {
    const halfW = Math.max(1, aspect) * 1.1 + 0.15
    builtFor = halfW
    if (dustBuf) gl.deleteBuffer(dustBuf)
    if (glowBuf) gl.deleteBuffer(glowBuf)
    const b = build(halfW, scale, opts.bg)
    dustBuf = mkBuf(b.dust)
    glowBuf = mkBuf(b.glows)
    counts.dust = b.nDust
    counts.glows = b.nGlow
  }

  // ---- state ----
  let W = 1
  let H = 1
  let aspect = 1
  let dpr = 1
  const mouse = { x: 0, y: -0.2, tx: 0, ty: -0.2 }
  let hover = 0
  let hoverT = 0
  let press = 0
  let pressT = 0
  const tilt = { x: 0, y: 0, tx: 0, ty: 0 }
  let scroll = 0
  let portal = 0
  let portalFire = false
  const portalPos = { x: 0, y: 0 }
  const card = { x: 0.3, y: 0.3 }
  let hint = 0
  let hintT = 0
  const bursts = new Float32Array(12).fill(-100)
  let burstI = 0
  let calm = [9, 9, 9, 9]
  let active = false
  let rafId = 0
  const t0 = performance.now()
  let last = t0
  let introStart = -1
  let slowFrames = 0
  let nameTargets: Float32Array | null = null
  let nameN = 0
  let nameAt0 = [0, 0]
  let nameAt = [0, 0]
  let nameC = { x: 0, y: 0 }
  let asmStart = -1
  let asmDone = true
  let scatter = 0
  let scatterT = 0
  let asmDoneAt = -100
  const stats: RenderStats = { frames: 0, cpuMs: 0, dtMs: 16.7, quality: 1, counts, asm: 1, asmMs: -1 }

  const toScene = (cx: number, cy: number) => ({ x: ((cx / W) * 2 - 1) * aspect, y: 1 - (cy / H) * 2 })

  function setName(pts: Float32Array) {
    nameTargets = pts
    if (nameBuf) gl.deleteBuffer(nameBuf)
    const n = Math.round((pts.length / 2) * (weak ? 0.6 : 1))
    const sc = new Float32Array(n * 2)
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
    for (let i = 0; i < n; i++) {
      const p = toScene(pts[i * 2] + nameAt0[0], pts[i * 2 + 1] + nameAt0[1])
      sc[i * 2] = p.x
      sc[i * 2 + 1] = p.y
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y)
    }
    nameC = { x: (minX + maxX) / 2, y: (minY + maxY) / 2 }
    nameBuf = mkBuf(buildName(sc))
    nameN = n
    counts.name = n
  }

  const resize = (w: number, h: number, d: number) => {
    W = Math.max(1, w)
    H = Math.max(1, h)
    aspect = W / H
    // the scene is soft by design: 1.25× is plenty on desktop, 1× on phones and weak GPUs
    dpr = Math.min(opts.lite || weak ? 1 : 1.25, d || 1)
    canvas.width = Math.round(W * dpr)
    canvas.height = Math.round(H * dpr)
    gl.viewport(0, 0, canvas.width, canvas.height)
    const need = Math.max(1, aspect) * 1.1 + 0.15
    if (!dustBuf || need > builtFor + 0.05 || need < builtFor - 0.4) upload(aspect)
    if (nameTargets) setName(nameTargets)
    if (!active) frame(performance.now(), true)
  }

  const asmValue = (time: number) => (asmDone || asmStart < 0 ? 1 : Math.min(1, (time - asmStart) / ASM_S))

  const shared = (u: Record<string, WebGLUniformLocation | null>, time: number) => {
    gl.uniform1f(u.uTime, time)
    gl.uniform1f(u.uAspect, aspect)
    gl.uniform1f(u.uScroll, scroll)
    gl.uniform1f(u.uPortal, portal)
    gl.uniform1f(u.uHint, hint)
    gl.uniform1f(u.uHover, hover)
    gl.uniform1f(u.uMode, mode)
    gl.uniform2f(u.uMouse, mouse.x, mouse.y)
    gl.uniform2f(u.uPortalPos, portalPos.x, portalPos.y)
    gl.uniform2f(u.uCard, card.x, card.y)
    gl.uniform2f(u.uTilt, tilt.x, tilt.y)
    gl.uniform4fv(u.uBurst, bursts)
    gl.uniform4f(u.uCalm, calm[0], calm[1], calm[2], calm[3])
    gl.uniform3fv(u.uLight, opts.pal.light)
    gl.uniform3fv(u.uAcc, opts.pal.acc)
  }

  const points = (buf: WebGLBuffer, n: number) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, buf)
    gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, STRIDE * 4, 0)
    gl.vertexAttribPointer(aData, 4, gl.FLOAT, false, STRIDE * 4, 12)
    gl.vertexAttribPointer(aTgt, 2, gl.FLOAT, false, STRIDE * 4, 28)
    gl.drawArrays(gl.POINTS, 0, n)
  }

  const draw = (time: number) => {
    const intro = introStart < 0 ? 0 : opts.reduced ? 1 : Math.min(1, (time - introStart) / 1.8)
    const introE = 1 - Math.pow(1 - intro, 3)
    // background pass (opaque)
    gl.disable(gl.BLEND)
    gl.useProgram(bgProg)
    shared(ub, time)
    gl.uniform2f(ub.uRes, canvas.width, canvas.height)
    gl.uniform1f(ub.uIntro, introE)
    gl.uniform1f(ub.uGrainT, opts.stillGrain || opts.reduced ? 0 : Math.floor(time * 12) / 12)
    gl.uniform1f(ub.uLinePx, (2 / H) * 0.6)
    gl.uniform3fv(ub.uBg, opts.pal.bg)
    gl.bindBuffer(gl.ARRAY_BUFFER, quad)
    gl.enableVertexAttribArray(aXY)
    gl.vertexAttribPointer(aXY, 2, gl.FLOAT, false, 8, 0)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    gl.disableVertexAttribArray(aXY)
    // points (additive)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE)
    gl.useProgram(ptProg)
    for (const a of [aPos, aData, aTgt]) gl.enableVertexAttribArray(a)
    shared(up, time)
    gl.uniform1f(up.uPress, press)
    gl.uniform1f(up.uPx, dpr * Math.min(1.25, Math.max(0.85, H / 900)))
    gl.uniform1f(up.uIntro, introE)
    gl.uniform1f(up.uAsm, opts.reduced ? 1 : asmValue(time))
    gl.uniform1f(up.uScatter, scatter)
    gl.uniform1f(up.uMaxPt, maxPt)
    gl.uniform2f(up.uNameOff, ((nameAt[0] - nameAt0[0]) / W) * 2 * aspect, -((nameAt[1] - nameAt0[1]) / H) * 2)
    gl.uniform2f(up.uNameC, nameC.x, nameC.y)
    if (glowBuf) points(glowBuf, counts.glows)
    if (dustBuf) points(dustBuf, Math.max(1, Math.floor(counts.dust * quality)))
    // the name hands over to the real h1 once assembled: its particles fade with the outline
    const vis = asmDone ? Math.max(scatter * 1.4, 1 - (time - asmDoneAt) / 0.7) : 1
    gl.uniform1f(up.uNameVis, Math.min(1, Math.max(0, vis)))
    if (nameBuf && nameN && vis > 0.002) points(nameBuf, nameN)
    for (const a of [aPos, aData, aTgt]) gl.disableVertexAttribArray(a)
  }

  function frame(n: number, once = false) {
    const c0 = performance.now()
    const dt = Math.min(0.05, Math.max(0.001, (n - last) / 1000))
    last = n
    if (introStart < 0) introStart = (n - t0) / 1000
    const time = (n - t0) / 1000
    // slow, eased response everywhere
    const a = 1 - Math.exp(-dt * 4)
    mouse.x += (mouse.tx - mouse.x) * a
    mouse.y += (mouse.ty - mouse.y) * a
    hover += (hoverT - hover) * (1 - Math.exp(-dt * 3))
    press += (pressT - press) * (1 - Math.exp(-dt * (pressT > press ? 1.4 : 2.5)))
    tilt.x += (tilt.tx - tilt.x) * (1 - Math.exp(-dt * 1.5))
    tilt.y += (tilt.ty - tilt.y) * (1 - Math.exp(-dt * 1.5))
    hint += (hintT - hint) * (1 - Math.exp(-dt * (hintT > hint ? 3 : 2)))
    scatter += (scatterT - scatter) * (1 - Math.exp(-dt * (scatterT > scatter ? 1.1 : 1.8)))
    if (portalFire) portal = Math.min(1.15, portal + dt / PORTAL_S)
    if (asmStart < 0 && !asmDone) asmStart = time
    if (!asmDone && asmValue(time) >= 1) {
      asmDone = true
      asmDoneAt = time
      stats.asmMs = Math.round((time - asmStart) * 1000)
    }
    stats.asm = asmValue(time)
    draw(opts.reduced ? 8 : time)
    stats.frames++
    if (once) return
    const cpu = performance.now() - c0
    stats.cpuMs += (cpu - stats.cpuMs) * 0.05
    stats.dtMs += (dt * 1000 - stats.dtMs) * 0.05
    // adaptive quality: sustained long frames thin the dust (never below 40%)
    if (stats.frames > 90) {
      slowFrames = stats.dtMs > 24 ? slowFrames + 1 : Math.max(0, slowFrames - 1)
      if (slowFrames > 60 && quality > 0.41) {
        quality = Math.max(0.4, quality * 0.75)
        stats.quality = quality
        slowFrames = 0
      }
    }
    if (stats.frames % 15 === 0) onStats(stats, true)
    rafId = raf((t) => frame(t))
  }

  const burst = (x: number, y: number, s: number) => {
    const p = toScene(x, y)
    bursts.set([p.x, p.y, (performance.now() - t0) / 1000, s], burstI * 4)
    burstI = (burstI + 1) % 3
  }

  const target = canvas as unknown as EventTarget
  const lost = (e: Event) => {
    e.preventDefault()
    setActive(false)
    onLost()
  }
  target.addEventListener?.('webglcontextlost', lost)

  function setActive(on: boolean) {
    if (opts.reduced) on = false
    if (on === active) return
    active = on
    caf(rafId)
    if (on) {
      last = performance.now()
      rafId = raf((t) => frame(t))
    }
    onStats(stats, on)
  }

  resize(opts.w, opts.h, opts.dpr)
  onStats(stats, false)

  return {
    handle(m) {
      switch (m.t) {
        case 'resize':
          return resize(m.w, m.h, m.dpr)
        case 'pointer': {
          const p = toScene(m.x, m.y)
          mouse.tx = p.x
          mouse.ty = p.y
          hoverT = 1
          if (m.tilt) {
            tilt.tx = (m.x / W) * 2 - 1
            tilt.ty = -((m.y / H) * 2 - 1)
          }
          return
        }
        case 'jump': {
          const p = toScene(m.x, m.y)
          mouse.tx = mouse.x = p.x
          mouse.ty = mouse.y = p.y
          hoverT = 1
          return
        }
        case 'hover':
          hoverT = m.on ? 1 : 0
          if (!m.on) pressT = 0
          return
        case 'press':
          pressT = m.on ? 1 : 0
          return
        case 'tilt':
          tilt.tx = m.x
          tilt.ty = m.y
          return
        case 'scroll':
          scroll = m.v
          if (!active) frame(performance.now(), true)
          return
        case 'calm':
          calm = m.r ? [(m.r[0] / W) * 2 - 1, 1 - (m.r[3] / H) * 2, (m.r[2] / W) * 2 - 1, 1 - (m.r[1] / H) * 2] : [9, 9, 9, 9]
          return
        case 'hint': {
          if (portalFire) return
          if (m.on) {
            const p = toScene(m.x, m.y)
            portalPos.x = p.x
            portalPos.y = p.y
            card.x = (m.w / W) * 2 * aspect
            card.y = (m.h / H) * 2
          }
          hintT = m.on ? 1 : 0
          return
        }
        case 'portal': {
          const p = toScene(m.x, m.y)
          portalPos.x = p.x
          portalPos.y = p.y
          portalFire = true
          hintT = 0
          return
        }
        case 'burst':
          return burst(m.x, m.y, m.s)
        case 'name':
          nameAt0 = [m.at[0], m.at[1]]
          nameAt = [m.at[0], m.at[1]]
          setName(m.pts)
          if (m.assemble && !opts.reduced) {
            asmStart = -1
            asmDone = false
          } else asmDone = true
          if (!active) frame(performance.now(), true)
          return
        case 'nameAt':
          nameAt = [m.x, m.y]
          return
        case 'scatter':
          scatterT = m.on ? 1 : 0
          return
        case 'skip':
          if (!asmDone) asmDoneAt = (performance.now() - t0) / 1000
          asmDone = true
          stats.asm = 1
          return
        case 'active':
          return setActive(m.on)
        case 'destroy':
          setActive(false)
          target.removeEventListener?.('webglcontextlost', lost)
          for (const b of [quad, dustBuf, glowBuf, nameBuf]) if (b) gl.deleteBuffer(b)
          gl.deleteProgram(bgProg)
          gl.deleteProgram(ptProg)
          // give the GPU back before the 3D lab starts compiling its shaders
          gl.getExtension('WEBGL_lose_context')?.loseContext()
          return
      }
    },
  }
}
