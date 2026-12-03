/**
 * The hero scene's renderer (v3): shaders, the procedural city, input smoothing and the frame loop. It runs in a Web Worker
 * on an OffscreenCanvas when the browser can (./heroWorker.ts), so creating the WebGL context, linking the program and
 * drawing never block the page's main thread; otherwise ./heroScene.ts runs it inline. Driven only by messages (RenderMsg),
 * all positions in CSS pixels. See ./heroScene.ts for what the scene does.
 *
 * Everything moves in one vertex shader from per-particle constants plus a few uniforms, so the CPU cost per frame is a few
 * dozen uniform writes whatever the particle count. Layers, back to front: stars, five depth layers of towers each followed by
 * its own window lights (so far lights never show through near towers), rain, motes (near ones are big bokeh), the name
 * particles, the cursor wake, the shockwave rings and a few large glow sprites (cursor, vortex core, burst flash, portal).
 */

const VS = `
precision highp float;
attribute vec3 aPos;   // home x, y (scene units: y in [-1, 1], x in [-aspect, aspect]), depth z (0 far .. 1 near, motes to 1.4)
attribute vec4 aData;  // kind, seed, warm (0 teal .. 1 amber, 2 white), size (px)
attribute float aEnd;  // rain: 0 head, 1 tail; tower: 0 bottom, 1 top
attribute vec2 aTgt;   // name: glyph target; wake: lateral, drift; ring: slot, angle; fx: id
uniform float uTime, uAspect, uScroll, uPortal, uPress, uHover, uPx, uIntro, uAsm, uScatter, uHint, uSwirl, uMaxPt;
uniform vec2 uMouse, uVel, uTilt, uPortalPos, uCard, uNameOff, uNameC;
uniform vec4 uBurst[3];   // x, y, start time, strength
uniform vec3 uTrail[24];  // cursor path, newest first: x, y, time
uniform vec4 uCalm;
varying vec4 vCol;
varying float vSharp;

const vec3 TEAL = vec3(0.40, 0.85, 0.92);
const vec3 AMBER = vec3(1.0, 0.70, 0.33);
const vec3 HOT = vec3(0.93, 0.99, 1.0);

vec2 rot(vec2 v, float a) { float c = cos(a), s = sin(a); return vec2(c * v.x - s * v.y, s * v.x + c * v.y); }

// camera: mouse parallax (near layers move much more than far ones), slow drift and breathing zoom
vec2 cam(vec2 p, float z) {
  vec2 drift = vec2(sin(uTime * 0.043) * 0.07, sin(uTime * 0.029 + 1.3) * 0.03);
  float zoom = 1.0 + z * 0.04 * (0.5 + 0.5 * sin(uTime * 0.05));
  return p * zoom + uTilt * vec2(0.02 + 0.16 * z, 0.012 + 0.08 * z) + drift * (0.2 + z);
}

vec3 tint(float w) { return w > 1.5 ? HOT : mix(TEAL, AMBER, w); }

// cursor wake, press vortex, shockwaves, lab-card swirl and the portal collapse acting on a point; glow collects the energy
vec2 field(vec2 p, float z, float s, float k, inout float glow) {
  vec2 d = p - uMouse;
  float r = length(d) + 1e-4;
  vec2 dir = d / r;
  float R = mix(0.15, 0.24, min(z, 1.0));
  float f = exp(-(r * r) / (R * R)) * uHover * (1.0 - uPress);
  vec2 off = dir * f * (k == 2.0 ? 0.05 : 0.1 + 0.05 * z) + uVel * f * 0.05;
  glow += f * 1.6;
  // the path the cursor just took lights up and parts sideways
  for (int i = 0; i < 8; i++) {
    vec3 tr = uTrail[i * 3 + 2];
    float tf = exp(-(uTime - tr.z) * 2.2);
    vec2 td = p - tr.xy;
    float w = exp(-dot(td, td) / 0.005) * tf;
    glow += w * 1.4;
    off += td * w * 0.5;
  }
  // shockwaves: everything inside the front is shoved out toward it, the front itself burns bright
  for (int i = 0; i < 3; i++) {
    vec4 b = uBurst[i];
    float age = uTime - b.z;
    if (age > 0.0 && age < 2.2) {
      vec2 bd = p - b.xy;
      float br = length(bd) + 1e-4;
      float ring = 1.6 * (1.0 - exp(-age * 2.3));
      float decay = exp(-age * 1.6) * b.w;
      float inside = 1.0 - smoothstep(ring - 0.03, ring + 0.05, br);
      float nr = mix(br, ring + 0.03 * (s - 0.5), inside * 0.8 * decay);
      off += (bd / br) * (nr - br) * (k == 2.0 ? 0.3 : 1.0);
      float fr = (br - ring) / 0.07;
      glow += exp(-fr * fr) * decay * 4.0 + inside * decay * 0.6;
    }
  }
  vec2 q = p + off;
  // press and hold: a vortex that drags light into a spinning disc at the cursor
  float g = uPress * uHover * exp(-(r * r) / 0.32);
  if (k != 2.0 && g > 0.001) {
    float nr = mix(r, 0.02 + r * 0.1 + s * 0.05, g * 0.96);
    vec2 v = rot(dir, g * (2.0 + 3.0 * s) + uTime * g * (2.2 + 1.5 * s)) * nr;
    q = mix(q, uMouse + v, g);
    glow += g * 2.4;
  }
  // hovering "Enter the lab": the field leans toward the card and orbits it
  if (uHint > 0.001) {
    vec2 cd = q - uPortalPos;
    vec2 e = cd / (uCard + 0.12);
    float el = length(e);
    float fall = exp(-el * el * 0.22);
    cd = rot(cd, uSwirl * fall * (0.7 + 0.6 * s)) * (1.0 - uHint * 0.32 * fall);
    q = uPortalPos + cd;
    float rim = (el - 1.05) * 3.0;
    glow += uHint * (exp(-rim * rim) * 1.8 + fall * 0.5);
  }
  // clicked: the whole city spirals into the button
  if (uPortal > 0.0) {
    vec2 pd = q - uPortalPos;
    float delay = clamp(length(pd) * 0.16 + s * 0.12, 0.0, 0.4);
    float t = clamp((uPortal - delay) / 0.5, 0.0, 1.0);
    t = t * t * (3.0 - 2.0 * t);
    q = uPortalPos + rot(pd, t * t * (3.0 + 3.0 * s)) * pow(1.0 - t, 1.5);
    glow += t * 2.5;
  }
  return q;
}

void main() {
  float k = aData.x;
  float s = aData.y;
  float z = aPos.z;
  vec2 p = aPos.xy;
  float glow = 0.0;
  float alpha = 1.0;
  float size = aData.w;
  float sharp = 3.0;
  vec3 col = tint(aData.z);
  float calmable = 1.0;
  float rise = (1.0 - uIntro) * (0.3 + 0.35 * z);

  if (k == 3.0) {
    // tower: parallax, a sink on scroll and the rise-in; only the portal moves it
    p = cam(p, z);
    p.y -= uScroll * (0.05 + 0.2 * z) + rise;
    vec3 far = vec3(0.075, 0.12, 0.165);
    vec3 near = vec3(0.022, 0.032, 0.046);
    col = mix(far, near, pow(z, 0.7)) * mix(0.45, 1.2, aEnd);
    if (uPortal > 0.0) {
      vec2 pd = p - uPortalPos;
      float t = clamp((uPortal - clamp(length(pd) * 0.16, 0.0, 0.4)) / 0.5, 0.0, 1.0);
      t = t * t * (3.0 - 2.0 * t);
      p = uPortalPos + rot(pd, t * t * 3.0) * pow(1.0 - t, 1.5);
      col += vec3(0.1, 0.25, 0.3) * t;
    }
    vSharp = 0.0;
    vCol = vec4(col, 1.0);
    gl_Position = vec4(p.x / uAspect, p.y, 0.0, 1.0);
    return;
  }

  if (k == 0.0) {
    // window light
    p = cam(p, z);
    p.y -= uScroll * (0.05 + 0.2 * z) + rise;
    float tw = s > 0.8 ? 0.45 + 0.55 * sin(uTime * (0.6 + s * 2.5) + s * 91.0) : 1.0;
    alpha = (0.55 + 0.45 * z) * tw * smoothstep(0.0, 0.5, uIntro - s * 0.45);
    sharp = 5.0;
  } else if (k == 7.0) {
    // star
    p = cam(p, 0.02);
    p.y -= uScroll * 0.03;
    alpha = (0.25 + 0.5 * s) * (0.6 + 0.4 * sin(uTime * (0.7 + s * 3.0) + s * 50.0)) * uIntro;
    sharp = 6.0;
  } else if (k == 1.0) {
    // drifting motes on a sine flow field, slowly rising, wrapped; z > 1 are big out-of-focus bokeh in front
    float t = uTime * (0.012 + 0.025 * s);
    p.y = mod(p.y + 1.2 + t, 2.4) - 1.2;
    p.x += sin(uTime * 0.11 * (0.5 + s) + p.y * 3.1 + s * 6.28) * 0.06 + sin(uTime * 0.05 + p.y * 7.0) * 0.02;
    p = cam(p, z);
    p.y += uScroll * (0.3 + 0.9 * z);
    alpha = (z > 1.0 ? 0.22 : 0.3 + 0.55 * z) * (0.6 + 0.4 * sin(uTime * (0.4 + s) + s * 30.0)) * uIntro;
    sharp = z > 1.0 ? 1.6 : 3.5;
  } else if (k == 2.0) {
    // rain: falls and wraps; aEnd = 1 is the tail of the streak
    float speed = 0.6 + 0.6 * z;
    float y = 1.25 - fract(s + uTime * speed * 0.5) * 2.5;
    float slant = 0.16;
    p = vec2(p.x + y * slant, y);
    p += vec2(slant, 1.0) * aEnd * (0.03 + 0.06 * z);
    p = cam(p, z);
    alpha = (0.08 + 0.2 * z) * uIntro * (1.0 - 0.7 * aEnd);
    col = vec3(0.62, 0.8, 0.88);
  } else if (k == 4.0) {
    // name particle: lives in the city (home), streams up into its glyph target, scatters back on hover
    vec2 home = cam(p + vec2(sin(uTime * 0.3 + s * 40.0), cos(uTime * 0.23 + s * 17.0)) * 0.015, z);
    home.y -= uScroll * (0.05 + 0.2 * z) + rise;
    vec2 tgt = aTgt + uNameOff;
    float lt = clamp((uAsm - s * 0.4) / 0.6, 0.0, 1.0);
    lt = 1.0 - pow(1.0 - lt, 3.0);
    float sc = smoothstep(s * 0.3, s * 0.3 + 0.7, uScatter);
    float u = lt * (1.0 - sc);
    vec2 dd = tgt - home;
    vec2 ctrl = mix(home, tgt, 0.5) + vec2(-dd.y, dd.x) * (s - 0.5) * 1.1;
    p = (1.0 - u) * (1.0 - u) * home + 2.0 * (1.0 - u) * u * ctrl + u * u * tgt;
    // scatter blast outward from the middle of the name
    vec2 out1 = tgt - uNameC;
    p += out1 / (length(out1) + 0.05) * sin(3.1416 * sc) * (0.3 + 0.3 * s) * lt;
    // settled: a faint shimmer in place
    p += vec2(sin(uTime * 2.1 + s * 60.0), cos(uTime * 1.7 + s * 33.0)) * 0.0025 * u;
    float flying = 4.0 * u * (1.0 - u);
    glow += flying * 1.3;
    alpha = mix(0.3 + 0.3 * z, 1.0, max(u, flying));
    col = mix(col, HOT, u * 0.7);
    size *= 1.0 + flying * 0.8;
    sharp = 4.0;
    calmable = 0.0;
  } else if (k == 5.0) {
    // wake: particles strung along the cursor path, spreading and cooling from teal-white to amber as they age
    float fi = s * 22.99;
    int i = int(fi);
    float fr = fract(fi);
    vec3 a0 = uTrail[i];
    vec3 a1 = uTrail[i + 1];
    vec2 seg = a1.xy - a0.xy;
    vec2 nrm = length(seg) > 1e-5 ? normalize(vec2(-seg.y, seg.x)) : vec2(0.0, 1.0);
    float age = max(0.0, uTime - mix(a0.z, a1.z, fr));
    p = mix(a0.xy, a1.xy, fr) + nrm * aTgt.x * (0.008 + age * 0.12) + vec2(aTgt.y * 0.4, 1.0) * age * age * 0.06;
    alpha = exp(-age * 2.0) * step(age, 1.6) * (0.6 + 0.4 * fract(s * 7.0));
    col = mix(HOT, mix(TEAL, AMBER, smoothstep(0.08, 0.6, age + fract(s * 13.0) * 0.2)), smoothstep(0.0, 0.12, age));
    size *= 1.0 + 1.4 * exp(-age * 6.0);
    sharp = 3.5;
    calmable = 0.0;
    vSharp = sharp;
    vec2 nd = vec2(p.x / uAspect, p.y);
    vCol = vec4(col * alpha, alpha);
    gl_PointSize = min(size * uPx, uMaxPt);
    gl_Position = vec4(nd, 0.0, 1.0);
    return;
  } else if (k == 6.0) {
    // shockwave ring: a bright dotted front plus a slower amber echo
    vec4 b = uBurst[int(aTgt.x + 0.5)];
    float age = uTime - b.z;
    // s < 0.6: crisp front; 0.6..0.8: a wide soft glow band on the front; above: a slower amber echo
    float band = s < 0.6 ? 0.0 : s < 0.8 ? 1.0 : 2.0;
    float ring = 1.6 * (1.0 - exp(-age * (band > 1.5 ? 1.5 : 2.3))) + (fract(s * 31.0) - 0.5) * (band > 0.5 ? 0.0 : 0.018);
    float ang = aTgt.y * 6.2832;
    vec2 pp = b.xy + vec2(cos(ang), sin(ang)) * ring;
    float life = clamp(1.0 - age / 1.5, 0.0, 1.0);
    alpha = (age > 0.0 ? life * life : 0.0) * b.w * (band > 1.5 ? 0.7 : band > 0.5 ? 0.22 : 1.0);
    col = band > 1.5 ? AMBER : band > 0.5 ? TEAL : mix(HOT, TEAL, fract(s * 5.0) * 0.5);
    size = band > 0.5 && band < 1.5 ? 46.0 : size;
    vSharp = band > 0.5 && band < 1.5 ? 1.4 : 3.0;
    vCol = vec4(col * alpha, alpha);
    gl_PointSize = min(size * (0.8 + life) * uPx, uMaxPt);
    gl_Position = vec4(pp.x / uAspect, pp.y, 0.0, 1.0);
    return;
  } else if (k == 9.0) {
    // orbit: a ring of light circling the lab card (rounded-rect path) while "Enter the lab" is hovered
    float ang = aTgt.x * 6.2832 + uSwirl * (0.45 + 0.5 * s) + uTime * 0.12;
    vec2 cs = vec2(cos(ang), sin(ang));
    vec2 sq = sign(cs) * pow(abs(cs), vec2(0.5));
    float spread = 1.0 + (1.0 - uHint) * 1.4;
    vec2 pp = uPortalPos + sq * (uCard + 0.02 + 0.07 * aTgt.y * aTgt.y) * spread;
    alpha = uHint * uHint * (0.55 + 0.45 * sin(uTime * 3.0 + s * 40.0));
    col = fract(s * 7.0) > 0.75 ? AMBER : mix(HOT, TEAL, fract(s * 3.0));
    vSharp = 3.0;
    vCol = vec4(col * alpha, alpha);
    gl_PointSize = min((3.0 + 5.0 * fract(s * 11.0)) * uPx * (1.0 + aTgt.y), uMaxPt);
    gl_Position = vec4(pp.x / uAspect, pp.y, 0.0, 1.0);
    return;
  } else {
    // fx sprite (k == 8): large soft glows
    float id = aTgt.x;
    vec2 pp = uMouse;
    if (id < 0.5) {
      // cursor light
      alpha = 0.28 * uHover * (1.0 - uPress * 0.5) * (1.0 - min(uPortal, 1.0));
      size = 150.0;
      col = mix(TEAL, HOT, 0.3);
    } else if (id < 1.5) {
      // vortex core
      float g = uPress * uHover;
      alpha = g * (0.85 + 0.15 * sin(uTime * 9.0));
      size = 40.0 + 150.0 * g;
      col = mix(AMBER, HOT, 0.55);
    } else if (id < 4.5) {
      vec4 b = uBurst[int(id - 1.5)];
      float age = uTime - b.z;
      pp = b.xy;
      alpha = age > 0.0 ? exp(-age * 4.0) * b.w : 0.0;
      size = 180.0 + 700.0 * min(age, 0.5);
      col = HOT;
    } else if (id < 5.5) {
      // portal: a growing star where the city converges
      pp = uPortalPos;
      alpha = smoothstep(0.15, 0.9, uPortal) + uHint * 0.35;
      size = 120.0 + 560.0 * smoothstep(0.3, 1.1, uPortal) + uHint * 140.0;
      col = mix(TEAL, HOT, smoothstep(0.4, 1.0, uPortal));
    } else {
      // vortex halo
      float g = uPress * uHover;
      alpha = g * 0.45;
      size = 320.0 * g;
      col = TEAL;
    }
    vSharp = 2.2;
    vCol = vec4(col * alpha, alpha);
    gl_PointSize = min(size * uPx, uMaxPt);
    gl_Position = vec4(pp.x / uAspect, pp.y, 0.0, 1.0);
    return;
  }

  p = field(p, z, s, k, glow);

  // scroll fades the moving layers; lights and stars only dim
  float fade = 1.0 - smoothstep(0.35, 1.0, uScroll);
  alpha *= (k == 0.0 || k == 7.0) ? mix(0.45, 1.0, fade) : fade;
  // calm zone behind the text
  vec2 ndc = vec2(p.x / uAspect, p.y);
  vec2 cIn = smoothstep(uCalm.xy - 0.08, uCalm.xy + 0.08, ndc) * (1.0 - smoothstep(uCalm.zw - 0.08, uCalm.zw + 0.08, ndc));
  alpha *= 1.0 - 0.55 * cIn.x * cIn.y * calmable;

  glow = min(glow, 3.0);
  col = mix(col, HOT, min(glow * 0.3, 0.7));
  alpha = min(1.0, alpha * (1.0 + glow * 1.3));
  vSharp = sharp;
  vCol = vec4(col * alpha, alpha);
  gl_PointSize = min(size * (0.7 + 1.1 * min(z, 1.4)) * uPx * (1.0 + glow * 0.6), uMaxPt);
  gl_Position = vec4(ndc, 0.0, 1.0);
}
`

const FS = `
precision mediump float;
uniform float uMode; // 0 points, 1 lines / solids
varying vec4 vCol;
varying float vSharp;
void main() {
  if (uMode < 0.5) {
    vec2 c = gl_PointCoord - 0.5;
    float d2 = dot(c, c) * 4.0;
    float a = max(0.0, 1.0 - d2) * exp(-d2 * vSharp);
    gl_FragColor = vCol * a;
  } else {
    gl_FragColor = vCol;
  }
}
`

function rng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

const STRIDE = 10 // aPos(3) aData(4) aEnd(1) aTgt(2)
const K = { light: 0, mote: 1, rain: 2, tower: 3, name: 4, wake: 5, ring: 6, star: 7, fx: 8, orbit: 9 } as const
const FX_COUNT = 7

interface Tower {
  x0: number
  x1: number
  top: number
  z: number
}

/** depth layers, far to near; far ones shorter and narrower */
const LAYERS = [
  { z: 0.05, wMin: 0.025, wMax: 0.07, hMin: 0.35, hMax: 1.15 },
  { z: 0.24, wMin: 0.035, wMax: 0.09, hMin: 0.25, hMax: 0.95 },
  { z: 0.45, wMin: 0.05, wMax: 0.12, hMin: 0.16, hMax: 0.7 },
  { z: 0.68, wMin: 0.07, wMax: 0.16, hMin: 0.1, hMax: 0.55 },
  { z: 0.92, wMin: 0.09, wMax: 0.22, hMin: 0.05, hMax: 0.38 },
]

export interface Counts {
  towers: number
  lights: number
  motes: number
  rain: number
  stars: number
  name: number
  wake: number
  rings: number
}

/** Build the static buffers for a given aspect (x spans ±halfW). Lights are grouped per tower layer (ranges). */
function build(halfW: number, scale: number) {
  const r = rng(20261203)
  const towersBy: Tower[][] = LAYERS.map(() => [])
  LAYERS.forEach((L, li) => {
    let x = -halfW - 0.1
    while (x < halfW + 0.1) {
      const w = L.wMin + r() * (L.wMax - L.wMin)
      // taller towers toward the sides, so the middle stays a little clearer
      const side = Math.min(1, Math.abs(x) / Math.max(0.6, halfW))
      const h = L.hMin + Math.pow(r(), 1.4) * (L.hMax - L.hMin) * (0.55 + 0.45 * side)
      towersBy[li].push({ x0: x, x1: x + w, top: -1 + h, z: L.z })
      x += w + r() * 0.015 * (1 + L.z)
    }
  })
  const towers = towersBy.flat()
  const towerRanges = towersBy.map((t, i) => ({ start: towersBy.slice(0, i).reduce((a, b) => a + b.length, 0), n: t.length }))

  const tw = new Float32Array(towers.length * 6 * STRIDE)
  towers.forEach((t, i) => {
    const v = (j: number, x: number, y: number, top: number) => tw.set([x, y, t.z, K.tower, 0, 0, 0, top, 0, 0], (i * 6 + j) * STRIDE)
    v(0, t.x0, -1.4, 0)
    v(1, t.x1, -1.4, 0)
    v(2, t.x1, t.top, 1)
    v(3, t.x0, -1.4, 0)
    v(4, t.x1, t.top, 1)
    v(5, t.x0, t.top, 1)
  })

  // window lights on a grid inside each tower (count per layer ∝ lit area), beacons on some roofs
  const nLights = Math.round(7000 * scale)
  const layerArea = towersBy.map((ts) => ts.reduce((a, t) => a + (t.x1 - t.x0) * (t.top + 1), 0))
  const weights = layerArea.map((a, i) => a * (0.5 + LAYERS[i].z))
  const wTotal = weights.reduce((a, b) => a + b, 0)
  const perLayer = weights.map((w) => Math.round((w / wTotal) * nLights))
  const lights = new Float32Array(perLayer.reduce((a, b) => a + b, 0) * STRIDE)
  const lightRanges: Array<{ start: number; n: number }> = []
  let li = 0
  towersBy.forEach((ts, layer) => {
    const start = li
    const area = ts.map((t) => (t.x1 - t.x0) * (t.top + 1))
    const total = area.reduce((a, b) => a + b, 0)
    for (let i = 0; i < perLayer[layer]; i++, li++) {
      let pick = r() * total
      let t = ts[0]
      for (let j = 0; j < ts.length; j++) {
        pick -= area[j]
        if (pick <= 0) {
          t = ts[j]
          break
        }
      }
      const beacon = i % 41 === 0
      const gx = 0.009 + 0.008 * t.z
      const gy = 0.013 + 0.01 * t.z
      const cols = Math.max(1, Math.floor((t.x1 - t.x0 - 0.008) / gx))
      const x = beacon ? (t.x0 + t.x1) / 2 : t.x0 + 0.005 + (Math.floor(r() * cols) + 0.5) * gx
      const rows = Math.max(1, Math.floor((t.top + 1 - 0.03) / gy))
      const y = beacon ? t.top + 0.006 : t.top - 0.014 - Math.floor(Math.pow(r(), 1.15) * rows) * gy
      const hot = !beacon && r() > 0.965
      const warm = beacon ? 1 : hot ? 2 : r() > 0.45 ? 1 : 0
      const size = beacon ? 6.5 : hot ? 5.5 : 3 + r() * 2.2
      lights.set([x, y, t.z, K.light, beacon ? 0.95 : r() * 0.85, warm, size, 0, 0, 0], li * STRIDE)
    }
    lightRanges.push({ start, n: li - start })
  })

  const nStars = Math.round(520 * scale)
  const stars = new Float32Array(nStars * STRIDE)
  for (let i = 0; i < nStars; i++) {
    stars.set([(r() * 2 - 1) * (halfW + 0.1), -0.1 + Math.pow(r(), 0.7) * 1.15, 0, K.star, r(), r() > 0.8 ? 1 : r() > 0.5 ? 2 : 0, 1.6 + r() * 2.2, 0, 0, 0], i * STRIDE)
  }

  const nMotes = Math.round(1500 * scale)
  const motes = new Float32Array(nMotes * STRIDE)
  for (let i = 0; i < nMotes; i++) {
    const bokeh = i % 25 === 0
    const z = bokeh ? 1.05 + r() * 0.35 : Math.pow(r(), 1.3)
    const size = bokeh ? 18 + r() * 26 : 1.6 + r() * 2.8 * (0.4 + z)
    motes.set([(r() * 2 - 1) * (halfW + 0.15), r() * 2.4 - 1.2, z, K.mote, r(), r() > 0.55 ? 1 : 0, size, 0, 0, 0], i * STRIDE)
  }

  const nRain = Math.round(900 * scale)
  const rain = new Float32Array(nRain * 2 * STRIDE)
  for (let i = 0; i < nRain; i++) {
    const z = r()
    const x = (r() * 2 - 1) * (halfW + 0.35) - 0.12
    const s = r()
    rain.set([x, 0, z, K.rain, s, 0, 1, 0, 0, 0], i * 2 * STRIDE)
    rain.set([x, 0, z, K.rain, s, 0, 1, 1, 0, 0], (i * 2 + 1) * STRIDE)
  }

  const nWake = Math.round(Math.max(360, 900 * scale))
  const wake = new Float32Array(nWake * STRIDE)
  for (let i = 0; i < nWake; i++) {
    // lateral offset: roughly gaussian (sum of uniforms)
    const lat = (r() + r() + r() - 1.5) / 1.5
    wake.set([0, 0, 1, K.wake, r(), 0, 4 + r() * 5, 0, lat, r() * 2 - 1], i * STRIDE)
  }

  const perRing = Math.round(Math.max(240, 560 * scale))
  const rings = new Float32Array(perRing * 3 * STRIDE)
  for (let slot = 0; slot < 3; slot++) {
    for (let i = 0; i < perRing; i++) {
      rings.set([0, 0, 1, K.ring, r(), 0, 5 + r() * 6, 0, slot, (i + r() * 0.5) / perRing], (slot * perRing + i) * STRIDE)
    }
  }

  const nOrbit = Math.round(Math.max(220, 480 * scale))
  const orbit = new Float32Array(nOrbit * STRIDE)
  for (let i = 0; i < nOrbit; i++) orbit.set([0, 0, 1, K.orbit, r(), 0, 0, 0, i / nOrbit, r()], i * STRIDE)

  const fx = new Float32Array(FX_COUNT * STRIDE)
  for (let i = 0; i < FX_COUNT; i++) fx.set([0, 0, 1, K.fx, 0, 0, 0, 0, i, 0], i * STRIDE)

  return { tw, towerRanges, nTowers: towers.length, lights, lightRanges, nLights: li, stars, nStars, motes, nMotes, rain, nRain, wake, nWake, rings, nRings: perRing * 3, orbit, nOrbit, fx }
}

/** Name particles: glyph targets (scene units) plus a random home in the city for each. */
function buildName(targets: Float32Array, halfW: number) {
  const n = targets.length / 2
  const r = rng(316)
  const out = new Float32Array(n * STRIDE)
  for (let i = 0; i < n; i++) {
    const z = 0.2 + r() * 0.8
    const x = (r() * 2 - 1) * halfW
    const y = -1 + Math.pow(r(), 1.6) * 0.75
    out.set([x, y, z, K.name, r(), r() > 0.6 ? 1 : 0, 2.6 + r() * 2.2, 0, targets[i * 2], targets[i * 2 + 1]], i * STRIDE)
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

/** Resolves once the program has linked, without blocking the main thread where KHR_parallel_shader_compile exists. */
function linked(gl: WebGLRenderingContext, prog: WebGLProgram, raf: (cb: () => void) => unknown): Promise<void> {
  const ext = gl.getExtension('KHR_parallel_shader_compile') as { COMPLETION_STATUS_KHR: number } | null
  if (!ext) return Promise.resolve()
  return new Promise((done) => {
    const poll = () => (gl.isContextLost() || gl.getProgramParameter(prog, ext.COMPLETION_STATUS_KHR) ? done() : raf(poll))
    poll()
  })
}

export interface RenderOpts {
  lite: boolean
  reduced: boolean
  w: number
  h: number
  dpr: number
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

/** seconds the name takes to assemble */
const ASM_S = 1.45
const TRAIL = 24

interface Draw {
  buf: WebGLBuffer
  /** vertices per item (1 point, 2 line, 6 tower) */
  per: number
  start: number
  items: number
  mode: number
  /** scales with adaptive quality */
  scalable: boolean
}

/**
 * Create the context, link the program (without blocking where KHR_parallel_shader_compile exists) and build the city.
 * Resolves null when WebGL is missing, software-only or the program fails.
 */
export async function createRenderer(canvas: AnyCanvas, opts: RenderOpts, onStats: (s: RenderStats, running: boolean) => void, onLost: () => void): Promise<Renderer | null> {
  const ctx = canvas.getContext('webgl', {
    alpha: true,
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
  const prog = gl.createProgram()!
  for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]] as const) {
    const s = gl.createShader(type)!
    gl.shaderSource(s, src)
    gl.compileShader(s)
    gl.attachShader(prog, s)
  }
  gl.linkProgram(prog)
  await linked(gl, prog, raf)
  if (gl.isContextLost()) return null
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const logs = gl.getAttachedShaders(prog)?.map((s) => gl.getShaderInfoLog(s)).join(' ') ?? ''
    console.warn('[hero] WebGL scene unavailable', gl.getProgramInfoLog(prog), logs)
    return null
  }

  gl.useProgram(prog)
  const U = (n: string) => gl.getUniformLocation(prog, n)
  const u = {
    time: U('uTime'), aspect: U('uAspect'), scroll: U('uScroll'), portal: U('uPortal'), press: U('uPress'), hover: U('uHover'),
    px: U('uPx'), intro: U('uIntro'), asm: U('uAsm'), scatter: U('uScatter'), hint: U('uHint'), swirl: U('uSwirl'), maxPt: U('uMaxPt'),
    mouse: U('uMouse'), vel: U('uVel'), tilt: U('uTilt'), portalPos: U('uPortalPos'), card: U('uCard'), nameOff: U('uNameOff'),
    nameC: U('uNameC'), burst: U('uBurst'), trail: U('uTrail'), calm: U('uCalm'), mode: U('uMode'),
  }
  const aPos = gl.getAttribLocation(prog, 'aPos')
  const aData = gl.getAttribLocation(prog, 'aData')
  const aEnd = gl.getAttribLocation(prog, 'aEnd')
  const aTgt = gl.getAttribLocation(prog, 'aTgt')
  for (const a of [aPos, aData, aEnd, aTgt]) gl.enableVertexAttribArray(a)
  gl.disable(gl.DEPTH_TEST)
  gl.enable(gl.BLEND)
  const ptRange = gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE) as Float32Array | null
  gl.uniform1f(u.maxPt, ptRange ? ptRange[1] : 64)

  const weak = isWeakGpu(gl)
  const scale = (opts.lite ? 0.5 : 1) * (weak ? 0.55 : 1)
  let quality = 1
  let draws: Draw[] = []
  let buffers: WebGLBuffer[] = []
  let nameDraw: Draw | null = null
  let builtFor = 0
  const counts: Counts = { towers: 0, lights: 0, motes: 0, rain: 0, stars: 0, name: 0, wake: 0, rings: 0 }
  const mkBuf = (data: Float32Array) => {
    const buf = gl.createBuffer()!
    gl.bindBuffer(gl.ARRAY_BUFFER, buf)
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW)
    return buf
  }
  const upload = (aspect: number) => {
    // wide enough for the strongest parallax and drift
    const halfW = Math.max(1, aspect) * 1.12 + 0.2
    builtFor = halfW
    for (const b of buffers) gl.deleteBuffer(b)
    const b = build(halfW, scale)
    const tw = mkBuf(b.tw)
    const lt = mkBuf(b.lights)
    const st = mkBuf(b.stars)
    const mt = mkBuf(b.motes)
    const rn = mkBuf(b.rain)
    const wk = mkBuf(b.wake)
    const rg = mkBuf(b.rings)
    const fx = mkBuf(b.fx)
    const ob = mkBuf(b.orbit)
    buffers = [tw, lt, st, mt, rn, wk, rg, fx, ob]
    const P = gl.POINTS
    draws = [{ buf: st, per: 1, start: 0, items: b.nStars, mode: P, scalable: true }]
    b.towerRanges.forEach((tr, i) => {
      draws.push({ buf: tw, per: 6, start: tr.start, items: tr.n, mode: gl.TRIANGLES, scalable: false })
      const lr = b.lightRanges[i]
      draws.push({ buf: lt, per: 1, start: lr.start, items: lr.n, mode: P, scalable: true })
    })
    draws.push(
      { buf: rn, per: 2, start: 0, items: b.nRain, mode: gl.LINES, scalable: true },
      { buf: mt, per: 1, start: 0, items: b.nMotes, mode: P, scalable: true },
    )
    Object.assign(counts, { towers: b.nTowers, lights: b.nLights, motes: b.nMotes, rain: b.nRain, stars: b.nStars, wake: b.nWake, rings: b.nRings })
    tail = [
      { buf: wk, per: 1, start: 0, items: b.nWake, mode: P, scalable: false },
      { buf: rg, per: 1, start: 0, items: b.nRings, mode: P, scalable: false },
      { buf: ob, per: 1, start: 0, items: b.nOrbit, mode: P, scalable: false },
      { buf: fx, per: 1, start: 0, items: FX_COUNT, mode: P, scalable: false },
    ]
    if (nameTargets) setName(nameTargets)
  }
  let tail: Draw[] = []

  // ---- state ----
  let W = 1
  let H = 1
  let aspect = 1
  let dpr = 1
  const mouse = { x: 0, y: -0.2, tx: 0, ty: -0.2, vx: 0, vy: 0, hx: 0, hy: -0.2 }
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
  let swirl = 0
  const bursts = new Float32Array(12).fill(-100)
  let burstI = 0
  const trail = new Float32Array(TRAIL * 3)
  for (let i = 0; i < TRAIL; i++) trail[i * 3 + 2] = -100
  let lastMove = -100
  let lastShift = -100
  let calm = [9, 9, 9, 9]
  let active = false
  let rafId = 0
  const t0 = performance.now()
  let last = t0
  let introStart = -1
  let slowFrames = 0
  // name
  let nameTargets: Float32Array | null = null
  let nameAt0 = [0, 0]
  let nameAt = [0, 0]
  let nameC = { x: 0, y: 0 }
  let asmStart = -1
  let asmDone = true
  let scatter = 0
  let scatterT = 0
  const stats: RenderStats = { frames: 0, cpuMs: 0, dtMs: 16.7, quality: 1, counts, asm: 1, asmMs: -1 }

  const toScene = (cx: number, cy: number) => ({ x: ((cx / W) * 2 - 1) * aspect, y: 1 - (cy / H) * 2 })

  function setName(pts: Float32Array) {
    nameTargets = pts
    if (nameDraw) gl.deleteBuffer(nameDraw.buf)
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
    nameDraw = { buf: mkBuf(buildName(sc, builtFor)), per: 1, start: 0, items: n, mode: gl.POINTS, scalable: false }
    counts.name = n
  }

  const resize = (w: number, h: number, d: number) => {
    W = Math.max(1, w)
    H = Math.max(1, h)
    aspect = W / H
    dpr = Math.min(1.5, d || 1)
    canvas.width = Math.round(W * dpr)
    canvas.height = Math.round(H * dpr)
    gl.viewport(0, 0, canvas.width, canvas.height)
    const need = Math.max(1, aspect) * 1.12 + 0.2
    if (!draws.length || need > builtFor + 0.05 || need < builtFor - 0.4) upload(aspect)
    if (!active) frame(performance.now(), true)
  }

  const asmValue = (time: number) => (asmDone || asmStart < 0 ? 1 : Math.min(1, (time - asmStart) / ASM_S))

  const drawOne = (L: Draw) => {
    const n = L.scalable ? Math.max(1, Math.floor(L.items * quality)) : L.items
    if (L.mode === gl.TRIANGLES) gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    else gl.blendFunc(gl.ONE, gl.ONE)
    gl.uniform1f(u.mode, L.mode === gl.POINTS ? 0 : 1)
    gl.bindBuffer(gl.ARRAY_BUFFER, L.buf)
    gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, STRIDE * 4, 0)
    gl.vertexAttribPointer(aData, 4, gl.FLOAT, false, STRIDE * 4, 12)
    gl.vertexAttribPointer(aEnd, 1, gl.FLOAT, false, STRIDE * 4, 28)
    gl.vertexAttribPointer(aTgt, 2, gl.FLOAT, false, STRIDE * 4, 32)
    gl.drawArrays(L.mode, L.start * L.per, n * L.per)
  }

  const draw = (time: number) => {
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.uniform1f(u.time, time)
    gl.uniform1f(u.aspect, aspect)
    gl.uniform1f(u.scroll, scroll)
    gl.uniform1f(u.portal, portal)
    gl.uniform1f(u.press, press)
    gl.uniform1f(u.hover, hover)
    gl.uniform1f(u.px, dpr * Math.min(1.25, Math.max(0.8, H / 900)))
    gl.uniform1f(u.intro, introStart < 0 ? 0 : opts.reduced ? 1 : Math.min(1, (time - introStart) / 1.6))
    gl.uniform1f(u.asm, opts.reduced ? 1 : asmValue(time))
    gl.uniform1f(u.scatter, scatter)
    gl.uniform1f(u.hint, hint)
    gl.uniform1f(u.swirl, swirl)
    gl.uniform2f(u.mouse, mouse.x, mouse.y)
    gl.uniform2f(u.vel, mouse.vx, mouse.vy)
    gl.uniform2f(u.tilt, tilt.x, tilt.y)
    gl.uniform2f(u.portalPos, portalPos.x, portalPos.y)
    gl.uniform2f(u.card, card.x, card.y)
    gl.uniform2f(u.nameOff, ((nameAt[0] - nameAt0[0]) / W) * 2 * aspect, -((nameAt[1] - nameAt0[1]) / H) * 2)
    gl.uniform2f(u.nameC, nameC.x, nameC.y)
    gl.uniform4fv(u.burst, bursts)
    gl.uniform3fv(u.trail, trail)
    gl.uniform4f(u.calm, calm[0], calm[1], calm[2], calm[3])
    for (const L of draws) drawOne(L)
    if (nameDraw) drawOne(nameDraw)
    for (const L of tail) drawOne(L)
  }

  /** the cursor path: the head follows the cursor closely; a new point every 28 ms while it moves */
  const stepTrail = (time: number, dt: number) => {
    const a = 1 - Math.exp(-dt * 22)
    const ox = mouse.hx
    const oy = mouse.hy
    mouse.hx += (mouse.tx - mouse.hx) * a
    mouse.hy += (mouse.ty - mouse.hy) * a
    if (Math.hypot(mouse.hx - ox, mouse.hy - oy) > 2e-4 && hoverT > 0) lastMove = time
    if (lastMove === time && time - lastShift > 0.028) {
      trail.copyWithin(3, 0, (TRAIL - 1) * 3)
      lastShift = time
    }
    trail[0] = mouse.hx
    trail[1] = mouse.hy
    trail[2] = lastMove
  }

  function frame(n: number, once = false) {
    const c0 = performance.now()
    const dt = Math.min(0.05, Math.max(0.001, (n - last) / 1000))
    last = n
    if (introStart < 0) introStart = (n - t0) / 1000
    const time = (n - t0) / 1000
    const a = 1 - Math.exp(-dt * 7)
    const px = mouse.x
    const py = mouse.y
    mouse.x += (mouse.tx - mouse.x) * a
    mouse.y += (mouse.ty - mouse.y) * a
    const b = 1 - Math.exp(-dt * 5)
    mouse.vx += (Math.max(-3, Math.min(3, (mouse.x - px) / dt)) - mouse.vx) * b
    mouse.vy += (Math.max(-3, Math.min(3, (mouse.y - py) / dt)) - mouse.vy) * b
    stepTrail(time, dt)
    hover += (hoverT - hover) * (1 - Math.exp(-dt * 5))
    press += (pressT - press) * (1 - Math.exp(-dt * (pressT > press ? 3.5 : 5)))
    tilt.x += (tilt.tx - tilt.x) * (1 - Math.exp(-dt * 2.5))
    tilt.y += (tilt.ty - tilt.y) * (1 - Math.exp(-dt * 2.5))
    hint += (hintT - hint) * (1 - Math.exp(-dt * (hintT > hint ? 4 : 3)))
    swirl = hintT > 0 ? swirl + dt * 2.2 * hint : swirl * Math.exp(-dt * 3)
    scatter += (scatterT - scatter) * (1 - Math.exp(-dt * (scatterT > scatter ? 1.2 : 2.4)))
    if (portalFire) portal = Math.min(1.2, portal + dt / 0.8)
    if (asmStart < 0 && !asmDone) asmStart = time
    if (!asmDone && asmValue(time) >= 1) {
      asmDone = true
      stats.asmMs = Math.round((time - asmStart) * 1000)
    }
    stats.asm = asmValue(time)
    draw(opts.reduced ? 6 : time)
    stats.frames++
    if (once) return
    const cpu = performance.now() - c0
    stats.cpuMs += (cpu - stats.cpuMs) * 0.05
    stats.dtMs += (dt * 1000 - stats.dtMs) * 0.05
    // adaptive quality: sustained long frames drop the particle count (never below 35%)
    if (stats.frames > 90) {
      slowFrames = stats.dtMs > 24 ? slowFrames + 1 : Math.max(0, slowFrames - 1)
      if (slowFrames > 60 && quality > 0.36) {
        quality = Math.max(0.35, quality * 0.75)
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
          mouse.tx = mouse.x = mouse.hx = p.x
          mouse.ty = mouse.y = mouse.hy = p.y
          // a fresh trail starts here (no streak from the last position)
          for (let i = 0; i < TRAIL; i++) trail.set([p.x, p.y, -100], i * 3)
          hoverT = 1
          return
        }
        case 'hover':
          hoverT = m.on ? 1 : 0
          if (!m.on) pressT = 0
          return
        case 'press':
          // letting go after a real hold releases the vortex with a burst
          if (!m.on && pressT > 0 && press > 0.5) burst(((mouse.tx / aspect + 1) / 2) * W, ((1 - mouse.ty) / 2) * H, 0.9)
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
          burst(m.x, m.y, 0.8)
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
          asmDone = true
          stats.asm = 1
          return
        case 'active':
          return setActive(m.on)
        case 'destroy':
          setActive(false)
          target.removeEventListener?.('webglcontextlost', lost)
          for (const b of buffers) gl.deleteBuffer(b)
          if (nameDraw) gl.deleteBuffer(nameDraw.buf)
          gl.deleteProgram(prog)
          // give the GPU back before the 3D lab starts compiling its shaders
          gl.getExtension('WEBGL_lose_context')?.loseContext()
          return
      }
    },
  }
}
