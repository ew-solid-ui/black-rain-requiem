import vaultUrl from './zombieVault.bin?url'
import { ZOMBIE_VAULT } from './zombieVaultManifest'

/** 与原版 stream.js 解码后一致的网格数据 */
export interface ZombieMeshData {
  name: string
  count: number
  position: Float32Array
  /** Int8 量化法线，读取时需按 /127 归一化（与原版 BufferAttribute normalized 行为一致） */
  normal: Int8Array
  tint: Float32Array
  kind: Uint8Array
  index: Uint16Array | Uint32Array
}

let decoded: Record<string, ZombieMeshData> | null = null
let loading: Promise<void> | null = null

function decode(buffer: ArrayBuffer) {
  const result: Record<string, ZombieMeshData> = {}
  for (const [name, entry] of Object.entries(ZOMBIE_VAULT)) {
    const [offset, n, indices, x, y, z, w, h, d] = entry
    const posBytes = n * 6
    const normBytes = n * 3
    const tintBytes = n * 3
    const kindBytes = n
    const use32 = n > 65534
    const idxBytes = indices * (use32 ? 4 : 2)

    const posRaw = new Uint16Array(buffer.slice(offset, offset + posBytes))
    const normRaw = new Int8Array(buffer.slice(offset + posBytes, offset + posBytes + normBytes))
    const tintRaw = new Uint8Array(
      buffer.slice(offset + posBytes + normBytes, offset + posBytes + normBytes + tintBytes),
    )
    const kindRaw = new Uint8Array(
      buffer.slice(offset + posBytes + normBytes + tintBytes, offset + posBytes + normBytes + tintBytes + kindBytes),
    )
    const idxStart = offset + posBytes + normBytes + tintBytes + kindBytes
    const index = use32
      ? new Uint32Array(buffer.slice(idxStart, idxStart + idxBytes))
      : new Uint16Array(buffer.slice(idxStart, idxStart + idxBytes))

    const position = new Float32Array(n * 3)
    const tint = new Float32Array(n * 3)
    for (let j = 0; j < n; j++) {
      const l = j * 3
      const k = kindRaw[j] === 6 ? 1 / 128 : 1 / 255
      position[l] = x + (posRaw[l] * w) / 65535
      position[l + 1] = y + (posRaw[l + 1] * h) / 65535
      position[l + 2] = z + (posRaw[l + 2] * d) / 65535
      tint[l] = tintRaw[l] * k
      tint[l + 1] = tintRaw[l + 1] * k
      tint[l + 2] = tintRaw[l + 2] * k
    }

    result[name] = {
      name,
      count: n,
      position,
      normal: normRaw,
      tint,
      kind: kindRaw,
      index,
    }
  }
  decoded = result
}

/** 启动时即开始加载；加载完成前不会创建感染者实例 */
export function loadZombieVault(): Promise<void> {
  if (!loading) {
    loading = fetch(vaultUrl)
      .then((res) => {
        if (!res.ok) throw new Error('感染者模型数据加载失败：' + res.status)
        return res.arrayBuffer()
      })
      .then(decode)
  }
  return loading
}

export function isZombieVaultReady(): boolean {
  return decoded !== null
}

export function getZombieMesh(name: string): ZombieMeshData {
  if (!decoded) throw new Error('感染者模型尚未加载完成：' + name)
  const mesh = decoded[name]
  if (!mesh) throw new Error('缺少感染者模型：' + name)
  return mesh
}

void loadZombieVault()
