import * as THREE from 'three'
import type { Collider, QualityLevel } from './types'
import { buildOriginalDistrict } from './districtLayout'
import { createOriginalSky, getDistrictMaterial } from './districtMaterials'
import { createOriginalGroundMarkings } from './groundMarkings'
import { Fire, createFireGlowTexture } from './Fire'
import { Ground } from './Ground'

interface WorldOptions {
  onThunder?: (delay: number) => void
}

const SIGN_NAMES: Array<[string, string, string?]> = [
  ['老邮局', '#ffb347', 'STARÁ POŠTA'],
  ['银行', '#ffd24d', 'BANK'],
  ['旅馆', '#ff4f6d', 'HOTEL'],
  ['药店', '#4dd7ff', ''],
  ['面包房', '#ffb347', ''],
  ['酒馆', '#ff5a4d', ''],
  ['钟表行', '#7dff8a', ''],
  ['警署', '#4d9dff', ''],
  ['杂货铺', '#ff5ad1', ''],
  ['咖啡馆', '#ffa94d', ''],
  ['裁缝店', '#4dd7ff', ''],
  ['照相馆', '#ffd24d', ''],
]

const MAX_RAIN = 7000

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t
}

export class World {
  colliders: Collider[] = []
  shootables: THREE.Object3D[] = []
  bounds = { minX: -40.53, maxX: 40.53, minZ: -48.36, maxZ: 25.44 }
  spawnPoints: THREE.Vector3[] = [
    new THREE.Vector3(0, 0, -37),
    new THREE.Vector3(-5.2, 0, -33),
    new THREE.Vector3(5.4, 0, -29),
    new THREE.Vector3(-5.4, 0, -21),
    new THREE.Vector3(5.2, 0, -16),
    new THREE.Vector3(-5.4, 0, -6),
    new THREE.Vector3(5.5, 0, 3),
    new THREE.Vector3(-5.5, 0, 19),
    new THREE.Vector3(5.6, 0, 21),
    new THREE.Vector3(0.4, 0, 23.5),
  ]
  pickupPoints: THREE.Vector3[] = [
    new THREE.Vector3(2.3, 0, 7.2),
    new THREE.Vector3(-2.6, 0, -1.5),
    new THREE.Vector3(3.4, 0, -13),
    new THREE.Vector3(-3.6, 0, -22.5),
    new THREE.Vector3(1.4, 0, -31),
    new THREE.Vector3(-2.4, 0, -36.5),
    new THREE.Vector3(4.2, 0, 18.5),
    new THREE.Vector3(-4.8, 0, 4),
  ]

  private hemi: THREE.HemisphereLight
  private moon: THREE.DirectionalLight
  private baseBg = new THREE.Color(0x070b11)
  private flashBg = new THREE.Color(0x9ab3d6)
  private baseHemi = 0.72
  private baseMoon = 0.62
  private fires: Fire[] = []
  private ground: Ground | null = null
  /** 闪电强度 0..1，供感染者着色器同步 */
  flashLevel = 0
  private zombieLampSpots: Array<{ x: number; y: number; z: number; r: number }> = []
  private zombieFlameSpots: Array<{ x: number; y: number; z: number; r: number }> = []
  private rain: THREE.LineSegments
  private sky: THREE.Mesh
  private rainPositions: Float32Array
  private rainSpeeds: Float32Array
  private rainDrawn = MAX_RAIN
  private quality: QualityLevel = 'adaptive'
  private lightningTimer = 5
  private lightningT = 0
  private reducedLightning = false
  private onThunder?: (delay: number) => void
  private neonMats: Array<{ mat: THREE.MeshBasicMaterial; base: number; seed: number }> = []
  private signIndex = 0
  private readonly navCellSize = 0.5
  private readonly navRadius = 0.38
  private navCols = 0
  private navRows = 0
  private navBlocked = new Uint8Array()
  private navDistance = new Float32Array()
  private navTargetCell = -1

  constructor(
    private scene: THREE.Scene,
    options: WorldOptions = {},
  ) {
    this.onThunder = options.onThunder

    scene.background = this.baseBg.clone()
    scene.fog = new THREE.FogExp2(0x3e5266, 0.022)
    this.sky = createOriginalSky()
    scene.add(this.sky)

    this.hemi = new THREE.HemisphereLight(0x4a5f7a, 0x14100c, this.baseHemi)
    scene.add(this.hemi)

    this.moon = new THREE.DirectionalLight(0xa9c1e8, this.baseMoon)
    this.moon.position.set(14, 26, 10)
    this.moon.castShadow = true
    this.moon.shadow.mapSize.set(1024, 1024)
    this.moon.shadow.camera.left = -26
    this.moon.shadow.camera.right = 26
    this.moon.shadow.camera.top = 42
    this.moon.shadow.camera.bottom = -42
    this.moon.shadow.camera.near = 1
    this.moon.shadow.camera.far = 90
    this.moon.shadow.bias = -0.0008
    scene.add(this.moon)
    scene.add(this.moon.target)
    this.moon.target.position.set(0, 0, -10)

    this.buildOriginalStreet()

    const rain = this.buildRain()
    this.rain = rain.line
    this.rainPositions = rain.positions
    this.rainSpeeds = rain.speeds

    this.setQuality('adaptive')
  }

  private buildOriginalStreet() {
    const ground = new Ground(createOriginalGroundMarkings())
    this.ground = ground
    this.scene.add(ground.mesh)
    this.shootables.push(ground.mesh)

    buildOriginalDistrict({
      scene: this.scene,
      material: getDistrictMaterial(),
      shootables: this.shootables,
      colliders: this.colliders,
      onLamp: (x, y, z, r) => this.zombieLampSpots.push({ x, y, z, r }),
      onFire: (x, y, z, r) => {
        this.zombieFlameSpots.push({ x, y, z, r })
        const fire = new Fire(
          this.scene,
          { x, y, z, radius: r },
          this.fires.length * 6.354,
          createFireGlowTexture(),
        )
        fire.setQuality(this.quality === 'performance' ? 2 : 3)
        this.fires.push(fire)
      },
    })
  }

  /** 原版 walkable()：十字形旧城区，而不是一个矩形竞技场。 */
  isWalkable(x: number, z: number, radius = 0.34) {
    return (
      Math.abs(x) < 40.54 - radius &&
      z > -48.36 + radius &&
      z < 25.44 - radius &&
      (Math.abs(x) < 10.36 + radius || Math.abs(z + 20) < 7.48 + radius)
    )
  }

  private registerShootable(obj: THREE.Object3D) {
    obj.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) this.shootables.push(child)
    })
  }

  private addCollider(minX: number, maxX: number, minZ: number, maxZ: number) {
    this.colliders.push({ minX, maxX, minZ, maxZ })
  }

  private addColliderFromObject(obj: THREE.Object3D, pad = 0) {
    obj.updateWorldMatrix(true, true)
    const box = new THREE.Box3().setFromObject(obj)
    this.colliders.push({
      minX: box.min.x - pad,
      maxX: box.max.x + pad,
      minZ: box.min.z - pad,
      maxZ: box.max.z + pad,
    })
  }

  /** 把原版路灯与火光坐标同步到感染者和建筑着色器。 */
  fillZombieLights(lamps: THREE.Vector4[], flames: THREE.Vector4[]) {
    for (let i = 0; i < 12; i++) {
      const spot = this.zombieLampSpots[i]
      if (spot) lamps[i].set(spot.x, spot.y, spot.z, spot.r)
      else lamps[i].set(0, -20, 0, 0)
    }
    for (let i = 0; i < 8; i++) {
      const spot = this.zombieFlameSpots[i]
      if (spot) flames[i].set(spot.x, spot.y, spot.z, spot.r)
      else flames[i].set(0, -20, 0, 0)
    }
  }

  private buildRain() {
    const positions = new Float32Array(MAX_RAIN * 6)
    const speeds = new Float32Array(MAX_RAIN)
    const data: Array<{ x: number; y: number; z: number; len: number }> = []
    for (let i = 0; i < MAX_RAIN; i++) {
      const x = (Math.random() - 0.5) * 56
      const y = Math.random() * 24
      const z = 12 + (Math.random() - 0.5) * 70
      const len = 0.45 + Math.random() * 0.65
      data.push({ x, y, z, len })
      speeds[i] = 21 + Math.random() * 12
      positions[i * 6] = x
      positions[i * 6 + 1] = y
      positions[i * 6 + 2] = z
      positions[i * 6 + 3] = x + 0.06
      positions[i * 6 + 4] = y + len
      positions[i * 6 + 5] = z
    }
    this.rainData = data
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    const mat = new THREE.LineBasicMaterial({
      color: 0xa8c1dd,
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
      fog: true,
    })
    const line = new THREE.LineSegments(geo, mat)
    line.frustumCulled = false
    line.renderOrder = 4
    this.scene.add(line)
    return { line, positions, speeds }
  }

  private rainData: Array<{ x: number; y: number; z: number; len: number }> = []

  resizeGround(width: number, height: number) {
    this.ground?.resize(width, height, this.quality)
  }

  get reflectionInterval() {
    return this.ground?.reflectionInterval ?? 3
  }

  renderGroundReflection(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera) {
    if (!this.ground) return
    const rainVisible = this.rain.visible
    this.rain.visible = false
    this.ground.renderReflection(renderer, this.scene, camera)
    this.rain.visible = rainVisible
  }

  setQuality(q: QualityLevel) {
    this.quality = q
    const count =
      q === 'performance' ? 2600 : q === 'adaptive' ? 4300 : q === 'high' ? 5400 : MAX_RAIN
    this.rainDrawn = Math.min(MAX_RAIN, count)
    this.rain.geometry.setDrawRange(0, this.rainDrawn * 2)
    const maxPlanes = q === 'performance' ? 3 : 6
    for (const fire of this.fires) fire.setQuality(maxPlanes)
  }

  setReducedLightning(v: boolean) {
    this.reducedLightning = v
    if (v) this.lightningTimer = Math.max(this.lightningTimer, 12)
  }

  setShadows(enabled: boolean) {
    this.moon.castShadow = enabled
  }

  isCircleFree(x: number, z: number, radius: number) {
    if (
      x - radius < this.bounds.minX ||
      x + radius > this.bounds.maxX ||
      z - radius < this.bounds.minZ ||
      z + radius > this.bounds.maxZ ||
      !this.isWalkable(x, z, radius)
    ) {
      return false
    }
    const r2 = radius * radius
    for (const c of this.colliders) {
      const nx = Math.max(c.minX, Math.min(x, c.maxX))
      const nz = Math.max(c.minZ, Math.min(z, c.maxZ))
      const dx = x - nx
      const dz = z - nz
      if (dx * dx + dz * dz < r2) return false
    }
    return true
  }

  /** 在刷新点附近寻找满足碰撞体积的位置，避免随机偏移把丧尸放进车辆或路障。 */
  findSafeSpawn(base: THREE.Vector3, radius = 0.3) {
    const candidate = new THREE.Vector3()
    for (let i = 0; i < 18; i++) {
      const angle = Math.random() * Math.PI * 2
      const distance = 0.25 + Math.random() * 1.35
      candidate.set(base.x + Math.cos(angle) * distance, 0, base.z + Math.sin(angle) * distance)
      if (this.isCircleFree(candidate.x, candidate.z, radius)) return candidate
    }
    if (this.isCircleFree(base.x, base.z, radius)) return base.clone()

    // 后续若调整街道道具，随机点全部失败时仍向外搜索，而不是强行生成在碰撞体内。
    for (let ring = 1; ring <= 8; ring++) {
      const distance = ring * 0.55
      for (let i = 0; i < 16; i++) {
        const angle = (i / 16) * Math.PI * 2
        const x = base.x + Math.cos(angle) * distance
        const z = base.z + Math.sin(angle) * distance
        if (this.isCircleFree(x, z, radius)) return new THREE.Vector3(x, 0, z)
      }
    }

    // 极端情况下扫描整条街道，选择距离原刷新点最近的安全格，绝不返回墙内坐标。
    let best: THREE.Vector3 | null = null
    let bestDistance = Infinity
    for (let z = this.bounds.minZ + radius; z <= this.bounds.maxZ - radius; z += 0.75) {
      for (let x = this.bounds.minX + radius; x <= this.bounds.maxX - radius; x += 0.75) {
        if (!this.isCircleFree(x, z, radius)) continue
        const distance = (x - base.x) ** 2 + (z - base.z) ** 2
        if (distance < bestDistance) {
          bestDistance = distance
          best = new THREE.Vector3(x, 0, z)
        }
      }
    }
    if (best) return best
    throw new Error('World has no safe zombie spawn position')
  }

  resolveCircle(pos: { x: number; z: number }, radius: number) {
    // 多次迭代，避免从一个碰撞体推出后又进入另一个相邻碰撞体。
    for (let pass = 0; pass < 3; pass++) {
      for (const c of this.colliders) {
        const nx = Math.max(c.minX, Math.min(pos.x, c.maxX))
        const nz = Math.max(c.minZ, Math.min(pos.z, c.maxZ))
        const dx = pos.x - nx
        const dz = pos.z - nz
        const d2 = dx * dx + dz * dz
        if (d2 < radius * radius) {
          if (d2 > 1e-6) {
            const d = Math.sqrt(d2)
            pos.x = nx + (dx / d) * radius
            pos.z = nz + (dz / d) * radius
          } else {
            const dl = pos.x - c.minX
            const dr = c.maxX - pos.x
            const dt = pos.z - c.minZ
            const db = c.maxZ - pos.z
            const m = Math.min(dl, dr, dt, db)
            if (m === dl) pos.x = c.minX - radius
            else if (m === dr) pos.x = c.maxX + radius
            else if (m === dt) pos.z = c.minZ - radius
            else pos.z = c.maxZ + radius
          }
        }
      }
    }
    pos.x = Math.max(this.bounds.minX + radius, Math.min(this.bounds.maxX - radius, pos.x))
    pos.z = Math.max(this.bounds.minZ + radius, Math.min(this.bounds.maxZ - radius, pos.z))

    // 与原版 move() 相同：超出纵向街道或横向通道时，沿较近的一侧滑回。
    if (Math.abs(pos.x) > 10.45 && Math.abs(pos.z + 20) > 7.57) {
      if (Math.abs(pos.x) - 10.45 < Math.abs(pos.z + 20) - 7.57) {
        pos.x = Math.sign(pos.x) * 10.45
      } else {
        pos.z = pos.z > -20 ? -12.43 : -27.57
      }
    }
  }

  private ensureNavigation() {
    if (this.navCols > 0) return
    const minX = this.bounds.minX
    const minZ = this.bounds.minZ
    this.navCols = Math.ceil((this.bounds.maxX - minX) / this.navCellSize)
    this.navRows = Math.ceil((this.bounds.maxZ - minZ) / this.navCellSize)
    const count = this.navCols * this.navRows
    this.navBlocked = new Uint8Array(count)
    this.navDistance = new Float32Array(count)

    for (let z = 0; z < this.navRows; z++) {
      for (let x = 0; x < this.navCols; x++) {
        const wx = minX + (x + 0.5) * this.navCellSize
        const wz = minZ + (z + 0.5) * this.navCellSize
        const outsideStreet = !this.isWalkable(wx, wz, this.navRadius)
        this.navBlocked[z * this.navCols + x] = outsideStreet || this.colliders.some(
          (c) =>
            wx > c.minX - this.navRadius &&
            wx < c.maxX + this.navRadius &&
            wz > c.minZ - this.navRadius &&
            wz < c.maxZ + this.navRadius,
        )
          ? 1
          : 0
      }
    }
  }

  private navCell(x: number, z: number) {
    const cx = Math.max(
      0,
      Math.min(this.navCols - 1, Math.floor((x - this.bounds.minX) / this.navCellSize)),
    )
    const cz = Math.max(
      0,
      Math.min(this.navRows - 1, Math.floor((z - this.bounds.minZ) / this.navCellSize)),
    )
    return { cx, cz, index: cz * this.navCols + cx }
  }

  private nearestOpenNavCell(index: number) {
    if (!this.navBlocked[index]) return index
    const cx = index % this.navCols
    const cz = Math.floor(index / this.navCols)
    let best = -1
    let bestDistance = Infinity
    for (let r = 1; r <= 7; r++) {
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue
          const x = cx + dx
          const z = cz + dz
          if (x < 0 || z < 0 || x >= this.navCols || z >= this.navRows) continue
          const next = z * this.navCols + x
          if (this.navBlocked[next]) continue
          const d = dx * dx + dz * dz
          if (d < bestDistance) {
            bestDistance = d
            best = next
          }
        }
      }
      if (best >= 0) return best
    }
    return -1
  }

  /** 从玩家所在网格向外做八方向 BFS，供所有感染者共享绕行距离场。 */
  private updateNavigation(targetX: number, targetZ: number) {
    this.ensureNavigation()
    const target = this.nearestOpenNavCell(this.navCell(targetX, targetZ).index)
    if (target < 0 || target === this.navTargetCell) return
    this.navTargetCell = target
    this.navDistance.fill(-1)
    this.navDistance[target] = 0
    const queue = new Int32Array(this.navCols * this.navRows)
    let head = 0
    let tail = 0
    queue[tail++] = target

    while (head < tail) {
      const current = queue[head++]
      const cx = current % this.navCols
      const cz = Math.floor(current / this.navCols)
      const nextDistance = this.navDistance[current] + 1
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dz === 0) continue
          const x = cx + dx
          const z = cz + dz
          if (x < 0 || z < 0 || x >= this.navCols || z >= this.navRows) continue
          if (dx !== 0 && dz !== 0) {
            // 禁止从两个对角相接的碰撞体之间斜穿。
            if (this.navBlocked[cz * this.navCols + x] || this.navBlocked[z * this.navCols + cx]) continue
          }
          const next = z * this.navCols + x
          if (this.navBlocked[next] || this.navDistance[next] >= 0) continue
          this.navDistance[next] = nextDistance
          queue[tail++] = next
        }
      }
    }
  }

  /** 线段是否碰到按角色半径膨胀后的矩形碰撞体。 */
  private segmentBlocked(x1: number, z1: number, x2: number, z2: number, radius: number) {
    const dx = x2 - x1
    const dz = z2 - z1
    for (const c of this.colliders) {
      const minX = c.minX - radius
      const maxX = c.maxX + radius
      const minZ = c.minZ - radius
      const maxZ = c.maxZ + radius
      let enter = 0
      let exit = 1
      if (Math.abs(dx) < 1e-8) {
        if (x1 < minX || x1 > maxX) continue
      } else {
        let t1 = (minX - x1) / dx
        let t2 = (maxX - x1) / dx
        if (t1 > t2) [t1, t2] = [t2, t1]
        enter = Math.max(enter, t1)
        exit = Math.min(exit, t2)
        if (exit < enter) continue
      }
      if (Math.abs(dz) < 1e-8) {
        if (z1 < minZ || z1 > maxZ) continue
      } else {
        let t1 = (minZ - z1) / dz
        let t2 = (maxZ - z1) / dz
        if (t1 > t2) [t1, t2] = [t2, t1]
        enter = Math.max(enter, t1)
        exit = Math.min(exit, t2)
        if (exit < enter) continue
      }
      if (exit >= 0 && enter <= 1) return true
    }
    return false
  }

  /**
   * 返回下一步移动方向。直线可达时直接追击；否则沿距离场选择更接近玩家的相邻网格。
   * out 由调用方复用，避免每只僵尸每帧创建向量。
   */
  getSteeringDirection(
    x: number,
    z: number,
    targetX: number,
    targetZ: number,
    radius: number,
    out: THREE.Vector3,
  ) {
    const dx = targetX - x
    const dz = targetZ - z
    const distance = Math.hypot(dx, dz)
    if (distance < 1e-5) {
      out.set(0, 0, 0)
      return out
    }
    const directX = dx / distance
    const directZ = dz / distance
    if (!this.segmentBlocked(x, z, targetX, targetZ, radius)) {
      out.set(directX, 0, directZ)
      return out
    }

    this.updateNavigation(targetX, targetZ)
    const cell = this.navCell(x, z)
    const currentDistance = this.navDistance[cell.index]
    let best = -1
    let bestScore = Infinity
    let bestDirX = directX
    let bestDirZ = directZ

    for (let nz = -1; nz <= 1; nz++) {
      for (let nx = -1; nx <= 1; nx++) {
        if (nx === 0 && nz === 0) continue
        const cx = cell.cx + nx
        const cz = cell.cz + nz
        if (cx < 0 || cz < 0 || cx >= this.navCols || cz >= this.navRows) continue
        const index = cz * this.navCols + cx
        const value = this.navDistance[index]
        if (value < 0 || this.navBlocked[index]) continue
        // 当前格被击退到膨胀区时，允许走向任意可达格；正常情况下只向下一格距离前进。
        if (currentDistance >= 0 && value > currentDistance) continue
        const wx = this.bounds.minX + (cx + 0.5) * this.navCellSize
        const wz = this.bounds.minZ + (cz + 0.5) * this.navCellSize
        const vx = wx - x
        const vz = wz - z
        const len = Math.hypot(vx, vz) || 1
        const dirX = vx / len
        const dirZ = vz / len
        const alignment = 1 - (dirX * directX + dirZ * directZ)
        const score = value + alignment * 0.08
        if (score < bestScore) {
          bestScore = score
          best = index
          bestDirX = dirX
          bestDirZ = dirZ
        }
      }
    }

    if (best >= 0) {
      out.set(bestDirX, 0, bestDirZ)
      return out
    }

    // 距离场尚未覆盖或在凹角处没有下层格时，沿两侧试探，优先选择更接近目标的一侧。
    for (const side of [1, -1]) {
      for (const angle of [Math.PI / 2, Math.PI / 3, (Math.PI * 2) / 3]) {
        const cos = Math.cos(angle)
        const sin = Math.sin(angle)
        const dirX = directX * cos - directZ * sin * side
        const dirZ = directX * sin * side + directZ * cos
        if (!this.segmentBlocked(x, z, x + dirX * 0.9, z + dirZ * 0.9, radius)) {
          out.set(dirX, 0, dirZ)
          return out
        }
      }
    }
    out.set(directX, 0, directZ)
    return out
  }

  /** 视线遮挡检测：从起点到终点是否被建筑/道具挡住 */
  isBlocked(from: THREE.Vector3, to: THREE.Vector3): boolean {
    const delta = to.clone().sub(from)
    const dist = delta.length()
    if (dist < 0.01) return false
    const dir = delta.divideScalar(dist)
    const ray = new THREE.Raycaster(from, dir, 0, dist)
    const hits = ray.intersectObjects(this.shootables, false)
    return hits.length > 0
  }

  update(dt: number, time: number, camera: THREE.PerspectiveCamera, torch = 0.702, bang = 0) {
    this.sky.position.copy(camera.position)
    this.ground?.update(time, camera, this.flashLevel, torch, bang, this)
    // 火焰噪声、闪烁与朝向相机
    for (const fire of this.fires) fire.update(time, camera)
    // 霓虹灯管轻微闪烁
    for (const n of this.neonMats) {
      const glitch = Math.sin(time * 13 + n.seed) > 0.985 ? 0.55 : 1
      n.mat.opacity = n.base * glitch
    }

    // 雨
    const pos = this.rainPositions
    const camX = camera.position.x
    const camZ = camera.position.z
    for (let i = 0; i < this.rainDrawn; i++) {
      let d = this.rainData[i]
      if (!d) continue
      const speed = this.rainSpeeds[i]
      let y = d.y - speed * dt
      let x = d.x + 1.4 * dt
      let z = d.z
      if (y < 0) {
        y = 20 + Math.random() * 6
        x = camX + (Math.random() - 0.5) * 52
        z = camZ + (Math.random() - 0.5) * 62
      }
      // 超出相机范围的雨滴拉回
      if (Math.abs(x - camX) > 30 || Math.abs(z - camZ) > 36) {
        x = camX + (Math.random() - 0.5) * 52
        z = camZ + (Math.random() - 0.5) * 62
      }
      d.x = x
      d.y = y
      d.z = z
      const o = i * 6
      pos[o] = x
      pos[o + 1] = y
      pos[o + 2] = z
      pos[o + 3] = x + 0.07
      pos[o + 4] = y + d.len
      pos[o + 5] = z
    }
    ;(this.rain.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true

    // 闪电
    if (this.lightningT > 0) {
      this.lightningT -= dt
      const t = Math.max(0, this.lightningT)
      const total = 0.55
      const elapsed = total - t
      let f = 0
      if (elapsed < 0.07) f = elapsed / 0.07
      else if (elapsed < 0.14) f = 1 - (elapsed - 0.07) / 0.07 * 0.8
      else if (elapsed < 0.22) f = 0.2 + ((elapsed - 0.14) / 0.08) * 0.8
      else f = Math.max(0, 1 - (elapsed - 0.22) / (total - 0.22)) * (this.reducedLightning ? 0.45 : 1)
      const k = Math.max(0, Math.min(1, f)) * (this.reducedLightning ? 0.55 : 1)
      this.flashLevel = k
      this.hemi.intensity = this.baseHemi + k * 3.2
      this.moon.intensity = this.baseMoon + k * 5.2
      const bg = this.baseBg.clone().lerp(this.flashBg, k * 0.85)
      ;(this.scene.background as THREE.Color).copy(bg)
      if (this.lightningT <= 0) {
        this.hemi.intensity = this.baseHemi
        this.moon.intensity = this.baseMoon
        ;(this.scene.background as THREE.Color).copy(this.baseBg)
      }
    } else {
      this.flashLevel = 0
      this.lightningTimer -= dt
      if (this.lightningTimer <= 0) {
        this.lightningT = 0.55
        const min = this.reducedLightning ? 18 : 7
        const max = this.reducedLightning ? 34 : 16
        this.lightningTimer = min + Math.random() * (max - min)
        this.onThunder?.(0.35 + Math.random() * 1.1)
      }
    }
    // 微微调节雾密度随质量无关，保持氛围
    void lerp
    void this.quality
  }
}
