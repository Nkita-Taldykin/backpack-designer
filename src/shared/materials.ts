import type { Panel, ProductElement } from './project'

export type MaterialInfo = {
  id: string
  name: string
  type: string
  thicknessCm: number
  gramsPerSquareMeter: number
  pricePerSquareMeter: number
  difficulty: string
}

/** Local prices are rough estimates for the weight and cost hint. Nothing is ordered online. */
export const MATERIALS: MaterialInfo[] = [
  {
    id: 'nylon',
    name: 'Nylon',
    type: 'fabric',
    thicknessCm: 0.03,
    gramsPerSquareMeter: 210,
    pricePerSquareMeter: 8,
    difficulty: 'Cheap and easy to sew.',
  },
  {
    id: 'waterproof-nylon',
    name: 'Waterproof nylon',
    type: 'fabric',
    thicknessCm: 0.04,
    gramsPerSquareMeter: 240,
    pricePerSquareMeter: 14,
    difficulty: 'Cheap and easy to sew.',
  },
  {
    id: 'polyester',
    name: 'Polyester',
    type: 'fabric',
    thicknessCm: 0.03,
    gramsPerSquareMeter: 160,
    pricePerSquareMeter: 6,
    difficulty: 'Cheap and easy to sew.',
  },
  {
    id: 'cordura',
    name: 'Cordura',
    type: 'fabric',
    thicknessCm: 0.06,
    gramsPerSquareMeter: 500,
    pricePerSquareMeter: 22,
    difficulty: 'Tough cloth. A bit harder to sew.',
  },
  {
    id: 'leather',
    name: 'Leather',
    type: 'leather',
    thicknessCm: 0.15,
    gramsPerSquareMeter: 900,
    pricePerSquareMeter: 80,
    difficulty: 'Expensive, complex, rare contractor.',
  },
]

const HARDWARE_KG: Record<string, number> = {
  zipper: 0.02,
  'hidden-zipper': 0.02,
  'flap-buckle': 0.03,
  'flap-magnet': 0.02,
  velcro: 0.01,
  snap: 0.01,
  carabiner: 0.015,
  'shoe-bag': 0.08,
  'laptop-sleeve': 0.05,
}

export function materialById(id: string): MaterialInfo {
  return MATERIALS.find((item) => item.id === id) ?? MATERIALS[0]
}

export function contourAreaCm2(contour: { xCm: number; yCm: number }[]): number {
  let sum = 0
  for (let index = 0; index < contour.length; index += 1) {
    const current = contour[index]
    const next = contour[(index + 1) % contour.length]
    if (!current || !next) continue
    sum += current.xCm * next.yCm - next.xCm * current.yCm
  }
  return Math.abs(sum) / 2
}

function contourPerimeterCm(contour: { xCm: number; yCm: number }[]): number {
  let sum = 0
  for (let index = 0; index < contour.length; index += 1) {
    const current = contour[index]
    const next = contour[(index + 1) % contour.length]
    if (!current || !next) continue
    sum += Math.hypot(next.xCm - current.xCm, next.yCm - current.yCm)
  }
  return sum
}

export type MaterialUse = {
  id: string
  name: string
  areaM2: number
  weightKg: number
  cost: number
  difficulty: string
}

export function estimateMaterials(panels: Panel[], elements: ProductElement[]): { lines: MaterialUse[]; weightKg: number; cost: number } {
  const lines = new Map<string, MaterialUse>()
  for (const panel of panels) {
    const info = materialById(panel.material)
    const clothCm2 = contourAreaCm2(panel.contourCm) + contourPerimeterCm(panel.contourCm) * panel.seamAllowanceCm
    const areaM2 = clothCm2 / 10000
    const current = lines.get(info.id) ?? {
      id: info.id,
      name: info.name,
      areaM2: 0,
      weightKg: 0,
      cost: 0,
      difficulty: info.difficulty,
    }
    current.areaM2 += areaM2
    current.weightKg += (areaM2 * info.gramsPerSquareMeter) / 1000
    current.cost += areaM2 * info.pricePerSquareMeter
    lines.set(info.id, current)
  }
  let hardwareKg = 0
  for (const element of elements) {
    hardwareKg += HARDWARE_KG[element.closure] ?? HARDWARE_KG[element.kind] ?? 0
  }
  const result = [...lines.values()]
  if (hardwareKg > 0) {
    result.push({
      id: 'hardware',
      name: 'Hardware',
      areaM2: 0,
      weightKg: hardwareKg,
      cost: 0,
      difficulty: 'Buckles, zippers, and clips.',
    })
  }
  const weightKg = result.reduce((sum, line) => sum + line.weightKg, 0)
  const cost = result.reduce((sum, line) => sum + line.cost, 0)
  return { lines: result, weightKg, cost }
}
