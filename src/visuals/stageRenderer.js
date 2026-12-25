import { MOOD_INDEX_BY_ID } from './moods.js';

/**
 * Fullscreen WebGL2 Mood Visual Engine.
 * Renders 5 distinct procedural GLSL worlds with seamless dual-world cross-morphing,
 * lookahead buildup tension, frame-locked drop shockwaves, and live VJ performance FX.
 */

const VERTEX_SHADER = `#version 300 es
precision highp float;
const vec2 POS[3] = vec2[3](
  vec2(-1.0, -1.0),
  vec2( 3.0, -1.0),
  vec2(-1.0,  3.0)
);
out vec2 v_uv;
void main() {
  vec2 p = POS[gl_VertexID];
  v_uv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER = `#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 fragColor;

uniform vec2 u_res;
uniform float u_time;
uniform float u_flowTime;
uniform float u_low;
uniform float u_mid;
uniform float u_high;
uniform float u_energy;
uniform float u_energyAhead;
uniform float u_beatPhase;
uniform float u_barPhase;
uniform float u_buildup;
uniform float u_dropImpact;

uniform int u_moodA;
uniform int u_moodB;
uniform float u_moodMix;

uniform float u_intensity;
uniform float u_reactivity;
uniform float u_fxFlash;
uniform float u_fxWarp;
uniform float u_fxMirror;
uniform float u_fxSolarize;

// --- Fast, clean procedural noise toolkit ---
float hash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

mat2 rot(float a) {
  float c = cos(a), s = sin(a);
  return mat2(c, -s, s, c);
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.52;
  mat2 m = rot(0.55);
  for (int i = 0; i < 5; i++) {
    v += a * noise(p);
    p = m * p * 2.02 + vec2(1.7, 9.2);
    a *= 0.5;
  }
  return v;
}

// --- Mood 0: Solar Drift (Warm golden/amber plasma curtains) ---
vec3 renderSolaris(vec2 uv, float t, float kick, float build, float drop) {
  vec2 p = uv * (1.55 - build * 0.35 - drop * 0.15);
  p *= rot(t * 0.06 + u_barPhase * 0.2);

  vec2 q = vec2(
    fbm(p + vec2(0.0, t * 0.18)),
    fbm(p + vec2(5.2, 1.3 - t * 0.15))
  );
  vec2 r = vec2(
    fbm(p + 3.2 * q + vec2(1.7, 9.2) + t * 0.14 + kick * 0.18),
    fbm(p + 3.2 * q + vec2(8.3, 2.8) - t * 0.12)
  );
  float f = fbm(p + 2.8 * r);

  float sunDist = length(uv - vec2(sin(t * 0.17) * 0.18, cos(t * 0.13) * 0.12));
  float sunHalo = exp(-sunDist * (2.6 - kick * 0.7 - drop * 0.9));

  vec3 deepBg = vec3(0.035, 0.025, 0.02);
  vec3 emberCol = vec3(0.76, 0.24, 0.06);
  vec3 amberCol = vec3(0.98, 0.64, 0.14);
  vec3 ivoryCol = vec3(1.0, 0.93, 0.76);

  vec3 col = mix(deepBg, emberCol, smoothstep(0.18, 0.68, f));
  col = mix(col, amberCol, smoothstep(0.45, 0.88, length(q)));
  col += ivoryCol * pow(smoothstep(0.58, 0.98, f), 2.2) * (0.45 + u_high * 0.75 + drop * 0.7);
  col += vec3(1.0, 0.72, 0.32) * sunHalo * (0.35 + kick * 0.45 + build * 0.55);
  return col;
}

// --- Mood 1: Abyssal Tide (Bioluminescent fluid caustics & ripples) ---
vec3 renderAbyssal(vec2 uv, float t, float kick, float build, float drop) {
  vec2 p = uv * (2.1 - build * 0.4);
  float rLen = length(p);
  // Kick-synced expanding water ripple
  float ripple = sin(rLen * 9.5 - u_beatPhase * 6.28318 - t * 2.4) * exp(-rLen * 1.15);
  p += normalize(p + 0.0001) * ripple * (0.04 + kick * 0.08 + drop * 0.14);

  vec2 warp = p;
  for (int i = 1; i <= 4; i++) {
    float fi = float(i);
    warp.x += (0.42 / fi) * sin(fi * 2.1 * warp.y + t * (0.55 + fi * 0.15) + u_low * 1.1);
    warp.y += (0.42 / fi) * cos(fi * 2.0 * warp.x - t * (0.48 + fi * 0.12) + u_mid * 0.9);
  }

  float caustic = abs(sin(warp.x * 2.4 + warp.y * 1.8));
  float ridge = pow(1.0 - caustic, 3.2);
  float shimmer = fbm(warp * 1.4 + t * 0.2);

  vec3 abyss = vec3(0.015, 0.045, 0.065);
  vec3 teal = vec3(0.05, 0.52, 0.56);
  vec3 cyan = vec3(0.18, 0.88, 0.84);
  vec3 pearl = vec3(0.84, 0.98, 0.97);

  vec3 col = mix(abyss, teal, smoothstep(0.15, 0.85, shimmer));
  col += cyan * ridge * (0.55 + u_mid * 0.65 + build * 0.6);
  col += pearl * pow(ridge, 3.0) * (0.35 + u_high * 0.9 + drop * 0.9);
  col += vec3(0.08, 0.72, 0.78) * max(0.0, ripple) * (0.25 + kick * 0.55);
  return col;
}

// --- Mood 2: Horizon Tunnel (Architectural beat-locked light rings) ---
vec3 renderMonolith(vec2 uv, float t, float kick, float build, float drop) {
  vec2 p = uv;
  p *= rot(sin(t * 0.22) * 0.25 + u_barPhase * 0.35 + build * 0.65);

  float rad = length(p) + 0.001;
  float ang = atan(p.y, p.x);

  // Perspective tunnel depth accelerating on buildups & drops
  float speed = t * 1.35 + build * 1.8 + drop * 0.8;
  float z = 0.85 / (rad + 0.06) + speed;

  // Beat-synchronized light gates
  float ringFreq = 3.2 + build * 2.2;
  float rings = abs(fract(z * 0.45 - u_beatPhase * 0.5) - 0.5);
  float gate = smoothstep(0.16, 0.008, rings);

  // Subtle architectural ribs
  float ribs = smoothstep(0.32, 0.02, abs(fract(ang / 6.28318 * 8.0 + sin(z * 0.4) * 0.15) - 0.5));
  float mist = fbm(vec2(ang * 2.0, z * 0.35 - t * 0.4));

  float horizonGlow = exp(-rad * (3.2 - kick * 0.8 - drop * 1.2));

  vec3 bg = vec3(0.02, 0.028, 0.038);
  vec3 steel = vec3(0.16, 0.36, 0.48);
  vec3 warmGate = vec3(0.98, 0.52, 0.18);
  vec3 brightCore = vec3(0.95, 0.97, 1.0);

  vec3 col = mix(bg, steel, mist * 0.55 * smoothstep(0.08, 0.9, rad));
  col += warmGate * gate * (0.55 + kick * 0.75 + drop * 0.8) * smoothstep(0.04, 0.55, rad);
  col += vec3(0.28, 0.76, 0.92) * ribs * gate * (0.45 + u_high * 0.7);
  col += mix(warmGate, brightCore, 0.6) * horizonGlow * (0.5 + build * 0.85 + drop * 0.9);
  return col;
}

// --- Mood 3: Prism Fracture (Crystalline kinetic dispersion) ---
vec3 renderKaleido(vec2 uv, float t, float kick, float build, float drop) {
  vec2 p = uv * (1.45 - build * 0.32);
  p *= rot(t * 0.16 + floor(u_barPhase * 4.0) * 0.08 * drop);

  // Polar symmetry fold (6-fold -> 8-fold tension on buildup)
  float folds = 6.0;
  float ang = atan(p.y, p.x);
  float rad = length(p);
  float sector = 6.283185 / folds;
  ang = abs(mod(ang + sector * 0.5, sector) - sector * 0.5);
  vec2 kp = vec2(cos(ang), sin(ang)) * rad;

  vec3 accum = vec3(0.0);
  vec2 z = kp;
  for (int i = 0; i < 4; i++) {
    z = abs(z) / max(0.22, dot(z, z)) - vec2(0.72 + 0.12 * sin(t * 0.35), 0.56 + 0.1 * cos(t * 0.28));
    z *= rot(0.45 + t * 0.12 + u_low * 0.25);

    float d = length(z);
    float edge = 0.032 / (abs(sin(d * 3.8 - t * 1.4 - u_beatPhase * 3.14)) + 0.038);

    // Chromatic prism palette (coral, amber, glacier teal - zero purple)
    float fi = float(i) * 0.28;
    vec3 prism = 0.5 + 0.5 * cos(6.28318 * (vec3(0.02, 0.16, 0.42) + fi + rad * 0.35 + t * 0.05));
    accum += prism * edge * (0.22 + u_energy * 0.28 + drop * 0.35);
  }

  vec3 col = accum * 0.64;
  col *= 1.0 + kick * 0.42 + build * 0.5;
  col += vec3(1.0, 0.86, 0.72) * exp(-rad * 3.2) * (0.32 + drop * 0.9);
  return col;
}

// --- Mood 4: Thermal Aurora (Nocturnal silk ribbons + drifting embers) ---
vec3 renderEmber(vec2 uv, float t, float kick, float build, float drop) {
  vec2 p = uv;
  vec3 col = vec3(0.018, 0.024, 0.032);

  // Layered silk aurora curtains
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float yOff = (fi - 1.5) * 0.26;
    float wave =
      sin(p.x * (2.2 + fi * 0.7) + t * (0.35 + fi * 0.1) + fbm(vec2(p.x * 1.5, t * 0.2 + fi)) * 2.4) *
      (0.16 + u_low * 0.12 + build * 0.1);
    float dist = abs(p.y - yOff - wave);
    float ribbon = exp(-dist * (7.5 - kick * 2.2 - drop * 2.5));
    float veil = exp(-max(0.0, (p.y - yOff - wave) * 2.8)) * smoothstep(0.55, 0.0, dist);

    vec3 ribbonCol = mix(
      vec3(0.95, 0.46, 0.18), // warm ember
      vec3(0.18, 0.82, 0.62), // aurora jade
      fi / 3.0
    );
    col += ribbonCol * (ribbon * (0.55 + u_mid * 0.55) + veil * 0.22);
  }

  // Soft bokeh embers drifting upward
  vec2 gp = uv * vec2(5.5, 4.0) - vec2(0.0, t * (0.28 + build * 0.35));
  vec2 id = floor(gp);
  vec2 gv = fract(gp) - 0.5;
  float rnd = hash21(id);
  vec2 center = (vec2(rnd, fract(rnd * 37.2)) - 0.5) * 0.65;
  float spark = exp(-length(gv - center) * (10.0 - u_high * 4.0));
  col += vec3(1.0, 0.82, 0.58) * spark * step(0.62, rnd) * (0.45 + u_high * 0.8 + drop * 0.8);

  return col;
}

vec3 sampleMood(int moodId, vec2 uv, float t, float kick, float build, float drop) {
  if (moodId == 0) return renderSolaris(uv, t, kick, build, drop);
  if (moodId == 1) return renderAbyssal(uv, t, kick, build, drop);
  if (moodId == 2) return renderMonolith(uv, t, kick, build, drop);
  if (moodId == 3) return renderKaleido(uv, t, kick, build, drop);
  return renderEmber(uv, t, kick, build, drop);
}

void main() {
  vec2 fragCoord = v_uv * u_res;
  vec2 uv = (fragCoord - 0.5 * u_res) / min(u_res.x, u_res.y);

  // Beat-locked crisp kick envelope (sharp attack at beatPhase=0)
  float beatPulse = exp(-u_beatPhase * 5.2);
  float kick = clamp((u_low * 0.72 + beatPulse * 0.48) * u_reactivity, 0.0, 1.4);
  float build = u_buildup * u_reactivity;
  float drop = u_dropImpact * u_reactivity;

  // Anticipatory lookahead scale lean + live Warp FX + Drop shockwave
  float aheadZoom = 1.0 - (u_energyAhead - u_energy) * 0.14 * u_reactivity - build * 0.12 - u_fxWarp * 0.28;
  vec2 p = uv * aheadZoom;

  if (drop > 0.01) {
    float r = length(p);
    float ringPos = (1.0 - drop) * 1.4;
    float wave = exp(-abs(r - ringPos) * 12.0) * drop * 0.06;
    p -= normalize(p + 0.0001) * wave;
  }

  // Live Mirror VJ pad
  if (u_fxMirror > 0.01) {
    vec2 mirrored = vec2(abs(p.x), p.y);
    p = mix(p, mirrored, u_fxMirror);
  }

  // Chromatic micro-dispersion on drops / buildups / warp
  float disp = (0.002 + build * 0.008 + drop * 0.016 + u_fxWarp * 0.014) * u_intensity;
  vec2 dir = normalize(p + 0.0001) * disp;

  vec3 colA = sampleMood(u_moodA, p, u_flowTime, kick, build, drop);
  vec3 col = colA;

  if (u_moodMix > 0.002 && u_moodA != u_moodB) {
    vec3 colB = sampleMood(u_moodB, p, u_flowTime, kick, build, drop);
    col = mix(colA, colB, smoothstep(0.0, 1.0, u_moodMix));
  }

  // Subtle chromatic edge split during high tension / drops
  if (disp > 0.004) {
    vec3 colR = sampleMood(u_moodA, p + dir, u_flowTime, kick, build, drop);
    vec3 colBCh = sampleMood(u_moodA, p - dir, u_flowTime, kick, build, drop);
    col = mix(col, vec3(colR.r, col.g, colBCh.b), clamp(disp * 26.0, 0.0, 0.55));
  }

  // Intensity scaling & drop/flash bloom
  col *= (0.72 + 0.52 * u_intensity);
  col += vec3(1.0, 0.94, 0.86) * (drop * 0.24 + u_fxFlash * 0.72);

  // Solarize live FX pad
  if (u_fxSolarize > 0.01) {
    vec3 sol = abs(1.0 - col * 1.65);
    col = mix(col, sol, u_fxSolarize);
  }

  // Cinematic ACES-like filmic tone mapping
  col = (col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14);

  // Subtle lens vignette + organic fine film grain
  float vig = 1.0 - dot(uv * 0.78, uv * 0.78);
  col *= clamp(vig, 0.32, 1.0);
  float grain = (hash21(fragCoord + fract(u_time) * 100.0) - 0.5) * 0.022;
  col += grain;

  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`Shader compile error: ${info}`);
  }
  return shader;
}

export class StageRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    this.fallbackCtx = null;
    this.program = null;
    this.uniforms = {};

    this.flowTime = 0;
    this.lastMs = performance.now();

    // Smooth visual state so frames stay silky even between packets
    this.state = {
      low: 0.1,
      mid: 0.1,
      high: 0.08,
      energy: 0.12,
      energyAhead: 0.12,
      beatPhase: 0,
      barPhase: 0,
      buildupTension: 0,
      dropImpact: 0,
      moodA: 'solaris',
      moodB: 'solaris',
      moodMix: 0,
      intensity: 0.85,
      speed: 1.0,
      reactivity: 0.9,
      fxFlash: 0,
      fxWarp: 0,
      fxMirror: 0,
      fxSolarize: 0,
      fxFreeze: 0,
    };

    if (this.gl) {
      this.initGL();
    } else {
      this.fallbackCtx = canvas.getContext('2d');
    }
    this.resize();
  }

  initGL() {
    const gl = this.gl;
    const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error(`Program link error: ${gl.getProgramInfoLog(prog)}`);
    }
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    this.program = prog;

    const names = [
      'u_res',
      'u_time',
      'u_flowTime',
      'u_low',
      'u_mid',
      'u_high',
      'u_energy',
      'u_energyAhead',
      'u_beatPhase',
      'u_barPhase',
      'u_buildup',
      'u_dropImpact',
      'u_moodA',
      'u_moodB',
      'u_moodMix',
      'u_intensity',
      'u_reactivity',
      'u_fxFlash',
      'u_fxWarp',
      'u_fxMirror',
      'u_fxSolarize',
    ];
    for (const n of names) {
      this.uniforms[n] = gl.getUniformLocation(prog, n);
    }
  }

  resize(maxDpr = 1.75) {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    const w = Math.max(1, Math.floor(rect.width * dpr));
    const h = Math.max(1, Math.floor(rect.height * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
      if (this.gl) {
        this.gl.viewport(0, 0, w, h);
      }
    }
  }

  updateTarget(telemetry, controls = {}) {
    const s = this.state;
    const smooth = 0.28;
    s.low += ((telemetry.low ?? 0) - s.low) * smooth;
    s.mid += ((telemetry.mid ?? 0) - s.mid) * smooth;
    s.high += ((telemetry.high ?? 0) - s.high) * smooth;
    s.energy += ((telemetry.energy ?? 0) - s.energy) * smooth;
    s.energyAhead += ((telemetry.energyAhead ?? 0) - s.energyAhead) * 0.16;
    s.beatPhase = telemetry.beatPhase ?? s.beatPhase;
    s.barPhase = telemetry.barPhase ?? s.barPhase;
    s.buildupTension += ((telemetry.buildupTension ?? 0) - s.buildupTension) * 0.22;
    s.dropImpact = Math.max(telemetry.dropImpact ?? 0, s.dropImpact * 0.88);

    if (telemetry.moodA) s.moodA = telemetry.moodA;
    if (telemetry.moodB) s.moodB = telemetry.moodB;
    s.moodMix += ((telemetry.moodMix ?? 0) - s.moodMix) * 0.18;

    if (controls.intensity !== undefined) s.intensity = controls.intensity;
    if (controls.speed !== undefined) s.speed = controls.speed;
    if (controls.reactivity !== undefined) s.reactivity = controls.reactivity;
    s.fxFlash += ((controls.fxFlash ? 1 : 0) - s.fxFlash) * 0.35;
    s.fxWarp += ((controls.fxWarp ? 1 : 0) - s.fxWarp) * 0.22;
    s.fxMirror += ((controls.fxMirror ? 1 : 0) - s.fxMirror) * 0.22;
    s.fxSolarize += ((controls.fxSolarize ? 1 : 0) - s.fxSolarize) * 0.24;
    s.fxFreeze = controls.fxFreeze ? 1 : 0;
  }

  render(nowMs = performance.now()) {
    const dt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastMs) / 1000));
    this.lastMs = nowMs;

    const s = this.state;
    const motionMul = s.fxFreeze ? 0.04 : (0.55 + s.energy * 0.85 + s.buildupTension * 0.9) * s.speed;
    this.flowTime += dt * motionMul;

    if (!this.gl || !this.program) {
      this.renderFallback(nowMs / 1000);
      return;
    }

    const gl = this.gl;
    gl.useProgram(this.program);
    gl.uniform2f(this.uniforms.u_res, this.canvas.width, this.canvas.height);
    gl.uniform1f(this.uniforms.u_time, nowMs / 1000);
    gl.uniform1f(this.uniforms.u_flowTime, this.flowTime);
    gl.uniform1f(this.uniforms.u_low, s.low);
    gl.uniform1f(this.uniforms.u_mid, s.mid);
    gl.uniform1f(this.uniforms.u_high, s.high);
    gl.uniform1f(this.uniforms.u_energy, s.energy);
    gl.uniform1f(this.uniforms.u_energyAhead, s.energyAhead);
    gl.uniform1f(this.uniforms.u_beatPhase, s.beatPhase);
    gl.uniform1f(this.uniforms.u_barPhase, s.barPhase);
    gl.uniform1f(this.uniforms.u_buildup, s.buildupTension);
    gl.uniform1f(this.uniforms.u_dropImpact, s.dropImpact);

    gl.uniform1i(this.uniforms.u_moodA, MOOD_INDEX_BY_ID[s.moodA] ?? 0);
    gl.uniform1i(this.uniforms.u_moodB, MOOD_INDEX_BY_ID[s.moodB] ?? 0);
    gl.uniform1f(this.uniforms.u_moodMix, s.moodMix);

    gl.uniform1f(this.uniforms.u_intensity, s.intensity);
    gl.uniform1f(this.uniforms.u_reactivity, s.reactivity);
    gl.uniform1f(this.uniforms.u_fxFlash, s.fxFlash);
    gl.uniform1f(this.uniforms.u_fxWarp, s.fxWarp);
    gl.uniform1f(this.uniforms.u_fxMirror, s.fxMirror);
    gl.uniform1f(this.uniforms.u_fxSolarize, s.fxSolarize);

    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  renderFallback(t) {
    const ctx = this.fallbackCtx;
    if (!ctx) return;
    const { width: w, height: h } = this.canvas;
    const g = ctx.createRadialGradient(
      w * (0.5 + Math.sin(t * 0.4) * 0.15),
      h * (0.5 + Math.cos(t * 0.3) * 0.15),
      10,
      w * 0.5,
      h * 0.5,
      Math.max(w, h) * 0.7
    );
    g.addColorStop(0, `rgba(245, 158, 11, ${0.4 + this.state.low * 0.5})`);
    g.addColorStop(0.5, `rgba(20, 184, 166, ${0.2 + this.state.mid * 0.35})`);
    g.addColorStop(1, '#090b0e');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }
}
