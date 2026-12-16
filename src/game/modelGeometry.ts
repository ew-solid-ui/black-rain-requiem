import * as THREE from 'three'
import { getOriginalMesh, type ZombieMeshData } from './zombieModel'

const geometryCache = new Map<string, THREE.BufferGeometry>()

/** 将原版 stream.js 的顶点布局转换为可复用的 Three.js BufferGeometry。 */
export function getOriginalGeometry(name: string): THREE.BufferGeometry {
  const cached = geometryCache.get(name)
  if (cached) return cached

  const data: ZombieMeshData = getOriginalMesh(name)
  const geometry = new THREE.BufferGeometry()
  geometry.setIndex(new THREE.BufferAttribute(data.index, 1))
  geometry.setAttribute('position', new THREE.BufferAttribute(data.position, 3))
  geometry.setAttribute('normal', new THREE.BufferAttribute(data.normal, 3, true))
  geometry.setAttribute('tint', new THREE.BufferAttribute(data.tint, 3))
  geometry.setAttribute('kind', new THREE.BufferAttribute(data.kind, 1))
  // 原版库只给招牌等少量网格提供 UV；其他网格使用零 UV，由世界/局部坐标采样。
  if (!geometry.getAttribute('uv')) {
    geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(data.count * 2), 2))
  }
  geometry.computeBoundingSphere()
  geometry.name = name
  geometryCache.set(name, geometry)
  return geometry
}

export function createOriginalMesh(name: string, material: THREE.Material): THREE.Mesh {
  return new THREE.Mesh(getOriginalGeometry(name), material)
}
