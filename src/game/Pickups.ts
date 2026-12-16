import * as THREE from 'three'
import { createOriginalMesh } from './modelGeometry'
import { getDistrictMaterial } from './districtMaterials'

export type PickupType = 'med' | 'ammo'

interface Pickup {
  type: PickupType
  group: THREE.Group
  glow: THREE.Sprite
  glowMaterial: THREE.SpriteMaterial
  seed: number
  noticeTimer: number
}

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

/** 原版 Medicine / Supplies 模型与呼吸辉光；满额补给会留在原地。 */
export class Pickups {
  private items: Pickup[] = []
  private glowTexture: THREE.Texture | null = null

  constructor(private scene: THREE.Scene) {}

  private ensureGlowTexture() {
    return (this.glowTexture ??= createGlowTexture())
  }

  spawn(type: PickupType, x: number, z: number) {
    const group = new THREE.Group()
    group.position.set(x, 0.026, z)
    const model = createOriginalMesh(type === 'med' ? 'Medicine' : 'Supplies', getDistrictMaterial())
    model.rotation.y = (Math.random() - 0.5) * 0.48
    model.castShadow = true
    model.receiveShadow = true
    group.add(model)

    const glowMaterial = new THREE.SpriteMaterial({
      map: this.ensureGlowTexture(),
      color: type === 'med' ? 0xff2410 : 0x6effa3,
      transparent: true,
      opacity: 0.71,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
    const glow = new THREE.Sprite(glowMaterial)
    glow.position.y = 0.49
    glow.scale.setScalar(1.39)
    glow.renderOrder = 4
    group.add(glow)

    this.scene.add(group)
    this.items.push({
      type,
      group,
      glow,
      glowMaterial,
      seed: Math.random() * 10,
      noticeTimer: 0,
    })
  }

  update(
    dt: number,
    time: number,
    playerPos: THREE.Vector3,
    onCollect: (type: PickupType) => boolean,
    onBlocked: (type: PickupType) => void,
  ) {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const item = this.items[i]
      item.noticeTimer = Math.max(0, item.noticeTimer - dt)
      item.glowMaterial.opacity = 0.45 + 0.23 * Math.sin(time * 3.52 + item.seed)

      const dx = playerPos.x - item.group.position.x
      const dz = playerPos.z - item.group.position.z
      if (dx * dx + dz * dz >= 1.47 * 1.47) continue

      if (onCollect(item.type)) {
        this.scene.remove(item.group)
        // 模型几何与街区共享，不能在移除单个补给时销毁。
        item.glowMaterial.dispose()
        this.items.splice(i, 1)
      } else if (item.noticeTimer <= 0) {
        onBlocked(item.type)
        item.noticeTimer = 2.4
      }
    }
  }

  clear() {
    for (const item of this.items) {
      this.scene.remove(item.group)
      item.glowMaterial.dispose()
    }
    this.items = []
  }

  get count() {
    return this.items.length
  }
}
