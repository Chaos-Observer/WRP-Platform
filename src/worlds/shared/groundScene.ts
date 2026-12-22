import * as THREE from 'three'
import { stations } from '../alpine/alpine'
import { RESOURCES } from '../helios/simulation'
import { bindCamera } from './camera'
import { box, cylinder, mat } from './geometry'
import { terrainHeight, type Point, type Simulation } from './movement'
import { makeWalker, type Walker } from './walker'

interface Projection {
  state: Simulation
  joined: boolean
  nearby: readonly { id: string; position: Point }[]
}

/** Visual geometry and interpolation never mutate simulation or node state. */
export function createGroundScene(
  target: HTMLDivElement,
  snapshot: () => Projection,
  alpine: boolean,
  onFailure: () => void,
) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'low-power' })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.05
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.domElement.setAttribute(
    'aria-label',
    alpine ? '北岭气象站，拖动调整视角，滚轮缩放' : '赫利俄斯海岸地表，拖动调整视角，滚轮缩放',
  )
  renderer.domElement.dataset.sceneProfile = alpine ? 'alpine-station/1' : 'helios-coast/2'
  const scene = new THREE.Scene()
  scene.background = new THREE.Color('#b5d0de')
  scene.fog = new THREE.Fog('#b5d0de', 55, 175)
  const camera = new THREE.PerspectiveCamera(48, 1, 0.1, 360)
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
  const textures = new Set<THREE.Texture>()
  const detachedGeometry = new Set<THREE.BufferGeometry>()
  const detachedMaterials = new Set<THREE.Material>()
  const white = mat('#d8dddb', 0.62, 0.18),
    frameMetal = mat('#647780', 0.45, 0.45)
  const dark = mat('#243a44', 0.5, 0.3),
    orange = mat('#c27d42', 0.68)
  scene.add(new THREE.HemisphereLight('#d3e8fa', '#7b7565', 2.1))
  const sun = new THREE.DirectionalLight('#fff0d5', 3.4)
  sun.position.set(-28, 42, 18)
  sun.castShadow = true
  sun.shadow.mapSize.set(1024, 1024)
  Object.assign(sun.shadow.camera, { left: -28, right: 28, top: 28, bottom: -28, near: 1, far: 95 })
  sun.shadow.normalBias = 0.035
  scene.add(sun)

  // Bounded, seeded material variation. The texture is visual only.
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const context = canvas.getContext('2d')
  let randomState = 48151
  const random = () => {
    randomState = (Math.imul(randomState, 1664525) + 1013904223) >>> 0
    return randomState / 4294967296
  }
  if (context) {
    const pixels = context.createImageData(128, 128)
    for (let i = 0; i < pixels.data.length; i += 4) {
      const grain = Math.floor(random() * 29)
      pixels.data[i] = 214 + grain
      pixels.data[i + 1] = 212 + grain
      pixels.data[i + 2] = 203 + grain
      pixels.data[i + 3] = 255
    }
    context.putImageData(pixels, 0, 0)
  }
  const soil = new THREE.CanvasTexture(canvas)
  soil.colorSpace = THREE.SRGBColorSpace
  soil.wrapS = soil.wrapT = THREE.RepeatWrapping
  soil.repeat.set(44, 44)
  soil.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy())
  textures.add(soil)
  const groundGeometry = new THREE.PlaneGeometry(160, 160, 100, 100)
  groundGeometry.rotateX(-Math.PI / 2)
  const vertices = groundGeometry.getAttribute('position')
  const colors: number[] = []
  const height = (x: number, z: number) =>
    !alpine && z < -29 ? Math.min(terrainHeight(x, z), -(Math.min(16, -z - 29) * 0.16)) : terrainHeight(x, z)
  for (let i = 0; i < vertices.count; i++) {
    const x = vertices.getX(i),
      z = vertices.getZ(i),
      y = height(x, z)
    vertices.setY(i, y)
    const color = new THREE.Color(alpine ? '#e9f5ff' : '#a6a489')
    const grassMix = Math.min(0.9, Math.max(0, (Math.hypot(x, z) - 7) / 18))
    color.lerp(new THREE.Color(alpine ? '#b7cddd' : '#667962'), grassMix)
    if (!alpine && z < -23) color.lerp(new THREE.Color('#b9b49d'), Math.min(1, (-z - 23) / 7))
    color.multiplyScalar(0.93 + (Math.sin(x * 0.6 + Math.cos(z * 0.3)) + 1) * 0.035)
    colors.push(color.r, color.g, color.b)
  }
  groundGeometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  groundGeometry.computeVertexNormals()
  const ground = new THREE.Mesh(
    groundGeometry,
    new THREE.MeshStandardMaterial({ vertexColors: true, map: soil, roughness: 1 }),
  )
  ground.receiveShadow = true
  scene.add(ground)
  const water = new THREE.Mesh(new THREE.PlaneGeometry(400, 155), mat('#477f91', 0.24, 0.12))
  water.rotation.x = -Math.PI / 2
  water.position.set(0, -0.34, -109)
  scene.add(water)
  const foam = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(0.7, 0.05),
    new THREE.MeshBasicMaterial({ color: '#d8e8e3', transparent: true, opacity: 0.32, depthWrite: false }),
    120,
  )
  const dummy = new THREE.Object3D()
  for (let i = 0; i < 120; i++) {
    dummy.position.set((random() - 0.5) * 150, -0.325, -33 - random() * 45)
    dummy.rotation.set(-Math.PI / 2, 0, random() * 0.2)
    dummy.scale.set(1 + random() * 5, 1, 1)
    dummy.updateMatrix()
    foam.setMatrixAt(i, dummy.matrix)
  }
  scene.add(foam)

  const pad = cylinder(scene, 1.25, 1.32, 0.12, [0, 0.06, 0], frameMetal, 48)
  pad.receiveShadow = true
  cylinder(scene, 0.13, 0.22, 1.8, [-0.6, 1, 0], white)
  const beacon = new THREE.Mesh(
    new THREE.SphereGeometry(0.21, 18, 12),
    new THREE.MeshStandardMaterial({
      color: '#9eece1',
      emissive: '#338e87',
      emissiveIntensity: 1.8,
      roughness: 0.25,
    }),
  )
  beacon.position.set(-0.6, 2.03, 0)
  beacon.visible = false
  scene.add(beacon)
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.08, 0.025, 5, 48), mat('#d0b67b', 0.6))
  ring.rotation.x = Math.PI / 2
  ring.position.y = 0.135
  scene.add(ring)

  const habitat = new THREE.Group()
  habitat.position.set(6.6, 0, -6.2)
  scene.add(habitat)
  box(habitat, [4.8, 0.22, 3.4], [0, 0.32, 0], frameMetal)
  for (const x of [-1.8, 1.8])
    for (const z of [-1.2, 1.2]) cylinder(habitat, 0.1, 0.18, 0.4, [x, 0.1, z], dark)
  box(habitat, [4.4, 2.45, 3.0], [0, 1.62, 0], white)
  box(habitat, [4.65, 0.16, 3.2], [0, 2.91, 0], frameMetal)
  for (const x of [-1.75, -0.65, 0.45]) {
    box(habitat, [0.84, 0.85, 0.055], [x, 1.93, 1.54], frameMetal)
    box(habitat, [0.7, 0.7, 0.06], [x, 1.93, 1.58], dark)
  }
  box(habitat, [0.83, 1.95, 0.06], [1.45, 1.43, 1.54], dark)
  box(habitat, [0.6, 0.12, 0.07], [1.45, 2.55, 1.59], orange)
  for (let step = 0; step < 3; step++)
    box(habitat, [1.15, 0.1, 0.35], [1.45, 0.12 + step * 0.12, 2.4 - step * 0.32], frameMetal)
  for (let i = 0; i < 4; i++) box(habitat, [4.38, 0.025, 0.025], [0, 0.85 + i * 0.47, 1.515], frameMetal)
  cylinder(habitat, 0.06, 0.06, 2.3, [-1.6, 4, -0.75], frameMetal)
  const dish = new THREE.Mesh(new THREE.SphereGeometry(0.56, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), white)
  dish.position.set(-1.6, 4.85, -0.75)
  dish.rotation.z = -0.6
  habitat.add(dish)
  for (let i = 0; i < 3; i++) cylinder(habitat, 0.2, 0.2, 1.4, [-2.75, 0.92, -0.8 + i * 0.52], white)
  for (let i = 0; i < 2; i++) {
    const panel = new THREE.Group()
    panel.position.set(alpine ? -7.5 : -6.4, 1.4, (alpine ? -10 : -5.2) - i * 3.1)
    panel.rotation.x = -0.33
    scene.add(panel)
    box(panel, [3.5, 0.12, 2.1], [0, 0, 0], frameMetal)
    for (let x = 0; x < 8; x++)
      for (let z = 0; z < 4; z++)
        box(panel, [0.39, 0.025, 0.46], [-1.48 + x * 0.42, 0.075, -0.75 + z * 0.5], dark)
    for (const offset of [-1.3, 1.3])
      cylinder(scene, 0.045, 0.045, 1.2, [panel.position.x + offset, 0.6, panel.position.z], frameMetal, 8)
  }
  // Instancing keeps repeated scenery inside a fixed draw-call budget.
  const pebbles = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.17, 1), mat('#7d8176', 1), 260)
  for (let i = 0; i < 260; i++) {
    let x = (random() - 0.5) * 80,
      z = (random() - 0.5) * 55
    if (Math.hypot(x, z) < 7) {
      x += 9
      z += 8
    }
    dummy.position.set(x, height(x, z) + 0.04, z)
    dummy.rotation.set(random() * 3, random() * 6, random() * 3)
    dummy.scale.set(0.6 + random(), 0.35 + random() * 0.5, 0.5 + random())
    dummy.updateMatrix()
    pebbles.setMatrixAt(i, dummy.matrix)
  }
  pebbles.receiveShadow = true
  scene.add(pebbles)
  const grass = new THREE.InstancedMesh(new THREE.ConeGeometry(0.07, 0.52, 3), mat('#65785b', 1), 760)
  for (let i = 0; i < 760; i++) {
    const angle = random() * Math.PI * 2,
      radius = 9 + random() * 34
    const x = Math.cos(angle) * radius,
      z = Math.abs(Math.sin(angle) * radius) - 5
    dummy.position.set(x, height(x, z) + 0.18, z)
    dummy.rotation.set(0, random() * 6, (random() - 0.5) * 0.2)
    dummy.scale.setScalar(0.5 + random())
    dummy.updateMatrix()
    grass.setMatrixAt(i, dummy.matrix)
  }
  scene.add(grass)
  const rotors: THREE.Group[] = []
  const indicators: THREE.MeshBasicMaterial[] = []
  if (alpine) {
    scene.background = new THREE.Color('#9abed7')
    scene.fog = new THREE.Fog('#b5d0de', 24, 140)
    water.visible = foam.visible = grass.visible = false
    sun.position.set(30, 22, -18)
    const ridge = new THREE.PlaneGeometry(220, 220, 128, 128)
    ridge.rotateX(-Math.PI / 2)
    const coords = ridge.getAttribute('position')
    const tint = []
    for (let i = 0; i < coords.count; i++) {
      const x = coords.getX(i),
        z = coords.getZ(i)
      const r = Math.hypot(x, z),
        a = Math.atan2(z, x)
      const detail = Math.sin(x * 0.48 + Math.cos(z * 0.23)) + Math.sin(z * 0.81)
      const crest = 28 + Math.sin(a * 11) * 8 + Math.cos(a * 7) * 6 + detail * 1.6
      const y = Math.max(0, 1 - Math.abs(r - 64) / 38) * crest - 2
      coords.setY(i, y)
      const color = new THREE.Color('#516678').lerp(
        new THREE.Color('#f1fbff'),
        Math.max(0, Math.min(1, (y - 10 + detail * 4) / 12)),
      )
      tint.push(color.r, color.g, color.b)
    }
    ridge.setAttribute('color', new THREE.Float32BufferAttribute(tint, 3))
    ridge.computeVertexNormals()
    scene.add(
      new THREE.Mesh(ridge, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true })),
    )
    const firs = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 2.2, 9), mat('#214847'), 540)
    const caps = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 2.3, 9), mat('#e8f4ff'), 540)
    for (let tree = 0; tree < 180; tree++) {
      const angle = random() * Math.PI * 2,
        radius = 14 + random() * 28
      const x = Math.cos(angle) * radius,
        z = Math.sin(angle) * radius,
        scale = 0.55 + random() * 1.25
      for (let layer = 0; layer < 3; layer++) {
        const width = scale * (1 - layer * 0.18)
        dummy.rotation.set(0, angle, 0)
        dummy.position.set(x, height(x, z) + scale * (1.25 + layer * 0.96), z)
        dummy.scale.set(width, scale, width)
        dummy.updateMatrix()
        firs.setMatrixAt(tree * 3 + layer, dummy.matrix)
        dummy.position.y += scale * 0.34
        dummy.scale.multiplyScalar(0.81)
        dummy.updateMatrix()
        caps.setMatrixAt(tree * 3 + layer, dummy.matrix)
      }
    }
    firs.castShadow = caps.castShadow = true
    scene.add(firs, caps)
    for (const station of stations) {
      const mast = new THREE.Group()
      mast.position.set(station.x / 1000, 0, station.z / 1000)
      scene.add(mast)
      cylinder(mast, 0.04, 0.09, 2.25, [0, 1.125, 0], frameMetal)
      box(mast, [0.38, 0.52, 0.26], [0, 1, 0.12], orange)
      const signal = new THREE.MeshBasicMaterial({ color: '#ea862d' })
      indicators.push(signal)
      box(mast, [0.27, 0.12, 0.03], [0, 1.08, 0.26], signal)
      const rotor = new THREE.Group()
      rotor.position.y = 2.25
      mast.add(rotor)
      rotors.push(rotor)
      for (let arm = 0; arm < 3; arm++) {
        const branch = new THREE.Group()
        branch.rotation.y = (arm * Math.PI * 2) / 3
        rotor.add(branch)
        box(branch, [0.39, 0.024, 0.024], [0.19, 0, 0], dark)
        const cup = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 8, 0, Math.PI), dark)
        cup.position.x = 0.39
        branch.add(cup)
      }
    }
  }
  const rocks = (alpine ? stations : RESOURCES).map((point, index) => {
    const group = new THREE.Group()
    group.position.set(point.x / 1000, 0, point.z / 1000)
    const rock = new THREE.Mesh(new THREE.IcosahedronGeometry(0.36, 1), mat('#758e8b', 0.62, 0.18))
    rock.position.y = 0.21
    rock.scale.set(1.25, 0.72, 0.95)
    rock.rotation.set(index * 0.3, index * 1.8, 0.2)
    rock.castShadow = true
    rock.visible = !alpine
    group.add(rock)
    const marker = new THREE.Mesh(
      new THREE.OctahedronGeometry(alpine ? 0.17 : 0.095),
      new THREE.MeshBasicMaterial({ color: '#66e5d5' }),
    )
    marker.position.y = alpine ? 1.68 : 1.1
    if (alpine) marker.position.z = 0.22
    group.add(marker)
    scene.add(group)
    return group
  })

  const avatar = makeWalker(scene, '#d5cbbb', frameMetal, dark),
    others = new Map<string, Walker>()
  const view = bindCamera(target, renderer, camera)
  target.appendChild(renderer.domElement)
  let frame = 0,
    lastTime = performance.now(),
    lastDraw = -Infinity
  const animate = (now: number) => {
    // A hidden tab still receives protocol replies and holds no animation lock.
    if (document.hidden || now - lastDraw < (reducedMotion.matches ? 100 : 32)) {
      frame = window.requestAnimationFrame(animate)
      return
    }
    lastDraw = now
    const dt = Math.min(0.1, Math.max(0, (now - lastTime) / 1000))
    lastTime = now
    const { state, joined, nearby: players } = snapshot()
    const reduced = reducedMotion.matches
    avatar.root.visible = joined
    avatar.update(state.position, dt, reduced)
    const present = new Set(players.map((player) => player.id))
    for (const [id, walker] of others)
      if (!present.has(id)) {
        walker.dispose()
        scene.remove(walker.root)
        others.delete(id)
      }
    for (const player of players) {
      let walker = others.get(player.id)
      if (!walker) {
        walker = makeWalker(scene, '#7eacb7', frameMetal, dark)
        others.set(player.id, walker)
      }
      walker.update(player.position, dt, reduced)
    }
    beacon.visible = state.beacon
    rocks.forEach((rock, index) => {
      rock.visible = alpine ? index === state.harvested.length : !state.harvested.includes(index)
    })
    rotors.forEach((rotor, index) => {
      if (!reduced) rotor.rotation.y += dt * 2.4
      indicators[index].color.set(state.harvested.includes(index) ? '#15da91' : '#ea862d')
    })
    view.follow(avatar.root.position, dt, reduced)
    try {
      renderer.render(scene, camera)
    } catch {
      onFailure()
      return
    }
    frame = window.requestAnimationFrame(animate)
  }
  animate(performance.now())
  return () => {
    cancelAnimationFrame(frame)
    view.dispose()
    scene.traverse((object) => {
      if (object instanceof THREE.InstancedMesh) object.dispose()
      if (object instanceof THREE.Mesh) {
        detachedGeometry.add(object.geometry)
        for (const material of Array.isArray(object.material) ? object.material : [object.material])
          detachedMaterials.add(material)
      }
    })
    for (const geometry of detachedGeometry) geometry.dispose()
    for (const material of detachedMaterials) material.dispose()
    for (const texture of textures) texture.dispose()
    sun.shadow.map?.dispose()
    renderer.dispose()
    renderer.domElement.remove()
  }
}
