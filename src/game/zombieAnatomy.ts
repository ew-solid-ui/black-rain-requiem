import * as THREE from 'three'
import { getZombieMesh } from './zombieModel'
import { getZombieMaterial } from './zombieMaterial'

/* --------------------------------------------------------------------------
 * 移植自原版 anatomy.js：每套款式共享一份加权网格，每个感染者拥有独立骨架
 * -------------------------------------------------------------------------- */

export type ZombieStyle = 0 | 1 | 2 | 3
export const ZOMBIE_STYLE_COUNT = 4

export interface ZombieRig {
  root: THREE.Group
  bones: Record<string, THREE.Bone>
  body: THREE.SkinnedMesh
  style: ZombieStyle
}

interface PartDef {
  name: string
  id: string
}

function smoothSat(x: number, a: number, c: number) {
  const t = Math.min(1, Math.max(0, (x - a) / (c - a)))
  return t * t * (3 - 2 * t)
}

const bodies: Array<THREE.BufferGeometry | null> = [null, null, null, null]

function buildBodyGeometry(
  style: ZombieStyle,
  parts: PartDef[],
  offsets: Record<string, THREE.Vector3>,
  boneIndex: Record<string, number>,
): THREE.BufferGeometry {
  const cached = bodies[style]
  if (cached) return cached

  const pos: number[] = []
  const norm: number[] = []
  const tint: number[] = []
  const kind: number[] = []
  const index: number[] = []
  const weights: number[] = []
  const skinId: number[] = []
  const support = new Set<number>()

  for (const { name, id } of parts) {
    const g = getZombieMesh(name)
    const k = kind.length
    const origin = offsets[id]
    const gIndex = g.index
    for (let i = 0; i < gIndex.length; i++) index.push(gIndex[i] + k)

    // 记录倒地求解所需的包络极值顶点
    const extrema = new Array<number>(26).fill(-Infinity)
    const ids = new Array<number>(26)
    for (let i = 0; i < g.count; i += 3) {
      const x = g.position[i * 3]
      const y = g.position[i * 3 + 1]
      const z = g.position[i * 3 + 2]
      let l = 0
      for (let u = -1; u <= 1; u++) {
        for (let v = -1; v <= 1; v++) {
          for (let w = -1; w <= 1; w++) {
            if (!u && !v && !w) continue
            const d = u * x + v * y + w * z
            if (d > extrema[l]) {
              extrema[l] = d
              ids[l] = i + k
            }
            l++
          }
        }
      }
    }
    for (const idv of ids) support.add(idv)

    const side = id.endsWith('-1') ? -1 : 1
    for (let i = 0; i < g.count; i++) {
      const x = g.position[i * 3]
      const y = g.position[i * 3 + 1]
      const z = g.position[i * 3 + 2]
      const t = weights.length
      let r = 1
      pos.push(x + origin.x, y + origin.y, z + origin.z)
      norm.push(
        Math.max(g.normal[i * 3] / 127, -1),
        Math.max(g.normal[i * 3 + 1] / 127, -1),
        Math.max(g.normal[i * 3 + 2] / 127, -1),
      )
      kind.push(g.kind[i])
      tint.push(g.tint[i * 3], g.tint[i * 3 + 1], g.tint[i * 3 + 2])
      const mix = (bone: string, w: number) => {
        if (w <= 0.000001) return
        weights.push(w)
        skinId.push(boneIndex[bone])
        r -= w
      }
      if (id === 'skull') mix('jaw', smoothSat(y, 0.051, 0.028) * smoothSat(z, -0.016, 0.07))
      if (id === 'spine') {
        const n = smoothSat(y, 0.445, 0.543) * smoothSat(Math.abs(x), 0.115, 0.066)
        const d = n * 0.44 * smoothSat(y, 0.532, 0.603)
        mix('neck', n - d)
        mix('skull', d)
        mix('pelvis', 0.44 * smoothSat(y, 0.154, -0.078))
        const m = smoothSat(Math.abs(x), 0.119, 0.234) * smoothSat(y, 0.285, 0.425)
        const s = x < 0 ? -1 : 1
        mix('clavicle' + s, m * 0.56)
        mix('shoulder' + s, m * 0.23)
      }
      if (id.startsWith('shoulder')) {
        mix('clavicle' + side, 0.58 * smoothSat(y, -0.095, 0.041))
        mix('elbow' + side, 0.53 * smoothSat(y, -0.272, -0.39))
      }
      if (id.startsWith('elbow')) {
        mix('shoulder' + side, 0.6 * smoothSat(y, -0.074, 0.025))
        mix('wrist' + side, smoothSat(y, -0.211, -0.296))
      }
      if (id.startsWith('thigh')) {
        mix('pelvis', 0.68 * smoothSat(y, -0.109, 0.026))
        mix('knee' + side, 0.62 * smoothSat(y, -0.36, -0.481))
      }
      if (id.startsWith('knee')) {
        mix('thigh' + side, 0.52 * smoothSat(y, -0.085, 0.017))
        mix('foot' + side, smoothSat(y, -0.294, -0.387))
      }
      mix(id, r)
      if (weights.length > t + 4) throw new Error('Weight envelope at ' + name)
      while (weights.length < t + 4) {
        weights.push(0)
        skinId.push(0)
      }
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setIndex(index)
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3))
  geo.setAttribute('kind', new THREE.Float32BufferAttribute(kind, 1))
  geo.setAttribute('tint', new THREE.Float32BufferAttribute(tint, 3))
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4))
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinId, 4))
  geo.userData.support = Array.from(support)
  bodies[style] = geo
  return geo
}

export function createZombieRig(style: ZombieStyle): ZombieRig {
  const root = new THREE.Group()
  const joints: THREE.Bone[] = []
  const bones: Record<string, THREE.Bone> = {}
  const boneIndex: Record<string, number> = {}
  const parts: PartDef[] = []
  const offsets: Record<string, THREE.Vector3> = {}

  const joint = (
    id: string,
    parent: string,
    offset: [number, number, number],
    asset?: string,
  ) => {
    const bone = new THREE.Bone()
    bone.name = id
    bone.position.set(offset[0], offset[1], offset[2])
    const k = joints.length
    bone.userData.index = k
    bones[id] = bone
    boneIndex[id] = k
    joints.push(bone)
    ;(bones[parent] || root).add(bone)
    offsets[id] = (offsets[parent] ? offsets[parent].clone() : new THREE.Vector3())
      .clone()
      .add(bone.position)
    if (asset) parts.push({ name: asset, id })
    return bone
  }

  joint('pelvis', '', [0, 0.904, 0], `Pelvis.${style}`)
  joint('spine', 'pelvis', [0, 0.04, 0], `Torso.${style}`)
  joint('neck', 'spine', [0, 0.469, 0.024])
  joint('skull', 'neck', [0, 0.1, 0.052], `Skull.${style}`)
  joint('jaw', 'skull', [0, 0.051, 0.039], 'Mandible')
  for (const s of [-1, 1]) {
    const k = `${style}.${s}`
    joint('clavicle' + s, 'spine', [s * 0.068, 0.424, 0.017])
    joint('shoulder' + s, 'clavicle' + s, [s * 0.157, 0.017, -0.017], `Arm.${k}`)
    joint('elbow' + s, 'shoulder' + s, [0, -0.352, 0], `Hand.${k}`)
    joint('wrist' + s, 'elbow' + s, [0, -0.25, 0])
    joint('thigh' + s, 'pelvis', [s * 0.106, 0, 0], `Thigh.${k}`)
    joint('knee' + s, 'thigh' + s, [0, -0.439, 0], `Boot.${k}`)
    joint('foot' + s, 'knee' + s, [0, -0.36, 0])
  }

  const geometry = buildBodyGeometry(style, parts, offsets, boneIndex)
  const body = new THREE.SkinnedMesh(geometry, getZombieMaterial())
  body.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.68, 0), 2.27)
  body.frustumCulled = false
  root.add(body)
  root.updateMatrixWorld(true)
  body.bind(new THREE.Skeleton(joints))
  return { root, bones, body, style }
}
