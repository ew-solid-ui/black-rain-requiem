import * as THREE from 'three'
import type { Input } from './Input'
import type { Player } from './Player'
import type { World } from './World'
import type { Effects } from './Effects'
import type { GameAudio } from './Audio'
import { intersectZombie, type Zombie, type ZombieHooks } from './Zombie'
import { createMuzzleTexture } from './textures'
import { createOriginalMesh } from './modelGeometry'
import { getHandMaterial } from './districtMaterials'

export interface WeaponCallbacks {
  onHitMarker: (headshot: boolean) => void
  getZombies: () => Zombie[]
  zombieHooks: ZombieHooks
}

export interface WeaponContext {
  camera: THREE.PerspectiveCamera
  world: World
  effects: Effects
  audio: GameAudio
  input: Input
  player: Player
  callbacks: WeaponCallbacks
}

const UP = new THREE.Vector3(0, 1, 0)
const damp = (a: number, b: number, rate: number, dt: number) => THREE.MathUtils.lerp(a, b, 1 - Math.exp(-rate * dt))
const smooth = (t: number) => t * t * (3 - 2 * t)
const clamp01 = (v: number) => Math.max(0, Math.min(1, v))

/** VXR-30：使用原版网格、手部材质与 poseGun() 姿态。 */
export class Weapon {
  readonly group = new THREE.Group()
  /** 第一人称武器单独渲染，避免嵌入场景近裁剪面或被墙体遮挡。 */
  readonly viewModel = new THREE.Scene()
  readonly viewCamera = new THREE.PerspectiveCamera(54, 1, 0.013, 12)
  mag = 30
  readonly magSize = 30
  reserve = 150
  readonly maxReserve = 270
  reloading = false
  adsAmount = 0
  private reloadTimer = 0
  readonly reloadDuration = 2.05
  private magInserted = false
  private cooldown = 0
  private bloom = 0
  private kick = 0
  private flashTimer = 0
  muzzleFire = 0
  private sprintT = 0
  private shoveT = 0
  private jerk: THREE.Object3D | null = null
  private support: THREE.Object3D | null = null
  private flare: THREE.Group | null = null
  private flashLight: THREE.PointLight
  private magMesh: THREE.Object3D | null = null
  private muzzle = new THREE.Object3D()
  private raycaster = new THREE.Raycaster()
  private tmpDir = new THREE.Vector3()
  private tmpRight = new THREE.Vector3()
  private tmpUp = new THREE.Vector3()
  private tmpOrigin = new THREE.Vector3()
  private tmpMuzzle = new THREE.Vector3()
  private tmpPoint = new THREE.Vector3()

  constructor(camera: THREE.PerspectiveCamera) {
    this.build()
    this.flashLight = new THREE.PointLight(0xffb266, 0, 8, 2)
    this.flashLight.position.set(0, -0.08, -0.68)
    this.group.add(this.flashLight)
    this.group.visible = false
    this.viewModel.add(this.group)
    camera.add(this.muzzle)
    this.muzzle.position.set(0, -0.11, -0.681)
  }

  private build() {
    const material = getHandMaterial()
    const frame = createOriginalMesh('VXR.frame', material)
    const rightGlove = createOriginalMesh('Glove.right', material)
    this.jerk = createOriginalMesh('VXR.motion', material)
    this.magMesh = createOriginalMesh('VXR.carriage', material)
    this.support = createOriginalMesh('Glove.left', material)
    for (const part of [frame, rightGlove, this.jerk, this.magMesh, this.support]) {
      part.frustumCulled = false
      this.group.add(part)
    }

    // 原版红点镜片与光点。
    const shape = new THREE.Shape()
    shape.moveTo(-0.041, -0.004)
    shape.lineTo(-0.041, 0.027)
    shape.absellipse(0, 0.027, 0.041, 0.033, Math.PI, 0, true)
    shape.lineTo(0.041, -0.004)
    shape.closePath()
    const lens = new THREE.Mesh(
      new THREE.ShapeGeometry(shape, 24),
      new THREE.MeshBasicMaterial({
        color: 0x174456,
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    )
    lens.position.set(0, 0.02, 0.008)
    this.group.add(lens)
    const dot = new THREE.Mesh(
      new THREE.CircleGeometry(0.00176, 16),
      new THREE.MeshBasicMaterial({ color: 0xff1b0b, toneMapped: false }),
    )
    dot.position.set(0, 0.02, 0.046)
    this.group.add(dot)

    this.flare = new THREE.Group()
    this.flare.position.set(0, -0.11, -0.681)
    this.flare.visible = false
    const flashTexture = createMuzzleTexture()
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: flashTexture,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: false,
        toneMapped: false,
      }),
    )
    sprite.scale.set(0.35, 0.35, 1)
    this.flare.add(sprite)
    this.group.add(this.flare)
  }

  resize(aspect: number) {
    this.viewCamera.aspect = aspect
    this.viewCamera.fov = aspect < 1.17 ? Math.min(78, (54 * 1.16) / aspect) : 54
    this.viewCamera.updateProjectionMatrix()
  }

  reset() {
    this.mag = this.magSize
    this.reserve = 150
    this.reloading = false
    this.reloadTimer = 0
    this.magInserted = false
    this.cooldown = 0
    this.bloom = 0
    this.kick = 0
    this.adsAmount = 0
    this.flashTimer = 0
    this.sprintT = 0
    this.shoveT = 0
    this.muzzleFire = 0
    this.group.visible = true
    if (this.flare) this.flare.visible = false
  }

  addAmmo(amount: number) {
    const before = this.reserve
    this.reserve = Math.min(this.maxReserve, before + Math.max(0, Math.floor(amount)))
    return this.reserve - before
  }

  get shoving() {
    return this.shoveT > 0
  }

  triggerShove() {
    this.shoveT = 1
  }

  cancelReload() {
    this.reloading = false
    this.reloadTimer = 0
    this.magInserted = false
  }

  private startReload(ctx: WeaponContext) {
    if (ctx.player.healing || this.reloading || this.mag >= this.magSize || this.reserve <= 0) return
    this.reloading = true
    this.reloadTimer = 0
    this.magInserted = false
    ctx.audio.playingReload(this.reloadDuration)
  }

  private shoot(ctx: WeaponContext) {
    this.mag -= 1
    this.cooldown = 1 / 10.5
    this.bloom = Math.min(1, this.bloom + 0.32)

    const { camera, player, world, effects, audio, callbacks } = ctx
    const dir = camera.getWorldDirection(this.tmpDir)
    this.tmpRight.crossVectors(dir, UP).normalize()
    this.tmpUp.crossVectors(this.tmpRight, dir).normalize()
    const spread =
      0.0165 - this.adsAmount * 0.013 + (player.moving ? 0.0055 : 0) + (player.onGround ? 0 : 0.022) + this.bloom * 0.005
    dir.addScaledVector(this.tmpRight, (Math.random() + Math.random() - 1) * spread)
    dir.addScaledVector(this.tmpUp, (Math.random() + Math.random() - 1) * spread)
    dir.normalize()

    const origin = this.tmpOrigin.copy(camera.position)
    this.raycaster.set(origin, dir)
    this.raycaster.far = 110
    const worldHits = this.raycaster.intersectObjects(world.shootables, false)
    let worldDist = worldHits.length > 0 ? worldHits[0].distance : 110
    const worldPoint = worldHits.length > 0 ? worldHits[0].point : null

    let bestZombie: { zombie: Zombie; dist: number; head: boolean; point: THREE.Vector3 } | null = null
    for (const z of callbacks.getZombies()) {
      const hit = intersectZombie(z, origin, dir)
      if (hit && hit.dist < worldDist && (!bestZombie || hit.dist < bestZombie.dist)) {
        bestZombie = hit
      }
    }

    this.muzzle.getWorldPosition(this.tmpMuzzle)
    if (bestZombie) {
      const damage = bestZombie.head ? 36 * 3.1 : 36
      effects.blood(bestZombie.point, dir, bestZombie.head)
      effects.tracer(this.tmpMuzzle, bestZombie.point)
      bestZombie.zombie.damage(damage, bestZombie.head, dir, callbacks.zombieHooks)
      audio.playHit(bestZombie.head)
      callbacks.onHitMarker(bestZombie.head)
    } else if (worldPoint) {
      effects.spark(worldPoint, worldHits[0]?.face?.normal)
      effects.tracer(this.tmpMuzzle, worldPoint)
    } else {
      this.tmpPoint.copy(origin).addScaledVector(dir, 60)
      effects.tracer(this.tmpMuzzle, this.tmpPoint)
    }

    this.muzzleFire = 1
    this.flashTimer = 0.055
    if (this.flare) {
      this.flare.visible = true
      this.flare.rotation.z = Math.random() * Math.PI * 2
    }
    this.flashLight.intensity = 30
    this.kick = 1
    const recoilMul = 1 - this.adsAmount * 0.28
    player.addRecoil((0.0058 + Math.random() * 0.002) * recoilMul, (Math.random() - 0.5) * 0.0045 * recoilMul)
    audio.playGunshot()
  }

  update(dt: number, ctx: WeaponContext, active: boolean) {
    const { input, player, camera } = ctx
    camera.updateMatrixWorld(true)

    this.cooldown = Math.max(0, this.cooldown - dt)
    if (this.flashTimer > 0) {
      this.flashTimer -= dt
      if (this.flashTimer <= 0) {
        if (this.flare) this.flare.visible = false
        this.flashLight.intensity = 0
      }
    }
    this.kick *= Math.exp(-15 * dt)
    this.bloom = Math.max(0, this.bloom - dt * 2.2)
    this.muzzleFire = Math.max(0, this.muzzleFire - dt * 17.3)
    this.shoveT = Math.max(0, this.shoveT - dt * 3.4)

    const targetAds = active && input.aimHeld && !this.reloading && !player.healing ? 1 : 0
    this.adsAmount += (targetAds - this.adsAmount) * Math.min(1, dt * 13)
    player.adsAmount = this.adsAmount

    if (active) {
      if (input.wasPressed('KeyR')) this.startReload(ctx)
      if (!player.healing) {
        if (this.reloading) {
          this.reloadTimer += dt
          if (!this.magInserted && this.reloadTimer >= this.reloadDuration - 0.52) {
            const need = this.magSize - this.mag
            const take = Math.min(need, this.reserve)
            this.mag += take
            this.reserve -= take
            this.magInserted = true
          }
          if (this.reloadTimer >= this.reloadDuration) this.reloading = false
        } else if (input.fireHeld && this.cooldown <= 0) {
          if (this.mag > 0) this.shoot(ctx)
          else if (this.reserve > 0) this.startReload(ctx)
          else {
            ctx.audio.playDryFire()
            this.cooldown = 0.35
          }
        }
        if (this.mag === 0 && this.reserve > 0 && !this.reloading && !input.fireHeld) {
          this.startReload(ctx)
        }
      }
    }

    // 与原版 poseGun 相同的参数和旋转顺序。
    const aim = this.adsAmount
    const run = this.sprintT
    const phase = player.bobPhase
    const pace = clamp01(player.moveSpeed * 0.268)
    const sway = player.getSway()
    const swayX = THREE.MathUtils.clamp(sway.x * 12, -1, 1)
    const swayY = THREE.MathUtils.clamp(sway.y * 12, -1, 1)
    const fire = this.muzzleFire
    const load = this.reloading ? clamp01(this.reloadTimer / this.reloadDuration) : 0
    const kickV = this.shoveT
    const turn = Math.sin(load * Math.PI)
    const reach = smooth(clamp01(load * 5)) * smooth(clamp01((1 - load) * 4))
    const hurt = Math.sin(player.healProgress * Math.PI)
    const jab = Math.sin(Math.PI * kickV)
    const hip = 1 - aim
    const march = hip * pace
    const angle = phase
    const small = Math.min(1, this.viewCamera.aspect / 1.42)
    const x = (0.169 + 0.012 * Math.sin(this.reloadTimer * 1.44) * 0.23 + 0.017 * march * Math.sin(angle)) * hip * small
    const y = THREE.MathUtils.lerp(-0.112, -0.02, aim) + (0.0024 * Math.sin(this.reloadTimer * 2.2) - 0.012 * march * Math.abs(Math.cos(angle))) * hip
    const z = THREE.MathUtils.lerp(-0.471, -0.336, aim) + 0.052 * fire

    this.group.position.set(
      x - 0.035 * turn - 0.084 * jab + swayX * 0.012,
      y - 0.016 * turn - 0.059 * run - 0.015 * fire + 0.036 * jab - 0.18 * hurt - 0.015 * player.jumpAmount + swayY * 0.012,
      z + turn * 0.081 - 0.146 * jab,
    )
    this.group.rotation.set(
      0.119 * hip + fire * 0.081 + 0.015 * march * Math.cos(angle * 2) + 0.287 * reach + 0.13 * jab - 0.25 * run - 0.35 * hurt + (player.hitAmount || 0) * 0.12,
      0.163 * hip + 0.34 * run + 0.293 * turn - 0.17 * jab + swayX * 0.033,
      -0.053 * hip - 0.51 * reach - 0.91 * jab + 0.039 * march * Math.sin(angle) + swayX * 0.057 + 0.24 * run + 0.41 * hurt,
      'YXZ',
    )
    if (this.jerk) this.jerk.position.z = fire * 0.063
    if (this.magMesh) {
      this.magMesh.position.y = -0.32 * Math.pow(Math.sin(load * Math.PI), 5)
      this.magMesh.position.z = -0.06 * turn
    }
    if (this.support) {
      this.support.position.set(
        -0.068 + 0.021 * turn,
        -0.151 - 0.069 * reach - 0.178 * Math.pow(Math.sin(load * Math.PI), 5),
        -0.271 + 0.24 * reach,
      )
      this.support.rotation.z = reach * 0.65
    }
    if (this.flare) {
      this.flare.visible = fire > 0.56
      this.flare.rotation.z = fire * 18
      this.flare.scale.setScalar(0.61 + fire * 0.49)
    }

    const sprintTarget = active && player.sprinting ? 1 : 0
    this.sprintT += (sprintTarget - this.sprintT) * Math.min(1, dt * 8)
  }
}
