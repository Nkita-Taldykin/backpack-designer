import { Edges, RoundedBox } from '@react-three/drei'
import { useThree, type ThreeEvent } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import { Plane, Raycaster, Vector2, Vector3 } from 'three'
import type { FitItem } from '../../../shared/fit'
import type { PoseReport } from '../../../shared/fit'

type FitPatch = Partial<Pick<FitItem, 'xCm' | 'yCm' | 'zCm' | 'rotXDeg' | 'rotYDeg' | 'rotZDeg' | 'lengthCm' | 'widthCm' | 'heightCm'>>

export function FitItems({
  items,
  reports,
  selectedId,
  preview,
  onSelect,
  onChange,
  onDragChange,
}: {
  items: FitItem[]
  reports: Map<string, PoseReport>
  selectedId: string | null
  preview: boolean
  onSelect: (id: string) => void
  onChange: (id: string, patch: FitPatch) => void
  onDragChange: (dragging: boolean) => void
}) {
  return (
    <>
      {items
        .filter((item) => item.placed)
        .map((item) => (
          <FitMesh
            key={item.id}
            item={item}
            report={reports.get(item.id)}
            selected={item.id === selectedId}
            preview={preview}
            onSelect={onSelect}
            onChange={onChange}
            onDragChange={onDragChange}
          />
        ))}
    </>
  )
}

function FitMesh({
  item,
  report,
  selected,
  preview,
  onSelect,
  onChange,
  onDragChange,
}: {
  item: FitItem
  report: PoseReport | undefined
  selected: boolean
  preview: boolean
  onSelect: (id: string) => void
  onChange: (id: string, patch: FitPatch) => void
  onDragChange: (dragging: boolean) => void
}) {
  const { camera, gl } = useThree()
  const mode = useRef<'move' | 'turn' | 'size' | null>(null)
  const plane = useRef(new Plane())
  const raycaster = useRef(new Raycaster())
  const pointer = useRef(new Vector2())
  const hit = useRef(new Vector3())
  const startPoint = useRef(new Vector3())
  const start = useRef({ x: 0, y: 0, z: 0, rot: 0, length: 1, width: 1, height: 1 })
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange

  useEffect(() => {
    const element = gl.domElement
    const onMove = (event: PointerEvent) => {
      if (!mode.current) return
      const rect = element.getBoundingClientRect()
      pointer.current.x = ((event.clientX - rect.left) / rect.width) * 2 - 1
      pointer.current.y = -((event.clientY - rect.top) / rect.height) * 2 + 1
      raycaster.current.setFromCamera(pointer.current, camera)
      const point = raycaster.current.ray.intersectPlane(plane.current, hit.current)
      if (!point) return
      const began = start.current
      if (mode.current === 'turn') {
        onChangeRef.current(item.id, { rotYDeg: began.rot + (point.x - startPoint.current.x) * 4 })
        return
      }
      if (mode.current === 'size') {
        const grow = point.x - startPoint.current.x
        onChangeRef.current(item.id, {
          lengthCm: began.length + grow,
          widthCm: began.width + (point.z - startPoint.current.z),
          heightCm: began.height + (point.y - startPoint.current.y),
        })
        return
      }
      const delta = point.clone().sub(startPoint.current)
      onChangeRef.current(item.id, { xCm: began.x + delta.x, yCm: began.y + delta.y, zCm: began.z + delta.z })
    }
    const onUp = () => {
      if (!mode.current) return
      mode.current = null
      onDragChange(false)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
  }, [camera, gl, item.id, onDragChange])

  const begin = (next: 'move' | 'turn' | 'size') => (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation()
    onSelect(item.id)
    if (event.button !== 0 || preview || item.locked) return
    const view = new Vector3()
    camera.getWorldDirection(view)
    plane.current.setFromNormalAndCoplanarPoint(view.negate(), event.point)
    startPoint.current.copy(event.point)
    start.current = {
      x: item.xCm,
      y: item.yCm,
      z: item.zCm,
      rot: item.rotYDeg,
      length: item.lengthCm,
      width: item.widthCm,
      height: item.heightCm,
    }
    mode.current = next
    onDragChange(true)
  }

  const bad = report ? !report.fits : false
  const color = bad ? '#c4473a' : '#2f9d4a'
  const show = selected && !preview && !item.locked
  const radius = item.shape === 'box' ? 0.05 : Math.min(1.2, item.lengthCm / 6, item.heightCm / 4)

  return (
    <group position={[item.xCm, item.yCm, item.zCm]} rotation={[
      (item.rotXDeg * Math.PI) / 180,
      (item.rotYDeg * Math.PI) / 180,
      (item.rotZDeg * Math.PI) / 180,
    ]}>
      {item.shape === 'cylinder' ? (
        <mesh castShadow onPointerDown={begin('move')} onClick={(event) => event.stopPropagation()}>
          <cylinderGeometry args={[Math.min(item.lengthCm, item.widthCm) / 2, Math.min(item.lengthCm, item.widthCm) / 2, item.heightCm, 20]} />
          <meshStandardMaterial color={color} roughness={0.55} transparent opacity={0.86} />
          {bad || selected ? <Edges color={bad ? '#ffd0c8' : '#e7f6ea'} /> : null}
        </mesh>
      ) : (
        <RoundedBox
          args={[item.lengthCm, item.heightCm, item.widthCm]}
          radius={radius}
          smoothness={2}
          castShadow
          onPointerDown={begin('move')}
        >
          <meshStandardMaterial color={color} roughness={0.55} transparent opacity={0.86} />
          {bad || selected ? <Edges color={bad ? '#ffd0c8' : '#e7f6ea'} /> : null}
        </RoundedBox>
      )}
      {show ? (
        <>
          <mesh position={[item.lengthCm / 2 + 1.4, 0, 0]} onPointerDown={begin('size')}>
            <sphereGeometry args={[0.7, 12, 12]} />
            <meshStandardMaterial color="#e2a122" />
          </mesh>
          <mesh position={[0, item.heightCm / 2 + 1.6, 0]} onPointerDown={begin('turn')}>
            <torusGeometry args={[1.15, 0.16, 8, 18]} />
            <meshStandardMaterial color="#6aa7d8" />
          </mesh>
        </>
      ) : null}
    </group>
  )
}
