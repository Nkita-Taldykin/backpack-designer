import { Html, OrbitControls } from '@react-three/drei'
import { Canvas, useThree, type ThreeEvent } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import { DoubleSide, Euler, ExtrudeGeometry, Matrix4, Plane, Raycaster, Shape, Vector2, Vector3 } from 'three'
import {
  clampHandleCm,
  contourSizeCm,
  type ElementKind,
  type Panel,
  type ProductElement,
  type ProjectFile,
} from '../../../shared/project'

type Axis = 'x' | 'y' | 'z'

type SceneProps = {
  project: ProjectFile
  theme: 'light' | 'dark'
  frontOpen: boolean
  placeKind: ElementKind | null
  selectedId: string | null
  onWidth: (cm: number) => void
  onHeight: (cm: number) => void
  onDepth: (cm: number) => void
  onDragChange: (dragging: boolean) => void
  onPlace: (panelId: string, xCm: number, yCm: number) => void
  onSelect: (id: string | null) => void
  onMove: (id: string, xCm: number, yCm: number) => void
}

const AXIS: Record<Axis, Vector3> = {
  x: new Vector3(1, 0, 0),
  y: new Vector3(0, 1, 0),
  z: new Vector3(0, 0, 1),
}

function arrowRotation(axis: Axis): [number, number, number] {
  if (axis === 'x') return [0, 0, -Math.PI / 2]
  if (axis === 'z') return [-Math.PI / 2, 0, 0]
  return [0, 0, 0]
}

function alongAxis(axis: Axis, distance: number): [number, number, number] {
  if (axis === 'x') return [distance, 0, 0]
  if (axis === 'z') return [0, 0, distance]
  return [0, distance, 0]
}

type HandleProps = {
  axis: Axis
  label: string
  color: string
  position: [number, number, number]
  sizeCm: number
  onChange: (cm: number) => void
  onDragChange: (dragging: boolean) => void
}

function AxisHandle({ axis, label, color, position, sizeCm, onChange, onDragChange }: HandleProps) {
  const { camera, gl } = useThree()
  const dragging = useRef(false)
  const plane = useRef(new Plane())
  const startPoint = useRef(new Vector3())
  const startSize = useRef(0)
  const raycaster = useRef(new Raycaster())
  const pointer = useRef(new Vector2())
  const hit = useRef(new Vector3())
  const onChangeRef = useRef(onChange)
  const onDragChangeRef = useRef(onDragChange)
  onChangeRef.current = onChange
  onDragChangeRef.current = onDragChange

  useEffect(() => {
    const element = gl.domElement
    const growth = axis === 'y' ? 1 : 2
    const onMove = (event: PointerEvent) => {
      if (!dragging.current) return
      const rect = element.getBoundingClientRect()
      pointer.current.x = ((event.clientX - rect.left) / rect.width) * 2 - 1
      pointer.current.y = -((event.clientY - rect.top) / rect.height) * 2 + 1
      raycaster.current.setFromCamera(pointer.current, camera)
      const point = raycaster.current.ray.intersectPlane(plane.current, hit.current)
      if (!point) return
      const delta = point[axis] - startPoint.current[axis]
      // Width and depth grow both ways from the center, so the face moves half as far as the size.
      // Height is measured from the floor, so the top face moves by the full size change.
      onChangeRef.current(clampHandleCm(startSize.current + delta * growth))
    }
    const onUp = () => {
      if (!dragging.current) return
      dragging.current = false
      onDragChangeRef.current(false)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
  }, [axis, camera, gl])

  const onPointerDown = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation()
    const axisVector = AXIS[axis]
    const view = new Vector3()
    camera.getWorldDirection(view)
    const along = axisVector.clone().multiplyScalar(view.dot(axisVector))
    const normal = view.sub(along)
    if (normal.lengthSq() < 1e-6) {
      normal.set(Math.abs(axisVector.y) > 0.9 ? 1 : 0, Math.abs(axisVector.y) > 0.9 ? 0 : 1, 0)
    }
    plane.current.setFromNormalAndCoplanarPoint(normal.normalize(), event.point)
    startPoint.current.copy(event.point)
    startSize.current = sizeCm
    dragging.current = true
    onDragChange(true)
  }

  const rotation = arrowRotation(axis)

  return (
    <group position={position}>
      <mesh position={alongAxis(axis, 4.2)} rotation={rotation} onPointerDown={onPointerDown}>
        <cylinderGeometry args={[0.45, 0.45, 7, 12]} />
        <meshStandardMaterial color={color} />
      </mesh>
      <mesh position={alongAxis(axis, 8.4)} rotation={rotation} onPointerDown={onPointerDown}>
        <coneGeometry args={[1.15, 2.6, 16]} />
        <meshStandardMaterial color={color} />
      </mesh>
      <mesh position={alongAxis(axis, 6)} rotation={rotation} onPointerDown={onPointerDown}>
        <cylinderGeometry args={[1.6, 1.6, 11, 8]} />
        <meshStandardMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
      <Html position={alongAxis(axis, 11)} distanceFactor={48} style={{ pointerEvents: 'none' }}>
        <span className="handle-label">{label}</span>
      </Html>
    </group>
  )
}

function ContourMesh({
  panel,
  color,
  position,
  rotation,
  scale,
}: {
  panel: Panel
  color: string
  position: [number, number, number]
  rotation?: [number, number, number]
  scale?: [number, number, number]
}) {
  const geometry = useMemo(() => {
    const [first, ...rest] = panel.contourCm
    const shape = new Shape()
    shape.moveTo(first.xCm, first.yCm)
    for (const point of rest) shape.lineTo(point.xCm, point.yCm)
    shape.closePath()
    const depth = Math.max(panel.shape?.paddingCm ?? panel.thicknessCm, 0.05)
    return new ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 1 })
  }, [panel])

  useEffect(() => () => geometry.dispose(), [geometry])

  return (
    <mesh geometry={geometry} position={position} rotation={rotation} scale={scale} raycast={() => null}>
      <meshStandardMaterial color={color} roughness={0.78} side={DoubleSide} />
    </mesh>
  )
}

function Hardware({ project }: { project: ProjectFile }) {
  const { widthCm, heightCm, depthCm, panels } = project.product
  const pieces = panels.filter((panel) => panel.kind === 'strap' || panel.kind === 'handle')
  return (
    <>
      {pieces.map((panel) => {
        const placed = placeHardware(panel, widthCm, heightCm, depthCm)
        return (
          <ContourMesh
            key={panel.id}
            panel={panel}
            color={panel.kind === 'handle' ? '#c47a3a' : '#5c5146'}
            position={placed.position}
            rotation={placed.rotation}
            scale={placed.scale}
          />
        )
      })}
    </>
  )
}

function placeHardware(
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

type FaceId = 'front' | 'back' | 'left' | 'right' | 'top' | 'bottom'

type FaceSpec = {
  id: FaceId
  panelId: string
  position: [number, number, number]
  rotation: [number, number, number]
  width: number
  height: number
}

const ELEMENT_COLOR: Record<ElementKind, string> = {
  'patch-pocket': '#3d6fbf',
  'internal-pocket': '#2f7d4a',
  'zippered-pocket': '#5b8fd6',
  'hidden-pocket': '#6a6258',
  zipper: '#c4a35a',
  organizer: '#6b5b8a',
  'carabiner-loop': '#c4564a',
  'shoe-bag': '#8d6a3a',
  'laptop-sleeve': '#2f4a6f',
  'cable-elastics': '#3d8f62',
  'key-tab': '#c47a3a',
}

function faceSpecs(widthCm: number, heightCm: number, depthCm: number): FaceSpec[] {
  return [
    { id: 'front', panelId: 'front', position: [0, 0, depthCm / 2], rotation: [0, 0, 0], width: widthCm, height: heightCm },
    { id: 'back', panelId: 'back', position: [0, 0, -depthCm / 2], rotation: [0, Math.PI, 0], width: widthCm, height: heightCm },
    { id: 'right', panelId: 'side-right', position: [widthCm / 2, 0, 0], rotation: [0, Math.PI / 2, 0], width: depthCm, height: heightCm },
    { id: 'left', panelId: 'side-left', position: [-widthCm / 2, 0, 0], rotation: [0, -Math.PI / 2, 0], width: depthCm, height: heightCm },
    { id: 'top', panelId: 'top', position: [0, heightCm / 2, 0], rotation: [-Math.PI / 2, 0, 0], width: widthCm, height: depthCm },
    { id: 'bottom', panelId: 'bottom', position: [0, -heightCm / 2, 0], rotation: [Math.PI / 2, 0, 0], width: widthCm, height: depthCm },
  ]
}

function worldToFace(point: Vector3, face: FaceSpec, boxHeightCm: number): Vector3 {
  const matrix = new Matrix4().makeRotationFromEuler(new Euler(...face.rotation))
  return new Vector3(point.x - face.position[0], point.y - (boxHeightCm / 2 + face.position[1]), point.z - face.position[2]).applyMatrix4(
    matrix.invert(),
  )
}

function ProductFaces({
  project,
  frontOpen,
  placeKind,
  selectedId,
  onDragChange,
  onPlace,
  onSelect,
  onMove,
}: Omit<SceneProps, 'theme' | 'onWidth' | 'onHeight' | 'onDepth'>) {
  const { widthCm, heightCm, depthCm } = project.product
  const specs = faceSpecs(widthCm, heightCm, depthCm)
  return (
    <>
      {specs.map((face) => (
        <group key={face.id} position={face.position} rotation={face.rotation}>
          {frontOpen && face.id === 'front' ? null : (
            <mesh
              onPointerDown={(event) => {
                event.stopPropagation()
                onDragChange(true)
                const stop = () => {
                  onDragChange(false)
                  window.removeEventListener('pointerup', stop)
                }
                window.addEventListener('pointerup', stop)
                const local = worldToFace(event.point, face, heightCm)
                if (placeKind) onPlace(face.panelId, local.x + face.width / 2, local.y + face.height / 2)
                else onSelect(null)
              }}
            >
              <boxGeometry args={[face.width, face.height, 0.35]} />
              <meshStandardMaterial color="#c4b49a" roughness={0.72} />
            </mesh>
          )}
          {(project.product.elements ?? [])
            .filter((element) => element.panelId === face.panelId)
            .map((element) => (
              <ElementMesh
                key={element.id}
                element={element}
                face={face}
                boxHeightCm={heightCm}
                selected={element.id === selectedId}
                onDragChange={onDragChange}
                onSelect={onSelect}
                onMove={onMove}
              />
            ))}
        </group>
      ))}
    </>
  )
}

function ElementMesh({
  element,
  face,
  boxHeightCm,
  selected,
  onDragChange,
  onSelect,
  onMove,
}: {
  element: ProductElement
  face: FaceSpec
  boxHeightCm: number
  selected: boolean
  onDragChange: (dragging: boolean) => void
  onSelect: (id: string) => void
  onMove: (id: string, xCm: number, yCm: number) => void
}) {
  const { camera, gl } = useThree()
  const dragging = useRef(false)
  const offset = useRef({ x: 0, y: 0 })
  const plane = useRef(new Plane())
  const raycaster = useRef(new Raycaster())
  const pointer = useRef(new Vector2())
  const hit = useRef(new Vector3())
  const onMoveRef = useRef(onMove)
  const onDragRef = useRef(onDragChange)
  onMoveRef.current = onMove
  onDragRef.current = onDragChange

  useEffect(() => {
    const elementNode = gl.domElement
    const onPointerMove = (event: PointerEvent) => {
      if (!dragging.current) return
      const rect = elementNode.getBoundingClientRect()
      pointer.current.x = ((event.clientX - rect.left) / rect.width) * 2 - 1
      pointer.current.y = -((event.clientY - rect.top) / rect.height) * 2 + 1
      raycaster.current.setFromCamera(pointer.current, camera)
      const point = raycaster.current.ray.intersectPlane(plane.current, hit.current)
      if (!point) return
      const local = worldToFace(point, face, boxHeightCm)
      onMoveRef.current(element.id, local.x + face.width / 2 - offset.current.x, local.y + face.height / 2 - offset.current.y)
    }
    const onUp = () => {
      if (!dragging.current) return
      dragging.current = false
      onDragRef.current(false)
    }
    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onUp)
    return () => {
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onUp)
    }
  }, [boxHeightCm, camera, element.id, face, gl])

  const onPointerDown = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation()
    const local = worldToFace(event.point, face, boxHeightCm)
    const xCm = local.x + face.width / 2
    const yCm = local.y + face.height / 2
    offset.current = { x: xCm - element.xCm, y: yCm - element.yCm }
    const normal = new Vector3(0, 0, 1).applyEuler(new Euler(...face.rotation))
    plane.current.setFromNormalAndCoplanarPoint(normal, event.point)
    dragging.current = true
    onSelect(element.id)
    onDragChange(true)
  }

  const centerX = element.xCm + element.widthCm / 2 - face.width / 2
  const centerY = element.yCm + element.heightCm / 2 - face.height / 2

  return (
    <group>
      <mesh position={[centerX, centerY, 0.35]} onPointerDown={onPointerDown}>
        <boxGeometry args={[element.widthCm, element.heightCm, 0.4]} />
        <meshStandardMaterial color={ELEMENT_COLOR[element.kind]} emissive={selected ? '#444' : '#000'} roughness={0.6} />
      </mesh>
      {element.kind === 'shoe-bag' ? (
        <mesh position={[centerX, centerY - element.heightCm / 2 - 3.2, 1.1]} raycast={() => null}>
          <boxGeometry args={[Math.max(element.widthCm, 4), 6, 3.5]} />
          <meshStandardMaterial color="#8d6a3a" roughness={0.7} />
        </mesh>
      ) : null}
    </group>
  )
}

function BackpackModel({
  project,
  frontOpen,
  placeKind,
  selectedId,
  onWidth,
  onHeight,
  onDepth,
  onDragChange,
  onPlace,
  onSelect,
  onMove,
}: Omit<SceneProps, 'theme'>) {
  const [dragging, setDragging] = useState(false)
  const { widthCm, heightCm, depthCm } = project.product
  const drag = (value: boolean) => {
    setDragging(value)
    onDragChange(value)
  }

  return (
    <>
      <ambientLight intensity={0.75} />
      <directionalLight position={[40, 80, 30]} intensity={1.2} />
      <group position={[0, heightCm / 2, 0]}>
        <ProductFaces
          project={project}
          frontOpen={frontOpen}
          placeKind={placeKind}
          selectedId={selectedId}
          onDragChange={drag}
          onPlace={onPlace}
          onSelect={onSelect}
          onMove={onMove}
        />
        <Hardware project={project} />
        <AxisHandle
          axis="x"
          label="Width"
          color="#c4564a"
          position={[widthCm / 2, heightCm * 0.15, 0]}
          sizeCm={widthCm}
          onChange={onWidth}
          onDragChange={drag}
        />
        <AxisHandle
          axis="y"
          label="Height"
          color="#2f7d4a"
          position={[-widthCm * 0.2, heightCm / 2, -depthCm * 0.1]}
          sizeCm={heightCm}
          onChange={onHeight}
          onDragChange={drag}
        />
        <AxisHandle
          axis="z"
          label="Depth"
          color="#3d6fbf"
          position={[widthCm * 0.15, 0, depthCm / 2]}
          sizeCm={depthCm}
          onChange={onDepth}
          onDragChange={drag}
        />
      </group>
      <OrbitControls enabled={!dragging} makeDefault enableDamping />
    </>
  )
}

export function BackpackScene({
  project,
  theme,
  frontOpen,
  placeKind,
  selectedId,
  onWidth,
  onHeight,
  onDepth,
  onDragChange,
  onPlace,
  onSelect,
  onMove,
}: SceneProps) {
  const background = theme === 'dark' ? '#17191b' : '#f3f1ec'
  const grid = theme === 'dark' ? '#6a6258' : '#cfc6b8'

  return (
    <Canvas camera={{ position: [90, 70, 120], fov: 35, near: 0.1, far: 2000 }}>
      <color attach="background" args={[background]} />
      <BackpackModel
        project={project}
        frontOpen={frontOpen}
        placeKind={placeKind}
        selectedId={selectedId}
        onWidth={onWidth}
        onHeight={onHeight}
        onDepth={onDepth}
        onDragChange={onDragChange}
        onPlace={onPlace}
        onSelect={onSelect}
        onMove={onMove}
      />
      <GridTone color={grid} />
    </Canvas>
  )
}

function GridTone({ color }: { color: string }) {
  return <gridHelper args={[240, 24, color, color]} />
}
