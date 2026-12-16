import * as THREE from 'three'

interface Particle {
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  life: number
  maxLife: number
  r: number
  g: number
  b: number
  gravity: number
  drag: number
  size: number
}

interface Tracer {
  line: THREE.Line
  mat: THREE.LineBasicMaterial
  life: number
}

interface BloodDrop {
  mesh: THREE.Mesh
  vx: number
  vy: number
  vz: number
  life: number
}

interface BloodSplat {
  mesh: THREE.Mesh
}

interface BurstOptions {
  count: number
  color: [number, number, number]
  speed: number
  spread?: number
  gravity?: number
  life?: number
  dir?: THREE.Vector3
  cone?: number
  drag?: number
}

export class Effects {
  private points: THREE.Points
  private positions: Float32Array
  private colors: Float32Array
  private particles: Particle[] = []
  private max = 420
  private tracers: Tracer[] = []
  private tracerPool: THREE.Line[] = []
  private bloodDrops: BloodDrop[] = []
  private bloodSplats: BloodSplat[] = []
  private bloodDropGeometry = new THREE.IcosahedronGeometry(0.5, 0)
  private bloodDropMaterials = [0x771309, 0x480e09].map(
    (color) => new THREE.MeshBasicMaterial({ color }),
  )
  private bloodSplatGeometry = new THREE.PlaneGeometry(1, 1)
  private bloodSplatMaterial: THREE.MeshBasicMaterial

  constructor(private scene: THREE.Scene) {
    const bloodCanvas = document.createElement('canvas')
    bloodCanvas.width = bloodCanvas.height = 128
    const ctx = bloodCanvas.getContext('2d')!
    const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
    for (const [offset, alpha] of [[0, 1], [0.04, 0.83], [0.11, 0.45], [0.26, 0.18], [0.51, 0.064], [0.77, 0.014], [1, 0]] as const) {
      gradient.addColorStop(offset, `rgba(255,255,255,${alpha})`)
    }
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, 128, 128)
    const bloodTexture = new THREE.CanvasTexture(bloodCanvas)
    this.bloodSplatMaterial = new THREE.MeshBasicMaterial({
      color: 0x3d0908,
      transparent: true,
      opacity: 0.73,
      depthWrite: false,
      map: bloodTexture,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
    this.positions = new Float32Array(this.max * 3)
    this.colors = new Float32Array(this.max * 3)
    for (let i = 0; i < this.max; i++) {
      this.positions[i * 3 + 1] = -999
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3))
    geo.setAttribute('color', new THREE.BufferAttribute(this.colors, 3))
    const mat = new THREE.PointsMaterial({
      size: 0.095,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      sizeAttenuation: true,
    })
    this.points = new THREE.Points(geo, mat)
    this.points.frustumCulled = false
    this.points.renderOrder = 5
    scene.add(this.points)
  }

  private spawn(p: Particle) {
    if (this.particles.length >= this.max) {
      // 覆盖最旧的粒子
      this.particles.shift()
    }
    this.particles.push(p)
  }

  burst(origin: THREE.Vector3, opts: BurstOptions) {
    const spread = opts.spread ?? 1
    const gravity = opts.gravity ?? 8
    const life = opts.life ?? 0.5
    const drag = opts.drag ?? 0.9
    for (let i = 0; i < opts.count; i++) {
      let dx = (Math.random() - 0.5) * 2 * spread
      let dy = (Math.random() - 0.5) * 2 * spread
      let dz = (Math.random() - 0.5) * 2 * spread
      if (opts.dir) {
        const cone = opts.cone ?? 0.8
        dx = opts.dir.x + dx * cone
        dy = opts.dir.y + dy * cone
        dz = opts.dir.z + dz * cone
      }
      const len = Math.hypot(dx, dy, dz) || 1
      const sp = opts.speed * (0.35 + Math.random() * 0.85)
      const shade = 0.7 + Math.random() * 0.3
      this.spawn({
        x: origin.x + (Math.random() - 0.5) * 0.08,
        y: origin.y + (Math.random() - 0.5) * 0.08,
        z: origin.z + (Math.random() - 0.5) * 0.08,
        vx: (dx / len) * sp,
        vy: (dy / len) * sp + 1.2,
        vz: (dz / len) * sp,
        life: life * (0.55 + Math.random() * 0.6),
        maxLife: life,
        r: opts.color[0] * shade,
        g: opts.color[1] * shade,
        b: opts.color[2] * shade,
        gravity,
        drag,
        size: 1,
      })
    }
  }

  /** 对照原版 game.js#spray：实体暗红血滴 + 固定地面血迹。 */
  blood(point: THREE.Vector3, _dir: THREE.Vector3, headshot = false) {
    const count = headshot ? 24 : 13
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(
        this.bloodDropGeometry,
        this.bloodDropMaterials[Math.floor(Math.random() * this.bloodDropMaterials.length)],
      )
      const size = 0.012 + Math.random() * 0.045
      mesh.scale.set(size, size * (0.6 + Math.random() * 2.27), size)
      mesh.position.copy(point)
      this.scene.add(mesh)
      this.bloodDrops.push({
        mesh,
        vx: -1.9 + Math.random() * 3.8,
        vy: 0.26 + Math.random() * 2.42,
        vz: -1.8 + Math.random() * 3.6,
        life: 0.126 + Math.random() * 0.424,
      })
    }

    const splat = new THREE.Mesh(this.bloodSplatGeometry, this.bloodSplatMaterial)
    splat.rotation.x = -Math.PI / 2
    splat.scale.set(0.78 + Math.random() * 0.59, 0.9 + Math.random() * 0.76, 1)
    splat.position.set(point.x, 0.019, point.z)
    splat.renderOrder = 2
    this.scene.add(splat)
    this.bloodSplats.push({ mesh: splat })
    if (this.bloodSplats.length > 38) {
      const oldest = this.bloodSplats.shift()!
      this.scene.remove(oldest.mesh)
    }
  }

  reset() {
    for (const drop of this.bloodDrops) this.scene.remove(drop.mesh)
    for (const splat of this.bloodSplats) this.scene.remove(splat.mesh)
    for (const tracer of this.tracers) {
      tracer.line.visible = false
      this.tracerPool.push(tracer.line)
    }
    this.bloodDrops = []
    this.bloodSplats = []
    this.tracers = []
    this.particles = []
  }

  spark(point: THREE.Vector3, normal?: THREE.Vector3) {
    this.burst(point, {
      count: 9,
      color: [1, 0.72, 0.32],
      speed: 5.5,
      spread: 0.9,
      dir: normal ? normal.clone() : undefined,
      cone: 0.8,
      gravity: 10,
      life: 0.28,
    })
    this.burst(point, { count: 4, color: [0.42, 0.43, 0.45], speed: 1.3, spread: 1.1, gravity: 1.5, life: 0.5 })
  }

  dust(point: THREE.Vector3) {
    this.burst(point, { count: 8, color: [0.3, 0.3, 0.33], speed: 1.6, spread: 1, gravity: 0.6, life: 0.6 })
  }

  tracer(from: THREE.Vector3, to: THREE.Vector3) {
    let line = this.tracerPool.pop()
    let mat: THREE.LineBasicMaterial
    if (!line) {
      const geo = new THREE.BufferGeometry()
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3))
      mat = new THREE.LineBasicMaterial({
        color: 0xffe1a8,
        transparent: true,
        opacity: 0.8,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      })
      line = new THREE.Line(geo, mat)
      line.frustumCulled = false
      line.renderOrder = 6
      this.scene.add(line)
    } else {
      mat = line.material as THREE.LineBasicMaterial
      line.visible = true
    }
    const attr = line.geometry.attributes.position as THREE.BufferAttribute
    // 曳光弹从枪口偏移一点开始，看起来更自然
    const dir = to.clone().sub(from)
    const dist = dir.length()
    const start = from.clone()
    if (dist > 4) start.add(dir.clone().normalize().multiplyScalar(1.4))
    attr.setXYZ(0, start.x, start.y, start.z)
    attr.setXYZ(1, to.x, to.y, to.z)
    attr.needsUpdate = true
    mat.opacity = 0.85
    this.tracers.push({ line, mat, life: 0.075 })
  }

  update(dt: number) {
    // 原版血滴使用独立实体，不与普通火花粒子混用 PointsMaterial。
    for (let i = this.bloodDrops.length - 1; i >= 0; i--) {
      const drop = this.bloodDrops[i]
      drop.life -= dt
      drop.vy -= 9.66 * dt
      drop.mesh.position.x += drop.vx * dt
      drop.mesh.position.y += drop.vy * dt
      drop.mesh.position.z += drop.vz * dt
      drop.mesh.rotation.z += 0.24
      if (drop.life <= 0 || drop.mesh.position.y < 0) {
        this.scene.remove(drop.mesh)
        this.bloodDrops.splice(i, 1)
      }
    }

    // 粒子
    const alive: Particle[] = []
    for (const p of this.particles) {
      p.life -= dt
      if (p.life <= 0) continue
      p.vy -= p.gravity * dt
      const drag = Math.max(0, 1 - p.drag * dt)
      p.vx *= drag
      p.vz *= drag
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.z += p.vz * dt
      if (p.y < 0.02) {
        p.y = 0.02
        p.vy *= -0.25
        p.vx *= 0.6
        p.vz *= 0.6
      }
      alive.push(p)
    }
    this.particles = alive
    for (let i = 0; i < this.max; i++) {
      const p = this.particles[i]
      if (!p) {
        this.positions[i * 3 + 1] = -999
        this.colors[i * 3] = 0
        this.colors[i * 3 + 1] = 0
        this.colors[i * 3 + 2] = 0
        continue
      }
      const fade = Math.max(0, Math.min(1, p.life / (p.maxLife * 0.6)))
      this.positions[i * 3] = p.x
      this.positions[i * 3 + 1] = p.y
      this.positions[i * 3 + 2] = p.z
      this.colors[i * 3] = p.r * fade
      this.colors[i * 3 + 1] = p.g * fade
      this.colors[i * 3 + 2] = p.b * fade
    }
    ;(this.points.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true
    ;(this.points.geometry.attributes.color as THREE.BufferAttribute).needsUpdate = true

    // 曳光
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i]
      t.life -= dt
      t.mat.opacity = Math.max(0, t.life / 0.075) * 0.85
      if (t.life <= 0) {
        t.line.visible = false
        this.tracers.splice(i, 1)
        this.tracerPool.push(t.line)
      }
    }
  }
}
