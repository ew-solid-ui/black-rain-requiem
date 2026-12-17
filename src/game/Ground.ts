import * as THREE from 'three'
import { getGrainTexture } from './districtMaterials'
import type { QualityLevel } from './types'

interface LightingSource {
  fillZombieLights(lamps: THREE.Vector4[], flames: THREE.Vector4[]): void
}

const vertexShader = /* glsl */ `
  varying vec3 pos;
  void main() {
    pos = (modelMatrix * vec4(position, 1.0)).xyz;
    gl_Position = projectionMatrix * viewMatrix * vec4(pos, 1.0);
  }
`

const fragmentShader = /* glsl */ `
  varying vec3 pos;
  uniform sampler2D reflection;
  uniform sampler2D markings;
  uniform sampler2D grain;
  uniform vec2 screen;
  uniform float clock, flash, bang, torch, mist;
  uniform vec3 forward, origin;
  uniform vec4 lamps[12], flames[8];

  float sat(float x) { return clamp(x, 0.0, 1.0); }
  float hash(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }
  float flick(float key) {
    return 0.94 + 0.078 * sin(clock * 9.1 + key)
      + 0.07 * sin(clock * 17.4 - key * 9.0)
      + 0.036 * sin(clock * 32.0 + key);
  }
  vec3 beam(vec3 p, vec3 n) {
    vec3 l = origin - p;
    float d = length(l);
    l /= max(d, 0.01);
    float co = dot(forward, -l);
    float fall = smoothstep(0.86, 0.991, co) * (0.62 + 0.38 * smoothstep(0.975, 0.998, co));
    return (vec3(0.84, 0.92, 1.0) * torch * fall * 1.3
      + vec3(1.0, 0.55, 0.22) * bang * 2.5)
      * (0.13 + 0.87 * sat(dot(l, n))) / (1.0 + d * d * 0.009);
  }
  vec3 haze(vec3 col, vec3 p) {
    float d = length(p - cameraPosition);
    float low = exp(-max(0.0, p.y) * 0.20);
    float f = 1.0 - exp(-d * mist * (0.56 + 0.48 * low));
    vec3 c = mix(vec3(0.242, 0.342, 0.412), vec3(0.52, 0.65, 0.75), smoothstep(-2.0, 29.0, p.y));
    c += vec3(0.52, 0.63, 0.81) * flash;
    return mix(col, c, f);
  }

  void main() {
    vec2 p = pos.xz;
    vec2 uv = (p + vec2(64.0, 78.0)) / 128.0;
    uv.y = 1.0 - uv.y;
    vec4 ink = texture2D(markings, uv);

    vec3 v = cameraPosition - pos;
    float dist = length(v);
    v /= max(dist, 0.001);
    vec4 asphalt = texture2D(grain, p * 0.133);
    vec4 fine = texture2D(grain, p * 0.38);
    vec4 wide = texture2D(grain, p * 0.045);

    // 重制版噪声通道的均值与原版 stoneMap 不同；以 0.5 为中心构造水洼，
    // 避免直接照搬阈值后把整条街都判成高反射湿地。
    float wetField = (wide.a - 0.5) * 0.9 + (asphalt.a - 0.5) * 0.48 + (asphalt.r - 0.5) * 0.18;
    float wet = smoothstep(-0.055, 0.145, wetField);
    float rough = mix(1.0, 0.09, wet);
    vec2 r = (asphalt.gb - 0.5) * 0.42 + (fine.gb - 0.5) * 0.54;
    vec2 cell = p * 2.1;
    vec2 local = fract(cell) - 0.5;
    float rnd = hash(floor(cell));
    local += 0.39 * vec2(rnd - 0.5, fract(rnd * 37.0) - 0.5);
    float t = fract(clock * 1.6 + rnd * 15.0);
    float rad = length(local);
    float ring = sin(104.0 * (rad - t * 0.32))
      * max(0.0, 1.0 - abs(rad - t * 0.32) * 14.0) * (1.0 - t);
    vec2 bump = r * rough + (wide.gb - 0.5) * 0.14
      + ring * normalize(local + 0.001) * 0.104 * wet;
    vec3 n = normalize(vec3(bump.x, 1.0, bump.y));

    vec2 clip = gl_FragCoord.xy / screen;
    vec2 uvR = vec2(clip.x, 1.0 - clip.y);
    vec2 delta = (bump * vec2(0.046, 0.14) + vec2(0.0, (asphalt.r - 0.5) * 0.025))
      * min(1.0, 13.0 / dist);
    vec2 tc = clamp(uvR + delta, vec2(0.001), vec2(0.999));
    vec3 mirror = texture2D(reflection, tc).rgb * 0.42;
    vec2 blur = vec2(0.0019, 0.011) * (0.12 + rough);
    mirror += (texture2D(reflection, tc + blur).rgb + texture2D(reflection, tc - blur).rgb) * 0.19;
    mirror += (texture2D(reflection, tc + vec2(0.0, blur.y * 2.0)).rgb
      + texture2D(reflection, tc - vec2(0.0, blur.y * 2.0)).rgb) * 0.10;

    float grit = clamp(0.92 + (asphalt.r - 0.5) * 1.5 + (fine.r - 0.5) * 1.16, 0.25, 1.62);
    float facing = 1.0 - max(0.0, dot(v, n));
    vec3 baseMask = mix(vec3(0.47), ink.rgb, ink.a);
    vec3 gravel = baseMask * vec3(0.38, 0.398, 0.425) * grit;
    float vis = 0.82;
    vec3 diff = (vec3(0.43, 0.535, 0.64) + flash * vec3(0.5, 0.65, 0.74))
      * (0.44 + 0.56 * vis) + beam(pos, n) * 0.56;
    vec3 hot = vec3(0.0);

    for (int i = 0; i < 8; i++) {
      vec3 l = flames[i].xyz - pos;
      float fall = flames[i].w * flames[i].w / (4.0 + dot(l, l));
      l = normalize(l);
      vec3 col = vec3(1.0, 0.282, 0.044) * flick(float(i) * 1.73);
      float spec = pow(sat(dot(n, normalize(l + v))), mix(14.0, 95.0, wet));
      diff += col * fall * (0.22 + 0.74 * sat(dot(l, n)));
      hot += col * (spec * 0.76 + 0.04) * fall;
    }
    for (int i = 0; i < 12; i++) {
      vec3 l = lamps[i].xyz - pos;
      float fall = pow(abs(lamps[i].w), 2.0) / (1.0 + dot(l, l));
      l = normalize(l);
      vec3 col = mix(vec3(0.18, 0.9, 0.8), vec3(1.0, 0.65, 0.29), step(0.0, lamps[i].w));
      diff += col * fall * sat(l.y);
      hot += col * pow(sat(dot(n, normalize(l + v))), mix(16.0, 140.0, wet)) * fall * 0.65;
    }

    vec3 col = haze(gravel * diff * (1.0 - 0.46 * wet) + hot, pos);
    float reflectivity = (0.135 + 0.49 * wet + 0.325 * pow(facing, 3.0)) * 0.96;
    col = mix(col, mirror, reflectivity) + hot * 0.48;
    col *= (0.89 + 0.13 * grit) * (0.89 + 0.11 * vis);
    gl_FragColor = vec4(col, 1.0);
  }
`

export class Ground {
  readonly mesh: THREE.Mesh
  readonly mirrorCamera = new THREE.PerspectiveCamera()
  private readonly material: THREE.ShaderMaterial
  private readonly target: THREE.WebGLRenderTarget
  private readonly forward = new THREE.Vector3()
  private quality: QualityLevel = 'adaptive'
  private drawingWidth = 1
  private drawingHeight = 1

  constructor(markings: THREE.Texture) {
    this.target = new THREE.WebGLRenderTarget(2, 2, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      depthBuffer: true,
    })
    this.target.texture.name = 'district-planar-reflection'

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        reflection: { value: this.target.texture },
        markings: { value: markings },
        grain: { value: getGrainTexture() },
        screen: { value: new THREE.Vector2(1, 1) },
        clock: { value: 0 },
        flash: { value: 0 },
        bang: { value: 0 },
        torch: { value: 0.702 },
        mist: { value: 0.022 },
        forward: { value: new THREE.Vector3(0, 0, -1) },
        origin: { value: new THREE.Vector3() },
        lamps: { value: Array.from({ length: 12 }, () => new THREE.Vector4()) },
        flames: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) },
      },
      vertexShader,
      fragmentShader,
    })

    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(128, 128), this.material)
    this.mesh.rotation.x = -Math.PI / 2
    this.mesh.position.set(0, -0.018, -14)
    this.mesh.name = 'wet-original-road'
    this.mirrorCamera.rotation.order = 'YXZ'
  }

  resize(width: number, height: number, quality: QualityLevel) {
    this.drawingWidth = Math.max(1, Math.floor(width))
    this.drawingHeight = Math.max(1, Math.floor(height))
    this.quality = quality
    ;(this.material.uniforms.screen.value as THREE.Vector2).set(this.drawingWidth, this.drawingHeight)
    const scale = quality === 'performance' ? 0.25 : quality === 'adaptive' ? 0.4 : 0.5
    this.target.setSize(
      Math.max(1, Math.floor(this.drawingWidth * scale)),
      Math.max(1, Math.floor(this.drawingHeight * scale)),
    )
  }

  update(
    time: number,
    camera: THREE.Camera,
    flash: number,
    torch: number,
    bang: number,
    lighting: LightingSource,
  ) {
    const uniforms = this.material.uniforms
    uniforms.clock.value = time
    uniforms.flash.value = flash
    uniforms.torch.value = torch
    uniforms.bang.value = bang
    camera.getWorldPosition(uniforms.origin.value)
    camera.getWorldDirection(this.forward)
    ;(uniforms.forward.value as THREE.Vector3).copy(this.forward)
    lighting.fillZombieLights(
      uniforms.lamps.value as THREE.Vector4[],
      uniforms.flames.value as THREE.Vector4[],
    )
  }

  updateMirrorCamera(camera: THREE.PerspectiveCamera) {
    const mirror = this.mirrorCamera
    mirror.position.copy(camera.position)
    mirror.position.y *= -1
    mirror.rotation.set(-camera.rotation.x, camera.rotation.y, -camera.rotation.z, 'YXZ')
    mirror.fov = camera.fov
    mirror.aspect = camera.aspect
    mirror.near = camera.near
    mirror.far = camera.far
    mirror.updateProjectionMatrix()
    mirror.updateMatrixWorld(true)
  }

  renderReflection(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    this.updateMirrorCamera(camera)
    const previousTarget = renderer.getRenderTarget()
    this.mesh.visible = false
    renderer.setRenderTarget(this.target)
    renderer.clear()
    renderer.render(scene, this.mirrorCamera)
    renderer.setRenderTarget(previousTarget)
    this.mesh.visible = true
  }

  get reflectionInterval() {
    return this.quality === 'performance' ? 4 : this.quality === 'adaptive' ? 3 : 2
  }
}
