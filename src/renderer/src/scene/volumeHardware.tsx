import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { BufferGeometry, DoubleSide, Euler, Plane, Raycaster, Vector2, Vector3, type Group } from 'three'
import { contourSizeCm, hardwareStations, type HardwarePatch, type Panel } from '../../../shared/project'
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
    const length = panel.shape?.lengthCm ?? 12
    const band = ((panel.shape?.widthTopCm ?? 2.5) + (panel.shape?.widthBottomCm ?? 2.5)) / 4
    const mount = panel.mountHeightCm ?? 18
    return {
      position: [length / 2, top - 1 - mount - band, -depthCm / 2 - 4.2],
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

function isPinned(panel: Panel, index: number, count: number): boolean {
  if (count < 2) return true
  if (panel.kind === 'handle' || panel.id === 'strap-sternum') return index === 0 || index === count - 1
  return index === count - 1
}

function pushOutOfBody(point: Vector3, widthCm: number, heightCm: number, depthCm: number): void {
  const hx = widthCm / 2
  const hy = heightCm / 2
  const hz = depthCm / 2
  if (Math.abs(point.x) >= hx || Math.abs(point.y) >= hy || Math.abs(point.z) >= hz) return
  const dx = hx - Math.abs(point.x)
  const dy = hy - Math.abs(point.y)
  const dz = hz - Math.abs(point.z)
  const margin = 0.6
  if (dx <= dy && dx <= dz) point.x = Math.sign(point.x || 1) * (hx + margin)
  else if (dy <= dz) point.y = Math.sign(point.y || 1) * (hy + margin)
  else point.z = Math.sign(point.z || 1) * (hz + margin)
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
function HardwareHandles({
  panel,
  rest,
  onChange,
  onDragChange,
}: {
  panel: Panel
  rest: Vector3[]
  onChange: (patch: HardwarePatch) => void
  onDragChange: (dragging: boolean) => void
}) {
  const { camera, gl } = useThree()
  const drag = useRef<'length' | 'width' | 'curve' | 'mount' | null>(null)
  const plane = useRef(new Plane())
  const raycaster = useRef(new Raycaster())
  const pointer = useRef(new Vector2())
  const hit = useRef(new Vector3())
  const startPoint = useRef(new Vector3())
  const startShape = useRef({ length: 1, top: 1, bottom: 1, curve: 0, mount: 18 })
  const onChangeRef = useRef(onChange)
  const onDragRef = useRef(onDragChange)
  onChangeRef.current = onChange
  onDragRef.current = onDragChange

  useEffect(() => {
    const element = gl.domElement
    const onMove = (event: PointerEvent) => {
      const name = drag.current
      const shape = panel.shape
      if (!name || !shape) return
      const rect = element.getBoundingClientRect()
      pointer.current.x = ((event.clientX - rect.left) / rect.width) * 2 - 1
      pointer.current.y = -((event.clientY - rect.top) / rect.height) * 2 + 1
      raycaster.current.setFromCamera(pointer.current, camera)
      const point = raycaster.current.ray.intersectPlane(plane.current, hit.current)
      if (!point || rest.length < 2) return
      const fixed = rest[rest.length - 1]
      const free = rest[0]
      if (!fixed || !free) return
      const direction = free.clone().sub(fixed)
      if (direction.lengthSq() < 1e-6) direction.set(0, -1, 0)
      direction.normalize()
      const side = new Vector3(-direction.y, direction.x, 0)
      if (side.lengthSq() < 1e-6) side.set(1, 0, 0)
      side.normalize()
      const delta = point.clone().sub(startPoint.current)
      const started = startShape.current
      if (name === 'length') onChangeRef.current({ lengthCm: started.length + delta.dot(direction) })
      if (name === 'width') {
        const grow = delta.dot(side)
        onChangeRef.current({ widthTopCm: started.top + grow, widthBottomCm: started.bottom + grow })
      }
      if (name === 'curve') {
        const scale = Math.max(started.top, started.bottom, 1) * 1.15
        onChangeRef.current({ curvature: started.curve + delta.dot(side) / scale })
      }
      if (name === 'mount') onChangeRef.current({ mountHeightCm: started.mount - delta.y })
    }
    const onUp = () => {
      if (!drag.current) return
      drag.current = null
      onDragRef.current(false)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
  }, [camera, gl, panel.shape, rest])

  const begin = (name: 'length' | 'width' | 'curve' | 'mount') => (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation()
    if (event.button !== 0 || !panel.shape) return
    const view = new Vector3()
    camera.getWorldDirection(view)
    plane.current.setFromNormalAndCoplanarPoint(view.negate(), event.point)
    startPoint.current.copy(event.point)
    startShape.current = {
      length: panel.shape.lengthCm,
      top: panel.shape.widthTopCm,
      bottom: panel.shape.widthBottomCm,
      curve: panel.shape.curvature,
      mount: panel.mountHeightCm ?? 18,
    }
    drag.current = name
    onDragChange(true)
  }

  const fixed = rest[rest.length - 1]
  const free = rest[0]
  const mid = rest[Math.floor(rest.length / 2)]
  if (!fixed || !free || !mid || !panel.shape) return null
  const direction = free.clone().sub(fixed)
  if (direction.lengthSq() < 1e-6) direction.set(0, -1, 0)
  direction.normalize()
  const side = new Vector3(-direction.y, direction.x, 0)
  if (side.lengthSq() < 1e-6) side.set(1, 0, 0)
  side.normalize()
  const width = Math.max(panel.shape.widthTopCm, panel.shape.widthBottomCm)
  const widthPos = mid.clone().addScaledVector(side, width / 2 + 1.8)
  const curvePos = mid.clone().addScaledVector(side, width / 2 + 4.2)

  return (
    <group>
      <mesh position={free} onPointerDown={begin('length')}>
        <sphereGeometry args={[0.85, 14, 14]} />
        <meshStandardMaterial color="#e2a122" emissive="#5a3d08" roughness={0.4} />
      </mesh>
      <mesh position={widthPos} onPointerDown={begin('width')}>
        <sphereGeometry args={[0.75, 14, 14]} />
        <meshStandardMaterial color="#e2a122" emissive="#5a3d08" roughness={0.4} />
      </mesh>
      <mesh position={curvePos} onPointerDown={begin('curve')}>
        <sphereGeometry args={[0.7, 14, 14]} />
        <meshStandardMaterial color="#6aa7d8" emissive="#16344a" roughness={0.35} />
      </mesh>
      {panel.id === 'strap-sternum' ? (
        <mesh position={mid.clone().add(new Vector3(0, 3.2, 0))} onPointerDown={begin('mount')}>
          <sphereGeometry args={[0.75, 14, 14]} />
          <meshStandardMaterial color="#d36b4f" roughness={0.4} />
        </mesh>
      ) : null}
    </group>
  )
}

export function VolumePiece({
  panel,
  widthCm,
  heightCm,
  depthCm,
  preview,
  animate,
  color,
  selected,
  hovered,
  onSelect,
  onHover,
  onChange,
  onDragChange,
}: {
  panel: Panel
  widthCm: number
  heightCm: number
  depthCm: number
  preview: boolean
  animate: boolean
  color: string
  selected: boolean
  hovered: boolean
  onSelect: (id: string) => void
  onHover: (id: string | null) => void
  onChange: (id: string, patch: HardwarePatch) => void
  onDragChange: (dragging: boolean) => void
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
  const velocity = useRef(new Vector3())
  const grabbed = useRef<number | null>(null)
  const grabPlane = useRef(new Plane())
  const grabHit = useRef(new Vector3())
  const grabRay = useRef(new Raycaster())
  const grabPointer = useRef(new Vector2())
  const { camera, gl } = useThree()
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

  useEffect(() => {
    const element = gl.domElement
    const onMove = (event: PointerEvent) => {
      const index = grabbed.current
      if (index === null) return
      const rect = element.getBoundingClientRect()
      grabPointer.current.x = ((event.clientX - rect.left) / rect.width) * 2 - 1
      grabPointer.current.y = -((event.clientY - rect.top) / rect.height) * 2 + 1
      grabRay.current.setFromCamera(grabPointer.current, camera)
      grabRay.current.ray.intersectPlane(grabPlane.current, grabHit.current)
    }
    const onUp = () => {
      if (grabbed.current === null) return
      grabbed.current = null
      onDragChange(false)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
  }, [camera, gl, onDragChange])

  useFrame((_, delta) => {
    const buckleMesh = buckle.current
    const moving = preview && animate
    if (!moving) {
      if (wasPreview.current) {
        fillSweep(geometry, toSamples(rest, stations))
        live.current = rest.map((point) => point.clone())
        previous.current = rest.map((point) => point.clone())
        wasPreview.current = false
        grabbed.current = null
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
    const count = points.length
    for (let index = 0; index < count; index += 1) {
      const pos = points[index]
      const before = prior[index]
      const anchor = rest[index]
      if (!pos || !before || !anchor) continue
      if (isPinned(panel, index, count)) {
        pos.copy(anchor)
        before.copy(anchor)
        continue
      }
      if (grabbed.current === index) {
        before.copy(pos)
        pos.copy(grabHit.current)
        continue
      }
      velocity.current.copy(pos).sub(before).multiplyScalar(0.92)
      before.copy(pos)
      pos.add(velocity.current)
      pos.y -= 28 * dt * dt * (1 + index / count)
      pos.addScaledVector(impulse.current, -0.55 * (index / count))
    }
    for (let pass = 0; pass < 3; pass += 1) {
      for (let index = 1; index < count; index += 1) {
        const pos = points[index]
        const previousPoint = points[index - 1]
        const left = rest[index]
        const right = rest[index - 1]
        if (!pos || !previousPoint || !left || !right) continue
        const length = Math.max(left.distanceTo(right), 0.4)
        const delta = pos.clone().sub(previousPoint)
        const distance = delta.length() || 1
        const fix = delta.multiplyScalar(0.5 * (1 - length / distance))
        if (!isPinned(panel, index, count) && grabbed.current !== index) pos.sub(fix)
        if (!isPinned(panel, index - 1, count) && grabbed.current !== index - 1) previousPoint.add(fix)
      }
    }
    for (let index = 0; index < count; index += 1) {
      const pos = points[index]
      const anchor = rest[index]
      if (!pos || !anchor || isPinned(panel, index, count)) continue
      pos.lerp(anchor, 0.015)
      pushOutOfBody(pos, widthCm, heightCm, depthCm)
    }
    fillSweep(geometry, toSamples(points, stations))
    if (buckleMesh && points[buckleIndex]) buckleMesh.position.copy(points[buckleIndex])
  })

  if (stations.length < 2) return null

  return (
    <group>
      <mesh
        geometry={geometry}
        castShadow
        receiveShadow
        onPointerDown={(event) => {
          event.stopPropagation()
          if (event.button !== 0) return
          onSelect(panel.id)
          if (!preview || !animate || live.current.length === 0) return
          let nearest = 0
          let best = Number.POSITIVE_INFINITY
          live.current.forEach((point, index) => {
            const distance = point.distanceTo(event.point)
            if (distance < best) {
              best = distance
              nearest = index
            }
          })
          if (isPinned(panel, nearest, live.current.length)) return
          const view = new Vector3()
          camera.getWorldDirection(view)
          grabPlane.current.setFromNormalAndCoplanarPoint(view.negate(), event.point)
          grabHit.current.copy(event.point)
          grabbed.current = nearest
          onDragChange(true)
        }}
        onPointerOver={(event) => {
          event.stopPropagation()
          onHover(panel.id)
        }}
        onPointerOut={() => onHover(null)}
      >
        <meshStandardMaterial
          color={color}
          map={webbing}
          roughness={0.8}
          side={DoubleSide}
          emissive={selected ? '#6a4a16' : hovered ? '#3a3124' : '#000'}
        />
      </mesh>
      {showBuckle ? (
        <group ref={buckle} position={rest[buckleIndex]}>
          <Buckle width={stations[buckleIndex]?.widthCm ?? 3} />
        </group>
      ) : null}
      {selected && !preview ? (
        <HardwareHandles
          panel={panel}
          rest={rest}
          onDragChange={onDragChange}
          onChange={(patch) => onChange(panel.id, patch)}
        />
      ) : null}
    </group>
  )
}
