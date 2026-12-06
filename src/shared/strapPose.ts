/** Worn pose of a shoulder strap. Both ends stay on the back face. The bow is a U away from that face. */

export const BACK_SIDES = ['front', 'back', 'left', 'right'] as const
export type BackSide = (typeof BACK_SIDES)[number]

export type CmPoint = { x: number; y: number; z: number }

const STEPS = 16

export function isBackSide(value: unknown): value is BackSide {
  return typeof value === 'string' && BACK_SIDES.some((side) => side === value)
}

function add(a: CmPoint, b: CmPoint, scale = 1): CmPoint {
  return { x: a.x + b.x * scale, y: a.y + b.y * scale, z: a.z + b.z * scale }
}

function mul(a: CmPoint, scale: number): CmPoint {
  return { x: a.x * scale, y: a.y * scale, z: a.z * scale }
}

export function backFrame(side: BackSide): { normal: CmPoint; right: CmPoint; up: CmPoint } {
  if (side === 'front') return { normal: { x: 0, y: 0, z: 1 }, right: { x: -1, y: 0, z: 0 }, up: { x: 0, y: 1, z: 0 } }
  if (side === 'left') return { normal: { x: -1, y: 0, z: 0 }, right: { x: 0, y: 0, z: -1 }, up: { x: 0, y: 1, z: 0 } }
  if (side === 'right') return { normal: { x: 1, y: 0, z: 0 }, right: { x: 0, y: 0, z: 1 }, up: { x: 0, y: 1, z: 0 } }
  return { normal: { x: 0, y: 0, z: -1 }, right: { x: 1, y: 0, z: 0 }, up: { x: 0, y: 1, z: 0 } }
}

function faceHalf(
  side: BackSide,
  widthCm: number,
  heightCm: number,
  depthCm: number,
): { right: number; up: number; center: CmPoint } {
  if (side === 'left' || side === 'right') {
    return {
      right: depthCm / 2,
      up: heightCm / 2,
      center: { x: side === 'left' ? -widthCm / 2 : widthCm / 2, y: 0, z: 0 },
    }
  }
  return {
    right: widthCm / 2,
    up: heightCm / 2,
    center: { x: 0, y: 0, z: side === 'front' ? depthCm / 2 : -depthCm / 2 },
  }
}

export type StrapLoop = {
  points: CmPoint[]
  widths: number[]
  thickness: number
}

/** Top end near the top of the back, bottom end at the lower corner. The middle bows outward. */
export function shoulderLoop(input: {
  which: 'left' | 'right' | 'center'
  back: BackSide
  widthCm: number
  heightCm: number
  depthCm: number
  lengthCm: number
  widthTopCm: number
  widthBottomCm: number
  curvature: number
  paddingCm: number
}): StrapLoop {
  const frame = backFrame(input.back)
  const face = faceHalf(input.back, input.widthCm, input.heightCm, input.depthCm)
  const sign = input.which === 'right' ? 1 : input.which === 'left' ? -1 : 0
  const topRight = sign * Math.min(Math.max(face.right * 0.28, 2.2), face.right - 1)
  const bottomRight = sign * Math.max(face.right - 2.2, Math.abs(topRight))
  const top = add(add(face.center, mul(frame.right, topRight)), mul(frame.up, face.up - 1.8))
  const bottom = add(add(face.center, mul(frame.right, bottomRight)), mul(frame.up, -face.up + 2))
  const lift = 0.6
  const topLift = add(top, mul(frame.normal, lift))
  const bottomLift = add(bottom, mul(frame.normal, lift))
  const chord = Math.hypot(topLift.x - bottomLift.x, topLift.y - bottomLift.y, topLift.z - bottomLift.z)
  const curve = Math.min(1, Math.max(0, input.curvature))
  let bulge = (chord / 2) * (0.45 + 0.55 * curve)
  const semicircle = (Math.PI * chord) / 2
  if (input.lengthCm > semicircle && semicircle > 1) {
    bulge = Math.min(chord * 0.92, bulge * (input.lengthCm / semicircle))
  }
  const thickness = Math.min(3.2, Math.max(1.8, input.paddingCm * 2.1))
  const points: CmPoint[] = []
  const widths: number[] = []
  for (let step = 0; step <= STEPS; step += 1) {
    const t = step / STEPS
    const base = {
      x: topLift.x + (bottomLift.x - topLift.x) * t,
      y: topLift.y + (bottomLift.y - topLift.y) * t,
      z: topLift.z + (bottomLift.z - topLift.z) * t,
    }
    points.push(add(base, mul(frame.normal, Math.sin(Math.PI * t) * bulge)))
    const width = input.widthTopCm + (input.widthBottomCm - input.widthTopCm) * t
    widths.push(Math.max(width, 2))
  }
  return { points, widths, thickness }
}

export function pointAlong(points: CmPoint[], distanceCm: number): CmPoint {
  const first = points[0]
  if (!first) return { x: 0, y: 0, z: 0 }
  let left = Math.max(0, distanceCm)
  for (let index = 1; index < points.length; index += 1) {
    const from = points[index - 1]
    const to = points[index]
    if (!from || !to) continue
    const span = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z)
    if (left <= span || index === points.length - 1) {
      const t = span < 1e-6 ? 0 : Math.min(1, left / span)
      return { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t, z: from.z + (to.z - from.z) * t }
    }
    left -= span
  }
  return points[points.length - 1] ?? first
}

export function loopLength(points: CmPoint[]): number {
  let total = 0
  for (let index = 1; index < points.length; index += 1) {
    const from = points[index - 1]
    const to = points[index]
    if (!from || !to) continue
    total += Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z)
  }
  return total
}
