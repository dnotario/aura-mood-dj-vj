import { MOOD_INDEX_BY_ID } from './moods.js';

/**
 * Fullscreen WebGL2 Mood, Demoscene & Live Video Visual Engine.
 *  - 15 procedural & live-video GLSL worlds with seamless dual-world cross-morphing
 *  - Ahead-of-time lookahead uniforms (buildup tension, drop shockwaves, energyAhead)
 *  - Live video texture support (webcam, screen capture, looping video files) + overlay blend
 *  - 10 live momentary VJ FX processors (Flash, Warp, Mirror, Solarize, Freeze,
 *    Glitch, Pixelate, Kaleido, CRT Scan, Beat Strobe)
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

// 10 Live VJ Performance FX uniforms
uniform float u_fxFlash;
uniform float u_fxWarp;
uniform float u_fxMirror;
uniform float u_fxSolarize;
uniform float u_fxGlitch;
uniform float u_fxPixel;
uniform float u_fxKaleido;
uniform float u_fxCrt;
uniform float u_fxStrobe;

// Live Video Texture uniforms
uniform sampler2D u_videoTex;
uniform float u_hasVideo;
uniform float u_videoBlend;
uniform vec2 u_videoRes;

const float PI = 3.14159265;
const float TAU = 6.2831853;

// --- Shared Math & Noise Toolkit ---
float hash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

vec2 hash22(vec2 p) {
  vec3 a = fract(p.xyx * vec3(123.34, 234.34, 345.65));
  a += dot(a, a + 34.45);
  return fract(vec2(a.x * a.y, a.y * a.z));
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

mat2 rot(float a) {
  float c = cos(a), s = sin(a);
  return mat2(c, -s, s, c);
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.52;
  mat2 m = rot(0.55);
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = m * p * 2.02 + vec2(1.7, 9.2);
    a *= 0.5;
  }
  return v;
}

float smin(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}

// Cover-fit UV for live video texture
vec2 videoCoverUv(vec2 uvCentered) {
  vec2 uv01 = uvCentered * vec2(min(u_res.x, u_res.y) / u_res.x, min(u_res.x, u_res.y) / u_res.y) + 0.5;
  float screenAsp = u_res.x / max(1.0, u_res.y);
  float vidAsp = u_videoRes.x / max(1.0, u_videoRes.y);
  vec2 centered = uv01 - 0.5;
  if (screenAsp > vidAsp) {
    centered.y *= vidAsp / screenAsp;
  } else {
    centered.x *= screenAsp / vidAsp;
  }
  vec2 outUv = centered + 0.5;
  // Flip Y for WebGL upload orientation
  return vec2(clamp(outUv.x, 0.002, 0.998), clamp(1.0 - outUv.y, 0.002, 0.998));
}

// =========================================================================
// 0..4: MOOD WORLDS
// =========================================================================

// 0: Solar Drift
vec3 renderSolaris(vec2 uv, float t, float kick, float build, float drop) {
  vec2 p = uv * (1.55 - build * 0.35 - drop * 0.15);
  p *= rot(t * 0.06 + u_barPhase * 0.2);

  vec2 q = vec2(fbm(p + vec2(0.0, t * 0.18)), fbm(p + vec2(5.2, 1.3 - t * 0.15)));
  vec2 r = vec2(
    fbm(p + 3.0 * q + vec2(1.7, 9.2) + t * 0.14 + kick * 0.18),
    fbm(p + 3.0 * q + vec2(8.3, 2.8) - t * 0.12)
  );
  float f = fbm(p + 2.6 * r);

  float sunDist = length(uv - vec2(sin(t * 0.17) * 0.18, cos(t * 0.13) * 0.12));
  float sunHalo = exp(-sunDist * (2.6 - kick * 0.7 - drop * 0.9));

  vec3 col = mix(vec3(0.035, 0.025, 0.02), vec3(0.76, 0.24, 0.06), smoothstep(0.18, 0.68, f));
  col = mix(col, vec3(0.98, 0.64, 0.14), smoothstep(0.45, 0.88, length(q)));
  col += vec3(1.0, 0.93, 0.76) * pow(smoothstep(0.58, 0.98, f), 2.2) * (0.45 + u_high * 0.75 + drop * 0.7);
  col += vec3(1.0, 0.72, 0.32) * sunHalo * (0.35 + kick * 0.45 + build * 0.55);
  return col;
}

// 1: Abyssal Tide
vec3 renderAbyssal(vec2 uv, float t, float kick, float build, float drop) {
  vec2 p = uv * (2.1 - build * 0.4);
  float rLen = length(p);
  float ripple = sin(rLen * 9.5 - u_beatPhase * TAU - t * 2.4) * exp(-rLen * 1.15);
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

  vec3 col = mix(vec3(0.015, 0.045, 0.065), vec3(0.05, 0.52, 0.56), smoothstep(0.15, 0.85, shimmer));
  col += vec3(0.18, 0.88, 0.84) * ridge * (0.55 + u_mid * 0.65 + build * 0.6);
  col += vec3(0.84, 0.98, 0.97) * pow(ridge, 3.0) * (0.35 + u_high * 0.9 + drop * 0.9);
  col += vec3(0.08, 0.72, 0.78) * max(0.0, ripple) * (0.25 + kick * 0.55);
  return col;
}

// 2: Horizon Tunnel
vec3 renderMonolith(vec2 uv, float t, float kick, float build, float drop) {
  vec2 p = uv * rot(sin(t * 0.22) * 0.25 + u_barPhase * 0.35 + build * 0.65);
  float rad = length(p) + 0.001;
  float ang = atan(p.y, p.x);

  float speed = t * 1.35 + build * 1.8 + drop * 0.8;
  float z = 0.85 / (rad + 0.06) + speed;

  float rings = abs(fract(z * 0.45 - u_beatPhase * 0.5) - 0.5);
  float gate = smoothstep(0.16, 0.008, rings);
  float ribs = smoothstep(0.32, 0.02, abs(fract(ang / TAU * 8.0 + sin(z * 0.4) * 0.15) - 0.5));
  float mist = fbm(vec2(ang * 2.0, z * 0.35 - t * 0.4));
  float horizonGlow = exp(-rad * (3.2 - kick * 0.8 - drop * 1.2));

  vec3 col = mix(vec3(0.02, 0.028, 0.038), vec3(0.16, 0.36, 0.48), mist * 0.55 * smoothstep(0.08, 0.9, rad));
  col += vec3(0.98, 0.52, 0.18) * gate * (0.55 + kick * 0.75 + drop * 0.8) * smoothstep(0.04, 0.55, rad);
  col += vec3(0.28, 0.76, 0.92) * ribs * gate * (0.45 + u_high * 0.7);
  col += vec3(0.97, 0.78, 0.64) * horizonGlow * (0.5 + build * 0.85 + drop * 0.9);
  return col;
}

// 3: Prism Fracture
vec3 renderKaleido(vec2 uv, float t, float kick, float build, float drop) {
  vec2 p = uv * (1.45 - build * 0.32);
  p *= rot(t * 0.16 + floor(u_barPhase * 4.0) * 0.08 * drop);

  float sector = TAU / 6.0;
  float ang = abs(mod(atan(p.y, p.x) + sector * 0.5, sector) - sector * 0.5);
  vec2 z = vec2(cos(ang), sin(ang)) * length(p);

  vec3 accum = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    z = abs(z) / max(0.22, dot(z, z)) - vec2(0.72 + 0.12 * sin(t * 0.35), 0.56 + 0.1 * cos(t * 0.28));
    z *= rot(0.45 + t * 0.12 + u_low * 0.25);
    float d = length(z);
    float edge = 0.032 / (abs(sin(d * 3.8 - t * 1.4 - u_beatPhase * PI)) + 0.038);
    float fi = float(i) * 0.28;
    vec3 prism = 0.5 + 0.5 * cos(TAU * (vec3(0.02, 0.16, 0.42) + fi + length(p) * 0.35 + t * 0.05));
    accum += prism * edge * (0.22 + u_energy * 0.28 + drop * 0.35);
  }

  vec3 col = accum * 0.64;
  col *= 1.0 + kick * 0.42 + build * 0.5;
  col += vec3(1.0, 0.86, 0.72) * exp(-length(p) * 3.2) * (0.32 + drop * 0.9);
  return col;
}

// 4: Thermal Aurora
vec3 renderEmber(vec2 uv, float t, float kick, float build, float drop) {
  vec3 col = vec3(0.018, 0.024, 0.032);
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float yOff = (fi - 1.5) * 0.26;
    float wave =
      sin(uv.x * (2.2 + fi * 0.7) + t * (0.35 + fi * 0.1) + fbm(vec2(uv.x * 1.5, t * 0.2 + fi)) * 2.4) *
      (0.16 + u_low * 0.12 + build * 0.1);
    float dist = abs(uv.y - yOff - wave);
    float ribbon = exp(-dist * (7.5 - kick * 2.2 - drop * 2.5));
    float veil = exp(-max(0.0, (uv.y - yOff - wave) * 2.8)) * smoothstep(0.55, 0.0, dist);
    vec3 ribbonCol = mix(vec3(0.95, 0.46, 0.18), vec3(0.18, 0.82, 0.62), fi / 3.0);
    col += ribbonCol * (ribbon * (0.55 + u_mid * 0.55) + veil * 0.22);
  }
  vec2 gp = uv * vec2(5.5, 4.0) - vec2(0.0, t * (0.28 + build * 0.35));
  float rnd = hash21(floor(gp));
  vec2 center = (vec2(rnd, fract(rnd * 37.2)) - 0.5) * 0.65;
  float spark = exp(-length(fract(gp) - 0.5 - center) * (10.0 - u_high * 4.0));
  col += vec3(1.0, 0.82, 0.58) * spark * step(0.62, rnd) * (0.45 + u_high * 0.8 + drop * 0.8);
  return col;
}

// =========================================================================
// 5..10: CLASSIC DEMOSCENE WORLDS
// =========================================================================

// 5: Chrome Blobs (Raymarched 3D Liquid Mercury Metaballs)
float mapMetaballs(vec3 p, float t, float kick, float drop) {
  float spread = 0.62 + kick * 0.18 + drop * 0.25;
  vec3 c0 = vec3(sin(t * 0.9) * spread, cos(t * 1.1) * 0.45, sin(t * 0.6) * 0.4);
  vec3 c1 = vec3(cos(t * 0.75) * -spread, sin(t * 0.85) * 0.5, cos(t * 0.9) * 0.45);
  vec3 c2 = vec3(sin(t * 1.2 + 2.0) * 0.5, cos(t * 0.65 + 1.0) * -0.5, sin(t * 1.05) * 0.35);
  vec3 c3 = vec3(cos(t * 1.05 + 4.0) * 0.55, sin(t * 1.3) * 0.38, -cos(t * 0.7) * 0.5);
  float r = 0.36 + kick * 0.08;
  float d = length(p - c0) - r;
  d = smin(d, length(p - c1) - (r * 0.92), 0.48);
  d = smin(d, length(p - c2) - (r * 0.86), 0.48);
  d = smin(d, length(p - c3) - (r * 0.82), 0.48);
  d = smin(d, length(p) - (0.34 + u_low * 0.14), 0.5);
  return d;
}

vec3 renderMetaballs(vec2 uv, float t, float kick, float build, float drop) {
  vec3 ro = vec3(0.0, 0.0, 2.75 - build * 0.45);
  vec3 rd = normalize(vec3(uv, -1.55));

  // Studio dark cyclorama backdrop with subtle sweep rings
  float bgRing = smoothstep(0.08, 0.0, abs(fract(length(uv) * 3.0 - t * 0.35) - 0.5)) * 0.18;
  vec3 col = mix(vec3(0.02, 0.03, 0.045), vec3(0.08, 0.06, 0.04), smoothstep(-0.6, 0.7, uv.y));
  col += vec3(0.95, 0.58, 0.16) * bgRing * (0.4 + kick * 0.8);

  float dist = 0.0;
  bool hit = false;
  for (int i = 0; i < 28; i++) {
    vec3 p = ro + rd * dist;
    float d = mapMetaballs(p, t, kick, drop);
    if (d < 0.004) {
      hit = true;
      break;
    }
    dist += d * 0.92;
    if (dist > 6.0) break;
  }

  if (hit) {
    vec3 p = ro + rd * dist;
    vec2 e = vec2(0.004, 0.0);
    vec3 n = normalize(vec3(
      mapMetaballs(p + e.xyy, t, kick, drop) - mapMetaballs(p - e.xyy, t, kick, drop),
      mapMetaballs(p + e.yxy, t, kick, drop) - mapMetaballs(p - e.yxy, t, kick, drop),
      mapMetaballs(p + e.yyx, t, kick, drop) - mapMetaballs(p - e.yyx, t, kick, drop)
    ));
    vec3 refl = reflect(rd, n);
    float fresnel = pow(1.0 - max(0.0, dot(n, -rd)), 3.0);

    // Classic demoscene chrome environment map (horizon band + amber/cyan studio softboxes)
    float envBand = smoothstep(-0.15, 0.18, refl.y);
    float stripes = 0.5 + 0.5 * sin(refl.x * 7.0 + refl.y * 5.0 + t * 1.4);
    vec3 env = mix(vec3(0.04, 0.14, 0.2), vec3(0.92, 0.95, 0.98), envBand);
    env = mix(env, vec3(1.0, 0.62, 0.16), smoothstep(0.45, 0.95, refl.x * 0.7 + stripes * 0.5));
    env += vec3(0.18, 0.88, 0.86) * smoothstep(0.55, 0.98, -refl.x) * (0.6 + u_high * 0.8);

    vec3 keyDir = normalize(vec3(0.6, 0.8, 0.7));
    float spec = pow(max(0.0, dot(refl, keyDir)), 28.0);
    col = env * (0.72 + 0.35 * fresnel) + vec3(1.0, 0.94, 0.84) * spec * (1.2 + drop);
    col += vec3(0.98, 0.54, 0.18) * fresnel * (0.55 + kick * 0.7 + build * 0.5);
  }

  return col;
}

// 6: Voxel Flight (Classic Demoscene Infinite Raymarched Architectural Columns)
vec3 renderVoxelCity(vec2 uv, float t, float kick, float build, float drop) {
  vec2 p = uv * rot(sin(t * 0.28) * 0.18 + build * 0.25);
  vec3 ro = vec3(sin(t * 0.35) * 1.8, 2.35 + sin(t * 0.5) * 0.3 - drop * 0.35, t * (4.2 + build * 3.5));
  vec3 rd = normalize(vec3(p.x, p.y - 0.16, 1.15));

  // Sky horizon glow
  float skyH = clamp(rd.y * 2.2 + 0.25, 0.0, 1.0);
  vec3 skyCol = mix(vec3(0.95, 0.42, 0.14), vec3(0.02, 0.05, 0.09), pow(skyH, 0.6));
  vec3 col = skyCol;

  float tRay = 0.6;
  for (int i = 0; i < 36; i++) {
    vec3 pos = ro + rd * tRay;
    vec2 cell = floor(pos.xz * 0.85);
    float rnd = hash21(cell);
    // Beat-pulsing tower heights along left/right avenues
    float avenue = smoothstep(0.4, 2.2, abs(pos.x - sin(pos.z * 0.08) * 2.0));
    float towerH = (0.35 + rnd * 2.4 * avenue) * (0.85 + 0.35 * sin(rnd * 20.0 + u_beatPhase * TAU)) + kick * 0.4 * rnd;

    if (pos.y < towerH) {
      vec2 f = fract(pos.xz * 0.85);
      float edge = smoothstep(0.07, 0.0, min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)));
      float win = step(0.55, fract(pos.y * 4.0)) * step(0.45, fract((f.x + f.y) * 3.0)) * step(0.45, rnd);
      vec3 matCol = vec3(0.05, 0.09, 0.13);
      vec3 neonEdge = mix(vec3(0.18, 0.86, 0.82), vec3(0.98, 0.58, 0.14), step(0.55, rnd));
      vec3 lit = matCol + neonEdge * (edge * (0.75 + kick * 0.8) + win * (0.55 + u_high * 0.9));
      float fog = exp(-tRay * (0.095 - build * 0.02));
      col = mix(skyCol, lit, fog);
      break;
    }
    tRay += 0.22 + tRay * 0.045;
    if (tRay > 24.0) break;
  }

  col += vec3(1.0, 0.66, 0.28) * exp(-length(p - vec2(0.0, 0.14)) * 3.6) * (0.3 + drop * 0.85);
  return col;
}

// 7: CRT Plasma (Authentic 90s Amiga / Future Crew Multi-Sine Interference)
vec3 renderPlasma90s(vec2 uv, float t, float kick, float build, float drop) {
  vec2 p = uv * (3.2 - build * 0.6);
  float v = 0.0;
  v += sin(p.x * 1.6 + t * 1.4);
  v += sin((p.y * 1.7 + t * 1.1) * 1.2);
  v += sin((p.x + p.y) * 1.35 - t * 1.6 + kick * 1.1);
  vec2 c1 = p + 1.1 * vec2(sin(t * 0.6), cos(t * 0.5));
  vec2 c2 = p - 1.1 * vec2(cos(t * 0.45), sin(t * 0.7));
  v += sin(length(c1) * 3.6 - t * 2.2 - u_beatPhase * PI);
  v += cos(length(c2) * 3.2 + t * 1.8);
  v *= 0.25;

  // Classic warm/teal demoscene palette (no violet cliché)
  vec3 col = 0.52 + 0.48 * cos(TAU * (vec3(0.04, 0.19, 0.36) + v * 0.85 + t * 0.08 + drop * 0.25));
  // Subtle interference highlight bands
  float contour = smoothstep(0.14, 0.0, abs(fract(v * 3.0) - 0.5));
  col += vec3(1.0, 0.92, 0.72) * contour * (0.22 + u_high * 0.55 + drop * 0.5);

  // Subtle authentic CRT phosphor scanline texture
  float scan = 0.9 + 0.1 * sin(v_uv.y * u_res.y * 1.4);
  return col * scan * (0.85 + kick * 0.35);
}

// 8: Roto-Checker (Iconic Demoscene 3D Perspective Rotozoomer + Moiré)
vec3 renderRotozoom(vec2 uv, float t, float kick, float build, float drop) {
  // Subtle 3D tilt plane
  float tilt = 0.35 + 0.22 * sin(t * 0.5) + build * 0.35;
  vec2 q = uv / (1.0 + uv.y * tilt);
  float angle = t * 0.42 + floor(u_barPhase * 4.0) * 0.12 * drop + sin(t * 0.65) * 0.5;
  float zoom = 2.6 + sin(t * 0.85) * 0.95 - kick * 0.45 - build * 0.8;
  vec2 p = (q * rot(angle)) * zoom + vec2(t * 0.6, cos(t * 0.4) * 0.8);

  vec2 cell = floor(p);
  vec2 f = fract(p) - 0.5;
  float checker = mod(cell.x + cell.y, 2.0);
  float border = smoothstep(0.48, 0.43, max(abs(f.x), abs(f.y)));

  // Second-layer Moiré concentric rings
  float moire = 0.5 + 0.5 * sin(length(uv - vec2(sin(t * 0.7) * 0.25, 0.0)) * 28.0 - t * 3.0)
                    * sin(length(uv + vec2(cos(t * 0.6) * 0.25, 0.0)) * 28.0 + t * 2.6);

  vec3 tileA = vec3(0.05, 0.07, 0.1);
  vec3 tileB = mix(vec3(0.95, 0.58, 0.12), vec3(0.16, 0.86, 0.8), 0.5 + 0.5 * sin(t * 0.4 + cell.x * 0.2));
  vec3 col = mix(tileA, tileB, checker) * (0.4 + 0.6 * border);
  col += vec3(1.0, 0.94, 0.82) * (1.0 - border) * (0.25 + kick * 0.6);
  col += vec3(0.24, 0.85, 0.92) * pow(moire, 2.5) * (0.3 + u_mid * 0.5 + drop * 0.6);

  // Depth fade at horizon
  float depthFade = smoothstep(-0.95, 0.15, uv.y);
  return col * (0.45 + 0.55 * depthFade);
}

// 9: Hyper Starfield (Volumetric Warp Trails & Nebula Dust)
vec3 renderStarwarp(vec2 uv, float t, float kick, float build, float drop) {
  vec2 p = uv * rot(t * 0.08 + build * 0.3);
  vec3 col = vec3(0.012, 0.02, 0.032);

  // Deep nebula cloud behind stars
  float neb = fbm(p * 1.8 + vec2(t * 0.1, -t * 0.08));
  col += mix(vec3(0.04, 0.25, 0.34), vec3(0.75, 0.34, 0.08), neb) * neb * (0.35 + u_mid * 0.45);

  float warpStretch = 0.08 + build * 0.42 + drop * 0.35 + kick * 0.12;
  for (int layer = 0; layer < 5; layer++) {
    float fl = float(layer);
    float depth = fract(fl * 0.2 - t * (0.28 + build * 0.45));
    float scale = mix(14.0, 1.2, depth);
    float fade = smoothstep(0.0, 0.25, depth) * smoothstep(1.0, 0.72, depth);

    vec2 sp = p * scale + vec2(fl * 17.3, fl * 9.1);
    vec2 id = floor(sp);
    vec2 gv = fract(sp) - 0.5;
    vec2 rnd = hash22(id + fl * 31.7) - 0.5;

    // Stretch star radially from screen center for hyperspace streak effect
    vec2 radDir = normalize(p + 0.0001);
    vec2 diff = gv - rnd * 0.7;
    float along = dot(diff, radDir);
    float perp = length(diff - radDir * clamp(along, -warpStretch, warpStretch));

    float star = exp(-perp * (28.0 - kick * 8.0)) * smoothstep(0.45, 0.0, abs(along));
    vec3 starCol = mix(vec3(0.76, 0.94, 1.0), vec3(1.0, 0.76, 0.38), fract(rnd.x * 13.7));
    col += starCol * star * fade * (1.1 + u_high * 0.9 + drop * 0.9);
  }

  // Beat-synced warp aperture pulse
  float ring = exp(-abs(length(uv) - (0.18 + u_beatPhase * 0.75)) * 18.0);
  col += vec3(0.32, 0.88, 0.95) * ring * (0.15 + kick * 0.35 + drop * 0.7);
  return col;
}

// 10: Fractal Orbit (Animated Julia Set Orbit-Trap Filigree)
vec3 renderMandelbulb(vec2 uv, float t, float kick, float build, float drop) {
  float zoom = 1.38 - build * 0.42 - kick * 0.12;
  vec2 z = (uv * rot(t * 0.14)) * zoom;

  // Orbiting Julia constant along fertile fractal boundary
  float a = t * 0.32 + u_barPhase * 0.25;
  vec2 c = vec2(-0.745 + 0.14 * cos(a), 0.186 + 0.14 * sin(a * 1.15) + u_mid * 0.04);

  float minTrap = 1e5;
  float smoothIter = 0.0;
  for (int i = 0; i < 28; i++) {
    z = vec2(z.x * z.x - z.y * z.y, 2.0 * z.x * z.y) + c;
    float r2 = dot(z, z);
    minTrap = min(minTrap, abs(length(z) - 0.65));
    if (r2 > 16.0) {
      smoothIter = float(i) - log2(log2(r2)) + 4.0;
      break;
    }
    smoothIter = float(i);
  }

  float normI = smoothIter / 28.0;
  float glow = exp(-minTrap * (6.5 - drop * 3.0));
  vec3 col = 0.5 + 0.5 * cos(TAU * (vec3(0.05, 0.18, 0.34) + normI * 1.45 + t * 0.06));
  col *= smoothstep(0.02, 0.35, normI);
  col += vec3(1.0, 0.78, 0.34) * glow * (0.55 + kick * 0.65 + build * 0.6);
  col += vec3(0.22, 0.92, 0.88) * pow(glow, 3.0) * (0.35 + u_high * 0.85 + drop * 0.9);
  return col;
}

// =========================================================================
// 11..14: KINETIC AUDIO FX & LIVE VIDEO
// =========================================================================

// 11: Lissajous Laser (Phosphor Vector Oscilloscope + Club Laser Beams)
vec3 renderOscilloscope(vec2 uv, float t, float kick, float build, float drop) {
  vec3 col = vec3(0.01, 0.022, 0.018);

  // Subtle oscilloscope graticule
  vec2 g = abs(fract(uv * 5.0 - 0.5) - 0.5);
  float grid = smoothstep(0.025, 0.0, min(g.x, g.y)) * 0.12;
  col += vec3(0.12, 0.55, 0.38) * grid;

  // Volumetric club laser fan sweeping from top truss
  vec2 topSrc = vec2(0.0, 0.78);
  vec2 dTop = uv - topSrc;
  float fanAng = atan(dTop.x, -dTop.y);
  float beams = pow(max(0.0, cos(fanAng * (7.0 + floor(build * 5.0)) + sin(t * 1.1) * 2.2)), 16.0);
  float fogHaze = fbm(uv * 2.6 + vec2(t * 0.25, -t * 0.18));
  vec3 laserCol = mix(vec3(0.18, 0.95, 0.62), vec3(0.98, 0.62, 0.14), 0.5 + 0.5 * sin(t * 0.7 + fanAng));
  col += laserCol * beams * (0.35 + fogHaze * 0.65) * exp(-length(dTop) * 0.65) * (0.45 + kick * 0.7 + drop * 0.8);

  // Parametric Lissajous vector trace (40 sampled phosphor segments)
  float minD = 1e5;
  float fx = 3.0 + floor(u_barPhase * 2.0);
  float fy = 2.0 + step(0.5, u_beatPhase);
  float scale = 0.42 + kick * 0.14 + drop * 0.18;
  for (int i = 0; i < 40; i++) {
    float ph = float(i) / 40.0 * TAU + t * 1.6;
    vec2 pt = vec2(sin(ph * fx + t * 0.9), sin(ph * fy + u_low * 1.8)) * scale;
    minD = min(minD, length(uv - pt));
  }
  float trace = exp(-minD * (32.0 - kick * 10.0));
  float core = exp(-minD * 90.0);
  col += vec3(0.2, 0.98, 0.66) * trace * (0.85 + u_mid * 0.6 + build * 0.6);
  col += vec3(0.96, 1.0, 0.92) * core * (0.9 + drop * 0.9);
  return col;
}

// 12: Molten Cells (Animated Glowing Voronoi Magma Cracks)
vec3 renderVoronoi(vec2 uv, float t, float kick, float build, float drop) {
  vec2 p = uv * (3.6 - build * 0.75) + vec2(t * 0.18, cos(t * 0.14) * 0.35);
  vec2 n = floor(p);
  vec2 f = fract(p);

  float d1 = 8.0;
  float d2 = 8.0;
  vec2 bestId = vec2(0.0);

  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 o = hash22(n + g);
      o = 0.5 + 0.42 * sin(t * (0.9 + o * 0.6) + TAU * o + kick * 0.35);
      vec2 r = g + o - f;
      float d = dot(r, r);
      if (d < d1) {
        d2 = d1;
        d1 = d;
        bestId = n + g;
      } else if (d < d2) {
        d2 = d;
      }
    }
  }

  float edgeDist = sqrt(d2) - sqrt(d1);
  float crack = exp(-edgeDist * (14.0 - kick * 5.0 - drop * 6.0));
  float cellShade = hash21(bestId);

  vec3 basalt = vec3(0.03, 0.035, 0.045) + vec3(0.06, 0.04, 0.03) * cellShade;
  vec3 magma = mix(vec3(0.96, 0.24, 0.08), vec3(1.0, 0.84, 0.28), smoothstep(0.15, 0.85, crack));
  vec3 col = basalt + magma * crack * (0.95 + kick * 0.85 + build * 0.75 + drop * 0.9);
  col += vec3(1.0, 0.97, 0.86) * pow(crack, 4.0) * (0.5 + u_high * 0.8 + drop * 1.0);
  return col;
}

// 13: Analog Tape (Synthwave Horizon Sun + VHS Tracking & RGB Drift)
vec3 renderVhsGlitch(vec2 uv, float t, float kick, float build, float drop) {
  // VHS horizontal tracking jitter band
  float trackY = fract(t * 0.22) * 2.0 - 1.0;
  float trackBand = exp(-abs(uv.y - trackY) * 22.0);
  float jitter = (noise(vec2(uv.y * 42.0, t * 24.0)) - 0.5) * (0.015 + trackBand * 0.09 + drop * 0.08);
  vec2 p = vec2(uv.x + jitter, uv.y);

  vec3 col = mix(vec3(0.03, 0.035, 0.055), vec3(0.24, 0.08, 0.09), smoothstep(-0.1, 0.55, -abs(p.y - 0.05)));

  // Sliced retro horizon sun
  vec2 sunP = p - vec2(0.0, 0.14);
  float sunD = length(sunP);
  float sunMask = smoothstep(0.32 + kick * 0.03, 0.30 + kick * 0.03, sunD);
  float slice = step(0.18 + max(0.0, -sunP.y * 1.4), fract(sunP.y * 18.0 - t * 0.8));
  vec3 sunCol = mix(vec3(0.98, 0.24, 0.32), vec3(1.0, 0.84, 0.22), smoothstep(-0.28, 0.28, sunP.y));
  col = mix(col, sunCol, sunMask * slice);
  col += vec3(0.98, 0.45, 0.22) * exp(-sunD * 3.8) * (0.35 + kick * 0.45 + build * 0.55);

  // Perspective neon-teal floor highway below horizon
  if (p.y < -0.02) {
    float z = 0.24 / (-p.y + 0.02);
    float gx = abs(fract(p.x * z * 0.85) - 0.5);
    float gz = abs(fract(z * 0.65 - t * (1.8 + build * 1.5)) - 0.5);
    float line = smoothstep(0.06, 0.008, min(gx, gz));
    float horizonFade = smoothstep(-0.02, -0.35, p.y);
    col = mix(vec3(0.02, 0.025, 0.04), col, 0.25);
    col += vec3(0.18, 0.88, 0.86) * line * horizonFade * (0.65 + kick * 0.65 + drop * 0.7);
  }

  // Tape snow + scanlines
  float snow = hash21(vec2(floor(p.x * 260.0), floor(p.y * 180.0)) + fract(t) * 60.0);
  col += vec3(snow) * (0.04 + trackBand * 0.22 + u_high * 0.08);
  col *= 0.88 + 0.12 * sin(v_uv.y * u_res.y * 1.8);
  return col;
}

// 14: Live Video FX (Webcam / Screen / Video Loop + Audio-Reactive Shader Pipeline)
vec3 sampleReactiveVideo(vec2 uv, float t, float kick, float build, float drop) {
  // Audio-pulsed scale + subtle horizontal drift on buildups
  vec2 vUv = videoCoverUv(uv * (1.0 - kick * 0.06 - drop * 0.1));
  float split = 0.004 + kick * 0.012 + build * 0.015 + drop * 0.024;

  float r = texture(u_videoTex, clamp(vUv + vec2(split, 0.0), 0.002, 0.998)).r;
  float g = texture(u_videoTex, vUv).g;
  float b = texture(u_videoTex, clamp(vUv - vec2(split, 0.0), 0.002, 0.998)).b;
  vec3 vid = vec3(r, g, b);

  // Fast 4-tap edge detector for audio-synced neon outline glow on silhouettes
  vec2 texel = vec2(2.2) / max(vec2(64.0), u_videoRes);
  vec3 l = texture(u_videoTex, clamp(vUv - vec2(texel.x, 0.0), 0.002, 0.998)).rgb;
  vec3 ri = texture(u_videoTex, clamp(vUv + vec2(texel.x, 0.0), 0.002, 0.998)).rgb;
  vec3 u = texture(u_videoTex, clamp(vUv + vec2(0.0, texel.y), 0.002, 0.998)).rgb;
  vec3 d = texture(u_videoTex, clamp(vUv - vec2(0.0, texel.y), 0.002, 0.998)).rgb;
  float edge = length(ri - l) + length(u - d);

  vec3 edgeTint = mix(vec3(0.18, 0.92, 0.84), vec3(0.98, 0.56, 0.14), 0.5 + 0.5 * sin(t * 0.8 + u_barPhase * TAU));
  vid = mix(vid, vid * 1.18 + edgeTint * edge * (0.45 + u_high * 0.9 + drop * 0.9), 0.55 + build * 0.35);
  return vid;
}

vec3 renderLiveVideo(vec2 uv, float t, float kick, float build, float drop) {
  if (u_hasVideo > 0.5) {
    return sampleReactiveVideo(uv, t, kick, build, drop);
  }
  // Sleek reactive SMPTE/broadcast standby test signal when no video source is enabled yet
  vec2 p = uv;
  float barIdx = floor((v_uv.x) * 7.0);
  vec3 barCol = 0.45 + 0.45 * cos(TAU * (vec3(0.02, 0.18, 0.38) + barIdx * 0.13 + t * 0.05));
  float wave = exp(-abs(p.y - sin(p.x * 7.0 + t * 4.0) * (0.12 + kick * 0.22)) * 24.0);
  float ring = exp(-abs(length(p) - (0.28 + kick * 0.08)) * 32.0);
  vec3 col = barCol * (0.18 + 0.08 * sin(v_uv.y * 120.0 - t * 6.0));
  col += vec3(0.2, 0.94, 0.84) * wave * (0.85 + drop);
  col += vec3(0.98, 0.62, 0.16) * ring * (0.9 + build);
  return col;
}

vec3 sampleMood(int moodId, vec2 uv, float t, float kick, float build, float drop) {
  if (moodId == 0) return renderSolaris(uv, t, kick, build, drop);
  if (moodId == 1) return renderAbyssal(uv, t, kick, build, drop);
  if (moodId == 2) return renderMonolith(uv, t, kick, build, drop);
  if (moodId == 3) return renderKaleido(uv, t, kick, build, drop);
  if (moodId == 4) return renderEmber(uv, t, kick, build, drop);
  if (moodId == 5) return renderMetaballs(uv, t, kick, build, drop);
  if (moodId == 6) return renderVoxelCity(uv, t, kick, build, drop);
  if (moodId == 7) return renderPlasma90s(uv, t, kick, build, drop);
  if (moodId == 8) return renderRotozoom(uv, t, kick, build, drop);
  if (moodId == 9) return renderStarwarp(uv, t, kick, build, drop);
  if (moodId == 10) return renderMandelbulb(uv, t, kick, build, drop);
  if (moodId == 11) return renderOscilloscope(uv, t, kick, build, drop);
  if (moodId == 12) return renderVoronoi(uv, t, kick, build, drop);
  if (moodId == 13) return renderVhsGlitch(uv, t, kick, build, drop);
  return renderLiveVideo(uv, t, kick, build, drop);
}

void main() {
  vec2 fragCoord = v_uv * u_res;
  vec2 uv = (fragCoord - 0.5 * u_res) / min(u_res.x, u_res.y);

  // Beat-locked crisp kick envelope
  float beatPulse = exp(-u_beatPhase * 5.2);
  float kick = clamp((u_low * 0.72 + beatPulse * 0.48) * u_reactivity, 0.0, 1.4);
  float build = u_buildup * u_reactivity;
  float drop = u_dropImpact * u_reactivity;

  // Live CRT barrel curvature FX
  if (u_fxCrt > 0.01) {
    float r2 = dot(uv, uv);
    uv *= 1.0 + u_fxCrt * 0.28 * r2;
  }

  // Anticipatory lookahead scale lean + Warp FX + Drop shockwave
  float aheadZoom = 1.0 - (u_energyAhead - u_energy) * 0.14 * u_reactivity - build * 0.12 - u_fxWarp * 0.3;
  vec2 p = uv * aheadZoom;

  if (drop > 0.01) {
    float r = length(p);
    float ringPos = (1.0 - drop) * 1.4;
    float wave = exp(-abs(r - ringPos) * 12.0) * drop * 0.06;
    p -= normalize(p + 0.0001) * wave;
  }

  // Live Mosaic Pixelate FX pad
  if (u_fxPixel > 0.01) {
    float cells = mix(180.0, 26.0, u_fxPixel);
    p = floor(p * cells) / cells;
  }

  // Live Mirror FX pad
  if (u_fxMirror > 0.01) {
    p = mix(p, vec2(abs(p.x), p.y), u_fxMirror);
  }

  // Live 8-fold Kaleidoscope FX pad (works over ANY world, including Live Video!)
  if (u_fxKaleido > 0.01) {
    float sector = TAU / 8.0;
    float ang = abs(mod(atan(p.y, p.x) + sector * 0.5 + u_flowTime * 0.25, sector) - sector * 0.5);
    vec2 kp = vec2(cos(ang), sin(ang)) * length(p);
    p = mix(p, kp, u_fxKaleido);
  }

  // Live Glitch Slice FX pad
  float glitchShift = 0.0;
  if (u_fxGlitch > 0.01) {
    float sliceId = floor(p.y * 18.0 + floor(u_time * 18.0));
    float rnd = hash21(vec2(sliceId, floor(u_time * 16.0)));
    glitchShift = (rnd - 0.5) * 0.24 * u_fxGlitch * step(0.45, rnd);
    p.x += glitchShift;
  }

  vec3 colA = sampleMood(u_moodA, p, u_flowTime, kick, build, drop);
  vec3 col = colA;

  if (u_moodMix > 0.002 && u_moodA != u_moodB) {
    vec3 colB = sampleMood(u_moodB, p, u_flowTime, kick, build, drop);
    col = mix(colA, colB, smoothstep(0.0, 1.0, u_moodMix));
  }

  // Optional Live Video Overlay Blend over ANY other shader world
  if (u_hasVideo > 0.5 && u_videoBlend > 0.01 && u_moodA != 14) {
    vec3 vid = sampleReactiveVideo(p, u_flowTime, kick, build, drop);
    // Screen + smooth alpha mix so live video fuses cleanly with shaders
    vec3 screened = 1.0 - (1.0 - col) * (1.0 - vid);
    col = mix(col, mix(screened, vid, 0.45), u_videoBlend);
  }

  // Chromatic RGB split on drops / warp / glitch
  float disp = (0.002 + build * 0.008 + drop * 0.016 + u_fxWarp * 0.015 + u_fxGlitch * 0.022) * u_intensity;
  if (disp > 0.005) {
    vec2 dir = normalize(p + 0.0001) * disp;
    vec3 colR = sampleMood(u_moodA, p + dir, u_flowTime, kick, build, drop);
    vec3 colBCh = sampleMood(u_moodA, p - dir, u_flowTime, kick, build, drop);
    col = mix(col, vec3(colR.r, col.g, colBCh.b), clamp(disp * 26.0, 0.0, 0.6));
  }

  // Intensity & Flash bloom
  col *= (0.74 + 0.52 * u_intensity);
  col += vec3(1.0, 0.94, 0.86) * (drop * 0.24 + u_fxFlash * 0.72);

  // Live Beat Strobe FX pad
  if (u_fxStrobe > 0.01) {
    float strobeGate = step(0.5, fract(u_beatPhase * 4.0 + u_time * 6.0));
    col = mix(col, mix(col * 0.12, col * 1.85 + vec3(0.28), strobeGate), u_fxStrobe);
  }

  // Live Solarize FX pad
  if (u_fxSolarize > 0.01) {
    col = mix(col, abs(1.0 - col * 1.65), u_fxSolarize);
  }

  // Live CRT phosphor scanlines + mask
  if (u_fxCrt > 0.01) {
    float scan = 0.68 + 0.32 * sin(fragCoord.y * 1.9);
    float grille = 0.9 + 0.1 * sin(fragCoord.x * 2.2);
    col *= mix(1.0, scan * grille, u_fxCrt);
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
    this.videoTexture = null;
    this.videoFeed = null;

    this.flowTime = 0;
    this.lastMs = performance.now();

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
      intensity: 0.88,
      speed: 1.0,
      reactivity: 0.92,
      videoBlend: 0.0,
      fxFlash: 0,
      fxWarp: 0,
      fxMirror: 0,
      fxSolarize: 0,
      fxFreeze: 0,
      fxGlitch: 0,
      fxPixel: 0,
      fxKaleido: 0,
      fxCrt: 0,
      fxStrobe: 0,
    };

    if (this.gl) {
      this.initGL();
    } else {
      this.fallbackCtx = canvas.getContext('2d');
    }
    this.resize();
  }

  setVideoFeed(liveVideoFeed) {
    this.videoFeed = liveVideoFeed;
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

    // Create dummy 1x1 texture for u_videoTex so sampler is always valid
    const tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      1,
      1,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      new Uint8Array([0, 0, 0, 255])
    );
    this.videoTexture = tex;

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
      'u_fxGlitch',
      'u_fxPixel',
      'u_fxKaleido',
      'u_fxCrt',
      'u_fxStrobe',
      'u_videoTex',
      'u_hasVideo',
      'u_videoBlend',
      'u_videoRes',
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
    if (controls.videoBlend !== undefined) s.videoBlend += (controls.videoBlend - s.videoBlend) * 0.24;

    s.fxFlash += ((controls.fxFlash ? 1 : 0) - s.fxFlash) * 0.35;
    s.fxWarp += ((controls.fxWarp ? 1 : 0) - s.fxWarp) * 0.22;
    s.fxMirror += ((controls.fxMirror ? 1 : 0) - s.fxMirror) * 0.22;
    s.fxSolarize += ((controls.fxSolarize ? 1 : 0) - s.fxSolarize) * 0.24;
    s.fxFreeze = controls.fxFreeze ? 1 : 0;
    s.fxGlitch += ((controls.fxGlitch ? 1 : 0) - s.fxGlitch) * 0.32;
    s.fxPixel += ((controls.fxPixel ? 1 : 0) - s.fxPixel) * 0.26;
    s.fxKaleido += ((controls.fxKaleido ? 1 : 0) - s.fxKaleido) * 0.24;
    s.fxCrt += ((controls.fxCrt ? 1 : 0) - s.fxCrt) * 0.24;
    s.fxStrobe += ((controls.fxStrobe ? 1 : 0) - s.fxStrobe) * 0.4;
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

    // Upload live video frame if active
    let hasVideo = 0.0;
    let vidW = 1280;
    let vidH = 720;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.videoTexture);
    if (this.videoFeed && this.videoFeed.active && this.videoFeed.frameSource) {
      try {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.videoFeed.frameSource);
        hasVideo = 1.0;
        vidW = this.videoFeed.width || 1280;
        vidH = this.videoFeed.height || 720;
      } catch {
        hasVideo = 0.0;
      }
    }

    gl.uniform1i(this.uniforms.u_videoTex, 0);
    gl.uniform1f(this.uniforms.u_hasVideo, hasVideo);
    gl.uniform1f(this.uniforms.u_videoBlend, s.videoBlend);
    gl.uniform2f(this.uniforms.u_videoRes, vidW, vidH);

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
    gl.uniform1f(this.uniforms.u_fxGlitch, s.fxGlitch);
    gl.uniform1f(this.uniforms.u_fxPixel, s.fxPixel);
    gl.uniform1f(this.uniforms.u_fxKaleido, s.fxKaleido);
    gl.uniform1f(this.uniforms.u_fxCrt, s.fxCrt);
    gl.uniform1f(this.uniforms.u_fxStrobe, s.fxStrobe);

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
