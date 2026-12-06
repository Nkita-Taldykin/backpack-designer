import { useEffect, useRef, useState } from 'react'
import {
  Box3,
  DoubleSide,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  SRGBColorSpace,
  Texture,
  Vector3,
  type Material,
} from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js'
import { STLLoader } from 'three/addons/loaders/STLLoader.js'
import type { SilhouetteFormat } from '../../../shared/project'

type Resource = { name: string; bytes: Uint8Array }

export type PhotoView = {
  bytes: Uint8Array
  name: string
  widthCm: number
  opacity: number
}

export type SilhouetteView = {
  bytes: Uint8Array
  resources: Resource[]
  format: SilhouetteFormat
  scale: number
  opacity: number
}

type ReferenceProps = {
  photo: PhotoView | null
  silhouette: SilhouetteView | null
  widthCm: number
  heightCm: number
  depthCm: number
  onIssue: (message: string | null) => void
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
    images?: unknown
    textures?: unknown
    materials?: unknown
    meshes?: { primitives?: { material?: unknown }[] }[]
  }
  for (const buffer of data.buffers ?? []) {
    const next = buffer.uri ? urls.get(buffer.uri) : undefined
    if (next) buffer.uri = next
  }
  delete data.images
  delete data.textures
  delete data.materials
  for (const mesh of data.meshes ?? []) {
    for (const primitive of mesh.primitives ?? []) delete primitive.material
  }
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
  depthCm,
  onIssue,
}: {
  photo: PhotoView
  depthCm: number
  onIssue: (message: string | null) => void
}) {
  const [map, setMap] = useState<Texture | null>(null)
  const [aspect, setAspect] = useState(1)
  const onIssueRef = useRef(onIssue)
  onIssueRef.current = onIssue

  useEffect(() => {
    let cancelled = false
    const url = URL.createObjectURL(new Blob([copyBuffer(photo.bytes)], { type: photoMime(photo.name) }))
    const image = new Image()
    image.onload = () => {
      if (cancelled) return
      if (image.naturalWidth < 1 || image.naturalHeight < 1) {
        onIssueRef.current('This photo could not be read.')
        return
      }
      const texture = new Texture(image)
      texture.colorSpace = SRGBColorSpace
      texture.needsUpdate = true
      setAspect(image.naturalHeight / image.naturalWidth)
      setMap(texture)
      onIssueRef.current(null)
    }
    image.onerror = () => {
      if (!cancelled) onIssueRef.current('This photo could not be read.')
    }
    image.src = url
    return () => {
      cancelled = true
      URL.revokeObjectURL(url)
      setMap((current) => {
        current?.dispose()
        return null
      })
    }
  }, [photo.bytes, photo.name])

  if (!map) return null
  return (
    <mesh position={[0, 0, -depthCm / 2 - 1.2]} raycast={() => null}>
      <planeGeometry args={[photo.widthCm, photo.widthCm * aspect]} />
      <meshBasicMaterial map={map} transparent opacity={photo.opacity} depthWrite={false} side={DoubleSide} />
    </mesh>
  )
}

function SilhouetteModel({
  model,
  widthCm,
  heightCm,
  depthCm,
  onIssue,
}: {
  model: SilhouetteView
  widthCm: number
  heightCm: number
  depthCm: number
  onIssue: (message: string | null) => void
}) {
  const [loaded, setLoaded] = useState<LoadedModel | null>(null)
  const onIssueRef = useRef(onIssue)
  const opacityRef = useRef(model.opacity)
  onIssueRef.current = onIssue
  opacityRef.current = model.opacity

  useEffect(() => {
    let cancelled = false
    let root: Object3D | null = null
    void loadSilhouette(model.format, model.bytes, model.resources)
      .then((next) => {
        if (cancelled) {
          disposeObject(next)
          return
        }
        const material = new MeshStandardMaterial({
          color: '#8d9399',
          transparent: true,
          opacity: opacityRef.current,
          depthWrite: false,
          depthTest: false,
          roughness: 0.72,
          metalness: 0,
          side: DoubleSide,
        })
        let meshes = 0
        next.traverse((node) => {
          node.raycast = () => undefined
          if (node instanceof Mesh) {
            meshes += 1
            node.material = material
          }
        })
        next.updateMatrixWorld(true)
        const box = new Box3().setFromObject(next)
        const size = box.getSize(new Vector3())
        if (meshes === 0 || fitInside(size, 1, 1, 1) <= 0) {
          if (meshes === 0) material.dispose()
          disposeObject(next)
          onIssueRef.current('This model has no visible shape.')
          return
        }
        root = next
        setLoaded({ root: next, size, center: box.getCenter(new Vector3()) })
        onIssueRef.current(null)
      })
      .catch(() => {
        if (!cancelled) onIssueRef.current('This model could not be read.')
      })
    return () => {
      cancelled = true
      if (root) disposeObject(root)
      setLoaded(null)
    }
  }, [model.bytes, model.resources, model.format])

  useEffect(() => {
    if (!loaded) return
    loaded.root.traverse((node) => {
      if (!(node instanceof Mesh)) return
      const material = node.material
      if (material instanceof MeshStandardMaterial) material.opacity = model.opacity
    })
  }, [loaded, model.opacity])

  if (!loaded) return null
  const fit = fitInside(loaded.size, widthCm, heightCm, depthCm) * model.scale
  if (fit <= 0) return null
  return (
    <group scale={fit} position={[-loaded.center.x * fit, -loaded.center.y * fit, -loaded.center.z * fit]}>
      <primitive object={loaded.root} />
    </group>
  )
}

export function ReferenceLayer({ photo, silhouette, widthCm, heightCm, depthCm, onIssue }: ReferenceProps) {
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
      {photo ? <PhotoPlane photo={photo} depthCm={depthCm} onIssue={setPhotoIssue} /> : null}
      {silhouette ? (
        <SilhouetteModel model={silhouette} widthCm={widthCm} heightCm={heightCm} depthCm={depthCm} onIssue={setModelIssue} />
      ) : null}
    </>
  )
}
