import { innerBox, type InnerBox } from './cavity.ts'

export const CRAFT_SHAPES = ['box', 'rounded-box', 'cylinder'] as const
export type CraftShape = (typeof CRAFT_SHAPES)[number]

export type FitSpace = {
  name: string
  lengthCm: number
  widthCm: number
  heightCm: number
}

export type FitItem = {
  id: string
  name: string
  shape: CraftShape
  color: string
  lengthCm: number
  widthCm: number
  heightCm: number
  weightKg: number
  space: string
  placed: boolean
  locked: boolean
  xCm: number
  yCm: number
  zCm: number
  rotXDeg: number
  rotYDeg: number
  rotZDeg: number
}

export type CraftPreset = {
  name: string
  shape: CraftShape
  color: string
  lengthCm: number
  widthCm: number
  heightCm: number
  weightKg: number
}

export type FitSettings = {
  freeRatio: number
  tightRatio: number
  zipRatio: number
  maxWeightKg: number
  items: FitItem[]
}

export type FitVerdict = 'Fits freely' | 'Tight fit' | 'Fits but hard to zip' | 'Does not fit' | 'Overloaded'

export type FitResult = {
  verdict: FitVerdict
  note: string
  freeLengthCm: number
  freeWidthCm: number
  freeHeightCm: number
  freeLiters: number
  overflowCm: number
}

export type PoseReport = {
  fits: boolean
  note: string
  overflowCm: number
  overlapCm: number
  overlapName: string
  volumeLiters: number
}

export type PackReport = {
  usedLiters: number
  freeLiters: number
  fillPercent: number
  cavityLiters: number
  items: { id: string; report: PoseReport }[]
}

type Corner = { x: number; y: number; z: number }

export const FIT_PRESETS: CraftPreset[] = [
  { name: '16-inch laptop', shape: 'rounded-box', color: '#4d6f8f', lengthCm: 36, widthCm: 25, heightCm: 2, weightKg: 1.8 },
  { name: 'A4 notebook', shape: 'box', color: '#d7d2c8', lengthCm: 31, widthCm: 22, heightCm: 1.5, weightKg: 0.4 },
  { name: 'Tablet', shape: 'rounded-box', color: '#2c2c2c', lengthCm: 25, widthCm: 17, heightCm: 0.7, weightKg: 0.5 },
  { name: 'Water bottle', shape: 'cylinder', color: '#3d7ea6', lengthCm: 7, widthCm: 7, heightCm: 24, weightKg: 0.6 },
  { name: 'Umbrella', shape: 'cylinder', color: '#2f3d4a', lengthCm: 8, widthCm: 8, heightCm: 32, weightKg: 0.4 },
  { name: 'Shoes', shape: 'rounded-box', color: '#6b5344', lengthCm: 32, widthCm: 22, heightCm: 12, weightKg: 0.8 },
  { name: 'Toiletry bag', shape: 'rounded-box', color: '#7d8f6a', lengthCm: 22, widthCm: 12, heightCm: 8, weightKg: 0.5 },
  { name: 'Power bank', shape: 'rounded-box', color: '#222222', lengthCm: 14, widthCm: 7, heightCm: 2, weightKg: 0.3 },
  { name: 'Jacket', shape: 'box', color: '#8a4b3a', lengthCm: 30, widthCm: 28, heightCm: 10, weightKg: 0.7 },
]

export function defaultFit(): FitSettings {
  return { freeRatio: 0.85, tightRatio: 1, zipRatio: 1.08, maxWeightKg: 12, items: [] }
}

export function itemVolumeLiters(item: Pick<FitItem, 'shape' | 'lengthCm' | 'widthCm' | 'heightCm'>): number {
  if (item.shape === 'cylinder') {
    const diameter = Math.min(item.lengthCm, item.widthCm)
    return (Math.PI * (diameter / 2) ** 2 * item.heightCm) / 1000
  }
  return (item.lengthCm * item.widthCm * item.heightCm) / 1000
}

export function freshFitItem(preset: CraftPreset, id: string, space = 'product'): FitItem {
  return {
    id,
    name: preset.name,
    shape: preset.shape,
    color: preset.color,
    lengthCm: preset.lengthCm,
    widthCm: preset.widthCm,
    heightCm: preset.heightCm,
    weightKg: preset.weightKg,
    space,
    placed: true,
    locked: false,
    xCm: 0,
    yCm: 0,
    zCm: 0,
    rotXDeg: 0,
    rotYDeg: 0,
    rotZDeg: 0,
  }
}

const ORDERS = [
  [0, 1, 2],
  [0, 2, 1],
  [1, 0, 2],
  [1, 2, 0],
  [2, 0, 1],
  [2, 1, 0],
]

export function checkFit(
  item: Pick<FitItem, 'lengthCm' | 'widthCm' | 'heightCm' | 'weightKg'>,
  space: FitSpace,
  settings: FitSettings,
  usedWeightKg: number,
): FitResult {
  const axes = [item.lengthCm, item.widthCm, item.heightCm]
  let best: FitResult | null = null
  let smallestOverflow = Number.POSITIVE_INFINITY
  for (const order of ORDERS) {
    const length = axes[order[0] ?? 0] ?? 0
    const width = axes[order[1] ?? 0] ?? 0
    const height = axes[order[2] ?? 0] ?? 0
    const overflow = Math.max(0, length - space.lengthCm, width - space.widthCm, height - space.heightCm)
    if (overflow < smallestOverflow) smallestOverflow = overflow
    const ratio = Math.max(length / space.lengthCm, width / space.widthCm, height / space.heightCm)
    let verdict: FitVerdict | null = null
    if (ratio <= settings.freeRatio) verdict = 'Fits freely'
    else if (ratio <= settings.tightRatio) verdict = 'Tight fit'
    else if (ratio <= settings.zipRatio) verdict = 'Fits but hard to zip'
    if (!verdict) continue
    const freeLengthCm = space.lengthCm - length
    const freeWidthCm = space.widthCm - width
    const freeHeightCm = space.heightCm - height
    const candidate: FitResult = {
      verdict,
      note: `${verdict} in ${space.name}.`,
      freeLengthCm,
      freeWidthCm,
      freeHeightCm,
      freeLiters: Math.max(0, (freeLengthCm * freeWidthCm * freeHeightCm) / 1000),
      overflowCm: 0,
    }
    if (!best || candidate.freeLiters > best.freeLiters) best = candidate
  }
  const weight = usedWeightKg + item.weightKg
  if (weight > settings.maxWeightKg) {
    return {
      verdict: 'Overloaded',
      note: `Overloaded. ${weight.toFixed(1)} kg is over the ${settings.maxWeightKg.toFixed(1)} kg limit.`,
      freeLengthCm: best?.freeLengthCm ?? 0,
      freeWidthCm: best?.freeWidthCm ?? 0,
      freeHeightCm: best?.freeHeightCm ?? 0,
      freeLiters: best?.freeLiters ?? 0,
      overflowCm: best ? 0 : smallestOverflow,
    }
  }
  if (!best) {
    const overflow = Number.isFinite(smallestOverflow) ? smallestOverflow : 0
    return {
      verdict: 'Does not fit',
      note: `Does not fit: ${overflow.toFixed(1)} cm too long.`,
      freeLengthCm: 0,
      freeWidthCm: 0,
      freeHeightCm: 0,
      freeLiters: 0,
      overflowCm: overflow,
    }
  }
  return best
}

function rotate(point: Corner, rotX: number, rotY: number, rotZ: number): Corner {
  const ax = (rotX * Math.PI) / 180
  const ay = (rotY * Math.PI) / 180
  const az = (rotZ * Math.PI) / 180
  let x = point.x
  const y = point.y * Math.cos(ax) - point.z * Math.sin(ax)
  let z = point.y * Math.sin(ax) + point.z * Math.cos(ax)
  const x2 = x * Math.cos(ay) + z * Math.sin(ay)
  const z2 = -x * Math.sin(ay) + z * Math.cos(ay)
  x = x2
  z = z2
  const x3 = x * Math.cos(az) - y * Math.sin(az)
  const y3 = x * Math.sin(az) + y * Math.cos(az)
  return { x: x3, y: y3, z }
}

export function itemCorners(item: FitItem): Corner[] {
  const hx = item.lengthCm / 2
  const hy = item.heightCm / 2
  const hz = item.widthCm / 2
  const corners: Corner[] = []
  for (const x of [-hx, hx]) {
    for (const y of [-hy, hy]) {
      for (const z of [-hz, hz]) {
        const turned = rotate({ x, y, z }, item.rotXDeg, item.rotYDeg, item.rotZDeg)
        corners.push({ x: turned.x + item.xCm, y: turned.y + item.yCm, z: turned.z + item.zCm })
      }
    }
  }
  return corners
}

function bounds(corners: Corner[]): { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number } {
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity
  for (const corner of corners) {
    minX = Math.min(minX, corner.x)
    maxX = Math.max(maxX, corner.x)
    minY = Math.min(minY, corner.y)
    maxY = Math.max(maxY, corner.y)
    minZ = Math.min(minZ, corner.z)
    maxZ = Math.max(maxZ, corner.z)
  }
  return { minX, maxX, minY, maxY, minZ, maxZ }
}

export function overflowPastBox(corners: Corner[], box: Pick<InnerBox, 'widthCm' | 'heightCm' | 'depthCm'>): number {
  const hx = box.widthCm / 2
  const hy = box.heightCm / 2
  const hz = box.depthCm / 2
  let overflow = 0
  for (const corner of corners) {
    overflow = Math.max(overflow, Math.abs(corner.x) - hx, Math.abs(corner.y) - hy, Math.abs(corner.z) - hz)
  }
  return Math.max(0, overflow)
}

export function overlapAmount(a: Corner[], b: Corner[]): number {
  const left = bounds(a)
  const right = bounds(b)
  const ox = Math.min(left.maxX, right.maxX) - Math.max(left.minX, right.minX)
  const oy = Math.min(left.maxY, right.maxY) - Math.max(left.minY, right.minY)
  const oz = Math.min(left.maxZ, right.maxZ) - Math.max(left.minZ, right.minZ)
  if (ox <= 0 || oy <= 0 || oz <= 0) return 0
  return Math.min(ox, oy, oz)
}

export function packReport(items: FitItem[], cavity: InnerBox, settings: FitSettings): PackReport {
  const placed = items.filter((item) => item.placed)
  const corners = new Map(placed.map((item) => [item.id, itemCorners(item)]))
  const usedLiters = placed.reduce((sum, item) => sum + itemVolumeLiters(item), 0)
  const freeLiters = Math.max(0, cavity.liters - usedLiters)
  const fillPercent = cavity.liters > 0 ? (usedLiters / cavity.liters) * 100 : 0
  const reports = placed.map((item) => {
    const own = corners.get(item.id) ?? []
    const overflowCm = overflowPastBox(own, cavity)
    let overlapCm = 0
    let overlapName = ''
    for (const other of placed) {
      if (other.id === item.id) continue
      const amount = overlapAmount(own, corners.get(other.id) ?? [])
      if (amount > overlapCm) {
        overlapCm = amount
        overlapName = other.name
      }
    }
    const mathSpace: FitSpace = {
      name: 'the inside',
      lengthCm: cavity.widthCm,
      widthCm: cavity.depthCm,
      heightCm: cavity.heightCm,
    }
    const math = checkFit(item, mathSpace, settings, 0)
    let note = 'Fits'
    if (overflowCm > 0.05) note = `Does not fit: ${overflowCm.toFixed(1)} cm too long.`
    else if (overlapCm > 0.05) note = `Does not fit: overlaps ${overlapName} by ${overlapCm.toFixed(1)} cm.`
    if ((overflowCm > 0.05 || overlapCm > 0.05) && math.verdict !== 'Does not fit' && math.verdict !== 'Overloaded') {
      note = `${note} It fits if you turn it.`
    }
    if (item.weightKg > settings.maxWeightKg) note = `Overloaded. ${note}`
    return {
      id: item.id,
      report: {
        fits: overflowCm <= 0.05 && overlapCm <= 0.05 && item.weightKg <= settings.maxWeightKg,
        note,
        overflowCm,
        overlapCm,
        overlapName,
        volumeLiters: itemVolumeLiters(item),
      },
    }
  })
  return { usedLiters, freeLiters, fillPercent, cavityLiters: cavity.liters, items: reports }
}

export { innerBox }
