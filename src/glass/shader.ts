export const vertex = `#version 300 es
void main() {
  // One triangle that covers the viewport.
  vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  gl_Position = vec4(p, 0.0, 1.0);
}`

/** Runs of cells, one an instance: first column and row, then one past the last. */
export const runVertex = `#version 300 es
layout(location = 0) in vec4 aRun;
uniform vec2 uRes;
uniform float uPitch;
void main() {
  vec2 p = mix(aRun.xy, aRun.zw, vec2(gl_VertexID & 1, gl_VertexID >> 1)) * uPitch / uRes;
  gl_Position = vec4(p.x * 2.0 - 1.0, 1.0 - p.y * 2.0, 0.0, 1.0);
}`

// The panel, from front to back: a front glass that bends under load and
// may be cracked into shards, a liquid crystal cell whose thickness sets how
// much each primary is rotated, and a grid of RGB emitters. Everything below
// the glass is addressed by physical LCD cell. Textures are stored top row
// first, so v runs down the screen.
const panel = (calm: string) => `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uFrame, uMembrane, uFaults, uCracks, uBleed;
uniform vec2 uRes, uFrameSize, uOrigin;
uniform float uPitch, uTick, uMask, uGain, uScar, uCrackOn, uShardScale;
uniform float uFront, uRelease, uWave, uReach;
${calm}
uniform int uLayout, uMode, uStuckCount;
uniform vec4 uStuck[4];
uniform vec3 uStuckColor[4];
uniform vec3 uFringe[12];
out vec4 outColor;

float hash(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}

float box(vec2 f, vec4 r, float aa) {
  vec2 lo = smoothstep(r.xy - aa, r.xy + aa, f);
  vec2 hi = 1.0 - smoothstep(r.zw - aa, r.zw + aa, f);
  return lo.x * lo.y * hi.x * hi.y;
}

// Emitter apertures within one cell. Bit 0 of the layout register selects
// stripes, bit 1 reverses the channel order.
vec3 emitters(vec2 f, float aa) {
  vec3 m;
  if ((uLayout & 1) == 1)
    m = vec3(box(f, vec4(0.03, 0.04, 0.31, 0.96), aa),
             box(f, vec4(0.36, 0.04, 0.64, 0.96), aa),
             box(f, vec4(0.69, 0.04, 0.97, 0.96), aa));
  else
    m = vec3(box(f, vec4(0.03, 0.05, 0.48, 0.48), aa),
             box(f, vec4(0.52, 0.05, 0.97, 0.48), aa),
             box(f, vec4(0.275, 0.53, 0.725, 0.96), aa));
  if ((uLayout & 2) == 2) m = m.bgr;
  return m;
}

// A subpixel whose drive has failed. Above 49 frames of remaining damage it
// is mostly dark. As charge returns it latches at the wrong level.
float fault(float x, float remaining, vec3 key) {
  if (remaining <= 0.0) return x;
  float n = hash(key + vec3(0.0, 0.0, uTick * 7.0));
  if (remaining > 49.0) return (hash(key + 191.0) > 0.73 && n > 0.24) ? 0.34 + n * 0.5 : 0.0;
  if (n > 0.54 + remaining * 0.009) return x;
  return 0.22 + n * 0.68;
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  vec2 uv = p / uRes;

  // Untouched, uncracked glass: everything below comes to nothing but the
  // picture through the emitters, so most frames stop here.
  if (uCalm > 0.5) {
    vec2 cellF = (p + (0.5 - 128.0 / 255.0) * uShardScale) / uPitch;
    vec2 cell = floor(cellF);
    vec3 v = texelFetch(uFrame, ivec2(clamp(cell, vec2(0.0), uFrameSize - 1.0)), 0).rgb;
    vec3 m = emitters(cellF - cell, 0.75 / uPitch);
    outColor = vec4(min(v * mix(vec3(1.0), m * uGain, uMask), vec3(1.0)), 1.0);
    return;
  }

  // Front glass. The slope of the depression refracts the cells beneath it.
  vec2 mem = texture(uMembrane, uv).rg;
  vec2 e = 1.0 / vec2(textureSize(uMembrane, 0));
  float gx = texture(uMembrane, uv + vec2(e.x, 0.0)).r - texture(uMembrane, uv - vec2(e.x, 0.0)).r;
  float gy = texture(uMembrane, uv + vec2(0.0, e.y)).r - texture(uMembrane, uv - vec2(0.0, e.y)).r;
  vec2 slope = vec2(gx, gy);
  float z = mem.r, pool = mem.g;
  vec2 q = p + slope * uPitch * 2.4;

  vec4 ck = uCrackOn > 0.5 ? texture(uCracks, uv) : vec4(0.0, 0.5, 0.5, 1.0);
  bool hole = uCrackOn > 0.5 && ck.g < 0.03 && ck.b < 0.03;
  q += (ck.gb - 128.0 / 255.0) * uShardScale;

  vec2 cellF = q / uPitch;
  vec2 cell = floor(cellF);
  vec2 f = cellF - cell;
  ivec2 ic = ivec2(clamp(cell, vec2(0.0), uFrameSize - 1.0));
  vec3 v = texelFetch(uFrame, ic, 0).rgb;

  // Liquid crystal. Squeezing the cell changes its retardation, and each
  // primary falls out of phase at a different thickness. Light leaks through
  // in thin-film colours around the load while the crushed centre goes dark.
  float squeeze = max(z, 0.0);
  float mottle = hash(vec3(floor(p / (uPitch * 2.0)), 3.0)) - 0.5;
  float disturb = clamp(squeeze * 1.4 + pool * 1.1, 0.0, 1.6);
  // Thin-film order: the hue cycles with cell thickness, like oil on water.
  float phase = squeeze * 0.9 + pool * 0.75 + mottle * 0.12 * pool;
  vec3 film = 0.5 + 0.5 * cos(6.2831 * (phase + vec3(0.0, 0.33, 0.67)));
  // Each primary is rotated by a slightly different amount, so the film
  // separates across the subpixels of one cell instead of tinting it.
  vec3 split = 0.5 + 0.5 * cos(6.2831 * (phase * vec3(0.92, 1.0, 1.1) * 1.6));
  vec3 irid = mix(vec3(0.42), mix(film, split, 0.35), 0.62);
  float leak = smoothstep(0.03, 0.4, disturb) * (1.0 - smoothstep(0.35, 0.9, squeeze));
  float level = max(max(v.r, v.g), v.b);
  v = mix(v, irid * (0.24 + 0.62 * level + 0.1 * pool), leak * 0.68);
  v *= 1.0 - 0.9 * smoothstep(0.38, 0.95, squeeze);
  v *= 1.0 - 0.22 * smoothstep(0.08, 0.7, pool) * (0.8 + mottle);

  if (uScar > 0.5) {
    // A severed cell: most of its subpixels are dead, a few stick on.
    float damage = texelFetch(uFaults, ic, 0).r;
    if (damage > 0.0)
      for (int c = 0; c < 3; c++) {
        float n = hash(vec3(cell, float(c) + 11.0));
        if (n < damage * 0.75) v[c] = 0.0;
        else if (n > 1.0 - damage * 0.12) v[c] = 0.55 + 0.25 * hash(vec3(cell, uTick + float(c)));
      }
  }

  float strength = uMask + (0.72 - uMask) * clamp(disturb * 1.2 + ck.r * 2.0, 0.0, 1.0);

  // Severed row and column drivers.
  vec2 physical = floor(p / uPitch);
  for (int i = 0; i < 4; i++) {
    if (i >= uStuckCount) break;
    vec4 s = uStuck[i];
    float index = s.x < 0.5 ? physical.x : physical.y;
    if (abs(index - s.y) < s.z) {
      v = s.w > 0.5 ? uStuckColor[i] * (0.85 + 0.15 * hash(vec3(physical, uTick))) : v * 0.06;
      strength = max(strength, 0.75);
    }
  }

  float alpha = 1.0;
  if (uMode == 1) {
    // Ink runs along the cracks, then the cell empties and goes clear.
    float arrival = texture(uBleed, uv).r;
    float gap = arrival - uFront;
    if (gap < -0.044) v = vec3(0.008, 0.02, 0.035);
    else if (gap <= 0.029) {
      float t = clamp((gap + 0.044) / 0.073, 0.0, 1.0);
      v = mix(v, uFringe[int(t * 11.99)], clamp((1.0 - t) * 2.4, 0.0, 1.0));
    }
    alpha = 1.0 - clamp((uRelease - arrival) * 14.0, 0.0, 1.0);
    strength = max(strength, 0.5);
  } else if (uMode == 3) {
    // The undamaged perimeter grows back toward the puncture.
    float dist = length((cell + 0.5) * uPitch - uOrigin * uRes) / uReach;
    float lag = (uWave * 1.42 - dist) * 320.0;
    if (lag > 125.0) alpha = 0.0;
    else if (lag > 0.0) {
      v = vec3(fault(v.r, lag - 70.0 * hash(vec3(cell, 5.0)), vec3(cell, 0.0)),
               fault(v.g, lag - 70.0 * hash(vec3(cell, 6.0)), vec3(cell, 1.0)),
               fault(v.b, lag - 70.0 * hash(vec3(cell, 7.0)), vec3(cell, 2.0)));
      strength = 1.0;
    }
  }
  if (hole) alpha = 0.0;

  vec3 m = emitters(f, 0.75 / uPitch);
  vec3 color = v * mix(vec3(1.0), m * uGain, strength);

  // The bent glass catches a highlight on its slopes.
  vec3 normal = normalize(vec3(-slope * 9.0, 1.0));
  float spec = pow(max(0.0, dot(normal, normalize(vec3(-0.45, -0.62, 0.64)))), 30.0);
  color += spec * vec3(0.55, 0.7, 0.75) * 0.22 * smoothstep(0.0, 0.03, length(slope));

  // Crack edges scatter light and shadow the cells under them.
  color *= 1.0 - 0.6 * clamp(ck.r * 3.0, 0.0, 1.0);
  color += smoothstep(0.55, 1.0, ck.r) * vec3(0.5, 0.64, 0.7) * 0.55;

  color = min(color, vec3(1.0));
  outColor = vec4(color * alpha, alpha);
}`

export const fragment = panel('uniform float uCalm;')
// Calm glass alone, for software renderers, which pay for both sides of a branch.
export const calmFragment = panel('const float uCalm = 1.0;')
