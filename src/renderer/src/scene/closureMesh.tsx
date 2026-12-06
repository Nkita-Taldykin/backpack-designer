import { useLayoutEffect, useRef } from 'react'
import { Object3D, type InstancedMesh } from 'three'
import type { Closure } from '../../../shared/project'
import { fabricTexture } from './fabric'

const dummy = new Object3D()

function toothCount(length: number): number {
  return Math.max(6, Math.min(56, Math.round(length / 0.42)))
}

function ToothRow({ length, y, z }: { length: number; y: number; z: number }) {
  const count = toothCount(length)
  const ref = useRef<InstancedMesh>(null)
  useLayoutEffect(() => {
    const mesh = ref.current
    if (!mesh) return
    for (let index = 0; index < count; index += 1) {
      dummy.position.set(-length / 2 + ((index + 0.5) * length) / count, y, z)
      dummy.rotation.set(0, 0, index % 2 === 0 ? 0.5 : -0.5)
      dummy.scale.set(1, 1, 1)
      dummy.updateMatrix()
      mesh.setMatrixAt(index, dummy.matrix)
    }
    mesh.instanceMatrix.needsUpdate = true
  }, [count, length, y, z])

  return (
    <instancedMesh ref={ref} args={[undefined, undefined, count]} raycast={() => null}>
      <boxGeometry args={[0.16, 0.34, 0.15]} />
      <meshStandardMaterial color="#eceae4" metalness={0.74} roughness={0.22} />
    </instancedMesh>
  )
}

function Puller({ position }: { position: [number, number, number] }) {
  return (
    <group position={position} raycast={() => null}>
      <mesh position={[0, 0.15, 0]} castShadow>
        <boxGeometry args={[0.7, 0.55, 0.28]} />
        <meshStandardMaterial color="#1c1c1c" metalness={0.45} roughness={0.38} />
      </mesh>
      <mesh position={[0, -0.45, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.28, 0.07, 8, 14]} />
        <meshStandardMaterial color="#2b2b2b" metalness={0.55} roughness={0.32} />
      </mesh>
    </group>
  )
}

function Zipper({
  length,
  y,
  z,
  covered,
  outward,
}: {
  length: number
  y: number
  z: number
  covered: boolean
  outward: number
}) {
  return (
    <group raycast={() => null}>
      <mesh position={[0, y, z - outward * 0.02]}>
        <boxGeometry args={[length, 0.55, 0.12]} />
        <meshStandardMaterial color="#2f2f2f" roughness={0.6} />
      </mesh>
      <ToothRow length={length * 0.92} y={y} z={z + outward * 0.08} />
      {covered ? (
        <mesh position={[0, y + 0.45, z + outward * 0.16]}>
          <boxGeometry args={[length, 0.7, 0.12]} />
          <meshStandardMaterial color="#b7ad9e" roughness={0.8} map={fabricTexture('weave')} />
        </mesh>
      ) : null}
      <Puller position={[length * 0.18, y + (covered ? 0.15 : 0.35), z + outward * 0.28]} />
    </group>
  )
}

function Flap({
  width,
  height,
  depth,
  outward,
  buckle,
}: {
  width: number
  height: number
  depth: number
  outward: number
  buckle: boolean
}) {
  const flapHeight = Math.max(2.2, height * 0.42)
  const weave = fabricTexture('weave')
  const z = (outward * depth) / 2 + outward * 0.16
  return (
    <group raycast={() => null}>
      <mesh position={[0, height / 2 - flapHeight / 2 + 0.4, z]} castShadow>
        <boxGeometry args={[width + 0.3, flapHeight, 0.22]} />
        <meshStandardMaterial color="#b7a894" roughness={0.82} map={weave} />
      </mesh>
      {buckle ? (
        <group position={[0, height / 2 - flapHeight * 0.72, z + outward * 0.24]}>
          <mesh castShadow>
            <boxGeometry args={[2.4, 1.5, 0.35]} />
            <meshStandardMaterial color="#242424" metalness={0.62} roughness={0.3} />
          </mesh>
          <mesh position={[0, 0, 0.22]}>
            <boxGeometry args={[0.7, 1.15, 0.16]} />
            <meshStandardMaterial color="#6a6a6a" metalness={0.5} roughness={0.35} />
          </mesh>
        </group>
      ) : (
        <>
          <mesh position={[-width * 0.16, height / 2 - flapHeight * 0.7, z + outward * 0.18]}>
            <cylinderGeometry args={[0.28, 0.28, 0.16, 16]} />
            <meshStandardMaterial color="#1b1b1b" metalness={0.7} roughness={0.25} />
          </mesh>
          <mesh position={[width * 0.16, height / 2 - flapHeight * 0.7, z + outward * 0.18]}>
            <cylinderGeometry args={[0.28, 0.28, 0.16, 16]} />
            <meshStandardMaterial color="#c7c7c7" metalness={0.8} roughness={0.2} />
          </mesh>
        </>
      )}
    </group>
  )
}

/** Hardware that makes each closure read differently. It does not catch clicks. */
export function ClosureMesh({
  closure,
  width,
  height,
  depth,
  outward,
}: {
  closure: Closure
  width: number
  height: number
  depth: number
  outward: number
}) {
  const y = height / 2 - 0.15
  const z = (outward * depth) / 2
  const lift = (amount: number) => z + amount * outward
  const weave = fabricTexture('weave')
  if (closure === 'open') {
    return (
      <mesh position={[0, y - 0.15, 0]} raycast={() => null}>
        <boxGeometry args={[Math.max(width - 0.8, 0.4), 0.28, Math.max(depth * 0.72, 0.12)]} />
        <meshStandardMaterial color="#2a241e" roughness={0.9} />
      </mesh>
    )
  }
  if (closure === 'zipper') return <Zipper length={Math.max(width - 0.6, 1)} y={y} z={z} covered={false} outward={outward} />
  if (closure === 'hidden-zipper') return <Zipper length={Math.max(width - 0.6, 1)} y={y} z={z} covered outward={outward} />
  if (closure === 'flap-buckle') return <Flap width={width} height={height} depth={depth} outward={outward} buckle />
  if (closure === 'flap-magnet') return <Flap width={width} height={height} depth={depth} outward={outward} buckle={false} />
  if (closure === 'velcro') {
    return (
      <group position={[0, y, lift(0.08)]} raycast={() => null}>
        <mesh position={[0, 0.18, 0]}>
          <boxGeometry args={[width * 0.78, 0.7, 0.12]} />
          <meshStandardMaterial color="#6d675d" roughness={1} />
        </mesh>
        <mesh position={[0, -0.18, 0.08]}>
          <boxGeometry args={[width * 0.78, 0.45, 0.1]} />
          <meshStandardMaterial color="#c8c2b6" roughness={0.35} />
        </mesh>
      </group>
    )
  }
  if (closure === 'snap') {
    return (
      <group position={[0, y, lift(0.16)]} raycast={() => null}>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.55, 0.62, 0.28, 18]} />
          <meshStandardMaterial color="#d5d8dc" metalness={0.82} roughness={0.18} />
        </mesh>
        <mesh position={[0, 0, 0.16]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.22, 0.22, 0.1, 12]} />
          <meshStandardMaterial color="#8d939a" metalness={0.7} roughness={0.25} />
        </mesh>
      </group>
    )
  }
  if (closure === 'elastic') {
    return (
      <mesh position={[0, y - 0.2, lift(0.04)]} raycast={() => null}>
        <boxGeometry args={[width * 0.92, 0.35, 0.18]} />
        <meshStandardMaterial color="#1a1a1a" roughness={0.45} />
      </mesh>
    )
  }
  return (
    <group position={[0, y, lift(0.12)]} raycast={() => null}>
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.1, 0.1, Math.max(width - 0.4, 0.8), 8]} />
        <meshStandardMaterial color="#c4564a" roughness={0.55} map={weave} />
      </mesh>
      <mesh position={[width * 0.22, -0.35, 0.12]}>
        <cylinderGeometry args={[0.28, 0.32, 0.7, 12]} />
        <meshStandardMaterial color="#2c2c2c" roughness={0.4} />
      </mesh>
    </group>
  )
}
