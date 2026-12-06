import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  Box3,
  BufferAttribute,
  DoubleSide,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  Plane,
  Raycaster,
  SRGBColorSpace,
  Texture,
  Vector2,
  Vector3,
  type Group,
  type Material,
} from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js'
import { STLLoader } from 'three/addons/loaders/STLLoader.js'
import { measureModelVolume, type TriangleCm, type VolumeReport } from '../../../shared/meshVolume'
import type { MeshPartEdit, PhotoPatch, SilhouetteFormat } from '../../../shared/project'
import { backFrame, type BackSide } from '../../../shared/strapPose'

type Resource = { name: string; bytes: Uint8Array }

export type PhotoView = {
  bytes: Uint8Array
  name: string
  widthCm: number
  opacity: number
  xCm: number
  yCm: number
  zCm: number
  rotationDeg: number
}

export type SilhouetteView = {
  bytes: Uint8Array
  resources: Resource[]
  format: SilhouetteFormat
  scale: number
  opacity: number
  role: 'trace' | 'product'
  parts: MeshPartEdit[]
}

export type ModelPartInfo = { id: string; name: string }

export type SurfacePick = {
  partId: string
  u: number
  v: number
  w: number
  nx: number
  ny: number
  nz: number
}

type ReferenceProps = {
  photo: PhotoView | null
  silhouette: SilhouetteView | null
  widthCm: number
  heightCm: number
  depthCm: number
  onIssue: (message: string | null) => void
  onPhotoChange: (patch: PhotoPatch) => void
  onDragChange: (dragging: boolean) => void
  placing: boolean
  insideView: boolean
  backSide: BackSide
  selectedPartId: string | null
  onParts: (parts: ModelPartInfo[]) => void
  onVolume: (report: VolumeReport | null) => void
  onNativeSize: (size: { x: number; y: number; z: number } | null) => void
  onPick: (pick: SurfacePick) => void
  onSelectPart: (id: string | null) => void
  onPartChange: (id: string, patch: Partial<MeshPartEdit>) => void
}

type LoadedModel = {
  root: Object3D
  size: Vector3
  center: Vector3
}

function copyBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new ArrayBuffer(bytes.byteLength)
  new Uint8Array(copy).set(bytes)
  return copy
}

function photoMime(name: string): string {
  const extension = name.split('.').pop()?.toLowerCase()
  if (extension === 'png') return 'image/png'
  if (extension === 'webp') return 'image/webp'
  return 'image/jpeg'
}

function fitInside(size: Vector3, widthCm: number, heightCm: number, depthCm: number): number {
  const ratios: number[] = []
  if (size.x > 1e-6) ratios.push(widthCm / size.x)
  if (size.y > 1e-6) ratios.push(heightCm / size.y)
  if (size.z > 1e-6) ratios.push(depthCm / size.z)
  if (ratios.length === 0) return 0
  return Math.min(...ratios)
}

function disposeObject(root: Object3D): void {
  const materials = new Set<Material>()
  root.traverse((node) => {
    if (!(node instanceof Mesh)) return
    node.geometry.dispose()
    const list = Array.isArray(node.material) ? node.material : [node.material]
    list.forEach((item) => materials.add(item))
  })
  materials.forEach((item) => item.dispose())
}

function parseGltf(data: ArrayBuffer | string): Promise<Object3D> {
  const loader = new GLTFLoader()
  return new Promise((resolve, reject) => {
    loader.parse(
      data,
      '',
      (gltf) => resolve(gltf.scene),
      () => reject(new Error('This model could not be read.')),
    )
  })
}

function rewriteUris(text: string, urls: Map<string, string>): string {
  const data = JSON.parse(text) as {
    buffers?: { uri?: string }[]
    images?: { uri?: string }[]
  }
  const rewrite = (uri: string | undefined) => {
    if (!uri || uri.startsWith('data:')) return uri
    return urls.get(uri) ?? uri
  }
  for (const buffer of data.buffers ?? []) buffer.uri = rewrite(buffer.uri)
  for (const image of data.images ?? []) image.uri = rewrite(image.uri)
  return JSON.stringify(data)
}

async function loadSilhouette(format: SilhouetteFormat, bytes: Uint8Array, resources: Resource[]): Promise<Object3D> {
  if (format === 'stl') {
    return new Mesh(new STLLoader().parse(copyBuffer(bytes)))
  }
  if (format === 'obj') {
    return new OBJLoader().parse(new TextDecoder().decode(bytes))
  }
  if (format === 'glb') {
    return parseGltf(copyBuffer(bytes))
  }
  const urls = new Map<string, string>()
  for (const resource of resources) {
    urls.set(resource.name, URL.createObjectURL(new Blob([copyBuffer(resource.bytes)])))
  }
  try {
    return await parseGltf(rewriteUris(new TextDecoder().decode(bytes), urls))
  } finally {
    for (const url of urls.values()) URL.revokeObjectURL(url)
  }
}

function PhotoPlane({
  photo,
  onIssue,
  onChange,
  onDragChange,
}: {
  photo: PhotoView
  onIssue: (message: string | null) => void
  onChange: (patch: PhotoPatch) => void
  onDragChange: (dragging: boolean) => void
}) {
  const [map, setMap] = useState<Texture | null>(null)
  const [aspect, setAspect] = useState(1)
  const group = useRef<Group>(null)
  const drag = useRef<'move' | 'rotate' | null>(null)
  const plane = useRef(new Plane())
  const raycaster = useRef(new Raycaster())
  const pointer = useRef(new Vector2())
  const hit = useRef(new Vector3())
  const startPoint = useRef(new Vector3())
  const startPose = useRef({ x: 0, y: 0, z: 0, rotation: 0 })
  const onIssueRef = useRef(onIssue)
  const onChangeRef = useRef(onChange)
  const onDragRef = useRef(onDragChange)
  onIssueRef.current = onIssue
  onChangeRef.current = onChange
  onDragRef.current = onDragChange
  const { camera, gl } = useThree()

  useEffect(() => {
    let cancelled = false
    let bitmap: ImageBitmap | null = null
    const blob = new Blob([copyBuffer(photo.bytes)], { type: photoMime(photo.name) })
    void createImageBitmap(blob)
      .then((image) => {
        if (cancelled) {
          image.close()
          return
        }
        if (image.width < 1 || image.height < 1) {
          image.close()
          onIssueRef.current('This photo could not be read. Use a PNG or JPG file.')
          return
        }
        bitmap = image
        const texture = new Texture(image)
        texture.colorSpace = SRGBColorSpace
        texture.needsUpdate = true
        setAspect(image.height / image.width)
        setMap(texture)
        onIssueRef.current(null)
      })
      .catch(() => {
        if (!cancelled) onIssueRef.current('This photo could not be read. Use a PNG or JPG file.')
      })
    return () => {
      cancelled = true
      bitmap?.close()
      setMap((current) => {
        current?.dispose()
        return null
      })
    }
  }, [photo.bytes, photo.name])

  useEffect(() => {
    const element = gl.domElement
    const onMove = (event: PointerEvent) => {
      if (!drag.current) return
      const rect = element.getBoundingClientRect()
      pointer.current.x = ((event.clientX - rect.left) / rect.width) * 2 - 1
      pointer.current.y = -((event.clientY - rect.top) / rect.height) * 2 + 1
      raycaster.current.setFromCamera(pointer.current, camera)
      const point = raycaster.current.ray.intersectPlane(plane.current, hit.current)
      if (!point) return
      const started = startPose.current
      if (drag.current === 'rotate') {
        const origin = new Vector3(started.x, started.y, started.z)
        const previous = startPoint.current.clone().sub(origin)
        const next = point.clone().sub(origin)
        const turn = Math.atan2(
          previous.clone().cross(next).dot(plane.current.normal),
          previous.dot(next),
        )
        onChangeRef.current({ rotationDeg: started.rotation + (turn * 180) / Math.PI })
        return
      }
      const delta = point.clone().sub(startPoint.current)
      onChangeRef.current({ xCm: started.x + delta.x, yCm: started.y + delta.y, zCm: started.z + delta.z })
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
  }, [camera, gl])

  useFrame(() => {
    const node = group.current
    if (!node) return
    node.lookAt(camera.position)
    node.rotateZ((photo.rotationDeg * Math.PI) / 180)
  })

  const begin = (mode: 'move' | 'rotate') => (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation()
    if (event.button !== 0) return
    const view = new Vector3()
    camera.getWorldDirection(view)
    plane.current.setFromNormalAndCoplanarPoint(view.negate(), event.point)
    startPoint.current.copy(event.point)
    startPose.current = { x: photo.xCm, y: photo.yCm, z: photo.zCm, rotation: photo.rotationDeg }
    drag.current = mode
    onDragChange(true)
  }

  if (!map) return null
  const height = photo.widthCm * aspect
  return (
    <group ref={group} position={[photo.xCm, photo.yCm, photo.zCm]}>
      <mesh onPointerDown={begin('move')}>
        <planeGeometry args={[photo.widthCm, height]} />
        <meshBasicMaterial map={map} transparent opacity={photo.opacity} depthWrite={false} side={DoubleSide} />
      </mesh>
      <mesh position={[photo.widthCm / 2 - 1.2, height / 2 - 1.2, 0.2]} onPointerDown={begin('rotate')}>
        <torusGeometry args={[1.1, 0.18, 8, 18]} />
        <meshStandardMaterial color="#6aa7d8" emissive="#16344a" roughness={0.35} />
      </mesh>
    </group>
  )
}

function axisScale(size: number, target: number): number {
  return size > 1e-6 ? target / size : 1
}

function collectTriangles(root: Object3D, offsetY: number): TriangleCm[] {
  const triangles: TriangleCm[] = []
  const a = new Vector3()
  const b = new Vector3()
  const c = new Vector3()
  root.updateMatrixWorld(true)
  root.traverse((node) => {
    if (!(node instanceof Mesh) || !node.visible) return
    const attr = node.geometry.getAttribute('position')
    if (!(attr instanceof BufferAttribute)) return
    const index = node.geometry.getIndex()
    const read = (vertex: number, target: Vector3) => {
      target.fromBufferAttribute(attr, vertex)
      node.localToWorld(target)
      target.y -= offsetY
    }
    const count = index ? index.count : attr.count
    for (let cursor = 0; cursor + 2 < count && triangles.length < 250000; cursor += 3) {
      read(index ? index.getX(cursor) : cursor, a)
      read(index ? index.getX(cursor + 1) : cursor + 1, b)
      read(index ? index.getX(cursor + 2) : cursor + 2, c)
      triangles.push({ ax: a.x, ay: a.y, az: a.z, bx: b.x, by: b.y, bz: b.z, cx: c.x, cy: c.y, cz: c.z })
    }
  })
  return triangles
}

function SilhouetteModel({
  model,
  widthCm,
  heightCm,
  depthCm,
  onIssue,
  placing,
  insideView,
  backSide,
  selectedPartId,
  onParts,
  onVolume,
  onNativeSize,
  onPick,
  onSelectPart,
  onPartChange,
  onDragChange,
}: {
  model: SilhouetteView
  widthCm: number
  heightCm: number
  depthCm: number
  onIssue: (message: string | null) => void
  placing: boolean
  insideView: boolean
  backSide: BackSide
  selectedPartId: string | null
  onParts: (parts: ModelPartInfo[]) => void
  onVolume: (report: VolumeReport | null) => void
  onNativeSize: (size: { x: number; y: number; z: number } | null) => void
  onPick: (pick: SurfacePick) => void
  onSelectPart: (id: string | null) => void
  onPartChange: (id: string, patch: Partial<MeshPartEdit>) => void
  onDragChange: (dragging: boolean) => void
}) {
  const [loaded, setLoaded] = useState<LoadedModel | null>(null)
  const [handleAt, setHandleAt] = useState<Vector3 | null>(null)
  const ghost = useRef<MeshStandardMaterial | null>(null)
  const onIssueRef = useRef(onIssue)
  const onPartsRef = useRef(onParts)
  const onVolumeRef = useRef(onVolume)
  const onNativeRef = useRef(onNativeSize)
  const onPickRef = useRef(onPick)
  const onSelectRef = useRef(onSelectPart)
  const onPartRef = useRef(onPartChange)
  onIssueRef.current = onIssue
  onPartsRef.current = onParts
  onVolumeRef.current = onVolume
  onNativeRef.current = onNativeSize
  onPickRef.current = onPick
  onSelectRef.current = onSelectPart
  onPartRef.current = onPartChange
  const { camera, gl } = useThree()
  const clipPlane = useRef(new Plane())
  const product = model.role === 'product'
  useEffect(() => {
    gl.localClippingEnabled = true
  }, [gl])
  const drag = useRef<'move' | 'scale' | null>(null)
  const plane = useRef(new Plane())
  const raycaster = useRef(new Raycaster())
  const pointer = useRef(new Vector2())
  const hit = useRef(new Vector3())
  const startPoint = useRef(new Vector3())
  const startPart = useRef({ x: 0, y: 0, z: 0, scale: 1 })

  useEffect(() => {
    let cancelled = false
    let root: Object3D | null = null
    void loadSilhouette(model.format, model.bytes, model.resources)
      .then((next) => {
        if (cancelled) {
          disposeObject(next)
          return
        }
        const listed: ModelPartInfo[] = []
        let meshes = 0
        next.traverse((node) => {
          if (!(node instanceof Mesh)) return
          meshes += 1
          const name = node.name.trim() || `Part ${meshes}`
          const id = `${name}#${meshes}`
          node.userData.partId = id
          node.userData.partName = name
          node.userData.basePosition = node.position.clone()
          node.userData.baseScale = node.scale.clone()
          if (!node.material || (Array.isArray(node.material) && node.material.length === 0)) {
            node.material = new MeshStandardMaterial({ color: '#b7a898', roughness: 0.76, metalness: 0.02 })
            node.userData.madeMaterial = true
          }
          node.userData.ownMaterial = node.material
          listed.push({ id, name })
        })
        next.updateMatrixWorld(true)
        const box = new Box3().setFromObject(next)
        const size = box.getSize(new Vector3())
        if (meshes === 0 || fitInside(size, 1, 1, 1) <= 0) {
          disposeObject(next)
          onIssueRef.current('This model has no visible shape.')
          onPartsRef.current([])
          return
        }
        root = next
        setLoaded({ root: next, size, center: box.getCenter(new Vector3()) })
        onPartsRef.current(listed)
        onNativeRef.current({ x: size.x, y: size.y, z: size.z })
        onIssueRef.current(null)
      })
      .catch(() => {
        if (!cancelled) onIssueRef.current('This model could not be read.')
      })
    return () => {
      cancelled = true
      onPartsRef.current([])
      onVolumeRef.current(null)
      onNativeRef.current(null)
      if (root) {
        root.traverse((node) => {
          if (node instanceof Mesh && node.userData.clipMaterial instanceof MeshStandardMaterial) {
            node.userData.clipMaterial.dispose()
          }
          if (node instanceof Mesh && node.userData.ownMaterial) node.material = node.userData.ownMaterial as Material
        })
        disposeObject(root)
      }
      ghost.current?.dispose()
      ghost.current = null
      setLoaded(null)
    }
  }, [model.bytes, model.resources, model.format])

  useLayoutEffect(() => {
    if (!loaded) return
    const fitX = axisScale(loaded.size.x, widthCm)
    const fitY = axisScale(loaded.size.y, heightCm)
    const fitZ = axisScale(loaded.size.z, depthCm)
    if (!ghost.current) {
      ghost.current = new MeshStandardMaterial({
        color: '#8d9399',
        transparent: true,
        opacity: model.opacity,
        depthWrite: false,
        depthTest: false,
        roughness: 0.72,
        metalness: 0,
        side: DoubleSide,
      })
    }
    ghost.current.opacity = model.opacity
    const frame = backFrame(backSide)
    const clipNormal = new Vector3(frame.normal.x, frame.normal.y, frame.normal.z)
    const clipCenter = new Vector3(0, heightCm / 2, 0).addScaledVector(clipNormal, -Math.min(widthCm, depthCm) * 0.12)
    clipPlane.current.setFromNormalAndCoplanarPoint(clipNormal, clipCenter)
    let selected: Mesh | null = null
    loaded.root.traverse((node) => {
      if (!(node instanceof Mesh)) return
      const id = typeof node.userData.partId === 'string' ? node.userData.partId : ''
      const edit = model.parts.find((item) => item.id === id)
      const basePosition = node.userData.basePosition instanceof Vector3 ? node.userData.basePosition : new Vector3()
      const baseScale = node.userData.baseScale instanceof Vector3 ? node.userData.baseScale : new Vector3(1, 1, 1)
      if (!product) {
        node.material = ghost.current as Material
        node.raycast = () => undefined
        node.visible = true
        node.position.copy(basePosition)
        node.scale.copy(baseScale)
        return
      }
      if (insideView) {
        let clip = node.userData.clipMaterial
        if (!(clip instanceof MeshStandardMaterial)) {
          clip = new MeshStandardMaterial({
            color: '#c4b49a',
            transparent: true,
            opacity: 0.28,
            side: DoubleSide,
            roughness: 0.82,
            depthWrite: false,
            clippingPlanes: [clipPlane.current],
          })
          node.userData.clipMaterial = clip
        }
        clip.clippingPlanes = [clipPlane.current]
        node.material = clip
      } else {
        node.material = (node.userData.ownMaterial as Material | undefined) ?? node.material
      }
      node.raycast = Mesh.prototype.raycast
      node.visible = !(edit?.hidden || edit?.deleted)
      node.position.copy(basePosition).add(new Vector3((edit?.xCm ?? 0) / fitX, (edit?.yCm ?? 0) / fitY, (edit?.zCm ?? 0) / fitZ))
      node.scale.copy(baseScale).multiplyScalar(edit?.scale ?? 1)
      if (id === selectedPartId) selected = node
    })
    loaded.root.updateMatrixWorld(true)
    if (selected) {
      const world = (selected as Mesh).getWorldPosition(new Vector3())
      world.y -= heightCm / 2
      setHandleAt(world)
    } else setHandleAt(null)
    if (product) onVolumeRef.current(measureModelVolume(collectTriangles(loaded.root, heightCm / 2), widthCm, heightCm, depthCm))
    else onVolumeRef.current(null)
  }, [backSide, depthCm, heightCm, insideView, loaded, model.opacity, model.parts, model.role, product, selectedPartId, widthCm])

  useEffect(() => {
    const element = gl.domElement
    const onMove = (event: PointerEvent) => {
      if (!drag.current || !selectedPartId) return
      const rect = element.getBoundingClientRect()
      pointer.current.x = ((event.clientX - rect.left) / rect.width) * 2 - 1
      pointer.current.y = -((event.clientY - rect.top) / rect.height) * 2 + 1
      raycaster.current.setFromCamera(pointer.current, camera)
      const point = raycaster.current.ray.intersectPlane(plane.current, hit.current)
      if (!point) return
      const started = startPart.current
      if (drag.current === 'scale') {
        const grow = point.x - startPoint.current.x
        onPartRef.current(selectedPartId, { scale: started.scale + grow / 20 })
        return
      }
      const delta = point.clone().sub(startPoint.current)
      onPartRef.current(selectedPartId, { xCm: started.x + delta.x, yCm: started.y + delta.y, zCm: started.z + delta.z })
    }
    const onUp = () => {
      if (!drag.current) return
      drag.current = null
      onDragChange(false)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
  }, [camera, gl, onDragChange, selectedPartId])

  const onMeshDown = (event: ThreeEvent<PointerEvent>) => {
    if (!product || event.button !== 0) return
    event.stopPropagation()
    const partId = typeof event.object.userData.partId === 'string' ? event.object.userData.partId : ''
    if (!partId) return
    if (placing) {
      const look = new Vector3()
      camera.getWorldDirection(look)
      const normal = event.face?.normal.clone().transformDirection(event.object.matrixWorld).normalize() ?? new Vector3(0, 0, 1)
      if (normal.dot(look) > 0) normal.negate()
      onPickRef.current({
        partId,
        u: event.point.x / widthCm,
        v: (event.point.y - heightCm / 2) / heightCm,
        w: event.point.z / depthCm,
        nx: normal.x,
        ny: normal.y,
        nz: normal.z,
      })
      return
    }
    onSelectRef.current(partId)
  }

  const beginHandle = (mode: 'move' | 'scale') => (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation()
    if (!selectedPartId || event.button !== 0) return
    const current = model.parts.find((item) => item.id === selectedPartId)
    const view = new Vector3()
    camera.getWorldDirection(view)
    plane.current.setFromNormalAndCoplanarPoint(view.negate(), event.point)
    startPoint.current.copy(event.point)
    startPart.current = { x: current?.xCm ?? 0, y: current?.yCm ?? 0, z: current?.zCm ?? 0, scale: current?.scale ?? 1 }
    drag.current = mode
    onDragChange(true)
  }

  if (!loaded) return null
  const fitX = product ? axisScale(loaded.size.x, widthCm) : fitInside(loaded.size, widthCm, heightCm, depthCm) * model.scale
  const fitY = product ? axisScale(loaded.size.y, heightCm) : fitX
  const fitZ = product ? axisScale(loaded.size.z, depthCm) : fitX
  if (fitX <= 0 || fitY <= 0 || fitZ <= 0) return null
  return (
    <>
      <group scale={[fitX, fitY, fitZ]} position={[-loaded.center.x * fitX, -loaded.center.y * fitY, -loaded.center.z * fitZ]}>
        <primitive object={loaded.root} onPointerDown={onMeshDown} />
      </group>
      {product && handleAt && !placing ? (
        <group position={handleAt}>
          <mesh onPointerDown={beginHandle('move')}>
            <sphereGeometry args={[1.1, 14, 14]} />
            <meshStandardMaterial color="#e2a122" emissive="#5a3d08" />
          </mesh>
          <mesh position={[4.2, 0, 0]} onPointerDown={beginHandle('scale')}>
            <boxGeometry args={[1.3, 1.3, 1.3]} />
            <meshStandardMaterial color="#d36b4f" />
          </mesh>
        </group>
      ) : null}
    </>
  )
}

export function ReferenceLayer({
  photo,
  silhouette,
  widthCm,
  heightCm,
  depthCm,
  onIssue,
  onPhotoChange,
  onDragChange,
  placing,
  insideView,
  backSide,
  selectedPartId,
  onParts,
  onVolume,
  onNativeSize,
  onPick,
  onSelectPart,
  onPartChange,
}: ReferenceProps) {
  const [photoIssue, setPhotoIssue] = useState<string | null>(null)
  const [modelIssue, setModelIssue] = useState<string | null>(null)

  const photoAttached = photo !== null
  const modelAttached = silhouette !== null

  useEffect(() => {
    if (!photoAttached) setPhotoIssue(null)
  }, [photoAttached])

  useEffect(() => {
    if (!modelAttached) setModelIssue(null)
  }, [modelAttached])

  useEffect(() => {
    const text = [photoIssue, modelIssue].filter((item) => item).join(' ')
    onIssue(text.length > 0 ? text : null)
  }, [photoIssue, modelIssue, onIssue])

  return (
    <>
      {photo ? (
        <PhotoPlane photo={photo} onIssue={setPhotoIssue} onChange={onPhotoChange} onDragChange={onDragChange} />
      ) : null}
      {silhouette ? (
        <SilhouetteModel
          model={silhouette}
          widthCm={widthCm}
          heightCm={heightCm}
          depthCm={depthCm}
          onIssue={setModelIssue}
          placing={placing}
          insideView={insideView}
          backSide={backSide}
          selectedPartId={selectedPartId}
          onParts={onParts}
          onVolume={onVolume}
          onNativeSize={onNativeSize}
          onPick={onPick}
          onSelectPart={onSelectPart}
          onPartChange={onPartChange}
          onDragChange={onDragChange}
        />
      ) : null}
    </>
  )
}
