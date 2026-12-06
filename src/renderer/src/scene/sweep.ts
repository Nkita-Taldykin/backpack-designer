import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three'

const SIDES = 10

export type SweepSample = {
  x: number
  y: number
  z: number
  width: number
  thickness: number
}

const center = new Vector3()
const side = new Vector3()
const up = new Vector3(0, 0, 1)
const prev = new Vector3()
const next = new Vector3()
const tangent = new Vector3()
const offset = new Vector3()

/** Rounded tube along a short path. Reuses the geometry buffers when the path length stays the same. */
export function fillSweep(geometry: BufferGeometry, samples: SweepSample[]): void {
  if (samples.length < 2) return
  const vertexCount = samples.length * SIDES
  let positions = geometry.getAttribute('position')
  let uvs = geometry.getAttribute('uv')
  if (!positions || positions.count !== vertexCount) {
    positions = new Float32BufferAttribute(vertexCount * 3, 3)
    uvs = new Float32BufferAttribute(vertexCount * 2, 2)
    geometry.setAttribute('position', positions)
    geometry.setAttribute('uv', uvs)
    const indices: number[] = []
    for (let station = 0; station < samples.length - 1; station += 1) {
      for (let step = 0; step < SIDES; step += 1) {
        const a = station * SIDES + step
        const b = station * SIDES + ((step + 1) % SIDES)
        const c = (station + 1) * SIDES + step
        const d = (station + 1) * SIDES + ((step + 1) % SIDES)
        indices.push(a, c, b, b, c, d)
      }
    }
    geometry.setIndex(indices)
  }
  const positionArray = positions.array as Float32Array
  const uvArray = uvs.array as Float32Array
  for (let station = 0; station < samples.length; station += 1) {
    const sample = samples[station]
    center.set(sample.x, sample.y, sample.z)
    const before = samples[Math.max(0, station - 1)]
    const after = samples[Math.min(samples.length - 1, station + 1)]
    prev.set(before.x, before.y, before.z)
    next.set(after.x, after.y, after.z)
    tangent.copy(next).sub(prev)
    if (tangent.lengthSq() < 1e-8) tangent.set(0, 1, 0)
    tangent.normalize()
    side.set(-tangent.y, tangent.x, 0)
    if (side.lengthSq() < 1e-8) side.set(1, 0, 0)
    side.normalize()
    for (let step = 0; step < SIDES; step += 1) {
      const angle = (step / SIDES) * Math.PI * 2
      offset.copy(side).multiplyScalar(Math.cos(angle) * (sample.width / 2))
      offset.addScaledVector(up, Math.sin(angle) * (sample.thickness / 2))
      const vertex = station * SIDES + step
      positionArray[vertex * 3] = center.x + offset.x
      positionArray[vertex * 3 + 1] = center.y + offset.y
      positionArray[vertex * 3 + 2] = center.z + offset.z
      uvArray[vertex * 2] = step / SIDES
      uvArray[vertex * 2 + 1] = station / (samples.length - 1)
    }
  }
  positions.needsUpdate = true
  uvs.needsUpdate = true
  geometry.computeVertexNormals()
  geometry.computeBoundingSphere()
}

export function createSweepGeometry(samples: SweepSample[]): BufferGeometry {
  const geometry = new BufferGeometry()
  fillSweep(geometry, samples)
  return geometry
}
