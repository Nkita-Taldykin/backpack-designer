/** Interior used when a mesh has no separate inside. The cavity is the outer box pulled in by the wall. */

export const WALL_CM = 0.6

export type InnerBox = {
  widthCm: number
  heightCm: number
  depthCm: number
  liters: number
  wallCm: number
}

export function innerBox(widthCm: number, heightCm: number, depthCm: number, wallCm = WALL_CM): InnerBox {
  const width = Math.max(1, widthCm - wallCm * 2)
  const height = Math.max(1, heightCm - wallCm * 2)
  const depth = Math.max(1, depthCm - wallCm * 2)
  return {
    widthCm: width,
    heightCm: height,
    depthCm: depth,
    liters: (width * height * depth) / 1000,
    wallCm,
  }
}

export const NO_INTERIOR_NOTE = 'This model has no separate inside. Items sit in the space inside its outer size.'

/** Mesh file units are often meters or millimeters. Pick the centimeter size that still looks like a bag. */
export function boxFromMeshSize(size: { x: number; y: number; z: number }): { widthCm: number; heightCm: number; depthCm: number } {
  let width = Math.abs(size.x)
  let height = Math.abs(size.y)
  let depth = Math.abs(size.z)
  const longest = Math.max(width, height, depth, 1e-6)
  if (longest < 5) {
    width *= 100
    height *= 100
    depth *= 100
  }
  const stretched = Math.max(width, height, depth)
  if (stretched > 200) {
    const scale = 80 / stretched
    width *= scale
    height *= scale
    depth *= scale
  }
  const clamp = (value: number) => Math.min(80, Math.max(5, Math.round(value * 10) / 10))
  return { widthCm: clamp(width), heightCm: clamp(height), depthCm: clamp(depth) }
}
