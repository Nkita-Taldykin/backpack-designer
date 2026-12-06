import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three'

const cache = new Map<string, CanvasTexture>()

/** A small weave or webbing image built in memory. Nothing is downloaded. */
export function fabricTexture(kind: 'weave' | 'webbing'): CanvasTexture {
  const cached = cache.get(kind)
  if (cached) return cached
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 128
  const context = canvas.getContext('2d')
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.wrapS = RepeatWrapping
  texture.wrapT = RepeatWrapping
  texture.anisotropy = 4
  if (!context) {
    cache.set(kind, texture)
    return texture
  }
  context.fillStyle = '#d9d3c8'
  context.fillRect(0, 0, 128, 128)
  if (kind === 'webbing') {
    for (let y = 0; y < 128; y += 4) {
      context.fillStyle = y % 8 === 0 ? '#b7b0a4' : '#ece7de'
      context.fillRect(0, y, 128, 2)
    }
    texture.repeat.set(1, 5)
  } else {
    for (let y = 0; y < 128; y += 4) {
      context.strokeStyle = y % 8 === 0 ? 'rgba(90, 80, 68, 0.18)' : 'rgba(255, 252, 246, 0.35)'
      context.beginPath()
      context.moveTo(0, y)
      context.lineTo(128, y)
      context.stroke()
    }
    for (let x = 0; x < 128; x += 4) {
      context.strokeStyle = x % 8 === 0 ? 'rgba(90, 80, 68, 0.14)' : 'rgba(255, 252, 246, 0.22)'
      context.beginPath()
      context.moveTo(x, 0)
      context.lineTo(x, 128)
      context.stroke()
    }
    texture.repeat.set(3, 3)
  }
  texture.needsUpdate = true
  cache.set(kind, texture)
  return texture
}
