import * as THREE from 'three'
import { createCrateTextures } from './textures'

export type PickupType = 'med' | 'ammo'

interface Pickup {
  type: PickupType
  group: THREE.Group
  crate: THREE.Mesh
  beam: THREE.Mesh
  ring: THREE.Mesh
  light: THREE.PointLight
  seed: number
}

/** 发光补给箱：走过即拾取 */
export class Pickups {
  private items: Pickup[] = []
  private textures: Record<PickupType, { map: THREE.Texture; emissiveMap: THREE.Texture }> | null = null

  constructor(private scene: THREE.Scene) {}

  private ensureTextures() {
    if (!this.textures) {
      this.textures = {
        med: createCrateTextures('med'),
        ammo: createCrateTextures('ammo'),
      }
    }
    return this.textures
  }

  spawn(type: PickupType, x: number, z: number) {
    const textures = this.ensureTextures()
    const color = type === 'med' ? 0x3ddc84 : 0xffb347
    const group = new THREE.Group()

    const sideMat = new THREE.MeshStandardMaterial({
      map: textures[type].map,
      emissiveMap: textures[type].emissiveMap,
      emissive: 0xffffff,
      emissiveIntensity: 0.95,
      roughness: 0.45,
      metalness: 0.35,
    })
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x15181c, roughness: 0.6, metalness: 0.4 })
    const crate = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.72, 0.72), [
      sideMat,
      sideMat,
      sideMat,
      darkMat,
      sideMat,
      sideMat,
    ])
    crate.position.y = 0.4
    crate.castShadow = true
    group.add(crate)

    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.3, 0.46, 7, 16, 1, true),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.13,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    )
    beam.position.y = 3.6
    group.add(beam)

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.62, 0.8, 28),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    )
    ring.rotation.x = -Math.PI / 2
    ring.position.y = 0.03
    group.add(ring)

    const light = new THREE.PointLight(color, 9, 7, 2)
    light.position.y = 0.9
    group.add(light)

    group.position.set(x, 0, z)
    this.scene.add(group)
    this.items.push({ type, group, crate, beam, ring, light, seed: Math.random() * 10 })
  }

  update(dt: number, time: number, playerPos: THREE.Vector3, onCollect: (type: PickupType) => void) {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const item = this.items[i]
      const t = time + item.seed
      item.crate.rotation.y += dt * 0.9
      item.crate.position.y = 0.42 + Math.sin(t * 2.2) * 0.07
      item.ring.scale.setScalar(1 + Math.sin(t * 2.8) * 0.08)
      ;(item.beam.material as THREE.MeshBasicMaterial).opacity = 0.11 + Math.sin(t * 2.4) * 0.035
      item.light.intensity = 8 + Math.sin(t * 3.2) * 1.6

      const dx = playerPos.x - item.group.position.x
      const dz = playerPos.z - item.group.position.z
      if (dx * dx + dz * dz < 1.45 * 1.45) {
        onCollect(item.type)
        this.scene.remove(item.group)
        item.group.traverse((obj) => {
          const mesh = obj as THREE.Mesh
          if (mesh.isMesh) {
            mesh.geometry.dispose()
            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
            mats.forEach((m) => m.dispose())
          }
        })
        this.items.splice(i, 1)
      }
    }
  }

  clear() {
    for (const item of this.items) {
      this.scene.remove(item.group)
      item.group.traverse((obj) => {
        const mesh = obj as THREE.Mesh
        if (mesh.isMesh) {
          mesh.geometry.dispose()
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
          mats.forEach((m) => m.dispose())
        }
      })
    }
    this.items = []
  }

  get count() {
    return this.items.length
  }
}
