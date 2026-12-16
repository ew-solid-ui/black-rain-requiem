import * as THREE from 'three'

const CN_FONT = '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", sans-serif'

function mulberry32(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function makeCanvas(width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')!
  return { canvas, ctx }
}

function toTexture(canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1, srgb = true) {
  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(repeatX, repeatY)
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

/** 湿沥青路面贴图 + 粗糙度贴图（水洼处更光滑，更容易反光） */
export function createAsphaltTextures() {
  const size = 512
  const { canvas, ctx } = makeCanvas(size, size)
  ctx.fillStyle = '#1a1d21'
  ctx.fillRect(0, 0, size, size)
  const rnd = mulberry32(1337)
  // 细碎颗粒
  for (let i = 0; i < 5200; i++) {
    const x = rnd() * size
    const y = rnd() * size
    const v = 22 + Math.floor(rnd() * 34)
    ctx.fillStyle = `rgba(${v},${v + 2},${v + 4},${0.25 + rnd() * 0.35})`
    ctx.fillRect(x, y, 1 + rnd() * 2.4, 1 + rnd() * 2.4)
  }
  // 裂缝
  ctx.strokeStyle = 'rgba(6,7,9,0.55)'
  for (let i = 0; i < 14; i++) {
    ctx.lineWidth = 0.8 + rnd() * 1.4
    let x = rnd() * size
    let y = rnd() * size
    ctx.beginPath()
    ctx.moveTo(x, y)
    for (let j = 0; j < 6; j++) {
      x += (rnd() - 0.5) * 46
      y += (rnd() - 0.5) * 46
      ctx.lineTo(x, y)
    }
    ctx.stroke()
  }
  // 水洼色块
  const rough = makeCanvas(size, size)
  rough.ctx.fillStyle = '#a6a6a6'
  rough.ctx.fillRect(0, 0, size, size)
  for (let i = 0; i < 9; i++) {
    const x = rnd() * size
    const y = rnd() * size
    const r = 30 + rnd() * 60
    const grad = ctx.createRadialGradient(x, y, 4, x, y, r)
    grad.addColorStop(0, 'rgba(9,12,16,0.72)')
    grad.addColorStop(0.65, 'rgba(14,18,23,0.36)')
    grad.addColorStop(1, 'rgba(20,24,28,0)')
    ctx.fillStyle = grad
    ctx.beginPath()
    ctx.ellipse(x, y, r, r * (0.5 + rnd() * 0.4), rnd() * 3, 0, Math.PI * 2)
    ctx.fill()

    const rgrad = rough.ctx.createRadialGradient(x, y, 2, x, y, r)
    rgrad.addColorStop(0, 'rgba(10,10,10,0.95)')
    rgrad.addColorStop(0.7, 'rgba(40,40,40,0.55)')
    rgrad.addColorStop(1, 'rgba(90,90,90,0)')
    rough.ctx.fillStyle = rgrad
    rough.ctx.beginPath()
    rough.ctx.ellipse(x, y, r, r * 0.65, rnd() * 3, 0, Math.PI * 2)
    rough.ctx.fill()
  }
  return {
    map: toTexture(canvas, 6, 9),
    roughnessMap: toTexture(rough.canvas, 6, 9, false),
  }
}

/** 建筑立面：墙面 + 斑驳痕迹 + 明暗窗户，同时输出自发光贴图 */
export function createFacadeTextures(seed: number) {
  const rnd = mulberry32(seed)
  const width = 256
  const height = 384
  const { canvas, ctx } = makeCanvas(width, height)
  const emissive = makeCanvas(width, height)
  emissive.ctx.fillStyle = '#000000'
  emissive.ctx.fillRect(0, 0, width, height)

  const palettes = [
    [58, 55, 50],
    [64, 58, 50],
    [48, 52, 55],
    [70, 60, 52],
    [54, 50, 46],
    [44, 48, 50],
  ]
  const base = palettes[Math.floor(rnd() * palettes.length)]
  ctx.fillStyle = `rgb(${base[0]},${base[1]},${base[2]})`
  ctx.fillRect(0, 0, width, height)

  // 墙面脏污与雨痕
  for (let i = 0; i < 260; i++) {
    const x = rnd() * width
    const y = rnd() * height
    const w = 1 + rnd() * 14
    const h = 1 + rnd() * 22
    const dark = rnd() > 0.35
    ctx.fillStyle = dark
      ? `rgba(10,10,12,${0.03 + rnd() * 0.09})`
      : `rgba(190,180,160,${0.015 + rnd() * 0.045})`
    ctx.fillRect(x, y, w, h)
  }
  // 竖向雨痕
  for (let i = 0; i < 26; i++) {
    const x = rnd() * width
    const w = 1 + rnd() * 3
    const grad = ctx.createLinearGradient(0, 0, 0, height)
    grad.addColorStop(0, 'rgba(8,8,10,0.34)')
    grad.addColorStop(0.5, 'rgba(8,8,10,0.12)')
    grad.addColorStop(1, 'rgba(8,8,10,0)')
    ctx.fillStyle = grad
    ctx.fillRect(x, 0, w, height)
  }

  const floors = 3 + Math.floor(rnd() * 3)
  const cols = 3 + Math.floor(rnd() * 2)
  const groundH = 74
  const usableH = height - groundH - 14
  const cellH = usableH / floors
  const cellW = (width - 24) / cols

  for (let f = 0; f < floors; f++) {
    for (let c = 0; c < cols; c++) {
      const x = 12 + c * cellW + cellW * 0.22
      const w = cellW * 0.56
      const y = 12 + f * cellH + cellH * 0.18
      const h = cellH * 0.62
      // 窗框
      ctx.fillStyle = 'rgba(18,17,16,0.95)'
      ctx.fillRect(x - 3, y - 3, w + 6, h + 6)
      const lit = rnd() < 0.26
      if (lit) {
        const warm = rnd() > 0.35
        const g = ctx.createLinearGradient(0, y, 0, y + h)
        if (warm) {
          g.addColorStop(0, 'rgba(255,205,120,0.95)')
          g.addColorStop(1, 'rgba(196,120,48,0.85)')
        } else {
          g.addColorStop(0, 'rgba(150,190,220,0.8)')
          g.addColorStop(1, 'rgba(70,100,130,0.7)')
        }
        ctx.fillStyle = g
        ctx.fillRect(x, y, w, h)
        // 自发光
        const eg = emissive.ctx.createLinearGradient(0, y, 0, y + h)
        if (warm) {
          eg.addColorStop(0, 'rgba(255,190,100,0.9)')
          eg.addColorStop(1, 'rgba(140,80,28,0.75)')
        } else {
          eg.addColorStop(0, 'rgba(110,150,185,0.65)')
          eg.addColorStop(1, 'rgba(40,62,85,0.55)')
        }
        emissive.ctx.fillStyle = eg
        emissive.ctx.fillRect(x, y, w, h)
        // 窗棂
        ctx.fillStyle = 'rgba(20,18,16,0.9)'
        ctx.fillRect(x + w / 2 - 1, y, 2, h)
        ctx.fillRect(x, y + h / 2 - 1, w, 2)
        emissive.ctx.fillStyle = 'rgba(0,0,0,0.95)'
        emissive.ctx.fillRect(x + w / 2 - 1, y, 2, h)
        emissive.ctx.fillRect(x, y + h / 2 - 1, w, 2)
      } else {
        const g = ctx.createLinearGradient(0, y, 0, y + h)
        g.addColorStop(0, 'rgba(22,30,38,0.95)')
        g.addColorStop(1, 'rgba(9,12,16,0.98)')
        ctx.fillStyle = g
        ctx.fillRect(x, y, w, h)
        ctx.fillStyle = 'rgba(120,135,150,0.14)'
        ctx.fillRect(x + 2, y + 2, w * 0.4, h * 0.35)
        ctx.fillStyle = 'rgba(20,18,16,0.9)'
        ctx.fillRect(x + w / 2 - 1, y, 2, h)
        ctx.fillRect(x, y + h / 2 - 1, w, 2)
      }
      // 窗台
      ctx.fillStyle = 'rgba(20,18,16,0.8)'
      ctx.fillRect(x - 5, y + h + 3, w + 10, 3)
      if (rnd() < 0.28) {
        // 破损木板
        ctx.fillStyle = 'rgba(42,30,20,0.85)'
        ctx.save()
        ctx.translate(x + w / 2, y + h / 2)
        ctx.rotate((rnd() - 0.5) * 0.3)
        ctx.fillRect(-w * 0.55, -4, w * 1.1, 7)
        ctx.restore()
      }
    }
  }
  // 底层门面
  ctx.fillStyle = 'rgba(12,12,14,0.9)'
  ctx.fillRect(10, height - groundH, width - 20, groundH - 6)
  const shopLit = rnd() < 0.6
  if (shopLit) {
    const g = ctx.createLinearGradient(0, height - groundH + 8, 0, height - 12)
    g.addColorStop(0, 'rgba(255,196,110,0.55)')
    g.addColorStop(1, 'rgba(120,70,26,0.35)')
    ctx.fillStyle = g
    ctx.fillRect(18, height - groundH + 10, width - 36, groundH - 26)
    const eg = emissive.ctx.createLinearGradient(0, height - groundH + 8, 0, height - 12)
    eg.addColorStop(0, 'rgba(170,110,50,0.5)')
    eg.addColorStop(1, 'rgba(70,40,16,0.28)')
    emissive.ctx.fillStyle = eg
    emissive.ctx.fillRect(18, height - groundH + 10, width - 36, groundH - 26)
  }
  ctx.fillStyle = 'rgba(8,8,10,0.95)'
  ctx.fillRect(width * 0.42, height - groundH + 4, width * 0.16, groundH - 10)

  return {
    map: toTexture(canvas),
    emissiveMap: toTexture(emissive.canvas),
  }
}

/** 霓虹招牌贴图 */
export function createSignTexture(text: string, color: string, sub?: string, vertical = false) {
  const width = vertical ? 160 : 512
  const height = vertical ? 448 : 148
  const { canvas, ctx } = makeCanvas(width, height)
  ctx.clearRect(0, 0, width, height)
  // 底板
  ctx.fillStyle = 'rgba(8,9,12,0.86)'
  const pad = 8
  ctx.beginPath()
  ctx.roundRect(pad, pad, width - pad * 2, height - pad * 2, 10)
  ctx.fill()
  ctx.lineWidth = 3
  ctx.strokeStyle = color
  ctx.shadowColor = color
  ctx.shadowBlur = 14
  ctx.stroke()
  ctx.shadowBlur = 0

  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  if (vertical) {
    const chars = Array.from(text)
    const step = (height - 48) / chars.length
    ctx.font = `700 ${Math.min(64, step * 0.86)}px ${CN_FONT}`
    ctx.fillStyle = '#fff6ea'
    ctx.shadowColor = color
    ctx.shadowBlur = 22
    chars.forEach((ch, i) => {
      ctx.fillText(ch, width / 2, 24 + step * (i + 0.5))
    })
  } else {
    ctx.font = `800 ${sub ? 62 : 72}px ${CN_FONT}`
    ctx.fillStyle = '#fff6ea'
    ctx.shadowColor = color
    ctx.shadowBlur = 24
    ctx.fillText(text, width / 2, sub ? height * 0.42 : height / 2)
    if (sub) {
      ctx.font = `600 20px ${CN_FONT}`
      ctx.fillStyle = color
      ctx.shadowBlur = 10
      ctx.fillText(sub, width / 2, height * 0.76)
    }
  }
  const tex = toTexture(canvas)
  tex.wrapS = THREE.ClampToEdgeWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  return tex
}

/** 钟楼表盘 */
export function createClockTexture() {
  const size = 256
  const { canvas, ctx } = makeCanvas(size, size)
  ctx.clearRect(0, 0, size, size)
  const c = size / 2
  const grad = ctx.createRadialGradient(c, c, 10, c, c, c - 6)
  grad.addColorStop(0, '#f4e3bd')
  grad.addColorStop(0.72, '#d9b97c')
  grad.addColorStop(1, '#8a6a3a')
  ctx.beginPath()
  ctx.arc(c, c, c - 10, 0, Math.PI * 2)
  ctx.fillStyle = grad
  ctx.fill()
  ctx.lineWidth = 10
  ctx.strokeStyle = '#231d15'
  ctx.stroke()
  // 刻度
  ctx.strokeStyle = '#231d15'
  ctx.fillStyle = '#231d15'
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2
    ctx.save()
    ctx.translate(c, c)
    ctx.rotate(a)
    ctx.fillRect(-3, -c + 28, 6, i % 3 === 0 ? 26 : 16)
    ctx.restore()
  }
  ctx.font = `700 26px ${CN_FONT}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('12', c, 44)
  ctx.fillText('3', size - 44, c)
  ctx.fillText('6', c, size - 44)
  ctx.fillText('9', 44, c)
  // 指针
  const drawHand = (angle: number, len: number, width: number) => {
    ctx.save()
    ctx.translate(c, c)
    ctx.rotate(angle)
    ctx.fillStyle = '#1b1610'
    ctx.beginPath()
    ctx.moveTo(-width / 2, 8)
    ctx.lineTo(-width / 2, -len)
    ctx.lineTo(0, -len - width * 1.4)
    ctx.lineTo(width / 2, -len)
    ctx.lineTo(width / 2, 8)
    ctx.closePath()
    ctx.fill()
    ctx.restore()
  }
  drawHand((11.5 / 12) * Math.PI * 2, 58, 12)
  drawHand((52 / 60) * Math.PI * 2, 86, 8)
  const tex = toTexture(canvas)
  tex.wrapS = THREE.ClampToEdgeWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  return tex
}

/** 补给箱贴图（医疗 / 弹药） */
export function createCrateTextures(kind: 'med' | 'ammo') {
  const size = 256
  const { canvas, ctx } = makeCanvas(size, size)
  const col = kind === 'med' ? '#3ddc84' : '#ffb347'
  ctx.fillStyle = '#14171b'
  ctx.fillRect(0, 0, size, size)
  ctx.strokeStyle = '#2a2f36'
  ctx.lineWidth = 10
  ctx.strokeRect(10, 10, size - 20, size - 20)
  // 条纹警示
  ctx.save()
  ctx.globalAlpha = 0.28
  ctx.fillStyle = col
  for (let i = -size; i < size; i += 34) {
    ctx.beginPath()
    ctx.moveTo(i, size)
    ctx.lineTo(i + 16, size)
    ctx.lineTo(i + size + 16, 0)
    ctx.lineTo(i + size, 0)
    ctx.closePath()
    ctx.fill()
  }
  ctx.restore()
  ctx.fillStyle = '#0a0c0e'
  ctx.fillRect(34, 58, size - 68, size - 116)
  ctx.strokeStyle = col
  ctx.lineWidth = 4
  ctx.strokeRect(34, 58, size - 68, size - 116)
  ctx.fillStyle = col
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  if (kind === 'med') {
    ctx.fillRect(size / 2 - 12, 74, 24, 62)
    ctx.fillRect(size / 2 - 31, 93, 62, 24)
    ctx.font = `700 28px ${CN_FONT}`
    ctx.fillText('医疗包', size / 2, size - 52)
  } else {
    // 子弹图标
    for (let i = -1; i <= 1; i++) {
      const x = size / 2 + i * 34
      ctx.beginPath()
      ctx.roundRect(x - 10, 92, 20, 46, 8)
      ctx.fill()
      ctx.fillRect(x - 11, 132, 22, 8)
    }
    ctx.font = `700 28px ${CN_FONT}`
    ctx.fillText('弹药箱', size / 2, size - 52)
  }
  // 亮边
  ctx.strokeStyle = col
  ctx.lineWidth = 6
  ctx.shadowColor = col
  ctx.shadowBlur = 16
  ctx.strokeRect(10, 10, size - 20, size - 20)
  const map = toTexture(canvas)
  map.wrapS = THREE.ClampToEdgeWrapping
  map.wrapT = THREE.ClampToEdgeWrapping
  const emissive = map.clone()
  emissive.needsUpdate = true
  return { map, emissiveMap: emissive }
}

/** 火焰贴图 */
export function createFlameTexture() {
  const size = 128
  const { canvas, ctx } = makeCanvas(size, size)
  const grad = ctx.createRadialGradient(size / 2, size * 0.62, 4, size / 2, size * 0.58, size * 0.5)
  grad.addColorStop(0, 'rgba(255,248,210,1)')
  grad.addColorStop(0.25, 'rgba(255,196,96,0.95)')
  grad.addColorStop(0.55, 'rgba(255,110,32,0.72)')
  grad.addColorStop(0.82, 'rgba(180,42,10,0.28)')
  grad.addColorStop(1, 'rgba(120,20,0,0)')
  ctx.fillStyle = grad
  ctx.beginPath()
  ctx.moveTo(size / 2, 6)
  ctx.bezierCurveTo(size * 0.86, size * 0.42, size * 0.82, size * 0.86, size / 2, size * 0.96)
  ctx.bezierCurveTo(size * 0.18, size * 0.86, size * 0.14, size * 0.42, size / 2, 6)
  ctx.fill()
  const tex = toTexture(canvas)
  tex.wrapS = THREE.ClampToEdgeWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  return tex
}

/** 血迹贴图（地面/墙面喷溅） */
export function createBloodTexture() {
  const size = 128
  const { canvas, ctx } = makeCanvas(size, size)
  ctx.clearRect(0, 0, size, size)
  const rnd = mulberry32(99)
  ctx.fillStyle = 'rgba(74,8,8,0.85)'
  for (let i = 0; i < 16; i++) {
    const x = size / 2 + (rnd() - 0.5) * 62
    const y = size / 2 + (rnd() - 0.5) * 62
    ctx.beginPath()
    ctx.arc(x, y, 3 + rnd() * 13, 0, Math.PI * 2)
    ctx.fill()
  }
  const tex = toTexture(canvas)
  tex.wrapS = THREE.ClampToEdgeWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  return tex
}

/** 枪口火焰贴图 */
export function createMuzzleTexture() {
  const size = 128
  const { canvas, ctx } = makeCanvas(size, size)
  const c = size / 2
  const grad = ctx.createRadialGradient(c, c, 2, c, c, c)
  grad.addColorStop(0, 'rgba(255,255,235,1)')
  grad.addColorStop(0.22, 'rgba(255,224,150,0.95)')
  grad.addColorStop(0.5, 'rgba(255,150,50,0.65)')
  grad.addColorStop(1, 'rgba(255,80,10,0)')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, size, size)
  ctx.translate(c, c)
  ctx.fillStyle = 'rgba(255,238,188,0.9)'
  for (let i = 0; i < 6; i++) {
    ctx.save()
    ctx.rotate((i / 6) * Math.PI * 2 + 0.3)
    ctx.beginPath()
    ctx.ellipse(0, -30, 5, 26, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }
  const tex = toTexture(canvas)
  tex.wrapS = THREE.ClampToEdgeWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  return tex
}

/** 卡车货箱帆布（编号 07） */
export function createTruckTexture() {
  const { canvas, ctx } = makeCanvas(256, 128)
  ctx.fillStyle = '#3b4131'
  ctx.fillRect(0, 0, 256, 128)
  const rnd = mulberry32(7)
  for (let i = 0; i < 400; i++) {
    ctx.fillStyle = `rgba(${20 + rnd() * 30},${24 + rnd() * 30},${16 + rnd() * 20},0.25)`
    ctx.fillRect(rnd() * 256, rnd() * 128, 2 + rnd() * 8, 2 + rnd() * 8)
  }
  ctx.fillStyle = '#d9d2b8'
  ctx.font = `800 64px ${CN_FONT}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('07', 128, 68)
  const tex = toTexture(canvas)
  tex.wrapS = THREE.ClampToEdgeWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  return tex
}
