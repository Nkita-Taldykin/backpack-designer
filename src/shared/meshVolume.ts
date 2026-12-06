export type TriangleCm = {
  ax: number
  ay: number
  az: number
  bx: number
  by: number
  bz: number
  cx: number
  cy: number
  cz: number
}

export type VolumeReport = {
  liters: number
  method: 'shell' | 'grid' | 'box'
  note: string
}

const SHELL_NOTE = 'Volume from the closed surface of the model.'
const GRID_NOTE = 'Volume from a 1 cm grid, because this model is not a closed shell.'
const BOX_NOTE = 'Volume from the outer width, height, and depth.'

/** Absolute volume of a triangle soup, in liters. A closed shell gives the interior. */
export function shellVolumeLiters(triangles: TriangleCm[]): number {
  let sum = 0
  for (const triangle of triangles) {
    sum +=
      triangle.ax * (triangle.by * triangle.cz - triangle.bz * triangle.cy) +
      triangle.ay * (triangle.bz * triangle.cx - triangle.bx * triangle.cz) +
      triangle.az * (triangle.bx * triangle.cy - triangle.by * triangle.cx)
  }
  return Math.abs(sum) / 6000
}

/**
 * Liters for a model already scaled into centimeters.
 * A closed shell uses the surface. An open mesh uses a coarse grid, then the outer box.
 */
export function measureModelVolume(
  triangles: TriangleCm[],
  widthCm: number,
  heightCm: number,
  depthCm: number,
): VolumeReport {
  const box = (widthCm * heightCm * depthCm) / 1000
  const shell = triangles.length > 0 && triangles.length <= 250000 ? shellVolumeLiters(triangles) : 0
  if (shell > box * 0.02 && shell < box * 1.05) {
    return { liters: shell, method: 'shell', note: SHELL_NOTE }
  }
  const grid = gridVolumeLiters(triangles, widthCm, heightCm, depthCm)
  if (grid > box * 0.02) {
    return { liters: grid, method: 'grid', note: GRID_NOTE }
  }
  return { liters: box, method: 'box', note: BOX_NOTE }
}

function gridVolumeLiters(triangles: TriangleCm[], widthCm: number, heightCm: number, depthCm: number): number {
  if (triangles.length === 0) return 0
  const steps = 24
  const sx = widthCm / steps
  const sy = heightCm / steps
  const sz = depthCm / steps
  if (sx <= 0 || sy <= 0 || sz <= 0) return 0
  const blocked = new Uint8Array(steps * steps * steps)
  const originX = -widthCm / 2
  const originY = -heightCm / 2
  const originZ = -depthCm / 2
  for (const triangle of triangles) {
    markTriangle(blocked, steps, originX, originY, originZ, sx, sy, sz, triangle)
  }
  const outside = new Uint8Array(blocked.length)
  const queue: number[] = []
  const push = (index: number) => {
    if (index < 0 || index >= blocked.length || blocked[index] || outside[index]) return
    outside[index] = 1
    queue.push(index)
  }
  for (let x = 0; x < steps; x += 1) {
    for (let y = 0; y < steps; y += 1) {
      push(indexOf(steps, x, y, 0))
      push(indexOf(steps, x, y, steps - 1))
    }
  }
  for (let x = 0; x < steps; x += 1) {
    for (let z = 0; z < steps; z += 1) {
      push(indexOf(steps, x, 0, z))
      push(indexOf(steps, x, steps - 1, z))
    }
  }
  for (let y = 0; y < steps; y += 1) {
    for (let z = 0; z < steps; z += 1) {
      push(indexOf(steps, 0, y, z))
      push(indexOf(steps, steps - 1, y, z))
    }
  }
  for (let cursor = 0; cursor < queue.length; cursor += 1) {
    const index = queue[cursor]
    if (index === undefined) continue
    const x = index % steps
    const y = Math.floor(index / steps) % steps
    const z = Math.floor(index / (steps * steps))
    push(indexOf(steps, x - 1, y, z))
    push(indexOf(steps, x + 1, y, z))
    push(indexOf(steps, x, y - 1, z))
    push(indexOf(steps, x, y + 1, z))
    push(indexOf(steps, x, y, z - 1))
    push(indexOf(steps, x, y, z + 1))
  }
  let inside = 0
  for (let index = 0; index < blocked.length; index += 1) {
    if (!outside[index]) inside += 1
  }
  return (inside * sx * sy * sz) / 1000
}

function indexOf(steps: number, x: number, y: number, z: number): number {
  if (x < 0 || y < 0 || z < 0 || x >= steps || y >= steps || z >= steps) return -1
  return x + y * steps + z * steps * steps
}

function markTriangle(
  blocked: Uint8Array,
  steps: number,
  originX: number,
  originY: number,
  originZ: number,
  sx: number,
  sy: number,
  sz: number,
  triangle: TriangleCm,
): void {
  const minX = Math.min(triangle.ax, triangle.bx, triangle.cx)
  const maxX = Math.max(triangle.ax, triangle.bx, triangle.cx)
  const minY = Math.min(triangle.ay, triangle.by, triangle.cy)
  const maxY = Math.max(triangle.ay, triangle.by, triangle.cy)
  const minZ = Math.min(triangle.az, triangle.bz, triangle.cz)
  const maxZ = Math.max(triangle.az, triangle.bz, triangle.cz)
  const x0 = Math.max(0, Math.floor((minX - originX) / sx))
  const x1 = Math.min(steps - 1, Math.floor((maxX - originX) / sx))
  const y0 = Math.max(0, Math.floor((minY - originY) / sy))
  const y1 = Math.min(steps - 1, Math.floor((maxY - originY) / sy))
  const z0 = Math.max(0, Math.floor((minZ - originZ) / sz))
  const z1 = Math.min(steps - 1, Math.floor((maxZ - originZ) / sz))
  for (let x = x0; x <= x1; x += 1) {
    for (let y = y0; y <= y1; y += 1) {
      for (let z = z0; z <= z1; z += 1) {
        blocked[indexOf(steps, x, y, z)] = 1
      }
    }
  }
}
