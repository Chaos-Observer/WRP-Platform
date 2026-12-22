import * as THREE from 'three'
import { box, cylinder, mat } from './geometry'
import { type Point } from './movement'

export interface Walker {
  root: THREE.Group
  update: (point: Point, dt: number, reduced: boolean) => void
  dispose: () => void
}

export function makeWalker(
  scene: THREE.Scene,
  suitColor: string,
  frameMetal: THREE.Material,
  terrainHeight: (x: number, z: number) => number,
): Walker {
  const root = new THREE.Group(),
    suit = mat(suitColor, 0.8),
    joints = mat('#3c505a', 0.84)
  const clothes = (
    parent: THREE.Group, dims: [number, number, number], pos: [number, number, number],
    fabric: THREE.Material = suit,
  ) => {
    const [width, height, depth] = dims
    const radius = Math.min(width, depth) * .5
    const part = new THREE.Mesh(new THREE.CapsuleGeometry(radius, Math.max(.01, height - radius * 2), 4, 10), fabric)
    part.position.set(...pos)
    part.scale.set(width / (radius * 2), 1, depth / (radius * 2))
    part.castShadow = true
    parent.add(part)
    return part
  }
  // Adult proportions with rounded pressure suit sections and articulated knees.
  const trim = mat('#e58044', 0.49, 0.23)
  const glass = new THREE.MeshStandardMaterial({
    color: '#233d4d', metalness: 0.32, roughness: 0.19, emissive: '#092230',
  })
  const torso = clothes(root, [0.44, 0.58, 0.27], [0, 1.215, 0])
  torso.rotation.z = 0.015
  box(root, [0.29, 0.37, 0.16], [0, 1.21, 0.19], frameMetal)
  box(root, [0.24, 0.2, 0.035], [0, 1.235, 0.27], suit)
  box(root, [0.25, 0.04, 0.04], [0, 1.13, 0.274], trim)
  cylinder(root, 0.01, 0.012, 0.32, [-0.11, 1.51, 0.196], joints, 5)
  cylinder(root, 0.179, 0.159, 0.085, [0, 0.96, 0], frameMetal, 12).scale.z = 0.8
  cylinder(root, 0.115, 0.12, 0.08, [0, 1.48, 0], joints, 12)
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 12), suit)
  head.scale.set(0.95, 1.1, 0.94)
  head.position.y = 1.66
  head.castShadow = true
  root.add(head)
  const visor = new THREE.Mesh(
    new THREE.SphereGeometry(0.174, 20, 10, Math.PI * 1.13, Math.PI * 0.74, Math.PI * 0.29, Math.PI * 0.41),
    glass,
  )
  visor.position.set(0, 1.67, -0.012)
  root.add(visor)
  clothes(root, [0.35, 0.26, 0.22], [0, 0.91, 0], joints)
  const hips: THREE.Group[] = [],
    knees: THREE.Group[] = [],
    shoulders: THREE.Group[] = []
  for (const side of [-1, 1]) {
    cylinder(root, 0.054, 0.054, 0.035, [side * 0.158, 1.654, 0], trim, 12).rotation.z = Math.PI / 2
    const hip = new THREE.Group()
    hip.position.set(side * 0.115, 0.9, 0)
    root.add(hip)
    clothes(hip, [0.178, 0.48, 0.19], [0, -0.2, 0])
    const knee = new THREE.Group()
    knee.position.y = -0.4
    hip.add(knee)
    clothes(knee, [0.157, 0.405, 0.164], [0, -0.18, 0])
    cylinder(knee, 0.083, 0.083, 0.064, [0, -0.21, 0], frameMetal, 10)
    box(knee, [0.168, 0.14, 0.27], [0, -0.425, -0.048], joints)
    hips.push(hip)
    knees.push(knee)
    const shoulder = new THREE.Group()
    shoulder.position.set(side * 0.242, 1.387, 0)
    shoulder.rotation.z = side * 0.08
    root.add(shoulder)
    clothes(shoulder, [0.143, 0.37, 0.16], [0, -0.13, 0])
    cylinder(shoulder, 0.08, 0.08, 0.057, [0, -0.104, 0], trim, 10)
    const elbow = new THREE.Group()
    elbow.position.y = -0.31
    elbow.rotation.x = -0.12
    shoulder.add(elbow)
    clothes(elbow, [0.132, 0.33, 0.14], [0, -0.11, 0])
    clothes(elbow, [0.114, 0.166, 0.138], [0, -0.3, 0], joints)
    shoulders.push(shoulder)
  }
  scene.add(root)
  const target = new THREE.Vector3()
  let previous: THREE.Vector2 | null = null,
    stride = 0,
    phase = 0,
    heading = 0
  const floor = (x: number, z: number) => terrainHeight(x, z)
    + 0.12 * (1 - THREE.MathUtils.smoothstep(Math.hypot(x, z), 1.15, 1.42))
  return {
    root,
    update: (point, dt, reduced) => {
      const x = point.x / 1000,
        z = point.z / 1000
      if (!previous) {
        previous = new THREE.Vector2(x, z)
        root.position.set(x, floor(x, z), z)
      }
      const dx = x - previous.x,
        dz = z - previous.y,
        travelled = Math.hypot(dx, dz)
      previous.set(x, z)
      if (travelled > 0.002) {
        heading = Math.atan2(-dx, -dz)
      }
      const smoothing = reduced ? 1 : 1 - Math.exp(-dt * 16)
      const dxShown = (x - root.position.x) * smoothing
      const dzShown = (z - root.position.z) * smoothing
      const distance = Math.hypot(dxShown, dzShown)
      phase += Math.min(distance, 0.32) * (Math.PI / 0.66)
      root.position.lerp(target.set(x, floor(x, z), z), smoothing)
      const angle = Math.atan2(Math.sin(heading - root.rotation.y), Math.cos(heading - root.rotation.y))
      root.rotation.y += angle * smoothing
      const moving = Math.hypot(root.position.x - x, root.position.z - z) > 0.012 || travelled > 0.002
      stride = reduced ? 0 : THREE.MathUtils.lerp(stride, moving ? 1 : 0, 1 - Math.exp(-dt * 16))
      const amplitude = 0.41 * stride
      root.position.y += stride * (0.021 * Math.cos(phase * 2) - 0.023)
      torso.rotation.y = Math.cos(phase) * 0.042 * stride
      for (let i = 0; i < 2; i++) {
        const swing = Math.sin(phase + i * Math.PI)
        hips[i].rotation.x = swing * amplitude
        knees[i].rotation.x = Math.max(0, Math.cos(phase + i * Math.PI)) * amplitude * 1.12
        shoulders[i].rotation.x = -swing * amplitude * 0.65
      }
    },
    dispose: () => {
      root.traverse((object) => {
        if (object instanceof THREE.Mesh) object.geometry.dispose()
      })
      suit.dispose()
      joints.dispose()
      trim.dispose()
      glass.dispose()
    },
  }
}
