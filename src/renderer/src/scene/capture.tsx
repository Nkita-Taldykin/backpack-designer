import { useThree } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import { PerspectiveCamera, Vector3 } from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'

export type ExportRequest = { kind: 'png' | 'glb'; token: number } | null

function dataUrlBytes(url: string): Uint8Array {
  const base = url.split(',')[1] ?? ''
  const binary = atob(base)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
  return bytes
}

/** Renders the current scene to PNG views or a GLB. The camera is put back afterwards. */
export function CaptureBridge({
  request,
  onFiles,
  onError,
}: {
  request: ExportRequest
  onFiles: (files: { name: string; bytes: Uint8Array }[]) => void
  onError: (message: string) => void
}) {
  const { gl, scene, camera } = useThree()
  const last = useRef(0)
  const onFilesRef = useRef(onFiles)
  const onErrorRef = useRef(onError)
  onFilesRef.current = onFiles
  onErrorRef.current = onError

  useEffect(() => {
    if (!request || request.token === last.current) return
    last.current = request.token
    const view = camera as PerspectiveCamera
    const saved = view.position.clone()
    const target = new Vector3(0, 30, 0)
    if (request.kind === 'glb') {
      const exporter = new GLTFExporter()
      exporter.parse(
        scene,
        (result) => {
          const bytes = result instanceof ArrayBuffer ? new Uint8Array(result) : new TextEncoder().encode(JSON.stringify(result))
          onFilesRef.current([{ name: 'backpack.glb', bytes }])
        },
        () => onErrorRef.current('The GLB could not be built.'),
        { binary: true },
      )
      return
    }
    const shots = [
      { name: 'front.png', position: new Vector3(0, 40, 150) },
      { name: 'back.png', position: new Vector3(0, 40, -150) },
      { name: 'side.png', position: new Vector3(160, 40, 0) },
      { name: 'top.png', position: new Vector3(0, 180, 8) },
    ]
    const files: { name: string; bytes: Uint8Array }[] = []
    for (const shot of shots) {
      view.position.copy(shot.position)
      view.lookAt(target)
      view.updateMatrixWorld()
      gl.render(scene, view)
      files.push({ name: shot.name, bytes: dataUrlBytes(gl.domElement.toDataURL('image/png')) })
    }
    view.position.copy(saved)
    view.lookAt(target)
    view.updateProjectionMatrix()
    onFilesRef.current(files)
  }, [camera, gl, request, scene])

  return null
}
