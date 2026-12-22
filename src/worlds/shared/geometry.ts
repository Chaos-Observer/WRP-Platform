import * as THREE from 'three'

export const mat = (color: string, roughness = 0.8, metalness = 0) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness })

export const box = (
  parent: THREE.Object3D,
  size: [number, number, number],
  position: [number, number, number],
  material: THREE.Material,
) => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material)
  mesh.position.set(...position)
  mesh.castShadow = mesh.receiveShadow = true
  parent.add(mesh)
  return mesh
}
export const cylinder = (
  parent: THREE.Object3D,
  top: number,
  bottom: number,
  length: number,
  position: [number, number, number],
  material: THREE.Material,
  segments = 20,
) => {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(top, bottom, length, segments), material)
  mesh.position.set(...position)
  mesh.castShadow = mesh.receiveShadow = true
  parent.add(mesh)
  return mesh
}
