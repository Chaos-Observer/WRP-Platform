import * as THREE from 'three'
import { box, cylinder, mat } from './geometry'
import { terrainHeight, type Point } from './movement'

export interface Walker {
  root: THREE.Group
  update: (point: Point, dt: number, reduced: boolean) => void
  dispose: () => void
}

export function makeWalker(
  scene: THREE.Scene,
  suitColor: string,
  frameMetal: THREE.Material,
  dark: THREE.Material,
): Walker {
  const root = new THREE.Group(),
    suit = mat(suitColor, 0.8),
    joints = mat('#3c505a', 0.84)
  // Adult proportions, feet at y=0, helmet crown at approximately 1.78 m.
  const torso = box(root, [0.4, 0.48, 0.25], [0, 1.19, 0], suit)
  torso.rotation.z = 0.015
  box(root, [0.29, 0.33, 0.16], [0, 1.21, 0.19], frameMetal)
  cylinder(root, 0.115, 0.12, 0.08, [0, 1.48, 0], joints, 12)
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 12), suit)
  head.scale.set(0.95, 1.1, 0.94)
  head.position.y = 1.66
  head.castShadow = true
  root.add(head)
  const visor = new THREE.Mesh(
    new THREE.SphereGeometry(0.154, 14, 10, Math.PI * 0.58, Math.PI * 0.84, Math.PI * 0.23, Math.PI * 0.54),
    dark,
  )
  visor.position.set(0, 1.67, -0.012)
  root.add(visor)
  box(root, [0.32, 0.19, 0.25], [0, 0.91, 0], joints)
  const hips: THREE.Group[] = [],
    knees: THREE.Group[] = [],
    shoulders: THREE.Group[] = []
  for (const side of [-1, 1]) {
    const hip = new THREE.Group()
    hip.position.set(side * 0.115, 0.9, 0)
    root.add(hip)
    box(hip, [0.16, 0.38, 0.18], [0, -0.2, 0], suit)
    const knee = new THREE.Group()
    knee.position.y = -0.4
    hip.add(knee)
    box(knee, [0.145, 0.35, 0.16], [0, -0.18, 0], suit)
    box(knee, [0.17, 0.115, 0.3], [0, -0.39, -0.06], joints)
    hips.push(hip)
    knees.push(knee)
    const shoulder = new THREE.Group()
    shoulder.position.set(side * 0.28, 1.4, 0)
    shoulder.rotation.z = side * 0.08
    root.add(shoulder)
    box(shoulder, [0.13, 0.29, 0.15], [0, -0.15, 0], suit)
    const elbow = new THREE.Group()
    elbow.position.y = -0.31
    elbow.rotation.x = -0.12
    shoulder.add(elbow)
    box(elbow, [0.115, 0.26, 0.13], [0, -0.13, 0], suit)
    box(elbow, [0.12, 0.11, 0.14], [0, -0.3, 0], joints)
    shoulders.push(shoulder)
  }
  scene.add(root)
  const target = new THREE.Vector3()
  let previous: THREE.Vector2 | null = null,
    phase = 0,
    heading = 0
  return {
    root,
    update: (point, dt, reduced) => {
      const x = point.x / 1000,
        z = point.z / 1000
      if (!previous) {
        previous = new THREE.Vector2(x, z)
        root.position.set(x, terrainHeight(x, z), z)
      }
      const dx = x - previous.x,
        dz = z - previous.y,
        travelled = Math.hypot(dx, dz)
      previous.set(x, z)
      if (travelled > 0.002) {
        heading = Math.atan2(-dx, -dz)
        phase += Math.min(travelled, 0.5) * 8
      }
      const smoothing = reduced ? 1 : 1 - Math.exp(-dt * 16)
      root.position.lerp(target.set(x, terrainHeight(x, z), z), smoothing)
      const angle = Math.atan2(Math.sin(heading - root.rotation.y), Math.cos(heading - root.rotation.y))
      root.rotation.y += angle * smoothing
      const moving = Math.hypot(root.position.x - x, root.position.z - z) > 0.012 || travelled > 0.002
      const amplitude = moving && !reduced ? 0.42 : 0
      for (let i = 0; i < 2; i++) {
        const swing = Math.sin(phase + i * Math.PI)
        hips[i].rotation.x = swing * amplitude
        knees[i].rotation.x = Math.max(0, -swing) * amplitude * 0.95
        shoulders[i].rotation.x = -swing * amplitude * 0.65
      }
    },
    dispose: () => {
      root.traverse((object) => {
        if (object instanceof THREE.Mesh) object.geometry.dispose()
      })
      suit.dispose()
      joints.dispose()
    },
  }
}
