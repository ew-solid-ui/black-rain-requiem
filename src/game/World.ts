import * as THREE from 'three'
import type { Collider, QualityLevel } from './types'
import {
  createAsphaltTextures,
  createClockTexture,
  createFacadeTextures,
  createFlameTexture,
  createSignTexture,
  createTruckTexture,
} from './textures'

interface Fire {
  planes: THREE.Mesh[]
  light: THREE.PointLight
  base: number
  seed: number
  scale: number
}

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
  bounds = { minX: -7.65, maxX: 7.65, minZ: -40.5, maxZ: 24.5 }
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
  /** 闪电强度 0..1，供感染者着色器同步 */
  flashLevel = 0
  private zombieLampSpots: Array<{ x: number; y: number; z: number; r: number }> = []
  private zombieFlameSpots: Array<{ x: number; y: number; z: number; r: number }> = []
  private flameTex: THREE.Texture
  private rain: THREE.LineSegments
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
    this.flameTex = createFlameTexture()

    scene.background = this.baseBg.clone()
    scene.fog = new THREE.FogExp2(0x070b11, 0.023)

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

    this.buildStreet()
    this.buildBuildings()
    this.buildClockTower()
    this.buildProps()
    this.buildWires()

    const rain = this.buildRain()
    this.rain = rain.line
    this.rainPositions = rain.positions
    this.rainSpeeds = rain.speeds

    this.setQuality('adaptive')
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

  private buildStreet() {
    const asphalt = createAsphaltTextures()
    const groundMat = new THREE.MeshStandardMaterial({
      map: asphalt.map,
      roughnessMap: asphalt.roughnessMap,
      roughness: 0.62,
      metalness: 0.28,
      color: 0xb9c0c8,
    })
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(90, 140), groundMat)
    ground.rotation.x = -Math.PI / 2
    ground.position.set(0, 0, -10)
    ground.receiveShadow = true
    this.scene.add(ground)
    this.shootables.push(ground)

    const sidewalkMat = new THREE.MeshStandardMaterial({ color: 0x3a3d42, roughness: 0.82, metalness: 0.08 })
    for (const side of [-1, 1]) {
      const walk = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.1, 70), sidewalkMat)
      walk.position.set(side * 7.3, 0.05, -8)
      walk.receiveShadow = true
      this.scene.add(walk)
      // 路缘石
      const curb = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, 0.14, 70),
        new THREE.MeshStandardMaterial({ color: 0x55595f, roughness: 0.75 }),
      )
      curb.position.set(side * 6.2, 0.07, -8)
      curb.receiveShadow = true
      this.scene.add(curb)
    }

    // 褪色的路面标线（虚线）
    const lineMat = new THREE.MeshStandardMaterial({ color: 0x8f9092, roughness: 0.8, transparent: true, opacity: 0.34 })
    for (let z = 22; z > -40; z -= 6.2) {
      const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 2.6), lineMat)
      dash.rotation.x = -Math.PI / 2
      dash.position.set(0.1, 0.012, z)
      dash.receiveShadow = true
      this.scene.add(dash)
    }
    // 人行横道
    for (let i = -3; i <= 3; i++) {
      const stripe = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 4.6), lineMat)
      stripe.rotation.x = -Math.PI / 2
      stripe.position.set(i * 1.1, 0.013, 8.5)
      this.scene.add(stripe)
    }
  }

  private buildBuildings() {
    const sideMat = new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: 0.95 })
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x0d0f12, roughness: 1 })
    const pipeMat = new THREE.MeshStandardMaterial({ color: 0x0c0d10, roughness: 0.8, metalness: 0.4 })

    const buildSide = (side: -1 | 1) => {
      let z = 27
      let seed = side === -1 ? 101 : 501
      while (z > -40) {
        seed += 17
        const width = 7.2 + ((seed * 9301 + 49297) % 233280) / 233280 * 3.4
        const height = 11 + (((seed * 4523) % 1000) / 1000) * 9.5
        const depth = 8
        const cx = side * 12.4
        const cz = z - width / 2
        const { map, emissiveMap } = createFacadeTextures(seed)
        const facadeMat = new THREE.MeshStandardMaterial({
          map,
          emissiveMap,
          emissive: 0xffffff,
          emissiveIntensity: 1.25,
          roughness: 0.9,
          metalness: 0.05,
        })
        const mats: THREE.Material[] =
          side === -1
            ? [facadeMat, sideMat, roofMat, sideMat, sideMat, sideMat]
            : [sideMat, facadeMat, roofMat, sideMat, sideMat, sideMat]
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(depth, height, width), mats)
        mesh.position.set(cx, height / 2, cz)
        mesh.castShadow = true
        mesh.receiveShadow = true
        this.scene.add(mesh)
        this.shootables.push(mesh)

        // 屋顶轮廓：水箱 / 烟囱 / 天线
        const rnd = (seed * 16807) % 1000
        if (rnd % 3 === 0) {
          const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 1.8, 10), pipeMat)
          tank.position.set(cx + side * 1.2, height + 1.1, cz + (rnd % 5) * 0.3)
          tank.castShadow = true
          this.scene.add(tank)
        } else if (rnd % 3 === 1) {
          const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.9, 2.2, 0.9), sideMat)
          chimney.position.set(cx - side * 1.6, height + 1.1, cz - 1.2)
          chimney.castShadow = true
          this.scene.add(chimney)
        } else {
          const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 3.2, 5), pipeMat)
          antenna.position.set(cx + side * 0.8, height + 1.6, cz + 1.4)
          this.scene.add(antenna)
        }

        // 立面排水管
        const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, height, 6), pipeMat)
        pipe.position.set(side * 8.34, height / 2, cz - width / 2 + 0.35)
        this.scene.add(pipe)

        // 霓虹招牌
        const hasSign = (seed * 31) % 10 < 8
        if (hasSign) {
          const [name, color, sub] = SIGN_NAMES[this.signIndex++ % SIGN_NAMES.length]
          const vertical = (seed * 7) % 10 < 2
          const tex = createSignTexture(name, color, sub, vertical)
          const mat = new THREE.MeshBasicMaterial({
            map: tex,
            transparent: true,
            toneMapped: false,
            depthWrite: false,
            side: THREE.DoubleSide,
          })
          this.neonMats.push({ mat, base: 1, seed: seed * 1.7 })
          const sw = vertical ? 0.95 : 4.6
          const sh = vertical ? 2.7 : 1.28
          const sign = new THREE.Mesh(new THREE.PlaneGeometry(sw, sh), mat)
          sign.position.set(side * 8.33 - side * 0.02, vertical ? 6.4 : 3.9 + ((seed % 5) * 0.22), cz + (seed % 3 - 1) * 0.8)
          sign.rotation.y = side === -1 ? Math.PI / 2 : -Math.PI / 2
          sign.renderOrder = 2
          this.scene.add(sign)
          if (vertical) {
            // 侧挂竖招，垂直于墙面伸出街面
            sign.position.x = side * (8.1 - 0.55)
            sign.rotation.y = 0
          }
        }
        // 部分店面雨棚
        if ((seed * 13) % 10 < 5) {
          const awning = new THREE.Mesh(
            new THREE.BoxGeometry(0.9, 0.12, width * 0.62),
            new THREE.MeshStandardMaterial({ color: (seed % 2) === 0 ? 0x3c1a1a : 0x1a2c33, roughness: 0.9 }),
          )
          awning.position.set(side * 7.95, 3.15, cz)
          awning.rotation.z = side * 0.18
          awning.castShadow = true
          this.scene.add(awning)
        }

        z -= width + 0.04
      }
    }
    buildSide(-1)
    buildSide(1)

    // 街道尽头的封口建筑
    const endMat = new THREE.MeshStandardMaterial({
      map: createFacadeTextures(913).map,
      emissiveMap: createFacadeTextures(913).emissiveMap,
      emissive: 0xffffff,
      emissiveIntensity: 1.1,
      roughness: 0.92,
    })
    for (const [x, w, h] of [
      [-11.5, 9, 15],
      [11.5, 9, 17],
    ] as const) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, 6), endMat)
      b.position.set(x, h / 2, -46)
      b.castShadow = true
      b.receiveShadow = true
      this.scene.add(b)
      this.shootables.push(b)
    }
    // 纵向侧墙（填缝，防止看穿到虚空）
    const sideWall = new THREE.Mesh(new THREE.BoxGeometry(0.4, 30, 9), sideMat)
    sideWall.position.set(0, 14, -49.5)
    this.scene.add(sideWall)
  }

  private buildClockTower() {
    const stone = new THREE.MeshStandardMaterial({ color: 0x272a2f, roughness: 0.92 })
    const dark = new THREE.MeshStandardMaterial({ color: 0x15171b, roughness: 0.95 })
    const tower = new THREE.Group()

    const base = new THREE.Mesh(new THREE.BoxGeometry(9, 21, 9), stone)
    base.position.y = 10.5
    base.castShadow = true
    base.receiveShadow = true
    tower.add(base)

    const midsection = new THREE.Mesh(new THREE.BoxGeometry(8.2, 1.2, 8.2), dark)
    midsection.position.y = 21.5
    tower.add(midsection)

    const belfry = new THREE.Mesh(new THREE.BoxGeometry(7, 7.5, 7), stone)
    belfry.position.y = 25.4
    belfry.castShadow = true
    tower.add(belfry)

    const spire = new THREE.Mesh(new THREE.ConeGeometry(5.4, 7, 4), dark)
    spire.position.y = 32.6
    spire.rotation.y = Math.PI / 4
    spire.castShadow = true
    tower.add(spire)

    const clockTex = createClockTexture()
    const clockMat = new THREE.MeshBasicMaterial({ map: clockTex, toneMapped: false })
    const face = new THREE.Mesh(new THREE.CircleGeometry(3.15, 40), clockMat)
    face.position.set(0, 25.4, 3.56)
    tower.add(face)
    const faceBack = new THREE.Mesh(new THREE.CircleGeometry(3.15, 40), clockMat)
    faceBack.position.set(0, 25.4, -3.56)
    faceBack.rotation.y = Math.PI
    tower.add(faceBack)
    for (const sx of [-1, 1]) {
      const faceSide = new THREE.Mesh(new THREE.CircleGeometry(3.15, 40), clockMat)
      faceSide.position.set(sx * 3.56, 25.4, 0)
      faceSide.rotation.y = sx * (Math.PI / 2)
      tower.add(faceSide)
    }
    // 钟面微弱暖光
    const clockGlow = new THREE.PointLight(0xffdca3, 16, 34, 1.8)
    clockGlow.position.set(0, 25, 6)
    tower.add(clockGlow)

    // 钟楼底部拱门与窗
    const arch = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 4.2, 0.3),
      new THREE.MeshStandardMaterial({ color: 0x07090c, roughness: 1 }),
    )
    arch.position.set(0, 2.1, 4.56)
    tower.add(arch)
    for (const y of [9, 15]) {
      const win = new THREE.Mesh(
        new THREE.PlaneGeometry(1.1, 2.6),
        new THREE.MeshBasicMaterial({ color: 0xffcf8a, toneMapped: false }),
      )
      win.position.set(0, y, 4.56)
      tower.add(win)
    }

    tower.position.set(0, 0, -47.2)
    this.scene.add(tower)
    this.registerShootable(tower)
    this.addCollider(-4.6, 4.6, -52, -42.4)
  }

  private addFire(pos: THREE.Vector3, scale: number, intensity: number, distance: number) {
    const group = new THREE.Group()
    group.position.copy(pos)
    const planes: THREE.Mesh[] = []
    for (let i = 0; i < 3; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: this.flameTex,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        toneMapped: false,
        opacity: 0.9,
      })
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.15 * scale, 1.7 * scale), mat)
      mesh.position.set((i - 1) * 0.36 * scale, (0.55 + i * 0.14) * scale, (i % 2) * 0.22 * scale)
      mesh.renderOrder = 3
      planes.push(mesh)
      group.add(mesh)
    }
    const light = new THREE.PointLight(0xff7b29, intensity, distance, 1.8)
    light.position.set(0, 1.1 * scale, 0)
    group.add(light)
    this.scene.add(group)
    this.fires.push({ planes, light, base: intensity, seed: Math.random() * 20, scale })
    this.zombieFlameSpots.push({ x: pos.x, y: pos.y + 1.1 * scale, z: pos.z, r: 3.6 * scale })
  }

  /** 把场景中的火焰与路灯光源同步进感染者着色器（对应原版 blaze / lamp） */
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

  private createCar(x: number, z: number, rotY: number, burning: boolean, color = 0x1b1c1f) {
    const car = new THREE.Group()
    const char = new THREE.MeshStandardMaterial({ color, roughness: 0.68, metalness: 0.45 })
    const glass = new THREE.MeshStandardMaterial({ color: 0x0a0e13, roughness: 0.25, metalness: 0.7 })
    const tire = new THREE.MeshStandardMaterial({ color: 0x0b0b0c, roughness: 0.95 })

    const body = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.56, 4.15), char)
    body.position.y = 0.64
    body.castShadow = true
    body.receiveShadow = true
    car.add(body)

    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.52, 2.05), char)
    cabin.position.set(0, 1.14, -0.12)
    cabin.castShadow = true
    car.add(cabin)

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.4, 0.06), glass)
    windshield.position.set(0, 1.14, 0.95)
    windshield.rotation.x = -0.42
    car.add(windshield)
    const rearGlass = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.38, 0.06), glass)
    rearGlass.position.set(0, 1.14, -1.18)
    rearGlass.rotation.x = 0.42
    car.add(rearGlass)

    for (const wx of [-0.92, 0.92]) {
      for (const wz of [-1.35, 1.35]) {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.24, 12), tire)
        wheel.rotation.z = Math.PI / 2
        wheel.position.set(wx, 0.34, wz)
        wheel.castShadow = true
        car.add(wheel)
      }
    }
    // 车头灯残骸
    const lampMat = new THREE.MeshStandardMaterial({ color: 0x3c3f42, roughness: 0.4, metalness: 0.7 })
    for (const lx of [-0.62, 0.62]) {
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.08), lampMat)
      lamp.position.set(lx, 0.68, 2.08)
      car.add(lamp)
    }

    car.position.set(x, 0, z)
    car.rotation.y = rotY
    this.scene.add(car)
    this.registerShootable(car)
    this.addColliderFromObject(car, 0.05)
    if (burning) {
      this.addFire(new THREE.Vector3(x, 1.28, z - 0.3), 1.35, 30, 22)
    }
  }

  private createTruck(x: number, z: number, rotY: number) {
    const truck = new THREE.Group()
    const olive = new THREE.MeshStandardMaterial({ color: 0x39422f, roughness: 0.82, metalness: 0.2 })
    const darkOlive = new THREE.MeshStandardMaterial({ color: 0x2a3122, roughness: 0.88, metalness: 0.15 })
    const tire = new THREE.MeshStandardMaterial({ color: 0x0b0b0c, roughness: 0.95 })
    const glass = new THREE.MeshStandardMaterial({ color: 0x0c1116, roughness: 0.25, metalness: 0.65 })

    const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.34, 6.8), darkOlive)
    chassis.position.y = 0.72
    chassis.castShadow = true
    truck.add(chassis)

    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.55, 2.1), olive)
    cab.position.set(0, 1.62, 2.15)
    cab.castShadow = true
    cab.receiveShadow = true
    truck.add(cab)

    const hood = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.86, 1.25), olive)
    hood.position.set(0, 1.12, 3.62)
    hood.castShadow = true
    truck.add(hood)

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.62, 0.06), glass)
    windshield.position.set(0, 1.86, 3.22)
    windshield.rotation.x = -0.16
    truck.add(windshield)

    const cargo = new THREE.Mesh(new THREE.BoxGeometry(2.42, 2.25, 4.35), olive)
    cargo.position.set(0, 1.96, -1.05)
    cargo.castShadow = true
    cargo.receiveShadow = true
    truck.add(cargo)

    // 货箱帆布（07 编号）
    const canvasTex = createTruckTexture()
    const canvasMat = new THREE.MeshStandardMaterial({ map: canvasTex, roughness: 0.9 })
    for (const sx of [-1.22, 1.22]) {
      const side = new THREE.Mesh(new THREE.PlaneGeometry(3.9, 1.75), canvasMat)
      side.position.set(sx, 2.02, -1.05)
      side.rotation.y = sx > 0 ? Math.PI / 2 : -Math.PI / 2
      truck.add(side)
    }

    for (const wz of [2.5, -0.35, -2.15]) {
      for (const wx of [-1.06, 1.06]) {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.34, 14), tire)
        wheel.rotation.z = Math.PI / 2
        wheel.position.set(wx, 0.5, wz)
        wheel.castShadow = true
        truck.add(wheel)
      }
    }
    // 前保险杠
    const bumper = new THREE.Mesh(new THREE.BoxGeometry(2.25, 0.22, 0.2), darkOlive)
    bumper.position.set(0, 0.72, 4.25)
    truck.add(bumper)

    truck.position.set(x, 0, z)
    truck.rotation.y = rotY
    this.scene.add(truck)
    this.registerShootable(truck)
    this.addColliderFromObject(truck, 0.08)
  }

  private createBarrel(x: number, z: number, color: number, burning = false) {
    const g = new THREE.Group()
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(0.34, 0.34, 0.96, 14),
      new THREE.MeshStandardMaterial({ color, roughness: 0.62, metalness: 0.55 }),
    )
    body.position.y = 0.48
    body.castShadow = true
    body.receiveShadow = true
    g.add(body)
    for (const ry of [0.24, 0.72]) {
      const ring = new THREE.Mesh(
        new THREE.CylinderGeometry(0.355, 0.355, 0.05, 14),
        new THREE.MeshStandardMaterial({ color: 0x16171a, roughness: 0.5, metalness: 0.7 }),
      )
      ring.position.y = ry
      g.add(ring)
    }
    g.position.set(x, 0, z)
    g.rotation.y = x * 1.7
    this.scene.add(g)
    this.registerShootable(g)
    this.addCollider(x - 0.36, x + 0.36, z - 0.36, z + 0.36)
    if (burning) this.addFire(new THREE.Vector3(x, 1.02, z), 0.8, 16, 14)
  }

  private createBarrier(x: number, z: number, rotY: number, len = 2.3) {
    const g = new THREE.Group()
    const mat = new THREE.MeshStandardMaterial({ color: 0x585c61, roughness: 0.88 })
    const base = new THREE.Mesh(new THREE.BoxGeometry(len, 0.86, 0.52), mat)
    base.position.y = 0.43
    base.castShadow = true
    base.receiveShadow = true
    g.add(base)
    const top = new THREE.Mesh(
      new THREE.BoxGeometry(len * 0.92, 0.2, 0.4),
      new THREE.MeshStandardMaterial({ color: 0x6a6e73, roughness: 0.86 }),
    )
    top.position.y = 0.94
    top.castShadow = true
    g.add(top)
    // 警示条纹
    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(len * 0.8, 0.2, 0.03),
      new THREE.MeshStandardMaterial({ color: 0x9c7a22, roughness: 0.7, emissive: 0x2a1e06, emissiveIntensity: 0.6 }),
    )
    stripe.position.set(0, 0.5, 0.27)
    g.add(stripe)
    g.position.set(x, 0, z)
    g.rotation.y = rotY
    this.scene.add(g)
    this.registerShootable(g)
    this.addColliderFromObject(g, 0.05)
  }

  private createRubble(x: number, z: number, seed: number) {
    const mat = new THREE.MeshStandardMaterial({ color: 0x33363b, roughness: 0.95 })
    const mat2 = new THREE.MeshStandardMaterial({ color: 0x1d1f23, roughness: 1 })
    let s = seed
    const rnd = () => {
      s = (s * 9301 + 49297) % 233280
      return s / 233280
    }
    for (let i = 0; i < 7; i++) {
      const r = 0.14 + rnd() * 0.34
      const mesh = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), i % 3 === 0 ? mat2 : mat)
      mesh.position.set(x + (rnd() - 0.5) * 1.9, r * 0.62, z + (rnd() - 0.5) * 1.9)
      mesh.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3)
      mesh.castShadow = true
      mesh.receiveShadow = true
      this.scene.add(mesh)
      this.shootables.push(mesh)
    }
  }

  private createLamp(x: number, z: number, side: -1 | 1, withLight: boolean) {
    const metal = new THREE.MeshStandardMaterial({ color: 0x101215, roughness: 0.6, metalness: 0.7 })
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.11, 5.7, 8), metal)
    pole.position.set(x, 2.85, z)
    pole.castShadow = true
    this.scene.add(pole)
    this.shootables.push(pole)

    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.08, 0.08), metal)
    arm.position.set(x - side * 0.5, 5.62, z)
    this.scene.add(arm)

    const head = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.14, 0.28),
      new THREE.MeshBasicMaterial({ color: 0xffd9a0, toneMapped: false }),
    )
    head.position.set(x - side * 1.02, 5.55, z)
    this.scene.add(head)

    if (withLight) {
      const light = new THREE.PointLight(0xffc07a, 20, 17, 1.9)
      light.position.set(x - side * 1.02, 5.3, z)
      this.scene.add(light)
      this.zombieLampSpots.push({ x: x - side * 1.02, y: 5.3, z, r: 5 })
      // 柔和的地面光斑（用发光平面模拟湿地反光）
      const pool = new THREE.Mesh(
        new THREE.CircleGeometry(2.2, 24),
        new THREE.MeshBasicMaterial({
          color: 0xffb56a,
          transparent: true,
          opacity: 0.06,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      )
      pool.rotation.x = -Math.PI / 2
      pool.position.set(x - side * 0.8, 0.02, z)
      this.scene.add(pool)
    }
  }

  private buildProps() {
    // 军卡 07
    this.createTruck(5.15, 13.4, 0.05)

    // 燃烧的轿车残骸
    this.createCar(-4.5, 2.2, 0.16, true, 0x1d1c1b)
    this.createCar(4.75, -7.2, -0.1, false, 0x1a2229)
    this.createCar(-4.9, -27.5, 0.08, false, 0x241c1c)

    // 燃烧油桶
    this.createBarrel(-5.9, -12.8, 0x5a2a22, true)
    this.createBarrel(6.05, -21.5, 0x47231d, true)
    this.createBarrel(-6.1, -31.5, 0x27364a, false)
    this.createBarrel(4.2, 21.2, 0x4a3220, false)

    // 混凝土路障
    this.createBarrier(-2.6, -6.4, 0.18)
    this.createBarrier(2.4, -16.5, -0.14)
    this.createBarrier(-0.4, -25.2, 0.08, 2.8)
    this.createBarrier(2.9, 18.2, -0.2, 2.1)
    this.createBarrier(-2.8, 10.4, 0.1, 2.1)

    // 瓦砾堆
    this.createRubble(-6.4, 18.8, 11)
    this.createRubble(6.3, 0.4, 23)
    this.createRubble(-6.2, -20.5, 37)
    this.createRubble(6.2, -33.4, 53)
    this.createRubble(3.4, -37.5, 71)

    // 路灯
    this.createLamp(-7.55, 15.5, -1, true)
    this.createLamp(7.55, 4.2, 1, true)
    this.createLamp(-7.55, -9.5, -1, true)
    this.createLamp(7.55, -25.8, 1, true)
    this.createLamp(-7.55, -27.2, -1, false)
    this.createLamp(7.55, 17.2, 1, false)
  }

  private buildWires() {
    const wireMat = new THREE.LineBasicMaterial({ color: 0x050607, transparent: true, opacity: 0.9 })
    const spans: Array<[THREE.Vector3, THREE.Vector3]> = [
      [new THREE.Vector3(-7.0, 5.7, 15.5), new THREE.Vector3(7.0, 5.4, 4.2)],
      [new THREE.Vector3(7.0, 5.4, 4.2), new THREE.Vector3(-7.0, 5.5, -9.5)],
      [new THREE.Vector3(-7.0, 5.5, -9.5), new THREE.Vector3(7.0, 5.6, -25.8)],
      [new THREE.Vector3(-7.0, 5.7, 15.5), new THREE.Vector3(-7.0, 5.5, -9.5)],
      [new THREE.Vector3(7.0, 5.4, 4.2), new THREE.Vector3(7.0, 5.6, -25.8)],
    ]
    for (const [a, b] of spans) {
      const mid = a.clone().add(b).multiplyScalar(0.5)
      mid.y -= 0.75
      const curve = new THREE.QuadraticBezierCurve3(a, mid, b)
      const pts = curve.getPoints(18)
      const geo = new THREE.BufferGeometry().setFromPoints(pts)
      this.scene.add(new THREE.Line(geo, wireMat))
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

  setQuality(q: QualityLevel) {
    this.quality = q
    const count =
      q === 'performance' ? 2600 : q === 'adaptive' ? 4300 : q === 'high' ? 5400 : MAX_RAIN
    this.rainDrawn = Math.min(MAX_RAIN, count)
    this.rain.geometry.setDrawRange(0, this.rainDrawn * 2)
    const maxPlanes = q === 'performance' ? 2 : 3
    for (const fire of this.fires) {
      fire.planes.forEach((p, i) => {
        p.visible = i < maxPlanes
      })
    }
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
      z + radius > this.bounds.maxZ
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
        this.navBlocked[z * this.navCols + x] = this.colliders.some(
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

  update(dt: number, time: number, camera: THREE.Camera) {
    // 火焰闪烁 + 广告牌朝向相机
    for (const fire of this.fires) {
      const flick =
        0.72 + 0.16 * Math.sin(time * 11.3 + fire.seed) + 0.12 * Math.sin(time * 23.7 + fire.seed * 2.1)
      fire.light.intensity = fire.base * flick
      fire.planes.forEach((plane, i) => {
        plane.quaternion.copy(camera.quaternion)
        plane.rotateZ(Math.sin(time * 5.2 + i * 1.7 + fire.seed) * 0.08)
        const s = 1 + Math.sin(time * 9.4 + i * 2.3 + fire.seed) * 0.12
        plane.scale.set(s, 0.9 + (s - 1) * 1.6 + 0.12, 1)
        ;(plane.material as THREE.MeshBasicMaterial).opacity = 0.72 + 0.24 * flick
      })
    }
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
