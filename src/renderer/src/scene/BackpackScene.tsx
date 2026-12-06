import { Edges, OrbitControls, RoundedBox } from '@react-three/drei'
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  CanvasTexture,
  Euler,
  Matrix4,
  Object3D,
  Plane,
  Quaternion,
  Raycaster,
  Vector2,
  Vector3,
  type Group,
  type InstancedMesh,
} from 'three'
import {
  clampHandleCm,
  contourSizeCm,
  type ElementKind,
  type ElementPatch,
  type HardwarePatch,
  type MeshPartEdit,
  type PhotoPatch,
  type ProductElement,
  type ProjectFile,
} from '../../../shared/project'
import { ClosureMesh } from './closureMesh'
import { fabricTexture } from './fabric'
import { packReport } from '../../../shared/fit'
import { innerBox } from '../../../shared/cavity'
import type { VolumeReport } from '../../../shared/meshVolume'
import type { BackSide } from '../../../shared/strapPose'
import { ReferenceLayer, type ModelPartInfo, type PhotoView, type SilhouetteView, type SurfacePick } from './references'
import { CaptureBridge, type ExportRequest } from './capture'
import { FitItems } from './fitItems'
import { SternumBand, VolumePiece } from './volumeHardware'

type Axis = 'x' | 'y' | 'z'
type HandleName = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw' | 'depth' | 'rotate'

export type SceneProps = {
  project: ProjectFile
  theme: 'light' | 'dark'
  insideView: boolean
  preview: boolean
  animate: boolean
  placeKind: ElementKind | null
  selectedId: string | null
  onWidth: (cm: number) => void
  onHeight: (cm: number) => void
  onDepth: (cm: number) => void
  onDragChange: (dragging: boolean) => void
  onPlace: (panelId: string, xCm: number, yCm: number) => void
  onSelect: (id: string | null) => void
  onTransform: (id: string, patch: ElementPatch) => void
  onHardware: (id: string, patch: HardwarePatch) => void
  onContextMenu: (id: string, clientX: number, clientY: number) => void
  onPhotoChange: (patch: PhotoPatch) => void
  productBody: boolean
  onParts: (parts: ModelPartInfo[]) => void
  onVolume: (report: VolumeReport | null) => void
  onPick: (pick: SurfacePick) => void
  onSelectPart: (id: string | null) => void
  onPartChange: (id: string, patch: Partial<MeshPartEdit>) => void
  onSurface: (id: string, next: { u: number; v: number; w: number }) => void
  photo: PhotoView | null
  silhouette: SilhouetteView | null
  onReferenceIssue: (message: string | null) => void
  onNativeSize: (size: { x: number; y: number; z: number } | null) => void
  onFitChange: (id: string, patch: Partial<ProjectFile['fit']['items'][number]>) => void
  exportRequest: ExportRequest
  onExportFiles: (files: { name: string; bytes: Uint8Array }[]) => void
  onExportError: (message: string) => void
}

const AXIS: Record<Axis, Vector3> = {
  x: new Vector3(1, 0, 0),
  y: new Vector3(0, 1, 0),
  z: new Vector3(0, 0, 1),
}

const CUTAWAY = new Set(['front', 'top', 'right'])
const dummy = new Object3D()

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

function labelAnchor(axis: Axis): [number, number, number] {
  if (axis === 'x') return [14, 3.4, 0]
  if (axis === 'z') return [3.6, 3.4, 14]
  return [3.6, 14, 0]
}

function labelTexture(text: string): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 128
  const context = canvas.getContext('2d')
  if (!context) return new CanvasTexture(canvas)
  context.clearRect(0, 0, canvas.width, canvas.height)
  context.fillStyle = 'rgba(247, 243, 234, 0.96)'
  context.beginPath()
  context.roundRect(8, 16, 496, 96, 18)
  context.fill()
  context.fillStyle = '#1c1915'
  context.font = '600 58px Segoe UI, sans-serif'
  context.textBaseline = 'middle'
  context.fillText(text, 28, 64)
  const texture = new CanvasTexture(canvas)
  texture.needsUpdate = true
  return texture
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
      <AxisLabel text={`${label} ${sizeCm.toFixed(1)} cm`} position={labelAnchor(axis)} />
    </group>
  )
}

function AxisLabel({ text, position }: { text: string; position: [number, number, number] }) {
  const texture = useMemo(() => labelTexture(text), [text])
  useEffect(() => () => texture.dispose(), [texture])
  return (
    <sprite position={position} scale={[12.5, 3.1, 1]} renderOrder={10}>
      <spriteMaterial map={texture} transparent depthTest={false} depthWrite={false} />
    </sprite>
  )
}

function Stitches({ width, height, z }: { width: number; height: number; z: number }) {
  const count = Math.max(12, Math.min(160, Math.round((2 * (width + height)) / 0.8)))
  const ref = useRef<InstancedMesh>(null)
  useLayoutEffect(() => {
    const mesh = ref.current
    if (!mesh) return
    const perimeter = 2 * (width + height)
    const insetX = width / 2 - 0.45
    const insetY = height / 2 - 0.45
    for (let index = 0; index < count; index += 1) {
      let distance = (index / count) * perimeter
      let x = -insetX
      let y = -insetY
      let spin = 0
      const spanX = insetX * 2
      const spanY = insetY * 2
      if (distance < spanX) {
        x += distance
      } else if (distance < spanX + spanY) {
        x = insetX
        y += distance - spanX
        spin = Math.PI / 2
      } else if (distance < spanX * 2 + spanY) {
        distance -= spanX + spanY
        x = insetX - distance
        y = insetY
      } else {
        distance -= spanX * 2 + spanY
        x = -insetX
        y = insetY - distance
        spin = Math.PI / 2
      }
      dummy.position.set(x, y, z)
      dummy.rotation.set(Math.PI / 2, 0, spin)
      dummy.scale.set(1, 1, 1)
      dummy.updateMatrix()
      mesh.setMatrixAt(index, dummy.matrix)
    }
    mesh.instanceMatrix.needsUpdate = true
  }, [count, height, width, z])

  return (
    <instancedMesh ref={ref} args={[undefined, undefined, count]} raycast={() => null}>
      <cylinderGeometry args={[0.055, 0.055, 0.32, 5]} />
      <meshStandardMaterial color="#3a332c" roughness={0.62} />
    </instancedMesh>
  )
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

const POCKET_COLOR: Record<ElementKind, string> = {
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
  compartment: '#3f6f62',
  divider: '#d7d1c6',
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

function panelPoint(point: Vector3, face: FaceSpec, boxHeightCm: number): { x: number; y: number } {
  const local = worldToFace(point, face, boxHeightCm)
  return { x: local.x + face.width / 2, y: local.y + face.height / 2 }
}

function signX(name: HandleName): number {
  if (name === 'e' || name === 'ne' || name === 'se') return 1
  if (name === 'w' || name === 'nw' || name === 'sw') return -1
  return 0
}

function signY(name: HandleName): number {
  if (name === 'n' || name === 'ne' || name === 'nw') return 1
  if (name === 's' || name === 'se' || name === 'sw') return -1
  return 0
}

function pushBag(point: Vector3, widthCm: number, heightCm: number, depthCm: number): void {
  const hx = widthCm / 2
  const hy = heightCm / 2
  const hz = depthCm / 2
  if (Math.abs(point.x) >= hx || Math.abs(point.y) >= hy || Math.abs(point.z) >= hz) return
  const dx = hx - Math.abs(point.x)
  const dy = hy - Math.abs(point.y)
  const dz = hz - Math.abs(point.z)
  if (dx <= dy && dx <= dz) point.x = Math.sign(point.x || 1) * (hx + 0.8)
  else if (dy <= dz) point.y = Math.sign(point.y || 1) * (hy + 0.8)
  else point.z = Math.sign(point.z || 1) * (hz + 0.8)
}

function HangBag({
  preview,
  animate,
  width,
  hang,
  body,
}: {
  preview: boolean
  animate: boolean
  width: number
  hang: number
  body: { widthCm: number; heightCm: number; depthCm: number }
}) {
  const ref = useRef<Group>(null)
  const rest = useMemo(() => new Vector3(0, -hang, 1.5), [hang])
  const live = useRef(new Vector3())
  const prior = useRef(new Vector3())
  const lastCam = useRef(new Vector3())
  const ready = useRef(false)
  const impulse = useRef(new Vector3())
  const velocity = useRef(new Vector3())
  const spring = useRef(new Vector3())
  const parentQuat = useRef(new Quaternion())
  const grabbed = useRef(false)
  const grabPlane = useRef(new Plane())
  const grabHit = useRef(new Vector3())
  const grabRay = useRef(new Raycaster())
  const grabPointer = useRef(new Vector2())
  const { camera, gl } = useThree()

  useLayoutEffect(() => {
    live.current.copy(rest)
    prior.current.copy(rest)
  }, [rest])

  useEffect(() => {
    const element = gl.domElement
    const onMove = (event: PointerEvent) => {
      if (!grabbed.current) return
      const rect = element.getBoundingClientRect()
      grabPointer.current.x = ((event.clientX - rect.left) / rect.width) * 2 - 1
      grabPointer.current.y = -((event.clientY - rect.top) / rect.height) * 2 + 1
      grabRay.current.setFromCamera(grabPointer.current, camera)
      const point = grabRay.current.ray.intersectPlane(grabPlane.current, grabHit.current)
      const node = ref.current
      if (!point || !node?.parent) return
      node.parent.worldToLocal(point)
      live.current.copy(point)
    }
    const onUp = () => {
      grabbed.current = false
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
  }, [camera, gl])

  useFrame((_, delta) => {
    const node = ref.current
    if (!node) return
    if (!preview || !animate) {
      node.position.copy(rest)
      live.current.copy(rest)
      prior.current.copy(rest)
      ready.current = false
      return
    }
    const dt = Math.min(delta, 0.032)
    if (!ready.current) {
      lastCam.current.copy(camera.position)
      live.current.copy(rest)
      prior.current.copy(rest)
      ready.current = true
    }
    impulse.current.copy(camera.position).sub(lastCam.current)
    lastCam.current.copy(camera.position)
    if (node.parent) {
      node.parent.getWorldQuaternion(parentQuat.current)
      impulse.current.applyQuaternion(parentQuat.current.invert())
    }
    const pos = live.current
    if (grabbed.current) {
      prior.current.copy(pos)
      node.position.copy(pos)
      return
    }
    velocity.current.copy(pos).sub(prior.current).multiplyScalar(0.8)
    prior.current.copy(pos)
    pos.add(velocity.current)
    spring.current.copy(rest).sub(pos).multiplyScalar(7 * dt)
    pos.add(spring.current)
    pos.addScaledVector(impulse.current, -0.5)
    pos.y -= 22 * dt * dt
    pos.lerp(rest, 0.02)
    if (node.parent) {
      const world = node.parent.localToWorld(pos.clone())
      const local = world.clone()
      local.y -= body.heightCm / 2
      pushBag(local, body.widthCm, body.heightCm, body.depthCm)
      local.y += body.heightCm / 2
      node.parent.worldToLocal(local)
      pos.copy(local)
    }
    node.position.copy(pos)
  })

  return (
    <group
      ref={ref}
      position={rest}
      onPointerDown={(event) => {
        if (!preview || !animate || event.button !== 0) return
        event.stopPropagation()
        const view = new Vector3()
        camera.getWorldDirection(view)
        grabPlane.current.setFromNormalAndCoplanarPoint(view.negate(), event.point)
        grabbed.current = true
      }}
    >
      <mesh castShadow position={[0, -2.4, 0]}>
        <boxGeometry args={[Math.max(width, 5), 5.2, 3.3]} />
        <meshStandardMaterial color="#8d6a3a" roughness={0.76} map={fabricTexture('weave')} />
      </mesh>
      <mesh position={[0, 0.6, 0]}>
        <cylinderGeometry args={[0.1, 0.1, 1.6, 6]} />
        <meshStandardMaterial color="#c4564a" roughness={0.5} />
      </mesh>
      <mesh position={[0, -4.6, 1.7]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.34, 0.08, 8, 14]} />
        <meshStandardMaterial color="#c8c8c8" metalness={0.7} roughness={0.25} />
      </mesh>
    </group>
  )
}

function TransformHandles({
  element,
  face,
  boxHeightCm,
  outward,
  onDragChange,
  onTransform,
  keepPlace,
}: {
  element: ProductElement
  face: FaceSpec
  boxHeightCm: number
  outward: number
  onDragChange: (dragging: boolean) => void
  onTransform: (id: string, patch: ElementPatch) => void
  keepPlace?: boolean
}) {
  const { camera, gl } = useThree()
  const drag = useRef<HandleName | null>(null)
  const plane = useRef(new Plane())
  const raycaster = useRef(new Raycaster())
  const pointer = useRef(new Vector2())
  const hit = useRef(new Vector3())
  const start = useRef({ x: 0, y: 0, width: 1, height: 1, depth: 1, rotation: 0, angle: 0, point: new Vector3() })
  const outwardAxis = useRef(new Vector3())
  const onTransformRef = useRef(onTransform)
  const onDragRef = useRef(onDragChange)
  onTransformRef.current = onTransform
  onDragRef.current = onDragChange

  useEffect(() => {
    const elementNode = gl.domElement
    const onMove = (event: PointerEvent) => {
      if (!drag.current) return
      const rect = elementNode.getBoundingClientRect()
      pointer.current.x = ((event.clientX - rect.left) / rect.width) * 2 - 1
      pointer.current.y = -((event.clientY - rect.top) / rect.height) * 2 + 1
      raycaster.current.setFromCamera(pointer.current, camera)
      const point = raycaster.current.ray.intersectPlane(plane.current, hit.current)
      if (!point) return
      const snapshot = start.current
      if (drag.current === 'depth') {
        const delta = point.clone().sub(snapshot.point).dot(outwardAxis.current)
        onTransformRef.current(element.id, { depthCm: snapshot.depth + delta * outward })
        return
      }
      const panel = panelPoint(point, face, boxHeightCm)
      if (drag.current === 'rotate') {
        const centerX = snapshot.x + snapshot.width / 2
        const centerY = snapshot.y + snapshot.height / 2
        const angle = Math.atan2(panel.y - centerY, panel.x - centerX)
        const turn = ((angle - snapshot.angle) * 180) / Math.PI
        onTransformRef.current(element.id, { rotationDeg: snapshot.rotation + turn })
        return
      }
      const radians = (snapshot.rotation * Math.PI) / 180
      const axisX = { x: Math.cos(radians), y: Math.sin(radians) }
      const axisY = { x: -Math.sin(radians), y: Math.cos(radians) }
      const sx = signX(drag.current)
      const sy = signY(drag.current)
      const anchor = {
        x: snapshot.x + snapshot.width / 2 - axisX.x * sx * (snapshot.width / 2) - axisY.x * sy * (snapshot.height / 2),
        y: snapshot.y + snapshot.height / 2 - axisX.y * sx * (snapshot.width / 2) - axisY.y * sy * (snapshot.height / 2),
      }
      const alongX = (panel.x - anchor.x) * axisX.x + (panel.y - anchor.y) * axisX.y
      const alongY = (panel.x - anchor.x) * axisY.x + (panel.y - anchor.y) * axisY.y
      const width = sx === 0 ? snapshot.width : Math.max(0.5, Math.abs(alongX))
      const height = sy === 0 ? snapshot.height : Math.max(0.5, Math.abs(alongY))
      const center = {
        x: anchor.x + axisX.x * sx * (width / 2) + axisY.x * sy * (height / 2),
        y: anchor.y + axisX.y * sx * (width / 2) + axisY.y * sy * (height / 2),
      }
      onTransformRef.current(
        element.id,
        keepPlace
          ? { widthCm: width, heightCm: height }
          : { xCm: center.x - width / 2, yCm: center.y - height / 2, widthCm: width, heightCm: height },
      )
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
  }, [boxHeightCm, camera, element.id, face, gl, keepPlace, outward])

  const begin = (name: HandleName) => (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation()
    if (event.button !== 0) return
    const panel = panelPoint(event.point, face, boxHeightCm)
    start.current = {
      x: element.xCm,
      y: element.yCm,
      width: element.widthCm,
      height: element.heightCm,
      depth: element.depthCm,
      rotation: element.rotationDeg,
      angle: Math.atan2(panel.y - (element.yCm + element.heightCm / 2), panel.x - (element.xCm + element.widthCm / 2)),
      point: event.point.clone(),
    }
    if (name === 'depth') {
      const axis = new Vector3(0, 0, 1).applyEuler(new Euler(...face.rotation))
      outwardAxis.current.copy(axis)
      const view = new Vector3()
      camera.getWorldDirection(view)
      const along = axis.clone().multiplyScalar(view.dot(axis))
      const normal = view.sub(along)
      if (normal.lengthSq() < 1e-6) normal.set(1, 0, 0)
      plane.current.setFromNormalAndCoplanarPoint(normal.normalize(), event.point)
    } else {
      const normal = new Vector3(0, 0, 1).applyEuler(new Euler(...face.rotation))
      plane.current.setFromNormalAndCoplanarPoint(normal, event.point)
    }
    drag.current = name
    onDragChange(true)
  }

  const z = outward * (element.depthCm / 2)
  const knobs: { name: HandleName; position: [number, number, number] }[] = [
    { name: 'nw', position: [-element.widthCm / 2, element.heightCm / 2, z] },
    { name: 'ne', position: [element.widthCm / 2, element.heightCm / 2, z] },
    { name: 'sw', position: [-element.widthCm / 2, -element.heightCm / 2, z] },
    { name: 'se', position: [element.widthCm / 2, -element.heightCm / 2, z] },
    { name: 'n', position: [0, element.heightCm / 2, z] },
    { name: 's', position: [0, -element.heightCm / 2, z] },
    { name: 'w', position: [-element.widthCm / 2, 0, z] },
    { name: 'e', position: [element.widthCm / 2, 0, z] },
  ]

  return (
    <group>
      {knobs.map((knob) => (
        <mesh key={knob.name} position={knob.position} onPointerDown={begin(knob.name)}>
          <sphereGeometry args={[0.72, 12, 12]} />
          <meshStandardMaterial color="#e2a122" emissive="#5a3d08" roughness={0.4} />
        </mesh>
      ))}
      <mesh position={[element.widthCm / 2 + 1.6, element.heightCm / 2 + 1.6, z]} rotation={[Math.PI / 2, 0, 0]} onPointerDown={begin('rotate')}>
        <torusGeometry args={[0.85, 0.16, 8, 18]} />
        <meshStandardMaterial color="#6aa7d8" emissive="#16344a" roughness={0.35} />
      </mesh>
      <mesh position={[0, 0, outward * (element.depthCm / 2 + 1.7)]} rotation={[Math.PI / 2, 0, 0]} onPointerDown={begin('depth')}>
        <coneGeometry args={[0.55, 1.3, 12]} />
        <meshStandardMaterial color="#d36b4f" roughness={0.4} />
      </mesh>
    </group>
  )
}

function ElementMesh({
  element,
  face,
  boxHeightCm,
  selected,
  hovered,
  preview,
  animate,
  onDragChange,
  onSelect,
  onTransform,
  onHover,
  onContextMenu,
  onSurface,
  boxWidthCm,
  boxDepthCm,
}: {
  element: ProductElement
  face: FaceSpec
  boxHeightCm: number
  selected: boolean
  hovered: boolean
  preview: boolean
  animate: boolean
  onDragChange: (dragging: boolean) => void
  onSelect: (id: string) => void
  onTransform: (id: string, patch: ElementPatch) => void
  onHover: (id: string | null) => void
  onContextMenu: (id: string, clientX: number, clientY: number) => void
  onSurface?: (next: { u: number; v: number; w: number }) => void
  boxWidthCm?: number
  boxDepthCm?: number
}) {
  const { camera, gl } = useThree()
  const dragging = useRef(false)
  const offset = useRef({ x: 0, y: 0 })
  const plane = useRef(new Plane())
  const raycaster = useRef(new Raycaster())
  const pointer = useRef(new Vector2())
  const hit = useRef(new Vector3())
  const onTransformRef = useRef(onTransform)
  const onDragRef = useRef(onDragChange)
  const onSurfaceRef = useRef(onSurface)
  onTransformRef.current = onTransform
  onDragRef.current = onDragChange
  onSurfaceRef.current = onSurface
  const outward = element.placement === 'inside' ? -1 : 1
  const surfaceStart = useRef({ u: 0, v: 0, w: 0, point: new Vector3() })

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
      if (onSurfaceRef.current && element.surface && boxWidthCm && boxDepthCm) {
        const delta = point.clone().sub(surfaceStart.current.point)
        onSurfaceRef.current({
          u: surfaceStart.current.u + delta.x / boxWidthCm,
          v: surfaceStart.current.v + delta.y / boxHeightCm,
          w: surfaceStart.current.w + delta.z / boxDepthCm,
        })
        return
      }
      const panel = panelPoint(point, face, boxHeightCm)
      onTransformRef.current(element.id, { xCm: panel.x - offset.current.x, yCm: panel.y - offset.current.y })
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
  }, [boxDepthCm, boxHeightCm, boxWidthCm, camera, element.id, element.surface, face, gl])

  const onPointerDown = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation()
    if (event.button !== 0) return
    onSelect(element.id)
    if (preview || element.locked) return
    if (onSurface && element.surface) {
      surfaceStart.current = { u: element.surface.u, v: element.surface.v, w: element.surface.w, point: event.point.clone() }
      const view = new Vector3()
      camera.getWorldDirection(view)
      plane.current.setFromNormalAndCoplanarPoint(view.negate(), event.point)
      dragging.current = true
      onDragChange(true)
      return
    }
    const panel = panelPoint(event.point, face, boxHeightCm)
    offset.current = { x: panel.x - element.xCm, y: panel.y - element.yCm }
    const normal = new Vector3(0, 0, 1).applyEuler(new Euler(...face.rotation))
    plane.current.setFromNormalAndCoplanarPoint(normal, event.point)
    dragging.current = true
    onDragChange(true)
  }

  const centerX = element.xCm + element.widthCm / 2 - face.width / 2
  const centerY = element.yCm + element.heightCm / 2 - face.height / 2
  const radius = Math.max(0.05, Math.min(0.55, element.widthCm / 5, element.heightCm / 5, element.depthCm / 3))
  const showHandles = selected && !preview && !element.locked

  return (
    <group position={[centerX, centerY, outward * (0.35 + element.depthCm / 2)]} rotation={[0, 0, (element.rotationDeg * Math.PI) / 180]}>
      <RoundedBox
        args={[element.widthCm, element.heightCm, element.depthCm]}
        radius={radius}
        smoothness={2}
        castShadow
        receiveShadow
        onPointerDown={onPointerDown}
        onPointerOver={(event) => {
          event.stopPropagation()
          onHover(element.id)
        }}
        onPointerOut={() => onHover(null)}
        onContextMenu={(event) => {
          event.stopPropagation()
          event.nativeEvent.preventDefault()
          onSelect(element.id)
          onContextMenu(element.id, event.nativeEvent.clientX, event.nativeEvent.clientY)
        }}
      >
        <meshStandardMaterial
          color={POCKET_COLOR[element.kind]}
          map={fabricTexture('weave')}
          roughness={0.78}
          emissive={selected ? '#2a2418' : '#000'}
        />
        {hovered || selected ? <Edges color={selected ? '#e2a122' : '#f7f3ea'} /> : null}
      </RoundedBox>
      <Stitches width={element.widthCm} height={element.heightCm} z={outward * (element.depthCm / 2 + 0.02)} />
      <ClosureMesh
        closure={element.closure}
        width={element.widthCm}
        height={element.heightCm}
        depth={element.depthCm}
        outward={outward}
      />
      {element.kind === 'carabiner-loop' || element.kind === 'key-tab' ? (
        <mesh position={[0, element.heightCm / 2 + 0.15, 0]} raycast={() => null}>
          <torusGeometry args={[0.72, 0.16, 8, 16]} />
          <meshStandardMaterial color="#d0d0d0" metalness={0.72} roughness={0.22} />
        </mesh>
      ) : null}
      {element.kind === 'shoe-bag' ? (
        <HangBag
          preview={preview}
          animate={animate}
          width={element.widthCm}
          hang={element.heightCm / 2 + 3.2}
          body={{ widthCm: boxWidthCm ?? 30, heightCm: boxHeightCm, depthCm: boxDepthCm ?? 18 }}
        />
      ) : null}
      {showHandles ? (
        <TransformHandles
          element={element}
          face={face}
          boxHeightCm={boxHeightCm}
          outward={outward}
          onDragChange={onDragChange}
          onTransform={onTransform}
          keepPlace={Boolean(onSurface)}
        />
      ) : null}
    </group>
  )
}

function ProductFaces({
  project,
  insideView,
  preview,
  animate,
  placeKind,
  selectedId,
  onDragChange,
  onPlace,
  onSelect,
  onTransform,
  onContextMenu,
  productBody,
}: Omit<
  SceneProps,
  | 'theme'
  | 'onWidth'
  | 'onHeight'
  | 'onDepth'
  | 'photo'
  | 'silhouette'
  | 'onReferenceIssue'
  | 'onHardware'
  | 'onPhotoChange'
  | 'onParts'
  | 'onVolume'
  | 'onPick'
  | 'onSelectPart'
  | 'onPartChange'
  | 'onSurface'
  | 'onNativeSize'
  | 'onFitChange'
  | 'exportRequest'
  | 'onExportFiles'
  | 'onExportError'
>) {
  const { widthCm, heightCm, depthCm } = project.product
  const wall = productBody ? 0.6 : 0
  const specs = faceSpecs(Math.max(2, widthCm - wall * 2), Math.max(2, heightCm - wall * 2), Math.max(2, depthCm - wall * 2))
  const [hoveredId, setHoveredId] = useState<string | null>(null)
  const weave = fabricTexture('weave')

  const onFaceDown = (face: FaceSpec) => (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation()
    if (event.button !== 0) return
    onDragChange(true)
    const stop = () => {
      onDragChange(false)
      window.removeEventListener('pointerup', stop)
    }
    window.addEventListener('pointerup', stop)
    const panel = panelPoint(event.point, face, heightCm)
    if (placeKind) onPlace(face.panelId, panel.x, panel.y)
    else onSelect(null)
  }

  return (
    <>
      {specs.map((face) => {
        const cutaway = insideView && CUTAWAY.has(face.id)
        const radius = Math.max(0.2, Math.min(1.05, face.width / 6, face.height / 6))
        const catchWall = !insideView || placeKind !== null
        return (
          <group key={face.id} position={face.position} rotation={face.rotation}>
            {productBody ? (
              insideView ? (
                <mesh visible={false} raycast={catchWall ? undefined : () => null} onPointerDown={catchWall ? onFaceDown(face) : undefined}>
                  <planeGeometry args={[face.width, face.height]} />
                  <meshBasicMaterial />
                </mesh>
              ) : null
            ) : cutaway ? (
              catchWall ? (
                <mesh visible={false} onPointerDown={onFaceDown(face)}>
                  <planeGeometry args={[face.width, face.height]} />
                  <meshBasicMaterial />
                </mesh>
              ) : null
            ) : (
              <RoundedBox
                args={[face.width, face.height, 0.7]}
                radius={radius}
                smoothness={3}
                castShadow={!insideView}
                receiveShadow
                raycast={catchWall ? undefined : () => null}
                onPointerDown={catchWall ? onFaceDown(face) : undefined}
              >
                <meshStandardMaterial
                  color="#c4b49a"
                  map={weave}
                  roughness={0.86}
                  transparent={insideView}
                  opacity={insideView ? 0.24 : 1}
                  depthWrite={!insideView}
                />
              </RoundedBox>
            )}
            {productBody || cutaway ? null : <Stitches width={face.width} height={face.height} z={0.4} />}
            {project.product.elements
              .filter((element) => element.panelId === face.panelId && !(productBody && element.surface))
              .filter((element) => (insideView ? element.placement === 'inside' : element.placement === 'outside'))
              .filter((element) => (productBody ? element.placement === 'inside' : true))
              .map((element) => (
                <ElementMesh
                  key={element.id}
                  element={element}
                  face={face}
                  boxHeightCm={heightCm}
                  selected={element.id === selectedId}
                  hovered={element.id === hoveredId}
                  preview={preview}
                  animate={animate}
                  boxWidthCm={widthCm}
                  boxDepthCm={depthCm}
                  onDragChange={onDragChange}
                  onSelect={onSelect}
                  onTransform={onTransform}
                  onHover={setHoveredId}
                  onContextMenu={onContextMenu}
                />
              ))}
          </group>
        )
      })}
    </>
  )
}

function FlapLid({ project, hidden }: { project: ProjectFile; hidden: boolean }) {
  const flap = project.product.panels.find((panel) => panel.id === 'flap')
  if (!flap || hidden) return null
  const size = contourSizeCm(flap.contourCm)
  const { widthCm, heightCm, depthCm } = project.product
  const hang = Math.min(size.heightCm * 0.62, heightCm * 0.46)
  return (
    <group position={[0, heightCm / 2 - hang / 2 + 0.3, depthCm / 2 + 0.62]}>
      <RoundedBox args={[Math.max(widthCm - 0.8, 2), hang, 0.5]} radius={0.4} smoothness={2} castShadow>
        <meshStandardMaterial color="#c4b49a" map={fabricTexture('weave')} roughness={0.84} />
      </RoundedBox>
      <Stitches width={widthCm - 0.8} height={hang} z={0.3} />
      <ClosureMesh closure="flap-buckle" width={Math.max(widthCm - 2, 2)} height={hang} depth={0.5} outward={1} />
    </group>
  )
}

function BackpackModel({
  project,
  insideView,
  preview,
  animate,
  placeKind,
  selectedId,
  onWidth,
  onHeight,
  onDepth,
  onDragChange,
  onPlace,
  onSelect,
  onTransform,
  onHardware,
  onContextMenu,
  onPhotoChange,
  productBody,
  onParts,
  onVolume,
  onPick,
  onSelectPart,
  onPartChange,
  onSurface,
  photo,
  silhouette,
  onReferenceIssue,
  onNativeSize,
  onFitChange,
}: Omit<SceneProps, 'theme'>) {
  const [dragging, setDragging] = useState(false)
  const [hoveredHardware, setHoveredHardware] = useState<string | null>(null)
  const { widthCm, heightCm, depthCm, panels } = project.product
  const drag = (value: boolean) => {
    setDragging(value)
    onDragChange(value)
  }
  const hardware = panels.filter((panel) => panel.kind === 'strap' || panel.kind === 'handle')
  const backSide: BackSide = project.references.silhouette?.backSide ?? 'back'
  const leftCurve = useRef<Vector3[]>([])
  const rightCurve = useRef<Vector3[]>([])
  const sternum = panels.find((panel) => panel.id === 'strap-sternum')
  const cavity = innerBox(widthCm, heightCm, depthCm)
  const fit = packReport(project.fit.items, cavity, project.fit)
  const fitReports = new Map(fit.items.map((item) => [item.id, item.report]))

  return (
    <>
      <hemisphereLight args={['#f7f2e8', '#8d7b68', 0.5]} />
      <ambientLight intensity={0.28} />
      <directionalLight
        position={[46, 92, 38]}
        intensity={1.35}
        castShadow
        shadow-mapSize-width={512}
        shadow-mapSize-height={512}
        shadow-bias={-0.0006}
        shadow-camera-near={1}
        shadow-camera-far={280}
        shadow-camera-left={-90}
        shadow-camera-right={90}
        shadow-camera-top={90}
        shadow-camera-bottom={-90}
      />
      <group position={[0, heightCm / 2, 0]}>
        <ProductFaces
          project={project}
          insideView={insideView}
          preview={preview}
          animate={animate}
          placeKind={placeKind}
          selectedId={selectedId}
          onDragChange={drag}
          onPlace={onPlace}
          onSelect={onSelect}
          onTransform={onTransform}
          onContextMenu={onContextMenu}
          productBody={productBody}
        />
        <ReferenceLayer
          photo={photo}
          silhouette={silhouette}
          widthCm={widthCm}
          heightCm={heightCm}
          depthCm={depthCm}
          onIssue={onReferenceIssue}
          onPhotoChange={onPhotoChange}
          onDragChange={drag}
          placing={placeKind !== null && !insideView}
          insideView={insideView}
          backSide={backSide}
          selectedPartId={selectedId}
          onParts={onParts}
          onVolume={onVolume}
          onNativeSize={onNativeSize}
          onPick={onPick}
          onSelectPart={onSelectPart}
          onPartChange={onPartChange}
        />
        {productBody
          ? project.product.elements
              .filter((element) => element.surface && (insideView ? element.placement === 'inside' : element.placement === 'outside'))
              .map((element) => {
                const surface = element.surface
                if (!surface) return null
                const face: FaceSpec = {
                  id: 'front',
                  panelId: element.panelId,
                  position: [0, 0, 0],
                  rotation: [0, 0, 0],
                  width: element.widthCm,
                  height: element.heightCm,
                }
                const normal = new Vector3(surface.nx, surface.ny, surface.nz)
                if (normal.lengthSq() < 1e-6) normal.set(0, 0, 1)
                normal.normalize()
                return (
                  <group
                    key={element.id}
                    position={[surface.u * widthCm, surface.v * heightCm, surface.w * depthCm]}
                    quaternion={new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), normal)}
                  >
                    <ElementMesh
                      element={{ ...element, xCm: 0, yCm: 0 }}
                      face={face}
                      boxHeightCm={heightCm}
                      boxWidthCm={widthCm}
                      boxDepthCm={depthCm}
                      selected={element.id === selectedId}
                      hovered={false}
                      preview={preview}
                      animate={animate}
                      onDragChange={drag}
                      onSelect={onSelect}
                      onTransform={onTransform}
                      onHover={() => undefined}
                      onContextMenu={onContextMenu}
                      onSurface={(next) => onSurface(element.id, next)}
                    />
                  </group>
                )
              })
          : null}
        <FlapLid project={project} hidden={insideView || productBody} />
        {hardware
          .filter((panel) => panel.id !== 'strap-sternum' && !(productBody && (panel.kind === 'handle' || panel.kind === 'strap')))
          .map((panel) => (
          <VolumePiece
            key={panel.id}
            panel={panel}
            widthCm={widthCm}
            heightCm={heightCm}
            depthCm={depthCm}
            preview={preview}
            animate={animate}
            backSide={backSide}
            color={panel.kind === 'handle' ? '#c47a3a' : '#5c5146'}
            selected={panel.id === selectedId}
            hovered={panel.id === hoveredHardware}
            onSelect={onSelect}
            onHover={setHoveredHardware}
            onChange={onHardware}
            onDragChange={drag}
            onCurve={(id, points) => {
              if (id === 'strap-right') rightCurve.current = points
              else if (id === 'strap-left' || id === 'strap-shoulder') leftCurve.current = points
            }}
          />
        ))}
        {sternum && !productBody ? (
          <SternumBand
            left={leftCurve}
            right={rightCurve}
            mountHeightCm={sternum.mountHeightCm ?? 18}
            selected={selectedId === 'strap-sternum'}
            preview={preview}
            onSelect={onSelect}
            onChange={(patch) => onHardware('strap-sternum', patch)}
            onDragChange={drag}
          />
        ) : null}
        <FitItems
          items={project.fit.items}
          reports={fitReports}
          selectedId={selectedId}
          preview={preview}
          onSelect={onSelect}
          onChange={onFitChange}
          onDragChange={drag}
        />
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
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.15, 0]} receiveShadow raycast={() => null}>
        <planeGeometry args={[220, 220]} />
        <shadowMaterial opacity={0.18} />
      </mesh>
      <OrbitControls enabled={!dragging} makeDefault enableDamping />
    </>
  )
}

export function BackpackScene(props: SceneProps) {
  const background = props.theme === 'dark' ? '#17191b' : '#f3f1ec'
  const grid = props.theme === 'dark' ? '#6a6258' : '#cfc6b8'

  return (
    <Canvas
      shadows
      frameloop={props.preview && props.animate ? 'always' : 'demand'}
      dpr={[1, 1.25]}
      camera={{ position: [90, 70, 120], fov: 35, near: 0.1, far: 2000 }}
      onContextMenu={(event) => event.preventDefault()}
    >
      <color attach="background" args={[background]} />
      <BackpackModel {...props} />
      <CaptureBridge request={props.exportRequest} onFiles={props.onExportFiles} onError={props.onExportError} />
      <gridHelper args={[240, 24, grid, grid]} />
    </Canvas>
  )
}
