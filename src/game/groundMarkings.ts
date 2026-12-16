import * as THREE from 'three'

let seed = 730193
const random = () => {
  seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
  return seed / 4294967296
}
const range = (a: number, b: number) => a + random() * (b - a)
const pick = <T,>(values: T[]) => values[Math.floor(random() * values.length)]

function crack(ctx: CanvasRenderingContext2D, x: number, z: number, angle: number, length: number, width: number, depth = 2) {
  ctx.lineWidth = width
  ctx.beginPath()
  ctx.moveTo(x, z)
  const branches: Array<[number, number, number, number, number, number]> = []
  for (let i = 0; i < length; i++) {
    angle += range(-0.64, 0.64)
    const step = range(2, 9)
    x += Math.cos(angle) * step
    z += Math.sin(angle) * step
    ctx.lineTo(x, z)
    if (depth && random() < 0.09) branches.push([x, z, angle + range(-1.8, 1.8), Math.ceil(length * 0.45), width * 0.56, depth - 1])
  }
  ctx.stroke()
  for (const branch of branches) crack(ctx, ...branch)
}

/** 世界坐标 128×128；Canvas 中心对应 (0,-14)。 */
export function createOriginalGroundMarkings() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 2048
  const ctx = canvas.getContext('2d')!
  const scale = 16
  ctx.setTransform(scale, 0, 0, scale, 64 * scale, 78 * scale)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  // 路缘与停车带。
  for (const side of [-1, 1]) {
    const x = side * 9.3
    for (const [start, length] of [[-52, 24], [-12, 39]] as const) {
      ctx.fillStyle = '#c4bba699'
      ctx.fillRect(x - 2.7, start, 0.109, length)
    }
  }

  ctx.fillStyle = '#cfcab8ba'
  for (let z = -48; z < 27; z += 5.6) {
    if (z < -30 || z > -10) ctx.fillRect(-0.083, z, 0.168, 2.68)
  }
  for (const z of [-10.55, -31.8, 17.2]) {
    for (let j = -6; j <= 6; j++) ctx.fillRect(j - 0.255, z, 0.52, 2.5)
    ctx.fillRect(-6, z + 3.22, 12, 0.19)
  }
  for (const x of [-15, 12]) {
    for (let j = -5; j <= 5; j++) ctx.fillRect(x, j - 20.24, 2.57, 0.54)
  }

  // 密集裂纹。
  for (let i = 0; i < 650; i++) {
    const x = range(-44, 44)
    const z = range(-52, 26)
    ctx.save()
    ctx.translate(x, z)
    ctx.scale(0.046, 0.046)
    ctx.strokeStyle = pick(['#242323a0', '#25252399', '#252322bf'])
    crack(ctx, 0, 0, range(0, Math.PI * 2), Math.floor(range(6, 32)), range(1.2, 3.5), 2)
    ctx.restore()
  }
  for (let i = 0; i < 157; i++) {
    let x = range(-8.2, 8.2)
    let z = range(-50, 24)
    if (i % 4 === 0) {
      x = range(-39, 39)
      z = range(-27, -13)
    }
    ctx.save()
    ctx.translate(x, z)
    ctx.rotate(range(0, 6))
    ctx.scale(range(0.023, 0.076), range(0.02, 0.068))
    ctx.strokeStyle = '#211f1de1'
    crack(ctx, 0, 0, 0, Math.floor(range(7, 23)), range(0.91, 2.29), 2)
    ctx.restore()
  }

  // 血迹与积水污点。
  for (const [x, z] of [[-1.57, 4.7], [2.21, 8.4], [3.62, -3.18], [-0.71, -9.34], [-3.38, -25], [2.2, 17.45], [11, -19.41]]) {
    for (let k = 0; k < 68; k++) {
      const angle = range(0, Math.PI * 2)
      const r = random()
      const width = range(0.01, 0.28) * (1 - r)
      ctx.beginPath()
      ctx.fillStyle = pick(['#492019c3', '#380e0bb0', '#311610a1'])
      ctx.ellipse(x + Math.cos(angle) * r * 0.64, z + Math.sin(angle) * r * 1.11, width, width * 0.73, angle, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

export function createGroundMarkingsMesh() {
  const geometry = new THREE.PlaneGeometry(128, 128)
  const material = new THREE.MeshBasicMaterial({
    map: createOriginalGroundMarkings(),
    transparent: true,
    depthWrite: false,
    opacity: 0.86,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.rotation.x = -Math.PI / 2
  mesh.position.set(0, 0.006, -14)
  mesh.renderOrder = 1
  return mesh
}
