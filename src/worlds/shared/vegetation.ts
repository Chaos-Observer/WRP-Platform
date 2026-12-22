import * as THREE from 'three'
import { mat } from './geometry'

type Sampler = (x: number, z: number) => number

/** Several differently bent blades share a tuft. Every tuft is one instance. */
function tuft(random: () => number) {
  const positions: number[] = [], colors: number[] = [], indices: number[] = []
  for (let blade = 0; blade < 13; blade++) {
    const a = random() * Math.PI * 2
    const x = Math.cos(a), z = Math.sin(a)
    const size = 0.09 + random() * 0.24
    const bend = 0.25 + random() * 0.5
    const width = 0.006 + random() * 0.009
    const base = random() * 0.09
    const start = positions.length / 3
    for (const t of [0, 0.53, 1]) {
      const d = base + size * (bend * t * t + t * 0.17)
      const w = width * (1 - t)
      for (const side of [-1, 1]) {
        positions.push(d * x + z * w * side, t * size, d * z - x * w * side + t * t * 0.06)
        colors.push(0.11 + t * 0.4, 0.135 + t * 0.36, 0.04 + t * 0.16)
      }
    }
    indices.push(start, start + 1, start + 2, start + 2, start + 1, start + 3, start + 2, start + 3, start + 4)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

export function duneGrass(scene: THREE.Scene, height: Sampler, random: () => number, compact: boolean) {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })
  const clumps = compact ? 5 : 16
  const plants = new THREE.InstancedMesh(tuft(random), material, 95 * clumps)
  const dummy = new THREE.Object3D()
  let index = 0
  for (let patch = 0; patch < 95; patch++) {
    const angle = random() * Math.PI * 2
    const radius = patch < 40 ? 4.8 + random() * 6.5 : 11.4 + random() * 14
    const x = Math.cos(angle) * radius
    const z = Math.sin(angle) * radius
    const shade = new THREE.Color(patch % 3 === 0 ? '#ceb379' : '#adbc97')
    for (let clump = 0; clump < clumps; clump++) {
      const u = x + (random() - 0.5) * 1.95
      const v = z + (random() - 0.5) * 1.22
      dummy.position.set(u, height(u, v) - 0.025, v)
      dummy.rotation.set(0, random() * 6.28, 0.12 * random())
      dummy.scale.setScalar(0.58 + random() * 0.86)
      dummy.updateMatrix()
      plants.setMatrixAt(index, dummy.matrix)
      plants.setColorAt(index++, shade)
    }
  }
  plants.receiveShadow = true
  scene.add(plants)
}

function snowyFir(compact: boolean) {
  // Dark branch undersides and irregular snow cover in a single vertex-colored mesh.
  const geometry = new THREE.BufferGeometry()
  const positions: number[] = [], colors: number[] = [], indices: number[] = []
  const slices = compact ? 8 : 17
  for (let layer = 0; layer < 7; layer++) {
    const radius = 1.06 - layer * 0.135
    const y = 0.4 + layer * 0.59
    const start = positions.length / 3
    for (let ring = 0; ring < 3; ring++) {
      for (let i = 0; i < slices; i++) {
        const a = 2 * Math.PI * i / slices + layer * 1.03
        const detail = Math.sin(i * 31.7 + layer * 18.4)
        const r = radius * (ring === 2 ? 0.02 : 1 - ring * 0.15) * (0.91 + detail * 0.17)
        const h = y + (ring === 2 ? 1.06 : ring * 0.2 + detail * 0.14)
        positions.push(r * Math.cos(a), h, r * Math.sin(a))
        const shade = ring === 0 ? '#142e32' : ring === 1 && detail < -0.08 ? '#2b4948' : '#daeaf6'
        colors.push(...new THREE.Color(shade).toArray())
        if (ring > 0) {
          const prev = start + (ring - 1) * slices
          const j = (i + 1) % slices
          indices.push(prev + i, prev + i + slices, prev + j, prev + j, prev + i + slices, prev + j + slices)
        }
      }
    }
  }
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

export function pineForest(scene: THREE.Scene, height: Sampler, random: () => number, compact: boolean) {
  const tree = new THREE.InstancedMesh(snowyFir(compact),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide }), compact ? 80 : 153)
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.092, 0.16, 1.46, 6), mat('#594940'), tree.count)
  const pose = new THREE.Object3D()
  for (let i = 0; i < tree.count; i++) {
    const angle = random() * Math.PI * 2
    const r = 17 + random() * 24
    const x = Math.cos(angle) * r, z = Math.sin(angle) * r
    const scale = 0.45 + random() * 0.83
    pose.rotation.set(0, angle * 13, random() * .07 - .035)
    pose.position.set(x, height(x, z) - 0.12, z)
    pose.scale.setScalar(scale)
    pose.updateMatrix()
    tree.setMatrixAt(i, pose.matrix)
    pose.position.y += 0.52 * scale
    pose.updateMatrix()
    trunks.setMatrixAt(i, pose.matrix)
  }
  tree.castShadow = tree.receiveShadow = true
  scene.add(trunks, tree)
}
