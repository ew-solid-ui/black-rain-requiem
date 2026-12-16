import * as THREE from 'three'
import type { Input } from './Input'
import type { Player } from './Player'
import type { World } from './World'
import type { Effects } from './Effects'
import type { GameAudio } from './Audio'
import { intersectZombie, type Zombie, type ZombieHooks } from './Zombie'
import { createMuzzleTexture } from './textures'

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

/** VXR-30 全自动步枪：第一人称持枪模型与射击逻辑 */
export class Weapon {
  readonly group = new THREE.Group()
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
  /** 枪口焰强度 0..1（原版 fire 参数，驱动感染者受光） */
  muzzleFire = 0
  private sprintT = 0
  private shoveT = 0
  private muzzle = new THREE.Object3D()
  private flashMesh = new THREE.Mesh()
  private flashLight: THREE.PointLight
  private magMesh: THREE.Mesh
  private magBase = new THREE.Vector3(0, -0.158, -0.135)
  private raycaster = new THREE.Raycaster()
  private tmpDir = new THREE.Vector3()
  private tmpRight = new THREE.Vector3()
  private tmpUp = new THREE.Vector3()
  private tmpOrigin = new THREE.Vector3()
  private tmpMuzzle = new THREE.Vector3()
  private tmpPoint = new THREE.Vector3()

  constructor(camera: THREE.PerspectiveCamera) {
    this.build()
    this.magMesh = this.group.getObjectByName('magazine') as THREE.Mesh
    this.flashLight = new THREE.PointLight(0xffb266, 0, 12, 2)
    this.flashLight.position.set(0, 0.05, -0.86)
    this.group.add(this.flashLight)
    this.group.visible = false
    camera.add(this.group)
    this.group.position.set(0.245, -0.218, -0.47)
    this.group.rotation.set(0, 0.075, 0.025)
  }

  private build() {
    const metal = new THREE.MeshStandardMaterial({ color: 0x1b1e23, metalness: 0.78, roughness: 0.36 })
    const metalDark = new THREE.MeshStandardMaterial({ color: 0x101216, metalness: 0.7, roughness: 0.44 })
    const polymer = new THREE.MeshStandardMaterial({ color: 0x23262b, metalness: 0.25, roughness: 0.72 })
    const accent = new THREE.MeshStandardMaterial({
      color: 0x8c1f1a,
      metalness: 0.4,
      roughness: 0.5,
      emissive: 0x3a0a07,
      emissiveIntensity: 0.7,
    })
    const glove = new THREE.MeshStandardMaterial({ color: 0x181a1d, roughness: 0.86 })
    const sleeve = new THREE.MeshStandardMaterial({ color: 0x2b3135, roughness: 0.92 })
    const dotMat = new THREE.MeshBasicMaterial({ color: 0xff4438, toneMapped: false })

    const add = (
      mesh: THREE.Mesh,
      x: number,
      y: number,
      z: number,
      rx = 0,
      ry = 0,
      rz = 0,
    ) => {
      mesh.position.set(x, y, z)
      mesh.rotation.set(rx, ry, rz)
      this.group.add(mesh)
      return mesh
    }

    // 机匣与护木
    add(new THREE.Mesh(new THREE.BoxGeometry(0.078, 0.115, 0.46), metal), 0, 0, -0.06)
    add(new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.022, 0.62), metalDark), 0, 0.075, -0.2)
    add(new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.082, 0.36), polymer), 0, 0.004, -0.44)
    add(new THREE.Mesh(new THREE.BoxGeometry(0.081, 0.012, 0.14), accent), 0, 0.026, -0.19)
    // 枪管与枪口制退器
    add(
      new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.34, 10), metalDark),
      0,
      0.012,
      -0.76,
      Math.PI / 2,
    )
    add(
      new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.027, 0.1, 10), metal),
      0,
      0.012,
      -0.93,
      Math.PI / 2,
    )
    add(new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.05, 0.07), metalDark), 0, 0.048, -0.67)
    // 枪托
    add(new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.16, 8), metal), 0, 0.008, 0.2, Math.PI / 2)
    add(new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.1, 0.26), polymer), 0, -0.02, 0.3)
    add(new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.13, 0.045), metalDark), 0, -0.026, 0.44)
    // 握把与扳机护圈
    add(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.165, 0.075), polymer), 0, -0.135, 0.095, 0.24)
    add(new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.012, 0.13), metalDark), 0, -0.088, 0.01)
    // 弹匣
    const mag = add(new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.21, 0.098), metalDark), 0, -0.158, -0.135, -0.14)
    mag.name = 'magazine'
    // 红点瞄具
    add(new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.026, 0.13), metalDark), 0, 0.099, -0.03)
    add(new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.07, 0.032), metalDark), -0.034, 0.142, -0.03)
    add(new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.07, 0.032), metalDark), 0.034, 0.142, -0.03)
    add(new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.01, 0.032), metalDark), 0, 0.181, -0.03)
    add(new THREE.Mesh(new THREE.SphereGeometry(0.0045, 8, 6), dotMat), 0, 0.145, -0.03)
    // 准星
    add(new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.05, 0.02), metalDark), 0, 0.102, -0.62)
    // 手套与手臂
    add(new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.09, 0.115), glove), 0.012, -0.155, 0.115, 0.2)
    add(new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.055, 0.36, 8), sleeve), 0.095, -0.285, 0.27, 1.12, 0, -0.3)
    add(new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.062, 0.13), glove), -0.022, -0.078, -0.42, 0.08)
    add(new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.055, 0.38, 8), sleeve), -0.13, -0.235, -0.24, 1.18, 0, 0.52)

    // 枪口定位点
    this.muzzle.position.set(0, 0.012, -0.99)
    this.group.add(this.muzzle)

    // 枪口火焰（十字双面片）
    const flashTex = createMuzzleTexture()
    const flashMat = new THREE.MeshBasicMaterial({
      map: flashTex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
      side: THREE.DoubleSide,
    })
    this.flashMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.46), flashMat)
    this.flashMesh.position.set(0, 0.012, -1.0)
    this.flashMesh.visible = false
    this.flashMesh.renderOrder = 9
    this.group.add(this.flashMesh)
    const flashMesh2 = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.62), flashMat)
    flashMesh2.position.set(0, 0.012, -1.0)
    flashMesh2.rotation.y = Math.PI / 2
    flashMesh2.visible = false
    flashMesh2.renderOrder = 9
    this.flashMesh.add(flashMesh2)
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
    this.flashMesh.visible = false
    this.flashLight.intensity = 0
    this.group.visible = true
    this.magMesh.position.copy(this.magBase)
  }

  addAmmo(amount: number) {
    this.reserve = Math.min(this.maxReserve, this.reserve + amount)
  }

  triggerShove() {
    this.shoveT = 1
  }

  private startReload(ctx: WeaponContext) {
    if (this.reloading || this.mag >= this.magSize || this.reserve <= 0) return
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
      effects.blood(bestZombie.point, dir)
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

    // 枪口焰与后坐力
    this.muzzleFire = 1
    this.flashTimer = 0.055
    this.flashMesh.visible = true
    this.flashMesh.rotation.z = Math.random() * Math.PI * 2
    this.flashMesh.scale.setScalar(0.75 + Math.random() * 0.55)
    this.flashLight.intensity = 30
    this.kick = 1
    const recoilMul = 1 - this.adsAmount * 0.28
    player.addRecoil((0.0058 + Math.random() * 0.002) * recoilMul, (Math.random() - 0.5) * 0.0045 * recoilMul)
    audio.playGunshot()
  }

  update(dt: number, ctx: WeaponContext, active: boolean) {
    const { input, player, camera, callbacks } = ctx
    camera.updateMatrixWorld(true)

    this.cooldown -= dt
    if (this.flashTimer > 0) {
      this.flashTimer -= dt
      if (this.flashTimer <= 0) {
        this.flashMesh.visible = false
        this.flashLight.intensity = 0
      }
    }
    this.kick *= Math.exp(-15 * dt)
    this.bloom = Math.max(0, this.bloom - dt * 2.2)
    this.shoveT = Math.max(0, this.shoveT - dt * 3.4)

    const targetAds = active && input.aimHeld && !this.reloading ? 1 : 0
    this.adsAmount += (targetAds - this.adsAmount) * Math.min(1, dt * 13)
    player.adsAmount = this.adsAmount

    if (active) {
      if (input.wasPressed('KeyR')) this.startReload(ctx)
      if (this.reloading) {
        this.reloadTimer += dt
        if (!this.magInserted && this.reloadTimer >= this.reloadDuration - 0.52) {
          const need = this.magSize - this.mag
          const take = Math.min(need, this.reserve)
          this.mag += take
          this.reserve -= take
          this.magInserted = true
        }
        if (this.reloadTimer >= this.reloadDuration) {
          this.reloading = false
        }
      } else if (input.fireHeld) {
        if (this.cooldown <= 0) {
          if (this.mag > 0) this.shoot(ctx)
          else if (this.reserve > 0) this.startReload(ctx)
          else {
            ctx.audio.playDryFire()
            this.cooldown = 0.35
          }
        }
      }
      if (this.mag === 0 && this.reserve > 0 && !this.reloading && !input.fireHeld) {
        this.startReload(ctx)
      }
    }
    void callbacks

    // 持枪动画
    const sway = player.getSway()
    const ads = this.adsAmount
    const sprintTarget = active && player.sprinting ? 1 : 0
    this.sprintT += (sprintTarget - this.sprintT) * Math.min(1, dt * 8)
    const reloadP = this.reloading ? Math.min(1, this.reloadTimer / this.reloadDuration) : 0
    const reloadPose = this.reloading ? Math.sin(Math.min(1, reloadP * 1.06) * Math.PI) : 0
    // 弹匣拔出与插入
    const magOut =
      this.reloading && reloadP > 0.12 && reloadP < 0.8
        ? Math.sin(((reloadP - 0.12) / 0.68) * Math.PI)
        : 0
    this.magMesh.position.set(this.magBase.x, this.magBase.y - magOut * 0.24, this.magBase.z + magOut * 0.05)

    const bob = player.bobAmount * (1 - ads * 0.82)
    const bobX = Math.cos(player.bobPhase * 0.5) * 0.011 * bob
    const bobY = Math.sin(player.bobPhase) * 0.0085 * bob
    const hipX = 0.245
    const hipY = -0.218
    const hipZ = -0.47
    const adsX = 0
    const adsY = -0.158
    const adsZ = -0.4
    this.group.position.set(
      hipX + (adsX - hipX) * ads + bobX + sway.x * (1 - ads * 0.72),
      hipY + (adsY - hipY) * ads + bobY + sway.y * (1 - ads * 0.72) - reloadPose * 0.15 - this.sprintT * 0.075,
      hipZ + (adsZ - hipZ) * ads + this.kick * 0.045 - this.shoveT * 0.19,
    )
    this.group.rotation.set(
      this.kick * 0.06 + sway.y * 1.3 + reloadPose * 0.45 - this.sprintT * 0.22 - this.shoveT * 0.28,
      (1 - ads) * 0.075 + sway.x * 2.0 + this.sprintT * 0.42,
      (1 - ads) * 0.025 - reloadPose * 0.5 + this.sprintT * 0.2,
    )
  }
}
