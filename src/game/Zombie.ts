import * as THREE from 'three'
import type { World } from './World'
import { createZombieRig, ZOMBIE_STYLE_COUNT, type ZombieStyle } from './zombieAnatomy'

export interface ZombieHooks {
  onAttack: (zombie: Zombie, damage: number) => void
  onGrowl: (zombie: Zombie) => void
  onKilled: (zombie: Zombie, headshot: boolean) => void
}

type ZombieState = 'chase' | 'attack' | 'stagger' | 'dead'

export interface ZombieSpawnOptions {
  hp: number
  speed: number
  scale?: number
  variant?: number
  damage?: number
}

const TAU = Math.PI * 2
const sat = (t: number) => Math.min(1, Math.max(t, 0))
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const smooth = (t: number) => t * t * (3 - 2 * t)
const limit = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x))

function yawDelta(from: number, to: number) {
  let d = (to - from) % TAU
  if (d > Math.PI) d -= TAU
  if (d < -Math.PI) d += TAU
  return d
}

/* 原版感染者脚下的柔和落影 */
let shadowLobeMat: THREE.MeshBasicMaterial | null = null
function getShadowLobe() {
  if (shadowLobeMat) return shadowLobeMat
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 128
  const g = c.getContext('2d')!
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64)
  for (const [v, a] of [
    [0, 0.95],
    [0.23, 0.73],
    [0.53, 0.34],
    [1, 0],
  ]) {
    grad.addColorStop(v, 'rgba(0,0,0,' + a + ')')
  }
  g.fillStyle = grad
  g.fillRect(0, 0, 128, 128)
  const map = new THREE.CanvasTexture(c)
  shadowLobeMat = new THREE.MeshBasicMaterial({
    map,
    transparent: true,
    depthWrite: false,
    opacity: 0.86,
    toneMapped: false,
  })
  return shadowLobeMat
}

const shadowPlane = new THREE.PlaneGeometry(1, 1)
const ray = new THREE.Ray()
const sphere = new THREE.Sphere()
const hitPoint = new THREE.Vector3()
const zoneA = new THREE.Vector3()

export class Zombie {
  readonly group: THREE.Group
  /** 由原版骷髅 / 脊椎骨骼矩阵每帧更新的命中点 */
  readonly head = new THREE.Vector3()
  readonly chest = new THREE.Vector3()

  hp: number
  maxHp: number
  speed: number
  scaleFactor: number
  attackDamage: number
  state: ZombieState = 'chase'
  dead = false
  removable = false
  yaw = 0
  readonly style: ZombieStyle

  private bones: Record<string, THREE.Bone>
  private body: THREE.SkinnedMesh
  private support: number[]
  private x: number
  private z: number
  private dir: number
  private phase: number
  private offset: number
  private hand: -1 | 1
  private lean: number
  private fall: -1 | 1
  private lastX?: number
  private lastZ?: number
  private attack = 0
  private hit = 0
  private stun = 0
  private cool: number
  private corpse = 0
  private hurt = false
  private growlTimer: number
  private knock = new THREE.Vector3()
  private tmpPos = new THREE.Vector3()
  private navDir = new THREE.Vector3()
  private vtmp = new THREE.Vector3()
  private blockedTime = 0
  private detourTime = 0
  private detourSide: -1 | 1 = 1

  constructor(scene: THREE.Scene, x: number, z: number, opts: ZombieSpawnOptions) {
    this.x = x
    this.z = z
    const variant = opts.variant ?? Math.floor(Math.random() * 1000)
    const style = (((variant % ZOMBIE_STYLE_COUNT) + ZOMBIE_STYLE_COUNT) % ZOMBIE_STYLE_COUNT) as ZombieStyle
    this.style = style

    const rig = createZombieRig(style)
    this.group = rig.root
    this.bones = rig.bones
    this.body = rig.body
    this.support = rig.body.geometry.userData.support as number[]

    const s = opts.scale ?? 0.91 + Math.random() * 0.195
    this.scaleFactor = s
    this.group.scale.set(s * (0.9 + Math.random() * 0.21), s, s)
    this.group.position.set(x, 0, z)

    // 落影
    const shade = new THREE.Mesh(shadowPlane, getShadowLobe())
    shade.scale.set(1.05, 1.74, 1)
    shade.rotation.x = -Math.PI / 2
    shade.position.set(0, 0.024, -0.16)
    shade.renderOrder = 0
    this.group.add(shade)

    this.hp = opts.hp
    this.maxHp = opts.hp
    this.speed = opts.speed
    this.attackDamage = opts.damage ?? 11

    this.dir = Math.random() * TAU
    this.yaw = this.dir
    this.group.rotation.y = this.dir
    this.phase = Math.random() * TAU
    this.offset = Math.random() * 5
    this.cool = 0.1 + Math.random() * 1
    this.hand = Math.random() < 0.5 ? -1 : 1
    this.lean = -0.24 + Math.random() * 0.48
    this.fall = Math.random() < 0.5 ? -1 : 1
    this.growlTimer = 1 + Math.random() * 3

    scene.add(this.group)
    this.animate(0, 0, 0.6, 0.75)
  }

  get position() {
    return this.group.position
  }

  /** 死亡后经过的时间，供上层清理超量的尸体 */
  get corpseAge() {
    return this.corpse
  }

  update(
    dt: number,
    time: number,
    playerPos: THREE.Vector3,
    zombies: Zombie[],
    world: World,
    hooks: ZombieHooks,
  ) {
    this.hit = Math.max(0, this.hit - dt * 5.71)

    if (this.dead) {
      this.corpse += dt
      if (this.corpse > 6) {
        this.removable = true
        return
      }
      if (this.corpse < 1.32) this.animate(dt, time, 0, 0)
      else if (this.corpse > 4.35) this.group.position.y -= dt * 0.5
      return
    }

    this.stun = Math.max(0, this.stun - dt)
    this.cool -= dt

    const dx = playerPos.x - this.x
    const dz = playerPos.z - this.z
    const d = Math.max(0.01, Math.hypot(dx, dz))
    const ang = Math.atan2(dx, dz)

    // 靠近时随机嘶吼
    this.growlTimer -= dt
    if (this.growlTimer <= 0) {
      this.growlTimer = 2.6 + Math.random() * 5.5
      if (d < 20) hooks.onGrowl(this)
    }

    const radius = 0.293 * this.scaleFactor
    world.getSteeringDirection(this.x, this.z, playerPos.x, playerPos.z, radius, this.navDir)
    const moveAng = Math.atan2(this.navDir.x, this.navDir.z)
    const faceMovement = d > 1.45 && this.attack === 0 && this.stun <= 0 && this.navDir.lengthSq() > 0.001
    const desiredAng = faceMovement ? moveAng : ang

    let v = this.speed
    const diff = yawDelta(this.dir, desiredAng)
    this.dir += diff * Math.min(1, dt * 6.44)
    this.yaw = this.dir

    // 进入扑抓
    if (
      d < 1.53 &&
      this.cool < 0 &&
      this.attack === 0 &&
      this.stun <= 0 &&
      Math.abs(yawDelta(this.dir, ang)) < 0.82
    ) {
      this.attack = 1
      this.cool = 1.28 + Math.random() * 0.48
      this.hurt = false
      this.state = 'attack'
      hooks.onGrowl(this)
    }

    if (this.attack > 0) {
      this.attack = Math.max(0, this.attack - dt * 1.76)
      v *= 0.33
      if (!this.hurt && this.attack < 0.54) {
        this.hurt = true
        if (d < 1.74) hooks.onAttack(this, this.attackDamage)
      }
      if (this.attack === 0) this.state = 'chase'
    }

    if (this.stun > 0) {
      v = 0
      this.state = 'stagger'
    } else if (this.attack === 0) {
      this.state = 'chase'
    }

    // 步态随身体起伏调速，贴近玩家时收步
    v *= 0.864 + 0.174 * Math.sin(this.phase * 2)
    if (d < 1.02) v *= sat((d - 0.68) * 2.88)
    v *= Math.max(0.16, Math.cos(diff))

    const nx = dx / d
    const nz = dz / d
    let driveX = this.stun > 0 ? 0 : this.navDir.x * v
    let driveZ = this.stun > 0 ? 0 : this.navDir.z * v

    // 连续被尸群或凹角卡住时，短暂向侧面绕行；攻击、眩晕和近身纠缠时不抢占移动。
    const canDetour = this.attack === 0 && this.stun <= 0 && d > 1.35
    if (this.detourTime > 0 && canDetour) {
      this.detourTime -= dt
      const sideX = -this.navDir.z * this.detourSide
      const sideZ = this.navDir.x * this.detourSide
      const detourX = this.navDir.x * 0.35 + sideX * 0.94
      const detourZ = this.navDir.z * 0.35 + sideZ * 0.94
      const detourLength = Math.hypot(detourX, detourZ) || 1
      const candidateX = this.x + (detourX / detourLength) * 0.7
      const candidateZ = this.z + (detourZ / detourLength) * 0.7
      if (world.isCircleFree(candidateX, candidateZ, radius)) {
        const detourSpeed = Math.max(v, this.speed * 0.58)
        driveX = (detourX / detourLength) * detourSpeed
        driveZ = (detourZ / detourLength) * detourSpeed
      }
    }

    let ax = driveX + this.knock.x
    let az = driveZ + this.knock.z

    for (const other of zombies) {
      if (other === this || other.dead) continue
      const fx = this.x - other.x
      const fz = this.z - other.z
      if (Math.abs(fx) > 0.88 || Math.abs(fz) > 0.88) continue
      const dist = Math.max(0.02, Math.hypot(fx, fz))
      const push = Math.max(0, 0.69 - dist) * 4.5 / dist
      ax += fx * push
      az += fz * push
    }
    if (d < 0.76) {
      ax -= nx * (0.76 - d) * 15
      az -= nz * (0.76 - d) * 15
    }

    const oldX = this.x
    const oldZ = this.z
    const intendedX = ax * dt
    const intendedZ = az * dt
    const pos = this.tmpPos
    pos.set(oldX + intendedX, 0, oldZ + intendedZ)
    world.resolveCircle(pos, radius)
    const moved = Math.hypot(pos.x - oldX, pos.z - oldZ)
    const intended = Math.hypot(intendedX, intendedZ)
    if (intended > 0.004 && moved < intended * 0.18) {
      this.blockedTime += dt
    } else {
      this.blockedTime = Math.max(0, this.blockedTime - dt * 2)
    }
    if (this.blockedTime > 0.38 && this.detourTime <= 0) {
      this.detourTime = 0.55 + Math.random() * 0.3
      this.detourSide = Math.random() < 0.5 ? -1 : 1
      this.blockedTime = 0
    }

    this.x = pos.x
    this.z = pos.z
    this.knock.multiplyScalar(Math.max(0, 1 - 7 * dt))

    this.animate(dt, time, v, 1)
  }

  /** 移植自原版 actors.js 的 animateEnemy */
  private animate(dt: number, t: number, speed: number, alert: number) {
    const b = this.bones
    const style = this.style
    const travel = Math.hypot(this.x - (this.lastX ?? this.x), this.z - (this.lastZ ?? this.z)) / this.scaleFactor
    this.lastX = this.x
    this.lastZ = this.z

    const rate = sat(speed * 0.92)
    const sprint = sat((speed - 1.45) * 0.65)
    const planted = 0.614 - sprint * 0.161
    const stepLen = (0.287 + 0.218 * rate + 0.18 * sprint) * (style === 2 ? 0.93 : 1)
    this.phase += (TAU * Math.min(0.25, travel) * planted) / stepLen

    const f = this.phase
    const w = Math.sin(f)
    const l = Math.sin(t * 1.84 + this.offset)
    const v = Math.sin(this.attack * Math.PI)
    const recoil = this.hit
    const fall = smooth(sat((this.corpse - 0.12) * 1.28))
    const down = smooth(sat((this.corpse - 0.21) * 1.41))
    const collapse = Math.sin(fall * Math.PI)
    const bob = 0.021 * rate * Math.cos(f * 2 - 0.86)
    const limp = this.lean * 0.055 * w
    const height = 0.854 - bob + 0.006 * l - 0.023 * sprint + limp - 0.026 * rate
    const sway = 0.038 * rate * Math.sin(f - 0.32)
    const jolt = Math.pow(0.5 + 0.5 * Math.sin(3.42 * t + 1.83 * this.offset), 11)
    const lean =
      0.241 +
      0.037 * style +
      0.058 * l +
      0.089 * rate +
      0.164 * sprint +
      0.023 * Math.sin(2 * f) +
      0.42 * v -
      0.374 * recoil
    const look = 0.107 * Math.sin(t * 0.86 + this.offset) + 0.146 * jolt + this.lean * 0.42
    const drop = 1 - down

    this.group.position.set(this.x, 0, this.z)
    this.group.rotation.y = this.dir

    b.pelvis.position.y = lerp(height, 0.166, fall) - 0.048 * collapse
    b.pelvis.position.z = -0.32 * fall
    b.pelvis.rotation.set(
      -1.38 * down + 0.21 * collapse,
      0.096 * w * rate + 0.07 * collapse,
      0.93 * sway + down * 0.173 * this.fall,
    )
    b.spine.rotation.set(
      lean * drop - 0.127 * down + 0.55 * collapse,
      -0.198 * w * rate + 0.29 * recoil * this.fall + 0.164 * down,
      -sway + this.lean * 0.26 + 0.064 * Math.sin(f * 0.74) + fall * 0.23 * this.fall,
    )
    b.neck.rotation.set((0.115 + 0.05 * l - 0.087 * v) * drop, look * 0.36, this.lean * 0.21 + 0.042 * l)
    b.skull.rotation.set(
      (-lean * 0.77 - 0.113 - 0.055 * Math.sin(t * 2 + this.offset) + 0.117 * jolt - 0.26 * recoil) * drop +
        0.22 * fall,
      0.143 * w * rate + look * 0.67 - 0.066 * v,
      this.lean * 0.58 + 0.075 * l + 0.086 * jolt + 0.117 * fall,
    )
    b.jaw.rotation.x =
      (0.021 +
        0.035 * style +
        0.037 * (1 + Math.sin(t * 2.16 + f * 0.11)) +
        0.114 * alert +
        0.241 * v +
        0.077 * jolt) *
        drop +
      0.114 * fall

    for (const side of [-1, 1] as const) {
      const ph = (f / TAU + (side > 0 ? 0.5 : 0)) % 1
      const phase = ph < planted ? ph / planted : (ph - planted) / (1 - planted)
      const airborne = ph >= planted ? Math.sin(phase * Math.PI) : 0
      const drag = side === this.hand ? 0.76 : 1
      const z = (0.5 - (ph < planted ? phase : 1 - smooth(phase))) * stepLen * sat(speed * 4) - 0.033
      const lift = airborne * airborne * (0.131 + 0.17 * sprint) * rate * drag
      const h = Math.max(0.3, height - 0.108 - lift)
      let knee = Math.acos(
        limit((h * h + z * z - 0.439 * 0.439 - 0.36 * 0.36) / (0.878 * 0.36), -0.98, 0.997),
      )
      let thigh = Math.atan2(-z, h) - Math.atan2(0.36 * Math.sin(knee), 0.439 + 0.36 * Math.cos(knee))
      const heel = airborne * (0.441 + 0.531 * sprint) * rate * (1 - phase * 1.37)
      if (fall > 0) {
        const rise = Math.max(0.01, b.pelvis.position.y - 0.108 - 0.015 * fall)
        const slide = lerp(z, side === this.fall ? 0.696 : 0.794, fall)
        knee = Math.acos(
          limit((rise * rise + slide * slide - 0.439 * 0.439 - 0.36 * 0.36) / (0.878 * 0.36), -0.98, 0.997),
        )
        thigh =
          Math.atan2(-slide, rise) -
          Math.atan2(0.36 * Math.sin(knee), 0.439 + 0.36 * Math.cos(knee)) -
          b.pelvis.rotation.x
      }
      b['thigh' + side].rotation.set(thigh, side * 0.069, side * (0.067 + 0.073 * fall))
      b['knee' + side].rotation.set(knee, 0, side * 0.013)
      b['foot' + side].rotation.set((heel - thigh - knee - 0.015) * drop + 0.125 * fall, side * 0.073, side * 0.054 * drop)

      const reach = (side === this.hand ? 1.208 : 0.415) * alert
      const cycle = Math.sin(f + side * 0.25 + 0.4) * side
      const hanging = 0.145 * Math.sin(t * 1.43 + this.offset + side * 1.45)
      const grab = reach * (0.808 + 0.19 * Math.sin(t * 1.56 + side)) + 0.062 * style + v * (1.22 - reach * 0.66)
      b['clavicle' + side].rotation.set(
        -0.116 * grab,
        -side * (0.26 * grab + 0.074 * cycle),
        side * (0.094 * grab + 0.047 * l),
      )
      b['shoulder' + side].rotation.set(
        (-0.165 - grab + cycle * (0.094 + 0.321 * rate) + hanging) * drop + 0.56 * recoil + 0.285 * fall,
        side * (0.123 + 0.147 * cycle),
        side * (0.155 + 0.052 * l + 0.27 * recoil + 0.11 * v + 0.843 * fall),
      )
      b['elbow' + side].rotation.set(
        -0.187 -
          0.266 * reach -
          0.125 * Math.cos(f * 0.81 + side) -
          0.231 * sprint -
          0.17 * v -
          0.328 * collapse,
        -side * 0.094,
        side * (0.081 + 0.095 * l),
      )
      b['wrist' + side].rotation.set(
        0.17 + 0.114 * l + 0.173 * reach - 0.253 * v,
        side * (0.14 + 0.21 * reach + 0.15 * cycle),
        side * (0.061 + 0.137 * Math.sin(t * 1.23 + side)),
      )
    }

    // 只刷新命中点依赖的祖先链；整棵骨骼树由渲染器在绘制前统一更新。
    b.skull.updateWorldMatrix(true, false)
    b.spine.updateWorldMatrix(true, false)
    if (fall > 0) {
      // 倒地时用包络顶点把身体压在地面上
      const mesh = this.body
      const attr = mesh.geometry.attributes.position as THREE.BufferAttribute
      let low = 1
      for (const id of this.support) {
        this.vtmp.fromBufferAttribute(attr, id)
        mesh.applyBoneTransform(id, this.vtmp)
        low = Math.min(low, this.vtmp.y)
      }
      if (low < -0.003) {
        b.pelvis.position.y -= low + 0.003
        this.group.updateMatrixWorld()
      }
    }

    this.head.set(0, 0.116, 0.026).applyMatrix4(b.skull.matrixWorld)
    this.chest.set(0, 0.324, 0.046).applyMatrix4(b.spine.matrixWorld)
  }

  damage(amount: number, headshot: boolean, dir: THREE.Vector3, hooks: ZombieHooks): boolean {
    if (this.dead) return false
    this.hp -= amount
    this.hit = 1
    this.knock.addScaledVector(dir, headshot ? 2.2 : 1.2)
    if (this.hp <= 0) {
      this.dead = true
      this.state = 'dead'
      this.attack = 0
      this.stun = 0
      this.corpse = 0
      hooks.onKilled(this, headshot)
      return true
    }
    if (headshot || Math.random() < 0.53) {
      this.stun = 0.173
      this.attack = 0
      this.state = 'chase'
    }
    return false
  }

  shove(from: THREE.Vector3) {
    if (this.dead) return
    const dx = this.x - from.x
    const dz = this.z - from.z
    const d = Math.hypot(dx, dz) || 1
    this.knock.add(new THREE.Vector3((dx / d) * 8.5, 0, (dz / d) * 8.5))
    this.stun = Math.max(this.stun, 0.936)
    this.attack = 0
    this.state = 'chase'
    this.cool = 0.7
  }

  /** 原版命中区域：头 / 胸 / 颈 / 骨盆 / 四肢骨骼包围球 */
  raycast(origin: THREE.Vector3, dir: THREE.Vector3): ZombieRayHit | null {
    if (this.dead) return null
    ray.set(origin, dir)
    const s = this.scaleFactor
    let best: ZombieRayHit | null = null
    const zone = (cx: number, cy: number, cz: number, radius: number, head: boolean) => {
      sphere.center.set(cx, cy, cz)
      sphere.radius = radius * s
      if (!ray.intersectSphere(sphere, hitPoint)) return
      const dist = origin.distanceTo(hitPoint)
      if (!best || dist < best.dist) {
        best = { zombie: this, dist, head, point: hitPoint.clone() }
      }
    }

    zone(this.head.x, this.head.y, this.head.z, 0.17, true)
    zone(this.chest.x, this.chest.y, this.chest.z, 0.248, false)
    zoneA.copy(this.chest).lerp(this.head, 0.41)
    zone(zoneA.x, zoneA.y, zoneA.z, 0.224, false)
    zone(this.x, s * 1.077, this.z, 0.214, false)
    for (const side of [-1, 1] as const) {
      zoneA.set(0, -0.32, 0).applyMatrix4(this.bones['thigh' + side].matrixWorld)
      zone(zoneA.x, zoneA.y, zoneA.z, 0.145, false)
      zoneA.set(0, -0.191, 0.015).applyMatrix4(this.bones['knee' + side].matrixWorld)
      zone(zoneA.x, zoneA.y, zoneA.z, 0.148, false)
      zoneA.set(0, -0.085, 0).applyMatrix4(this.bones['shoulder' + side].matrixWorld)
      zone(zoneA.x, zoneA.y, zoneA.z, 0.112, false)
    }
    return best
  }

  dispose(scene: THREE.Scene) {
    scene.remove(this.group)
    this.body.skeleton.dispose()
  }
}

export interface ZombieRayHit {
  zombie: Zombie
  dist: number
  head: boolean
  point: THREE.Vector3
}

/** 射线与感染者碰撞区域求交 */
export function intersectZombie(
  zombie: Zombie,
  origin: THREE.Vector3,
  dir: THREE.Vector3,
): ZombieRayHit | null {
  return zombie.raycast(origin, dir)
}
