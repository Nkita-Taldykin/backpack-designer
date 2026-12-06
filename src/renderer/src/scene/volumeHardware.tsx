import { useFrame, useThree } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef } from 'react'
import { BufferGeometry, DoubleSide, Euler, Vector3, type Group } from 'three'
import { contourSizeCm, hardwareStations, type Panel } from '../../../shared/project'
import { fabricTexture } from './fabric'
import { fillSweep, type SweepSample } from './sweep'

export function placeHardware(
  panel: Panel,
  widthCm: number,
  heightCm: number,
  depthCm: number,
): { position: [number, number, number]; rotation?: [number, number, number]; scale?: [number, number, number] } {
  const size = contourSizeCm(panel.contourCm)
  const pad = panel.shape?.paddingCm ?? 0.2
  const top = heightCm / 2

  if (panel.kind === 'handle') {
    const span = size.widthCm
    let x = -span / 2
    if (panel.id === 'handle-left') x = -widthCm * 0.28 - span / 2
    if (panel.id === 'handle-right') x = widthCm * 0.28 - span / 2
    return { position: [x, top, -span * 0.08] }
  }

  if (panel.id === 'strap-sternum') {
    return {
      position: [widthCm * 0.06, top * 0.35, depthCm / 2],
      rotation: [0, 0, Math.PI / 2],
    }
  }

  if (panel.id === 'strap-shoulder') {
    return {
      position: [-widthCm / 2 - pad - 0.2, top - size.heightCm, size.widthCm / 2],
      rotation: [0, Math.PI / 2, 0],
    }
  }

  if (panel.id === 'strap-right') {
    return {
      position: [widthCm * 0.12 + size.widthCm, top - 1 - size.heightCm, -depthCm / 2 - pad],
      scale: [-1, 1, 1],
    }
  }
  return { position: [-widthCm * 0.12 - size.widthCm, top - 1 - size.heightCm, -depthCm / 2 - pad] }
}

function toSamples(points: Vector3[], stations: { widthCm: number; thicknessCm: number }[]): SweepSample[] {
  return points.map((point, index) => ({
    x: point.x,
    y: point.y,
    z: point.z,
    width: stations[index]?.widthCm ?? 2,
    thickness: Math.max(stations[index]?.thicknessCm ?? 0.4, 0.35),
  }))
}

function Buckle({ width }: { width: number }) {
  const frame = Math.max(width * 0.92, 1.6)
  return (
    <group>
      <mesh castShadow>
        <boxGeometry args={[frame, frame * 0.62, 0.42]} />
        <meshStandardMaterial color="#242424" metalness={0.64} roughness={0.3} />
      </mesh>
      <mesh position={[0, 0, 0.24]}>
        <boxGeometry args={[frame * 0.28, frame * 0.48, 0.16]} />
        <meshStandardMaterial color="#8a8a8a" metalness={0.55} roughness={0.32} />
      </mesh>
    </group>
  )
}

/**
 * A padded strap or handle. In preview the path lags behind the camera on a short spring.
 * In edit it stays on the exact centerline.
 */
export function VolumePiece({
  panel,
  widthCm,
  heightCm,
  depthCm,
  preview,
  color,
}: {
  panel: Panel
  widthCm: number
  heightCm: number
  depthCm: number
  preview: boolean
  color: string
}) {
  const stations = useMemo(() => hardwareStations(panel) ?? [], [panel])
  const placed = useMemo(() => placeHardware(panel, widthCm, heightCm, depthCm), [panel, widthCm, heightCm, depthCm])
  const rest = useMemo(() => {
    return stations.map((station) => {
      const point = new Vector3(station.xCm, station.yCm, 0)
      if (placed.scale) point.multiply(new Vector3(...placed.scale))
      if (placed.rotation) point.applyEuler(new Euler(...placed.rotation))
      point.add(new Vector3(...placed.position))
      return point
    })
  }, [placed, stations])
  const geometry = useMemo(() => new BufferGeometry(), [])
  const live = useRef<Vector3[]>([])
  const previous = useRef<Vector3[]>([])
  const lastCam = useRef(new Vector3())
  const cameraReady = useRef(false)
  const wasPreview = useRef(false)
  const buckle = useRef<Group>(null)
  const impulse = useRef(new Vector3())
  const spring = useRef(new Vector3())
  const velocity = useRef(new Vector3())
  const { camera } = useThree()
  const webbing = fabricTexture('webbing')
  const showBuckle = panel.kind === 'strap' && rest.length > 2
  const buckleIndex = Math.min(rest.length - 1, Math.max(1, Math.floor(rest.length * 0.38)))

  useLayoutEffect(() => {
    live.current = rest.map((point) => point.clone())
    previous.current = rest.map((point) => point.clone())
    fillSweep(geometry, toSamples(rest, stations))
    cameraReady.current = false
  }, [geometry, rest, stations])

  useLayoutEffect(() => () => geometry.dispose(), [geometry])

  useFrame((_, delta) => {
    const buckleMesh = buckle.current
    if (!preview) {
      if (wasPreview.current) {
        fillSweep(geometry, toSamples(rest, stations))
        live.current = rest.map((point) => point.clone())
        previous.current = rest.map((point) => point.clone())
        wasPreview.current = false
      }
      if (buckleMesh && rest[buckleIndex]) buckleMesh.position.copy(rest[buckleIndex])
      return
    }
    wasPreview.current = true
    if (live.current.length !== rest.length) {
      live.current = rest.map((point) => point.clone())
      previous.current = rest.map((point) => point.clone())
    }
    const dt = Math.min(delta, 0.032)
    if (!cameraReady.current) {
      lastCam.current.copy(camera.position)
      cameraReady.current = true
    }
    impulse.current.copy(camera.position).sub(lastCam.current)
    lastCam.current.copy(camera.position)
    const points = live.current
    const prior = previous.current
    for (let index = 1; index < points.length; index += 1) {
      const pos = points[index]
      const before = prior[index]
      const anchor = rest[index]
      if (!pos || !before || !anchor) continue
      velocity.current.copy(pos).sub(before).multiplyScalar(0.78)
      before.copy(pos)
      pos.add(velocity.current)
      spring.current.copy(anchor).sub(pos).multiplyScalar(8 * dt)
      pos.add(spring.current)
      pos.addScaledVector(impulse.current, -0.42)
      pos.y -= 18 * dt * (index / (points.length - 1))
      if (pos.distanceTo(anchor) > 4.5) pos.lerp(anchor, 0.45)
    }
    if (points[0] && rest[0]) {
      points[0].copy(rest[0])
      prior[0].copy(rest[0])
    }
    fillSweep(geometry, toSamples(points, stations))
    if (buckleMesh && points[buckleIndex]) buckleMesh.position.copy(points[buckleIndex])
  })

  if (stations.length < 2) return null

  return (
    <group>
      <mesh geometry={geometry} castShadow receiveShadow>
        <meshStandardMaterial color={color} map={webbing} roughness={0.8} side={DoubleSide} />
      </mesh>
      {showBuckle ? (
        <group ref={buckle} position={rest[buckleIndex]}>
          <Buckle width={stations[buckleIndex]?.widthCm ?? 3} />
        </group>
      ) : null}
    </group>
  )
}
