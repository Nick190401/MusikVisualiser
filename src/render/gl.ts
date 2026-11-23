// WebGL 2 stage for full-frame filters and procedural backgrounds. The 2D pipeline stays
// the source of truth: frames are uploaded as a texture, processed, and drawn back into
// the 2D canvas, so preview, export and fades are unchanged. Shader sources are constants.

const VERTEX = `#version 300 es
in vec2 a_position;
out vec2 v_uv;
void main() {
  v_uv = a_position * 0.5 + 0.5;
  gl_Position = vec4(a_position, 0.0, 1.0);
}`;

const POST = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 outColor;
uniform sampler2D u_image;
uniform vec2 u_size;
uniform float u_unit;
uniform float u_time;
uniform float u_bass;
uniform float u_saturation;
uniform float u_contrast;
uniform float u_brightness;
uniform float u_hue;
uniform float u_grain;
uniform float u_scanlines;
uniform float u_curvature;
uniform float u_chroma;
uniform float u_ripple;
uniform float u_zoom;
uniform float u_glitch;
uniform float u_pixel;
uniform float u_levels;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

vec3 hueRotate(vec3 c, float a) {
  const vec3 k = vec3(0.57735);
  float ca = cos(a);
  return c * ca + cross(k, c) * sin(a) + k * dot(k, c) * (1.0 - ca);
}

vec3 sampleSplit(vec2 uv, vec2 dir, float split) {
  return vec3(texture(u_image, uv + dir * split).r, texture(u_image, uv).g, texture(u_image, uv - dir * split).b);
}

void main() {
  vec2 uv = v_uv;
  if (u_curvature > 0.0) {
    vec2 c = uv * 2.0 - 1.0;
    c *= 1.0 + u_curvature * 0.12 * dot(c, c);
    uv = c * 0.5 + 0.5;
    if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) {
      outColor = vec4(0.0, 0.0, 0.0, 1.0);
      return;
    }
  }
  if (u_ripple > 0.0) {
    vec2 d = uv - 0.5;
    d.x *= u_size.x / u_size.y;
    float r = max(length(d), 1e-4);
    vec2 push = (d / r) * sin(r * 38.0 - u_time * 5.0) * 0.008 * u_ripple * (0.25 + u_bass);
    push.x *= u_size.y / u_size.x;
    uv += push;
  }
  if (u_glitch > 0.0) {
    float band = floor(uv.y * 28.0);
    float slice = floor(u_time * 24.0);
    if (hash(vec2(band, slice)) < 0.35 * u_glitch) uv.x += (hash(vec2(slice, band)) - 0.5) * 0.12 * u_glitch;
  }
  if (u_pixel > 1.0) {
    vec2 cell = u_pixel / u_size;
    uv = (floor(uv / cell) + 0.5) * cell;
  }
  vec2 dir = uv - 0.5;
  float split = u_chroma * 0.008;
  vec3 col;
  if (u_zoom > 0.0) {
    vec3 sum = vec3(0.0);
    for (int i = 0; i < 10; i++) sum += sampleSplit(0.5 + dir * (1.0 - float(i) * 0.012 * u_zoom), dir, split);
    col = sum / 10.0;
  } else {
    col = sampleSplit(uv, dir, split);
  }
  col = (col - 0.5) * u_contrast + 0.5 + u_brightness;
  col = mix(vec3(dot(col, vec3(0.2126, 0.7152, 0.0722))), col, u_saturation);
  if (u_hue != 0.0) col = hueRotate(col, u_hue);
  // u_levels steps from black to white; rounding down keeps dark gradients from banding into discs.
  if (u_levels > 1.0) col = floor(clamp(col, 0.0, 0.9999) * u_levels) / (u_levels - 1.0);
  // Scanlines and grain scale with the frame, so preview and export look alike.
  if (u_scanlines > 0.0) col *= 1.0 - u_scanlines * 0.45 * (0.5 + 0.5 * sin(gl_FragCoord.y * 3.14159 / max(1.0, u_unit * 1.5)));
  if (u_grain > 0.0) col += (hash(floor(gl_FragCoord.xy / max(1.0, u_unit)) + fract(u_time * 7.13) * 431.0) - 0.5) * 0.25 * u_grain;
  outColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

const BACKGROUND = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 outColor;
uniform vec2 u_size;
uniform float u_time;
uniform float u_energy;
uniform float u_detail;
uniform int u_mode;
uniform vec3 u_color1;
uniform vec3 u_color2;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 5; i++) {
    v += a * noise(p);
    p = p * 2.03 + 17.0;
    a *= 0.5;
  }
  return v;
}

void main() {
  vec2 p = (v_uv - 0.5) * vec2(u_size.x / u_size.y, 1.0) * u_detail;
  float t = u_time;
  float f;
  if (u_mode == 0) {
    vec2 q = vec2(fbm(p + t * 0.05), fbm(p + vec2(5.2, 1.3) - t * 0.04));
    f = fbm(p + 2.5 * q + t * 0.03);
    f = smoothstep(0.25, 0.85, f);
  } else if (u_mode == 1) {
    float wave = sin(p.x * 1.6 + t * 0.35 + fbm(p * 0.8 + t * 0.06) * 3.0);
    float band = 1.0 - smoothstep(0.0, 0.45, abs(p.y - wave * 0.25 - 0.1));
    float rays = 0.55 + 0.45 * noise(vec2(p.x * 9.0 + t * 0.3, p.y * 0.6));
    f = band * rays * (0.6 + 0.4 * fbm(p * 3.0 - t * 0.1));
  } else if (u_mode == 2) {
    float v = sin(p.x * 3.0 + t) + sin(p.y * 2.7 - t * 1.1) + sin((p.x + p.y) * 2.1 + t * 0.7) + sin(length(p) * 4.0 - t * 1.3);
    f = 0.5 + 0.5 * sin(v * 1.6);
  } else {
    float a = sin(length(p - vec2(0.6, 0.2)) * 9.0 - t * 1.4);
    float b = sin(length(p + vec2(0.5, 0.3)) * 8.0 - t * 1.1);
    f = 0.5 + 0.25 * (a + b);
  }
  f = clamp(f, 0.0, 1.0);
  vec3 col = (mix(u_color2, u_color1, f) + u_color1 * pow(f, 4.0) * 0.5) * u_energy;
  outColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

export interface PostUniforms {
  /** Pixels per 1/1000 of the shorter side. */
  readonly unit: number;
  readonly time: number;
  readonly bass: number;
  readonly saturation: number;
  readonly contrast: number;
  readonly brightness: number;
  /** Radians. */
  readonly hue: number;
  readonly grain: number;
  readonly scanlines: number;
  readonly curvature: number;
  readonly chroma: number;
  readonly ripple: number;
  readonly zoom: number;
  readonly glitch: number;
  /** Cell size in pixels; 0 = off. */
  readonly pixel: number;
  /** Steps per channel; 0 = off. */
  readonly levels: number;
}

export interface BackgroundUniforms {
  readonly mode: number;
  readonly time: number;
  readonly energy: number;
  readonly detail: number;
  readonly color1: readonly [number, number, number];
  readonly color2: readonly [number, number, number];
}

interface Program {
  readonly program: WebGLProgram;
  readonly uniforms: Map<string, WebGLUniformLocation>;
}

function compile(gl: WebGL2RenderingContext, fragment: string): Program | null {
  const shader = (type: number, source: string) => {
    const s = gl.createShader(type);
    if (!s) return null;
    gl.shaderSource(s, source);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      console.error(gl.getShaderInfoLog(s));
      return null;
    }
    return s;
  };
  const vs = shader(gl.VERTEX_SHADER, VERTEX);
  const fs = shader(gl.FRAGMENT_SHADER, fragment);
  const program = gl.createProgram();
  if (!vs || !fs || !program) return null;
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.bindAttribLocation(program, 0, 'a_position');
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.error(gl.getProgramInfoLog(program));
    return null;
  }
  const uniforms = new Map<string, WebGLUniformLocation>();
  const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) as number;
  for (let i = 0; i < count; i++) {
    const info = gl.getActiveUniform(program, i);
    const location = info ? gl.getUniformLocation(program, info.name) : null;
    if (info && location) uniforms.set(info.name, location);
  }
  return { program, uniforms };
}

let support: boolean | undefined;

/** Whether filters and shader backgrounds can run here (probed once). */
export function webglAvailable(): boolean {
  if (support === undefined) {
    const gl = document.createElement('canvas').getContext('webgl2');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    support = gl !== null;
  }
  return support;
}

/** One WebGL 2 context per renderer, used for both passes. */
export class GlStage {
  readonly canvas = document.createElement('canvas');
  private gl: WebGL2RenderingContext | null = null;
  private post: Program | null = null;
  private background: Program | null = null;
  private texture: WebGLTexture | null = null;
  private lost = false;

  constructor() {
    this.canvas.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      this.lost = true;
    });
    this.canvas.addEventListener('webglcontextrestored', () => {
      this.lost = false;
      this.init();
    });
    this.init();
  }

  get available(): boolean {
    return this.gl !== null && !this.lost && this.post !== null && this.background !== null;
  }

  resize(width: number, height: number): void {
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
  }

  /** Filters `source` into this canvas at full size. */
  applyPost(source: HTMLCanvasElement, u: PostUniforms): boolean {
    const gl = this.gl;
    if (!gl || !this.available || !this.post) return false;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.useProgram(this.post.program);
    const set = (name: string, value: number) => {
      const location = this.post?.uniforms.get(name);
      if (location) gl.uniform1f(location, value);
    };
    const size = this.post.uniforms.get('u_size');
    if (size) gl.uniform2f(size, this.canvas.width, this.canvas.height);
    set('u_unit', u.unit);
    set('u_time', u.time);
    set('u_bass', u.bass);
    set('u_saturation', u.saturation);
    set('u_contrast', u.contrast);
    set('u_brightness', u.brightness);
    set('u_hue', u.hue);
    set('u_grain', u.grain);
    set('u_scanlines', u.scanlines);
    set('u_curvature', u.curvature);
    set('u_chroma', u.chroma);
    set('u_ripple', u.ripple);
    set('u_zoom', u.zoom);
    set('u_glitch', u.glitch);
    set('u_pixel', u.pixel);
    set('u_levels', u.levels);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return true;
  }

  /**
   * Renders a procedural background into the bottom-left `scale` part of this canvas and
   * returns that size in pixels, or null if WebGL is unavailable.
   */
  renderBackground(u: BackgroundUniforms, scale: number): { width: number; height: number } | null {
    const gl = this.gl;
    if (!gl || !this.available || !this.background) return null;
    const width = Math.max(1, Math.round(this.canvas.width * scale));
    const height = Math.max(1, Math.round(this.canvas.height * scale));
    gl.viewport(0, 0, width, height);
    gl.useProgram(this.background.program);
    const uniforms = this.background.uniforms;
    const set = (name: string, value: number) => {
      const location = uniforms.get(name);
      if (location) gl.uniform1f(location, value);
    };
    const size = uniforms.get('u_size');
    if (size) gl.uniform2f(size, width, height);
    const mode = uniforms.get('u_mode');
    if (mode) gl.uniform1i(mode, u.mode);
    const c1 = uniforms.get('u_color1');
    if (c1) gl.uniform3f(c1, ...u.color1);
    const c2 = uniforms.get('u_color2');
    if (c2) gl.uniform3f(c2, ...u.color2);
    set('u_time', u.time);
    set('u_energy', u.energy);
    set('u_detail', u.detail);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return { width, height };
  }

  /** Releases the context right away (exports must not hold one). */
  dispose(): void {
    this.gl?.getExtension('WEBGL_lose_context')?.loseContext();
    this.gl = null;
  }

  private init(): void {
    const gl = this.canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: false,
      preserveDrawingBuffer: true,
    });
    if (!gl) return;
    this.gl = gl;
    this.post = compile(gl, POST);
    this.background = compile(gl, BACKGROUND);
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }
}
