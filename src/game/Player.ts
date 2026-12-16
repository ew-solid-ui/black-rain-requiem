import * as THREE from 'three'
import type { Input } from './Input'
import type { World } from './World'

export class Player {
  pos = new THREE.Vector3(0, 0, 14)
  yaw = 0
  pitch = 0
  health = 100
  heals = 2
  readonly maxHeals = 4
  readonly healDuration = 1.34
  healing = false
  private healTimer = 0
  crouching = false
  sprinting = false
  onGround = true
  moving = false
  moveSpeed = 0
  bobPhase = 0
  bobAmount = 0
  lookDX = 0
  lookDY = 0
  flashlightOn = true
  sensitivity = 90
  /** 由武器写入，用于视角/移动减速 */
  adsAmount = 0
  shoveCooldown = 0
  private velX = 0
  private velZ = 0
  private vy = 0
  private jumpY = 0
  private eyeH = 1.68
  private recoilPitch = 0
  private recoilYaw = 0
  private shake = 0
  private landKick = 0
  private time = 0
  private flashLight: THREE.SpotLight
  private flashTarget: THREE.Object3D
  /** 用于武器摆动：上一帧鼠标增量衰减后的值 */
  private lookSwayX = 0
  private lookSwayY = 0

  constructor(
    private camera: THREE.PerspectiveCamera,
    private scene: THREE.Scene,
  ) {
    camera.rotation.order = 'YXZ'
    this.flashTarget = new THREE.Object3D()
    this.flashTarget.position.set(0, -0.08, -6)
    camera.add(this.flashTarget)
    this.flashLight = new THREE.SpotLight(0xfff0d2, 46, 40, 0.46, 0.55, 1.6)
    this.flashLight.position.set(0.16, -0.12, 0.05)
    this.flashLight.target = this.flashTarget
    camera.add(this.flashLight)
    scene.add(camera)
  }

  reset() {
    this.pos.set(0, 0, 14)
    this.yaw = 0
    this.pitch = 0
    this.health = 100
    this.heals = 2
    this.healing = false
    this.healTimer = 0
    this.crouching = false
    this.sprinting = false
    this.onGround = true
    this.velX = 0
    this.velZ = 0
    this.vy = 0
    this.jumpY = 0
    this.eyeH = 1.68
    this.recoilPitch = 0
    this.recoilYaw = 0
    this.shake = 0
    this.landKick = 0
    this.bobAmount = 0
    this.lookSwayX = 0
    this.lookSwayY = 0
    this.flashlightOn = true
    this.adsAmount = 0
    this.shoveCooldown = 0
    this.flashLight.visible = true
  }

  addRecoil(pitch: number, yaw: number) {
    this.recoilPitch += pitch
    this.recoilYaw += yaw
  }

  addShake(amount: number) {
    this.shake = Math.min(1, this.shake + amount)
  }

  takeDamage(amount: number): boolean {
    this.health = Math.max(0, this.health - amount)
    this.addShake(0.55)
    return this.health <= 0
  }

  getSway() {
    return { x: this.lookSwayX, y: this.lookSwayY }
  }

  get jumpAmount() {
    return this.jumpY
  }

  get hitAmount() {
    return this.shake
  }

  get healProgress() {
    return this.healing ? Math.min(1, this.healTimer / this.healDuration) : 0
  }

  /** 返回 true 表示本次治疗刚好完成。受伤不会中断治疗。 */
  updateHealing(dt: number): boolean {
    if (!this.healing) return false
    this.healTimer = Math.min(this.healDuration, this.healTimer + dt)
    if (this.healTimer < this.healDuration) return false
    this.healing = false
    this.healTimer = 0
    this.heals -= 1
    this.health = Math.min(100, this.health + 55)
    return true
  }

  startHeal(): boolean {
    if (this.healing || this.heals <= 0 || this.health >= 100) return false
    this.healing = true
    this.healTimer = 0
    this.sprinting = false
    return true
  }

  update(dt: number, input: Input, world: World, canControl: boolean) {
    this.time += dt
    const delta = input.consumeDelta()
    const sensBase = 0.0021 * (this.sensitivity / 90)
    const adsSlow = this.adsAmount > 0.5 ? 0.56 : 1

    if (canControl) {
      this.yaw -= delta.x * sensBase * adsSlow
      this.pitch -= delta.y * sensBase * adsSlow
      this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch))
      // 记录视角摆动
      this.lookDX += delta.x
      this.lookDY += delta.y
    }
    const swayTargetX = Math.max(-26, Math.min(26, this.lookDX)) * 0.0016
    const swayTargetY = Math.max(-26, Math.min(26, this.lookDY)) * 0.0013
    this.lookSwayX += (swayTargetX - this.lookSwayX) * Math.min(1, dt * 10)
    this.lookSwayY += (swayTargetY - this.lookSwayY) * Math.min(1, dt * 10)
    this.lookDX = 0
    this.lookDY = 0

    // 蹲下 / 冲刺 / 跳跃
    const wantCrouch = canControl && input.isDown('KeyC')
    this.crouching = wantCrouch
    this.sprinting =
      canControl &&
      !this.crouching &&
      this.onGround &&
      this.adsAmount < 0.3 &&
      !this.healing &&
      input.isDown('ShiftLeft') &&
      (input.isDown('KeyW') || input.isDown('ArrowUp'))

    if (canControl && input.wasPressed('Space') && this.onGround && !this.crouching) {
      this.vy = 5.6
      this.onGround = false
    }

    // 跳跃物理
    if (!this.onGround) {
      this.vy -= 16.5 * dt
      this.jumpY += this.vy * dt
      if (this.jumpY <= 0) {
        const impact = Math.abs(this.vy)
        this.jumpY = 0
        this.vy = 0
        this.onGround = true
        this.landKick = Math.min(0.09, impact * 0.012)
      }
    }

    // 移动输入
    let fwd = 0
    let strafe = 0
    if (canControl) {
      if (input.isDown('KeyW') || input.isDown('ArrowUp')) fwd += 1
      if (input.isDown('KeyS') || input.isDown('ArrowDown')) fwd -= 1
      if (input.isDown('KeyD') || input.isDown('ArrowRight')) strafe += 1
      if (input.isDown('KeyA') || input.isDown('ArrowLeft')) strafe -= 1
    }
    const baseSpeed =
      (this.crouching ? 2.05 : this.sprinting ? 6.15 : this.adsAmount > 0.5 ? 2.65 : 4.15) *
      (this.healing ? 0.544 : 1)
    const sinY = Math.sin(this.yaw)
    const cosY = Math.cos(this.yaw)
    // 前方向 (-sin, -cos)，右方向 (cos, -sin)
    let dirX = -sinY * fwd + cosY * strafe
    let dirZ = -cosY * fwd - sinY * strafe
    const len = Math.hypot(dirX, dirZ)
    if (len > 0.001) {
      dirX /= len
      dirZ /= len
    }
    const targetVX = dirX * baseSpeed
    const targetVZ = dirZ * baseSpeed
    const accel = this.onGround ? 13 : 2.6
    const k = 1 - Math.exp(-accel * dt)
    this.velX += (targetVX - this.velX) * k
    this.velZ += (targetVZ - this.velZ) * k

    this.pos.x += this.velX * dt
    this.pos.z += this.velZ * dt
    world.resolveCircle(this.pos, 0.42)

    this.moveSpeed = Math.hypot(this.velX, this.velZ)
    this.moving = this.moveSpeed > 0.4

    // 头部晃动
    const bobTarget = this.onGround ? Math.min(1, this.moveSpeed / 4.2) : 0
    this.bobAmount += (bobTarget - this.bobAmount) * Math.min(1, dt * 8)
    this.bobPhase += dt * (4.8 + this.moveSpeed * 1.35)
    const bobScale = (1 - this.adsAmount * 0.72) * this.bobAmount
    const bobY = Math.abs(Math.sin(this.bobPhase)) * 0.036 * bobScale
    const bobRoll = Math.sin(this.bobPhase) * 0.008 * bobScale
    const bobX = Math.cos(this.bobPhase * 0.5) * 0.012 * bobScale

    // 后坐力与震动恢复
    this.recoilPitch *= Math.exp(-9 * dt)
    this.recoilYaw *= Math.exp(-10 * dt)
    this.shake *= Math.exp(-6.5 * dt)
    this.landKick *= Math.exp(-10 * dt)
    if (this.shoveCooldown > 0) this.shoveCooldown -= dt

    // 相机高度（蹲下与站立的平滑过渡）
    const eyeTarget = this.crouching ? 1.06 : 1.68
    this.eyeH += (eyeTarget - this.eyeH) * Math.min(1, dt * 11)

    const shakeAmt = this.shake
    const shakeX = Math.sin(this.time * 61) * shakeAmt * 0.035
    const shakeY = Math.cos(this.time * 47) * shakeAmt * 0.028
    const shakeRoll = Math.sin(this.time * 37) * shakeAmt * 0.05

    this.camera.position.set(
      this.pos.x + bobX,
      this.eyeH + this.jumpY + bobY - this.landKick + shakeY,
      this.pos.z,
    )
    this.camera.rotation.y = this.yaw + this.recoilYaw + shakeX
    this.camera.rotation.x = this.pitch + this.recoilPitch + shakeY * 0.8
    this.camera.rotation.z = bobRoll + shakeRoll

    this.flashLight.visible = this.flashlightOn
  }

  dispose() {
    this.scene.remove(this.camera)
  }
}
