import * as THREE from 'three'

/**
 * WebGL page curl for the reader (Apple Books style), drawn on a transparent full-viewport canvas over
 * the DOM spread, only while a page is turning. See docs/page-curl-prototype.html for the bare idea.
 *
 * Page space: origin at the spine, bottom edge; x runs from the spine to the outer edge of the turning
 * page (0..PW), y up (0..PH), units are CSS px. A backward turn is the same thing mirrored (group
 * scale.x = -1), so all the maths below only knows "turn the right-hand page to the left".
 *
 * The turning leaf is bent around a cylinder of radius R whose axis passes through A with normal N
 * (pointing from the fixed part towards the free edge). Points with d = (P-A)·N <= 0 stay flat; points
 * with 0 < d < πR wrap round the cylinder; beyond that the page lies flat again, folded over (z = 2R).
 * A and N come from a grab point C on the page and where it is dragged to (D), so C stays under the
 * pointer: N = (C-D)/|C-D|, A = C - N(|C-D| + πR)/2.
 */

// the 4px rounded corners of the page's outer edge (page space)
const corner = /* glsl */ `
bool corner(vec2 P) {
  vec2 c = vec2(uSize.x - 4.0, clamp(P.y, 4.0, uSize.y - 4.0));
  return P.x > c.x && distance(P, c) > 4.0;
}`

const curlV = /* glsl */ `
uniform vec2 uA, uN, uSize; uniform float uR;
varying vec2 vUv; varying float vTh; varying vec2 vP;
void main() {
  vUv = uv; vP = position.xy * uSize;
  vec2 P = position.xy * uSize;
  float d = dot(P - uA, uN);
  vec3 p = vec3(P, 0.0);
  float th = 0.0;
  if (d > 0.0) {
    if (uR < 1e-3) { p.xy = P - uN * 2.0 * d; th = 3.14159265; }
    else {
      th = d / uR;
      if (th < 3.14159265) { p.xy = P - uN * d + uN * uR * sin(th); p.z = uR * (1.0 - cos(th)); }
      else { p.xy = P - uN * (2.0 * d - 3.14159265 * uR); p.z = 2.0 * uR; th = 3.14159265; }
    }
  }
  vTh = th;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`

const curlF = /* glsl */ `
uniform sampler2D front, back; uniform float uMirror, uFlat; uniform vec2 uSize;
varying vec2 vUv; varying float vTh; varying vec2 vP;
${corner}
void main() {
  float c = cos(vTh);
  vec2 uf = vec2(uMirror > 0.5 ? 1.0 - vUv.x : vUv.x, vUv.y);
  vec2 ub = vec2(1.0 - uf.x, vUv.y);
  vec4 col;
  if (gl_FrontFacing) {
    col = texture2D(front, uf);
    // light falls off as the page turns away; a soft highlight rides the bend
    col.rgb *= 0.62 + 0.38 * max(c, 0.0);
    col.rgb += vec3(0.10, 0.09, 0.07) * exp(-pow((vTh - 1.0) * 2.2, 2.0)) * step(0.001, vTh);
  } else {
    col = texture2D(back, ub);
    // the back is a little darker with the front's text faintly showing through, fading to the plain
    // page as it settles so the swap back to the DOM is invisible
    vec3 through = mix(col.rgb, texture2D(front, uf).rgb, 0.07) * 0.93 * (0.66 + 0.34 * max(-c, 0.0));
    col.rgb = mix(through, col.rgb, uFlat);
  }
  if (corner(vP)) discard;
  gl_FragColor = vec4(col.rgb, 1.0);
}`

const flatV = /* glsl */ `
uniform vec2 uSize, uOrigin;
varying vec2 vUv; varying vec2 vP;
void main() {
  vUv = uv;
  vP = uOrigin + position.xy * uSize;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(vP, 0.0, 1.0);
}`

// shadow helpers shared by the page beneath and the facing page
const shadowFns = /* glsl */ `
uniform vec2 uA, uN, uPage; uniform float uR, uShadow;
// under the lifted part of the leaf, darkest near the crease
float crease(float d) {
  return smoothstep(-0.01, 0.04, d / uPage.x) * exp(-max(d, 0.0) / uPage.x * 2.6) * 0.55;
}
// soft shadow just outside the outline of the folded-over (flat) part of the leaf
float foldEdge(vec2 Q) {
  float dq = dot(Q - uA, uN);
  if (dq > 0.0) return 0.0;
  vec2 P = Q + uN * (3.14159265 * uR - 2.0 * dq); // the leaf point that lies over Q
  vec2 o = max(-P, P - uPage);
  float e = length(max(o, 0.0)) + min(max(o.x, o.y), 0.0); // signed distance to the page rectangle
  if (e <= 0.0) return 0.0; // covered by the leaf itself
  return 0.34 * (1.0 - smoothstep(0.0, 0.06 * uPage.x, e));
}`

const underF = /* glsl */ `
${shadowFns}
uniform sampler2D map; uniform float uMirror; uniform vec2 uSize;
${corner}
varying vec2 vUv; varying vec2 vP;
void main() {
  vec4 c = texture2D(map, vec2(uMirror > 0.5 ? 1.0 - vUv.x : vUv.x, vUv.y));
  if (corner(vP)) discard;
  float s = uShadow * crease(dot(vP - uA, uN));
  gl_FragColor = vec4(c.rgb * (1.0 - s), 1.0);
}`

const facingF = /* glsl */ `
${shadowFns}
varying vec2 vUv; varying vec2 vP;
void main() {
  float s = uShadow * max(foldEdge(vP), crease(dot(vP - uA, uN)) * 0.6);
  gl_FragColor = vec4(0.06, 0.04, 0.02, 1.0) * s; // premultiplied
}`

export interface TurnGeometry {
  dir: 1 | -1 // 1: the right-hand page turns to the left; -1: the left-hand page turns to the right
  spineX: number // CSS px, viewport
  bottomY: number // CSS px, viewport (bottom edge of the pages)
  pw: number
  ph: number
}

export class PageCurl {
  readonly renderer: THREE.WebGLRenderer
  /** Canvases to paint the faces into: front of the leaf, back of the leaf, the page beneath. */
  readonly canvases = { front: document.createElement('canvas'), back: document.createElement('canvas'), under: document.createElement('canvas') }
  private tex: Record<'front' | 'back' | 'under', THREE.CanvasTexture>
  private scene = new THREE.Scene()
  private cam = new THREE.OrthographicCamera(0, 1, 1, 0, -10000, 10000)
  private group = new THREE.Group()
  private U = {
    uA: { value: new THREE.Vector2(1e5, 0) },
    uN: { value: new THREE.Vector2(1, 0) },
    uR: { value: 0 },
    uSize: { value: new THREE.Vector2(1, 1) },
    uPage: { value: new THREE.Vector2(1, 1) },
    uMirror: { value: 0 },
    uFlat: { value: 0 },
    uShadow: { value: 0 },
  }
  private g: TurnGeometry = { dir: 1, spineX: 0, bottomY: 0, pw: 1, ph: 1 }
  private vh = 1

  constructor(readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, premultipliedAlpha: true, powerPreference: 'high-performance' })
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace // textures are passed through untouched
    this.renderer.setClearColor(0x000000, 0)
    const aniso = this.renderer.capabilities.getMaxAnisotropy()
    const mk = (c: HTMLCanvasElement) => {
      c.width = c.height = 4
      const t = new THREE.CanvasTexture(c)
      t.colorSpace = THREE.NoColorSpace
      t.anisotropy = Math.min(8, aniso)
      t.minFilter = THREE.LinearMipmapLinearFilter
      return t
    }
    this.tex = { front: mk(this.canvases.front), back: mk(this.canvases.back), under: mk(this.canvases.under) }

    const U = this.U
    const curlGeo = new THREE.PlaneGeometry(1, 1, 128, 96).translate(0.5, 0.5, 0)
    const quad = new THREE.PlaneGeometry(1, 1).translate(0.5, 0.5, 0)
    const curl = new THREE.Mesh(curlGeo, new THREE.ShaderMaterial({
      uniforms: { ...U, front: { value: this.tex.front }, back: { value: this.tex.back } },
      vertexShader: curlV, fragmentShader: curlF, side: THREE.DoubleSide,
    }))
    const under = new THREE.Mesh(quad, new THREE.ShaderMaterial({
      uniforms: { ...U, map: { value: this.tex.under }, uOrigin: { value: new THREE.Vector2(0, 0) } },
      vertexShader: flatV, fragmentShader: underF,
    }))
    under.position.z = -2
    // the facing page (DOM, underneath this canvas) only receives a shadow
    const facing = new THREE.Mesh(quad, new THREE.ShaderMaterial({
      uniforms: { ...U, uOrigin: { value: new THREE.Vector2(0, 0) }, uSize: { value: new THREE.Vector2(1, 1) } },
      vertexShader: flatV, fragmentShader: facingF, transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }))
    facing.position.z = -1
    for (const m of [curl, under, facing]) m.frustumCulled = false
    this.facing = facing
    this.group.add(under, facing, curl)
    this.scene.add(this.group)
  }
  private facing: THREE.Mesh

  /** Match the viewport. */
  resize(vw: number, vh: number, dpr = window.devicePixelRatio || 1) {
    this.vh = vh
    this.renderer.setPixelRatio(dpr)
    this.renderer.setSize(vw, vh, false)
    Object.assign(this.cam, { left: 0, right: vw, top: vh, bottom: 0 })
    this.cam.updateProjectionMatrix()
  }

  /** Set where the turning page is. Call after painting the canvases. */
  begin(g: TurnGeometry) {
    this.g = g
    this.group.position.set(g.spineX, this.vh - g.bottomY, 0)
    this.group.scale.set(g.dir, 1, 1)
    this.U.uSize.value.set(g.pw, g.ph)
    this.U.uPage.value.set(g.pw, g.ph)
    this.U.uMirror.value = g.dir > 0 ? 0 : 1
    const fu = (this.facing.material as THREE.ShaderMaterial).uniforms
    fu.uOrigin.value.set(-g.pw, 0)
    fu.uSize.value.set(g.pw, g.ph)
    for (const k of ['front', 'back', 'under'] as const) {
      const t = this.tex[k], c = this.canvases[k]
      // three allocates immutable texture storage, so a new canvas size needs a fresh texture
      const key = `${c.width}x${c.height}`
      if (this.sizes[k] !== key) { t.dispose(); this.sizes[k] = key }
      t.needsUpdate = true
    }
  }
  private sizes: Record<string, string> = {}

  /** Turn progress 0..1 for a grab point C dragged to D (page space). */
  static progress(C: THREE.Vector2, D: THREE.Vector2, pw: number) {
    return Math.min(1, C.distanceTo(D) / (2 * pw))
  }

  /**
   * Bend the leaf so that grab point C sits at D. D is clamped so the page stays attached at the spine.
   * Returns the (possibly clamped) D and the progress 0..1.
   */
  pose(C: THREE.Vector2, Din: THREE.Vector2) {
    const { pw } = this.g
    const U = this.U
    const D = Din.clone()
    // the grabbed point can never be further from the spine than it is on the flat page
    const S = new THREE.Vector2(0, C.y)
    const r = D.clone().sub(S)
    const reach = C.x
    if (r.length() > reach) D.copy(S).add(r.setLength(reach))
    const dv = C.clone().sub(D)
    const len = dv.length()
    if (len < 0.5) {
      U.uA.value.set(1e5, 0); U.uR.value = 0; U.uShadow.value = 0; U.uFlat.value = 0
      return { D, progress: 0 }
    }
    const prog = Math.min(1, len / (2 * reach))
    // the bend tightens as the page goes over; it opens from nothing and closes to nothing so the
    // first and last frames are exactly the flat pages
    const R = Math.max(0.05, 0.2 * (1 - prog * 0.8)) * pw * smooth(0, 0.05, prog) * (1 - smooth(0.82, 1, prog))
    const n = dv.normalize()
    U.uN.value.copy(n)
    U.uR.value = R
    U.uA.value.copy(C).addScaledVector(n, -(len + Math.PI * R) / 2)
    U.uShadow.value = Math.min(1, prog * 12) * (1 - smooth(0.7, 1, prog))
    U.uFlat.value = smooth(0.8, 1, prog)
    return { D, progress: prog }
  }

  render() { this.renderer.render(this.scene, this.cam) }

  /** Compile and draw once so the first real turn doesn't stall. */
  prewarm() {
    this.begin({ dir: 1, spineX: 2, bottomY: 4, pw: 2, ph: 2 })
    this.pose(new THREE.Vector2(2, 0), new THREE.Vector2(1, 0.5))
    this.render()
    this.begin({ dir: -1, spineX: 2, bottomY: 4, pw: 2, ph: 2 })
    this.render()
  }

  dispose() {
    this.renderer.dispose()
    for (const t of Object.values(this.tex)) t.dispose()
  }
}

function smooth(a: number, b: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
