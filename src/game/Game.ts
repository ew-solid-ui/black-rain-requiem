import * as THREE from 'three'
import { Input } from './Input'
import { World } from './World'
import { Player } from './Player'
import { Weapon, type WeaponCallbacks, type WeaponContext } from './Weapon'
import { Effects } from './Effects'
import { GameAudio } from './Audio'
import { Pickups } from './Pickups'
import { Zombie, type ZombieHooks } from './Zombie'
import { isZombieVaultReady } from './zombieModel'
import { updateZombieUniforms } from './zombieMaterial'
import { updateOriginalSurfaceUniforms } from './districtMaterials'
import type { GameCallbacks, GameOverStats, GamePhase, GameSettings, HudState } from './types'
import { DEFAULT_SETTINGS } from './types'

interface GameOptions {
  canvas: HTMLCanvasElement
  /** 由 ew-solid-ui Canvas 组件预先创建的 WebGL 上下文 */
  context?: WebGL2RenderingContext
  callbacks: GameCallbacks
  settings?: GameSettings
  best?: number
}

type WaveState = 'fighting' | 'intermission'

/** 同屏感染者上限：波次总量不变，超出后等击杀腾位再补刷。 */
const MAX_ALIVE = 28
/** 同屏尸体上限，超出时优先清理最早的尸体。 */
const MAX_CORPSES = 8
/** 街道拾取物上限，含波次空投。 */
const MAX_PICKUPS = 12

export class Game {
  private renderer: THREE.WebGLRenderer
  private scene: THREE.Scene
  private camera: THREE.PerspectiveCamera
  private input: Input
  private world: World
  private player: Player
  private weapon: Weapon
  private effects: Effects
  private audio: GameAudio
  private pickups: Pickups
  private callbacks: GameCallbacks
  private settings: GameSettings
  private zombies: Zombie[] = []
  private weaponCtx: WeaponContext
  private zombieHooks: ZombieHooks
  private canvas: HTMLCanvasElement
  private contextLost = false

  private phase: GamePhase = 'menu'
  private time = 0
  private menuTime = 0
  private elapsed = 0
  private wave = 0
  private kills = 0
  private score = 0
  private best = 0
  private waveState: WaveState = 'fighting'
  private intermissionTimer = 0
  private spawnRemaining = 0
  private spawnCounter = 0
  private spawnTimer = 0
  private spawnInterval = 0.85
  private hudHidden = false
  private pendingLockAt = 0
  private lastFov = 74
  private frameCount = 0
  private raf = 0
  private lastTs = 0
  private disposed = false
  private hudCache: Partial<HudState> = {}

  constructor(opts: GameOptions) {
    this.callbacks = opts.callbacks
    this.settings = { ...DEFAULT_SETTINGS, ...(opts.settings ?? {}) }
    this.best = opts.best ?? 0
    this.canvas = opts.canvas

    this.renderer = new THREE.WebGLRenderer({
      canvas: opts.canvas,
      context: opts.context,
      antialias: true,
      powerPreference: 'high-performance',
    })
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.18
    this.renderer.outputColorSpace = THREE.SRGBColorSpace

    // 显卡重置或驱动超时时浏览器会丢弃 WebGL 上下文，必须阻止默认行为才会尝试恢复。
    this.canvas.addEventListener('webglcontextlost', this.onContextLost, false)
    this.canvas.addEventListener('webglcontextrestored', this.onContextRestored, false)

    this.scene = new THREE.Scene()
    this.camera = new THREE.PerspectiveCamera(74, 1, 0.05, 240)

    this.audio = new GameAudio()
    this.world = new World(this.scene, { onThunder: (delay) => this.audio.playThunder(delay) })
    this.effects = new Effects(this.scene)
    this.pickups = new Pickups(this.scene)
    this.player = new Player(this.camera, this.scene)
    this.weapon = new Weapon(this.camera)
    this.input = new Input(opts.canvas)

    this.input.onFirstGesture = () => {
      this.audio.ensure()
      this.audio.startRain()
    }
    this.input.onLockChange = (locked) => {
      if (!locked && this.phase === 'playing') {
        this.pause()
      }
    }

    this.zombieHooks = {
      onAttack: (_zombie, damage) => {
        if (this.phase !== 'playing') return
        this.audio.playHurt()
        const dead = this.player.takeDamage(damage)
        this.callbacks.onDamaged()
        if (dead) this.gameOver()
      },
      onGrowl: () => {
        this.audio.playGrowl(0.85)
      },
      onKilled: (zombie, headshot) => {
        this.kills += 1
        this.score += headshot ? 150 : 100
        // 与原版一致：27% 概率掉落，其中 26% 为医疗包；街上最多保留 12 个掉落物。
        if (this.pickups.count < MAX_PICKUPS && Math.random() < 0.27) {
          this.pickups.spawn(Math.random() < 0.26 ? 'med' : 'ammo', zombie.position.x, zombie.position.z)
        }
      },
    }

    const weaponCallbacks: WeaponCallbacks = {
      onHitMarker: (headshot) => this.callbacks.onHitMarker(headshot),
      getZombies: () => this.zombies,
      zombieHooks: this.zombieHooks,
    }
    this.weaponCtx = {
      camera: this.camera,
      world: this.world,
      effects: this.effects,
      audio: this.audio,
      input: this.input,
      player: this.player,
      callbacks: weaponCallbacks,
    }

    this.applySettings(this.settings)
    this.setMenuCamera(0)
    this.resize()
    window.addEventListener('resize', this.onResize)
    this.lastTs = performance.now()
    this.raf = requestAnimationFrame(this.loop)
  }

  private onResize = () => {
    this.resize()
  }

  private onContextLost = (event: Event) => {
    event.preventDefault()
    this.contextLost = true
    if (this.phase === 'playing') this.pause()
    this.callbacks.onToast('显卡上下文丢失 · 正在等待渲染恢复')
  }

  private onContextRestored = () => {
    this.contextLost = false
    this.lastTs = performance.now()
    this.resize()
    this.callbacks.onToast('渲染已恢复 · 可继续行动')
  }

  private resize() {
    const w = window.innerWidth
    const h = window.innerHeight
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h || 1
    this.camera.updateProjectionMatrix()
    this.weapon.resize(this.camera.aspect)
    const drawingSize = this.renderer.getDrawingBufferSize(new THREE.Vector2())
    this.world.resizeGround(drawingSize.x, drawingSize.y)
  }

  /** 应用设置（灵敏度 / 画质 / 音量 / 减少闪电） */
  applySettings(settings: GameSettings) {
    this.settings = { ...settings }
    this.player.sensitivity = settings.sensitivity
    this.audio.setVolume(settings.volume)
    this.world.setReducedLightning(settings.reducedLightning)
    const dpr = window.devicePixelRatio || 1
    const ratio =
      settings.quality === 'ultra'
        ? Math.min(dpr, 2)
        : settings.quality === 'high'
          ? Math.min(dpr, 1.5)
          : settings.quality === 'performance'
            ? 1
            : Math.min(dpr, 1.5)
    this.renderer.setPixelRatio(ratio)
    const shadows = settings.quality !== 'performance'
    if (this.renderer.shadowMap.enabled !== shadows) {
      this.renderer.shadowMap.enabled = shadows
      this.world.setShadows(shadows)
      this.scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh
        if (mesh.isMesh) {
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
          mats.forEach((m) => {
            m.needsUpdate = true
          })
        }
      })
    }
    this.world.setQuality(settings.quality)
    this.resize()
  }

  setMuted(muted: boolean) {
    this.audio.setMuted(muted)
  }

  setBestScore(best: number) {
    this.best = best
  }

  private setMenuCamera(t: number) {
    this.camera.fov = 58
    this.camera.updateProjectionMatrix()
    this.lastFov = 58
    const z = 22 - (t * 0.55) % 24
    const x = Math.sin(t * 0.14) * 2.1
    this.camera.position.set(x, 1.55 + Math.sin(t * 0.4) * 0.06, z)
    this.camera.lookAt(Math.sin(t * 0.1) * 1.4, 4.4, z - 26)
    this.camera.rotation.z = Math.sin(t * 0.2) * 0.007
  }

  startGame() {
    this.clearZombies()
    this.pickups.clear()
    this.effects.reset()
    this.wave = 0
    this.kills = 0
    this.score = 0
    this.elapsed = 0
    this.hudHidden = false
    this.waveState = 'fighting'
    this.intermissionTimer = 0
    this.spawnRemaining = 0
    this.spawnCounter = 0
    this.pendingLockAt = 0
    this.hudCache = {}
    this.player.reset()
    this.weapon.reset()
    this.camera.fov = 74
    this.camera.updateProjectionMatrix()
    this.lastFov = 74
    this.phase = 'playing'

    this.audio.ensure()
    this.audio.startRain()
    this.audio.setRainLevel(0.12)

    // 原版街道的 8 个固定补给点：[x, z, 是否医疗包]
    for (const [x, z, medical] of [
      [-6.14, 12, false],
      [7, -8.43, false],
      [-1, -25, true],
      [17, -24, false],
      [-22, -23, true],
      [2, 16, true],
      [-4, -42, false],
      [7.5, 22, false],
    ] as const) {
      this.pickups.spawn(medical ? 'med' : 'ammo', x, z)
    }

    this.callbacks.onState({
      phase: 'playing',
      wave: 1,
      enemiesLeft: 12,
      health: 100,
      heals: 2,
      mag: 30,
      reserve: 150,
      reloading: false,
      healing: false,
      healProgress: 0,
      intermission: 0,
      hudHidden: false,
      flashlight: true,
    })
    this.callbacks.onToast('生存过所有波次 · 走过发光的补给箱领取物资')

    this.spawnTimer = 0.2
    this.startWave()
    this.input.requestLock()
    this.pendingLockAt = performance.now()
  }

  pause() {
    if (this.phase !== 'playing') return
    this.phase = 'paused'
    this.input.exitLock()
    this.audio.playClick()
    this.callbacks.onState({ phase: 'paused' })
    this.callbacks.onPaused()
  }

  resume() {
    if (this.phase !== 'paused') return
    this.phase = 'playing'
    this.audio.playClick()
    this.callbacks.onState({ phase: 'playing' })
    this.input.requestLock()
    this.pendingLockAt = performance.now()
  }

  toMenu() {
    this.phase = 'menu'
    this.input.exitLock()
    this.clearZombies()
    this.pickups.clear()
    this.effects.reset()
    this.weapon.group.visible = false
    this.player.flashlightOn = false
    this.menuTime = 0
    this.audio.setRainLevel(0.12)
    this.callbacks.onState({
      phase: 'menu',
      wave: 1,
      enemiesLeft: 0,
      intermission: 0,
      hudHidden: false,
    })
  }

  private startWave() {
    this.wave += 1
    this.waveState = 'fighting'
    const count = 12 + (this.wave - 1) * 4
    this.spawnRemaining = count
    this.spawnInterval = Math.max(0.32, 0.85 - (this.wave - 1) * 0.07)
    this.spawnTimer = 0.75
    this.audio.playWaveStart()
    this.callbacks.onMessage(
      this.wave === 1 ? '第 1 波来袭 · 清除所有感染者' : `第 ${this.wave} 波来袭 · ${count} 名感染者逼近`,
    )
    this.callbacks.onState({ wave: this.wave, enemiesLeft: this.enemiesLeft(), intermission: 0 })
  }

  private waveCleared() {
    this.waveState = 'intermission'
    this.intermissionTimer = 9
    this.score += this.wave * 150
    this.audio.playWaveClear()
    const ammoBonus = this.weapon.addAmmo(60)
    if (this.player.heals < this.player.maxHeals) this.player.heals += 1
    const spots = [...this.world.pickupPoints].sort(() => Math.random() - 0.5)
    // 街上补给已达上限时不再空投，避免拾取物随波次无限累积。
    const room = MAX_PICKUPS - this.pickups.count
    if (room > 0) this.pickups.spawn('med', spots[0].x, spots[0].z)
    if (room > 1) this.pickups.spawn('ammo', spots[1].x, spots[1].z)
    this.callbacks.onMessage(
      room > 0
        ? `第 ${this.wave} 波已清除 · 备弹 +${ammoBonus} · 补给箱已空投`
        : `第 ${this.wave} 波已清除 · 备弹 +${ammoBonus} · 街上补给已满`,
    )
    this.callbacks.onState({ intermission: 9, enemiesLeft: 0 })
  }

  private aliveCount() {
    let n = 0
    for (const z of this.zombies) if (!z.dead) n += 1
    return n
  }

  private enemiesLeft() {
    return this.spawnRemaining + this.aliveCount()
  }

  private spawnZombie() {
    const playerPos = this.player.pos
    const far = this.world.spawnPoints.filter((p) => p.distanceTo(playerPos) > 9)
    const list = far.length > 0 ? far : this.world.spawnPoints
    const base = list[Math.floor(Math.random() * list.length)]
    // 使用丧尸实际碰撞半径选点，避免随机偏移把其刷入车辆、油桶或路障。
    const pos = this.world.findSafeSpawn(base, 0.34)
    const hp = 95 + (this.wave - 1) * 16
    const speed = Math.min(3.25, 1.65 + (this.wave - 1) * 0.12 + Math.random() * 0.35)
    const zombie = new Zombie(this.scene, pos.x, pos.z, {
      hp,
      speed,
      damage: 10 + Math.min(6, this.wave),
      variant: this.spawnCounter++,
    })
    this.zombies.push(zombie)
  }

  private clearZombies() {
    for (const z of this.zombies) z.dispose(this.scene)
    this.zombies = []
  }

  private tryShove() {
    if (this.player.healing || this.player.shoveCooldown > 0) return
    this.player.shoveCooldown = 1.8
    this.audio.playShove()
    this.weapon.triggerShove()
    this.player.addShake(0.22)
    const fx = -Math.sin(this.player.yaw)
    const fz = -Math.cos(this.player.yaw)
    const dir = new THREE.Vector3(fx, 0, fz)
    for (const z of this.zombies) {
      if (z.dead) continue
      const dx = z.position.x - this.player.pos.x
      const dz = z.position.z - this.player.pos.z
      const d = Math.hypot(dx, dz)
      if (d > 3.1) continue
      const dot = (dx * fx + dz * fz) / (d || 1)
      if (dot < 0.22) continue
      z.damage(10, false, dir, this.zombieHooks)
      z.shove(this.player.pos)
    }
  }

  private useHeal() {
    if (this.player.healing) return
    if (this.player.health >= 100) {
      this.callbacks.onToast('生命值已满')
      return
    }
    if (this.player.heals <= 0) {
      this.callbacks.onToast('没有医疗包了')
      return
    }
    if (this.weapon.shoving || !this.player.startHeal()) return
    this.weapon.cancelReload()
    this.audio.playHeal()
    this.callbacks.onToast('正在治疗 · 完成后恢复最多 55 点生命')
  }

  private gameOver() {
    if (this.phase !== 'playing') return
    this.phase = 'gameover'
    this.input.exitLock()
    const newBest = this.score > this.best
    if (newBest) this.best = this.score
    const stats: GameOverStats = {
      wave: this.wave,
      kills: this.kills,
      score: this.score,
      time: this.elapsed,
      best: this.best,
      newBest,
    }
    this.audio.setRainLevel(0.07)
    this.callbacks.onState({ phase: 'gameover', health: 0, enemiesLeft: this.enemiesLeft() })
    this.callbacks.onGameOver(stats)
  }

  private syncHud() {
    const patch: Partial<HudState> = {}
    const health = Math.ceil(this.player.health)
    if (this.hudCache.health !== health) {
      patch.health = health
      this.hudCache.health = health
    }
    if (this.hudCache.heals !== this.player.heals) {
      patch.heals = this.player.heals
      this.hudCache.heals = this.player.heals
    }
    if (this.hudCache.mag !== this.weapon.mag) {
      patch.mag = this.weapon.mag
      this.hudCache.mag = this.weapon.mag
    }
    if (this.hudCache.reserve !== this.weapon.reserve) {
      patch.reserve = this.weapon.reserve
      this.hudCache.reserve = this.weapon.reserve
    }
    if (this.hudCache.reloading !== this.weapon.reloading) {
      patch.reloading = this.weapon.reloading
      this.hudCache.reloading = this.weapon.reloading
    }
    if (this.hudCache.healing !== this.player.healing) {
      patch.healing = this.player.healing
      this.hudCache.healing = this.player.healing
    }
    const healProgress = this.player.healing ? Math.floor(this.player.healProgress * 100) : 0
    if (this.hudCache.healProgress !== healProgress) {
      patch.healProgress = healProgress
      this.hudCache.healProgress = healProgress
    }
    if (this.hudCache.wave !== this.wave) {
      patch.wave = this.wave
      this.hudCache.wave = this.wave
    }
    const enemies = this.enemiesLeft()
    if (this.hudCache.enemiesLeft !== enemies) {
      patch.enemiesLeft = enemies
      this.hudCache.enemiesLeft = enemies
    }
    const inter = this.waveState === 'intermission' ? Math.max(0, Math.ceil(this.intermissionTimer)) : 0
    if (this.hudCache.intermission !== inter) {
      patch.intermission = inter
      this.hudCache.intermission = inter
    }
    if (this.hudCache.hudHidden !== this.hudHidden) {
      patch.hudHidden = this.hudHidden
      this.hudCache.hudHidden = this.hudHidden
    }
    if (this.hudCache.flashlight !== this.player.flashlightOn) {
      patch.flashlight = this.player.flashlightOn
      this.hudCache.flashlight = this.player.flashlightOn
    }
    if (Object.keys(patch).length > 0) this.callbacks.onState(patch)
  }

  private updateFov(dt: number, baseFov: number, adsFov: number) {
    const target = baseFov + (adsFov - baseFov) * this.weapon.adsAmount
    if (Math.abs(target - this.lastFov) > 0.01) {
      this.lastFov += (target - this.lastFov) * Math.min(1, dt * 15)
      this.camera.fov = this.lastFov
      this.camera.updateProjectionMatrix()
    }
  }

  private updateMenu(dt: number) {
    this.menuTime += dt
    this.time += dt
    this.setMenuCamera(this.menuTime)
    this.weapon.group.visible = false
    this.world.update(
      dt,
      this.time,
      this.camera,
      this.player.flashlightOn ? 0.702 : 0,
      this.weapon.muzzleFire * this.weapon.muzzleFire,
    )
    this.effects.update(dt)
  }

  private updatePlaying(dt: number) {
    this.time += dt
    this.elapsed += dt
    const input = this.input

    // 指针锁定失败兜底
    if (this.pendingLockAt > 0) {
      if (input.locked) this.pendingLockAt = 0
      else if (performance.now() - this.pendingLockAt > 900) {
        this.pendingLockAt = 0
        this.pause()
        return
      }
    }

    if (input.wasPressed('Escape')) {
      this.pause()
      return
    }
    if (input.wasPressed('KeyH')) this.hudHidden = !this.hudHidden
    if (input.wasPressed('KeyF')) {
      this.player.flashlightOn = !this.player.flashlightOn
      this.audio.playClick()
    }
    if (input.wasPressed('KeyQ')) this.useHeal()
    if (input.wasPressed('KeyV')) this.tryShove()

    const healthBeforeHeal = this.player.health
    const healCompleted = this.player.updateHealing(dt)

    this.weapon.group.visible = true
    this.player.update(dt, input, this.world, true)
    this.weapon.update(dt, this.weaponCtx, true)
    this.updateFov(dt, 74, 48)

    if (healCompleted) {
      const restored = Math.ceil(this.player.health - healthBeforeHeal)
      this.audio.playHealComplete()
      this.callbacks.onToast(`治疗完成 · 生命 +${restored}`)
    }

    // 指南针
    const heading = ((-this.player.yaw * 180) / Math.PI % 360 + 360) % 360
    this.callbacks.onCompass(heading)

    // 补给箱：满额时保留在原地，不消耗。
    this.pickups.update(
      dt,
      this.time,
      this.player.pos,
      (type) => {
        if (type === 'med') {
          if (this.player.heals >= this.player.maxHeals) return false
          this.player.heals += 1
          this.callbacks.onToast('已拾取 医疗包 · 治疗次数 +1')
        } else {
          if (this.weapon.reserve >= this.weapon.maxReserve) return false
          const added = this.weapon.addAmmo(45)
          this.callbacks.onToast(`已拾取 弹药包 · 备弹 +${added}`)
        }
        this.audio.playPickup()
        return true
      },
      (type) => {
        this.callbacks.onToast(type === 'med' ? `医疗包已满 · 上限 ${this.player.maxHeals}` : `备弹已满 · 上限 ${this.weapon.maxReserve}`)
      },
    )

    // 感染者
    for (const z of this.zombies) {
      z.update(dt, this.time, this.player.pos, this.zombies, this.world, this.zombieHooks)
    }
    // 尸体上限：超出时先清理最早倒下的尸体
    let corpses = 0
    for (const z of this.zombies) if (z.dead) corpses += 1
    if (corpses > MAX_CORPSES) {
      const dead = this.zombies.filter((z) => z.dead && !z.removable)
      dead.sort((a, b) => b.corpseAge - a.corpseAge)
      for (const z of dead) {
        if (corpses <= MAX_CORPSES) break
        z.removable = true
        corpses -= 1
      }
    }
    for (let i = this.zombies.length - 1; i >= 0; i--) {
      if (this.zombies[i].removable) {
        this.zombies[i].dispose(this.scene)
        this.zombies.splice(i, 1)
      }
    }

    // 波次
    if (this.waveState === 'intermission') {
      this.intermissionTimer -= dt
      if (this.intermissionTimer <= 0) {
        this.startWave()
      }
    } else {
      if (this.spawnRemaining > 0) {
        this.spawnTimer -= dt
        if (this.spawnTimer <= 0) {
          // 感染者模型数据就绪前稍作等待
          if (!isZombieVaultReady()) {
            this.spawnTimer = 0.1
          } else if (this.aliveCount() >= MAX_ALIVE) {
            // 同屏已达上限：波次总量保持不变，等击杀腾出位置再补刷。
            this.spawnTimer = 0.25
          } else {
            this.spawnZombie()
            this.spawnRemaining -= 1
            this.spawnTimer = this.spawnInterval * (0.62 + Math.random() * 0.62)
          }
        }
      } else if (this.aliveCount() === 0) {
        this.waveCleared()
      }
    }

    this.effects.update(dt)
    this.world.update(
      dt,
      this.time,
      this.camera,
      this.player.flashlightOn ? 0.702 : 0,
      this.weapon.muzzleFire * this.weapon.muzzleFire,
    )
    this.syncHud()
  }

  private updatePaused(dt: number) {
    this.time += dt
    this.world.update(
      dt,
      this.time,
      this.camera,
      this.player.flashlightOn ? 0.702 : 0,
      this.weapon.muzzleFire * this.weapon.muzzleFire,
    )
  }

  private updateGameOver(dt: number) {
    this.time += dt
    this.weapon.group.visible = false
    this.world.update(
      dt,
      this.time,
      this.camera,
      this.player.flashlightOn ? 0.702 : 0,
      this.weapon.muzzleFire * this.weapon.muzzleFire,
    )
    this.effects.update(dt)
    for (const z of this.zombies) {
      z.update(dt, this.time, this.player.pos, this.zombies, this.world, this.zombieHooks)
    }
  }

  private loop = (ts: number) => {
    if (this.disposed) return
    this.raf = requestAnimationFrame(this.loop)
    if (this.contextLost) {
      // 上下文丢失期间跳过渲染，保留计时基准避免恢复后出现巨大 dt。
      this.lastTs = ts
      return
    }
    const dt = Math.min(0.05, Math.max(0.0001, (ts - this.lastTs) / 1000))
    this.lastTs = ts
    switch (this.phase) {
      case 'menu':
        this.updateMenu(dt)
        break
      case 'playing':
        this.updatePlaying(dt)
        break
      case 'paused':
        this.updatePaused(dt)
        break
      case 'gameover':
        this.updateGameOver(dt)
        break
    }
    this.input.endFrame()
    this.weapon.muzzleFire = Math.max(0, this.weapon.muzzleFire - dt * 11.4)
    updateZombieUniforms(
      this.time,
      this.world.flashLevel,
      this.weapon.muzzleFire * this.weapon.muzzleFire,
      this.player.flashlightOn ? 0.702 : 0,
      this.camera,
      this.world,
    )
    updateOriginalSurfaceUniforms(
      this.time,
      this.world.flashLevel,
      this.weapon.muzzleFire * this.weapon.muzzleFire,
      this.player.flashlightOn ? 0.702 : 0,
      this.camera,
      this.world,
    )
    const torch = this.player.flashlightOn ? 0.702 : 0
    const muzzleBang = this.weapon.muzzleFire * this.weapon.muzzleFire
    // 感染者较多时降低地面镜像刷新频率，减少一次整场景渲染的开销。
    const reflectionRate = this.zombies.length > 20 ? 2 : 1
    if (this.frameCount % (this.world.reflectionInterval * reflectionRate) === 0) {
      this.world.renderGroundReflection(this.renderer, this.camera)
    }
    this.renderer.autoClear = true
    this.renderer.render(this.scene, this.camera)
    if (this.weapon.group.visible) {
      // 枪模坐标以第一人称相机为原点；若把相机移动到玩家世界坐标，
      // 枪会留在原点并被 far=12 的武器相机裁掉。
      this.weapon.viewCamera.position.set(0, 0, 0)
      this.weapon.viewCamera.quaternion.identity()
      this.weapon.viewCamera.updateMatrixWorld()
      this.renderer.autoClear = false
      this.renderer.clearDepth()
      this.renderer.render(this.weapon.viewModel, this.weapon.viewCamera)
      this.renderer.autoClear = true
    }
    this.frameCount += 1
  }

  dispose() {
    this.disposed = true
    cancelAnimationFrame(this.raf)
    window.removeEventListener('resize', this.onResize)
    this.canvas.removeEventListener('webglcontextlost', this.onContextLost, false)
    this.canvas.removeEventListener('webglcontextrestored', this.onContextRestored, false)
    this.input.dispose()
    this.clearZombies()
    this.pickups.clear()
    this.audio.dispose()
    this.renderer.dispose()
  }
}
