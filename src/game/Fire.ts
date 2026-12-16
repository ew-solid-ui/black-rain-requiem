import * as THREE from 'three'
import { getGrainTexture } from './districtMaterials'

export interface FireSource {
  x: number
  y: number
  z: number
  radius: number
}

const vertexShader = /* glsl */ `
  varying vec2 st;
  void main() {
    st = uv;
    vec4 p = viewMatrix * modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    p.xy += position.xy * vec2(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz));
    gl_Position = projectionMatrix * p;
  }
`

const fragmentShader = /* glsl */ `
  varying vec2 st;
  uniform float clock;
  uniform float key;
  uniform sampler2D grain;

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
  float fb(vec2 p) {
    return noise(p) * 0.54 + noise(p * 2.21 + 11.0) * 0.26
      + noise(p * 4.66 + 8.0) * 0.13 + noise(p * 10.2) * 0.07;
  }

  void main() {
    vec2 p = st;
    float t = clock * 1.17 + key;
    float shift = fb(vec2(p.x * 3.7, p.y * 4.3 - t * 2.1) + vec2(0.6, key));
    p.x += (0.04 * sin(p.y * 16.0 - t * 3.0) + 0.43 * (shift - 0.54)) * p.y;
    p.y *= 0.92 + 0.22 * noise(vec2(key, t * 2.0));

    float a = fb(vec2(p.x * 5.0, p.y * 2.0 - t * 1.6) + key);
    float b = fb(vec2(p.x * 9.0 + a * 1.3, p.y * 3.1 - t * 2.3));
    float x = p.x - 0.5
      + (0.17 * sin(t * 3.0 + p.y * 8.0 + a * 4.0) + 0.12 * (b - 0.5)) * p.y
      - 0.06 * p.y;
    float cover = 1.0 - length(vec2(x * (2.56 + p.y * 1.79), (p.y - 0.065) * 1.12));
    float gr = texture2D(grain, vec2(p.x * 0.93, p.y * 0.38 - clock * 0.32 + key)).r;
    float lick = fb(vec2(p.x * 17.0 + gr * 2.0, p.y * 5.0 - t * 3.8) + a * 4.0);
    float k = cover + 1.31 * (a - 0.5) + 1.07 * (b - 0.5)
      + 0.61 * (gr - 0.5) - p.y * 0.276 + 0.46 * (lick - 0.52);
    k -= smoothstep(0.32, 0.77, p.y) * 0.16;

    float alpha = smoothstep(0.005, 0.238, k)
      * smoothstep(0.0, 0.101, p.y)
      * (1.0 - smoothstep(0.72, 1.0, st.y))
      * (0.69 + 0.32 * lick);
    if (alpha < 0.012) discard;

    vec3 color = mix(vec3(0.75, 0.096, 0.018), vec3(1.26, 0.368, 0.036), smoothstep(0.095, 0.47, k));
    color = mix(color, vec3(1.28, 0.91, 0.41), smoothstep(0.445, 1.01, k));
    color += vec3(0.35, 0.32, 0.47) * smoothstep(0.75, 0.98, k);
    gl_FragColor = vec4(color, alpha * 0.92);
  }
`

function createGlowTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const ctx = canvas.getContext('2d')!
  const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  for (const [offset, alpha] of [
    [0, 1],
    [0.04, 0.83],
    [0.11, 0.45],
    [0.26, 0.18],
    [0.51, 0.064],
    [0.77, 0.014],
    [1, 0],
  ] as const) {
    gradient.addColorStop(offset, `rgba(255,255,255,${alpha})`)
  }
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 128, 128)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

export class Fire {
  readonly planes: THREE.Mesh[] = []
  readonly light: THREE.PointLight
  readonly base: number
  private readonly seed: number
  private readonly glow: THREE.Sprite

  constructor(
    private readonly scene: THREE.Scene,
    source: FireSource,
    key: number,
    glowTexture: THREE.Texture,
  ) {
    const scale = source.radius * 0.24
    this.seed = source.x * 0.37 + source.z * 0.19
    this.base = source.radius * 8
    this.light = new THREE.PointLight(0xff7428, this.base, 15, 1.8)
    this.light.position.set(source.x, source.y, source.z)
    scene.add(this.light)

    const material = new THREE.ShaderMaterial({
      uniforms: {
        clock: { value: 0 },
        key: { value: key },
        grain: { value: getGrainTexture() },
      },
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    })
    const geometry = new THREE.PlaneGeometry(1, 1)
    for (let i = 0; i < 6; i++) {
      const height = (1.46 + Math.random() * 2.35) * scale * (i % 3 === 1 ? 1.19 : 0.83)
      const width = height * (0.53 + Math.random() * 0.34)
      const plane = new THREE.Mesh(geometry, material.clone())
      plane.position.set(
        source.x + ((i % 3) - 1) * 0.57 * scale,
        source.y + height * 0.5 - 0.72 * scale,
        source.z + (Math.floor(i / 3) - 0.5) * 0.94 * scale,
      )
      plane.scale.set(width, height, 1)
      plane.renderOrder = 2
      plane.frustumCulled = false
      plane.userData.fireKey = key + i * 8.73
      ;(plane.material as THREE.ShaderMaterial).uniforms.key.value = key + i * 8.73
      scene.add(plane)
      this.planes.push(plane)
    }

    const glowMaterial = new THREE.SpriteMaterial({
      map: glowTexture,
      color: 0xff3d09,
      transparent: true,
      opacity: 0.69,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
    this.glow = new THREE.Sprite(glowMaterial)
    this.glow.position.set(source.x, source.y + 0.55, source.z)
    this.glow.scale.setScalar(6.3 * scale)
    this.glow.renderOrder = 4
    scene.add(this.glow)
  }

  setQuality(maxPlanes: number) {
    this.planes.forEach((plane, index) => {
      plane.visible = index < maxPlanes
    })
  }

  update(time: number, camera: THREE.Camera) {
    const flick = 0.86 + 0.078 * Math.sin(time * 9.1 + this.seed)
      + 0.07 * Math.sin(time * 17.4 - this.seed * 9)
      + 0.036 * Math.sin(time * 32 + this.seed)
    this.light.intensity = this.base * flick
    ;(this.glow.material as THREE.SpriteMaterial).opacity = 0.56 + flick * 0.13

    for (const plane of this.planes) {
      const material = plane.material as THREE.ShaderMaterial
      material.uniforms.clock.value = time
      // 柱面公告板：只绕 Y 轴朝向相机，保留火舌向上的形态。
      plane.rotation.y = Math.atan2(camera.position.x - plane.position.x, camera.position.z - plane.position.z)
    }
  }

  dispose() {
    this.scene.remove(this.light, this.glow, ...this.planes)
    this.glow.material.dispose()
    this.planes.forEach((plane) => (plane.material as THREE.Material).dispose())
    this.planes[0]?.geometry.dispose()
  }
}

let sharedGlowTexture: THREE.Texture | null = null

export function createFireGlowTexture() {
  return (sharedGlowTexture ??= createGlowTexture())
}
