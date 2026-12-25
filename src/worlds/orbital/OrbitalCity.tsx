import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import * as THREE from 'three'
import './orbital.css'
import { worldManifest } from '../manifest'

const CITY_MANIFEST = worldManifest('orbital-city')
const CITY_SEED = CITY_MANIFEST.generator.seed
const sectors = [
  { id: 'aurelia', name: '曙光环', description: '居住环与公共花园，负责城市的日常生活。', population: '18,400' },
  { id: 'kepler', name: '开普勒港', description: '货运泊位、维修坞和跨世界物流节点。', population: '6,120' },
  { id: 'noctis', name: '诺克提斯穹顶', description: '低重力实验区，AI 代理和创作者在这里测试新规则。', population: '9,860' },
] as const
type Sector = (typeof sectors)[number]

function seeded(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
}

function createOrbitalCity(target: HTMLDivElement, seed: number, onFailure: () => void) {
  const compact = navigator.hardwareConcurrency <= 4
  const renderer = new THREE.WebGLRenderer({ antialias: !compact, powerPreference: 'low-power' })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, compact ? 1.25 : 2))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.15
  renderer.domElement.setAttribute('aria-label', '曙光轨道城 3D 场景，拖动旋转，滚轮缩放')
  renderer.domElement.dataset.sceneProfile = 'orionis-orbital-city/1'
  target.appendChild(renderer.domElement)

  const scene = new THREE.Scene()
  scene.background = new THREE.Color('#030713')
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 500)
  camera.position.set(17, 10, 20)
  const root = new THREE.Group()
  scene.add(root)
  const random = seeded(seed)
  const cyan = new THREE.MeshStandardMaterial({ color: '#5ce2df', emissive: '#1b777b', emissiveIntensity: 1.5, metalness: 0.25, roughness: 0.32 })
  const warm = new THREE.MeshStandardMaterial({ color: '#edb771', emissive: '#9b4d24', emissiveIntensity: 0.72, metalness: 0.2, roughness: 0.42 })
  const hull = new THREE.MeshStandardMaterial({ color: '#27334a', metalness: 0.82, roughness: 0.33 })
  const glass = new THREE.MeshStandardMaterial({ color: '#91d8e7', emissive: '#1c6577', emissiveIntensity: 0.52, metalness: 0.1, roughness: 0.18, transparent: true, opacity: 0.78 })
  root.add(new THREE.Mesh(new THREE.SphereGeometry(5.5, compact ? 24 : 42, compact ? 16 : 28), new THREE.MeshStandardMaterial({ color: '#142a40', emissive: '#071d38', emissiveIntensity: 0.6, roughness: 0.92 })))
  const planet = new THREE.Mesh(new THREE.SphereGeometry(5.55, compact ? 24 : 42, compact ? 16 : 28), new THREE.MeshBasicMaterial({ color: '#2a7082', wireframe: true, transparent: true, opacity: 0.14 }))
  root.add(planet)

  const ring = new THREE.Mesh(new THREE.TorusGeometry(8.2, 0.13, 8, 128), cyan)
  ring.rotation.x = Math.PI * 0.18
  root.add(ring)
  const innerRing = new THREE.Mesh(new THREE.TorusGeometry(6.7, 0.045, 6, 96), warm)
  innerRing.rotation.x = -Math.PI * 0.11
  root.add(innerRing)

  const station = new THREE.Group()
  station.rotation.z = -0.17
  root.add(station)
  const spine = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 15, 16), hull)
  spine.rotation.z = Math.PI / 2
  station.add(spine)
  for (const x of [-5.8, -3.0, 0, 3.0, 5.8]) {
    const hub = new THREE.Group()
    hub.position.x = x
    station.add(hub)
    hub.add(new THREE.Mesh(new THREE.SphereGeometry(0.7, 16, 12), hull))
    hub.add(new THREE.Mesh(new THREE.TorusGeometry(0.78, 0.08, 6, 28), cyan))
    const towerCount = 5 + Math.floor(random() * 8)
    for (let i = 0; i < towerCount; i++) {
      const angle = (i / towerCount) * Math.PI * 2
      const radius = 1.15 + random() * 0.8
      const height = 0.8 + random() * 2.8
      const building = new THREE.Mesh(new THREE.BoxGeometry(0.22 + random() * 0.25, height, 0.22 + random() * 0.25), random() > 0.74 ? warm : glass)
      building.position.set(Math.cos(angle) * radius, Math.sin(angle) * radius, (random() - 0.5) * 0.45)
      building.rotation.z = angle + Math.PI / 2
      hub.add(building)
    }
  }
  for (let i = 0; i < 18; i++) {
    const shuttle = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.45, 4, 8), i % 3 === 0 ? warm : cyan)
    const angle = random() * Math.PI * 2
    shuttle.position.set(Math.cos(angle) * (10 + random() * 5), (random() - 0.5) * 5, Math.sin(angle) * (10 + random() * 5))
    shuttle.lookAt(0, 0, 0)
    scene.add(shuttle)
  }
  const stars = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ color: '#b9d6ff', size: compact ? 0.055 : 0.075, sizeAttenuation: true }))
  const positions = new Float32Array((compact ? 650 : 1200) * 3)
  for (let i = 0; i < positions.length; i += 3) {
    const radius = 34 + random() * 80
    const theta = random() * Math.PI * 2
    const phi = Math.acos(2 * random() - 1)
    positions[i] = radius * Math.sin(phi) * Math.cos(theta)
    positions[i + 1] = radius * Math.cos(phi)
    positions[i + 2] = radius * Math.sin(phi) * Math.sin(theta)
  }
  stars.geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  scene.add(stars)
  scene.add(new THREE.AmbientLight('#6e8dc4', 1.35))
  const sun = new THREE.DirectionalLight('#b7edff', 3.3)
  sun.position.set(12, 18, 12)
  scene.add(sun)
  const rim = new THREE.PointLight('#f29d62', 14, 32)
  rim.position.set(-10, 4, 4)
  scene.add(rim)

  let dragging = false
  let lastX = 0
  let lastY = 0
  let distance = 28
  const resize = () => { const width = target.clientWidth || 1; const height = target.clientHeight || 1; renderer.setSize(width, height, false); camera.aspect = width / height; camera.updateProjectionMatrix() }
  const pointerDown = (event: PointerEvent) => { dragging = true; lastX = event.clientX; lastY = event.clientY; renderer.domElement.setPointerCapture(event.pointerId) }
  const pointerMove = (event: PointerEvent) => { if (!dragging) return; root.rotation.y += (event.clientX - lastX) * 0.006; root.rotation.x = Math.max(-0.55, Math.min(0.55, root.rotation.x + (event.clientY - lastY) * 0.004)); lastX = event.clientX; lastY = event.clientY }
  const pointerUp = () => { dragging = false }
  const wheel = (event: WheelEvent) => { event.preventDefault(); distance = Math.max(15, Math.min(42, distance + event.deltaY * 0.018)) }
  renderer.domElement.addEventListener('pointerdown', pointerDown)
  renderer.domElement.addEventListener('pointermove', pointerMove)
  renderer.domElement.addEventListener('pointerup', pointerUp)
  renderer.domElement.addEventListener('pointercancel', pointerUp)
  renderer.domElement.addEventListener('wheel', wheel, { passive: false })
  const observer = new ResizeObserver(resize)
  observer.observe(target)
  resize()
  let frame = 0
  let previous = performance.now()
  const animate = (now: number) => {
    const dt = Math.min(0.05, (now - previous) / 1000)
    previous = now
    if (!document.hidden && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      station.rotation.y += dt * 0.045
      ring.rotation.z += dt * 0.01
      stars.rotation.y -= dt * 0.003
    }
    const direction = new THREE.Vector3(camera.position.x, camera.position.y, camera.position.z).normalize()
    camera.position.copy(direction.multiplyScalar(distance))
    camera.lookAt(0, 0, 0)
    try { renderer.render(scene, camera) } catch { onFailure(); return }
    frame = requestAnimationFrame(animate)
  }
  frame = requestAnimationFrame(animate)
  return () => {
    cancelAnimationFrame(frame)
    observer.disconnect()
    renderer.domElement.removeEventListener('pointerdown', pointerDown)
    renderer.domElement.removeEventListener('pointermove', pointerMove)
    renderer.domElement.removeEventListener('pointerup', pointerUp)
    renderer.domElement.removeEventListener('pointercancel', pointerUp)
    renderer.domElement.removeEventListener('wheel', wheel)
    renderer.dispose()
    renderer.domElement.remove()
    scene.traverse(object => { if (object instanceof THREE.Mesh) { object.geometry.dispose(); if (Array.isArray(object.material)) object.material.forEach(material => material.dispose()); else object.material.dispose() } })
  }
}

export default function OrbitalCity() {
  const canvas = useRef<HTMLDivElement>(null)
  const [sector, setSector] = useState<Sector>(sectors[0])
  const [status, setStatus] = useState('本地预览 · 轨道城状态尚未连接到复制域')
  useEffect(() => {
    if (!canvas.current) return
    return createOrbitalCity(canvas.current, CITY_SEED, () => setStatus('WebGL 渲染失败 · 已保留轨道城的可访问信息'))
  }, [])
  return <section className="orbital-page">
    <div className="world-toolbar"><Link to="/worlds">← 世界目录</Link><span>ORIONIS / 轨道城示例</span></div>
    <div className="orbital-layout">
      <div ref={canvas} className="orbital-canvas" role="img" aria-label="曙光轨道城三维预览" />
      <aside className="orbital-panel">
        <span className="eyebrow">ORIONIS · PROCEDURAL WORLD 01 · {CITY_MANIFEST.generator.algorithm} {CITY_MANIFEST.generator.version}</span>
        <h1>曙光轨道城</h1>
        <p>一座围绕潮汐锁定行星运行的分布式城市。城市结构、交通和居住区由固定种子生成，状态由 WRP 领域复制与演进。</p>
        <div className="orbital-status"><i />{status}</div>
        <dl className="orbital-manifest"><div><dt>规则集</dt><dd>{CITY_MANIFEST.rulesProfile}</dd></div><div><dt>内容清单</dt><dd>{CITY_MANIFEST.contentManifest}</dd></div><div><dt>检查点</dt><dd>{CITY_MANIFEST.checkpoint}</dd></div></dl>
        <h2>选择区域</h2>
        <div className="sector-list">{sectors.map(item => <button key={item.id} className={sector.id === item.id ? 'sector active' : 'sector'} onClick={() => setSector(item)}><strong>{item.name}</strong><small>{item.population} 名居民</small><span>{item.description}</span></button>)}</div>
        <div className="orbital-actions"><button className="primary-button" onClick={() => setStatus('已创建本地进入意图 · 等待用户选择目标节点')}>进入区域</button><Link className="quiet-button" to="/studio">生成自己的区域</Link></div>
        <p className="orbital-note">当前示例只渲染确定性视觉投影。进入、资产、AI-NPC、城市任务和跨区域迁移需要连接相应 WRP DomainInstance，不会由门户自行伪造。</p>
      </aside>
    </div>
  </section>
}
