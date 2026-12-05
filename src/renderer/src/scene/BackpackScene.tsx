import { Html, OrbitControls } from '@react-three/drei'
import { Canvas, useThree, type ThreeEvent } from '@react-three/fiber'
import { useEffect, useRef, useState } from 'react'
import { Plane, Raycaster, Vector2, Vector3 } from 'three'
import { clampHandleCm, type ProjectFile } from '../../../shared/project'

type Axis = 'x' | 'y' | 'z'

type SceneProps = {
  project: ProjectFile
  theme: 'light' | 'dark'
  onWidth: (cm: number) => void
  onHeight: (cm: number) => void
  onDepth: (cm: number) => void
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

function Strap({ x, heightCm, depthCm }: { x: number; heightCm: number; depthCm: number }) {
  const strapWidth = Math.min(2.4, Math.max(0.8, heightCm * 0.04))
  return (
    <mesh position={[x, 0, -depthCm / 2 - 0.7]} raycast={() => null}>
      <boxGeometry args={[strapWidth, heightCm * 0.9, 1.1]} />
      <meshStandardMaterial color="#8d7b66" roughness={0.8} />
    </mesh>
  )
}

function BackpackModel({
  project,
  onWidth,
  onHeight,
  onDepth,
}: Omit<SceneProps, 'theme'>) {
  const [dragging, setDragging] = useState(false)
  const { widthCm, heightCm, depthCm } = project.product

  return (
    <>
      <ambientLight intensity={0.75} />
      <directionalLight position={[40, 80, 30]} intensity={1.2} />
      <group position={[0, heightCm / 2, 0]}>
        <mesh>
          <boxGeometry args={[widthCm, heightCm, depthCm]} />
          <meshStandardMaterial color="#c4b49a" roughness={0.72} />
        </mesh>
        <Strap x={widthCm * 0.28} heightCm={heightCm} depthCm={depthCm} />
        <Strap x={-widthCm * 0.28} heightCm={heightCm} depthCm={depthCm} />
        <AxisHandle
          axis="x"
          label="Width"
          color="#c4564a"
          position={[widthCm / 2, heightCm * 0.15, 0]}
          sizeCm={widthCm}
          onChange={onWidth}
          onDragChange={setDragging}
        />
        <AxisHandle
          axis="y"
          label="Height"
          color="#2f7d4a"
          position={[-widthCm * 0.2, heightCm / 2, -depthCm * 0.1]}
          sizeCm={heightCm}
          onChange={onHeight}
          onDragChange={setDragging}
        />
        <AxisHandle
          axis="z"
          label="Depth"
          color="#3d6fbf"
          position={[widthCm * 0.15, 0, depthCm / 2]}
          sizeCm={depthCm}
          onChange={onDepth}
          onDragChange={setDragging}
        />
      </group>
      <OrbitControls enabled={!dragging} makeDefault enableDamping />
    </>
  )
}

export function BackpackScene({ project, theme, onWidth, onHeight, onDepth }: SceneProps) {
  const background = theme === 'dark' ? '#17191b' : '#f3f1ec'
  const grid = theme === 'dark' ? '#6a6258' : '#cfc6b8'

  return (
    <Canvas camera={{ position: [90, 70, 120], fov: 35, near: 0.1, far: 2000 }}>
      <color attach="background" args={[background]} />
      <BackpackModel
        project={project}
        onWidth={onWidth}
        onHeight={onHeight}
        onDepth={onDepth}
      />
      <GridTone color={grid} />
    </Canvas>
  )
}

function GridTone({ color }: { color: string }) {
  return <gridHelper args={[240, 24, color, color]} />
}
