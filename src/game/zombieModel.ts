import { ORIGINAL_VAULT } from './zombieVaultManifest'

// 原版提取模型库，gzip 存储以减少传输体积。
const vaultUrl = `${import.meta.env.BASE_URL}models/district.bin`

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

export interface VaultLoadState {
  loaded: number
  /** 服务器未返回 content-length 时缺失。 */
  total?: number
  decoding: boolean
}

type VaultProgressListener = (state: VaultLoadState) => void

const loadState: VaultLoadState = { loaded: 0, decoding: false }
const progressListeners = new Set<VaultProgressListener>()

function emitProgress() {
  for (const listener of progressListeners) listener({ ...loadState })
}

/** 订阅预加载进度；订阅时立即回放当前状态。 */
export function subscribeVaultProgress(listener: VaultProgressListener) {
  progressListeners.add(listener)
  listener({ ...loadState })
  return () => {
    progressListeners.delete(listener)
  }
}

function decode(buffer: ArrayBuffer) {
  const result: Record<string, ZombieMeshData> = {}
  for (const [name, entry] of Object.entries(ORIGINAL_VAULT)) {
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

async function downloadVault() {
  const res = await fetch(vaultUrl)
  if (!res.ok) throw new Error('原版模型数据加载失败：' + res.status)
  loadState.total = Number(res.headers.get('content-length')) || undefined
  emitProgress()

  if (!res.body) {
    const buffer = await res.arrayBuffer()
    loadState.loaded = buffer.byteLength
    loadState.total ??= buffer.byteLength
    emitProgress()
    return buffer
  }

  const reader = res.body.getReader()
  const chunks: Uint8Array[] = []
  let loaded = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    if (value) {
      chunks.push(value)
      loaded += value.byteLength
      loadState.loaded = loaded
      emitProgress()
    }
  }
  const buffer = new Uint8Array(loaded)
  let offset = 0
  for (const chunk of chunks) {
    buffer.set(chunk, offset)
    offset += chunk.byteLength
  }
  return buffer.buffer
}

/** 启动时即开始加载；失败后再次调用会重新请求，成功后共享同一个 Promise。 */
export function loadZombieVault(): Promise<void> {
  if (decoded) return Promise.resolve()
  if (!loading) {
    loadState.loaded = 0
    loadState.total = undefined
    loadState.decoding = false
    loading = downloadVault()
      .then(async (buffer) => {
        loadState.decoding = true
        emitProgress()
        const bytes = new Uint8Array(buffer)
        // public/models/district.bin 以 gzip 存储，GitHub Pages 不会自动按传输编码解压。
        if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
          if (!('DecompressionStream' in window)) throw new Error('当前浏览器不支持 gzip 模型解码')
          const stream = new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'))
          return new Response(stream).arrayBuffer()
        }
        return buffer
      })
      .then((buffer) => {
        decode(buffer)
        loadState.decoding = false
        if (loadState.total) loadState.loaded = loadState.total
        emitProgress()
      })
      .catch((error) => {
        loading = null
        loadState.decoding = false
        throw error
      })
  }
  return loading
}

export function isZombieVaultReady(): boolean {
  return decoded !== null
}

export function getOriginalMesh(name: string): ZombieMeshData {
  if (!decoded) throw new Error('原版模型库尚未加载完成：' + name)
  const mesh = decoded[name]
  if (!mesh) throw new Error('缺少原版模型：' + name)
  return mesh
}

export function getZombieMesh(name: string): ZombieMeshData {
  return getOriginalMesh(name)
}

void loadZombieVault()
