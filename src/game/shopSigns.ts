import * as THREE from 'three'
import { getDistrictMaterial } from './districtMaterials'

const storeNames = [
  'LÉKÁRNA', 'KAVÁRNA', 'STARÁ POŠTA', 'POTRAVINY', 'PENSION', 'PEKÁRNA',
  'HOTEL VLTAVA', 'BANKA', 'KNIHY', 'RESTAURACE', 'DROGERIE',
]

let seed = 18092001
const random = () => {
  seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
  return seed / 4294967296
}
const pick = <T,>(values: T[]) => values[Math.floor(random() * values.length)]

function makeSign(text: string, foreground: string, background: string, width = 768, height = 112, vertical = false) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = background
  ctx.fillRect(0, 0, width, height)
  ctx.strokeStyle = foreground
  ctx.globalAlpha = 0.65
  ctx.lineWidth = 3
  ctx.strokeRect(7, 7, width - 14, height - 14)
  ctx.globalAlpha = 1
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = foreground
  if (vertical) {
    const size = height / (text.length + 0.4)
    ctx.font = `bold ${Math.floor(Math.min(width * 0.88, size * 0.88))}px Arial`
    ;[...text].forEach((letter, i) => ctx.fillText(letter, width / 2, (i + 0.74) * size))
  } else {
    ctx.font = `bold ${Math.floor(height * 0.61)}px Georgia`
    ctx.fillText(text, width / 2, height * 0.52, width * 0.91)
  }
  for (let i = 0; i < 130; i++) {
    const x = random() * width
    const y = random() * height
    ctx.fillStyle = random() < 0.65 ? '#08040315' : '#efefe611'
    ctx.fillRect(x, y, 0.4 + random() * 4, 5 + random() * 140)
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

/** 原版 plaque()：带 tint/kind 属性的独立 Canvas 招牌平面。 */
export function addPlaque(
  parent: THREE.Object3D,
  texture: THREE.Texture,
  x: number,
  y: number,
  z: number,
  width: number,
  height: number,
  brightness = 1,
  yaw = 0,
) {
  const geometry = new THREE.PlaneGeometry(width, height)
  const count = geometry.getAttribute('position').count
  geometry.setAttribute('tint', new THREE.BufferAttribute(new Float32Array(count * 3).fill(brightness), 3))
  geometry.setAttribute('kind', new THREE.BufferAttribute(new Float32Array(count).fill(7), 1))
  const material = getDistrictMaterial().clone()
  material.uniforms = THREE.UniformsUtils.clone(getDistrictMaterial().uniforms)
  material.uniforms.picture.value = texture
  const plaque = new THREE.Mesh(geometry, material)
  plaque.position.set(x, y, z)
  plaque.rotation.y = yaw
  parent.add(plaque)
  return plaque
}

export function addStorefrontPlaque(
  parent: THREE.Object3D,
  index: number,
  x = 0,
  y = 3.58,
  z = 0.37,
) {
  const name = storeNames[index % storeNames.length]
  const backgrounds = ['#252f2a', '#312f2d', '#332623', '#252c30']
  const texture = makeSign(name, '#eadcb7', backgrounds[index % backgrounds.length])
  return addPlaque(parent, texture, x, y, z, 6.95, 1.26)
}

export function addHotelSign(parent: THREE.Object3D) {
  const texture = makeSign('HOTEL', '#ff7043', '#411c18', 140, 768, true)
  return addPlaque(parent, texture, 0, 0, 0.193, 1.073, 6, 1.61)
}

export function addVehicleMarkings(parent: THREE.Object3D, kind: number) {
  if (kind === 1) {
    const texture = makeSign('07   ✚', '#e8e1cc', '#393b31', 410, 136)
    addPlaque(parent, texture, 0, 0.835, 3.251, 0.548, 0.173, 1.28)
    for (const side of [-1, 1]) {
      addPlaque(parent, texture, side * 1.341, 1.641, 0.564, 0.862, 0.238, 1.32, side * Math.PI / 2)
    }
  } else if (kind === 2) {
    const texture = makeSign('EVAKUACE   +', '#cccabb', '#4b312a', 708, 124)
    for (const side of [-1, 1]) {
      addPlaque(parent, texture, side * 1.112, 1.312, -0.983, 2.28, 0.3, 1.11, side * Math.PI / 2)
    }
  }
}

function makeNotice(warning: boolean) {
  const canvas = document.createElement('canvas')
  canvas.width = 384
  canvas.height = 512
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = pick(['#aaa188', '#b1a88f', '#b9a783', '#836959'])
  ctx.fillRect(0, 0, 384, 512)
  ctx.lineWidth = 11
  ctx.strokeStyle = '#2c2d26'
  ctx.strokeRect(7, 7, 371, 499)
  ctx.fillStyle = '#862e1a'
  ctx.fillRect(18, 18, 348, 84)
  ctx.fillStyle = '#dcc99d'
  ctx.textAlign = 'center'
  ctx.font = 'bold 47px Arial'
  ctx.fillText(warning ? 'POZOR' : 'KARANTÉNA', 192, 77, 315)
  ctx.strokeStyle = '#37332b'
  ctx.lineWidth = 15
  ctx.beginPath()
  ctx.moveTo(192, 136)
  ctx.lineTo(78, 304)
  ctx.lineTo(307, 304)
  ctx.closePath()
  ctx.stroke()
  ctx.fillStyle = '#37332b'
  ctx.font = 'bold 128px Arial'
  ctx.fillText('!', 192, 287)
  ctx.font = 'bold 34px Arial'
  ctx.fillText('ZÁKAZ VSTUPU', 192, 368, 311)
  for (let j = 0; j < 8; j++) ctx.fillRect(38, 399 + j * 10, 143 + random() * 162, 3 + random() * 3)
  ctx.globalCompositeOperation = 'destination-out'
  for (let i = 0; i < 93; i++) ctx.fillRect(random() * 384, 395 + random() * 120, 1 + random() * 19, 1 + random() * 12)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

export function addQuarantineNotice(parent: THREE.Object3D) {
  const texture = makeNotice(random() < 0.56)
  addPlaque(parent, texture, 0, 1.71, -0.037, 0.697, 1.074, 1.14)
}
