// WebGL2 picture of the grains as continuous rock.
//
// Pass 1 splats every grain into a half-resolution field: how much of each rock
// type is near a pixel, its position within its own layers, its velocity.
// Pass 2 turns the velocity field into shear: where rock slides past rock, a
// fault is active. Pass 3 colours the rock: beds follow the layers the grains
// started in, so folds, offsets and the overturned limestone can be read.
//
// Without WebGL2 the caller falls back to drawing disks (scene.js).

import { DEAD, Q } from './track.js';
import { GEO } from './physics.js';

const F1 = (v) => (Number.isInteger(v) ? v + '.' : String(v));

const VS = `#version 300 es
precision highp float;
in vec2 p0; in vec2 p1; in vec2 st; in float q;
uniform vec4 V; uniform vec2 S; uniform float f, dT, r0;
flat out int m; flat out float s; flat out vec2 v; flat out float rnd, k;
void main(){
  bool d0 = p0.x < -32000., d1 = p1.x < -32000.;
  k = d0 && d1 ? 0. : d0 ? f : d1 ? 1. - f : 1.;
  vec2 a = p0 / ${Q}., b = p1 / ${Q}., p = d0 ? b : d1 ? a : mix(a, b, f);
  v = d0 || d1 ? vec2(0) : (b - a) / dT;
  m = int(st.x + .5); s = q / 64.;
  rnd = fract(sin(float(gl_VertexID) * 12.9898) * 43758.5453);
  float R = st.y / 64. > 1.04 * r0 ? 2.9 * r0 : 1.95 * r0;
  gl_Position = k <= 0. ? vec4(3., 3., 0., 1.) : vec4((p.x - V.x) * V.z - 1., 1. - (V.y - p.y) * V.w, 0., 1.);
  gl_PointSize = 2. * R * S.x;
}`;
const FS = `#version 300 es
precision highp float;
flat in int m; flat in float s; flat in vec2 v; flat in float rnd, k;
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; layout(location=2) out vec4 o2; layout(location=3) out vec4 o3;
void main(){
  vec2 d = gl_PointCoord * 2. - 1.; float r2 = dot(d, d); if (r2 > 1.) discard;
  float w = (1. - r2) * (1. - r2) * k;
  bool sed = m == 0 || m == 2 || m == 6 || m == 7;
  o0 = w * vec4(sed ? 1. : 0., m == 1 ? 1.3 : 0., m == 5 ? 1. : 0., m == 4 ? 1. : 0.);
  o1 = w * vec4(m == 3 ? 1. : 0., m == 7 ? 1. : 0., m == 6 ? 1. : 0., 1.);
  o2 = w * vec4(sed && m != 7 && m != 6 ? s : 0., v, m == 2 ? 1. : 0.);
  o3 = w * vec4(m == 5 ? s : 0., rnd, m == 7 ? s : 0., 0.);
}`;
const QV = `#version 300 es
in vec2 p; out vec2 u; void main(){ u = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }`;
const SH = `#version 300 es
precision highp float;
in vec2 u; uniform sampler2D t1, t2; uniform vec2 h; uniform vec4 V; uniform float sm; out vec4 o;
// The plate and the volcano count as rock moving at plate speed, so the slip
// along their surface (the plate-boundary fault) shows like any other fault.
vec3 g(vec2 q){
  float w = texture(t1, q).a; vec2 v = texture(t2, q).yz;
  float x = V.x + q.x * 2. / V.z, y = V.y - (1. - q.y) * 2. / V.w;
  float z = (${F1(GEO.XT)} - x) / ${F1(GEO.LB)}, T = ${Math.tan(GEO.DIP * Math.PI / 180).toFixed(5)}, sl = T / (1. + exp(-z)), yp = -T * ${F1(GEO.LB)} * log(1. + exp(min(z, 40.)));
  float t = clamp((${F1(GEO.SM.a)} - abs(x - sm)) / ${F1(GEO.SM.a - GEO.SM.c)}, 0., 1.); yp += ${F1(GEO.SM.h)} * t * t * (3. - 2. * t);
  float b = 1.3 * smoothstep(.7, -.7, y - yp);
  return vec3((v + b * vec2(-1., -sl)) / max(w + b, 1e-3), w + b);
}
void main(){
  vec3 l = g(u - vec2(h.x, 0.)), r = g(u + vec2(h.x, 0.)), d = g(u - vec2(0., h.y)), t = g(u + vec2(0., h.y));
  float ok = smoothstep(.25, .6, min(min(l.z, r.z), min(d.z, t.z)));
  vec2 dx = (r.xy - l.xy) * .5, dy = (t.xy - d.xy) * .5;
  o = vec4(length(vec2(dx.x - dy.y, dy.x + dx.y)) * ok, 0., 0., 1.);
}`;
const CO = `#version 300 es
precision highp float;
in vec2 u; uniform sampler2D t0, t1, t2, t3, ts; uniform vec4 V; uniform float fault, ref; out vec4 o;
float beds(float s, float per, out float line){
  float b = s / per, w = clamp(fwidth(b), .02, .5), t = abs(fract(b) - .5) * 2.;
  line = 1. - smoothstep(0., .10 + w * 1.5, 1. - t);
  line *= 1. - smoothstep(.25, .6, w);
  return mix(smoothstep(.5 - w - .08, .5 + w + .08, t), .5, smoothstep(.3, .9, w));
}
void main(){
  vec4 a = texture(t0, u), b = texture(t1, u); float W = b.a; if (W < .15) discard;
  vec4 c = texture(t2, u), e = texture(t3, u);
  float alpha = smoothstep(.36 * ref, .5 * ref, W); if (alpha <= 0.) discard;
  float y = V.y - (1. - u.y) * 2. / V.w;
  float rnd = e.y / W - .5, ln, m1 = max(max(a.x, a.y), max(max(a.z, a.w), b.x));
  vec3 col;
  if (a.x >= m1) {                                   // sand and mud
    float s = c.x / max(a.x - b.y - b.z, .02), old = smoothstep(.35, .65, c.w / max(a.x, .02));
    float t = beds(s, 6.35, ln);
    vec3 young = mix(vec3(.79,.62,.42), vec3(.925,.815,.62), t), wed = mix(vec3(.62,.45,.29), vec3(.80,.635,.42), t);
    col = mix(young, wed, old); col *= 1. - .16 * ln;
    float bas = smoothstep(.4, .6, b.y / max(a.x, .02)), l2, t2 = beds(e.z / max(b.y, .02), 5., l2);
    col = mix(col, mix(vec3(.62,.63,.50), vec3(.73,.73,.60), t2) * (1. - .15 * l2), bas);
    col = mix(col, vec3(.40,.30,.23), .75 * smoothstep(.42, .62, b.z / max(a.x, .02)));
  } else if (a.y >= m1) col = vec3(.91,.565,.185);   // chert
  else if (a.z >= m1) {                              // limestone: old at the base, young at the top
    float s = e.x / max(a.z, .02), t = beds(s + .6, 2.3, ln);
    col = mix(vec3(.43,.62,.83), vec3(.96,.985,1.), smoothstep(1.5, 9.5, s)); col *= 1. - .20 * ln; col += .02 * t;
  } else if (a.w >= m1) col = vec3(.275,.60,.32);    // basalt
  else {                                             // continent
    col = mix(vec3(.40,.29,.20), vec3(.80,.62,.39), smoothstep(-45., 33., y));
    float l3; float t3 = beds(y + 3. * sin(u.x * 9.) + rnd * 6., 13., l3); col *= .96 + .07 * t3;
  }
  col *= 1. + rnd * (b.x >= m1 ? .14 : .26);
  float m2 = 0.; // the runner-up, for outlines between rock types
  float v5[5]; v5[0] = a.x; v5[1] = a.y; v5[2] = a.z; v5[3] = a.w; v5[4] = b.x;
  for (int i = 0; i < 5; i++) if (v5[i] < m1) m2 = max(m2, v5[i]);
  float edge = 1. - smoothstep(0., .22, (m1 - m2) / W);
  col *= 1. - .38 * edge;
  float rim = 1. - smoothstep(.5 * ref, .85 * ref, W); col = mix(col, col * 1.12 + .03, rim);
  float sh = texture(ts, u).r;
  float fl = smoothstep(.13, .36, sh) * fault; col = mix(col, vec3(1., .965, .86), .80 * fl);
  o = vec4(col * alpha, alpha);
}`;

export function createRocks() {
  const cv = document.createElement('canvas');
  let gl = null;
  try { gl = cv.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, preserveDrawingBuffer: false, powerPreference: 'high-performance' }); } catch (e) { /* none */ }
  if (!gl) return null;
  if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) return null;

  const R = { canvas: cv, lost: false };
  let P, B, fbo, shFbo, tex, shTex, fw = 0, fh = 0, cap = 0, last = {};
  const prog = (v, f, attrs) => {
    const p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); }
    attrs.forEach((a, i) => gl.bindAttribLocation(p, i, a)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
    const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0;
    for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name] = gl.getUniformLocation(p, a.name); }
    return { p, u };
  };
  function init() {
    P = { splat: prog(VS, FS, ['p0', 'p1', 'st', 'q']), shear: prog(QV, SH, ['p']), comp: prog(QV, CO, ['p']) };
    B = { p0: gl.createBuffer(), p1: gl.createBuffer(), st: gl.createBuffer(), q: gl.createBuffer(), quad: gl.createBuffer() };
    gl.bindBuffer(gl.ARRAY_BUFFER, B.quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    fbo = shFbo = null; fw = fh = 0; cap = 0; last = {};
  }
  try { init(); } catch (e) { console.warn('rocks: ' + e.message); return null; }
  cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); R.lost = true; });
  cv.addEventListener('webglcontextrestored', () => { gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'); try { init(); R.lost = false; } catch (e) { /* stay on the fallback */ } });

  function targets(w, h) {
    if (w === fw && h === fh) return; fw = w; fh = h;
    if (tex) tex.forEach((t) => gl.deleteTexture(t)); if (shTex) gl.deleteTexture(shTex); if (fbo) gl.deleteFramebuffer(fbo); if (shFbo) gl.deleteFramebuffer(shFbo);
    const mk = () => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, w, h);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; };
    tex = [mk(), mk(), mk(), mk()]; shTex = mk();
    fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    tex.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0));
    gl.drawBuffers([0, 1, 2, 3].map((i) => gl.COLOR_ATTACHMENT0 + i));
    R.ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    shFbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, shFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, shTex, 0);
  }

  let scratch = new Int16Array(0);
  function upload(buf, pos) {
    if (scratch.length !== cap * 2) scratch = new Int16Array(cap * 2);
    scratch.fill(DEAD); scratch.set(pos.length > scratch.length ? pos.subarray(0, scratch.length) : pos);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, scratch, gl.DYNAMIC_DRAW);
  }

  /**
   * Draw a moment of a track. view: {s (px per unit), x0 (unit at the left edge),
   * y0 (unit at the top edge)}, size in CSS px, d = device pixels per CSS px.
   */
  R.draw = (track, A, B2, f, view, W, H, d, fault, smX) => {
    if (R.lost || gl.isContextLost()) return false;
    const w = Math.max(1, Math.round(W * d)), h = Math.max(1, Math.round(H * d));
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    const fs = Math.min(1, 3.2 / view.s), tw = Math.max(1, Math.round(W * fs)), th = Math.max(1, Math.round(H * fs));   // about 3 field px per unit
    targets(tw, th); if (!R.ok) return false;
    if (last.track !== track || last.version !== track.version) {
      cap = track.n; const st = new Uint8Array(cap * 2); for (let i = 0; i < cap; i++) { st[2 * i] = track.mat[i]; st[2 * i + 1] = track.rad[i]; }
      gl.bindBuffer(gl.ARRAY_BUFFER, B.st); gl.bufferData(gl.ARRAY_BUFFER, st, gl.STATIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, B.q); gl.bufferData(gl.ARRAY_BUFFER, track.strat, gl.STATIC_DRAW);
      last = { track, version: track.version };
    }
    if (last.a !== A) { upload(B.p0, A.pos); last.a = A; }
    if (last.b !== B2) { upload(B.p1, B2.pos); last.b = B2; }
    const V = [view.x0, view.y0, 2 * view.s / W, 2 * view.s / H];

    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.viewport(0, 0, tw, th); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(P.splat.p); const u = P.splat.u;
    gl.uniform4fv(u.V, V); gl.uniform2f(u.S, view.s * fs, 0); gl.uniform1f(u.f, f); gl.uniform1f(u.dT, Math.max(0.5, B2.T - A.T)); gl.uniform1f(u.r0, track.r0);
    [[B.p0, 2, gl.SHORT], [B.p1, 2, gl.SHORT], [B.st, 2, gl.UNSIGNED_BYTE], [B.q, 1, gl.SHORT]].forEach(([b, n, t], i) => { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, t, false, 0, 0); });
    gl.drawArrays(gl.POINTS, 0, cap);
    gl.disable(gl.BLEND); for (let i = 1; i < 4; i++) gl.disableVertexAttribArray(i);

    gl.bindBuffer(gl.ARRAY_BUFFER, B.quad); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const bind = (i, t) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); };
    gl.bindFramebuffer(gl.FRAMEBUFFER, shFbo); gl.useProgram(P.shear.p);
    bind(0, tex[1]); bind(1, tex[2]); gl.uniform1i(P.shear.u.t1, 0); gl.uniform1i(P.shear.u.t2, 1); gl.uniform4fv(P.shear.u.V, V); gl.uniform1f(P.shear.u.sm, smX);
    gl.uniform2f(P.shear.u.h, view.s * fs / tw, view.s * fs / th); gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(P.comp.p); const c = P.comp.u;
    [...tex, shTex].forEach((t, i) => bind(i, t)); ['t0', 't1', 't2', 't3', 'ts'].forEach((n, i) => gl.uniform1i(c[n], i));
    gl.uniform4fv(c.V, V); gl.uniform1f(c.fault, fault); gl.uniform1f(c.ref, 1.25);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return true;
  };
  return R;
}
