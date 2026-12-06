export type FitSpace = {
  name: string
  lengthCm: number
  widthCm: number
  heightCm: number
}

export type FitItem = {
  id: string
  name: string
  lengthCm: number
  widthCm: number
  heightCm: number
  weightKg: number
  space: string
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
}

export const FIT_PRESETS: Omit<FitItem, 'id' | 'space'>[] = [
  { name: '16-inch laptop', lengthCm: 36, widthCm: 25, heightCm: 2, weightKg: 1.8 },
  { name: 'A4 notebook', lengthCm: 31, widthCm: 22, heightCm: 1.5, weightKg: 0.4 },
  { name: 'Water bottle', lengthCm: 7, widthCm: 7, heightCm: 24, weightKg: 0.6 },
  { name: 'Umbrella', lengthCm: 8, widthCm: 8, heightCm: 32, weightKg: 0.4 },
  { name: 'Shoes', lengthCm: 32, widthCm: 22, heightCm: 12, weightKg: 0.8 },
  { name: 'Toiletry bag', lengthCm: 22, widthCm: 12, heightCm: 8, weightKg: 0.5 },
]

export function defaultFit(): FitSettings {
  return { freeRatio: 0.85, tightRatio: 1, zipRatio: 1.08, maxWeightKg: 12, items: [] }
}

export function checkFit(item: Pick<FitItem, 'lengthCm' | 'widthCm' | 'heightCm' | 'weightKg'>, space: FitSpace, settings: FitSettings, usedWeightKg: number): FitResult {
  const axes = [item.lengthCm, item.widthCm, item.heightCm]
  const orders = [
    [0, 1, 2],
    [0, 2, 1],
    [1, 0, 2],
    [1, 2, 0],
    [2, 0, 1],
    [2, 1, 0],
  ]
  let best: FitResult | null = null
  for (const order of orders) {
    const length = axes[order[0] ?? 0] ?? 0
    const width = axes[order[1] ?? 0] ?? 0
    const height = axes[order[2] ?? 0] ?? 0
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
    }
  }
  if (!best) {
    return {
      verdict: 'Does not fit',
      note: `Does not fit in ${space.name}.`,
      freeLengthCm: 0,
      freeWidthCm: 0,
      freeHeightCm: 0,
      freeLiters: 0,
    }
  }
  return best
}
