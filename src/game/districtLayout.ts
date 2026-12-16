import * as THREE from 'three'
import { createOriginalMesh } from './modelGeometry'
import type { Collider } from './types'
import { addHotelSign, addQuarantineNotice, addStorefrontPlaque, addVehicleMarkings } from './shopSigns'

export interface OriginalDistrictOptions {
  scene: THREE.Scene
  material: THREE.Material
  shootables: THREE.Object3D[]
  colliders: Collider[]
  onLamp: (x: number, y: number, z: number, radius: number) => void
  onFire: (x: number, y: number, z: number, radius: number) => void
}

const PI = Math.PI
const sequence = [0, 4, 1, 5, 2, 3, 4, 2, 0, 5, 2, 4, 0, 1, 2, 5, 3, 4, 1, 3, 5, 1, 0, 2, 4, 1, 2, 3, 5, 0, 1, 2, 4]

/**
 * 按原版 city.js#district 的固定坐标还原街区。
 * 原版 block() 使用旋转矩形在世界坐标中的 AABB，这里保持相同公式。
 */
export function buildOriginalDistrict(options: OriginalDistrictOptions) {
  const { scene, material, shootables, colliders, onLamp, onFire } = options
  const root = new THREE.Group()
  root.name = 'original-district'
  scene.add(root)
  let quarterNo = 0
  let heap = 0

  const block = (x: number, z: number, w: number, d: number, y = 2, yaw = 0) => {
    const a = Math.abs(Math.cos(yaw))
    const b = Math.abs(Math.sin(yaw))
    colliders.push({
      minX: x - (w * a + d * b) * 0.5,
      maxX: x + (w * a + d * b) * 0.5,
      minZ: z - (d * a + w * b) * 0.5,
      maxZ: z + (d * a + w * b) * 0.5,
      height: y,
    })
  }

  const placed = (
    name: string,
    x: number,
    y: number,
    z: number,
    yaw = 0,
    scale: number | [number, number, number] = 1,
    rotX = 0,
    rotZ = 0,
  ) => {
    const mesh = createOriginalMesh(name, material)
    mesh.name = name
    mesh.position.set(x, y, z)
    mesh.rotation.set(rotX, yaw, rotZ, 'YXZ')
    if (Array.isArray(scale)) mesh.scale.set(...scale)
    else mesh.scale.setScalar(scale)
    mesh.castShadow = true
    mesh.receiveShadow = true
    root.add(mesh)
    shootables.push(mesh)
    return mesh
  }

  const building = (
    x: number,
    z: number,
    width: number,
    yaw: number,
    levels: number,
    ruin: boolean,
  ) => {
    const style = sequence[quarterNo % sequence.length]
    const mesh = placed(`Quarter.${style}`, x, 0, z, yaw, [width / 12, 1, 1])
    addStorefrontPlaque(mesh, quarterNo)
    quarterNo++
    const depth = 10.53
    block(x - Math.sin(yaw) * depth * 0.5, z - Math.cos(yaw) * depth * 0.5, width, depth + 0.58, [5, 4, 4, 5, 3, 5][style] * 3.34 + 4.18, yaw)
    void levels
    void ruin
  }

  const streetLamp = (x: number, z: number, side: number, lit: boolean, tilt = 0) => {
    placed(lit ? 'Lamp.warm' : 'Lamp.broken', x, 0.13, z, side > 0 ? 0 : PI, 1, 0, tilt * side)
    block(x, z, 0.27, 0.27, 5)
    if (lit) onLamp(x + (side > 0 ? 1.68 : -1.68), 5.754, z, 5.74)
  }

  const vehicle = (x: number, z: number, angle: number, kind = 0, burning = false) => {
    const model = ['Cinder.wreck', 'Recovery.8x8', 'Evac.van'][kind]
    const mesh = placed(model, x, 0, z, angle)
    addVehicleMarkings(mesh, kind)
    const w = [1.96, 2.74, 2.18][kind]
    const d = [4.54, 6.43, 5.26][kind]
    block(x, z, w, d, [1.59, 2.36, 2.51][kind], angle)
    void burning
  }

  const barrier = (x: number, z: number, angle = 0, len = 3.1) => {
    placed('Quarantine', x, 0, z, angle, [len / 3.1, 1, 1])
    block(x, z, len, 0.69, 0.98, angle)
  }

  const barricade = (x: number, z: number, angle = 0, len = 10) => {
    for (const i of [-1, 1]) {
      placed(
        'Perimeter',
        x + Math.cos(angle) * len * 0.25 * i,
        0,
        z - Math.sin(angle) * len * 0.25 * i,
        angle,
        [len / 20.9, 1, 1],
      )
    }
    block(x, z, len, 0.74, 1.97, angle)
  }

  const rubble = (x: number, z: number, r: number, h = 1) => {
    placed(`Collapse.${heap++ % 3}`, x, 0, z, ((x * 12.9898 + z * 78.233) % 2) - 1, [r * 0.37, h, 0.372 * r])
  }

  // district(): 两侧建筑、后方街区和钟楼。
  let n = 0
  for (const side of [-1, 1]) {
    for (const [a, l] of [[-53, 12.5], [-40.5, 12.5], [-12, 14], [2, 12], [14, 14]] as const) {
      building(side * 11, a + l / 2, l, -side * PI / 2, 0, n % 2 === 0)
      n++
    }
    for (const z of [-28, -12]) {
      for (let i = 0; i < 3; i++) {
        building(side * (17 + i * 12), z, 12, z === -28 ? 0 : PI, 0, i % 2 === 0)
      }
    }
    building(side * 18, -53, 15, 0, 5, true)
    building(side * 7.5, 29, 15, PI, 5, side === 1)
    building(side * 44, -20, 16, -side * PI / 2, 5, true)
  }
  placed('Staromestsky.Orloj', 0.74, 0, -56.8, 0.02)
  block(0.74, -56.8, 22, 8, 30)

  placed('Verge', 0, 0, 0)
  placed('WindLines', 0, 0, 0)
  placed('Debris', 0, 0, 0)
  const hotel = placed('HotelSign', 9.86, 8, -4, 0.011)
  addHotelSign(hotel)
  placed('Pharmacy', -9.4, 4.95, -9.41)
  for (const [x, z, yaw] of [[-7.76, -6, .28], [8.17, 5, -.16], [-7.84, -30, -.14], [8, -37, .38], [12, -11, 1.41]] as const) {
    placed('StreetSigns', x, 0, z, yaw)
  }
  for (const [x, z, yaw] of [
    [-10.22, 6, 1.57], [-10.23, -6, 1.57], [10.26, -1.6, -1.57], [10.21, -8, -1.57],
    [10.28, 13.45, -1.57], [-10.2, 15.59, 1.57], [10.17, -35, -1.57], [-10.25, -40, 1.57],
    [16, -27.3, 0], [-27, -27.29, 0], [-33, -12.69, PI], [23.7, -12.7, PI],
  ] as const) {
    const notice = placed('Notice', x, 0, z, yaw)
    addQuarantineNotice(notice)
  }

  for (const [x, z, s, t, a] of [
    [-7.93, 2, 1, 1, -0.055], [7.91, -6, -1, 1, 0.04], [7.86, 13, -1, 0, 0.34],
    [-7.9, -10, 1, 0, -0.69], [-7.96, -29, 1, 1, 0], [7.97, -32, -1, 1, 0.13],
    [-7.88, 19, 1, 1, 0], [7.88, -46, -1, 0, 0], [17, -12, 1, 1, 0], [-18, -28, 1, 1, 0],
  ] as const) {
    streetLamp(x, z, s, Boolean(t), a)
  }

  for (const [x, z, s] of [
    [-8.9, -6, 1.4], [8.8, -9, 1.34], [9, 10, 1.45], [-9.5, 21, 1.27],
    [-8.74, -38, 1.3], [8.5, -34, 1.3], [19, -29, 1.55], [-26, -11, 1.32],
  ] as const) {
    placed('Plane.tree', x, 0.12, z, (x + z) % 6.28, s)
    block(x, z, 0.37, 0.37, 2)
  }

  vehicle(-4.65, 1.33, 0.446, 0, true)
  vehicle(5.23, 1.72, -0.27, 1)
  vehicle(-5.62, -16.74, 2.12, 2)
  vehicle(3.69, -24.3, -0.71, 0, true)
  vehicle(-3.77, -38, 0.46, 1)
  vehicle(3.59, 20.67, -1.18, 2, true)
  vehicle(-20.82, -17, -1.68, 1)
  vehicle(23, -22, 1.36, 2, true)
  vehicle(37.1, -15.44, 0.95, 0)
  vehicle(-33, -24, 0.5, 0, true)

  onFire(-4.22, 1.56, 2.47, 4.04)
  onFire(3.31, 1.44, -23.75, 4.67)
  onFire(3.3, 1.93, 21.08, 3.72)
  onFire(23.78, 1.68, -21.92, 4.24)
  onFire(-32, 1.17, -23, 4.84)
  onFire(-10.6, 9.63, -5.4, 3.44)
  onFire(9.7, 1.25, -33, 3.89)
  onFire(-5.86, 0.72, 17.8, 2.4)

  for (const values of [
    [-5.5, 6.43, -0.38, 3.57], [6.61, 7.72, 0.72, 2.58], [-5.85, -8.22, 0.36],
    [2.86, -12.97, 0.78], [0.41, -30, -0.26], [7.36, -38, 0.31],
    [-4.52, 15.78, -0.6], [-8.84, 10, 0.46], [14, -22, 2], [-14, -24, 1.13],
    [31, -17, 0.55], [-27, -18, 0.15],
  ] as const) {
    barrier(values[0], values[1], values[2], values[3] ?? 3.1)
  }
  for (const [x, z, angle, len] of [[0, 26, 0, 21], [0, -49, 0, 21], [-41, -20, PI / 2, 15.9], [41, -20, PI / 2, 15.9]] as const) {
    barricade(x, z, angle, len)
  }

  for (const [x, z, r, count, h] of [
    [-8.2, 2.1, 3.5, 86, 1.52], [8.12, -1, 3.4, 84, 1.34], [-5.1, 7.35, 2.2, 42, 0.75],
    [6.4, 8.1, 2, 57, 0.69], [-9.4, -7.74, 3, 97, 1.3], [7.6, -31.78, 3.5, 88, 1.51],
    [-4, -16, 2.27, 29, 1], [2.3, -24, 2, 40, 1], [-7.4, 18, 3.38, 69, 1],
    [17, -26, 3.1, 54, 1], [-17.3, -13.76, 3, 75, 1], [3, -46, 4.5, 126, 1.4],
  ] as const) {
    // 瓦砾是整体网格；count 只用于还原原版随机种子序列，不生成大量额外对象。
    void count
    rubble(x, z, r, h)
  }

  for (const [x, z] of [[-6, 4.4], [6.6, -6.3], [-6, -7.03], [9.42, 3.8], [-8, -32.4], [1.8, 21.5], [15, -14.9], [-19, -25.4]]) {
    placed('Drum', x, 0, z, ((x * 31.7 + z * 17.3) % 3) - 1.5)
    block(x, z, 0.6, 0.6, 1)
  }

  for (const [x, z] of [[-7.1, -8.55], [8.73, 7.3], [8.74, -36.65], [-6.81, -42.3], [-31, -25.65], [28, -15.42]]) {
    placed('Sandbags', x, 0, z)
    block(x, z, 0.575, 3.94, 0.8)
  }

  for (const [x, z, scale] of [[-1.85, 6.75, 0.85], [2.4, -6.2, 0.85], [3, -20, 0.85], [1, 24, 0.85], [-4, -37, 0.85]]) {
    placed('Sewer', x, -0.006, z, 0.15, [scale, 0.46, scale])
  }

  return root
}
